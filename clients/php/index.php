<?php
$apiUrl = getenv('API_URL') ?: 'http://localhost:8080/darija-translator-api/api/translate';
$apiUsername = getenv('API_USERNAME') ?: '';
$apiPassword = getenv('API_PASSWORD') ?: '';
$text = '';
$translation = null;
$error = null;

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $submittedText = $_POST['text'] ?? '';
    $text = is_string($submittedText) ? $submittedText : '';

    if (trim($text) === '') {
        $error = 'Enter some text to translate.';
    } elseif ($apiUsername === '' || $apiPassword === '') {
        $error = 'Configure API_USERNAME and API_PASSWORD in the PHP server environment.';
    } else {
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
            $requestBody = json_encode(
                ['text' => $text],
                JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE
            );
            $requestContext = stream_context_create([
                'http' => [
                    'method' => 'POST',
                    'header' => implode("\r\n", [
                        'Content-Type: application/json',
                        'Accept: application/json',
                        'Authorization: Basic ' . base64_encode($apiUsername . ':' . $apiPassword)
                    ]),
                    'content' => $requestBody,
                    'timeout' => 50,
                    'follow_location' => 0,
                    'ignore_errors' => true
                ]
            ]);

            $responseBody = @file_get_contents($apiUrl, false, $requestContext);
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
                        && is_array($responseData['error'] ?? null)
                        && is_string($responseData['error']['message'] ?? null)
                        ? $responseData['error']['message']
                        : null;
                    $error = $providerMessage ?: "The API returned HTTP {$statusCode}.";
                } elseif (!is_array($responseData)
                    || !is_string($responseData['translation'] ?? null)
                    || trim($responseData['translation']) === '') {
                    $error = 'The API returned an invalid translation response.';
                } else {
                    $translation = $responseData['translation'];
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
        <textarea id="text" name="text" required><?= escapeHtml($text) ?></textarea>
        <button type="submit">Translate</button>
    </form>

    <?php if ($error !== null): ?>
        <p class="message error" role="alert"><?= escapeHtml($error) ?></p>
    <?php endif; ?>

    <?php if ($translation !== null): ?>
        <section class="message translation" aria-live="polite">
            <h2>Translation</h2>
            <p lang="ary"><?= escapeHtml($translation) ?></p>
        </section>
    <?php endif; ?>
</main>
</body>
</html>