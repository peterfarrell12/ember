// @ts-check
/* The rules of a client's calendar from their coach, kept apart from the screens so they can be tested on
   their own (web/test/calplan.test.mjs). The coach's side is drawn in 08vj-calendar.js and the client's in
   08vl-calcoach.js.

   A coach puts things on a client's days: a workout, cardio, a body stat, a photo request, a form or a lesson.
   They travel to the client in the coach's assignment for that link, part `cal`, as one list of items:

     { id, d: 'YYYY-MM-DD', k: kind, t: title, n: the coach's note, g: the id of a repeat it belongs to,
       ...what the kind needs (below) }

   An item is a plan to follow, never a change to the diary: nothing is logged for the client. What comes back
   is the client's tick, their "can't do this today" and when, in the copy they share (`calr`). */
import { addDays, pdate } from './util.js';

/** The kinds of item, in the order a day lists them. */
export const CAL_KINDS = /** @type {const} */ ({
  workout: { n: 'Workout', ic: 'dumbbell' },
  cardio: { n: 'Cardio', ic: 'bolt' },
  stat: { n: 'Body stat', ic: 'scale' },
  photo: { n: 'Photo request', ic: 'camera' },
  form: { n: 'Form', ic: 'edit' },
  lesson: { n: 'Lesson', ic: 'book' },
});
export const CAL_ORDER = Object.keys(CAL_KINDS);
/** Kinds of cardio, with the words in a logged activity's name that count as one. */
export const CARDIO = /** @type {const} */ ({
  walk: { n: 'Walk', re: /walk|hike|steps/i },
  run: { n: 'Run', re: /run|jog/i },
  ride: { n: 'Ride', re: /ride|cycl|bike|spin/i },
  row: { n: 'Row', re: /\brow/i },
  swim: { n: 'Swim', re: /swim/i },
  other: { n: 'Cardio', re: /./ },
});
export const MEAS_KEYS = ['Waist', 'Hips', 'Chest', 'Thigh', 'Arm'];
export const POSE_KEYS = ['front', 'side', 'back'];
/** How far back and ahead the list is kept, and how many items at most. */
export const CAL_BACK = 28;
export const CAL_AHEAD = 120;
export const CAL_MAX = 240;
/** How many items one repeat may make. */
export const REPEAT_MAX = 30;

const DATE = /^\d{4}-\d\d-\d\d$/;
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
/** @param {any} x */
const ungroup = x => {
  const o = { ...x };
  delete o.g;
  return o;
};
const int = (v, lo, hi) => {
  const x = Math.round(Number(v));
  return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : lo;
};

/**
 * One item as it may be stored or sent, or null when it is not a real item. Used on both sides, so a list
 * from the other app is never trusted as it stands.
 * @param {any} x
 * @returns {any}
 */
export function calClean(x) {
  if (!x || typeof x !== 'object' || !DATE.test(x.d) || !CAL_KINDS[x.k] || !x.id) return null;
  const out = { id: str(x.id, 24), d: x.d, k: x.k, t: str(x.t, 80) };
  if (x.n) out.n = str(x.n, 400);
  if (x.g) out.g = str(x.g, 24);
  if (x.k === 'workout') {
    if (x.pd != null && x.pd !== '') out.pd = int(x.pd, 0, 13);
    if (Array.isArray(x.ex)) out.ex = x.ex.slice(0, 16).map(e => str(e, 60));
    // the exercises themselves, so the client can start it even when it is not a day of their programme
    if (Array.isArray(x.its))
      out.its = x.its
        .filter(i => i && i.ex)
        .slice(0, 16)
        .map(i => ({
          ex: str(i.ex, 40),
          sets: int(i.sets || 3, 1, 12),
          reps: str(i.reps || '10', 12),
          rest: int(i.rest || 60, 0, 600),
          ...(i.name ? { name: str(i.name, 60) } : {}),
        }));
  } else if (x.k === 'cardio') {
    out.ty = CARDIO[x.ty] ? x.ty : 'other';
    if (x.min) out.min = int(x.min, 0, 600);
    if (x.tg) out.tg = str(x.tg, 60);
  } else if (x.k === 'stat') {
    if (x.w) out.w = 1;
    const m = (Array.isArray(x.m) ? x.m : []).filter(k => MEAS_KEYS.includes(k));
    if (m.length) out.m = m;
    if (!out.w && !m.length) out.w = 1;
  } else if (x.k === 'photo') {
    const p = (Array.isArray(x.p) ? x.p : []).filter(k => POSE_KEYS.includes(k));
    out.p = p.length ? p : ['front'];
  } else if (x.k === 'form') {
    const f = x.f || {};
    out.f = { id: str(f.id, 24), title: str(f.title || 'Form', 60), qs: Array.isArray(f.qs) ? f.qs.slice(0, 30) : [] };
    if (!out.f.qs.length) return null;
  } else if (x.k === 'lesson') {
    if (!x.iid) return null;
    out.iid = str(x.iid, 40);
  }
  if (!out.t) out.t = calTitle(out);
  return out;
}

