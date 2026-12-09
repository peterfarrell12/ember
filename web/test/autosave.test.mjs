// Autosave in the coach's builders: where a change is written, what the header says, which drafts come back.
// The rules are in src/app/autosave.js; the screens in src/app/08vw-autosave.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  asWhere,
  asWords,
  asChanged,
  asDraftWorth,
  asWhen,
  asKey,
  AS_KEEP_DAYS,
  AS_WAIT,
  AS_WAIT_SERVER,
} from '../src/app/autosave.js';

test('nothing reaches a client by itself, and a draft from Ember AI is never saved for the coach', () => {
  assert.equal(asWhere({}), 'item');
  assert.equal(asWhere({ live: true }), 'draft'); // someone has it: the coach's changes wait as a draft
  assert.equal(asWhere({ ai: true }), 'none');
  assert.equal(asWhere({ ai: true, live: true }), 'none');
  assert.equal(asWhere({ empty: true }), 'none'); // nothing worth keeping yet
});

test('the header says what happened, in words', () => {
  assert.equal(asWords('saved'), 'Saved');
  assert.equal(asWords('saving'), 'Saving…');
  assert.match(asWords('draft'), /Clients still have the last version/);
  assert.match(asWords('off'), /could not be reached/);
  assert.equal(asWords('nonsense'), '');
  // no emoji, nothing shouted
  for (const k of ['saved', 'saving', 'draft', 'off', 'wait'])
    assert.doesNotMatch(asWords(k), /[\u{1F300}-\u{1FAFF}!]/u);
});

test('a change is a change', () => {
  assert.equal(asChanged('{"a":1}', '{"a":1}'), false);
  assert.equal(asChanged('{"a":1}', '{"a":2}'), true);
});

test('a draft comes back only when it is recent and differs from the item', () => {
  const now = Date.UTC(2026, 11, 8, 12);
  assert.equal(asDraftWorth(null, 'x', now), false);
  assert.equal(asDraftWorth({ at: now - 1000, snap: 'x' }, 'x', now), false);
  assert.equal(asDraftWorth({ at: now - 1000, snap: 'y' }, 'x', now), true);
  assert.equal(asDraftWorth({ at: now - (AS_KEEP_DAYS + 1) * 86400000, snap: 'y' }, 'x', now), false);
  assert.equal(asDraftWorth({ snap: 'y' }, 'x', now), false);
});

test('when a draft was kept, in plain words', () => {
  const at = new Date(2026, 11, 8, 14, 5).getTime();
  assert.equal(asWhen(at, new Date(2026, 11, 8, 18, 0).getTime()), 'at 14:05');
  assert.equal(asWhen(at, new Date(2026, 11, 9, 9, 0).getTime()), 'yesterday at 14:05');
  assert.equal(asWhen(at, new Date(2026, 11, 12, 9, 0).getTime()), 'on Tue 8 Dec');
});

test('keys and waits', () => {
  assert.equal(asKey('menu', 'abc'), 'menu:abc');
  assert.equal(asKey('pkg', ''), 'pkg:new');
  assert.ok(AS_WAIT < AS_WAIT_SERVER && AS_WAIT_SERVER <= 2000);
});
