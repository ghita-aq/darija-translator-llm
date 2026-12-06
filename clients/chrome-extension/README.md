# Chrome extension

This Manifest V3 extension adds a context-menu action for selected webpage text and opens the Chrome side panel to translate it through the shared Jakarta REST API.

## Install for development

1. Start the backend and configure `API_USERNAME`, `API_PASSWORD`, and `GEMINI_API_KEY` on the server.
2. Open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**.
3. Select `clients/chrome-extension/` as the extension directory. Copy the extension ID shown by Chrome.
4. Configure the backend's `CORS_ALLOWED_ORIGINS` with the exact origin `chrome-extension://<extension-id>`, then restart the backend.
5. Open the extension side panel, set the API URL (default: `http://localhost:8080/darija-translator-api/api/translate`), enter the API Basic-auth username and password, and save. Approve Chrome's host-access prompt.
6. Select text on a webpage, right-click, choose **Translate selection to Darija**, and view the result in the side panel.

To translate speech, click **Record voice** in the side panel and allow microphone access when Chrome asks. Click **Stop recording & translate** to end capture and send the recording to the configured endpoint with `/audio` appended; the side panel shows the detected transcript and the Darija translation. No audio file is selected or uploaded manually. Recordings must be 10 MiB or smaller and use a format supported by the browser and API.

The extension never contains the Gemini provider key. The API username and password are entered by the user and kept in the extension's local storage; use a trusted browser profile and a protected backend connection when using the extension beyond local development.

Run the extension logic tests from the repository root with `npm --prefix clients/chrome-extension test`.