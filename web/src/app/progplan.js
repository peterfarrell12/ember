// @ts-check
/* The rules behind a programme's blocks, its set types, reps in reserve, the folders a coach files programmes
   in, and a video on an exercise. Nothing here draws or stores anything, so it can be tested in Node.

   Cillian's feedback of 8 December 2026 (pieces C9 and P9 of "Cillian's first feedback: the plan"): a master
   programme is a run of blocks, each some weeks long with days of its own; every exercise can say how its sets
   are done (a drop set, rest-pause, an EMOM), how many reps to leave in reserve, and has a video one tap away.

   A programme is still the object it always was. What is new on it:
     p.folder          the folder a coach files it in (the coach's own; never sent to a client)
     p.blocks          [{ n, weeks, days }]: when there, p.days and p.weeks are the block being followed
     p.bi              which block p.days is (the client's copy moves on by date; a coach's master stays on 0)
   and on an exercise:
     it.st             how its sets are done, a key of SET_TYPES ('' is straight sets)
     it.min            the minutes on the clock for an AMRAP or an EMOM, and the time cap of a For time block
     it.rir            reps in reserve, "2" or "1-2"
   and, since the call of 9 December 2026:
     p.show            { tempo, rir }: whether the programme uses tempo and reps in reserve at all. The builder
                       draws those columns only when on, and a client is sent them only when on (showOf,
                       showApply); a coach can switch either for one client (kept in the coach's own record)
     it.reps           may be calories on a machine, written "15 cal" (repsUnit)
     For time          st 'fortime' on the first row of a block: min is the cap, and that row's sets are the
                       rounds to get through; sp 1 beside it asks for a split at each station
     it.rw             1 when the weight is the person's own race weight for the station (race.js), whatever the
                       division: it is worked out as the session starts, so one programme fits everyone on it"
   A set logged in a session is [kg, reps] as before, with the reps left in reserve third when it was asked for. */

/** @typedef {{ k: string, n: string, short?: string, timed?: boolean, how: string, why: string, pic: [number, string][] }} SetType */

/* How each kind of set works, in plain words: two or three sentences, one line of why, and a simple picture
   (bars: how tall, and the word under it; a bar of 0 is a rest). Written by hand, for a client to read
   mid-session. Drafted for Cillian to check. */
