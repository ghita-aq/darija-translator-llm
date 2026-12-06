import base64
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import ApiConfig, TranslationError, transcribe_and_translate_audio, translate_text


class FakeResponse:
    def __init__(self, body, status=200):
        self.body = body
        self.status = status

    def __enter__(self):
        return self

    def __exit__(self, exception_type, exception, traceback):
        return False

    def read(self):
        return self.body


class TranslationClientTest(unittest.TestCase):
    def setUp(self):
        self.config = ApiConfig(
            url="http://localhost:8080/api/translate",
            username="api-user",
            password="api-password",
        )

    @patch("app.urlopen")
    def test_posts_json_with_basic_auth_and_returns_translation(self, urlopen_mock):
        urlopen_mock.return_value = FakeResponse(json.dumps({"translation": "سلام"}).encode("utf-8"))

        translation = translate_text("Hello", self.config)

        request = urlopen_mock.call_args.args[0]
        self.assertEqual("سلام", translation)
        self.assertEqual(json.dumps({"text": "Hello"}, ensure_ascii=False).encode("utf-8"), request.data)
        self.assertEqual("Basic YXBpLXVzZXI6YXBpLXBhc3N3b3Jk", request.get_header("Authorization"))

    @patch("app.urlopen")
    def test_surfaces_safe_provider_error(self, urlopen_mock):
        error_body = b'{"code":"TRANSLATION_UNAVAILABLE","message":"Provider unavailable."}'
        urlopen_mock.side_effect = HTTPError(self.config.url, 502, "Bad Gateway", {}, io.BytesIO(error_body))

        with self.assertRaisesRegex(TranslationError, "Provider unavailable"):
            translate_text("Hello", self.config)

    @patch("app.urlopen")
    def test_reports_authentication_failure_without_showing_html(self, urlopen_mock):
        urlopen_mock.side_effect = HTTPError(self.config.url, 401, "Unauthorized", {}, io.BytesIO(b"<html>private</html>"))

        with self.assertRaisesRegex(TranslationError, "Check API_USERNAME and API_PASSWORD"):
            translate_text("Hello", self.config)

    @patch("app.urlopen")
    def test_rejects_blank_input_without_request(self, urlopen_mock):
        with self.assertRaisesRegex(TranslationError, "Enter some text"):
            translate_text("  ", self.config)
        urlopen_mock.assert_not_called()

    def test_requires_https_for_remote_api_urls(self):
        config = ApiConfig("http://api.example.com/translate", "user", "password")

        with self.assertRaisesRegex(TranslationError, "Use HTTPS"):
            config.validate()

    def test_rejects_malformed_api_ports(self):
        config = ApiConfig("http://localhost:99999/translate", "user", "password")

        with self.assertRaisesRegex(TranslationError, "not a valid HTTP"):
            config.validate()

    @patch("app.urlopen")
    def test_reports_network_failure_without_exposing_transport_details(self, urlopen_mock):
        urlopen_mock.side_effect = URLError("private network detail")

        with self.assertRaisesRegex(TranslationError, "Could not reach the translation API"):
            translate_text("Hello", self.config)

    @patch("app.urlopen")
    def test_posts_audio_with_basic_auth_and_returns_transcription_and_translation(self, urlopen_mock):
        urlopen_mock.return_value = FakeResponse(json.dumps({
            "transcription": "Good morning",
            "translation": "صباح الخير"
        }).encode("utf-8"))
        with tempfile.TemporaryDirectory() as directory:
            audio_path = Path(directory) / "greeting.wav"
            audio_path.write_bytes(b"audio-data")

            result = transcribe_and_translate_audio(audio_path, self.config)

        request = urlopen_mock.call_args.args[0]
        self.assertEqual("http://localhost:8080/api/translate/audio", request.full_url)
        self.assertEqual({
            "audioBase64": base64.b64encode(b"audio-data").decode("ascii"),
            "mimeType": "audio/wav"
        }, json.loads(request.data.decode("utf-8")))
        self.assertEqual("Basic YXBpLXVzZXI6YXBpLXBhc3N3b3Jk", request.get_header("Authorization"))
        self.assertEqual({"transcription": "Good morning", "translation": "صباح الخير"}, result)

    @patch("app.urlopen")
    def test_rejects_empty_audio_file_without_request(self, urlopen_mock):
        with tempfile.TemporaryDirectory() as directory:
            audio_path = Path(directory) / "empty.wav"
            audio_path.write_bytes(b"")

            with self.assertRaisesRegex(TranslationError, "audio file must not be empty"):
                transcribe_and_translate_audio(audio_path, self.config)

        urlopen_mock.assert_not_called()


if __name__ == "__main__":
    unittest.main()