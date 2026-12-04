// Saying what you ate: when listening ends by itself, and the person's own foods offered to Ember AI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  midSentence,
  quietFor,
  pastFoods,
  pastLines,
  pastPick,
  savedFoods,
  undoAsked,
  copyFrom,
  waterAsked,
  VOICE_PAUSE,
  VOICE_PAUSE_MID,
  PAST_MAX,
} from '../src/app/voicelog.js';

test('a sentence that stops on a joining word, an article or a bare number is not finished', () => {
  for (const t of ['two eggs and', 'porridge with', 'I had a', 'a slice of', 'I had two', 'toast, ', 'erm', 'beans on'])
    assert.equal(midSentence(t), true, t);
  for (const t of ['two eggs and toast', 'a flat white', 'four eggs', 'how am I doing today', ''])
    assert.equal(midSentence(t), false, t);
});

test('listening waits longer after an unfinished sentence', () => {
  assert.equal(quietFor('two eggs on toast'), VOICE_PAUSE);
  assert.equal(quietFor('two eggs and'), VOICE_PAUSE_MID);
  assert.ok(VOICE_PAUSE >= 3000, 'a pause to think is not taken for the end');
});

const egg = { n: 'Egg, fried', b: '', k: 196, ports: [['1 large', 60]], ct: 9, src: 'M' };
const oats = { n: 'Porridge oats', b: 'Flahavans', k: 375, ports: [['1 sachet', 27]], ct: 3, src: 'B' };
const guess = { n: 'Chicken curry', b: '', k: 150, ct: 20, src: 'AI' };
const recipe = { n: 'My chilli', id: 'r12', k: 120, ct: 30 };

test('the foods offered are the most logged first, without Ember AI guesses or recipes', () => {
  const list = pastFoods([oats, guess, egg, recipe]);
  assert.deepEqual(
    list.map(x => [x.key, x.food.n]),
    [
      ['p1', 'Egg, fried'],
      ['p2', 'Porridge oats'],
    ],
  );
  const many = Array.from({ length: 80 }, (_, i) => ({ n: 'Food ' + i, k: 100, ct: 1 }));
  assert.equal(pastFoods(many).length, PAST_MAX);
  assert.deepEqual(pastFoods(undefined), []);
});

test('each line has the name, brand, figures, portions and usual amount, and nothing about when', () => {
  const lines = pastLines(pastFoods([egg, oats]), f => (f === egg ? '2 large' : ''));
  assert.equal(lines.split('\n')[0], 'p1: Egg, fried, 196 kcal per 100 g; 1 large = 60 g; usually 2 large');
  assert.equal(lines.split('\n')[1], 'p2: Porridge oats (Flahavans), 375 kcal per 100 g; 1 sachet = 27 g');
});

test('an item names one of the foods by its key', () => {
  const list = pastFoods([egg, oats]);
  assert.equal(pastPick({ name: 'egg, fried', past: 'p1' }, list), egg);
  assert.equal(pastPick({ past: ' P2 ' }, list), oats);
  assert.equal(pastPick({ past: 'p9' }, list), null);
  assert.equal(pastPick({ name: 'egg' }, list), null);
});

test('saved meals and recipes are offered by their own keys, marked as saved, and picked like any other', () => {
  const recipes = {
    a: { id: 'a', n: 'Protein oats', sv: 1, items: [{ g: 350, k: 420 }] },
    b: { id: 'b', n: 'Empty', sv: 1, items: [] },
  };
  const toFood = r => ({ id: 'r' + r.id, n: r.n, k: 120, ports: [['1 serving', 350]], src: 'R' });
  const saved = savedFoods(recipes, toFood);
  assert.equal(saved.length, 1, 'a recipe with no foods in it is left out');
  assert.equal(saved[0].key, 's1');
  const list = pastFoods([egg]).concat(saved);
  assert.equal(
    pastLines(list).split('\n')[1],
    's1: Protein oats (saved meal or recipe), 120 kcal per 100 g; 1 serving = 350 g',
  );
  assert.equal(pastPick({ past: 's1' }, list).n, 'Protein oats');
});

test('only plain words for taking back the last log skip Ember AI', () => {
  for (const t of ['undo', 'Scratch that.', 'take that off', 'No, delete that', 'take it back', 'cancel that'])
    assert.equal(undoAsked(t), true, t);
  for (const t of ['undo the toast and add beans', 'take the toast off', 'scratch that, it was three eggs', ''])
    assert.equal(undoAsked(t), false, t);
});

test('a meal can be logged again from the last fortnight only', () => {
  assert.equal(copyFrom('2026-12-02', '2026-12-03'), '2026-12-02');
  assert.equal(copyFrom('2026-11-19', '2026-12-03'), '2026-11-19');
  assert.equal(copyFrom('2026-11-18', '2026-12-03'), '');
  assert.equal(copyFrom('2026-12-03', '2026-12-03'), '', 'not today');
  assert.equal(copyFrom('2026-12-04', '2026-12-03'), '', 'not the future');
  assert.equal(copyFrom('yesterday', '2026-12-03'), '');
});

test('water said on its own is worked out without Ember AI; anything more goes to Ember AI', () => {
  const cases = {
    'a pint of water': 568,
    '500 ml of water': 500,
    'two glasses of water': 500,
    'I drank a litre of water': 1000,
    'half a litre of water': 500,
    'two bottles of water': 1000,
    '750ml of sparkling water': 750,
  };
  for (const [t, ml] of Object.entries(cases)) assert.equal(waterAsked(t), ml, t);
  for (const t of ['a glass of water and a banana', 'water', 'a pint of Guinness', '20 litres of water', ''])
    assert.equal(waterAsked(t), 0, t);
});
