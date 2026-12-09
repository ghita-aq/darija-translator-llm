<?php
// Server-side entry point: validate form data, call the shared API, and prepare escaped page output.
$apiUrl = getenv('API_URL') ?: 'http://localhost:8080/darija-translator-api/api/translate';
$apiUsername = getenv('API_USERNAME') ?: '';
$apiPassword = getenv('API_PASSWORD') ?: '';
require_once __DIR__ . '/api.php';
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_GET['action'])) {
    handleClientApiAction((string) $_GET['action'], $apiUrl, $apiUsername, $apiPassword);
}
$text = '';
$translation = null;
$error = null;
$settingsError = clientApiConfigError($apiUrl, $apiUsername, $apiPassword);

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $submittedText = $_POST['text'] ?? '';
    $text = is_string($submittedText) ? $submittedText : '';
    if (trim($text) === '') {
        $error = 'Enter text to translate.';
    } elseif (($configError = clientApiConfigError($apiUrl, $apiUsername, $apiPassword)) !== null) {
        $error = $configError;
    } else {
        [$statusCode, $responseBody, $responseContentType] = clientApiRequest(
            $apiUrl, ['text' => $text], $apiUsername, $apiPassword
        );
        if ($statusCode < 200 || $statusCode >= 300 || $responseBody === false) {
            $error = clientApiErrorMessage($statusCode, $responseBody);
        } else {
            $responseData = json_decode($responseBody, true);
            if (json_last_error() !== JSON_ERROR_NONE) {
                $contentType = $responseContentType !== '' ? " (Content-Type: {$responseContentType})" : '';
                $error = "The backend returned HTTP {$statusCode} with a non-JSON response{$contentType}. Set API_URL in the PHP server environment to the backend URL ending in /api/translate (local example: http://localhost:8080/darija-translator-api/api/translate), not the PHP client page. Restart PHP after changing it.";
            } elseif (!is_array($responseData)
                || !is_string($responseData['translation'] ?? null)
                || trim($responseData['translation']) === '') {
                $error = "The API returned HTTP {$statusCode} JSON without a non-empty 'translation' field. Expected a response like {\"translation\":\"...\"}.";
            } else {
                $translation = $responseData['translation'];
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
    <link rel="stylesheet" href="css/style.css">
</head>
<body>
<main class="app-shell">
    <header class="hero">
        <p class="eyebrow">Moroccan Arabic</p>
        <h1>Darija Translator</h1>
        <p>Speak, review, and translate with confidence.</p>
    </header>

    <section class="card settings-card" aria-labelledby="settings-heading">
        <div class="settings-heading">
            <div class="connection-mark <?= $settingsError === null ? 'connected' : 'disconnected' ?>" aria-hidden="true">
                <?= $settingsError === null ? '✓' : '!' ?>
            </div>
            <div class="settings-copy">
                <h2 id="settings-heading">API settings</h2>
                <p><?= $settingsError === null ? 'Connected using server-managed credentials.' : 'The PHP server needs API configuration.' ?></p>
            </div>
            <span class="connection-badge <?= $settingsError === null ? 'connected' : 'disconnected' ?>">
                <?= $settingsError === null ? 'Ready' : 'Setup needed' ?>
            </span>
        </div>
        <details class="settings-details">
            <summary>Connection details</summary>
            <dl>
                <div>
                    <dt>Translation endpoint</dt>
                    <dd><code><?= escapeHtml($apiUrl) ?></code></dd>
                </div>
                <div>
                    <dt>Authentication</dt>
                    <dd>HTTP Basic credentials are kept on the PHP server.</dd>
                </div>
            </dl>
        </details>
        <?php if ($settingsError !== null && $error === null): ?>
            <p class="configuration-error" role="alert"><?= escapeHtml($settingsError) ?></p>
        <?php endif; ?>
    </section>

    <form id="translation-form" method="post" class="card" data-api-configured="<?= $settingsError === null ? 'true' : 'false' ?>">
        <h2 class="section-title">Text to translate</h2>
        <label class="visually-hidden" for="text">Text to translate</label>
        <div class="text-area-wrapper">
            <textarea id="text" name="text" rows="6" placeholder="Type or dictate a message…" required><?= escapeHtml($text) ?></textarea>
            <button id="record-button" class="mic-button" type="button" aria-label="Record voice" title="Record voice">
                <svg class="mic-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 14.5a3.5 3.5 0 0 0 3.5-3.5V5a3.5 3.5 0 1 0-7 0v6a3.5 3.5 0 0 0 3.5 3.5Zm-1.75 2.7v2.05H7.5a.75.75 0 0 0 0 1.5h9a.75.75 0 0 0 0-1.5h-2.75v-2.05A6.01 6.01 0 0 0 18 11.25a.75.75 0 0 0-1.5 0A4.5 4.5 0 0 1 12 15.75a4.5 4.5 0 0 1-4.5-4.5.75.75 0 0 0-1.5 0 6.01 6.01 0 0 0 4.25 5.95Z"/>
                </svg>
                <svg class="stop-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M7 7h10v10H7z"/>
                </svg>
            </button>
        </div>
        <p class="helper-text">Your voice transcript appears here so you can review it before translating.</p>
        <button id="translate-button" class="button-primary" type="submit">Translate to Darija</button>
    </form>

    <p id="status" class="status-message<?= $error !== null ? ' visible error' : '' ?>" role="status" aria-live="polite" aria-atomic="true">
        <?= $error !== null ? escapeHtml($error) : '' ?>
    </p>

    <section class="card result-card" id="translation-card" aria-labelledby="result-heading" <?= $translation === null ? 'hidden' : '' ?>>
        <div class="result-heading">
            <div>
                <p class="eyebrow">Darija</p>
                <h2 id="result-heading">Translation</h2>
            </div>
            <button id="speech-button" class="speaker-button" type="button" aria-label="Read translation aloud" title="Read aloud" <?= $translation === null ? 'disabled' : '' ?>>
                <svg class="speaker-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 9.25v5.5h3.25L12 18.25V5.75l-4.75 3.5H4Zm11.8-2.9a.75.75 0 0 0-1.1 1.02 6.15 6.15 0 0 1 0 9.26.75.75 0 1 0 1.1 1.02 7.65 7.65 0 0 0 0-11.3Zm2.9-2.1a.75.75 0 0 0-1.05 1.07 10.45 10.45 0 0 1 0 13.36.75.75 0 1 0 1.05 1.07 11.95 11.95 0 0 0 0-15.5Z"/>
                </svg>
                <svg class="speaker-stop-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M7 7h10v10H7z"/>
                </svg>
            </button>
        </div>
        <p id="translation-result" lang="ary" dir="rtl" data-translation="<?= escapeHtml($translation ?? '') ?>"><?= $translation !== null ? escapeHtml($translation) : '' ?></p>
        <audio id="speech-player" controls hidden></audio>
    </section>
</main>
<script src="js/app.js" defer></script>
</body>
</html>