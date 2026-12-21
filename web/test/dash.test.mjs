// The coach's dashboard: one row a person, the filters, where a client stands, the day's sentence, the arrangement.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  queueKind,
  groupQueue,
  filterRows,
  kindCounts,
  clientState,
  stateCounts,
  dayLine,
  dayGreeting,
  dashLayout,
  dashMove,
  DASH_CARDS,
  LATER,
  msgIdeas,
  aiIdeas,
} from '../src/app/dash.js';

const a = { id: 'u:a' },
  b = { id: 'u:b' };
const queue = [
  { id: 'ck:1', pri: 103, c: a },
  { id: 'msg:u:b', pri: 90, c: b, fixed: true },
  { id: 'app:9', pri: 70, name: 'New person' },
  { id: 'flag:u:a', pri: 46, c: a },
  { id: 'lead:4:2026-12-03', pri: 45, name: 'A lead' },
  { id: 'phase:u:b:2026-12-08', pri: 28, c: b },
];

test('a waiting thing is filed under one of five kinds by what its id starts with', () => {
  assert.equal(queueKind('ck:1'), 'ck');
  assert.equal(queueKind('late:u:a:2026-11-30'), 'ck');
  assert.equal(queueKind('msg:u:a'), 'msg');
  assert.equal(queueKind('rule:r1'), 'msg');
  assert.equal(queueKind('flag:u:a'), 'look');
  assert.equal(queueKind('intake:u:a:2026-11-30'), 'look');
  assert.equal(queueKind('prog:u:a:Strength'), 'plan');
  assert.equal(queueKind('hbn:u:a:h1'), 'plan');
  assert.equal(queueKind('pay:1'), 'biz');
  assert.equal(queueKind('lead:1:2026-12-01'), 'biz');
  // something new in the queue still shows, under the kind that asks for a look
  assert.equal(queueKind('new:thing'), 'look');
});

test('everything waiting about one client is on one row, the most pressing first', () => {
  const rows = groupQueue(queue);
  assert.deepEqual(
    rows.map(r => r.key),
    ['c:u:a', 'c:u:b', 'q:app:9', 'q:lead:4:2026-12-03'],
  );
  assert.deepEqual(
    rows[0].items.map(x => x.id),
    ['ck:1', 'flag:u:a'],
  );
  assert.equal(rows[0].pri, 103);
  assert.deepEqual(rows[0].kinds, ['ck', 'look']);
  assert.deepEqual(
    rows[1].items.map(x => x.id),
    ['msg:u:b', 'phase:u:b:2026-12-08'],
  );
  // what is not about a client keeps a row of its own
  assert.equal(rows[2].cid, '');
  assert.equal(groupQueue([]).length, 0);
});

test('a message ready to send keeps a row of its own, so it is never sent from a small button', () => {
  const rows = groupQueue([
    { id: 'ck:1', pri: 103, c: a },
    { id: 'rule:7', pri: 50, c: a },
    { id: 'pkm:u:a:p1:s2', pri: 30, c: a },
    { id: 'flag:u:a', pri: 20, c: a },
  ]);
  assert.deepEqual(
    rows.map(r => r.key),
    ['c:u:a', 'q:rule:7', 'q:pkm:u:a:p1:s2'],
  );
  assert.equal(rows[1].cid, 'u:a');
  assert.deepEqual(
    rows[0].items.map(x => x.id),
    ['ck:1', 'flag:u:a'],
  );
});

test('a row takes the place of its most pressing thing, even when that was not listed first', () => {
  const rows = groupQueue([
    { id: 'flag:u:a', pri: 40, c: a },
    { id: 'msg:u:b', pri: 90, c: b },
    { id: 'ck:2', pri: 110, c: a },
  ]);
  assert.deepEqual(
    rows.map(r => r.key),
    ['c:u:a', 'c:u:b'],
  );
  assert.equal(rows[0].items[0].id, 'ck:2');
});

