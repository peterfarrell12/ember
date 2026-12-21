// @ts-check
// Money wave B5: past payments brought in from a file (a bank's statement or Stripe's payments export), read on
// the coach's device as Moving to Ember reads a client list. Nothing here knows about the screen: text in, rows out.
//
// The rules: the file is read by its column headings, never guessed from its maker; only money coming in is
// taken (a payment out, a refund, a failed or pending charge is said and left out); a row is matched to a client
// only by an email the coach holds for them or by their exact full name, never by part of a name, and an
// unmatched row is said and left unticked; each row has a key made from what it says, so the same file brought
// in twice adds nothing the second time (the database refuses a key it already holds, money_pays_import).
import { parseCsv, dateReader, cellNum } from './importer.js';

export const IMPORT_MAX = 500;

const HEAD = {
  date: [/^(created|paid|payment|transaction|value|posted|booking)?[ _]?date\b/, /^created\b/, /^date\b/, /^when$/],
  amount: [/^(amount|gross|paid in|money in|credit|in)\b/, /^value$/],
  out: [/^(paid out|money out|debit|out)\b/],
  currency: [/^currency\b/, /^ccy$/],
  email: [/e-?mail/],
  name: [/^(customer )?name$/, /^(payer|from|counterparty|customer|client|payee)( name)?$/],
  desc: [/^(description|details|reference|narrative|memo|statement descriptor)\b/],
  status: [/^status$/],
  id: [/^(id|transaction id|payment id|charge id)$/],
};
/** Which column holds what, by its heading. @param {string[]} head */
export function payColumns(head) {
  const h = head.map(x =>
    String(x || '')
      .trim()
      .toLowerCase()
      .replace(/\s*\(.*?\)\s*/g, ' ')
      .trim(),
  );
  /** @type {Record<string, number>} */
  const at = {};
  for (const [k, res] of Object.entries(HEAD)) {
    for (const re of res) {
      const i = h.findIndex((x, j) => re.test(x) && !Object.values(at).includes(j));
      if (i >= 0) {
        at[k] = i;
        break;
      }
    }
  }
  return at;
}

/** A short key from what a row says, the same every time the same file is read. @param {string} s */
export function impKey(s) {
  let h1 = 0x811c9dc5,
    h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return 'imp:' + h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

const STATUS_OK = /^(paid|succeeded|success|complete|completed|settled|cleared|booked|)$/;
const low = (/** @type {any} */ s) =>
  String(s || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

/**
 * The rows of a file of payments.
 * @param {string} text @param {string} cur0 the currency a row with none is in
 * @returns {{ ok: boolean, err?: string, rows: { line: number, key: string, paid_on: string, amount: number,
 *   currency: string, email: string, name: string, desc: string }[], out: { line: number, why: string }[],
 *   unsure: boolean }}
 */
export function readPays(text, cur0 = 'EUR') {
  const all = parseCsv(String(text || ''));
  if (all.length < 2) return { ok: false, err: 'There are no rows in that file.', rows: [], out: [], unsure: false };
  const at = payColumns(all[0]);
  if (at.date == null || (at.amount == null && at.out == null))
    return {
      ok: false,
      err: 'Ember needs a date column and an amount column, with their headings in the first row.',
      rows: [],
      out: [],
      unsure: false,
    };
  const body = all.slice(1),
    dr = dateReader(body.map(r => r[at.date])),
    rows = [],
    out = [],
    seen = /** @type {Record<string, number>} */ ({}),
    cell = (/** @type {string[]} */ r, /** @type {string} */ k) => (at[k] == null ? '' : String(r[at[k]] || '').trim());
  body.forEach((r, i) => {
    const line = i + 2,
      day = dr.read(cell(r, 'date')),
      raw = cell(r, 'amount'),
      amt = raw ? cellNum(raw) : 0,
      paidOut = at.out != null ? cellNum(cell(r, 'out')) : 0;
    if (!day) return out.push({ line, why: 'No date Ember can read' });
    if (!STATUS_OK.test(low(cell(r, 'status')))) return out.push({ line, why: 'Not paid: ' + cell(r, 'status') });
    if (!(amt > 0)) return out.push({ line, why: paidOut > 0 || amt < 0 ? 'Money going out' : 'No amount' });
    if (amt > 100000) return out.push({ line, why: 'More than Ember takes in one payment' });
    if (rows.length >= IMPORT_MAX) return out.push({ line, why: 'Past the ' + IMPORT_MAX + ' Ember reads at once' });
    const currency = /^[A-Za-z]{3}$/.test(cell(r, 'currency')) ? cell(r, 'currency').toUpperCase() : cur0,
      email = low(cell(r, 'email')),
      name = cell(r, 'name').replace(/\s+/g, ' ').slice(0, 80),
      desc = cell(r, 'desc').replace(/\s+/g, ' ').slice(0, 120),
      amount = Math.round(amt * 100) / 100,
      base = [day, amount, currency, cell(r, 'id') || email || low(name) || low(desc)].join('|');
    seen[base] = (seen[base] || 0) + 1; // two alike on one day are two payments
    rows.push({ line, key: impKey(base + '|' + seen[base]), paid_on: day, amount, currency, email, name, desc });
  });
  return { ok: true, rows, out, unsure: dr.unsure };
}

/**
 * Each row's client: by an email the coach holds for them, else by their exact full name; never by part of a
 * name, and a name two clients share is not matched.
 * @param {{ email: string, name: string, desc: string }[]} rows
 * @param {{ ref: string, name: string, email?: string }[]} people
 * @returns {{ ref: string, by: 'email'|'name'|'' }[]}
 */
export function matchPays(rows, people) {
  const byMail = new Map(),
    byName = new Map();
  for (const p of people) {
    if (p.email) byMail.set(low(p.email), p.ref);
    const n = low(p.name);
    if (n.includes(' ')) byName.set(n, byName.has(n) && byName.get(n) !== p.ref ? null : p.ref);
  }
  return rows.map(r => {
    if (r.email && byMail.has(r.email)) return { ref: byMail.get(r.email), by: 'email' };
    for (const n of [low(r.name), low(r.desc)]) if (n && byName.get(n)) return { ref: byName.get(n), by: 'name' };
    return { ref: '', by: '' };
  });
}
