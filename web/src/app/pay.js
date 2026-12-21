// @ts-check
// Payments: the app's side of the `pay` server function, and the words and sums that go with money.
//
// Two rules shape everything here.
//  - The app never decides that somebody has paid. It asks the server to start something and then reads
//    what the server recorded on the word of Stripe's signed notices (the pay_ tables, which the app can
//    read but not write).
//  - Nothing is sold inside the iPhone or Android app. A client pays their coach on a web page; a coach's
//    own subscription to Ember is taken on the website. The phone apps show what is being paid and let a
//    person stop it, and never show a price to buy or a link to a payment page (08o-pay.js).
import { whoopCall } from './whoop.js';

/**
 * Ask the `pay` server function. The same call as WHOOP's, to a different address.
 * @type {(access: { url: string, key: string, token: () => Promise<string | undefined>, fetch?: typeof fetch },
 *   action: string, extra?: Record<string, any>) => Promise<any>}
 * Rejects with { code }: not_set_up, not_ready, not_found, not_allowed, stripe_busy, stripe_refused,
 * stripe_unreachable, session_expired or unreachable.
 */
export const payCall = whoopCall;

/** What coming back from one of Stripe's pages says; null if the address is not one of those. */
export function payResult(address) {
  const m = /(?:#pay=|[?&]result=)(connected|again|subscribed|unchanged)\b/.exec(String(address || ''));
  if (!m) return null;
  return /^ie\.ember\.app:\/\/pay/.test(address) || /#pay=/.test(address)
    ? /** @type {'connected' | 'again' | 'subscribed' | 'unchanged'} */ (m[1])
    : null;
}

const SIGN = { eur: '€', gbp: '£' };
/** An amount in a currency's smallest unit as people write it: 12000 in eur is "€120", 4550 is "€45.50". */
export function money(amount, currency) {
  const n = Math.round(Number(amount) || 0),
    whole = Math.floor(Math.abs(n) / 100),
    part = Math.abs(n) % 100;
  return (
    (n < 0 ? '-' : '') +
    (SIGN[currency] || String(currency || '').toUpperCase() + ' ') +
    whole.toLocaleString('en-IE') +
    (part ? '.' + String(part).padStart(2, '0') : '')
  );
}
/** What somebody typed as a price ("120", "45.50", "€1,200") in the smallest unit; NaN if it is not a price. */
export function toMinor(text) {
  const t = String(text ?? '')
    .replace(/[€£\s,]/g, '')
    .trim();
  return /^\d{1,6}(\.\d{1,2})?$/.test(t) ? Math.round(parseFloat(t) * 100) : NaN;
}

export const PAY_EVERY = /** @type {const} */ ({ once: 'One payment', week: 'Every week', month: 'Every month' });
/**
 * The terms in words: "€120 a month, first 7 days free", "£90, one payment".
 * @param {{ amount: number, currency: string, every: string, every_n?: number, trial_days?: number }} o
 */
export function termsWords(o) {
  const m = money(o.amount, o.currency);
  if (o.every === 'once') return m + ', one payment';
  const n = Math.round(Number(o.every_n)) > 1 ? Math.round(Number(o.every_n)) : 1,
    unit = o.every === 'week' ? 'week' : o.every === 'year' ? 'year' : 'month';
  return (
    m + (n > 1 ? ` every ${n} ${unit}s` : ` a ${unit}`) + (o.trial_days > 0 ? `, first ${o.trial_days} days free` : '')
  );
}
/**
 * What is wrong with a price a coach is adding to their list, in words; '' if nothing is.
 * @param {{ name: string, amount: number, currency: string, every: string, trial_days: number }} o
 */
export function offerProblem(o) {
  const name = String(o.name || '').trim();
  if (!name) return 'Give it a name your client will recognise.';
  if (name.length > 60) return 'Keep the name to 60 characters.';
  if (!Number.isFinite(o.amount)) return 'Enter the price as a number, like 120 or 45.50.';
  if (o.amount < 100) return 'The price must be at least 1.00.';
  if (o.amount > 500000) return 'The price can be at most 5,000.';
  if (!(o.currency in SIGN)) return 'Choose euro or pounds.';
  if (!(o.every in PAY_EVERY)) return 'Choose how often it is paid.';
  if (!Number.isInteger(o.trial_days) || o.trial_days < 0 || o.trial_days > 30)
    return 'A free trial can be up to 30 days.';
  if (o.every === 'once' && o.trial_days) return 'A single payment cannot have a free trial.';
  return '';
}

const monthOf = when => {
  const d = new Date(when);
  return d.getFullYear() * 12 + d.getMonth();
};
/**
 * A coach's income this calendar month and last, for each currency they were paid in. Refunds are negative
 * receipts, so they come off the month they were given back in.
 * @param {{ amount: number, currency: string, at: string | number }[]} receipts
 * @param {number} now
 * @returns {{ now: Record<string, number>, last: Record<string, number> }}
 */
export function income(receipts, now) {
  const m = monthOf(now),
    out = { now: /** @type {Record<string, number>} */ ({}), last: /** @type {Record<string, number>} */ ({}) };
  for (const r of receipts || []) {
    const k = monthOf(typeof r.at === 'number' ? r.at : Date.parse(r.at)),
      into = k === m ? out.now : k === m - 1 ? out.last : null;
    if (into) into[r.currency] = (into[r.currency] || 0) + r.amount;
  }
  return out;
}
/** Income as words: "€360 and £90", or "Nothing yet". */
export const incomeWords = totals => {
  const parts = Object.entries(totals || {})
    .filter(([, n]) => n !== 0)
    .map(([c, n]) => money(n, c));
  return parts.length ? parts.join(' and ') : 'Nothing yet';
};

/** Is money still being taken, or about to be? */
export const stillPaying = r => ['active', 'late', 'cancelling'].includes(r.status);

const fail = error => {
  throw { code: 'unreachable', message: String((error && error.message) || '') };
};
const REQ =
  'id, code, coach_id, link_id, client_id, coach_name, name, amount, currency, every, trial_days, status, period_end, created_at, updated_at';
/**
 * What the app reads straight from the database, each under its own rule there: a coach their own Stripe
 * state, price list and income; coach and client the requests between them; an account what it pays Ember for.
 * @param {any} client a Supabase client, signed in
 * @param {string} userId
 */
export function payApi(client, userId) {
  const rows = async q => {
    const { data, error } = await q;
    if (error) fail(error);
    return data || [];
  };
  return {
    /** { ready, submitted } once the coach has a Stripe account; null before. */
    async account() {
      return (await rows(client.from('pay_accounts').select('ready, submitted').eq('coach_id', userId)))[0] || null;
    },
    offers: () => rows(client.from('pay_offers').select('*').eq('coach_id', userId).order('created_at')),
    async addOffer(o) {
      const { error } = await client.from('pay_offers').insert({
        coach_id: userId,
        name: String(o.name).trim(),
        amount: o.amount,
        currency: o.currency,
        every: o.every,
        trial_days: o.every === 'once' ? 0 : o.trial_days,
      });
      if (error) fail(error);
    },
    async removeOffer(id) {
      const { error } = await client.from('pay_offers').delete().eq('id', id).eq('coach_id', userId);
      if (error) fail(error);
    },
    /** Every request this person made as a coach or was sent as a client, newest first. */
    requests: () => rows(client.from('pay_requests').select(REQ).order('created_at', { ascending: false }).limit(300)),
    /** @param {string} since ISO time */
    receipts: since =>
      rows(
        client
          .from('pay_receipts')
          .select('id, request_id, amount, currency, at')
          .eq('coach_id', userId)
          .gte('at', since)
          .order('at', { ascending: false })
          .limit(1000),
      ),
    /** Where this person stands with Ember's own plans (the database works it out): a coach's plan, its
     * client limit and count, and whether they have Premium and through whom. */
    async myPlan() {
      const { data, error } = await client.rpc('my_plan');
      if (error) fail(error);
      return data || null;
    },
  };
}