/** @type {SetType[]} */
export const SET_TYPES = [
  {
    k: '',
    n: 'Straight sets',
    short: 'Straight',
    how: 'Every set is the same: the same weight for the reps shown, then the rest shown. Stop each set while your form is still good.',
    why: 'it is the simplest way to get stronger, and the easiest to keep track of.',
    pic: [
      [100, 'Set 1'],
      [0, 'Rest'],
      [100, 'Set 2'],
      [0, 'Rest'],
      [100, 'Set 3'],
    ],
  },
  {
    k: 'ss',
    n: 'Superset',
    how: 'Two exercises back to back. Do a set of the first, go straight to the second with no rest, then take your rest. That is one round.',
    why: 'it fits more work into the same time.',
    pic: [
      [100, 'First'],
      [100, 'Second'],
      [0, 'Rest'],
      [100, 'First'],
      [100, 'Second'],
    ],
  },
  {
    k: 'circuit',
    n: 'Circuit',
    how: 'Three or more exercises one after another with no rest between them. Rest after the last one, then go round again.',
    why: 'it keeps your heart rate up and saves time.',
    pic: [
      [100, 'First'],
      [100, 'Second'],
      [100, 'Third'],
      [0, 'Rest'],
      [100, 'Again'],
    ],
  },
  {
    k: 'drop',
    n: 'Drop set',
    how: 'Do your set to the target reps. Then drop the weight by about 20% straight away and keep going, with no rest. Do this once or twice, as your coach has set.',
    why: 'it gets more good work out of the muscle in less time.',
    pic: [
      [100, 'Start weight'],
      [80, 'About 20% less'],
      [62, 'Again'],
    ],
  },
  {
    k: 'rp',
    n: 'Rest-pause',
    how: 'Do your set until you have one or two good reps left. Rest for about 15 seconds, then do a few more reps with the same weight. Repeat once or twice, as your coach has set.',
    why: 'you get more reps out of a weight that is heavy for you.',
    pic: [
      [100, 'Your set'],
      [0, '15 s'],
      [45, 'A few more'],
      [0, '15 s'],
      [30, 'Again'],
    ],
  },
  {
    k: 'myo',
    n: 'Myo-reps',
    how: 'Start with one longer set of about 12 to 20 reps, stopping a rep or two before you could do no more. Rest for about five breaths, then do 3 to 5 more reps. Keep going with those short sets until you can no longer match the reps.',
    why: 'it is a lot of hard reps in a short time, with a lighter weight.',
    pic: [
      [100, 'Long set'],
      [0, '5 breaths'],
      [35, '3 to 5'],
      [0, ''],
      [35, '3 to 5'],
      [0, ''],
      [35, '3 to 5'],
    ],
  },
  {
    k: 'cluster',
    n: 'Cluster set',
    how: 'One set split into small parts. Do a few reps, put the weight down for 15 to 30 seconds, and go again, until the reps for the set are done.',
    why: 'the short rests let you keep the weight heavy and every rep clean.',
    pic: [
      [70, 'A few reps'],
      [0, '20 s'],
      [70, 'A few more'],
      [0, '20 s'],
      [70, 'And again'],
    ],
  },
  {
    k: 'pyr',
    n: 'Pyramid',
    how: 'The weight goes up each set and the reps come down. Start lighter with more reps, and finish with your heaviest set of the fewest reps.',
    why: 'the lighter sets get you ready for the heavy one.',
    pic: [
      [55, 'Lighter, more reps'],
      [75, 'Heavier'],
      [100, 'Heaviest, fewest reps'],
    ],
  },
  {
    k: 'amrap',
    n: 'AMRAP',
    timed: true,
    how: 'As many rounds as possible. Start the clock for the time shown and keep going through the exercises in order, resting only when you need to. Count the rounds you finish.',
    why: 'it is a simple way to see your fitness improve: more rounds the next time.',
    pic: [
      [100, 'Round 1'],
      [100, 'Round 2'],
      [100, 'Round 3'],
      [100, 'Until the clock stops'],
    ],
  },
  {
    k: 'emom',
    n: 'EMOM',
    timed: true,
    how: 'Every minute on the minute. Start at the top of each minute, do the reps shown, and rest for whatever is left of that minute. With two exercises, take them minute about.',
    why: 'the clock sets the pace, so the work and the rest look after themselves.',
    pic: [
      [70, 'Minute 1'],
      [0, 'Rest'],
      [70, 'Minute 2'],
      [0, 'Rest'],
      [70, 'Minute 3'],
    ],
  },
  {
    k: 'fortime',
    n: 'For time',
    timed: true,
    how: 'Get through all of the work shown as fast as you can while every rep stays clean. Start the clock, go through the exercises in order for the rounds shown, and stop the clock on the last rep. If the time cap comes first, stop there and note how far you got.',
    why: 'your time is the score, so the next time you do it you can see that you are fitter.',
    pic: [
      [100, 'Round 1'],
      [100, 'Round 2'],
      [100, 'Round 3'],
      [35, 'Stop the clock'],
    ],
  },
];
/* reps in reserve, explained the same way */
export const RIR_HELP = {
  n: 'Reps in reserve',
  how: 'How many more reps you could have done with good form when you stopped. RIR 2 means you put the weight down with two reps left in you. RIR 0 means you could not have done another.',
  why: 'it tells you how hard a set should feel, so you push enough without burning out.',
  /** @type {[number, string][]} */
  pic: [
    [100, 'Reps you do'],
    [100, ''],
    [100, ''],
    [28, 'Left in reserve'],
    [28, ''],
  ],
};

/** The set types a coach can choose for a row (a superset and a circuit come from pairing rows instead). */
export const ST_PICK = SET_TYPES.filter(t => t.k !== 'ss' && t.k !== 'circuit');
export const setType = k => SET_TYPES.find(t => t.k === k) || null;
export const cleanSt = k => (ST_PICK.some(t => t.k === k) ? String(k) : '');
/** The set types done against one clock: an AMRAP, an EMOM, and a block done for time. */
export const isClock = k => k === 'amrap' || k === 'emom' || k === 'fortime';
export const isTimed = it => !!(it && isClock(it.st));
/** Rounds of a For time block: 1 to 20, and 1 when nothing was said. */
export const cleanRounds = v => {
  const n = Math.round(Number(v));
  return n >= 1 && n <= 20 ? n : 1;
};
/**
 * What a row's reps are counted in: "8-12" is reps, "30s" seconds, "400 m" metres, "15 cal" calories on a machine.
 * @param {any} s @returns {{ lo: number, hi: number, u: 'reps' | 's' | 'min' | 'm' | 'km' | 'cal' }}
 */
