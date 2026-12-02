# Backend API

The service is a Jakarta EE 10 WAR. It requires a Jakarta EE runtime that supports Jakarta REST and Jakarta Security, such as Payara Micro.

## Server configuration

Set these variables in the server process environment; do not put real values in source control:

| Variable | Purpose | Required |
| --- | --- | --- |
| `API_USERNAME` | Basic-auth username accepted by the translation API | Yes |
| `API_PASSWORD` | Basic-auth password accepted by the translation API | Yes |
| `GEMINI_API_KEY` | Server-side Google Gemini credential | Yes, for live translations |
| `GEMINI_MODEL` | Gemini model name; defaults to `gemini-3.5-flash-lite` | No |
| `CORS_ALLOWED_ORIGINS` | Comma-separated exact browser origins allowed to call the API | No |

The API uses HTTP Basic authentication and grants the `translator` role only when both configured credentials match. If either credential is absent, authentication fails closed.
For the Chrome extension, add its `chrome-extension://<extension-id>` origin to `CORS_ALLOWED_ORIGINS`; origins not explicitly listed are denied.
The default model uses Google's current stable Gemini 3.5 Flash-Lite `generateContent` endpoint; see the [Gemini API model catalog](https://ai.google.dev/gemini-api/docs/models) for model status and configuration.

## Build and deploy

From the repository root, build and test the WAR with `mvn -f backend\pom.xml package`. Deploy `backend\target\darija-translator-api.war` to a Jakarta EE 10-compatible runtime. The endpoint is `POST /darija-translator-api/api/translate` and accepts `{"text":"Hello"}`.

See the root `README.md` for runnable client setup and end-to-end verification instructions.