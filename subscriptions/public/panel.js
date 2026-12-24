'use strict';
const $ = id => document.getElementById(id);
const DAY = 86400000, LIFETIME_DAYS = 36500, LIFETIME_FROM = 18250 * DAY; // anything over 50 years away reads as lifetime
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const ERRORS = {
  UNAUTHORIZED: 'مفتاح الإدارة غير صحيح.', NOT_CONFIGURED: 'السيرفر لسه ما اتجهزش.', RATE_LIMITED: 'طلبات كتير ورا بعض. استني دقيقة وجربي تاني.',
  REMOVE_DEVICES_FIRST: 'الأجهزة المتفعلة أكتر من العدد ده. احظري جهاز الأول.', INVALID_INPUT: 'راجعي الاسم والمدة والأعداد.', NOT_FOUND: 'مش موجود. حدّثي القائمة.',
  GROUP_CHANGED: 'المجموعة اتغيرت من شوية. اقفلي النافذة وحدّثي القائمة الأول.', SERVER_ERROR: 'السيرفر ما كمّلش الطلب. جربي تاني.',
};
let token = '', subs = [], groups = [], view = 'customers', filter = '', selected = null;

// ---------- helpers ----------
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v; else if (k === 'on') node.onclick = v;
    else if (k.includes('-') || k === 'role') node.setAttribute(k, v); else node[k] = v;
  }
  node.append(...kids.flat().filter(x => x !== null && x !== undefined && x !== false));
  return node;
}
function icon(name) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), use = document.createElementNS(NS, 'use');
  svg.setAttribute('aria-hidden', 'true'); use.setAttribute('href', '#i-' + name); svg.append(use); return svg;
}
const btn = (label, on, cls = '', ic) => el('button', { type: 'button', class: 'btn ' + cls, on }, ic && icon(ic), label);
/** Arabic counting: one, two, 3-10 plural, 11+ singular */
const count = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : `${n} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`;
const days = n => count(n, 'يوم', 'يومين', 'أيام', 'يوم');
const months = n => count(n, 'شهر', 'شهرين', 'شهور', 'شهر');
const midnight = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const daysLeft = t => Math.round((midnight(t) - midnight(Date.now())) / DAY);
/** whole calendar months from today: 24 December to 24 December is 12 */
function monthsLeft(t) { const a = new Date(), b = new Date(t); return (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0); }
const isLifetime = t => t - Date.now() > LIFETIME_FROM;
function dateText(t, year = true) { const d = new Date(t); return `${d.getDate()} ${MONTHS[d.getMonth()]}${year ? ' ' + d.getFullYear() : ''}`; }
const shortDate = t => dateText(t, new Date(t).getFullYear() !== new Date().getFullYear() && Math.abs(daysLeft(t)) > 300);
function leftText(t) { const n = daysLeft(t); return n < 1 ? 'ينتهي النهاردة' : 'باقي ' + (n < 60 ? days(n) : monthsLeft(t) % 12 === 0 && monthsLeft(t) > 0 ? count(monthsLeft(t) / 12, 'سنة', 'سنتين', 'سنين', 'سنة') : monthsLeft(t) < 24 ? months(monthsLeft(t)) : 'أكتر من ' + count(Math.floor(monthsLeft(t) / 12), 'سنة', 'سنتين', 'سنين', 'سنة')); }
function ago(t) {
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 2) return 'متصل دلوقتي'; if (m < 60) return `آخر اتصال من ${count(m, 'دقيقة', 'دقيقتين', 'دقايق', 'دقيقة')}`;
  if (m < 1440) return `آخر اتصال من ${count(Math.floor(m / 60), 'ساعة', 'ساعتين', 'ساعات', 'ساعة')}`;
  return `آخر اتصال من ${days(Math.floor(m / 1440))}`;
}
const plain = x => String(x || '').toLowerCase().replace(/[\u064B-\u065F]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim();

async function api(path, data) {
  let response, result;
  try {
    response = await fetch(path, { method: data ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token, ...(data ? { 'Content-Type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined });
    result = await response.json();
  } catch { throw new Error('مفيش اتصال بالسيرفر. اتأكدي من النت.'); }
  if (!response.ok) throw new Error(ERRORS[result.error] || ERRORS.SERVER_ERROR);
  return result;
}
let toastTimer;
const toastNode = $('toast'); // kept here because a dialog that is redrawn drops it from the page
function toast(text, bad = false) {
  const t = toastNode, open = [...document.querySelectorAll('dialog[open]')].pop();
  (open || document.body).append(t); // a modal dialog covers the page, so the message has to live inside it
  t.textContent = text; t.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = ''; }, bad ? 6000 : 3000);
}
let busy = false;
/** one request at a time, so a double click never renews or creates twice */
async function run(fn, errorNode) {
  if (busy) return false;
  busy = true; document.body.setAttribute('aria-busy', 'true'); if (errorNode) errorNode.textContent = '';
  try { await fn(); return true; }
  catch (e) { if (errorNode) errorNode.textContent = e.message; else toast(e.message, true); return false; }
  finally { busy = false; document.body.removeAttribute('aria-busy'); }
}
function ask(title, text, action, danger = false) {
  return new Promise(resolve => {
    const d = $('confirm'); let answer = false;
    d.replaceChildren(el('form', { method: 'dialog' }, el('h2', {}, title), el('p', {}, text),
      el('div', { class: 'pair' }, btn(action, () => { answer = true; d.close(); }, danger ? 'danger' : 'primary'), btn('رجوع', () => d.close()))));
    d.onclose = () => resolve(answer); d.showModal();
  });
}

// ---------- state ----------
async function load() {
  const [a, b] = await Promise.all([api('/api/subscriptions'), api('/api/groups')]);
  groups = b.groups;
  subs = a.subscriptions.map(s => {
    const g = groups.find(x => x.id === s.group_id), end = Math.min(s.expires, g ? g.expires : Infinity);
    const suspended = !!(s.suspended || (g && g.suspended));
    const kind = end <= Date.now() ? 'dead' : suspended ? 'off' : !s.devices && !s.blocked ? 'wait' : g ? 'group' : 'solo';
    return { ...s, group: g, end, off: suspended, kind };
  }).sort((x, y) => (x.kind === 'dead') - (y.kind === 'dead') || (x.kind === 'dead' ? y.end - x.end : x.end - y.end));
  if (!subs.some(s => s.id === selected)) selected = subs[0] ? subs[0].id : null;
  render();
}
const KINDS = { solo: 'فردي', group: 'مجموعة', wait: 'لم يُفعَّل بعد', off: 'موقوف', dead: 'منتهي' };
function deviceText(s) { return s.devices ? `${s.devices} من ${s.max_devices} أجهزة` : s.blocked ? 'جهازه محظور' : 'لم يُفعَّل بعد'; }

function render() {
  const customers = view === 'customers';
  $('customers').hidden = $('detail').hidden = !customers; $('groups').hidden = customers;
  $('tabCustomers').toggleAttribute('aria-current', customers); $('tabGroups').toggleAttribute('aria-current', !customers);
  $('search').placeholder = customers ? 'ابحثي باسم العميل' : 'ابحثي باسم المجموعة';
  $('create').lastElementChild.textContent = customers ? 'اشتراك جديد' : 'مجموعة جديدة';
  $('create').setAttribute('aria-label', customers ? 'اشتراك جديد' : 'مجموعة جديدة');
  if (customers) { renderHead(); renderTimeline(); renderDetail(); } else renderGroups();
}
function renderHead() {
  const live = subs.filter(s => s.kind !== 'dead' && s.kind !== 'off'), next = live.find(s => !isLifetime(s.end));
  $('headline').textContent = live.length ? count(live.length, 'اشتراك واحد شغال', 'اشتراكين شغالين', 'اشتراكات شغالة', 'اشتراك شغال') : 'مفيش اشتراكات شغالة';
  $('subline').textContent = next ? (daysLeft(next.end) < 1 ? `${next.customer} بينتهي النهاردة` : `أقرب اشتراك هينتهي بعد ${days(daysLeft(next.end))}`) : '';
  const present = Object.keys(KINDS).filter(k => subs.some(s => s.kind === k));
  if (!present.includes(filter)) filter = '';
  $('filters').replaceChildren(...(present.length ? ['', ...present] : []).map(k => el('button', { type: 'button', 'aria-pressed': String(filter === k), on: () => { filter = k; renderHead(); renderTimeline(); } },
    k && el('i', { class: 'f-' + k }), `${k ? KINDS[k] : 'الكل'} ${k ? subs.filter(s => s.kind === k).length : subs.length}`)));
}

// ---------- timeline ----------
/** the visible months: from this month to the last end date, between 6 and 24 months */
function axis(list) {
  const now = new Date(), start = new Date(now.getFullYear(), now.getMonth(), 1);
  const ends = list.map(s => s.end).filter(t => t > Date.now() && !isLifetime(t)), last = new Date(Math.max(Date.now(), ...ends));
  const span = Math.min(24, Math.max(6, (last.getFullYear() - start.getFullYear()) * 12 + last.getMonth() - start.getMonth() + 2));
  const end = new Date(start.getFullYear(), start.getMonth() + span, 1);
  return { start, end, span, at: t => Math.max(0, Math.min(100, (t - start) / (end - start) * 100)) };
}
function row(s, ax) {
  const name = el('b', {}, el('bdi', {}, s.customer)), note = el('span', { class: 'note' });
  if (s.kind === 'dead') note.append(`انتهى ${shortDate(s.end)}`);
  else note.append(el('strong', {}, isLifetime(s.end) ? 'مدى الحياة' : leftText(s.end)), isLifetime(s.end) ? '' : `، ${shortDate(s.end)}`, `، ${s.kind === 'off' ? 'موقوف' : deviceText(s)}`);
  const clip = el('button', { type: 'button', class: 'clip ' + s.kind }, name);
  if (s.kind !== 'dead') clip.style.width = ax.at(s.end) + '%';
  const r = el('div', { class: 'row' + (view === 'customers' && s.id === selected ? ' selected' : '') }, clip, note);
  r.onclick = () => openCustomer(s.id);
  return r;
}
/** long clips leave no space after them: their note moves inside */
function placeNotes(root) {
  if (innerWidth <= 820) return;
  const rows = [...root.querySelectorAll('.row')].map(r => ({ clip: r.children[0], note: r.children[1], room: r.clientWidth - r.children[0].offsetWidth - 30, need: r.children[1].scrollWidth }));
  for (const x of rows) if (x.room < x.need) x.clip.append(x.note);
}
function renderTimeline() {
  const q = plain($('search').value), list = subs.filter(s => (!filter || s.kind === filter) && plain(s.customer).includes(q));
  const box = $('timeline'), top = box.scrollTop;
  if (!list.length) {
    box.replaceChildren(el('p', { class: 'empty' }, subs.length ? 'مفيش عميل بالاسم ده.' : 'لسه مفيش عملاء. ابدئي بزرار «اشتراك جديد».')); return;
  }
  const ax = axis(list), canvas = el('div', { class: 'canvas' }), ruler = el('div', { class: 'ruler' });
  const step = Math.ceil(ax.span / Math.max(2, Math.floor(box.clientWidth / 82))), nowAt = ax.at(Date.now()), px = box.clientWidth / 100;
  for (let i = 1; i < ax.span; i += step) {
    const d = new Date(ax.start.getFullYear(), ax.start.getMonth() + i, 1), at = ax.at(d), line = el('i', { class: 'grid' });
    line.style.insetInlineStart = at + '%'; canvas.append(line);
    if ((at - nowAt) * px < 40 || (100 - at) * px < 58) continue; // no room beside the «today» tag or the edge
    const label = el('span', {}, MONTHS[d.getMonth()] + (d.getMonth() < step && ax.span > 12 ? ' ' + d.getFullYear() : '')); label.style.insetInlineStart = at + '%'; ruler.append(label);
  }
  const now = el('i', { class: 'now' }), tag = el('b', {}, 'النهاردة');
  now.style.insetInlineStart = nowAt + '%'; tag.style.insetInlineStart = `max(40px, ${nowAt}%)`; ruler.append(tag);
  canvas.append(now, ruler, ...list.map(s => row(s, ax)));
  box.replaceChildren(canvas); placeNotes(canvas); box.scrollTop = top;
}
function openCustomer(id) {
  selected = id;
  if (view !== 'customers') { view = 'customers'; filter = ''; $('search').value = ''; render(); }
  else {
    const shown = [...$('timeline').querySelectorAll('.row')], q = plain($('search').value), list = subs.filter(s => (!filter || s.kind === filter) && plain(s.customer).includes(q));
    shown.forEach((r, i) => r.classList.toggle('selected', list[i].id === id)); renderDetail();
  }
  $('detail').classList.add('open');
}

// ---------- controls ----------
/** same calendar arithmetic as the server, so the date shown is the date saved */
function addTime(base, unit, n) {
  const d = new Date(base);
  if (unit === 'days') { d.setUTCDate(d.getUTCDate() + n); return d.getTime(); }
  const day = d.getUTCDate(); d.setUTCDate(1);
  if (unit === 'months') d.setUTCMonth(d.getUTCMonth() + n); else d.setUTCFullYear(d.getUTCFullYear() + n);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d.getTime();
}
function durationPicker(initial, onchange) {
  const OPTIONS = [['1m', 'شهر'], ['5m', '5 شهور'], ['1y', 'سنة'], ['life', 'مدى الحياة'], ['custom', 'مدة تانية'], ['date', 'تاريخ محدد']];
  let pick = initial;
  const amount = el('input', { type: 'number', min: 1, max: 999, value: 3, 'aria-label': 'عدد' }), unit = el('select', { 'aria-label': 'الوحدة' }, ...[['months', 'شهور'], ['days', 'أيام'], ['years', 'سنين']].map(([value, t]) => el('option', { value }, t)));
  const date = el('input', { type: 'date', 'aria-label': 'تاريخ الانتهاء' }), extra = el('div', { class: 'custom', hidden: true }, amount, unit);
  const tomorrow = new Date(Date.now() + DAY); date.min = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`; date.hidden = true;
  const chips = OPTIONS.map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String(k === pick), on: () => { pick = k; sync(); (k === 'custom' ? amount : k === 'date' ? date : chips[0]).focus({ preventScroll: true }); if (k !== 'custom' && k !== 'date') chips[OPTIONS.findIndex(o => o[0] === k)].focus(); } }, t));
  function sync() { chips.forEach((c, i) => c.setAttribute('aria-pressed', String(OPTIONS[i][0] === pick))); extra.hidden = pick !== 'custom'; date.hidden = pick !== 'date'; onchange(); }
  amount.oninput = unit.onchange = date.onchange = date.oninput = () => onchange();
  return {
    element: el('div', { class: 'duration' }, el('div', { class: 'chips', role: 'group', 'aria-label': 'المدة' }, chips), extra, date),
    /** null when nothing usable is chosen */
    value(base) {
      const by = (u, n) => { const end = addTime(base, u, n); return end - Date.now() > 36600 * DAY ? null : { end, data: { unit: u, amount: n } }; };
      if (pick === '1m') return by('months', 1); if (pick === '5m') return by('months', 5); if (pick === '1y') return by('years', 1);
      if (pick === 'life') { const end = Date.now() + LIFETIME_DAYS * DAY; return { end, data: { plan: 'lifetime', until: new Date(end).toISOString() } }; }
      if (pick === 'custom') { const n = Number(amount.value); return Number.isInteger(n) && n > 0 && n <= 36500 ? by(unit.value, n) : null; }
      if (pick === 'date' && date.value) { const [y, m, d] = date.value.split('-').map(Number), end = new Date(y, m - 1, d, 23, 59, 59).getTime(); return end > Date.now() && end - Date.now() < 36600 * DAY ? { end, data: { until: new Date(end).toISOString() } } : null; }
      return null;
    },
  };
}
const endText = end => isLifetime(end) ? 'مدى الحياة' : 'لحد ' + dateText(end);
function stepper(value, max, label, onchange = () => {}) {
  const input = el('input', { type: 'number', min: 1, max, value, 'aria-label': label });
  const set = n => { input.value = Math.max(1, Math.min(max, n)); onchange(); };
  input.oninput = () => onchange(); input.onblur = () => set(Math.round(Number(input.value)) || 1);
  return { element: el('div', { class: 'stepper' }, el('button', { type: 'button', 'aria-label': 'زيادة', on: () => set(Number(input.value) + 1) }, '+'), input, el('button', { type: 'button', 'aria-label': 'تقليل', on: () => set(Number(input.value) - 1) }, '−')), value: () => Math.max(1, Math.min(max, Math.round(Number(input.value)) || 1)) };
}

// ---------- customer details ----------
let detailFor = 0;
function renderDetail() {
  const s = subs.find(x => x.id === selected), box = $('detail'), ticket = ++detailFor;
  if (!s) { box.classList.remove('open'); box.replaceChildren(el('p', { class: 'empty' }, 'اختاري عميل عشان تشوفي تفاصيله.')); return; }
  const path = '/api/subscriptions/' + s.id, life = isLifetime(s.end), dead = s.kind === 'dead';
  const state = dead ? 'منتهي' : s.group && s.group.suspended ? 'موقوف مع المجموعة' : s.suspended ? 'موقوف' : 'نشط', left = daysLeft(s.end);
  const big = life ? ['مدى الحياة', ''] : dead ? ['منتهي', ''] : left < 1 ? ['النهاردة', 'آخر يوم'] : left === 1 ? ['بكرة', 'آخر يوم'] : left === 2 ? ['يومين', 'باقيين'] : [String(left), left % 100 >= 3 && left % 100 <= 10 ? 'أيام باقية' : 'يوم باقي'];

  const submit = btn('', async () => {
    const v = picker.value(Math.max(Date.now(), s.expires)); if (!v) return;
    if (await run(async () => { await api(path, { action: 'renew', ...v.data }); await load(); })) toast('تم التجديد ' + endText(v.end));
  }, 'primary wide');
  const picker = durationPicker('', syncRenew);
  function syncRenew() {
    const v = picker.value(Math.max(Date.now(), s.expires)); submit.disabled = !v;
    submit.textContent = !v ? 'اختاري المدة' : v.end < s.expires ? 'تقصير ' + endText(v.end) : 'تجديد ' + endText(v.end);
  }
  syncRenew();

  const saveLimit = btn('حفظ', async () => { if (await run(async () => { await api(path, { action: 'limit', maxDevices: limit.value() }); await load(); })) toast('تم حفظ عدد الأجهزة'); }, 'primary');
  saveLimit.hidden = true;
  const limit = stepper(s.max_devices, 20, 'حد أجهزة العميل', () => { saveLimit.hidden = limit.value() === s.max_devices; });
  const devices = el('div', { class: 'duration' });

  box.replaceChildren(
    el('div', { class: 'title' }, el('h2', {}, el('bdi', {}, s.customer)), el('button', { type: 'button', class: 'icon bare', title: 'تعديل الاسم', 'aria-label': 'تعديل الاسم', on: () => renameDialog(s) }, icon('edit')),
      el('button', { type: 'button', class: 'icon bare only-small', 'aria-label': 'إغلاق', on: () => box.classList.remove('open') }, icon('close'))),
    el('p', { class: 'muted' }, `${s.group ? 'مجموعة ' + s.group.name : 'اشتراك فردي'}، ${state}`),
    el('div', { class: 'count' + (/^\d/.test(big[0]) ? '' : ' text') }, el('b', {}, big[0]), el('span', {}, big[1])),
    life ? '' : el('p', { class: 'muted' }, `${dead ? 'انتهى' : 'ينتهي'} ${dateText(s.end)}`),
    s.group ? el('section', { class: 'sec' }, el('p', { class: 'muted' }, `مدته تبع مجموعة ${s.group.name}، وبتتجدد معاها لكل اللي فيها.`), btn('تجديد المجموعة', () => renewGroup(s.group), 'primary wide'))
      : el('section', { class: 'sec' }, el('h3', {}, 'تجديد لمدة'), picker.element, submit),
    el('section', { class: 'sec' }, el('div', { class: 'between' }, el('h3', {}, `الأجهزة، ${s.devices} من ${s.max_devices}`), limit.element), saveLimit, devices),
    el('div', { class: 'foot' },
      btn(s.suspended ? 'استئناف' : 'إيقاف مؤقت', async () => {
        if (!s.suspended && !await ask(`إيقاف ${s.customer}؟`, 'البرنامج هيقف عنده عند التحقق الجاي: خلال ساعة لو متصل، و24 ساعة بالكتير من غير نت. الاشتراك مش هيتمسح.', 'إيقاف')) return;
        if (await run(async () => { await api(path, { action: s.suspended ? 'resume' : 'suspend' }); await load(); })) toast(s.suspended ? 'تم الاستئناف' : 'تم الإيقاف');
      }, '', s.suspended ? 'play' : 'pause'),
      el('button', { type: 'button', class: 'link', on: async () => {
        if (!await ask(`حذف ${s.customer}؟`, 'الكود والأجهزة هيتمسحوا نهائيًا ومش هينفع يرجعوا. لو عايزة توقفيه لفترة، استخدمي «إيقاف مؤقت».', 'حذف نهائي', true)) return;
        if (await run(async () => { await api(path, { action: 'delete', confirm: s.id }); selected = null; $('detail').classList.remove('open'); await load(); })) toast('تم حذف العميل');
      } }, 'حذف العميل')));

  const showDevices = list => {
    const free = Math.max(0, s.max_devices - s.devices);
    devices.replaceChildren(...list.map((d, i) => el('div', { class: 'device' }, icon('device'),
      el('div', {}, d.blocked ? 'جهاز محظور' : `جهاز ${i + 1}`, el('small', {}, d.blocked ? 'مش بياخد مكان' : ago(d.last_seen))),
      el('button', { type: 'button', class: 'link' + (d.blocked ? ' ok' : ''), on: async () => {
        if (!d.blocked && !await ask('حظر الجهاز؟', 'الجهاز ده مش هيقدر يشغّل الكود تاني، ومكانه هيفضى لجهاز غيره.', 'حظر الجهاز', true)) return;
        if (await run(async () => { await api(path + '/devices', { action: d.blocked ? 'unblock' : 'block', device: d.device_id }); await load(); })) toast(d.blocked ? 'الجهاز يقدر يفعّل تاني' : 'تم حظر الجهاز');
      } }, d.blocked ? 'السماح' : 'حظر'))),
    free ? el('div', { class: 'slots' }, Array.from({ length: free }, () => el('span', {}, 'فاضي'))) : '');
  };
  if (!s.devices && !s.blocked) showDevices([]);
  else api(path + '/devices').then(r => { if (ticket === detailFor) showDevices(r.devices); }, e => { if (ticket === detailFor) devices.replaceChildren(el('p', { class: 'error' }, e.message)); });
}

// ---------- groups ----------
function renderGroups() {
  const q = plain($('search').value), list = groups.filter(g => plain(g.name).includes(q)), box = $('groupList');
  if (!list.length) { box.replaceChildren(el('p', { class: 'empty' }, groups.length ? 'مفيش مجموعة بالاسم ده.' : 'لسه مفيش مجموعات. ابدئي بزرار «مجموعة جديدة».')); return; }
  box.replaceChildren(...list.map(g => {
    const mine = groupPeople(g), path = '/api/groups/' + g.id, over = g.expires <= Date.now(), on = mine.filter(s => s.devices).length;
    const end = isLifetime(g.expires) ? 'مدى الحياة' : `${over ? 'انتهت' : 'تنتهي'} ${dateText(g.expires)}`;
    return el('section', { class: 'card' },
      el('div', { class: 'card-top' }, el('div', { class: 'card-name' }, el('h2', {}, el('bdi', {}, g.name)), el('p', { class: 'muted' }, `${mine.length ? people(mine.length) : 'مفيش أشخاص'}، ${end}${g.suspended ? '، موقوفة' : ''}`)),
        btn('إضافة شخص', () => addPerson(g), '', 'plus'), btn('تجديد', () => renewGroup(g)),
        btn(g.suspended ? 'تشغيل الكل' : 'إيقاف الكل', async () => {
          if (!g.suspended && !await ask(`إيقاف ${g.name}؟`, `البرنامج هيقف عند ${mine.length ? people(mine.length) : 'كل اللي فيها'} خلال ساعة لو متصلين، و24 ساعة بالكتير من غير نت. تقدري تشغّليهم تاني في أي وقت.`, 'إيقاف الكل')) return;
          if (await run(async () => { await api(path, { action: g.suspended ? 'resume' : 'suspend' }); await load(); })) toast(g.suspended ? 'المجموعة اشتغلت تاني' : 'تم إيقاف المجموعة');
        }, '', g.suspended ? 'play' : 'pause'),
        el('button', { type: 'button', class: 'icon', title: 'تعديل المجموعة', 'aria-label': 'تعديل المجموعة', on: () => editGroup(g) }, icon('edit'))),
      mine.length ? el('div', { class: 'progress' }, el('span', {}, el('b', {}, String(on)), ` فعّلوا من ${mine.length}`), meter(on, mine.length)) : '',
      mine.length ? el('div', { class: 'people' }, mine.map(s => person(s, g))) : el('p', { class: 'empty' }, 'لسه مفيش حد في المجموعة دي. اضغطي «إضافة شخص».'));
  }));
}
const people = n => count(n, 'شخص واحد', 'شخصين', 'أشخاص', 'شخص');
const groupPeople = g => subs.filter(s => s.group && s.group.id === g.id).sort((a, b) => a.customer.localeCompare(b.customer, 'ar', { numeric: true }));
function meter(on, total) {
  const box = el('div', { class: 'meter', 'aria-hidden': 'true' });
  if (total <= 20) box.append(...Array.from({ length: total }, (_, i) => el('i', { class: i < on ? 'on' : '' })));
  else { const bar = el('i', { class: 'on whole' }); bar.style.width = on / total * 100 + '%'; box.append(bar); box.classList.add('solid'); }
  return box;
}
function person(s, g) {
  const [state, cls] = s.kind === 'dead' ? ['منتهي', 'dead'] : s.off ? ['موقوف', 'off'] : s.devices ? ['شغال', 'on'] : s.blocked ? ['جهازه محظور', 'off'] : ['لسه ما فعّلش', 'wait'];
  const early = s.kind !== 'dead' && s.expires < g.expires - DAY ? `، ينتهي ${dateText(s.expires)}` : '';
  return el('div', { class: 'person' }, el('button', { type: 'button', class: 'name', title: 'تفاصيل', on: () => openCustomer(s.id) }, el('bdi', {}, s.customer)), el('span', { class: 'state ' + cls }, state + early),
    el('button', { type: 'button', class: 'link', 'aria-label': 'حذف ' + s.customer, on: async () => {
      if (!await ask(`حذف ${s.customer}؟`, 'الكود بتاعه هيتمسح نهائيًا ومش هينفع يرجع. باقي المجموعة مش هتتأثر.', 'حذف نهائي', true)) return;
      if (await run(async () => { await api('/api/subscriptions/' + s.id, { action: 'delete', confirm: s.id }); await load(); })) toast('تم الحذف');
    } }, 'حذف'));
}

// ---------- dialogs ----------
function openDialog(title, ...body) {
  const d = $('dialog'), error = el('p', { class: 'error', role: 'alert' });
  const form = el('form', { noValidate: true }, el('div', { class: 'title' }, el('h2', {}, title), el('button', { type: 'button', class: 'icon bare', 'aria-label': 'إغلاق', on: () => d.requestClose ? d.requestClose() : d.close() }, icon('close'))), ...body, error);
  d.oncancel = null; d.replaceChildren(form); if (!d.open) d.showModal();
  return { d, form, error };
}
const field = (label, input) => el('label', { class: 'field' }, label, input);
function nameInput(value = '') { return el('input', { type: 'text', maxLength: 120, value, autocomplete: 'off' }); }
const needName = input => { const v = input.value.trim(); if (!v) { input.focus(); throw new Error('اكتبي الاسم الأول.'); } return v; };

function newCustomer() {
  const name = nameInput(), devices = stepper(1, 20, 'عدد الأجهزة'), hint = el('p', { class: 'muted' }), picker = durationPicker('1y', sync), submit = el('button', { class: 'btn primary wide' }, 'إنشاء كود التفعيل');
  function sync() { const v = picker.value(Date.now()); hint.textContent = v ? (isLifetime(v.end) ? 'من غير تاريخ انتهاء' : 'ينتهي ' + dateText(v.end)) : 'حددي المدة'; submit.disabled = !v; }
  sync();
  const { form, error } = openDialog('اشتراك جديد', field('اسم العميل', name), el('div', { class: 'field' }, 'المدة', picker.element, hint), el('div', { class: 'between' }, el('h3', {}, 'عدد الأجهزة'), devices.element));
  form.append(submit); name.focus();
  form.onsubmit = e => {
    e.preventDefault();
    run(async () => {
      const customer = needName(name), v = picker.value(Date.now()); if (!v) return;
      const made = await api('/api/subscriptions', { customer, maxDevices: devices.value(), ...v.data });
      showCode(customer, made.key, v.end, devices.value()); // before anything else can fail: this key is never shown again
      selected = made.id; await load().catch(err => toast(err.message, true));
    }, error);
  };
}
/** one more code inside a group, ending with the group */
function addPerson(g) {
  if (g.expires <= Date.now()) { toast('المجموعة منتهية. جدديها الأول.', true); return; }
  const used = groupPeople(g).map(s => s.customer.startsWith(g.name + ' ') ? Number(s.customer.slice(g.name.length + 1)) || 0 : 0);
  const name = nameInput(`${g.name} ${Math.max(0, groupPeople(g).length, ...used) + 1}`), { form, error } = openDialog('إضافة شخص', field('الاسم', name), el('p', { class: 'muted' }, `كود لجهاز واحد، ${isLifetime(g.expires) ? 'مدى الحياة' : 'ينتهي مع المجموعة ' + dateText(g.expires)}.`));
  form.append(el('button', { class: 'btn primary wide' }, 'إنشاء الكود')); name.select();
  form.onsubmit = e => {
    e.preventDefault();
    run(async () => {
      const customer = needName(name), made = await api('/api/subscriptions', { customer, maxDevices: 1, groupId: g.id, until: new Date(g.expires).toISOString() });
      showCode(customer, made.key, g.expires, 1);
      await load().catch(err => toast(err.message, true));
    }, error);
  };
}
function showCode(customer, key, end, devices) {
  let saved = false;
  const term = isLifetime(end) ? 'مدى الحياة' : 'ينتهي ' + dateText(end);
  const message = `مرحبًا ${customer}\nاشتراكك في Splitora جاهز (${term}).\n\nكود التفعيل:\n${key}\n\nالصقيه في شاشة «تفعيل الاشتراك» جوه البرنامج.`;
  const code = el('div', { class: 'code' }, key);
  const copy = btn('نسخ الكود', async () => {
    try { await navigator.clipboard.writeText(key); saved = true; toast('تم نسخ الكود'); }
    catch { getSelection().selectAllChildren(code); saved = true; toast('الكود متحدد، اضغطي Ctrl+C', true); }
  }, 'primary');
  const send = el('a', { class: 'btn', href: 'https://wa.me/?text=' + encodeURIComponent(message), target: '_blank', rel: 'noopener noreferrer', on: () => { saved = true; } }, 'إرسال واتساب');
  const { d } = openDialog(`كود ${customer} جاهز`, el('p', { class: 'muted' }, `${term}، ${count(devices, 'جهاز واحد', 'جهازين', 'أجهزة', 'جهاز')}`), code, el('div', { class: 'pair' }, copy, send), el('p', { class: 'warn' }, 'الكود بيظهر مرة واحدة بس. انسخيه قبل ما تقفلي.'));
  guard(d, () => saved, 'الكود مش هيظهر تاني، وهتضطري تعملي اشتراك جديد.'); copy.focus();
}
/** keeps a dialog with unseen codes from closing by accident */
function guard(d, done, text) {
  const leave = async () => { if (done() || await ask('تقفلي من غير نسخ؟', text, 'قفل من غير نسخ', true)) { d.oncancel = null; d.close(); } };
  d.oncancel = e => { e.preventDefault(); leave(); };
  d.querySelector('.title .icon').onclick = leave;
}
function showCodes(title, codes, end) {
  const left = new Set(codes.map(c => c.key)), term = isLifetime(end) ? 'مدى الحياة' : 'لحد ' + dateText(end);
  const all = codes.map(c => `${c.name}\n${c.key}`).join('\n\n');
  const put = async (text, keys, ok) => { try { await navigator.clipboard.writeText(text); } catch { toast('المتصفح منع النسخ. علّمي على الكود وانسخيه بإيدك.', true); return; } keys.forEach(k => left.delete(k)); toast(ok); };
  const copyAll = btn('نسخ كل الأكواد', () => put(all, codes.map(c => c.key), 'تم نسخ كل الأكواد'), 'primary');
  const message = `أكواد تفعيل Splitora (${term}).\nكل كود لجهاز واحد.\n\n${all}\n\nالكود يتلصق في شاشة «تفعيل الاشتراك» جوه البرنامج.`;
  // a very long message does not survive inside a link
  const send = codes.length <= 20 && el('a', { class: 'btn', href: 'https://wa.me/?text=' + encodeURIComponent(message), target: '_blank', rel: 'noopener noreferrer', on: () => left.clear() }, 'إرسال واتساب');
  const { d } = openDialog(title, el('p', { class: 'muted' }, `${people(codes.length)}، كل كود لجهاز واحد، ${term}`),
    el('div', { class: 'codes' }, codes.map(c => { const b = btn('نسخ', async () => { await put(c.key, [c.key], `تم نسخ كود ${c.name}`); if (!left.has(c.key)) b.textContent = 'اتنسخ'; }); return el('div', {}, el('b', {}, el('bdi', {}, c.name)), el('code', { title: c.key }, c.key), b); })),
    send ? el('div', { class: 'pair' }, copyAll, send) : copyAll, el('p', { class: 'warn' }, 'الأكواد بتظهر مرة واحدة بس. انسخيها قبل ما تقفلي.'));
  guard(d, () => !left.size, 'فيه أكواد لسه ما اتنسختش، ومش هتظهر تاني.'); copyAll.focus();
}
function renameDialog(s) {
  const name = nameInput(s.customer), { d, form, error } = openDialog('تعديل اسم العميل', field('اسم العميل', name));
  form.append(el('button', { class: 'btn primary wide' }, 'حفظ الاسم')); name.select();
  form.onsubmit = async e => { e.preventDefault(); if (await run(async () => { await api('/api/subscriptions/' + s.id, { action: 'rename', customer: needName(name) }); await load(); }, error)) { d.close(); toast('تم حفظ الاسم'); } };
}
function newGroup() {
  const name = nameInput(), hint = el('p', { class: 'muted' }), submit = el('button', { class: 'btn primary wide' }); name.maxLength = 110;
  const size = stepper(5, 100, 'عدد الأشخاص', sync), picker = durationPicker('1y', sync);
  function sync() { const v = picker.value(Date.now()); hint.textContent = v ? (isLifetime(v.end) ? 'من غير تاريخ انتهاء' : 'تنتهي ' + dateText(v.end)) : 'حددي المدة'; submit.disabled = !v; submit.textContent = 'إنشاء ' + count(size.value(), 'كود واحد', 'كودين', 'أكواد', 'كود'); }
  sync();
  const { form, error } = openDialog('مجموعة جديدة', field('اسم السنتر أو الشركة', name), el('div', { class: 'between' }, el('h3', {}, 'كام شخص؟'), size.element), el('div', { class: 'field' }, 'المدة', picker.element, hint)); form.append(submit); name.focus();
  form.onsubmit = e => {
    e.preventDefault();
    run(async () => {
      const title = needName(name), v = picker.value(Date.now()); if (!v) return;
      const made = await api('/api/groups', { name: title, people: size.value(), ...v.data });
      showCodes(`أكواد ${title} جاهزة`, made.codes, v.end); // first: these keys are never shown again
      await load().catch(err => toast(err.message, true));
    }, error);
  };
}
function editGroup(g) {
  const name = nameInput(g.name), n = groupPeople(g).length, { d, form, error } = openDialog('تعديل المجموعة', field('اسم السنتر أو الشركة', name)); name.maxLength = 110;
  form.append(el('button', { class: 'btn primary wide' }, 'حفظ الاسم'), el('button', { type: 'button', class: 'link', on: async () => {
    if (!await ask(`حذف ${g.name}؟`, n ? `هيتمسح معاها ${count(n, 'كود واحد', 'كودين', 'أكواد', 'كود')} نهائيًا، والبرنامج هيقف عند أصحابها. لو عايزة توقفيهم لفترة، استخدمي «إيقاف الكل».` : 'المجموعة فاضية وهتتمسح نهائيًا.', 'حذف نهائي', true)) return;
    if (await run(async () => { await api('/api/groups/' + g.id, { action: 'delete', confirm: g.id, people: n }); await load(); }, error)) { d.close(); toast('تم حذف المجموعة'); }
  } }, 'حذف المجموعة'));
  form.onsubmit = async e => { e.preventDefault(); if (await run(async () => { await api('/api/groups/' + g.id, { action: 'edit', name: needName(name) }); await load(); }, error)) { d.close(); toast('تم حفظ الاسم'); } };
}
function renewGroup(g) {
  const submit = el('button', { class: 'btn primary wide' }), base = () => Math.max(Date.now(), g.expires), picker = durationPicker('', sync);
  function sync() { const v = picker.value(base()); submit.disabled = !v; submit.textContent = !v ? 'اختاري المدة' : (v.end < g.expires ? 'تقصير ' : 'تجديد ') + endText(v.end); }
  sync(); const { d, form, error } = openDialog(`تجديد ${g.name}`, el('p', { class: 'muted' }, 'المدة هتتغير لكل اللي في المجموعة.'), picker.element); form.append(submit);
  form.onsubmit = async e => { e.preventDefault(); const v = picker.value(base()); if (v && await run(async () => { await api('/api/groups/' + g.id, { action: 'renew', ...v.data }); await load(); }, error)) { d.close(); toast('تم تجديد المجموعة ' + endText(v.end)); } };
}

// ---------- shell ----------
function applyTheme(next) {
  if (next) { document.documentElement.dataset.theme = next; try { localStorage.setItem('splitora-panel-theme', next); } catch { /* not remembered */ } }
  const dark = document.documentElement.dataset.theme === 'dark', b = $('theme'), label = dark ? 'الوضع النهاري' : 'الوضع الداكن';
  b.querySelector('use').setAttribute('href', dark ? '#i-sun' : '#i-moon'); b.title = label; b.setAttribute('aria-label', label);
}
applyTheme();
$('theme').onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
$('loginForm').onsubmit = e => {
  e.preventDefault();
  run(async () => {
    token = $('token').value.trim(); $('app').hidden = false;
    try { await load(); } catch (err) { token = ''; $('app').hidden = true; throw err; }
    $('token').value = ''; $('login').hidden = true;
  }, $('loginError'));
};
$('logout').onclick = () => {
  token = ''; subs = []; groups = []; selected = null; filter = ''; view = 'customers'; detailFor++;
  for (const id of ['timeline', 'detail', 'groupList', 'filters', 'dialog']) $(id).replaceChildren();
  toastNode.className = ''; $('search').value = ''; $('detail').classList.remove('open'); $('app').hidden = true; $('login').hidden = false; $('token').focus();
};
const go = v => { view = v; $('search').value = ''; $('detail').classList.remove('open'); render(); };
$('tabCustomers').onclick = () => go('customers'); $('tabGroups').onclick = () => go('groups');
$('create').onclick = () => view === 'customers' ? newCustomer() : newGroup();
$('reload').onclick = async () => { if (await run(load)) toast('القائمة اتحدثت'); };
$('search').oninput = () => view === 'customers' ? renderTimeline() : renderGroups();
let resizeTimer, width = innerWidth;
addEventListener('resize', () => { if (innerWidth === width) return; width = innerWidth; clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (token) view === 'customers' ? renderTimeline() : renderGroups(); }, 120); });
