// A person's own check-ins: cleaning, what is due, runs, the figures a check-in's page draws, and what Ember AI
// would be given on a tap (the answers only).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MCK_STARTERS,
  MCK_MAX_Q,
  MCK_KEEP,
  mckQ,
  mckClean,
  mckDoc,
  mckKeep,
  mckState,
  mckRun,
  mckStats,
  mckCompare,
  mckReadLines,
} from '../src/app/myck.js';

const daily = mckClean({
  id: 'mA',
  title: 'Morning',
  s: { k: 'day', days: [0, 1, 2, 3, 4, 5, 6], tm: '07:30' },
  qs: [
    { t: 'Sleep', k: 'scale5' },
    { t: 'Weight', k: 'num', u: 'kg' },
    { t: 'Trained?', k: 'yn' },
    { t: 'One thing', k: 'text' },
  ],
});
const ans = (d, sleep, kg, yn, txt, at = d + 'T08:00:00Z') => ({
  ck: 'mA',
  d,
  at,
  a: [
    { q: 'Sleep', a: String(sleep) },
    { q: 'Weight', a: String(kg) },
    { q: 'Trained?', a: yn },
    { q: 'One thing', a: txt },
  ],
});

test('starters are clean as they are, and each has questions and a schedule', () => {
  for (const s of MCK_STARTERS) {
    const c = mckClean({ ...s, id: s.key });
    assert.equal(c.qs.length, s.qs.length, s.key);
    assert.equal(c.s.k, s.s.k, s.key);
    assert.deepEqual(c.pull, s.pull, s.key);
  }
});

test('a question is made safe: unknown kinds become a long answer, a unit only on a number', () => {
  assert.equal(mckQ({ t: '  ' }), null);
  assert.deepEqual(mckQ({ t: 'Mood', k: 'photo' }), { t: 'Mood', k: 'long' });
  assert.deepEqual(mckQ({ t: 'Waist', k: 'num', u: 'cm' }), { t: 'Waist', k: 'num', u: 'cm' });
  assert.deepEqual(mckQ({ t: 'Mood', k: 'scale5', u: 'cm' }), { t: 'Mood', k: 'scale5' });
});

test('a check-in is made safe: twelve questions at most, known figures only, a lead question that is a number', () => {
  const c = mckClean({
    title: '',
    qs: Array.from({ length: 20 }, (_, i) => ({ t: 'Q' + i, k: i === 2 ? 'scale' : 'text' })),
    pull: ['w', 'zz', 'sl'],
    star: 1,
  });
  assert.equal(c.qs.length, MCK_MAX_Q);
  assert.equal(c.title, 'My check-in');
  assert.deepEqual(c.pull, ['w', 'sl']);
  assert.equal(c.star, -1, 'question 1 is text, so it cannot lead');
  assert.equal(mckClean({ qs: c.qs, star: 2 }).star, 2);
});

test('answers: one a check-in a day (the later stands), newest first, capped', () => {
  const kept = mckKeep([
    ans('2026-12-08', 3, 80, 'Yes', 'a', '2026-12-08T08:00:00Z'),
    ans('2026-12-09', 4, 80, 'No', 'b'),
    ans('2026-12-08', 5, 80, 'Yes', 'later', '2026-12-08T21:00:00Z'),
    { ck: 'mA', d: 'nope', a: [] },
  ]);
  assert.deepEqual(
    kept.map(a => a.d),
    ['2026-12-09', '2026-12-08'],
  );
  assert.equal(kept[1].a[3].a, 'later');
  const many = Array.from({ length: MCK_KEEP + 30 }, (_, i) => ({ ck: 'x' + i, d: '2026-01-01', at: '', a: [] }));
  assert.equal(mckKeep(many).length, MCK_KEEP);
  assert.deepEqual(mckDoc(null), { v: 1, list: [], ans: [] });
});

test('a daily check-in is due after its time, and done once answered', () => {
  const t = '2026-12-10';
  assert.equal(mckState(daily, [], t, '07:00').k, 'next', 'before its time');
  assert.deepEqual(mckState(daily, [], t, '08:00'), { k: 'due', d: t });
  const st = mckState(daily, [ans(t, 4, 80, 'Yes', 'x')], t, '09:00');
  assert.equal(st.k, 'done');
  assert.equal(st.next, '2026-12-11');
});

