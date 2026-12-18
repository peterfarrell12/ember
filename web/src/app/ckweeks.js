// @ts-check
// Reading a client's check-ins over the weeks, and who holds one of the coach's forms. Plain functions on what
// the app already has (the check-ins a client sent, the forms a coach set), so they can be tested on their own.
// Nothing here goes anywhere: Ember AI is not asked, and what changed is worked out by comparing answers.

/** Where a form of each kind is kept in a client's record (CO.clients[id]). */
export const FORM_REC = /** @type {Record<string, string>} */ ({
  checkin: 'ck',
  consult: 'consult',
  screen: 'screen',
  self: 'self',
  daily: 'daily',
});

/** The number in an answer or a figure ("2,140 kcal" is 2140, "6 of 7" is 6), or null when there is none. */
export function ckNum(s) {
  const m = /-?\d+(?:\.\d+)?/.exec(String(s == null ? '' : s).replace(/(\d),(\d{3})/g, '$1$2'));
  return m ? +m[0] : null;
}
const isNum = s => /^\s*-?\d+(?:[.,]\d+)?\s*[a-z%]{0,6}\s*$/i.test(String(s));
const isYn = s => /^(yes|no)$/i.test(String(s).trim());

/**
 * How a question was answered across check-ins: 'num' when every answer given is a number (a scale, a count),
 * 'yn' when every one is Yes or No, otherwise 'text'.
 * @param {string[]} answers
 */
export function ckShape(answers) {
  const got = answers.filter(a => a != null && String(a).trim());
  if (!got.length) return 'text';
  if (got.every(isNum)) return 'num';
  if (got.every(isYn)) return 'yn';
  return 'text';
}

/**
 * The questions asked across a run of check-ins, the newest one's first, each with how it was answered and the
 * answer in each check-in.
 * @param {{ id: string, answers: { q: string, a: string }[] }[]} list newest first
 * @returns {{ q: string, shape: string, by: Record<string, string> }[]}
 */
export function ckQuestions(list) {
  /** @type {Map<string, Record<string, string>>} */
  const m = new Map();
  for (const k of list)
    for (const { q, a } of k.answers || []) {
      if (!q) continue;
      if (!m.has(q)) m.set(q, {});
      const by = /** @type {Record<string, string>} */ (m.get(q));
      by[k.id] = a == null ? '' : String(a);
    }
  return [...m].map(([q, by]) => ({ q, shape: ckShape(Object.values(by)), by }));
}

/**
 * What changed from one check-in to the one before: numbers that moved, a yes that became a no, and the figures
 * that came with them. Written answers are left for the coach to read.
 * @param {{ answers: { q: string, a: string }[], figures?: Record<string, string> }} now
 * @param {{ answers: { q: string, a: string }[], figures?: Record<string, string> } | null | undefined} was
 * @returns {{ t: string, from: string, to: string, d: number | null, fig: boolean }[]}
 */
export function ckChanges(now, was) {
  if (!now || !was) return [];
  const out = [],
    before = new Map((was.answers || []).map(x => [x.q, x.a]));
  for (const { q, a } of now.answers || []) {
    if (!before.has(q)) continue;
    const b = String(before.get(q) == null ? '' : before.get(q)),
      n = String(a == null ? '' : a);
    if (!n.trim() || !b.trim() || n.trim().toLowerCase() === b.trim().toLowerCase()) continue;
    if (isNum(n) && isNum(b)) {
      const d = /** @type {number} */ (ckNum(n)) - /** @type {number} */ (ckNum(b));
      if (d) out.push({ t: q, from: b.trim(), to: n.trim(), d: Math.round(d * 10) / 10, fig: false });
    } else if (isYn(n) && isYn(b)) out.push({ t: q, from: b.trim(), to: n.trim(), d: null, fig: false });
  }
  const f0 = was.figures || {},
    f1 = now.figures || {};
  for (const [l, v] of Object.entries(f1)) {
    if (f0[l] == null) continue;
    const x = ckNum(v),
      y = ckNum(f0[l]);
    if (x == null || y == null || x === y) continue;
    out.push({ t: l, from: String(f0[l]), to: String(v), d: Math.round((x - y) * 10) / 10, fig: true });
  }
  return out;
}

