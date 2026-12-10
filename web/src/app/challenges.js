// @ts-check
// Ember challenges: journeys Ember itself sets up, that anyone with an account can join, with a coach or
// without (supabase/migrations/20261228100000_ember_challenges.sql, and 20261229100000 for the second round). The rules of a journey are in groups.js and
// hold here unchanged: behaviours only, the database works out the kilometres from which of the four counted
// things were kept each day, and nobody is ranked. This file holds what is particular to a challenge open to
// everyone: the name others may see, the stretches of the route with how many travellers are on each, what
// everyone travelled together, what a coach is told when their client says so, and what an Ember admin saves.
import { cleanChallenge, landmarks, routeOf, ROUTES, dayMax, stampsOf } from './groups.js';

/** How many Ember challenges a person can be in at once. */
export const OPEN_MAX = 2;
/** The fewest travellers before anything about everyone together is shown (as a team total). */
export const OPEN_MIN = 3;
/** The most names shown on a traveller's own stretch. */
export const NEAR_MAX = 24;

/**
 * A name as it may be shown to other travellers: short, and nothing that reads as a way to reach someone.
 * Mirrors ember_challenge_name() in the database. Returns the name tidied, or null when it cannot be used.
 * @param {any} name
 */
export function openName(name) {
  const n = String(name == null ? '' : name)
    .replace(/\s+/g, ' ')
    .trim();
  if (n.length > 24 || /[@<>/\\]/.test(n) || /(https?:|www\.)/i.test(n) || /\d{6,}/.test(n)) return null;
  return n;
}

/**
 * A challenge as the database gives it, checked, in the shape every journey screen reads (cleanChallenge), with
 * what is the challenge's own beside it. Returns null for anything unusable.
 * @param {any} row
 */
export function cleanOpen(row) {
  if (!row || typeof row !== 'object' || !/^[\w-]{8,40}$/.test(String(row.id || ''))) return null;
  if (!Object.prototype.hasOwnProperty.call(ROUTES, row.route)) return null;
  const ch = cleanChallenge({ ...row, mode: 'own' });
  if (!ch) return null;
  const me = row.me && typeof row.me === 'object' ? row.me : null;
  return {
    ...ch,
    id: String(row.id),
    about: String(row.about || '').slice(0, 280),
    state: row.state === 'closed' ? 'closed' : row.state === 'draft' ? 'draft' : 'open',
    n: Math.max(0, Math.round(Number(row.n) || 0)),
    me: me
      ? {
          name: openName(me.name) || '',
          seen: !!me.seen,
          coach: !!me.coach,
          hidden: !!me.hidden,
          km: Math.max(0, Math.round(Number(me.km) || 0)),
          fin: /^\d{4}-\d\d-\d\d$/.test(String(me.fin || '')) ? String(me.fin) : '',
          notify: !!me.notify,
        }
      : null,
  };
}

/**
 * The stretches of a challenge's route with how many travellers are on each. `legs` is the database's count by
 * how many stops a traveller has reached (first entry: one stop, the start). The last stop is the finish, so
 * those who reached it are `done` and not on a stretch. Returns null when the database gave no counts (fewer
 * than three travellers).
 * @param {ReturnType<typeof cleanOpen>} ch
 * @param {any} legs
 * @returns {{ rows: { from: string, to: string, n: number, i: number }[], done: number } | null}
 */
export function stretches(ch, legs) {
  if (!ch || !Array.isArray(legs)) return null;
  const marks = landmarks(ch),
    n = i => Math.max(0, Math.round(Number(legs[i]) || 0)),
    rows = [];
  for (let i = 0; i < marks.length - 1; i++) rows.push({ from: marks[i].name, to: marks[i + 1].name, n: n(i), i });
  return { rows, done: n(marks.length - 1) };
}
/** Which stretch a distance is on (the index into stretches().rows), or -1 at the finish. */
export function stretchOf(ch, km) {
  const marks = landmarks(ch),
    reached = marks.filter(m => m.km <= km).length;
  return reached >= marks.length ? -1 : Math.max(0, reached - 1);
}

