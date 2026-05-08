let audioContext = null;
let sourceNode = null;
let overlay = null;

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "read_tts") {
    handleTts(request.text);
  }
});

function createOverlay() {
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.style.position = 'fixed';
    overlay.style.top = '20px';
    overlay.style.right = '20px';
    overlay.style.padding = '10px 16px';
    overlay.style.background = '#1f2937';
    overlay.style.color = '#e0e7ff';
    overlay.style.border = '1px solid #4f46e5';
    overlay.style.borderRadius = '20px';
    overlay.style.boxShadow = '0 10px 15px -3px rgba(0, 0, 0, 0.3)';
    overlay.style.zIndex = '9999999';
    overlay.style.fontFamily = 'system-ui, sans-serif';
    overlay.style.fontSize = '14px';
    overlay.style.display = 'flex';
    overlay.style.alignItems = 'center';
    overlay.style.gap = '10px';
    
    const stopBtn = document.createElement('button');
    stopBtn.innerText = '✕';
    stopBtn.style.background = 'transparent';
    stopBtn.style.border = 'none';
    stopBtn.style.color = '#f87171';
    stopBtn.style.cursor = 'pointer';
    stopBtn.style.fontSize = '16px';
    stopBtn.onclick = stopAudio;
    
    const textSpan = document.createElement('span');
    textSpan.id = 'gemini-tts-status-text';
    
    overlay.appendChild(textSpan);
    overlay.appendChild(stopBtn);
    document.body.appendChild(overlay);
  }
  return overlay;
}

function updateStatus(text) {
  createOverlay();
  document.getElementById('gemini-tts-status-text').innerText = text;
  overlay.style.display = 'flex';
}

function stopAudio() {
  if (sourceNode) {
    sourceNode.stop();
    sourceNode.disconnect();
    sourceNode = null;
  }
  if (overlay) overlay.style.display = 'none';
}

async function handleTts(text) {
  stopAudio();
  updateStatus("Generating audio...");

  chrome.storage.local.get(['geminiApiKey', 'geminiTtsVoice'], async (result) => {
    const key = result.geminiApiKey;
    const voice = result.geminiTtsVoice || "Kore";

    if (!key) {
      updateStatus("Error: API Key missing. Please open the extension popup.");
      setTimeout(() => stopAudio(), 4000);
      return;
    }

    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${key}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: text }] }],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } }
            }
          }
        })
      });

      const data = await response.json();
      const base64Audio = data.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

      if (base64Audio) {
        updateStatus("Playing audio...");
        playBase64Audio(base64Audio);
      } else {
        updateStatus("Error: Could not generate audio.");
        setTimeout(() => stopAudio(), 3000);
      }
    } catch (error) {
      console.error(error);
      updateStatus("Error: API request failed.");
      setTimeout(() => stopAudio(), 3000);
    }
  });
}

function playBase64Audio(base64) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  const buffer = new Int16Array(bytes.buffer);
  const float32Data = new Float32Array(buffer.length);
  for (let i = 0; i < buffer.length; i++) {
    float32Data[i] = buffer[i] / 32768.0;
  }

  audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
  const audioBuffer = audioContext.createBuffer(1, float32Data.length, 24000);
  audioBuffer.getChannelData(0).set(float32Data);

  sourceNode = audioContext.createBufferSource();
  sourceNode.buffer = audioBuffer;
  sourceNode.connect(audioContext.destination);
  sourceNode.onended = () => { stopAudio(); };
  sourceNode.start();
}
