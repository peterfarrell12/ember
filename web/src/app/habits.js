// @ts-check
/* Habits with days to practise them, and the runs of days they build.

   A habit is { id, n, why, days, from, to, src, auto, v }:
     n     what to do, why an optional reason
     days  the weekdays to practise it, Monday 0 to Sunday 6; empty means every day
     from  the first day it counts (YYYY-MM-DD); empty means it always has
     to    the last day; empty means it carries on
     src   where it came from: 'coach', 'pkg:<id>' for a package, 'me' for the person's own
     auto, v  the kinds that tick themselves (habitKind in 08t-depth.js)
     k     the kind, when it is more than a tick: 'amt' an amount to reach in the day (amt, u its unit, step
           what one tap adds), 'avoid' something to keep away from (a tick means the day was kept), 'wk' a
           number of times a week (x), on whichever of its days suit (days empty: any day of the week)
     tod   when in the day it belongs: 'am', 'pm' or 'eve'
     lib   the coach's saved habit it was set from, so the coach can see who has it
           'num' a number the person is asked for once a day (u its unit) and 'rate' a rating from 1 to 5:
           a question, done once it is answered (daily check-in, December 2026)
     off   on hold since this date; gaps the holds there have been, as [from, to] pairs
     ev    asked only every so many weeks (2 to 8), counted in weeks from the week of from: progress photos
           every other week, say (a weekly habit, k 'wk', may tick itself too)
   The days a habit was done are kept as a list of dates for each habit, on the person's own device and
   account. A coach is sent, for the habits the coach set and no others, counts worked out from them and
   which days of the week each was done (perHabit, weekMarks; owner's decision, 3 December 2026), and the
   answers to a number or a rating the coach asked for (weekVals), since the answer is what was asked. The
   person's own habits, their notes and the amounts they reached never leave their account. */

const KEY = /^\d{4}-\d{2}-\d{2}$/;
const utc = key => Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10));

/** A date key moved by n days. */
export function addKey(key, n) {
  const t = new Date(utc(key) + n * 864e5);
  return t.toISOString().slice(0, 10);
}
/** Monday 0 to Sunday 6. */
export const weekdayOf = key => (new Date(utc(key)).getUTCDay() + 6) % 7;

export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** Lengths a coach can pick, in weeks; 0 carries on. */
export const LENGTHS = [1, 2, 4, 6, 0];
/** The runs that earn a celebration: these, then every ten after thirty. */
export const MILESTONES = [3, 5, 7, 10, 14, 21, 30];
export const isMilestone = n => MILESTONES.includes(n) || (n > 30 && n % 10 === 0);
/** Milestones big enough for confetti. */
export const isBig = n => n === 7 || n === 14 || n === 21 || n >= 30;
/** The runs a coach is told about in Wins. */
export const WIN_RUNS = [5, 10, 21, 30];

const NUM_WORD = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
/** "Five days in a row", "14 days in a row"; with wk, "Three weeks in a row".
 * @param {number} n @param {any} [wk] */
export const runWords = (n, wk) =>
  (n <= 10 ? NUM_WORD[n] : String(n)) +
  (wk ? (n === 1 ? ' week' : ' weeks') : n === 1 ? ' day' : ' days') +
  ' in a row';

export const KINDS = ['amt', 'avoid', 'wk', 'num', 'rate'];
/** A habit that is a question: a number or a rating, answered once a day. */
export const isAsk = h => !!h && (h.k === 'num' || h.k === 'rate');
/** An answer as it may be kept: a rating is 1 to 5, a number 0 to 100,000 to one decimal; anything else is null.
 * @returns {number | null} */
