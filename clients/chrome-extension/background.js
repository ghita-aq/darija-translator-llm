const MENU_ID = "translate-selection-to-darija";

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
  await chrome.storage.session.set({ pendingSelection: selection });
  await chrome.sidePanel.open({ windowId: tab.windowId });
  try {
    await chrome.runtime.sendMessage({ type: "translate-selection", selection });
  } catch {
    // The side panel may not have finished opening; it reads the pending selection on startup.
  }
});