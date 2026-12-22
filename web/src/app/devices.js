// @ts-check
// Apps and devices: what each watch, ring and food app needs before its figures reach Ember, and the rules
// for food a person logs in another app.
//
// Ember connects to three things itself: the phone's health store (Apple Health on an iPhone, Health Connect
// on an Android phone), WHOOP and Strava. Every other watch reaches Ember through the health store, once its
// own app is told to share with it. NEEDS says how, for each phone; every step was read from the maker's own
// help page on 8 December 2026 (the page is named beside it). Where a maker's page does not give the way,
// the step names no menu, and where nothing could be confirmed the line says so. Do not add a step from memory.
//
// Food from another app: MyFitnessPal, Cronometer and MacroFactor can save what is logged in them to the
// health store, and Ember reads it there (foodhealth.js) when the person switches that on. The rules:
//  - the other app's figures are shown exactly as it saved them: nothing is matched to Ember's food data,
//    rounded to a portion or worked out, and a figure the app did not save is not filled in;
//  - each thing the app saved is a row of its own in the diary, named for the app, marked SRC.HF;
//  - a sync replaces what the last one brought, so a change made in the other app follows and nothing doubles;
//  - a row the person removed stays removed (`hfx` on the day);
//  - what Ember itself saved to the health store is never read back.

/** Ember's own app id on both phones: what Ember saved comes back with this source, and is skipped. */
export const FOOD_OWN = 'ie.ember.app';

/**
 * The watches and health apps, in the order they are listed. `direct` is a connection of Ember's own
 * ('hk' the phone's health store, 'wh' WHOOP, 'sv' Strava); the rest come through the health store.
 * @type {{ id: string, n: string, direct?: 'hk' | 'wh' | 'sv', gets: string }[]}
 */
export const WATCHES = [
  { id: 'hk', n: '', direct: 'hk', gets: 'Steps, workouts, weigh-ins, sleep and heart rate' },
  { id: 'garmin', n: 'Garmin', gets: 'Steps, workouts, sleep, heart rate and weight' },
  { id: 'fitbit', n: 'Fitbit', gets: 'Steps, workouts, sleep and heart rate' },
  { id: 'oura', n: 'Oura', gets: 'Sleep, steps, workouts, heart rate and weight' },
  { id: 'whoop', n: 'WHOOP', direct: 'wh', gets: 'Recovery, strain, sleep and workouts' },
  { id: 'samsung', n: 'Samsung Health', gets: 'Steps, workouts, heart rate and sleep' },
  { id: 'huawei', n: 'Huawei Health', gets: 'Workouts and weight' },
  { id: 'strava', n: 'Strava', direct: 'sv', gets: 'Runs and rides, shown beside your day' },
];

/** The food trackers, in the order they are listed. */
export const TRACKERS = [
  { id: 'mfp', n: 'MyFitnessPal' },
  { id: 'cronometer', n: 'Cronometer' },
  { id: 'macrofactor', n: 'MacroFactor' },
  { id: 'nutracheck', n: 'Nutracheck' },
];

/**
 * What each one needs, by phone: `ios` an iPhone, `android` an Android phone. `steps` are done in the other
 * app, before the health store is connected in Ember; `note` is what does not come across or what to know;
 * `no` is said in place of steps where there is no way on that phone.
 * @type {Record<string, { ios?: { steps?: string[], note?: string, no?: string }, android?: { steps?: string[], note?: string, no?: string } }>}
 */
