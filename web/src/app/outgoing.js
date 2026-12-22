// @ts-check
/* What has been sent but may not have arrived: messages between a coach and a client, and messages in a group.

   A message is written down on the device the moment Send is pressed, under an id made for it there, and stays
   written down until the server has said it has it. If the signal drops, or Ember is closed half way, it goes by
   itself later. If the message arrived and only the answer was lost, the second try carries the same id and the
   server knows it (coach_messages.cid, coach_group_say_once), so it is never there twice.

   A file (a photo, a voice note, a video) is too large for the small store the words are in, so it is kept in the
   browser's own database until it has gone, and goes to a path chosen when Send was pressed, for the same reason.

   Each message is a line of its own (`ember:send:<person>:<id>`), so two tabs never overwrite each other's list. */

/**
 * @typedef {{ cid: string, k: 'm' | 'g', to: string, t: string, at: number, ref?: any, side?: string, md?: any,
 *   path?: string, bk?: string, up?: 1, bad?: string, opt?: any, n?: number, tried?: 1 }} Outgoing
 *   k: a message on a link, or in a group. md: what the file is. path, bk: where the file goes. up: it is there.
 *   tried: sent once with no answer, so it may be there. bad: the server refused it, and why. opt: a group message's own choices (pinned, later, a reply).
 */

/** Files by id, in the browser's database; kept in memory where there is none (a private window). */
export function fileKeep(name = 'ember-files') {
  /** @type {Map<string, Blob>} */
  const mem = new Map();
  /** @type {Promise<IDBDatabase | null> | null} */
  let opening = null;
  const open = () =>
    (opening ||= new Promise(done => {
      try {
        const r = indexedDB.open(name, 1);
        r.onupgradeneeded = () => r.result.createObjectStore('f');
        r.onsuccess = () => done(r.result);
        r.onerror = r.onblocked = () => done(null);
      } catch (e) {
        done(null);
      }
    }));
  /** @param {IDBTransactionMode} mode @param {(s: IDBObjectStore) => IDBRequest} ask @returns {Promise<any>} */
  const run = async (mode, ask) => {
    const db = await open();
    if (!db) return undefined;
    return new Promise((ok, no) => {
      const tx = db.transaction('f', mode),
        r = ask(tx.objectStore('f'));
      tx.oncomplete = () => ok(r.result);
      tx.onerror = tx.onabort = () => no(tx.error);
    });
  };
  return {
    /** Keep a file. False when it is only in memory, so it does not outlive the page. @param {string} id @param {Blob} blob */
    async put(id, blob) {
      mem.set(id, blob);
      try {
        // as bytes and a type: some phones give back an empty file when a Blob itself is kept
        const b = await blob.arrayBuffer();
        if (!(await open())) return false;
        await run('readwrite', s => s.put({ b, type: blob.type }, id));
        return true;
      } catch (e) {
        return false;
      }
    },
    /** @param {string} id @returns {Promise<Blob | null>} */
    async get(id) {
      if (mem.has(id)) return /** @type {Blob} */ (mem.get(id));
      try {
        const r = await run('readonly', s => s.get(id));
        if (!r) return null;
        const blob = new Blob([r.b], { type: r.type });
        mem.set(id, blob);
        return blob;
      } catch (e) {
        return null;
      }
    },
    /** @param {string} id */
    async del(id) {
      mem.delete(id);
      await run('readwrite', s => s.delete(id)).catch(() => {});
    },
  };
}

/* one that could not be reached is worth trying again; anything the server answered is not */
const RETRY = new Set(['unavailable', 'auth', 'slow']);

/**
 * @param {{
 *   disk: { get: (k: string) => any, set: (k: string, v: any) => any, del: (k: string) => void, keys: (p: string) => string[] },
 *   uid: string,
 *   files: { put: (id: string, b: Blob) => Promise<boolean>, get: (id: string) => Promise<Blob | null>, del: (id: string) => Promise<void> },
 *   upload: (x: Outgoing, blob: Blob) => Promise<void>,
 *   send: (x: Outgoing) => Promise<void>,
 *   drop?: (x: Outgoing) => void,
 *   changed?: (x: Outgoing, how: 'wait' | 'sent' | 'bad') => void,
 *   online?: () => boolean,
 *   waits?: number[],
 *   newId?: () => string,
 * }} o  upload and send throw { code }: 'unavailable' (not reached), 'auth' (signed out for the moment), 'slow'
 *   (too many at once), or anything else for a refusal. A duplicate is not an error: both resolve.
 */
