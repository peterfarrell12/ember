// The recovery check-in and what a watch or phone brings to it: worked out on the device.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sleepQuality,
  heartNudge,
  readyFill,
  recoveryNow,
  readyWords,
  readyLow,
  RD_NUDGE,
  RD_BASE_MIN,
} from '../src/app/recovery.js';

const addDays = (k, n) => {
  const [y, m, d] = k.split('-').map(Number),
    t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
};
const DAY = '2026-12-03';
/** n days before DAY with the same heart figures */
const history = (n, line) =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => [addDays(DAY, -1 - i), { ...line }]));

test('sleep quality from WHOOP sleep performance, the stages, then efficiency', () => {
  assert.equal(sleepQuality({ sp: 92 }), 5);
  assert.equal(sleepQuality({ sp: 60 }), 3);
  assert.equal(sleepQuality({ sp: 20 }), 1);
  // 7 hours asleep, 40% deep and REM, little awake
  assert.equal(sleepQuality({ ss: [252, 84, 84, 20] }), 4);
  // the same night, broken by an hour and a half awake
  assert.equal(sleepQuality({ ss: [252, 84, 84, 90] }), 3);
  assert.equal(sleepQuality({ se: 93 }), 5);
  assert.equal(sleepQuality({ se: 72 }), 2);
  // hours alone say nothing about quality
  assert.equal(sleepQuality({ sl: 7.5 }), null);
  // a nap's worth of stages is not a night
  assert.equal(sleepQuality({ ss: [30, 10, 10, 0] }), null);
});

test('a device fills hours and quality, and says where they came from', () => {
  assert.deepEqual(readyFill({ sl: 6.8, ss: [252, 84, 84, 20] }, 'hk'), {
    v: { h: 7, q: 4 },
    src: { h: 'hk', q: 'hk' },
  });
  assert.deepEqual(readyFill({ sl: 1.2 }, 'wh'), { v: { h: 3 }, src: { h: 'wh' } });
  assert.deepEqual(readyFill({}, 'dv'), { v: {}, src: {} });
});

test('heart figures move the score only against two weeks of the person’s own normal', () => {
  const few = { ...history(RD_BASE_MIN - 1, { hv: 50, rh: 55 }), [DAY]: { hv: 70, rh: 50 } };
  assert.equal(heartNudge(few, DAY, addDays), null);
  const hist = { ...history(RD_BASE_MIN, { hv: 50, rh: 55 }), [DAY]: { hv: 60, rh: 53 } };
  const n = heartNudge(hist, DAY, addDays);
  // HRV 20% up is 6, two beats lower is 2
  assert.deepEqual(n, { n: 8, hv: { now: 60, base: 50 }, rh: { now: 53, base: 55 } });
  const bad = { ...history(20, { hv: 50, rh: 55 }), [DAY]: { hv: 20, rh: 70 } };
  assert.equal(heartNudge(bad, DAY, addDays).n, -RD_NUDGE);
  // nothing this morning, nothing to move
  assert.equal(heartNudge({ ...history(20, { hv: 50 }) }, DAY, addDays), null);
});

test('today’s recovery: the check-in first, then a device’s own score', () => {
  assert.deepEqual(recoveryNow({ score: 68 }, { rd: 30, sl: 7 }), {
    score: 68,
    k: 'ck',
    of: 100,
    low: false,
    band: 'ok',
    ws: false,
    sl: 7,
  });
  const dev = recoveryNow(null, { rd: 28.6, ws: 1 });
  assert.equal(dev.k, 'dev');
  assert.equal(dev.score, 29);
  assert.equal(dev.low, true);
  assert.equal(dev.ws, true);
  assert.equal(recoveryNow({ score: 50, ws: 1 }, {}).ws, true);
  assert.equal(recoveryNow(null, { sl: 7 }), null);
});

test('what a coach reads, and when it is flagged', () => {
  assert.equal(readyWords({ ready: 68 }), 'Check-in 68');
  assert.equal(readyWords({ ready: 68, readyK: 'ck' }), 'Check-in 68');
  assert.equal(readyWords({ ready: 72, readyK: 'wh' }), 'WHOOP 72%');
  assert.equal(readyWords({ ready: 72, readyK: 'dv' }), 'Watch 72%');
  assert.equal(readyWords({ ready: null }), null);
  assert.equal(readyLow({ ready: 39 }), true);
  assert.equal(readyLow({ ready: 39, readyK: 'wh' }), false);
  assert.equal(readyLow({ ready: 33, readyK: 'wh' }), true);
});
