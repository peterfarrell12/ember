// @ts-check
/* The rules of training for a hybrid race: eight runs, each followed by a station. Three things a race needs that
   an ordinary programme does not: weights set by the race and the division, a time for every run and station, and
   the days left to race day. Nothing here draws or stores anything, so it can be tested in Node.

   The formats are named by what they are, never by an organiser. Every distance and weight below was read from the
   organiser's own rulebook on 21 December 2026 and is copied, never worked out; RACE_SOURCES names each one and is
   shown wherever the weights are. Do not add or change a weight from memory: read the rulebook of the season first.
   Ember has no agreement with any race and nothing here may suggest one.

   A person's race (P.race, or P.co.race when their coach set it):
     { f: format, div: division, d: 'yyyy-mm-dd', n: name, goal: seconds or 0, at: when it was saved,
       res: the finish time they typed in afterwards, in seconds }
   What a block done for time with splits came to, on the session's summary (`spl`, one for each such block):
     { ex: [exercise ids], q: [what was asked], w: [kg or 0], s: [seconds of each leg, in order], of: legs asked,
       ft: total seconds, only when every leg was done }
   Legs go round the stations in order, so leg k is station k % ex.length of round floor(k / ex.length) + 1. */

/** @typedef {{ ex: string, q: string, kg?: [number, number, number, number], two?: boolean, how?: string }} Station */
/** @typedef {{ f: string, div: string, d: string, n: string, goal: number, at: number, res?: number }} Race */
/** @typedef {{ ex: string[], q: string[], w: number[], s: number[], of: number, ft?: number }} Splits */

/* the four columns of weights: women, men, women pro, men pro */
const TUBE = 'A weighted tube on race day. A barbell of the same weight is close.';
/** @type {Station[]} */
const THRUSTER_RACE = [
  { ex: 'skierg', q: '1000 m' },
  { ex: 'farmer', q: '200 m', kg: [16, 24, 24, 32], two: true },
  { ex: 'thruster', q: '60', kg: [8.5, 15, 15, 20], how: TUBE },
  { ex: 'sledpush', q: '50 m', kg: [100, 150, 150, 200] },
  { ex: 'sledpull', q: '50 m', kg: [75, 100, 100, 150] },
  { ex: 'rowerg', q: '1000 m' },
  { ex: 'sandlunge', q: '100 m', kg: [10, 20, 20, 30], how: 'A weighted tube across your shoulders on race day.' },
  { ex: 'bbj', q: '80 m' },
];
/** @type {Station[]} */
const WALLBALL_RACE = [
  { ex: 'skierg', q: '1000 m' },
  { ex: 'sledpush', q: '50 m', kg: [102, 152, 152, 202], how: 'The weight includes the sled.' },
  { ex: 'sledpull', q: '50 m', kg: [78, 103, 103, 153], how: 'The weight includes the sled.' },
  { ex: 'bbj', q: '80 m' },
  { ex: 'rowerg', q: '1000 m' },
  { ex: 'farmer', q: '200 m', kg: [16, 24, 24, 32], two: true },
  { ex: 'sandlunge', q: '100 m', kg: [10, 20, 20, 30] },
  { ex: 'wallball', q: '100', kg: [4, 6, 6, 9] },
];
/**
 * The race formats, by what they are. `pro` is whether the organiser has Pro divisions for it; `end` is what
 * follows the last station.
 * @type {{ k: string, n: string, short: string, run: number, pro: boolean, st: Station[], end?: Station, src: string }[]}
 */