export function repsUnit(s) {
  const m = String(s || '').match(
    /(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*(sec|s|min|km|m|kcal|calories|cals|cal)?(?![a-z])/i,
  );
  if (!m) return { lo: 0, hi: 0, u: 'reps' };
  const w = (m[3] || '').toLowerCase(),
    u = w === 's' || w === 'sec' ? 's' : /cal/.test(w) ? 'cal' : w || 'reps';
  return { lo: +m[1], hi: +(m[2] || m[1]), u: /** @type {any} */ (u) };
}
/** Minutes on the clock for an AMRAP or an EMOM, or the cap of a For time block: 1 to 180 (a race simulation is long), and 10 when nothing was said. */
export const cleanMin = v => {
  const n = Math.round(Number(v));
  return n >= 1 && n <= 180 ? n : 10;
};

/**
 * Reps in reserve as a coach types it: one number or a range, 0 to 10. Anything else is nothing.
 * @param {any} v @returns {string}
 */
export function cleanRir(v) {
  const m = String(v == null ? '' : v)
    .replace(/[–—]/g, '-')
    .match(/^\s*(\d{1,2})(?:\s*-\s*(\d{1,2}))?\s*$/);
  if (!m) return '';
  const a = +m[1],
    b = m[2] === undefined ? a : +m[2];
  if (a > 10 || b > 10) return '';
  return a === b ? String(a) : Math.min(a, b) + '-' + Math.max(a, b);
}
/** Reps left in reserve as a person logs them on a set: a whole number 0 to 10, or '' for not said. */
export function cleanRirSet(v) {
  if (v === '' || v == null) return '';
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= 10 ? n : '';
}

/**
 * Runs of exercises done together: a row marked ss runs into the next.
 * @param {any[]} items @returns {{ from: number, to: number }[]}
 */
function runs(items) {
  const out = [];
  let from = -1;
  (items || []).forEach((it, j) => {
    if (it && it.ss && items[j + 1]) {
      if (from < 0) from = j;
    } else if (from >= 0) {
      out.push({ from, to: j });
      from = -1;
    }
  });
  return out;
}
/**
 * How the sets of row j are done, pairing included: its own type, else Superset or Circuit when it runs into
 * its neighbours, else straight sets. A timed type (AMRAP, EMOM) set on the first row of a run holds for the run.
 * @param {any[]} items @param {number} j @returns {string}
 */
export function stOf(items, j) {
  const it = (items || [])[j];
  if (!it) return '';
  const g = runs(items).find(r => j >= r.from && j <= r.to);
  if (g) {
    const head = items[g.from];
    if (isTimed(head)) return head.st;
    if (cleanSt(it.st)) return it.st;
    return g.to - g.from >= 2 ? 'circuit' : 'ss';
  }
  return cleanSt(it.st);
}
/**
 * A letter for every row, in order, as a coach writes a session out: A, B, C1, C2, D. Rows done together share
 * a letter and are numbered.
 * @param {any[]} items @returns {string[]}
 */
export function rowLetters(items) {
  const rs = runs(items),
    out = [];
  let n = 0;
  for (let j = 0; j < (items || []).length; j++) {
    const g = rs.find(r => j >= r.from && j <= r.to),
      L = String.fromCharCode(65 + (n % 26));
    if (g) {
      for (let k = g.from; k <= g.to; k++) out.push(L + (k - g.from + 1));
      j = g.to;
    } else out.push(L);
    n++;
  }
  return out;
}
/** The minutes of the clock row j is done against, when it is part of an AMRAP or an EMOM. */
export function minOf(items, j) {
  const g = runs(items).find(r => j >= r.from && j <= r.to),
    head = g ? items[g.from] : (items || [])[j];
  return isTimed(head) ? cleanMin(head.min) : 0;
}
/** The words on a row's set type: "Drop set", "EMOM 10 min", "Straight". */
export function stLabel(items, j) {
  const k = stOf(items, j),
    t = setType(k);
  if (!t) return '';
  if (k === 'fortime') {
    const r = roundsOf(items, j);
    return (r > 1 ? r + ' rounds for time' : 'For time') + ', ' + minOf(items, j) + ' min cap';
  }
  return t.timed ? t.n + ' ' + minOf(items, j) + ' min' : t.short || t.n;
}
/** The rounds to get through, for a row that is part of a For time block; 0 for anything else. */
export function roundsOf(items, j) {
  const g = runs(items).find(r => j >= r.from && j <= r.to),
    head = g ? items[g.from] : (items || [])[j];
  return head && head.st === 'fortime' ? cleanRounds(head.sets) : 0;
}
/**
 * Every block of a day: each run of rows done together, and each row that stands alone against a clock.
 * @param {any[]} items
 * @returns {{ from: number, to: number, k: string, min: number, rounds: number, letter: string }[]}
 */
export function groupsOf(items) {
  const L = rowLetters(items),
    out = [];
  for (let j = 0; j < (items || []).length; j++) {
    const g = runs(items).find(r => r.from === j),
      to = g ? g.to : j;
    if (g || isTimed(items[j]))
      out.push({
        from: j,
        to,
        k: stOf(items, j),
        min: minOf(items, j),
        rounds: roundsOf(items, j),
        letter: String(L[j] || '').replace(/\d+$/, ''),
      });
    j = to;
  }
  return out;
}
/* ---------- rows moved, and groups of rows ---------- */
/** The run of rows that row j is done with, or null when it stands alone. */
export function groupOf(items, j) {
  return runs(items).find(r => j >= r.from && j <= r.to) || null;
}
/**
 * Take row `fi` out of a day's rows, leaving the group it was in sound: the row before it no longer runs into
 * whatever follows the group, and a clock the row carried for its group is handed to the next row of the group.
 * The row comes back standing alone. Changes `items` in place.
 * @param {any[]} items @param {number} fi @returns {any | null}
 */
export function takeRow(items, fi) {
  const it = (items || [])[fi];
  if (!it) return null;
  const g = groupOf(items, fi),
    out = { ...it };
  if (g) {
    const prev = fi > g.from ? items[fi - 1] : null,
      next = fi < g.to ? items[fi + 1] : null;
    if (fi === g.to && prev) {
      items[fi - 1] = { ...prev };
      delete items[fi - 1].ss; // the last of its group went: the one before it is now the last
    }
    if (fi === g.from && next && isTimed(it)) {
      // the clock belongs to the group, so it stays with the group
      items[fi + 1] = {
        ...next,
        st: it.st,
        min: cleanMin(it.min),
        sets: it.st === 'fortime' ? cleanRounds(it.sets) : 1,
        rest: 0,
        ...(it.sp ? { sp: 1 } : {}),
      };
      delete out.st;
      delete out.min;
      delete out.sp;
    }
    if (isTimed(items[g.from]) && !isTimed(out)) {
      // out from under a clock it has sets and a rest of its own again
      out.sets = 3;
      out.rest = out.rest || 60;
    }
  }
  delete out.ss;
  items.splice(fi, 1);
  return out;
}
/**
 * Put a row into a day's rows at place `at`. Dropped between two rows done together it joins them; with `join`
 * it is added to the end of the group the row before it closes. Changes `items` in place.
 * @param {any[]} items @param {number} at @param {any} it @param {boolean} [join]
 */
export function placeRow(items, at, it, join) {
  const n = Math.max(0, Math.min(Number(at) || 0, items.length)),
    row = { ...it },
    prev = items[n - 1],
    inside = !!(prev && prev.ss && items[n]);
  delete row.ss;
  if (inside) row.ss = 1;
  else if (join && prev) items[n - 1] = { ...prev, ss: 1 };
  items.splice(n, 0, row);
  const g = groupOf(items, n);
  if (g && n !== g.from && isTimed(items[g.from])) {
    // against a group's clock a row has no type, minutes, sets or rest of its own
    delete row.st;
    delete row.min;
    delete row.sp;
    row.sets = 1;
    row.rest = 0;
  }
  return n;
}
/**
 * Move a row from day `fd` place `fi` to day `td`, before the row now at place `ti` (as the day stands before
 * the move). Returns a new list of days; groups on both sides stay sound.
 * @param {any[]} days @param {number} fd @param {number} fi @param {number} td @param {number} ti
 * @param {boolean} [join] add it to the group that ends just before `ti`
 */
export function moveRow(days, fd, fi, td, ti, join) {
  const out = days.map(d => ({ ...d, items: (d.items || []).slice() }));
  const from = out[fd],
    to = out[td];
  if (!from || !to || fi < 0 || fi >= from.items.length) return out;
  let at = Math.max(0, Math.min(Number(ti), to.items.length));
  if (fd === td && (at === fi || at === fi + 1) && !join) return out; // dropped where it was
  const it = takeRow(from.items, fi);
  if (fd === td && at > fi) at--;
  placeRow(to.items, at, it, join);
  return out;
}
/**
 * Set how a block of rows is done: '' for a superset or circuit (straight sets, for a row on its own), or
 * 'amrap' / 'emom' / 'fortime' with minutes on one clock; a For time block also has rounds. Works on a run of
 * rows and on one row standing alone. Changes `items` in place.
 * @param {any[]} items @param {number} from @param {string} kind @param {any} [min] @param {any} [rounds]
 */
export function groupSet(items, from, kind, min, rounds) {
  const g = groupOf(items, from) || (items[from] ? { from, to: from } : null);
  if (!g) return;
  const head = { ...items[g.from] },
    was = head.st;
  if (isClock(kind)) {
    head.st = kind;
    head.min = cleanMin(min || head.min);
    head.sets = kind === 'fortime' ? cleanRounds(rounds || (was === 'fortime' ? head.sets : 1)) : 1;
    head.rest = 0;
    if (kind !== 'fortime') delete head.sp; // a split at each station belongs to a piece done for time
  } else {
    delete head.sp;
    if (isTimed(head)) {
      delete head.st;
      if (was === 'fortime' || !(head.sets > 1)) head.sets = 3; // back to sets of its own
    }
    delete head.min;
  }
  items[g.from] = head;
  for (let k = g.from + 1; k <= g.to; k++)
    if (isTimed(items[k])) {
      items[k] = { ...items[k] };
      delete items[k].st;
      delete items[k].min;
      delete items[k].sp;
    }
}
/**
 * Put a day's rows in order after any change made by hand or by Ember AI: the last row runs into nothing, and a
 * block has one clock, carried by its first row (a clock found further down the block moves up to it).
 * Changes `items` in place.
 * @param {any[]} items
 */
export function tidyRows(items) {
  if (!Array.isArray(items) || !items.length) return items;
  const last = items[items.length - 1];
  if (last && last.ss) {
    items[items.length - 1] = { ...last };
    delete items[items.length - 1].ss;
  }
  for (const g of runs(items)) {
    let clock = null;
    for (let k = g.from; k <= g.to; k++)
      if (isTimed(items[k])) {
        if (!clock) clock = { st: items[k].st, min: cleanMin(items[k].min), sets: items[k].sets, sp: items[k].sp };
        if (k > g.from) {
          items[k] = { ...items[k] };
          delete items[k].st;
          delete items[k].min;
          delete items[k].sp;
        }
      }
    if (clock && !isTimed(items[g.from]))
      items[g.from] = {
        ...items[g.from],
        st: clock.st,
        min: clock.min,
        sets: clock.st === 'fortime' ? cleanRounds(clock.sets) : 1,
        rest: 0,
        ...(clock.sp && clock.st === 'fortime' ? { sp: 1 } : {}),
      };
  }
  return items;
}
/**
 * Join row j to the row after it (one Group control): two rows become a superset, a row beside a block joins the
 * block. Changes `items` in place; false when there is nothing after it.
 */
export function groupJoin(items, j) {
  if (!items[j] || !items[j + 1]) return false;
  items[j] = { ...items[j], ss: 1 };
  tidyRows(items);
  return true;
}
/**
 * Move a whole block (or a row standing alone) one place up or down, past the row or block beside it.
 * Changes `items` in place; false at the edge.
 * @param {any[]} items @param {number} from any row of the block @param {number} by -1 or 1
 */
export function groupShift(items, from, by) {
  tidyRows(items);
  const units = [];
  let a = -1;
  for (let j = 0; j < items.length; j++) {
    const g = groupOf(items, j),
      to = g ? g.to : j;
    units.push(items.slice(j, to + 1));
    if (from >= j && from <= to) a = units.length - 1;
    j = to;
  }
  const b = a + (by < 0 ? -1 : 1);
  if (a < 0 || b < 0 || b >= units.length) return false;
  [units[a], units[b]] = [units[b], units[a]];
  items.splice(0, items.length, ...units.flat());
  return true;
}
/** A copy of the block row `from` is in, placed straight after it. Changes `items` in place. */
export function groupCopy(items, from) {
  const g = groupOf(items, from) || { from, to: from };
  items.splice(g.to + 1, 0, ...items.slice(g.from, g.to + 1).map(it => JSON.parse(JSON.stringify(it))));
}
/** Take the whole block row `from` is in out of the day. Changes `items` in place and gives back what went. */
export function groupDrop(items, from) {
  const g = groupOf(items, from) || { from, to: from };
  return items.splice(g.from, g.to - g.from + 1);
}
/** Undo a group: every row stands alone again. A clock stays on the row that carried it. */
export function groupSplit(items, from) {
  const g = groupOf(items, from);
  if (!g) return;
  for (let k = g.from; k < g.to; k++) {
    items[k] = { ...items[k] };
    delete items[k].ss;
  }
}
/**
 * A finisher: exercises done together against one clock (or as a circuit), ready to add to the end of a day.
 * @param {{ kind: string, min?: number, rounds?: number, ex: { id: string, reps: string }[] }} f
 */
export function finisherRows(f) {
  const ex = (f.ex || []).filter(x => x && x.id).slice(0, 8),
    timed = isClock(f.kind),
    rounds = Math.max(1, Math.min(20, Math.round(Number(f.rounds) || 3)));
  return ex.map((x, k) => ({
    ex: x.id,
    sets: f.kind === 'fortime' ? (k === 0 ? rounds : 1) : timed ? 1 : Math.min(12, rounds),
    reps: String(x.reps || '10').slice(0, 16),
    rest: !timed && k === ex.length - 1 ? 60 : 0,
    ...(k < ex.length - 1 ? { ss: 1 } : {}),
    ...(timed && k === 0 ? { st: f.kind, min: cleanMin(f.min) } : {}),
  }));
}
/* Race-style stations a coach can tick into a finisher: every id is an exercise of Ember's library, and the
   reps are a starting point for the coach to change. */
export const FINISHER_PICKS = [
  { id: 'skierg', reps: '250 m', cal: '15 cal' },
  { id: 'rowerg', reps: '250 m', cal: '15 cal' },
  { id: 'run', reps: '200 m' },
  { id: 'assault', reps: '12 cal', m: '400 m' },
  { id: 'sledpush', reps: '20 m' },
  { id: 'sledpull', reps: '20 m' },
  { id: 'bbj', reps: '10 m' },
  { id: 'farmer', reps: '40 m' },
  { id: 'sandlunge', reps: '20 m' },
  { id: 'wallball', reps: '15' },
  { id: 'kbswing', reps: '15' },
  { id: 'burpee', reps: '10' },
];

/** Rest as a coach reads it: "90 s", "2 min". */
export const restWords = s => {
  const n = Math.round(Number(s) || 0);
  return n <= 0 ? '' : n >= 120 && n % 60 === 0 ? n / 60 + ' min' : n + ' s';
};
/** Rest as typed in the table: "90", "90 s", "2 min", "1:30". Seconds, 0 to 900. */
export function parseRest(v) {
  const s = String(v == null ? '' : v)
    .trim()
    .toLowerCase();
  if (!s || s === '-' || s === '—') return 0;
  const c = s.match(/^(\d{1,2}):(\d{2})$/);
  let n = c ? +c[1] * 60 + +c[2] : /^\d+(\.\d+)?\s*(m|min|mins|minutes?)$/.test(s) ? parseFloat(s) * 60 : parseFloat(s);
  if (!Number.isFinite(n)) n = 0;
  return Math.max(0, Math.min(900, Math.round(n)));
}

/* ---------- blocks ---------- */
const DAY = 86400000;
const toDate = k => new Date(k + 'T12:00:00Z');
const toKey = d => d.toISOString().slice(0, 10);
export const addDaysKey = (k, n) => toKey(new Date(toDate(k).getTime() + n * DAY));
const daysBetween = (a, b) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / DAY);

