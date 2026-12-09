# LLM Darija Translator

A shared Jakarta REST service translates text and recorded speech into Moroccan Arabic (Darija) using Google Gemini. For audio, it detects the original speech, returns its transcription, and translates that text. The service protects the API with Jakarta Security HTTP Basic authentication and is consumed by a Manifest V3 Chrome side panel, a PHP web client, a Python CLI, and an Expo/React Native app.

## Architecture and API

```mermaid
graph LR
Chrome[Chrome side panel] --> API[Jakarta REST API]
PHP[PHP web client] --> API
Python[Python CLI] --> API
Mobile[React Native app] --> API
API --> Auth[Jakarta Security Basic authentication]
Auth --> Controller[web: BackendController]
Controller --> Models[models: API request and response DTOs]
Controller --> Business[business service interfaces]
Business --> Implementations[service implementation classes]
Implementations --> Gemini[Gemini provider adapters]
```

`POST /darija-translator-api/api/translate` accepts:

```json
{"text":"Good morning"}
```

Authenticated success response:

```json
{"translation":"..."}
```

`POST /darija-translator-api/api/translate/audio` accepts Base64 audio and its MIME type, then returns both recognized source speech and the Darija translation:

```json
{"audioBase64":"<Base64-encoded audio bytes>","mimeType":"audio/wav"}
```

```json
{"transcription":"Good morning.","translation":"..."}
```

`POST /darija-translator-api/api/translate/audio/transcription` accepts the same audio request and returns only a transcript:

```json
{"transcription":"Good morning."}
```

`POST /darija-translator-api/api/translate/speech` turns a translated Darija string into read-aloud audio and returns a WAV file (`audio/wav`):

```json
{"text":"صباح الخير"}
```

The text must be non-blank and at most 2,000 characters. The endpoint uses the same HTTP Basic authentication; provider failures return `502` with code `SPEECH_UNAVAILABLE`. Clients that cannot play the WAV can fall back to the browser's Arabic speech synthesis voice.

All endpoints use JSON and the same HTTP Basic authentication. Blank/malformed input and unsupported audio return `400`; audio larger than 10 MiB returns `413`; missing or incorrect credentials return `401`; upstream provider failures return `502`. Supported audio MIME types include WAV, MP3/MPEG, AAC, AIFF, M4A/MP4, OGG, OPUS, FLAC, WEBM, PCM, A-law, and mu-law formats listed by the API. The Gemini key is used only by the backend and is never included in a client.

See [the class diagram](docs/class-diagram.puml), [the deployment diagram](docs/deployment-diagram.puml), and [the demo script](docs/demo-script.md).

For a quick explanation of the packages and client request flows, see the [project walkthrough](docs/project-walkthrough.md).

For step-by-step local startup instructions for the API and each client, see the [detailed run guide](docs/run-guide.md).

## Prerequisites

- Java 17 or later and Maven 3.9 or later.
- Payara Micro 7.2026.7 (or a compatible Jakarta EE runtime supporting Jakarta REST, Jakarta Security, CDI, and Servlet).
- Node.js 22.13 or later for the Chrome extension tests and Expo mobile project.
- Python 3.10 or later for the Python client.
- PHP 8.1 or later with the CLI and HTTP stream wrapper for the PHP client.
- Chrome 116 or later for the side-panel extension; an Android/iOS simulator or device for mobile runtime testing.
- A Google Gemini API key for live translations. Without it, authenticated requests return the safe provider error response.

## Backend configuration and run

Set these variables in the backend server process. Use actual secrets only in your local environment or secret manager; never commit them.

| Variable | Required | Purpose |
| --- | --- | --- |
| `API_USERNAME` | Yes | HTTP Basic username accepted by the API |
| `API_PASSWORD` | Yes | HTTP Basic password accepted by the API |
| `GEMINI_API_KEY` | For live translation | Google Gemini credential; server-side only |
| `GEMINI_MODEL` | No | Gemini model; defaults to `gemini-3.5-flash-lite` |
| `GEMINI_TTS_MODEL` | No | Gemini text-to-speech model; defaults to `gemini-3.8-flash-lite-tts` |
| `GEMINI_TTS_VOICE` | No | Gemini speech voice name; defaults to `Kore` |
| `CORS_ALLOWED_ORIGINS` | For browser clients | Comma-separated exact browser origins; set the Chrome extension origin here |

PowerShell example from the repository root:

```powershell
$env:API_USERNAME = 'api-demo'
$env:API_PASSWORD = 'replace-with-a-local-password'
$env:GEMINI_API_KEY = 'replace-with-your-server-side-key'
$env:GEMINI_MODEL = 'gemini-3.5-flash-lite'
$env:GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts'
$env:GEMINI_TTS_VOICE = 'Kore'
# After loading the unpacked extension, replace this with its exact chrome-extension:// ID.
$env:CORS_ALLOWED_ORIGINS = 'chrome-extension://your-extension-id'

mvn -f backend\pom.xml package
mvn -f backend\pom.xml org.apache.maven.plugins:maven-dependency-plugin:3.8.1:get '-Dartifact=fish.payara.extras:payara-micro:7.2026.7' '-Dtransitive=false'
$payaraJar = Join-Path $env:USERPROFILE '.m2\repository\fish\payara\extras\payara-micro\7.2026.7\payara-micro-7.2026.7.jar'
java -jar $payaraJar '--deploy' 'backend\target\darija-translator-api.war' '--port' '8080'
```

The API is then available at `http://localhost:8080/darija-translator-api/api/translate`. `API_USERNAME` and `API_PASSWORD` must also be set in each client process that uses server-side environment configuration. For remote deployments, use HTTPS and a managed secret store.

