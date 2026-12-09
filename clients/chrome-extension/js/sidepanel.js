const settingsForm = document.querySelector("#settings-form");
const translationForm = document.querySelector("#translation-form");
const apiUrlInput = document.querySelector("#api-url");
const usernameInput = document.querySelector("#api-username");
const passwordInput = document.querySelector("#api-password");
const sourceText = document.querySelector("#source-text");
const audioButton = document.querySelector("#audio-button");
const micPermissionButton = document.querySelector("#mic-permission-button");
const translateButton = document.querySelector("#translate-button");
const statusMessage = document.querySelector("#status");
const translationResult = document.querySelector("#translation-result");
const speakButton = document.querySelector("#speak-button");
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const SUPPORTED_AUDIO_TYPES = new Set([
  "audio/mp4", "audio/mpeg", "audio/ogg", "audio/wav", "audio/webm"
]);

let lastSelectionId = null;
let audioStream = null;
let mediaRecorder = null;
let recordedChunks = [];
let speechToken = 0;
let speechActive = false;
let speechAudio = null;
let speechUrl = null;

settingsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await saveSettings();
});

translationForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await translateText();
});

sourceText.addEventListener("input", () => {
  stopSpeech();
  translationResult.textContent = "";
  speakButton.disabled = true;
});

micPermissionButton?.addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("mic.html") });
});

speakButton.addEventListener("click", () => {
  toggleSpeech();
});

audioButton.addEventListener("click", async () => {
  if (mediaRecorder?.state === "recording") {
    updateAudioButton(true, true);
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

// Send edited text to the authenticated API and only enable read-aloud after a valid translation arrives.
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

  stopSpeech();
  translateButton.disabled = true;
  translationResult.textContent = "";
  speakButton.disabled = true;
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
    speakButton.disabled = false;
    setStatus("Translation complete.");
  } catch (error) {
    setStatus(error.message || "Could not reach the translation API.", true);
  } finally {
    translateButton.disabled = false;
  }
}

async function startAudioRecording() {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    setStatus("This browser does not support microphone recording.", true);
    return;
  }

  stopSpeech();
  let stream;
  try {
    // Request the microphone before any await so Chrome keeps the click's user gesture.
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    handleMicrophoneError(error);
    return;
  }
  audioStream = stream;

  const settings = await chrome.storage.local.get(["apiUrl", "username", "password"]);
  if (!settings.apiUrl || !settings.username || !settings.password) {
    stopMicrophoneStream();
    setStatus("Enter your API endpoint and Basic-auth credentials, then save settings.", true);
    return;
  }

  try {
    const mimeType = recordingMimeType();
    mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    recordedChunks = [];
    const recorder = mediaRecorder;
    recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size > 0) recordedChunks.push(event.data);
    });
    recorder.addEventListener("stop", async () => {
      stopMicrophoneStream();
      const chunks = recordedChunks;
      recordedChunks = [];
      const recording = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
      await transcribeAudio(await prepareRecording(recording));
    });
    recorder.addEventListener("error", () => {
      stopMicrophoneStream();
      resetAudioButton();
      setStatus("The microphone recording failed. Please try again.", true);
    });
    recorder.start();
    translationResult.textContent = "";
    speakButton.disabled = true;
    updateAudioButton(true);
    setStatus("Recording from your microphone…");
  } catch (error) {
    stopMicrophoneStream();
    mediaRecorder = null;
    resetAudioButton();
    setStatus(error.message || "Could not start microphone recording.", true);
  }
}

function handleMicrophoneError(error) {
  stopMicrophoneStream();
  mediaRecorder = null;
  resetAudioButton();
  if (error?.name === "NotAllowedError" || error?.name === "SecurityError") {
    setStatus("Microphone access is blocked. Click “Enable microphone”, allow access, then try again.", true);
    return;
  }
  setStatus(error?.message || "Could not start microphone recording.", true);
}

