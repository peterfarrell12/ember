// The `strava` server function: connect a person's Strava to Ember and fetch their recent activities.
//
// Strava is reached with OAuth: the person signs in on Strava's own page and Strava hands this function a
// code, which it swaps for tokens using Ember's client secret. That secret, and each person's tokens, exist
// only on the server: the app never sees either. What comes back to the app is the last thirty days of
// activities, which the app shows to that person and keeps on their device for at most a week.
//
// What this function does:
//   start       (signed in)  a link to Strava's sign-in page, with a one-use state that says who is connecting
//   the redirect from Strava swap the code for tokens, keep them, send the browser back to the app
//   sync        (signed in)  fetch the last thirty days; refresh the token first if it has run out
//   status      (signed in)  connected or not
//   disconnect  (signed in)  tell Strava to withdraw access, and forget the tokens
//   the hook                 Strava's own notices. The only one acted on is "this athlete has withdrawn
//                            access", which forgets that athlete's tokens.
//
// Strava's API Agreement and API Policy (June 2026) shape this. A person's Strava data may be shown only to
// that person, so nothing here sends it anywhere but back to the person whose it is. No copy of it is kept
// on the server: only the tokens are stored. Strava does not sign its notices, so the hook's address ends
// in a key worked out from the client secret, which only Strava is ever told.

export const AUTH_URL = "https://www.strava.com/oauth/authorize";
export const TOKEN_URL = "https://www.strava.com/oauth/token";
export const REVOKE_URL = "https://www.strava.com/oauth/revoke";
export const DEAUTH_URL = "https://www.strava.com/oauth/deauthorize";
export const API = "https://www.strava.com/api/v3";
export const SCOPE = "activity:read_all";
export const APP_SCHEME = "ie.ember.app://strava";
export const DAYS = 30;
const STATE_LIFE = 10 * 60 * 1000;
const PER_PAGE = 100;
const MAX_PAGES = 3;

const round = (x, dp = 0) => Math.round(x * 10 ** dp) / 10 ** dp;

const SPORTS = {
  Run: "Run",
  TrailRun: "Trail run",
  VirtualRun: "Treadmill run",
  Ride: "Cycle",
  VirtualRide: "Indoor cycle",
  MountainBikeRide: "Mountain bike ride",
  GravelRide: "Gravel ride",
  EBikeRide: "E-bike ride",
  EMountainBikeRide: "E-bike ride",
  Walk: "Walk",
  Hike: "Hike",
  Swim: "Swim",
  WeightTraining: "Weights",
  Workout: "Workout",
  Crossfit: "CrossFit",
  HighIntensityIntervalTraining: "Interval training",
  Rowing: "Row",
  VirtualRow: "Rowing machine",
  Elliptical: "Cross trainer",
  StairStepper: "Stair climber",
  Soccer: "Football",
  Yoga: "Yoga",
  Pilates: "Pilates",
  Golf: "Golf",
  Tennis: "Tennis",
  Padel: "Padel",
  Squash: "Squash",
  Badminton: "Badminton",
};
/** Strava's sport as words: "TrailRun" is "Trail run", and an unknown "RockClimbing" is "Rock climbing". */
export const sportName = (raw) =>
  SPORTS[raw] ||
  String(raw || "Workout")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (c) => c.toUpperCase())
    .replace(/ (.)/g, (m, c) => " " + c.toLowerCase());

/**
 * Strava's activities in the shape the app shows. The day is the one on the person's own clock when they
 * set off, which Strava gives as start_date_local. Strava's list carries the work done on a ride in
 * kilojoules and no calories for anything else, so `kj` is only there for rides.
 * @returns {{ id: string, date: string, name: string, title: string, minutes: number, km: number, kj: number }[]}
 */
