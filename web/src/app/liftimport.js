// @ts-check
// Lifting history from another training app, set by set, so a person's bests, their charts and the weight Ember
// suggests carry on from where they were.
//
// Hevy, Strong, Fitbod and FitNotes each export a spreadsheet with a row for every set. The reader goes by the
// column headings, so it copes with their older layouts and with most other files that have a date, an exercise
// and reps. The rules:
//  - sets come in as the other app recorded them; a pound figure is turned into kilograms and nothing else is
//    worked out. A file that does not say kilograms or pounds is asked about, never guessed;
//  - warm-up sets and rest timers are left out, and counted;
//  - an exercise is one of Ember's only where the name says so (its own name, another name for it, or the name that
//    app uses for it, below). Anything else keeps the person's own name for it, as an exercise of their own;
//  - a day that already has a session trained in Ember is left alone;
//  - imported sessions earn no XP and are no records, but the best of them is what the next record has to beat.

import { cellNum, dateReader } from './importer.js';
import { exNamed } from './exercises.js';
import { EXS, LIFT_GROUPS } from './traindata.js';

/** The app's own limits (07-train.js): the sessions Ember lists, and the points it keeps on a lift's chart. */
export const SESS_MAX = 80;
const HIST_MAX = 24;

/**
 * @typedef {{ w: number, r: number, s: number, m: number, lb?: boolean | null }} RawSet weight, reps, seconds, metres
 * @typedef {{ key: string, d: string, n: string, min: number, items: { n: string, cat: string, sets: RawSet[] }[] }} RawSession
 * @typedef {{ kind: 'lifts', app: string, ask: boolean, sessions: RawSession[], sets: number, warm: number, skipped: number, unsure: boolean }} LiftReading
 */

const sq = (/** @type {string} */ t) =>
  String(t || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/** What a cell says a length of time is, in minutes: "1h 5m", "45m", "1:05:00", or a number of seconds. */
export function minutesOf(/** @type {string} */ v) {
  const s = String(v || '')
    .trim()
    .toLowerCase();
  if (!s) return 0;
  const clock = /^(\d+):(\d\d)(?::(\d\d))?$/.exec(s);
  if (clock) return clock[3] ? +clock[1] * 60 + +clock[2] + +clock[3] / 60 : +clock[1] + +clock[2] / 60;
  const h = /([\d.]+) ?h/.exec(s),
    m = /([\d.]+) ?m(?!s)/.exec(s),
    sec = /([\d.]+) ?s/.exec(s);
  if (h || m || sec) return (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0) + (sec ? +sec[1] / 60 : 0);
  return cellNum(s) / 60;
}
/* a time of day in a cell, as minutes past midnight */
const clockOf = (/** @type {string} */ v) => {
  const m = /(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]m)?/i.exec(String(v || ''));
  if (!m) return null;
  const h = +m[1] % (m[3] ? 12 : 24);
  return (h + (/p/i.test(m[3] || '') ? 12 : 0)) * 60 + +m[2];
};

/** Is this a file of sets? @param {string[][]} rows */
export function isLifts(rows) {
  const hd = (rows[0] || []).map(h => h.trim().toLowerCase());
  return (
    hd.some(h => /^(exercise|exercise[ _](name|title))$/.test(h)) &&
    hd.some(h => /^reps$/.test(h)) &&
    hd.some(h => /^(date|start_time|workout date)$/.test(h))
  );
}

/**
 * Read a file of sets into sessions, oldest first.
 * @param {string[][]} rows
 * @returns {LiftReading | null}
 */
