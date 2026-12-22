// @ts-check
// The simpler Marketing (approved by the owner 22 December 2026, "Build it as shown"): promotions and what goes
// out for them. A promotion is one thing a coach is filling (places, a guide, a package, a challenge), with the
// posts and the email that bring people and one link that counts them. The posts are pieces of the content plan
// (content.js, CO.content) that name their promotion; the promotions are CO.promos. The screens are
// 08vz-mktnew.js; what is posted by itself is supabase/functions/instagram and coach_posts.
// Every sentence here is a draft for the owner and Cillian to check.
import { contentClean, contentPf } from './content.js';
import { promoPlanCheck, PROMO_MAX } from '../../../supabase/functions/_shared/promo-plan.js';
export { promoPlanCheck, PROMO_MAX };

export const PROMO_KEEP = 60;
/** what can be promoted: its key, its name, what people do, and where its link leads in words */
export const PROMO_KINDS = /** @type {const} */ ([
  ['places', 'Places for new clients', 'People book a free call', 'Book a free call'],
  ['guide', 'A free guide', 'People download it, then hear from you', 'your free download'],
  ['package', 'A package', 'People read about it, then ask or book', 'your package'],
  ['event', 'A challenge or event', 'People put their name down', 'a form to put their name down'],
]);
export const promoKind = (/** @type {string} */ k) => PROMO_KINDS.find(x => x[0] === k) || PROMO_KINDS[0];
export const PROMO_DAYS = 14;

const flat = (/** @type {unknown} */ s, /** @type {number} */ n) =>
  String(s == null ? '' : s)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
