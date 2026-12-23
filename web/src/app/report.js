// @ts-check
// Reporting a problem: the rules. The screens are in 08wr-report.js, the database's side in
// supabase/migrations/20270514100000_problem_reports.sql.
//
// A report is what the person writes, with a few facts beside it that say where they were: the names of the
// screens and buttons (from the app's own code, never what was on them), the size of the screen, the browser and
// any error the app hit. Nothing they logged, wrote or were sent is ever gathered. Cycle tracking leaves no trace
// in it either: a button of that feature is never named, here or beside an error.

/** The names people know the screens by, from the app's own tab ids. @type {Record<string, string>} */
export const SCREEN_NAMES = {
  today: 'Overview',
  nutrition: 'Nutrition',
  train: 'Fitness',
  hub: 'Hub',
  you: 'More',
  more: 'More',
  progress: 'Progress',
  quests: 'Streak and quests',
  settings: 'Settings',
  devices: 'Apps and devices',
  cal: 'Calendar',
  ccal: 'Calendar',
  cookbook: 'Recipes',
  shop: 'Shopping list',
  myck: 'Your check-ins',
  pbuild: 'Programme builder',
  home: 'Coach Command',
  clients: 'Clients',
  inbox: 'Check-ins',
  msgs: 'Messages',
  hbs: 'Habits',
  library: 'Library',
  ltrain: 'Programmes',
  recipes: 'Recipes',
  pkgs: 'Phases',
  vault: 'Vault',
  learn: 'Vault',
  forms: 'Forms',
  casts: 'Broadcasts',
  community: 'Community',
  groups: 'Group chats',
  journeys: 'Challenges',
  biz: 'Sales',
  slmore: 'Sales',
  mkt: 'Marketing',
  money: 'Finance',
  team: 'Team',
  ai: 'Ember AI',
  feed: 'Activity',
};
/** @param {string} tab */
export const screenName = tab => (Object.hasOwn(SCREEN_NAMES, tab) ? SCREEN_NAMES[tab] : '');

/** An action's name as it may be sent: a plain name from the code, and nothing of cycle tracking. */
export const safeAct = (/** @type {any} */ act) => {
  const s = String(act || '');
  return /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(s) && !/^cy[A-Z]/.test(s) ? s : '';
};

/** Buttons that say nothing about what was being done. */
const DULL = new Set(['tab', 'close', 'feedback', 'rpFault', 'fbWhere', 'fbContact', 'seg', 'rpPicX']);

/**
 * The last few screens and buttons, kept in memory only and never stored.
 * @param {() => number} [now]
 */
export function trailOf(now = Date.now) {
  /** @type {string[]} */
  let acts = [];
  /** @type {string[]} */
  let tabs = [];
  let last = { act: '', at: 0 };
  return {
    /** A tap: the button's name and the screen it was on. */
    tap(/** @type {any} */ act, /** @type {any} */ tab) {
      this.on(tab);
      const a = safeAct(act);
      last = { act: a, at: now() };
      if (a && !DULL.has(a)) acts = [...acts, a].slice(-12);
    },
    /** The screen now showing. */
    on(/** @type {any} */ tab) {
      const t = String(tab || '');
      if (!screenName(t)) return;
      tabs = [...tabs.filter(x => x !== t), t].slice(-6);
    },
    /** The button pressed in the last `ms`, or ''. */
    lately: (ms = 5000) => (now() - last.at < ms ? last.act : ''),
    /** Whether the person pressed anything in the last `ms`, named or not. */
    pressed: (ms = 5000) => last.at > 0 && now() - last.at < ms,
    acts: () => acts.slice(),
    /** The screens they were on, the newest first, each name once. */
    screens(n = 3) {
      const out = [],
        seen = new Set();
      for (const t of [...tabs].reverse()) {
        const name = screenName(t);
        if (seen.has(name)) continue;
        seen.add(name);
        out.push({ t, name });
        if (out.length >= n) break;
      }
      return out;
    },
  };
}

/** @typedef {{ n: string, m: string, s: string }} Fault the name, the cleaned message and where in the code */

/**
 * What goes with a report, cut to what the database takes.
 * @param {{ acts?: string[], errs?: Fault[], w?: number, h?: number, dark?: boolean, online?: boolean, agent?: string, app?: boolean }} o
 */
export function reportFacts(o) {
  const n = (/** @type {any} */ v) => Math.max(0, Math.min(20000, Math.round(Number(v) || 0)));
  return {
    acts: (o.acts || []).map(safeAct).filter(Boolean).slice(-12),
    errs: (o.errs || []).slice(-3).map(e => ({
      n: String(e.n || '').slice(0, 60),
      m: String(e.m || '').slice(0, 300),
      s: String(e.s || '')
        .split('\n')
        .slice(0, 5)
        .join('\n')
        .slice(0, 500),
    })),
    w: n(o.w),
    h: n(o.h),
    dark: !!o.dark,
    online: o.online !== false,
    agent: String(o.agent || '').slice(0, 300),
  };
}

/** A browser's long description in a few words: "iPhone, Safari". @param {string} ua */
export function deviceName(ua) {
  const s = String(ua || '');
  const os = /iPhone/.test(s)
    ? 'iPhone'
    : /iPad/.test(s)
      ? 'iPad'
      : /Android/.test(s)
        ? 'Android'
        : /Windows/.test(s)
          ? 'Windows'
          : /Mac OS X|Macintosh/.test(s)
            ? 'Mac'
            : /CrOS/.test(s)
              ? 'Chromebook'
              : /Linux/.test(s)
                ? 'Linux'
                : '';
  const br = /Edg\//.test(s)
    ? 'Edge'
    : /SamsungBrowser/.test(s)
      ? 'Samsung Internet'
      : /Firefox|FxiOS/.test(s)
        ? 'Firefox'
        : /Chrome|CriOS/.test(s)
          ? 'Chrome'
          : /Safari/.test(s)
            ? 'Safari'
            : '';
  return [os, br].filter(Boolean).join(', ') || 'Unknown device';
}

