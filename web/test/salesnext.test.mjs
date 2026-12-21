// The rules behind the researched Sales features: the next touch, messages with no reply, "did they show",
// the booking window's choices and what the lead's side waits on (src/app/salesnext.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SL_NOTICE_PICK,
  SL_AHEAD_PICK,
  noticeWords,
  aheadWords,
  leadSideChecks,
  leadSideCounts,
  followSet,
  followDays,
  nextWords,
  fromThem,
  triesSince,
  ladderOf,
  lastScript,
  SL_LAST_SCRIPT,
  showAsks,
  rebookWords,
  SHOW_ASK_MINS,
  endAsks,
} from '../src/app/salesnext.js';
import { LEAD_CONSENT } from '../src/app/salescalls.js';

const ev = (kind, body, at) => ({ kind, body: body || {}, at });
const us = at => ev('talk', { dir: 'us', t: 'Hi' }, at),
  them = at => ev('talk', { dir: 'them', t: 'Hello' }, at);

test('the booking window is a short list of choices, said in words', () => {
  assert.deepEqual(SL_NOTICE_PICK, [2, 12, 24, 48]);
  assert.deepEqual(SL_AHEAD_PICK, [3, 7, 14, 30]);
  assert.equal(noticeWords(2), '2 hours before');
  assert.equal(noticeWords(24), '1 day before');
  assert.equal(noticeWords(48), '2 days before');
  assert.equal(noticeWords(0), 'Right up to the time');
  assert.equal(aheadWords(3), '3 days');
  assert.equal(aheadWords(14), '2 weeks');
  assert.equal(aheadWords(30), '30 days');
});

test('following up: the days offered and the tries, cleaned', () => {
  assert.deepEqual(followSet(null), { days: [1, 3, 7], tries: 3 });
  assert.deepEqual(followSet({ follow: { days: [7, 2, 2, 0, 99, 'x', 14, 21, 28], tries: 5 } }), {
    days: [2, 7, 14, 21],
    tries: 5,
  });
  assert.equal(followSet({ follow: { tries: 1 } }).tries, 3);
  assert.equal(followSet({ follow: { tries: 40 } }).tries, 3);
  assert.deepEqual(followDays('2, 5 and 10'), [2, 5, 10]);
  assert.deepEqual(followDays(''), [1, 3, 7]);
  assert.deepEqual([1, 3, 7, 14, 10].map(nextWords), [
    'Tomorrow',
    'In 3 days',
    'In a week',
    'In 2 weeks',
    'In 10 days',
  ]);
});

test('messages with no reply are counted from the last time the person was heard from', () => {
  assert.equal(triesSince([]), 0);
  assert.equal(triesSince([us('2026-12-01'), us('2026-12-03')]), 2);
  // out of order, as a paged timeline arrives
  assert.equal(triesSince([us('2026-12-05'), them('2026-12-04'), us('2026-12-01'), us('2026-12-03')]), 1);
  // a note, a stage change and a follow-up are not messages
  assert.equal(triesSince([us('2026-12-01'), ev('note', { t: 'x' }, '2026-12-02'), ev('stage', {}, '2026-12-03')]), 1);
  for (const e of [
    ev('enquiry'),
    ev('applied'),
    ev('form_in'),
    ev('call', { by: 'lead' }),
    ev('call_moved', { by: 'lead' }),
    ev('call_went', { outcome: 'showed' }),
  ])
    assert.ok(fromThem(e), e.kind);
  for (const e of [ev('call', { by: 'team' }), ev('call_went', { outcome: 'no_show' }), ev('note'), us('x'), null])
    assert.ok(!fromThem(e));
});

test('the ladder: quiet until one short of the limit, then the last try, then done', () => {
  const l = { kind: 'working' };
  assert.deepEqual(ladderOf(l, [us('1')], null), { n: 1, max: 3, step: '' });
  assert.equal(ladderOf(l, [us('1'), us('2')], null).step, 'last');
  assert.equal(ladderOf(l, [us('1'), us('2'), us('3')], null).step, 'done');
  assert.equal(ladderOf(l, [us('1'), us('2'), us('3'), them('4')], null).step, '');
  assert.equal(ladderOf(l, [us('1'), us('2')], { follow: { tries: 5 } }).step, '');
  // someone booked, won, lost or parked is not on it, nor someone with a call to come
  for (const kind of ['booked', 'showed', 'offer', 'won', 'lost', 'nurture'])
    assert.equal(ladderOf({ kind }, [us('1'), us('2'), us('3')], null).step, '', kind);
  assert.equal(ladderOf(l, [us('1'), us('2'), us('3')], null, true).step, '');
  assert.equal(ladderOf({ kind: 'new' }, [us('1'), us('2'), us('3')], null).step, 'done');
});

