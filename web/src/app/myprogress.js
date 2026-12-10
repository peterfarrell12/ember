// @ts-check
/* A person's own progress at a glance: the rules behind Your progress on Overview and the summary that opens the
   Progress page (owner's approval, 10 December 2026, of "Client Progress rebuild plan":
   https://claude.ai/artifact/YRs1Vt7baweHibxV6hVR2D). The screens are in 08wp-myprogress.js.

   Everything here is counted on the device from what Ember already keeps: the weight trend, the diary's daily
   lines, the training sessions and the habits. Nothing new is stored, nothing is sent to a coach or to Ember AI,
   and nothing is written by Ember AI: a win is a rule that held. A forecast date is an estimate, and says so on
   the screen. */
import { addDays, pdate } from './util.js';

/** The sections of the Progress page, in order: the key `S.pv` holds, the name, and what it holds. */
export const PR_SECS = [
  ['weight', 'Body', 'Weight, measurements and photos'],
  ['train', 'Training', 'Sessions, strength, volume and records'],
  ['food', 'Food', 'Calories, where they come from, the month'],
  ['move', 'Activity and sleep', 'Steps, active minutes, sleep and recovery'],
  ['hab', 'Habits', 'Every habit, its runs and its weeks'],
  ['ins', 'Insights', 'What you really burn, patterns, week against week'],
  ['cyc', 'Cycle', 'Your periods, estimates and patterns'],
  ['mck', 'Check-ins', 'Your own check-ins, how often done, what moved'],
];

/**
 * Where the person stands against a goal weight, from the weight trend.
 * @param {{ now: number, start: number, goal: number, pace: number|null, today: string }} a
 *   now the trend weight today, start the weight the goal was set from, pace kg a week (negative is down)
 * @returns {null | { dir: number, total: number, done: number, toGo: number, pct: number, reached: boolean,
 *   eta: string|null, away: boolean }} away: the trend is not moving towards the goal
 */
export function goalPlan({ now, start, goal, pace, today }) {
  if (!(goal > 0) || !(now > 0)) return null;
  const from = start > 0 && start !== goal ? start : now,
    dir = goal < from ? -1 : 1,
    total = Math.abs(goal - from) || 0,
    done = total ? Math.min(total, Math.max(0, (now - from) * dir)) : 0,
    toGo = Math.max(0, Math.round((goal - now) * dir * 10) / 10),
    reached = toGo <= 0,
    toward = pace != null && pace * dir >= 0.05;
  let eta = null;
  // a forecast only for a trend moving towards the goal, and no further off than two years
  if (!reached && toward && pace) {
    const days = Math.round(((goal - now) / pace) * 7);
    if (days > 0 && days <= 730) eta = addDays(today, days);
  }
  return {
    dir,
    total: Math.round(total * 10) / 10,
    done: Math.round(done * 10) / 10,
    toGo,
    pct: reached ? 100 : total ? Math.round((done / total) * 100) : 0,
    reached,
    eta,
    away: !reached && pace != null && pace * dir < -0.05,
  };
}

/**
 * Whether a closed day's calories were on target: the band Nutrition's week uses, 90% to 108% of the budget.
 * @param {number} kcal @param {number} budget
 */
export const prOnTarget = (kcal, budget) => budget > 0 && kcal >= budget * 0.9 && kcal <= budget * 1.08;

/**
 * This week so far, Monday to today: the four rings on Overview. A ring is null when nothing stands behind it.
 * @param {{ today: string, week: string, hist: Record<string, any>, todayLogged: boolean, budget: (h: any) => number,
 *   sessions: number, planned: number, habits: { d: number, o: number }[] }} a
 *   hist the diary's daily lines by date (n entries, k kcal); sessions trained this week; planned the programme's
 *   days a week (0 without a programme); habits the week's rings from dayRings, today and before
 */