export function cleanVal(h, v) {
  if (v === null || v === undefined || v === '' || !isAsk(h)) return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  if (h.k === 'rate') return n >= 1 && n <= 5 ? Math.round(n) : null;
  return n >= 0 && n <= 100000 ? Math.round(n * 10) / 10 : null;
}
export const TODS = /** @type {const} */ ([
  ['am', 'Morning'],
  ['pm', 'Afternoon'],
  ['eve', 'Evening'],
]);
/** A run this long earns a streak freeze: every seventh day, or every fourth week of a weekly habit. */
export const earnsFreeze = (n, wk) => n > 0 && n % (wk ? 4 : 7) === 0;
/** The most streak freezes a person can hold. */
export const FREEZE_MAX = 2;
/** A run has to be this long before a freeze is spent on it. */
export const FREEZE_MIN = 2;
/** A habit with a length is built when this share of its practise days was done. */
export const BUILT_AT = 0.8;
const isWk = h => h.k === 'wk';
const mondayOf = key => addKey(key, -weekdayOf(key));

/** A habit as it may be kept: anything else is dropped, and what is there is cut to size. */
export function cleanHabit(h) {
  if (!h || typeof h !== 'object') return null;
  const n = String(h.n || '')
    .trim()
    .slice(0, 80);
  if (!n || !h.id) return null;
  let days = Array.isArray(h.days) ? [...new Set(h.days.map(Number))].filter(d => d >= 0 && d <= 6).sort() : [];
  if (days.length === 7) days = [];
  const from = KEY.test(h.from || '') ? h.from : '',
    to = KEY.test(h.to || '') && (!from || h.to >= from) ? h.to : '';
  /** @type {Record<string, any>} */
  const out = { id: String(h.id).slice(0, 40), n, why: String(h.why || '').slice(0, 140), days, from, to };
  if (h.src) out.src = String(h.src).slice(0, 60);
  if (h.auto) out.auto = String(h.auto);
  if (h.v) out.v = Number(h.v) || 0;
  if (h.lib) out.lib = String(h.lib).slice(0, 24);
  // a habit that ticks itself may still be counted by the week (weigh in three times a week, photos once a week)
  if (KINDS.includes(h.k) && (!out.auto || h.k === 'wk')) {
    if (h.k === 'amt') {
      const amt = Math.round((+h.amt || 0) * 10) / 10;
      if (amt > 0 && amt <= 100000) {
        out.k = 'amt';
        out.amt = amt;
        out.u = String(h.u || '')
          .trim()
          .slice(0, 12);
        out.step = Math.min(amt, Math.max(0.1, Math.round((+h.step || 1) * 10) / 10));
      }
    } else if (h.k === 'wk') {
      // times a week on chosen days: as many times as there are days is simply those days
      const x = Math.min(7, Math.max(1, Math.round(+h.x || 3))),
        open = days.length || 7;
      if (x < open) {
        out.k = 'wk';
        out.x = x;
      }
    } else if (h.k === 'num') {
      out.k = 'num';
      out.u = String(h.u || '')
        .trim()
        .slice(0, 12);
    } else out.k = h.k === 'rate' ? 'rate' : 'avoid';
  }
  if (TODS.some(t => t[0] === h.tod)) out.tod = h.tod;
  const ev = Math.round(+h.ev || 0);
  if (ev >= 2 && ev <= 8 && from) out.ev = ev;
  if (KEY.test(h.off || '')) out.off = h.off;
  const gaps = (Array.isArray(h.gaps) ? h.gaps : [])
    .filter(g => Array.isArray(g) && KEY.test(g[0] || '') && KEY.test(g[1] || '') && g[0] <= g[1])
    .slice(-6)
    .map(g => [g[0], g[1]]);
  if (gaps.length) out.gaps = gaps;
  return out;
}

/** Is a habit to be practised on a day. */
export function isDue(h, key) {
  if (h.from && key < h.from) return false;
  if (h.to && key > h.to) return false;
  if (onHold(h, key)) return false;
  if (h.ev > 1 && h.from && Math.round((utc(mondayOf(key)) - utc(mondayOf(h.from))) / 6048e5) % h.ev) return false;
  const ds = h.days || [];
  return !ds.length || ds.includes(weekdayOf(key));
}

