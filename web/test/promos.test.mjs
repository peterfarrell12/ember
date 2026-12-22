// The rules of the simpler Marketing's Promote (src/app/promos.js): what goes out, when, and who came from it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/app/promos.js';
import { contentClean } from '../src/app/content.js';
import * as C from '../src/app/content.js';
import { pageHidden } from '../src/app/webpage.js';

const today = '2027-01-11'; // a Monday
const at = Date.parse('2027-01-11T09:00:00');
const piece = (id, more = {}) =>
  contentClean([{ id, title: 'T ' + id, cap: 'Words', pf: 'ig', st: 'draft', d: '2027-01-13', at: 1, ...more }])[0];
const none = { live: [], rows: {}, camps: [] };
const live = { live: ['ig'], rows: {}, camps: [] };

test('a promotion is cleaned, and one with no name or id is dropped', () => {
  const l = P.promosClean([
    { id: 'a', n: ' January places ', k: 'places', goal: 3.4, link: 'january', on: today, till: '2027-01-25', at: 1 },
    { id: '', n: 'x' },
    { id: 'b', n: '' },
    null,
  ]);
  assert.equal(l.length, 1);
  assert.equal(l[0].n, 'January places');
  assert.equal(l[0].goal, 3);
  assert.deepEqual(P.promosClean(l), l, 'cleaning twice changes nothing');
});

test('what a post is now follows the clock, the server and the coach', t => {
  t.mock.timers.enable({ apis: ['Date'], now: at });
  assert.equal(P.pieceState(piece('a'), live), 'draft');
  assert.equal(P.pieceState(piece('a', { st: 'posted' }), live), 'done');
  const on = { ...live, rows: { a: { id: 'a', state: 'queued' } } };
  assert.equal(P.pieceState(piece('a', { sch: 1 }), on), 'sched');
  assert.equal(
    P.pieceState(piece('a', { sch: 1 }), { ...on, rows: { a: { id: 'a', state: 'failed', why: 'limit' } } }),
    'fail',
  );
  assert.equal(P.pieceState(piece('a', { sch: 1 }), { ...on, rows: { a: { id: 'a', state: 'posted' } } }), 'done');
  // by hand: reminded while it is ahead, and never said to go out by itself
  assert.equal(P.pieceState(piece('a', { sch: 1 }), none), 'remind');
  assert.equal(P.pieceState(piece('s', { k: 'story', sch: 1 }), on), 'remind');
});

test('what goes out next is in order, within nine days, and leaves out what has gone', t => {
  t.mock.timers.enable({ apis: ['Date'], now: at });
  const list = [
    piece('late', { d: '2027-02-20' }),
    piece('b', { d: '2027-01-14' }),
    piece('a', { d: '2027-01-12' }),
    piece('done', { d: '2027-01-12', st: 'posted' }),
    piece('none', { d: '' }),
  ];
  assert.deepEqual(
    P.goingOut(list, today, none).map(p => p.id),
    ['a', 'b'],
  );
  assert.ok(P.looseOf(list, today, none).some(p => p.id === 'none'));
});

test('the figures are the link’s own, and places filled never pass the goal unsaid', () => {
  const p = P.promoOf({ id: 'a', n: 'January places', k: 'places', goal: 3, link: 'january', on: today, at: 1 });
  const res = {
    rows: [
      { code: 'january', leads: 9, booked: 5, won: 3 },
      { code: 'bio', leads: 40, won: 9 },
    ],
  };
  assert.deepEqual(P.promoFigs(p, res), { leads: 9, calls: 5, won: 3 });
  assert.equal(P.promoState(p, P.promoFigs(p, res), today).k, 'full');
  assert.equal(P.promoFigs(p, null).leads, 0);
  const t = P.topFigs([p], res, 2);
  assert.equal(t.leads, 9);
  assert.equal(t.goal, 3);
});

test('a link’s code is its own and never one already used', () => {
  assert.equal(P.promoCode('January places', []), 'january-places');
  const two = P.promoCode('January places', ['january-places']);
  assert.notEqual(two, 'january-places');
  assert.match(two, /^[a-z0-9][a-z0-9-]*$/);
});

test('a plan lands on days ahead and drops a promise', () => {
  const plan = P.promoPlanCheck({
    posts: [
      { kind: 'post', title: 'Three places', words: 'Three places for January.' },
      { kind: 'post', title: 'Drop 10 kg', words: 'You will lose 10 kg in 4 weeks.' },
      { kind: 'story', title: 'Questions', words: 'Ask me anything.' },
    ],
    email: { subject: 'January', preview: 'Three places', words: 'Hi {first_name}, three places are open.' },
  });
  assert.ok(plan.posts.every(p => !/10 kg/.test(p.words)));
  let n = 0;
  const p = P.promoOf({ id: 'a', n: 'January places', k: 'places', link: 'january', on: today, at: 1 }),
    made = P.planPieces(plan, p, today, () => 'x' + ++n);
  assert.ok(made.length >= 2);
  assert.ok(made.every(x => x.d > today && x.pm === 'a' && x.st === 'draft'));
});

