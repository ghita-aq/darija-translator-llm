<?php
// Keep API credentials in the PHP process; browser actions call this same-origin proxy.
function clientApiConfigError(string $apiUrl, string $username, string $password): ?string
{
    if ($username === '' || $password === '') {
        return 'Configure API_USERNAME and API_PASSWORD in the PHP server environment.';
    }

    $parts = parse_url($apiUrl);
    if (!is_array($parts)) {
        return 'API_URL must be a valid HTTP(S) URL.';
    }

    $scheme = strtolower($parts['scheme'] ?? '');
    $host = strtolower(trim($parts['host'] ?? '', '[]'));
    $isLoopback = in_array($host, ['localhost', '127.0.0.1', '::1'], true);
    if (!in_array($scheme, ['http', 'https'], true)
        || $host === ''
        || ($scheme !== 'https' && !$isLoopback)
        || isset($parts['user'])
        || isset($parts['pass'])) {
        return 'API_URL must use HTTPS outside localhost and must not contain credentials.';
    }

    $path = rtrim($parts['path'] ?? '', '/');
    if (!preg_match('~(?:^|/)api/translate$~', $path)) {
        return 'API_URL must point directly to the backend translation endpoint ending in /api/translate. For local Payara, use http://localhost:8080/darija-translator-api/api/translate, not the PHP client page URL.';
    }

    return null;
}

function clientApiEndpoint(string $apiUrl, string $pathSuffix): string
{
    $parts = parse_url($apiUrl);
    $host = $parts['host'];
    if (str_contains($host, ':') && !str_starts_with($host, '[')) {
        $host = '[' . $host . ']';
    }
    $path = rtrim($parts['path'] ?? '', '/') . $pathSuffix;
    $endpoint = $parts['scheme'] . '://' . $host;
    if (isset($parts['port'])) {
        $endpoint .= ':' . $parts['port'];
    }
    $endpoint .= $path;
    if (isset($parts['query'])) {
        $endpoint .= '?' . $parts['query'];
    }
    return $endpoint;
}

function clientApiRequest(
    string $url,
    array $payload,
    string $username,
    string $password,
    string $accept = 'application/json'
): array
{
    $requestBody = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    if ($requestBody === false) {
        return [0, false];
    }

    $requestContext = stream_context_create([
        'http' => [
            'method' => 'POST',
            'header' => implode("\r\n", [
                'Content-Type: application/json',
                'Accept: ' . $accept,
                'Authorization: Basic ' . base64_encode($username . ':' . $password)
            ]),
            'content' => $requestBody,
            'timeout' => 90,
            'follow_location' => 0,
            'ignore_errors' => true
        ]
    ]);

    $responseBody = @file_get_contents($url, false, $requestContext);
    $statusCode = 0;
    $responseContentType = '';
    foreach ($http_response_header ?? [] as $responseHeader) {
        if (preg_match('/^HTTP\/\S+\s+(\d{3})/', $responseHeader, $matches)) {
            $statusCode = (int) $matches[1];
        }
        if (preg_match('/^Content-Type:\s*(.+)$/i', $responseHeader, $matches)) {
            $responseContentType = trim($matches[1]);
        }
    }
    return [$statusCode, $responseBody, $responseContentType];
}

function clientApiErrorMessage(int $statusCode, mixed $responseBody): string
{
    if ($statusCode === 0 || $responseBody === false) {
        return 'Could not reach the translation API.';
    }
    if ($statusCode === 401) {
        return 'API authentication failed. Check API_USERNAME and API_PASSWORD.';
    }

    $responseData = json_decode($responseBody, true);
    if (is_array($responseData) && is_string($responseData['message'] ?? null)) {
        return $responseData['message'];
    }
    if (is_array($responseData) && is_array($responseData['error'] ?? null)
        && is_string($responseData['error']['message'] ?? null)) {
        return $responseData['error']['message'];
    }
    return "The API returned HTTP {$statusCode}.";
}

