// @ts-check
// Money, round two (18 December 2026): the rules behind the monthly job, the coach's own payment details, the
// client's "I've paid" and the strip that says what is switched on. Nothing here knows about the screen.
//
// The rules: every amount is the coach's own typing or Stripe's and is said to be; what is expected is marked
// Expected and is never counted as collected; a message from a client is never a payment, only a reason to look;
// nothing is sent to anyone by itself; no amount goes into a reminder's words, a notification or a row in To do.
import { dueDates, plusDays, MISSED_AFTER, TERM_EVERY } from './terms.js';

const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The last day of d's month. */
export function monthEnd(/** @type {string} */ d) {
  const [y, m] = d.split('-').map(Number),
    last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
}

/* ---------- the coach's own payment details ---------- */
export const HOW_MAX = 300;
/**
 * What a coach writes about how to pay them (an IBAN, a Revolut name, a sort code) and one link of their own.
 * The words are kept as written, trimmed; the link only if it is https. Null when there is nothing.
 * @returns {{ t: string, url: string } | null}
 */
export function payHowClean(/** @type {any} */ o) {
  if (!o || typeof o !== 'object') return null;
  const t = String(o.t || '')
      .replace(/\r/g, '')
      .trim()
      .slice(0, HOW_MAX),
    u = String(o.url || '').trim(),
    url = /^https:\/\/[^\s<>"']{3,200}$/i.test(u) ? u : '';
  return t || url ? { t, url } : null;
}
/** Was a link typed that is not https? Said to the coach, never kept. */
export const payHowBadUrl = (/** @type {string} */ u) => !!String(u || '').trim() && !payHowClean({ url: u });

/** The words a reminder starts from: friendly, no amount, and the coach's own way to pay where they set one. */
export function remindWords(/** @type {string} */ first, /** @type {{ t: string, url: string } | null} */ how) {
  const h = payHowClean(how);
  const base = `Hi ${first || 'there'}, a quick note that your payment is due. Let me know if anything has changed or if it is easier another way.`;
  if (!h) return base;
  return base + '\n\nYou can pay me here:\n' + [h.t, h.url].filter(Boolean).join('\n');
}

/* ---------- This month: everything owed up to the end of the month, to tick off ---------- */
/**
 * @typedef {{ k: 'fee'|'part', id: string, lead?: string|null, client_ref?: string|null, name?: string, ref?: string|null,
 *   due: string, amount: number, left: number, currency?: string }} OwedRow
 */
/**
 * The rows of "This month" from the schedule read up to the month's end (money_owed_ahead): one line a fee or plan
 * part, owed now or falling due before the month is out. `take` is what ticking it logs: one period (or what is
 * left of it); `on` is the day it is logged on: its own day once that has come, else today, since a payment can
 * never be in the future; `late` says it is past the missed line; `soon` that its day has not come yet.
 * @param {OwedRow[]} ahead @param {string} d
 */
export function monthRows(ahead, d) {
  const end = monthEnd(d),
    lateLine = plusDays(d, -MISSED_AFTER);
  return (ahead || [])
    .filter(o => o && DAY.test(o.due) && o.due <= end && Number(o.left) > 0)
    .map(o => {
      const left = Number(o.left),
        amount = Number(o.amount) || left;
      return {
        ...o,
        key: o.k + ':' + o.id + ':' + (o.ref || o.due),
        take: r2(Math.min(left, amount)),
        on: o.due <= d ? o.due : d,
        late: o.due < lateLine,
        soon: o.due > d,
        currency: o.currency || 'EUR',
      };
    })
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : String(a.name) < String(b.name) ? -1 : 1));
}
/** Where a ticked row is logged: a fee on the client's term, a plan part on its sale (a lead with no term yet). */
export function tickPlan(
  /** @type {ReturnType<typeof monthRows>[number]} */ r,
  /** @type {'due'|'today'} */ when,
  /** @type {string} */ d,
  how = 'bank',
) {
  const on = when === 'today' ? d : r.on;
  if (r.k === 'part' && !r.client_ref)
    return { fn: 'sales_pay_put', args: { p_sale: r.id, p: { amount: r.take, on, ref: r.ref || null, how } } };
  return {
    fn: 'money_pay_put',
    args: {
      p: {
        amount: r.take,
        currency: r.currency,
        paid_on: on,
        kind: 'fee',
        how,
        term_id: r.k === 'fee' ? r.id : null,
        client_ref: r.client_ref || null,
        note: 'Ticked off in This month',
      },
    },
  };
}

