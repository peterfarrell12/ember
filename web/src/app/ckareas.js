// @ts-check
// A check-in read by area: the coach's own questions sorted into food, training, body, sleep and energy, mood and
// the client's own words, and a reply written in parts, one for each area. Plain functions on the words of the
// questions and the reply, so the coach's review and the client's card group them the same way. Nothing here goes
// anywhere, and Ember AI is not asked: a question's area is found from its words.

/** The areas. `w` is what puts a question there, tried in this order (sleep before training, so "rest" is sleep). */
export const CK_AREAS = /** @type {{ id: string, name: string, w: RegExp }[]} */ ([
  { id: 'sleep', name: 'Sleep and energy', w: /\b(sleep|slept|energy|tired|rested|recover\w*|fatigue)\b/i },
  {
    id: 'food',
    name: 'Food',
    w: /\b(food|eat\w*|ate|meals?|diet|nutrition|protein|calor\w*|kcal|macros?|hung(er|ry)|crav\w*|snack\w*|water|drink\w*|alcohol|takeaways?|cook\w*|fibre|veg\w*|fruit)\b/i,
  },
  {
    id: 'train',
    name: 'Training',
    w: /\b(train\w*|sessions?|workouts?|gym|lift\w*|run|runs|running|exercis\w*|cardio|steps|walk\w*|class(es)?|programme|program|strength|pb|records?)\b/i,
  },
  {
    id: 'body',
    name: 'Body',
    w: /\b(weigh\w*|weight|waist|hips?|measure\w*|body|photos?|kg|stone|lbs?|pain|injur\w*|sore\w*|niggles?|ache\w*|period|cycle)\b/i,
  },
  {
    id: 'mood',
    name: 'Mood',
    w: /\b(mood|stress\w*|feel\w*|felt|motivat\w*|confiden\w*|happy|mind\w*|mental|anxi\w*|overall|week go|the week)\b/i,
  },
  { id: 'words', name: 'Their own words', w: /$^/ },
]);
/** The order a coach reads them in, which is not the order their words are tried in. */
export const CK_ORDER = ['food', 'train', 'body', 'sleep', 'mood', 'words'];
const SHOWN = CK_ORDER.map(
  id => /** @type {{ id: string, name: string, w: RegExp }} */ (CK_AREAS.find(a => a.id === id)),
);
/** The heading the changes a coach made with a reply sit under: lines made by rules from what was changed. */
export const CK_CHANGES = 'Changes for this week';
const NAMES = new Map(CK_AREAS.map(a => /** @type {[string, string]} */ ([a.name, a.id])));
NAMES.set(CK_CHANGES, '_chg');
const BY_ID = new Map(CK_AREAS.map(a => [a.id, a]));

/** Which area a question belongs to, from its words; anything else is their own words. */
export function ckAreaOf(/** @type {string} */ q) {
  const t = String(q || '');
  return (CK_AREAS.find(a => a.w.test(t)) || BY_ID.get('words') || CK_AREAS[0]).id;
}
/** An area's name ("Sleep and energy"), or '' for one that is not an area. */
export const ckAreaName = (/** @type {string} */ id) => (BY_ID.get(id) || { name: '' }).name;

/**
 * The answers sorted into areas, in the order a coach reads them (CK_ORDER), each with the answers' places in the check-in. Every area is
 * listed, so the figures of an area the form asks nothing about still have a place.
 * @template {{ q: string }} T
 * @param {T[]} answers
 * @returns {{ id: string, name: string, answers: T[] }[]}
 */
export function ckByArea(answers) {
  return SHOWN.map(a => ({
    id: a.id,
    name: a.name,
    answers: (answers || []).filter(x => x && ckAreaOf(x.q) === a.id),
  }));
}

/**
 * One reply from its parts: what is said overall first, then a part for each area that has words, in the order a
 * coach reads them, each under its area's name on a line of its own ("Food:"). Read as plain text it is still a letter, so an
 * older app shows it whole.
 * The changes the coach made with the reply (to calories, protein or steps) come last, a line each, under "Changes
 * for this week".
 * @param {string} overall
 * @param {Record<string, string>} parts by area id
 */
export function ckJoinReply(overall, parts, /** @type {string[]} */ changes = []) {
  const out = [];
  const o = String(overall || '').trim();
  if (o) out.push(o);
  for (const a of SHOWN) {
    const t = String((parts || {})[a.id] || '').trim();
    if (t) out.push(a.name + ':\n' + t);
  }
  const ch = (changes || []).map(c => String(c || '').trim()).filter(Boolean);
  if (ch.length) out.push(CK_CHANGES + ':\n' + ch.join('\n'));
  return out.join('\n\n');
}

/**
 * A reply taken apart again: what was said overall, and the part for each area. A reply written before parts
 * existed is all overall.
 * @param {string} text
 * @returns {{ overall: string, parts: Record<string, string>, changes: string[] }}
 */
export function ckSplitReply(text) {
  /** @type {Record<string, string>} */
  const parts = {};
  let at = 'overall';
  /** @type {Record<string, string[]>} */
  const lines = { overall: [] };
  for (const line of String(text || '').split('\n')) {
    const m = /^(.+):\s*$/.exec(line.trim()),
      id = m ? NAMES.get(m[1]) : undefined;
    if (id) {
      at = id;
      lines[at] = lines[at] || [];
      continue;
    }
    (lines[at] = lines[at] || []).push(line);
  }
  for (const [id, ls] of Object.entries(lines)) {
    if (id === 'overall') continue;
    const t = ls.join('\n').trim();
    if (t && id !== '_chg') parts[id] = t;
  }
  const changes = (lines._chg || []).map(l => l.trim()).filter(Boolean);
  return { overall: lines.overall.join('\n').trim(), parts, changes };
}
