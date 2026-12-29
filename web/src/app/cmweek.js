// @ts-check
// Coach Command's week: the rules behind the weekly review (This week), the history of each client's light that
// says who moved, where Command's figures come from, and Today at a glance. The screens are in 08vr-cmweek.js.
//
// Nothing here reads a client's data or is sent anywhere. The review and the light history are the coach's own,
// kept in their own record (CO.cmRev, CO.cmSnap): ids and one letter a client, a line of the coach's own words a
// week, never a figure of a client's.

import { bzMonday, bzPlus } from './bizkpi.js';
import { renewBand, renewsOn } from './terms.js';

/** How many weeks of reviews are kept. */
export const REV_WEEKS = 12;
/** How many weeks of lights are kept. */
export const SNAP_WEEKS = 8;
/** The longest one improvement can be. */
export const REV_MAX = 280;
/** The day the weekly review falls on until the coach chooses: 4 is Friday (0 Monday … 6 Sunday). */
export const REV_DAY = 4;
/** "Did you do it?" for last week's improvement. */
export const REV_DID = /** @type {const} */ ([
  ['y', 'Yes'],
  ['p', 'Partly'],
  ['n', 'No'],
]);
const LETTERS = ['g', 'a', 'r'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The week a date falls in, named by its Monday.
 * @param {string} d YYYY-MM-DD
 */
export const cmWeekKey = d => bzMonday(d);
/** The Monday of the week before. @param {string} wk */
export const cmWeekBefore = wk => bzPlus(wk, -7);

/**
 * The review day as the coach chose it, made safe.
 * @param {unknown} d
 */
export const revDayClean = d =>
  Number.isInteger(d) && /** @type {number} */ (d) >= 0 && /** @type {number} */ (d) <= 6
    ? /** @type {number} */ (d)
    : REV_DAY;

/**
 * The coach's reviews, made safe: by Monday, the newest REV_WEEKS, each with the one improvement they wrote, whether
 * they did last week's, and when the week was marked reviewed. Anything else is dropped.
 * @param {unknown} rev
 * @returns {Record<string, { imp: string, did: '' | 'y' | 'p' | 'n', at: number }>}
 */
export function revClean(rev) {
  if (!rev || typeof rev !== 'object') return {};
  const out = {};
  const keys = Object.keys(rev)
    .filter(k => DAY.test(k))
    .sort()
    .slice(-REV_WEEKS);
  for (const k of keys) {
    const r = /** @type {any} */ (rev)[k];
    if (!r || typeof r !== 'object') continue;
    const imp = typeof r.imp === 'string' ? r.imp.trim().slice(0, REV_MAX) : '',
      did = ['y', 'p', 'n'].includes(r.did) ? r.did : '',
      at = typeof r.at === 'number' && isFinite(r.at) && r.at > 0 ? r.at : 0;
    if (imp || did || at) out[k] = { imp, did, at };
  }
  return out;
}

/**
 * The lights by week, made safe: by Monday, the newest SNAP_WEEKS, each a client id to one letter.
 * @param {unknown} snap
 * @returns {Record<string, Record<string, 'g' | 'a' | 'r'>>}
 */
export function snapClean(snap) {
  if (!snap || typeof snap !== 'object') return {};
  const out = {};
  const keys = Object.keys(snap)
    .filter(k => DAY.test(k))
    .sort()
    .slice(-SNAP_WEEKS);
  for (const k of keys) {
    const w = /** @type {any} */ (snap)[k],
      m = {};
    if (!w || typeof w !== 'object') continue;
    for (const [id, l] of Object.entries(w))
      if (typeof id === 'string' && id.length <= 80 && LETTERS.includes(l)) m[id] = l;
    out[k] = m;
  }
  return out;
}

/**
 * This week's lights laid into the history: the week's entry is the lights as they stand now, so the week before
 * keeps how it ended. Says whether anything changed, so the record is written only then.
 * @param {unknown} snap
 * @param {string} wk this week's Monday
 * @param {Record<string, string>} lights client id to 'g', 'a' or 'r' ('' and anything else left out)
 * @returns {{ snap: Record<string, Record<string, 'g' | 'a' | 'r'>>, changed: boolean }}
 */
export function snapPut(snap, wk, lights) {
  const s = snapClean(snap),
    now = {};
  for (const [id, l] of Object.entries(lights || {})) if (LETTERS.includes(l)) now[id] = /** @type {'g'} */ (l);
  const was = s[wk] || {},
    same = Object.keys(was).length === Object.keys(now).length && Object.entries(now).every(([id, l]) => was[id] === l);
  if (same && s[wk]) return { snap: s, changed: false };
  return { snap: snapClean({ ...s, [wk]: now }), changed: true };
}

/**
 * Who moved this week: each client whose light now is not the one they ended last week on. Someone new this week
 * did not move. Worse first (to Book a call, then Check in), then better.
 * @param {unknown} snap
 * @param {string} wk this week's Monday
 * @returns {{ id: string, from: 'g' | 'a' | 'r', to: 'g' | 'a' | 'r', worse: boolean }[]}
 */
export function movedThisWeek(snap, wk) {
  const s = snapClean(snap),
    now = s[wk] || {},
    was = s[cmWeekBefore(wk)];
  if (!was) return [];
  const rank = { g: 0, a: 1, r: 2 },
    out = [];
  for (const [id, to] of Object.entries(now)) {
    const from = was[id];
    if (from && from !== to) out.push({ id, from, to, worse: rank[to] > rank[from] });
  }
  return out.sort((a, b) => Number(b.worse) - Number(a.worse) || rank[b.to] - rank[a.to] || (a.id < b.id ? -1 : 1));
}

/**
 * How many are under each light. @param {Record<string, string>} lights
 * @returns {{ g: number, a: number, r: number }}
 */
export function lightCounts(lights) {
  const n = { g: 0, a: 0, r: 0 };
  for (const l of Object.values(lights || {})) if (l === 'g' || l === 'a' || l === 'r') n[l]++;
  return n;
}

/**
 * A count this week against the week before, in words: "up 2", "down 1", "same", or '' when there is no week before.
 * @param {number} now
 * @param {number | null | undefined} was
 */
export function weekCompare(now, was) {
  if (was == null || !isFinite(was)) return '';
  const d = now - was;
  return d > 0 ? 'up ' + d : d < 0 ? 'down ' + -d : 'same as last week';
}

/**
 * Whether the weekly review is waiting today: from the review day of the week until the week is marked reviewed.
 * @param {unknown} rev the coach's reviews
 * @param {string} t today
 * @param {unknown} day the review day (0 Monday … 6 Sunday)
 */
export function revDue(rev, t, day) {
  const wk = cmWeekKey(t),
    r = revClean(rev)[wk],
    wd = Math.round((Date.parse(t + 'T00:00:00Z') - Date.parse(wk + 'T00:00:00Z')) / 864e5);
  return wd >= revDayClean(day) && !(r && r.at);
}

/**
 * Where Command's figures come from: each area that feeds it, whether it is counting, and the one step that would
 * switch it on. Nothing is said to be counted that is not, and nothing is drawn as nought.
 * @param {{ clients: number, samples?: number, ckSet: number, sales: '' | 'on' | 'off' | 'wait', money: '' | 'on' | 'off' | 'wait', mkt: string, native?: boolean }} s
 *   clients: real clients (no sample, not the coach). ckSet: of them, with a check-in set. sales, money: '' when the
 *   area is not part of this coach's Ember; 'wait' while its figures are being asked for. mkt: Marketing's page state
 *   from mkt_live ('live', 'draft', 'none' …) or '' when not known.
 * @returns {{ k: string, name: string, on: boolean, line: string, go: string }[]}
 */
export function cmSources(s) {
  const out = [];
  out.push({
    k: 'clients',
    name: 'Clients',
    on: s.clients > 0,
    line: s.clients
      ? s.clients +
        (s.clients === 1 ? ' client' : ' clients') +
        ', ' +
        (s.ckSet === s.clients ? 'every one' : s.ckSet + ' of them') +
        ' with a check-in set'
      : s.samples
        ? 'Only Sample clients so far: your own are counted from your first real client'
        : 'Nobody yet: the board, check-ins and who moved start with your first client',
    go: s.clients ? (s.ckSet < s.clients ? 'Set check-ins' : '') : 'Add a client',
  });
  if (s.sales)
    out.push({
      k: 'sales',
      name: 'Sales',
      on: s.sales === 'on',
      line:
        s.sales === 'on'
          ? 'Leads, calls booked, show and close rates'
          : s.sales === 'wait'
            ? 'Being read'
            : 'Not counted yet: leads, calls, show and close rates come from Sales',
      go: s.sales === 'off' ? 'Set up Sales' : '',
    });
  if (s.money && !s.native)
    out.push({
      k: 'money',
      name: 'Finance',
      on: s.money === 'on',
      line:
        s.money === 'on'
          ? 'Cash collected and recurring income, typed in by you'
          : s.money === 'wait'
            ? 'Being read'
            : 'Not counted yet: cash and recurring income come from the fees you type in Finance',
      go: s.money === 'off' ? 'Open Finance' : '',
    });
  if (s.mkt)
    out.push({
      k: 'mkt',
      name: 'Marketing',
      on: s.mkt === 'live',
      line:
        s.mkt === 'live'
          ? 'Your page is live: where leads came from'
          : 'Your page is not live yet, so no lead comes from it',
      go: s.mkt === 'live' ? '' : 'Open Marketing',
    });
  return out;
}

/**
 * The line under Today at a glance when something is not counted: the names of the areas, or '' when all count.
 * @param {ReturnType<typeof cmSources>} rows
 */
export function notCountedLine(rows) {
  const off = rows.filter(r => !r.on && r.k !== 'clients' && r.go).map(r => r.name);
  if (!off.length) return '';
  return 'Not counted yet: ' + (off.length < 2 ? off[0] : off.slice(0, -1).join(', ') + ' and ' + off[off.length - 1]);
}

/* ---------- round 2: contact this week, the renewal radar, months 3 to 6, the review reminder ---------- */

/**
 * Who the coach has written to since the week began, counted from the conversations the coach's app already holds
 * (a message the coach sent, `f` 'c'). Said as a count, never against a target: how many is the coach's own call.
 * `quiet` is everyone not written to this week, longest since the coach last wrote first (0 is never).
 * @param {{ id: string, th: { f: string, ts: number }[] }[]} rows
 * @param {number} from the week's start, in milliseconds
 */
export function contactWeek(rows, from) {
  const reached = [],
    quiet = [];
  for (const r of rows) {
    const mine = (r.th || []).filter(m => m && m.f === 'c' && Number(m.ts) > 0),
      last = mine.length ? Math.max(...mine.map(m => Number(m.ts))) : 0;
    if (last >= from) reached.push(r.id);
    else quiet.push({ id: r.id, last });
  }
  quiet.sort((a, b) => a.last - b.last);
  return { reached, quiet, of: rows.length };
}

/**
 * Which month of coaching a client is in, counted from the day they started (1 is their first month), or 0 when
 * the start is not known.
 * @param {string} since YYYY-MM-DD
 * @param {string} d today, YYYY-MM-DD
 */
export function monthOf(since, d) {
  if (!DAY.test(since || '') || !DAY.test(d || '')) return 0;
  const days = Math.round((Date.parse(d) - Date.parse(since)) / 864e5);
  return days < 0 ? 0 : Math.floor(days / 30.44) + 1;
}
/** Months 3 to 6, when coaching most often stops: the time to look closest. */
export const DROP_FROM = 3;
export const DROP_TO = 6;
/** @param {number} m */
export const inDropWindow = m => m >= DROP_FROM && m <= DROP_TO;

/**
 * The renewals coming up: each client's open term ending or renewing in the next 30 days, or already past with
 * nothing recorded, soonest first. A rolling fee is not a renewal and is left out. No amount is carried.
 * @param {{ id: string, t: any }[]} rows
 * @param {string} d today
 */
export function renewRadar(rows, d) {
  const out = [];
  for (const r of rows) {
    if (!r.t) continue;
    const band = renewBand(r.t, d);
    if (!band) continue;
    out.push({ id: r.id, band, on: renewsOn(r.t, d) || r.t.ends_on || '' });
  }
  return out.sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));
}

/**
 * The phone's reminder for the weekly review: the review days in the next fortnight not yet marked reviewed. Says
 * only that the review is ready, never a figure or a name.
 * @param {Record<string, { at?: number }>} rev the coach's reviews, by Monday
 * @param {string} d today
 * @param {number} day the review day, 0 Monday … 6 Sunday
 * @param {string} [time] HH:MM
 */
export function revReminders(rev, d, day, time = '16:00') {
  const out = [];
  for (let i = 0; i < 14; i++) {
    const k = bzPlus(d, i),
      wk = cmWeekKey(k);
    if (Math.round((Date.parse(k) - Date.parse(wk)) / 864e5) !== day) continue;
    if (rev && rev[wk] && rev[wk].at) continue;
    out.push({ date: k, time, title: 'Your weekly review is ready', body: 'Fifteen minutes in Coach Command.' });
  }
  return out;
}
