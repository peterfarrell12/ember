// A coach's meal plan read from a file: the check on Ember AI's reply, and the rules that turn a reading into
// a plan for the planner without making anything up.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mealPlanReadCheck,
  MPR_DAYS_MAX,
  MPR_MEALS_MAX,
  readWeekday,
  gramsWritten,
  foodsFigure,
  layDays,
  planFromRead,
} from '../src/app/mealread.js';
import { planClean, PLAN_WEEKS_MAX } from '../src/app/mealplan.js';
import { TASKS } from '../../supabase/functions/_shared/ai-tasks.js';

const DATA = {
  'chicken breast': { k: 150, p: 32, c: 0, f: 2 },
  'basmati rice': { k: 350, p: 8, c: 78, f: 1 },
  'olive oil': { k: 900, p: 0, c: 0, f: 100 },
};
const per100 = name => DATA[String(name).toLowerCase()] || null;

test('the task exists, takes a document and pictures, and its reply is checked', () => {
  const t = TASKS.read_meal_plan;
  assert.ok(t, 'read_meal_plan is a task');
  assert.equal(t.check, mealPlanReadCheck);
  assert.equal(t.docs, 1);
  assert.ok(t.images >= 1);
  assert.equal(t.json, true);
});

test('the check: a reading with no meal is nothing, and what is not a figure is no figure', () => {
  assert.equal(mealPlanReadCheck(null), null);
  assert.equal(mealPlanReadCheck({ days: [] }), null);
  assert.equal(mealPlanReadCheck({ days: [{ name: 'Monday', meals: [] }] }), null);
  const r = mealPlanReadCheck({
    name: ' Cut  phase 1 ',
    days: [
      {
        name: 'Monday',
        kcal: '2,100',
        meals: [
          {
            meal: 'Breakfast',
            name: 'Oats',
            foods: ['Porridge oats', { name: 'Milk', amount: '200 ml' }],
            kcal: 420,
            protein: 'lots',
          },
          { meal: 'pre-bed', foods: [{ name: 'Greek yoghurt', amount: '1 pot' }] },
          { meal: 'lunch', name: '' },
        ],
      },
    ],
    target: { kcal: 2100, protein: 160 },
    missed: ['Drink 3 litres of water', ''],
  });
  assert.equal(r.name, 'Cut phase 1');
  assert.equal(r.days[0].kcal, 2100);
  assert.equal(r.days[0].meals.length, 2, 'a meal with no name and no food is left out');
  const [b, s] = r.days[0].meals;
  assert.deepEqual([b.meal, b.kcal, b.protein], ['b', 420, null]);
  assert.deepEqual(b.foods[0], { name: 'Porridge oats', amount: '', grams: null });
  // a meal the file did not name takes its foods as its name; a time of day Ember does not know is a snack
  assert.deepEqual([s.meal, s.name, s.kcal], ['s', 'Greek yoghurt', null]);
  assert.deepEqual(r.target, { kcal: 2100, protein: 160, carbs: null, fat: null });
  assert.deepEqual(r.missed, ['Drink 3 litres of water']);
});

test('the check keeps to its limits', () => {
  const meal = { meal: 'lunch', name: 'Lunch' };
  const r = mealPlanReadCheck({
    days: Array.from({ length: MPR_DAYS_MAX + 5 }, (_, i) => ({
      name: 'Day ' + (i + 1),
      meals: Array.from({ length: MPR_MEALS_MAX + 3 }, () => meal),
    })),
  });
  assert.equal(r.days.length, MPR_DAYS_MAX);
  assert.equal(r.days[0].meals.length, MPR_MEALS_MAX);
});

test('only a weight that is written is a weight', () => {
  assert.equal(gramsWritten('150g'), 150);
  assert.equal(gramsWritten('150 g cooked'), 150);
  assert.equal(gramsWritten('0.5 kg'), 500);
  assert.equal(gramsWritten('250ml'), 250);
  assert.equal(gramsWritten('1 l'), 1000);
  assert.equal(gramsWritten('1,200 g'), 1200);
  for (const no of ['2 eggs', '1 cup', '1 tbsp', 'a handful', '', '2 large', '1 scoop (30)', '3 slices'])
    assert.equal(gramsWritten(no), null, no);
});

