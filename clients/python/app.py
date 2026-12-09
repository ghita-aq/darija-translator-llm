"""Command-line client for the shared authenticated Darija translation API."""

import argparse
import base64
import io
import json
import os
import sys
import wave
from dataclasses import dataclass
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


DEFAULT_API_URL = "http://localhost:8080/darija-translator-api/api/translate"
MAX_AUDIO_BYTES = 10 * 1024 * 1024
SUPPORTED_AUDIO_TYPES = {
    "audio/aac", "audio/aiff", "audio/alaw", "audio/flac", "audio/l16", "audio/m4a",
    "audio/mp3", "audio/mp4", "audio/mpeg", "audio/mulaw", "audio/ogg", "audio/opus",
    "audio/wav", "audio/webm"
}


class TranslationError(Exception):
    pass


@dataclass(frozen=True)
class ApiConfig:
    """API URL and credentials loaded from the current process environment."""
    url: str
    username: str
    password: str

    @classmethod
    def from_environment(cls):
        return cls(
            url=os.environ.get("API_URL", DEFAULT_API_URL),
            username=os.environ.get("API_USERNAME", ""),
            password=os.environ.get("API_PASSWORD", ""),
        )

    def validate(self):
        if not self.username or not self.password:
            raise TranslationError("Configure API_USERNAME and API_PASSWORD before translating.")
        if ":" in self.username or any(character in "\r\n" for character in self.username + self.password):
            raise TranslationError("API credentials contain characters that cannot be used with Basic authentication.")

        try:
            parsed_url = urlsplit(self.url)
            hostname = (parsed_url.hostname or "").lower()
            parsed_url.port
        except ValueError as error:
            raise TranslationError("API_URL is not a valid HTTP(S) URL.") from error

        if parsed_url.scheme not in {"http", "https"} or not hostname:
            raise TranslationError("API_URL must be an absolute HTTP(S) URL.")
        if parsed_url.username or parsed_url.password:
            raise TranslationError("Do not include credentials in API_URL.")
        if parsed_url.scheme == "http" and hostname not in {"localhost", "127.0.0.1", "::1"}:
            raise TranslationError("Use HTTPS for API servers outside this device.")


