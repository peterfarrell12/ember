// @ts-check
// Ember on Apple Watch: the session on the wrist.
//
// The watch app is Swift (web/ios/App/EmberWatch). It never signs in and never talks to Ember's server:
// everything it knows is handed to it by the iPhone app, and everything it records comes back through the
// iPhone app. This file is the app's side of that: what the watch is told (watchPayload: plain data in,
// plain data out), what comes back from it (cleanEvents) and how a tick or a finished session is laid into
// the session the app holds (applySet, applyRest, fromWatch).
//
// A session can be led from either side. Started on the phone, the watch shows it and a tick on either
// shows on the other. Started on the watch, with the phone in a locker, the watch holds it and hands the
// finished session over when the two next meet. A session is known by the moment it started (`start`),
// which both sides keep, so one session is never written twice (doneOnce).
//
// The rules, in one place:
//  - the watch is given today's session and the one under way, nothing else: no food, no weight, no
//    client of a coach's, nothing from Strava or WHOOP. A session a coach runs for a client is not sent.
//  - a suggested weight stays a suggestion: `tip` says why, in the words the phone uses.
//  - nothing here goes to Ember AI or a server. The watch's copy is wiped at sign-out (watchClear).
//  - heart rate from the watch is kept as the session's average and highest, on the session only.
//  - no price, plan or payment link.
import { isNative, nativePlatform } from './native.js';

/** Goes up when the shape changes; the Swift side (WatchModels.swift) reads it and asks for Ember to be updated if it does not know it. */
export const WATCH_V = 1;
/** The most the watch is given, so a slip in a programme cannot make a message too big to send. */
export const WATCH_MAX = { items: 30, sets: 12 };

const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const int = (v, lo = 0, hi = 1e7) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
};
/** A weight or a count as the watch holds it: a number, 0 when nothing was entered. */
const amt = (v, hi) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(hi, Math.round(n * 100) / 100) : 0;
};

/**
 * One exercise as the watch shows it.
 * @param {any} it { ex, n, reps, rest, ss, tip, hi, u, wt, sets: [{ w, r, done }] }
 */
export function watchItem(it) {
  if (!it || typeof it.ex !== 'string' || !it.ex) return null;
  const sets = (Array.isArray(it.sets) ? it.sets : []).slice(0, WATCH_MAX.sets).map(s => ({
    w: amt(s && s.w, 500),
    r: amt(s && s.r, 600),
    done: !!(s && s.done),
  }));
  if (!sets.length) return null;
  return {
    ex: str(it.ex, 40),
    n: str(it.n, 48) || 'Exercise',
    reps: str(String(it.reps ?? ''), 16),
    rest: int(it.rest, 0, 900),
    ss: it.ss ? 1 : 0,
    tip: str(it.tip, 120),
    hi: int(it.hi, 0, 600),
    u: ['reps', 's', 'min'].includes(it.u) ? it.u : 'reps',
    wt: !!it.wt,
    sets,
  };
}

const items = list => (Array.isArray(list) ? list : []).slice(0, WATCH_MAX.items).map(watchItem).filter(Boolean);

/**
 * What the watch is told. `plan` is the session a tap on Start would begin (none while one is under way),
 * `live` the session under way, `ended` the last one the phone finished or discarded, so the watch can
 * close its own copy.
 * @param {{
 *   on?: boolean,
 *   plan?: { name: string, progId: string, pd: number, items: any[] } | null,
 *   live?: { start: number, name: string, kind: string, progId: string, pd: number, items: any[], timer: any, ack: number } | null,
 *   ended?: { start: number, kept: boolean } | null,
 * } | null} input null when nobody is signed in
 * @param {number} [now]
 */
export function watchPayload(input, now = Date.now()) {
  const out = { v: WATCH_V, at: now, on: false, plan: null, live: null, ended: null };
  if (!input || input.on === false) return out;
  out.on = true;
  const l = input.live;
  if (l && Number(l.start) > 0) {
    const its = items(l.items);
    const t = l.timer && Number(l.timer.end) > now ? l.timer : null;
    /** @type {any} */ (out).live = {
      start: int(l.start, 0, 4e12),
      name: str(l.name, 40) || 'Workout',
      kind: l.kind === 'rehab' ? 'rehab' : 'train',
      progId: str(l.progId, 40),
      pd: int(l.pd, -1, 60),
      items: its,
      timer: t ? { end: int(t.end, 0, 4e12), total: int(t.total, 5, 3600), label: str(t.label, 12) || 'Rest' } : null,
      ack: int(l.ack, 0, 1e9),
    };
  } else if (input.plan) {
    const its = items(input.plan.items);
    if (its.length)
      /** @type {any} */ (out).plan = {
        name: str(input.plan.name, 40) || 'Workout',
        progId: str(input.plan.progId, 40),
        pd: int(input.plan.pd, -1, 60),
        items: its,
      };
  }
  const e = input.ended;
  if (e && Number(e.start) > 0) /** @type {any} */ (out).ended = { start: int(e.start, 0, 4e12), kept: !!e.kept };
  return out;
}

