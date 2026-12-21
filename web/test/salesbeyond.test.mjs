// Sales round 4, beyond the other tools: the rules in salesbeyond.js (how a lead reads, clients who stay,
// win-back, a setter's morning).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  replySpeed,
  speedWords,
  slLeadRead,
  andList,
  stayRows,
  stayLine,
  STAY_MIN,
  winBack,
  winWords,
  morningLines,
} from '../src/app/salesbeyond.js';

const at = h => new Date(Date.UTC(2026, 11, 1, 9) + h * 3600e3).toISOString();
const talk = (h, dir) => ({ kind: 'talk', at: at(h), body: { dir, t: 'x' } });

test('reply speed is the middle of the gaps from the team to their next answer', () => {
  assert.equal(replySpeed([]), null);
  assert.equal(replySpeed([talk(0, 'them')]), null, 'nothing to answer yet');
  // us at 0, them at 2 (120 min); us at 10, us at 11, them at 14 (240 min, from the first unanswered); us at 20, them 21
  const r = replySpeed([
    talk(0, 'us'),
    talk(2, 'them'),
    talk(10, 'us'),
    talk(11, 'us'),
    talk(14, 'them'),
    talk(20, 'us'),
    talk(21, 'them'),
  ]);
  assert.deepEqual(r, { med: 120, n: 3 });
  assert.equal(speedWords(30), 'within the hour');
  assert.equal(speedWords(60), 'in about 1 hour');
  assert.equal(speedWords(300), 'in about 5 hours');
  assert.equal(speedWords(3 * 24 * 60), 'in about 3 days');
});

test('how a lead reads is lines in words, and a word overall, never a number', () => {
  assert.deepEqual(slLeadRead({ kind: 'new' }, [], null), { k: 'none', lines: [] });
  const ev = [
    { kind: 'created', at: at(0), body: { how: 'book' } },
    talk(1, 'us'),
    talk(2, 'them'),
    { kind: 'call_went', at: at(30), body: { outcome: 'showed' } },
  ];
  const r = slLeadRead({ kind: 'showed' }, ev, { k: 'strong', hit: 2, of: 2 });
  assert.equal(r.k, 'warm');
  assert.ok(r.lines.some(x => x.t === 'Fits 2 of your 2 rules, from what they answered'));
  assert.ok(r.lines.some(x => /Usually answers in about 1 hour \(1 reply\)/.test(x.t)));
  assert.ok(r.lines.some(x => x.t === 'Of their own accord they booked a call'));
  assert.ok(r.lines.some(x => x.t === 'Showed for a call'));
  for (const x of r.lines) assert.doesNotMatch(x.t, /score|\d+%/);
  // gone quiet: the team wrote last a week ago and they missed a call
  const now = Date.parse(at(24 * 7));
  const q = slLeadRead(
    { kind: 'working', lastDir: 'us', lastAt: at(0), noshow: true },
    [],
    { k: 'unlikely', hit: 0, of: 2 },
    now,
  );
  assert.equal(q.k, 'cool');
  assert.ok(q.lines.some(x => x.t === 'No answer to your last message in 7 days'));
  assert.ok(q.lines.some(x => x.t === 'Missed a call'));
  // won or lost: no nagging about an unanswered message
  const w = slLeadRead({ kind: 'won', lastDir: 'us', lastAt: at(0) }, [], null, now);
  assert.equal(w.k, 'none');
  assert.equal(andList(['a', 'b', 'c']), 'a, b and c');
});

test('clients who stay: a rate only from five at three months, biggest source first', () => {
  const rows = stayRows(
    [
      { k: 'ig', joined: 8, due: 6, stayed: 5 },
      { k: 'ref', joined: 3, due: 3, stayed: 3 },
      { k: 'page', joined: 2, due: 0, stayed: 0 },
      { k: 'x', joined: 0, due: 0, stayed: 0 },
    ],
    k => ({ ig: 'Instagram', ref: 'Referral', page: 'Your page' })[k],
  );
  assert.deepEqual(
    rows.map(r => [r.n, r.words]),
    [
      ['Instagram', '83% still coaching (5 of 6)'],
      ['Referral', '3 of 3 still coaching'],
      ['Your page', 'None at three months yet'],
    ],
  );
  assert.equal(stayLine(rows), '', 'one source with enough is not a comparison');
  const two = stayRows(
    [
      { k: 'ig', joined: 8, due: STAY_MIN, stayed: 3 },
      { k: 'ref', joined: 6, due: STAY_MIN, stayed: 5 },
    ],
    k => k,
  );
  assert.equal(stayLine(two), 'Clients from ref stay best: 5 of 5 were still coaching at three months.');
});

