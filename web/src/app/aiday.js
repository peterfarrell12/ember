// @ts-check
/* The Ember AI page's agents, the rules only (build of 18 December 2026, "Ember AI: the research and the improved
   feature set": https://claude.ai/artifact/CJ9cW9JFWXtZKD9eStSqq5). Three things a coach asked for that Ember AI
   did not do: a day's jobs with a draft for each (Your day), a read of the business figures with a month's review
   (Your numbers), and posts from a sales call. Everything here is worked out by rules from what the app already
   holds: which jobs, in which order, what moved, what is said since last time. Ember AI only writes the words of a
   draft or a read, on a press, and the server's own check (supabase/functions/_shared/agents.js) runs again in the
   app. Nothing here draws, stores or sends anything. */
import { RATE_MIN, figText, GRADE_WORD } from './bizkpi.js';
export {
  numbersReadCheck,
  monthReviewCheck,
  callContentCheck,
  scrubNames,
  numbersIn,
} from '../../../supabase/functions/_shared/agents.js';

/* ---------- Your day ---------- */

/** How long a draft waits, and how many are kept. */
export const DRAFT_DAYS = 14;
export const DRAFT_MAX = 30;
/** "Draft the lot" writes at most this many at one press. */
export const LOT_MAX = 10;
/** The most jobs the card lists. */
export const DAY_MAX = 25;

/** The kinds of job, in the order the day is worked: who is waiting on a reply first. */
export const JOB_KINDS = {
  ck: { order: 0, draft: true, one: 'check-in to answer', many: 'check-ins to answer', go: 'Review' },
  msg: { order: 1, draft: true, one: 'message to answer', many: 'messages to answer', go: 'Reply' },
  lead: { order: 2, draft: true, one: 'lead to get back to', many: 'leads to get back to', go: 'Open' },
  step: { order: 3, draft: false, one: 'step from your month plan', many: 'steps from your month plan', go: 'Open' },
  other: { order: 4, draft: false, one: 'other thing', many: 'other things', go: 'Open' },
};
/** @typedef {keyof typeof JOB_KINDS} JobKind */

/**
 * The kind of a To do row, from its id: a check-in in, a message unread, a new lead or a follow-up due in Sales.
 * A row Sales owes money on, a client slipping and the rest are jobs too, with nothing to draft.
 * @param {string} id
 * @returns {JobKind}
 */
export function jobKind(id) {
  const s = String(id || '');
  if (s.startsWith('ck:')) return 'ck';
  if (s.startsWith('msg:')) return 'msg';
  // Sales' own rows: "sl:<lead>:<N|F|C>:<day>" for a new lead, a follow-up due and a lead to come back to
  if (/^sl:[^:]+:[NFC]:/.test(s)) return 'lead';
  if (s.startsWith('step:')) return 'step';
  return 'other';
}

/**
 * The day's jobs: the To do rows (`coQueue` in the app) and the steps of the month plan, each once, in the order
 * the day is worked and within a kind in the To do's own order. A draft kept for a job rides on it.
 * @param {Array<{ id: string, what?: string, why?: string, name?: string, c?: any }>} rows
 * @param {{ drafts?: Array<{ id: string }>, steps?: Array<{ id: string, what: string, why?: string }>, max?: number }} [o]
 */
export function dayJobs(rows, o = {}) {
  const drafts = o.drafts || [],
    seen = new Set(),
    out = [];
  const all = rows.concat((o.steps || []).map(s => ({ ...s, name: 'You' })));
  all.forEach((r, i) => {
    if (!r || !r.id || seen.has(r.id)) return;
    seen.add(r.id);
    const k = jobKind(r.id);
    out.push({
      id: r.id,
      k,
      i,
      name: r.name || (r.c && r.c.name) || '',
      what: r.what || '',
      why: r.why || '',
      draft: drafts.find(d => d.id === r.id) || null,
    });
  });
  return out.sort((a, b) => JOB_KINDS[a.k].order - JOB_KINDS[b.k].order || a.i - b.i).slice(0, o.max || DAY_MAX);
}

/**
 * The drafts to keep: none older than DRAFT_DAYS, none whose job has gone (the check-in was answered, the
 * message read, the lead moved on), the newest DRAFT_MAX.
 * @template {{ id: string, at: number }} D
 * @param {D[]} drafts
 * @param {string[] | null} jobIds the jobs there are now; null keeps every job
 * @param {number} now
 * @returns {D[]}
 */
