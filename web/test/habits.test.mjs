// Unit tests for habits with days to practise them: which days count, runs of days, what a coach is sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../src/app/habits.js';
import {
  addKey,
  weekdayOf,
  cleanHabit,
  isDue,
  daysLabel,
  endOf,
  runOf,
  bestRun,
  missedOf,
  countBetween,
  perHabit,
  putIn,
  endIn,
  markDone,
  isMilestone,
  runWords,
} from '../src/app/habits.js';
import { weekSummary } from '../src/app/coaching.js';

// 2026-11-30 is a Monday
const MON = '2026-11-30';
const range = (a, n) => Array.from({ length: n }, (_, i) => addKey(a, i));

test('weekdays count from Monday', () => {
  assert.equal(weekdayOf(MON), 0);
  assert.equal(weekdayOf('2026-12-06'), 6);
  assert.equal(addKey('2026-12-31', 1), '2027-01-01');
  assert.equal(addKey('2027-03-01', -1), '2027-02-28');
});

test('a habit is cleaned before it is kept', () => {
  assert.equal(cleanHabit({ id: 'x', n: '  ' }), null);
  assert.equal(cleanHabit({ n: 'Walk' }), null);
  const h = cleanHabit({ id: 'x', n: 'Walk', days: [4, 2, 2, 9, -1], from: '2026-12-01', to: '2026-11-01', evil: 1 });
  assert.deepEqual(h, { id: 'x', n: 'Walk', why: '', days: [2, 4], from: '2026-12-01', to: '' });
  assert.deepEqual(cleanHabit({ id: 'x', n: 'W', days: [0, 1, 2, 3, 4, 5, 6] }).days, []);
});

test('a habit is due on its days, inside its dates', () => {
  const h = { days: [0, 2, 4], from: MON, to: '2026-12-13' };
  assert.equal(isDue(h, MON), true);
  assert.equal(isDue(h, '2026-12-01'), false);
  assert.equal(isDue(h, '2026-11-27'), false);
  assert.equal(isDue(h, '2026-12-14'), false);
  assert.equal(isDue({ days: [] }, '2026-12-05'), true);
  assert.equal(daysLabel([]), 'Every day');
  assert.equal(daysLabel([0, 1, 2, 3, 4]), 'Weekdays');
  assert.equal(daysLabel([5, 6]), 'Weekends');
  assert.equal(daysLabel([0, 2, 4]), 'Mon, Wed, Fri');
  assert.equal(endOf(MON, 2), '2026-12-13');
  assert.equal(endOf(MON, 0), '');
});

test('a run counts practise days in a row, and days off never break it', () => {
  const h = { days: [0, 2, 4] }; // Mon, Wed, Fri
  const done = ['2026-11-30', '2026-12-02', '2026-12-04', '2026-12-07'];
  assert.equal(runOf(h, done, '2026-12-07'), 4);
  // today not done yet: the run still stands
  assert.equal(runOf(h, done.slice(0, 3), '2026-12-07'), 3);
  // a practise day missed before today ends it
  assert.equal(runOf(h, ['2026-11-30', '2026-12-04'], '2026-12-05'), 1);
  // a held day (a break) neither counts nor breaks
  assert.equal(
    runOf(h, ['2026-11-30', '2026-12-04'], '2026-12-05', k => k === '2026-12-02'),
    2,
  );
  // every day
  assert.equal(runOf({ days: [] }, range(MON, 5), addKey(MON, 4)), 5);
  assert.equal(runOf({ days: [] }, [], MON), 0);
});