const isDay = (/** @type {unknown} */ d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
/** a day some days on. @param {string} d @param {number} n */
export function dayOn(d, n) {
  const t = new Date(d + 'T12:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/**
 * @typedef {{ id: string, n: string, k: string, goal: number, link: string, ref: string, on: string, till: string, end: number, at: number }} Promo
 * @param {any} p @returns {Promo | null}
 */
export function promoOf(p) {
  if (!p || typeof p !== 'object') return null;
  const n = flat(p.n, 60),
    id = flat(p.id, 24).replace(/[^A-Za-z0-9_-]/g, '');
  if (!n || !id) return null;
  const goal = Math.round(+p.goal);
  return {
    id,
    n,
    k: PROMO_KINDS.some(x => x[0] === p.k) ? p.k : 'places',
    goal: goal > 0 && goal <= 500 ? goal : 0,
    link: /^[a-z0-9][a-z0-9-]{0,23}$/.test(String(p.link || '')) ? p.link : '',
    ref: flat(p.ref, 60).replace(/[^A-Za-z0-9_-]/g, ''),
    on: isDay(p.on) ? p.on : '',
    till: isDay(p.till) ? p.till : '',
    end: p.end ? 1 : 0,
    at: Number.isFinite(+p.at) ? +p.at : 0,
  };
}
/** @param {unknown} list @returns {Promo[]} newest first */
export function promosClean(list) {
  /** @type {Map<string, Promo>} */
  const by = new Map();
  for (const x of Array.isArray(list) ? list : []) {
    const p = promoOf(x);
    if (p && !by.has(p.id)) by.set(p.id, p);
  }
  return [...by.values()].sort((a, b) => b.at - a.at).slice(0, PROMO_KEEP);
}

/* ---------- what goes out ---------- */
/** what a piece is: a post, a story or an email. @param {any} p */
export const pieceKind = p => (p.k ? p.k : p.pf === 'email' ? 'email' : 'post');
/** the time it goes: its own, else the usual one for its kind. @param {any} p */
export const pieceTime = p => p.tm || { story: '12:00', email: '10:00', post: '18:30' }[pieceKind(p)];
/** when it goes, in this device's time zone; NaN with no day. @param {any} p */
export const pieceAt = p => (p.d ? +new Date(`${p.d}T${pieceTime(p)}:00`) : NaN);
export const TO_NAMES = { ig: 'Instagram', fb: 'Facebook' };
/** where a post goes. @param {any} p @param {string[]} [open] the places the coach has connected */
export const pieceTo = (p, open) => {
  const to = p.to && p.to.length ? p.to : p.pf === 'ig' || p.pf === 'fb' ? [p.pf] : [];
  return open ? to.filter((/** @type {string} */ x) => open.includes(x)) : to;
};
export const toWords = (/** @type {string[]} */ to) => to.map(x => TO_NAMES[/** @type {'ig'} */ (x)]).join(' and ');
/** where it goes, in words: the places it names, else the platform it was written for. @param {any} p */
const whereTo = p => toWords(pieceTo(p)) || (p.pf && p.pf !== 'other' ? contentPf(p.pf) : 'Post');

/** whether a post is on the server's clock, by its own mark or the server's row. @param {any} p @param {any} [row] */
export const onClock = (p, row) => !!p.sch || !!(row && ['queued', 'sending'].includes(row.state));

/**
 * Where one piece stands, from the piece itself, the server's row for it and its email.
 * done (posted), sent, sched (goes by itself), remind (the coach is reminded), draft (to write or to check), copy (the
 * coach posts it themselves), missed (its time went by), fail (could not be posted).
 * @param {any} p @param {{ live?: string[], rows?: Record<string, any>, camps?: any[], now?: number }} [x]
 */
export function pieceState(p, x = {}) {
  const row = (x.rows || {})[p.id],
    at = pieceAt(p),
    now = x.now ?? Date.now(),
    k = pieceKind(p);
  if (k === 'email') {
    const c = (x.camps || []).find(c => c.id === p.mail);
    if (c && ['sent', 'sending', 'stopped'].includes(c.state)) return 'sent';
    if (p.st === 'posted') return 'done';
    return c && c.state === 'scheduled' ? 'sched' : 'draft';
  }
  if (p.st === 'posted' || (row && row.state === 'posted')) return 'done';
  if (row && row.state === 'failed') return 'fail';
  const auto = k === 'post' && pieceTo(p, x.live || []).length > 0,
    has = !!(p.cap || p.hook);
  // the server's word counts too: an answer lost on the way back still leaves the post on its clock
  if (onClock(p, row)) {
    if (auto) return Number.isFinite(at) && at < now - 36e5 ? 'missed' : 'sched';
    // one the coach posts by hand: a reminder until its time comes, then ready to copy for a day
    return at > now ? 'remind' : at > now - 864e5 ? 'copy' : 'missed';
  }
  if (Number.isFinite(at) && at < now - 864e5) return 'missed';
  if (!has || auto || (k === 'story' && (x.live || []).includes('ig'))) return 'draft';
  return 'copy';
}
/** the grey line of a row. @param {any} p @param {string} st */
export function pieceWhere(p, st) {
  const k = pieceKind(p),
    t = p.d ? pieceTime(p) : '';
  if (k === 'email') return ['Email', t].filter(Boolean).join(', ');
  if (st === 'missed') return 'Its time went by';
  if (k === 'story')
    return st === 'remind'
      ? `Instagram story, ${t}. Ember reminds you`
      : ['Instagram story', t].filter(Boolean).join(', ');
  if (st === 'fail') return `${whereTo(p)}. It did not go out`;
  if (st === 'remind') return `${whereTo(p)}, ${t}. Ember reminds you`;
  return [whereTo(p), t].filter(Boolean).join(', ');
}
/** a day as it is read in a list. @param {string} d @param {string} today */
export function dayWord(d, today) {
  if (!d) return 'No day';
  if (d === today) return 'Today';
  const t = new Date(d + 'T12:00:00Z');
  const w = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][t.getUTCDay()],
    near = Math.abs(+t - +new Date(today + 'T12:00:00Z')) < 25 * 864e5;
  return `${w} ${t.getUTCDate()}${near ? '' : ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][t.getUTCMonth()]}`;
}
const byDay = (/** @type {any} */ a, /** @type {any} */ b) =>
  (a.d || '9').localeCompare(b.d || '9') || pieceTime(a).localeCompare(pieceTime(b)) || a.at - b.at;
/** what goes out from today to nine days on, not yet out. @param {unknown} list @param {string} today @param {any} [x] */
export function goingOut(list, today, x = {}) {
  const end = dayOn(today, x.days || 9);
  return contentClean(list)
    .filter(p => p.d && p.d >= today && p.d <= end && !['done', 'sent'].includes(pieceState(p, x)))
    .sort(byDay);
}
/** a promotion's own, in the order they go. @param {unknown} list @param {string} id */
export const piecesOf = (list, id) =>
  contentClean(list)
    .filter(p => p.pm === id)
    .sort(byDay);
/** pieces with no promotion that still want something: no day yet, or their time went by. @param {unknown} list @param {string} today @param {any} x */
export const looseOf = (list, today, x) =>
  contentClean(list)
    .filter(p => !['done', 'sent'].includes(pieceState(p, x)) && (!p.d || p.d < today || p.d > dayOn(today, 9)))
    .sort(byDay);

/** what has gone out, the newest first, for as long as it is worth looking back at. @param {unknown} list @param {string} today @param {any} x */
export const goneOf = (list, today, x) =>
  contentClean(list)
    .filter(p => ['done', 'sent'].includes(pieceState(p, x)) && (!p.d || p.d >= dayOn(today, -60)))
    .sort((a, b) => byDay(b, a));

/* ---------- its emails, which can also be moved, stopped or deleted among all the emails ---------- */
const p2 = (/** @type {number} */ n) => String(n).padStart(2, '0');
const whenOf = (/** @type {unknown} */ iso) => {
  const t = new Date(String(iso || ''));
  return isNaN(+t)
    ? null
    : {
        d: `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`,
        tm: `${p2(t.getHours())}:${p2(t.getMinutes())}`,
      };
};
/**
 * The plan's emails brought to what the emails themselves say: the day and time one is set for, and gone once it is
 * deleted. Answers the pieces to keep, or null when nothing changed.
 * @param {unknown} list @param {any[]} camps every campaign the coach has, just read @param {number} [at] when they were read
 */
export function mailSync(list, camps, at = Date.now()) {
  let n = 0;
  const out = [];
  for (const p of contentClean(list)) {
    if (pieceKind(p) !== 'email' || !p.mail) {
      out.push(p);
      continue;
    }
    const c = camps.find(x => x.id === p.mail),
      w = c && c.state === 'scheduled' ? whenOf(c.send_at) : null;
    // one made while the list was being read is not a deleted one
    if (!c && p.at < at - 6e4) n++;
    else if (w && (w.d !== p.d || w.tm !== pieceTime(p))) {
      n++;
      out.push({ ...p, ...w });
    } else out.push(p);
  }
  return n ? out : null;
}
/**
 * The emails set to go that no piece of the plan names, as rows for Going out next; with 'sent' in `states`, those
 * that went, on the day they did.
 * @param {unknown} list @param {any[]} camps @param {string[]} [states]
 */
export function plannedMails(list, camps, states = ['scheduled']) {
  const have = new Set(contentClean(list).map(p => p.mail));
  return camps
    .filter(c => states.includes(c.state) && !have.has(c.id) && whenOf(c.sent_at || c.send_at))
    .map(c => ({
      id:
        'cm' +
        String(c.id)
          .replace(/[^A-Za-z0-9]/g, '')
          .slice(0, 20),
      title: c.subject || c.name || 'An email',
      cap: '',
      hook: '',
      k: 'email',
      pf: 'email',
      st: 'draft',
      mail: c.id,
      link: '',
      at: 0,
      ...whenOf(c.sent_at || c.send_at),
    }));
}

/**
 * The posts waiting on the server whose link is no longer the one they should carry: the page went live, or was taken
 * down. A post whose words on the server are not the plan's own is left alone: another device has changed it.
 * @param {unknown} list @param {any[]} rows coach_posts_mine's @param {string[]} live @param {(p: any) => string} urlOf
 * @param {number} [now]
 */
export function relinkOf(list, rows, live, urlOf, now = Date.now()) {
  const by = new Map(contentClean(list).map(p => [p.id, p]));
  return rows
    .filter(r => r.state === 'queued' && typeof r.words === 'string')
    .map(r => ({ r, p: by.get(r.id) }))
    .filter(({ r, p }) => {
      if (!p || !(pieceAt(p) > now + 9e4)) return false;
      const own = postRow(p, { url: '', live }).words;
      if (!own || !(r.words === own || r.words.startsWith(own + '\n\n'))) return false;
      return postRow(p, { url: urlOf(p), live }).words !== r.words;
    })
    .map(x => x.p);
}

/* ---------- the figures ---------- */
/**
 * What a promotion brought, counted by Sales under its link.
 * @param {Promo} p @param {any} res mkt_sources' answer
 */
export function promoFigs(p, res) {
  const r =
    p.link && res && Array.isArray(res.rows) ? res.rows.find((/** @type {any} */ x) => x.code === p.link) : null;
  return { leads: (r && +r.leads) || 0, calls: (r && +r.booked) || 0, won: (r && +r.won) || 0 };
}
/** the three figures at the top. @param {Promo[]} promos @param {any} res @param {number} out */
export function topFigs(promos, res, out) {
  const all = promos.map(p => ({ p, f: promoFigs(p, res) })),
    goal = all.filter(x => x.p.goal && !x.p.end);
  return {
    out,
    leads: all.reduce((a, x) => a + x.f.leads, 0),
    won: (goal.length ? goal : all).reduce((a, x) => a + x.f.won, 0),
    goal: goal.reduce((a, x) => a + x.p.goal, 0),
    to: goal[0] ? goal[0].p.id : '',
  };
}
const n1 = (/** @type {number} */ n, /** @type {string} */ one, /** @type {string} */ many) =>
  `${n} ${n === 1 ? one : many}`;
export const promoLine = (/** @type {Promo} */ p, /** @type {{ leads: number, calls: number, won: number }} */ f) =>
  `${n1(f.leads, 'lead', 'leads')}, ${n1(f.calls, 'call', 'calls')}, ${p.goal ? `${f.won} of ${p.goal} places filled` : `${f.won} joined`}`;
/** Running, Full or Finished. @param {Promo} p @param {{ won: number }} f @param {string} today */
export function promoState(p, f, today) {
  if (p.end) return { k: 'end', w: 'Finished' };
  if (p.goal && f.won >= p.goal) return { k: 'full', w: 'Full' };
  if (p.till && p.till < today) return { k: 'end', w: 'Finished' };
  return { k: 'run', w: 'Running' };
}

/* ---------- a plan, laid on days ---------- */
/** the days a new promotion's pieces go: about a week, the email on a morning. @param {string} today */
export const planDays = today => ({
  story: [dayOn(today, 1), dayOn(today, 6)],
  post: [dayOn(today, 4), dayOn(today, 8)],
  email: [dayOn(today, 5)],
});
/**
 * Ember AI's checked plan as pieces for the calendar. Everything is a draft: nothing goes out until scheduled.
 * @param {any} plan @param {Promo} promo @param {string} today @param {() => string} id
 */
export function planPieces(plan, promo, today, id) {
  const days = planDays(today),
    used = { story: 0, post: 0 };
  /** @type {any[]} */
  const out = [];
  for (const x of plan.posts) {
    const k = /** @type {'story' | 'post'} */ (x.k),
      d = days[k][used[k]++];
    if (d)
      out.push({
        id: id(),
        title: x.title,
        cap: x.words,
        k,
        pf: 'ig',
        st: 'draft',
        d,
        pm: promo.id,
        link: promo.link,
        at: Date.now(),
      });
  }
  return out;
}
/** Ember's own plan when Ember AI is not used: what to write, never words put in the coach's mouth. @param {string} name */
export const plainPlan = name => ({
  posts: [
    { k: 'story', title: `${name}: a first look`, words: '' },
    { k: 'post', title: 'Who it is for, and what it is like', words: '' },
    { k: 'story', title: 'Questions people ask', words: '' },
  ],
});
/** the code of a promotion's own link: its name, made short, never one already used. @param {string} name @param {string[]} taken */
export function promoCode(name, taken) {
  const base =
    String(name)
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 18)
      .replace(/-+$/, '') || 'promo';
  let c = base;
  for (let i = 2; taken.includes(c); i++) c = `${base}-${i}`;
  return c;
}
/** what the server keeps to post, or to remind about. @param {any} p @param {{ url: string, live: string[] }} x */
export function postRow(p, x) {
  const to = pieceKind(p) === 'story' ? [] : pieceTo(p, x.live);
  return {
    id: p.id,
    k: pieceKind(p),
    to,
    at: new Date(pieceAt(p)).toISOString(),
    words: [p.hook, p.cap, x.url]
      .map((/** @type {unknown} */ s) => String(s || '').trim())
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 2200),
    pic: p.pic || '',
  };
}
export const PROMO_WORDS = {
  empty: 'Nothing planned. Start a promotion and Ember AI plans it for you.',
  plan: 'Nothing goes out until you say so.',
  story:
    'A story with your link has to be finished in Instagram. Ember reminds you at the time, and one tap opens this with the words and link ready to copy.',
  hand: 'You post this one yourself. Ember has the words, the picture and the link ready to copy.',
};