export function keepDrafts(drafts, jobIds, now) {
  const ids = jobIds ? new Set(jobIds) : null,
    old = now - DRAFT_DAYS * 864e5;
  return (drafts || [])
    .filter(d => d && d.id && d.at >= old && (!ids || ids.has(d.id)))
    .sort((a, b) => b.at - a.at)
    .slice(0, DRAFT_MAX);
}

/**
 * What "Draft the lot" will do, said before it does it: how many drafts, and that each is one of the day's
 * allowance. `left` is what is left today, or null when the app does not know.
 * @param {Array<{ k: JobKind, draft: any }>} jobs
 * @param {number | null} left
 * @returns {{ n: number, of: number, words: string }}
 */
export function lotPlan(jobs, left) {
  const todo = jobs.filter(j => JOB_KINDS[j.k].draft && !j.draft).length,
    room = left == null ? LOT_MAX : Math.max(0, left),
    n = Math.min(todo, room, LOT_MAX);
  if (!todo) return { n: 0, of: 0, words: 'Every job that can have a draft has one.' };
  if (!n)
    return { n: 0, of: todo, words: 'Nothing is left of today’s Ember AI allowance. It starts again at midnight.' };
  const one = n === 1,
    rest = todo - n;
  return {
    n,
    of: todo,
    words:
      `Ember AI will write ${one ? 'a draft' : n + ' drafts'}, one for ${one ? 'the first job' : 'each of the first ' + n + ' jobs'}. ` +
      `${one ? 'It uses' : 'They use'} ${n} of ${left == null ? 'today’s allowance' : 'the ' + left + ' left today'}. ` +
      (rest ? `${rest} more can be drafted one at a time. ` : '') +
      'Nothing is sent: each draft waits for you.',
  };
}

const plural = (n, one, many) => (n === 1 ? '1 ' + one : n + ' ' + many);
const joinAnd = list =>
  list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];

/**
 * "Since you were last here": the jobs that were not on the list the last time the coach opened the page,
 * counted by kind. Empty on a first visit, and when nothing is new.
 * @param {string[] | null | undefined} prevIds
 * @param {Array<{ id: string, k: JobKind }>} jobs
 */
export function sinceLine(prevIds, jobs) {
  if (!prevIds) return '';
  const was = new Set(prevIds),
    fresh = jobs.filter(j => !was.has(j.id) && j.k !== 'step'),
    by = /** @type {Record<string, number>} */ ({});
  for (const j of fresh) by[j.k] = (by[j.k] || 0) + 1;
  const parts = /** @type {JobKind[]} */ (['ck', 'msg', 'lead', 'other'])
    .filter(k => by[k])
    .map(k =>
      k === 'ck'
        ? plural(by[k], 'check-in came in', 'check-ins came in')
        : k === 'msg'
          ? plural(by[k], 'client wrote', 'clients wrote')
          : k === 'lead'
            ? plural(by[k], 'lead needs you', 'leads need you')
            : plural(by[k], 'other thing came up', 'other things came up'),
    );
  return parts.length ? 'Since you were last here: ' + joinAnd(parts) + '.' : '';
}

/** The day's jobs in one line, counted by kind: "3 check-ins to answer, 2 messages to answer". */
export function jobsLine(jobs) {
  const by = /** @type {Record<string, number>} */ ({});
  for (const j of jobs) by[j.k] = (by[j.k] || 0) + 1;
  const parts = /** @type {JobKind[]} */ (['ck', 'msg', 'lead', 'step', 'other'])
    .filter(k => by[k])
    .map(k => plural(by[k], JOB_KINDS[k].one, JOB_KINDS[k].many));
  return parts.length ? joinAnd(parts) + '.' : 'Nothing is waiting for you.';
}

/* ---------- Your numbers ---------- */

/** Reads kept with their figures, newest first; a read of the sample business is never kept. */
export const READS_MAX = 8;

const numOf = (f, val) => {
  if (!val || val.v == null) return null;
  return f.kind === 'rate' ? Math.round(val.v * 100) : Math.round(val.v * 100) / 100;
};

/**
 * Each figure Command counted for the period, as a line Ember AI is given and a row the card draws: the figure
 * now, the period before, the target and the grade, in words. A rate with fewer than RATE_MIN behind it is
 * said as "3 of 4" and called too few. Money only where the app draws money (`money` false inside the phone apps).
 * @param {{ figs: any[], v: any, was: any, tgt: any, g: any, set: { cur: string } }} m Command's model (bkModel)
 */
