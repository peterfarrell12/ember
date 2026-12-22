// @ts-check
// Coaching on Supabase: a coach and a client as two accounts. The database holds the rules
// (supabase/migrations/…_coaching.sql); this file is the calls, and the one piece of logic that must not be
// wrong: cutting what a client's app sends down to what the client has chosen to share.

import { cleanRace } from './race.js';
import { cyLevel, cycleForCoach } from './cycle.js';
import { withTimeout } from './util.js';

export const SHARE_AREAS = /** @type {const} */ (['food', 'training', 'weight', 'recovery']);
export const SHARE_LABEL = {
  food: ['Food', 'What you eat and drink, your targets and your calorie averages'],
  training: ['Training', 'Sessions, your programme, records and rehab'],
  weight: ['Weight', 'Weigh-ins, your trend and your goal weight'],
  recovery: ['Recovery', 'Daily check-ins, sleep and recovery scores'],
};

/* which part of a client's summary belongs to which area; anything not listed here is never sent */
const STATUS_ALWAYS = ['upd', 'streak', 'tasksDone', 'tasksTot'];
const STATUS_BY_AREA = {
  food: ['kcalAvg', 'kcalT', 'protAvg', 'protT', 'logged7'],
  training: [
    'sess7',
    'plan7',
    'lastSess',
    'progN',
    'progWk',
    'progWeeks',
    'prs14',
    'prD',
    'prN',
    'rehabN',
    'rehabPh',
    'pain',
    'painPrev',
  ],
  weight: ['kg', 'kg30'],
  recovery: ['ready', 'readyK', 'readyWs'],
};
const EVENT_AREA = { dumbbell: 'training', trophy: 'training', pulse: 'training', scale: 'weight', alert: 'recovery' };
/* the fields of a day's history line, by area */
const HIST_BY_AREA = {
  food: ['k', 'p', 'c', 'f', 'n', 'w', 'm3', 'cf', 'd', 'zn', 'im'],
  training: ['ex', 'xm', 'ts'],
  recovery: ['rd', 'sl', 'hv', 'hm', 'rh', 'sn', 'bk', 'st', 'ab', 'pm', 'pe', 'ph', 'ty'],
};
/**
 * What a message is about, cut to a small label: the kind of thing, its day, its id and its name. Nothing
 * of the thing itself travels with a message.
 * @param {{ k?: string, d?: string, id?: string, n?: string }} ref
 */
/**
 * Is this a small picture of the kind Ember keeps for a coach's photo: a JPEG, PNG or WebP as a data address,
 * never SVG and never a link. Checked where it is saved and again where it is shown.
 * @param {unknown} v
 */
export const photoOk = v =>
  typeof v === 'string' && v.length <= 60000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(v);
export function msgRef(ref) {
  const k = ['meal', 'sess', 'wt', 'photo', 'day', 'ck', 'msg', 'item', 'cast', 'auto', 'hb', 'ex', 'term'].includes(
    String(ref.k),
  )
    ? String(ref.k)
    : 'day';
  return {
    k,
    d: /^\d{4}-\d\d-\d\d$/.test(String(ref.d || '')) ? String(ref.d) : '',
    id: String(ref.id || '').slice(0, 60),
    n: String(ref.n || '').slice(0, 80),
    ...(ref.g ? { g: 1 } : {}), // sent to several clients at once, and said to be
    ...(ref.a ? { a: 1 } : {}), // sent by one of the coach's rules by itself, and said to be
  };
}
/* the file a message carries, kept small: what it is, where it is, and what the player needs to know */
export function msgMedia(md) {
  const k = ['video', 'voice', 'photo'].includes(String(md.k)) ? String(md.k) : 'photo';
  const n = (v, hi) => (Number.isFinite(+v) && +v > 0 ? Math.min(hi, Math.round(+v)) : 0);
  return {
    k,
    path: String(md.path || '').slice(0, 300),
    mime: String(md.mime || '').slice(0, 40),
    ...(n(md.s, 600) ? { s: n(md.s, 600) } : {}),
    ...(n(md.w, 10000) ? { w: n(md.w, 10000) } : {}),
    ...(n(md.h, 10000) ? { h: n(md.h, 10000) } : {}),
    ...(n(md.b, 6e7) ? { b: n(md.b, 6e7) } : {}),
  };
}
const pick = (from, keys) => {
  const out = {};
  for (const k of keys) if (from && from[k] !== undefined) out[k] = from[k];
  return out;
};
/* the four areas as true or false. The cycle is a fifth, apart from them and never part of "everything": it is
   there only when the person chose a level for it (1 or 2), so a link that shares none looks as it always did */
/** @param {any} share @returns {Record<string, any>} */
const clean = share => {
  const lv = cyLevel(share && share.cycle);
  return { ...Object.fromEntries(SHARE_AREAS.map(a => [a, !!(share && share[a])])), ...(lv ? { cycle: lv } : {}) };
};

/* the sets of the last twelve sessions, for the coach's review: exercise, weight and reps (and reps left in reserve where the
   programme asks for them), kept small */
export function sessSets(sx) {
  return (Array.isArray(sx) ? sx : [])
    .filter(s => s && s.id && Array.isArray(s.items))
    .slice(0, 12)
    .map(s => ({
      id: String(s.id).slice(0, 40),
      ...(typeof s.pd === 'number' && s.pd >= 0 && s.pd < 14 ? { pd: s.pd } : {}),
      ...(s.cn ? { cn: String(s.cn).slice(0, 280) } : {}),
      ...(s.hurt ? { hurt: 1 } : {}),
      items: s.items.slice(0, 20).map(it => ({
        ex: String(it.ex || '').slice(0, 60),
        sets: (Array.isArray(it.sets) ? it.sets : []).slice(0, 12).map(x => {
          // reps left in reserve, third, only when the person logged it for a set the programme asked it of
          const rir = x.length > 2 && x[2] !== '' && x[2] != null ? Math.round(Number(x[2])) : -1;
          return rir >= 0 && rir <= 10
            ? [Number(x[0]) || 0, Number(x[1]) || 0, rir]
            : [Number(x[0]) || 0, Number(x[1]) || 0];
        }),
      })),
    }));
}
/* the race a person is training for goes with Training (race.js) */
const raceOf = p => {
  const race = cleanRace(p.race);
  return race ? { race } : {};
};
/**
 * What a client's app sends to their coach, cut down to what the client shares. Everything a coach can ever
 * see about a client passes through here, on the client's own device, before it leaves.
 *
 * @param {{ name?: string, goal?: string, st?: object, ev?: { id?: string, d: string, k: string, s: string }[], msgs?: any[],
 *   profile?: any, days?: Record<string, any>, train?: any, progs?: Record<string, any>, cycle?: any, today?: string }} full
 *   cycle is the person's cycle record and today their date: both are needed for any of it to be sent
 * @param {Partial<Record<'food' | 'training' | 'weight' | 'recovery', boolean>> & { cycle?: number }} share
 */
export function sharedCopy(full, share) {
  const on = clean(share);
  const st = pick(full.st, STATUS_ALWAYS);
  for (const a of SHARE_AREAS) if (on[a]) Object.assign(st, pick(full.st, STATUS_BY_AREA[a]));
  const out = {
    name: String(full.name || '').slice(0, 40),
    goal: on.weight ? String(full.goal || '') : '',
    share: on,
    st,
    // a day of every habit the coach set goes whatever is shared, as the days of those habits always do
    ev: (full.ev || []).filter(e => e.k === 'check' || on[EVENT_AREA[e.k]]).slice(0, 12),
    msgs: (full.msgs || []).slice(-30),
    v: Date.now(),
  };
  // the cycle, only at the level the person chose for this coach, cut by the cycle's own rules (cycle.js)
  const cy = on.cycle ? cycleForCoach(full.cycle, on.cycle, full.today || '') : null;
  if (cy) out.cy = cy;
  else if (on.cycle) {
    // a level with nothing behind it (tracking switched off) is not said to the coach either
    out.share = { ...on };
    delete out.share.cycle;
  }
  // the copy of the app itself, for "see what the client sees"
  const p = full.profile;
  if (p) {
    const hist = {};
    for (const [date, h] of Object.entries(p.hist || {})
      .sort()
      .slice(-60)) {
      const line = {};
      for (const a of /** @type {const} */ (['food', 'training', 'recovery']))
        if (on[a]) Object.assign(line, pick(h, HIST_BY_AREA[a]));
      if (Object.keys(line).length) hist[date] = line;
    }
    const profile = {
      ...pick(p, ['coachName', 'xp', 'gems', 'fr', 'best', 'ach', 'lg', 'st', 'created', 'theme', 'brks', 'onboarded']),
      hist,
      ...(on.food ? pick(p, ['t', 'goal', 'rate', 'exAdd', 'usual', 'fast']) : {}),
      ...(on.weight
        ? {
            ...pick(p, ['kg', 'goalKg', 'sex', 'age', 'cm', 'act']),
            wts: (p.wts || []).slice(-120),
            meas: (p.meas || []).slice(-40),
          }
        : {}),
      ...(on.training ? { ...pick(p, ['prog', 'tasks', 'plan']), ...raceOf(p) } : {}),
    };
    const days = {};
    for (const [date, d] of Object.entries(full.days || {})
      .sort()
      .slice(-14)) {
      const day = { date };
      if (on.food) Object.assign(day, pick(d, ['e', 'w', 'cf', 'done', 'zone']));
      if (on.training) Object.assign(day, pick(d, ['x']));
      days[date] = day;
    }
    const t = full.train || {};
    const train = {
      ...(on.training
        ? {
            ...pick(t, ['lifts', 'rehab', 'rplans', 'rlog', 'cx']),
            sess: (t.sess || []).slice(0, 30),
            sx: sessSets(t.sx),
          }
        : {}),
      ...(on.recovery ? pick(t, ['ready']) : {}),
    };
    out.view = { profile, days, train, progs: on.training ? full.progs || {} : {} };
  }
  return out;
}

