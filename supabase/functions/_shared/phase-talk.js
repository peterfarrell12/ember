// @ts-check
// A phase (a package) Ember AI drafted or changed from a coach's words, checked before anyone sees it. The server
// runs this on Ember AI's reply before sending it back, and the app runs it again on what arrives. (Round 3 of
// "Library with Ember AI: the plan", approved by the owner 6 December 2026.)
//
// A reply is one of two things: a question ("How many weeks?"), or the phase as it now stands, with a line on what
// was done. Anything else is refused (null).
//
// A step that was there before is named by its number (`n`) and the day it is on, so what the coach wrote in it is
// never sent back through Ember AI and never reworded by accident. What the coach already has (lessons, forms, meal
// plans, days of their programmes) is named by its number in the list the app sent, and the app looks it up:
// a number that is not in the list is dropped there and said. Ember AI is told the coach's words, the phase and
// those titles, never a client's name, figure or anything they share. A sentence that promises a result or makes a
// medical claim is dropped, as it is from a coach's set-up.

import { CLAIMS } from './coach-setup.js';

/** The kinds of step a phase holds: the same ten as the builder (PKG_KINDS in packages.js). */
export const PH_KINDS = [
  'lesson',
  'habit',
  'form',
  'note',
  'workout',
  'cardio',
  'stat',
  'photo',
  'message',
  'menu',
];
const CARDIO = ['walk', 'run', 'ride', 'swim', 'row', 'other'];
const MEAS = ['Waist', 'Hips', 'Chest', 'Thigh', 'Arm'];
const POSES = ['front', 'side', 'back'];
const EVERY = [1, 2, 3, 7];
export const PH_MAX_STEPS = 80;
export const PH_MAX_DAY = 181; // counted from 1, as a coach sees it
/** The most lessons Ember AI is asked to write out in one turn, so a reply is never cut short. */
export const PH_MAX_LESSONS = 10;

const clean = (s, n) =>
  String(s == null ? '' : s)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
/* words of more than one line: paragraphs are kept */
const long = (s, n) =>
  String(s == null ? '' : s)
    .replace(/\r/g, '')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, n);
/* the sentences that promise a result or make a medical claim are left out, and the rest is kept */
const honest = s =>
  CLAIMS.test(s)
    ? s
        .split('\n')
        .map(p => (p.match(/[^.!?]+[.!?]*\s*/g) || []).filter(x => !CLAIMS.test(x)).join('').trim())
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    : s;
const say = (s, n) => honest(clean(s, n));
const int = (v, lo, hi) => {
  const n = v === '' || v == null || typeof v === 'boolean' ? NaN : Math.round(Number(v));
  return Number.isFinite(n) && n >= lo && n <= hi ? n : 0;
};

/** the days a step is on, counted from 1, in order and each once */
function onDays(s) {
  const from = Array.isArray(s.on) ? s.on : [s.on != null ? s.on : s.day];
  return [...new Set(from.map(x => int(x, 1, PH_MAX_DAY)).filter(Boolean))].sort((a, b) => a - b);
}

/** @param {any} s */
function phaseStep(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
  const on = onDays(s);
  if (!on.length) return null;
  const n = int(s.n, 1, PH_MAX_STEPS),
    k = PH_KINDS.includes(s.k) ? s.k : '',
    out = /** @type {Record<string, any>} */ ({ on });
  if (n) out.n = n;
  if (k) out.k = k;
  if (!n && !k) return null;
  const item = int(s.item, 1, 200);
  const t = say(s.t, k === 'message' ? 600 : k === 'note' ? 400 : 80);
  if (t) out.t = t;
  if (k === 'lesson') {
    const nt = honest(long(s.words != null ? s.words : s.nt, 2000)),
      key = say(s.key, 200),
      q = say(s.q, 200);
    if (nt) out.nt = nt;
    if (key) out.key = key;
    if (q) out.q = q;
    if (item) out.item = item;
    if (!n && !item && !(t && nt)) return null;
  } else if (k === 'habit') {
    const len = int(s.days, 1, 90),
      why = say(s.why, 140);
    if (len) out.len = len;
    if (why) out.why = why;
    if (!n && !t) return null;
  } else if (k === 'form' || k === 'menu') {
    if (item) out.item = item;
    if (!n && !item) return null;
  } else if (k === 'workout') {
    const ex = (Array.isArray(s.ex) ? s.ex : [])
      .map(x => clean(x, 80))
      .filter(Boolean)
      .slice(0, 16);
    if (item) out.item = item;
    else if (ex.length) out.ex = ex;
    if (!n && !item && !(t && ex.length)) return null;
  } else if (k === 'cardio') {
    if (CARDIO.includes(s.ty)) out.ty = s.ty;
    else if (!n) out.ty = 'other';
    const min = int(s.min, 1, 600),
      tg = clean(s.tg, 60);
    if (min) out.min = min;
    if (tg) out.tg = tg;
  } else if (k === 'stat') {
    const m = (Array.isArray(s.m) ? s.m : []).filter(x => MEAS.includes(x));
    if (s.w === 1 || s.w === true || !m.length) out.w = 1;
    if (m.length) out.m = m;
  } else if (k === 'photo') {
    const p = (Array.isArray(s.p) ? s.p : []).filter(x => POSES.includes(x));
    out.p = p.length ? p : POSES.slice();
  } else if ((k === 'note' || k === 'message') && !n && !t) return null;
  return out;
}

/**
 * What may come back from a turn, or null when nothing usable did.
 * @param {any} r
 * @returns {{ q: string } | { say: string, title: string, about: string, every: number, order: string,
 *   stages: { w: number, n: string }[], steps: any[] } | null}
 */
export function phaseTalkCheck(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const steps = (Array.isArray(r.steps) ? r.steps : []).map(phaseStep).filter(Boolean).slice(0, PH_MAX_STEPS);
  if (!steps.length) {
    const q = clean(r.q || r.question, 240);
    return q ? { q } : null;
  }
  const stages = (Array.isArray(r.stages) ? r.stages : [])
    .map(x => ({ w: int(x && (x.week != null ? x.week : x.w), 1, 26), n: clean(x && (x.name || x.n), 40) }))
    .filter((x, i, a) => x.w && x.n && a.findIndex(y => y.w === x.w) === i)
    .sort((a, b) => a.w - b.w)
    .slice(0, 12);
  return {
    say: clean(r.say, 400),
    title: say(r.title, 80),
    about: say(r.about, 300),
    every: EVERY.includes(Number(r.every)) ? Number(r.every) : 0,
    order: r.order === 'seq' ? 'seq' : r.order === 'day' ? 'day' : '',
    stages,
    steps,
  };
}
