const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic.js');

const TODAY = '2026-12-11'; // a Friday

test('nl parses priority, tag, date, time and repeat', () => {
  const r = L.nl('Call mum tomorrow at 5pm !high #family every week', TODAY);
  assert.deepEqual(r, { pri: 'high', tag: 'family', time: '17:00', repeat: 'weekly', due: '2026-12-12', text: 'Call mum' });
});

test('nl handles weekdays, relative days and custom repeats', () => {
  assert.equal(L.nl('Gym on mon', TODAY).due, '2026-12-14');
  assert.equal(L.nl('Gym on fri', TODAY).due, '2026-12-18');
  assert.equal(L.nl('Pay in 3 days', TODAY).due, '2026-12-14');
  assert.equal(L.nl('Water plants every 3 days', TODAY).repeat, '3d');
  assert.equal(L.nl('Standup every weekday at 9:30', TODAY).time, '09:30');
  assert.equal(L.nl('Sync every other week', TODAY).repeat, 'biweekly');
});

test('nl leaves plain text and ambiguous times alone', () => {
  assert.deepEqual(L.nl('Buy milk', TODAY), { text: 'Buy milk' });
  assert.equal(L.nl('Meet at 5', TODAY).time, undefined);
  assert.equal(L.nl('today', TODAY).text, 'today');
});

test('nextDue handles every repeat kind', () => {
  assert.equal(L.nextDue('2026-12-11', 'daily'), '2026-12-12');
  assert.equal(L.nextDue('2026-12-11', 'weekdays'), '2026-12-14');
  assert.equal(L.nextDue('2026-12-11', 'weekly'), '2026-12-18');
  assert.equal(L.nextDue('2026-12-11', 'biweekly'), '2026-12-25');
  assert.equal(L.nextDue('2026-12-11', '2w'), '2026-12-25');
  assert.equal(L.nextDue('2026-12-11', '3d'), '2026-12-14');
  assert.equal(L.nextDue('2026-01-31', 'monthly'), '2026-02-28');
  assert.equal(L.nextDue('', 'daily', TODAY), '2026-12-12');
});

test('overdue and grouping respect due time', () => {
  const t = { due: TODAY, time: '08:00', done: false };
  assert.equal(L.isOverdue(t, TODAY, '09:00'), true);
  assert.equal(L.isOverdue(t, TODAY, '07:00'), false);
  assert.equal(L.groupOf(t, TODAY, '07:00'), 'Today');
  assert.equal(L.groupOf({ due: '2026-12-20' }, TODAY), 'Upcoming');
  assert.equal(L.groupOf({}, TODAY), 'Someday');
  assert.equal(L.groupOf({ done: true, due: TODAY }, TODAY), 'Completed');
});

test('streak counts consecutive days ending today or yesterday', () => {
  assert.equal(L.streak(['2026-12-11', '2026-12-10', '2026-12-09', '2026-12-05'], TODAY), 3);
  assert.equal(L.streak(['2026-12-10', '2026-12-09'], TODAY), 2);
  assert.equal(L.streak(['2026-12-01'], TODAY), 0);
});

test('clean sanitises bad input', () => {
  const [t] = L.clean([{ text: 'x', pri: 'bogus', due: 'nope', repeat: 'zzz', time: '9', list: '' }]);
  assert.equal(t.pri, 'med'); assert.equal(t.due, ''); assert.equal(t.repeat, '');
  assert.equal(t.time, ''); assert.equal(t.list, 'inbox');
  assert.equal(L.clean('nope'), null);
  assert.deepEqual(L.cleanLists([{ id: 'a', name: ' A ' }, { id: 'inbox', name: 'x' }, null]).map(l => l.id), ['inbox', 'a']);
});