export function readLifts(rows) {
  if (rows.length < 2 || !isLifts(rows)) return null;
  const hd = rows[0].map(h => h.trim().toLowerCase()),
    col = (/** @type {RegExp[]} */ ...res) => {
      for (const re of res) {
        const i = hd.findIndex(h => re.test(h));
        if (i >= 0) return i;
      }
      return -1;
    };
  const iD = col(/^(date|start_time|workout date)$/),
    iEnd = col(/^end_time$/),
    iName = col(/^(title|workout name)$/),
    iEx = col(/^(exercise|exercise[ _](name|title))$/),
    iCat = col(/^category$/),
    iReps = col(/^reps$/),
    iType = col(/^(set_type|set order)$/),
    iWarm = col(/^iswarmup$/),
    iUnit = col(/^weight unit$/),
    iKg = col(/^weight ?[_(]?kgs?\)?$/),
    iLb = col(/^weight ?[_(]?lbs?\)?$/),
    iW = col(/^weight$/),
    iSec = col(/^duration_seconds$/, /^seconds$/, /^duration\(s\)$/, /^time$/),
    iDist = col(/^distance/),
    iDistU = col(/^distance unit$/),
    iDur = col(/^duration( \(sec\))?$/, /^workout duration$/);
  const app = hd.includes('exercise_title')
    ? 'Hevy'
    : hd.includes('set order')
      ? 'Strong'
      : iWarm >= 0 || hd.includes('multiplier')
        ? 'Fitbod'
        : iCat >= 0 && (iKg >= 0 || iLb >= 0 || hd.includes('distance unit'))
          ? 'FitNotes'
          : 'another app';
  const body = rows.slice(1),
    dates = dateReader(body.map(r => r[iD])),
    /** @type {Map<string, RawSession>} */ by = new Map(),
    distHead = iDist >= 0 ? hd[iDist] : '';
  let sets = 0,
    warm = 0,
    skipped = 0,
    ask = false;
  const cell = (/** @type {string[]} */ r, /** @type {number} */ i) => (i >= 0 ? String(r[i] || '').trim() : '');
  for (const r of body) {
    const d = dates.read(cell(r, iD)),
      ex = cell(r, iEx).replace(/\s+/g, ' ').slice(0, 60),
      type = cell(r, iType).toLowerCase();
    if (/^(rest timer|note)$/.test(type)) continue;
    if (!d || !ex) {
      skipped++;
      continue;
    }
    if (/^(w|warm ?-?up)$/.test(type) || /^(true|1|yes)$/i.test(cell(r, iWarm))) {
      warm++;
      continue;
    }
    // the weight, and whether the file says what it is in: a column named for it, or a unit beside it
    let w = 0,
      /** @type {boolean | null} */ lb = false;
    if (cellNum(cell(r, iKg)) > 0) w = cellNum(cell(r, iKg));
    else if (cellNum(cell(r, iLb)) > 0) [w, lb] = [cellNum(cell(r, iLb)), true];
    else if (cellNum(cell(r, iW)) > 0) {
      w = cellNum(cell(r, iW));
      const u = cell(r, iUnit).toLowerCase();
      lb = /^lb/.test(u) ? true : /^k/.test(u) ? false : null;
      if (lb === null) ask = true;
    }
    const t = cell(r, iSec),
      dist = cellNum(cell(r, iDist)),
      dU = (cell(r, iDistU) || distHead).toLowerCase(),
      m = !dist
        ? 0
        : /mi(les?)?\b|miles/.test(dU)
          ? dist * 1609.344
          : /km|kilo/.test(dU)
            ? dist * 1000
            : /\bm\b|met(er|re)|\(m\)/.test(dU)
              ? dist
              : 0,
      set = {
        w,
        r: Math.max(0, Math.round(cellNum(cell(r, iReps)))),
        s: /:/.test(t) ? minutesOf(t) * 60 : cellNum(t),
        m,
        lb,
      };
    if (!set.r && !set.s && !set.m) {
      skipped++;
      continue;
    }
    const title = cell(r, iName).slice(0, 60),
      // Hevy and Strong stamp every set with its session's start; Fitbod and FitNotes know only the day
      key = iName >= 0 ? cell(r, iD) + '|' + title : d;
    let s = by.get(key);
    if (!s) {
      const a = clockOf(cell(r, iD)),
        b = iEnd >= 0 ? clockOf(cell(r, iEnd)) : null,
        min = a != null && b != null ? (b - a + 1440) % 1440 : minutesOf(cell(r, iDur));
      s = { key, d, n: title || 'Workout', min: iName >= 0 ? Math.min(300, Math.round(min)) : 0, items: [] };
      by.set(key, s);
    }
    const last = s.items.find(i => i.n === ex);
    if (last) last.sets.push(set);
    else s.items.push({ n: ex, cat: cell(r, iCat), sets: [set] });
    sets++;
  }
  if (!sets) return null;
  return {
    kind: 'lifts',
    app,
    ask,
    sessions: [...by.values()].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)),
    sets,
    warm,
    skipped,
    unsure: dates.unsure,
  };
}

/* ---------- which exercise is it ---------- */

/* the names Hevy, Strong, Fitbod and FitNotes use for the exercises people do most, where the word order rule below
   does not get there. The left side is as those apps write it; the right side is an exercise's id in traindata.js. */