export const RACE_FORMATS = [
  {
    k: 't800',
    n: '8 × 800 m runs, with thrusters',
    short: '800 m runs',
    run: 800,
    pro: true,
    st: THRUSTER_RACE,
    end: { ex: 'sprint', q: '40 m' },
    src: 'tryka',
  },
  {
    k: 't500',
    n: '8 × 500 m runs, with thrusters',
    short: '500 m runs',
    run: 500,
    pro: false,
    st: THRUSTER_RACE,
    end: { ex: 'sprint', q: '40 m' },
    src: 'tryka',
  },
  {
    k: 'w1000',
    n: '8 × 1 km runs, with wall balls',
    short: '1 km runs',
    run: 1000,
    pro: true,
    st: WALLBALL_RACE,
    src: 'hyrox',
  },
];
/* where each format's figures were read, for the small print beside the weights */
export const RACE_SOURCES = {
  tryka: 'TRYKA rulebook, Series 2.2',
  hyrox: 'HYROX rulebook, season 26/27',
};
export const RACE_READ = '21 December 2026';
/** The small print under any table of race weights. */
export const raceSource = f => {
  const r = raceFormat(f);
  return r
    ? `From the ${RACE_SOURCES[r.src]}, read ${RACE_READ}. Check your own race's rules before the day. Ember is independent and not connected with any race.`
    : '';
};
export const raceFormat = k => RACE_FORMATS.find(f => f.k === k) || null;

/* a division and the column of weights it uses. Doubles carry the singles weights; a mixed pair carries the men's */
export const RACE_DIVS = [
  { k: 'w', n: 'Women', col: 0 },
  { k: 'm', n: 'Men', col: 1 },
  { k: 'wp', n: 'Women Pro', col: 2, pro: true },
  { k: 'mp', n: 'Men Pro', col: 3, pro: true },
  { k: 'x', n: 'Mixed doubles', col: 1 },
];
/** The divisions a format has. */
export const raceDivs = f => {
  const r = raceFormat(f);
  return RACE_DIVS.filter(d => !d.pro || (r && r.pro));
};
export const raceDiv = k => RACE_DIVS.find(d => d.k === k) || null;

const DATE = /^\d{4}-\d\d-\d\d$/;
const realDate = d => {
  if (!DATE.test(String(d || ''))) return false;
  const t = new Date(d + 'T12:00:00Z');
  return !isNaN(+t) && t.toISOString().slice(0, 10) === d;
};
/**
 * A race as it is kept and sent, or null when there is no format, division or real date in it.
 * @param {any} r @returns {Race | null}
 */
export function cleanRace(r) {
  if (!r || typeof r !== 'object' || !raceFormat(r.f) || !realDate(r.d)) return null;
  const div = raceDivs(r.f).find(d => d.k === r.div);
  if (!div) return null;
  const secs = v => {
      const n = Math.round(Number(v) || 0);
      return n >= 1200 && n <= 18000 ? n : 0;
    },
    res = secs(r.res),
    pc = cleanPace(r.pc);
  return {
    f: r.f,
    div: div.k,
    d: r.d,
    n: String(r.n || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60),
    goal: secs(r.goal),
    at: Math.max(0, Math.round(Number(r.at) || 0)),
    ...(res ? { res } : {}),
    ...(pc ? { pc } : {}),
  };
}

/* ---------- a run pace for the goal ---------- */
/** A run pace in seconds a kilometre, 2:30 to 15:00, or 0. */
export const cleanPace = v => {
  const n = Math.round(Number(v) || 0);
  return n >= 150 && n <= 900 ? n : 0;
};
/** The goal shared out at one run pace: sums only, nothing estimated. Null without a goal or a pace. */
export function pacePlan(race, pace) {
  const f = race && raceFormat(race.f),
    pc = cleanPace(pace);
  if (!f || !race.goal || !pc) return null;
  const n = f.st.length,
    run = (f.run * pc) / 1000,
    left = Math.round(race.goal - run * n);
  return { run: Math.round(run), runs: Math.round(run * n), left, each: Math.round(left / n), ok: left > 0 };
}
/** What a run of so many metres takes at a pace, or 0 for anything not in metres. */
export function aimFor(q, pace) {
  const m = /^(\d+)\s*m$/.exec(String(q || '').trim()),
    pc = cleanPace(pace);
  return m && pc ? Math.round((Number(m[1]) * pc) / 1000) : 0;
}
/** The average run pace of a simulation, from its running time and the metres run, or 0. */
export const simPace = (race, sim) => {
  const f = race && raceFormat(race.f);
  return f && sim ? cleanPace(sim.runs / ((f.run * f.st.length) / 1000)) : 0;
};

