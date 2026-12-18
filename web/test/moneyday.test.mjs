// Money, round two (moneyday.js): what is switched on, This month, Coming in, the coach's payment details, and the
// client's next payment and "I've paid". No amount in a reminder, a message or a part sent to a client.
//   cd web && npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  monthEnd,
  payHowClean,
  payHowBadUrl,
  remindWords,
  monthRows,
  tickPlan,
  comingIn,
  nextDueOf,
  payForOf,
  PAID_REF,
  paidWords,
  saysPaid,
  moneyLive,
  CARDS_NOT_OPEN,
} from '../src/app/moneyday.js';
import { termForClient } from '../src/app/terms.js';

test('the month ends on its last day, leap years too', () => {
  assert.equal(monthEnd('2026-12-18'), '2026-12-31');
  assert.equal(monthEnd('2027-02-03'), '2027-02-28');
  assert.equal(monthEnd('2028-02-03'), '2028-02-29');
});

test('payment details keep the words, take only an https link, and are nothing when empty', () => {
  assert.equal(payHowClean(null), null);
  assert.equal(payHowClean({ t: '   ', url: '' }), null);
  assert.deepEqual(payHowClean({ t: ' IBAN IE12 3456 ', url: 'http://x.ie' }), { t: 'IBAN IE12 3456', url: '' });
  assert.deepEqual(payHowClean({ url: 'https://revolut.me/coach' }), { t: '', url: 'https://revolut.me/coach' });
  assert.equal(payHowClean({ url: 'javascript:alert(1)' }), null);
  assert.equal(payHowClean({ t: 'x'.repeat(500) }).t.length, 300);
  assert.ok(payHowBadUrl('http://x.ie'));
  assert.ok(!payHowBadUrl(''));
  assert.ok(!payHowBadUrl('https://x.ie/pay'));
});

test('a reminder starts from the first name, carries the details where set, and never an amount', () => {
  const plain = remindWords('Aoife', null);
  assert.match(plain, /^Hi Aoife,/);
  assert.ok(!/pay me here/.test(plain));
  const w = remindWords('Aoife', { t: 'Revolut @coach', url: 'https://revolut.me/coach' });
  assert.match(w, /You can pay me here:\nRevolut @coach\nhttps:\/\/revolut\.me\/coach$/);
  assert.ok(!/€|\d{2,}/.test(remindWords('Aoife', { t: '', url: '' })));
});

const ahead = [
  {
    k: 'fee',
    id: 't1',
    client_ref: 'l1',
    name: 'Aoife Byrne',
    due: '2026-12-01',
    amount: 150,
    left: 300,
    currency: 'EUR',
  },
  {
    k: 'fee',
    id: 't2',
    client_ref: 'h:2',
    name: 'Brian Lee',
    due: '2026-12-28',
    amount: 100,
    left: 100,
    currency: 'EUR',
  },
  {
    k: 'part',
    id: 's1',
    lead: 'ld',
    client_ref: null,
    name: 'Ciara',
    ref: 'i2',
    due: '2026-12-20',
    amount: 200,
    left: 50,
  },
  { k: 'fee', id: 't3', client_ref: 'l3', name: 'Dan', due: '2027-01-05', amount: 90, left: 90, currency: 'GBP' },
  { k: 'fee', id: 't4', client_ref: 'l4', name: 'Eve', due: '2026-12-10', amount: 80, left: 0, currency: 'EUR' },
];

test('This month: owed now or due before the month is out, one period a tick, never on a day to come', () => {
  const rows = monthRows(ahead, '2026-12-18');
  assert.deepEqual(
    rows.map(r => r.id),
    ['t1', 's1', 't2'],
    'January and nothing left are not in it',
  );
  const a = rows[0];
  assert.equal(a.take, 150, 'one period, not the whole of what is owed');
  assert.ok(a.late, 'due the 1st: past the missed line');
  assert.equal(a.on, '2026-12-01');
  const c = rows.find(r => r.id === 's1');
  assert.equal(c.take, 50, 'what is left of a part');
  assert.ok(c.soon && c.on === '2026-12-18', 'a day to come is logged today');
  assert.equal(c.currency, 'EUR');
  assert.equal(new Set(rows.map(r => r.key)).size, 3);
});