const SAME = {
  squat: 'Squat (Barbell)|Barbell Squat|Barbell Back Squat|Squat|Back Squat (Barbell)|Full Squat',
  fsquat: 'Barbell Front Squat|Front Squat (Barbell)',
  smithsq: 'Squat (Smith Machine)|Smith Machine Squat',
  goblet: 'Goblet Squat (Kettlebell)|Goblet Squat (Dumbbell)|Dumbbell Goblet Squat',
  hacksq: 'Hack Squat (Machine)|Hack Squat|Machine Hack Squat',
  legpress: 'Leg Press (Machine)|Leg Press Horizontal (Machine)|Seated Leg Press (Machine)|Machine Leg Press',
  legext: 'Leg Extension (Machine)|Leg Extension Machine',
  legcurl: 'Lying Leg Curl (Machine)|Lying Leg Curl Machine|Lying Hamstrings Curl|Lying Leg Curl',
  seatcurl: 'Seated Leg Curl (Machine)|Seated Leg Curl Machine|Seated Leg Curl',
  split: 'Bulgarian Split Squat|Bulgarian Split Squat (Dumbbell)|Dumbbell Bulgarian Split Squat',
  lunge: 'Lunge (Dumbbell)|Walking Lunge (Dumbbell)|Dumbbell Walking Lunge|Dumbbell Lunge|Walking Lunge',
  bblunge: 'Lunge (Barbell)|Barbell Lunge|Barbell Walking Lunge',
  stepup: 'Dumbbell Step Up|Step Up (Dumbbell)|Step Up',
  rdl: 'Romanian Deadlift (Barbell)|Barbell Romanian Deadlift|Romanian Deadlift',
  dbrdl: 'Romanian Deadlift (Dumbbell)|Dumbbell Romanian Deadlift',
  stiffdl:
    'Stiff Leg Deadlift (Barbell)|Straight Leg Deadlift (Barbell)|Stiff-Legged Barbell Deadlift|Stiff Legged Deadlift',
  deadlift: 'Deadlift (Barbell)|Barbell Deadlift|Deadlift',
  sumodl: 'Sumo Deadlift (Barbell)|Sumo Deadlift|Barbell Sumo Deadlift',
  trapdl: 'Deadlift (Trap bar)|Trap Bar Deadlift|Deadlift (Trap Bar)',
  hipthrust: 'Hip Thrust (Barbell)|Barbell Hip Thrust|Hip Thrust',
  machhip: 'Hip Thrust (Machine)|Machine Hip Thrust',
  calf: 'Standing Calf Raise (Machine)|Standing Calf Raise|Standing Calf Raise Machine|Machine Standing Calf Raise|Calf Extension (Machine)',
  seatcalf: 'Seated Calf Raise|Seated Calf Raise (Plate Loaded)|Seated Calf Raise Machine|Seated Calf Raise (Machine)',
  adductm: 'Hip Adduction (Machine)|Hip Adductor (Machine)|Hip Adductor|Machine Hip Adductor',
  abductm: 'Hip Abduction (Machine)|Hip Abductor (Machine)|Hip Abductor|Machine Hip Abductor',
  bench: 'Bench Press (Barbell)|Barbell Bench Press|Flat Barbell Bench Press|Bench Press',
  dbbench: 'Bench Press (Dumbbell)|Dumbbell Bench Press|Flat Dumbbell Bench Press',
  smithbench: 'Bench Press (Smith Machine)|Smith Machine Bench Press',
  inclinebb: 'Incline Bench Press (Barbell)|Barbell Incline Bench Press|Incline Barbell Bench Press',
  incline: 'Incline Bench Press (Dumbbell)|Dumbbell Incline Bench Press|Incline Dumbbell Bench Press',
  smithincl: 'Incline Bench Press (Smith Machine)|Smith Machine Incline Bench Press',
  declbench: 'Decline Bench Press (Barbell)|Barbell Decline Bench Press|Decline Barbell Bench Press',
  decldb: 'Decline Bench Press (Dumbbell)|Dumbbell Decline Bench Press',
  cgbench:
    'Bench Press - Close Grip (Barbell)|Bench Press Close Grip (Barbell)|Close Grip Barbell Bench Press|Close-Grip Bench Press',
  machpress: 'Chest Press (Machine)|Machine Bench Press|Machine Chest Press|Seated Machine Chest Press',
  machincl: 'Incline Chest Press (Machine)',
  pecdeck: 'Chest Fly (Machine)|Pec Deck (Machine)|Butterfly (Pec Deck)|Pec Deck|Machine Fly|Seated Machine Fly',
  dbfly: 'Chest Fly (Dumbbell)|Dumbbell Fly|Flat Dumbbell Fly',
  inclfly: 'Incline Chest Fly (Dumbbell)|Incline Dumbbell Fly|Dumbbell Incline Fly',
  fly: 'Cable Fly Crossovers|Cable Crossover|Cable Crossover Fly|Chest Fly (Cable)|Seated Chest Flys (Cable)',
  lowfly: 'Low Cable Fly Crossovers|Low Cable Chest Fly',
  pushup: 'Push Up|Push Up (Bodyweight)|Push-Up',
  dips: 'Chest Dip|Triceps Dip|Dip|Parallel Bar Triceps Dip|Chest Dip (Bodyweight)|Triceps Dip (Bodyweight)',
  wdips: 'Chest Dip (Weighted)|Triceps Dip (Weighted)|Weighted Dip',
  assistdip: 'Chest Dip (Assisted)|Triceps Dip (Assisted)|Assisted Dip',
  ohp: 'Overhead Press (Barbell)|Shoulder Press (Barbell)|Standing Military Press (Barbell)|Strict Military Press (Barbell)|Barbell Shoulder Press|Overhead Press',
  seatbbpress: 'Seated Overhead Press (Barbell)|Seated Barbell Shoulder Press',
  dbohp: 'Shoulder Press (Dumbbell)|Overhead Press (Dumbbell)|Dumbbell Shoulder Press|Dumbbell Overhead Press',
  seatdbpress: 'Seated Overhead Press (Dumbbell)|Seated Shoulder Press (Dumbbell)|Seated Dumbbell Press',
  machshould:
    'Shoulder Press (Machine)|Seated Shoulder Press (Machine)|Seated Shoulder Press (Machine Plates)|Machine Shoulder Press',
  smithohp: 'Overhead Press (Smith Machine)|Shoulder Press (Smith Machine)',
  arnold: 'Arnold Press (Dumbbell)|Dumbbell Arnold Press|Arnold Dumbbell Press',
  latraise: 'Lateral Raise (Dumbbell)|Dumbbell Lateral Raise|Lateral Dumbbell Raise',
  cablelat: 'Lateral Raise (Cable)|Single Arm Lateral Raise (Cable)|Cable Lateral Raise',
  machlat2: 'Lateral Raise (Machine)|Machine Lateral Raise|Lateral Machine Raise',
  frontraise: 'Front Raise (Dumbbell)|Dumbbell Front Raise|Front Dumbbell Raise',
  reardelt: 'Rear Delt Reverse Fly (Dumbbell)|Reverse Fly (Dumbbell)|Dumbbell Rear Delt Raise|Rear Delt Dumbbell Raise',
  revpec: 'Rear Delt Reverse Fly (Machine)|Reverse Fly (Machine)|Machine Reverse Fly|Rear Delt Machine Fly',
  cablerear: 'Rear Delt Reverse Fly (Cable)|Reverse Fly (Cable)',
  facepull: 'Face Pull|Face Pull (Cable)|Cable Face Pull',
  upright: 'Upright Row (Barbell)|Barbell Upright Row',
  shrug: 'Shrug (Dumbbell)|Dumbbell Shrug',
  bbshrug: 'Shrug (Barbell)|Barbell Shrug',
  pullup: 'Pull Up|Pull Up (Bodyweight)|Pull-Up',
  weightpull: 'Pull Up (Weighted)|Weighted Pull Up',
  assistpull: 'Pull Up (Assisted)|Assisted Pull Up',
  chinup: 'Chin Up|Chin Up (Bodyweight)|Chin-Up',
  latpull: 'Lat Pulldown (Cable)|Lat Pulldown|Cable Lat Pulldown',
  latpullca: 'Lat Pulldown - Close Grip (Cable)|Lat Pulldown Close Grip (Cable)|Close Grip Lat Pulldown',
  machlat: 'Lat Pulldown (Machine)|Machine Lat Pulldown',
  revlat: 'Reverse Grip Lat Pulldown (Cable)|Lat Pulldown - Underhand (Cable)',
  straightarm: 'Rope Straight Arm Pulldown',
  pullover: 'Straight Arm Lat Pulldown (Cable)|Straight-Arm Cable Pushdown|Pullover (Cable)',
  dbpullover: 'Pullover (Dumbbell)|Dumbbell Pullover',
  row: 'Bent Over Row (Barbell)|Barbell Row|Bent Over Barbell Row|Bent-Over Barbell Row',
  pendlay: 'Pendlay Row (Barbell)|Pendlay Row',
  dbbentrow: 'Bent Over Row (Dumbbell)|Bent-Over Dumbbell Row',
  dbrow:
    'Dumbbell Row|Bent Over One Arm Row (Dumbbell)|Dumbbell Row (Single Arm)|One Arm Dumbbell Row|Single Arm Dumbbell Row',
  cablerow:
    'Seated Cable Row - V Grip (Cable)|Seated Row (Cable)|Seated Cable Row|Cable Row|Seated Cable Row - Bar Grip|Seated Cable Row - V-Grip (Cable)',
  widerow: 'Seated Cable Row - Bar Wide Grip|Seated Wide-Grip Row (Cable)',
  machrow: 'Seated Row (Machine)|Iso-Lateral Row (Machine)|Machine Row',
  tbarrow: 'T Bar Row|T-Bar Row',
  inclinedbrow: 'Chest Supported Incline Row (Dumbbell)|Incline Row (Dumbbell)|Chest Supported Row (Dumbbell)',
  backext: 'Back Extension (Hyperextension)|Back Extension|Hyperextension',
  backext45: 'Back Extension (Weighted Hyperextension)|Back Extension (Weighted)',
  curl: 'Bicep Curl (Barbell)|Barbell Curl|Barbell Bicep Curl|Biceps Curl (Barbell)',
  dbcurl: 'Bicep Curl (Dumbbell)|Dumbbell Curl|Dumbbell Bicep Curl|Biceps Curl (Dumbbell)',
  seatcurl2: 'Seated Dumbbell Curl|Seated Bicep Curl (Dumbbell)',
  cablecurl: 'Bicep Curl (Cable)|Cable Curl|Cable Bicep Curl',
  machcurl: 'Bicep Curl (Machine)|Machine Bicep Curl',
  ezcurl: 'EZ Bar Biceps Curl|Bicep Curl (EZ Bar)|EZ-Bar Curl|EZ Bar Curl',
  hammer: 'Hammer Curl (Dumbbell)|Hammer Curls|Dumbbell Hammer Curl|Hammer Curl',
  ropehammer: 'Hammer Curl (Cable)|Rope Cable Curl|Cable Hammer Curl',
  inccurl: 'Seated Incline Curl (Dumbbell)|Incline Curl (Dumbbell)|Incline Dumbbell Curl',
  preacher: 'Preacher Curl (Machine)',
  ezpreacher: 'Preacher Curl (Barbell)|EZ-Bar Preacher Curl',
  dbpreacher: 'Preacher Curl (Dumbbell)|Dumbbell Preacher Curl',
  conccurl: 'Concentration Curl|Concentration Curl (Dumbbell)|Dumbbell Concentration Curl',
  tricep:
    'Triceps Pushdown|Triceps Pushdown (Cable - Straight Bar)|Triceps Pushdown (Cable)|Cable Tricep Pushdown|Tricep Pushdown',
  ropepush: 'Triceps Rope Pushdown|Rope Push Down|Cable Rope Tricep Extension|Triceps Pushdown - Rope (Cable)',
  skull: 'Skullcrusher (Barbell)|Lying Triceps Extension (Barbell)|Barbell Skullcrusher|Skullcrusher',
  dbskull: 'Skullcrusher (Dumbbell)|Lying Triceps Extension (Dumbbell)|Dumbbell Skullcrusher',
  ohtri:
    'Triceps Extension (Dumbbell)|Seated Overhead Press Triceps Extension (Dumbbell)|Seated Triceps Press|Dumbbell Tricep Extension|Dumbbell Overhead Triceps Extension',
  cableoh: 'Overhead Triceps Extension (Cable)|Triceps Extension (Cable)|Cable Overhead Triceps Extension',
  machtri: 'Triceps Extension (Machine)|Triceps Press (Machine)|Machine Tricep Extension',
  kickbk: 'Triceps Kickback (Dumbbell)|Dumbbell Kickback|Dumbbell Tricep Kickback',
  benchdip: 'Bench Dip|Tricep Bench Dip',
  crunch: 'Crunch|Crunches',
  cablecr: 'Cable Crunch|Crunch (Cable)|Kneeling Cable Crunch',
  machcrunch: 'Crunch (Machine)|Machine Crunch',
  hangraise: 'Hanging Knee Raise|Hanging Knee Raise (Bodyweight)',
  toetouch: 'Hanging Leg Raise|Leg Raise Hanging',
  captain: "Knee Raise (Captain's Chair)|Leg Raise Parallel Bars|Knee Raise Parallel Bars",
  legraise: 'Lying Leg Raise|Leg Raise',
  russian: 'Russian Twist (Weighted)|Russian Twist',
  situp: 'Sit Up|Sit Up (Bodyweight)',
  abwheel: 'Ab Wheel|Ab Wheel Rollout|Ab Rollout',
  plank: 'Plank|Plank (Bodyweight)',
  kbswing: 'Kettlebell Swing|Swing (Kettlebell)|Two Arm Kettlebell Swing',
  farmer: "Farmers Walk|Farmer's Walk|Dumbbell Farmer's Carry",
  boxjump: 'Box Jump',
  powerclean: 'Power Clean|Power Clean (Barbell)|Barbell Power Clean',
  pushpress: 'Push Press|Push Press (Barbell)|Barbell Push Press',
  treadmill: 'Treadmill|Running (Treadmill)',
  easyrun: 'Running|Run',
  rowerg: 'Rowing Machine|Rowing (Machine)|Rowing',
  ellip: 'Elliptical Trainer|Elliptical Machine|Elliptical',
  stair: 'Stair Machine|Stair Climber|Stair Stepper',
  jumprope: 'Jump Rope',
  walk: 'Walking',
};
/** @type {Map<string, string>} */
const same = new Map();
for (const [id, names] of Object.entries(SAME)) for (const n of names.split('|')) same.set(sq(n), id);
/** Every id the table above names: a test holds them to the exercise list. */
export const SAME_IDS = Object.keys(SAME);

