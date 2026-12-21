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

/** What a coach can record as a fixed term comes to its end. Renewed and Extended each start the next term from
 *  the old one's last day; the word is the coach's own. */
export const OUTCOMES = /** @type {const} */ ([
  ['renewed', 'Renewed'],
  ['extended', 'Extended'],
  ['talk', 'Talking about it'],
  ['not', 'Not renewing'],
]);

/** A fee period counts as missed this many days after it fell due (decision 3: time for a bank transfer). */
export const MISSED_AFTER = 3;
/** A rate needs this many behind it, or it is not drawn. */
export const TERM_RATE_MIN = 5;
/** Renewals are shown this many days ahead, and in bands of 30, 14 and 7. */
export const RENEW_AHEAD = 30;

/**
 * @typedef {{ id?: string, client_ref?: string, name?: string, starts_on: string, kind: string, len?: number|null,
 *   ends_on?: string|null, fee?: number|null, currency?: string, every?: string, note?: string|null,
 *   outcome?: string|null, outcome_on?: string|null, follow_on?: string|null, ended_on?: string|null,
 *   closed?: string|null, next_id?: string|null, sale_id?: string|null, left_why?: string|null,
 *   left_note?: string|null, offer_id?: string|null, sample?: boolean }} Term
 * @typedef {{ id?: string, term_id?: string|null, client_ref?: string|null, kind?: string, paid_on: string,
 *   amount: number, currency?: string, how?: string, src?: string, sale_id?: string|null, ref?: string|null,
 *   who?: string|null, note?: string|null }} Pay
 * @typedef {{ id: string, lead?: string, name?: string, client_ref?: string|null, void?: boolean,
 *   plan?: { dep?: { amount: number, due: string }|null, inst?: { id: string, due: string, amount: number }[] } }} SalePlan
 * @typedef {{ k: 'part'|'fee', id: string, lead?: string|null, client_ref?: string|null, name?: string, ref?: string|null,
 *   due: string, amount: number, left: number, late: number, currency: string }} Owed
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
 * What is owed is counted from the one schedule (owedRows), so a won sale's payment plan is in it once.
 * @param {Term[]} terms @param {Pay[]} pays @param {string} from @param {string} to @param {string} now today
 * @param {SalePlan[]} [sales] the coach's won sales with a payment plan @param {string} [saleCur]
 */
export function trmFigures(terms, pays, from, to, now, sales = [], saleCur = 'EUR') {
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
  });
  owedRows(terms, pays, sales, d, saleCur)
    .filter(o => o.due <= d)
    .forEach(o => {
      add(out, o.currency, o.left);
      if (o.late) add(missed, o.currency, o.late);
    });
  const rate = renewalRate(terms, from, to);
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
    rate: rate ? rate.v : null,
    rateN: rate ? rate.n : 0,
  };
}

/* ---------- one schedule of what is owed, as money_owed_core lists it ---------- */
/** The parts of a sale's payment plan, in order: the deposit, then each instalment. */
const planParts = (/** @type {SalePlan} */ s) => {
  const plan = s.plan || {},
    out = [];
  if (plan.dep && plan.dep.due && Number(plan.dep.amount) > 0)
    out.push({ ref: 'dep', due: plan.dep.due, amount: Number(plan.dep.amount) });
  (Array.isArray(plan.inst) ? plan.inst : []).forEach(x => {
    if (x && x.due && Number(x.amount) > 0) out.push({ ref: String(x.id), due: x.due, amount: Number(x.amount) });
  });
  return out;
};
/**
 * Everything owed on day d, each thing once: a row for each part of a won sale's plan not covered by the payments
 * that name it (parts still to come too), and a row for each term with fee periods fallen due and unpaid. A term
 * made from a sale with a plan takes its own periods only after the plan's last part.
 * @param {Term[]} terms @param {Pay[]} pays @param {SalePlan[]} sales @param {string} d @param {string} [saleCur]
 * @returns {Owed[]}
 */
