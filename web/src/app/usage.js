// @ts-check
// How Ember is used, counted without anything a person logged, and the feedback box.
//
// Only for people who switch on "Share how you use Ember" (off until they do; the database checks it too).
// What is counted is how many times a day each kind of action happened, under the role the person was in
// (on their own, as a coach's client, or as a coach): "food_logged 3", "checkin_sent 1". Never a value, never a
// name of a food, a weight, a message, a time of day or the order of screens. Counts go to the project's own
// database in the EU (supabase/migrations/…_usage_and_feedback.sql), never to an outside analytics service.

/**
 * The only names that are ever counted. A name not listed here is dropped.
 * Each says what happened, not what was in it.
 */
export const USAGE_EVENTS = [
  'app_open', // once a day: the app was opened
  'food_logged', // a food or drink went into the diary (any way)
  'food_photo', // ... from a photo
  'food_voice', // ... described in words
  'workout_done', // a session or rehab session was finished
  'weight_logged',
  'ai_used', // a request went to Ember AI
  'feedback_sent',
  // coaching, the client's side
  'coach_joined', // accepted a coach's invitation
  'checkin_sent',
  'message_sent',
  'coach_space', // opened the Coach space
  // coaching, the coach's side
  'client_invited',
  'client_viewed', // opened a client
  'checkin_replied',
  'form_saved', // made or changed one of their own forms
  'program_sent', // assigned a programme or rehab plan to a client
  'coach_like', // liked something a client did, or took a Like back
  // features opened, to see what is used
  'open_week_review',
  'open_meal_plan',
  'open_ideas',
  'open_assistant',
  'open_photos',
  'open_calendar',
  'open_connections',
  'open_import',
  'open_fasting',
  'open_squads',
  'open_roadmap',
  'open_reminders',
  'open_ai_recipes', // recipes from what you have
  // the guided tour: begun, a chapter finished, every chapter finished (never which chapter)
  'tour_started',
  'tour_chapter',
  'tour_done',
];
const KNOWN = new Set(USAGE_EVENTS);

/**
 * Taps that count as one of the names above: the action's name (data-act) to the event.
 * A tap counts that something was asked for; the events counted in the code (food_logged, workout_done) count
 * that it happened.
 * @type {Record<string, string>}
 */
export const ACT_EVENTS = {
  saveWeight: 'weight_logged',
  cgJoinGo: 'coach_joined',
  cgCheckinSend: 'checkin_sent',
  chatGo: 'message_sent',
  coachSpace: 'coach_space',
  cgInviteGo: 'client_invited',
  coClient: 'client_viewed',
  cgCkReply: 'checkin_replied',
  cfSave: 'form_saved',
  coAllGo: 'message_sent',
  coPickGo: 'program_sent',
  coAssignTo: 'program_sent',
  coLike: 'coach_like',
  weekReview: 'open_week_review',
  mealPlan: 'open_meal_plan',
  ideas: 'open_ideas',
  assistant: 'open_assistant',
  photos: 'open_photos',
  cal: 'open_calendar',
  openConnections: 'open_connections',
  importDiary: 'open_import',
  fastSheet: 'open_fasting',
  fastOn: 'open_fasting',
  squad: 'open_squads',
  squadOpen: 'open_squads',
  roadmap: 'open_roadmap',
  reminders: 'open_reminders',
  airOpen: 'open_ai_recipes',
  mpMine: 'open_meal_plan',
};

/** @typedef {'self' | 'client' | 'coach'} Role */
/** @typedef {{ counts: Record<string, number>, role: Role, platform: string, version: string }} Batch */

/**
 * Counts held on the device until they are sent: by role, then by name.
 * With `keep`, what is waiting survives the page closing and is sent at the next start, if that is the same day;
 * counts left over from an earlier day are dropped rather than added to today.
 * @param {{
 *   send: (batch: Batch) => Promise<any>,
 *   on: () => boolean,
 *   role: () => Role,
 *   platform: string,
 *   version: string,
 *   wait?: number,
 *   day?: () => string,
 *   keep?: { load: () => any, save: (v: any) => void },
 * }} o
 */
