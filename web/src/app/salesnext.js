// @ts-check
// Sales, the researched feature set (16 December 2026): the rules behind what keeps a follow-up moving and
// what a lead is emailed. The screens are in 08vz-salesnext.js, the database's side in
// supabase/migrations/20270208100000_sales_mail.sql.
//
// The rules that hold through all of it:
//   - nothing moves, is sent or is set without a press: a preset is offered and never chosen for the person
//   - Ember sends a lead only fixed words about their own enquiry or booking, by email, once the owner has
//     switched the lead's side on; everything else is words for the team to copy
//   - every sentence here was drafted for the owner and Cillian to check

/** How soon before its start a call can still be booked, in hours. */
export const SL_NOTICE_PICK = [2, 12, 24, 48];
/** How far ahead a call can be booked, in days. */
export const SL_AHEAD_PICK = [3, 7, 14, 30];
/** @param {number} h */
export const noticeWords = h =>
  h <= 0
    ? 'Right up to the time'
    : h % 24 === 0
      ? `${h / 24} ${h === 24 ? 'day' : 'days'} before`
      : `${h} ${h === 1 ? 'hour' : 'hours'} before`;
/** @param {number} d */
export const aheadWords = d => (d % 7 === 0 && d >= 14 ? `${d / 7} weeks` : `${d} ${d === 1 ? 'day' : 'days'}`);

export const SL_MAIL_WORDS = {
  what: 'A confirmation when a call is booked, a reminder the day before and an hour before, and a note if it moves or is cancelled. The words are Ember’s and the same for every coach: names, the time, where, and a link to move or cancel. Nothing else about them is in it.',
  on: 'Sent to anyone whose email is on their page.',
  off: 'Not sending yet: Ember switches these on together with the pages a lead can open. Until then you are given the words to send yourself.',
};

/**
 * What the lead's side waits on, for an Ember admin: each line says whether it is in place and who acts.
 * @param {{ pub?: boolean, email?: boolean, pages?: boolean, booking?: number, waiting?: number } | null} st
 *   from sales_admin_state()
 * @param {string} consentV the version of the wording a lead agrees to (LEAD_CONSENT.v)
 */
export function leadSideChecks(st, consentV) {
  st = st || {};
  const draft = /draft/i.test(String(consentV || '')) || !consentV;
  return [
    {
      k: 'consent',
      t: 'The wording a lead agrees to',
      ok: !draft,
      line: draft
        ? `Still a draft (${consentV || 'no version'}). Once it is approved its version changes in the code.`
        : `In use, version ${consentV}. A change of words is a change of version.`,
      who: 'The owner changes the words; a developer sets the version',
    },
    {
      k: 'privacy',
      t: 'The privacy notice’s paragraph on leads',
      ok: null,
      line: 'Written at privacy.html#leads. A solicitor has not read it yet, as far as Ember can tell from here.',
      who: 'The owner, with a solicitor',
    },
    {
      k: 'pub',
      t: 'The pages a lead can open, and booking emails',
      ok: !!st.pub,
      line: st.pub
        ? 'On: booking pages, enquiry forms and private links work for every coach who has opened theirs.'
        : 'Off for everyone. Coaches can set everything up; no page opens and no email about a booking is queued.',
      who: 'The owner, in SQL: ember_settings, sales_public',
    },
    {
      k: 'email',
      t: 'Email sending',
      ok: !!st.email,
      line: st.email
        ? 'On: the email service’s key, sender and webhook secret are in place.'
        : 'Off. Nothing is queued until the email service’s key, sender address and webhook secret are secrets of the Supabase project.',
      who: 'The owner adds the secrets',
    },
    {
      k: 'pages',
      t: 'Coaches’ public pages and their form',
      ok: !!st.pages,
      line: st.pages
        ? 'On. The form also needs the PAGE_KEY secret on the site’s Worker and the Supabase project, which Ember cannot check from here.'
        : 'Off. The form on a coach’s page also needs the PAGE_KEY secret on the site’s Worker and the Supabase project.',
      who: 'The owner',
    },
  ];
}
/** @param {{ booking?: number, waiting?: number } | null} st */
export const leadSideCounts = st =>
  `${Number((st && st.booking) || 0)} ${Number((st && st.booking) || 0) === 1 ? 'coach has' : 'coaches have'} switched their booking page on. ${Number((st && st.waiting) || 0)} ${Number((st && st.waiting) || 0) === 1 ? 'email' : 'emails'} about an enquiry or a booking ${Number((st && st.waiting) || 0) === 1 ? 'is' : 'are'} waiting to go.`;

