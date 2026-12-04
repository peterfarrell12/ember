// Reading a meal photo ingredient by ingredient: the rules in src/app/photoread.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  photoBox,
  photoInfo,
  howLine,
  howLineFull,
  scaleNote,
  otherState,
  sameEnergyGrams,
} from '../src/app/photoread.js';
import { TASKS } from '../src/app/ai-tasks.js';

test('a box is kept as fractions of the picture, whatever scale the reply used', () => {
  assert.deepEqual(photoBox([0.1, 0.2, 0.5, 0.6]), [0.1, 0.2, 0.5, 0.6]);
  assert.deepEqual(photoBox([10, 20, 50, 60]), [0.1, 0.2, 0.5, 0.6]);
  assert.deepEqual(photoBox([100, 200, 500, 600]), [0.1, 0.2, 0.5, 0.6]);
  assert.deepEqual(photoBox([-0.2, 0, 1.2, 1]), [0, 0, 1, 1]);
});

test('a box that is not four numbers, or has no size, is dropped', () => {
  for (const b of [null, 'x', [1, 2, 3], [0.1, 0.1, 0.1, 0.5], ['a', 0, 1, 1], [0, 0, NaN, 1]])
    assert.equal(photoBox(b), null);
});

test('what Ember AI says about an item is cleaned, and anything unexpected is dropped', () => {
  const eggs = photoInfo({ name: 'eggs, raw', state: 'raw', how: 'count', count: 2, alt: '', box: [0, 0, 0.5, 0.5] });
  assert.deepEqual(eggs, {
    state: 'raw',
    how: 'count',
    count: 2,
    alt: '',
    box: [0, 0, 0.5, 0.5],
    ml: null,
    on: '',
    gml: null,
  });
  const odd = photoInfo({ name: 'rice', state: 'fried', how: '<b>', count: 'two', alt: 7, box: 'left' });
  assert.deepEqual(odd, { state: '', how: 'mound', count: null, alt: '', box: null, ml: null, on: '', gml: null });
  assert.equal(photoInfo(null).how, 'mound');
});

test('a count with no number falls back to "by eye", and a packaged item says it came from the pack', () => {
  assert.equal(photoInfo({ how: 'count', count: 0 }).how, 'mound');
  assert.equal(photoInfo({ packaged: true }).how, 'pack');
  assert.equal(photoInfo({ label: true }).how, 'pack');
});

test('a reply cannot claim an amount was measured: only the phone can say that', () => {
  assert.equal(photoInfo({ how: 'depth', ml: 300 }).how, 'mound');
  assert.equal(photoInfo({ how: 'depth', ml: 300 }).ml, null);
});

test('what the food stands on and its density are kept only when they make sense', () => {
  assert.deepEqual([photoInfo({ on: 'plate', gml: 0.8 }).on, photoInfo({ on: 'plate', gml: 0.8 }).gml], ['plate', 0.8]);
  assert.equal(photoInfo({ on: 'the moon' }).on, '');
  for (const g of [0, -1, 9, 'heavy', null]) assert.equal(photoInfo({ gml: g }).gml, null);
});

test('a second guess that is the same food as the first is not a second guess', () => {
  assert.equal(photoInfo({ name: 'Mushrooms', alt: 'mushrooms' }).alt, '');
  assert.equal(photoInfo({ name: 'mushrooms, fried', alt: 'beef mince, fried' }).alt, 'beef mince, fried');
});

test('each amount says how it was reached', () => {
  assert.equal(howLine({ how: 'count', count: 2 }), '2 counted');
  assert.equal(howLine({ how: 'mound' }), 'By eye');
  assert.equal(howLine({ how: 'mix' }), 'Part of a mix, by eye');
  assert.equal(howLine({ how: 'trace' }), 'A little, by eye');
  assert.equal(howLine({ how: 'pack' }), 'From the pack');
  assert.equal(howLine({ how: 'depth', ml: 309.6 }), 'Measured, 310 ml');
  assert.equal(howLine({ how: 'depth', ml: 309.6, eye: 180 }), 'Measured, 310 ml. By eye it looked like 180 g');
  assert.equal(howLineFull({ how: 'mound', odd: true }), 'By eye. The measurement did not fit, so it was not used');
  assert.equal(howLineFull({ how: 'mound' }), 'By eye');
  assert.equal(howLine({ how: 'mound', scaled: true }), 'By eye, with the picture’s real size known');
  assert.equal(howLine({ how: 'count', count: 2, scaled: true }), '2 counted');
  assert.match(scaleNote({ w: 0.362, h: 0.483 }), /about 36 cm .* left to right, and about 48 cm from top to bottom/);
  assert.equal(scaleNote(null), '');
  assert.equal(howLine({ how: 'depth', ml: 134, gfrom: 'x' }), 'Measured, 134 ml, weighed by USDA’s cupful');
  assert.equal(howLine({ how: 'yours' }), 'Added by you');
  assert.equal(howLine({ how: 'set' }), 'Your figure');
});

test('boiled rice and pasta know the name of their raw food, and the other way round', () => {
  assert.deepEqual(otherState('Rice, white, basmati, boiled in unsalted water'), {
    to: 'raw',
    names: ['Rice, white, basmati, raw', 'Rice, white, basmati, raw'],
  });
  assert.equal(
    otherState('Pasta, white, spaghetti, dried, boiled in unsalted water').names[0],
    'Pasta, white, spaghetti, dried, raw',
  );
  const up = otherState('Rice, white, basmati, raw');
  assert.equal(up.to, 'cooked');
  assert.ok(up.names.includes('Rice, white, basmati, boiled in unsalted water'));
});

test('meat, fish and vegetables are never converted: cooking changes more than their water', () => {
  for (const n of [
    'Beef, mince, raw',
    'Beef, mince, stewed',
    'Mushrooms, white, raw',
    'Salmon, grilled',
    'Rice pudding, canned',
  ])
    assert.equal(otherState(n), null, n);
});

test('raw and boiled are converted by their calories, so the energy logged stays the same', () => {
  assert.equal(sameEnergyGrams(180, 117, 351), 60);
  assert.equal(sameEnergyGrams(60, 351, 117), 180);
  assert.equal(sameEnergyGrams(180, 0, 351), null);
  assert.equal(sameEnergyGrams(0, 117, 351), null);
});

test('the photo brief asks for every ingredient separately and keeps the words the label rules depend on', () => {
  const p = TASKS.parse_photo.build({ intro: 'This photo shows a meal or a food product', note: '' });
  assert.match(p, /every ingredient you can see as its own item/);
  assert.match(p, /raw or cooked/);
  for (const f of ['"state"', '"how"', '"count"', '"alt"', '"box"', '"on"', '"gml"']) assert.ok(p.includes(f), f);
  assert.match(p, /shelf ticket/);
  assert.match(p, /"label": true/);
});