/** How many weeks a block runs: 1 to 26, or 0 for a block that goes on until the coach changes it. */
export const cleanWeeks = v => {
  const n = Math.round(Number(v) || 0);
  return n > 0 ? Math.min(26, n) : 0;
};
/**
 * A programme's blocks, always a list: one block made of its days when it has none.
 * @param {any} p @returns {{ n: string, weeks: number, days: any[] }[]}
 */
export function progBlocks(p) {
  if (!p) return [];
  const bs = Array.isArray(p.blocks) ? p.blocks.filter(b => b && Array.isArray(b.days)) : [];
  if (!bs.length) return [{ n: 'Block 1', weeks: cleanWeeks(p.weeks), days: p.days || [] }];
  return bs.slice(0, 12).map((b, i) => ({
    n: String(b.n || 'Block ' + (i + 1)).slice(0, 40),
    weeks: cleanWeeks(b.weeks),
    days: b.days,
  }));
}
export const hasBlocks = p => !!(p && Array.isArray(p.blocks) && p.blocks.length > 1);
/** All the weeks of a programme, or 0 when any block is open-ended. */
export function progWeeks(p) {
  const bs = progBlocks(p);
  return bs.every(b => b.weeks > 0) ? bs.reduce((s, b) => s + b.weeks, 0) : 0;
}
/**
 * Where someone is in a programme's blocks on a date, counted from the day they started it. A block of no set
 * length never ends, so nothing follows it. After the last block's last week the programme is done and the last
 * block stays in front of them.
 * @param {any} p the programme @param {string} started the day it was started, yyyy-mm-dd @param {string} today
 * @returns {{ i: number, count: number, n: string, wk: number, weeks: number, from: string,
 *   next: { on: string, n: string } | null, done: boolean }}
 */