test('the last-try words: the coach’s own script where one is named for it', () => {
  assert.equal(lastScript([]), SL_LAST_SCRIPT);
  assert.equal(
    lastScript([
      { n: 'First reply', t: 'a' },
      { n: 'Closing the loop', t: 'b' },
    ]).t,
    'b',
  );
  assert.ok(!/guarantee|results|lose|kg/i.test(SL_LAST_SCRIPT.t), 'the example promises nothing');
});

test('did they show: asked ten minutes in, once, for a day, and not while running late', () => {
  const now = Date.parse('2026-12-15T12:00:00Z'),
    at = m => new Date(now - m * 6e4).toISOString(),
    calls = [
      { id: 'a', at: at(SHOW_ASK_MINS - 1) },
      { id: 'b', at: at(SHOW_ASK_MINS) },
      { id: 'c', at: at(45), outcome: 'showed' },
      { id: 'd', at: at(45), cancelledAt: at(100) },
      { id: 'e', at: at(25 * 60) },
      { id: 'f', at: at(90) },
      { id: 'g', at: at(-30) },
    ];
  assert.deepEqual(
    showAsks(calls, now).map(c => c.id),
    ['f', 'b'],
  );
  assert.deepEqual(
    showAsks(calls, now, { f: now + 5 * 6e4 }).map(c => c.id),
    ['b'],
  );
  assert.deepEqual(
    showAsks(calls, now, { f: now - 1 }).map(c => c.id),
    ['f', 'b'],
  );
  assert.deepEqual(showAsks(null, now), []);
});

test('words after a missed call carry the booking link only when there is one', () => {
  assert.equal(
    rebookWords('Aoife', 'Hi {first}, sorry we missed each other.'),
    'Hi Aoife, sorry we missed each other.',
  );
  assert.equal(
    rebookWords('Aoife', 'Hi Aoife, another time?', 'https://app.embertrain.com/lead.html?b=dara&t=intro'),
    'Hi Aoife, another time? You can pick a time here: https://app.embertrain.com/lead.html?b=dara&t=intro',
  );
});

test('what the lead’s side waits on: every line says whether it is in place and who acts', () => {
  const off = leadSideChecks(null, 'draft-1');
  assert.deepEqual(
    off.map(c => c.k),
    ['consent', 'privacy', 'pub', 'email', 'pages'],
  );
  assert.deepEqual(
    off.map(c => c.ok),
    [false, null, false, false, false],
  );
  assert.ok(off.every(c => c.t && c.line && c.who));
  assert.match(off[0].line, /draft-1/);
  // the wording in use is not a draft
  assert.equal(leadSideChecks(null, LEAD_CONSENT.v)[0].ok, true);
  assert.equal(LEAD_CONSENT.v, 'lead-1');
  const on = leadSideChecks({ pub: true, email: true, pages: true }, 'lead-1');
  assert.deepEqual(
    on.map(c => c.ok),
    [true, null, true, true, true],
  );
  assert.match(on[4].line, /PAGE_KEY/, 'a key Ember cannot check is said to be unchecked');
  assert.equal(leadSideChecks({}, '')[0].ok, false);
  assert.match(leadSideCounts({ booking: 1, waiting: 2 }), /^1 coach has .* 2 emails .* are waiting/);
  assert.match(leadSideCounts(null), /^0 coaches have .* 0 emails .* are waiting/);
});

