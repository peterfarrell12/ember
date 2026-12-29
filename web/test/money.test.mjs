// Money, wave A (terms.js): one schedule of what is owed, renewals and their outcomes, the alerts, who left,
// a won sale's term, and the export. The same cases as supabase/tests/money.sql, so the Money page's figures for
// a sample and money_figures on the server agree.
//   cd web && npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  plusDays,
  owedRows,
  owedGroups,
  owedFor,
  trmFigures,
  renewRows,
  renewalRate,
  applyOutcome,
  moneyAlerts,
  leftRows,
  leftCounts,
  byClient,
  saleTerm,
  ledgerCsv,
  termsCsv,
  currentTerm,
  pausedTerm,
  canPause,
  termPause,
  termResume,
  pauseDays,
} from '../src/app/terms.js';

const d = '2027-03-10';
// Aoife: a sale of 1,200 (deposit 200, then two of 500) and a term made from it at 400 a month for 3 months
const sale = {
  id: 's1',
  lead: 'l1',
  name: 'Aoife Byrne',
  plan: {
    dep: { amount: 200, due: '2027-01-01' },
    inst: [
      { id: 'i1', due: '2027-02-01', amount: 500 },
      { id: 'i2', due: '2027-03-08', amount: 500 },
    ],
  },
};
const aoife = {
  id: 't1',
  client_ref: 'a',
  name: 'Aoife',
  starts_on: '2027-01-01',
  kind: 'months',
  len: 3,
  ends_on: '2027-04-01',
  fee: 400,
  currency: 'EUR',
  every: 'month',
  sale_id: 's1',
};
const brian = {
  id: 't2',
  client_ref: 'b',
  name: 'Brian',
  starts_on: '2027-02-01',
  kind: 'rolling',
  fee: 100,
  currency: 'EUR',
  every: 'month',
};
const pays = [
  { sale_id: 's1', ref: 'dep', kind: 'sale', amount: 200, paid_on: '2027-01-01', currency: 'EUR' },
  { term_id: 't2', client_ref: 'b', kind: 'fee', amount: 100, paid_on: '2027-02-01', currency: 'EUR' },
];

test('one schedule: a sale’s plan parts once, and a term from that sale owes nothing until its plan ends', () => {
  const rows = owedRows([aoife, brian], pays, [sale], d);
  assert.deepEqual(
    rows.map(o => [o.k, o.ref, o.due, o.left, o.late]),
    [
      ['part', 'i1', '2027-02-01', 500, 500],
      ['fee', null, '2027-03-01', 100, 100],
      ['part', 'i2', '2027-03-08', 500, 0],
    ],
  );
  assert.equal(rows[0].client_ref, 'a', 'the part is filed under the client the sale became');
  // once the plan's last part is past, the term's own periods count from there
  const later = owedRows([aoife], pays, [sale], '2027-03-31');
  assert.ok(
    later.every(o => o.k === 'part'),
    'her fee days of January, February and March fall inside the plan, which covers them',
  );
  // past the plan's last part the term's own days count again (1 April: a renewal still unsettled)
  assert.equal(owedRows([aoife], pays, [sale], '2027-04-02').filter(o => o.k === 'fee').length, 1);
  // a voided sale is not owed
  assert.equal(owedRows([], [], [{ ...sale, void: true }], d).length, 0);
  // a part payment takes off what it paid
  const part = owedRows([], [{ sale_id: 's1', ref: 'i1', amount: 200 }], [sale], d);
  assert.equal(part.find(o => o.ref === 'i1').left, 300);
});

test('the figures count what is owed once, from the same schedule', () => {
  const f = trmFigures([aoife, brian], pays, '2027-03-01', '2027-03-31', d, [sale]);
  assert.equal(f.out.EUR, 500 + 100 + 500);
  assert.equal(f.missed.EUR, 500 + 100);
  assert.equal(f.mrr.EUR, 500);
  // without the sale the term would have owed three months of 400 on top: never both
  assert.equal(trmFigures([aoife], [], '2027-03-01', '2027-03-31', d).out.EUR, 1200);
});

test('the list in the order a coach works it, and one client’s share of it', () => {
  const g = owedGroups(owedRows([aoife, brian], pays, [sale], d), d);
  assert.deepEqual(
    [g.missed.length, g.due.length, g.week.length, g.later.length],
    [2, 1, 0, 0],
    'i2 fell due two days ago: due, not yet missed',
  );
  const a = owedFor(owedRows([aoife, brian], pays, [sale], d), 'a', d);
  assert.deepEqual(a, { out: { EUR: 1000 }, missed: { EUR: 500 } });
});

