// Apple Health, against a stand-in for the phone's Health plugin.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appleHealth,
  sleepByDay,
  sleepNights,
  recordedBy,
  workoutName,
  dayOf,
  OWN_SOURCE,
  HEALTH_READ,
  HEALTH_WRITE,
} from '../src/app/health.js';

// local times, so the tests give the same answer in any time zone
const at = (day, h, m = 0) => {
  const [y, mo, d] = day.split('-').map(Number);
  return new Date(y, mo - 1, d, h, m).toISOString();
};
/** A phone with some Health data. Like a real plugin it answers to ANY method name, "then" included. */
function phone(data = {}, { refuse = [], android = false, hc = 'ok' } = {}) {
  const calls = [],
    saved = [];
  const real = {
    calls,
    saved,
    isAvailable: async () =>
      android
        ? hc === 'ok'
          ? { available: true, platform: 'android' }
          : { available: false, platform: 'android', reason: hc }
        : { available: true, platform: 'ios' },
    requestAuthorization: async o => (
      calls.push(['ask', o]),
      { writeAuthorized: o.write || [], readAuthorized: o.read || [] }
    ),
    queryAggregated: async o => {
      calls.push(['aggregate', o]);
      if (refuse.includes(o.dataType)) throw new Error('not allowed');
      if (o.dataType === 'heartRate')
        return {
          samples: (data.heartRate || [])
            .filter(s => s.startDate >= o.startDate && s.startDate < o.endDate)
            .map(s => ({
              startDate: s.startDate,
              endDate: o.endDate,
              value: s.average,
              values: { average: s.average, max: s.max },
            })),
        };
      return { samples: (data[o.dataType] || []).filter(s => s.startDate >= o.startDate && s.startDate <= o.endDate) };
    },
    readSamples: async o => {
      if (refuse.includes(o.dataType)) throw new Error('not allowed');
      return { samples: data[o.dataType + ':samples'] || [] };
    },
    queryWorkouts: async () => ({ workouts: data.workouts || [] }),
    saveSample: async o => void saved.push(o),
  };
  return new Proxy(real, {
    get: (t, k) => (k in t ? t[k] : () => Promise.reject(new Error(String(k) + ' is not implemented'))),
  });
}
const soon = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('never finished')), 500))]);

test('sleep: a night counts for the day it ends on, overlapping records once, and time awake or in bed not at all', () => {
  const watch = 'com.apple.health.watch',
    night = [
      { startDate: at('2026-11-30', 23, 0), endDate: at('2026-12-01', 1, 0), sleepState: 'light', sourceId: watch },
      { startDate: at('2026-12-01', 1, 0), endDate: at('2026-12-01', 3, 0), sleepState: 'deep', sourceId: watch },
      { startDate: at('2026-12-01', 3, 0), endDate: at('2026-12-01', 3, 20), sleepState: 'awake', sourceId: watch },
      { startDate: at('2026-12-01', 3, 20), endDate: at('2026-12-01', 6, 50), sleepState: 'rem', sourceId: watch },
      // the watch reports the same stretch twice: counted once
      { startDate: at('2026-12-01', 4, 0), endDate: at('2026-12-01', 5, 0), sleepState: 'rem', sourceId: watch },
      { startDate: at('2026-11-30', 22, 30), endDate: at('2026-12-01', 7, 0), sleepState: 'inBed', sourceId: watch },
      // the phone recorded the same night as one long stretch, with no stages: the watch is the one used
      {
        startDate: at('2026-11-30', 22, 45),
        endDate: at('2026-12-01', 7, 15),
        sleepState: 'asleep',
        sourceId: 'com.apple.Health',
      },
    ];
  assert.deepEqual(sleepByDay(night), { '2026-12-01': 450 }); // 23:00 to 06:50 less 20 minutes awake
  // with only the phone's record, that is what there is
  assert.deepEqual(sleepByDay(night.slice(-1)), { '2026-12-01': 510 });
  // a stretch that ends late in the evening belongs to the next day; an afternoon nap to its own
  assert.deepEqual(
    sleepByDay([
      { startDate: at('2026-12-01', 22, 0), endDate: at('2026-12-01', 23, 30), sleepState: 'asleep' },
      { startDate: at('2026-12-01', 14, 0), endDate: at('2026-12-01', 14, 40), sleepState: 'asleep' },
    ]),
    { '2026-12-02': 90, '2026-12-01': 40 },
  );
  // records that come as one session with stages inside
  assert.deepEqual(
    sleepByDay([
      {
        startDate: at('2026-12-01', 23, 0),
        endDate: at('2026-12-02', 7, 0),
        stages: [
          { startDate: at('2026-12-01', 23, 0), endDate: at('2026-12-02', 6, 0), stage: 'light' },
          { startDate: at('2026-12-02', 6, 0), endDate: at('2026-12-02', 7, 0), stage: 'awake' },
        ],
      },
    ]),
    { '2026-12-02': 420 },
  );
  assert.deepEqual(sleepByDay([]), {});
});

