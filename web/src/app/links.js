// @ts-check
/* To-dos linked to a figure Ember already holds (owner's request, 7 December 2026: "link it to steps, water,
   moving, make it really functional"; plan: https://claude.ai/artifact/B1LZdfVWVtsCH5u3zpzgHo).

   A linked to-do is a habit (habits.js) whose `auto` names one of the links below and whose `v` is its target,
   in the link's own unit. It ticks itself when the day's figure gets there. Nothing new is stored for it: `auto`
   and `v` were always part of a habit, and six of these links were there before, recognised from a habit's
   wording alone (fromName keeps that working).

   This file is rules only. What the day holds is gathered into `facts` by the screens (hbFacts in
   08t-depth.js), which is also where WHOOP's figures are left out of a habit a coach set unless the person
   shares Recovery with that coach. Strava is never in the diary, so nothing here can read it. Nothing about a
   link is sent to Ember AI, and a coach is sent what any habit sends: the days it was done, never the figure. */

/**
 * @typedef {{
 *   w?: number, st?: number, sl?: number, p?: number, tp?: number, fi?: number, m3?: boolean,
 *   weighed?: boolean, xm?: number, xn?: number, ready?: boolean
 * }} Facts what a day holds: water in ml, steps, hours asleep, protein and the protein target in grams, fibre
 *    in grams, whether breakfast, lunch and dinner all have food, whether a weight was logged, minutes of
 *    exercise, how many workouts, whether the recovery check-in was done
 */

/**
 * What a day holds, as the links read it.
 * @param {{ w?: number, e?: any[], x?: any[] }} d the day: water in ml, food entries (m the meal, p protein,
 *   fi fibre), exercise entries (min, src, tr)
 * @param {Record<string, any>} hist the day's line: st steps, sl hours asleep, ty what was typed in by hand,
 *   ws set when WHOOP filled part of the day
 * @param {{ tp?: number, weighed?: boolean, ready?: boolean, whoopOut?: boolean }} more the protein target,
 *   whether a weight was logged and the recovery check-in done, and whoopOut: leave WHOOP's own figures out
 *   (steps and sleep of a day WHOOP filled, unless typed in by hand; workouts WHOOP recorded)
 * @returns {Facts}
 */
export function dayFacts(d, hist, more = {}) {
  const h = hist || {},
    out = !!more.whoopOut,
    typed = Array.isArray(h.ty) ? h.ty : [],
    ws = out && !!h.ws,
    e = (d && d.e) || [],
    xs = ((d && d.x) || []).filter(x => !out || x.src !== 'wh');
  return {
    w: (d && d.w) || 0,
    st: ws && !typed.includes('st') ? 0 : h.st || 0,
    sl: ws && !typed.includes('sl') ? 0 : h.sl || 0,
    p: e.reduce((s, x) => s + (x.p || 0), 0),
    tp: more.tp || 0,
    fi: e.reduce((s, x) => s + (x.fi || 0), 0),
    m3: ['b', 'l', 'd'].every(m => e.some(x => x.m === m)),
    weighed: !!more.weighed,
    xm: xs.reduce((s, x) => s + (x.min || 0), 0),
    // a session in Ember, or anything else of ten minutes or more; a mobility routine alone is not a workout
    xn: xs.filter(x => x.tr === 'train' || x.tr === 'cond' || (!x.tr && (x.min || 0) >= 10)).length,
    ready: !!more.ready,
  };
}
/** Is a figure WHOOP sent being left out of a link on a day. @param {any} k @param {any} d @param {any} hist */
export const whoopHeld = (k, d, hist) =>
  k === 'steps' || k === 'sleep'
    ? !!(hist && hist.ws)
    : k === 'move' || k === 'train'
      ? ((d && d.x) || []).some(x => x.src === 'wh')
      : false;

/* k the value kept in a habit's auto; say how a coach reads it ("linked to steps"); u the unit shown beside
   the figure; def, min, max, step the target in the link's own unit (0: no target, it is done or it is not);
   per how many of the stored unit make one of the shown unit; area where it sits in the habit library */
