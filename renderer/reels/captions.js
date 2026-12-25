/* Splitora Reels — caption looks in the spirit of short-video editors (CapCut, TikTok):
   short word groups, a highlighted current word, outlines, 3D extrusion, labels, glow.
   Everything is drawn on the video canvas at full resolution, so the export matches the preview. */
(() => {
  const FONTS = [
    { id: 'Cairo', label: 'القاهرة', weight: 900 },
    { id: 'Lalezar', label: 'لاله‌زار', weight: 400 },
    { id: 'Tajawal', label: 'تجوال', weight: 800 },
    { id: 'Almarai', label: 'المراعي', weight: 800 },
    { id: 'Changa', label: 'تشانجا', weight: 800 },
    { id: 'Reem Kufi', label: 'ريم كوفي', weight: 700 },
    { id: 'El Messiri', label: 'المسيري', weight: 700 },
    { id: 'Rakkas', label: 'رقّاص', weight: 400 },
    { id: 'Amiri', label: 'أميري', weight: 700 },
    { id: 'Aref Ruqaa', label: 'رقعة', weight: 700 },
  ];

  /*
    chunk     words shown at once (0 = the whole line)
    fill      text colour, or [top, bottom] for a vertical gradient
    stroke    outline width as a share of the font size; strokeColor
    hard      hard drop shadow [dx, dy] in font sizes (sticker look)
    extrude   3D depth in layers + colour
    glow      glow colour
    soft      soft shadow
    active    how the current word stands out: color | pill | scale | under | fill (karaoke)
    accent    colour for the current word (pill background for "pill")
    activeInk text colour inside the pill
    enter     per-word entrance: pop | slide | fade | none
    tag       a box behind each line (colour of the box)
    band      dark band across the frame
    palette   colours cycled word by word
  */
  const STYLES = [
    { id: 'hormozi', label: 'هورموزي', font: 'Lalezar', size: 1.35, chunk: 3, fill: '#ffffff', stroke: 0.2, strokeColor: '#000000', hard: [0, 0.07], active: 'color', accent: '#ffe600', activeScale: 1.12, enter: 'pop' },
    { id: 'pill', label: 'ماركر', font: 'Cairo', size: 1.15, chunk: 4, fill: '#ffffff', soft: 1, stroke: 0.08, strokeColor: '#000000', active: 'pill', accent: '#3cf285', activeInk: '#0b1120', enter: 'none' },
    { id: 'pop1', label: 'كلمة كبيرة', font: 'Lalezar', size: 2.1, chunk: 1, fill: '#ffffff', stroke: 0.16, strokeColor: '#000000', hard: [0, 0.06], palette: ['#ffffff', '#ffe600', '#3cf285', '#ff5c8a'], enter: 'pop' },
    { id: 'extrude', label: 'مجسّم', font: 'Lalezar', size: 1.4, chunk: 3, fill: '#ffd23f', extrude: [7, '#b5520a'], stroke: 0.05, strokeColor: '#5a2300', active: 'color', accent: '#ffffff', enter: 'pop' },
    { id: 'label', label: 'ملصق', font: 'Almarai', size: 1, chunk: 0, fill: '#111111', tag: '#ffffff', active: 'color', accent: '#e4405f', enter: 'none' },
    { id: 'neon', label: 'نيون', font: 'Changa', size: 1.2, chunk: 3, fill: '#eafdff', glow: '#22d3ee', active: 'color', accent: '#ff4fd8', enter: 'fade' },
    { id: 'gradient', label: 'متدرّج', font: 'Cairo', size: 1.25, chunk: 4, fill: ['#ffffff', '#8fe3ff'], soft: 1, stroke: 0.1, strokeColor: '#0b1a3a', active: 'scale', activeScale: 1.1, enter: 'slide' },
    { id: 'colorful', label: 'ألوان', font: 'Lalezar', size: 1.3, chunk: 3, fill: '#ffffff', stroke: 0.18, strokeColor: '#000000', palette: ['#1fa8ec', '#22c3a6', '#ffd23f', '#f5862a', '#ff5c8a'], enter: 'pop' },
    { id: 'karaoke', label: 'كاريوكي', font: 'Cairo', size: 1.05, chunk: 0, fill: '#ffffff', stroke: 0.16, strokeColor: '#000000', active: 'fill', accent: '#ffe600', enter: 'none' },
    { id: 'underline', label: 'خط تحت', font: 'Tajawal', size: 1.1, chunk: 4, fill: '#ffffff', soft: 1, box: 'rgba(5,8,15,.55)', active: 'under', accent: '#1fa8ec', enter: 'none' },
    { id: 'cinema', label: 'سينما', font: 'Amiri', size: 0.95, chunk: 0, fill: '#fff6e0', soft: 1, band: 1, active: 'none', enter: 'fade' },
    { id: 'minimal', label: 'هادي', font: 'Tajawal', size: 0.85, chunk: 0, fill: '#ffffff', soft: 1, active: 'none', enter: 'none' },
    { id: 'ruqaa', label: 'رقعة ذهبي', font: 'Aref Ruqaa', size: 1.15, chunk: 4, fill: ['#fff3c4', '#e0a93b'], stroke: 0.1, strokeColor: '#2b1600', hard: [0.03, 0.05], active: 'none', enter: 'fade' },
    { id: 'type', label: 'كتابة', font: 'El Messiri', size: 1, chunk: 0, fill: '#ffffff', stroke: 0.14, strokeColor: '#000000', active: 'none', enter: 'type' },
  ];

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const outBack = (p) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); };
  const outCubic = (p) => 1 - Math.pow(1 - p, 3);
  const isArabic = (s) => /[\u0600-\u06FF]/.test(s);

  /** words of a cue with times spread by letter count */
  function words(cue) {
    const list = cue.text.split(/\s+/).filter(Boolean);
    const n = list.reduce((a, w) => a + w.length + 1, 0) || 1;
    const span = Math.max(0.2, cue.end - cue.start);
    let t = cue.start;
    return list.map((w, i) => { const d = span * ((w.length + 1) / n); const o = { w, s: t, e: t + d, i }; t += d; return o; });
  }
  /** the group of words on screen at time t */
  function chunkAt(ws, size, t) {
    if (!size) return ws;
    const groups = [];
    let g = [];
    for (const w of ws) {
      g.push(w);
      if (g.length >= size || /[.!?؟،,]$/.test(w.w)) { groups.push(g); g = []; }
    }
    if (g.length) groups.push(g);
    return groups.find((x) => t < x[x.length - 1].e) || groups[groups.length - 1];
  }

  /** where the captions sit until the user moves them: above the buttons a phone app puts over a reel */
  const defaultY = (W, H) => (W > H ? 0.88 : 0.785);
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, h / 2, w / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /**
   * Draws the caption for time t; returns the box it covered (canvas px) or null.
   * o = { style, font, size, y, fill, accent } (fill/accent override the style colours)
   */
  function draw(ctx, W, H, t, cue, o) {
    if (!cue || !cue.text) return null;
    const st = STYLES.find((s) => s.id === o.style) || STYLES[0];
    const f = FONTS.find((x) => x.id === o.font) || FONTS.find((x) => x.id === st.font) || FONTS[0];
    const base = Math.min(W, H) * (W > H ? 0.048 : 0.056);
    const size = Math.round(base * (st.size || 1) * (o.size || 1));
    const fillOverride = o.fill || '';
    const accent = o.accent || st.accent || '#ffe600';
    const rtl = isArabic(cue.text);

    let ws = words(cue);
    if (st.enter === 'type') {
      const p = clamp((t - cue.start) / Math.max(0.3, (cue.end - cue.start) * 0.7), 0, 1);
      const shown = cue.text.slice(0, Math.ceil(cue.text.length * p));
      ws = shown.split(/\s+/).filter(Boolean).map((w, i) => ({ w, s: cue.start, e: cue.end, i }));
      if (!ws.length) return null;
    } else {
      ws = chunkAt(ws, st.chunk, t);
    }

    ctx.save();
    ctx.font = `${f.weight} ${size}px "${f.id}", Cairo, sans-serif`;
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;

    const space = Math.max(ctx.measureText(' ').width, size * 0.26) * (st.active === 'pill' ? 1.5 : 1);
    const maxW = W * (st.chunk === 1 ? 0.9 : 0.82);
    const lines = [];
    let cur = [], cw = 0;
    for (const x of ws) {
      x.width = ctx.measureText(x.w).width;
      if (cur.length && cw + space + x.width > maxW) { lines.push({ items: cur, w: cw }); cur = []; cw = 0; }
      cw += (cur.length ? space : 0) + x.width;
      cur.push(x);
    }
    if (cur.length) lines.push({ items: cur, w: cw });
    if (lines.length > 3) lines.splice(3);

    const lh = size * (st.tag ? 1.55 : 1.3);
    const cy = H * clamp(o.y ?? defaultY(W, H), 0.08, 0.95);
    const y0 = cy - ((lines.length - 1) * lh) / 2;
    const widest = Math.max(...lines.map((l) => l.w));
    const pad = size * 0.45;
    const box = { x: W / 2 - widest / 2 - pad, y: y0 - lh / 2 - pad * 0.4, w: widest + pad * 2, h: lines.length * lh + pad * 0.8 };

    if (st.band) { ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, box.y - size * 0.35, W, box.h + size * 0.7); }
    if (st.box) { ctx.fillStyle = st.box; roundRect(ctx, box.x, box.y, box.w, box.h, size * 0.3); ctx.fill(); }
    if (st.tag) {
      lines.forEach((ln, li) => {
        const y = y0 + li * lh;
        ctx.fillStyle = st.tag;
        roundRect(ctx, W / 2 - ln.w / 2 - size * 0.42, y - size * 0.72, ln.w + size * 0.84, size * 1.44, size * 0.28);
        ctx.fill();
      });
    }

    // whole-caption fade for calm looks
    const lineIn = st.enter === 'fade' ? clamp((t - (ws[0]?.s ?? cue.start)) / 0.25, 0, 1) : 1;

    lines.forEach((ln, li) => {
      const y = y0 + li * lh;
      let x = rtl ? W / 2 + ln.w / 2 : W / 2 - ln.w / 2;
      for (const it of ln.items) {
        const cxw = rtl ? x - it.width / 2 : x + it.width / 2;
        x += rtl ? -(it.width + space) : it.width + space;
        const spoken = t >= it.s;
        const active = t >= it.s && t < it.e;
        let alpha = lineIn, scale = 1, dy = 0;
        const k = clamp((t - it.s) / 0.16, 0, 1);
        if (st.enter === 'pop') { if (!spoken && st.chunk) { alpha = 0; } else scale *= 0.55 + 0.45 * outBack(k); }
        if (st.enter === 'slide') { if (!spoken) alpha = 0; else { alpha *= outCubic(k); dy = (1 - outCubic(k)) * size * 0.45; } }
        if (active && st.activeScale) scale *= st.activeScale;
        if (alpha <= 0.01) continue;

        let color = fillOverride || st.fill;
        if (st.palette) color = st.palette[it.i % st.palette.length];
        if (active && st.active === 'color') color = accent;
        if (st.active === 'fill') color = spoken ? (active ? accent : (fillOverride || st.fill)) : 'rgba(255,255,255,.45)';

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(cxw, y + dy);
        ctx.scale(scale, scale);

        if (st.active === 'pill' && active) {
          ctx.fillStyle = accent;
          roundRect(ctx, -it.width / 2 - size * 0.22, -size * 0.66, it.width + size * 0.44, size * 1.32, size * 0.24);
          ctx.fill();
          color = st.activeInk || '#000';
        }
        if (st.active === 'under' && active) {
          ctx.fillStyle = accent;
          roundRect(ctx, -it.width / 2, size * 0.5, it.width, size * 0.12, size * 0.06);
          ctx.fill();
        }
        if (st.extrude) {
          const [n, ec] = st.extrude;
          const step = size * 0.018;
          ctx.fillStyle = ec;
          for (let d = n; d >= 1; d--) ctx.fillText(it.w, d * step, d * step * 1.2);
        }
        if (st.hard) {
          ctx.save();
          ctx.fillStyle = 'rgba(0,0,0,.9)';
          ctx.strokeStyle = 'rgba(0,0,0,.9)';
          ctx.lineWidth = size * (st.stroke || 0);
          if (st.stroke) ctx.strokeText(it.w, st.hard[0] * size, st.hard[1] * size);
          ctx.fillText(it.w, st.hard[0] * size, st.hard[1] * size);
          ctx.restore();
        }
        if (st.soft) { ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = size * 0.3; ctx.shadowOffsetY = size * 0.05; }
        if (st.stroke && !(st.active === 'pill' && active)) {
          ctx.lineWidth = size * st.stroke;
          ctx.strokeStyle = st.strokeColor || '#000';
          ctx.strokeText(it.w, 0, 0);
          ctx.shadowColor = 'transparent';
        }
        if (st.glow) {
          ctx.shadowColor = active ? accent : st.glow;
          ctx.shadowBlur = size * 0.6;
          ctx.fillStyle = active ? accent : st.glow;
          ctx.fillText(it.w, 0, 0);
          ctx.shadowBlur = size * 0.25;
        }
        if (Array.isArray(color)) {
          const g = ctx.createLinearGradient(0, -size * 0.5, 0, size * 0.5);
          g.addColorStop(0, color[0]);
          g.addColorStop(1, color[1]);
          ctx.fillStyle = g;
        } else ctx.fillStyle = color;
        ctx.fillText(it.w, 0, 0);
        ctx.restore();
      }
    });
    ctx.restore();
    return box;
  }

  /** small live preview of a look, drawn with the real renderer */
  function sample(canvas, styleId, o = {}) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.fillStyle = '#1b2236';
    ctx.fillRect(0, 0, W, H);
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, 'rgba(31,168,236,.35)');
    g.addColorStop(1, 'rgba(139,108,240,.25)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const st = STYLES.find((s) => s.id === styleId);
    const cue = { start: 0, end: 3, text: st && st.chunk === 1 ? 'جميل' : 'كلام جميل' };
    const mult = (0.4 * H) / (Math.min(W, H) * 0.056 * (st.size || 1));
    draw(ctx, W, H, 1.2, cue, { style: styleId, font: st.font, y: 0.5, ...o, size: mult * Math.min(1, st.size || 1) });
  }

  async function loadFonts() {
    await Promise.all(FONTS.map((f) => document.fonts.load(`${f.weight} 40px "${f.id}"`, 'مرحبا').catch(() => {})));
  }

  window.ReelCaptions = { FONTS, STYLES, draw, sample, loadFonts, defaultY };
})();
