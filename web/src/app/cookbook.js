// @ts-check
// The cookbook and the shopping list: the rules and nothing else (owner's approval, 8 December 2026, of
// "Cillian's first feedback: the plan for coach and client", pieces P4 and P7).
//
// A recipe in the cookbook is either the person's own (S.recipes) or one their coach sent them (a library item
// of kind 'recipe'). Both are read as one shape, a Card:
//   { key, n, ml: meals ('b','l','d','s'), mins, tags: string[], per: { k, p, c, f } | null, ings: string[] }
//
// The rules it keeps:
//  - High protein, high carb and under 500 kcal are worked out from a serving's own figures, never tagged by
//    hand, and a recipe with no figures is never any of them. High protein is the EU's own line for that claim
//    (at least a fifth of the calories from protein), the same line the food search's chip uses.
//  - Diet and cuisine are tags the person or the coach chose. Nothing here guesses them from the ingredients.
//  - What a recipe is made with ("With eggs") is read from the ingredients' own names, and nothing looser.
//  - The shopping list is the person's own: nothing in it is sent to a coach or to Ember AI.

/** the meals a recipe can be for, in the diary's order */
export const COOK_MEALS = ['b', 'l', 'd', 's'];
/** diets, chosen by whoever wrote the recipe */
export const COOK_DIETS = ['Vegetarian', 'Vegan', 'Keto', 'Low carb'];
/** cuisines, chosen by whoever wrote the recipe */
export const COOK_CUISINES = ['Irish', 'Mediterranean', 'Italian', 'Asian', 'Indian', 'Mexican', 'Middle Eastern'];
/** worked out from a serving's figures or the time it takes */
export const COOK_FACTS = [
  ['hp', 'High protein'],
  ['hc', 'High carb'],
  ['u5', 'Under 500 kcal'],
  ['m15', '15 minutes or less'],
  ['m30', '30 minutes or less'],
];
/** what a recipe is made with, read from its ingredients' names */
/** @type {[string, RegExp][]} */
export const COOK_WITH = [
  ['Eggs', /\beggs?\b/i],
  ['Chicken', /\bchicken\b/i],
  ['Beef', /\b(beef|steak)\b/i],
  ['Turkey', /\bturkey\b/i],
  ['Pork', /\b(pork|bacon|ham|(?<!turkey )rashers?|(?<!(?:chicken|turkey|veggie|vegetarian) )sausages?)\b/i],
  ['Fish', /\b(fish|salmon|tuna|cod|haddock|hake|mackerel|prawns?|shrimp|sea ?bass|trout|pollock)\b/i],
  ['Tofu', /\b(tofu|tempeh)\b/i],
  ['Beans and lentils', /\b(beans?|lentils?|chickpeas?)\b/i],
  ['Oats', /\b(oats|oat|porridge)\b/i],
];

/** a coach's tag that names a meal */
const MEAL_TAG = { Breakfast: 'b', Lunch: 'l', Dinner: 'd', Snack: 's', Snacks: 's' };

const n0 = (/** @type {any} */ v) => (typeof v === 'number' && isFinite(v) ? v : +v || 0);

/**
 * What a serving's figures say: high protein, high carb, under 500 kcal.
 * @param {{ k: number, p: number, c: number } | null | undefined} per a serving
 */
export function servingFacts(per) {
  const k = per ? n0(per.k) : 0;
  if (!per || !(k > 0)) return { hp: false, hc: false, u5: false };
  return { hp: (n0(per.p) * 4) / k >= 0.2, hc: (n0(per.c) * 4) / k >= 0.5, u5: k < 500 };
}

/**
 * The meals a recipe is for: those its writer chose, else (a coach's) its meal tags, else the meals the person
 * has logged it at.
 * @param {{ ml?: string[], tags?: string[] }} r
 * @param {string[]} [loggedAt] meals it was logged at, most used first
 */
export function recipeMeals(r, loggedAt = []) {
  const own = (r.ml || []).filter(m => COOK_MEALS.includes(m));
  if (own.length) return own;
  const tagged = [
    ...new Set((r.tags || []).map(t => MEAL_TAG[/** @type {keyof typeof MEAL_TAG} */ (t)]).filter(Boolean)),
  ];
  if (tagged.length) return tagged;
  return loggedAt.filter(m => COOK_MEALS.includes(m));
}

/**
 * What a recipe is made with, from its ingredients' names.
 * @param {string[]} ings
 */
export function madeWith(ings) {
  const all = (ings || []).join(' · ');
  return COOK_WITH.filter(([, re]) => re.test(all)).map(([n]) => n);
}