export function usageCounter(o) {
  const day = o.day || (() => new Date().toISOString().slice(0, 10));
  /** @type {Record<string, Record<string, number>>} */
  let held = {};
  {
    const kept = o.keep && o.keep.load();
    if (kept && kept.day === day() && kept.held && typeof kept.held === 'object') held = kept.held;
  }
  const save = () => o.keep && o.keep.save(Object.keys(held).length ? { day: day(), held } : null);
  /** @type {any} */
  let timer = null;
  let sending = false;
  const later = () => {
    if (timer) return;
    timer = setTimeout(flush, o.wait ?? 30000);
    if (timer && timer.unref) timer.unref(); // in Node (the tests), a waiting count does not hold the process open
  };
  const flush = async () => {
    clearTimeout(timer);
    timer = null;
    if (sending) return;
    if (!o.on()) {
      held = {};
      save();
      return;
    }
    const roles = Object.keys(held);
    if (!roles.length) return;
    const out = held;
    held = {};
    sending = true;
    try {
      while (roles.length) {
        const role = /** @type {Role} */ (roles[0]);
        await o.send({ counts: out[role], role, platform: o.platform, version: o.version });
        roles.shift();
      }
    } catch (e) {
      // not sent: keep what is left for the next try, without letting it grow past a day's worth
      for (const role of roles) for (const [k, n] of Object.entries(out[role])) add(/** @type {Role} */ (role), k, n);
      later();
    } finally {
      sending = false;
      save();
    }
  };
  /** @param {Role} role @param {string} name @param {number} n */
  const add = (role, name, n) => {
    const r = (held[role] = held[role] || {});
    r[name] = Math.min(1000, (r[name] || 0) + n);
  };
  return {
    /** Count one of the names in USAGE_EVENTS. Anything else is ignored. */
    count(/** @type {string} */ name) {
      if (!KNOWN.has(name) || !o.on()) return;
      add(o.role(), name, 1);
      save();
      later();
    },
    /** Count a tap by its action name, when the action is one that is counted. */
    act(/** @type {string} */ act) {
      const name = ACT_EVENTS[act];
      if (name) this.count(name);
    },
    flush,
    /** What is waiting to be sent (for tests). */
    held: () => JSON.parse(JSON.stringify(held)),
    /** Drop what is waiting: sharing was switched off. */
    clear() {
      held = {};
      save();
      clearTimeout(timer);
      timer = null;
    },
  };
}

export const FEEDBACK_KINDS = /** @type {const} */ ([
  ['problem', 'A problem'],
  ['idea', 'An idea'],
  ['like', 'Praise'],
  ['other', 'Other'],
]);

const REASONS = ['too_much_feedback', 'not_signed_in'];
const fail = error => {
  const text = String((error && error.message) || '');
  throw { code: REASONS.find(r => text.includes(r)) || 'failed', message: text };
};

/** @param {any} client a signed-in Supabase client */
export function usageApi(client) {
  return {
    /** @param {Batch} b */
    async add(b) {
      const { error } = await client.rpc('usage_add', {
        p_counts: b.counts,
        p_role: b.role,
        p_platform: b.platform,
        p_version: b.version,
      });
      if (error) fail(error);
    },
    /** Wipe what has been counted for this person. */
    async forget() {
      const { error } = await client.rpc('usage_forget');
      if (error) fail(error);
    },
    /**
     * Send feedback (3 to 1000 characters, five a day).
     * @param {{ kind: string, body: string, role: Role, screen: string, platform: string, version: string, contact: boolean }} f
     */
    async feedback(f) {
      const { error } = await client.rpc('feedback_send', {
        p_kind: f.kind,
        p_body: f.body,
        p_role: f.role,
        p_screen: f.screen,
        p_platform: f.platform,
        p_version: f.version,
        p_contact: f.contact,
      });
      if (error) fail(error);
    },
  };
}
