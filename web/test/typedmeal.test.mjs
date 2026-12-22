// A meal typed as a list of foods, taken apart by rules: src/app/typedmeal.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitMeal } from '../src/app/typedmeal.js';

const say = q => (splitMeal(q) || []).map(p => `${p.said ? p.n + (p.weighed ? 'g ' : ' ') : ''}${p.q}`).join(' | ');

test('a plain list of foods is split, with the amount in front of each', () => {
  assert.equal(say('2 eggs and toast'), '2 eggs | toast');
  assert.equal(say('Chicken, rice and peas'), 'chicken | rice | peas');
  assert.equal(say('200g chicken breast with broccoli'), '200g chicken breast | broccoli');
  assert.equal(say('two rashers, an egg, and 2 slices of toast'), '2 rashers | 1 egg | 2 toast');
  assert.equal(say('beans on toast'), 'beans | toast');
  assert.equal(say('a bowl of porridge & a banana'), '1 porridge | 1 banana');
  assert.equal(say('0.5 kg potatoes plus butter'), '500g potatoes | butter');
  assert.equal(say('soup and a sandwich'), 'soup | 1 sandwich');
});

test('one food, or anything that is not a plain list, is left alone', () => {
  for (const q of [
    'eggs',
    '2 eggs',
    'ham and cheese sandwich',
    'cheese and onion crisps',
    'steak and kidney pie',
    'tea with milk',
    'cornflakes and milk',
    'half an avocado and toast',
    '2 tbsp peanut butter and banana',
    'cup of rice and chicken',
    'eggs and',
    'and toast',
    'a, b',
    '40 eggs and toast',
    'one, two, three, four, five, six, seven things, eggs, toast',
    '',
  ])
    assert.equal(splitMeal(q), null, q);
});
