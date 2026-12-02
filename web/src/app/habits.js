// @ts-check
/* Habits with days to practise them, and the runs of days they build.

   A habit is { id, n, why, days, from, to, src, auto, v }:
     n     what to do, why an optional reason
     days  the weekdays to practise it, Monday 0 to Sunday 6; empty means every day
     from  the first day it counts (YYYY-MM-DD); empty means it always has
     to    the last day; empty means it carries on
     src   where it came from: 'coach', 'pkg:<id>' for a package, 'me' for the person's own
     auto, v  the kinds that tick themselves (habitKind in 08t-depth.js)
   The days a habit was done are kept as a list of dates for each habit, on the person's own device and
   account. A coach is sent counts worked out from them (perHabit), never the dates. */

const KEY = /^\d{4}-\d{2}-\d{2}$/;
const utc = key => Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10));

/** A date key moved by n days. */
export function addKey(key, n) {
  const t = new Date(utc(key) + n * 864e5);
  return t.toISOString().slice(0, 10);
}
/** Monday 0 to Sunday 6. */
export const weekdayOf = key => (new Date(utc(key)).getUTCDay() + 6) % 7;

export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** Lengths a coach can pick, in weeks; 0 carries on. */
export const LENGTHS = [1, 2, 4, 6, 0];
/** The runs that earn a celebration: these, then every ten after thirty. */
export const MILESTONES = [3, 5, 7, 10, 14, 21, 30];
export const isMilestone = n => MILESTONES.includes(n) || (n > 30 && n % 10 === 0);
/** Milestones big enough for confetti. */
export const isBig = n => n === 7 || n === 14 || n === 21 || n >= 30;
/** The runs a coach is told about in Wins. */
export const WIN_RUNS = [5, 10, 21, 30];

const NUM_WORD = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
/** "Five days in a row", "14 days in a row". */
export const runWords = n => (n <= 10 ? NUM_WORD[n] : String(n)) + (n === 1 ? ' day' : ' days') + ' in a row';

/** A habit as it may be kept: anything else is dropped, and what is there is cut to size. */
export function cleanHabit(h) {
  if (!h || typeof h !== 'object') return null;
  const n = String(h.n || '')
    .trim()
    .slice(0, 80);
  if (!n || !h.id) return null;
  let days = Array.isArray(h.days) ? [...new Set(h.days.map(Number))].filter(d => d >= 0 && d <= 6).sort() : [];
  if (days.length === 7) days = [];
  const from = KEY.test(h.from || '') ? h.from : '',
    to = KEY.test(h.to || '') && (!from || h.to >= from) ? h.to : '';
  /** @type {Record<string, any>} */
  const out = { id: String(h.id).slice(0, 40), n, why: String(h.why || '').slice(0, 140), days, from, to };
  if (h.src) out.src = String(h.src).slice(0, 60);
  if (h.auto) out.auto = String(h.auto);
  if (h.v) out.v = Number(h.v) || 0;
  return out;
}

/** Is a habit to be practised on a day. */
export function isDue(h, key) {
  if (h.from && key < h.from) return false;
  if (h.to && key > h.to) return false;
  const ds = h.days || [];
  return !ds.length || ds.includes(weekdayOf(key));
}

/** "Every day", "Weekdays", "Weekends" or "Mon, Wed, Fri". */
export function daysLabel(days) {
  const ds = days || [];
  if (!ds.length || ds.length === 7) return 'Every day';
  if (ds.join() === '0,1,2,3,4') return 'Weekdays';
  if (ds.join() === '5,6') return 'Weekends';
  return ds.map(d => DAY_SHORT[d]).join(', ');
}

/** The last day of a habit that starts on from and runs for a number of weeks; '' when it carries on. */
export const endOf = (from, weeks) => (weeks > 0 ? addKey(from, weeks * 7 - 1) : '');

const asSet = done => (done instanceof Set ? done : new Set(done || []));

/**
 * Practise days done in a row, up to today. A day it is not practised never breaks a run, nor does a day
 * that is held (a break), and today only counts against it once it is over.
 * @param {any} h @param {Iterable<string>} done the dates it was done @param {string} today
 * @param {(k: string) => boolean} [held]
 */