export const LINKS = [
  {
    k: 'water',
    label: 'Water',
    say: 'water',
    u: 'L',
    def: 2000,
    min: 250,
    max: 8000,
    step: 250,
    per: 1000,
    area: 'nutrition',
  },
  {
    k: 'steps',
    label: 'Steps',
    say: 'steps',
    u: 'steps',
    def: 8000,
    min: 500,
    max: 60000,
    step: 500,
    per: 1,
    area: 'movement',
  },
  {
    k: 'move',
    label: 'Active minutes',
    say: 'active minutes',
    u: 'min',
    def: 30,
    min: 5,
    max: 600,
    step: 5,
    per: 1,
    area: 'movement',
  },
  { k: 'train', label: 'A workout', say: 'workouts', u: '', def: 0, min: 0, max: 0, step: 0, per: 1, area: 'movement' },
  { k: 'sleep', label: 'Sleep', say: 'sleep', u: 'hours', def: 7, min: 3, max: 12, step: 0.5, per: 1, area: 'sleep' },
  {
    k: 'protein',
    label: 'Protein',
    say: 'protein',
    u: 'g protein',
    def: 0,
    min: 0,
    max: 400,
    step: 5,
    per: 1,
    area: 'nutrition',
  },
  {
    k: 'fibre',
    label: 'Fibre',
    say: 'fibre',
    u: 'g fibre',
    def: 30,
    min: 5,
    max: 100,
    step: 5,
    per: 1,
    area: 'nutrition',
  },
  {
    k: 'log',
    label: 'Meals logged',
    say: 'meals logged',
    u: '',
    def: 0,
    min: 0,
    max: 0,
    step: 0,
    per: 1,
    area: 'nutrition',
  },
  {
    k: 'weigh',
    label: 'Weigh-in',
    say: 'weigh-ins',
    u: '',
    def: 0,
    min: 0,
    max: 0,
    step: 0,
    per: 1,
    area: 'nutrition',
  },
  {
    k: 'photo',
    label: 'Progress photo',
    say: 'progress photos',
    u: '',
    def: 0,
    min: 0,
    max: 0,
    step: 0,
    per: 1,
    area: 'nutrition',
  },
  {
    k: 'ready',
    label: 'Recovery check-in',
    say: 'the recovery check-in',
    u: '',
    def: 0,
    min: 0,
    max: 0,
    step: 0,
    per: 1,
    area: 'recovery',
  },
];
/** @param {any} k */
export const linkOf = k => LINKS.find(l => l.k === k) || null;
/** Does a link take a number. Protein does, though it may be left at the person's own target (0). */
export const linkHasTarget = k => {
  const l = linkOf(k);
  return !!l && l.max > 0;
};

/**
 * A target as it may be kept, in the link's own unit: cut to the link's range, and to its step for sleep.
 * 0 for a link with no number, and for protein left at the person's own target.
 * @param {any} k @param {any} v
 */
export function cleanTarget(k, v) {
  const l = linkOf(k);
  if (!l || !l.max) return 0;
  const n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/,/g, ''));
  if (!Number.isFinite(n) || n <= 0) return l.def;
  const c = Math.min(l.max, Math.max(l.min || 1, n));
  return k === 'sleep' ? Math.round(c * 2) / 2 : Math.round(c);
}
/** The target a habit's link works to: its own number, else the link's usual one (protein: the person's own).
 * @param {any} h @param {Facts} [facts] */
export function targetOf(h, facts = {}) {
  const l = linkOf(h && h.auto);
  if (!l) return 0;
  if (l.k === 'protein') return h.v > 0 ? h.v : facts.tp || 0;
  return l.max ? (h.v > 0 ? h.v : l.def) : 0;
}
/** The day's figure a link reads, in the link's own unit. @param {any} k @param {Facts} facts */
function figure(k, facts) {
  const f = facts || {};
  return k === 'water'
    ? f.w || 0
    : k === 'steps'
      ? f.st || 0
      : k === 'move'
        ? f.xm || 0
        : k === 'sleep'
          ? f.sl || 0
          : k === 'protein'
            ? f.p || 0
            : k === 'fibre'
              ? f.fi || 0
              : 0;
}
/**
 * Is a linked habit met by what the day holds. A progress photo is not read from the day: it is ticked when
 * the photo is saved (phTickHabits), so it is never met here.
 * @param {any} h @param {Facts} facts
 */
