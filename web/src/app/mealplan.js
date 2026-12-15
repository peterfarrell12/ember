// @ts-check
// Meal plans: what a coach lays out for a client to eat, by week. This module is the rules and nothing else:
// which day of a plan a date falls on, what a day comes to, how a day is sized to a person's calories, what
// counts as following it, and the shopping for a week.
//
// A plan is a library item of kind 'menu' (the older menus are plans of one week or less that go round):
//   body = { about, fit, days: [{ n, meals: [Slot] }], wk?, rep?, tg? }
//   Slot = { m: meal, n: name, k, p, c?, f?, rid?: a recipe of the coach's, e?: 1 an estimate from the food data
//            (a plan read from a file, mealread.js), alt?: [{ n, k, p, c?, f?, rid? }] }
//   wk    how many weeks the plan has, 1 to 4. With it, days are Monday to Sunday of each week in order
//         (wk * 7 of them) and the plan runs from a client's start date. Without it the menu is the older
//         kind: seven days follow the weekday, fewer go round, and it never ends.
//   rep   a plan with weeks starts again after its last week; without it the plan ends there
//   tg    the calories and macros a day the coach built it to: { k, p?, c?, f? }
//
// The rules it keeps:
//  - A day is sized only when the plan says so (fit), only a day of three meals or more, to the nearest
//    quarter of a serving and never under half or over double. Whoever shows a sized figure marks it Estimate.
//  - Following a plan is counted from what the client logged and already shares: a planned meal counts when
//    an entry with its name, or the name of a swap the coach allowed, is in the same meal that day. Nothing
//    else about the day is read, and nothing is ever written to the diary from here.
//  - A figure the plan carries is the coach's own or a recipe's; nothing here works a figure out.

import { addDays, pdate, weekStart } from './util.js';

export const PLAN_WEEKS_MAX = 4;
export const PLAN_ALTS_MAX = 2;
export const PLAN_MEALS_MAX = 12;
const DAY = 86400000;
const WDL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const wd = k => (pdate(k).getDay() + 6) % 7;
const diff = (a, b) => Math.round((pdate(b).getTime() - pdate(a).getTime()) / DAY);
const n0 = x => (Number.isFinite(+x) && +x > 0 ? +x : 0);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** a plan with weeks, rather than one of the older menus */
export const planDated = b => !!(b && b.wk >= 1 && Array.isArray(b.days) && b.days.length === b.wk * 7);

/** the days of a new plan: Monday to Sunday for each week, all empty */
export const planBlank = wk =>
  Array.from({ length: wk * 7 }, (_, i) => ({ n: WDL[i % 7], meals: /** @type {any[]} */ ([]) }));

/**
 * Which day of a plan a date falls on, for one person.
 * @param {any} b the plan's body
 * @param {string | null | undefined} start the person's first day on it (YYYY-MM-DD), if they have one
 * @param {string} k the date asked about
 * @returns {{ i: number, week: number, of: number, state: 'on' } | { i: -1, week: number, of: number, state: 'before' | 'ended' | 'none' }}
 */
export function planDayAt(b, start, k) {
  const days = (b && b.days) || [];
  if (!days.length) return { i: -1, week: 0, of: 0, state: 'none' };
  if (!planDated(b)) return { i: days.length === 7 ? wd(k) : wd(k) % days.length, week: 0, of: 0, state: 'on' };
  const wk = b.wk,
    from = start && DATE.test(start) ? start : '2026-01-05'; // sent to everyone: weeks counted from a fixed Monday
  if (start && diff(from, k) < 0) return { i: -1, week: 0, of: wk, state: 'before' };
  let w = Math.floor(diff(weekStart(from), k) / 7);
  if (w < 0) w = ((w % wk) + wk) % wk;
  if (w >= wk) {
    if (!b.rep && start) return { i: -1, week: w, of: wk, state: 'ended' };
    w = w % wk;
  }
  return { i: w * 7 + wd(k), week: w, of: wk, state: 'on' };
}

/** the last day a person is on a plan, or '' when it has no end */
export function planEnd(b, start) {
  if (!planDated(b) || b.rep || !start || !DATE.test(start)) return '';
  return addDays(weekStart(start), b.wk * 7 - 1);
}

/** what a day comes to, as the plan carries it */
export function dayTotals(d) {
  const t = { k: 0, p: 0, c: 0, f: 0, n: 0, cf: 0 };
  for (const x of (d && d.meals) || []) {
    t.k += n0(x.k);
    t.p += n0(x.p);
    t.c += n0(x.c);
    t.f += n0(x.f);
    t.n++;
    if (x.c != null || x.f != null) t.cf++; // how many meals say their carbohydrate and fat
  }
  return t;
}

/** how many servings of each meal on a day one person is shown: 1, or the day sized to their calories */
export function dayServings(b, d, target) {
  const total = dayTotals(d).k;
  if (!b || !b.fit || !target || ((d && d.meals) || []).length < 3 || !total) return 1;
  return Math.round(Math.max(0.5, Math.min(2, target / total)) * 4) / 4;
}