export function runOf(h, done, today, held = () => false) {
  const has = asSet(done),
    end = h.to && h.to < today ? h.to : today;
  let k = end,
    n = 0;
  if (k === today && !has.has(k)) k = addKey(k, -1);
  for (let i = 0; i < 800; i++, k = addKey(k, -1)) {
    if (h.from && k < h.from) break;
    if (!isDue(h, k)) continue;
    if (has.has(k)) n++;
    else if (!held(k)) break;
  }
  return n;
}

/** The longest run there has been.
 * @param {any} h @param {Iterable<string>} done @param {string} today @param {(k: string) => boolean} [held] */
export function bestRun(h, done, today, held = () => false) {
  const has = asSet(done),
    dates = [...has].filter(k => KEY.test(k)).sort();
  if (!dates.length) return 0;
  const end = h.to && h.to < today ? h.to : today;
  let k = h.from && h.from < dates[0] ? h.from : dates[0],
    run = 0,
    best = 0;
  for (let i = 0; i < 2000 && k <= end; i++, k = addKey(k, 1)) {
    if (!isDue(h, k)) continue;
    if (has.has(k)) best = Math.max(best, ++run);
    else if (k < today && !held(k)) run = 0;
  }
  return best;
}

/** Practise days missed in a row before today (a held day is not missed).
 * @param {any} h @param {Iterable<string>} done @param {string} today @param {(k: string) => boolean} [held] */
export function missedOf(h, done, today, held = () => false) {
  const has = asSet(done);
  let k = addKey(h.to && h.to < today ? addKey(h.to, 1) : today, -1),
    n = 0;
  for (let i = 0; i < 60; i++, k = addKey(k, -1)) {
    if (h.from && k < h.from) break;
    if (!isDue(h, k) || held(k)) continue;
    if (has.has(k)) break;
    n++;
  }
  return n;
}

/** Practise days done out of practise days so far, between two dates. */
export function countBetween(h, done, a, b, today) {
  const has = asSet(done);
  let d = 0,
    o = 0;
  for (let k = a; k <= b && k <= today; k = addKey(k, 1))
    if (isDue(h, k)) {
      o++;
      if (has.has(k)) d++;
    }
  return { d, o };
}

/** Has the habit's length run out. */
export const isOver = (h, today) => !!h.to && h.to < today;

/**
 * What a coach is sent for each habit for one week: done and practise days that week, the current run,
 * the best run, practise days missed in a row, and the total so far when it has an end. Never which days.
 * @param {any[]} list @param {string} week the Monday @param {Record<string, string[]>} doneMap
 * @param {string} today @param {(k: string) => boolean} [held]
 */
export function perHabit(list, week, doneMap, today, held = () => false) {
  const end = addKey(week, 6);
  return (list || [])
    .filter(h => (!h.from || h.from <= end) && (!h.to || h.to >= week))
    .slice(0, 20)
    .map(h => {
      const done = (doneMap || {})[h.id] || [],
        wk = countBetween(h, done, week, end, today),
        /** @type {Record<string, any>} */
        out = {
          id: h.id,
          d: wk.d,
          o: wk.o,
          r: runOf(h, done, today, held),
          b: bestRun(h, done, today, held),
          m: missedOf(h, done, today, held),
        };
      if (h.to && h.from) {
        const all = countBetween(h, done, h.from, h.to, today);
        out.t = all.d;
        out.of = countBetween(h, [], h.from, h.to, h.to).o;
      }
      return out;
    });
}

/** Add a habit to a list, or change the one with its id. */
export function putIn(list, h) {
  const c = cleanHabit(h);
  if (!c) return list || [];
  const at = (list || []).findIndex(x => x.id === c.id);
  return at < 0 ? [...(list || []), c] : (list || []).map((x, i) => (i === at ? c : x));
}
/** End a habit: it stops yesterday and its days are kept. One that had not started yet is taken away. */
export function endIn(list, id, today) {
  return (list || [])
    .filter(h => !(h.id === id && h.from && h.from >= today))
    .map(h => (h.id === id ? { ...h, to: addKey(today, -1) } : h));
}

/** Record a habit done or not done on a day. Keeps the newest 400 dates of each. */
export function markDone(map, id, key, on) {
  const cur = (map || {})[id] || [],
    has = cur.includes(key);
  if (on === has) return map || {};
  const next = on ? [...cur, key].sort().slice(-400) : cur.filter(k => k !== key);
  return { ...(map || {}), [id]: next };
}
