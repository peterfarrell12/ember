// @ts-check
/* The rules of Brief me, kept apart from the screen so they can be tested on their own (web/test/brief.test.mjs).
   Brief me is what a coach reads before talking to one client: four small charts over the last 7, 14 or 30 days
   (calories against target, the weight trend, sessions done against planned, habits done), a line under each
   on what stands out, and then Ember AI's read. Everything here is counted from figures the app already holds:
   nothing is written by Ember AI, and an area the client does not share is left out (null) for the screen to say
   so. The lines Ember AI is given (briefDayLines) are the Ember-recorded figures only: food, sessions, weigh-ins
   and habits. Steps, sleep and recovery are never in them, since a watch may have sent them, and a day a WHOOP
   filled (`ws`) is left out whole. */
import { addDays, fmt, pdate, WD } from './util.js';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** the spans a coach can choose, in days; seven until chosen */
export const BRIEF_SPANS = [7, 14, 30];
export const briefSpan = (/** @type {any} */ v) => (BRIEF_SPANS.includes(+v) ? +v : 7);

/** the days of a span, oldest first, ending today */
export const briefDays = (/** @type {string} */ today, /** @type {number} */ n) =>
  Array.from({ length: n }, (_, i) => addDays(today, i - (n - 1)));

const r1 = (/** @type {number} */ v) => Math.round(v * 10) / 10;
const pl = (/** @type {number} */ n, /** @type {string} */ w, /** @type {string} */ ws = w + 's') =>
  n + ' ' + (n === 1 ? w : ws);
const near = (/** @type {number} */ k, /** @type {number} */ t) =>
  t ? (k < t * 0.9 ? 'under' : k > t * 1.1 ? 'over' : 'in') : 'in';

/**
 * Food over the span: each day's calories (null where nothing was logged) against the target, and a line on
 * what stands out. Today counts only once something is logged.
 * @param {string[]} days
 * @param {Record<string, any>} hist
 * @param {number} target
 */
export function briefFood(days, hist, target) {
  const vals = days.map(k => (hist[k] && hist[k].n > 0 ? hist[k].k || 0 : null)),
    got = /** @type {number[]} */ (vals.filter(v => v != null)),
    avg = got.length ? got.reduce((a, b) => a + b, 0) / got.length : 0,
    prot = days.map(k => (hist[k] && hist[k].n > 0 ? hist[k].p || 0 : null)).filter(v => v != null),
    pAvg = prot.length ? /** @type {number[]} */ (prot).reduce((a, b) => a + b, 0) / prot.length : 0,
    by = { in: 0, under: 0, over: 0 };
  for (const v of got) by[near(v, target)]++;
  let line;
  if (!got.length) line = 'Nothing logged in these ' + days.length + ' days.';
  else {
    const most = /** @type {'in' | 'under' | 'over'} */ (
      Object.keys(by).reduce((a, b) => (by[b] > by[a] ? b : a), 'in')
    );
    line =
      'Logged ' +
      got.length +
      ' of ' +
      days.length +
      ' days, ' +
      fmt(Math.round(avg / 10) * 10) +
      ' kcal a day' +
      (target ? ' against ' + fmt(target) : '') +
      '.' +
      (target && got.length >= 2
        ? ' ' +
          (most === 'in'
            ? 'Within a tenth of target on ' + by.in + ' of them.'
            : (most === 'under' ? 'Under' : 'Over') + ' target on ' + by[most] + ' of them.')
        : '');
  }
  return { vals, logged: got.length, avg: Math.round(avg / 10) * 10, prot: Math.round(pAvg), by, line };
}

/**
 * Weigh-ins over the span, with the last one before it as the starting point when there is one.
 * @param {string[]} days
 * @param {{ d: string, kg: number }[]} wts
 */
export function briefWeight(days, wts) {
  const from = days[0],
    to = days[days.length - 1],
    ins = (wts || []).filter(w => w.d >= from && w.d <= to).sort((a, b) => (a.d < b.d ? -1 : 1)),
    before = (wts || []).filter(w => w.d < from).sort((a, b) => (a.d < b.d ? -1 : 1)),
    base = ins.length ? ins[0] : null,
    last = ins[ins.length - 1] || null,
    vals = days.map(k => {
      const w = ins.filter(x => x.d === k).pop();
      return w ? w.kg : null;
    });
  let line;
  if (!ins.length)
    line = before.length
      ? 'No weigh-in in these days. The last was ' + before[before.length - 1].kg + ' kg.'
      : 'No weigh-ins yet.';
  else if (ins.length === 1) {
    const was = before[before.length - 1],
      d = was ? r1(ins[0].kg - was.kg) : 0;
    line =
      'One weigh-in, ' +
      ins[0].kg +
      ' kg' +
      (was
        ? d
          ? ', ' + (d > 0 ? 'up ' : 'down ') + Math.abs(d) + ' kg on the one before.'
          : ', the same as the one before.'
        : '.');
  } else {
    const d = r1(/** @type {any} */ (last).kg - /** @type {any} */ (base).kg);
    line =
      pl(ins.length, 'weigh-in') +
      ', ' +
      (d
        ? (d > 0 ? 'up ' : 'down ') +
          Math.abs(d) +
          ' kg, from ' +
          /** @type {any} */ (base).kg +
          ' to ' +
          /** @type {any} */ (last).kg +
          ' kg.'
        : 'level at ' + /** @type {any} */ (last).kg + ' kg.');
  }
  return { vals, n: ins.length, change: base && last && ins.length > 1 ? r1(last.kg - base.kg) : null, line };
}

