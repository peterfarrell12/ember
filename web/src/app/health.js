// @ts-check
// Apple Health on the iPhone, and Health Connect on an Android phone. Ember reads steps, active energy,
// sleep, weight, resting heart rate, heart-rate variability and workouts, and (only if the person switches it
// on) saves the calories and water they log and their weigh-ins. Because a Garmin, a WHOOP, an Oura ring, a
// Samsung or Pixel watch and Strava can all write into the phone's health store, this one connection covers
// most devices on either phone.
//
// Everything here stays on the phone until the app merges it into the person's own diary, exactly as an
// imported file would be. Nothing is sent anywhere by this module.
//
// The plugin is @capgo/capacitor-health. Two things about it shape this file:
//  - It cannot remove a sample once saved. So Ember never saves a running total: a day's calories and water
//    are saved once, when the day is over, and a weigh-in once for its day.
//  - On the iPhone it saves energy, water and weight, but not protein, carbohydrate or fat.
//  - One set of calls works on both phones. Where Health Connect differs: heart-rate variability is RMSSD
//    there (SDNN in Apple Health), so a day read from it says so (`hrvRmssd`); a record names the app that
//    wrote it by its package name ("com.garmin.android.apps.connectmobile"); and Health Connect may need
//    installing or updating from the Play Store before it can be used (`status`).
import { isNative } from './native.js';

/** Ember's own app id, on both phones: what Ember saved comes back with this source, and is skipped. */
export const OWN_SOURCE = 'ie.ember.app';
export const HEALTH_READ = [
  'steps',
  'calories',
  'weight',
  'sleep',
  'restingHeartRate',
  'heartRateVariability',
  'workouts',
  'heartRate', // only ever read for the minutes of a workout: its average and its highest
];
/** Goes up when HEALTH_READ gains a kind, so a phone connected before then is asked once about the new one. */
export const HEALTH_READ_V = 2;
export const HEALTH_WRITE = ['dietaryEnergyConsumed', 'dietaryWater', 'weight'];
/** Health Connect adds up a workout's distance and energy from their own records, which need reading too. */
export const HEALTH_READ_ANDROID = [...HEALTH_READ, 'distance'];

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
  return Object.fromEntries(Object.entries(sleepNights(samples)).map(([day, n]) => [day, n.minutes]));
}
/**
 * The same, with the night in stages where the chosen source recorded them: minutes light, deep, REM and
 * awake, in that order.
 * @param {Parameters<typeof sleepByDay>[0]} samples
 * @returns {Record<string, { minutes: number, stages?: [number, number, number, number] }>}
 */
