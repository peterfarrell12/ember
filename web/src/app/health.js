// @ts-check
// Apple Health, on the iPhone. Ember reads steps, active energy, sleep, weight, resting heart rate,
// heart-rate variability and workouts, and (only if the person switches it on) saves the calories and water
// they log and their weigh-ins. Because a Garmin, a WHOOP, an Oura ring and Strava can all write into Apple
// Health, this one connection covers most devices on an iPhone.
//
// Everything here stays on the phone until the app merges it into the person's own diary, exactly as an
// imported file would be. Nothing is sent anywhere by this module.
//
// The plugin is @capgo/capacitor-health. Two things about it shape this file:
//  - It cannot remove a sample once saved. So Ember never saves a running total: a day's calories and water
//    are saved once, when the day is over, and a weigh-in once for its day.
//  - On the iPhone it saves energy, water and weight, but not protein, carbohydrate or fat.
import { isNative } from './native.js';

/** Ember's own bundle id: what Ember saved to Apple Health comes back with this source, and is skipped. */
export const OWN_SOURCE = 'ie.ember.app';
export const HEALTH_READ = [
  'steps',
  'calories',
  'weight',
  'sleep',
  'restingHeartRate',
  'heartRateVariability',
  'workouts',
];
export const HEALTH_WRITE = ['dietaryEnergyConsumed', 'dietaryWater', 'weight'];

const two = n => String(n).padStart(2, '0');
/** The local calendar day of a moment, as YYYY-MM-DD. */
export const dayOf = when => {
  const d = new Date(when);
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
};
const at = (key, h, m = 0) => {
  const [y, mo, d] = key.split('-').map(Number);
  return new Date(y, mo - 1, d, h, m, 0);
};

const ASLEEP = new Set(['asleep', 'rem', 'deep', 'light']);
const STAGED = new Set(['rem', 'deep', 'light']);
/**
 * Minutes asleep for each day, from Apple Health's sleep records. A night belongs to the day it ends on:
 * anything that ends after 6 in the evening counts towards the next day. Time in bed and time awake do not
 * count. A watch and a phone often both record the same night, and adding them would count it twice, so
 * one source is used for each day: the one that recorded sleep stages if there is one (a watch or a ring),
 * and of those the one with the most sleep. Within a source, overlapping stretches are counted once.
 * @param {{ startDate: string, endDate: string, sleepState?: string, sourceId?: string, stages?: { startDate: string, endDate: string, stage: string }[] }[]} samples
 * @returns {Record<string, number>}
 */
export function sleepByDay(samples) {
  /** @type {Record<string, Record<string, { spans: [number, number][], staged: boolean }>>} */
  const days = {};
  const add = (from, to, state, source) => {
    const a = Date.parse(from),
      b = Date.parse(to);
    if (!ASLEEP.has(String(state)) || !(b > a) || b - a > 20 * 3600e3) return;
    const day = (days[dayOf(b + 6 * 3600e3)] = days[dayOf(b + 6 * 3600e3)] || {}),
      src = (day[source] = day[source] || { spans: [], staged: false });
    src.spans.push([a, b]);
    if (STAGED.has(String(state))) src.staged = true;
  };
  for (const s of samples || []) {
    if (!s) continue;
    const source = s.sourceId || '';
    if (Array.isArray(s.stages) && s.stages.length)
      for (const st of s.stages) add(st.startDate, st.endDate, st.stage, source);
    else add(s.startDate, s.endDate, s.sleepState, source);
  }
  const minutes = spans => {
    spans.sort((x, y) => x[0] - y[0]);
    let total = 0,
      end = 0;
    for (const [a, b] of spans) {
      if (b <= end) continue;
      total += b - Math.max(a, end);
      end = b;
    }
    return Math.round(total / 60000);
  };
  /** @type {Record<string, number>} */
  const out = {};
  for (const [day, sources] of Object.entries(days)) {
    const all = Object.values(sources).map(x => ({ staged: x.staged, min: minutes(x.spans) })),
      pool = all.some(x => x.staged) ? all.filter(x => x.staged) : all;
    out[day] = Math.max(...pool.map(x => x.min));
  }
  return out;
}

