// @ts-check
/* The exercise library's rules (December 2026): the names of muscles, movements and kit, the one search every
   screen uses, what an exercise can be swapped for, and the muscle diagram. Pure functions: the screens are in
   07e-exercises.js. The data is traindata.js (the list) and exsteps.js (how to do each one, loaded when asked for). */
import { EXS, GROUPS, EQUIP } from './traindata.js';

export const MUSCLES = {
  quads: 'Quads',
  hams: 'Hamstrings',
  glutes: 'Glutes',
  calves: 'Calves',
  adductors: 'Adductors',
  hipflex: 'Hip flexors',
  shins: 'Shins and feet',
  chest: 'Chest',
  lats: 'Lats',
  upback: 'Upper back',
  traps: 'Traps',
  lowback: 'Lower back',
  fdelt: 'Front shoulders',
  sdelt: 'Side shoulders',
  rdelt: 'Rear shoulders',
  cuff: 'Rotator cuff',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  abs: 'Abs',
  obliques: 'Obliques',
  neck: 'Neck',
  full: 'Whole body',
};
/* the muscles under the heading a person would look for them */
export const REGIONS = [
  ['Legs', ['quads', 'hams', 'glutes', 'calves', 'adductors', 'hipflex', 'shins']],
  ['Back', ['lats', 'upback', 'traps', 'lowback']],
  ['Chest', ['chest']],
  ['Shoulders', ['fdelt', 'sdelt', 'rdelt', 'cuff']],
  ['Arms', ['biceps', 'triceps', 'forearms']],
  ['Core', ['abs', 'obliques']],
  ['Other', ['neck', 'full']],
];
export const MOVES = {
  squat: 'Squat',
  hinge: 'Hinge',
  lunge: 'Lunge',
  pushh: 'Push',
  pushv: 'Overhead push',
  pullh: 'Row',
  pullv: 'Pull down or up',
  carry: 'Carry',
  rotate: 'Rotate',
  iso: 'Isolate',
  jump: 'Jump',
  throw: 'Throw',
  hold: 'Hold',
  cardio: 'Cardio',
  mob: 'Stretch and mobility',
};
export const LEVELS = { 1: 'Beginner', 2: 'Intermediate', 3: 'Advanced' };
export const LOGS = { wr: 'Weight and reps', br: 'Reps', t: 'Time', d: 'Distance' };
/* the kit a person has: which kinds of kit each choice allows (null allows everything) */
export const KIT_EQ = {
  gym: null,
  db: ['db', 'bw', 'band', 'other'],
  band: ['band', 'bw', 'other'],
  bw: ['bw'],
};
export const KIT_NAMES = { gym: 'Full gym', db: 'Dumbbells at home', band: 'Bands', bw: 'No kit' };
const SOFT = { rehab: 1, mobility: 1 };
/* where a muscle belongs among the broad body parts the training review and the builder already use */
export const MUSCLE_GROUP = {
  quads: 'legs',
  hams: 'legs',
  calves: 'legs',
  adductors: 'legs',
  hipflex: 'legs',
  shins: 'legs',
  glutes: 'glutes',
  chest: 'chest',
  lats: 'back',
  upback: 'back',
  traps: 'back',
  lowback: 'back',
  fdelt: 'shoulders',
  sdelt: 'shoulders',
  rdelt: 'shoulders',
  cuff: 'shoulders',
  biceps: 'arms',
  triceps: 'arms',
  forearms: 'arms',
  abs: 'core',
  obliques: 'core',
  neck: 'back',
  full: 'cond',
};

/* ---------- the list ---------- */
/** One of a person's own exercises, shaped like a built-in one. */
export function ownExercise(id, x) {
  return {
    id,
    n: x.n || 'Exercise',
    g: x.g || 'legs',
    eq: x.eq || 'other',
    cue: x.cue || '',
    url: x.url || '',
    vid: x.vid || '',
    m: MUSCLES[x.m] ? x.m : '',
    m2: (x.m2 || []).filter(k => MUSCLES[k]),
    mv: MOVES[x.mv] ? x.mv : '',
    lv: +x.lv || 0,
    uni: !!x.uni,
    log: LOGS[x.log] ? x.log : 'wr',
    aka: [],
    steps: x.steps || [],
    easier: '',
    harder: '',
    from: x.from || '',
    mine: true,
  };
}
/** Every exercise there is: a person's own first (cx is TR.cx), then the built-in ones in their listed order. */
export const exAll = cx =>
  Object.entries(cx || {})
    .map(([id, x]) => ownExercise(id, x))
    .concat(Object.values(EXS));
