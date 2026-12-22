// Unit tests for the Supabase Store backend, against a stand-in client. No network.
//   node --test web/test
import test from 'node:test';
import assert from 'node:assert/strict';
import { supabaseBackend, storeError } from '../src/app/backend-supabase.js';

/** A tiny in-memory user_docs that understands the handful of query-builder calls the backend makes. */
function fakeClient({ fail } = {}) {
  const rows = [];
  const calls = [];
  let clock = 0;
  const now = () => '2026-12-22T06:00:00.' + String(++clock).padStart(6, '0') + '+00:00';
  const from = table => {
    assert.equal(table, 'user_docs');
    const q = { op: 'select', filters: {}, cols: '', row: null, gt: '', single: false, max: Infinity, or: () => true };
    const run = async () => {
      calls.push({ op: q.op, ...q.filters });
      if (fail) return fail(q);
      const match = r =>
        Object.entries(q.filters).every(([k, v]) => (Array.isArray(v) ? v.includes(r[k]) : r[k] === v)) && q.or(r);
      if (q.op === 'insert') {
        const { user_id: u, kind, id } = q.row;
        if (rows.some(r => r.user_id === u && r.kind === kind && r.id === id))
          return { data: null, error: { code: '23505', message: 'duplicate key value' }, status: 409 };
        rows.push({ ...q.row, updated_at: now() });
        return { data: [rows.at(-1)], error: null, status: 201 };
      }
      if (q.op === 'update') {
        const found = rows.filter(match);
        for (const r of found) Object.assign(r, q.row, { updated_at: now() });
        return { data: found, error: null, status: 200 };
      }
      if (q.op === 'upsert') {
        const i = rows.findIndex(r => r.user_id === q.row.user_id && r.kind === q.row.kind && r.id === q.row.id);
        if (i >= 0) rows[i] = { ...q.row, updated_at: now() };
        else rows.push({ ...q.row, updated_at: now() });
        return { data: null, error: null };
      }
      if (q.op === 'delete') {
        for (let i = rows.length - 1; i >= 0; i--) if (match(rows[i])) rows.splice(i, 1);
        return { data: null, error: null };
      }
      const found = rows.filter(r => match(r) && r.updated_at > q.gt).slice(0, q.max);
      return { data: q.single ? found[0] || null : found, error: null };
    };
    const b = {
      select: cols => ((q.cols = cols), b),
      insert: row => ((q.op = 'insert'), (q.row = structuredClone(row)), b),
      update: row => ((q.op = 'update'), (q.row = structuredClone(row)), b),
      gt: (k, v) => ((q.gt = v), b),
      order: () => b,
      upsert: row => ((q.op = 'upsert'), (q.row = structuredClone(row)), b),
      delete: () => ((q.op = 'delete'), b),
      eq: (k, v) => ((q.filters[k] = v), b),
      in: (k, v) => ((q.filters[k] = v), b),
      or: said => {
        const day = /^kind\.in\.\(profile,meta\),and\(kind\.eq\.days,id\.eq\.([\d-]+)\)$/.exec(said);
        assert.ok(day, 'the one shape the app asks for: ' + said);
        q.or = r => ['profile', 'meta'].includes(r.kind) || (r.kind === 'days' && r.id === day[1]);
        return b;
      },
      limit: n => ((q.max = n), b),
      maybeSingle: () => ((q.single = true), b),
      then: (ok, bad) => run().then(ok, bad),
    };
    return b;
  };
  return { from, rows, calls };
}

test('a document round-trips, and the profile uses the empty id', async () => {
  const c = fakeClient();
  const b = supabaseBackend(c, 'u1');
  assert.equal(await b.read('profile'), null);
  const at = await b.write('profile', '', { xp: 10 }, { at: null, w: ['w1'] });
  assert.deepEqual(c.rows[0], {
    user_id: 'u1',
    kind: 'profile',
    id: '',
    data: { xp: 10, _w: ['w1'] },
    updated_at: at,
  });
  assert.deepEqual(await b.read('profile'), { id: '', data: { xp: 10 }, at, w: ['w1'] });
});

test('a write goes in only where the account still holds what it was made from', async () => {
  const c = fakeClient();
  const b = supabaseBackend(c, 'u1');
  const one = await b.write('days', '2026-11-19', { w: 500 }, { at: null, w: ['a'] });
  assert.equal(await b.write('days', '2026-11-19', { w: 1 }, { at: null, w: ['b'] }), null, 'it is there already');
  const two = await b.write('days', '2026-11-19', { w: 750 }, { at: one, w: ['c', 'a'] });
  assert.ok(two > one);
  assert.equal(await b.write('days', '2026-11-19', { w: 2 }, { at: one, w: ['d'] }), null, 'it has moved on');
  assert.equal(c.rows.length, 1);
  assert.deepEqual((await b.read('days', '2026-11-19')).data, { w: 750 });
});

