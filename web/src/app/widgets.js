// @ts-check
// Widgets on the iPhone's home screen, lock screen and Control Centre, and the live rest timer in a workout.
//
// A widget is drawn by the phone, not by this page, and cannot read the diary. So the app hands the phone a
// small summary (widgetSnapshot: plain data in, plain data out) whenever something changes, and the widgets
// draw from that. Today and the next three days are in it, so the ring empties itself at midnight without the
// app being opened. What is tapped on a widget (a habit ticked, water added, a fast started) is kept by the
// phone and collected here the next time the app opens (widgetsDrain).
//
// The rules live here, in one place:
//  - nothing from Strava is ever in the summary: Strava activities are not part of the diary, and this is
//    given nothing but the diary. Do not add them.
//  - exercise does not raise the day's budget: `target` is the same figure Today shows.
//  - no price, plan or payment link.
//  - a coach's part names clients by first name and initial only, carries no client's weight, food or health
//    figure, and a sample client is marked as a sample.
//  - the summary stays on the phone. It is wiped when the person signs out (widgetsClear).
//  - a food on a widget is one of the person's own usual foods, at the amount they last had it, with the
//    figures the diary keeps for it. It is never on the lock screen.
//  - words said to Siri ("Tell Ember what I had") stay on the phone until the app opens, and then go to Ember
//    AI only as words spoken in the app do. A note older than a day and a half is dropped, never logged late.
import { isNative, nativePlatform } from './native.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

/** Goes up when the shape changes; the Swift side reads this and shows "Open Ember to update" for one it does not know. */
export const WIDGET_V = 2;
/** How many days the summary carries, today first. */
export const WIDGET_DAYS = 4;
/** Where a tap on a widget lands: ie.ember.app://w/<name>. The only names a link can carry. */
export const WIDGET_LINKS = /** @type {const} */ ([
  'today',
  'search',
  'scan',
  'talk',
  'photo',
  'todo',
  'train',
  'weight',
  'fast',
  'water',
  'coach',
  'meal',
  'recovery',
  'journey',
  'desk',
  'messages',
  'checkins',
  'habits',
  'client',
]);

