// Supabase Edge Function entry point for `page`: an enquiry, a magnet's or a form's send, or a download, from a
// coach's public page. The logic is in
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
  async take(slug: string, code: string, p: unknown, net: string) {
    const { data, error } = await admin.rpc("coach_page_take", { p_slug: slug, p_code: code, p, p_net: net });
    if (error) throw new Error(error.message);
    return data;
  },
  // another app's send to a coach's address: the key, the lead's fields and the scrambled network
  async hook(key: string, p: unknown, net: string) {
    const { data, error } = await admin.rpc("coach_hook_take", { p_key: key, p, p_net: net });
    if (error) throw new Error(error.message);
    return data;
  },
  // a quiz's result for a form's answers, counted by the database
  async quiz(slug: string, code: string, answers: unknown) {
    const { data, error } = await admin.rpc("coach_page_quiz_result", { p_slug: slug, p_code: code, p_answers: answers });
    if (error) throw new Error(error.message);
    return data;
  },
  // a magnet's file: a link of six hours to the private file, made only for a key that still holds
  async download(key: string) {
    const { data, error } = await admin.rpc("coach_page_download", { p_key: key });
    if (error) throw new Error(error.message);
    if (!data || !data.path) return null;
    const signed = await admin.storage.from("coach-files").createSignedUrl(data.path, 6 * 3600, { download: data.name });
    if (signed.error || !signed.data) throw new Error(signed.error?.message || "sign");
    return { url: signed.data.signedUrl, name: data.name };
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
