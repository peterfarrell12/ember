// Money B5: past payments read from a bank statement or Stripe's export (payimport.js), matched to a client by
// email or exact full name only, with a key that is the same each time the same file is read.
//   cd web && npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPays, matchPays, payColumns, impKey } from '../src/app/payimport.js';

const STRIPE = `id,Description,Created date (UTC),Amount,Amount Refunded,Currency,Status,Customer Email
ch_1,Coaching,2026-11-03 10:12:00,150.00,0.00,eur,Paid,aoife@example.com
ch_2,Coaching,2026-11-04 09:00:00,"1,200.00",0.00,eur,Paid,BRIAN@example.com
ch_3,Coaching,2026-11-05 09:00:00,150.00,0.00,eur,Failed,cara@example.com
ch_4,Coaching,2026-11-06 09:00:00,150.00,150.00,eur,Refunded,cara@example.com`;

const BANK = `Date,Description,Paid out,Paid in
03/11/2026,AOIFE BYRNE,,100.00
04/11/2026,TESCO STORES,42.10,
14/11/2026,Brian Walsh,,100.00
14/11/2026,Brian Walsh,,100.00
15/11/2026,Brian,,100.00`;

test('a Stripe export: paid charges in, failed and refunded said and left out, amounts and currency read', () => {
  const r = readPays(STRIPE, 'GBP');
  assert.equal(r.ok, true);
  assert.deepEqual(
    r.rows.map(x => [x.paid_on, x.amount, x.currency, x.email]),
    [
      ['2026-11-03', 150, 'EUR', 'aoife@example.com'],
      ['2026-11-04', 1200, 'EUR', 'brian@example.com'],
    ],
  );
  assert.deepEqual(
    r.out.map(o => o.why),
    ['Not paid: Failed', 'Not paid: Refunded'],
  );
});

test('a bank statement: money in only, day first, two alike on a day are two payments, the key never changes', () => {
  const r = readPays(BANK);
  assert.equal(r.rows.length, 4);
  assert.deepEqual(r.out, [{ line: 3, why: 'Money going out' }]);
  assert.equal(r.rows[0].paid_on, '2026-11-03');
  assert.equal(r.rows[0].currency, 'EUR');
  assert.notEqual(r.rows[1].key, r.rows[2].key, 'two payments on one day');
  assert.deepEqual(
    readPays(BANK).rows.map(x => x.key),
    r.rows.map(x => x.key),
    'the same file, the same keys',
  );
  assert.match(r.rows[0].key, /^imp:[0-9a-f]{16}$/);
  assert.equal(impKey('a'), impKey('a'));
});

test('matched by email or exact full name only; part of a name, or a name two share, is not matched', () => {
  const people = [
    { ref: 'L1', name: 'Aoife Byrne', email: 'aoife@example.com' },
    { ref: 'L2', name: 'Brian Walsh', email: '' },
    { ref: 'h:3', name: 'Cara Doyle', email: '' },
    { ref: 'h:4', name: 'Cara Doyle', email: '' },
  ];
  const r = readPays(BANK);
  assert.deepEqual(
    matchPays(r.rows, people).map(m => m.ref + ':' + m.by),
    ['L1:name', 'L2:name', 'L2:name', ':'],
  );
  const s = readPays(STRIPE);
  assert.deepEqual(
    matchPays(s.rows, people).map(m => m.ref),
    ['L1', ''],
  );
  assert.equal(matchPays([{ email: '', name: 'Cara Doyle', desc: '' }], people)[0].ref, '', 'shared name');
});

test('a file without a date or an amount heading says what it needs', () => {
  const r = readPays('Name,Notes\nAoife,hi');
  assert.equal(r.ok, false);
  assert.match(r.err, /date column and an amount column/);
  assert.equal(payColumns(['Created date (UTC)', 'Amount']).date, 0);
});
