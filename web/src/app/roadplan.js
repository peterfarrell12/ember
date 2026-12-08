// @ts-check
/* The rules of a client's roadmap, kept apart from the screens so they can be tested on their own
   (web/test/roadplan.test.mjs). A roadmap is the coach's plan for one client: a goal, named phases laid end to
   end from a start week (each with its weeks, its purpose and what it aims for), the events that matter to
   them (a wedding, a holiday) and the coach's note on each week. It travels to the client as the `phases` part
   of coach_assign, as it always has; the goal, goal weight and events are new keys on that same object, so an
   older app shows the phases as before and nothing in the database changed.

   Everything here is counted from figures the app already holds: the weekly summaries a client's app sends
   (or the person's own diary), and their weigh-ins. The expected weight is the plan's own arithmetic (a start
   weight moved by each phase's kg a week, never past the goal): it is the plan, not a forecast, and the screens
   say so. Nothing here goes to Ember AI.

   Also here: the weight over the last seven days (latest weigh-in, average, low and high), which Progress shows
   for a coach and for the person, so one heavy day reads as one day. */
import { addDays, pdate } from './util.js';

const r1 = (/** @type {number} */ v) => Math.round(v * 10) / 10;
const mean = (/** @type {number[]} */ xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const str = (/** @type {any} */ v, /** @type {number} */ n) =>
  String(v == null ? '' : v)
    .trim()
    .slice(0, n);
const isDay = (/** @type {any} */ d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);

/** the most events a roadmap holds */
export const RM_EVENTS = 20;

/**
 * A roadmap as it may be kept and sent: the goal, the goal weight and the events checked, the phases as they
 * were. Used when the coach saves and when the client's app receives one, so a bad value never draws.
 * @param {any} ph
 */
export function rmClean(ph) {
  if (!ph || typeof ph !== 'object') return null;
  const out = { ...ph };
  out.goal = str(ph.goal, 120);
  const g = +ph.gkg;
  out.gkg = g >= 30 && g <= 300 ? r1(g) : 0;
  const k0 = +ph.kg0;
  out.kg0 = k0 >= 30 && k0 <= 300 ? r1(k0) : 0;
  out.ev = (Array.isArray(ph.ev) ? ph.ev : [])
    .filter(e => e && isDay(e.d) && str(e.t, 60))
    .slice(0, RM_EVENTS)
    .map(e => ({ id: str(e.id, 40) || 'e' + e.d, d: e.d, t: str(e.t, 60), note: str(e.note, 200) }))
    .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  if (!out.goal) delete out.goal;
  if (!out.gkg) delete out.gkg;
  if (!out.kg0) delete out.kg0;
  if (!out.ev.length) delete out.ev;
  return out;
}

/**
 * Each phase with its first and last day, laid end to end from the start week.
 * @param {any} ph
 * @returns {any[]}
 */
export function rmDated(ph) {
  let at = (ph && ph.start) || '';
  if (!at) return [];
  return ((ph && ph.list) || []).map((/** @type {any} */ p) => {
    const from = at,
      to = addDays(at, 7 * Math.max(1, +p.w || 1) - 1);
    at = addDays(to, 1);
    return { ...p, from, to };
  });
}

/**
 * Where a day falls on the roadmap: the phase it is in (its index, and which week of how many), or before the
 * first or after the last.
 * @param {any[]} dated from rmDated
 * @param {string} day
 */
export function rmWhere(dated, day) {
  if (!dated.length) return { state: 'none' };
  if (day < dated[0].from) return { state: 'before', p: dated[0], i: 0 };
  const i = dated.findIndex(p => day >= p.from && day <= p.to);
  if (i < 0) return { state: 'after', p: dated[dated.length - 1], i: dated.length - 1 };
  const p = dated[i];
  return {
    state: 'now',
    p,
    i,
    wk: Math.floor((pdate(day).getTime() - pdate(p.from).getTime()) / 6048e5) + 1,
    of: Math.max(1, +p.w || 1),
  };
}

/**
 * The weight a roadmap starts from: what the coach typed, else the average of the weigh-ins in the start week,
 * else the nearest weigh-in within a fortnight either side of the start.
 * @param {any} ph
 * @param {{ d: string, kg: number }[]} wts
 */
export function rmStartKg(ph, wts) {
  if (ph && ph.kg0 > 0) return ph.kg0;
  const start = ph && ph.start;
  if (!start) return 0;
  const ws = (wts || []).filter(w => w && isDay(w.d) && w.kg > 0),
    inWeek = ws.filter(w => w.d >= start && w.d <= addDays(start, 6)).map(w => w.kg);
  if (inWeek.length) return r1(mean(inWeek));
  let best = null,
    gap = 15;
  for (const w of ws) {
    const g = Math.abs(Math.round((pdate(w.d).getTime() - pdate(start).getTime()) / 864e5));
    if (g < gap) ((best = w), (gap = g));
  }
  return best ? best.kg : 0;
}

/**
 * The weight the plan expects on a day: the start weight moved by each phase's kg a week for the weeks of it
 * that have passed, towards the goal and never past it. Null where the plan cannot say (no start weight, no
 * goal weight to give a direction, or a goal the same as the start).
 * @param {any[]} dated from rmDated
 * @param {number} kg0 the start weight
 * @param {number} goal the goal weight
 * @param {string} day
 */
export function rmExpected(dated, kg0, goal, day) {
  if (!(kg0 > 0) || !(goal > 0) || !dated.length) return null;
  const dir = goal < kg0 - 0.05 ? -1 : goal > kg0 + 0.05 ? 1 : 0;
  if (!dir || day < dated[0].from) return null; // the plan says nothing before it starts
  let kg = kg0;
  for (const p of dated) {
    if (day < p.from) break;
    const end = day < p.to ? day : p.to,
      weeks = (pdate(end).getTime() - pdate(p.from).getTime() + 864e5) / 6048e5;
    kg += dir * Math.max(0, +p.rate || 0) * weeks;
  }
  kg = dir < 0 ? Math.max(goal, kg) : Math.min(goal, kg);
  return r1(kg);
}

/**
 * A phase's targets against the client's averages: one row for each thing the phase aims for, with the
 * average over the complete weeks of the phase so far (up to the last four; this week so far in its first
 * week) and the last complete week. `weekOf(week)` gives a week's summary (weekSummary's shape: kcal, prot,
 * steps, sess, kg), or nothing where none was shared.
 * @param {any} p a dated phase
 * @param {(week: string) => any} weekOf
 * @param {string} thisWeek the Monday of this week
 * @param {number | null} expectKg the weight the plan expects at the end of the last complete week
 */
export function rmVs(p, weekOf, thisWeek, expectKg) {
  const done = [];
  for (let w = p.from; w < thisWeek && w <= p.to; w = addDays(w, 7)) done.push(w);
  const span = done.length ? done.slice(-4) : thisWeek >= p.from && thisWeek <= p.to ? [thisWeek] : [],
    last = done.length ? done[done.length - 1] : '',
    // a figure of nought is a figure for sessions (none trained), and a week with nothing shared for the rest
    has = (/** @type {any} */ v, /** @type {string} */ f) => v != null && (v > 0 || (f === 'sess' && v === 0)),
    avg = (/** @type {string} */ f) => {
      const xs = span.map(w => (weekOf(w) || {})[f]).filter(v => has(v, f));
      return xs.length ? mean(xs) : null;
    },
    at = (/** @type {string} */ f) => (last && has((weekOf(last) || {})[f], f) ? weekOf(last)[f] : null),
    rows = [];
  const row = (
    /** @type {string} */ k,
    /** @type {string} */ label,
    /** @type {number | null} */ target,
    /** @type {string} */ f,
    /** @type {number} */ dp,
    /** @type {(t: number) => number} */ near,
  ) => {
    if (!(target != null && target > 0)) return;
    const a = avg(f),
      l = at(f),
      round = (/** @type {number | null} */ v) => (v == null ? null : dp ? r1(v) : Math.round(v));
    rows.push({
      k,
      label,
      target: round(target),
      avg: round(a),
      last: round(l),
      // within a tenth of the target (half a kilogram for weight) reads as on it
      on: a == null ? null : Math.abs(a - target) <= near(target),
    });
  };
  const tenth = (/** @type {number} */ t) => t * 0.1;
  row('kcal', 'Calories', +p.k || null, 'kcal', 0, tenth);
  row('prot', 'Protein, g', +p.p || null, 'prot', 0, tenth);
  row('steps', 'Steps', +p.steps || null, 'steps', 0, tenth);
  // sessions are counted against the week, so within one of the target is on it
  row('sess', 'Sessions a week', +p.sess || null, 'sess', 1, () => 0.5);
  row('kg', 'Weight, kg, expected', expectKg, 'kg', 1, () => 0.5);
  return { rows, weeks: span.length, from: span[0] || '', thisOnly: !done.length };
}

/**
 * The roadmap's events: those still to come, soonest first, and those gone by, newest first.
 * @param {any} ph
 * @param {string} day today
 */
export function rmEvents(ph, day) {
  const ev = (ph && Array.isArray(ph.ev) ? ph.ev : []).filter((/** @type {any} */ e) => e && isDay(e.d));
  return {
    next: ev.filter((/** @type {any} */ e) => e.d >= day).sort((a, b) => (a.d < b.d ? -1 : 1)),
    past: ev.filter((/** @type {any} */ e) => e.d < day).sort((a, b) => (a.d < b.d ? 1 : -1)),
  };
}

/**
 * Weekly points for the weight chart from the roadmap's start to the end of the phase they are in: the
 * week's average weigh-in where there is one, and what the plan expects at the end of that week.
 * @param {any[]} dated
 * @param {(week: string) => any} weekOf
 * @param {number} kg0
 * @param {number} goal
 * @param {string} day today
 */
export function rmWeightWeeks(dated, weekOf, kg0, goal, day) {
  if (!dated.length) return [];
  const where = rmWhere(dated, day),
    end = where.state === 'now' || where.state === 'before' ? where.p.to : dated[dated.length - 1].to,
    out = [];
  for (let w = dated[0].from; w <= end && out.length < 104; w = addDays(w, 7)) {
    const d = weekOf(w) || {};
    out.push({
      week: w,
      kg: w <= day && d.kg > 0 ? d.kg : null,
      exp: rmExpected(dated, kg0, goal, addDays(w, 6)),
    });
  }
  return out;
}

/**
 * The weight over the seven days that end on a day: the latest weigh-in, the average, and the low and high, so
 * one heavy day is read against the week. Null with no weigh-in in those seven days.
 * @param {{ d: string, kg: number }[]} wts
 * @param {string} day
 */
export function sevenDay(wts, day) {
  const from = addDays(day, -6),
    ws = (wts || [])
      .filter(w => w && isDay(w.d) && w.kg > 0 && w.d >= from && w.d <= day)
      .sort((a, b) => (a.d < b.d ? -1 : 1));
  if (!ws.length) return null;
  const kgs = ws.map(w => w.kg),
    last = ws[ws.length - 1];
  return { last, avg: r1(mean(kgs)), lo: r1(Math.min(...kgs)), hi: r1(Math.max(...kgs)), n: ws.length };
}

/**
 * The 7-day average against the week before's: the change, or null where either week has no weigh-in.
 * @param {{ d: string, kg: number }[]} wts
 * @param {string} day
 */
export function sevenDayChange(wts, day) {
  const now = sevenDay(wts, day),
    was = sevenDay(wts, addDays(day, -7));
  return now && was ? r1(now.avg - was.avg) : null;
}