/**
 * A day against what it was built to.
 * @returns {{ k: number, state: 'none' | 'under' | 'low' | 'near' | 'over' }} k: the share of the calorie target, 0 to 1 and beyond
 */
export function dayAgainst(d, tg) {
  const t = dayTotals(d);
  if (!tg || !n0(tg.k) || !t.n) return { k: 0, state: 'none' };
  const k = t.k / tg.k;
  return { k, state: k < 0.75 ? 'under' : k < 0.93 ? 'low' : k <= 1.07 ? 'near' : 'over' };
}

const same = (a, b) =>
  String(a || '')
    .trim()
    .toLowerCase() ===
  String(b || '')
    .trim()
    .toLowerCase();
/** the names that count for a planned meal: its own and those of the swaps the coach allowed */
export const slotNames = x => [x.n, ...((x.alt || []).map(a => a.n) || [])].filter(Boolean);
/** whether a planned meal was logged, going by the day's entries: same meal, one of its names */
export const slotLogged = (x, entries) =>
  (entries || []).some(e => e && e.m === x.m && slotNames(x).some(n => same(n, e.n)));

/**
 * How a plan was followed over some days, from the entries a person logged.
 * @param {any} b the plan
 * @param {string | null | undefined} start
 * @param {Record<string, { e?: any[] }>} days the diary days at hand, by date
 * @param {string[]} dates the dates to look at
 * @returns {{ days: { k: string, i: number, of: number, done: number }[], done: number, of: number }}
 *   one line for each date the plan covers that has meals; a date not in `days` counts as nothing logged
 */
export function planFollowed(b, start, days, dates) {
  const out = [];
  let done = 0,
    of = 0;
  for (const k of dates) {
    const at = planDayAt(b, start, k);
    if (at.state !== 'on') continue;
    const d = b.days[at.i];
    if (!d || !(d.meals || []).length) continue;
    const es = (days[k] || {}).e || [],
      got = d.meals.filter(x => slotLogged(x, es)).length;
    out.push({ k, i: at.i, of: d.meals.length, done: got });
    done += got;
    of += d.meals.length;
  }
  return { days: out, done, of };
}

/**
 * The shopping for some days of a plan: the ingredients of its recipes added up, and the meals that were
 * typed in listed by name, because their ingredients are not known.
 * @param {any[]} days the plan days to shop for
 * @param {(rid: string) => any} recipe a recipe's body by id, or nothing
 * @param {(d: any) => number} [servings] servings of each meal that day (1 when left out)
 * @returns {{ lines: { n: string, g: number, u: string[], x: number }[], typed: string[] }}
 *   g: grams in all where the ingredient has a weight; u: its measures as written where it has none; x: how
 *   many times it comes up
 */
export function planShopping(days, recipe, servings) {
  /** @type {Record<string, { n: string, g: number, u: string[], x: number }>} */
  const got = {};
  const typed = [];
  for (const d of days || []) {
    const sv = servings ? servings(d) : 1;
    for (const x of d.meals || []) {
      const r = x.rid && recipe(x.rid),
        items = (r && r.items) || [];
      if (!items.length) {
        if (!typed.some(n => same(n, x.n))) typed.push(x.n);
        continue;
      }
      const share = sv / (n0(r.sv) || 1);
      for (const it of items) {
        const key = String(it.n || '')
          .trim()
          .toLowerCase();
        if (!key) continue;
        const line = (got[key] = got[key] || { n: String(it.n).trim(), g: 0, u: [], x: 0 });
        line.x++;
        if (n0(it.g)) line.g += it.g * share;
        else if (it.u && !line.u.includes(it.u)) line.u.push(it.u);
      }
    }
  }
  return { lines: Object.values(got).sort((a, b) => a.n.localeCompare(b.n)), typed };
}

/** a slot as it is kept: only what a slot may hold, trimmed and within bounds */
export function slotClean(x) {
  const one = (/** @type {any} */ y) => ({
    n: String(y.n || '')
      .trim()
      .slice(0, 80),
    k: Math.round(Math.min(5000, n0(y.k))),
    p: Math.round(Math.min(400, n0(y.p))),
    ...(y.c != null ? { c: Math.round(Math.min(900, n0(y.c))) } : {}),
    ...(y.f != null ? { f: Math.round(Math.min(400, n0(y.f))) } : {}),
    ...(y.rid ? { rid: String(y.rid).slice(0, 40) } : {}),
    // a typed meal whose figure was added up from Ember's food data when a plan was read from a file: an estimate
    ...(y.e && !y.rid ? { e: 1 } : {}),
  });
  const alt = (x.alt || [])
    .map(one)
    .filter(a => a.n && a.k)
    .slice(0, PLAN_ALTS_MAX);
  return { m: ['b', 'l', 'd', 's'].includes(x.m) ? x.m : 's', ...one(x), ...(alt.length ? { alt } : {}) };
}