export function owedRows(terms, pays, sales, d, saleCur = 'EUR') {
  const late = plusDays(d, -MISSED_AFTER),
    /** @type {Owed[]} */ rows = [],
    /** @type {Record<string, string>} */ planEnd = {};
  (sales || [])
    .filter(s => !s.void)
    .forEach(s => {
      const parts = planParts(s);
      if (!parts.length) return;
      planEnd[s.id] = parts
        .map(p => p.due)
        .sort()
        .slice(-1)[0];
      const fromTerm = terms.find(t => t.sale_id === s.id);
      parts.forEach(p => {
        const paid = pays.filter(x => x.sale_id === s.id && x.ref === p.ref).reduce((a, x) => a + x.amount, 0),
          left = r2(p.amount - paid);
        if (left > 0)
          rows.push({
            k: 'part',
            id: s.id,
            lead: s.lead || null,
            client_ref: s.client_ref || (fromTerm && fromTerm.client_ref) || null,
            name: s.name || '',
            ref: p.ref,
            due: p.due,
            amount: p.amount,
            left,
            late: p.due < late ? left : 0,
            currency: saleCur,
          });
      });
    });
  terms.forEach(t => {
    const fee = Number(t.fee) || 0,
      cur = t.currency || 'EUR';
    if (!(fee > 0)) return;
    const end = t.sale_id ? planEnd[t.sale_id] : '',
      due = dueDates(t, d).filter(x => !end || x > end);
    if (!due.length) return;
    const paid = pays
        .filter(p => p.term_id && p.term_id === t.id && (p.kind || 'fee') === 'fee' && (p.currency || 'EUR') === cur)
        .reduce((a, p) => a + p.amount, 0),
      left = r2(due.length * fee - paid);
    if (!(left > 0)) return;
    const i = Math.min(Math.max(Math.floor(Math.max(paid, 0) / fee + 1e-9), 0), due.length - 1);
    rows.push({
      k: 'fee',
      id: String(t.id || ''),
      lead: null,
      client_ref: t.client_ref || null,
      name: t.name || '',
      ref: null,
      due: due[i],
      amount: fee,
      left,
      late: r2(Math.max(due.filter(x => x < late).length * fee - paid, 0)),
      currency: cur,
    });
  });
  return rows.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : (a.name || '') < (b.name || '') ? -1 : 1));
}

/** The one list in the order a coach works it: missed (more than three days past its day), due (its day has
 *  come), this week (the next seven days) and later. @param {Owed[]} rows @param {string} d */
export function owedGroups(rows, d) {
  const week = plusDays(d, 7),
    /** @type {{ missed: Owed[], due: Owed[], week: Owed[], later: Owed[] }} */ g = {
      missed: [],
      due: [],
      week: [],
      later: [],
    };
  (rows || []).forEach(o => (o.late > 0 ? g.missed : o.due <= d ? g.due : o.due <= week ? g.week : g.later).push(o));
  return g;
}

/** What one client is owed now, by currency, and what of it is missed. @param {Owed[]} rows */
export function owedFor(rows, /** @type {string} */ ref, /** @type {string} */ d) {
  /** @type {Record<string, number>} */ const out = {},
    /** @type {Record<string, number>} */ missed = {};
  (rows || [])
    .filter(o => o.client_ref === ref && o.due <= d)
    .forEach(o => {
      add(out, o.currency, o.left);
      if (o.late) add(missed, o.currency, o.late);
    });
  return { out, missed };
}

/* ---------- renewals ---------- */
/** The term a client is on today: the one running now, else the open one (a term renewed early runs to its last
 *  day while the next waits to start). @param {Term[]} terms */
export function currentTerm(terms, /** @type {string} */ d) {
  return terms.find(t => t.starts_on <= d && (!t.ended_on || t.ended_on > d)) || terms.find(t => !t.ended_on) || null;
}
/** Fixed terms still to settle whose last day is within `days` of d or already past, soonest first.
 *  @param {Term[]} terms */
export function renewRows(terms, /** @type {string} */ d, days = 90) {
  const upto = plusDays(d, days);
  return terms
    .filter(
      t =>
        !t.ended_on &&
        t.kind !== 'rolling' &&
        !!t.ends_on &&
        (!t.outcome || t.outcome === 'talk') &&
        /** @type {string} */ (t.ends_on) <= upto,
    )
    .sort((a, b) => (/** @type {string} */ (a.ends_on) < /** @type {string} */ (b.ends_on) ? -1 : 1));
}
/** Of the fixed terms whose last day fell in the period and were settled, the share that renewed or extended:
 *  { v (0 to 1), n } or null with fewer than five settled. As renewal_rate. @param {Term[]} terms */
