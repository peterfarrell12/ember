// @ts-check
/* The rules behind the simpler Sales ("Build it as shown", approved by the owner 22 December 2026): five groups
   over the owner's own stages, the one line that says why someone is on the list, who needs the coach, and the
   table's order. Nothing here draws, saves or asks Ember AI. The screens are 08vz-salesnew.js. */
import { leadDay, leadName, leadQuiet, srcWords, lostWords, SL_STAGES, SL_STAGES_TEAM } from './sales.js';
import { nextMove } from './salesone.js';

/** The board's columns, by what each stage counts as. Not now and Lost are kept off it. */
export const SN_GROUPS = /** @type {[string, string, string[]][]} */ ([
  ['new', 'New', ['new']],
  ['talk', 'Talking', ['working']],
  ['booked', 'Call booked', ['booked']],
  ['decide', 'Deciding', ['showed', 'offer']],
  ['won', 'Joined', ['won']],
]);
const NAMES = /** @type {Record<string, string>} */ ({ showed: 'Deciding', won: 'Joined' });

/**
 * The stages with plainer names where the owner never chose one: Showed reads Deciding and Won reads Joined. A
 * stage the owner named keeps their name. Keys, kinds and order never change.
 * @template {{ k: string, n: string, kind: string }} T
 * @param {T[]} stages @returns {T[]}
 */
export function plainStages(stages) {
  const given = [...SL_STAGES, ...SL_STAGES_TEAM];
  return (stages || []).map(s =>
    NAMES[s.kind] && given.some(g => g.kind === s.kind && g.n === s.n) ? { ...s, n: NAMES[s.kind] } : s,
  );
}
/** Which column a kind of stage is in; '' for Not now and Lost. @param {string} kind */
export const snGroupOf = kind => (SN_GROUPS.find(g => g[2].includes(kind)) || [''])[0];

const DAY = 864e5;
/** how long someone who joined stays in the list and on the board: after that they are a client, not a lead */
export const SN_WON_DAYS = 30;
/** @param {any} l @param {number} now */
export const joinedLately = (l, now) =>
  l.kind !== 'won' || now - (new Date(l.stageAt || l.lastAt || l.at).getTime() || 0) < SN_WON_DAYS * DAY;

const short = (/** @type {string} */ d, /** @type {number} */ now) => {
  const n = Math.round((Date.parse(d + 'T12:00:00Z') - Date.parse(leadDay(now) + 'T12:00:00Z')) / DAY);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  if (n < 0) return -n + ' days ago';
  return new Date(d + 'T12:00:00Z').toLocaleDateString('en-IE', {
    day: 'numeric',
    month: 'short',
    ...(n < 7 ? { weekday: 'short' } : {}),
    timeZone: 'UTC',
  });
};
/** How long ago, as short as a table wants it. @param {string | undefined} at @param {number} now */
export function agoShort(at, now) {
  const t = at ? new Date(at).getTime() : 0;
  if (!t) return '';
  const m = Math.max(0, Math.floor((now - t) / 6e4));
  if (m < 2) return 'Just now';
  if (m < 60) return m + ' min ago';
  if (m < 1440) return Math.floor(m / 60) + ' h ago';
  const d = Math.floor(m / 1440);
  return d + (d === 1 ? ' day ago' : ' days ago');
}

/**
 * Where someone stands in one line: what they are waiting for or what is planned, whether it needs the coach
 * now, and the one thing to press. The step is nextMove's own, so the list and a person's page never disagree.
 * @param {any} l
 * @param {{ now?: number, calls?: any[], quietDays?: number, wait?: (l: any) => string, when?: (at: string) => string,
 *   stuck?: Record<string, string> }} [ctx] wait: how long a new person has waited, in working time;
 *   stuck: said yes and has not got any further, by id, in words
 * @returns {{ need: boolean, why: string, act: '' | 'draft' | 'nudge' | 'call' | 'end' | 'book' | 'invite' | 'link', move: any }}
 */
export function leadStands(l, ctx = {}) {
  const now = ctx.now || Date.now(),
    move = nextMove(l, { now, calls: ctx.calls || [], quietDays: ctx.quietDays }),
    when = ctx.when || (at => short(leadDay(at), now)),
    stuck = (ctx.stuck || {})[l.id],
    say = (/** @type {boolean} */ need, /** @type {string} */ why, /** @type {any} */ act = '') => ({
      need,
      why,
      act,
      move,
    });
  switch (move.k) {
    case 'reply':
      return say(true, 'Waiting for a first reply' + (ctx.wait ? ', ' + ctx.wait(l) : ''), 'draft');
    case 'answer':
      return say(true, 'They wrote ' + agoShort(l.lastAt, now).toLowerCase(), 'draft');
    case 'task': {
      const due = move.task.due;
      return say(true, `${move.task.what}, ${due < leadDay(now) ? 'was due ' : ''}${short(due, now)}`, 'nudge');
    }
    case 'outcome':
      return say(true, 'Their call is over. Did they show?', 'end');
    case 'prep':
      return say(true, 'Call ' + when(move.call.at), 'call');
    case 'close':
      return say(true, 'Had their call. How did it end?', 'nudge');
    case 'book':
      return say(true, 'No call is booked yet', 'book');
    case 'back':
      return say(true, 'You said you would come back today', 'nudge');
    case 'quiet':
      return say(true, `Quiet for ${leadQuiet(l, now)} days`, 'nudge');
    case 'chase':
      return say(false, 'Has your offer. No follow-up set', 'nudge');
    case 'call':
      return say(false, 'Call ' + when(move.call.at));
    case 'wait':
      return say(false, `${move.task.what}, ${short(move.task.due, now)}`);
    case 'invite':
      return say(!!stuck, stuck || 'Said yes. Not invited yet', 'invite');
    case 'invited':
      return say(!!stuck, stuck || 'Invited, not in yet', l.code ? 'link' : '');
    case 'client':
      return say(!!stuck, stuck || 'A client now');
    case 'later':
      return say(false, l.backOn ? 'Back ' + short(l.backOn, now) : 'Not now');
    case 'lost':
      return say(false, l.lostWhy ? lostWords(l.lostWhy) : 'Not going ahead');
    default:
      return say(false, 'Nothing planned', 'nudge');
  }
}