const KINDS = ['start', 'set', 'rest', 'done', 'discard'];

/**
 * What came back from the watch, checked: anything misshapen is dropped, numbers are kept within what a
 * person can do, and the events come out in the order they happened.
 * @param {any} raw
 */
export function cleanEvents(raw) {
  const out = [];
  for (const e of Array.isArray(raw) ? raw : []) {
    if (!e || !KINDS.includes(e.k) || !(Number(e.start) > 0) || !(Number(e.n) > 0)) continue;
    /** @type {any} */
    const o = { k: e.k, n: int(e.n, 1, 1e9), start: int(e.start, 0, 4e12), at: int(e.at, 0, 4e12) };
    if (e.k === 'start') {
      o.progId = str(e.progId, 40);
      o.pd = int(e.pd, -1, 60);
      o.name = str(e.name, 40) || 'Workout';
    } else if (e.k === 'set') {
      o.i = int(e.i, 0, WATCH_MAX.items - 1);
      o.j = int(e.j, 0, WATCH_MAX.sets - 1);
      o.w = amt(e.w, 500);
      o.r = amt(e.r, 600);
      o.done = !!e.done;
    } else if (e.k === 'rest') {
      o.end = int(e.end, 0, 4e12);
      o.total = int(e.total, 0, 3600);
    } else if (e.k === 'done') {
      o.end = int(e.end, 0, 4e12);
      if (o.end <= o.start) continue;
      o.name = str(e.name, 40) || 'Workout';
      o.kind = e.kind === 'rehab' ? 'rehab' : 'train';
      o.progId = str(e.progId, 40);
      o.pd = int(e.pd, -1, 60);
      o.hurt = !!e.hurt;
      o.hr = int(e.hr, 0, 240);
      o.hx = int(e.hx, 0, 240);
      if (o.hr < 30) o.hr = 0;
      if (o.hx < o.hr) o.hx = 0;
      o.items = (Array.isArray(e.items) ? e.items : [])
        .slice(0, WATCH_MAX.items)
        .map(it => ({
          ex: str(it && it.ex, 40),
          sets: (Array.isArray(it && it.sets) ? it.sets : [])
            .slice(0, WATCH_MAX.sets)
            .filter(s => Array.isArray(s))
            .map(s => [amt(s[0], 500), amt(s[1], 600)]),
        }))
        .filter(it => it.ex && it.sets.length);
      if (!o.items.length) continue;
    }
    out.push(o);
  }
  return out.sort((a, b) => a.n - b.n);
}

/**
 * Lay a set ticked (or unticked, or changed) on the watch into the session the app holds.
 * @param {any} wk the app's session ({ items: [{ sets: [{ w, r, done }] }] })
 * @param {any} ev a cleaned `set` event
 * @returns {'ticked' | 'unticked' | 'changed' | ''} what happened, '' when the set is not there
 */
export function applySet(wk, ev) {
  const it = wk && Array.isArray(wk.items) ? wk.items[ev.i] : null,
    s = it && Array.isArray(it.sets) ? it.sets[ev.j] : null;
  if (!s) return '';
  const was = !!s.done;
  if (ev.w > 0) s.w = ev.w;
  if (ev.r > 0) s.r = ev.r;
  s.done = ev.done ? 1 : 0;
  return ev.done && !was ? 'ticked' : !ev.done && was ? 'unticked' : 'changed';
}

/**
 * The rest the watch started, skipped or changed, as the app's timer.
 * @param {any} ev a cleaned `rest` event
 * @param {number} [now]
 */
export function applyRest(ev, now = Date.now()) {
  if (!(ev.end > now) || !(ev.total > 0)) return null;
  return { end: ev.end, total: Math.max(5, ev.total), label: 'Rest' };
}