test('renewals: fixed terms near their end with nothing settled, soonest first', () => {
  const soon = { ...aoife, id: 't3', ends_on: '2027-03-20' };
  assert.deepEqual(
    renewRows([aoife, soon, brian], d, 30).map(t => t.id),
    ['t3', 't1'],
  );
  assert.deepEqual(renewRows([{ ...soon, outcome: 'not' }], d, 30), [], 'not renewing is settled');
  assert.equal(renewRows([{ ...soon, outcome: 'talk' }], d, 30).length, 1, 'talking is still to settle');
});

test('an outcome: renewed starts the next term from the old one’s last day; talk and not stay open', () => {
  const r = applyOutcome([aoife], 't1', { outcome: 'renewed', len: 3, fee: 450 }, d);
  assert.ok(r.ok);
  const [next, old] = r.terms;
  assert.equal(old.ended_on, '2027-04-01');
  assert.equal(old.closed, 'renewed');
  assert.equal(old.next_id, next.id);
  assert.deepEqual([next.starts_on, next.ends_on, next.fee], ['2027-04-01', '2027-07-01', 450]);
  // the old term counts to its own end and the next from that day: never both on a day
  assert.equal(currentTerm(r.terms, '2027-03-31').id, 't1');
  assert.equal(currentTerm(r.terms, '2027-04-01').id, next.id);
  const t = applyOutcome([aoife], 't1', { outcome: 'talk', follow_on: '2027-03-15' }, d);
  assert.deepEqual([t.terms[0].outcome, t.terms[0].follow_on, t.terms[0].ended_on], ['talk', '2027-03-15', undefined]);
  const n = applyOutcome([aoife], 't1', { outcome: 'not', why: 'price' }, d);
  assert.deepEqual([n.terms[0].outcome, n.terms[0].left_why], ['not', 'price']);
  assert.equal(applyOutcome([brian], 't2', { outcome: 'renewed' }, d).ok, false, 'a rolling term has no end');
  assert.equal(applyOutcome([aoife], 't1', { outcome: 'maybe' }, d).ok, false);
});

test('renewal rate: of the settled terms that ended in the period, the share kept; none under five', () => {
  const t = (i, outcome, extra = {}) => ({
    ...aoife,
    id: 'r' + i,
    sale_id: null,
    ends_on: '2027-02-0' + (i + 1),
    outcome,
    ...extra,
  });
  const four = [t(1, 'renewed'), t(2, 'extended'), t(3, 'not'), t(4, 'renewed')];
  assert.equal(renewalRate(four, '2027-02-01', '2027-02-28'), null);
  const five = [...four, t(5, null, { closed: 'left', ended_on: '2027-02-06' })];
  assert.deepEqual(renewalRate(five, '2027-02-01', '2027-02-28'), { v: 0.6, n: 5 });
  // a term with nothing recorded and still open is not settled
  assert.equal(renewalRate([...four, t(6, null)], '2027-02-01', '2027-02-28'), null);
});

test('alerts: a payment that looks missed and a term ending, a first name and the kind of thing, never an amount', () => {
  const soon = { ...brian, id: 't4', name: 'Ciara', kind: 'weeks', len: 12, ends_on: '2027-03-18' };
  const a = moneyAlerts([aoife, soon], owedRows([aoife, brian], pays, [sale], d), d);
  assert.deepEqual(
    a.map(x => x.k),
    ['missed', 'missed', 'r14', 'r30'],
  );
  for (const x of a) assert.doesNotMatch(x.words, /[€£$]|\d+[.,]\d/, x.words);
  assert.ok(new Set(a.map(x => x.key)).size === a.length, 'each alert has its own key');
  // a talk with a day to come back to waits until that day
  assert.equal(moneyAlerts([{ ...soon, outcome: 'talk', follow_on: '2027-03-15' }], [], d).length, 0);
  assert.equal(moneyAlerts([{ ...soon, ends_on: '2027-03-01' }], [], d)[0].k, 'over');
});