/**
 * The filters a cookbook can show: only those that would leave something to see.
 * @param {any[]} cards
 */
export function cookFilters(cards) {
  const has = (/** @type {(c: any) => boolean} */ f) => cards.some(f);
  const out = [];
  for (const [id, l] of COOK_FACTS)
    if (has(c => cookMatch(c, { f: [id] })))
      out.push({ id, l, g: id === 'm15' || id === 'm30' ? 'Time to make' : 'From the figures' });
  for (const t of COOK_DIETS) if (has(c => (c.tags || []).includes(t))) out.push({ id: 't:' + t, l: t, g: 'Diet' });
  for (const t of COOK_CUISINES)
    if (has(c => (c.tags || []).includes(t))) out.push({ id: 't:' + t, l: t, g: 'Cuisine' });
  for (const [t] of COOK_WITH)
    if (has(c => madeWith(c.ings).includes(t)))
      out.push({ id: 'w:' + t, l: 'With ' + t.toLowerCase(), g: 'Made with' });
  return out;
}

/**
 * Whether a card passes the cookbook's search, meal tab and filters. Every filter chosen must hold.
 * @param {any} c a card
 * @param {{ q?: string, m?: string, f?: string[] }} st
 */
export function cookMatch(c, st) {
  if (st.m && !(c.ml || []).includes(st.m)) return false;
  const q = String(st.q || '')
    .trim()
    .toLowerCase();
  if (q) {
    const hay = [c.n, ...(c.tags || []), ...(c.ings || [])].join(' · ').toLowerCase();
    if (!q.split(/\s+/).every(w => hay.includes(w.replace(/s$/, '')))) return false;
  }
  const facts = servingFacts(c.per);
  for (const id of st.f || []) {
    if (id === 'hp' || id === 'hc' || id === 'u5') {
      if (!facts[id]) return false;
    } else if (id === 'm15' || id === 'm30') {
      if (!(n0(c.mins) > 0 && n0(c.mins) <= (id === 'm15' ? 15 : 30))) return false;
    } else if (id.startsWith('t:')) {
      if (!(c.tags || []).includes(id.slice(2))) return false;
    } else if (id.startsWith('w:')) {
      if (!madeWith(c.ings).includes(id.slice(2))) return false;
    }
  }
  return true;
}

/* ================= the shopping list ================= */

/** the aisles, in the order a shop is usually walked */
export const AISLES = [
  ['veg', 'Fruit and veg'],
  ['meat', 'Meat and fish'],
  ['dairy', 'Dairy and eggs'],
  ['bakery', 'Bread and bakery'],
  ['cupboard', 'Cupboard'],
  ['frozen', 'Frozen'],
  ['drinks', 'Drinks'],
  ['other', 'Everything else'],
];
/** a group of the core foods to its aisle */
const GROUP_AISLE = {
  meat: 'meat',
  fish: 'meat',
  egg: 'dairy',
  veg: 'veg',
  fruit: 'veg',
  potato: 'veg',
  bread: 'bakery',
  grain: 'cupboard',
  pasta: 'cupboard',
  pulse: 'cupboard',
  nut: 'cupboard',
  oil: 'cupboard',
  snack: 'cupboard',
};
/** by the words of the name, first match wins: the order matters ("chicken stock" is cupboard, not meat) */
const AISLE_WORDS = [
  ['frozen', /\bfrozen\b/i],
  [
    'cupboard',
    /\b(stock|cubes?|gravy|tinned|canned|tin of|jar|sauce|ketchup|mayo|mayonnaise|mustard|vinegar|honey|jam|syrup|spices?|paprika|cumin|curry powder|chilli flakes|oregano|cinnamon|salt|black pepper|ground pepper|peppercorns|dried herbs|mixed herbs|coconut milk|peanut butter|almond butter)\b/i,
  ],
  ['drinks', /\b(water|juice|cola|coffee|tea bags?|tea|lager|beer|wine|squash)\b/i],
  [
    'meat',
    /\b(chicken|beef|steak|mince|pork|bacon|ham|rashers?|sausages?|turkey|lamb|salmon|tuna|cod|haddock|hake|mackerel|prawns?|fish|trout|chorizo|duck)\b/i,
  ],
  [
    'dairy',
    /\b(milk|yoghurt|yogurt|cheese|cheddar|feta|mozzarella|parmesan|butter|cream|eggs?|skyr|quark|kefir|cr[eè]me fra[iî]che)\b/i,
  ],
  ['bakery', /\b(bread|wraps?|tortillas?|bagels?|rolls?|pittas?|naan|baps?|brioche|sourdough|crumpets?|muffins?)\b/i],
  [
    'veg',
    /\b(apples?|bananas?|berries|blueberries|strawberries|raspberries|oranges?|lemons?|limes?|grapes?|pears?|mango|pineapple|kiwi|melon|avocados?|tomato(es)?|onions?|garlic|peppers?|spinach|kale|lettuce|rocket|cucumber|carrots?|broccoli|cauliflower|courgettes?|mushrooms?|potato(es)?|sweet potato|parsnips?|celery|leeks?|cabbage|peas|green beans|sweetcorn|corn|ginger|chillies|chilli|fresh herbs|coriander|parsley|basil|mint|spring onions?|beetroot|asparagus|aubergine|squash)\b/i,
  ],
  [
    'cupboard',
    /\b(rice|pasta|spaghetti|noodles|oats|porridge|flour|sugar|oil|olive oil|lentils|chickpeas|beans|quinoa|couscous|cereal|granola|nuts?|almonds|peanut butter|seeds|protein powder|whey|chocolate|crisps|crackers|rice cakes)\b/i,
  ],
];

