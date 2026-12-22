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
    E_NO_KEY: 'اضبطي مفتاح الذكاء الاصطناعي الأول (الزرار اللي فوق).',
    E_NO_MODEL: 'اختاري موديل من إعدادات الذكاء الاصطناعي.',
    E_ALL_KEYS_DOWN: 'كل المفاتيح واقفة دلوقتي (حدودها خلصت أو اترفضت). افتحي «مفاتيح الذكاء الاصطناعي» وضيفي مفتاح تاني أو استني لما ترجع.',
    E_NO_MODELS: 'المفتاح شغال بس مفيش موديلات نصية متاحة عليه.',
    E_BAD_PROVIDER: 'اختاري الشركة.',
    E_NO_BRIEF: 'الموديل ما فهمش الجملة. جربي «إعادة توليد» أو اكتبي «فكرة بصرية».',
    E_IMG_TIMEOUT: 'موقع الصور اتأخر في الرد. جربي تاني.',
    E_IMG_EMPTY: 'موقع الصور رجّع صورة فاضية. جربي تاني.',
    E_CF_FORMAT: 'الـAccount ID مش مظبوط: لازم يكون 32 حرف ورقم.',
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

  // ---------------- AI keys ----------------
  const LOGO = { gemini: ['G', 'var(--sc-1)'], openrouter: ['OR', 'var(--sc-3)'], mistral: ['M', 'var(--sc-4)'], groq: ['GQ', 'var(--sc-2)'], openai: ['AI', '#10a37f'], anthropic: ['C', '#c96442'], cloudflare: ['CF', '#f6821f'] };
  async function refreshAi() {
    S.ai = await api.reelsAiGet();
    const act = S.ai.keys.find((k) => k.state === 'active');
    $('aiChip').classList.toggle('ok', !!act);
    $('aiChipText').textContent = act ? (S.ai.keys.length > 1 ? `الذكاء الاصطناعي جاهز (${S.ai.keys.length} مفاتيح)` : 'الذكاء الاصطناعي جاهز')
      : S.ai.keys.length ? 'كل المفاتيح واقفة' : 'ضيفي مفتاح الذكاء الاصطناعي';
    $('aiChip').title = act ? `${S.ai.providers[act.provider].label}: ${act.model}` : 'مفاتيح الذكاء الاصطناعي';
  }
  function untilText(t) {
    const d = new Date(t), now = new Date();
    const hm = d.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' });
    return d.toDateString() === now.toDateString() ? `يرجع ${hm}` : 'يرجع بكرة';
  }
  function keyRow(k, i) {
    const [l, c] = LOGO[k.provider] || ['?', 'var(--text-muted)'];
    const st = { active: ['ok', 'شغال دلوقتي'], ready: ['ok', 'جاهز'], limit: ['wait', `${k.msg || 'خلصت حدوده'}، ${untilText(k.until)}`], bad: ['bad', `مرفوض: ${k.msg || ''}`] }[k.state];
    const name = k.label || S.ai.providers[k.provider].label;
    return `<div class="rs-key ${k.state === 'active' ? 'on' : ''}" draggable="true" data-id="${k.id}">
      <span class="grip" title="اسحبي للترتيب">⋮⋮</span>
      <span class="n" style="background:${colorOf(i)}">${i + 1}</span>
      <span class="logo" style="background:${c}">${l}</span>
      <div class="t"><b>${esc(name)}</b><small><bdi>${esc(k.model || 'تلقائي')}</bdi> <bdi>••••${esc(k.tail || '')}</bdi></small></div>
      <span class="st ${st[0]}" title="${esc(st[1])}">${esc(st[1])}</span>
      <button class="kbtn" data-k="edit" ${S.ai.providers[k.provider].image ? 'hidden' : ''} type="button" title="الموديل"><svg class="icon" viewBox="0 0 24 24"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/></svg></button>
      <button class="kbtn del" data-k="del" type="button" title="حذف المفتاح"><svg class="icon" viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>
      <div class="kedit" hidden><select class="kmodel"><option value="">تلقائي (أفضل موديل مجاني)</option></select>${k.state === 'bad' || k.state === 'limit' ? '<button class="rs-btn" data-k="retry" type="button">جربيه تاني</button>' : ''}</div>
    </div>`;
  }
  function renderKeys() {
    const list = $('keyList');
    list.innerHTML = S.ai.keys.length ? S.ai.keys.map(keyRow).join('') : '<p class="rs-hint">لسه مفيش مفاتيح. ضيفي أول مفتاح.</p>';
    list.querySelectorAll('.rs-key').forEach((row) => {
      const id = row.dataset.id;
      row.querySelector('[data-k=del]').onclick = async () => { S.ai.keys = await api.reelsAiKeyRemove(id); await refreshAi(); renderKeys(); };
      row.querySelector('[data-k=edit]').onclick = async () => {
        const ed = row.querySelector('.kedit');
        ed.hidden = !ed.hidden;
        if (ed.hidden || ed.dataset.loaded) return;
        const sel = ed.querySelector('.kmodel');
        const k = S.ai.keys.find((x) => x.id === id);
        try {
          const ms = await api.reelsAiModels({ id });
          sel.innerHTML = '<option value="">تلقائي (أفضل موديل مجاني)</option>' + modelOptions(ms);
          sel.value = ms.some((m) => m.id === k.model) ? k.model : '';
          ed.dataset.loaded = '1';
        } catch (e) { $('aiErr').textContent = errText(e); }
        sel.onchange = async () => {
          await api.reelsAiKeyUpdate({ id, model: sel.value });
          if (!sel.value) await api.reelsAiAuto().catch(() => {});
          await refreshAi();
        };
      };
      const retry = row.querySelector('[data-k=retry]');
      if (retry) retry.onclick = async () => { await api.reelsAiKeyUpdate({ id, retry: true }); await refreshAi(); renderKeys(); };
      // drag to reorder
      row.ondragstart = (e) => { row.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; };
      row.ondragend = async () => {
        row.classList.remove('drag');
        const ids = [...list.querySelectorAll('.rs-key')].map((x) => x.dataset.id);
        S.ai.keys = await api.reelsAiKeyOrder(ids);
        await refreshAi();
        renderKeys();
      };
      row.ondragover = (e) => {
        e.preventDefault();
        const d = list.querySelector('.drag');
        if (!d || d === row) return;
        const r = row.getBoundingClientRect();
        list.insertBefore(d, e.clientY < r.top + r.height / 2 ? row : row.nextSibling);
      };
    });
  }
  function modelOptions(list) {
    const opt = (m) => `<option value="${esc(m.id)}">${esc(m.label)}${m.label !== m.id ? ` — ${esc(m.id)}` : ''}${m.price ? ` · ≈ $${m.price < 0.01 ? m.price.toFixed(4) : m.price.toFixed(3)} للمشهد` : ''}</option>`;
    const free = list.filter((m) => m.free), paid = list.filter((m) => !m.free).sort((a, b) => (a.price || 0) - (b.price || 0));
    return (free.length ? `<optgroup label="مجاني (${free.length})">${free.map(opt).join('')}</optgroup>` : '')
      + (paid.length ? `<optgroup label="${free.length ? 'بفلوس' : 'الموديلات'} (${paid.length})">${paid.map(opt).join('')}</optgroup>` : '');
  }
  async function openAi() {
    await refreshAi();
    $('aiProvider').innerHTML = Object.entries(S.ai.providers).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');
    $('aiProvider').value = 'mistral';
    $('aiProvider').onchange();
    $('aiErr').textContent = '';
    $('keyForm').hidden = S.ai.keys.length > 0;
    $('keyAddOpen').hidden = !$('keyForm').hidden;
    renderKeys();
    $('aiModal').hidden = false;
  }
  $('aiProvider').onchange = () => {
    const cf = $('aiProvider').value === 'cloudflare';
    $('cfAccount').hidden = !cf;
    $('aiKey').placeholder = cf ? 'API Token' : 'الصقي المفتاح هنا';
  };
  $('aiChip').onclick = openAi;
  $('keyAddOpen').onclick = () => { $('keyForm').hidden = false; $('keyAddOpen').hidden = true; $('aiKey').focus(); };
  $('keyAddCancel').onclick = () => { $('keyForm').hidden = true; $('keyAddOpen').hidden = false; $('aiKey').value = ''; };
  $('getKeyLink').onclick = (e) => { e.preventDefault(); api.openExternal(S.ai.providers[$('aiProvider').value].keyUrl); };
  $('keyAdd').onclick = async () => {
    $('aiErr').textContent = '';
    if (!$('aiKey').value.trim()) { $('aiErr').textContent = 'الصقي المفتاح الأول.'; return; }
    const cf = $('aiProvider').value === 'cloudflare';
    if (cf && !$('cfAccount').value.trim()) { $('aiErr').textContent = 'اكتبي الـAccount ID كمان.'; return; }
    $('keyAdd').disabled = true;
    $('keyAdd').textContent = 'بنجرّب المفتاح…';
    try {
      S.ai.keys = await api.reelsAiKeyAdd({ provider: $('aiProvider').value, key: (cf ? $('cfAccount').value.trim() + ':' : '') + $('aiKey').value });
      $('aiKey').value = $('cfAccount').value = '';
      $('keyForm').hidden = true;
      $('keyAddOpen').hidden = false;
      await refreshAi();
      renderKeys();
    } catch (e) { $('aiErr').textContent = errText(e); }
    finally { $('keyAdd').disabled = false; $('keyAdd').textContent = 'إضافة'; }
  };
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
      $('audioMeta').textContent = 'بيتفرّغ…';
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
      $('whProg').hidden = true;
      $('audioMeta').textContent = `${fmt(S.audioDur).replace(/\.\d$/, '')}، ${sents.length} مشاهد`;
      $('whOpts').hidden = true;
      drawWave(p);
    } catch (e) { $('whProg').hidden = true; $('sideErr').textContent = errText(e); }
    finally { S.busy = false; }
  };

  // a small real waveform of the chosen voice
  async function drawWave(p) {
    try {
      const buf = await (await fetch(toFileUrl(p))).arrayBuffer();
      const ac = new OfflineAudioContext(1, 1, 8000);
      const audio = await ac.decodeAudioData(buf);
      const d = audio.getChannelData(0);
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
    const wasReady = sc.status === 'ready';
    record(true);
    sc.prev = { status: sc.status, code: sc.code, art: sc.art, thumb: sc.thumb, error: sc.error };
    sc.status = 'work';
    sc.error = '';
    sc.note = 'الذكاء الاصطناعي بيكتب المشهد…';
    renderScene(sc);
    try {
      const art = await api.reelsAiPaint({ ...base, id: sc.id });
      refreshAi();
      const file = art.file;
      await window.ReelPainting.load(file, toFileUrl(file));
      sc.art = { file, camera: art.camera, fx: art.fx, focus: art.focus };
      sc.code = '';
      sc.status = 'ready';
      sc.style = styleId;
      sandbox.unload(sc.id);
      await makeThumb(sc);
      if (!wasReady) fillHistory(sc);
      renderScene(sc);
      updateExportBtn();
      if (!S.playing) drawNow();
    } catch (e) {
      console.error('scene', sc.id, e);
      refreshAi();
      sc.status = 'fail';
      sc.error = errText(e);
      renderScene(sc);
    }
  }
  api.onReelsPaintStep((m) => {
    const sc = S.scenes.find((x) => x.id === m.id);
    if (!sc || sc.status !== 'work') return;
    clearInterval(sc.tick);
    const show = (n) => { sc.note = n; renderScene(sc); };
    if (m.step === 'brief') show('بنفهم الجملة وبنختار المشهد…');
    else if (m.step === 'paint') show('بنرسم اللوحة…');
    else if (m.sec) {
      let left = m.sec;
      show(`في الدور، هتترسم بعد ${left} ثانية`);
      sc.tick = setInterval(() => {
        left -= 1;
        if (left <= 0 || sc.status !== 'work') { clearInterval(sc.tick); return; }
        const el = $('sceneList').querySelector(`[data-id="${sc.id}"] .meta > .rs-hint`);
        sc.note = `في الدور، هتترسم بعد ${left} ثانية`;
        if (el) el.textContent = sc.note;
      }, 1000);
    } else show('مستنية دورها في الرسم…');
  });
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
      const workers = Array.from({ length: Math.min(6, queue.length) }, async () => {
        while (queue.length) await generateScene(queue.shift());
      });
      await Promise.all(workers);
    } finally { $('genBtn').disabled = false; }
  };

  async function makeThumb(sc) {
    try {
      const c = document.createElement('canvas');
      c.width = S.aspect === '16:9' ? 224 : 126;
      c.height = S.aspect === '16:9' ? 126 : 224;
      const x = c.getContext('2d'), d = sc.end - sc.start;
      if (sc.art) {
        const { W, H } = dims();
        const big = document.createElement('canvas');
        big.width = W / 4; big.height = H / 4;
        window.ReelPainting.draw(big.getContext('2d'), W / 4, H / 4, await window.ReelPainting.load(sc.art.file, toFileUrl(sc.art.file)), { ...sc.art, fx: 'none' }, d * 0.4, d, 1);
        x.drawImage(big, 0, 0, c.width, c.height);
      } else {
        const bmp = await sandbox.frameAt(sc.id, d * 0.6);
        x.drawImage(bmp, 0, 0, c.width, c.height);
        bmp.close();
      }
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
          <button data-act="idea">فكرة بصرية</button>
          <button data-act="style">ستايل تاني</button>
          <button data-act="regen" ${sc.status === 'work' ? 'disabled' : ''}>${sc.status === 'ready' ? 'إعادة توليد' : 'توليد'}</button>
          <button data-act="del" class="del" title="حذف المشهد"><svg class="icon" viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>
        </div>
        <div class="idea"><input placeholder="مثال: بنت ماشية في المطر وماسكة شمسية" value="${esc(sc.idea)}"><button data-act="idea-go">ولّدي</button></div>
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
        if (act === 'regen') { e.stopPropagation(); if (!S.ai.hasKey) return openAi(); if (!sc.style) sc.style = S.styleId; return generateScene(sc); }
        if (act === 'idea') { e.stopPropagation(); el.classList.toggle('show-idea'); el.querySelector('.idea input').focus(); return; }
        if (act === 'idea-go') { e.stopPropagation(); sc.idea = el.querySelector('.idea input').value.trim(); if (!sc.style) sc.style = S.styleId; return generateScene(sc); }
        if (act === 'style') { e.stopPropagation(); return openGallery(sc.id); }
        if (act === 'del') { e.stopPropagation(); return deleteScene(sc); }
        if (act === 'edit') { e.stopPropagation(); return editSceneText(sc); }
        if (e.target.closest('.text[contenteditable=true]')) return;
        if (S.selected !== sc.id) { S.selected = sc.id; renderScenes(); }
        seek(sc.start + 0.01);
      };
      el.querySelector('.text').ondblclick = (e) => { e.stopPropagation(); editSceneText(sc); };
      const inp = el.querySelector('.idea input');
      inp.onkeydown = (e) => { if (e.key === 'Enter') { sc.idea = inp.value.trim(); if (!sc.style) sc.style = S.styleId; generateScene(sc); } };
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
    h.classList.add('on');
    dragging = true;
    const move = (ev) => {
      let t = end0 + (ev.clientX - x0) * secPerPx;
      if (S.audioPath) {
        // the voice sets the length: move the cut between this scene and the next
        t = Math.max(sc.start + MIN_SCENE, Math.min(next.end - MIN_SCENE, t));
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
      syncSandbox();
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
    if (sc.art) {
      try { return { img: await window.ReelPainting.load(sc.art.file, toFileUrl(sc.art.file)), art: sc.art, lt, dur: sc.end - sc.start, seed: +sc.id.replace(/\D/g, '') || 1 }; } catch { return null; }
    }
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
    const put = (fr, idx, p) => {
      if (fr.art) return window.ReelPainting.draw(ctx, W, H, fr.img, fr.art, fr.lt, fr.dur, fr.seed);
      camera(ctx, W, H, fr, idx, p);
      fr.close();
    };
    if (old) put(old, i - 1, 1);
    ctx.globalAlpha = old ? Math.min(1, lt / FADE) : 1;
    if (cur) put(cur, i, lt / Math.max(0.5, sc.end - sc.start)); else placeholder(ctx, W, H, sc);
    ctx.globalAlpha = 1;
    return drawCaption(ctx, W, H, t);
  }
  // a gentle Ken Burns move on every scene, so even a calm scene never looks frozen
  function camera(ctx, W, H, img, idx, p) {
    p = Math.max(0, Math.min(1, p));
    const e = p * p * (3 - 2 * p);
    const zoomIn = idx % 2 === 0;
    const z = zoomIn ? 1.02 + 0.08 * e : 1.10 - 0.08 * e;
    const dir = [[1, 0], [-1, 0], [0, 1], [0, -1]][idx % 4];
    const dx = dir[0] * W * 0.025 * (e - 0.5), dy = dir[1] * H * 0.02 * (e - 0.5);
    const w = W * z, h = H * z;
    ctx.drawImage(img, (W - w) / 2 + dx, (H - h) / 2 + dy, w, h);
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
    $('capStyles').querySelector('[data-cap=none]').onclick = () => { $('capToggle').checked = false; renderCapPanel(); drawNow(); };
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
        drawNow();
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
  $('prevScene').onclick = () => { const i = S.scenes.findIndex((x) => S.t >= x.start && S.t < x.end); const sc = S.scenes[Math.max(0, (i < 0 ? 0 : i) - (S.t - (S.scenes[i]?.start || 0) > 0.5 ? 0 : 1))]; if (sc) { S.selected = sc.id; renderScenes(); seek(sc.start + 0.01); } };
  $('nextScene').onclick = () => { const i = S.scenes.findIndex((x) => S.t >= x.start && S.t < x.end); const sc = S.scenes[Math.min(S.scenes.length - 1, i + 1)]; if (sc) { S.selected = sc.id; renderScenes(); seek(sc.start + 0.01); } };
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
    if (d.moved) { saveCap(); return; }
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
    const cue = cueAt(S.t);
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
      const at = S.t > cur.start + 0.8 && S.t < cur.end - 0.8 ? S.t : (cur.start + cur.end) / 2;
      if (cur.end - cur.start < 1.6) { $('sideErr').textContent = 'المشهد ده قصير جدًا على التقسيم.'; return; }
      const words = cur.text.split(/\s+/);
      const cut = Math.max(1, Math.round(words.length * (at - cur.start) / (cur.end - cur.start)));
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
    seek(ns.start + 0.01);
    const el = $('sceneList').querySelector(`[data-id="${ns.id}"]`);
    if (el) { el.scrollIntoView({ block: 'nearest' }); editSceneText(ns); }
  };
  function deleteScene(sc) {
    const i = S.scenes.indexOf(sc);
    if (i < 0) return;
    sandbox.unload(sc.id);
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
        if (sc.status === 'ready') sc.note = '';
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

  // ---------------- playback ----------------
  const pctx = $('preview').getContext('2d');
  // frames are composed off-screen and copied in one go, so the preview never flashes black while a frame is on its way
  const back = document.createElement('canvas');
  const bctx = back.getContext('2d');
  let drawing = false;
  let pendingDraw = false;
  async function drawNow() {
    if (drawing) { pendingDraw = true; return; }
    drawing = true;
    try {
      const { W, H } = dims();
      if (back.width !== W || back.height !== H) { back.width = W; back.height = H; }
      capBox = await composeAt(bctx, W, H, S.t);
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
  $('capToggle').onchange = () => { renderCapPanel(); drawNow(); };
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
    const { prev, tick, ...o } = x;
    if (x.status === 'work') Object.assign(o, prev && prev.status !== 'work' ? prev : { status: 'idle' });
    return { ...o, note: '' };
  }
  function state() {
    return {
      voice: S.voice, lines: $('lines').value, audioPath: S.audioPath, audioDur: S.audioDur,
      audioName: $('audioName').textContent, audioMeta: $('audioMeta').textContent,
      cues: S.cues.map((c) => ({ ...c })), styleId: S.styleId, aspect: S.aspect, selected: S.selected,
      capOn: $('capToggle').checked, cap: { ...S.cap }, scenes: S.scenes.map(settled),
    };
  }
  const keyOf = (s) => JSON.stringify([s.lines, s.audioPath, s.cues, s.styleId, s.aspect, s.capOn, s.cap,
    s.scenes.map((x) => [x.id, x.start, x.end, x.text, x.style || s.styleId, x.idea, x.status === 'ready' ? (x.art ? x.art.file : x.code) : ''])]);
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
      if (x && x.status !== 'ready' && s.aspect === S.aspect) Object.assign(x, { status: 'ready', code: sc.code, art: sc.art, thumb: sc.thumb, style: sc.style, error: '' });
    }
    hist.key = hist.seen = keyOf(hist.now);
  }
  let syncing = Promise.resolve();
  /** makes the sandbox hold the finished scenes at their current code, length and frame shape */
  function syncSandbox() {
    syncing = syncing.then(async () => {
      const { W, H } = dims();
      for (const x of [...S.scenes]) {
        if (x.status !== 'ready' || !x.code || !S.scenes.includes(x)) continue;
        const l = sandbox.loaded.get(x.id), d = x.end - x.start;
        if (l && l.code === x.code && l.W === W && l.H === H && Math.abs(l.dur - d) < 0.001) continue;
        try { await sandbox.load(x.id, x.code, W, H, d); } catch { x.status = 'idle'; renderScene(x); }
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
        const { status, code, art, thumb, error, note, ...rest } = x;
        o.prev = { status, code, art, thumb, error };
        return Object.assign(o, rest);
      }
      return Object.assign(o, { art: undefined }, x);
    });
    for (const id of live.keys()) sandbox.unload(id);
    S.voice = st.voice;
    document.querySelectorAll('[data-voice]').forEach((x) => x.classList.toggle('on', x.dataset.voice === S.voice));
    $('voiceAudio').hidden = S.voice !== 'audio';
    $('voiceText').hidden = S.voice !== 'text';
    $('lines').value = st.lines;
    S.cues = st.cues.map((c) => ({ ...c }));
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
    seek(Math.min(S.t, total()));
    syncSandbox();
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
      cues: S.cues, styleId: S.styleId, aspect: S.aspect, selected: S.selected, t: S.t, seq, capOn: $('capToggle').checked,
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
    S.styleId = p.styleId || null;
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
    S.selected = p.selected || S.scenes[0]?.id || null;
    S.t = Math.min(p.t || 0, total());
    lastSaved = localStorage.getItem(PKEY);
    renderScenes();
    renderCapPanel();
    // put the finished scenes back into the sandbox
    const { W, H } = dims();
    await Promise.all(S.scenes.filter((x) => x.status === 'ready' && x.code).map(async (x) => {
      try { await sandbox.load(x.id, x.code, W, H, x.end - x.start); }
      catch { x.status = 'idle'; renderScene(x); }
    }));
    drawNow();
  }

  $('newProject').onclick = () => {
    if (S.scenes.length && !confirm('تبدأي مشروع جديد؟ المشاهد الحالية هتتمسح.')) return;
    stop();
    for (const sc of S.scenes) sandbox.unload(sc.id);
    localStorage.removeItem(PKEY);
    lastSaved = '';
    S.scenes = []; S.cues = []; S.audioPath = null; S.audioDur = 0; S.t = 0; S.selected = null;
    $('audio').removeAttribute('src');
    $('lines').value = '';
    $('audioName').textContent = 'اختاري ملف صوت أو فيديو';
    $('audioMeta').textContent = 'هيتفرّغ ويتقسّم مشاهد على جهازك';
    $('wave').hidden = true;
    $('whOpts').hidden = false;
    $('sideErr').textContent = '';
    renderScenes();
    drawNow();
  };

  // ---------------- start ----------------
  (async () => {
    await document.fonts.load('800 40px Cairo').catch(() => {});
    await window.ReelCaptions.loadFonts();
    renderCapPanel();
    await Promise.all([refreshAi(), loadStyles()]);
    setStyleCard();
    renderScenes();
    await restoreProject();
    startHistory();
    drawNow();
  })();
})();
