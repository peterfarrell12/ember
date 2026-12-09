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
     it.min            the minutes on the clock for an AMRAP or an EMOM
     it.rir            reps in reserve, "2" or "1-2"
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
export const isTimed = it => !!(it && (it.st === 'amrap' || it.st === 'emom'));
/** Minutes on the clock for an AMRAP or an EMOM: 1 to 90, and 10 when nothing was said. */
export const cleanMin = v => {
  const n = Math.round(Number(v));
  return n >= 1 && n <= 90 ? n : 10;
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
  return t.timed ? t.n + ' ' + minOf(items, j) + ' min' : t.short || t.n;
}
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
    ...(st === 'amrap' || st === 'emom' ? { min: cleanMin(it.min) } : {}),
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