/* ---------- the next touch ---------- */
/** The gaps a coach usually leaves between follow-ups, in days, until they set their own. */
export const SL_CADENCE0 = [1, 3, 7];
export const SL_TRIES0 = 3;
/**
 * How a workspace follows up: the days offered after something is logged, and how many messages go
 * unanswered before the last try.
 * @param {any} settings
 * @returns {{ days: number[], tries: number }}
 */
export function followSet(settings) {
  const f = (settings && settings.follow) || {},
    days = [
      ...new Set(
        (Array.isArray(f.days) ? f.days : [])
          .map(n => Math.round(Number(n)))
          .filter(n => Number.isFinite(n) && n >= 1 && n <= 60),
      ),
    ]
      .sort((a, b) => a - b)
      .slice(0, 4),
    tries = Math.round(Number(f.tries));
  return {
    days: days.length ? days : SL_CADENCE0.slice(),
    tries: Number.isFinite(tries) && tries >= 2 && tries <= 8 ? tries : SL_TRIES0,
  };
}
/** "1, 3, 7" as typed into the settings field. @param {string} text */
export const followDays = text => followSet({ follow: { days: String(text || '').split(/[^0-9]+/) } }).days;
/** @param {number} n */
export const nextWords = n =>
  n === 1 ? 'Tomorrow' : n === 7 ? 'In a week' : n % 7 === 0 ? `In ${n / 7} weeks` : `In ${n} days`;

/* ---------- messages with no reply ---------- */
const HEARD = new Set(['enquiry', 'applied', 'again', 'form_in', 'accepted']);
/** Whether an event of the timeline is the lead saying or doing something. @param {any} e */
export const fromThem = e =>
  !!e &&
  (HEARD.has(e.kind) ||
    (e.kind === 'talk' && e.body && e.body.dir === 'them') ||
    (['call', 'call_moved', 'call_off'].includes(e.kind) && e.body && e.body.by === 'lead') ||
    (e.kind === 'call_went' && e.body && e.body.outcome === 'showed'));
/**
 * How many messages the team has sent since the lead was last heard from, from the timeline as loaded.
 * @param {any[]} events
 */
export function triesSince(events) {
  const list = (events || []).slice().sort((a, b) => String(a.at).localeCompare(String(b.at)));
  let n = 0;
  for (const e of list) {
    if (fromThem(e)) n = 0;
    else if (e.kind === 'talk' && e.body && e.body.dir === 'us') n++;
  }
  return n;
}
/**
 * Where someone stands on the ladder of unanswered messages. Only for people still being worked with and no
 * call to come: '' nothing to say yet, 'last' the next message is the last try, 'done' the last try has gone.
 * @param {any} lead
 * @param {any[]} events
 * @param {any} settings
 * @param {boolean} [callAhead]
 * @returns {{ n: number, max: number, step: '' | 'last' | 'done' }}
 */
