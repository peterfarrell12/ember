// The cup weights that turn a measured volume into grams: every figure is USDA's own, and the foods people
// photograph most find theirs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { densityFor } from '../src/app/density.js';
import { DENSITY_ROWS } from '../src/app/density-data.js';
import { densityRows, densitySource } from '../build/densities.mjs';

test('the list in the app is exactly what the build writes from USDA’s rows: nothing typed in by hand', () => {
  assert.deepEqual(DENSITY_ROWS, densityRows());
  assert.equal(fs.readFileSync(new URL('../src/app/density-data.js', import.meta.url), 'utf8'), densitySource());
});

test('each figure is the grams in USDA’s cup over the millilitres in it, and a sensible weight for a heap', () => {
  for (const [, gml, name, measure, grams] of DENSITY_ROWS) {
    assert.ok(Math.abs(gml - grams / 236.588) < 0.001, name);
    assert.match(measure, /^1 cup/, name);
    assert.ok(gml > 0.05 && gml < 1.15, name + ': ' + gml);
  }
});

test('foods as the UK tables and USDA name them find their figure; cooked and raw are told apart', () => {
  const g = n => (densityFor(n) || {}).gml;
  assert.equal(g('Rice, white, basmati, boiled'), 0.668);
  assert.equal(g('Rice, brown, wholegrain, boiled'), 0.828);
  assert.equal(g('Rice, white, long grain, raw'), undefined, 'raw rice is not a cupful of boiled rice');
  assert.equal(g('Beef, mince, stewed'), 0.528);
  assert.equal(g('Beef, mince, raw'), 0.951);
  assert.equal(g('Pasta, white, spaghetti, boiled'), 0.592);
  assert.equal(g('Mushrooms, white, raw'), 0.296);
  assert.equal(g('Mushrooms, white, fried in butter'), 0.676);
  assert.equal(g('Peppers, capsicum, red, raw'), 0.634);
  assert.equal(g('Spinach, baby, raw'), 0.106);
  assert.match(densityFor('Rice, white, basmati, boiled').from, /Rice, white, long-grain.*158 g/);
});

test('a solid piece and anything not listed has no figure, so Ember AI’s estimate stands', () => {
  for (const n of [
    'Chicken, breast, grilled',
    'Beef, sirloin steak, grilled',
    'Salmon, baked',
    'Eggs, chicken, whole, boiled',
    'Rice cakes',
    '',
    null,
  ])
    assert.equal(densityFor(n), null, String(n));
});
