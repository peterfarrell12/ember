// @ts-check
// Sales: the rules for leads and the pipeline, so they can be tested on their own. The screens are in
// 08vy-sales.js and 08vy-saleslead.js and the database's side in supabase/migrations/20270102100000_sales.sql.
//
// A lead is someone who asked about coaching and has not agreed to anything. A workspace is its owner (a
// coach working alone owns their own); a setter or a closer holds a seat in it. A stage has a name the owner
// may change and one of eight fixed kinds, and every figure is counted from the kind, so a rename never
// moves a number. Nothing here reads anything: it is handed what the sales_* functions gave. `salesLocal`
// answers as those functions do from a list kept in memory, for the sample pipeline (made on the device,
// marked Sample, sent to nobody and never counted) and for the browser test.

import {
  callsOf,
  openTimes,
  callFree,
  zoneParts,
  plusDay,
  formClean,
  linkOk,
  slTzOk,
  quickType,
} from './salescalls.js';
import { closeLocal, slObjWords, slResultWords } from './salesclose.js';
import { figuresLocal } from './salesreport.js';

/** The eight kinds a stage can be, in the order a person travels. The database checks the same list. */
export const SL_KINDS = /** @type {const} */ ([
  'new',
  'working',
  'booked',
  'showed',
  'offer',
  'won',
  'lost',
  'nurture',
]);
/** Kinds in which a lead is still being worked. */
export const SL_OPEN = ['new', 'working', 'booked', 'showed', 'offer'];
/** What each kind means, said under a column and in Settings. */
export const SL_KIND_WORDS = {
  new: 'Asked, not yet answered',
  working: 'In conversation',
  booked: 'A call is booked',
  showed: 'Turned up to the call',
  offer: 'Has your offer',
  won: 'Said yes',
  lost: 'Not going ahead',
  nurture: 'Not now: come back on a day',
};
/** Ember's seven stages for someone working alone, as sales_default_stages() in the database. */
export const SL_STAGES = [
  { k: 'new', n: 'New', kind: 'new' },
  { k: 'talk', n: 'Talking', kind: 'working' },
  { k: 'booked', n: 'Call booked', kind: 'booked' },
  { k: 'showed', n: 'Showed', kind: 'showed' },
  { k: 'won', n: 'Won', kind: 'won' },
  { k: 'lost', n: 'Lost', kind: 'lost' },
  { k: 'later', n: 'Not now', kind: 'nurture' },
];
/** Nine for a team: qualifying and the offer get a stage of their own. */
export const SL_STAGES_TEAM = [
  { k: 'new', n: 'New', kind: 'new' },
  { k: 'talk', n: 'Talking', kind: 'working' },
  { k: 'qual', n: 'Qualified', kind: 'working' },
  { k: 'booked', n: 'Call booked', kind: 'booked' },
  { k: 'showed', n: 'Showed', kind: 'showed' },
  { k: 'offer', n: 'Offer made', kind: 'offer' },
  { k: 'won', n: 'Won', kind: 'won' },
  { k: 'lost', n: 'Lost', kind: 'lost' },
  { k: 'later', n: 'Not now', kind: 'nurture' },
];
export const SL_STAGE_MAX = 12;

/**
 * The owner's stages with the two a team adds, Qualified and Offer made, each put where it belongs: Qualified
 * after the last stage for people being worked with, Offer made after Showed. Every stage the owner has keeps
 * its key, name and place, so nobody moves and no figure changes. Null when there is nothing to add or no room.
 * @param {{ k: string, n: string, kind: string }[]} stages
 * @returns {{ k: string, n: string, kind: string }[] | null} */
export function teamStages(stages) {
  const out = (stages || []).map(s => ({ ...s })),
    has = k => out.some(s => s.k === k),
    pick = k => /** @type {{ k: string, n: string, kind: string }} */ (SL_STAGES_TEAM.find(s => s.k === k)),
    after = (kind, st) => {
      let i = -1;
      out.forEach((s, j) => {
        if (s.kind === kind) i = j;
      });
      out.splice(i < 0 ? out.length : i + 1, 0, { ...st });
    };
  let added = 0;
  if (!has('qual') && out.filter(s => s.kind === 'working').length === 1) {
    after('working', pick('qual'));
    added++;
  }
  if (!has('offer') && !out.some(s => s.kind === 'offer')) {
    after('showed', pick('offer'));
    added++;
  }
  if (!added || out.length > SL_STAGE_MAX || stagesWrong(out)) return null;
  return out;
}

/**
 * @typedef {{ k: string, n: string, kind: string }} Stage
 * @typedef {Record<string, any>} Lead a lead as sales_lead_json gives it
 * @typedef {{ id: string, what: string, due: string, tm?: string, who?: string | null, doneAt?: string | null }} Task
 */

/**
 * Stages are sound when each has a short key and a name, the six kinds the figures need appear exactly once,
 * "working" one to four times and "offer" at most once. The database's sales_stages_ok says the same.
 * @param {unknown} list
 * @returns {string} '' when sound, else what is wrong, in words
 */
export function stagesWrong(list) {
  if (!Array.isArray(list) || !list.length) return 'There are no stages.';
  if (list.length > SL_STAGE_MAX) return 'A pipeline can have up to ' + SL_STAGE_MAX + ' stages.';
  const keys = new Set();
  for (const s of list) {
    if (!s || !/^[a-z0-9]{1,16}$/.test(String(s.k || ''))) return 'A stage has no key.';
    const n = String(s.n || '').trim();
    if (!n) return 'Give every stage a name.';
    if (n.length > 24) return 'A stage’s name can be up to 24 letters.';
    if (!SL_KINDS.includes(s.kind)) return 'A stage has no kind.';
    if (keys.has(s.k)) return 'Two stages share a key.';
    keys.add(s.k);
  }
  const count = kind => list.filter(s => s.kind === kind).length;
  for (const kind of ['new', 'booked', 'showed', 'won', 'lost', 'nurture'])
    if (count(kind) !== 1) return 'There must be exactly one stage for “' + SL_KIND_WORDS[kind] + '”.';
  if (count('working') < 1) return 'Keep at least one stage for people you are talking to.';
  if (count('working') > 4) return 'Up to four stages can be for people you are talking to.';
  if (count('offer') > 1) return 'Only one stage can be the offer.';
  return '';
}
/** @param {Stage[]} stages @param {string} k */
export const stageOf = (stages, k) => (stages || []).find(s => s.k === k) || null;
/** The first stage of a kind. @param {Stage[]} stages @param {string} kind */
export const stageForKind = (stages, kind) => (stages || []).find(s => s.kind === kind) || null;
/** A key for a new stage that no stage has yet. @param {Stage[]} stages */
export function stageKey(stages) {
  for (let i = 1; i < 99; i++) if (!stages.some(s => s.k === 's' + i)) return 's' + i;
  return 's' + Date.now().toString(36).slice(-6);
}
/**
 * What a move to a stage must be told before it goes: Lost a reason, Not now a day, Won a figure (optional).
 * @param {string} kind
 * @returns {'' | 'why' | 'back' | 'value'}
 */
export const moveNeeds = kind =>
  kind === 'lost' ? 'why' : kind === 'nurture' ? 'back' : kind === 'won' ? 'value' : '';

/** Why someone did not go ahead: a fixed list, so the reasons can be counted. */
export const SL_LOST = [
  ['price', 'The price'],
  ['timing', 'Not the right time'],
  ['quiet', 'Went quiet'],
  ['fit', 'Not a fit'],
  ['else', 'Chose someone else'],
  ['partner', 'Needs to ask someone'],
  ['declined', 'You turned them down'],
  ['before', 'Before Sales was here'],
  ['other', 'Something else'],
];
export const lostWords = k => (SL_LOST.find(x => x[0] === k) || ['', ''])[1];

/** Where a lead came from: a fixed list. The words a coach's page already used are kept. */
export const SL_SRC = [
  ['ig', 'Instagram'],
  ['tt', 'TikTok'],
  ['fb', 'Facebook'],
  ['yt', 'YouTube'],
  ['wa', 'WhatsApp'],
  ['dm', 'A direct message'],
  ['ref', 'A referral'],
  ['friend', 'A friend or client'],
  ['gym', 'At the gym'],
  ['search', 'A search online'],
  ['social', 'Social media'],
  ['event', 'An event'],
  ['ad', 'An advert'],
  ['qr', 'Your QR code'],
  ['story', 'A story'],
  ['post', 'A post'],
  ['bio', 'The link in your bio'],
  ['li', 'LinkedIn'],
  ['email', 'An email'],
  ['partner', 'A partner'],
  ['client', 'A client'],
  ['page', 'Your page'],
  ['download', 'A download from your page'],
  ['book', 'Your booking page'],
  ['form', 'Your enquiry form'],
  ['stripe', 'Paid through your Stripe link'],
  ['x', 'X'],
  ['other', 'Somewhere else'],
];
export const srcWords = k => (SL_SRC.find(x => x[0] === k) || ['', ''])[1];
/** Sources offered when adding someone by hand (the page's own marks are set by the page). */
export const SL_SRC_PICK = SL_SRC.filter(
  x => !['qr', 'story', 'post', 'bio', 'social', 'page', 'download', 'book', 'form', 'stripe'].includes(x[0]),
);

/** How a conversation was had. */
export const SL_CH = [
  ['ig', 'Instagram'],
  ['wa', 'WhatsApp'],
  ['phone', 'A phone call'],
  ['sms', 'A text'],
  ['email', 'Email'],
  ['person', 'In person'],
  ['other', 'Somewhere else'],
];
export const chWords = k => (SL_CH.find(x => x[0] === k) || ['', ''])[1];

