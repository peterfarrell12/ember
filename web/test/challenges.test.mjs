// Ember challenges: the rules in challenges.js, and that the first challenge the migration creates matches the
// January template in groups.js stop for stop.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  openName,
  cleanOpen,
  stretches,
  stretchOf,
  togetherWords,
  coachCopy,
  cleanCoachCopy,
  adminDraft,
  suggestFinish,
  OPEN_MIN,
  reachedBy,
  bestsOf,
  cleanWall,
} from '../src/app/challenges.js';
import { januaryTemplate, cleanChallenge, landmarks, dayKm, ROUTES } from '../src/app/groups.js';

const row = (more = {}) => ({
  id: '0b6f1c7e-1111-4222-8333-444455556666',
  name: 'The Wild Atlantic Way in January',
  about: 'Up the west coast.',
  route: 'waw',
  start: '2027-01-04',
  days: 28,
  counts: 15,
  finish: 1800,
  state: 'open',
  n: 12,
  me: null,
  ...more,
});

test('a name others may see is short and is not a way to reach someone', () => {
  assert.equal(openName('  Mossy   the  Walker '), 'Mossy the Walker');
  assert.equal(openName(''), '');
  for (const bad of ['me@mail.ie', 'www.site.ie', 'https:x', 'ring 0871234567', '<b>x</b>', 'a/b', 'x'.repeat(25)])
    assert.equal(openName(bad), null, bad);
  assert.equal(openName('Runner 2027'), 'Runner 2027');
});

test('a challenge from the database is checked before any screen reads it', () => {
  const c = cleanOpen(row({ me: { name: 'Mossy', seen: true, coach: false, km: 310.4, fin: null } }));
  assert.equal(c.mode, 'own');
  assert.equal(c.me.km, 310);
  assert.equal(c.me.fin, '');
  assert.equal(cleanOpen(row({ route: 'moon' })), null);
  assert.equal(cleanOpen(row({ id: 'x' })), null);
  assert.equal(cleanOpen(row({ start: 'soon' })), null);
  // a name the database should never have sent is not shown
  assert.equal(cleanOpen(row({ me: { name: 'a@b.ie', seen: true } })).me.name, '');
});

test('travellers are counted by stretch, and those at the last stop are finishers, not on a stretch', () => {
  const c = cleanOpen(row()),
    stops = landmarks(c).length,
    legs = Array.from({ length: stops }, (_, i) => (i === 1 ? 7 : i === stops - 1 ? 2 : 0)),
    s = stretches(c, legs);
  assert.equal(s.rows.length, stops - 1);
  assert.equal(s.rows[1].n, 7);
  assert.equal(s.rows[1].from, 'Mizen Head');
  assert.equal(s.rows[1].to, 'Kenmare');
  assert.equal(s.done, 2);
  assert.equal(stretches(c, undefined), null, 'no counts under three travellers');
  assert.equal(OPEN_MIN, 3);
  assert.equal(stretchOf(c, 0), 0);
  assert.equal(stretchOf(c, 223), 0);
  assert.equal(stretchOf(c, 224), 1);
  assert.equal(stretchOf(c, 1800), -1);
});

test('what everyone travelled is said only by counting', () => {
  assert.equal(togetherWords(900, 1800), '');
  assert.equal(togetherWords(1800, 1800), 'That is the whole route once over.');
  assert.equal(togetherWords(4500, 1800), 'That is the whole route 2.5 times over.');
  assert.equal(togetherWords(5400, 1800), 'That is the whole route 3 times over.');
});

test('a coach is told only about challenges the client switched on, and never the name they travel under', () => {
  const on = cleanOpen(row({ me: { name: 'Mossy', seen: true, coach: true, km: 520 } })),
    off = cleanOpen(row({ id: '0b6f1c7e-1111-4222-8333-444455557777', me: { name: 'Mossy', coach: false, km: 90 } })),
    notIn = cleanOpen(row({ id: '0b6f1c7e-1111-4222-8333-444455558888' })),
    copy = coachCopy([on, off, notIn]);
  assert.equal(copy.length, 1);
  assert.deepEqual(Object.keys(copy[0]).sort(), ['d', 'id', 'km', 'n', 'of', 'r', 's', 'sn', 'st'].sort());
  assert.equal(JSON.stringify(copy).includes('Mossy'), false);
  assert.equal(copy[0].st, 4, 'the start, Mizen Head, Kenmare and Slea Head at 520 km');
  assert.equal(copy[0].sn, ROUTES.waw.marks.length);
  // and what a coach's app reads back is checked field by field
  const back = cleanCoachCopy([
    ...copy,
    { n: '', of: 5 },
    null,
    { n: 'x', of: 100, s: 'bad' },
    { n: '<b>', of: 100, s: '2027-01-04', km: -4, st: 99 },
  ]);
  assert.equal(back.length, 2);
  assert.equal(back[1].km, 0);
  assert.equal(back[1].st, 24);
  assert.deepEqual(cleanCoachCopy('nonsense'), []);
});