/** Is a habit on hold on a day: nothing is asked, and the run waits. */
export function onHold(h, key) {
  if (h.off && key >= h.off) return true;
  return (h.gaps || []).some(g => key >= g[0] && key <= g[1]);
}
/** Put a habit on hold from a day, or take it off hold (the days between are remembered as a gap). */
export function holdSet(h, on, today) {
  const { off, ...rest } = h;
  if (on) return off ? h : { ...rest, off: today };
  if (!off) return h;
  const end = addKey(today, -1);
  return end >= off ? { ...rest, gaps: [...(h.gaps || []), [off, end]].slice(-6) } : rest;
}

/** How a habit's days read: "3 times a week", "Every day", "Weekdays", "Mon, Wed, Fri". */
export const whenLabel = h =>
  h.ev > 1 && isWk(h) && h.x === 1
    ? 'Once every ' + h.ev + ' weeks' + onDays(h.days)
    : (isWk(h) ? h.x + (h.x === 1 ? ' time a week' : ' times a week') + onDays(h.days) : daysLabel(h.days)) +
      (h.ev > 1 ? ', every ' + h.ev + ' weeks' : '');
/** ", on weekdays", ", on Mon, Wed or Fri"; nothing when any day will do */
function onDays(days) {
  const ds = days || [],
    l = daysLabel(ds);
  if (!ds.length || ds.length === 7) return '';
  if (l === 'Weekdays' || l === 'Weekends') return ', on ' + l.toLowerCase();
  const n = ds.map(d => DAY_SHORT[d]);
  return ', on ' + (n.length > 1 ? n.slice(0, -1).join(', ') + ' or ' + n[n.length - 1] : n[0]);
}
/** How often a habit is asked, as the coach and the form put it: { x times a week, days }. */
export const oftenOf = h => ({ x: isWk(h) ? h.x : (h.days || []).length || 7, days: h.days || [] });

/** "Every day", "Weekdays", "Weekends" or "Mon, Wed, Fri". */
export function daysLabel(days) {
  const ds = days || [];
  if (!ds.length || ds.length === 7) return 'Every day';
  if (ds.join() === '0,1,2,3,4') return 'Weekdays';
  if (ds.join() === '5,6') return 'Weekends';
  return ds.map(d => DAY_SHORT[d]).join(', ');
}

/** The last day of a habit that starts on from and runs for a number of weeks; '' when it carries on. */
export const endOf = (from, weeks) => (weeks > 0 ? addKey(from, weeks * 7 - 1) : '');

const asSet = done => (done instanceof Set ? done : new Set(done || []));

/**
 * Practise days done in a row, up to today. A day it is not practised never breaks a run, nor does a day
 * that is held (a break), and today only counts against it once it is over.
 * @param {any} h @param {Iterable<string>} done the dates it was done @param {string} today
 * @param {(k: string) => boolean} [held]
 */
export function runOf(h, done, today, held = () => false) {
  if (isWk(h)) return weekRuns(h, done, today).run;
  const has = asSet(done),
    end = h.to && h.to < today ? h.to : today;
  let k = end,
    n = 0;
  if (k === today && !has.has(k)) k = addKey(k, -1);
  for (let i = 0; i < 800; i++, k = addKey(k, -1)) {
    if (h.from && k < h.from) break;
    if (!isDue(h, k)) continue;
    if (has.has(k)) n++;
    else if (!held(k)) break;
  }
  return n;
}

/** The longest run there has been.
 * @param {any} h @param {Iterable<string>} done @param {string} today @param {(k: string) => boolean} [held] */
export function bestRun(h, done, today, held = () => false) {
  if (isWk(h)) return weekRuns(h, done, today).best;
  const has = asSet(done),
    dates = [...has].filter(k => KEY.test(k)).sort();
  if (!dates.length) return 0;
  const end = h.to && h.to < today ? h.to : today;
  let k = h.from && h.from < dates[0] ? h.from : dates[0],
    run = 0,
    best = 0;
  for (let i = 0; i < 2000 && k <= end; i++, k = addKey(k, 1)) {
    if (!isDue(h, k)) continue;
    if (has.has(k)) best = Math.max(best, ++run);
    else if (k < today && !held(k)) run = 0;
  }
  return best;
}

