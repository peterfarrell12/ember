// What the mail function reads and writes, through the service role, each by a function of the database.
// Kept apart from the logic so it can be tested with stand-ins.

/** @param {any} admin a supabase-js client with the service role key */
export function makeDb(admin) {
  const rpc = async (name, args) => {
    const { data, error } = await admin.rpc(name, args || {});
    if (error) throw error;
    return data;
  };
  return {
    async cronOk(secret) {
      const { data, error } = await admin.rpc("automations_secret_ok", { p: String(secret || "") });
      return !error && data === true;
    },
    ready: (on, provider, shared) => rpc("email_ready", { p_on: !!on, p_provider: provider || "", p_shared: shared || "" }),
    claim: async (n) => (await rpc("email_claim", { p_n: n })) || [],
    sent: (id, providerId) => rpc("email_sent", { p_id: id, p_provider_id: providerId || "" }),
    failed: (id, again) => rpc("email_failed", { p_id: id, p_again: !!again }),
    event: (providerId, what, email, hard) =>
      rpc("email_event", { p_provider_id: providerId, p_what: what, p_email: email || null, p_hard: !!hard }),
    unsubPeek: (token) => rpc("email_unsub_peek", { p_token: token }),
    unsub: (token) => rpc("email_unsub", { p_token: token }),
    replyConfirm: async (code) => (await rpc("email_reply_confirm", { p_code: code })) === true,
    domainOf: (coach) => rpc("email_domain_of", { p_coach: coach }),
    domainRoom: async () => (await rpc("email_domain_room")) === true,
    domainTaken: async (domain, coach) => (await rpc("email_domain_taken", { p_domain: domain, p_coach: coach })) === true,
    domainPut: (coach, domain, ref, state, records) =>
      rpc("email_domain_put", { p_coach: coach, p_domain: domain, p_ref: ref, p_state: state, p_records: records || [] }),
    domainSeen: (coach) => rpc("email_domain_seen", { p_coach: coach }),
    campaignBody: (id) => rpc("mkt_campaign_body", { p_id: id }),
    newsPeek: (token) => rpc("mkt_news_peek", { p_token: token }),
    newsConfirm: (token) => rpc("mkt_news_confirm", { p_token: token }),
    domainsDue: async (n) => (await rpc("email_domains_due", { p_n: n })) || [],
  };
}