export const NEEDS = {
  // Garmin Connect: Connected Apps (support.garmin.com)
  garmin: {
    ios: { steps: ['In the Garmin Connect app, switch on Apple Health under Connected Apps.'] },
    android: { steps: ['In the Garmin Connect app, switch on Health Connect under Connected Apps.'] },
  },
  // Google Health, the Fitbit app's new name: it writes to Apple Health since August 2026 (macrumors.com/2026/08/03)
  fitbit: {
    ios: {
      steps: [
        'In the Google Health app (the Fitbit app’s new name), open Connections, then Apps and services, and add Apple Health.',
      ],
      note: 'Heart rate variability does not come across from Fitbit.',
    },
    android: {
      steps: ['In the Google Health app (the Fitbit app’s new name), switch on sharing with Health Connect.'],
    },
  },
  // support.ouraring.com: Apple Health (360025438734) and Health Connect (10786105824531)
  oura: {
    ios: {
      steps: [
        'In the Oura app, open the menu, then Settings, and under Data sharing tap Apple Health.',
        'Switch on Connect to Health.',
      ],
    },
    android: {
      steps: [
        'In the Oura app, open the menu, then Settings, and under Data Sharing tap Health Connect.',
        'Choose what to share.',
      ],
    },
  },
  // developer.samsung.com/health/health-connect-faq.html
  samsung: {
    ios: { no: 'Samsung Health shares through Health Connect, which is on Android phones.' },
    android: {
      steps: [
        'In Samsung Health, open Settings, then Health Connect, and allow Samsung Health to share steps, exercise, heart rate and sleep.',
      ],
    },
  },
  // Huawei Health's App Store page: weight and exercise go to Apple Health
  huawei: {
    ios: {
      steps: ['In Huawei Health, switch on sharing with Apple Health.'],
      note: 'Huawei Health shares workouts and weight with Apple Health. Steps and sleep may not come across.',
    },
    android: { no: 'Ember cannot read Huawei Health on an Android phone yet. Workouts can come in from a file.' },
  },
  // support.myfitnesspal.com: Apple Health FAQ (360032271092), Health Connect (10553948248973)
  mfp: {
    ios: {
      steps: ['In MyFitnessPal, tap More, then Settings, Sharing & Privacy, and HealthKit Sharing.'],
      note: 'MyFitnessPal sends a total for each meal, not each food.',
    },
    android: { steps: ['In MyFitnessPal, link Health Connect and allow it to share nutrition.'] },
  },
  // cronometer.com/blog/apple-health and /blog/health-connect
  cronometer: {
    ios: { steps: ['In Cronometer, tap More, then Connect Apps & Devices, Apple Health, and Connect Apple Health.'] },
    android: {
      steps: ['In Cronometer, tap More, then Connect Apps & Devices, Health Connect, and Connect Health Connect.'],
    },
  },
  // help.macrofactorapp.com/en/articles/65
  macrofactor: {
    ios: { steps: ['In MacroFactor, tap More, then Integrations under Feature Settings, and switch on Apple Health.'] },
    android: {
      steps: ['In MacroFactor, tap More, then Integrations under Feature Settings, and switch on Health Connect.'],
    },
  },
  // Nutracheck's own pages do not say that it saves food to either store
  // Nutracheck: More, then Apple Health; on Android it reads steps and exercise from Health Connect and saves no food there
  // (nutracheck.com, member support, read 22 December 2026)
  nutracheck: {
    ios: { steps: ['In the Nutracheck app, tap More, then Apple Health, and let it share your food.'] },
    android: { no: 'On Android, Nutracheck does not save food to Health Connect, so it cannot reach Ember.' },
  },
};

/**
 * What a person wears, asked once in the first run so the right steps are shown. `ios` and `android` say on
 * which phone the choice is offered; `dev` is the entry of WATCHES it opens.
 * @type {{ id: string, n: string, dev: string, ios?: boolean, android?: boolean }[]}
 */
export const WEARS = [
  { id: 'apple', n: 'Apple Watch', dev: 'hk', ios: true },
  { id: 'garmin', n: 'Garmin', dev: 'garmin', ios: true, android: true },
  { id: 'fitbit', n: 'Fitbit', dev: 'fitbit', ios: true, android: true },
  { id: 'pixel', n: 'Pixel Watch', dev: 'fitbit', android: true },
  { id: 'samsung', n: 'Galaxy Watch', dev: 'samsung', android: true },
  { id: 'oura', n: 'Oura', dev: 'oura', ios: true, android: true },
  { id: 'whoop', n: 'WHOOP', dev: 'whoop', ios: true, android: true },
  { id: 'huawei', n: 'Huawei', dev: 'huawei', ios: true, android: true },
  { id: 'phone', n: 'Just my phone', dev: 'hk', ios: true, android: true },
];
/** The choices offered on a phone. @param {'ios' | 'android'} plat */
export const wearsFor = plat => WEARS.filter(w => w[plat]);
/** A stored choice, or '' if it is not one. */
export const wearOk = id => (WEARS.some(w => w.id === id) ? String(id) : '');

