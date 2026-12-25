/* Splitora Reels — the smart director as the user meets it: one line above the big button and one dialog.
   The user copies one key, once. Which model answers, and which one takes over when a free allowance
   ends, is decided in the main process (reels-director.js) and never asked here. */
(() => {
  'use strict';
  const api = window.splitora || {}, SE = window.SE, $ = (id) => document.getElementById(id);
  const NAMES = { google: 'جوجل', groq: 'Groq', openrouter: 'OpenRouter', openai: 'OpenAI', anthropic: 'Claude' };
  const HELP = 'reels-smart-seen';
  let st = { on: false, keys: [], until: 0 }, waiting = false, checking = false, after = null, jobs = 0, note = '', noteT = 0, offline = false;

  const hour = (t) => { try { return new Date(t).toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit' }); } catch { return ''; } };
  const day = (t) => { const d = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5); return d <= 0 ? `الساعة ${hour(t)}` : d === 1 ? `بكرة ${hour(t)}` : `يوم ${new Date(t).toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long' })}`; };

  // ---------- the line above the button ----------
  function strip() {
    const b = $('smartBtn'), has = st.keys.length > 0; let s = 'off', t = 'المخرج الذكي', n = 'مشاهد على معنى كلامك', a = 'تفعيل مجاني';
    if (jobs) { s = 'work'; t = 'بيفهم كلامك…'; n = note; a = ''; }
    else if (st.on) { s = 'on'; t = 'المخرج الذكي شغال'; n = note; a = 'إعدادات'; }
    else if (has && st.until) { s = 'rest'; t = 'رصيد اليوم خلص'; n = `بيرجع ${day(st.until)}`; a = 'زوّدي مفتاح'; }
    else if (has) { const paid = st.keys.some((k) => k.state === 'empty'); s = 'rest'; t = paid ? 'المفتاح محتاج شحن' : 'المفتاح محتاج يتجدد'; n = paid ? 'أو ضيفي مفتاح مجاني' : 'انسخي واحد جديد'; a = paid ? 'زوّدي مفتاح' : 'تجديد'; }
    b.dataset.state = s; $('smartTitle').textContent = t; $('smartNote').textContent = n; $('smartAct').textContent = a;
  }
  /** a passing remark under the title; it leaves by itself */
  function say(x, ms = 6000) { note = x; strip(); clearTimeout(noteT); noteT = setTimeout(() => { note = ''; strip(); }, ms); }

  // ---------- the dialog ----------
  const msg = (id, text, kind) => { const e = $(id); e.textContent = text || ''; e.className = 'sm-msg' + (kind ? ' ' + kind : ''); };
  const box = (id, kind) => { const e = $(id).closest('.sm-key'); e.classList.remove('wait', 'ok', 'bad'); if (kind) e.classList.add(kind); };
  function steps() { $('smStep1').className = waiting ? 'done' : 'on'; $('smStep2').className = waiting ? 'on' : ''; box('smKey', waiting ? 'wait' : ''); }
  function rows() {
    const L = $('smKeys'); L.innerHTML = ''; let first = true; L.hidden = !st.keys.length;
    for (const k of st.keys) {
      const r = document.createElement('div'), ok = k.state === 'ok', live = ok && first; if (ok) first = false; r.className = 'sm-row';
      const name = document.createElement('b'), tail = document.createElement('small'), s = document.createElement('span'), x = document.createElement('button');
      name.textContent = NAMES[k.kind] || k.kind; tail.textContent = '••••' + k.tail; s.className = 'st ' + (live ? 'on' : ok ? '' : k.state === 'bad' ? 'bad' : 'rest');
      s.textContent = live ? 'شغال' : ok ? 'احتياطي' : k.state === 'rest' ? `بيرجع ${day(k.until)}` : k.state === 'empty' ? 'محتاج شحن' : 'محتاج يتجدد';
      x.type = 'button'; x.textContent = '✕'; x.title = 'مسح المفتاح من الجهاز'; x.setAttribute('aria-label', 'مسح مفتاح ' + name.textContent);
      x.onclick = async () => { st = (await api.directorRemove(k.id)) || st; strip(); view(); }; r.append(name, tail, s, x); L.append(r);
    }
  }
  function view(fresh) {
    const has = st.keys.length > 0; $('smSetup').hidden = has; $('smReady').hidden = !has; $('smMore').hidden = true; $('smAdd').hidden = false; msg('smMsg'); msg('smMsg2'); $('smKey').value = ''; $('smKey2').value = ''; steps(); if (!has) return;
    const rest = !st.on && st.until, dead = !st.on && !st.until, paid = dead && st.keys.some((k) => k.state === 'empty'); $('smReady').querySelector('.sm-ok').hidden = !st.on; $('smReady').querySelector('.sm-ok').classList.toggle('pop', !!fresh);
    $('smReadyT').textContent = rest ? 'رصيد اليوم خلص' : paid ? 'المفتاح محتاج شحن' : dead ? 'المفتاح محتاج يتجدد' : fresh ? 'جاهز' : 'المخرج الذكي شغال';
    $('smReadyP').textContent = rest ? `بيرجع لوحده ${day(st.until)}. لو عايزة تكمّلي دلوقتي، ضيفي مفتاح مجاني تاني.` : paid ? 'الحساب ده مفيهوش رصيد. اشحنيه، أو ضيفي مفتاح مجاني.' : dead ? 'المفتاح ده اتوقف. انسخي واحد جديد وضيفيه هنا.' : 'من دلوقتي كل مشهد بيطلع على معنى الجملة. ولو رصيد خلص، البرنامج بيكمّل بغيره لوحده.';
    rows(); if (!st.on) more();
  }
  const more = () => { $('smMore').hidden = false; $('smAdd').hidden = true; $('smKey2').focus(); };
  function open(cb) { after = cb || null; waiting = false; try { localStorage.setItem(HELP, '1'); } catch { /* it may be shown again */ } $('smartModal').hidden = false; view(); demo(true); }
  function close() { $('smartModal').hidden = true; waiting = false; demo(false); }

  const WHY = { E_REGION: 'الشركة دي مش بتشتغل في بلدك. جرّبي مفتاح Groq المجاني.', E_KIND: 'ده مش شكل مفتاح. دوسي «Copy key» في الصفحة وجرّبي تاني.', E_BAD: 'المفتاح ده مرفوض. انسخي واحد جديد وجرّبي تاني.', E_NETWORK: 'مفيش نت دلوقتي. أول ما يرجع جرّبي تاني.', E_SAME: 'المفتاح ده متضاف قبل كده.' };
  /** takes a key from the box, or from the clipboard when the user comes back from the page */
  async function take(fromClip, inp = 'smKey') {
    if (checking) return; const out = inp === 'smKey' ? 'smMsg' : 'smMsg2', v = $(inp).value.trim(); if (!fromClip && v.length < 20) return; checking = true;
    try {
      if (fromClip) { const c = await api.directorClip(false); if (!c || !c.found) return; }
      box(inp, ''); msg(out, fromClip ? 'لقينا المفتاح، بنتأكد منه…' : 'بنتأكد منه…'); st = fromClip ? await api.directorClip(true) : await api.directorAdd(v);
      waiting = false; box(inp, 'ok'); msg(out, 'المفتاح شغال', 'ok'); strip(); setTimeout(() => view(true), 450);
    } catch (e) { const k = (String(e && e.message).match(/E_[A-Z]+/) || [])[0]; box(inp, 'bad'); msg(out, WHY[k] || 'الموقع مش بيرد دلوقتي. جرّبي كمان دقيقة.', 'bad'); if (fromClip) box(inp, 'wait'); }
    finally { checking = false; }
  }

  // ---------- the little stage beside it: the engine plays real scenes ----------
  const DEMO = [
    ['الصبي أمانة عند والديه', [{ name: 'father', x: 35, y: 67, size: 65, look: 'right' }, { name: 'mother', x: 65, y: 67, size: 65, look: 'left' }, { name: 'boy', x: 50, y: 72, size: 52, then: { at: '', act: 'hug' } }]],
    ['قلبه الطاهر جوهرة', [{ name: 'boy', x: 50, y: 65, size: 62 }, { name: 'heart', x: 50, y: 58, size: 16, act: 'beat', then: { at: '', name: 'gem stone', size: 21, act: 'shine' } }]],
    ['اللي تزرعه النهارده يكبر بكرة', [{ name: 'boy', x: 28, y: 72, size: 56, act: 'kneel', look: 'right' }, { name: 'seedling', x: 68, y: 92, size: 14, then: { at: '', name: 'tree', size: 62, act: 'grow' } }]],
  ];
  let run = 0;
  async function demo(onOff, still) {
    const me = ++run; if (!onOff || !SE || !SE.Engine || !SE.director) return; const c = $('smCanvas'), g = c.getContext('2d'), E = new SE.Engine({ max: 1 }), D = 4.4;
    const live = () => me === run && !$('smartModal').hidden; for (let i = 0; live(); i = (i + 1) % DEMO.length) {
      const [line, raw] = DEMO[i]; try { E.put('d', { plan: { layout: 'free', title: '', things: SE.director.compose(raw), text: line }, style: 'e-pareto-80-20-lever', W: 1080, H: 1280, dur: D, captions: false, seed: i + 1 }); } catch { return; }
      const t0 = performance.now(); $('smLine').textContent = line;
      for (;;) { const t = still ?? (performance.now() - t0) / 1000; if (!live()) return; let f; try { f = await E.frameAt('d', Math.min(D, t)); } catch { return; } if (!live()) return; g.drawImage(f, 0, 0, c.width, c.height); E.done(f); if (still) return; if (t > D + 0.7) break; await new Promise((r) => setTimeout(r, 40)); }
    }
  }

  // ---------- planning ----------
  /** lines: the whole text, [{text, dur}] ; o: {only: [line numbers], heard, wish, avoid, done}
      -> Map(line number -> plan). A line that is missing is planned by the app itself. */
  async function plan(lines, o = {}) {
    const got = new Map(), want = o.only || lines.map((_, i) => i + 1), skip = []; if (!st.keys.length || !want.length) return got; await refresh(); if (!st.on) return got; jobs++; offline = false; strip();
    try {
      for (let n = 0; n < 3; n++) {
        const miss = want.filter((x) => !got.has(x)); if (!miss.length) break; const r = await api.directorAsk({ prompt: SE.director.ask(lines, { ...o, only: miss }), skip }); if (!r || !r.text) break;
        const A = SE.director.read(r.text); A.forEach((a, k) => { const at = miss.includes(a.n) ? a.n : A.length === miss.length ? miss[k] : 0; if (at && !got.has(at)) got.set(at, a.plan); }); skip.push(r.via); // what it left out is asked of another model
      }
    } catch (e) { const k = (String(e && e.message).match(/E_[A-Z]+/) || [])[0]; if (k === 'E_NETWORK') { offline = true; say('مفيش نت دلوقتي', 9000); } else if (k !== 'E_REST') say('مش بيرد دلوقتي، جرّبي كمان شوية', 9000); }
    finally { jobs--; await refresh(); }
    return got;
  }

  // ---------- wiring ----------
  $('smartBtn').onclick = () => { if (!jobs) open(); };
  $('smOpen').onclick = () => { api.directorOpen('google'); waiting = true; steps(); msg('smMsg', 'مستنيين المفتاح…'); };
  $('smKey').oninput = () => { msg('smMsg'); box('smKey', ''); take(false, 'smKey'); };
  $('smKey2').oninput = () => { msg('smMsg2'); box('smKey2', ''); take(false, 'smKey2'); };
  for (const b of document.querySelectorAll('[data-get]')) b.onclick = () => { api.directorOpen(b.dataset.get); waiting = true; };
  $('smAdd').onclick = more; $('smDone').onclick = () => { const f = after; after = null; close(); if (f) f(); };
  $('smSkip').onclick = () => { const f = after; after = null; close(); if (f) f(); };
  $('smartModal').addEventListener('click', (e) => { if (e.target === $('smartModal') || e.target.closest('[data-close]')) { after = null; close(); } });
  const back = () => { if (!$('smartModal').hidden && waiting && document.hasFocus()) take(true, st.keys.length ? 'smKey2' : 'smKey'); };
  window.addEventListener('focus', () => setTimeout(back, 60)); setInterval(back, 1500);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('smartModal').hidden) { after = null; close(); } });
  if (api.onDirectorSwitch) api.onDirectorSwitch(() => say('رصيد خلص، كمّلنا بغيره'));
  async function refresh() { try { st = (await api.directorStatus()) || st; } catch { /* stays off */ } strip(); }
  setInterval(() => { if (st.keys.length && !st.on && st.until && Date.now() > st.until) refresh(); }, 30000);
  window.SmartDirector = { on: () => st.on, has: () => st.keys.length > 0, seen: () => { try { return !!localStorage.getItem(HELP); } catch { return true; } }, open, close, plan, refresh, say, offline: () => offline, demo };
  strip(); refresh();
})();
