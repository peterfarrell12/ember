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
  setPlans,
  trialDays,
  graceDays,
  planName,
  planAlert,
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

test('the figures the app starts with are the ones the database starts with', () => {
  const sql = readFileSync(
    new URL('../../supabase/migrations/20270113100000_ember_plans.sql', import.meta.url),
    'utf8',
  );
  const block = /insert into public\.ember_plans \(tier, name, amount, clients, sort\) values([\s\S]*?);/.exec(sql);
  assert.ok(block, 'the plans are seeded in the migration');
  const rows = [...block[1].matchAll(/\('([a-z0-9]+)', '([^']+)', (\d+), (null|\d+), (\d+)\)/g)];
  assert.deepEqual(
    rows.map(m => m[1]),
    ['starter', 'pro', 'unlimited'],
  );
  for (const m of rows) {
    assert.equal(PLANS[m[1]].name, m[2]);
    assert.equal(PLANS[m[1]].amount, Number(m[3]));
    assert.equal(PLANS[m[1]].clients, m[4] === 'null' ? null : Number(m[4]));
  }
  assert.match(sql, /\('coach_trial_days', '14'::jsonb\)/);
  assert.match(sql, /\('coach_grace_days', '14'::jsonb\)/);
  // the limit and the grace are read from the table and the setting, never written into a function again
  const fns = sql.slice(sql.indexOf('create or replace function public.coach_plan_now'));
  assert.doesNotMatch(fns, /when 'starter' then/);
  assert.match(fns, /select t\.clients from public\.ember_plans t/);
  assert.equal((fns.match(/public\.plan_grace\(\)/g) || []).length, 3);
  // plans start on sale to testers only
  assert.match(sql, /\('plan_sales', '"testers"'::jsonb\)/);
});

test("the landing page's prices are the starting figures", () => {
  const html = readFileSync(new URL('../../site/public/index.html', import.meta.url), 'utf8');
  for (const t of ['starter', 'pro', 'unlimited']) {
    const euro = PLANS[t].amount % 100 ? (PLANS[t].amount / 100).toFixed(2) : String(PLANS[t].amount / 100);
    assert.ok(html.includes(`<div class="price">€${euro} <small>a month</small></div>`), t + ' at €' + euro);
  }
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

test("a failed payment for a coach's own plan: one alert while nothing has changed, another once it has lapsed", () => {
  const late = {
    limits: true,
    coach: {
      tier: 'pro',
      status: 'late',
      source: 'stripe',
      live: true,
      late_since: '2026-12-15T09:00:00Z',
      grace_until: '2026-12-29T09:00:00Z',
    },
  };
  const a = planAlert(late, day);
  assert.equal(a.kind, 'late');
  assert.equal(a.key, 'plan:late:2026-12-15');
  assert.equal(a.act, 'card');
  assert.match(a.line, /Nothing changes until 2026-12-29\./);
  const b = planAlert({ ...late, coach: { ...late.coach, live: false } }, day);
  assert.equal(b.kind, 'lapsed');
  assert.equal(b.key, a.key, 'the same failure is the same bell row');
  assert.match(b.line, /read everything and message clients/);
  // no figure, no plan's name and no date in what the bell says
  for (const x of [a, b]) assert.doesNotMatch(x.bell, /\d|€|Pro|Starter/);
});

test('nothing is said about a plan that is fine, and a gift ending matters only once limits are on', () => {
  assert.equal(planAlert(null, day), null);
  assert.equal(planAlert({ coach: { tier: null } }, day), null);
  assert.equal(planAlert({ coach: { tier: 'pro', status: 'active', source: 'stripe', live: true } }, day), null);
  assert.equal(planAlert({ coach: { tier: 'pro', status: 'cancelling', source: 'stripe', live: true } }, day), null);
  const gift = { tier: 'pro', status: 'active', source: 'gift', live: false, period_end: '2026-12-01T00:00:00Z' };
  assert.equal(planAlert({ limits: false, coach: gift }, day), null);
  const g = planAlert({ limits: true, coach: gift }, day);
  assert.equal(g.kind, 'gift');
  assert.equal(g.act, 'plan');
});

// last: it changes the figures every test above reads
test("the server's figures replace the starting ones: tiers added, renamed, taken off sale, and the two lengths", () => {
  assert.equal(setPlans(null), false);
  assert.equal(setPlans({ tiers: [{ tier: 'DROP TABLE', name: 'x' }] }), false, 'nothing that does not read as a plan');
  assert.equal(PLANS.pro.clients, 50);
  assert.equal(
    setPlans({
      trial_days: 30,
      grace_days: 7,
      tiers: [
        { tier: 'solo', name: 'Solo', amount: 7900, clients: 25 },
        { tier: 'pro', name: 'Studio', amount: 9900, clients: null },
        { tier: 'starter', name: 'Starter', amount: 2999, clients: 5, on_sale: false },
      ],
    }),
    true,
  );
  assert.deepEqual(TIERS, ['solo', 'pro']);
  assert.equal(limitOf('solo'), 25);
  assert.equal(limitOf('pro'), null);
  assert.equal(limitOf('unlimited'), 0, 'a tier Ember no longer has');
  assert.equal(planName('starter'), 'Starter', 'a tier off sale still has its name for whoever is on it');
  assert.equal(planName('gone'), 'Your plan');
  assert.equal(tierFor(20), 'solo');
  assert.equal(tierFor(26), 'pro');
  assert.equal(trialDays(), 30);
  assert.equal(graceDays(), 7);
  assert.equal(setPlans({ trial_days: 0 }), true);
  assert.equal(trialDays(), 0);
});