/** An invented example, shown only when asked for and marked Sample; nothing of it is kept. @param {string} today */
export function samplePromos(today) {
  const at = Date.now(),
    /** @type {(id: string, n: number, k: string, title: string, pm: string, more?: any) => any} */
    piece = (id, n, k, title, pm, more = {}) => ({
      id,
      title,
      cap: title + '.',
      hook: '',
      k,
      pf: 'ig',
      st: 'draft',
      d: dayOn(today, n),
      pm,
      link: '',
      at,
      ...more,
    });
  return {
    promos: promosClean([
      {
        id: 's1',
        n: 'New year places',
        k: 'places',
        goal: 5,
        link: 'new-year',
        on: dayOn(today, -6),
        till: dayOn(today, 9),
        at,
      },
      { id: 's2', n: 'Five dinners in 20 minutes', k: 'guide', link: 'dinners', on: dayOn(today, -20), at: at - 1 },
    ]),
    list: contentClean([
      piece('a', -3, 'post', 'What the first week is like', 's1', { st: 'posted' }),
      piece('b', 1, 'story', 'Two places left', 's1', { sch: 1 }),
      piece('c', 2, 'post', 'Three questions people ask before they start', 's1', { sch: 1 }),
      piece('d', 4, 'post', 'What I would do with 30 minutes', 's1'),
      piece('e', 6, 'post', 'The dinner everyone asks about', 's2', { sch: 1 }),
      piece('f', -8, 'post', 'Dinner before the gym or after', 's2', { st: 'posted' }),
    ]),
    res: {
      rows: [
        { code: 'new-year', leads: 9, booked: 5, won: 3 },
        { code: 'dinners', leads: 14, booked: 4, won: 1 },
      ],
    },
  };
}