test('a tick is a fee on the term, or a plan part on its sale for a lead who is not a client yet', () => {
  const rows = monthRows(ahead, '2026-12-18');
  const fee = tickPlan(rows[0], 'due', '2026-12-18', 'revolut');
  assert.equal(fee.fn, 'money_pay_put');
  assert.deepEqual(fee.args.p, {
    amount: 150,
    currency: 'EUR',
    paid_on: '2026-12-01',
    kind: 'fee',
    how: 'revolut',
    term_id: 't1',
    client_ref: 'l1',
    note: 'Ticked off in This month',
  });
  assert.equal(tickPlan(rows[0], 'today', '2026-12-18').args.p.paid_on, '2026-12-18');
  const part = tickPlan(
    rows.find(r => r.id === 's1'),
    'due',
    '2026-12-18',
  );
  assert.equal(part.fn, 'sales_pay_put');
  assert.deepEqual(part.args, { p_sale: 's1', p: { amount: 50, on: '2026-12-18', ref: 'i2', how: 'bank' } });
});

test('Coming in: the next 30 days by week, paid-ahead taken off, a sale plan not counted twice', () => {
  const terms = [
    { id: 't1', name: 'Aoife', fee: 100, every: 'week', starts_on: '2026-12-01', currency: 'EUR' },
    { id: 't2', name: 'Brian', fee: 300, every: 'month', starts_on: '2026-11-25', currency: 'GBP' },
    { id: 't3', name: 'Ciara', fee: 50, every: 'month', starts_on: '2026-12-01', sale_id: 's1', currency: 'EUR' },
    { id: 't4', name: 'Ended', fee: 50, every: 'month', starts_on: '2026-10-01', ended_on: '2026-12-01' },
    { id: 't5', name: 'Free', fee: 0, every: 'month', starts_on: '2026-12-01' },
  ];
  // Aoife paid three weeks: the three falls due so far and the next one
  const pays = [{ term_id: 't1', kind: 'fee', amount: 400, currency: 'EUR' }];
  const sched = [{ k: 'part', id: 's1', name: 'Ciara', due: '2027-01-02', amount: 200, left: 200, currency: 'EUR' }];
  const c = comingIn(terms, pays, sched, '2026-12-18', 30);
  const by = n => c.weeks.flatMap(w => w.rows).filter(r => r.name === n);
  assert.deepEqual(
    by('Aoife').map(r => r.due),
    ['2026-12-29', '2027-01-05', '2027-01-12'],
    'the 22nd is paid ahead',
  );
  assert.deepEqual(
    by('Brian').map(r => [r.due, r.currency]),
    [['2026-12-25', 'GBP']],
  );
  assert.deepEqual(
    by('Ciara').map(r => [r.due, r.k]),
    [['2027-01-02', 'part']],
    'the fee waits until the plan ends',
  );
  assert.equal(by('Ended').length + by('Free').length, 0);
  assert.equal(c.sum.EUR, 500);
  assert.equal(c.sum.GBP, 300);
  assert.equal(c.weeks.length, 5);
  assert.equal(c.weeks[0].from, '2026-12-19');
  assert.equal(c.weeks[4].to, '2027-01-17');
});

