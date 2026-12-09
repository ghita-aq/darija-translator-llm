const MENU_ID = "translate-selection-to-darija";

// Register the selection menu once per install/update and enable the toolbar side-panel button.
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "Translate selection to Darija",
      contexts: ["selection"]
    });
  });
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID || !info.selectionText || !tab?.windowId) {
    return;
  }

  const selection = {
    id: crypto.randomUUID(),
    text: info.selectionText
  };
  // Store first so the panel can recover the selected text even if it opens before the message arrives.
  await chrome.storage.session.set({ pendingSelection: selection });
  await chrome.sidePanel.open({ windowId: tab.windowId });
  try {
    await chrome.runtime.sendMessage({ type: "translate-selection", selection });
  } catch {
    // The side panel may not have finished opening; it reads the pending selection on startup.
  }
});