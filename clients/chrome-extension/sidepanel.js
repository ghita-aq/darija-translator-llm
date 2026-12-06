const settingsForm = document.querySelector("#settings-form");
const translationForm = document.querySelector("#translation-form");
const apiUrlInput = document.querySelector("#api-url");
const usernameInput = document.querySelector("#api-username");
const passwordInput = document.querySelector("#api-password");
const sourceText = document.querySelector("#source-text");
const audioButton = document.querySelector("#audio-button");
const translateButton = document.querySelector("#translate-button");
const statusMessage = document.querySelector("#status");
const transcriptionResult = document.querySelector("#transcription-result");
const translationResult = document.querySelector("#translation-result");
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const SUPPORTED_AUDIO_TYPES = new Set([
  "audio/mp4", "audio/ogg", "audio/webm"
]);

let lastSelectionId = null;
let audioStream = null;
let mediaRecorder = null;
let recordedChunks = [];

settingsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await saveSettings();
});

translationForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await translateText();
});

audioButton.addEventListener("click", async () => {
  if (mediaRecorder?.state === "recording") {
    audioButton.disabled = true;
    audioButton.textContent = "Processing recording…";
    mediaRecorder.stop();
    return;
  }
  await startAudioRecording();
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "translate-selection") {
    handleSelection(message.selection);
  }
});

window.addEventListener("DOMContentLoaded", async () => {
  const settings = await chrome.storage.local.get(["apiUrl", "username", "password"]);
  if (settings.apiUrl) apiUrlInput.value = settings.apiUrl;
  if (settings.username) usernameInput.value = settings.username;
  if (settings.password) passwordInput.value = settings.password;

  const { pendingSelection } = await chrome.storage.session.get("pendingSelection");
  if (pendingSelection) {
    await chrome.storage.session.remove("pendingSelection");
    await handleSelection(pendingSelection);
  }
});

async function saveSettings() {
  try {
    const apiUrl = apiUrlInput.value.trim();
    const parsedUrl = new URL(apiUrl);
    if (!["http:", "https:"].includes(parsedUrl.protocol) || parsedUrl.username || parsedUrl.password) {
      throw new Error("Use an HTTP(S) endpoint without credentials in its URL.");
    }
    const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(parsedUrl.hostname);
    if (parsedUrl.protocol !== "https:" && !isLoopback) {
      throw new Error("Use HTTPS for API servers outside this device.");
    }

    const originPattern = `${parsedUrl.protocol}//${parsedUrl.hostname}/*`;
    const permissionGranted = await chrome.permissions.request({ origins: [originPattern] });
    if (!permissionGranted) {
      throw new Error("Chrome did not grant access to this API host.");
    }

    await chrome.storage.local.set({
      apiUrl,
      username: usernameInput.value,
      password: passwordInput.value
    });
    setStatus("Settings saved in this extension.");
  } catch (error) {
    setStatus(error.message || "Could not save API settings.", true);
  }
}