export function sleepNights(samples) {
  /** @type {Record<string, Record<string, { spans: [number, number][], staged: boolean, by: Record<string, [number, number][]> }>>} */
  const days = {};
  const add = (from, to, state, source) => {
    const a = Date.parse(from),
      b = Date.parse(to),
      st = String(state);
    if (!(ASLEEP.has(st) || st === 'awake') || !(b > a) || b - a > 20 * 3600e3) return;
    const day = (days[dayOf(b + 6 * 3600e3)] = days[dayOf(b + 6 * 3600e3)] || {}),
      src = (day[source] = day[source] || { spans: [], staged: false, by: {} });
    (src.by[st] = src.by[st] || []).push([a, b]);
    if (!ASLEEP.has(st)) return; // time awake is kept for the stages, and never counted as sleep
    src.spans.push([a, b]);
    if (STAGED.has(st)) src.staged = true;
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
  /** @type {Record<string, { minutes: number, stages?: [number, number, number, number] }>} */
  const out = {};
  for (const [day, sources] of Object.entries(days)) {
    const all = Object.values(sources)
        .map(x => ({ ...x, min: minutes(x.spans) }))
        .filter(x => x.min > 0),
      pool = all.some(x => x.staged) ? all.filter(x => x.staged) : all;
    if (!pool.length) continue;
    const best = pool.reduce((a, b) => (b.min > a.min ? b : a)),
      of = st => minutes(best.by[st] || []);
    out[day] = {
      minutes: best.min,
      ...(best.staged
        ? {
            stages: /** @type {[number, number, number, number]} */ ([of('light'), of('deep'), of('rem'), of('awake')]),
          }
        : {}),
    };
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
  stairClimbingMachine: 'Stair climber',
  runningTreadmill: 'Treadmill run',
  bikingStationary: 'Exercise bike',
  rowingMachine: 'Rowing machine',
  swimmingPool: 'Pool swim',
  swimmingOpenWater: 'Open water swim',
  dancing: 'Dance',
  bootCamp: 'Boot camp',
  exerciseClass: 'Exercise class',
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
/** A workout type from the phone's health store as words: "highIntensityIntervalTraining" is "Interval training". */
export const workoutName = type =>
  NAMES[type] ||
  String(type || 'Workout')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, c => c.toUpperCase())
    .replace(/ (.)/g, (m, c) => ' ' + c.toLowerCase());

const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** @type {[RegExp, string][]} */
const MAKERS = [
  [/whoop/i, 'WHOOP'],
  [/garmin/i, 'Garmin'],
  [/strava/i, 'Strava'],
  [/oura/i, 'Oura'],
  [/polar/i, 'Polar'],
  [/fitbit/i, 'Fitbit'],
  [/suunto/i, 'Suunto'],
  [/coros/i, 'COROS'],
  [/zwift/i, 'Zwift'],
  [/peloton/i, 'Peloton'],
  [/runna/i, 'Runna'],
  [/withings/i, 'Withings'],
  // Health Connect: a watch's own name first, so a Pixel or Galaxy watch is never taken for an Apple Watch
  [/pixel watch/i, 'Pixel Watch'],
  [/galaxy watch|sm-r\d/i, 'Galaxy Watch'],
  [/shealth|samsung/i, 'Samsung Health'],
  [/apps\.fitness|google fit/i, 'Google Fit'],
  [/watch/i, 'Apple Watch'],
  [/iphone/i, 'iPhone'],
];
/**
 * Who recorded something, as a short name: "WHOOP", "Garmin", "Apple Watch", "Samsung Health". Apple Health
 * gives the app's or device's own name ("Connect", "Peter's Apple Watch") and its identifier; Health Connect
 * gives the device ("Google Pixel 8") where it knows it, and otherwise the app's package name, which is
 * never shown as it is.
 */
export function recordedBy(sourceName, sourceId) {
  const both = String(sourceName || '') + ' ' + String(sourceId || '');
  const hit = MAKERS.find(m => m[0].test(both));
  if (hit) return hit[1];
  const name = String(sourceName || '').trim();
  if (/^[a-z][\w]*(\.[\w]+)+$/i.test(name)) return ''; // a package name: "com.example.app" says nothing to a person
  return name
    .replace(/[^\p{L}\p{N} .&'-]/gu, '')
    .trim()
    .slice(0, 20);
}
const clock = when => {
  const d = new Date(when);
  return Number.isFinite(d.getTime()) ? two(d.getHours()) + ':' + two(d.getMinutes()) : '';
};

/**
 * @param {any} [plugin] the Health plugin; passed in by the tests
 */
export function appleHealth(plugin) {
  let hk = plugin || null,
    plat = '';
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
  /** which phone's store this is: 'ios' or 'android' */
  const platform = async () => {
    if (!plat) {
      await load();
      const a = (await hk.isAvailable().catch(() => null)) || {};
      plat = a.platform === 'android' ? 'android' : 'ios';
    }
    return plat;
  };
  return {
    /**
     * Where this phone stands: 'ok' when the health store can be used, 'install' when it is an Android phone
     * whose Health Connect needs installing or updating from the Play Store first, 'none' when there is none.
     * @returns {Promise<'ok' | 'install' | 'none'>}
     */
    async status() {
      if (!plugin && !isNative() && !(/** @type {any} */ (globalThis).EMBER_HEALTH_STUB)) return 'none';
      try {
        await load();
        const a = (await hk.isAvailable()) || {};
        plat = a.platform === 'android' ? 'android' : a.platform === 'ios' || !a.platform ? 'ios' : '';
        if (!plat) return 'none';
        if (a.available) return 'ok';
        return plat === 'android' && /update|install/i.test(String(a.reason || '')) ? 'install' : 'none';
      } catch (e) {
        return 'none';
      }
    },
    /** True on a phone whose health store can be used now. */
    async available() {
      return (await this.status()) === 'ok';
    },
    /** 'ios' or 'android'. */
    platform,
    /** Health Connect's own settings (Android only), where the person changes what Ember may read, or installs it. */
    async openSettings() {
      await load();
      if (hk.openHealthConnectSettings) await hk.openHealthConnectSettings();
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
      const read = (await platform()) === 'android' ? HEALTH_READ_ANDROID : HEALTH_READ;
      const s = await hk.requestAuthorization({ read, write: write ? HEALTH_WRITE : [] });
      return { canWrite: (s && s.writeAuthorized) || [] };
    },
    /**
     * Everything Ember reads, for the days from `start` to `end` (YYYY-MM-DD, the person's own calendar).
     * @returns {Promise<{ days: { date: string, steps?: number, activeKcal?: number, sleepHours?: number, stages?: number[], hrvMs?: number, hrvRmssd?: boolean, restingHr?: number, weightKg?: number }[],
     *   workouts: { date: string, name: string, minutes: number, kcal: number, km: number, start: string, by: string, id: string, avgHr?: number, maxHr?: number }[], missing: string[] }>}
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
      for (const [k, night] of Object.entries(sleepNights(sleep.samples || []))) {
        const d = day(k);
        if (!d || night.minutes < 30) continue;
        d.sleepHours = Math.round(night.minutes / 6) / 10;
        if (night.stages) d.stages = night.stages;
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
      const found = (wk.workouts || [])
        // a session trained with Ember on the watch is saved to Apple Health by the watch app; it is in the diary
        // already, so it is not read back as a second workout
        .filter(
          w =>
            w &&
            w.sourceId !== OWN_SOURCE &&
            !String(w.sourceId || '').startsWith(OWN_SOURCE + '.') &&
            w.duration >= 60,
        )
        .filter(w => dayOf(w.startDate) >= start && dayOf(w.startDate) <= end);
      const workouts = [];
      // heart rate is asked for only across each workout's own minutes, and only for the latest thirty
      const recent = new Set(
        found
          .slice()
          .sort((a, b) => (a.startDate < b.startDate ? 1 : -1))
          .slice(0, 30),
      );
      for (const w of found) {
        const out = {
          date: dayOf(w.startDate),
          name: workoutName(w.workoutType),
          minutes: Math.round(w.duration / 60),
          kcal: Math.round(w.totalEnergyBurned || 0),
          km: Math.round((w.totalDistance || 0) / 100) / 10,
          start: clock(w.startDate),
          by: recordedBy(w.sourceName, w.sourceId),
          id: String(w.platformId || ''),
        };
        if (recent.has(w) && w.endDate) {
          const hr = await ask('heartRate', () =>
            hk.queryAggregated({
              dataType: 'heartRate',
              startDate: w.startDate,
              endDate: w.endDate,
              bucket: 'day',
              aggregation: ['average', 'max'],
            }),
          );
          const got = (hr.samples || []).map(s => s.values || {}),
            avg = got.map(v => v.average).filter(v => v > 0),
            top = got.map(v => v.max).filter(v => v > 0);
          if (avg.length) out.avgHr = Math.round(mean(avg));
          if (top.length) out.maxHr = Math.round(Math.max(...top));
        }
        workouts.push(out);
      }
      // Health Connect measures heart-rate variability as RMSSD, Apple Health as SDNN: not the same figure
      if ((await platform()) === 'android') for (const d of Object.values(days)) if (d.hrvMs > 0) d.hrvRmssd = true;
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
