# Project walkthrough

## What the project does

The app has one secured translation API and several clients. A client submits text or microphone audio, the API calls Gemini on the server, and the result is returned to the client. The API key stays on the server; clients send only the API Basic-auth credentials configured for that server.

## Backend in one minute

The Jakarta backend is under `backend/src/main/java/com/darija`:

- `web/` is the HTTP boundary. `TranslatorApplication` enables `/api` and Basic authentication; `BackendController` validates requests and calls business services. The CORS filter allows explicitly configured browser origins.
- `exceptions/` contains the shared provider exception and HTTP exception mappers, keeping error handling separate from the endpoint layer.
- `models/` contains the JSON request and response objects exchanged with clients.
- `business/` defines service and provider interfaces, the small service implementations, and shared business types. Keeping interfaces separate from implementations makes provider behavior replaceable and testable.
- `business/provider/` contains the Gemini adapters for text translation, audio transcription/translation, and speech synthesis. These adapters make the outbound provider requests and parse their responses.
- `context/` contains the environment-backed identity store that checks API Basic-auth credentials and grants the translator role.

Typical text path: client → `BackendController` → `TranslationService` → `TranslationProvider` → Gemini → JSON response. Audio uses the parallel audio service/provider path; speech playback uses the speech service/provider path.

## Client map

- `clients/chrome-extension/` is the Manifest V3 side panel. `manifest.json` and the two HTML pages stay at the root; browser JavaScript is in `js/`, stylesheets are in `css/`, and automated logic tests are in `tests/`. The service worker hands selected webpage text to the panel. Audio is recorded in the panel, transcribed by the API, shown for review, then translated after the user presses the translate button.
- `clients/mobile/` is the Expo/React Native app. `App.js` manages screen state, permissions, recording, and API calls. `styles/AppStyles.js` contains `StyleSheet` presentation rules; React Native uses JavaScript styles rather than browser CSS.
- `clients/php/` is the web form/API client. `index.php` handles server-side input validation and authenticated API requests; `css/style.css` handles its presentation, and browser JavaScript records audio.
- `clients/python/` is the command-line client. `app.py` validates configuration, records microphone audio as WAV when requested, and sends authenticated HTTP requests.

## User-visible request flows

1. **Text:** the client validates non-empty text and credentials, posts JSON to `/api/translate`, then displays the Darija response.
2. **Voice:** the client asks for microphone access, captures audio, and sends Base64 audio plus its MIME type. The transcript is put in an editable field so the user can correct it before requesting translation.
3. **Read aloud:** the Chrome extension requests generated WAV audio from `/api/translate/speech`; the mobile client uses the device's Arabic speech voice.

The API limits audio to 10 MiB, checks its MIME type, protects endpoints with Basic authentication, and returns generic provider errors rather than leaking upstream details. Browser origins are additionally controlled by `CORS_ALLOWED_ORIGINS` (CORS is not a substitute for authentication).

## Short presentation order

1. Show this client-to-API architecture and explain why one backend serves multiple frontends.
2. Walk through `BackendController` → service interface/implementation → Gemini provider to explain separation of responsibilities.
3. Demonstrate a text translation, then record speech, review the transcript, and translate it.
4. Point out the environment-based secrets, request validation, and tests for success and error paths.