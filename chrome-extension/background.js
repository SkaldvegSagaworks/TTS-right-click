chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "gemini-tts-read",
    title: "Read aloud with Gemini TTS",
    contexts: ["selection"]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "gemini-tts-read") {
    chrome.tabs.sendMessage(tab.id, { 
      action: "read_tts", 
      text: info.selectionText 
    });
  }
});