test('a run stops at the start and the end of a habit', () => {
  const h = { days: [], from: '2026-12-01', to: '2026-12-03' };
  assert.equal(runOf(h, ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'], '2026-12-10'), 3);
  assert.equal(runOf(h, ['2026-12-01', '2026-12-02'], '2026-12-10'), 0);
});

test('the best run is kept after a miss', () => {
  const h = { days: [] };
  const done = [...range(MON, 6), ...range(addKey(MON, 8), 2)];
  assert.equal(bestRun(h, done, addKey(MON, 9)), 6);
  assert.equal(runOf(h, done, addKey(MON, 9)), 2);
  assert.equal(bestRun(h, [], MON), 0);
});

test('practise days missed in a row', () => {
  const h = { days: [0, 2, 4] };
  assert.equal(missedOf(h, ['2026-11-30'], '2026-12-07'), 2); // Wed and Fri
  assert.equal(missedOf(h, ['2026-12-04'], '2026-12-07'), 0);
  assert.equal(missedOf({ days: [], from: '2026-12-05' }, [], '2026-12-07'), 2);
});

test('what a coach is sent is counts and the seven marks of the week, never a date, an amount or a note', () => {
  const list = [
    { id: 'a', n: 'Protein', days: [], from: MON, to: '2026-12-13' },
    { id: 'b', n: 'Walk', days: [0, 2, 4] },
    { id: 'c', n: 'Later', days: [], from: '2027-01-04' },
  ];
  const doneMap = { a: range(MON, 5), b: ['2026-11-30', '2026-12-02'] };
  const per = perHabit(list, MON, doneMap, '2026-12-04');
  assert.equal(per.length, 2);
  // Friday the 4th is today: done for the first, still open for the second
  assert.deepEqual(per[0], { id: 'a', d: 5, o: 5, r: 5, b: 5, m: 0, t: 5, of: 14, ds: '11111--' });
  // the second has no start, so the five weeks before are there too: every practise day missed
  assert.deepEqual(per[1], { id: 'b', d: 2, o: 3, r: 2, b: 2, m: 0, ds: '1-1----', hx: '0-0-0--'.repeat(5) });
  assert.match(per[1].hx, H.HIST);
  assert.equal(per[0].hx, undefined, 'nothing was asked before it began, so nothing is sent');
  assert.deepEqual(countBetween(list[1], doneMap.b, MON, addKey(MON, 6), '2026-12-04'), { d: 2, o: 3 });
  const sum = weekSummary(
    {
      week: MON,
      hist: {},
      wts: [],
      sess: [],
      habits: { done: 7, of: 8, per: [...per, { id: 'x', d: 'a', dates: ['2026-12-01'] }] },
    },
    {},
  );
  assert.equal(sum.hab.done, 7);
  assert.equal(sum.hab.per.length, 3);
  assert.deepEqual(sum.hab.per[2], { id: 'x', d: 0, o: 0, r: 0, b: 0, m: 0 });
  assert.equal(JSON.stringify(sum).includes('2026-12-01'), false);
});

test('one way in: put, change and end a habit', () => {
  let list = putIn([], { id: 'p1', n: 'Protein at breakfast', from: MON, to: endOf(MON, 2), src: 'pkg:ignite' });
  assert.equal(list.length, 1);
  assert.equal(list[0].src, 'pkg:ignite');
  list = putIn(list, { ...list[0], days: [0, 1, 2, 3, 4] });
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].days, [0, 1, 2, 3, 4]);
  assert.equal(endIn(list, 'p1', '2026-12-05')[0].to, '2026-12-04');
  assert.equal(endIn(list, 'p1', MON).length, 0); // had not started: taken away
  assert.deepEqual(putIn(list, { id: 'z' }), list);
});

test('done dates are kept once each', () => {
  let m = markDone({}, 'a', MON, true);
  m = markDone(m, 'a', MON, true);
  m = markDone(m, 'a', '2026-11-29', true);
  assert.deepEqual(m.a, ['2026-11-29', MON]);
  assert.deepEqual(markDone(m, 'a', MON, false).a, ['2026-11-29']);
});

test('milestones and their words', () => {
  assert.deepEqual(
    range(MON, 1).length && [1, 2, 3, 4, 5, 7, 10, 14, 21, 30, 35, 40].filter(isMilestone),
    [3, 5, 7, 10, 14, 21, 30, 40],
  );
  assert.equal(runWords(5), 'Five days in a row');
  assert.equal(runWords(14), '14 days in a row');
});

/* ---- round two: amounts, avoiding, times a week, holds, freezes, catching up, built ---- */
test('a habit keeps its kind, and only what that kind needs', () => {
  const a = H.cleanHabit({ id: 'a', n: 'Drink water', k: 'amt', amt: 8, u: 'glasses', step: 1, tod: 'am' });
  assert.equal(a.k, 'amt');
  assert.equal(a.amt, 8);
  assert.equal(a.u, 'glasses');
  assert.equal(a.tod, 'am');
  assert.equal(H.cleanHabit({ id: 'a', n: 'x', k: 'amt', amt: 0 }).k, undefined);
  const w = H.cleanHabit({ id: 'w', n: 'Gym', k: 'wk', x: 3 });
  assert.equal(w.x, 3);
  assert.deepEqual(w.days, []);
  assert.equal(H.cleanHabit({ id: 'v', n: 'No phone in bed', k: 'avoid' }).k, 'avoid');
  assert.equal(H.cleanHabit({ id: 'v', n: 'x', k: 'nonsense', tod: 'night' }).k, undefined);
  assert.equal(H.whenLabel(w), '3 times a week');
});