test('who left, counted by the fixed reasons', () => {
  const gone = [
    { ...brian, id: 'x1', client_ref: 'c1', closed: 'left', ended_on: '2027-02-01', left_why: 'price' },
    { ...brian, id: 'x2', client_ref: 'c2', closed: 'left', ended_on: '2027-03-01', left_why: 'price' },
    { ...brian, id: 'x3', client_ref: 'c3', closed: 'left', ended_on: '2027-03-02', left_why: 'goal' },
    { ...brian, id: 'x4', client_ref: 'c3', closed: 'changed', ended_on: '2027-02-02' },
  ];
  const rows = leftRows(gone);
  assert.deepEqual(
    rows.map(t => t.id),
    ['x3', 'x2', 'x1'],
  );
  assert.deepEqual(leftCounts(rows), [
    ['price', 'Price', 2],
    ['goal', 'Reached their goal', 1],
  ]);
});

test('by client: what each pays a month now, what came in, and what is owed', () => {
  const rows = byClient([aoife, brian], pays, owedRows([aoife, brian], pays, [sale], d), d);
  const b = rows.find(r => r.ref === 'b');
  assert.deepEqual([b.month, b.paid, b.out, b.missed], [{ EUR: 100 }, { EUR: 100 }, { EUR: 100 }, true]);
});

test('a won sale’s term: the offer’s own fee, else a sale paid in one go, else only the length', () => {
  assert.deepEqual(saleTerm({ months: 3, fee: 150, every: 'month' }, { value: 450 }), {
    fee: '150',
    every: 'month',
    len: '3',
  });
  assert.deepEqual(saleTerm({ months: 6 }, { value: 900, plan: { inst: [{ id: 'x' }] } }), {
    fee: '900',
    every: 'full',
    len: '6',
  });
  assert.deepEqual(
    saleTerm({ months: 3, inst: 3 }, { value: 900, plan: { dep: { amount: 100 }, inst: [{}, {}] } }),
    { fee: '', every: 'month', len: '3' },
    'nothing is worked out from instalments',
  );
  assert.equal(saleTerm({ months: 4 }, { value: 100 }).len, '', 'only 3, 6 or 12 months are offered');
});

test('the export: one row a payment or term, and a cell a spreadsheet would run is kept as text', () => {
  const p = ledgerCsv(
    [
      { paid_on: d, amount: -50, kind: 'fee', how: 'bank', note: '=HYPERLINK("x")', currency: 'EUR' },
      { paid_on: d, amount: 120, kind: 'fee', src: 'stripe', currency: 'GBP' },
    ],
    () => 'Aoife, B',
  ).split('\r\n');
  assert.equal(p[0], 'Date,Who,For,Amount,Currency,How,Reference,Note,Source');
  assert.equal(p[1], `${d},"Aoife, B",Fee,-50.00,EUR,Bank transfer,,"'=HYPERLINK(""x"")",Typed in`);
  assert.match(p[2], /,Stripe,,,From Stripe$/);
  const t = termsCsv([
    { ...aoife, outcome: 'renewed' },
    { ...brian, closed: 'left', ended_on: d, left_why: 'time' },
  ]);
  assert.match(t, /Aoife,2027-01-01,3 months,2027-04-01,400.00,EUR,Every month,,,Renewed,/);
  assert.match(t, /Brian,2027-02-01,Rolling,,100.00,EUR,Every month,2027-03-10,Left,,Time/);
  assert.ok(plusDays(d, 0) === d);
});

test('B1: a client is sent dates only, the fee only when shown, and nothing with the switch off', async () => {
  const { termForClient, termLines } = await import('../src/app/terms.js');
  const t = {
    id: 't',
    client_ref: 'r',
    starts_on: '2026-11-01',
    kind: 'months',
    len: 3,
    ends_on: '2027-02-01',
    every: 'month',
    fee: 150,
    currency: 'EUR',
    note: 'private',
  };
  assert.deepEqual(termForClient(t, null), { on: 0 });
  assert.deepEqual(termForClient(t, { on: 0, fee: 1 }), { on: 0 });
  const p = termForClient(t, { on: 1 });
  assert.equal(p.fee, undefined, 'no fee unless the coach shows it');
  assert.equal(p.note, undefined);
  assert.equal(p.id, undefined);
  assert.equal(termForClient(t, { on: 1, fee: 1 }).fee, 150);
  assert.deepEqual(termForClient({ ...t, ended_on: '2026-12-01' }, { on: 1 }), { on: 1, none: 1 });
  assert.deepEqual(termForClient(null, { on: 1 }), { on: 1, none: 1 });
  // the client's lines: no amount inside the phone apps, nothing for an empty part
  const withFee = termForClient(t, { on: 1, fee: 1 });
  assert.ok(termLines(withFee, '2026-12-15', true).some(l => l.k === 'Fee'));
  assert.ok(!termLines(withFee, '2026-12-15', false).some(l => l.k === 'Fee' || /150|€/.test(l.v)));
  assert.deepEqual(termLines({ on: 1, none: 1 }, '2026-12-15', true), []);
  assert.deepEqual(termLines({ on: 0 }, '2026-12-15', true), []);
  assert.deepEqual(termLines(undefined, '2026-12-15', true), []);
  assert.equal(termLines(p, '2027-03-01', true).find(l => l.k === 'Ended').v, '2027-02-01');
  const roll = termForClient({ ...t, kind: 'rolling', len: null, ends_on: null }, { on: 1 });
  assert.equal(termLines(roll, '2026-12-15', true)[1].k, 'Runs');
});