export function ladderOf(lead, events, settings, callAhead = false) {
  const max = followSet(settings).tries,
    n = triesSince(events),
    on = !!lead && ['new', 'working'].includes(lead.kind) && !callAhead;
  return { n, max, step: !on ? '' : n >= max ? 'done' : n === max - 1 ? 'last' : '' };
}
/** The closing message: the coach's own script named for it, else Ember's example. */
export const SL_LAST_SCRIPT = {
  id: 'e6',
  n: 'Last try',
  kind: 'working',
  t: 'Hi {first}, I have not heard back so I will leave it here and not keep messaging. If the time is ever right, just reply to this and we will pick it up. Wishing you well.',
};
/** @param {any[]} scripts */
export const lastScript = scripts =>
  (scripts || []).find(s => s && /last try|closing|close the loop|leave it here/i.test(String(s.n || ''))) ||
  SL_LAST_SCRIPT;

/* ---------- did they show ---------- */
/** Minutes past a call's start, with nothing said about it, before Ember asks. */
export const SHOW_ASK_MINS = 10;
/**
 * The calls to ask about now: started at least ten minutes ago, within the last day, not called off, nothing
 * said yet, and not put off with "Running late" until a later moment.
 * @param {any[]} calls
 * @param {number} now
 * @param {Record<string, number>} [late] call id -> the moment to ask again
 */
export function showAsks(calls, now, late = {}) {
  return (calls || [])
    .filter(c => {
      const at = new Date(c.at).getTime();
      return (
        !c.cancelledAt &&
        !c.outcome &&
        at + SHOW_ASK_MINS * 6e4 <= now &&
        at > now - 864e5 &&
        !(late[c.id] && late[c.id] > now)
      );
    })
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));
}
/** For how many days a call someone turned up to is still asked about. */
export const END_ASK_DAYS = 14;
/**
 * Calls someone turned up to with nothing said about how they ended, while they still stand where that call left
 * them: moved on by hand, nothing is asked. Newest first, one a person.
 * @param {any[]} calls
 * @param {any[]} leads
 * @param {number} now
 */
export function endAsks(calls, leads, now) {
  const stood = new Set((leads || []).filter(l => l && l.kind === 'showed').map(l => l.id)),
    had = new Set();
  return (calls || [])
    .filter(
      c =>
        !c.cancelledAt &&
        c.outcome === 'showed' &&
        !c.result &&
        stood.has(c.lead) &&
        new Date(c.at).getTime() > now - END_ASK_DAYS * 864e5,
    )
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .filter(c => !had.has(c.lead) && had.add(c.lead));
}
/**
 * Words to send after a missed call. The coach's own script for it stands; the link to book again is added
 * only when their booking page is open.
 * @param {string} first
 * @param {string} script with {first}
 * @param {string} [link]
 */
export function rebookWords(first, script, link = '') {
  const t = String(script || '')
    .replace(/\{first\}/g, first || 'there')
    .trim();
  return link ? `${t} You can pick a time here: ${link}` : t;
}

/** Time zones offered on a lead's page: where Irish and UK coaches' leads most often are. Any other the browser knows can be typed. */
export const SL_TZ_PICK = [
  'Europe/Dublin',
  'Europe/London',
  'Europe/Lisbon',
  'Europe/Madrid',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Athens',
  'Asia/Dubai',
  'Asia/Singapore',
  'Australia/Perth',
  'Australia/Sydney',
  'Pacific/Auckland',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'America/Vancouver',
];

/* ---------- a pasted chat, split into who said what ---------- */
export const SL_SPLIT_MAX = 40;
const CHAT_STAMP =
  /^‎?\[?\d{1,4}[./-]\d{1,2}[./-]\d{1,4},?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\s*(?:[ap]\.?m\.?)?\]?\s*(?:-\s*)?/i;
const CHAT_WHO = /^([^:\n]{1,30}):\s+(\S[\s\S]*)$/;
/**
 * A pasted conversation as the messages it holds, each marked theirs or yours, or null when it does not
 * read as a chat between two people one of whom is the lead. Nothing is guessed: a speaker is the lead only
 * by their first name, and "you" only by You or Me, or by being the one other speaker.
 * It reads what WhatsApp exports ("[15/12/2026, 14:03] Aoife: hi", "15/12/2026, 14:03 - Aoife: hi") and plain
 * "Aoife: hi" lines; a line with no speaker belongs to the message above it.
 * @param {string} text @param {{ first?: string }} [o]
 * @returns {{ parts: { dir: 'them' | 'us', t: string }[], them: number, us: number } | null}
 */
