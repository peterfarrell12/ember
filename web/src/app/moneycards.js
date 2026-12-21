// @ts-check
// Money, wave C (21 December 2026): card payments through Ember for clients, asked for from a term or from one part
// of a sale's plan; money given back; who is at risk of not carrying on; Ember AI's renewal draft; a receipt for a
// payment the coach typed in. The rules only: nothing here knows about the screen.
//
// The rules: card payments are drawn as live only on Stripe's own answer (`cardsLive`), and stay "Not open yet"
// otherwise; only Stripe's signed notice marks anything paid, so asking and giving back change nothing here until
// it comes; nothing is sold inside the phone apps (the screens ask `trmCash()` before any of this); who is at risk
// is counted by rules from what the coach already holds, never by Ember AI, and the thresholds are Cillian's to
// check; a renewal draft names no amount and is never sent by itself; a receipt is for a payment the coach typed
// in, says so, and is not a VAT invoice.
import { renewalDraftCheck } from '../../../supabase/functions/_shared/renewal-draft.js';

export { renewalDraftCheck };

/**
 * Card payments are live for this coach only when the pay function says the server is set up, client payments are
 * switched on for them (the owner's `client_pay` setting and its testers), their Stripe account is connected and
 * Stripe says it can take payments.
 * @param {any} srv what the pay function's `account` action answered (PAY.srv)
 */
export const cardsLive = srv => !!(srv && srv.set_up && srv.connect !== false && srv.connected && srv.ready);

/* ---------- asking to pay ---------- */
/** What a term's "every" becomes on Stripe, as the pay function sends it. A full fee is one payment. */
export const ASK_EVERY = /** @type {Record<string, string>} */ ({
  week: 'a week',
  '4wk': 'every 4 weeks',
  month: 'a month',
  '3mo': 'every 3 months',
  '6mo': 'every 6 months',
  '12mo': 'a year',
  full: 'once',
});
/** Card payments through Ember run from 1 to 5,000 in euro or sterling: the pay function's own bounds. */
export const ASK_MIN = 1;
export const ASK_MAX = 5000;
/**
 * Whether a term can be asked for by card, and if not, why in words.
 * @param {{ fee?: number | null, currency?: string, every?: string, closed?: string | null, ends_on?: string | null } | null} t
 * @returns {{ ok: boolean, why: string }}
 */
export function askTermOk(t) {
  if (!t) return { ok: false, why: 'There is no term to ask for.' };
  if (t.closed) return { ok: false, why: 'This term has ended.' };
  const fee = Number(t.fee);
  if (!(fee > 0)) return { ok: false, why: 'Add a fee to the term first.' };
  if (!['EUR', 'GBP'].includes(String(t.currency || '').toUpperCase()))
    return { ok: false, why: 'Card payments are in euro or sterling.' };
  if (fee < ASK_MIN || fee > ASK_MAX) return { ok: false, why: 'Card payments through Ember are from 1 to 5,000.' };
  return { ok: true, why: '' };
}
/**
 * Whether one part of a sale's plan can be asked for by card: what is left of it, in euro or sterling, within bounds.
 * @param {{ k?: string, left?: number, lft?: number, currency?: string } | null} o a row of the schedule (owedRows or money_owed)
 */
export function askPartOk(o) {
  if (!o || o.k !== 'part') return false;
  const left = Number(o.left != null ? o.left : o.lft);
  return left >= ASK_MIN && left <= ASK_MAX && ['EUR', 'GBP'].includes(String(o.currency || '').toUpperCase());
}
/**
 * A name for what is asked, as the person paying will read it on Stripe's page. Never more than 60 characters.
 * @param {'term' | 'part'} k
 * @param {{ ref?: string, i?: number, of?: number }} [o] for a part: 'dep' or its id, and which of how many
 */
export function askName(k, o = {}) {
  if (k === 'term') return 'Coaching';
  if (o.ref === 'dep') return 'Deposit';
  return o.i && o.of ? `Payment ${o.i} of ${o.of}` : 'Payment';
}

