// Unit tests for usage counts: only listed names, only when switched on, only counts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { usageCounter, USAGE_EVENTS, ACT_EVENTS, usageApi, FEEDBACK_KINDS } from '../src/app/usage.js';

const make = (over = {}) => {
  const sent = [];
  let on = true,
    role = 'self';
  const c = usageCounter({
    send: async b => sent.push(b),
    on: () => on,
    role: () => role,
    platform: 'web',
    version: 'v1',
    wait: 60_000,
    ...over,
  });
  return { c, sent, setOn: v => (on = v), setRole: v => (role = v) };
};

test('only names on the list are counted, as counts by role', async () => {
  const { c, sent, setRole } = make();
  c.count('food_logged');
  c.count('food_logged');
  c.count('porridge with honey'); // not a name on the list
  c.count('weight_86kg');
  setRole('coach');
  c.count('client_invited');
  assert.deepEqual(c.held(), { self: { food_logged: 2 }, coach: { client_invited: 1 } });
  await c.flush();
  assert.deepEqual(sent, [
    { counts: { food_logged: 2 }, role: 'self', platform: 'web', version: 'v1' },
    { counts: { client_invited: 1 }, role: 'coach', platform: 'web', version: 'v1' },
  ]);
  assert.deepEqual(c.held(), {});
});

test('nothing is held or sent while sharing is off, and switching off drops what was waiting', async () => {
  const { c, sent, setOn } = make();
  setOn(false);
  c.count('food_logged');
  assert.deepEqual(c.held(), {});
  setOn(true);
  c.count('food_logged');
  setOn(false);
  await c.flush();
  assert.deepEqual(sent, []);
  assert.deepEqual(c.held(), {});
});

test('a tap counts only when its action is on the list', () => {
  const { c } = make();
  c.act('saveWeight');
  c.act('cgCheckinSend');
  c.act('deleteAccountGo');
  c.act('fdWrongGo');
  assert.deepEqual(c.held(), { self: { weight_logged: 1, checkin_sent: 1 } });
  for (const name of Object.values(ACT_EVENTS)) assert.ok(USAGE_EVENTS.includes(name), name);
});

test('counts that fail to send are kept for the next try, capped at 1000', async () => {
  let fail = true;
  const sent = [];
  const { c } = make({
    send: async b => {
      if (fail) throw new Error('offline');
      sent.push(b);
    },
  });
  for (let i = 0; i < 3; i++) c.count('app_open');
  await c.flush();
  assert.deepEqual(c.held(), { self: { app_open: 3 } });
  fail = false;
  c.count('app_open');
  await c.flush();
  assert.deepEqual(sent, [{ counts: { app_open: 4 }, role: 'self', platform: 'web', version: 'v1' }]);
  for (let i = 0; i < 1200; i++) c.count('food_logged');
  assert.equal(c.held().self.food_logged, 1000);
});

test('every name fits the database rule', () => {
  for (const n of USAGE_EVENTS) assert.match(n, /^[a-z][a-z0-9_]{1,39}$/);
  assert.ok(USAGE_EVENTS.length <= 40, 'the database takes at most 40 names in one call');
  assert.deepEqual(
    FEEDBACK_KINDS.map(k => k[0]),
    ['problem', 'idea', 'like', 'other'],
  );
});

test('the calls go to the three database functions with these arguments', async () => {
  const calls = [];
  const client = { rpc: async (fn, args) => (calls.push([fn, args]), { error: null }) };
  const api = usageApi(client);
  await api.add({ counts: { app_open: 1 }, role: 'client', platform: 'ios', version: 'v2' });
  await api.forget();
  await api.feedback({
    kind: 'idea',
    body: 'More recipes',
    role: 'self',
    screen: 'you',
    platform: 'web',
    version: 'v2',
    contact: true,
  });
  assert.deepEqual(calls, [
    ['usage_add', { p_counts: { app_open: 1 }, p_role: 'client', p_platform: 'ios', p_version: 'v2' }],
    ['usage_forget', undefined],
    [
      'feedback_send',
      {
        p_kind: 'idea',
        p_body: 'More recipes',
        p_role: 'self',
        p_screen: 'you',
        p_platform: 'web',
        p_version: 'v2',
        p_contact: true,
      },
    ],
  ]);
  const limited = usageApi({ rpc: async () => ({ error: { message: 'too_much_feedback' } }) });
  await assert.rejects(limited.feedback({}), { code: 'too_much_feedback' });
});

test('what is waiting survives the page closing, the same day only', async () => {
  let store = null;
  const keep = { load: () => store, save: v => (store = v ? JSON.parse(JSON.stringify(v)) : null) };
  let today = '2026-12-01';
  const sent = [];
  const opts = {
    send: async b => sent.push(b),
    on: () => true,
    role: () => 'client',
    platform: 'ios',
    version: 'v1',
    wait: 60_000,
    day: () => today,
    keep,
  };
  const first = usageCounter(opts);
  first.count('app_open');
  first.count('checkin_sent');
  assert.deepEqual(store, { day: '2026-12-01', held: { client: { app_open: 1, checkin_sent: 1 } } });
  // the page closes before sending; the next start the same day sends it
  const second = usageCounter(opts);
  await second.flush();
  assert.deepEqual(sent, [
    { counts: { app_open: 1, checkin_sent: 1 }, role: 'client', platform: 'ios', version: 'v1' },
  ]);
  assert.equal(store, null);
  // left over from yesterday: dropped, not added to today
  second.count('food_logged');
  today = '2026-12-02';
  const third = usageCounter(opts);
  assert.deepEqual(third.held(), {});
});