export function chatSplit(text, o = {}) {
  const first = String(o.first || '')
    .trim()
    .toLowerCase();
  if (!first) return null;
  /** @type {{ who: string, t: string }[]} */
  const msgs = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const stamped = CHAT_STAMP.test(line),
      m = line.replace(CHAT_STAMP, '').match(CHAT_WHO);
    // a web address or a time ("https://…", "at 10:30 works") is not a speaker
    if (m && !/\d/.test(m[1]) && !/^https?$/i.test(m[1].trim()) && m[1].trim().split(/\s+/).length <= 4)
      msgs.push({ who: m[1].trim(), t: m[2].trim() });
    else if (stamped)
      continue; // WhatsApp's own lines ("Messages are end-to-end encrypted")
    else if (msgs.length) msgs[msgs.length - 1].t += '\n' + line;
    else return null;
  }
  if (msgs.length < 2) return null;
  const names = [...new Set(msgs.map(x => x.who.toLowerCase()))];
  if (names.length !== 2) return null;
  const isThem = n => n === first || n.split(/\s+/)[0] === first,
    them = names.filter(isThem);
  if (them.length !== 1) return null;
  /** @type {{ dir: 'them' | 'us', t: string }[]} */
  const parts = [];
  for (const x of msgs) {
    const dir = isThem(x.who.toLowerCase()) ? 'them' : 'us',
      last = parts[parts.length - 1];
    if (last && last.dir === dir) last.t += '\n' + x.t;
    else parts.push({ dir, t: x.t });
  }
  if (parts.length < 2 || parts.length > SL_SPLIT_MAX) return null;
  for (const p of parts) p.t = p.t.slice(0, 4000);
  return { parts, them: parts.filter(p => p.dir === 'them').length, us: parts.filter(p => p.dir === 'us').length };
}

/**
 * The two people in a pasted or shared chat, as they are named in it, in the order they first speak; empty
 * when it does not read as a chat between exactly two people. Which of them is the lead is asked, never guessed.
 * @param {string} text @returns {string[]}
 */
export function chatWho(text) {
  /** @type {string[]} */
  const seen = [];
  let any = false;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.replace(CHAT_STAMP, '').match(CHAT_WHO);
    if (m && !/\d/.test(m[1]) && !/^https?$/i.test(m[1].trim()) && m[1].trim().split(/\s+/).length <= 4) {
      const who = m[1].trim();
      if (!seen.some(x => x.toLowerCase() === who.toLowerCase())) seen.push(who);
      any = true;
    } else if (!any && !CHAT_STAMP.test(line)) return [];
  }
  return seen.length === 2 ? seen : [];
}

/* ---------- the end of the day, made by counting ---------- */
/**
 * Whether the working day is over: past the hour the owner's working time ends, by the clock given.
 * @param {{ to?: string }} reply @param {string} hhmm the time now, "17:45"
 */
export const dayOver = (reply, hhmm) => {
  const to = /^\d{2}:\d{2}$/.test((reply && reply.to) || '') ? reply.to : '18:00';
  return /^\d{2}:\d{2}$/.test(hhmm || '') && hhmm >= to;
};
/**
 * The day in lines, from one row of sales_figures for today and what waits tomorrow. A line with nothing
 * behind it is left out; money only when the row carries it (the database leaves it out for a seat).
 * @param {Record<string, any> | null} x @param {{ tasks?: number, calls?: number, cash?: boolean, cur?: string, money?: (n: number) => string }} [o]
 * @returns {{ k: string, n: string, w: string }[]}
 */
