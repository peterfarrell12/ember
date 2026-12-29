// Supabase Edge Function entry point for `instagram` (Sales round 4: a coach's Instagram messages and comments, behind the
// owner's switch ig_inbox). The logic is in handler.js, the database's half in
// supabase/migrations/20270503100000_sales_instagram.sql and 20270507100000_sales_ig_comments.sql.
//
// Needs three secrets of the Supabase project (Edge Functions, Secrets), from the one Meta app Ember shares with
// Marketing, with Instagram API with Instagram Login and the permissions instagram_business_basic,
// instagram_business_manage_messages and instagram_business_manage_comments. Meta sends notices of comments only once
// the app is Live with Advanced Access to that last one, and only for a public account. The secrets are never in the app or in git:
// Posting by itself (coach_posts, 20270521100000_coach_posts.sql) also needs instagram_business_content_publish, with
// Advanced Access, on the same app; the database's clock calls this function with x-ember-cron when a post is due.
//   IG_APP_ID, IG_APP_SECRET, IG_VERIFY_TOKEN (any long random string, typed into the app's webhook settings too)
// Register this function's own address as both the OAuth redirect and the webhook callback, subscribed to messages and comments:
//   https://<project>.supabase.co/functions/v1/instagram
// EMBER_APP_URLS may list, separated by commas, the web addresses a browser may be sent back to; the first is the
// default. Deploy it with --no-verify-jwt: Meta's notices and the browser coming back carry no Supabase sign-in.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { createHandler } from "./handler.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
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
  appId: Deno.env.get("IG_APP_ID") || "",
  appSecret: Deno.env.get("IG_APP_SECRET") || "",
  verifyToken: Deno.env.get("IG_VERIFY_TOKEN") || "",
  redirectUri: SUPABASE_URL.replace(/\/$/, "") + "/functions/v1/instagram",
  appUrls,
  async whoIs(token: string) {
    const { data, error } = await admin.auth.getUser(token);
    return error || !data.user ? null : { id: data.user.id };
  },
  async rpc(name: string, args: Record<string, unknown>) {
    const { data, error } = await admin.rpc(name, args);
    if (error) throw error;
    return data;
  },
  async cronOk(secret: string) {
    const { data, error } = await admin.rpc("automations_secret_ok", { p: String(secret || "") });
    return !error && data === true;
  },
  // Instagram fetches a post's picture itself, so it is one of the coach's own in the public bucket
  picUrl: (path: string) => SUPABASE_URL.replace(/\/$/, "") + "/storage/v1/object/public/mail-pictures/" + path,
  states: {
    async put(state: string, ws: string, back: string) {
      await admin.from("ig_states").delete().lt("created_at", new Date(Date.now() - 3600000).toISOString());
      const { error } = await admin.from("ig_states").insert({ state, ws, back });
      if (error) throw error;
    },
    async take(state: string) {
      const { data } = await admin.from("ig_states").delete().eq("state", state).select().maybeSingle();
      return data ? { ws: data.ws, back: data.back, at: Date.parse(data.created_at) } : null;
    },
  },
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = new URL(req.url);
  if (req.method === "GET") {
    const q = url.searchParams;
    if (q.get("hub.mode")) {
      const r = handler.verify({
        mode: q.get("hub.mode"),
        token: q.get("hub.verify_token"),
        challenge: q.get("hub.challenge"),
      });
      return new Response(r.text, { status: r.status, headers: { "Content-Type": "text/plain" } });
    }
    const r = await handler.callback({
      code: q.get("code") || undefined,
      state: q.get("state") || undefined,
      error: q.get("error") || undefined,
    });
    return new Response(null, { status: 302, headers: { Location: r.location, "Cache-Control": "no-store" } });
  }
  if (req.method !== "POST") return json(405, { error: { code: "bad_request" } });
  const sig = req.headers.get("X-Hub-Signature-256");
  if (sig) {
    const raw = await req.text();
    const r = await handler.notice(raw, sig);
    return json(r.status, r.body);
  }
  const cron = req.headers.get("x-ember-cron");
  if (cron) {
    const r = await handler.posts(cron);
    return json(r.status, r.body);
  }
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const body = await req.json().catch(() => ({}));
  const r = await handler.handle({ token, body });
  return json(r.status, r.body);
});
