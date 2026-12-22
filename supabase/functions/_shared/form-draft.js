// @ts-check
// A form Ember AI drafted for a coach, checked before anyone sees it. The server runs this on Ember AI's reply
// before sending it back, and the app runs it again on what arrives, so a draft can only ever hold Ember's own
// kinds of question, within the builder's limits. Anything else is dropped; a draft with nothing usable left
// is refused (null), and the coach is told it did not work.

/** The kinds of answer a form can ask for: the same eleven as the builder (Q_KINDS in 08m-forms.js). */
export const FORM_Q_KINDS = ['long', 'text', 'num', 'scale', 'scale5', 'one', 'many', 'yn', 'date', 'meas', 'photo'];
/** The kinds of form Ember AI may draft. A health screening is not one: its wording is the coach's to check with their insurer. */
export const FORM_DRAFT_KINDS = ['checkin', 'daily', 'consult', 'self'];
/** How many questions each length asks for. */
export const FORM_DRAFT_LENGTHS = { quick: 5, standard: 8, thorough: 12 };
export const FORM_DRAFT_MAX = 30; // the builder's own limit, so a long form changed by talking keeps every question

const clean = (s, n) =>
  String(s == null ? '' : s)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

/* Ember AI now and then names a question's parts in its own way ("question" for "t", "type" for "k", "options"
   for "o"). Those are read as what they plainly are, so a good draft is not thrown away for its spelling; the
   kinds and limits below are checked all the same. */
const KIND_ALIAS = {
  textarea: 'long',
  paragraph: 'long',
  longtext: 'long',
  long_text: 'long',
  short: 'text',
  string: 'text',
  shorttext: 'text',
  short_text: 'text',
  number: 'num',
  numeric: 'num',
  scale10: 'scale',
  rating: 'scale',
  slider: 'scale',
  single: 'one',
  choice: 'one',
  select: 'one',
  radio: 'one',
  multi: 'many',
  multiple: 'many',
  checkbox: 'many',
  checkboxes: 'many',
  yesno: 'yn',
  yes_no: 'yn',
  boolean: 'yn',
  bool: 'yn',
  measurement: 'meas',
  measurements: 'meas',
  photos: 'photo',
  image: 'photo',
};
/** @param {any} q */
function formQ(q) {
  if (typeof q === 'string') return { t: q, k: 'long' };
  if (!q || typeof q !== 'object') return null;
  const k0 = String(q.k || q.kind || q.type || '')
    .toLowerCase()
    .trim();
  return {
    t: q.t != null ? q.t : q.q != null ? q.q : q.question != null ? q.question : q.text != null ? q.text : q.label,
    k: KIND_ALIAS[k0] || k0,
    o: Array.isArray(q.o) ? q.o : Array.isArray(q.options) ? q.options : q.choices,
    u: q.u != null ? q.u : q.unit,
    r: q.r != null ? q.r : q.required,
  };
}

/**
 * @param {any} raw what Ember AI sent back: { title, qs: [{ t, k, o?, u?, r? }] }
 * @param {number} [max] the most questions kept: thirty, the builder's limit, unless a caller says fewer
 * @returns {{ title: string, qs: { t: string, k: string, o?: string[], u?: string, r?: number }[], say?: string } | null}
 */
export function formDraftCheck(raw, max = FORM_DRAFT_MAX) {
  if (!raw || typeof raw !== 'object') return null;
  const list = Array.isArray(raw.qs) ? raw.qs : Array.isArray(raw.questions) ? raw.questions : null;
  if (!list) return null;
  const seen = new Set(),
    qs = [];
  for (const q0 of list) {
    if (qs.length >= max) break;
    const q = formQ(q0);
    if (!q) continue;
    const t = clean(q.t, 160),
      k = String(q.k || '');
    if (t.length < 3 || !FORM_Q_KINDS.includes(k) || seen.has(t.toLowerCase())) continue;
    /** @type {{ t: string, k: string, o?: string[], u?: string, r?: number }} */
    const out = { t, k };
    if (k === 'one' || k === 'many') {
      const o = (Array.isArray(q.o) ? q.o : [])
        .map(x => clean(x, 40))
        .filter(Boolean)
        .filter((x, i, a) => a.indexOf(x) === i)
        .slice(0, 8);
      if (o.length < 2) continue; // a choice with nothing to choose between is not a question
      out.o = o;
    }
    if (k === 'num') {
      const u = clean(q.u, 12);
      if (u) out.u = u;
    }
    if (q.r === 1 || q.r === true) out.r = 1;
    seen.add(t.toLowerCase());
    qs.push(out);
  }
  if (!qs.length) return null;
  // what Ember AI says it did, shown in the conversation beside what Ember works out itself
  const say = clean(raw.say, 300);
  return { title: clean(raw.title, 60) || 'Check-in', qs, ...(say ? { say } : {}) };
}
