/* Splitora Reels — the recorded voice: finds the places where the picture may change without cutting a word,
   and keeps the captions on the voice when the user corrects a word that was heard wrong. */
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
  // ---- corrected words ----
  const nrm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u064b-\u065f\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/[^\p{L}\p{N}]/gu, '');
  const pairs = (w) => Array.from(w, (_, i) => w.slice(i, i + 2)).filter((x) => x.length > 1);
  /** how alike two words look, 0–1 */
  function alike(a, b, A, B) {
    if (a === b) return 1; if (!A.length || !B.length) return 0; let n = 0, used = 0;
    for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) if (A[i] === B[j] && !(used & (1 << j))) { used |= 1 << j; n++; break; }
    return (2 * n) / (A.length + B.length);
  }
  const END = /[.،,؛;:!؟?…]["»”)]*$/;
  /** new words on the times of the heard ones: like meets like, and what was not heard on its own shares its neighbour's time */
  function align(H, list) {
    const T = list.map((w) => ({ w })), n = H.length, m = T.length, h = H.map((x) => nrm(x.w)), t = T.map((x) => nrm(x.w)), ph = h.map(pairs), pt = t.map(pairs), GAP = -0.35, W = m + 1, S = new Float32Array((n + 1) * W), D = new Uint8Array((n + 1) * W);
    for (let i = 1; i <= n; i++) { S[i * W] = i * GAP; D[i * W] = 1; } for (let j = 1; j <= m; j++) { S[j] = j * GAP; D[j] = 2; }
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) { const s = alike(h[i - 1], t[j - 1], ph[i - 1], pt[j - 1]), x = S[(i - 1) * W + j - 1] + (s >= 0.45 ? s * 2 - 0.4 : s - 0.6), y = S[(i - 1) * W + j] + GAP, z = S[i * W + j - 1] + GAP, k = i * W + j; if (x >= y && x >= z) { S[k] = x; D[k] = 0; } else if (y >= z) { S[k] = y; D[k] = 1; } else { S[k] = z; D[k] = 2; } }
    for (let i = n, j = m; i > 0 || j > 0;) { const d = D[i * W + j]; if (d === 0) { i--; j--; T[j].a = H[i].a; T[j].b = H[i].b; } else if (d === 1) i--; else j--; }
    for (let j = 0; j < m; j++) { if (T[j].a !== undefined) continue; let e = j; while (e < m && T[e].a === undefined) e++; const p = j > 0 ? j - 1 : j, q = j > 0 ? e : Math.min(m, e + 1), from = j > 0 ? T[p].a : H[0].a, to = e < m ? (j > 0 ? T[e].a : T[e].b) : H[n - 1].b, len = T.slice(p, q).reduce((s, x) => s + size(x.w) + 1, 0); let at = from; for (let k = p; k < q; k++) { const d = ((to - from) * (size(T[k].w) + 1)) / len; T[k].a = at; T[k].b = at + d; at += d; } j = e - 1; }
    const out = []; let cur = null;
    for (const x of T) { if (!cur || END.test(cur.last) || size(cur.text) + size(x.w) > 42 || x.a - cur.end > 0.45) out.push((cur = { start: x.a, end: x.b, text: x.w, last: x.w })); else { cur.text += ' ' + x.w; cur.end = Math.max(cur.end, x.b); cur.last = x.w; } }
    out.forEach((c, i) => { delete c.last; const nx = out[i + 1]; if (nx && nx.start - c.end < 0.3) c.end = nx.start; if (c.end - c.start < 0.12) c.end = c.start + 0.12; });
    return out;
  }
  const inside = (w, from, to) => { const m = (w.a + w.b) / 2; return m >= from && m < to; };
  /** what is said between two times */
  const said = (cues, from, to) => words(cues).filter((w) => inside(w, from, to)).map((w) => w.w).join(' ');
  /** the captions with other words between two times; every word outside keeps its text and its time */
  function reword(cues, from, to, text) {
    const T = String(text || '').split(/\s+/).filter(Boolean), out = [], mine = [], put = (L, W) => { if (W.length) L.push({ start: W[0].a, end: W[W.length - 1].b, text: W.map((w) => w.w).join(' ') }); }; if (!T.length) return cues;
    for (const c of cues) { const W = words([c]), M = W.filter((w) => inside(w, from, to)); if (!M.length) out.push(c); else if (M.length === W.length) mine.push({ ...c }); else { put(out, W.filter((w) => (w.a + w.b) / 2 < from)); put(mine, M); put(out, W.filter((w) => (w.a + w.b) / 2 >= to)); } }
    if (!mine.length) return cues; const H = words(mine);
    if (T.length === H.length) { let k = 0; for (const c of mine) { const n = words([c]).length; c.text = T.slice(k, k + n).join(' '); k += n; } out.push(...mine); } else out.push(...align(H, T));
    return out.sort((a, b) => a.start - b.start);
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

  root.ReelVoice = { size, words, cuts, near, levels, quiet, said, reword };
  if (typeof module !== 'undefined') module.exports = root.ReelVoice;
})();
