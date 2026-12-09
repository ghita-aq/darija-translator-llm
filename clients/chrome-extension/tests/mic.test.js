const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const micSource = fs.readFileSync(path.join(__dirname, "..", "js", "mic.js"), "utf8");
const micHtml = fs.readFileSync(path.join(__dirname, "..", "mic.html"), "utf8");

test("loads microphone-page behavior and styles from their dedicated folders", () => {
  assert.match(micHtml, /href="css\/mic\.css"/);
  assert.match(micHtml, /src="js\/mic\.js"/);
  assert.ok(fs.existsSync(path.join(__dirname, "..", "css", "mic.css")));
});

function createMicPage({ error = null } = {}) {
  const elements = {
    "#enable-mic": createElement(),
    "#close-tab": createElement(),
    "#mic-status": createElement()
  };
  const state = { stoppedTracks: 0, closed: false };

  vm.runInNewContext(micSource, {
    document: {
      querySelector(selector) {
        return elements[selector];
      }
    },
    navigator: {
      mediaDevices: {
        async getUserMedia(options) {
          state.request = options;
          if (error) throw error;
          return {
            getTracks() {
              return [{ stop() { state.stoppedTracks += 1; } }];
            }
          };
        }
      }
    },
    window: {
      close() {
        state.closed = true;
      }
    }
  });

  return { elements, state };
}

function createElement() {
  const classes = {};
  return {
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

test("requests microphone access on the permission page and stops the preview stream", async () => {
  const page = createMicPage();

  await page.elements["#enable-mic"].listeners.click();

  assert.equal(page.state.request.audio, true);
  assert.equal(page.state.stoppedTracks, 1);
  assert.equal(page.elements["#enable-mic"].textContent, "Microphone enabled");
  assert.match(page.elements["#mic-status"].textContent, /Microphone access granted/);
  assert.equal(page.elements["#mic-status"].classes.success, true);
});

test("shows a clear error and allows retrying when microphone access is blocked", async () => {
  const error = new Error("Permission denied");
  error.name = "NotAllowedError";
  const page = createMicPage({ error });

  await page.elements["#enable-mic"].listeners.click();

  assert.equal(page.elements["#enable-mic"].disabled, false);
  assert.match(page.elements["#mic-status"].textContent, /Microphone access was blocked/);
  assert.equal(page.elements["#mic-status"].classes.error, true);
});

test("closes the permission tab on request", () => {
  const page = createMicPage();

  page.elements["#close-tab"].listeners.click();

  assert.equal(page.state.closed, true);
});