const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round = (x, dp = 0) => (x == null ? null : Math.round(x * 10 ** dp) / 10 ** dp);
const utc = key => Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10));
const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
const plusDays = (key, n) => {
  const [y, m, d] = key.split('-').map(Number),
    t = new Date(y, m - 1, d + n);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};

/**
 * One week of a person's own data as a handful of averages, cut to what they share. Written by the client's
 * app for their coach, so a coach's phases and trends have history without the diary ever being read.
 * @param {{ week: string, hist: Record<string, any>, wts: { d: string, kg: number }[], sess: { d: string, kind?: string }[], planned?: number,
 *   habits?: { done: number, of: number, per?: any[] } }} own
 *   week is the Monday; planned is how many sessions the programme asks for in a week; habits is how many of
 *   the coach's habits were ticked out of how many there were to tick (sent whatever is shared, like tasks)
 * @param {Partial<Record<'food' | 'training' | 'weight' | 'recovery', boolean>>} share
 */
export function weekSummary(own, share) {
  const on = clean(share),
    days = Array.from({ length: 7 }, (x, i) => plusDays(own.week, i)),
    end = days[6],
    lines = days.map(d => own.hist[d]).filter(Boolean),
    logged = lines.filter(h => h.n > 0 && !h.im),
    out = { week: own.week };
  if (on.food) {
    out.days = logged.length;
    out.kcal = round(mean(logged.map(h => h.k || 0)));
    out.prot = round(mean(logged.map(h => h.p || 0)));
    out.fibre = round(mean(logged.filter(h => h.fi != null).map(h => h.fi)));
  }
  if (on.weight) {
    const ws = (own.wts || []).filter(w => w.d >= own.week && w.d <= end).map(w => w.kg);
    out.kg = round(mean(ws), 1);
    out.weighs = ws.length;
  }
  if (on.training) {
    out.sess = (own.sess || []).filter(s => s.d >= own.week && s.d <= end && s.kind !== 'rehab').length;
    out.plan = own.planned || 0;
  }
  if (on.recovery || on.training) {
    const steps = lines.filter(h => h.st > 0).map(h => h.st);
    if (steps.length) out.steps = round(mean(steps));
  }
  // the week's sleep, resting heart rate and heart rate variability, so Progress can look back past the
  // sixty days of daily lines in the shared copy: averages only, and only with Recovery shared
  if (on.recovery) {
    for (const [f, dp] of /** @type {const} */ ([
      ['sl', 1],
      ['rh', 0],
      ['hv', 0],
    ])) {
      const got = lines.filter(h => h[f] > 0).map(h => h[f]);
      if (got.length) out[f] = round(mean(got), dp);
    }
  }
  // habits the coach set: how many were ticked, and nothing else from the diary
  if (own.habits && own.habits.of > 0) out.hab = { done: Math.min(own.habits.done, own.habits.of), of: own.habits.of };
  // and for each habit the coach set: counts, runs, and the week's seven marks (perHabit in habits.js).
  // The person's own habits are never in this list, and no amount or note travels; an answer travels only
  // for a number or a rating the coach asked for.
  const per = ((own.habits && own.habits.per) || [])
    .filter(x => x && x.id)
    .slice(0, 20)
    .map(x => {
      const n = v => Math.max(0, Math.min(999, Math.round(+v || 0))),
        o = { id: String(x.id).slice(0, 40), d: n(x.d), o: n(x.o), r: n(x.r), b: n(x.b), m: n(x.m) };
      if (x.of) Object.assign(o, { t: n(x.t), of: n(x.of) });
      // marks, never dates or amounts: counted by the week, built, and freezes used this week
      if (x.w) o.w = 1;
      if (x.bu) o.bu = 1;
      if (x.z) o.z = Math.min(7, n(x.z));
      // which days of this week it was done (owner's decision, 3 December 2026): seven marks, nothing else
      if (typeof x.ds === 'string' && /^[01z-]{7}$/.test(x.ds)) o.ds = x.ds;
      // and the five weeks before it, in the same marks
      if (typeof x.hx === 'string' && /^[01z-]{35}$/.test(x.hx)) o.hx = x.hx;
      // the answers to a number or a rating the coach asked for, a day at a time: numbers or nothing
      const vals = (list, len) =>
        Array.isArray(list) && list.length === len
          ? list.map(v =>
              typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100000 ? Math.round(v * 10) / 10 : null,
            )
          : null;
      const vs = vals(x.vs, 7),
        vx = vals(x.vx, 35);
      if (vs) o.vs = vs;
      if (vx && vx.some(v => v !== null)) o.vx = vx;
      return o;
    });
  if (per.length) out.hab = { ...(out.hab || { done: 0, of: 0 }), per };
  return out;
}

/**
 * How engaged a client is, from what they share. Each part is a share of what was asked for; a part the
 * client does not share, or that the coach has not asked for, is left out and does not count against them.
 * Nothing from before they became a client counts either: `since` is the day the link was accepted, and
 * there is no score at all for their first two days.
 * @param {{ share: any, st: any, weeks: { week: string, data: any }[], checkins: { week: string, kind: string }[],
 *   schedule?: { every?: number } | null, thisWeek: string, since?: string, today?: string }} c
 * @returns {{ score: number | null, state: 'On track' | 'Slipping' | 'Behind' | 'Not enough yet', parts: { key: string, label: string, done: number, of: number }[] }}
 */
export function engagement(c) {
  const on = clean(c.share),
    st = c.st || {},
    parts = [],
    since = c.since || '0000-00-00';
  // the last four finished weeks they were a client for the whole of
  const last4 = Array.from({ length: 4 }, (x, i) => plusDays(c.thisWeek, -7 * (i + 1))).filter(w => w >= since);
  if (c.schedule) {
    const every = c.schedule.every || 1,
      inWeek = /** @type {Set<string>} */ (
        new Set((c.checkins || []).filter(k => k.kind === 'checkin').map(k => k.week))
      ),
      early = inWeek.has(c.thisWeek) ? 1 : 0, // this week's is already in: it counts, and so does its week
      due = Math.floor((last4.length + early) / every),
      got = last4.filter(w => inWeek.has(w)).length + early;
    if (due > 0)
      parts.push({
        key: 'checkins',
        label: 'Check-ins, last ' + (last4.length + early) + ' week' + (last4.length + early === 1 ? '' : 's'),
        done: Math.min(got, due),
        of: due,
      });
  }
  if (on.food && st.logged7 != null) {
    // someone who joined three days ago is judged on three days
    const days = c.since && c.today ? Math.min(7, Math.max(1, daysBetween(since, c.today) + 1)) : 7;
    parts.push({
      key: 'food',
      label: 'Food logged, last ' + (days === 7 ? '7 days' : days + ' day' + (days === 1 ? '' : 's')),
      done: Math.min(st.logged7, days),
      of: days,
    });
  }
  if (on.training && st.plan7 > 0)
    parts.push({
      key: 'training',
      label: 'Sessions, last 7 days',
      done: Math.min(st.sess7 || 0, st.plan7),
      of: st.plan7,
    });
  if (on.weight && last4.length) {
    const weeks = (c.weeks || []).filter(w => last4.includes(w.week));
    if (weeks.length)
      parts.push({
        key: 'weight',
        label: 'Weeks with a weigh-in, last ' + last4.length,
        done: weeks.filter(w => w.data.weighs > 0).length,
        of: last4.length,
      });
  }
  // nobody is judged on their first two days
  if (!parts.length || (c.since && c.today && daysBetween(since, c.today) < 2))
    return { score: null, state: 'Not enough yet', parts };
  const score = Math.round(mean(parts.map(p => p.done / p.of)) * 100);
  return { score, state: score >= 80 ? 'On track' : score >= 50 ? 'Slipping' : 'Behind', parts };
}

/**
 * Has weight stalled? Looks at the last three finished weeks of a client's summaries. If they logged food on
 * most days, weighed in each week, and the weekly average moved by less than 0.2 kg from first to last, their
 * logged intake is about what holds their weight steady. Returns that estimate and, when the coach is aiming
 * for a rate of change, the daily calories that rate works out to (7,700 kcal to a kilogram). An estimate
 * for the coach to weigh up, never applied by itself.
 * @param {{ weeks: { week: string, data: any }[], thisWeek: string, rate?: number, direction?: 'lose' | 'gain' | '' }} c
 * @returns {null | { from: number, to: number, kcal: number, suggest: number | null, weeks: number }}
 */
export function stall(c) {
  const want = [3, 2, 1].map(i => plusDays(c.thisWeek, -7 * i)),
    got = want.map(w => (c.weeks || []).find(x => x.week === w));
  if (got.some(w => !w || !(w.data.weighs > 0) || !(w.data.days >= 5) || !(w.data.kcal > 0))) return null;
  const from = got[0].data.kg,
    to = got[2].data.kg;
  if (Math.abs(to - from) >= 0.2) return null;
  const kcal = Math.round(mean(got.map(w => w.data.kcal)) / 10) * 10,
    step = c.rate > 0 && c.direction ? Math.round((c.rate * 1100) / 10) * 10 : 0;
  return {
    from,
    to,
    kcal,
    suggest: step ? (c.direction === 'lose' ? kcal - step : kcal + step) : null,
    weeks: 3,
  };
}