/* ---------- a lead ---------- */
/** @param {Lead} l */
export const leadName = l => [l.first, l.last].filter(Boolean).join(' ').trim() || 'Someone';
/** A phone number as digits with its country, so two ways of writing one number match (Irish by default). */
export function phoneKey(p) {
  let d = String(p || '').replace(/[^0-9+]/g, '');
  if (!d) return '';
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = '353' + d.slice(1);
  return d.length >= 7 ? d : '';
}
/** An Instagram name without the @ or the address round it, in small letters. */
export function igKey(s) {
  let v = String(s || '')
    .trim()
    .toLowerCase();
  v = v.replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/[/?#].*$/, '');
  v = v.replace(/^@+/, '');
  return /^[a-z0-9._]{1,30}$/.test(v) ? v : '';
}
export const emailOk = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || '').trim());

/**
 * What a form for a lead holds, made clean; `why` says what stops it being saved.
 * @param {Record<string, any>} f
 */
export function leadClean(f) {
  const t = (v, n) =>
    String(v == null ? '' : v)
      .trim()
      .slice(0, n);
  const out = {
    first: t(f.first, 40),
    last: t(f.last, 40),
    email: t(f.email, 120).toLowerCase(),
    phone: t(f.phone, 24).replace(/[^0-9+ ]/g, ''),
    ig: igKey(f.ig),
    contact: t(f.contact, 80),
    src: SL_SRC.some(x => x[0] === f.src) ? f.src : '',
    value: /^\d+(\.\d{1,2})?$/.test(t(f.value, 12)) ? t(f.value, 12) : '',
    note: t(f.note, 2000),
    tags: tagsClean(f.tags),
  };
  let why = '';
  if (!out.first) why = 'Add their first name.';
  else if (out.email && !emailOk(out.email)) why = 'That email address does not look right.';
  else if (t(f.ig, 80) && !out.ig) why = 'That Instagram name does not look right.';
  else if (t(f.value, 12) && !out.value) why = 'Write what they might be worth as a number, such as 1200.';
  return { lead: out, why };
}
/** Up to eight short tags, no two the same. @param {unknown} v a list, or words with commas between */
export function tagsClean(v) {
  const list = Array.isArray(v) ? v : String(v || '').split(',');
  const out = [];
  for (const x of list) {
    const s = String(x || '')
      .trim()
      .slice(0, 24);
    if (s && !out.some(o => o.toLowerCase() === s.toLowerCase())) out.push(s);
    if (out.length === 8) break;
  }
  return out;
}

/**
 * The lead already there for this person: the same email, the same phone or the same Instagram name.
 * @param {Lead[]} leads @param {{ email?: string, phone?: string, ig?: string }} who @param {string} [not]
 */
export function sameLead(leads, who, not) {
  const e = String(who.email || '')
      .trim()
      .toLowerCase(),
    p = phoneKey(who.phone),
    g = igKey(who.ig);
  if (!e && !p && !g) return null;
  return (
    (leads || []).find(
      l =>
        l.id !== not &&
        ((e && String(l.email || '').toLowerCase() === e) ||
          (p && phoneKey(l.phone) === p) ||
          (g && igKey(l.ig) === g)),
    ) || null
  );
}

/* ---------- search and filters ---------- */
const fold = s =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
/**
 * Leads matching what was typed: every word must be in the name, email, phone, Instagram name, how to reach
 * them, a tag or the last line. A number typed with spaces still finds its phone.
 * @param {Lead[]} leads @param {string} q
 */
