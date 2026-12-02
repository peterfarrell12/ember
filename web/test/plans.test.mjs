// Ember's own plans: limits, words, and that the server's limits match the app's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PLANS,
  TIERS,
  PREMIUM,
  COACH_TRIAL_DAYS,
  GRACE_DAYS,
  limitOf,
  clientsWords,
  canAddClient,
  tierFor,
  coachPlanLine,
  premiumLine,
} from '../src/app/plans.js';

const day = t => (t ? new Date(t).toISOString().slice(0, 10) : '?');

test("the plans are the owner's: Starter 5 clients at €29.99, Pro 50 at €99, Unlimited at €299, Premium €14.99", () => {
  assert.deepEqual(TIERS, ['starter', 'pro', 'unlimited']);
  assert.equal(PLANS.starter.amount, 2999);
  assert.equal(PLANS.pro.amount, 9900);
  assert.equal(PLANS.unlimited.amount, 29900);
  assert.equal(PREMIUM.amount, 1499);
  assert.equal(PREMIUM.trial_days, 7);
  assert.equal(COACH_TRIAL_DAYS, 14);
  assert.equal(GRACE_DAYS, 14);
  assert.equal(limitOf('starter'), 5);
  assert.equal(limitOf('pro'), 50);
  assert.equal(limitOf('unlimited'), null);
  assert.equal(limitOf('nonsense'), 0);
});

test("the server's limits are the same as the app's", () => {
  const sql = readFileSync(
    new URL('../../supabase/migrations/20261209100000_coach_plans.sql', import.meta.url),
    'utf8',
  );
  const m = /case p ->> 'tier' when 'starter' then (\d+) when 'pro' then (\d+) else null end/.exec(sql);
  assert.ok(m, 'the limit is in the migration');
  assert.equal(Number(m[1]), PLANS.starter.clients);
  assert.equal(Number(m[2]), PLANS.pro.clients);
  assert.match(sql, /'14 days'/);
});

test('client counts read plainly', () => {
  assert.equal(clientsWords(3, 5), '3 of 5 clients');
  assert.equal(clientsWords(0, 50), '0 of 50 clients');
  assert.equal(clientsWords(1, null), '1 client');
  assert.equal(clientsWords(12, null), '12 clients');
});

test('a coach can add a client while under the limit, and always while limits are off', () => {
  assert.equal(canAddClient(null), true);
  assert.equal(canAddClient({ limits: false, coach: { limit: 0, used: 9 } }), true);
  assert.equal(canAddClient({ limits: true, coach: { limit: 5, used: 4 } }), true);
  assert.equal(canAddClient({ limits: true, coach: { limit: 5, used: 5 } }), false);
  assert.equal(canAddClient({ limits: true, coach: { limit: 5, used: 12 } }), false, 'over after moving down');
  assert.equal(canAddClient({ limits: true, coach: { limit: 0, used: 0 } }), false, 'no plan');
  assert.equal(canAddClient({ limits: true, coach: { limit: null, used: 400 } }), true);
});

test('the plan that holds a number of clients', () => {
  assert.equal(tierFor(1), 'starter');
  assert.equal(tierFor(5), 'starter');
  assert.equal(tierFor(6), 'pro');
  assert.equal(tierFor(50), 'pro');
  assert.equal(tierFor(51), 'unlimited');
});

test("a coach's plan in one line", () => {
  assert.equal(coachPlanLine(null, day).line, 'No plan yet.');
  assert.match(
    coachPlanLine({ tier: 'starter', status: 'active', trial: true, period_end: '2027-01-01' }, day).line,
    /Free until 2027-01-01/,
  );
  assert.match(coachPlanLine({ tier: 'pro', status: 'active', period_end: '2027-01-01' }, day).line, /Next payment/);
  assert.match(coachPlanLine({ tier: 'pro', status: 'cancelling', period_end: '2027-01-01' }, day).line, /Stops on/);
  const late = coachPlanLine({ tier: 'pro', status: 'late', live: true, grace_until: '2027-01-01' }, day);
  assert.match(late.line, /Nothing changes until 2027-01-01/);
  assert.equal(late.tone, 'gold');
  const lapsed = coachPlanLine({ tier: 'pro', status: 'late', live: false }, day);
  assert.match(lapsed.line, /read everything and message clients/);
  assert.match(
    coachPlanLine({ tier: 'pro', status: 'active', source: 'gift', live: true, period_end: '2027-03-01' }, day).line,
    /Given by Ember until/,
  );
});

test('Premium says where it comes from', () => {
  assert.equal(premiumLine(null, day), '');
  assert.equal(premiumLine({ premium: false }, day), '');
  assert.equal(premiumLine({ premium: true, premium_via: 'coach' }, day), 'Premium, included with your coach.');
  assert.match(
    premiumLine({ premium: true, premium_via: 'coach_ended', premium_until: '2027-01-01' }, day),
    /until 2027-01-01/,
  );
});