export function stravaWorkouts(list = []) {
  return list
    .filter((a) => a && a.id != null && a.start_date_local)
    .map((a) => ({
      id: String(a.id),
      date: String(a.start_date_local).slice(0, 10),
      name: sportName(a.sport_type || a.type),
      title: String(a.name || "").slice(0, 80),
      minutes: Math.round((Number(a.moving_time) || Number(a.elapsed_time) || 0) / 60),
      km: a.distance > 0 ? round(a.distance / 1000, 1) : 0,
      kj: a.kilojoules > 0 ? Math.round(a.kilojoules) : 0,
    }))
    .filter((w) => /^\d{4}-\d\d-\d\d$/.test(w.date) && w.minutes >= 1 && w.minutes < 24 * 60);
}

const fail = (status, code, message) => ({ status, body: { error: { code, message } } });
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
/** A fixed, unguessable word worked out from the client secret. The secret cannot be worked back from it. */
const derived = async (label, secret) =>
  hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("ember-strava-" + label + ":" + secret))).slice(0, 32);

/**
 * @param {{
 *   fetch: (url: string, init?: any) => Promise<{ ok: boolean, status: number, json: () => Promise<any> }>,
 *   clientId: string, clientSecret: string, redirectUri: string,
 *   appUrls: string[],                      // the web addresses the browser may be sent back to; the first is the default
 *   whoIs: (token: string) => Promise<{ id: string } | null>,
 *   store: {
 *     putState: (state: string, row: { user_id: string, back: string, at: number }) => Promise<void>,
 *     takeState: (state: string) => Promise<{ user_id: string, back: string, at: number } | null>,   // reads and deletes
 *     getLink: (userId: string) => Promise<{ athlete_id: number, access_token: string, refresh_token: string, expires_at: number } | null>,
 *     putLink: (userId: string, link: { athlete_id: number, access_token: string, refresh_token: string, expires_at: number }) => Promise<void>,
 *     delLink: (userId: string) => Promise<void>,
 *     delAthlete: (athleteId: number) => Promise<void>,   // every link to this Strava athlete
 *   },
 *   later?: (work: Promise<any>) => void,   // run something after the reply has gone; awaited in place if absent
 *   now?: () => number, random?: () => string,
 * }} deps
 */
