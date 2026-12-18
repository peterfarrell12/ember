// @ts-check
// Sales, rebuilt (owner's approval, 17 December 2026, "Approve as recommended", of "Sales, rebuilt: the plan":
// https://claude.ai/artifact/Tz1icb82zw2t6CNXqP98Tp), round 1: the rules behind a lead's page as one journey
// and one next move, Today's "Work my list", adding a lead in one line and the one Setup page. The screens
// are in 08vz-salesone.js.
//
// The rules that hold through all of it:
//   - everything here is worked out by rules on the device, never by Ember AI
//   - the next move is a suggestion with buttons: nothing moves, is sent or is set without a press
//   - a line typed into quick add is only ever split into the fields the full form has; nothing is guessed
//     beyond what the words plainly say, and every part can be changed before the person is added

import { SL_SRC, SL_OPEN, igKey, phoneKey, emailOk, leadDay, tagsClean, isQuiet, leadQuiet } from './sales.js';

/* ---------- adding a lead in one line ---------- */
/** Words that say where someone came from, to the source they mean. The longest phrase is tried first. */
export const QA_SRC_WORDS = /** @type {[string, string, number?][]} */ ([
  ['story', 'story'],
  ['stories', 'story'],
  ['reel', 'post', 1],
  ['post', 'post', 1],
  ['bio', 'bio'],
  ['link in bio', 'bio'],
  ['instagram', 'ig'],
  ['insta', 'ig'],
  ['tiktok', 'tt'],
  ['facebook', 'fb'],
  ['youtube', 'yt'],
  ['whatsapp', 'wa'],
  ['dm', 'dm'],
  ['dms', 'dm'],
  ['referral', 'ref'],
  ['referred', 'ref', 2],
  ['a friend', 'friend', 1],
  ['friend', 'friend', 1],
  ['gym', 'gym', 1],
  ['google', 'search'],
  ['search', 'search', 1],
  ['event', 'event', 1],
  ['advert', 'ad', 1],
  ['ad', 'ad', 1],
  ['qr code', 'qr'],
  ['qr', 'qr'],
  ['linkedin', 'li'],
]);
/* the few words that start a phrase about where they came from, so the whole phrase leaves the note */
const QA_LEAD_IN =
  '(?:saw|seen|found me on|found me through|came from|came in from|from|via|on|through|met at|met them at|at)\\s+(?:my|the|a|an|our)?\\s*';
