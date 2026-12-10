/* Pure task logic: shared by the app (browser) and the tests (Node). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TodoLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => iso(new Date());
  const hhmm = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const addMonths = (s, n) => {
    const d = parse(s), day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + n);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return iso(d);
  };

  const FIXED = ['daily', 'weekdays', 'weekly', 'biweekly', 'monthly'];
  const CUSTOM = /^(\d{1,2})([dw])$/;
  const validRepeat = r => FIXED.includes(r) || CUSTOM.test(r || '');
  const repeatLabel = r => {
    if (r === 'biweekly') return 'every 2 weeks';
    const m = CUSTOM.exec(r || '');
    if (m) return `every ${m[1]} ${m[2] === 'd' ? 'days' : 'weeks'}`;
    return r;
  };

  function nextDue(s, r, base) {
    s = s || base || today();
    const m = CUSTOM.exec(r);
    if (m) return addDays(s, +m[1] * (m[2] === 'w' ? 7 : 1));
    if (r === 'daily') return addDays(s, 1);
    if (r === 'weekly') return addDays(s, 7);
    if (r === 'biweekly') return addDays(s, 14);
    if (r === 'monthly') return addMonths(s, 1);
    if (r === 'weekdays') {
      let d = addDays(s, 1);
      while ([0, 6].includes(parse(d).getDay())) d = addDays(d, 1);
      return d;
    }
    return s;
  }

  const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  /* Quick-entry syntax: today, tomorrow, in 3 days, on fri, at 5pm, !high, #tag, every ... */
  function nl(text, todayStr = today()) {
    const r = {};
    let s = ' ' + text + ' ';
    const cut = (re, fn) => { const m = s.match(re); if (m) { fn(m); s = s.replace(re, ' '); } };
    cut(/\s!(high|med|low)(?=\s)/i, m => r.pri = m[1].toLowerCase());
    cut(/\s#([\w-]+)(?=\s)/, m => r.tag = m[1].toLowerCase());
    const t = s.match(/\sat (\d{1,2})(?::(\d{2}))?(?:\s?(am|pm))?(?=\s)/i);
    if (t && (t[2] || t[3])) {
      let h = +t[1]; const min = +(t[2] || 0), ap = (t[3] || '').toLowerCase();
      if (ap === 'pm' && h < 12) h += 12;
      if (ap === 'am' && h === 12) h = 0;
      if (h < 24 && min < 60) { r.time = `${pad(h)}:${pad(min)}`; s = s.replace(t[0], ' '); }
    }
    cut(/\severy other week(?=\s)/i, () => r.repeat = 'biweekly');
    cut(/\severy (\d{1,2}) (day|week)s?(?=\s)/i, m => r.repeat = m[1] + m[2][0].toLowerCase());
    cut(/\severy weekdays?(?=\s)/i, () => r.repeat = 'weekdays');
    cut(/\severy (day|week|month)(?=\s)/i, m => r.repeat = { day: 'daily', week: 'weekly', month: 'monthly' }[m[1].toLowerCase()]);
    cut(/\sin (\d{1,3}) days?(?=\s)/i, m => r.due = addDays(todayStr, +m[1]));
    cut(/\s(?:on|next) (sun|mon|tue|wed|thu|fri|sat)[a-z]*(?=\s)/i, m => {
      const w = DAYS.indexOf(m[1].toLowerCase()), n = parse(todayStr).getDay();
      r.due = addDays(todayStr, ((w - n + 6) % 7) + 1);
    });
    cut(/\stomorrow(?=\s)/i, () => r.due = addDays(todayStr, 1));
    cut(/\stoday(?=\s)/i, () => r.due = todayStr);
    const out = s.replace(/\s+/g, ' ').trim();
    r.text = out || text;
    return r;
  }

  const PORD = { high: 0, med: 1, low: 2 };
  const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
  let n = 0;
  const uid = () => Date.now() * 1000 + (n++ % 1000);

  function clean(a) {
    if (!Array.isArray(a)) return null;
    return a.filter(t => t && typeof t.text === 'string').map(t => ({
      id: t.id ?? uid(), text: str(t.text, 200), done: !!t.done,
      pri: PORD[t.pri] !== undefined ? t.pri : 'med',
      due: /^\d{4}-\d{2}-\d{2}$/.test(t.due || '') ? t.due : '',
      time: /^\d{2}:\d{2}$/.test(t.time || '') ? t.time : '',
      repeat: validRepeat(t.repeat) ? t.repeat : '',
      tag: str(t.tag, 24).replace(/^#/, '').trim().toLowerCase(),
      notes: str(t.notes, 2000), spawned: !!t.spawned,
      list: str(t.list, 40) || 'inbox',
      doneAt: /^\d{4}-\d{2}-\d{2}$/.test(t.doneAt || '') ? t.doneAt : '',
      snooze: Number.isFinite(t.snooze) ? t.snooze : 0,
      subs: Array.isArray(t.subs) ? t.subs.filter(s => s && typeof s.text === 'string')
        .map(s => ({ id: s.id ?? uid(), text: str(s.text, 200), done: !!s.done })) : []
    }));
  }

  function cleanLists(a) {
    const out = [{ id: 'inbox', name: 'Inbox' }];
    if (Array.isArray(a)) a.forEach(l => {
      if (l && typeof l.id === 'string' && l.id !== 'inbox' && typeof l.name === 'string' && l.name.trim())
        out.push({ id: l.id.slice(0, 40), name: l.name.trim().slice(0, 24) });
    });
    return out;
  }

  function seed(todayStr = today()) {
    return {
      lists: [{ id: 'inbox', name: 'Inbox' }, { id: 'work', name: 'Work' }],
      tasks: clean([
        { id: 1, text: 'Review the project roadmap', done: true, doneAt: todayStr, pri: 'low', tag: 'work', list: 'work' },
        { id: 2, text: 'Reply to design feedback', pri: 'high', due: todayStr, tag: 'work', list: 'work',
          notes: 'Swipe a row right to complete, left to delete. Tap ⋯ for details.',
          subs: [{ id: 21, text: 'Read comments', done: true }, { id: 22, text: 'Send reply', done: false }] },
        { id: 3, text: 'Plan next week’s priorities', pri: 'med', repeat: 'weekly', tag: 'home' }
      ])
    };
  }

  const isOverdue = (t, todayStr = today(), now = hhmm()) =>
    !t.done && !!t.due && (t.due < todayStr || (t.due === todayStr && !!t.time && t.time < now));

  function groupOf(t, todayStr = today(), now = hhmm()) {
    if (t.done) return 'Completed';
    if (!t.due) return 'Someday';
    if (isOverdue(t, todayStr, now)) return 'Overdue';
    return t.due === todayStr ? 'Today' : 'Upcoming';
  }
  const GROUPS = ['Overdue', 'Today', 'Upcoming', 'Someday', 'Completed'];

  function streak(dates, todayStr = today()) {
    const set = dates instanceof Set ? dates : new Set(dates);
    let d = set.has(todayStr) ? todayStr : addDays(todayStr, -1), c = 0;
    while (set.has(d)) { c++; d = addDays(d, -1); }
    return c;
  }

  return { pad, iso, today, hhmm, parse, addDays, addMonths, nextDue, validRepeat, repeatLabel, nl, clean, cleanLists,
    seed, isOverdue, groupOf, GROUPS, streak, uid, PORD };
});
