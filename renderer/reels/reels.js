/* Splitora Reels studio: voice or text → sentences → one drawn scene per sentence → preview → MP4.
   Everything is drawn on this computer (engine/). What is drawn is planned by the smart director when the user has
   given a key (smart.js), and otherwise, or for whatever it does not answer, by the app itself (engine/plan.js). */
(() => {
  const $ = (id) => document.getElementById(id);
  const api = window.splitora;
  const SE = window.SE;
  const Smart = window.SmartDirector, Voice = window.ReelVoice;
  const engine = new SE.Engine({ max: 4 });
  const PLAN = '@plan:';
  const isPlan = (code) => typeof code === 'string' && code.startsWith(PLAN);
  const planOf = (sc) => { try { return isPlan(sc.code) ? JSON.parse(sc.code.slice(PLAN.length)) : null; } catch { return null; } };

  const FPS = 30;

  const S = {
    voice: 'audio',
    audioPath: null,
    audioDur: 0,
    cues: [], // fine captions [{start,end,text}]
    scenes: [], // [{id,start,end,text,style,idea,status,code,error,thumb}]
    styleId: null,
    styles: [],
    cats: {},
    aspect: '9:16',
    playing: false,
    t: 0,
    selected: null,
    busy: false,
    cap: loadCap(),
  };
  function loadCap() {
    const def = { style: 'hormozi', font: 'Lalezar', size: 1, y: null, fill: '', accent: '' };
    try {
      const c = { ...def, ...JSON.parse(localStorage.getItem('reels-cap') || '{}') };
      return window.ReelCaptions.STYLES.some((x) => x.id === c.style) ? c : def;
    } catch { return def; }
  }
  function saveCap() { try { localStorage.setItem('reels-cap', JSON.stringify(S.cap)); } catch { /* ignore */ } }
  const dims = () => (S.aspect === '16:9' ? { W: 1920, H: 1080 } : { W: 1080, H: 1920 });
  const total = () => (S.scenes.length ? S.scenes[S.scenes.length - 1].end : 0);
  const fmt = (s) => { s = Math.max(0, s || 0); const m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; };
  const styleById = (id) => S.styles.find((s) => s.id === id);
  const styleName = (s) => (s ? s.name_ar || s.name : '');
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function toFileUrl(p) { let s = String(p).replace(/\\/g, '/'); if (!s.startsWith('/')) s = '/' + s; return 'file://' + encodeURI(s); }

  const ERR = {
    E_NETWORK: 'مفيش اتصال بالإنترنت.',
    E_LICENSE_LOCKED: 'انتهت الفترة التجريبية. فعّلي الاشتراك من شاشة Splitora الرئيسية.',
    E_NO_WHISPER: 'مكوّن التفريغ الصوتي مش موجود في النسخة دي.',
    E_DOWNLOAD_FAILED: 'فشل تحميل موديل التفريغ. اتأكدي من النت.',
    E_NO_OUTPUT: 'التفريغ ما طلّعش كلام. جربي ملف صوته أوضح.',
  };
  function errText(e) {
    const m = String((e && e.message) || e).replace(/^Error:\s*/, '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    const code = m.split(/[ :]/)[0];
    if (ERR[code]) return ERR[code];
    return m.slice(0, 300) || 'حصل خطأ غير معروف. جربي تاني.';
  }

  document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => (b.closest('.rs-modal').hidden = true)));
  document.querySelectorAll('.rs-modal').forEach((m) => m.addEventListener('mousedown', (e) => { if (e.target === m && m.id !== 'exportModal') m.hidden = true; }));

  // ---------------- voice ----------------
  document.querySelectorAll('[data-voice]').forEach((b) => (b.onclick = () => {
    S.voice = b.dataset.voice;
    document.querySelectorAll('[data-voice]').forEach((x) => x.classList.toggle('on', x === b));
    $('voiceAudio').hidden = S.voice !== 'audio';
    $('voiceText').hidden = S.voice !== 'text';
  }));

  /**
   * Whisper gives short pieces; a scene should be one whole thought (about 2.5–6 s).
   * A cut costs little at a full stop or a pause, and a lot before "و…" or after a word that hangs (من، في، اللي…).
   * The cheapest way to cut the whole recording wins.
   */
  function sentencesFromCues(cues) {
    const P = [];
    for (const c of cues) {
      const parts = c.text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?؟…])\s+(?=\S)/).filter(Boolean);
      const n = parts.reduce((a, x) => a + x.length, 0) || 1;
      let t = c.start;
      for (const x of parts) { const d = ((c.end - c.start) * x.length) / n; P.push({ start: t, end: t + d, text: x }); t += d; }
    }
    if (!P.length) return [];
    const cut = P.map((c, i) => {
      const next = P[i + 1];
      if (!next) return 0;
      const gap = next.start - c.end;
      let k = /[.!?؟…]$/.test(c.text) ? 3 : /[،,؛:]$/.test(c.text) ? 1 : 0;
      k += gap >= 0.6 ? 3 : gap >= 0.25 ? 2 : gap >= 0.12 ? 1 : 0;
      if (/^(و\S|بس |لكن |عشان |علشان |اللي |ولا |لان |لأن |and |but |because )/.test(next.text)) k -= 1;
      if (/(^|\s)(من|في|فى|على|الى|إلى|عن|مع|اللي|ان|إن|أن|لو|او|أو|كل|بين|زي|مش|يا|the|a|of|to|and|in|for)$/.test(c.text)) k -= 3;
      return Math.max(0, 3 - k);
    });
    const long = (d, w) => (d < 1.6 ? 4 : d < 2.4 ? 1 : d <= 6 ? 0 : d <= 7.5 ? 1.5 : 4 + d - 7.5) + (w > 18 ? 2 : 0);
    const best = [0], from = [0];
    for (let e = 1; e <= P.length; e++) {
      best[e] = Infinity;
      let w = 0;
      for (let b = e - 1; b >= Math.max(0, e - 12); b--) {
        w += P[b].text.split(' ').length;
        const v = best[b] + long(P[e - 1].end - P[b].start, w) + cut[e - 1];
        if (v < best[e]) { best[e] = v; from[e] = b; }
      }
    }
    const out = [];
    for (let e = P.length; e > 0; e = from[e]) out.unshift({ start: P[from[e]].start, end: P[e - 1].end, text: P.slice(from[e], e).map((x) => x.text).join(' ') });
    // close the gaps so the picture never goes black
    out[0].start = 0;
    for (let i = 0; i < out.length - 1; i++) out[i].end = out[i + 1].start;
    if (S.audioDur) out[out.length - 1].end = Math.max(out[out.length - 1].end, S.audioDur);
    return out;
  }

  api.onWhisperModelProgress((r) => setWh(r, 'تحميل موديل التفريغ (أول مرة بس)…'));
  function setWh(r, label) {
    $('whProg').hidden = false;
    $('whProg').querySelector('i').style.width = Math.round(r * 100) + '%';
    $('whProg').querySelector('span').textContent = label;
  }
  $('pickAudio').onclick = async () => {
    if (S.busy) return;
    $('sideErr').textContent = '';
    const p = await api.pickVideo();
    if (!p) return;
    S.busy = true;
    try {
      const info = await api.probe(p);
      S.audioPath = p;
      S.audioDur = info.duration;
      $('audioName').textContent = info.name;
      $('audioMeta').textContent = 'بيتفرّغ…';
      $('audio').src = toFileUrl(p);
      const st = await api.whisperStatus();
      if (!st.available) throw new Error('E_NO_WHISPER');
      const model = $('whModel').value;
      if (!st.models[model]?.downloaded) { setWh(0, 'تحميل موديل التفريغ (أول مرة بس)…'); await api.whisperDownloadModel(model); }
      setWh(1, 'جاري تفريغ الكلام على جهازك…');
      const srt = await api.whisperTranscribe(p, model, $('whLang').value);
      S.cues = await api.readCaptions(srt);
      await drawWave(p);
      S.fitted = false;
      if (!fitScript(true)) splitVoice();
      $('whProg').hidden = true;
      $('whOpts').hidden = true;
    } catch (e) { $('whProg').hidden = true; $('sideErr').textContent = errText(e); }
    finally { S.busy = false; }
  };

  /** the recording as scenes, cut in the quiet between two words */
  function splitVoice() {
    const L = sentencesFromCues(S.cues), C = Voice.cuts(S.cues, S.loud);
    for (let i = 1; i < L.length; i++) { const c = Voice.near(C, L[i].start); if (c && Math.abs(c.t - L[i].start) < 0.35 && c.t > L[i - 1].start + 0.4 && c.t < L[i].end - 0.4) L[i].start = L[i - 1].end = c.t; }
    setScenes(L);
    $('audioMeta').textContent = `${fmt(S.audioDur).replace(/\.\d$/, '')}، ${L.length} مشاهد`;
  }
  // ---- the written text: the words come from it, the times from the voice ----
  const scriptMsg = (t, bad) => { $('scriptMsg').textContent = t; $('scriptMsg').classList.toggle('bad', !!bad); };
  function scriptState() { $('scriptBtn').textContent = S.fitted ? 'النص مظبوط على الصوت' : 'عندك النص مكتوب؟ الصقيه'; $('scriptBtn').classList.toggle('ok', !!S.fitted); }
  /** puts the written text on the voice. fresh: a new recording, so the scenes are cut again */
  function fitScript(fresh) {
    const text = $('scriptText').value.replace(/\s+/g, ' ').trim();
    scriptMsg('');
    if (!text || !S.audioPath || !S.cues.length) { scriptState(); if (text && !S.audioPath) scriptMsg('هيتظبط أول ما تختاري الصوت.'); return false; }
    const cues = Voice.fit(S.cues, text);
    if (!cues) { S.fitted = false; scriptState(); scriptMsg('النص ده مش هو اللي في التسجيل. راجعيه والصقيه تاني.', true); $('scriptBox').hidden = false; return false; }
    if (!fresh) record(true);
    S.cues = cues;
    S.fitted = true;
    if (fresh || !S.scenes.some((x) => x.status === 'ready')) splitVoice();
    else {
      // scenes that are drawn stay where they are and take the right words
      const W = Voice.words(cues);
      const changed = [];
      S.scenes.forEach((sc, i) => {
        const L = W.filter((w) => (w.a + w.b) / 2 >= sc.start && (w.a + w.b) / 2 < sc.end).map((w) => w.w); if (!L.length) return;
        const was = sc.text.split(/\s+/).map(Voice.nrm); sc.text = L.join(' ');
        // a word that was heard as something else changes the meaning: the scene is drawn again with the next «ولّدي المشاهد»
        if (sc.status === 'ready' && L.some((w) => { const n = Voice.nrm(w); return n.length > 2 && !was.some((x) => Voice.alike(x, n) >= 0.45); })) { sc.stale = true; changed.push(i + 1); }
      });
      if (changed.length) $('sideInfo').textContent = `كلام المشهد ${changed.join(' و')} اتصحّح. دوسي «ولّدي المشاهد» يترسم من جديد.`;
      renderScenes(); syncEngine(); drawNow();
    }
    $('scriptBox').hidden = true; $('scriptBtn').setAttribute('aria-expanded', 'false');
    scriptState();
    return true;
  }
  $('scriptBtn').onclick = () => { const b = $('scriptBox'); b.hidden = !b.hidden; $('scriptBtn').setAttribute('aria-expanded', String(!b.hidden)); if (!b.hidden) $('scriptText').focus(); };
  $('scriptGo').onclick = () => { if (!$('scriptText').value.trim()) { $('scriptBox').hidden = true; return; } fitScript(); };
  $('scriptText').addEventListener('paste', () => setTimeout(fitScript, 0));

  // a small real waveform of the chosen voice
  async function drawWave(p) {
    S.loud = null;
    try {
      const buf = await (await fetch(toFileUrl(p))).arrayBuffer();
      const ac = new OfflineAudioContext(1, 1, 8000);
      const audio = await ac.decodeAudioData(buf);
      const d = audio.getChannelData(0);
      if (S.audioPath === p) S.loud = Voice.levels(d, audio.sampleRate);
      const c = $('wave'), x = c.getContext('2d');
      const n = 30, step = Math.floor(d.length / n), bars = [];
      for (let i = 0; i < n; i++) { let m = 0; for (let j = i * step; j < (i + 1) * step; j += 64) m = Math.max(m, Math.abs(d[j])); bars.push(m); }
      const top = Math.max(...bars) || 1;
      x.clearRect(0, 0, c.width, c.height);
      x.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#1593e5';
      const bw = c.width / n;
      bars.forEach((v, i) => { const h = Math.max(6, (v / top) * c.height); x.globalAlpha = 0.55 + 0.45 * (v / top); x.beginPath(); x.roundRect(i * bw + 2, (c.height - h) / 2, bw - 4, h, 3); x.fill(); });
      c.hidden = false;
    } catch { /* the waveform is only decoration */ }
  }

  function scenesFromText() {
    const lines = $('lines').value.split('\n').map((l) => l.trim()).filter(Boolean);
    let t = 0;
    const left = S.audioPath ? [] : S.scenes.filter((x) => x.status === 'ready');
    const out = lines.map((text) => {
      const words = text.split(/\s+/).length;
      const d = Math.min(8, Math.max(2.4, words * 0.42 + 0.8));
      const i = left.findIndex((x) => x.text === text), old = i < 0 ? null : left.splice(i, 1)[0], len = old ? old.end - old.start : d;
      const s = { start: t, end: t + len, text, old };
      t += len;
      return s;
    });
    S.cues = out.map((s) => ({ start: s.start, end: s.end, text: s.text }));
    S.audioPath = null;
    S.audioDur = 0;
    $('audio').removeAttribute('src');
    return out;
  }

  /** height of the captions in the frame (0–1), or false when they are off; the drawing keeps clear of them */
  const capAt = (W, H) => ($('capToggle').checked ? Math.round((S.cap.y ?? window.ReelCaptions.defaultY(W, H)) * 100) / 100 : false);
  /** the scene's words and the second each one is said */
  function sceneWords(sc) {
    const out = [];
    for (const c of S.cues) {
      if (c.end <= sc.start + 0.02 || c.start >= sc.end - 0.02) continue;
      const list = c.text.split(/\s+/).filter(Boolean);
      const n = list.reduce((a, w) => a + Voice.size(w) + 1, 0) || 1;
      let t = c.start;
      for (const w of list) {
        if (t >= sc.start - 0.05 && t < sc.end) out.push({ w, t: Math.max(0, t - sc.start) });
        t += (Math.max(0.2, c.end - c.start) * (Voice.size(w) + 1)) / n;
      }
    }
    return out;
  }
  const specOf = (sc, code, W, H, d) => ({ plan: JSON.parse(code.slice(PLAN.length)), code, style: sc.style || S.styleId, W, H, dur: d, words: sceneWords(sc), captions: capAt(W, H), seed: (sc.seed || 0) * 3 + S.scenes.indexOf(sc) + 1 });
  /** gives a scene to the engine. lazy: only noted, built when it is first shown */
  async function mount(sc, code, W, H, d, lazy) {
    const spec = specOf(sc, code, W, H, d);
    if (lazy) { engine.put(sc.id, spec); return { frameMs: 0 }; }
    return engine.load(sc.id, spec);
  }

  let seq = 0;
  function setScenes(list) {
    for (const sc of S.scenes) engine.unload(sc.id);
    S.scenes = list.map((x) => ({ id: 'sc' + ++seq, style: null, idea: '', status: 'idle', code: '', error: '', thumb: '', ...(x.old && (({ id, prev, ...o }) => o)(x.old)), start: x.start, end: x.end, text: x.text }));
    { const { W, H } = dims(); for (const sc of S.scenes) if (sc.status === 'ready') mount(sc, sc.code, W, H, sc.end - sc.start, true); }
    S.selected = S.scenes[0]?.id || null;
    S.t = 0;
    renderScenes();
    drawNow();
  }

  // ---------------- styles ----------------
  let gCat = 'all';
  let gLimit = 120;
  let gTarget = null; // null = default style, or a scene id
  async function loadStyles() {
    const d = await api.reelsStyleIndex();
    S.styles = d.styles;
    S.cats = d.categories;
    $('styleCount').textContent = `${S.styles.length} ستايل`;
  }
  function setStyleCard() {
    const s = styleById(S.styleId);
    $('styleName').textContent = s ? styleName(s) : 'اختاري ستايل';
    $('styleCat').textContent = s ? (S.cats[s.cat] || '') : '';
    $('styleThumb').src = s && s.thumb ? 'styles/' + s.thumb : '';
  }
  function norm(x) { return String(x || '').toLowerCase().normalize('NFKD').replace(/[\u064B-\u065F]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه'); }
  function filtered() {
    const q = norm($('gSearch').value.trim());
    const words = q ? q.split(/\s+/) : [];
    return S.styles.filter((s) => {
      if (gCat !== 'all' && s.cat !== gCat) return false;
      if (!words.length) return true;
      const hay = norm([s.name, s.name_ar, s.title, S.cats[s.cat], s.mood, ...(s.tags || [])].join(' '));
      return words.every((w) => hay.includes(w));
    });
  }
  function renderGallery() {
    const counts = {};
    for (const s of S.styles) counts[s.cat] = (counts[s.cat] || 0) + 1;
    $('gCats').innerHTML = [['all', 'الكل', S.styles.length], ...Object.entries(S.cats).filter(([k]) => counts[k]).map(([k, v]) => [k, v, counts[k]])]
      .map(([k, v, n]) => `<button class="${k === gCat ? 'on' : ''}" data-cat="${k}">${esc(v)}<small>${n}</small></button>`).join('');
    $('gCats').querySelectorAll('button').forEach((b) => (b.onclick = () => { gCat = b.dataset.cat; gLimit = 120; renderGallery(); }));
    const list = filtered();
    const current = gTarget ? S.scenes.find((x) => x.id === gTarget)?.style || S.styleId : S.styleId;
    const cards = list.slice(0, gLimit).map((s) => {
      const img = s.thumb
        ? `<img class="img" loading="lazy" decoding="async" alt="" src="styles/${s.thumb}">`
        : `<div class="img sw" style="background:linear-gradient(135deg,${(s.palette || [])[0] || '#334'},${(s.palette || [])[2] || '#778'})"></div>`;
      return `<button class="rs-card ${s.id === current ? 'on' : ''}" data-id="${s.id}" type="button">${img}<div class="cap"><b>${esc(styleName(s))}</b><small>${esc(S.cats[s.cat] || '')}${s.mood ? '، ' + esc(s.mood) : ''}</small></div></button>`;
    });
    if (list.length > gLimit) cards.push(`<button class="rs-btn rs-more" id="gMore" type="button">عرض المزيد (${list.length - gLimit})</button>`);
    if (!list.length) cards.push('<p class="rs-hint">مفيش ستايل بالاسم ده. جربي كلمة تانية بالعربي أو بالإنجليزي.</p>');
    $('gGrid').innerHTML = cards.join('');
    $('gGrid').querySelectorAll('.rs-card').forEach((c) => (c.onclick = () => pickStyle(c.dataset.id)));
    const more = $('gMore');
    if (more) more.onclick = () => { gLimit += 240; renderGallery(); };
  }
  function openGallery(target) {
    gTarget = target || null;
    $('galleryModal').hidden = false;
    $('gSearch').value = '';
    renderGallery();
    $('gSearch').focus();
  }
  function pickStyle(id) {
    if (gTarget) {
      const sc = S.scenes.find((x) => x.id === gTarget);
      if (sc) { record(true); sc.style = id; if (sc.status === 'ready') restyle([sc]); else renderScenes(); }
    } else {
      S.styleId = id;
      setStyleCard();
      // the plan stays the same, so the whole video changes its look at once, with no new request
      const list = S.scenes.filter((x) => x.status === 'ready');
      if (list.length) { record(true); for (const x of list) x.style = id; restyle(list); }
    }
    $('sideErr').textContent = '';
    $('galleryModal').hidden = true;
  }
  let searchTimer = 0;
  $('gSearch').oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { gLimit = 120; renderGallery(); }, 120); };
  $('stylePick').onclick = () => openGallery(null);

  document.querySelectorAll('[data-aspect]').forEach((b) => (b.onclick = () => {
    if (S.aspect === b.dataset.aspect) return;
    S.aspect = b.dataset.aspect;
    document.querySelectorAll('[data-aspect]').forEach((x) => x.classList.toggle('on', x === b));
    const { W, H } = dims();
    $('preview').width = W;
    $('preview').height = H;
    fitCanvas();
    renderScenes();
    // the same plans, laid out again for the new frame shape
    restyle(S.scenes.filter((x) => x.status === 'ready'));
  }));

  // ---------------- planning + drawing ----------------
  function working(sc, note) {
    sc.prev = { status: sc.status, code: sc.code, thumb: sc.thumb, error: sc.error };
    sc.status = 'work';
    sc.error = '';
    sc.note = note;
  }
  async function place(sc, plan) {
    const { W, H } = dims();
    const fresh = !(sc.prev && sc.prev.status === 'ready');
    const code = PLAN + JSON.stringify({ ...plan, text: sc.text });
    try {
      if (!sc.style) sc.style = S.styleId;
      const res = await mount(sc, code, W, H, Math.max(0.5, sc.end - sc.start));
      sc.code = code;
      sc.status = 'ready';
      delete sc.stale;
      delete sc.mine;
      sc.perf = res.frameMs;
      await makeThumb(sc);
      if (fresh) fillHistory(sc);
    } catch (e) {
      console.error('scene', sc.id, e);
      engine.unload(sc.id);
      sc.status = 'fail';
      sc.error = 'المشهد ده ما اترسمش. جربي «توليد» تاني أو غيّري الرسومات من «الرسم».';
    }
    renderScene(sc);
    updateExportBtn();
    if (!S.playing) drawNow();
  }
  // ---------------- the smart director ----------------
  /** what a plan puts on stage besides people, in plain words */
  const shown = (p) => [...new Set((p.things || p.draw || []).flatMap((t) => [t.person || (!t.shape && SE.isPerson(t.id)) ? '' : t.id || t.shape, t.b && t.b.id && !t.b.person ? t.b.id : '', t.holds || '']))].filter(Boolean).map((x) => x.replace(/-/g, ' '));
  /** Asks the director for these scenes and tells it the whole text. `again`: the plan that has to give way to a new idea.
      -> Map(scene -> plan); a scene it did not answer for is missing */
  async function direct(list, again) {
    const all = S.scenes.slice(), o = { only: list.map((x) => all.indexOf(x) + 1).filter(Boolean), heard: !!S.audioPath && !S.fitted, wish: {}, avoid: {}, done: {} };
    all.forEach((sc, i) => {
      const n = i + 1, p = planOf(sc);
      if (!list.includes(sc)) { if (p && p.idea) o.done[n] = p.idea; return; }
      if (sc.idea) o.wish[n] = sc.idea;
      const about = sc.text + '|' + (sc.idea || ''), changed = sc.tried && sc.tried.about !== about;
      if (!sc.tried || changed || !again) sc.tried = { about, pics: [], ideas: [] };
      if (!again || changed || again.layout !== 'free') return; // new words or a new idea start with a clean sheet
      const T = sc.tried;
      T.pics = [...new Set([...T.pics, ...shown(again)])].slice(-16);
      if (again.idea) T.ideas = [...new Set([...T.ideas, again.idea])].slice(-4);
      // with an idea of the user's own the subject stays, only the staging changes
      o.avoid[n] = sc.idea ? `the same staging again${T.ideas.length ? ` (${T.ideas.join(' / ')})` : ''}` : [T.pics.join(', '), T.ideas.length ? `and any picture like: ${T.ideas.join(' / ')}` : ''].filter(Boolean).join('; ');
    });
    const got = await Smart.plan(all.map((x) => ({ text: x.text, dur: x.end - x.start })), o);
    return new Map(list.map((sc) => [sc, got.get(all.indexOf(sc) + 1)]).filter((x) => x[1]));
  }
  const BATCH = 8;
  /** plans and draws a group of scenes; neighbours never get the same staging */
  async function planMany(list) {
    record(true);
    for (const sc of list) working(sc, Smart.on() ? 'بنفهم الكلام…' : 'بنخطط المشهد…');
    renderScenes();
    let prev = '';
    for (let a = 0; a < list.length; a += BATCH) {
      const part = list.slice(a, a + BATCH).filter((sc) => S.scenes.includes(sc));
      if (list.length > BATCH) Smart.say(`${Math.min(a + BATCH, list.length)} من ${list.length}`, 9e5);
      const plans = await direct(part);
      for (const sc of part) {
        const i = S.scenes.indexOf(sc);
        if (i < 0) continue;
        const before = planOf(S.scenes[i - 1] || {});
        const plan = plans.get(sc) || (sc.idea ? SE.plan.another(sc.text, i, S.scenes.length, null, sc.idea, i) : SE.plan.guess(sc.text, i, S.scenes.length, prev || (before && before.layout) || ''));
        prev = plan.layout;
        await place(sc, plan);
      }
    }
    if (list.length > BATCH) Smart.say('', 0);
  }
  /** one scene again, with another idea */
  async function planScene(sc) {
    const i = S.scenes.indexOf(sc), old = planOf(sc);
    if (!(sc.style || S.styleId)) { $('sideErr').textContent = 'اختاري ستايل الأول.'; return; }
    record(true);
    working(sc, Smart.on() ? 'بندوّر على فكرة…' : 'بنخطط المشهد…');
    renderScene(sc);
    const plan = (await direct([sc], old)).get(sc);
    if (!S.scenes.includes(sc)) return;
    if (!plan && old && old.layout === 'free') {
      // a picture made for the sentence is never replaced by a plainer one
      Object.assign(sc, { status: 'ready', note: '' });
      renderScene(sc);
      Smart.say(Smart.offline() ? 'مفيش نت، المشهد زي ما هو' : 'المشهد زي ما هو، جرّبي كمان شوية', 7000);
      return;
    }
    sc.seed = (sc.seed || 0) + (old ? 1 : 0);
    await place(sc, plan || SE.plan.another(sc.text, S.scenes.indexOf(sc), S.scenes.length, old, sc.idea, sc.seed));
  }
  /** same plans, new look or new frame shape: no request, only drawing */
  let styling = 0;
  async function restyle(list) {
    const run = ++styling, { W, H } = dims();
    for (const sc of list) await mount(sc, sc.code, W, H, sc.end - sc.start, true);
    renderScenes();
    drawNow();
    for (const sc of list) {
      if (run !== styling) return;
      if (!S.scenes.includes(sc) || S.playing) continue;
      await makeThumb(sc);
      renderScene(sc);
    }
    drawNow();
  }

  $('genBtn').onclick = async () => {
    $('sideErr').textContent = '';
    $('sideInfo').textContent = '';
    if (!S.styleId) { openGallery(null); return; }
    // the smart director is offered once; after that it waits in its line above the button
    if (!Smart.has() && !Smart.seen() && (S.voice === 'text' ? $('lines').value.trim() : S.scenes.length)) { Smart.open(() => $('genBtn').click()); return; }
    if (S.voice === 'text') {
      const list = scenesFromText();
      if (!list.length) { $('sideErr').textContent = 'اكتبي جملة واحدة على الأقل.'; return; }
      setScenes(list);
    } else if (!S.scenes.length) { $('sideErr').textContent = 'اختاري ملف صوتي الأول.'; return; }
    for (const sc of S.scenes) { if (!sc.style) sc.style = S.styleId; }
    $('genBtn').disabled = true;
    try {
      // new words, and scenes the app planned before the director was there (unless the user arranged them by hand)
      const todo = S.scenes.filter((sc) => sc.status !== 'ready' || sc.stale || (Smart.on() && !sc.mine && (planOf(sc) || {}).layout !== 'free'));
      if (todo.length) await planMany(todo);
      else $('sideInfo').textContent = 'كل المشاهد جاهزة. لو عايزة فكرة تانية لمشهد، دوسي «إعادة توليد» عليه.';
    } finally { $('genBtn').disabled = false; }
  };

  async function makeThumb(sc) {
    try {
      const bmp = await engine.frameAt(sc.id, (sc.end - sc.start) * 0.86);
      const c = document.createElement('canvas');
      c.width = S.aspect === '16:9' ? 224 : 126;
      c.height = S.aspect === '16:9' ? 126 : 224;
      const cx = c.getContext('2d');
      cx.imageSmoothingQuality = 'high';
      cx.drawImage(bmp, 0, 0, c.width, c.height);
      engine.done(bmp);
      sc.thumb = c.toDataURL('image/jpeg', 0.8);
    } catch { sc.thumb = ''; }
  }

  // ---------------- scene list ----------------
  const SCENE_COLORS = ['var(--sc-1)', 'var(--sc-2)', 'var(--sc-3)', 'var(--sc-4)'];
  const colorOf = (i) => SCENE_COLORS[i % SCENE_COLORS.length];
  function sceneHtml(sc, i) {
    const s = styleById(sc.style || S.styleId);
    const status = { idle: ['', 'لسه'], work: ['work', 'بيتعمل'], ready: ['ready', 'جاهز'], fail: ['fail', 'فشل'] }[sc.status];
    return `<div class="rs-scene ${S.aspect === '16:9' ? 'wide' : ''} ${sc.id === S.selected ? 'active' : ''}" data-id="${sc.id}" style="--c:${colorOf(i)}">
      <div class="thumb" style="${sc.thumb ? `background-image:url(${sc.thumb})` : ''}"><b class="n">${i + 1}</b>${sc.status === 'work' ? '<div class="spin"></div>' : ''}</div>
      <div class="meta">
        <div class="text" title="دبل كليك للتعديل">${esc(sc.text)}</div>
        <div class="top"><span class="status ${status[0]}">${status[1]}</span><span class="tnum time">${fmt(sc.start)} – ${fmt(sc.end)}</span></div>
        ${sc.status === 'work' && sc.note ? `<div class="rs-hint">${esc(sc.note)}</div>` : ''}
        ${sc.status === 'fail' ? `<div class="rs-scene-err">${esc(sc.error)}</div>` : ''}
        <div class="actions">
          <button data-act="edit">تعديل</button>
          ${isPlan(sc.code) && sc.status === 'ready' ? '<button data-act="draw">الرسم</button>' : ''}
          <button data-act="idea">فكرة بصرية</button>
          <button data-act="style">ستايل تاني</button>
          <button data-act="regen" ${sc.status === 'work' ? 'disabled' : ''}>${sc.status === 'ready' ? 'إعادة توليد' : 'توليد'}</button>
          <button data-act="del" class="del" title="حذف المشهد"><svg class="icon" viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>
        </div>
        <div class="idea"><input placeholder="${esc((planOf(sc) || {}).idea || 'مثال: بنت ماشية في المطر وماسكة شمسية')}" value="${esc(sc.idea)}"><button data-act="idea-go">ولّدي</button></div>
      </div></div>`;
  }
  function renderScenes() {
    $('sceneList').innerHTML = S.scenes.length ? S.scenes.map(sceneHtml).join('') : '<p class="rs-hint">المشاهد هتظهر هنا بعد ما تختاري الكلام.</p>';
    bindScenes();
    summary();
    renderTimeline();
    updateExportBtn();
    $('emptyState').hidden = S.scenes.length > 0;
  }
  function renderScene(sc) {
    const el = $('sceneList').querySelector(`[data-id="${sc.id}"]`);
    if (!el) return renderScenes();
    const keepIdea = el.classList.contains('show-idea');
    el.outerHTML = sceneHtml(sc, S.scenes.indexOf(sc));
    if (keepIdea) $('sceneList').querySelector(`[data-id="${sc.id}"]`).classList.add('show-idea');
    bindScenes();
    summary();
    renderTimeline();
  }
  function bindScenes() {
    $('sceneList').querySelectorAll('.rs-scene').forEach((el) => {
      const sc = S.scenes.find((x) => x.id === el.dataset.id);
      el.onclick = (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (e.target.closest('.idea input')) return;
        if (act === 'regen') { e.stopPropagation(); if (!sc.style) sc.style = S.styleId; return planScene(sc); }
        if (act === 'draw') { e.stopPropagation(); return openDraw(sc); }
        if (act === 'idea') { e.stopPropagation(); el.classList.toggle('show-idea'); el.querySelector('.idea input').focus(); return; }
        if (act === 'idea-go') { e.stopPropagation(); sc.idea = el.querySelector('.idea input').value.trim(); if (!sc.style) sc.style = S.styleId; return planScene(sc); }
        if (act === 'style') { e.stopPropagation(); return openGallery(sc.id); }
        if (act === 'del') { e.stopPropagation(); return deleteScene(sc); }
        if (act === 'edit') { e.stopPropagation(); return editSceneText(sc); }
        if (e.target.closest('.text[contenteditable=true]')) return;
        if (S.selected !== sc.id) { S.selected = sc.id; renderScenes(); }
        seek(sc.start + 0.01, true);
      };
      el.querySelector('.text').ondblclick = (e) => { e.stopPropagation(); editSceneText(sc); };
      const inp = el.querySelector('.idea input');
      inp.onkeydown = (e) => { if (e.key === 'Enter') { sc.idea = inp.value.trim(); if (!sc.style) sc.style = S.styleId; planScene(sc); } };
    });
  }
  function summary() {
    const ready = S.scenes.filter((s) => s.status === 'ready').length;
    $('scenesSummary').textContent = S.scenes.length ? `${ready} من ${S.scenes.length} جاهزين` : '';
  }
  function updateExportBtn() {
    $('exportBtn').disabled = !S.scenes.length || !S.scenes.some((s) => s.status === 'ready');
    $('addScene').disabled = !S.scenes.length;
  }

  // ---------------- timeline ----------------
  function renderTimeline() {
    const T = total();
    $('tracks').innerHTML = T ? S.scenes.map((sc, i) => `<div class="rs-clip ${sc.status} ${sc.id === S.selected ? 'sel' : ''}" style="--c:${colorOf(i)};width:${((sc.end - sc.start) / T) * 100}%;${sc.thumb ? `background-image:url(${sc.thumb});background-size:auto 100%;background-repeat:repeat-x;background-position:0 0` : ''}"><b>${i + 1}</b><i class="dur">${(sc.end - sc.start).toFixed(1)}s</i></div>`).join('') : '';
    // a handle on the end of each scene: drag it to make the scene shorter or longer
    const last = S.scenes.length - 1;
    $('trims').innerHTML = T ? S.scenes.map((sc, i) => (S.audioPath && i === last) ? '' : `<span class="rs-trim" data-i="${i}" style="left:${(sc.end / T) * 100}%;--c:${colorOf(i)}" title="اسحبي لتطويل أو تقصير المشهد ${i + 1}"></span>`).join('') : '';
    $('trims').querySelectorAll('.rs-trim').forEach((h) => (h.onpointerdown = startTrim));
    movePlayhead();
  }
  const MIN_SCENE = 0.8;
  function startTrim(e) {
    e.preventDefault();
    e.stopPropagation();
    stop();
    const h = e.currentTarget;
    const i = +h.dataset.i;
    const sc = S.scenes[i], next = S.scenes[i + 1];
    const rect = $('timeline').getBoundingClientRect();
    const secPerPx = total() / rect.width; // fixed for the whole drag so the scale doesn't slide under the mouse
    const x0 = e.clientX, end0 = sc.end;
    const cue = S.cues.find((c) => Math.abs(c.end - end0) < 0.01);
    const later = S.cues.filter((c) => c !== cue && c.start >= end0 - 0.01);
    // in a recording the cut steps from word to word, and the words that change sides go with it
    const C = S.audioPath ? Voice.cuts(S.cues, S.loud) : [], c0 = Voice.near(C, end0), mine = sc.text.split(/\s+/).filter(Boolean), all = next ? [...mine, ...next.text.split(/\s+/).filter(Boolean)] : mine;
    h.classList.add('on');
    dragging = true;
    const move = (ev) => {
      let t = end0 + (ev.clientX - x0) * secPerPx;
      if (S.audioPath) {
        // the voice sets the length: move the cut between this scene and the next
        t = Math.max(sc.start + MIN_SCENE, Math.min(next.end - MIN_SCENE, t));
        const c = Voice.near(C.filter((x) => x.t >= sc.start + MIN_SCENE && x.t <= next.end - MIN_SCENE), t);
        if (c) {
          t = c.t;
          const n = Math.max(1, Math.min(all.length - 1, mine.length + c.n - c0.n));
          sc.text = all.slice(0, n).join(' '); next.text = all.slice(n).join(' ') || next.text;
          for (const x of [sc, next]) { const el = $('sceneList').querySelector(`[data-id="${x.id}"] .text`); if (el) el.textContent = x.text; }
        }
        sc.end = t;
        next.start = t;
      } else {
        // typed text: this scene gets longer or shorter and everything after it moves
        t = Math.max(sc.start + MIN_SCENE, Math.min(sc.start + 30, t));
        const d = t - sc.end;
        sc.end = t;
        for (const x of S.scenes.slice(i + 1)) { x.start += d; x.end += d; }
        for (const c of later) { c.start += d; c.end += d; }
        if (cue) cue.end = t;
      }
      renderTimeline();
      $('trims').querySelector(`[data-i="${i}"]`)?.classList.add('on');
      seek(Math.min(sc.end - 0.05, total()));
    };
    const up = async () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      dragging = false;
      record(true);
      renderScenes();
      // finished scenes keep their drawing, reloaded for their new length
      syncEngine();
      // play from here starts on the first word of the scene, never on the tail of the one before
      if (S.audioPath && next) { S.selected = next.id; renderScenes(); seek(next.start + 0.01, true); }
    };
    // listen on the window: the handles are redrawn while dragging
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }
  function movePlayhead() {
    const T = total();
    $('playhead').style.left = T ? `${(S.t / T) * 100}%` : '0';
    $('playhead').hidden = !T;
    // when zoomed in, keep the playhead in view
    const box = $('tlScroll');
    if (T && zoom > 1 && !dragging && !scrubbing) {
      const x = (S.t / T) * $('timeline').offsetWidth;
      if (x < box.scrollLeft + 20 || x > box.scrollLeft + box.clientWidth - 40) box.scrollLeft = x - box.clientWidth * 0.2;
    }
  }

  // timeline zoom (buttons or Ctrl + wheel) and height (drag its top edge)
  let zoom = 1;
  let dragging = false;
  function setZoom(z, anchorX) {
    const box = $('tlScroll');
    const w0 = $('timeline').offsetWidth || 1;
    const ax = anchorX ?? Math.min(box.clientWidth, Math.max(0, (S.t / (total() || 1)) * w0 - box.scrollLeft));
    const at = (box.scrollLeft + ax) / w0;
    zoom = Math.max(1, Math.min(12, z));
    $('timeline').style.width = zoom * 100 + '%';
    box.scrollLeft = at * $('timeline').offsetWidth - ax;
    $('zoomOut').disabled = zoom <= 1;
    $('zoomIn').disabled = zoom >= 12;
  }
  $('zoomIn').onclick = () => setZoom(zoom * 1.5);
  $('zoomOut').onclick = () => setZoom(zoom / 1.5);
  $('tlScroll').addEventListener('wheel', (e) => {
    if (e.ctrlKey) { e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX - $('tlScroll').getBoundingClientRect().left); }
    else if (zoom > 1) { e.preventDefault(); $('tlScroll').scrollLeft += e.deltaY || e.deltaX; }
  }, { passive: false });
  function setTlHeight(h) {
    h = Math.round(Math.max(70, Math.min(window.innerHeight * 0.4, h)));
    $('timeline').style.height = h + 'px';
    return h;
  }
  try { const h = +localStorage.getItem('reels-tl-h'); if (h) setTlHeight(h); } catch { /* default height */ }
  $('tlResize').onpointerdown = (e) => {
    e.preventDefault();
    const y0 = e.clientY, h0 = $('timeline').offsetHeight;
    let h = h0;
    const move = (ev) => { h = setTlHeight(h0 + y0 - ev.clientY); };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      try { localStorage.setItem('reels-tl-h', h); } catch { /* ignore */ }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // ---------------- compositing ----------------
  function placeholder(ctx, W, H, sc) {
    const s = styleById(sc.style || S.styleId);
    const p = (s && s.palette && s.palette.length) ? s.palette : ['#1b1e29', '#3454e0'];
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, p[0]);
    g.addColorStop(1, p[Math.min(p.length - 1, 2)] || p[0]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  let capBox = null; // where the caption was last drawn on the preview (canvas px)
  function cueAt(t) { return S.cues.find((c) => t >= c.start && t < c.end); }
  function drawCaption(ctx, W, H, t) {
    if (!$('capToggle').checked) return null;
    if (editCue) return capBox; // the text box sits on top while editing
    return window.ReelCaptions.draw(ctx, W, H, t, cueAt(t), S.cap);
  }
  async function sceneFrame(sc, lt) {
    if (sc.status !== 'ready') return null;
    try { return await engine.frameAt(sc.id, lt); } catch (e) { console.error('frame', e); return null; }
  }
  /** draws the full frame at time t into ctx (W×H) */
  async function composeAt(ctx, W, H, t) {
    const i = Math.max(0, S.scenes.findIndex((s) => t >= s.start && t < s.end) === -1 ? S.scenes.length - 1 : S.scenes.findIndex((s) => t >= s.start && t < s.end));
    const sc = S.scenes[i];
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    if (!sc) return;
    const lt = t - sc.start;
    const prev = S.scenes[i - 1];
    const look = sc.style || S.styleId, fade = Math.min(SE.transTime(look), (sc.end - sc.start) * 0.4);
    const [cur, old] = await Promise.all([sceneFrame(sc, lt), prev && lt < fade ? sceneFrame(prev, prev.end - prev.start) : null]);
    const next = S.scenes[i + 1];
    if (next && engine.has(next.id) && lt > Math.min(0.8, (sc.end - sc.start) * 0.3)) engine.prepare(next.id);
    // each style changes scenes in its own way: tearing paper, a pan along the board, a glitch…
    if (cur && old) SE.transition(ctx, W, H, old, cur, lt / fade, look, i);
    else if (cur) ctx.drawImage(cur, 0, 0);
    else placeholder(ctx, W, H, sc);
    if (old) engine.done(old);
    if (cur) engine.done(cur);
    return drawCaption(ctx, W, H, t);
  }

  // keep the preview canvas inside the stage at the right aspect ratio
  function fitCanvas() {
    const wrap = $('canvasWrap');
    const { W, H } = dims();
    const k = Math.min(wrap.clientWidth / W, wrap.clientHeight / H);
    $('preview').style.width = Math.floor(W * k) + 'px';
    $('preview').style.height = Math.floor(H * k) + 'px';
  }
  new ResizeObserver(fitCanvas).observe($('canvasWrap'));


  // ---------------- captions panel ----------------
  function renderCapPanel() {
    const C = window.ReelCaptions;
    const showAll = $('capStyles').classList.contains('all');
    let list = C.STYLES;
    if (!showAll) { list = C.STYLES.slice(0, 5); const cur = C.STYLES.find((x) => x.id === S.cap.style); if (cur && !list.includes(cur)) list = [cur, ...list.slice(0, 4)]; }
    $('capName').textContent = (C.STYLES.find((x) => x.id === S.cap.style) || C.STYLES[0]).label;
    $('capMore').textContent = showAll ? 'أشكال أقل' : `كل الأشكال (${C.STYLES.length})`;
    const off = !$('capToggle').checked;
    $('capName').textContent = off ? 'بدون كلام' : $('capName').textContent;
    $('capStyles').innerHTML = `<button type="button" data-cap="none" class="rs-capnone ${off ? 'on' : ''}" title="بدون كلام على الشاشة"><svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/></svg><b>بدون كلام</b></button>` + list.map((st) => `<button type="button" data-cap="${st.id}" class="${!off && st.id === S.cap.style ? 'on' : ''}" title="${esc(st.label)}"><canvas width="360" height="150"></canvas><span>${esc(st.label)}</span></button>`).join('');
    $('capStyles').querySelector('[data-cap=none]').onclick = () => { $('capToggle').checked = false; renderCapPanel(); capSpace(); };
    $('capStyles').querySelectorAll('button:not([data-cap=none])').forEach((b) => {
      C.sample(b.querySelector('canvas'), b.dataset.cap);
      b.onclick = () => {
        $('capToggle').checked = true;
        const st = C.STYLES.find((x) => x.id === b.dataset.cap);
        S.cap.style = st.id;
        S.cap.font = st.font;
        S.cap.fill = '';
        S.cap.accent = '';
        saveCap();
        renderCapPanel();
        capSpace();
      };
    });
    $('capFont').innerHTML = C.FONTS.map((f) => `<option value="${esc(f.id)}" style="font-family:'${f.id}'">${esc(f.label)}</option>`).join('');
    $('capFont').value = S.cap.font;
    $('capSize').value = Math.round((S.cap.size || 1) * 100);
    const st = C.STYLES.find((x) => x.id === S.cap.style) || C.STYLES[0];
    $('capFill').value = S.cap.fill || (Array.isArray(st.fill) ? st.fill[0] : st.fill);
    $('capAccent').value = S.cap.accent || st.accent || '#ffe600';
  }
  $('capMore').onclick = () => { $('capStyles').classList.toggle('all'); renderCapPanel(); };
  $('capCustom').onclick = () => { $('capOpts').hidden = !$('capOpts').hidden; $('capCustom').classList.toggle('on', !$('capOpts').hidden); };
  $('prevScene').onclick = () => { const i = S.scenes.findIndex((x) => S.t >= x.start && S.t < x.end); const sc = S.scenes[Math.max(0, (i < 0 ? 0 : i) - (S.t - (S.scenes[i]?.start || 0) > 0.5 ? 0 : 1))]; if (sc) { S.selected = sc.id; renderScenes(); seek(sc.start + 0.01, true); } };
  $('nextScene').onclick = () => { const i = S.scenes.findIndex((x) => S.t >= x.start && S.t < x.end); const sc = S.scenes[Math.min(S.scenes.length - 1, i + 1)]; if (sc) { S.selected = sc.id; renderScenes(); seek(sc.start + 0.01, true); } };
  $('capFont').onchange = () => { S.cap.font = $('capFont').value; saveCap(); drawNow(); };
  $('capSize').oninput = () => { S.cap.size = +$('capSize').value / 100; saveCap(); drawNow(); };
  $('capFill').oninput = () => { S.cap.fill = $('capFill').value; saveCap(); drawNow(); };
  $('capAccent').oninput = () => { S.cap.accent = $('capAccent').value; saveCap(); drawNow(); };

  // ---------------- edit the caption right on the preview ----------------
  const cv = $('preview');
  function toCanvas(e) {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (cv.width / r.width), y: (e.clientY - r.top) * (cv.height / r.height), r };
  }
  const inCap = (p) => capBox && p.x >= capBox.x && p.x <= capBox.x + capBox.w && p.y >= capBox.y && p.y <= capBox.y + capBox.h;
  let drag = null;
  cv.addEventListener('mousemove', (e) => {
    const p = toCanvas(e);
    if (drag) {
      const dy = p.y - drag.y0;
      if (Math.abs(dy) > 4) drag.moved = true;
      if (drag.moved) { S.cap.y = Math.max(0.08, Math.min(0.95, drag.cap0 + dy / cv.height)); drawNow(); }
      return;
    }
    cv.classList.toggle('cap-hover', inCap(p));
  });
  cv.addEventListener('mousedown', (e) => {
    const p = toCanvas(e);
    if (!inCap(p)) return;
    e.preventDefault();
    const { H } = dims();
    drag = { y0: p.y, cap0: S.cap.y ?? (capBox.y + capBox.h / 2) / H, moved: false };
  });
  window.addEventListener('mouseup', (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.moved) { saveCap(); capSpace(); return; }
    openCapEdit();
  });
  cv.addEventListener('wheel', (e) => {
    if (!inCap(toCanvas(e))) return;
    e.preventDefault();
    S.cap.size = Math.max(0.6, Math.min(1.8, (S.cap.size || 1) * (e.deltaY < 0 ? 1.06 : 0.94)));
    $('capSize').value = Math.round(S.cap.size * 100);
    saveCap();
    drawNow();
  }, { passive: false });

  let editCue = null;
  function openCapEdit() {
    const cue = cueAt(viewT());
    if (!cue || !capBox) return;
    stop();
    editCue = cue;
    const r = cv.getBoundingClientRect();
    const wr = $('canvasWrap').getBoundingClientRect();
    const k = r.width / cv.width;
    const ta = $('capEdit');
    ta.value = cue.text;
    ta.style.left = r.left - wr.left + capBox.x * k + 'px';
    ta.style.top = r.top - wr.top + capBox.y * k + 'px';
    ta.style.width = Math.max(160, capBox.w * k) + 'px';
    ta.style.height = Math.max(44, capBox.h * k) + 'px';
    const { W, H } = dims();
    ta.style.fontSize = Math.max(13, Math.round(Math.min(W, H) * 0.058 * (S.cap.size || 1) * k * 0.9)) + 'px';
    ta.style.fontFamily = `'${S.cap.font}', Cairo, sans-serif`;
    ta.hidden = false;
    ta.focus();
    ta.select();
  }
  function closeCapEdit(save) {
    const ta = $('capEdit');
    if (ta.hidden) return;
    if (save && editCue) {
      const v = ta.value.replace(/\s+/g, ' ').trim();
      if (v) {
        editCue.text = v;
        // in typed mode the caption and the scene line are the same text
        const sc = S.scenes.find((x) => Math.abs(x.start - editCue.start) < 0.01 && Math.abs(x.end - editCue.end) < 0.01);
        if (sc && S.voice === 'text') { sc.text = v; renderScene(sc); }
      }
    }
    ta.hidden = true;
    editCue = null;
    drawNow();
  }
  $('capEdit').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); closeCapEdit(true); }
    if (e.key === 'Escape') { e.preventDefault(); closeCapEdit(false); }
  });
  $('capEdit').addEventListener('blur', () => closeCapEdit(true));

  // ---------------- add / delete / retext scenes ----------------
  function shiftAfter(t, d) {
    for (const sc of S.scenes) if (sc.start >= t - 1e-6) { sc.start += d; sc.end += d; }
    for (const c of S.cues) if (c.start >= t - 1e-6) { c.start += d; c.end += d; }
  }
  $('addScene').onclick = () => {
    if (!S.scenes.length) return;
    const cur = S.scenes.find((x) => x.id === S.selected) || S.scenes[S.scenes.length - 1];
    const i = S.scenes.indexOf(cur);
    let ns;
    if (S.audioPath) {
      // the voice fixes the timing: split the chosen scene in two at the playhead (or its middle)
      let at = S.t > cur.start + 0.8 && S.t < cur.end - 0.8 ? S.t : (cur.start + cur.end) / 2;
      if (cur.end - cur.start < 1.6) { $('sideErr').textContent = 'المشهد ده قصير جدًا على التقسيم.'; return; }
      const words = cur.text.split(/\s+/), C = Voice.cuts(S.cues, S.loud), c = Voice.near(C.filter((x) => x.t > cur.start + 0.6 && x.t < cur.end - 0.6), at), c0 = Voice.near(C, cur.start);
      if (c) at = c.t;
      const cut = c ? Math.max(1, Math.min(words.length - 1, c.n - (i ? c0.n : 0))) : Math.max(1, Math.round(words.length * (at - cur.start) / (cur.end - cur.start)));
      ns = { id: 'sc' + ++seq, start: at, end: cur.end, text: words.slice(cut).join(' ') || cur.text, style: cur.style, idea: '', status: 'idle', code: '', error: '', thumb: '' };
      cur.end = at;
      cur.text = words.slice(0, cut).join(' ') || cur.text;
    } else {
      const d = 3;
      const at = cur.end;
      shiftAfter(at, d);
      ns = { id: 'sc' + ++seq, start: at, end: at + d, text: 'مشهد جديد — اكتبي كلامه', style: cur.style, idea: '', status: 'idle', code: '', error: '', thumb: '' };
      S.cues.push({ start: at, end: at + d, text: ns.text });
      S.cues.sort((a, b) => a.start - b.start);
      $('lines').value = [...S.scenes.slice(0, i + 1), ns, ...S.scenes.slice(i + 1)].map((x) => x.text).join('\n');
    }
    S.scenes.splice(i + 1, 0, ns);
    S.selected = ns.id;
    renderScenes();
    seek(ns.start + 0.01, true);
    const el = $('sceneList').querySelector(`[data-id="${ns.id}"]`);
    if (el) { el.scrollIntoView({ block: 'nearest' }); editSceneText(ns); }
  };
  function deleteScene(sc) {
    const i = S.scenes.indexOf(sc);
    if (i < 0) return;
    engine.unload(sc.id);
    if (S.audioPath) {
      // keep the voice continuous: the neighbour takes over the time
      const prev = S.scenes[i - 1], next = S.scenes[i + 1];
      if (prev) prev.end = sc.end; else if (next) next.start = sc.start;
    } else {
      const d = sc.end - sc.start;
      S.cues = S.cues.filter((c) => !(c.start >= sc.start - 1e-6 && c.end <= sc.end + 1e-6));
      shiftAfter(sc.end, -d);
    }
    S.scenes.splice(i, 1);
    if (S.voice === 'text') $('lines').value = S.scenes.map((x) => x.text).join('\n');
    S.selected = S.scenes[Math.max(0, i - 1)]?.id || null;
    S.t = Math.min(S.t, total());
    renderScenes();
    drawNow();
  }
  function editSceneText(sc) {
    const el = $('sceneList').querySelector(`[data-id="${sc.id}"] .text`);
    if (!el) return;
    el.contentEditable = 'true';
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    const done = (save) => {
      el.contentEditable = 'false';
      el.onblur = el.onkeydown = null;
      const v = el.textContent.replace(/\s+/g, ' ').trim();
      if (save && v && v !== sc.text) {
        if (!S.audioPath) {
          const cue = S.cues.find((c) => Math.abs(c.start - sc.start) < 0.01);
          if (cue) cue.text = v;
          $('lines').value = S.scenes.map((x) => (x === sc ? v : x.text)).join('\n');
        }
        sc.text = v;
        if (sc.status === 'ready') { sc.note = ''; const { W, H } = dims(); mount(sc, sc.code, W, H, sc.end - sc.start, true); }
      }
      renderScene(sc);
      drawNow();
    };
    el.onblur = () => done(true);
    el.onkeydown = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); el.blur(); }
      if (e.key === 'Escape') { e.preventDefault(); done(false); }
    };
  }

  // ---------------- what is drawn in a scene ----------------
  const LAY = { hero: 'رسمة كبيرة', pair: 'سبب ونتيجة', versus: 'مقارنة', split: 'قبل وبعد', morph: 'بيتحوّل', list: 'نقط', steps: 'خطوات', stack: 'هرم', time: 'مراحل', loop: 'دايرة', sum: 'جمع', orbit: 'حوالين فكرة', number: 'رقم', donut: 'نسبة', bars: 'أعمدة', line: 'منحنى', grow: 'بيكبر', scale: 'ميزان', race: 'سباق', swarm: 'كتير', rain: 'مطر', wrong: 'غلط', right: 'صح', question: 'سؤال', story: 'شخص بيحكي', chat: 'محادثة', phone: 'موبايل', map: 'خريطة', zoom: 'عدسة', quote: 'جملة', kinetic: 'كلام متحرك', cta: 'ختام' };
  const MOVES = { '': 'حركة تلقائية', still: 'ثابت', float: 'يطفو', shake: 'يهتز', bounce: 'ينط', spin: 'يلف', pulse: 'ينبض', shine: 'يلمع', ring: 'يرن', fly: 'يطير', drive: 'يمشي', launch: 'ينطلق', walk: 'ماشي', run: 'بيجري', talk: 'بيتكلم', think: 'بيفكر', cheer: 'فرحان', sad: 'زعلان', angry: 'متعصب', point: 'بيشاور', scared: 'خايف' };
  const pic = (id) => { const e = SE.DATA.art[id]; if (!e) return ''; const s = e[0] ? 0 : 1, b = s ? 32 : 128; return `<svg viewBox="0 0 ${b} ${b}" aria-hidden="true">${e[s]}</svg>`; };
  const FREE_P = { '': 'تلقائي', idle: 'واقف', walk: 'ماشي', run: 'بيجري', talk: 'بيتكلم', think: 'بيفكر', point: 'بيشاور', hold: 'ماسك حاجة', give: 'بيدّي', hug: 'حاضن', carry: 'شايل', read: 'بيقرا', pray: 'بيدعي', kneel: 'نازل على ركبته', sit: 'قاعد', wave: 'بيسلّم', cheer: 'فرحان', open: 'فاتح إيديه', sad: 'زعلان', cry: 'بيعيط', angry: 'متعصب', scared: 'خايف', push: 'بيزق' };
  const FREE_T = { '': 'تلقائي', still: 'ثابت', float: 'يطفو', beat: 'ينبض', shine: 'يلمع', grow: 'يكبر', sway: 'يتمايل', spin: 'يلف', shake: 'يهتز', bounce: 'ينط', fly: 'يطير', rise: 'يطلع', fall: 'يقع', flicker: 'يولّع' };
  const ED = { sc: null, plan: null, t0: 0, run: 0, sel: null };
  function openDraw(sc, now) {
    const plan = now || planOf(sc);
    if (!plan) return;
    stop();
    ED.sc = sc;
    ED.plan = JSON.parse(JSON.stringify(plan));
    $('dNum').textContent = S.scenes.indexOf(sc) + 1;
    $('dTitle').value = plan.title || '';
    $('dLabels').value = (plan.labels || []).join('\n');
    $('dValue').value = plan.num ? `${plan.num.v}${plan.num.suf || ''}` : '';
    $('dData').value = (plan.data || []).map((d) => `${d.l}: ${d.v}${d.suf || ''}`).join('\n');
    $('dSearch').value = '';
    ED.sel = null;
    $('dLayouts').innerHTML = [...(plan.things ? [['free', 'تكوين المخرج الذكي']] : []), ...Object.entries(LAY)].map(([k, v]) => `<button type="button" data-lay="${k}">${v}</button>`).join('');
    $('dLayouts').onclick = (e) => { const k = e.target.dataset.lay; if (k) { ED.plan.layout = k; drawEdit(); } };
    $('drawModal').hidden = false;
    searchPics();
    drawEdit();
  }
  /** shows the edited plan: the form, then the moving preview */
  function drawEdit() {
    const p = ED.plan;
    $('dLayouts').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.lay === p.layout));
    const words = String(p.title || '').split(/\s+/).filter(Boolean);
    $('dKey').innerHTML = words.map((w) => `<option${w === p.key ? ' selected' : ''}>${esc(w)}</option>`).join('');
    if (p.layout === 'free') { freePics(p); editSoon(); return; }
    $('dPics').innerHTML = p.draw.map((d, i) => `<div class="rs-pic" data-i="${i}"><span>${pic(d.id)}</span><input value="${esc(d.label || '')}" placeholder="كلمة تحتها" maxlength="30"><select>${Object.entries(MOVES).map(([k, v]) => `<option value="${k}"${(d.act || '') === k ? ' selected' : ''}>${v}</option>`).join('')}</select><button type="button" title="شيل الرسمة">✕</button></div>`).join('') || '<p class="rs-hint">اختاري رسمة من تحت.</p>';
    $('dPics').querySelectorAll('.rs-pic').forEach((el) => {
      const d = p.draw[+el.dataset.i];
      el.querySelector('input').oninput = (e) => { d.label = e.target.value.trim(); editSoon(); };
      el.querySelector('select').onchange = (e) => { d.act = e.target.value || null; editSoon(); };
      el.querySelector('button').onclick = () => { p.draw.splice(+el.dataset.i, 1); drawEdit(); };
    });
    editSoon();
  }
  /** the things of a director's scene: who they are, what they do, and swapping one for another drawing */
  function freePics(p) {
    const rows = []; p.things.forEach((t, i) => { if (!t.id) return; rows.push([t, i, false]); if (t.b && t.b.id) rows.push([t, i, true]); });
    const at = (r) => `${r[1]}${r[2] ? 'b' : ''}`;
    $('dPics').innerHTML = rows.map((r) => { const [t, , b] = r, q = b ? t.b : t, M = (b ? q.person : t.person) ? FREE_P : FREE_T; return `<div class="rs-pic ${ED.sel === at(r) ? 'sel' : ''}" data-r="${at(r)}"><span class="swap" title="دوسي هنا واختاري رسمة تانية من تحت">${pic(q.id)}</span>${b ? '<span class="into">بيتحوّل إلى</span>' : `<input value="${esc(t.label || '')}" placeholder="كلمة تحتها" maxlength="24">`}<select>${Object.entries(M).map(([k, v]) => `<option value="${k}"${(q.act || '') === k ? ' selected' : ''}>${v}</option>`).join('')}</select><button type="button" title="شيل الرسمة">✕</button></div>`; }).join('') || '<p class="rs-hint">اختاري رسمة من تحت.</p>';
    $('dPics').querySelectorAll('.rs-pic').forEach((el, k) => {
      const [t, i, b] = rows[k], q = b ? t.b : t;
      el.querySelector('.swap').onclick = () => { ED.sel = ED.sel === at(rows[k]) ? null : at(rows[k]); freePics(p); };
      const inp = el.querySelector('input'); if (inp) inp.oninput = () => { const v = inp.value.trim(); if (v) t.label = v; else delete t.label; editSoon(); };
      el.querySelector('select').onchange = (e) => { q.act = e.target.value; editSoon(); };
      el.querySelector('button').onclick = () => { ED.sel = null; if (b) { delete t.b.id; delete t.b.person; delete t.b.role; } else dropThing(p, i); drawEdit(); };
    });
  }
  /** takes a thing off the stage, with the light that belonged to it; the others keep their links */
  function dropThing(p, i) {
    const gone = new Set([i]); p.things.forEach((t, k) => { if (t.of === i && t.shape) gone.add(k); });
    const to = new Map(); let n = 0; p.things.forEach((_, k) => { if (!gone.has(k)) to.set(k, n++); });
    p.things = p.things.filter((_, k) => !gone.has(k)); for (const t of p.things) for (const e of ['on', 'of']) if (t[e] !== undefined) { if (to.has(t[e])) t[e] = to.get(t[e]); else delete t[e]; }
  }
  /** a drawing from the grid: takes the place of the marked one, or a free place on the stage */
  function putThing(p, id) {
    const person = SE.isPerson(id);
    if (ED.sel !== null) { const t = p.things[parseInt(ED.sel, 10)], q = t && (/b$/.test(ED.sel) ? t.b : t); if (q) { q.id = id; if (q.person !== person && q.act) q.act = ''; q.person = person; delete q.role; } ED.sel = null; return; }
    if (p.things.filter((t) => t.id).length > 7) return; const s = person ? 56 : 24; let best = [-1, 50, 24];
    for (let x = 14; x <= 86; x += 8) for (let y = person ? 100 - s / 2 : 14; y <= (person ? 100 - s / 2 : 78); y += 8) { const d = Math.min(99, ...p.things.filter((t) => !t.shape).flatMap((t) => (t.b ? [t, { ...t, ...t.b }] : [t])).map((t) => Math.hypot((x - t.x) * 1.15, y - t.y) - t.s * 0.4)); if (d > best[0]) best = [d, x, y]; }
    p.things.push({ id, person, x: best[1], y: best[2], s, act: '', at: '', look: 0, g: person });
  }
  let editTimer = 0;
  const editSoon = () => { clearTimeout(editTimer); editTimer = setTimeout(editPreview, 180); };
  /** the plan as the form has it now, made safe */
  function editedPlan() {
    const p = ED.plan, sc = ED.sc, i = S.scenes.indexOf(sc);
    if (p.layout === 'free' && p.things && p.things.length) { const title = $('dTitle').value.trim(); return { ...p, title, key: title ? $('dKey').value : '', draw: p.things.filter((t) => t.id).slice(0, 5).map((t) => ({ id: t.id })) }; }
    const out = SE.plan.fix({ ...p, title: $('dTitle').value.trim() || p.title, key: $('dKey').value, labels: $('dLabels').value.split('\n').map((x) => x.trim()).filter(Boolean), num: $('dValue').value.trim() || null, data: $('dData').value.split('\n').map((x) => x.trim()).filter(Boolean) }, sc.text, i, S.scenes.length, '');
    const num = $('dValue').value.trim().match(/^([^\d-]*)(-?[\d.,٠-٩]+)\s*(.*)$/);
    if (num) { const v = parseFloat(num[2].replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/,/g, '')); if (isFinite(v)) out.num = { v, pre: num[1], suf: num[3] }; } else out.num = null;
    out.title = $('dTitle').value.trim() || out.title;
    if (p.draw.length) out.draw = p.draw;
    if (SE.LAYOUTS.includes(p.layout) && !(['number', 'donut'].includes(p.layout) && !out.num) && !(p.layout === 'bars' && !out.data)) out.layout = p.layout;
    return out;
  }
  async function editPreview() {
    if ($('drawModal').hidden || !ED.sc) return;
    const run = ++ED.run, sc = ED.sc, { W, H } = dims(), dur = Math.max(0.8, sc.end - sc.start);
    const cv2 = $('dPrev');
    cv2.width = W > H ? 480 : 270;
    cv2.height = W > H ? 270 : 480;
    const x = cv2.getContext('2d');
    x.imageSmoothingQuality = 'high';
    try { await engine.load('edit', specOf(sc, PLAN + JSON.stringify(editedPlan()), W, H, dur)); } catch (e) { console.error('edit', e); return; }
    const t0 = performance.now();
    const tick = async () => {
      if (run !== ED.run || $('drawModal').hidden) return;
      const t = ((performance.now() - t0) / 1000) % (dur + 0.8);
      try { const f = await engine.frameAt('edit', Math.min(t, dur)); x.drawImage(f, 0, 0, cv2.width, cv2.height); engine.done(f); } catch { return; }
      requestAnimationFrame(tick);
    };
    tick();
  }
  function searchPics() {
    const q = norm($('dSearch').value.trim()), W = SE.DATA.words, ids = Object.keys(W).filter((id) => SE.has(id));
    const seen = new Set(), hits = [];
    const add = (id) => { if (!seen.has(id)) { seen.add(id); hits.push(id); } };
    if (q) { const f = SE.plan.find(q); if (f) add(f.id); for (const id of ids) if (norm(W[id].join(' ')).includes(q)) add(id); } else { SE.plan.drawingsIn(ED.sc ? ED.sc.text : '', 6).forEach((d) => add(d.id)); ['money-bag', 'hourglass-not-done', 'light-bulb', 'bullseye', 'rocket', 'trophy', 'brain', 'mobile-phone', 'laptop', 'megaphone', 'red-heart', 'house', 'woman-teacher', 'man-office-worker', 'girl', 'boy', 'family', 'busts-in-silhouette', 'chart-increasing', 'chart-decreasing', 'spiral-calendar', 'alarm-clock', 'books', 'graduation-cap', 'health-worker', 'pill', 'hospital', 'hot-beverage', 'pot-of-food', 'automobile', 'airplane', 'globe-showing-europe-africa', 'pyramids', 'mosque', 'fanous', 'seedling', 'key', 'warning', 'cross-mark', 'check-mark-button', 'shopping-cart', 'package', 'handshake', 'briefcase'].forEach((id) => { if (SE.has(id)) add(id); }); }
    $('dGrid').innerHTML = hits.slice(0, 72).map((id) => `<button type="button" data-id="${id}" title="${esc(W[id][0] || W[id][2])}">${pic(id)}<small>${esc(W[id][0] || W[id][2])}</small></button>`).join('') || '<p class="rs-hint">مفيش رسمة بالاسم ده. جربي كلمة تانية بالعربي أو بالإنجليزي.</p>';
    $('dGrid').querySelectorAll('button').forEach((b) => (b.onclick = () => { if (ED.plan.layout === 'free') putThing(ED.plan, b.dataset.id); else { const D = ED.plan.draw; if (D.length > 4) D.pop(); D.push({ id: b.dataset.id }); } drawEdit(); }));
  }
  let picTimer = 0;
  $('dSearch').oninput = () => { clearTimeout(picTimer); picTimer = setTimeout(searchPics, 140); };
  $('dTitle').oninput = () => { ED.plan.title = $('dTitle').value; const w = ED.plan.title.split(/\s+/).filter(Boolean); $('dKey').innerHTML = w.map((x) => `<option${x === ED.plan.key ? ' selected' : ''}>${esc(x)}</option>`).join(''); editSoon(); };
  $('dKey').onchange = () => { ED.plan.key = $('dKey').value; editSoon(); };
  $('dLabels').oninput = $('dValue').oninput = $('dData').oninput = editSoon;
  $('dMore').onclick = async () => {
    const sc = ED.sc, b = $('dMore'), i = S.scenes.indexOf(sc);
    if (Smart.on()) {
      b.disabled = true; b.textContent = 'بيفكّر…';
      const p = (await direct([sc], ED.plan)).get(sc);
      b.disabled = false; b.textContent = 'اقتراح تاني';
      if (ED.sc !== sc || $('drawModal').hidden) return;
      if (p) { openDraw(sc, p); return; }
    }
    if (ED.plan.layout === 'free') return; // nothing better to offer now 
    ED.turn = (ED.turn || 0) + 1; ED.plan = SE.plan.another(sc.text, i, S.scenes.length, editedPlan(), '', ED.turn); drawEdit();
  };
  $('dSave').onclick = async () => { const sc = ED.sc, plan = editedPlan(); ED.run++; engine.unload('edit'); $('drawModal').hidden = true; if (!S.scenes.includes(sc)) return; record(true); working(sc, 'بنرسم المشهد…'); renderScene(sc); await place(sc, plan); sc.mine = true; };

  // ---------------- playback ----------------
  const pctx = $('preview').getContext('2d');
  // frames are composed off-screen and copied in one go, so the preview never flashes black while a frame is on its way
  const back = document.createElement('canvas');
  const bctx = back.getContext('2d');
  let drawing = false;
  let pendingDraw = false;
  // a scene that was only opened (not scrubbed or played) shows its finished picture: its first frame is still empty
  let poster = true;
  function viewT() {
    if (S.playing || !poster) return S.t;
    const sc = S.scenes.find((x) => S.t >= x.start && S.t < x.end);
    return sc && engine.has(sc.id) ? sc.start + (sc.end - sc.start) * 0.86 : S.t;
  }
  async function drawNow() {
    if (drawing) { pendingDraw = true; return; }
    drawing = true;
    try {
      const { W, H } = dims();
      if (back.width !== W || back.height !== H) { back.width = W; back.height = H; }
      capBox = await composeAt(bctx, W, H, viewT());
      pctx.drawImage(back, 0, 0);
    } finally {
      drawing = false;
      if (pendingDraw) { pendingDraw = false; drawNow(); }
    }
    updateTime();
  }
  function updateTime() {
    $('timeLbl').textContent = `${fmt(S.t)} / ${fmt(total())}`;
    movePlayhead();
    const cur = S.scenes.find((x) => S.t >= x.start && S.t < x.end);
    if (cur && cur.id !== S.selected && S.playing) { S.selected = cur.id; renderScenes(); }
    if (!scrubbing) $('scrub').value = total() ? Math.round((S.t / total()) * 1000) : 0;
  }
  let clock0 = 0;
  let t0 = 0;
  function loop() {
    if (!S.playing) return;
    const audio = $('audio');
    S.t = S.audioPath && !audio.paused ? audio.currentTime : t0 + (performance.now() - clock0) / 1000;
    if (S.t >= total()) { stop(); S.t = 0; poster = true; drawNow(); return; }
    if (!drawing) drawNow();
    requestAnimationFrame(loop);
  }
  function play() {
    if (!S.scenes.length) return;
    poster = false;
    S.playing = true;
    $('playBtn').innerHTML = '<svg class="icon" viewBox="0 0 24 24"><path d="M8 6h3v12H8zM14 6h3v12h-3z"/></svg>';
    t0 = S.t;
    clock0 = performance.now();
    if (S.audioPath) { const a = $('audio'); a.currentTime = S.t; a.play().catch(() => {}); }
    requestAnimationFrame(loop);
  }
  function stop() {
    S.playing = false;
    $('audio').pause();
    $('playBtn').innerHTML = '<svg class="icon" viewBox="0 0 24 24"><path d="m9 6 9 6-9 6V6Z"/></svg>';
  }
  function seek(t, still) {
    S.t = Math.max(0, Math.min(total(), t));
    poster = !!still;
    if (S.playing) { t0 = S.t; clock0 = performance.now(); if (S.audioPath) $('audio').currentTime = S.t; }
    drawNow();
  }
  $('playBtn').onclick = () => (S.playing ? stop() : play());
  let scrubbing = false;
  $('scrub').oninput = () => { scrubbing = true; seek((+$('scrub').value / 1000) * total()); };
  $('scrub').onchange = () => { scrubbing = false; };
  $('capToggle').onchange = () => { renderCapPanel(); capSpace(); };
  /** with the captions off, the drawing may use their place too */
  function capSpace() {
    const { W, H } = dims();
    for (const sc of S.scenes) if (sc.status === 'ready' && engine.has(sc.id) && engine.specs.get(sc.id).captions !== capAt(W, H)) mount(sc, sc.code, W, H, sc.end - sc.start, true);
    drawNow();
  }
  window.addEventListener('keydown', (e) => {
    const a = document.activeElement;
    // typing a space in any text (inputs, the caption box, a scene being edited) must stay a space
    if (e.code !== 'Space' || /INPUT|TEXTAREA|SELECT|BUTTON/.test(a.tagName) || a.isContentEditable || e.target.isContentEditable) return;
    e.preventDefault();
    S.playing ? stop() : play();
  });

  // ---------------- export ----------------
  let cancelExport = false;
  $('exportBtn').onclick = async () => {
    const notReady = S.scenes.filter((s) => s.status !== 'ready').length;
    stop();
    const { W, H } = dims();
    const dur = total();
    cancelExport = false;
    $('exportModal').hidden = false;
    $('exTitle').textContent = 'جاري التصدير…';
    $('exShow').hidden = true;
    $('exCancel').textContent = 'إلغاء';
    $('exNote').textContent = notReady ? `تنبيه: ${notReady} مشهد مش جاهز وهيظهر كخلفية لونية.` : '';
    const setP = (p) => { $('exBar').style.width = Math.round(p * 100) + '%'; $('exPct').textContent = Math.round(p * 100) + '%'; };
    setP(0);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');
    try {
      await api.reelsExportBegin({ W, H, fps: FPS, audioPath: S.audioPath, audioStart: 0, duration: dur });
      const frames = Math.ceil(dur * FPS);
      for (let f = 0; f < frames; f++) {
        if (cancelExport) throw new Error('cancelled');
        await composeAt(ctx, W, H, f / FPS);
        const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.93));
        await api.reelsExportFrame(await blob.arrayBuffer());
        if (f % 5 === 0) setP(f / frames);
      }
      setP(1);
      $('exTitle').textContent = 'بنجهّز الملف…';
      const res = await api.reelsExportEnd();
      $('exTitle').textContent = 'الفيديو جاهز';
      $('exNote').textContent = res.path;
      $('exShow').hidden = false;
      $('exShow').onclick = () => api.reelsShowFile(res.path);
      $('exCancel').textContent = 'إغلاق';
    } catch (e) {
      await api.reelsExportCancel();
      if (/cancelled/.test(String(e.message))) { $('exportModal').hidden = true; return; }
      $('exTitle').textContent = 'التصدير فشل';
      $('exNote').textContent = errText(e);
      $('exCancel').textContent = 'إغلاق';
    }
  };
  $('exCancel').onclick = () => {
    if ($('exCancel').textContent === 'إلغاء') cancelExport = true;
    else $('exportModal').hidden = true;
  };

  // ---------------- undo / redo ----------------
  // Every settled change is one step. The first drawing of a scene is not a step: it is written into
  // the older steps too, so undoing a text edit never throws away a scene that took minutes to make.
  const hist = { past: [], future: [], now: null, key: '', seen: '' };
  const HIST_MAX = 80;
  /** a scene as it stands without the generation running on it */
  function settled(x) {
    const { prev, ...o } = x;
    if (x.status === 'work') Object.assign(o, prev && prev.status !== 'work' ? prev : { status: 'idle' });
    return { ...o, note: '' };
  }
  function state() {
    return {
      voice: S.voice, lines: $('lines').value, audioPath: S.audioPath, audioDur: S.audioDur,
      audioName: $('audioName').textContent, audioMeta: $('audioMeta').textContent,
      cues: S.cues.map((c) => ({ ...c })), fitted: !!S.fitted, styleId: S.styleId, aspect: S.aspect, selected: S.selected,
      capOn: $('capToggle').checked, cap: { ...S.cap }, scenes: S.scenes.map(settled),
    };
  }
  const keyOf = (s) => JSON.stringify([s.lines, s.audioPath, s.cues, s.styleId, s.aspect, s.capOn, s.cap,
    s.scenes.map((x) => [x.id, x.start, x.end, x.text, x.style || s.styleId, x.idea, x.status === 'ready' ? x.code : ''])]);
  function histButtons() {
    $('undoBtn').disabled = !hist.past.length;
    $('redoBtn').disabled = !hist.future.length;
  }
  /** notes a change; without `force` it waits until the change has settled (typing, sliders) */
  function record(force) {
    if (!hist.now || dragging || S.busy) return;
    const s = state(), k = keyOf(s);
    if (k === hist.key) { hist.now = s; hist.seen = k; return; }
    if (!force && k !== hist.seen) { hist.seen = k; return; }
    hist.past.push(hist.now);
    if (hist.past.length > HIST_MAX) hist.past.shift();
    hist.future.length = 0; // same array: undo/redo hold a reference to it
    hist.now = s;
    hist.key = hist.seen = k;
    histButtons();
  }
  function startHistory() {
    hist.now = state();
    hist.key = hist.seen = keyOf(hist.now);
    histButtons();
    setInterval(record, 400);
  }
  function fillHistory(sc) {
    if (!hist.now) return;
    for (const s of [...hist.past, hist.now, ...hist.future]) {
      const x = s.scenes.find((y) => y.id === sc.id);
      if (x && x.status !== 'ready' && s.aspect === S.aspect) Object.assign(x, { status: 'ready', code: sc.code, thumb: sc.thumb, style: sc.style, error: '' });
    }
    hist.key = hist.seen = keyOf(hist.now);
  }
  let syncing = Promise.resolve();
  /** makes the engine hold the finished scenes at their current plan, length and frame shape */
  function syncEngine() {
    syncing = syncing.then(async () => {
      const { W, H } = dims();
      for (const x of [...S.scenes]) {
        if (x.status !== 'ready' || !x.code || !S.scenes.includes(x)) continue;
        const l = engine.specs.get(x.id), d = x.end - x.start;
        if (l && l.code === x.code && l.W === W && l.H === H && Math.abs(l.dur - d) < 0.001 && l.style === (x.style || S.styleId) && l.captions === capAt(W, H)) continue;
        try { await mount(x, x.code, W, H, d, true); } catch { x.status = 'idle'; renderScene(x); }
      }
      drawNow();
    }).catch(() => {});
    return syncing;
  }
  function apply(st) {
    stop();
    const live = new Map(S.scenes.map((x) => [x.id, x]));
    S.scenes = st.scenes.map((x) => {
      const o = live.get(x.id);
      if (!o) return { ...x };
      live.delete(x.id);
      if (o.status === 'work') {
        // still being drawn: take back the text and timing, let the drawing finish
        const { status, code, thumb, error, note, ...rest } = x;
        o.prev = { status, code, thumb, error };
        return Object.assign(o, rest);
      }
      return Object.assign(o, x);
    });
    for (const id of live.keys()) engine.unload(id);
    S.voice = st.voice;
    document.querySelectorAll('[data-voice]').forEach((x) => x.classList.toggle('on', x.dataset.voice === S.voice));
    $('voiceAudio').hidden = S.voice !== 'audio';
    $('voiceText').hidden = S.voice !== 'text';
    $('lines').value = st.lines;
    S.cues = st.cues.map((c) => ({ ...c }));
    S.fitted = !!st.fitted;
    scriptState();
    S.styleId = st.styleId;
    setStyleCard();
    if (S.aspect !== st.aspect) {
      S.aspect = st.aspect;
      document.querySelectorAll('[data-aspect]').forEach((x) => x.classList.toggle('on', x.dataset.aspect === S.aspect));
      const { W, H } = dims();
      $('preview').width = W;
      $('preview').height = H;
      fitCanvas();
    }
    if (S.audioPath !== st.audioPath) {
      S.audioPath = st.audioPath;
      if (st.audioPath) { $('audio').src = toFileUrl(st.audioPath); drawWave(st.audioPath); }
      else { $('audio').removeAttribute('src'); $('wave').hidden = true; }
      $('whOpts').hidden = !!st.audioPath;
    }
    S.audioDur = st.audioDur;
    $('audioName').textContent = st.audioName;
    $('audioMeta').textContent = st.audioMeta;
    $('capToggle').checked = st.capOn;
    S.cap = { ...st.cap };
    saveCap();
    renderCapPanel();
    S.selected = S.scenes.some((x) => x.id === st.selected) ? st.selected : S.scenes[0]?.id || null;
    $('sideErr').textContent = '';
    renderScenes();
    seek(Math.min(S.t, total()), poster);
    syncEngine();
  }
  function travel(from, to) {
    if (S.busy || dragging) return;
    record(true); // a change made a moment ago is a step of its own
    if (!from.length) return;
    to.push(hist.now);
    hist.now = from.pop();
    apply(hist.now);
    hist.now = state();
    hist.key = hist.seen = keyOf(hist.now);
    histButtons();
  }
  const undo = () => travel(hist.past, hist.future);
  const redo = () => travel(hist.future, hist.past);
  $('undoBtn').onclick = undo;
  $('redoBtn').onclick = redo;
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const a = document.activeElement;
    // text fields keep their own undo; e.code so it also works on an Arabic keyboard
    if (/TEXTAREA/.test(a.tagName) || (a.tagName === 'INPUT' && !/range|checkbox|color/.test(a.type)) || a.isContentEditable) return;
    if (document.querySelector('.rs-modal:not([hidden])')) return;
    if (e.code === 'KeyZ') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (e.code === 'KeyY') { e.preventDefault(); redo(); }
  });

  // ---------------- the project survives switching sections; only «مشروع جديد» clears it ----------------
  const PKEY = 'reels-project';
  let lastSaved = '';
  function snapshot() {
    return JSON.stringify({
      v: 1, voice: S.voice, lines: $('lines').value, audioPath: S.audioPath, audioDur: S.audioDur,
      audioName: $('audioName').textContent, audioMeta: $('audioMeta').textContent,
      cues: S.cues, fitted: !!S.fitted, script: $('scriptText').value, styleId: S.styleId, aspect: S.aspect, selected: S.selected, t: S.t, seq, capOn: $('capToggle').checked,
      scenes: S.scenes.map(settled),
    });
  }
  function saveProject() {
    try {
      const snap = snapshot();
      if (snap === lastSaved) return;
      localStorage.setItem(PKEY, snap);
      lastSaved = snap;
    } catch { /* storage full: keep working, nothing to do */ }
  }
  setInterval(saveProject, 1500);
  window.addEventListener('pagehide', saveProject);
  window.addEventListener('beforeunload', saveProject);

  async function restoreProject() {
    let p;
    try { p = JSON.parse(localStorage.getItem(PKEY) || 'null'); } catch { p = null; }
    if (!p || p.v !== 1) return;
    S.voice = p.voice || 'audio';
    document.querySelectorAll('[data-voice]').forEach((x) => x.classList.toggle('on', x.dataset.voice === S.voice));
    $('voiceAudio').hidden = S.voice !== 'audio';
    $('voiceText').hidden = S.voice !== 'text';
    $('lines').value = p.lines || '';
    S.cues = p.cues || [];
    S.fitted = !!p.fitted;
    $('scriptText').value = p.script || '';
    scriptState();
    S.styleId = SE.style(p.styleId) && styleById(p.styleId) ? p.styleId : null;
    setStyleCard();
    if (p.aspect && p.aspect !== S.aspect) {
      S.aspect = p.aspect;
      document.querySelectorAll('[data-aspect]').forEach((x) => x.classList.toggle('on', x.dataset.aspect === S.aspect));
      const { W, H } = dims();
      $('preview').width = W;
      $('preview').height = H;
      fitCanvas();
    }
    if (p.capOn === false) $('capToggle').checked = false;
    if (p.audioPath) {
      S.audioPath = p.audioPath;
      S.audioDur = p.audioDur || 0;
      $('audio').src = toFileUrl(p.audioPath);
      $('audioName').textContent = p.audioName || '';
      $('audioMeta').textContent = p.audioMeta || '';
      $('whOpts').hidden = true;
      drawWave(p.audioPath);
    }
    seq = Math.max(seq, p.seq || 0);
    S.scenes = p.scenes || [];
    // scenes from versions before the drawing engine, or in a style that is hidden now, are drawn again
    let old = 0;
    for (const x of S.scenes) {
      if (x.style && !styleById(x.style)) { x.style = S.styleId; if (x.status === 'ready') { x.status = 'idle'; old++; } }
      if (x.code && !isPlan(x.code)) { x.code = ''; x.thumb = ''; if (x.status === 'ready') { x.status = 'idle'; old++; } }
    }
    if (old) $('sideInfo').textContent = 'المشاهد دي من نسخة أقدم. اختاري ستايل ودوسي «ولّدي المشاهد» عشان تترسم من جديد.';
    S.selected = p.selected || S.scenes[0]?.id || null;
    S.t = Math.min(p.t || 0, total());
    lastSaved = localStorage.getItem(PKEY);
    renderScenes();
    renderCapPanel();
    // put the finished scenes back into the engine
    const { W, H } = dims();
    await Promise.all(S.scenes.filter((x) => x.status === 'ready' && x.code).map(async (x) => {
      try { await mount(x, x.code, W, H, x.end - x.start, true); }
      catch { x.status = 'idle'; renderScene(x); }
    }));
    drawNow();
  }

  $('newProject').onclick = () => {
    if (S.scenes.length && !confirm('تبدأي مشروع جديد؟ المشاهد الحالية هتتمسح.')) return;
    stop();
    for (const sc of S.scenes) engine.unload(sc.id);
    localStorage.removeItem(PKEY);
    lastSaved = '';
    S.scenes = []; S.cues = []; S.audioPath = null; S.audioDur = 0; S.t = 0; S.selected = null;
    $('audio').removeAttribute('src');
    $('lines').value = '';
    $('audioName').textContent = 'اختاري ملف صوت أو فيديو';
    $('audioMeta').textContent = 'هيتفرّغ ويتقسّم مشاهد على جهازك';
    $('wave').hidden = true;
    $('whOpts').hidden = false;
    S.fitted = false; S.loud = null;
    $('scriptText').value = ''; $('scriptBox').hidden = true; scriptMsg(''); scriptState();
    $('sideErr').textContent = '';
    $('sideInfo').textContent = '';
    renderScenes();
    drawNow();
  };

  // ---------------- start ----------------
  (async () => {
    await document.fonts.load('800 40px Cairo').catch(() => {});
    await window.ReelCaptions.loadFonts();
    renderCapPanel();
    await loadStyles();
    setStyleCard();
    renderScenes();
    await restoreProject();
    startHistory();
    drawNow();
  })();
})();
