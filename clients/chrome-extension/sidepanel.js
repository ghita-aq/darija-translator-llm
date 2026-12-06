const settingsForm = document.querySelector("#settings-form");
const translationForm = document.querySelector("#translation-form");
const apiUrlInput = document.querySelector("#api-url");
const usernameInput = document.querySelector("#api-username");
const passwordInput = document.querySelector("#api-password");
const sourceText = document.querySelector("#source-text");
const audioForm = document.querySelector("#audio-form");
const audioFileInput = document.querySelector("#audio-file");
const audioButton = document.querySelector("#audio-button");
const translateButton = document.querySelector("#translate-button");
const statusMessage = document.querySelector("#status");
const transcriptionResult = document.querySelector("#transcription-result");
const translationResult = document.querySelector("#translation-result");
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const SUPPORTED_AUDIO_TYPES = new Set([
  "audio/aac", "audio/aiff", "audio/alaw", "audio/flac", "audio/l16", "audio/m4a",
  "audio/mp3", "audio/mp4", "audio/mpeg", "audio/mulaw", "audio/ogg", "audio/opus",
  "audio/wav", "audio/webm"
]);
const AUDIO_MIME_TYPES_BY_EXTENSION = {
  aac: "audio/aac",
  aiff: "audio/aiff",
  alaw: "audio/alaw",
  flac: "audio/flac",
  l16: "audio/l16",
  m4a: "audio/m4a",
  mp3: "audio/mp3",
  mp4: "audio/mp4",
  mpga: "audio/mpga",
  mulaw: "audio/mulaw",
  ogg: "audio/ogg",
  opus: "audio/opus",
  wav: "audio/wav",
  webm: "audio/webm"
};

let lastSelectionId = null;

settingsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await saveSettings();
});

translationForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await translateText();
});

audioForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await translateAudio();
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

async function translateAudio() {
  const file = audioFileInput.files?.[0];
  if (!file) {
    setStatus("Choose an audio file to translate.", true);
    return;
  }
  if (!file.size || file.size > MAX_AUDIO_BYTES) {
    setStatus("Choose a non-empty audio file that is 10 MiB or smaller.", true);
    return;
  }

  const mimeType = getAudioMimeType(file);
  if (!SUPPORTED_AUDIO_TYPES.has(mimeType)) {
    setStatus("Choose a supported audio format (WAV, MP3, AAC, M4A, OGG, OPUS, FLAC, or WEBM).", true);
    return;
  }

  const settings = await chrome.storage.local.get(["apiUrl", "username", "password"]);
  if (!settings.apiUrl || !settings.username || !settings.password) {
    setStatus("Enter your API endpoint and Basic-auth credentials, then save settings.", true);
    return;
  }

  audioButton.disabled = true;
  transcriptionResult.textContent = "";
  translationResult.textContent = "";
  setStatus("Transcribing and translating audio…");
  try {
    const audioBase64 = await fileToBase64(file);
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
    audioButton.disabled = false;
  }
}

function getAudioMimeType(file) {
  const declaredType = file.type.split(";")[0].trim().toLowerCase();
  if (SUPPORTED_AUDIO_TYPES.has(declaredType)) {
    return declaredType;
  }
  const extension = file.name.split(".").pop().toLowerCase();
  return AUDIO_MIME_TYPES_BY_EXTENSION[extension] || declaredType;
}

async function fileToBase64(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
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