// Prefer transcript-only responses, with a compatibility fallback for older deployed backends.
async function transcribeAudio(recording) {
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

  stopSpeech();
  translationResult.textContent = "";
  speakButton.disabled = true;
  setStatus("Transcribing your recording…");
  try {
    const audioBase64 = await blobToBase64(recording);
    const requestOptions = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Basic ${encodeBasicCredentials(settings.username, settings.password)}`
      },
      body: JSON.stringify({ audioBase64, mimeType })
    };
    let response = await fetch(transcriptionEndpoint(settings.apiUrl), requestOptions);
    if (response.status === 404) {
      response = await fetch(audioEndpoint(settings.apiUrl), requestOptions);
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(body.message || body.error?.message || `Transcription request failed (HTTP ${response.status}).`);
    }
    if (typeof body.transcription !== "string" || !body.transcription.trim()) {
      throw new Error("The API returned an empty transcription.");
    }

    sourceText.value = body.transcription;
    setStatus("Transcript ready. Review it, then translate.");
  } catch (error) {
    setStatus(error.message || "Could not reach the translation API.", true);
  } finally {
    resetAudioButton();
  }
}

/**
 * Gemini accepts WAV reliably, so convert the browser's WebM/Opus recording to a
 * small 16 kHz mono WAV before sending it. If conversion is unavailable we keep
 * the original recording instead of failing the whole feature.
 */
async function prepareRecording(recording) {
  if (!recording.size) return recording;
  try {
    const wav = await convertToWav(recording);
    if (wav?.size) return wav;
  } catch {
    // Browser cannot decode this container; send the original bytes.
  }
  return recording;
}

async function convertToWav(recording) {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  const context = new AudioContextClass({ sampleRate: 16000 });
  try {
    const audioBuffer = await context.decodeAudioData(await recording.arrayBuffer());
    return encodeWav(audioBuffer);
  } finally {
    await context.close?.().catch(() => {});
  }
}

function encodeWav(audioBuffer) {
  const channelCount = Math.max(1, audioBuffer.numberOfChannels);
  const frameCount = audioBuffer.length;
  const samples = new Float32Array(frameCount);
  for (let channel = 0; channel < channelCount; channel += 1) {
    const data = audioBuffer.getChannelData(channel);
    for (let frame = 0; frame < frameCount; frame += 1) samples[frame] += data[frame];
  }
  if (channelCount > 1) {
    for (let frame = 0; frame < frameCount; frame += 1) samples[frame] /= channelCount;
  }

  const dataSize = frameCount * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, audioBuffer.sampleRate, true);
  view.setUint32(28, audioBuffer.sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let frame = 0; frame < frameCount; frame += 1) {
    const sample = Math.max(-1, Math.min(1, samples[frame]));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += 2;
  }
  return new Blob([view], { type: "audio/wav" });
}

function writeAscii(view, offset, value) {
  for (let index = 0; index < value.length; index += 1) {
    view.setUint8(offset + index, value.charCodeAt(index));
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
  updateAudioButton(false);
  mediaRecorder = null;
}

function updateAudioButton(recording, busy = false) {
  const label = recording ? "Stop recording" : "Record voice";
  audioButton.disabled = busy;
  audioButton.classList.toggle("recording", recording);
  audioButton.setAttribute?.("aria-label", label);
  audioButton.setAttribute?.("title", label);
}

function transcriptionEndpoint(apiUrl) {
  const endpoint = new URL(apiUrl);
  endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, "")}/audio/transcription`;
  return endpoint.toString();
}

function audioEndpoint(apiUrl) {
  const endpoint = new URL(apiUrl);
  endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, "")}/audio`;
  return endpoint.toString();
}

function speechEndpoint(apiUrl) {
  const endpoint = new URL(apiUrl);
  endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, "")}/speech`;
  return endpoint.toString();
}

