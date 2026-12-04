// The `recipe` server function: read the recipe on a web page so its ingredients can be brought into the app.
//
// Most recipe sites publish the recipe as structured data for search engines (schema.org Recipe). This
// function fetches the page, reads that (../_shared/recipe-read.js), and hands back the name, how many it
// serves, the minutes it takes, the list of ingredients and the nutrition per serving the site itself gives.
// The app then matches the ingredients to its own food data, with the person checking them, and shows the
// site's figure beside its own.
//
// Two things are handed back only when the app asks for them:
// - the method (`steps`), asked for when a person saves a recipe to their own recipe book and never for a
//   recipe a coach will send to clients, because the method is the site's own writing;
// - the page's words (`text`), and only when the page publishes no recipe data, so that Ember AI can find the
//   recipe in them. Never a picture, never the page itself.
//
// A function that fetches addresses it is given has to be careful about which addresses:
// - https only, a public DNS name only (no IP addresses, no local or internal names), the standard port;
// - every redirect is checked the same way, and only a few are followed;
// - the page must be HTML, and only the first part of a large page is read;
// - each read counts as one of the person's daily uses, so this cannot be used to fetch pages in bulk.
// No Claude involved here, so no cost.

import { recipeFrom, pageText } from "../_shared/recipe-read.js";
export { plain, recipeFrom, servingsFrom } from "../_shared/recipe-read.js";

export const AGENT =
  "Ember/0.1 (https://ember.peterfarrell2712.workers.dev; reads a recipe a person asked for)";
export const MAX_BYTES = 1_500_000;
export const DAILY_USES = 40; // the same allowance Claude calls count against (CALLS_PER_PERSON_PER_DAY in ai/handler.js; a test holds them equal)
const MAX_HOPS = 4;
const NOT_PUBLIC =
  /(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa|test|example|invalid|onion)$/;

/**
 * The address as a URL if it is one this function is willing to fetch, or null.
 * @param {unknown} raw
 * @param {string} [base] for a redirect's Location, which may be relative
 */
export function publicUrl(raw, base) {
  let text = String(raw == null ? "" : raw).trim();
  if (!text || text.length > 600) return null;
  if (!base && !/^[a-z][a-z0-9+.-]*:/i.test(text)) text = "https://" + text;
  let u;
  try {
    u = new URL(text, base);
  } catch (e) {
    return null;
  }
  if (u.protocol === "http:") u.protocol = "https:";
  const host = u.hostname.toLowerCase();
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    (u.port && u.port !== "443")
  )
    return null;
  // a name with at least one dot whose last part is letters: this rules out IP addresses in every spelling
  if (
    !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(host) ||
    NOT_PUBLIC.test(host)
  )
    return null;
  u.hash = "";
  return u;
}

/** The start of a response as text: at most MAX_BYTES, so a huge page cannot hold the function up. */
async function readStart(res) {
  if (!res.body || !res.body.getReader)
    return (await res.text()).slice(0, MAX_BYTES);
  const reader = res.body.getReader(),
    parts = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
  }
  reader.cancel().catch(() => {});
  const all = new Uint8Array(Math.min(size, MAX_BYTES));
  let at = 0;
  for (const p of parts) {
    const take = p.subarray(0, all.length - at);
    all.set(take, at);
    at += take.length;
  }
  return new TextDecoder().decode(all);
}

const fail = (status, code, message) => ({
  status,
  body: { error: { code, message } },
});

/**
 * @param {{ whoIs: Function, fetch: typeof fetch, callsToday: Function, record: Function, limit: number, today?: () => string }} deps
 */
export function createHandler({
  whoIs,
  fetch: send,
  callsToday,
  record,
  limit,
  today = () => new Date().toISOString().slice(0, 10),
}) {
  return async function handle({ token, body }) {
    const user = token ? await whoIs(token) : null;
    if (!user) return fail(401, "session_expired", "Sign in again.");
    let url = publicUrl(body && body.url);
    if (!url)
      return fail(
        400,
        "not_a_link",
        "That is not a web address this can read.",
      );
    const day = today();
    if ((await callsToday(user.id, day)) >= limit)
      return fail(429, "personal_limit", "Daily allowance reached.");
    await record(user.id, day); // counted before the page is asked for, whatever comes back
    let res;
    try {
      for (let hop = 0; ; hop++) {
        res = await send(url.href, {
          redirect: "manual",
          headers: {
            "User-Agent": AGENT,
            Accept: "text/html,application/xhtml+xml",
          },
          signal: AbortSignal.timeout(9000),
        });
        if (res.status < 300 || res.status >= 400) break;
        const next = publicUrl(res.headers.get("location"), url.href);
        if (res.body) res.body.cancel().catch(() => {});
        if (!next || hop >= MAX_HOPS)
          return fail(502, "page_unreachable", "That page could not be read.");
        url = next;
      }
    } catch (e) {
      return fail(502, "page_unreachable", "That page could not be reached.");
    }
    if (res.status === 401 || res.status === 403 || res.status === 429)
      return fail(
        502,
        "page_refused",
        "That site does not allow its pages to be read this way.",
      );
    if (res.status !== 200)
      return fail(502, "page_unreachable", "That page could not be read.");
    if (!/html/i.test(res.headers.get("content-type") || ""))
      return { status: 200, body: { found: false } };
    const html = await readStart(res).catch(() => "");
    const site = url.hostname.replace(/^www\./, "");
    const recipe = recipeFrom(html, { steps: body.steps === true });
    if (recipe) return { status: 200, body: { found: true, ...recipe, site } };
    if (body.text !== true) return { status: 200, body: { found: false } };
    const words = pageText(html);
    // too few words to hold a recipe: a page that needs a sign-in, or one drawn entirely by scripts
    return {
      status: 200,
      body:
        words.text.length >= 200
          ? { found: false, site, title: words.title, text: words.text }
          : { found: false },
    };
  };
}
