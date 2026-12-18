// Where a client is in their time with the coach (clientlife.js): one state each, worked out by rules, in the
// order the tabs show them, with the words a coach reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lifeOf,
  lifeCounts,
  breakNow,
  lifeDay,
  LIFE_KEYS,
  LIFE_NAME,
  LIFE_ABOUT,
  JOINING_DAYS,
} from '../src/app/clientlife.js';

const T = '2026-12-18';

test('the coach as their own client has no state', () => {
  assert.equal(lifeOf({ kind: 'me' }, T), null);
});

test('an invitation says how long it has waited', () => {
  assert.equal(lifeOf({ kind: 'invite', sent: '2026-12-18T09:00:00Z' }, T).words, 'Invited today');
  assert.equal(lifeOf({ kind: 'invite', sent: '2026-12-17T09:00:00Z' }, T).words, 'Invited yesterday');
  const l = lifeOf({ kind: 'invite', sent: '2026-12-11' }, T);
  assert.equal(l.k, 'invited');
  assert.equal(l.words, 'Invited 7 days ago');
  assert.equal(l.n, 7);
});

test('the first fortnight after accepting is Joining, counted by day', () => {
  const l = lifeOf({ kind: 'live', since: T }, T);
  assert.equal(l.k, 'joining');
  assert.equal(l.words, 'Joining, day 1 of ' + JOINING_DAYS);
  assert.equal(lifeOf({ kind: 'live', since: '2026-12-05' }, T).words, 'Joining, day 14 of 14');
  assert.equal(lifeOf({ kind: 'live', since: '2026-12-04' }, T).k, 'active');
  // a start day in the future (a record typed ahead) is not Joining yet
  assert.equal(lifeOf({ kind: 'manual', since: '2026-12-20' }, T).k, 'active');
  assert.equal(lifeOf({ kind: 'manual' }, T).k, 'active');
});

test('archived wins over everything, then stopped sharing, then a break', () => {
  const brk = { from: '2026-12-15', to: '2027-01-03' };
  assert.equal(lifeOf({ kind: 'live', archived: true, stopped: true, brk, since: T }, T).k, 'archived');
  assert.equal(lifeOf({ kind: 'live', stopped: true, brk }, T).k, 'stopped');
  const b = lifeOf({ kind: 'live', brk, since: T }, T);
  assert.equal(b.k, 'break');
  assert.equal(b.words, 'On a break until Sun 3 Jan');
  assert.equal(b.until, '2027-01-03');
});

test('a break set for later leaves them as they are, and says when it starts', () => {
  const l = lifeOf({ kind: 'live', brk: { from: '2026-12-24', to: '2026-12-31' } }, T);
  assert.equal(l.k, 'active');
  assert.equal(l.words, 'Active, a break from Thu 24 Dec');
  assert.equal(lifeOf({ kind: 'live', brk: { from: '2026-12-01', to: '2026-12-10' } }, T).words, 'Active');
  assert.equal(breakNow({ from: '2026-12-18', to: '2026-12-18' }, T), 'on');
  assert.equal(breakNow({ from: '2026-12-20', to: '2026-12-10' }, T), '');
  assert.equal(breakNow(null, T), '');
});

test('the counts for the tabs, Everyone leaving out the archived and invitations', () => {
  const n = lifeCounts([
    lifeOf({ kind: 'live', since: T }, T),
    lifeOf({ kind: 'live' }, T),
    lifeOf({ kind: 'live', archived: true }, T),
    lifeOf({ kind: 'invite', sent: T }, T),
    lifeOf({ kind: 'live', stopped: true }, T),
    null,
  ]);
  assert.deepEqual(n, { all: 3, joining: 1, active: 1, break: 0, stopped: 1, invited: 1, archived: 1 });
});

test('every state has a name and a line', () => {
  for (const k of LIFE_KEYS) {
    assert.ok(LIFE_NAME[k], k);
    assert.ok(LIFE_ABOUT[k], k);
  }
  assert.equal(lifeDay('2027-01-03'), 'Sun 3 Jan');
});

test('a break: the dates that can be set, the weeks it excuses, and the To do as it ends', async () => {
  const { breakCheck, breakWeeks, breakEnding, CO_BREAK_WHY } = await import('../src/app/clientlife.js');
  assert.equal(breakCheck({ from: T, to: '2026-12-24' }, T), '');
  assert.match(breakCheck({ from: '2026-12-24', to: T }, T), /before/);
  assert.match(breakCheck({ from: '2026-12-01', to: '2026-12-10' }, T), /over/);
  assert.match(breakCheck({ from: T, to: '2027-03-20' }, T), /13 weeks/);
  assert.equal(breakCheck({ from: T, to: '2027-03-18' }, T), '');
  assert.match(breakCheck({ from: T, to: '2027-03-19' }, T), /13 weeks/);
  assert.match(breakCheck({ from: '2027-03-20', to: '2027-03-25' }, T), /ahead/);
  assert.match(breakCheck({ from: '', to: T }, T), /Choose/);
  // a Friday and a Sunday check-in fall in the weeks of their Mondays
  assert.deepEqual(breakWeeks(['2026-12-18', '2026-12-27', '2027-01-01']), ['2026-12-14', '2026-12-21', '2026-12-28']);
  assert.deepEqual(breakWeeks([]), []);
  const b = { from: '2026-12-10', to: '2026-12-20' };
  assert.equal(breakEnding(b, '2026-12-17'), '');
  assert.equal(breakEnding(b, T), 'soon');
  assert.equal(breakEnding(b, '2026-12-20'), 'soon');
  assert.equal(breakEnding(b, '2026-12-21'), 'back');
  assert.equal(breakEnding(b, '2026-12-24'), '');
  assert.ok(CO_BREAK_WHY.away && CO_BREAK_WHY.other);
});

test('who the conversation waits on, and the words for how long', async () => {
  const { replyState, waitedFor, READY_VIEWS, NO_REPLY_DAYS } = await import('../src/app/clientlife.js');
  const now = Date.parse('2026-12-18T12:00:00Z'),
    h = 36e5;
  assert.deepEqual(replyState([], now), { k: 'silent', at: 0 });
  assert.equal(
    replyState(
      [
        { f: 'c', ts: now - 5 * h },
        { f: 'u', ts: now - 2 * h },
      ],
      now,
    ).k,
    'you',
  );
  assert.equal(
    replyState(
      [
        { f: 'u', ts: now - 50 * h },
        { f: 'c', ts: now - 3 * h },
      ],
      now,
    ).k,
    '',
  );
  assert.equal(replyState([{ f: 'c', ts: now - NO_REPLY_DAYS * 24 * h }], now).k, 'them');
  assert.equal(replyState([{ f: 'u', ts: now - 31 * 24 * h }], now).k, 'silent');
  // someone who started today is not silent for want of a message; one who started 40 days ago is
  assert.equal(replyState([], now, now - 2 * h).k, '');
  assert.equal(replyState([], now, now - 40 * 24 * h).k, 'silent');
  assert.equal(replyState([{ f: 'u', ts: now - 31 * 24 * h }], now, now - 3 * 24 * h).k, 'you');
  // anything else in a thread (a note of the app's own) is not a message either way
  assert.equal(
    replyState(
      [
        { f: 'u', ts: now - h },
        { f: 'x', ts: now },
      ],
      now,
    ).k,
    'you',
  );
  assert.equal(waitedFor(now - 20 * 60e3, now), 'under an hour');
  assert.equal(waitedFor(now - 3 * h, now), '3 hours');
  assert.equal(waitedFor(now - 49 * h, now), '2 days');
  assert.equal(READY_VIEWS.length, 4);
});