test('a night comes with its stages when the chosen source recorded them, and without when it did not', () => {
  const watch = (h1, m1, h2, m2, state, d1 = '2026-12-01', d2 = '2026-12-02') => ({
    startDate: at(d1, h1, m1),
    endDate: at(d2, h2, m2),
    sleepState: state,
    sourceId: 'com.whoop.iphone',
  });
  const night = [
    watch(23, 0, 1, 0, 'light'),
    watch(1, 0, 2, 30, 'deep', '2026-12-02'),
    watch(2, 30, 2, 50, 'awake', '2026-12-02'),
    watch(2, 50, 4, 30, 'rem', '2026-12-02'),
    watch(4, 30, 6, 45, 'light', '2026-12-02'),
    // the phone's own guess at the same night, longer and with no stages: not used
    {
      startDate: at('2026-12-01', 22, 40),
      endDate: at('2026-12-02', 7, 10),
      sleepState: 'asleep',
      sourceId: 'com.apple.Health',
    },
  ];
  assert.deepEqual(sleepNights(night), { '2026-12-02': { minutes: 445, stages: [255, 90, 100, 20] } });
  // only the phone's record: the length, and no stages made up
  assert.deepEqual(sleepNights(night.slice(-1)), { '2026-12-02': { minutes: 510 } });
  // time awake alone is not a night
  assert.deepEqual(sleepNights([watch(3, 0, 3, 30, 'awake', '2026-12-02')]), {});
});

test('who recorded something in Apple Health is said in a word', () => {
  assert.equal(recordedBy('WHOOP', 'com.whoop.iphone'), 'WHOOP');
  assert.equal(recordedBy('Connect', 'com.garmin.connect.mobile'), 'Garmin');
  assert.equal(recordedBy("Peter's Apple Watch", 'com.apple.health.3F2A'), 'Apple Watch');
  assert.equal(recordedBy("Peter's iPhone", 'com.apple.health.9B1C'), 'iPhone');
  assert.equal(recordedBy('Strava', 'com.strava.stravaride'), 'Strava');
  assert.equal(recordedBy('Hevy — Workout Tracker <b>', 'com.hevy'), 'Hevy  Workout Tracke');
  assert.equal(recordedBy('', ''), '');
});

test('workout names read as words', () => {
  assert.equal(workoutName('running'), 'Run');
  assert.equal(workoutName('traditionalStrengthTraining'), 'Weights');
  assert.equal(workoutName('waterPolo'), 'Water polo');
  assert.equal(workoutName(''), 'Workout');
});