test('what an admin saves carries the kilometre of every stop, first 0 and last the finish', () => {
  const d = adminDraft({
    name: ' Kerry in spring ',
    route: 'kerry',
    start: '2027-03-01',
    days: 14,
    counts: 15,
    finish: 900,
    state: 'open',
  });
  assert.equal(d.name, 'Kerry in spring');
  assert.equal(d.stops[0], 0);
  assert.equal(d.stops[d.stops.length - 1], 900);
  assert.equal(d.stops.length, ROUTES.kerry.marks.length);
  assert.ok(d.stops.every((s, i) => !i || s >= d.stops[i - 1]));
  assert.equal(adminDraft({ name: '', route: 'kerry', start: '2027-03-01' }), null);
  assert.equal(adminDraft({ name: 'x', route: 'moon', start: '2027-03-01' }), null);
  assert.equal(adminDraft({ name: 'x', route: 'kerry', start: '' }), null);
  assert.equal(adminDraft({ name: 'x', route: 'kerry', start: '2027-03-01' }).state, 'draft');
  // a finish nobody could reach is brought down to what the days allow
  assert.equal(
    adminDraft({ name: 'x', route: 'kerry', start: '2027-03-01', days: 7, counts: 1, finish: 5000 }).finish,
    7 * dayKm(1, 1),
  );
  assert.equal(suggestFinish(28, 15), 1820);
});

test('the challenge the migration creates is the January template, stop for stop', () => {
  const sql = fs.readFileSync(
      new URL('../../supabase/migrations/20261228100000_ember_challenges.sql', import.meta.url),
      'utf8',
    ),
    t = cleanChallenge(januaryTemplate()),
    stops = landmarks(t).map(m => m.km);
  assert.match(sql, new RegExp(`'waw', '${t.start}', ${t.days}, ${t.counts}, ${t.finish},`));
  assert.ok(sql.includes('array[' + stops.join(', ') + ']'), 'stops in the migration: ' + stops.join(', '));
  // nothing in it changes what is already there
  assert.equal(
    /\b(drop|alter)\s+(table|function|policy)\s+(?!public\.ember_)/i.test(
      sql.replace(/alter table public\.ember_\w+ enable row level security;/g, ''),
    ),
    false,
  );
});

test('milestones count how many have been through each stop, from the same counts as the stretches', () => {
  const ch = cleanOpen(row()),
    legs = [5, 4, 0, 3, 0, 0, 0, 0, 0, 0, 0, 2],
    by = reachedBy(ch, legs);
  assert.equal(by.length, ROUTES.waw.marks.length);
  assert.equal(by[0].n, 14, 'everyone has been at the start');
  assert.equal(by[1].n, 9);
  assert.equal(by[3].n, 5);
  assert.equal(by[11].n, 2, 'the last stop: those who finished');
  assert.ok(
    by.every((m, i) => !i || m.n <= by[i - 1].n),
    'never more further on',
  );
  assert.equal(reachedBy(ch, null), null, 'nothing with fewer than three travellers');
});

test("a traveller's bests are counted from their own days alone", () => {
  const days = [
    { d: '2027-01-04', km: 10, kept: 1 },
    { d: '2027-01-05', km: 100, kept: 31 },
    { d: '2027-01-06', km: 25, kept: 3 },
    { d: '2027-01-08', km: 50, kept: 9 },
    { d: '2027-01-09', km: 0, kept: 0 },
  ];
  assert.deepEqual(bestsOf(days, 15), { run: 3, full: 1, best: 100, bestOn: '2027-01-05', out: 4 });
  assert.deepEqual(bestsOf([], 15), { run: 0, full: 0, best: 0, bestOn: '', out: 0 });
  // across a month's end
  assert.equal(
    bestsOf(
      [
        { d: '2027-01-31', km: 10, kept: 1 },
        { d: '2027-02-01', km: 10, kept: 1 },
      ],
      15,
    ).run,
    2,
  );
});

test('the finishers wall keeps only names that may be shown, in the order given', () => {
  assert.deepEqual(cleanWall([{ name: 'Early Bird' }, { name: 'me@mail.ie' }, { name: ' Deirdre ', me: true }, null]), [
    { name: 'Early Bird', me: false },
    { name: 'Deirdre', me: true },
  ]);
  assert.deepEqual(cleanWall(undefined), []);
});

test('the second migration adds the 2027 calendar as drafts, each stop for stop, and changes nothing joined', () => {
  const sql = fs.readFileSync(
    new URL('../../supabase/migrations/20261230100000_ember_challenge_extras.sql', import.meta.url),
    'utf8',
  );
  const rows = [...sql.matchAll(/'([a-z]+)', '(2027-\d\d-\d\d)', (\d+), 15, (\d+), array\[([\d,]+)\], 'draft'\)/g)];
  assert.equal(rows.length, 9);
  for (const [, route, start, days, finish, stops] of rows) {
    assert.ok(Object.prototype.hasOwnProperty.call(ROUTES, route), route);
    assert.equal(Number(finish), suggestFinish(Number(days), 15), route + ': the suggested finish');
    const d = adminDraft({ name: 'x', route, start, days: Number(days), counts: 15, finish: Number(finish) });
    assert.deepEqual(stops.split(',').map(Number), d.stops, route + ': its stops');
  }
  assert.ok(ROUTES.camino && ROUTES.camino.marks.length === 12, 'the Camino is a route');
  // the switch for notifications is off until someone turns it on
  assert.match(sql, /add column notify boolean not null default false/);
  // a notification names the challenge and never a figure
  for (const m of sql.matchAll(/push_add\([^;]+;/g))
    assert.equal(/km|kept|total \|\||m\.km/.test(m[0].replace(/total >= c\.finish/, '')), false, m[0]);
});
