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
  String(s == null ? "" : s)
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n);
const int = (v, lo, hi, d) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

/** The set types Ember AI may put on an exercise (the app's ST_PICK, which a test keeps in step with this). */
export const TALK_ST = [
  "drop",
  "rp",
  "myo",
  "cluster",
  "pyr",
  "amrap",
  "emom",
  "fortime",
];
const CLOCK = ["amrap", "emom", "fortime"];
/* reps in reserve: one number or a range, 0 to 10 */
function talkRir(v) {
  const m = clean(v, 8)
    .replace(/[–—]/g, "-")
    .match(/^(\d{1,2})(?:\s*-\s*(\d{1,2}))?$/);
  if (!m) return "";
  const a = +m[1],
    b = m[2] === undefined ? a : +m[2];
  if (a > 10 || b > 10) return "";
  return a === b ? String(a) : Math.min(a, b) + "-" + Math.max(a, b);
}
/* a tempo as coaches write one: "3-1-1", "31X0", "4 s down" */
const talkTempo = (v) => {
  const t = clean(v, 16);
  return /^[\dxX][\w .:/-]{0,15}$/.test(t) ? t : "";
};

/**
 * One exercise. A set type, minutes, reps in reserve and a tempo are kept only when the reply names them: a key
 * that is there and empty means "take it off", a key that is not there means "as it was" (the app carries it over).
 * @param {any} it
 */
function talkItem(it) {
  if (!it || typeof it !== "object") return null;
  const ex = clean(it.ex || it.id, 40),
    name = clean(it.name || it.n, 60);
  if (!ex && !name) return null;
  const note = clean(it.note, 90),
    has = (k) => Object.prototype.hasOwnProperty.call(it, k) && it[k] != null,
    st = has("st")
      ? TALK_ST.includes(String(it.st))
        ? String(it.st)
        : ""
      : null,
    clock = !!st && CLOCK.includes(st);
  return {
    ex,
    ...(name ? { name } : {}),
    // on the first exercise of a For time block, sets are its rounds
    sets: int(it.sets, 1, st === "fortime" ? 20 : 10, clock ? 1 : 3),
    reps: clean(it.reps == null ? "10" : it.reps, 14) || "10",
    rest: int(it.rest, 0, 600, 60),
    ...(note ? { note } : {}),
    ...(it.ss ? { ss: 1 } : {}),
    ...(st === null ? {} : { st }),
    ...(clock ? { min: int(it.min, 1, 180, 10) } : {}),
    ...(has("rir") ? { rir: talkRir(it.rir) } : {}),
    ...(has("tempo") ? { tempo: talkTempo(it.tempo) } : {}),
  };
}

/**
 * What may come back from a turn of the conversation, or null when nothing usable did.
 * @param {any} r
 * @returns {{ q: string } | { say: string, name: string, about: string, weeks: number, days: { name: string, focus: string, items: any[] }[] } | null}
 */
export function programmeTalkCheck(r) {
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  const days = (Array.isArray(r.days) ? r.days : [])
    .slice(0, TALK_MAX_DAYS)
    .map((d, i) => {
      if (!d || typeof d !== "object") return null;
      const items = (Array.isArray(d.items) ? d.items : [])
        .slice(0, TALK_MAX_ITEMS)
        .map(talkItem)
        .filter(Boolean);
      // the last exercise of a day has nothing to run into
      if (items.length) delete items[items.length - 1].ss;
      return items.length
        ? {
            name: clean(d.name || d.n, 40) || "Day " + (i + 1),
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