test('a pasted chat is split into theirs and yours only when it reads as one, and nothing is guessed', async () => {
  const { chatSplit } = await import('../src/app/salesnext.js');
  const wa = [
    '[15/12/2026, 14:03:11] Aoife Byrne: Hi, saw your reel',
    '[15/12/2026, 14:03:40] Aoife Byrne: Do you do online coaching?',
    '[15/12/2026, 14:10:02] Dara Coach: I do. What are you training for?',
    'Happy to send the outline.',
    '[15/12/2026, 14:12:00] Aoife Byrne: A 10k in May. Call at 10:30 works',
  ].join('\n');
  const a = chatSplit(wa, { first: 'Aoife' });
  assert.deepEqual(
    a.parts.map(p => [p.dir, p.t]),
    [
      ['them', 'Hi, saw your reel\nDo you do online coaching?'],
      ['us', 'I do. What are you training for?\nHappy to send the outline.'],
      ['them', 'A 10k in May. Call at 10:30 works'],
    ],
  );
  assert.deepEqual([a.them, a.us], [2, 1]);
  const android =
    '15/12/2026, 14:03 - Messages and calls are end-to-end encrypted.\n15/12/2026, 14:03 - Aoife: Hi\n15/12/2026, 14:05 - You: Hello Aoife';
  assert.deepEqual(chatSplit(android, { first: 'aoife' }).parts, [
    { dir: 'them', t: 'Hi' },
    { dir: 'us', t: 'Hello Aoife' },
  ]);
  assert.deepEqual(
    chatSplit('Aoife: Hi\nMe: Hello', { first: 'Aoife' }).parts.map(p => p.dir),
    ['them', 'us'],
  );
  // not a chat, or not theirs: left as one piece of text
  assert.equal(chatSplit('She asked about price. I said from January.', { first: 'Aoife' }), null);
  assert.equal(chatSplit('Note: call her back\nhttps://example.com: no', { first: 'Aoife' }), null);
  assert.equal(chatSplit('Brian: Hi\nDara: Hello', { first: 'Aoife' }), null, 'neither speaker is the lead');
  assert.equal(chatSplit('Aoife: Hi\nDara: Hello\nSam: Hey', { first: 'Aoife' }), null, 'three people');
  assert.equal(chatSplit('Aoife: Hi\nAoife: Are you there?', { first: 'Aoife' }), null, 'only one speaker');
  assert.equal(chatSplit('Aoife: Hi\nDara: Hello', {}), null);
});

test('the end of the day: over once the working hours end, lines only with something behind them', async () => {
  const { dayOver, dayLines, tomorrowWords } = await import('../src/app/salesnext.js');
  assert.equal(dayOver({ to: '17:30' }, '17:29'), false);
  assert.equal(dayOver({ to: '17:30' }, '17:30'), true);
  assert.equal(dayOver({}, '18:05'), true);
  assert.equal(dayOver({}, ''), false);
  const x = { leads: 3, replied: 2, booked: 1, showed: 0, noshow: 1, won: 1, collected: 300 };
  assert.deepEqual(
    dayLines(x, { cash: true, money: n => '€' + n }).map(l => `${l.n} ${l.w}`),
    ['3 new leads', '2 of 3 answered', '1 call booked', '1 no show', '1 said yes', '€300 collected'],
  );
  assert.deepEqual(
    dayLines(x, {}).some(l => l.k === 'cash'),
    false,
    'no money unless asked for',
  );
  const seat = { leads: 1, replied: 1 };
  assert.deepEqual(
    dayLines(seat, { cash: true, money: n => '€' + n }).map(l => l.k),
    ['leads', 'replied'],
  );
  assert.deepEqual(dayLines({ leads: 0, won: 0 }, {}), []);
  assert.deepEqual(dayLines(null), []);
  assert.equal(tomorrowWords(2, 1), '2 follow-ups and 1 call');
  assert.equal(tomorrowWords(0, 0), '');
});

