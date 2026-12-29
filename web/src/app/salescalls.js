// @ts-check
// Sales calls and the lead's side: the rules, so they can be tested on their own. The screens are in
// 08vz-salescalls.js, the lead's pages in src/lead-page.js, and the database's side in
// supabase/migrations/20270123100000_sales_calls.sql.
//
// A call type has a length, a gap before and after, how much notice it needs and how far ahead it can be
// booked. Availability is hours by weekday in the owner's time zone, with days off. The database works out
// the open times (sales_open_times); `openTimes` here says the same thing from the same settings, for the
// sample pipeline and the browser test, and a unit test keeps the two honest on the cases that matter (the
// gap, the notice, a clock change).

/** @typedef {{ id: string, n: string, mins: number, before: number, after: number, notice: number, ahead: number, where: string, link: string, pub: boolean, on: boolean, qs: string[], about?: string }} CallType */
/** @typedef {{ id?: string, at: string, mins: number, before?: number, after?: number, cancelledAt?: string | null }} Taken */

import { FORM_LINKS, LEAD_LINKS } from './formlink.js';

export const CALL_TYPE_MAX = 8;
export const QUAL_MAX = 12;
const int = (v, d, lo, hi) => {
  const n = parseInt(String(v == null ? '' : v).replace(/\D/g, ''), 10);
  return Math.min(hi, Math.max(lo, isNaN(n) ? d : n));
};
export const linkOk = u => /^https:\/\/[^\s<>"]{4,250}$/.test(String(u || ''));

/**
 * One call type, every number inside its limits whatever was typed. The database cuts to the same limits.
 * @param {any} t
 * @returns {CallType}
 */
export function callTypeClean(t) {
  t = t || {};
  return {
    id: /^[a-z0-9]{1,16}$/.test(t.id || '') ? t.id : 'c' + Math.random().toString(36).slice(2, 8),
    n:
      String(t.n || '')
        .trim()
        .slice(0, 40) || 'Call',
    mins: int(t.mins, 30, 5, 240),
    before: int(t.before, 0, 0, 120),
    after: int(t.after, 0, 0, 120),
    notice: int(t.notice, 12, 0, 336),
    ahead: int(t.ahead, 21, 1, 90),
    where: String(t.where || '')
      .trim()
      .slice(0, 40),
    link: linkOk(t.link) ? t.link : '',
    pub: t.pub !== false,
    on: t.on !== false,
    qs: Array.isArray(t.qs) ? t.qs.filter(x => typeof x === 'string').slice(0, QUAL_MAX) : [],
    ...(t.about ? { about: String(t.about).trim().slice(0, 300) } : {}),
  };
}
/** A call type to begin with, for a coach who has none: one half-hour call, booked a day ahead. */
export const CALL_STARTER = () =>
  callTypeClean({ id: 'intro', n: 'Intro call', mins: 30, after: 15, notice: 24, ahead: 7, where: 'Video call' });

export const slTzOk = tz => {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz });
    return !!tz;
  } catch {
    return false;
  }
};
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Hours for one day, kept only where they make sense, in order and not overlapping. */
export function hoursClean(list) {
  const out = [];
  for (const w of Array.isArray(list) ? list : []) {
    if (!Array.isArray(w) || !HHMM.test(w[0]) || !HHMM.test(w[1]) || w[0] >= w[1]) continue;
    out.push([w[0], w[1]]);
  }
  out.sort((a, b) => a[0].localeCompare(b[0]));
  // each is kept only if it starts once the last one kept has ended
  const kept = [];
  for (const w of out) if (!kept.length || w[0] >= kept[kept.length - 1][1]) kept.push(w);
  return kept.slice(0, 4);
}
/**
 * The calls part of a workspace's settings, made sound.
 * @param {any} settings
 * @returns {{ tz: string, week: Record<string, string[][]>, off: string[], types: CallType[] }}
 */