export function createHandler(deps) {
  const now = deps.now || (() => Date.now());
  const ready = () => !!(deps.clientId && deps.clientSecret && deps.redirectUri);
  const newState =
    deps.random ||
    (() => {
      const a = new Uint8Array(24);
      crypto.getRandomValues(a);
      return Array.from(a, (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
    });
  /** where the browser goes after Strava: only ever an address on the list, or the phone app */
  const backTo = (back, result) => {
    if (back === "app") return APP_SCHEME + "?result=" + result;
    const ok = deps.appUrls.includes(back) ? back : deps.appUrls[0];
    return ok + "#strava=" + result;
  };
  const form = (params) => ({
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
  });
  const tokenCall = async (params) => {
    const res = await deps.fetch(
      TOKEN_URL,
      form({ client_id: deps.clientId, client_secret: deps.clientSecret, ...params }),
    );
    const out = res.ok ? await res.json().catch(() => null) : null;
    return { ok: res.ok && !!(out && out.access_token), status: res.status, out };
  };
  const keep = async (userId, out, old) => {
    const until = Number(out.expires_at) > 0 ? Number(out.expires_at) * 1000 : now() + Math.max(60, Number(out.expires_in) || 3600) * 1000;
    const link = {
      athlete_id: Number((out.athlete && out.athlete.id) || (old && old.athlete_id) || 0),
      access_token: String(out.access_token),
      refresh_token: String(out.refresh_token || (old && old.refresh_token) || ""),
      expires_at: until,
    };
    await deps.store.putLink(userId, link);
    return link;
  };
  /** A token that works, refreshed first if it has run out. Strava may hand back a new refresh token. */
  const fresh = async (userId, force) => {
    const link = await deps.store.getLink(userId);
    if (!link) throw { code: "not_connected" };
    if (!force && link.expires_at - now() > 120000) return link.access_token;
    if (!link.refresh_token) throw { code: "reconnect" };
    const r = await tokenCall({ grant_type: "refresh_token", refresh_token: link.refresh_token });
    if (r.ok) return (await keep(userId, r.out, link)).access_token;
    // another of the person's devices may have refreshed a moment ago
    const again = await deps.store.getLink(userId);
    if (again && again.access_token !== link.access_token && again.expires_at - now() > 60000) return again.access_token;
    if (r.status === 400 || r.status === 401) {
      await deps.store.delLink(userId); // Strava no longer honours this connection
      throw { code: "reconnect" };
    }
    throw { code: r.status === 429 ? "strava_busy" : "strava_unreachable" };
  };
  /** ask Strava to withdraw the access behind a token */
  const revoke = async (token) => {
    const res = await deps.fetch(REVOKE_URL, {
      ...form({ token }),
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: "Basic " + btoa(deps.clientId + ":" + deps.clientSecret),
      },
    });
    if (!res.ok) await deps.fetch(DEAUTH_URL, { method: "POST", headers: { Authorization: "Bearer " + token } });
  };
  /** the person's activities since `after` (seconds), oldest first */
  const activities = async (userId, after) => {
    let token = await fresh(userId, false);
    const all = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = API + "/athlete/activities?after=" + after + "&per_page=" + PER_PAGE + "&page=" + page;
      let res = await deps.fetch(url, { headers: { Authorization: "Bearer " + token } });
      if (res.status === 401) {
        token = await fresh(userId, true);
        res = await deps.fetch(url, { headers: { Authorization: "Bearer " + token } });
      }
      if (res.status === 429) throw { code: "strava_busy" };
      if (res.status === 401) {
        await deps.store.delLink(userId); // access was withdrawn on Strava's side
        throw { code: "reconnect" };
      }
      if (!res.ok) throw { code: "strava_unreachable" };
      const out = await res.json().catch(() => null);
      const list = Array.isArray(out) ? out : [];
      all.push(...list);
      if (list.length < PER_PAGE) break;
    }
    return all;
  };
  const hookKey = () => derived("hook", deps.clientSecret);
  const hookWord = () => derived("verify", deps.clientSecret);
  const subs = (extra = "") =>
    API +
    "/push_subscriptions" +
    extra +
    "?" +
    new URLSearchParams({ client_id: deps.clientId, client_secret: deps.clientSecret }).toString();
  /**
   * Make sure Strava is set to tell this function when someone withdraws access. An application has one
   * subscription; one that points anywhere else (an old address) is replaced.
   * @returns {Promise<'exists' | 'made' | 'failed'>}
   */
  const ensureHook = async () => {
    if (!ready()) return "failed";
    try {
      const callback = deps.redirectUri + "/hook/" + (await hookKey());
      const res = await deps.fetch(subs(), {});
      const list = res.ok ? await res.json().catch(() => null) : null;
      if (!Array.isArray(list)) return "failed";
      if (list.some((s) => s && s.callback_url === callback)) return "exists";
      for (const s of list) if (s && s.id != null) await deps.fetch(subs("/" + s.id), { method: "DELETE" });
      const made = await deps.fetch(
        API + "/push_subscriptions",
        form({
          client_id: deps.clientId,
          client_secret: deps.clientSecret,
          callback_url: callback,
          verify_token: await hookWord(),
        }),
      );
      return made.ok ? "made" : "failed";
    } catch (e) {
      return "failed";
    }
  };

  return {
    ensureHook,
    /**
     * Strava sends the browser here after the person has answered on its page.
     * @param {{ code?: string, state?: string, error?: string, scope?: string }} q
     * @returns {Promise<{ status: 302, location: string }>}
     */
    async callback(q) {
      const row = q.state ? await deps.store.takeState(String(q.state)) : null;
      const back = row ? row.back : deps.appUrls[0];
      const to = (result) => ({ status: /** @type {302} */ (302), location: backTo(back, result) });
      if (!row || now() - row.at > STATE_LIFE) return to("failed");
      if (q.error || !q.code) return to("declined");
      if (!ready()) return to("failed");
      try {
        const r = await tokenCall({ grant_type: "authorization_code", code: String(q.code) });
        if (!r.ok) return to("failed");
        // Strava's page lets a person untick what is asked for. Without their activities there is nothing
        // for Ember to show, so the connection is handed straight back.
        if (q.scope != null && !/activity:read/.test(String(q.scope))) {
          await revoke(String(r.out.access_token)).catch(() => {});
          return to("declined");
        }
        await keep(row.user_id, r.out, null);
        const hook = ensureHook();
        if (deps.later) deps.later(hook);
        else await hook;
        return to("ok");
      } catch (e) {
        return to("failed");
      }
    },
    /**
     * A request from the app.
     * @param {{ token: string, body: any }} req
     */
    async handle(req) {
      const user = req.token ? await deps.whoIs(req.token) : null;
      if (!user) return fail(401, "session_expired", "Sign in again.");
      const action = String((req.body && req.body.action) || "");
      try {
        if (action === "status") return { status: 200, body: { connected: !!(await deps.store.getLink(user.id)) } };
        if (action === "start") {
          if (!ready()) return fail(503, "not_set_up", "Strava is not set up on this server yet.");
          const state = newState();
          const back = req.body.back === "app" ? "app" : deps.appUrls.includes(req.body.back) ? req.body.back : deps.appUrls[0];
          await deps.store.putState(state, { user_id: user.id, back, at: now() });
          const url =
            AUTH_URL +
            "?" +
            new URLSearchParams({
              client_id: deps.clientId,
              redirect_uri: deps.redirectUri,
              response_type: "code",
              approval_prompt: "auto",
              scope: SCOPE,
              state,
            }).toString();
          return { status: 200, body: { url } };
        }
        if (action === "sync") {
          const after = Math.floor((now() - DAYS * 86400000) / 1000);
          return { status: 200, body: { workouts: stravaWorkouts(await activities(user.id, after)), days: DAYS } };
        }
        if (action === "disconnect") {
          const link = await deps.store.getLink(user.id);
          if (link) {
            // ask Strava to withdraw the access as well; if that fails the tokens are forgotten all the same
            try {
              await revoke(await fresh(user.id, false));
            } catch (e) {
              /* nothing more to do */
            }
            await deps.store.delLink(user.id);
          }
          return { status: 200, body: { connected: false } };
        }
        return fail(400, "bad_request", "Unknown action.");
      } catch (e) {
        const code = (e && e.code) || "strava_unreachable";
        const status = code === "not_connected" || code === "reconnect" ? 409 : code === "strava_busy" ? 429 : 502;
        return fail(status, code, "Strava could not be read.");
      }
    },
    /**
     * Strava checking that the hook's address is Ember's, when the subscription is made.
     * @param {{ key: string, challenge?: string, verify?: string }} q
     */
    async hookCheck(q) {
      if (!ready() || q.key !== (await hookKey()) || q.verify !== (await hookWord()) || !q.challenge)
        return { status: 403, body: {} };
      return { status: 200, body: { "hub.challenge": String(q.challenge) } };
    },
    /**
     * A notice from Strava. A new or changed activity needs nothing here, because no activity is kept on
     * the server: the person's app asks again when it is next opened. An athlete who has withdrawn access
     * has their tokens forgotten at once.
     * @param {{ key: string, body: any }} req
     */
    async hookEvent(req) {
      if (!ready() || req.key !== (await hookKey())) return { status: 403, body: {} };
      const e = req.body || {};
      const gone = e.updates && String(e.updates.authorized) === "false";
      const athlete = Number(e.owner_id || (e.object_type === "athlete" ? e.object_id : 0));
      try {
        if (gone && athlete > 0) await deps.store.delAthlete(athlete);
      } catch (err) {
        return { status: 500, body: {} }; // Strava sends the notice again
      }
      return { status: 200, body: {} };
    },
  };
}
