// @ts-check
/* Setting habits by talking to Ember AI: the rules, on their own so they can be tested in Node. Nothing here draws,
   stores or sends anything. (Plan 10 of "Coach walkthrough part two, 7 Dec": https://claude.ai/artifact/SkW8nAXKFN9UacEz1NYeTE,
   approved by the owner 7 December 2026. The screens are in 08wi-habitdesk.js, the prompt and the server's check
   in supabase/functions/_shared.)

   Ember AI drafts the habits and describes who they are for ("Female clients", "Clients tagged Ignite"). Who that
   is, is worked out here from what the coach's app already holds, never by Ember AI: it is not told any client's
   name or figure. A client's sex is known only when they share Weight, and their programme only when they share
   Training; anyone the description cannot be checked against is listed apart, for the coach to add by hand, and
   never guessed. */
import { endOf, addKey, weekdayOf, DAY_SHORT } from './habits.js';
export { habitTalkCheck, HT_MAX_HABITS } from '../../../supabase/functions/_shared/habit-talk.js';

/** How long the coach's words may be, and how many earlier turns go with a request. */
export const HT_ASK_MAX = 600;
export const HT_TURNS = 6;

const low = s =>
  String(s || '')
    .trim()
    .toLowerCase();

/** The first day of a drafted habit: today, the coming Monday (today when it is Monday), or a date not yet past. */
export function startOf(start, today) {
  if (start === 'monday') {
    const wd = weekdayOf(today);
    return wd === 0 ? today : addKey(today, 7 - wd);
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(String(start || '')) && start > today ? start : today;
}

/**
 * A drafted habit as the habit form holds one (cleanHabit is still run on it by the app).
 * @param {any} d one habit from habitTalkCheck
 * @param {string} today
 * @param {string} id
 */
export function toHabit(d, today, id) {
  const from = startOf(d.start, today),
    /** @type {Record<string, any>} */
    h = { id, n: d.n, why: d.why || '', days: d.days || [], from, to: endOf(from, d.weeks || 0) };
  if (d.k === 'amt') Object.assign(h, { k: 'amt', amt: d.amt, u: d.u || '', step: d.amt >= 4 ? 1 : 0.5 });
  else if (d.k === 'wk') Object.assign(h, { k: 'wk', x: d.x });
  else if (d.k === 'num') Object.assign(h, { k: 'num', u: d.u || '' });
  else if (d.k === 'avoid' || d.k === 'rate') h.k = d.k;
  if (d.tod) h.tod = d.tod;
  return h;
}

/** How many whole weeks a habit runs, 0 for ongoing. */
export const weeksOf = h =>
  h.to && h.from ? Math.max(1, Math.round((Date.parse(h.to) - Date.parse(h.from)) / 864e5 + 1) / 7) : 0;

/**
 * The draft as Ember AI is given it to change: the habits (what to do, how, which days, how long) and who. Never an
 * id, a client or anything the coach keeps about a client.
 */
export function talkDraftJson(habits, who) {
  if (!habits || !habits.length) return 'none';
  return JSON.stringify({
    habits: habits.map(h => ({
      n: h.n,
      why: h.why || '',
      k: h.k || 'tick',
      ...(h.k === 'amt' ? { amt: h.amt, u: h.u || '' } : {}),
      ...(h.k === 'wk' ? { x: h.x } : {}),
      ...(h.k === 'num' ? { u: h.u || '' } : {}),
      days: h.days || [],
      ...(h.tod ? { tod: h.tod } : {}),
      weeks: Math.round(weeksOf(h)),
      start: h.from,
    })),
    who: who || { all: 1, words: 'Everyone' },
  });
}

/** The earlier turns, as plain lines. */
export function htHistory(turns) {
  return (turns || [])
    .filter(t => t && t.t && !t.err)
    .slice(-HT_TURNS)
    .map(t => (t.who === 'me' ? 'Coach' : 'Ember AI') + ': ' + String(t.t).replace(/\s+/g, ' ').slice(0, 240))
    .join('\n');
}

/** "Wed and Fri", "Every day", "Weekdays" */
export function daysWords(days) {
  if (!days || !days.length) return 'Every day';
  if (days.length === 5 && days.every((d, i) => d === i)) return 'Weekdays';
  const n = days.map(d => DAY_SHORT[d]);
  return n.length === 1 ? n[0] : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1];
}

