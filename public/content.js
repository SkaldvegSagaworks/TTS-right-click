if (typeof window.geminiTtsInjected === 'undefined') {
  window.geminiTtsInjected = true;

  let audioContext = null;
  let sourceNode = null;
  let overlay = null;

  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "ping") {
      sendResponse({ status: "ok" });
      return true;
    }
    if (request.action === "read_tts") {
      handleTts(request.text);
      sendResponse({ success: true });
      return true;
    }
  });

  function createOverlay() {
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.style.position = 'fixed';
      overlay.style.bottom = '24px';
      overlay.style.right = '24px';
      overlay.style.padding = '12px 20px';
      overlay.style.background = '#1f2937';
      overlay.style.color = '#e0e7ff';
      overlay.style.border = '1px solid #4f46e5';
      overlay.style.borderRadius = '16px';
      overlay.style.boxShadow = '0 10px 25px -5px rgba(0, 0, 0, 0.8)';
      overlay.style.zIndex = '2147483647';
      overlay.style.fontFamily = 'system-ui, sans-serif';
      overlay.style.fontSize = '15px';
      overlay.style.display = 'flex';
      overlay.style.alignItems = 'center';
      overlay.style.gap = '16px';
      
      const textSpan = document.createElement('span');
      textSpan.id = 'gemini-tts-status-text';
      textSpan.style.fontWeight = '500';
      
      const stopBtn = document.createElement('button');
      stopBtn.innerText = 'Stop';
      stopBtn.style.background = '#ef4444';
      stopBtn.style.border = 'none';
      stopBtn.style.color = '#ffffff';
      stopBtn.style.cursor = 'pointer';
      stopBtn.style.fontSize = '12px';
      stopBtn.style.fontWeight = 'bold';
      stopBtn.style.padding = '6px 14px';
      stopBtn.style.borderRadius = '8px';
      stopBtn.onclick = stopAudio;
      
      overlay.appendChild(textSpan);
      overlay.appendChild(stopBtn);
      
      if (document.body) {
        document.body.appendChild(overlay);
      } else {
        document.documentElement.appendChild(overlay);
      }
    }
    return overlay;
  }

  function updateStatus(text) {
    createOverlay();
    document.getElementById('gemini-tts-status-text').innerText = text;
    overlay.style.display = 'flex';
    console.log("Gemini TTS:", text);
  }

  function stopAudio() {
    if (sourceNode) {
      try { sourceNode.stop(); } catch(e) {}
      sourceNode.disconnect();
      sourceNode = null;
    }
    if (overlay) overlay.style.display = 'none';
  }

  async function handleTts(text) {
    stopAudio();
    updateStatus("Generating audio with Gemini...");

    chrome.storage.local.get(['prompt-enhancer-apikey', 'geminiTtsVoice'], async (result) => {
      const key = result['prompt-enhancer-apikey'];
      const voice = result.geminiTtsVoice || "Kore";

      if (!key || key.trim() === '') {
        updateStatus("Error: API Key missing. Please click the extension icon to set it in the Settings.");
        setTimeout(() => stopAudio(), 6000);
        return;
      }

      try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${key}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: text }] }],
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } }
              }
            }
          })
        });

        const data = await response.json();
        
        if (data.error) {
          updateStatus(`Error: ${data.error.message || 'API rejected request'}`);
          setTimeout(() => stopAudio(), 5000);
          return;
        }

        const base64Audio = data.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

        if (base64Audio) {
          updateStatus("Playing audio...");
          try {
            playBase64Audio(base64Audio);
          } catch(audioError) {
            console.error(audioError);
            updateStatus("Error: Failed to process audio buffer.");
            setTimeout(() => stopAudio(), 3000);
          }
        } else {
          updateStatus("Error: Model did not return audio data.");
          setTimeout(() => stopAudio(), 4000);
        }
      } catch (error) {
        console.error(error);
        updateStatus("Error: Network request failed.");
        setTimeout(() => stopAudio(), 4000);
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

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    audioContext = new AudioContextClass({ sampleRate: 24000 });
    const audioBuffer = audioContext.createBuffer(1, float32Data.length, 24000);
    audioBuffer.getChannelData(0).set(float32Data);

    sourceNode = audioContext.createBufferSource();
    sourceNode.buffer = audioBuffer;
    sourceNode.connect(audioContext.destination);
    sourceNode.onended = () => { stopAudio(); };
    sourceNode.start();
  }

} // End of Injection Wrapper