export function figRows(m) {
  return m.figs
    .filter(f => m.v[f.k])
    .map(f => {
      const now = m.v[f.k],
        was = m.was && m.was[f.k],
        few = f.kind === 'rate' && (now.of || 0) < RATE_MIN,
        tgt = m.tgt && m.tgt[f.k],
        g = m.g && m.g[f.k];
      return {
        k: f.k,
        n: f.n,
        now: figText(f, now, m.set.cur),
        was: was && (was.v != null || was.of != null) ? figText(f, was, m.set.cur) : '',
        tgt:
          tgt != null
            ? f.kind === 'rate'
              ? Math.round(tgt) + '%'
              : f.kind === 'money'
                ? figText(f, { v: tgt }, m.set.cur)
                : String(tgt)
            : '',
        grade: g ? GRADE_WORD[g] : '',
        few,
        money: f.kind === 'money',
      };
    });
}

/**
 * Every number a read may use: each figure now and before (a rate as a whole percentage, with its count and of),
 * each target, and each figure's change on the period before, as it stands and as a whole percentage. Sent with
 * the request and checked against the reply on the server and here: nothing else may be said.
 * @param {{ figs: any[], v: any, was: any, tgt: any }} m
 * @returns {number[]}
 */
/** True when nothing has been counted but noughts, now or before: there is nothing for Ember AI to read. */
export const allNought = m =>
  m.figs.every(f => [m.v[f.k], m.was && m.was[f.k]].every(val => !val || (!numOf(f, val) && !val.n && !val.of)));

export function readNums(m) {
  const out = [];
  for (const f of m.figs) {
    const a = numOf(f, m.v[f.k]),
      b = numOf(f, m.was && m.was[f.k]);
    for (const val of [m.v[f.k], m.was && m.was[f.k]]) {
      const x = numOf(f, val);
      if (x != null) out.push(x);
      if (val && val.n != null) out.push(val.n);
      if (val && val.of != null) out.push(val.of);
    }
    if (a != null && b != null) {
      out.push(Math.round(Math.abs(a - b) * 100) / 100);
      if (b) out.push(Math.round(Math.abs(((a - b) / b) * 100)));
    }
    if (m.tgt && m.tgt[f.k] != null) out.push(Math.round(m.tgt[f.k] * 100) / 100);
  }
  return [...new Set(out)];
}

/** The figures as Ember AI is told them, one line each. */
export function figsLine(rows) {
  return rows
    .map(
      r =>
        `${r.n}: ${r.now}${r.few ? ' (too few for a rate)' : ''}${r.was ? ', the period before ' + r.was : ''}${r.tgt ? ', target ' + r.tgt : ''}${r.grade ? ' (' + r.grade + ')' : ''}`,
    )
    .join('; ');
}

/**
 * What moved most against the period before, by rules: the largest changes for its size, a rate only when both
 * periods have RATE_MIN behind them, nothing that did not change. Up to `max`.
 * @param {{ figs: any[], v: any, was: any, set: { cur: string } }} m
 * @param {number} [max]
 * @returns {Array<{ k: string, n: string, now: string, was: string, up: boolean, words: string }>}
 */
export function movedMost(m, max = 3) {
  const out = [];
  for (const f of m.figs) {
    const a = m.v[f.k],
      b = m.was && m.was[f.k];
    if (!a || !b || a.v == null || b.v == null) continue;
    if (f.kind === 'rate' && ((a.of || 0) < RATE_MIN || (b.of || 0) < RATE_MIN)) continue;
    const d = a.v - b.v;
    if (!d) continue;
    const size = Math.abs(d) / Math.max(Math.abs(b.v), f.kind === 'rate' ? 0.2 : 1),
      up = d > 0,
      good = (f.dir || 1) === 1 ? up : !up,
      now = figText(f, a, m.set.cur),
      was = figText(f, b, m.set.cur);
    out.push({ k: f.k, n: f.n, now, was, up, good, size, words: `${f.n} ${up ? 'up' : 'down'}, ${was} to ${now}` });
  }
  return out
    .sort((x, y) => y.size - x.size)
    .slice(0, max)
    .map(({ size, ...x }) => x);
}

