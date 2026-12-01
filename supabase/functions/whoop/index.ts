// Supabase Edge Function entry point for `whoop`. The logic is in handler.js.
//
// Needs two secrets of the Supabase project (Edge Functions, Secrets), from the app registered at
// developer.whoop.com. They are never in the app or in git:
//   WHOOP_CLIENT_ID, WHOOP_CLIENT_SECRET
// The redirect address to register with WHOOP is this function's own address:
//   https://<project>.supabase.co/functions/v1/whoop
// EMBER_APP_URLS may list, separated by commas, the web addresses a browser may be sent back to; the
// first is the default.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { createHandler } from "./handler.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const appUrls = (
  Deno.env.get("EMBER_APP_URLS") ||
  "https://ember.peterfarrell2712.workers.dev/,http://localhost:8765/,http://127.0.0.1:8765/index.html"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const handler = createHandler({
  fetch: (url: string, init?: RequestInit) => fetch(url, init),
  clientId: Deno.env.get("WHOOP_CLIENT_ID") || "",
  clientSecret: Deno.env.get("WHOOP_CLIENT_SECRET") || "",
  redirectUri: SUPABASE_URL.replace(/\/$/, "") + "/functions/v1/whoop",
  appUrls,
  async whoIs(token: string) {
    const { data, error } = await admin.auth.getUser(token);
    return error || !data.user ? null : { id: data.user.id };
  },
  store: {
    async putState(state: string, row: { user_id: string; back: string; at: number }) {
      // old, unused states are cleared as new ones are made
      await admin.from("whoop_states").delete().lt("created_at", new Date(Date.now() - 3600000).toISOString());
      const { error } = await admin
        .from("whoop_states")
        .insert({ state, user_id: row.user_id, back: row.back, created_at: new Date(row.at).toISOString() });
      if (error) throw error;
    },
    async takeState(state: string) {
      const { data } = await admin.from("whoop_states").delete().eq("state", state).select().maybeSingle();
      return data ? { user_id: data.user_id, back: data.back, at: Date.parse(data.created_at) } : null;
    },
    async getLink(userId: string) {
      const { data } = await admin.from("whoop_links").select("*").eq("user_id", userId).maybeSingle();
      return data
        ? { access_token: data.access_token, refresh_token: data.refresh_token, expires_at: Date.parse(data.expires_at) }
        : null;
    },
    async putLink(userId: string, link: { access_token: string; refresh_token: string; expires_at: number }) {
      const { error } = await admin.from("whoop_links").upsert({
        user_id: userId,
        access_token: link.access_token,
        refresh_token: link.refresh_token,
        expires_at: new Date(link.expires_at).toISOString(),
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
    },
    async delLink(userId: string) {
      await admin.from("whoop_links").delete().eq("user_id", userId);
    },
  },
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  // WHOOP sends the person's browser here with a code: no sign-in travels with it, the state says who it is
  if (req.method === "GET") {
    const q = new URL(req.url).searchParams;
    const r = await handler.callback({
      code: q.get("code") || undefined,
      state: q.get("state") || undefined,
      error: q.get("error") || undefined,
    });
    return new Response(null, { status: 302, headers: { Location: r.location, "Cache-Control": "no-store" } });
  }
  if (req.method !== "POST")
    return json(405, { error: { code: "bad_request", message: "POST only." } });
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const body = await req.json().catch(() => ({}));
  const r = await handler.handle({ token, body });
  return json(r.status, r.body);
});
