// What the coach's tools send, through the connect function's own handler to a running LOCAL database, as a real coach: an
// address made as the app makes it, a send in each tool's own shape, and what the coach then reads in Sales.
// (Addresses end in .invalid: one at example.com is how a tool sends its own test, and adds nobody.)
//   npm run test:connections:e2e   (after `npm run start`)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { createHandler, sendBody } from "../functions/connect/handler.js";

const env = Object.fromEntries(
  execFileSync("npx", ["supabase", "status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
    .split("\n")
    .map((l) => /^([A-Z_]+)="?(.*?)"?$/.exec(l))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
assert.match(env.API_URL, /^http:\/\/(127\.0\.0\.1|localhost)/, "a local database only");
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, opts),
  coach = createClient(env.API_URL, env.ANON_KEY, opts);
const email = `connect-${Date.now()}@example.com`,
  password = "a-long-test-password-1";
const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
assert.ifError(made.error);
const { data: signed, error } = await coach.auth.signInWithPassword({ email, password });
assert.ifError(error);
const rpc = async (c, name, args) => {
  const r = await c.rpc(name, args);
  if (r.error) throw new Error(name + ": " + r.error.message);
  return r.data;
};
const at = new Date(Date.now() + 3 * 864e5).toISOString().replace(/\.\d+Z/, "Z"),
  end = new Date(Date.parse(at) + 30 * 6e4).toISOString();
// Calendly as its API answers, for the signed-in half
const calendly = async (url) => {
  const u = String(url),
    ok = (b) => new Response(JSON.stringify(b), { status: 200, headers: { "Content-Type": "application/json" } });
  if (u.endsWith("/users/me"))
    return ok({ resource: { uri: "https://api.calendly.com/users/U1", current_organization: "https://api.calendly.com/organizations/O1" } });
  if (u.includes("webhook_subscriptions")) return ok({ resource: { uri: u + "/W1" }, collection: [] });
  if (u.includes("/invitees"))
    return ok({
      collection: [{ uri: "https://api.calendly.com/scheduled_events/E9/invitees/I9", name: "Orla Ahead", email: "orla@people.invalid", status: "active", questions_and_answers: [] }],
      pagination: {},
    });
  if (u.includes("scheduled_events"))
    return ok({ collection: [{ uri: "https://api.calendly.com/scheduled_events/E9", name: "Intro call", start_time: at, end_time: end, status: "active" }], pagination: {} });
  throw new Error("not expected: " + u);
};
const h = createHandler({
  fetch: calendly,
  base: "http://local/connect/in/",
  whoIs: async (t) => {
    const { data } = await admin.auth.getUser(t);
    return data.user ? { id: data.user.id } : null;
  },
  rpc: (n, a) => rpc(admin, n, a),
});
const post = async (key, body, type = "application/json") =>
  h.take(key, await sendBody(new Request("http://local/", { method: "POST", headers: { "Content-Type": type }, body: typeof body === "string" ? body : JSON.stringify(body) })));
const make = (tool, label) => rpc(coach, "connect_make", { p_tool: tool, p_label: label });

try {
  await rpc(coach, "sales_home", {}); // the workspace, as opening Sales makes it
  const tally = await make("tally", "Tally");
  assert.match(tally.key, /^[0-9a-f]{36}$/);
  let r = await post(tally.key, {
    eventId: "e1",
    eventType: "FORM_RESPONSE",
    data: {
      responseId: "r1",
      formName: "Start here",
      fields: [
        { key: "a", label: "Your name", type: "INPUT_TEXT", value: "Niamh Quinn" },
        { key: "b", label: "Email", type: "INPUT_EMAIL", value: "niamh@people.invalid" },
        { key: "c", label: "What is your goal?", type: "TEXTAREA", value: "Get stronger" },
        { key: "d", label: "Any injuries?", type: "TEXTAREA", value: "A bad knee" },
      ],
    },
  });
  assert.equal(r.status, 200);

  const chat = await make("manychat", "ManyChat");
  r = await post(chat.key, { first_name: "Cian", last_name: "", ig_username: "cian.lifts", email: "", phone: "" });
  assert.equal(r.status, 200);

  const other = await make("other", "Zapier");
  r = await post(other.key, "name=Aoife+Byrne&email=aoife%40people.invalid", "application/x-www-form-urlencoded");
  assert.equal(r.status, 200);

  const cal = await make("calcom", "Cal.com");
  const booking = {
    uid: "b1",
    title: "Intro call",
    startTime: at,
    endTime: end,
    attendees: [{ name: "Fionn Daly", email: "fionn@people.invalid", timeZone: "Europe/Dublin" }],
  };
  assert.equal((await post(cal.key, { triggerEvent: "PING", payload: {} })).status, 200);
  assert.equal((await post(cal.key, { triggerEvent: "BOOKING_CREATED", payload: booking })).status, 200);

  // Calendly, signed in with the coach's own token, then a booking already made comes in
  const c = await h.signedIn(signed.session.access_token, { action: "calendly", tool: "calendly", key: "eyJraWQiOiIx.a-made-up-token-for-the-test.abcdefghijkl" });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.equal(c.body.ahead, 1);

  const ws = made.data.user.id,
    span = { p_ws: ws, p_from: new Date().toISOString(), p_to: new Date(Date.now() + 30 * 864e5).toISOString() },
    home = { leads: await rpc(coach, "sales_leads", { p_ws: ws }), calls: await rpc(coach, "sales_calls", span) },
    by = (e) => home.leads.find((l) => l.email === e);
  assert.ok(by("niamh@people.invalid") && by("aoife@people.invalid") && by("fionn@people.invalid") && by("orla@people.invalid"));
  assert.ok(home.leads.some((l) => l.ig === "cian.lifts"));
  assert.equal(by("fionn@people.invalid").kind, "booked");
  assert.deepEqual(home.calls.map((x) => x.type).sort(), ["calcom", "calendly"]);
  const one = JSON.stringify(await rpc(coach, "sales_lead", { p_id: by("niamh@people.invalid").id }));
  assert.match(one, /Get stronger/);
  assert.doesNotMatch(one, /bad knee/, "an answer about health is not kept");

  // cancelled there, cancelled here
  assert.equal((await post(cal.key, { triggerEvent: "BOOKING_CANCELLED", payload: booking })).status, 200);
  const after = await rpc(coach, "sales_calls", span);
  assert.ok(after.filter((x) => x.type === "calcom").every((x) => x.cancelledAt));

  const list = await rpc(coach, "connect_list", {});
  assert.deepEqual(list.map((x) => x.tool).sort(), ["calcom", "calendly", "manychat", "other", "tally"]);
  assert.ok(list.filter((x) => x.tool !== "calendly").every((x) => x.last_at && !x.err));
  assert.ok(!JSON.stringify(list).includes(tally.key), "the key is never answered again");

  await rpc(coach, "mkt_hook_drop", { p_id: tally.id });
  assert.equal((await post(tally.key, { name: "Late", email: "late@people.invalid" })).status, 404);
  console.log("connections, end to end: passed");
} finally {
  await admin.auth.admin.deleteUser(made.data.user.id);
}