async function translateText() {
  const text = sourceText.value;
  if (!text.trim()) {
    setStatus("Enter or select some text to translate.", true);
    return;
  }

  const settings = await chrome.storage.local.get(["apiUrl", "username", "password"]);
  if (!settings.apiUrl || !settings.username || !settings.password) {
    setStatus("Enter your API endpoint and Basic-auth credentials, then save settings.", true);
    return;
  }

  translateButton.disabled = true;
  translationResult.textContent = "";
  setStatus("Translating…");
  try {
    const response = await fetch(settings.apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Basic ${encodeBasicCredentials(settings.username, settings.password)}`
      },
      body: JSON.stringify({ text })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(body.message || body.error?.message || `Translation request failed (HTTP ${response.status}).`);
    }
    if (typeof body.translation !== "string" || !body.translation.trim()) {
      throw new Error("The API returned an empty translation.");
    }

    translationResult.textContent = body.translation;
    setStatus("Translation complete.");
  } catch (error) {
    setStatus(error.message || "Could not reach the translation API.", true);
  } finally {
    translateButton.disabled = false;
  }
}

async function startAudioRecording() {
  const settings = await chrome.storage.local.get(["apiUrl", "username", "password"]);
  if (!settings.apiUrl || !settings.username || !settings.password) {
    setStatus("Enter your API endpoint and Basic-auth credentials, then save settings.", true);
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    setStatus("This browser does not support microphone recording.", true);
    return;
  }

  try {
    audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mimeType = recordingMimeType();
    mediaRecorder = mimeType ? new MediaRecorder(audioStream, { mimeType }) : new MediaRecorder(audioStream);
    recordedChunks = [];
    mediaRecorder.addEventListener("dataavailable", (event) => {
      if (event.data.size > 0) recordedChunks.push(event.data);
    });
    mediaRecorder.addEventListener("stop", async () => {
      stopMicrophoneStream();
      const recording = new Blob(recordedChunks, { type: mediaRecorder.mimeType });
      await translateAudio(recording);
    });
    mediaRecorder.start();
    transcriptionResult.textContent = "";
    translationResult.textContent = "";
    audioButton.textContent = "Stop recording & translate";
    setStatus("Recording from your microphone…");
  } catch (error) {
    stopMicrophoneStream();
    mediaRecorder = null;
    audioButton.disabled = false;
    audioButton.textContent = "Record voice";
    setStatus(error.name === "NotAllowedError"
      ? "Microphone permission was denied. Allow microphone access and try again."
      : error.message || "Could not start microphone recording.", true);
  }
}

async function translateAudio(recording) {
  const mimeType = recording.type.split(";")[0].trim().toLowerCase();
  if (!recording.size || recording.size > MAX_AUDIO_BYTES) {
    setStatus("Record non-empty audio that is 10 MiB or smaller.", true);
    resetAudioButton();
    return;
  }
  if (!SUPPORTED_AUDIO_TYPES.has(mimeType)) {
    setStatus("This browser produced an unsupported recording format.", true);
    resetAudioButton();
    return;
  }

  const settings = await chrome.storage.local.get(["apiUrl", "username", "password"]);
  if (!settings.apiUrl || !settings.username || !settings.password) {
    setStatus("Enter your API endpoint and Basic-auth credentials, then save settings.", true);
    resetAudioButton();
    return;
  }

  transcriptionResult.textContent = "";
  translationResult.textContent = "";
  setStatus("Transcribing and translating your recording…");
  try {
    const audioBase64 = await blobToBase64(recording);
    const response = await fetch(audioEndpoint(settings.apiUrl), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Basic ${encodeBasicCredentials(settings.username, settings.password)}`
      },
      body: JSON.stringify({ audioBase64, mimeType })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(body.message || body.error?.message || `Audio request failed (HTTP ${response.status}).`);
    }
    if (typeof body.transcription !== "string" || !body.transcription.trim()
      || typeof body.translation !== "string" || !body.translation.trim()) {
      throw new Error("The API returned an incomplete audio translation.");
    }

    transcriptionResult.textContent = body.transcription;
    translationResult.textContent = body.translation;
    setStatus("Audio translation complete.");
  } catch (error) {
    setStatus(error.message || "Could not reach the translation API.", true);
  } finally {
    resetAudioButton();
  }
}

function recordingMimeType() {
  if (typeof MediaRecorder.isTypeSupported !== "function") return "";
  return ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"]
    .find((mimeType) => MediaRecorder.isTypeSupported(mimeType)) || "";
}

async function blobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function stopMicrophoneStream() {
  audioStream?.getTracks().forEach((track) => track.stop());
  audioStream = null;
}

function resetAudioButton() {
  audioButton.disabled = false;
  audioButton.textContent = "Record voice";
  mediaRecorder = null;
}

function audioEndpoint(apiUrl) {
  const endpoint = new URL(apiUrl);
  endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, "")}/audio`;
  return endpoint.toString();
}

function encodeBasicCredentials(username, password) {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function handleSelection(selection) {
  if (!selection?.id || typeof selection.text !== "string" || selection.id === lastSelectionId) {
    return;
  }
  lastSelectionId = selection.id;
  sourceText.value = selection.text;

  const { pendingSelection } = await chrome.storage.session.get("pendingSelection");
  if (pendingSelection?.id === selection.id) {
    await chrome.storage.session.remove("pendingSelection");
  }
  await translateText();
}

function setStatus(message, isError = false) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("error", isError);
}