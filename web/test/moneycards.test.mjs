// Money, wave C (moneycards.js): card payments live only on Stripe's answer, what can be asked for, giving back,
// who is at risk, what Ember AI is told for a renewal draft and its check, and the receipt for a typed payment.
//   cd web && npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cardsLive,
  askTermOk,
  askPartOk,
  askName,
  canGiveBack,
  giveBackCents,
  atRisk,
  RISK,
  renewVars,
  renewalDraftCheck,
  receiptPdf,
  receiptNo,
} from '../src/app/moneycards.js';

test('card payments are live only when Stripe says so and the switch lets the coach in', () => {
  assert.equal(cardsLive(null), false);
  assert.equal(cardsLive({ set_up: true, connect: false, connected: true, ready: true }), false);
  assert.equal(cardsLive({ set_up: true, connect: true, connected: true, ready: false }), false);
  assert.equal(cardsLive({ set_up: false, connect: true, connected: true, ready: true }), false);
  assert.equal(cardsLive({ set_up: true, connect: true, connected: true, ready: true }), true);
});

test('a term can be asked for only with a fee, in euro or sterling, within bounds, while open', () => {
  assert.equal(askTermOk(null).ok, false);
  assert.equal(askTermOk({ fee: 0, currency: 'EUR' }).ok, false);
  assert.equal(askTermOk({ fee: 120, currency: 'USD' }).ok, false);
  assert.equal(askTermOk({ fee: 9000, currency: 'EUR' }).ok, false);
  assert.equal(askTermOk({ fee: 120, currency: 'EUR', closed: 'left' }).ok, false);
  assert.equal(askTermOk({ fee: 120, currency: 'gbp' }).ok, true);
  assert.equal(askPartOk({ k: 'part', left: 150, currency: 'EUR' }), true);
  assert.equal(askPartOk({ k: 'part', lft: 0.5, currency: 'EUR' }), false);
  assert.equal(askPartOk({ k: 'fee', left: 150, currency: 'EUR' }), false);
  assert.equal(askName('term'), 'Coaching');
  assert.equal(askName('part', { ref: 'dep' }), 'Deposit');
  assert.equal(askName('part', { ref: 'i2', i: 2, of: 3 }), 'Payment 2 of 3');
});

test('only a payment Stripe took is given back, never a refund or a typed payment, and never more than was paid', () => {
  assert.equal(canGiveBack({ src: 'stripe', id: 'pi_1', amount: 99 }, true), true);
  assert.equal(canGiveBack({ src: 'stripe', id: 'pi_1', amount: 99 }, false), false);
  assert.equal(canGiveBack({ src: 'stripe', id: 'refund:ch_1', amount: -99 }, true), false);
  assert.equal(canGiveBack({ src: 'typed', id: 'x', amount: 99 }, true), false);
  assert.equal(giveBackCents('40', 99), 4000);
  assert.equal(giveBackCents('€40.50', 99), 4050);
  assert.equal(giveBackCents('100', 99), null);
  assert.equal(giveBackCents('0', 99), null);
  assert.equal(giveBackCents('forty', 99), null);
});

test('who is at risk is counted by rules, most reasons first', () => {
  const d = '2027-03-01',
    rows = atRisk(
      [
        { ref: 'a', name: 'Aoife B', late: true, ends: null, missed: 0, red: false },
        { ref: 'b', name: 'Brian C', late: false, ends: '2027-03-20', missed: 2, red: true },
        { ref: 'c', name: 'Ciara D', late: false, ends: '2027-03-20', missed: 1, red: false },
        { ref: 'e', name: 'Eoin F', late: false, ends: '2027-06-20', missed: 4, red: false },
        { ref: 'g', name: 'Gráinne H', late: false, ends: null, missed: 0, red: false },
      ],
      d,
    );
  assert.deepEqual(
    rows.map(r => [r.ref, r.why]),
    [
      ['b', ['ending', 'red']],
      ['a', ['late']],
    ],
  );
  assert.deepEqual(RISK, { days: 30, missed: 2 });
  // the thresholds can be changed in one place
  assert.equal(
    atRisk([{ ref: 'c', name: 'C', late: false, ends: '2027-03-20', missed: 1, red: false }], d, {
      days: 30,
      missed: 1,
    }).length,
    1,
  );
});

test('a renewal draft is told a first name, weeks and counts, every number listed, never an amount', () => {
  const v = renewVars(
    {
      name: 'Aoife Byrne',
      since: '2026-12-07',
      ends: '2027-03-07',
      parts: ['9 of 12 sessions', '5 of 7 days of food on target'],
    },
    '2027-03-01',
  );
  assert.equal(v.name, 'Aoife');
  assert.equal(v.weeks, '12');
  assert.match(v.ends, /^ends on 7 March 2027$/);
  assert.equal(v.week, '9 of 12 sessions; 5 of 7 days of food on target');
  assert.deepEqual(
    v.nums
      .split(',')
      .map(Number)
      .sort((a, b) => a - b),
    [5, 7, 9, 12, 2027],
  );
  assert.ok(!/surname|Byrne/.test(JSON.stringify(v)));
  const empty = renewVars({ name: '', since: null, ends: null, parts: [] }, '2027-03-01');
  assert.equal(empty.week, 'nothing they share can be counted');
});

test('the renewal check drops money, promises and numbers that were not sent', () => {
  const r = renewalDraftCheck(
    {
      text: 'Hi Aoife, 12 weeks in already. You did 9 of 12 sessions. Renewing is only €99 a month. You will lose 10 kg. Would you like to keep going?',
    },
    [12, 9],
  );
  assert.ok(r);
  assert.ok(!/€|99|10 kg/.test(r.text));
  assert.match(r.text, /keep going/);
  assert.ok(r.left >= 2);
  assert.equal(renewalDraftCheck({ nope: 1 }, []), null);
});

test('a receipt is a one-page PDF with a sound cross-reference table, in Windows-1252', () => {
  const b = receiptPdf({
    coach: 'Cillian (Fit)',
    who: 'Aoife Byrne',
    amount: 120,
    currency: 'EUR',
    on: '2027-02-03',
    what: 'Coaching fee',
    how: 'Bank transfer',
    ref: 'FEB',
    no: receiptNo('3f2a9c1e-77aa-4bbb'),
  });
  const s = Buffer.from(b).toString('latin1');
  assert.ok(s.startsWith('%PDF-1.4\n'));
  assert.ok(s.endsWith('%%EOF\n'));
  assert.match(s, /\(Cillian \\\(Fit\\\)\) Tj/);
  assert.ok(s.includes('\x80120.00'), 'the euro sign is byte 0x80');
  assert.match(s, /not a VAT invoice/);
  assert.match(s, /R-3F2A9C1E/);
  // every object's offset in the table is where that object starts
  const at = Number(s.match(/startxref\n(\d+)/)[1]);
  assert.ok(s.slice(at).startsWith('xref\n0 6\n'));
  const offs = s
    .slice(at)
    .split('\n')
    .slice(3, 8)
    .map(l => Number(l.slice(0, 10)));
  offs.forEach((o, i) => assert.ok(s.slice(o).startsWith(`${i + 1} 0 obj`), 'object ' + (i + 1)));
  const len = Number(s.match(/\/Length (\d+)/)[1]),
    st = s.indexOf('stream\n') + 7;
  assert.equal(s.slice(st + len, st + len + 10), '\nendstream');
  assert.equal(receiptNo(''), 'R-');
});
