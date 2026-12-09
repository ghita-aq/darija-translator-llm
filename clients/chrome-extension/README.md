# Chrome extension

This Manifest V3 extension adds a context-menu action for selected webpage text and opens the Chrome side panel to translate it through the shared Jakarta REST API.

The extension manifest and HTML pages remain at the extension root; browser scripts are in `js/` and stylesheets are in `css/`. Tests stay in `tests/` and check these resource paths.

## Install for development

1. Start the backend and configure `API_USERNAME`, `API_PASSWORD`, and `GEMINI_API_KEY` on the server. `GEMINI_TTS_MODEL` and `GEMINI_TTS_VOICE` are optional and default to `gemini-3.8-flash-lite-tts` and `Kore`.
2. Open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**.
3. Select `clients/chrome-extension/` as the extension directory. Copy the extension ID shown by Chrome.
4. Configure the backend's `CORS_ALLOWED_ORIGINS` with the exact origin `chrome-extension://<extension-id>`, then restart the backend.
5. Open the extension side panel, set the API URL (default: `http://localhost:8080/darija-translator-api/api/translate`), enter the API Basic-auth username and password, and save. Approve Chrome's host-access prompt.
6. Select text on a webpage, right-click, choose **Translate selection to Darija**, and view the result in the side panel.

To translate speech, click **Record voice** in the side panel. Chrome may not show a microphone prompt inside the side panel, so if access is blocked click **Enable microphone** to open the extension's permission page, allow access there, then close that tab and record again. Click **Stop recording** to end capture and send the 16 kHz mono WAV to the configured endpoint with `/audio/transcription` appended. Review or edit the transcript in the text box, then click **Translate to Darija** when you are ready. No audio file is selected or uploaded manually. Recordings must be 10 MiB or smaller and use a format supported by the browser and API.

Translations are always written in Arabic-script Darija, never Latin script or Arabizi. Click the speaker button next to the translation to read it aloud: the extension requests natural Darija audio from `/speech` and plays the returned WAV. If the request fails, it falls back to the best Arabic voice installed in Chrome (`ar-MA`, then `ar-DZ`/`ar-TN`, then any `ar` voice). Click the speaker button again while it is reading to stop the playback.

The extension never contains the Gemini provider key. The API username and password are entered by the user and kept in the extension's local storage; use a trusted browser profile and a protected backend connection when using the extension beyond local development.

Run the extension logic tests from the repository root with `npm --prefix clients/chrome-extension test`.