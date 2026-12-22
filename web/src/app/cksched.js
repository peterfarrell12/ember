// @ts-check
// When a check-in falls due (plan "Check-ins for everyone", parts B and C, Peter's approval of 10 December 2026:
// https://claude.ai/artifact/XaTWjeRubpNq1RdKFJ1azK). One shape of schedule for a coach's check-ins and a person's
// own, so both count the same way:
//
//   { k: 'day',   days: [0..6], tm }          on the days chosen, Monday 0; every day when all seven are
//   { k: 'week',  every: 1 | 2 | 4, wd, tm, from }  every one, two or four weeks on a weekday; `from` anchors the
//                                               fortnight or four weeks (a date in the first week)
//   { k: 'month', md: 1..28 | 0, tm }          each calendar month on a date; 0 is the last day of the month
//
// A coach's weekly check-in keeps its older fields ({ wd, every, tm }) and gains `mo` and `md` for a monthly one,
// so every older reader still sees a check-in every four weeks; schedOf turns either into this shape.
// Dates are 'YYYY-MM-DD' keys, read as calendar days with no time zone. Nothing here goes anywhere.

/** @typedef {{ k: 'day' | 'week' | 'month', days?: number[], every?: number, wd?: number, md?: number, tm?: string, from?: string }} Sched */

const D = (/** @type {string} */ k) => new Date(k + 'T00:00:00Z');
const K = (/** @type {Date} */ d) => d.toISOString().slice(0, 10);
/** A date key moved by so many days. */
export const plusDays = (/** @type {string} */ k, /** @type {number} */ n) => {
  const d = D(k);
  d.setUTCDate(d.getUTCDate() + n);
  return K(d);
};
/** Monday 0 to Sunday 6. */
export const wday = (/** @type {string} */ k) => (D(k).getUTCDay() + 6) % 7;
/** The Monday of a date's week. */
export const monday = (/** @type {string} */ k) => plusDays(k, -wday(k));
const TM = /^([01]\d|2[0-3]):[0-5]\d$/;
const int = (/** @type {any} */ v, /** @type {number} */ lo, /** @type {number} */ hi, /** @type {number} */ d) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

/**
 * The first day a new client's weekly check-in falls due: its weekday, after the day they joined. Someone who
 * joins on the check-in day itself is asked a week later, as "What happens next" says when they are added.
 * @param {string} since the day they joined
 * @param {number} [wd] Monday 0 to Sunday 6
 */
export const firstCkDue = (since, wd = 0) => plusDays(since, (wd - wday(since) + 7) % 7 || 7);
/**
 * A new client's first check-in has not come round yet, so nothing about it is late or missed. A monthly one has
 * its first date after they joined. Only while nothing has come in, and only where the day they joined is known.
 * @param {{ wd?: number, mo?: any, md?: number } | null | undefined} f the coach's form setting
 * @param {string} since the day they joined, or ''
 * @param {string} today
 * @param {string} [last] the week of the last one that came in
 */
export function firstCkAhead(f, since, today, last = '') {
  if (!f || last || !/^\d{4}-\d\d-\d\d$/.test(since || '')) return false;
  let due = f.mo ? monthDue(since, f.md || 0) : firstCkDue(since, f.wd || 0);
  if (due <= since) due = monthDue(plusDays(monthDue(since, 0), 1), f.md || 0);
  // a day's grace, as every other week has
  return today <= plusDays(due, 1);
}
/**
 * The client's side of the same rule: a check-in that came with the coach's start is not asked for a day at or
 * before the one they joined on. One the coach set by hand afterwards is asked as they set it.
 * @param {{ v?: number }} ck when it was sent (the server stamps the start with the moment they accepted)
 * @param {number} acceptedAt the moment they accepted, ms
 */
export const ckCameWithStart = (ck, acceptedAt) => !!(ck && ck.v && acceptedAt && ck.v <= acceptedAt + 5000);

/**
 * A schedule made safe: odd values fall back to the defaults.
 * @param {any} s
 * @returns {Sched}
 */
export function schedClean(s) {
  const o = s && typeof s === 'object' ? s : {},
    tm = TM.test(o.tm || '') ? o.tm : '';
  if (o.k === 'day') {
    const days = [...new Set((Array.isArray(o.days) ? o.days : []).map(Number))]
      .filter(n => Number.isInteger(n) && n >= 0 && n <= 6)
      .sort();
    return { k: 'day', days: days.length ? days : [0, 1, 2, 3, 4, 5, 6], tm };
  }
  if (o.k === 'month') return { k: 'month', md: int(o.md, 0, 28, 1), tm };
  const every = [1, 2, 4].includes(+o.every) ? +o.every : 1;
  return {
    k: 'week',
    every,
    wd: int(o.wd, 0, 6, 6),
    tm,
    ...(every > 1 && /^\d{4}-\d\d-\d\d$/.test(o.from || '') ? { from: o.from } : {}),
  };
}

/**
 * A coach's form setting ({ wd, every, tm, mo, md } or { days, tm }) as a schedule.
 * @param {any} f
 * @returns {Sched}
 */