/** One exercise by id, a person's own or built in. */
export const exOf = (id, cx) => EXS[id] || (cx && cx[id] ? ownExercise(id, cx[id]) : null);
/** "Quads · Barbell · Intermediate" */
/**
 * The built-in exercise a written name means: its own name or one of its other names, however it is spaced or
 * hyphenated ("pullup", "Pull Up", "RDL"). Nothing looser than that: a near miss is not a match.
 * @param {string} name
 */
export function exNamed(name) {
  const sq = t =>
    String(t || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  const want = sq(name);
  if (want.length < 3) return null;
  const all = Object.values(EXS);
  return (
    all.find(e => sq(e.n) === want) ||
    all.find(e => (e.aka || []).some(a => sq(a) === want)) ||
    all.find(e => sq(e.n) + 's' === want || sq(e.n) === want + 's') ||
    null
  );
}
export const exLine = e =>
  [MUSCLES[e.m] || GROUPS[e.g] || '', EQUIP[e.eq] || '', LEVELS[e.lv] || ''].filter(Boolean).join(' · ');
export const kitFits = (e, kit) => !KIT_EQ[kit] || KIT_EQ[kit].includes(e.eq);

/* ---------- search ---------- */
const squash = t => t.replace(/[^a-z0-9]/g, '');
/* what people type for something the list calls by another name */
const SAID = [
  [/\bpress[- ]?ups?\b/g, 'push-up'],
  [/\bsit ?ups?\b/g, 'sit-up'],
  [/\bpull ?ups?\b/g, 'pull-up'],
  [/\bchin ?ups?\b/g, 'chin-up'],
  [/\bstep ?ups?\b/g, 'step-up'],
  [/\bdb\b/g, 'dumbbell'],
  [/\bbb\b/g, 'barbell'],
  [/\bkb\b/g, 'kettlebell'],
  [/\btrx\b/g, 'suspension'],
  [/\bbody ?weight\b/g, 'bodyweight'],
  [/\bmed ?ball\b/g, 'medicine ball'],
];
const MUSCLE_WORDS = {
  quads: ['quads'],
  quad: ['quads'],
  quadriceps: ['quads'],
  thighs: ['quads', 'hams', 'adductors'],
  hams: ['hams'],
  hamstring: ['hams'],
  hamstrings: ['hams'],
  glute: ['glutes'],
  glutes: ['glutes'],
  bum: ['glutes'],
  butt: ['glutes'],
  calf: ['calves'],
  calves: ['calves'],
  adductor: ['adductors'],
  adductors: ['adductors'],
  groin: ['adductors'],
  legs: ['quads', 'hams', 'glutes', 'calves', 'adductors'],
  chest: ['chest'],
  pecs: ['chest'],
  pec: ['chest'],
  lats: ['lats'],
  lat: ['lats'],
  back: ['upback', 'lats', 'lowback', 'traps'],
  traps: ['traps'],
  trap: ['traps'],
  shoulder: ['fdelt', 'sdelt', 'rdelt'],
  shoulders: ['fdelt', 'sdelt', 'rdelt'],
  delts: ['fdelt', 'sdelt', 'rdelt'],
  delt: ['fdelt', 'sdelt', 'rdelt'],
  biceps: ['biceps'],
  bicep: ['biceps'],
  triceps: ['triceps'],
  tricep: ['triceps'],
  arms: ['biceps', 'triceps', 'forearms'],
  forearm: ['forearms'],
  forearms: ['forearms'],
  grip: ['forearms'],
  abs: ['abs', 'obliques'],
  ab: ['abs', 'obliques'],
  core: ['abs', 'obliques'],
  stomach: ['abs'],
  obliques: ['obliques'],
  oblique: ['obliques'],
  neck: ['neck'],
};
const KIT_WORDS = {
  barbell: ['bb'],
  dumbbell: ['db'],
  dumbbells: ['db'],
  kettlebell: ['kb'],
  kettlebells: ['kb'],
  machine: ['machine'],
  machines: ['machine'],
  cable: ['cable'],
  cables: ['cable'],
  bodyweight: ['bw'],
  band: ['band'],
  bands: ['band'],
  smith: ['smith'],
  ez: ['ez'],
  suspension: ['trx'],
  rings: ['trx'],
  landmine: ['landmine'],
  plate: ['plate'],
  sled: ['sled'],
};
const GROUP_WORDS = {
  cardio: ['cond'],
  conditioning: ['cond'],
  rehab: ['rehab'],
  mobility: ['mobility'],
  stretch: ['mobility'],
  stretches: ['mobility'],
  stretching: ['mobility'],
  power: ['power'],
  plyo: ['power'],
  plyometric: ['power'],
  plyometrics: ['power'],
};
/* how well one typed word finds an exercise: lower is better, -1 is not at all */
function rank(e, t) {
  const n = e.n.toLowerCase(),
    ts = squash(t),
    id = String(e.id).toLowerCase(),
    mw = MUSCLE_WORDS[t];
  if (!e.mine && ts.length >= 3 && (id === ts || id === ts.replace(/s$/, ''))) return 0;
  // a muscle's name is first of all a way to ask for that muscle: "back" is rows before it is Back squat
  const inName = n.startsWith(t) || n.includes(' ' + t) || n.includes('-' + t);
  if (mw && mw.includes(e.m)) return inName ? 0.8 : 1;
  let r = -1;
  if (inName) r = 1;
  else if ((e.aka || []).some(a => a.startsWith(t) || a.includes(' ' + t) || a.includes('-' + t))) r = 3;
  else if (ts.length >= 4 && (squash(n).includes(ts) || (e.aka || []).some(a => squash(a).includes(ts)))) r = 3;
  if (r >= 0) return mw ? Math.max(r, 2.5) : r;
  if ((KIT_WORDS[t] || []).includes(e.eq)) return 4;
  if ((GROUP_WORDS[t] || []).includes(e.g) || e.g === t || (GROUPS[e.g] || '').toLowerCase() === t) return 4;
  if (mw && (e.m2 || []).some(k => mw.includes(k))) return 6;
  if (!mw && e.m && (MUSCLES[e.m] || '').toLowerCase() === t) return 4;
  return -1;
}
const rankAny = (e, t) => {
  const a = rank(e, t);
  if (t.length > 3 && t.endsWith('s')) {
    const b = rank(e, t.slice(0, -1));
    if (b >= 0 && (a < 0 || b < a)) return b;
  }
  return a;
};
function scoreOf(e, typed, qs) {
  const n = e.n.toLowerCase();
  if (n === typed || (e.aka || []).includes(typed)) return -1;
  let best = Infinity;
  for (const q of qs) {
    const r = q.map(t => rankAny(e, t));
    // the worst word decides, and the sum settles a tie, so a name holding every word leads
    if (r.every(x => x >= 0)) best = Math.min(best, Math.max(0, ...r) + r.reduce((a, b) => a + b, 0) / 100);
  }
  return best;
}
/* does an exercise pass the filters: body part, muscle, kit, level, movement, and whose it is */
export function exPass(e, f = {}) {
  if (f.g && (f.g === 'mine' ? !e.mine : e.g !== f.g)) return false;
  if (f.m && e.m !== f.m && !(f.m2 && (e.m2 || []).includes(f.m))) return false;
  if (f.eq && e.eq !== f.eq) return false;
  if (f.kit && !kitFits(e, f.kit)) return false;
  if (f.lv && e.lv !== +f.lv) return false;
  if (f.mv && e.mv !== f.mv) return false;
  if (f.only === 'mine' && !e.mine) return false;
  if (f.only === 'fav' && !(f.fav && f.fav.has(e.id))) return false;
  if (f.hide && f.hide.has(e.id) && f.only !== 'hidden') return false;
  if (f.only === 'hidden' && !(f.hide && f.hide.has(e.id))) return false;
  return true;
}
let VOCAB = null;
const vocab = list => {
  if (VOCAB && VOCAB.n === list.length) return VOCAB.w;
  const w = new Set(Object.keys(MUSCLE_WORDS).concat(Object.keys(KIT_WORDS), Object.keys(GROUP_WORDS)));
  for (const e of list)
    for (const s of [e.n].concat(e.aka || []))
      for (const x of s.toLowerCase().split(/[^a-z0-9]+/)) if (x.length >= 4) w.add(x);
  VOCAB = { n: list.length, w };
  return w;
};
/* edit distance, counting two letters swapped as one slip */
function slips(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null,
    prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
    }
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}
function respell(typed, list) {
  const w = vocab(list);
  let changed = false;
  const out = typed.split(/\s+/).map(t => {
    if (t.length < 4 || w.has(t) || w.has(t.replace(/s$/, ''))) return t;
    const max = t.length >= 8 ? 2 : 1;
    let best = '',
      bd = max + 1;
    for (const x of w) {
      if (x[0] !== t[0]) continue;
      const d = slips(t, x, max);
      if (d < bd) ((bd = d), (best = x));
    }
    if (best) changed = true;
    return best || t;
  });
  return changed ? out.join(' ') : '';
}
function find(list, typed, f) {
  const said = SAID.reduce((t, [re, to]) => t.replace(re, to), typed),
    qs = [typed].concat(said !== typed ? [said] : []).map(t => t.split(/\s+/).filter(Boolean)),
    soft = !!SOFT[f.g] || qs.some(q => q.some(t => GROUP_WORDS[t] || GROUP_WORDS[t.replace(/s$/, '')]));
  return list
    .map((e, i) => ({ e, i, r: scoreOf(e, typed, qs) }))
    .filter(x => x.r < Infinity)
    .map(x => ({ ...x, r: x.r + (!soft && SOFT[x.e.g] && x.r > 0 ? 2 : 0) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map(x => x.e);
}
/**
 * The one search. `list` is exAll(); `q` what was typed; `f` the filters (see exPass).
 * Returns the matches best first, and `fixed` when nothing matched as typed and one corrected spelling did.
 */
export function exSearch(list, q, f = {}) {
  const pool = list.filter(e => exPass(e, f)),
    typed = String(q || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  if (!typed) return { list: pool, fixed: '' };
  const hits = find(pool, typed, f);
  if (hits.length) return { list: hits, fixed: '' };
  const again = respell(typed, list);
  if (again) {
    const h2 = find(pool, again, f);
    if (h2.length) return { list: h2, fixed: again };
  }
  return { list: [], fixed: '' };
}

/* ---------- what to do instead ---------- */
/**
 * Up to six exercises that do the same job: the same movement for the same main muscle. Those that fit the kit
 * come first, then those on other kit than the one being swapped (a taken machine is the usual reason).
 * @param {any} e the exercise  @param {any[]} list exAll()  @param {string} [kit] a KIT_EQ key
 */
export function exSwaps(e, list, kit = 'gym', n = 6) {
  if (!e || !e.m || !e.mv) return [];
  const soft = !!SOFT[e.g],
    same = list.filter(c => c.id !== e.id && c.m === e.m && c.mv === e.mv && !!SOFT[c.g] === soft),
    near = list.filter(
      c =>
        c.id !== e.id &&
        !same.includes(c) &&
        !!SOFT[c.g] === soft &&
        c.mv === e.mv &&
        c.m &&
        ((e.m2 || []).includes(c.m) || (c.m2 || []).includes(e.m)),
    ),
    words = x =>
      new Set(
        x.n
          .toLowerCase()
          .split(/[^a-z]+/)
          .filter(w => w.length > 2),
      ),
    mine = words(e),
    // what fits the kit first, then the nearest thing: a shared name ("bench press"), the same helpers, the same level
    key = c =>
      (kitFits(c, kit) ? 0 : 4) +
      Math.abs((c.lv || 2) - (e.lv || 2)) * 0.5 -
      [...words(c)].filter(w => mine.has(w)).length * 0.6 -
      (c.m2 || []).filter(m => (e.m2 || []).includes(m)).length * 0.2;
  const order = l => l.map((c, i) => ({ c, i, k: key(c) })).sort((a, b) => a.k - b.k || a.i - b.i);
  const out = order(same).map(x => x.c);
  if (out.length < 3) out.push(...order(near).map(x => x.c));
  return out.slice(0, n);
}

/* ---------- how to do it ---------- */
let stepsHeld = null;
/** The steps and mistakes of every built-in exercise; fetched the first time one is opened. */
export const loadSteps = () => (stepsHeld ||= import('./exsteps.js').then(m => m.EX_STEPS));

/* ---------- the muscle diagram ---------- */
/* A front and a back figure drawn from simple shapes, Ember's own. Each shape names its muscle; [x, y, rx, ry]
   is an ellipse on the right of the figure's middle line and is mirrored to the left, a list of points a polygon. */
const FRONT = [
  ['neck', [0, 29, 4.5, 4], 1],
  ['traps', 'P 6,30 19,36 6,37', 0],
  ['fdelt', [24, 42, 7, 8.5]],
  ['sdelt', [31.5, 45, 3, 7.5]],
  ['chest', 'R 1.5,37 17.5,17 5', 0],
  ['biceps', [31, 64, 5, 11]],
  ['forearms', [35.5, 90, 4.2, 12.5]],
  ['abs', 'R -8.5,57 17,36 5', 1],
  ['obliques', [14.5, 73, 4.5, 15]],
  ['hipflex', [10, 99, 6, 4.5]],
  ['adductors', [5.2, 122, 3.8, 15]],
  ['quads', [14.5, 126, 7.5, 21]],
  ['shins', [13.5, 172, 5, 17]],
];
const BACK = [
  ['neck', [0, 29, 4.5, 4], 1],
  ['traps', 'P 0,27 20,37 8,44 0,50 -8,44 -20,37', 1],
  ['rdelt', [25.5, 43, 7, 8.5]],
  ['cuff', [14, 49, 5, 4]],
  ['upback', 'R 2,53 15,10 4', 0],
  ['lats', 'P 8,66 21,64 17,88 8,94', 0],
  ['lowback', 'R -6,66 12,30 4', 1],
  ['triceps', [31.5, 64, 5, 11]],
  ['forearms', [36, 90, 4.2, 12.5]],
  ['glutes', [10, 107, 9.5, 10.5]],
  ['hams', [12, 137, 7.5, 18]],
  ['calves', [12, 174, 6, 16]],
];
function shape(cx, def, side) {
  if (Array.isArray(def)) {
    const [x, y, rx, ry] = def;
    return `<ellipse cx="${cx + side * x}" cy="${y}" rx="${rx}" ry="${ry}"/>`;
  }
  const [kind, ...parts] = def.split(' ');
  if (kind === 'R') {
    const [x, y] = parts[0].split(',').map(Number),
      [w, h] = parts[1].split(',').map(Number);
    return `<rect x="${side > 0 ? cx + x : cx - x - w}" y="${y}" width="${w}" height="${h}" rx="${parts[2]}"/>`;
  }
  return `<polygon points="${parts
    .map(p => {
      const [x, y] = p.split(',').map(Number);
      return cx + side * x + ',' + y;
    })
    .join(' ')}"/>`;
}
function figure(cx, defs, main, others, tap) {
  return (
    `<circle class="mm-h" cx="${cx}" cy="15" r="9.5"/>` +
    defs
      .map(([m, def, once]) => {
        const cls = main === m || main === 'full' ? 'mm-a' : others.includes(m) ? 'mm-b' : 'mm-n';
        const body = shape(cx, def, 1) + (once ? '' : shape(cx, def, -1));
        return `<g class="${cls}"${tap ? ` data-act="xbM" data-m="${m}" role="button" tabindex="0" aria-label="${MUSCLES[m]}"` : ''}>${tap ? `<title>${MUSCLES[m]}</title>` : ''}${body}</g>`;
      })
      .join('')
  );
}
/**
 * The diagram as SVG. `main` is filled, `others` are tinted. With `tap`, each muscle is a button (act xbM).
 * @param {string} main @param {string[]} [others] @param {{ tap?: boolean }} [opt]
 */
export function muscleMap(main, others = [], opt = {}) {
  const names = [MUSCLES[main]].concat(others.map(m => MUSCLES[m])).filter(Boolean);
  return `<svg class="mm${opt.tap ? ' mm-tap' : ''}" viewBox="0 0 220 194" role="${opt.tap ? 'group' : 'img'}" aria-label="${opt.tap ? 'Choose a muscle' : 'Muscles worked: ' + (names.join(', ') || 'not set')}">${figure(58, FRONT, main, others, opt.tap)}${figure(162, BACK, main, others, opt.tap)}<text x="58" y="193" text-anchor="middle">Front</text><text x="162" y="193" text-anchor="middle">Back</text></svg>`;
}