export function blockAt(p, started, today) {
  const bs = progBlocks(p),
    since = Math.max(0, started && today ? daysBetween(started, today) : 0);
  let from = 0;
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i],
      len = b.weeks * 7,
      last = i === bs.length - 1;
    if (!len || since < from + len || last) {
      const wk = Math.floor((since - from) / 7) + 1,
        done = !!len && since >= from + len;
      return {
        i,
        count: bs.length,
        n: b.n,
        wk: len ? Math.min(wk, b.weeks) : wk,
        weeks: b.weeks,
        from: started ? addDaysKey(started, from) : '',
        next: len && !last && started ? { on: addDaysKey(started, from + len), n: bs[i + 1].n } : null,
        done,
      };
    }
    from += len;
  }
  return { i: 0, count: bs.length, n: '', wk: 1, weeks: 0, from: started || '', next: null, done: false };
}
/** "Block 2, week 3 of 6", or "Week 3 of 6" when there is one block, or "Week 3". */
export function blockWords(at) {
  const wk = at.done ? 'complete' : 'week ' + at.wk + (at.weeks ? ' of ' + at.weeks : '');
  return at.count > 1 ? at.n + ', ' + wk : wk.charAt(0).toUpperCase() + wk.slice(1);
}

/* ---------- folders ---------- */
export const cleanFolder = s =>
  String(s == null ? '' : s)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