export function sendQueue(o) {
  const pre = 'ember:send:' + o.uid + ':',
    waits = o.waits || [2000, 5000, 15000, 30000, 60000],
    newId = o.newId || (() => crypto.randomUUID()),
    online = o.online || (() => true),
    tell = o.changed || (() => {});
  /** @type {Map<string, Outgoing>} what would not fit on the device, held for as long as the page is open */
  const loose = new Map();
  /** @type {Map<string, Promise<'sent' | 'wait' | 'bad'>>} */
  const going = new Map();
  /** @type {any} */
  let timer = 0,
    tries = 0,
    off = false;
  const key = (/** @type {string} */ cid) => pre + cid;
  const read = (/** @type {string} */ cid) => loose.get(cid) || o.disk.get(key(cid)) || null;
  const write = (/** @type {Outgoing} */ x) => {
    if (o.disk.set(key(x.cid), x) === false) loose.set(x.cid, x);
    else loose.delete(x.cid);
  };
  const gone = (/** @type {Outgoing} */ x) => {
    loose.delete(x.cid);
    o.disk.del(key(x.cid));
    if (x.path) o.files.del(x.cid);
  };
  /** @returns {Outgoing[]} everything not yet known to have arrived, oldest first */
  const list = (/** @type {string} */ to = '') =>
    [
      ...new Map(
        o.disk
          .keys(pre)
          .map(k => o.disk.get(k))
          .filter(x => x && x.cid)
          .concat([...loose.values()])
          .map(x => [x.cid, x]),
      ).values(),
    ]
      .filter(x => !to || x.to === to)
      .sort((a, b) => a.at - b.at || (a.n || 0) - (b.n || 0));

  /* @returns {Promise<'sent' | 'wait' | 'bad'>} */
  const one = async (/** @type {string} */ cid) => {
    let x = read(cid);
    if (!x) return 'sent'; // another tab saw it arrive
    try {
      if (x.path && !x.up) {
        const blob = await o.files.get(cid);
        if (!blob) throw { code: 'lost' };
        await o.upload(x, blob);
        x = { ...x, up: 1 };
        write(x);
      }
      await o.send(x);
    } catch (e) {
      const code = (e && /** @type {any} */ (e).code) || 'failed';
      if (!read(cid)) return 'sent';
      if (RETRY.has(code)) {
        if (!x.tried) write({ ...x, tried: 1 });
        return 'wait';
      }
      write({ ...x, bad: code });
      tell(x, 'bad');
      return 'bad';
    }
    gone(x);
    tell(x, 'sent');
    return 'sent';
  };
  const start = (/** @type {string} */ cid) => {
    let p = going.get(cid);
    if (!p) {
      p = one(cid).finally(() => going.delete(cid));
      going.set(cid, p);
    }
    return p;
  };
  /** @type {Promise<void> | null} */
  let running = null;
  const round = async () => {
    // the words of a conversation go in the order they were written: a later one waits for an earlier one. Files
    // are in a line of their own, so a long video does not hold up the message written after it
    /** @type {Map<string, Outgoing[]>} */
    const lines = new Map();
    for (const x of list())
      if (!x.bad) {
        const k = x.to + (x.path ? ' f' : '');
        lines.set(k, (lines.get(k) || []).concat([x]));
      }
    let wait = false;
    await Promise.all(
      [...lines.values()].map(async line => {
        for (const x of line)
          if ((await start(x.cid)) === 'wait') {
            wait = true;
            return;
          }
      }),
    );
    if (!wait) tries = 0;
    else if (!off) {
      clearTimeout(timer);
      timer = setTimeout(flush, waits[Math.min(tries++, waits.length - 1)]);
    }
  };
  /** Try everything that waits. */
  const flush = () => {
    if (off || !online()) return Promise.resolve();
    return (running ||= round().finally(() => (running = null)));
  };
  let made = 0;
  return {
    /**
     * Send something. It is on the device before this returns its promise. Answers 'sent', 'bad' (refused: it is
     * no longer kept, so that the writer can change it) or 'wait' (kept, and goes by itself), the last at the
     * latest after `patience` milliseconds.
     * @param {Omit<Outgoing, 'cid' | 'at'>} what @param {Blob | null} [blob] @param {number} [patience]
     * @returns {Promise<{ how: 'sent' | 'wait' | 'bad', cid: string, why?: string }>}
     */
    async add(what, blob = null, patience = 8000) {
      /** @type {Outgoing} */
      const x = { ...what, cid: newId(), at: Date.now(), n: ++made };
      if (blob) await o.files.put(x.cid, blob);
      write(x);
      tell(x, 'wait');
      /** @type {any} */
      let t = 0;
      const late = new Promise(r => (t = patience ? setTimeout(() => r('wait'), patience) : 0)),
        end = (async () => {
          await flush();
          // a round already under way began before this was written
          const now = read(x.cid);
          if (now && !now.bad) await flush();
          const left = read(x.cid);
          return !left ? 'sent' : left.bad ? 'bad' : 'wait';
        })();
      const how = /** @type {'sent' | 'wait' | 'bad'} */ (await Promise.race([end, late]));
      clearTimeout(t);
      if (how !== 'bad') return { how, cid: x.cid };
      const why = (read(x.cid) || {}).bad || 'failed';
      this.drop(x.cid);
      return { how, cid: x.cid, why };
    },
    flush,
    list,
    /** Try again one the server refused. @param {string} cid */
    async again(cid) {
      const x = read(cid);
      if (!x) return;
      const ok = { ...x };
      delete ok.bad;
      write(ok);
      tell(ok, 'wait');
      await flush();
    },
    /** Give one up: it is not sent, and a file already put on the server is taken away. @param {string} cid */
    drop(cid) {
      const x = read(cid);
      if (!x) return;
      gone(x);
      if (x.up && o.drop) o.drop(x);
    },
    /** The server's own list shows these are there. @param {(string | null | undefined)[]} cids */
    arrived(cids) {
      for (const cid of cids) {
        const x = cid && read(cid);
        if (x) gone(x);
      }
    },
    /** How many wait. */
    waiting: () => list().length,
    stop() {
      off = true;
      clearTimeout(timer);
    },
  };
}