/** Practise days missed in a row before today (a held day is not missed).
 * @param {any} h @param {Iterable<string>} done @param {string} today @param {(k: string) => boolean} [held] */
export function missedOf(h, done, today, held = () => false) {
  if (isWk(h)) return weekRuns(h, done, today).missed;
  const has = asSet(done);
  let k = addKey(h.to && h.to < today ? addKey(h.to, 1) : today, -1),
    n = 0;
  for (let i = 0; i < 60; i++, k = addKey(k, -1)) {
    if (h.from && k < h.from) break;
    if (!isDue(h, k) || held(k)) continue;
    if (has.has(k)) break;
    n++;
  }
  return n;
}

/** Times done in the week of a day, for a habit counted by the week. */
export function weekCount(h, done, key) {
  const has = asSet(done),
    mon = mondayOf(key);
  let n = 0;
  for (let i = 0; i < 7; i++) if (has.has(addKey(mon, i)) && isDue(h, addKey(mon, i))) n++;
  return n;
}
/** Is a weekly habit met for the week of a day. */
export const weekMet = (h, done, key) => weekCount(h, done, key) >= (h.x || 1);
/* A weekly habit's runs are counted in weeks: this week counts once it is met and never against it before
   it is over; a week wholly on hold, or before it began, is passed over. */
function weekRuns(h, done, today) {
  const has = asSet(done),
    dates = [...has].filter(k => KEY.test(k)).sort(),
    end = mondayOf(h.to && h.to < today ? h.to : today),
    first = mondayOf(h.from || dates[0] || today);
  let run = 0,
    best = 0;
  /** @type {boolean[]} */
  const met = [];
  for (let w = first, i = 0; w <= end && i < 200; w = addKey(w, 7), i++) {
    let open = false;
    for (let j = 0; j < 7; j++) if (isDue(h, addKey(w, j))) open = true;
    if (!open) continue;
    const ok = weekMet(h, has, w),
      part = !!h.from && h.from > w; // it began part way through this week: not held against it
    if (ok) best = Math.max(best, ++run);
    else if (w < mondayOf(today) && !part) run = 0;
    if (w < mondayOf(today) && (ok || !part)) met.push(ok);
  }
  let missed = 0;
  for (let i = met.length - 1; i >= 0 && !met[i]; i--) missed++;
  return { run, best, missed };
}

/** Practise days done out of practise days so far, between two dates. For a weekly habit, times done out of
 * the times asked in those weeks. */
export function countBetween(h, done, a, b, today) {
  const has = asSet(done);
  let d = 0,
    o = 0;
  if (isWk(h)) {
    for (let w = mondayOf(a), i = 0; w <= b && w <= today && i < 200; w = addKey(w, 7), i++) {
      let open = false;
      for (let j = 0; j < 7; j++) if (isDue(h, addKey(w, j))) open = true;
      if (!open) continue;
      o += h.x || 1;
      d += Math.min(h.x || 1, weekCount(h, has, w));
    }
    return { d, o };
  }
  for (let k = a; k <= b && k <= today; k = addKey(k, 1))
    if (isDue(h, k)) {
      o++;
      if (has.has(k)) d++;
    }
  return { d, o };
}

/** Has the habit's length run out. */
export const isOver = (h, today) => !!h.to && h.to < today;

/** A habit with a length that has run its course with most of its practise days done. */
export function isBuilt(h, done, today) {
  if (!h.to || !h.from || !isOver(h, today)) return false;
  const c = countBetween(h, done, h.from, h.to, h.to);
  return c.o >= 5 && c.d / c.o >= BUILT_AT;
}

/** May a day still be ticked by hand: today, or yesterday until midday. */
export const canTick = (key, today, hour) => key === today || (key === addKey(today, -1) && hour < 12);