/**
 * A plan's body as it is kept. A plan with weeks keeps every day, empty ones too, so the days stay in step
 * with the weekdays; an older menu keeps only the days that have a meal.
 */
export function planClean(b) {
  const wk = Math.round(n0(b.wk)),
    dated = wk >= 1 && wk <= PLAN_WEEKS_MAX && (b.days || []).length === wk * 7,
    days = (b.days || [])
      .map((d, i) => ({
        n: dated
          ? WDL[i % 7]
          : String(d.n || '')
              .trim()
              .slice(0, 30) || 'Day ' + (i + 1),
        meals: (d.meals || [])
          .map(slotClean)
          .filter(x => x.n)
          .slice(0, PLAN_MEALS_MAX),
      }))
      .filter(d => dated || d.meals.length)
      .slice(0, dated ? wk * 7 : 7),
    tg = b.tg && n0(b.tg.k) ? b.tg : null;
  return {
    about: String(b.about || '')
      .trim()
      .slice(0, 600),
    fit: !!b.fit,
    days,
    ...(dated ? { wk, rep: !!b.rep } : {}),
    ...(tg
      ? {
          tg: {
            k: Math.round(Math.min(8000, n0(tg.k))),
            ...(n0(tg.p) ? { p: Math.round(Math.min(500, tg.p)) } : {}),
            ...(n0(tg.c) ? { c: Math.round(Math.min(1200, tg.c)) } : {}),
            ...(n0(tg.f) ? { f: Math.round(Math.min(500, tg.f)) } : {}),
          },
        }
      : {}),
  };
}

/**
 * The plan a person is on today, out of the menus their coach has sent them: one with weeks that has
 * started and not ended, the latest start first; failing that the newest of the older menus.
 * @param {{ id: string, body: any, start?: string | null }[]} menus in the order they were made
 * @param {string} k today
 */
export function planCurrent(menus, k) {
  const ok = menus.filter(m => ((m.body || {}).days || []).some(d => (d.meals || []).length));
  const dated = ok
    .filter(m => planDated(m.body) && planDayAt(m.body, m.start, k).state === 'on')
    .sort((a, b) => String(b.start || '').localeCompare(String(a.start || '')));
  if (dated.length) return dated[0];
  const old = ok.filter(m => !planDated(m.body));
  return old.length ? old[old.length - 1] : null;
}

/**
 * A person's plans with weeks in the order they run (menus for the weeks ahead, Cillian's feedback, December 2026).
 * A coach lines plans up one after another: each runs from its own start until its last week, or until the
 * next one starts, whichever comes first. One that a later plan replaces before it begins is left out. This
 * agrees with planCurrent, which takes the latest start among the plans that are on.
 * @template {{ id: string, body: any, start?: string | null }} M
 * @param {M[]} menus in the order they were made
 * @param {string} k today
 * @returns {(M & { from: string, to: string, state: 'past' | 'now' | 'next' })[]} to: the last day, or '' when it has no end
 */
export function planQueue(menus, k) {
  const dated = menus
    .filter(m => planDated(m.body) && m.start && DATE.test(m.start))
    .map((m, i) => ({ m, i }))
    .sort((a, b) => String(a.m.start).localeCompare(String(b.m.start)) || a.i - b.i)
    .map(x => x.m);
  const out = [];
  dated.forEach((m, j) => {
    const start = /** @type {string} */ (m.start),
      // a plan starting the same day as a later-made one is replaced by it
      next = dated.slice(j + 1).find(x => /** @type {string} */ (x.start) >= start),
      own = planEnd(m.body, start),
      cut = next ? addDays(/** @type {string} */ (next.start), -1) : '',
      to = own && cut ? (own < cut ? own : cut) : own || cut;
    if (to && to < start) return;
    out.push({ ...m, from: start, to, state: k < start ? 'next' : to && k > to ? 'past' : 'now' });
  });
  return /** @type {any} */ (out);
}

/**
 * The first day of the plan a coach lines up next for a person: the day after the last one lined up ends, or for
 * one that goes round, the Monday after the run it is on. With nothing lined up, next Monday.
 * @param {{ body: any, start?: string | null }[]} menus
 * @param {string} k today
 */
export function planNextStart(menus, k) {
  const q = planQueue(/** @type {any} */ (menus), k).filter(m => m.state !== 'past'),
    monday = addDays(weekStart(k), 7),
    last = q[q.length - 1];
  if (!last) return monday;
  if (last.to) return last.to >= k ? addDays(last.to, 1) : monday;
  const w0 = weekStart(last.from),
    run = last.body.wk * 7,
    n = Math.max(1, Math.ceil((diff(w0, k) + 1) / run));
  return addDays(w0, n * run);
}