test('a client is told a fee falls due, never its amount, and the details only where the coach ticked them', () => {
  const t = { starts_on: '2026-11-03', kind: 'rolling', every: 'month', fee: 120, currency: 'EUR' };
  const p = termForClient(t, { on: 1 }, { t: 'IBAN', url: 'https://x.ie' });
  assert.equal(p.due, 1);
  assert.equal(p.fee, undefined);
  assert.equal(p.how, undefined, 'not unless shown');
  const q = termForClient(t, { on: 1 }, { t: 'IBAN', url: 'http://bad', show: 1 });
  assert.deepEqual(q.how, { t: 'IBAN', url: '' });
  assert.equal(termForClient({ ...t, every: 'full' }, { on: 1 }).due, undefined, 'paid in full: nothing falls due');
  assert.equal(termForClient({ ...t, fee: 0 }, { on: 1 }).due, undefined);
  assert.equal(nextDueOf(p, '2026-12-18'), '2027-01-03');
  assert.equal(nextDueOf({ ...p, due: 0 }, '2026-12-18'), '');
  assert.equal(payForOf(p, '2026-12-18'), '2026-12-03');
  assert.equal(payForOf(p, '2026-12-28'), '2027-01-03', 'a week early counts as the next');
  assert.equal(payForOf(p, '2026-10-01'), '');
  const fixed = { ...p, kind: 'months', ends_on: '2027-01-03' };
  assert.equal(nextDueOf(fixed, '2026-12-18'), '', 'nothing falls due on or after the end');
});

test('"I\'ve paid" is a message about their coaching with no amount, and the coach is told until something is logged', () => {
  assert.deepEqual(PAID_REF('2026-12-03'), { k: 'term', id: 'paid', d: '2026-12-03' });
  assert.equal(PAID_REF('bad').d, '');
  assert.equal(paidWords('3 Dec'), "I've paid for 3 Dec.");
  const ts = Date.parse('2026-12-17T10:00:00Z');
  const th = [
    { id: 'a', f: 'u', ts: ts - 9e8, ref: { k: 'term', id: 'paid', d: '2026-11-03' } },
    { id: 'b', f: 'u', ts, ref: { k: 'term', id: 'paid', d: '2026-12-03' } },
    { id: 'c', f: 'c', ts: ts + 1, ref: { k: 'term', id: 'paid' } },
    { id: 'd', f: 'u', ts: ts + 2, ref: { k: 'term', id: 'term' } },
  ];
  assert.deepEqual(saysPaid(th, '2026-12-01', ''), { id: 'b', ts, d: '2026-12-03' });
  assert.equal(saysPaid(th, '2026-12-17', ''), null, 'logged that day or later');
  assert.equal(saysPaid(th, '', 'b'), null, 'put aside');
  assert.equal(saysPaid([], '', ''), null);
  // ticked off in This month on its own due day, before the message: still cleared (Hawkeye's P1)
  assert.equal(saysPaid(th, '2026-12-03', ''), null, 'dated on the day it was for');
  assert.ok(saysPaid(th, '2026-12-02', ''), 'dated before the day it was for, logged before: still shown');
  assert.equal(saysPaid(th, '2026-12-02', '', ts + 5000), null, 'logged after the message was sent');
});

test('the strip says Live for card payments only on Stripe’s word, and never promises a date', () => {
  const w = f =>
    Object.fromEntries(moneyLive({ asked: true, how: null, shown: 0, clients: 0, ...f }).map(r => [r.k, r.w]));
  assert.equal(w({ srv: null }).cards, 'Not open yet');
  assert.equal(w({ srv: { set_up: true, connect: false } }).cards, 'Not open yet');
  assert.equal(w({ srv: { set_up: true, connected: false } }).cards, 'Not connected');
  assert.equal(w({ srv: { set_up: true, connected: true, ready: false } }).cards, 'Finish in Stripe');
  assert.equal(w({ srv: { set_up: true, connected: true, ready: true } }).cards, 'Live');
  assert.equal(w({ asked: false, srv: null }).cards, 'Checking');
  assert.equal(w({ srv: null }).typed, 'Live');
  assert.equal(w({ srv: null, how: { t: 'IBAN' } }).how, 'Set');
  assert.equal(w({ srv: null }).how, 'Not set');
  assert.equal(w({ srv: null, shown: 2, clients: 5 }).shown, '2 of 5');
  assert.ok(!/\d{4}|January|February|soon/i.test(CARDS_NOT_OPEN));
});
