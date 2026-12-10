// Meal plans: which day of a plan a date falls on, what a day comes to, how it is sized, what counts as
// following it, and the shopping for a week.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  planBlank,
  planDated,
  planDayAt,
  planEnd,
  dayTotals,
  dayServings,
  dayAgainst,
  slotLogged,
  planFollowed,
  planShopping,
  planClean,
  planCurrent,
  slotClean,
  planQueue,
  planNextStart,
} from '../src/app/mealplan.js';

const meal = (m, n, k, p, more = {}) => ({ m, n, k, p, ...more });
const day3 = () => [meal('b', 'Oats', 400, 25), meal('l', 'Chicken and rice', 600, 45), meal('d', 'Salmon', 700, 40)];
const plan = (wk, rep = false) => {
  const days = planBlank(wk);
  days.forEach((d, i) => (d.meals = [meal('b', 'Oats ' + i, 400, 25)]));
  return { fit: true, wk, rep, days };
};

test('a plan with weeks runs Monday to Sunday from the week of its start', () => {
  const b = plan(2);
  assert.equal(planDated(b), true);
  // Wednesday 2 December 2026 is the start: week 1 is the rest of that week
  assert.deepEqual(planDayAt(b, '2026-12-02', '2026-12-02'), { i: 2, week: 0, of: 2, state: 'on' });
  assert.equal(planDayAt(b, '2026-12-02', '2026-12-01').state, 'before');
  assert.deepEqual(planDayAt(b, '2026-12-02', '2026-12-07'), { i: 7, week: 1, of: 2, state: 'on' });
  assert.equal(planDayAt(b, '2026-12-02', '2026-12-13').i, 13);
  assert.equal(planDayAt(b, '2026-12-02', '2026-12-14').state, 'ended');
  assert.equal(planEnd(b, '2026-12-02'), '2026-12-13');
});

test('a plan that goes round starts again after its last week, and has no end', () => {
  const b = plan(2, true);
  assert.deepEqual(planDayAt(b, '2026-12-02', '2026-12-14'), { i: 0, week: 0, of: 2, state: 'on' });
  assert.equal(planDayAt(b, '2026-12-02', '2026-12-22').i, 8);
  assert.equal(planEnd(b, '2026-12-02'), '');
});

test('a plan sent to everyone has no start: it never ends and its weeks keep to the calendar', () => {
  const b = plan(2);
  const a = planDayAt(b, null, '2026-12-02'),
    next = planDayAt(b, null, '2026-12-09');
  assert.equal(a.state, 'on');
  assert.equal(a.i % 7, 2);
  assert.notEqual(a.week, next.week);
  assert.equal(planDayAt(b, null, '2030-06-01').state, 'on');
});

test('an older menu follows the weekday when it has seven days, and goes round when it has fewer', () => {
  const week = { days: planBlank(1) };
  assert.equal(planDated(week), false);
  assert.equal(planDayAt(week, null, '2026-12-06').i, 6);
  const two = {
    days: [
      { n: 'Training day', meals: [] },
      { n: 'Rest day', meals: [] },
    ],
  };
  assert.equal(planDayAt(two, null, '2026-12-01').i, 1); // a Tuesday
  assert.equal(planDayAt({ days: [] }, null, '2026-12-01').state, 'none');
});

test('a day adds up, and says whether every meal carries its carbohydrate and fat', () => {
  const d = { meals: [meal('b', 'Oats', 400, 25, { c: 50, f: 10 }), meal('l', 'Soup', 300, 12)] };
  assert.deepEqual(dayTotals(d), { k: 700, p: 37, c: 50, f: 10, n: 2, cf: 1 });
  assert.deepEqual(dayTotals({}), { k: 0, p: 0, c: 0, f: 0, n: 0, cf: 0 });
});

test('a day is sized only when the plan says so, to a quarter of a serving, never under half or over double', () => {
  const d = { meals: day3() }; // 1,700 kcal
  assert.equal(dayServings({ fit: true }, d, 2125), 1.25);
  assert.equal(dayServings({ fit: true }, d, 5000), 2);
  assert.equal(dayServings({ fit: true }, d, 400), 0.5);
  assert.equal(dayServings({ fit: false }, d, 2125), 1);
  assert.equal(dayServings({ fit: true }, { meals: day3().slice(0, 2) }, 2125), 1, 'two meals are not a whole day');
  assert.equal(dayServings({ fit: true }, d, 0), 1);
});

