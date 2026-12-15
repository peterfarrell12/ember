// A client's term and fee, and the money counted from them (terms.js). The same cases as
// supabase/tests/client-terms.sql, so the app's figures for a sample client and the server's money_figures agree.
//   cd web && npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  plusMonths,
  plusDays,
  termEnd,
  monthWorth,
  activeOn,
  dueDates,
  owedOn,
  renewsOn,
  renewBand,
  feeWords,
  termWords,
  amountWords,
  parseAmount,
  cleanTerm,
  cleanPay,
  trmFigures,
  trmMoneyWords,
} from '../src/app/terms.js';

const d = '2026-12-15';

test('months are calendar months, as Postgres adds them', () => {
  assert.equal(plusMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(plusMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(plusMonths('2026-11-15', 3), '2027-02-15');
  assert.equal(plusMonths('2026-03-31', -1), '2026-02-28');
  assert.equal(termEnd('2026-12-01', 'weeks', 12), '2027-02-23');
  assert.equal(termEnd('2026-12-01', 'months', 3), '2027-03-01');
  assert.equal(termEnd('2026-12-01', 'rolling', 3), null);
});

test("a month's worth of each kind of fee", () => {
  const t = (every, fee = 120) => ({ starts_on: '2026-01-01', kind: 'rolling', every, fee });
  assert.equal(monthWorth(t('week', 30)), 130);
  assert.equal(monthWorth(t('4wk', 120)), 130);
  assert.equal(monthWorth(t('month')), 120);
  assert.equal(monthWorth(t('3mo', 300)), 100);
  assert.equal(monthWorth(t('6mo', 600)), 100);
  assert.equal(monthWorth(t('12mo', 1200)), 100);
  // paid in full: the price over the term's months of days
  const full = { starts_on: '2026-11-25', ends_on: '2026-12-23', kind: 'weeks', len: 4, every: 'full', fee: 200 };
  assert.equal(monthWorth(full), 200 / ((28 * 12) / 365));
  assert.equal(monthWorth({ ...full, fee: null }), 0);
});

test('a fee counts from its start until it closed; paid in full only while the term runs', () => {
  const t = { starts_on: '2026-11-05', kind: 'rolling', every: 'month', fee: 100 };
  assert.ok(activeOn(t, d));
  assert.ok(!activeOn(t, '2026-11-04'));
  assert.ok(!activeOn({ ...t, ended_on: d, closed: 'left' }, d));
  assert.ok(activeOn({ ...t, ended_on: '2026-12-16', closed: 'left' }, d));
  assert.ok(!activeOn({ ...t, fee: 0 }, d));
  const full = { starts_on: '2026-11-01', ends_on: d, kind: 'months', len: 1, every: 'full', fee: 90 };
  assert.ok(!activeOn(full, d));
  // a recurring fixed term past its end with nothing recorded still counts
  assert.ok(activeOn({ ...full, every: 'month' }, d));
});

test('the days a fee fell due, and what is owed and missed', () => {
  // the SQL test's business, on 15 December 2026
  const aoife = { id: 'a', starts_on: plusDays(d, -40), kind: 'rolling', every: 'month', fee: 100 },
    eoin = {
      id: 'e',
      starts_on: plusDays(d, -14),
      kind: 'weeks',
      len: 12,
      ends_on: plusDays(d, 70),
      every: 'week',
      fee: 30,
    },
    fiona = {
      id: 'f',
      starts_on: plusDays(d, -20),
      kind: 'weeks',
      len: 4,
      ends_on: plusDays(d, 8),
      every: 'full',
      fee: 200,
    };
  assert.deepEqual(dueDates(aoife, d), ['2026-11-05', '2026-12-05']);
  assert.deepEqual(dueDates(eoin, d), [plusDays(d, -14), plusDays(d, -7), d]);
  assert.deepEqual(dueDates(fiona, d), [plusDays(d, -20)]);
  assert.deepEqual(owedOn(aoife, 100, d), { due: 2, unpaid: ['2026-12-05'], out: 100, missed: 100, missedN: 1 });
  const e = owedOn(eoin, 0, d);
  assert.equal(e.out, 90);
  assert.equal(e.missed, 60); // today's and nothing within 3 days is not missed yet
  assert.equal(owedOn(fiona, 200, d).out, 0);
  // a payment early covers the next period
  assert.equal(owedOn(aoife, 200, d).out, 0);
  // counted in money: a part payment takes off what it paid, and a refund puts it back
  assert.equal(owedOn(aoife, 150, d).out, 50);
  assert.equal(owedOn(aoife, 150, d).missed, 50);
  assert.equal(owedOn(aoife, 100 - 50, d).out, 150);
  assert.equal(owedOn({ ...aoife, fee: 250 }, 100, d).out, 400);
  // a closed term stops falling due the day it closed
  assert.deepEqual(dueDates({ ...aoife, ended_on: '2026-12-05', closed: 'left' }, d), ['2026-11-05']);
});

test('when a term renews, and how near its end is', () => {
  const roll = { starts_on: '2026-11-05', kind: 'rolling', every: 'month', fee: 100 };
  assert.equal(renewsOn(roll, d), '2027-01-05');
  assert.equal(renewsOn({ ...roll, fee: null }, d), null);
  const fixed = { starts_on: '2026-11-20', kind: 'weeks', len: 4, ends_on: '2026-12-18', every: 'full', fee: 200 };
  assert.equal(renewsOn(fixed, d), '2026-12-18');
  assert.equal(renewBand(fixed, d), '7');
  assert.equal(renewBand({ ...fixed, ends_on: '2026-12-29' }, d), '14');
  assert.equal(renewBand({ ...fixed, ends_on: '2027-01-14' }, d), '30');
  assert.equal(renewBand({ ...fixed, ends_on: '2027-01-15' }, d), '');
  assert.equal(renewBand({ ...fixed, ends_on: '2026-12-14' }, d), 'over');
  assert.equal(renewBand({ ...fixed, outcome: 'renewed' }, d), '');
  assert.equal(renewBand({ ...fixed, outcome: 'talk' }, d), '7');
  assert.equal(renewBand(roll, d), '');
});

test('amounts and terms in words', () => {
  assert.equal(amountWords(150), '€150');
  assert.equal(amountWords(45.5, 'EUR'), '€45.50');
  assert.equal(amountWords(1200, 'GBP'), '£1,200');
  assert.equal(amountWords(-20), '−€20');
  assert.equal(amountWords(80, 'AED'), '80 AED');
  assert.equal(parseAmount('€1,200'), 1200);
  assert.equal(parseAmount('45,50'), 45.5);
  assert.ok(Number.isNaN(parseAmount('lots')));
  assert.equal(feeWords({ starts_on: d, kind: 'rolling', fee: 150, every: 'month' }), '€150 a month');
  assert.equal(feeWords({ starts_on: d, kind: 'weeks', fee: 30, every: 'week', currency: 'GBP' }), '£30 a week');
  assert.equal(feeWords({ starts_on: d, kind: 'weeks', fee: 450, every: 'full' }), '€450 paid in full');
  assert.equal(feeWords({ starts_on: d, kind: 'rolling', fee: null }), '');
  assert.equal(termWords({ starts_on: d, kind: 'rolling' }), 'Rolling from ' + d);
  assert.equal(
    termWords({ starts_on: '2026-12-01', kind: 'weeks', len: 12, ends_on: '2027-02-23' }),
    '12 weeks, 2026-12-01 to 2027-02-23',
  );
  assert.equal(trmMoneyWords({ GBP: 90, EUR: 1200 }), '€1,200 and £90');
  assert.equal(trmMoneyWords({}), '');
});

test('what the coach typed is checked before it is saved', () => {
  const ok = cleanTerm({ kind: 'weeks', len: '12', fee: '€150', every: 'month', starts_on: '2026-12-01' }, d);
  assert.ok(ok.ok);
  assert.deepEqual(ok.p, {
    starts_on: '2026-12-01',
    kind: 'weeks',
    len: 12,
    ends_on: '2027-02-23',
    fee: 150,
    currency: 'EUR',
    every: 'month',
    note: '',
  });
  assert.equal(cleanTerm({ kind: 'weeks', len: '' }, d).ok, false);
  assert.equal(cleanTerm({ kind: 'rolling', every: 'full' }, d).ok, false);
  assert.equal(cleanTerm({ kind: 'rolling', fee: 'lots' }, d).ok, false);
  // no fee is allowed: the client is then in no recurring figure
  assert.equal(cleanTerm({ kind: 'rolling', fee: '' }, d).p.fee, null);
  assert.equal(cleanPay({ amount: '100', paid_on: '2027-01-01' }, d).ok, false);
  assert.equal(cleanPay({ amount: '' }, d).ok, false);
  assert.deepEqual(cleanPay({ amount: '€100', how: 'bank', kind: 'fee' }, d).p, {
    amount: 100,
    paid_on: d,
    kind: 'fee',
    currency: 'EUR',
    how: 'bank',
    ref: '',
    note: '',
  });
});

test('the figures, as money_figures counts them', () => {
  const t1 = {
      id: 't1',
      client_ref: 'L1',
      starts_on: plusDays(d, -40),
      kind: 'rolling',
      every: 'month',
      fee: 100,
      currency: 'EUR',
    },
    t2 = {
      id: 't2',
      client_ref: 'h:abc',
      starts_on: plusDays(d, -14),
      kind: 'weeks',
      len: 12,
      ends_on: plusDays(d, 70),
      every: 'week',
      fee: 30,
      currency: 'EUR',
    },
    t3s = plusDays(d, -30),
    t3 = {
      id: 't3',
      client_ref: 'L2',
      starts_on: t3s,
      kind: 'months',
      len: 3,
      ends_on: plusMonths(t3s, 3),
      every: 'full',
      fee: 450,
      currency: 'EUR',
    },
    t4 = {
      id: 't4',
      client_ref: 'h:due',
      starts_on: plusDays(d, -20),
      kind: 'weeks',
      len: 4,
      ends_on: plusDays(d, 8),
      every: 'full',
      fee: 200,
      currency: 'EUR',
    },
    pays = [
      { term_id: 't1', kind: 'fee', amount: 100, paid_on: plusDays(d, -40), currency: 'EUR' },
      { term_id: 't3', kind: 'fee', amount: 450, paid_on: plusDays(d, -29), currency: 'EUR' },
      { client_ref: 'h:abc', kind: 'pack', amount: 60, paid_on: d, currency: 'EUR' },
    ];
  const f = trmFigures([t1, t2, t3, t4], pays, plusDays(d, -60), d, d);
  const mrr =
    100 + 130 + 450 / ((((Date.parse(t3.ends_on) - Date.parse(t3s)) / 864e5) * 12) / 365) + 200 / ((28 * 12) / 365);
  assert.equal(f.mrr.EUR, Math.round(mrr * 100) / 100);
  assert.equal(f.paying, 4);
  assert.equal(f.due30, 1);
  assert.equal(f.cash.EUR, 610);
  assert.equal(f.out.EUR, 100 + 90 + 200);
  assert.equal(f.missed.EUR, 100 + 60 + 200);
  // currencies are never added together
  const g = trmFigures([{ ...t1, currency: 'GBP' }, t2], [], d, d, d);
  assert.deepEqual(Object.keys(g.mrr).sort(), ['EUR', 'GBP']);
});