const NAMES = {
  running: 'Run',
  walking: 'Walk',
  cycling: 'Cycle',
  swimming: 'Swim',
  hiking: 'Hike',
  rowing: 'Row',
  yoga: 'Yoga',
  pilates: 'Pilates',
  weightlifting: 'Weights',
  traditionalStrengthTraining: 'Weights',
  functionalStrengthTraining: 'Strength training',
  strengthTraining: 'Strength training',
  highIntensityIntervalTraining: 'Interval training',
  crossTraining: 'Cross training',
  elliptical: 'Cross trainer',
  stairClimbing: 'Stair climber',
  soccer: 'Football',
  rugby: 'Rugby',
  gaelicFootball: 'Gaelic football',
  hurling: 'Hurling',
  golf: 'Golf',
  tennis: 'Tennis',
  paddleSports: 'Padel',
  dance: 'Dance',
  boxing: 'Boxing',
  other: 'Workout',
};
/** A workout type from Apple Health as words: "highIntensityIntervalTraining" is "Interval training". */
export const workoutName = type =>
  NAMES[type] ||
  String(type || 'Workout')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, c => c.toUpperCase())
    .replace(/ (.)/g, (m, c) => ' ' + c.toLowerCase());

const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/**
 * @param {any} [plugin] the Health plugin; passed in by the tests
 */
