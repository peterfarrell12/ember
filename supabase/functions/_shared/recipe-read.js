// Reading a recipe out of a web page's own data. Shared by the `recipe` server function, which fetches a page
// it is given a link to, and by the app, which is sometimes handed the page's data by the phone (sharing from
// Safari on an iPhone) and then has no need to ask the server at all.
//
// Most recipe sites publish the recipe as structured data for search engines (schema.org Recipe). What is read
// from it: the name, how many it serves, the minutes it takes, the ingredients as text, the nutrition per
// serving the site itself gives, and, only when asked for, the method. Never a picture.

const ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
  deg: "°",
  times: "×",
  ndash: "–",
  mdash: "—",
  eacute: "é",
  egrave: "è",
};
/** Plain text from a string that may hold HTML entities and tags. */
export function plain(s, max = 160) {
  return String(s == null ? "" : s)
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, h) =>
      String.fromCodePoint(parseInt(h, 16) || 32),
    )
    .replace(/&#(\d{1,7});/g, (_, d) => String.fromCodePoint(+d || 32))
    .replace(/&([a-z0-9]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? " ")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

const isRecipe = (node) => {
  const t = node && node["@type"];
  return t === "Recipe" || (Array.isArray(t) && t.includes("Recipe"));
};
/** The first schema.org Recipe anywhere in a piece of structured data. */
function findRecipe(node, depth = 0) {
  if (!node || typeof node !== "object" || depth > 6) return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = findRecipe(n, depth + 1);
      if (r) return r;
    }
    return null;
  }
  if (isRecipe(node)) return node;
  return (
    findRecipe(node["@graph"], depth + 1) ||
    findRecipe(node.mainEntity, depth + 1)
  );
}
/** How many it serves, from "4", "Serves 4", "4-6 servings", 4 or ["4", "4 servings"]. Null when it does not say. */
export function servingsFrom(y) {
  for (const v of Array.isArray(y) ? y : [y]) {
    const m = String(v == null ? "" : v).match(/\d+(\.\d+)?/);
    if (m && +m[0] >= 1 && +m[0] <= 100) return Math.round(+m[0]);
  }
  return null;
}

/** Minutes from an ISO 8601 duration ("PT1H30M", "P0DT45M"). Null when it is not one, or is longer than two days. */
export function minutesFrom(d) {
  const m = String(d == null ? "" : d)
    .trim()
    .match(
      /^P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:\d+(?:\.\d+)?S)?)?$/i,
    );
  if (!m) return null;
  const mins = Math.round(
    (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0),
  );
  return mins >= 1 && mins <= 2880 ? mins : null;
}

/** A weight in grams from "23 g", "23", "450 mg" or 23. Null when there is no figure. */
function grams(v) {
  const m = String(v == null ? "" : v)
    .replace(",", ".")
    .match(/(\d+(?:\.\d+)?)\s*(mg|g|grams?)?/i);
  if (!m) return null;
  const n = +m[1] / (/^mg$/i.test(m[2] || "") ? 1000 : 1);
  return n >= 0 && n <= 1000 ? Math.round(n * 10) / 10 : null;
}
/**
 * What the site says a serving comes to: kcal and grams. Only what it gives, and null when it gives no calories.
 * Sodium and salt are left out: sites use the field for either, so it cannot be trusted.
 * @returns {{ k: number, p?: number, c?: number, f?: number, fi?: number, su?: number, sf?: number } | null}
 */
export function nutritionFrom(n) {
  if (!n || typeof n !== "object" || Array.isArray(n)) return null;
  const cal = String(n.calories == null ? "" : n.calories).replace(",", ".");
  const m = cal.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  let k = +m[1];
  if (/kj|kilojoule/i.test(cal) && !/kcal|calorie/i.test(cal)) k = k / 4.184;
  k = Math.round(k);
  if (!(k >= 5 && k <= 5000)) return null;
  const out = { k };
  for (const [key, field] of [
    ["p", "proteinContent"],
    ["c", "carbohydrateContent"],
    ["f", "fatContent"],
    ["fi", "fiberContent"],
    ["su", "sugarContent"],
    ["sf", "saturatedFatContent"],
  ]) {
    const g = grams(n[field]);
    if (g != null && n[field] != null && n[field] !== "") out[key] = g;
  }
  return out;
}

export const MAX_STEPS = 40;
/** The method as short plain steps, from a string, a list of strings, HowToStep or HowToSection. */
export function stepsFrom(x, depth = 0, out = []) {
  if (x == null || depth > 4 || out.length >= MAX_STEPS) return out;
  if (typeof x === "string") {
    // one string holding the whole method: its paragraphs or list items are the steps
    for (const part of x.split(/<\/(?:p|li|div)>|<br\s*\/?>|\n+/i)) {
      const t = plain(part, 700);
      if (t.length > 2 && out.length < MAX_STEPS) out.push(t);
    }
  } else if (Array.isArray(x)) {
    for (const s of x) stepsFrom(s, depth + 1, out);
  } else if (typeof x === "object") {
    if (x.itemListElement) stepsFrom(x.itemListElement, depth + 1, out);
    else if (typeof x.text === "string" || typeof x.name === "string")
      stepsFrom(x.text || x.name, depth + 1, out);
  }
  return out;
}

