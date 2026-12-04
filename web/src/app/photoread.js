// @ts-check
// Reading a meal photo ingredient by ingredient: what Ember AI is asked to say about each thing it sees, cleaned
// so that nothing it sends can break the screen, and the plain rules the confirm screen needs. Functions only,
// so they can be tested on their own.
//
// The rules:
// - Every amount from a photo is an estimate, and each one says how it was reached: counted, sized by eye, part
//   of a mix, a trace, or read from a pack. A measured amount (from the phone's depth sensor) is still an estimate.
// - When Ember AI is unsure what something is it gives its second guess, and the person chooses.
// - Raw and cooked are different foods. Where the UK food tables hold both for a food that only takes up water
//   when it is boiled (rice, pasta, pulses), one is converted to the other by their calories, never by a factor
//   made up here.

/** How an amount was reached. */
export const PHOTO_HOW = ['count', 'mound', 'mix', 'trace', 'pack', 'depth'];

/** What the food stands on or in. Depth can only measure what stands on something flat. */
export const PHOTO_ON = ['plate', 'board', 'table', 'bowl', 'pan', 'glass', 'pack', 'hand'];

const str = (/** @type {unknown} */ x, /** @type {number} */ n) => (typeof x === 'string' ? x.trim().slice(0, n) : '');
const fin = (/** @type {unknown} */ x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);

/**
 * Where something is in the photo, as [left, top, right, bottom] in fractions of the picture, or null when what
 * came back is not a usable box.
 * @param {unknown} b
 * @returns {number[] | null}
 */
export function photoBox(b) {
  if (!Array.isArray(b) || b.length !== 4) return null;
  const v = b.map(fin);
  if (v.some(x => x == null)) return null;
  let [l, t, r, d] = /** @type {number[]} */ (v);
  /* some replies count in percent or in thousandths: bring them back to fractions */
  const top = Math.max(l, t, r, d);
  const scale = top > 100 ? 1000 : top > 1.5 ? 100 : 1;
  [l, t, r, d] = [l, t, r, d].map(x => Math.min(1, Math.max(0, x / scale)));
  if (r - l < 0.01 || d - t < 0.01) return null;
  return [l, t, r, d];
}

/**
 * What Ember AI said about one thing in a photo, beyond the food and its grams: cleaned, with anything
 * unexpected dropped.
 * @param {any} it one item of the reply
 * @returns {{ state: '' | 'raw' | 'cooked', how: string, count: number | null, alt: string, box: number[] | null, ml: number | null, on: string, gml: number | null }}
 */
export function photoInfo(it) {
  const o = it && typeof it === 'object' ? it : {};
  const state = o.state === 'raw' || o.state === 'cooked' ? o.state : '';
  let how = PHOTO_HOW.includes(o.how) && o.how !== 'depth' ? o.how : '';
  const c = fin(o.count);
  const count = how === 'count' && c != null && c > 0 && c <= 200 ? Math.round(c * 4) / 4 : null;
  if (how === 'count' && count == null) how = 'mound';
  if (!how) how = o.label || o.packaged ? 'pack' : 'mound';
  const name = str(o.name, 80).toLowerCase();
  const alt = str(o.alt, 80);
  const g = fin(o.gml);
  return {
    state,
    how,
    count,
    alt: alt && alt.toLowerCase() !== name ? alt : '',
    box: photoBox(o.box),
    ml: null,
    on: PHOTO_ON.includes(o.on) ? o.on : '',
    gml: g != null && g >= 0.03 && g <= 2.5 ? g : null,
  };
}

/**
 * The words beside an amount that say how it was reached.
 * @param {{ how: string, count?: number | null, ml?: number | null, eye?: number | null, odd?: boolean, scaled?: boolean, gfrom?: string }} ph
 */
export function howLine(ph) {
  if (!ph) return '';
  if (ph.how === 'depth' && ph.ml)
    return (
      'Measured, ' +
      Math.round(ph.ml) +
      ' ml' +
      (ph.gfrom ? ', weighed by USDA’s cupful' : '') +
      (ph.eye ? '. By eye it looked like ' + Math.round(ph.eye) + ' g' : '')
    );
  if (ph.how === 'count' && ph.count) return ph.count + ' counted';
  if (ph.how === 'pack') return 'From the pack';
  if (ph.how === 'mix')
    return ph.scaled ? 'Part of a mix, by eye, with the picture’s real size known' : 'Part of a mix, by eye';
  if (ph.how === 'trace') return 'A little, by eye';
  if (ph.how === 'yours') return 'Added by you';
  if (ph.how === 'set') return 'Your figure';
  return ph.scaled ? 'By eye, with the picture’s real size known' : 'By eye';
}
/**
 * The sentence that tells Ember AI how big the picture really is, when the phone found out.
 * @param {{ w: number, h: number } | null} size in metres
 */
export function scaleNote(size) {
  if (!size || !(size.w > 0) || !(size.h > 0)) return '';
  const cm = (/** @type {number} */ v) => Math.round(v * 100);
  return (
    ' The phone measured the scale of the first photo: across its middle it shows about ' +
    cm(size.w) +
    ' cm of the surface the food stands on from left to right, and about ' +
    cm(size.h) +
    ' cm from top to bottom. Size every food against that, not against a guess at the plate.'
  );
}
/** The same, with a word when the phone measured this item and the measurement was not used. */
export function howLineFull(/** @type {Parameters<typeof howLine>[0]} */ ph) {
  const s = howLine(ph);
  return ph && ph.odd && ph.how !== 'set' ? s + '. The measurement did not fit, so it was not used' : s;
}

/* Foods that only take up water when boiled, so the dry and the boiled food hold the same calories. Meat and fish
   lose fat and juices as they cook and vegetables lose little, so neither is converted. */
const SOAKS =
  /^(rice|pasta|noodles|couscous|bulgur|quinoa|lentils|beans|chick ?peas|peas, split|barley|oats|porridge)\b/i;
const BOILED = /, (boiled|cooked)( in (un)?salted water)?$/i;
const RAW = /, (raw|dried, raw|dry|uncooked)$/i;

/**
 * For a food from the UK tables, the names its raw or boiled counterpart could be listed under.
 * @param {string} name
 * @returns {{ to: 'raw' | 'cooked', names: string[] } | null}
 */
export function otherState(name) {
  const n = String(name || '').trim();
  if (!SOAKS.test(n)) return null;
  if (BOILED.test(n)) {
    const stem = n.replace(BOILED, '');
    return { to: 'raw', names: [stem + ', raw', stem.replace(/, dried$/i, '') + ', raw'] };
  }
  if (RAW.test(n)) {
    const stem = n.replace(/, (raw|dry|uncooked)$/i, '');
    return {
      to: 'cooked',
      names: [stem + ', boiled in unsalted water', stem + ', boiled', stem + ', dried, boiled in unsalted water'],
    };
  }
  return null;
}

/**
 * The grams of the counterpart that hold the same calories: 180 g of boiled rice at 117 kcal is 60 g of raw
 * rice at 351 kcal. Rounded to the gram; null when either figure is missing.
 * @param {number} grams
 * @param {number} kFrom kcal per 100 g of the food as it is
 * @param {number} kTo kcal per 100 g of its counterpart
 */
export function sameEnergyGrams(grams, kFrom, kTo) {
  if (!(grams > 0) || !(kFrom > 0) || !(kTo > 0)) return null;
  return Math.max(1, Math.round((grams * kFrom) / kTo));
}