/**
 * A coach's folders with how many programmes each holds: the ones they made (kept even when empty) and any a
 * programme names, in the order made, then by name.
 * @param {any[]} progs @param {string[]} [made] @returns {{ n: string, count: number }[]}
 */
export function folderList(progs, made = []) {
  const names = [];
  const add = n => {
    const f = cleanFolder(n);
    if (f && !names.some(x => x.toLowerCase() === f.toLowerCase())) names.push(f);
  };
  (made || []).forEach(add);
  [...new Set((progs || []).map(p => cleanFolder(p && p.folder)).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b))
    .forEach(add);
  return names.slice(0, 40).map(n => ({
    n,
    count: (progs || []).filter(p => cleanFolder(p && p.folder).toLowerCase() === n.toLowerCase()).length,
  }));
}

/* ---------- a video on an exercise ---------- */
/**
 * A link to a video that can play in place: YouTube and Vimeo. Anything else stays a link to open.
 * The player is only ever asked for after a tap, and YouTube's is its no-cookie one.
 * @param {string} url @returns {{ kind: 'yt' | 'vimeo', id: string, src: string } | null}
 */
export function videoEmbed(url) {
  let u;
  try {
    u = new URL(String(url || ''));
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^(www|m)\./, '');
  let id = '';
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([^/?]+)/);
    id = m ? m[1] : u.pathname === '/watch' ? u.searchParams.get('v') || '' : '';
  }
  if (id && /^[\w-]{6,20}$/.test(id))
    return {
      kind: 'yt',
      id,
      src: 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&playsinline=1&rel=0',
    };
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = u.pathname.match(/(?:^|\/)(\d{6,12})(?:$|\/)/);
    if (m) return { kind: 'vimeo', id: m[1], src: 'https://player.vimeo.com/video/' + m[1] + '?autoplay=1&dnt=1' };
  }
  return null;
}

