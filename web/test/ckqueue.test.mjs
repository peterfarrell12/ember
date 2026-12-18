// The coach's Check-ins page: the week, the flags on a row, the order, the waits and the reminder's words.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  qBoard,
  qDaySays,
  qFlags,
  qShort,
  qSort,
  qWaited,
  qWaitTone,
  qRemindText,
  Q_FLAGS,
  excWeeks,
  excLast,
  EXC_KEEP,
} from '../src/app/ckqueue.js';

const week = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];

test('the week counts each check-in on its day by how it stands', () => {
  const b = qBoard(
    [
      { d: '2026-12-07', st: 'done' },
      { d: '2026-12-07', st: 'done' },
      { d: '2026-12-07', st: 'in' },
      { d: '2026-12-09', st: 'late' },
      { d: '2026-12-13', st: 'ahead' },
    ],
    week,
  );
  assert.equal(b.length, 7);
  assert.deepEqual(b[0], { d: '2026-12-07', n: 3, done: 2, in: 1, late: 0, out: 0, ahead: 0 });
  assert.equal(b[1].n, 0);
  assert.equal(b[2].late, 1);
  assert.equal(qDaySays(b[0]), '2 replied, 1 waiting');
  assert.equal(qDaySays(b[1]), 'Nothing due');
  assert.equal(qDaySays(b[6], '18:00'), 'Goes out 18:00');
  assert.equal(qDaySays(b[6]), 'To come');
});

const day = (o = {}) => ({ k: 2000, p: 140, sl: 7.5, planned: false, done: 0, past: true, ...o });
const all = { food: true, training: true, recovery: true };

test('flags put worries first and stop at three', () => {
  const days = [
    day({ planned: true }),
    day({ planned: true }),
    day({ planned: true, done: 1 }),
    day({ k: 2600, sl: 5 }),
    day({ k: 2700, sl: 6 }),
    day({ k: 1400, sl: 6.2 }),
    day(),
  ];
  const f = qFlags(days, { k: 2000 }, all, [{ q: 'Energy, 1 to 5', sc: 2, was: 4, moved: -2 }], { photos: true });
  assert.equal(f.length, Q_FLAGS);
  assert.deepEqual(
    f.map(x => x.k),
    ['w', 'w', 'w'],
  );
  assert.equal(f[0].t, 'Energy 2, was 4');
  assert.equal(f[1].t, 'Missed 2 of 3 sessions');
});

test('good news when the week went well, and On track when there is nothing to say', () => {
  const good = qFlags(
    Array.from({ length: 7 }, (_, i) => day({ planned: i < 3, done: i < 3 ? 1 : 0 })),
    { k: 2000 },
    all,
    [],
    { pr: true },
  );
  assert.deepEqual(
    good.map(x => x.t),
    ['Every session done', 'Calories on target 7 days', 'New best'],
  );
  const quiet = qFlags([day()], {}, { food: true }, []);
  assert.deepEqual(quiet, [{ t: 'On track', k: 'ok' }]);
});

test('nothing is flagged from an area that is not shared', () => {
  const f = qFlags([day({ planned: true }), day({ planned: true })], { k: 2000 }, {}, []);
  assert.deepEqual(f, []);
  const noFood = qFlags([day({ k: null })], { k: 2000 }, { food: true }, []);
  assert.deepEqual(noFood, [{ t: 'No food logged', k: 'w' }]);
});

test('a question cut to a short name', () => {
  assert.equal(qShort('How was your energy this week, 1 to 5?'), 'Energy');
  assert.equal(qShort('Sleep, 1 to 5'), 'Sleep');
  assert.equal(qShort('How did the week go, 1 to 5?'), 'How did the week go');
  assert.ok(qShort('A very long question about many many different things at once').length <= 22);
});

test('the order: red light first, then worries, then the longest wait; or oldest; or name', () => {
  const rows = [
    { name: 'Cara', light: 'g', worries: 2, at: '2026-12-01' },
    { name: 'Ann', light: '', worries: 0, at: '2026-12-02' },
    { name: 'Bea', light: 'r', worries: 0, at: '2026-12-05' },
    { name: 'Dan', light: '', worries: 1, at: '2026-12-03' },
  ];
  assert.deepEqual(
    qSort(rows, 'need').map(r => r.name),
    ['Bea', 'Dan', 'Ann', 'Cara'],
  );
  assert.deepEqual(
    qSort(rows, 'old').map(r => r.name),
    ['Cara', 'Ann', 'Dan', 'Bea'],
  );
  assert.deepEqual(
    qSort(rows, 'name').map(r => r.name),
    ['Ann', 'Bea', 'Cara', 'Dan'],
  );
});

test('waits in short words, and their tone', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  assert.equal(qWaited('2026-12-10T11:30:00Z', now), 'New');
  assert.equal(qWaited('2026-12-10T07:00:00Z', now), '5 hours');
  assert.equal(qWaited('2026-12-06T12:00:00Z', now), '4 days');
  assert.equal(qWaitTone('2026-12-10T07:00:00Z', now), 'good');
  assert.equal(qWaitTone('2026-12-08T12:00:00Z', now), 'gold');
  assert.equal(qWaitTone('2026-12-06T12:00:00Z', now), 'bad');
});

test("the reminder is the coach's own words with the first name in", () => {
  assert.equal(
    qRemindText('Hi {name}, your check-in is not in.', 'Niamh Kilroy'),
    'Hi Niamh, your check-in is not in.',
  );
  assert.equal(qRemindText('Hi {NAME}', ''), 'Hi there');
});

test('an excused week: Mondays only, no repeats, the newest thirteen, and the last up to a week', () => {
  const rows = [
    { p: '2027-01-04', why: 'Away' },
    '2027-01-11',
    { p: '2027-01-04' },
    { p: '2027-01-06' },
    { p: 'x' },
    null,
  ];
  assert.deepEqual(excWeeks(rows), ['2027-01-04', '2027-01-11']);
  assert.deepEqual(excWeeks('nope'), []);
  const many = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2027, 0, 4 + 7 * i)).toISOString().slice(0, 10));
  const kept = excWeeks(many);
  assert.equal(kept.length, EXC_KEEP);
  assert.equal(kept[kept.length - 1], many[19]);
  assert.equal(excLast(rows, '2027-01-10'), '2027-01-04');
  assert.equal(excLast(rows, '2027-01-11'), '2027-01-11');
  assert.equal(excLast(rows, '2027-01-03'), '');
});