/**
 * A month plan as kept: three items, each kept, changed or left by the coach, and a step done or not. What Ember AI
 * suggested is never kept unless the coach kept it.
 * @param {any} p
 * @returns {{ month: string, at: number, items: Array<{ change: string, step: string, measure: string, figure: string, done: boolean }> } | null}
 */
export function monthPlanClean(p) {
  if (!p || typeof p !== 'object' || !/^\d{4}-\d{2}$/.test(String(p.month || ''))) return null;
  const s = (x, n) =>
    String(x == null ? '' : x)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, n);
  const items = (Array.isArray(p.items) ? p.items : [])
    .map(x => ({
      change: s(x && x.change, 200),
      step: s(x && x.step, 200),
      measure: s(x && x.measure, 160),
      figure: s(x && x.figure, 200),
      done: !!(x && x.done),
    }))
    .filter(x => x.change)
    .slice(0, 3);
  return items.length ? { month: p.month, at: +p.at || 0, items } : null;
}

/**
 * The plan's steps not yet done, as jobs for the day: "step:<month>:<i>". Only the month the plan is for and the
 * one after it (a plan made at the start of a month is for that month).
 * @param {ReturnType<typeof monthPlanClean>} plan
 * @param {string} todayKey YYYY-MM-DD
 */
export function monthPlanSteps(plan, todayKey) {
  if (!plan) return [];
  const mon = todayKey.slice(0, 7);
  if (plan.month !== mon) {
    const [y, m] = plan.month.split('-').map(Number),
      next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
    if (next !== mon) return [];
  }
  return plan.items
    .map((x, i) => ({ x, i }))
    .filter(({ x }) => !x.done && x.step)
    .map(({ x, i }) => ({ id: `step:${plan.month}:${i}`, what: x.step, why: x.change }));
}

/** How last month's plan went, for the next review: each item and whether its step was done. Counts only. */
export function monthPlanLast(plan) {
  if (!plan) return '';
  return plan.items.map(x => `${x.change} (first step ${x.done ? 'done' : 'not done'})`).join('; ');
}

/* ---------- posts from a sales call ---------- */

/** The transcript Ember AI is given at most, and the least worth reading. */
export const CALL_TR_MAX = 24000;
export const CALL_TR_MIN = 200;

/** Every sentence on these screens, in one place, drafted for the owner and Cillian to check. */
export const AIDAY_WORDS = {
  dayHow:
    'Your jobs for today, worked out from your To do: check-ins first, then messages, then leads. Ember AI drafts on a press; nothing is sent until you send it.',
  draftKept: 'Drafted by Ember AI · not sent. Kept for 14 days, or until the job is done.',
  numbersHow:
    'Counted by Ember from your own records, as on Coach Command. Ember AI’s read uses only these figures: a line with any other number is taken out.',
  readGuess: 'Possible reasons, not facts. Ember AI sees counts and amounts only, never a person.',
  monthHow:
    'A mentor’s read of the month from your figures: three things to change, each with a first step. Keep, change or leave each one. General business guidance, not financial or tax advice.',
  sample: 'Sample figures: this read is not kept.',
  callHow:
    'Paste the words of a sales call you recorded elsewhere. Names, emails and phone numbers are taken out on this device first, and the words are not kept. Ember AI suggests posts about the topic, never the person.',
  callTick:
    'The person on the call agreed to it being recorded, and to the words being used to plan posts that never name them.',
  callNames: 'Names to take out, such as theirs and their partner’s. Separated by commas.',
  clientLine:
    'Your coach may ask Ember AI to help draft a reply or read your check-in. It is told only what you share with them, never steps, sleep or recovery from a watch, and your coach reads and sends every word themselves.',
};

/**
 * A transcript made ready to send: trimmed, the names the coach listed and every email and phone number taken
 * out, cut to CALL_TR_MAX. Done on the device.
 * @param {string} text
 * @param {string} namesTyped
 * @param {(t: string, n: string[]) => string} scrub
 */
export function callReady(text, namesTyped, scrub) {
  const names = String(namesTyped || '')
    .split(/[,;\n]/)
    .map(x => x.trim())
    .filter(x => x.length > 1)
    .slice(0, 12);
  const t = scrub(
    String(text || '')
      .replace(/\r/g, '')
      .trim(),
    names,
  ).slice(0, CALL_TR_MAX);
  return { t, names, short: t.length < CALL_TR_MIN };
}
