// @ts-check
// Coach Command: the rules behind the coach's traffic lights, the compliance figure on a card, the day's
// check-in numbers and the lines of "Today in brief". The screens are in 08vq-command.js.
//
// Nothing here reads a client's data. It is handed plain facts the desk already has (what a client shares, the
// coach's own record) and says how they are named, counted and suggested.

/** The three lights, in the order the board's columns are drawn: the key kept, the column's name, a plain word. */
export const LIGHTS = /** @type {const} */ ([
  ['g', 'On track', 'Green'],
  ['a', 'Check in', 'Amber'],
  ['r', 'Book a call', 'Red'],
]);
const KEYS = ['g', 'a', 'r'];
/** The longest a coach's note for next week can be. */
export const LIGHT_NOTE = 200;

/**
 * A light as it is kept in the coach's own record for a client (`tl`), made safe: a colour the coach chose, their
 * note for next week and when it was set. Anything else is no light at all.
 * @param {unknown} tl
 * @returns {{ c: 'g' | 'a' | 'r' | '', n: string, at: number } | null} c is '' when only a note was written
 */
export function lightClean(tl) {
  if (!tl || typeof tl !== 'object') return null;
  const t = /** @type {{ c?: unknown, n?: unknown, at?: unknown }} */ (tl),
    c = KEYS.includes(/** @type {string} */ (t.c)) ? /** @type {'g' | 'a' | 'r'} */ (t.c) : null,
    n = typeof t.n === 'string' ? t.n.trim().slice(0, LIGHT_NOTE) : '';
  if (!c && !n) return null;
  return { c: c || '', n, at: typeof t.at === 'number' && isFinite(t.at) ? t.at : 0 };
}

/**
 * The colour Ember suggests until the coach sets one, by rules from where the client stands. It is only ever a
 * suggestion: it is never stored, and the coach's own choice always stands in its place.
 * Red: a whole check-in missed, or nothing from them for a week. Amber: something flagged, gone quiet, or a
 * check-in overdue. Green otherwise. A paused client has no light.
 * @param {{ state?: string, missed?: boolean, late?: boolean, idle?: number | null }} c
 *   state: one of dash.js's client states. missed: a whole check-in period went by with nothing in.
 *   late: this period's check-in is overdue. idle: days since anything came from them.
 * @returns {'g' | 'a' | 'r' | ''}
 */
export function lightSuggest(c) {
  if (c.state === 'paused') return '';
  if (c.missed || (c.idle != null && c.idle >= 7)) return 'r';
  if (c.state === 'look' || c.state === 'quiet' || c.late) return 'a';
  return 'g';
}

/**
 * Why Ember suggests a colour, in the words of the signals that made it, so a dashed card says where it came from.
 * The same rules as lightSuggest, in the same order; a paused client has none.
 * @param {{ state?: string, missed?: boolean, late?: boolean, idle?: number | null }} c
 * @returns {string[]}
 */
export function lightWhy(c) {
  if (c.state === 'paused') return [];
  const out = [];
  if (c.missed) out.push('Missed a whole check-in');
  if (c.idle != null && c.idle >= 7) out.push('Nothing from them for ' + c.idle + ' days');
  if (out.length) return out;
  if (c.late) out.push('Check-in overdue');
  if (c.state === 'look') out.push('Something they share needs a look');
  if (c.state === 'quiet') out.push('Gone quiet');
  if (out.length) return out;
  return ['Check-ins in and nothing flagged'];
}

/**
 * Compliance: how much of the week's plan was kept, as a whole percentage, from what the client shares. It is
 * the average of the parts there are figures for: days of food on target, sessions done against planned, and
 * habits kept against asked. A part with nothing asked or nothing shared is left out; with no part at all there
 * is no figure (null), never a zero.
 * @param {{ food?: { on: number, of: number } | null, sess?: { on: number, of: number } | null, hab?: { on: number, of: number } | null }} p
 * @returns {{ pct: number, parts: string[] } | null}
 */
export function compliance(p) {
  const names = { food: 'days of food on target', sess: 'sessions', hab: 'habits' },
    parts = /** @type {('food' | 'sess' | 'hab')[]} */ (['food', 'sess', 'hab'])
      .map(k => ({ k, x: p[k] }))
      .filter(({ x }) => x && x.of > 0 && x.on >= 0);
  if (!parts.length) return null;
  const sum = parts.reduce((a, { x }) => a + Math.min(1, /** @type {any} */ (x).on / /** @type {any} */ (x).of), 0);
  return {
    pct: Math.round((sum / parts.length) * 100),
    parts: parts.map(({ k, x }) => /** @type {any} */ (x).on + ' of ' + /** @type {any} */ (x).of + ' ' + names[k]),
  };
}