/**
 * Milestones: how many travellers have reached each stop, the start included (everyone). Counted from the same
 * `legs` the stretches use, so nothing new is asked of the database; a count and never a name, and never an
 * order. Returns null when the database gave no counts (fewer than three travellers).
 * @param {ReturnType<typeof cleanOpen>} ch
 * @param {any} legs
 * @returns {{ name: string, km: number, i: number, n: number }[] | null}
 */
export function reachedBy(ch, legs) {
  if (!ch || !Array.isArray(legs)) return null;
  const marks = landmarks(ch),
    out = [];
  let run = 0;
  for (let i = marks.length - 1; i >= 0; i--) {
    run += Math.max(0, Math.round(Number(legs[i]) || 0));
    out.unshift({ ...marks[i], n: run });
  }
  return out;
}

/**
 * A traveller's own bests in a challenge, counted on their device from their own days: the longest run of days
 * with something counted, the days on which every counted thing was kept, the furthest single day and the days
 * on the road. Against nobody else: these are never sent or compared.
 * @param {{ d: string, km: number, kept: number }[]} days
 * @param {number} counts
 */
export function bestsOf(days, counts) {
  const on = (Array.isArray(days) ? days : [])
      .filter(x => x && x.km > 0 && /^\d{4}-\d\d-\d\d$/.test(String(x.d)))
      .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)),
    all = counts & 15 || 15,
    next = d => {
      const t = new Date(d + 'T12:00:00Z');
      t.setUTCDate(t.getUTCDate() + 1);
      return t.toISOString().slice(0, 10);
    };
  let run = 0,
    cur = 0,
    prev = '',
    best = 0,
    bestOn = '',
    full = 0;
  for (const x of on) {
    cur = prev && next(prev) === x.d ? cur + 1 : 1;
    prev = x.d;
    if (cur > run) run = cur;
    if (x.km > best) {
      best = x.km;
      bestOn = x.d;
    }
    if ((x.kept & all) === all) full++;
  }
  return { run, full, best, bestOn, out: on.length };
}

/**
 * The finishers wall as the database gives it: the names of those who reached the finish and chose to be seen,
 * in the order they joined (never the order they finished), each checked as a name is.
 * @param {any} wall
 * @returns {{ name: string, me: boolean }[]}
 */
export function cleanWall(wall) {
  const out = [];
  for (const x of Array.isArray(wall) ? wall : []) {
    const name = x && openName(x.name);
    if (name) out.push({ name, me: !!x.me });
  }
  return out.slice(0, 60);
}

/**
 * What everyone travelled together, in words that only count: the distance, and how many times over the route
 * that is once it is more than once.
 * @param {number} total
 * @param {number} finish
 */
export function togetherWords(total, finish) {
  const t = Math.max(0, Math.round(Number(total) || 0)),
    times = finish > 0 ? t / finish : 0;
  if (times < 1) return '';
  const r = Math.round(times * 10) / 10;
  return 'That is the whole route ' + (r === 1 ? 'once' : (r % 1 ? r.toFixed(1) : String(r)) + ' times') + ' over.';
}

/**
 * What a client's app tells their coach about the Ember challenges they are in: only those the client switched
 * "Let my coach see" on for, and only the name of the challenge, how far, of how far, the stamps and the dates.
 * Never the name the client travels under, and nothing about anyone else.
 * @param {ReturnType<typeof cleanOpen>[]} list
 */
export function coachCopy(list) {
  return (Array.isArray(list) ? list : [])
    .filter(c => c && c.me && c.me.coach && c.state !== 'draft')
    .slice(0, OPEN_MAX + 2)
    .map(c => ({
      id: c.id,
      n: c.name,
      r: c.route,
      km: c.me.km,
      of: c.finish,
      st: stampsOf(c, c.finish, c.me.km, [], false).filter(s => s.got).length,
      sn: routeOf(c.route).marks.length,
      s: c.start,
      d: c.days,
      ...(c.me.fin ? { fin: c.me.fin } : {}),
    }));
}
/**
 * The same, as a coach's app reads it from a client's copy: checked field by field, anything odd dropped.
 * @param {any} list
 */
