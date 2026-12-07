// @ts-check
// A programme or a workout Ember AI drafted or changed while talking with the person building it, checked before
// anyone sees it. The server runs this on Ember AI's reply before sending it back, and the app runs it again on
// what arrives. It checks the shape and the limits only: whether each exercise is one in the library is the
// app's to check, because the library (with the coach's own exercises) is on the device.
//
// A reply is one of two things: a question ("How many days a week?"), or the whole programme as it now stands
// with a line on what was done. Anything else is refused (null).

export const TALK_MAX_DAYS = 7;
export const TALK_MAX_ITEMS = 16;

const clean = (s, n) =>
  String(s == null ? '' : s)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
const int = (v, lo, hi, d) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

/** @param {any} it */
function talkItem(it) {
  if (!it || typeof it !== 'object') return null;
  const ex = clean(it.ex || it.id, 40),
    name = clean(it.name || it.n, 60);
  if (!ex && !name) return null;
  const note = clean(it.note, 90);
  return {
    ex,
    ...(name ? { name } : {}),
    sets: int(it.sets, 1, 10, 3),
    reps: clean(it.reps == null ? '10' : it.reps, 14) || '10',
    rest: int(it.rest, 0, 600, 60),
    ...(note ? { note } : {}),
    ...(it.ss ? { ss: 1 } : {}),
  };
}

/**
 * What may come back from a turn of the conversation, or null when nothing usable did.
 * @param {any} r
 * @returns {{ q: string } | { say: string, name: string, about: string, weeks: number, days: { name: string, focus: string, items: any[] }[] } | null}
 */
export function programmeTalkCheck(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const days = (Array.isArray(r.days) ? r.days : [])
    .slice(0, TALK_MAX_DAYS)
    .map((d, i) => {
      if (!d || typeof d !== 'object') return null;
      const items = (Array.isArray(d.items) ? d.items : []).slice(0, TALK_MAX_ITEMS).map(talkItem).filter(Boolean);
      // the last exercise of a day has nothing to run into
      if (items.length) delete items[items.length - 1].ss;
      return items.length
        ? {
            name: clean(d.name || d.n, 40) || 'Day ' + (i + 1),
            focus: clean(d.focus, 80),
            items,
          }
        : null;
    })
    .filter(Boolean);
  if (!days.length) {
    const q = clean(r.q || r.question, 240);
    return q ? { q } : null;
  }
  return {
    say: clean(r.say, 400),
    name: clean(r.name, 50),
    about: clean(r.about, 200),
    weeks: int(r.weeks, 0, 26, 0),
    days: /** @type {any} */ (days),
  };
}
