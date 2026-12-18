// @ts-check
// Where a client is in their time with the coach: one word each, the same everywhere.
//
// Before this a coach read "Paused" for someone who had stopped sharing, an invitation was a count somewhere
// else, a new client was only "New" on the desk and an archived one disappeared. Now every client has one of
// six states, worked out here by rules from what Ember already holds, and the Clients list, a client's header
// and the phone's list all say it the same way:
//  - Invited: an invitation sent, not accepted yet (a row of its own, not yet a client);
//  - Joining: accepted, in their first fortnight (JOINING_DAYS);
//  - Active: everyone else who is coached;
//  - On a break: the coach set a break and today falls inside it (the break itself is the coach's, see
//    08va-break.js); a break set for later leaves them Active and says when it starts;
//  - Stopped sharing: the client paused sharing from their own app (the link's 'paused');
//  - Archived: the coach put the record away.
// The rules: a state is worked out, never typed; the order above is also the order of the tabs; nothing here is
// sent to the client, Ember AI or anyone else; a cycle, a figure or an answer never decides a state.
import { addDays } from './util.js';

/** How long someone who accepted is Joining. The same fortnight the first days' marks use (firstdays.js). */
export const JOINING_DAYS = 14;
/** The states in the order of the tabs. */
export const LIFE_KEYS = Object.freeze(['joining', 'active', 'break', 'stopped', 'invited', 'archived']);
/** Each state's name, as a tab and a pill. Drafts for the owner and Cillian to check. */
export const LIFE_NAME = Object.freeze({
  invited: 'Invited',
  joining: 'Joining',
  active: 'Active',
  break: 'On a break',
  stopped: 'Stopped sharing',
  archived: 'Archived',
});
/** A line under each tab's heading, said once a tab is open. */
export const LIFE_ABOUT = Object.freeze({
  invited: 'Sent an invitation, not accepted yet. Copy the link again, email it again or withdraw it.',
  joining: 'Accepted in the last ' + JOINING_DAYS + ' days. Their first fortnight decides a lot.',
  active: 'Coached, sharing and not on a break.',
  break: 'On a break you set. Check-ins wait, their plan holds, and Ember does not count them as quiet.',
  stopped:
    'They stopped sharing from their own app. They are still your client, and count toward your plan, until you end the coaching.',
  archived: 'Put away. Nothing of theirs is drawn on Coach Command, and they count toward nothing.',
});

const DAY = 864e5;
const keyOf = (/** @type {string | undefined | null} */ s) => (s ? String(s).slice(0, 10) : '');
const daysBetween = (/** @type {string} */ a, /** @type {string} */ b) =>
  Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / DAY);

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Sun 3 Jan" for a YYYY-MM-DD, the way the app writes a day. */
export const lifeDay = (/** @type {string} */ k) => {
  const d = new Date(k + 'T12:00:00Z');
  return WD[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MO[d.getUTCMonth()];
};

/**
 * A break as it stands on a day: under way, set for later, or over (or none).
 * @param {{ from?: string, to?: string } | null | undefined} brk
 * @param {string} today YYYY-MM-DD
 * @returns {'on' | 'soon' | 'over' | ''}
 */
export function breakNow(brk, today) {
  if (!brk || !brk.from || !brk.to || brk.to < brk.from) return '';
  if (today < brk.from) return 'soon';
  if (today > brk.to) return 'over';
  return 'on';
}

/**
 * A client's state.
 * @param {{
 *   kind?: string,          // 'live' | 'manual' | 'sample' | 'me'; 'invite' for an invitation's row
 *   sent?: string,          // when an invitation went (ISO or YYYY-MM-DD)
 *   since?: string,         // the day they started with the coach (accepted, or added by hand)
 *   stopped?: boolean,      // they paused sharing from their own app
 *   archived?: boolean,
 *   brk?: { from?: string, to?: string } | null,
 * }} x
 * @param {string} today YYYY-MM-DD
 * @returns {{ k: string, name: string, words: string, n?: number, until?: string, from?: string } | null}
 */
export function lifeOf(x, today) {
  if (!x || x.kind === 'me') return null;
  const out = (/** @type {string} */ k, /** @type {string} */ words, more = {}) => ({
    k,
    name: LIFE_NAME[/** @type {keyof typeof LIFE_NAME} */ (k)],
    words,
    ...more,
  });
  if (x.kind === 'invite') {
    const n = Math.max(0, daysBetween(keyOf(x.sent) || today, today));
    return out('invited', n === 0 ? 'Invited today' : n === 1 ? 'Invited yesterday' : 'Invited ' + n + ' days ago', {
      n,
    });
  }
  if (x.archived) return out('archived', 'Archived');
  if (x.stopped) return out('stopped', 'Stopped sharing');
  const b = breakNow(x.brk, today);
  if (b === 'on' && x.brk && x.brk.to)
    return out('break', 'On a break until ' + lifeDay(x.brk.to), { until: x.brk.to, from: x.brk.from });
  const since = keyOf(x.since);
  if (since && since <= today && since > addDays(today, -JOINING_DAYS)) {
    const day = daysBetween(since, today) + 1;
    return out('joining', 'Joining, day ' + day + ' of ' + JOINING_DAYS, { n: day });
  }
  if (b === 'soon' && x.brk && x.brk.from)
    return out('active', 'Active, a break from ' + lifeDay(x.brk.from), { from: x.brk.from, until: x.brk.to });
  return out('active', 'Active');
}

/**
 * How many in each state, for the tabs' counts. `all` is everyone who is not archived or an invitation.
 * @param {Array<{ k: string } | null>} lives
 */
export function lifeCounts(lives) {
  /** @type {Record<string, number>} */
  const n = { all: 0 };
  for (const k of LIFE_KEYS) n[k] = 0;
  for (const l of lives) {
    if (!l) continue;
    n[l.k] = (n[l.k] || 0) + 1;
    if (l.k !== 'archived' && l.k !== 'invited') n.all++;
  }
  return n;
}