/**
 * The aisle an item goes in.
 * @param {string} name
 * @param {string} [group] the core food group, where the item came from one
 */
export function aisleOf(name, group) {
  if (group && GROUP_AISLE[/** @type {keyof typeof GROUP_AISLE} */ (group)])
    return GROUP_AISLE[/** @type {keyof typeof GROUP_AISLE} */ (group)];
  for (const [a, re] of AISLE_WORDS) if (/** @type {RegExp} */ (re).test(name || '')) return /** @type {string} */ (a);
  return 'other';
}

/** a name as the list compares it: "Red peppers" and "red pepper" are one item */
export const shopKey = (/** @type {string} */ n) =>
  String(n || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/(es|s)$/, '');

export const SHOP_MAX = 200;

/**
 * Items added to the list. An item already on it and not yet ticked takes the new amount on top of its own
 * (grams to grams, a measure written out beside the rest); a ticked one comes back unticked with the new amount.
 * @param {any[]} list the list as it is: [{ id, n, g?, u?: string[], a, t?, from: string[] }]
 * @param {(string | { n: string, g?: number, u?: string, a?: string })[]} add
 * @param {string} from what they came from
 * @param {() => string} newId
 * @returns {{ list: any[], n: number }} the new list and how many lines were added or changed
 */
export function shopMerge(list, add, from, newId) {
  const out = (list || []).map(x => ({ ...x, u: (x.u || []).slice(), from: (x.from || []).slice() }));
  let n = 0;
  for (const raw of add || []) {
    const it = typeof raw === 'string' ? { n: raw } : raw;
    const name = String((it && it.n) || '')
      .trim()
      .slice(0, 80);
    if (!name) continue;
    const g = Math.max(0, Math.round(n0(it.g))),
      u = String(it.u || '')
        .trim()
        .slice(0, 30);
    let line = out.find(x => shopKey(x.n) === shopKey(name));
    if (line && line.t) {
      // ticked already: bought for something else, so this is a new need
      line.t = false;
      line.g = 0;
      line.u = [];
      line.from = [];
    }
    if (!line) {
      if (out.length >= SHOP_MAX) break;
      line = { id: newId(), n: name, g: 0, u: [], a: it.a || aisleOf(name), from: [] };
      out.push(line);
    }
    if (g) line.g = (line.g || 0) + g;
    else if (u && !line.u.includes(u)) line.u.push(u);
    if (from && !line.from.includes(from)) line.from = line.from.concat(from).slice(-4);
    n++;
  }
  return { list: out, n };
}

/** an amount as the list shows it: grams to the nearest 5 (kilos from 1,000), and measures as written */
export function shopAmount(/** @type {any} */ x) {
  const g = n0(x.g),
    gs = g
      ? g >= 1000
        ? (Math.round(g / 100) / 10).toString() + ' kg'
        : Math.max(5, Math.round(g / 5) * 5) + ' g'
      : '';
  return [gs, ...(x.u || [])].filter(Boolean).join(' + ');
}

/** the list as plain text, by aisle, for copying into a message or a notes app */
export function shopText(/** @type {any[]} */ list) {
  const left = (list || []).filter(x => !x.t);
  return AISLES.map(([a, l]) => {
    const xs = left.filter(x => (x.a || 'other') === a);
    return xs.length ? [l, ...xs.map(x => '- ' + x.n + (shopAmount(x) ? ', ' + shopAmount(x) : ''))].join('\n') : '';
  })
    .filter(Boolean)
    .join('\n\n');
}
