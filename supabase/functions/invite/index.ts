// Supabase Edge Function entry point for `invite`. The logic is in handler.js.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { createHandler } from "./handler.js";
import { makeMailer } from "../_shared/mail.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  {
    auth: { persistSession: false, autoRefreshToken: false },
  },
);
// the email service is behind Ember's one adapter (../_shared/mail.js), on the account stream: an invitation
// is about the person's own coaching, in fixed words. Its secrets are the project's, never in the app or git
const mailer = makeMailer(Deno.env.toObject(), { fetch: (u, i) => fetch(u, i) });
const APP = (
  Deno.env.get("EMBER_APP_URL") ||
  (Deno.env.get("EMBER_APP_URLS") || "").split(",")[0] ||
  ""
).trim();

const handle = createHandler({
  on: mailer.on,
  appUrl: APP,
  async whoIs(token: string) {
    const { data, error } = await admin.auth.getUser(token);
    return error || !data.user ? null : { id: data.user.id };
  },
  async claim(coachId: string, linkId: string) {
    const { data, error } = await admin.rpc("coach_invite_email_claim", {
      p_coach: coachId,
      p_link: linkId,
    });
    if (error) throw new Error(error.message);
    return data;
  },
  async send(mail: { to: string; subject: string; text: string; html: string }) {
    await mailer.send({ ...mail, from: mailer.from, stream: "account" });
  },
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST")
    return json(405, { error: { code: "bad_request", message: "POST only." } });
  const token = (req.headers.get("Authorization") || "").replace(
    /^Bearer\s+/i,
    "",
  );
  const body = await req.json().catch(() => null);
  const out = await handle({ token, body });
  return json(out.status, out.body);
});
