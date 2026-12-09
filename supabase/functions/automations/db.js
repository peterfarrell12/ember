// The tables the automations function reads and writes, through the service role. Kept apart from the
// logic (handler.js) so the logic can be tested with stand-ins.
//
// What is read is only what a coach may already see about a client: the summary and weigh-ins in the copy the
// client's app shares (coach_status), the check-ins and photos they sent, and the check-in schedule and phases
// the coach set (coach_assign), and a date of birth they gave in their consultation. A client's diary rows are
// never read.

const PAGE = 1000;
const DAY = 864e5;

/** every row of a query, a page at a time */
async function all(q) {
  const out = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await q().range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...data);
    if (data.length < PAGE) return out;
  }
}
const chunks = (xs, n = 200) =>
  Array.from({ length: Math.ceil(xs.length / n) }, (x, i) =>
    xs.slice(i * n, i * n + n),
  );

/** @param {any} admin a supabase-js client with the service role key */
export function makeDb(admin) {
  return {
    async cronOk(secret) {
      const { data, error } = await admin.rpc("automations_secret_ok", {
        p: String(secret || ""),
      });
      return !error && data === true;
    },
    async whoIs(token) {
      const { data, error } = await admin.auth.getUser(token);
      return error || !data.user ? null : { id: data.user.id };
    },
    async touch(coachId) {
      const { data, error } = await admin.rpc("coach_auto_touch", {
        p_coach: coachId,
      });
      return !error && data === true;
    },
    async load(coachId) {
      const rules = await all(() => {
        let q = admin
          .from("coach_rules")
          .select("id, coach_id, kind, n, act, body, enabled, ask")
          .eq("enabled", true);
        if (coachId) q = q.eq("coach_id", coachId);
        return q.order("id");
      });
      const coachIds = [...new Set(rules.map((r) => r.coach_id))];
      const empty = { coaches: [], clients: {}, done: new Set(), open: [] };
      // queued runs from earlier wait for quiet hours to end, even when a rule was turned off since: off
      // stops new occasions, and what was already lined up is the coach's to skip in their queue
      const openQ = () => {
        let q = admin
          .from("coach_rule_runs")
          .select("id, link_id, coach_id")
          .eq("state", "queued");
        if (coachId) q = q.eq("coach_id", coachId);
        return q.order("id");
      };
      if (!coachIds.length) return { ...empty, open: await all(openQ) };
      const autos = [];
      for (const ids of chunks(coachIds)) {
        const { data, error } = await admin
          .from("coach_auto")
          .select("coach_id, paused, off_links")
          .in("coach_id", ids);
        if (error) throw error;
        autos.push(...data);
      }
      const links = [];
      for (const ids of chunks(coachIds))
        links.push(
          ...(await all(() =>
            admin
              .from("coach_links")
              .select(
                "id, coach_id, client_id, client_name, status, accepted_at, share, tz, quiet_from, quiet_to",
              )
              .in("coach_id", ids)
              .eq("status", "active")
              .not("client_id", "is", null)
              .order("id"),
          )),
        );
      const linkIds = links.map((l) => l.id);
      const status = {},
        assign = {},
        cks = {},
        photos = {},
        dobs = {};
      const since = new Date(Date.now() - 400 * DAY).toISOString();
      for (const ids of chunks(linkIds)) {
        const s = await admin
          .from("coach_status")
          .select(
            "link_id, name:data->>name, st:data->st, wts:data->view->profile->wts",
          )
          .in("link_id", ids);
        if (s.error) throw s.error;
        for (const r of s.data) status[r.link_id] = r;
        const a = await admin
          .from("coach_assign")
          .select("link_id, checkin:data->checkin, phases:data->phases")
          .in("link_id", ids);
        if (a.error) throw a.error;
        for (const r of a.data)
          assign[r.link_id] = { checkin: r.checkin, phases: r.phases };
        const k = await all(() =>
          admin
            .from("coach_checkins")
            .select("id, link_id, kind, week, created_at, feedback_at")
            .in("link_id", ids)
            .gte("created_at", new Date(Date.now() - 120 * DAY).toISOString())
            .order("id"),
        );
        for (const r of k) (cks[r.link_id] = cks[r.link_id] || []).push(r);
        // a date of birth the client gave in their consultation, to a question linked to it (f: 'dob'), for
        // the birthday rule: their answer, which the coach already reads, and nothing else of it is kept
        const cs = await all(() =>
          admin
            .from("coach_checkins")
            .select("link_id, answers, created_at")
            .in("link_id", ids)
            .eq("kind", "consult")
            .order("created_at"),
        );
        for (const r of cs) {
          const a = (Array.isArray(r.answers) ? r.answers : []).find(
            (x) => x && x.f === "dob" && /^\d{4}-\d\d-\d\d$/.test(String(x.a || "")),
          );
          if (a) dobs[r.link_id] = String(a.a);
        }
        const p = await all(() =>
          admin
            .from("coach_photos")
            .select("link_id, d")
            .in("link_id", ids)
            .gte("d", since.slice(0, 10))
            .order("path"),
        );
        for (const r of p)
          if (!photos[r.link_id] || r.d > photos[r.link_id])
            photos[r.link_id] = r.d;
      }
      const done = new Set();
      for (const ids of chunks(coachIds))
        for (const r of await all(() =>
          admin
            .from("coach_rule_runs")
            .select("rule_id, link_id, occ")
            .in("coach_id", ids)
            .gte("created_at", since)
            .order("id"),
        ))
          done.add(r.rule_id + ":" + r.link_id + ":" + r.occ);
      const byCoach = {};
      for (const l of links) {
        const s = status[l.id] || {};
        (byCoach[l.coach_id] = byCoach[l.coach_id] || []).push({
          link: l,
          name: s.name || l.client_name || "",
          st: s.st || {},
          wts: Array.isArray(s.wts) ? s.wts : [],
          assign: assign[l.id] || {},
          cks: cks[l.id] || [],
          lastPhoto: photos[l.id] || "",
          dob: dobs[l.id] || "",
        });
      }
      const coaches = coachIds.map((id) => {
        const a = autos.find((x) => x.coach_id === id) || {};
        return {
          id,
          paused: !!a.paused,
          off: a.off_links || [],
          rules: rules.filter((r) => r.coach_id === id),
        };
      });
      return { coaches, clients: byCoach, done, open: await all(openQ) };
    },
    async addRuns(rows) {
      const out = [];
      for (const part of chunks(rows, 100)) {
        const { data, error } = await admin
          .from("coach_rule_runs")
          .upsert(
            part.map((r) => ({
              rule_id: r.rule_id,
              coach_id: r.coach_id,
              link_id: r.link_id,
              occ: r.occ,
              kind: r.kind,
              act: r.act,
              state: r.state,
              body: r.body,
            })),
            { onConflict: "rule_id,link_id,occ", ignoreDuplicates: true },
          )
          .select("id, link_id, coach_id, state");
        if (error) throw error;
        out.push(...data);
      }
      return out;
    },
    async auto(id) {
      const { data, error } = await admin.rpc("coach_rule_auto", { p_run: id });
      if (error) throw error;
      return data;
    },
    async fail(id) {
      await admin
        .from("coach_rule_runs")
        .update({ state: "failed", done_at: new Date().toISOString() })
        .eq("id", id)
        .eq("state", "queued");
    },
  };
}
