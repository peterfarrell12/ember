// @ts-check
// A person's own check-ins (plan "Check-ins for everyone", part C, Peter's approval of 10 December 2026:
// https://claude.ai/artifact/XaTWjeRubpNq1RdKFJ1azK). Questions a person asks themselves on a schedule of their
// choosing, kept in a document of their own (Store `meta` `myck`), never in the profile or a day, so nothing about
// them reaches a coach, a widget, a squad, the usage counts or Ember AI (except the person's own answers, on a tap,
// for "Read my last month"). The schedules are cksched.js's. These are the plain rules: starters, cleaning, what is
// due, runs, and the figures a check-in's page draws, all counted on the device.

import { schedClean, dueNow, dueDays, dueRun, lastDue, nextDue, plusDays } from './cksched.js';

/** The question kinds a person's own check-in can have. */
export const MCK_KINDS = /** @type {Record<string, string>} */ ({
  scale5: '1 to 5',
  scale: '1 to 10',
  num: 'Number',
  yn: 'Yes or no',
  text: 'Short answer',
  long: 'Long answer',
});
/** The figures a check-in can pull in from the person's own diary, in the order they show. */
export const MCK_PULL = /** @type {Record<string, string>} */ ({
  w: 'Weight, 7-day average',
  k: 'Calories a day',
  st: 'Steps a day',
  sl: 'Sleep a night',
  tr: 'Sessions done',
});
export const MCK_MAX_Q = 12;
export const MCK_MAX = 8; // check-ins a person can keep
export const MCK_KEEP = 400; // answers kept, newest

/** Three to start from, and a blank one. Wording drafted for Peter to check. */
export const MCK_STARTERS = [
  {
    key: 'morning',
    title: 'Morning check-in',
    mins: 1,
    s: { k: 'day', days: [0, 1, 2, 3, 4, 5, 6], tm: '07:30' },
    pull: [],
    qs: [
      { t: 'How did you sleep?', k: 'scale5' },
      { t: 'Energy this morning', k: 'scale5' },
      { t: 'Mood this morning', k: 'scale5' },
      { t: 'One thing to get done today', k: 'text' },
    ],
  },
  {
    key: 'weekly',
    title: 'Weekly review',
    mins: 3,
    s: { k: 'week', every: 1, wd: 6, tm: '19:00' },
    pull: ['w', 'k', 'st', 'sl', 'tr'],
    qs: [
      { t: 'How was your week, 1 to 5?', k: 'scale5' },
      { t: 'What went well?', k: 'long' },
      { t: 'What got in the way?', k: 'long' },
      { t: 'Energy this week', k: 'scale5' },
      { t: 'One thing for next week', k: 'text' },
    ],
  },
  {
    key: 'monthly',
    title: 'Monthly look back',
    mins: 5,
    s: { k: 'month', md: 0, tm: '19:00' },
    pull: ['w', 'k', 'tr'],
    qs: [
      { t: 'How was the month, 1 to 10?', k: 'scale' },
      { t: 'What are you proud of this month?', k: 'long' },
      { t: 'What would you do differently?', k: 'long' },
      { t: 'Did you keep to your plan most weeks?', k: 'yn' },
      { t: 'Your focus for next month', k: 'text' },
    ],
  },
];

const str = (/** @type {any} */ v, /** @type {number} */ n) => String(v == null ? '' : v).slice(0, n);

/**
 * A question made safe.
 * @param {any} q
 * @returns {{ t: string, k: string, u?: string } | null}
 */
export function mckQ(q) {
  if (!q || typeof q !== 'object') return null;
  const t = str(q.t, 140).trim();
  if (!t) return null;
  const k = MCK_KINDS[q.k] ? q.k : 'long';
  return { t, k, ...(k === 'num' && q.u ? { u: str(q.u, 12).trim() } : {}) };
}

/**
 * A check-in made safe: a title, up to twelve questions, a schedule, a reminder or not, the figures it pulls in,
 * and the question its page leads with (a number or a scale).
 * @param {any} c
 */
