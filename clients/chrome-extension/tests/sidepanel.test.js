const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const sidepanelSource = fs.readFileSync(path.join(__dirname, "..", "sidepanel.js"), "utf8");
const sidepanelHtml = fs.readFileSync(path.join(__dirname, "..", "sidepanel.html"), "utf8");

test("audio control records from the microphone instead of requiring an uploaded file", () => {
  assert.match(sidepanelHtml, /id="audio-button"[^>]*>Record voice/);
  assert.doesNotMatch(sidepanelHtml, /type="file"/);
});

function createSidePanel({ settings = {}, pendingSelection = null, fetchResponse, microphoneError = null } = {}) {
  const selectors = [
    "#settings-form",
    "#translation-form",
    "#api-url",
    "#api-username",
    "#api-password",
    "#source-text",
    "#audio-button",
    "#translate-button",
    "#status",
    "#transcription-result",
    "#translation-result"
  ];
  const elements = Object.fromEntries(selectors.map((selector) => [selector, createElement()]));
  const windowListeners = {};
  const state = {
    fetchCalls: [],
    messageListener: null,
    removedSelections: [],
    permissionRequests: [],
    microphoneRequests: [],
    settings
  };
  const chrome = {
    runtime: {
      onMessage: {
        addListener(listener) {
          state.messageListener = listener;
        }
      }
    },
    storage: {
      local: {
        async get() {
          return { ...settings };
        },
        async set(value) {
          Object.assign(settings, value);
        }
      },
      session: {
        async get() {
          return { pendingSelection };
        },
        async remove(key) {
          state.removedSelections.push(key);
          pendingSelection = null;
        }
      }
    },
    permissions: {
      async request(options) {
        state.permissionRequests.push(options);
        return true;
      }
    }
  };
  const mediaStream = {
    getTracks() {
      return [{ stop() { state.microphoneStopped = true; } }];
    }
  };
  class MockMediaRecorder {
    constructor(stream, options = {}) {
      this.stream = stream;
      this.mimeType = options.mimeType || "audio/webm;codecs=opus";
      this.state = "inactive";
      this.listeners = {};
      state.mediaRecorder = this;
    }

    static isTypeSupported(mimeType) {
      return mimeType === "audio/webm;codecs=opus";
    }

    addEventListener(name, listener) {
      this.listeners[name] = listener;
    }

    start() {
      this.state = "recording";
    }

    stop() {
      this.state = "inactive";
      this.listeners.dataavailable({ data: new Blob(["voice"], { type: this.mimeType }) });
      state.stopPromise = this.listeners.stop();
    }
  }

  vm.runInNewContext(sidepanelSource, {
    document: {
      querySelector(selector) {
        return elements[selector];
      }
    },
    window: {
      addEventListener(name, listener) {
        windowListeners[name] = listener;
      }
    },
    chrome,
    URL,
    TextEncoder,
    btoa,
    Blob,
    MediaRecorder: MockMediaRecorder,
    navigator: {
      mediaDevices: {
        async getUserMedia(options) {
          state.microphoneRequests.push(options);
          if (microphoneError) throw microphoneError;
          return mediaStream;
        }
      }
    },
    fetch: async (url, options) => {
      state.fetchCalls.push({ url, options });
      return fetchResponse();
    }
  });

  return {
    elements,
    state,
    load: () => windowListeners.DOMContentLoaded(),
    submitTranslation: () => elements["#translation-form"].listeners.submit({ preventDefault() {} }),
    startRecording: () => elements["#audio-button"].listeners.click(),
    async stopRecording() {
      await elements["#audio-button"].listeners.click();
      await state.stopPromise;
    }
  };
}

function createElement() {
  const classes = {};
  return {
    value: "",
    textContent: "",
    disabled: false,
    listeners: {},
    classes,
    addEventListener(name, listener) {
      this.listeners[name] = listener;
    },
    classList: {
      toggle(name, enabled) {
        classes[name] = enabled;
      }
    }
  };
}