/* the kit in brackets at the end of a name, as those apps write it, and what Ember calls it */
/** @type {Record<string, [string, string[]]>} */
const KIT = {
  barbell: ['Barbell', ['bb']],
  dumbbell: ['Dumbbell', ['db']],
  cable: ['Cable', ['cable']],
  machine: ['Machine', ['machine']],
  machineplates: ['Machine', ['machine']],
  plateloaded: ['Machine', ['machine']],
  smithmachine: ['Smith machine', ['smith']],
  kettlebell: ['Kettlebell', ['kb']],
  band: ['Band', ['band']],
  ezbar: ['EZ-bar', ['ez']],
  trapbar: ['Trap bar', ['trap']],
  bodyweight: ['Bodyweight', ['bw']],
  weighted: ['Weighted', []],
  assisted: ['Assisted', []],
};
/**
 * Which of Ember's exercises a name from another app is, or '' where the name does not say.
 * @param {string} name
 */
export function exerciseFor(name) {
  const plain = String(name || '').trim(),
    known = same.get(sq(plain));
  if (known && EXS[known]) return known;
  const straight = exNamed(plain);
  if (straight) return straight.id;
  const m = /^(.*?)\s*\(([^()]+)\)$/.exec(plain),
    kit = m && KIT[sq(m[2])];
  if (!m || !kit) return '';
  // "Shrug (Smith Machine)": the kit first, and the bare name only for an exercise that is done with that kit
  const lead = exNamed(kit[0] + ' ' + m[1]);
  if (lead) return lead.id;
  const bare = exNamed(m[1]);
  return bare && kit[1].includes(bare.eq) ? bare.id : '';
}

