import argparse
import base64
import json
import mimetypes
import os
import sys
from dataclasses import dataclass
from pathlib import Path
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
MIME_TYPES_BY_EXTENSION = {
    ".aac": "audio/aac",
    ".aif": "audio/aiff",
    ".aiff": "audio/aiff",
    ".alaw": "audio/alaw",
    ".flac": "audio/flac",
    ".l16": "audio/l16",
    ".m4a": "audio/m4a",
    ".mp3": "audio/mp3",
    ".mp4": "audio/mp4",
    ".mulaw": "audio/mulaw",
    ".ogg": "audio/ogg",
    ".opus": "audio/opus",
    ".wav": "audio/wav",
    ".webm": "audio/webm"
}


class TranslationError(Exception):
    pass


@dataclass(frozen=True)
class ApiConfig:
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


def transcribe_and_translate_audio(audio_path, config):
    config.validate()
    path = Path(audio_path)
    try:
        audio_size = path.stat().st_size
        if audio_size == 0:
            raise TranslationError("The audio file must not be empty.")
        if audio_size > MAX_AUDIO_BYTES:
            raise TranslationError("Audio files must be 10 MiB or smaller.")
        audio = path.read_bytes()
    except TranslationError:
        raise
    except OSError as error:
        raise TranslationError("Could not read the audio file.") from error

    mime_type = MIME_TYPES_BY_EXTENSION.get(path.suffix.lower()) or mimetypes.guess_type(path.name)[0]
    if mime_type == "audio/x-wav":
        mime_type = "audio/wav"
    if mime_type not in SUPPORTED_AUDIO_TYPES:
        raise TranslationError("Choose a supported audio file format.")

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
    input_group.add_argument("--audio", metavar="PATH", help="transcribe and translate one audio file")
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

    if arguments.audio is not None:
        try:
            result = transcribe_and_translate_audio(arguments.audio, config)
            print(f"Detected text: {result['transcription']}\nDarija: {result['translation']}")
            return 0
        except TranslationError as error:
            print(f"Error: {error}", file=sys.stderr)
            return 1

    print("Enter text to translate, or type 'q' to quit.")
    while True:
        try:
            text = input("> ")
        except EOFError:
            return 0
        if text.strip().lower() in {"q", "quit", "exit"}:
            return 0
        try:
            print(translate_text(text, config))
        except TranslationError as error:
            print(f"Error: {error}", file=sys.stderr)


if __name__ == "__main__":
    raise SystemExit(main())