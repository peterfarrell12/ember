// @ts-check
/* Building a phase (a package) by talking to Ember AI: what Ember AI is told about it, its reply laid into the
   phase the coach is working on, and what changed worked out by comparing. Nothing here draws, stores or sends
   anything; the screens are in 08vu-phasetalk.js and the reply's shape is checked by
   supabase/functions/_shared/phase-talk.js, on the server and again here.

   A step is named to Ember AI by its number in day order. One it gives back by that number keeps everything the
   coach put in it, so a lesson is never sent back through Ember AI to be kept. */
import { pkgClean, pkgStepTitle, PKG_KIND_NAME, PKG_MAX_STEPS, PKG_MAX_WK, stepId } from './packages.js';
export { phaseTalkCheck, PH_MAX_LESSONS } from '../../../supabase/functions/_shared/phase-talk.js';

const FORMS_MAX = 6;
const cut = (/** @type {any} */ s, /** @type {number} */ n) =>
  String(s == null ? '' : s)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
const byDay = (/** @type {any[]} */ steps) => steps.slice().sort((a, b) => a.d - b.d);

/**
 * The titles of what the coach has already, as Ember AI is given them: each kind numbered from 1. A client's name
 * in a title is taken out first, since a coach may well have named a programme after someone.
 * @param {{ lessons: any[], forms: any[], menus: any[], wos: any[] }} have each with a title `t`
 * @param {string[]} names the clients' names, to leave out
 */
export function phaseLibrary(have, names = []) {
  const words = [
      ...new Set(
        names.flatMap(n =>
          [String(n || '').trim()].concat(
            String(n || '')
              .trim()
              .split(/\s+/),
          ),
        ),
      ),
    ]
      .filter(w => w.length > 2)
      .sort((a, b) => b.length - a.length)
      .map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    re = words.length ? new RegExp('(?<![\\p{L}])(?:' + words.join('|') + ')(?![\\p{L}])', 'gu') : null,
    list = (/** @type {any[]} */ xs) =>
      xs.map((x, i) => [i + 1, cut(re ? String(x.t || '').replace(re, 'a client') : x.t, 70)]);
  return JSON.stringify({
    lessons: list(have.lessons),
    workouts: list(have.wos),
    forms: list(have.forms),
    mealPlans: list(have.menus),
  });
}

/** One step as Ember AI is given it: its number, its day and its words. */
function stepOut(/** @type {any} */ s, /** @type {number} */ i, /** @type {any} */ ed, /** @type {any} */ titleOf) {
  const o = /** @type {Record<string, any>} */ ({ n: i + 1, on: [s.d + 1], k: s.k });
  if (s.k === 'lesson') {
    o.t = s.t || cut(titleOf(s.iid), 80);
    if (s.nt) o.words = s.nt;
    if (s.key) o.key = s.key;
    if (s.q) o.q = s.q;
  } else if (s.k === 'habit') Object.assign(o, { t: s.t, ...(s.why ? { why: s.why } : {}), days: s.len });
  else if (s.k === 'workout') {
    const w = (ed.wk || {})[s.w] || {};
    o.t = s.t || w.t;
    o.ex = (w.its || []).map((/** @type {any} */ x) => `${x.name || x.ex} ${x.sets} x ${x.reps}`);
  } else if (s.k === 'cardio')
    Object.assign(o, { ty: s.ty, ...(s.min ? { min: s.min } : {}), ...(s.tg ? { tg: s.tg } : {}) });
  else if (s.k === 'stat') Object.assign(o, s.w ? { w: 1 } : {}, s.m && s.m.length ? { m: s.m } : {});
  else if (s.k === 'photo') o.p = s.p;
  else if (s.k === 'menu') o.t = cut(titleOf(s.iid), 80);
  else o.t = s.t;
  return o;
}
/** The phase as Ember AI is given it. A form's questions are left out: only its title goes. */
export function phaseOut(/** @type {any} */ ed, titleOf = (/** @type {string} */ _) => '') {
  return JSON.stringify({
    title: ed.title || '',
    about: ed.about || '',
    every: ed.every,
    order: ed.order || 'day',
    stages: (ed.stages || []).map((/** @type {any} */ x) => ({ week: Math.floor(x.d / 7) + 1, name: x.n })),
    steps: byDay(ed.steps || []).map((s, i) => stepOut(s, i, ed, titleOf)),
  });
}

/** What the builder holds of a phase, copied, so a change can be undone. */
export function phaseKeep(/** @type {any} */ ed) {
  return {
    title: ed.title || '',
    about: ed.about || '',
    every: ed.every,
    order: ed.order || 'day',
    stages: (ed.stages || []).map((/** @type {any} */ x) => ({ ...x })),
    steps: (ed.steps || []).map((/** @type {any} */ s) => ({ ...s })),
    wk: { ...(ed.wk || {}) },
  };
}