/**
 * What one watch or app needs on a phone: the steps in its own app, a note, or why there is no way.
 * `web` is a browser, where the health store cannot be reached at all: the steps for an iPhone are given.
 * @param {string} id
 * @param {'ios' | 'android' | 'web'} plat
 * @returns {{ steps: string[], note: string, no: string }}
 */
export function needsOf(id, plat) {
  const n = (NEEDS[id] || {})[plat === 'android' ? 'android' : 'ios'] || {};
  return { steps: n.steps || [], note: n.note || '', no: n.no || '' };
}

/* ---------- food from another app ---------- */

/** @type {[RegExp, string][]} */
const APPS = [
  [/myfitnesspal/i, 'MyFitnessPal'],
  [/cronometer/i, 'Cronometer'],
  [/macrofactor|sbs\.diet/i, 'MacroFactor'],
  [/nutracheck/i, 'Nutracheck'],
  [/lose ?it|fitnow/i, 'Lose It!'],
  [/lifesum/i, 'Lifesum'],
  [/yazio/i, 'YAZIO'],
  [/fatsecret/i, 'FatSecret'],
  [/mynetdiary/i, 'MyNetDiary'],
  [/carb ?manager/i, 'Carb Manager'],
  [/foodnoms/i, 'FoodNoms'],
];
/**
 * The app that saved something, as a person knows it. Apple Health gives the app's own name and its
 * identifier; Health Connect gives a package name, which is never shown as it is.
 */