/* ---------- Coming in: what falls due over the next days, marked Expected ---------- */
/**
 * @param {any[]} terms the coach's terms
 * @param {any[]} pays the one ledger
 * @param {OwedRow[]} ahead the schedule up to d + days (plan parts come from it, one row a part)
 * @param {string} d today
 * @param {number} days how far ahead
 * @returns {{ weeks: { from: string, to: string, rows: { name: string, due: string, amount: number, currency: string, k: string }[], sum: Record<string, number> }[], sum: Record<string, number>, n: number }}
 */
export function comingIn(terms, pays, ahead, d, days = 30) {
  const end = plusDays(d, days),
    rows = /** @type {{ name: string, due: string, amount: number, currency: string, k: string }[]} */ ([]),
    planLast = /** @type {Record<string, string>} */ ({});
  (ahead || [])
    .filter(o => o && o.k === 'part' && DAY.test(o.due))
    .forEach(o => {
      if (!planLast[o.id] || o.due > planLast[o.id]) planLast[o.id] = o.due;
      if (o.due > d && o.due <= end && Number(o.left) > 0)
        rows.push({
          name: o.name || '',
          due: o.due,
          amount: r2(Number(o.left)),
          currency: o.currency || 'EUR',
          k: 'part',
        });
    });
  (terms || []).forEach(t => {
    const fee = Number(t.fee) || 0,
      cur = t.currency || 'EUR';
    if (!(fee > 0) || t.ended_on) return;
    const stop = t.sale_id ? planLast[t.sale_id] || '' : '',
      past = dueDates(t, d).filter(x => !stop || x > stop),
      next = dueDates(t, end).filter(x => x > d && (!stop || x > stop));
    if (!next.length) return;
    // paid ahead: what came in beyond the periods already due goes against the next ones first
    const paid = (pays || [])
      .filter(p => p.term_id === t.id && (p.kind || 'fee') === 'fee' && (p.currency || 'EUR') === cur)
      .reduce((a, p) => a + (Number(p.amount) || 0), 0);
    let credit = Math.max(paid - past.length * fee, 0);
    next.forEach(x => {
      const owe = r2(Math.max(fee - credit, 0));
      credit = Math.max(credit - fee, 0);
      if (owe > 0) rows.push({ name: t.name || '', due: x, amount: owe, currency: cur, k: 'fee' });
    });
  });
  rows.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.name < b.name ? -1 : 1));
  const weeks = /** @type {ReturnType<typeof comingIn>['weeks']} */ ([]),
    sum = /** @type {Record<string, number>} */ ({});
  for (let from = plusDays(d, 1); from <= end; from = plusDays(from, 7)) {
    const to = plusDays(from, 6) < end ? plusDays(from, 6) : end,
      wk = rows.filter(r => r.due >= from && r.due <= to),
      s = /** @type {Record<string, number>} */ ({});
    wk.forEach(r => {
      s[r.currency] = r2((s[r.currency] || 0) + r.amount);
      sum[r.currency] = r2((sum[r.currency] || 0) + r.amount);
    });
    weeks.push({ from, to, rows: wk, sum: s });
  }
  return { weeks, sum, n: rows.length };
}

/* ---------- the client's side ---------- */
/**
 * The next day the fee falls due after d, from what the client is shown of their term (`due` says there is a fee,
 * with no amount). Paid in full, closed, ended or nothing to go on: ''.
 */
export function nextDueOf(/** @type {any} */ part, /** @type {string} */ d) {
  if (!part || !part.on || part.none || !part.due || !DAY.test(String(part.starts_on || ''))) return '';
  const every = TERM_EVERY.some(e => e[0] === part.every) ? part.every : 'month';
  if (every === 'full') return '';
  const stop = part.ends_on && DAY.test(part.ends_on) ? part.ends_on : '',
    t = { fee: 1, every, starts_on: part.starts_on, ended_on: stop || null },
    x = dueDates(/** @type {any} */ (t), plusDays(d, 400)).find(v => v > d);
  return x || '';
}

/**
 * The day an "I've paid" is for: the latest day the fee fell due up to a week from now (paying a little early
 * counts), or '' when nothing has fallen due yet.
 */