/* ---------- tempo and reps in reserve, switched on for a programme and for a client ---------- */
const everyDay = p =>
  p && Array.isArray(p.blocks) && p.blocks.length ? p.blocks.flatMap(b => (b && b.days) || []) : (p && p.days) || [];
/** Whether any row of a programme carries a field (tempo, rir). */
export const anyRow = (p, f) => everyDay(p).some(d => ((d && d.items) || []).some(it => it && it[f]));
/**
 * Whether a programme uses tempo and reps in reserve: its own switches, or, where it was never said (a programme
 * from before the switches), on for whichever a row already carries. `over` is a coach's choice for one client,
 * laid over it: only the keys it holds as true or false count.
 * @param {any} p @param {any} [over] @returns {{ tempo: boolean, rir: boolean }}
 */
export function showOf(p, over) {
  const s = (p && p.show) || {},
    o = over || {},
    one = f => (typeof o[f] === 'boolean' ? o[f] : typeof s[f] === 'boolean' ? s[f] : anyRow(p, f));
  return { tempo: one('tempo'), rir: one('rir') };
}
/** A client's own switches as a coach keeps them: only what differs from saying nothing. */
export function cleanShowOver(o) {
  const out = {};
  for (const f of ['tempo', 'rir']) if (o && typeof o[f] === 'boolean') out[f] = o[f];
  return Object.keys(out).length ? out : null;
}
/**
 * Days as they go to a client under those switches: with one off, no row carries that field.
 * Changes the rows in place (give it a copy).
 * @param {any[]} days @param {{ tempo: boolean, rir: boolean }} show
 */
