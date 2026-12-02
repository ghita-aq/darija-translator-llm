import argparse
import base64
import json
import os
import sys
from dataclasses import dataclass
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


DEFAULT_API_URL = "http://localhost:8080/darija-translator-api/api/translate"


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
    parser.add_argument("--text", help="translate one text and exit; omit to use interactive mode")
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