function successfulResponse(translation = "صباح الخير") {
  return {
    ok: true,
    status: 200,
    async json() {
      return { translation };
    }
  };
}

test("posts text with Basic authentication and displays the translation", async () => {
  const panel = createSidePanel({
    settings: {
      apiUrl: "http://localhost:8080/api/translate",
      username: "api-user",
      password: "api-password"
    },
    fetchResponse: async () => successfulResponse()
  });
  await panel.load();
  panel.elements["#source-text"].value = "Good morning";

  await panel.submitTranslation();

  assert.equal(panel.state.fetchCalls.length, 1);
  assert.equal(panel.state.fetchCalls[0].options.body, JSON.stringify({ text: "Good morning" }));
  assert.equal(
    panel.state.fetchCalls[0].options.headers.Authorization,
    `Basic ${btoa("api-user:api-password")}`
  );
  assert.equal(panel.elements["#translation-result"].textContent, "صباح الخير");
  assert.equal(panel.elements["#status"].textContent, "Translation complete.");
});

test("records microphone audio and posts it with Basic authentication", async () => {
  const panel = createSidePanel({
    settings: {
      apiUrl: "http://localhost:8080/api/translate",
      username: "api-user",
      password: "api-password"
    },
    fetchResponse: async () => ({
      ok: true,
      status: 200,
      async json() {
        return { transcription: "Good morning", translation: "صباح الخير" };
      }
    })
  });
  await panel.load();
  await panel.startRecording();
  assert.equal(panel.state.microphoneRequests.length, 1);
  assert.equal(panel.state.microphoneRequests[0].audio, true);
  assert.equal(panel.elements["#audio-button"].textContent, "Stop recording & translate");
  await panel.stopRecording();

  assert.equal(panel.state.fetchCalls[0].url, "http://localhost:8080/api/translate/audio");
  assert.equal(panel.state.fetchCalls[0].options.body, JSON.stringify({ audioBase64: "dm9pY2U=", mimeType: "audio/webm" }));
  assert.equal(panel.state.fetchCalls[0].options.headers.Authorization, `Basic ${btoa("api-user:api-password")}`);
  assert.equal(panel.state.microphoneStopped, true);
  assert.equal(panel.elements["#transcription-result"].textContent, "Good morning");
  assert.equal(panel.elements["#translation-result"].textContent, "صباح الخير");
  assert.equal(panel.elements["#status"].textContent, "Audio translation complete.");
});

test("reports microphone permission failures without making an audio request", async () => {
  const microphoneError = new Error("Permission denied");
  microphoneError.name = "NotAllowedError";
  const panel = createSidePanel({
    settings: {
      apiUrl: "http://localhost:8080/api/translate",
      username: "api-user",
      password: "api-password"
    },
    fetchResponse: async () => successfulResponse(),
    microphoneError
  });
  await panel.load();

  await panel.startRecording();

  assert.equal(panel.state.fetchCalls.length, 0);
  assert.equal(panel.elements["#status"].textContent, "Microphone permission was denied. Allow microphone access and try again.");
  assert.equal(panel.elements["#status"].classes.error, true);
});

test("shows a clear authentication error and does not render a translation", async () => {
  const panel = createSidePanel({
    settings: { apiUrl: "http://localhost:8080/api/translate", username: "bad", password: "bad" },
    fetchResponse: async () => ({ ok: false, status: 401, async json() { return {}; } })
  });
  await panel.load();
  panel.elements["#source-text"].value = "Good morning";

  await panel.submitTranslation();

  assert.equal(panel.elements["#status"].textContent, "Translation request failed (HTTP 401).");
  assert.equal(panel.elements["#status"].classes.error, true);
  assert.equal(panel.elements["#translation-result"].textContent, "");
});

