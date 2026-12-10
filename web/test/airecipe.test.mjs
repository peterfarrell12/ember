// Recipes from what a person has in: the size of a serving, the reply read safely, how a serving fits, what to buy,
// and what the task sends to Ember AI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { airBudget, fridgeIn, airFit, airNeed } from '../src/app/airecipe.js';
import { TASKS } from '../../supabase/functions/_shared/ai-tasks.js';

test('a serving is a fair share of the day for the meal, never more than is left', () => {
  assert.deepEqual(airBudget({ k: 1500, p: 100 }, 2000, 'd'), { k: 800, p: 60, none: false, capped: false });
  const late = airBudget({ k: 420, p: 30 }, 2000, 'd');
  assert.equal(late.k, 420);
  assert.equal(late.capped, true);
  assert.ok(late.p <= 30);
  const snack = airBudget({ k: 1500, p: 100 }, 2000, 's');
  assert.equal(snack.k, 240);
  // nothing left: as light as it gets, and said so
  const none = airBudget({ k: 0, p: 0 }, 2000, 'l');
  assert.equal(none.none, true);
  assert.equal(none.k, 150);
});

test('the reply is read safely: lines with whether they are had, nothing else kept', () => {
  const r = fridgeIn({
    found: true,
    name: 'Chickpea and spinach eggs',
    why: 'Quick and high in protein.',
    servings: 2,
    minutes: 20,
    kcal: 999,
    ingredients: [
      { line: '4 medium eggs', have: true },
      { line: '1 x 400 g tin chickpeas, drained', have: true },
      { line: '50 g feta', have: false },
      { line: '' },
      '100 g spinach',
    ],
    steps: ['Fry the chickpeas.', 'Add the spinach.', 'Crack in the eggs.'],
  });
  assert.equal(r.found, true);
  if (!r.found) return;
  assert.deepEqual(r.lines, ['4 medium eggs', '1 x 400 g tin chickpeas, drained', '50 g feta', '100 g spinach']);
  assert.deepEqual(r.have, [true, true, false, true]);
  assert.equal(r.servings, 2);
  assert.equal(r.mins, 20);
  assert.equal('kcal' in r, false);
  assert.equal(fridgeIn({ found: false, why: 'Only salt was named.' }).found, false);
  assert.equal(fridgeIn({ found: true, ingredients: ['1 egg'] }).found, false);
  assert.equal(fridgeIn(null).found, false);
  // a silly servings count falls back to one
  const odd = fridgeIn({ found: true, servings: 400, ingredients: ['1 egg', '10 g butter'] });
  assert.equal(odd.found && odd.servings, 1);
});

test('a serving fits, runs over what it aimed at, or over what is left today', () => {
  const bud = { k: 600, p: 40 };
  assert.deepEqual(airFit(620, bud, 1000), { state: 'fits', by: 0, after: 380 });
  assert.equal(airFit(720, bud, 1000).state, 'over');
  assert.equal(airFit(720, bud, 1000).by, 120);
  assert.equal(airFit(900, bud, 700).state, 'over_day');
  assert.equal(airFit(900, bud, 700).by, 200);
});

test('what to buy: matched foods from lines not had, by weight, and unmatched lines by their words', () => {
  const lines = ['4 eggs', '50 g feta', 'a pinch of sumac', '100 g spinach'];
  const have = [true, false, false, true];
  const items = [
    { food: { n: 'Egg' }, g: 200, line: 0 },
    { food: { n: 'Feta' }, g: 50, line: 1 },
    { food: { n: 'Spinach' }, g: 100, line: 3 },
    { food: { n: 'Olive oil' }, g: 5, line: -1 },
  ];
  assert.deepEqual(airNeed(items, have, lines), [{ n: 'Feta', g: 50 }, { n: 'a pinch of sumac' }]);
  assert.deepEqual(airNeed(items, [true, true, true, true], lines), []);
});

test('the task sends only what the person said, the meal, the size and the servings', () => {
  const t = TASKS.fridge_recipe;
  assert.ok(t, 'fridge_recipe is a task');
  assert.equal(t.feature, undefined, 'for everyone, not only coaches');
  assert.deepEqual(t.vars, ['have', 'meal', 'kcal', 'protein', 'servings', 'shop']);
  assert.deepEqual(t.optional, ['want', 'avoid', 'seen']);
  const p = t.build({
    have: 'eggs, spinach',
    meal: 'dinner',
    kcal: '600',
    protein: '40',
    servings: '1',
    shop: 'no',
    want: '',
    avoid: '',
    seen: '',
  });
  assert.match(p, /Use only what they have/);
  assert.match(p, /about 600 kcal with 40 g of protein/);
  assert.match(p, /Do not give calories, macros or any nutrition figure/);
  assert.ok(p.trim().endsWith('eggs, spinach'), 'what they have comes last, as content');
  assert.match(
    t.build({ have: 'x', meal: 'lunch', kcal: '1', protein: '1', servings: '2', shop: 'yes' }),
    /up to four things/,
  );
});
