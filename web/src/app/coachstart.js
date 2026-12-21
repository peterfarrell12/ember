// @ts-check
/* The rules of a coach's first run (the plan "Coach onboarding: review and plan", approved by the owner on
   3 December 2026), kept apart from the screens so they can be tested on their own (web/test/coachstart.test.mjs).
   The screens are in 08xb-coachstart.js.

   A new coach: their account (age and the coach terms), a few words about their coaching, the set-up Ember AI
   drafts from those words (or Ember's starters), how their week runs, then bringing their clients over or
   inviting the first one, and the desk with "Get set up". Nothing here sends anything to anyone. */

/** The steps, in order. The furthest each coach reached is kept on the account, for the owner's pilot views. */
export const COACH_STEPS = /** @type {const} */ ([
  'coach_account',
  'coach_terms',
  'coach_about',
  'coach_setup',
  'coach_week',
  'coach_bring',
  'coach_invited',
  'coach_accepted',
  'coach_plan',
  'coach_reviewed',
]);
/** The later of two steps. @param {string} a @param {string} b */
export const coachFurthest = (a, b) => {
  const o = /** @type {readonly string[]} */ (COACH_STEPS);
  return o.indexOf(b) > o.indexOf(a) ? b : a;
};

/** How many clients a coach has now, as asked. */
export const COACH_SIZES = /** @type {const} */ ([
  ['none', 'None yet'],
  ['few', '1 to 5'],
  ['some', '6 to 50'],
  ['many', 'More than 50'],
]);
/** Where they coach now. Anything but "none" puts bringing clients over first. */
export const COACH_FROM = /** @type {const} */ ([
  ['trainerize', 'Trainerize'],
  ['kahunas', 'Kahunas'],
  ['1fit', '1Fit'],
  ['everfit', 'Everfit'],
  ['truecoach', 'TrueCoach'],
  ['sheet', 'Spreadsheets or notes'],
  ['other', 'Another app'],
  ['none', 'Nowhere yet'],
]);
const SIZE_KEYS = COACH_SIZES.map(x => x[0]),
  FROM_KEYS = COACH_FROM.map(x => x[0]);
/** The days of the week as the check-in counts them: 0 Monday to 6 Sunday. */
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The plan to suggest from how many clients they have. @param {string} size */
export const suggestTier = size =>
  ({ none: 'starter', few: 'starter', some: 'pro', many: 'unlimited' })[/** @type {'none'} */ (size)] || '';

/** The words a coach gave about themselves, cleaned. Unknown answers are dropped, never guessed.
 * @param {any} a */
export function aboutClean(a) {
  const src = a && typeof a === 'object' ? a : {},
    out = /** @type {{ desc: string, size?: string, from?: string, wd?: number, tm?: string }} */ ({
      desc: String(src.desc || '')
        .trim()
        .slice(0, 1200),
    });
  if (SIZE_KEYS.includes(src.size)) out.size = src.size;
  if (FROM_KEYS.includes(src.from)) out.from = src.from;
  if (Number.isInteger(src.wd) && src.wd >= 0 && src.wd <= 6) out.wd = src.wd;
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(src.tm || '')) out.tm = src.tm;
  return out;
}

/**
 * What can be read from a coach's own description without Ember AI: the app they come from, how many clients,
 * and the check-in day and time, each only when the words say it plainly. Used as they type, and to fill the
 * fields when Ember AI is not used. Never a guess: what is not said stays empty.
 * @param {string} text
 * @returns {{ size?: string, from?: string, wd?: number, tm?: string, hours?: string }}
 */