export function dayLines(x, o = {}) {
  if (!x) return [];
  const n = k => Math.max(0, Math.round(Number(x[k]) || 0)),
    out = [],
    add = (k, v, one, many) => v > 0 && out.push({ k, n: String(v), w: v === 1 ? one : many });
  add('leads', n('leads'), 'new lead', 'new leads');
  if (n('leads') > 0)
    out.push({ k: 'replied', n: `${Math.min(n('replied'), n('leads'))} of ${n('leads')}`, w: 'answered' });
  add('booked', n('booked'), 'call booked', 'calls booked');
  add('showed', n('showed'), 'call held', 'calls held');
  add('noshow', n('noshow'), 'no show', 'no shows');
  add('won', n('won'), 'said yes', 'said yes');
  if (o.cash && x.collected != null && Number(x.collected) !== 0 && o.money)
    out.push({ k: 'cash', n: o.money(Number(x.collected)), w: 'collected' });
  return out;
}
/** What is left for tomorrow, in words; '' when nothing is. */
export const tomorrowWords = (tasks, calls) =>
  [
    tasks > 0 ? `${tasks} ${tasks === 1 ? 'follow-up' : 'follow-ups'}` : '',
    calls > 0 ? `${calls} ${calls === 1 ? 'call' : 'calls'}` : '',
  ]
    .filter(Boolean)
    .join(' and ');

/* ---------- the fit mark: counted by rules, never by Ember AI ---------- */
export const FIT_MAX = 3;
export const FIT_KINDS = ['pick', 'yn', 'num'];
export const FIT_WORDS = { strong: 'Strong fit', possible: 'Possible fit', unlikely: 'Unlikely fit' };
export const FIT_NOTE =
  'Counted from the answers you marked as a good fit. Only your team sees it, and nobody is hidden by it.';
export const FIT_NOTE_SOLO =
  'Counted from the answers you marked as a good fit. Only you see it, and nobody is hidden by it.';
const fitNum = v => (/^-?\d{1,7}(\.\d{1,2})?$/.test(String(v == null ? '' : v).trim()) ? Number(v) : null);
/**
 * What a good fit answers to one question, made safe against that question: a list question keeps choices it
 * still offers, a yes or no keeps one of them, a number keeps a range. Null when nothing is left to count.
 * @param {any} f @param {any} q
 */
export function fitRule(f, q) {
  if (!f || !q || !FIT_KINDS.includes(q.k)) return null;
  if (q.k === 'num') {
    const min = fitNum(f.min),
      max = fitNum(f.max);
    if (min == null && max == null) return null;
    if (min != null && max != null && min > max) return null;
    return { q: q.id, ...(min != null ? { min } : {}), ...(max != null ? { max } : {}) };
  }
  const all = q.k === 'yn' ? ['yes', 'no'] : q.o || [],
    ok = (Array.isArray(f.ok) ? f.ok : []).map(String).filter((o, i, a) => all.includes(o) && a.indexOf(o) === i);
  // every choice a good fit is no rule at all
  return ok.length && ok.length < all.length ? { q: q.id, ok } : null;
}
/**
 * The workspace's fit rules (settings.fit), three at most, each for a question it still asks.
 * @param {any} settings @param {any[]} qs the workspace's questions, already cleaned
 */
