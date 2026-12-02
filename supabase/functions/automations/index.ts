// Supabase Edge Function entry point for `automations`. The logic is in handler.js, the tables in db.js.
//
// Called by the database's schedule every fifteen minutes (automations_tick in the migration
// 20261208100000_coach_automations.sql), with the header x-ember-cron carrying a secret the database made and
// keeps in its vault; and by a coach's app when it opens, signed in as the coach. It needs no secret of its own
// beyond what every function has.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { createHandler } from "./handler.js";
import { makeDb } from "./db.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const handler = createHandler({ db: makeDb(admin) });

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: { code: "bad_request", message: "POST only." } });
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const cron = req.headers.get("x-ember-cron") || "";
  try {
    const r = await handler.handle({ token: cron ? "" : token, cron });
    return json(r.status, r.body);
  } catch (e) {
    console.error(e);
    return json(500, { error: { code: "server", message: "The rules could not be run just now." } });
  }
});
