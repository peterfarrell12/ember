// A person's own progress: the goal, this week, the wins and the sections. The rules are in
// src/app/myprogress.js, the screens in 08wp-myprogress.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PR_SECS,
  goalPlan,
  prOnTarget,
  weekCounts,
  progressWins,
  prDayWord,
  prDate,
  prByWeek,
} from '../src/app/myprogress.js';

test('the sections keep the keys older ways in use', () => {
  assert.deepEqual(
    PR_SECS.map(s => s[0]),
    ['weight', 'train', 'food', 'move', 'hab', 'ins', 'cyc', 'mck'],
  );
  assert.equal(PR_SECS[0][1], 'Body');
});

test('a goal to lose: how far along, what is left, and a date only at a pace towards it', () => {
  const g = goalPlan({ now: 86.3, start: 88, goal: 82, pace: -0.42, today: '2026-12-10' });
  assert.equal(g.dir, -1);
  assert.equal(g.total, 6);
  assert.equal(g.done, 1.7);
  assert.equal(g.toGo, 4.3);
  assert.equal(g.pct, 28);
  assert.equal(g.reached, false);
  assert.equal(g.away, false);
  // 4.3 kg at 0.42 a week is about 72 days
  assert.equal(g.eta, '2027-02-20');
  // moving the other way: no date, and it says so
  const up = goalPlan({ now: 86.3, start: 88, goal: 82, pace: 0.3, today: '2026-12-10' });
  assert.equal(up.eta, null);
  assert.equal(up.away, true);
  // too slow to say a date within two years
  assert.equal(goalPlan({ now: 86.3, start: 88, goal: 82, pace: -0.02, today: '2026-12-10' }).eta, null);
  assert.equal(goalPlan({ now: 86.3, start: 88, goal: 82, pace: null, today: '2026-12-10' }).eta, null);
});

test('a goal to gain, a goal reached, and no goal', () => {
  const g = goalPlan({ now: 62, start: 60, goal: 65, pace: 0.25, today: '2026-12-10' });
  assert.equal(g.dir, 1);
  assert.equal(g.toGo, 3);
  assert.equal(g.pct, 40);
  const r = goalPlan({ now: 81.8, start: 88, goal: 82, pace: -0.4, today: '2026-12-10' });
  assert.equal(r.reached, true);
  assert.equal(r.pct, 100);
  assert.equal(r.eta, null);
  assert.equal(goalPlan({ now: 80, start: 88, goal: 0, pace: -1, today: '2026-12-10' }), null);
  // the weight gone the wrong way past the start: nothing done, never below nought
  assert.equal(goalPlan({ now: 89, start: 88, goal: 82, pace: 0, today: '2026-12-10' }).done, 0);
});

test('on target is the band Nutrition uses', () => {
  assert.equal(prOnTarget(2000, 2000), true);
  assert.equal(prOnTarget(1800, 2000), true);
  assert.equal(prOnTarget(1790, 2000), false);
  assert.equal(prOnTarget(2160, 2000), true);
  assert.equal(prOnTarget(2170, 2000), false);
  assert.equal(prOnTarget(2000, 0), false);
});

test('this week: a ring only with something behind it', () => {
  const hist = {
    '2026-12-07': { n: 5, k: 2000 },
    '2026-12-08': { n: 3, k: 2600 },
    '2026-12-09': { n: 0 },
  };
  const w = weekCounts({
    today: '2026-12-10',
    week: '2026-12-07',
    hist,
    todayLogged: true,
    budget: () => 2000,
    sessions: 2,
    planned: 3,
    habits: [
      { d: 2, o: 3 },
      { d: 1, o: 3 },
    ],
  });
  assert.equal(w.days, 4);
  assert.deepEqual(w.logged, { v: 3, of: 4 });
  // today is still open, so only the closed days logged are judged
  assert.deepEqual(w.target, { v: 1, of: 2 });
  assert.deepEqual(w.sessions, { v: 2, of: 3 });
  assert.deepEqual(w.habits, { v: 3, of: 6 });
  const none = weekCounts({
    today: '2026-12-07',
    week: '2026-12-07',
    hist: {},
    todayLogged: false,
    budget: () => 2000,
    sessions: 0,
    planned: 0,
    habits: [],
  });
  assert.deepEqual([none.logged, none.target, none.sessions, none.habits], [null, null, null, null]);
  // sessions without a programme: a count with nothing to be out of
  const free = weekCounts({
    today: '2026-12-07',
    week: '2026-12-07',
    hist: {},
    todayLogged: false,
    budget: () => 0,
    sessions: 1,
    planned: 0,
    habits: [],
  });
  assert.deepEqual(free.sessions, { v: 1, of: 0 });
});

test('wins are rules that held, two at most', () => {
  const trend = [];
  for (let i = 0; i < 10; i++) trend.push({ d: '2026-11-' + String(10 + i * 3).padStart(2, '0'), t: 88 - i * 0.2 });
  trend.push({ d: '2026-12-09', t: 85.9 });
  const wins = progressWins({
    today: '2026-12-10',
    trend,
    dir: -1,
    start: '2026-11-10',
    records: [{ n: 'Bench press', d: '2026-12-08', w: 80, r: 5 }],
    week: { logged: { v: 4, of: 4 }, sessions: { v: 3, of: 3 } },
  });
  assert.equal(wins.length, 2);
  assert.deepEqual(wins[0], { k: 'pr', b: 'New best:', t: 'bench press 80 kg for 5, on Tuesday' });
  assert.equal(wins[1].k, 'wt');
  assert.equal(wins[1].t, 'since you started on 10 November');
  // a trend that is not the lowest, an old record and a week not complete: nothing to say
  const quiet = progressWins({
    today: '2026-12-10',
    trend: trend.concat({ d: '2026-12-10', t: 87 }),
    dir: -1,
    start: '',
    records: [{ n: 'Squat', d: '2026-11-20', w: 100, r: 5 }],
    week: { logged: { v: 2, of: 4 }, sessions: { v: 1, of: 3 } },
  });
  assert.deepEqual(quiet, []);
  // a whole week logged, and every session done
  const week = progressWins({
    today: '2026-12-10',
    trend: [],
    dir: 0,
    start: '',
    records: [],
    week: { logged: { v: 4, of: 4 }, sessions: { v: 3, of: 3 } },
  });
  assert.deepEqual(
    week.map(w => w.k),
    ['ses', 'log'],
  );
});

test('words for a day and a date, and counts by week', () => {
  assert.equal(prDayWord('2026-12-10', '2026-12-10'), 'today');
  assert.equal(prDayWord('2026-12-09', '2026-12-10'), 'yesterday');
  assert.equal(prDayWord('2026-12-07', '2026-12-10'), 'on Monday');
  assert.equal(prDate('2026-11-10', '2026-12-10'), '10 November');
  assert.equal(prDate('2027-03-01', '2026-12-10'), '1 March 2027');
  assert.deepEqual(
    prByWeek('2026-12-01', '2026-12-10', () => 1),
    [7, 3],
  );
});