/**
 * The words an item is called by when the coach gave it no title.
 * @param {any} it
 */
export function calTitle(it) {
  if (it.t) return it.t;
  if (it.k === 'cardio') return (CARDIO[it.ty] || CARDIO.other).n + (it.min ? ', ' + it.min + ' min' : '');
  if (it.k === 'stat') return it.w && it.m ? 'Weigh-in and measurements' : it.m ? 'Measurements' : 'Weigh-in';
  if (it.k === 'photo') return 'Progress photos';
  if (it.k === 'form') return (it.f && it.f.title) || 'Form';
  return CAL_KINDS[it.k] ? CAL_KINDS[it.k].n : 'From your coach';
}

/**
 * The small line under an item's title.
 * @param {any} it
 */
export function calSub(it) {
  if (it.k === 'cardio') return [it.min ? it.min + ' minutes' : '', it.tg || ''].filter(Boolean).join(', ');
  if (it.k === 'stat')
    return [it.w ? 'Weight' : '', ...(it.m || []).map(m => m.toLowerCase())]
      .filter(Boolean)
      .join(', ')
      .replace(/^./, c => c.toUpperCase());
  if (it.k === 'photo')
    return it.p
      .join(', ')
      .replace(/, ([^,]*)$/, ' and $1')
      .replace(/^./, c => c.toUpperCase());
  if (it.k === 'form') return it.f.qs.length + ' question' + (it.f.qs.length === 1 ? '' : 's');
  if (it.k === 'workout')
    return it.ex && it.ex.length ? it.ex.slice(0, 3).join(', ') + (it.ex.length > 3 ? '…' : '') : '';
  return '';
}

/**
 * The dates a repeat falls on, from its first day.
 * @param {string} from YYYY-MM-DD
 * @param {'once'|'week'|'2d'|'day'} every
 * @param {number} times how many in all
 * @returns {string[]}
 */
export function repeatDates(from, every, times) {
  const step = every === 'week' ? 7 : every === '2d' ? 2 : every === 'day' ? 1 : 0,
    n = step ? int(times, 1, REPEAT_MAX) : 1;
  return Array.from({ length: n }, (_, i) => addDays(from, i * step));
}

/**
 * New items for one thing the coach set, once or repeated.
 * @param {any} base an item without id or date
 * @param {string[]} dates
 * @param {() => string} mkId
 */
export function calMake(base, dates, mkId) {
  const g = dates.length > 1 ? mkId() : '';
  return dates.map(d => calClean({ ...base, id: mkId(), d, ...(g ? { g } : {}) })).filter(Boolean);
}

/**
 * The list kept and sent: real items only, inside the window, in date order, at most CAL_MAX (the soonest
 * kept when there are too many).
 * @param {any[]} list
 * @param {string} tk today
 */
export function calTrim(list, tk) {
  const lo = addDays(tk, -CAL_BACK),
    hi = addDays(tk, CAL_AHEAD),
    seen = new Set();
  return (list || [])
    .map(calClean)
    .filter(x => x && x.d >= lo && x.d <= hi && !seen.has(x.id) && seen.add(x.id))
    .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : CAL_ORDER.indexOf(a.k) - CAL_ORDER.indexOf(b.k)))
    .slice(0, CAL_MAX);
}

/**
 * The items on one day, in the order a day lists them.
 * @param {any[]} list
 * @param {string} k
 */
export const calOn = (list, k) =>
  (list || []).filter(x => x.d === k).sort((a, b) => CAL_ORDER.indexOf(a.k) - CAL_ORDER.indexOf(b.k));

/**
 * Move an item to another day, or copy it there.
 * @param {any[]} list
 * @param {string} id
 * @param {string} to
 * @param {{copy?: boolean, mkId?: () => string}} [o]
 */
export function calMove(list, id, to, o = {}) {
  const it = (list || []).find(x => x.id === id);
  if (!it || !DATE.test(to)) return list;
  if (o.copy && o.mkId) {
    return list.concat([{ ...ungroup(it), id: o.mkId(), d: to }]);
  }
  // a moved item leaves its repeat: it is now its own
  return list.map(x => {
    return x.id === id ? { ...ungroup(x), d: to } : x;
  });
}

