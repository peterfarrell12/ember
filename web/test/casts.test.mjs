// Broadcasts on the server: who a broadcast is for as the server keeps it, the week Skip skips, the move from
// the coach's own record, and the few words about email copies.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  castResolve,
  castSame,
  castNextDate,
  castLegacy,
  castMailSum,
  castMailWhy,
  castTpl,
  CAST_STARTERS,
  TPL_MAX,
} from '../src/app/casts.js';

const CL = [
  { link: 'a', name: 'Aoife Byrne', tags: ['January'] },
  { link: 'b', name: 'Bee', tags: [] },
  { link: 'c', name: 'Cian Ó Murchú', tags: ['January'], arch: true },
  { link: 'd', name: '', tags: [] },
];

test('everyone: the server keeps who to leave out, so a new client is reached without the coach opening Ember', () => {
  const r = castResolve({ all: true }, CL);
  assert.equal(r.everyone, true);
  assert.deepEqual(r.links, ['c']);
  assert.deepEqual(r.names, { a: 'Aoife', b: 'Bee', c: 'Cian' });
});

test('a tag or chosen clients: the links themselves, never an archived client, never the tag', () => {
  const r = castResolve({ all: false, tags: ['January'], ids: ['b'] }, CL);
  assert.equal(r.everyone, false);
  assert.deepEqual(r.links, ['a', 'b']);
  assert.ok(!JSON.stringify(r).includes('January'));
  assert.deepEqual(castResolve({ all: false, tags: [], ids: [] }, CL).links, []);
});

test('only what differs is sent again', () => {
  const r = castResolve({ all: false, ids: ['a', 'b'] }, CL);
  assert.ok(castSame({ everyone: false, links: ['b', 'a'], names: { b: 'Bee', a: 'Aoife', c: 'Cian' } }, r));
  assert.ok(!castSame({ everyone: false, links: ['a'], names: r.names }, r));
  assert.ok(!castSame({ everyone: true, links: ['a', 'b'], names: r.names }, r));
  assert.ok(!castSame({ everyone: false, links: ['a', 'b'], names: { a: 'Aoife' } }, r));
});

test('the next time a weekly broadcast falls, on the coach’s own clock', () => {
  const mon9 = new Date(2026, 11, 14, 9, 0); // Monday 14 December 2026, 09:00
  assert.equal(castNextDate(0, '10:00', mon9), '2026-12-14', 'later today');
  assert.equal(castNextDate(0, '07:00', mon9), '2026-12-21', 'gone today: next week');
  assert.equal(castNextDate(4, '07:00', mon9), '2026-12-18', 'Friday');
  assert.equal(castNextDate(6, '23:59', mon9), '2026-12-20', 'Sunday');
});

test('what the coach’s record kept moves once, each with an id of its own', () => {
  const list = castLegacy(
    [{ id: 'x1', at: Date.UTC(2026, 11, 10), text: 'Hi {name}', to: ['a', 'b'], n: 'Guide' }],
    [{ id: 'w1', text: 'Weekly', aud: { all: false, ids: ['a'] }, wd: 2, tm: '08:00', q: '2026-12-16T08:00:00.000Z' }],
    aud => castResolve(aud, CL),
  );
  assert.equal(list.length, 2);
  assert.deepEqual(list[0], {
    legacy: 'x1',
    body: 'Hi {name}',
    at: '2026-12-10T00:00:00.000Z',
    to: ['a', 'b'],
    n: 'Guide',
  });
  assert.equal(list[1].legacy, 'w:w1');
  assert.deepEqual(list[1].week, { wd: 2, tm: '08:00', q: '2026-12-16T08:00:00.000Z' });
  assert.deepEqual(list[1].links, ['a']);
  assert.equal(list[1].everyone, false);
  assert.deepEqual(
    castLegacy([{ id: '', text: 'x' }, null], [], () => ({})),
    [],
  );
});

test('email copies are summed up in a few words, and nothing is said when none was asked for', () => {
  assert.equal(castMailSum([null, null]), '');
  assert.equal(
    castMailSum(['q', 'q', 'no_consent', 'suppressed', 'no_consent']),
    'Emailed 2 · 2 not agreed to email · 1 unsubscribed',
  );
  assert.equal(castMailWhy('email_off'), 'email not switched on');
  assert.equal(castMailWhy('nonsense'), '');
});

test('templates: a name from the first words, Ember’s starters make no claims', () => {
  const t = castTpl('Morning {name}, no sessions on the bank holiday Monday, back on Tuesday.', 'i1', true, 't1');
  assert.deepEqual(t, {
    id: 't1',
    n: 'Morning no sessions on the bank',
    text: 'Morning {name}, no sessions on the bank holiday Monday, back on Tuesday.',
    item: 'i1',
    email: true,
  });
  assert.ok(TPL_MAX >= 10);
  for (const s of CAST_STARTERS) {
    assert.ok(s.text.length <= 2000 && s.text.includes('{name}'), s.id);
    assert.doesNotMatch(s.text, /guarantee|lose \d|kg|weight|results|!/i, 'no claims and no figures: ' + s.id);
  }
});
