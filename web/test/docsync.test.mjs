// Saving on a bad signal, with the app closed half-way and with one account on two devices (src/app/docsync.js).
// The account is a small stand-in that writes and answers as the user_docs table does; the signal can be cut before a
// write arrives, or after it arrived and before its answer came back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { docSync, newerAt } from '../src/app/docsync.js';

const open = [];
test.afterEach(() => open.splice(0).forEach(s => s.stop()));
const plain = o => JSON.parse(JSON.stringify(o ?? null));
const soon = () => new Promise(r => setTimeout(r, 5));
const until = async (what, ok) => {
  for (let i = 0; i < 400; i++) {
    if (await ok()) return;
    await soon();
  }
  assert.fail('waited too long for: ' + what);
};

function account() {
  const rows = new Map();
  let clock = Date.parse('2026-12-22T06:00:00Z');
  const now = () => new Date((clock += 1000)).toISOString().replace('Z', '+00:00');
  const k = (kind, id) => kind + '/' + (id || '');
  const row = (key, r) => ({ id: key.slice(key.indexOf('/') + 1), ...plain(r) });
  /** One device's way to it. cut: 'off' nothing gets there, 'reply' it gets there and the answer is lost. */
  const line = () => {
    const net = { cut: '', writes: 0, refuse: null };
    const by = async run => {
      await soon();
      if (net.cut === 'off') throw { code: 'unavailable' };
      const r = run();
      await soon();
      if (net.cut === 'reply') throw { code: 'unavailable' };
      return r;
    };
    const server = {
      read: (kind, id) => by(() => (rows.has(k(kind, id)) ? row(k(kind, id), rows.get(k(kind, id))) : null)),
      readAll: kind => by(() => [...rows].filter(([x]) => x.startsWith(kind + '/')).map(([x, r]) => row(x, r))),
      since: from =>
        by(() =>
          [...rows]
            .filter(([, r]) => newerAt(r.at, from))
            .map(([x, r]) => ({ kind: x.split('/')[0], id: x.split('/')[1], at: r.at })),
        ),
      opening: () => () => null,
      write: (kind, id, data, { at, w }) =>
        by(() => {
          if (net.refuse) throw { code: 'failed', status: 400 };
          const was = rows.get(k(kind, id));
          if ((was ? was.at : null) !== at) return null;
          net.writes++;
          const r = { data: plain(data), at: now(), w };
          rows.set(k(kind, id), r);
          return r.at;
        }),
      remove: (kind, id) => by(() => void rows.delete(k(kind, id))),
    };
    return { net, server };
  };
  return { rows, line, data: (kind, id) => plain((rows.get(k(kind, id)) || {}).data) };
}
function storage(room = Infinity) {
  const m = new Map();
  const size = () => [...m.values()].reduce((s, v) => s + v.length, 0);
  return {
    m,
    get: k => (m.has(k) ? JSON.parse(m.get(k)) : null),
    has: k => m.has(k),
    set(k, v) {
      const s = JSON.stringify(v),
        was = m.get(k);
      m.delete(k);
      if (size() + s.length > room) {
        if (was !== undefined) m.set(k, was);
        return false;
      }
      m.set(k, s);
      return true;
    },
    del: k => void m.delete(k),
    keys: p => [...m.keys()].filter(k => k.startsWith(p)),
  };
}
/** The app on one device: what is on its screen, its storage and its connection. */
async function device(acc, { disk = storage(), cut = '' } = {}) {
  const { net, server } = acc.line();
  net.cut = cut;
  const mem = {},
    came = [],
    refused = [];
  const sync = docSync({
    server,
    disk,
    uid: 'u1',
    live: (kind, id) => {
      const k = kind + '/' + id;
      return k in mem ? { get: () => mem[k], set: v => (mem[k] = v) } : null;
    },
    came: l => came.push(...l.map(x => x.kind + '/' + x.id)),
    refused: e => refused.push(e),
    online: () => net.cut !== 'off',
  });
  open.push(sync);
  await sync.resume(300);
  return {
    net,
    disk,
    mem,
    came,
    refused,
    sync,
    async open(kind, id = '', empty = {}) {
      const d = await sync.get(kind, id);
      return (mem[kind + '/' + id] = { ...plain(empty), ...(d || {}) });
    },
    change(kind, id, f) {
      const o = mem[kind + '/' + id];
      f(o);
      sync.put(kind, id, o);
    },
    back() {
      net.cut = '';
      sync.wake();
    },
    sent: () => until('everything sent', () => (sync.wake(), !sync.waiting() && !sync.state.busy)),
  };
}
const D = '2026-12-22';
const none = { e: [], w: 0 };
const eat = id => d => d.e.push({ id });
const ids = d =>
  d.e
    .map(e => e.id)
    .sort()
    .join('');

