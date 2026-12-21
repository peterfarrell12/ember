// Choosing several things in the Library and assigning them together: the rules. (08vs-several.js has the screens.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { severalKind, severalClash, severalDated, severalCan, severalNote, severalDone } from '../src/app/several.js';

test('each row is assigned the way its kind always was', () => {
  assert.equal(severalKind('p:1'), 'prog');
  assert.equal(severalKind('t:base'), 'prog');
  assert.equal(severalKind('i:1', { pkg: true }), 'pkg');
  assert.equal(severalKind('i:1', { dated: true }), 'menu');
  assert.equal(severalKind('i:1'), 'item');
  for (const k of ['w:1', 'x:1', 'f:1']) assert.equal(severalKind(k), null, k);
});

test('a client follows one programme, one rehab plan and one meal plan at a time', () => {
  assert.match(severalClash(['prog', 'item'], 'prog'), /one programme at a time/);
  assert.match(severalClash(['menu'], 'menu'), /one meal plan/);
  assert.equal(severalClash(['item', 'pkg'], 'pkg'), '');
  assert.equal(severalClash(['prog'], 'rehab'), '');
});

test('who can be given what', () => {
  const live = { kind: 'live', linked: true },
    sample = { kind: 'sample', linked: false },
    hand = { kind: 'hand', linked: false };
  assert.ok(severalCan(hand, 'prog'));
  assert.ok(!severalCan(hand, 'habit'));
  assert.ok(severalCan(sample, 'stack'));
  assert.ok(!severalCan(sample, 'item'));
  for (const k of ['prog', 'rehab', 'pkg', 'menu', 'item', 'habit', 'stack']) assert.ok(severalCan(live, k), k);
  assert.ok(!severalCan(live, null));
  assert.equal(severalNote(3, 3), '');
  assert.match(severalNote(1, 3), /1 of the 3/);
});

test('a day is asked for only when something starts on one', () => {
  assert.ok(severalDated(['item', 'habit']));
  assert.ok(!severalDated(['item', 'stack', 'rehab']));
});

test('what went and what did not is said', () => {
  assert.equal(severalDone(3, 2, []), '3 things assigned to 2 clients.');
  assert.equal(severalDone(1, 1, []), 'Assigned to 1 client.');
  assert.match(severalDone(3, 2, ['Oats']), /2 things went to 2 clients\. Not all of it did: check Oats\./);
  assert.match(severalDone(2, 2, ['A', 'B']), /Nothing was assigned/);
});
