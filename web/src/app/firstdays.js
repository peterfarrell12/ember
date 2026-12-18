// @ts-check
// A client's first fortnight, for the coach and for the client.
//
// The coach's side: marks for what has happened since the invitation (firstMarks), and whether a new client
// has stalled, by rules (firstStalled). The client's side: one ordered list of what to do first, built only
// from what their coach sent (startSteps). The rules:
//  - everything is read from what the coach's app already receives; a mark for an area the client does not
//    share is absent, never "not done";
//  - the day counts live in FIRST_DAYS, so they are changed in one place;
//  - a sample client is drawn like anyone, and the coach as their own client is never new or stalled (the
//    screens leave them out before asking here);
//  - nothing here is asked of Ember AI, and nothing names a figure.

/** The day counts. Drafts for Cillian to check. */
export const FIRST_DAYS = Object.freeze({
  window: 14, // how long a client is "new"
  invite: 3, // invited this long and not accepted
  consult: 2, // accepted this long with no consultation in
  quiet: 5, // by this day with nothing logged, where food or training is shared
  offer: 3, // a programme or targets sent this long ago and not answered
});

const gap = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);

/**
 * Which day of the first fortnight a client is on: 1 on the day they accepted. 0 when they have not accepted,
 * or the fortnight is over.
 * @param {{ accepted?: string, today: string }} c
 */
export function firstDay(c) {
  if (!c.accepted) return 0;
  const d = gap(c.accepted, c.today) + 1;
  return d >= 1 && d <= FIRST_DAYS.window ? d : 0;
}

/**
 * @typedef {{
 *   today: string, invited?: string, accepted?: string,
 *   share?: { food?: boolean, training?: boolean } | null,
 *   consult?: boolean | null, food?: boolean | null, session?: boolean | null,
 *   checkin?: boolean | null, replied?: boolean | null,
 *   prog?: 'wait' | 'yes' | 'no' | null, progSent?: string,
 *   targets?: 'wait' | 'yes' | 'no' | null, targetsSent?: string,
 * }} FirstFacts
 *   A fact is null (or left out) when it is not asked of this client or cannot be known: no consultation form
 *   set, an area not shared, nothing sent.
 */

/**
 * The marks of a first fortnight, in the order they usually happen. A mark that does not apply is left out.
 * @param {FirstFacts} c
 * @returns {{ k: string, label: string, done: boolean }[]}
 */
export function firstMarks(c) {
  const sh = c.share || {},
    out = [
      { k: 'invited', label: 'Invited', done: true },
      { k: 'accepted', label: 'Accepted', done: !!c.accepted },
    ];
  /** @param {string} k @param {string} label @param {unknown} v */
  const add = (k, label, v) => {
    if (v != null) out.push({ k, label, done: !!v });
  };
  add('consult', 'Consultation in', c.consult);
  add('targets', 'Targets accepted', c.targets == null ? null : c.targets === 'yes');
  add('prog', 'Programme accepted', c.prog == null ? null : c.prog === 'yes');
  if (sh.food) add('food', 'First food logged', c.food == null ? false : c.food);
  if (sh.training) add('session', 'First session', c.session == null ? false : c.session);
  add('checkin', 'First check-in in', c.checkin);
  if (c.checkin) add('replied', 'Your first reply', c.replied == null ? false : c.replied);
  return out;
}

/**
 * Has a new client stalled? The first rule that holds, in words with its count, or null.
 * @param {FirstFacts} c
 * @returns {{ k: string, words: string, n: number } | null}
 */
export function firstStalled(c) {
  const D = FIRST_DAYS,
    days = n => n + ' day' + (n === 1 ? '' : 's');
  if (!c.accepted) {
    const n = c.invited ? gap(c.invited, c.today) : 0;
    return n >= D.invite ? { k: 'invite', words: 'Invited ' + days(n) + ' ago, not accepted', n } : null;
  }
  const on = gap(c.accepted, c.today);
  if (on >= D.window) return null;
  if (c.consult === false && on >= D.consult)
    return { k: 'consult', words: 'Joined ' + days(on) + ' ago, consultation not in', n: on };
  const sh = c.share || {},
    logged = (sh.food && c.food) || (sh.training && c.session);
  if ((sh.food || sh.training) && !logged && on + 1 >= D.quiet)
    return { k: 'quiet', words: 'Day ' + (on + 1) + ' and nothing logged yet', n: on + 1 };
  for (const [what, state, sent] of /** @type {[string, unknown, string | undefined][]} */ ([
    ['programme', c.prog, c.progSent],
    ['targets', c.targets, c.targetsSent],
  ])) {
    const n = sent ? gap(sent, c.today) : 0;
    if (state === 'wait' && n >= D.offer)
      return {
        k: 'offer',
        words: (what === 'targets' ? 'Targets' : 'A programme') + ' waiting ' + days(n) + ' for their answer',
        n,
      };
  }
  return null;
}

/**
 * How far through the marks, for a strip or a column: "4 of 7".
 * @param {{ done: boolean }[]} marks
 */
export const marksCount = marks => marks.filter(m => m.done).length + ' of ' + marks.length;

/**
 * The words to send someone who was invited and has not accepted. The coach's to change; a draft.
 * @param {{ first: string, coach: string, link: string }} o
 */
