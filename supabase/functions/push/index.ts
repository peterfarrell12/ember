// Supabase Edge Function entry point for `push`. The logic is in handler.js, the sending in send.js, the
// tables in db.js. Called by the database, with the header x-ember-cron, and by the app only to ask { ask: "phones" } (see handler.js).
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { createHandler, makeSend } from "./handler.js";
import { makeDb } from "./db.js";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = makeDb(admin);
const send = makeSend(Deno.env.toObject(), {
  fetch: (u, i) => fetch(u, i),
  now: () => Date.now(),
  vapid: () => db.vapid(),
});
const handler = createHandler({ db, send });

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: { code: "bad_request", message: "POST only." } });
  try {
    let ask = "";
    try {
      const b = await req.json();
      ask = b && typeof b.ask === "string" ? b.ask : "";
    } catch (_) {
      ask = "";
    }
    const r = await handler.handle({ cron: req.headers.get("x-ember-cron") || "", ask });
    return json(r.status, r.body);
  } catch (e) {
    console.error(e);
    return json(500, { error: { code: "server", message: "Notifications could not be sent just now." } });
  }
});
