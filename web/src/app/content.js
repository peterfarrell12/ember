// @ts-check
// Marketing's content plan (round 2, B4): a light list of pieces by week, kept in the coach's own record
// (CO.content). Ember posts nothing anywhere: a piece is words to copy, with one of the coach's tracked links.
// The screens are 08vz-mkcontent.js; the check on an Ember AI draft is the server's own file.
// Every sentence here is a draft for the owner and Cillian to check.
import {
  contentDraftCheck,
  CONTENT_PLATFORMS,
  CONTENT_MAX,
} from '../../../supabase/functions/_shared/content-draft.js';
export { contentDraftCheck, CONTENT_PLATFORMS, CONTENT_MAX };

export const CONTENT_KEEP = 200;
export const CONTENT_STATUS = /** @type {const} */ ([
  ['idea', 'Idea'],
  ['draft', 'Drafted'],
  ['posted', 'Posted'],
]);
export const contentPf = (/** @type {string} */ k) => (CONTENT_PLATFORMS.find(p => p[0] === k) || ['', ''])[1];
export const contentSt = (/** @type {string} */ k) => (CONTENT_STATUS.find(p => p[0] === k) || CONTENT_STATUS[0])[1];
export const CONTENT_WORDS = {
  lead: 'What you plan to post, by week. Write a piece, copy it with one of your links, post it yourself, and mark it posted. Ember posts nothing for you.',
  ai: 'Drafted by Ember AI · not saved',
  aiNote:
    'Ember AI is given what you type here, the words on your page and the words you never use. It is given nothing about a lead or a client.',
  full: 'That is 200 pieces. Delete some you no longer need first.',
  win: 'A client’s own words can start a piece only once they said yes to those words going on your page.',
};

const flat = (/** @type {unknown} */ s, /** @type {number} */ n, keepLines = false) =>
  String(s == null ? '' : s)
    // eslint-disable-next-line no-control-regex
    .replace(keepLines ? /[\u0000-\u0009\u000b-\u001f<>]/g : /[\u0000-\u001f<>]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .slice(0, n);
const isDay = (/** @type {unknown} */ d) =>
  typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(+new Date(d + 'T12:00:00Z'));

/**
 * One piece, cut to what a piece can hold. No reach or likes figure is ever kept.
 * @param {any} p
 * @returns {{ id: string, title: string, pf: string, st: string, d: string, hook: string, cap: string, link: string, at: number } | null}
 */
export function contentPiece(p) {
  if (!p || typeof p !== 'object') return null;
  const title = flat(p.title, CONTENT_MAX.title);
  if (!title) return null;
  return {
    id: flat(p.id, 24).replace(/[^A-Za-z0-9_-]/g, '') || 'p' + Math.random().toString(36).slice(2, 10),
    title,
    pf: CONTENT_PLATFORMS.some(x => x[0] === p.pf) ? p.pf : 'other',
    st: CONTENT_STATUS.some(x => x[0] === p.st) ? p.st : 'idea',
    d: isDay(p.d) ? p.d : '',
    hook: flat(p.hook, CONTENT_MAX.hook),
    cap: flat(p.cap, CONTENT_MAX.caption, true),
    link: flat(p.link, 40).replace(/[^A-Za-z0-9_.-]/g, ''),
    at: Number.isFinite(+p.at) ? +p.at : Date.now(),
  };
}
/** the list as it is kept: clean pieces, the newest 200. @param {unknown} list */
export function contentClean(list) {
  const out = [],
    seen = new Set();
  for (const x of Array.isArray(list) ? list : []) {
    const p = contentPiece(x);
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
  }
  return out.sort((a, b) => b.at - a.at).slice(0, CONTENT_KEEP);
}

/** the Monday of a day's week, as YYYY-MM-DD. @param {string} d */
export function contentMonday(d) {
  const t = new Date(d + 'T12:00:00Z');
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t.toISOString().slice(0, 10);
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/**
 * The plan by week: this week first, then the weeks ahead, then pieces with no day, then the weeks gone by,
 * the newest first. A week with nothing in it is not listed.
 * @param {unknown} list @param {string} today YYYY-MM-DD
 * @returns {Array<{ k: string, name: string, rows: NonNullable<ReturnType<typeof contentPiece>>[] }>}
 */
export function contentWeeks(list, today) {
  const now = contentMonday(today),
    by = new Map();
  for (const p of contentClean(list)) {
    const k = p.d ? contentMonday(p.d) : 'none';
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(p);
  }
  const name = (/** @type {string} */ k) => {
    if (k === 'none') return 'No day yet';
    const diff = Math.round((+new Date(k + 'T12:00:00Z') - +new Date(now + 'T12:00:00Z')) / 6048e5);
    if (diff === 0) return 'This week';
    if (diff === 1) return 'Next week';
    if (diff === -1) return 'Last week';
    return `Week of ${+k.slice(8)} ${MON[+k.slice(5, 7) - 1]}`;
  };
  const keys = [...by.keys()],
    ahead = keys.filter(k => k !== 'none' && k >= now).sort(),
    gone = keys
      .filter(k => k !== 'none' && k < now)
      .sort()
      .reverse();
  return [...ahead, ...(by.has('none') ? ['none'] : []), ...gone].map(k => ({
    k,
    name: name(k),
    rows: by.get(k).sort((a, b) => (a.d || '').localeCompare(b.d || '') || b.at - a.at),
  }));
}

/** what Copy puts on the clipboard: the hook, the caption, and the link on a line of its own.
 *  @param {{ hook?: string, cap?: string }} p @param {string} [url] */
export function contentCopy(p, url) {
  return [p.hook, p.cap, url]
    .map(x => String(x || '').trim())
    .filter(Boolean)
    .join('\n\n');
}

/** the first run's captions, moved into the plan as Ideas, each once.
 *  @param {unknown} captions @param {unknown} have */
export function contentFromCaptions(captions, have) {
  const list = contentClean(have),
    out = [];
  (Array.isArray(captions) ? captions : []).forEach((c, i) => {
    const cap = flat(c, CONTENT_MAX.caption, true),
      id = 'cap' + (i + 1);
    if (!cap || list.some(p => p.id === id)) return;
    const p = contentPiece({
      id,
      title: cap.split(/[.!?\n]/)[0].slice(0, 60) || 'A caption to start from',
      st: 'idea',
      cap,
      at: Date.now() - i,
    });
    if (p) out.push(p);
  });
  return out;
}

/** a piece started from a client's own words, only where their yes stands. No name goes into it.
 *  @param {{ state?: string, words?: string } | null | undefined} r */
export function contentFromWin(r) {
  if (!r || r.state !== 'yes' || !String(r.words || '').trim()) return null;
  return contentPiece({ title: 'A client’s win, in their words', st: 'idea', cap: `“${String(r.words).trim()}”` });
}

/** the piece an Ember AI idea becomes once the coach keeps it. @param {{ title: string, platform: string, hook: string, caption: string }} x */
export const contentFromIdea = x =>
  contentPiece({ title: x.title, pf: x.platform, st: 'idea', hook: x.hook, cap: x.caption });