test('a filter shows the rows with that kind, and leads each with it', () => {
  const rows = groupQueue(queue);
  assert.equal(filterRows(rows, 'all').length, 4);
  assert.equal(filterRows(rows, '').length, 4);
  const look = filterRows(rows, 'look');
  assert.deepEqual(
    look.map(r => r.key),
    ['c:u:a'],
  );
  assert.deepEqual(
    look[0].items.map(x => x.id),
    ['flag:u:a', 'ck:1'],
  );
  // the rows themselves are left as they were
  assert.equal(rows[0].items[0].id, 'ck:1');
  assert.deepEqual(kindCounts(rows), { all: 4, ck: 1, msg: 1, look: 1, plan: 1, biz: 2 });
});

test('a client is in one state: paused, needs a look, quiet, new or on track', () => {
  const today = '2026-12-03';
  assert.equal(clientState({ today }), 'ok');
  assert.equal(clientState({ today, paused: true, alerts: ['Pain at 6 out of 10'] }), 'paused');
  assert.equal(clientState({ today, alerts: ['Pain at 6 out of 10'] }), 'look');
  // nothing from them for some days, and nothing else flagged
  assert.equal(clientState({ today, alerts: ['No activity for 5 days'] }), 'quiet');
  assert.equal(clientState({ today, alerts: ['No activity for 5 days'], slipping: true }), 'quiet');
  assert.equal(clientState({ today, alerts: ['No activity for 5 days', 'Pain is rising'] }), 'look');
  assert.equal(clientState({ today, slipping: true }), 'look');
  // the first fortnight
  assert.equal(clientState({ today, since: '2026-11-25' }), 'new');
  assert.equal(clientState({ today, since: '2026-11-19' }), 'ok');
  assert.equal(clientState({ today, since: '2026-11-25', alerts: ['Pain is rising'] }), 'look');
  assert.deepEqual(stateCounts(['ok', 'ok', 'look', 'new', 'nonsense']), {
    look: 1,
    quiet: 0,
    new: 1,
    ok: 2,
    paused: 0,
  });
});

test('the day in one line says only what is counted', () => {
  assert.equal(dayLine({ rows: 0, n: {} }), 'Nothing is waiting for you.');
  assert.match(dayLine({ rows: 0, n: {}, none: true }), /^You have no clients on Ember yet/);
  assert.equal(dayLine({ rows: 0, n: {}, calls: 1 }), 'Nothing is waiting for you. Today: 1 call.');
  assert.equal(dayLine({ rows: 1, n: { ck: 1 } }), 'One person needs you: a check-in.');
  assert.equal(dayLine({ rows: 6, n: { ck: 4, look: 3 } }), '6 people need you: 4 check-ins and 3 clients to look at.');
  assert.equal(
    dayLine({ rows: 9, n: { ck: 2, msg: 1, look: 3, plan: 2, biz: 1 }, calls: 2, due: 1 }),
    '9 people need you: 2 check-ins, 1 conversation to answer, 3 clients to look at, 2 plans to move on and 1 thing for the business. Today: 2 calls and 1 check-in due.',
  );
});

test('the greeting follows the clock', () => {
  assert.equal(dayGreeting(7), 'Good morning');
  assert.equal(dayGreeting(12), 'Good afternoon');
  assert.equal(dayGreeting(18), 'Good evening');
  assert.equal(dayGreeting(2), 'Good evening');
});

test('the arrangement is made safe: every card once, hidden ones kept, new cards placed', () => {
  const all = DASH_CARDS.map(c => c[0]);
  assert.deepEqual(dashLayout(null), { o: all, off: [] });
  assert.deepEqual(dashLayout({ o: 'x', off: 7 }), { o: all, off: [] });
  // a saved order with a card unknown to Ember, one twice, and some missing
  const lay = dashLayout({ o: ['wins', 'gone', 'todo', 'wins'], off: ['act', 'gone', 'act'] });
  assert.deepEqual([...lay.o].sort(), [...all].sort());
  assert.equal(new Set(lay.o).size, all.length);
  assert.ok(lay.o.indexOf('wins') < lay.o.indexOf('todo'), 'their order is kept');
  assert.ok(lay.o.indexOf('week') === lay.o.indexOf('todo') + 1, 'a missing card goes after the one before it');
  assert.deepEqual(lay.off, ['act']);
});