export function callsOf(settings) {
  const c = (settings && settings.calls) || {},
    week = {};
  for (let d = 0; d < 7; d++) {
    const h = hoursClean((c.week || {})[d]);
    if (h.length) week[d] = h;
  }
  const seen = new Set();
  return {
    tz: slTzOk(c.tz) ? c.tz : 'Europe/Dublin',
    week,
    off: (Array.isArray(c.off) ? c.off : []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(0, 60),
    types: (Array.isArray(c.types) ? c.types : [])
      .map(callTypeClean)
      .filter(t => !seen.has(t.id) && seen.add(t.id))
      .slice(0, CALL_TYPE_MAX),
  };
}
/** The types a call can be booked as now. */
export const callTypes = settings => callsOf(settings).types.filter(t => t.on);
/**
 * The hours of one day in words, "18:00 to 21:00", or '' where nobody can book: no hours that weekday, or a day off.
 * @param {any} settings @param {string} day
 */
export function dayHours(settings, day) {
  const c = callsOf(settings);
  if (c.off.includes(day)) return '';
  return (c.week[new Date(day + 'T12:00:00Z').getUTCDay()] || []).map(([a, b]) => `${a} to ${b}`).join(' and ');
}
/** Monday to Friday, nine to five: what the hours start as when a coach has set none. */
export const WEEK_STARTER = () => Object.fromEntries([1, 2, 3, 4, 5].map(d => [d, [['09:00', '17:00']]]));
export const hasHours = settings => Object.keys(callsOf(settings).week).length > 0;

/* ---------- time zones ---------- */
const PARTS_FMT = /** @type {Record<string, Intl.DateTimeFormat>} */ ({}); // one kept for each time zone: making one is slow
const partsOf = (ms, tz) => {
  const p = {};
  PARTS_FMT[tz] ||= new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
  });
  for (const x of PARTS_FMT[tz].formatToParts(new Date(ms))) p[x.type] = x.value;
  return p;
};
/**
 * A moment as the clock on the wall reads it in a time zone.
 * @param {string | number | Date} at
 * @param {string} tz
 * @returns {{ date: string, tm: string, dow: number }}
 */
export function zoneParts(at, tz) {
  const p = partsOf(new Date(at).getTime(), tz);
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    tm: `${p.hour}:${p.minute}`,
    dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday),
  };
}
/**
 * The moment a wall clock in a time zone reads this date and time. An hour the clocks skip in spring is the
 * moment they land on, as Postgres reads it.
 * @param {string} date YYYY-MM-DD
 * @param {string} tm HH:MM
 * @param {string} tz
 * @returns {number} milliseconds
 */