/**
 * Which missed practise days a streak freeze covers. A day is settled once it can no longer be ticked
 * (yesterday settles at midday). One freeze covers a day, for every habit missed on it whose run was worth
 * keeping; with none left, those runs end. Weekly habits are left out: their week already bends.
 * @param {any[]} list @param {Record<string, string[]>} doneMap @param {string[]} frozen days already covered
 * @param {string} settled the last day settled, '' for none @param {string} today @param {number} hour
 * @param {number} have freezes held @param {(k: string) => boolean} [held]
 * @returns {{ days: string[], settled: string, left: number, saved: {id: string, run: number, day: string}[], lost: {id: string, run: number, day: string}[] }}
 */
export function freezePlan(list, doneMap, frozen, settled, today, hour, have, held = () => false) {
  const lim = addKey(today, hour >= 12 ? -1 : -2),
    ice = new Set(frozen || []),
    isHeld = k => ice.has(k) || held(k),
    /** @type {{ days: string[], settled: string, left: number, saved: any[], lost: any[] }} */
    out = { days: [], settled: settled || '', left: have, saved: [], lost: [] };
  let k = settled && settled >= addKey(lim, -13) ? addKey(settled, 1) : addKey(lim, -6);
  if (!settled) k = lim; // the first time, only the newest day: nothing older is raked up
  for (; k <= lim; k = addKey(k, 1)) {
    out.settled = k;
    if (isHeld(k)) continue;
    const need = (list || [])
      .filter(h => !isWk(h) && isDue(h, k) && !((doneMap || {})[h.id] || []).includes(k))
      .map(h => ({ id: h.id, day: k, run: runOf(h, (doneMap || {})[h.id] || [], k, isHeld) }))
      .filter(x => x.run >= FREEZE_MIN);
    if (!need.length) continue;
    if (out.left > 0) {
      out.left--;
      ice.add(k);
      out.days.push(k);
      out.saved.push(...need);
    } else out.lost.push(...need);
  }
  return out;
}

/** The marks a week of a habit can carry, Monday first: 1 done, 0 a practise day not done, z a missed day a
 * streak freeze covered, - nothing asked (not a practise day, on hold, before it began, or still to come). */
export const MARKS = /^[01z-]{7}$/;
/**
 * One week of a habit as seven marks, Monday first. Today reads as still to come until it is done. A habit
 * counted by the week has no missed days, since any of its days will do: a day is done or it is open.
 * @param {any} h @param {Iterable<string>} done @param {string} week the Monday @param {string} today
 * @param {string[]} [frozen] days a freeze covered @param {(k: string) => boolean} [held]
 */
export function weekMarks(h, done, week, today, frozen = [], held = () => false) {
  const has = asSet(done);
  let out = '';
  for (let i = 0; i < 7; i++) {
    const k = addKey(week, i);
    if (k > today || !isDue(h, k)) out += '-';
    else if (has.has(k)) out += '1';
    else if (k === today || isWk(h) || held(k)) out += '-';
    else out += frozen.includes(k) ? 'z' : '0';
  }
  return out;
}

/**
 * One week of answers to a number or a rating, Monday first: the answer, or null where there is none.
 * @param {any} h @param {Record<string, any>} vals the answers by date @param {string} week the Monday
 * @param {string} today
 * @returns {(number | null)[]}
 */
export function weekVals(h, vals, week, today) {
  return Array.from({ length: 7 }, (_, i) => {
    const k = addKey(week, i);
    return k > today || !isDue(h, k) ? null : cleanVal(h, (vals || {})[k]);
  });
}
/**
 * What some answers add up to, oldest first: how many, the first and the newest, the average, the lowest
 * and the highest. Nulls are passed over.
 * @param {(number | null | undefined)[]} list
 */