export function fitOf(settings, qs) {
  const seen = new Set();
  return (Array.isArray(settings && settings.fit) ? settings.fit : [])
    .map(f =>
      fitRule(
        f,
        (qs || []).find(q => f && q.id === f.q),
      ),
    )
    .filter(f => f && !seen.has(f.q) && seen.add(f.q))
    .slice(0, FIT_MAX);
}
/** What a rule asks for, in words: "Now or Within a month", "Yes", "500 or more", "1 to 3". */
export function fitWants(f, q) {
  if (!f) return '';
  if (q && q.k === 'num') {
    if (f.min != null && f.max != null) return f.min === f.max ? String(f.min) : `${f.min} to ${f.max}`;
    return f.min != null ? `${f.min} or more` : `${f.max} or less`;
  }
  return (f.ok || []).map(o => (q && q.k === 'yn' ? (o === 'yes' ? 'Yes' : 'No') : o)).join(' or ');
}
/**
 * Where one lead stands against the rules: Strong when every marked question is answered as a good fit,
 * Unlikely when none of those answered is, Possible between. Null when there are no rules or the lead has
 * answered none of the marked questions: no answer is never read as a poor fit.
 * @param {any} answers the lead's qualifying answers @param {any[]} rules @param {any[]} qs
 * @returns {{ k: 'strong' | 'possible' | 'unlikely', hit: number, of: number, rows: { q: string, a: string, wants: string, ok: boolean | null }[] } | null}
 */
export function fitMark(answers, rules, qs) {
  if (!rules || !rules.length) return null;
  const rows = [];
  let hit = 0,
    done = 0;
  for (const f of rules) {
    const q = (qs || []).find(x => x.id === f.q);
    if (!q) continue;
    const v = answers && answers[q.id] != null ? String(answers[q.id]).trim() : '';
    let ok = null;
    if (v) {
      if (q.k === 'num') {
        const n = fitNum(v);
        ok = n != null && (f.min == null || n >= f.min) && (f.max == null || n <= f.max);
      } else ok = (f.ok || []).includes(v);
      done++;
      if (ok) hit++;
    }
    rows.push({ q: q.q, a: v ? (q.k === 'yn' ? (v === 'yes' ? 'Yes' : 'No') : v) : '', wants: fitWants(f, q), ok });
  }
  if (!done) return null;
  return { k: hit === rows.length ? 'strong' : hit === 0 ? 'unlikely' : 'possible', hit, of: rows.length, rows };
}
/** For sorting: strong first, then possible, unlikely, and those with nothing to go on last. */
export const fitRank = m => (m ? { strong: 0, possible: 1, unlikely: 2 }[m.k] : 3);

/* ---------- referred by a client: the coach's own note, kept on their record of that client ---------- */
export const SL_REF_MAX = 60;
/**
 * Which client sent a lead, from the coach's own records ({ id: { refs: [lead ids] } }); '' when none.
 * @param {Record<string, any>} clients @param {string} lead
 */
export const slRefOf = (clients, lead) =>
  Object.keys(clients || {}).find(
    id => Array.isArray(clients[id] && clients[id].refs) && clients[id].refs.includes(lead),
  ) || '';
/**
 * Say which client sent a lead, or with no client that nobody did. A lead is one client's at most.
 * @param {Record<string, any>} clients @param {string} lead @param {string} client @returns {boolean} whether anything changed
 */
export function slRefPut(clients, lead, client) {
  if (!clients || !lead) return false;
  const was = slRefOf(clients, lead);
  if (client && !clients[client]) client = '';
  if (was === (client || '')) return false;
  if (was) {
    clients[was].refs = clients[was].refs.filter(x => x !== lead);
    if (!clients[was].refs.length) delete clients[was].refs;
  }
  if (client) clients[client].refs = [...(clients[client].refs || []), lead].slice(-SL_REF_MAX);
  return true;
}
/**
 * Forget leads that are no longer in the pipeline (deleted, or joined to another).
 * @param {Record<string, any>} clients @param {string[]} leads every lead there is @returns {boolean} whether anything changed
 */
export function slRefPrune(clients, leads) {
  const live = new Set(leads || []);
  let changed = false;
  for (const c of Object.values(clients || {})) {
    if (!c || !Array.isArray(c.refs)) continue;
    const keep = c.refs.filter(x => live.has(x));
    if (keep.length !== c.refs.length) {
      changed = true;
      if (keep.length) c.refs = keep;
      else delete c.refs;
    }
  }
  return changed;
}
export const slRefWords = n => (n > 0 ? `Sent you ${n} ${n === 1 ? 'person' : 'people'}` : '');