export function renewalRate(terms, /** @type {string} */ from, /** @type {string} */ to) {
  const set = terms.filter(
    t =>
      t.kind !== 'rolling' &&
      !!t.ends_on &&
      t.ends_on >= from &&
      t.ends_on <= to &&
      t.closed !== 'changed' &&
      (['renewed', 'extended', 'not'].includes(t.outcome || '') ||
        (t.closed === 'left' && !!t.ended_on && t.ended_on >= plusDays(t.ends_on, -30))),
  );
  if (set.length < TERM_RATE_MIN) return null;
  const kept = set.filter(t => t.outcome === 'renewed' || t.outcome === 'extended').length;
  return { v: Math.round((kept / set.length) * 1e4) / 1e4, n: set.length };
}
/** The next term a renewal would start, as the outcome sheet first shows it: the same length and fee from the old
 *  term's last day. */
export function nextTerm(/** @type {Term} */ t) {
  const starts_on = t.ends_on || '',
    len = t.len || 0;
  return { starts_on, kind: t.kind, len, ends_on: termEnd(starts_on, t.kind, len), fee: t.fee, every: t.every };
}

/**
 * An outcome recorded on a fixed term, as client_term_outcome does it: the list of terms afterwards, or an error
 * in a word. Renewed and extended close the term on its last day and start the next from that day.
 * @param {Term[]} terms @param {string} id @param {any} p @param {string} today
 * @returns {{ ok: true, terms: Term[], next?: Term } | { ok: false, err: string }}
 */
export function applyOutcome(terms, id, p, today) {
  const t = terms.find(x => x.id === id),
    out = String((p && p.outcome) || '');
  if (!t) return { ok: false, err: 'not found' };
  if (t.ended_on) return { ok: false, err: 'closed' };
  if (t.kind === 'rolling' || !t.ends_on) return { ok: false, err: 'rolling' };
  if (!OUTCOMES.some(o => o[0] === out)) return { ok: false, err: 'outcome' };
  const put = (/** @type {Partial<Term>} */ ch) => terms.map(x => (x === t ? { ...t, ...ch } : x));
  if (out === 'talk')
    return {
      ok: true,
      terms: put({
        outcome: 'talk',
        outcome_on: today,
        follow_on: /^\d{4}-\d{2}-\d{2}$/.test(p.follow_on || '') ? p.follow_on : null,
      }),
    };
  if (out === 'not')
    return {
      ok: true,
      terms: put({
        outcome: 'not',
        outcome_on: today,
        follow_on: null,
        left_why: LEFT_WHY.some(w => w[0] === p.why) ? p.why : null,
        left_note:
          String(p.note || '')
            .trim()
            .slice(0, 300) || null,
      }),
    };
  const kind = TERM_KINDS.some(k => k[0] === p.kind) ? p.kind : t.kind,
    len = kind === 'rolling' ? null : Math.round(Number(p.len)) || t.len || 0,
    ends_on = kind === 'rolling' ? null : p.ends_on || termEnd(t.ends_on, kind, len || 0);
  if (kind !== 'rolling' && (!ends_on || ends_on <= t.ends_on)) return { ok: false, err: 'ends_on' };
  let every = TERM_EVERY.some(e => e[0] === p.every) ? p.every : t.every;
  if (kind === 'rolling' && every === 'full') every = 'month';
  /** @type {Term} */ const next = {
    id: 'n:' + t.id + ':' + t.ends_on,
    client_ref: t.client_ref,
    name: t.name,
    starts_on: t.ends_on,
    kind,
    len,
    ends_on,
    fee: 'fee' in (p || {}) ? (p.fee === '' || p.fee == null ? null : Number(p.fee)) : t.fee,
    currency: p.currency || t.currency,
    every,
    note: t.note,
    offer_id: t.offer_id || null,
    sample: t.sample,
  };
  return {
    ok: true,
    next,
    terms: [
      next,
      ...put({
        ended_on: t.ends_on,
        closed: 'renewed',
        outcome: out,
        outcome_on: today,
        follow_on: null,
        next_id: next.id,
      }),
    ],
  };
}

/* ---------- what needs a look: rows for To do, the bell and the Money page, never with an amount ---------- */
/**
 * @param {Term[]} terms @param {Owed[]} owed @param {string} d
 * @returns {{ k: 'missed'|'over'|'r14'|'r30', key: string, id: string, ref: string|null, lead: string|null,
 *   name: string, day: string, words: string }[]}
 */
