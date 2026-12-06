# PHP client

This dependency-free web client posts text or browser-recorded speech to the shared translation API and renders the returned Darija text. For audio, it also displays the detected speech. The API endpoint and Basic-auth credentials are read from the PHP server process environment; they are not sent to the browser or stored in PHP source.

## Configure and run

Install PHP 8.1 or later with the CLI and stream-wrapper support. From the repository root, set the client environment and start PHP's development server:

```powershell
$env:API_URL = 'http://localhost:8080/darija-translator-api/api/translate'
$env:API_USERNAME = 'your-api-username'
$env:API_PASSWORD = 'your-api-password'
php -d post_max_size=14M -S 127.0.0.1:8081 -t clients/php
```

Open `http://127.0.0.1:8081` to submit text or click **Record voice**, grant microphone access, and click **Stop recording and send**. The browser sends the recording automatically; no audio file is selected. Microphone access requires localhost or HTTPS. Recordings must be 10 MiB or smaller and use a supported browser recording format. Audio requests use the API endpoint with `/audio` appended. Use an HTTPS `API_URL` for remote servers; plain HTTP is accepted only for loopback development endpoints. The server-side PHP process sends the configured credentials in the Basic `Authorization` header.

The form handles blank input, microphone permission errors, unsupported/oversized recordings, API/authentication errors, invalid response data, and network failures. User text, detected speech, and returned translations are HTML-escaped before rendering. Run `php -l clients/php/index.php` to check PHP syntax.