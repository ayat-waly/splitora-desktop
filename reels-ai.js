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
  mistral: { label: 'Mistral (مجاني)', keyUrl: 'https://console.mistral.ai/api-keys' },
  groq: { label: 'Groq (مجاني وسريع)', keyUrl: 'https://console.groq.com/keys' },
  cloudflare: { label: 'Cloudflare (رسم الصور، مجاني)', keyUrl: 'https://dash.cloudflare.com/?to=/:account/ai/workers-ai', image: true },
};
// OpenAI-compatible endpoints
const COMPAT = {
  openai: 'https://api.openai.com/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  mistral: 'https://api.mistral.ai/v1',
  groq: 'https://api.groq.com/openai/v1',
};

const IMG = require('./reels-image');

module.exports = function setupReelsAI({ app, ipcMain, safeStorage }) {
  const file = () => path.join(app.getPath('userData'), 'reels-ai.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return {}; } };
  const write = (o) => { fs.mkdirSync(path.dirname(file()), { recursive: true }); fs.writeFileSync(file(), JSON.stringify(o), 'utf8'); };

  // ---------- keys: an ordered list; scenes use the first usable one and fall through ----------
  const enc = (k) => safeStorage.isEncryptionAvailable()
    ? { key: safeStorage.encryptString(k).toString('base64'), enc: true }
    : { key: Buffer.from(k, 'utf8').toString('base64'), enc: false };
  const dec = (e) => {
    try {
      if (e.enc && safeStorage.isEncryptionAvailable()) return safeStorage.decryptString(Buffer.from(e.key, 'base64'));
      if (!e.enc) return Buffer.from(e.key, 'base64').toString('utf8');
    } catch { /* corrupted */ }
    return null;
  };
  /** settings with the old single-key format moved into the list */
  function load() {
    const s = read();
    if (!Array.isArray(s.keys)) {
      s.keys = [];
      if (s.key) s.keys.push({ id: 'k' + Date.now().toString(36), provider: s.provider || 'gemini', model: s.model || '', key: s.key, enc: !!s.enc, tail: '' });
      delete s.key; delete s.enc; delete s.provider; delete s.model;
      write(s);
    }
    return s;
  }
  function patchKey(id, fn) { const s = load(); const e = s.keys.find(x => x.id === id); if (e) { fn(e); write(s); } return e; }
  const isText = (e) => !(PROVIDERS[e.provider] || {}).image;
  const usable = (e, now = Date.now()) => !(e.status && (e.status.state === 'bad' || (e.status.state === 'limit' && e.status.until > now)));
  function publicKeys(s) {
    const now = Date.now();
    const first = s.keys.find(e => isText(e) && usable(e, now));
    return s.keys.map(e => ({
      id: e.id, provider: e.provider, model: e.model || '', label: e.label || '', tail: e.tail || '',
      state: !usable(e, now) ? e.status.state : e === first ? 'active' : 'ready',
      msg: e.status && !usable(e, now) ? e.status.msg || '' : '', until: e.status && e.status.until || 0,
    }));
  }

  ipcMain.handle('reels-ai-get', () => {
    const s = load();
    const keys = publicKeys(s);
    const act = keys.find(k => k.state === 'active');
    return { keys, hasKey: !!act, provider: act ? act.provider : (keys[0] || {}).provider || 'gemini', model: act ? act.model : '', providers: PROVIDERS, secure: safeStorage.isEncryptionAvailable() };
  });

  // add a key after checking it really answers
  ipcMain.handle('reels-ai-key-add', async (_e, o) => {
    if (!PROVIDERS[o.provider]) throw new Error('E_BAD_PROVIDER');
    const k = String(o.key || '').trim();
    if (!k) throw new Error('E_NO_KEY');
    if (o.provider === 'cloudflare') {
      await IMG.checkCloudflare(k);
      const s = load();
      s.keys.push({ id: 'k' + Date.now().toString(36), provider: 'cloudflare', model: 'flux-2-klein', ...enc(k), tail: k.slice(-4), label: '' });
      write(s);
      return publicKeys(s);
    }
    const list = await listModels(o.provider, k); // throws with the provider's message if the key is refused
    if (!list.length) throw new Error('E_NO_MODELS');
    const model = o.model && list.some(m => m.id === o.model) ? o.model : await autoModel(o.provider, k);
    const s = load();
    const e = { id: 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), provider: o.provider, model, ...enc(k), tail: k.slice(-4), label: String(o.label || '').slice(0, 60) };
    s.keys.push(e);
    write(s);
    return publicKeys(s);
  });
  ipcMain.handle('reels-ai-key-update', (_e, o) => {
    patchKey(o.id, (e) => {
      if (typeof o.model === 'string') e.model = o.model.trim().slice(0, 200);
      if (typeof o.label === 'string') e.label = o.label.trim().slice(0, 60);
      if (o.retry) delete e.status;
    });
    return publicKeys(load());
  });
  ipcMain.handle('reels-ai-key-remove', (_e, id) => { const s = load(); s.keys = s.keys.filter(e => e.id !== id); write(s); return publicKeys(s); });
  ipcMain.handle('reels-ai-key-order', (_e, ids) => {
    const s = load();
    s.keys.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    write(s);
    return publicKeys(s);
  });
  // old single-key calls from earlier builds keep working
  ipcMain.handle('reels-ai-set', (_e, o) => {
    const s = load();
    if (o.clearKey) { s.keys = []; write(s); }
    return { ok: true, hasKey: s.keys.some(e => usable(e)) };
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
    if (provider === 'mistral' || provider === 'groq') {
      const j = await http(`${COMPAT[provider]}/models`, { headers: { Authorization: `Bearer ${key}` } });
      // both are used on their free tier, so every chat model counts as free here
      return (j.data || [])
        .filter(m => provider !== 'mistral' || (m.capabilities ? m.capabilities.completion_chat !== false : true))
        .filter(m => !/(embed|moderation|ocr|whisper|guard|tts|orpheus|playai|safeguard|compound)/i.test(m.id))
        .map(m => ({ id: m.id, label: m.id, free: true }));
    }
    if (provider === 'openrouter') {
      const j = await http('https://openrouter.ai/api/v1/models', { headers: { Authorization: `Bearer ${key}` } });
      return (j.data || [])
        .filter(m => !(m.architecture?.output_modalities || ['text']).some(x => x !== 'text'))
        .filter(m => !(m.pricing && (+m.pricing.prompt < 0 || +m.pricing.completion < 0)))
        .map(m => {
          const free = isFree(m);
          // rough cost of one scene: ~6k tokens in, ~6k out
          const price = free ? 0 : (+m.pricing?.prompt || 0) * 6000 + (+m.pricing?.completion || 0) * 6000;
          return { id: m.id, label: m.name || m.id, free, price };
        })
        .sort((a, b) => (b.free - a.free));
    }
    throw new Error('E_BAD_PROVIDER');
  }

  const isFree = (m) => /:free$/.test(m.id) || (m.pricing && +m.pricing.prompt === 0 && +m.pricing.completion === 0);
  // Free OpenRouter models, strongest coders first. Unknown free models come after these.
  const OR_PREF = [/glm-5|glm-latest/i, /nemotron-3\.5-super/i, /intellect/i, /gemma-4-31b/i, /nemotron-3-ultra/i, /gemma-4/i, /qwen.*coder/i, /deepseek/i];
  const OR_BAD = /(toolcall|1\.7b|nano|lightning|lyria|^openrouter\/free$)/i;
  function orScore(id) { const i = OR_PREF.findIndex(r => r.test(id)); return i < 0 ? OR_PREF.length : i; }

  // free tiers answer 429 when several scenes ask at once: wait and try again
  // `user` is the prompt text, or { text, image: { mime, data } } with a picture of the style
  async function complete(provider, key, model, system, user) {
    if (typeof user === 'object' && user.image) {
      try { return await completeWaits(provider, key, model, system, user); }
      catch (e) {
        // a model that can't take pictures: ask again with words only
        // (or a provider whose picture checks are down): ask again with words only.
        // Only a refused key or empty credit is passed on, so the caller can move to the next key.
        if ([401, 402, 403].includes(e.status)) throw e;
        return completeWaits(provider, key, model, system, user.text);
      }
    }
    return completeWaits(provider, key, model, system, typeof user === 'object' ? user.text : user);
  }
  async function completeWaits(provider, key, model, system, user) {
    const waits = provider === 'openrouter' ? [] : [1500, 3000, 6000, 12000, 20000];
    for (let i = 0; ; i++) {
      try { return await completeOnce(provider, key, model, system, user); }
      catch (e) {
        if (e.status !== 429 || i >= waits.length) throw e;
        await new Promise(r => setTimeout(r, waits[i] + Math.floor(Math.random() * 800)));
      }
    }
  }
  async function completeOnce(provider, key, model, system, user) {
    const img = typeof user === 'object' ? user.image : null;
    const text = typeof user === 'object' ? user.text : user;
    if (provider === 'gemini') {
      const j = await http(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: img ? [{ inlineData: { mimeType: img.mime, data: img.data } }, { text }] : [{ text }] }], generationConfig: { temperature: 0.9, maxOutputTokens: 32768 } }),
      });
      if (j.promptFeedback?.blockReason) throw new Error('E_BLOCKED');
      const c = j.candidates?.[0];
      // thinking models return their reasoning as parts marked thought:true — keep only the answer
      const out = (c?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
      if (!out.trim()) throw new Error(c?.finishReason === 'SAFETY' ? 'E_BLOCKED' : 'E_EMPTY');
      return out;
    }
    if (COMPAT[provider]) {
      const url = `${COMPAT[provider]}/chat/completions`;
      const headers = { 'content-type': 'application/json', Authorization: `Bearer ${key}` };
      if (provider === 'openrouter') { headers['X-Title'] = 'Splitora Reels'; }
      const j = await http(url, { method: 'POST', headers, body: JSON.stringify({ model, ...(provider === 'openrouter' ? { max_tokens: 16000 } : provider === 'groq' ? { max_tokens: 5000 } : provider === 'mistral' ? { max_tokens: 16000 } : {}), messages: [{ role: 'system', content: system }, { role: 'user', content: img ? [{ type: 'image_url', image_url: { url: `data:${img.mime};base64,${img.data}` } }, { type: 'text', text }] : text }] }) });
      return j.choices?.[0]?.message?.content || '';
    }
    if (provider === 'anthropic') {
      const j = await http('https://api.anthropic.com/v1/messages', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model, max_tokens: 32000, system, messages: [{ role: 'user', content: img ? [{ type: 'image', source: { type: 'base64', media_type: img.mime, data: img.data } }, { type: 'text', text }] : text }] }),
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
    if (provider === 'mistral') {
      const pref = [/^mistral-large-latest$/, /^devstral-medium/, /^mistral-medium-latest$/, /^codestral-latest$/, /large/, /medium/, /codestral/];
      for (const r of pref) { const m = list.find(x => r.test(x.id)); if (m) return m.id; }
    }
    if (provider === 'groq') {
      const pref = [/gpt-oss-120b$/, /qwen.*27b|qwen3/, /kimi/, /llama-3\.3-70b/, /gpt-oss-20b$/];
      for (const r of pref) { const m = list.find(x => r.test(x.id)); if (m) return m.id; }
    }
    if (provider === 'openrouter') {
      const free = list.filter(m => m.free && !OR_BAD.test(m.id)).sort((a, b) => orScore(a.id) - orScore(b.id));
      if (free.length) return free[0].id;
      if (list.some(m => m.id === 'openrouter/free')) return 'openrouter/free';
    }
    return list[0].id;
  }

  ipcMain.handle('reels-ai-auto', async () => {
    const s = load();
    const e = s.keys.find(x => isText(x) && usable(x));
    if (!e) throw new Error('E_NO_KEY');
    const model = await autoModel(e.provider, dec(e));
    patchKey(e.id, (x) => { x.model = model; });
    return model;
  });

  ipcMain.handle('reels-ai-models', async (_e, o = {}) => {
    if (o.id) { const e = load().keys.find(x => x.id === o.id); if (!e) throw new Error('E_NO_KEY'); return listModels(e.provider, dec(e)); }
    if (!o.provider || !o.key) throw new Error('E_NO_KEY');
    return listModels(o.provider, o.key.trim());
  });

  // ---------- recipes ----------
  const stylesDir = path.join(__dirname, 'renderer', 'reels', 'styles');
  function recipe(id) {
    if (!/^[a-z0-9_-]+$/i.test(id)) throw new Error('E_BAD_STYLE');
    return JSON.parse(fs.readFileSync(path.join(stylesDir, 'recipes', id + '.json'), 'utf8'));
  }
  ipcMain.handle('reels-style-recipe', (_e, id) => recipe(id));
  // the style's own preview picture, sent along so the model can see the look it has to match
  function styleImage(id) {
    try {
      const idx = JSON.parse(fs.readFileSync(path.join(stylesDir, 'index.json'), 'utf8'));
      const st = (idx.styles || idx).find(x => x.id === id);
      if (!st || !st.thumb) return null;
      const f = path.join(stylesDir, st.thumb);
      const ext = path.extname(f).slice(1).toLowerCase();
      return { mime: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`, data: fs.readFileSync(f).toString('base64') };
    } catch { return null; }
  }

  const SYSTEM = require('./reels-prompt');

  /** what a failed call says about the key: out of free quota for now, refused for good, or just a bad moment */
  function judge(e) {
    const m = String(e.message || '').replace(/^E_PROVIDER \d+: /, '');
    if (e.status === 401 || /invalid.*key|api key not valid|unauthori[sz]ed|incorrect api key/i.test(m)) return { state: 'bad', msg: m.slice(0, 160) || 'المفتاح مرفوض' };
    if (e.status === 403) {
      if (/free tier|billing|quota|credits/i.test(m)) return { state: 'bad', msg: m.slice(0, 160) };
      return { state: 'bad', msg: m.slice(0, 160) || 'الشركة رفضت المفتاح' };
    }
    if (e.status === 402 || /per.?day|daily|requests per day|RPD|insufficient|credits|quota/i.test(m)) {
      const t = new Date(); t.setUTCHours(24, 5, 0, 0); // free daily limits reset at midnight UTC
      return { state: 'limit', msg: 'الحدود المجانية خلصت', until: t.getTime() };
    }
    if (e.status === 429) return { state: 'limit', msg: 'زحمة، هيرجع بعد شوية', until: Date.now() + 10 * 60 * 1000 };
    return null; // timeouts, empty answers, server hiccups: try the next key but keep this one
  }

  async function sceneWithKey(e, user, system = SYSTEM.system) {
    const key = dec(e);
    if (!key) throw Object.assign(new Error('E_NO_KEY'), { status: 401 });
    let model = e.model;
    if (!model || NOT_TEXT.test(model)) { model = await autoModel(e.provider, key); patchKey(e.id, (x) => { x.model = model; }); }
    try { return { text: await complete(e.provider, key, model, system, user), model }; }
    catch (err) {
      // OpenRouter: free models are often busy (429) and paid ones need credit (402).
      // Walk through the free models of the same key before giving up on it.
      if (e.provider !== 'openrouter' || ![400, 402, 404, 429, 500, 502, 503].includes(err.status)) throw err;
      const list = await listModels('openrouter', key);
      const free = list.filter(m => m.free && !OR_BAD.test(m.id)).sort((a, b) => orScore(a.id) - orScore(b.id)).map(m => m.id);
      const tries = [...new Set([...free, 'openrouter/free'])].filter(id => id !== model).slice(0, 7);
      let last = err;
      for (const id of tries) {
        try {
          const text = await complete('openrouter', key, id, system, user);
          if (!text.trim()) throw new Error('E_EMPTY');
          patchKey(e.id, (x) => { x.model = id; });
          return { text, model: id };
        } catch (er) { last = er; }
      }
      throw last;
    }
  }

  ipcMain.handle('reels-ai-scene', async (_e, o) => {
    const r = recipe(o.styleId);
    const s = load();
    const now = Date.now();
    const order = s.keys.filter(e => isText(e) && usable(e, now));
    if (!order.length) throw new Error(s.keys.length ? 'E_ALL_KEYS_DOWN' : 'E_NO_KEY');
    let last = null;
    const pic = styleImage(o.styleId);
    for (const e of order) {
      const text = SYSTEM.userPrompt({ recipe: r, ...o, recipeMax: e.provider === 'groq' ? 2500 : 9000, hasImage: !!pic });
      const user = pic ? { text, image: pic } : text;
      try {
        const { text, model } = await sceneWithKey(e, user);
        const code = SYSTEM.extractCode(text);
        if (!code) throw new Error('E_NO_CODE');
        if (e.status) patchKey(e.id, (x) => { delete x.status; });
        return { code, model, provider: e.provider, keyId: e.id };
      } catch (err) {
        last = err;
        const verdict = judge(err);
        if (verdict) patchKey(e.id, (x) => { x.status = verdict; });
      }
    }
    throw last;
  });

  // ---------- painted scenes ----------
  const imgDir = () => path.join(app.getPath('userData'), 'reels-images');
  /** asks the text keys in order for the art brief */
  async function artBrief(o) {
    const s = load(), now = Date.now();
    const order = s.keys.filter(e => isText(e) && usable(e, now));
    if (!order.length) throw new Error(s.keys.some(isText) ? 'E_ALL_KEYS_DOWN' : 'E_NO_KEY');
    const user = IMG.brief({ recipe: recipe(o.styleId), ...o });
    let last = null;
    for (const e of order) {
      try {
        for (let i = 0; i < 2; i++) {
          const b = IMG.parse((await sceneWithKey(e, user, IMG.SYSTEM)).text);
          if (b) return b;
        }
        last = new Error('E_NO_BRIEF');
      } catch (err) {
        last = err;
        const v = judge(err);
        if (v) patchKey(e.id, (x) => { x.status = v; });
      }
    }
    throw last;
  }
  ipcMain.handle('reels-ai-paint', async (ev, o) => {
    const tell = (step, sec) => { try { ev.sender.send('reels-paint-step', { id: o.id, step, sec }); } catch { /* window closed */ } };
    tell('brief');
    const b = await artBrief(o);
    const [w, h] = o.aspect === '16:9' ? [1344, 768] : [768, 1344];
    let buf = null, source = 'cloudflare';
    for (const e of load().keys.filter(x => x.provider === 'cloudflare' && usable(x))) {
      tell('paint');
      try { buf = await IMG.paintCloudflare(dec(e), b.prompt, w, h); break; }
      catch (err) { const v = judge(err); if (v) patchKey(e.id, (x) => { x.status = v; }); }
    }
    if (!buf) {
      source = 'free';
      tell('queue');
      buf = await IMG.paintFree(b.prompt, w, h, Math.floor(Math.random() * 1e6), (sec) => tell(sec ? 'queue' : 'paint', sec));
    }
    return { file: IMG.save(imgDir(), buf), camera: b.camera, fx: b.fx, focus: b.focus, prompt: b.prompt, source };
  });
};
