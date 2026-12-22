// @ts-check
// Saving a signed-in person's documents so that nothing is lost or doubled: on a weak signal, with the app closed
// half-way, or with the same account open on a phone and a computer. Store (01-core.js) hands every read and write
// here; the server's side is backend-supabase.js and the merging merge.js. No screen is drawn from here.
//
// How it holds:
//  - A write is noted on this device before it is sent, and the note goes only when the server has said it has it.
//  - A write names the version it was made from. If the account holds a newer one (another device saved since), the
//    server takes nothing; the newer one is read, the two are put together, and that is sent. What the other device
//    added then comes into what is on this screen as well (live, below).
//  - Every write carries an id of its own, kept with the document (_w, the last few). When the answer to a write is
//    lost on the way back, the id says it arrived after all, so it is not added a second time.
//
// "The version it was made from" has to be the version the object in memory came from, not the newest one read:
// a day can be read again for a chart while an older copy of it is on the screen. So every object given out carries
// a hidden mark (FROM) naming its line, and a line knows the content it last had in common with the server.
import { mergeDocs, sameData } from './merge.js';
import { FROM, clone, withTimeout } from './util.js';

const W_KEPT = 12; // how many write ids a document carries
const LINES = 30; // how many lines are remembered for one document
const SEND_MS = 20000; // no answer to a write in this long: it may or may not have arrived
/* read in long lists only to be looked at: the version is remembered, not a second copy of the content */
const LONG = ['days', 'sessions', 'photos', 'clphotos'];

const rand = () => Math.random().toString(36).slice(2, 10);

/** Whether one of the database's times is later than another. They come with the zeros at the end left off. */
export function newerAt(a, b) {
  if (!a || !b) return !!a;
  const full = s => {
    const m = /^(.{19})(?:\.(\d+))?/.exec(s);
    return m ? m[1] + '.' + (m[2] || '').padEnd(6, '0') : s;
  };
  return full(a) > full(b);
}
/** "Try again later" rather than "no": offline, busy, no answer in time, or a sign-in that has to be renewed. */
export const canWait = e => !!e && ['unavailable', 'timeout', 'auth'].includes(e.code);

/**
 * @typedef {{ at: string | null, data: any, w: string[] }} Row what the server holds: at null when it holds nothing
 * @typedef {{ a?: any, at?: string | null, w?: string[], tried: { w: string, d: any }[] }} Line
 * @typedef {{ kind: string, id: string, n: string, w: string, line: string, data?: any, send?: any, del?: boolean,
 *   tries?: number }} Job
 *
 * @param {object} o
 * @param {any} o.server read, readAll, opening, write, remove, since (supabaseDocs in backend-supabase.js)
 * @param {{ get: (k: string) => any, set: (k: string, v: any) => boolean, has: (k: string) => boolean,
 *   del: (k: string) => void, keys: (prefix: string) => string[] }} o.disk this device's storage
 * @param {string} o.uid whose documents
 * @param {(kind: string, id: string) => null | { get: () => any, set: (v: any) => void }} [o.live] the object the
 *   app is showing for a document, and how to put a newer one in its place. null: it is not on show
 * @param {(what: { kind: string, id: string }[]) => void} [o.came] something of another device's came into live
 * @param {() => void} [o.state] whether everything is saved has changed
 * @param {(e: any, kind: string, id: string) => void} [o.refused] the server said no to a write
 * @param {() => boolean} [o.online]
 */