const kgWords = n => String(Math.round(n * 10) / 10);
/**
 * What a race asks for at a station, for one division. Null when the exercise is not a weighted station of it.
 * @param {any} race @param {string} ex an exercise id
 * @returns {{ kg: number, words: string, how: string } | null} kg is what one hand holds for a carry
 */
export function raceKg(race, ex) {
  const f = race && raceFormat(race.f),
    div = race && raceDiv(race.div),
    s = f && f.st.find(x => x.ex === ex);
  if (!f || !div || !s || !s.kg) return null;
  const kg = s.kg[div.col];
  return { kg, words: (s.two ? '2 × ' : '') + kgWords(kg) + ' kg', how: s.how || '' };
}
/** Whether any race sets a weight for this exercise: the rows a coach can mark "race weight". */
export const raceStation = ex => RACE_FORMATS.some(f => f.st.some(s => s.ex === ex && !!s.kg));
/** Every station of a race with its distance and weight, for the table. */
export function raceTable(race) {
  const f = race && raceFormat(race.f);
  if (!f) return [];
  return f.st.concat(f.end ? [f.end] : []).map(s => {
    const w = raceKg(race, s.ex);
    return { ex: s.ex, q: s.q, kg: w ? w.words : '', how: s.how || '' };
  });
}

/* ---------- race day ---------- */
const utc = k => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
const between = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
const many = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
/**
 * How far off race day is.
 * @param {string} d the race's date @param {string} today
 * @returns {{ days: number, state: 'ahead' | 'week' | 'today' | 'past', n: string, unit: string, words: string }}
 *   n and unit are the large figure ("11", "weeks to go"); words is the whole of it in a sentence
 */
export function raceIn(d, today) {
  const days = between(today, d);
  if (days < 0) return { days, state: 'past', n: '', unit: '', words: 'Race day was ' + many(-days, 'day') + ' ago' };
  if (days === 0) return { days, state: 'today', n: '', unit: '', words: 'Race day is today' };
  if (days <= 14) {
    const word = days === 1 ? 'day' : 'days';
    return {
      days,
      state: days <= 7 ? 'week' : 'ahead',
      n: String(days),
      unit: word + ' to go',
      words: many(days, 'day') + ' to go',
    };
  }
  const w = Math.floor(days / 7),
    over = days % 7;
  return {
    days,
    state: 'ahead',
    n: String(w),
    unit: 'weeks to go',
    words: many(w, 'week') + (over ? ' and ' + many(over, 'day') : '') + ' to go',
  };
}
/**
 * Where a programme stands against race day, said plainly: it ends before it, runs over it or lands on it.
 * @param {string} end the last day of the programme, or '' when it has no end @param {string} race the race's date
 */
export function progToRace(end, race) {
  if (!DATE.test(end || '') || !DATE.test(race || '')) return '';
  const gap = between(end, race);
  if (gap < 0) return 'Race day comes ' + (gap > -7 ? 'in the last week' : 'before the end') + ' of your programme.';
  if (gap <= 7) return 'Your programme ends in the week of the race.';
  return 'Your programme ends ' + many(Math.floor(gap / 7), 'week') + ' before race day.';
}

/* ---------- times ---------- */
/** Seconds as a race clock shows them: "4:32", "1:21:05". */
export function raceTime(s) {
  const n = Math.max(0, Math.round(Number(s) || 0)),
    h = Math.floor(n / 3600),
    m = Math.floor((n % 3600) / 60),
    p = x => String(x).padStart(2, '0');
  return h ? h + ':' + p(m) + ':' + p(n % 60) : m + ':' + p(n % 60);
}
/**
 * A finish time as someone types it: "1:20:00", "1:20" (hours and minutes), "85:30" (minutes and seconds) or
 * "80" (minutes). Seconds, or 0 when it is not a race time from 20 minutes to 5 hours.
 */
