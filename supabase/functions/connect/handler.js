// The `connect` server function (Connections, 22 December 2026). Three things:
//   POST /connect/in/<key>   a tool the coach uses sends what happened in it. No sign-in: the 36-character key in the
//                            address is what lets it in, and the database holds only its hash.
//   { action: 'pull', tool, key, extra, cursor }   signed in: a page of people read from a tool with the coach's own key
//   { action: 'calendly', key }                    signed in: Calendly is asked to tell Ember of bookings from now on
// A coach's key to another tool is used for the request in hand and is never stored or logged; no password to another app
// is ever asked for. What each tool sends is read in read.js, what each is asked in tools.js.
import { readSend } from "./read.js";
import { calendlyAhead, calendlyHook, calendlyMe, pull, PULLS, ToolError } from "./tools.js";

export const IN_MAX = 262144;

/** The body of a send, as an object: JSON, a form, or a form with parts (Jotform). null when it is none of them. */
export async function sendBody(req) {
  if (Number(req.headers.get("content-length") || 0) > IN_MAX) return null;
  const type = (req.headers.get("content-type") || "").toLowerCase(),
    bytes = await req.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > IN_MAX) return null;
  try {
    if (type.includes("multipart/form-data")) {
      const f = await new Response(bytes, { headers: { "Content-Type": req.headers.get("content-type") } }).formData();
      return Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === "string"));
    }
    const text = new TextDecoder().decode(bytes);
    if (type.includes("x-www-form-urlencoded")) return Object.fromEntries(new URLSearchParams(text));
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// a status the tools' own retry rules read: gone stops them, too many is tried again later; anything Ember could not use
// is answered 200, because sending the same thing again would not help and some tools switch an address off for it
const said = (code) => ({ status: code === "gone" ? 404 : code === "too_many" ? 429 : 500, body: { error: code || "failed" } });

/**
 * @param {{ fetch: any, base: string, whoIs: (token: string) => Promise<{ id: string } | null>,
 *   rpc: (name: string, args: any) => Promise<any>, now?: () => number }} d
 *   base: where a coach's addresses start, ending in /in/
 */
export function createHandler({ fetch, base, whoIs, rpc, now = () => Date.now() }) {
  async function take(key, body) {
    if (!/^[0-9a-f]{36}$/.test(key)) return said("gone");
    let p = null;
    try {
      p = readSend(body);
    } catch {
      // not in the shape its tool describes: handed over as unreadable, below
    }
    if (p && p.k === "skip") return { status: 200, body: { ok: true, how: "skip" } };
    try {
      // something unreadable is still handed over, so the coach is told it came
      const out = await rpc("coach_connect_take", { p_key: key, p: p || { k: "cancel" } });
      if (out && out.error === "too_many") return said("too_many");
      return { status: 200, body: out && out.error ? { ok: false, why: out.error } : { ok: true, how: out && out.how } };
    } catch (e) {
      if (/\bgone\b/.test(String((e && e.message) || ""))) return said("gone");
      console.error("connect: take failed", String((e && e.message) || ""));
      return said("");
    }
  }

  async function signedIn(token, b) {
    const user = token ? await whoIs(token) : null;
    if (!user) return { status: 401, body: { error: { code: "not_signed_in" } } };
    const tool = String(b.tool || "calendly"),
      key = String(b.key || "").trim();
    if (b.action !== "pull" && b.action !== "calendly") return { status: 400, body: { error: { code: "bad_request" } } };
    if (b.action === "pull" && !PULLS.includes(tool)) return { status: 400, body: { error: { code: "bad_request" } } };
    // a key is one run of plain characters; anything else is not one, and must not reach a header
    if (!/^[\x21-\x7e]{12,2000}$/.test(key)) return { status: 422, body: { error: { code: "bad_key" } } };
    if (!(await rpc("connect_may", { p_user: user.id }))) return { status: 429, body: { error: { code: "slow_down" } } };
    try {
      if (b.action === "pull") {
        const out = await pull(fetch, tool, key, b.extra, typeof b.cursor === "string" ? b.cursor : "", now());
        return { status: 200, body: out };
      }
      // Calendly accepts the new address before it takes the place of the old one here, so being turned away leaves a
      // connection that works as it was
      const me = await calendlyMe(fetch, key),
        fresh = [...crypto.getRandomValues(new Uint8Array(18))].map((x) => x.toString(16).padStart(2, "0")).join("");
      await calendlyHook(fetch, key, me, base + fresh, base);
      const made = await rpc("connect_make_for", {
        p_user: user.id,
        p_tool: "calendly",
        p_label: "Calendly",
        p_key: fresh,
      });
      // what is booked already comes in the same way a new booking does, so it is never here twice
      let ahead = 0;
      try {
        for (const r of await calendlyAhead(fetch, key, me.user, now())) {
          const got = await rpc("coach_connect_take", { p_key: fresh, p: r });
          if (got && got.ok && got.how !== "client") ahead++;
        }
      } catch {
        ahead = -1;
      }
      const { key: _gone, ...row } = made;
      return { status: 200, body: { ok: true, row, ahead } };
    } catch (e) {
      if (e instanceof ToolError) return { status: 422, body: { error: { code: e.code } } };
      console.error("connect: ask failed", tool, String((e && e.message) || "").slice(0, 120));
      return { status: 500, body: { error: { code: "failed" } } };
    }
  }

  return { take, signedIn };
}