export function weekCounts({ today, week, hist, todayLogged, budget, sessions, planned, habits }) {
  const keys = [];
  for (let k = week; k <= today; k = addDays(k, 1)) keys.push(k);
  const logged = keys.filter(k => (k === today ? todayLogged : (hist[k] || {}).n > 0)),
    closed = logged.filter(k => k < today),
    hit = closed.filter(k => prOnTarget(+(hist[k] || {}).k || 0, budget(hist[k] || {}))),
    hd = habits.reduce((s, r) => s + r.d, 0),
    ho = habits.reduce((s, r) => s + r.o, 0);
  return {
    days: keys.length,
    logged: logged.length ? { v: logged.length, of: keys.length } : null,
    target: closed.length ? { v: hit.length, of: closed.length } : null,
    sessions: planned || sessions ? { v: sessions, of: planned || 0 } : null,
    habits: ho ? { v: hd, of: ho } : null,
  };
}

/**
 * One or two wins, by rules only, newest kind first. Each is { k, b, t }: a key, the bold words and the rest.
 * @param {{ today: string, trend: { d: string, t: number }[], dir: number, start: string,
 *   records: { n: string, d: string, w: number, r: number }[], week: { logged: { v: number, of: number }|null,
 *   sessions: { v: number, of: number }|null } }} a
 *   trend the weight trend oldest first; dir -1 for a goal to lose, 1 to gain, 0 without one;
 *   records new bests on lifts (a name, the day, weight and reps)
 */
export function progressWins({ today, trend, dir, start, records, week }) {
  const out = [],
    wk = addDays(today, -6);
  const rec = records.filter(r => r.d >= wk).sort((a, b) => (a.d < b.d ? 1 : -1))[0];
  if (rec)
    out.push({
      k: 'pr',
      b: 'New best:',
      t: `${rec.n.toLowerCase()} ${rec.w} kg for ${rec.r}, ${prDayWord(rec.d, today)}`,
    });
  // the lowest (or highest, for a goal to gain) trend weight of all, set in the last week, with a month behind it
  if (dir && trend.length >= 5) {
    const last = trend[trend.length - 1],
      before = trend.slice(0, -1),
      span = (pdate(last.d).getTime() - pdate(trend[0].d).getTime()) / 864e5;
    if (last.d >= wk && span >= 28 && before.every(x => (last.t - x.t) * dir > 0))
      out.push({
        k: 'wt',
        b: dir < 0 ? 'Lowest trend weight' : 'Highest trend weight',
        t: 'since you started' + (start ? ' on ' + prDate(start) : ''),
      });
  }
  if (week.sessions && week.sessions.of && week.sessions.v >= week.sessions.of)
    out.push({ k: 'ses', b: 'Every session done', t: 'this week, ' + week.sessions.v + ' of ' + week.sessions.of });
  if (week.logged && week.logged.of >= 3 && week.logged.v === week.logged.of)
    out.push({ k: 'log', b: 'Logged every day', t: 'this week so far' });
  return out.slice(0, 2);
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  MON = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
/** "today", "yesterday" or the weekday, for a day in the last week */
export function prDayWord(k, today) {
  if (k === today) return 'today';
  if (k === addDays(today, -1)) return 'yesterday';
  return 'on ' + DAYS[pdate(k).getDay()];
}
/** "10 November", or "10 November 2025" in another year */
export function prDate(k, today = '') {
  const d = pdate(k),
    y = today ? pdate(today).getFullYear() : d.getFullYear();
  return d.getDate() + ' ' + MON[d.getMonth()] + (d.getFullYear() !== y ? ' ' + d.getFullYear() : '');
}

/**
 * Counts by week across a period, Monday first, for the summary's small bars.
 * @param {string} from the first day @param {string} to the last day
 * @param {(k: string) => number} count what a day adds
 * @returns {number[]}
 */
export function prByWeek(from, to, count) {
  const out = [];
  let s = 0,
    i = 0;
  for (let k = from; k <= to; k = addDays(k, 1)) {
    s += count(k);
    i++;
    if (i === 7 || k === to) {
      out.push(s);
      s = 0;
      i = 0;
    }
  }
  return out;
}