export function schedOf(f) {
  if (!f) return schedClean(null);
  if (Array.isArray(f.days)) return schedClean({ k: 'day', days: f.days, tm: f.tm });
  if (f.mo) return schedClean({ k: 'month', md: f.md, tm: f.tm });
  return schedClean({ k: 'week', every: f.every, wd: f.wd, tm: f.tm, from: f.from });
}

/**
 * The day of a month a monthly check-in falls on: md 1 to 28, or 0 for the month's last day.
 * @param {string} k any date in the month
 * @param {number} md
 */
export function monthDue(k, md) {
  const y = +k.slice(0, 4),
    m = +k.slice(5, 7);
  if (!md) return K(new Date(Date.UTC(y, m, 0)));
  return `${k.slice(0, 7)}-${String(md).padStart(2, '0')}`;
}

/**
 * Whether a check-in falls due on a date.
 * @param {Sched} s
 * @param {string} k
 */
export function dueOn(s, k) {
  s = schedClean(s);
  if (s.k === 'day') return (s.days || []).includes(wday(k));
  if (s.k === 'month') return monthDue(k, s.md || 0) === k;
  if (wday(k) !== s.wd) return false;
  if ((s.every || 1) === 1 || !s.from) return true;
  const weeks = Math.round((D(monday(k)).getTime() - D(monday(s.from)).getTime()) / 6048e5);
  return ((weeks % (s.every || 1)) + (s.every || 1)) % (s.every || 1) === 0;
}

/**
 * The latest day at or before a date on which the check-in fell due, looking back at most 62 days ('' if none).
 * @param {Sched} s
 * @param {string} k
 */
export function lastDue(s, k) {
  for (let i = 0; i <= 62; i++) {
    const d = plusDays(k, -i);
    if (dueOn(s, d)) return d;
  }
  return '';
}

/**
 * The next day on or after a date on which it falls due ('' if none within 62 days).
 * @param {Sched} s
 * @param {string} k
 */
export function nextDue(s, k) {
  for (let i = 0; i <= 62; i++) {
    const d = plusDays(k, i);
    if (dueOn(s, d)) return d;
  }
  return '';
}

/**
 * Whether one is waiting to be answered now: it fell due on or before today, and on today only once its time
 * has come; and the last answer was for an earlier due day. `done` is the due day last answered ('' for none).
 * A day's check-in waits only on its own day: yesterday's daily question is not asked today.
 * @param {Sched} s
 * @param {string} todayKey
 * @param {string} hm the time now, 'HH:MM'
 * @param {string} done
 */
export function dueNow(s, todayKey, hm, done) {
  s = schedClean(s);
  const at = s.k === 'day' ? (dueOn(s, todayKey) ? todayKey : '') : lastDue(s, todayKey);
  if (!at || (done && done >= at)) return '';
  if (at === todayKey && s.tm && hm < s.tm) return '';
  return at;
}

/**
 * Each due day in a stretch, oldest first.
 * @param {Sched} s
 * @param {string} from
 * @param {string} to
 */
export function dueDays(s, from, to) {
  const out = [];
  for (let d = from; d <= to && out.length < 400; d = plusDays(d, 1)) if (dueOn(s, d)) out.push(d);
  return out;
}

/**
 * How many due days in a row, back from the latest one gone by, were answered. `answered` holds the due days
 * answered. A due day that is today and not yet answered does not break the run.
 * @param {Sched} s
 * @param {Set<string>} answered
 * @param {string} todayKey
 */
export function dueRun(s, answered, todayKey) {
  let n = 0,
    d = lastDue(s, todayKey);
  if (d === todayKey && !answered.has(d)) d = lastDue(s, plusDays(d, -1));
  while (d && answered.has(d) && n < 400) {
    n++;
    d = lastDue(s, plusDays(d, -1));
  }
  return n;
}

const WDS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WD3 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** 1st, 2nd, 3rd, 4th, 21st. */
export const nth = (/** @type {number} */ n) =>
  n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

/**
 * How often, in words: "Every day", "Weekdays", "Mon, Wed and Fri", "Every week on Sunday", "Every two weeks on
 * Friday", "Every month on the 1st", "Every month on the last day". With the time when there is one.
 * @param {Sched} s
 */
export function schedWords(s) {
  s = schedClean(s);
  let w;
  if (s.k === 'day') {
    const ds = s.days || [];
    w =
      ds.length === 7
        ? 'Every day'
        : ds.join() === '0,1,2,3,4'
          ? 'Weekdays'
          : ds.join() === '5,6'
            ? 'Weekends'
            : ds.length === 1
              ? 'Every ' + WDS[ds[0]]
              : ds
                  .map(d => WD3[d])
                  .join(', ')
                  .replace(/, ([^,]*)$/, ' and $1');
  } else if (s.k === 'month') w = 'Every month on the ' + (s.md ? nth(s.md) : 'last day');
  else
    w =
      (s.every === 2 ? 'Every two weeks' : s.every === 4 ? 'Every four weeks' : 'Every week') + ' on ' + WDS[s.wd || 0];
  return w + (s.tm ? ' at ' + s.tm : '');
}
