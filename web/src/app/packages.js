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
//  - A workout, cardio, a body stat or photos in a package are calendar items on the client's side
//    (calplan.js), so they tick themselves off from what is logged, as any item a coach puts on a day.
//  - "One after another" opens a lesson only once the lesson before it is done, as a course does.
//  - A client's own copy (mods) can skip a step or move it to another day, for that client alone.
import { calClean, calTitle, CAL_KINDS } from './calplan.js';

/** @typedef {'lesson' | 'habit' | 'form' | 'note' | 'workout' | 'cardio' | 'stat' | 'photo' | 'message' | 'menu'} StepKind */
/**
 * @typedef {{ id: string, d: number, k: StepKind, iid?: string, t?: string, why?: string, len?: number,
 *   fid?: string, qs?: any[], nt?: string, key?: string, q?: string, w?: string, ty?: string, min?: number,
 *   tg?: string, m?: string[], p?: string[] }} Step
 * id: short and stable; d: the day in the package, 0 is the first; iid: the library item a lesson, a video or a
 * menu opens; t: the words of a habit, a form's title, a note or a message; len: how many days a habit runs;
 * fid: the coach's form; nt, key, q: a lesson's notes, its key point and a question to reflect on; w: which of
 * the package's workouts; ty, min, tg: cardio; w (a stat: 1 for a weigh-in), m: measurements; p: photo poses.
 */
/**
 * @typedef {{ about: string, every: number, steps: Step[], cover: string, photo?: string, welcome?: string,
 *   order: 'day' | 'seq', next?: string, stages: { d: number, n: string }[], wk: Record<string, any> }} PkgBody
 * cover: one of PKG_COVERS; photo: the coach's own picture in their files; welcome: a video to watch first;
 * order: when lessons open; next: the package that follows this one; stages: names for runs of weeks;
 * wk: the package's workouts, each once however many days it is on.
 */
/**
 * @typedef {{ id: string, title: string, body: any, start: string, paused?: string | null,
 *   done?: Record<string, string>, mods?: any }} PkgRun
 * One package as one client has it: the package, their start date, when it was paused, the steps they
 * marked done, as { stepId: the day they did }, and their own copy's changes ({ skip: [ids], at: { id: day } }).
 */