/** True when a coach's own description is about food and says nothing of training: "I am a nutrition coach". */
export function nutritionOnly(text) {
  const t = String(text || '').toLowerCase();
  return (
    /\b(nutrition|nutritionist|dieti[ct]ian|diet coach|meal plans?|macros?)\b/.test(t) &&
    !/\b(train(ing|er|s)?|gym|strength|lift(ing|s)?|workouts?|program(me)?s?|pt|personal train\w*|running|runners?|hyrox|crossfit|s&c|conditioning|exercise|sessions?)\b/.test(
      t,
    )
  );
}
export function readAbout(text) {
  const t = ' ' + String(text || '').toLowerCase() + ' ',
    out = /** @type {{ size?: string, from?: string, wd?: number, tm?: string, hours?: string }} */ ({});
  const apps = [
    ['trainerize', /trainerize/],
    ['kahunas', /kahunas/],
    ['1fit', /\b1 ?fit\b|\bonefit\b/],
    ['everfit', /everfit/],
    ['truecoach', /true ?coach/],
    ['sheet', /spreadsheet|google sheets?|excel|whatsapp|notes app|\bnotes\b/],
  ];
  for (const [k, re] of apps)
    if (/** @type {RegExp} */ (re).test(t)) {
      out.from = /** @type {string} */ (k);
      break;
    }
  if (!out.from && /\b(just starting|starting out|no clients|first client|brand new)\b/.test(t)) out.size = 'none';
  const n = /\b(\d{1,4})\s*(?:\+\s*)?(?:online\s+|current\s+|active\s+|paying\s+)?clients?\b/.exec(t);
  if (n) {
    const c = +n[1];
    out.size = c === 0 ? 'none' : c <= 5 ? 'few' : c <= 50 ? 'some' : 'many';
  }
  const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
  // a check-in day: "check-ins on Sunday", "Sunday check-ins", "check in every Friday"
  const ck =
    /check[\s-]?ins?\b[^.]{0,30}?\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)s?\b|\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)s?\b[^.]{0,20}?\bcheck[\s-]?ins?\b/.exec(
      t,
    );
  if (ck) {
    out.wd = days.indexOf(ck[1] || ck[2]);
    const near = t.slice(ck.index, ck.index + ck[0].length + 40);
    const at = /\b(\d{1,2})(?::(\d\d))?\s*(am|pm)\b/.exec(near) || /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(near);
    if (at) {
      let h = +at[1];
      if (at[3] === 'pm' && h < 12) h += 12;
      if (at[3] === 'am' && h === 12) h = 0;
      if (h <= 23) out.tm = String(h).padStart(2, '0') + ':' + (at[2] || '00');
    } else if (/\bmorning/.test(near)) out.tm = '08:00';
    else if (/\bevening|\bnight/.test(near)) out.tm = '18:00';
    else if (/\bafternoon/.test(near)) out.tm = '14:00';
  }
  // when they reply, in their own words: "I reply within a day on weekdays"
  const rep = /\bi (?:always |usually )?(?:reply|respond|answer|get back)\b[^.,;!?\n]{4,80}/i.exec(String(text || ''));
  if (rep) out.hours = 'I' + rep[0].trim().slice(1) + '.';
  return out;
}

/**
 * The message a coach sends a new client with their link, ready for WhatsApp, a text or an email.
 * @param {string} name the client's name, if the coach gave it
 * @param {string} coach the coach's name as clients see it
 * @param {string} link
 */
export function inviteMessage(name, coach, link) {
  const first = String(name || '')
    .trim()
    .split(/\s+/)[0];
  return `${first ? 'Hi ' + first + ', h' : 'H'}ere is your link to join me on Ember Train. It is free for you: sign up, choose what you share with me, and we are set.${coach ? ' ' + String(coach).trim() : ''}\n${link}`;
}

/**
 * "Get set up": the things a new coach does, each done by itself when the work is done.
 * @param {{ samples?: boolean, sampleSeen?: boolean, plan?: string, clients?: number, invited?: number,
 *   from?: string, page?: { about?: string, photo?: string, state?: string } | null, progs?: number, app?: boolean,
 *   sales?: { calls: boolean, leads: number } | null, terms?: number | null, plansOn?: boolean, trialDays?: number, nutOnly?: boolean, recipes?: number, tour?: { done: number, n: number, all: boolean } }} s
 * @returns {{ k: string, t: string, s: string, done: boolean, act: string }[]}
 */
