# PHP client

This dependency-free web client posts typed text to the shared translation API and lets users review a transcript from browser-recorded speech before translating it. Translations can be read aloud using backend-generated WAV audio, with the browser's speech voice as a fallback. The API endpoint and Basic-auth credentials are read from the PHP server process environment; they are not sent to the browser or stored in PHP source.

Page logic and HTML are in `index.php`; browser behavior and presentation rules are in `js/app.js` and `css/style.css`. The PHP same-origin audio proxy is in `api.php` so API credentials stay server-side.

## Configure and run

Install PHP 8.1 or later with the CLI and stream-wrapper support. From the repository root, set the client environment and start PHP's development server:

```powershell
$env:API_URL = 'http://localhost:8080/darija-translator-api/api/translate'
$env:API_USERNAME = 'your-api-username'
$env:API_PASSWORD = 'your-api-password'
php -d post_max_size=14M -S 127.0.0.1:8081 -t clients/php
```

`API_URL` must be the backend translation endpoint itself, ending in `/api/translate` (the WAR context may differ from the local example). Do not set it to the PHP client URL, a site home page, or only the backend host. If you change the environment variables while PHP is running, stop and restart the PHP server so it receives the updated values. A `200` response with `text/html` usually means the configured URL reaches a web page or deployment welcome page instead of the JSON API.

Open `http://127.0.0.1:8081` to submit text or click **Record voice**, grant microphone access, and stop when you are ready. The detected transcript is placed in the editor for review; click **Translate to Darija** when it is ready. Click **Read aloud** on the result to request generated speech. Microphone access requires localhost or HTTPS. Recordings must be 10 MiB or smaller and use a supported browser recording format. Audio transcription uses `/audio/transcription` and falls back to `/audio` for older backends; speech uses `/speech`. Use an HTTPS `API_URL` for remote servers; plain HTTP is accepted only for loopback development endpoints. The server-side PHP process sends the configured credentials in the Basic `Authorization` header.

The form handles blank input, microphone permission errors, unsupported/oversized recordings, API/authentication errors, invalid response data, and network failures. User text and returned translations are HTML-escaped before rendering. Run `php -l clients/php/index.php` and `php -l clients/php/api.php` to check PHP syntax.