export function mckClean(c) {
  const o = c && typeof c === 'object' ? c : {},
    qs = (Array.isArray(o.qs) ? o.qs : []).map(mckQ).filter(Boolean).slice(0, MCK_MAX_Q),
    star = Number.isInteger(o.star) && qs[o.star] && /^(num|scale|scale5)$/.test(qs[o.star].k) ? o.star : -1;
  return {
    id: str(o.id, 24) || 'm' + Date.now().toString(36),
    title: str(o.title, 60).trim() || 'My check-in',
    qs,
    s: schedClean(o.s),
    rem: !!o.rem,
    pull: (Array.isArray(o.pull) ? o.pull : []).filter(k => MCK_PULL[k]),
    star,
    at: str(o.at, 30),
    on: /^\d{4}-\d\d-\d\d$/.test(o.on || '') ? o.on : '', // the day it was set up: nothing is due before it
  };
}

/**
 * The whole document made safe: the check-ins and the newest answers.
 * @param {any} doc
 */
export function mckDoc(doc) {
  const d = doc && typeof doc === 'object' ? doc : {};
  return {
    v: 1,
    list: (Array.isArray(d.list) ? d.list : []).map(mckClean).slice(0, MCK_MAX),
    ans: mckKeep(Array.isArray(d.ans) ? d.ans : []),
  };
}

/**
 * The newest answers, at most MCK_KEEP, newest first; one a check-in a due day (the later one stands).
 * @param {any[]} ans
 */
export function mckKeep(ans) {
  const seen = new Set();
  return ans
    .filter(a => a && a.ck && /^\d{4}-\d\d-\d\d$/.test(a.d || '') && Array.isArray(a.a))
    .sort((x, y) => (x.d === y.d ? (x.at < y.at ? 1 : -1) : x.d < y.d ? 1 : -1))
    .filter(a => {
      const k = a.ck + '|' + a.d;
      return !seen.has(k) && seen.add(k);
    })
    .slice(0, MCK_KEEP);
}

/**
 * One check-in's answers, newest first.
 * @param {any[]} ans
 * @param {string} id
 */
export const mckOf = (ans, id) => (ans || []).filter(a => a.ck === id);

/**
 * Where a check-in stands today: 'due' (with the day it is for), 'done' (answered for its latest due day), or
 * 'next' (with the next day it falls due).
 * @param {ReturnType<typeof mckClean>} c
 * @param {any[]} ans all answers
 * @param {string} todayKey
 * @param {string} hm the time now
 */
export function mckState(c, ans, todayKey, hm) {
  const mine = mckOf(ans, c.id),
    last = mine[0] ? mine[0].d : '',
    at = dueNow(c.s, todayKey, hm, last);
  if (at && !(c.on && at < c.on)) return { k: 'due', d: at };
  const ld = c.s.k === 'day' ? (lastDue(c.s, todayKey) === todayKey ? todayKey : '') : lastDue(c.s, todayKey);
  if (ld && c.on && ld < c.on) return { k: 'next', d: nextDue(c.s, plusDays(todayKey, 1)) || '' };
  if (ld && last && last >= ld) return { k: 'done', d: ld, next: nextDue(c.s, plusDays(todayKey, 1)) };
  return { k: 'next', d: nextDue(c.s, ld === todayKey ? todayKey : plusDays(todayKey, 1)) || '' };
}

/**
 * How many due days in a row were answered.
 * @param {ReturnType<typeof mckClean>} c
 * @param {any[]} ans
 * @param {string} todayKey
 */
export const mckRun = (c, ans, todayKey) => dueRun(c.s, new Set(mckOf(ans, c.id).map(a => a.d)), todayKey);

const score = (/** @type {any} */ v) => {
  const n = Number(String(v == null ? '' : v).replace(',', '.'));
  return String(v == null ? '' : v).trim() !== '' && Number.isFinite(n) ? n : null;
};

/**
 * What a check-in's page draws, over the last so many days: how many due days were answered, each number and scale
 * as a line (oldest first) with the latest, the average and the best, what changed since the time before (numbers
 * moved, yes and no turned), and the written answers by date. Plain counting, never Ember AI.
 * @param {ReturnType<typeof mckClean>} c
 * @param {any[]} ans
 * @param {string} todayKey
 * @param {number} days
 */