export function parseRaceTime(v) {
  const p = String(v == null ? '' : v)
    .trim()
    .replace(/\./g, ':')
    .split(':');
  if (!p.every(x => /^\d{1,3}$/.test(x)) || p.length > 3) return 0;
  const n = p.map(Number);
  if (n.slice(1).some(x => x > 59)) return 0;
  const s =
    n.length === 3
      ? n[0] * 3600 + n[1] * 60 + n[2]
      : n.length === 2
        ? n[0] <= 5
          ? n[0] * 3600 + n[1] * 60
          : n[0] * 60 + n[1]
        : n[0] * 60;
  return s >= 1200 && s <= 18000 ? s : 0;
}

/* ---------- a simulation: the race as a block done for time ---------- */
export const SIM_KINDS = [
  { k: 'full', n: 'Full race', about: 'Every run and every station, start to finish.' },
  { k: 'half', n: 'Half distances', about: 'Every run and station, each cut in half.' },
  { k: 'first', n: 'First half', about: 'The first four runs and stations at full distance.' },
  { k: 'last', n: 'Second half', about: 'The last four runs and stations at full distance.' },
];
const halve = q => String(q).replace(/\d+/, n => String(Math.round(+n / 2)));
/**
 * A race simulation as the rows of a day: one block for time, each run and station a row, a split at each, and
 * race weight on every station that has one. The weight itself is not written in, because it depends on who does it.
 * @param {string} format @param {string} [kind] one of SIM_KINDS @returns {any[]}
 */
export function simRows(format, kind = 'full') {
  const f = raceFormat(format);
  if (!f) return [];
  const st = kind === 'first' ? f.st.slice(0, 4) : kind === 'last' ? f.st.slice(4) : f.st,
    cut = q => (kind === 'half' ? halve(q) : q),
    legs = st.flatMap(s => [{ ex: 'run', q: f.run + ' m' }, s]).concat(f.end && kind !== 'first' ? [f.end] : []);
  return legs.map((s, i) => ({
    ex: s.ex,
    sets: 1,
    reps: cut(s.q),
    rest: 0,
    ...('kg' in s && s.kg ? { rw: 1 } : {}),
    ...(i < legs.length - 1 ? { ss: 1 } : {}),
    ...(i === 0 ? { st: 'fortime', min: kind === 'full' ? 150 : 90, sp: 1 } : {}),
  }));
}
/** What a simulation is called as a session. */
export const simName = kind =>
  ({
    half: 'Race simulation, half distances',
    first: 'Race simulation, first half',
    last: 'Race simulation, second half',
  })[kind] || 'Race simulation';

/* ---------- splits ---------- */
/** Seconds of each leg, from the clock as it stood at the end of each. */
export const legTimes = marks => (marks || []).map((m, i) => Math.max(0, Math.round(m - (i ? marks[i - 1] : 0))));
/**
 * Splits as they are kept, or null when there is nothing in them.
 * @param {any} x @returns {Splits | null}
 */
