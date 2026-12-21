// A check-in on one screen: the week's cells, what stands out, the 7-day weight average and the changes in words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rvCell, rvSession, weekSays, rollAvg, changeLines, changeAdd, pulledIn } from '../src/app/ckreview.js';

const addDays = (k, n) => {
  const d = new Date(k + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

test('a day is on target within a tenth for calories, and at or over for protein and steps', () => {
  assert.equal(rvCell('k', 2190, 2000), 'ok');
  assert.equal(rvCell('k', 2250, 2000), 'off');
  assert.equal(rvCell('k', 1700, 2000), 'off');
  assert.equal(rvCell('p', 126, 140), 'ok');
  assert.equal(rvCell('p', 120, 140), 'off');
  assert.equal(rvCell('st', 7999, 8000), 'off');
  assert.equal(rvCell('st', 8000, 8000), 'ok');
  assert.equal(rvCell('sl', 6.5), 'off');
  assert.equal(rvCell('sl', 7), 'ok');
  // nothing logged is never a miss, and a figure with no target is only a figure
  assert.equal(rvCell('k', 0, 2000), 'none');
  assert.equal(rvCell('k', null, 2000), 'none');
  assert.equal(rvCell('st', 9000), 'plain');
});

test('a session is missed only when it was planned and the day is over', () => {
  assert.equal(rvSession(true, 1, true), 'done');
  assert.equal(rvSession(false, 1, true), 'done');
  assert.equal(rvSession(true, 0, true), 'missed');
  assert.equal(rvSession(true, 0, false), 'ahead');
  assert.equal(rvSession(false, 0, true), 'rest');
});

test('what stands out is counted, and only from what is shared', () => {
  const days = [2000, 2050, 2600, 1990, 2010, 0, 2020].map((k, wd) => ({
    wd,
    k,
    p: wd < 3 ? 100 : 150,
    st: 7000 + wd * 500,
    sl: wd === 1 ? 6 : 7.5,
    planned: wd === 0 || wd === 2 || wd === 4,
    done: wd === 0 || wd === 4 ? 1 : 0,
    past: true,
  }));
  const t = { k: 2000, p: 140, st: 8000 };
  assert.deepEqual(weekSays(days, t, { food: true, training: true, recovery: true }), [
    'On target 5 of 6 days logged. Wednesday was 2,600 kcal.',
    'Protein under 140 g on 3 days.',
    '2 of 3 planned sessions done.',
    'Steps averaged 8,500, under the 8,000 goal on 2 days.',
    "1 night of six and a half hours' sleep or less.",
  ]);
  assert.deepEqual(weekSays(days, t, { training: true }), ['2 of 3 planned sessions done.']);
  assert.deepEqual(weekSays(days, t, {}), []);
  assert.deepEqual(weekSays([{ wd: 0 }], t, { food: true }), ['No food logged this week.']);
  // the days before a client joined are not counted against them
  assert.deepEqual(
    weekSays(
      [
        { wd: 0, before: true },
        { wd: 1, before: true },
      ],
      t,
      { food: true },
    ),
    [],
  );
  assert.deepEqual(weekSays([{ wd: 0, before: true }, { wd: 1, k: 2000 }, { wd: 2 }], {}, { food: true }), [
    'Food logged on 1 of 2 days.',
  ]);
});

test('the weight line is the mean of the seven days ending on each day', () => {
  const wts = [
    { d: '2026-12-01', kg: 80 },
    { d: '2026-12-03', kg: 79 },
    { d: '2026-12-08', kg: 78 },
  ];
  assert.deepEqual(rollAvg(wts, ['2026-11-30', '2026-12-01', '2026-12-03', '2026-12-08', '2026-12-20'], addDays), [
    null,
    80,
    79.5,
    78.5,
    null,
  ]);
});

test('changes are said in plain words, calories and protein together', () => {
  assert.deepEqual(changeLines({ p: [130, 140] }, { k: 2100, p: 140 }), [
    'Calories stay at 2,100. Protein up to 140 g.',
  ]);
  assert.deepEqual(changeLines({ k: [2200, 2100], st: [0, 9000] }, { k: 2100, p: 140 }), [
    'Calories down to 2,100. Protein stays at 140 g.',
    'Aim for 9,000 steps a day.',
  ]);
  assert.deepEqual(changeLines({ k: [2100, 2100] }, { k: 2100, p: 140 }), []);
  assert.deepEqual(changeLines({}, { k: 2100 }), []);
});

test('several changes in one review are one change from where it began', () => {
  let c = changeAdd({}, 'k', 2200, 2150);
  c = changeAdd(c, 'k', 2150, 2100);
  assert.deepEqual(c, { k: [2200, 2100] });
  assert.deepEqual(changeAdd(c, 'k', 2100, 2200), {});
});

test('a check-in pulls in averages only from days with a figure', () => {
  assert.deepEqual(
    pulledIn([{ k: 2000, n: 3, st: 8000, sl: 7 }, { k: 0, n: 0 }, { k: 2200, n: 2, st: 10000, sl: 8 }, {}], 3, 4),
    { kcal: 2100, steps: 9000, sleep: 7.5, sess: 3, plan: 4 },
  );
  assert.deepEqual(pulledIn([{}, {}], 0, 0), { kcal: null, steps: null, sleep: null, sess: 0, plan: 0 });
});