/**
 * What a client burns in a day, worked out from what they logged and how their weight moved. Uses the finished
 * weeks, out of the last six, in which they logged food on most days and weighed in; it needs three of them,
 * at least a fortnight apart from first to last. Intake less the energy in the weight that was lost (7,700
 * kcal to a kilogram) is what held them level. An estimate, and only as good as the logging.
 * @param {{ weeks: { week: string, data: any }[], thisWeek: string }} c
 * @returns {null | { kcal: number, intake: number, from: number, to: number, weeks: number, days: number }}
 */
export function maintenance(c) {
  const ok = [6, 5, 4, 3, 2, 1]
    .map(i => (c.weeks || []).find(x => x.week === plusDays(c.thisWeek, -7 * i)))
    .filter(w => w && w.data.weighs > 0 && w.data.days >= 5 && w.data.kcal > 0 && w.data.kg > 0);
  if (ok.length < 3) return null;
  const first = ok[0],
    last = ok[ok.length - 1],
    days = Math.round((Date.parse(last.week) - Date.parse(first.week)) / 864e5);
  if (days < 14) return null;
  const intake = mean(ok.map(w => w.data.kcal)),
    kcal = Math.round((intake - ((last.data.kg - first.data.kg) * 7700) / days) / 10) * 10;
  if (!(kcal >= 1000 && kcal <= 6000)) return null;
  return { kcal, intake: Math.round(intake / 10) * 10, from: first.data.kg, to: last.data.kg, weeks: ok.length, days };
}

/**
 * Two things about intake worth a coach's attention, in words: a logged week under the lowest daily target
 * Ember sets, and weight falling faster than 1% of body weight a week over the last fortnight or more.
 * General guidance for the coach to weigh up, not a diagnosis.
 * @param {{ weeks: { week: string, data: any }[], thisWeek: string, floor: number }} c
 * @returns {string[]}
 */
export function intakeFlags(c) {
  const out = [],
    done = [3, 2, 1].map(i => (c.weeks || []).find(x => x.week === plusDays(c.thisWeek, -7 * i))).filter(Boolean),
    last = done[done.length - 1];
  if (
    last &&
    last.week === plusDays(c.thisWeek, -7) &&
    last.data.days >= 5 &&
    last.data.kcal > 0 &&
    last.data.kcal < c.floor
  )
    out.push(
      'Logged about ' +
        Math.round(last.data.kcal / 10) * 10 +
        ' kcal a day last week, under the ' +
        c.floor +
        ' kcal Ember treats as the lowest daily target',
    );
  const w = done.filter(x => x.data.weighs > 0 && x.data.kg > 0);
  if (w.length >= 2) {
    const a = w[0],
      b = w[w.length - 1],
      wks = Math.round((Date.parse(b.week) - Date.parse(a.week)) / 6048e5),
      rate = wks > 0 ? (a.data.kg - b.data.kg) / wks : 0;
    if (wks >= 1 && rate > a.data.kg * 0.01)
      out.push('Weight is falling about ' + Math.round(rate * 10) / 10 + ' kg a week, more than 1% of body weight');
  }
  return out;
}

/* What a coach can ask Ember AI to find among their clients. The AI is given the question and these names only;
   it answers with a filter, and the app applies the filter to what it already holds. */
export const FIND_FIELDS = /** @type {const} */ ([
  'logged7',
  'kcalPct',
  'protPct',
  'sess7',
  'adher',
  'kg30',
  'idle',
  'unread',
  'waiting',
  'late',
  'stalled',
  'streak',
]);
/**
 * A filter as Ember AI gave it, checked before it is used: a known field, a known comparison and a number.
 * Anything else is no filter at all.
 * @param {any} f
 * @returns {null | { field: string, op: 'lt' | 'gt' | 'eq', value: number, words: string }}
 */
export function findFilter(f) {
  if (!f || !FIND_FIELDS.includes(f.field) || !['lt', 'gt', 'eq'].includes(f.op)) return null;
  const value = Number(f.value);
  if (!Number.isFinite(value) || Math.abs(value) > 100000) return null;
  return { field: f.field, op: f.op, value, words: String(f.words || '').slice(0, 160) };
}
/**
 * The clients a filter picks out. A client with no figure for the field (not shared, or nothing to go on)
 * never matches: silence is not treated as a zero.
 * @param {{ field: string, op: string, value: number }} filter
 * @param {{ id: string, vals: Record<string, number | null | undefined> }[]} rows
 * @returns {string[]}
 */
export function findMatch(filter, rows) {
  return rows
    .filter(r => {
      const v = r.vals[filter.field];
      if (v == null || !Number.isFinite(v)) return false;
      return filter.op === 'lt' ? v < filter.value : filter.op === 'gt' ? v > filter.value : v === filter.value;
    })
    .map(r => r.id);
}

const REASONS = [
  'not_admin',
  'no_account',
  'bad_app',
  'not_found',
  'own_invite',
  'already_coached',
  'too_many_clients',
  'plan_limit',
  'coach_full',
  'plan_lapsed',
  'no_coach',
  'too_large',
  'not_allowed',
  'already_answered',
  'own_page',
  'closed',
  'too_many',
  'ended',
  'not_signed_in',
  'in_team',
  'has_team',
  // sales (sales.js)
  'no_name',
  'bad_email',
  'no_reason',
  'no_day',
  'no_stage',
  'bad_stages',
  'stage_in_use',
  'not_in_team',
  'no_type',
  'no_time',
  'taken',
  'no_screening',
  'bad_form',
  'bad_outcome',
  'too_soon',
  'no_invite',
  'empty',
];
/**
 * Why a message or a file did not go, for the queue that keeps it (outgoing.js): 'unavailable' when the server was not
 * reached or could not answer, 'auth' when the sign-in has to be renewed first, 'slow' for too many at once, else
 * the refusal. 'there' means it had already arrived: an earlier try got through and only its answer was lost.
 */
export function unsentWhy(error, status = 0) {
  const e = error || {},
    text = String(e.message || e.error || ''),
    st = Number(status || e.status || e.statusCode) || 0,
    code = String(e.statusCode || e.code || '');
  if (code === '23505' || code === '409' || /already exists|duplicate/i.test(text)) return 'there';
  if (st === 401 || /jwt expired/i.test(text)) return 'auth';
  if (/^slow$/.test(text)) return 'slow';
  if (!st || st === 408 || st === 429 || st >= 500 || /fetch|network|timeout|abort/i.test(text)) return 'unavailable';
  if (/maximum allowed size|too large|payload/i.test(text)) return 'large';
  if (/quota|storage limit|exceeded/i.test(text)) return 'full';
  return REASONS.find(r => text.includes(r)) || (/row-level|policy/i.test(text) ? 'closed_link' : 'failed');
}
/* a request that has had no answer for this long is given up and tried again: safe, because it goes once */
const SEND_WAIT = 20000;

const fail = error => {
  const text = String((error && error.message) || '');
  throw { code: REASONS.find(r => text.includes(r)) || 'failed', message: text };
};

/**
 * @param {any} client a signed-in Supabase client
 * @param {string} userId
 */