test('a habit on hold asks nothing and its run waits', () => {
  let h = H.cleanHabit({ id: 'h', n: 'Walk', from: '2026-11-02' });
  const done = ['2026-11-02', '2026-11-03', '2026-11-04'];
  h = H.holdSet(h, true, '2026-11-05');
  assert.equal(H.isDue(h, '2026-11-06'), false);
  assert.equal(H.runOf(h, done, '2026-11-08'), 3);
  h = H.cleanHabit(H.holdSet(h, false, '2026-11-09'));
  assert.deepEqual(h.gaps, [['2026-11-05', '2026-11-08']]);
  assert.equal(h.off, undefined);
  assert.equal(H.isDue(h, '2026-11-09'), true);
  assert.equal(H.runOf(h, [...done, '2026-11-09'], '2026-11-09'), 4);
});

test('a weekly habit counts weeks, and this week is never against it', () => {
  const h = H.cleanHabit({ id: 'w', n: 'Gym', k: 'wk', x: 2, from: '2026-11-02' }); // a Monday
  const done = ['2026-11-03', '2026-11-05', '2026-11-10', '2026-11-14', '2026-11-17'];
  assert.equal(H.weekCount(h, done, '2026-11-12'), 2);
  assert.equal(H.runOf(h, done, '2026-11-18'), 2); // third week has one so far
  assert.equal(H.runOf(h, [...done, '2026-11-19'], '2026-11-19'), 3);
  assert.equal(H.bestRun(h, done, '2026-11-18'), 2);
  assert.equal(H.missedOf(h, ['2026-11-03', '2026-11-05'], '2026-11-25'), 2);
  assert.deepEqual(H.countBetween(h, done, '2026-11-16', '2026-11-22', '2026-11-18'), { d: 1, o: 2 });
  assert.equal(H.runWords(3, true), 'Three weeks in a row');
  // a week it began part way through is not held against it
  const late = H.cleanHabit({ id: 'l', n: 'Gym', k: 'wk', x: 3, from: '2026-11-06' });
  assert.equal(H.missedOf(late, [], '2026-11-10'), 0);
});

test('yesterday can be ticked until midday', () => {
  assert.equal(H.canTick('2026-11-10', '2026-11-10', 23), true);
  assert.equal(H.canTick('2026-11-09', '2026-11-10', 11), true);
  assert.equal(H.canTick('2026-11-09', '2026-11-10', 12), false);
  assert.equal(H.canTick('2026-11-08', '2026-11-10', 9), false);
});

test('a streak freeze covers a missed practise day, once it can no longer be ticked', () => {
  const h = H.cleanHabit({ id: 'h', n: 'Walk', from: '2026-11-02' }),
    done = { h: ['2026-11-02', '2026-11-03', '2026-11-04'] };
  // the morning after the miss: yesterday can still be ticked, so nothing is spent
  let p = H.freezePlan([h], done, [], '2026-11-04', '2026-11-06', 9, 1);
  assert.deepEqual(p.days, []);
  assert.equal(p.settled, '2026-11-04');
  // after midday it is settled, and the freeze holds the run
  p = H.freezePlan([h], done, [], '2026-11-04', '2026-11-06', 13, 1);
  assert.deepEqual(p.days, ['2026-11-05']);
  assert.equal(p.left, 0);
  assert.deepEqual(p.saved, [{ id: 'h', day: '2026-11-05', run: 3 }]);
  const held = k => p.days.includes(k);
  assert.equal(H.runOf(h, [...done.h, '2026-11-06'], '2026-11-06', held), 4);
  // with none left the run ends, and that is said
  p = H.freezePlan([h], done, [], '2026-11-04', '2026-11-06', 13, 0);
  assert.deepEqual(p.days, []);
  assert.deepEqual(p.lost, [{ id: 'h', day: '2026-11-05', run: 3 }]);
});