export function valStats(list) {
  const got = /** @type {number[]} */ ((list || []).filter(v => typeof v === 'number' && Number.isFinite(v)));
  if (!got.length) return { n: 0, first: null, last: null, avg: null, min: null, max: null };
  return {
    n: got.length,
    first: got[0],
    last: got[got.length - 1],
    avg: Math.round((got.reduce((a, b) => a + b, 0) / got.length) * 10) / 10,
    min: Math.min(...got),
    max: Math.max(...got),
  };
}
/** The next run that earns a celebration after this one. */
export const nextMilestone = n => MILESTONES.find(m => m > n) || (Math.floor(n / 10) + 1) * 10;
/**
 * A person's week, a day at a time, across all their habits: for each day how many were asked and how many
 * done. A habit counted by the week is asked on no particular day, so it counts on the days it was done.
 * A day still to come asks nothing yet.
 * @param {any[]} list @param {Record<string, string[]>} doneMap @param {string} week the Monday
 * @param {string} today @param {string[]} [frozen]
 * @returns {{ k: string, d: number, o: number, ice: boolean, fut: boolean }[]}
 */
export function dayRings(list, doneMap, week, today, frozen = []) {
  return Array.from({ length: 7 }, (_, i) => {
    const k = addKey(week, i);
    let d = 0,
      o = 0;
    for (const h of list || []) {
      if (!isDue(h, k)) continue;
      const on = ((doneMap || {})[h.id] || []).includes(k);
      if (isWk(h)) {
        if (on) (d++, o++);
      } else {
        o++;
        if (on) d++;
      }
    }
    return { k, d, o, ice: frozen.includes(k) && d < o, fut: k > today };
  });
}

/** How many earlier weeks of marks travel with a week's line (hx), and what they must look like. */
export const HIST_WEEKS = 5;
export const HIST = /^[01z-]{35}$/;
const DAY_NAME = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/**
 * What stands out in some weeks of marks, newest last: the sums, each weekday's own sum, the weekday most
 * often missed and the one never missed (said only with three or more of that day asked), and the newer half
 * against the older half. Plain counting, for a coach to read as an observation.
 * @param {string[]} weeks each seven marks, Monday first
 */
export function markStats(weeks) {
  const by = Array.from({ length: 7 }, () => ({ d: 0, o: 0 })),
    sum = list => {
      const t = { d: 0, o: 0, z: 0 };
      for (const ds of list)
        [...ds].forEach((m, i) => {
          if (m === '-') return;
          t.o++;
          if (m === '1') t.d++;
          if (m === 'z') t.z++;
          if (list === weeks) {
            by[i].o++;
            if (m === '1') by[i].d++;
          }
        });
      return t;
    },
    all = sum(weeks),
    half = Math.floor(weeks.length / 2),
    was = sum(weeks.slice(0, weeks.length - half)),
    now = sum(weeks.slice(weeks.length - half)),
    asked = by.map((x, i) => ({ ...x, i, miss: x.o - x.d })).filter(x => x.o >= 3),
    worst = asked.filter(x => x.miss >= 2 && x.miss / x.o >= 0.5).sort((a, b) => b.miss / b.o - a.miss / a.o)[0],
    best = asked.filter(x => x.miss === 0).sort((a, b) => b.o - a.o)[0],
    pct = t => (t.o ? Math.round((t.d / t.o) * 100) : null);
  return {
    d: all.d,
    o: all.o,
    z: all.z,
    pct: pct(all),
    by,
    worst: worst && asked.length > 1 ? { i: worst.i, day: DAY_NAME[worst.i], miss: worst.miss, o: worst.o } : null,
    best: best && all.d < all.o ? { i: best.i, day: DAY_NAME[best.i], o: best.o } : null,
    was: was.o >= 3 ? pct(was) : null,
    now: now.o >= 3 ? pct(now) : null,
  };
}

/**
 * What a coach is sent for each habit for one week: done and practise days that week, the current run,
 * the best run, practise days missed in a row, the total so far when it has an end, the week's seven
 * marks (weekMarks) and the five weeks of marks before it (hx); for a number or a rating the coach asked for,
 * the week's answers (vs) and the five weeks before (vx). Only ever called with the habits the coach set.
 * @param {any[]} list @param {string} week the Monday @param {Record<string, string[]>} doneMap
 * @param {string} today @param {(k: string) => boolean} [held] @param {string[]} [frozen] days a freeze covered
 * @param {Record<string, Record<string, any>>} [valMap] the answers by habit and date
 */