export function coachingApi(client, userId) {
  const rpc = async (name, args) => {
    const { data, error } = await client.rpc(name, args);
    if (error) fail(error);
    return data;
  };
  return {
    /** Every link this person is on: `clients` where they are the coach, `coach` where they are the client. */
    async links() {
      const cols =
        'id, coach_id, client_id, code, status, coach_name, client_name, share, created_at, accepted_at, auto_mute, quiet_from, quiet_to, tz, welcomed_at';
      const ask = more =>
        client
          .from('coach_links')
          .select(cols + more)
          .neq('status', 'ended')
          .order('created_at');
      // when sharing stopped: a column an older database does not have yet, so it is asked for and done without
      let { data, error } = await ask(', paused_at');
      if (error) ({ data, error } = await ask(''));
      if (error) fail(error);
      return {
        clients: data.filter(l => l.coach_id === userId),
        coach: data.find(l => l.client_id === userId) || null,
      };
    },
    /** The people a coach used to coach: the name they were known by, two dates and who ended it. Nothing of theirs. */
    async former() {
      const { data, error } = await client
        .from('coach_former')
        .select('id, link_id, name, started_at, ended_at, why')
        .eq('coach_id', userId)
        .order('ended_at', { ascending: false })
        .limit(200);
      if (error) fail(error);
      return data || [];
    },
    /** A coach deletes one of those records. */
    async formerDrop(id) {
      const { error } = await client.from('coach_former').delete().eq('id', id).eq('coach_id', userId);
      if (error) fail(error);
    },
    /** For a client: the coaching of theirs that ended last, and who ended it (null when there is none). */
    async lastEnded() {
      const { data, error } = await client
        .from('coach_links')
        .select('id, coach_id, coach_name, ended_at, ended_by')
        .eq('client_id', userId)
        .eq('status', 'ended')
        .order('ended_at', { ascending: false })
        .limit(1);
      if (error) return null;
      return (data && data[0]) || null;
    },
    /** Make an invitation. Returns { id, code }. */
    async invite(coachName, clientName, email) {
      const out = await rpc('coach_invite', {
        p_coach_name: coachName,
        p_client_name: clientName || '',
        p_email: email || null,
      });
      return Array.isArray(out) ? out[0] : out;
    },
    /** Coach: what one waiting invitation brings with it when accepted (check-in day, programme, package, start photos). */
    inviteStart: (linkId, start) => rpc('coach_invite_start', { p_link: linkId, p_start: start }),
    /* ----- Moving to Ember, the tracker: stages and counts only (coach_moves) ----- */
    /** The coach's own move, or null when they are not being moved. */
    moveMine: () => rpc('coach_move_mine', {}),
    moveStart: from => rpc('coach_move_start', { p_from: from }),
    /** What was just brought in: 'clients' | 'progs' | 'plans' | 'targets', and how many. */
    moveTell: (kind, n) => rpc('coach_move_tell', { p_kind: kind, p_n: n }),
    /** Forms and welcome set (kit), finished (done); null leaves either as it is. */
    moveMark: (kit, done) => rpc('coach_move_mark', { p_kit: kit, p_done: done }),
    /* Ember's own side: the database refuses anyone who is not an Ember admin */
    moves: () => rpc('ember_moves', {}),
    moveAdd: (email, from) => rpc('ember_move_add', { p_email: email, p_from: from }),
    moveSet: (coach, p) => rpc('ember_move_set', { p_coach: coach, p }),
    moveDrop: coach => rpc('ember_move_drop', { p_coach: coach }),
    /** Invitations waiting for this person's own email address: [{ code, coach_name }]. */
    invitesForMe: () => rpc('coach_invites_for_me', {}),
    /** Coach: what every new client gets the moment they accept (the starter kit), kept on the server. */
    starterSave: kit => rpc('coach_starter_save', { p_kit: kit }),
    /** Who an invitation is from: { coach_name, own }. */
    inviteInfo: code => rpc('coach_invite_info', { p_code: code }),
    /** Accept an invitation. Returns the link's id. */
    accept: (code, name, share) => rpc('coach_accept', { p_code: code, p_name: name || '', p_share: clean(share) }),
    /** Coach: become their own client in one step, to see what a client sees. Never counted toward their plan. */
    selfAdd: (coachName, name, share) =>
      rpc('coach_self_add', { p_coach_name: coachName, p_name: name || '', p_share: clean(share) }),
    setShare: (linkId, share) => rpc('coach_link_update', { p_link: linkId, p_action: 'share', p_share: clean(share) }),
    pause: linkId => rpc('coach_link_update', { p_link: linkId, p_action: 'pause' }),
    resume: linkId => rpc('coach_link_update', { p_link: linkId, p_action: 'resume' }),
    end: linkId => rpc('coach_link_update', { p_link: linkId, p_action: 'end' }),
    /** Client: send the shared copy to the coach. */
    publish: copy => rpc('coach_publish', { p_data: copy }),
    /** Coach: what each active client has sent, by link id. `had` is the last answer, so only what is new is read. */
    async statuses(had = null) {
      const read = async ids => {
        const q = client.from('coach_status').select('link_id, data, updated_at'),
          { data, error } = await (ids ? q.in('link_id', ids) : q);
        if (error) fail(error);
        return Object.fromEntries(data.map(r => [r.link_id, r]));
      };
      if (!had || !Object.keys(had).length) return read(null);
      // a copy holds weeks of a client's days, and most have not changed since the last look a few seconds ago:
      // ask when each was last sent, and read again only those that are newer
      const { data, error } = await client.from('coach_status').select('link_id, updated_at');
      if (error) fail(error);
      const now = data.filter(r => !had[r.link_id] || had[r.link_id].updated_at !== r.updated_at).map(r => r.link_id),
        fresh = !now.length ? {} : await read(now.length > 40 ? null : now);
      return Object.fromEntries(
        data.map(r => [r.link_id, fresh[r.link_id] || had[r.link_id]]).filter(([, row]) => row),
      );
    },
    /** What has been set on a link (the client reads their own; the coach reads what they set). */
    async assigned(linkId) {
      const { data, error } = await client.from('coach_assign').select('data').eq('link_id', linkId).maybeSingle();
      if (error) fail(error);
      return data ? data.data : null;
    },
    /** Coach: set one part of what a client has been given. */
    assign: (linkId, part, value) => rpc('coach_assign_put', { p_link: linkId, p_part: part, p_val: value }),
    /** Messages on a link after a given id, oldest first. */
    async messages(linkId, afterId = 0) {
      const { data, error } = await client
        .from('coach_messages')
        .select('id, sender, body, created_at')
        .eq('link_id', linkId)
        .gt('id', afterId)
        .order('id')
        .limit(200);
      if (error) fail(error);
      return data.map(m => ({ ...m, mine: m.sender === userId }));
    },
    /** Messages on every link this person is on, after a given id, oldest first. */
    async messagesAll(afterId = 0) {
      const ask = more =>
        client
          .from('coach_messages')
          .select('id, link_id, sender, body, ref, media, created_at' + more)
          .gt('id', afterId)
          .order('id')
          .limit(500);
      // which side wrote it, on a coach's link to themselves, and the id its writer's app gave it: columns an older
      // database does not have yet
      let { data, error } = await ask(', side, cid');
      if (error) ({ data, error } = await ask(', side'));
      if (error) ({ data, error } = await ask(''));
      if (error) fail(error);
      return data.map(m => ({ ...m, mine: m.sender === userId }));
    },
    /**
     * The first look at every conversation, oldest first: the newest messages, going back page by page until it
     * meets `known`, the newest id this device already holds (0 for none, which reads them all).
     */
    async messagesNew(known = 0) {
      const page = (more, before) => {
        let q = client
          .from('coach_messages')
          .select('id, link_id, sender, body, ref, media, created_at' + more)
          .order('id', { ascending: false })
          .limit(500);
        if (before) q = q.lt('id', before);
        return q;
      };
      let more = ', side, cid',
        rows = [],
        before = 0;
      for (;;) {
        let { data, error } = await page(more, before);
        if (error && more) ({ data, error } = await page((more = ', side'), before));
        if (error && more) ({ data, error } = await page((more = ''), before));
        if (error) fail(error);
        rows = rows.concat(data);
        if (data.length < 500 || data[data.length - 1].id <= known) break;
        before = data[data.length - 1].id;
      }
      return rows.reverse().map(m => ({ ...m, mine: m.sender === userId }));
    },
    /**
     * Send a message; `ref` says what it is about (a meal, a session, a weigh-in), as a small label. `side` is
     * given only on a coach's link to themselves, where it says which of the two wrote it ('client' from their
     * own diary; the coach's side needs none). `cid` is the id the writer's app made for it: the same one again is
     * the same message, so sending twice is safe. Throws { code } from unsentWhy().
     */
    async send(linkId, body, ref = null, media = null, side = '', cid = '') {
      const row = {
        link_id: linkId,
        body,
        ...(ref ? { ref: msgRef(ref) } : {}),
        ...(media ? { media: msgMedia(media) } : {}),
        ...(side === 'client' ? { side } : {}),
      };
      const put = async r => {
        try {
          return await withTimeout(
            client
              .from('coach_messages')
              .insert(r)
              .then(x => x),
            SEND_WAIT,
          );
        } catch (e) {
          return { error: e, status: 0 };
        }
      };
      let { error, status } = await put(cid ? { ...row, cid } : row);
      // a database from before a message could carry an id
      if (cid && error && /'cid'|column "?cid/i.test(String(error.message))) ({ error, status } = await put(row));
      const code = error && unsentWhy(error, status);
      if (code && code !== 'there') throw { code, message: String(error.message || '') };
    },
    /**
     * Put a video, a voice note or a photo for a conversation in the sender's own folder for that link: videos in
     * chat-video (a coach's only), the rest in chat-media. Returns its path.
     */
    async mediaUp(linkId, blob, ext, type, bucket = 'chat-media', path = this.mediaPath(linkId, ext)) {
      const { error } = await client.storage.from(bucket).upload(path, blob, { contentType: type, upsert: false });
      const code = error && unsentWhy(error);
      if (code && code !== 'there') throw { code, message: String(error.message || '') };
      return path;
    },
    /** Where a file for a conversation goes: chosen before it is sent, so a second try goes to the same place. */
    mediaPath: (linkId, ext) => userId + '/' + linkId + '/' + crypto.randomUUID() + '.' + ext,
    /** Links to a conversation's files, as { path: link }, lasting six hours; one the caller may not open is left out. */
    async mediaUrls(paths, bucket = 'chat-media') {
      if (!paths.length) return {};
      const { data, error } = await client.storage.from(bucket).createSignedUrls(paths, 6 * 3600);
      if (error) fail(error);
      return Object.fromEntries((data || []).filter(r => r.signedUrl).map(r => [r.path, r.signedUrl]));
    },
    async mediaDel(paths, bucket = 'chat-media') {
      if (!paths.length) return;
      const { error } = await client.storage.from(bucket).remove(paths);
      if (error) fail(error);
    },
    /** Every file the person sent in any conversation, removed: used before their account is deleted. */
    async mediaRemoveAll() {
      for (const bucket of ['chat-media', 'chat-video']) {
        const { data, error } = await client.storage.from(bucket).list(userId, { limit: 1000 });
        if (error) fail(error);
        for (const d of data || [])
          for (;;) {
            const r = await client.storage.from(bucket).list(userId + '/' + d.name, { limit: 100 });
            if (r.error) fail(r.error);
            if (!r.data || !r.data.length) break;
            const gone = await client.storage
              .from(bucket)
              .remove(r.data.map(f => userId + '/' + d.name + '/' + f.name));
            if (gone.error) fail(gone.error);
          }
      }
    },
    /** Coach: a message written now and delivered at `at` (an ISO time within three months). */
    async sendLater(linkId, body, at, ref = null) {
      const { error } = await client
        .from('coach_outbox')
        .insert({ link_id: linkId, body, send_at: at, ...(ref ? { ref: msgRef(ref) } : {}) });
      if (error) fail(error);
    },
    /** Coach: their messages still waiting for their time, soonest first. */
    async outbox() {
      const { data, error } = await client
        .from('coach_outbox')
        .select('id, link_id, body, send_at')
        .order('send_at')
        .limit(200);
      if (error) fail(error);
      return data;
    },
    async outboxCancel(id) {
      const { error } = await client.from('coach_outbox').delete().eq('id', id);
      if (error) fail(error);
    },
    /** Coach: their broadcasts, newest first (supabase/migrations/20270118100000_broadcasts.sql). */
    async casts() {
      const { data, error } = await client
        .from('coach_casts')
        .select(
          'id, body, aud, everyone, links, names, item_id, item_n, mode, send_at, wd, tm, email, state, skip_on, legacy, created_at',
        )
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) fail(error);
      return data || [];
    },
    /** Coach: who each of these broadcasts went to, and whether an email copy was queued or why not. */
    async castSends(ids) {
      if (!ids.length) return [];
      const { data, error } = await client
        .from('coach_cast_sends')
        .select('cast_id, occ, link_id, email, at')
        .in('cast_id', ids)
        .limit(5000);
      if (error) fail(error);
      return data || [];
    },
    /** Coach: a new broadcast (mode now, later or week), or a change to a weekly one (with id). */
    castSave: p => rpc('coach_cast_save', { p }),
    castState: (id, state) => rpc('coach_cast_state', { p_id: id, p_state: state }),
    castSkip: (id, on) => rpc('coach_cast_skip', { p_id: id, p_on: on || null }),
    castAuds: list => rpc('coach_cast_auds', { p: list }),
    castDelete: id => rpc('coach_cast_delete', { p_id: id }),
    castImport: list => rpc('coach_cast_import', { p: list }),
    /** Coach: for each client, whether they take email from them (never the address). */
    newsClients: () => rpc('coach_news_clients', {}),
    /** Deliver whatever is due on the caller's links. Either person's app calls it; returns how many arrived. */
    flush: () => rpc('coach_outbox_flush', {}),
    /** Mark the conversation on a link as read by the caller, now. */
    read: linkId => rpc('coach_read', { p_link: linkId }),
    /** Leave a reaction on a message ('heart', 'up', 'flame', 'tick', 'q'); an empty kind takes it back. */
    react: (messageId, kind) => rpc('coach_react', { p_message: messageId, p_kind: kind || '' }),
    /** What an open conversation needs: { typing, read (ms), rx: [[messageId, mine, kind]] }. Says the caller is typing. */
    peek: (linkId, typing) => rpc('coach_peek', { p_link: linkId, p_typing: !!typing }),
    /** When each person last read each conversation the caller is in: { [linkId]: { mine, theirs } } as times in ms. */
    async reads() {
      const { data, error } = await client.from('coach_reads').select('link_id, user_id, read_at');
      if (error) fail(error);
      const out = {};
      for (const r of data) {
        const o = (out[r.link_id] = out[r.link_id] || { mine: 0, theirs: 0 });
        o[r.user_id === userId ? 'mine' : 'theirs'] = Date.parse(r.read_at);
      }
      return out;
    },
    /* ----- automations: a coach's own rules, run on the server (supabase/functions/automations) ----- */
    /** Coach: their rules, in order. */
    async rules() {
      const { data, error } = await client
        .from('coach_rules')
        .select('id, kind, n, act, body, arg, enabled, ask, pos')
        .order('pos')
        .order('created_at');
      if (error) fail(error);
      return data;
    },
    /** Coach: add rules. Returns them with their ids. */
    async rulesAdd(rows) {
      const { data, error } = await client
        .from('coach_rules')
        .insert(rows)
        .select('id, kind, n, act, body, arg, enabled, ask, pos');
      if (error) fail(error);
      return data;
    },
    async ruleSet(id, patch) {
      const { error } = await client
        .from('coach_rules')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', id);
      if (error) fail(error);
    },
    async ruleDel(id) {
      const { error } = await client.from('coach_rules').delete().eq('id', id);
      if (error) fail(error);
    },
    /** Coach: their switches for every rule: { paused, off_links, moved }, or the defaults. */
    async auto() {
      const { data, error } = await client
        .from('coach_auto')
        .select('paused, off_links, moved')
        .eq('coach_id', userId)
        .maybeSingle();
      if (error) fail(error);
      return data || { paused: false, off_links: [], moved: false };
    },
    async autoSet(patch) {
      const { error } = await client
        .from('coach_auto')
        .upsert({ coach_id: userId, ...patch, updated_at: new Date().toISOString() });
      if (error) fail(error);
    },
    /** Coach: what their rules did and have waiting, newest first. */
    async runs(limit = 120) {
      const { data, error } = await client
        .from('coach_rule_runs')
        .select('id, rule_id, link_id, occ, kind, act, state, body, auto, created_at, done_at')
        .order('id', { ascending: false })
        .limit(limit);
      if (error) fail(error);
      return data;
    },
    /** Coach: send what a rule prepared, as it is or in changed words. Returns the state it ends in. */
    runSend: (id, body = null) => rpc('coach_rule_send', { p_run: id, p_body: body }),
    /** Coach: 'skipped', or 'edited' when they take it to the conversation to change. */
    runMark: (id, state) => rpc('coach_rule_mark', { p_run: id, p_state: state }),
    /** Coach: Ember AI's draft for a run, written with their own allowance; it then waits for them. */
    runDrafted: (id, body) => rpc('coach_rule_drafted', { p_run: id, p_body: body }),
    /** Coach: ask the server to run their rules now (it does so at most once a minute). */
    async rulesRunNow() {
      const { data, error } = await client.functions.invoke('automations', { body: {} });
      if (error) fail(error);
      return data;
    },
    /** Client: mute what their coach's rules send by themselves, and the hours nothing automatic arrives. */
    autoPrefs: ({ mute, from, to, tz }) =>
      rpc('coach_auto_prefs', { p_mute: !!mute, p_quiet_from: from, p_quiet_to: to, p_tz: tz }),
    /* ----- the library: guides, links and checklists kept once, and who each was sent to ----- */
    /** Coach: every item they keep, in order. */
    async items() {
      const { data, error } = await client
        .from('coach_items')
        .select('id, kind, title, body, folder, pos, to_all, pinned, created_at, updated_at')
        .order('pos')
        .order('created_at')
        .limit(1000);
      if (error) fail(error);
      return data;
    },
    /** Coach: add items. Returns them with their ids. */
    async itemsAdd(rows) {
      const { data, error } = await client
        .from('coach_items')
        .insert(rows)
        .select('id, kind, title, body, folder, pos, to_all, pinned, created_at, updated_at');
      if (error) fail(error);
      return data;
    },
    async itemSet(id, patch) {
      const { error } = await client
        .from('coach_items')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', id);
      if (error) fail(error);
    },
    async itemsDel(ids) {
      const { error } = await client.from('coach_items').delete().in('id', ids);
      if (error) fail(error);
    },
    /** Coach: who each of their items went to, and what came back: [{ item_id, link_id, direct, opened_at, done_at }]. */
    async itemSends() {
      const { data, error } = await client
        .from('coach_item_sends')
        .select('item_id, link_id, direct, sent_at, opened_at, done_at, start_on, paused_on, mods')
        .limit(5000);
      if (error) fail(error);
      return data;
    },
    itemSend: (itemId, linkIds) => rpc('coach_item_send', { p_item: itemId, p_links: linkIds }),
    /** Coach: start a package for some of their clients from a day (YYYY-MM-DD). Returns how many. */
    pkgStart: (itemId, linkIds, start) =>
      rpc('coach_package_start', { p_item: itemId, p_links: linkIds, p_start: start }),
    /** Coach: move a client's start on a package, pause it (a day) and resume it (null), or change their own
     * copy of it (mods: { skip, at }, or null for none). */
    async pkgDates(itemId, linkId, patch) {
      const { error } = await client
        .from('coach_item_sends')
        .update({
          ...('start_on' in patch ? { start_on: patch.start_on } : {}),
          ...('paused_on' in patch ? { paused_on: patch.paused_on } : {}),
          ...('mods' in patch ? { mods: patch.mods } : {}),
        })
        .eq('item_id', itemId)
        .eq('link_id', linkId);
      if (error) fail(error);
    },
    async itemUnsend(itemId, linkIds) {
      const { error } = await client.from('coach_item_sends').delete().eq('item_id', itemId).in('link_id', linkIds);
      if (error) fail(error);
    },
    /** Client: what their coach has sent them or everyone: [{ id, kind, title, body, folder, pinned, opened, done,
     * start, paused, mods }]; start and paused are a package's days for them, mods their own copy's changes. */
    libraryFor: linkId => rpc('coach_library_for', { p_link: linkId }),
    /** Client: an item was opened; `done` true or false also says whether it is finished. */
    itemMark: (itemId, linkId, done = null) => rpc('coach_item_mark', { p_item: itemId, p_link: linkId, p_done: done }),
    /* ----- files a coach uploads for their clients: a private bucket, one folder for each coach ----- */
    /** Coach: store a file in their own folder. Returns its path, which the library item then names. */
    async fileUp(blob, ext, type, bucket = 'coach-files') {
      const path = userId + '/' + crypto.randomUUID() + '.' + ext;
      const { error } = await client.storage.from(bucket).upload(path, blob, { contentType: type, upsert: false });
      if (error) fail(error);
      return path;
    },
    async filesDel(paths, bucket = 'coach-files') {
      if (!paths.length) return;
      const { error } = await client.storage.from(bucket).remove(paths);
      if (error) fail(error);
    },
    /**
     * Signed links for files, as { path: link }, lasting six hours. A coach gets links to their own files; a
     * client only to files in something sent to them. A file the caller may not open is simply left out.
     */
    async fileUrls(paths, bucket = 'coach-files') {
      if (!paths.length) return {};
      const { data, error } = await client.storage.from(bucket).createSignedUrls(paths, 6 * 3600);
      if (error) fail(error);
      return Object.fromEntries((data || []).filter(r => r.signedUrl).map(r => [r.path, r.signedUrl]));
    },
    /** Coach: remove every file they keep. Used when they delete their account. */
    async filesRemoveAll() {
      for (const bucket of ['coach-files', 'coach-videos'])
        for (;;) {
          const { data, error } = await client.storage.from(bucket).list(userId, { limit: 100 });
          if (error) fail(error);
          if (!data || !data.length) break;
          const gone = await client.storage.from(bucket).remove(data.map(f => userId + '/' + f.name));
          if (gone.error) fail(gone.error);
        }
    },
    /* ----- times for a call ----- */
    /** Coach: the times they have put up, from yesterday on, with the link that took each. */
    async slots() {
      const { data, error } = await client
        .from('coach_slots')
        .select('id, starts_at, mins, label, link_id')
        .gte('starts_at', new Date(Date.now() - 864e5).toISOString())
        .order('starts_at')
        .limit(400);
      if (error) fail(error);
      return data;
    },
    /** Coach: put up times. A time already up is left as it is. */
    async slotAdd(rows) {
      const { error } = await client
        .from('coach_slots')
        .upsert(rows, { onConflict: 'coach_id,starts_at', ignoreDuplicates: true });
      if (error) fail(error);
    },
    async slotDel(id) {
      const { error } = await client.from('coach_slots').delete().eq('id', id);
      if (error) fail(error);
    },
    /** Client: their coach's open times and the ones they hold: [{ id, starts_at, mins, label, mine }]. */
    slotsFor: linkId => rpc('coach_slots_for', { p_link: linkId }),
    /** Client: take an open time. False when someone else got there first. */
    slotBook: (slot, linkId) => rpc('coach_slot_book', { p_slot: slot, p_link: linkId }),
    /** Either: give a booked time back. */
    slotFree: slot => rpc('coach_slot_free', { p_slot: slot }),
    /* ----- check-ins ----- */
    /** Client: send this week's check-in. Returns its id. */
    checkinSend: (week, answers, figures, kind = 'checkin', title = '') =>
      rpc('coach_checkin_send', { p_week: week, p_answers: answers, p_figures: figures, p_kind: kind, p_title: title }),
    /** Coach: reply to a check-in. */
    checkinReply: (id, feedback) => rpc('coach_checkin_reply', { p_id: id, p_feedback: feedback }),
    /** The check-ins on a link, newest first. */
    async checkins(linkId, limit = 12) {
      const { data, error } = await client
        .from('coach_checkins')
        .select('id, week, kind, title, answers, figures, feedback, created_at, feedback_at')
        .eq('link_id', linkId)
        .neq('kind', 'daily') // a daily check-in comes one a day: read apart (dailies), so it never crowds these out
        .order('week', { ascending: false })
        .limit(limit);
      if (error) fail(error);
      return data;
    },
    /** Coach: each client's last check-in rounds, opened on schedule by the server, newest first. */
    async rounds(limit = 300) {
      const { data, error } = await client
        .from('coach_ck_rounds')
        .select('link_id, week, due_at, sent_at, opened_at, answered_at, reminded_at')
        .order('week', { ascending: false })
        .limit(limit);
      if (error) fail(error);
      return data;
    },
    /** Client: they opened the check-in that is waiting (the coach sees Opened). */
    async ckOpened() {
      const { error } = await client.rpc('coach_ck_opened');
      if (error) fail(error);
    },
    /** Client: their time zone, so a check-in comes at the coach's time where they are. */
    async tz(zone) {
      const { error } = await client.rpc('coach_tz', { p_tz: zone });
      if (error) fail(error);
    },
    /** Coach: every form answer from every client, newest first (for the inbox). */
    async inbox(limit = 200) {
      const { data, error } = await client
        .from('coach_checkins')
        .select('id, link_id, week, kind, title, answers, figures, feedback, created_at, feedback_at')
        .neq('kind', 'daily')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) fail(error);
      return data;
    },
    /** Coach: every client's daily check-ins since a day ('YYYY-MM-DD'), newest first. The day is the period. */
    async dailies(since, limit = 1500) {
      const { data, error } = await client
        .from('coach_checkins')
        .select('id, link_id, week, kind, title, answers, created_at')
        .eq('kind', 'daily')
        .gte('week', since)
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) fail(error);
      return data;
    },
    /* ----- progress photos, shared one at a time ----- */
    /** Client: share or unshare one of their own photos. `p.path` is the file in their private folder. */
    photoShare: (p, on) =>
      rpc('coach_photo_share', {
        p_path: p.path,
        p_on: !!on,
        p_d: p.d || null,
        p_pose: p.pose || '',
        p_kg: p.kg || null,
        p_w: p.w || null,
        p_h: p.h || null,
      }),
    /** The photos shared on a link, newest first. */
    async photos(linkId) {
      const { data, error } = await client
        .from('coach_photos')
        .select('path, d, pose, kg, w, h')
        .eq('link_id', linkId)
        .order('d', { ascending: false })
        .limit(60);
      if (error) fail(error);
      return data;
    },
    /* ----- weekly summaries ----- */
    /** Client: write a week's summary (already cut to what is shared). */
    weekPut: (week, data) => rpc('coach_week_put', { p_week: week, p_data: data }),
    /** The weekly summaries on a link, oldest first. */
    async weeks(linkId, limit = 60) {
      const { data, error } = await client
        .from('coach_weeks')
        .select('week, data')
        .eq('link_id', linkId)
        .order('week', { ascending: false })
        .limit(limit);
      if (error) fail(error);
      return data.reverse();
    },
    /** Coach: every client's weekly summaries from a given week on, oldest first. */
    async weeksAll(fromWeek) {
      const { data, error } = await client
        .from('coach_weeks')
        .select('link_id, week, data')
        .gte('week', fromWeek)
        .order('week')
        .limit(5000);
      if (error) fail(error);
      return data;
    },
    /* ----- a coach's page and applications ----- */
    /** The coach's own page, or null. */
    async myPage() {
      const { data, error } = await client.from('coach_pages').select('*').eq('coach_id', userId).maybeSingle();
      if (error) fail(error);
      return data;
    },
    /** Create or change the coach's own page. Rejects with code 'taken' when the address is in use. */
    async savePage(page) {
      const row = {
        coach_id: userId,
        slug: String(page.slug || '').toLowerCase(),
        name: page.name,
        about: page.about || '',
        offers: page.offers || '',
        how: page.how || '',
        book: page.book || '',
        open: page.open !== false,
        brand: page.brand || null,
        photo: photoOk(page.photo) ? page.photo : null,
        updated_at: new Date().toISOString(),
      };
      // the page on the web (webpage.js): sent only when the coach's app knows them, so an older page keeps its own
      for (const k of ['headline', 'sub', 'who', 'thanks', 'seo_title', 'seo_desc', 'refer_line'])
        if (page[k] !== undefined) row[k] = String(page[k] || '');
      if (page.state === 'draft' || page.state === 'published') row.state = page.state;
      if (Array.isArray(page.ord)) row.ord = page.ord;
      if (page.listed !== undefined) row.listed = page.listed !== false;
      if (page.cover !== undefined) row.cover = page.cover || null;
      if (Array.isArray(page.plans)) row.plans = page.plans;
      if (Array.isArray(page.faqs)) row.faqs = page.faqs;
      if (['clean', 'bold', 'photo'].includes(page.look)) row.look = page.look;
      if (page.peek !== undefined) row.peek = page.peek !== false;
      if (Array.isArray(page.hid)) row.hid = page.hid;
      const { error } = await client.from('coach_pages').upsert(row, { onConflict: 'coach_id' });
      if (error)
        throw {
          code: error.code === '23505' ? 'taken' : error.code === '23514' ? 'bad_page' : 'failed',
          message: error.message,
        };
    },
    /* ----- the page on the web, at embertrain.com/<address> (webpage.js, 08vu-webpage.js) ----- */
    /** A key that shows the coach's own page, whatever its state, for an hour. */
    pagePreviewKey: () => rpc('coach_page_preview_key'),
    /** Whether Ember has opened public pages yet (the owner's switch). */
    pagesPublic: () => rpc('coach_pages_public'),
    /** The owner's switch for public pages; refused for anyone but an admin. */
    pagesPublicSet: on => rpc('coach_pages_public_set', { p_on: !!on }),
    isAdmin: () => rpc('ember_is_admin'),
    /** The coach's tracked links, newest first. */
    async pageLinks() {
      const { data, error } = await client
        .from('coach_page_links')
        .select('id, code, label, ch, gone, created_at')
        .order('created_at', { ascending: false });
      if (error) fail(error);
      return data;
    },
    async pageLinkAdd(l) {
      const { data, error } = await client
        .from('coach_page_links')
        .insert({ coach_id: userId, code: l.code, label: l.label, ch: l.ch })
        .select('id, code, label, ch, gone, created_at')
        .single();
      if (error) throw { code: error.code === '23505' ? 'taken' : 'failed', message: error.message };
      return data;
    },
    async pageLinkSet(id, patch) {
      const row = {};
      if (patch.label !== undefined) row.label = patch.label;
      if (patch.ch !== undefined) row.ch = patch.ch;
      if (patch.gone !== undefined) row.gone = !!patch.gone;
      const { error } = await client.from('coach_page_links').update(row).eq('id', id);
      if (error) fail(error);
    },
    /** Visits and enquiries by link since a day: [{ code, visits, leads }]. */
    pageFigs: from => rpc('coach_page_figs', { p_from: from }),
    // a client's own link to their coach's page (refer.js)
    refMine: () => rpc('coach_ref_mine'),
    refOn: () => rpc('coach_ref_on'),
    refOff: () => rpc('coach_ref_off'),
    /** The cover picture: one file in the coach's own folder of the public page-covers bucket; returns its path. */
    async pageCover(blob) {
      const path = `${userId}/${Math.random()
        .toString(36)
        .slice(2, 12)
        .replace(/[^a-z0-9]/g, 'x')
        .padEnd(10, 'x')}.jpg`;
      const { error } = await client.storage
        .from('page-covers')
        .upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (error) fail(error);
      return path;
    },
    async pageCoverDrop(path) {
      if (path)
        await client.storage
          .from('page-covers')
          .remove([path])
          .catch(() => {});
    },
    /* ----- the page, deepened (build thread 38): results, lead magnets, forms of their own, a team's page ----- */
    /** The coach's magnets and forms with their sends and downloads: { magnets: [...], forms: [...] }. */
    pageItems: () => rpc('coach_page_items_mine'),
    async magnetSave(m) {
      const row = {
        coach_id: userId,
        code: m.code,
        title: m.title,
        line: m.line || '',
        path: m.path || null,
        file_name: m.file_name || '',
        live: !!m.live,
        thanks: m.thanks || '',
      };
      const q = m.id
        ? client.from('coach_page_magnets').update(row).eq('id', m.id)
        : client.from('coach_page_magnets').insert(row);
      const { data, error } = await q.select('id').single();
      if (error)
        throw {
          code: /code_taken|23505/.test(error.message + error.code)
            ? 'taken'
            : /too_many/.test(error.message)
              ? 'too_many'
              : /no_file/.test(error.message)
                ? 'no_file'
                : 'failed',
          message: error.message,
        };
      return data.id;
    },
    async magnetDrop(id) {
      const { error } = await client.from('coach_page_magnets').delete().eq('id', id);
      if (error) fail(error);
    },
    async formSave(f) {
      const row = {
        coach_id: userId,
        code: f.code,
        title: f.title,
        line: f.line || '',
        qs: f.qs || [],
        thanks: f.thanks || '',
        closes: f.closes || null,
        cap: f.cap || null,
        live: !!f.live,
        quiz: f.quiz || null,
      };
      const q = f.id
        ? client.from('coach_page_forms').update(row).eq('id', f.id)
        : client.from('coach_page_forms').insert(row);
      const { data, error } = await q.select('id').single();
      if (error)
        throw {
          code: /code_taken|23505/.test(error.message + error.code)
            ? 'taken'
            : /too_many/.test(error.message)
              ? 'too_many'
              : 'failed',
          message: error.message,
        };
      return data.id;
    },
    async formDrop(id) {
      const { error } = await client.from('coach_page_forms').delete().eq('id', id);
      if (error) fail(error);
    },
    /** The coach's results, each with where it stands (a client's no is shown as still waiting). */
    resultsMine: () => rpc('coach_results_mine'),
    resultPut: (id, linkId, r) =>
      rpc('coach_result_put', {
        p_id: id || null,
        p_link: linkId,
        p_words: r.words,
        p_who: r.who || '',
        p_fig: r.fig || '',
      }),
    resultDrop: id => rpc('coach_result_drop', { p_id: id }),
    /** A client: what their coach would like to put on their page about them, exactly as it would read. */
    resultsAboutMe: () => rpc('coach_results_about_me'),
    /** A client says 'yes', 'no', or takes a yes 'back'. */
    resultAnswer: (id, say) => rpc('coach_result_answer', { p_id: id, p_say: say }),
    /** A coach in a team: whether they are on the owner's page, or null outside a team. */
    teamListing: () => rpc('coach_team_listing'),
    teamListMe: (on, line) => rpc('coach_team_list_me', { p_on: !!on, p_line: line || '' }),
    /** A coach's page by its address: { slug, name, about, offers, open, own, applied } or null. */
    page: slug => rpc('coach_page', { p_slug: slug }),
    /** `src` is where they heard of the coach (HEARD in business.js) or the link's mark; '' when not said. */
    apply: (slug, name, note, src) =>
      src
        ? rpc('coach_apply', { p_slug: slug, p_name: name, p_note: note || '', p_src: src })
        : rpc('coach_apply', { p_slug: slug, p_name: name, p_note: note || '' }),
    /** Applications: those sent to this coach (`inbox`) and those this person has made (`mine`). */
    async applications() {
      const { data, error } = await client
        .from('coach_applications')
        .select('id, coach_id, user_id, name, note, status, code, src, created_at')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) fail(error);
      return { inbox: data.filter(a => a.coach_id === userId), mine: data.filter(a => a.user_id === userId) };
    },
    answerApplication: (id, accept) => rpc('coach_application_answer', { p_id: id, p_accept: !!accept }),
    /* ----- a coaching team: an owner, the coaches they invited, and the clients who agreed (team.js) ----- */
    /** The team the caller owns or is in, or null. */
    teamMine: () => rpc('coach_team_mine', {}),
    teamMake: (name, ownerName) => rpc('coach_team_make', { p_name: name, p_owner_name: ownerName }),
    teamSet: (name, ownerName) => rpc('coach_team_set', { p_name: name, p_owner_name: ownerName }),
    /** Owner: invite someone with their roles (coach, setter, closer). Returns { id, code, roles }. */
    teamInvite: (name, roles) => rpc('coach_team_invite', { p_name: name || '', p_roles: roles || ['coach'] }),
    /** Owner: change what someone in the team does. Refused (has_clients) when taking coach from someone with clients. */
    teamRole: (memberId, roles) => rpc('coach_team_role', { p_member: memberId, p_roles: roles }),
    /** The figures by coach over 7, 28 or 90 days: every coach for the owner, a coach's own row for a coach. */
    teamFigures: days => rpc('coach_team_figures', { p_days: days || 28 }),
    serviceFigures: days => rpc('coach_service_figures', { p_days: days || 28 }),
    /** Owner: add a client for a coach in the team; the invitation is that coach's. Returns [{ id, code }]. */
    teamInviteFor: (coachId, name, email) =>
      rpc('coach_team_invite_for', { p_coach: coachId, p_client_name: name, p_email: email || null }),
    /** Moving a client to another coach in the team (or the owner): asked, taken on, agreed by the client, done. */
    teamMoveAsk: (linkId, to, day, reason, note) =>
      rpc('coach_team_move_ask', { p_link: linkId, p_to: to, p_day: day, p_reason: reason, p_note: note || '' }),
    teamMoveTake: (id, yes) => rpc('coach_team_move_take', { p_id: id, p_yes: !!yes }),
    teamMoveCancel: id => rpc('coach_team_move_cancel', { p_id: id }),
    teamMovesMine: () => rpc('coach_team_moves_mine', {}),
    /** Client: a move waiting on them, or agreed and waiting for its day, or null. */
    teamMoveForMe: () => rpc('coach_team_move_for_me', {}),
    teamMoveAnswer: (id, yes, ck) => rpc('coach_team_move_answer', { p_id: id, p_yes: !!yes, p_ck: !!ck }),
    /** Who an invitation is from, and the team their coach is in, if any: { coach_name, photo, team, team_owner }. */
    invitePeek: code => rpc('coach_invite_peek', { p_code: code }),
    /** Owner: take a coach out of the team, or take an invitation back. */
    teamRemove: memberId => rpc('coach_team_remove', { p_member: memberId }),
    teamDrop: () => rpc('coach_team_drop', {}),
    /** Who an invitation to a team is from: { team, owner, own }. */
    teamPeek: code => rpc('coach_team_peek', { p_code: code }),
    teamJoin: (code, name) => rpc('coach_team_join', { p_code: code, p_name: name || '' }),
    teamLeave: () => rpc('coach_team_leave', {}),
    /** Client: the team their coach works in and whether they agreed to its owner seeing what they share, or null. */
    teamForMe: () => rpc('coach_team_for_me', {}),
    /** Client: switch that on or off. */
    teamAgree: on => rpc('coach_team_agree', { p_on: !!on }),
    /** Owner: every client who agreed, across the team's coaches, with the short summary their app sends. */
    teamClients: () => rpc('coach_team_clients', {}),
    /** Owner: one of those clients in full: the shared copy, twelve weeks and their last check-ins. */
    teamClient: linkId => rpc('coach_team_client', { p_link: linkId }),
    /** Owner: the conversation a client and their coach have, after a given id. */
    teamMessages: (linkId, afterId = 0) => rpc('coach_team_messages', { p_link: linkId, p_after: afterId }),
    /** Owner: write into that conversation, as the owner. */
    teamSend: (linkId, body) => rpc('coach_team_send', { p_link: linkId, p_body: body }),
    /** Owner: how many clients a coach has room for (a warning, never a block); null takes it away. */
    teamCap: (memberId, cap) => rpc('coach_team_cap', { p_member: memberId, p_cap: cap == null ? null : +cap }),
    /** Away: the owner for a coach, or a coach for themselves (memberId null). from null clears it. */
    teamAway: (memberId, from, to, note, tell) =>
      rpc('coach_team_away', {
        p_member: memberId || null,
        p_from: from || null,
        p_to: to || null,
        p_note: note || '',
        p_tell: !!tell,
      }),
    /** Owner: ask a coach to hand their clients over; a coach: say it is done. */
    teamHandAsk: memberId => rpc('coach_team_hand_ask', { p_member: memberId }),
    teamHandDone: () => rpc('coach_team_hand_done', {}),
    /** Owner: this week's spot checks (answered check-ins from clients who agreed). */
    teamSpotPick: () => rpc('coach_team_spot_pick', {}),
    teamSpotPut: (checkinId, verdict, note) =>
      rpc('coach_team_spot_put', { p_checkin: checkinId, p_verdict: verdict, p_note: note || '' }),
    /** The owner's spot checks of the last 90 days, or a coach's own notes (marked seen). */
    teamSpots: () => rpc('coach_team_spots', {}),
    /** Owner: what happened in the team, newest first; never names a client. */
    teamActivity: days => rpc('coach_team_activity', { p_days: days || 28 }),
    /* ----- sales: a workspace's leads and pipeline (sales.js; nobody reads the tables, every call is checked) ----- */
    /** The workspaces the caller works in: their own first, each with role, settings, stages and people. */
    salesHome: () => rpc('sales_home', {}),
    /** Owner: the workspace's settings, stages included. */
    salesSettingsSave: body => rpc('sales_settings_save', { p: body }),
    /** Owner: booking in one step. One kind of call ('quick'), hours where none are, the booking page on;
     *  nothing else in the settings is touched. Returns { ok, type_id, booking, hours, type }. */
    salesCallTypeQuick: (len, week = null, name = null, desc = null, tz = null, replace = false) =>
      rpc('sales_call_type_quick', {
        p_len: len,
        p_week: week,
        p_name: name,
        p_desc: desc,
        p_tz: tz,
        p_replace: replace,
      }),
    /** Every lead of a workspace the caller may see. */
    salesLeads: ws => rpc('sales_leads', { p_ws: ws }),
    /** One lead in full: { lead, tasks, events, more }; `before` pages back through its history. */
    salesLead: (id, before = null) => rpc('sales_lead', { p_id: id, p_before: before }),
    /** Add (id null) or change a lead. Returns { id }, with dup when the person was already there, or same. */
    salesLeadSave: (ws, id, lead) => rpc('sales_lead_save', { p_ws: ws, p_id: id, p: lead }),
    salesAssign: (id, setter, closer) => rpc('sales_lead_assign', { p_id: id, p_setter: setter, p_closer: closer }),
    /** Move to a stage; Lost takes { why, note }, Not now { back }, Won { value, offer }. */
    salesMove: (id, to, more = {}) => rpc('sales_lead_move', { p_id: id, p_to: to, p: more }),
    /** A note, or a conversation had in another app: kind 'note' | 'talk', { t, ch, dir, at, paste }. */
    salesLog: (id, kind, body) => rpc('sales_lead_log', { p_id: id, p_kind: kind, p: body }),
    salesEventEdit: (eventId, text) => rpc('sales_event_edit', { p_event: eventId, p_t: text }),
    salesPin: (id, eventId) => rpc('sales_lead_pin', { p_id: id, p_event: eventId }),
    salesTaskSave: (leadId, id, task) => rpc('sales_task_save', { p_lead: leadId, p_id: id, p: task }),
    salesTaskDone: (id, done) => rpc('sales_task_done', { p_id: id, p_done: !!done }),
    /** Owner: delete a person and everything about them. */
    salesDelete: id => rpc('sales_lead_delete', { p_id: id }),
    /** Carry the coach's own list of enquiries over, once (each row keeps its old id). */
    salesCarry: list => rpc('sales_carry', { p: list }),
    salesInvited: (id, code) => rpc('sales_lead_invited', { p_id: id, p_code: code }),
    /* calls and forms for a lead (20270123100000_sales_calls.sql) */
    salesCalls: (ws, from, to) => rpc('sales_calls', { p_ws: ws, p_from: from, p_to: to }),
    salesTimes: (ws, type, from, to, not = null) =>
      rpc('sales_times', { p_ws: ws, p_type: type, p_from: from, p_to: to, p_not: not }),
    salesCallBook: (leadId, call) => rpc('sales_call_book', { p_lead: leadId, p: call }),
    salesCallMove: (id, at) => rpc('sales_call_move', { p_id: id, p_at: at }),
    salesCallCancel: (id, why = '') => rpc('sales_call_cancel', { p_id: id, p_why: why }),
    /** the key of the lead's own link to a call; a new one stops the old */
    salesCallKey: id => rpc('sales_call_key', { p_id: id }),
    /** how a call went: 'showed', 'no_show', or null to take it back */
    salesCallOutcome: (id, outcome) => rpc('sales_call_outcome', { p_id: id, p_outcome: outcome }),
    /** whether the lead's pages are on (Ember's switch and the workspace's own), and the owner's page address */
    salesPubState: ws => rpc('sales_pub_state', { p_ws: ws }),
    /** An Ember admin: the switches and keys the lead's side waits on, and two counts. Names nobody. */
    salesAdminState: () => rpc('sales_admin_state', {}),
    salesFormSend: (leadId, form) => rpc('sales_form_send', { p_lead: leadId, p_form: form }),
    salesForms: (ws, leadId = null) => rpc('sales_forms', { p_ws: ws, p_lead: leadId }),
    salesFormDrop: id => rpc('sales_form_drop', { p_id: id }),
    /* the close, the cash and the hand-over (20270124100000_sales_close.sql) */
    /** one call with its notes, the objections heard and the sale it led to */
    salesCallGet: id => rpc('sales_call_get', { p_id: id }),
    salesCallNote: (id, body) => rpc('sales_call_note', { p_id: id, p: body }),
    /** how a call that happened ended: { result, value, offer, why, note, due }; answers { sale } */
    salesCallClose: (id, body) => rpc('sales_call_close', { p_id: id, p: body }),
    /** the sale a lead stands won by, or null; amounts only for someone who may see money */
    salesSale: leadId => rpc('sales_sale', { p_lead: leadId }),
    salesSaleSave: (leadId, body) => rpc('sales_sale_save', { p_lead: leadId, p: body }),
    /** a payment typed in against a sale: { id, on, amount, how, note, ref }; answers the sale */
    salesPayPut: (saleId, pay) => rpc('sales_pay_put', { p_sale: saleId, p: pay }),
    salesPayDrop: id => rpc('sales_pay_drop', { p_id: id }),
    /** every part of a payment plan not yet covered by the payments that name it */
    salesOwed: ws => rpc('sales_owed', { p_ws: ws }),
    /** for whoever coaches the client: the offer, the note left for them and the answers the lead gave */
    salesHandover: linkId => rpc('sales_handover', { p_link: linkId }),
    /** Owner: hand one person's open leads to another (or to nobody); answers how many moved */
    salesHandOn: (ws, from, to) => rpc('sales_leads_hand_on', { p_ws: ws, p_from: from, p_to: to }),
    /** Every sales figure, from the one function that defines them. by: '' | 'src' | 'setter' | 'closer'. */
    // keeping a pipeline tidy (the owner only): people from a file, two leads joined, one thing done to several
    salesImport: (ws, rows) => rpc('sales_leads_import', { p_ws: ws, p: rows }),
    salesMerge: (keep, drop) => rpc('sales_lead_merge', { p_keep: keep, p_drop: drop }),
    salesBulk: (ws, ids, what) => rpc('sales_leads_bulk', { p_ws: ws, p_ids: ids, p: what }),
    salesFigures: (ws, from, to, by = '') => rpc('sales_figures', { p_ws: ws, p_from: from, p_to: to, p_by: by }),
    /** Money's figures for the caller's own business (client_terms migration): cash collected, recurring income,
     * renewals and the rest. by: null for the whole stretch, 'week' or 'month' for buckets. */
    moneyFigures: (from, to, by = null) => rpc('money_figures', { p_from: from, p_to: to, p_by: by }),
    // Coach Command's targets and settings (biz_targets_get / biz_targets_put): the owner's, or a seat's read
    bizTargets: (ws = null) => rpc('biz_targets_get', { p_ws: ws }),
    bizTargetsPut: (set, tg) => rpc('biz_targets_put', { p_set: set, p_tg: tg }),
    salesWhy: (ws, from, to) => rpc('sales_why', { p_ws: ws, p_from: from, p_to: to }),
    /** Of the people who became clients in a period, how many were still coaching at three months, by source,
     * setter or closer (sales_stay, round 4). */
    /** The Instagram inbox's own functions (Sales round 4): only names that start ig_. */
    igCall: (name, args) => (/^ig_[a-z_]+$/.test(name) ? rpc(name, args || {}) : Promise.reject({ code: 'bad_call' })),
    salesStay: (ws, from, to, by = 'src') => rpc('sales_stay', { p_ws: ws, p_from: from, p_to: to, p_by: by }),
  };
}