test("shows the safe provider error returned by the API", async () => {
  const panel = createSidePanel({
    settings: { apiUrl: "http://localhost:8080/api/translate", username: "api-user", password: "api-password" },
    fetchResponse: async () => ({
      ok: false,
      status: 502,
      async json() {
        return { code: "TRANSLATION_UNAVAILABLE", message: "The translation provider is unavailable." };
      }
    })
  });
  await panel.load();
  panel.elements["#source-text"].value = "Good morning";

  await panel.submitTranslation();

  assert.equal(panel.elements["#status"].textContent, "The translation provider is unavailable.");
  assert.equal(panel.elements["#status"].classes.error, true);
});

test("requests permission only for the configured API host", async () => {
  const panel = createSidePanel({
    fetchResponse: async () => successfulResponse()
  });
  await panel.load();
  panel.elements["#api-url"].value = "https://api.example.com/api/translate";
  panel.elements["#api-username"].value = "api-user";
  panel.elements["#api-password"].value = "api-password";

  await panel.elements["#settings-form"].listeners.submit({ preventDefault() {} });

  assert.deepEqual(normalize(panel.state.permissionRequests), [{ origins: ["https://api.example.com/*"] }]);
  assert.equal(panel.state.settings.apiUrl, "https://api.example.com/api/translate");
  assert.equal(panel.elements["#status"].textContent, "Settings saved in this extension.");
});

test("rejects remote plain HTTP endpoints before requesting permission", async () => {
  const panel = createSidePanel({
    fetchResponse: async () => successfulResponse()
  });
  await panel.load();
  panel.elements["#api-url"].value = "http://api.example.com/api/translate";
  panel.elements["#api-username"].value = "api-user";
  panel.elements["#api-password"].value = "api-password";

  await panel.elements["#settings-form"].listeners.submit({ preventDefault() {} });

  assert.equal(panel.state.permissionRequests.length, 0);
  assert.equal(panel.state.settings.apiUrl, undefined);
  assert.equal(panel.elements["#status"].textContent, "Use HTTPS for API servers outside this device.");
});

test("prefills and translates a pending context-menu selection on startup", async () => {
  const panel = createSidePanel({
    settings: {
      apiUrl: "http://localhost:8080/api/translate",
      username: "api-user",
      password: "api-password"
    },
    pendingSelection: { id: "selection-1", text: "See you later" },
    fetchResponse: async () => successfulResponse("بسلامة")
  });

  await panel.load();

  assert.equal(panel.elements["#source-text"].value, "See you later");
  assert.equal(panel.state.fetchCalls.length, 1);
  assert.equal(panel.elements["#translation-result"].textContent, "بسلامة");
  assert.deepEqual(panel.state.removedSelections, ["pendingSelection"]);
});

test("translates a selection delivered to an already-open side panel", async () => {
  const panel = createSidePanel({
    settings: {
      apiUrl: "http://localhost:8080/api/translate",
      username: "api-user",
      password: "api-password"
    },
    fetchResponse: async () => successfulResponse("نراك لاحقاً")
  });
  await panel.load();

  panel.state.messageListener({
    type: "translate-selection",
    selection: { id: "selection-2", text: "See you later" }
  });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(panel.elements["#source-text"].value, "See you later");
  assert.equal(panel.state.fetchCalls.length, 1);
  assert.equal(panel.elements["#translation-result"].textContent, "نراك لاحقاً");
});

test("rejects blank input without making an API request", async () => {
  const panel = createSidePanel({
    settings: { apiUrl: "http://localhost:8080/api/translate", username: "api-user", password: "api-password" },
    fetchResponse: async () => successfulResponse()
  });
  await panel.load();

  await panel.submitTranslation();

  assert.equal(panel.state.fetchCalls.length, 0);
  assert.equal(panel.elements["#status"].textContent, "Enter or select some text to translate.");
});

function normalize(value) {
  return JSON.parse(JSON.stringify(value));
}