// Community, round 2 (src/app/groups.js): a live call and a poll checked before they are posted, where a call
// stands, a poll's shares, and a weekly post in words. The database holds the same rules in
// supabase/tests/community-rhythm.sql.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanCall, cleanPoll, cleanRef, callState, pollShares, rhythmWhen, cleanRhythm } from '../src/app/groups.js';
import { communityFacts } from '../src/app/cmyhome.js';
import { communitySetup } from '../src/app/areahelp.js';

test('a call needs a name, a time and 5 to 240 minutes; its link is https or nothing', () => {
  const at = '2027-03-14T19:00:00.000Z';
  assert.deepEqual(cleanCall({ t: ' Live  Q and A ', at, mins: '30', url: 'https://meet.example.com/x' }), {
    k: 'call',
    t: 'Live Q and A',
    at,
    mins: 30,
    url: 'https://meet.example.com/x',
  });
  assert.equal(cleanCall({ t: 'x', at, mins: 3 }), null);
  assert.equal(cleanCall({ t: '', at, mins: 30 }), null);
  assert.equal(cleanCall({ t: 'x', at: 'soon', mins: 30 }), null);
  assert.equal(cleanCall({ t: 'x', at, mins: 30, url: 'http://insecure.example.com' }).url, undefined);
  assert.equal(cleanCall({ t: 'x', at, mins: 30, place: 'The park' }).place, 'The park');
  assert.equal(cleanRef({ k: 'call', t: 'x', at, mins: 30 }).k, 'call');
});

test('a poll has two to six different options', () => {
  assert.deepEqual(cleanPoll({ o: ['Saturday', ' Sunday ', ''] }), { k: 'poll', o: ['Saturday', 'Sunday'] });
  assert.equal(cleanPoll({ o: ['Only one'] }), null);
  assert.equal(cleanPoll({ o: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }), null);
  assert.equal(cleanPoll({ o: ['Yes', 'yes'] }), null);
  assert.equal(cleanRef({ k: 'poll', o: ['a', 'b'] }).k, 'poll');
  assert.equal(cleanRef({ k: 'link', url: 'https://x.example.com' }).k, 'link');
});

test('where a call stands: ahead, soon (15 minutes), on now, over', () => {
  const c = { at: '2027-03-14T19:00:00Z', mins: 30 },
    t = s => Date.parse('2027-03-14T' + s + 'Z');
  assert.equal(callState(c, t('18:00:00')), 'ahead');
  assert.equal(callState(c, t('18:50:00')), 'soon');
  assert.equal(callState(c, t('19:10:00')), 'live');
  assert.equal(callState(c, t('19:30:00')), 'over');
});

test('a poll’s shares are whole and add to 100', () => {
  assert.deepEqual(pollShares([0, 0, 0]), [0, 0, 0]);
  assert.deepEqual(pollShares([1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(pollShares([3, 2, 1]), [50, 33, 17]);
  assert.deepEqual(pollShares([2, 0]), [100, 0]);
  for (const n of [
    [7, 3, 1],
    [1, 2, 3, 4, 5, 6],
  ])
    assert.equal(
      pollShares(n).reduce((a, b) => a + b, 0),
      100,
    );
});

test('a weekly post in words, and checked before it is saved', () => {
  assert.equal(rhythmWhen({ wd: 1, tm: '09:00' }), 'Mondays at 09:00');
  assert.equal(rhythmWhen({ wd: 0, tm: '18:30:00' }), 'Sundays at 18:30');
  assert.deepEqual(cleanRhythm({ wd: 5, tm: '07:15', body: ' Photo Friday ' }), {
    wd: 5,
    tm: '07:15',
    body: 'Photo Friday',
    pin: false,
    on: true,
  });
  assert.equal(cleanRhythm({ wd: 7, tm: '07:15', body: 'x' }), null);
  assert.equal(cleanRhythm({ wd: 1, tm: '25:00', body: 'x' }), null);
  assert.equal(cleanRhythm({ wd: 1, tm: '09:00', body: '  ' }), null);
});

test('Set up ticks "A weekly post" from one that is on', () => {
  const row = f => communitySetup(communityFacts(f)).find(r => r.k === 'rhythm');
  assert.equal(row({ rhythms: [] }).done, false);
  assert.equal(row({ rhythms: [{ on: false }] }).done, false);
  assert.equal(row({ rhythms: [{ on: true }] }).done, true);
  assert.equal(row({ rhythms: [{ on: true }] }).part, 'yours');
});

test('Hub’s card: a call soon first, then a poll not answered, then calls ahead; three at most', async () => {
  const { hubAsks } = await import('../src/app/groups.js');
  const now = Date.parse('2027-03-14T18:50:00Z'),
    call = (post, at, mine = null) => ({
      group: 'g1',
      gname: 'January group',
      post,
      k: 'call',
      t: 'Q and A',
      at,
      mins: 30,
      mine,
    }),
    poll = (post, mine = null) => ({ group: 'g1', gname: 'January group', post, k: 'poll', t: 'Which day?', mine });
  const rows = hubAsks(
    [
      call(1, '2027-03-16T19:00:00Z', 0),
      poll(2),
      call(3, '2027-03-14T19:00:00Z'),
      poll(4, 1),
      call(5, '2027-03-13T19:00:00Z'),
      call(6, '2027-03-17T19:00:00Z'),
    ],
    now,
  );
  assert.deepEqual(
    rows.map(r => [r.post, r.k, r.st || '']),
    [
      [3, 'call', 'soon'],
      [2, 'poll', ''],
      [1, 'call', 'ahead'],
    ],
  );
  assert.equal(rows[2].mine, 0);
  assert.deepEqual(hubAsks([], now), []);
  assert.deepEqual(hubAsks([poll(4, 1)], now), [], 'an answered poll is not asked again');
});
