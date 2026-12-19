/* Runs AI-written scene code. This file is inlined into sandbox.html at build time
   (see scripts/build-sandbox.js) and started as a blob Worker, so a scene that loops
   forever can be terminated without freezing the app. No DOM, no network (CSP). */
const scenes = new Map();

function makeKit(W, H, dur) {
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, p) => a + (b - a) * p;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a || 1e-9)); return t * t * (3 - 2 * t); };
  const ease = {
    inOut: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
    in: (p) => p * p * p,
    out: (p) => 1 - Math.pow(1 - p, 3),
    outBack: (p) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); },
    outElastic: (p) => (p === 0 || p === 1 ? p : Math.pow(2, -10 * p) * Math.sin((p * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
  };
  const rng = (seed = 1) => {
    let a = (seed * 2654435761) >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  // value noise with smooth interpolation
  const P = new Uint8Array(512);
  { const r = rng(1337); const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
  const G = new Float32Array(256); { const r = rng(7); for (let i = 0; i < 256; i++) G[i] = r() * 2 - 1; }
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const h = (i, j) => G[P[(P[(xi + i) & 255] + yi + j) & 255]];
    const u = fade(xf), v = fade(yf);
    return lerp(lerp(h(0, 0), h(1, 0), u), lerp(h(0, 1), h(1, 1), u), v);
  };
  const fbm = (x, y, oct = 4) => { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { s += a * noise(x * f, y * f); n += a; a *= 0.5; f *= 2; } return s / n; };
  const hex = (h) => { h = String(h || '#000').replace('#', ''); if (h.length === 3) h = h.split('').map((c) => c + c).join(''); const n = parseInt(h.slice(0, 6), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const mix = (a, b, p) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * clamp(p))).join(',')})`; };
  const rgba = (h, al) => { const [r, g, b] = hex(h); return `rgba(${r},${g},${b},${al})`; };
  const layer = (w, h) => { const canvas = new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); return { canvas, ctx: canvas.getContext('2d') }; };
  const glow = (ctx, x, y, r, h, a = 0.6) => { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgba(h, a)); g.addColorStop(1, rgba(h, 0)); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore(); };
  const vignette = (ctx, amount = 0.5) => { ctx.save(); const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${amount})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore(); };
  let grainTile = null;
  const grain = (ctx, t, amount = 0.08) => {
    if (!grainTile) { grainTile = layer(256, 256); const img = grainTile.ctx.createImageData(256, 256); const r = rng(99); for (let i = 0; i < img.data.length; i += 4) { const v = r() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; } grainTile.ctx.putImageData(img, 0, 0); }
    const f = Math.floor(t * 24), r = rng(f + 3), ox = -Math.floor(r() * 256), oy = -Math.floor(r() * 256);
    ctx.save(); ctx.globalAlpha = amount; ctx.globalCompositeOperation = 'overlay';
    for (let x = ox; x < W; x += 256) for (let y = oy; y < H; y += 256) ctx.drawImage(grainTile.canvas, x, y);
    ctx.restore();
  };
  const blob = (ctx, x, y, r, seed = 1, wobble = 0.2, t = 0) => {
    const n = 48; ctx.beginPath();
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; const rr = r * (1 + wobble * noise(Math.cos(a) * 1.3 + seed * 9.1 + t * 0.4, Math.sin(a) * 1.3 + seed * 3.7)); const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.closePath();
  };
  return { W, H, dur, portrait: H > W, state: {}, rng, noise, fbm, clamp, lerp, smooth, ease, mix, rgba, layer, glow, vignette, grain, blob };
}

function compile(code) {
  // Shadow globals the scene must not use.
  const f = new Function('Math', 'Date', 'performance', 'fetch', 'XMLHttpRequest', 'importScripts', 'WebSocket', 'setTimeout', 'setInterval',
    `"use strict";\n${code}\n;return { setup: typeof setup === 'function' ? setup : null, draw: typeof draw === 'function' ? draw : null };`);
  const SafeMath = Object.create(Math);
  SafeMath.random = () => { throw new Error('Math.random is not allowed: use k.rng(seed)'); };
  const no = () => { throw new Error('not available in the sandbox'); };
  return f(SafeMath, undefined, undefined, no, undefined, no, undefined, no, no);
}

function render(sc, t) {
  const ctx = sc.canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, sc.W, sc.H);
  ctx.save();
  sc.draw(ctx, Math.max(0, Math.min(sc.dur, t)), sc.k);
  ctx.restore();
}

self.onmessage = (e) => {
  const m = e.data;
  try {
    if (m.type === 'load') {
      const t0 = Date.now();
      const fns = compile(m.code);
      if (!fns.draw) throw new Error('the code does not define draw(ctx, t, k)');
      const k = makeKit(m.W, m.H, m.dur);
      const canvas = new OffscreenCanvas(m.W, m.H);
      const sc = { ...fns, k, canvas, W: m.W, H: m.H, dur: m.dur };
      if (fns.setup) fns.setup(k);
      const setupMs = Date.now() - t0;
      let worst = 0;
      for (const p of [0, 0.25, 0.5, 0.75, 1]) {
        const s = Date.now();
        render(sc, p * m.dur);
        worst = Math.max(worst, Date.now() - s);
      }
      // a scene that draws nothing is a failure too
      const px = canvas.getContext('2d').getImageData(0, 0, m.W, m.H).data;
      let lit = 0;
      for (let i = 0; i < px.length; i += 4 * 997) if (px[i] + px[i + 1] + px[i + 2] > 24) lit++;
      if (lit === 0) throw new Error('the scene rendered an empty black frame');
      scenes.set(m.id, sc);
      self.postMessage({ type: 'loaded', id: m.id, setupMs, frameMs: worst });
    } else if (m.type === 'frame') {
      const sc = scenes.get(m.id);
      if (!sc) throw new Error('scene not loaded');
      render(sc, m.t);
      const bitmap = sc.canvas.transferToImageBitmap();
      self.postMessage({ type: 'frame', id: m.id, req: m.req, bitmap }, [bitmap]);
    } else if (m.type === 'unload') {
      scenes.delete(m.id);
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: m.id, req: m.req, phase: m.type, message: String((err && err.stack) || err).slice(0, 800) });
  }
};