test('the sample is whole, and is only ever an example', t => {
  t.mock.timers.enable({ apis: ['Date'], now: at });
  const s = P.samplePromos(today);
  assert.equal(s.promos.length, 2);
  assert.equal(s.list.length, 6);
  assert.ok(P.promoFigs(s.promos[0], s.res).leads > 0);
  assert.ok(P.goingOut(s.list, today, live).length >= 3);
});

test('a hidden block of the page is left out as the database leaves it out', () => {
  assert.deepEqual(pageHidden(['about', 'plans', 'booking', 'nonsense']), {
    about: '',
    plans: [],
    booking: false,
    times: null,
    book: '',
  });
});

test('a client’s own words stay marked, so they are never given to Ember AI', () => {
  const p = C.contentFromWin({ state: 'yes', words: 'I feel strong again' });
  assert.equal(p.win, 1);
  assert.equal(C.contentClean([p])[0].win, 1);
  assert.equal(piece('a').win, undefined);
});

test('a post the server holds is on its clock, even where the plan does not know it', t => {
  t.mock.timers.enable({ apis: ['Date'], now: at });
  const x = { ...live, rows: { a: { id: 'a', state: 'queued' } } };
  assert.equal(P.onClock(piece('a'), x.rows.a), true);
  assert.equal(P.onClock(piece('a'), { state: 'sent' }), false);
  assert.equal(P.pieceState(piece('a'), x), P.pieceState(piece('a', { sch: 1 }), x));
});

test('an email moved, or deleted, among all the emails is the same on the plan', () => {
  const list = [piece('e', { pf: 'email', k: 'email', mail: 'c1', tm: '09:00' }), piece('b')],
    row = (state, on) => [{ id: 'c1', state, send_at: new Date(on).toISOString() }];
  const moved = P.mailSync(list, row('scheduled', '2027-01-15T18:30:00'), at);
  assert.equal(moved[0].d, '2027-01-15');
  assert.equal(moved[0].tm, '18:30');
  assert.equal(moved.length, 2);
  assert.equal(
    P.mailSync(moved, row('scheduled', '2027-01-15T18:30:00'), at),
    null,
    'nothing to change, nothing saved',
  );
  assert.equal(
    P.mailSync(list, row('draft', '2027-01-15T18:30:00'), at),
    null,
    'a draft keeps the day it is planned for',
  );
  assert.deepEqual(
    P.mailSync(list, [], at).map(p => p.id),
    ['b'],
  );
  assert.equal(P.mailSync([{ ...list[0], at }], [], at), null, 'one made while the list was read is kept');
});

test('an email scheduled outside a promotion is on the list of what goes out, once', () => {
  const camps = [
    { id: 'c1', state: 'scheduled', send_at: '2027-01-15T18:30:00', subject: 'News' },
    { id: 'c2', state: 'draft', send_at: null, subject: 'Not yet' },
  ];
  assert.deepEqual(
    P.plannedMails([], camps).map(p => [p.mail, p.title, p.d]),
    [['c1', 'News', '2027-01-15']],
  );
  assert.equal(P.plannedMails([piece('e', { pf: 'email', k: 'email', mail: 'c1' })], camps).length, 0);
});

test('a post waiting to go gets its link once the page is live, and one changed elsewhere is left alone', () => {
  const p = piece('a', { d: '2027-01-20', tm: '09:00' }),
    own = P.postRow(p, { url: '', live: ['ig'] }).words,
    row = words => [{ id: 'a', state: 'queued', words }],
    url = () => 'https://embertrain.com/ann?s=x';
  assert.deepEqual(
    P.relinkOf([p], row(own), ['ig'], url, at).map(x => x.id),
    ['a'],
  );
  assert.equal(P.relinkOf([p], row(P.postRow(p, { url: url(), live: ['ig'] }).words), ['ig'], url, at).length, 0);
  assert.equal(P.relinkOf([p], row('Something else'), ['ig'], url, at).length, 0);
  assert.equal(
    P.relinkOf([p], row(own), ['ig'], url, Date.parse('2027-01-20T08:59:30')).length,
    0,
    'not at the last minute',
  );
});

test('what has gone out can be looked back at for two months', t => {
  t.mock.timers.enable({ apis: ['Date'], now: at });
  const l = P.goneOf(
    [
      piece('a', { st: 'posted', d: '2027-01-08' }),
      piece('b', { st: 'posted', d: '2027-01-09' }),
      piece('c', { st: 'posted', d: '2026-10-01' }),
      piece('d'),
    ],
    today,
    live,
  );
  assert.deepEqual(
    l.map(p => p.id),
    ['b', 'a'],
  );
});