function clientJsonResponse(array $body, int $statusCode = 200): never
{
    http_response_code($statusCode);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function handleClientApiAction(string $action, string $apiUrl, string $username, string $password): never
{
    $configError = clientApiConfigError($apiUrl, $username, $password);
    if ($configError !== null) {
        clientJsonResponse(['message' => $configError], 500);
    }

    $contentLength = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
    if ($contentLength > 14 * 1024 * 1024) {
        clientJsonResponse(['message' => 'The request body is too large.'], 413);
    }
    $requestBody = file_get_contents('php://input');
    $request = is_string($requestBody) ? json_decode($requestBody, true) : null;
    if (!is_array($request)) {
        clientJsonResponse(['message' => 'The request body must be valid JSON.'], 400);
    }

    if ($action === 'translate') {
        $text = $request['text'] ?? null;
        if (!is_string($text) || trim($text) === '') {
            clientJsonResponse(['message' => 'Enter some text to translate.'], 400);
        }

        [$statusCode, $responseBody, $responseContentType] = clientApiRequest(
            $apiUrl, ['text' => $text], $username, $password
        );
        if ($statusCode < 200 || $statusCode >= 300 || $responseBody === false) {
            clientJsonResponse(['message' => clientApiErrorMessage($statusCode, $responseBody)], $statusCode ?: 502);
        }

        $responseData = json_decode($responseBody, true);
        $translation = is_array($responseData) ? ($responseData['translation'] ?? null) : null;
        if (!is_string($translation) || trim($translation) === '') {
            $contentType = $responseContentType !== '' ? " (Content-Type: {$responseContentType})" : '';
            clientJsonResponse([
                'message' => "The backend returned HTTP {$statusCode} without a valid JSON translation{$contentType}. Check that API_URL points directly to the backend /api/translate endpoint."
            ], 502);
        }
        clientJsonResponse(['translation' => trim($translation)]);
    }

    if ($action === 'transcribe') {
        $audioBase64 = $request['audioBase64'] ?? null;
        $mimeType = $request['mimeType'] ?? null;
        $maxBase64Length = (int) ceil((10 * 1024 * 1024) / 3) * 4;
        if (!is_string($audioBase64) || trim($audioBase64) === '') {
            clientJsonResponse(['message' => 'Record some audio before submitting.'], 400);
        }
        $audioBase64 = trim($audioBase64);
        if (strlen($audioBase64) > $maxBase64Length) {
            clientJsonResponse(['message' => 'Audio recordings must be 10 MiB or smaller.'], 413);
        }
        $audio = base64_decode($audioBase64, true);
        if ($audio === false || $audio === '') {
            clientJsonResponse(['message' => 'The microphone recording is invalid.'], 400);
        }
        if (strlen($audio) > 10 * 1024 * 1024) {
            clientJsonResponse(['message' => 'Audio recordings must be 10 MiB or smaller.'], 413);
        }
        $mimeType = is_string($mimeType) ? strtolower(trim(explode(';', $mimeType)[0])) : '';
        if (!in_array($mimeType, ['audio/mp4', 'audio/ogg', 'audio/webm'], true)) {
            clientJsonResponse(['message' => 'The microphone recording uses an unsupported format.'], 400);
        }

        $payload = ['audioBase64' => base64_encode($audio), 'mimeType' => $mimeType];
        [$statusCode, $responseBody] = clientApiRequest(
            clientApiEndpoint($apiUrl, '/audio/transcription'), $payload, $username, $password
        );
        if ($statusCode === 404) {
            // Older backend deployments may only expose the combined audio route.
            [$statusCode, $responseBody] = clientApiRequest(
                clientApiEndpoint($apiUrl, '/audio'), $payload, $username, $password
            );
        }
        if ($statusCode < 200 || $statusCode >= 300 || $responseBody === false) {
            clientJsonResponse(['message' => clientApiErrorMessage($statusCode, $responseBody)], $statusCode ?: 502);
        }

        $responseData = json_decode($responseBody, true);
        $transcription = is_array($responseData) ? ($responseData['transcription'] ?? null) : null;
        if (!is_string($transcription) || trim($transcription) === '') {
            clientJsonResponse(['message' => 'The API returned an invalid audio transcription.'], 502);
        }
        clientJsonResponse(['transcription' => trim($transcription)]);
    }

    if ($action === 'speech') {
        $text = $request['text'] ?? null;
        if (!is_string($text) || trim($text) === '') {
            clientJsonResponse(['message' => 'Enter text to read aloud.'], 400);
        }
        $text = trim($text);
        $characterCount = preg_match_all('/./us', $text);
        if ($characterCount === false || $characterCount > 2000) {
            clientJsonResponse(['message' => 'Speech text must be 2000 characters or fewer.'], 400);
        }

        [$statusCode, $responseBody] = clientApiRequest(
            clientApiEndpoint($apiUrl, '/speech'), ['text' => $text], $username, $password,
            'audio/wav, application/json'
        );
        if ($statusCode < 200 || $statusCode >= 300 || $responseBody === false) {
            clientJsonResponse(['message' => clientApiErrorMessage($statusCode, $responseBody)], $statusCode ?: 502);
        }
        if (strlen($responseBody) < 12 || substr($responseBody, 0, 4) !== 'RIFF'
            || substr($responseBody, 8, 4) !== 'WAVE') {
            clientJsonResponse(['message' => 'The speech API returned invalid audio.'], 502);
        }

        header('Content-Type: audio/wav');
        header('Content-Length: ' . strlen($responseBody));
        header('Cache-Control: no-store');
        echo $responseBody;
        exit;
    }

    clientJsonResponse(['message' => 'Unsupported API action.'], 400);
}