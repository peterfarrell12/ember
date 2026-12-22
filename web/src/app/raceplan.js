// @ts-check
/* A programme that ends on race day, made by rules from the race itself: how many weeks there are, the format's run
   and stations, and three or four sessions a week. No Ember AI and nothing estimated. It is an ordinary programme in
   blocks, so everything that reads one works, and it carries the day of the race (`race`), which its blocks are
   counted back from: the last week is always the seven days that end on race day, whenever it is started.
   The sessions are general guidance, written by hand. */
import { raceFormat, simRows } from './race.js';

/* fewer weeks than this and there is nothing to build; more, and it is too early for a plan with an end */
export const PLAN_MIN = 3,
  PLAN_MAX = 20;
const DAY_MS = 864e5;
const at = d => Date.parse(d + 'T12:00:00Z');
const shift = (d, n) => new Date(at(d) + n * DAY_MS).toISOString().slice(0, 10);
const gap = (a, b) => Math.round((at(b) - at(a)) / DAY_MS);

/** The weeks from a day up to the race, the last one ending on race day. @param {string} race @param {string} today */
export const planWeeks = (race, today) => Math.max(0, Math.ceil((gap(today, race) + 1) / 7));
/** Whether there is time for a programme that ends on race day, and not too much of it. */
export const planFits = (race, today) => {
  const w = planWeeks(race, today);
  return w >= PLAN_MIN && w <= PLAN_MAX;
};
/**
 * How the weeks are shared out: a base, a build, a sharpener and race week. The shorter the time the more the base
 * gives way, because what is nearest the race matters most.
 * @param {number} weeks @returns {{ k: string, weeks: number }[]}
 */
export function planSplit(weeks) {
  const sharp = weeks >= 9 ? 2 : 1,
    rest = weeks - 1 - sharp,
    base = rest >= 4 ? Math.ceil(rest / 2) : 0;
  return [
    { k: 'base', weeks: base },
    { k: 'build', weeks: rest - base },
    { k: 'sharp', weeks: sharp },
    { k: 'race', weeks: 1 },
  ].filter(b => b.weeks > 0);
}
export const PLAN_BLOCKS = {
  base: { n: 'Base', about: 'Strength, easy running and the stations at half distance.' },
  build: { n: 'Build', about: 'Heavier sleds, runs at race pace and half the race against the clock.' },
  sharp: { n: 'Sharpen', about: 'Less of everything, at race speed.' },
  race: { n: 'Race week', about: 'Two short sessions, then race day.' },
};

const row = (ex, sets, reps, rest, note = '', rw = 0) => ({
  ex,
  sets,
  reps: String(reps),
  rest,
  ...(note ? { note } : {}),
  ...(rw ? { rw: 1 } : {}),
});
const day = (n, focus, items) => ({ n, focus, items });

/**
 * The sessions of one block.
 * @param {string} k @param {any} f the format @param {number} days 3 or 4 a week
 */
