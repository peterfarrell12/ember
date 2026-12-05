// Unit tests for the rules of the phone calendar: a day's ring, the days of a week and a month, what a swipe
// means, the groups of a day and the week at a glance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dayMark,
  weekKeys,
  monthKeys,
  monthShift,
  monthTitle,
  weekMonth,
  swipeOf,
  groupDay,
  dayBrief,
  shortDay,
  moveTargets,
} from '../src/app/calview.js';

test('a ring says planned, part done, done or missed, and counts what else is on the day', () => {
  assert.deepEqual(dayMark([]), { st: '', n: 0, done: 0, more: 0 });
  assert.equal(dayMark([{}, {}]).st, 'plan');
  assert.equal(dayMark([{ done: 1 }, {}]).st, 'part');
  assert.deepEqual(dayMark([{ done: 1 }, { done: true }], 3), { st: 'done', n: 2, done: 2, more: 3 });
  // one thing missed turns the ring red, whatever else was done
  assert.equal(dayMark([{ done: 1 }, { missed: 1 }]).st, 'miss');
  // something marked missed and then done is done
  assert.equal(dayMark([{ done: 1, missed: 1 }]).st, 'done');
  // nothing counted leaves no ring, even with other things on the day
  assert.deepEqual(dayMark([], 2), { st: '', n: 0, done: 0, more: 2 });
  assert.equal(dayMark(null, -1).more, 0);
});

test('a week runs Monday to Sunday', () => {
  assert.deepEqual(weekKeys('2026-12-05'), [
    '2026-11-30',
    '2026-12-01',
    '2026-12-02',
    '2026-12-03',
    '2026-12-04',
    '2026-12-05',
    '2026-12-06',
  ]);
  assert.equal(weekKeys('2026-11-30')[0], '2026-11-30');
  assert.equal(weekKeys('2026-12-06')[6], '2026-12-06');
});

test('a month is drawn as whole weeks', () => {
  const dec = monthKeys('2026-12');
  assert.equal(dec.length, 35);
  assert.equal(dec[0], '2026-11-30');
  assert.equal(dec[34], '2027-01-03');
  // February 2027 starts on a Monday and is exactly four weeks
  assert.equal(monthKeys('2027-02').length, 28);
  // a month that starts on a Sunday and has 31 days needs six
  assert.equal(monthKeys('2026-03').length, 42);
  for (const ym of ['2026-12', '2027-02', '2026-03', '2028-02']) {
    const keys = monthKeys(ym);
    assert.equal(new Date(keys[0] + 'T12:00:00').getDay(), 1, ym + ' starts on a Monday');
    assert.ok(keys.includes(ym + '-01'));
  }
});

test('months step across a year, and a week is filed under the month most of it is in', () => {
  assert.equal(monthShift('2026-12', 1), '2027-01');
  assert.equal(monthShift('2027-01', -1), '2026-12');
  assert.equal(monthShift('2026-12', -12), '2025-12');
  assert.equal(monthTitle('2026-12'), 'December 2026');
  assert.equal(weekMonth('2026-11-30'), '2026-12'); // Mon 30 Nov to Sun 6 Dec
  assert.equal(weekMonth('2026-12-29'), '2026-12'); // Mon 28 Dec to Sun 3 Jan
  assert.equal(weekMonth('2027-01-02'), '2026-12');
  assert.equal(shortDay('2026-12-05'), 'Sat 5');
});

test('a swipe is a step across or a pull down, and a small movement is a tap', () => {
  assert.deepEqual(swipeOf(-80, 5), { x: 1, y: 0 }); // finger goes left: the next
  assert.deepEqual(swipeOf(80, -5), { x: -1, y: 0 });
  assert.deepEqual(swipeOf(4, 60), { x: 0, y: 1 });
  assert.deepEqual(swipeOf(-4, -60), { x: 0, y: -1 });
  assert.deepEqual(swipeOf(20, 10), { x: 0, y: 0 });
  // on the diagonal it is neither
  assert.deepEqual(swipeOf(60, 55), { x: 0, y: 0 });
});

test('a day is grouped in the order given, and what nobody claims goes last', () => {
  const items = [{ k: 'ev' }, { k: 'train' }, { k: 'co' }, { k: 'odd' }, { k: 'train' }];
  const out = groupDay(items, [
    ['Set', it => it.k === 'co'],
    ['Training', it => it.k === 'train'],
    ['Habits', it => it.k === 'hab'],
    ['Also', () => true],
  ]);
  assert.deepEqual(
    out.map(g => [g.name, g.items.map(i => i.k)]),
    [
      ['Set', ['co']],
      ['Training', ['train', 'train']],
      ['Also', ['ev', 'odd']],
    ],
  );
  assert.deepEqual(groupDay([], [['A', () => true]]), []);
  assert.equal(items.length, 5, 'the list handed in is left as it was');
});

test('a day in a few words', () => {
  assert.equal(dayBrief([]), '');
  assert.equal(dayBrief(['Run']), 'Run');
  assert.equal(dayBrief(['Run', 'Weigh-in']), 'Run, Weigh-in');
  assert.equal(dayBrief(['Run', 'Weigh-in', 'Form', '', 'Lesson']), 'Run, Weigh-in and 2 more');
});

test('the days something can move to, among those in view', () => {
  const keys = weekKeys('2026-12-05');
  const can = moveTargets(keys, k => k >= '2026-12-05');
  assert.deepEqual([...can], ['2026-12-05', '2026-12-06']);
});