def translate_text(text, config):
    """Validate settings, send one text request, and return a non-empty translation."""
    if not text.strip():
        raise TranslationError("Enter some text to translate.")
    config.validate()

    credentials = base64.b64encode(f"{config.username}:{config.password}".encode("utf-8")).decode("ascii")
    request = Request(
        config.url,
        data=json.dumps({"text": text}, ensure_ascii=False).encode("utf-8"),
        headers={
            "Accept": "application/json",
            "Authorization": f"Basic {credentials}",
            "Content-Type": "application/json",
        },
        method="POST",
    )

    try:
        with urlopen(request, timeout=60) as response:
            response_body = response.read()
            status_code = response.status
    except HTTPError as error:
        response_body = error.read()
        raise TranslationError(_http_error_message(status_code=error.code, response_body=response_body)) from error
    except (TimeoutError, URLError, OSError) as error:
        raise TranslationError("Could not reach the translation API.") from error

    try:
        response_data = json.loads(response_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise TranslationError("The API returned an invalid response.") from error

    if status_code < 200 or status_code >= 300:
        raise TranslationError(_http_error_message(status_code, response_body))
    if not isinstance(response_data, dict):
        raise TranslationError("The API returned an invalid translation response.")

    translation = response_data.get("translation")
    if not isinstance(translation, str) or not translation.strip():
        raise TranslationError("The API returned an empty translation.")
    return translation.strip()


def record_microphone_audio(input_fn=None, audio_module=None):
    """Capture mono WAV audio in memory, stopping when the user presses Enter again."""
    if input_fn is None:
        input_fn = input
    if audio_module is None:
        try:
            import sounddevice as audio_module
        except ImportError as error:
            raise TranslationError("Install microphone support with 'pip install -r clients/python/requirements.txt'.") from error

    input_fn("Press Enter when ready to record from your microphone...")
    audio_frames = []
    recorded_bytes = 0
    max_pcm_bytes = MAX_AUDIO_BYTES - 44

    def capture_audio(indata, frame_count, time_info, status):
        nonlocal recorded_bytes
        audio_data = indata.tobytes()
        remaining_bytes = max_pcm_bytes - recorded_bytes
        if remaining_bytes <= 0:
            raise audio_module.CallbackStop
        if len(audio_data) > remaining_bytes:
            audio_data = audio_data[:remaining_bytes - remaining_bytes % 2]
            audio_frames.append(audio_data)
            recorded_bytes += len(audio_data)
            raise audio_module.CallbackStop
        audio_frames.append(audio_data)
        recorded_bytes += len(audio_data)

    try:
        with audio_module.InputStream(
            samplerate=16000,
            channels=1,
            dtype="int16",
            callback=capture_audio
        ):
            input_fn("Recording. Press Enter again to stop and send your voice...")
    except TranslationError:
        raise
    except Exception as error:
        raise TranslationError("Could not access the microphone. Check its connection and permission.") from error

    if not audio_frames:
        raise TranslationError("No audio was captured from the microphone.")

    audio_buffer = io.BytesIO()
    with wave.open(audio_buffer, "wb") as audio_wave:
        audio_wave.setnchannels(1)
        audio_wave.setsampwidth(2)
        audio_wave.setframerate(16000)
        audio_wave.writeframes(b"".join(audio_frames))
    return audio_buffer.getvalue()


def transcribe_and_translate_audio(audio, mime_type, config):
    """Send bounded, supported microphone audio to the API and return transcript plus translation."""
    config.validate()
    if not audio:
        raise TranslationError("The microphone recording must not be empty.")
    if len(audio) > MAX_AUDIO_BYTES:
        raise TranslationError("Audio recordings must be 10 MiB or smaller.")
    mime_type = mime_type.split(";")[0].strip().lower()
    if mime_type not in SUPPORTED_AUDIO_TYPES:
        raise TranslationError("The microphone recording uses an unsupported format.")

    credentials = base64.b64encode(f"{config.username}:{config.password}".encode("utf-8")).decode("ascii")
    request = Request(
        f"{config.url.rstrip('/')}/audio",
        data=json.dumps({
            "audioBase64": base64.b64encode(audio).decode("ascii"),
            "mimeType": mime_type
        }).encode("utf-8"),
        headers={
            "Accept": "application/json",
            "Authorization": f"Basic {credentials}",
            "Content-Type": "application/json",
        },
        method="POST",
    )

    try:
        with urlopen(request, timeout=90) as response:
            response_body = response.read()
            status_code = response.status
    except HTTPError as error:
        response_body = error.read()
        raise TranslationError(_http_error_message(status_code=error.code, response_body=response_body)) from error
    except (TimeoutError, URLError, OSError) as error:
        raise TranslationError("Could not reach the translation API.") from error

    try:
        response_data = json.loads(response_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise TranslationError("The API returned an invalid response.") from error

    if status_code < 200 or status_code >= 300:
        raise TranslationError(_http_error_message(status_code, response_body))
    if not isinstance(response_data, dict):
        raise TranslationError("The API returned an invalid audio translation response.")

    transcription = response_data.get("transcription")
    translation = response_data.get("translation")
    if not isinstance(transcription, str) or not transcription.strip():
        raise TranslationError("The API returned an empty transcription.")
    if not isinstance(translation, str) or not translation.strip():
        raise TranslationError("The API returned an empty translation.")
    return {"transcription": transcription.strip(), "translation": translation.strip()}


def _http_error_message(status_code, response_body):
    if status_code == 401:
        return "API authentication failed. Check API_USERNAME and API_PASSWORD."

    try:
        response_data = json.loads(response_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        response_data = None

    if isinstance(response_data, dict):
        message = response_data.get("message")
        if isinstance(message, str) and message.strip():
            return message
        error_data = response_data.get("error")
        if isinstance(error_data, dict):
            message = error_data.get("message")
            if isinstance(message, str) and message.strip():
                return message
    return f"The API returned HTTP {status_code}."


def main(argv=None):
    parser = argparse.ArgumentParser(description="Translate text to Moroccan Arabic (Darija).")
    input_group = parser.add_mutually_exclusive_group()
    input_group.add_argument("--text", help="translate one text and exit; omit to use interactive mode")
    input_group.add_argument("--record", action="store_true", help="record from the microphone and translate")
    arguments = parser.parse_args(argv)
    config = ApiConfig.from_environment()

    try:
        config.validate()
    except TranslationError as error:
        print(f"Error: {error}", file=sys.stderr)
        return 2

    if arguments.text is not None:
        try:
            print(translate_text(arguments.text, config))
            return 0
        except TranslationError as error:
            print(f"Error: {error}", file=sys.stderr)
            return 1

    if arguments.record:
        try:
            audio = record_microphone_audio()
            result = transcribe_and_translate_audio(audio, "audio/wav", config)
            print(f"Detected text: {result['transcription']}\nDarija: {result['translation']}")
            return 0
        except TranslationError as error:
            print(f"Error: {error}", file=sys.stderr)
            return 1

    print("Enter text to translate, type 'r' to record from your microphone, or 'q' to quit.")
    while True:
        try:
            text = input("> ")
        except EOFError:
            return 0
        if text.strip().lower() in {"q", "quit", "exit"}:
            return 0
        if text.strip().lower() == "r":
            try:
                result = transcribe_and_translate_audio(record_microphone_audio(), "audio/wav", config)
                print(f"Detected text: {result['transcription']}\nDarija: {result['translation']}")
            except TranslationError as error:
                print(f"Error: {error}", file=sys.stderr)
            continue
        try:
            print(translate_text(text, config))
        except TranslationError as error:
            print(f"Error: {error}", file=sys.stderr)


if __name__ == "__main__":
    raise SystemExit(main())