export function linkDone(h, facts) {
  const k = h && h.auto,
    f = facts || {};
  if (!linkOf(k)) return false;
  if (k === 'log') return !!f.m3;
  if (k === 'weigh') return !!f.weighed;
  if (k === 'train') return (f.xn || 0) > 0;
  if (k === 'ready') return !!f.ready;
  if (k === 'photo') return false;
  const of = targetOf(h, f);
  return of > 0 && figure(k, f) >= of;
}
/**
 * How far along a linked habit is, in the unit it is shown in: { v, of, u }, or null for a link with no number
 * (and for protein when the person has no target to work to).
 * @param {any} h @param {Facts} facts
 * @returns {{ v: number, of: number, u: string } | null}
 */
export function linkProgress(h, facts) {
  const l = linkOf(h && h.auto);
  if (!l || !l.max) return null;
  const of = targetOf(h, facts);
  if (!(of > 0)) return null;
  const show = n => Math.round((n / l.per) * 10) / 10,
    v = figure(l.k, facts);
  return { v: l.k === 'protein' || l.k === 'fibre' ? Math.round(v) : show(v), of: show(of), u: l.u };
}

const thousands = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const plain = n => String(Math.round(n * 10) / 10);
/** A target as it is said: "8,000 steps", "2 litres", "30 minutes", "7.5 hours", "120 g". @param {any} k @param {any} v */
export function targetText(k, v) {
  const l = linkOf(k);
  if (!l || !l.max) return '';
  if (k === 'protein' && !(v > 0)) return 'your target';
  const n = v > 0 ? v : l.def;
  return k === 'water'
    ? plain(n / 1000) + (n === 1000 ? ' litre' : ' litres')
    : k === 'steps'
      ? thousands(n) + ' steps'
      : k === 'move'
        ? plain(n) + ' minutes'
        : k === 'sleep'
          ? plain(n) + (n === 1 ? ' hour' : ' hours')
          : plain(n) + ' g';
}
/** The name a linked habit gets when none is typed. The first six read back through fromName as before.
 * @param {any} k @param {any} [v] */
export function linkName(k, v) {
  const t = targetText(k, v);
  return k === 'water'
    ? 'Drink ' + t + ' of water'
    : k === 'steps'
      ? t
      : k === 'move'
        ? 'Move for ' + t
        : k === 'train'
          ? 'Do a workout'
          : k === 'sleep'
            ? 'Sleep ' + t
            : k === 'protein'
              ? v > 0
                ? 'Eat ' + t + ' of protein'
                : 'Hit your protein target'
              : k === 'fibre'
                ? 'Eat ' + t + ' of fibre'
                : k === 'log'
                  ? 'Log breakfast, lunch and dinner'
                  : k === 'weigh'
                    ? 'Weigh in'
                    : k === 'photo'
                      ? 'Take progress photos'
                      : k === 'ready'
                        ? 'Do your recovery check-in'
                        : '';
}
/** How a coach, a list or a habit's page reads a link: "linked to steps", "linked to water". @param {any} h */
export function linkSays(h) {
  const l = linkOf(h && h.auto);
  return l ? 'linked to ' + l.say : '';
}

const num = s => parseFloat(String(s).replace(/,/g, '')) || 0;
/* a habit's wording that has always linked it, and two more that say a number plainly. A workout, sleep and
   the recovery check-in are linked only when chosen: "Train three times" may be a class Ember never sees. */
const FROM_NAME = /** @type {[string, RegExp][]} */ ([
  ['protein', /^(hit|reach)( your)? protein/i],
  ['steps', /^([\d,.]+)\s*k?\s*steps/i],
  ['water', /^drink ([\d.]+)\s*(l|litres?)\b/i],
  ['log', /^log (breakfast, lunch and dinner|three meals|every meal)/i],
  ['weigh', /^weigh in/i],
  ['photo', /^(take|add) (your )?progress photos?/i],
  ['move', /^move for (\d+)\s*min/i],
  ['fibre', /^eat (\d+)\s*g of fibre/i],
]);
/**
 * Which link a habit's wording names, with its number if it has one: { auto, v } or {}.
 * @param {any} n
 * @returns {{ auto?: string, v?: number }}
 */
