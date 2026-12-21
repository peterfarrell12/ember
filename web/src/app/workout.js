// @ts-check
/* The rules of a workout in progress: its clocks (a rest, a hold, a finisher done against the clock), what a
   finisher came to, how far the session has got, and the days of the week a programme is trained on. Nothing
   here draws or stores anything, so it can be tested in Node.

   Cillian's and Peter's call of 9 December 2026 ("Fixes from Cillian's 9 Dec call: the plan", rows 7, 11, 12, 14
   and 17, https://claude.ai/artifact/MH7jjGEoJ8JhzACmA78s3Z): a finisher is one tile with its exercises under a
   large countdown; an AMRAP, an EMOM and a piece done for time each have a clock; calories are a unit for the
   rower and the SkiErg; and starting a programme asks which days it is trained on.

   A clock in a session is the object it always was, { end, total, label }, so the lock screen follows it:
     clock     the row of the session that carries it (a finisher's first exercise)
     k         'amrap', 'emom' or 'fortime'
     every     seconds between tones (an EMOM: 60)
     up        counts up to its cap (for time)
     lead      seconds of "get ready" before it starts; `end` is that much later
   On the finisher's first exercise the session keeps: rd (rounds finished), ft (seconds, for time), left (seconds
   left when paused), ran (the clock ran out), cap (the cap was reached before the work was done) and lg (with
   splits: the clock, in seconds, at the end of each leg so far). */

/** The set types done against a clock. */
export const CLOCKS = ['amrap', 'emom', 'fortime'];
/** @param {any} st @returns {'' | 'amrap' | 'emom' | 'fortime'} */
export const clockKind = st => (CLOCKS.includes(st) ? st : '');

/* a piece done for time, explained as the other set types are (progplan.js has the rest). Written by hand,
   general guidance on how the method is done; drafted for Cillian to check. */
export const FOR_TIME = {
  k: 'fortime',
  n: 'For time',
  timed: true,
  how: 'Do the work shown, every round of it, as fast as you can with good form. Start the clock, and stop it when the last rep is done. If the clock reaches the time cap first, stop there and note how far you got.',
  why: 'your time is the score, so the same piece next month shows whether you are fitter.',
  /** @type {[number, string][]} */
  pic: [
    [100, 'Round 1'],
    [100, 'Round 2'],
    [100, 'Round 3'],
    [0, 'Stop the clock'],
  ],
};

/* ---------- reps, as a coach writes them ---------- */
/**
 * What a row asks for: "8-12", "45s", "2 min", "250 m", "15 cal". Calories and metres have no weight beside them.
 * @param {any} reps @returns {{ lo: number, hi: number, u: 'reps' | 's' | 'min' | 'm' | 'km' | 'cal' }}
 */
