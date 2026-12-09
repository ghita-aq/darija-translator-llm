const translationForm = document.querySelector("#translation-form");
const textInput = document.querySelector("#text");
const recordButton = document.querySelector("#record-button");
const translateButton = document.querySelector("#translate-button");
const statusMessage = document.querySelector("#status");
const translationCard = document.querySelector("#translation-card");
const translationResult = document.querySelector("#translation-result");
const speechButton = document.querySelector("#speech-button");
const speechPlayer = document.querySelector("#speech-player");
const apiConfigured = translationForm.dataset.apiConfigured === "true";
const maxAudioBytes = 10 * 1024 * 1024;

let mediaRecorder;
let recordingStream;
let recordingChunks = [];
let speechUrl;
let speechToken = 0;
let speechActive = false;
let browserSpeechActive = false;

function setStatus(message, isError = false) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("visible", Boolean(message));
  statusMessage.classList.toggle("error", isError);
}

function setTranslation(text) {
  translationResult.textContent = text;
  translationResult.dataset.translation = text;
  translationCard.hidden = !text;
  speechButton.disabled = !text;
}

function updateMicButton(recording, busy = false) {
  recordButton.disabled = busy;
  recordButton.classList.toggle("recording", recording);
  const label = recording ? "Stop recording" : "Record voice";
  recordButton.setAttribute("aria-label", label);
  recordButton.setAttribute("title", label);
}

function updateSpeechButton(speaking) {
  speechButton.classList.toggle("speaking", speaking);
  const label = speaking ? "Stop reading translation" : "Read translation aloud";
  speechButton.setAttribute("aria-label", label);
  speechButton.setAttribute("title", speaking ? "Stop reading" : "Read aloud");
  speechButton.setAttribute("aria-pressed", String(speaking));
}

function stopRecordingStream() {
  recordingStream?.getTracks().forEach((track) => track.stop());
  recordingStream = undefined;
}

function cleanupSpeechAudio() {
  speechPlayer.pause();
  speechPlayer.currentTime = 0;
  speechPlayer.hidden = true;
  speechPlayer.removeAttribute("src");
  speechPlayer.load();
  if (speechUrl) {
    URL.revokeObjectURL(speechUrl);
    speechUrl = undefined;
  }
}

function stopSpeech(announce = false) {
  const wasActive = speechActive || browserSpeechActive || !speechPlayer.paused;
  speechToken += 1;
  speechActive = false;
  browserSpeechActive = false;
  window.speechSynthesis?.cancel();
  cleanupSpeechAudio();
  updateSpeechButton(false);
  if (announce && wasActive) setStatus("Speech stopped.");
}

function encodeAudioBase64(blob) {
  return blob.arrayBuffer().then((buffer) => {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    const chunkSize = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
    }
    return window.btoa(binary);
  });
}

async function submitRecording(blob, mimeType) {
  if (!blob.size) throw new Error("No microphone audio was recorded. Try again.");
  if (blob.size > maxAudioBytes) throw new Error("Audio recordings must be 10 MiB or smaller.");

  const response = await fetch("?action=transcribe", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify({ audioBase64: await encodeAudioBase64(blob), mimeType })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.message || `Transcription request failed (HTTP ${response.status}).`);
  }
  if (typeof body.transcription !== "string" || !body.transcription.trim()) {
    throw new Error("The API returned an empty transcription.");
  }

  textInput.value = body.transcription.trim();
  setTranslation("");
  setStatus("Transcript ready. Review it, then translate.");
}

async function startRecording() {
  if (!apiConfigured) {
    setStatus("Configure the API endpoint and credentials in the PHP server environment first.", true);
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    setStatus("This browser does not support microphone recording.", true);
    return;
  }

  stopSpeech();
  try {
    recordingStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const preferredTypes = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"];
    const mimeType = preferredTypes.find((type) => MediaRecorder.isTypeSupported?.(type)) || "";
    mediaRecorder = mimeType
      ? new MediaRecorder(recordingStream, { mimeType })
      : new MediaRecorder(recordingStream);
    recordingChunks = [];
    const recorder = mediaRecorder;
    recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size) recordingChunks.push(event.data);
    });
    recorder.addEventListener("stop", async () => {
      updateMicButton(true, true);
      translateButton.disabled = true;
      setStatus("Transcribing your recording…");
      try {
        const actualMimeType = recorder.mimeType || mimeType || recordingChunks[0]?.type || "";
        await submitRecording(new Blob(recordingChunks, { type: actualMimeType }), actualMimeType);
      } catch (error) {
        setStatus(error.message || "Could not transcribe the recording.", true);
      } finally {
        stopRecordingStream();
        mediaRecorder = undefined;
        recordingChunks = [];
        updateMicButton(false);
        translateButton.disabled = false;
      }
    }, { once: true });
    recorder.start();
    setTranslation("");
    updateMicButton(true);
    translateButton.disabled = true;
    setStatus("Recording from your microphone… select stop when you are ready.");
  } catch (error) {
    stopRecordingStream();
    mediaRecorder = undefined;
    updateMicButton(false);
    setStatus(error.message || "Could not start microphone recording.", true);
  }
}

