// @ts-check
// Ember's own plans: what each is called, how many clients a coach plan allows, and the words for where a
// person stands (owner's decision, 2 December 2026).
//
// The price a person is shown and charged is always the one the server reads from Stripe, and the client
// limit is enforced on the server (coach_client_limit); this file only says them.

// Since 15 December 2026 the figures live in one place, the database (ember_plans and two settings; see
// supabase/migrations/20270113100000_ember_plans.sql). What is written below is only what the app says
// before the server has answered; setPlans() lays the server's over it, and web/test/plans.test.mjs fails if
// these starting figures and the migration's ever differ.

/** The tiers on sale, smallest first. Filled by setPlans; the same array throughout. */
export const TIERS = ['starter', 'pro', 'unlimited'];

/** Every tier Ember knows, on sale or not. @type {Record<string, { name: string, amount: number, clients: number | null }>} */
export const PLANS = {
  starter: { name: 'Starter', amount: 2999, clients: 5 },
  pro: { name: 'Pro', amount: 9900, clients: 50 },
  unlimited: { name: 'Unlimited', amount: 29900, clients: null },
};
/** Premium for everyday users: shown including VAT, with a free week. */
export const PREMIUM = { name: 'Premium', amount: 1499, trial_days: 7 };
/** A coach's free fortnight, with a card taken at the start: the starting figure. */
export const COACH_TRIAL_DAYS = 14;
/** Days a failed payment changes nothing: the starting figure. */
export const GRACE_DAYS = 14;
const DAYS = { trial: COACH_TRIAL_DAYS, grace: GRACE_DAYS };
/** A coach's free days as the server has them. */
export const trialDays = () => DAYS.trial;
/** The days a failed payment changes nothing, as the server has them. */
export const graceDays = () => DAYS.grace;
/** A tier's name, for one Ember no longer knows too. */
export const planName = tier => (tier && PLANS[tier] ? PLANS[tier].name : 'Your plan');

/**
 * Lay the server's figures over the starting ones: plan_facts() from the database, or the `plans` reply of
 * the pay function. Anything that does not read as a plan is left out; with no tier that does, nothing changes.
 * @param {{ tiers?: any[], trial_days?: any, grace_days?: any } | null | undefined} facts
 * @returns {boolean} whether anything was taken
 */
export function setPlans(facts) {
  if (!facts || typeof facts !== 'object') return false;
  const day = v =>
    Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.max(0, Math.min(365, Math.round(Number(v)))) : null;
  const t = day(facts.trial_days),
    g = day(facts.grace_days);
  if (t != null) DAYS.trial = t;
  if (g != null) DAYS.grace = g;
  const rows = (Array.isArray(facts.tiers) ? facts.tiers : []).filter(
    r => r && typeof r.tier === 'string' && /^[a-z][a-z0-9]{1,23}$/.test(r.tier) && String(r.name || '').trim(),
  );
  if (!rows.length) return t != null || g != null;
  for (const k of Object.keys(PLANS)) delete PLANS[k];
  TIERS.length = 0;
  for (const r of rows) {
    const had = PLANS[r.tier];
    PLANS[r.tier] = {
      name: String(r.name).trim().slice(0, 40),
      amount: Number.isFinite(Number(r.amount)) ? Number(r.amount) : had ? had.amount : 0,
      clients: r.clients == null ? null : Math.max(1, Math.round(Number(r.clients)) || 1),
    };
    if (r.on_sale !== false) TIERS.push(r.tier);
  }
  return true;
}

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
  return TIERS[TIERS.length - 1] || '';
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
 * What a coach should be told about their own plan without going to look: a payment that did not go through
 * (while nothing has changed yet, and after), or a plan Ember gave that has ended. Null when there is nothing
 * to say. Never a figure or a plan's name: the same words go in the bell.
 *
 * @param {{ limits?: boolean, coach?: { tier?: string | null, status?: string, source?: string, live?: boolean,
 *   period_end?: string | number | null, late_since?: string | number | null,
 *   grace_until?: string | number | null } } | null | undefined} plan what my_plan() said
 * @param {(t: any) => string} when turns a time into a day
 * @returns {{ key: string, at: string, kind: 'late' | 'lapsed' | 'gift', tone: 'gold' | 'bad', line: string,
 *   bell: string, act: 'card' | 'plan' } | null}
 */
export function planAlert(plan, when) {
  const c = plan && plan.coach;
  if (!c || !c.tier) return null;
  const iso = t => {
    const d = new Date(/** @type {any} */ (t) || NaN);
    return isNaN(d.getTime()) ? '' : d.toISOString();
  };
  if (c.source === 'stripe' && c.status === 'late') {
    const at = iso(c.late_since) || iso(c.period_end) || '';
    const key = 'plan:late:' + at.slice(0, 10);
    return c.live
      ? {
          key,
          at,
          kind: 'late',
          tone: 'gold',
          line: `Your Ember plan: the last payment did not go through. Nothing changes until ${when(c.grace_until)}.`,
          bell: 'The last payment did not go through',
          act: 'card',
        }
      : {
          key,
          at,
          kind: 'lapsed',
          tone: 'bad',
          line: 'Your Ember plan: the last payment did not go through. You can read everything and message clients; inviting and sending new things wait until it is paid.',
          bell: 'The last payment did not go through',
          act: 'card',
        };
  }
  // a plan Ember gave that has run out matters only once limits are on: until then nothing depends on it
  if (c.source === 'gift' && !c.live && plan.limits) {
    const at = iso(c.period_end);
    return {
      key: 'plan:gift:' + at.slice(0, 10),
      at,
      kind: 'gift',
      tone: 'gold',
      line: 'The plan Ember gave you has ended. You can read everything and message clients; inviting and sending new things wait until you choose a plan.',
      bell: 'The plan Ember gave you has ended',
      act: 'plan',
    };
  }
  return null;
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