export function payForOf(/** @type {any} */ part, /** @type {string} */ d) {
  if (!part || !part.on || part.none || !part.due || !DAY.test(String(part.starts_on || ''))) return '';
  const every = TERM_EVERY.some(e => e[0] === part.every) ? part.every : 'month';
  if (every === 'full') return '';
  const stop = part.ends_on && DAY.test(part.ends_on) ? part.ends_on : '',
    t = { fee: 1, every, starts_on: part.starts_on, ended_on: stop || null },
    all = dueDates(/** @type {any} */ (t), plusDays(d, 7));
  return all.length ? all[all.length - 1] : '';
}

/** The message "I've paid" sends: about their coaching, the day it was for, no amount. */
export const PAID_REF = (/** @type {string} */ due) => ({ k: 'term', id: 'paid', d: DAY.test(due) ? due : '' });
export const paidWords = (/** @type {string} */ dueWords) => (dueWords ? `I've paid for ${dueWords}.` : `I've paid.`);

/**
 * Clients who said they paid since anything was last logged for them: the newest such message in their thread
 * (written by them, ref k 'term', id 'paid'), later than their last logged payment and than one put aside.
 * @param {{ f: string, ts: number, id: string, ref?: any }[]} thread @param {string} lastPaid the newest paid_on logged for them, or ''
 * @param {string} aside the id of a message the coach put aside, or ''
 * @param {number} [lastAt] when the newest payment for them was logged (ms), 0 if not known
 * @returns {{ id: string, ts: number, d: string } | null}
 */
export function saysPaid(thread, lastPaid, aside, lastAt = 0) {
  const m = (thread || [])
    .filter(x => x && x.f === 'u' && x.ref && x.ref.k === 'term' && x.ref.id === 'paid')
    .sort((a, b) => b.ts - a.ts)[0];
  if (!m || m.id === aside) return null;
  const day = new Date(m.ts).toISOString().slice(0, 10),
    forDay = (m.ref && DAY.test(m.ref.d) && m.ref.d) || day;
  // anything logged after the message was sent, or dated on or after the day it was for (a payment ticked off on
  // its own due day, or brought in from a bank file, is dated before the message)
  if (lastAt && lastAt > m.ts) return null;
  if (lastPaid && lastPaid >= (forDay < day ? forDay : day)) return null;
  return { id: m.id, ts: m.ts, d: (m.ref && m.ref.d) || '' };
}

/* ---------- what is switched on ---------- */
/**
 * The strip at the top of Money: each way money reaches the coach in a word. Card payments read Live only when
 * Stripe's own answer says the coach's account can take them; until the owner switches them on they wait.
 * @param {{ srv: any, asked: boolean, how: any, shown: number, clients: number }} f
 * @returns {{ k: 'typed'|'how'|'cards'|'shown', t: string, w: string, tone: 'good'|'wait'|'none' }[]}
 */
export function moneyLive(f) {
  const s = f.srv,
    cards = !f.asked
      ? { w: 'Checking', tone: /** @type {const} */ ('none') }
      : !s || !s.set_up || s.connect === false
        ? { w: 'Not open yet', tone: /** @type {const} */ ('wait') }
        : !s.connected
          ? { w: 'Not connected', tone: /** @type {const} */ ('none') }
          : !s.ready
            ? { w: 'Finish in Stripe', tone: /** @type {const} */ ('wait') }
            : { w: 'Live', tone: /** @type {const} */ ('good') };
  return [
    { k: 'typed', t: 'Payments you log', w: 'Live', tone: 'good' },
    {
      k: 'how',
      t: 'Your payment details',
      w: payHowClean(f.how) ? 'Set' : 'Not set',
      tone: payHowClean(f.how) ? 'good' : 'none',
    },
    {
      k: 'shown',
      t: 'Clients who see their term',
      w: f.clients ? `${f.shown} of ${f.clients}` : 'No clients yet',
      tone: f.shown ? 'good' : 'none',
    },
    { k: 'cards', t: 'Card payments in Ember', w: cards.w, tone: cards.tone },
  ];
}
/** The line under the strip while card payments wait on Ember: no date promised. */
export const CARDS_NOT_OPEN =
  'Card payments through Ember are not switched on yet. Clients pay you the way they do today, and you log it here.';