test('the fit mark is counted by rules and never guesses from no answer', async () => {
  const { fitRule, fitOf, fitMark, fitRank, fitWants } = await import('../src/app/salesnext.js');
  const qs = [
    { id: 'when', q: 'When do you want to start?', k: 'pick', o: ['Now', 'Within a month', 'Later'] },
    { id: 'coach', q: 'Worked with a coach before?', k: 'yn' },
    { id: 'days', q: 'Days a week you can train', k: 'num' },
    { id: 'goal', q: 'Your goal', k: 'long' },
  ];
  // a rule is kept only for a question that can be counted, with something to count
  assert.equal(fitRule({ ok: ['x'] }, qs[3]), null);
  assert.equal(fitRule({ ok: ['Now', 'Within a month', 'Later'] }, qs[0]), null, 'every choice is no rule');
  assert.equal(fitRule({ ok: ['Soon'] }, qs[0]), null, 'a choice no longer offered');
  assert.equal(fitRule({ min: '5', max: '3' }, qs[2]), null);
  assert.deepEqual(fitRule({ min: '3', max: '' }, qs[2]), { q: 'days', min: 3 });
  const settings = {
    fit: [
      { q: 'when', ok: ['Now', 'Within a month'] },
      { q: 'coach', ok: ['yes'] },
      { q: 'days', min: 3 },
      { q: 'when', ok: ['Later'] },
      { q: 'gone', ok: ['a'] },
    ],
  };
  const rules = fitOf(settings, qs);
  assert.equal(rules.length, 3);
  assert.equal(fitWants(rules[0], qs[0]), 'Now or Within a month');
  assert.equal(fitWants(rules[1], qs[1]), 'Yes');
  assert.equal(fitWants(rules[2], qs[2]), '3 or more');
  assert.equal(fitMark({}, rules, qs), null, 'no answer is never a poor fit');
  assert.equal(fitMark({ goal: 'lose weight' }, rules, qs), null);
  assert.equal(fitMark({ when: 'Now' }, [], qs), null);
  const strong = fitMark({ when: 'Now', coach: 'yes', days: '4' }, rules, qs);
  assert.equal(strong.k, 'strong');
  assert.equal(strong.hit, 3);
  const some = fitMark({ when: 'Now', days: '1' }, rules, qs);
  assert.equal(some.k, 'possible');
  assert.deepEqual(
    some.rows.map(r => r.ok),
    [true, null, false],
  );
  assert.equal(fitMark({ when: 'Now' }, rules, qs).k, 'possible', 'one good answer of three is not yet strong');
  assert.equal(fitMark({ when: 'Later', coach: 'no' }, rules, qs).k, 'unlikely');
  assert.ok(fitRank(strong) < fitRank(some) && fitRank(some) < fitRank(null));
});

test('which client sent a lead is one client at most, and a lead that is gone is forgotten', async () => {
  const { slRefOf, slRefPut, slRefPrune, slRefWords } = await import('../src/app/salesnext.js');
  const clients = { m1: { id: 'm1' }, m2: { id: 'm2' } };
  assert.equal(slRefOf(clients, 'l1'), '');
  assert.equal(slRefPut(clients, 'l1', 'm1'), true);
  assert.equal(slRefPut(clients, 'l1', 'm1'), false, 'said twice changes nothing');
  assert.equal(slRefPut(clients, 'l2', 'm1'), true);
  assert.equal(slRefOf(clients, 'l1'), 'm1');
  assert.equal(slRefPut(clients, 'l1', 'm2'), true, 'moved to the other client');
  assert.deepEqual([clients.m1.refs, clients.m2.refs], [['l2'], ['l1']]);
  assert.equal(slRefPut(clients, 'l1', ''), true);
  assert.equal('refs' in clients.m2, false, 'nothing left is nothing kept');
  assert.equal(slRefPut(clients, 'l3', 'nobody'), false, 'a client that is not there');
  assert.equal(slRefPrune(clients, ['l9']), true);
  assert.equal('refs' in clients.m1, false);
  assert.equal(slRefPrune(clients, []), false);
  assert.equal(slRefWords(1), 'Sent you 1 person');
  assert.equal(slRefWords(3), 'Sent you 3 people');
  assert.equal(slRefWords(0), '');
});

test('a call someone turned up to is asked about until something is said, or the lead has moved on', () => {
  const now = Date.parse('2026-12-21T12:00:00Z'),
    call = (id, lead, at, x = {}) => ({ id, lead, at, outcome: 'showed', ...x }),
    leads = [
      { id: 'a', kind: 'showed' },
      { id: 'b', kind: 'won' },
    ];
  const asks = calls => endAsks(calls, leads, now).map(c => c.id);
  assert.deepEqual(asks([call('1', 'a', '2026-12-20T10:00:00Z'), call('2', 'a', '2026-12-21T10:00:00Z')]), ['2']);
  assert.deepEqual(asks([call('1', 'b', '2026-12-21T10:00:00Z')]), [], 'moved on by hand');
  assert.deepEqual(asks([call('1', 'a', '2026-12-21T10:00:00Z', { result: 'offer' })]), []);
  assert.deepEqual(asks([call('1', 'a', '2026-12-21T10:00:00Z', { cancelledAt: 'x' })]), []);
  assert.deepEqual(asks([call('1', 'a', '2026-12-01T10:00:00Z')]), [], 'too long ago to ask');
});
