// The rules for what the app does with a person's Strava activities.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STRAVA_KEEP_MS, stravaResult, stravaCopy, stravaFresh, stravaForDay, stravaLink } from '../src/app/strava.js';

const NOW = Date.parse('2026-12-01T10:00:00Z');
const fetched = [
  { id: '11', date: '2026-12-01', name: 'Run', title: 'Morning Run', minutes: 31, km: 5.21, kj: 0 },
  { id: '12', date: '2026-12-01', name: 'Cycle', title: 'Club spin', minutes: 60, km: 30.3, kj: 612 },
  { id: '13', date: '2026-11-30', name: 'Weights', title: '', minutes: 45, km: 0, kj: 0 },
];

test('the redirect back from Strava is read from the web address or the phone app link, and nothing else', () => {
  assert.equal(stravaResult('https://ember.example/#strava=ok'), 'ok');
  assert.equal(stravaResult('#strava=declined'), 'declined');
  assert.equal(stravaResult('ie.ember.app://strava?result=failed'), 'failed');
  assert.equal(stravaResult('ie.ember.app://whoop?result=ok'), null, "WHOOP's link is not Strava's");
  assert.equal(stravaResult('ie.ember.app://signin?result=ok'), null);
  assert.equal(stravaResult('#strava=anything'), null);
  assert.equal(stravaResult(''), null);
});

test('the copy kept holds only what is drawn, stamped with when it was fetched', () => {
  const copy = stravaCopy([...fetched, { id: 'x1', date: '2026-12-01', name: 'Run', minutes: 5 }, null], NOW);
  assert.equal(copy.at, NOW);
  assert.deepEqual(copy.list, [
    { id: '11', d: '2026-12-01', n: 'Run', t: 'Morning Run', min: 31, km: 5.2 },
    { id: '12', d: '2026-12-01', n: 'Cycle', t: 'Club spin', min: 60, km: 30.3 },
    { id: '13', d: '2026-11-30', n: 'Weights', t: '', min: 45, km: 0 },
  ]);
});

test('a copy is used for seven days from the fetch and not a moment longer', () => {
  const copy = stravaCopy(fetched, NOW);
  assert.equal(STRAVA_KEEP_MS, 7 * 24 * 3600 * 1000);
  assert.equal(stravaFresh(copy, NOW + 6 * 86400e3 + 23 * 3600e3), copy);
  assert.equal(stravaFresh(copy, NOW + 7 * 86400e3), null);
  assert.equal(stravaFresh(copy, NOW + 30 * 86400e3), null);
  // a clock set back does not make an old copy new, and rubbish is not a copy
  assert.equal(stravaFresh({ ...copy, at: NOW + 2 * 86400e3 }, NOW), null);
  assert.equal(stravaFresh(null, NOW), null);
  assert.equal(stravaFresh({ at: NOW }, NOW), null);
  assert.equal(stravaFresh({ list: [] }, NOW), null);
});

test('a day shows its own activities, less any session the diary already holds', () => {
  const copy = stravaCopy(fetched, NOW);
  assert.deepEqual(
    stravaForDay(copy, '2026-12-01').map(w => w.id),
    ['11', '12'],
  );
  assert.deepEqual(
    stravaForDay(copy, '2026-11-30').map(w => w.id),
    ['13'],
  );
  assert.deepEqual(stravaForDay(copy, '2026-11-29'), []);
  assert.deepEqual(stravaForDay(null, '2026-12-01'), []);
  // the same run came in from Apple Health under another name: it is not listed twice
  assert.deepEqual(
    stravaForDay(copy, '2026-12-01', [{ n: 'Outdoor run', min: 32 }]).map(w => w.id),
    ['12'],
  );
  // logged by hand with the same name and time
  assert.deepEqual(
    stravaForDay(copy, '2026-12-01', [{ n: 'Cycle', min: 61 }]).map(w => w.id),
    ['11'],
  );
  // a different session that day hides nothing
  assert.equal(stravaForDay(copy, '2026-12-01', [{ n: 'Yoga', min: 20 }]).length, 2);
});

test('an activity links to its own page on Strava', () => {
  assert.equal(stravaLink('154504250376823'), 'https://www.strava.com/activities/154504250376823');
  assert.equal(stravaLink('1/../../x'), 'https://www.strava.com/activities/1%2F..%2F..%2Fx');
});
