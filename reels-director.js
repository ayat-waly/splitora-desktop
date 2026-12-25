/* Splitora Reels — the smart director's line to the language models (main process).
   The customer pastes one key of their own, once. This file recognises whose key it is, picks the model by
   itself, and when a free allowance ends it goes on with the next model, then with the next key.
   Keys are stored encrypted on this computer and are only ever sent to the company that issued them. */
const fs = require('fs');
const path = require('path');

const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
const KINDS = {
  google: { find: /(?:^|[^\w.-])(AQ\.[\w.-]{24,}|AIza[\w-]{30,})/, page: 'https://aistudio.google.com/apikey' },
  groq: { find: /(?:^|[^\w-])(gsk_\w{24,})/, page: 'https://console.groq.com/keys' },
  openrouter: { find: /(?:^|[^\w-])(sk-or-[\w-]{24,})/, page: 'https://openrouter.ai/settings/keys' },
  anthropic: { find: /(?:^|[^\w-])(sk-ant-[\w-]{24,})/, page: 'https://platform.claude.com/settings/keys' },
  openai: { find: /(?:^|[^\w-])(sk-(?!or-|ant-)[\w-]{24,})/, page: 'https://platform.openai.com/api-keys' },
};
const GOOGLE = 'https://generativelanguage.googleapis.com/v1beta';
const BASE = { groq: 'https://api.groq.com/openai/v1', openrouter: 'https://openrouter.ai/api/v1', openai: 'https://api.openai.com/v1', anthropic: 'https://api.anthropic.com/v1' };

// models that cannot plan a picture: speech, images, video, embeddings, classifiers…
const NOT_TEXT = /(tts|audio|speech|transcri|whisper|image|imagen|banana|veo|video|embed|aqa|live|realtime|moderation|guard|learnlm|robotics|computer-use|research|lyria|ocr|orpheus|playai|compound|rerank|search|dall|sora|toolcall|decider|codex)/i;
// the models with a free allowance, best first. What a key really offers is read from the company's own list.
const FREE_GOOGLE = ['gemini-3.8-flash', 'gemini-helium', 'gemini-4-hydrogen', 'gemini-3.6-flash', 'gemini-3-flash-preview', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite'];
const PAID_GOOGLE = /(pro|ultra|carbon|neon)/i;
const FREE_GROQ = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];
const FREE_ROUTER = [/glm-\d/, /gemma-4/, /qwen/, /deepseek/, /gpt-oss-120b/, /nemotron-3-ultra/, /nemotron-3\.5-super/, /intellect/, /particle/, /llama/, /mistral/];
const TINY = /(\b[1-9](\.\d)?b\b|nano|lightning|lite|raven|flint)/i;

const version = (id) => parseFloat((id.match(/(\d+(?:[.-]\d+)?)/) || [])[1]?.replace('-', '.') || '0');
const tokens = (s) => { let n = 0; for (let i = 0; i < s.length; i++) n += s.charCodeAt(i) < 128 ? 0.27 : 0.62; return Math.ceil(n); };
const fail = (code, more) => Object.assign(new Error(code), { code }, more);

