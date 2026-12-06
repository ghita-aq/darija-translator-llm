# Five-minute demo walkthrough

**Recording status:** The walkthrough is prepared but the video has not been recorded. Record the final screen capture as `docs/demo-video.mp4` after a valid Gemini API key and all runtime prerequisites are available.

Before recording, start the secured API with `API_USERNAME`, `API_PASSWORD`, `GEMINI_API_KEY`, and `CORS_ALLOWED_ORIGINS` configured. Have Chrome with the extension loaded, the PHP server, Python, and an Android/iOS simulator or device ready. Hide credentials and API keys from the capture.

| Time | Demo segment | Show |
| --- | --- | --- |
| 0:00–0:25 | Architecture | Explain the shared Jakarta REST endpoints, Basic authentication, backend Gemini integration, and the four clients. |
| 0:25–1:05 | API | Submit text and audio JSON requests; show transcription plus Darija output, then briefly show missing-auth `401` and invalid-input `400`. |
| 1:05–1:55 | Chrome | Select webpage text for translation, then upload an audio clip in the side panel and show detected text and translation. |
| 1:55–2:30 | PHP | Submit an audio file through the web form and show the detected transcript and translated result. |
| 2:30–3:05 | Python | Run `python clients/python/app.py --audio path\to\speech.wav` and show both output fields. |
| 3:05–4:00 | Mobile | Choose an audio file in the React Native app; show loading, transcript, translation, and an API error state. |
| 4:00–4:35 | Security | Point out that the Gemini key stays server-side, clients send Basic credentials to the API, remote endpoints use HTTPS, and Chrome CORS is exact-origin allowlisted. |
| 4:35–5:00 | Workflow | Show the UML diagrams, test commands, audio-feature workflow, and feature-oriented Git commits. |

## Recording checklist

- Use a working Gemini key and a demo Basic-auth account; do not reveal either secret.
- Add the actual unpacked extension ID to `CORS_ALLOWED_ORIGINS` and restart the API before recording Chrome.
- Verify PHP, Python, and the mobile simulator/device can reach the same API URL.
- Prepare a short audio sample in a supported format and keep it at or below 10 MiB.
- Capture the complete five-minute flow, save it as `docs/demo-video.mp4`, and add it to the final delivery commit.