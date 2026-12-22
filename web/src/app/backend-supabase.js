// @ts-check
// Store backend for a signed-in person: their documents are rows of the user_docs table
// (supabase/migrations). Row-level security means a session can only ever touch its own rows, so
// nothing here filters by user: the database does.
//
// The client is passed in, so the tests can hand over a stand-in and nothing here needs the network.

/**
 * Supabase and network failures, reduced to the codes Store understands.
 * 'unavailable' means "try again later" (offline, timeout, server busy) and 'auth' that the sign-in has to be renewed
 * first; anything else is final.
 * @param {any} error what supabase-js returned or threw
 */
export function storeError(error) {
  const status = Number(error && error.status) || 0;
  const text = String((error && (error.message || error.code)) || error || '');
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const retry =
    offline ||
    status === 0 ||
    status === 408 ||
    status === 429 ||
    status >= 500 ||
    /fetch|network|timeout|abort/i.test(text);
  // 401: the sign-in ran out while the device was offline. The library renews it by itself, so it is worth waiting for
  return {
    code: status === 401 ? 'auth' : retry && status !== 403 ? 'unavailable' : 'failed',
    status,
    message: text,
  };
}

/**
 * @param {{ from: (table: string) => any }} client a supabase-js client with a signed-in session
 * @param {string} userId the signed-in person's id
 */
export function supabaseBackend(client, userId) {
  const docs = () => client.from('user_docs');
  const done = ({ data, error, status }) => {
    // supabase-js gives the status beside the error, not on it
    if (error) throw storeError({ status, ...error, message: error.message });
    return data;
  };
  const guard = async run => {
    try {
      return done(await run());
    } catch (e) {
      throw e && e.code && 'status' in e && 'message' in e && !(e instanceof Error) ? e : storeError(e);
    }
  };
  const COLS = 'kind, id, data, updated_at';
  /* a row as docsync.js has it: the content, when the database last wrote it, and the ids of its last writes */
  const row = r => {
    const { _w, ...data } = r.data || {};
    return { id: r.id, data, at: r.updated_at, w: Array.isArray(_w) ? _w : [] };
  };
  const at = (q, kind, id) => q.eq('kind', kind).eq('id', id || '');
  return {
    /** Read one document, or null when there is none. */
    async read(kind, id) {
      const r = await guard(() => at(docs().select(COLS), kind, id).maybeSingle());
      return r ? row(r) : null;
    },
    /** Read every document of a kind (at most 500). */
    async readAll(kind) {
      const rows = await guard(() => docs().select(COLS).eq('kind', kind).limit(500));
      return (rows || []).map(row);
    },
    /**
     * Everything the app needs before its first screen, asked for together instead of one after another: the small
     * documents, the person's own foods, recipes and programmes, and a coach's client records. Returns a function
     * that gives the promise of one document (a kind and an id) or of a whole kind (no id), or null for anything
     * that was not asked for. A kind too long to be sure it came whole is left to readAll().
     * @param {string} day the day to read from the diary, 'YYYY-MM-DD'
     */
    opening(day) {
      const FULL = 1000; // the most rows one answer can hold: at that, some may be missing
      const ask = q => {
        const rows = guard(() => q(docs().select(COLS)).limit(FULL)).then(r => r || []);
        rows.catch(() => {}); // whoever reads a document hears about it
        return rows;
      };
      const small = ask(q => q.or(`kind.in.(profile,meta),and(kind.eq.days,id.eq.${day})`)),
        lists = ask(q => q.in('kind', ['recipes', 'foods', 'programs'])),
        clients = ask(q => q.eq('kind', 'cl'));
      const of = { profile: small, meta: small, recipes: lists, foods: lists, programs: lists, cl: clients };
      return (kind, id) => {
        const rows = kind === 'days' ? (id === day ? small : null) : of[kind];
        if (!rows) return null;
        const list = id === undefined && kind !== 'profile';
        return rows.then(all => {
          if (all.length >= FULL) return list ? this.readAll(kind) : this.read(kind, id);
          const mine = all.filter(r => r.kind === kind);
          if (list) return mine.slice(0, 500).map(row);
          const r = mine.find(r => r.id === (id || ''));
          return r ? row(r) : null;
        });
      };
    },
    /** Which documents were written after a moment, and when: not what is in them. */
    async since(from) {
      const rows = await guard(() =>
        docs().select('kind, id, updated_at').gt('updated_at', from).order('updated_at').limit(1000),
      );
      return (rows || []).map(r => ({ kind: r.kind, id: r.id, at: r.updated_at }));
    },
    /**
     * Save a document, if the account still holds the version it was made from. Answers when the database wrote it,
     * or null when it holds another version by now and nothing was written.
     * @param {string} kind
     * @param {string} id
     * @param {object} data
     * @param {{ at: string | null, w: string[] }} o at: the version it was made from, null for a new document;
     *   w: the ids of the last writes, this one first
     */
    async write(kind, id, data, { at: was, w }) {
      const full = { ...data, _w: w };
      try {
        const rows = await guard(() =>
          was
            ? at(docs().update({ data: full }), kind, id)
                .eq('updated_at', was)
                .select('updated_at')
            : docs()
                .insert({ user_id: userId, kind, id: id || '', data: full })
                .select('updated_at'),
        );
        return rows && rows[0] ? rows[0].updated_at : null;
      } catch (e) {
        if (!was && e.status === 409) return null; // there is one already
        throw e;
      }
    },
    /** Create or replace a document, whatever is there. For moving a diary kept on this device into a new account. */
    async set(kind, id, data) {
      await guard(() =>
        docs().upsert({ user_id: userId, kind, id: id || '', data }, { onConflict: 'user_id,kind,id' }),
      );
    },
    /** Delete a document. Deleting one that is not there is not an error. */
    async remove(kind, id) {
      await guard(() => at(docs().delete(), kind, id));
    },
  };
}

