# Backend API

The service is a Jakarta EE 10 WAR. It requires a Jakarta EE runtime that supports Jakarta REST and Jakarta Security, such as Payara Micro.

## Server configuration

Set these variables in the server process environment; do not put real values in source control:

| Variable | Purpose | Required |
| --- | --- | --- |
| `API_USERNAME` | Basic-auth username accepted by the translation API | Yes |
| `API_PASSWORD` | Basic-auth password accepted by the translation API | Yes |
| `GEMINI_API_KEY` | Server-side Google Gemini credential | Yes, for live translations |
| `GEMINI_MODEL` | Gemini model name; defaults to `gemini-2.5-flash` | No |

The API uses HTTP Basic authentication and grants the `translator` role only when both configured credentials match. If either credential is absent, authentication fails closed.

## Build and deploy

From the repository root, build and test the WAR with `mvn -f backend\pom.xml package`. Deploy `backend\target\darija-translator-api.war` to a Jakarta EE 10-compatible runtime. The endpoint is `POST /darija-translator-api/api/translate` and accepts `{"text":"Hello"}`.

See the root `README.md` for runnable client setup and end-to-end verification instructions.