test('a freeze is not spent on a run of one, a day off, or a weekly habit', () => {
  const short = H.cleanHabit({ id: 's', n: 'Walk', from: '2026-11-04' }),
    wk = H.cleanHabit({ id: 'w', n: 'Gym', k: 'wk', x: 2, from: '2026-11-02' }),
    mwf = H.cleanHabit({ id: 'm', n: 'Stretch', days: [0, 2, 4], from: '2026-11-02' });
  const p = H.freezePlan(
    [short, wk, mwf],
    { s: ['2026-11-04'], w: ['2026-11-02', '2026-11-03'], m: ['2026-11-02', '2026-11-04'] },
    [],
    '2026-11-04',
    '2026-11-06',
    13,
    2,
  );
  assert.deepEqual(p.days, []); // the 5th is a Thursday: not a practise day for Mon, Wed, Fri
  assert.equal(p.left, 2);
});

test('one freeze covers every habit missed that day, and two days take two', () => {
  const a = H.cleanHabit({ id: 'a', n: 'Walk', from: '2026-11-02' }),
    b = H.cleanHabit({ id: 'b', n: 'Read', from: '2026-11-02' }),
    done = { a: ['2026-11-02', '2026-11-03'], b: ['2026-11-02', '2026-11-03'] };
  const p = H.freezePlan([a, b], done, [], '2026-11-03', '2026-11-07', 13, 2);
  assert.deepEqual(p.days, ['2026-11-04', '2026-11-05']);
  assert.equal(p.saved.length, 4);
  assert.equal(p.lost.length, 2); // the third day had nothing left to cover it
  assert.equal(p.settled, '2026-11-06');
});

test('runs earn a freeze every seventh day', () => {
  assert.equal(H.earnsFreeze(7), true);
  assert.equal(H.earnsFreeze(14), true);
  assert.equal(H.earnsFreeze(8), false);
  assert.equal(H.earnsFreeze(4, true), true);
  assert.equal(H.earnsFreeze(0), false);
});

test('a habit is built when most of its practise days were done', () => {
  const h = H.cleanHabit({ id: 'h', n: 'Walk', from: '2026-11-02', to: '2026-11-08' }),
    six = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07'];
  assert.equal(H.isBuilt(h, six, '2026-11-08'), false); // not over yet
  assert.equal(H.isBuilt(h, six, '2026-11-09'), true);
  assert.equal(H.isBuilt(h, six.slice(0, 4), '2026-11-09'), false);
});

test('the coach is sent freezes used, weekly and built as marks, never dates', () => {
  const h = H.cleanHabit({ id: 'h', n: 'Walk', from: '2026-11-02', to: '2026-11-08' }),
    w = H.cleanHabit({ id: 'w', n: 'Gym', k: 'wk', x: 2, from: '2026-11-02' }),
    done = {
      h: ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-06', '2026-11-07', '2026-11-08'],
      w: ['2026-11-03', '2026-11-05'],
    },
    frozen = ['2026-11-05'],
    per = H.perHabit([h, w], '2026-11-02', done, '2026-11-09', k => frozen.includes(k), frozen);
  assert.equal(per[0].z, 1);
  assert.equal(per[0].bu, 1);
  assert.equal(per[0].r, 6);
  assert.equal(per[1].w, 1);
  assert.deepEqual([per[1].d, per[1].o, per[1].r], [2, 2, 1]);
  assert.ok(!JSON.stringify(per).includes('2026-'));
});

/* ---- times a week on chosen days (coach habits, December 2026) ---- */
test('times a week can be held to chosen days', () => {
  const h = H.cleanHabit({ id: 'f', n: 'Walk', k: 'wk', x: 2, days: [0, 2, 4], from: '2026-11-02' });
  assert.equal(h.k, 'wk');
  assert.deepEqual(h.days, [0, 2, 4]);
  assert.equal(H.whenLabel(h), '2 times a week, on Mon, Wed or Fri');
  assert.equal(H.isDue(h, '2026-11-03'), false); // a Tuesday is not one of its days
  // a tick on a day that is not one of its days does not count towards the week
  assert.equal(H.weekCount(h, ['2026-11-02', '2026-11-03'], '2026-11-04'), 1);
  assert.equal(H.weekMet(h, ['2026-11-02', '2026-11-06'], '2026-11-06'), true);
  assert.deepEqual(H.oftenOf(h), { x: 2, days: [0, 2, 4] });
  const wd = H.cleanHabit({ id: 'g', n: 'Gym', k: 'wk', x: 3, days: [0, 1, 2, 3, 4] });
  assert.equal(H.whenLabel(wd), '3 times a week, on weekdays');
});