The CORS filter allows only exact origins listed in `CORS_ALLOWED_ORIGINS`; an empty list denies browser origins. For Chrome, configure `chrome-extension://<extension-id>`. CORS is not authentication: all translation requests still require Basic credentials.

## Client setup

### Chrome extension

Load `clients/chrome-extension/` as an unpacked extension from `chrome://extensions`. Copy its generated extension ID into the backend's `CORS_ALLOWED_ORIGINS`, restart the backend, open the side panel, enter the endpoint and API credentials, then approve the host-access prompt. Selecting webpage text and choosing **Translate selection to Darija** opens the side panel and submits the selection. Click **Record voice** to dictate; if Chrome blocks the side-panel permission prompt, click **Enable microphone** to open the extension's permission page, allow access there, then return to the side panel and record again. Stop the recording, review or edit the transcript, then choose **Translate to Darija**. The translation is always written in Arabic-script Darija. Click the speaker button to read it aloud with Gemini TTS (or the best Arabic browser voice as a fallback); click it again to stop. The extension stores only the API URL and user-entered Basic credentials in extension-local storage; it never contains `GEMINI_API_KEY`. Detailed steps: [Chrome client README](clients/chrome-extension/README.md).

### PHP client

Set `API_URL`, `API_USERNAME`, and `API_PASSWORD` in the PHP process environment, then start PHP with a 14 MiB POST limit for Base64 recordings. `API_URL` must target the backend translation endpoint ending in `/api/translate`, not the PHP client page; restart PHP after changing environment variables. Open `http://127.0.0.1:8081`; the form accepts text or records speech from the browser microphone and displays the detected transcript and translation. The PHP process forwards credentials server-to-server and escapes user, transcription, and translation text in its HTML output. See [PHP client README](clients/php/README.md).

### Python client

Install the microphone dependencies with `python -m pip install -r clients/python/requirements.txt`, set the same client environment variables, and run `python clients/python/app.py`. Type `r` at the interactive prompt or use `--record` to record directly from the microphone; `--text 'Hello'` remains available for one-shot text translation. Audio mode prints both the transcript and Darija translation. See [Python client README](clients/python/README.md).

### React Native client

From the repository root, run `npm --prefix clients/mobile ci` and then `npm --prefix clients/mobile start`. Grant microphone access when prompted, tap **Record voice**, then tap **Stop recording** to fill the editor with a transcript; review or edit it and tap **Translate to Darija** when ready. The default endpoint targets the Android emulator (`10.0.2.2`); edit it in the app for an iOS simulator or a device-reachable HTTPS endpoint. Credentials stay in screen state and are not persisted. See [mobile client README](clients/mobile/README.md).

Remote client endpoints must use HTTPS. HTTP is accepted only for local development/loopback targets.

### Audio input limits

Each client records speech using the device microphone and sends the captured audio to the secured API; no client asks the user to select or upload an audio file. The API accepts audio up to 10 MiB and validates the MIME type before sending it to the configured Gemini model. The selected model must support audio input; configure `GEMINI_MODEL` server-side as needed. Audio and API credentials travel only to the backend; the Gemini API key remains server-side.

### Read-aloud

Translations returned by the API use Arabic letters for Darija, never Latin script or Arabizi. The Chrome side panel's speaker button requests natural Darija audio from `POST /translate/speech` and plays the returned WAV; clicking the button while it is speaking stops playback. If the speech request fails, the extension uses the best available Arabic voice from the browser (`ar-MA`, then `ar-DZ`/`ar-TN`, then any `ar` voice). Configure `GEMINI_TTS_MODEL` and `GEMINI_TTS_VOICE` server-side to change the voice.

## Verification

Run the backend unit tests and client suites from the repository root:

```powershell
mvn -f backend\pom.xml test
npm --prefix clients/chrome-extension test
python -m unittest discover -s clients/python/tests -p 'test_*.py'
npm --prefix clients/mobile test
Push-Location clients/mobile
npx expo install --check
npx expo export --platform android --output-dir .expo\export-check
Pop-Location
php -l clients/php\index.php
```

For a live authenticated API check, with the backend environment set in the current PowerShell session:

```powershell
$body = @{ text = 'Good morning' } | ConvertTo-Json -Compress
$pair = '{0}:{1}' -f $env:API_USERNAME, $env:API_PASSWORD
$token = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($pair))
Invoke-RestMethod -Uri 'http://localhost:8080/darija-translator-api/api/translate' `
  -Method Post -Headers @{ Authorization = "Basic $token" } `
  -ContentType 'application/json' -Body $body
```

Backend tests cover text/audio translation mapping, Arabic-script Darija enforcement, blank/malformed/unsupported/oversized audio, safe provider failures, speech synthesis, and identity-store credential acceptance/rejection. Chrome and mobile tests cover text/audio requests, microphone access, credentials, selection handoff, speech playback with stop toggling, and endpoint validation; Python tests cover microphone recording, authenticated requests, and safe API errors. Live provider success requires a working Gemini key. Manual Chrome and simulator/device checks are described in the client instructions.

## Demo and repository history

The repository has feature-oriented commits for the API, authentication, Chrome, PHP, Python, mobile, and documentation. Run `git log --oneline` to review them. The audio feature's step-by-step client workflow and commit plan are in [audio-feature-workflow.md](docs/audio-feature-workflow.md).

A timed five-minute walkthrough is in [docs/demo-script.md](docs/demo-script.md). The actual demo video has **not** been recorded; save the final recording as `docs/demo-video.mp4` after configuring Gemini and using a machine with Chrome, PHP, and a mobile simulator/device.