test('a day against its target: well under is said, and so is over', () => {
  const d = { meals: day3() };
  assert.equal(dayAgainst(d, { k: 1700 }).state, 'near');
  assert.equal(dayAgainst(d, { k: 2400 }).state, 'under');
  assert.equal(dayAgainst(d, { k: 2000 }).state, 'low');
  assert.equal(dayAgainst(d, { k: 1400 }).state, 'over');
  assert.equal(dayAgainst(d, null).state, 'none');
  assert.equal(dayAgainst({ meals: [] }, { k: 2000 }).state, 'none');
});

test('a planned meal counts as logged by its name in the same meal, or by the name of a swap', () => {
  const x = meal('d', 'Salmon and potatoes', 640, 42, { alt: [meal('d', 'Beef chilli', 590, 45)] });
  assert.equal(slotLogged(x, [{ m: 'd', n: 'salmon and potatoes ' }]), true);
  assert.equal(slotLogged(x, [{ m: 'd', n: 'Beef chilli' }]), true);
  assert.equal(slotLogged(x, [{ m: 'l', n: 'Beef chilli' }]), false, 'another meal does not count');
  assert.equal(slotLogged(x, [{ m: 'd', n: 'Pizza' }]), false);
  assert.equal(slotLogged(x, undefined), false);
});

test('how a plan was followed is counted only on the days it covers, from the entries at hand', () => {
  const b = plan(1);
  b.days[2].meals = day3();
  const f = planFollowed(
    b,
    '2026-12-02',
    {
      '2026-12-02': {
        e: [
          { m: 'b', n: 'Oats' },
          { m: 'd', n: 'Salmon' },
        ],
      },
    },
    ['2026-12-01', '2026-12-02', '2026-12-03'],
  );
  assert.deepEqual(f.days, [
    { k: '2026-12-02', i: 2, of: 3, done: 2 },
    { k: '2026-12-03', i: 3, of: 1, done: 0 },
  ]);
  assert.equal(f.done, 2);
  assert.equal(f.of, 4);
});

test('the shopping adds up ingredients by weight across the days, sized, and lists typed meals by name', () => {
  const recipes = {
    r1: {
      sv: 2,
      items: [
        { n: 'Chicken breast', g: 400 },
        { n: 'Rice', g: 150 },
        { n: 'Lemon', u: '1' },
      ],
    },
    r2: { sv: 1, items: [{ n: 'chicken breast', g: 100 }] },
  };
  const days = [
    { meals: [meal('l', 'Chicken and rice', 600, 45, { rid: 'r1' }), meal('s', 'Yoghurt', 150, 15)] },
    {
      meals: [
        meal('l', 'Chicken and rice', 600, 45, { rid: 'r1' }),
        meal('d', 'Grilled chicken', 200, 40, { rid: 'r2' }),
      ],
    },
  ];
  const s = planShopping(days, id => recipes[id]);
  assert.deepEqual(s.typed, ['Yoghurt']);
  assert.deepEqual(
    s.lines.map(l => [l.n, Math.round(l.g), l.u]),
    [
      ['Chicken breast', 500, []],
      ['Lemon', 0, ['1']],
      ['Rice', 150, []],
    ],
  );
  assert.equal(
    Math.round(
      planShopping(
        days,
        id => recipes[id],
        () => 1.5,
      ).lines[0].g,
    ),
    750,
  );
});

