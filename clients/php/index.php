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
    $submittedAudio = $_POST['audioBase64'] ?? '';
    $audioBase64 = is_string($submittedAudio) ? trim($submittedAudio) : '';
    $submittedMimeType = $_POST['mimeType'] ?? '';
    $audioSubmitted = $audioBase64 !== '';
    $requestUrl = $apiUrl;
    $requestBody = null;

    if ($audioSubmitted) {
        if (strlen($audioBase64) > (int) ceil((10 * 1024 * 1024) / 3) * 4) {
            $error = 'Audio recordings must be 10 MiB or smaller.';
        } else {
            $audioBytes = base64_decode($audioBase64, true);
            if ($audioBytes === false) {
                $error = 'The microphone recording is invalid.';
            } elseif ($audioBytes === '') {
                $error = 'Record some audio before submitting.';
            } elseif (strlen($audioBytes) > 10 * 1024 * 1024) {
                $error = 'Audio recordings must be 10 MiB or smaller.';
            } else {
                $mimeType = is_string($submittedMimeType)
                    ? strtolower(trim(explode(';', $submittedMimeType)[0]))
                    : '';
                $supportedAudioTypes = [
                    'audio/mp4', 'audio/ogg', 'audio/webm'
                ];
                if (!in_array($mimeType, $supportedAudioTypes, true)) {
                    $error = 'The microphone recording uses an unsupported format.';
                } else {
                    $requestUrl = rtrim($apiUrl, '/') . '/audio';
                    $requestBody = json_encode([
                        'audioBase64' => base64_encode($audioBytes),
                        'mimeType' => $mimeType
                    ], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
                }
            }
        }
    } elseif (trim($text) === '') {
        $error = 'Enter text to translate or record your voice.';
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
    <form id="translation-form" method="post">
        <label for="text">Text to translate</label>
        <textarea id="text" name="text"><?= escapeHtml($text) ?></textarea>
        <label for="record-audio">Voice translation</label>
        <input id="audio-base64" name="audioBase64" type="hidden">
        <input id="audio-mime-type" name="mimeType" type="hidden">
        <button id="record-audio" type="button">Record voice</button>
        <p id="recording-status" role="status" aria-live="polite"></p>
        <button type="submit">Translate text</button>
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
<script>
const form = document.querySelector("#translation-form");
const recordButton = document.querySelector("#record-audio");
const recordingStatus = document.querySelector("#recording-status");
const audioBase64Input = document.querySelector("#audio-base64");
const audioMimeTypeInput = document.querySelector("#audio-mime-type");
let microphoneStream = null;
let recorder = null;
let recordingChunks = [];

recordButton.addEventListener("click", async () => {
    if (recorder?.state === "recording") {
        recordButton.disabled = true;
        recordButton.textContent = "Sending recording…";
        recorder.stop();
        return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        setRecordingStatus("This browser does not support microphone recording.", true);
        return;
    }

    try {
        microphoneStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const supportedType = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"]
            .find((type) => MediaRecorder.isTypeSupported?.(type));
        recorder = supportedType
            ? new MediaRecorder(microphoneStream, { mimeType: supportedType })
            : new MediaRecorder(microphoneStream);
        recordingChunks = [];
        recorder.addEventListener("dataavailable", (event) => {
            if (event.data.size > 0) recordingChunks.push(event.data);
        });
        recorder.addEventListener("stop", async () => {
            microphoneStream?.getTracks().forEach((track) => track.stop());
            microphoneStream = null;
            const recording = new Blob(recordingChunks, { type: recorder.mimeType });
            const mimeType = recording.type.split(";")[0].trim().toLowerCase();
            if (!recording.size || recording.size > 10 * 1024 * 1024) {
                setRecordingStatus("Record non-empty audio that is 10 MiB or smaller.", true);
                resetRecordButton();
                return;
            }
            if (!["audio/mp4", "audio/ogg", "audio/webm"].includes(mimeType)) {
                setRecordingStatus("This browser produced an unsupported recording format.", true);
                resetRecordButton();
                return;
            }

            try {
                const bytes = new Uint8Array(await recording.arrayBuffer());
                let binary = "";
                for (let offset = 0; offset < bytes.length; offset += 0x8000) {
                    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
                }
                audioBase64Input.value = btoa(binary);
                audioMimeTypeInput.value = mimeType;
                form.requestSubmit();
            } catch {
                setRecordingStatus("Could not prepare the microphone recording.", true);
                resetRecordButton();
            }
        });
        recorder.start();
        audioBase64Input.value = "";
        audioMimeTypeInput.value = "";
        recordButton.textContent = "Stop recording and send";
        setRecordingStatus("Recording from your microphone… Click again to stop and send.");
    } catch (error) {
        microphoneStream?.getTracks().forEach((track) => track.stop());
        microphoneStream = null;
        resetRecordButton();
        setRecordingStatus(error.name === "NotAllowedError"
            ? "Microphone permission was denied. Allow microphone access and try again."
            : "Could not start microphone recording.", true);
    }
});

function setRecordingStatus(message, isError = false) {
    recordingStatus.textContent = message;
    recordingStatus.classList.toggle("error", isError);
}

function resetRecordButton() {
    recordButton.disabled = false;
    recordButton.textContent = "Record voice";
    recorder = null;
}
</script>
</body>
</html>