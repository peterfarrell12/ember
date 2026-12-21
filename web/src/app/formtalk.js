// @ts-check
/* Changing a form by talking to Ember AI: what kind of form the coach's words ask for, the reply laid into the
   form on the page, and what changed worked out by comparing. Nothing here draws, stores or sends anything; the
   screens are in 08vu-formtalk.js and the reply's shape is checked by
   supabase/functions/_shared/form-draft.js, on the server and again in the app.

   Ember AI is sent a question's words, kind, choices, unit and whether it is needed. Everything else a coach sets
   on a question (its section, the part of the profile it fills, when it is asked, Wellness) stays in the app, so
   it is carried over here from the question it was on. */

/** @typedef {{ t: string, k: string, o?: string[], u?: string, r?: number, f?: string, w?: string, sec?: string,
 *   if?: { q: string, v: string }, ai?: number }} Q */

const low = (/** @type {any} */ s) =>
  String(s || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
const words = (/** @type {string} */ s) => new Set(low(s).match(/[\p{L}\d']{3,}/gu) || []);
/* whether two questions are one question said another way: the same kind, and half their words the same */
const alike = (/** @type {Q} */ a, /** @type {Q} */ b) => {
  if (a.k !== b.k) return false;
  const x = words(a.t),
    y = words(b.t),
    same = [...x].filter(w => y.has(w)).length;
  return !!same && same / Math.min(x.size, y.size) >= 0.5;
};

const N_WORD = { three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
/**
 * What the words in the box ask for: which kind of form and about how many questions. 'screen' is a health
 * screening, which Ember AI never drafts.
 * @param {string} text @returns {{ kind: 'checkin' | 'consult' | 'self' | 'daily' | 'screen', n: number }}
 */
export function formAsk(text) {
  const t = low(text),
    kind = /\b(par-?q\+?|(health|medical|pre-?exercise|injury) (screening|screen|history|questionnaire))\b/.test(t)
      ? 'screen'
      : /\b(consultation|consult|onboarding|intake|sign[- ]?up|(new|first)[- ](client|call|time)s?)\b/.test(t)
        ? 'consult'
        : /\b(daily|every day|each day|every (morning|evening|night))\b/.test(t)
          ? 'daily'
          : /\bself[- ](check|review|reflect)|\bfor themselves\b/.test(t)
            ? 'self'
            : 'checkin',
    m = /\b(\d{1,2}|three|four|five|six|seven|eight|nine|ten|twelve)(?:[- ]\w+)? questions?\b/.exec(t),
    said = m ? +m[1] || /** @type {any} */ (N_WORD)[m[1]] : 0,
    n =
      said >= 2 && said <= 30
        ? said
        : /\b(short|shorter|quick|brief|under (a|one|two|1|2) min\w*)\b/.test(t)
          ? 5
          : /\b(long|detailed|thorough|in[- ]depth|full)\b/.test(t)
            ? 12
            : 8;
  return { kind, n: kind === 'daily' ? Math.min(n, 6) : n };
}

/** The form as Ember AI is given it. */
export const formOut = (/** @type {string} */ title, /** @type {Q[]} */ qs) =>
  JSON.stringify({
    title,
    qs: qs.map(({ t, k, o, u, r }) => ({ t, k, ...(o ? { o } : {}), ...(u ? { u } : {}), ...(r ? { r } : {}) })),
  });

/* choices sent back whole, or cut to the length and number a draft may hold, are the coach's own choices */
const sameChoices = (/** @type {string[]} */ was, /** @type {string[]} */ now) =>
  was.length >= now.length &&
  (was.length === now.length || now.length === 8) &&
  now.every((x, i) => low(x) === low(String(was[i]).slice(0, 40)));

/** Which question of the old form each new one is: its place there, or -1. Same words first, then a rewording
 *  that sits between the same neighbours. */
function pairUp(/** @type {Q[]} */ was, /** @type {Q[]} */ now) {
  const at = now.map(q => was.findIndex(w => low(w.t) === low(q.t))),
    used = new Set(at.filter(i => i >= 0));
  now.forEach((q, i) => {
    if (at[i] >= 0) return;
    let lo = -1,
      hi = was.length;
    for (let j = i - 1; j >= 0 && lo < 0; j--) lo = at[j];
    for (let j = i + 1; j < now.length && hi === was.length; j++) if (at[j] >= 0) hi = at[j];
    if (hi < lo) hi = was.length;
    for (let j = lo + 1; j < hi; j++)
      if (!used.has(j) && alike(was[j], q)) {
        at[i] = j;
        used.add(j);
        return;
      }
  });
  return at;
}

/**
 * Ember AI's questions laid into the form: a question that stands, or is only reworded, keeps what the coach set
 * on it. New and changed ones are marked `ai` until the form is saved.
 * @param {Q[]} was @param {Q[]} got @returns {Q[]}
 */
export function formIn(was, got) {
  const at = pairUp(was, got),
    out = got.map((g, i) => {
      const w = at[i] >= 0 ? was[at[i]] : null;
      if (!w) return { ...g, ai: 1 };
      /** @type {Q} */
      const q = { ...w, t: g.t, k: g.k };
      delete q.ai;
      delete q.r;
      if (g.r) q.r = 1;
      if (g.o) q.o = w.o && sameChoices(w.o, g.o) ? w.o : g.o;
      else delete q.o;
      if (g.k === 'num') {
        if (g.u) q.u = g.u;
      } else {
        delete q.u;
        delete q.w;
      }
      // asked with another kind of answer or other choices, it no longer reads into the profile
      if (q.f && (g.k !== w.k || (g.o && q.o !== w.o))) delete q.f;
      if (changedOf(w, q)) q.ai = 1;
      return q;
    });
  // a section's heading stays with the section when the question it stood on goes
  was.forEach((w, j) => {
    if (typeof w.sec !== 'string' || at.includes(j)) return;
    for (let k = j + 1; k < was.length && typeof was[k].sec !== 'string'; k++) {
      const i = at.indexOf(k);
      if (i >= 0) return void (out[i].sec = w.sec);
    }
  });
  // "only if" names the question it hangs on by its words: follow a rewording, and ask always when it is gone
  out.forEach((q, i) => {
    if (!q.if) return;
    const v = q.if.v,
      j = was.findIndex(w => low(w.t) === low(/** @type {any} */ (q.if).q)),
      p = at.indexOf(j),
      on = p >= 0 && p < i ? out[p] : null;
    if (on && (on.k === 'yn' || (on.o || []).includes(v))) q.if = { q: on.t, v };
    else delete q.if;
  });
  return out;
}

/* what is different about a question that stayed, or '' */
function changedOf(/** @type {Q} */ w, /** @type {Q} */ q) {
  if (low(w.t) !== low(q.t)) return 'words';
  if (w.k !== q.k) return 'kind';
  if (JSON.stringify(w.o || []) !== JSON.stringify(q.o || [])) return 'choices';
  if ((w.u || '') !== (q.u || '')) return 'unit';
  if (!!w.r !== !!q.r) return 'need';
  return '';
}

const short = (/** @type {string} */ s) => '“' + (s.length > 70 ? s.slice(0, 68).trim() + '…' : s) + '”';
/**
 * What changed between two versions of a form, in lines. Worked out by comparing, never taken from what Ember AI
 * says it did.
 * @param {{ title: string, qs: Q[] }} before @param {{ title: string, qs: Q[] }} after
 * @param {Record<string, string>} kinds a kind of answer in words
 */
export function formDiff(before, after, kinds, max = 7) {
  const at = pairUp(before.qs, after.qs),
    /** @type {string[]} */ lines = [];
  if (before.title !== after.title) lines.push('Named ' + short(after.title));
  after.qs.forEach((q, i) => {
    const w = at[i] >= 0 ? before.qs[at[i]] : null;
    if (!w) return void lines.push('Added ' + short(q.t));
    const c = changedOf(w, q);
    if (c === 'words') lines.push(`Reworded ${short(w.t)} to ${short(q.t)}`);
    else if (c === 'kind') lines.push(`${short(q.t)} is now answered with: ${(kinds[q.k] || q.k).toLowerCase()}`);
    else if (c === 'choices') lines.push(`Changed the choices for ${short(q.t)}`);
    else if (c === 'unit') lines.push(`${short(q.t)} is now in ${q.u || 'no unit'}`);
    else if (c === 'need') lines.push(`${short(q.t)} is ${q.r ? 'now needed' : 'no longer needed'}`);
  });
  before.qs.forEach((w, j) => {
    if (!at.includes(j)) lines.push('Took out ' + short(w.t));
  });
  const kept = at.filter(i => i >= 0);
  if (kept.some((x, i) => i && x < kept[i - 1])) lines.push('The order changed');
  return { lines: lines.slice(0, max), more: Math.max(0, lines.length - max) };
}

/** Whether the coach's words ask for the form to be called something else. */
export const formNames = (/** @type {string} */ ask) => /\b(names?|rename|call (it|this)|titles?)\b/i.test(ask);