function blockDays(k, f, days) {
  const last = f.st[f.st.length - 1].ex,
    // the station that ends the race, or its thrusters: legs and lungs, at race weight
    legs = f.st.some(s => s.ex === 'wallball') ? 'wallball' : 'thruster',
    run = f.run + ' m',
    pull = row('pullup', 3, '6-8', 120, 'Use a band or a pulldown if you need to'),
    three = days < 4;
  if (k === 'base')
    return [
      day('Strength and sleds', 'Legs, then the sled at race weight', [
        row('trapdl', 4, '6', 150),
        row('split', 3, '8', 90),
        ...(three ? [pull] : []),
        row('sledpush', 4, '25 m', 90, 'Short steps, no stopping', 1),
        row('sledpull', 4, '25 m', 90, '', 1),
        row('farmer', 3, '50 m', 60, '', 1),
      ]),
      day('Easy running', 'Time on your feet, at a pace you could chat at', [
        row('easyrun', 1, '35 min', 0, 'Add five minutes a week if it feels easy'),
        row('strides', 4, '80 m', 60),
        row('copen', 3, '20 s', 30),
      ]),
      ...(three
        ? []
        : [
            day('Upper and ergs', 'Pulling strength, then steady ergs', [
              pull,
              row('dbbench', 3, '8', 90),
              row('skierg', 4, '500 m', 75, 'Even splits'),
              row('rowerg', 4, '500 m', 75, 'Even splits'),
              row('plank', 3, '40 s', 30),
            ]),
          ]),
      day('Stations', 'The first half of the race at half distance, every split timed', halfRace(f)),
    ];
  if (k === 'build')
    return [
      day('Strength and sleds', 'Heavier, with fewer reps', [
        row('trapdl', 4, '4', 180),
        row('split', 3, '6', 90),
        ...(three ? [pull] : []),
        row('sledpush', 5, '25 m', 90, 'Race weight, or a little over', 1),
        row('sledpull', 5, '25 m', 90, 'Race weight, or a little over', 1),
        row('farmer', 3, '100 m', 75, '', 1),
      ]),
      day('Race pace', 'Runs at the pace you want on the day', [
        row('run', 6, run, 90, 'The same time for all six'),
        row(legs, 3, legs === 'wallball' ? '25' : '20', 60, 'Straight in, breathing hard', 1),
      ]),
      ...(three
        ? []
        : [
            day('Upper and ergs', 'Pulling strength, then longer ergs', [
              pull,
              row('skierg', 3, '1000 m', 120),
              row('rowerg', 3, '1000 m', 120),
              row('bbj', 4, '20 m', 60, 'One rhythm, no rushing'),
            ]),
          ]),
      day('Half the race', 'The first four runs and stations, every split timed', simRows(f.k, 'first')),
    ];
  if (k === 'sharp')
    return [
      day('Light and quick', 'Keep the strength, lose the soreness', [
        row('trapdl', 3, '3', 150, 'Fast off the floor, nothing near a limit'),
        row('sledpush', 3, '25 m', 90, '', 1),
        row('sledpull', 3, '25 m', 90, '', 1),
      ]),
      day('Race pace', 'Fewer runs, the same speed', [
        row('run', 4, run, 120, 'Exactly the pace you want on the day'),
        row('skierg', 2, '500 m', 90),
      ]),
      ...(three
        ? []
        : [
            day('Stations', 'A little of each, never to a stop', [
              row('sandlunge', 3, '25 m', 60, '', 1),
              row('bbj', 3, '20 m', 60),
              row('farmer', 2, '100 m', 60, '', 1),
              ...(last === 'sandlunge' || last === 'farmer' ? [] : [row(legs, 3, '15', 60, '', 1)]),
            ]),
          ]),
      day('The whole race, halved', 'Every run and station at half distance, every split timed', simRows(f.k, 'half')),
    ];
  return [
    day('Easy', 'Early in the week', [row('easyrun', 1, '20 min', 0), row('strides', 4, '80 m', 60)]),
    day('Opener', 'Two or three days before the race', [
      row('run', 3, '400 m', 120, 'Race pace, and stop there'),
      row('skierg', 2, '250 m', 60),
      row(legs, 2, '10', 60, 'Race weight, to feel it once', 1),
    ]),
  ];
}
/* the first four runs and stations, each cut in half */
function halfRace(f) {
  const rows = simRows(f.k, 'half').slice(0, 8);
  delete rows[7].ss;
  return rows;
}

/**
 * The programme for a race, or null when there is no format or the time does not suit.
 * @param {any} race @param {string} today @param {number} [days] sessions a week, 3 or 4
 */
export function racePlanMake(race, today, days = 4) {
  const f = race && raceFormat(race.f);
  if (!f || !planFits(race.d, today)) return null;
  const blocks = planSplit(planWeeks(race.d, today)).map(b => ({
    n: PLAN_BLOCKS[b.k].n,
    weeks: b.weeks,
    days: blockDays(b.k, f, days),
  }));
  return {
    n: race.n ? 'To race day: ' + race.n : 'To race day',
    about: 'Counts back from the race: the last week ends on the day.',
    tag: 'Hybrid race',
    race: race.d,
    blocks,
    bi: 0,
    weeks: blocks[0].weeks,
    days: blocks[0].days,
  };
}
/**
 * The day a programme counts as started. One made for a race is counted back from it, so its last week ends on race
 * day even when it is accepted a few days late; any other starts today.
 * @param {any} p @param {string} today
 */
export function progStart(p, today) {
  if (!p || !/^\d{4}-\d\d-\d\d$/.test(p.race || '') || p.race < today || !Array.isArray(p.blocks)) return today;
  const weeks = p.blocks.reduce((a, b) => a + (Number(b.weeks) || 0), 0),
    from = weeks ? shift(p.race, 1 - weeks * 7) : today;
  return from < today ? from : today;
}
/** The blocks with the days each runs from and to, for the sheet that offers it. */
export function planDates(p, today) {
  let d = progStart(p, today);
  return p.blocks.map(b => {
    const from = d,
      to = shift(d, b.weeks * 7 - 1);
    d = shift(to, 1);
    return { n: b.n, weeks: b.weeks, from: from < today ? today : from, to, sessions: b.days.length };
  });
}
