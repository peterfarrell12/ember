// @ts-check
/* The trust lines under everything Ember AI writes for a coach: what it was worked from, who wrote it, and
   which figures are counted and which are guesses. Every line here is made by the app from what it sent,
   never by Ember AI. Nothing here draws, stores or sends anything. (Owner's approval, 15 December 2026, of
   "Ask Ember AI and the Ember AI page: the plan": https://claude.ai/artifact/44mfLFLrfsiUPZNYV8bHGk.) */

const n = (count, one, many) => (count === 1 ? `1 ${one}` : `${count} ${many}`);
const join = list => (list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1]);

/** What is never sent about a client, said the same way everywhere. */
export const NOT_SENT = 'steps, sleep, recovery';

/**
 * The parts of a source line for one output. `kind` is the task's family; `f` is what the app put in the
 * request, as counts and switches, never the content.
 *   client   { name, weeks, days, notes, checkin, shared: { food, train, weight } }
 *   brief    { clients }
 *   checkin  { name, answers, last }
 *   row      { name, why }
 *   chat     { name, messages }
 *   words    {}                       only the coach's own words
 *   question {}                       the question only
 *   help     {}
 *   lead     { name, wrote, notes, calls, facts }
 * @param {'client'|'brief'|'checkin'|'row'|'chat'|'words'|'question'|'help'|'lead'} kind
 * @param {any} [f]
 * @returns {{ from: string, not: string }}
 */
export function sourceParts(kind, f = {}) {
  const who = f.name ? String(f.name).split(' ')[0] : 'this client';
  if (kind === 'client') {
    const sh = f.shared || {},
      what = [sh.food !== false && 'food', sh.train !== false && 'training', sh.weight !== false && 'weigh-ins'].filter(
        Boolean,
      ),
      span = f.days ? `the last ${f.days} days` : n(f.weeks || 0, 'week', 'weeks'),
      parts = [];
    if (what.length && (f.days || f.weeks)) parts.push(`${span} of ${join(what)} ${who} shares`);
    if (f.notes) parts.push(`your ${n(f.notes, 'note', 'notes')}`);
    if (f.checkin) parts.push('their last check-in');
    return { from: parts.length ? join(parts) : `what ${who} shares`, not: NOT_SENT };
  }
  if (kind === 'brief')
    return {
      from: f.clients
        ? `one line of counts for each of ${n(f.clients, 'client', 'clients')}`
        : 'one line of counts for each client',
      not: `${NOT_SENT}, what any message says`,
    };
  if (kind === 'checkin')
    return {
      from: join([
        `${who}'s ${n(f.answers || 0, 'answer', 'answers')} and the figures the check-in carried`,
        ...(f.last ? ['your last reply'] : []),
      ]),
      not: 'anything outside this check-in',
    };
  if (kind === 'row') return { from: `why ${who} is on your list and the week they share`, not: NOT_SENT };
  if (kind === 'chat')
    return {
      from: join([`the week ${who} shares`, `the last ${n(f.messages || 0, 'message', 'messages')}`]),
      not: NOT_SENT,
    };
  if (kind === 'words') return { from: 'your own words', not: "any client's data" };
  if (kind === 'question')
    return {
      from: 'your question only. Ember works out who matches from what it already holds',
      not: f.leads ? "any lead's data" : "any client's data",
    };
  if (kind === 'help') return { from: "Ember's own help notes", not: 'anything about you or your clients' };
  if (kind === 'lead') {
    const parts = [`${who}'s first name, stage and source`];
    if (f.wrote) parts.push('what they wrote');
    if (f.notes) parts.push(`your ${n(f.notes, 'note', 'notes')}`);
    if (f.calls) parts.push(n(f.calls, 'call outcome', 'call outcomes'));
    if (f.facts) parts.push(`your ${n(f.facts, 'business fact', 'business facts')}`);
    return { from: join(parts), not: 'their surname, email, phone number or anything paid' };
  }
  return { from: 'what you gave it', not: '' };
}

/** The source line as one sentence. */
export function sourceLine(kind, f) {
  const p = sourceParts(kind, f);
  return `Worked from: ${p.from}.${p.not ? ` Not included: ${p.not}.` : ''}`;
}

/** The three marks. `reason` is for an explanation of a movement in figures (the numbers agent uses it). */
export const AI_MARKS = {
  counted: ['Counted', 'Worked out by Ember from your own records'],
  estimate: ['Estimate', 'A guess, by Ember AI or a formula'],
  reason: ['Possible reason', "Ember AI's explanation. It may be wrong"],
};

/** The line on a draft until the coach makes it theirs. */
export const AI_DRAFTED = 'Drafted by Ember AI';
/** Said once under any answer. */
export const AI_CAN_BE_WRONG = 'Ember AI can be wrong. Check it against the page before you act on it.';

/**
 * What to say when Ember AI could not do it: one plain line, in place. `code` is the server's.
 * @param {string} code
 * @param {{ part?: string, of?: number, made?: number }} [o]
 */
export function aiFailWords(code, o = {}) {
  if (code === 'not_your_seat') return 'This is not available on your seat.';
  if (code === 'cut')
    return `One part was left out because it did not pass Ember's check${o.part ? ': ' + o.part : ''}.`;
  if (code === 'part_way')
    return `Stopped part-way: ${o.made || 0} of ${o.of || 0} were made. The rest are as you left them.`;
  if (code === 'sample') return 'This is a Sample, so nothing was sent and nothing is saved.';
  if (code === 'not_found') return 'That person is no longer in your pipeline, or is not yours to see.';
  return '';
}

/* The Ember AI page's agents (aiday.js), re-exported here so the joined app reaches them without a new module. */
export {
  DRAFT_DAYS,
  DRAFT_MAX,
  LOT_MAX,
  DAY_MAX,
  JOB_KINDS,
  jobKind,
  dayJobs,
  keepDrafts,
  lotPlan,
  sinceLine,
  jobsLine,
  READS_MAX,
  figRows,
  readNums,
  allNought,
  figsLine,
  movedMost,
  monthPlanClean,
  monthPlanSteps,
  monthPlanLast,
  CALL_TR_MAX,
  CALL_TR_MIN,
  AIDAY_WORDS,
  callReady,
  numbersReadCheck,
  monthReviewCheck,
  callContentCheck,
  scrubNames,
} from './aiday.js';
