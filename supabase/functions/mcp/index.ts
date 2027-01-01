// Supabase Edge Function entry point for `mcp`, Ember as a connector. The logic is in handler.js.
// verify_jwt is off in config.toml: a connector carries no Ember sign-in, and the key at the end of its address,
// /functions/v1/mcp/<key>, is checked by the database, which holds only its hash (mcp_read).
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { BODY_MAX, createHandler } from "./handler.js";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const handle = createHandler({
  async read(key: string, from: string, to: string) {
    const { data, error } = await admin.rpc("mcp_read", { p_key: key, p_from: from, p_to: to });
    if (error) throw new Error(error.message);
    return data;
  },
});

Deno.serve(async (req) => {
  // connectors are called from a server, which sends no Origin; no other page in a browser has business here
  const from = req.headers.get("origin");
  if (from && !["https://claude.ai", "https://claude.com"].includes(from)) return new Response(null, { status: 403 });
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  if (Number(req.headers.get("content-length") || 0) > BODY_MAX) return new Response(null, { status: 413 });
  const at = /\/mcp\/([^/?]+)\/?$/.exec(new URL(req.url).pathname);
  const out = await handle({ key: at ? at[1] : "", body: await req.text(), headers: req.headers });
  return new Response(out.body ? JSON.stringify(out.body) : null, {
    status: out.status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
});
