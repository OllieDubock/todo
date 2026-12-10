(() => {
'use strict';
const L = TodoLogic;
const { today, hhmm, addDays, nextDue, nl, clean, cleanLists, seed, isOverdue, groupOf, GROUPS, streak, uid, repeatLabel, PORD } = L;
const $ = id => document.getElementById(id);
const list = $('list');
const PRI = { low: 'Low', med: 'Medium', high: 'High' };
const REPEATS = [['', 'No repeat'], ['daily', 'Daily'], ['weekdays', 'Weekdays'], ['weekly', 'Weekly'], ['biweekly', 'Every 2 weeks'], ['monthly', 'Monthly']];
const KEY = 'todo-app-v4', PREFS = 'todo-prefs';

/* ---------- state ---------- */
let tasks, archive = [], lists;
function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.tasks)) return { tasks: clean(s.tasks) || [], archive: clean(s.archive) || [], lists: cleanLists(s.lists) };
  } catch {}
  for (const k of ['todo-app-v3', 'todo-app-v2']) {
    try { const r = clean(JSON.parse(localStorage.getItem(k))); if (r) return { tasks: r, archive: [], lists: cleanLists() }; } catch {}
  }
  const s = seed(); return { tasks: s.tasks, archive: [], lists: s.lists };
}
function applyState(s) {
  tasks = s.tasks; archive = s.archive; lists = s.lists;
  const ids = new Set(lists.map(l => l.id));
  tasks.forEach(t => { if (!ids.has(t.list)) t.list = 'inbox'; });
}
applyState(loadState());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ v: 4, tasks, archive, lists })); } catch {} };

let prefs = { filter: 'all', sort: 'manual', tagFilter: '', group: false, list: '*' };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS)) || {}); } catch {}
if (!['all', 'active', 'done'].includes(prefs.filter)) prefs.filter = 'all';
if (!['manual', 'due', 'pri'].includes(prefs.sort)) prefs.sort = 'manual';
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch {} };
let query = '';
const open = new Set();
let focusSub = null;

const announce = m => { $('live').textContent = ''; setTimeout(() => $('live').textContent = m, 20); };
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const k in props || {}) {
    const v = props[k];
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e[k] = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v);
  }
  kids.flat().forEach(c => c != null && e.append(c));
  return e;
}

/* ---------- toast / undo ---------- */
let toastFn = null, toastLabel = '', toastT;
function toast(msg, label, fn) {
  toastFn = fn; toastLabel = label;
  $('toastMsg').textContent = msg; $('toastBtn').textContent = label || ''; $('toastBtn').hidden = !label;
  $('toast').classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => { $('toast').classList.remove('show'); toastFn = null; }, 7000);
}
$('toastBtn').onclick = () => { const f = toastFn; $('toast').classList.remove('show'); toastFn = null; f && f(); };
const undoable = (msg, fn) => toast(msg, 'Undo', () => { fn(); save(); render(); announce('Restored'); });
const snapshot = () => { const t = tasks.slice(), a = archive.slice(), l = lists.slice(); return () => { tasks = t; archive = a; lists = l; }; };

