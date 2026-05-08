chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "gemini-tts-read",
    title: "Read aloud with Gemini TTS",
    contexts: ["selection"]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "gemini-tts-read") {
    
    const sendReadMessage = () => {
      chrome.tabs.sendMessage(tab.id, { 
        action: "read_tts", 
        text: info.selectionText 
      }, () => {
        if (chrome.runtime.lastError) console.error("TTS message error:", chrome.runtime.lastError.message);
      });
    };

    // First check if content script is ready
    chrome.tabs.sendMessage(tab.id, { action: "ping" }, (resp) => {
      if (chrome.runtime.lastError || !resp) {
        // Not ready, inject it
        chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content.js']
        }, () => {
          if (chrome.runtime.lastError) {
             console.error("Injection failed:", chrome.runtime.lastError.message);
             chrome.scripting.executeScript({
               target: { tabId: tab.id },
               func: () => alert("Cannot use Gemini TTS Reader on this page. Extensions are restricted here.")
             }).catch(() => {});
             return;
          }
          // After injection, we send the TTS message
          setTimeout(sendReadMessage, 50);
        });
      } else {
        // Ready, send directly
        sendReadMessage();
      }
    });

  }
});