/** the models of a key, in the order they are asked */
function chain(kind, list) {
  const L = (list || []).filter((m) => !NOT_TEXT.test(m.id)), ids = L.map((m) => m.id);
  if (kind === 'google') {
    if (!ids.length) return FREE_GOOGLE;
    const first = FREE_GOOGLE.filter((id) => ids.includes(id)), big = (id) => parseFloat((id.match(/(\d+)b/) || [])[1] || '0');
    const rest = ids.filter((id) => !first.includes(id) && !PAID_GOOGLE.test(id) && /flash|hydrogen|helium|gemma/i.test(id) && !/latest|-\d{3}$|\d{2}-\d{2,4}$/.test(id));
    rest.sort((a, b) => /gemma/.test(a) - /gemma/.test(b) || /lite/.test(a) - /lite/.test(b) || (/gemma/.test(a) ? big(b) - big(a) : version(b) - version(a)));
    return [...first, ...rest].slice(0, 12);
  }
  if (kind === 'groq') { if (!ids.length) return FREE_GROQ; const first = FREE_GROQ.filter((id) => ids.includes(id)); return [...first, ...ids.filter((id) => !first.includes(id) && /gpt-oss|qwen|llama|kimi|gemma|deepseek|mistral/i.test(id) && !/safeguard/i.test(id))].slice(0, 8); }
  if (kind === 'openrouter') {
    const at = (id) => { const i = FREE_ROUTER.findIndex((r) => r.test(id)); return i < 0 ? 99 : i; };
    return [...ids.filter((id) => /:free$/.test(id) && !TINY.test(id)).sort((a, b) => at(a) - at(b)).slice(0, 8), 'openrouter/free'];
  }
  // paid keys: the small model of the newest family is plenty for this and costs next to nothing
  if (kind === 'openai') { const s = (id) => version(id) * 10 + (/-mini$/.test(id) ? 3 : /^gpt-[\d.]+$/.test(id) ? 2 : -99); const known = ids.filter((id) => /^gpt-\d/.test(id) && s(id) > 0); return (known.length ? known : ids.filter((id) => /^gpt/.test(id))).sort((a, b) => s(b) - s(a) || version(b) - version(a)).slice(0, 3); }
  if (kind === 'anthropic') return [ids.find((id) => /haiku/.test(id)), ids.find((id) => /sonnet/.test(id))].filter(Boolean);
  return [];
}
/** whose key is it? */
function kindOf(text) {
  for (const [kind, k] of Object.entries(KINDS)) { const m = String(text || '').match(k.find); if (m) return { kind, key: m[1].replace(/\.+$/, '') }; }
  return null;
}
/** when midnight comes in California, where Google's free day ends */
function pacificMidnight(t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hourCycle: 'h23', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(t)).map((x) => [x.type, +x.value]));
  return t + DAY - (p.hour * HOUR + p.minute * MIN + p.second * 1e3) + 3 * MIN;
}
/** "2m59.5s", "34s", "750ms", "12" -> milliseconds */
function span(s) {
  if (s === undefined || s === null || s === '') return 0; if (/^[\d.]+$/.test(String(s))) return parseFloat(s) * 1e3;
  let ms = 0; for (const [, n, u] of String(s).matchAll(/([\d.]+)\s*(ms|h|m|s)/g)) ms += parseFloat(n) * { ms: 1, s: 1e3, m: MIN, h: HOUR }[u]; return ms;
}

/** What a refusal means. what: bad (key refused) | empty (no credit) | region | rest (allowance used, comes back at `until`)
    | soon (too many at once, free again at `until`) | skip (this model cannot do it now). wide: true for the whole key. */
