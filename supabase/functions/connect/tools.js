// Reading people out of a tool with a key the coach made in that tool. The key is used for the request in hand and is
// never stored, never logged and never sent anywhere but the tool's own address, which is fixed here: a coach's words
// choose between these hosts and can name no other. A page at a time, so a long list never holds a request open.
//   Calendly    https://developer.calendly.com/ (users:read, scheduled_events:read, webhooks:write)
//   HighLevel   https://help.gohighlevel.com/support/solutions/articles/155000003054-private-integrations
//   HubSpot     https://developers.hubspot.com/docs/apps/developer-platform/build-apps/authentication/account-service-keys
//   Kit         https://developers.kit.com/api-reference/authentication
//   Mailchimp   https://mailchimp.com/developer/marketing/
//   MailerLite  https://developers.mailerlite.com/docs/subscribers
import { calendlyBooking } from "./read.js";

/** What went wrong, as a word the app has a sentence for. */
export class ToolError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
const s = (v, n = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const day = (v) => (/^\d{4}-\d{2}-\d{2}/.exec(String(v ?? "")) || [""])[0];
const tagsOf = (list) => (Array.isArray(list) ? list : []).map((t) => s(t, 24)).filter(Boolean).slice(0, 8);

async function ask(fetch, url, init) {
  let r;
  try {
    // never follow a redirect: the key would go with it
    r = await fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(20000) });
  } catch {
    throw new ToolError("no_answer");
  }
  if (r.status === 401) throw new ToolError("bad_key");
  if (r.status === 403) throw new ToolError("no_access");
  if (r.status === 429) throw new ToolError("busy");
  if (!r.ok) throw new ToolError(r.status === 400 || r.status === 404 || r.status === 422 ? "refused" : "no_answer");
  if (r.status === 204) return null;
  const j = await r.json().catch(() => null);
  if (!j) throw new ToolError("no_answer");
  return j;
}
const bearer = (key) => ({ Authorization: "Bearer " + key, Accept: "application/json" });

const CAL = "https://api.calendly.com";
const calUri = (u, kind) =>
  new RegExp("^https://api\\.calendly\\.com/" + kind + "/[A-Za-z0-9_-]+$").test(String(u || "")) ? u : "";

export async function calendlyMe(fetch, key) {
  const { resource } = await ask(fetch, CAL + "/users/me", { headers: bearer(key) });
  const user = calUri(resource && resource.uri, "users"),
    org = calUri(resource && resource.current_organization, "organizations");
  if (!user || !org) throw new ToolError("no_answer");
  return { user, org };
}
/** A page of bookings with who booked each: { rows: [booking], next } */
async function calendlyPage(fetch, key, q) {
  const list = await ask(fetch, `${CAL}/scheduled_events?${new URLSearchParams(q)}`, { headers: bearer(key) }),
    evs = (Array.isArray(list.collection) ? list.collection : []).filter((e) => calUri(e && e.uri, "scheduled_events")),
    rows = [];
  for (let i = 0; i < evs.length; i += 5) {
    const got = await Promise.all(
      evs.slice(i, i + 5).map((e) => ask(fetch, e.uri + "/invitees?count=100", { headers: bearer(key) })),
    );
    got.forEach((g, j) => {
      for (const inv of Array.isArray(g.collection) ? g.collection : [])
        rows.push({ ...calendlyBooking(inv, evs[i + j]), status: inv.status });
    });
  }
  return { rows, next: s(list.pagination && list.pagination.next_page_token, 600) };
}

/** The bookings still to come, up to fifty of them. */
export async function calendlyAhead(fetch, key, user, now) {
  const { rows } = await calendlyPage(fetch, key, {
    user,
    status: "active",
    min_start_time: new Date(now).toISOString(),
    sort: "start_time:asc",
    count: "50",
  });
  return rows.filter((r) => r.status === "active");
}

/**
 * Asks Calendly to tell Ember of each booking and cancellation, at this address. An older address of Ember's on the
 * same account is taken off first, so nothing arrives twice.
 * @param {string} base where Ember's addresses start
 */