/* words that are never a surname */
const QA_NOT_NAME = new Set(
  'wants want wanted is was from saw seen via on looking interested asked asks has had said says needs need would will and the re to for at in a an my of with who about'.split(
    ' ',
  ),
);
const QA_WORD = /^[\p{L}][\p{L}'’-]{0,39}$/u;
const cap = w => w.charAt(0).toUpperCase() + w.slice(1);

/**
 * A line typed by the coach, split into the fields a lead has: the first one or two words are the name, an
 * @name or an Instagram address is Instagram, a run of seven or more digits is a phone, an address with an @ and
 * a dot is the email, a word from the fixed list of sources (with the words that lead into it, "saw my story")
 * is where they came from, #words are tags, a sum with € £ $ or "worth" is what they might be worth, and the
 * rest is the first note. Read by rules on the device: never by Ember AI.
 * @param {string} text
 * @returns {{ first: string, last: string, ig: string, phone: string, email: string, src: string, value: string,
 *   tags: string[], note: string }}
 */
export function quickParse(text) {
  let s =
    ' ' +
    String(text || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 600) +
    ' ';
  const out = { first: '', last: '', ig: '', phone: '', email: '', src: '', value: '', tags: [], note: '' };
  const take = (re, f) => {
    s = s.replace(re, (...m) => {
      const keep = f(...m);
      return keep == null ? ' ' : keep;
    });
  };
  // an email first, so its @ is not read as an Instagram name
  take(/\s([^\s@]+@[^\s@]+\.[^\s@,;]+)(?=[\s,;])/, (m, e) => {
    const v = e.replace(/[.,;]+$/, '');
    if (!emailOk(v)) return m;
    out.email = v.toLowerCase();
  });
  take(/\s(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?=[\s,;])/i, (m, n) => {
    out.ig = igKey(n);
  });
  if (!out.ig)
    take(/\s@([A-Za-z0-9._]{1,30})(?=[\s,;])/, (m, n) => {
      const v = igKey(n.replace(/\.+$/, ''));
      if (!v) return m;
      out.ig = v;
    });
  take(/\s(\+?[0-9][0-9 ()-]{5,22}[0-9])(?=[\s,;])/, (m, p) => {
    if (p.replace(/\D/g, '').length < 7 || !phoneKey(p)) return m;
    out.phone = p
      .replace(/[^0-9+ ]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  });
  take(
    /\s(?:worth\s+)?[€£$]\s?(\d{1,6}(?:[.,]\d{1,2})?)(?=[\s,;.])|\sworth\s+(\d{1,6}(?:[.,]\d{1,2})?)(?=[\s,;.])/i,
    (m, a, b) => {
      out.value = String(a || b).replace(',', '.');
    },
  );
  const tags = [];
  take(/\s#([\p{L}0-9_-]{1,24})(?=[\s,;.])/gu, (m, t) => {
    tags.push(t);
  });
  out.tags = tagsClean(tags);
  // where they came from: one source, the first named
  const words = [...QA_SRC_WORDS].sort((a, b) => b[0].length - a[0].length);
  // a word that is also an everyday word (the gym, a post) counts only after the words that lead into it
  for (const [w, k, needs] of words) {
    const re = new RegExp(
      '\\s' + '(?:' + QA_LEAD_IN + ')' + (needs === 1 ? '' : '?') + w.replace(/ /g, '\\s+') + '(?=[\\s,;.!?])',
      'i',
    );
    if (re.test(s)) {
      out.src = SL_SRC.some(x => x[0] === k) ? k : '';
      // "referred by Jo" says who, so it stays in the note
      if (needs !== 2) s = s.replace(re, ' ');
      break;
    }
  }
  // the name: the first word, and the second when it reads as a surname (capitalised, or everything typed in
  // small letters); a word such as "wants" or "from" is never a name
  const toks = s.trim().split(' ').filter(Boolean);
  const bare = w => (w || '').replace(/[,;:]$/, '');
  const named = w => QA_WORD.test(bare(w)) && !QA_NOT_NAME.has(bare(w).toLowerCase());
  if (named(toks[0])) {
    const first = bare(toks.shift());
    out.first = cap(first);
    const lower = /^\p{Ll}/u.test(first);
    if (named(toks[0]) && (/^\p{Lu}/u.test(toks[0]) || lower)) out.last = cap(bare(toks.shift()));
  }
  out.note = toks
    .join(' ')
    .replace(/\s+([,;.!?])/g, '$1')
    .replace(/^[\s,;:.\-–]+|[\s,;:\-–]+$/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 2000);
  return out;
}
/** The parts of a quick add as chips, in the order they are shown. */
export const QA_PARTS = [
  ['first', 'First'],
  ['last', 'Last'],
  ['ig', 'Instagram'],
  ['phone', 'Phone'],
  ['email', 'Email'],
  ['src', 'From'],
  ['value', 'Worth'],
  ['tags', 'Tags'],
  ['note', 'Note'],
];

/* ---------- the journey: where they are, and how long each stage took ---------- */
/**
 * The stages a lead goes through, each marked done, now or ahead, with the days spent in it where the
 * timeline says. Lost and Not now are shown only when that is where they are, at the end.
 * @param {{ k: string, n: string, kind: string }[]} stages
 * @param {{ stage: string, kind: string, at: string, stageAt?: string }} l
 * @param {{ kind: string, at: string, body?: any }[]} [events] newest first, as sales_lead gives them
 * @param {number} [now]
 */
export function stageJourney(stages, l, events = [], now = Date.now()) {
  const side = ['lost', 'nurture'];
  const path = (stages || []).filter(s => !side.includes(s.kind) || s.k === l.stage);
  const here = path.findIndex(s => s.k === l.stage);
  // when each stage was entered: the lead's own start for the first, then every move on the timeline
  const moves = (events || [])
    .filter(e => e.kind === 'stage' && e.body && e.body.to)
    .map(e => ({ k: e.body.to, t: new Date(e.at).getTime() }))
    .filter(m => !isNaN(m.t))
    .sort((a, b) => a.t - b.t);
  const start = new Date(l.at).getTime();
  const entered = {};
  if (path[0] && !isNaN(start)) entered[path[0].k] = start;
  const order = [{ k: (path[0] || {}).k, t: start }, ...moves];
  const days = ms => Math.max(0, Math.round(ms / 864e5));
  return path.map((s, i) => {
    const state = here < 0 ? 'ahead' : i < here ? 'done' : i === here ? 'now' : 'ahead';
    let d = null;
    if (state === 'now') {
      const t = new Date(l.stageAt || l.at).getTime();
      if (!isNaN(t)) d = days(now - t);
    } else if (state === 'done') {
      // the last time they came into this stage, until the next move after it
      const j = order.map(o => o.k).lastIndexOf(s.k);
      if (j >= 0 && order[j + 1] && !isNaN(order[j].t)) d = days(order[j + 1].t - order[j].t);
    }
    return { k: s.k, n: s.n, kind: s.kind, state, days: d };
  });
}
/** "today", "1 day", "5 days" */
export const stageDays = d => (d == null ? '' : d === 0 ? 'today' : d === 1 ? '1 day' : d + ' days');

/* ---------- the next move ---------- */
/**
 * The one thing to do now about a lead, by rules, first that applies: a call that is over and needs its
 * outcome, a call within a day to get ready for, a follow-up due, someone new to answer, someone who wrote
 * last, Call booked with no call, after the call, an offer to follow up, a later call or follow-up, going
 * quiet, then setting the next step. Won, Lost and Not now say where things stand.
 * `k` names the buttons the page draws; `why` is one sentence on why this is next.
 * @param {any} l the lead
 * @param {{ now?: number, tasks?: any[], calls?: any[], quietDays?: number, canBook?: boolean, sold?: boolean }} [ctx]
 * @returns {{ k: string, head: string, why: string, task?: any, call?: any }}
 */
export function nextMove(l, ctx = {}) {
  const now = ctx.now || Date.now(),
    day = leadDay(now),
    first = l.first || 'them',
    tasks = (ctx.tasks || (l.next ? [l.next] : []))
      .filter(t => t && !t.doneAt)
      .sort((a, b) => (a.due + (a.tm || '')).localeCompare(b.due + (b.tm || ''))),
    calls = (ctx.calls || []).filter(c => c.lead === l.id && !c.cancelledAt),
    end = c => new Date(c.at).getTime() + (c.mins || 30) * 6e4,
    over = calls.filter(c => !c.outcome && end(c) <= now).sort((a, b) => end(b) - end(a))[0],
    up = calls
      .filter(c => !c.outcome && end(c) > now)
      .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())[0],
    task = tasks[0];
  if (l.kind === 'won') {
    if (l.link)
      return {
        k: 'client',
        head: `${first} is a client now`,
        why: 'They accepted your invitation. Their coaching is on their page in Clients.',
      };
    if (l.code)
      return {
        k: 'invited',
        head: `Waiting for ${first} to accept`,
        why: 'The invitation is made. Once they accept they are a client, and what they answered here goes with them.',
      };
    return {
      k: 'invite',
      head: `Invite ${first} to Ember`,
      why: 'They said yes. An invitation makes them a client once they accept, and they choose what to share with you.',
    };
  }
  if (l.kind === 'lost')
    return {
      k: 'lost',
      head: 'Not going ahead',
      why: 'They are kept here so you can see what loses you people. Move them back if they get in touch again.',
    };
  if (l.kind === 'nurture') {
    if (l.backOn && l.backOn <= day)
      return { k: 'back', head: `Come back to ${first} today`, why: 'You said not now, until today.' };
    return {
      k: 'later',
      head: l.backOn ? `Back to ${first} on ${l.backOn}` : 'Not now',
      why: 'Nothing to do until then. They are on your Today that morning.',
    };
  }
  if (over)
    return {
      k: 'outcome',
      head: 'Did they show?',
      why: `The ${over.n || 'call'} was due to end ${Math.round((now - end(over)) / 6e4) < 90 ? 'a little while ago' : 'earlier'}. Say how it went and Ember moves them on.`,
      call: over,
    };
  if (up && new Date(up.at).getTime() - now < 864e5)
    return {
      k: 'prep',
      head: `Get ready for the ${up.n || 'call'}`,
      why: 'It is within a day. Everything they told you is on one screen.',
      call: up,
    };
  if (task && task.due <= day)
    return {
      k: 'task',
      head: task.what,
      why: task.due < day ? `This was for ${task.due}.` : 'You said you would do this today.',
      task,
    };
  if (l.kind === 'new' && !l.firstTouch)
    return {
      k: 'reply',
      head: `Reply to ${first}`,
      why: 'They asked and have not heard from you yet. The first reply matters most.',
    };
  if (l.lastDir === 'them') return { k: 'answer', head: `Answer ${first}`, why: 'They wrote last.' };
  if (l.kind === 'booked' && !up)
    return { k: 'book', head: 'Book the call', why: 'They are in Call booked, but no call is booked in Ember.' };
  if (l.kind === 'showed' && !ctx.sold)
    return {
      k: 'close',
      head: 'Say how the call ended',
      why: 'They turned up. Did they say yes, take your offer away, or not go ahead?',
    };
  if (l.kind === 'offer')
    return {
      k: 'chase',
      head: `Follow up on your offer to ${first}`,
      why: 'They have your offer. A day and a time to come back to them keeps it from going quiet.',
    };
  if (up)
    return { k: 'call', head: `The ${up.n || 'call'} is booked`, why: 'Nothing else to do until then.', call: up };
  if (task) return { k: 'wait', head: task.what, why: `Planned for ${task.due}.`, task };
  if (SL_OPEN.includes(l.kind) && isQuiet(l, now, ctx.quietDays))
    return {
      k: 'quiet',
      head: `${first} has gone quiet`,
      why: `Nothing said for ${leadQuiet(l, now)} days and nothing planned.`,
    };
  return {
    k: 'plan',
    head: 'Set the next step',
    why: 'People are won on the follow-up: say what you will do, and when.',
  };
}

