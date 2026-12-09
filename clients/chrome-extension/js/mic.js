const enableButton = document.querySelector("#enable-mic");
const closeButton = document.querySelector("#close-tab");
const statusMessage = document.querySelector("#mic-status");

enableButton.addEventListener("click", async () => {
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus("This browser does not support microphone recording.", true);
    return;
  }

  enableButton.disabled = true;
  setStatus("Requesting microphone access…");
  try {
    // Chrome can grant microphone permission from this extension page; stop the preview stream immediately.
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    enableButton.textContent = "Microphone enabled";
    setStatus("Microphone access granted. Close this tab and record from the side panel.", false, true);
  } catch (error) {
    enableButton.disabled = false;
    if (error?.name === "NotAllowedError" || error?.name === "SecurityError") {
      setStatus("Microphone access was blocked. Allow it in Chrome's site settings, then click “Allow microphone” again.", true);
      return;
    }
    setStatus(error?.message || "Could not access the microphone. Check that one is connected and try again.", true);
  }
});

closeButton.addEventListener("click", () => {
  window.close();
});

function setStatus(message, isError = false, isSuccess = false) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("error", isError);
  statusMessage.classList.toggle("success", isSuccess);
}
