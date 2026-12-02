// @ts-check
// Ember's own plans: what each is called, how many clients a coach plan allows, and the words for where a
// person stands (owner's decision, 2 December 2026).
//
// The prices here are what the plans are meant to cost; the price a person is shown and charged is always
// the one the server reads from Stripe, so a change at Stripe is never contradicted here. The client limits
// are enforced on the server (supabase/migrations/20261208100000_coach_plans.sql) and must match LIMIT below;
// web/test/plans.test.mjs reads both.

export const TIERS = /** @type {const} */ (['starter', 'pro', 'unlimited']);

export const PLANS = {
  starter: { name: 'Starter', amount: 2999, clients: 5 },
  pro: { name: 'Pro', amount: 9900, clients: 50 },
  unlimited: { name: 'Unlimited', amount: 29900, clients: null },
};
/** Premium for everyday users: shown including VAT, with a free week. */
export const PREMIUM = { name: 'Premium', amount: 1499, trial_days: 7 };
/** A coach's free fortnight, with a card taken at the start. */
export const COACH_TRIAL_DAYS = 14;
/** Days a failed payment changes nothing. */
export const GRACE_DAYS = 14;

/** How many clients a tier allows; null for no limit. */
export const limitOf = tier => (tier in PLANS ? PLANS[tier].clients : 0);

/** "3 of 5 clients", "12 clients" */
export function clientsWords(used, limit) {
  const n = Math.max(0, Number(used) || 0);
  if (limit == null) return n + (n === 1 ? ' client' : ' clients');
  return `${n} of ${limit} client${limit === 1 ? '' : 's'}`;
}

/**
 * Can this coach add another client? With limits off (before Stripe is live) always yes.
 * @param {{ limits?: boolean, coach?: { limit?: number | null, used?: number } } | null} plan what my_plan() said
 */
export function canAddClient(plan) {
  if (!plan || !plan.limits) return true;
  const c = plan.coach || {};
  return c.limit == null || (c.used || 0) < c.limit;
}

/** The smallest plan that holds this many clients, for "move to Pro" after a limit. */
export function tierFor(clients) {
  for (const t of TIERS) {
    const lim = PLANS[t].clients;
    if (lim == null || clients <= lim) return t;
  }
  return 'unlimited';
}

/**
 * Where a coach's plan stands, in one line. `when` turns a time into a day.
 * @param {{ tier?: string | null, status?: string, source?: string, trial?: boolean, live?: boolean,
 *   period_end?: string | number | null, grace_until?: string | number | null } | null} c
 * @param {(t: any) => string} when
 * @returns {{ line: string, tone: 'good' | 'gold' | 'bad' | '' }}
 */
export function coachPlanLine(c, when) {
  if (!c || !c.tier) return { line: 'No plan yet.', tone: '' };
  const end = c.period_end ? when(c.period_end) : '';
  if (c.source === 'gift')
    return c.live
      ? { line: end ? `Given by Ember until ${end}.` : 'Given by Ember.', tone: 'good' }
      : { line: 'The plan Ember gave has ended.', tone: 'bad' };
  if (c.status === 'late')
    return c.live
      ? {
          line: `The last payment did not go through. Nothing changes until ${when(c.grace_until)}; update your card before then.`,
          tone: 'gold',
        }
      : {
          line: 'The last payment did not go through. You can read everything and message clients; inviting and sending new things wait until it is paid.',
          tone: 'bad',
        };
  if (c.status === 'cancelling') return { line: end ? `Stops on ${end}.` : 'Stopping.', tone: 'gold' };
  if (c.status === 'ended') return { line: 'Ended.', tone: 'bad' };
  if (c.trial) return { line: end ? `Free until ${end}, then paid by card.` : 'Free trial.', tone: 'good' };
  return { line: end ? `Next payment ${end}.` : 'Active.', tone: 'good' };
}

/**
 * The line a person sees about Premium.
 * @param {{ premium?: boolean, premium_via?: string | null, premium_until?: string | null } | null} plan
 * @param {(t: any) => string} when
 */
export function premiumLine(plan, when) {
  if (!plan || !plan.premium) return '';
  if (plan.premium_via === 'coach') return 'Premium, included with your coach.';
  if (plan.premium_via === 'coach_plan') return 'Premium, included with your coach plan.';
  if (plan.premium_via === 'coach_ended')
    return `Premium carries on until ${when(plan.premium_until)}. Your diary stays yours, and free.`;
  return 'Premium.';
}
