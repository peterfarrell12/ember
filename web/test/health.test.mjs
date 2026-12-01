// Apple Health, against a stand-in for the phone's Health plugin.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appleHealth,
  sleepByDay,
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
function phone(data = {}, { refuse = [] } = {}) {
  const calls = [],
    saved = [];
  const real = {
    calls,
    saved,
    isAvailable: async () => ({ available: true, platform: 'ios' }),
    requestAuthorization: async o => (
      calls.push(['ask', o]),
      { writeAuthorized: o.write || [], readAuthorized: o.read || [] }
    ),
    queryAggregated: async o => {
      if (refuse.includes(o.dataType)) throw new Error('not allowed');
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
        startDate: at('2026-11-30', 18),
        sourceId: 'com.garmin.connect.mobile',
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
  assert.deepEqual(r.workouts, [{ date: '2026-11-30', name: 'Run', minutes: 31, kcal: 403, km: 5.2 }]);
  assert.deepEqual(r.missing, []);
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
