/* Splitora Reels studio: voice → sentences → one AI-written scene per sentence → preview → MP4. */
(() => {
  const $ = (id) => document.getElementById(id);
  const api = window.splitora;
  const sandbox = new window.SceneSandbox($('sandbox'));

  const FPS = 30;
  const FADE = 0.4; // crossfade between scenes (s)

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
    ai: null,
    playing: false,
    t: 0,
    selected: null,
    busy: false,
  };
  const dims = () => (S.aspect === '16:9' ? { W: 1920, H: 1080 } : { W: 1080, H: 1920 });
  const total = () => (S.scenes.length ? S.scenes[S.scenes.length - 1].end : 0);
  const fmt = (s) => { s = Math.max(0, s || 0); const m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; };
  const styleById = (id) => S.styles.find((s) => s.id === id);
  const styleName = (s) => (s ? s.name_ar || s.name : '');
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function toFileUrl(p) { let s = String(p).replace(/\\/g, '/'); if (!s.startsWith('/')) s = '/' + s; return 'file://' + encodeURI(s); }

  const ERR = {
    E_NO_KEY: 'اضبطي مفتاح الذكاء الاصطناعي الأول (الزرار اللي فوق).',
    E_NO_MODEL: 'اختاري موديل من إعدادات الذكاء الاصطناعي.',
    E_TEXT_MODEL: 'الموديل المختار مش بيكتب نص (زي موديلات الصوت أو الصور). افتحي الإعدادات واختاري موديل نصي زي Pro أو Flash.',
    E_NETWORK: 'مفيش اتصال بالإنترنت أو الشركة مش بترد.',
    E_TIMEOUT: 'الشركة اتأخرت في الرد. جربي تاني أو موديل أسرع.',
    E_NO_CODE: 'الموديل ما رجّعش كود مشهد. جربي «توليد» تاني.',
    E_EMPTY: 'الموديل رجّع رد فاضي (غالبًا خلص الحد المسموح للرد). جربي تاني.',
    E_BLOCKED: 'الشركة رفضت الطلب لأسباب الأمان. جربي تعديل الجملة أو «فكرة بصرية».',
    E_BAD_STYLE: 'الستايل ده مش موجود.',
    E_LICENSE_LOCKED: 'انتهت الفترة التجريبية. فعّلي الاشتراك من شاشة Splitora الرئيسية.',
    E_NO_WHISPER: 'مكوّن التفريغ الصوتي مش موجود في النسخة دي.',
    E_DOWNLOAD_FAILED: 'فشل تحميل موديل التفريغ. اتأكدي من النت.',
    E_NO_OUTPUT: 'التفريغ ما طلّعش كلام. جربي ملف صوته أوضح.',
  };
  function errText(e) {
    const m = String((e && e.message) || e).replace(/^Error:\s*/, '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    const code = m.split(/[ :]/)[0];
    if (ERR[code]) return ERR[code];
    const pm = m.match(/^E_PROVIDER (\d+): ([\s\S]*)/);
    if (pm) {
      const st = +pm[1];
      if (st === 401 || st === 403) return `الشركة رفضت الطلب (${st}). رسالتها: ${pm[2].slice(0, 220)}`;
      if (st === 429) return 'وصلتي لحد الاستخدام عند الشركة (أو الرصيد خلص). استني شوية أو غيّري الموديل.';
      if (st === 404) return 'الموديل ده مش متاح لحسابك. اختاري موديل تاني.';
      return `الشركة رجّعت خطأ ${st}: ${pm[2].slice(0, 160)}`;
    }
    return m.slice(0, 300) || 'حصل خطأ غير معروف. جربي تاني أو موديل تاني.';
  }

  // ---------------- AI settings ----------------
  async function refreshAi() {
    S.ai = await api.reelsAiGet();
    const ok = S.ai.hasKey && S.ai.model;
    $('aiChip').classList.toggle('ok', !!ok);
    $('aiChipText').textContent = ok ? `${S.ai.providers[S.ai.provider].label} · ${S.ai.model}` : S.ai.hasKey ? 'اختاري موديل' : 'اضبطي مفتاح الذكاء الاصطناعي';
  }
  function openAi() {
    const sel = $('aiProvider');
    sel.innerHTML = Object.entries(S.ai.providers).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');
    sel.value = S.ai.provider;
    $('aiKey').value = '';
    $('keyState').textContent = S.ai.hasKey ? 'فيه مفتاح محفوظ. سيبي الخانة فاضية علشان تفضلي عليه.' : 'مفيش مفتاح محفوظ.';
    if (!S.ai.secure) $('keyState').textContent += ' (التشفير مش متاح على الجهاز ده)';
    const m = $('aiModel');
    m.innerHTML = S.ai.model ? `<option value="${esc(S.ai.model)}">${esc(S.ai.model)}</option>` : '<option value="">تلقائي (أفضل موديل مجاني)</option>';
    $('aiErr').textContent = '';
    $('aiModal').hidden = false;
  }
  $('aiChip').onclick = openAi;
  $('aiProvider').onchange = () => { $('aiModel').innerHTML = '<option value="">تلقائي (أفضل موديل مجاني)</option>'; };
  $('getKeyLink').onclick = (e) => { e.preventDefault(); api.openExternal(S.ai.providers[$('aiProvider').value].keyUrl); };
  $('loadModels').onclick = async () => {
    $('aiErr').textContent = '';
    $('loadModels').disabled = true;
    try {
      const list = await api.reelsAiModels({ provider: $('aiProvider').value, key: $('aiKey').value });
      if (!list.length) throw new Error('مفيش موديلات متاحة للمفتاح ده.');
      const cur = $('aiModel').value || S.ai.model;
      $('aiModel').innerHTML = '<option value="">تلقائي (أفضل موديل مجاني)</option>' + list.map((m) => `<option value="${esc(m.id)}">${esc(m.label)}${m.label !== m.id ? ` — ${esc(m.id)}` : ''}</option>`).join('');
      if (list.some((m) => m.id === cur)) $('aiModel').value = cur;
    } catch (e) { $('aiErr').textContent = errText(e); }
    finally { $('loadModels').disabled = false; }
  };
  $('saveAi').onclick = async () => {
    $('aiErr').textContent = '';
    await api.reelsAiSet({ provider: $('aiProvider').value, model: $('aiModel').value, key: $('aiKey').value });
    $('aiKey').value = '';
    try {
      // no model picked → choose the best free one automatically
      if (!$('aiModel').value) await api.reelsAiAuto();
    } catch (e) { $('aiErr').textContent = errText(e); await refreshAi(); return; }
    await refreshAi();
    $('aiModal').hidden = true;
  };
  $('clearKey').onclick = async () => { await api.reelsAiSet({ clearKey: true }); await refreshAi(); openAi(); };
  document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => (b.closest('.rs-modal').hidden = true)));
  document.querySelectorAll('.rs-modal').forEach((m) => m.addEventListener('mousedown', (e) => { if (e.target === m && m.id !== 'exportModal') m.hidden = true; }));

  // ---------------- voice ----------------
  document.querySelectorAll('[data-voice]').forEach((b) => (b.onclick = () => {
    S.voice = b.dataset.voice;
    document.querySelectorAll('[data-voice]').forEach((x) => x.classList.toggle('on', x === b));
    $('voiceAudio').hidden = S.voice !== 'audio';
    $('voiceText').hidden = S.voice !== 'text';
  }));

  function sentencesFromCues(cues) {
    // Whisper segments are short; group them into sentence-sized scenes (2.5–7 s).
    const out = [];
    let cur = null;
    for (const c of cues) {
      if (!cur) { cur = { start: c.start, end: c.end, text: c.text }; continue; }
      const len = cur.end - cur.start;
      const ended = /[.!?؟…،,]$/.test(cur.text.trim());
      if ((ended && len >= 2.5) || len >= 5 || cur.text.length > 80) { out.push(cur); cur = { start: c.start, end: c.end, text: c.text }; }
      else { cur.end = c.end; cur.text += ' ' + c.text; }
    }
    if (cur) out.push(cur);
    // close the gaps so the picture never goes black
    for (let i = 0; i < out.length; i++) { out[i].start = i === 0 ? 0 : out[i].start; if (out[i + 1]) out[i].end = out[i + 1].start; }
    if (out.length && S.audioDur) out[out.length - 1].end = Math.max(out[out.length - 1].end, S.audioDur);
    return out.map((x) => ({ ...x, text: x.text.replace(/\s+/g, ' ').trim() }));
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
      $('audio').src = toFileUrl(p);
      const st = await api.whisperStatus();
      if (!st.available) throw new Error('E_NO_WHISPER');
      const model = $('whModel').value;
      if (!st.models[model]?.downloaded) { setWh(0, 'تحميل موديل التفريغ (أول مرة بس)…'); await api.whisperDownloadModel(model); }
      setWh(1, 'جاري تفريغ الكلام على جهازك…');
      const srt = await api.whisperTranscribe(p, model, $('whLang').value);
      S.cues = await api.readCaptions(srt);
      const sents = sentencesFromCues(S.cues);
      setScenes(sents);
      setWh(1, `${S.cues.length} سطر كلام → ${sents.length} مشهد`);
    } catch (e) { $('whProg').hidden = true; $('sideErr').textContent = errText(e); }
    finally { S.busy = false; }
  };

  function scenesFromText() {
    const lines = $('lines').value.split('\n').map((l) => l.trim()).filter(Boolean);
    let t = 0;
    const out = lines.map((text) => {
      const words = text.split(/\s+/).length;
      const d = Math.min(8, Math.max(2.4, words * 0.42 + 0.8));
      const s = { start: t, end: t + d, text };
      t += d;
      return s;
    });
    S.cues = out.map((s) => ({ ...s }));
    S.audioPath = null;
    S.audioDur = 0;
    $('audio').removeAttribute('src');
    return out;
  }

  let seq = 0;
  function setScenes(list) {
    for (const sc of S.scenes) sandbox.unload(sc.id);
    S.scenes = list.map((x) => ({ id: 'sc' + ++seq, start: x.start, end: x.end, text: x.text, style: null, idea: '', status: 'idle', code: '', error: '', thumb: '' }));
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
    $('styleCat').textContent = s ? `${S.cats[s.cat] || ''}${s.mood ? ' · ' + s.mood : ''}` : `من أكثر من ${Math.floor(S.styles.length / 100) * 100} ستايل`;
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
      return `<button class="rs-card ${s.id === current ? 'on' : ''}" data-id="${s.id}" type="button">${img}<div class="cap"><b>${esc(styleName(s))}</b><small>${esc(S.cats[s.cat] || '')}${s.mood ? ' · ' + esc(s.mood) : ''}</small></div></button>`;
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
    renderGallery();
    $('gSearch').focus();
  }
  function pickStyle(id) {
    if (gTarget) {
      const sc = S.scenes.find((x) => x.id === gTarget);
      if (sc) { sc.style = id; renderScenes(); generateScene(sc); }
    } else {
      S.styleId = id;
      setStyleCard();
    }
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
    // scenes are written for one frame shape; mark them for regeneration
    for (const sc of S.scenes) if (sc.status === 'ready') { sc.status = 'idle'; sc.thumb = ''; sandbox.unload(sc.id); }
    renderScenes();
    drawNow();
  }));

  // ---------------- generation ----------------
  async function generateScene(sc) {
    const styleId = sc.style || S.styleId;
    if (!styleId) { $('sideErr').textContent = 'اختاري ستايل الأول.'; return; }
    const { W, H } = dims();
    const dur = Math.max(0.5, sc.end - sc.start);
    const base = { styleId, sentence: sc.text, index: S.scenes.indexOf(sc), sentences: S.scenes.map((x) => x.text), aspect: S.aspect, duration: dur, idea: sc.idea };
    sc.status = 'work';
    sc.error = '';
    sc.note = 'الذكاء الاصطناعي بيكتب المشهد…';
    renderScene(sc);
    let code = '';
    let lastErr = '';
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await api.reelsAiScene(attempt === 0 ? base : { ...base, fix: { code, error: lastErr } });
        code = r.code;
        if (r.model !== S.ai.model) refreshAi();
      } catch (e) {
        console.error('scene', sc.id, e);
        sc.status = 'fail';
        sc.error = errText(e);
        renderScene(sc);
        return;
      }
      sc.note = attempt === 0 ? 'بنجرّب المشهد…' : `بنصلّح المشهد (محاولة ${attempt + 1})…`;
      renderScene(sc);
      try {
        const res = await sandbox.load(sc.id, code, W, H, dur);
        sc.code = code;
        sc.status = 'ready';
        sc.perf = res.frameMs;
        sc.style = styleId;
        await makeThumb(sc);
        renderScene(sc);
        updateExportBtn();
        if (!S.playing) drawNow();
        return;
      } catch (e) {
        lastErr = String(e.message || e);
        sc.note = 'المشهد فيه خطأ، بنرجّعه للموديل يصلّحه…';
        renderScene(sc);
      }
    }
    sc.status = 'fail';
    sc.error = 'الموديل ما قدرش يكتب مشهد شغال بعد 3 محاولات. جربي «إعادة توليد» أو موديل أقوى.';
    renderScene(sc);
  }

  $('genBtn').onclick = async () => {
    $('sideErr').textContent = '';
    if (!S.ai.hasKey) { openAi(); return; }
    if (!S.styleId) { openGallery(null); return; }
    if (S.voice === 'text') {
      const list = scenesFromText();
      if (!list.length) { $('sideErr').textContent = 'اكتبي جملة واحدة على الأقل.'; return; }
      setScenes(list);
    } else if (!S.scenes.length) { $('sideErr').textContent = 'اختاري ملف صوتي الأول.'; return; }
    for (const sc of S.scenes) { if (!sc.style) sc.style = S.styleId; }
    $('genBtn').disabled = true;
    try {
      const queue = S.scenes.filter((sc) => sc.status !== 'ready');
      const workers = Array.from({ length: Math.min(2, queue.length) }, async () => {
        while (queue.length) await generateScene(queue.shift());
      });
      await Promise.all(workers);
    } finally { $('genBtn').disabled = false; }
  };

  async function makeThumb(sc) {
    try {
      const bmp = await sandbox.frameAt(sc.id, (sc.end - sc.start) * 0.6);
      const c = document.createElement('canvas');
      c.width = S.aspect === '16:9' ? 224 : 126;
      c.height = S.aspect === '16:9' ? 126 : 224;
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close();
      sc.thumb = c.toDataURL('image/jpeg', 0.8);
    } catch { sc.thumb = ''; }
  }

  // ---------------- scene list ----------------
  function sceneHtml(sc, i) {
    const s = styleById(sc.style || S.styleId);
    const status = { idle: ['', 'لسه'], work: ['work', 'شغّال'], ready: ['ready', 'جاهز'], fail: ['fail', 'فشل'] }[sc.status];
    return `<div class="rs-scene ${S.aspect === '16:9' ? 'wide' : ''} ${sc.id === S.selected ? 'active' : ''}" data-id="${sc.id}">
      <div class="thumb" style="${sc.thumb ? `background-image:url(${sc.thumb})` : ''}">${sc.status === 'work' ? '<div class="spin"></div>' : ''}</div>
      <div class="meta">
        <div class="top"><b>${i + 1}</b><span class="tnum">${fmt(sc.start)} – ${fmt(sc.end)}</span><span class="status ${status[0]}">${status[1]}</span></div>
        <div class="text">${esc(sc.text)}</div>
        ${s ? `<span class="style-tag">${esc(styleName(s))}</span>` : ''}
        ${sc.status === 'work' && sc.note ? `<div class="rs-hint">${esc(sc.note)}</div>` : ''}
        ${sc.status === 'fail' ? `<div class="rs-scene-err">${esc(sc.error)}</div>` : ''}
        <div class="actions">
          <button data-act="regen" ${sc.status === 'work' ? 'disabled' : ''}>${sc.status === 'ready' ? 'إعادة توليد' : 'توليد'}</button>
          <button data-act="idea">فكرة بصرية</button>
          <button data-act="style">ستايل مختلف</button>
        </div>
        <div class="idea"><input placeholder="مثال: بنت بتمشي في مطر وماسكة شمسية" value="${esc(sc.idea)}"><button data-act="idea-go">ولّدي</button></div>
      </div></div>`;
  }
  function renderScenes() {
    $('sceneList').innerHTML = S.scenes.length ? S.scenes.map(sceneHtml).join('') : '<p class="rs-hint">لسه مفيش مشاهد.</p>';
    bindScenes();
    summary();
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
  }
  function bindScenes() {
    $('sceneList').querySelectorAll('.rs-scene').forEach((el) => {
      const sc = S.scenes.find((x) => x.id === el.dataset.id);
      el.onclick = (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (e.target.closest('.idea input')) return;
        if (act === 'regen') { e.stopPropagation(); if (!S.ai.hasKey) return openAi(); if (!sc.style) sc.style = S.styleId; return generateScene(sc); }
        if (act === 'idea') { e.stopPropagation(); el.classList.toggle('show-idea'); el.querySelector('.idea input').focus(); return; }
        if (act === 'idea-go') { e.stopPropagation(); sc.idea = el.querySelector('.idea input').value.trim(); if (!sc.style) sc.style = S.styleId; return generateScene(sc); }
        if (act === 'style') { e.stopPropagation(); return openGallery(sc.id); }
        S.selected = sc.id;
        seek(sc.start + 0.01);
        $('sceneList').querySelectorAll('.rs-scene').forEach((x) => x.classList.toggle('active', x === el));
      };
      const inp = el.querySelector('.idea input');
      inp.onkeydown = (e) => { if (e.key === 'Enter') { sc.idea = inp.value.trim(); if (!sc.style) sc.style = S.styleId; generateScene(sc); } };
    });
  }
  function summary() {
    const ready = S.scenes.filter((s) => s.status === 'ready').length;
    $('scenesSummary').textContent = S.scenes.length ? `${ready} من ${S.scenes.length} جاهز · ${fmt(total())}` : '';
  }
  function updateExportBtn() { $('exportBtn').disabled = !S.scenes.length || !S.scenes.some((s) => s.status === 'ready'); }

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
  function wrapLines(ctx, text, maxW) {
    const words = text.split(/\s+/);
    const lines = [];
    let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }
  function drawCaption(ctx, W, H, t) {
    if (!$('capToggle').checked) return;
    const cue = S.cues.find((c) => t >= c.start && t < c.end);
    if (!cue) return;
    const size = Math.round(Math.min(W, H) * (W > H ? 0.05 : 0.058));
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${size}px Cairo, sans-serif`;
    let lines = wrapLines(ctx, cue.text, W * 0.84);
    if (lines.length > 3) lines = lines.slice(0, 3);
    const lh = size * 1.35;
    const y0 = H * (W > H ? 0.86 : 0.82) - ((lines.length - 1) * lh) / 2;
    ctx.lineJoin = 'round';
    lines.forEach((ln, i) => {
      const y = y0 + i * lh;
      ctx.lineWidth = size * 0.2;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText(ln, W / 2, y);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(ln, W / 2, y);
    });
    ctx.restore();
  }
  async function sceneFrame(sc, lt) {
    if (sc.status !== 'ready') return null;
    try { return await sandbox.frameAt(sc.id, lt); } catch { return null; }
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
    const [cur, old] = await Promise.all([sceneFrame(sc, lt), prev && lt < FADE ? sceneFrame(prev, prev.end - prev.start) : null]);
    if (old) { ctx.drawImage(old, 0, 0, W, H); old.close(); }
    ctx.globalAlpha = old ? Math.min(1, lt / FADE) : 1;
    if (cur) { ctx.drawImage(cur, 0, 0, W, H); cur.close(); } else placeholder(ctx, W, H, sc);
    ctx.globalAlpha = 1;
    drawCaption(ctx, W, H, t);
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

  // ---------------- playback ----------------
  const pctx = $('preview').getContext('2d');
  let drawing = false;
  let pendingDraw = false;
  async function drawNow() {
    if (drawing) { pendingDraw = true; return; }
    drawing = true;
    try {
      const { W, H } = dims();
      await composeAt(pctx, W, H, S.t);
    } finally {
      drawing = false;
      if (pendingDraw) { pendingDraw = false; drawNow(); }
    }
    updateTime();
  }
  function updateTime() {
    $('timeLbl').textContent = `${fmt(S.t)} / ${fmt(total())}`;
    if (!scrubbing) $('scrub').value = total() ? Math.round((S.t / total()) * 1000) : 0;
  }
  let clock0 = 0;
  let t0 = 0;
  function loop() {
    if (!S.playing) return;
    const audio = $('audio');
    S.t = S.audioPath && !audio.paused ? audio.currentTime : t0 + (performance.now() - clock0) / 1000;
    if (S.t >= total()) { stop(); S.t = 0; drawNow(); return; }
    if (!drawing) drawNow();
    requestAnimationFrame(loop);
  }
  function play() {
    if (!S.scenes.length) return;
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
  function seek(t) {
    S.t = Math.max(0, Math.min(total(), t));
    if (S.playing) { t0 = S.t; clock0 = performance.now(); if (S.audioPath) $('audio').currentTime = S.t; }
    drawNow();
  }
  $('playBtn').onclick = () => (S.playing ? stop() : play());
  let scrubbing = false;
  $('scrub').oninput = () => { scrubbing = true; seek((+$('scrub').value / 1000) * total()); };
  $('scrub').onchange = () => { scrubbing = false; };
  $('capToggle').onchange = () => drawNow();
  window.addEventListener('keydown', (e) => { if (e.code === 'Space' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); S.playing ? stop() : play(); } });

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

  // ---------------- start ----------------
  (async () => {
    await document.fonts.load('800 40px Cairo').catch(() => {});
    await Promise.all([refreshAi(), loadStyles()]);
    setStyleCard();
    renderScenes();
    drawNow();
  })();
})();