import { packClean, packState, packUse, packUndo, packRenew, packForClient } from '../src/app/business.js';

test('B3: a pack counts down by dated uses, runs out on its day, renews like the last, and the client never gets the price', () => {
  assert.equal(packClean(null), null);
  assert.deepEqual(packClean({ of: 10, used: 3 }), { of: 10, used: 3, log: [] }, 'an older pack still reads');
  let pk = packClean({ of: 3, used: 0, exp: '2027-02-10', from: '2027-01-10', price: 240, cur: 'EUR' });
  pk = packUse(pk, '2027-01-12');
  pk = packUse(pk, '2027-01-19');
  assert.deepEqual(pk.log, ['2027-01-12', '2027-01-19']);
  let st = packState(pk, '2027-01-20');
  assert.equal(st.left, 1);
  assert.equal(st.low, true);
  assert.equal(st.renew, false);
  assert.equal(st.soon, false, 'more than 14 days left');
  assert.equal(packState(pk, '2027-01-30').soon, true);
  assert.equal(packState(pk, '2027-02-11').expired, true);
  assert.equal(packState(pk, '2027-02-11').renew, true);
  pk = packUndo(pk);
  assert.deepEqual(pk.log, ['2027-01-12']);
  pk = packUse(packUse(pk, '2027-01-26'), '2027-01-27');
  assert.equal(packUse(pk, '2027-01-28').used, 3, 'never past the count');
  assert.equal(packState(pk, '2027-01-28').renew, true);
  const nw = packRenew(pk, '2027-01-28', 31);
  assert.deepEqual([nw.used, nw.log.length, nw.from, nw.exp, nw.price], [0, 0, '2027-01-28', '2027-02-28', 240]);
  assert.equal(packRenew(pk, '2027-01-28', 0).exp, undefined, 'no last day when the last had none');
  const cl = packForClient(pk);
  assert.deepEqual(cl, { of: 3, used: 3, exp: '2027-02-10' });
  assert.equal(JSON.stringify(cl).includes('240'), false);
  assert.equal(packClean({ of: 5, exp: 'soon' }).exp, undefined, 'a day that is not a date is dropped');
});

import { byOffer } from '../src/app/terms.js';

test("B4: by offer names each by Sales' list, puts the rest under No package, and the rows add up to the whole", () => {
  const offers = [
    { id: 'o12wk', n: '12 weeks of coaching' },
    { id: 'omon', n: 'Monthly' },
  ];
  const d = '2027-03-01',
    T = (ref, o, fee, extra = {}) => ({
      client_ref: ref,
      starts_on: '2027-01-01',
      kind: 'rolling',
      fee,
      every: 'month',
      currency: 'EUR',
      offer_id: o,
      ...extra,
    });
  const terms = [
    T('a', 'o12wk', 400),
    T('b', 'o12wk', 300),
    T('c', 'omon', 150),
    T('d', 'gone', 100),
    T('e', null, 50),
    T('f', 'omon', 150, { ended_on: '2027-02-01' }),
  ];
  const rows = byOffer(terms, offers, d, '2026-03-01', d);
  assert.deepEqual(
    rows.map(r => [r.n, r.clients, r.month.EUR]),
    [
      ['12 weeks of coaching', 2, 700],
      ['Monthly', 1, 150],
      ['No package', 2, 150],
    ],
  );
  assert.equal(
    rows.reduce((a, r) => a + r.clients, 0),
    5,
  );
  // renamed in Sales: the same id, the new name
  assert.equal(byOffer(terms, [{ id: 'o12wk', n: 'Twelve weeks' }], d, d, d)[0].n, 'Twelve weeks');
  assert.equal(rows[0].rate, null, 'no rate under five');
});