export function fromName(n) {
  const s = String(n || '').trim();
  for (const [k, re] of FROM_NAME) {
    const m = re.exec(s);
    if (!m) continue;
    if (k === 'steps')
      return {
        auto: k,
        v: Math.min(
          60000,
          Math.max(500, Math.round(num(m[1].replace(/[,.]/g, ''))) * (/k\s*steps/i.test(s) ? 1000 : 1)),
        ),
      };
    if (k === 'water') return { auto: k, v: Math.min(8000, Math.max(250, Math.round(num(m[1]) * 1000))) };
    if (k === 'move' || k === 'fibre') return { auto: k, v: cleanTarget(k, num(m[1])) };
    return { auto: k };
  }
  return {};
}

/* ---------- Daily targets: one sheet of switches and numbers, for a person and for a coach ---------- */
/** The rows of the Daily targets sheet, in order. A workout is counted by the week. */
export const TARGET_ROWS = ['steps', 'water', 'move', 'sleep', 'protein', 'fibre', 'train'];
/** The id a daily target's habit is kept under, so that saving the sheet again changes it and its run carries on.
 * @param {string} k @param {'me' | 'coach'} whose */
export const targetId = (k, whose) => (whose === 'me' ? 'mt-' : 'ht-') + k;
/**
 * What the sheet shows for a list of habits: for each row whether it is on, its number, and for a workout how
 * many times a week. A habit counts as a row's when it is linked to it and not over.
 * @param {any[]} list @param {string} today
 * @returns {Record<string, { on: boolean, v: number, x: number, id: string }>}
 */
export function targetsNow(list, today) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const k of TARGET_ROWS) {
    const l = /** @type {any} */ (linkOf(k)),
      h = (list || []).find(x => x && x.auto === k && !(x.to && x.to < today));
    out[k] = {
      on: !!h,
      v: h && h.v > 0 ? h.v : l.def,
      x: h && h.k === 'wk' ? h.x : 3,
      id: h ? h.id : '',
    };
  }
  return out;
}
/**
 * A list of habits with the sheet's rows laid in. The rest of the habits stay. A target already set keeps its
 * id, first day, days and length, so its run carries on, and its name follows the new number only while the
 * name was Ember's own. A new one is every day, except a workout, which is so many times a week on whichever
 * days suit. One switched off ends yesterday when it had started before today (so its days stay counted) and
 * simply goes when it had not.
 * @param {any[]} list @param {Record<string, { on?: boolean, v?: number, x?: number }>} rows
 * @param {'me' | 'coach'} whose @param {string} today @param {string} yesterday
 */
export function targetsMerge(list, rows, whose, today, yesterday) {
  const all = (list || []).filter(Boolean),
    now = targetsNow(all, today),
    /** @type {Record<string, any>} */
    put = {},
    /** @type {Set<string>} */
    gone = new Set(),
    fresh = [];
  for (const k of TARGET_ROWS) {
    const r = { ...now[k], ...(rows[k] || {}) },
      was = now[k].id ? all.find(h => h.id === now[k].id) : null;
    if (!r.on) {
      if (was) gone.add(was.id);
      continue;
    }
    const v = k === 'protein' && !(+(r.v || 0) > 0) ? 0 : cleanTarget(k, r.v),
      wk = k === 'train' ? { k: 'wk', x: Math.min(7, Math.max(1, Math.round(r.x || 3))) } : {};
    if (was) {
      const { v: oldV, ...rest } = was;
      put[was.id] = { ...rest, n: was.n === linkName(k, oldV) ? linkName(k, v) : was.n, ...(v ? { v } : {}), ...wk };
    } else
      fresh.push({
        id: targetId(k, whose),
        n: linkName(k, v),
        why: '',
        days: [],
        from: today,
        to: '',
        auto: k,
        ...(v ? { v } : {}),
        ...wk,
      });
  }
  const taken = new Set(all.map(h => h.id));
  return [
    ...all
      .filter(h => !(gone.has(h.id) && !((h.from || '') < today)))
      .map(h => (gone.has(h.id) ? { ...h, to: yesterday } : put[h.id] || h)),
    // an id already used by one that ended earlier gets a new one, so the old one's days stay its own
    ...fresh.map(h => (taken.has(h.id) ? { ...h, id: h.id + '-' + today.replace(/-/g, '') } : h)),
  ];
}