/** @type {[RegExp, string][]} */
const GROUP = [
  [/\b(run|running|treadmill|bike|cycling|rowing|row erg|elliptical|stair|cardio|swim|jump rope|hiit)/i, 'cond'],
  [/glute|hip thrust|kickback \(|abduct/i, 'glutes'],
  [/squat|lunge|\bleg|calf|quad|\bham(s|string)|adduct|step ?up/i, 'legs'],
  [/curl|tricep|bicep|skull|forearm|wrist|arms?\b/i, 'arms'],
  [/shoulder|lateral|delt|overhead|front raise|upright|military|raise/i, 'shoulders'],
  [/chest|bench|fly|push ?-?up|pec|dip\b/i, 'chest'],
  [/\brows?\b|pull|\blats?\b|back|deadlift|shrug|\bchin/i, 'back'],
  [/crunch|plank|ab\b|abs\b|core|sit ?up|twist|oblique/i, 'core'],
  [/press/i, 'chest'],
];
/** The part of the body an exercise of the person's own goes under: the file's own category first, else its name. */
export const groupFor = (name, cat = '') =>
  (GROUP.find(([re]) => re.test(cat)) || GROUP.find(([re]) => re.test(name)) || [null, 'legs'])[1];

/* a short, steady id from a session's own key, so the same file again replaces what it brought */
const hash = (/** @type {string} */ s) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
};
const r1 = (/** @type {number} */ v) => Math.round(v * 10) / 10;
const best1 = (/** @type {number} */ w, /** @type {number} */ r) => w * (1 + r / 30);