export function mckStats(c, ans, todayKey, days = 90) {
  const from = plusDays(todayKey, -(days - 1)),
    mine = mckOf(ans, c.id).filter(a => a.d >= from && a.d <= todayKey),
    due = dueDays(c.s, c.on && c.on > from ? c.on : from, todayKey).filter(
      d => d < todayKey || mine.some(a => a.d === d),
    ),
    old = [...mine].reverse(),
    at = (/** @type {any} */ a, /** @type {string} */ q) => ((a.a || []).find(x => x && x.q === q) || {}).a;
  const lines = c.qs
    .map((q, i) => ({ q, i }))
    .filter(({ q }) => /^(num|scale|scale5)$/.test(q.k))
    .map(({ q, i }) => {
      const pts = old.map(a => ({ d: a.d, v: score(at(a, q.t)) })).filter(p => p.v != null),
        vs = pts.map(p => /** @type {number} */ (p.v));
      return {
        i,
        q: q.t,
        k: q.k,
        u: q.u || '',
        pts,
        latest: vs.length ? vs[vs.length - 1] : null,
        avg: vs.length ? Math.round((vs.reduce((s, v) => s + v, 0) / vs.length) * 10) / 10 : null,
        best: vs.length ? Math.max(...vs) : null,
      };
    });
  if (c.star >= 0) lines.sort((x, y) => (x.i === c.star ? -1 : y.i === c.star ? 1 : 0));
  const [now, before] = mine;
  const changed = [];
  if (now && before)
    for (const q of c.qs) {
      const a = at(now, q.t),
        b = at(before, q.t);
      if (/^(num|scale|scale5)$/.test(q.k)) {
        const x = score(a),
          y = score(b);
        if (x != null && y != null && x !== y) changed.push({ q: q.t, now: String(a), was: String(b), up: x > y });
      } else if (q.k === 'yn' && a && b && a !== b) changed.push({ q: q.t, now: String(a), was: String(b), up: null });
    }
  const words = c.qs
    .filter(q => q.k === 'text' || q.k === 'long')
    .map(q => ({
      q: q.t,
      list: mine
        .map(a => ({ d: a.d, a: str(at(a, q.t), 600).trim() }))
        .filter(x => x.a)
        .slice(0, 12),
    }))
    .filter(w => w.list.length);
  return {
    done: due.filter(d => mine.some(a => a.d === d)).length,
    of: due.length,
    lines,
    changed,
    words,
    count: mine.length,
  };
}

/**
 * Two answers side by side, question by question.
 * @param {ReturnType<typeof mckClean>} c
 * @param {any} a
 * @param {any} b
 */
export function mckCompare(c, a, b) {
  const at = (/** @type {any} */ x, /** @type {string} */ q) =>
    (x ? ((x.a || []).find(y => y && y.q === q) || {}).a : '') || '';
  return c.qs.map(q => ({ q: q.t, a: str(at(a, q.t), 600), b: str(at(b, q.t), 600) }));
}

/**
 * The person's own answers over a stretch, as lines for Ember AI to read on a tap ("Read my last month"): the date
 * and each question with its answer. Nothing else is sent: no figures pulled in, nothing from a watch.
 * @param {ReturnType<typeof mckClean>} c
 * @param {any[]} ans
 * @param {string} todayKey
 * @param {number} days
 */
export function mckReadLines(c, ans, todayKey, days = 31) {
  const from = plusDays(todayKey, -(days - 1));
  return [...mckOf(ans, c.id)]
    .filter(a => a.d >= from)
    .reverse()
    .slice(-40)
    .map(
      a =>
        a.d +
        ': ' +
        (a.a || [])
          .filter((/** @type {any} */ x) => x && x.a)
          .map((/** @type {any} */ x) => str(x.q, 80) + ' = ' + str(x.a, 240))
          .join('; '),
    )
    .join('\n')
    .slice(0, 6000);
}
