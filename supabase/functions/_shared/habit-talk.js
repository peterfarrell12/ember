// @ts-check
// Habits Ember AI drafted from a coach's words, and who they are for, checked before anyone sees them. The server
// runs this on Ember AI's reply before sending it back, and the app runs it again on what arrives.
// (Plan 10 of "Coach walkthrough part two, 7 Dec", approved by the owner 7 December 2026.)
//
// A reply is one of two things: a question ("Which days?"), or the habits as they now stand, with who they are
// for and a line on what was done. Anything else is refused (null).
//
// "Who" is only ever a description of a group, never a list of people: Ember AI is told the coach's words and
// the names of the coach's own tags, never a client's name, figure or anything they share. The app works out
// who that description is, from what it already holds (habittalk.js, audienceOf).

export const HT_MAX_HABITS = 5;
export const HT_KINDS = ['tick', 'amt', 'wk', 'avoid', 'num', 'rate'];
export const HT_TODS = ['am', 'pm', 'eve'];

const clean = (s, n) =>
  String(s == null ? '' : s)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
const int = (v, lo, hi, d) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const DAY_WORDS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
/** days of the week, Monday 0, from numbers or names; every day is an empty list */
function daysOf(v) {
  const out = (Array.isArray(v) ? v : [])
    .map(d => (typeof d === 'number' ? d : DAY_WORDS.indexOf(String(d).trim().toLowerCase().slice(0, 3))))
    .map(Number)
    .filter(d => Number.isInteger(d) && d >= 0 && d <= 6);
  const set = [...new Set(out)].sort();
  return set.length === 7 ? [] : set;
}

/** @param {any} h */
function talkHabit(h) {
  if (!h || typeof h !== 'object') return null;
  const n = clean(h.n || h.name, 80);
  if (!n) return null;
  const k = HT_KINDS.includes(h.k) ? h.k : 'tick',
    days = daysOf(h.days),
    out = /** @type {Record<string, any>} */ ({
      n,
      why: clean(h.why, 140),
      k,
      days,
    });
  if (k === 'amt') {
    const amt = Math.round((+h.amt || 0) * 10) / 10;
    if (amt > 0 && amt <= 100000) {
      out.amt = amt;
      out.u = clean(h.u, 12);
    } else out.k = 'tick';
  } else if (k === 'wk') {
    const x = int(h.x, 1, 7, 3);
    if (x < (days.length || 7)) out.x = x;
    else out.k = 'tick';
  } else if (k === 'num') out.u = clean(h.u, 12);
  if (HT_TODS.includes(h.tod)) out.tod = h.tod;
  out.weeks = int(h.weeks, 0, 52, 0);
  const start = clean(h.start, 10);
  out.start = /^\d{4}-\d{2}-\d{2}$/.test(start) ? start : start === 'monday' ? 'monday' : 'today';
  return out;
}

/** @param {any} w */
function talkWho(w) {
  if (!w || typeof w !== 'object' || Array.isArray(w)) return { all: 1, words: 'Everyone' };
  const sex = w.sex === 'f' || w.sex === 'm' ? w.sex : '',
    tags = (Array.isArray(w.tags) ? w.tags : [])
      .map(t => clean(t, 40))
      .filter(Boolean)
      .slice(0, 6),
    prog = clean(w.prog, 60),
    names = (Array.isArray(w.names) ? w.names : [])
      .map(t => clean(t, 40))
      .filter(Boolean)
      .slice(0, 20),
    out = /** @type {Record<string, any>} */ ({});
  if (sex) out.sex = sex;
  if (tags.length) out.tags = tags;
  if (prog) out.prog = prog;
  if (names.length) out.names = names;
  if (!sex && !tags.length && !prog && !names.length) out.all = 1;
  out.words = clean(w.words, 120) || (out.all ? 'Everyone' : '');
  return out;
}

/**
 * What may come back from a turn, or null when nothing usable did.
 * @param {any} r
 * @returns {{ q: string } | { say: string, habits: any[], who: Record<string, any> } | null}
 */
export function habitTalkCheck(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const habits = (Array.isArray(r.habits) ? r.habits : []).map(talkHabit).filter(Boolean).slice(0, HT_MAX_HABITS);
  if (!habits.length) {
    const q = clean(r.q || r.question, 240);
    return q ? { q } : null;
  }
  return { say: clean(r.say, 400), habits, who: talkWho(r.who) };
}