test('a sync reads each kind of data onto its own day, and leaves out what Ember itself saved', async () => {
  const p = phone({
    steps: [
      { startDate: at('2026-11-30', 0), value: 8432.4 },
      { startDate: at('2026-12-01', 0), value: 3010 },
    ],
    calories: [{ startDate: at('2026-11-30', 0), value: 512.7 }],
    restingHeartRate: [{ startDate: at('2026-11-30', 0), value: 54.4 }],
    heartRate: [{ startDate: at('2026-11-30', 18, 2), average: 148.3, max: 171.2 }],
    'heartRateVariability:samples': [
      { startDate: at('2026-11-30', 3), value: 60 },
      { startDate: at('2026-11-30', 5), value: 70 },
    ],
    'sleep:samples': [{ startDate: at('2026-11-29', 23), endDate: at('2026-11-30', 6, 30), sleepState: 'asleep' }],
    'weight:samples': [
      { startDate: at('2026-11-30', 7), value: 84.26, sourceId: 'com.withings.wiScaleNG' },
      { startDate: at('2026-11-30', 8), value: 84.04, sourceId: 'com.withings.wiScaleNG' },
      { startDate: at('2026-12-01', 8), value: 99, sourceId: OWN_SOURCE },
    ],
    workouts: [
      {
        workoutType: 'running',
        duration: 1830,
        totalEnergyBurned: 402.6,
        totalDistance: 5210,
        startDate: at('2026-11-30', 18, 2),
        endDate: at('2026-11-30', 18, 33),
        sourceName: 'Connect',
        sourceId: 'com.garmin.connect.mobile',
        platformId: 'A1B2-C3',
      },
      // what WHOOP writes into Apple Health for a session nobody has named: a type of "other", and no more
      {
        workoutType: 'other',
        duration: 2700,
        totalEnergyBurned: 290,
        startDate: at('2026-11-30', 7, 30),
        endDate: at('2026-11-30', 8, 15),
        sourceName: 'WHOOP',
        sourceId: 'com.whoop.iphone',
        platformId: 'D4E5-F6',
      },
      { workoutType: 'walking', duration: 30, startDate: at('2026-11-30', 9), sourceId: 'com.apple.health' },
      { workoutType: 'yoga', duration: 1200, startDate: at('2026-12-01', 9), sourceId: OWN_SOURCE },
    ],
  });
  const r = await soon(appleHealth(p).read('2026-11-30', '2026-12-01'));
  assert.deepEqual(r.days, [
    { date: '2026-11-30', steps: 8432, activeKcal: 513, restingHr: 54, hrvMs: 65, sleepHours: 7.5, weightKg: 84 },
    { date: '2026-12-01', steps: 3010 },
  ]);
  assert.deepEqual(r.workouts, [
    {
      date: '2026-11-30',
      name: 'Run',
      minutes: 31,
      kcal: 403,
      km: 5.2,
      start: '18:02',
      by: 'Garmin',
      id: 'A1B2-C3',
      avgHr: 148,
      maxHr: 171,
    },
    { date: '2026-11-30', name: 'Workout', minutes: 45, kcal: 290, km: 0, start: '07:30', by: 'WHOOP', id: 'D4E5-F6' },
  ]);
  assert.deepEqual(r.missing, []);
  // heart rate is asked for across a workout's own minutes and nothing wider
  const asked = p.calls.filter(c => c[0] === 'aggregate' && c[1].dataType === 'heartRate').map(c => c[1]);
  assert.deepEqual(
    asked.map(o => [o.startDate, o.endDate, o.aggregation]),
    [
      [at('2026-11-30', 18, 2), at('2026-11-30', 18, 33), ['average', 'max']],
      [at('2026-11-30', 7, 30), at('2026-11-30', 8, 15), ['average', 'max']],
    ],
  );
});

test('a kind of data the phone will not give is named, and the rest still arrives', async () => {
  const p = phone({ steps: [{ startDate: at('2026-12-01', 0), value: 4000 }] }, { refuse: ['sleep', 'calories'] });
  const r = await soon(appleHealth(p).read('2026-12-01', '2026-12-01'));
  assert.deepEqual(r.days, [{ date: '2026-12-01', steps: 4000 }]);
  assert.deepEqual(r.missing.sort(), ['calories', 'sleep']);
});

test('permission: reading is always asked for, saving only when the person wants it', async () => {
  const p = phone();
  assert.equal(await soon(appleHealth(p).available()), true);
  assert.deepEqual(await appleHealth(p).connect(false), { canWrite: [] });
  assert.deepEqual(p.calls[0], ['ask', { read: HEALTH_READ, write: [] }]);
  assert.ok(HEALTH_READ.includes('heartRate'), 'heart rate, for the minutes of a workout');
  assert.deepEqual((await appleHealth(p).connect(true)).canWrite, HEALTH_WRITE);
});

