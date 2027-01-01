// What the Ember connector can be asked, and how each answer is worked out from the person's own diary.
// Every sum here is the app's own (web/src/app/01-core.js: totals, zone, hasDay, streak, levelOf); keep them in step.
//
// WHOOP's terms: its figures go to no third party and no AI. A workout WHOOP recorded, or sent on through Apple
// Health, is counted as left out and never described. Steps, sleep and recovery are not offered at all, whatever sent
// them. Strava is never in the diary, so it is never here.

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MEALS = { b: 'breakfast', l: 'lunch', d: 'dinner', s: 'snacks' };
const LEAD = 27; // the days before today a summary looks back over, as well as today
export const SPAN_MAX = 92;
// figures nobody measured or read from a label: an estimate, recalled, from the web, or another person's typing
const UNSURE = { AI: 'estimate', AK: 'recalled', WB: 'from the web', UB: 'typed by another user' };
// a to-do or a habit that ticks itself from a watch could say what WHOOP saw
const WATCHED = ['steps', 'sleep', 'move', 'train', 'ready'];
const AUTO = {
  mob: 'Mobility or recovery routine',
  rehab: 'Rehab session',
  nocaf: 'No caffeine after 2 pm',
  protein: 'Hit your protein target',
  water: 'Hit your water target',
  weigh: 'Weigh in',
  close: 'Close out the day',
};

const n0 = v => (Number.isFinite(+v) ? +v : 0);
const r0 = v => Math.round(n0(v));
const r1 = v => Math.round(n0(v) * 10) / 10;
const list = v => (Array.isArray(v) ? v : []);
const text = (v, n = 120) => String(v ?? '').trim().slice(0, n);
const sum = (rows, f) => rows.reduce((s, x) => s + n0(f(x)), 0);

