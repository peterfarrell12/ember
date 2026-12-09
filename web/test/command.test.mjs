// Coach Command's rules: the lights, compliance, the day's check-in numbers and the brief's lines.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIGHTS,
  LIGHT_NOTE,
  lightClean,
  lightSuggest,
  compliance,
  ckStand,
  ckTally,
  briefLines,
} from '../src/app/command.js';

test('three lights, in the order of the columns, with the names Cillian gave them', () => {
  assert.deepEqual(
    LIGHTS.map(l => l.slice(0, 2)),
    [
      ['g', 'On track'],
      ['a', 'Check in'],
      ['r', 'Book a call'],
    ],
  );
});

test('a light is a colour, a note and a time; anything else is no light', () => {
  assert.deepEqual(lightClean({ c: 'a', n: '  steps up to 10k ', at: 5 }), { c: 'a', n: 'steps up to 10k', at: 5 });
  assert.equal(lightClean(null), null);
  assert.equal(lightClean({ c: 'purple' }), null);
  assert.equal(lightClean({ c: 'purple', n: '' }), null);
  // a note on its own is kept, and leaves the colour to Ember's suggestion
  assert.deepEqual(lightClean({ n: 'new job' }), { c: '', n: 'new job', at: 0 });
  assert.equal(lightClean({ c: 'g', n: 'x'.repeat(500) }).n.length, LIGHT_NOTE);
  assert.equal(lightClean({ c: 'r', at: 'yesterday' }).at, 0);
});

test("Ember's suggestion: red for a missed check-in or a silent week, amber for a flag, green otherwise", () => {
  assert.equal(lightSuggest({ state: 'ok' }), 'g');
  assert.equal(lightSuggest({ state: 'new' }), 'g');
  assert.equal(lightSuggest({ state: 'look' }), 'a');
  assert.equal(lightSuggest({ state: 'quiet', idle: 4 }), 'a');
  assert.equal(lightSuggest({ state: 'ok', late: true }), 'a');
  assert.equal(lightSuggest({ state: 'ok', missed: true }), 'r');
  assert.equal(lightSuggest({ state: 'quiet', idle: 7 }), 'r');
  // nothing is asked of a paused client, so they have no light
  assert.equal(lightSuggest({ state: 'paused', missed: true }), '');
});

test('compliance is the average of the parts there are figures for, and nothing when there are none', () => {
  assert.equal(compliance({}), null);
  assert.equal(compliance({ food: null, sess: { on: 0, of: 0 } }), null);
  assert.equal(compliance({ food: { on: 7, of: 7 } }).pct, 100);
  const c = compliance({ food: { on: 6, of: 7 }, sess: { on: 2, of: 4 }, hab: { on: 9, of: 10 } });
  assert.equal(c.pct, Math.round(((6 / 7 + 0.5 + 0.9) / 3) * 100));
  assert.deepEqual(c.parts, ['6 of 7 days of food on target', '2 of 4 sessions', '9 of 10 habits']);
  // a part that is not shared is left out, never counted as nothing done
  assert.equal(compliance({ food: null, sess: { on: 3, of: 3 } }).pct, 100);
  // more done than asked is not more than all of it
  assert.equal(compliance({ sess: { on: 5, of: 3 } }).pct, 100);
});

test('where a check-in stands this week', () => {
  const s = (k, since = 1, every = 1, set = true) => ckStand({ set, k, since, every });
  assert.equal(s('wait'), 'in');
  assert.equal(s('done', 0), 'done');
  assert.equal(s('done', 1), 'due'); // last week's was answered; this week's is still to come
  assert.equal(s('due'), 'due');
  assert.equal(s('sent'), 'due');
  assert.equal(s('late', 1), 'over');
  assert.equal(s('late', 2), 'missed');
  assert.equal(s('late', 2, 2), 'over'); // every two weeks: two weeks on is only overdue
  assert.equal(s('late', 999), 'over'); // none has ever come in: overdue, not a missed one
  assert.equal(s('none', 999, 1, false), '');
  assert.equal(s('off'), '');
  // one that came in still waits for the coach, whether or not a form is set now
  assert.equal(s('wait', 0, 1, false), 'in');
});

test("the day's numbers: due is everyone asked, and the rest are its parts", () => {
  assert.deepEqual(ckTally(['in', 'in', 'done', 'over', 'missed', 'due', '', '']), {
    due: 6,
    in: 2,
    done: 1,
    over: 1,
    missed: 1,
  });
  assert.deepEqual(ckTally([]), { due: 0, in: 0, done: 0, over: 0, missed: 0 });
});

test('the brief says only what is counted', () => {
  const none = { in: 0, over: 0, missed: 0 };
  assert.deepEqual(briefLines({ tally: none, red: [], amber: [], unset: 0, total: 0 }), [
    'No clients on the board yet.',
  ]);
  assert.deepEqual(briefLines({ tally: none, red: [], amber: [], unset: 0, total: 4 }), [
    'Everyone is on track, and nothing is waiting for you.',
  ]);
  const l = briefLines({
    tally: { in: 1, over: 2, missed: 1 },
    red: ['Darragh'],
    amber: ['Seán', 'Orla', 'Emma', 'Niamh', 'Ciara'],
    unset: 3,
    total: 9,
  });
  assert.equal(l.length, 5);
  assert.equal(l[0], '1 check-in is in and waiting for your reply.');
  assert.equal(l[1], 'Darragh is under Book a call.');
  assert.equal(l[2], '1 client has missed a check-in altogether.');
  assert.equal(l[3], '2 check-ins are overdue.');
  assert.equal(l[4], 'Seán, Orla and Emma and 2 more are under Check in.');
  // every colour still Ember's: said once
  assert.match(
    briefLines({ tally: none, red: [], amber: [], unset: 2, total: 2 }).join(' '),
    /Every colour is Ember's suggestion until you set your own\./,
  );
});