export function cleanSpl(x) {
  if (!x || !Array.isArray(x.ex) || !Array.isArray(x.s)) return null;
  const ex = x.ex.slice(0, 20).map(e => String(e || '').slice(0, 60)),
    of = Math.max(1, Math.min(60, Math.round(Number(x.of) || ex.length))),
    s = x.s.slice(0, of).map(n => Math.max(0, Math.min(10800, Math.round(Number(n) || 0)))),
    ft = Math.round(Number(x.ft) || 0);
  if (!ex.length || !s.length) return null;
  return {
    ex,
    q: ex.map((_, i) => String((x.q && x.q[i]) || '').slice(0, 16)),
    w: ex.map((_, i) => Math.max(0, Math.min(500, Number(x.w && x.w[i]) || 0))),
    s,
    of,
    ...(ft > 0 && ft <= 10800 && s.length === of ? { ft } : {}),
  };
}
const RUNS = ['run', 'sprint', 'hillsprint'];
/** Metres in what was asked ("800 m", "1 km"), or 0. */
const metres = q => {
  const m = String(q || '').match(/^\s*(\d+(?:\.\d+)?)\s*(km|m)\s*$/i);
  return m ? +m[1] * (m[2].toLowerCase() === 'km' ? 1000 : 1) : 0;
};
/**
 * Splits laid out: every leg with its time, a run's pace, and what the runs and the stations each came to.
 * @param {any} spl
 * @returns {{ rows: { ex: string, q: string, w: number, s: number, run: boolean, round: number, pace: number }[],
 *   runs: number, stations: number, total: number, of: number, rounds: number, whole: boolean } | null}
 *   pace is seconds a kilometre for a run of 200 m or more, else 0; whole is whether every leg was done
 */
export function splitTable(spl) {
  const x = cleanSpl(spl);
  if (!x) return null;
  const n = x.ex.length,
    rows = x.s.map((s, k) => {
      const i = k % n,
        run = RUNS.includes(x.ex[i]),
        m = metres(x.q[i]);
      return {
        ex: x.ex[i],
        q: x.q[i],
        w: x.w[i],
        s,
        run,
        round: Math.floor(k / n) + 1,
        pace: run && m >= 200 ? Math.round((s / m) * 1000) : 0,
      };
    }),
    sum = list => list.reduce((a, r) => a + r.s, 0);
  return {
    rows,
    runs: sum(rows.filter(r => r.run)),
    stations: sum(rows.filter(r => !r.run)),
    total: x.ft || sum(rows),
    of: x.of,
    rounds: Math.max(1, Math.round(x.of / n)),
    whole: x.s.length === x.of,
  };
}
/** Two blocks are the same piece of work when they ask for the same things, in the same order and as many times. */
export const splitKey = spl => {
  const x = cleanSpl(spl);
  return x ? x.of + '|' + x.ex.map((e, i) => e + ' ' + x.q[i].replace(/\s+/g, '')).join('|') : '';
};
/**
 * Every time this piece was finished in a list of sessions, newest first, leaving out one session.
 * @param {any[]} sess summaries, each with id, d and perhaps spl @param {any} spl @param {string} [not] a session's id
 * @returns {{ id: string, d: string, spl: Splits }[]}
 */
export function splitHistory(sess, spl, not = '') {
  const key = splitKey(spl);
  if (!key) return [];
  return (Array.isArray(sess) ? sess : [])
    .filter(s => s && Array.isArray(s.spl) && s.id !== not)
    .flatMap(s => {
      const hit = s.spl.find(x => x && x.ft > 0 && splitKey(x) === key);
      return hit ? [{ id: String(s.id), d: String(s.d), spl: /** @type {Splits} */ (cleanSpl(hit)) }] : [];
    })
    .sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
}
/** "0:12 faster", "0:05 slower", "the same". */
export const fasterBy = (now, was) =>
  now === was ? 'the same' : raceTime(Math.abs(now - was)) + (now < was ? ' faster' : ' slower');
/**
 * What stands out in a set of splits, by counting only: against the time before, how the runs held up, and the
 * station that took longest. At most three lines.
 * @param {any} spl @param {any} [prev] the same piece done before @param {(ex: string) => string} [name]
 * @returns {string[]}
 */