/**
 * Where one client's check-in stands this week, in one word for the board and the numbers.
 * @param {{ set: boolean, k: string, since: number, every: number }} c
 *   set: a check-in form is set for them. k: ckStatus's kind (wait, late, sent, done, due, none, off, exc).
 *   since: whole weeks since the last one came in (999 for none yet). every: how many weeks between check-ins.
 * @returns {'' | 'in' | 'done' | 'over' | 'missed' | 'due'}
 *   in: it has come in and waits for the coach. done: in and answered this week. over: overdue. missed: a whole
 *   period went by with nothing in. due: still to come. '': nothing is asked of them.
 */
export function ckStand(c) {
  if (c.k === 'wait') return 'in';
  if (!c.set || c.k === 'off' || c.k === 'none' || c.k === 'exc') return '';
  if (c.k === 'late') return c.since > c.every && c.since < 999 ? 'missed' : 'over';
  if (c.k === 'done' && c.since === 0) return 'done';
  return 'due';
}

/**
 * The day's numbers, from each client's stand: how many are due, in and waiting, done, overdue and missed.
 * Due is everyone asked for one, whatever has become of it, so the others are its parts.
 * @param {string[]} stands
 * @returns {{ due: number, in: number, done: number, over: number, missed: number }}
 */
export function ckTally(stands) {
  const n = { due: 0, in: 0, done: 0, over: 0, missed: 0 };
  for (const s of stands) {
    if (!s) continue;
    n.due++;
    if (s === 'in' || s === 'done' || s === 'over' || s === 'missed') n[s]++;
  }
  return n;
}

const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
/** "a, b and c" @param {string[]} xs */
const listWords = xs => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);

/**
 * "Today in brief", by rules: a few lines counted from the board, there the moment the page opens. It says only
 * what is counted, names at most three people a line, and is never written by Ember AI (whose own read is asked
 * for with a button and marked as Ember AI's).
 * @param {{ tally: { in: number, over: number, missed: number }, red: string[], amber: string[], unset: number, total: number }} d
 *   red, amber: first names of the clients in those columns. unset: how many colours are Ember's suggestion.
 * @returns {string[]}
 */
export function briefLines(d) {
  const out = [],
    some = xs => listWords(xs.slice(0, 3)) + (xs.length > 3 ? ' and ' + (xs.length - 3) + ' more' : '');
  if (!d.total) return ['No clients on the board yet.'];
  if (d.tally.in) out.push(plural(d.tally.in, 'check-in is', 'check-ins are') + ' in and waiting for your reply.');
  if (d.red.length) out.push(some(d.red) + (d.red.length === 1 ? ' is' : ' are') + ' under Book a call.');
  if (d.tally.missed) out.push(plural(d.tally.missed, 'client has', 'clients have') + ' missed a check-in altogether.');
  if (d.tally.over) out.push(plural(d.tally.over, 'check-in is', 'check-ins are') + ' overdue.');
  if (d.amber.length) out.push(some(d.amber) + (d.amber.length === 1 ? ' is' : ' are') + ' under Check in.');
  if (!out.length) out.push('Everyone is on track, and nothing is waiting for you.');
  if (d.unset)
    out.push(
      (d.unset === d.total ? 'Every colour is' : plural(d.unset, 'colour is', 'colours are')) +
        " Ember's suggestion until you set your own.",
    );
  return out.slice(0, 5);
}

// Coach Command's week (cmweek.js) reaches the numbered files through this module, so the generated
// module-globals.d.ts is not renumbered while other branches change it; give it its own line in build/app-source.js
// once they are merged, and take this out.
export {
  REV_DID,
  REV_MAX,
  cmWeekKey,
  cmWeekBefore,
  revDayClean,
  revClean,
  snapClean,
  snapPut,
  movedThisWeek,
  lightCounts,
  weekCompare,
  revDue,
  cmSources,
  notCountedLine,
  contactWeek,
  monthOf,
  inDropWindow,
  renewRadar,
  revReminders,
} from './cmweek.js';