function judge(e, kind, now) {
  if (e.foreign) return { what: 'skip', ms: 2 * MIN }; // not the company's own answer: a filter or a sign-in page on the way says nothing about the key
  const m = String(e.message || ''), s = e.status, B = (e.body && (e.body.error || e.body)) || {}, head = (n) => (e.headers && e.headers.get ? e.headers.get(n) : null);
  if (/user location is not supported|country, region, or territory|not available in your (country|region)/i.test(m)) return { what: 'region', wide: true };
  if (s === 401 || /api[ _]?key not valid|invalid api key|incorrect api key|api_key_invalid|reported as leaked|api key expired|no auth credentials|user not found/i.test(m)) return { what: 'bad', wide: true };
  if (s === 402 || /insufficient_quota|credit balance is too low|insufficient credits|key limit exceeded/i.test(m + ' ' + (B.code || '') + ' ' + (B.type || ''))) return { what: 'empty', wide: true };
  if (s === 403) return kind === 'openrouter' ? { what: 'skip' } : /access denied|network settings/i.test(m) && kind === 'groq' ? { what: 'region', wide: true } : { what: 'bad', wide: true };
  if (s === 429) {
    if (kind === 'google') {
      const D = Array.isArray(B.details) ? B.details : [], V = D.flatMap((d) => (/QuotaFailure/.test(d['@type']) && d.violations) || []), wait = span((D.find((d) => /RetryInfo/.test(d['@type'])) || {}).retryDelay);
      if (V.some((v) => String(v.quotaValue) === '0') || /limit: 0\b/.test(m)) return { what: 'rest', until: now + 3 * DAY, quiet: true }; // not part of the free offer at all
      if (V.some((v) => /perday/i.test(v.quotaId || '')) || /per day/i.test(m)) return { what: 'rest', until: pacificMidnight(now) };
      return { what: 'soon', until: now + Math.min(90e3, wait || 35e3), vague: !V.length && !wait };
    }
    if (kind === 'openrouter') {
      const h = (B.metadata && B.metadata.headers) || {}, reset = +(h['X-RateLimit-Reset'] || head('x-ratelimit-reset') || 0);
      if (/per-day/i.test(m)) return { what: 'rest', wide: true, until: reset > now ? reset : new Date(now).setUTCHours(24, 3, 0, 0) };
      if (/per-min/i.test(m)) return { what: 'soon', wide: true, until: reset > now ? Math.min(reset, now + 90e3) : now + 40e3 };
      return { what: 'skip', ms: 3 * MIN };
    }
    const wait = span(head('retry-after')) || span((m.match(/try again in ([\dhms.]+)/i) || [])[1]) || 40e3;
    return wait > 100e3 || /per day/i.test(m) ? { what: 'rest', until: now + Math.max(wait, 5 * MIN) } : { what: 'soon', until: now + wait };
  }
  if (s === 404) return { what: 'skip', ms: DAY };
  if (s === 400 || s === 413 || s === 422) return { what: 'skip', ms: 10 * MIN };
  return { what: 'skip', ms: 2 * MIN }; // busy, slow, empty or refused answer: the next model may do it
}

