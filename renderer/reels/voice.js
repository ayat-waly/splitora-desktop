/* Splitora Reels — the recorded voice: finds the places where the picture may change without cutting a word. */
(() => {
  'use strict';
  const root = typeof window === 'undefined' ? globalThis : window;
  const size = (s) => s.replace(/[\u064b-\u065f\u0670\u0640]/g, '').length; // vowel marks take no time and no room
  /** every heard word with the time it starts (a) and ends (b); inside a caption the time is shared out by length */
  function words(cues) {
    const out = [];
    for (const c of cues) { const L = String(c.text).split(/\s+/).filter(Boolean), n = L.reduce((s, w) => s + size(w) + 1, 0) || 1; let t = c.start; for (const w of L) { const d = ((c.end - c.start) * (size(w) + 1)) / n; out.push({ w, a: t, b: t + d }); t += d; } }
    return out;
  }
  /** how loud the voice is, 100 times a second */
  function levels(d, rate) {
    const step = Math.max(1, Math.round(rate / 100)), v = new Float32Array(Math.ceil(d.length / step)); let top = 1e-6;
    for (let i = 0; i < v.length; i++) { let s = 0, k = 0; for (let j = i * step; j < Math.min(d.length, (i + 1) * step); j += 2) { s += d[j] * d[j]; k++; } v[i] = Math.sqrt(s / (k || 1)); if (v[i] > top) top = v[i]; }
    for (let i = 0; i < v.length; i++) v[i] /= top; return v;
  }
  /** the quietest moment between lo and hi, near mid when it is quiet all along */
  function quiet(v, lo, hi, mid) {
    if (!v || !v.length || hi <= lo) return mid; let best = [1e9, mid];
    for (let i = Math.max(0, Math.round(lo * 100)); i <= Math.min(v.length - 1, Math.round(hi * 100)); i++) { const s = ((v[i - 1] ?? v[i]) + v[i] * 2 + (v[i + 1] ?? v[i])) / 4 + 0.35 * Math.abs(i / 100 - mid); if (s < best[0]) best = [s, i / 100]; }
    return best[1];
  }
  /** the places where one scene may end and the next begin: between two words, at the quietest moment. n = words before it */
  function cuts(cues, v) {
    const L = words(cues), out = [];
    for (let i = 1; i < L.length; i++) { const p = L[i - 1], q = L[i]; out.push({ n: i, t: quiet(v, p.b - Math.min(0.2, (p.b - p.a) * 0.45), q.a + Math.min(0.2, (q.b - q.a) * 0.45), (p.b + q.a) / 2) }); }
    return out;
  }
  const near = (C, t) => C.reduce((b, c) => (!b || Math.abs(c.t - t) < Math.abs(b.t - t) ? c : b), null);

  root.ReelVoice = { size, words, cuts, near, levels, quiet };
  if (typeof module !== 'undefined') module.exports = root.ReelVoice;
})();
