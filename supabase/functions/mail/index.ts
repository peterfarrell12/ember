// Supabase Edge Function entry point for `mail`. The logic is in handler.js, the email service behind
// ../_shared/mail.js, the tables in db.js. Its secrets are the project's: see ../_shared/mail.js.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { createHandler } from "./handler.js";
import { makeDb } from "./db.js";
import { makeMailer } from "../_shared/mail.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const APP = (Deno.env.get("EMBER_APP_URL") || (Deno.env.get("EMBER_APP_URLS") || "").split(",")[0] || "").trim();
const handler = createHandler({
  db: makeDb(admin),
  mailer: makeMailer(Deno.env.toObject(), { fetch: (u, i) => fetch(u, i) }),
  appUrl: APP,
  fnUrl: Deno.env.get("SUPABASE_URL")!.replace(/\/+$/, "") + "/functions/v1",
  // where coaches' pages live ({page_link} in a campaign), and where a picture in an email is fetched from
  siteUrl: Deno.env.get("EMBER_SITE_URL") || "https://embertrain.com",
  picBase: Deno.env.get("SUPABASE_URL")!.replace(/\/+$/, "") + "/storage/v1/object/public/mail-pictures",
  async whoIs(token: string) {
    const { data, error } = await admin.auth.getUser(token);
    return error || !data.user ? null : { id: data.user.id };
  },
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: { code: "bad_request", message: "POST only." } });
  try {
    const raw = await req.text();
    let body: unknown = null;
    try {
      body = JSON.parse(raw);
    } catch (_e) {
      body = null;
    }
    const headers: Record<string, string> = {};
    for (const k of ["svix-id", "svix-timestamp", "svix-signature"]) {
      const v = req.headers.get(k);
      if (v) headers[k] = v;
    }
    const auth = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const r = await handler.handle({
      cron: req.headers.get("x-ember-cron") || "",
      // the anon key is sent as a bearer by the public pages; it is nobody's sign-in
      token: auth && auth !== Deno.env.get("SUPABASE_ANON_KEY") ? auth : "",
      body,
      raw,
      headers,
      query: { u: new URL(req.url).searchParams.get("u") || "" },
    });
    return json(r.status, r.body);
  } catch (e) {
    console.error(e);
    return json(500, { error: { code: "server", message: "That did not work just now." } });
  }
});
