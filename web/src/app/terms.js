// @ts-check
// A client's term and fee, and the money counted from them: the rules, so they can be tested on their own. The
// screens are in 08vx-terms.js; the server counts the same figures in money_figures
// (supabase/migrations/20270109100000_client_terms.sql), and both are tested on the same cases
// (web/test/terms.test.mjs, supabase/tests/client-terms.sql). A sample client's term is counted here only.
//
// The rules: every amount is the coach's own, typed in, and says so; currencies are never added together; a term
// is the coach's own record and is never sent to the client, Ember AI or a widget.

/** How long a term runs. */
export const TERM_KINDS = /** @type {const} */ ([
  ['rolling', 'Rolling, until stopped'],
  ['weeks', 'A number of weeks'],
  ['months', 'A number of months'],
]);

/** How often the fee is paid: the key, the words in a list, and the words after an amount ("€150 a month"). */
export const TERM_EVERY = /** @type {const} */ ([
  ['week', 'Every week', 'a week'],
  ['4wk', 'Every 4 weeks', 'every 4 weeks'],
  ['month', 'Every month', 'a month'],
  ['3mo', 'Every 3 months', 'every 3 months'],
  ['6mo', 'Every 6 months', 'every 6 months'],
  ['12mo', 'Every year', 'a year'],
  ['full', 'Paid in full', 'paid in full'],
]);

/** The currencies typed money can be in (decision 12 on the Money page may add dollars and dirhams). */
export const CURRENCIES = /** @type {const} */ ([
  ['EUR', '€'],
  ['GBP', '£'],
]);

/** How a payment came in. Stripe outside Ember is still typed in: only Stripe's own notice marks one From Stripe. */
export const PAY_HOW = /** @type {const} */ ([
  ['bank', 'Bank transfer'],
  ['card', 'Card, outside Ember'],
  ['cash', 'Cash'],
  ['revolut', 'Revolut'],
  ['paypal', 'PayPal'],
  ['stripe', 'Stripe, outside Ember'],
  ['other', 'Other'],
]);

/** What a payment is for. A sale's payments are the Sales area's. */
export const PAY_FOR = /** @type {const} */ ([
  ['fee', 'Their fee'],
  ['pack', 'A session pack'],
  ['other', 'Something else'],
]);

/** Why a client left: one fixed list, never free text about health (the owner's decision 4, 15 Dec 2026). */
export const LEFT_WHY = /** @type {const} */ ([
  ['goal', 'Reached their goal'],
  ['price', 'Price'],
  ['time', 'Time'],
  ['results', 'Not the results they wanted'],
  ['coach', 'Moved to another coach'],
  ['personal', 'Personal'],
  ['unsaid', 'Did not say'],
  ['other', 'Other'],
]);

/** A fee period counts as missed this many days after it fell due (decision 3: time for a bank transfer). */
export const MISSED_AFTER = 3;
/** Renewals are shown this many days ahead, and in bands of 30, 14 and 7. */
export const RENEW_AHEAD = 30;

/**
 * @typedef {{ id?: string, client_ref?: string, name?: string, starts_on: string, kind: string, len?: number|null,
 *   ends_on?: string|null, fee?: number|null, currency?: string, every?: string, note?: string|null,
 *   outcome?: string|null, ended_on?: string|null, closed?: string|null, next_id?: string|null }} Term
 * @typedef {{ id?: string, term_id?: string|null, client_ref?: string|null, kind?: string, paid_on: string,
 *   amount: number, currency?: string, how?: string, src?: string }} Pay
 */

