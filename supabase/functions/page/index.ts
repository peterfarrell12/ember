// Supabase Edge Function entry point for `page`: an enquiry from a coach's public page. The logic is in
// handler.js. It is called only by the site's Worker, which sends PAGE_KEY (verify_jwt is off in config.toml, as the visitor
// has no account); the database function it asks is open to the service role alone.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { createHandler } from "./handler.js";

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const handle = createHandler({
  // the scramble's key comes from a secret of the project, never sent anywhere
  secret: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  // shared with the site's Worker alone; until both have it the function takes nothing
  pageKey: Deno.env.get("PAGE_KEY") || "",
  async enquire(slug: string, p: unknown, net: string) {
    const { data, error } = await admin.rpc("coach_page_enquire", { p_slug: slug, p, p_net: net });
    if (error) throw new Error(error.message);
    return data;
  },
});

Deno.serve(async (req) => {
  let body: unknown = null;
  if (req.method === "POST") {
    try {
      body = await req.json();
    } catch {
      body = null;
    }
  }
  const out = await handle({ method: req.method, body, net: req.headers.get("x-ember-net") || "",
    key: req.headers.get("x-ember-page") || "",
  });
  return new Response(out.body === null ? null : JSON.stringify(out.body), {
    status: out.status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
});
