// @ts-check
// Email campaigns, the app's side: the words and the rules of a coach's Contacts and Campaigns screens (build
// thread 16; owner's approval, 15 December 2026, of "Email campaigns: the plan":
// https://claude.ai/artifact/EUU7K5joVaEmuCADNQfPMJ). Who may be emailed, and what is sent to whom, is decided
// in the database (supabase/migrations/20270116100000_email_campaigns.sql) and by the email area's one way in;
// nothing here can send anything. How a campaign is laid out is one file shared with the `mail` server
// function (supabase/functions/_shared/campaign.js), so the preview beside the editor is the email.
// The screens are in 08vn-campaigns.js.
//
// Every sentence a coach reads here, the statement a coach makes about a list (IMPORT_SAY: change the words,
// change IMPORT_V) and the starters were drafted for the owner and a solicitor to check.
import { SUPABASE_URL } from './config.js';
export {
  FIELDS as CAMP_FIELDS,
  FIELD_NAMES as CAMP_FIELD_NAMES,
  MAX as CAMP_MAX,
  MAX_BLOCKS as CAMP_MAX_BLOCKS,
  cleanBlocks as campBlocks,
  fieldsFor as campFieldsFor,
  fill as campFill,
  blocksHtml as campHtml,
  campaignChecks,
  campaignDraftCheck,
} from '../../../supabase/functions/_shared/campaign.js';

/** where a picture in an email is fetched from: the public bucket kept for emails only */
export const CAMP_PIC_BASE = SUPABASE_URL.replace(/\/+$/, '') + '/storage/v1/object/public/mail-pictures';
export const CAMP_PIC_MAX = 1048576;
export const CAMP_SITE = 'https://embertrain.com';

// ---------- where a person stands ----------
/** @param {{ st?: string, why?: string }} p @returns {{ w: string, tone: 'good' | 'wait' | 'none' | 'stop' }} */
export function standing(p) {
  const st = (p && p.st) || 'none',
    why = (p && p.why) || '';
  if (st === 'ok') return { w: 'Can be emailed', tone: 'good' };
  if (st === 'wait') return { w: 'Waiting to confirm', tone: 'wait' };
  if (st === 'withdrawn' || why === 'unsub') return { w: 'Unsubscribed', tone: 'stop' };
  if (st === 'suppressed')
    return {
      w: why === 'complaint' ? 'Marked an email as spam' : why === 'soft' ? 'Keeps bouncing' : 'Address does not exist',
      tone: 'stop',
    };
  return { w: 'No consent recorded', tone: 'none' };
}
/** the same, as the reason someone is left out of a campaign */
export const OUT_WHY = {
  none: 'No consent recorded',
  wait: 'Has not confirmed yet',
  withdrawn: 'Unsubscribed',
  suppressed: 'Cannot be emailed (bounced or marked as spam)',
  no_consent: 'No consent recorded',
  stopped: 'You stopped it before theirs went',
  paused: 'Your email was paused',
  bad_address: 'Not an email address',
};
export const outWhy = k => OUT_WHY[k] || 'Could not be emailed';
/** the filters above the contacts */
export const PEOPLE_F = [
  ['', 'Everyone'],
  ['ok', 'Can be emailed'],
  ['wait', 'Waiting to confirm'],
  ['none', 'No consent'],
  ['stop', 'Cannot be emailed'],
];
export const KIND_WORDS = { lead: 'Lead', client: 'Client', own: 'Your list' };

/**
 * The contacts a search and the filters leave.
 * @param {any[]} list from mkt_contacts
 * @param {{ q?: string, st?: string, kind?: string, tag?: string }} f
 */