/**
 * Copy the items of the week starting w0 to the weeks that follow, `weeks` times.
 * @param {any[]} list
 * @param {string} w0 a Monday
 * @param {number} weeks
 * @param {() => string} mkId
 */
export function calCopyWeek(list, w0, weeks, mkId) {
  const src = (list || []).filter(x => x.d >= w0 && x.d < addDays(w0, 7)),
    add = [];
  for (let w = 1; w <= int(weeks, 1, 12); w++)
    for (const x of src) add.push({ ...ungroup(x), id: mkId(), d: addDays(x.d, 7 * w) });
  return list.concat(add);
}

/**
 * Has the client done this item, from what they logged that day? `f` is what the client's app knows about
 * the day: sessions trained in Ember, activities in the diary, a weigh-in, measurements, a photo, and the
 * form and lesson ticks.
 * @param {any} it
 * @param {{sess?: string[], acts?: {n: string, min?: number, tr?: string}[], kg?: boolean, meas?: string[],
 *   photo?: boolean, form?: boolean, lesson?: boolean}} f
 */
export function calAuto(it, f) {
  if (!it || !f) return false;
  switch (it.k) {
    case 'workout':
      // a workout the coach wrote out is done by that workout, not by another session trained the same day
      return (it.its || []).length ? (f.sess || []).includes(it.t) : (f.sess || []).length > 0;
    case 'cardio': {
      const re = (CARDIO[it.ty] || CARDIO.other).re;
      // a strength session trained in Ember is not cardio, whatever its name
      return (f.acts || []).some(a => a && !(a.tr && a.tr !== 'cardio') && re.test(a.n || ''));
    }
    case 'stat':
      return (!it.w || !!f.kg) && (!it.m || it.m.some(m => (f.meas || []).includes(m)));
    case 'photo':
      return !!f.photo;
    case 'form':
      return !!f.form;
    case 'lesson':
      return !!f.lesson;
  }
  return false;
}

/**
 * Where an item stands: done, said no to, missed, today or later. `r` is the client's answer for it.
 * @param {any} it
 * @param {{done?: number, no?: string|number}|undefined} r
 * @param {string} tk
 * @returns {'done'|'no'|'missed'|'today'|'later'}
 */
export function calState(it, r, tk) {
  if (r && r.done) return 'done';
  if (r && r.no) return 'no';
  return it.d < tk ? 'missed' : it.d === tk ? 'today' : 'later';
}

/**
 * The client's answers kept and sent: only for items still on the list, the newest 200.
 * @param {Record<string, any>} resp
 * @param {any[]} list
 */
export function calRespTrim(resp, list) {
  const ids = new Set((list || []).map(x => x.id));
  return Object.fromEntries(
    Object.entries(resp || {})
      .filter(([id, r]) => ids.has(id) && r && (r.done || r.no))
      .slice(-200)
      .map(([id, r]) => [
        id,
        {
          ...(r.done ? { done: int(r.done, 1, 9e15) } : {}),
          ...(r.no ? { no: typeof r.no === 'string' ? str(r.no, 120) : 1 } : {}),
          ...(r.by ? { by: r.by === 'a' ? 'a' : 'h' } : {}),
        },
      ]),
  );
}

/**
 * Done of those set, over a range of days that have passed (today counts once something is done).
 * @param {any[]} list
 * @param {Record<string, any>} resp
 * @param {string} from
 * @param {string} to
 * @param {string} tk
 */
export function calTally(list, resp, from, to, tk) {
  let set = 0,
    done = 0;
  for (const x of list || []) {
    if (x.d < from || x.d > to || x.d > tk) continue;
    const s = calState(x, (resp || {})[x.id], tk);
    if (s === 'today') continue;
    set++;
    if (s === 'done') done++;
  }
  return { set, done };
}

/**
 * Which day of a programme a planned session is, for a date after today: the next one, then round again.
 * Shared with the training review, which counts planned against done.
 * @param {{planDays: number[], progDays: string[], at: number, tk: string}} p
 * @param {string} k
 * @returns {string}
 */
export function rotationName(p, k) {
  if (!p.progDays.length) return '';
  let n = 0;
  for (let d = addDays(p.tk, 1); d < k; d = addDays(d, 1)) if (p.planDays.includes((pdate(d).getDay() + 6) % 7)) n++;
  return p.progDays[(p.at + n) % p.progDays.length];
}