export function leadSearch(leads, q) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return leads || [];
  /* 086 000 0104 typed finds +353 86 000 0104 kept: the leading nought is the country's, not the number's */
  const digits = String(q || '')
    .replace(/\D/g, '')
    .replace(/^0+/, '');
  return (leads || []).filter(l => {
    const hay = fold(
      [leadName(l), l.email, l.ig, l.handle, l.contact, (l.tags || []).join(' '), l.lastLine, l.pin].join(' '),
    );
    if (words.every(w => hay.includes(w))) return true;
    return (
      digits.length >= 4 &&
      String(l.phone || '')
        .replace(/\D/g, '')
        .includes(digits)
    );
  });
}
/** The day of a moment, as YYYY-MM-DD in local time. @param {string | number | Date} at */
export function leadDay(at) {
  const d = new Date(at);
  if (isNaN(d.getTime())) return '';
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
/**
 * A list's filter as a group for Marketing's email ("Email this group"): only the choices a group can
 * hold (a stage, a source, one of the coach's tags), and '' when the filter has nothing a group can keep.
 * It is the choices, never the people: the database counts the group again when a campaign goes.
 * @param {{ stage?: string, src?: string, tag?: string }} f
 */
export function filterAud(f) {
  const x = f || {},
    a = {
      who: 'lead',
      ...(x.stage ? { stages: [x.stage] } : {}),
      ...(x.src && x.src !== 'none' ? { src: [x.src] } : {}),
      ...(x.tag ? { tags: [x.tag] } : {}),
    };
  return a.stages || a.src || a.tags ? a : null;
}
/**
 * @param {Lead[]} leads
 * @param {{ stage?: string, kind?: string, src?: string, who?: string, from?: string, to?: string, tag?: string, link?: string,
 *   open?: boolean, quiet?: boolean, q?: string }} f who: a person's id, or 'none' for nobody's
 * @param {{ now?: number, quietDays?: number }} [opts]
 */
export function leadFilter(leads, f = {}, opts = {}) {
  let out = leadSearch(leads, f.q || '');
  out = out.filter(l => {
    if (f.stage && l.stage !== f.stage) return false;
    if (f.kind && l.kind !== f.kind) return false;
    if (f.src && (f.src === 'none' ? l.src : l.src !== f.src)) return false;
    if (f.who && (f.who === 'none' ? l.setter || l.closer : l.setter !== f.who && l.closer !== f.who)) return false;
    if (f.tag && !(l.tags || []).some(t => t.toLowerCase() === f.tag.toLowerCase())) return false;
    // the tracked link they came in on (Marketing's sources report opens the list by it)
    if (f.link && ![f.link].flat().some(x => String(x).toLowerCase() === String(l.tag || '').toLowerCase()))
      return false;
    if (f.open && !SL_OPEN.includes(l.kind)) return false;
    const day = leadDay(l.at);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    if (f.quiet && !isQuiet(l, opts.now || Date.now(), opts.quietDays)) return false;
    return true;
  });
  return out;
}
/** The filters in words, for the line that says what a list is showing. */
export function filterWords(f, ctx = {}) {
  const out = [];
  if (f.stage) out.push((stageOf(ctx.stages || [], f.stage) || { n: f.stage }).n);
  if (f.kind) out.push(SL_KIND_WORDS[f.kind] || f.kind);
  if (f.src) out.push(f.src === 'none' ? 'No source' : 'From ' + (srcWords(f.src) || f.src));
  if (f.who) out.push(f.who === 'none' ? 'Nobody’s yet' : (ctx.names && ctx.names[f.who]) || 'One person’s');
  if (f.tag) out.push('Tagged ' + f.tag);
  if (Array.isArray(f.link)) out.push('Through ' + (f.linkName || 'your links'));
  else if (f.link) out.push('Through the link ' + ((ctx.links && ctx.links[f.link]) || f.linkName || f.link));
  if (f.quiet) out.push('Going quiet');
  if (f.open) out.push('Still open');
  if (f.from || f.to) out.push('Came in ' + [f.from, f.to].filter(Boolean).join(' to '));
  return out;
}

/* ---------- going quiet ---------- */
export const SL_QUIET_DAYS = 3;
/**
 * Whole days since anything was said, noted or moved (or since they came in, if nothing has been).
 * @param {Lead} l @param {number} now
 */
export function leadQuiet(l, now) {
  const from = Math.max(...[l.lastAt, l.stageAt, l.at].map(x => new Date(x || 0).getTime() || 0));
  return Math.max(0, Math.floor((now - from) / 864e5));
}
/**
 * Going quiet: still open, nothing said or moved for so many days, and no task set for today or later.
 * Someone with a call booked is waiting for the call, not going quiet.
 * @param {Lead} l @param {number} now @param {number} [days]
 */
export function isQuiet(l, now, days = SL_QUIET_DAYS) {
  if (!['new', 'working', 'showed', 'offer'].includes(l.kind)) return false;
  if (l.next && l.next.due >= leadDay(now)) return false;
  return leadQuiet(l, now) >= (days > 0 ? days : SL_QUIET_DAYS);
}

/* ---------- the board ---------- */
/**
 * One column a stage, in the owner's order. In each: a follow-up due first, then whoever is waiting on an
 * answer longest, then the newest. Won and Lost keep only the last 30 days on the board (the list
 * has everyone), and say how many more there are.
 * @param {Stage[]} stages @param {Lead[]} leads @param {{ now?: number, quietDays?: number }} [opts]
 */
export function boardCols(stages, leads, opts = {}) {
  const now = opts.now || Date.now(),
    today = leadDay(now);
  const rank = l =>
    l.next && l.next.due <= today ? 0 : l.kind === 'new' && !l.firstTouch ? 1 : l.lastDir === 'them' ? 2 : 3;
  const when = l => new Date(l.lastAt || l.stageAt || l.at).getTime() || 0;
  return (stages || []).map(s => {
    let rows = (leads || []).filter(l => l.stage === s.k);
    const closed = s.kind === 'won' || s.kind === 'lost';
    let more = 0;
    if (closed) {
      const keep = rows.filter(l => now - (new Date(l.stageAt || l.at).getTime() || 0) < 30 * 864e5);
      more = rows.length - keep.length;
      rows = keep;
    }
    rows.sort((a, b) => rank(a) - rank(b) || (rank(a) < 3 ? when(a) - when(b) : when(b) - when(a)));
    const value = rows.reduce((n, l) => n + (Number(l.value) || 0), 0);
    return { ...s, rows, more, value, closed, total: rows.length + more };
  });
}
/** A lead's card in three facts the board and the list both read. @param {Lead} l @param {number} now */
export function cardFacts(l, now, quietDays) {
  const today = leadDay(now),
    due = !!(l.next && l.next.due <= today),
    late = !!(l.next && l.next.due < today);
  return {
    due,
    late,
    fresh: l.kind === 'new' && !l.firstTouch,
    waiting: l.lastDir === 'them' && SL_OPEN.includes(l.kind),
    quiet: isQuiet(l, now, quietDays),
    back: l.kind === 'nurture' && !!l.backOn && l.backOn <= today,
  };
}

/* ---------- Today: the setter's day ---------- */
/**
 * What to do today, in the order to do it: new people to answer, follow-ups due, people waiting on an
 * answer, people going quiet, people to come back to. A lead is in the first group it belongs to.
 * @param {Lead[]} leads @param {{ now?: number, me?: string, mine?: boolean, quietDays?: number }} [opts]
 *   mine: only what is this person's (their leads, and tasks set for them)
 */
export function todayGroups(leads, opts = {}) {
  const now = opts.now || Date.now(),
    today = leadDay(now),
    me = opts.me || '';
  const groups = { fresh: [], due: [], waiting: [], quiet: [], back: [] };
  for (const l of leads || []) {
    if (opts.mine && me) {
      const taskMine = l.next && l.next.who === me;
      if (l.setter !== me && l.closer !== me && !taskMine && (l.setter || l.closer)) continue;
    }
    const f = cardFacts(l, now, opts.quietDays);
    if (f.back) groups.back.push(l);
    else if (!SL_OPEN.includes(l.kind)) continue;
    else if (f.fresh) groups.fresh.push(l);
    else if (f.due) groups.due.push(l);
    else if (f.waiting && !(l.next && l.next.due > today)) groups.waiting.push(l);
    else if (f.quiet) groups.quiet.push(l);
  }
  const oldest = (a, b) => (new Date(a.lastAt || a.at).getTime() || 0) - (new Date(b.lastAt || b.at).getTime() || 0);
  groups.fresh.sort((a, b) => (new Date(a.at).getTime() || 0) - (new Date(b.at).getTime() || 0));
  groups.due.sort((a, b) => (a.next.due + (a.next.tm || '')).localeCompare(b.next.due + (b.next.tm || '')));
  groups.waiting.sort(oldest);
  groups.quiet.sort(oldest);
  groups.back.sort((a, b) => String(a.backOn).localeCompare(String(b.backOn)));
  return groups;
}
export const SL_TODAY = [
  ['fresh', 'New: answer first', 'People who asked and have not heard from you'],
  ['due', 'Follow-ups due', 'What you said you would do, today or before'],
  ['waiting', 'Waiting on you', 'They wrote last'],
  ['quiet', 'Going quiet', 'Nothing said for a few days and nothing planned'],
  ['back', 'Come back to them', 'You said not now, until today'],
];
/** How many leads wait on this person: the count on the side bar. */
export function waitingCount(leads, opts = {}) {
  const g = todayGroups(leads, { ...opts, mine: true });
  return g.fresh.length + g.due.length + g.back.length;
}
/**
 * The day in one line, counted. `calls` is how many calls are waiting to hear how they went.
 * @param {any} groups
 * @param {number} [calls]
 */
export function todayLine(groups, calls = 0) {
  const n = k => groups[k].length,
    parts = [];
  if (calls) parts.push(calls + (calls === 1 ? ' call to say how it went' : ' calls to say how they went'));
  if (n('fresh')) parts.push(n('fresh') + ' new to answer');
  if (n('due')) parts.push(n('due') + (n('due') === 1 ? ' follow-up due' : ' follow-ups due'));
  if (n('waiting')) parts.push(n('waiting') + ' waiting on you');
  if (n('quiet')) parts.push(n('quiet') + ' going quiet');
  if (n('back')) parts.push(n('back') + ' to come back to');
  return parts.length ? parts.join(', ') + '.' : 'Nothing is waiting on you. A good moment to start a conversation.';
}

/* ---------- reaching someone, and scripts ---------- */
/**
 * The ways to open a conversation with a lead in the app it happens in. Ember sends nothing: each is a link
 * that opens the other app, with the words ready where that app allows it.
 * @param {Lead} l @param {string} [words]
 * @returns {{ ch: string, label: string, href: string, copy?: boolean }[]}
 */
export function openChat(l, words = '') {
  const out = [],
    t = encodeURIComponent(words || ''),
    p = phoneKey(l.phone);
  // Instagram's message link takes no words, so they are copied first
  if (igKey(l.ig)) out.push({ ch: 'ig', label: 'Instagram', href: 'https://ig.me/m/' + igKey(l.ig), copy: !!words });
  if (p) out.push({ ch: 'wa', label: 'WhatsApp', href: 'https://wa.me/' + p + (t ? '?text=' + t : '') });
  if (p) out.push({ ch: 'phone', label: 'Call', href: 'tel:+' + p });
  if (p) out.push({ ch: 'sms', label: 'Text', href: 'sms:+' + p + (t ? '?&body=' + t : '') });
  if (emailOk(l.email)) out.push({ ch: 'email', label: 'Email', href: 'mailto:' + l.email + (t ? '?body=' + t : '') });
  return out;
}
/**
 * A script with its blanks filled: {first}, {name}, {coach}. A blank with nothing to fill it is left out
 * with the space before it, never left as a blank.
 * @param {string} text @param {{ first?: string, last?: string }} lead @param {{ coach?: string }} [me]
 */
export function scriptFill(text, lead, me = {}) {
  const vals = { first: lead.first || '', name: leadName(lead), coach: me.coach || '' };
  return String(text || '')
    .replace(/\s?\{(first|name|coach)\}/g, (m, k) => (vals[k] ? m.replace('{' + k + '}', vals[k]) : ''))
    .replace(/[ \t]+([,.!?])/g, '$1')
    .trim();
}
/** Scripts to start from. Written by hand as examples for a coach to make their own; Ember AI is not asked. */
export const SL_SCRIPTS = [
  {
    id: 'e1',
    n: 'First reply',
    kind: 'new',
    t: 'Hi {first}, thanks for getting in touch. What made you reach out now, and what would you most like to change over the next three months?',
  },
  {
    id: 'e2',
    n: 'Offer a call',
    kind: 'working',
    t: 'That makes sense, {first}. The best next step is a short call so I can understand where you are and tell you honestly whether I can help. Would a morning or an evening suit you this week?',
  },
  {
    id: 'e3',
    n: 'Gone quiet',
    kind: 'working',
    t: 'Hi {first}, no pressure at all. I just did not want to leave you without an answer. Is this still something you want to look at, or is now not the time?',
  },
  {
    id: 'e4',
    n: 'After a missed call',
    kind: 'booked',
    t: 'Hi {first}, sorry we missed each other today. These things happen. Would you like to pick another time?',
  },
  {
    id: 'e5',
    n: 'Coming back, as promised',
    kind: 'nurture',
    t: 'Hi {first}, you asked me to check back in around now. How are things, and is it a better time to look at coaching?',
  },
];
/** A coach's scripts: their own, or Ember's examples until they have any. @param {any} settings */
export function scriptsOf(settings) {
  const own = settings && Array.isArray(settings.scripts) ? settings.scripts : null;
  return own ? own.filter(s => s && s.n && s.t) : SL_SCRIPTS;
}
export const SL_SCRIPT_MAX = 30;

/* ---------- the timeline ---------- */
/* a day kept as 2026-12-16, said as Wed 16 Dec */
/* a moment in a few words, in a reader's time zone: "Thu 17 Dec, 10:00" */
const whenShort = (at, tz) => {
  const p = zoneParts(at, tz || 'Europe/Dublin');
  return dayShort(p.date) + ', ' + p.tm;
};
const dayShort = d => {
  const x = new Date(String(d) + 'T12:00:00');
  return isNaN(x.getTime())
    ? String(d)
    : x.toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short' });
};
/**
 * One line of a lead's history in words.
 * @param {{ kind: string, body?: Record<string, any>, by?: string | null }} e
 * @param {{ stages?: Stage[], names?: Record<string, string>, me?: string, tz?: string }} [ctx]
 * @returns {{ head: string, text: string, tone: string }}
 */
export function eventWords(e, ctx = {}) {
  const b = e.body || {},
    who = e.by ? (e.by === ctx.me ? 'You' : (ctx.names && ctx.names[e.by]) || 'Someone on the team') : 'Ember',
    stage = k => (stageOf(ctx.stages || [], k) || { n: k || '' }).n,
    name = id => (id ? (id === ctx.me ? 'you' : (ctx.names && ctx.names[id]) || 'someone on the team') : 'nobody');
  switch (e.kind) {
    case 'created':
      return {
        head:
          b.how === 'page'
            ? 'Applied from your page'
            : b.how === 'book'
              ? 'Booked a call from your booking page'
              : b.how === 'enquire'
                ? 'Asked from your enquiry form'
                : b.how === 'carried'
                  ? 'Carried over from your enquiries'
                  : b.how === 'import'
                    ? 'Brought in from a file'
                    : b.how === 'stripe'
                      ? 'Paid through your Stripe link'
                      : who + ' added them',
        text: b.src ? 'From ' + (srcWords(b.src) || b.src).replace(/^(A|An|The|Your) /, m => m.toLowerCase()) : '',
        tone: 'sys',
      };
    case 'applied':
      return { head: 'What they wrote', text: b.t || '', tone: 'them' };
    case 'merged':
      return { head: who + ' joined another entry to this one', text: b.n ? 'It was under ' + b.n : '', tone: 'sys' };
    case 'again':
      return {
        head: 'Got in touch again',
        text: [b.src ? 'From ' + (srcWords(b.src) || b.src) : '', b.t || ''].filter(Boolean).join(': '),
        tone: 'sys',
      };
    case 'note':
      return { head: who + ' wrote a note', text: b.t || '', tone: 'note' };
    case 'talk': {
      const ch = chWords(b.ch).replace(/^(A|An|In) /, m => m.toLowerCase());
      return {
        head:
          (b.dir === 'them' ? 'They said' : who + ' said') +
          (ch && b.ch !== 'other' ? ', ' + (/^(a|an|in) /.test(ch) ? ch : 'on ' + ch) : ''),
        text: b.t || '',
        tone: b.dir === 'them' ? 'them' : 'us',
      };
    }
    case 'stage':
      return {
        head: (e.by ? who + ' moved them' : 'Moved') + ' to ' + stage(b.to),
        text: [
          b.why ? lostWords(b.why) || b.why : '',
          b.back ? 'Come back on ' + b.back : '',
          b.how === 'stripe' ? 'When they paid through your Stripe link' : '',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'sys',
      };
    case 'owner':
      return {
        head: who + (b.handed ? ' handed their leads on' : ' changed who looks after them'),
        text: 'Setter: ' + name(b.setter) + '. Closer: ' + name(b.closer) + '.',
        tone: 'sys',
      };
    case 'edit':
      return {
        head: who + ' changed their details',
        text: Array.isArray(b.f) ? b.f.join(', ') : '',
        tone: 'sys',
      };
    case 'src':
      return { head: 'Also came from ' + (srcWords(b.src) || b.src || 'somewhere else'), text: '', tone: 'sys' };
    case 'task':
      return {
        head: who + ' set a follow-up',
        text: (b.what || '') + (b.due ? ' · for ' + dayShort(b.due) : ''),
        tone: 'sys',
      };
    case 'task_moved':
      return {
        head: who + ' moved a follow-up',
        text: (b.what || '') + (b.due ? ' · now ' + dayShort(b.due) : '') + (b.why ? ' · ' + b.why : ''),
        tone: 'sys',
      };
    case 'task_done':
      return { head: who + ' did a follow-up', text: b.what || '', tone: 'sys' };
    case 'invited':
      return { head: who + ' invited them to Ember', text: '', tone: 'sys' };
    case 'call':
      return {
        head: (b.by === 'lead' ? 'They booked' : who + ' booked') + ' a call',
        text: [b.n || '', b.at ? whenShort(b.at, ctx.tz) : ''].filter(Boolean).join(' · '),
        tone: b.by === 'lead' ? 'them' : 'sys',
      };
    case 'call_moved':
      return {
        head: (b.by === 'lead' ? 'They moved' : who + ' moved') + ' the call',
        text: [b.n || '', b.at ? 'now ' + whenShort(b.at, ctx.tz) : ''].filter(Boolean).join(' · '),
        tone: b.by === 'lead' ? 'them' : 'sys',
      };
    case 'call_off':
      return {
        head: (b.by === 'lead' ? 'They cancelled' : who + ' cancelled') + ' the call',
        text: [b.n || '', b.at ? 'was ' + whenShort(b.at, ctx.tz) : '', b.why || ''].filter(Boolean).join(' · '),
        tone: b.by === 'lead' ? 'them' : 'sys',
      };
    case 'call_went':
      return {
        head:
          b.outcome === 'showed'
            ? 'They showed for the call'
            : b.outcome === 'no_show'
              ? 'They did not show for the call'
              : who + ' took back how the call went',
        text: [b.n || '', b.at ? whenShort(b.at, ctx.tz) : ''].filter(Boolean).join(' · '),
        tone: b.outcome === 'showed' ? 'good' : 'sys',
      };
    case 'enquiry':
      return {
        head: b.again ? 'Asked about coaching again' : 'Asked about coaching',
        text: [
          b.t || '',
          ...(Array.isArray(b.answers) ? b.answers.map(x => `${x.q}: ${x.a}`) : []),
          b.heard ? 'Heard about you: ' + b.heard : '',
          b.by ? 'Sent by: ' + b.by : '',
          b.again && b.src
            ? 'This time from ' + (srcWords(b.src) || b.src).replace(/^(A|An|The|Your) /, m => m.toLowerCase())
            : '',
        ]
          .filter(Boolean)
          .join('\n'),
        tone: 'them',
      };
    case 'form_sent':
      return { head: who + ' sent them a form', text: b.title || '', tone: 'sys' };
    case 'form_in':
      return { head: 'They answered a form', text: b.title || '', tone: 'them' };
    case 'accepted':
      return { head: 'Accepted the invitation', text: 'They are a client now.', tone: 'good' };
    case 'sale':
      return { head: 'Won', text: b.value != null ? 'Worth ' + b.value : '', tone: 'good' };
    case 'call_result':
      return {
        head: 'The call: ' + (slResultWords(b.result) || 'it ended').toLowerCase(),
        text: [
          b.n || '',
          Array.isArray(b.obj) && b.obj.length
            ? 'In the way: ' + b.obj.map(slObjWords).filter(Boolean).join(', ').toLowerCase()
            : '',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: b.result === 'won' ? 'good' : 'sys',
      };
    case 'sale_set':
      return {
        head: who + ' wrote up the sale',
        text: [
          b.offer || '',
          b.inst ? b.inst + (b.inst === 1 ? ' payment planned' : ' payments planned') : '',
          b.note ? 'a note for their coach' : '',
          b.agr ? (b.agr.signed ? 'agreement signed' : b.agr.sent ? 'agreement sent' : '') : '',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'sys',
      };
    case 'paid':
      return {
        head:
          b.src === 'stripe'
            ? 'Paid through your Stripe link'
            : who + (b.refund ? ' typed in a refund' : ' typed in a payment'),
        text: b.on ? 'Dated ' + dayShort(b.on) : '',
        tone: 'sys',
      };
    case 'unpaid':
      return { head: who + ' took a typed payment off', text: b.on ? 'Dated ' + dayShort(b.on) : '', tone: 'sys' };
    default:
      return { head: 'Something changed', text: '', tone: 'sys' };
  }
}

/* ---------- money, said plainly ---------- */
export const SL_CUR = ['EUR', 'GBP', 'USD', 'AED', 'AUD', 'CAD'];
/** @param {number | string | null | undefined} n @param {string} [cur] */
/** How a money figure is marked: a won lead's worth is what the team typed in, anyone else's is expected. */
export const moneyMark = kind => (kind === 'won' ? 'Typed in' : 'Expected');
export function moneyWords(n, cur = 'EUR') {
  const v = Number(n);
  if (n == null || n === '' || isNaN(v)) return '';
  const sym = { EUR: '€', GBP: '£', USD: '$', AED: 'AED ', AUD: 'A$', CAD: 'C$' }[cur] || cur + ' ';
  const whole = Math.abs(v) % 1 === 0;
  return (
    (v < 0 ? '-' : '') +
    sym +
    Math.abs(v).toLocaleString('en-IE', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })
  );
}

/* ---------- carrying over a coach's own list ---------- */
/**
 * The enquiries a coach kept in their own record, in the shape sales_carry takes. Each keeps its old id, so
 * sending the list twice adds nothing.
 * @param {any[]} leads CO.leads
 */
export function carryList(leads) {
  const kind = { new: 'new', talk: 'working', invited: 'working', won: 'won', lost: 'lost' };
  return (leads || [])
    .filter(l => l && l.id && String(l.n || '').trim())
    .map(l => {
      const parts = String(l.n).trim().split(/\s+/);
      const c = String(l.contact || '').trim();
      return {
        old: String(l.id),
        first: parts[0].slice(0, 40),
        last: parts.slice(1).join(' ').slice(0, 40),
        email: emailOk(c) ? c.toLowerCase() : '',
        phone: !emailOk(c) && phoneKey(c) && /^[0-9+ ()-]+$/.test(c) ? c : '',
        contact: c.slice(0, 80),
        note: String(l.note || '').slice(0, 2000),
        kind: kind[l.stage] || 'new',
        follow: /^\d{4}-\d{2}-\d{2}$/.test(l.follow || '') ? l.follow : '',
        src: SL_SRC.some(x => x[0] === l.src) ? l.src : '',
        at: /^\d{4}-\d{2}-\d{2}$/.test(l.at || '') ? l.at : '',
        app: /^[0-9a-f-]{36}$/.test(l.app || '') ? l.app : '',
      };
    });
}

/* ---------- a workspace kept in memory: the sample pipeline, and the browser test ---------- */
const uid = () =>
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
const refuse = code => {
  throw { code, message: code };
};
/**
 * Answers as the sales_* functions do, from a list in memory. Nothing it holds is sent anywhere.
 * @param {{ me: string, leads?: Lead[], settings?: any, people?: any[], role?: string, now?: () => number, live?: boolean, slug?: string, adminState?: any, stay?: any[], former?: any[] }} seed
 */
export function salesLocal(seed) {
  const me = seed.me,
    now = seed.now || (() => Date.now()),
    iso = () => new Date(now()).toISOString();
  /** @type {{ settings: any, leads: Lead[], events: any[], tasks: any[], calls: any[], forms: any[], n: number, sales?: any, pays?: any }} */
  const db = { settings: seed.settings || {}, leads: [], events: [], tasks: [], calls: [], forms: [], n: 0 };
  const stages = () =>
    Array.isArray(db.settings.stages) && db.settings.stages.length ? db.settings.stages : SL_STAGES;
  const ev = (lead, kind, body, at) => {
    const e = { id: ++db.n, lead, at: at || iso(), by: me, kind, body: body || {} };
    db.events.push(e);
    return e.id;
  };
  const find = id => db.leads.find(l => l.id === id) || refuse('not_found');
  const view = l => {
    const open = db.tasks
      .filter(t => t.lead === l.id && !t.doneAt)
      .sort((a, b) => (a.due + (a.tm || '')).localeCompare(b.due + (b.tm || '')));
    return {
      ...l,
      next: open[0] ? { id: open[0].id, what: open[0].what, due: open[0].due, tm: open[0].tm, who: open[0].who } : null,
      tasks: open.length,
    };
  };
  const blank = () => ({
    first: '',
    last: '',
    email: '',
    phone: '',
    ig: '',
    handle: '',
    contact: '',
    country: '',
    tz: '',
    src: '',
    tag: '',
    stage: stageForKind(stages(), 'new').k,
    kind: 'new',
    stageAt: iso(),
    setter: me,
    closer: null,
    value: null,
    tags: [],
    qual: {},
    lostWhy: '',
    lostNote: '',
    backOn: null,
    pin: null,
    app: null,
    code: null,
    link: null,
    imported: false,
    noshow: false,
    consent: {},
    lastAt: null,
    lastLine: '',
    lastDir: '',
    firstTouch: null,
    at: iso(),
  });
  const CONFIRM = "Confirm tomorrow's call";
  const callDay = c => zoneParts(c.at, callsOf(db.settings).tz).date;
  const confirmTask = c => {
    const l = find(c.lead);
    if (callDay(c) > zoneParts(now(), callsOf(db.settings).tz).date)
      db.tasks.push({
        id: uid(),
        lead: c.lead,
        what: CONFIRM,
        due: plusDay(callDay(c), -1),
        tm: '',
        who: l.setter || c.closer || me,
      });
  };
  const confirmDrop = c => {
    const due = plusDay(callDay(c), -1);
    db.tasks = db.tasks.filter(t => !(t.lead === c.lead && !t.doneAt && t.what === CONFIRM && t.due === due));
  };
  /** the round 3 half (salesclose.js): sales, payments, a call's result */
  let close = /** @type {any} */ (null);
  const api = {
    salesHome: async () => [
      { ws: me, role: seed.role || 'owner', settings: db.settings, stages: stages(), people: seed.people || [] },
    ],
    salesSettingsSave: async p => {
      if (p.stages) {
        if (stagesWrong(p.stages)) refuse('bad_stages');
        if (db.leads.some(l => !p.stages.some(s => s.k === l.stage && s.kind === l.kind))) refuse('stage_in_use');
      }
      db.settings = JSON.parse(JSON.stringify(p));
    },
    salesCallTypeQuick: async (len, week = null, name = null, desc = null, tz = null, replace = false) => {
      let r;
      try {
        r = quickType(db.settings, { len, week, name: name || '', desc: desc ?? undefined, tz: tz || '', replace });
      } catch (e) {
        return refuse(/** @type {Error} */ (e).message);
      }
      db.settings = r.body;
      return { ok: true, type_id: 'quick', booking: !!seed.live, hours: r.hours, type: r.type };
    },
    salesLeads: async () => db.leads.map(view).sort((a, b) => String(b.at).localeCompare(String(a.at))),
    salesLead: async id => {
      const l = find(id);
      return {
        lead: view(l),
        tasks: db.tasks
          .filter(t => t.lead === id)
          .sort((a, b) => Number(!!a.doneAt) - Number(!!b.doneAt) || a.due.localeCompare(b.due))
          .map(t => ({ id: t.id, what: t.what, due: t.due, tm: t.tm, who: t.who, doneAt: t.doneAt || null })),
        events: db.events
          .filter(e => e.lead === id)
          .sort((a, b) => String(b.at).localeCompare(String(a.at)) || b.id - a.id)
          .slice(0, 30),
        more: db.events.filter(e => e.lead === id).length > 30,
      };
    },
    salesLeadSave: async (ws, id, p) => {
      if (p.email && !emailOk(p.email)) refuse('bad_email');
      if (!id) {
        if (!String(p.first || '').trim()) refuse('no_name');
        const same = sameLead(db.leads, p);
        if (same) {
          ev(same.id, 'again', { t: p.note || '', src: p.src || '' });
          return { id: same.id, dup: true };
        }
        const l = { ...blank(), id: uid() };
        for (const k of ['first', 'last', 'email', 'phone', 'contact', 'src']) l[k] = String(p[k] || '').trim();
        l.ig = igKey(p.ig);
        l.value = p.value ? Number(p.value) : null;
        l.tags = tagsClean(p.tags);
        db.leads.push(l);
        ev(l.id, 'created', { src: l.src, how: p.how || 'hand' });
        if (p.note) {
          ev(l.id, 'note', { t: p.note });
          Object.assign(l, { lastAt: iso(), lastLine: p.note.slice(0, 140), lastDir: 'note' });
        }
        return { id: l.id };
      }
      const l = find(id),
        changed = [];
      const set = (k, v, word) => {
        if (k in p && v !== l[k]) {
          l[k] = v;
          if (!changed.includes(word)) changed.push(word);
        }
      };
      if ('first' in p && !String(p.first || '').trim()) refuse('no_name');
      set('first', String(p.first || '').trim(), 'name');
      set('last', String(p.last || '').trim(), 'name');
      set(
        'email',
        String(p.email || '')
          .trim()
          .toLowerCase(),
        'email',
      );
      set('phone', String(p.phone || '').trim(), 'phone');
      set('ig', igKey(p.ig), 'Instagram');
      set('contact', String(p.contact || '').trim(), 'how to reach them');
      if ('src' in p && p.src !== l.src) {
        if (!l.src) set('src', p.src, 'source');
        else ev(l.id, 'src', { src: p.src });
      }
      if ('value' in p) set('value', p.value === '' || p.value == null ? null : Number(p.value), 'expected value');
      if (p.qual && typeof p.qual === 'object' && JSON.stringify(p.qual) !== JSON.stringify(l.qual || {})) {
        l.qual = p.qual;
        changed.push('qualifying answers');
      }
      if ('tags' in p && JSON.stringify(tagsClean(p.tags)) !== JSON.stringify(l.tags)) {
        l.tags = tagsClean(p.tags);
        changed.push('tags');
      }
      if (!changed.length) return { id };
      ev(id, 'edit', { f: changed });
      const same = sameLead(
        db.leads,
        {
          email: changed.includes('email') ? l.email : '',
          phone: changed.includes('phone') ? l.phone : '',
          ig: changed.includes('Instagram') ? l.ig : '',
        },
        id,
      );
      return same ? { id, same: same.id } : { id };
    },
    salesAssign: async (id, setter, closer) => {
      const l = find(id);
      if (setter === l.setter && closer === l.closer) return;
      ev(id, 'owner', { setter, closer, was: { setter: l.setter, closer: l.closer } });
      Object.assign(l, { setter, closer });
    },
    salesMove: async (id, to, p = {}) => {
      const l = find(id),
        s = stageOf(stages(), to) || refuse('no_stage');
      if (to === l.stage) return;
      if (s.kind === 'lost' && !p.why) refuse('no_reason');
      if (s.kind === 'nurture' && !/^\d{4}-\d{2}-\d{2}$/.test(p.back || '')) refuse('no_day');
      const body = { from: l.stage, to, fk: l.kind, tk: s.kind };
      // out of Won: the sale is set aside and counts nowhere
      if (l.kind === 'won' && s.kind !== 'won') close.unwon(l);
      if (p.why) body.why = p.why;
      if (s.kind === 'nurture') body.back = p.back;
      Object.assign(l, {
        stage: to,
        kind: s.kind,
        stageAt: iso(),
        lostWhy: s.kind === 'lost' ? p.why : '',
        lostNote: s.kind === 'lost' ? p.note || '' : '',
        backOn: s.kind === 'nurture' ? p.back : null,
        value: p.value ? Number(p.value) : l.value,
      });
      ev(id, 'stage', body);
      if (s.kind === 'nurture')
        db.tasks.push({ id: uid(), lead: id, what: 'Come back to them', due: p.back, tm: '', who: l.setter || me });
      if (s.kind === 'won') close.won(l, p);
      if (s.kind === 'won')
        ev(id, 'sale', {
          ...(l.value != null ? { value: l.value } : {}),
          ...(String(p.offer || '').trim() ? { offer: String(p.offer).trim().slice(0, 60) } : {}),
        });
    },
    salesLog: async (id, kind, p) => {
      const l = find(id),
        t = String(p.t || '').trim();
      if (!t) refuse('empty');
      if (kind === 'note') {
        Object.assign(l, { lastAt: iso(), lastLine: t.slice(0, 140), lastDir: 'note' });
        return ev(id, 'note', { t });
      }
      const dir = p.dir === 'them' ? 'them' : 'us',
        at = p.at && new Date(p.at).getTime() < now() ? new Date(p.at).toISOString() : iso();
      const id2 = ev(id, 'talk', { t, ch: p.ch || 'other', dir, paste: !!p.paste }, at);
      if (!l.lastAt || at >= l.lastAt) Object.assign(l, { lastAt: at, lastLine: t.slice(0, 140), lastDir: dir });
      if (dir === 'us' || p.paste) l.firstTouch = l.firstTouch && l.firstTouch < at ? l.firstTouch : at;
      if (l.kind === 'new') {
        const to = stageForKind(stages(), 'working').k;
        db.events.push({
          id: ++db.n,
          lead: id,
          at: iso(),
          by: null,
          kind: 'stage',
          body: { from: l.stage, to, fk: 'new', tk: 'working' },
        });
        Object.assign(l, { stage: to, kind: 'working', stageAt: iso() });
      }
      return id2;
    },
    salesEventEdit: async (id, t) => {
      const e = db.events.find(x => x.id === id && ['note', 'talk'].includes(x.kind)) || refuse('not_found');
      if (!String(t || '').trim()) refuse('empty');
      e.body = { ...e.body, t: String(t).trim(), ed: iso() };
    },
    salesPin: async (id, evId) => {
      const l = find(id);
      for (const e of db.events) if (e.lead === id && e.body.pin) delete e.body.pin;
      const e = evId && db.events.find(x => x.id === evId && x.lead === id && x.kind === 'note');
      if (evId && !e) refuse('not_found');
      if (e) e.body.pin = true;
      l.pin = e ? String(e.body.t).slice(0, 200) : null;
    },
    salesTaskSave: async (lead, id, p) => {
      find(lead);
      if (!String(p.what || '').trim()) refuse('empty');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.due || '')) refuse('no_day');
      if (!id) {
        const t = { id: uid(), lead, what: p.what.trim(), due: p.due, tm: p.tm || '', who: p.who || me };
        db.tasks.push(t);
        ev(lead, 'task', { what: t.what, due: t.due });
        return t.id;
      }
      const t = db.tasks.find(x => x.id === id && x.lead === lead) || refuse('not_found');
      if (p.due !== t.due)
        ev(lead, 'task_moved', { what: p.what, due: p.due, was: t.due, ...(p.why ? { why: p.why } : {}) });
      Object.assign(t, { what: p.what.trim(), due: p.due, tm: p.tm || '', who: p.who || t.who });
      return id;
    },
    salesTaskDone: async (id, done) => {
      const t = db.tasks.find(x => x.id === id) || refuse('not_found');
      if (!!t.doneAt === !!done) return;
      t.doneAt = done ? iso() : null;
      if (done) ev(t.lead, 'task_done', { what: t.what });
    },
    salesDelete: async id => {
      find(id);
      db.leads = db.leads.filter(l => l.id !== id);
      db.events = db.events.filter(e => e.lead !== id);
      db.tasks = db.tasks.filter(t => t.lead !== id);
      db.calls = db.calls.filter(c => c.lead !== id);
      db.forms = db.forms.filter(f => f.lead !== id);
      const gone = db.sales.filter(x => x.lead === id).map(x => x.id);
      db.sales = db.sales.filter(x => x.lead !== id);
      db.pays = db.pays.filter(x => !gone.includes(x.sale));
    },
    salesCarry: async () => 0,
    /* ----- keeping it tidy, as 20270125100000_sales_tidy.sql answers: the owner only ----- */
    salesImport: async (ws, rows) => {
      if ((seed.role || 'owner') !== 'owner') refuse('not_allowed');
      if (!Array.isArray(rows) || rows.length > 500) refuse('bad_list');
      const out = { added: 0, same: [], bad: [] };
      rows.forEach((x, i) => {
        const first = String((x && x.first) || '').trim(),
          email = String((x && x.email) || '')
            .trim()
            .toLowerCase();
        if (!first || (email && !emailOk(email))) return void out.bad.push(i);
        if (sameLead(db.leads, { email, phone: x.phone, ig: x.ig })) return void out.same.push(i);
        const day =
            /^\d{4}-\d{2}-\d{2}$/.test(x.at || '') && x.at <= iso().slice(0, 10) ? x.at + 'T12:00:00.000Z' : iso(),
          l = {
            ...blank(),
            id: uid(),
            first: first.slice(0, 40),
            last: String(x.last || '')
              .trim()
              .slice(0, 40),
            email,
            phone: String(x.phone || '').trim(),
            ig: igKey(x.ig),
            country: String(x.country || '').trim(),
            handle: String(x.handle || '')
              .trim()
              .slice(0, 60),
            tz: slTzOk(x.tz) ? x.tz : '',
            src: String(x.src || '').slice(0, 24),
            tag: String(x.tag || '')
              .trim()
              .slice(0, 40),
            imported: true,
            at: day,
            stageAt: day,
          };
        db.leads.push(l);
        ev(l.id, 'created', { src: l.src, how: 'import' }, day);
        if (x.note) {
          ev(l.id, 'note', { t: String(x.note).slice(0, 2000) });
          Object.assign(l, { lastAt: iso(), lastLine: String(x.note).slice(0, 140), lastDir: 'note' });
        }
        out.added++;
      });
      return out;
    },
    salesMerge: async (keep, drop) => {
      if ((seed.role || 'owner') !== 'owner' || !keep || keep === drop) refuse('not_found');
      const k = find(keep),
        d = find(drop),
        live = id => db.sales.some(x => x.lead === id && !x.void);
      if (live(keep) && live(drop)) refuse('two_sales');
      if (k.link && d.link && k.link !== d.link) refuse('two_clients');
      for (const t of [db.events, db.tasks, db.calls, db.forms, db.sales])
        for (const x of t) if (x.lead === drop) x.lead = keep;
      db.leads = db.leads.filter(l => l.id !== drop);
      const older = d.src && d.at < k.at;
      for (const f of ['last', 'email', 'phone', 'ig', 'handle', 'contact', 'country', 'tz'])
        if (!k[f]) k[f] = d[f] || '';
      if (!k.src || older) Object.assign(k, { src: d.src, tag: d.tag });
      Object.assign(k, {
        value: k.value == null ? d.value : k.value,
        tags: [...new Set([...(k.tags || []), ...(d.tags || [])])].slice(0, 8),
        qual: { ...(d.qual || {}), ...(k.qual || {}) },
        pin: k.pin || d.pin || null,
        code: k.code || d.code || null,
        link: k.link || d.link || null,
        noshow: !!(k.noshow || d.noshow),
        firstTouch: [k.firstTouch, d.firstTouch].filter(Boolean).sort()[0] || null,
        at: [k.at, d.at].sort()[0],
      });
      if (d.lastAt && (!k.lastAt || d.lastAt > k.lastAt))
        Object.assign(k, { lastAt: d.lastAt, lastLine: d.lastLine, lastDir: d.lastDir });
      ev(keep, 'merged', { n: leadName(d) });
    },
    salesBulk: async (ws, ids, p = {}) => {
      if ((seed.role || 'owner') !== 'owner') refuse('not_allowed');
      if (!Array.isArray(ids) || !ids.length || ids.length > 200) refuse('bad_list');
      if (!['assign', 'tag', 'untag', 'stage', 'delete'].includes(p.do)) refuse('bad_do');
      const tag = String(p.tag || '')
        .trim()
        .slice(0, 24);
      if (['tag', 'untag'].includes(p.do) && !tag) refuse('bad_do');
      if (p.do === 'stage' && !stageOf(stages(), p.to)) refuse('no_stage');
      let n = 0;
      for (const id of ids) {
        const l = db.leads.find(x => x.id === id);
        if (!l) continue;
        try {
          if (p.do === 'assign')
            await api.salesAssign(
              id,
              'setter' in p ? p.setter || null : l.setter,
              'closer' in p ? p.closer || null : l.closer,
            );
          else if (p.do === 'tag') {
            if (l.tags.includes(tag) || l.tags.length >= 8) continue;
            l.tags = [...l.tags, tag];
          } else if (p.do === 'untag') {
            if (!l.tags.includes(tag)) continue;
            l.tags = l.tags.filter(t => t !== tag);
          } else if (p.do === 'stage') {
            // someone who said yes is moved one at a time, never with a group
            if (l.stage === p.to || l.kind === 'won') continue;
            await api.salesMove(id, p.to, p);
          } else await api.salesDelete(id);
          n++;
        } catch (e) {
          // refused for this one: the rest still go
        }
      }
      return n;
    },
    salesInvited: async (id, code) => {
      find(id).code = code;
      ev(id, 'invited', {});
    },
    /* ----- calls and forms for a lead, as 20270123100000_sales_calls.sql answers ----- */
    salesCalls: async (ws, from, to) =>
      db.calls
        .filter(c => c.at >= new Date(from).toISOString() && c.at < new Date(to).toISOString())
        .map(c => ({ ...c, name: leadName(find(c.lead)) }))
        .sort((a, b) => a.at.localeCompare(b.at)),
    salesTimes: async (ws, type, from, to, not) =>
      openTimes({ settings: db.settings, type, from, to, taken: db.calls, now: now(), not }),
    salesCallBook: async (lead, p) => {
      const l = find(lead),
        t = callsOf(db.settings).types.find(x => x.id === p.type && x.on) || refuse('no_type'),
        at = new Date(p.at).getTime();
      if (isNaN(at) || at < now() - 3e5) refuse('no_time');
      if (!callFree(db.calls, at - t.before * 6e4, at + (t.mins + t.after) * 6e4)) refuse('taken');
      const c = {
        id: uid(),
        lead,
        type: t.id,
        n: t.n,
        at: new Date(at).toISOString(),
        mins: t.mins,
        before: t.before,
        after: t.after,
        first: !db.calls.some(x => x.lead === lead && !x.cancelledAt),
        setter: l.setter || null,
        closer: l.closer || me,
        bookedAt: iso(),
        bookedBy: me,
        by: 'team',
        cancelledAt: null,
        outcome: null,
        link: linkOk(p.link) ? p.link : t.link,
        where: t.where,
        answers: {},
        leadTz: l.tz || '',
      };
      db.calls.push(c);
      if (!l.firstTouch && c.by !== 'lead') l.firstTouch = c.bookedAt;
      ev(lead, 'call', { call: c.id, n: t.n, at: c.at, mins: t.mins, by: 'team' });
      if (['new', 'working', 'nurture', 'lost'].includes(l.kind)) {
        const to = stageForKind(stages(), 'booked');
        if (to) {
          ev(lead, 'stage', { from: l.stage, to: to.k, fk: l.kind, tk: 'booked' });
          Object.assign(l, { stage: to.k, kind: 'booked', stageAt: iso(), backOn: null, lostWhy: '', lostNote: '' });
        }
      }
      confirmTask(c);
      return c.id;
    },
    salesCallMove: async (id, when) => {
      const c = db.calls.find(x => x.id === id) || refuse('not_found'),
        at = new Date(when).getTime();
      if (c.cancelledAt || c.outcome) refuse('closed');
      if (isNaN(at) || at < now() - 3e5) refuse('no_time');
      if (!callFree(db.calls, at - c.before * 6e4, at + (c.mins + c.after) * 6e4, id)) refuse('taken');
      confirmDrop(c);
      ev(c.lead, 'call_moved', { call: id, n: c.n, at: new Date(at).toISOString(), was: c.at, by: 'team' });
      Object.assign(c, { at: new Date(at).toISOString(), movedAt: iso() });
      confirmTask(c);
    },
    salesCallCancel: async (id, why) => {
      const c = db.calls.find(x => x.id === id) || refuse('not_found'),
        l = find(c.lead);
      if (c.cancelledAt || c.outcome) refuse('closed');
      confirmDrop(c);
      Object.assign(c, { cancelledAt: iso(), cancelledBy: 'team' });
      ev(c.lead, 'call_off', { call: id, n: c.n, at: c.at, by: 'team', ...(why ? { why } : {}) });
      const other = db.calls.some(
        x => x.lead === c.lead && !x.cancelledAt && !x.outcome && new Date(x.at).getTime() > now(),
      );
      if (l.kind === 'booked' && !other) {
        const to = stageForKind(stages(), 'working');
        ev(c.lead, 'stage', { from: l.stage, to: to.k, fk: 'booked', tk: 'working' });
        Object.assign(l, { stage: to.k, kind: 'working', stageAt: iso() });
      }
    },
    salesCallOutcome: async (id, outcome) => {
      const c = db.calls.find(x => x.id === id) || refuse('not_found'),
        l = find(c.lead);
      if (c.cancelledAt) refuse('closed');
      if (outcome && !['showed', 'no_show'].includes(outcome)) refuse('bad_outcome');
      if (outcome && new Date(c.at).getTime() > now() + 9e5) refuse('too_soon');
      if ((c.outcome || null) === (outcome || null)) return;
      // taken back (a mis-tap): the lead goes back to where the outcome found them, unless moved since
      if (!outcome) {
        const was = c.was;
        c.outcome = null;
        delete c.was;
        ev(c.lead, 'call_went', { call: id, n: c.n, at: c.at });
        if (!was) return;
        if (was.task) db.tasks = db.tasks.filter(t => !(t.id === was.task && !t.doneAt));
        if (was.to && l.stage === was.to && stages().some(x => x.k === was.stage)) {
          ev(c.lead, 'stage', { from: l.stage, to: was.stage, fk: l.kind, tk: was.kind });
          Object.assign(l, { stage: was.stage, kind: was.kind, stageAt: iso(), noshow: !!was.noshow });
        } else l.noshow = !!was.noshow;
        return;
      }
      c.outcome = outcome;
      ev(c.lead, 'call_went', { call: id, n: c.n, at: c.at, outcome });
      // the call has been: a reminder to confirm it that nobody ticked has nothing left to ask
      db.tasks = db.tasks.filter(
        t =>
          !(
            t.lead === c.lead &&
            !t.doneAt &&
            t.what === CONFIRM &&
            t.due <= zoneParts(c.at, callsOf(db.settings).tz).date
          ),
      );
      // how the lead stood before the first outcome, kept with the call so taking it back can put them there
      const was = c.was || { stage: l.stage, kind: l.kind, noshow: !!l.noshow };
      c.was = was;
      if (l.kind !== 'booked') {
        if (outcome === 'no_show') l.noshow = true;
        return;
      }
      const to = stageForKind(stages(), outcome === 'showed' ? 'showed' : 'working');
      ev(c.lead, 'stage', { from: l.stage, to: to.k, fk: 'booked', tk: to.kind });
      Object.assign(l, { stage: to.k, kind: to.kind, stageAt: iso(), noshow: outcome === 'no_show' });
      was.to = to.k;
      if (outcome === 'no_show') {
        const t = {
          id: uid(),
          lead: c.lead,
          what: 'They missed the call: book another',
          due: zoneParts(now(), callsOf(db.settings).tz).date,
          tm: '',
          who: l.setter || c.closer || me,
        };
        db.tasks.push(t);
        was.task = t.id;
      }
    },
    salesAdminState: async () =>
      seed.adminState || { pub: !!seed.live, email: false, pages: false, booking: 0, waiting: 0 },
    salesPubState: async () => ({
      live: !!seed.live,
      on: !!(db.settings.pub && db.settings.pub.on),
      slug: seed.slug || '',
    }),
    salesCallKey: async id => {
      const c = db.calls.find(x => x.id === id) || refuse('not_found');
      c.key = 'sample' + uid().replace(/-/g, '').slice(0, 30);
      return c.key;
    },
    salesFormSend: async (lead, form) => {
      find(lead);
      if (form && form.kind === 'screen') refuse('no_screening');
      const f = formClean(form) || refuse('bad_form');
      const row = { id: uid(), lead, form: f, at: iso(), openedAt: null, answeredAt: null, answers: {} };
      db.forms.push(row);
      ev(lead, 'form_sent', { form: row.id, title: f.title });
      return { id: row.id, key: 'sample' + uid().replace(/-/g, '').slice(0, 30) };
    },
    salesForms: async (ws, lead) =>
      db.forms
        .filter(f => (lead ? f.lead === lead : f.answeredAt))
        .map(f => ({ ...f, name: leadName(find(f.lead)) }))
        .sort((a, b) => b.at.localeCompare(a.at)),
    salesFormDrop: async id => {
      const f = db.forms.find(x => x.id === id) || refuse('not_found');
      if (f.answeredAt) refuse('closed');
      db.forms = db.forms.filter(x => x.id !== id);
    },
    /** what the test and the sample read directly */
    _db: db,
  };
  close = closeLocal({ db, me, find, ev, uid, refuse, api, stages, now, role: seed.role, leadName });
  Object.assign(api, close.api);
  /** sales_figures, counted the same way (salesreport.js) */
  api.salesFigures = async (ws, from, to, by = '') => {
    if (!from || !to || to < from) refuse('bad_period');
    if (!['', 'src', 'setter', 'closer'].includes(by)) refuse('bad_by');
    const role = seed.role || 'owner';
    return figuresLocal(db, {
      from,
      to,
      by,
      role,
      me,
      money: role === 'owner' || !!db.settings.seatMoney,
      now: now(),
      settings: db.settings,
    });
  };
  /** sales_why, counted the same way: lost reasons and objections on calls in the period, by their words */
  /** sales_stay: the stand-in is handed its rows (seed.stay), since the clients' links are not in memory */
  api.salesStay = async (ws, from, to, by = 'src') => {
    if (!from || !to || to < from) refuse('bad_period');
    if (!['', 'src', 'setter', 'closer'].includes(by)) refuse('bad_by');
    const rows = (seed.stay || []).filter(r => (r.by || 'src') === (by || ''));
    return { from, to, by, days: 90, rows: rows.map(({ by: _b, ...r }) => r) };
  };
  /** the coach's former clients (coach_former), handed in by the test */
  api.former = async () => (seed.former || []).slice();
  api.salesWhy = async (ws, from, to) => {
    if (!from || !to || to < from) refuse('bad_period');
    const role = seed.role || 'owner',
      t0 = new Date(from + 'T00:00:00').getTime(),
      t1 = new Date(to + 'T00:00:00').getTime() + 864e5,
      inT = at => {
        const t = at ? new Date(at).getTime() : NaN;
        return t >= t0 && t < t1;
      },
      mine = x => role === 'owner' || [x.setter, x.closer].includes(me),
      tally = list => {
        const n = {};
        for (const k of list) n[k] = (n[k] || 0) + 1;
        return Object.entries(n)
          .map(([k, v]) => ({ k, n: v }))
          .sort((a, b) => b.n - a.n || a.k.localeCompare(b.k));
      };
    return {
      from,
      to,
      lost: tally(
        db.leads.filter(l => l.kind === 'lost' && l.lostWhy && inT(l.stageAt) && mine(l)).map(l => l.lostWhy),
      ),
      obj: tally(
        db.calls
          .filter(c => !c.cancelledAt && inT(c.at) && mine(c))
          .flatMap(c => [...new Set(Array.isArray(c.obj) ? c.obj : [])]),
      ),
    };
  };
  for (const l of seed.leads || []) {
    const { _events, _tasks, _calls, _sale, ...row } = l;
    const lead = { ...blank(), ...row, id: row.id || uid() };
    db.leads.push(lead);
    for (const e of _events || []) db.events.push({ id: ++db.n, lead: lead.id, by: me, body: {}, ...e });
    for (const t of _tasks || []) db.tasks.push({ id: uid(), lead: lead.id, tm: '', who: me, ...t });
    // someone already won has the sale that says so; a seed can give it a plan and payments
    if (lead.kind === 'won') {
      const { pays, ...more } = _sale || {},
        sale = Object.assign(close.won(lead, {}), { wonAt: lead.stageAt || lead.at }, more);
      for (const p of pays || [])
        db.pays.push({
          id: uid(),
          sale: sale.id,
          cur: db.settings.cur || 'EUR',
          src: 'typed',
          how: '',
          note: '',
          ref: '',
          ...p,
        });
    }
    for (const c of _calls || [])
      db.calls.push({
        id: uid(),
        lead: lead.id,
        type: '',
        n: 'Call',
        mins: 30,
        before: 0,
        after: 0,
        first: true,
        setter: lead.setter || null,
        closer: lead.closer || me,
        bookedAt: iso(),
        bookedBy: me,
        by: 'team',
        cancelledAt: null,
        outcome: null,
        link: '',
        where: '',
        answers: {},
        leadTz: '',
        ...c,
      });
  }
  return api;
}

/**
 * A pipeline of invented people, so the board can be seen and tried before a real lead exists. Every one is
 * marked sample; dates are counted back from today so the day always has something in each group.
 * @param {number} now
 */
export function sampleLeads(now) {
  const ago = (d, h = 0) => new Date(now - d * 864e5 - h * 36e5).toISOString(),
    day = d => leadDay(now + d * 864e5);
  const mk = (id, first, last, kind, stage, o = {}) => ({
    id: 'sample-' + id,
    sample: true,
    first,
    last,
    kind,
    stage,
    ...o,
  });
  /** @type {any[]} */
  const all = [
    mk(1, 'Aoife', 'Brennan', 'new', 'new', {
      src: 'ig',
      ig: 'aoife.brennan.sample',
      at: ago(0, 2),
      stageAt: ago(0, 2),
      lastAt: ago(0, 2),
      lastDir: 'them',
      lastLine: 'Hi, I saw your reel about strength for runners. Do you take beginners?',
      _events: [
        { kind: 'created', at: ago(0, 2), body: { how: 'page', src: 'ig' }, by: null },
        {
          kind: 'applied',
          at: ago(0, 2),
          body: { t: 'Hi, I saw your reel about strength for runners. Do you take beginners?' },
          by: null,
        },
      ],
    }),
    mk(2, 'Conor', 'Walsh', 'new', 'new', {
      src: 'ref',
      phone: '+353 85 000 0102',
      at: ago(1, 3),
      stageAt: ago(1, 3),
      _events: [{ kind: 'created', at: ago(1, 3), body: { how: 'hand', src: 'ref' } }],
    }),
    mk(3, 'Niamh', 'Kelly', 'working', 'talk', {
      src: 'ig',
      ig: 'niamh.kelly.sample',
      value: 900,
      at: ago(4),
      stageAt: ago(3),
      firstTouch: ago(3),
      lastAt: ago(0, 5),
      lastDir: 'them',
      lastLine: 'Evenings suit me best, after seven.',
      tags: ['Runner'],
      _events: [
        { kind: 'created', at: ago(4), body: { how: 'hand', src: 'ig' } },
        {
          kind: 'talk',
          at: ago(3),
          body: { t: 'Hi Niamh, thanks for the message. What are you training for?', ch: 'ig', dir: 'us' },
        },
        { kind: 'talk', at: ago(0, 5), body: { t: 'Evenings suit me best, after seven.', ch: 'ig', dir: 'them' } },
      ],
    }),
    mk(4, 'Darragh', 'Byrne', 'working', 'talk', {
      src: 'gym',
      phone: '+353 86 000 0104',
      value: 1200,
      at: ago(9),
      stageAt: ago(8),
      firstTouch: ago(8),
      lastAt: ago(5),
      lastDir: 'us',
      lastLine: 'No rush at all. Shout when you have had a think.',
      _events: [
        { kind: 'created', at: ago(9), body: { how: 'hand', src: 'gym' } },
        {
          kind: 'talk',
          at: ago(5),
          body: { t: 'No rush at all. Shout when you have had a think.', ch: 'wa', dir: 'us' },
        },
      ],
    }),
    mk(5, 'Sinead', 'Murphy', 'working', 'talk', {
      src: 'friend',
      email: 'sinead.sample@example.com',
      value: 1200,
      at: ago(6),
      stageAt: ago(5),
      firstTouch: ago(5),
      lastAt: ago(2),
      lastDir: 'us',
      lastLine: 'Sent the outline of the 12 weeks.',
      _events: [{ kind: 'created', at: ago(6), body: { how: 'hand', src: 'friend' } }],
      _tasks: [{ what: 'Ask what she thought of the outline', due: day(0) }],
    }),
    mk(6, 'Tom', 'Gallagher', 'booked', 'booked', {
      src: 'ig',
      phone: '+353 87 000 0106',
      value: 1500,
      at: ago(7),
      stageAt: ago(1),
      firstTouch: ago(6),
      lastAt: ago(1),
      lastDir: 'us',
      lastLine: 'Booked for Thursday at 7.',
      pin: 'Works shifts: confirm the day before.',
      _events: [{ kind: 'created', at: ago(7), body: { how: 'hand', src: 'ig' } }],
      _tasks: [{ what: 'Confirm the call', due: day(1) }],
      // the sample's board and its report agree: someone in Call booked has a call
      _calls: [{ at: ago(-2), bookedAt: ago(1) }],
    }),
    mk(7, 'Orla', 'Doyle', 'showed', 'showed', {
      src: 'search',
      email: 'orla.sample@example.com',
      value: 1500,
      at: ago(12),
      stageAt: ago(2),
      firstTouch: ago(11),
      lastAt: ago(2),
      lastDir: 'note',
      lastLine: 'Good call. Wants to talk to her partner first.',
      _events: [{ kind: 'created', at: ago(12), body: { how: 'hand', src: 'search' } }],
      _tasks: [{ what: 'Follow up after the call', due: day(-1) }],
      _calls: [{ at: ago(2), bookedAt: ago(5), outcome: 'showed' }],
    }),
    mk(8, 'Paddy', 'Nolan', 'won', 'won', {
      src: 'ref',
      value: 1200,
      at: ago(20),
      stageAt: ago(3),
      firstTouch: ago(19),
      lastAt: ago(3),
      lastDir: 'note',
      lastLine: 'Paid in full. Starts Monday.',
      // the sample's sale agrees with its own note: one payment, the whole of it
      _sale: { value: 1200, pays: [{ on: day(-3), amount: 1200 }] },
      _events: [
        { kind: 'created', at: ago(20), body: { how: 'hand', src: 'ref' } },
        { kind: 'sale', at: ago(3), body: { value: 1200 } },
      ],
    }),
    mk(9, 'Emma', 'Ryan', 'lost', 'lost', {
      src: 'ig',
      lostWhy: 'price',
      at: ago(15),
      stageAt: ago(6),
      firstTouch: ago(14),
      lastAt: ago(6),
      lastDir: 'them',
      lastLine: 'It is a bit more than I can do right now.',
      _events: [{ kind: 'created', at: ago(15), body: { how: 'hand', src: 'ig' } }],
    }),
    mk(10, 'Liam', 'Farrelly', 'nurture', 'later', {
      src: 'event',
      backOn: day(0),
      at: ago(40),
      stageAt: ago(30),
      firstTouch: ago(39),
      lastAt: ago(30),
      lastDir: 'them',
      lastLine: 'Ask me again after the wedding.',
      _events: [{ kind: 'created', at: ago(40), body: { how: 'hand', src: 'event' } }],
      _tasks: [{ what: 'Come back to them', due: day(0) }],
    }),
  ];
  /* the last thing said is always on the timeline too, so a card and the page it opens agree */
  for (const l of all) {
    if (!l.lastLine || l._events.some(e => e.body && e.body.t === l.lastLine)) continue;
    const ch = l.ig ? 'ig' : l.phone ? 'wa' : l.email ? 'email' : 'person';
    l._events.push(
      l.lastDir === 'note'
        ? { kind: 'note', at: l.lastAt, body: { t: l.lastLine } }
        : { kind: 'talk', at: l.lastAt, body: { t: l.lastLine, ch, dir: l.lastDir } },
    );
    l._events.sort((a, b) => (a.at < b.at ? -1 : 1));
  }
  return all;
}
