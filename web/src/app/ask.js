// @ts-check
/* Ask Ember AI from anywhere: where the words a coach typed should go, worked out by rules with no request;
   a pipeline filter applied to the leads the app already holds; the suggestions under the Ask box; and what
   can follow an answer. Nothing here draws, stores or sends anything. (Owner's approval, 15 December 2026, of
   "Ask Ember AI and the Ember AI page: the plan": https://claude.ai/artifact/44mfLFLrfsiUPZNYV8bHGk. The
   screens are in 08vz-askai.js; the rules the server also runs are in supabase/functions/_shared/ask.js.) */
export {
  SCOPES,
  scopeOf,
  mayUse,
  LEAD_KINDS,
  LEAD_FIELDS,
  leadFindCheck,
  leadForAsk,
  leadAskCheck,
  LEAD_ASK,
  FACT_HEADS,
  MEM_MAX,
  memoryLines,
} from '../../../supabase/functions/_shared/ask.js';
import { LEAD_FIELDS } from '../../../supabase/functions/_shared/ask.js';

const low = s =>
  String(s || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const HELP =
  /^(how (do|can|could|would|should) (i|we|you)\b|how to\b|where (do|can) (i|we)\b|where (is|are) (the|my)\b|can (i|we)\b|is there (a way|somewhere|anywhere)\b|what (is|are|does) (a |an |the |my )?[a-z -]{2,30}( mean| for| do)?\??$)/;
const MAKE = /^(please )?(build|draft|write|make|create|design|put together|set up|plan)\b/;
const TO_SOMEONE = /\b(reply|message|follow[- ]?up|text|dm|email|note|answer|response)\b/;
const THING =
  /\b(programmes?|programs?|workouts?|sessions?|circuits?|meal ?plans?|menus?|recipes?|guides?|handouts?|cheat ?sheets?|habits?|forms?|check-?ins?|consultations?|questionnaires?)\b/;
const FIGURES =
  /\b(show(-| )?up rate|show rate|close rate|closing rate|conversion|cash( collected| contracted)?|revenue|income|turnover|churn|mrr|retention rate|sales figures|my (numbers|figures|kpis)|how much (did|have) (i|we) (make|made|collect|collected|earn|earned|take|taken))\b/;
const LEADS =
  /\b(leads?|enquir(y|ies)|inquir(y|ies)|pipeline|prospects?|follow[- ]?ups?|going (quiet|cold)|gone (quiet|cold)|(calls?|call) booked|booked (a |in )?calls?|not (been )?answered|no reply)\b/;
const ASKS =
  /^(who|whose|which|show|find|list|anyone|any|clients|leads|how many|what|when|why|is|are|has|have|did|does|do|should|could|would)\b/;
const THEM = /\b(he|she|they|them|her|him|his|hers|their|theirs)\b/;

/**
 * Where the words go. Decided by rules, before any request is made, so one Enter is never more than one.
 *   help     a question about Ember itself, answered from its own notes
 *   build    something to make: handed to that kind's builder (`kind` says which, as `askKind` reads it)
 *   client   a question about the client who is open
 *   lead     a question about the lead who is open
 *   clients  a question about the client list: a filter the app applies
 *   leads    a question about the pipeline: a filter the app applies
 *   figures  a question about the business figures (the numbers agent, once it exists)
 *   open     words for one person with nobody open: the coach is told to open them first
 *   none     not a question: the ordinary search has it
 * @param {string} text
 * @param {{ client?: string, lead?: string, sales?: boolean, seat?: boolean }} [ctx] the first name of the
 *   client or lead who is open, whether the Sales area is on, and whether the person only holds a seat
 * @returns {{ to: 'help'|'build'|'client'|'lead'|'clients'|'leads'|'figures'|'open'|'none' }}
 */
export function askRoute(text, ctx = {}) {
  const t = low(text);
  if (t.length < 4) return { to: 'none' };
  const who = ctx.lead ? 'lead' : ctx.client ? 'client' : '',
    name = low(ctx.lead || ctx.client || '').split(' ')[0],
    aboutThem = !!who && (THEM.test(t) || (!!name && t.includes(name))),
    seat = !!ctx.seat;
  const person = () =>
    who === 'client' && seat ? { to: /** @type {const} */ ('none') } : { to: /** @type {'client'|'lead'} */ (who) };
  // a message to someone: the person who is open, never a builder
  if (MAKE.test(t) && TO_SOMEONE.test(t) && !THING.test(t)) return who ? person() : { to: 'open' };
  if (MAKE.test(t) || (THING.test(t) && !ASKS.test(t) && !/\?$/.test(t)))
    return seat ? { to: 'none' } : { to: 'build' };
  if (HELP.test(t) && !aboutThem) return { to: 'help' };
  if (FIGURES.test(t)) return seat ? { to: 'none' } : { to: 'figures' };
  if (aboutThem) return person();
  const asks = ASKS.test(t) || /\?$/.test(t);
  if (LEADS.test(t) && ctx.sales && asks) return { to: 'leads' };
  if (who && asks) return person();
  if (asks && t.length > 8) return seat ? (ctx.sales ? { to: 'leads' } : { to: 'none' }) : { to: 'clients' };
  return { to: 'none' };
}

const DAY = 86400000;
const daysSince = (at, now) => {
  const t = at ? new Date(at).getTime() : NaN;
  return isFinite(t) ? Math.max(0, Math.floor((now - t) / DAY)) : 9999;
};

/**
 * One lead as the fields a pipeline filter reads, worked out from what the app already holds.
 * @param {any} l a lead as the Sales area holds it
 * @param {{ now?: number, me?: string, today?: string, quiet?: (l: any, now: number) => boolean }} [o]
 */
export function leadFacts(l, o = {}) {
  const now = o.now || Date.now(),
    today = o.today || new Date(now).toISOString().slice(0, 10),
    touch = daysSince(l.lastAt || l.at, now),
    open = ['new', 'working', 'booked', 'showed', 'offer'].includes(l.kind);
  return {
    kind: String(l.kind || ''),
    src: low(l.src),
    tags: (Array.isArray(l.tags) ? l.tags : []).map(low),
    mine: o.me && (l.setter === o.me || l.closer === o.me) ? 1 : 0,
    touch,
    stage: daysSince(l.stageAt || l.at, now),
    due: l.next && l.next.due && String(l.next.due).slice(0, 10) <= today ? 1 : 0,
    booked: l.kind === 'booked' ? 1 : 0,
    quiet: (o.quiet ? o.quiet(l, now) : open && touch >= 3) ? 1 : 0,
    value: Number(l.value) || 0,
  };
}

/**
 * Does a lead match a filter that passed `leadFindCheck`?
 * @param {{ field: string, op?: string, value?: number | string }} f
 * @param {ReturnType<typeof leadFacts>} facts
 */
export function leadMatch(f, facts) {
  if (!f || !Object.hasOwn(LEAD_FIELDS, f.field)) return false;
  if (f.field === 'tag') return facts.tags.includes(low(f.value));
  const v = facts[f.field];
  if (LEAD_FIELDS[f.field].t === 'word') return v === low(f.value);
  const n = Number(f.value);
  return f.op === 'lt' ? v < n : f.op === 'gt' ? v > n : v === n;
}

/**
 * Up to four suggestions under the Ask box, each made from something that is really waiting, so none is
 * offered that would find nobody. A suggestion fills the box; it sends nothing.
 * @param {{ notLogged?: number, waiting?: number, late?: number, unread?: number, quietLeads?: number, dueLeads?: number, client?: string, lead?: string, seat?: boolean }} c
 */
export function askSuggest(c = {}) {
  const out = [];
  if (c.lead) out.push(`What should I say to ${c.lead} next?`);
  if (c.client && !c.seat) out.push(`How has ${c.client}'s week gone?`);
  if (!c.seat) {
    if (c.notLogged) out.push('Who has not logged food this week?');
    if (c.late) out.push('Whose check-in is late?');
    if (c.waiting && !c.late) out.push('Who is waiting on a check-in reply?');
    if (c.unread) out.push('Who has messages I have not read?');
  }
  if (c.dueLeads) out.push('Which leads have a follow-up due?');
  if (c.quietLeads) out.push('Which leads are going quiet?');
  if (!out.length) out.push(c.seat ? 'How do I add a note to a lead?' : 'How do I set a check-in for a client?');
  return out.slice(0, 4);
}

/**
 * What can follow an answer, by its kind: each a button the coach presses, and none of them sends, assigns or
 * changes anything by itself. `reply` says the answer came with words for the person.
 * @param {'help'|'client'|'lead'|'clients'|'leads'|'figures'} kind
 * @param {{ reply?: boolean, matches?: number }} [o]
 * @returns {string[]} keys of ASK_FOLLOW
 */
export function askFollow(kind, o = {}) {
  if (kind === 'client') return [...(o.reply ? ['reply'] : []), 'note', 'copy', 'remember'];
  if (kind === 'lead') return [...(o.reply ? ['copyReply'] : []), 'leadNote', 'copy', 'remember'];
  if (kind === 'clients' || kind === 'leads') return o.matches ? ['open'] : [];
  if (kind === 'help') return ['copy'];
  return [];
}
export const ASK_FOLLOW = {
  reply: 'Put in the reply box',
  copyReply: 'Copy the message',
  note: "Save to this client's notes",
  leadNote: 'Save as a note on this lead',
  open: 'Open who matches',
  copy: 'Copy',
  remember: 'Remember this',
};

/** What the Ask box says when a question about the figures cannot be answered yet. */
export const ASK_NO_FIGURES =
  'Ember AI cannot read your business figures yet. You can ask about your clients, your pipeline, one person who is open, or how to do something in Ember.';
/** What it says when the words are for one person and nobody is open. */
export const ASK_OPEN_FIRST =
  'Open the client or lead this is for, then ask again: Ember AI works from what is on their page.';