export function docSync({
  server,
  disk,
  uid,
  live = () => null,
  came = () => {},
  state = () => {},
  refused = () => {},
  online = () => true,
}) {
  const tab = rand();
  let stopped = false,
    seq = 0,
    lineSeq = 0,
    seenTo = ''; // the latest time of any document heard of: what another device changed is asked for from here
  /** @type {Map<string, Row>} */ const srv = new Map();
  /** @type {Map<string, Map<string, Line>>} */ const lines = new Map();
  /** @type {Map<string, { run: boolean, next: Job | null, bad: Job | null }>} */ const queues = new Map();
  /** @type {Map<string, number>} */ const writes = new Map(); // how many writes were begun here, by document
  /** @type {Map<string, string>} */ const pending = new Map(); // the line of the write noted for a document
  const known = new Set(); // the ids of the writes begun or taken on here
  /** @type {(() => void)[]} */ let sleepers = [];
  /** @type {any} */ let first = null;
  const me = { busy: 0, offline: false, failed: false, auth: false, full: false };

  const key = (kind, id) => kind + '/' + (id || '');
  const boxKey = 'ember:outbox:' + uid;
  const baseKey = k => 'ember:base:' + uid + ':' + k;
  const keptKey = (kind, id) => 'ember:kept:' + uid + ':' + kind + (id ? ':' + id : '');
  const box = () => disk.get(boxKey) || {};

  /* ----- this device's storage, which can be full ----- */
  function store(k, v) {
    if (disk.set(k, v)) return true;
    // what has not been sent matters more than the copies kept for opening offline: those make room, oldest first
    const kept = disk.keys('ember:kept:' + uid + ':');
    const days = kept.filter(x => x.startsWith(keptKey('days', '2'))).sort();
    for (const x of [...days, ...kept.filter(x => !days.includes(x) && !x.endsWith(':profile'))]) {
      if (x === k) continue;
      disk.del(x);
      if (disk.set(k, v)) return true;
    }
    return false; // it is held in memory, so it is still sent if the app stays open
  }

  /* ----- lines: which version an object in memory came from ----- */
  function newLine(k, line) {
    const m = lines.get(k) || new Map();
    lines.set(k, m);
    const name = String(++lineSeq);
    m.set(name, { tried: [], ...line });
    for (const x of [...m.keys()].slice(0, Math.max(0, m.size - LINES))) if (x !== pending.get(k)) m.delete(x);
    return name;
  }
  const newest = k => [...(lines.get(k) || new Map()).keys()].pop();
  const lineOf = (k, obj) => {
    const m = lines.get(k),
      name = obj && obj[FROM];
    return m && name && m.has(name) ? name : newest(k);
  };
  const lineAt = (k, name) => (lines.get(k) || new Map()).get(name);
  const mark = (obj, name) => {
    if (obj && typeof obj === 'object' && Object.isExtensible(obj)) obj[FROM] = name;
    return obj;
  };
  const heard = at => {
    if (at && newerAt(at, seenTo)) seenTo = at;
  };
  /* the server holds this. An answer that was overtaken on the way does not replace a newer one */
  function learn(k, row) {
    const was = srv.get(k);
    if (was && was.at && row && !newerAt(row.at, was.at)) return was;
    const now = row || { at: null, data: null, w: [] };
    srv.set(k, now);
    return now;
  }

  /* ----- notes of what has not been sent ----- */
  function note(k, job) {
    const b = box(),
      was = b[k];
    if (was && !job.del && !was.del && !known.has(was.w)) {
      // another tab of this browser left something for the same document: both go
      const base = disk.get(baseKey(k)) || {};
      job.send = mergeDocs(job.kind, base.a, job.data, was.data);
    }
    known.add(job.w);
    b[k] = {
      kind: job.kind,
      id: job.id,
      n: job.n,
      w: job.w,
      ...(job.del ? { del: true } : { data: job.send || job.data }),
    };
    me.full = !store(boxKey, b);
  }
  function unnote(k, n) {
    const b = box();
    if (!b[k] || b[k].n !== n) return false; // a newer write is waiting
    delete b[k];
    disk.set(boxKey, b);
    disk.del(baseKey(k));
    me.full = false;
    return true;
  }
  const saveBase = (k, line) => {
    const last = line.tried[line.tried.length - 1];
    store(baseKey(k), { a: line.a, at: line.at, ...(last ? { tried: [last] } : {}) });
  };

  /* ----- a copy of what was last read or saved, for opening with no connection ----- */
  function keep(kind, id, row) {
    disk.set(keptKey(kind, id), { d: row.data, at: row.at, w: row.w });
    if (kind !== 'days' || !id) return;
    // days pile up as the person looks back through the diary: keep the most recent 45 looked at
    const ix = (disk.get(keptKey('days-index')) || []).filter(x => x !== id);
    ix.push(id);
    while (ix.length > 45) disk.del(keptKey('days', ix.shift()));
    disk.set(keptKey('days-index'), ix);
  }
  function keepInList(kind, id, data, at) {
    const k = keptKey('list:' + kind),
      m = disk.get(k);
    if (!m) return;
    const rest = m.d.filter(x => x.id !== id),
      ats = { ...(m.at || {}) };
    if (data) ats[id] = at;
    else delete ats[id];
    disk.set(k, { d: data ? rest.concat([{ ...data, id }]) : rest, at: ats });
  }

  /* Ask the server, but do not keep someone waiting when there is a kept copy to show: no attempt at all when the
     device says it is offline, and a short wait otherwise. With nothing kept, wait the full time. */
  async function reach(ask, have, what) {
    if (have && !online()) throw { code: 'unavailable' };
    const wait = have ? 5000 : 12000,
      early = first && first.ask(...what);
    if (early)
      try {
        return await withTimeout(early, first.left(wait));
      } catch (e) {
        if (have) throw e; // the kept copy is shown; with none, ask for this one by itself
      }
    return withTimeout(ask(), wait);
  }
  function setOffline(on) {
    if (me.offline === on) return;
    me.offline = on;
    state();
  }

  /* ----- reading ----- */
  function waitingDoc(k) {
    const w = box()[k];
    if (!w) return undefined;
    if (w.del) return null;
    return mark(clone(w.data), pending.get(k) || newest(k)); // still on its way: newer than what the server has
  }
  async function get(kind, id = '') {
    const k = key(kind, id),
      w = waitingDoc(k);
    if (w !== undefined) return w;
    const begun = writes.get(k),
      kk = keptKey(kind, id);
    let row;
    try {
      row = await reach(() => server.read(kind, id), disk.has(kk), [kind, id]);
      if (me.offline && !me.busy) setOffline(false);
    } catch (e) {
      const m = canWait(e) ? disk.get(kk) : null;
      if (!m) throw e;
      setOffline(true);
      row = m.d && { data: m.d, at: m.at, w: m.w || [] };
    }
    if (writes.get(k) !== begun) {
      // saved here while the answer was on its way: that is the newer one
      const mine = waitingDoc(k);
      if (mine !== undefined) return mine;
      row = srv.get(k);
    }
    // a copy kept by an older version of the app does not say which version it was
    if (row && row.data && !row.at) return mark(clone(row.data), newLine(k, { a: row.data }));
    const now = learn(k, row || null);
    heard(now.at);
    keep(kind, id, now);
    if (!now.at) {
      newLine(k, { a: null, at: null });
      return null;
    }
    return mark(clone(now.data), newLine(k, { a: now.data, at: now.at }));
  }
  async function list(kind) {
    const kk = keptKey('list:' + kind),
      begun = new Map(writes);
    let rows;
    try {
      rows = await reach(() => server.readAll(kind), disk.has(kk), [kind]);
      disk.set(kk, {
        d: rows.map(r => ({ ...r.data, id: r.id })),
        at: Object.fromEntries(rows.map(r => [r.id, r.at])),
      });
      if (me.offline && !me.busy) setOffline(false);
    } catch (e) {
      const m = canWait(e) ? disk.get(kk) : null;
      if (!m) throw e;
      setOffline(true);
      rows = m.d.map(d => ({ id: d.id, data: d, at: (m.at || {})[d.id] || null, w: [] }));
    }
    const out = new Map();
    for (const r of rows) {
      const k = key(kind, r.id);
      let row = r;
      if (writes.get(k) !== begun.get(k)) {
        row = srv.get(k) || r;
        if (!row.data) continue; // deleted here meanwhile
      }
      heard(row.at);
      if (LONG.includes(kind)) {
        out.set(r.id, mark({ ...clone(row.data), id: r.id }, newLine(k, { at: row.at, w: row.w })));
        continue;
      }
      if (row.at) row = learn(k, row);
      out.set(r.id, mark({ ...clone(row.data), id: r.id }, newLine(k, { a: row.data, at: row.at })));
    }
    // writes still on their way are newer than what the server has
    for (const [k, w] of Object.entries(box()))
      if (w.kind === kind)
        w.del ? out.delete(w.id) : out.set(w.id, mark({ ...clone(w.data), id: w.id }, pending.get(k) || newest(k)));
    return [...out.values()];
  }

  /* ----- writing ----- */
  function write(kind, id = '', what) {
    const k = key(kind, id);
    let name = what.data ? lineOf(k, what.data) : newest(k);
    if (!name) name = newLine(k, {});
    mark(what.data, name);
    /** @type {Job} */
    const job = { kind, id, n: tab + ':' + ++seq, w: rand(), line: name };
    if (what.del) job.del = true;
    else job.data = clone(what.data);
    writes.set(k, (writes.get(k) || 0) + 1);
    if (first) first.lost.add(k).add(kind); // what was read as the app opened is older than this
    if (!box()[k]) saveBase(k, lineAt(k, name));
    pending.set(k, name);
    note(k, job);
    add(k, job);
  }
  function add(k, job) {
    const q = queues.get(k) || { run: false, next: null, bad: null };
    queues.set(k, q);
    q.next = job;
    q.bad = null;
    if (!q.run) pump(k, q);
  }
  async function pump(k, q) {
    if (stopped) return;
    q.run = true;
    me.busy++;
    state();
    while (q.next && !stopped) {
      const job = /** @type {Job} */ (q.next);
      q.next = null;
      try {
        if (!online()) throw { code: 'unavailable', unsent: true };
        await send(k, job);
        me.failed = [...queues.values()].some(x => x.bad);
        me.auth = false;
        setOffline(false);
      } catch (e) {
        const line = lineAt(k, job.line);
        if (canWait(e)) {
          // no connection, or the server is busy: keep the write and keep trying. A newer write for the same
          // document takes its place, but whether this one arrived is still to be found out
          if (line && !job.del && !e.unsent && !line.tried.some(t => t.w === job.w)) {
            line.tried = line.tried.concat([{ w: job.w, d: job.data }]).slice(-6);
            saveBase(k, line);
          }
          me.auth = e.code === 'auth';
          setOffline(true);
          await pause((job.tries = (job.tries || 0) + 1));
          if (!q.next) q.next = job;
        } else {
          // refused. The note stays: it is tried again with the next change and the next time the app opens
          me.failed = true;
          if (!q.next) q.bad = job;
          refused(e, job.kind, job.id);
        }
      }
    }
    q.run = false;
    me.busy--;
    state();
  }
  async function send(k, job) {
    const { kind, id } = job;
    if (job.del) {
      await withTimeout(server.remove(kind, id), SEND_MS);
      srv.set(k, { at: null, data: null, w: [] });
      newLine(k, { a: null, at: null });
      if (unnote(k, job.n)) {
        disk.del(keptKey(kind, id));
        keepInList(kind, id, null, null);
      }
      return;
    }
    const line = lineAt(k, job.line) || { tried: [] },
      mine = job.send || job.data;
    for (let turn = 0; turn < 8; turn++) {
      const s = srv.get(k);
      const out = s && s.data && s.at !== line.at ? mergeDocs(kind, line.a, mine, s.data) : mine;
      const w = [job.w, ...((s ? s.w : line.w) || [])].slice(0, W_KEPT);
      const at = await withTimeout(server.write(kind, id, out, { at: (s ? s.at : line.at) || null, w }), SEND_MS);
      if (at) {
        srv.set(k, { at, data: out, w });
        return saved(k, job, line);
      }
      // the account holds something newer than this was made from
      const row = await withTimeout(server.read(kind, id), SEND_MS);
      srv.set(k, row || { at: null, data: null, w: [] });
      if (!row) continue;
      if (row.w.includes(job.w)) return saved(k, job, line); // it was this very write: only the answer had been lost
      const mineToo = [...line.tried].reverse().find(t => row.w.includes(t.w));
      if (mineToo) {
        // or an earlier one of ours, and this goes on top of it
        line.a = mineToo.d;
        line.at = sameData(row.data, mineToo.d) ? row.at : null;
      }
    }
    throw { code: 'unavailable' }; // someone else is saving it over and over: a moment, and again
  }
  function saved(k, job, line) {
    const s = /** @type {Row} */ (srv.get(k));
    line.a = job.data;
    line.at = sameData(s.data, job.data) ? s.at : null; // null: what is in memory lacks something the server has
    line.tried = [];
    heard(s.at);
    if (unnote(k, job.n)) {
      keep(job.kind, job.id, s);
      keepInList(job.kind, job.id, s.data, s.at);
    } else saveBase(k, line);
    if (!line.at && settle(k, job.kind, job.id, true)) came([{ kind: job.kind, id: job.id }]);
  }

  /* ----- another device's changes, into what is on the screen ----- */
  function settle(k, kind, id, sending) {
    const q = queues.get(k);
    if (q && (q.next || q.bad || (q.run && !sending))) return false; // it is put together when that is sent
    const L = live(kind, id),
      s = srv.get(k);
    if (!L || !s || !s.data || !s.at) return false;
    const cur = L.get(),
      line = cur && lineAt(k, lineOf(k, cur));
    if (line && line.at === s.at) return false;
    const now = cur ? clone(cur) : null,
      next = now ? mergeDocs(kind, line ? line.a : undefined, now, s.data) : s.data;
    const name = newLine(k, { a: s.data, at: s.at });
    if (now && sameData(now, next)) {
      mark(cur, name);
      return false;
    }
    L.set(mark(clone(next), name));
    return true;
  }
  let pulling = false;
  /** Ask what has been saved by another device since last time, and bring it in. */
  async function pull() {
    if (pulling || !online() || !seenTo) return;
    pulling = true;
    try {
      // a little further back than the last one heard of: two saves at one moment can finish in the other order
      const from = new Date(new Date(seenTo).getTime() - 5000).toISOString();
      const rows = await withTimeout(server.since(from), 12000);
      if (me.offline && !me.busy) setOffline(false);
      const news = [];
      for (const r of rows) {
        const k = key(r.kind, r.id),
          s = srv.get(k);
        if (s && !newerAt(r.at, s.at)) {
          heard(r.at);
          continue;
        }
        const q = queues.get(k);
        if (!(q && q.run) && live(r.kind, r.id)) {
          const begun = writes.get(k),
            row = await withTimeout(server.read(r.kind, r.id), 12000);
          if (row && writes.get(k) === begun) {
            keep(r.kind, r.id, learn(k, row));
            if (settle(k, r.kind, r.id, false)) news.push({ kind: r.kind, id: r.id });
          }
        }
        heard(r.at);
      }
      if (news.length) came(news);
    } finally {
      pulling = false;
    }
  }

  /** Wait before trying again: longer each time, up to half a minute, or until the connection returns. */
  function pause(tries) {
    return new Promise(
      /** @param {(v?: any) => void} res */ res => {
        const t = setTimeout(done, Math.min(30000, 1000 * 2 ** Math.min(tries, 5)));
        function done() {
          clearTimeout(t);
          sleepers = sleepers.filter(f => f !== done);
          res();
        }
        sleepers.push(done);
      },
    );
  }
  /** The connection is back, or the person is looking again: try everything that waits now. */
  function wake() {
    sleepers.slice().forEach(f => f());
    for (const [k, q] of queues)
      if (q.bad && !q.run) {
        const job = q.bad;
        q.bad = null;
        add(k, job);
      }
  }

  return {
    state: me,
    get,
    list,
    pull,
    wake,
    put: (kind, id, data) => write(kind, id, { data }),
    del: (kind, id) => write(kind, id, { del: true }),
    /** Nothing more is sent from here: the person is signing out. What is noted stays for their next visit. */
    stop() {
      stopped = true;
      wake();
    },
    /** How many documents have not reached the account yet. */
    waiting: () => Object.keys(box()).length,
    /** Which they are, and whether the account refused one: [{ kind, id, bad }]. */
    notes: () =>
      Object.entries(box()).map(([k, x]) => ({ kind: x.kind, id: x.id || '', bad: !!(queues.get(k) || {}).bad })),
    /**
     * At start-up: send what an earlier visit left behind. What is read meanwhile already has it (get and list look
     * at the notes), so this is waited for only a moment.
     * @param {number} [ms]
     */
    async resume(ms = 2500) {
      for (const [k, x] of Object.entries(box())) {
        const base = disk.get(baseKey(k)) || {},
          line = newLine(k, { a: base.a, at: base.at, tried: base.tried || [] });
        writes.set(k, (writes.get(k) || 0) + 1);
        pending.set(k, line);
        /** @type {Job} */
        const job = { kind: x.kind, id: x.id || '', n: x.n, w: x.w || rand(), line };
        if (x.del) job.del = true;
        else job.data = x.data;
        known.add(job.w);
        add(k, job);
      }
      for (const end = Date.now() + ms; me.busy && online() && Date.now() < end;)
        await new Promise(r => setTimeout(r, 40));
    },
    /* ----- the first reads, asked for together -----
       Opening the app reads a dozen documents. One after another that is a dozen trips to the server, which on a
       phone was most of the wait, so they are asked for at once and get() and list() take their answer from here
       until opened() is called. All of them share one wait: with no answer in time each falls back to its kept copy
       as before, but the wait is not started again for every document. */
    open(day) {
      const from = server.opening(day),
        begun = Date.now(),
        lost = new Set(); // documents written since: the answer is older than what was written
      first = {
        lost,
        left: ms => Math.max(0, begun + ms - Date.now()),
        ask: (kind, id) => (lost.has(id === undefined ? kind : key(kind, id)) ? null : from(kind, id)),
      };
    },
    /** The first screen is about to be drawn: from here every read asks the server again. */
    opened() {
      first = null;
    },
  };
}