test('as many times a week as there are days is simply those days', () => {
  const h = H.cleanHabit({ id: 's', n: 'Stretch', k: 'wk', x: 3, days: [0, 2, 4] });
  assert.equal(h.k, undefined);
  assert.deepEqual(h.days, [0, 2, 4]);
  assert.equal(H.whenLabel(h), 'Mon, Wed, Fri');
  assert.deepEqual(H.oftenOf(h), { x: 3, days: [0, 2, 4] });
  const every = H.cleanHabit({ id: 'e', n: 'Walk', k: 'wk', x: 7 });
  assert.equal(every.k, undefined);
  assert.equal(H.whenLabel(every), 'Every day');
  assert.deepEqual(H.oftenOf(every), { x: 7, days: [] });
});

test('a habit keeps the saved habit it was set from', () => {
  assert.equal(H.cleanHabit({ id: 'a', n: 'Walk', lib: 'L123' }).lib, 'L123');
  assert.equal(H.cleanHabit({ id: 'a', n: 'Walk' }).lib, undefined);
});

test('the same habit from the coach and from a package is one row, and its twin is ticked with it', () => {
  const list = [
    { id: 'a', n: 'Hit your protein target', src: 'coach' },
    { id: 'b', n: 'hit your protein target ', src: 'pkg' },
    { id: 'c', n: 'Hit your protein target', src: 'me' },
    { id: 'd', n: 'Water', k: 'amt', amt: 2, src: 'coach' },
    { id: 'e', n: 'Water', k: 'amt', amt: 3, src: 'pkg' },
    { id: 'f', n: 'Hit your protein target', auto: 'protein', src: 'pkg' },
    { id: 'g', n: 'Hit your protein target', src: 'pkg', days: [6] },
  ];
  const mon = '2026-12-07';
  assert.deepEqual(
    H.habitsOnce(list, mon).map(h => h.id),
    ['a', 'c', 'd', 'e', 'f', 'g'],
  );
  assert.deepEqual(
    H.habitTwins(list, list[0], mon).map(h => h.id),
    ['b'],
  );
  assert.deepEqual(H.habitTwins(list, list[2], mon), []);
  assert.deepEqual(H.habitTwins(list, list[3], mon), []);
});

test('weekMarks: done, missed, covered by a freeze, and nothing asked', () => {
  const h = { id: 'b', n: 'Walk', days: [0, 2, 4] },
    week = '2026-11-23';
  // Monday done, Wednesday missed and covered, Friday missed, seen from the week after
  assert.equal(H.weekMarks(h, ['2026-11-23'], week, '2026-12-02', ['2026-11-25']), '1-z-0--');
  // seen on the Wednesday itself: today is open until it is done, and Friday is still to come
  assert.equal(H.weekMarks(h, ['2026-11-23'], week, '2026-11-25'), '1------');
  assert.equal(H.weekMarks(h, ['2026-11-23', '2026-11-25'], week, '2026-11-25'), '1-1----');
  // a day on hold asks nothing
  assert.equal(
    H.weekMarks(h, [], week, '2026-12-02', [], k => k === '2026-11-27'),
    '0-0----',
  );
  // counted by the week: any day will do, so no day is a missed one
  const w = { id: 'w', n: 'Train', k: 'wk', x: 3, days: [] };
  assert.equal(H.weekMarks(w, ['2026-11-24', '2026-11-28'], week, '2026-12-02'), '-1---1-');
  // before it began
  assert.equal(H.weekMarks({ ...h, from: '2026-11-26' }, [], week, '2026-12-02'), '----0--');
  for (const ds of ['1-z-0--', '-------']) assert.match(ds, H.MARKS);
});