export function moneyAlerts(terms, owed, d) {
  const out = [];
  (owed || [])
    .filter(o => o.late > 0)
    .forEach(o =>
      out.push({
        k: /** @type {const} */ ('missed'),
        key: 'mn:miss:' + o.id + ':' + (o.ref || '') + ':' + o.due,
        id: o.id,
        ref: o.client_ref || null,
        lead: o.k === 'part' ? o.lead || null : null,
        name: o.name || '',
        day: o.due,
        words: 'A payment looks missed',
      }),
    );
  renewRows(terms, d, RENEW_AHEAD)
    .filter(t => !t.follow_on || t.follow_on <= d)
    .forEach(t => {
      const n = daysBetween(d, /** @type {string} */ (t.ends_on)),
        k = n < 0 ? 'over' : n <= 14 ? 'r14' : 'r30';
      out.push({
        k: /** @type {'over'|'r14'|'r30'} */ (k),
        key: 'mn:rn:' + t.id + ':' + t.ends_on + ':' + (k === 'over' ? 'over' : k === 'r14' ? '14' : '30'),
        id: String(t.id || ''),
        ref: t.client_ref || null,
        lead: null,
        name: t.name || '',
        day: /** @type {string} */ (t.ends_on),
        words:
          k === 'over'
            ? 'Their term has ended and nothing is recorded yet'
            : n === 0
              ? 'Their term ends today'
              : 'Their term ends in ' + n + ' day' + (n === 1 ? '' : 's'),
      });
    });
  const rank = { missed: 0, over: 1, r14: 2, r30: 3 };
  return out.sort((a, b) => rank[a.k] - rank[b.k] || (a.day < b.day ? -1 : 1));
}

/* ---------- who left, and why ---------- */
/** Clients whose coaching ended, newest first, one row a client. @param {Term[]} terms */
export function leftRows(terms) {
  const seen = new Set();
  return terms
    .filter(t => t.closed === 'left' && !!t.ended_on)
    .sort((a, b) => (/** @type {string} */ (a.ended_on) > /** @type {string} */ (b.ended_on) ? -1 : 1))
    .filter(t => !seen.has(t.client_ref) && !!seen.add(t.client_ref));
}
/** The reasons counted, most given first: [[key, words, n]]. @param {Term[]} rows */
export function leftCounts(rows) {
  return LEFT_WHY.map(
    ([k, w]) => /** @type {[string, string, number]} */ ([k, w, rows.filter(t => t.left_why === k).length]),
  )
    .filter(x => x[2] > 0)
    .sort((a, b) => b[2] - a[2]);
}

/* ---------- by client ---------- */
/**
 * One row a client with a term or a payment: what they pay now as a month's worth, what came in altogether, what
 * is owed now and since when. Currencies are never added together.
 * @param {Term[]} terms @param {Pay[]} pays @param {Owed[]} owed @param {string} d
 */
export function byClient(terms, pays, owed, d) {
  /** @type {Record<string, { ref: string, name: string, since: string, term: Term|null, month: Record<string, number>,
   *   paid: Record<string, number>, out: Record<string, number>, missed: boolean, left: boolean, paused: boolean }>} */
  const m = {};
  const row = (/** @type {string} */ ref, name = '') =>
    (m[ref] = m[ref] || {
      ref,
      name,
      since: '',
      term: null,
      month: {},
      paid: {},
      out: {},
      missed: false,
      left: false,
      paused: false,
    });
  terms.forEach(t => {
    if (!t.client_ref) return;
    const r = row(t.client_ref, t.name);
    if (!r.name && t.name) r.name = t.name;
    if (!r.since || t.starts_on < r.since) r.since = t.starts_on;
    if (activeOn(t, d)) add(r.month, t.currency || 'EUR', monthWorth(t));
  });
  Object.values(m).forEach(r => {
    const mine = terms.filter(t => t.client_ref === r.ref);
    r.term = currentTerm(mine, d);
    r.left = !r.term && mine.some(t => t.closed === 'left');
    r.paused = !r.term && !r.left && !!pausedTerm(mine);
  });
  pays.forEach(p => {
    if (!p.client_ref) return;
    add(row(p.client_ref, p.who || '').paid, p.currency || 'EUR', p.amount);
  });
  (owed || [])
    .filter(o => o.client_ref && o.due <= d)
    .forEach(o => {
      const r = row(/** @type {string} */ (o.client_ref), o.name);
      add(r.out, o.currency, o.left);
      if (o.late > 0) r.missed = true;
    });
  return Object.values(m).sort((a, b) => (a.left === b.left ? (a.name < b.name ? -1 : 1) : a.left ? 1 : -1));
}