export const PKG_KINDS = /** @type {StepKind[]} */ ([
  'lesson',
  'habit',
  'form',
  'note',
  'workout',
  'cardio',
  'stat',
  'photo',
  'message',
  'menu',
]);
/** the kinds that are calendar items on the client's side, ticked from what they log */
export const PKG_CAL = ['workout', 'cardio', 'stat', 'photo'];
/** plain covers, each one colour of Ember's own */
export const PKG_COVERS = ['forest', 'ember', 'slate', 'sand', 'plum', 'sea'];
export const PKG_MAX_WK = 16;
export const PKG_MAX_STAGES = 12;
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
    /** @type {Record<string, any>} */ wk = {},
    /** @type {Step[]} */ steps = [];
  // the workouts, each kept once: a step names one by its key
  for (const [key, w] of Object.entries(src.wk && typeof src.wk === 'object' ? src.wk : {}).slice(0, PKG_MAX_WK)) {
    const k = str(key, 12).replace(/[^a-z0-9]/gi, ''),
      c = calClean({ ...(w || {}), id: 'w', d: '2026-01-05', k: 'workout' });
    if (!k || !c || !(c.its || []).length) continue;
    wk[k] = { t: c.t, its: c.its };
  }
  for (const s of Array.isArray(src.steps) ? src.steps : []) {
    if (!s || !PKG_KINDS.includes(s.k) || steps.length >= PKG_MAX_STEPS) continue;
    const id = str(s.id, 12).replace(/[^a-z0-9]/gi, '');
    if (!id || seen.has(id)) continue;
    /** @type {Step} */
    const o = { id, d: int(s.d, 0, PKG_MAX_DAY, 0), k: s.k };
    if (s.k === 'lesson') {
      o.iid = str(s.iid, 40);
      if (s.t) o.t = str(s.t, 80).trim();
      if (s.nt) o.nt = str(s.nt, 2000).trim();
      if (s.key) o.key = str(s.key, 200).trim();
      if (s.q) o.q = str(s.q, 200).trim();
      // a lesson is something in the library, or words of the coach's own with a title
      if (!o.iid && !(o.t && o.nt)) continue;
      if (!o.iid) delete o.iid;
    } else if (s.k === 'menu') {
      o.iid = str(s.iid, 40);
      if (!o.iid) continue;
    } else if (s.k === 'form') {
      o.fid = str(s.fid, 40);
      o.t = str(s.t, 80);
      if (!o.fid) continue;
      // the questions travel with the step, as they were when the package was saved
      if (Array.isArray(s.qs)) o.qs = s.qs.slice(0, 30);
    } else if (s.k === 'workout') {
      o.w = str(s.w, 12);
      if (!wk[o.w]) continue;
      if (s.t) o.t = str(s.t, 80).trim();
    } else if (PKG_CAL.includes(s.k)) {
      const c = calClean({ ...s, id: 'x', d: '2026-01-05' });
      if (!c) continue;
      for (const f of ['t', 'ty', 'min', 'tg', 'w', 'm', 'p']) if (c[f] != null && c[f] !== '') o[f] = c[f];
    } else {
      o.t = str(s.t, s.k === 'note' ? 400 : s.k === 'message' ? 600 : 80).trim();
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
  const stages = (Array.isArray(src.stages) ? src.stages : [])
    .map(x => ({ d: int(x && x.d, 0, PKG_MAX_DAY, 0), n: str(x && x.n, 40).trim() }))
    .filter((x, i, a) => x.n && a.findIndex(y => y.d === x.d) === i)
    .sort((a, b) => a.d - b.d)
    .slice(0, PKG_MAX_STAGES);
  /** @type {PkgBody} */
  const out = {
    about: str(src.about, 300),
    every: PKG_EVERY.includes(+src.every) ? +src.every : 2,
    steps,
    cover: PKG_COVERS.includes(src.cover) ? src.cover : 'forest',
    order: src.order === 'seq' ? 'seq' : 'day',
    stages,
    wk: Object.fromEntries(Object.entries(wk).filter(([k]) => steps.some(s => s.k === 'workout' && s.w === k))),
  };
  if (src.photo) out.photo = str(src.photo, 200);
  if (src.welcome) out.welcome = str(src.welcome, 40);
  if (src.next) out.next = str(src.next, 40);
  return out;
}

/** The words a step is called by, when the caller knows the titles of library items. */
export function pkgStepTitle(
  /** @type {Step} */ s,
  /** @type {any} */ body,
  titleOf = (/** @type {string} */ _) => '',
) {
  if (s.k === 'lesson') return s.t || titleOf(s.iid || '') || 'Lesson';
  if (s.k === 'menu') return titleOf(s.iid || '') || 'A meal plan';
  if (s.k === 'workout') return s.t || ((body && body.wk && body.wk[s.w || '']) || {}).t || 'Workout';
  if (PKG_CAL.includes(s.k)) return calTitle(s);
  if (s.k === 'form') return s.t || 'A form';
  if (s.k === 'habit') return s.t || 'A habit';
  return s.t || '';
}
/** What one kind is called. */
export const PKG_KIND_NAME = {
  lesson: 'Lesson',
  habit: 'Habit',
  form: 'Form',
  note: 'Note',
  workout: CAL_KINDS.workout.n,
  cardio: CAL_KINDS.cardio.n,
  stat: CAL_KINDS.stat.n,
  photo: 'Photos',
  message: 'Message',
  menu: 'Meal plan',
};

/** The steps as one client has them: their own copy's skipped steps left out, and its moved ones on their day. */
export function pkgStepsOf(/** @type {any} */ body, /** @type {any} */ mods) {
  const b = pkgClean(body),
    m = pkgModsClean(mods, b);
  if (!m.skip.length && !Object.keys(m.at).length) return b.steps;
  return b.steps
    .filter(s => !m.skip.includes(s.id))
    .map(s => (m.at[s.id] != null ? { ...s, d: m.at[s.id] } : s))
    .sort((a, b2) => a.d - b2.d);
}
/** A client's own copy's changes, as they may be kept: only for steps the package has. */
export function pkgModsClean(/** @type {any} */ mods, /** @type {any} */ body) {
  const ids = new Set(((body && body.steps) || []).map((/** @type {Step} */ s) => s.id)),
    src = mods && typeof mods === 'object' ? mods : {};
  return {
    skip: (Array.isArray(src.skip) ? src.skip : [])
      .filter((/** @type {any} */ x) => ids.has(x))
      .slice(0, PKG_MAX_STEPS),
    at: Object.fromEntries(
      Object.entries(src.at && typeof src.at === 'object' ? src.at : {})
        .filter(([k, v]) => ids.has(k) && v !== '' && v != null && Number.isFinite(+v)) // a day that is not a number is no move
        .slice(0, PKG_MAX_STEPS)
        .map(([k, v]) => [k, int(v, 0, PKG_MAX_DAY, 0)]),
    ),
  };
}

/** How many days the package runs: to its last step, or the end of its longest habit. */
export function pkgLength(/** @type {any} */ body, /** @type {any} */ mods = null) {
  let n = 0;
  for (const s of mods ? pkgStepsOf(body, mods) : pkgClean(body).steps)
    n = Math.max(n, s.d + (s.k === 'habit' ? s.len || 1 : 1));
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
 * `wait` is a lesson whose day has come but which opens only once the lesson before it is done.
 * @returns {{ step: Step, date: string, open: boolean, done: boolean, late: boolean, wait: boolean }[]}
 */
export function pkgSteps(/** @type {PkgRun} */ run, /** @type {string} */ today) {
  if (!run || !isDay(run.start)) return [];
  const upTo = pkgUpTo(today, run.paused),
    done = run.done || {},
    seq = pkgClean(run.body).order === 'seq';
  let before = true; // every lesson so far is done
  return pkgStepsOf(run.body, run.mods).map(step => {
    const date = dayAdd(run.start, step.d),
      isDone = !!done[step.id],
      wait = seq && step.k === 'lesson' && !before && !isDone,
      open = date <= upTo && !wait;
    if (step.k === 'lesson' && !isDone) before = false;
    return {
      step,
      date,
      open,
      done: isDone,
      wait: wait && date <= upTo,
      late: open && !isDone && step.k !== 'habit' && step.k !== 'message' && date < upTo,
    };
  });
}

/**
 * What falls on one day across a client's packages, for a calendar or for Today. A habit shows on the day it
 * starts only: the habit itself sits in the habits list for its run.
 * @returns {{ kind: StepKind, title: string, done: boolean, open: boolean, late: boolean, wait: boolean, pkg: string,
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
          s.k === 'habit'
            ? 'New habit: ' + (s.t || '')
            : s.k === 'form'
              ? 'Answer: ' + (s.t || 'a form')
              : pkgStepTitle(s, run.body, titleOf),
        done: x.done,
        open: x.open,
        late: x.late,
        wait: x.wait,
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
  const all = pkgSteps(run, today).filter(x => x.step.k !== 'habit' && x.step.k !== 'message'),
    len = pkgLength(run && run.body, run && run.mods),
    day = run && isDay(run.start) ? pkgDayNow(run, today) : -1,
    next = all.find(x => !x.open && !x.done);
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

/** What a package holds, in a few words: "4 weeks · 14 lessons · 12 workouts · 3 forms". */
export function pkgSummary(/** @type {any} */ body) {
  const b = pkgClean(body),
    len = pkgLength(b),
    /** @type {Record<string, number>} */ n = {};
  for (const s of b.steps) n[s.k] = (n[s.k] || 0) + 1;
  const plural = (/** @type {number} */ x, /** @type {string} */ one, /** @type {string} */ many) =>
    x + ' ' + (x === 1 ? one : many);
  const parts = [
    len >= 14 && len % 7 === 0 ? plural(len / 7, 'week', 'weeks') : plural(len, 'day', 'days'),
    n.lesson ? plural(n.lesson, 'lesson', 'lessons') : '',
    n.workout ? plural(n.workout, 'workout', 'workouts') : '',
    n.cardio ? plural(n.cardio, 'cardio session', 'cardio sessions') : '',
    n.habit ? plural(n.habit, 'habit', 'habits') : '',
    n.form ? plural(n.form, 'form', 'forms') : '',
    n.menu ? plural(n.menu, 'meal plan', 'meal plans') : '',
    n.stat ? plural(n.stat, 'body stat', 'body stats') : '',
    n.photo ? plural(n.photo, 'photo day', 'photo days') : '',
  ].filter(Boolean);
  return len ? parts.join(' · ') : 'Nothing in it yet';
}

/** The stage a day of the package is in: the last stage that starts on or before it. */
export function pkgStageOf(/** @type {any} */ body, /** @type {number} */ d) {
  let n = '';
  for (const x of pkgClean(body).stages) if (x.d <= d) n = x.n;
  return n;
}

/**
 * For the coach's page of a package: each step with how many of the clients on it have reached it, and how
 * many have done it. Messages are the coach's to send, and habits are ticked day by day, so neither is here.
 * @returns {{ step: Step, reached: number, done: number }[]}
 */
export function pkgFunnel(/** @type {any} */ body, /** @type {PkgRun[]} */ runs, /** @type {string} */ today) {
  const per = (runs || []).map(r => new Map(pkgSteps(r, today).map(x => [x.step.id, x])));
  return pkgClean(body)
    .steps.filter(s => s.k !== 'message' && s.k !== 'habit') // a habit is ticked day by day, in the habits list
    .map(step => {
      let reached = 0,
        done = 0;
      for (const m of per) {
        const x = m.get(step.id);
        if (!x) continue;
        if (x.open || x.done) reached++;
        if (x.done) done++;
      }
      return { step, reached, done };
    });
}

/** The id a package step has as a calendar item on the client's side. */
export const pkgCalId = (/** @type {string} */ pkg, /** @type {string} */ step) =>
  'pk' + String(pkg).replace(/-/g, '').slice(0, 8) + step;

/**
 * A client's package steps that are calendar items (a workout, cardio, a body stat, photos), as calplan.js
 * items, for every day up to the pause: they show on the calendar and on To do today, and tick themselves off
 * from what is logged.
 */
export function pkgCalItems(/** @type {PkgRun[]} */ runs, /** @type {string} */ today) {
  const out = [];
  for (const run of runs || []) {
    if (!run || !isDay(run.start)) continue;
    const b = pkgClean(run.body),
      paused = isDay(run.paused) ? /** @type {string} */ (run.paused) : '';
    for (const x of pkgSteps(run, today)) {
      const s = x.step;
      if (!PKG_CAL.includes(s.k) || (paused && x.date > paused)) continue;
      const w = s.k === 'workout' ? b.wk[s.w || ''] : null,
        it = calClean({
          id: pkgCalId(run.id, s.id),
          d: x.date,
          k: s.k,
          t: s.k === 'workout' ? s.t || (w && w.t) || 'Workout' : s.t,
          n: run.title,
          ...(s.k === 'workout'
            ? { its: (w && w.its) || [], ex: ((w && w.its) || []).map((/** @type {any} */ i) => i.name || i.ex) }
            : {}),
          ...(s.k === 'cardio' ? { ty: s.ty, min: s.min, tg: s.tg } : {}),
          ...(s.k === 'stat' ? { w: s.w, m: s.m } : {}),
          ...(s.k === 'photo' ? { p: s.p } : {}),
        });
      if (it) out.push({ ...it, pkg: run.id, step: s.id });
    }
  }
  return out;
}

/** A step done counts from either place: ticked in the package, or ticked as a calendar item. */
export function pkgDoneWith(
  /** @type {PkgRun} */ run,
  /** @type {Record<string, string>} */ done,
  /** @type {Record<string, any>} */ calResp,
) {
  /** @type {Record<string, string>} */
  const out = { ...(done || {}) };
  for (const s of pkgClean(run && run.body).steps) {
    if (!PKG_CAL.includes(s.k)) continue;
    const r = (calResp || {})[pkgCalId(run.id, s.id)];
    if (r && r.done) out[s.id] = out[s.id] || '1';
  }
  return out;
}

/**
 * The start of each package in a row, from the first one's start: the next starts the day after the one
 * before ends. Follows `next` at most four deep, and never round in a circle.
 * @param {string} firstId
 * @param {string} start
 * @param {(id: string) => any} bodyOf the body of a package, or null when there is no such package
 * @returns {{ id: string, start: string }[]}
 */
export function pkgChain(firstId, start, bodyOf) {
  const out = [],
    seen = new Set();
  let id = firstId,
    at = start;
  while (id && !seen.has(id) && out.length < 5) {
    const b = bodyOf(id);
    if (!b) break;
    seen.add(id);
    out.push({ id, start: at });
    at = dayAdd(at, Math.max(1, pkgLength(b)));
    id = pkgClean(b).next || '';
  }
  return out;
}

/** Copy the steps of one week (days w*7 to w*7+6) to the week after it, with new ids. */
export function pkgCopyWeek(/** @type {Step[]} */ steps, /** @type {number} */ w, newId = stepId) {
  const from = w * 7,
    add = steps
      .filter(s => s.d >= from && s.d < from + 7 && s.d + 7 <= PKG_MAX_DAY)
      .map(s => ({ ...s, id: newId(), d: s.d + 7 }));
  return steps.concat(add).slice(0, PKG_MAX_STEPS);
}

/**
 * Ember's example structures: a frame of steps any coach can use, with nothing written for them. Lessons,
 * habits and words are the coach's own to add, so none are invented here.
 */
export function pkgExample(/** @type {'start' | 'phase'} */ which, /** @type {any} */ checkin, newId = stepId) {
  const weeks = which === 'phase' ? 12 : 4,
    steps = [];
  for (let w = 0; w < weeks; w++) steps.push({ id: newId(), d: w * 7, k: 'stat', w: 1 });
  steps.push({ id: newId(), d: 0, k: 'photo', p: ['front', 'side', 'back'] });
  steps.push({ id: newId(), d: weeks * 7 - 1, k: 'photo', p: ['front', 'side', 'back'] });
  if (which === 'phase') steps.push({ id: newId(), d: 6 * 7 - 1, k: 'photo', p: ['front', 'side', 'back'] });
  if (checkin && checkin.qs && checkin.qs.length) {
    const every = which === 'phase' ? 28 : 7;
    for (let d = every - 1; d < weeks * 7; d += every)
      steps.push({
        id: newId(),
        d,
        k: 'form',
        fid: String(checkin.id || 'checkin'),
        t: checkin.title || 'Check-in',
        qs: checkin.qs,
      });
  }
  return pkgClean({
    about: '',
    every: 2,
    stages:
      which === 'phase'
        ? [
            { d: 0, n: 'Weeks 1 to 4' },
            { d: 28, n: 'Weeks 5 to 8' },
            { d: 56, n: 'Weeks 9 to 12' },
          ]
        : [],
    steps,
  });
}

/** What a client chose to send their coach about lessons, as their shared copy carries it: the newest 30. */
export function pkgReflCopy(/** @type {Record<string, Record<string, any>>} */ refl, /** @type {string[]} */ ids) {
  const flat = [];
  for (const id of ids || [])
    for (const [step, r] of Object.entries((refl || {})[id] || {}))
      if (r && r.sent && r.t)
        flat.push({ p: id, s: step, t: String(r.t).slice(0, 600), d: String(r.d || '').slice(0, 10) });
  flat.sort((a, b) => (a.d < b.d ? 1 : -1));
  /** @type {Record<string, Record<string, { t: string, d: string }>>} */
  const out = {};
  for (const x of flat.slice(0, 30)) (out[x.p] = out[x.p] || {})[x.s] = { t: x.t, d: x.d };
  return out;
}