test('B7: a pause closes the fee today, starting again opens the next term and moves a fixed end by the days away', () => {
  const fixed = {
    id: 'f1',
    client_ref: 'r1',
    name: 'Aoife',
    starts_on: '2027-02-01',
    kind: 'months',
    len: 3,
    ends_on: '2027-05-01',
    fee: 400,
    currency: 'EUR',
    every: 'month',
    offer_id: 'o12wk',
  };
  const full = { ...fixed, id: 'f2', client_ref: 'r2', every: 'full' };
  assert.equal(canPause(fixed, d), true);
  assert.equal(canPause(full, d), false, 'a fee paid in full is never paused');
  assert.equal(canPause({ ...fixed, ends_on: '2027-03-01' }, d), false, 'a term already over');
  assert.deepEqual(termPause([full], 'f2', d), { ok: false, err: 'full' });
  const p = termPause([fixed], 'f1', '2027-03-01');
  assert.ok(p.ok);
  const paused = p.terms[0];
  assert.equal(paused.closed, 'paused');
  assert.equal(paused.ended_on, '2027-03-01');
  assert.equal(pausedTerm(p.terms), paused);
  assert.equal(currentTerm(p.terms, d), null, 'no open term while paused');
  assert.equal(pauseDays(paused, d), 9);
  const r = termResume(p.terms, 'f1', true, d);
  assert.ok(r.ok);
  assert.equal(r.next.starts_on, d);
  assert.equal(r.next.ends_on, '2027-05-10', 'moved by the nine days paused');
  assert.equal(r.next.offer_id, 'o12wk');
  assert.equal(pausedTerm(r.terms), null);
  assert.equal(r.terms.find(t => t.id === 'f1').next_id, r.next.id);
  const kept = termResume(p.terms, 'f1', false, d);
  assert.ok(kept.ok && kept.next.ends_on === '2027-05-01', 'without moving, the end stays');
  assert.deepEqual(termResume(r.terms, 'f1', true, d), { ok: false, err: 'not_paused' });
  // by client: a paused fee is said, and is not a client who left
  const row = byClient(p.terms, [], [], d)[0];
  assert.equal(row.paused, true);
  assert.equal(row.left, false);
});

test('B6: an agreement template fills its fields, leaves one with nothing to fill it named, and keeps five', async () => {
  const { agrFill, agrTpls, agrTplClean, AGR_TPL_MAX } = await import('../src/app/business.js');
  const text = 'I, {name}, agree to coaching from {start} to {end} at {fee}. {other} stays as the coach wrote it.';
  const f = agrFill(text, { name: 'Aoife Byrne', start: '1 March 2027', end: '', fee: '€400 a month' });
  assert.equal(
    f.text,
    'I, Aoife Byrne, agree to coaching from 1 March 2027 to {end} at €400 a month. {other} stays as the coach wrote it.',
  );
  assert.deepEqual(f.left, ['end'], 'a rolling term has no end: the coach fills it in by hand');
  assert.deepEqual(agrFill(text, {}).left.sort(), ['end', 'fee', 'name', 'start']);
  assert.equal(agrTplClean({ id: 'a1', n: 'Short', text: 'too short' }), null);
  const many = Array.from({ length: 8 }, (_, i) => ({ id: 'a' + i, n: 'T' + i, text: 'x'.repeat(50) }));
  assert.equal(agrTpls(many).length, AGR_TPL_MAX);
});

test('B2: the renewal words are offered from 30 days before a fixed end until two weeks after, never on a rolling term', async () => {
  const { renewAsk, RENEW_SAY } = await import('../src/app/terms.js');
  const part = { on: 1, starts_on: '2027-01-01', kind: 'weeks', len: 12, ends_on: '2027-03-26' };
  assert.equal(renewAsk(part, '2027-02-20'), false, '34 days out');
  assert.equal(renewAsk(part, '2027-02-24'), true, '30 days out');
  assert.equal(renewAsk(part, '2027-04-09'), true, 'two weeks after');
  assert.equal(renewAsk(part, '2027-04-10'), false);
  assert.equal(renewAsk({ ...part, kind: 'rolling', ends_on: null }, '2027-03-20'), false);
  assert.equal(renewAsk({ on: 0 }, '2027-03-20'), false, 'not shown their term: nothing offered');
  for (const [, , words] of RENEW_SAY) assert.doesNotMatch(words, /€|£|\d/, 'no price in the words');
});