export async function calendlyHook(fetch, key, me, url, base) {
  const q = new URLSearchParams({ organization: me.org, user: me.user, scope: "user", count: "100" });
  const had = await ask(fetch, `${CAL}/webhook_subscriptions?${q}`, { headers: bearer(key) });
  await ask(fetch, CAL + "/webhook_subscriptions", {
    method: "POST",
    headers: { ...bearer(key), "Content-Type": "application/json" },
    body: JSON.stringify({
      url,
      events: ["invitee.created", "invitee.canceled"],
      organization: me.org,
      user: me.user,
      scope: "user",
    }),
  });
  for (const w of Array.isArray(had.collection) ? had.collection : [])
    if (String(w.callback_url || "").startsWith(base) && calUri(w.uri, "webhook_subscriptions"))
      await ask(fetch, w.uri, { method: "DELETE", headers: bearer(key) }).catch(() => null);
}

/* ---------- a page of people from each tool: { people, next } ---------- */
const PULL = {
  // everyone who booked in the last year
  async calendly(fetch, key, _x, cur, now) {
    const me = await calendlyMe(fetch, key),
      q = {
        user: me.user,
        min_start_time: new Date(now - 365 * 86400000).toISOString(),
        max_start_time: new Date(now).toISOString(),
        sort: "start_time:desc",
        count: "25",
      };
    if (cur) q.page_token = cur;
    const { rows, next } = await calendlyPage(fetch, key, q);
    return {
      people: rows.map((r) => ({
        first: r.first,
        last: r.last,
        email: r.email,
        phone: r.phone,
        ig: r.ig,
        tz: r.tz,
        at: day(r.at),
        note: `Booked ${r.name || "a call"} on Calendly${r.status === "canceled" ? ", then called it off" : ""}`,
      })),
      next,
    };
  },
  async ghl(fetch, key, x, cur) {
    const loc = s(x.location, 60);
    if (!/^[A-Za-z0-9]{10,40}$/.test(loc)) throw new ToolError("no_location");
    let after = null;
    if (cur) {
      try {
        after = JSON.parse(cur);
      } catch {
        after = null;
      }
      if (!Array.isArray(after) || after.length > 4) throw new ToolError("refused");
    }
    const j = await ask(fetch, "https://services.leadconnectorhq.com/contacts/search", {
      method: "POST",
      headers: { ...bearer(key), Version: "2021-07-28", "Content-Type": "application/json" },
      body: JSON.stringify({ locationId: loc, pageLimit: 200, ...(after ? { searchAfter: after } : { page: 1 }) }),
    });
    const list = Array.isArray(j.contacts) ? j.contacts : [],
      end = list.length === 200 ? list[list.length - 1].searchAfter : null;
    return {
      people: list.map((c) => ({
        first: s(c.firstName || c.firstNameLowerCase, 40),
        last: s(c.lastName || c.lastNameLowerCase, 40),
        email: s(c.email),
        phone: s(c.phone, 24),
        country: s(c.country, 40),
        tz: s(c.timezone, 40),
        at: day(c.dateAdded),
        tags: tagsOf(c.tags),
        note: c.source ? "Source in HighLevel: " + s(c.source, 80) : "",
      })),
      next: Array.isArray(end) ? JSON.stringify(end) : "",
    };
  },
  async hubspot(fetch, key, _x, cur) {
    const q = new URLSearchParams({
      limit: "100",
      properties: "firstname,lastname,email,phone,mobilephone,country,createdate",
    });
    if (cur) q.set("after", s(cur, 60));
    const j = await ask(fetch, "https://api.hubapi.com/crm/v3/objects/contacts?" + q, { headers: bearer(key) });
    return {
      people: (Array.isArray(j.results) ? j.results : []).map(({ properties: p = {} }) => ({
        first: s(p.firstname, 40),
        last: s(p.lastname, 40),
        email: s(p.email),
        phone: s(p.phone || p.mobilephone, 24),
        country: s(p.country, 40),
        at: day(p.createdate),
      })),
      next: s(j.paging && j.paging.next && j.paging.next.after, 60),
    };
  },
  async kit(fetch, key, _x, cur) {
    const q = new URLSearchParams({ status: "all", per_page: "500", include: "tags" });
    if (cur) q.set("after", s(cur, 200));
    const j = await ask(fetch, "https://api.kit.com/v4/subscribers?" + q, {
      headers: { "X-Kit-Api-Key": key, Accept: "application/json" },
    });
    return {
      people: (Array.isArray(j.subscribers) ? j.subscribers : []).map((p) => ({
        name: s(p.first_name, 80),
        email: s(p.email_address),
        tags: tagsOf((Array.isArray(p.tags) ? p.tags : []).map((t) => (t && t.name) || t)),
        // a complaint is someone who must not be written to again, as an unsubscribe is
        status: { cancelled: "unsubscribed", complained: "unsubscribed", bounced: "bounced", inactive: "unconfirmed" }[p.state] || "",
      })),
      next: j.pagination && j.pagination.has_next_page ? s(j.pagination.end_cursor, 200) : "",
    };
  },
  async mailchimp(fetch, key, _x, cur) {
    // the end of a Mailchimp key names the data centre it belongs to
    const m = /^[A-Za-z0-9_-]{10,80}-([a-z]{2}\d{1,3})$/.exec(key);
    if (!m) throw new ToolError("bad_key");
    const base = `https://${m[1]}.api.mailchimp.com/3.0`,
      head = { Authorization: "Basic " + btoa("ember:" + key), Accept: "application/json" },
      lists = (await ask(fetch, base + "/lists?count=100&fields=lists.id,lists.name", { headers: head })).lists || [],
      at = /^(\d{1,3}):(\d{1,7})$/.exec(cur || "0:0");
    if (!at) throw new ToolError("refused");
    const i = +at[1],
      off = +at[2],
      l = lists[i];
    if (!l || !/^[A-Za-z0-9]+$/.test(l.id)) return { people: [], next: "" };
    const q = new URLSearchParams({
        count: "500",
        offset: String(off),
        fields: "members.email_address,members.status,members.merge_fields,members.tags,total_items",
      }),
      j = await ask(fetch, `${base}/lists/${l.id}/members?${q}`, { headers: head }),
      list = Array.isArray(j.members) ? j.members : [];
    return {
      people: list.map((p) => {
        const f = p.merge_fields || {};
        return {
          first: s(f.FNAME, 40),
          last: s(f.LNAME, 40),
          email: s(p.email_address),
          phone: s(f.PHONE, 24),
          tags: tagsOf((Array.isArray(p.tags) ? p.tags : []).map((t) => t && t.name)),
          // `transactional` people bought something and never asked for the list
          status: { unsubscribed: "unsubscribed", archived: "unsubscribed", cleaned: "bounced", pending: "unconfirmed", transactional: "unconfirmed" }[p.status] || "",
        };
      }),
      next: list.length === 500 ? `${i}:${off + 500}` : lists[i + 1] ? `${i + 1}:0` : "",
    };
  },
  async mailerlite(fetch, key, _x, cur) {
    const q = new URLSearchParams({ limit: "500" });
    if (cur) q.set("cursor", s(cur, 400));
    const j = await ask(fetch, "https://connect.mailerlite.com/api/subscribers?" + q, { headers: bearer(key) });
    return {
      people: (Array.isArray(j.data) ? j.data : []).map((p) => ({
        first: s(p.fields && p.fields.name, 40),
        last: s(p.fields && p.fields.last_name, 40),
        email: s(p.email),
        phone: s(p.fields && p.fields.phone, 24),
        // `junk` is someone who marked it as spam
        status: { unsubscribed: "unsubscribed", junk: "unsubscribed", bounced: "bounced", unconfirmed: "unconfirmed" }[p.status] || "",
      })),
      next: s(j.meta && j.meta.next_cursor, 400),
    };
  },
};
export const PULLS = Object.keys(PULL);
export const pull = (fetch, tool, key, extra, cursor, now) => PULL[tool](fetch, key, extra || {}, cursor || "", now);

