// Ember Call's rules (callroom.js): when a call opens, the words put together from the two sides, what the
// screen says about writing them down, and the network addresses a browser may be given.
//   cd web && npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CALL_REC_V,
  callOpenAt,
  callShowJoin,
  iceClean,
  ICE_FREE,
  callLines,
  callText,
  callClock,
  recState,
  callWhy,
} from '../src/app/callroom.js';
import fs from 'node:fs';

const at = '2027-01-10T10:00:00Z',
  t = Date.parse(at);

test('a call opens half an hour before and closes an hour after its end', () => {
  assert.equal(callOpenAt(at, 30, t - 31 * 6e4), 'early');
  assert.equal(callOpenAt(at, 30, t - 29 * 6e4), 'open');
  assert.equal(callOpenAt(at, 30, t + 89 * 6e4), 'open');
  assert.equal(callOpenAt(at, 30, t + 91 * 6e4), 'over');
});

test('the join button shows from an hour before until the call is over', () => {
  assert.equal(callShowJoin(at, 30, t - 61 * 6e4), false);
  assert.equal(callShowJoin(at, 30, t - 50 * 6e4), true);
  assert.equal(callShowJoin(at, 30, t + 10 * 6e4), true);
  assert.equal(callShowJoin(at, 30, t + 100 * 6e4), false);
});

test('only stun and turn addresses are passed to a browser', () => {
  const got = iceClean([
    { urls: ['stun:stun.cloudflare.com:3478', 'https://evil.example'] },
    { urls: 'turn:turn.cloudflare.com:3478?transport=udp', username: 'u', credential: 'c' },
    { urls: 'javascript:alert(1)' },
    null,
  ]);
  assert.deepEqual(got, [
    { urls: ['stun:stun.cloudflare.com:3478'] },
    { urls: ['turn:turn.cloudflare.com:3478?transport=udp'], username: 'u', credential: 'c' },
  ]);
  assert.deepEqual(iceClean('nope'), []);
  assert.ok(ICE_FREE[0].urls[0].startsWith('stun:'));
});

test('the two sides are laid in order, and a run by one speaker is joined', () => {
  const lines = callLines(
    [
      {
        who: 'a',
        at: 1000,
        u: [
          { start: 0, transcript: 'Hi Sam.' },
          { start: 2, transcript: 'How was the week?' },
        ],
      },
      { who: 'b', at: 3000, u: [{ start: 2, transcript: 'Good, I trained four times.' }] },
      {
        who: 'a',
        at: 61000,
        u: [
          { start: 0, transcript: 'Great.' },
          { start: 1, transcript: '   ' },
        ],
      },
      { who: 'x', at: 0, u: [{ start: 0, transcript: 'never' }] },
    ],
    { a: 'You', b: 'Sam' },
  );
  assert.deepEqual(
    lines.map(l => [l.who, l.t]),
    [
      ['You', 'Hi Sam. How was the week?'],
      ['Sam', 'Good, I trained four times.'],
      ['You', 'Great.'],
    ],
  );
  assert.equal(lines[1].s, 4);
  assert.equal(callText(lines).split('\n')[2], '[1:00] You: Great.');
  assert.deepEqual(callLines([], { a: 'You', b: 'Sam' }), []);
});

test('the clock', () => {
  assert.equal(callClock(0), '0:00');
  assert.equal(callClock(65000), '1:05');
  assert.equal(callClock(-5), '0:00');
});

test('the words are written down only with both yeses, and only when open', () => {
  assert.equal(recState({ h: true, g: true }, 'h', false).k, 'closed');
  assert.equal(recState({ h: true, g: true }, 'g', true).k, 'on');
  assert.equal(recState({ h: true }, 'h', true).k, 'mine');
  assert.equal(recState({ h: true }, 'g', true).k, 'theirs');
  assert.equal(recState({}, 'g', true).k, 'off');
});

test('every refusal the database gives has words', () => {
  for (const c of ['too_early', 'over', 'cancelled', 'off', 'not_found'])
    assert.ok(!/could not be reached/.test(callWhy(c)), c);
});

test('the version of the yes is the same in the app and the database', () => {
  const sql = fs.readFileSync(
    new URL('../../supabase/migrations/20270505100000_ember_calls.sql', import.meta.url),
    'utf8',
  );
  assert.ok(sql.includes(`'${CALL_REC_V}'`));
});