/**
 * Sessions over the span against the days their training falls on. A planned day counts once it has passed,
 * or today once something is logged; rehab sessions are not counted.
 * @param {string[]} days
 * @param {string} today
 * @param {{ d: string, n?: string, kind?: string, prs?: number }[]} sess
 * @param {number[]} planDays weekdays, 0 for Monday
 * @param {(k: string) => number} wdOf
 */
export function briefTrain(days, today, sess, planDays, wdOf) {
  const on = (/** @type {string} */ k) => (sess || []).filter(s => s.d === k && s.kind !== 'rehab'),
    per = days.map(k => ({
      k,
      n: on(k).length,
      plan: (planDays || []).includes(wdOf(k)),
      past: k < today || on(k).length > 0,
    })),
    // a planned day missed and trained the next day counts as done, as in the Training section's grid
    late = per.map((x, i) => !!(x.plan && x.past && !x.n && per[i + 1] && !per[i + 1].plan && per[i + 1].n)),
    planned = per.filter(x => x.plan && x.past).length,
    hit = per.filter((x, i) => x.plan && x.past && (x.n || late[i])).length,
    done = per.reduce((a, x) => a + x.n, 0),
    extra = per.filter((x, i) => !x.plan && x.n && !late[i - 1]).reduce((a, x) => a + x.n, 0),
    missed = planned - hit,
    prs = days.reduce((a, k) => a + on(k).reduce((b, s) => b + (s.prs || 0), 0), 0);
  let line;
  if (!done && !planned) line = 'No sessions and no training days in these ' + days.length + ' days.';
  else if (planned)
    line =
      hit +
      ' of ' +
      pl(planned, 'planned session') +
      ' done' +
      (late.some(Boolean) ? ' (' + late.filter(Boolean).length + ' a day late)' : '') +
      (extra ? ', and ' + extra + ' extra' : '') +
      '.' +
      (missed ? ' ' + pl(missed, 'training day') + ' passed without one.' : '') +
      (prs ? ' ' + pl(prs, 'record') + '.' : '');
  else line = pl(done, 'session') + ', with no training days set.' + (prs ? ' ' + pl(prs, 'record') + '.' : '');
  return { per, late, done, planned, hit, extra, missed, prs, line };
}

/**
 * The habits a coach set, day by day: done of those asked. `marksOf(k)` gives that day's marks across the
 * habits ('1' done, '0' missed, 'z' covered by a freeze, '-' nothing asked), or null where nothing came back.
 * Today is left open until it is done, so it is never counted as missed.
 * @param {string[]} days
 * @param {string} today
 * @param {(k: string) => string[] | null} marksOf
 */
export function briefHabits(days, today, marksOf) {
  const per = days.map(k => {
    const ms = marksOf(k);
    if (!ms) return { k, done: 0, of: 0, none: true };
    const asked = ms.filter(m => m && m !== '-'),
      done = asked.filter(m => m === '1').length;
    return { k, done, of: k === today && done < asked.length ? done : asked.length, none: false };
  });
  const came = per.filter(x => !x.none);
  if (!came.length) return null;
  const done = came.reduce((a, x) => a + x.done, 0),
    of = came.reduce((a, x) => a + x.of, 0),
    full = came.filter(x => x.of && x.done === x.of).length,
    // the weekday they most often miss on, where one stands out (missed on at least two of its days)
    miss = /** @type {Record<number, number>} */ ({});
  for (const x of came)
    if (x.of && x.done < x.of) {
      const wd = (pdate(x.k).getDay() + 6) % 7;
      miss[wd] = (miss[wd] || 0) + 1;
    }
  const worst = Object.entries(miss).sort((a, b) => b[1] - a[1])[0],
    others = Object.values(miss).filter(v => worst && v === worst[1]).length;
  return {
    per,
    done,
    of,
    full,
    line: of
      ? done +
        ' of ' +
        of +
        ' done (' +
        Math.round((done / of) * 100) +
        '%). Every habit done on ' +
        pl(full, 'day') +
        '.' +
        (worst && worst[1] >= 2 && others === 1 ? ' Missed most on ' + DAYS[+worst[0]] + 's.' : '')
      : 'Nothing asked of them on these days.',
  };
}

/**
 * The days as lines for Ember AI, oldest first: what Ember itself recorded, and nothing a watch sent. A day
 * WHOOP filled is left out whole. An area not shared is left out of every line.
 * @param {{ days: string[], hist: Record<string, any>, sess: any[], wts: any[], habits: any, shares: (a: string) => boolean, today: string }} o
 */
export function briefDayLines(o) {
  const { days, hist, sess, wts, habits, shares } = o,
    hab = habits ? Object.fromEntries(habits.per.map((/** @type {any} */ x) => [x.k, x])) : {};
  return days
    .map(k => {
      const h = hist[k] || {};
      if (h.ws) return '';
      const parts = [];
      if (shares('food'))
        parts.push(h.n > 0 ? fmt(h.k || 0) + ' kcal, ' + Math.round(h.p || 0) + ' g protein' : 'no food logged');
      if (shares('training')) {
        const ss = (sess || []).filter(s => s.d === k && s.kind !== 'rehab');
        if (ss.length) parts.push('trained: ' + ss.map(s => s.n + (s.dur ? ' ' + s.dur + ' min' : '')).join(', '));
      }
      if (shares('weight')) {
        const w = (wts || []).filter(x => x.d === k).pop();
        if (w) parts.push('weighed ' + w.kg + ' kg');
      }
      const hb = hab[k];
      if (hb && !hb.none && hb.of) parts.push('habits ' + hb.done + ' of ' + hb.of);
      return parts.length ? WD[(pdate(k).getDay() + 6) % 7] + ' ' + k + ': ' + parts.join('; ') : '';
    })
    .filter(Boolean)
    .join('\n');
}
