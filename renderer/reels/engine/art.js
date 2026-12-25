/* Splitora drawing engine 2/8 — the drawing library and the materials it can be made of.
   A drawing is a stack of filled outlines (Noto, Apache-2.0 / Fluent, MIT). It is never shown as it is:
   every style recolours it and rebuilds it in its own material (ink, paper, clay, glass, pixels, neon…). */
(() => {
  'use strict';
  const SE = window.SE, { TAU, clamp, lerp, smooth, noise, fbm, hash, rand, C, css, mix, lum, hsl, unhsl, light, dark, cv, G, lin, rad, blurred, tinted, tex } = SE;

  // ---------- outlines ----------
  const shapeCache = new Map();
  const PERSON = /(^|-)(man|woman|men|women|boy|girl|person|people|baby|child|family|couple|teacher|student|judge|farmer|cook|mechanic|scientist|technologist|singer|artist|pilot|firefighter|police|detective|guard|ninja|worker|prince|princess|superhero|supervillain|mage|vampire|older|old|hand|hands|fist|thumbs|palm|finger|ear|nose|foot|leg|biceps|selfie|nail|bride|groom|surfing|swimming|running|walking|dancing|beard)(-|$)/;
  SE.has = (id) => !!(SE.DATA.art[id]);
  SE.shapes = (id, set = 'n') => {
    const e = SE.DATA.art[id]; if (!e) return null;
    const s = (set === 'n' ? (e[0] ? 0 : 1) : e[1] ? 1 : 0), key = id + s; let r = shapeCache.get(key); if (r) return r;
    const vb = s ? 32 : 128, svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${vb} ${vb}`); svg.setAttribute('width', vb); svg.setAttribute('height', vb); svg.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;pointer-events:none'; svg.innerHTML = e[s]; document.body.append(svg);
    const list = [], step = vb / 190, person = PERSON.test(id);
    for (const el of svg.querySelectorAll('path,circle,rect,ellipse,polygon,polyline,line')) {
      if (el.closest('defs,mask,clipPath,linearGradient,radialGradient')) continue;
      const cs = getComputedStyle(el); let fill = cs.fill, op = +cs.opacity * (cs.fillOpacity === '' ? 1 : +cs.fillOpacity);
      for (let p = el.parentElement; p && p !== svg; p = p.parentElement) op *= +getComputedStyle(p).opacity;
      if (fill.startsWith('url')) { const q = fill.match(/#([^")]+)/), g = q && svg.querySelector('#' + CSS.escape(q[1])), st = g ? [...g.querySelectorAll('stop')].map((x) => C(getComputedStyle(x).stopColor)) : []; const al = g ? [...g.querySelectorAll('stop')].map((x) => +getComputedStyle(x).stopOpacity) : []; if (al.length && Math.min(...al) < 0.12) { if (list.length) continue; } else if (al.length) op *= al.reduce((a, b) => a + b, 0) / al.length; fill = st.length ? css(st.reduce((a, b) => a.map((v, i) => v + b[i]), [0, 0, 0]).map((v) => v / st.length)) : 'rgb(150,150,150)'; }
      const strokeOnly = fill === 'none'; if (strokeOnly && cs.stroke === 'none') continue;
      let L = 0; try { L = el.getTotalLength(); } catch { continue; } if (!(L > 0)) continue;
      const n = Math.max(8, Math.min(900, Math.ceil(L / step))), m = el.getCTM(), subs = []; let cur = [], prev = null;
      for (let i = 0; i <= n; i++) { const q = el.getPointAtLength((L * i) / n), p = m ? [m.a * q.x + m.c * q.y + m.e, m.b * q.x + m.d * q.y + m.f] : [q.x, q.y]; if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) > (L / n) * 2.2 + 1e-6) { if (cur.length > 2) subs.push(cur); cur = []; } cur.push(p); prev = p; }
      if (cur.length > 2) subs.push(cur); if (!subs.length) continue;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, area = 0;
      for (const b of subs) { let a = 0; for (let i = 0; i < b.length; i++) { const p = b[i], q = b[(i + 1) % b.length]; a += p[0] * q[1] - q[0] * p[1]; if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } area += Math.abs(a / 2); }
      const col = strokeOnly ? C(cs.stroke) : C(fill), h = hsl(col), skin = person && !strokeOnly && h[0] > 34 && h[0] < 54 && h[1] > 0.6 && h[2] > 0.4;
      list.push({ subs, col: skin ? unhsl(24, 0.62, clamp(h[2] + 0.13, 0.5, 0.86)) : col, skin: skin || (person && h[0] > 12 && h[0] < 40 && h[1] > 0.3 && h[2] > 0.55), op: op || 1, area: strokeOnly ? 0.01 : area / (vb * vb), bb: [x0 / vb, y0 / vb, x1 / vb, y1 / vb], so: strokeOnly ? (parseFloat(cs.strokeWidth) || 1) / vb : 0 });
    }
    svg.remove();
    r = { vb, list, id }; if (shapeCache.size > 220) shapeCache.delete(shapeCache.keys().next().value); shapeCache.set(key, r); return r;
  };

  // ---------- colour of a style ----------
  /** returns rgb -> rgb. duo: one accent ramp · nat: natural colours pulled into the scene · map: nearest colours of the palette · mono: a ramp */
  SE.toner = (T, acc) => {
    const amb = C(T.amb || '#ffffff'), k = T.k ?? 0;
    if (T.t === 'mono') { const R = T.ramp.map(C); return (c, q) => { const l = clamp(lum(c) * (T.gain || 1) + (T.lift || 0)) * (R.length - 1), i = Math.min(R.length - 2, Math.floor(l)); return mix(R[i], R[i + 1], l - i); }; }
    if (T.t === 'duo') { const A = C(acc || T.acc), hi = C(T.hi || '#fbfbfe'), D = mix(A, C(T.lo || '#1f2347'), 0.62); return (c, q) => { const l = lum(c); if (q && q.skin && T.skin) return mix(C(T.skin), A, 0.08); if (l > 0.86) return hi; if (l > 0.5) return mix(hi, A, lerp(0.62, 0.12, (l - 0.5) / 0.36)); if (l > 0.22) return mix(A, mix(hi, A, 0.62), (l - 0.22) / 0.28); return mix(D, A, l / 0.22); }; }
    if (T.t === 'map') {
      const P = [...(acc ? [acc] : []), ...T.pal].map((c) => ({ c: C(c), h: hsl(c) })), S = P.filter((p) => p.h[1] > 0.14), N = [C(T.lo || '#1b1d28'), C(T.mid || '#8f94a5'), C(T.hi || '#ffffff')];
      return (c, q) => {
        const h = hsl(c), l = lum(c); if (q && q.skin) return mix(mix(c, amb, k + 0.06), C(T.skin || c), T.skin ? 0.75 : 0);
        if (h[1] < 0.16 || !S.length || l < 0.09 || l > 0.93) return mix(l < 0.5 ? mix(N[0], N[1], l * 2) : mix(N[1], N[2], l * 2 - 1), amb, k * 0.6);
        let b = S[0], bd = 1e9; for (const p of S) { let d = Math.abs(p.h[0] - h[0]); d = Math.min(d, 360 - d) + Math.abs(p.h[2] - h[2]) * 40; if (d < bd) { bd = d; b = p; } }
        const m = b.h, L = clamp(m[2] + (h[2] - 0.5) * (T.keep ?? 0.55), 0.06, 0.95); return mix(unhsl(m[0], m[1] * (T.sat ?? 1), L), amb, k);
      };
    }
    const sat = T.sat ?? 1, li = T.l ?? 0, ct = T.ct ?? 1;
    return (c, q) => { const h = hsl(c); return mix(unhsl(h[0] + (T.h || 0), clamp(h[1] * (q && q.skin ? Math.min(1, sat + 0.15) : sat)), clamp((h[2] - 0.5) * ct + 0.5 + li)), amb, k); };
  };

  // ---------- building ----------
  const PAD = 0.09;
  function make(id, size, M, o) {
    const src = SE.shapes(id, M.set || o.set || 'n'); if (!src) return null;
    const pad = size * (M.pad || PAD), S = Math.ceil(size + pad * 2), k = size / src.vb, tone = SE.toner(o.tone, o.acc), seed = o.seed || 1, wa = size * 0.0052 * (M.wob ?? 0), wf = (0.42 * 32) / src.vb, wb = size * 0.0017 * (M.boil ?? (M.wob ? 1 : 0));
    const pts = (b, v = 0) => b.map(([x, y]) => [pad + x * k + (wa ? wa * noise(x * wf, y * wf, seed) : 0) + (wb ? wb * noise(x * wf * 3, y * wf * 3, seed + 9 + v * 5) : 0), pad + y * k + (wa ? wa * noise(x * wf, y * wf, seed + 3) : 0) + (wb ? wb * noise(x * wf * 3, y * wf * 3, seed + 13 + v * 5) : 0)]);
    const path = (q, v = 0) => { const P = new Path2D(); q.subs.forEach((b) => { pts(b, v).forEach((p, i) => (i ? P.lineTo(p[0], p[1]) : P.moveTo(p[0], p[1]))); if (!q.so) P.closePath(); }); return P; };
    const box = (q) => [pad + q.bb[0] * size, pad + q.bb[1] * size, pad + q.bb[2] * size, pad + q.bb[3] * size];
    let bx = [1e9, 1e9, -1e9, -1e9]; for (const q of src.list) { const b = box(q); bx = [Math.min(bx[0], b[0]), Math.min(bx[1], b[1]), Math.max(bx[2], b[2]), Math.max(bx[3], b[3])]; }
    return { id, list: src.list, S, size, pad, seed, tone, path, pts, box, M, o, bb: [bx[0] - S / 2, bx[1] - S / 2, bx[2] - S / 2, bx[3] - S / 2], col: (q) => tone(q.col, q) };
  }
  const fillShape = (g, B, q, P, col) => { if (q.so) { g.strokeStyle = col; g.lineWidth = q.so * B.size; g.lineCap = 'round'; g.stroke(P); } else { g.fillStyle = col; g.fill(P, 'evenodd'); } };
  const weight = (q, w) => (q.op < 0.42 ? 0 : q.area > 0.02 ? w : q.area > 0.004 ? w * 0.72 : q.area > 0.0011 ? w * 0.55 : 0);
  /** plain colour picture */
  function flatBase(B, v = 0, f) { const c = cv(B.S, B.S), g = G(c); for (const q of B.list) { g.globalAlpha = q.op; fillShape(g, B, q, B.path(q, v), css(f ? f(q) : B.col(q))); } return c; }
  const atop = (g, fn) => { g.save(); g.globalCompositeOperation = 'source-atop'; fn(); g.restore(); };
  const px = (c) => G(c, 1).getImageData(0, 0, c.width, c.height);
  const small = (c, q) => { const o = cv(c.width * q, c.height * q), g = G(o, 1); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, o.width, o.height); return o; };

  /** outlines that are really in front (a shape hides the lines behind it) */
  function edges(B, col, w, v = 0, own) { const c = cv(B.S, B.S), g = G(c); g.lineJoin = g.lineCap = 'round'; for (const q of B.list) { if (q.so || q.op < 0.6) continue; const P = B.path(q, v), lw = weight(q, w); g.globalCompositeOperation = 'destination-out'; g.fill(P, 'evenodd'); g.globalCompositeOperation = 'source-over'; if (lw) { g.strokeStyle = own ? css(own(q)) : css(col); g.lineWidth = lw; g.stroke(P); } } return c; }
  /** distance to the nearest outside pixel */
  function edt(m, w, h) {
    const INF = 1e9, n = Math.max(w, h), f = new Float32Array(n), d = new Float32Array(n), v = new Int32Array(n), z = new Float32Array(n + 1), D = new Float32Array(w * h);
    const pass = (len) => { let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF; for (let q = 1; q < len; q++) { let s; do { const p = v[k]; s = (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p); } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = INF; } k = 0; for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; const p = v[k]; d[q] = (q - p) * (q - p) + f[p]; } };
    for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = m[y * w + x] ? INF : 0; pass(h); for (let y = 0; y < h; y++) D[y * w + x] = d[y]; }
    for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = D[y * w + x]; pass(w); for (let x = 0; x < w; x++) D[y * w + x] = Math.sqrt(d[x]); }
    return D;
  }
  /** rounded heights: every shape is a soft pillow sitting on the ones below it */
  function heights(B, q, round, amp) {
    const w = Math.ceil(B.S * q), H = new Float32Array(w * w), c = cv(w, w), g = G(c, 1);
    for (const s of B.list) {
      if (s.op < 0.45 || s.area < 0.0004) continue; const b = B.box(s), x0 = clamp(Math.floor(b[0] * q) - 2, 0, w - 1), y0 = clamp(Math.floor(b[1] * q) - 2, 0, w - 1), x1 = clamp(Math.ceil(b[2] * q) + 3, 1, w), y1 = clamp(Math.ceil(b[3] * q) + 3, 1, w), bw = x1 - x0, bh = y1 - y0; if (bw < 3 || bh < 3) continue;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(x0, y0, bw, bh); g.setTransform(q, 0, 0, q, 0, 0); fillShape(g, B, s, B.path(s), '#000');
      const a = g.getImageData(x0, y0, bw, bh).data, m = new Uint8Array(bw * bh); for (let i = 0; i < m.length; i++) m[i] = a[i * 4 + 3] > 120 ? 1 : 0;
      const D = edt(m, bw, bh); let mx = 0; for (let i = 0; i < D.length; i++) if (D[i] > mx) mx = D[i];
      const R = Math.min(B.S * q * round, mx * 0.96 + 0.5), k = amp * R, keep = s.area > 0.02 ? 0.12 : 0.92;
      for (let y = 0, i = 0; y < bh; y++) for (let x = 0; x < bw; x++, i++) if (m[i]) { const t = Math.min(1, D[i] / R), j = (y + y0) * w + x + x0; H[j] = H[j] * keep + k * (0.12 + Math.sqrt(1 - (1 - t) * (1 - t))); }
    }
    return { H, w };
  }
  function box3(A, w, n = 1) { const T = new Float32Array(A.length); for (let r = 0; r < n; r++) { for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const i = y * w + x; T[i] = (A[i] * 2 + A[x ? i - 1 : i] + A[x < w - 1 ? i + 1 : i]) / 4; } for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const i = y * w + x; A[i] = (T[i] * 2 + T[y ? i - w : i] + T[y < w - 1 ? i + w : i]) / 4; } } return A; }
  function wide(A, w, r) { const T = new Float32Array(A.length), O = new Float32Array(A.length), n = 2 * r + 1; for (let y = 0; y < w; y++) { let s = 0; for (let x = -r; x <= r; x++) s += A[y * w + clamp(x, 0, w - 1)]; for (let x = 0; x < w; x++) { T[y * w + x] = s / n; s += A[y * w + Math.min(w - 1, x + r + 1)] - A[y * w + Math.max(0, x - r)]; } } for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += T[clamp(y, 0, w - 1) * w + x]; for (let y = 0; y < w; y++) { O[y * w + x] = s / n; s += T[Math.min(w - 1, y + r + 1) * w + x] - T[Math.max(0, y - r) * w + x]; } } return O; }

  const METAL = {
    gold: [[0, '#3a2205'], [0.28, '#8d5a12'], [0.46, '#f3cf6b'], [0.54, '#fff6cf'], [0.62, '#d79a2c'], [0.82, '#7a470b'], [1, '#f1c45a']],
    chrome: [[0, '#171c26'], [0.3, '#5c6778'], [0.48, '#eef3fa'], [0.55, '#ffffff'], [0.62, '#8794a7'], [0.8, '#2b3341'], [1, '#c9d4e2']],
    bronze: [[0, '#1d0f08'], [0.3, '#5e3216'], [0.5, '#d08a4c'], [0.57, '#ffd9a8'], [0.68, '#8c4b22'], [1, '#3a1d0d']],
    steel: [[0, '#222831'], [0.35, '#69737f'], [0.52, '#dfe5ea'], [0.6, '#a5aeb8'], [1, '#4b545f']],
    rose: [[0, '#45161b'], [0.35, '#b0625e'], [0.5, '#ffd6c9'], [0.62, '#d98a7e'], [1, '#7c3a3a']],
    neon: [[0, '#150a33'], [0.3, '#5b1fb8'], [0.5, '#ff5fd2'], [0.6, '#ffd0f5'], [0.75, '#27c9ff'], [1, '#101a5a']],
  };
  const ramp = (st, p) => { for (let i = 1; i < st.length; i++) if (p <= st[i][0]) return mix(st[i - 1][1], st[i][1], (p - st[i - 1][0]) / (st[i][0] - st[i - 1][0])); return C(st[st.length - 1][1]); };

  const MAT = {
    /** clean vector fills with a soft light from one side */
    flat(B, m) {
      const c = cv(B.S, B.S), g = G(c), up = m.hi ?? 0.12, dn = m.lo ?? 0.14, ol = m.ol ? (m.w || 0.012) * B.size : 0;
      if (ol) { g.lineJoin = g.lineCap = 'round'; g.strokeStyle = css(m.ol); g.lineWidth = ol * 2; for (const q of B.list) if (q.op > 0.75 && q.area > 0.002) g.stroke(B.path(q)); }
      for (const q of B.list) { const b = B.box(q), k = B.col(q), P = B.path(q); g.globalAlpha = q.op; fillShape(g, B, q, P, q.area > 0.003 ? lin(g, 0, b[1], 0, b[3], css(light(k, up)), css(k), css(dark(k, dn))) : css(k)); if (m.il && q.op > 0.75) { const w = weight(q, m.il * B.size); if (w) { g.globalAlpha = m.ila || 1; g.strokeStyle = m.ilc ? css(m.ilc) : css(dark(k, 0.42)); g.lineWidth = w; g.lineJoin = 'round'; g.stroke(P); } } }
      g.globalAlpha = 1;
      if (m.side !== 0) atop(g, () => { g.fillStyle = lin(g, B.S * 0.2, 0, B.S * 0.86, B.S * 0.2, [0, 'rgba(255,255,255,.13)'], [0.5, 'rgba(255,255,255,0)'], [0.5, `rgba(${m.shc || '20,14,60'},${(m.side ?? 0.13) * 0.8})`], [1, `rgba(${m.shc || '20,14,60'},${m.side ?? 0.13})`]); g.fillRect(0, 0, B.S, B.S); });
      if (m.tex) atop(g, () => { g.globalAlpha = m.ta || 0.35; g.globalCompositeOperation = 'source-atop'; const t = cv(B.S, B.S), k = G(t); k.drawImage(tex(m.tex, B.S / 2, B.S / 2), 0, 0, B.S, B.S); k.globalCompositeOperation = 'multiply'; k.drawImage(c, 0, 0); k.globalCompositeOperation = 'destination-in'; k.drawImage(c, 0, 0); g.drawImage(t, 0, 0); });
      return { c: [c] };
    },
    /** pen outlines + colour, three takes so the line keeps breathing */
    ink(B, m) {
      const n = m.v || 3, w0 = Math.max(m.min || 3.4, B.size * (m.w || 0.0125)), ik = css(m.ink || '#1f2347'), out = { c: [], line: [] }, off = (m.off || 0) * B.size;
      for (let v = 0; v < n; v++) {
        const L = cv(B.S, B.S), c = cv(B.S, B.S), l = G(L), g = G(c); for (const k of [l, g]) { k.lineJoin = k.lineCap = 'round'; k.strokeStyle = ik; }
        if (off) for (const q of B.list) { g.save(); g.translate(off, off * 0.7); g.globalAlpha = q.op; fillShape(g, B, q, B.path(q, v), css(B.col(q))); g.restore(); }
        for (const q of B.list) { const P = B.path(q, v), w = weight(q, w0); l.globalAlpha = w ? 1 : 0; if (!q.so) { l.fillStyle = css(m.paper || '#fbfbfe'); l.fill(P, 'evenodd'); } if (!off) { g.globalAlpha = q.op; fillShape(g, B, q, P, css(B.col(q))); } g.globalAlpha = l.globalAlpha = 1; if (w && !q.so) { g.strokeStyle = l.strokeStyle = ik; l.lineWidth = g.lineWidth = w; l.stroke(P); g.stroke(P); } }
        if (m.hatch) MAT._hatch(B, g, m, v);
        if (m.halo) { const o = cv(B.S, B.S), k = G(o); k.lineJoin = 'round'; k.strokeStyle = css(m.halo); k.lineWidth = (m.halow || 0.05) * B.size; for (const q of B.list) if (q.op > 0.7) k.stroke(B.path(q, v)); k.drawImage(c, 0, 0); out.c.push(o); } else out.c.push(c);
        out.line.push(L);
      }
      out.w0 = w0; return out;
    },
    _hatch(B, g, m, v) { atop(g, () => { g.strokeStyle = css(m.hatchc || m.ink || '#1f2347', m.hatcha || 0.5); g.lineWidth = Math.max(1.5, B.size * 0.004); for (const q of B.list) { const l = lum(q.col); if (q.area < 0.01 || l > (m.ht || 0.55)) continue; g.save(); g.clip(B.path(q, v), 'evenodd'); const b = B.box(q), st = B.size * (0.012 + l * 0.03); for (let x = b[0] - (b[3] - b[1]); x < b[2]; x += st) { g.beginPath(); g.moveTo(x, b[3]); g.lineTo(x + (b[3] - b[1]), b[1]); g.stroke(); } g.restore(); } }); },
    /** outlines only: blueprint, chalk, neon, doodle */
    line(B, m) {
      const n = m.v || (B.M.wob ? 3 : 1), w0 = Math.max(2.4, B.size * (m.w || 0.011)), out = { c: [], line: [] };
      for (let v = 0; v < n; v++) {
        const c = cv(B.S, B.S), g = G(c); g.lineJoin = g.lineCap = 'round';
        for (const q of B.list) {
          const P = B.path(q, v), w = weight(q, w0); if (!q.so && q.op > 0.6) { g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.fill(P, 'evenodd'); g.globalCompositeOperation = 'source-over'; if (m.fill) { g.fillStyle = css(m.own ? B.col(q) : m.fillc || m.col, m.fill * (0.4 + 0.9 * (1 - lum(q.col)))); g.fill(P, 'evenodd'); } }
          if (!w) continue; g.strokeStyle = css(m.own ? B.col(q) : q.area > 0.02 || !m.col2 ? m.col : m.col2); g.lineWidth = w; g.stroke(P); if (m.dbl) { g.globalAlpha = 0.45; g.lineWidth = w * 0.6; g.stroke(B.path(q, v + 7)); g.globalAlpha = 1; }
        }
        if (m.dust) { const d = px(c), a = d.data, t = px(tex('grain', B.S, B.S)).data; for (let i = 3; i < a.length; i += 4) if (a[i]) a[i] = a[i] * clamp(0.35 + (t[i - 3] / 255) * m.dust * 1.3); G(c).putImageData(d, 0, 0); }
        if (m.glow) { const o = cv(B.S, B.S), k = G(o), gl = tinted(c, m.glowc || m.col); k.globalCompositeOperation = 'lighter'; k.globalAlpha = 0.75 * m.glow; k.filter = `blur(${B.size * 0.03}px)`; k.drawImage(gl, 0, 0); k.filter = `blur(${B.size * 0.01}px)`; k.drawImage(gl, 0, 0); k.filter = 'none'; k.globalAlpha = 1; k.globalCompositeOperation = 'source-over'; k.drawImage(c, 0, 0); if (m.core !== 0) { k.globalAlpha = 0.85; k.drawImage(blurred(tinted(c, '#ffffff'), 1, 1), B.S * 0.0, 0, B.S, B.S); k.globalAlpha = 0.6; k.globalCompositeOperation = 'multiply'; k.globalCompositeOperation = 'source-over'; } out.c.push(o); } else out.c.push(c);
        out.line.push(c);
      }
      out.w0 = w0; return out;
    },
    /** cut paper: each piece throws a small shadow; an optional white border makes it a sticker */
    paper(B, m) {
      const c = cv(B.S, B.S), g = G(c), sh = B.size * (m.sh ?? 0.012);
      if (m.rim) { g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = css(m.rimc || '#ffffff'); g.lineWidth = m.rim * B.size * 2; for (const q of B.list) if (q.op > 0.6) { const P = B.path(q); g.stroke(P); g.fill(P); } }
      for (const q of B.list) { const P = B.path(q), k = B.col(q), j = (hash(q.area * 997, q.bb[0]) - 0.5) * 0.06; g.save(); g.globalAlpha = q.op; if (q.area > 0.0012 && q.op > 0.6) { g.shadowColor = `rgba(${m.shc || '30,20,10'},${m.sa ?? 0.42})`; g.shadowBlur = sh * 1.5; g.shadowOffsetX = sh * 0.55; g.shadowOffsetY = sh; } fillShape(g, B, q, P, css(j > 0 ? light(k, j) : dark(k, -j))); g.restore(); if (q.area > 0.004 && q.op > 0.6 && !q.so) { g.save(); g.clip(P, 'evenodd'); g.strokeStyle = css(light(k, 0.55), 0.75); g.lineWidth = B.size * 0.008; g.translate(B.size * 0.003, B.size * 0.004); g.stroke(P); g.restore(); } }
      atop(g, () => { g.globalAlpha = m.grain ?? 0.32; g.globalCompositeOperation = 'source-atop'; const t = cv(B.S, B.S), k = G(t); k.drawImage(tex(m.tex || 'paper', B.S * 0.7, B.S * 0.7), 0, 0, B.S, B.S); k.globalCompositeOperation = 'multiply'; k.drawImage(c, 0, 0); k.globalCompositeOperation = 'destination-in'; k.drawImage(c, 0, 0); g.drawImage(t, 0, 0); });
      return { c: [c] };
    },
    /** magazine photo cut-out: grey halftone picture with a rough white edge */
    cutout(B, m) {
      const base = flatBase(B), s = MAT._dots(B, base, { cell: m.cell || 0.011, ang: 0.6, ink: m.ink || '#17171c', paper: m.paper || '#f3efe6', gamma: m.gamma || 0.85, soft: 0.5 }), c = cv(B.S, B.S), g = G(c), rm = (m.rim ?? 0.022) * B.size;
      if (rm) { g.lineJoin = 'round'; g.fillStyle = g.strokeStyle = css(m.rimc || '#fdfbf4'); const all = []; for (const q of B.list) if (q.op > 0.6 && q.area > 0.003) all.push(q); g.lineWidth = rm * 2; for (const q of all) { const P = new Path2D(); q.subs.forEach((b) => { const p = B.pts(b); p.forEach((z, i) => { if (i % 5 && i < p.length - 1) return; const x = z[0] + rm * 0.5 * noise(z[0] * 0.03, z[1] * 0.03, 4), y = z[1] + rm * 0.5 * noise(z[0] * 0.03, z[1] * 0.03, 8); i ? P.lineTo(x, y) : P.moveTo(x, y); }); P.closePath(); }); g.stroke(P); g.fill(P); } }
      g.drawImage(s, 0, 0); if (m.tint) atop(g, () => { g.globalCompositeOperation = 'source-atop'; g.globalAlpha = m.tinta || 0.35; const t = cv(B.S, B.S), k = G(t); k.drawImage(s, 0, 0); k.globalCompositeOperation = 'source-in'; k.fillStyle = css(m.tint); k.fillRect(0, 0, B.S, B.S); g.globalCompositeOperation = 'multiply'; g.drawImage(t, 0, 0); });
      return { c: [c] };
    },
    _dots(B, base, m) {
      const S = B.S, d = px(base).data, o = cv(S, S), g = G(o), st = Math.max(4, m.cell * B.size), ca = Math.cos(m.ang), sa = Math.sin(m.ang), R = S * 0.75;
      if (m.paper) { const t = tinted(base, m.paper); g.drawImage(t, 0, 0); } else g.drawImage(base, 0, 0);
      if (m.soft && m.paper) { const t = small(base, 1), k = G(t); k.globalCompositeOperation = 'saturation'; k.fillStyle = '#808080'; k.fillRect(0, 0, S, S); k.globalCompositeOperation = 'destination-in'; k.drawImage(base, 0, 0); g.globalAlpha = m.soft; g.drawImage(t, 0, 0); g.globalAlpha = 1; }
      g.save(); g.globalCompositeOperation = 'source-atop'; g.fillStyle = css(m.ink); g.beginPath();
      for (let v = -R; v < R; v += st) for (let u = -R; u < R; u += st) { const x = S / 2 + u * ca - v * sa, y = S / 2 + u * sa + v * ca, i = ((y | 0) * S + (x | 0)) * 4; if (x < 0 || y < 0 || x >= S || y >= S || d[i + 3] < 60) continue; const l = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255, r = st * 0.72 * Math.sqrt(clamp(1 - l ** (m.gamma || 1))); if (r > 0.5) { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); } }
      g.fill(); g.restore(); return o;
    },
    /** comic print: colour dots in the shade, thick ink */
    halftone(B, m) {
      const base = flatBase(B), c = cv(B.S, B.S), g = G(c), h = MAT._dots(B, base, { cell: m.cell || 0.02, ang: 0.5, ink: m.dot || '#e4002b', gamma: m.gamma || 0.55 }); g.globalAlpha = 1; g.drawImage(base, 0, 0); g.globalAlpha = m.da ?? 0.35; g.drawImage(h, 0, 0); g.globalAlpha = 1;
      if (m.w !== 0) g.drawImage(edges(B, m.ink || '#0c0c10', B.size * (m.w || 0.016)), 0, 0);
      return { c: [c] };
    },
    /** lines that swell in the dark parts: banknote, woodcut, engraving */
    engrave(B, m) {
      const S = B.S, base = flatBase(B), d = px(base).data, c = cv(S, S), g = G(c), st = Math.max(3.4, B.size * (m.step || 0.011)), ik = css(m.ink || '#16161a');
      if (m.paper) g.drawImage(tinted(base, m.paper), 0, 0); if (m.under) { g.globalAlpha = m.under; g.drawImage(base, 0, 0); g.globalAlpha = 1; }
      g.fillStyle = ik; const L = (x, y) => { const i = ((y | 0) * S + (x | 0)) * 4; return x < 0 || y < 0 || x >= S || y >= S || d[i + 3] < 90 ? -1 : (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255; };
      const pass = (rot, thr, amp) => { const ca = Math.cos(rot), sa = Math.sin(rot), R = S * 0.74; for (let v = -R; v < R; v += st) { let run = []; const fl = () => { if (run.length > 1) { g.beginPath(); run.forEach((p, i) => (i ? g.lineTo(p[0] - sa * p[2], p[1] + ca * p[2]) : g.moveTo(p[0] - sa * p[2], p[1] + ca * p[2]))); for (let i = run.length - 1; i >= 0; i--) g.lineTo(run[i][0] + sa * run[i][2], run[i][1] - ca * run[i][2]); g.fill(); } run = []; }; for (let u = -R; u < R; u += 5) { const w = v + (m.wave ?? 6) * Math.sin(u * 0.012 + v * 0.01) + (m.rough || 0) * noise(u * 0.05, v * 0.3), x = S / 2 + u * ca - w * sa, y = S / 2 + u * sa + w * ca, l = L(x, y); if (l < 0 || l > thr) fl(); else run.push([x, y, Math.max(0.35, st * 0.5 * clamp((thr - l) / thr) * amp + (m.rough ? 0.8 * noise(u * 0.2, v) : 0))]); } fl(); } };
      pass(m.ang ?? 0.42, 0.93, m.amp || 0.95); if (m.cross !== 0) pass((m.ang ?? 0.42) + 1.25, 0.42, 0.8);
      g.drawImage(edges(B, m.ink || '#16161a', B.size * (m.w || 0.008)), 0, 0);
      return { c: [c] };
    },
    /** soft lit solid: clay, plastic, metal, glass, stone, wood, felt */
    relief(B, m) {
      const q = Math.min(1, (m.res || 330) / B.S), { H, w } = heights(B, q, m.round ?? 0.07, m.amp ?? 1), base = flatBase(B), c = cv(B.S, B.S), g = G(c), s = B.seed;
      box3(H, w, m.smooth ?? 2); if (m.bump) for (let y = 0, i = 0; y < w; y++) for (let x = 0; x < w; x++, i++) if (H[i] > 0) H[i] += m.bump * (m.bt === 'print' ? Math.sin((x * 0.9 + y * 0.35 + 6 * noise(x * 0.03, y * 0.03, s)) * 0.9) * 0.35 * smooth(0.1, 0.5, noise(x * 0.02, y * 0.02, s + 3)) + noise(x * 0.09, y * 0.09, s) : m.bt === 'fine' ? noise(x * 0.8, y * 0.8, s) : m.bt === 'hammer' ? Math.abs(noise(x * 0.12, y * 0.12, s)) * 2 : fbm(x * 0.1, y * 0.1, 3, s));
      const Lx = -0.46, Ly = -0.68, Lz = 0.57, hz = Math.hypot(Lx, Ly, Lz + 1), Hx = Lx / hz, Hy = Ly / hz, Hz = (Lz + 1) / hz, wd = wide(H, w, Math.max(2, Math.round(w * 0.018)));
      const mul = cv(w, w), scr = cv(w, w), A = G(mul).createImageData(w, w), E = G(scr).createImageData(w, w), met = m.metal ? METAL[m.metal] || METAL.gold : null, amb = m.amb ?? 0.5, dif = m.dif ?? 0.62, sp = m.spec ?? 0.35, gl = m.gloss ?? 24, ao = m.ao ?? 0.55, ns = m.ns ?? 1.15, rc = C(m.rimc || '#ffffff'), rim = m.rim || 0, sc = C(m.shade || '#1a1030');
      for (let y = 0, i = 0; y < w; y++) for (let x = 0; x < w; x++, i++) {
        const j = i * 4, dx = (H[x < w - 1 ? i + 1 : i] - H[x ? i - 1 : i]) * 0.5 * ns, dy = (H[y < w - 1 ? i + w : i] - H[y ? i - w : i]) * 0.5 * ns, n = 1 / Math.sqrt(dx * dx + dy * dy + 1), nx = -dx * n, ny = -dy * n, nz = n, dl = Math.max(0, nx * Lx + ny * Ly + nz * Lz), sh = Math.max(0, nx * Hx + ny * Hy + nz * Hz) ** gl, oc = clamp((wd[i] - H[i]) * ao * 0.35, 0, 0.6);
        if (met) { const p = clamp(0.5 - ny * 0.52 + nx * 0.16 + 0.05 * noise(x * 0.02, y * 0.02, s)), k = ramp(met, p); A.data[j] = k[0] * (1 - oc); A.data[j + 1] = k[1] * (1 - oc); A.data[j + 2] = k[2] * (1 - oc); A.data[j + 3] = 255; }
        else { const v = clamp(amb + dif * dl - oc), lo = 1 - v; A.data[j] = 255 * v + sc[0] * lo * 0.55; A.data[j + 1] = 255 * v + sc[1] * lo * 0.55; A.data[j + 2] = 255 * v + sc[2] * lo * 0.55; A.data[j + 3] = 255; }
        const hi = clamp(amb + dif * dl - 1, 0, 0.35) + sp * sh, rm = rim * (1 - nz) ** 2 * (nx * -Lx > 0 ? 1 : 0.35); E.data[j] = 255 * hi + rc[0] * rm; E.data[j + 1] = 255 * hi + rc[1] * rm; E.data[j + 2] = 255 * hi + rc[2] * rm; E.data[j + 3] = 255;
      }
      G(mul).putImageData(A, 0, 0); G(scr).putImageData(E, 0, 0); g.imageSmoothingQuality = 'high';
      if (m.glass) {
        g.globalAlpha = m.glass; g.drawImage(base, 0, 0); g.globalAlpha = 1; atop(g, () => { g.globalCompositeOperation = 'source-atop'; });
        const e = cv(B.S, B.S), k = G(e); k.drawImage(mul, 0, 0, B.S, B.S); k.globalCompositeOperation = 'multiply'; k.drawImage(base, 0, 0); k.globalCompositeOperation = 'destination-in'; k.drawImage(base, 0, 0); g.globalAlpha = 0.55; g.drawImage(e, 0, 0); g.globalAlpha = 1;
        k.globalCompositeOperation = 'source-over'; k.clearRect(0, 0, B.S, B.S); k.drawImage(scr, 0, 0, B.S, B.S); k.globalCompositeOperation = 'destination-in'; k.drawImage(base, 0, 0); g.globalCompositeOperation = 'lighter'; g.drawImage(e, 0, 0); g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 0.55; g.drawImage(edges(B, 0, B.size * 0.008, 0, (z) => light(B.col(z), 0.65)), 0, 0); g.globalAlpha = 1; return { c: [c] };
      }
      if (met) { const e = cv(B.S, B.S), k = G(e); k.drawImage(mul, 0, 0, B.S, B.S); if (m.keep) { k.globalCompositeOperation = 'color'; k.globalAlpha = m.keep; k.drawImage(base, 0, 0); k.globalAlpha = 1; } k.globalCompositeOperation = 'multiply'; k.globalAlpha = 0.35; const gr = tinted(base, '#ffffff'); G(gr).globalCompositeOperation = 'luminosity'; G(gr).drawImage(base, 0, 0); k.drawImage(gr, 0, 0); k.globalAlpha = 1; k.globalCompositeOperation = 'destination-in'; k.drawImage(base, 0, 0); g.drawImage(e, 0, 0); g.globalAlpha = 0.42; g.drawImage(edges(B, '#0a0602', B.size * 0.006), 0, 0); g.globalAlpha = 1; }
      else { g.drawImage(base, 0, 0); atop(g, () => { if (m.tex) { const t = cv(B.S, B.S), k = G(t); k.drawImage(tex(m.tex, B.S * 0.6, B.S * 0.6, m.ts || 1), 0, 0, B.S, B.S); k.globalCompositeOperation = 'destination-in'; k.drawImage(base, 0, 0); g.globalCompositeOperation = 'multiply'; g.globalAlpha = m.ta || 0.6; g.drawImage(t, 0, 0); g.globalAlpha = 1; } const t = cv(B.S, B.S), k = G(t); k.drawImage(mul, 0, 0, B.S, B.S); k.globalCompositeOperation = 'destination-in'; k.drawImage(base, 0, 0); g.globalCompositeOperation = 'multiply'; g.drawImage(t, 0, 0); }); }
      const e = cv(B.S, B.S), k = G(e); k.drawImage(scr, 0, 0, B.S, B.S); k.globalCompositeOperation = 'destination-in'; k.drawImage(base, 0, 0); g.globalCompositeOperation = m.op || 'screen'; g.drawImage(e, 0, 0); g.globalCompositeOperation = 'source-over';
      if (m.stitch) { g.setLineDash([B.size * 0.018, B.size * 0.014]); g.lineWidth = B.size * 0.006; g.lineCap = 'round'; for (const z of B.list) if (z.area > 0.012 && !z.so) { g.save(); const P = B.path(z); g.clip(P, 'evenodd'); g.strokeStyle = css(light(B.col(z), 0.55), 0.95); const b = B.box(z), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, f = 1 - (0.05 * B.size) / Math.max(b[2] - b[0], b[3] - b[1]); g.translate(cx, cy); g.scale(f, f); g.translate(-cx, -cy); g.stroke(P); g.restore(); } g.setLineDash([]); }
      return { c: [c] };
    },
    /** small squares: pixel art, LED wall, bricks, cross-stitch, voxels */
    pixel(B, m) {
      const n = m.n || 44, base = flatBase(B), s = small(base, n / B.S), w = s.width, d = px(s).data, c = cv(B.S, B.S), g = G(c), u = B.S / w, on = (x, y) => x >= 0 && y >= 0 && x < w && y < w && d[(y * w + x) * 4 + 3] > 110, st = m.lv || 6, qz = (v) => Math.round(v / 255 * st) / st * 255;
      const col = (x, y) => { const i = (y * w + x) * 4; return [qz(d[i]), qz(d[i + 1]), qz(d[i + 2])]; };
      if (m.ol) { g.fillStyle = css(m.ol); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) if (!on(x, y) && (on(x + 1, y) || on(x - 1, y) || on(x, y + 1) || on(x, y - 1))) g.fillRect(Math.floor(x * u), Math.floor(y * u), Math.ceil(u) + 0.5, Math.ceil(u) + 0.5); }
      for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
        if (!on(x, y)) continue; const k = col(x, y), X = x * u, Y = y * u;
        if (m.sub === 'led') { g.fillStyle = css(k, 0.25); g.fillRect(X, Y, u, u); g.fillStyle = css(light(k, 0.12)); g.beginPath(); g.arc(X + u / 2, Y + u / 2, u * 0.38, 0, TAU); g.fill(); }
        else if (m.sub === 'brick') { g.fillStyle = css(k); g.fillRect(X, Y, u + 0.5, u + 0.5); g.fillStyle = css(dark(k, 0.28)); g.fillRect(X, Y + u * 0.9, u, u * 0.1); g.fillRect(X + u * 0.92, Y, u * 0.08, u); g.fillStyle = css(dark(k, 0.2)); g.beginPath(); g.arc(X + u * 0.5, Y + u * 0.54, u * 0.3, 0, TAU); g.fill(); g.fillStyle = css(light(k, 0.22)); g.beginPath(); g.arc(X + u * 0.47, Y + u * 0.46, u * 0.29, 0, TAU); g.fill(); }
        else if (m.sub === 'cross') { g.strokeStyle = css(k); g.lineWidth = u * 0.34; g.lineCap = 'round'; g.beginPath(); g.moveTo(X + u * 0.2, Y + u * 0.8); g.lineTo(X + u * 0.8, Y + u * 0.2); g.stroke(); g.strokeStyle = css(light(k, 0.18)); g.beginPath(); g.moveTo(X + u * 0.2, Y + u * 0.2); g.lineTo(X + u * 0.8, Y + u * 0.8); g.stroke(); }
        else if (m.sub === 'knit') { g.strokeStyle = css(light(k, 0.06)); g.lineWidth = u * 0.42; g.lineCap = 'round'; g.beginPath(); g.moveTo(X + u * 0.14, Y + u * 0.12); g.lineTo(X + u * 0.5, Y + u * 0.86); g.stroke(); g.strokeStyle = css(dark(k, 0.12)); g.beginPath(); g.moveTo(X + u * 0.86, Y + u * 0.12); g.lineTo(X + u * 0.5, Y + u * 0.86); g.stroke(); }
        else if (m.sub === 'voxel') { const h = u * 0.55; g.fillStyle = css(dark(k, 0.32)); g.beginPath(); g.moveTo(X + u, Y); g.lineTo(X + u + h * 0.5, Y - h * 0.4); g.lineTo(X + u + h * 0.5, Y + u - h * 0.4); g.lineTo(X + u, Y + u); g.fill(); g.fillStyle = css(light(k, 0.28)); g.beginPath(); g.moveTo(X, Y); g.lineTo(X + h * 0.5, Y - h * 0.4); g.lineTo(X + u + h * 0.5, Y - h * 0.4); g.lineTo(X + u, Y); g.fill(); g.fillStyle = css(k); g.fillRect(X, Y, u, u); }
        else { g.fillStyle = css(k); g.fillRect(Math.floor(X), Math.floor(Y), Math.ceil(u) + 0.5, Math.ceil(u) + 0.5); }
      }
      return { c: [c] };
    },
    /** cells: mosaic stones, stained glass, folded facets */
    cells(B, m) {
      const S = Math.min(560, B.S), q = S / B.S, base = small(flatBase(B), q), d = px(base).data, st = Math.max(7, (m.cell || 0.034) * B.size * q), nx = Math.ceil(S / st) + 2, P = new Float32Array(nx * nx * 2), K = new Float32Array(nx * nx * 4), r = rand(B.seed + 2), o = cv(S, S), im = G(o).createImageData(S, S), D = im.data, gw = (m.gap ?? 0.14) * st, gc = C(m.grout || '#3b332b'), jit = m.jit ?? 0.8;
      for (let y = 0; y < nx; y++) for (let x = 0; x < nx; x++) { const i = y * nx + x; P[i * 2] = (x - 0.5 + (r() - 0.5) * jit) * st; P[i * 2 + 1] = (y - 0.5 + (r() - 0.5) * jit) * st; }
      const near = (x, y) => { const cx = Math.floor(x / st + 0.5), cy = Math.floor(y / st + 0.5); let a = 1e9, b = 1e9, ai = 0; for (let j = -1; j <= 2; j++) for (let i = -1; i <= 2; i++) { const X = cx + i, Y = cy + j; if (X < 0 || Y < 0 || X >= nx || Y >= nx) continue; const k = Y * nx + X, e = m.sq ? Math.max(Math.abs(P[k * 2] - x), Math.abs(P[k * 2 + 1] - y)) : Math.hypot(P[k * 2] - x, P[k * 2 + 1] - y); if (e < a) { b = a; a = e; ai = k; } else if (e < b) b = e; } return [ai, b - a]; };
      const idx = new Int32Array(S * S), ed = new Float32Array(S * S); for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) { const [k, e] = near(x, y); idx[i] = k; ed[i] = e; if (d[i * 4 + 3] > 90) { K[k * 4] += d[i * 4]; K[k * 4 + 1] += d[i * 4 + 1]; K[k * 4 + 2] += d[i * 4 + 2]; K[k * 4 + 3]++; } }
      for (let i = 0; i < idx.length; i++) { const k = idx[i], n = K[k * 4 + 3], j = i * 4; if (n < st * st * 0.22) continue; if (ed[i] < gw && !(m.keepEdge)) { D[j] = gc[0]; D[j + 1] = gc[1]; D[j + 2] = gc[2]; D[j + 3] = 255; continue; } const s = 1 + (hash(k, 3) - 0.5) * (m.vary ?? 0.24) + (m.facet ? (hash(k, 9) - 0.45) * m.facet : 0) + (m.bev ? (ed[i] < gw + st * 0.16 ? -0.16 : 0.03) : 0); D[j] = clamp((K[k * 4] / n) * s, 0, 255); D[j + 1] = clamp((K[k * 4 + 1] / n) * s, 0, 255); D[j + 2] = clamp((K[k * 4 + 2] / n) * s, 0, 255); D[j + 3] = 255; }
      G(o).putImageData(im, 0, 0); const c = cv(B.S, B.S), g = G(c); g.imageSmoothingQuality = 'high'; g.drawImage(o, 0, 0, B.S, B.S);
      if (m.det) { g.save(); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = m.det; g.drawImage(flatBase(B), 0, 0); g.restore(); } if (m.clip !== 0 && !m.sq) { g.globalCompositeOperation = 'destination-in'; g.drawImage(flatBase(B), 0, 0); g.globalCompositeOperation = 'source-over'; }
      if (m.lead) g.drawImage(edges(B, m.grout || '#15120f', B.size * m.lead), 0, 0);
      if (m.lit) { const e = cv(B.S, B.S), k = G(e); k.fillStyle = rad(k, B.S * 0.4, B.S * 0.35, 0, B.S * 0.7, 'rgba(255,250,220,.5)', 'rgba(255,250,220,0)'); k.fillRect(0, 0, B.S, B.S); k.globalCompositeOperation = 'destination-in'; k.drawImage(c, 0, 0); g.globalCompositeOperation = 'soft-light'; g.drawImage(e, 0, 0); g.globalCompositeOperation = 'source-over'; }
      return { c: [c] };
    },
    /** brush, crayon, pastel, thread: thousands of short strokes that follow the form */
    strokes(B, m) {
      const S = B.S, base = flatBase(B), d = px(small(base, 0.5)).data, w = Math.ceil(S * 0.5), n = m.v || 2, out = { c: [] };
      const at = (x, y) => { x = clamp(x * 0.5 | 0, 0, w - 1); y = clamp(y * 0.5 | 0, 0, w - 1); return (y * w + x) * 4; }, L = (x, y) => { const i = at(x, y); return d[i + 3] < 40 ? 1.35 : (0.3 * d[i] + 0.6 * d[i + 1] + 0.1 * d[i + 2]) / 255; };
      for (let v = 0; v < n; v++) {
        const c = cv(S, S), g = G(c), r = rand(B.seed * 7 + v * 3.3), st = Math.max(3, B.size * (m.gap || 0.012)), len = B.size * (m.len || 0.05), wd = B.size * (m.wid || 0.014); if (m.under !== 0) { g.globalAlpha = m.under ?? 0.9; g.drawImage(base, 0, 0); g.globalAlpha = 1; } g.lineCap = m.cap || 'round'; const J = m.cj ?? 0.12, list = [];
        for (let y = 0; y < S; y += st) for (let x = 0; x < S; x += st) list.push([x + (r() - 0.5) * st * 2, y + (r() - 0.5) * st * 2, r()]); list.sort((a, b) => a[2] - b[2]);
        for (const [x, y] of list) { const i = at(x, y); if (d[i + 3] < 120) continue; const e = 7, gx = L(x + e, y) - L(x - e, y), gy = L(x, y + e) - L(x, y - e), mg = Math.hypot(gx, gy), fa = (m.ang ?? null) !== null ? m.ang + 0.25 * noise(x * 0.01, y * 0.01, 3) : mg > 0.05 ? Math.atan2(gy, gx) + Math.PI / 2 : 1.7 * noise(x * (m.sw || 0.006), y * (m.sw || 0.006), 6) * Math.PI, l = len * (0.6 + r() * 0.8) * (mg > 0.25 ? 0.6 : 1), q = (r() - 0.5) * 2 * J, hu = (r() - 0.5) * (m.hj || 0); let k = [d[i], d[i + 1], d[i + 2]]; if (hu) { const h = hsl(k); k = unhsl(h[0] + hu * 60, clamp(h[1] * 1.15 + 0.05), h[2]); } k = q > 0 ? light(k, q) : dark(k, -q); g.strokeStyle = css(k, m.a ?? 0.92); g.lineWidth = wd * (0.55 + r() * 0.9); const cx = Math.cos(fa) * l * 0.5, cy = Math.sin(fa) * l * 0.5; g.beginPath(); if (m.dot) { g.fillStyle = g.strokeStyle; g.arc(x, y, wd * (0.6 + r() * 0.5), 0, TAU); g.fill(); } else { g.moveTo(x - cx, y - cy); g.quadraticCurveTo(x + cy * 0.25, y - cx * 0.25, x + cx, y + cy); g.stroke(); } }
        if (m.imp) { const h = px(c), a = h.data, W = c.width, o = new Uint8ClampedArray(a); for (let y = 2; y < W - 2; y++) for (let x = 2; x < W - 2; x++) { const i = (y * W + x) * 4; if (!a[i + 3]) continue; const e = (o[i - 8] + o[i - 7] - o[i + 8] - o[i + 9] + o[i - W * 8 + 1] - o[i + W * 8 + 1]) * m.imp; a[i] = clamp(a[i] - e, 0, 255); a[i + 1] = clamp(a[i + 1] - e, 0, 255); a[i + 2] = clamp(a[i + 2] - e, 0, 255); } g.putImageData(h, 0, 0); }
        if (m.ink) { g.globalAlpha = m.ia ?? 0.85; g.drawImage(edges(B, m.ink, B.size * (m.w || 0.01), v), 0, 0); g.globalAlpha = 1; }
        if (m.tex) atop(g, () => { const t = cv(S, S), k = G(t); k.drawImage(tex(m.tex, S * 0.6, S * 0.6), 0, 0, S, S); k.globalCompositeOperation = 'destination-in'; k.drawImage(c, 0, 0); g.globalCompositeOperation = 'multiply'; g.globalAlpha = m.ta || 0.5; g.drawImage(t, 0, 0); });
        out.c.push(c);
      }
      return out;
    },
    /** watercolour: thin uneven washes, darker rims, paper showing through */
    wash(B, m) {
      const S = B.S, c = cv(S, S), g = G(c), wt = m.mono ? (q) => mix(m.mono, m.pp || '#f4efe2', clamp(lum(q.col) * 1.05 - 0.02)) : B.col;
      for (const q of B.list) { if (q.area < 0.0006) { g.globalAlpha = q.op; fillShape(g, B, q, B.path(q), css(wt(q))); continue; } const k = wt(q), o = cv(S, S), h = G(o); for (let v = 0; v < 3; v++) { h.globalAlpha = 0.36; const P = new Path2D(); q.subs.forEach((b) => { B.pts(b).forEach((p, i) => { const z = B.size * 0.012, x = p[0] + z * noise(p[0] * 0.018, p[1] * 0.018, v * 4 + B.seed), y = p[1] + z * noise(p[0] * 0.018, p[1] * 0.018, v * 4 + 2 + B.seed); i ? P.lineTo(x, y) : P.moveTo(x, y); }); P.closePath(); }); fillShape(h, B, q, P, css(k)); } h.globalAlpha = 0.5; h.lineJoin = 'round'; h.strokeStyle = css(dark(k, 0.3)); h.lineWidth = B.size * 0.006; h.stroke(B.path(q)); g.globalAlpha = q.op; g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 0.82; g.fill(B.path(q), 'evenodd'); g.globalCompositeOperation = 'source-over'; g.globalAlpha = q.op; g.drawImage(o, 0, 0); }
      g.globalAlpha = 1; const f = px(c), a = f.data; for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i += 4) if (a[i + 3]) { const v = 0.5 + 0.5 * fbm(x * 0.012, y * 0.012, 3, B.seed), e = m.gran ?? 0.35; a[i + 3] = a[i + 3] * clamp(0.62 + 0.55 * v); a[i] = lerp(a[i], a[i] * (0.8 + 0.4 * v), e); a[i + 1] = lerp(a[i + 1], a[i + 1] * (0.8 + 0.4 * v), e); a[i + 2] = lerp(a[i + 2], a[i + 2] * (0.8 + 0.4 * v), e); } g.putImageData(f, 0, 0);
      if (m.ink) { g.globalAlpha = m.ia ?? 0.8; g.drawImage(edges(B, m.ink, B.size * (m.w || 0.006), 1), 0, 0); g.globalAlpha = 1; }
      return { c: [c] };
    },
    /** dark figure with a lit edge */
    shade(B, m) {
      const base = flatBase(B), c = cv(B.S, B.S), g = G(c), k = m.col || '#0b0d13'; g.drawImage(tinted(base, k), 0, 0); if (m.det !== 0) atop(g, () => { g.globalAlpha = m.det ?? 0.16; g.globalCompositeOperation = m.dop || 'source-atop'; g.drawImage(base, 0, 0); });
      if (m.rim) { const s = cv(B.S, B.S), h = G(s), e = B.size * (m.rw || 0.012); h.drawImage(tinted(base, m.rim), 0, 0); h.globalCompositeOperation = 'destination-out'; h.drawImage(base, m.rx ?? e, e); g.globalCompositeOperation = 'source-over'; g.drawImage(s, 0, 0); g.globalAlpha = 0.6; g.globalCompositeOperation = 'lighter'; g.drawImage(blurred(s, e * 1.6, 0.5), 0, 0, B.S, B.S); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
      if (m.cuts) g.drawImage(edges(B, m.cuts, B.size * 0.007), 0, 0);
      return { c: [c] };
    },
    /** light picture made of scan lines */
    holo(B, m) {
      const base = flatBase(B, 0, (q) => mix(m.lo || '#06263a', m.col || '#59e6ff', clamp(lum(q.col) * 0.85 + 0.1))), c = cv(B.S, B.S), g = G(c); g.globalAlpha = 0.62; g.drawImage(base, 0, 0); g.globalAlpha = 1; atop(g, () => { g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,.45)'; for (let y = 0; y < B.S; y += 7) g.fillRect(0, y, B.S, 2.4); });
      const l = MAT.line(B, { col: m.col || '#59e6ff', w: 0.007, glow: 0.8, core: 0 }).c[0]; g.globalCompositeOperation = 'lighter'; g.drawImage(l, 0, 0); g.globalCompositeOperation = 'source-over'; return { c: [c] };
    },
    /** screen print: two or three inks slightly out of register */
    riso(B, m) {
      const S = B.S, base = flatBase(B), d = px(base).data, c = cv(S, S), g = G(c), I = m.inks || ['#ff4f5e', '#1f4fd8'], st = Math.max(4, B.size * (m.cell || 0.012)); g.drawImage(tinted(base, m.paper || '#f6efe0'), 0, 0);
      I.forEach((ink, n) => { const o = cv(S, S), h = G(o), an = 0.3 + n * 0.75, ca = Math.cos(an), sa = Math.sin(an), R = S * 0.74; h.fillStyle = css(ink); h.beginPath(); for (let v = -R; v < R; v += st) for (let u = -R; u < R; u += st) { const x = S / 2 + u * ca - v * sa, y = S / 2 + u * sa + v * ca; if (x < 0 || y < 0 || x >= S || y >= S) continue; const i = ((y | 0) * S + (x | 0)) * 4; if (d[i + 3] < 80) continue; const a = hsl([d[i], d[i + 1], d[i + 2]]), l = lum([d[i], d[i + 1], d[i + 2]]), z = n === 0 ? clamp(1.05 - l * (a[0] < 70 || a[0] > 290 ? 0.75 : 1.15)) : clamp(1.02 - l * (a[0] > 150 && a[0] < 280 ? 0.8 : 1.35)), r = st * 0.74 * Math.sqrt(z); if (r > 0.6) { h.moveTo(x + r, y); h.arc(x, y, r, 0, TAU); } } h.fill(); g.globalCompositeOperation = 'multiply'; g.drawImage(o, n * B.size * 0.007, -n * B.size * 0.005); }); g.globalCompositeOperation = 'source-over';
      if (m.w) g.drawImage(edges(B, I[I.length - 1], B.size * m.w), 0, 0); return { c: [c] };
    },
  };
  SE.edges = edges; SE.MAT = MAT; SE.METAL = METAL; SE.metalAt = (n, p) => ramp(METAL[n] || METAL.gold, clamp(p));

  /** builds one drawing in a style's material. size = picture box in px. */
  SE.bake = (id, size, mat, o) => {
    const B = make(id, size, mat, o); if (!B) return null; const r = (MAT[mat.k] || MAT.flat)(B, mat);
    if (mat.outer) r.c = r.c.map((c) => { const k = cv(B.S, B.S), g = G(k); g.lineJoin = 'round'; g.strokeStyle = css(mat.outerc || '#ffffff'); g.lineWidth = mat.outer * 2 * B.size; for (const q of B.list) if (q.op > 0.6) g.stroke(B.path(q)); g.drawImage(c, 0, 0); return k; });
    return Object.assign(r, { id, S: B.S, size, pad: B.pad, bb: B.bb, B });
  };
  /** the pen's way along the outlines that can be seen, big shapes first */
  SE.route = (sp) => {
    if (sp.route) return sp.route; const B = sp.B, pic = (sp.line || sp.c)[0], S = B.S, d = px(pic).data, w0 = sp.w0 || B.size * 0.012, route = [], see = (x, y) => { x |= 0; y |= 0; return x > 0 && y > 0 && x < S && y < S && d[(y * S + x) * 4 + 3] > 60; };
    const ink = sp.line ? (x, y) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= S || y >= S) return false; const i = (y * S + x) * 4; return d[i + 3] > 90 && lum([d[i], d[i + 1], d[i + 2]]) < 0.42; } : see, lit = sp.line && !B.list.some((q) => q.subs.some((b) => B.pts(b).some((p, i) => i % 9 === 0 && ink(p[0], p[1])))) ? see : ink;
    for (const q of [...B.list].filter((x) => weight(x, 1)).sort((a, b) => b.area - a.area)) for (const b of q.subs) { let cur = [], miss = 0; for (const p of B.pts(b.concat([b[0]]))) { if (lit(p[0], p[1])) { cur.push(p); miss = 0; } else if (++miss > 3 && cur.length) { if (cur.length > 5) route.push({ p: cur, w: weight(q, w0) }); cur = []; } } if (cur.length > 5) route.push({ p: cur, w: weight(q, w0) }); }
    return (sp.route = route.length ? route : [{ p: [[S * 0.3, S / 2], [S * 0.7, S / 2]], w: w0 }]);
  };
  SE.shadowOf = (sp, r = 0.035) => sp.shadow || (sp.shadow = blurred(tinted(sp.c[0], '#000000', 0.5), sp.size * r * 0.5, 0.5));
  SE.sideOf = (sp, k = 0.5) => sp.side || (sp.side = (() => { const c = cv(sp.S, sp.S), g = G(c); g.drawImage(sp.c[0], 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = `rgba(8,8,22,${k})`; g.fillRect(0, 0, sp.S, sp.S); return c; })());
})();
