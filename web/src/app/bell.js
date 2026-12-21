// @ts-check
// The coach's bell: which happenings earn a notification, and which have been seen. The screens and where the
// items come from are in 08vm-bell.js; this file is the rules, so they can be tested on their own.
//
// An item is { key, at, hot, ... }. `key` names the happening once (a check-in, a client's alert in a given
// week, a payment reaching a state), so the same thing never counts twice. Only a `hot` item adds to the
// count; the rest (sessions, records, weigh-ins) are shown under Earlier for context.

/** How far back the bell looks. */
export const BELL_DAYS = 14;
/** How many seen keys are kept in the coach's own documents. */
export const BELL_KEEP = 400;

/* the coach's existing alerts (alertsFor in 08-coach.js), each named by what it is about, without its figure,
   so "No activity for 4 days" and "for 5 days" are the same alert */
/** @type {[RegExp, string][]} */
const ALERTS = [
  [/^No activity/, 'idle'],
  [/^Behind on sessions/, 'behind'],
  [/^No session/, 'nosess'],
  [/^Pain at/, 'pain'],
  [/^Pain is rising/, 'painup'],
  [/^Low recovery/, 'ready'],
  [/^Food logged/, 'food'],
];
/**
 * What an alert is about, for its key.
 * @param {string} text
 */
export const alertKind = text => {
  const hit = ALERTS.find(([re]) => re.test(String(text || '')));
  return hit ? hit[1] : 'other';
};

/**
 * A payment between a client and their coach, as the coach hears of it. Null when it is not news.
 * @param {string} status
 * @returns {{ hot: boolean, s: string, icon: string } | null}
 */
export function payNews(status) {
  switch (status) {
    case 'active':
      return { hot: true, s: 'Started paying', icon: 'card' };
    case 'late':
      return { hot: true, s: 'A payment did not go through', icon: 'alert' };
    case 'cancelling':
      return { hot: true, s: 'Stopped paying. No more payments are taken', icon: 'card' };
    case 'ended':
      return { hot: false, s: 'Payment ended', icon: 'card' };
    default:
      return null; // open (not paid yet) or withdrawn: nothing has happened yet
  }
}

/** The day part of a date or timestamp. @param {string} at */
const day = at => String(at || '').slice(0, 10);

/**
 * The fortnight's items, newest first, each key once.
 * @template {{ key: string, at: string, hot: boolean }} T
 * @param {T[]} items
 * @param {string} todayKey yyyy-mm-dd
 * @returns {T[]}
 */
export function bellSort(items, todayKey) {
  const from = new Date(todayKey + 'T12:00:00Z');
  from.setUTCDate(from.getUTCDate() - BELL_DAYS);
  const floor = from.toISOString().slice(0, 10),
    seen = new Set();
  return items
    .filter(i => i && i.key && day(i.at) >= floor && !seen.has(i.key) && seen.add(i.key))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

/**
 * The items that count: hot and not seen.
 * @template {{ key: string, hot: boolean }} T
 * @param {T[]} items
 * @param {string[] | undefined} seen
 * @returns {T[]}
 */
export const bellUnread = (items, seen) => {
  const s = new Set(seen || []);
  return items.filter(i => i.hot && !s.has(i.key));
};

/**
 * The seen keys once these items have been seen: the newest kept, up to BELL_KEEP.
 * @param {string[] | undefined} seen
 * @param {{ key: string }[]} items
 */
export function bellSeen(seen, items) {
  const out = (seen || []).filter(k => !items.some(i => i.key === k));
  return out.concat(items.map(i => i.key)).slice(-BELL_KEEP);
}

/**
 * The count as the badge shows it.
 * @param {number} n
 */
export const bellBadge = n => (n > 99 ? '99+' : n > 0 ? String(n) : '');

// The dashboard's rules (dash.js) reach the numbered files through this module for now. A module of its own in
// build/app-source.js renumbers the generated module-globals.d.ts, which other open branches also change; give
// dash.js its own line there once they are merged, and take this out.
export {
  DASH_KINDS,
  DASH_STATES,
  DASH_CARDS,
  LATER,
  queueKind,
  groupQueue,
  filterRows,
  kindCounts,
  clientState,
  stateCounts,
  dayLine,
  dayGreeting,
  dashLayout,
  dashMove,
  msgIdeas,
  aiIdeas,
  rowArea,
} from './dash.js';
