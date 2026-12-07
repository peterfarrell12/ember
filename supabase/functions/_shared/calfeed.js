// @ts-check
// A coach's calendar link (plan 8 of the 7 December 2026 walkthrough, round 1): the rules for what it may
// show and the calendar file itself. The `calendar` server function serves it; the app uses the same rules to
// list what is coming up (web/src/app/calfeed.js re-exports this file).
//
// What a calendar shows is seen by whoever can see that calendar, and by the calendar's own company, so it is
// kept to a client's first name and initial, the kind of thing and its day. Never a figure, a message, an
// answer, a note, or anything about health or a cycle. Every item is cleaned here again before it is shown,
// whatever the app sent.

/** How far back and ahead the calendar lists things, in days. */
export const FEED_BACK = 14;
export const FEED_AHEAD = 56;
/** The most items the app may list. */
export const FEED_MAX = 300;

/** The kinds of thing on the calendar, and the words for each. A kind not here is dropped. */
export const FEED_KINDS = {
  call: 'Call', // a call the coach offered and the client accepted, or one not answered yet
  ck: 'Check-in due',
  phase: 'Phase ends',
  lead: 'Get back to',
  later: 'Back on your desk',
};

/** What a "Later" was about, in words that carry nothing of the client's (see queueKind in dash.js). */
export const LATER_WHAT = {
  ck: 'a check-in',
  msg: 'messages',
  look: 'needs a look',
  plan: 'their plan',
  biz: 'business',
};

const DAY = /^\d{4}-\d\d-\d\d$/;
/** One line of plain words, no markup or control characters, cut short. */
export const feedText = (s, max = 40) =>
  String(s == null ? '' : s)
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/**
 * A name as the calendar shows it: the first name and the initial of the last. A name already cut that way
 * ("Aoife B.") stays as it is.
 * @param {unknown} name
 */
export function feedName(name) {
  const parts = feedText(name, 80).split(' ').filter(Boolean);
  if (!parts.length) return '';
  const first = parts[0].slice(0, 16);
  return parts.length > 1 ? first + ' ' + parts[parts.length - 1][0].toUpperCase() + '.' : first;
}

const addDays = (d, n) => {
  const t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

/**
 * @typedef {{ k: string, n: string, d?: string, at?: number, mins?: number, l?: string, w?: string, id?: string }} FeedItem
 */

/**
 * What the app listed, cleaned: known kinds only, a short name, a day or a time inside the window, and the
 * few words each kind may carry. Anything else is dropped.
 * @param {unknown} items
 * @param {number} now milliseconds
 * @returns {FeedItem[]}
 */
export function feedClean(items, now) {
  if (!Array.isArray(items)) return [];
  const today = new Date(now).toISOString().slice(0, 10),
    from = addDays(today, -FEED_BACK - 1),
    to = addDays(today, FEED_AHEAD + 1),
    out = [];
  for (const x of items.slice(0, FEED_MAX)) {
    if (!x || typeof x !== 'object' || !(x.k in FEED_KINDS)) continue;
    const n = feedName(x.n);
    if (!n) continue;
    /** @type {FeedItem} */
    const it = { k: x.k, n };
    if (x.k === 'call' && Number.isFinite(x.at)) {
      if (x.at < now - (FEED_BACK + 1) * 864e5 || x.at > now + (FEED_AHEAD + 1) * 864e5) continue;
      it.at = Math.round(x.at);
      it.mins = Math.min(240, Math.max(5, Math.round(+x.mins || 30)));
    } else if (typeof x.d === 'string' && DAY.test(x.d) && x.d >= from && x.d <= to) it.d = x.d;
    else continue;
    if (x.k === 'call') {
      const l = feedText(x.l);
      if (l) it.l = l;
    }
    if (x.k === 'later' && typeof x.w === 'string' && x.w in LATER_WHAT) it.w = x.w;
    out.push(it);
  }
  return out;
}

/** The words an item shows as, in the calendar. */
export function feedTitle(it) {
  switch (it.k) {
    case 'call':
      return (it.l || 'Call') + ' with ' + it.n;
    case 'ck':
      return 'Check-in due: ' + it.n;
    case 'phase':
      return 'Phase ends: ' + it.n;
    case 'lead':
      return 'Get back to ' + it.n;
    case 'later':
      return 'Back on your desk: ' + it.n + (it.w ? ' (' + LATER_WHAT[it.w] + ')' : '');
    default:
      return '';
  }
}

/* ---------- the calendar file (RFC 5545) ---------- */
const icsText = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
/** Lines of at most 75 bytes, continued on the next with a space (counted in UTF-8, never splitting a letter). */
export function icsFold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = '',
    size = 0,
    limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (size + b > limit) {
      out.push(cur);
      cur = '';
      size = 0;
      limit = 74; // the space that starts a continued line counts
    }
    cur += ch;
    size += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}
/** A short, stable mark for an item, so a calendar app updates it in place rather than adding it twice. */
const mark = s => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
};

/**
 * The calendar file: what the app listed, and the calls booked from the coach's open times.
 * @param {{ items?: unknown, calls?: { id: string, at: number, mins: number, l?: string, n: string }[] }} data
 * @param {number} now milliseconds
 * @param {string} [appUrl] the web app's address, said in each event
 */
export function feedIcs(data, now, appUrl = '') {
  const items = feedClean(data && data.items, now);
  for (const c of (data && Array.isArray(data.calls) ? data.calls : []).slice(0, FEED_MAX)) {
    const n = feedName(c && c.n);
    if (!n || !Number.isFinite(c.at)) continue;
    items.push({ k: 'call', n, at: c.at, mins: Math.min(240, Math.max(5, +c.mins || 30)), l: feedText(c.l), id: String(c.id || '') });
  }
  const seen = new Set(),
    more = appUrl ? 'Open Ember Train to see more: ' + appUrl.replace(/\/+$/, '') : 'Open Ember Train to see more.',
    lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Ember Train//Coach calendar//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:Ember Train',
      'X-WR-CALDESC:Your calls\\, check-ins due and what you put off in Ember Train',
      'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
      'X-PUBLISHED-TTL:PT1H',
    ];
  for (const it of items) {
    const when = it.at != null ? 't' + it.at : 'd' + it.d,
      uid = (it.id ? 'slot-' + feedText(it.id, 60).replace(/[^\w-]/g, '') : it.k + '-' + when + '-' + mark(it.n + '|' + (it.l || '') + '|' + (it.w || ''))) + '@embertrain.com';
    if (seen.has(uid)) continue;
    seen.add(uid);
    lines.push('BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + stamp(now));
    if (it.at != null) {
      lines.push('DTSTART:' + stamp(it.at), 'DTEND:' + stamp(it.at + (it.mins || 30) * 60000));
    } else {
      lines.push('DTSTART;VALUE=DATE:' + it.d.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + addDays(it.d, 1).replace(/-/g, ''), 'TRANSP:TRANSPARENT');
    }
    lines.push('SUMMARY:' + icsText(feedTitle(it)), 'DESCRIPTION:' + icsText(more), 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(icsFold).join('\r\n') + '\r\n';
}