/**
 * A session finished on the watch, as the app's own session ready to be finished: every set done, as the
 * watch recorded it. An exercise the app does not know is left out.
 * @param {any} ev a cleaned `done` event
 * @param {(id: string) => boolean} known whether an exercise id is one of the app's
 */
export function fromWatch(ev, known) {
  const its = ev.items
    .filter(it => known(it.ex))
    .map(it => ({ ex: it.ex, sets: it.sets.map(([w, r]) => ({ w: w || '', r: r || '', done: 1 })), t: {}, tip: '' }));
  if (!its.length) return null;
  return {
    name: ev.name,
    start: ev.start,
    kind: ev.kind,
    progId: ev.progId,
    pd: ev.pd,
    client: '',
    items: its,
    pain: 0,
    rpe: 7,
    timer: null,
    ...(ev.hurt ? { hurt: 1 } : {}),
  };
}

/**
 * When a session finished on the watch, as the app writes it: the day it ended on, and how long it ran.
 * @param {any} ev a cleaned `done` event
 * @param {(ms: number) => string} dayOf a time as the app's date key
 */
export function finishedAt(ev, dayOf) {
  return {
    date: dayOf(ev.end),
    dur: Math.min(240, Math.max(1, Math.round((ev.end - ev.start) / 60000))),
    ...(ev.hr ? { hr: ev.hr } : {}),
    ...(ev.hx ? { hx: ev.hx } : {}),
  };
}

/**
 * One session is written once. Give the starts already written and one more: false if it is there already.
 * The list is kept short, newest last.
 * @param {number[]} list
 * @param {number} start
 * @returns {{ fresh: boolean, list: number[] }}
 */
export function doneOnce(list, start) {
  const l = (Array.isArray(list) ? list : []).filter(x => Number(x) > 0);
  if (l.includes(start)) return { fresh: false, list: l };
  return { fresh: true, list: l.concat([start]).slice(-30) };
}

/* ---------- the bridge to the phone. In a browser and on Android none of this does anything. ---------- */

/** True where a watch could be: inside the iPhone app. */
export const watchOn = () => isNative() && nativePlatform() === 'ios';

// The plugin is wrapped in an object: a Capacitor plugin returned straight from an async function is asked
// for `then` by the promise and the call never finishes.
let held = null;
const plugin = async () => {
  if (!held) held = { w: (await import('@capacitor/core')).registerPlugin('EmberWatch') };
  return held;
};

let lastSent = '';
/**
 * Hand the watch what it should know. The phone passes it on when a watch with Ember on it is paired, and
 * does nothing otherwise.
 * @param {ReturnType<typeof watchPayload>} payload
 * @returns {Promise<'ok' | 'same' | 'unavailable' | 'failed'>}
 */
export async function watchPut(payload) {
  if (!watchOn()) return 'unavailable';
  const key = JSON.stringify({ ...payload, at: 0 });
  if (key === lastSent) return 'same';
  try {
    const { w } = await plugin();
    await /** @type {any} */ (w).put({ json: JSON.stringify(payload) });
    lastSent = key;
    return 'ok';
  } catch (e) {
    return 'failed';
  }
}

/**
 * Take what the watch sent since it was last asked. The phone forgets it once it is taken.
 * @returns {Promise<ReturnType<typeof cleanEvents>>}
 */
export async function watchDrain() {
  if (!watchOn()) return [];
  try {
    const { w } = await plugin();
    const r = await /** @type {any} */ (w).drain();
    return cleanEvents(JSON.parse((r && r.json) || '[]'));
  } catch (e) {
    return [];
  }
}

let listening = false;
/**
 * Be told when the watch sends something while the app is open.
 * @param {() => void} fn
 */
export async function watchListen(fn) {
  if (!watchOn() || listening) return;
  listening = true;
  try {
    const { w } = await plugin();
    await /** @type {any} */ (w).addListener('event', () => fn());
  } catch (e) {
    listening = false;
  }
}

/** Signed out: the watch forgets the session and the plan, and shows nothing of anyone's. */
export async function watchClear() {
  lastSent = '';
  if (!watchOn()) return;
  try {
    const { w } = await plugin();
    await /** @type {any} */ (w).put({ json: JSON.stringify(watchPayload(null)) });
    await /** @type {any} */ (w).drain();
  } catch (e) {}
}
