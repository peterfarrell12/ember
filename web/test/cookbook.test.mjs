// The cookbook's filters and the shopping list's rules (src/app/cookbook.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  servingFacts,
  recipeMeals,
  madeWith,
  cookMatch,
  cookFilters,
  aisleOf,
  shopMerge,
  shopAmount,
  shopText,
  shopKey,
} from '../src/app/cookbook.js';

const card = (o = {}) => ({ key: 'r:x', n: 'Thing', ml: [], mins: 0, tags: [], per: null, ings: [], ...o });

test('high protein, high carb and under 500 kcal come from the figures, never from a tag', () => {
  assert.deepEqual(servingFacts({ k: 400, p: 25, c: 30 }), { hp: true, hc: false, u5: true });
  assert.deepEqual(servingFacts({ k: 600, p: 20, c: 80 }), { hp: false, hc: true, u5: false });
  // a fifth of the calories exactly is the EU line, and counts
  assert.equal(servingFacts({ k: 500, p: 25, c: 0 }).hp, true);
  // no figures: nothing
  assert.deepEqual(servingFacts(null), { hp: false, hc: false, u5: false });
  assert.deepEqual(servingFacts({ k: 0, p: 0, c: 0 }), { hp: false, hc: false, u5: false });
  // a coach's "High protein" tag on a low-protein recipe does not pass the worked-out filter
  assert.equal(cookMatch(card({ tags: ['High protein'], per: { k: 500, p: 5, c: 60, f: 20 } }), { f: ['hp'] }), false);
});

test('a recipe is for the meals its writer chose, else its meal tags, else where it was logged', () => {
  assert.deepEqual(recipeMeals({ ml: ['b', 'x'] }), ['b']);
  assert.deepEqual(recipeMeals({ tags: ['Dinner', 'Quick', 'Snack'] }), ['d', 's']);
  assert.deepEqual(recipeMeals({}, ['l', 'q']), ['l']);
  assert.deepEqual(recipeMeals({}), []);
});

test('what a recipe is made with is read from the ingredient names and nothing looser', () => {
  assert.deepEqual(madeWith(['Egg', 'Spinach']), ['Eggs']);
  assert.deepEqual(madeWith(['Turkey rashers']), ['Turkey']);
  assert.deepEqual(madeWith(['Turkey mince']), ['Turkey']);
  assert.deepEqual(madeWith(['Back bacon rashers']), ['Pork']);
  assert.deepEqual(madeWith(['Eggplant']), []);
  assert.deepEqual(madeWith(['Salmon fillet', 'Basmati rice']), ['Fish']);
});

test('search, meal and every chosen filter must hold', () => {
  const a = card({
      n: 'Protein overnight oats',
      ml: ['b'],
      mins: 5,
      tags: ['Vegetarian'],
      per: { k: 410, p: 32, c: 48, f: 9 },
      ings: ['Porridge oats', 'Whey'],
    }),
    b = card({
      n: 'Beef chilli',
      ml: ['d'],
      mins: 45,
      tags: ['Mexican'],
      per: { k: 640, p: 45, c: 60, f: 20 },
      ings: ['Beef mince', 'Kidney beans'],
    });
  assert.equal(cookMatch(a, { m: 'b' }), true);
  assert.equal(cookMatch(b, { m: 'b' }), false);
  assert.equal(cookMatch(a, { q: 'oats' }), true);
  assert.equal(cookMatch(b, { q: 'kidney bean' }), true); // an ingredient finds it, plural or not
  assert.equal(cookMatch(a, { f: ['hp', 'u5', 'm15', 't:Vegetarian', 'w:Oats'] }), true);
  assert.equal(cookMatch(b, { f: ['m30'] }), false);
  assert.equal(cookMatch(b, { f: ['t:Mexican', 'w:Beef'] }), true);
  assert.equal(cookMatch(card({ mins: 0 }), { f: ['m15'] }), false); // no time given is not quick
});

test('only the filters something would pass are offered', () => {
  const fs = cookFilters([card({ tags: ['Keto'], per: { k: 300, p: 30, c: 5, f: 18 }, ings: ['Egg'] })]).map(x => x.id);
  assert.ok(fs.includes('hp') && fs.includes('u5') && fs.includes('t:Keto') && fs.includes('w:Eggs'));
  assert.ok(!fs.includes('hc') && !fs.includes('t:Vegan') && !fs.includes('m15'));
});

test('an item goes in its aisle by its core food group, else by its words', () => {
  assert.equal(aisleOf('Anything', 'fish'), 'meat');
  assert.equal(aisleOf('Red pepper'), 'veg');
  assert.equal(aisleOf('Chicken stock cubes'), 'cupboard');
  assert.equal(aisleOf('Chicken breast'), 'meat');
  assert.equal(aisleOf('Peanut butter'), 'cupboard');
  assert.equal(aisleOf('Greek yoghurt 0%'), 'dairy');
  assert.equal(aisleOf('Wholemeal wraps'), 'bakery');
  assert.equal(aisleOf('Frozen peas'), 'frozen');
  assert.equal(aisleOf('Chopped tomatoes, canned'), 'cupboard');
  assert.equal(aisleOf('Washing-up liquid'), 'other');
});

test('the list adds up the same food, keeps a measure as written, and a ticked one comes back', () => {
  let i = 0;
  const id = () => 'i' + ++i;
  let { list, n } = shopMerge([], [{ n: 'Red peppers', g: 200 }, { n: 'Soy sauce', u: '2 tbsp' }, ''], 'Stir-fry', id);
  assert.equal(n, 2);
  ({ list } = shopMerge(
    list,
    [
      { n: 'red pepper', g: 150 },
      { n: 'Soy sauce', u: '1 tbsp' },
    ],
    'Chilli',
    id,
  ));
  assert.equal(list.length, 2);
  assert.equal(list[0].g, 350);
  assert.deepEqual(list[0].from, ['Stir-fry', 'Chilli']);
  assert.deepEqual(list[1].u, ['2 tbsp', '1 tbsp']);
  list[0].t = true;
  ({ list } = shopMerge(list, [{ n: 'Red pepper', g: 100 }], 'Omelette', id));
  assert.equal(list[0].t, false);
  assert.equal(list[0].g, 100);
  assert.deepEqual(list[0].from, ['Omelette']);
  assert.equal(shopKey('Tomatoes'), shopKey('tomato'));
});

test('amounts read plainly and the copied list goes by aisle, leaving out what is ticked', () => {
  assert.equal(shopAmount({ g: 348 }), '350 g');
  assert.equal(shopAmount({ g: 1240 }), '1.2 kg');
  assert.equal(shopAmount({ g: 2 }), '5 g');
  assert.equal(shopAmount({ g: 0, u: ['2 tbsp'] }), '2 tbsp');
  const t = shopText([
    { n: 'Milk', g: 0, u: ['2 l'], a: 'dairy' },
    { n: 'Onion', g: 150, a: 'veg' },
    { n: 'Bread', a: 'bakery', t: true },
  ]);
  assert.equal(t, 'Fruit and veg\n- Onion, 150 g\n\nDairy and eggs\n- Milk, 2 l');
});
