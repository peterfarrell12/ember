// The Sales report's rules: rates said honestly, the funnel, the breakdown, the export, and the stand-in's
// figures counted the way the database's sales_figures counts them.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  srRate,
  srRates,
  srFunnel,
  srTotal,
  srMoved,
  srBreak,
  srLine,
  srCsv,
  srRanges,
  figuresLocal,
} from '../src/app/salesreport.js';

test('a rate is a percentage only with five or more behind it', () => {
  assert.equal(srRate(3, 4).words, '3 of 4');
  assert.equal(srRate(3, 4).pct, null);
  assert.equal(srRate(3, 5).words, '60%');
  assert.equal(srRate(0, 0).words, 'Nothing to count yet');
});

test('who showed is counted from calls with an answer', () => {
  // eight due: three showed, three did not, two have no answer yet; a call still to come is in neither
  const r = srRates({
    leads: 10,
    contacted: 8,
    due: 9,
    noout: 2,
    noshow: 3,
    showed: 3,
    showedLeads: 6,
    wonOfShowed: 3,
  });
  assert.equal(r[0].words, '80%');
  assert.deepEqual([r[1].n, r[1].of, r[1].words], [3, 6, '50%']);
  assert.equal(r[2].words, '50%');
});

test('the funnel is as wide as its widest step', () => {
  const f = srFunnel({ leads: 20, contacted: 10, booked: 5, showed: 4, won: 1 });
  assert.deepEqual(
    f.map(s => s.w),
    [100, 50, 25, 20, 5],
  );
  assert.equal(srFunnel({})[0].w, 0);
});

test('rows add up, and money is there only when the rows carry it', () => {
  const t = srTotal([
    { k: 'ig', leads: 2, won: 1 },
    { k: 'ref', leads: 3, won: 0 },
  ]);
  assert.equal(t.leads, 5);
  assert.equal('contracted' in t, false);
  assert.equal(srTotal([{ k: '', leads: 1, contracted: 500, collected: 200 }]).collected, 200);
});

test('how a count moved is said in words, and not at all from nothing', () => {
  assert.equal(srMoved(0, 0), '');
  assert.equal(srMoved(4, 4), 'the same as before');
  assert.equal(srMoved(6, 4), '2 more than before');
  assert.equal(srMoved(1, 4), '3 fewer than before');
});

test('a breakdown is named, most people first, the unnamed last, empty rows left out', () => {
  const rows = srBreak(
    [
      { k: '', leads: 9 },
      { k: 'ig', leads: 2 },
      { k: 'ref', leads: 5 },
      { k: 'qr', leads: 0, won: 0 },
    ],
    'src',
    k => ({ ig: 'Instagram', ref: 'A referral' })[k] || k,
  );
  assert.deepEqual(
    rows.map(r => r.label),
    ['A referral', 'Instagram', 'Not said'],
  );
});

test('the line counts and never invents', () => {
  assert.match(
    srLine({ leads: 1, booked: 2, won: 1 }, { won: 0 }, 'December so far'),
    /1 person came in, 2 calls booked, 1 said yes \(1 more than before\)/,
  );
  assert.equal(srLine({}, {}, 'Last week'), 'Nothing in the pipeline moved in last week.');
});

test('the export names sources, carries money only when given, and keeps a formula as text', () => {
  const r = { label: 'December', from: '2026-12-01', to: '2026-12-31' },
    csv = srCsv(r, { leads: 3, won: 1 }, [{ label: '=cmd', leads: 3, won: 1 }], 'Source');
  assert.match(csv.split('\n')[1], /^Source,Came in,Answered/);
  assert.doesNotMatch(csv, /Agreed/);
  assert.match(csv, /"'=cmd"/);
  assert.match(srCsv(r, { leads: 1, contracted: 900 }, [], 'Source'), /Agreed,Collected,Refunds/);
});

test('the periods are Coach Command’s own, each with the one before', () => {
  const { r, prev } = srRanges('lm', '2026-12-15');
  assert.deepEqual([r.from, r.to, prev.from, prev.to], ['2026-11-01', '2026-11-30', '2026-10-01', '2026-10-31']);
  assert.equal(srRanges('nonsense', '2026-12-15').r.p, 'tm');
});

