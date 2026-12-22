// @ts-check
// One rule for who needs the coach.
//
// Four places used to judge a client four ways (the state on the desk, the alerts, the light Ember suggests
// and the engagement state). They all read this file now, so a client reads the same on Coach Command, in
// Clients and on their own page. The rules:
//  - a reason is counted and said in words ("No activity for 5 days", "1 of 4 sessions"); there is no score;
//  - three thresholds are the coach's own (attnSet): days quiet, check-ins missed, share of sessions done.
//    The defaults are the figures Ember used before, so nothing moved on the day this landed;
//  - a client who shares too little to tell reads "Shares too little to tell", never OK;
//  - the coach's own traffic light still wins over anything suggested here;
//  - other areas add reasons through `more` (Money: a payment missed, a term ending), as flags with no amount;
//  - a cycle is never a reason, and nothing here is asked of Ember AI.
import { readyLow, readyWords } from './recovery.js';
import { addDays } from './util.js';

/** The coach's three thresholds, as Ember used them before they could be changed. */
export const ATTN_DEF = Object.freeze({ quiet: 4, missed: 1, sess: 50 });
/** What each may be set to: [lowest, highest, step]. */
export const ATTN_RANGE = Object.freeze({ quiet: [2, 14, 1], missed: [1, 4, 1], sess: [10, 90, 10] });
/** The words beside each threshold in Settings. Drafts for the owner and Cillian to check. */
export const ATTN_WORDS = Object.freeze({
  quiet: ['Days with nothing from them', 'A client is quiet after this many days, and needs you three days later.'],
  missed: ['Check-ins missed', 'A client needs you once this many check-ins in a row have gone by with nothing in.'],
  sess: [
    'Share of sessions done',
    'A client is behind when they did less than this share of the last 7 days planned sessions.',
  ],
});
/** A share of the last seven days says nothing about someone who joined less than this many days ago. */
export const ATTN_NEW = 7;
/** How long after going quiet a client moves from watch to act. */
export const QUIET_ACT = 3;

/**
 * The coach's thresholds, made safe: a missing or broken figure is Ember's own.
 * @param {unknown} raw
 * @returns {{ quiet: number, missed: number, sess: number }}
 */
export function attnSet(raw) {
  const r = raw && typeof raw === 'object' ? /** @type {Record<string, unknown>} */ (raw) : {},
    out = /** @type {{ quiet: number, missed: number, sess: number }} */ ({ ...ATTN_DEF });
  for (const k of /** @type {('quiet' | 'missed' | 'sess')[]} */ (['quiet', 'missed', 'sess'])) {
    const v = Number(r[k]),
      [lo, hi] = ATTN_RANGE[k];
    if (Number.isFinite(v) && r[k] !== null && r[k] !== '') out[k] = Math.min(hi, Math.max(lo, Math.round(v)));
  }
  return out;
}

/**
 * @typedef {{ k: string, words: string, n: number, level: 'watch' | 'act' }} Reason
 */

/** The order reasons are said in: what asks most of the coach first. */
export const ATTN_ORDER = Object.freeze([
  'ck_missed',
  'quiet',
  'pay_missed',
  'ck_late',
  'stalled',
  'sessions',
  'no_session',
  'pain',
  'pain_up',
  'recovery',
  'food',
  'kept',
  'lined',
  'term_ends',
]);

const days = n => n + ' day' + (n === 1 ? '' : 's');

/**
 * The reasons a client's own status gives, in the fixed order. These are the coach's alerts in words: at the
 * default thresholds they are exactly what Ember said before.
 * @param {any} st the status a client's app sends (or a coach keeps by hand)
 * @param {{ set?: unknown, idle?: number | null, lastSess?: number | null, days?: number | null }} [o]
 *   idle: days since anything came from them. lastSess: days since their last session. days: days since they
 *   joined, so a week they were not here for is never held against them (the first fortnight has its own rules).
 * @returns {Reason[]}
 */