/* ---------- dates, as Postgres does them ---------- */
const pd = (/** @type {string} */ s) => {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const ds = (/** @type {number} */ t) => new Date(t).toISOString().slice(0, 10);
/** A date some days on. */
export const plusDays = (/** @type {string} */ s, /** @type {number} */ n) => ds(pd(s) + n * 864e5);
/** Days from a to b. */
export const daysBetween = (/** @type {string} */ a, /** @type {string} */ b) => Math.round((pd(b) - pd(a)) / 864e5);
/** A date some calendar months on; a day the month does not have becomes its last (31 Jan + 1 month = 28 Feb). */
export function plusMonths(/** @type {string} */ s, /** @type {number} */ n) {
  const [y, m, d] = s.split('-').map(Number);
  const mm = m - 1 + n,
    yy = y + Math.floor(mm / 12),
    m2 = ((mm % 12) + 12) % 12,
    last = new Date(Date.UTC(yy, m2 + 1, 0)).getUTCDate();
  return ds(Date.UTC(yy, m2, Math.min(d, last)));
}

/** A fixed term's end from its start and length; null for a rolling one. */
export function termEnd(/** @type {string} */ start, /** @type {string} */ kind, /** @type {number} */ len) {
  if (kind === 'weeks') return plusDays(start, len * 7);
  if (kind === 'months') return plusMonths(start, len);
  return null;
}

/* ---------- money ---------- */
const sign = (/** @type {string|undefined} */ cur) => (CURRENCIES.find(c => c[0] === cur) || [0, ''])[1];
/** An amount as people write it: "€150", "€45.50", "£1,200". A currency without a sign is written after it. */
export function amountWords(/** @type {number} */ v, cur = 'EUR') {
  const neg = v < 0,
    a = Math.abs(Math.round(v * 100) / 100),
    whole = Number.isInteger(a),
    s = a.toLocaleString('en-IE', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }),
    g = sign(cur);
  return (neg ? '−' : '') + (g ? g + s : s + ' ' + cur);
}
/** What somebody typed as an amount ("150", "45.50", "€1,200") as a number; NaN if it is not one. */
export function parseAmount(/** @type {string} */ s) {
  const t = String(s || '')
    .replace(/[€£$\s]/g, '')
    .replace(/,(?=\d{3}(\D|$))/g, '')
    .replace(',', '.');
  if (!/^-?\d+(\.\d{1,2})?$/.test(t)) return NaN;
  return Number(t);
}

const EVERY_WORDS = Object.fromEntries(TERM_EVERY.map(e => [e[0], e[2]]));
/** The fee in words: "€150 a month", "€30 a week", "€450 paid in full", or '' with no fee. */
export function feeWords(/** @type {Term} */ t) {
  if (t.fee == null || !(t.fee > 0)) return '';
  return amountWords(t.fee, t.currency) + ' ' + (EVERY_WORDS[t.every || 'month'] || '');
}

/** A month's worth of a fee: weekly x 52 / 12, every 4 weeks x 13 / 12, quarterly / 3, half-yearly / 6, yearly
 *  / 12; paid in full is the price over the months of the term (a month is 365 / 12 days). As money_month_worth. */
export function monthWorth(/** @type {Term} */ t) {
  const f = Number(t.fee) || 0;
  if (f <= 0) return 0;
  switch (t.every || 'month') {
    case 'week':
      return (f * 52) / 12;
    case '4wk':
      return (f * 13) / 12;
    case 'month':
      return f;
    case '3mo':
      return f / 3;
    case '6mo':
      return f / 6;
    case '12mo':
      return f / 12;
    default: {
      const months = t.ends_on ? (daysBetween(t.starts_on, t.ends_on) * 12) / 365 : 0;
      return months > 0 ? f / months : 0;
    }
  }
}

/** Is a fee counted on day d? From its start until it closed; paid in full only while the term runs. A recurring
 *  fee whose end passed with nothing recorded still counts: it is a renewal overdue. As money_active. */
export function activeOn(/** @type {Term} */ t, /** @type {string} */ d) {
  return (
    (Number(t.fee) || 0) > 0 &&
    t.starts_on <= d &&
    (!t.ended_on || t.ended_on > d) &&
    (t.every !== 'full' || !!(t.ends_on && t.ends_on > d))
  );
}

/** The days the fee fell due up to d (inclusive), while the term was open; paid in full once. */
export function dueDates(/** @type {Term} */ t, /** @type {string} */ d) {
  if (!((Number(t.fee) || 0) > 0)) return [];
  const upto = t.ended_on && plusDays(t.ended_on, -1) < d ? plusDays(t.ended_on, -1) : d,
    out = [];
  if (t.every === 'full') return t.starts_on <= upto ? [t.starts_on] : [];
  const step = { week: 7, '4wk': 28 }[t.every || 'month'],
    mon = { month: 1, '3mo': 3, '6mo': 6, '12mo': 12 }[t.every || 'month'];
  for (let k = 0; k < 5000; k++) {
    const x = step ? plusDays(t.starts_on, k * step) : plusMonths(t.starts_on, k * (mon || 1));
    if (x > upto) break;
    out.push(x);
  }
  return out;
}

