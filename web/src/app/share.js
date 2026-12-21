// @ts-check
// Sharing a recipe into Ember: the rules, with no screen in them. What arrived (a link, some words, the
// page's own data from an iPhone), what a recipe read from a page comes to against what the site says, and
// the method as it is kept. The screens are in 04d-share.js.
import { recipeFromData } from '../../../supabase/functions/_shared/recipe-read.js';

/** The app's own address for something shared into it: ie.ember.app://share */
export const SHARE_URL = 'ie.ember.app://share';

/**
 * The first web address in a piece of shared text. Apps share "Title https://…" or the address alone.
 * @param {unknown} text
 * @returns {string} '' when there is none
 */
export function sharedLink(text) {
  const m = String(text == null ? '' : text).match(/https?:\/\/[^\s<>"']+/i);
  if (!m) return '';
  const link = m[0].replace(/[),.;!?\]]+$/, '');
  try {
    const u = new URL(link);
    return /\./.test(u.hostname) ? link.slice(0, 600) : '';
  } catch (e) {
    return '';
  }
}

const SOCIAL_HOST =
  /^https?:\/\/(www\.|m\.)?(instagram\.com|tiktok\.com|facebook\.com|linkedin\.com|x\.com|twitter\.com)\//i;
/**
 * What was shared, as Ember will treat it: a link to read, or words to find a recipe in.
 * @param {{ url?: unknown, text?: unknown, title?: unknown, ld?: unknown } | null | undefined} got
 * @returns {{ kind: 'link', link: string, ld?: string, said?: string } | { kind: 'text', text: string } | null}
 */
export function shareIn(got) {
  if (!got) return null;
  const link = sharedLink(got.url) || sharedLink(got.text) || sharedLink(got.title);
  if (link)
    return {
      kind: 'link',
      link,
      ...(typeof got.ld === 'string' && got.ld ? { ld: got.ld.slice(0, 200000) } : {}),
      // a person's profile shared from a social app: its words may name them, for Sales (salesin.js)
      ...(SOCIAL_HOST.test(link) && (got.text || got.title)
        ? {
            said: [got.title, got.text]
              .map(x => String(x == null ? '' : x).trim())
              .join(' ')
              .slice(0, 300),
          }
        : {}),
    };
  const text = [got.title, got.text]
    .map(x => String(x == null ? '' : x).trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, 12000);
  // a few words are not a recipe: nothing to read
  return text.length >= 40 ? { kind: 'text', text } : null;
}

/**
 * Something shared to the web app arrives in its address: ?recipe=<link>, or the share target's
 * ?share-url=…&share-text=…&share-title=… (web/public/manifest.webmanifest).
 * @param {string} search location.search
 */
export function shareFromSearch(search) {
  let p;
  try {
    p = new URLSearchParams(search || '');
  } catch (e) {
    return null;
  }
  if (!p.has('recipe') && !p.has('share-url') && !p.has('share-text') && !p.has('share-title')) return null;
  return shareIn({
    url: p.get('recipe') || p.get('share-url') || '',
    text: p.get('share-text') || '',
    title: p.get('share-title') || '',
  });
}
/** The address without what was shared in it, so a reload does not read the recipe again. */
export function searchWithoutShare(search) {
  const p = new URLSearchParams(search || '');
  for (const k of ['recipe', 'share-url', 'share-text', 'share-title']) p.delete(k);
  const s = p.toString();
  return s ? '?' + s : '';
}

/** True when a link that opened the phone app says something was shared to it. */
export const isShareLink = url => typeof url === 'string' && url.startsWith(SHARE_URL);

/**
 * The recipe in the page data an iPhone handed over (the page's ld+json blocks, as a JSON list of strings).
 * @param {string | undefined} ld
 * @param {{ steps?: boolean }} [opts]
 */
export function recipeFromShared(ld, opts = {}) {
  let blocks;
  try {
    blocks = JSON.parse(ld || '[]');
  } catch (e) {
    return null;
  }
  for (const b of Array.isArray(blocks) ? blocks.slice(0, 20) : []) {
    let data;
    try {
      data = typeof b === 'string' ? JSON.parse(b) : b;
    } catch (e) {
      continue;
    }
    const r = recipeFromData(data, opts);
    if (r) return r;
  }
  return null;
}

/** The site's name as shown: the host without www. */
export function siteOf(link) {
  try {
    return new URL(link).hostname.replace(/^www\./, '');
  } catch (e) {
    return '';
  }
}

/**
 * Ember's figure for a serving against the site's own. `far` when they are more than a fifth apart, which is
 * when the screen asks the person to look at the amounts.
 * @param {number} mine kcal a serving as Ember worked it out
 * @param {{ k?: number } | null | undefined} site
 * @returns {{ site: number, diff: number, pct: number, far: boolean } | null} null when the site gives no figure
 */
export function siteGap(mine, site) {
  const k = site && Number(site.k);
  if (!k || !(k > 0) || !(mine > 0)) return null;
  const diff = Math.round(mine - k),
    pct = Math.round((Math.abs(mine - k) / k) * 100);
  return { site: Math.round(k), diff, pct, far: pct > 20 };
}