test('a card moves among the cards of its own column', () => {
  const lay = dashLayout(null);
  const col = (l, n) => l.o.filter(k => DASH_CARDS.find(c => c[0] === k)[2] === n);
  const right = col(lay, 1);
  const up = dashMove(lay, right[1], -1);
  assert.deepEqual(col(up, 1).slice(0, 2), [right[1], right[0]]);
  assert.deepEqual(col(up, 0), col(lay, 0), 'the other column is as it was');
  // the first cannot go up, the last cannot go down, and a card Ember does not know moves nothing
  assert.equal(dashMove(lay, right[0], -1), lay);
  assert.equal(dashMove(lay, right[right.length - 1], 1), lay);
  assert.equal(dashMove(lay, 'gone', 1), lay);
  assert.deepEqual(dashMove(up, right[1], 1).o, lay.o);
});

test('Later is tomorrow, three days or a week', () => {
  assert.deepEqual(
    LATER.map(l => l[0]),
    [1, 3, 7],
  );
});

test('ideas for a message: the row first, then where they stand, then the day, four at most', () => {
  // a Thursday evening, a check-in two days late, nothing logged since Monday
  const now = new Date(2026, 11, 10, 19, 0);
  const xs = msgIdeas({
    first: 'Aoife',
    kind: 'late',
    st: { logged7: 3, sess7: 1, plan7: 3 },
    lastFood: '2026-12-07',
    late: 2,
    now,
  });
  assert.ok(xs.length <= 4);
  assert.equal(xs[0].l, 'Check-in 2 days late');
  assert.ok(xs.some(x => x.l === 'No food logged since Monday'));
  assert.ok(xs.some(x => x.l === '1 of 3 sessions'));
  for (const x of xs) assert.match(x.t, /Aoife/, 'each is addressed by first name');
  assert.equal(new Set(xs.map(x => x.l)).size, xs.length, 'no idea twice');
  // praise where it is earned, and the start of the week on a Monday morning
  const mon = msgIdeas({
    first: 'Ben',
    kind: 'w',
    st: { logged7: 7, sess7: 3, plan7: 3 },
    now: new Date(2026, 11, 7, 8),
  });
  assert.deepEqual(
    mon.map(x => x.l),
    ['7 days of food logged', 'Every session done', 'Start of the week', 'This morning'],
  );
  // food logged yesterday says nothing; nothing known still gives something to start from
  const quiet = msgIdeas({ first: 'Cara', st: null, lastFood: '2026-12-09', now: new Date(2026, 11, 9, 13) });
  assert.ok(!quiet.some(x => /No food/.test(x.l)));
  assert.ok(quiet.length >= 1);
  // a long gap is said in days
  const long = msgIdeas({ first: 'Dan', lastFood: '2026-11-20', now });
  assert.equal(long[0].l, 'No food logged in 20 days');
});

test('Ember AI ideas are made safe: three at most, each with words', () => {
  assert.deepEqual(aiIdeas(null), []);
  assert.deepEqual(aiIdeas({ ideas: 'x' }), []);
  const r = aiIdeas({
    ideas: [
      { label: 'Praise', text: ' Well done. ' },
      { text: '' },
      { label: 'x'.repeat(80), text: 'Two' },
      { text: 'Three' },
      { text: 'Four' },
    ],
  });
  assert.equal(r.length, 3);
  assert.deepEqual(r[0], { l: 'Praise', t: 'Well done.' });
  assert.equal(r[1].l.length, 40);
  assert.equal(r[2].l, 'An idea');
});
