// @ts-check
/* Autosave in the coach's builders (Cillian's feedback, piece C14; Peter approved the whole build on 8 December
   2026; plan: https://claude.ai/artifact/Mo1aiv6o4szHuJaBwMcu42). The programme, workout and rehab plan builder,
   forms, meal plans and packages keep the coach's work as they go and say so, in place of a Save button.

   This file is rules only; 08vw-autosave.js holds the screens and the writing. The rules that must hold:
   - nothing reaches a client by itself. A programme, a rehab plan or a form keeps clients on the version they
     were sent, so its own record is written as the coach works and the step that sends it (Send them the
     change, Update it for clients) comes when the coach presses Done. A meal plan or a package is live for
     whoever has it, so it is written as the coach works only while nobody has it; once someone does, the
     coach's changes are kept as a draft in their own account until they press Update for clients;
   - a draft from Ember AI (a programme drafted by talking, a form it drafted, a rehab plan read from a sheet,
     a meal-plan week it drafted) is not saved until the coach keeps it, as before;
   - nothing new is sent anywhere: a draft is one of the coach's own documents (Store kind `drafts`). */

/** How long after the coach stops changing something it is saved, in milliseconds. A meal plan or a package
 *  is written to the server, so it waits a little longer. */
export const AS_WAIT = 700;
export const AS_WAIT_SERVER = 1500;
/** A draft older than this is dropped rather than offered back. */
export const AS_KEEP_DAYS = 30;

/**
 * Where a builder's work is written as the coach changes it.
 * @param {{ ai?: boolean, live?: boolean, empty?: boolean }} s ai: it is a draft from Ember AI that the coach
 *   has not kept; live: someone has the item and a save would reach them at once; empty: nothing worth keeping
 *   has been put in yet
 * @returns {'none' | 'item' | 'draft'}
 */
export function asWhere(s) {
  if (s.ai || s.empty) return 'none';
  return s.live ? 'draft' : 'item';
}

/** The words in a builder's header, by state. */
export const AS_WORDS = {
  saving: 'Saving…',
  saved: 'Saved',
  draft: 'Draft saved. Clients still have the last version',
  off: 'Not saved: Ember could not be reached. It tries again as you work',
  wait: 'Saves as you work',
};
/**
 * The words for a state.
 * @param {string} st
 */
export const asWords = st => AS_WORDS[/** @type {keyof typeof AS_WORDS} */ (st)] || '';

/**
 * Whether two saved shapes differ. Both are what the builder would save, as JSON.
 * @param {string} a
 * @param {string} b
 */
export const asChanged = (a, b) => a !== b;

/**
 * A draft is offered back only when it is for the same item, recent, and differs from the item as it is now.
 * @param {{ at?: number, snap?: string } | null | undefined} d the draft
 * @param {string} now the item as it is, as JSON
 * @param {number} [at] the time now, in milliseconds
 */
export function asDraftWorth(d, now, at = Date.now()) {
  if (!d || !d.snap || !d.at) return false;
  if (at - d.at > AS_KEEP_DAYS * 86400000) return false;
  return d.snap !== now;
}

/**
 * When a draft was kept, in words: "at 14:05" today, "yesterday at 09:30", else "on Tue 8 Dec".
 * @param {number} at
 * @param {number} [now]
 */
export function asWhen(at, now = Date.now()) {
  const d = new Date(at),
    n = new Date(now),
    pad = (/** @type {number} */ x) => String(x).padStart(2, '0'),
    t = pad(d.getHours()) + ':' + pad(d.getMinutes()),
    day = (/** @type {Date} */ x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(),
    gap = Math.round((day(n) - day(d)) / 86400000);
  if (gap <= 0) return 'at ' + t;
  if (gap === 1) return 'yesterday at ' + t;
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()],
    mo = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
  return `on ${wd} ${d.getDate()} ${mo}`;
}

/**
 * The key of a builder's draft: its kind and the item's id, or "new" for one not saved yet.
 * @param {string} kind
 * @param {string} [id]
 */
export const asKey = (kind, id) => kind + ':' + (id || 'new');