test('two devices on one account add to each other', async () => {
  const acc = account();
  const phone = await device(acc),
    laptop = await device(acc);
  await phone.open('days', D, none);
  await laptop.open('days', D, none);
  phone.change('days', D, eat('a'));
  await phone.sent();
  laptop.change('days', D, d => (eat('b')(d), (d.w += 250)));
  await laptop.sent();
  assert.equal(ids(acc.data('days', D)), 'ab');
  assert.equal(ids(laptop.mem['days/' + D]), 'ab', 'what the phone added is on the laptop`s screen');
  phone.change('days', D, d => (d.w += 250));
  await phone.sent();
  assert.deepEqual([ids(acc.data('days', D)), acc.data('days', D).w], ['ab', 500]);
  assert.equal(phone.mem['days/' + D].w, 500);
  // a food taken off stays off on both
  phone.change('days', D, d => (d.e = d.e.filter(e => e.id !== 'a')));
  await phone.sent();
  await laptop.sync.pull();
  laptop.change('days', D, eat('c'));
  await laptop.sent();
  assert.equal(ids(acc.data('days', D)), 'bc');
});

test('another device`s change comes in by itself, and only that is read', async () => {
  const acc = account();
  const phone = await device(acc),
    laptop = await device(acc);
  await phone.open('meta', 'train', { log: [] });
  phone.change('meta', 'train', t => t.log.push({ id: 1 }));
  await phone.sent();
  await laptop.open('meta', 'train');
  await laptop.sync.pull();
  assert.deepEqual(laptop.came, [], 'nothing new');
  phone.change('meta', 'train', t => t.log.push({ id: 2 }));
  await phone.sent();
  laptop.mem['meta/train'].log.push({ id: 3 }); // something not saved yet
  await laptop.sync.pull();
  assert.deepEqual(laptop.came, ['meta/train']);
  assert.deepEqual(laptop.mem['meta/train'].log.map(x => x.id).sort(), [1, 2, 3]);
  laptop.change('meta', 'train', () => {});
  await laptop.sent();
  assert.deepEqual(
    acc
      .data('meta', 'train')
      .log.map(x => x.id)
      .sort(),
    [1, 2, 3],
  );
});

test('a write whose answer was lost is not added twice', async () => {
  const acc = account();
  const phone = await device(acc),
    laptop = await device(acc);
  await phone.open('days', D, none);
  phone.change('days', D, d => (d.w += 250));
  await phone.sent();
  await laptop.open('days', D, none);
  phone.net.cut = 'reply';
  phone.change('days', D, d => (d.w += 250)); // arrives, and the phone is not told
  await until('it arrived', () => acc.data('days', D).w === 500);
  // and in the meantime the laptop, which has not heard of it, adds its own
  laptop.change('days', D, d => (d.w += 1000));
  await laptop.sent();
  assert.equal(acc.data('days', D).w, 1500);
  phone.back();
  await phone.sent();
  assert.equal(acc.data('days', D).w, 1500);
  assert.equal(phone.mem['days/' + D].w, 1500);
  // the same, with another change made on top before the phone heard back
  phone.net.cut = 'reply';
  phone.change('days', D, d => (d.w += 1));
  await until('it arrived', () => acc.data('days', D).w === 1501);
  phone.change('days', D, d => (d.w += 1));
  phone.back();
  await phone.sent();
  assert.equal(acc.data('days', D).w, 1502);
});

test('what was logged offline survives the app being closed, and goes in beside what another device saved', async () => {
  const acc = account();
  const phone = await device(acc),
    laptop = await device(acc);
  await phone.open('days', D, none);
  phone.change('days', D, d => (eat('a')(d), (d.w = 250)));
  await phone.sent();
  await laptop.open('days', D, none);
  phone.net.cut = 'off';
  phone.change('days', D, d => (eat('b')(d), (d.w += 250)));
  phone.change('days', D, eat('c'));
  assert.equal(phone.sync.waiting(), 1);
  laptop.change('days', D, d => (eat('x')(d), (d.w += 500)));
  await laptop.sent();
  // closed, and opened again with still no signal: it is all there
  const again = await device(acc, { disk: phone.disk, cut: 'off' });
  assert.equal(ids(await again.open('days', D, none)), 'abc');
  again.change('days', D, eat('d'));
  // and once more, with a signal
  const last = await device(acc, { disk: phone.disk });
  await last.open('days', D, none);
  await last.sent();
  assert.equal(ids(acc.data('days', D)), 'abcdx');
  assert.equal(acc.data('days', D).w, 1000);
  assert.equal(ids(last.mem['days/' + D]), 'abcdx');
});

