// Supabase Edge Function entry point for `connect`: what a coach's other tools send, and reading people out of them.
// The logic is in handler.js. verify_jwt is off in config.toml, because a tool sends with no sign-in: its key is in the address.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { createHandler, sendBody } from "./handler.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const handler = createHandler({
  fetch: (url: string, init?: RequestInit) => fetch(url, init),
  base: SUPABASE_URL.replace(/\/+$/, "") + "/functions/v1/connect/in/",
  async whoIs(token: string) {
    const { data, error } = await admin.auth.getUser(token);
    return error || !data.user ? null : { id: data.user.id };
  },
  async rpc(name: string, args: Record<string, unknown>) {
    const { data, error } = await admin.rpc(name, args);
    if (error) throw new Error(error.message);
    return data;
  },
});
const json = (out: { status: number; body: unknown }) =>
  new Response(JSON.stringify(out.body), {
    status: out.status,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const at = /\/connect\/in\/([^/?]*)\/?$/.exec(new URL(req.url).pathname);
  // some tools look at an address before they take it: it is there, and a look adds nothing
  if (at && (req.method === "GET" || req.method === "HEAD"))
    return new Response(req.method === "HEAD" ? null : "Ember is listening here. Send with POST.", { headers: cors });
  if (req.method !== "POST") return json({ status: 405, body: { error: "post_only" } });
  if (at) return json(await handler.take(at[1].toLowerCase(), await sendBody(req)));
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const b = await req.json().catch(() => null);
  return json(await handler.signedIn(token, b && typeof b === "object" ? b : {}));
});
