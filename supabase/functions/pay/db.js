// What the `pay` server function reads and writes in the database, with the service role. Kept apart from
// index.ts so that the browser test can run the real handler against the real tables (pay.e2e.mjs).
//
// Times cross this boundary as milliseconds: the handler works in them, the tables hold timestamps.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const iso = (ms) => (ms ? new Date(ms).toISOString() : null);
const ms = (when) => (when ? Date.parse(when) : null);
const must = (r) => {
  if (r.error) throw r.error;
  return r.data;
};
const timed = (row) =>
  row ? { ...row, period_end: ms(row.period_end) } : null;

/** @param {any} admin a Supabase client made with the service-role key */
export function payDb(admin) {
  const requests = () => admin.from("pay_requests");
  const stamp = () => new Date().toISOString();
  return {
    /* a coach's Stripe account */
    getAccount: async (coachId) =>
      must(
        await admin
          .from("pay_accounts")
          .select("*")
          .eq("coach_id", coachId)
          .maybeSingle(),
      ),
    accountByStripe: async (acct) =>
      must(
        await admin
          .from("pay_accounts")
          .select("*")
          .eq("stripe_account", acct)
          .maybeSingle(),
      ),
    putAccount: async (coachId, a) =>
      void must(
        await admin.from("pay_accounts").upsert({
          coach_id: coachId,
          stripe_account: a.stripe_account,
          ready: !!a.ready,
          submitted: !!a.submitted,
          updated_at: stamp(),
        }),
      ),
    setAccountState: async (acct, s) =>
      void must(
        await admin
          .from("pay_accounts")
          .update({
            ready: !!s.ready,
            submitted: !!s.submitted,
            updated_at: stamp(),
          })
          .eq("stripe_account", acct),
      ),

    /* what is asked for */
    getOffer: async (id) =>
      UUID.test(id)
        ? must(
            await admin
              .from("pay_offers")
              .select("*")
              .eq("id", id)
              .maybeSingle(),
          )
        : null,
    getLink: async (id) =>
      UUID.test(id)
        ? must(
            await admin
              .from("coach_links")
              .select("id, coach_id, client_id, status, coach_name")
              .eq("id", id)
              .maybeSingle(),
          )
        : null,
    addRequest: async (row) =>
      timed(must(await requests().insert(row).select().single())),
    getRequest: async (id) =>
      UUID.test(id)
        ? timed(must(await requests().select("*").eq("id", id).maybeSingle()))
        : null,
    requestByCode: async (code) =>
      timed(must(await requests().select("*").eq("code", code).maybeSingle())),
    requestBySub: async (sub) =>
      timed(
        must(
          await requests()
            .select("*")
            .eq("stripe_subscription", sub)
            .maybeSingle(),
        ),
      ),
    requestByPayment: async (pi) =>
      timed(
        must(
          await requests().select("*").eq("stripe_payment", pi).maybeSingle(),
        ),
      ),
    requestsOfLink: async (linkId) =>
      must(await requests().select("*").eq("link_id", linkId)).map(timed),
    requestsOf: async (userId) =>
      UUID.test(userId)
        ? must(
            await requests()
              .select("*")
              .or(`coach_id.eq.${userId},client_id.eq.${userId}`),
          ).map(timed)
        : [],
    setRequest: async (id, patch) =>
      void must(
        await requests()
          .update({
            ...patch,
            ...("period_end" in patch
              ? { period_end: iso(patch.period_end) }
              : {}),
            updated_at: stamp(),
          })
          .eq("id", id),
      ),
    /** one payment Stripe took, by its own id (a refund line starts refund:) */
    getReceipt: async (id) =>
      id && id.length <= 80
        ? ((r) => (r ? { ...r, at: ms(r.at) } : null))(
            must(
              await admin
                .from("pay_receipts")
                .select("*")
                .eq("id", id)
                .maybeSingle(),
            ),
          )
        : null,
    /** what to ask for: a term's fee or a plan part's amount left (pay_ask_facts), never what the app says */
    askFacts: async (coach, term, sale, ref) =>
      UUID.test(coach) &&
      ((term && UUID.test(term)) ||
        (sale && UUID.test(sale) && /^[A-Za-z0-9_-]{1,24}$/.test(ref || "")))
        ? must(
            await admin.rpc("pay_ask_facts", {
              p_coach: coach,
              p_term: term || null,
              p_sale: term ? null : sale,
              p_ref: term ? null : ref,
            }),
          )
        : null,
    /** a request already made for the same term or part, still open or being paid */
    openAsk: async (coach, term, sale, ref) => {
      let q = requests()
        .select("*")
        .eq("coach_id", coach)
        .in("status", ["open", "active", "late"]);
      q = term
        ? q.eq("term_id", term)
        : q.eq("sale_id", sale).eq("part_ref", ref);
      return timed(
        must(
          await q
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
        ),
      );
    },
    /** card requests whose term has closed or gone, still open or being paid (pay_term_stale) */
    staleTermAsks: async (coach) => {
      if (!UUID.test(coach)) return [];
      const ids = (
        must(await admin.rpc("pay_term_stale", { p_coach: coach })) || []
      ).map((x) => (typeof x === "string" ? x : x.pay_term_stale));
      return ids.length
        ? must(await requests().select("*").in("id", ids)).map(timed)
        : [];
    },
    /** may this coach take card payments from clients (ember_settings client_pay)? */
    payFor: async (userId) =>
      UUID.test(userId)
        ? !!must(await admin.rpc("client_pay_for", { p_user: userId }))
        : false,
    putReceipt: async (r) =>
      void must(
        await admin.from("pay_receipts").upsert({ ...r, at: iso(r.at) }),
      ),

    /* what Ember itself is paid for */
    getEntitlement: async (userId, product) =>
      timed(
        must(
          await admin
            .from("entitlements")
            .select("*")
            .eq("user_id", userId)
            .eq("product", product)
            .maybeSingle(),
        ),
      ),
    entitlementBySub: async (sub) =>
      timed(
        must(
          await admin
            .from("entitlements")
            .select("*")
            .eq("stripe_subscription", sub)
            .maybeSingle(),
        ),
      ),
    entitlementsOf: async (userId) =>
      must(
        await admin.from("entitlements").select("*").eq("user_id", userId),
      ).map(timed),
    putEntitlement: async (e) =>
      void must(
        await admin.from("entitlements").upsert({
          user_id: e.user_id,
          product: e.product,
          source: e.source,
          status: e.status,
          period_end: iso(e.period_end),
          stripe_customer: e.stripe_customer || null,
          stripe_subscription: e.stripe_subscription || null,
          tier: e.tier || null,
          trial: !!e.trial,
          updated_at: stamp(),
        }),
      ),
    /** a pilot coach the owner has marked as founding, while that lasts */
    foundingOf: async (userId) =>
      must(
        await admin
          .from("coach_founding")
          .select("coach_id")
          .eq("coach_id", userId)
          .gt("until", stamp())
          .maybeSingle(),
      ),

    /** the tiers, the free days and the grace, from the one place they are kept (ember_plans, ember_settings) */
    plans: async () => must(await admin.rpc("plan_facts")),
    /** is this person offered a plan to buy (ember_settings plan_sales)? */
    salesFor: async (userId) =>
      UUID.test(userId)
        ? !!must(await admin.rpc("plan_sales_for", { p_user: userId }))
        : false,

    /** a lead who paid through a coach's payment link: the sale and its payment, written once (sales_stripe_paid) */
    salesStripePaid: async (ws, p) =>
      must(await admin.rpc("sales_stripe_paid", { p_ws: ws, p: { ...p, at: iso(p.at) } })),

    /* Stripe's notices already dealt with */
    seenEvent: async (id) =>
      !!must(
        await admin.from("pay_events").select("id").eq("id", id).maybeSingle(),
      ),
    markEvent: async (id) => {
      await admin
        .from("pay_events")
        .delete()
        .lt("at", new Date(Date.now() - 30 * 86400000).toISOString());
      must(await admin.from("pay_events").upsert({ id }));
    },
  };
}