/* ---------- giving money back ---------- */
/**
 * Whether a row of the ledger can be given back from Ember: a payment Stripe took (not a refund itself), more than
 * nothing, while card payments are live. A typed payment is the coach's own record: they change or remove it.
 * @param {{ src?: string, id?: string, amount?: number }} p
 * @param {boolean} live cardsLive
 */
export const canGiveBack = (p, live) =>
  !!(live && p && p.src === 'stripe' && Number(p.amount) > 0 && !/^refund:/.test(String(p.id || '')));
/**
 * An amount typed to give back, in cents, or null when it is not a whole amount above nought and at most what was paid.
 * @param {string} typed what the coach typed, like "40" or "40.50"
 * @param {number} paid what was paid, in the currency's units
 */
export function giveBackCents(typed, paid) {
  const s = String(typed == null ? '' : typed)
    .replace(/[€£,\s]/g, '')
    .trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const c = Math.round(Number(s) * 100),
    max = Math.round(Number(paid) * 100);
  return c >= 1 && c <= max ? c : null;
}

/* ---------- who is at risk of not carrying on ---------- */
/**
 * The figures the at-risk list counts from: Cillian's to check (decision 6 of the research). A term ending within
 * `days` with at least `missed` check-ins missed, a fee period that looks missed, or a light the coach set red.
 */
export const RISK = { days: 30, missed: 2 };
export const RISK_WORDS = /** @type {Record<string, string>} */ ({
  late: 'A payment looks missed',
  ending: 'Term ends soon and check-ins have slipped',
  red: 'You set their light to red',
});
/**
 * Who is at risk, by rules: each person with the reasons that hold, most reasons first, then the soonest end.
 * Counted, never scored, and never by Ember AI. Someone who left, a sample and the coach as their own client are
 * the screen's to leave out before they are given here.
 * @param {{ ref: string, name: string, late: boolean, ends: string | null, missed: number, red: boolean }[]} people
 *   ref: the term's client_ref. late: a fee period or plan part looks missed. ends: the open term's last day when it
 *   is a fixed term with no outcome recorded. missed: check-ins missed in a row (attention's count). red: the
 *   coach's own light is red.
 * @param {string} d today
 * @param {{ days: number, missed: number }} [cfg]
 * @returns {{ ref: string, name: string, why: string[], ends: string | null }[]}
 */
export function atRisk(people, d, cfg = RISK) {
  const soon = addDays(d, cfg.days);
  return people
    .map(p => {
      const why = [];
      if (p.late) why.push('late');
      if (p.ends && p.ends <= soon && (p.missed || 0) >= cfg.missed) why.push('ending');
      if (p.red) why.push('red');
      return { ref: p.ref, name: p.name, why, ends: p.ends || null };
    })
    .filter(r => r.why.length)
    .sort((a, b) => b.why.length - a.why.length || String(a.ends || '9').localeCompare(String(b.ends || '9')));
}

/* ---------- Ember AI's renewal draft ---------- */
/**
 * What Ember AI is told for a renewal draft: the first name, the weeks coached, when the term ends, and a line of
 * what the client shares, with every number in it listed for the check. Never an amount, a surname, a figure from
 * a watch or anything about a cycle: the screen gives only counts it already shows the coach.
 * @param {{ name: string, since: string | null, ends: string | null, parts: string[], goal?: string }} c
 *   parts: lines like "9 of 12 sessions" (compliance's own words), each already a count from what they share.
 * @param {string} d today
 */
