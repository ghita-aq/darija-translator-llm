<?php
$apiUrl = getenv('API_URL') ?: 'http://localhost:8080/darija-translator-api/api/translate';
$apiUsername = getenv('API_USERNAME') ?: '';
$apiPassword = getenv('API_PASSWORD') ?: '';
$text = '';
$transcription = null;
$translation = null;
$error = null;

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $submittedText = $_POST['text'] ?? '';
    $text = is_string($submittedText) ? $submittedText : '';
    $audioUpload = $_FILES['audio'] ?? null;
    $audioSubmitted = is_array($audioUpload) && ($audioUpload['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE;
    $requestUrl = $apiUrl;
    $requestBody = null;

    if ($audioSubmitted) {
        if (($audioUpload['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            $error = 'The audio file could not be uploaded. Choose a file no larger than 10 MiB.';
        } elseif ((int) ($audioUpload['size'] ?? 0) < 1) {
            $error = 'Choose a non-empty audio file.';
        } elseif ((int) $audioUpload['size'] > 10 * 1024 * 1024) {
            $error = 'Audio files must be 10 MiB or smaller.';
        } elseif (!is_uploaded_file($audioUpload['tmp_name'] ?? '')) {
            $error = 'The uploaded audio file is invalid.';
        } else {
            $audioBytes = @file_get_contents($audioUpload['tmp_name']);
            if ($audioBytes === false) {
                $error = 'Could not read the uploaded audio file.';
            } else {
                $mimeType = strtolower(trim(explode(';', (string) ($audioUpload['type'] ?? ''))[0]));
                $extension = strtolower(pathinfo((string) ($audioUpload['name'] ?? ''), PATHINFO_EXTENSION));
                $mimeTypesByExtension = [
                    'aac' => 'audio/aac', 'aif' => 'audio/aiff', 'aiff' => 'audio/aiff',
                    'alaw' => 'audio/alaw', 'flac' => 'audio/flac', 'l16' => 'audio/l16',
                    'm4a' => 'audio/m4a', 'mp3' => 'audio/mp3', 'mp4' => 'audio/mp4',
                    'mulaw' => 'audio/mulaw', 'ogg' => 'audio/ogg', 'opus' => 'audio/opus',
                    'wav' => 'audio/wav', 'webm' => 'audio/webm'
                ];
                $supportedAudioTypes = [
                    'audio/aac', 'audio/aiff', 'audio/alaw', 'audio/flac', 'audio/l16', 'audio/m4a',
                    'audio/mp3', 'audio/mp4', 'audio/mpeg', 'audio/mulaw', 'audio/ogg', 'audio/opus',
                    'audio/wav', 'audio/webm'
                ];
                if (!in_array($mimeType, $supportedAudioTypes, true)) {
                    $mimeType = $mimeTypesByExtension[$extension] ?? $mimeType;
                }
                $requestUrl = rtrim($apiUrl, '/') . '/audio';
                $requestBody = json_encode([
                    'audioBase64' => base64_encode($audioBytes),
                    'mimeType' => $mimeType
                ], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
            }
        }
    } elseif (trim($text) === '') {
        $error = 'Enter text or choose an audio file to translate.';
    } else {
        $requestBody = json_encode(
            ['text' => $text],
            JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE
        );
    }

    if ($error === null && ($apiUsername === '' || $apiPassword === '')) {
        $error = 'Configure API_USERNAME and API_PASSWORD in the PHP server environment.';
    } elseif ($error === null) {
        $apiParts = parse_url($apiUrl);
        if (!is_array($apiParts)) {
            $apiParts = [];
        }
        $scheme = strtolower($apiParts['scheme'] ?? '');
        $host = strtolower(trim($apiParts['host'] ?? '', '[]'));
        $isLoopback = in_array($host, ['localhost', '127.0.0.1', '::1'], true);
        $hasCredentialsInUrl = isset($apiParts['user']) || isset($apiParts['pass']);

        if (!in_array($scheme, ['http', 'https'], true)
            || ($scheme !== 'https' && !$isLoopback)
            || $hasCredentialsInUrl) {
            $error = 'API_URL must use HTTPS outside localhost and must not contain credentials.';
        } else {
            $requestContext = stream_context_create([
                'http' => [
                    'method' => 'POST',
                    'header' => implode("\r\n", [
                        'Content-Type: application/json',
                        'Accept: application/json',
                        'Authorization: Basic ' . base64_encode($apiUsername . ':' . $apiPassword)
                    ]),
                    'content' => $requestBody,
                    'timeout' => 90,
                    'follow_location' => 0,
                    'ignore_errors' => true
                ]
            ]);

            $responseBody = @file_get_contents($requestUrl, false, $requestContext);
            $statusCode = 0;
            foreach ($http_response_header ?? [] as $responseHeader) {
                if (preg_match('/^HTTP\/\S+\s+(\d{3})/', $responseHeader, $matches)) {
                    $statusCode = (int) $matches[1];
                }
            }

            if ($responseBody === false) {
                $error = 'Could not reach the translation API.';
            } else {
                $responseData = json_decode($responseBody, true);
                if ($statusCode < 200 || $statusCode >= 300) {
                    $providerMessage = is_array($responseData)
                        && is_string($responseData['message'] ?? null)
                        ? $responseData['message']
                        : null;
                    $error = $providerMessage ?: "The API returned HTTP {$statusCode}.";
                } elseif (!is_array($responseData)
                    || !is_string($responseData['translation'] ?? null)
                    || trim($responseData['translation']) === '') {
                    $error = $audioSubmitted
                        ? 'The API returned an invalid audio translation response.'
                        : 'The API returned an invalid translation response.';
                } else {
                    $translation = $responseData['translation'];
                    if ($audioSubmitted) {
                        if (!is_string($responseData['transcription'] ?? null)
                            || trim($responseData['transcription']) === '') {
                            $translation = null;
                            $error = 'The API returned an invalid audio transcription.';
                        } else {
                            $transcription = $responseData['transcription'];
                        }
                    }
                }
            }
        }
    }
}

function escapeHtml(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}
?>
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Darija Translator</title>
    <style>
        :root { font-family: "Segoe UI", sans-serif; color: #172033; background: #f3f6fb; }
        body { max-width: 760px; margin: 40px auto; padding: 0 18px; }
        main { padding: 28px; border: 1px solid #dfe5ef; border-radius: 14px; background: #fff; }
        h1 { margin-top: 0; color: #173b6c; }
        label { display: block; margin: 16px 0 7px; font-weight: 600; }
        textarea { box-sizing: border-box; width: 100%; min-height: 150px; padding: 12px; border: 1px solid #cbd3e1; border-radius: 8px; font: inherit; }
        button { margin-top: 14px; padding: 11px 18px; border: 0; border-radius: 8px; color: white; background: #2456a6; font: inherit; font-weight: 700; cursor: pointer; }
        .message { margin-top: 18px; padding: 12px; border-radius: 8px; white-space: pre-wrap; }
        .error { color: #8b1e25; background: #fff0f0; }
        .translation { color: #142a24; background: #edf8f2; line-height: 1.7; }
    </style>
</head>
<body>
<main>
    <h1>Darija Translator</h1>
    <p>Enter text to translate into Moroccan Arabic (Darija).</p>
    <form method="post">
        <label for="text">Text to translate</label>
        <textarea id="text" name="text"><?= escapeHtml($text) ?></textarea>
        <label for="audio">Or choose an audio file (10 MiB maximum)</label>
        <input id="audio" name="audio" type="file" accept="audio/*">
        <button type="submit">Transcribe and translate</button>
    </form>

    <?php if ($error !== null): ?>
        <p class="message error" role="alert"><?= escapeHtml($error) ?></p>
    <?php endif; ?>

    <?php if ($translation !== null): ?>
        <section class="message translation" aria-live="polite">
            <?php if ($transcription !== null): ?>
                <h2>Detected text</h2>
                <p lang="und"><?= escapeHtml($transcription) ?></p>
            <?php endif; ?>
            <h2>Translation</h2>
            <p lang="ary"><?= escapeHtml($translation) ?></p>
        </section>
    <?php endif; ?>
</main>
</body>
</html>