export function splitSays(spl, prev, name = x => x) {
  const t = splitTable(spl),
    was = prev && splitTable(prev);
  if (!t) return [];
  const out = [];
  if (was && t.whole && was.whole) {
    out.push(
      t.total === was.total
        ? 'The same time as last time.'
        : raceTime(Math.abs(t.total - was.total)) + (t.total < was.total ? ' faster' : ' slower') + ' than last time.',
    );
    // the leg that moved most, when it moved by enough to be worth saying
    const by = t.rows
      .map((r, i) => ({ r, i, d: was.rows[i] ? r.s - was.rows[i].s : 0 }))
      .sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
    if (by && Math.abs(by.d) >= 10)
      out.push(`Biggest change: ${legName(t, by.i, name)}, ${fasterBy(by.r.s, by.r.s - by.d)}.`);
  }
  // only runs of the same length say anything about each other
  const runs = t.rows.filter(r => r.pace && r.q === t.rows.find(x => x.pace)?.q);
  if (runs.length >= 3) {
    const a = runs[0],
      z = runs[runs.length - 1],
      d = z.s - a.s;
    out.push(
      Math.abs(d) < 5
        ? 'Your last run was as quick as your first.'
        : `Your last run was ${raceTime(Math.abs(d))} ${d > 0 ? 'slower' : 'faster'} than your first.`,
    );
  }
  const st = t.rows.map((r, i) => ({ r, i })).filter(x => !x.r.run);
  if (st.length >= 3 && out.length < 3) {
    const top = st.reduce((m, x) => (x.r.s > m.r.s ? x : m));
    out.push(`Longest station: ${legName(t, top.i, name)}, ${raceTime(top.r.s)}.`);
  }
  return out.slice(0, 3);
}
/** A leg's name: "Sled push", or "Run 3" where a run comes round more than once. */
export function legName(t, i, name = x => x) {
  const r = t.rows[i];
  if (!r) return '';
  const same = t.rows.filter(x => x.ex === r.ex).length;
  return name(r.ex) + (same > 1 ? ' ' + t.rows.slice(0, i + 1).filter(x => x.ex === r.ex).length : '');
}
/**
 * Whether a set of splits is a whole race of this format, so it can stand beside a goal time.
 * @param {any} spl @param {any} race
 */
export function isFullSim(spl, race) {
  const x = cleanSpl(spl),
    f = race && raceFormat(race.f);
  if (!x || !f || !x.ft) return false;
  const rows = simRows(f.k, 'full');
  return (
    x.of === rows.length &&
    rows.every((r, i) => x.ex[i] === r.ex && x.q[i].replace(/\s+/g, '') === r.reps.replace(/\s+/g, ''))
  );
}
/** Whether two races are the same one: the day, the format and the division. */
export const sameRace = (a, b) => !!a && !!b && a.d === b.d && a.f === b.f && a.div === b.div;
/** Whether a carry is asked for in each hand, which is how its weight is written: "2 × 24 kg". */
export const kgOf = (ex, w) =>
  w > 0 ? (RACE_FORMATS.some(f => f.st.some(s => s.ex === ex && s.two)) ? '2 × ' : '') + kgWords(w) + ' kg' : '';
/**
 * Every whole race simulated in a list of sessions, oldest first, at most the newest eight.
 * @param {any[]} sess @param {any} race @returns {{ id: string, d: string, ft: number, runs: number, stations: number }[]}
 */
export function simTrend(sess, race) {
  return (Array.isArray(sess) ? sess : [])
    .flatMap(s => {
      const hit = s && Array.isArray(s.spl) && s.spl.find(x => isFullSim(x, race)),
        t = hit && splitTable(hit);
      return t ? [{ id: String(s.id), d: String(s.d), ft: t.total, runs: t.runs, stations: t.stations }] : [];
    })
    .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0))
    .slice(-8);
}
/** A time beside a goal: "2:10 inside the goal", "0:45 over the goal". */
export const toGoal = (t, goal) =>
  !t || !goal
    ? ''
    : t === goal
      ? 'on the goal'
      : raceTime(Math.abs(t - goal)) + (t < goal ? ' inside the goal' : ' over the goal');
