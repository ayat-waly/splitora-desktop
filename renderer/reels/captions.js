/* Splitora Reels — caption styles, drawn straight onto the video canvas at full resolution. */
(() => {
  const FONTS = [
    { id: 'Cairo', label: 'القاهرة', weight: 800 },
    { id: 'Tajawal', label: 'تجوال', weight: 800 },
    { id: 'Almarai', label: 'المراعي', weight: 800 },
    { id: 'Changa', label: 'تشانجا', weight: 700 },
    { id: 'Lalezar', label: 'لاله‌زار', weight: 400 },
    { id: 'Reem Kufi', label: 'ريم كوفي', weight: 700 },
    { id: 'El Messiri', label: 'المسيري', weight: 700 },
    { id: 'Rakkas', label: 'رقّاص', weight: 400 },
    { id: 'Amiri', label: 'أميري', weight: 700 },
    { id: 'Aref Ruqaa', label: 'رقعة', weight: 700 },
  ];

  // anim: none | words (word by word) | pop | type ; mark: none | color | bar
  const STYLES = [
    { id: 'classic', label: 'كلاسيك', font: 'Cairo', fill: '#ffffff', accent: '#ffd23f', stroke: 0.2, anim: 'none' },
    { id: 'karaoke', label: 'كاريوكي', font: 'Cairo', fill: '#ffffff', accent: '#ffd23f', stroke: 0.2, anim: 'none', mark: 'color' },
    { id: 'bar', label: 'تظليل الكلمة', font: 'Tajawal', fill: '#ffffff', accent: '#1fa8ec', stroke: 0.14, anim: 'none', mark: 'bar' },
    { id: 'pop', label: 'كلمة بكلمة', font: 'Lalezar', fill: '#ffffff', accent: '#ffd23f', stroke: 0.22, anim: 'pop', mark: 'color', size: 1.15 },
    { id: 'bold', label: 'أصفر عريض', font: 'Lalezar', fill: '#ffd23f', accent: '#ffffff', stroke: 0.26, shadow: 1, anim: 'none', size: 1.2 },
    { id: 'box', label: 'صندوق', font: 'Almarai', fill: '#ffffff', accent: '#ffd23f', box: 'rgba(0,0,0,.62)', anim: 'none' },
    { id: 'neon', label: 'نيون', font: 'Changa', fill: '#e9fbff', accent: '#ff4fd8', glow: '#22d3ee', anim: 'none' },
    { id: 'minimal', label: 'هادي', font: 'Tajawal', fill: '#ffffff', accent: '#ffffff', soft: 1, anim: 'none', size: 0.85 },
    { id: 'type', label: 'كتابة', font: 'El Messiri', fill: '#ffffff', accent: '#ffd23f', stroke: 0.16, anim: 'type' },
    { id: 'cinema', label: 'سينما', font: 'Amiri', fill: '#fff6e0', accent: '#ffd23f', soft: 1, band: 1, anim: 'none', size: 0.95 },
    { id: 'ruqaa', label: 'رقعة', font: 'Aref Ruqaa', fill: '#ffffff', accent: '#ffd23f', stroke: 0.18, anim: 'words' },
    { id: 'kufi', label: 'كوفي', font: 'Reem Kufi', fill: '#ffffff', accent: '#22c3a6', box: 'rgba(15,23,41,.8)', anim: 'words', mark: 'color' },
  ];

  const easeOutBack = (p) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const isArabic = (s) => /[\u0600-\u06FF]/.test(s);

  /** splits a cue into words with times spread by letter count */
  function words(cue) {
    const list = cue.text.split(/\s+/).filter(Boolean);
    const n = list.reduce((a, w) => a + w.length + 1, 0) || 1;
    const span = Math.max(0.2, cue.end - cue.start);
    let t = cue.start;
    return list.map((w) => { const d = span * ((w.length + 1) / n); const o = { w, s: t, e: t + d }; t += d; return o; });
  }

  function fontOf(o) {
    const f = FONTS.find((x) => x.id === o.font) || FONTS[0];
    return f;
  }

  /**
   * Draws the caption for time t. Returns the box it used (canvas px) or null.
   * o = { style, font, size, y, fill, accent }
   */
  function draw(ctx, W, H, t, cue, o) {
    if (!cue) return null;
    const st = STYLES.find((s) => s.id === o.style) || STYLES[0];
    const f = fontOf(o);
    const base = Math.min(W, H) * (W > H ? 0.05 : 0.058);
    const size = Math.round(base * (st.size || 1) * (o.size || 1));
    const fill = o.fill || st.fill;
    const accent = o.accent || st.accent;
    const rtl = isArabic(cue.text);
    ctx.save();
    ctx.font = `${f.weight} ${size}px "${f.id}", Cairo, sans-serif`;
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    let ws = words(cue);
    if (st.anim === 'type') {
      // reveal letters progressively over 70% of the cue
      const p = clamp((t - cue.start) / Math.max(0.3, (cue.end - cue.start) * 0.7), 0, 1);
      const full = cue.text;
      const shown = full.slice(0, Math.ceil(full.length * p));
      ws = shown.split(/\s+/).filter(Boolean).map((w) => ({ w, s: cue.start, e: cue.end }));
      if (!ws.length) { ctx.restore(); return null; }
    }
    const space = ctx.measureText(' ').width;
    const maxW = W * 0.84;
    // lay words into lines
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
    const lh = size * 1.4;
    const cy = H * clamp(o.y ?? (W > H ? 0.86 : 0.8), 0.08, 0.95);
    const y0 = cy - ((lines.length - 1) * lh) / 2;
    const boxW = Math.max(...lines.map((l) => l.w));
    const box = { x: W / 2 - boxW / 2 - size * 0.5, y: y0 - lh / 2 - size * 0.2, w: boxW + size, h: lines.length * lh + size * 0.4 };

    if (st.band) { ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, box.y - size * 0.3, W, box.h + size * 0.6); }
    if (st.box) { ctx.fillStyle = st.box; roundRect(ctx, box.x, box.y, box.w, box.h, size * 0.35); ctx.fill(); }

    lines.forEach((ln, li) => {
      const y = y0 + li * lh;
      // x walks from the start edge of the line (right edge in RTL)
      let x = rtl ? W / 2 + ln.w / 2 : W / 2 - ln.w / 2;
      for (const it of ln.items) {
        const active = t >= it.s && t < it.e;
        const spoken = t >= it.s;
        const xl = rtl ? x - it.width : x; // left edge of this word
        let scale = 1, alpha = 1;
        if (st.anim === 'words') { alpha = spoken ? clamp((t - it.s) / 0.12, 0, 1) : 0; }
        if (st.anim === 'pop') {
          if (!spoken) alpha = 0;
          else scale = 0.6 + 0.4 * easeOutBack(clamp((t - it.s) / 0.18, 0, 1));
        }
        if (alpha > 0) {
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(xl + it.width / 2, y);
          ctx.scale(scale, scale);
          if (st.mark === 'bar' && active) {
            ctx.fillStyle = accent;
            roundRect(ctx, -it.width / 2 - size * 0.18, -size * 0.62, it.width + size * 0.36, size * 1.24, size * 0.22);
            ctx.fill();
          }
          const color = st.mark === 'color' && active ? accent : fill;
          ctx.textAlign = 'center';
          if (st.shadow) { ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowOffsetY = size * 0.08; ctx.shadowBlur = size * 0.1; }
          if (st.soft) { ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = size * 0.35; ctx.shadowOffsetY = size * 0.04; }
          if (st.stroke) {
            ctx.lineWidth = size * st.stroke;
            ctx.strokeStyle = 'rgba(0,0,0,.92)';
            ctx.strokeText(it.w, 0, 0);
            ctx.shadowColor = 'transparent';
          }
          if (st.glow) {
            ctx.shadowColor = active ? accent : st.glow;
            ctx.shadowBlur = size * 0.55;
            ctx.fillStyle = active ? accent : fill;
            ctx.fillText(it.w, 0, 0);
          }
          ctx.fillStyle = color;
          ctx.fillText(it.w, 0, 0);
          ctx.restore();
        }
        x += rtl ? -(it.width + space) : it.width + space;
      }
    });
    ctx.restore();
    return box;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  async function loadFonts() {
    await Promise.all(FONTS.map((f) => document.fonts.load(`${f.weight} 40px "${f.id}"`, 'مرحبا').catch(() => {})));
  }

  window.ReelCaptions = { FONTS, STYLES, draw, loadFonts };
})();
