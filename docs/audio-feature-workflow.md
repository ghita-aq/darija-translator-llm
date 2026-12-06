# Audio translation feature workflow

## Scope and API contract

This feature accepts an audio file, detects and transcribes the spoken words, and translates that text into Moroccan Arabic (Darija). It is speech recognition, not speaker identity or voice-biometric detection; clients return text rather than generated speech.

The authenticated API endpoint is `POST /darija-translator-api/api/translate/audio`. It uses the same HTTP Basic authentication and JSON content type as the existing text endpoint:

```json
{"audioBase64":"<Base64-encoded audio bytes>","mimeType":"audio/wav"}
```

A successful response contains both stages:

```json
{"transcription":"Good morning.","translation":"..."}
```

The API rejects missing or invalid audio and unsupported MIME types with `400`, rejects files larger than 10 MiB with `413`, returns `401` for missing/incorrect credentials, and maps provider failures to a safe `502` response. The Gemini key remains in the backend process; clients send audio only to the API. Configure an audio-capable Gemini model with `GEMINI_MODEL` if the server default is not suitable.

Supported MIME types: `audio/aac`, `audio/aiff`, `audio/alaw`, `audio/flac`, `audio/l16`, `audio/m4a`, `audio/mp3`, `audio/mp4`, `audio/mpeg`, `audio/mulaw`, `audio/ogg`, `audio/opus`, `audio/wav`, and `audio/webm`.

## Development workflow by component

1. **API contract and backend** — Add the audio request/response models, validate Base64/MIME type/size in `TranslatorResource`, delegate to `AudioTranslationService`, and call Gemini with both audio and the transcription/translation instruction. Exercise invalid input and provider failure paths before integrating clients. Verify with `mvn -f backend\pom.xml test`. Commit: `943b94e feat(api): transcribe and translate uploaded audio`.
2. **Chrome extension** — Add a side-panel audio file input and detected-text result; post the same JSON contract with saved Basic credentials. Keep selected webpage-text translation unchanged. Verify with `npm --prefix clients/chrome-extension test`. Commit: `34c6fd9 feat(chrome): add audio transcription and translation`.
3. **Gemini adapter verification** — Use a local HTTP fixture to validate the Gemini audio request payload, server-side API key header, and response parsing without live credentials. Commit: `a598838 test(api): verify Gemini audio request handling`.
4. **PHP web client** — Add a multipart audio file input, validate upload errors and size, Base64-encode server-side, call `/audio`, and render escaped transcript and translation. Set PHP's `upload_max_filesize` to `10M` and `post_max_size` to `14M`. Verify with `php -l clients/php/index.php`. Commit: `6e204aa feat(php): add audio upload and translation`.
5. **Python CLI** — Add mutually exclusive `--audio PATH` mode, file/MIME/size validation, authenticated JSON submission, and transcript-plus-translation output without changing interactive or `--text` mode. Verify with `python -m unittest discover -s clients/python/tests -p 'test_*.py'`. Commit: `ab6196a feat(python): translate audio files from the CLI`.
6. **React Native mobile app** — Use the Expo document picker and file-system Base64 reader, retain credentials in screen state, and render both output fields. Verify with `npm --prefix clients/mobile test`, `npx expo install --check`, and Android export. Commit: `8cfaf6f feat(mobile): add audio file translation`.
7. **Delivery documentation** — Update the shared API guide, both UML diagrams, client READMEs, and the five-minute demo flow. Run the verification commands below and commit documentation separately with `docs: document audio translation workflow`.

## Verification commands

Run from the repository root:

```powershell
mvn -f backend\pom.xml test
npm --prefix clients/chrome-extension test
php -l clients/php\index.php
python -m unittest discover -s clients/python/tests -p 'test_*.py'
npm --prefix clients/mobile test
Push-Location clients/mobile
npx expo install --check
Pop-Location
```

Expected coverage includes backend success/validation/provider-failure cases, authenticated Chrome and mobile requests, PHP syntax, and Python request/file-validation behavior. Live Gemini requests and physical Chrome/mobile demonstrations require local credentials and devices; do not put provider keys in client configuration or commit them.

## Commit workflow

Keep the feature on `feature/voice-detector-translator` until it is reviewed. Make one focused commit per integration boundary using the messages above, review the result with `git log --oneline`, and merge the feature branch into `main` only after the tests and manual device checks pass. The five-minute video required by the original assignment is still a manual deliverable; record it as `docs/demo-video.mp4` after configuring Gemini and preparing the runtime devices.

## Audio feature commits

```text
943b94e feat(api): transcribe and translate uploaded audio
34c6fd9 feat(chrome): add audio transcription and translation
a598838 test(api): verify Gemini audio request handling
6e204aa feat(php): add audio upload and translation
ab6196a feat(python): translate audio files from the CLI
8cfaf6f feat(mobile): add audio file translation
```

The final documentation change is recorded separately as `docs: document audio translation workflow`.