/**
 * What a reading would put into a person's training: the sessions to save, and what each lift's record becomes.
 * Nothing is changed here.
 * @param {LiftReading} rd
 * @param {{ today: string, unit: 'kg' | 'lb', sess: any[], lifts: Record<string, any>, cx: Record<string, any>, newId: () => string }} at
 *   `sess`, `lifts` and `cx` are the person's own training record
 */
export function liftPlan(rd, at) {
  const own = new Set(at.sess.filter(s => !s.im && s.kind === 'train').map(s => s.d)),
    /** @type {Record<string, any>} */ cx = {},
    /** @type {Record<string, string>} */ ids = {},
    /** @type {Record<string, { h: Record<string, [string, number, number]>, pr: number, last: number[][], d: string }>} */ made =
      {},
    /** @type {any[]} */ sessions = [],
    /** @type {string[]} */ mine = [];
  let left = 0,
    kept = 0;
  const idOf = (/** @type {string} */ n, /** @type {string} */ cat, /** @type {RawSet[]} */ sets) => {
    const k = sq(n) || n.toLowerCase();
    if (ids[k]) return ids[k];
    let id = exerciseFor(n);
    if (!id) {
      const has = Object.keys(at.cx).find(i => sq(at.cx[i].n) === k);
      id = has || at.newId();
      if (!has) {
        const timed = sets.every(s => !s.r && s.s > 0),
          far = sets.every(s => !s.r && !s.s && s.m > 0);
        cx[id] = { n: n.slice(0, 60), g: groupFor(n, cat), im: 1, ...(timed ? { log: 't' } : far ? { log: 'd' } : {}) };
        mine.push(n);
      }
    }
    return (ids[k] = id);
  };
  const exOf = (/** @type {string} */ id) => EXS[id] || cx[id] || at.cx[id] || {};
  for (const s of rd.sessions) {
    if (s.d > at.today) continue;
    if (own.has(s.d)) {
      left++;
      continue;
    }
    /** @type {{ ex: string, n: string, sets: number[][] }[]} */
    const items = [];
    /** @type {Record<string, number>} */
    const mg = {};
    let vol = 0,
      sets = 0;
    for (const it of s.items) {
      const ex = idOf(it.n, it.cat, it.sets),
        e = exOf(ex),
        /** @type {number[][]} */ out = [];
      let top = null,
        best = 0;
      for (const x of it.sets) {
        const w = x.w > 0 ? r1((x.lb === null ? at.unit === 'lb' : x.lb) ? x.w * 0.45359237 : x.w) : 0,
          // what Ember counts this exercise in: reps, or seconds, or metres
          v = x.r || (e.log === 'd' && x.m ? Math.round(x.m) : Math.round(x.s || x.m));
        out.push([w, v]);
        sets++;
        if (w > 0 && x.r > 0) {
          vol += w * x.r;
          if (best1(w, x.r) > best) [best, top] = [best1(w, x.r), [w, x.r]];
        }
      }
      if (!out.length) continue;
      const g = e.g || 'legs';
      mg[g] = (mg[g] || 0) + out.length;
      items.push({ ex, n: e.n || it.n, sets: out });
      const L = made[ex] || (made[ex] = { h: {}, pr: 0, last: out, d: s.d });
      L.last = out;
      L.d = s.d;
      if (top && LIFT_GROUPS.includes(g)) {
        const was = L.h[s.d];
        if (!was || best > best1(was[1], was[2])) L.h[s.d] = [s.d, top[0], top[1]];
        L.pr = Math.max(L.pr, r1(best));
      }
    }
    if (!items.length) continue;
    kept++;
    sessions.push({
      id: s.d + '-im' + hash(rd.app + '|' + s.key),
      d: s.d,
      n: s.n,
      dur: s.min,
      vol: Math.round(vol),
      sets,
      prs: 0,
      kind: 'train',
      mg,
      im: rd.app === 'another app' ? 'Another app' : rd.app,
      items,
    });
  }
  // each lift: what Ember already had, with the other app's days laid in among it
  /** @type {Record<string, any>} */
  const lifts = {};
  for (const [ex, m] of Object.entries(made)) {
    const was = at.lifts[ex] || { h: [], pr: 0 },
      mineH = (was.h || []).filter(h => !h[3]),
      had = new Set(mineH.map(h => h[0])),
      h = mineH
        .concat(
          Object.values(m.h)
            .filter(x => !had.has(x[0]))
            .map(x => [...x, 1]),
        )
        .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
        .slice(-HIST_MAX),
      lastOwn = mineH.length ? mineH[mineH.length - 1][0] : '',
      pr0 = was.pr0 != null ? was.pr0 : was.pr || 0;
    lifts[ex] = {
      ...was,
      h,
      pr: Math.max(pr0, m.pr),
      pr0, // Ember's own best, to go back to if the import is taken out
      ...(!was.last || was.li || lastOwn < m.d ? { last: m.last, li: 1 } : {}),
    };
  }
  const newest = (/** @type {any} */ a, /** @type {any} */ b) =>
    a.d < b.d ? 1 : a.d > b.d ? -1 : a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  sessions.sort(newest);
  // the list Ember keeps: every session trained in Ember, then the newest of what came from elsewhere
  const mineAll = at.sess.filter(s => !s.im),
    fresh = new Set(sessions.map(s => s.id)),
    came = at.sess
      .filter(s => s.im && !fresh.has(s.id))
      .concat(sessions)
      .sort(newest)
      .slice(0, Math.max(0, SESS_MAX - mineAll.length)),
    keep = new Set(came.map(s => s.id)),
    save = sessions.filter(s => keep.has(s.id));
  return {
    app: rd.app,
    /** the sessions to save in full, sets and all */
    save,
    /** the person's list with them in it, without the sets */
    sess: mineAll
      .concat(came)
      .sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0))
      .map(({ items, ...sum }) => sum),
    /** sessions that count towards the bests and the charts but are too old for the list */
    older: sessions.length - save.length,
    all: kept,
    from: sessions.length ? sessions[sessions.length - 1].d : '',
    to: sessions.length ? sessions[0].d : '',
    lifts,
    cx,
    mine: [...new Set(mine)],
    left,
    matched: Object.values(ids).filter(id => EXS[id]).length,
  };
}

