// @ts-check
// The app's side of the `strava` server function, and the rules for what the app may do with what comes
// back. The person signs in to Strava on Strava's own page; the server keeps the connection and fetches
// their recent activities. The app never holds a Strava token or Ember's Strava secret.
//
// Strava's API Agreement and API Policy (June 2026) are stricter than any other source Ember reads, and the
// rules here follow them:
//  - A person's Strava activities may be shown to that person and nobody else. So they are never part of
//    the diary: the diary is what a coach's copy, the weekly summaries, squads, the export and Ember AI are
//    all made from. They are laid beside the diary when a day is drawn, and that is all.
//  - Ember may not keep a copy for longer than seven days. The copy lives on the device only, is replaced
//    whole at every sync, and is dropped once it is a week old.
//  - Nothing worked out from them is kept either: they do not change the calorie budget, the streak or XP.
import { whoopCall } from './whoop.js';

/** How long a fetched copy may stay on the device. */
export const STRAVA_KEEP_MS = 7 * 86400000;

/**
 * Ask the `strava` server function. The same call as WHOOP's, to a different address.
 * @type {(access: { url: string, key: string, token: () => Promise<string | undefined>, fetch?: typeof fetch },
 *   action: 'start' | 'sync' | 'status' | 'disconnect', extra?: Record<string, any>) => Promise<any>}
 * Rejects with { code }: not_set_up, not_connected, reconnect, strava_busy, strava_unreachable,
 * session_expired or unreachable.
 */
export const stravaCall = whoopCall;

/** What the redirect back from Strava says: 'ok', 'declined' or 'failed'; null if the address is not one. */
export function stravaResult(address) {
  const m = /(?:#strava=|[?&]result=)(ok|declined|failed)\b/.exec(String(address || ''));
  if (!m) return null;
  return /^ie\.ember\.app:\/\/strava/.test(address) || /#strava=/.test(address)
    ? /** @type {'ok' | 'declined' | 'failed'} */ (m[1])
    : null;
}

/**
 * @typedef {{ id: string, d: string, n: string, t: string, min: number, km: number }} StravaRow
 * @typedef {{ at: number, list: StravaRow[] }} StravaCopy
 */

/**
 * The copy to keep from a sync: only what is drawn on the screen, stamped with when it was fetched.
 * @param {{ id: string, date: string, name: string, title?: string, minutes: number, km?: number }[]} workouts
 * @param {number} now
 * @returns {StravaCopy}
 */
export function stravaCopy(workouts, now) {
  return {
    at: now,
    list: (workouts || [])
      .filter(w => w && /^\d+$/.test(String(w.id)) && /^\d{4}-\d\d-\d\d$/.test(String(w.date)))
      .map(w => ({
        id: String(w.id),
        d: w.date,
        n: String(w.name || 'Workout').slice(0, 60),
        t: String(w.title || '').slice(0, 80),
        min: Math.round(w.minutes) || 0,
        km: w.km > 0 ? Math.round(w.km * 10) / 10 : 0,
      })),
  };
}

/**
 * The kept copy if it may still be shown, otherwise null: a copy a week old, or one that is not a copy at
 * all, is not used and should be removed.
 * @param {any} copy
 * @param {number} now
 * @returns {StravaCopy | null}
 */
export function stravaFresh(copy, now) {
  if (!copy || !Array.isArray(copy.list) || !(copy.at > 0)) return null;
  return now - copy.at < STRAVA_KEEP_MS && copy.at <= now + 3600e3 ? copy : null;
}

/**
 * A day's Strava activities, leaving out any session the diary already holds (a run that also arrived
 * from Apple Health or a watch, or that the person logged by hand), so nothing is listed twice.
 * @param {StravaCopy | null} copy
 * @param {string} date YYYY-MM-DD
 * @param {{ n?: string, min?: number }[]} [logged] the day's own workouts
 * @returns {StravaRow[]}
 */
export function stravaForDay(copy, date, logged = []) {
  if (!copy) return [];
  return copy.list.filter(
    w =>
      w.d === date &&
      !logged.some(
        x =>
          (x.n === w.n && Math.abs((x.min || 0) - w.min) <= 2) ||
          (w.min > 0 && x.min > 0 && Math.abs(x.min - w.min) / w.min < 0.15),
      ),
  );
}

/** Where an activity lives on Strava. */
export const stravaLink = id => 'https://www.strava.com/activities/' + encodeURIComponent(String(id));