export function statusReasons(st, o = {}) {
  /** @type {Reason[]} */
  const a = [];
  if (!st) return a;
  const set = attnSet(o.set),
    idle = o.idle,
    ls = o.lastSess,
    fresh = o.days != null && o.days < ATTN_NEW;
  if (idle != null && idle >= set.quiet)
    a.push({
      k: 'quiet',
      words: 'No activity for ' + days(idle),
      n: idle,
      level: idle >= set.quiet + QUIET_ACT ? 'act' : 'watch',
    });
  if (!fresh && st.plan7 > 0 && (st.sess7 || 0) < (st.plan7 * set.sess) / 100)
    a.push({
      k: 'sessions',
      words: 'Behind on sessions: ' + (st.sess7 || 0) + ' of ' + st.plan7 + ' in the last 7 days',
      n: st.sess7 || 0,
      level: 'watch',
    });
  else if (ls != null && ls >= 6)
    a.push({ k: 'no_session', words: 'No session for ' + days(ls), n: ls, level: 'watch' });
  if (st.pain != null && st.pain >= 5)
    a.push({ k: 'pain', words: 'Pain at ' + st.pain + ' out of 10', n: st.pain, level: 'watch' });
  else if (st.pain != null && st.painPrev != null && st.pain > st.painPrev + 1)
    a.push({ k: 'pain_up', words: 'Pain is rising', n: st.pain, level: 'watch' });
  if (readyLow(st))
    a.push({
      k: 'recovery',
      words: st.readyK && st.readyK !== 'ck' ? 'Low recovery: ' + readyWords(st) : 'Low recovery score: ' + st.ready,
      n: st.ready,
      level: 'watch',
    });
  if (!fresh && st.logged7 != null && st.logged7 <= 2)
    a.push({ k: 'food', words: 'Food logged on ' + st.logged7 + ' of the last 7 days', n: st.logged7, level: 'watch' });
  return a;
}

/**
 * Who needs the coach, and why.
 * @param {{
 *   paused?: boolean, self?: boolean, st?: any, idle?: number | null, lastSess?: number | null, days?: number | null,
 *   ck?: { stand?: string, missed?: number } | null,
 *   kept?: { label: string, done: number, of: number } | null,
 *   more?: { k: string, words: string, n?: number, level?: 'watch' | 'act' }[],
 *   tells?: boolean,
 * }} c
 *   ck.stand: ckStand's word for this period's check-in. ck.missed: whole check-ins gone by in a row.
 *   kept: the weakest part of what was asked over four weeks, when it is slipping. more: reasons from other
 *   rules (the first fortnight, a plan ending, Money's flags). tells: false when the client shares, and is asked
 *   for, too little for any rule to judge.
 * @param {unknown} [set] the coach's thresholds
 * @returns {{ level: 'ok' | 'watch' | 'act' | 'unknown', why: Reason[] }}
 */
export function attentionOf(c, set) {
  // nothing is asked of a paused client, and a coach is never told to chase themselves
  if (!c || c.paused || c.self) return { level: 'ok', why: [] };
  const s = attnSet(set),
    why = statusReasons(c.st, { set: s, idle: c.idle, lastSess: c.lastSess, days: c.days }),
    ck = c.ck || {},
    missed = ck.missed || 0;
  if (ck.stand === 'missed' && missed >= s.missed)
    why.push({
      k: 'ck_missed',
      words: missed === 1 ? 'A check-in missed' : 'No check-in for ' + missed + ' in a row',
      n: missed,
      level: 'act',
    });
  else if (ck.stand === 'over' || ck.stand === 'missed')
    why.push({ k: 'ck_late', words: 'Check-in late', n: 1, level: 'watch' });
  // slipping over four weeks is said only when nothing sharper already says it
  if (c.kept && c.kept.of > 0 && !why.some(r => r.k === 'sessions' || r.k === 'food' || r.k === 'ck_missed'))
    why.push({
      k: 'kept',
      words: c.kept.label + ': ' + c.kept.done + ' of ' + c.kept.of,
      n: c.kept.done,
      level: 'watch',
    });
  for (const m of c.more || [])
    if (m && m.k && m.words && m.k !== 'cycle')
      why.push({ k: m.k, words: String(m.words), n: m.n || 0, level: m.level === 'act' ? 'act' : 'watch' });
  const at = k => (ATTN_ORDER.indexOf(k) < 0 ? ATTN_ORDER.length : ATTN_ORDER.indexOf(k));
  why.sort((a, b) => at(a.k) - at(b.k));
  if (!why.length) return c.tells === false ? { level: 'unknown', why: [] } : { level: 'ok', why: [] };
  return { level: why.some(r => r.level === 'act') ? 'act' : 'watch', why };
}

/** What a level is called where there is room for words. */
export const ATTN_NAME = Object.freeze({
  ok: 'On track',
  watch: 'Check in',
  act: 'Needs you',
  unknown: 'Shares too little to tell',
});