/* ---------- a won sale starts the client's fee ---------- */
/**
 * What Add a client first shows for someone who said yes in Sales, for the coach to check: the offer's own fee
 * and how often where the coach gave them; else a sale paid in one go is its agreed amount, paid in full; else
 * only the length. Nothing is worked out from instalments. @param {any} offer @param {any} sale
 * @returns {{ fee: string, every: string, len: string }}
 */
export function saleTerm(offer, sale) {
  const o = offer || {},
    months = Math.round(Number(o.months)) || 0,
    len = [3, 6, 12].includes(months) ? String(months) : '',
    fee = Number(o.fee),
    every = TERM_EVERY.some(e => e[0] === o.every) ? o.every : 'month';
  if (fee > 0) return { fee: String(fee), every: !len && every === 'full' ? 'month' : every, len };
  const value = sale && sale.value != null ? Number(sale.value) : Number(o.value),
    plan = (sale && sale.plan) || {},
    parts = (plan.dep ? 1 : 0) + (Array.isArray(plan.inst) ? plan.inst.length : Number(o.inst) || 1);
  if (value > 0 && len && parts <= 1) return { fee: String(value), every: 'full', len };
  return { fee: '', every: 'month', len };
}

/* ---------- export ---------- */
/** A cell a spreadsheet would run as a formula is kept as text. */
const cell = (/** @type {any} */ v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const csv = (/** @type {any[][]} */ rows) => rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
/** Payments as a CSV: one row a payment, as listed. @param {Pay[]} pays
 *  @param {(p: Pay) => string} who the client's or lead's name */
export function ledgerCsv(pays, who) {
  const how = Object.fromEntries(PAY_HOW.map(h => [h[0], h[1]])),
    kind = /** @type {Record<string, string>} */ ({ sale: 'Sale', fee: 'Fee', pack: 'Session pack', other: 'Other' });
  return csv([
    ['Date', 'Who', 'For', 'Amount', 'Currency', 'How', 'Reference', 'Note', 'Source'],
    ...(pays || []).map(p => [
      p.paid_on,
      who(p),
      kind[p.kind || 'fee'] || 'Payment',
      (Math.round(p.amount * 100) / 100).toFixed(2),
      p.currency || 'EUR',
      p.src === 'stripe' ? 'Stripe' : how[p.how || ''] || '',
      p.ref || '',
      p.note || '',
      p.src === 'stripe' ? 'From Stripe' : 'Typed in',
    ]),
  ]);
}
/** Terms as a CSV: one row a term, open and closed. @param {Term[]} terms */
export function termsCsv(terms) {
  const why = Object.fromEntries(LEFT_WHY.map(w => [w[0], w[1]])),
    out = Object.fromEntries(OUTCOMES.map(o => [o[0], o[1]])),
    every = Object.fromEntries(TERM_EVERY.map(e => [e[0], e[1]]));
  return csv([
    [
      'Client',
      'Started',
      'Term',
      'Ends',
      'Fee',
      'Currency',
      'Paid',
      'Closed on',
      'Closed as',
      'Outcome',
      'Why they left',
    ],
    ...(terms || []).map(t => [
      t.name || '',
      t.starts_on,
      t.kind === 'rolling' ? 'Rolling' : (t.len || '') + ' ' + t.kind,
      t.ends_on || '',
      t.fee == null ? '' : Number(t.fee).toFixed(2),
      t.currency || 'EUR',
      every[t.every || 'month'] || '',
      t.ended_on || '',
      t.closed === 'left' ? 'Left' : t.closed === 'renewed' ? 'Renewed' : t.closed === 'changed' ? 'Fee changed' : '',
      out[t.outcome || ''] || '',
      why[t.left_why || ''] || '',
    ]),
  ]);
}

/** Amounts by currency in words, each its own: "€1,200 and £90"; '' with none. */
export function trmMoneyWords(/** @type {Record<string, number>} */ o) {
  return Object.entries(o || {})
    .filter(([, v]) => v)
    .sort((a, b) => (a[0] === 'EUR' ? -1 : b[0] === 'EUR' ? 1 : a[0] < b[0] ? -1 : 1))
    .map(([k, v]) => amountWords(v, k))
    .join(' and ');
}

/* ---------- Money wave B1: the client's side, "Your coaching" ---------- */

/**
 * What a client is sent about their term, as the part `term` of coach_assign: dates and how it runs, and the fee
 * only where the coach chose to show it. Never what was paid, what is owed, a note or why anyone left. With the
 * switch off, or no open term, the part says only that: the client's app then draws nothing.
 * @param {Term|null} t the open term
 * @param {{ on?: any, fee?: any } | null | undefined} show the coach's switch for that client
 * @param {{ t?: string, url?: string, show?: any } | null} [how] the coach's own payment details
 * @returns {Record<string, any>}
 */
export function termForClient(t, show, how) {
  if (!show || !show.on) return { on: 0 };
  if (!t || t.ended_on) return { on: 1, none: 1 };
  const out = /** @type {Record<string, any>} */ ({
    on: 1,
    starts_on: t.starts_on,
    kind: t.kind,
    len: t.kind === 'rolling' ? null : t.len || null,
    ends_on: t.kind === 'rolling' ? null : t.ends_on || null,
    every: t.every,
  });
  if (show.fee && Number(t.fee) > 0) Object.assign(out, { fee: Number(t.fee), currency: t.currency || 'EUR' });
  // round two (18 Dec 2026): that a fee falls due, with no amount, so their app can say the next day; and the
  // coach's own payment details where the coach chose to show them (drawn on the web only on the client's side)
  if (Number(t.fee) > 0 && t.every !== 'full') out.due = 1;
  if (how && how.show && (how.t || how.url))
    out.how = {
      t: String(how.t || '').slice(0, 300),
      url: /^https:\/\//i.test(String(how.url || '')) ? String(how.url) : '',
    };
  return out;
}

/**
 * The lines of the client's "Your coaching" card, from the part their app was given. `cash` is false inside the
 * phone apps, where no amount is ever drawn. Returns [] when there is nothing to draw.
 * @param {any} part @param {string} d @param {boolean} cash @param {(s: string) => string} [fmtDay]
 * @returns {{ k: string, v: string }[]}
 */
export function termLines(part, d, cash, fmtDay = s => s) {
  if (!part || !part.on || part.none || !/^\d{4}-\d{2}-\d{2}$/.test(String(part.starts_on || ''))) return [];
  const t = /** @type {any} */ ({
    starts_on: part.starts_on,
    kind: TERM_KINDS.some(k => k[0] === part.kind) ? part.kind : 'rolling',
    len: Number(part.len) || null,
    ends_on: part.ends_on || null,
    every: TERM_EVERY.some(e => e[0] === part.every) ? part.every : 'month',
    fee: Number(part.fee) || 0,
    currency: CURRENCIES.some(c => c[0] === part.currency) ? part.currency : 'EUR',
  });
  const out = [{ k: 'Started', v: fmtDay(t.starts_on) }];
  if (t.kind === 'rolling') out.push({ k: 'Runs', v: 'Until you or your coach stop' });
  else {
    out.push({ k: 'Length', v: t.len + ' ' + (t.kind === 'weeks' ? 'week' : 'month') + (t.len === 1 ? '' : 's') });
    if (t.ends_on) out.push({ k: t.ends_on < d ? 'Ended' : 'Ends', v: fmtDay(t.ends_on) });
  }
  if (cash && t.fee > 0) out.push({ k: 'Fee', v: feeWords(t) });
  return out;
}

/* ---------- B4: by offer. Sales keeps the list of offers; a term names one by its id, so a name changed in Sales
   is the name here. A term naming no offer, or one since removed, is under "No offer", so the rows add up. ---------- */
/**
 * @param {Term[]} terms @param {{ id: string, n: string }[]} offers @param {string} d @param {string} from @param {string} to
 * @returns {{ id: string, n: string, clients: number, month: Record<string, number>, rate: { v: number, n: number } | null }[]}
 */
export function byOffer(terms, offers, d, from, to) {
  const names = new Map((offers || []).map(o => [o.id, o.n])),
    groups = new Map();
  for (const t of terms || []) {
    const id = t.offer_id && names.has(t.offer_id) ? t.offer_id : '';
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(t);
  }
  const rows = [];
  for (const [id, ts] of groups) {
    const on = ts.filter(t => activeOn(t, d)),
      month = /** @type {Record<string, number>} */ ({});
    for (const t of on) {
      const c = t.currency || 'EUR';
      month[c] = Math.round(((month[c] || 0) + monthWorth(t)) * 100) / 100;
    }
    rows.push({
      id,
      n: id ? /** @type {string} */ (names.get(id)) : 'No offer',
      clients: new Set(on.map(t => t.client_ref)).size,
      month,
      rate: renewalRate(ts, from, to),
    });
  }
  return rows.sort((a, b) => (!a.id ? 1 : !b.id ? -1 : b.clients - a.clients || a.n.localeCompare(b.n)));
}

/* ---------- B7: a pause moves the term ---------- */
/** The term whose fee is paused now: closed as paused and not yet started again. @param {Term[]} terms */
export function pausedTerm(terms) {
  return terms.some(t => !t.ended_on) ? null : terms.find(t => t.closed === 'paused' && !t.next_id) || null;
}
/** Can this term's fee be paused on day d? Not one paid in full, nor a fixed term already over. @param {Term|null} t */
export function canPause(t, /** @type {string} */ d) {
  return !!t && !t.ended_on && t.every !== 'full' && (t.kind === 'rolling' || (!!t.ends_on && t.ends_on > d));
}
/**
 * The fee paused, as client_term_pause does it: the term closes today as paused.
 * @param {Term[]} terms @param {string} id @param {string} d
 * @returns {{ ok: true, terms: Term[] } | { ok: false, err: string }}
 */
export function termPause(terms, id, d) {
  const t = terms.find(x => x.id === id);
  if (!t) return { ok: false, err: 'not found' };
  if (t.ended_on) return { ok: false, err: 'closed' };
  if (t.every === 'full') return { ok: false, err: 'full' };
  if (!canPause(t, d)) return { ok: false, err: 'ended' };
  const ended_on = t.starts_on > d ? t.starts_on : d;
  return { ok: true, terms: terms.map(x => (x === t ? { ...t, ended_on, closed: 'paused' } : x)) };
}
/** How many days a paused term's end would move if the fee started again on day d. @param {Term} t */
export const pauseDays = (t, /** @type {string} */ d) =>
  t && t.ended_on ? Math.max(0, daysBetween(t.ended_on, d)) : 0;
/**
 * The fee started again, as client_term_resume does it: a new term from today with the same fee, offer and sale;
 * a fixed term's end moves by the days paused when `move`, else stays.
 * @param {Term[]} terms @param {string} id @param {boolean} move @param {string} d
 * @returns {{ ok: true, terms: Term[], next: Term } | { ok: false, err: string }}
 */
export function termResume(terms, id, move, d) {
  const t = terms.find(x => x.id === id);
  if (!t) return { ok: false, err: 'not found' };
  if (t.closed !== 'paused' || t.next_id) return { ok: false, err: 'not_paused' };
  const ends_on = t.kind === 'rolling' || !t.ends_on ? null : plusDays(t.ends_on, move ? pauseDays(t, d) : 0);
  if (ends_on && ends_on <= d) return { ok: false, err: 'ended' };
  /** @type {Term} */ const next = {
    ...t,
    id: 'r:' + t.id + ':' + d,
    starts_on: d,
    ends_on,
    ended_on: null,
    closed: null,
    next_id: null,
    outcome: null,
    outcome_on: null,
    follow_on: null,
  };
  return { ok: true, next, terms: [next, ...terms.map(x => (x === t ? { ...t, next_id: next.id } : x))] };
}

/* ---------- B2: the renewal conversation (behind FEATURES.renewTalk) ---------- */
/** The two things a client can say, each one message in the conversation; nothing is agreed by a tap. */
export const RENEW_SAY = /** @type {const} */ ([
  ['carry', 'I\u2019d like to carry on', 'I\u2019d like to carry on after my current block ends.'],
  ['talk', 'Talk to my coach', 'Can we talk about what happens after my current block ends?'],
]);
/** Should the client's card offer them? From RENEW_AHEAD days before a fixed term ends until two weeks after.
 *  @param {any} part the `term` part the client was given @param {string} d */
export function renewAsk(part, d) {
  if (!part || !part.on || part.none || !/^\d{4}-\d{2}-\d{2}$/.test(String(part.ends_on || ''))) return false;
  const left = daysBetween(d, part.ends_on);
  return left <= RENEW_AHEAD && left >= -14;
}