/**
 * A recipe from one piece of structured data (parsed JSON-LD), or null when there is none in it.
 * @param {unknown} data
 * @param {{ steps?: boolean }} [opts] steps: also read the method
 */
export function recipeFromData(data, opts = {}) {
  const r = findRecipe(data);
  if (!r) return null;
  const ing = r.recipeIngredient || r.ingredients;
  if (!Array.isArray(ing)) return null;
  const ingredients = ing
    .map((i) => plain(i))
    .filter(Boolean)
    .slice(0, 60);
  if (ingredients.length < 2) return null;
  const prep = minutesFrom(r.prepTime),
    cook = minutesFrom(r.cookTime);
  const mins =
    minutesFrom(r.totalTime) ||
    (prep || cook ? (prep || 0) + (cook || 0) : null);
  const nutrition = nutritionFrom(r.nutrition);
  const steps = opts.steps ? stepsFrom(r.recipeInstructions) : [];
  return {
    name: plain(r.name, 80),
    servings: servingsFrom(r.recipeYield),
    ingredients,
    ...(mins ? { mins } : {}),
    ...(nutrition ? { nutrition } : {}),
    ...(steps.length ? { steps } : {}),
  };
}

/**
 * The recipe on a page: its name, servings and ingredients, with the time, the site's own nutrition and (when
 * asked for) the method where the page gives them. Null when the page does not publish one.
 * @param {string} html
 * @param {{ steps?: boolean }} [opts]
 * @returns {{ name: string, servings: number | null, ingredients: string[], mins?: number, nutrition?: object, steps?: string[] } | null}
 */
export function recipeFrom(html, opts = {}) {
  const blocks = html.matchAll(
    /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi,
  );
  for (const b of blocks) {
    let data;
    try {
      data = JSON.parse(
        b[1]
          .replace(/^\s*(<!--|\/\/<!\[CDATA\[|<!\[CDATA\[)/, "")
          .replace(/(-->|\/\/\]\]>|\]\]>)\s*$/, ""),
      );
    } catch (e) {
      continue;
    }
    const r = recipeFromData(data, opts);
    if (r) return r;
  }
  // older pages mark the ingredients up in the HTML itself
  const list = [
    ...html.matchAll(
      /itemprop\s*=\s*["'](?:recipeIngredient|ingredients)["'][^>]*>([\s\S]{1,400}?)<\/(?:li|span|p|div)>/gi,
    ),
  ].map((m) => m[1]);
  if (!list.length) return null;
  const t =
    html.match(/itemprop\s*=\s*["']name["'][^>]*>([\s\S]{1,200}?)<\//i) ||
    html.match(/<title[^>]*>([\s\S]{1,200}?)<\/title>/i);
  const y = html.match(
    /itemprop\s*=\s*["']recipeYield["'][^>]*>([\s\S]{1,80}?)<\//i,
  );
  const ingredients = list
    .map((i) => plain(i))
    .filter(Boolean)
    .slice(0, 60);
  return ingredients.length >= 2
    ? {
        name: plain(t ? t[1] : "", 80),
        servings: servingsFrom(y ? plain(y[1]) : null),
        ingredients,
      }
    : null;
}

export const MAX_PAGE_TEXT = 9000;
/**
 * The words of a page, for a page that publishes no recipe data: the article where there is one, without
 * scripts, styles, menus or footers. Used only so that Ember AI can find the recipe in them.
 * @param {string} html
 * @returns {{ title: string, text: string }}
 */
export function pageText(html) {
  const title = plain(
    (html.match(/<title[^>]*>([\s\S]{1,300}?)<\/title>/i) || [])[1],
    120,
  );
  let body = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(
      /<(head|script|style|noscript|svg|nav|header|footer|form|iframe|aside|template)\b[\s\S]*?<\/\1>/gi,
      " ",
    );
  const main =
    body.match(/<article\b[\s\S]*<\/article>/i) ||
    body.match(/<main\b[\s\S]*<\/main>/i);
  if (main && main[0].length > 600) body = main[0];
  // a line for each block, so that an ingredient list stays a list
  const text = body
    .replace(/<\/(p|li|h[1-6]|div|tr|section|ul|ol)>|<br\s*\/?>/gi, "\n")
    .split("\n")
    .map((l) => plain(l, 600))
    .filter(Boolean)
    .join("\n")
    .slice(0, MAX_PAGE_TEXT);
  return { title, text };
}
