// The coach's bell: what counts, what is seen, and that the same happening is never counted twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { alertKind, payNews, bellSort, bellUnread, bellSeen, bellBadge, BELL_KEEP } from '../src/app/bell.js';

test('an alert is named without its figure, so it keys the same from day to day', () => {
  assert.equal(alertKind('No activity for 4 days'), 'idle');
  assert.equal(alertKind('No activity for 9 days'), 'idle');
  assert.equal(alertKind('Behind on sessions: 1 of 4 in the last 7 days'), 'behind');
  assert.equal(alertKind('No session for 6 days'), 'nosess');
  assert.equal(alertKind('Pain at 6 out of 10'), 'pain');
  assert.equal(alertKind('Pain is rising'), 'painup');
  assert.equal(alertKind('Low recovery score: 31'), 'ready');
  assert.equal(alertKind('Food logged on 2 of the last 7 days'), 'food');
  assert.equal(alertKind('Something new'), 'other');
});

test('a payment is news when it starts, fails or stops; an open request is not', () => {
  assert.equal(payNews('open'), null);
  assert.equal(payNews('withdrawn'), null);
  assert.equal(payNews('active').hot, true);
  assert.equal(payNews('late').hot, true);
  assert.equal(payNews('cancelling').hot, true);
  assert.equal(payNews('ended').hot, false);
});

test('the bell keeps a fortnight, newest first, each key once', () => {
  const items = [
    { key: 'a', at: '2026-12-01', hot: true },
    { key: 'b', at: '2026-12-02T09:30:00Z', hot: true },
    { key: 'a', at: '2026-12-02', hot: true },
    { key: 'old', at: '2026-11-10', hot: true },
    { key: 'edge', at: '2026-11-18', hot: false },
  ];
  assert.deepEqual(
    bellSort(items, '2026-12-02').map(i => i.key),
    ['b', 'a', 'edge'],
  );
});

test('only hot items not yet seen count', () => {
  const items = [
    { key: 'ck:1', hot: true },
    { key: 'ev:1', hot: false },
    { key: 'al:1', hot: true },
  ];
  assert.deepEqual(
    bellUnread(items, undefined).map(i => i.key),
    ['ck:1', 'al:1'],
  );
  assert.deepEqual(
    bellUnread(items, ['ck:1']).map(i => i.key),
    ['al:1'],
  );
});

test('seen keys are kept once, newest last, and capped', () => {
  assert.deepEqual(bellSeen(['a', 'b'], [{ key: 'a' }, { key: 'c' }]), ['b', 'a', 'c']);
  const many = Array.from({ length: BELL_KEEP }, (_, i) => 'k' + i);
  const next = bellSeen(many, [{ key: 'new' }]);
  assert.equal(next.length, BELL_KEEP);
  assert.equal(next[next.length - 1], 'new');
  assert.equal(next[0], 'k1');
});

test('the badge', () => {
  assert.equal(bellBadge(0), '');
  assert.equal(bellBadge(7), '7');
  assert.equal(bellBadge(140), '99+');
});