export function repsOf(reps) {
  const m = String(reps == null ? '' : reps).match(
    /(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*(secs?|s|mins?|km|m|k?cals?|calories)?(?![a-z])/i,
  );
  if (!m) return { lo: 0, hi: 0, u: 'reps' };
  const raw = (m[3] || '').toLowerCase(),
    u = /^s/.test(raw)
      ? 's'
      : /^min/.test(raw)
        ? 'min'
        : /cal/.test(raw)
          ? 'cal'
          : raw === 'km' || raw === 'm'
            ? raw
            : 'reps';
  return { lo: +m[1], hi: +(m[2] || m[1]), u };
}
/** What is asked, in words for a chip: "8-12 reps", "15 cal", "45 s", "250 m". Words a coach wrote stay as written. */
export function repsWords(reps) {
  const s = String(reps == null ? '' : reps).trim();
  if (!s) return '';
  if (/^\d+(?:\s*-\s*\d+)?$/.test(s)) return s.replace(/\s+/g, '') + ' reps';
  const m = s.match(/^(\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?)\s*(secs?|s|mins?|km|m|k?cals?|calories)$/i);
  if (!m) return s;
  const r = repsOf(s);
  return m[1].replace(/\s+/g, '') + ' ' + r.u;
}
/** The word over the column a set's amount is typed in. */
export const repsHead = u => ({ s: 'seconds', min: 'minutes', m: 'metres', km: 'km', cal: 'calories' })[u] || 'reps';

/* ---------- finishers: rows done together against one clock ---------- */
/** Minutes on a clock, 1 to 180, and 10 when nothing was said. */
const mins = v => {
  const n = Math.round(Number(v));
  return n >= 1 && n <= 180 ? n : 10;
};
/**
 * The groups of a day's rows that are done against a clock: a row whose set type is an AMRAP, an EMOM or for
 * time, with every row paired after it (`ss`). For a piece done for time the first row's sets are its rounds.
 * @param {any[]} items
 * @returns {{ from: number, to: number, k: 'amrap' | 'emom' | 'fortime', min: number, rounds: number, sp?: 1 }[]}
 *   sp is set where a split is recorded at each station
 */
export function clockGroups(items) {
  const out = [],
    list = Array.isArray(items) ? items : [];
  for (let j = 0; j < list.length; j++) {
    // a run starts at j and goes on while each row says it runs into the next
    let to = j;
    while (list[to] && list[to].ss && list[to + 1]) to++;
    const k = clockKind(list[j] && list[j].st);
    if (k)
      out.push({
        from: j,
        to,
        k,
        min: mins(list[j].min),
        rounds: k === 'fortime' ? Math.max(1, Math.min(20, Math.round(Number(list[j].sets) || 1))) : 0,
        ...(k === 'fortime' && list[j].sp ? { sp: 1 } : {}),
      });
    j = to;
  }
  return out;
}
/** "AMRAP 12 min", "EMOM 10 min", "3 rounds for time, 15 min cap". */
export function clockWords(k, min, rounds = 0) {
  if (k === 'fortime') return (rounds > 1 ? rounds + ' rounds for time' : 'For time') + ', ' + min + ' min cap';
  return (k === 'emom' ? 'EMOM' : 'AMRAP') + ' ' + min + ' min';
}

/* ---------- clocks ---------- */
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
export const clockFace = mmss;

/** A rest after a set. @param {number} secs @param {number} now @param {string} [next] what comes after it */
export function restTimer(secs, now, next) {
  const total = Math.max(5, Math.min(900, Math.round(Number(secs) || 0)));
  return { end: now + total * 1000, total, label: 'Rest', ...(next ? { next } : {}) };
}
/**
 * A finisher's clock, started or picked up where it was paused.
 * @param {'amrap' | 'emom' | 'fortime'} k @param {number} i the session row that carries it
 * @param {number} total seconds on the clock (the cap, for time) @param {number} left seconds still to run
 * @param {number} now @param {number} [lead] seconds of "get ready" first
 */
export function clockTimer(k, i, total, left, now, lead = 0) {
  const run = left > 0 && left < total ? left : total;
  return {
    end: now + (lead + run) * 1000,
    total,
    label: k === 'emom' ? 'EMOM' : k === 'fortime' ? 'For time' : 'AMRAP',
    clock: i,
    k,
    ...(k === 'emom' ? { every: 60 } : {}),
    ...(k === 'fortime' ? { up: 1 } : {}),
    ...(lead > 0 ? { lead } : {}),
  };
}
/**
 * Where a clock stands at a moment.
 * @param {{ end: number, total: number, up?: number, lead?: number } | null} t @param {number} now
 * @returns {{ left: number, gone: number, lead: number, pct: number, face: string, over: boolean }}
 *   left and gone in seconds; lead is what remains of "get ready"; face is what the clock shows
 */
export function timerNow(t, now) {
  if (!t) return { left: 0, gone: 0, lead: 0, pct: 0, face: '0:00', over: true };
  const raw = (t.end - now) / 1000,
    lead = Math.max(0, raw - t.total),
    left = Math.max(0, Math.min(t.total, raw)),
    gone = t.total - left;
  return {
    left,
    gone,
    lead,
    pct: t.total ? Math.max(0, Math.min(100, (gone / t.total) * 100)) : 100,
    face: lead > 0 ? String(Math.ceil(lead)) : mmss(t.up ? Math.floor(gone) : Math.ceil(left)),
    over: raw <= 0,
  };
}
/**
 * The sounds due between two looks at a clock: a tick on each of the last seconds (of "get ready", and of
 * the clock itself when it is long enough to be worth it), 'go' as the lead ends, 'minute' at the top of each
 * minute of an EMOM, and 'end'.
 * @param {{ end: number, total: number, every?: number, lead?: number }} t
 * @param {number} before the moment of the last look @param {number} now
 * @returns {('tick' | 'go' | 'minute' | 'end')[]}
 */
export function timerCues(t, before, now) {
  const a = (t.end - before) / 1000,
    b = (t.end - now) / 1000,
    out = [],
    crossed = x => a > x && b <= x;
  if (b >= a) return out;
  if (t.lead) {
    for (const s of [3, 2, 1]) if (s < t.lead && crossed(t.total + s)) out.push('tick'); // Start's own tone is the first
    if (crossed(t.total)) out.push('go');
  }
  if (t.every && b > 0 && b < t.total) {
    const m = x => Math.floor((t.total - Math.min(t.total, x)) / t.every);
    if (m(b) > m(a)) out.push('minute');
  }
  if (t.total >= 10) for (const s of [3, 2, 1]) if (crossed(s)) out.push('tick');
  if (crossed(0)) out.push('end');
  return /** @type {any} */ (out);
}
/**
 * An EMOM part-way: which minute it is in and whose turn it is, the stations taken minute about.
 * @param {number} total seconds @param {number} left seconds @param {number} stations
 * @returns {{ minute: number, of: number, at: number }} at is the station's place, from 0
 */
export function emomAt(total, left, stations) {
  const of = Math.max(1, Math.round(total / 60)),
    minute = Math.min(of, Math.floor((total - Math.max(0, Math.min(total, left))) / 60) + 1);
  return { minute, of, at: (minute - 1) % Math.max(1, stations) };
}

/* ---------- what a finisher came to ---------- */
/** A time for a piece done for time: whole seconds, 1 second to 3 hours, else 0. */
export const cleanFt = v => {
  const n = Math.round(Number(v));
  return n >= 1 && n <= 10800 ? n : 0;
};
/**
 * Where a piece with splits has got to: which leg is next, whose station it is, and the round.
 * @param {number} done legs finished @param {number} stations @param {number} rounds
 * @returns {{ of: number, at: number, round: number, last: boolean, over: boolean }} at is the station's place
 */
export function legAt(done, stations, rounds) {
  const n = Math.max(1, stations),
    of = n * Math.max(1, rounds),
    k = Math.min(done, of - 1);
  return { of, at: k % n, round: Math.floor(k / n) + 1, last: done === of - 1, over: done >= of };
}
/** Rounds finished: a whole number 1 to 200, else 0. */
export const cleanRd = v => {
  const n = Math.round(Number(v));
  return n >= 1 && n <= 200 ? n : 0;
};
/**
 * A finisher's result in words, for the tile, the finish card and the session's record: "5 rounds",
 * "Finished in 8:42", "Time cap reached, 2 of 3 rounds". Nothing when there is nothing to say yet.
 * @param {string} k @param {{ rd?: any, ft?: any, cap?: any, ran?: any }} r @param {number} [rounds] rounds asked, for time
 */
export function finisherResult(k, r, rounds = 0) {
  const rd = cleanRd(r && r.rd),
    ft = cleanFt(r && r.ft),
    n = rd + (rd === 1 ? ' round' : ' rounds');
  if (k === 'fortime') {
    if (ft) return 'Finished in ' + mmss(ft);
    if (r && r.cap)
      return (
        'Time cap reached' +
        (rd ? ', ' + rd + (rounds > 1 ? ' of ' + rounds : '') + (rd === 1 && rounds <= 1 ? ' round' : ' rounds') : '')
      );
    return '';
  }
  if (k === 'amrap') return rd ? n : '';
  if (k === 'emom') return r && r.ran ? 'Every minute done' : '';
  return '';
}
/** The same, short, beside an exercise in a session's record: "5 rounds", "8:42", "Time cap". */
export function resultShort(it) {
  const ft = cleanFt(it && it.ft),
    rd = cleanRd(it && it.rd);
  return [ft ? mmss(ft) : it && it.cap ? 'Time cap' : '', rd ? rd + (rd === 1 ? ' round' : ' rounds') : '']
    .filter(Boolean)
    .join(', ');
}

/* ---------- how far a session has got ---------- */
/**
 * @param {{ sets: { done?: any }[] }[]} items
 * @returns {{ sets: number, done: number, exN: number, exDone: number, cur: number, pct: number }}
 *   cur is the first exercise with a set still to do, or -1 when every set is ticked
 */
export function sessionAt(items) {
  const list = (Array.isArray(items) ? items : []).filter(it => it && Array.isArray(it.sets));
  let sets = 0,
    done = 0,
    exDone = 0,
    cur = -1;
  list.forEach((it, i) => {
    const d = it.sets.filter(s => s && s.done).length;
    sets += it.sets.length;
    done += d;
    if (it.sets.length && d === it.sets.length) exDone++;
    else if (cur < 0 && it.sets.length) cur = i;
  });
  return { sets, done, exN: list.length, exDone, cur, pct: sets ? Math.round((done / sets) * 100) : 0 };
}

/**
 * The exercise to do next, given the one last touched: a superset or a circuit goes on to whichever of its
 * exercises has the fewest sets done; a single exercise carries on until its sets are done; then the next one
 * down the list with a set left, and only then anything skipped above it. -1 with nothing left.
 * @param {{ sets: any[], t?: any }[]} items @param {number} [at] the exercise last touched
 * @returns {number}
 */
export function nextAt(items, at) {
  const list = Array.isArray(items) ? items : [],
    left = (/** @type {any} */ it) => !!it && Array.isArray(it.sets) && it.sets.some(s => !s.done),
    first = list.findIndex(left);
  if (first < 0 || at === undefined || !Number.isInteger(at) || !list[at]) return first;
  let a = at,
    b = at;
  while (a > 0 && list[a - 1].t && list[a - 1].t.ss) a--;
  while (list[b].t && list[b].t.ss && list[b + 1]) b++;
  let best = -1,
    least = Infinity;
  for (let i = a; i <= b; i++) {
    const n = left(list[i]) ? list[i].sets.filter(s => s.done).length : Infinity;
    if (n < least) {
      least = n;
      best = i;
    }
  }
  if (best >= 0) return best;
  const after = list.findIndex((it, i) => i > b && left(it));
  return after >= 0 ? after : first;
}

/* ---------- the days of the week a programme is trained on ---------- */
/* Monday is 0. A spread with a day's rest between sessions where the week allows it. */
const SPREAD = [[], [0], [0, 3], [0, 2, 4], [0, 1, 3, 4], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6]];
/**
 * The days to offer when a programme is started: the days already picked when there are as many as the
 * programme has sessions, else an even spread of that many.
 * @param {number} sessions sessions a week @param {number[]} [have] days already picked
 * @returns {number[]}
 */
export function daysFor(sessions, have = []) {
  const n = Math.max(1, Math.min(7, Math.round(Number(sessions) || 0) || 3)),
    mine = [...new Set((have || []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  return mine.length === n ? mine : SPREAD[n].slice();
}
const WDS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** "Monday, Wednesday and Friday". */
export function trainDaysWords(days) {
  const names = [...new Set(days || [])]
    .filter(d => WDS[d])
    .sort()
    .map(d => WDS[d]);
  return names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0] || '';
}
/**
 * Whether starting a programme should ask for training days: none are picked, or not as many as it has sessions.
 * @param {number} sessions @param {number[]} have
 */
export const daysAsk = (sessions, have) =>
  !have || !have.length || have.length !== Math.max(1, Math.min(7, sessions || 0));
