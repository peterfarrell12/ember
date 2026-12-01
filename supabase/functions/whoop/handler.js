// The `whoop` server function: connect a person's WHOOP to Ember and fetch their recent days.
//
// WHOOP is reached with OAuth: the person signs in on WHOOP's own page and WHOOP hands this function a code,
// which it swaps for tokens using Ember's client secret. That secret, and each person's tokens, exist only
// on the server: the app never sees either. What comes back to the app is a fortnight of daily figures
// (recovery, strain, sleep, heart rate, steps) and workouts, which the app merges into the person's own
// diary exactly as it does a file import.
//
// What this function does:
//   start       (signed in)  a link to WHOOP's sign-in page, with a one-use state that says who is connecting
//   the redirect from WHOOP  swap the code for tokens, keep them, send the browser back to the app
//   sync        (signed in)  fetch the last fortnight; refresh the token first if it has run out
//   status      (signed in)  connected or not
//   disconnect  (signed in)  tell WHOOP to withdraw access, and forget the tokens
//
// WHOOP's terms shape three things here. WHOOP data may not be passed to third parties, so nothing here
// sends it anywhere but back to the person whose it is. No copy of it is kept on the server: only the
// tokens are stored. And the state WHOOP requires is exactly eight characters, so it cannot carry anything
// and is looked up on the server instead.

export const AUTH_URL = "https://api.prod.whoop.com/oauth/oauth2/auth";
export const TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
export const API = "https://api.prod.whoop.com/developer/v2";
export const SCOPES = "offline read:recovery read:cycles read:sleep read:workout";
export const APP_SCHEME = "ie.ember.app://whoop";
const STATE_LIFE = 10 * 60 * 1000;
const DAYS = 14;
const MAX_PAGES = 6;

const two = (n) => String(n).padStart(2, "0");
/**
 * The calendar day a moment falls on where the person was, from WHOOP's time and its offset ("+01:00").
 * `shiftHours` moves the moment first: a WHOOP day starts when the person falls asleep the evening before,
 * so eight hours on from its start is always the morning of the day it belongs to.
 */
export function localDay(iso, offset, shiftHours = 0) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const m = /^([+-])(\d\d):?(\d\d)$/.exec(String(offset || "+00:00"));
  const mins = m ? (m[1] === "-" ? -1 : 1) * (+m[2] * 60 + +m[3]) : 0;
  const d = new Date(t + mins * 60000 + shiftHours * 3600000);
  return (
    d.getUTCFullYear() + "-" + two(d.getUTCMonth() + 1) + "-" + two(d.getUTCDate())
  );
}
const scored = (r) => r && r.score_state === "SCORED" && r.score;
const round = (x, dp = 0) => Math.round(x * 10 ** dp) / 10 ** dp;
const mins = (milli) => Math.round((Number(milli) || 0) / 60000);
/** The time of day a moment fell on where the person was, as "18:02". */
export function localTime(iso, offset) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const m = /^([+-])(\d\d):?(\d\d)$/.exec(String(offset || "+00:00"));
  const shift = m ? (m[1] === "-" ? -1 : 1) * (+m[2] * 60 + +m[3]) : 0;
  const d = new Date(t + shift * 60000);
  return two(d.getUTCHours()) + ":" + two(d.getUTCMinutes());
}

/**
 * WHOOP's cycles, recoveries and sleeps as one line a day: the day's strain and heart rate, the morning's
 * recovery and what it was worked out from, and the night's sleep with its stages, how it measured up to
 * what WHOOP says was needed, and breathing.
 * @returns {{ date: string, recovery?: number, strain?: number, burnKcal?: number, steps?: number, restingHr?: number,
 *   hrvMs?: number, sleepHours?: number, avgHr?: number, maxHr?: number, spo2?: number, skinTemp?: number,
 *   sleepPerf?: number, sleepEff?: number, sleepNeed?: number, respRate?: number,
 *   stages?: [number, number, number, number] }[]}   stages: minutes light, deep, REM and awake
 */