test('a plan is kept clean: weeks stay whole, swaps are capped, and nothing outside its bounds is kept', () => {
  const b = plan(2);
  b.days[0].meals = [
    meal('d', '  Salmon  ', 640.4, 42, {
      c: 48,
      f: 30,
      rid: 'r1',
      extra: 'x',
      alt: [meal('d', 'A', 500, 30), meal('d', 'B', 500, 30), meal('d', 'C', 500, 30), meal('d', '', 500, 30)],
    }),
  ];
  b.days[1].meals = [];
  b.tg = { k: 2000, p: 150, c: 0, f: 0 };
  const c = planClean(b);
  assert.equal(c.days.length, 14, 'empty days are kept so the weekdays stay in step');
  assert.equal(c.days[1].n, 'Tuesday');
  assert.deepEqual(c.days[0].meals[0], {
    m: 'd',
    n: 'Salmon',
    k: 640,
    p: 42,
    c: 48,
    f: 30,
    rid: 'r1',
    alt: [
      { n: 'A', k: 500, p: 30 },
      { n: 'B', k: 500, p: 30 },
    ],
  });
  assert.deepEqual(c.tg, { k: 2000, p: 150 });
  assert.equal(c.wk, 2);
  // an older menu drops its empty days and keeps its own day names
  const old = planClean({
    days: [
      { n: 'Training day', meals: day3() },
      { n: 'Rest day', meals: [] },
    ],
  });
  assert.equal(old.days.length, 1);
  assert.equal(old.days[0].n, 'Training day');
  assert.equal(old.wk, undefined);
  assert.equal(slotClean({ m: 'x', n: 'Tea', k: 99999, p: -3 }).k, 5000);
  assert.equal(slotClean({ m: 'x', n: 'Tea', k: 10, p: -3 }).m, 's');
});

test('the plan a person is on: one with weeks that has started and not ended, the latest start; else the newest older menu', () => {
  const k = '2026-12-02',
    a = { id: 'a', body: plan(1), start: '2026-11-30' },
    late = { id: 'b', body: plan(1), start: '2026-12-01' },
    over = { id: 'c', body: plan(1), start: '2026-11-16' },
    soon = { id: 'd', body: plan(1), start: '2026-12-07' },
    old = { id: 'o', body: { days: [{ n: 'A day', meals: day3() }] } },
    empty = { id: 'e', body: { wk: 1, days: planBlank(1) }, start: '2026-12-01' };
  assert.equal(planCurrent([old, a, late, over, soon, empty], k).id, 'b');
  assert.equal(planCurrent([old, over, soon], k).id, 'o');
  assert.equal(planCurrent([over, soon], k), null);
});

test('plans lined up one after another: each runs until its last week or the next start', () => {
  const a = { id: 'a', body: plan(2), start: '2026-12-07' }, // ends Sun 20 Dec
    b = { id: 'b', body: plan(1, true), start: '2026-12-21' }, // goes round, until c starts
    c = { id: 'c', body: plan(4), start: '2027-01-04' };
  const q = planQueue([c, a, b], '2026-12-15');
  assert.deepEqual(
    q.map(m => [m.id, m.from, m.to, m.state]),
    [
      ['a', '2026-12-07', '2026-12-20', 'now'],
      ['b', '2026-12-21', '2027-01-03', 'next'],
      ['c', '2027-01-04', '2027-01-31', 'next'],
    ],
  );
  assert.equal(planQueue([a, b, c], '2026-12-28')[0].state, 'past');
  // what the queue says is on agrees with planCurrent
  for (const k of ['2026-12-15', '2026-12-28', '2027-01-10'])
    assert.equal(planQueue([a, b, c], k).find(m => m.state === 'now').id, planCurrent([a, b, c], k).id);
});

test('a plan replaced before it begins drops out of the queue, and a later start cuts one short', () => {
  const a = { id: 'a', body: plan(4), start: '2026-12-07' },
    b = { id: 'b', body: plan(2), start: '2026-12-14' },
    c = { id: 'c', body: plan(1), start: '2026-12-14' };
  const q = planQueue([a, b, c], '2026-12-08');
  assert.deepEqual(
    q.map(m => [m.id, m.to]),
    [
      ['a', '2026-12-13'],
      ['c', '2026-12-20'],
    ],
  );
});

test('the next plan starts the day after the last one lined up, or the Monday after a run that goes round', () => {
  const a = { id: 'a', body: plan(2), start: '2026-12-07' };
  assert.equal(planNextStart([], '2026-12-09'), '2026-12-14');
  assert.equal(planNextStart([a], '2026-12-09'), '2026-12-21');
  // one that ended a while ago: next Monday
  assert.equal(planNextStart([a], '2027-02-03'), '2027-02-08');
  const r = { id: 'r', body: plan(2, true), start: '2026-12-07' };
  assert.equal(planNextStart([r], '2026-12-09'), '2026-12-21');
  assert.equal(planNextStart([r], '2026-12-23'), '2027-01-04');
});