function encodeBasicCredentials(username, password) {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function toggleSpeech() {
  if (speechActive) {
    stopSpeech();
    return;
  }
  const text = translationResult.textContent.trim();
  if (!text) return;

  const token = ++speechToken;
  speechActive = true;
  setSpeakingUi(true);
  setStatus("Preparing Darija audio…");

  requestSpeech(text)
    .then((blob) => {
      if (token !== speechToken) return;
      playSpeechBlob(blob, text, token);
    })
    .catch(() => {
      if (token !== speechToken) return;
      speakButton.disabled = false;
      playBrowserSpeech(text, token);
    });
}

async function requestSpeech(text) {
  const settings = await chrome.storage.local.get(["apiUrl", "username", "password"]);
  if (!settings.apiUrl || !settings.username || !settings.password) {
    throw new Error("Speech needs the same saved API settings.");
  }

  const response = await fetch(speechEndpoint(settings.apiUrl), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Basic ${encodeBasicCredentials(settings.username, settings.password)}`
    },
    body: JSON.stringify({ text })
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || body.error?.message || `Speech request failed (HTTP ${response.status}).`);
  }
  const blob = await response.blob();
  if (!blob.size) {
    throw new Error("The speech API returned empty audio.");
  }
  return blob;
}

function playSpeechBlob(blob, text, token) {
  cleanupSpeechAudio();
  speechUrl = URL.createObjectURL(blob);
  speechAudio = new Audio(speechUrl);
  speechAudio.addEventListener("ended", () => finishSpeech(token));
  speechAudio.addEventListener("error", () => {
    cleanupSpeechAudio();
    playBrowserSpeech(text, token);
  });
  speakButton.disabled = false;
  setSpeakingUi(true);
  setStatus("Reading the Darija translation aloud…");

  const playback = speechAudio.play();
  if (playback && typeof playback.catch === "function") {
    playback.catch(() => {
      cleanupSpeechAudio();
      playBrowserSpeech(text, token);
    });
  }
}

function playBrowserSpeech(text, token) {
  if (typeof speechSynthesis === "undefined" || typeof SpeechSynthesisUtterance === "undefined") {
    speechActive = false;
    speakButton.disabled = false;
    setSpeakingUi(false);
    setStatus("Could not read the translation aloud in this browser.", true);
    return;
  }

  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  const arabicVoice = pickArabicVoice();
  if (arabicVoice) utterance.voice = arabicVoice;
  utterance.lang = arabicVoice?.lang || "ar-MA";
  utterance.rate = 0.92;
  utterance.onend = () => finishSpeech(token);
  utterance.onerror = () => {
    if (token !== speechToken) return;
    speechActive = false;
    speakButton.disabled = false;
    setSpeakingUi(false);
    setStatus("Could not read the translation aloud.", true);
  };

  speechActive = true;
  speakButton.disabled = false;
  setSpeakingUi(true);
  setStatus("Reading with your browser's Arabic voice…");
  speechSynthesis.speak(utterance);
}

function pickArabicVoice() {
  const voices = typeof speechSynthesis.getVoices === "function" ? speechSynthesis.getVoices() || [] : [];
  const arabicVoices = voices.filter((voice) => /^ar([-_]|$)/i.test(voice.lang || ""));
  if (!arabicVoices.length) return null;
  const rank = (voice) => {
    const language = (voice.lang || "").toLowerCase().replace("_", "-");
    if (language.startsWith("ar-ma")) return 0;
    if (language.startsWith("ar-dz") || language.startsWith("ar-tn")) return 1;
    return 2;
  };
  return arabicVoices.sort((left, right) => rank(left) - rank(right))[0];
}

function finishSpeech(token) {
  if (token !== speechToken) return;
  speechActive = false;
  cleanupSpeechAudio();
  setSpeakingUi(false);
  speakButton.disabled = !translationResult.textContent;
  if (translationResult.textContent) setStatus("Translation complete.");
}

function stopSpeech() {
  const wasActive = speechActive
    || Boolean(speechAudio)
    || (typeof speechSynthesis !== "undefined" && speechSynthesis.speaking);
  if (!wasActive) return;
  speechToken += 1;
  speechActive = false;
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  cleanupSpeechAudio();
  setSpeakingUi(false);
  speakButton.disabled = !translationResult.textContent;
  setStatus("Stopped reading.");
}

function cleanupSpeechAudio() {
  if (speechAudio) {
    try {
      speechAudio.pause();
    } catch {
      // Ignore teardown errors.
    }
    speechAudio = null;
  }
  if (speechUrl) {
    URL.revokeObjectURL(speechUrl);
    speechUrl = null;
  }
}

function setSpeakingUi(active) {
  speakButton.classList.toggle("speaking", active);
  const label = active ? "Stop reading translation" : "Read translation aloud";
  speakButton.setAttribute?.("aria-label", label);
  speakButton.setAttribute?.("aria-pressed", String(active));
  speakButton.setAttribute?.("title", label);
}

async function handleSelection(selection) {
  if (!selection?.id || typeof selection.text !== "string" || selection.id === lastSelectionId) {
    return;
  }
  lastSelectionId = selection.id;
  sourceText.value = selection.text;
  setStatus("Selected text received — translating instantly…");

  const { pendingSelection } = await chrome.storage.session.get("pendingSelection");
  if (pendingSelection?.id === selection.id) {
    await chrome.storage.session.remove("pendingSelection");
  }
  await translateText();
}

function setStatus(message, isError = false) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("error", isError);
  statusMessage.classList.toggle("visible", Boolean(message));
}