export function showApply(days, show) {
  for (const d of days || [])
    for (const it of (d && d.items) || []) {
      if (!show.tempo) delete it.tempo;
      if (!show.rir) delete it.rir;
    }
  return days;
}

/* ---------- what travels ---------- */
/**
 * The fields of an exercise row that this work added, made safe: used when a programme is saved, sent to a
 * client, and read on the client's side.
 * @param {any} it @returns {{ st?: string, min?: number, rir?: string }}
 */
export function rowExtras(it) {
  const st = cleanSt(it && it.st),
    rir = cleanRir(it && it.rir);
  return {
    ...(st ? { st } : {}),
    ...(isClock(st) ? { min: cleanMin(it.min) } : {}),
    ...(st === 'fortime' && it.sp ? { sp: 1 } : {}),
    ...(it && it.rw ? { rw: 1 } : {}),
    ...(rir ? { rir } : {}),
  };
}
/**
 * A programme's blocks as they are kept and sent: names, weeks and days, at most twelve. Nothing when the
 * programme is a single block, so an older app sees the programme it always did.
 * @param {any} p @returns {{ n: string, weeks: number, days: any[] }[] | null}
 */
export function blocksOut(p) {
  return hasBlocks(p) ? progBlocks(p) : null;
}
/**
 * A set as it is kept in a session: [kg, reps], with reps in reserve third when the person gave it.
 * @param {{ w: any, r: any, rir?: any }} s @returns {number[]}
 */
export function setOut(s) {
  const w = Number(s.w) || 0,
    r = Number(s.r) || 0,
    rir = cleanRirSet(s.rir);
  return rir === '' ? [w, r] : [w, r, rir];
}

/* ---------- how a programme moves on from week to week ---------- */
const nth = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
/**
 * A programme's progression in words, or '' where it has none.
 * @param {{ up?: string, kg?: number, every?: number, deload?: number } | null | undefined} r
 */
export const ruleWords = r =>
  !r
    ? ''
    : [
        r.up === 'load'
          ? `add ${r.kg || 2.5} kg ${(r.every || 1) > 1 ? 'every ' + r.every + ' weeks' : 'each week'} once every set was done`
          : r.up === 'none'
            ? 'the weight stays where they left it'
            : 'go up in weight once every set reaches the top of its reps',
        r.deload ? `every ${nth(r.deload)} week is a lighter one, at about 60%` : '',
      ]
        .filter(Boolean)
        .join('; ');