/**
 * Ask Ember to email one invitation to the address the coach gave with it. Never throws: the answer says
 * whether it went, and why not (`email_off` until the owner has set up an email sender).
 * @param {{ url: string, key: string, token: () => Promise<string | undefined>, fetch?: typeof fetch }} access
 * @param {string} linkId
 * @returns {Promise<{ sent: boolean, why?: string }>}
 */
export async function emailInvite(access, linkId) {
  const send = access.fetch || ((...a) => fetch(...a));
  try {
    const token = await access.token();
    if (!token) return { sent: false, why: 'not_signed_in' };
    const res = await send(access.url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, apikey: access.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ link: linkId }),
    });
    const out = await res.json().catch(() => null);
    if (res.ok && out && out.sent) return { sent: true };
    return { sent: false, why: (out && out.error && out.error.code) || 'unreachable' };
  } catch (e) {
    return { sent: false, why: 'unreachable' };
  }
}
/** What a coach reads once an invitation with an email is made. */
export const inviteEmailWords = (r, email) =>
  r.sent
    ? 'Ember emailed the invitation to ' + email + '. It is also waiting for them when they sign in with that address.'
    : r.why === 'email_off'
      ? 'Ember has not emailed them. Send them the message below; the invitation is also waiting when they sign in with ' +
        email +
        '.'
      : 'The email to ' + email + ' could not be sent. Send them the message below instead.';