/**
 * What changed between two drafts, worked out by comparing (never taken from what Ember AI says it did).
 * @returns {string[]}
 */
export function habitsDiff(before, after) {
  const key = h => low(h.n),
    was = new Map((before || []).map(h => [key(h), h])),
    now = new Map((after || []).map(h => [key(h), h])),
    lines = [];
  for (const [k, h] of now) {
    const o = was.get(k);
    if (!o) {
      lines.push('Added "' + h.n + '"');
      continue;
    }
    const what = [];
    if (JSON.stringify(o.days || []) !== JSON.stringify(h.days || [])) what.push('days to ' + daysWords(h.days));
    if (Math.round(weeksOf(o)) !== Math.round(weeksOf(h)))
      what.push(weeksOf(h) ? 'length to ' + Math.round(weeksOf(h)) + ' weeks' : 'ongoing');
    if (o.from !== h.from) what.push('start');
    if ((o.k || '') !== (h.k || '') || o.amt !== h.amt || o.x !== h.x || (o.u || '') !== (h.u || ''))
      what.push('how it is counted');
    if ((o.why || '') !== (h.why || '')) what.push('why');
    if ((o.tod || '') !== (h.tod || '')) what.push('time of day');
    if (what.length) lines.push('"' + h.n + '": ' + what.join(', '));
  }
  for (const [k, h] of was) if (!now.has(k)) lines.push('Removed "' + h.n + '"');
  return lines;
}

/**
 * Who a description of a group is, among the coach's clients.
 * Each person: { id, name, tags: string[], sex: 'f' | 'm' | null (null: not shared), prog: string | null (null:
 * not shared), sample?: boolean }.
 * hit: those it surely means. unknown: those it may mean but who do not share what would tell (with why).
 * unmatched: names in the description that are nobody's, and tags the coach does not have.
 * @param {{ id: string, name: string, tags?: string[], sex?: string | null, prog?: string | null }[]} people
 * @param {Record<string, any>} who
 */
export function audienceOf(people, who) {
  const w = who || { all: 1 },
    hit = [],
    unknown = [],
    unmatched = [];
  if (w.names && w.names.length) {
    for (const nm of w.names) {
      const q = low(nm),
        found = people.filter(p => {
          const full = low(p.name),
            first = full.split(/\s+/)[0];
          return full === q || first === q || (q.length > 2 && full.startsWith(q));
        });
      if (!found.length) unmatched.push(nm);
      for (const p of found) if (!hit.includes(p.id)) hit.push(p.id);
    }
    return { hit, unknown, unmatched };
  }
  const tags = (w.tags || []).map(low),
    all = new Set(people.flatMap(p => (p.tags || []).map(low)));
  for (const t of w.tags || []) if (!all.has(low(t))) unmatched.push(t);
  const prog = low(w.prog);
  for (const p of people) {
    if (tags.length && !(p.tags || []).some(t => tags.includes(low(t)))) continue;
    const why = [];
    if (w.sex) {
      if (p.sex == null) why.push('Weight');
      else if (p.sex !== w.sex) continue;
    }
    if (prog) {
      if (p.prog == null) why.push('Training');
      else if (!(low(p.prog).includes(prog) || (low(p.prog) && prog.includes(low(p.prog))))) continue;
    }
    if (why.length) unknown.push({ id: p.id, why: 'Does not share ' + why.join(' or ') });
    else hit.push(p.id);
  }
  return { hit, unknown, unmatched };
}
