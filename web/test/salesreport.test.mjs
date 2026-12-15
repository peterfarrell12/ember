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
  const r = srRates({ leads: 10, contacted: 8, due: 8, noout: 2, showed: 3, showedLeads: 6, wonOfShowed: 3 });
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