/**
 * The ingredients most worth a second look when the figures are far apart: the ones carrying the most
 * calories, fats and estimates first. Indexes into the list given.
 * @param {{ k: number, f?: number, g?: number, est?: boolean }[]} items each ingredient's totals in the recipe
 * @param {number} [n]
 */
export function suspects(items, n = 2) {
  const total = items.reduce((s, x) => s + (x.k || 0), 0) || 1;
  return items
    .map((x, i) => {
      const share = (x.k || 0) / total,
        fatty = x.g ? ((x.f || 0) / x.g) * 100 >= 60 : false;
      return { i, score: share * (fatty ? 1.6 : 1) * (x.est ? 1.4 : 1), share };
    })
    .filter(x => x.share >= 0.12)
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .map(x => x.i);
}

/**
 * The method as one text for a person's own recipe: numbered steps, kept to a size a recipe can hold.
 * @param {unknown} steps
 */
export function methodText(steps) {
  const list = (Array.isArray(steps) ? steps : [])
    .map(s =>
      String(s == null ? '' : s)
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
    .slice(0, 40);
  return list
    .map((s, i) => (list.length > 1 ? i + 1 + '. ' : '') + s.replace(/^(step\s*)?\d+[.):]\s*/i, ''))
    .join('\n')
    .slice(0, 6000);
}

/** The ingredient lines numbered, as the recipe_items task takes them. */
export const numberedLines = lines =>
  lines.map((l, i) => i + 1 + '. ' + String(l).replace(/\s+/g, ' ').trim().slice(0, 200)).join('\n');

/* ---------- optional ingredients ----------
   A line a recipe marks optional or "to serve" (rice with a curry, bread with a soup) is kept, under Optional,
   instead of being dropped. An optional ingredient (`opt` on the item) is weighed for one serving, not for the
   whole recipe, and is never in the serving's own figure: the serving says what it comes to with it beside
   that, and whoever logs a serving ticks it in or leaves it out. */

/**
 * The amount of an optional ingredient for one serving when the recipe gives none: the food's own first
 * portion in Ember's food data (boiled basmati rice, 180 g), and only for a food that is in the food data. 0
 * when there is none, which asks for an amount rather than inventing one.
 * @param {{ id?: string, ports?: [string, number][] } | null | undefined} food
 */
export function optPortion(food) {
  if (!food || !food.id) return 0;
  const p = Array.isArray(food.ports) && food.ports[0],
    g = p ? Number(p[1]) : 0;
  return g > 0 && g <= 2000 ? Math.round(g * 10) / 10 : 0;
}

/**
 * An optional line's weight for one serving, from what Ember AI read: the line's own amount shared between the
 * servings when it gives one, else the food's portion.
 * @param {unknown} grams the whole recipe's grams as read, or null
 * @param {number} sv servings the recipe makes
 * @param {{ id?: string, ports?: [string, number][] }} food
 */
export function optGrams(grams, sv, food) {
  const g = Number(grams);
  if (grams != null && grams !== '' && g > 0) return Math.round((g / Math.max(0.25, Number(sv) || 1)) * 10) / 10;
  return optPortion(food);
}

/** An optional part as it is said: "basmati rice" for "Basmati rice, boiled". */
export const optName = n =>
  String(n || '')
    .split(',')[0]
    .trim()
    .toLowerCase();

/** The optional items of a recipe. */
export const optItems = items => (Array.isArray(items) ? items : []).filter(x => x && x.opt);

/**
 * What the optional parts add to one serving, and their names.
 * @param {{ opt?: unknown, n?: string, g?: number, k?: number, p?: number, c?: number, f?: number }[]} items
 */
export function optAdds(items) {
  const t = { k: 0, p: 0, c: 0, f: 0, names: /** @type {string[]} */ ([]) };
  for (const x of optItems(items)) {
    if (!(x.g > 0) || x.k == null) continue;
    t.k += Number(x.k) || 0;
    t.p += Number(x.p) || 0;
    t.c += Number(x.c) || 0;
    t.f += Number(x.f) || 0;
    t.names.push(optName(x.n));
  }
  return t;
}

/**
 * "760 kcal with basmati rice": a serving with every optional part, said after its own figure. '' when there are none.
 * @param {number} base kcal a serving without them
 * @param {Parameters<typeof optAdds>[0]} items
 */
export function withWords(base, items) {
  const a = optAdds(items);
  if (!a.names.length || !(a.k > 0)) return '';
  const what = a.names.length === 1 ? a.names[0] : a.names.length === 2 ? a.names.join(' and ') : 'everything optional';
  return `${Math.round(base + a.k).toLocaleString('en-IE')} kcal with ${what}`;
}

/**
 * Moving an ingredient in or out of Optional keeps what it means: a whole recipe's amount becomes one serving's
 * and back.
 * @param {number} g
 * @param {number} sv
 * @param {boolean} toOpt
 */
export const optMove = (g, sv, toOpt) => {
  const s = Math.max(0.25, Number(sv) || 1);
  return Math.round((toOpt ? g / s : g * s) * 10) / 10;
};