test('markStats: the sums, the weekday most often missed, the one never missed, and newer against older', () => {
  // four weeks of Monday, Wednesday, Friday: Fridays missed three times of four, Mondays never
  const st = H.markStats(['1-1-0--', '1-0-0--', '1-1-1--', '1-1-z--']);
  assert.equal(st.d, 8);
  assert.equal(st.o, 12);
  assert.equal(st.z, 1);
  assert.equal(st.pct, 67);
  assert.deepEqual(st.worst, { i: 4, day: 'Friday', miss: 3, o: 4 });
  assert.deepEqual(st.best, { i: 0, day: 'Monday', o: 4 });
  assert.equal(st.was, 50);
  assert.equal(st.now, 83);
  // too little asked to say anything about a weekday, and nothing asked at all
  assert.equal(H.markStats(['1-0----']).worst, null);
  assert.equal(H.markStats(['-------']).pct, null);
  // every day done: nothing to single out
  assert.equal(H.markStats(['1111111', '1111111', '1111111']).best, null);
});

/* ---------- the daily check-in: a number or a rating asked once a day ---------- */
test('a number or a rating is a habit of its own kind, and an answer is cut to what it may be', () => {
  const rate = cleanHabit({ id: 'r', n: 'Rate your sleep', k: 'rate', u: 'x' }),
    num = cleanHabit({ id: 'n', n: 'Hours slept', k: 'num', u: 'hours of sleep, roughly' });
  assert.equal(rate.k, 'rate');
  assert.equal('u' in rate, false);
  assert.equal(num.k, 'num');
  assert.equal(num.u, 'hours of sle');
  assert.equal(H.isAsk(rate) && H.isAsk(num), true);
  assert.equal(H.isAsk(cleanHabit({ id: 't', n: 'Walk' })), false);
  // a kind is not kept on a habit that ticks itself
  assert.equal('k' in cleanHabit({ id: 'p', n: 'Protein', auto: 'protein', k: 'rate' }), false);
  assert.equal(H.cleanVal(rate, 4), 4);
  assert.equal(H.cleanVal(rate, '3'), 3);
  for (const bad of [0, 6, 'x', '', null, undefined, NaN]) assert.equal(H.cleanVal(rate, bad), null);
  assert.equal(H.cleanVal(num, '7,5'), 7.5);
  assert.equal(H.cleanVal(num, 7.26), 7.3);
  assert.equal(H.cleanVal(num, 0), 0);
  for (const bad of [-1, 100001, 'abc']) assert.equal(H.cleanVal(num, bad), null);
  assert.equal(H.cleanVal(cleanHabit({ id: 't', n: 'Walk' }), 3), null);
});

test('a week of answers, what they add up to, and what a coach is sent of them', () => {
  const h = cleanHabit({ id: 'r', n: 'Rate your sleep', k: 'rate', days: [0, 1, 2, 3, 4], from: '2026-11-23' }),
    vals = { '2026-11-30': 4, '2026-12-01': 2, '2026-12-03': 9, '2026-12-05': 5, '2026-11-25': 3 };
  // Thursday's 9 is no rating, Saturday is not a practise day, and Friday is still to come on the Wednesday
  assert.deepEqual(H.weekVals(h, vals, '2026-11-30', '2026-12-02'), [4, 2, null, null, null, null, null]);
  assert.deepEqual(H.weekVals(h, vals, '2026-11-30', '2026-12-06'), [4, 2, null, null, null, null, null]);
  assert.deepEqual(H.valStats([4, null, 2, 3]), { n: 3, first: 4, last: 3, avg: 3, min: 2, max: 4 });
  assert.equal(H.valStats([null]).avg, null);
  const done = { r: ['2026-11-25', '2026-11-30', '2026-12-01'], t: ['2026-11-30'] },
    tick = cleanHabit({ id: 't', n: 'Walk' }),
    per = perHabit([h, tick], '2026-11-30', done, '2026-12-02', undefined, [], { r: vals, t: { '2026-11-30': 5 } });
  assert.deepEqual(per[0].vs, [4, 2, null, null, null, null, null]);
  assert.equal(per[0].vx.length, 35);
  assert.equal(per[0].vx[30], 3, 'the Wednesday of the week before');
  assert.equal(per[0].vx.filter(v => v !== null).length, 1);
  // a habit that is not a question never carries an answer
  assert.equal('vs' in per[1] || 'vx' in per[1], false);
  // and the summary lets through numbers only, seven or thirty-five of them
  const own = { week: '2026-11-30', hist: {}, wts: [], sess: [], planned: 0 },
    sent = x =>
      weekSummary({ ...own, habits: { done: 1, of: 2, per: [{ id: 'r', d: 2, o: 3, r: 2, b: 2, m: 0, ...x }] } }, {})
        .hab.per[0];
  assert.deepEqual(sent({ vs: [4, 2.26, null, 'x', -1, 1e9, undefined] }).vs, [4, 2.3, null, null, null, null, null]);
  assert.equal('vs' in sent({ vs: [1, 2] }), false);
  assert.equal('vx' in sent({ vx: Array(35).fill(null) }), false);
  assert.equal(sent({ vx: per[0].vx }).vx[30], 3);
});

