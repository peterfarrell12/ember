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

/**
 * What was shared, as Ember will treat it: a link to read, or words to find a recipe in.
 * @param {{ url?: unknown, text?: unknown, title?: unknown, ld?: unknown } | null | undefined} got
 * @returns {{ kind: 'link', link: string, ld?: string } | { kind: 'text', text: string } | null}
 */
export function shareIn(got) {
  if (!got) return null;
  const link = sharedLink(got.url) || sharedLink(got.text) || sharedLink(got.title);
  if (link)
    return { kind: 'link', link, ...(typeof got.ld === 'string' && got.ld ? { ld: got.ld.slice(0, 200000) } : {}) };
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