/** A day key moved by n days. @param {string} k @param {number} n */
export const addDays = (k, n) => new Date(Date.parse(k + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
/** The day it is where the person lives. Ember's first users are in Ireland, and the diary keeps no time zone. */
export const todayIn = (now, tz = 'Europe/Dublin') => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(now);

/** Thrown for a request the caller can put right; the words are shown to them. */
export class AskError extends Error {}

const realDay = k => typeof k === 'string' && DAY.test(k) && !Number.isNaN(Date.parse(k + 'T00:00:00Z')) && addDays(k, 0) === k;

/** The run of days asked for. @param {any} args @param {string} today @param {number} back days before today, when none is given */
export function spanOf(args, today, back) {
  const to = args.to ?? today,
    from = args.from ?? (realDay(to) ? addDays(to, -back) : '');
  if (!realDay(from) || !realDay(to)) throw new AskError('Dates are written YYYY-MM-DD.');
  if (to < from) throw new AskError('The first day must not be after the last.');
  if (addDays(from, SPAN_MAX) < to) throw new AskError(`Ask for ${SPAN_MAX} days at most.`);
  return { from, to };
}

const isWhoop = x => x.src === 'wh' || /whoop/i.test(String(x.via || ''));
const work = d => list(d.x).filter(x => x && !isWhoop(x));
const held = d => list(d.x).filter(x => x && isWhoop(x)).length;

function totals(d) {
  const e = list(d.e);
  return {
    kcal: r0(sum(e, x => x.k)),
    protein_g: r0(sum(e, x => x.p)),
    carbs_g: r0(sum(e, x => x.c)),
    fat_g: r0(sum(e, x => x.f)),
    fibre_g: r0(sum(e, x => x.fi)),
  };
}
function targets(p) {
  const t = p.t || {};
  return { kcal: r0(t.k), protein_g: r0(t.p), carbs_g: r0(t.c), fat_g: r0(t.f), water_ml: r0(t.w) };
}
// the app's own band around the target (zone in 01-core.js)
function onTarget(p, kcal) {
  const b = n0((p.t || {}).k),
    [lo, hi] = p.goal === 'gain' ? [0.95, 1.1] : p.goal === 'keep' ? [0.92, 1.08] : [0.9, 1.05];
  return b > 0 && kcal >= Math.round(b * lo) && kcal <= Math.round(b * hi);
}

const dayRow = (p, d) => {
  const t = totals(d);
  return {
    date: d.date,
    foods_logged: list(d.e).length,
    ...t,
    water_ml: r0(d.w),
    caffeine_mg: r0(sum(list(d.cf), c => c.mg)),
    on_calorie_target: list(d.e).length ? onTarget(p, t.kcal) : null,
  };
};
const blank = date => ({ date, e: [], w: 0, cf: [], x: [], tk: {} });
/** the days with food, averaged: a day with nothing logged is not a day of eating nothing */
function averages(rows) {
  const on = rows.filter(r => r.foods_logged > 0);
  if (!on.length) return null;
  const avg = k => r0(sum(on, r => r[k]) / on.length);
  return {
    days_logged: on.length,
    kcal: avg('kcal'),
    protein_g: avg('protein_g'),
    carbs_g: avg('carbs_g'),
    fat_g: avg('fat_g'),
    days_on_calorie_target: on.filter(r => r.on_calorie_target).length,
  };
}

function streak(p, today) {
  const hist = p.hist || {},
    own = k => !!hist[k] && n0(hist[k].n) > 0 && !hist[k].im,
    has = k => own(k) || !!(hist[k] && hist[k].z) || list(p.brks).some(b => b && k >= b.from && k <= b.to);
  let k = has(today) ? today : addDays(today, -1),
    n = 0;
  while (has(k) && n < 5000) {
    n++;
    k = addDays(k, -1);
  }
  const last = Object.keys(hist).filter(own).sort().pop() || null;
  return { days: n, longest: Math.max(n, r0(p.best)), logged_today: own(today), last_day_logged: last };
}
const levelOf = xp => {
  let l = 1;
  while (50 * l * (l + 1) <= xp) l++;
  return l;
};

function weight(p, from, to) {
  const all = list(p.wts)
      .filter(w => w && realDay(w.d) && n0(w.kg) > 0)
      .sort((a, b) => (a.d < b.d ? -1 : 1)),
    rows = all.filter(w => w.d >= from && w.d <= to).map(w => ({ date: w.d, kg: r1(w.kg) })),
    last = all.filter(w => w.d <= to).pop() || null;
  return {
    weigh_ins: rows,
    latest: last ? { date: last.d, kg: r1(last.kg) } : null,
    change_kg: rows.length > 1 ? r1(rows[rows.length - 1].kg - rows[0].kg) : null,
    goal: p.goal === 'gain' ? 'gain' : p.goal === 'keep' ? 'keep' : 'lose',
    goal_kg: n0(p.goalKg) > 0 ? r1(p.goalKg) : null,
  };
}

function todos(p, d) {
  const g = p.t || {},
    did = {
      mob: list(d.x).some(x => x.tr === 'mob'),
      rehab: list(d.x).some(x => x.tr === 'rehab'),
      protein: n0(g.p) > 0 && sum(list(d.e), x => x.p) >= g.p * 0.95,
      water: n0(g.w) > 0 && n0(d.w) >= g.w,
      weigh: list(p.wts).some(w => w && w.d === d.date),
      close: !!d.done,
      // only the app knows the hour each drink was had where the person is, so this one is read from its own tick
      nocaf: !!(d.tk || {})['r:nocaf'],
    };
  return list(p.tasks)
    .filter(x => x && (x.auto ? AUTO[x.auto] : x.t))
    .map(x => ({ task: x.auto ? AUTO[x.auto] : text(x.t, 60), done: x.auto ? !!did[x.auto] : !!(d.tk || {})[x.id] }));
}
function habits(p, from, to) {
  return list(p.habits)
    .filter(h => h && h.id && h.n && !WATCHED.includes(h.auto) && !(h.to && h.to < from) && !(h.from && h.from > to))
    .map(h => {
      const done = list((p.hbd || {})[h.id]).filter(k => realDay(k) && k >= from && k <= to);
      return {
        habit: text(h.n, 80),
        weekdays: list(h.days).length ? list(h.days).map(i => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]).filter(Boolean) : 'every day',
        ...(h.k === 'wk' ? { times_a_week: r0(h.x) } : {}),
        days_done: done.sort(),
      };
    });
}

const food = e => ({
  food: text(e.n),
  ...(e.b ? { brand: text(e.b, 60) } : {}),
  amount: text(e.u, 60),
  kcal: r0(e.k),
  protein_g: r1(e.p),
  carbs_g: r1(e.c),
  fat_g: r1(e.f),
  ...(UNSURE[e.src] ? { figures: UNSURE[e.src] } : {}),
});
const exercise = (d, x) => ({
  date: d.date,
  name: text(x.n, 80),
  ...(x.min ? { minutes: r0(x.min) } : {}),
  ...(x.km ? { km: r1(x.km) } : {}),
  ...(x.k ? { kcal_estimate: r0(x.k) } : {}),
});
const LEFT_OUT = 'WHOOP does not let its figures be passed on, so these sessions are only counted. Ask WHOOP or Apple Health for them.';

const DATES = back => ({
  type: 'object',
  properties: {
    from: { type: 'string', description: `First day, YYYY-MM-DD. ${back} days before the last day if left out.` },
    to: { type: 'string', description: 'Last day, YYYY-MM-DD. Today if left out.' },
  },
  additionalProperties: false,
});
const look = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

/** name, title, description, inputSchema; span the days it needs; make the answer */
const TOOLS = [
  {
    name: 'get_summary',
    title: 'Ember today at a glance',
    description:
      "The person's Ember day in one answer, for a dashboard: today's calories, protein, carbs, fat and water against target, to-dos, the logging streak and level, the last seven days on average, and the latest weight. Start here. If last_day_logged is some days ago, the diary is behind: say so and do not read the zeros as eating nothing.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    span: (_, today) => ({ from: addDays(today, -LEAD), to: today }),
    make({ profile: p, days }, { from, to }) {
      const d = days.find(x => x.date === to) || blank(to),
        got = dayRow(p, d),
        aim = targets(p),
        week = days.filter(x => x.date > addDays(to, -7)).map(x => dayRow(p, x));
      return {
        today: {
          ...got,
          kcal_left: aim.kcal ? aim.kcal - got.kcal : null,
          protein_left_g: aim.protein_g ? Math.max(0, aim.protein_g - got.protein_g) : null,
        },
        targets: aim,
        to_dos: todos(p, d),
        streak: streak(p, to),
        level: { level: levelOf(n0(p.xp)), xp: r0(p.xp) },
        last_7_days_average: averages(week),
        weight: (({ weigh_ins, ...w }) => w)(weight(p, from, to)),
      };
    },
  },
  {
    name: 'get_day',
    title: 'One day of the diary',
    description:
      'One day in full: every food by meal with its amount, calories and macros, totals against target, water, caffeine and to-dos. A food carrying "figures" is not from a food table or a label, so call it an estimate.',
    inputSchema: {
      type: 'object',
      properties: { date: { type: 'string', description: 'The day, YYYY-MM-DD. Today if left out.' } },
      additionalProperties: false,
    },
    span: (args, today) => spanOf({ from: args.date ?? today, to: args.date ?? today }, today, 0),
    make({ profile: p, days }, { to }) {
      const d = days.find(x => x.date === to) || blank(to),
        meals = {};
      for (const e of list(d.e)) if (e) (meals[MEALS[e.m] || 'other'] ??= []).push(food(e));
      return { ...dayRow(p, d), targets: targets(p), meals, to_dos: todos(p, d) };
    },
  },
  {
    name: 'get_nutrition',
    title: 'Food and water by day',
    description: `A row for each day that has a diary: calories, protein, carbs, fat, fibre, water and caffeine, whether the day was on its calorie target, and the average of the days logged. Up to ${SPAN_MAX} days. A day with no row, or with foods_logged 0, was not logged.`,
    inputSchema: DATES(13),
    span: (args, today) => spanOf(args, today, 13),
    make({ profile: p, days }) {
      const rows = days.map(d => dayRow(p, d));
      return { targets: targets(p), average_of_logged_days: averages(rows), days: rows };
    },
  },
  {
    name: 'get_weight',
    title: 'Weigh-ins',
    description: 'Weigh-ins in kilograms between two days, the change across them, the latest weight and the goal.',
    inputSchema: DATES(89),
    span: (args, today) => spanOf(args, today, 89),
    make: ({ profile: p }, { from, to }) => weight(p, from, to),
  },
  {
    name: 'get_training',
    title: 'Training done in Ember',
    description:
      'Workouts finished in Ember (time, sets, volume, records, effort) and other exercise logged by hand or read from a phone. Sessions recorded by WHOOP are counted but not described.',
    inputSchema: DATES(27),
    span: (args, today) => spanOf(args, today, 27),
    make({ days, sess }) {
      const gone = sum(days, held);
      return {
        sessions: list(sess).map(s => ({
          date: s.d,
          name: text(s.n, 80),
          kind: s.kind === 'rehab' ? 'rehab' : 'training',
          minutes: r0(s.dur),
          sets: r0(s.sets),
          volume_kg: r0(s.vol),
          records: r0(s.prs),
          ...(s.rpe && !s.rn ? { effort_out_of_10: r0(s.rpe) } : {}),
        })),
        // a session done in Ember is on the day as well (tr): told once, above
        other_exercise: days.flatMap(d => work(d).filter(x => x.tr !== 'train' && x.tr !== 'rehab').map(x => exercise(d, x))),
        whoop_sessions_left_out: gone,
        ...(gone ? { note: LEFT_OUT } : {}),
      };
    },
  },
  {
    name: 'get_habits',
    title: 'Habits',
    description:
      "The person's own habits in Ember and the days each was done. A habit that ticks itself from a watch (steps, sleep, active minutes, workouts) is not listed.",
    inputSchema: DATES(27),
    span: (args, today) => spanOf(args, today, 27),
    make: ({ profile: p }, { from, to }) => ({ habits: habits(p, from, to) }),
  },
];

export const toolList = () =>
  TOOLS.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema, annotations: { title, ...look } }));
export const toolNamed = name => TOOLS.find(t => t.name === name) || null;

/** The answer to one tool. @param {any} tool @param {any} args @param {string} today @param {(from: string, to: string) => Promise<any>} read */
export async function runTool(tool, args, today, read) {
  const known = tool.inputSchema.properties;
  for (const k of Object.keys(args)) if (!Object.hasOwn(known, k)) throw new AskError(`There is no "${text(k, 40)}" to set here.`);
  const span = tool.span(args, today),
    data = await read(span.from, span.to);
  if (!data || !data.profile) throw new AskError('This Ember account has no diary yet.');
  return { from: span.from, to: span.to, ...tool.make({ profile: data.profile, days: list(data.days), sess: list(data.sess) }, span) };
}
