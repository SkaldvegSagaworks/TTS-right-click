chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "gemini-tts-read",
    title: "Read aloud with Gemini TTS",
    contexts: ["selection"]
  });
  chrome.contextMenus.create({
    id: "prompt-enhancer",
    title: "New Prompt",
    contexts: ["selection", "page"]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "prompt-enhancer") {
    // Open the popup or side panel depending on implementation
    // For MV3, we can open a standalone window or just rely on the user clicking the extension icon.
    // However, if we want a popup from context menu, Chrome doesn't support programmatic opening of popups.
    // We can open a popup as a new window:
    chrome.windows.create({
      url: chrome.runtime.getURL("index.html"),
      type: "popup",
      width: 400,
      height: 600
    });
  } else if (info.menuItemId === "gemini-tts-read") {
    const sendReadMessage = () => {
      chrome.tabs.sendMessage(tab.id, { 
        action: "read_tts", 
        text: info.selectionText 
      }, () => {
        if (chrome.runtime.lastError) console.error("TTS message error:", chrome.runtime.lastError.message);
      });
    };

    chrome.tabs.sendMessage(tab.id, { action: "ping" }, (resp) => {
      if (chrome.runtime.lastError || !resp) {
        chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content.js']
        }, () => {
          if (chrome.runtime.lastError) {
             chrome.scripting.executeScript({
               target: { tabId: tab.id },
               func: () => alert("Cannot use Gemini TTS Reader on this page. Extensions are restricted here.")
             }).catch(() => {});
             return;
          }
          setTimeout(sendReadMessage, 50);
        });
      } else {
        sendReadMessage();
      }
    });
  }
});
