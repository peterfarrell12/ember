// @ts-check
// Recipes from what a person has in (Cillian's feedback P5, December 2026). This module is the rules and
// nothing else: how big a serving to ask Ember AI for, how its reply is read, how a serving sits against what is
// left today, and what would need to be bought. The screens are in 04f-airecipe.js; the check screen they end on
// is the one a recipe from a link uses (04d-share.js), so every figure comes from Ember's food data or is marked
// Estimate, never from Ember AI.
//
// What goes to Ember AI (task fridge_recipe): the person's own words about what they have and fancy, the foods
// they said they do not eat, the meal, how many servings, and two figures to aim at (calories and protein for a
// serving). Nothing else from the diary, and never steps, sleep, recovery or anything a watch sent.

export const AIR_HAVE_MAX = 600; // characters of "what you have"
export const AIR_WANT_MAX = 120;
export const AIR_SERVINGS = [1, 2, 4];
/** a fair share of the day's calories for each meal, when nothing is set */
const SHARE = { b: 0.3, l: 0.35, d: 0.4, s: 0.12 };
const n0 = x => (Number.isFinite(+x) && +x > 0 ? +x : 0);

/**
 * What one serving is aimed at: a fair share of the day for the meal, never more than is left today. Protein
 * aims at about a third of the calories, never more than is left of the day's protein, within sensible bounds.
 * @param {{ k: number, p: number }} left what is left today
 * @param {number} target the day's calories
 * @param {string} meal b, l, d or s
 * @returns {{ k: number, p: number, none: boolean, capped: boolean }} none: today's calories are used up
 */
export function airBudget(left, target, meal) {
  const want = n0(target) * (SHARE[meal] || 0.35),
    l = n0(left && left.k),
    k = Math.max(150, Math.round(Math.min(l || 150, want || 500) / 10) * 10),
    pl = n0(left && left.p),
    p = Math.max(
      meal === 's' ? 5 : 10,
      Math.min(pl || 60, 60, Math.round((k * (meal === 's' ? 0.2 : 0.3)) / 4 / 5) * 5),
    );
  return { k, p, none: l < 150, capped: !!want && want > l + 5 };
}

/**
 * Ember AI's reply, read safely. Every ingredient is a line with whether the person said they have it; anything
 * else in the reply is dropped. A reply that names no ingredients, or says it found nothing, is { found: false }.
 * @param {any} r
 * @returns {{ found: true, name: string, why: string, servings: number, mins: number, lines: string[], have: boolean[], steps: string[] } | { found: false, why: string }}
 */
export function fridgeIn(r) {
  const why = String((r && r.why) || '')
    .trim()
    .slice(0, 200);
  if (!r || typeof r !== 'object' || r.found === false) return { found: false, why };
  const ing = (Array.isArray(r.ingredients) ? r.ingredients : [])
    .map(x =>
      typeof x === 'string'
        ? { line: x, have: true }
        : { line: String((x && x.line) || ''), have: !(x && (x.have === false || x.have === 'false')) },
    )
    .map(x => ({ line: x.line.trim().slice(0, 200), have: x.have }))
    .filter(x => x.line)
    .slice(0, 30);
  if (ing.length < 2) return { found: false, why };
  const sv = Math.round(n0(r.servings));
  return {
    found: true,
    name: String(r.name || '')
      .trim()
      .slice(0, 60),
    why,
    servings: sv >= 1 && sv <= 12 ? sv : 1,
    mins: n0(r.minutes) <= 600 ? Math.round(n0(r.minutes)) : 0,
    lines: ing.map(x => x.line),
    have: ing.map(x => x.have),
    steps: (Array.isArray(r.steps) ? r.steps : [])
      .map(x => String(x || '').trim())
      .filter(Boolean)
      .slice(0, 15)
      .map(x => x.slice(0, 300)),
  };
}

/**
 * How a serving sits against what it was aimed at and what is left today.
 * @param {number} k a serving's calories, from the food data
 * @param {{ k: number }} bud what it was aimed at
 * @param {number} left calories left today
 * @returns {{ state: 'fits' | 'over' | 'over_day', by: number, after: number }} by: kcal over; after: what today has left once eaten
 */
export function airFit(k, bud, left) {
  const after = Math.round(n0(left) - n0(k));
  if (k > n0(left) + 25) return { state: 'over_day', by: Math.round(k - n0(left)), after };
  const over = Math.round(k - bud.k);
  if (over > Math.max(40, bud.k * 0.12)) return { state: 'over', by: over, after };
  return { state: 'fits', by: 0, after: Math.max(0, after) };
}

/**
 * What would need buying, for a shopping list: the matched foods from lines the person did not say they have,
 * by weight for the whole recipe, and lines left unmatched by their words.
 * @param {{ food: { n: string }, g: number, line: number, opt?: boolean }[]} items the matched ingredients
 * @param {boolean[]} have by line
 * @param {string[]} lines the recipe's lines
 * @returns {{ n: string, g?: number }[]}
 */
export function airNeed(items, have, lines) {
  /** @type {{ n: string, g?: number }[]} */
  const out = [];
  const seen = new Set();
  for (const it of items) {
    if (it.line < 0 || have[it.line] !== false || !(it.g > 0)) continue;
    seen.add(it.line);
    out.push({ n: it.food.n, g: Math.round(it.g) });
  }
  lines.forEach((l, i) => {
    if (have[i] === false && !seen.has(i) && !items.some(it => it.line === i)) out.push({ n: l });
  });
  return out;
}
