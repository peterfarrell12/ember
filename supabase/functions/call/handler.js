// The `call` server function: what Ember Call needs from a server, and nothing else (docs/EMBER_CALL.md).
//
//   { ask: 'state' }                    which of the two paid parts are switched on: the relay that gets a call
//                                       through any network (Cloudflare's TURN) and writing down the words
//                                       (Deepgram, EU). Each is on only once its keys are secrets of the project.
//   { ask: 'ice', id, key? }            the network addresses for one call, for someone in it: Cloudflare's free
//                                       STUN always, and short-lived TURN credentials once the TURN key is in.
//   form data: id, meta, s0..s11        the sound of a call the coach recorded, written down and handed back. Only
//                                       the coach of the call, only while both sides' yes stands. The sound is sent
//                                       to Deepgram's EU address and not kept here or there (Deepgram keeps
//                                       nothing for a request that asks it not to: mip_opt_out). The words are
//                                       returned and not kept: the coach chooses whether to keep them.
//
// The keys, all secrets of the Supabase project and never in the app or git:
//   CF_TURN_KEY_ID, CF_TURN_KEY_TOKEN   a TURN key from Cloudflare's Realtime dashboard (1,000 GB a month free)
//   DEEPGRAM_API_KEY                    a Deepgram key (pay as you go, about $0.0043 a minute of sound)
// Without them a call still works for most people on STUN alone, and the words say "Not open yet".

export const DG_URL =
  "https://api.eu.deepgram.com/v1/listen?model=nova-3&smart_format=true&utterances=true&punctuate=true&language=en&mip_opt_out=true";
export const CF_URL = (id) =>
  `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(id)}/credentials/generate-ice-servers`;
export const STUN = [{ urls: ["stun:stun.cloudflare.com:3478"] }];
/** At most twelve pieces of sound, 40 MB together: an hour and a half of two sides at 24 kbit/s is about 33 MB. */
export const SEG_MAX = 12;
export const BYTES_MAX = 40 * 1024 * 1024;

const out = (status, body) => ({ status, body });
const fail = (status, code, message) => out(status, { error: { code, message } });
export const turnOn = (env) => !!(env.CF_TURN_KEY_ID && env.CF_TURN_KEY_TOKEN);
export const wordsOn = (env) => !!env.DEEPGRAM_API_KEY;

/**
 * @param {{
 *   env: Record<string, string | undefined>,
 *   fetch: (url: string, init?: any) => Promise<any>,
 *   room: (token: string, id: string, key: string | null) => Promise<any>,
 * }} deps `room` asks the database, as the caller, where they stand in a call (ember_call_take), or null
 */
export function createHandler(deps) {
  const { env } = deps;
  async function ice(token, id, key) {
    if (!id) return fail(400, "bad_request", "Which call?");
    const r = await deps.room(token, id, key).catch(() => null);
    if (!r || !r.side) return fail(404, "not_found", "That is not your call.");
    if (!turnOn(env)) return out(200, { ice: STUN, turn: false });
    const res = await deps
      .fetch(CF_URL(env.CF_TURN_KEY_ID), {
        method: "POST",
        headers: { Authorization: "Bearer " + env.CF_TURN_KEY_TOKEN, "Content-Type": "application/json" },
        body: JSON.stringify({ ttl: 4 * 3600 }),
      })
      .catch(() => null);
    const j = res && res.ok ? await res.json().catch(() => null) : null;
    const list = j && Array.isArray(j.iceServers) ? j.iceServers : null;
    // the relay could not be reached: STUN alone is still a call for most people
    return out(200, { ice: list && list.length ? list : STUN, turn: !!list });
  }

  /** One piece of sound written down: Deepgram's utterances, cut to what the app needs. */
  async function listen(blob, type) {
    const res = await deps.fetch(DG_URL, {
      method: "POST",
      headers: { Authorization: "Token " + env.DEEPGRAM_API_KEY, "Content-Type": type || "audio/webm" },
      body: blob,
    });
    if (!res || !res.ok) throw new Error("listen_failed");
    const j = await res.json();
    const u = (j && j.results && j.results.utterances) || [];
    return u
      .filter((x) => x && typeof x.transcript === "string")
      .slice(0, 4000)
      .map((x) => ({ start: +x.start || 0, end: +x.end || 0, transcript: String(x.transcript).slice(0, 4000) }));
  }

  async function words(token, form) {
    if (!token) return fail(401, "sign_in", "Sign in first.");
    if (!wordsOn(env)) return fail(503, "words_off", "Writing down the words of a call is not open yet.");
    const id = String(form.get("id") || "");
    const r = await deps.room(token, id, null).catch(() => null);
    if (!r || r.side !== "h") return fail(404, "not_found", "Only the coach of a call can have its words written down.");
    if (!(r.rec && r.rec.h && r.rec.g))
      return fail(403, "no_consent", "Both sides must agree before the words are written down.");
    let meta;
    try {
      meta = JSON.parse(String(form.get("meta") || "[]"));
    } catch (e) {
      meta = null;
    }
    if (!Array.isArray(meta) || !meta.length || meta.length > SEG_MAX)
      return fail(400, "bad_request", "No sound was sent.");
    let total = 0;
    const segs = [];
    for (let i = 0; i < meta.length; i++) {
      const m = meta[i] || {};
      const f = form.get("s" + i);
      if (!f || typeof f === "string" || (m.who !== "a" && m.who !== "b")) return fail(400, "bad_request", "A piece is missing.");
      total += f.size || 0;
      if (total > BYTES_MAX) return fail(413, "too_big", "That call is too long to write down in one go.");
      segs.push({ who: m.who, at: +m.at || 0, f });
    }
    const outSegs = [];
    for (const g of segs) {
      try {
        outSegs.push({ who: g.who, at: g.at, u: await listen(g.f, g.f.type) });
      } catch (e) {
        return fail(502, "listen_failed", "The words could not be written down just now. Try again.");
      }
    }
    return out(200, { segs: outSegs });
  }

  return async function handle({ token, body, form }) {
    if (form) return words(token, form);
    const b = body || {};
    if (b.ask === "state") return out(200, { turn: turnOn(env), words: wordsOn(env) });
    if (b.ask === "ice") return ice(token, String(b.id || ""), b.key ? String(b.key) : null);
    return fail(400, "bad_request", "Ask for state, ice or send the sound.");
  };
}
