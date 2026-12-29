// @ts-check
// Ember AI's limits: the two sides, the figures and their defaults, and what kind of use each task is.
//
// Every figure is one setting, the `ai_limits` row of `ember_settings`, which an Ember admin changes from
// Settings, Account, Ember AI limits (or in SQL), with no release. The server function (../ai/handler.js),
// the database (ai_my_allowance) and the app's screens all read the same shape through `cleanLimits`.
//
// The owner's decisions of 15 December 2026 ("Ember AI allowances and limits: the plan"):
//  - two sides, each with a day's ceiling in US dollars, so a busy coach morning can never switch off a
//    client's food photo: `coach` (the tasks marked feature "coach") and `me` (everything else);
//  - a coach's desk allowance a day, counted apart from the 40 of their own diary, by plan once plans are on;
//  - a setter's or closer's allowance of their own (applied once the Sales area records seats);
//  - an Ember admin told at 80% of either ceiling; two switches that turn a side off for everyone.

/** The figures when nothing is set, or when what is set cannot be read. Never "no limit". */
export const DEFAULT_LIMITS = Object.freeze({
  ceiling: Object.freeze({ coach: 30, me: 15 }), // US dollars a day (UTC), everyone together on that side
  diary: 40, // a person's own requests a day
  desk: Object.freeze({ none: 150, starter: 100, pro: 150, unlimited: 250 }), // a coach's requests a day
  seat: 40, // a setter's or closer's requests a day
  warn: 0.8, // tell an Ember admin at this share of a ceiling
  off: Object.freeze({ coach: false, me: false }), // a side switched off for everyone
});

export const SIDES = ['coach', 'me'];
export const SIDE_NAMES = { coach: 'Coaches', me: 'Everyday use' };

const num = (v, lo, hi, dflt) => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && isFinite(n) && n >= lo && n <= hi ? n : dflt;
};
const whole = (v, lo, hi, dflt) => {
  const n = num(v, lo, hi, NaN);
  return isNaN(n) ? dflt : Math.round(n);
};

/** A plan's key, as `ember_plans.tier` allows it. */
export const TIER_KEY = /^[a-z][a-z0-9]{1,23}$/;
const DESK_TIERS_MAX = 20;
/**
 * The desk figures by plan. The plans are rows of `ember_plans` and can be added or renamed without a release,
 * so any plan's key is kept (`none` is the figure while plans are off, and for a plan with no figure of its own);
 * Ember's own three always have a figure.
 * @param {Record<string, any>} k
 * @returns {Record<string, number>}
 */
function deskClean(k) {
  const d = DEFAULT_LIMITS.desk;
  /** @type {Record<string, number>} */
  const out = {};
  for (const t of Object.keys(d)) out[t] = whole(k[t], 0, 2000, d[t]);
  let more = 0;
  for (const t of Object.keys(k)) {
    if (t in out || !TIER_KEY.test(t) || more >= DESK_TIERS_MAX) continue;
    const n = whole(k[t], 0, 2000, NaN);
    if (isNaN(n)) continue;
    out[t] = n;
    more++;
  }
  return out;
}

/**
 * Read a stored `ai_limits` value into a whole, safe set of figures. A figure that is missing or out of range
 * takes its default, so a mistyped setting can never lift a limit. The ranges are the admin screen's (a ceiling
 * of at least $1, since a side is stopped by its switch, never by a limit of nothing; the warning between 50
 * and 99%; requests 0 to 2,000, as ai_lim_int in the database).
 * @param {any} raw
 */
export function cleanLimits(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const d = DEFAULT_LIMITS,
    c = r.ceiling && typeof r.ceiling === 'object' ? r.ceiling : {},
    k = r.desk && typeof r.desk === 'object' ? r.desk : {},
    o = r.off && typeof r.off === 'object' ? r.off : {};
  return {
    ceiling: {
      coach: num(c.coach, 1, 500, d.ceiling.coach),
      me: num(c.me, 1, 500, d.ceiling.me),
    },
    diary: whole(r.diary, 0, 2000, d.diary),
    desk: deskClean(k),
    seat: whole(r.seat, 0, 2000, d.seat),
    warn: num(r.warn, 0.5, 0.99, d.warn),
    off: { coach: o.coach === true, me: o.me === true },
  };
}

/**
 * Which side a task is on. A task says so with `side`; otherwise the coach's tasks (feature "coach") are the
 * coach's and every other task is a person's own.
 * @param {{ side?: string, feature?: string } | null | undefined} task
 * @returns {'coach' | 'me'}
 */
export const sideOf = task => (task && (task.side === 'coach' || (!task.side && task.feature === 'coach')) ? 'coach' : 'me');