export function appleHealth(plugin) {
  let hk = plugin || null;
  // Loads the phone's plugin into `hk`. It must not RETURN the plugin: an async function that returns one
  // makes the promise ask the plugin for a method called "then", and the call never finishes.
  // (The browser test puts a stand-in at globalThis.EMBER_HEALTH_STUB; nothing else sets it.)
  const load = async () => {
    if (!hk) hk = /** @type {any} */ (globalThis).EMBER_HEALTH_STUB || (await import('@capgo/capacitor-health')).Health;
  };
  /** one question to Apple Health; a kind the person has not allowed simply gives nothing */
  const ask = async (what, call) => {
    try {
      return (await call()) || {};
    } catch (e) {
      return { failed: what };
    }
  };
  return {
    /** True on an iPhone that has Apple Health. */
    async available() {
      if (!plugin && !isNative() && !(/** @type {any} */ (globalThis).EMBER_HEALTH_STUB)) return false;
      try {
        await load();
        const a = await hk.isAvailable();
        return !!(a && a.available && (!a.platform || a.platform === 'ios'));
      } catch (e) {
        return false;
      }
    },
    /**
     * Ask Apple Health for permission. The phone shows its own sheet, where each kind of data is the
     * person's to allow or not. Apple never says which kinds were refused for reading, so only what may be
     * saved is reported.
     * @param {boolean} write also ask to save calories, water and weigh-ins
     * @returns {Promise<{ canWrite: string[] }>}
     */
    async connect(write) {
      await load();
      const s = await hk.requestAuthorization({ read: HEALTH_READ, write: write ? HEALTH_WRITE : [] });
      return { canWrite: (s && s.writeAuthorized) || [] };
    },
    /**
     * Everything Ember reads, for the days from `start` to `end` (YYYY-MM-DD, the person's own calendar).
     * @returns {Promise<{ days: { date: string, steps?: number, activeKcal?: number, sleepHours?: number, hrvMs?: number, restingHr?: number, weightKg?: number }[],
     *   workouts: { date: string, name: string, minutes: number, kcal: number, km: number }[], missing: string[] }>}
     */
    async read(start, end) {
      await load();
      const from = at(start, 0).toISOString(),
        to = at(end, 23, 59).toISOString(),
        range = { startDate: from, endDate: to };
      /** @type {Record<string, any>} */
      const days = {};
      const day = key => (key >= start && key <= end ? days[key] || (days[key] = { date: key }) : null);
      const missing = [];
      const note = r => (r.failed ? (missing.push(r.failed), {}) : r);
      const perDay = async (dataType, aggregation, field, round) => {
        const r = note(
          await ask(dataType, () => hk.queryAggregated({ dataType, ...range, bucket: 'day', aggregation })),
        );
        for (const s of r.samples || []) {
          const d = day(dayOf(s.startDate));
          if (d && s.value > 0) d[field] = round ? Math.round(s.value) : s.value;
        }
      };
      await perDay('steps', 'sum', 'steps', true);
      await perDay('calories', 'sum', 'activeKcal', true);
      await perDay('restingHeartRate', 'average', 'restingHr', true);
      // heart-rate variability has no daily figure from the plugin: the day's readings are averaged here
      const hrv = note(
        await ask('heartRateVariability', () =>
          hk.readSamples({ dataType: 'heartRateVariability', ...range, limit: 2000 }),
        ),
      );
      /** @type {Record<string, number[]>} */
      const byDay = {};
      for (const s of hrv.samples || [])
        if (s.value > 0) (byDay[dayOf(s.startDate)] = byDay[dayOf(s.startDate)] || []).push(s.value);
      for (const [k, list] of Object.entries(byDay)) {
        const d = day(k);
        if (d) d.hrvMs = Math.round(mean(list));
      }
      // a night that ends on the first day began the evening before
      const sleep = note(
        await ask('sleep', () =>
          hk.readSamples({ dataType: 'sleep', startDate: at(start, -12).toISOString(), endDate: to, limit: 5000 }),
        ),
      );
      for (const [k, minutes] of Object.entries(sleepByDay(sleep.samples || []))) {
        const d = day(k);
        if (d && minutes >= 30) d.sleepHours = Math.round(minutes / 6) / 10;
      }
      // weigh-ins from scales and other apps; what Ember saved itself is left out. The latest of a day wins.
      const wt = note(
        await ask('weight', () => hk.readSamples({ dataType: 'weight', ...range, limit: 1000, ascending: true })),
      );
      for (const s of wt.samples || []) {
        if (s.sourceId === OWN_SOURCE || !(s.value > 0)) continue;
        const d = day(dayOf(s.startDate));
        if (d) d.weightKg = Math.round(s.value * 10) / 10;
      }
      const wk = note(await ask('workouts', () => hk.queryWorkouts({ ...range, limit: 200 })));
      const workouts = (wk.workouts || [])
        .filter(w => w && w.sourceId !== OWN_SOURCE && w.duration >= 60)
        .map(w => ({
          date: dayOf(w.startDate),
          name: workoutName(w.workoutType),
          minutes: Math.round(w.duration / 60),
          kcal: Math.round(w.totalEnergyBurned || 0),
          km: Math.round((w.totalDistance || 0) / 100) / 10,
        }))
        .filter(w => w.date >= start && w.date <= end);
      return { days: Object.values(days).sort((a, b) => (a.date < b.date ? -1 : 1)), workouts, missing };
    },
    /** Save a weigh-in. */
    async saveWeight(kg, when) {
      await load();
      await hk.saveSample({ dataType: 'weight', value: kg, unit: 'kilogram', startDate: new Date(when).toISOString() });
    },
    /**
     * Save one finished day's calories and water, at midday of that day. Called once for a day: there is no
     * way to take a saved figure back.
     * @param {string} date YYYY-MM-DD
     * @param {{ kcal?: number, waterMl?: number }} totals
     */
    async saveDay(date, totals) {
      await load();
      const when = at(date, 12).toISOString();
      if (totals.kcal > 0)
        await hk.saveSample({
          dataType: 'dietaryEnergyConsumed',
          value: Math.round(totals.kcal),
          unit: 'kilocalorie',
          startDate: when,
          endDate: when,
        });
      if (totals.waterMl > 0)
        await hk.saveSample({
          dataType: 'dietaryWater',
          value: Math.round(totals.waterMl) / 1000,
          unit: 'liter',
          startDate: when,
          endDate: when,
        });
    },
  };
}