test('win-back: not now on their day, former clients two months to a year after, never one put away', () => {
  const leads = [
    { id: 'a', first: 'Aoife', last: 'Byrne', kind: 'nurture', backOn: '2026-12-20' },
    { id: 'b', first: 'Bea', kind: 'nurture', backOn: '2026-12-30' },
    { id: 'c', first: 'Cian', kind: 'working' },
    { id: 'd', first: 'Dara', last: 'Kelly', kind: 'new' },
  ];
  const former = [
    { id: 'f1', name: 'Eve Walsh', ended_at: '2026-09-01T00:00:00Z' },
    { id: 'f2', name: 'Fionn', ended_at: '2026-12-01T00:00:00Z' }, // too soon
    { id: 'f3', name: 'Gráinne', ended_at: '2025-06-01T00:00:00Z' }, // too long ago
    { id: 'f4', name: 'Dara Kelly', ended_at: '2026-08-01T00:00:00Z' }, // already back in the pipeline
    { id: 'f5', name: 'Hugh', ended_at: '2026-08-01T00:00:00Z', why: 'deleted' },
    { id: 'f6', name: 'Ita', ended_at: '2026-07-01T00:00:00Z' },
  ];
  const w = winBack(leads, former, '2026-12-21', { 'f:f6': '2026-12-20' });
  assert.deepEqual(
    w.back.map(l => l.id),
    ['a'],
  );
  assert.deepEqual(
    w.gone.map(f => f.id),
    ['f1'],
  );
  assert.match(winWords('former', 'Eve', 'Cillian'), /^Hi Eve, it's been a while![\s\S]*\nCillian$/);
  assert.match(winWords('back', '', ''), /^Hi, you said to come back to you around now/);
});

test("a setter's morning never says money", () => {
  assert.deepEqual(morningLines({ list: [] }, null), ['Nobody of yours is waiting on you.']);
  const t = morningLines({ list: [1, 2, 3] }, { replyMed: 42, replied: 6 });
  assert.deepEqual(t, [
    '3 of yours need you this morning.',
    'This week you answered someone new in 42 minutes (the middle of 6).',
  ]);
  assert.equal(
    morningLines({ list: [1] }, { replyMed: 130, replied: 2 })[1],
    'This week you answered someone new in 2 working hours (the middle of 2).',
  );
  for (const s of t) assert.doesNotMatch(s, /€|£|\$/);
});

test('a package on a page keeps its line and points, and its price only when shown', async () => {
  const { slOfferClean, slOfferPoints } = await import('../src/app/salesclose.js');
  const { offerLink } = await import('../src/app/salescalls.js');
  assert.deepEqual(slOfferPoints('- One\n\n• Two\n' + 'x'.repeat(200)), ['One', 'Two', 'x'.repeat(120)]);
  assert.equal(slOfferPoints(Array.from({ length: 9 }, (_, i) => 'p' + i)).length, 6);
  const off = slOfferClean({ id: 'o1', n: 'Plan', value: '300', page: false, price: true, about: 'Hi', points: 'a' });
  assert.equal(off.page, undefined);
  assert.equal(off.price, undefined, 'a price is shown only on a page');
  const on = slOfferClean({ id: 'o1', n: 'Plan', value: '', page: true, price: true });
  assert.equal(on.page, true);
  assert.equal(on.price, undefined, 'nothing to show without a figure');
  assert.equal(
    offerLink('https://app.embertrain.com/', 'ann b', 'o1'),
    'https://app.embertrain.com/lead.html?o=ann%20b&p=o1',
  );
});
