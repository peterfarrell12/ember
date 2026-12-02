// @ts-check
// Packages: a phase of coaching a coach builds once (lessons, habits, forms and notes laid out by day) and
// starts each client on from a date of their own. This module is the schedule and nothing else: given a
// package and a client's start date, what falls on which day, what is open, and how far along they are.
//
// The rules it keeps:
//  - A step opens on its day, never before. One that is past and not done stays open to catch up.
//  - A package on pause releases nothing after the day it was paused.
//  - Only what the client marked done counts as done. Nothing here is written to the client's diary.
//  - The same function answers for the client's app (from their own ticks) and for the coach (from the
//    step ids the client's shared copy carries), so the two can never disagree about a day.

/** @typedef {'lesson' | 'habit' | 'form' | 'note'} StepKind */
/**
 * @typedef {{ id: string, d: number, k: StepKind, iid?: string, t?: string, why?: string, len?: number,
 *   fid?: string, qs?: any[] }} Step
 * id: short and stable; d: the day in the package, 0 is the first; iid: the library item a lesson opens;
 * t: the words of a habit, a form's title or a note; len: how many days a habit runs; fid: the coach's form.
 */
/** @typedef {{ about: string, every: number, steps: Step[] }} PkgBody */
/**
 * @typedef {{ id: string, title: string, body: any, start: string, paused?: string | null,
 *   done?: Record<string, string> }} PkgRun
 * One package as one client has it: the package, their start date, when it was paused, and the steps they
 * marked done, as { stepId: the day they did }.
 */

export const PKG_KINDS = /** @type {StepKind[]} */ (['lesson', 'habit', 'form', 'note']);
/** how often lessons come, in days, as a coach can choose it */
export const PKG_EVERY = [1, 2, 3, 7];
export const PKG_MAX_STEPS = 80;
export const PKG_MAX_DAY = 180;
export const PKG_HABIT_MAX = 90;
/** two lessons overdue or more and a client is behind */
export const PKG_BEHIND = 2;

const DAY = /^\d{4}-\d\d-\d\d$/;
export const isDay = (/** @type {any} */ k) => typeof k === 'string' && DAY.test(k) && !isNaN(Date.parse(k));

/** A day key moved by n days. Worked in UTC, so a change of clocks never moves it. */
export function dayAdd(/** @type {string} */ k, /** @type {number} */ n) {
  const t = Date.parse(k + 'T00:00:00Z') + n * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}
/** Days from a to b: 1 when b is the day after a. */
export function dayDiff(/** @type {string} */ a, /** @type {string} */ b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}
const int = (/** @type {any} */ v, /** @type {number} */ lo, /** @type {number} */ hi, /** @type {number} */ dflt) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};
const str = (/** @type {any} */ v, /** @type {number} */ n) => String(v == null ? '' : v).slice(0, n);

/** A package's body as it may be kept: what does not fit the shape is dropped, the steps are in day order. */
export function pkgClean(/** @type {any} */ b) {
  const src = b && typeof b === 'object' ? b : {},
    seen = new Set(),
    /** @type {Step[]} */ steps = [];
  for (const s of Array.isArray(src.steps) ? src.steps : []) {
    if (!s || !PKG_KINDS.includes(s.k) || steps.length >= PKG_MAX_STEPS) continue;
    const id = str(s.id, 12).replace(/[^a-z0-9]/gi, '');
    if (!id || seen.has(id)) continue;
    /** @type {Step} */
    const o = { id, d: int(s.d, 0, PKG_MAX_DAY, 0), k: s.k };
    if (s.k === 'lesson') {
      o.iid = str(s.iid, 40);
      if (!o.iid) continue;
    } else if (s.k === 'form') {
      o.fid = str(s.fid, 40);
      o.t = str(s.t, 80);
      if (!o.fid) continue;
      // the questions travel with the step, as they were when the package was saved
      if (Array.isArray(s.qs)) o.qs = s.qs.slice(0, 30);
    } else {
      o.t = str(s.t, s.k === 'note' ? 400 : 80).trim();
      if (!o.t) continue;
      if (s.k === 'habit') {
        o.len = int(s.len, 1, PKG_HABIT_MAX, 7);
        if (s.why) o.why = str(s.why, 140);
      }
    }
    seen.add(id);
    steps.push(o);
  }
  steps.sort((a, b) => a.d - b.d);
  return /** @type {PkgBody} */ ({
    about: str(src.about, 300),
    every: PKG_EVERY.includes(+src.every) ? +src.every : 2,
    steps,
  });
}

/** How many days the package runs: to its last step, or the end of its longest habit. */
export function pkgLength(/** @type {any} */ body) {
  let n = 0;
  for (const s of pkgClean(body).steps) n = Math.max(n, s.d + (s.k === 'habit' ? s.len || 1 : 1));
  return n;
}

/** Lay the lessons out again at the package's pace, in their order: the first on day 0, the next `every` days
 * later. Habits, forms and notes keep their days. */
export function pkgSpread(/** @type {Step[]} */ steps, /** @type {number} */ every, start = 0) {
  let i = 0;
  return steps.map(s => (s.k === 'lesson' ? { ...s, d: Math.min(PKG_MAX_DAY, start + every * i++) } : s));
}

/** The last day anything is released on: today, or the day it was paused if that came first. */
export const pkgUpTo = (/** @type {string} */ today, /** @type {string | null | undefined} */ paused) =>
  isDay(paused) && /** @type {string} */ (paused) < today ? /** @type {string} */ (paused) : today;