/** Where a report stands: the state, what an admin reads and what the person who wrote it reads. */
export const REPORT_STATES = /** @type {const} */ ([
  ['new', 'New', 'Sent'],
  ['seen', 'Looking into it', 'Being looked into'],
  ['fixed', 'Fixed', 'Fixed'],
  ['closed', 'Closed', 'Read'],
]);
const STATE = new Map(REPORT_STATES.map(s => [/** @type {string} */ (s[0]), s]));
export const stateFor = (/** @type {string} */ k, mine = false) => (STATE.get(k) || REPORT_STATES[0])[mine ? 2 : 1];

const KIND_WORDS = { problem: 'Problem', idea: 'Idea', like: 'Praise', other: 'Other' };

/**
 * One report from the database, cleaned: every field a plain value of the right kind.
 * @param {any} r
 */
export function cleanReport(r) {
  const x = r && typeof r === 'object' ? r : {},
    d = x.detail && typeof x.detail === 'object' ? x.detail : {},
    kind = Object.hasOwn(KIND_WORDS, x.kind) ? String(x.kind) : 'other';
  return {
    id: String(x.id || ''),
    at: String(x.created_at || ''),
    kind,
    kindName: KIND_WORDS[/** @type {keyof typeof KIND_WORDS} */ (kind)],
    body: String(x.body || ''),
    role: ['client', 'coach'].includes(x.role) ? String(x.role) : 'self',
    screen: String(x.screen || ''),
    platform: ['ios', 'android'].includes(x.platform) ? String(x.platform) : 'web',
    version: String(x.version || ''),
    state: STATE.has(x.state) ? String(x.state) : 'new',
    reply: String(x.reply || ''),
    replyNew: !!x.reply && x.reply_new === true,
    photo: String(x.photo || ''),
    email: String(x.email || ''),
    who: String(x.who || '').slice(0, 8),
    facts: reportFacts({ ...d, agent: d.agent }),
    known: !!(d.agent || d.w),
  };
}

const ROLE_WORDS = { self: 'Everyday user', client: 'Client', coach: 'Coach' };
export const roleName = (/** @type {string} */ r) =>
  ROLE_WORDS[/** @type {keyof typeof ROLE_WORDS} */ (r)] || ROLE_WORDS.self;

/**
 * One group of errors from the database: the same fault, however many people hit it.
 * @param {any} r
 */
export function cleanFault(r) {
  const x = r && typeof r === 'object' ? r : {},
    list = (/** @type {any} */ v) => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);
  return {
    key: String(x.key || ''),
    name: String(x.name || 'Error'),
    message: String(x.message || ''),
    act: safeAct(x.act),
    n: Math.max(0, Number(x.n) || 0),
    people: Math.max(0, Number(x.people) || 0),
    first: String(x.first || ''),
    last: String(x.last || ''),
    version: String(x.version || ''),
    screens: list(x.screens),
    agents: [...new Set(list(x.agents).map(deviceName))],
    stack: String(x.stack || ''),
    /** open, fixed, or back: marked fixed, and seen since in a newer build */
    state: x.state === 'fixed' || x.state === 'back' ? String(x.state) : 'open',
  };
}

/** What broke, the ones to look at first: back or open before fixed, then by how many people, then the newest. */
export const sortFaults = (/** @type {ReturnType<typeof cleanFault>[]} */ list) =>
  [...list].sort(
    (a, b) =>
      Number(a.state === 'fixed') - Number(b.state === 'fixed') ||
      b.people - a.people ||
      (a.last < b.last ? 1 : a.last > b.last ? -1 : 0),
  );

const lines = (/** @type {(string | false)[]} */ ...l) => l.filter(Boolean).join('\n');

/** A report as text, to hand to whoever fixes it. @param {ReturnType<typeof cleanReport>} r */
export function reportText(r) {
  const f = r.facts;
  return lines(
    `${r.kindName} reported in Ember, ${r.at.slice(0, 16).replace('T', ' ')} UTC`,
    `"${r.body}"`,
    `Where: ${screenName(r.screen) || r.screen || 'not said'} (${roleName(r.role).toLowerCase()}, ${r.platform}, build ${r.version || 'unknown'})`,
    r.known &&
      `Device: ${deviceName(f.agent)}, ${f.w} by ${f.h}, ${f.dark ? 'dark' : 'light'}${f.online ? '' : ', offline'}`,
    f.acts.length > 0 && `Buttons pressed before it: ${f.acts.join(', ')}`,
    ...f.errs.map(e => `Error: ${e.n}: ${e.m}${e.s ? '\n' + e.s : ''}`),
  );
}

/** A group of errors as text, with how to find the line in the source. @param {ReturnType<typeof cleanFault>} e */
export function faultText(e) {
  return lines(
    `Error in Ember: ${e.name}: ${e.message}`,
    `Seen ${e.n} ${e.n === 1 ? 'time' : 'times'} by ${e.people} ${e.people === 1 ? 'person' : 'people'}, last ${e.last.slice(0, 16).replace('T', ' ')} UTC`,
    e.screens.length > 0 && `On: ${e.screens.map(s => screenName(s) || s).join(', ')}`,
    e.act && `After pressing: ${e.act}`,
    e.agents.length > 0 && `Devices: ${e.agents.join('; ')}`,
    e.version && `Build ${e.version}`,
    e.stack,
    !!(e.version && e.stack) &&
      `To find the lines: cd web && npm run where -- ${e.version} '${e.stack.split('\n')[0]}'`,
  );
}
