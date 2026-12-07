// The tables the push function reads and writes, through the service role, each by a function of the
// database (push_claim, push_gone, push_retry). Kept apart from the logic so it can be tested with stand-ins.

/** @param {any} admin a supabase-js client with the service role key */
export function makeDb(admin) {
  return {
    async cronOk(secret) {
      const { data, error } = await admin.rpc("automations_secret_ok", { p: String(secret || "") });
      return !error && data === true;
    },
    async vapid(pub, d) {
      const { data, error } = await admin.rpc("push_vapid", pub && d ? { p_pub: pub, p_priv: d } : {});
      if (error) throw error;
      const row = (data || [])[0];
      return row ? { pub: row.pub, d: row.priv } : null;
    },
    async claim(n) {
      const { data, error } = await admin.rpc("push_claim", { p_n: n });
      if (error) throw error;
      return data || [];
    },
    async gone(ids) {
      const { error } = await admin.rpc("push_gone", { p_ids: ids });
      if (error) throw error;
    },
    async retry(ids) {
      const { error } = await admin.rpc("push_retry", { p_ids: ids });
      if (error) throw error;
    },
  };
}
