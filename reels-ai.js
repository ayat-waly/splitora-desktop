/* Splitora Reels — AI scene writer (main process).
   The user brings their own API key. It is stored encrypted with Electron safeStorage
   and is only ever sent to the provider the user picked. */
const fs = require('fs');
const path = require('path');

const PROVIDERS = {
  gemini: { label: 'Google Gemini', keyUrl: 'https://aistudio.google.com/apikey' },
  openai: { label: 'OpenAI', keyUrl: 'https://platform.openai.com/api-keys' },
  anthropic: { label: 'Anthropic Claude', keyUrl: 'https://console.anthropic.com/settings/keys' },
  openrouter: { label: 'OpenRouter', keyUrl: 'https://openrouter.ai/keys' },
};

module.exports = function setupReelsAI({ app, ipcMain, safeStorage }) {
  const file = () => path.join(app.getPath('userData'), 'reels-ai.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return {}; } };
  const write = (o) => { fs.mkdirSync(path.dirname(file()), { recursive: true }); fs.writeFileSync(file(), JSON.stringify(o), 'utf8'); };

  function getKey() {
    const s = read();
    if (!s.key) return null;
    try {
      if (s.enc && safeStorage.isEncryptionAvailable()) return safeStorage.decryptString(Buffer.from(s.key, 'base64'));
      if (!s.enc) return Buffer.from(s.key, 'base64').toString('utf8');
    } catch { /* corrupted */ }
    return null;
  }

  ipcMain.handle('reels-ai-get', () => {
    const s = read();
    return { provider: s.provider || 'gemini', model: s.model || '', hasKey: !!getKey(), providers: PROVIDERS, secure: safeStorage.isEncryptionAvailable() };
  });

  ipcMain.handle('reels-ai-set', (_e, o) => {
    const s = read();
    if (o.provider && PROVIDERS[o.provider]) s.provider = o.provider;
    if (typeof o.model === 'string') s.model = o.model.trim().slice(0, 200);
    if (o.clearKey) { delete s.key; delete s.enc; }
    if (typeof o.key === 'string' && o.key.trim()) {
      const k = o.key.trim();
      if (safeStorage.isEncryptionAvailable()) { s.key = safeStorage.encryptString(k).toString('base64'); s.enc = true; }
      else { s.key = Buffer.from(k, 'utf8').toString('base64'); s.enc = false; }
    }
    write(s);
    return { ok: true, hasKey: !!getKey() };
  });

  // ---------- provider calls ----------
  async function http(url, init, timeoutMs = 180000) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: ctl.signal });
      const text = await res.text();
      let json = null; try { json = JSON.parse(text); } catch { /* keep text */ }
      if (!res.ok) {
        const msg = (json && (json.error?.message || json.error?.type || json.message)) || text.slice(0, 300);
        const err = new Error(`E_PROVIDER ${res.status}: ${msg}`);
        err.status = res.status; throw err;
      }
      return json;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('E_TIMEOUT');
      if (/fetch failed|ENOTFOUND|ECONNRESET|EAI_AGAIN/i.test(String(e.message))) throw new Error('E_NETWORK');
      throw e;
    } finally { clearTimeout(timer); }
  }

  // Only models that write text/code. Speech, image, video, embedding and realtime models cannot write a scene.
  const NOT_TEXT = /(tts|audio|speech|transcribe|whisper|image|imagen|veo|video|embed|embedding|aqa|live|realtime|moderation|dall|sora|search|learnlm|robotics|computer-use|native-audio)/i;
  const rank = (id) => (/pro|opus|sonnet|gpt-5|gpt-4\.1|o3|o4/i.test(id) ? 0 : /flash|mini|haiku/i.test(id) ? 1 : 2);
  async function listModels(provider, key) {
    const all = await listModelsRaw(provider, key);
    return all.filter((m) => !NOT_TEXT.test(m.id)).sort((a, b) => (b.free ? 1 : 0) - (a.free ? 1 : 0) || rank(a.id) - rank(b.id) || b.id.localeCompare(a.id));
  }
  async function listModelsRaw(provider, key) {
    if (provider === 'gemini') {
      const j = await http('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } });
      return (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map(m => ({ id: m.name.replace(/^models\//, ''), label: m.displayName || m.name }));
    }
    if (provider === 'openai') {
      const j = await http('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${key}` } });
      return (j.data || []).map(m => ({ id: m.id, label: m.id })).filter(m => /^(gpt|o\d|chatgpt)/i.test(m.id)).sort((a, b) => a.id.localeCompare(b.id));
    }
    if (provider === 'anthropic') {
      const j = await http('https://api.anthropic.com/v1/models?limit=100', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' } });
      return (j.data || []).map(m => ({ id: m.id, label: m.display_name || m.id }));
    }
    if (provider === 'openrouter') {
      const j = await http('https://openrouter.ai/api/v1/models', { headers: { Authorization: `Bearer ${key}` } });
      return (j.data || [])
        .filter(m => !(m.architecture?.output_modalities || ['text']).some(x => x !== 'text'))
        .map(m => { const free = isFree(m); return { id: m.id, label: (free ? '🆓 ' : '') + (m.name || m.id), free }; })
        .sort((a, b) => (b.free - a.free));
    }
    throw new Error('E_BAD_PROVIDER');
  }

  const isFree = (m) => /:free$/.test(m.id) || (m.pricing && +m.pricing.prompt === 0 && +m.pricing.completion === 0);
  // Free OpenRouter models, strongest coders first. Unknown free models come after these.
  const OR_PREF = [/glm-5|glm-latest/i, /nemotron-3\.5-super/i, /intellect/i, /gemma-4-31b/i, /nemotron-3-ultra/i, /gemma-4/i, /qwen.*coder/i, /deepseek/i];
  const OR_BAD = /(toolcall|1\.7b|nano|lightning|lyria|^openrouter\/free$)/i;
  function orScore(id) { const i = OR_PREF.findIndex(r => r.test(id)); return i < 0 ? OR_PREF.length : i; }

  async function complete(provider, key, model, system, user) {
    if (provider === 'gemini') {
      const j = await http(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: 0.9, maxOutputTokens: 32768 } }),
      });
      if (j.promptFeedback?.blockReason) throw new Error('E_BLOCKED');
      const c = j.candidates?.[0];
      // thinking models return their reasoning as parts marked thought:true — keep only the answer
      const text = (c?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
      if (!text.trim()) throw new Error(c?.finishReason === 'SAFETY' ? 'E_BLOCKED' : 'E_EMPTY');
      return text;
    }
    if (provider === 'openai' || provider === 'openrouter') {
      const url = provider === 'openai' ? 'https://api.openai.com/v1/chat/completions' : 'https://openrouter.ai/api/v1/chat/completions';
      const headers = { 'content-type': 'application/json', Authorization: `Bearer ${key}` };
      if (provider === 'openrouter') { headers['X-Title'] = 'Splitora Reels'; }
      const j = await http(url, { method: 'POST', headers, body: JSON.stringify({ model, ...(provider === 'openrouter' ? { max_tokens: 16000 } : {}), messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) });
      return j.choices?.[0]?.message?.content || '';
    }
    if (provider === 'anthropic') {
      const j = await http('https://api.anthropic.com/v1/messages', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model, max_tokens: 32000, system, messages: [{ role: 'user', content: user }] }),
      });
      return (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
    }
    throw new Error('E_BAD_PROVIDER');
  }

  // Picks a working model automatically so the user only has to paste a key.
  function flashScore(id) {
    const v = parseFloat((id.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || '0');
    let s = v * 10;
    if (/flash/i.test(id)) s += 5;
    if (/lite/i.test(id)) s -= 3;
    if (/pro/i.test(id)) s -= 50; // Pro has no free tier
    if (/preview|exp/i.test(id)) s -= 1;
    return s;
  }
  async function autoModel(provider, key) {
    const list = await listModels(provider, key);
    if (!list.length) throw new Error('E_NO_MODEL');
    if (provider === 'gemini') return list.slice().sort((a, b) => flashScore(b.id) - flashScore(a.id))[0].id;
    if (provider === 'openrouter') {
      const free = list.filter(m => m.free && !OR_BAD.test(m.id)).sort((a, b) => orScore(a.id) - orScore(b.id));
      if (free.length) return free[0].id;
      if (list.some(m => m.id === 'openrouter/free')) return 'openrouter/free';
    }
    return list[0].id;
  }

  ipcMain.handle('reels-ai-auto', async () => {
    const s = read();
    const key = getKey();
    if (!key) throw new Error('E_NO_KEY');
    s.model = await autoModel(s.provider || 'gemini', key);
    write(s);
    return s.model;
  });

  ipcMain.handle('reels-ai-models', async (_e, o = {}) => {
    const s = read();
    const provider = o.provider || s.provider || 'gemini';
    const key = (o.key && o.key.trim()) || getKey();
    if (!key) throw new Error('E_NO_KEY');
    return listModels(provider, key);
  });

  // ---------- recipes ----------
  const stylesDir = path.join(__dirname, 'renderer', 'reels', 'styles');
  function recipe(id) {
    if (!/^[a-z0-9_-]+$/i.test(id)) throw new Error('E_BAD_STYLE');
    return JSON.parse(fs.readFileSync(path.join(stylesDir, 'recipes', id + '.json'), 'utf8'));
  }
  ipcMain.handle('reels-style-recipe', (_e, id) => recipe(id));

  const SYSTEM = require('./reels-prompt');

  ipcMain.handle('reels-ai-scene', async (_e, o) => {
    const s = read();
    const key = getKey();
    if (!key) throw new Error('E_NO_KEY');
    if (!s.model || NOT_TEXT.test(s.model)) { s.model = await autoModel(s.provider || 'gemini', key); write(s); }
    const r = recipe(o.styleId);
    const user = SYSTEM.userPrompt({ recipe: r, ...o });
    let text;
    const provider = s.provider || 'gemini';
    try { text = await complete(provider, key, s.model, SYSTEM.system, user); }
    catch (e) {
      // OpenRouter: free models are often busy (429) and paid ones need credit (402).
      // Walk through the free models until one answers, then remember it.
      if (provider !== 'openrouter' || ![400, 402, 404, 429, 500, 502, 503].includes(e.status)) throw e;
      const list = await listModels('openrouter', key);
      const free = list.filter(m => m.free && !OR_BAD.test(m.id)).sort((a, b) => orScore(a.id) - orScore(b.id)).map(m => m.id);
      const tries = [...new Set([...free, 'openrouter/free'])].filter(id => id !== s.model).slice(0, 7);
      let last = e;
      for (const id of tries) {
        try { text = await complete('openrouter', key, id, SYSTEM.system, user); if (!text.trim()) throw new Error('E_EMPTY'); s.model = id; write(s); break; }
        catch (err) { last = err; }
      }
      if (!text) throw last;
    }
    const code = SYSTEM.extractCode(text);
    if (!code) throw new Error('E_NO_CODE');
    return { code, model: s.model, provider: s.provider };
  });
};
