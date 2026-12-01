// The words and sums that go with money.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  payResult,
  money,
  toMinor,
  termsWords,
  offerProblem,
  income,
  incomeWords,
  stillPaying,
} from '../src/app/pay.js';

test("coming back from one of Stripe's pages is read from the web address or the phone app link, and nothing else", () => {
  assert.equal(payResult('https://ember.example/#pay=connected'), 'connected');
  assert.equal(payResult('ie.ember.app://pay?result=subscribed'), 'subscribed');
  assert.equal(payResult('#pay=again'), 'again');
  assert.equal(payResult('ie.ember.app://strava?result=connected'), null);
  assert.equal(payResult('ie.ember.app://whoop?result=ok'), null);
  assert.equal(payResult('#pay=paid'), null, 'no address can say that somebody has paid');
  assert.equal(payResult(''), null);
});

test('amounts are written the way people write them', () => {
  assert.equal(money(12000, 'eur'), '€120');
  assert.equal(money(4550, 'gbp'), '£45.50');
  assert.equal(money(120005, 'eur'), '€1,200.05');
  assert.equal(money(-9000, 'gbp'), '-£90');
  assert.equal(money(0, 'eur'), '€0');
  assert.equal(money(500, 'usd'), 'USD 5');
});

test('a typed price becomes cents or pence, and anything that is not a price is refused', () => {
  assert.equal(toMinor('120'), 12000);
  assert.equal(toMinor('45.50'), 4550);
  assert.equal(toMinor(' €1,200 '), 120000);
  assert.equal(toMinor('19.99'), 1999);
  assert.equal(toMinor('0.5'), 50);
  for (const bad of ['', 'abc', '12.345', '-5', '1e3', '12,50.1.1', null, undefined])
    assert.ok(Number.isNaN(toMinor(bad)), String(bad));
});

test('the terms in words', () => {
  assert.equal(
    termsWords({ amount: 12000, currency: 'eur', every: 'month', trial_days: 7 }),
    '€120 a month, first 7 days free',
  );
  assert.equal(termsWords({ amount: 3500, currency: 'gbp', every: 'week', trial_days: 0 }), '£35 a week');
  assert.equal(termsWords({ amount: 9000, currency: 'gbp', every: 'once' }), '£90, one payment');
});

test("a price on a coach's list is checked before it is saved", () => {
  const ok = { name: 'Monthly coaching', amount: 12000, currency: 'eur', every: 'month', trial_days: 7 };
  assert.equal(offerProblem(ok), '');
  assert.match(offerProblem({ ...ok, name: '  ' }), /name/);
  assert.match(offerProblem({ ...ok, name: 'x'.repeat(61) }), /60 characters/);
  assert.match(offerProblem({ ...ok, amount: NaN }), /as a number/);
  assert.match(offerProblem({ ...ok, amount: 50 }), /at least 1\.00/);
  assert.match(offerProblem({ ...ok, amount: 500001 }), /at most 5,000/);
  assert.match(offerProblem({ ...ok, currency: 'usd' }), /euro or pounds/);
  assert.match(offerProblem({ ...ok, every: 'year' }), /how often/);
  assert.match(offerProblem({ ...ok, trial_days: 31 }), /up to 30 days/);
  assert.match(offerProblem({ ...ok, every: 'once' }), /cannot have a free trial/);
  assert.equal(offerProblem({ ...ok, every: 'once', trial_days: 0 }), '');
});

test('income is this calendar month and last, by currency, with refunds taken off', () => {
  const now = new Date(2026, 11, 2, 10).getTime(); // 2 December
  const at = (y, m, d) => new Date(y, m, d, 12).toISOString();
  const got = income(
    [
      { amount: 12000, currency: 'eur', at: at(2026, 11, 1) },
      { amount: 12000, currency: 'eur', at: at(2026, 11, 2) },
      { amount: 9000, currency: 'gbp', at: at(2026, 11, 1) },
      { amount: -4000, currency: 'gbp', at: at(2026, 11, 2) },
      { amount: 12000, currency: 'eur', at: at(2026, 10, 30) },
      { amount: 12000, currency: 'eur', at: at(2026, 9, 30) },
      { amount: 500, currency: 'eur', at: new Date(2026, 10, 1, 0, 5).getTime() },
    ],
    now,
  );
  assert.deepEqual(got, { now: { eur: 24000, gbp: 5000 }, last: { eur: 12500 } });
  assert.equal(incomeWords(got.now), '€240 and £50');
  assert.equal(incomeWords(got.last), '€125');
  assert.equal(incomeWords({}), 'Nothing yet');
  // January looks back to December
  assert.deepEqual(
    income([{ amount: 100, currency: 'eur', at: at(2026, 11, 31) }], new Date(2027, 0, 3).getTime()).last,
    { eur: 100 },
  );
});

test('money is still being taken for a subscription until it has ended', () => {
  assert.deepEqual(
    ['open', 'withdrawn', 'paid', 'active', 'late', 'cancelling', 'ended'].filter(s => stillPaying({ status: s })),
    ['active', 'late', 'cancelling'],
  );
});
