# Audio translation feature workflow

## Scope and API contract

This feature records speech from the user's microphone, detects and transcribes the spoken words, and translates that text into Moroccan Arabic (Darija). It is speech recognition, not speaker identity or voice-biometric detection; clients return text rather than generated speech. Clients must request microphone access and record in-app; users should not need to choose or upload an audio file.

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

1. **API contract and backend** — Keep the shared audio request/response models, validate Base64/MIME type/size in `TranslatorResource`, delegate to `AudioTranslationService`, and call Gemini with both audio and the transcription/translation instruction. Exercise invalid input and provider failure paths. Verify with `mvn -f backend\pom.xml test`. The API accepts recorded bytes; it does not depend on how the client captures them.
2. **Chrome extension** — Use a side-panel button to request microphone access, record with `MediaRecorder`, stop and submit the recording with saved Basic credentials, and display detected text. Keep selected webpage-text translation unchanged. Verify with `npm --prefix clients/chrome-extension test`. Suggested commit: `feat(chrome): record speech from microphone`.
3. **Gemini adapter verification** — Use a local HTTP fixture to validate the Gemini audio request payload, server-side API key header, and response parsing without live credentials. Commit: `a598838 test(api): verify Gemini audio request handling`.
4. **PHP web client** — Use a record/stop button with browser `MediaRecorder`, request permission, Base64-encode the captured recording in the browser, and send it to `/audio`; render escaped transcript and translation. Set PHP's `post_max_size` to `14M`. Verify with `php -l clients/php/index.php`. Suggested commit: `feat(php): record speech from microphone`.
5. **Python CLI** — Add a `--record` mode and interactive `r` option using `sounddevice`, capture PCM as WAV in memory, and send the recording without creating or reading an audio file. Preserve interactive text and `--text` mode. Install `clients/python/requirements.txt` and verify with `python -m unittest discover -s clients/python/tests -p 'test_*.py'`. Suggested commit: `feat(python): record microphone audio in CLI`.
6. **React Native mobile app** — Use `expo-audio` to request native microphone permission and record, then use the file system to Base64-encode the temporary recording; retain credentials in screen state and render both output fields. Verify with `npm --prefix clients/mobile test`, `npx expo install --check`, and Android export. Rebuild the native app after permission changes. Suggested commit: `feat(mobile): add native microphone recording`.
7. **Delivery documentation** — Update the shared API guide, client READMEs, and the five-minute demo flow to show microphone permission and record/stop controls. Run the verification commands below and commit documentation separately with `docs: document microphone recording workflow`.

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

Expected coverage includes backend success/validation/provider-failure cases, mocked microphone access and authenticated requests in Chrome/mobile, PHP syntax, and Python microphone-to-WAV recording plus API request behavior. Live Gemini requests and physical Chrome/mobile demonstrations require local credentials, microphone permission, and devices; do not put provider keys in client configuration or commit them.

## Commit workflow

Keep the feature on `feature/voice-detector-translator` until it is reviewed. Make one focused commit per client and a separate documentation commit using the messages above, review the result with `git log --oneline`, and merge the feature branch into `main` only after tests and manual microphone checks pass. The five-minute video required by the original assignment is still a manual deliverable; record it as `docs/demo-video.mp4` after configuring Gemini and preparing the runtime devices.

## Original audio implementation commits

These commits document the earlier file-selection implementation. The current client workflow is microphone recording as described above; retain these hashes as project history, not as the current UI behavior.

```text
943b94e feat(api): transcribe and translate uploaded audio
34c6fd9 feat(chrome): add audio transcription and translation
a598838 test(api): verify Gemini audio request handling
6e204aa feat(php): add audio upload and translation
ab6196a feat(python): translate audio files from the CLI
8cfaf6f feat(mobile): add audio file translation
```

The final documentation change is recorded separately as `docs: document audio translation workflow`.