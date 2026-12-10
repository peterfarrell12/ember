// The `calendar` server function: a coach's calendar link (plan 8 of the 7 December 2026 walkthrough,
// round 1). Google Calendar, Apple Calendar or Outlook fetches the address now and then, with no sign-in;
// the key in the address is all it carries. The database answers only for a key it knows
// (cal_feed_read), with what the coach's app last listed and the calls booked from their open times. What
// may be shown, and the file itself, are in ../_shared/calfeed.js.
import { feedIcs } from "../_shared/calfeed.js";

const KEY = /^[0-9a-f]{64}$/;

/**
 * @param {{ read: (key: string) => Promise<unknown>, now?: () => number, appUrl?: string }} deps
 */
export function createHandler(deps) {
  const now = deps.now || Date.now;
  /** @param {{ method: string, key: string | null }} req */
  return async function handle(req) {
    if (req.method !== "GET" && req.method !== "HEAD") return { status: 405, type: "text/plain", body: "GET only." };
    // a calendar app may add ".ics" to the end, or send the key in capitals
    const key = String(req.key || "").replace(/\.ics$/i, "").toLowerCase();
    // an address that is wrong or has been replaced says nothing about whose it was
    if (!KEY.test(key)) return { status: 404, type: "text/plain", body: "Not found." };
    let data;
    try {
      data = await deps.read(key);
    } catch (e) {
      return { status: 503, type: "text/plain", body: "Try again later." };
    }
    if (!data) return { status: 404, type: "text/plain", body: "Not found." };
    return {
      status: 200,
      type: "text/calendar; charset=utf-8",
      body: req.method === "HEAD" ? "" : feedIcs(/** @type {any} */ (data), now(), deps.appUrl || ""),
    };
  };
}