const at = (d, h = 12) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).toISOString();
const db = () => ({
  leads: [
    {
      id: 'a',
      src: 'ig',
      at: at('2026-12-02'),
      firstTouch: at('2026-12-02', 14),
      kind: 'won',
      value: 1500,
      setter: 's1',
      closer: 'c1',
    },
    {
      id: 'b',
      src: 'ig',
      at: at('2026-12-03'),
      firstTouch: null,
      kind: 'new',
      value: null,
      setter: 's1',
      closer: null,
    },
    {
      id: 'c',
      src: 'ref',
      at: at('2026-12-04'),
      firstTouch: at('2026-12-04', 13),
      kind: 'offer',
      value: 900,
      setter: null,
      closer: 'c1',
    },
    {
      id: 'd',
      src: 'ref',
      at: at('2026-11-20'),
      firstTouch: at('2026-11-20', 13),
      kind: 'booked',
      value: 600,
      setter: null,
      closer: null,
    },
  ],
  calls: [
    {
      id: '1',
      lead: 'a',
      at: at('2026-12-05'),
      bookedAt: at('2026-12-02'),
      cancelledAt: null,
      outcome: 'showed',
      setter: 's1',
      closer: 'c1',
    },
    {
      id: '2',
      lead: 'c',
      at: at('2026-12-06'),
      bookedAt: at('2026-12-04'),
      cancelledAt: null,
      outcome: 'showed',
      setter: null,
      closer: 'c1',
    },
    {
      id: '3',
      lead: 'b',
      at: at('2026-12-07'),
      bookedAt: at('2026-12-03'),
      cancelledAt: at('2026-12-06'),
      outcome: null,
      setter: 's1',
      closer: null,
    },
    {
      id: '4',
      lead: 'd',
      at: at('2026-12-08'),
      bookedAt: at('2026-11-21'),
      cancelledAt: null,
      outcome: null,
      setter: null,
      closer: null,
    },
  ],
  sales: [
    { id: 's-a', lead: 'a', wonAt: at('2026-12-05', 15), value: 1500, void: false, setter: 's1', closer: 'c1' },
    { id: 's-x', lead: 'c', wonAt: at('2026-12-06', 15), value: 900, void: true, setter: null, closer: 'c1' },
  ],
  pays: [
    { id: 'p1', sale: 's-a', amount: 500, on: '2026-12-05' },
    { id: 'p2', sale: 's-a', amount: -100, on: '2026-12-09' },
    { id: 'p3', sale: 's-a', amount: 400, on: '2027-01-05' },
  ],
});
const dec = { from: '2026-12-01', to: '2026-12-31', now: new Date(at('2026-12-15')).getTime() };

test('the stand-in counts as sales_figures does', () => {
  const [x] = figuresLocal(db(), { ...dec, role: 'owner' }).rows;
  assert.deepEqual(
    [x.leads, x.contacted, x.booked, x.due, x.showed, x.noout, x.showedLeads, x.wonOfShowed, x.won],
    [3, 2, 3, 3, 2, 1, 2, 1, 1],
  );
  // a sale taken back is not counted; a refund comes off; a payment next month is next month's; the
  // pipeline is what booked, showed and offered are expected to be worth now
  assert.deepEqual([x.contracted, x.collected, x.refunds, x.pipeline], [1500, 400, -100, 1500]);
});

test('by source the rows add up to the whole, and a seat is given only its own rows and no money', () => {
  const by = figuresLocal(db(), { ...dec, by: 'src', role: 'owner' }).rows;
  assert.deepEqual(
    by.map(r => [r.k, r.leads]),
    [
      ['ig', 2],
      ['ref', 1],
    ],
  );
  assert.equal(srTotal(by).won, 1);
  const seat = figuresLocal(db(), { ...dec, role: 'setter', me: 's1', money: false }).rows[0];
  assert.equal(seat.leads, 2);
  assert.equal('contracted' in seat, false);
});

test('time to first reply is a median of working time, and a count under five', async () => {
  const { srReply, srTotal } = await import('../src/app/salesreport.js');
  assert.equal(srReply({ replied: 0 }), null);
  assert.deepEqual(
    [srReply({ replied: 3, replyMed: 20 }).words, srReply({ replied: 3, replyMed: 20 }).med],
    ['3 answered', null],
  );
  assert.equal(srReply({ replied: 6, replyMed: 200 }).words, '3 h 20 min');
  // rows by source cannot be added into one median: the whole comes from the row asked for on its own
  assert.equal(
    srTotal([
      { replied: 5, replyMed: 10 },
      { replied: 5, replyMed: 90 },
    ]).replyMed,
    undefined,
  );
  assert.equal(srTotal([{ replied: 5, replyMed: 10 }]).replyMed, 10);
});

