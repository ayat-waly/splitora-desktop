/* Splitora Reels — painted scenes (main process).
   The text model turns a sentence into an art brief; an image model paints it; the app animates the painting.
   Image sources: the user's own Cloudflare key (best, no watermark), otherwise the free public
   Pollinations endpoint, which allows one picture every 45 seconds per network. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SYSTEM = `You are the art director of short vertical videos. For ONE narration sentence you write the brief for ONE painting made by an image model, plus how the camera and air should move.

Reply with ONLY a JSON object:
{"prompt": "...", "camera": "in|out|left|right|up|down", "fx": "dust|rain|snow|embers|rays|mist|sparkle|none", "focus": [x, y]}

prompt (English, 35 to 70 words, one flowing description):
- Start with the style: its name plus 3 to 5 concrete visual traits (medium, line, palette, texture), taken from the style notes. If the notes are technical or Chinese, translate them into what the picture LOOKS like.
- Then the subject: one large clear main subject that shows exactly what the sentence says, what it is doing, and where. Use the right people, clothes, buildings and period (Sumerian = stepped ziggurat, bearded priests, clay tablets; Pharaonic = pyramids, temple columns, pharaoh; Greek = marble columns, robes).
- The transcript is Egyptian Arabic from speech recognition and may contain misheard words: use the whole narration to understand the real meaning.
- If the user gives a visual idea, the idea IS the subject. Follow it exactly.
- Abstract sentence: choose a concrete scene that explains it, never empty background.
- Say "full-bleed scene in the style of ...", never "a print of", "a poster of" or "a painting of": those words make the model draw paper margins.
- Full-frame picture, main subject in the upper two thirds, calmer lower part. No text, letters, borders, frames or signatures. Do not name living artists.
- Each scene must be a different composition from its neighbours, but in the same style.
- Never depict God, prophets or their companions; show places, nature, light or objects instead.
focus: where the main subject sits, 0..1 from the left and from the top.`;

function brief({ recipe, sentence, sentences = [], index = 0, idea = '', aspect = '9:16' }) {
  const r = { ...recipe };
  delete r.id; delete r.source; delete r.notes_language; delete r.mechanism;
  let notes = JSON.stringify(r);
  if (notes.length > 2600) notes = notes.slice(0, 2600) + '…';
  return `Style: ${recipe.style}\nStyle notes: ${notes}\n\nNarration:\n${sentences.map((s, i) => `${i === index ? '>>' : '  '} ${i + 1}. ${s}`).join('\n')}\n\nSentence to paint: «${sentence}»\n${idea ? `The user's visual idea (this is the subject): «${idea}»\n` : ''}Frame: ${aspect === '16:9' ? 'wide 16:9' : 'tall 9:16'}`;
}

const CAMERAS = ['in', 'out', 'left', 'right', 'up', 'down'];
const FX = ['dust', 'rain', 'snow', 'embers', 'rays', 'mist', 'sparkle', 'none'];
function parse(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) return null;
  let j; try { j = JSON.parse(m[0]); } catch { return null; }
  const prompt = String(j.prompt || '').replace(/\s+/g, ' ').trim();
  if (prompt.length < 20) return null;
  const f = Array.isArray(j.focus) ? j.focus.map(Number) : [];
  const ok = (n) => Number.isFinite(n) && n >= 0 && n <= 1;
  return {
    prompt: prompt.slice(0, 900),
    camera: CAMERAS.includes(j.camera) ? j.camera : 'in',
    fx: FX.includes(j.fx) ? j.fx : 'dust',
    focus: ok(f[0]) && ok(f[1]) ? [f[0], f[1]] : [0.5, 0.42],
  };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, init, ms) {
  try { return await fetch(url, { ...init, signal: AbortSignal.timeout(ms) }); }
  catch (e) { throw new Error(e.name === 'TimeoutError' ? 'E_IMG_TIMEOUT' : 'E_NETWORK'); }
}
const isPic = (b) => b.length > 2000 && ((b[0] === 0xff && b[1] === 0xd8) || (b[0] === 0x89 && b[1] === 0x50) || b.slice(8, 12).toString() === 'WEBP');

const CF = 'https://api.cloudflare.com/client/v4/accounts/';
function splitCf(key) {
  const [acc, ...rest] = String(key).trim().split(/[\s:]+/);
  const token = rest.join('');
  if (!/^[a-f0-9]{32}$/i.test(acc) || !token) throw new Error('E_CF_FORMAT');
  return { acc, token };
}
async function cfFail(res) {
  const t = await res.text().catch(() => '');
  let msg = t.slice(0, 200); try { msg = JSON.parse(t).errors?.[0]?.message || msg; } catch { /* keep text */ }
  return Object.assign(new Error(`E_PROVIDER ${res.status}: ${msg}`), { status: res.status });
}
async function checkCloudflare(key) {
  const { acc, token } = splitCf(key);
  const res = await get(`${CF}${acc}/ai/models/search?per_page=1`, { headers: { Authorization: `Bearer ${token}` } }, 30000);
  if (!res.ok) throw await cfFail(res);
}
async function paintCloudflare(key, prompt, w, h) {
  const { acc, token } = splitCf(key);
  const run = async (model, init) => {
    const res = await get(`${CF}${acc}/ai/run/${model}`, { method: 'POST', ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) } }, 120000);
    if (!res.ok) throw await cfFail(res);
    const j = await res.json();
    const b = Buffer.from((j.result && j.result.image) || j.image || '', 'base64');
    if (!isPic(b)) throw new Error('E_IMG_EMPTY');
    return b;
  };
  const form = new FormData();
  form.set('prompt', prompt); form.set('width', String(w)); form.set('height', String(h));
  try { return await run('@cf/black-forest-labs/flux-2-klein-4b', { body: form }); }
  catch (e) {
    if ([401, 403, 429].includes(e.status)) throw e;
    return run('@cf/black-forest-labs/flux-1-schnell', { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt, steps: 8 }) });
  }
}

// one free picture at a time, spaced the way the service asks for
const GAP = 46000;
let line = Promise.resolve();
let nextAt = 0;
function paintFree(prompt, w, h, seed, onWait) {
  const job = line.then(async () => {
    let last = null;
    for (let i = 0; i < 5; i++) {
      const ms = nextAt - Date.now();
      if (ms > 0) { onWait(Math.ceil(ms / 1000)); await wait(ms); }
      onWait(0);
      const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${w}&height=${h}&model=flux&seed=${seed + i}&safe=true`;
      try {
        const res = await get(url, {}, 120000);
        const b = Buffer.from(await res.arrayBuffer());
        if (res.ok && isPic(b)) { nextAt = Date.now() + GAP; return b; }
        const s = b.toString('utf8', 0, 400);
        const again = +(s.match(/Retry after (\d+)s/i) || [])[1];
        last = Object.assign(new Error(`E_PROVIDER ${res.status}: ${s}`), { status: res.status });
        nextAt = Date.now() + (again ? (again + 2) * 1000 : 15000);
      } catch (e) { last = e; nextAt = Date.now() + 10000; }
    }
    throw last;
  });
  line = job.catch(() => {});
  return job;
}

function save(dir, buf) {
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, crypto.randomUUID() + (buf[0] === 0x89 ? '.png' : buf[0] === 0xff ? '.jpg' : '.webp'));
  fs.writeFileSync(f, buf);
  return f;
}

module.exports = { SYSTEM, brief, parse, checkCloudflare, paintCloudflare, paintFree, save };