/**
 * Progress photo files for a signed-in person: a private bucket, one folder per person, shown through
 * short-lived signed links. Policies in supabase/migrations keep each person to their own folder.
 * @param {{ storage: { from: (bucket: string) => any } }} client
 * @param {string} userId
 */
export function supabasePhotos(client, userId) {
  const bucket = () => client.storage.from('photos');
  const done = ({ data, error }) => {
    if (error) throw storeError(error);
    return data;
  };
  return {
    /** Store a JPEG. Returns { id }, where id is the file's path, kept on the photo's record. */
    async upload(blob) {
      const id = userId + '/' + crypto.randomUUID() + '.jpg';
      done(await bucket().upload(id, blob, { contentType: 'image/jpeg', upsert: false }));
      return { id };
    },
    async delete(id) {
      done(await bucket().remove([id]));
    },
    /** Signed links for a list of files, as { path: link }. Links last six hours. */
    async urls(ids) {
      if (!ids.length) return {};
      const rows = done(await bucket().createSignedUrls(ids, 6 * 3600)) || [];
      return Object.fromEntries(rows.filter(r => r.signedUrl).map(r => [r.path, r.signedUrl]));
    },
    /** Remove every file the person has. Used when they delete their account. */
    async removeAll() {
      for (;;) {
        const files = done(await bucket().list(userId, { limit: 100 })) || [];
        if (!files.length) return;
        done(await bucket().remove(files.map(f => userId + '/' + f.name)));
      }
    },
  };
}

/** Record that a person says a product's figures are wrong, for the owner to review. */
export async function reportProduct(client, report) {
  const { error } = await client.from('product_reports').insert(report);
  if (error) throw storeError(error);
}

/** Delete the signed-in person's account and every row they own. Their photo files must already be gone. */
export async function deleteAccount(client) {
  const { error } = await client.rpc('delete_my_account');
  if (error) throw storeError(error);
}