/* whether the coach's words ask for the name or the promise to change: else a change to steps leaves them be */
const NAMES = /\b(names?|rename|call(ed)?|titles?|promise|descriptions?|tag ?line)\b/i;

/**
 * Ember AI's reply (already checked) laid into the phase. What the coach has is looked up by number in `have`;
 * a number that is not there, or more than a phase holds, is left out and said in `left`.
 * @param {any} reply @param {any} was what the builder holds now (phaseKeep)
 * @param {{ lessons: any[], forms: any[], menus: any[], wos: any[] }} have
 * @param {{ ask?: string, line: (s: string) => any, id?: () => string }} o `line` reads one written exercise
 */
export function phaseIn(reply, was, have, o) {
  const id = o.id || stepId,
    old = byDay(was.steps),
    used = new Set(),
    first = !old.length,
    /** @type {any[]} */ steps = [],
    wk = { ...was.wk },
    left = { item: 0, wo: 0, form: 0, over: 0 };
  /* a workout kept once in the phase however many days it is on; '' when the phase can hold no more */
  const woKey = (/** @type {string} */ t, /** @type {any[]} */ its) => {
    const same = Object.entries(wk).find(([, x]) => x.t === t && JSON.stringify(x.its) === JSON.stringify(its));
    if (same) return same[0];
    const inUse = new Set(steps.filter(s => s.k === 'workout').map(s => s.w));
    if (inUse.size >= PKG_MAX_WK) return '';
    const k = id();
    wk[k] = { t: t.slice(0, 80), its };
    return k;
  };
  for (const r of reply.steps) {
    const from = r.n && !used.has(r.n) ? old[r.n - 1] : null;
    if (r.n && !from && !r.k) continue; // a number that is not a step of this phase
    if (from) used.add(r.n);
    const base = from && (!r.k || r.k === from.k) ? from : null,
      k = base ? base.k : r.k;
    if (!k) continue;
    /** @type {Record<string, any>} */
    let s = base ? { ...base } : { k };
    if (k === 'lesson') {
      const it = r.item && have.lessons[r.item - 1];
      if (r.item && !it && !(r.t && r.nt)) {
        left.item++;
        if (!base) continue;
      }
      if (it) s = { k, iid: it.id };
      if (!it || r.nt) for (const f of ['t', 'nt', 'key', 'q']) if (r[f]) s[f] = r[f];
      if (!s.iid && !(s.t && s.nt)) continue;
    } else if (k === 'menu') {
      const it = r.item && have.menus[r.item - 1];
      if (it) s.iid = it.id;
      else if (r.item || !base) left.item++;
      if (!s.iid) continue;
    } else if (k === 'form') {
      const f = r.item && have.forms[r.item - 1];
      if (f) Object.assign(s, { fid: f.id, t: cut(f.t, 80), qs: f.qs });
      else if (r.item || !base) left.item++;
      if (!s.fid) continue;
    } else if (k === 'workout') {
      const w = r.item && have.wos[r.item - 1],
        its = w ? w.its : (r.ex || []).map(o.line).filter(Boolean);
      if (r.item && !w) left.item++;
      if (its.length) {
        const key = woKey(w ? w.name || w.t : r.t || (base && (wk[base.w] || {}).t) || 'Workout', its);
        if (!key) {
          left.wo++;
          continue;
        }
        s.w = key;
        delete s.t;
      } else if (base && r.t) s.t = r.t;
      if (!s.w) continue;
    } else {
      for (const f of ['t', 'why', 'len', 'ty', 'min', 'tg', 'w', 'm', 'p']) if (r[f] != null) s[f] = r[f];
      if (k === 'habit' && !s.len) s.len = 14;
      if (k === 'stat' && r.k) {
        // what to take is said whole: a weigh-in asked for alone takes the measurements off
        if (!r.w) delete s.w;
        if (!r.m) delete s.m;
      }
    }
    r.on.forEach((/** @type {number} */ day, /** @type {number} */ i) => {
      if (k === 'form' && steps.filter(x => x.k === 'form').length >= FORMS_MAX) return void left.form++;
      if (steps.length >= PKG_MAX_STEPS) return void left.over++;
      steps.push({ ...s, id: base && !i ? base.id : id(), d: day - 1 });
    });
  }
  // the package's own rules have the last word on every step; a form's questions are carried past them
  const c = pkgClean({ steps, wk }),
    ok = new Map(c.steps.map(s => [s.id, s])),
    named = first || NAMES.test(o.ask || '');
  return {
    title: (named && reply.title) || was.title,
    about: (named && reply.about) || was.about,
    every: reply.every || was.every,
    order: reply.order || was.order,
    stages: reply.stages.length
      ? reply.stages.map((/** @type {any} */ x) => ({ d: (x.w - 1) * 7, n: x.n }))
      : was.stages,
    steps: byDay(steps.filter(s => ok.has(s.id))).map(s =>
      s.k === 'form' ? { ...ok.get(s.id), qs: s.qs } : { ...ok.get(s.id) },
    ),
    wk: c.wk,
    left,
  };
}

