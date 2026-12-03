// Saying what you ate: when listening ends by itself, and the person's own foods offered to Ember AI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  midSentence,
  quietFor,
  pastFoods,
  pastLines,
  pastPick,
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
