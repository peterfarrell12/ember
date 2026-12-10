// Supabase Edge Function entry point for `calendar`, a coach's calendar link. The logic is in handler.js.
// It is fetched by calendar apps with no sign-in (verify_jwt is off in config.toml): the key in the address
// is checked by the database, which is asked with the public key only, as the widgets ask for their counts.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { createHandler } from "./handler.js";

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const APP = (
  Deno.env.get("EMBER_APP_URL") ||
  (Deno.env.get("EMBER_APP_URLS") || "").split(",")[0] ||
  ""
).trim();

const handle = createHandler({
  appUrl: APP,
  async read(key: string) {
    const { data, error } = await db.rpc("cal_feed_read", { p_key: key });
    if (error) throw new Error(error.message);
    return data;
  },
});

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const out = await handle({ method: req.method, key: url.searchParams.get("k") });
  return new Response(out.body, {
    status: out.status,
    headers: {
      "Content-Type": out.type,
      // the calendar app decides how often it asks; nothing in between should keep a copy
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
      ...(out.status === 200 ? { "Content-Disposition": 'inline; filename="ember-train.ics"' } : {}),
    },
  });
});
