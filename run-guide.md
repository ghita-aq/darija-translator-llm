# Local run guide

## Start the authenticated API

From the repository root in PowerShell, configure backend-only credentials and package the service:

```powershell
$env:API_USERNAME = 'api-demo'
$env:API_PASSWORD = 'floghita'
$env:GEMINI_API_KEY = 'replace-with-your-Gemini-API-key'
$env:GEMINI_MODEL = 'gemini-3.5-flash-lite'
$env:GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts'
$env:GEMINI_TTS_VOICE = 'Kore'
# Set this to the exact Chrome extension origin after loading the unpacked extension.
$env:CORS_ALLOWED_ORIGINS = 'chrome-extension://agmmcdebmgcjhiiooepceplhjphijhcj'

mvn -f backend\pom.xml package
mvn -f backend\pom.xml org.apache.maven.plugins:maven-dependency-plugin:3.8.1:get '-Dartifact=fish.payara.extras:payara-micro:7.2026.7' '-Dtransitive=false'
$payaraJar = Join-Path $env:USERPROFILE '.m2\repository\fish\payara\extras\payara-micro\7.2026.7\payara-micro-7.2026.7.jar'
java -jar $payaraJar '--deploy' 'backend\target\darija-translator-api.war' '--port' '8080'
```

Keep the API process running. The text endpoint is `http://localhost:8080/darija-translator-api/api/translate`; the audio endpoint is `/audio` appended to that URL, and read-aloud audio is `/speech`. Live Gemini requests require a valid server-side key and an audio-capable configured model. Without a provider key, the API still responds with its safe `502` error contract.

## Verify the audio API

Set the client credentials in the PowerShell session that will make the request. Use a short supported audio file at or below 10 MiB:

```powershell
$env:API_USERNAME = 'api-demo'
$env:API_PASSWORD = 'replace-with-a-local-password'
$audioBytes = [IO.File]::ReadAllBytes('clients\python\speech.wav')
$body = @{
  audioBase64 = [Convert]::ToBase64String($audioBytes)
  mimeType = 'audio/wav'
} | ConvertTo-Json -Compress
$pair = '{0}:{1}' -f $env:API_USERNAME, $env:API_PASSWORD
$token = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($pair))
Invoke-RestMethod -Uri 'http://localhost:8080/darija-translator-api/api/translate/audio' `
  -Method Post -Headers @{ Authorization = "Basic $token" } `
  -ContentType 'application/json' -Body $body
```

The success response contains `transcription` and `translation`. Do not put actual API passwords or Gemini keys in source files or commit them.

Verify read-aloud speech generation with the same credentials. The response is WAV audio, so write it to a file:

```powershell
$body = @{ text = 'صباح الخير' } | ConvertTo-Json -Compress
Invoke-WebRequest -Uri 'http://localhost:8080/darija-translator-api/api/translate/speech' `
  -Method Post -Headers @{ Authorization = "Basic $token" } `
  -ContentType 'application/json' -Body $body -OutFile 'clients\speech-check.wav'
```

The endpoint accepts up to 2,000 characters and returns `audio/wav`. `GEMINI_TTS_MODEL` and `GEMINI_TTS_VOICE` control the Gemini voice; they default to `gemini-3.8-flash-lite-tts` and `Kore`.

## Run each client

### Chrome extension

1. Open `chrome://extensions`, enable Developer mode, and load `clients/chrome-extension/` as an unpacked extension.
2. Copy the generated extension ID into backend `CORS_ALLOWED_ORIGINS`, then restart the API.
3. Open the side panel, set the API URL and Basic credentials, and approve host access.
4. Click **Record voice** to dictate. If Chrome blocks microphone access, click **Enable microphone**, allow access on the permission page, close that tab, and record again. Stop the recording, review the transcript, then translate.
5. Click the speaker button to read the Arabic-script Darija translation aloud; click it again to stop.

### PHP web client

Set the client environment and start PHP from the repository root. The PHP upload settings permit the API's 10 MiB limit:

```powershell
$env:API_URL = 'http://localhost:8080/darija-translator-api/api/translate'
$env:API_USERNAME = 'api-demo'
$env:API_PASSWORD = 'floghita'
php -d upload_max_filesize=10M -d post_max_size=14M -S 127.0.0.1:8081 -t clients/php
```

Open `http://127.0.0.1:8081` and submit text or click **Record voice** to dictate.

### Python CLI

Set `API_URL`, `API_USERNAME`, and `API_PASSWORD` in the Python process environment, then run either:

```powershell
$env:API_URL = 'http://localhost:8080/darija-translator-api/api/translate'
$env:API_USERNAME = 'api-demo'
$env:API_PASSWORD = 'floghita'
python clients/python/app.py --text 'Good morning'
python clients/python/app.py --audio 'clients\python\speech.wav'
```

### Expo / React Native mobile app

Install and launch the app from the repository root:

```powershell
npm --prefix clients/mobile ci
npm --prefix clients/mobile start
```

The default endpoint targets Android emulator host `10.0.2.2`. Use `localhost` for the iOS simulator or a device-reachable HTTPS API URL for a physical device. Enter API credentials in the app, tap **Record voice**, tap **Stop recording** to fill the text box with the transcript, then tap **Translate to Darija** and use the speaker button to hear the result.

## Tests and feature workflow

Run the backend and client checks listed in [audio-feature-workflow.md](audio-feature-workflow.md). The same document describes the feature implementation sequence, per-client test commands, commit messages, and branch merge workflow. Use [the demo script](demo-script.md) to prepare the five-minute recording required by the assignment; the recording itself is not included in the repository.