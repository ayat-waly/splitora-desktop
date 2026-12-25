/* Splitora drawing engine 3/8 — Arabic type and the pen.
   Words are drawn whole (letters stay joined) and move one by one; the pen can also write them stroke by stroke. */
(() => {
  'use strict';
  const SE = window.SE, { TAU, clamp, lerp, inv, ease, hash, noise, C, css, mix, light, dark, lum, cv, G, lin, rr, blurred, tinted, tex, plen, upto } = SE;
  const A = '../fonts/', E = 'engine/fonts/', two = (f, w) => [`${E}${f}-arabic-${w}.woff2`, `${E}${f}-latin-${w}.woff2`];
  // id: [files, weight range or weight, line height, optical size]
  const FONTS = {
    cairo: [[A + 'Cairo-Variable.ttf'], '200 1000', 1.36, 1], changa: [[A + 'Changa-Variable.ttf'], '200 800', 1.3, 1], messiri: [[A + 'ElMessiri-Variable.ttf'], '400 700', 1.3, 1.05], lalezar: [[A + 'Lalezar-Regular.ttf'], '400', 1.26, 1.12], rakkas: [[A + 'Rakkas-Regular.ttf'], '400', 1.2, 1.12], kufi: [[A + 'ReemKufi-Variable.ttf'], '400 700', 1.32, 1.04], amiri: [[A + 'Amiri-Bold.ttf'], '700', 1.36, 1.16], ruqaa: [[A + 'ArefRuqaa-Bold.ttf'], '700', 1.34, 1.14], tajawal: [[A + 'Tajawal-ExtraBold.ttf'], '800', 1.24, 1.06], almarai: [[A + 'Almarai-ExtraBold.ttf'], '800', 1.3, 1], plex: [[A + 'IBMPlexSansArabic-SemiBold.ttf'], '600', 1.34, 1],
    hand: [two('playpen-sans-arabic', 600), '600', 1.34, 1], handb: [two('playpen-sans-arabic', 800), '800', 1.34, 1], marhey: [two('marhey', 700), '700', 1.34, 0.98], lemonada: [two('lemonada', 700), '700', 1.34, 0.9], baloo: [two('baloo-bhaijaan-2', 800), '800', 1.24, 1.08], handjet: [two('handjet', 700), '700', 1.16, 1.3], blaka: [two('blaka', 400), '400', 1.2, 1.2], jomhuria: [two('jomhuria', 400), '400', 0.96, 1.6], rubik: [two('rubik', 900), '900', 1.24, 0.94], readex: [two('readex-pro', 700), '700', 1.32, 0.98], alexandria: [two('alexandria', 800), '800', 1.32, 0.92], kufam: [two('kufam', 800), '800', 1.34, 0.92], notokufi: [two('noto-kufi-arabic', 900), '900', 1.44, 0.86], mirza: [two('mirza', 700), '700', 1.16, 1.2], markazi: [two('markazi-text', 700), '700', 1.1, 1.26], gulzar: [two('gulzar', 400), '400', 1.7, 0.92], katibeh: [two('katibeh', 400), '400', 1.08, 1.34], zain: [two('zain', 900), '900', 1.16, 1.14], beiruti: [two('beiruti', 900), '900', 1.14, 1.2], reemfun: [two('reem-kufi-fun', 700), '700', 1.3, 1.02], qahiri: [two('qahiri', 400), '400', 1.2, 1.3], vibes: [two('vibes', 400), '400', 1.36, 1.1], ruwudu: [two('ruwudu', 700), '700', 1.44, 0.98],
  };
  const WT = { cairo: 900, changa: 800, messiri: 700, kufi: 700 }, loading = new Map();
  const uni = { arabic: 'U+0600-06FF,U+0750-077F,U+0870-08FF,U+200C-200F,U+FB50-FDFF,U+FE70-FEFF,U+064B-065F' };
  SE.fontBase = '';
  SE.loadFont = (id) => { if (!FONTS[id]) id = 'cairo'; if (!loading.has(id)) loading.set(id, Promise.all(FONTS[id][0].map((f) => { const ff = new FontFace('se-' + id, `url("${SE.fontBase}${f}")`, { weight: FONTS[id][1], unicodeRange: /-arabic-\d/.test(f) ? uni.arabic : 'U+0-10FFFF' }); document.fonts.add(ff); return ff.load().catch(() => null); }))); return loading.get(id); };
  const face = (id, size) => { const f = FONTS[id] ? id : 'cairo'; return `${WT[f] || String(FONTS[f][1]).split(' ')[0]} ${size}px "se-${f}", "se-cairo", Cairo, sans-serif`; };
  SE.face = face; SE.FONTS = FONTS;
  const mg = G(cv(8, 8)); const measure = (s, id, size) => { mg.font = face(id, size); mg.direction = 'rtl'; return mg.measureText(s).width; }; SE.measure = measure;
  const RTL = (s) => /[\u0590-\u08ff]/.test(s);

  // ---------- one word as a picture ----------
  function paintFill(g, f, w, h, size, m, base) { if (!Array.isArray(f) && typeof f === 'string' && f.startsWith('metal:')) { const n = f.slice(6), k = g.createLinearGradient(0, base - size * 0.85, 0, base + size * 0.25); for (let i = 0; i <= 10; i++) k.addColorStop(i / 10, css(SE.metalAt(n, i / 10))); return k; } if (Array.isArray(f) && typeof f[0] === 'string') return lin(g, 0, base - size * 0.8, 0, base + size * 0.2, ...f.map((c) => css(c))); return css(f); }
  function wordPic(s, id, size, T, key) {
    const K = key ? { ...T, ...(T.key || {}) } : T, z = size * (K.scale || 1), w = measure(s, id, z), ex = K.ext ? K.ext[0] * z : 0, m = Math.ceil(z * 0.42 + ex + (K.glow ? z * 0.35 : 0)), H = Math.ceil(z * 1.9 + m), base = Math.ceil(m * 0.6 + z * 1.12), c = cv(w + 2 * m, H), g = G(c);
    const st = () => { g.font = face(id, z); g.direction = 'rtl'; g.textAlign = 'left'; g.lineJoin = 'round'; g.lineCap = 'round'; }; st();
    const T1 = (x, y, how) => g[how](s, m + x, base + y);
    if (K.sh) { g.save(); g.shadowColor = css(K.sh[3] || '#000', K.sh[4] ?? 0.45); g.shadowBlur = K.sh[2] * z; g.shadowOffsetX = K.sh[0] * z; g.shadowOffsetY = K.sh[1] * z; g.fillStyle = css(K.stroke ? K.stroke[1] : '#000'); if (K.stroke) { g.lineWidth = K.stroke[0] * z * 2; g.strokeStyle = g.fillStyle; T1(0, 0, 'strokeText'); } T1(0, 0, 'fillText'); g.restore(); }
    if (K.ext) { const n = Math.max(2, Math.ceil(ex / 1.6)), dx = K.ext[2] ?? 0.5, dy = K.ext[3] ?? 1; for (let i = n; i > 0; i--) { const q = (i / n) * ex; g.fillStyle = g.strokeStyle = css(mix(K.ext[1], '#000000', (i / n) * 0.28)); if (K.stroke) { g.lineWidth = K.stroke[0] * z * 2; T1(q * dx, q * dy, 'strokeText'); } T1(q * dx, q * dy, 'fillText'); } }
    if (K.stroke2) { g.strokeStyle = css(K.stroke2[1]); g.lineWidth = (K.stroke2[0] + (K.stroke ? K.stroke[0] : 0)) * z * 2; T1(0, 0, 'strokeText'); }
    if (K.stroke) { g.strokeStyle = css(K.stroke[1]); g.lineWidth = K.stroke[0] * z * 2; T1(0, 0, 'strokeText'); }
    if (K.hollow) { g.strokeStyle = css(K.fill); g.lineWidth = K.hollow * z; T1(0, 0, 'strokeText'); g.globalCompositeOperation = 'destination-out'; T1(0, 0, 'fillText'); g.globalCompositeOperation = 'source-over'; g.lineWidth = K.hollow * z * 0.6; T1(0, 0, 'strokeText'); }
    else { g.fillStyle = paintFill(g, K.fill || '#ffffff', w, H, z, m, base); T1(0, 0, 'fillText'); }
    if (K.edge) { g.save(); g.globalCompositeOperation = 'source-atop'; g.strokeStyle = css(K.edge); g.lineWidth = z * 0.018; T1(-z * 0.006, -z * 0.008, 'strokeText'); g.restore(); }
    if (K.tex) { const t = cv(c.width, c.height), k = G(t); k.drawImage(tex(K.tex, c.width * 0.8, c.height * 0.8), 0, 0, c.width, c.height); g.save(); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = K.ta ?? 0.4; g.globalCompositeOperation = 'source-atop'; const f = cv(c.width, c.height), q = G(f); q.drawImage(c, 0, 0); q.globalCompositeOperation = 'multiply'; q.drawImage(t, 0, 0); q.globalCompositeOperation = 'destination-in'; q.drawImage(c, 0, 0); g.drawImage(f, 0, 0); g.restore(); }
    if (K.dust) { const d = g.getImageData(0, 0, c.width, c.height), a = d.data; for (let i = 3, n = 0; i < a.length; i += 4, n++) if (a[i]) a[i] *= clamp(1 - K.dust * (0.3 + 0.9 * hash(n % c.width, (n / c.width) | 0))); g.putImageData(d, 0, 0); }
    let pic = c; if (K.glow) { pic = cv(c.width, c.height); const k = G(pic), b = tinted(c, K.glow[0], 0.5); k.globalCompositeOperation = 'lighter'; k.globalAlpha = K.glow[1] ?? 0.9; k.drawImage(blurred(b, z * 0.09, 1), 0, 0, c.width, c.height); k.drawImage(blurred(b, z * 0.03, 1), 0, 0, c.width, c.height); k.globalAlpha = 1; k.globalCompositeOperation = 'source-over'; k.drawImage(c, 0, 0); }
    return { s, pic, w, m, base, size: z, id, col: Array.isArray(K.fill) ? K.fill[0] : K.fill };
  }

  /** breaks a line into balanced rows and finds the biggest size that fits */
  function rows(ws, id, size, maxW, n) {
    const W = ws.map((w) => measure(w, id, 100)), sp = measure('ن ن', id, 100) - 2 * measure('ن', id, 100) || 26, tot = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += W[i] + (i > a ? sp : 0); return s; };
    let best = null; const go = (i, left, acc, mx) => { if (best && mx >= best.mx) return; if (left === 1) { const m = Math.max(mx, tot(i, ws.length)); if (!best || m < best.mx) best = { cut: [...acc, ws.length], mx: m }; return; } for (let j = i + 1; j <= ws.length - left + 1; j++) go(j, left - 1, [...acc, j], Math.max(mx, tot(i, j))); }; go(0, Math.min(n, ws.length), [], 0);
    return { cut: best.cut, sp, size: Math.min(size, (maxW / best.mx) * 100) };
  }
  /** a headline: {str, key} -> words with places. x is the right edge, the centre or the left edge (align r c l) */
  SE.block = (str, o) => {
    const T = o.T, id = T.font || 'cairo'; if (T.mark === 'hl' || T.box) o = { ...o, w: o.w * 0.94 }; const ws = String(str || '').split(/\s+/).filter(Boolean); if (!ws.length) return null;
    const opt = FONTS[id] ? FONTS[id][3] : 1, lhk = (T.lh || (FONTS[id] ? FONTS[id][2] : 1.3)) * (T.box ? 1.12 : 1), max = o.size * opt; let r = null;
    for (let n = 1; n <= (o.lines || 3); n++) { const q = rows(ws, id, max, o.w, n); q.n = q.cut.length; q.h = q.n * q.size * lhk; if (o.h && q.h > o.h) { q.size *= o.h / q.h; q.h = o.h; } if (!r || q.size > r.size * 1.06) r = q; if (r.size >= max * 0.985) break; }
    const size = r.size, keyset = new Set(); const nk = SE.nrm(o.key || ''); if (nk) { const kw = nk.split(' '); ws.forEach((w, i) => { if (kw.includes(SE.nrm(w)) && keyset.size < 3) keyset.add(i); }); }
    const lines = []; let a = 0; r.cut.forEach((b, li) => { const L = { words: [], w: 0, y: o.y + li * size * lhk + size * 0.98 }; for (let i = a; i < b; i++) { const p = wordPic(ws[i], id, size, T, keyset.has(i)); p.key = keyset.has(i); p.i = i; L.words.push(p); L.w += p.w + (i > a ? r.sp * size / 100 : 0); } a = b; lines.push(L); });
    const H = lines.length * size * lhk, out = { words: [], lines, size, w: Math.max(...lines.map((l) => l.w)), h: H, y: o.y, T, id, n: ws.length };
    for (const L of lines) { const rtl = L.words.some((p) => RTL(p.s)) || o.rtl !== false; let x = o.align === 'c' ? o.x + L.w / 2 : o.align === 'l' ? o.x + L.w : o.x; L.x1 = x; L.x0 = x - L.w; if (!rtl) x = L.x0; for (const p of L.words) { if (rtl) { p.x = x - p.w; x -= p.w + r.sp * size / 100; } else { p.x = x; x += p.w + r.sp * size / 100; } p.y = L.y; p.L = L; out.words.push(p); } }
    out.x0 = Math.min(...lines.map((l) => l.x0)); out.x1 = Math.max(...lines.map((l) => l.x1)); return out;
  };
  SE.nrm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u064b-\u065f\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

  // ---------- how a word comes in ----------
  const REV = {
    pop: (g, p, k, d) => { const s = ease.spring(k * 1.3, 11, 6); g.translate(p.cx, p.cy); g.scale(s, s); g.translate(-p.cx, -p.cy); d(); },
    up: (g, p, k, d) => { g.beginPath(); g.rect(p.x - p.m, p.y - p.size * 1.15, p.w + 2 * p.m, p.size * 1.62); g.clip(); g.translate(0, (1 - ease.expo(k)) * p.size * 1.5); d(); },
    rise: (g, p, k, d) => { const e = ease.out(k); g.globalAlpha *= e; g.translate(0, (1 - e) * p.size * 0.45); d(); },
    drop: (g, p, k, d) => { const e = ease.bounce(k); g.globalAlpha *= clamp(k * 5); g.translate(0, -(1 - e) * p.size * 1.8); d(); },
    wipe: (g, p, k, d) => { const e = ease.soft(k), W = p.w + 2 * p.m; g.beginPath(); g.rect(p.x - p.m + W * (1 - e), p.y - p.size * 1.5, W * e, p.size * 2.4); g.clip(); d(); },
    type: (g, p, k, d) => { const n = Math.max(2, p.s.length), e = Math.ceil(clamp(k) * n) / n, W = p.w + 2 * p.m; g.beginPath(); g.rect(p.x - p.m + W * (1 - e), p.y - p.size * 1.5, W * e, p.size * 2.4); g.clip(); d(); },
    fade: (g, p, k, d) => { g.globalAlpha *= ease.soft(k); d(); },
    stamp: (g, p, k, d) => { const s = lerp(2.1, 1, ease.in(clamp(k * 2.2))), j = k > 0.45 && k < 0.8 ? 5 * (0.8 - k) : 0; g.globalAlpha *= clamp(k * 4); g.translate(p.cx + j * Math.sin(k * 90), p.cy); g.scale(s, s); g.translate(-p.cx, -p.cy); d(); },
    zoom: (g, p, k, d) => { const e = ease.expo(k), s = lerp(0.72, 1, e); g.globalAlpha *= e; g.translate(p.cx, p.cy); g.scale(s, s); g.translate(-p.cx, -p.cy); d(); },
    flip: (g, p, k, d) => { const e = ease.back(k); g.translate(0, p.y - p.size * 0.35); g.scale(1, Math.max(0.01, e)); g.translate(0, -(p.y - p.size * 0.35)); d(); },
    slide: (g, p, k, d) => { const e = ease.expo(k); g.globalAlpha *= clamp(k * 3); g.translate((1 - e) * p.size * 2.2, 0); d(); },
    glitch: (g, p, k, d) => { if (k < 0.75) { const f = Math.floor(k * 14); g.globalAlpha *= hash(f, 3) > 0.25 ? 1 : 0.3; g.translate((hash(f, 1) - 0.5) * p.size * 0.35 * (1 - k), (hash(f, 2) - 0.5) * p.size * 0.1); } d(); },
    none: (g, p, k, d) => d(),
  };
  /** draws a headline at time t. at(i) = when word i is spoken */
  SE.drawBlock = (g, B, t, at, o = {}) => {
    if (!B) return; const T = B.T, R = REV[T.in || 'pop'] || REV.pop, D = T.dur || 0.42;
    if (T.box) B.lines.forEach((L, li) => { const t0 = at(L.words[0].i), k = ease.expo(inv(t0 - 0.05, t0 + 0.3, t)); if (k <= 0) return; const b = T.box, px = B.size * (b.px ?? 0.28), top = L.y - B.size * (b.up ?? 0.98), h = B.size * (b.h ?? 1.36), w = L.w + 2 * px, col = b.alt && li % 2 ? b.alt : b.c; g.save(); g.globalAlpha *= b.a ?? 1; g.translate(L.x1 + px, top + h / 2); g.rotate(((b.rot || 0) * (li % 2 ? -1 : 1) * Math.PI) / 180); if (b.skew) g.transform(1, 0, b.skew, 1, 0, 0); g.scale(k, 1); if (b.sh) { g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 18; g.shadowOffsetY = 8; } g.fillStyle = Array.isArray(col) ? lin(g, 0, -h / 2, 0, h / 2, ...col) : css(col); if (b.torn) { g.beginPath(); const n = 26; for (let i = 0; i <= n; i++) g.lineTo(-w * (i / n), -h / 2 + 5 * noise(i * 0.9, li, 2)); for (let i = n; i >= 0; i--) g.lineTo(-w * (i / n), h / 2 + 5 * noise(i * 0.9, li, 7)); g.fill(); } else { rr(g, -w, -h / 2, w, h, (b.r ?? 0) * B.size); g.fill(); } if (b.line) { g.shadowColor = 'transparent'; g.strokeStyle = css(b.line); g.lineWidth = b.lw || 4; g.stroke(); } g.restore(); });
    for (const p of B.words) {
      const t0 = at(p.i), k = (t - t0) / D; if (k <= 0) continue; p.cx = p.x + p.w / 2; p.cy = p.y - p.size * 0.32;
      const mk = p.key && T.mark, kk = ease.io(inv(t0 + 0.18, t0 + 0.55, t));
      if (mk && mk !== 'none' && kk > 0) { const c = css(T.markc || '#ffd23f'), x1 = p.x + p.w + p.size * 0.12, x0 = p.x - p.size * 0.12, yb = p.y + p.size * 0.16; g.save(); g.strokeStyle = g.fillStyle = c; g.lineCap = 'round'; g.lineJoin = 'round';
        if (mk === 'hl') { g.globalAlpha *= T.marka ?? 0.9; const h = p.size * 0.62; g.beginPath(); g.moveTo(x1, p.y - h * 0.95); g.lineTo(lerp(x1, x0, kk), p.y - h * 0.88); g.lineTo(lerp(x1, x0, kk) - 6, p.y + h * 0.22); g.lineTo(x1 + 5, p.y + h * 0.17); g.fill(); }
        else if (mk === 'under') { g.lineWidth = p.size * 0.09; const P = SE.curve([x1, yb], [lerp(x1, x0, 0.3), yb + p.size * 0.07], [lerp(x1, x0, 0.7), yb - p.size * 0.05], [x0, yb + p.size * 0.02], 26); SE.poly(g, upto(P, plen(P) * kk)); g.stroke(); }
        else if (mk === 'bar') { g.fillRect(lerp(x1, x0, kk), yb - p.size * 0.02, (x1 - x0) * kk, p.size * 0.075); }
        else if (mk === 'ring') { g.lineWidth = p.size * 0.055; const P = []; for (let i = 0; i <= 50; i++) { const a = -0.6 - (i / 50) * TAU * 1.06, q = 1 + 0.03 * noise(i * 0.2, 3) + i * 0.0012; P.push([p.cx + Math.cos(a) * (p.w / 2 + p.size * 0.3) * q, p.cy + Math.sin(a) * p.size * 0.66 * q]); } SE.poly(g, upto(P, plen(P) * kk)); g.stroke(); }
        g.restore(); }
      g.save(); const d = () => g.drawImage(p.pic, p.x - p.m, p.y - p.base); if (k >= 1.6 || (k >= 1 && T.in !== 'pop' && T.in !== 'stamp')) d(); else R(g, p, clamp(k, 0, 1.6), d); if (o.live) o.live(g, p, t - t0); g.restore();
    }
  };

  // ---------- the pen: real handwriting order (bodies right to left, then the dots) ----------
  function thin(b, w, h) { let ch = true; const N = (i) => [b[i - w], b[i - w + 1], b[i + 1], b[i + w + 1], b[i + w], b[i + w - 1], b[i - 1], b[i - w - 1]]; while (ch) { ch = false; for (const s of [0, 1]) { const del = []; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!b[i]) continue; const n = N(i); let B = 0, A2 = 0; for (let k = 0; k < 8; k++) { B += n[k]; if (!n[k] && n[(k + 1) % 8]) A2++; } if (B < 2 || B > 6 || A2 !== 1) continue; if (s === 0 ? n[0] * n[2] * n[4] || n[2] * n[4] * n[6] : n[0] * n[2] * n[6] || n[0] * n[4] * n[6]) continue; del.push(i); } if (del.length) { ch = true; for (const i of del) b[i] = 0; } } } }
  function trace(list, w) {
    const left = new Set(list), nb = (i) => [i - w, i - w + 1, i + 1, i + w + 1, i + w, i + w - 1, i - 1, i - w - 1].filter((j) => left.has(j)), X = (i) => i % w, Y = (i) => (i / w) | 0;
    const ends = list.filter((i) => nb(i).length === 1); let cur = (ends.length ? ends : list).reduce((a, b) => (X(b) - Y(b) * 0.15 > X(a) - Y(a) * 0.15 ? b : a)); const out = []; let line = [cur]; left.delete(cur);
    while (left.size) { const c = nb(cur); if (c.length) { const back = line[Math.max(0, line.length - 6)], dx = X(cur) - X(back), dy = Y(cur) - Y(back), l = Math.hypot(dx, dy) || 1; cur = c.reduce((a, b) => { const f = (q) => { const ex = X(q) - X(cur), ey = Y(q) - Y(cur); return (ex * dx + ey * dy) / l / Math.hypot(ex, ey); }; return f(b) > f(a) ? b : a; }); line.push(cur); left.delete(cur); continue; } let best = null, bd = 1e9; for (const i of left) { const d = Math.hypot(X(i) - X(cur), Y(i) - Y(cur)); if (d < bd) { bd = d; best = i; } } if (bd > 2.9) { out.push(line); line = []; } cur = best; line.push(cur); left.delete(cur); }
    out.push(line); return out.filter((l) => l.length > 3 || out.length === 1).map((l) => l.map((i) => [X(i), Y(i)]));
  }
  const sm = (p, k = 3) => p.map((_, i) => { let x = 0, y = 0, n = 0; for (let j = Math.max(0, i - k); j <= Math.min(p.length - 1, i + k); j++) { x += p[j][0]; y += p[j][1]; n++; } return [x / n, y / n]; });
  /** adds a pen route and separate body / dot pictures to a word */
  SE.penWord = (p) => {
    if (p.route) return p; const im = p.pic, W = im.width, H = im.height, size = p.size, q = Math.min(0.5, 64 / size), sw = Math.ceil(W * q), sh = Math.ceil(H * q), s = cv(sw, sh), k = G(s, 1); k.scale(q, q); k.drawImage(im, 0, 0);
    const d = k.getImageData(0, 0, sw, sh).data, b = new Uint8Array(sw * sh); for (let i = 0; i < b.length; i++) b[i] = d[i * 4 + 3] > 110 ? 1 : 0;
    const lab = new Int32Array(b.length), comps = []; for (let i = 0; i < b.length; i++) { if (!b[i] || lab[i]) continue; const id = comps.length + 1, st = [i], c = { px: [], x0: 1e9, y0: 1e9, x1: 0, y1: 0 }; lab[i] = id; while (st.length) { const j = st.pop(), x = j % sw, y = (j / sw) | 0; c.px.push(j); c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y); for (let a = -1; a <= 1; a++) for (let e = -1; e <= 1; e++) { const n = j + a * sw + e; if (n >= 0 && n < b.length && b[n] && !lab[n]) { lab[n] = id; st.push(n); } } } comps.push(c); }
    const S = size * q, dot = (c) => Math.max(c.x1 - c.x0, c.y1 - c.y0) < S * 0.34, order = [...comps.filter((c) => !dot(c)).sort((a, c) => c.x1 - a.x1), ...comps.filter(dot).sort((a, c) => c.x1 - a.x1)], route = [];
    for (const c of order) { if (dot(c)) { const cx = (c.x0 + c.x1) / 2 / q, cy = (c.y0 + c.y1) / 2 / q, r = Math.max(c.x1 - c.x0, c.y1 - c.y0) / q, a = []; for (let i = 0; i <= 7; i++) a.push([cx + ((c.x1 - c.x0) / q) * 0.28 * Math.cos((i / 7) * 6.3), cy + ((c.y1 - c.y0) / q) * 0.28 * Math.sin((i / 7) * 6.3)]); route.push({ p: a, w: Math.max(size * 0.16, r * 1.05), dot: 1 }); continue; } const z = new Uint8Array(b.length); c.px.forEach((i) => (z[i] = 1)); thin(z, sw, sh); const sk = []; for (let i = 0; i < z.length; i++) if (z[i]) sk.push(i); if (!sk.length) continue; const th = c.px.length / Math.max(1, sk.length) / q; for (const l of trace(sk, sw)) route.push({ p: sm(l.map(([x, y]) => [(x + 0.5) / q, (y + 0.5) / q])), w: Math.max(size * 0.15, th * 2.1) }); }
    const isD = new Uint8Array(b.length), big = new Set(); comps.forEach((c, i) => { if (!dot(c)) big.add(i + 1); }); for (const c of comps) if (dot(c)) for (const i of c.px) for (let a = -2; a <= 2; a++) for (let e = -2; e <= 2; e++) { const n = i + a * sw + e; if (n >= 0 && n < b.length && !big.has(lab[n])) isD[n] = 1; }
    const mk = cv(sw, sh), mg2 = G(mk), md = mg2.createImageData(sw, sh); for (let i = 0; i < b.length; i++) md.data[i * 4 + 3] = isD[i] ? 255 : 0; mg2.putImageData(md, 0, 0); p.dots = cv(W, H); p.body = cv(W, H); let z = G(p.dots); z.drawImage(mk, 0, 0, W, H); z.globalCompositeOperation = 'source-in'; z.drawImage(im, 0, 0); z = G(p.body); z.drawImage(im, 0, 0); z.globalCompositeOperation = 'destination-out'; z.drawImage(mk, 0, 0, W, H);
    p.route = route.length ? route : [{ p: [[W * 0.7, H / 2], [W * 0.3, H / 2]], w: size * 0.3 }]; p.pl = SE.penPlan(p.route); return p;
  };
  SE.penPlan = (route, hop = 0.3) => { let T = 0, prev = null; const s = []; for (const r of route) { if (prev) { const d = Math.hypot(r.p[0][0] - prev[0], r.p[0][1] - prev[1]); s.push({ up: 1, a: prev, b: r.p[0], t: T, l: d * hop }); T += d * hop; } const l = Math.max(6, plen(r.p)); s.push({ r, t: T, l }); T += l; prev = r.p[r.p.length - 1]; } return { s, T: T || 1 }; };
  SE.pen = (g, pl, prog, ws = 1, only = -1) => { const at = clamp(prog) * pl.T; let tip = null, up = 0; if (g) g.lineCap = g.lineJoin = 'round'; for (const s of pl.s) { if (s.t > at) break; const k = at - s.t; if (s.up) { if (k < s.l) { const q = k / s.l; tip = [lerp(s.a[0], s.b[0], q), lerp(s.a[1], s.b[1], q)]; up = Math.sin(q * Math.PI); } continue; } const p = k >= s.l ? s.r.p : upto(s.r.p, k * (plen(s.r.p) / s.l)); if (g && (only < 0 || only === (s.r.dot ? 1 : 0))) { g.lineWidth = s.r.w * ws; g.beginPath(); p.forEach((a, i) => (i ? g.lineTo(a[0], a[1]) : g.moveTo(a[0], a[1]))); if (p.length < 2) g.lineTo(p[0][0] + 0.1, p[0][1]); g.stroke(); } tip = p[p.length - 1]; up = 0; } return { tip, up }; };
  const scr = {}; const tmp = (n, w, h) => { let c = scr[n]; w = Math.ceil(w); h = Math.ceil(h); if (!c || c.width < w || c.height < h) c = scr[n] = cv(Math.max(w, c ? c.width : 0), Math.max(h, c ? c.height : 0)); const g = G(c); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, c.width, c.height); return [c, g]; }; SE.tmp = tmp;
  /** the picture shows only where the pen has been */
  SE.reveal = (g, im, x, y, pl, prog, ws = 1.05, only = -1) => { const w = im.width, h = im.height, [c, m] = tmp('m', w, h); m.strokeStyle = '#000'; const r = SE.pen(m, pl, prog, ws, only); m.globalCompositeOperation = 'source-in'; m.drawImage(im, 0, 0); g.drawImage(c, 0, 0, w, h, x, y, w, h); return r; };
  /** writes a headline by hand; returns where the tip is */
  SE.writeBlock = (g, B, t, t0, t1) => {
    if (!B) return null; const T = B.T; if (!B.pt) { let s = 0; B.words.forEach((p) => { SE.penWord(p); p.a = s; s += p.pl.T + B.size * 0.35; }); B.pt = s; } let tip = null; const k = (t1 - t0) / B.pt;
    for (const p of B.words) { const a = t0 + p.a * k, b = a + p.pl.T * k; if (t < a) break; if (p.key && T.mark === 'hl' && t > t1) { const e = ease.io(inv(t1, t1 + 0.35, t)), h = p.size * 0.6, x1 = p.x + p.w + p.size * 0.16, x0 = p.x - p.size * 0.16; g.save(); g.globalCompositeOperation = 'multiply'; g.strokeStyle = css(T.markc || '#ffd23f', T.marka ?? 0.55); g.lineWidth = h; g.lineCap = 'round'; const P = SE.curve([x1, p.y - h * 0.45], [lerp(x1, x0, 0.33), p.y - h * 0.6], [lerp(x1, x0, 0.66), p.y - h * 0.32], [x0, p.y - h * 0.48], 24), Q = upto(P, plen(P) * e); SE.poly(g, Q); g.stroke(); g.restore(); if (e < 1) tip = { x: Q[Q.length - 1][0], y: Q[Q.length - 1][1], up: 0 }; }
      if (t >= b) { g.drawImage(p.pic, p.x - p.m, p.y - p.base); continue; } const q = ease.soft((t - a) / (b - a)) * 0.94 + 0.03; SE.reveal(g, p.body, p.x - p.m, p.y - p.base, p.pl, q, 1.05, 0); const r = SE.reveal(g, p.dots, p.x - p.m, p.y - p.base, p.pl, q, 1.05, 1); if (r.tip) tip = { x: p.x - p.m + r.tip[0], y: p.y - p.base + r.tip[1], up: r.up }; }
    return tip;
  };
})();
