// @ts-check
// A form Ember AI drafted for a coach, checked before anyone sees it. The server runs this on Ember AI's reply
// before sending it back, and the app runs it again on what arrives, so a draft can only ever hold Ember's own
// kinds of question, within the builder's limits. Anything else is dropped; a draft with nothing usable left
// is refused (null), and the coach is told it did not work.

/** The kinds of answer a form can ask for: the same eleven as the builder (Q_KINDS in 08m-forms.js). */
export const FORM_Q_KINDS = ['long', 'text', 'num', 'scale', 'scale5', 'one', 'many', 'yn', 'date', 'meas', 'photo'];
/** The kinds of form Ember AI may draft. A health screening is not one: its wording is the coach's to check with their insurer. */
export const FORM_DRAFT_KINDS = ['checkin', 'consult', 'self'];
/** How many questions each length asks for. */
export const FORM_DRAFT_LENGTHS = { quick: 5, standard: 8, thorough: 12 };
export const FORM_DRAFT_MAX = 20;

const clean = (s, n) =>
  String(s == null ? '' : s)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

/**
 * @param {any} raw what Ember AI sent back: { title, qs: [{ t, k, o?, u?, r? }] }
 * @returns {{ title: string, qs: { t: string, k: string, o?: string[], u?: string, r?: number }[] } | null}
 */
export function formDraftCheck(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.qs)) return null;
  const seen = new Set(),
    qs = [];
  for (const q of raw.qs) {
    if (qs.length >= FORM_DRAFT_MAX) break;
    if (!q || typeof q !== 'object') continue;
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
  return { title: clean(raw.title, 60) || 'Check-in', qs };
}