/** The day of the package a client is on: 0 on their first day, below 0 before it starts. */
export const pkgDayNow = (/** @type {PkgRun} */ run, /** @type {string} */ today) =>
  dayDiff(run.start, pkgUpTo(today, run.paused));

/**
 * What one package holds for a client, step by step, with the date each falls on and where it stands.
 * @returns {{ step: Step, date: string, open: boolean, done: boolean, late: boolean }[]}
 */
export function pkgSteps(/** @type {PkgRun} */ run, /** @type {string} */ today) {
  if (!run || !isDay(run.start)) return [];
  const upTo = pkgUpTo(today, run.paused),
    done = run.done || {};
  return pkgClean(run.body).steps.map(step => {
    const date = dayAdd(run.start, step.d),
      open = date <= upTo,
      isDone = !!done[step.id];
    return { step, date, open, done: isDone, late: open && !isDone && step.k !== 'habit' && date < upTo };
  });
}

/**
 * What falls on one day across a client's packages, for a calendar or for Today. A habit shows on the day it
 * starts only: the habit itself sits in the habits list for its run.
 * @returns {{ kind: StepKind, title: string, done: boolean, open: boolean, late: boolean, pkg: string,
 *   pkgName: string, step: string, id: string, act: string, date: string }[]}
 */
export function pkgOn(
  /** @type {PkgRun[]} */ runs,
  /** @type {string} */ k,
  /** @type {string} */ today,
  /** @type {(iid: string) => string} */ titleOf = () => '',
) {
  const out = [];
  for (const run of runs || [])
    for (const x of pkgSteps(run, today)) {
      if (x.date !== k) continue;
      const s = x.step;
      out.push({
        kind: s.k,
        title:
          s.k === 'lesson'
            ? titleOf(s.iid || '') || 'Lesson'
            : s.k === 'habit'
              ? 'New habit: ' + (s.t || '')
              : s.k === 'form'
                ? 'Answer: ' + (s.t || 'a form')
                : s.t || '',
        done: x.done,
        open: x.open,
        late: x.late,
        pkg: run.id,
        pkgName: run.title,
        step: s.id,
        id: s.iid || '',
        act: 'pkgStep',
        date: x.date,
      });
    }
  return out;
}

/**
 * The habits a client's packages set, each for its run of days, in the shape of a coach's habit:
 * { id, n, why, from, to, src }. `to` is the last day it is practised.
 */
export function pkgHabits(/** @type {PkgRun[]} */ runs, /** @type {string} */ today) {
  const out = [];
  for (const run of runs || [])
    for (const x of pkgSteps(run, today)) {
      const s = x.step;
      if (s.k !== 'habit' || !x.open) continue;
      const to = dayAdd(x.date, (s.len || 1) - 1);
      out.push({
        id: 'pk' + String(run.id).replace(/-/g, '').slice(0, 8) + s.id,
        n: s.t || '',
        why: s.why || '',
        from: x.date,
        to: run.paused && isDay(run.paused) && run.paused < to ? run.paused : to,
        src: 'pkg:' + run.id,
        pkgName: run.title,
      });
    }
  return out;
}
/** The package habits that are practised on a given day. */
export const pkgHabitsOn = (/** @type {PkgRun[]} */ runs, /** @type {string} */ k, /** @type {string} */ today) =>
  pkgHabits(runs, today).filter(h => h.from <= k && k <= h.to);

/**
 * How far along a client is: the day they are on, steps done of those to do (habits are counted in the
 * habits list, not here), how many are open, how many are past and not done, and the next to come.
 */
export function pkgProgress(/** @type {PkgRun} */ run, /** @type {string} */ today) {
  const all = pkgSteps(run, today).filter(x => x.step.k !== 'habit'),
    len = pkgLength(run && run.body),
    day = run && isDay(run.start) ? pkgDayNow(run, today) : -1,
    next = all.find(x => !x.open);
  return {
    day,
    len,
    of: all.length,
    done: all.filter(x => x.done).length,
    open: all.filter(x => x.open).length,
    late: all.filter(x => x.late).length,
    behind: all.filter(x => x.late).length >= PKG_BEHIND,
    paused: !!(run && isDay(run.paused)),
    ended: len > 0 && day >= len - 1 && all.every(x => x.open),
    started: day >= 0,
    next: next ? { step: next.step, date: next.date } : null,
  };
}

/** Where a package with a course's lessons starts: one lesson a day or a week, as the course's name said
 * (", one a day" or ", one a week"), else one every second day. */
export function pkgFromCourse(/** @type {string[]} */ itemIds, /** @type {string} */ pace, newId = stepId) {
  const every = pace === 'week' ? 7 : pace === 'day' ? 1 : 2;
  return pkgClean({
    about: '',
    every,
    steps: pkgSpread(
      itemIds.slice(0, PKG_MAX_STEPS).map(iid => /** @type {Step} */ ({ id: newId(), d: 0, k: 'lesson', iid })),
      every,
    ),
  });
}

/** A new step id: short, and different from any other in the same package in practice. */
export function stepId() {
  return Math.random().toString(36).slice(2, 10);
}

/** What a client's shared copy says about their packages: the step ids they marked done, per package, and
 * nothing else (not when, not what else was opened). */
export function pkgCopy(/** @type {Record<string, Record<string, string>>} */ done, /** @type {string[]} */ ids) {
  /** @type {Record<string, string[]>} */
  const out = {};
  for (const id of ids || []) {
    const d = (done || {})[id];
    out[id] = d ? Object.keys(d).slice(0, PKG_MAX_STEPS) : [];
  }
  return out;
}
