/* Splitora drawing engine — the host the editor talks to: load(id, spec) then frameAt(id, t), like the code sandbox. */
(() => {
  'use strict';
  const SE = window.SE, { clamp, lerp, ease, hash, noise, C, css, cv, G, lin, TAU } = SE; SE.STYLES = SE.STYLES || {};
  const wait = () => new Promise((r) => setTimeout(r, 0));
  class Engine {
    constructor(o = {}) { this.specs = new Map(); this.live = new Map(); this.max = o.max || 3; this.pool = []; }
    has(id) { return this.specs.has(id); }
    /** spec: {plan, style, W, H, dur, words, captions, seed} */
    async load(id, spec) { this.specs.set(id, spec); this.live.delete(id); const t0 = performance.now(); await this.scene(id); const a = performance.now(); await this.frameAt(id, spec.dur * 0.6); return { setupMs: Math.round(a - t0), frameMs: Math.round(performance.now() - a) }; }
    /** notes a scene; it is built the first time a frame is asked for */
    put(id, spec) { this.specs.set(id, spec); this.live.delete(id); }
    async scene(id) {
      const h = this.live.get(id); if (h) { this.live.delete(id); this.live.set(id, h); return h; } const s = this.specs.get(id); if (!s) throw new Error('scene not loaded');
      const st = SE.style(s.style); if (!st) throw new Error('unknown style ' + s.style); const p = (async () => { const sc = new SE.Scene(s.plan || {}, st, s.W, s.H, Math.max(0.6, s.dur), s.words, { captions: s.captions, seed: s.seed, cast: s.cast }); sc.yield = wait; await sc.build(); return sc; })(); this.live.set(id, p); p.catch(() => { if (this.live.get(id) === p) this.live.delete(id); }); while (this.live.size > this.max) this.live.delete(this.live.keys().next().value); return p;
    }
    prepare(id) { if (this.specs.has(id)) this.scene(id).catch(() => {}); }
    /** a canvas holding the frame; give it back with done(canvas) */
    async frameAt(id, t) { const s = this.specs.get(id), sc = await this.scene(id), c = this.pool.pop() || cv(s.W, s.H); if (c.width !== s.W || c.height !== s.H) { c.width = s.W; c.height = s.H; } sc.draw(G(c), clamp(t, 0, s.dur)); return c; }
    done(c) { if (c && this.pool.length < 4) this.pool.push(c); }
    unload(id) { this.specs.delete(id); this.live.delete(id); }
  }
  SE.Engine = Engine;

  // ---------- from one scene to the next (a = old frame, b = new frame, p 0..1) ----------
  const TR = {
    cut: (g, W, H, a, b) => g.drawImage(b, 0, 0),
    fade: (g, W, H, a, b, p) => { g.drawImage(a, 0, 0); g.globalAlpha = ease.soft(p); g.drawImage(b, 0, 0); g.globalAlpha = 1; },
    pan: (g, W, H, a, b, p, st, i) => { const e = ease.io(p), d = i % 2 ? [0, 1] : [1, 0]; g.drawImage(a, d[0] * W * e, -d[1] * H * e); g.drawImage(b, -d[0] * W * (1 - e), d[1] * H * (1 - e)); },
    push: (g, W, H, a, b, p, st, i) => { const e = ease.expo(p), d = [[1, 0], [0, -1], [1, 0], [0, 1]][i % 4]; g.drawImage(a, d[0] * W * e, d[1] * H * e); g.drawImage(b, -d[0] * W * (1 - e), -d[1] * H * (1 - e)); },
    slide: (g, W, H, a, b, p, st, i) => { const e = ease.expo(p); g.drawImage(a, W * 0.25 * e, 0); g.fillStyle = `rgba(0,0,0,${0.35 * e})`; g.fillRect(0, 0, W, H); g.save(); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 60; g.drawImage(b, -W * (1 - e), 0); g.restore(); },
    wipe: (g, W, H, a, b, p, st, i) => { const A = st.pal.acc, n = 3, d = i % 2; g.drawImage(p < 0.55 ? a : b, 0, 0); for (let k = 0; k < n; k++) { const q = clamp(p * 1.5 - k * 0.12), x0 = W * (1 - ease.io(clamp(q * 2))), x1 = W * (1 - ease.io(clamp(q * 2 - 1))); g.fillStyle = css(A[k % A.length]); if (d) g.fillRect(0, (x0 / W) * H, W, ((x1 - x0) / W) * H); else g.fillRect(x0 - 60 * k * 0, 0, x1 - x0, H); } },
    iris: (g, W, H, a, b, p, st) => { g.drawImage(a, 0, 0); const r = Math.hypot(W, H) * 0.62 * ease.io(p); g.save(); g.beginPath(); g.arc(W / 2, H * 0.45, r, 0, TAU); g.clip(); g.drawImage(b, 0, 0); g.restore(); g.strokeStyle = css(st.pal.acc[0]); g.lineWidth = 26 * (1 - p); if (p < 1) { g.beginPath(); g.arc(W / 2, H * 0.45, r, 0, TAU); g.stroke(); } },
    zoom: (g, W, H, a, b, p) => { const e = ease.io(p), z = 1 + 1.6 * e, y = 0.5 + 0.5 * e; g.save(); g.translate(W / 2, H / 2); g.scale(y, y); g.drawImage(b, -W / 2, -H / 2); g.restore(); g.save(); g.globalAlpha = 1 - ease.soft(p * 1.35); g.translate(W / 2, H / 2); g.scale(z, z); g.drawImage(a, -W / 2, -H / 2); g.restore(); if (p < 0.02) g.drawImage(a, 0, 0); },
    tear: (g, W, H, a, b, p, st, i) => { g.drawImage(b, 0, 0); const e = ease.in(p) * 0.4 + ease.soft(p) * 0.75, ed = [], y0 = H * 0.5; for (let x = -20; x <= W + 20; x += 26) ed.push([x, y0 + 60 * noise(x * 0.006, i, 2) + 16 * noise(x * 0.05, i, 5)]); for (const s of [-1, 1]) { g.save(); g.translate(0, s * H * 0.62 * e); g.rotate(s * 0.05 * e); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 40; g.beginPath(); ed.forEach(([x, y], k) => (k ? g.lineTo(x, y + s * -9) : g.moveTo(x, y + s * -9))); g.lineTo(W + 60, s < 0 ? -60 : H + 60); g.lineTo(-60, s < 0 ? -60 : H + 60); g.closePath(); g.fillStyle = '#f7f2e6'; g.fill(); g.shadowColor = 'transparent'; g.beginPath(); ed.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.lineTo(W + 60, s < 0 ? -60 : H + 60); g.lineTo(-60, s < 0 ? -60 : H + 60); g.closePath(); g.clip(); g.drawImage(a, 0, 0); g.restore(); } },
    flash: (g, W, H, a, b, p, st) => { g.drawImage(p < 0.32 ? a : b, 0, 0); const k = p < 0.32 ? p / 0.32 : 1 - (p - 0.32) / 0.68; g.fillStyle = css(st.flashc || '#ffffff', clamp(k) ** 1.4); g.fillRect(0, 0, W, H); },
    glitch: (g, W, H, a, b, p) => { const f = Math.floor(p * 12), n = 16; g.drawImage(p < 0.5 ? a : b, 0, 0); for (let i = 0; i < n; i++) { const q = hash(f, i), y = (i / n) * H, h = H / n + 1, d = (hash(f, i + 40) - 0.5) * W * 0.28 * Math.sin(p * Math.PI); g.drawImage(q > p ? a : b, 0, y, W, h, d, y, W, h); } g.save(); g.globalCompositeOperation = 'screen'; g.globalAlpha = 0.5 * Math.sin(p * Math.PI); g.fillStyle = f % 2 ? '#ff2050' : '#20e0ff'; g.fillRect(0, hash(f, 7) * H, W, H * 0.07); g.restore(); },
    blinds: (g, W, H, a, b, p) => { g.drawImage(a, 0, 0); const n = 9, w = W / n; for (let i = 0; i < n; i++) { const e = ease.io(clamp(p * 1.7 - (n - i) * 0.07)), cw = w * e; if (cw > 0) g.drawImage(b, i * w + w - cw, 0, cw, H, i * w + w - cw, 0, cw, H); } },
    ink: (g, W, H, a, b, p, st) => { g.drawImage(a, 0, 0); g.save(); g.beginPath(); const R = Math.hypot(W, H) * 0.62 * ease.soft(p) * 1.15; for (const [x, y, s] of [[0.5, 0.45, 1], [0.12, 0.2, 0.6], [0.88, 0.75, 0.66], [0.85, 0.15, 0.5], [0.15, 0.85, 0.55]]) { const r = R * s; g.moveTo(W * x + r, H * y); for (let i = 0; i <= 40; i++) { const q = (i / 40) * TAU, z = r * (1 + 0.2 * noise(Math.cos(q) * 1.8 + x * 9, Math.sin(q) * 1.8, 4)); g.lineTo(W * x + z * Math.cos(q), H * y + z * Math.sin(q)); } } g.clip(); g.drawImage(b, 0, 0); g.restore(); if (p > 0.96) g.drawImage(b, 0, 0); },
    drop: (g, W, H, a, b, p) => { g.drawImage(a, 0, 0); const e = ease.bounce(p); g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 50; g.drawImage(b, 0, -H * (1 - e)); g.restore(); },
    page: (g, W, H, a, b, p) => { g.drawImage(b, 0, 0); const e = ease.io(p), w = W * (1 - e); if (w > 1) { g.save(); g.transform(1, 0.06 * e, 0, 1, 0, 0); g.drawImage(a, 0, 0, W, H, W - w, -W * 0.06 * e, w, H); g.fillStyle = lin(g, W - w, 0, W, 0, `rgba(0,0,0,${0.45 * e})`, 'rgba(0,0,0,0)', `rgba(0,0,0,${0.2 * e})`); g.fillRect(W - w, -80, w, H + 160); g.restore(); } g.fillStyle = lin(g, W - w - 90, 0, W - w, 0, 'rgba(0,0,0,0)', `rgba(0,0,0,${0.35 * (1 - e)})`); g.fillRect(W - w - 90, 0, 90, H); },
  };
  SE.TRANS = Object.keys(TR);
  /** seconds a change of scene takes in this style */
  SE.transTime = (id) => { const st = SE.style(id); return st ? st.tt || (st.trans === 'cut' ? 0.01 : st.trans === 'pan' ? 0.55 : 0.45) : 0.4; };
  SE.transition = (g, W, H, a, b, p, id, i) => { const st = SE.style(id) || { pal: { acc: ['#ffffff'] } }; g.save(); (TR[st.trans] || TR.fade)(g, W, H, a, b, clamp(p), st, i); g.restore(); };
})();