export function perHabit(list, week, doneMap, today, held = () => false, frozen = [], valMap = {}) {
  const end = addKey(week, 6);
  return (list || [])
    .filter(h => (!h.from || h.from <= end) && (!h.to || h.to >= week))
    .slice(0, 20)
    .map(h => {
      const done = (doneMap || {})[h.id] || [],
        wk = countBetween(h, done, week, end, today),
        /** @type {Record<string, any>} */
        out = {
          id: h.id,
          d: wk.d,
          o: wk.o,
          r: runOf(h, done, today, held),
          b: bestRun(h, done, today, held),
          m: missedOf(h, done, today, held),
        };
      if (h.to && h.from) {
        const all = countBetween(h, done, h.from, h.to, today);
        out.t = all.d;
        out.of = countBetween(h, [], h.from, h.to, h.to).o;
        if (isBuilt(h, done, today)) out.bu = 1;
      }
      if (isWk(h)) out.w = 1;
      const z = isWk(h) ? 0 : frozen.filter(k => k >= week && k <= end && isDue(h, k) && !done.includes(k)).length;
      if (z) out.z = z;
      out.ds = weekMarks(h, done, week, today, frozen, held);
      // and the five weeks before it, oldest first, so the coach has six weeks the first time this is sent
      let hx = '';
      for (let i = HIST_WEEKS; i >= 1; i--) hx += weekMarks(h, done, addKey(week, -7 * i), today, frozen, held);
      if (/[01z]/.test(hx)) out.hx = hx;
      if (isAsk(h)) {
        const vals = (valMap || {})[h.id] || {};
        out.vs = weekVals(h, vals, week, today);
        /** @type {(number | null)[]} */
        let vx = [];
        for (let i = HIST_WEEKS; i >= 1; i--) vx = vx.concat(weekVals(h, vals, addKey(week, -7 * i), today));
        if (vx.some(v => v !== null)) out.vx = vx;
      }
      return out;
    });
}

/** Add a habit to a list, or change the one with its id. */
export function putIn(list, h) {
  const c = cleanHabit(h);
  if (!c) return list || [];
  const at = (list || []).findIndex(x => x.id === c.id);
  return at < 0 ? [...(list || []), c] : (list || []).map((x, i) => (i === at ? c : x));
}
/** End a habit: it stops yesterday and its days are kept. One that had not started yet is taken away. */
export function endIn(list, id, today) {
  return (list || [])
    .filter(h => !(h.id === id && h.from && h.from >= today))
    .map(h => (h.id === id ? { ...h, to: addKey(today, -1) } : h));
}

/** Record a habit done or not done on a day. Keeps the newest 400 dates of each. */
export function markDone(map, id, key, on) {
  const cur = (map || {})[id] || [],
    has = cur.includes(key);
  if (on === has) return map || {};
  const next = on ? [...cur, key].sort().slice(-400) : cur.filter(k => k !== key);
  return { ...(map || {}), [id]: next };
}

/* The same habit given twice (by the coach and by a package, say) is one row to tick. Two habits are the same
   when they have the same name and tick themselves the same way; an amount to reach, and a habit of the
   person's own, are always their own row. */
export const sameKey = h =>
  String(h.n || '')
    .trim()
    .toLowerCase() +
  '|' +
  (h.auto || '');
const pairs = h => h.k !== 'amt' && h.src !== 'me';
/** the habits to draw for a day: the first of each that is the same, the rest left out */
export function habitsOnce(list, key) {
  const seen = new Set();
  return list.filter(h => {
    if (!pairs(h) || !isDue(h, key)) return true;
    if (seen.has(sameKey(h))) return false;
    seen.add(sameKey(h));
    return true;
  });
}
/** the other copies of a habit due that day, ticked with it so each still counts where it is counted */
export const habitTwins = (list, h, key) =>
  pairs(h) ? list.filter(x => x.id !== h.id && pairs(x) && sameKey(x) === sameKey(h) && isDue(x, key)) : [];