export function whoopDays({ cycles = [], recoveries = [], sleeps = [] }) {
  /** @type {Record<string, any>} */
  const days = {};
  const day = (key) => (key ? days[key] || (days[key] = { date: key }) : null);
  /** @type {Record<string, string>} */
  const dayOfCycle = {};
  for (const c of cycles) {
    if (!c || !c.start) continue;
    const key = localDay(c.start, c.timezone_offset, 8);
    dayOfCycle[String(c.id)] = key;
    const d = day(key);
    if (!d) continue;
    if (c.step_count > 0) d.steps = Math.round(c.step_count);
    if (!scored(c)) continue;
    if (c.score.strain > 0) d.strain = round(c.score.strain, 1);
    if (c.score.kilojoule > 0) d.burnKcal = Math.round(c.score.kilojoule / 4.184);
    if (c.score.average_heart_rate > 0) d.avgHr = Math.round(c.score.average_heart_rate);
    if (c.score.max_heart_rate > 0) d.maxHr = Math.round(c.score.max_heart_rate);
  }
  for (const r of recoveries) {
    if (!scored(r) || r.score.user_calibrating) continue;
    const d = day(dayOfCycle[String(r.cycle_id)]);
    if (!d) continue;
    if (r.score.recovery_score > 0) d.recovery = Math.round(r.score.recovery_score);
    if (r.score.resting_heart_rate > 0) d.restingHr = Math.round(r.score.resting_heart_rate);
    if (r.score.hrv_rmssd_milli > 0) d.hrvMs = Math.round(r.score.hrv_rmssd_milli);
    // blood oxygen and skin temperature come only from the straps that measure them
    if (r.score.spo2_percentage > 0) d.spo2 = Math.round(r.score.spo2_percentage);
    if (r.score.skin_temp_celsius > 0) d.skinTemp = round(r.score.skin_temp_celsius, 1);
  }
  for (const s of sleeps) {
    if (!scored(s) || s.nap || !s.end) continue;
    const st = s.score.stage_summary || {};
    const asleep =
      (st.total_light_sleep_time_milli || 0) +
      (st.total_slow_wave_sleep_time_milli || 0) +
      (st.total_rem_sleep_time_milli || 0);
    const d = day(localDay(s.end, s.timezone_offset));
    if (!d || !(asleep > 0)) continue;
    d.sleepHours = round(asleep / 3600000, 1);
    d.stages = [
      mins(st.total_light_sleep_time_milli),
      mins(st.total_slow_wave_sleep_time_milli),
      mins(st.total_rem_sleep_time_milli),
      mins(st.total_awake_time_milli),
    ];
    const need = s.score.sleep_needed || {};
    const needed =
      (need.baseline_milli || 0) +
      (need.need_from_sleep_debt_milli || 0) +
      (need.need_from_recent_strain_milli || 0) +
      (need.need_from_recent_nap_milli || 0);
    if (needed > 0) d.sleepNeed = round(needed / 3600000, 1);
    if (s.score.sleep_performance_percentage > 0) d.sleepPerf = Math.round(s.score.sleep_performance_percentage);
    if (s.score.sleep_efficiency_percentage > 0) d.sleepEff = Math.round(s.score.sleep_efficiency_percentage);
    if (s.score.respiratory_rate > 0) d.respRate = round(s.score.respiratory_rate, 1);
  }
  return Object.values(days)
    .filter((d) => Object.keys(d).length > 1)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

const SPORT_WORDS = { hiit: "HIIT", "jiu jitsu": "Jiu-jitsu", stairmaster: "Stair climber", "hiking/rucking": "Hiking" };
/**
 * WHOOP's name for a sport as words: "functional-fitness" or "weightlifting_msk" or "Hiking/Rucking".
 * WHOOP calls a session it noticed by itself, and that the person has not yet named, "activity".
 */
export const sportName = (raw) => {
  const t = String(raw || "workout")
    .replace(/_msk$/, "")
    .replace(/[-_]+/g, " ")
    .trim()
    .toLowerCase();
  if (SPORT_WORDS[t]) return SPORT_WORDS[t];
  return t ? t[0].toUpperCase() + t.slice(1) : "Workout";
};
/**
 * WHOOP's workouts in the shape the app merges: what it was, when it began by the person's own clock, how
 * long, and WHOOP's own figures for it. `zones` is minutes in each of WHOOP's six heart-rate zones, from
 * below zone 1 up to zone 5.
 * @returns {{ id: string, date: string, start: string, name: string, minutes: number, kcal: number, km: number,
 *   strain?: number, avgHr?: number, maxHr?: number, climbM?: number, zones?: number[] }[]}
 */
export function whoopWorkouts(list = []) {
  return list
    .filter((w) => w && w.start && w.end)
    .map((w) => {
      const s = scored(w) || {};
      const z = s.zone_durations || s.zone_duration;
      const zones = z
        ? ["zero", "one", "two", "three", "four", "five"].map((n) => mins(z["zone_" + n + "_milli"]))
        : null;
      return {
        id: String(w.id || ""),
        date: localDay(w.start, w.timezone_offset),
        start: localTime(w.start, w.timezone_offset),
        name: sportName(w.sport_name),
        minutes: Math.round((Date.parse(w.end) - Date.parse(w.start)) / 60000),
        kcal: s.kilojoule > 0 ? Math.round(s.kilojoule / 4.184) : 0,
        km: s.distance_meter > 0 ? round(s.distance_meter / 1000, 1) : 0,
        ...(s.strain > 0 ? { strain: round(s.strain, 1) } : {}),
        ...(s.average_heart_rate > 0 ? { avgHr: Math.round(s.average_heart_rate) } : {}),
        ...(s.max_heart_rate > 0 ? { maxHr: Math.round(s.max_heart_rate) } : {}),
        ...(s.altitude_gain_meter >= 1 ? { climbM: Math.round(s.altitude_gain_meter) } : {}),
        ...(zones && zones.some((m) => m > 0) ? { zones } : {}),
      };
    })
    .filter((w) => w.date && w.minutes >= 1 && w.minutes < 24 * 60);
}

const fail = (status, code, message) => ({ status, body: { error: { code, message } } });

/**
 * @param {{
 *   fetch: (url: string, init?: any) => Promise<{ ok: boolean, status: number, json: () => Promise<any> }>,
 *   clientId: string, clientSecret: string, redirectUri: string,
 *   appUrls: string[],                      // the web addresses the browser may be sent back to; the first is the default
 *   whoIs: (token: string) => Promise<{ id: string } | null>,
 *   store: {
 *     putState: (state: string, row: { user_id: string, back: string, at: number }) => Promise<void>,
 *     takeState: (state: string) => Promise<{ user_id: string, back: string, at: number } | null>,   // reads and deletes
 *     getLink: (userId: string) => Promise<{ access_token: string, refresh_token: string, expires_at: number } | null>,
 *     putLink: (userId: string, link: { access_token: string, refresh_token: string, expires_at: number }) => Promise<void>,
 *     delLink: (userId: string) => Promise<void>,
 *   },
 *   now?: () => number, random?: () => string,
 * }} deps
 */
export function createHandler(deps) {
  const now = deps.now || (() => Date.now());
  const ready = () => !!(deps.clientId && deps.clientSecret && deps.redirectUri);
  const newState =
    deps.random ||
    (() => {
      const a = new Uint8Array(8);
      crypto.getRandomValues(a);
      return Array.from(a, (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
    });
  /** where the browser goes after WHOOP: only ever an address on the list, or the phone app */
  const backTo = (back, result) => {
    if (back === "app") return APP_SCHEME + "?result=" + result;
    const ok = deps.appUrls.includes(back) ? back : deps.appUrls[0];
    return ok + "#whoop=" + result;
  };
  const tokenCall = async (params) => {
    const res = await deps.fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: deps.clientId,
        client_secret: deps.clientSecret,
        ...params,
      }).toString(),
    });
    const out = res.ok ? await res.json().catch(() => null) : null;
    return { ok: res.ok && !!(out && out.access_token), status: res.status, out };
  };
  const keep = async (userId, out, oldRefresh) => {
    const link = {
      access_token: String(out.access_token),
      refresh_token: String(out.refresh_token || oldRefresh || ""),
      expires_at: now() + Math.max(60, Number(out.expires_in) || 3600) * 1000,
    };
    await deps.store.putLink(userId, link);
    return link;
  };
  /** A token that works, refreshed first if it has run out. WHOOP replaces the refresh token each time. */
  const fresh = async (userId, force) => {
    const link = await deps.store.getLink(userId);
    if (!link) throw { code: "not_connected" };
    if (!force && link.expires_at - now() > 120000) return link.access_token;
    if (!link.refresh_token) throw { code: "reconnect" };
    const r = await tokenCall({
      grant_type: "refresh_token",
      refresh_token: link.refresh_token,
      scope: "offline",
    });
    if (r.ok) return (await keep(userId, r.out, link.refresh_token)).access_token;
    // another of the person's devices may have refreshed a moment ago, which makes this refresh token stale
    const again = await deps.store.getLink(userId);
    if (again && again.refresh_token !== link.refresh_token && again.expires_at - now() > 60000)
      return again.access_token;
    if (r.status === 400 || r.status === 401) {
      await deps.store.delLink(userId); // WHOOP no longer honours this connection
      throw { code: "reconnect" };
    }
    throw { code: "whoop_unreachable" };
  };
  /** every record of one kind since `start` */
  const collect = async (userId, path, start) => {
    let token = await fresh(userId, false);
    const records = [];
    let next = "";
    for (let page = 0; page < MAX_PAGES; page++) {
      const url =
        API + path + "?limit=25&start=" + encodeURIComponent(start) + (next ? "&nextToken=" + encodeURIComponent(next) : "");
      let res = await deps.fetch(url, { headers: { Authorization: "Bearer " + token } });
      if (res.status === 401) {
        token = await fresh(userId, true);
        res = await deps.fetch(url, { headers: { Authorization: "Bearer " + token } });
      }
      if (res.status === 429) throw { code: "whoop_busy" };
      if (!res.ok) throw { code: res.status === 401 || res.status === 403 ? "reconnect" : "whoop_unreachable" };
      const out = (await res.json().catch(() => null)) || {};
      records.push(...(Array.isArray(out.records) ? out.records : []));
      next = out.next_token || "";
      if (!next) break;
    }
    return records;
  };

  return {
    /**
     * WHOOP sends the browser here after the person has answered on its page.
     * @param {{ code?: string, state?: string, error?: string }} q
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
        const r = await tokenCall({
          grant_type: "authorization_code",
          code: String(q.code),
          redirect_uri: deps.redirectUri,
        });
        if (!r.ok) return to("failed");
        await keep(row.user_id, r.out, "");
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
          if (!ready()) return fail(503, "not_set_up", "WHOOP is not set up on this server yet.");
          const state = newState();
          const back = req.body.back === "app" ? "app" : deps.appUrls.includes(req.body.back) ? req.body.back : deps.appUrls[0];
          await deps.store.putState(state, { user_id: user.id, back, at: now() });
          const url =
            AUTH_URL +
            "?" +
            new URLSearchParams({
              response_type: "code",
              client_id: deps.clientId,
              redirect_uri: deps.redirectUri,
              scope: SCOPES,
              state,
            }).toString();
          return { status: 200, body: { url } };
        }
        if (action === "sync") {
          const start = new Date(now() - DAYS * 86400000).toISOString();
          const [cycles, recoveries, sleeps, workouts] = [
            await collect(user.id, "/cycle", start),
            await collect(user.id, "/recovery", start),
            await collect(user.id, "/activity/sleep", start),
            await collect(user.id, "/activity/workout", start),
          ];
          return {
            status: 200,
            body: { days: whoopDays({ cycles, recoveries, sleeps }), workouts: whoopWorkouts(workouts) },
          };
        }
        if (action === "disconnect") {
          const link = await deps.store.getLink(user.id);
          if (link) {
            // ask WHOOP to withdraw the access as well; if that fails the tokens are forgotten all the same
            try {
              const token = await fresh(user.id, false);
              await deps.fetch(API + "/user/access", { method: "DELETE", headers: { Authorization: "Bearer " + token } });
            } catch (e) {
              /* nothing more to do */
            }
            await deps.store.delLink(user.id);
          }
          return { status: 200, body: { connected: false } };
        }
        return fail(400, "bad_request", "Unknown action.");
      } catch (e) {
        const code = (e && e.code) || "whoop_unreachable";
        const status = code === "not_connected" || code === "reconnect" ? 409 : code === "whoop_busy" ? 429 : 502;
        return fail(status, code, "WHOOP could not be read.");
      }
    },
  };
}