export function setupItems(s) {
  const moving = !!s.from && s.from !== 'none',
    people = (s.clients || 0) + (s.invited || 0);
  /** @type {{ k: string, t: string, s: string, done: boolean, act: string }[]} */
  const items = [];
  // the tour took the place of "Look round with the Sample clients": it walks them round those same clients
  const tr = s.tour || { done: 0, n: 0, all: false };
  items.push({
    k: 'tour',
    t: 'Take the tour',
    s: tr.all
      ? 'Every chapter done.'
      : tr.done
        ? `${tr.done} of ${tr.n} chapters done. Carry on where you left off.`
        : 'A walk round the coach view on your Sample clients, a chapter at a time.',
    done: tr.all,
    act: 'tuOpen',
  });
  if (s.plansOn)
    items.push({
      k: 'plan',
      t: 'Choose your plan',
      s: `Free for the first ${s.trialDays == null ? 14 : s.trialDays} days. Needed before you invite a real client.`,
      done: !!s.plan && s.plan !== 'none',
      act: 'csPlan',
    });
  items.push(
    moving
      ? {
          k: 'bring',
          t: 'Bring your clients over',
          s: 'Your client list, programmes and targets, from the files you have.',
          done: people > 0,
          act: 'csBring',
        }
      : {
          k: 'invite',
          t: 'Invite your first client',
          s: 'A link, a message or a QR code.',
          done: people > 0,
          act: 'cgInvite',
        },
  );
  items.push({
    k: 'page',
    t: 'Finish your page',
    s: 'About you, what you offer and your photo, then Publish.',
    done: !!(s.page && s.page.about && s.page.photo && (!s.page.state || s.page.state === 'published')),
    act: 'csPage',
  });
  // the way from a stranger to a yes, only where Sales is there to hold it
  if (s.sales) {
    items.push({
      k: 'calls',
      t: 'Set the times you take first calls',
      s: 'One kind of call and your hours. Ember works out the free times.',
      done: !!s.sales.calls,
      act: 'csCalls',
    });
    items.push({
      k: 'lead',
      t: 'Add your first lead',
      s: 'Someone who asked about coaching: one line is enough.',
      done: !!s.sales.leads,
      act: 'csLead',
    });
  }
  // someone who coaches food and not training is asked for a recipe or a meal plan, not a programme
  items.push(
    s.nutOnly
      ? {
          k: 'food',
          t: 'Add a recipe or a meal plan',
          s: 'Write one, read one from a link or a PDF, or lay out a week.',
          done: (s.recipes || 0) > 0,
          act: 'csFood',
        }
      : {
          k: 'prog',
          t: 'Build or bring in a programme',
          s: 'Build one in a minute, or read one from a PDF.',
          done: (s.progs || 0) > 0,
          act: 'csProg',
        },
  );
  items.push({
    k: 'app',
    t: 'Get Ember on your phone',
    s: 'Your clients, messages and check-ins wherever you are.',
    done: !!s.app,
    act: 'csApp',
  });
  // once there is somebody to have one
  if (s.terms != null && (s.clients || 0) > 0)
    items.push({
      k: 'term',
      t: 'Set your first client’s term',
      s: 'When they started, for how long and what was agreed, so Ember can tell you when it is due.',
      done: s.terms > 0,
      act: 'csTerm',
    });
  return items;
}

/**
 * A new client's first fortnight, as what the coach set up will lay it out. Day 0 is the day they join.
 * @param {{ joinWd?: number, msg?: boolean, consult?: boolean, call?: boolean, ck?: boolean, ckWd?: number,
 *   ckTm?: string, pkg?: string, pkgWhen?: string, photosEvery?: number, autoStart?: boolean }} c
 * @returns {{ d: number, t: string, k: string }[]}
 */
export function firstFortnight(c) {
  const join = Number.isInteger(c.joinWd) ? /** @type {number} */ (c.joinWd) : 2,
    out = /** @type {{ d: number, t: string, k: string }[]} */ ([]);
  if (c.msg) out.push({ d: 0, t: 'Your welcome message', k: 'msg' });
  if (c.consult) out.push({ d: 0, t: 'Your consultation form', k: 'form' });
  if (c.call) out.push({ d: 0, t: 'Asked to book a first call', k: 'call' });
  if (c.pkg) {
    const start = c.pkgWhen === 'mon' ? (7 - join) % 7 || 7 : 0;
    out.push({ d: start, t: 'Starts ' + c.pkg, k: 'pkg' });
  }
  if (c.autoStart) out.push({ d: 3, t: 'Asked for a first set of photos', k: 'photo' });
  if (c.ck) {
    const wd = Number.isInteger(c.ckWd) ? /** @type {number} */ (c.ckWd) : 4;
    // the first check-in comes on its day after the one they join on, as it does (firstCkDue in cksched.js)
    for (let d = (wd - join + 7) % 7 || 7; d < 14; d += 7)
      out.push({ d, t: 'Weekly check-in' + (c.ckTm ? ', ' + c.ckTm : ''), k: 'ck' });
  }
  return out.sort((a, b) => a.d - b.d);
}