/** What a term is owed on day d, given what was paid towards it (its fee payments in its currency): the dates
 *  still unpaid (the latest periods, since a payment pays the oldest first), the amount, and what of it is missed. */
export function owedOn(/** @type {Term} */ t, /** @type {number} */ paid, /** @type {string} */ d) {
  // counted in money, not whole periods: a part payment takes off what it paid, a refund puts it back
  const due = dueDates(t, d),
    fee = Number(t.fee) || 0,
    got = Number(paid) || 0,
    late = plusDays(d, -MISSED_AFTER),
    nLate = due.filter(x => x < late).length,
    out = fee > 0 ? r2(Math.max(due.length * fee - got, 0)) : 0,
    missed = fee > 0 ? r2(Math.max(nLate * fee - got, 0)) : 0,
    unpaid = fee > 0 ? due.slice(Math.min(Math.max(Math.floor(got / fee + 1e-9), 0), due.length)) : [];
  return { due: due.length, unpaid, out, missed, missedN: unpaid.filter(x => x < late).length };
}

/** When a term renews or ends after d: a fixed term's end; a rolling fee's next due day; null with neither. */
export function renewsOn(/** @type {Term} */ t, /** @type {string} */ d) {
  if (t.ended_on) return null;
  if (t.kind !== 'rolling') return t.ends_on || null;
  if (!((Number(t.fee) || 0) > 0)) return null;
  const next = dueDates({ ...t, ended_on: null }, plusDays(d, 400)).find(x => x > d);
  return next || null;
}

/** Where a fixed term stands as its end comes near: 'over' (passed with nothing recorded), 7, 14 or 30 (days or
 *  fewer to go), or '' (not yet, rolling, closed, or an outcome other than Talk first recorded). */
export function renewBand(/** @type {Term} */ t, /** @type {string} */ d) {
  if (t.ended_on || t.kind === 'rolling' || !t.ends_on || (t.outcome && t.outcome !== 'talk')) return '';
  const n = daysBetween(d, t.ends_on);
  return n < 0 ? 'over' : n <= 7 ? '7' : n <= 14 ? '14' : n <= RENEW_AHEAD ? '30' : '';
}

/** The term in words: "Rolling from 5 Jan", "12 weeks, 5 Jan to 30 Mar". */
export function termWords(/** @type {Term} */ t, fmtDay = (/** @type {string} */ s) => s) {
  if (t.kind === 'rolling') return 'Rolling from ' + fmtDay(t.starts_on);
  const len = t.len ? t.len + ' ' + (t.kind === 'weeks' ? 'week' : 'month') + (t.len === 1 ? '' : 's') + ', ' : '';
  return len + fmtDay(t.starts_on) + ' to ' + fmtDay(t.ends_on || '');
}

/** A term the coach typed, checked: { ok: true, p } ready for client_term_put, or { ok: false, err } in words. */
export function cleanTerm(/** @type {any} */ f, today = '') {
  const kind = TERM_KINDS.some(k => k[0] === f.kind) ? f.kind : 'rolling',
    every = TERM_EVERY.some(e => e[0] === f.every) ? f.every : 'month',
    currency = CURRENCIES.some(c => c[0] === f.currency) ? f.currency : 'EUR',
    starts_on = /^\d{4}-\d{2}-\d{2}$/.test(f.starts_on || '') ? f.starts_on : today;
  if (!starts_on) return { ok: false, err: 'When did they start?' };
  let len = null,
    ends_on = null;
  if (kind !== 'rolling') {
    len = Math.round(Number(f.len));
    if (!(len >= 1 && len <= (kind === 'weeks' ? 260 : 60)))
      return { ok: false, err: 'How many ' + (kind === 'weeks' ? 'weeks' : 'months') + '?' };
    ends_on = termEnd(starts_on, kind, len);
  } else if (every === 'full') return { ok: false, err: 'A rolling term is paid as it goes, not in full.' };
  let fee = null;
  if (String(f.fee ?? '').trim() !== '') {
    fee = parseAmount(String(f.fee));
    if (!(fee >= 0) || fee > 9999999) return { ok: false, err: 'The fee is not an amount.' };
  }
  const note = String(f.note || '')
    .trim()
    .slice(0, 500);
  return { ok: true, p: { starts_on, kind, len, ends_on, fee, currency, every, note } };
}