/** A date key (YYYY-MM-DD) some days after another. */
export const ckAddDays = (/** @type {string} */ k, /** @type {number} */ n) => {
  const d = new Date(k + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** The local date of a moment, as a key. */
export const ckDayOf = (/** @type {string} */ ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const daysBetween = (/** @type {string} */ a, /** @type {string} */ b) =>
  Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);

/**
 * How late each check-in came in, in whole days after its day (0 is on its day or before; the day after is
 * still counted on time, since a check-in set for the evening is often sent the next morning).
 * @param {{ week: string, created_at: string }} k
 * @param {number} wd the day it is ready, 0 Monday to 6 Sunday
 */
export const ckLateDays = (k, wd) => Math.max(0, daysBetween(ckAddDays(k.week, wd || 0), ckDayOf(k.created_at)));

/**
 * Of the last ten check-ins, how many came in on time (on their day or the day after).
 * @param {{ week: string, created_at: string }[]} list
 * @param {number} wd
 */
export function ckOnTime(list, wd) {
  const last = list.slice(0, 10);
  return { on: last.filter(k => ckLateDays(k, wd) <= 1).length, of: last.length };
}

/**
 * The coach's middle reply time, in hours, over the check-ins they have answered (null before any).
 * @param {{ created_at: string, feedback_at?: string | null }[]} list
 */
export function ckReplyHours(list) {
  const hs = list
    .filter(k => k.feedback_at && k.created_at)
    .map(k => (Date.parse(/** @type {string} */ (k.feedback_at)) - Date.parse(k.created_at)) / 36e5)
    .filter(h => h >= 0)
    .sort((a, b) => a - b);
  if (!hs.length) return null;
  const m = hs.length >> 1;
  return hs.length % 2 ? hs[m] : (hs[m - 1] + hs[m]) / 2;
}
/** A reply time in words: "within the hour", "about 5 hours", "about 2 days". */
export const ckHoursWords = (/** @type {number | null} */ h) =>
  h == null
    ? ''
    : h < 1
      ? 'within the hour'
      : h < 36
        ? `about ${Math.round(h)} hour${Math.round(h) === 1 ? '' : 's'}`
        : `about ${Math.round(h / 24)} days`;

/**
 * The questions of a form as they would be sent, for telling whether a change to it means anything to clients.
 * @param {{ qs: any[] }} f
 */
export const formQsKey = f => JSON.stringify((f && f.qs) || []);

/**
 * The clients who have this form set, from the coach's record of each: the form's id where it was set from the
 * Forms page or the client's sheet, or, for one set before forms were tracked, the same kind and title.
 * @param {{ id: string, kind: string, link?: string }[]} clients
 * @param {Record<string, any>} recs CO.clients
 * @param {{ id: string, kind: string, title: string }} form
 */
export function formHolders(clients, recs, form) {
  const k = FORM_REC[form.kind];
  if (!k) return [];
  return clients.filter(c => {
    const r = (recs[c.id] || {})[k];
    return !!(
      c.kind === 'live' &&
      c.link &&
      r &&
      r.qs &&
      r.qs.length &&
      (r.fid ? r.fid === form.id : r.title === form.title)
    );
  });
}

/* ---------- sections in a form, and its answers as a file ---------- */
/** The longest a section heading may be. */
export const SEC_MAX = 60;

/**
 * A question with its section heading tidied: a heading starts a section before that question, and a blank one
 * is no heading. A form with no headings reads exactly as before.
 * @template {{ sec?: string }} Q
 * @param {Q} q
 * @returns {Q}
 */
export function secClean(q) {
  const s = typeof q.sec === 'string' ? q.sec.replace(/\s+/g, ' ').trim().slice(0, SEC_MAX) : '';
  const out = { ...q };
  if (s) out.sec = s;
  else delete out.sec;
  return out;
}

/** A cell a spreadsheet would run as a formula is kept as text, and one with a comma or quote is quoted. */
const csvCell = v => {
  const s = String(v == null ? '' : v);
  const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
};

/**
 * Every answer to one form as a CSV: a row an answer, a column a question (under the wording it was answered
 * with), the client's name and the date first. Only what the coach already sees; nothing is worked out.
 * @param {{ id: string, answers: { q: string, a: string }[] }[]} list
 * @param {(k: any) => [string, string]} meta the client's name and the date of one answer
 */
export function ckAnswersCsv(list, meta) {
  const qs = ckQuestions(list);
  return [['Client', 'Date', ...qs.map(q => q.q)], ...list.map(k => [...meta(k), ...qs.map(q => q.by[k.id] || '')])]
    .map(r => r.map(csvCell).join(','))
    .join('\r\n');
}