export const inviteNudge = o =>
  'Hi ' +
  (o.first || 'there') +
  ', your invitation to Ember is still waiting. Open this link to get started' +
  (o.coach ? ' with ' + o.coach : '') +
  ': ' +
  o.link;

/* ---------- the client's side ---------- */

/**
 * @typedef {{ k: string, label: string, sub: string, done: boolean, act: string }} StartStep
 */

/** The steps a new client can be given, in order, each with the words on its row. Drafts for the owner. */
export const START_STEPS = Object.freeze([
  ['welcome', 'Read the welcome', 'A note from your coach'],
  ['consult', 'Answer the consultation', 'So your coach can plan around you'],
  ['targets', 'Look at your targets', 'Accept them, or ask about them'],
  ['prog', 'Look at your programme', 'Accept it, or ask about it'],
  ['days', 'Choose your training days', 'So sessions land on the right days'],
  ['devices', 'Connect a watch or app', 'Steps, sleep and workouts come in by themselves'],
  ['checkin', 'Your first check-in', ''],
]);

/**
 * "Getting started": what a new client does first, from what their coach sent and nothing else. A step is in
 * the list only when there is something behind it; a list with nothing in it, or with everything done, is
 * empty, and so is one past the fortnight.
 * @param {{ day: number, has: Record<string, boolean | null | undefined>, done: Record<string, boolean | undefined>, checkinDay?: string }} c
 *   day: firstDay(). has[k]: the step applies. done[k]: it is done. checkinDay: when the first check-in falls.
 * @returns {{ steps: StartStep[], next: StartStep | null, left: number }}
 */
export function startSteps(c) {
  if (!c.day) return { steps: [], next: null, left: 0 };
  const steps = START_STEPS.filter(([k]) => c.has[k]).map(([k, label, sub]) => ({
      k,
      label,
      sub: k === 'checkin' && c.checkinDay ? 'Falls on ' + c.checkinDay : sub,
      done: !!c.done[k],
      act: k,
    })),
    // the day a check-in falls is something to know, not something to do: it never holds the list open
    todo = steps.filter(s => !s.done && s.k !== 'checkin');
  if (!todo.length) return { steps: [], next: null, left: 0 };
  return { steps, next: todo[0], left: todo.length };
}

/** The fewest behind a service figure before it is said as a rate or a median (as Command's rates). */
export const SERVICE_MIN = 5;

/**
 * Minutes as a coach reads them: "45 min", "3 h 10 min", "2 days".
 * @param {number} m
 */
export function svcMins(m) {
  const n = Math.max(0, Math.round(m));
  if (n < 60) return n + ' min';
  if (n < 48 * 60) {
    const h = Math.floor(n / 60),
      r = n % 60;
    return h + ' h' + (r ? ' ' + r + ' min' : '');
  }
  const d = Math.round(n / 1440);
  return d + ' days';
}

/**
 * A coach's own service figures as lines (Clients, B3), from coach_service_figures: check-ins answered within 48
 * hours, replies within a day, the median reply time, and days from accepting to a first check-in. A figure with
 * nothing behind it is left out, never nought; with fewer than SERVICE_MIN behind it a rate is said as "3 of 4"
 * and a median is not said at all, only how many there are so far. The coach's own; nobody is named.
 * @param {any} f
 * @returns {{ k: string, label: string, value: string, sub: string }[]}
 */
export function serviceLines(f) {
  if (!f || typeof f !== 'object') return [];
  const out = /** @type {{ k: string, label: string, value: string, sub: string }[]} */ ([]),
    n = (/** @type {any} */ v) => (typeof v === 'number' && isFinite(v) ? v : Number(v) || 0),
    rate = (
      /** @type {string} */ k,
      /** @type {string} */ label,
      /** @type {number} */ on,
      /** @type {number} */ of,
    ) => {
      if (!of) return;
      out.push(
        of >= SERVICE_MIN
          ? { k, label, value: Math.round((on / of) * 100) + '%', sub: on + ' of ' + of }
          : { k, label, value: on + ' of ' + of, sub: 'Too few for a percentage yet' },
      );
    },
    median = (
      /** @type {string} */ k,
      /** @type {string} */ label,
      /** @type {any} */ v,
      /** @type {number} */ of,
      /** @type {(x: number) => string} */ say,
    ) => {
      if (!of) return;
      out.push(
        of >= SERVICE_MIN && v != null
          ? { k, label, value: say(n(v)), sub: 'Median of ' + of }
          : { k, label, value: '', sub: of + ' so far, too few to say' },
      );
    };
  rate('ck48', 'Check-ins answered within 48 hours', n(f.ck_ok), n(f.ck_due));
  rate('reply', 'Messages answered within a day', n(f.reply_day), n(f.reply_n));
  median('mins', 'Usual time to answer a message', f.reply_mins, n(f.reply_n), svcMins);
  median('first', 'Joining to first check-in', f.first_days, n(f.first_n), d =>
    d < 1 ? 'Under a day' : (Math.round(d * 10) / 10 + ' days').replace(/^1 days$/, '1 day'),
  );
  if (n(f.ck_late))
    out.push({
      k: 'late',
      label: 'Check-ins waiting over 48 hours',
      value: String(n(f.ck_late)),
      sub: 'Last fortnight',
    });
  return out;
}
