# Five-minute demo walkthrough

**Recording status:** The walkthrough is prepared but the video has not been recorded. Record the final screen capture as `docs/demo-video.mp4` after a valid Gemini API key and all runtime prerequisites are available.

Before recording, start the secured API with `API_USERNAME`, `API_PASSWORD`, `GEMINI_API_KEY`, and `CORS_ALLOWED_ORIGINS` configured. Have Chrome with the extension loaded, the PHP server, Python, and an Android/iOS simulator or device ready. Hide credentials and API keys from the capture.

| Time | Demo segment | Show |
| --- | --- | --- |
| 0:00–0:30 | Architecture | Explain the shared Jakarta REST endpoint, server-side Gemini integration, Basic authentication, and the four clients. |
| 0:30–1:15 | API | Submit a valid authenticated JSON request and show the Darija response; briefly show a missing-auth `401` and blank-text `400`. |
| 1:15–2:00 | Chrome | Select a sentence on a webpage, use **Translate selection to Darija**, and show the text and translation in the side panel. |
| 2:00–2:40 | PHP | Submit a phrase in the PHP form and show its translated result and an API error state. |
| 2:40–3:20 | Python | Translate a phrase using the interactive CLI and show the successful output. |
| 3:20–4:10 | Mobile | Enter text and API credentials in the React Native screen; show loading, translation, and authentication/provider error handling. |
| 4:10–4:45 | Security | Point out that the Gemini key stays server-side, client credentials are configurable, remote API URLs use HTTPS, and Chrome CORS is exact-origin allowlisted. |
| 4:45–5:00 | Wrap-up | Show the UML diagrams, test commands, and feature-oriented Git history. |

## Recording checklist

- Use a working Gemini key and a demo Basic-auth account; do not reveal either secret.
- Add the actual unpacked extension ID to `CORS_ALLOWED_ORIGINS` and restart the API before recording Chrome.
- Verify PHP, Python, and the mobile simulator/device can reach the same API URL.
- Capture the complete five-minute flow, save it as `docs/demo-video.mp4`, and add it to the final delivery commit.