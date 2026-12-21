// Supabase Edge Function entry point for `call` (Ember Call). The logic is in handler.js. verify_jwt is off in
// config.toml because a lead joins a Sales call with no account: the database decides who is in a call, asked
// as the caller (their own token, or the public key and the key of their own call page).
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { createHandler } from "./handler.js";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const handle = createHandler({
  env: Deno.env.toObject(),
  fetch: (u: string, i?: RequestInit) => fetch(u, i),
  async room(token: string, id: string, key: string | null) {
    const db = createClient(URL_, ANON, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: token ? { Authorization: "Bearer " + token } : {} },
    });
    // asking for nothing after the newest message: only where the caller stands
    const { data, error } = await db.rpc("ember_call_take", { p_id: id, p_key: key, p_after: 9007199254740991 });
    if (error) return null;
    return data;
  },
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: { code: "bad_request", message: "POST only." } });
  let token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  // the public key is not a person
  if (token === ANON) token = "";
  const type = req.headers.get("Content-Type") || "";
  if (type.startsWith("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    if (!form) return json(400, { error: { code: "bad_request", message: "No sound was sent." } });
    const out = await handle({ token, form });
    return json(out.status, out.body);
  }
  const body = await req.json().catch(() => null);
  const out = await handle({ token, body });
  return json(out.status, out.body);
});