test('a meal is added up only when every food has a written weight and is in the food data', () => {
  assert.deepEqual(
    foodsFigure(
      [
        { name: 'Chicken breast', amount: '200 g' },
        { name: 'Basmati rice', amount: '60g' },
      ],
      per100,
    ),
    { k: 510, p: 69, c: 47, f: 5 },
  );
  const cup = foodsFigure(
    [
      { name: 'Chicken breast', amount: '200 g' },
      { name: 'Basmati rice', amount: '1 cup' },
    ],
    per100,
  );
  assert.match(cup.why, /No weight in grams written for Basmati rice/);
  const lost = foodsFigure([{ name: 'Dragon fruit', amount: '100 g' }], per100);
  assert.match(lost.why, /Dragon fruit is not in Ember’s food data/);
  assert.match(foodsFigure([], per100).why, /lists no foods/);
});

test('days: weekdays lay out Monday to Sunday, a second Monday starts week two, a short unnamed plan goes round', () => {
  assert.equal(readWeekday('Monday'), 0);
  assert.equal(readWeekday('sun'), 6);
  assert.equal(readWeekday('Day 1'), -1);
  const wk = layDays(['Monday', 'Wednesday', 'Friday'].map(name => ({ week: null, name })));
  assert.deepEqual([wk.dated, wk.wk, wk.at], [true, 1, [0, 2, 4]]);
  const two = layDays(['Monday', 'Tuesday', 'Monday', 'Tuesday'].map(name => ({ week: null, name })));
  assert.deepEqual([two.wk, two.at], [2, [0, 1, 7, 8]]);
  const named = layDays([
    { week: 1, name: 'Monday' },
    { week: 2, name: 'Monday' },
  ]);
  assert.deepEqual([named.wk, named.at], [2, [0, 7]]);
  const round = layDays(['Day 1', 'Day 2', 'Training day'].map(name => ({ week: null, name })));
  assert.deepEqual([round.dated, round.at], [false, [0, 1, 2]]);
  // seven or more unnamed days are laid from Monday in the file's order, and that is said
  const seven = layDays(Array.from({ length: 7 }, (_, i) => ({ week: null, name: 'Day ' + (i + 1) })));
  assert.deepEqual([seven.dated, seven.wk, seven.byOrder, seven.at], [true, 1, true, [0, 1, 2, 3, 4, 5, 6]]);
  // more than a plan holds is said, never squeezed in
  const long = layDays(
    Array.from({ length: PLAN_WEEKS_MAX * 7 + 3 }, (_, i) => ({ week: null, name: 'Day ' + (i + 1) })),
  );
  assert.equal(long.over, 3);
});

test('a plan from a reading: the file’s figure is the coach’s own, the food data’s is an Estimate, else none', () => {
  const read = mealPlanReadCheck({
    name: 'Lean week',
    days: [
      {
        name: 'Monday',
        kcal: 1500,
        meals: [
          { meal: 'breakfast', name: 'Oats and whey', kcal: 450, protein: 35, carbs: 50, fat: 10 },
          {
            meal: 'lunch',
            name: 'Chicken and rice',
            foods: [
              { name: 'Chicken breast', amount: '200 g' },
              { name: 'Basmati rice', amount: '60 g' },
            ],
          },
          { meal: 'dinner', name: 'Stir fry', foods: [{ name: 'Mixed veg', amount: '2 handfuls' }] },
        ],
      },
      { name: 'Tuesday', kcal: 2000, meals: [{ meal: 'lunch', name: 'Wrap', kcal: 600 }] },
    ],
  });
  const out = planFromRead(read, per100);
  assert.equal(out.title, 'Lean week');
  assert.deepEqual(out.counts, { file: 2, est: 1, none: 1, meals: 4 });
  const mon = out.body.days[0].meals;
  assert.deepEqual(mon[0], { m: 'b', n: 'Oats and whey', k: 450, p: 35, c: 50, f: 10 });
  assert.equal(mon[1].e, 1, 'added up from the food data, so marked an estimate');
  assert.equal(mon[1].k, 510);
  assert.deepEqual([mon[2].k, mon[2].p], [0, 0]);
  assert.equal(out.slots[2].src, 'none');
  assert.match(out.slots[2].why, /No weight in grams/);
  // Tuesday's one meal is 600 against a day the file says is 2,000: said, and nothing changed
  assert.ok(
    out.notes.some(n => /Tuesday: the file says 2000 kcal for the day and its meals come to 600/.test(n)),
    out.notes.join(' | '),
  );
  assert.equal(out.body.days[1].meals[0].k, 600);
  // Monday has a meal without a figure, so its total is not compared
  assert.ok(!out.notes.some(n => /^Monday:/.test(n)));
  // never sized to anyone by itself, and the planner keeps the estimate mark
  assert.equal(out.body.fit, false);
  const kept = planClean(out.body);
  assert.equal(kept.days[0].meals[1].e, 1);
  assert.equal(kept.days[0].meals[0].e, undefined);
});