export function cleanCoachCopy(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    if (!x || typeof x !== 'object') continue;
    const of = Math.round(Number(x.of) || 0),
      start = /^\d{4}-\d\d-\d\d$/.test(String(x.s || '')) ? String(x.s) : '';
    if (!String(x.n || '').trim() || of < 10 || !start) continue;
    out.push({
      id: String(x.id || '').slice(0, 40),
      n: String(x.n).trim().slice(0, 60),
      r: Object.prototype.hasOwnProperty.call(ROUTES, x.r) ? String(x.r) : 'waw',
      km: Math.max(0, Math.min(99999, Math.round(Number(x.km) || 0))),
      of,
      st: Math.max(0, Math.min(24, Math.round(Number(x.st) || 0))),
      sn: Math.max(2, Math.min(24, Math.round(Number(x.sn) || 2))),
      s: start,
      d: Math.max(7, Math.min(90, Math.round(Number(x.d) || 28))),
      fin: /^\d{4}-\d\d-\d\d$/.test(String(x.fin || '')) ? String(x.fin) : '',
    });
  }
  return out.slice(0, OPEN_MAX + 2);
}

/**
 * What an Ember admin saves: a challenge checked as any journey is, with the kilometre of each stop worked out
 * here so the database can count travellers by stretch without knowing the routes. Returns null when the name
 * or the first day is missing.
 * @param {{ id?: string, name?: string, about?: string, route?: string, start?: string, days?: number, counts?: number, finish?: number, state?: string }} d
 */
export function adminDraft(d) {
  const name = String((d && d.name) || '')
    .trim()
    .slice(0, 60);
  if (!name || !d || !Object.prototype.hasOwnProperty.call(ROUTES, d.route || '')) return null;
  const ch = cleanChallenge({ ...d, name, mode: 'own' });
  if (!ch) return null;
  return {
    ...(d.id ? { id: String(d.id) } : {}),
    name,
    about: String(d.about || '')
      .trim()
      .slice(0, 280),
    route: ch.route,
    start: ch.start,
    days: ch.days,
    counts: ch.counts,
    finish: ch.finish,
    stops: landmarks(ch).map(m => m.km),
    state: d.state === 'open' || d.state === 'closed' ? d.state : 'draft',
  };
}
/** The finish suggested for a length and what counts: two thirds of keeping everything every day, to the ten. */
export const suggestFinish = (days, counts) =>
  Math.max(10, Math.round((Math.max(7, Math.min(90, days)) * dayMax(counts & 15 || 15) * 0.65) / 10) * 10);

const REASONS = ['not_found', 'not_admin', 'has_members', 'closed', 'stops', 'name'];
const fail = error => {
  const text = String((error && error.message) || '');
  throw { code: REASONS.find(r => text.includes(r)) || 'failed', message: text };
};
/** @param {any} client a signed-in Supabase client */
export function challengesApi(client) {
  const rpc = async (name, args = {}) => {
    const { data, error } = await client.rpc(name, args);
    if (error) fail(error);
    return data;
  };
  return {
    /** The challenges open to join and those the person is in. */
    list: () => rpc('ember_challenges_list'),
    /** Join, or change the name, being seen, and whether their coach is told. */
    join: (id, name, seen, coach) =>
      rpc('ember_challenge_join', { p_id: id, p_name: name || '', p_seen: !!seen, p_coach: !!coach }),
    leave: id => rpc('ember_challenge_leave', { p_id: id }),
    /** Send their own days: [{ d, kept }]. */
    publish: (id, days) => rpc('ember_challenge_publish', { p_id: id, p_days: days }),
    /** { me, n, fin, week, total?, legs?, near, wall }. */
    view: id => rpc('ember_challenge_view', { p_id: id }),
    report: (id, name) => rpc('ember_challenge_report', { p_id: id, p_name: name }),
    /** The person's own switch for the two notifications (the evening before, a stop reached). */
    notify: (id, on) => rpc('ember_challenge_notify', { p_id: id, p_on: !!on }),
    /* ----- Ember's own side ----- */
    isAdmin: () => rpc('ember_is_admin'),
    adminList: () => rpc('ember_admin_challenges'),
    adminSave: draft => rpc('ember_admin_challenge_save', { p: draft }),
    adminDel: id => rpc('ember_admin_challenge_del', { p_id: id }),
    /** How many reported names wait for an admin: a number for the bell, 0 for anyone else. */
    adminWaiting: () => rpc('ember_admin_waiting'),
    adminName: (id, name, keep) => rpc('ember_admin_name', { p_id: id, p_name: name, p_keep: !!keep }),
  };
}