/** A payment the coach typed, checked: { ok: true, p } ready for money_pay_put, or { ok: false, err }. */
export function cleanPay(/** @type {any} */ f, today = '') {
  const amount = parseAmount(String(f.amount ?? ''));
  if (!(amount !== 0 && Math.abs(amount) <= 9999999) || Number.isNaN(amount))
    return { ok: false, err: 'How much came in?' };
  const paid_on = /^\d{4}-\d{2}-\d{2}$/.test(f.paid_on || '') ? f.paid_on : today;
  if (today && paid_on > today) return { ok: false, err: 'A payment cannot be in the future.' };
  return {
    ok: true,
    p: {
      amount,
      paid_on,
      kind: PAY_FOR.some(k => k[0] === f.kind) ? f.kind : 'fee',
      currency: CURRENCIES.some(c => c[0] === f.currency) ? f.currency : 'EUR',
      how: PAY_HOW.some(h => h[0] === f.how) ? f.how : 'other',
      ref: String(f.ref || '')
        .trim()
        .slice(0, 80),
      note: String(f.note || '')
        .trim()
        .slice(0, 300),
    },
  };
}

/* ---------- the figures, as money_figures counts them ---------- */
const add = (/** @type {Record<string, number>} */ o, /** @type {string} */ k, /** @type {number} */ v) => {
  o[k] = (o[k] || 0) + v;
};
const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;

/**
 * The figures for a period, from terms and payments the app holds (a sample client's, or the coach's own copy).
 * Each money figure is an object of currency to amount; counts are numbers. As money_figures, for the keys it has.
 * @param {Term[]} terms @param {Pay[]} pays @param {string} from @param {string} to @param {string} now today
 */
export function trmFigures(terms, pays, from, to, now) {
  const d = to < now ? to : now,
    /** @type {Record<string, number>} */ cash = {},
    /** @type {Record<string, number>} */ mrr = {},
    /** @type {Record<string, number>} */ stake = {},
    /** @type {Record<string, number>} */ out = {},
    /** @type {Record<string, number>} */ missed = {},
    paying = new Set();
  let due30 = 0,
    overdue = 0;
  pays.filter(p => p.paid_on >= from && p.paid_on <= to).forEach(p => add(cash, p.currency || 'EUR', p.amount));
  terms.forEach(t => {
    const cur = t.currency || 'EUR';
    if (activeOn(t, d)) {
      add(mrr, cur, monthWorth(t));
      paying.add(t.client_ref || t.id);
    }
    const band = renewBand(t, d);
    if (band && band !== 'over') {
      due30++;
      if ((Number(t.fee) || 0) > 0) add(stake, cur, monthWorth(t));
    }
    if (band === 'over') overdue++;
    const paid = pays
      .filter(p => p.term_id && p.term_id === t.id && (p.kind || 'fee') === 'fee' && (p.currency || 'EUR') === cur)
      .reduce((s, p) => s + p.amount, 0);
    const o = owedOn(t, paid, d);
    if (o.out) add(out, cur, o.out);
    if (o.missed) add(missed, cur, o.missed);
  });
  const round = (/** @type {Record<string, number>} */ o) =>
    Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r2(v)]));
  return {
    cash: round(cash),
    mrr: round(mrr),
    paying: paying.size,
    due30,
    stake: round(stake),
    overdue,
    out: round(out),
    missed: round(missed),
  };
}

/** Amounts by currency in words, each its own: "€1,200 and £90"; '' with none. */
export function trmMoneyWords(/** @type {Record<string, number>} */ o) {
  return Object.entries(o || {})
    .filter(([, v]) => v)
    .sort((a, b) => (a[0] === 'EUR' ? -1 : b[0] === 'EUR' ? 1 : a[0] < b[0] ? -1 : 1))
    .map(([k, v]) => amountWords(v, k))
    .join(' and ');
}