const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const int = (v, lo = 0, hi = 1e7) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
};
const dec = (v, lo = 0, hi = 1e6) => {
  const n = Math.round(Number(v) * 10) / 10;
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
};
const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const addDay = (k, n) => {
  const d = new Date(k + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * A client's name as a coach's widget shows it: the first name and the initial of the last. A home screen is
 * seen by whoever is beside the phone, so a full name is never on it.
 * @param {string} name
 */
export function shortName(name) {
  const parts = str(name, 80).split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  const first = parts[0].slice(0, 16);
  return parts.length > 1 ? first + ' ' + parts[parts.length - 1][0].toUpperCase() + '.' : first;
}

/**
 * The streak on each of the coming days if the app is not opened again: a day not logged is covered by a
 * freeze while one is left, as the diary does, and after that the count goes to nought.
 * @param {{ count: number, done: boolean, freezes: number, onBreak?: boolean }} now
 * @param {number} days
 * @returns {{ n: number, done: boolean, freezes: number }[]} today first
 */
export function streakAhead(now, days = WIDGET_DAYS) {
  const out = [];
  let n = int(now.count),
    fr = int(now.freezes, 0, 9),
    done = !!now.done;
  for (let i = 0; i < days; i++) {
    if (i > 0) {
      // yesterday closed without a log: a freeze covers it, or the run ends
      if (!done && !now.onBreak) {
        if (fr > 0 && n > 0) fr--;
        else n = 0;
      }
      done = false;
    }
    out.push({ n, done, freezes: fr });
  }
  return out;
}

/** @param {any} t */
function cleanTodo(t) {
  if (!t || !str(t.t, 80)) return null;
  const k = t.k === 'tick' || t.k === 'amt' ? t.k : 'open';
  return {
    id: str(String(t.id || ''), 64),
    t: str(t.t, 80),
    s: str(t.s, 80),
    done: !!t.done,
    k,
    ...(k === 'amt' ? { v: dec(t.v), of: dec(t.of), step: dec(t.step, 0.1) || 1, u: str(t.u, 12) } : {}),
  };
}
/** @param {any} s */
const cleanSession = s =>
  s && str(s.name, 60)
    ? {
        name: str(s.name, 60),
        time: /^\d\d:\d\d$/.test(s.time || '') ? s.time : '',
        min: int(s.min, 0, 600),
        n: int(s.n, 0, 60),
        done: !!s.done,
      }
    : null;

/**
 * One day of the summary.
 * @param {any} d what the app knows about the day
 * @param {{ n: number, done: boolean, freezes: number }} st the streak on that day
 * @param {boolean} isToday a day still to come has nothing eaten, nothing drunk and nothing ticked
 */
function cleanDay(d, st, isToday) {
  const todo = (Array.isArray(d.todo) ? d.todo : []).map(cleanTodo).filter(Boolean).slice(0, 8);
  if (!isToday)
    for (const t of todo) {
      t.done = false;
      if (t.k === 'amt') t.v = 0;
    }
  const week = (Array.isArray(d.week) ? d.week : []).slice(0, 7).map(x => int(x, 0, 2));
  return {
    d: d.d,
    eaten: isToday ? int(d.eaten) : 0,
    target: int(d.target),
    p: isToday ? int(d.p) : 0,
    pT: int(d.pT),
    c: isToday ? int(d.c) : 0,
    cT: int(d.cT),
    f: isToday ? int(d.f) : 0,
    fT: int(d.fT),
    water: isToday ? int(d.water) : 0,
    waterT: int(d.waterT),
    logged: isToday && !!d.logged,
    streak: st.n,
    streakDone: st.done,
    freezes: st.freezes,
    brk: !!d.brk,
    todo,
    todoAll: Math.max(todo.length, int(d.todoAll, 0, 99)),
    todoDone: isToday ? Math.min(int(d.todoDone, 0, 99), Math.max(todo.length, int(d.todoAll, 0, 99))) : 0,
    session: cleanSession(d.session),
    week,
    weekDone: week.filter(x => x === 2).length,
    weekPlan: week.filter(x => x > 0).length,
  };
}

/**
 * The name a usual food goes by between the app and a widget: short, made from its name and brand, so the
 * app finds the same food again when a tap on it comes back.
 * @param {string} n
 * @param {string} [b]
 */
export function usualId(n, b) {
  const key = (String(n || '') + '|' + String(b || '')).toLowerCase();
  let h = 5381;
  for (let i = 0; i < key.length; i++) h = ((h * 33) ^ key.charCodeAt(i)) >>> 0;
  return 'u' + h.toString(36);
}

/** How many usual foods a meal carries, and the meals there are. */
export const USUAL_PER_MEAL = 6;
const MEAL_KEYS = ['b', 'l', 'd', 's'];

/** @param {any} list the person's usual foods by meal: see wgUsual in 05j-widgets.js */
function cleanUsual(list) {
  const out = [],
    per = {};
  for (const u of Array.isArray(list) ? list : []) {
    if (!u || !MEAL_KEYS.includes(u.m) || !str(u.n, 40) || !/^u[0-9a-z]{1,13}$/.test(u.id || '')) continue;
    if (!(Number(u.kcal) >= 0) || (per[u.m] || 0) >= USUAL_PER_MEAL) continue;
    if (out.some(x => x.m === u.m && x.id === u.id)) continue;
    per[u.m] = (per[u.m] || 0) + 1;
    out.push({
      id: u.id,
      m: u.m,
      n: str(u.n, 40),
      s: str(u.s, 40),
      kcal: int(u.kcal, 0, 5000),
      p: int(u.p, 0, 500),
      c: int(u.c, 0, 900),
      f: int(u.f, 0, 500),
      est: !!u.est, // a figure Ember AI estimated or recalled: the widget marks it Estimate, as the diary does
    });
  }
  return out;
}

/** @param {any} k the coach's desk */
function cleanDesk(k) {
  if (!k) return null;
  const rows = (Array.isArray(k.rows) ? k.rows : [])
    .map(r => ({ n: shortName(r.n), what: str(r.what, 60), sample: !!r.sample }))
    .filter(r => r.n && r.what)
    .slice(0, 6);
  const calls = (Array.isArray(k.calls) ? k.calls : [])
    .filter(c => Number.isFinite(+c.at))
    .map(c => ({ at: int(c.at, 0, 4e12), n: shortName(c.n), label: str(c.label, 40) }))
    .sort((a, b) => a.at - b.at)
    .slice(0, 6);
  const w = k.week || {};
  const clients = (Array.isArray(k.clients) ? k.clients : [])
    .map(c => ({
      id: str(String(c.id || ''), 64),
      n: shortName(c.n),
      sample: !!c.sample,
      ck: str(c.ck, 24),
      tone: ['good', 'gold', 'bad'].includes(c.tone) ? c.tone : '',
      // -1 where the client does not share that area: the widget says so instead of showing a nought
      sess: c.sess == null ? -1 : int(c.sess, 0, 14),
      plan: c.plan == null ? -1 : int(c.plan, 0, 14),
      logged: c.logged == null ? -1 : int(c.logged, 0, 7),
    }))
    .filter(c => c.id && c.n)
    .slice(0, 60);
  const ck = int(k.ck, 0, 999),
    msg = int(k.msg, 0, 999),
    late = int(k.late, 0, 999),
    todo = Math.max(int(k.todo, 0, 999), 0);
  return {
    todo,
    ck,
    msg,
    late,
    other: Math.max(0, todo - ck - msg - late),
    rows,
    calls,
    week: {
      in: int(w.in, 0, 999),
      of: int(w.of, 0, 999),
      review: int(w.review, 0, 999),
      late: int(w.late, 0, 999),
      due: int(w.due, 0, 999),
    },
    unread: int(k.unread, 0, 999),
    from: (Array.isArray(k.from) ? k.from : []).map(shortName).filter(Boolean).slice(0, 3),
    hab: k.hab
      ? {
          set: int(k.hab.set, 0, 999),
          run: int(k.hab.run, 0, 999),
          slip: int(k.hab.slip, 0, 999),
          built: int(k.hab.built, 0, 999),
        }
      : null,
    clients,
  };
}

/**
 * The summary the widgets draw from.
 * @param {any} input what the app knows: see wgInput in 05j-widgets.js for each part
 * @param {number} [now] the time it is made, in milliseconds
 */
export function widgetSnapshot(input, now = Date.now()) {
  const who = input && (input.who === 'client' || input.who === 'coach') ? input.who : 'none';
  /** @type {any} */
  const out = { v: WIDGET_V, at: now, who, name: '' };
  if (who === 'none' || !input) return out; // signed out: nothing of anyone's stays on the home screen
  out.name = str(input.name, 24);

  const days = (Array.isArray(input.days) ? input.days : []).filter(d => d && isDate(d.d)).slice(0, WIDGET_DAYS);
  if (days.length) {
    const first = days[0],
      ahead = streakAhead(
        { count: first.streak, done: !!first.streakDone, freezes: first.freezes, onBreak: !!first.brk },
        WIDGET_DAYS,
      );
    out.days = [];
    for (let i = 0; i < WIDGET_DAYS; i++) {
      // a day the app did not describe is drawn like the last one it did, with the right date
      const src = days[i] && days[i].d === addDay(first.d, i) ? days[i] : { ...days[days.length - 1], todo: [] };
      out.days.push(cleanDay({ ...src, d: addDay(first.d, i) }, ahead[i], i === 0));
    }
  }

  const f = input.fast;
  if (f && f.on)
    out.fast = { on: true, start: int(f.start, 0, 4e12), goal: [12, 14, 16, 18, 20].includes(+f.goal) ? +f.goal : 16 };

  const w = input.weight;
  if (w && Number(w.kg) > 0 && isDate(w.d))
    out.weight = {
      kg: dec(w.kg, 20, 400),
      d: w.d,
      pace: w.pace == null || !Number.isFinite(+w.pace) ? null : Math.round(+w.pace * 100) / 100,
      pts: (Array.isArray(w.pts) ? w.pts : [])
        .map(x => dec(x, 20, 400))
        .filter(x => x > 20)
        .slice(-30),
    };

  const c = input.coach;
  if (c && str(c.name, 40))
    out.coach = {
      name: str(c.name, 40),
      unread: int(c.unread, 0, 999),
      ckDue: isDate(c.ckDue) ? c.ckDue : '',
      call: int(c.call, 0, 4e12),
      pkg:
        c.pkg && str(c.pkg.title, 50)
          ? {
              title: str(c.pkg.title, 50),
              day: int(c.pkg.day, 0, 999),
              len: int(c.pkg.len, 0, 999),
              step: str(c.pkg.step, 60),
            }
          : null,
    };

  const m = input.meal;
  if (m && str(m.name, 60))
    out.meal = {
      plan: str(m.plan, 50),
      name: str(m.name, 60),
      slot: str(m.slot, 16),
      kcal: int(m.kcal, 0, 9999),
      p: int(m.p, 0, 999),
      left: int(m.left, 0, 20),
      est: !!m.est, // sized to the person's calories: the widget marks it Estimate, as the app does
    };

  const r = input.rec;
  if (r && isDate(r.d) && (r.score != null || r.sleep != null || r.hrv != null || r.rhr != null || r.steps != null))
    out.rec = {
      d: r.d,
      // -1 for a figure the device did not give: the widget leaves it out
      score: r.score == null ? -1 : int(r.score, 0, 100),
      sleep: r.sleep == null ? -1 : dec(r.sleep, 0, 24),
      need: r.need == null ? -1 : dec(r.need, 0, 24),
      perf: r.perf == null ? -1 : int(r.perf, 0, 100),
      hrv: r.hrv == null ? -1 : int(r.hrv, 0, 400),
      rhr: r.rhr == null ? -1 : int(r.rhr, 0, 250),
      strain: r.strain == null ? -1 : dec(r.strain, 0, 21),
      steps: r.steps == null ? -1 : int(r.steps, 0, 200000),
      stepGoal: int(r.stepGoal, 0, 200000),
      src: r.src === 'whoop' ? 'whoop' : r.src === 'health' ? 'health' : '',
      // the last fortnight's recovery scores and hours of sleep, oldest first, for the small chart
      scores: (Array.isArray(r.scores) ? r.scores : []).slice(-14).map(x => (x == null ? -1 : int(x, 0, 100))),
      sleeps: (Array.isArray(r.sleeps) ? r.sleeps : []).slice(-14).map(x => (x == null ? -1 : dec(x, 0, 24))),
    };

  // the person's own place on a group's journey: nobody else's marker, name or distance is ever given here
  const j = input.journey;
  if (j && str(j.name, 50) && int(j.finish) > 0)
    out.journey = {
      name: str(j.name, 50),
      km: int(j.km, 0, 1e6),
      finish: int(j.finish, 1, 1e6),
      next: str(j.next, 40),
      nextKm: int(j.nextKm, 0, 1e6),
      way: str(j.way, 24),
      streak: int(j.streak, 0, 999),
      day: int(j.day, 0, 999),
      len: int(j.len, 0, 999),
      state: j.state === 'soon' || j.state === 'over' ? j.state : 'on',
    };

  const usual = days.length ? cleanUsual(input.usual) : [];
  if (usual.length) out.usual = usual;

  if (who === 'coach' || input.desk) out.desk = cleanDesk(input.desk);
  return out;
}

/** The longest a note said to Siri may be, and how long one is kept (milliseconds). */
export const SAY_MAX = 300;
export const SAY_KEEP = 36 * 3600e3;

/**
 * The notes said to Siri as one thing to tell Ember AI, oldest first: today's as they were said, yesterday's
 * marked as yesterday's so the food goes on that day, and anything older left out.
 * @param {{ k: string, t?: string, d?: string, at: number }[]} acts
 * @param {string} today the day it is, as YYYY-MM-DD
 */
export function saidWords(acts, today) {
  if (!isDate(today)) return '';
  const yesterday = addDay(today, -1),
    parts = [];
  for (const a of Array.isArray(acts) ? acts : []) {
    if (!a || a.k !== 'say' || !a.t) continue;
    const t = String(a.t)
      .trim()
      .replace(/[.\s]+$/, '');
    if (!t) continue;
    if (a.d === today) parts.push(t);
    else if (a.d === yesterday) parts.push('Yesterday I had ' + t);
  }
  return parts.join('. ').slice(0, 600);
}

/**
 * What was tapped on a widget since the app was last open, made safe: only the kinds the widgets can send,
 * with sensible values, oldest first.
 * @param {any} list
 * @param {number} [now]
 * @returns {({ k: 'water', n: number, d: string, at: number } | { k: 'tick', id: string, d: string, at: number }
 *   | { k: 'amt', id: string, by: number, d: string, at: number } | { k: 'fastStart', at: number } | { k: 'fastEnd', at: number }
 *   | { k: 'food', id: string, m: string, d: string, at: number } | { k: 'weight', kg: number, d: string, at: number }
 *   | { k: 'say', t: string, d: string, at: number })[]}
 */
export function cleanActions(list, now = Date.now()) {
  const out = [];
  for (const a of Array.isArray(list) ? list : []) {
    if (!a || typeof a !== 'object') continue;
    const at = Number(a.at);
    if (!Number.isFinite(at) || at > now + 60000 || at < now - 7 * 864e5) continue; // a week old is too old to trust
    if (a.k === 'water' && isDate(a.d) && Number(a.n) > 0) out.push({ k: 'water', n: int(a.n, 1, 2000), d: a.d, at });
    else if (a.k === 'tick' && isDate(a.d) && str(a.id, 64)) out.push({ k: 'tick', id: str(a.id, 64), d: a.d, at });
    else if (a.k === 'amt' && isDate(a.d) && str(a.id, 64) && Number(a.by) > 0)
      out.push({ k: 'amt', id: str(a.id, 64), by: dec(a.by, 0.1, 1000), d: a.d, at });
    else if (a.k === 'fastStart' || a.k === 'fastEnd') out.push({ k: a.k, at });
    // a usual food tapped on a widget: only its name between the two sides comes back, never a figure
    else if (a.k === 'food' && isDate(a.d) && /^u[0-9a-z]{1,13}$/.test(a.id || '') && MEAL_KEYS.includes(a.m))
      out.push({ k: 'food', id: a.id, m: a.m, d: a.d, at });
    else if (a.k === 'weight' && isDate(a.d) && Number(a.kg) >= 25 && Number(a.kg) <= 400)
      out.push({ k: 'weight', kg: dec(a.kg, 25, 400), d: a.d, at });
    // words said to Siri: kept a day and a half at most, so a note is never logged long after it was said
    else if (a.k === 'say' && isDate(a.d) && str(a.t, SAY_MAX) && at >= now - SAY_KEEP)
      out.push({ k: 'say', t: str(a.t, SAY_MAX).replace(/\s+/g, ' '), d: a.d, at });
  }
  return out.sort((a, b) => a.at - b.at).slice(-200);
}

/**
 * Where a tap on a widget should land, from the link that opened the app.
 * @param {string} url ie.ember.app://w/scan, or ie.ember.app://w/client?id=abc
 * @returns {{ to: (typeof WIDGET_LINKS)[number], id: string } | null} null if it is not a widget's link
 */
export function widgetLink(url) {
  const m = typeof url === 'string' && /^ie\.ember\.app:\/\/w\/([a-z]+)(?:\?(.*))?$/.exec(url);
  if (!m) return null;
  const to = /** @type {(typeof WIDGET_LINKS)[number]} */ (m[1]);
  if (!WIDGET_LINKS.includes(to)) return null;
  const id = new URLSearchParams(m[2] || '').get('id') || '';
  return { to, id: /^[\w:-]{1,64}$/.test(id) ? id : '' };
}

/**
 * What the lock screen and Dynamic Island show during a session.
 * @param {any} wk the session under way: { name, start, items: [{ name, sets: [{ done }] }], timer: { end, total, label } | null }
 * @param {number} [now]
 */
export function workoutState(wk, now = Date.now()) {
  if (!wk || !Array.isArray(wk.items)) return null;
  const items = wk.items.filter(it => it && Array.isArray(it.sets) && it.sets.length);
  // the exercise in hand is the first with a set still to do
  const i = items.findIndex(it => it.sets.some(s => !s.done)),
    cur = i < 0 ? items[items.length - 1] : items[i],
    nxt = i < 0 ? null : items[i + 1];
  const t = wk.timer && Number(wk.timer.end) > now ? wk.timer : null;
  return {
    name: str(wk.name, 40) || 'Workout',
    start: int(wk.start, 0, 4e12),
    ex: cur ? str(cur.name, 40) : '',
    set: cur ? Math.min(cur.sets.filter(s => s.done).length + 1, cur.sets.length) : 0,
    sets: cur ? cur.sets.length : 0,
    load: cur ? str(cur.load, 24) : '',
    next: nxt ? str(nxt.name, 40) : '',
    exI: i < 0 ? items.length : i + 1,
    exN: items.length,
    done: i < 0 && items.length > 0,
    restEnd: t ? int(t.end, 0, 4e12) : 0,
    restTotal: t ? int(t.total, 0, 3600) : 0,
    label: t ? str(t.label, 12) || 'Rest' : '',
  };
}

/* ---------- the bridge to the phone. In a browser, and on Android, none of this does anything. ---------- */

/* The browser test plays the phone with a stand-in at globalThis.EMBER_WIDGETS_STUB (put, drain, key, workout,
   endWorkout), as the health test does; nothing else sets it. */
const stub = () => /** @type {any} */ (globalThis).EMBER_WIDGETS_STUB || null;

/** True where widgets exist: inside the iPhone app. */
export const widgetsOn = () => (isNative() && nativePlatform() === 'ios') || !!stub();

// The plugin is wrapped in an object: a Capacitor plugin returned straight from an async function is asked
// for `then` by the promise and the call never finishes.
let held = null;
const plugin = async () => {
  if (stub()) return { w: stub() };
  if (!held) held = { w: (await import('@capacitor/core')).registerPlugin('EmberWidgets') };
  return held;
};

let lastSent = '';
/**
 * Hand the summary to the phone and ask it to redraw the widgets. Does nothing if nothing changed.
 * @param {ReturnType<typeof widgetSnapshot>} snap
 * @returns {Promise<'ok' | 'same' | 'unavailable' | 'failed'>}
 */
export async function widgetsPut(snap) {
  if (!widgetsOn()) return 'unavailable';
  const json = JSON.stringify(snap),
    key = JSON.stringify({ ...snap, at: 0 });
  if (key === lastSent) return 'same';
  try {
    const { w } = await plugin();
    await /** @type {any} */ (w).put({ json });
    lastSent = key;
    return 'ok';
  } catch (e) {
    return 'failed';
  }
}

/**
 * Take what was tapped on the widgets since the app was last open, and where a control in Control Centre
 * asked the app to open, if one did. The phone forgets both once they are taken.
 * @returns {Promise<{ acts: ReturnType<typeof cleanActions>, link: ReturnType<typeof widgetLink> }>}
 */
export async function widgetsDrain() {
  if (!widgetsOn()) return { acts: [], link: null };
  try {
    const { w } = await plugin();
    const r = await /** @type {any} */ (w).drain();
    return { acts: cleanActions(JSON.parse((r && r.json) || '[]')), link: widgetLink((r && r.link) || '') };
  } catch (e) {
    return { acts: [], link: null };
  }
}

/** Signed out: wipe the summary, so the widgets show nothing of anyone's. */
export async function widgetsClear() {
  lastSent = '';
  if (!widgetsOn()) return;
  try {
    const { w } = await plugin();
    await /** @type {any} */ (w).put({ json: JSON.stringify(widgetSnapshot(null)) });
    await /** @type {any} */ (w).endWorkout();
    await /** @type {any} */ (w).key({ json: '' }); // a coach's widgets stop asking the server too
  } catch (e) {}
}

/**
 * What a coach's widgets need to ask Ember's server for fresh counts while the app is closed: where to ask,
 * the app's public key, and the person's own counts-only key (made by `widget_key_make`, which opens four
 * numbers and nothing else). null when any part is missing or misshapen.
 * @param {string} key
 * @param {string} [url]
 * @param {string} [apikey]
 */
export function countsConfig(key, url = SUPABASE_URL, apikey = SUPABASE_KEY) {
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(String(url || ''))) return null;
  if (!apikey || typeof apikey !== 'string' || !/^[0-9a-f]{64}$/.test(String(key || ''))) return null;
  return { url: url + '/rest/v1/rpc/widget_counts', apikey, key };
}

/**
 * Hand the phone the counts key, or take it away (null).
 * @param {ReturnType<typeof countsConfig>} cfg
 * @returns {Promise<boolean>} whether the phone has it
 */
export async function widgetsKey(cfg) {
  if (!widgetsOn()) return false;
  try {
    const { w } = await plugin();
    await /** @type {any} */ (w).key({ json: cfg ? JSON.stringify(cfg) : '' });
    return !!cfg;
  } catch (e) {
    return false;
  }
}

let lastLive = '';
/**
 * Show, bring up to date or end the live session on the lock screen.
 * @param {ReturnType<typeof workoutState>} state null ends it
 */
export async function workoutLive(state) {
  if (!widgetsOn()) return;
  const json = state ? JSON.stringify(state) : '';
  if (json === lastLive) return;
  lastLive = json;
  try {
    const { w } = await plugin();
    if (state) await /** @type {any} */ (w).workout({ json });
    else await /** @type {any} */ (w).endWorkout();
  } catch (e) {}
}