test('the week on Today: each day, how many were asked and how many done', () => {
  const daily = cleanHabit({ id: 'a', n: 'Walk', from: '2026-12-01' }),
    some = cleanHabit({ id: 'b', n: 'Stretch', days: [0, 2] }),
    wk = cleanHabit({ id: 'c', n: 'Gym', k: 'wk', x: 2 }),
    done = { a: ['2026-12-01', '2026-12-02'], b: ['2026-11-30'], c: ['2026-12-01'] },
    r = H.dayRings([daily, some, wk], done, '2026-11-30', '2026-12-02', ['2026-12-02']);
  assert.deepEqual(
    r.map(x => [x.d, x.o]),
    [
      [1, 1], // Monday: only the stretch was asked
      [2, 2], // Tuesday: the walk, and the gym counts on the day it was done
      [1, 2], // Wednesday: the walk done, the stretch not
      [0, 1],
      [0, 1],
      [0, 1],
      [0, 1],
    ],
  );
  assert.equal(r[2].ice, true);
  assert.equal(r[3].fut, true);
  assert.equal(r[2].fut, false);
  assert.deepEqual([0, 2, 3, 7, 29, 30, 31, 40].map(H.nextMilestone), [3, 3, 5, 10, 30, 40, 40, 50]);
});

/* Plan 7 (7 December 2026): weigh-ins and progress photos on a schedule, as habits that tick themselves */
test('a habit that ticks itself may be counted by the week, and asked only every so many weeks', () => {
  const w = cleanHabit({ id: 'w', n: 'Weigh in', auto: 'weigh', k: 'wk', x: 3, days: [] });
  assert.equal(w.auto, 'weigh');
  assert.equal(w.k, 'wk');
  assert.equal(w.x, 3);
  assert.equal(H.whenLabel(w), '3 times a week');
  // a habit that is not counted by the week keeps only its self-ticking kind
  assert.equal(cleanHabit({ id: 'a', n: 'Weigh in', auto: 'weigh', k: 'amt', amt: 2 }).k, undefined);

  // progress photos once every two weeks, from a Wednesday: the week it starts in, then every other week
  const p = cleanHabit({
    id: 'p',
    n: 'Take progress photos',
    auto: 'photo',
    k: 'wk',
    x: 1,
    days: [],
    from: '2026-12-02',
    ev: 2,
  });
  assert.equal(p.ev, 2);
  assert.equal(H.whenLabel(p), 'Once every 2 weeks');
  assert.equal(isDue(p, '2026-12-02'), true);
  assert.equal(isDue(p, '2026-12-06'), true); // the Sunday of the first week
  assert.equal(isDue(p, '2026-12-07'), false); // the week after is not asked
  assert.equal(isDue(p, '2026-12-13'), false);
  assert.equal(isDue(p, '2026-12-14'), true);
  assert.equal(isDue(p, '2026-12-01'), false); // before it began
  // a week off never breaks the run: done in its first week and two weeks later is two weeks in a row
  assert.equal(runOf(p, ['2026-12-03', '2026-12-16'], '2026-12-18'), 2);
  assert.equal(missedOf(p, ['2026-12-03'], '2026-12-28'), 1);
  // every so many weeks needs a first day, and stays between 2 and 8
  assert.equal(cleanHabit({ id: 'q', n: 'x', ev: 2 }).ev, undefined);
  assert.equal(cleanHabit({ id: 'q', n: 'x', ev: 12, from: '2026-12-02' }).ev, undefined);
  assert.equal(cleanHabit({ id: 'q', n: 'x', ev: 4, from: '2026-12-02' }).ev, 4);
});