module.exports = function setupDirector({ app, ipcMain, safeStorage, clipboard, shell, send, fetch: go = fetch, now = Date.now, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const file = () => path.join(app.getPath('userData'), 'reels-director.json');
  const open = new Map(); // keys as text, only in memory
  const soft = new Map(); // short rests that are not worth remembering
  let db = null, refused = '';

  // ---------- keys ----------
  function load() {
    if (db) return db;
    try { db = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { db = {}; }
    if (!Array.isArray(db.keys)) db.keys = [];
    db.keys = db.keys.filter((k) => { try { const t = safeStorage.decryptString(Buffer.from(k.key, 'base64')); if (t) open.set(k.id, t); return !!t; } catch { return false; } });
    return db;
  }
  function save() {
    // without the system's own encryption nothing is written down: the key then lasts until the app closes
    const out = { keys: db.keys.filter((k) => k.key) }; fs.mkdirSync(path.dirname(file()), { recursive: true });
    const tmp = file() + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(out), 'utf8'); fs.renameSync(tmp, file());
  }
  const lock = (t) => { try { return safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(t).toString('base64') : null; } catch { return null; } };

  /** until when a key can give nothing (0 = it can answer now) */
  function resting(k) {
    const t = now(); if (k.until > t) return k.until; const c = chain(k.kind, k.list); if (!c.length) return 0;
    let first = Infinity; for (const id of c) { const u = (k.rest && k.rest[id]) || 0; if (u <= t) return 0; first = Math.min(first, u); } return first;
  }
  function status() {
    load(); const keys = db.keys.map((k) => { const until = resting(k); return { id: k.id, kind: k.kind, tail: k.tail, state: k.bad ? 'bad' : k.empty ? 'empty' : until ? 'rest' : 'ok', until }; }), rest = keys.filter((k) => k.state === 'rest').map((k) => k.until);
    return { on: keys.some((k) => k.state === 'ok'), until: rest.length ? Math.min(...rest) : 0, keys };
  }

  // ---------- requests ----------
  async function http(url, init = {}, ms = 90e3) {
    const c = new AbortController(), timer = setTimeout(() => c.abort(), ms); let res, text;
    try { res = await go(url, { ...init, credentials: 'omit', signal: c.signal }); text = await res.text(); }
    catch (e) { throw fail(e && (e.name === 'AbortError' || c.signal.aborted) ? 'E_SLOW' : 'E_NETWORK', { why: String((e && e.message) || e) }); }
    finally { clearTimeout(timer); }
    let body = null; try { body = JSON.parse(text); } catch { /* not JSON */ }
    if (!res.ok || !body) { const er = (Array.isArray(body) ? body[0] : body) || {}, g = er.error || er; throw Object.assign(new Error(String((g && (g.message || g.type)) || text).slice(0, 600)), { status: res.ok ? 502 : res.status, body: er, headers: res.headers, foreign: !body }); }
    return body;
  }
  const auth = (kind, key) => (kind === 'google' ? { 'x-goog-api-key': key } : kind === 'anthropic' ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' } : { Authorization: `Bearer ${key}` });
  /** asks the company which models this key opens; throws when the key is refused */
  async function models(kind, key) {
    if (kind === 'google') { const j = await http(`${GOOGLE}/models?pageSize=1000`, { headers: auth(kind, key) }, 25e3); return (j.models || []).filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent')).map((m) => ({ id: String(m.name || '').replace(/^models\//, '') })); }
    if (kind === 'openrouter') await http(`${BASE.openrouter}/key`, { headers: auth(kind, key) }, 25e3); // its model list is open to everyone, so the key is checked here
    const j = await http(`${BASE[kind]}/models${kind === 'anthropic' ? '?limit=100' : ''}`, { headers: auth(kind, key) }, 25e3);
    return (j.data || []).filter((m) => kind !== 'openrouter' || /:free$/.test(m.id)).map((m) => ({ id: m.id }));
  }
  async function call(k, model, prompt) {
    const key = open.get(k.id), kind = k.kind, post = (url, body) => http(url, { method: 'POST', headers: { 'content-type': 'application/json', ...auth(kind, key), ...(kind === 'openrouter' ? { 'X-Title': 'Splitora' } : {}) }, body: JSON.stringify(body) });
    let out = '';
    if (kind === 'google') {
      const j = await post(`${GOOGLE}/models/${encodeURIComponent(model)}:generateContent`, { contents: [{ role: 'user', parts: [{ text: prompt }] }] });
      out = (((j.candidates || [])[0] || {}).content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
    } else if (kind === 'anthropic') {
      const j = await post(`${BASE.anthropic}/messages`, { model, max_tokens: 12000, messages: [{ role: 'user', content: prompt }] }); out = (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    } else {
      // Groq's free allowance counts what is asked for and what may be answered together: 8000 a minute
      const room = kind === 'groq' ? { max_completion_tokens: Math.max(1500, Math.min(5000, 7800 - tokens(prompt))), ...(/gpt-oss/.test(model) ? { reasoning_effort: 'low' } : {}) } : kind === 'openai' ? { max_completion_tokens: 12000 } : { max_tokens: 12000 };
      const ask = (extra) => post(`${BASE[kind]}/chat/completions`, { model, ...extra, messages: [{ role: 'user', content: prompt }] });
      let j; try { j = await ask(room); } catch (e) { if (e.status !== 400 || judge(e, kind, now()).what !== 'skip') throw e; j = await ask({}); } // a setting this model does not know
      if (j.error) throw Object.assign(new Error(String(j.error.message || 'error')), { status: +j.error.code || 502, body: j });
      out = String((((j.choices || [])[0] || {}).message || {}).content || '');
    }
    out = out.replace(/<think>[\s\S]*?<\/think>/g, ''); if (!/"?things"?\s*:/.test(out)) throw fail('E_EMPTY'); return out;
  }

  // ---------- what the page can ask for ----------
  async function add(text) {
    const f = kindOf(text); if (!f) throw fail('E_KIND'); load();
    if (db.keys.some((k) => !k.bad && open.get(k.id) === f.key)) throw fail('E_SAME');
    let list; try { list = await models(f.kind, f.key); } catch (e) { if (e.code) throw e; const v = judge(e, f.kind, now()); throw fail(v.what === 'region' ? 'E_REGION' : v.what === 'bad' || v.what === 'empty' || (!e.foreign && (e.status === 400 || e.status === 403)) ? 'E_BAD' : 'E_BUSY', { why: e.message }); }
    const id = 'k' + now().toString(36) + Math.random().toString(36).slice(2, 6); open.set(id, f.key);
    db.keys = db.keys.filter((k) => !(k.bad && k.kind === f.kind)); db.keys.push({ id, kind: f.kind, key: lock(f.key), tail: f.key.slice(-4), list, seen: now(), rest: {} }); save(); return status();
  }
  /** the key the customer has just copied, if there is one; the page never sees it */
  function copied() { const f = kindOf(String(clipboard.readText() || '').slice(0, 400)); return f && f.key !== refused && !load().keys.some((k) => !k.bad && open.get(k.id) === f.key) ? f.key : ''; }
  async function clip(take) { const key = copied(); if (!take) return { found: !!key }; if (!key) throw fail('E_KIND'); try { return await add(key); } catch (e) { if (e.code === 'E_BAD') refused = key; throw e; } }

  /** one question: goes from model to model and from key to key until one of them answers */
  async function ask({ prompt, skip = [] }) {
    load(); const skipped = new Set(skip), text = String(prompt || ''), end = now() + 4 * MIN; let waits = 0, moved = false, offline = false; if (!text) throw fail('E_EMPTY');
    for (;;) {
      let soonest = Infinity; offline = false; let tried = 0;
      for (const k of db.keys) {
        if (k.bad || k.empty || k.until > now()) continue;
        if (now() - (k.seen || 0) > 3 * DAY) { k.seen = now(); models(k.kind, open.get(k.id)).then((l) => { if (l.length) { k.list = l; save(); } }).catch(() => {}); }
        for (const id of chain(k.kind, k.list)) {
          const via = `${k.id}|${id}`; if (skipped.has(via) || ((k.rest || {})[id] || 0) > now()) continue; const s = soft.get(via); if (s && s.until > now()) { if (s.soon) soonest = Math.min(soonest, s.until); continue; }
          if (now() > end) throw fail('E_NONE'); tried++;
          try { const out = await call(k, id, text); soft.delete(via); if (moved) send('director-switch'); return { text: out, via }; }
          catch (e) {
            if (e.code === 'E_NETWORK') { offline = true; break; } const t = now(), v = judge(e, k.kind, t);
            if (v.what === 'bad') { k.bad = true; save(); break; } if (v.what === 'empty') { k.empty = true; save(); moved = true; break; } if (v.what === 'region') { k.until = t + DAY; save(); break; }
            if (v.what === 'rest') { if (!v.quiet) moved = true; if (v.wide) { k.until = v.until; save(); break; } (k.rest = k.rest || {})[id] = v.until; save(); continue; }
            if (v.what === 'soon') { const n = ((soft.get(via) || {}).n || 0) + 1; if (v.vague && n > 2) { (k.rest = k.rest || {})[id] = t + HOUR; save(); moved = true; continue; } soft.set(via, { until: v.until, soon: true, n }); soonest = Math.min(soonest, v.until); if (v.wide) break; continue; }
            soft.set(via, { until: t + (v.ms || 2 * MIN) });
          }
        }
      }
      if (offline && soonest === Infinity) throw fail('E_NETWORK');
      if (soonest < Infinity && waits < 2) { waits++; await wait(Math.max(1000, soonest - now() + 400)); continue; }
      throw fail(tried ? 'E_NONE' : 'E_REST');
    }
  }

  const reply = (name, fn) => ipcMain.handle(name, async (_e, o) => { try { return await fn(o); } catch (e) { throw new Error(e.code || 'E_BUSY'); } });
  reply('director-status', status);
  reply('director-add', (t) => add(String(t || '').slice(0, 400)));
  reply('director-clip', (take) => clip(!!take));
  reply('director-remove', (id) => { load(); db.keys = db.keys.filter((k) => k.id !== id); open.delete(id); save(); return status(); });
  reply('director-ask', (o) => ask(o || {}));
  reply('director-open', (kind) => { if (KINDS[kind]) shell.openExternal(KINDS[kind].page); return true; });
  return { add, ask, status, clip };
};
Object.assign(module.exports, { chain, kindOf, judge, pacificMidnight, span });
