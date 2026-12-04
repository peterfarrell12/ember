// @ts-check
// Grams per millilitre for foods that sit as a heap, from USDA's own measures: what a cupful of the food weighs
// (density-data.js, written from data/densities.txt). Used to turn a volume the phone measured into grams. A
// cupful has the same air between the grains or pieces as a heap on a plate, which is why only such foods are
// listed; a solid piece, and any food not listed, keeps Ember AI's own estimate, and the amount stays an estimate
// either way.
import { DENSITY_ROWS } from './density-data.js';

/** @type {{ re: RegExp, gml: number, from: string }[] | null} */
let rows = null;

/**
 * The published weight of a millilitre of this food as it lies in a heap, or null when none is listed.
 * @param {string} name the food's name in the lists, such as "Rice, white, basmati, boiled"
 * @returns {{ gml: number, from: string } | null}
 */
export function densityFor(name) {
  if (!rows)
    rows = DENSITY_ROWS.map(r => ({ re: new RegExp(r[0]), gml: r[1], from: r[2] + ', ' + r[3] + ' ' + r[4] + ' g' }));
  const s = String(name || '')
    .toLowerCase()
    .trim();
  if (!s) return null;
  for (const r of rows) if (r.re.test(s)) return { gml: r.gml, from: r.from };
  return null;
}