/**
 * The strength rows of a MyFitnessPal report as a reading. They say how many sets of how many reps, not each set.
 * @param {{ d: string, n: string, sets: number, reps: number, w: number }[]} rows
 * @returns {LiftReading | null}
 */
export function liftsOfReport(rows) {
  if (!rows.length) return null;
  /** @type {Record<string, RawSession>} */
  const by = {};
  let sets = 0;
  for (const r of rows) {
    const s = (by[r.d] = by[r.d] || { key: r.d, d: r.d, n: 'Workout', min: 0, items: [] });
    s.items.push({
      n: r.n,
      cat: '',
      sets: Array.from({ length: r.sets }, () => ({ w: r.w, r: Math.round(r.reps), s: 0, m: 0, lb: null })),
    });
    sets += r.sets;
  }
  const sessions = Object.keys(by)
    .sort()
    .map(d => by[d]);
  return {
    kind: 'lifts',
    app: 'MyFitnessPal',
    ask: rows.some(r => r.w > 0),
    sessions,
    sets,
    warm: 0,
    skipped: 0,
    unsure: false,
  };
}

/**
 * The training record with everything another app brought taken out again.
 * @param {{ sess: any[], lifts: Record<string, any>, cx: Record<string, any> }} tr
 * @returns {{ sess: any[], lifts: Record<string, any>, gone: string[] }} `gone`: the sessions to delete
 */
export function liftUndo(tr) {
  /** @type {Record<string, any>} */
  const lifts = {};
  for (const [ex, L] of Object.entries(tr.lifts)) {
    if (L.pr0 == null) {
      lifts[ex] = L;
      continue;
    }
    const h = (L.h || []).filter(x => !x[3]),
      { pr0, li, ...rest } = L;
    if (!h.length && !pr0 && li) continue; // it was only ever the other app's
    rest.h = h;
    rest.pr = h.reduce((b, x) => Math.max(b, r1(best1(x[1], x[2]))), pr0);
    if (li) {
      const top = h[h.length - 1];
      if (top) rest.last = [[top[1], top[2]]];
      else delete rest.last;
    }
    lifts[ex] = rest;
  }
  return { sess: tr.sess.filter(s => !s.im), lifts, gone: tr.sess.filter(s => s.im).map(s => s.id) };
}