async function translateText(event) {
  event.preventDefault();
  const text = textInput.value;
  if (!text.trim()) {
    setStatus("Enter or dictate some text to translate.", true);
    return;
  }
  if (!apiConfigured) {
    setStatus("Configure the API endpoint and credentials in the PHP server environment first.", true);
    return;
  }
  if (mediaRecorder?.state === "recording") {
    setStatus("Stop the recording before translating.", true);
    return;
  }

  stopSpeech();
  setTranslation("");
  translateButton.disabled = true;
  recordButton.disabled = true;
  setStatus("Translating…");
  try {
    const response = await fetch("?action=translate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ text })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(body.message || `Translation request failed (HTTP ${response.status}).`);
    }
    if (typeof body.translation !== "string" || !body.translation.trim()) {
      throw new Error("The API returned an empty translation.");
    }
    setTranslation(body.translation.trim());
    setStatus("Translation complete.");
  } catch (error) {
    setStatus(error.message || "Could not reach the translation API.", true);
  } finally {
    translateButton.disabled = false;
    recordButton.disabled = false;
  }
}

function pickArabicVoice() {
  const voices = window.speechSynthesis?.getVoices?.() || [];
  const arabicVoices = voices.filter((voice) => /^ar([-_]|$)/i.test(voice.lang || ""));
  const rank = (voice) => {
    const language = (voice.lang || "").toLowerCase().replace("_", "-");
    if (language.startsWith("ar-ma")) return 0;
    if (language.startsWith("ar-dz") || language.startsWith("ar-tn")) return 1;
    return 2;
  };
  return arabicVoices.sort((left, right) => rank(left) - rank(right))[0] || null;
}

function useBrowserSpeech(text, token) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
    throw new Error("Generated audio is unavailable and this browser has no speech voice.");
  }
  const utterance = new SpeechSynthesisUtterance(text);
  const voice = pickArabicVoice();
  if (voice) utterance.voice = voice;
  utterance.lang = voice?.lang || "ar-MA";
  utterance.rate = 0.92;
  utterance.onend = () => finishSpeech(token);
  utterance.onerror = () => {
    if (token !== speechToken) return;
    speechActive = false;
    browserSpeechActive = false;
    updateSpeechButton(false);
    setStatus("Could not read the translation aloud.", true);
  };
  speechActive = true;
  browserSpeechActive = true;
  updateSpeechButton(true);
  setStatus("Reading with your browser’s Arabic voice…");
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

function finishSpeech(token) {
  if (token !== speechToken) return;
  speechActive = false;
  browserSpeechActive = false;
  cleanupSpeechAudio();
  updateSpeechButton(false);
  setStatus("Translation complete.");
}

async function toggleSpeech() {
  const text = translationResult.dataset.translation || translationResult.textContent.trim();
  if (!text) return;
  if (speechActive || browserSpeechActive || !speechPlayer.paused) {
    stopSpeech(true);
    return;
  }

  const token = ++speechToken;
  speechActive = true;
  updateSpeechButton(true);
  setStatus("Preparing Darija audio…");
  try {
    const response = await fetch("?action=speech", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "audio/wav, application/json" },
      body: JSON.stringify({ text })
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.message || `Speech request failed (HTTP ${response.status}).`);
    }
    const audioBlob = await response.blob();
    if (!audioBlob.size || !audioBlob.type.includes("audio")) {
      throw new Error("The speech API returned invalid audio.");
    }
    if (token !== speechToken) return;
    speechUrl = URL.createObjectURL(audioBlob);
    speechPlayer.src = speechUrl;
    speechPlayer.hidden = false;
    await speechPlayer.play();
    if (token === speechToken) setStatus("Reading the Darija translation aloud…");
  } catch {
    if (token !== speechToken) return;
    cleanupSpeechAudio();
    try {
      useBrowserSpeech(text, token);
    } catch (error) {
      speechActive = false;
      updateSpeechButton(false);
      setStatus(error.message || "Could not read the translation aloud.", true);
    }
  }
}

translationForm.addEventListener("submit", translateText);
recordButton.addEventListener("click", async () => {
  if (mediaRecorder?.state === "recording") {
    updateMicButton(true, true);
    mediaRecorder.stop();
    return;
  }
  await startRecording();
});
speechButton.addEventListener("click", toggleSpeech);
speechPlayer.addEventListener("ended", () => finishSpeech(speechToken));
textInput.addEventListener("input", () => {
  stopSpeech();
  setTranslation("");
  setStatus("");
});
window.addEventListener("beforeunload", () => {
  stopRecordingStream();
  stopSpeech();
});