/* ---------- derived ---------- */
const reorderable = () => prefs.filter === 'all' && prefs.sort === 'manual' && !query && !prefs.tagFilter && !prefs.group;
const visible = t => {
  if (prefs.list !== '*' && t.list !== prefs.list) return false;
  if (prefs.filter !== 'all' && (prefs.filter === 'done') !== t.done) return false;
  if (prefs.tagFilter && t.tag !== prefs.tagFilter) return false;
  if (query) {
    const q = query.toLowerCase();
    if (!(t.text + ' ' + t.notes + ' ' + t.tag + ' ' + t.subs.map(s => s.text).join(' ')).toLowerCase().includes(q)) return false;
  }
  return true;
};
const dueKey = t => (t.due || '9') + (t.time || '24:00');
function shown() {
  const v = tasks.filter(visible);
  if (prefs.group) {
    const td = today(), now = hhmm();
    const rank = t => GROUPS.indexOf(groupOf(t, td, now));
    return v.map((t, i) => [t, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || (dueKey(a[0]) < dueKey(b[0]) ? -1 : dueKey(a[0]) > dueKey(b[0]) ? 1 : a[1] - b[1])).map(x => x[0]);
  }
  if (prefs.sort === 'due') v.sort((a, b) => dueKey(a) < dueKey(b) ? -1 : dueKey(a) > dueKey(b) ? 1 : 0);
  else if (prefs.sort === 'pri') v.sort((a, b) => PORD[a.pri] - PORD[b.pri]);
  return v;
}

/* ---------- rows ---------- */
const fmtDue = t => {
  const [y, m, d] = t.due.split('-').map(Number);
  const s = new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return t.time ? `${s}, ${t.time}` : s;
};
function fillMeta(t, box) {
  box.textContent = '';
  box.append(h('span', { class: 'pri ' + t.pri, text: PRI[t.pri] }));
  if (t.due) { const od = isOverdue(t); box.append(h('span', { class: 'due' + (od ? ' over' : ''), text: (od ? 'Overdue · ' : 'Due ') + fmtDue(t) })); }
  if (t.repeat) box.append(h('span', { text: '↻ ' + repeatLabel(t.repeat) }));
  if (t.tag) box.append(h('span', { class: 'tag', text: '#' + t.tag }));
  if (prefs.list === '*' && t.list !== 'inbox') { const l = lists.find(x => x.id === t.list); if (l) box.append(h('span', { text: '▤ ' + l.name })); }
  if (t.subs.length) box.append(h('span', { text: `☑ ${t.subs.filter(s => s.done).length}/${t.subs.length}` }));
  if (t.snooze > Date.now()) box.append(h('span', { text: '💤 snoozed' }));
  if (t.notes) box.append(h('span', { text: '✎ note' }));
}
function beginEdit(t, sp) {
  const inp = h('input', { type: 'text', class: 'edit', maxlength: 200, 'aria-label': 'Edit task' }); inp.value = t.text;
  sp.replaceWith(inp); inp.focus(); inp.select();
  let fin = false;
  const end = ok => { if (fin) return; fin = true; const v = inp.value.trim(); if (ok && v) { t.text = v; save(); } sp.textContent = t.text; inp.replaceWith(sp); };
  inp.onkeydown = e => { if (e.key === 'Enter') end(true); else if (e.key === 'Escape') { e.stopPropagation(); end(false); } };
  inp.onblur = () => end(true);
}
function toggle(t, li, meta, cb) {
  t.done = !t.done; t.doneAt = t.done ? today() : '';
  cb.checked = t.done; li.classList.toggle('done', t.done); fillMeta(t, meta);
  if (t.done && t.repeat && !t.spawned) {
    t.spawned = true;
    tasks.splice(tasks.indexOf(t) + 1, 0, { ...t, id: uid(), done: false, doneAt: '', spawned: false, snooze: 0,
      due: nextDue(t.due, t.repeat, today()), subs: t.subs.map(s => ({ ...s, id: uid(), done: false })) });
    setTimeout(render, 350);
  } else if (!visible(t) || prefs.group) setTimeout(render, 450);
  save(); stats(); announce(`${t.text} ${t.done ? 'completed' : 'marked active'}`);
}
function removeTask(t, li) {
  const restore = snapshot();
  li.classList.add('removing');
  setTimeout(() => { tasks = tasks.filter(x => x !== t); save(); render(); undoable('Task deleted', restore); announce('Task deleted'); }, 300);
}
function move(t, dir) {
  const v = shown(), n = v[v.indexOf(t) + dir]; if (!n) return;
  const a = tasks.indexOf(t), b = tasks.indexOf(n); tasks[a] = n; tasks[b] = t; save(); render();
  list.querySelector(`li[data-id="${t.id}"] .${dir < 0 ? 'up' : 'dn'}`)?.focus();
}
function swipe(main, li, t, meta, cb) {
  let sx = 0, sy = 0, dx = 0, id = null, on = false;
  main.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || e.target.closest('button,input,textarea,select')) return;
    sx = e.clientX; sy = e.clientY; dx = 0; id = e.pointerId; on = false;
  });
  main.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return;
    const x = e.clientX - sx, y = e.clientY - sy;
    if (!on) {
      if (Math.abs(x) > 12 && Math.abs(x) > Math.abs(y) * 1.5) { on = true; try { main.setPointerCapture(id); } catch {} main.style.transition = 'none'; } else return;
    }
    dx = x; main.style.transform = `translateX(${dx}px)`;
    li.dataset.sw = Math.abs(dx) > 90 ? (dx > 0 ? 'ok' : 'del') : '';
  });
  const end = e => {
    if (e.pointerId !== id) return;
    id = null; main.style.transition = 'transform .2s'; main.style.transform = ''; delete li.dataset.sw;
    if (on) { if (dx > 90) toggle(t, li, meta, cb); else if (dx < -90) removeTask(t, li); }
    on = false;
  };
  main.addEventListener('pointerup', end); main.addEventListener('pointercancel', end);
}
function detail(t, meta) {
  const upd = () => { save(); fillMeta(t, meta); };
  const notes = h('textarea', { placeholder: 'Notes…', 'aria-label': 'Notes', maxlength: 2000 }); notes.value = t.notes;
  notes.oninput = () => { t.notes = notes.value; upd(); };
  const due = h('input', { type: 'date', 'aria-label': 'Due date' }); due.value = t.due;
  due.onchange = () => { t.due = due.value; upd(); };
  const time = h('input', { type: 'time', 'aria-label': 'Due time' }); time.value = t.time;
  time.onchange = () => { t.time = time.value; upd(); };
  const pri = h('select', { 'aria-label': 'Priority' }, Object.keys(PRI).map(k => h('option', { value: k, text: PRI[k] }))); pri.value = t.pri;
  pri.onchange = () => { t.pri = pri.value; upd(); };
  const reps = REPEATS.slice(); if (t.repeat && !reps.some(r => r[0] === t.repeat)) reps.push([t.repeat, repeatLabel(t.repeat)]);
  const rep = h('select', { 'aria-label': 'Repeat' }, reps.map(([v, l]) => h('option', { value: v, text: l }))); rep.value = t.repeat;
  rep.onchange = () => { t.repeat = rep.value; t.spawned = false; upd(); };
  const tag = h('input', { type: 'text', placeholder: 'Tag', 'aria-label': 'Tag', maxlength: 24 }); tag.value = t.tag;
  tag.onchange = () => { t.tag = tag.value.replace(/^#/, '').trim().toLowerCase(); save(); render(); };
  const lst = h('select', { 'aria-label': 'List' }, lists.map(l => h('option', { value: l.id, text: l.name }))); lst.value = t.list;
  lst.onchange = () => { t.list = lst.value; save(); render(); };
  const snooze = h('div', { class: 'snooze' }, 'Snooze:',
    h('button', { class: 'chip', type: 'button', text: '1 hour', onclick: () => { t.snooze = Date.now() + 3600e3; upd(); announce('Snoozed for an hour'); } }),
    h('button', { class: 'chip', type: 'button', text: 'Tomorrow', onclick: () => { t.due = addDays(t.due && t.due > today() ? t.due : today(), 1); t.snooze = 0; save(); render(); } }));
  const subs = h('ul', { class: 'subs' }, t.subs.map(s => {
    const c = h('input', { type: 'checkbox', class: 'cb', 'aria-label': `Complete subtask ${s.text}` }); c.checked = s.done;
    const row = h('li', { class: s.done ? 'done' : '' });
    c.onchange = () => { s.done = c.checked; row.classList.toggle('done', s.done); upd(); };
    row.append(c, h('span', { text: s.text }), h('button', { class: 'ib del', type: 'button', 'aria-label': 'Delete subtask', text: '×', onclick: () => { t.subs = t.subs.filter(z => z !== s); focusSub = t.id; save(); render(); } }));
    return row;
  }));
  const add = h('input', { type: 'text', class: 'subadd', placeholder: 'Add subtask and press Enter', 'aria-label': 'Add subtask', maxlength: 200 });
  add.onkeydown = e => { if (e.key === 'Enter' && add.value.trim()) { t.subs.push({ id: uid(), text: add.value.trim(), done: false }); focusSub = t.id; save(); render(); } };
  return h('div', { class: 'detail' }, notes, h('div', { class: 'grid' }, due, time, pri, rep, tag, lst), snooze, subs, add);
}
function el(t) {
  const li = h('li', { 'data-id': t.id, class: (t.done ? 'done ' : '') + (open.has(t.id) ? 'open' : '') });
  const main = h('div', { class: 'main' });
  main.draggable = reorderable() && matchMedia('(pointer:fine)').matches;
  const cb = h('input', { type: 'checkbox', class: 'cb', 'aria-label': `Complete "${t.text}"` }); cb.checked = t.done;
  const sp = h('span', { class: 'label', title: 'Double-click to rename', text: t.text }); sp.ondblclick = () => beginEdit(t, sp);
  const meta = h('div', { class: 'meta' }); fillMeta(t, meta);
  cb.onchange = () => toggle(t, li, meta, cb);
  const acts = h('div', { class: 'acts' });
  if (reorderable()) acts.append(
    h('button', { class: 'ib up', type: 'button', 'aria-label': 'Move up', text: '▲', onclick: () => move(t, -1) }),
    h('button', { class: 'ib dn', type: 'button', 'aria-label': 'Move down', text: '▼', onclick: () => move(t, 1) }));
  acts.append(
    h('button', { class: 'ib', type: 'button', 'aria-label': 'Details', 'aria-expanded': String(open.has(t.id)), text: '⋯', onclick: () => { open.has(t.id) ? open.delete(t.id) : open.add(t.id); render(); } }),
    h('button', { class: 'ib del', type: 'button', 'aria-label': `Delete "${t.text}"`, text: '×', onclick: () => removeTask(t, li) }));
  main.append(cb, h('div', { class: 'body' }, sp, meta), acts);
  li.append(main);
  if (open.has(t.id)) li.append(detail(t, meta));
  swipe(main, li, t, meta, cb);
  main.ondragstart = e => { li.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.id); };
  main.ondragend = () => { li.classList.remove('dragging'); list.querySelectorAll('.over').forEach(x => x.classList.remove('over')); };
  li.ondragover = e => { if (!reorderable()) return; e.preventDefault(); list.querySelectorAll('.over').forEach(x => x.classList.remove('over')); li.classList.add('over'); };
  li.ondrop = e => {
    if (!reorderable()) return; e.preventDefault();
    const from = tasks.findIndex(x => String(x.id) === e.dataTransfer.getData('text/plain')), to = tasks.indexOf(t);
    if (from >= 0 && from !== to) { const [it] = tasks.splice(from, 1); tasks.splice(to, 0, it); save(); }
    render();
  };
  return li;
}

/* ---------- render ---------- */
function render() {
  if (document.activeElement?.classList.contains('edit')) return;
  list.textContent = '';
  let last = null;
  const td = today(), now = hhmm();
  shown().forEach(t => {
    if (prefs.group) { const g = groupOf(t, td, now); if (g !== last) { list.append(h('li', { class: 'sec', text: g })); last = g; } }
    list.append(el(t));
  });
  renderLists(); syncTags(); stats();
  if (!$('history').hidden) renderHistory();
  if (focusSub != null) { list.querySelector(`li[data-id="${focusSub}"] .subadd`)?.focus(); focusSub = null; }
}
function renderLists() {
  const box = $('lists'); box.textContent = '';
  const chip = (id, name) => h('button', { class: 'chip' + (prefs.list === id ? ' on' : ''), role: 'tab', 'aria-selected': String(prefs.list === id), text: name, onclick: () => { prefs.list = id; savePrefs(); render(); } });
  box.append(chip('*', 'All lists'), ...lists.map(l => chip(l.id, l.name)));
  box.append(h('button', { class: 'chip ghost', text: '+ List', onclick: () => {
    const name = (prompt('New list name') || '').trim().slice(0, 24); if (!name) return;
    const l = { id: 'l' + uid(), name }; lists.push(l); prefs.list = l.id; save(); savePrefs(); render();
  } }));
  if (prefs.list !== '*' && prefs.list !== 'inbox') box.append(h('button', { class: 'chip ghost', text: '✎ Edit list', onclick: () => {
    const l = lists.find(x => x.id === prefs.list); if (!l) return;
    const v = prompt('Rename list (leave empty to delete it and move its tasks to Inbox)', l.name); if (v === null) return;
    const name = v.trim().slice(0, 24);
    if (name) l.name = name;
    else { const r = snapshot(); const prev = tasks.map(t => t.list); tasks.forEach(t => { if (t.list === l.id) t.list = 'inbox'; }); lists = lists.filter(x => x !== l); prefs.list = 'inbox'; savePrefs();
      undoable('List deleted', () => { r(); tasks.forEach((t, i) => t.list = prev[i]); }); }
    save(); render();
  } }));
}
function syncTags() {
  const sel = $('tagf'), tags = [...new Set(tasks.map(t => t.tag).filter(Boolean))].sort();
  if (prefs.tagFilter && !tags.includes(prefs.tagFilter)) prefs.tagFilter = '';
  sel.textContent = ''; sel.append(h('option', { value: '', text: 'All tags' }), ...tags.map(g => h('option', { value: g, text: '#' + g })));
  sel.value = prefs.tagFilter;
}
let wasAll = false;
function stats() {
  const n = tasks.length, doneN = tasks.filter(t => t.done).length, left = n - doneN, all = n > 0 && left === 0;
  $('count').textContent = !n ? 'Nothing here yet' : all ? '🎉 All done — nice work!' : `${left} of ${n} remaining`;
  $('barfill').style.width = (n ? doneN / n * 100 : 0) + '%'; $('bar').classList.toggle('full', all);
  $('bar').setAttribute('aria-valuenow', n ? Math.round(doneN / n * 100) : 0);
  if (all && !wasAll) { $('count').classList.remove('pop'); void $('count').offsetWidth; $('count').classList.add('pop'); }
  wasAll = all;
  const s = streak(new Set([...tasks, ...archive].map(t => t.doneAt).filter(Boolean)));
  $('left').textContent = n ? `${doneN} completed` + (s >= 2 ? ` · 🔥 ${s}-day streak` : '') : '';
  $('clear').textContent = doneN ? 'Clear completed' : '';
  const rows = list.querySelectorAll(':scope>li:not(.empty):not(.sec):not(.removing)').length;
  let e = list.querySelector(':scope>.empty');
  if (!rows && !e) list.append(h('li', { class: 'empty', text: n ? 'Nothing matches this view.' : 'All clear. Add a task above.' }));
  else if (rows && e) e.remove();
}
function renderHistory() {
  const box = $('history'); box.textContent = '';
  const dates = new Set([...tasks, ...archive].map(t => t.doneAt).filter(Boolean));
  const total = tasks.filter(t => t.done).length + archive.length;
  box.append(h('p', { text: `🔥 ${streak(dates)}-day streak · ${total} tasks completed · ${archive.length} archived` }));
  archive.slice(-30).reverse().forEach(t => box.append(h('div', { class: 'hrow' }, h('span', { text: `${t.doneAt || ''}  ${t.text}` }),
    h('button', { class: 'link', text: 'Restore', onclick: () => { archive = archive.filter(x => x !== t); tasks.push({ ...t, done: false, doneAt: '', spawned: false }); save(); render(); } }))));
  if (archive.length) box.append(h('button', { class: 'link', text: 'Delete all history', onclick: () => { const r = snapshot(); archive = []; undoable('History deleted', r); save(); render(); } }));
  else box.append(h('p', { text: 'Cleared tasks are archived here.' }));
}

/* ---------- controls ---------- */
function syncControls() {
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.f === prefs.filter));
  $('sort').value = prefs.sort; $('group').classList.toggle('on', prefs.group); $('group').setAttribute('aria-pressed', String(prefs.group));
}
$('tabs').onclick = e => { if (e.target.dataset.f) { prefs.filter = e.target.dataset.f; savePrefs(); syncControls(); render(); } };
$('search').oninput = e => { query = e.target.value.trim(); render(); };
$('sort').onchange = e => { prefs.sort = e.target.value; savePrefs(); render(); };
$('tagf').onchange = e => { prefs.tagFilter = e.target.value; savePrefs(); render(); };
$('group').onclick = () => { prefs.group = !prefs.group; savePrefs(); syncControls(); render(); };
$('clear').onclick = () => {
  const r = snapshot(), done = tasks.filter(t => t.done);
  list.querySelectorAll('li.done').forEach(li => li.classList.add('removing'));
  setTimeout(() => { archive = archive.concat(done).slice(-500); tasks = tasks.filter(t => !t.done); save(); render(); undoable(`Archived ${done.length} completed`, r); }, 300);
};