/**
 * Open times from a weekly pattern, for the next weeks: "Tuesdays and Thursdays, 18:00 to 20:00, 30 minutes".
 * @param {{ days: number[], from: string, to: string, mins: number, weeks?: number }} p days 0 Monday to 6 Sunday
 * @param {string} today YYYY-MM-DD
 * @returns {{ date: string, time: string, mins: number }[]}
 */
export function slotPattern(p, today) {
  const ok = /^([01]\d|2[0-3]):([0-5]\d)$/,
    mins = [15, 20, 30, 45, 60].includes(+p.mins) ? +p.mins : 30,
    weeks = Math.min(12, Math.max(1, Math.floor(+(p.weeks || 12)))),
    days = [...new Set((p.days || []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))];
  if (!ok.test(p.from) || !ok.test(p.to) || !days.length) return [];
  const toMin = (/** @type {string} */ s) => +s.slice(0, 2) * 60 + +s.slice(3),
    a = toMin(p.from),
    b = toMin(p.to);
  if (b - a < mins) return [];
  const base = new Date(today + 'T12:00:00Z'),
    wdToday = (base.getUTCDay() + 6) % 7,
    out = [];
  for (let i = 1; i <= weeks * 7; i++) {
    const wd = (wdToday + i) % 7;
    if (!days.includes(wd)) continue;
    const dt = new Date(base.getTime() + i * 864e5).toISOString().slice(0, 10);
    for (let m = a; m + mins <= b; m += mins)
      out.push({
        date: dt,
        time: String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'),
        mins,
      });
    if (out.length >= 200) break;
  }
  return out.slice(0, 200);
}

/** Names a page's short address can never take. */
export const SLUG_RESERVED = [
  'app',
  'admin',
  'api',
  'www',
  'mail',
  'help',
  'support',
  'privacy',
  'terms',
  'pay',
  'login',
  'signin',
  'signup',
  'coach',
  'coaches',
  'ember',
  'embertrain',
  'blog',
  'about',
  'pricing',
  'static',
  'assets',
];
/** Whether a page address can be used: 3 to 30 small letters, numbers and hyphens, and not one of Ember's own.
 * @param {string} slug */
export const slugOk = slug => /^[a-z0-9][a-z0-9-]{2,29}$/.test(slug || '') && !SLUG_RESERVED.includes(slug);
/** A page address made from a name, for a first suggestion. @param {string} name */
export const slugFrom = name =>
  String(name || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);

/** Where a person came to a coach's page from: a mark on the link (the launch kit's links, the QR code) or what
 * they answered to "How did you hear about me?" (HEARD in business.js). Only these words count. */
export const LEAD_FROM = /** @type {const} */ ([
  ['story', 'your story'],
  ['post', 'your post'],
  ['bio', 'your bio link'],
  ['qr', 'the QR code'],
  ['social', 'social media'],
  ['friend', 'a friend or client'],
  ['gym', 'the gym'],
  ['search', 'a search'],
  ['other', 'somewhere else'],
]);
/** The mark on a page link, or ''. @param {string} s */
export const leadFrom = s => (LEAD_FROM.some(x => x[0] === s) ? s : '');
/**
 * "6 from your story, 2 from the QR code" for the Leads screen.
 * @param {{ src?: string }[]} leads
 */
export function leadSources(leads) {
  /** @type {Record<string, number>} */
  const n = {};
  for (const l of leads || [])
    if (leadFrom(l.src || '')) n[/** @type {string} */ (l.src)] = (n[/** @type {string} */ (l.src)] || 0) + 1;
  return LEAD_FROM.filter(x => n[x[0]])
    .map(x => `${n[x[0]]} from ${x[1]}`)
    .join(', ');
}

/**
 * A QR code as an SVG, drawn on the device. The library is loaded only when one is asked for.
 * @param {string} text
 * @param {number} [px] its size on screen
 */
export async function qrSvg(text, px = 220) {
  const Z = /** @type {any} */ (await import('@zxing/library'));
  const hints = new Map([[Z.EncodeHintType.MARGIN, 2]]);
  const m = new Z.QRCodeWriter().encode(text, Z.BarcodeFormat.QR_CODE, 0, 0, hints),
    w = m.getWidth(),
    h = m.getHeight();
  let d = '';
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
  return `<svg class="qr" viewBox="0 0 ${w} ${h}" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${w}" height="${h}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
