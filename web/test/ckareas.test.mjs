// A check-in read by area, and a reply written in parts: worked out on the device from words, no AI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CK_ORDER, ckAreaOf, ckByArea, ckJoinReply, ckSplitReply, ckAreaName } from '../src/app/ckareas.js';

test('questions go to the area their words name', () => {
  const cases = {
    'How did the week go overall?': 'mood',
    'How did the week go, 1 to 5?': 'mood',
    'What went well?': 'words',
    'What got in the way?': 'words',
    'How was your energy?': 'sleep',
    'Sleep, 1 to 5': 'sleep',
    'How many hours do you sleep on a typical night?': 'sleep',
    'What do you usually eat on a normal day?': 'food',
    'Did you hit your protein?': 'food',
    'How many sessions did you get done?': 'train',
    'Where will you train?': 'train',
    'Any injuries, pain or conditions I should know about?': 'body',
    'Weight this morning': 'body',
    'How would you rate your stress at the moment?': 'mood',
    'Anything you want to change next week?': 'words',
    'How was the rest of the week?': 'mood',
  };
  for (const [q, id] of Object.entries(cases)) assert.equal(ckAreaOf(q), id, q);
});

test('every area is listed in order, with its answers', () => {
  const g = ckByArea([
    { q: 'What went well?', a: 'All of it' },
    { q: 'Energy, 1 to 5', a: '4' },
    { q: 'Sleep, 1 to 5', a: '3' },
  ]);
  assert.deepEqual(
    g.map(x => x.id),
    CK_ORDER,
  );
  assert.deepEqual(CK_ORDER, ['food', 'train', 'body', 'sleep', 'mood', 'words']);
  assert.equal(g.find(x => x.id === 'sleep').answers.length, 2);
  assert.equal(g.find(x => x.id === 'words').answers[0].a, 'All of it');
  assert.equal(g.find(x => x.id === 'food').answers.length, 0);
  assert.equal(ckAreaName('train'), 'Training');
  assert.equal(ckAreaName('nope'), '');
});

test('a reply in parts reads as a letter and comes apart again', () => {
  const text = ckJoinReply('Great week.\n\nKeep going.', {
    train: 'Four of four.',
    food: 'Friday was fine.\n\nLunch first next time.',
    mood: '  ',
  });
  assert.equal(
    text,
    'Great week.\n\nKeep going.\n\nFood:\nFriday was fine.\n\nLunch first next time.\n\nTraining:\nFour of four.',
  );
  assert.deepEqual(ckSplitReply(text), {
    overall: 'Great week.\n\nKeep going.',
    parts: { food: 'Friday was fine.\n\nLunch first next time.', train: 'Four of four.' },
  });
});

test('a reply written before parts is all overall', () => {
  assert.deepEqual(ckSplitReply('Nice work: keep it up.\nTalk Friday.'), {
    overall: 'Nice work: keep it up.\nTalk Friday.',
    parts: {},
  });
  assert.deepEqual(ckSplitReply('Sleep and energy:\nBed by 11.'), { overall: '', parts: { sleep: 'Bed by 11.' } });
  assert.equal(ckJoinReply('', {}), '');
});