export function trackerName(sourceName, sourceId) {
  const both = String(sourceName || '') + ' ' + String(sourceId || '');
  const hit = APPS.find(a => a[0].test(both));
  if (hit) return hit[1];
  const name = String(sourceName || '').trim();
  if (!name || /^[a-z][\w]*(\.[\w]+)+$/i.test(name)) return 'another app';
  return (
    name
      .replace(/[^\p{L}\p{N} .&'!-]/gu, '')
      .trim()
      .slice(0, 24) || 'another app'
  );
}

const two = n => String(n).padStart(2, '0');
const dayKey = d => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
/** the meal a time of day belongs to, as the diary's own rule has it (mealNow in util.js) */
const mealAt = h => (h < 11 ? 'b' : h < 15 ? 'l' : h < 17 ? 's' : h < 22 ? 'd' : 's');
const KINDS = new Set(['k', 'p', 'c', 'f']);
const r1 = v => Math.round(v * 10) / 10;

/**
 * What another app saved, as the rows the diary will show. A sample is one figure: `kind` is 'k' calories,
 * 'p' protein, 'c' carbohydrate or 'f' fat; `start` when it was eaten; `src` and `bid` who saved it; `name`
 * the food's own name where the app gave one. Figures saved by the same app for the same moment are one
 * thing eaten. One with a name is a row of its own. Those without (a meal's total, as MyFitnessPal sends)
 * are added up for each meal, so a meal is one row for each app.
 *
 * Nothing is filled in: a row has only the figures the app saved, and `has` says which those were.
 * @param {{ start: string, kind: string, v: number, src?: string, bid?: string, name?: string }[]} samples
 * @param {{ from?: string, to?: string }} [opts] the first and last day wanted, YYYY-MM-DD
 * @returns {{ date: string, key: string, by: string, n: string, m: string, k: number, p: number, c: number, f: number, has: string }[]}
 */
export function foodItems(samples, opts = {}) {
  /** @type {Map<string, any>} */
  const rows = new Map();
  for (const s of Array.isArray(samples) ? samples : []) {
    if (!s || !KINDS.has(s.kind) || !(s.v > 0) || s.v > 20000) continue;
    if (s.bid === FOOD_OWN || s.src === FOOD_OWN) continue; // what Ember saved itself
    const when = new Date(s.start);
    if (!Number.isFinite(when.getTime())) continue;
    const date = dayKey(when);
    if ((opts.from && date < opts.from) || (opts.to && date > opts.to)) continue;
    const by = trackerName(s.src, s.bid),
      m = mealAt(when.getHours()),
      name = String(s.name || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80),
      key = name ? [by, when.getTime(), name].join('|') : [by, date, m].join('|');
    let row = rows.get(key);
    if (!row) rows.set(key, (row = { date, key, by, n: name, m, at: when.getTime(), k: 0, p: 0, c: 0, f: 0, has: '' }));
    row[s.kind] += s.v;
    if (!row.has.includes(s.kind)) row.has += s.kind;
    if (when.getTime() < row.at) row.at = when.getTime();
  }
  return [...rows.values()]
    .sort((a, b) => a.at - b.at)
    .map(r => ({
      date: r.date,
      key: r.key,
      by: r.by,
      n: r.n,
      m: r.m,
      k: Math.round(r.k),
      p: r1(r.p),
      c: r1(r.c),
      f: r1(r.f),
      has: ['k', 'p', 'c', 'f'].filter(x => r.has.includes(x)).join(''),
    }));
}

const MEAL_WORD = { b: 'breakfast', l: 'lunch', d: 'dinner', s: 'snacks' };
/** What a row is called when the app gave no name for it: "MyFitnessPal, lunch". */
export const foodRowName = item => item.n || item.by + ', ' + (MEAL_WORD[item.m] || 'food');
/** Which figures a row came without, in words, or '' when it has all four: "Calories and protein only". */
export function foodMissing(has) {
  const got = [
    ['k', 'calories'],
    ['p', 'protein'],
    ['c', 'carbohydrate'],
    ['f', 'fat'],
  ].filter(x => String(has || '').includes(x[0]));
  if (got.length === 4 || !got.length) return '';
  const words = got.map(x => x[1]),
    text = words.length === 1 ? words[0] : words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1];
  return text[0].toUpperCase() + text.slice(1) + ' only';
}

/**
 * A day's entries after a sync. The rows another app saved (`src: 'HF'`) are replaced by the rows it holds
 * now: one that is still there keeps its place, its id and the meal the person may have moved it to; one
 * the app no longer has is taken out; one the person removed (`removed` holds its key) is not brought back.
 * Everything else on the day is left exactly as it was.
 * @param {any[]} entries the day's entries
 * @param {ReturnType<typeof foodItems>} items what the other app holds for this day
 * @param {string[]} removed keys of rows the person took out
 * @param {() => string} newId
 * @returns {{ entries: any[], changed: boolean }}
 */
export function foodMerge(entries, items, removed, newId) {
  const gone = new Set(removed || []),
    want = items.filter(i => !gone.has(i.key)),
    had = new Map(entries.filter(e => e && e.src === 'HF').map(e => [e.hid, e]));
  const made = want.map(i => {
    const old = had.get(i.key),
      miss = foodMissing(i.has);
    return {
      id: old ? old.id : newId(),
      n: foodRowName(i),
      b: i.by,
      g: 0,
      u: miss,
      k: i.k,
      p: i.p,
      c: i.c,
      f: i.f,
      src: 'HF',
      m: old ? old.m : i.m,
      hid: i.key,
    };
  });
  const same = e => JSON.stringify([e.id, e.n, e.b, e.u, e.k, e.p, e.c, e.f, e.m, e.hid]),
    before = entries.filter(e => e && e.src === 'HF'),
    changed = before.length !== made.length || before.some((e, i) => same(e) !== same(made[i]));
  if (!changed) return { entries, changed: false };
  return { entries: entries.filter(e => !(e && e.src === 'HF')).concat(made), changed: true };
}

/** The calories on a day that another app saved: never passed on to the health store as Ember's own. */
export const foodKcalFrom = entries =>
  (Array.isArray(entries) ? entries : []).reduce((n, e) => n + (e && e.src === 'HF' ? +e.k || 0 : 0), 0);
