// A client's first fortnight (firstdays.js): which day, the marks, when a new client has stalled, the words to
// send an invitation again, and the client's own "Getting started" list.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIRST_DAYS,
  firstDay,
  firstMarks,
  firstStalled,
  marksCount,
  inviteNudge,
  startSteps,
  serviceLines,
  svcMins,
  SERVICE_MIN,
} from '../src/app/firstdays.js';

const T = '2027-02-20';

test('the first fortnight runs from the day they accepted', () => {
  assert.equal(firstDay({ accepted: T, today: T }), 1);
  assert.equal(firstDay({ accepted: '2027-02-07', today: T }), 14);
  assert.equal(firstDay({ accepted: '2027-02-06', today: T }), 0);
  assert.equal(firstDay({ today: T }), 0);
});

test('a mark for an area not shared, or something not asked, is left out, never "not done"', () => {
  const m = firstMarks({ today: T, accepted: '2027-02-18', share: { food: true }, consult: null, food: false });
  assert.deepEqual(
    m.map(x => x.k),
    ['invited', 'accepted', 'food'],
  );
  assert.equal(marksCount(m), '2 of 3');
  const all = firstMarks({
    today: T,
    accepted: '2027-02-10',
    share: { food: true, training: true },
    consult: true,
    targets: 'yes',
    prog: 'wait',
    food: true,
    session: false,
    checkin: true,
    replied: false,
  });
  assert.deepEqual(
    all.map(x => x.k),
    ['invited', 'accepted', 'consult', 'targets', 'prog', 'food', 'session', 'checkin', 'replied'],
  );
});

test('stalled: each rule at its day count, the first that holds', () => {
  assert.equal(firstStalled({ today: T, invited: '2027-02-18' }), null);
  assert.equal(firstStalled({ today: T, invited: '2027-02-17' }).words, 'Invited 3 days ago, not accepted');
  assert.equal(firstStalled({ today: T, accepted: '2027-02-18', consult: false }).k, 'consult');
  assert.equal(firstStalled({ today: T, accepted: '2027-02-19', consult: false }), null);
  const q = firstStalled({ today: T, accepted: '2027-02-16', share: { food: true }, food: false });
  assert.equal(q.words, 'Day 5 and nothing logged yet');
  assert.equal(
    firstStalled({ today: T, accepted: '2027-02-16', share: {}, food: false }),
    null,
    'nothing shared, nothing to judge',
  );
  const o = firstStalled({
    today: T,
    accepted: '2027-02-15',
    share: { food: true },
    food: true,
    prog: 'wait',
    progSent: '2027-02-17',
  });
  assert.equal(o.words, 'A programme waiting 3 days for their answer');
  assert.equal(firstStalled({ today: T, accepted: '2027-01-02', consult: false }), null, 'past the fortnight');
  assert.equal(FIRST_DAYS.window, 14);
});

test('the words to send again name the coach and the link', () => {
  assert.equal(
    inviteNudge({ first: 'Aoife', coach: 'Niamh', link: 'https://app.embertrain.com/?c=AB' }),
    'Hi Aoife, your invitation to Ember is still waiting. Open this link to get started with Niamh: https://app.embertrain.com/?c=AB',
  );
});

test('Getting started lists only what the coach sent, the next first, and goes when it is done', () => {
  const g = startSteps({
    day: 2,
    has: { welcome: true, consult: true, targets: false, prog: true, devices: true, checkin: true },
    done: { welcome: true },
    checkinDay: 'Monday 1 March',
  });
  assert.deepEqual(
    g.steps.map(s => s.k),
    ['welcome', 'consult', 'prog', 'devices', 'checkin'],
  );
  assert.equal(g.next.k, 'consult');
  assert.equal(g.left, 3, 'the day a check-in falls is not something to do');
  assert.equal(g.steps.at(-1).sub, 'Falls on Monday 1 March');
  assert.equal(startSteps({ day: 2, has: { welcome: true, checkin: true }, done: { welcome: true } }).next, null);
  assert.equal(startSteps({ day: 0, has: { consult: true }, done: {} }).next, null);
});

test('service figures: a rate from five, a median only from five, nothing for nothing', () => {
  assert.deepEqual(serviceLines(null), []);
  assert.deepEqual(serviceLines({ ck_due: 0, reply_n: 0, first_n: 0, ck_late: 0 }), []);
  const few = serviceLines({
    ck_due: 4,
    ck_ok: 3,
    reply_n: 2,
    reply_day: 2,
    reply_mins: 60,
    first_n: 1,
    first_days: 2,
  });
  assert.deepEqual(
    few.map(l => [l.k, l.value]),
    [
      ['ck48', '3 of 4'],
      ['reply', '2 of 2'],
      ['mins', ''],
      ['first', ''],
    ],
  );
  const many = serviceLines({
    ck_due: 10,
    ck_ok: 8,
    reply_n: 6,
    reply_day: 5,
    reply_mins: 190,
    first_n: 5,
    first_days: 1,
    ck_late: 2,
  });
  assert.deepEqual(
    many.map(l => [l.k, l.value, l.sub]),
    [
      ['ck48', '80%', '8 of 10'],
      ['reply', '83%', '5 of 6'],
      ['mins', '3 h 10 min', 'Median of 6'],
      ['first', '1 day', 'Median of 5'],
      ['late', '2', 'Last fortnight'],
    ],
  );
  assert.equal(svcMins(45), '45 min');
  assert.equal(svcMins(3000), '2 days');
  assert.equal(SERVICE_MIN, 5);
});