const sheet = $('form');
const sheetOpen = () => { sheet.classList.add('open'); $('backdrop').classList.add('show'); $('input').focus(); };
const sheetClose = () => { sheet.classList.remove('open'); $('backdrop').classList.remove('show'); };
$('fab').onclick = sheetOpen; $('backdrop').onclick = sheetClose; $('closeSheet').onclick = sheetClose;
sheet.onsubmit = e => {
  e.preventDefault();
  const raw = $('input').value.trim(); if (!raw) return;
  const p = nl(raw);
  tasks.push({ id: uid(), text: p.text, done: false, doneAt: '', spawned: false, notes: '', subs: [], snooze: 0,
    pri: p.pri || $('pri').value, due: p.due || $('due').value, time: p.time || $('time').value, repeat: p.repeat || $('repeat').value,
    tag: p.tag || $('tag').value.replace(/^#/, '').trim().toLowerCase(), list: prefs.list === '*' ? 'inbox' : prefs.list });
  save();
  ['input', 'due', 'time', 'tag', 'repeat'].forEach(id => $(id).value = '');
  if (prefs.filter === 'done') { prefs.filter = 'all'; savePrefs(); syncControls(); }
  render(); sheetClose(); announce('Task added');
};

/* voice input */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (!SR) $('mic').hidden = true;
else $('mic').onclick = () => {
  const r = new SR(); r.lang = navigator.language; r.interimResults = false;
  r.onstart = () => $('mic').classList.add('on'); r.onend = () => $('mic').classList.remove('on');
  r.onresult = e => { $('input').value = e.results[0][0].transcript; $('input').focus(); };
  r.onerror = () => announce('Voice input unavailable');
  try { r.start(); } catch {}
};

/* ---------- import / export / backup ---------- */
async function exportFile() {
  const json = JSON.stringify({ v: 4, tasks, archive, lists }, null, 2);
  try {
    if (window.showSaveFilePicker) {
      const f = await showSaveFilePicker({ suggestedName: 'tasks.json', types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }] });
      const w = await f.createWritable(); await w.write(json); await w.close();
    } else {
      const a = h('a', { href: URL.createObjectURL(new Blob([json], { type: 'application/json' })), download: 'tasks.json' });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    localStorage.setItem('todo-lastbackup', String(Date.now()));
  } catch (e) { if (e?.name !== 'AbortError') announce('Export failed'); }
}
$('export').onclick = exportFile;
$('import').onclick = () => $('file').click();
$('file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    const t = clean(Array.isArray(d) ? d : d.tasks); if (!t) throw 0;
    const r = snapshot();
    applyState({ tasks: t, archive: clean(d.archive) || [], lists: cleanLists(d.lists) });
    save(); render(); undoable(`Imported ${t.length} tasks`, r);
  } catch { alert('Could not import: invalid tasks JSON file.'); }
};
function backupNudge() {
  const last = +localStorage.getItem('todo-lastbackup');
  if (!last) { try { localStorage.setItem('todo-lastbackup', String(Date.now())); } catch {} return; }
  if (tasks.length && Date.now() - last > 7 * 864e5) toast('It has been a week since your last backup.', 'Export', exportFile);
}

$('helpBtn').onclick = () => $('help').hidden = !$('help').hidden;
$('historyBtn').onclick = () => { $('history').hidden = !$('history').hidden; if (!$('history').hidden) renderHistory(); };

/* ---------- theme ---------- */
const themes = ['auto', 'light', 'dark'];
let theme = localStorage.getItem('todo-theme') || 'auto';
function applyTheme() {
  if (theme === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme;
  $('theme').textContent = theme[0].toUpperCase() + theme.slice(1);
}
$('theme').onclick = () => { theme = themes[(themes.indexOf(theme) + 1) % 3]; try { localStorage.setItem('todo-theme', theme); } catch {} applyTheme(); };
applyTheme();

/* ---------- service worker + reminders ---------- */
let swReg = null;
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').then(r => swReg = r).catch(() => {});
let remindOn = localStorage.getItem('todo-remind') === '1' && 'Notification' in window && Notification.permission === 'granted';
const paintRemind = () => { $('remind').classList.toggle('on', remindOn); $('remind').textContent = remindOn ? 'Reminders on' : 'Remind'; };
async function notify(title, body) {
  try {
    const r = swReg || (navigator.serviceWorker && /^https?:$/.test(location.protocol) ? await navigator.serviceWorker.ready : null);
    if (r) return r.showNotification(title, { body, icon: 'icon-192.png', tag: body });
    new Notification(title, { body });
  } catch {}
}
function checkReminders() {
  if (!remindOn) return;
  let seen; try { seen = JSON.parse(localStorage.getItem('todo-notified')) || []; } catch { seen = []; }
  const now = Date.now();
  tasks.forEach(t => {
    if (t.done || !t.due || t.snooze > now) return;
    const [y, m, d] = t.due.split('-').map(Number), [hh, mm] = (t.time || '00:00').split(':').map(Number);
    if (new Date(y, m - 1, d, hh, mm).getTime() > now) return;
    const k = `${t.id}:${t.due}:${t.time}:${t.snooze}`;
    if (seen.includes(k)) return;
    seen.push(k); notify(isOverdue(t) ? 'Overdue task' : 'Task due', t.text);
  });
  try { localStorage.setItem('todo-notified', JSON.stringify(seen.slice(-500))); } catch {}
}
$('remind').onclick = async () => {
  if (!('Notification' in window)) { alert('Notifications are not supported in this browser.'); return; }
  if (remindOn) { remindOn = false; localStorage.setItem('todo-remind', '0'); paintRemind(); return; }
  const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  remindOn = p === 'granted';
  try { localStorage.setItem('todo-remind', remindOn ? '1' : '0'); } catch {}
  paintRemind(); if (remindOn) checkReminders(); else alert('Notification permission was not granted.');
};
paintRemind(); setInterval(checkReminders, 60000);

/* ---------- PIN lock (privacy screen) ---------- */
const PINK = 'todo-pin';
const getPin = () => { try { return JSON.parse(localStorage.getItem(PINK)); } catch { return null; } };
async function hashPin(pin, salt) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + pin));
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const canPin = () => !!(window.crypto && crypto.subtle);
function lock() {
  if (!getPin()) return;
  $('lock').hidden = false; $('app').inert = true; $('pinin').value = ''; $('pinerr').textContent = ''; $('pinin').focus();
}
function unlockUI() { $('lock').hidden = true; $('app').inert = false; }
$('lockForm').onsubmit = async e => {
  e.preventDefault();
  const p = getPin(); if (!p) return unlockUI();
  if (await hashPin($('pinin').value, p.salt) === p.hash) unlockUI();
  else { $('pinerr').textContent = 'Wrong PIN'; $('pinin').value = ''; }
};
function paintPin() { const has = !!getPin(); $('lockBtn').textContent = has ? 'Lock' : 'PIN'; $('unpin').hidden = !has; }
$('lockBtn').onclick = async () => {
  if (getPin()) return lock();
  if (!canPin()) { alert('PIN needs a secure context (HTTPS or localhost).'); return; }
  const a = prompt('Choose a PIN (4+ digits). It only hides the app; it does not encrypt your tasks.'); if (!a) return;
  if (!/^\d{4,12}$/.test(a)) { alert('Use 4 to 12 digits.'); return; }
  if (prompt('Repeat the PIN') !== a) { alert('PINs did not match.'); return; }
  const salt = String(uid()); localStorage.setItem(PINK, JSON.stringify({ salt, hash: await hashPin(a, salt) })); paintPin(); announce('PIN set');
};
$('unpin').onclick = async () => {
  const p = getPin(); if (!p) return;
  const a = prompt('Enter your PIN to remove it'); if (a === null) return;
  if (await hashPin(a, p.salt) === p.hash) { localStorage.removeItem(PINK); paintPin(); announce('PIN removed'); } else alert('Wrong PIN');
};
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (getPin() && hiddenAt && Date.now() - hiddenAt > 60000) lock();
});
paintPin();

/* ---------- shortcuts & sync ---------- */
document.addEventListener('keydown', e => {
  const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
  if (e.key === 'Escape') { if (sheet.classList.contains('open')) sheetClose(); if (typing) document.activeElement.blur(); return; }
  if (!typing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (toastLabel === 'Undo' && toastFn) $('toastBtn').click(); return; }
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '/' || e.key === 'n') { e.preventDefault(); sheetOpen(); }
  else if (['1', '2', '3'].includes(e.key)) { prefs.filter = ['all', 'active', 'done'][+e.key - 1]; savePrefs(); syncControls(); render(); }
  else if (e.key === '?') $('help').hidden = !$('help').hidden;
});
window.addEventListener('storage', e => {
  if (e.key === KEY) { applyState(loadState()); render(); }
  else if (e.key === 'todo-theme') { theme = e.newValue || 'auto'; applyTheme(); }
  else if (e.key === PINK) paintPin();
});

/* ---------- boot ---------- */
syncControls(); save(); render(); checkReminders(); backupNudge();
if (getPin()) lock();
window.__todo = { get tasks() { return tasks; }, get archive() { return archive; } };
})();
