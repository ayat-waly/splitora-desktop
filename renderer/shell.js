/* Shared shell text for the main window (the reels page is Arabic-only for now). */
Object.assign(I18N.ar, { navSplit: 'تقسيم الفيديو', navReels: 'صانع الريلز' });
Object.assign(I18N.en, { navSplit: 'Split video', navReels: 'Reels maker' });
applyLang();

// Line icons instead of text glyphs in the transport bar.
(function () {
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    frameBack: svg('<path d="M15 6l-6 6 6 6"/><path d="M7 6v12"/>'),
    frameForward: svg('<path d="M9 6l6 6-6 6"/><path d="M17 6v12"/>'),
    sound: svg('<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/>'),
    muted: svg('<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9l5 6M22 9l-5 6"/>'),
    full: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  };
  const fb = document.getElementById('frameBack');
  const ff = document.getElementById('frameForward');
  if (fb) fb.innerHTML = ICONS.frameBack;
  if (ff) ff.innerHTML = ICONS.frameForward;
  if (typeof mute !== 'undefined' && mute) {
    const paint = () => { mute.innerHTML = prevVideo.muted ? ICONS.muted : ICONS.sound; };
    const orig = mute.onclick;
    mute.onclick = (e) => { orig && orig.call(mute, e); paint(); };
    paint();
  }
  if (typeof fullscreen !== 'undefined' && fullscreen) fullscreen.innerHTML = ICONS.full;
})();

// Calmer editor: start/end marks live in the same control deck as the transport,
// and clip time fields get short placeholders.
(function () {
  const bar = document.querySelector('.player-toolbar');
  const marks = document.querySelector('.mark-row');
  if (bar && marks) bar.append(marks);
  const ph = () => {
    const ar = document.documentElement.lang !== 'en';
    document.querySelectorAll('#rangeRows .r-from').forEach((i) => (i.placeholder = ar ? 'البداية' : 'Start'));
    document.querySelectorAll('#rangeRows .r-to').forEach((i) => (i.placeholder = ar ? 'النهاية' : 'End'));
  };
  const rows = document.getElementById('rangeRows');
  if (rows) new MutationObserver(ph).observe(rows, { childList: true });
  ph();
})();