export function zoneTime(date, tm, tz) {
  const want = Date.parse(`${date}T${tm}:00Z`);
  let ms = want,
    was = want;
  for (let i = 0; i < 4; i++) {
    const p = zoneParts(ms, tz),
      got = Date.parse(`${p.date}T${p.tm}:00Z`);
    if (got === want) return ms;
    was = ms;
    ms += want - got;
  }
  // an hour the clocks skipped: the later of the two readings, which is the one the database takes
  return Math.max(ms, was);
}
export const plusDay = (date, n) => new Date(Date.parse(date + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

/* ---------- time to first reply: working time only ---------- */
/** Until the owner says otherwise: answer within an hour, Monday to Friday, nine to six. Monday is 0. */
export const SL_REPLY0 = { mins: 60, days: [0, 1, 2, 3, 4], from: '09:00', to: '18:00' };
export const SL_REPLY_PICK = /** @type {[number, string][]} */ ([
  [15, '15 minutes'],
  [30, '30 minutes'],
  [60, '1 hour'],
  [120, '2 hours'],
  [240, '4 hours'],
]);
/**
 * The owner's replying hours, made safe, as the database's sales_reply_set reads them.
 * @param {any} settings
 * @returns {{ mins: number, days: number[], from: string, to: string, tz: string }}
 */
export function replySet(settings) {
  const r = (settings && typeof settings.reply === 'object' && settings.reply) || {},
    days = Array.isArray(r.days)
      ? [...new Set(r.days.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort()
      : [],
    hours = HHMM.test(r.from) && HHMM.test(r.to) && r.from < r.to,
    tz = (settings && settings.calls && settings.calls.tz) || (settings && settings.tz) || '';
  return {
    mins: int(r.mins, SL_REPLY0.mins, 5, 2880),
    days: days.length ? days : SL_REPLY0.days.slice(),
    from: hours ? r.from : SL_REPLY0.from,
    to: hours ? r.to : SL_REPLY0.to,
    tz: slTzOk(tz) ? tz : 'Europe/Dublin',
  };
}
/**
 * Working minutes between two moments by those hours: the clock stands still outside them. It must count as
 * the database's sales_work_mins does (at most 60 days are walked).
 * @param {string | number | Date} a @param {string | number | Date} b @param {ReturnType<typeof replySet>} set
 */
export function workMins(a, b, set) {
  const t0 = new Date(a).getTime(),
    t1 = new Date(b).getTime();
  if (!isFinite(t0) || !isFinite(t1) || t1 <= t0) return 0;
  const d0 = zoneParts(t0, set.tz).date,
    dEnd = zoneParts(t1, set.tz).date;
  let n = 0;
  for (let i = 0, d = d0; i <= 60 && d <= dEnd; i++, d = plusDay(d, 1)) {
    // Monday is 0 here; a date's own weekday is read at noon so no clock change moves it
    const dow = (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7;
    if (!set.days.includes(dow)) continue;
    const s = Math.max(zoneTime(d, set.from, set.tz), t0),
      e = Math.min(zoneTime(d, set.to, set.tz), t1);
    if (e > s) n += (e - s) / 6e4;
  }
  return Math.round(n);
}
/** Is this moment inside the replying hours? */
export function inHours(at, set) {
  const p = zoneParts(at, set.tz),
    dow = (new Date(p.date + 'T12:00:00Z').getUTCDay() + 6) % 7;
  return set.days.includes(dow) && p.tm >= set.from && p.tm < set.to;
}
/** A stretch of working time in words: "12 min", "3 h", "3 h 20 min". */
export function minsWords(m) {
  const n = Math.max(0, Math.round(Number(m) || 0));
  if (n < 1) return 'under a minute';
  if (n < 60) return n + ' min';
  const h = Math.floor(n / 60),
    r = n % 60;
  return h + ' h' + (r && h < 10 ? ' ' + r + ' min' : '');
}
/**
 * How long someone new has waited, in working time, and whether that is past what the owner aims for.
 * Out of hours with nothing on the clock yet, it says so and never warns.
 * @param {string} at when they came in @param {number} now @param {ReturnType<typeof replySet>} set
 */
export function waitFacts(at, now, set) {
  const mins = workMins(at, now, set),
    open = inHours(now, set);
  return {
    mins,
    late: mins >= set.mins,
    words:
      mins < 1
        ? open
          ? 'just in'
          : 'out of hours'
        : 'waiting ' + (mins < 60 ? mins + '\u00a0min' : Math.floor(mins / 60) + '\u00a0h'),
  };
}

/* ---------- what is free ---------- */
/**
 * Is a stretch clear of every other call, with the gap each asked for round it?
 * @param {Taken[]} taken
 * @param {number} from
 * @param {number} to
 * @param {string} [not] a call to leave out: the one being moved
 */
export function callFree(taken, from, to, not) {
  return !(taken || []).some(c => {
    if (c.cancelledAt || (not && c.id === not)) return false;
    const a = new Date(c.at).getTime() - (c.before || 0) * 6e4,
      b = new Date(c.at).getTime() + (c.mins + (c.after || 0)) * 6e4;
    return a < to && b > from;
  });
}
/**
 * The times a call of a type can start between two days of the owner's calendar, as the database works them
 * out: the day's hours, less days off, less what is taken, no sooner than the notice and no further ahead
 * than the type allows; a start every half hour, every quarter for a call under half an hour.
 * @param {{ settings: any, type: string, from: string, to: string, taken?: Taken[], now?: number, not?: string }} o
 * @returns {string[]} ISO moments, in order
 */
export function openTimes(o) {
  const cal = callsOf(o.settings),
    t = cal.types.find(x => x.id === o.type && x.on),
    now = o.now || Date.now(),
    out = [];
  if (!t) return out;
  const step = t.mins < 30 ? 15 : 30,
    firstOk = now + t.notice * 36e5,
    lastOk = now + t.ahead * 864e5,
    today = zoneParts(now, cal.tz).date;
  let d = o.from < today ? today : o.from;
  const end = o.to > plusDay(o.from, 62) ? plusDay(o.from, 62) : o.to;
  for (; d <= end; d = plusDay(d, 1)) {
    if (cal.off.includes(d)) continue;
    const dow = new Date(d + 'T12:00:00Z').getUTCDay();
    for (const [a, b] of cal.week[dow] || []) {
      const last = Number(b.slice(0, 2)) * 60 + Number(b.slice(3));
      for (let m = Number(a.slice(0, 2)) * 60 + Number(a.slice(3)); m + t.mins <= last; m += step) {
        const tm = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'),
          s = zoneTime(d, tm, cal.tz);
        if (s < firstOk || s > lastOk) continue;
        if (!callFree(o.taken || [], s - t.before * 6e4, s + (t.mins + t.after) * 6e4, o.not)) continue;
        out.push(new Date(s).toISOString());
      }
    }
  }
  return out;
}

/* ---------- saying when ---------- */
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Thu 17 Dec" for a YYYY-MM-DD */
export const dayWords = date => {
  const d = new Date(date + 'T12:00:00Z');
  return isNaN(d.getTime()) ? '' : `${DAYS[d.getUTCDay()].slice(0, 3)} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
/**
 * When a call is, for one reader: "Today, 10:00", "Tomorrow, 14:30", "Thu 17 Dec, 10:00".
 * @param {string} at
 * @param {string} tz the reader's time zone
 * @param {number} [now]
 */
export function callWhen(at, tz, now = Date.now()) {
  const p = zoneParts(at, tz),
    today = zoneParts(now, tz).date;
  const day =
    p.date === today
      ? 'Today'
      : p.date === plusDay(today, 1)
        ? 'Tomorrow'
        : p.date === plusDay(today, -1)
          ? 'Yesterday'
          : dayWords(p.date);
  return `${day}, ${p.tm}`;
}
/** A time zone as a person reads it: "Dublin time" from Europe/Dublin. */
const TZ_NOW = {
  Calcutta: 'Kolkata',
  Saigon: 'Ho Chi Minh City',
  Kiev: 'Kyiv',
  Rangoon: 'Yangon',
  Katmandu: 'Kathmandu',
};
export const tzWords = tz => {
  const city = (
    String(tz || '')
      .split('/')
      .pop() || ''
  ).replace(/_/g, ' ');
  // a browser may still give a city's older name
  return (TZ_NOW[city] || city) + ' time';
};
/**
 * The week's hours in a line: "Mon to Fri, 09:00 to 17:00" or a day at a time when they differ.
 * @param {Record<string, string[][]>} week
 */
export function weekWords(week) {
  const say = h => h.map(w => `${w[0]} to ${w[1]}`).join(' and '),
    order = [1, 2, 3, 4, 5, 6, 0],
    runs = [];
  for (const d of order) {
    const h = week[d];
    if (!h || !h.length) continue;
    const s = say(h),
      last = runs[runs.length - 1];
    if (last && last.s === s && order.indexOf(last.to) === order.indexOf(d) - 1) last.to = d;
    else runs.push({ from: d, to: d, s });
  }
  if (!runs.length) return 'No hours set';
  const nm = d => DAYS[d].slice(0, 3);
  return runs.map(r => (r.from === r.to ? nm(r.from) : `${nm(r.from)} to ${nm(r.to)}`) + ', ' + r.s).join(' · ');
}

/**
 * The Calls view: what needs saying how it went, then today, tomorrow, the rest of the week and later.
 * A cancelled call is in none of them.
 * @param {any[]} calls
 * @param {{ now?: number, tz: string }} o
 */
export function callGroups(calls, o) {
  const now = o.now || Date.now(),
    today = zoneParts(now, o.tz).date,
    g = { needs: [], today: [], tomorrow: [], week: [], later: [], off: [] };
  for (const c of calls || []) {
    const at = new Date(c.at).getTime(),
      day = zoneParts(c.at, o.tz).date;
    if (c.cancelledAt) {
      if (at > now - 7 * 864e5) g.off.push(c);
    } else if (c.outcome) continue;
    else if (at + c.mins * 6e4 < now) g.needs.push(c);
    else if (day === today) g.today.push(c);
    else if (day === plusDay(today, 1)) g.tomorrow.push(c);
    else if (day <= plusDay(today, 7)) g.week.push(c);
    else g.later.push(c);
  }
  const byAt = (a, b) => String(a.at).localeCompare(String(b.at));
  for (const k of Object.keys(g)) g[k].sort(byAt);
  g.off.reverse();
  return g;
}
export const CALL_GROUPS = [
  ['needs', 'Say how it went', 'Calls that are over with no outcome yet'],
  ['today', 'Today', ''],
  ['tomorrow', 'Tomorrow', ''],
  ['week', 'This week', ''],
  ['later', 'Later', ''],
  ['off', 'Called off lately', ''],
];
/** The next call to come for a lead, if any. */
export const nextCall = (calls, lead, now = Date.now()) =>
  (calls || [])
    .filter(c => c.lead === lead && !c.cancelledAt && !c.outcome && new Date(c.at).getTime() + c.mins * 6e4 > now)
    .sort((a, b) => String(a.at).localeCompare(String(b.at)))[0] || null;

/**
 * Calls a lead booked themselves lately that are still to come: what the team must hear about even when the
 * lead was already in the pipeline (an earlier enquiry, a client, someone won) and so moved no stage.
 * Newest booking first.
 */
export const freshBookings = (calls, now = Date.now(), days = 7) =>
  (calls || [])
    .filter(
      c =>
        c.by === 'lead' &&
        !c.cancelledAt &&
        !c.outcome &&
        new Date(c.at).getTime() > now &&
        now - new Date(c.bookedAt).getTime() < days * 864e5,
    )
    .sort((a, b) => String(b.bookedAt).localeCompare(String(a.bookedAt)));

/* ---------- the links a lead is given ---------- */
export const bookLink = (base, slug, type, tag) =>
  `${base}lead.html?b=${encodeURIComponent(slug)}${type ? '&t=' + encodeURIComponent(type) : ''}${tag ? '&from=' + encodeURIComponent(tag) : ''}`;
export const enquireLink = (base, slug, tag) =>
  `${base}lead.html?e=${encodeURIComponent(slug)}${tag ? '&from=' + encodeURIComponent(tag) : ''}`;
/** The package page a lead opens (Sales round 4): web only, and only for a package put on a page. */
export const offerLink = (base, slug, id) =>
  `${base}lead.html?o=${encodeURIComponent(slug)}&p=${encodeURIComponent(id)}`;
export const callLink = (base, key) => `${base}lead.html?c=${encodeURIComponent(key)}`;
export const formLink = (base, key) => `${base}lead.html?f=${encodeURIComponent(key)}`;

/**
 * The words to send someone about their call, for the team to paste into whatever they talk in. Fixed
 * words with the facts filled in; Ember sends nothing itself.
 * @param {'booked' | 'moved' | 'tomorrow' | 'off'} kind
 * @param {{ first: string, n: string, at: string, mins: number, tz: string, link?: string, own?: string, coach?: string, now?: number | string }} c
 */
export function callWords(kind, c) {
  const when = `${dayWords(zoneParts(c.at, c.tz).date)} at ${zoneParts(c.at, c.tz).tm} (${tzWords(c.tz)})`,
    join = c.link ? ` Join here: ${c.link}` : '',
    own = c.own ? ` If you need to move or cancel it: ${c.own}` : '';
  switch (kind) {
    case 'moved':
      return `Hi ${c.first}, your ${c.n.toLowerCase()} has moved to ${when}.${join}${own}`;
    case 'tomorrow': {
      // said as it is for them on the day the words are made: today, tomorrow, or the date alone
      const day = zoneParts(c.at, c.tz).date,
        now = zoneParts(c.now || Date.now(), c.tz).date,
        rel = day === now ? ' today,' : day === plusDay(now, 1) ? ' tomorrow,' : ' on';
      return `Hi ${c.first}, a reminder of your ${c.n.toLowerCase()}${rel} ${when}. It takes about ${c.mins} minutes.${join}${own}`;
    }
    case 'off':
      return `Hi ${c.first}, your ${c.n.toLowerCase()} on ${when} has been cancelled. Tell me when suits and I will book another.`;
    default:
      return `Hi ${c.first}, your ${c.n.toLowerCase()} is booked for ${when}. It takes about ${c.mins} minutes.${join}${own}`;
  }
}

/* ---------- qualifying questions and forms for a lead ---------- */
export const LEAD_Q_KINDS = [
  ['text', 'A short answer'],
  ['long', 'A longer answer'],
  ['num', 'A number'],
  ['yn', 'Yes or no'],
  ['pick', 'One of a list'],
];
/**
 * One question, made safe. The database does the same.
 * @param {any} q
 */
export function qClean(q) {
  q = q || {};
  const k = LEAD_Q_KINDS.some(x => x[0] === q.k) ? q.k : 'text',
    text = String(q.q || '')
      .trim()
      .slice(0, 200);
  if (!text) return null;
  const out = {
    id: /^[a-z0-9_-]{1,16}$/.test(q.id || '') ? q.id : 'q' + Math.random().toString(36).slice(2, 8),
    q: text,
    k,
  };
  if (q.r === true) out.r = true;
  // linked to a part of the client's profile: asked with Ember's own choices, so the answer reads back exactly
  if (LEAD_LINKS.includes(q.f)) {
    out.f = q.f;
    const o = FORM_LINKS[q.f].o;
    if (o) {
      out.k = 'pick';
      out.o = o.slice(0, 8);
      return out;
    }
  }
  if (k === 'pick') {
    out.o = (Array.isArray(q.o) ? q.o : [])
      .map(o => String(o).trim().slice(0, 60))
      .filter((o, i, all) => o && all.indexOf(o) === i)
      .slice(0, 8);
    if (out.o.length < 2) return null;
  }
  return out;
}
/** The workspace's qualifying questions (settings.qual), sound and with ids of their own. */
export function qualOf(settings) {
  const seen = new Set();
  return (Array.isArray(settings && settings.qual) ? settings.qual : [])
    .map(qClean)
    .filter(q => q && !seen.has(q.id) && seen.add(q.id))
    .slice(0, QUAL_MAX);
}
/** Questions to begin with: the four a setter asks before anyone books. They are the coach's to change. */
export const QUAL_STARTER = () => [
  { id: 'goal', q: 'What do you want to achieve?', k: 'long', r: true },
  { id: 'when', q: 'When do you want to start?', k: 'pick', o: ['Now', 'Within a month', 'Later', 'Not sure'] },
  { id: 'tried', q: 'What have you tried before?', k: 'long' },
  { id: 'budget', q: 'Have you worked with a coach before?', k: 'yn' },
];
/**
 * A form made safe: a title, a line of introduction, sections of questions, twenty in all. Null when there
 * is nothing to ask, or when it is a health screening, which is never sent to a lead.
 * @param {any} f
 */
export function formClean(f) {
  if (!f || f.kind === 'screen' || !Array.isArray(f.secs)) return null;
  const ids = new Set(),
    secs = [];
  let n = 0;
  for (const s of f.secs.slice(0, 8)) {
    const qs = [];
    for (const raw of Array.isArray(s && s.qs) ? s.qs : []) {
      if (n >= 20) break;
      const q = qClean(raw);
      if (!q || ids.has(q.id)) continue;
      ids.add(q.id);
      n++;
      qs.push(q);
    }
    if (qs.length)
      secs.push({
        t: String((s && s.t) || '')
          .trim()
          .slice(0, 60),
        qs,
      });
  }
  if (!n) return null;
  return {
    title:
      String(f.title || '')
        .trim()
        .slice(0, 60) || 'A few questions',
    intro: String(f.intro || '')
      .trim()
      .slice(0, 400),
    fid: String(f.fid || '').slice(0, 24),
    secs,
  };
}
export const formQs = f => ((f && f.secs) || []).flatMap(s => s.qs || []);
/**
 * Answers kept only for what was asked, each cut to what its kind allows.
 * @param {any[]} qs
 * @param {Record<string, any>} p
 */
export function answersClean(qs, p) {
  const out = {};
  for (const q of qs || []) {
    const v = p && p[q.id] != null ? String(p[q.id]).trim() : '';
    if (!v) continue;
    if (q.k === 'num') {
      if (/^-?\d{1,7}(\.\d{1,2})?$/.test(v)) out[q.id] = v;
    } else if (q.k === 'yn') {
      if (v === 'yes' || v === 'no') out[q.id] = v;
    } else if (q.k === 'pick') {
      if ((q.o || []).includes(v)) out[q.id] = v;
    } else out[q.id] = v.slice(0, q.k === 'long' ? 1200 : 300);
  }
  return out;
}
/** The needed questions with no answer yet. */
export const answersMissing = (qs, a) => (qs || []).filter(q => q.r && !(a && a[q.id]));
export const answerWords = (q, v) =>
  v == null || v === '' ? '' : q.k === 'yn' ? (v === 'yes' ? 'Yes' : 'No') : String(v);
export const LEAD_FORM_MAX = 6;
/**
 * The forms a workspace keeps to send to leads (settings.forms). They are Sales' own, apart from the forms a
 * coach sends clients: a lead has agreed to nothing yet, so these ask about goals and never about health.
 * @param {any} settings
 */
export function leadFormsOf(settings) {
  const seen = new Set();
  return (Array.isArray(settings && settings.forms) ? settings.forms : [])
    .map(f => {
      const c = formClean(f);
      return (
        c && { ...c, fid: /^[a-z0-9]{1,24}$/.test(f.fid || '') ? f.fid : 'f' + Math.random().toString(36).slice(2, 8) }
      );
    })
    .filter(f => f && !seen.has(f.fid) && seen.add(f.fid))
    .slice(0, LEAD_FORM_MAX);
}
/** A form to begin with: an application, about goals and time, nothing about health. The coach's to change. */
export const FORM_STARTER = () => ({
  fid: 'apply',
  title: 'Application',
  intro: 'A few questions so the call is about you and not about filling in forms.',
  secs: [
    {
      t: 'What you want',
      qs: [
        { id: 'goal', q: 'What do you want to achieve, and by when?', k: 'long', r: true },
        { id: 'why', q: 'Why now?', k: 'long' },
        { id: 'tried', q: 'What have you tried before, and what got in the way?', k: 'long' },
      ],
    },
    {
      t: 'How you would train',
      qs: [
        { id: 'days', q: 'How many days a week can you train?', k: 'num' },
        { id: 'place', q: 'Where would you train?', k: 'pick', o: ['A gym', 'At home', 'Outdoors', 'Not sure yet'] },
        { id: 'coach', q: 'Have you worked with a coach before?', k: 'yn' },
      ],
    },
  ],
});
/** The hint beside every place a question for a lead is written. */
export const LEAD_Q_HINT =
  'Ask about goals, time and experience. Leave health questions for the consultation, once they are your client.';
export const slCsvCell = v => {
  const s = String(v == null ? '' : v);
  // a cell that would be read as a formula is kept as text
  const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
};
/**
 * The answers to one form, every lead a row, as a CSV. Forms are told apart by their title and questions.
 * @param {any[]} forms answered forms as sales_forms gives them
 * @param {string} title
 */
export function answersCsv(forms, title) {
  const rows = (forms || []).filter(f => f.answeredAt && f.form && f.form.title === title);
  const qs = [],
    seen = new Set();
  for (const f of rows) for (const q of formQs(f.form)) if (!seen.has(q.id)) seen.add(q.id) && qs.push(q);
  const head = ['Name', 'Answered', ...qs.map(q => q.q)];
  return [
    head,
    ...rows.map(f => [
      f.name,
      String(f.answeredAt).slice(0, 10),
      ...qs.map(q => answerWords(q, (f.answers || {})[q.id])),
    ]),
  ]
    .map(r => r.map(slCsvCell).join(','))
    .join('\r\n');
}

/* ---------- the words a lead agrees to ---------- */
/* The owner said to switch the lead's pages on with wording written for him (16 December 2026), so these are
   version lead-1: his and Cillian's to adjust, and a solicitor's to read. The version is kept with each
   lead's consent, so a change of wording is a change of version. Ember's own switch is ember_settings
   'sales_public'. */
export const LEAD_CONSENT = {
  v: 'lead-1',
  book: name =>
    `I agree to ${name} keeping my details and answers to arrange and hold this call, and to contacting me about it, by email included. They are kept in Ember, the app ${name} uses.`,
  enquire: name =>
    `I agree to ${name} keeping my details and what I wrote so they can reply to me. They are kept in Ember, the app ${name} uses.`,
  form: name =>
    `I agree to ${name} keeping my answers to plan my coaching. They are kept in Ember, the app ${name} uses.`,
  foot: 'You can ask for your details to be deleted at any time. Please leave out medical details: this is not a health form. The privacy notice says how your details are kept.',
};
/** What a refusal from the lead's side means, in words for the lead. */
export const LEAD_WHY = {
  off: 'This page is not open at the moment.',
  not_found: 'This link does not open anything. Check it, or ask for a new one.',
  no_consent: 'Tick the box to agree before sending.',
  no_name: 'Add your first name.',
  no_email: 'Add an email address that works.',
  details: 'Check your details and try again.',
  answers: 'One of the questions that needs an answer has none yet.',
  taken: 'That time has just gone. Choose another.',
  no_time: 'Choose a time.',
  no_type: 'That kind of call is no longer offered.',
  has_call: 'You already have calls booked. Move or cancel one from the link you were given.',
  busy: 'A lot of people are booking right now. Try again in a little while.',
  closed: 'This can no longer be changed.',
};

/**
 * Booking in one step, as sales_call_type_quick does it in the database: one kind of call with the id
 * 'quick' added or brought up to date, hours written only where none are (or when asked), a time zone only
 * where none is, and the coach's booking page switched on. Every other setting is left as it was.
 * @param {any} body the workspace's settings
 * @param {{ len: number, week?: any, name?: string, desc?: string, tz?: string, replace?: boolean }} o
 */
export function quickType(body, o) {
  const b = JSON.parse(JSON.stringify(body || {}));
  const calls = b.calls && typeof b.calls === 'object' ? b.calls : {};
  const types = Array.isArray(calls.types) ? calls.types : [];
  if (!Number.isFinite(+o.len)) throw new Error('bad_length');
  let wk = null;
  if (o.week != null) {
    wk = {};
    for (const [d, list] of Object.entries(o.week)) {
      if (!/^[0-6]$/.test(d) || !Array.isArray(list) || list.length > 6) throw new Error('bad_week');
      for (const w of list)
        if (!Array.isArray(w) || w.length !== 2 || !HHMM.test(w[0]) || !HHMM.test(w[1]) || w[0] >= w[1])
          throw new Error('bad_week');
      wk[d] = list.map(w => [w[0], w[1]]);
    }
  }
  const had = types.find(x => x && x.id === 'quick');
  if (!had && types.length >= CALL_TYPE_MAX) throw new Error('too_many');
  const t = {
    ...(had || { before: 0, after: 10, notice: 24, ahead: 14, where: 'Video call', link: '', qs: [] }),
    id: 'quick',
    n: (String(o.name || '').trim() || (had && had.n) || 'First call').slice(0, 40),
    mins: Math.min(240, Math.max(5, Math.round(+o.len))),
    pub: true,
    on: true,
  };
  if (o.desc != null) t.about = String(o.desc).trim().slice(0, 300);
  calls.types = had ? types.map(x => (x && x.id === 'quick' ? t : x)) : [...types, t];
  const hoursSet = !!calls.week && Object.values(calls.week).some(v => Array.isArray(v) && v.length);
  const hours = !!wk && (!!o.replace || !hoursSet);
  if (hours) calls.week = wk;
  if (!calls.tz && o.tz && slTzOk(o.tz)) calls.tz = o.tz;
  b.calls = calls;
  b.pub = { ...(b.pub && typeof b.pub === 'object' ? b.pub : {}), on: true };
  return { body: b, type: t, hours };
}