test('a weekly one waits from its day until it is answered', () => {
  const wk = mckClean({ id: 'w', s: { k: 'week', every: 1, wd: 6, tm: '19:00' }, qs: [{ t: 'Week', k: 'scale5' }] });
  // Thursday 10 December: last Sunday was the 6th, not answered
  assert.deepEqual(mckState(wk, [], '2026-12-10', '10:00'), { k: 'due', d: '2026-12-06' });
  const done = mckState(wk, [{ ck: 'w', d: '2026-12-06', at: '', a: [{ q: 'Week', a: '4' }] }], '2026-12-10', '10:00');
  assert.equal(done.k, 'done');
  assert.equal(done.next, '2026-12-13');
});

test('nothing falls due before the day it was set up', () => {
  const wk = mckClean({
    id: 'w',
    on: '2026-12-10',
    s: { k: 'week', every: 1, wd: 6, tm: '19:00' },
    qs: [{ t: 'W', k: 'scale5' }],
  });
  assert.deepEqual(mckState(wk, [], '2026-12-10', '20:00'), { k: 'next', d: '2026-12-13' });
  assert.deepEqual(mckState(wk, [], '2026-12-14', '08:00'), { k: 'due', d: '2026-12-13' });
  const d = mckClean({ ...daily, on: '2026-12-10' });
  assert.deepEqual(
    mckState(d, [], '2026-12-10', '09:00'),
    { k: 'due', d: '2026-12-10' },
    'a daily one set up after its time is ready',
  );
  assert.equal(mckStats(d, [], '2026-12-12', 30).of, 2);
});

test('runs count due days answered in a row; today still open does not break one', () => {
  const a = [
    ans('2026-12-07', 3, 81, 'Yes', ''),
    ans('2026-12-08', 4, 80.6, 'No', ''),
    ans('2026-12-09', 4, 80.4, 'Yes', ''),
  ];
  assert.equal(mckRun(daily, a, '2026-12-10'), 3);
  assert.equal(mckRun(daily, [...a, ans('2026-12-10', 5, 80, 'Yes', '')], '2026-12-10'), 4);
  assert.equal(mckRun(daily, a.slice(0, 2), '2026-12-10'), 0, 'yesterday missed');
});

test('a page: done of due, lines oldest first, what changed, the words by date', () => {
  const a = mckKeep([
    ans('2026-12-07', 3, 81, 'Yes', 'Gym at 7'),
    ans('2026-12-08', 4, 80.6, 'No', ''),
    ans('2026-12-09', 2, 80.4, 'Yes', 'Early night'),
  ]);
  const st = mckStats(daily, a, '2026-12-10', 7);
  assert.equal(st.of, 6, 'six days before today; today still open');
  assert.equal(st.done, 3);
  assert.equal(st.count, 3);
  const sleep = st.lines.find(l => l.q === 'Sleep');
  assert.deepEqual(
    sleep.pts.map(p => p.v),
    [3, 4, 2],
  );
  assert.equal(sleep.latest, 2);
  assert.equal(sleep.avg, 3);
  assert.equal(sleep.best, 4);
  assert.equal(st.lines.find(l => l.q === 'Weight').u, 'kg');
  assert.deepEqual(
    st.changed.map(x => [x.q, x.now, x.was]),
    [
      ['Sleep', '2', '4'],
      ['Weight', '80.4', '80.6'],
      ['Trained?', 'Yes', 'No'],
    ],
  );
  assert.deepEqual(st.words[0].list, [
    { d: '2026-12-09', a: 'Early night' },
    { d: '2026-12-07', a: 'Gym at 7' },
  ]);
  const led = mckStats({ ...daily, star: 1 }, a, '2026-12-10', 7);
  assert.equal(led.lines[0].q, 'Weight', 'the chosen question leads');
});

test('two answers side by side', () => {
  const rows = mckCompare(daily, ans('2026-12-07', 3, 81, 'Yes', 'x'), ans('2026-12-09', 2, 80, 'No', ''));
  assert.deepEqual(rows[0], { q: 'Sleep', a: '3', b: '2' });
  assert.deepEqual(rows[3], { q: 'One thing', a: 'x', b: '' });
});

test('Read my last month is given the answers only, oldest first, within the month', () => {
  const lines = mckReadLines(
    daily,
    mckKeep([
      ans('2026-10-01', 1, 90, 'No', 'old'),
      ans('2026-12-08', 4, 80, 'Yes', ''),
      ans('2026-12-09', 3, 80, 'No', 'tired'),
    ]),
    '2026-12-10',
  );
  assert.equal(lines.split('\n').length, 2);
  assert.match(lines, /^2026-12-08: Sleep = 4; Weight = 80; Trained\? = Yes\n2026-12-09: .*One thing = tired$/);
  assert.doesNotMatch(lines, /old/);
});