/** What was left out of a reply, in a sentence, or ''. */
export function phaseLeft(/** @type {{ item: number, wo: number, form: number, over: number }} */ left) {
  const out = [];
  if (left.item)
    out.push(
      `${left.item === 1 ? 'One step' : left.item + ' steps'} named something that is not in your Library and ${left.item === 1 ? 'was' : 'were'} left out.`,
    );
  if (left.wo) out.push(`A phase holds ${PKG_MAX_WK} different workouts, so the rest were left out.`);
  if (left.form) out.push('A phase holds six forms, so the rest were left out.');
  if (left.over) out.push(`A phase holds ${PKG_MAX_STEPS} steps, so the rest were left out.`);
  return out.join(' ');
}

const EVERY_W = { 1: 'every day', 2: 'every second day', 3: 'every third day', 7: 'once a week' };
/** What two steps are compared by: everything but the day and the id. */
const bare = (/** @type {any} */ s, /** @type {any} */ p) => {
  const w = s.w;
  return JSON.stringify([
    Object.entries(s)
      .filter(([k, v]) => !['id', 'd', 'qs', 'w'].includes(k) && v !== '' && v != null)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
    s.k === 'workout' ? (p.wk || {})[w] : w || 0,
  ]);
};
const daysW = (/** @type {number[]} */ ds) =>
  (ds.length === 1 ? 'day ' : 'days ') +
  ds
    .slice(0, 6)
    .map(d => d + 1)
    .join(', ') +
  (ds.length > 6 ? ' and ' + (ds.length - 6) + ' more' : '');

/**
 * What changed between two versions of a phase, in lines, and the ids of the steps to mark. Worked out by
 * comparing, never taken from what Ember AI says it did.
 */
export function phaseDiff(
  /** @type {any} */ before,
  /** @type {any} */ after,
  titleOf = (/** @type {string} */ _) => '',
  max = 7,
) {
  const /** @type {string[]} */ lines = [],
    marks = /** @type {string[]} */ ([]),
    a = new Map(before.steps.map((/** @type {any} */ s) => [s.id, s])),
    b = new Map(after.steps.map((/** @type {any} */ s) => [s.id, s])),
    name = (/** @type {any} */ s, /** @type {any} */ p) =>
      `${PKG_KIND_NAME[/** @type {keyof typeof PKG_KIND_NAME} */ (s.k)]}: ${cut(pkgStepTitle(s, p, titleOf), 60)}`,
    /* the same step on several days is one line */
    group = (/** @type {any[]} */ list, /** @type {any} */ p) => {
      const m = new Map();
      for (const s of list) m.set(name(s, p), (m.get(name(s, p)) || []).concat([s.d]));
      return [...m];
    };
  if (before.title !== after.title) lines.push(`Named “${after.title}”`);
  if (before.about !== after.about) lines.push('The promise is reworded');
  for (const [n, ds] of group(
    after.steps.filter((/** @type {any} */ s) => !a.has(s.id)),
    after,
  ))
    lines.push(`Added ${n}, ${daysW(ds)}`);
  for (const [n, ds] of group(
    before.steps.filter((/** @type {any} */ s) => !b.has(s.id)),
    before,
  ))
    lines.push(`Took off ${n}, ${daysW(ds)}`);
  for (const s of after.steps) {
    const w = /** @type {any} */ (a.get(s.id));
    if (!w) {
      marks.push(s.id);
      continue;
    }
    const reworded = bare(w, before) !== bare(s, after);
    if (!reworded && w.d === s.d) continue;
    marks.push(s.id);
    lines.push(
      reworded
        ? `Changed ${name(s, after)}${w.d !== s.d ? `, now day ${s.d + 1}` : `, day ${s.d + 1}`}`
        : `Moved ${name(s, after)} from day ${w.d + 1} to day ${s.d + 1}`,
    );
  }
  if (before.every !== after.every)
    lines.push('Lessons come ' + /** @type {any} */ (EVERY_W[after.every] || 'every ' + after.every + ' days'));
  if (before.order !== after.order)
    lines.push(after.order === 'seq' ? 'Lessons open one after another' : 'Lessons open on their day');
  if (JSON.stringify(before.stages || []) !== JSON.stringify(after.stages || []))
    lines.push(
      after.stages.length
        ? 'Stages: ' + after.stages.map((/** @type {any} */ x) => x.n).join(', ')
        : 'Stages taken off',
    );
  return { lines: lines.slice(0, max), more: Math.max(0, lines.length - max), marks };
}