export function renewVars(c, d) {
  const first =
      String(c.name || '')
        .trim()
        .split(/\s+/)[0] || 'there',
    weeks = c.since ? Math.max(1, Math.round(daysBetween(c.since, d) / 7)) : null,
    ends = !c.ends ? 'is coming to an end' : c.ends < d ? 'ended recently' : 'ends on ' + longDay(c.ends),
    week = c.parts.length ? c.parts.join('; ') : 'nothing they share can be counted',
    nums = new Set();
  if (weeks) nums.add(weeks);
  for (const p of c.parts) for (const m of p.match(/\d+(\.\d+)?/g) || []) nums.add(Number(m));
  if (c.ends) for (const m of longDay(c.ends).match(/\d+/g) || []) nums.add(Number(m));
  const v = /** @type {Record<string, string>} */ ({
    name: first,
    weeks: weeks ? String(weeks) : 'some',
    ends,
    week,
    nums: [...nums].join(','),
  });
  const g = String(c.goal || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  if (g) v.goal = g;
  return v;
}

/* ---------- a receipt for a typed payment ---------- */
/**
 * A one-page PDF receipt for a payment the coach typed in. Plain text in Helvetica, A4, made on the device: it is
 * never stored or sent by Ember, and says it is the coach's own record and not a VAT invoice.
 * @param {{ coach: string, who: string, amount: number, currency: string, on: string, what: string, how?: string,
 *   ref?: string, no: string, contact?: string }} r
 * @returns {Uint8Array}
 */
export function receiptPdf(r) {
  const lines = /** @type {[number, number, string][]} */ ([]),
    put = (/** @type {number} */ size, /** @type {number} */ y, /** @type {string} */ t) => lines.push([size, y, t]);
  let y = 780;
  put(20, y, 'Receipt');
  y -= 28;
  put(11, y, r.coach || 'Your coach');
  if (r.contact) put(10, (y -= 15), r.contact);
  y -= 34;
  const row = (/** @type {string} */ k, /** @type {string} */ v) => {
    if (!v) return;
    put(10, y, k);
    put(11, y - 14, v);
    y -= 38;
  };
  row('Receipt number', r.no);
  row('Received from', r.who);
  row('Date paid', longDay(r.on));
  row('For', r.what);
  row('Amount', moneyText(r.amount, r.currency));
  row('Paid by', r.how || '');
  row('Reference', r.ref || '');
  y -= 10;
  put(9, y, 'This is a receipt for a payment recorded by your coach. It is not a VAT invoice.');
  put(9, y - 13, 'Made with Ember Train.');
  const content = lines.map(([s, yy, t]) => `BT /F1 ${s} Tf 56 ${yy} Td (${pdfText(t)}) Tj ET`).join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const at = [];
  objs.forEach((o, i) => {
    at.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // one byte a character: the text was reduced to Windows-1252 by pdfText
  const b = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) b[i] = out.charCodeAt(i) & 255;
  return b;
}
/** A receipt's number: the payment's own id, short, so the same payment always has the same number. */
export const receiptNo = (/** @type {string} */ id) =>
  'R-' +
  String(id || '')
    .replace(/[^a-z0-9]/gi, '')
    .slice(0, 8)
    .toUpperCase();

/* text in a PDF string, reduced to Windows-1252: the euro sign is 0x80, the pound 0xA3; anything else outside it
   becomes a question mark, and brackets and backslashes are escaped */
function pdfText(/** @type {string} */ t) {
  let s = '';
  for (const ch of String(t).normalize('NFC')) {
    const c = ch.codePointAt(0) || 63;
    const b =
      ch === '€'
        ? 128
        : ch === '‘' || ch === '’'
          ? 39
          : ch === '“' || ch === '”'
            ? 34
            : ch === '–' || ch === '—'
              ? 45
              : c >= 32 && c < 127
                ? c
                : c >= 160 && c < 256
                  ? c
                  : 63;
    s += b === 40 || b === 41 || b === 92 ? '\\' + String.fromCharCode(b) : String.fromCharCode(b);
  }
  return s;
}
function moneyText(/** @type {number} */ v, /** @type {string} */ cur) {
  const sign = { EUR: '€', GBP: '£' }[String(cur || '').toUpperCase()] || '';
  const n = Math.abs(Number(v) || 0).toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (Number(v) < 0 ? '-' : '') + (sign ? sign + n : n + ' ' + String(cur || '').toUpperCase());
}
const MONTHS = 'January February March April May June July August September October November December'.split(' ');
function longDay(/** @type {string} */ d) {
  const [y, m, dd] = String(d || '')
    .split('-')
    .map(Number);
  return y && m && dd ? `${dd} ${MONTHS[m - 1]} ${y}` : '';
}
function addDays(/** @type {string} */ d, /** @type {number} */ n) {
  const t = new Date(d + 'T12:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
function daysBetween(/** @type {string} */ a, /** @type {string} */ b) {
  return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
}
