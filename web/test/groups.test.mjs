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
  ROUTES,
  routeOf,
  crowKm,
  stampsOf,
  teamTotal,
  ownJourney,
  cleanOwn,
  OWN_KEEP,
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
    new URL('../../supabase/migrations/20261209150000_coach_groups.sql', import.meta.url),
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

test('stops sit at their share of the route, the first at the start and the last at the finish', () => {
  const jan = cleanChallenge(januaryTemplate());
  const ks = landmarks(jan).map(m => m.km);
  assert.equal(ks[0], 0);
  assert.equal(ks[ks.length - 1], 1800);
  assert.ok(
    ks.every((k, i) => !i || k > ks[i - 1]),
    'in order along the way',
  );
  assert.equal(landmarks(jan)[0].name, 'Old Head of Kinsale');
  assert.equal(landmarks(jan).pop().name, 'Malin Head');
  assert.equal(nextMark(jan, 460).name, 'Slea Head');
  assert.equal(lastMark(jan, 460).name, 'Kenmare');
  assert.equal(nextMark(jan, 1800), null);
  assert.equal(finishFor({ ...jan, mode: 'together' }, 10), 18000);
  assert.equal(finishFor(jan, 10), 1800);
});

test('every route has a name, an area, at least six stops with unique names, and shares from 0 to 1', () => {
  for (const [k, r] of Object.entries(ROUTES)) {
    assert.ok(r.name, k);
    assert.ok(['ie', 'uk', 'eu'].includes(r.area), k);
    assert.ok(r.marks.length >= 6, k + ' has ' + r.marks.length + ' stops');
    assert.equal(new Set(r.marks).size, r.marks.length, k + ' repeats a stop');
    assert.equal(r.at.length, r.marks.length, k);
    assert.equal(r.at[0], 0, k);
    assert.equal(r.at[r.at.length - 1], 1, k);
    assert.ok(
      r.at.every((t, i) => !i || t > r.at[i - 1]),
      k + ': every stop further on than the one before',
    );
    if (r.ll)
      for (const [lat, lon] of r.ll)
        if (r.area === 'eu')
          // the Camino Francés: across the north of Spain, from just inside France
          assert.ok(lat > 42 && lat < 43.5 && lon > -9 && lon < -1, k + ' is on the Camino');
        else assert.ok(lat > 49.5 && lat < 59 && lon > -10.7 && lon < 2, k + ' is in Ireland or Britain');
  }
  for (const old of ['waw', 'shannon', 'coast', 'lejog', 'climb'])
    assert.ok(ROUTES[old], 'journeys already saved keep ' + old);
  assert.equal(routeOf('nowhere'), ROUTES.waw);
  assert.equal(cleanChallenge({ start: '2027-01-04', route: 'thames' }).route, 'thames');
  assert.equal(Math.round(crowKm([53.35, -6.26], [53.27, -9.05])), 186, 'Dublin to Galway as the crow flies');
});

test('stamps: reached by distance, dated by the day the distance got there, the start on the first day that counts', () => {
  const ch = cleanChallenge({ start: '2027-01-04', route: 'coast', days: 28, finish: 1000 });
  const stops = landmarks(ch);
  const days = [
    { d: '2027-01-06', km: 100 },
    { d: '2027-01-04', km: 0 },
    { d: '2027-01-05', km: 100 },
    { d: '2027-01-07', km: 100 },
  ];
  const st = stampsOf(ch, 1000, 300, days);
  assert.equal(st.length, stops.length);
  assert.equal(st[0].got, true);
  assert.equal(st[0].d, '2027-01-05', 'the start, on the first day anything counted');
  const second = st[1];
  assert.equal(second.got, 300 >= second.km);
  assert.equal(second.d, second.km <= 100 ? '2027-01-05' : second.km <= 200 ? '2027-01-06' : '2027-01-07');
  assert.equal(st[st.length - 1].got, false);
  assert.equal(stampsOf(ch, 1000, 0, days)[0].got, false, 'nothing travelled, no stamp');
  assert.deepEqual(
    [stampsOf(ch, 1000, 0, [], true)[0].got, stampsOf(ch, 1000, 0, [], true)[0].d],
    [true, '2027-01-04'],
    'once the journey has begun, the start is stamped on its first day',
  );
  const ahead = stampsOf(ch, 1000, 1000, days);
  assert.ok(
    ahead.every(s => s.got),
    'the database can run ahead of the days this phone knows',
  );
  assert.equal(ahead[ahead.length - 1].d, '', 'and then the day is not guessed');
});

test('the team total leaves out anyone travelling privately, and needs three people in it', () => {
  assert.equal(teamTotal(null), null);
  assert.equal(
    teamTotal({ map: [{ km: 100 }, { km: 50, me: true }], private: 0, total: 150 }),
    null,
    "two people: one total less one's own is the other person's distance",
  );
  const open = teamTotal({ map: [{ km: 100 }, { km: 20 }, { km: 50, me: true }], private: 0, total: 170 });
  assert.deepEqual(open, { km: 170, left: 0, n: 3 });
  const priv = teamTotal({ map: [{ km: 100 }, { km: 20 }, { km: 50 }], private: 1, total: 250 });
  assert.equal(priv.km, 170, 'the private distance is never in what members see');
  assert.equal(priv.left, 1);
});

test("a journey of one's own: cleaned, its own finish, and anything odd dropped", () => {
  const j = ownJourney('wall', 28, 15, '2027-01-04', 'oabc');
  assert.equal(j.id, 'oabc');
  assert.equal(j.mode, 'own');
  assert.equal(j.route, 'wall');
  assert.equal(j.finish % 10, 0);
  assert.equal(j.finish, Math.round((28 * dayMax(15) * 0.65) / 10) * 10);
  assert.equal(ownJourney('wall', 14, 1, '2027-01-04', 'o1').finish, Math.round((14 * dayMax(1) * 0.65) / 10) * 10);
  const kept = cleanOwn([
    j,
    { ...j }, // the same id twice
    { ...j, id: 'x1' }, // not one of one's own
    { id: 'o2', start: 'soon' },
    { ...j, id: 'o3', mode: 'together', stop: 1 },
    null,
  ]);
  assert.deepEqual(
    kept.map(x => x.id),
    ['oabc', 'o3'],
  );
  assert.equal(kept[1].mode, 'own', 'always travelled to its own finish');
  assert.equal(kept[1].stop, 1);
  assert.equal(cleanOwn('nonsense').length, 0);
  assert.equal(cleanOwn(Array.from({ length: 30 }, (_, i) => ({ ...j, id: 'o' + i }))).length, OWN_KEEP);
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