test('saving: a finished day goes in at its own midday, in kilocalories and litres, and nothing is saved for nothing', async () => {
  const p = phone(),
    h = appleHealth(p);
  await soon(h.saveDay('2026-11-30', { kcal: 2143.6, waterMl: 1750 }));
  await h.saveDay('2026-12-01', { kcal: 0, waterMl: 0 });
  await h.saveWeight(84.2, new Date(2026, 10, 30, 8, 0).getTime());
  assert.deepEqual(
    p.saved.map(s => [s.dataType, s.value, s.unit, dayOf(s.startDate), new Date(s.startDate).getHours()]),
    [
      ['dietaryEnergyConsumed', 2144, 'kilocalorie', '2026-11-30', 12],
      ['dietaryWater', 1.75, 'liter', '2026-11-30', 12],
      ['weight', 84.2, 'kilogram', '2026-11-30', 8],
    ],
  );
});

test('Health Connect: who recorded something is said in a word, never as a package name', () => {
  assert.equal(recordedBy('com.garmin.android.apps.connectmobile', 'com.garmin.android.apps.connectmobile'), 'Garmin');
  assert.equal(recordedBy('Garmin Forerunner 265', 'com.garmin.android.apps.connectmobile'), 'Garmin');
  assert.equal(recordedBy('com.whoop.android', 'com.whoop.android'), 'WHOOP');
  assert.equal(recordedBy('Google Pixel Watch 2', 'com.google.android.apps.fitness'), 'Pixel Watch');
  assert.equal(recordedBy('samsung SM-R960', 'com.sec.android.app.shealth'), 'Galaxy Watch');
  assert.equal(recordedBy('samsung SM-S911B', 'com.sec.android.app.shealth'), 'Samsung Health');
  assert.equal(recordedBy('com.google.android.apps.fitness', 'com.google.android.apps.fitness'), 'Google Fit');
  assert.equal(recordedBy('Google Pixel 8', 'com.google.android.apps.healthdata'), 'Google Pixel 8');
  assert.equal(recordedBy('com.example.tracker', 'com.example.tracker'), '');
});

test('Health Connect: its own workout types read as words', () => {
  assert.equal(workoutName('runningTreadmill'), 'Treadmill run');
  assert.equal(workoutName('strengthTraining'), 'Strength training');
  assert.equal(workoutName('swimmingPool'), 'Pool swim');
  assert.equal(workoutName('crossTraining'), 'Cross training');
});

test('Health Connect: where the phone stands, and HRV marked as RMSSD', async () => {
  assert.equal(await soon(appleHealth(phone({}, { android: true })).status()), 'ok');
  assert.equal(await soon(appleHealth(phone({}, { android: true })).platform()), 'android');
  assert.equal(
    await soon(appleHealth(phone({}, { android: true, hc: 'Health Connect needs an update.' })).status()),
    'install',
  );
  assert.equal(
    await soon(
      appleHealth(phone({}, { android: true, hc: 'Health Connect is unavailable on this device.' })).available(),
    ),
    false,
  );
  assert.equal(await soon(appleHealth(phone()).platform()), 'ios');
  const data = {
    steps: [{ startDate: at('2026-12-01', 0), value: 5000 }],
    'heartRateVariability:samples': [{ startDate: at('2026-12-01', 3), value: 42 }],
  };
  const a = await soon(appleHealth(phone(data, { android: true })).read('2026-12-01', '2026-12-01'));
  assert.deepEqual(a.days, [{ date: '2026-12-01', steps: 5000, hrvMs: 42, hrvRmssd: true }]);
  // the same day from Apple Health says nothing about the measure, as it always has
  const i = await soon(appleHealth(phone(data)).read('2026-12-01', '2026-12-01'));
  assert.deepEqual(i.days, [{ date: '2026-12-01', steps: 5000, hrvMs: 42 }]);
});

test("Health Connect: a workout's distance is asked for as well, and the iPhone is asked for nothing new", async () => {
  const a = phone({}, { android: true });
  await soon(appleHealth(a).connect(false));
  assert.ok(a.calls.find(c => c[0] === 'ask')[1].read.includes('distance'));
  const i = phone();
  await soon(appleHealth(i).connect(false));
  assert.deepEqual(i.calls.find(c => c[0] === 'ask')[1].read, HEALTH_READ);
});
