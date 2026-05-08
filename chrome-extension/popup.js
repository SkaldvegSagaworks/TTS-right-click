document.addEventListener('DOMContentLoaded', () => {
  const apiKeyInput = document.getElementById('apiKey');
  const voiceSelect = document.getElementById('voiceId');
  const saveBtn = document.getElementById('saveBtn');
  const statusDiv = document.getElementById('status');

  // Load existing data
  chrome.storage.local.get(['geminiApiKey', 'geminiTtsVoice'], (res) => {
    if (res.geminiApiKey) apiKeyInput.value = res.geminiApiKey;
    if (res.geminiTtsVoice) voiceSelect.value = res.geminiTtsVoice;
  });

  saveBtn.addEventListener('click', () => {
    chrome.storage.local.set({
      geminiApiKey: apiKeyInput.value.trim(),
      geminiTtsVoice: voiceSelect.value
    }, () => {
      statusDiv.textContent = 'Settings saved!';
      setTimeout(() => { statusDiv.textContent = ''; }, 2000);
    });
  });
});
