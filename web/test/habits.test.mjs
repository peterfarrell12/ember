// Unit tests for habits with days to practise them: which days count, runs of days, what a coach is sent.
import test from 'node:test';
import assert from 'node:assert/strict';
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

test('what a coach is sent is counts, never dates', () => {
  const list = [
    { id: 'a', n: 'Protein', days: [], from: MON, to: '2026-12-13' },
    { id: 'b', n: 'Walk', days: [0, 2, 4] },
    { id: 'c', n: 'Later', days: [], from: '2027-01-04' },
  ];
  const doneMap = { a: range(MON, 5), b: ['2026-11-30', '2026-12-02'] };
  const per = perHabit(list, MON, doneMap, '2026-12-04');
  assert.equal(per.length, 2);
  assert.deepEqual(per[0], { id: 'a', d: 5, o: 5, r: 5, b: 5, m: 0, t: 5, of: 14 });
  assert.deepEqual(per[1], { id: 'b', d: 2, o: 3, r: 2, b: 2, m: 0 });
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