test('closed between a write arriving and its answer: opened again, it is not added twice', async () => {
  const acc = account();
  const phone = await device(acc);
  await phone.open('days', D, none);
  phone.change('days', D, d => (d.w = 250));
  await phone.sent();
  phone.net.cut = 'reply';
  phone.change('days', D, d => (d.w += 250));
  await until('it arrived', () => acc.data('days', D).w === 500);
  await until('the phone gave up', () => phone.sync.state.offline);
  phone.change('days', D, d => (d.w += 250)); // noted, not sent
  const again = await device(acc, { disk: phone.disk });
  await again.open('days', D, none);
  await again.sent();
  assert.equal(acc.data('days', D).w, 750);
});

test('an answer that was overtaken does not put an older day back', async () => {
  const acc = account();
  const phone = await device(acc);
  await phone.open('days', D, none);
  phone.change('days', D, eat('a'));
  await phone.sent();
  const reading = phone.sync.get('days', D);
  phone.change('days', D, eat('b'));
  assert.equal(ids(await reading), 'ab');
  const list = phone.sync.list('days');
  phone.change('days', D, eat('c'));
  assert.equal(ids((await list)[0]), 'abc');
  await phone.sent();
});

test('an older copy of a day on screen is not taken for the newest one read', async () => {
  const acc = account();
  const phone = await device(acc),
    laptop = await device(acc);
  await phone.open('days', D, none);
  phone.change('days', D, eat('a'));
  await phone.sent();
  await laptop.open('days', D, none);
  phone.change('days', D, eat('b'));
  await phone.sent();
  await laptop.sync.list('days'); // read again for a chart
  await laptop.sync.get('days', D);
  laptop.change('days', D, eat('c')); // the one on screen never had b
  await laptop.sent();
  assert.equal(ids(acc.data('days', D)), 'abc');
});

test('a refusal keeps what was written, and it is tried again', async () => {
  const acc = account();
  const phone = await device(acc);
  await phone.open('days', D, none);
  phone.net.refuse = true;
  phone.change('days', D, eat('a'));
  await until('told', () => phone.refused.length === 1);
  assert.ok(phone.sync.state.failed);
  assert.equal(phone.sync.waiting(), 1);
  phone.net.refuse = null;
  await phone.sent();
  assert.ok(!phone.sync.state.failed);
  assert.equal(ids(acc.data('days', D)), 'a');
});

test('removing, and putting back', async () => {
  const acc = account();
  const phone = await device(acc);
  await phone.open('foods', 'f', { n: 'Soda bread' });
  phone.change('foods', 'f', () => {});
  await phone.sent();
  assert.deepEqual(plain(await phone.sync.list('foods')), [{ n: 'Soda bread', id: 'f' }]);
  phone.net.cut = 'off';
  phone.sync.del('foods', 'f');
  assert.deepEqual(await phone.sync.list('foods'), []);
  assert.equal(await phone.sync.get('foods', 'f'), null);
  phone.back();
  await phone.sent();
  assert.equal(acc.data('foods', 'f'), null);
  phone.sync.put('foods', 'f', { n: 'Soda bread' });
  await phone.sent();
  assert.deepEqual(acc.data('foods', 'f'), { n: 'Soda bread' });
});

test('with the device full, copies kept for offline make room for what has not been sent', async () => {
  const acc = account();
  const disk = storage(4000);
  const phone = await device(acc, { disk });
  for (let i = 10; i < 20; i++) {
    await phone.open('days', '2026-12-' + i, { e: [], w: 0, note: 'x'.repeat(250) });
    phone.change('days', '2026-12-' + i, () => {});
    await phone.sent();
  }
  phone.net.cut = 'off';
  await phone.open('days', D, none).catch(() => (phone.mem['days/' + D] = { ...none, e: [] }));
  phone.change('days', D, d => (d.note = 'y'.repeat(1500)));
  assert.ok(!phone.sync.state.full);
  const again = await device(acc, { disk });
  await again.sent();
  assert.equal(acc.data('days', D).note.length, 1500);
});

test('what an older version of the app left unsent is sent, beside what is there', async () => {
  const acc = account();
  const other = await device(acc);
  await other.open('days', D, none);
  other.change('days', D, eat('x'));
  await other.sent();
  const disk = storage();
  disk.set('ember:outbox:u1', { ['days/' + D]: { kind: 'days', id: D, n: 4, data: { e: [{ id: 'a' }], w: 250 } } });
  const phone = await device(acc, { disk });
  await phone.sent();
  assert.equal(ids(acc.data('days', D)), 'ax');
});

test('the database`s times are compared whole', () => {
  assert.ok(newerAt('2026-12-22T06:00:00.12+00:00', '2026-12-22T06:00:00.119999+00:00'));
  assert.ok(newerAt('2026-12-22T06:00:00.000001+00:00', '2026-12-22T06:00:00+00:00'));
  assert.ok(!newerAt('2026-12-22T06:00:00+00:00', '2026-12-22T06:00:00+00:00'));
});