/**
 * The first reason, then how many more: for a card or a table cell.
 * @param {{ level: string, why: Reason[] }} a
 * @returns {string}
 */
export function attnLine(a) {
  if (!a) return '';
  if (a.level === 'unknown') return ATTN_NAME.unknown;
  if (!a.why.length) return '';
  return a.why[0].words + (a.why.length > 1 ? ' · ' + (a.why.length - 1) + ' more' : '');
}

/**
 * The desk's one word for a client, from the same rule. Paused first; quiet when going quiet is the only
 * reason (or nothing can be told); anything else that needs the coach is "needs a look"; then the first
 * fortnight; then on track.
 * @param {{ level: string, why: Reason[] }} a
 * @param {{ paused?: boolean, since?: string, today: string }} o
 * @returns {'paused' | 'look' | 'quiet' | 'new' | 'ok'}
 */
export function attnState(a, o) {
  if (o.paused) return 'paused';
  const why = (a && a.why) || [];
  if (why.some(r => r.k !== 'quiet')) return 'look';
  if (why.length || (a && a.level === 'unknown')) return 'quiet';
  if (o.since && Math.round((Date.parse(o.today + 'T12:00:00Z') - Date.parse(o.since + 'T12:00:00Z')) / 864e5) < 14)
    return 'new';
  return 'ok';
}

/**
 * The light Ember suggests until the coach sets one: red to act, amber to watch or when nothing can be told,
 * green otherwise. A paused client has no light.
 * @param {{ level: string }} a
 * @param {{ paused?: boolean }} [o]
 * @returns {'g' | 'a' | 'r' | ''}
 */
export function attnLight(a, o = {}) {
  if (o.paused) return '';
  return a.level === 'act' ? 'r' : a.level === 'watch' || a.level === 'unknown' ? 'a' : 'g';
}

/** How far ahead an ending with nothing after it is said (Clients, B5). */
export const LINEUP_DAYS = 7;

/**
 * Whether the programme after this one is already on its way to a client: one set to start on a later day, or one
 * sent in the last three weeks that they have not turned down and are not on yet. Then nobody is told to plan it.
 * @param {{ now?: string, next?: string, on?: string, sent?: string, no?: string }} x the programme they are on and
 *   the one the coach gave last, by name; its first day; the day it was given; the day they turned one down
 * @param {string} today
 */
export function progLined(x, today) {
  if (x.on && x.on > today) return true;
  const given = [x.sent || '', x.on || ''].sort().pop() || '';
  if (!given || given < addDays(today, -21) || !x.next || x.next === x.now) return false;
  return !(x.no && x.no >= (x.sent || given));
}

/**
 * What a client has that ends within LINEUP_DAYS with nothing lined up after it (Clients, B5): a programme in its
 * last week, a dated meal plan whose last day comes with no plan after it, and a package whose last day comes with
 * no package to follow and none starting after it. Each is a reason for the one rule ('lined', a flag to watch)
 * and a To do row with the way to set the next. Counted from what the coach's app already holds; nothing is sent.
 * @param {{
 *   prog?: { n: string, wk?: number, weeks?: number } | null,
 *   plans?: { title: string, from: string, to?: string, state: string }[],
 *   pkgs?: { title: string, start: string, len: number, next?: boolean, paused?: boolean }[],
 * }} x
 * @param {string} today
 * @returns {{ k: 'prog' | 'plan' | 'pkg', name: string, ends: string }[]}
 */
export function lineupGaps(x, today) {
  const out = /** @type {{ k: 'prog' | 'plan' | 'pkg', name: string, ends: string }[]} */ ([]),
    by = addDays(today, LINEUP_DAYS);
  const p = x && x.prog;
  if (p && p.n && p.weeks && (p.wk || 0) >= p.weeks) out.push({ k: 'prog', name: p.n, ends: '' });
  const plans = (x && x.plans) || [],
    now = plans.find(m => m.state === 'now');
  if (now && now.to && now.to >= today && now.to <= by && !plans.some(m => m.from > /** @type {string} */ (now.to)))
    out.push({ k: 'plan', name: now.title, ends: now.to });
  const pkgs = (x && x.pkgs) || [];
  for (const r of pkgs) {
    if (r.paused || !r.len || !r.start || r.start > today || r.next) continue;
    const end = addDays(r.start, r.len - 1);
    if (end < today || end > by) continue;
    if (pkgs.some(o => o !== r && o.start > r.start)) continue;
    out.push({ k: 'pkg', name: r.title, ends: end });
  }
  return out;
}