/* ---------- Work my list ---------- */
/** Today's people in the order to work through them, each once: new, due, waiting, to come back to, quiet. */
export function workList(groups) {
  const seen = new Set(),
    out = [];
  for (const k of ['fresh', 'due', 'waiting', 'back', 'quiet'])
    for (const l of (groups && groups[k]) || [])
      if (!seen.has(l.id)) {
        seen.add(l.id);
        out.push(l.id);
      }
  return out;
}

/* ---------- the conversation ---------- */
/** What the team and the lead said, as bubbles; everything else on the timeline as a quiet line between them. */
export const BUBBLE_KINDS = ['talk', 'applied'];
/**
 * The timeline, oldest first, for a conversation that reads down to the box at its foot.
 * @param {{ id: any, kind: string, at: string, body?: any }[]} events newest first
 */
export function convoOrder(events) {
  return [...(events || [])].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

/* ---------- the Setup page ---------- */
/**
 * What Sales asks to be set up, each row ticked from what is saved. Nothing here saves: each row opens the
 * editor that was already there.
 * @param {any} settings the workspace's settings body
 * @param {{ types?: number, offers?: number, scripts?: boolean, qual?: number, forms?: number, cadence?: boolean,
 *   reply?: boolean, fit?: number, team?: number, stages?: boolean }} f
 */
export function setupRows(settings, f = {}) {
  return [
    {
      k: 'calls',
      grp: 'work',
      n: 'Your booking',
      did: (f.types || 0) > 0,
      say: f.types
        ? `${f.types} kind${f.types === 1 ? '' : 's'} of call`
        : 'How long a first call is and the hours you take them',
    },
    {
      k: 'offers',
      grp: 'work',
      n: 'What you sell',
      did: (f.offers || 0) > 0,
      say: f.offers ? `${f.offers} on your list` : 'What a yes is worth, how long, and the plan to pay',
    },
    {
      k: 'stages',
      grp: 'work',
      n: 'Stages',
      did: true,
      say: f.stages ? 'Your own stages' : 'Ember’s seven, ready to use',
    },
    {
      k: 'scripts',
      grp: 'yours',
      n: 'Scripts',
      did: !!f.scripts,
      say: f.scripts ? 'Your own words' : 'Ember’s examples, to make yours',
    },
    {
      k: 'qual',
      grp: 'yours',
      n: 'Questions you ask',
      did: (f.qual || 0) > 0,
      say: f.qual ? `${f.qual} question${f.qual === 1 ? '' : 's'}` : 'What you want to know before a call',
    },
    {
      k: 'forms',
      grp: 'yours',
      n: 'Forms for leads',
      did: (f.forms || 0) > 0,
      say: f.forms ? `${f.forms} form${f.forms === 1 ? '' : 's'}` : 'Questions a lead answers from a link',
    },
    {
      k: 'follow',
      grp: 'yours',
      n: 'Following up and replying',
      did: !!(f.cadence || f.reply),
      say: 'When the next touch is offered, and your hours for replying',
    },
    {
      k: 'fit',
      grp: 'yours',
      n: 'A good fit',
      did: (f.fit || 0) > 0,
      say: f.fit ? 'Counted from your questions' : 'Which answers mark someone a strong fit',
    },
  ];
}
export const SETUP_GROUPS = [
  ['work', 'Get it working'],
  ['yours', 'Make it yours'],
];
