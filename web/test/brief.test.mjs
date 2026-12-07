// Unit tests for Brief me's rules: the four charts counted from what a client shares, the line under each,
// and the day lines Ember AI is given (never a day a WHOOP filled, never an area not shared).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  briefSpan,
  briefDays,
  briefFood,
  briefWeight,
  briefTrain,
  briefHabits,
  briefDayLines,
} from '../src/app/brief.js';

const T = '2026-12-07'; // a Monday
const wdOf = k => (new Date(k + 'T12:00:00').getDay() + 6) % 7;

test('a span is 7, 14 or 30 days, seven until chosen, ending today', () => {
  assert.equal(briefSpan(undefined), 7);
  assert.equal(briefSpan('14'), 14);
  assert.equal(briefSpan(9), 7);
  const d = briefDays(T, 7);
  assert.equal(d.length, 7);
  assert.equal(d[0], '2026-12-01');
  assert.equal(d[6], T);
});

test('food: each day against target, and what stands out', () => {
  const days = briefDays(T, 7),
    hist = {
      '2026-12-01': { k: 1500, p: 90, n: 4 },
      '2026-12-02': { k: 1600, p: 100, n: 5 },
      '2026-12-03': { k: 2200, p: 130, n: 6 },
      '2026-12-04': { k: 1550, p: 95, n: 3 },
    },
    f = briefFood(days, hist, 2200);
  assert.deepEqual(f.vals, [1500, 1600, 2200, 1550, null, null, null]);
  assert.equal(f.logged, 4);
  assert.match(f.line, /^Logged 4 of 7 days, 1,710 kcal a day against 2,200\. Under target on 3 of them\.$/);
  assert.equal(briefFood(days, {}, 2200).line, 'Nothing logged in these 7 days.');
});

test('weight: the change across the span, or the last before it', () => {
  const days = briefDays(T, 7);
  const w = briefWeight(days, [
    { d: '2026-11-20', kg: 65 },
    { d: '2026-12-02', kg: 64.8 },
    { d: '2026-12-06', kg: 64.2 },
  ]);
  assert.equal(w.n, 2);
  assert.equal(w.change, -0.6);
  assert.equal(w.line, '2 weigh-ins, down 0.6 kg, from 64.8 to 64.2 kg.');
  assert.equal(briefWeight(days, [{ d: '2026-11-20', kg: 65 }]).line, 'No weigh-in in these days. The last was 65 kg.');
  assert.equal(
    briefWeight(days, [
      { d: '2026-11-20', kg: 65 },
      { d: '2026-12-03', kg: 64.5 },
    ]).line,
    'One weigh-in, 64.5 kg, down 0.5 kg on the one before.',
  );
});

test('training: planned days that have passed, a day late counted as done, rehab left out', () => {
  const days = briefDays(T, 7), // Tue 1 to Mon 7
    plan = [0, 2, 4], // Monday, Wednesday, Friday
    sess = [
      { d: '2026-12-02', n: 'A' }, // Wednesday: planned, done
      { d: '2026-12-05', n: 'B' }, // Saturday: the day after Friday, so Friday counts as done a day late
      { d: '2026-12-03', n: 'Mobility', kind: 'rehab' },
      { d: '2026-12-06', n: 'C', prs: 1 }, // Sunday: an extra
    ];
  const t = briefTrain(days, T, sess, plan, wdOf);
  // Monday 7 is today and nothing is logged: not counted yet
  assert.equal(t.planned, 2);
  assert.equal(t.hit, 2);
  assert.equal(t.extra, 1);
  assert.equal(t.done, 3);
  assert.equal(t.line, '2 of 2 planned sessions done (1 a day late), and 1 extra. 1 record.');
  const none = briefTrain(days, T, [], plan, wdOf);
  assert.equal(none.line, '0 of 2 planned sessions done. 2 training days passed without one.');
});

test('habits: done of those asked each day, today left open, and the weekday most missed', () => {
  const days = briefDays(T, 14),
    marks = {
      '2026-11-24': ['0', '1'], // Tuesday
      '2026-11-25': ['1', '1'],
      '2026-12-01': ['0', '0'], // Tuesday again
      '2026-12-02': ['1', '-'],
      [T]: ['1', '0'], // today, the second not done yet
    };
  const h = briefHabits(days, T, k => marks[k] || null);
  assert.ok(h);
  const today = h.per[h.per.length - 1];
  assert.deepEqual([today.done, today.of], [1, 1]);
  assert.equal(h.done, 5);
  assert.equal(h.of, 8);
  assert.match(h.line, /^5 of 8 done \(63%\)\. Every habit done on 3 days\. Missed most on Tuesdays\.$/);
  assert.equal(
    briefHabits(days, T, () => null),
    null,
  );
});

test('what Ember AI is told: Ember-recorded figures a day, no WHOOP day, nothing not shared', () => {
  const days = briefDays(T, 3), // Sat 5, Sun 6, Mon 7
    lines = briefDayLines({
      days,
      hist: {
        '2026-12-05': { k: 2000, p: 120, n: 4, st: 12000, sl: 7 },
        '2026-12-06': { k: 1800, p: 100, n: 3, ws: 1 },
        [T]: { k: 900, p: 50, n: 2 },
      },
      sess: [{ d: T, n: 'Engine', dur: 34 }],
      wts: [{ d: '2026-12-05', kg: 64.2 }],
      habits: null,
      shares: a => a !== 'weight',
      today: T,
    });
  assert.equal(
    lines,
    'Sat 2026-12-05: 2,000 kcal, 120 g protein\nMon 2026-12-07: 900 kcal, 50 g protein; trained: Engine 34 min',
  );
  assert.doesNotMatch(lines, /12000|steps|sleep|64\.2/);
});
