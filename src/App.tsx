import React, { useState, useEffect, useRef } from 'react';
import { Settings, Star, Home, Sparkles, Copy, Check, Trash2, GripHorizontal } from 'lucide-react';
import { GoogleGenAI } from '@google/genai';
import { motion, useDragControls } from 'motion/react';

// Types
interface Preset {
  id: string;
  name: string;
  style: string;
}

interface Output {
  imagePrompt: string;
  videoPrompt: string;
  negativePrompt: string;
}

interface Favorite extends Output {
  id: string;
  basePrompt: string;
  timestamp: number;
}

const DEFAULT_PRESETS: Preset[] = [
  { id: '1', name: 'Cinematic Film', style: 'Cinematic lighting, 35mm lens, highly detailed, 8k resolution, photorealistic, dramatic shadows, color graded' },
  { id: '2', name: 'Moody Music Video', style: 'Moody atmosphere, neon lights, dynamic angles, motion blur, expressive colors, artistic, stylized' },
  { id: '3', name: 'Vintage Retro', style: 'Vintage film look, grain, light leaks, 1970s aesthetic, nostalgic, soft focus, warm tones' },
];

export default function App() {
  const [view, setView] = useState<'main' | 'settings' | 'favorites'>('main');
  const dragControls = useDragControls();
  
  // State
  const [basePrompt, setBasePrompt] = useState('');
  const [baseNegativePrompt, setBaseNegativePrompt] = useState('');
  const [presets, setPresets] = useState<Preset[]>(DEFAULT_PRESETS);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('1');
  
  const [isGenerating, setIsGenerating] = useState(false);
  const [output, setOutput] = useState<Output | null>(null);
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  
  // TTS State
  const [ttsState, setTtsState] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [ttsVoice, setTtsVoice] = useState<string>('Kore');
  const [contextMenu, setContextMenu] = useState<{x: number, y: number, text: string} | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);

  const [apiKey, setApiKey] = useState('');

  // Load from localStorage
  useEffect(() => {
    const savedPresets = localStorage.getItem('prompt-enhancer-presets');
    if (savedPresets) setPresets(JSON.parse(savedPresets));
    
    const savedFavorites = localStorage.getItem('prompt-enhancer-favorites');
    if (savedFavorites) setFavorites(JSON.parse(savedFavorites));

    const savedKey = localStorage.getItem('prompt-enhancer-apikey');
    if (savedKey) setApiKey(savedKey);
  }, []);

  // Save to localStorage
  useEffect(() => {
    localStorage.setItem('prompt-enhancer-presets', JSON.stringify(presets));
  }, [presets]);

  useEffect(() => {
    localStorage.setItem('prompt-enhancer-favorites', JSON.stringify(favorites));
  }, [favorites]);

  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      let selectedText = '';
      
      // Handle textareas and input fields correctly
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        const start = e.target.selectionStart || 0;
        const end = e.target.selectionEnd || 0;
        selectedText = e.target.value.substring(start, end).trim();
      } else {
        // Standard DOM selection
        selectedText = window.getSelection()?.toString().trim() || '';
      }

      if (selectedText) {
        e.preventDefault();
        
        // Prevent menu from going off-screen
        const x = Math.min(e.clientX, window.innerWidth - 200);
        const y = Math.min(e.clientY, window.innerHeight - 50);
        
        setContextMenu({ x, y, text: selectedText });
      } else {
        setContextMenu(null);
      }
    };
    
    const handleClick = () => setContextMenu(null);

    window.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('click', handleClick);
    return () => {
      window.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('click', handleClick);
      stopTts();
    };
  }, []);

  const stopTts = () => {
    if (sourceNodeRef.current) {
      sourceNodeRef.current.stop();
      sourceNodeRef.current.disconnect();
      sourceNodeRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
    setTtsState('idle');
  };

  const getAiInstance = () => {
    let key = process.env.GEMINI_API_KEY;
    const stored = localStorage.getItem('prompt-enhancer-apikey');
    if (stored && stored.trim() !== '') {
      key = stored.trim();
    }
    
    if (!key) {
      alert("API Key is missing. Please go to Settings and enter your Gemini API Key.");
      throw new Error("Missing API Key");
    }
    return new GoogleGenAI({ apiKey: key });
  };

  const handleTts = async (textToRead: string) => {
    if (!textToRead) return;
    setContextMenu(null);
    stopTts();
    setTtsState('loading');
    
    try {
      const currentAi = getAiInstance();
      const response = await currentAi.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ parts: [{ text: textToRead }] }],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: ttsVoice },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        const binaryString = atob(base64Audio);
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
        
        const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
        audioContextRef.current = audioContext;
        const audioBuffer = audioContext.createBuffer(1, float32Data.length, 24000);
        audioBuffer.getChannelData(0).set(float32Data);
        
        const source = audioContext.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(audioContext.destination);
        source.onended = () => {
          setTtsState('idle');
        };
        sourceNodeRef.current = source;
        source.start();
        setTtsState('playing');
      } else {
        setTtsState('idle');
      }
    } catch (error) {
      console.error("Error generating TTS:", error);
      alert("Failed to generate audio. Please try again.");
      setTtsState('idle');
    }
  };

  const handleEnhance = async () => {
    if (!basePrompt) return;
    
    setIsGenerating(true);
    setOutput(null);
    
    const selectedPreset = presets.find(p => p.id === selectedPresetId);
    
    try {
      const currentAi = getAiInstance();
      const response = await currentAi.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `You are an expert AI prompt engineer for image and video generation models (like Midjourney, Stable Diffusion, Runway, Sora).
        
User Request:
Base Prompt: ${basePrompt}
Base Negative Prompt: ${baseNegativePrompt || 'None'}
Style Preference: ${selectedPreset?.style || 'None'}

Your task is to enhance the base prompt into two highly detailed, artistic prompts:
1. An Image Generation Prompt: Optimized for still images, focusing on composition, lighting, camera details, and visual aesthetics.
2. A Video Generation Prompt: Optimized for video, including camera movement, subject motion, temporal consistency, and pacing.
3. An Enhanced Negative Prompt: A comprehensive negative prompt that works well for both to avoid common artifacts and unwanted elements, incorporating the user's base negative prompt if provided.

Return ONLY a valid JSON object with the following keys: "imagePrompt", "videoPrompt", "negativePrompt". Do not include markdown formatting like \`\`\`json.`,
        config: {
          responseMimeType: "application/json",
        }
      });

      if (response.text) {
        const result = JSON.parse(response.text) as Output;
        setOutput(result);
      }
    } catch (error) {
      console.error("Error generating prompts:", error);
      alert("Failed to generate prompts. Please try again.");
    } finally {
      setIsGenerating(false);
    }
  };

  const saveFavorite = () => {
    if (!output) return;
    const newFav: Favorite = {
      ...output,
      id: Date.now().toString(),
      basePrompt,
      timestamp: Date.now()
    };
    setFavorites([newFav, ...favorites]);
  };

  const deleteFavorite = (id: string) => {
    setFavorites(favorites.filter(f => f.id !== id));
  };

  const updatePreset = (id: string, field: keyof Preset, value: string) => {
    setPresets(presets.map(p => p.id === id ? { ...p, [field]: value } : p));
  };

  const loadFavorite = (fav: Favorite) => {
    setBasePrompt(fav.basePrompt);
    setOutput({
      imagePrompt: fav.imagePrompt,
      videoPrompt: fav.videoPrompt,
      negativePrompt: fav.negativePrompt
    });
    setView('main');
  };

  const leftFavorites = Array.from({ length: 16 }, (_, i) => favorites[i] || null);
  const rightFavorites = Array.from({ length: 16 }, (_, i) => favorites[i + 16] || null);

  return (
    <div className="relative w-screen h-screen bg-gray-900 flex flex-col items-center justify-center p-4 font-sans text-gray-100 overflow-hidden">
      
      {/* TTS Status & Controls */}
      {ttsState !== 'idle' && (
        <motion.div 
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="absolute top-6 z-50 bg-gray-800 border border-indigo-500/50 rounded-full py-2 px-4 shadow-xl flex items-center gap-3 backdrop-blur-md"
        >
          <div className="flex items-center gap-2">
            {ttsState === 'loading' ? (
              <div className="w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
            ) : (
              <div className="flex items-center gap-1">
                <span className="w-1 h-3 bg-indigo-400 animate-pulse rounded-full"></span>
                <span className="w-1 h-4 bg-indigo-400 animate-pulse delay-75 rounded-full"></span>
                <span className="w-1 h-2 bg-indigo-400 animate-pulse delay-150 rounded-full"></span>
              </div>
            )}
            <span className="text-sm font-medium text-indigo-300">
              {ttsState === 'loading' ? 'Generating audio...' : 'Reading aloud...'}
            </span>
          </div>

          <div className="h-4 w-px bg-gray-600 mx-1"></div>

          <select 
            value={ttsVoice}
            onChange={(e) => setTtsVoice(e.target.value)}
            disabled={ttsState === 'loading'}
            className="bg-gray-900 text-xs text-gray-300 border border-gray-700 rounded-md py-1 px-2 outline-none focus:border-indigo-500 disabled:opacity-50"
          >
            <option value="Kore">Kore</option>
            <option value="Puck">Puck</option>
            <option value="Charon">Charon</option>
            <option value="Fenrir">Fenrir</option>
            <option value="Zephyr">Zephyr</option>
          </select>

          <button 
            onClick={stopTts}
            className="p-1 text-gray-400 hover:text-red-400 hover:bg-red-400/10 rounded-full transition-colors"
            title="Stop Audio"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </motion.div>
      )}

      {/* Context Menu */}
      {contextMenu && (
        <div 
          className="fixed z-[99999] bg-gray-800 border border-gray-600 rounded-lg shadow-2xl py-1 w-48 overflow-hidden"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          <button 
            className="w-full text-left px-4 py-2 text-sm text-gray-200 hover:bg-gray-700 hover:text-indigo-300 flex items-center gap-2 transition-colors"
            onClick={() => handleTts(contextMenu.text)}
          >
            <Sparkles className="w-4 h-4" />
            Read with Gemini TTS
          </button>
        </div>
      )}

      <motion.div 
        drag
        dragControls={dragControls}
        dragListener={false}
        dragMomentum={false}
        className="flex items-center justify-center gap-6 w-fit max-w-[1200px]"
        style={{ touchAction: "none" }}
      >
        
        {/* Left Sidebar */}
        <div className="hidden lg:grid grid-cols-2 gap-3 w-40 shrink-0">
          {leftFavorites.map((fav, i) => (
            <FavoriteSquare 
              key={fav ? fav.id : `empty-l-${i}`} 
              favorite={fav} 
              onLoad={() => fav && loadFavorite(fav)} 
              onDelete={() => fav && deleteFavorite(fav.id)} 
            />
          ))}
        </div>

        {/* Widget Container */}
        <div className="w-[450px] min-w-[320px] max-w-[80vw] bg-gray-800 rounded-3xl shadow-2xl overflow-hidden border border-gray-700 flex flex-col h-[700px] min-h-[400px] max-h-[90vh] shrink-0 resize">
        
        {/* Header */}
        <div 
          className="flex items-center justify-between p-4 border-b border-gray-700 bg-gray-800/50 backdrop-blur-sm sticky top-0 z-10 cursor-move"
          onPointerDown={(e) => dragControls.start(e)}
        >
          <div className="flex items-center gap-2">
            <GripHorizontal className="w-5 h-5 text-gray-500 hover:text-gray-300 transition-colors" />
            <h1 className="text-lg font-semibold flex items-center gap-2 text-indigo-400">
              <Sparkles className="w-5 h-5" />
              Prompt Enhancer
            </h1>
          </div>
          <div 
            className="flex items-center gap-1 cursor-default"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button 
              onClick={() => setView('main')}
              className={`p-2 rounded-lg transition-colors ${view === 'main' ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-700/50'}`}
              title="Home"
            >
              <Home className="w-5 h-5" />
            </button>
            <button 
              onClick={() => setView('favorites')}
              className={`p-2 rounded-lg transition-colors ${view === 'favorites' ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-700/50'}`}
              title="Favorites"
            >
              <Star className="w-5 h-5" />
            </button>
            <button 
              onClick={() => setView('settings')}
              className={`p-2 rounded-lg transition-colors ${view === 'settings' ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-700/50'}`}
              title="Settings"
            >
              <Settings className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Area */}
        <div className="overflow-y-auto flex-1 p-5 custom-scrollbar">
          
          {/* MAIN VIEW */}
          {view === 'main' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300">Base Prompt</label>
                <textarea 
                  value={basePrompt}
                  onChange={(e) => setBasePrompt(e.target.value)}
                  placeholder="e.g., A futuristic city at night..."
                  className="w-full bg-gray-900 border border-gray-700 rounded-xl p-3 text-sm text-gray-100 placeholder-gray-500 focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all resize-none h-24 custom-scrollbar"
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300">Negative Prompt (Optional)</label>
                <textarea 
                  value={baseNegativePrompt}
                  onChange={(e) => setBaseNegativePrompt(e.target.value)}
                  placeholder="e.g., ugly, blurry, low resolution..."
                  className="w-full bg-gray-900 border border-gray-700 rounded-xl p-3 text-sm text-gray-100 placeholder-gray-500 focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all resize-none h-16 custom-scrollbar"
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300">Style Preset</label>
                <div className="grid grid-cols-3 gap-2">
                  {presets.map(preset => (
                    <button
                      key={preset.id}
                      onClick={() => setSelectedPresetId(preset.id)}
                      className={`p-2 text-xs font-medium rounded-lg border transition-all ${
                        selectedPresetId === preset.id 
                          ? 'bg-indigo-500/20 border-indigo-500 text-indigo-300' 
                          : 'bg-gray-900 border-gray-700 text-gray-400 hover:border-gray-500'
                      }`}
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>

              <button
                onClick={handleEnhance}
                disabled={!basePrompt || isGenerating}
                className="w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-700 disabled:text-gray-500 text-white rounded-xl font-medium flex items-center justify-center gap-2 transition-colors"
              >
                {isGenerating ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Enhancing...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Enhance Prompt
                  </>
                )}
              </button>

              {output && (
                <div className="mt-6 space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-500">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-indigo-400">Enhanced Results</h3>
                    <button 
                      onClick={saveFavorite}
                      className="text-xs flex items-center gap-1 text-gray-400 hover:text-yellow-400 transition-colors"
                    >
                      <Star className="w-3 h-3" /> Save
                    </button>
                  </div>
                  
                  <OutputBox title="Image Prompt" content={output.imagePrompt} />
                  <OutputBox title="Video Prompt" content={output.videoPrompt} />
                  <OutputBox title="Negative Prompt" content={output.negativePrompt} isNegative />
                </div>
              )}
            </div>
          )}

          {/* SETTINGS VIEW */}
          {view === 'settings' && (
            <div className="space-y-6">
              
              <div>
                <h2 className="text-lg font-medium text-white mb-1">API Key Settings</h2>
                <p className="text-xs text-gray-400 mb-4">Required if running as a Chrome Extension.</p>
                <div className="space-y-3 p-4 bg-gray-900 rounded-xl border border-gray-700">
                  <div className="flex items-center gap-2">
                    <input 
                      type="password"
                      placeholder="Enter Gemini API Key..."
                      value={apiKey}
                      onChange={(e) => {
                        const val = e.target.value;
                        setApiKey(val);
                        localStorage.setItem('prompt-enhancer-apikey', val);
                        // Also sync to chrome storage if in extension context
                        if (typeof (window as any).chrome !== 'undefined' && (window as any).chrome.storage) {
                          (window as any).chrome.storage.local.set({ 'prompt-enhancer-apikey': val });
                        }
                      }}
                      className="bg-transparent border-b border-gray-700 focus:border-indigo-500 text-sm font-medium text-white px-1 py-1 outline-none w-full transition-colors"
                    />
                  </div>
                </div>
              </div>

              <div>
                <h2 className="text-lg font-medium text-white mb-1">Style Presets</h2>
                <p className="text-xs text-gray-400 mb-4">Customize your 3 preferred artistic styles.</p>
              </div>

              <div className="space-y-6">
                {presets.map((preset, index) => (
                  <div key={preset.id} className="space-y-3 p-4 bg-gray-900 rounded-xl border border-gray-700">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-gray-500 bg-gray-800 px-2 py-1 rounded">#{index + 1}</span>
                      <input 
                        type="text"
                        value={preset.name}
                        onChange={(e) => updatePreset(preset.id, 'name', e.target.value)}
                        placeholder="Preset Name"
                        className="bg-transparent border-b border-gray-700 focus:border-indigo-500 text-sm font-medium text-white px-1 py-1 outline-none w-full transition-colors"
                      />
                    </div>
                    <textarea 
                      value={preset.style}
                      onChange={(e) => updatePreset(preset.id, 'style', e.target.value)}
                      placeholder="Describe the style instructions..."
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg p-2 text-xs text-gray-300 placeholder-gray-600 focus:ring-1 focus:ring-indigo-500 outline-none resize-none h-20 custom-scrollbar"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* FAVORITES VIEW */}
          {view === 'favorites' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-medium text-white mb-1">Saved Prompts</h2>
                <p className="text-xs text-gray-400">Your favorite generated combinations.</p>
              </div>

              {favorites.length === 0 ? (
                <div className="text-center py-10 text-gray-500 text-sm">
                  No saved prompts yet.
                </div>
              ) : (
                <div className="space-y-4">
                  {favorites.map(fav => (
                    <div key={fav.id} className="bg-gray-900 rounded-xl border border-gray-700 p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs text-gray-400 line-clamp-2 italic">"{fav.basePrompt}"</p>
                        <button 
                          onClick={() => deleteFavorite(fav.id)}
                          className="text-gray-500 hover:text-red-400 transition-colors p-1"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      
                      <div className="space-y-2">
                        <OutputBox title="Image" content={fav.imagePrompt} compact />
                        <OutputBox title="Video" content={fav.videoPrompt} compact />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

        </div>
      </div>

      {/* Right Sidebar */}
      <div className="hidden lg:grid grid-cols-2 gap-3 w-40 shrink-0">
        {rightFavorites.map((fav, i) => (
          <FavoriteSquare 
            key={fav ? fav.id : `empty-r-${i}`} 
            favorite={fav} 
            onLoad={() => fav && loadFavorite(fav)} 
            onDelete={() => fav && deleteFavorite(fav.id)} 
          />
        ))}
      </div>

    </motion.div>
  </div>
);
}

function OutputBox({ title, content, isNegative = false, compact = false }: { title: string, content: string, isNegative?: boolean, compact?: boolean }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={`bg-gray-900 rounded-xl border ${isNegative ? 'border-red-900/30' : 'border-gray-700'} overflow-hidden`}>
      <div className={`flex items-center justify-between px-3 py-2 bg-gray-800/50 border-b ${isNegative ? 'border-red-900/30' : 'border-gray-700'}`}>
        <span className={`text-xs font-medium ${isNegative ? 'text-red-400' : 'text-gray-300'}`}>{title}</span>
        <button 
          onClick={handleCopy}
          className="text-gray-400 hover:text-white transition-colors p-1"
          title="Copy to clipboard"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-green-400" /> : <Copy className="w-3.5 h-3.5" />}
        </button>
      </div>
      <div className={`p-3 text-gray-300 ${compact ? 'text-xs' : 'text-sm'}`}>
        {content}
      </div>
    </div>
  );
}

type FavoriteSquareProps = { key?: React.Key, favorite: Favorite | null, onLoad: () => void, onDelete: () => void };
function FavoriteSquare({ favorite, onLoad, onDelete }: FavoriteSquareProps) {
  if (!favorite) {
    return (
      <div className="aspect-square bg-gray-800/30 border border-gray-700/30 rounded-xl border-dashed flex items-center justify-center">
        <Star className="w-4 h-4 text-gray-600/30" />
      </div>
    );
  }

  return (
    <div 
      onClick={onLoad}
      className="aspect-square bg-gray-800 border border-gray-700 rounded-xl p-2 flex flex-col items-center justify-center text-center hover:bg-gray-700 hover:border-indigo-500/50 cursor-pointer transition-all relative group overflow-hidden"
      title={favorite.basePrompt}
    >
      <p className="text-[10px] leading-tight text-gray-300 line-clamp-4 w-full break-words">
        {favorite.basePrompt}
      </p>
      <button 
        onClick={(e) => { e.stopPropagation(); onDelete(); }}
        className="absolute top-1 right-1 p-1 bg-red-500/80 hover:bg-red-500 text-white rounded opacity-0 group-hover:opacity-100 transition-opacity"
        title="Delete Favorite"
      >
        <Trash2 className="w-3 h-3" />
      </button>
    </div>
  );
}