/* ---------- the table's order ---------- */
export const SN_COLS = /** @type {[string, string][]} */ ([
  ['name', 'Name'],
  ['stage', 'Stage'],
  ['need', 'What is next'],
  ['ago', 'Last contact'],
  ['from', 'Came from'],
  ['worth', 'Worth'],
]);
const touched = (/** @type {any} */ l) => new Date(l.lastAt || l.at || 0).getTime() || 0;
/**
 * The rows in the order asked for. By what is next: those who need the coach first, longest waiting at the top,
 * then the rest with the latest heard from first. Ties keep the same order every time.
 * @param {any[]} leads @param {{ by?: string, up?: boolean }} sort
 * @param {{ stages: { k: string }[], at: (l: any) => { need: boolean } }} ctx
 */
export function sortLeads(leads, sort, ctx) {
  const by = sort.by || 'need',
    turn = sort.up === false ? -1 : 1,
    place = Object.fromEntries(ctx.stages.map((s, i) => [s.k, i])),
    needs = new Map(by === 'need' ? leads.map(l => [l.id, ctx.at(l).need]) : []),
    val = (/** @type {any} */ l) =>
      by === 'name'
        ? leadName(l).toLowerCase()
        : by === 'stage'
          ? (place[l.stage] ?? 99)
          : by === 'from'
            ? (srcWords(l.src) || l.src || '\uffff').toLowerCase()
            : by === 'worth'
              ? -(Number(l.value) || 0)
              : -touched(l);
  return leads
    .map((l, i) => ({ l, i }))
    .sort((a, b) => {
      if (by === 'need') {
        const x = needs.get(a.l.id) ? 0 : 1,
          y = needs.get(b.l.id) ? 0 : 1;
        if (x !== y) return (x - y) * turn;
        return (x === 0 ? touched(a.l) - touched(b.l) : touched(b.l) - touched(a.l)) || a.i - b.i;
      }
      const x = val(a.l),
        y = val(b.l);
      return (x < y ? -1 : x > y ? 1 : 0) * turn || a.i - b.i;
    })
    .map(x => x.l);
}

/* ---------- the board ---------- */
/**
 * Five columns over whatever stages there are. A column's own name is the group's, or the owner's when the group
 * is one stage they named; several stages in one column are told apart on the card.
 * @param {{ k: string, n: string, kind: string }[]} stages @param {any[]} leads
 */
export function fiveCols(stages, leads) {
  return SN_GROUPS.map(([k, n, kinds]) => {
    const own = stages.filter(s => kinds.includes(s.kind)),
      rows = leads.filter(l => kinds.includes(l.kind));
    return {
      k,
      n: own.length === 1 ? own[0].n : n,
      drop: own.length ? own[0].k : '',
      many: own.length > 1,
      rows,
      worth: rows.reduce((a, l) => a + (Number(l.value) || 0), 0),
    };
  }).filter(c => c.drop || c.rows.length);
}

/* ---------- Said yes ---------- */
/**
 * What saying yes to a package puts in Money: the first thing owed is always a part of the sale's plan, so it is in
 * Money from that moment, before they have accepted anything. A package of so many months at a monthly fee
 * owes a part each month; a fee with no end owes its first one, and the client's own term takes the ones after it;
 * one with a deposit or instalments owes those.
 * @param {any} offer @param {string} value typed, or the package's own
 * @returns {{ first: number | null, value: number | null, gen: { value: number, dep?: number, n: number } | null }}
 */
export function yesMoney(offer, value) {
  const num = (/** @type {any} */ v) => {
      const n = Number(String(v == null ? '' : v).replace(',', '.'));
      return v === '' || v == null || !Number.isFinite(n) || n < 0 ? null : n;
    },
    o = offer || {},
    fee = num(o.fee),
    typed = num(value);
  if (fee) {
    const each = typed || fee,
      months = o.every === 'month' ? Math.min(36, Math.max(0, Math.round(Number(o.months)) || 0)) : 0,
      n = months || 1;
    return {
      first: each,
      value: Math.round(each * n * 100) / 100,
      gen: { value: Math.round(each * n * 100) / 100, n },
    };
  }
  const total = typed ?? num(o.value);
  if (!total) return { first: null, value: total, gen: null };
  const dep = Math.min(num(o.dep) || 0, total),
    n = Math.max(1, Math.round(Number(o.inst)) || 1);
  return {
    first: dep || Math.floor((total * 100) / n) / 100,
    value: total,
    gen: { value: total, ...(dep ? { dep } : {}), n },
  };
}

/* ---------- Results ---------- */
/** The report's first line. @param {any} x sales_figures' row @param {string} money what was agreed, in words */
export function resultsLine(x, money = '') {
  const n = Number(x.leads) || 0,
    won = Number(x.won) || 0;
  return `${n} ${n === 1 ? 'lead' : 'leads'}, ${won} joined${money ? ', ' + money : ''}`;
}
