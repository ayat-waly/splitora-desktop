/* Splitora drawing engine 1/8 — maths, colour, canvas helpers, textures.
   The engine draws; the AI model only writes a short plan (words, drawing names, a layout). */
(() => {
  'use strict';
  const SE = (window.SE = window.SE || {}); SE.DATA = window.SE_DATA || {}; // the data files load before this one
  const TAU = Math.PI * 2;
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, p) => a + (b - a) * p;
  const inv = (a, b, v) => clamp((v - a) / (b - a || 1e-9));
  const smooth = (a, b, v) => { const p = inv(a, b, v); return p * p * (3 - 2 * p); };
  const ease = {
    lin: (p) => clamp(p),
    io: (p) => { p = clamp(p); return p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2; },
    soft: (p) => { p = clamp(p); return p * p * (3 - 2 * p); },
    in: (p) => clamp(p) ** 3,
    out: (p) => 1 - (1 - clamp(p)) ** 3,
    expo: (p) => { p = clamp(p); return p >= 1 ? 1 : 1 - 2 ** (-10 * p); },
    back: (p, s = 1.7) => { p = clamp(p) - 1; return 1 + (s + 1) * p * p * p + s * p * p; },
    spring: (p, f = 13, d = 6) => { p = Math.max(0, p); return p <= 0 ? 0 : 1 - Math.exp(-d * p) * Math.cos(f * p); },
    bounce: (p) => { p = clamp(p); const n = 7.5625, d = 2.75; if (p < 1 / d) return n * p * p; if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75; if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375; return n * (p -= 2.625 / d) * p + 0.984375; },
  };
  const hash = (x, y = 0, s = 0) => { const h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return h - Math.floor(h); };
  const rand = (seed = 1) => { let a = (Math.floor(seed * 1e4) ^ 0x9e3779b9) >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const PT = new Uint8Array(256), GV = new Float32Array(256);
  { const r = rand(13.37), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 256; i++) { PT[i] = p[i]; GV[i] = r() * 2 - 1; } }
  const noise = (x, y = 0, s = 0) => {
    x += s * 17.31; y += s * 9.73;
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), A = PT[xi & 255], B = PT[(xi + 1) & 255];
    const a = GV[PT[(A + yi) & 255]], b = GV[PT[(B + yi) & 255]], c = GV[PT[(A + yi + 1) & 255]], d = GV[PT[(B + yi + 1) & 255]];
    return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
  };
  const fbm = (x, y, o = 4, s = 0) => { let v = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { v += a * noise(x, y, s + i * 3.1); n += a; a *= 0.5; x *= 2.03; y *= 2.03; } return v / n; };

  // ---------- colour ----------
  const cc = new Map();
  const C = (c) => {
    if (Array.isArray(c)) return c;
    let v = cc.get(c); if (v) return v;
    const s = String(c || '#000');
    if (s[0] === '#') { const h = s.length === 4 ? s.slice(1).replace(/./g, '$&$&') : s.slice(1, 7); const n = parseInt(h, 16) || 0; v = [n >> 16 & 255, n >> 8 & 255, n & 255]; }
    else { const m = s.match(/[\d.]+/g); v = m ? m.slice(0, 3).map(Number) : [128, 128, 128]; }
    if (cc.size > 4000) cc.clear(); cc.set(c, v); return v;
  };
  const css = (c, a = 1) => { c = C(c); return a >= 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a < 0 ? 0 : a})`; };
  const mix = (a, b, p) => { a = C(a); b = C(b); p = clamp(p); return [lerp(a[0], b[0], p), lerp(a[1], b[1], p), lerp(a[2], b[2], p)]; };
  const lum = (c) => { c = C(c); return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255; };
  const hsl = (c) => { const [r, g, b] = C(c).map((v) => v / 255), M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, d = M - m; if (!d) return [0, 0, l]; const s = d / (1 - Math.abs(2 * l - 1)); const h = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, clamp(s), l]; };
  const unhsl = (h, s, l) => { h = ((h % 360) + 360) % 360; s = clamp(s); l = clamp(l); const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = (n) => (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))) * 255; return [f(0), f(8), f(4)]; };
  const adj = (c, { h = 0, s = 1, l = 0 } = {}) => { const [H, Z, L] = hsl(c); return unhsl(H + h, Z * s, L + l); };
  const light = (c, p) => mix(c, '#ffffff', p), dark = (c, p) => mix(c, '#000000', p);
  const inkOn = (c, d = '#14161f', l = '#ffffff') => (lum(c) > 0.42 ? d : l);

  // ---------- canvas ----------
  const cv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
  const G = (c, read) => c.getContext('2d', read ? { willReadFrequently: true } : undefined);
  const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); };
  const poly = (g, p, close) => { g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); if (close) g.closePath(); };
  const lin = (g, x0, y0, x1, y1, ...s) => { const k = g.createLinearGradient(x0, y0, x1, y1); s.forEach((q, i) => (Array.isArray(q) && q.length === 2 ? k.addColorStop(q[0], q[1]) : k.addColorStop(i / (s.length - 1), q))); return k; };
  const rad = (g, x, y, r0, r1, ...s) => { const k = g.createRadialGradient(x, y, r0, x, y, r1); s.forEach((q, i) => (Array.isArray(q) && q.length === 2 ? k.addColorStop(q[0], q[1]) : k.addColorStop(i / (s.length - 1), q))); return k; };
  const glow = (g, x, y, r, c, a = 0.6, op = 'lighter') => { g.save(); g.globalCompositeOperation = op; g.fillStyle = rad(g, x, y, 0, r, css(c, a), css(c, a * 0.35), css(c, 0)); g.fillRect(x - r, y - r, r * 2, r * 2); g.restore(); };
  /** soft copy of a picture, worked out small so wide blurs stay cheap */
  const blurred = (src, r, q = 0.25) => { const w = src.width * q, h = src.height * q, a = cv(w, h), b = cv(w, h), g = G(a); g.drawImage(src, 0, 0, a.width, a.height); const k = G(b); k.filter = `blur(${Math.max(0.3, r * q)}px)`; k.drawImage(a, 0, 0); return b; };
  const tinted = (src, col, q = 1) => { const c = cv(src.width * q, src.height * q), g = G(c); g.drawImage(src, 0, 0, c.width, c.height); g.globalCompositeOperation = 'source-in'; g.fillStyle = css(col); g.fillRect(0, 0, c.width, c.height); return c; };
  const curve = (a, b, c, d, n = 44) => Array.from({ length: n + 1 }, (_, i) => { const s = i / n, r = 1 - s; return [r ** 3 * a[0] + 3 * r * r * s * b[0] + 3 * r * s * s * c[0] + s ** 3 * d[0], r ** 3 * a[1] + 3 * r * r * s * b[1] + 3 * r * s * s * c[1] + s ** 3 * d[1]]; });
  const plen = (p) => { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return L; };
  const upto = (p, L) => { const o = [p[0]]; let a = 0; for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (a + d >= L) { const k = d ? (L - a) / d : 0; o.push([lerp(p[i - 1][0], p[i][0], k), lerp(p[i - 1][1], p[i][1], k)]); return o; } a += d; o.push(p[i]); } return o; };
  /** hand-drawn wobble for a list of points */
  const wob = (p, a = 3, f = 0.012, s = 0) => p.map(([x, y]) => [x + a * noise(x * f, y * f, s), y + a * noise(x * f, y * f, s + 5)]);
  const dense = (p, step = 14, close) => { const q = close ? [...p, p[0]] : p, o = []; for (let i = 1; i < q.length; i++) { const d = Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]), n = Math.max(1, Math.round(d / step)); for (let k = 0; k < n; k++) o.push([lerp(q[i - 1][0], q[i][0], k / n), lerp(q[i - 1][1], q[i][1], k / n)]); } o.push(q[q.length - 1]); return o; };
  const rrPts = (x, y, w, h, r) => { const p = [], arc = (cx, cy, a) => { for (let i = 0; i <= 8; i++) { const q = a + (i / 8) * Math.PI / 2; p.push([cx + r * Math.cos(q), cy + r * Math.sin(q)]); } }; arc(x + w - r, y + r, -Math.PI / 2); arc(x + w - r, y + h - r, 0); arc(x + r, y + h - r, Math.PI / 2); arc(x + r, y + r, Math.PI); return dense(p, 14, true); };

  // ---------- textures: grey pictures laid over colour with multiply / overlay / soft-light ----------
  const tc = new Map();
  const T = {
    grain: (x, y, r) => r(),
    paper: (x, y, r) => 0.72 + 0.16 * fbm(x * 0.02, y * 0.02, 4) + 0.1 * noise(x * 0.5, y * 0.5) + 0.08 * noise(x * 0.06, y * 1.1, 2) + (r() < 0.004 ? -0.25 : 0),
    parchment: (x, y, r) => 0.66 + 0.3 * fbm(x * 0.008, y * 0.008, 5, 4) + 0.08 * noise(x * 0.4, y * 0.4) - 0.12 * smooth(0.25, 0.5, fbm(x * 0.02, y * 0.02, 3, 9)) + (r() < 0.006 ? -0.2 : 0),
    crumple: (x, y) => { const h = (a, b) => Math.abs(noise(a * 0.012, b * 0.012, 3)) + 0.5 * Math.abs(noise(a * 0.03, b * 0.03, 7)); return 0.72 + (h(x, y) - h(x + 5, y + 5)) * 1.5 + 0.04 * noise(x * 0.6, y * 0.6); },
    weave: (x, y) => { const a = Math.sin(x * 1.05), b = Math.sin(y * 1.05); return 0.7 + 0.13 * ((Math.floor(x / 3) + Math.floor(y / 3)) % 2 ? a : b) + 0.1 * noise(x * 0.02, y * 0.6) + 0.06 * fbm(x * 0.01, y * 0.01, 3); },
    wood: (x, y) => { const w = fbm(x * 0.004, y * 0.03, 3, 2); return 0.62 + 0.2 * Math.sin((y * 0.05 + w * 9)) * 0.6 + 0.16 * noise(x * 0.012, y * 0.55) + 0.1 * w; },
    brushed: (x, y) => 0.7 + 0.2 * noise(x * 0.006, y * 1.3) + 0.08 * noise(x * 0.03, y * 2.1, 4),
    concrete: (x, y, r) => 0.68 + 0.22 * fbm(x * 0.012, y * 0.012, 5) + 0.09 * noise(x * 0.7, y * 0.7) - (noise(x * 0.09, y * 0.09, 6) > 0.62 ? 0.16 : 0) + (r() - 0.5) * 0.05,
    chalk: (x, y, r) => 0.42 + 0.3 * fbm((x + y * 0.6) * 0.004, (y - x * 0.2) * 0.016, 4) + 0.12 * noise(x * 0.8, y * 0.8) * (r() > 0.5 ? 1 : 0),
    marble: (x, y) => { const v = Math.abs(Math.sin(x * 0.008 + y * 0.012 + 3.2 * fbm(x * 0.006, y * 0.006, 5))); return 0.55 + 0.45 * v ** 0.35; },
    felt: (x, y, r) => 0.7 + 0.18 * noise(x * 0.25 + 3 * noise(y * 0.1), y * 0.25) + 0.14 * (r() - 0.5) + 0.08 * fbm(x * 0.02, y * 0.02, 3),
    crackle: (x, y) => { const a = Math.abs(noise(x * 0.03, y * 0.03, 1)), b = Math.abs(noise(x * 0.05, y * 0.05, 8)); return 0.8 - (a < 0.02 ? 0.35 : 0) - (b < 0.014 ? 0.22 : 0) + 0.08 * fbm(x * 0.03, y * 0.03, 3); },
    cloud: (x, y) => 0.5 + 0.5 * fbm(x * 0.006, y * 0.009, 5, 2),
  };
  const tex = (kind, w = 540, h = 540, scale = 1) => {
    w = Math.ceil(w); h = Math.ceil(h); const key = `${kind}|${w}|${h}|${scale}`; let c = tc.get(key); if (c) return c;
    c = cv(w, h); const g = G(c), im = g.createImageData(w, h), d = im.data, f = T[kind], r = rand(5);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const v = clamp(f(x / scale, y / scale, r)) * 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
    g.putImageData(im, 0, 0); if (tc.size > 24) tc.delete(tc.keys().next().value); tc.set(key, c); return c;
  };
  /** lays a texture over a w×h area */
  const lay = (g, kind, x, y, w, h, alpha = 0.5, op = 'multiply', scale = 1, q = 0.5) => { g.save(); g.globalAlpha = alpha; g.globalCompositeOperation = op; g.drawImage(tex(kind, w * q, h * q, scale), x, y, w, h); g.restore(); };
  /** moving film grain, cheap: one tile thrown at a new offset each frame */
  const grain = (g, W, H, t, a = 0.07, op = 'overlay') => { const c = tex('grain', 360, 360), f = Math.floor(t * 18), ox = -hash(f, 1) * 360, oy = -hash(f, 2) * 360; g.save(); g.globalAlpha = a; g.globalCompositeOperation = op; for (let x = ox; x < W; x += 720) for (let y = oy; y < H; y += 720) g.drawImage(c, x, y, 720, 720); g.restore(); };
  const vignette = (g, W, H, a = 0.4, c = '#000000', r = 0.42) => { g.fillStyle = rad(g, W / 2, H * 0.46, Math.min(W, H) * r, Math.hypot(W, H) * 0.58, css(c, 0), css(c, a)); g.fillRect(0, 0, W, H); };

  Object.assign(SE, { TAU, clamp, lerp, inv, smooth, ease, hash, rand, noise, fbm, C, css, mix, lum, hsl, unhsl, adj, light, dark, inkOn, cv, G, rr, poly, lin, rad, glow, blurred, tinted, curve, plen, upto, wob, dense, rrPts, tex, lay, grain, vignette });
})();
