// The rules of a journey challenge, which the app and the database must agree on.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  HABITS,
  dayKm,
  dayMax,
  dayKept,
  bestWay,
  cleanChallenge,
  challengeEnd,
  challengeState,
  landmarks,
  nextMark,
  lastMark,
  journeyOf,
  januaryTemplate,
  cleanRef,
  finishFor,
} from '../src/app/groups.js';

test('a full day is 100 km; each habit and the balloon add what the plan says', () => {
  assert.equal(dayMax(15), 100);
  assert.equal(dayKm(1, 15), 10);
  assert.equal(dayKm(2, 15), 15);
  assert.equal(dayKm(4, 15), 15);
  assert.equal(dayKm(8, 15), 25);
  assert.equal(dayKm(15, 15), 100);
  assert.equal(dayKm(0, 15), 0);
  // a habit the challenge does not count goes nowhere, and keeping every counted one earns the balloon
  assert.equal(dayKm(9, 1), 45);
  assert.equal(dayKm(8, 1), 0);
  assert.equal(dayKept(9, 1), 17);
  assert.equal(dayKept(9, 15), 9);
  assert.equal(dayKept(15, 15), 31);
});

test('the kilometres match the database`s own sum', () => {
  const sql = fs.readFileSync(
    new URL('../../supabase/migrations/20261208100000_coach_groups.sql', import.meta.url),
    'utf8',
  );
  for (const h of HABITS) assert.match(sql, new RegExp(`& ${h.bit} > 0 then ${h.km} else 0`), h.label);
  assert.match(sql, /then 35 else 0/);
});

test('the week is travelled as the best way earned in it', () => {
  assert.equal(bestWay([]), null);
  assert.equal(bestWay([0, 0]), null);
  assert.equal(bestWay([1, 1, 3]).key, 'bike');
  assert.equal(bestWay([1, 8]).key, 'train');
  assert.equal(bestWay([31]).key, 'balloon');
});

test('a challenge is checked: dates, length, what counts and a finish that can be reached', () => {
  assert.equal(cleanChallenge(null), null);
  assert.equal(cleanChallenge({ start: 'soon' }), null);
  const c = cleanChallenge({ start: '2027-01-04', days: 1000, counts: 0, finish: 999999, route: 'moon' });
  assert.equal(c.days, 90);
  assert.equal(c.counts, 15);
  assert.equal(c.route, 'waw');
  assert.equal(c.finish, 9000, 'never past what every day kept would reach');
  assert.equal(c.mode, 'own');
  const jan = cleanChallenge(januaryTemplate());
  assert.equal(jan.finish, 1800);
  assert.equal(challengeEnd(jan), '2027-01-31');
  assert.equal(challengeState(jan, '2027-01-03'), 'soon');
  assert.equal(challengeState(jan, '2027-01-31'), 'on');
  assert.equal(challengeState(jan, '2027-02-01'), 'over');
});

test('landmarks sit at a quarter, a half and three quarters, and the last is the finish', () => {
  const jan = cleanChallenge(januaryTemplate());
  assert.deepEqual(
    landmarks(jan).map(m => m.km),
    [0, 450, 900, 1350, 1800],
  );
  assert.equal(nextMark(jan, 460).name, 'Cliffs of Moher');
  assert.equal(lastMark(jan, 460).name, 'Slea Head');
  assert.equal(nextMark(jan, 1800), null);
  assert.equal(finishFor({ ...jan, mode: 'together' }, 10), 18000);
  assert.equal(finishFor(jan, 10), 1800);
});

test('seven days in a row bank a rest day, two at most, and a missed day spends one', () => {
  const run = (from, n, kept = 1) =>
    Array.from({ length: n }, (_, i) => {
      const d = new Date(from + 'T12:00:00Z');
      d.setUTCDate(d.getUTCDate() + i);
      return { d: d.toISOString().slice(0, 10), kept };
    });
  let j = journeyOf(run('2027-01-04', 7), 15, '2027-01-10');
  assert.deepEqual(j, { km: 70, streak: 7, rest: 1 });
  // a missed day on the 11th spends the rest day and the streak carries on
  j = journeyOf([...run('2027-01-04', 7), ...run('2027-01-12', 2)], 15, '2027-01-13');
  assert.equal(j.streak, 9);
  assert.equal(j.rest, 0);
  // two missed days with one banked: the streak starts again
  j = journeyOf([...run('2027-01-04', 7), ...run('2027-01-13', 1)], 15, '2027-01-13');
  assert.equal(j.streak, 1);
  // today not yet kept leaves the streak as it was
  j = journeyOf(run('2027-01-04', 3), 15, '2027-01-07');
  assert.equal(j.streak, 3);
  j = journeyOf(run('2027-01-01', 21), 15, '2027-01-21');
  assert.equal(j.rest, 2, 'two at most');
});

test('a post carries an https link only, and video sites are named as video', () => {
  assert.equal(cleanRef({ url: 'javascript:alert(1)' }), null);
  assert.equal(cleanRef({ url: 'http://example.com' }), null);
  assert.deepEqual(cleanRef({ url: 'https://youtu.be/abc', n: ' Week one ' }), {
    k: 'video',
    url: 'https://youtu.be/abc',
    n: 'Week one',
  });
  assert.equal(cleanRef({ url: 'https://example.com/read' }).k, 'link');
});