export function peopleFilter(list, f) {
  const q = String((f && f.q) || '')
      .trim()
      .toLowerCase(),
    st = (f && f.st) || '',
    kind = (f && f.kind) || '',
    tag = (f && f.tag) || '';
  return (list || []).filter(p => {
    if (kind && p.kind !== kind) return false;
    if (tag && !(p.tags || []).includes(tag)) return false;
    if (st && (st === 'stop' ? !['withdrawn', 'suppressed'].includes(p.st) : p.st !== st)) return false;
    if (!q) return true;
    return [p.first, p.last, p.email, ...(p.tags || [])].some(x =>
      String(x || '')
        .toLowerCase()
        .includes(q),
    );
  });
}
export const personName = p => [p.first, p.last].filter(Boolean).join(' ').trim() || p.email || 'No name';
/** every tag in use, most used first */
export function tagsOf(list) {
  /** @type {Record<string, number>} */
  const n = {};
  for (const p of list || []) for (const t of p.tags || []) n[t] = (n[t] || 0) + 1;
  return Object.keys(n).sort((a, b) => n[b] - n[a] || a.localeCompare(b));
}
/** a tag as it is kept: small letters, no commas, 30 at most */
export const tagClean = t =>
  String(t || '')
    .replace(/[,\n\r\t<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .slice(0, 30);
export const mkTagsClean = text =>
  [
    ...new Set(
      String(text || '')
        .split(/[,;\n]/)
        .map(tagClean)
        .filter(Boolean),
    ),
  ].slice(0, 50);

// ---------- a consent record, in words ----------
export const SAY_HOW = [
  ['site', 'They signed up on my website or a form of mine'],
  ['person', 'They asked me in person, by message or by email'],
  ['clients', 'They are or were my clients and asked for my emails'],
  ['other', 'Another way (say how below)'],
];
export const IMPORT_V = 'import-1';
/** the sentence a coach confirms when they state consent for people */
export const IMPORT_SAY =
  'I confirm that each of these people asked to get marketing email from me, and that I can show how and when if I am asked. I know that emailing people who did not ask breaks the law and Ember’s terms.';
export const IMPORT_NOTE =
  'Ember keeps your statement with each person as “stated by you”. It never brings back anyone who unsubscribed, complained or whose address bounced. Bought or scraped lists are not allowed.';
const day = iso => {
  const d = new Date(iso);
  return isNaN(+d) ? '' : d.toLocaleDateString('en-IE', { day: 'numeric', month: 'short', year: 'numeric' });
};
/**
 * One line of a person's consent history.
 * @param {any} c a record from mkt_contact
 */
export function consentLine(c) {
  const on = day(c.at),
    what =
      c.what === 'reply'
        ? 'to be answered about their enquiry'
        : c.what === 'win'
          ? 'to a win of theirs being used'
          : 'to your email';
  if (!c.agreed) {
    if (c.how === 'unsub') return `Unsubscribed by the link in an email, ${on}`;
    if (c.how === 'complaint') return `Marked an email as spam, ${on}`;
    if (c.how === 'ended') return `Your coaching ended, so their switch went off, ${on}`;
    if (c.how === 'app') return `Switched your email off in their own app, ${on}`;
    if (c.how === 'coach') return `Marked unsubscribed or bounced in a list you brought in, ${on}`;
    return `Withdrew, ${on}`;
  }
  if (c.how === 'form')
    return `Ticked the box on a form${c.page ? ' on your page' : ''}${c.wording ? ` (wording ${c.wording})` : ''}${
      c.confirmed_at ? `, and confirmed by email on ${day(c.confirmed_at)}` : `, ${on}`
    }: agreed ${what}`;
  if (c.how === 'app') return `Switched “Email me news” on in their own app, ${on}`;
  if (c.how === 'coach') {
    const s = c.said || {},
      how = (SAY_HOW.find(x => x[0] === s.how) || ['', ''])[1];
    return `Stated by you on ${on}${how ? ': ' + how.replace(/^They /, 'they ').replace(/ \(say how below\)/, '') : ''}${
      s.when ? `, ${s.when}` : ''
    }${s.note ? `. “${s.note}”` : ''}`;
  }
  return `Agreed ${what}, ${on}`;
}

// ---------- a list brought in ----------
const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]{2,}$/;
const norm = s =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
const HEAD = {
  email: ['email', 'emailaddress', 'mail', 'eaddress'],
  first: ['firstname', 'first', 'forename', 'givenname', 'fname'],
  last: ['lastname', 'last', 'surname', 'familyname', 'lname'],
  name: ['name', 'fullname', 'contact', 'contactname', 'subscriber'],
  phone: ['phone', 'phonenumber', 'mobile', 'mobilenumber', 'tel', 'telephone', 'phonenumberphonenumber'],
  tags: ['tags', 'tag', 'groups', 'group', 'segments', 'segment', 'lists', 'list', 'labels'],
  status: [
    'status',
    'emailmarketing',
    'subscribed',
    'state',
    'subscriptionstatus',
    'optin',
    'emailstatus',
    'memberrating',
  ],
};
/** stands for someone who never confirmed @type {any} */
const NEVER = {};
/**
 * Contacts from the rows of a spreadsheet or a pasted list. With a heading row each column is read by its
 * heading; without one, each row's email is the cell that is an address and the name the first other words.
 * Nothing is guessed: a row with no address is counted and left out, the same address twice is once.
 * @param {string[][]} rows
 * @returns {{ rows: Array<{ first: string, last: string, email: string, phone: string, tags: string[], unsub?: boolean, bounced?: boolean }>,
 *   bad: number, twice: number, headed: boolean, marked: number, unsure: number }}
 */
export function readContacts(rows) {
  /** @type {Record<string, number> | null} */
  let at = null,
    start = 0;
  for (let i = 0; i < Math.min((rows || []).length, 5) && !at; i++) {
    const keys = rows[i].map(norm);
    if (rows[i].some(c => EMAIL.test(String(c).trim()))) break;
    /** @type {Record<string, number>} */
    const found = {};
    for (const [k, names] of Object.entries(HEAD))
      for (const n of names) {
        const j = keys.indexOf(n);
        if (j >= 0 && !Object.values(found).includes(j)) {
          found[k] = j;
          break;
        }
      }
    if (found.email !== undefined) {
      at = found;
      start = i + 1;
    }
  }
  // the same address can be in a file twice, or in two of a tool's lists: having unsubscribed or bounced in one of them
  // stands, whichever comes first; never having confirmed one list gives way to having joined another
  const by = new Map();
  let bad = 0,
    twice = 0,
    marked = 0,
    unsure = 0;
  for (let r = start; r < (rows || []).length; r++) {
    const cells = rows[r].map(c => String(c == null ? '' : c).trim());
    if (!cells.some(Boolean)) continue;
    const get = k => (at && at[k] !== undefined ? cells[at[k]] || '' : '');
    let email = (at ? get('email') : cells.find(c => EMAIL.test(c)) || '').toLowerCase(),
      first = get('first'),
      last = get('last');
    if (!EMAIL.test(email) || email.length > 254) {
      bad++;
      continue;
    }
    const status = get('status').toLowerCase(),
      // someone who never confirmed, or was only ever sent receipts, did not ask for a coach's email
      never = /pending|unconfirm|transactional|not subscribed|never subscribed/.test(status),
      unsub = !never && /unsub|opt(ed)?[\s-]?out|^no$|^false$|archiv/.test(status),
      bounced = !never && !unsub && /bounc|clean|invalid|undeliver/.test(status),
      had = by.get(email);
    if (had) twice++;
    if (had && had !== NEVER) {
      if (!had.unsub && !had.bounced && unsub) had.unsub = true;
      if (!had.unsub && !had.bounced && bounced) had.bounced = true;
      continue;
    }
    if (never) {
      by.set(email, NEVER);
      continue;
    }
    if (!first && !last) {
      const name = (
        at ? get('name') : cells.find(c => c && c.toLowerCase() !== email && !/^[+\d][\d\s()-]{5,}$/.test(c)) || ''
      )
        .replace(/\s+/g, ' ')
        .trim();
      first = name.split(' ')[0] || '';
      last = name.split(' ').slice(1).join(' ');
    }
    by.set(email, {
      first: first.slice(0, 40),
      last: last.slice(0, 40),
      email,
      phone: get('phone').slice(0, 24),
      tags: mkTagsClean(get('tags')),
      ...(unsub ? { unsub: true } : {}),
      ...(bounced ? { bounced: true } : {}),
    });
  }
  const out = [];
  for (const x of by.values()) {
    if (x === NEVER) unsure++;
    else out.push(x);
    if (x.unsub || x.bounced) marked++;
  }
  return { rows: out, bad, twice, headed: !!at, marked, unsure };
}
/** the statement as the database takes it, or the reason it is not one yet */
export function sayClean(s) {
  const how = SAY_HOW.some(x => x[0] === (s && s.how)) ? s.how : '',
    when = String((s && s.when) || '')
      .trim()
      .slice(0, 40),
    note = String((s && s.note) || '')
      .trim()
      .slice(0, 200);
  if (!how) return { why: 'Choose how they agreed.' };
  if (!when) return { why: 'Say when they agreed, even roughly: “2025 to 2026”, or “at the March workshop”.' };
  if (how === 'other' && note.length < 4) return { why: 'Say in a few words how they agreed.' };
  if (!s.yes) return { why: 'Tick the box to confirm it.' };
  return { say: { how, when, note, v: IMPORT_V, yes: true } };
}
/** what bringing a list in did, in a sentence or two */
export function importWords(r) {
  const n = (k, one, many) => `${r[k]} ${r[k] === 1 ? one : many}`,
    parts = [];
  parts.push(r.added ? `${n('added', 'person', 'people')} added` : 'Nobody new was added');
  if (r.there) parts.push(`${n('there', 'was', 'were')} already on your list`);
  if (r.stated) parts.push(`${n('stated', 'has', 'have')} your statement on record and can be emailed`);
  if (r.never) parts.push(`${n('never', 'is', 'are')} marked never to email, as the file said`);
  if (r.bad) parts.push(`${n('bad', 'row', 'rows')} had no usable address`);
  return parts.join('. ') + '.';
}

// ---------- who a campaign goes to ----------
export const AUD_WHO = [
  ['', 'Everyone'],
  ['lead', 'Leads'],
  ['client', 'Clients'],
  ['own', 'Your list'],
];
export const AUD_DAYS = [
  [0, 'Any time'],
  [7, 'In the last 7 days'],
  [30, 'In the last 30 days'],
  [90, 'In the last 90 days'],
];
/**
 * Ready-made groups from what happened in Sales. Each is a choice the database works out afresh at the
 * send (`ready` in mkt_audience_rows): a group is the choices, never the people.
 */
export const AUD_READY = [
  ['notnow', 'Said not now', 'Leads you parked to come back to'],
  ['nobook', 'Enquired, never booked', 'In for more than a week with no call booked'],
  ['quiet', 'Went quiet', 'Lost because they stopped replying, over 30 days ago'],
  ['past', 'Past clients', 'People whose coaching with you ended'],
];
export const audReadyName = k => (AUD_READY.find(r => r[0] === k) || ['', ''])[1];
/** @param {any} a @returns {{ who: string, stages: string[], src: string[], tags: string[], days: number, ready?: string, only?: string[] }} */
export function audClean(a) {
  const arr = (v, n) => (Array.isArray(v) ? [...new Set(v.map(x => String(x)).filter(Boolean))].slice(0, n) : []);
  const x = a && typeof a === 'object' ? a : {};
  return {
    who: AUD_WHO.some(w => w[0] === x.who) ? x.who : '',
    stages: arr(x.stages, 20),
    src: arr(x.src, 30),
    tags: arr(x.tags, 50),
    days: AUD_DAYS.some(d => d[0] === +x.days) ? +x.days : 0,
    ...(AUD_READY.some(r => r[0] === x.ready) ? { ready: x.ready } : {}),
    // people ticked one by one in Sales, by the key a contact has here
    ...(arr(x.only, 2000).length ? { only: arr(x.only, 2000) } : {}),
  };
}
/**
 * The group in a sentence.
 * @param {any} aud
 * @param {{ stages?: Array<{ k: string, n: string }>, srcWords?: (k: string) => string }} [names]
 */
export function mkAudWords(aud, names) {
  const a = audClean(aud);
  if (a.only)
    return a.only.length === 1 ? 'The one person you chose in Sales' : `The ${a.only.length} people you chose in Sales`;
  const st = (names && names.stages) || [],
    sw = (names && names.srcWords) || (k => k),
    who =
      {
        '': 'Everyone you hold an email for',
        lead: 'Your leads',
        client: 'Your clients',
        own: 'People on your own list',
      }[a.ready ? 'r' : a.who] ||
      `${audReadyName(a.ready)} (${AUD_READY.find(r => r[0] === a.ready)[2].toLowerCase()})`,
    parts = [];
  if (a.stages.length) parts.push('at ' + a.stages.map(k => (st.find(s => s.k === k) || { n: k }).n).join(' or '));
  if (a.src.length) parts.push('who came from ' + a.src.map(k => sw(k) || k).join(' or '));
  if (a.tags.length) parts.push('tagged ' + a.tags.join(' or '));
  if (a.days) parts.push(`added in the last ${a.days} days`);
  return who + (parts.length ? ', ' + parts.join(', ') : '');
}
/**
 * The count before sending, in words: how many it goes to, who is left out and why, and how long it takes.
 * @param {{ n: number, by: Record<string, number>, left: number, cap: number } | null} r from mkt_audience
 */
export function audCount(r) {
  if (!r) return { n: 0, line: '', out: [], days: 0, wait: '' };
  const n = +r.n || 0,
    out = Object.entries(r.by || {})
      .filter(([k, v]) => k !== 'ok' && v > 0)
      .map(([k, v]) => ({ k, n: +v, w: outWhy(k) })),
    left = Math.max(0, +r.left || 0),
    cap = Math.max(1, +r.cap || 1),
    days = n <= left ? 1 : 1 + Math.ceil((n - left) / cap);
  return {
    n,
    line: n ? `Goes to ${n} ${n === 1 ? 'person' : 'people'}` : 'Nobody in this group can be emailed yet',
    out,
    days,
    wait:
      days > 1
        ? `Your limit is ${cap} a day and ${left} ${left === 1 ? 'is' : 'are'} left today, so it goes out over ${days} days.`
        : '',
  };
}

// ---------- sending ----------
/** why Send, Schedule or a test was refused */
export const sendWhy = k =>
  ({
    empty: 'Give it a subject and some words first.',
    no_test: 'Send yourself a test of this version first, and look at it in your own inbox.',
    nobody: 'Nobody in this group can be emailed yet.',
    locked: 'This one has already gone.',
    too_far: 'Pick a time in the next 90 days.',
    too_many: 'That is ten tests today. Try again tomorrow.',
    email_off: 'Ember cannot send email yet. You can build and save campaigns meanwhile.',
    no_sender:
      'Finish your Email sender first: your from name, a confirmed reply address, your business name and a contact address.',
    marketing_off: 'Campaigns are not switched on yet. You can build, save and test them meanwhile.',
    paused: 'Your email is paused. Open your Email sender to see why.',
    no_consent: 'They have not agreed to your email.',
    suppressed: 'That address cannot be emailed.',
  })[k] || 'That did not work just now. Try again.';
/** what stands between this coach and sending, said once at the top of the page; '' when nothing does */
export const readyLine = k =>
  ({
    email_off:
      'Email is not switched on in Ember yet. You can add contacts and build, save and test campaigns, and send once it is.',
    no_sender:
      'Before you can send, set up your Email sender: your from name, a reply address you confirm, your business name and a contact address.',
    marketing_off:
      'Campaigns are not switched on in Ember yet. You can add contacts and build and test campaigns, and send once they are.',
    paused: 'Your email is paused. Open your Email sender to see why.',
  })[k] || '';
/** is this a time of day people read email? 08:00 to 20:00 where the coach is */
export const goodHour = d => {
  const h = new Date(d).getHours();
  return h >= 8 && h < 20;
};
/** the next 08:00 or later that is inside the day, as a Date */
export function nextGoodTime(from) {
  const d = new Date(from);
  if (goodHour(d)) return d;
  if (d.getHours() >= 20) d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  return d;
}
/** a Date as the value of a datetime-local field */
export const localValue = d => {
  const x = new Date(d),
    p = n => String(n).padStart(2, '0');
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`;
};
export const mkWhenWords = iso => {
  const d = new Date(iso);
  if (isNaN(+d)) return '';
  return (
    d.toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short' }) +
    ', ' +
    d.toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit', hour12: false })
  );
};

/** a campaign's state as a word and a line, for its row @param {any} c from mkt_campaigns */
export function campLine(c) {
  const n = c.n || {},
    ppl = k => `${k} ${k === 1 ? 'person' : 'people'}`;
  if (c.state === 'scheduled')
    return {
      w: 'Scheduled',
      tone: 'wait',
      line: `Goes ${mkWhenWords(c.send_at)}` + (c.note ? `. Waiting: ${sendWhy(c.note)}` : ''),
    };
  if (c.state === 'sending')
    return {
      w: 'Sending',
      tone: 'wait',
      line: `${n.gone || 0} of ${n.to || 0} gone${n.waiting ? `, ${n.waiting} waiting` : ''}`,
    };
  if (c.state === 'sent' || c.state === 'stopped') {
    const bits = [`${c.state === 'stopped' ? 'Stopped' : 'Sent'} ${mkWhenWords(c.sent_at)} to ${ppl(n.gone || 0)}`];
    if (n.delivered) bits.push(`${n.delivered} delivered`);
    if (n.bounced) bits.push(`${n.bounced} bounced`);
    if (n.unsub) bits.push(`${n.unsub} unsubscribed`);
    return {
      w: c.state === 'stopped' ? 'Stopped' : 'Sent',
      tone: c.state === 'stopped' ? 'stop' : 'good',
      line: bits.join(' · '),
    };
  }
  return {
    w: 'Draft',
    tone: 'none',
    line: (c.note ? `Could not go when scheduled: ${sendWhy(c.note)} ` : '') + `Changed ${mkWhenWords(c.updated_at)}`,
  };
}
/** one person's line in the log */
export const LOG_WORDS = {
  delivered: 'Delivered',
  sent: 'Sent',
  waiting: 'Waiting to go',
  bounced: 'Bounced',
  complained: 'Marked as spam',
  unsub: 'Unsubscribed after it',
  failed: 'Did not go',
  out: 'Left out',
  gone: 'Sent',
};
export const LOG_F = [
  ['', 'Everyone'],
  ['delivered', 'Delivered'],
  ['bounced', 'Bounced'],
  ['unsub', 'Unsubscribed'],
  ['out', 'Left out'],
];
export const NO_TRACK =
  'Ember does not count opens or clicks. Delivered, bounced and unsubscribed are what the email service itself reports.';

// ---------- starters and the coach's own templates ----------
// A starter is a shape with prompts in square brackets for the coach to write over. It says nothing as fact:
// no price, date, result or offer is written for them, and the checks stop a campaign that still holds a prompt.
export const CAMP_STARTERS = [
  {
    id: 'news',
    n: 'A monthly note',
    d: 'What is new, one useful thing, one thing to do',
    subject: '[Your subject: the one thing this note is about]',
    preview: '',
    blocks: [
      {
        t: 'p',
        x: 'Hi {first_name},\n\n[One or two lines on what has been happening with you or your clients this month.]',
      },
      { t: 'h', x: '[One useful thing]' },
      { t: 'p', x: '[A tip they can use this week, in three or four sentences.]' },
      { t: 'p', x: '[What you would like them to do next, in one line.]' },
      { t: 'btn', x: 'See my page', u: '{page_link}' },
      { t: 'p', x: '{coach_name}' },
    ],
  },
  {
    id: 'places',
    n: 'Places opening',
    d: 'You are taking on new clients',
    subject: '[Your subject: that you have places, and from when]',
    preview: '',
    blocks: [
      { t: 'p', x: 'Hi {first_name},\n\n[Say that you are taking on new clients, how many and from when.]' },
      { t: 'p', x: '[Who it suits, and what working with you is like, in your own words.]' },
      { t: 'btn', x: 'Book a call', u: '{booking_link}' },
      { t: 'p', x: '{coach_name}' },
    ],
  },
  {
    id: 'back',
    n: 'To people who went quiet',
    d: 'A short, friendly hello to old leads',
    subject: '[Your subject: a plain, friendly line]',
    preview: '',
    blocks: [
      { t: 'p', x: 'Hi {first_name},\n\n[Remind them how you know each other, in one line.]' },
      { t: 'p', x: '[What has changed since, or what you are offering now.]' },
      {
        t: 'p',
        x: 'If now is not the time, no bother at all. You can unsubscribe below and you will not hear from me again.',
      },
      { t: 'btn', x: 'See what I do', u: '{page_link}' },
      { t: 'p', x: '{coach_name}' },
    ],
  },
  {
    id: 'guide',
    n: 'Something useful',
    d: 'A tip or a short guide, nothing to sell',
    subject: '[Your subject: what they will learn]',
    preview: '',
    blocks: [
      { t: 'p', x: 'Hi {first_name},' },
      { t: 'h', x: '[The tip, as a heading]' },
      {
        t: 'p',
        x: '[Why it matters, then how to do it, in short steps. General guidance only: nothing that diagnoses or promises a result.]',
      },
      { t: 'p', x: 'Reply to this email if you have a question. I read every one.\n\n{coach_name}' },
    ],
  },
];
export const CAMP_TPL_MAX = 30;
/** a campaign as a template of the coach's own: the words only, never who it went to */
export const tplOf = (c, name) => ({
  id: 'mt' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
  n: String(name || c.name || 'My template')
    .trim()
    .slice(0, 60),
  subject: String(c.subject || '').slice(0, 90),
  preview: String(c.preview || '').slice(0, 120),
  blocks: JSON.parse(JSON.stringify(c.blocks || [])),
});
/** a new block of a kind, empty */
export const blockNew = t =>
  t === 'btn'
    ? { t, x: '', u: '{page_link}' }
    : t === 'img'
      ? { t, p: '', alt: '' }
      : t === 'hr'
        ? { t }
        : { t, x: '' };
export const BLOCK_WORDS = { h: 'Heading', p: 'Text', btn: 'Button', img: 'Picture', hr: 'Dividing line' };
/** the file name a picture is kept under: nothing of the file's own name */
export const picName = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + '.jpg';

/** what Ember AI is told about who an email is for: the kind of group, never a person */
export const groupWords = aud => {
  const a = audClean(aud);
  if (a.ready)
    return {
      notnow: 'people who enquired and said not now',
      nobook: 'people who enquired but never booked a call',
      quiet: 'people who enquired and then stopped replying',
      past: 'people the coach used to coach',
    }[a.ready];
  return {
    '': 'everyone who asked for the coach’s email',
    lead: 'people who enquired but are not clients yet',
    client: 'the coach’s current clients',
    own: 'people on the coach’s own mailing list',
  }[a.who];
};
export const AI_NOTE =
  'Only what you write here goes to Ember AI, with the words on your page and your writing style if you have described it. No contact’s name or address is sent. You read and change the draft before anything is sent.';
