const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const backgroundSource = fs.readFileSync(path.join(__dirname, "..", "js", "background.js"), "utf8");

function createBackground() {
  const state = {
    createdMenus: [],
    messages: [],
    openedPanels: [],
    storedSelections: [],
    menuListener: null,
    installListener: null
  };
  const chrome = {
    runtime: {
      onInstalled: {
        addListener(listener) {
          state.installListener = listener;
        }
      },
      async sendMessage(message) {
        state.messages.push(message);
      }
    },
    contextMenus: {
      removeAll(callback) {
        callback();
      },
      create(menu) {
        state.createdMenus.push(menu);
      },
      onClicked: {
        addListener(listener) {
          state.menuListener = listener;
        }
      }
    },
    sidePanel: {
      async setPanelBehavior() {},
      async open(options) {
        state.openedPanels.push(options);
      }
    },
    storage: {
      session: {
        async set(value) {
          state.storedSelections.push(value);
        }
      }
    }
  };

  vm.runInNewContext(backgroundSource, {
    chrome,
    crypto: { randomUUID: () => "selection-1" }
  });
  return state;
}

test("registers the selection menu and transfers selected text to the side panel", async () => {
  const state = createBackground();
  state.installListener();

  assert.deepEqual(normalize(state.createdMenus), [{
    id: "translate-selection-to-darija",
    title: "Translate selection to Darija",
    contexts: ["selection"]
  }]);

  await state.menuListener({
    menuItemId: "translate-selection-to-darija",
    selectionText: "Good morning"
  }, { windowId: 7 });

  assert.deepEqual(normalize(state.storedSelections), [{
    pendingSelection: { id: "selection-1", text: "Good morning" }
  }]);
  assert.deepEqual(normalize(state.openedPanels), [{ windowId: 7 }]);
  assert.deepEqual(normalize(state.messages), [{
    type: "translate-selection",
    selection: { id: "selection-1", text: "Good morning" }
  }]);
});

test("ignores context-menu events without a valid selection and tab", async () => {
  const state = createBackground();
  await state.menuListener({ menuItemId: "unrelated", selectionText: "Hello" }, { windowId: 7 });
  await state.menuListener({ menuItemId: "translate-selection-to-darija", selectionText: "Hello" }, null);

  assert.equal(state.storedSelections.length, 0);
  assert.equal(state.openedPanels.length, 0);
  assert.equal(state.messages.length, 0);
});

function normalize(value) {
  return JSON.parse(JSON.stringify(value));
}