test('what was written after a moment is named, without what is in it', async () => {
  const c = fakeClient();
  const b = supabaseBackend(c, 'u1');
  const one = await b.write('days', 'd', { w: 500 }, { at: null, w: [] });
  const two = await b.write('profile', '', { xp: 1 }, { at: null, w: [] });
  assert.deepEqual(await b.since(one), [{ kind: 'profile', id: '', at: two }]);
});

test('list returns only that kind, each with its id', async () => {
  const c = fakeClient();
  const b = supabaseBackend(c, 'u1');
  await b.set('foods', 'a', { n: 'Soda bread' });
  await b.set('foods', 'b', { n: 'Brown sauce' });
  await b.set('recipes', 'r', { n: 'Stew' });
  assert.deepEqual(
    (await b.readAll('foods')).map(r => [r.id, r.data.n]),
    [
      ['a', 'Soda bread'],
      ['b', 'Brown sauce'],
    ],
  );
});

test('remove deletes one document and is harmless when it is already gone', async () => {
  const c = fakeClient();
  const b = supabaseBackend(c, 'u1');
  await b.set('foods', 'a', { n: 'Soda bread' });
  await b.remove('foods', 'a');
  await b.remove('foods', 'a');
  assert.equal(await b.read('foods', 'a'), null);
});

test('nothing filters by user in the query: that is the database policy`s job', async () => {
  const c = fakeClient();
  const b = supabaseBackend(c, 'u1');
  await b.read('days', '2026-11-19');
  assert.deepEqual(c.calls[0], { op: 'select', kind: 'days', id: '2026-11-19' });
});

test('a dropped connection is reported as "unavailable" so Store retries', async () => {
  const thrown = supabaseBackend(fakeClient({ fail: () => Promise.reject(new TypeError('Failed to fetch')) }), 'u1');
  await assert.rejects(thrown.write('days', 'd', {}, { at: null, w: [] }), e => e.code === 'unavailable');
  const busy = supabaseBackend(
    fakeClient({ fail: async () => ({ data: null, error: { message: 'busy', status: 503 } }) }),
    'u1',
  );
  await assert.rejects(busy.read('days', 'd'), e => e.code === 'unavailable');
});

test('a refusal is final, not retried', async () => {
  const denied = supabaseBackend(
    fakeClient({
      fail: async () => ({
        data: null,
        error: { message: 'new row violates row-level security policy', code: '42501' },
        status: 403,
      }),
    }),
    'u1',
  );
  await assert.rejects(
    denied.write('days', 'd', {}, { at: null, w: [] }),
    e => e.code === 'failed' && e.status === 403,
  );
  assert.equal(storeError({ status: 401, message: 'JWT expired' }).code, 'auth');
  assert.equal(storeError({ status: 400, message: 'bad request' }).code, 'failed');
});

test('opening asks three questions for everything the first screen needs, and answers as read and readAll do', async () => {
  const c = fakeClient();
  const b = supabaseBackend(c, 'u1');
  await b.set('profile', undefined, { xp: 10 });
  await b.set('meta', 'shop', { rows: [] });
  await b.set('days', '2026-12-21', { w: 500 });
  await b.set('days', '2026-12-20', { w: 250 });
  await b.set('foods', 'a', { n: 'Soda bread' });
  await b.set('recipes', 'r', { n: 'Stew' });
  await b.set('cl', 'x', { n: 'Aoife' });
  c.calls.length = 0;
  const from = b.opening('2026-12-21');
  assert.deepEqual(await from('profile'), await b.read('profile'));
  assert.deepEqual((await from('meta', 'shop')).data, { rows: [] });
  assert.equal(await from('meta', 'cycle'), null, 'a document that does not exist');
  assert.deepEqual((await from('days', '2026-12-21')).data, { w: 500 });
  assert.deepEqual(await from('foods'), await b.readAll('foods'));
  assert.deepEqual(
    (await from('recipes')).map(r => [r.id, r.data.n]),
    [['r', 'Stew']],
  );
  assert.deepEqual(await from('programs'), []);
  assert.deepEqual(
    (await from('cl')).map(r => [r.id, r.data.n]),
    [['x', 'Aoife']],
  );
  assert.equal(from('days', '2026-12-20'), null, 'another day was not asked for');
  assert.equal(from('drafts'), null, 'nor was a kind the first screen does not need');
  assert.equal(c.calls.length, 5, 'three together, and the two compared with above');
});

test('opening leaves a kind that may not have come whole to its own question', async () => {
  const c = fakeClient();
  const b = supabaseBackend(c, 'u1');
  for (let i = 0; i < 999; i++) await b.set('foods', 'f' + i, { n: 'Food ' + i });
  await b.set('programs', 'p', { n: 'Strength' });
  await b.set('recipes', 'r', { n: 'Stew' });
  assert.deepEqual(
    (await b.opening('2026-12-21')('recipes')).map(r => r.data.n),
    ['Stew'],
  );
});

test('opening with no connection says so to whoever reads, as read does', async () => {
  const b = supabaseBackend(fakeClient({ fail: () => Promise.reject(new TypeError('Failed to fetch')) }), 'u1');
  await assert.rejects(b.opening('2026-12-21')('profile'), e => e.code === 'unavailable');
});