test('working minutes stand still outside the replying hours, as the database counts them', async () => {
  const { workMins, replySet, waitFacts, inHours, minsWords } = await import('../src/app/salescalls.js');
  const set = replySet({ calls: { tz: 'Europe/Dublin' } });
  assert.deepEqual([set.mins, set.from, set.to, set.days], [60, '09:00', '18:00', [0, 1, 2, 3, 4]]);
  // Monday 14 December 2026, Dublin is on UTC in winter
  assert.equal(workMins('2026-12-14T10:00:00Z', '2026-12-14T10:45:00Z', set), 45);
  assert.equal(workMins('2026-12-14T17:30:00Z', '2026-12-15T09:30:00Z', set), 60, 'overnight is not counted');
  assert.equal(workMins('2026-12-11T17:00:00Z', '2026-12-14T10:00:00Z', set), 120, 'nor the weekend');
  assert.equal(workMins('2026-12-12T10:00:00Z', '2026-12-13T10:00:00Z', set), 0, 'a weekend enquiry has no clock yet');
  assert.equal(workMins('2026-12-14T10:00:00Z', '2026-12-14T09:00:00Z', set), 0);
  // summer: 09:00 in Dublin is 08:00 UTC
  assert.equal(workMins('2026-06-15T07:00:00Z', '2026-06-15T08:30:00Z', set), 30);
  assert.equal(inHours('2026-12-14T08:59:00Z', set), false);
  assert.equal(inHours('2026-12-14T09:00:00Z', set), true);
  const now = Date.parse('2026-12-14T12:10:00Z');
  assert.deepEqual(
    [waitFacts('2026-12-14T09:00:00Z', now, set).words, waitFacts('2026-12-14T09:00:00Z', now, set).late],
    ['waiting 3\u00a0h', true],
  );
  assert.equal(waitFacts('2026-12-14T11:40:00Z', now, set).late, false);
  assert.equal(waitFacts('2026-12-12T20:00:00Z', Date.parse('2026-12-12T21:00:00Z'), set).words, 'out of hours');
  // the owner's own hours and days; anything unsound falls back
  const own = replySet({ reply: { mins: 15, days: [5, 6, 9], from: '10:00', to: '14:00' }, tz: 'Europe/London' });
  assert.deepEqual([own.mins, own.days, own.from, own.tz], [15, [5, 6], '10:00', 'Europe/London']);
  assert.equal(replySet({ reply: { from: '18:00', to: '09:00', mins: 1 } }).from, '09:00');
  assert.equal(replySet({ reply: { mins: 1 } }).mins, 5);
  assert.equal(minsWords(200), '3 h 20 min');
  assert.equal(minsWords(12), '12 min');
});

test('the stand-in counts no shows and first replies as sales_figures does', async () => {
  const { figuresLocal } = await import('../src/app/salesreport.js');
  const at = h => new Date(Date.parse('2026-12-14T09:00:00Z') + h * 36e5).toISOString();
  const lead = (id, inH, touchH, more = {}) => ({
    id,
    at: at(inH),
    firstTouch: touchH == null ? null : at(touchH),
    src: 'ig',
    ...more,
  });
  const data = {
    leads: [
      lead('a', 0, 1),
      lead('b', 0, 3),
      lead('c', 1, 1.5),
      lead('d', 2, null),
      lead('e', 0, 0.2, { imported: true }),
    ],
    calls: [
      { id: 'c1', lead: 'a', at: at(2), bookedAt: at(1), outcome: 'showed' },
      { id: 'c2', lead: 'b', at: at(3), bookedAt: at(1), outcome: 'no_show' },
      { id: 'c3', lead: 'c', at: at(4), bookedAt: at(1), outcome: null },
      { id: 'c4', lead: 'd', at: at(200), bookedAt: at(1), outcome: null },
    ],
  };
  const [x] = figuresLocal(data, { from: '2026-12-01', to: '2026-12-31', role: 'owner', now: Date.parse(at(30)) }).rows;
  assert.deepEqual([x.due, x.showed, x.noshow, x.noout], [4, 1, 1, 1]);
  assert.deepEqual([x.replied, x.replyMed], [3, 60], 'the imported one is not timed; the middle of 30, 60 and 180');
});

test('what stood in the way: counted, most common first, and the notes name nobody', async () => {
  const { whyRows, whyBrief } = await import('../src/app/salesreport.js');
  const words = k => ({ price: 'The price', timing: 'Not the right time', think: 'Wants to think about it' })[k] || '';
  const obj = whyRows(
    [
      { k: 'timing', n: 2 },
      { k: 'price', n: 5 },
      { k: 'gone', n: 9 },
      { k: 'think', n: 0 },
    ],
    words,
  );
  assert.deepEqual(
    obj.map(x => [x.w, x.n]),
    [
      ['The price', 5],
      ['Not the right time', 2],
    ],
  );
  assert.deepEqual(whyRows(null, words), []);
  const t = whyBrief(obj, [], 'this month');
  assert.match(t, /^What people raised on calls this month: the price \(5\), not the right time \(2\)\./);
  assert.match(t, /no promise of a result/);
  assert.equal(whyBrief([], [], 'this month'), '');
});