/**
 * Tasks both sides use (a recipe's lines matched, a rehab sheet read): on the coach's side when the app says the
 * request comes from the coach view, else a person's own. Every other task's side is fixed.
 */
export const EITHER = new Set(['recipe_items', 'recipe_from_page', 'read_rehab_plan', 'build_program', 'programme_talk']);
/**
 * The side of one request: a task's own, or for one of EITHER the side the app asked for.
 * @param {string} name
 * @param {{ side?: string, feature?: string } | null | undefined} task
 * @param {any} asked the request's `side`
 * @returns {'coach' | 'me'}
 */
export const sideFor = (name, task, asked) => (EITHER.has(name) && asked === 'coach' ? 'coach' : sideOf(task));

/**
 * The kind of use a task is, for "this month by kind". A new task names its own `kind`; the ones that do not
 * are listed here. Never anything about what was asked.
 */
export const KIND_OF = {
  // the coach's desk
  checkin_read: 'read',
  client_brief: 'read',
  coach_brief: 'read',
  client_ask: 'read',
  coach_find: 'read',
  chat_draft: 'draft',
  coach_draft: 'draft',
  msg_ideas: 'draft',
  cast_draft: 'draft',
  guide_draft: 'draft',
  form_draft: 'builder',
  campaign_draft: 'draft',
  content_draft: 'draft',
  set_draft: 'draft',
  promo_plan: 'draft',
  lead_replies: 'sales',
  lead_summary: 'sales',
  call_notes: 'sales',
  call_recap: 'read',
  programme_talk: 'builder',
  build_program: 'builder',
  plan_draft: 'builder',
  recipe_draft: 'builder',
  habit_talk: 'builder',
  phase_talk: 'builder',
  coach_setup: 'builder',
  read_programme: 'reader',
  read_rehab_plan: 'reader',
  read_meal_plan: 'reader',
  recipes_from_text: 'reader',
  context_read: 'reader',
  page_from_profile: 'builder',
  page_rewrite: 'draft',
  recipe_items: 'reader',
  recipe_from_page: 'reader',
  coach_help: 'help',
  lead_find: 'sales',
  lead_ask: 'sales',
  // a person's own
  parse_text: 'logging',
  parse_photo: 'logging',
  read_label: 'logging',
  read_barcode: 'logging',
  pick_product: 'logging',
  find_product: 'logging',
  fix_items: 'logging',
  wearable_convert: 'logging',
  assistant_turn: 'chat',
  coach_ask: 'chat',
  coach_review: 'chat',
  daily_note: 'chat',
  chef_ideas: 'meals',
  menu_ideas: 'meals',
  chef_method: 'meals',
  meal_plan: 'meals',
  fridge_recipe: 'meals',
  myck_draft: 'check-ins',
  myck_read: 'check-ins',
};
/** The words for each kind, as a coach or Ember admin reads them. */
export const KIND_NAMES = {
  read: 'Reads and briefs',
  draft: 'Drafted messages',
  builder: 'Building with Ember AI',
  reader: 'Reading documents',
  help: 'Help answers',
  logging: 'Logging food',
  chat: 'Questions and notes',
  meals: 'Meals and recipes',
  'check-ins': 'Own check-ins',
  sales: 'Sales',
  numbers: 'Business figures',
  content: 'Content',
  other: 'Other',
};
/**
 * @param {string} name the task's name
 * @param {{ kind?: string } | null | undefined} [task]
 */
export const kindOf = (name, task) => (task && task.kind) || KIND_OF[name] || 'other';

/**
 * A coach's desk allowance a day: by their plan while plans are on, else the figure for everyone (`none`).
 * A setter or closer gets the seat figure instead.
 * @param {ReturnType<typeof cleanLimits>} lim
 * @param {{ tier?: string | null, limitsOn?: boolean, seat?: string | null }} who
 */
export function deskAllowance(lim, who = {}) {
  if (who.seat) return lim.seat;
  // a plan with no figure of its own (one added since) takes the figure for everyone
  const t = who.limitsOn && who.tier && Object.hasOwn(lim.desk, who.tier) && who.tier !== 'none' ? who.tier : 'none';
  return lim.desk[t];
}

/**
 * Has a side just reached the warning share of its ceiling? Only true on the request that crosses it, so an
 * admin is told once, not on every request after.
 * @param {number} before spent before this request
 * @param {number} after spent after it
 * @param {number} ceiling
 * @param {number} warn share, 0.8 for 80%
 */
export const crossedWarn = (before, after, ceiling, warn) =>
  ceiling > 0 && before < ceiling * warn && after >= ceiling * warn;
