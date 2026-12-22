// Messages and files on their way: nothing lost, nothing there twice (src/app/outgoing.js).
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { sendQueue } from '../src/app/outgoing.js';

const open = [];
afterEach(() => open.splice(0).forEach(q => q.stop()));

/* a server that knows an id it has seen, and a device two tabs or two visits can share */
function world() {
  const store = new Map(),
    files = new Map(),
    w = {
      full: false,
      online: true,
      arrived: [], // what the server holds, in the order it came
      tries: 0,
      fail: () => null, // given the item: 'before' (never got there), 'after' (got there, answer lost), or a code
      uploads: 0,
      dropped: [],
      told: [],
      store,
      disk: {
        get: k => (store.has(k) ? JSON.parse(store.get(k)) : null),
        set: (k, v) => (w.full ? false : (store.set(k, JSON.stringify(v)), true)),
        del: k => void store.delete(k),
        keys: p => [...store.keys()].filter(k => k.startsWith(p)),
      },
      files: {
        put: async (id, b) => (files.set(id, b), true),
        get: async id => files.get(id) || null,
        del: async id => void files.delete(id),
      },
      open(more = {}) {
        const q = sendQueue({
          disk: w.disk,
          uid: 'u',
          files: w.files,
          online: () => w.online,
          waits: [15],
          upload: async () => void w.uploads++,
          async send(x) {
            w.tries++;
            await new Promise(r => setTimeout(r, 2));
            const f = w.fail(x);
            if (f === 'before') throw { code: 'unavailable' };
            if (f && f !== 'after') throw { code: f };
            if (!w.arrived.some(y => y.cid === x.cid)) w.arrived.push(x);
            if (f === 'after') throw { code: 'unavailable' };
          },
          drop: x => w.dropped.push(x.cid),
          changed: (x, how) => w.told.push(how),
          ...more,
        });
        open.push(q);
        return q;
      },
    };
  return w;
}
const m = (t, to = 'l1') => ({ k: 'm', to, t });
const words = w => w.arrived.map(x => x.t);
const until = async f => {
  for (let i = 0; i < 200 && !f(); i++) await new Promise(r => setTimeout(r, 5));
  assert.ok(f(), 'did not happen in time');
};

test('a message that goes is no longer kept', async () => {
  const w = world(),
    q = w.open();
  assert.equal((await q.add(m('hello'))).how, 'sent');
  assert.deepEqual(words(w), ['hello']);
  assert.equal(q.waiting(), 0);
  assert.equal(w.store.size, 0);
});

test('the answer is lost after it arrived: tried again, and there once', async () => {
  const w = world(),
    q = w.open();
  let n = 0;
  w.fail = () => (n++ ? null : 'after');
  await q.add(m('once'), null, 1);
  await until(() => q.waiting() === 0);
  assert.ok(w.tries > 1);
  assert.deepEqual(words(w), ['once']);
});

test('written with no signal and closed: the next visit sends it, in order', async () => {
  const w = world();
  w.online = false;
  const a = w.open();
  assert.equal((await a.add(m('first'))).how, 'wait');
  assert.equal((await a.add(m('second'))).how, 'wait');
  assert.equal(w.tries, 0);
  a.stop();
  w.online = true;
  const b = w.open();
  assert.deepEqual(
    b.list('l1').map(x => x.t),
    ['first', 'second'],
  );
  await b.flush();
  assert.deepEqual(words(w), ['first', 'second']);
});

test('a later message never overtakes one still waiting in the same conversation', async () => {
  const w = world(),
    q = w.open();
  let down = true;
  w.fail = x => (down && x.t === 'one' ? 'before' : null);
  await q.add(m('one'), null, 5);
  await q.add(m('two'), null, 5);
  await q.add(m('elsewhere', 'l2'));
  assert.deepEqual(words(w), ['elsewhere']);
  down = false;
  await until(() => q.waiting() === 0);
  assert.deepEqual(words(w), ['elsewhere', 'one', 'two']);
});

test('two tabs sending the same waiting message: it is there once', async () => {
  const w = world();
  w.online = false;
  const a = w.open(),
    b = w.open();
  await a.add(m('shared'));
  w.online = true;
  await Promise.all([a.flush(), b.flush()]);
  assert.deepEqual(words(w), ['shared']);
  assert.equal(b.waiting(), 0);
});

test('refused while the writer waits: they are told why and it is not kept', async () => {
  const w = world(),
    q = w.open();
  w.fail = () => 'closed_link';
  const r = await q.add(m('too late'));
  assert.equal(r.how, 'bad');
  assert.equal(r.why, 'closed_link');
  assert.equal(q.waiting(), 0);
});

test('refused later: kept and marked, holds up nothing else, and can be tried again', async () => {
  const w = world(),
    q = w.open();
  w.online = false;
  const { cid } = await q.add(m('refused'));
  w.online = true;
  w.fail = x => (x.t === 'refused' ? 'closed_link' : null);
  await q.flush();
  assert.equal(q.list()[0].bad, 'closed_link');
  await q.add(m('after it'));
  assert.deepEqual(words(w), ['after it']);
  w.fail = () => null;
  await q.again(cid);
  assert.deepEqual(words(w), ['after it', 'refused']);
  assert.equal(q.waiting(), 0);
});

test('a file goes up once, and words written after it do not wait for it', async () => {
  const w = world();
  let let_go;
  const slow = new Promise(r => (let_go = r)),
    q = w.open({ upload: async () => (w.uploads++, slow) });
  const file = q.add({ ...m('a video'), path: 'p/1', bk: 'b' }, new Blob(['x']), 0);
  await until(() => w.uploads === 1);
  assert.equal((await q.add(m('words'), null, 5)).how, 'wait'); // the round under way is waiting on the file
  let n = 0;
  w.fail = x => (x.path && !n++ ? 'after' : null);
  let_go();
  await file;
  await until(() => q.waiting() === 0);
  assert.equal(w.uploads, 1, 'not uploaded again for a lost answer');
  assert.equal(w.arrived.length, 2);
});

test('a file no longer on the device is said, not tried for ever', async () => {
  const w = world(),
    q = w.open();
  w.online = false;
  await q.add({ ...m(''), path: 'p/1' }, new Blob(['x']));
  await w.files.del(q.list()[0].cid);
  w.online = true;
  await q.flush();
  assert.equal(q.list()[0].bad, 'lost');
});

test('a full device: it is held while the page is open and still sent', async () => {
  const w = world(),
    q = w.open();
  w.full = true;
  w.online = false;
  await q.add(m('held'));
  assert.equal(q.waiting(), 1);
  w.online = true;
  await q.flush();
  assert.deepEqual(words(w), ['held']);
  assert.equal(q.waiting(), 0);
});

test('seen in the server’s own list: no longer kept', async () => {
  const w = world(),
    q = w.open();
  w.online = false;
  const { cid } = await q.add(m('seen'));
  q.arrived([null, 'someone-elses', cid]);
  assert.equal(q.waiting(), 0);
});
