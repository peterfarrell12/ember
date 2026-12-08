// The `product` server function: the shared product database behind a barcode scan.
//
// It does three things, each for a signed-in person:
//
//   { barcode }  look a barcode up when it is in none of the lists shipped with the app. Order: the products
//                already saved here (free and instant), then Open Food Facts, the open database the bundled
//                lists were built from. Whatever comes back, found or not, is saved, so each barcode costs
//                one outside request for everyone.
//   { add }      a product nobody knew, typed from its label by the person who scanned it (owner's request,
//                3 December 2026: "when anyone scans a barcode, it is added to the database"). It is kept
//                for everyone, marked as a person's entry and never as a checked label, and without who
//                added it. Once a month Open Food Facts is asked again, and its entry takes over if it has one.
//   A person's entry that three different people report as wrong is hidden (products.hidden, set by the
//   database as reports arrive): it is no longer given to a scan, and the device copies drop it.
//   { since }    the saved products that changed after a time, so the app can keep a copy and search it on
//                the device. What a person types is never sent here.
//
// No Claude involved, so no cost.
//
// Open Food Facts asks apps to identify themselves and to stay under 15 product reads a minute from
// one address; saving every answer is what keeps a busy day inside that.

export const OFF_AGENT = 'Ember/0.1 (https://ember.peterfarrell2712.workers.dev)';
const RECHECK_MISS_DAYS = 7; // a barcode that was not found is asked for again after this long
const RECHECK_USER_DAYS = 30; // a product a person typed in is checked against Open Food Facts again after this long
const FIELDS = 'code,product_name,brands,nutriments,serving_quantity,product_quantity';
const num = x =>
  typeof x === 'number' && isFinite(x) && x >= 0
    ? x
    : typeof x === 'string' && x.trim() !== '' && isFinite(Number(x)) && Number(x) >= 0
      ? Number(x)
      : null;

/** Barcodes are 8 to 14 digits. Anything else is refused before any lookup. */
export const cleanCode = code => {
  const c = String(code || '').replace(/\D/g, '');
  return c.length >= 8 && c.length <= 14 ? c : '';
};

/**
 * Turn an Open Food Facts product into the app's per-100 figures, or null when it lacks the basics
 * (a name and energy, protein, carbohydrate and fat per 100) or the figures cannot be right.
 * The same sanity rule the bundled lists were built with: calories must roughly agree with the macros.
 */
/* A product's name as it should read in a diary. Open Food Facts names are typed by volunteers: many are in
   capitals, repeat the brand that is shown beside them, or carry stray spaces. Only the lettering changes:
   a name is never translated, shortened to nothing or guessed at. */
export function tidyName(name, brand) {
  let n = String(name || '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.])/g, '$1')
    .replace(/[\s,.\-]+$/, '')
    .trim();
  const b = String(brand || '').trim();
  // "Tesco Tesco Greek Style Yogurt", or the brand in front when it is shown beside the name anyway
  if (b && n.length > b.length + 2 && n.toLowerCase().startsWith(b.toLowerCase() + ' ')) {
    const rest = n.slice(b.length + 1).replace(/^[\s,\-:]+/, '');
    if (rest.length >= 3) n = rest;
  }
  const letters = n.replace(/[^A-Za-z]/g, '');
  // all capitals (or none) reads as shouting in a list: one capital at the start
  if (letters.length >= 4 && (letters === letters.toUpperCase() || letters === letters.toLowerCase()))
    n = n
      .split(' ')
      .map(w => (/\d/.test(w) ? w : w.toLowerCase())) // 7UP, 60G: left as typed
      .join(' ');
  return n.charAt(0).toUpperCase() + n.slice(1);
}

export function fromOpenFoodFacts(p) {
  if (!p || typeof p !== 'object') return null;
  const n = p.nutriments || {};
  let kcal = num(n['energy-kcal_100g']);
  if (kcal === null && num(n['energy-kj_100g']) !== null) kcal = Math.round(num(n['energy-kj_100g']) / 4.184);
  const pr = num(n.proteins_100g),
    c = num(n.carbohydrates_100g),
    f = num(n.fat_100g);
  const name = String(p.product_name || '').trim();
  if (!name || kcal === null || pr === null || c === null || f === null) return null;
  if (kcal > 900 || pr > 100 || c > 100 || f > 100 || pr + c + f > 105) return null;
  const macros = 4 * pr + 4 * c + 9 * f;
  if (
    macros > kcal * 1.25 + 25 ||
    (kcal > 50 && macros < kcal * 0.5 && !/beer|wine|cider|stout|lager|spirit|vodka|whisk|gin\b/i.test(name))
  )
    return null;
  const serving = num(p.serving_quantity),
    pack = num(p.product_quantity);
  const brand = String(p.brands || '')
    .split(',')
    .pop()
    .trim()
    .slice(0, 40);
  return {
    found: true,
    name: tidyName(name, brand).slice(0, 80),
    brand,
    kcal,
    p: pr,
    c,
    f,
    sf: num(n['saturated-fat_100g']),
    su: num(n.sugars_100g),
    fi: num(n.fiber_100g),
    salt: num(n.salt_100g),
    serving_g: serving && serving <= 2000 ? serving : null,
    pack_g: pack && pack <= 5000 ? pack : null,
  };
}

const fail = (status, code, message) => ({
  status,
  body: { error: { code, message } },
});

export const ADDS_A_DAY = 30; // products one person may add in a day
export const LIST_MAX = 500; // products sent in one answer to { since }

/**
 * A product a person typed from its label, cleaned: per-100 figures, or null when it lacks a name, energy
 * or the three macros, or when its calories cannot be squared with them (the rule Open Food Facts rows pass).
 */
export function fromLabel(a) {
  if (!a || typeof a !== 'object') return null;
  const name = String(a.name || '')
    .replace(/\s+/g, ' ')
    .trim();
  const kcal = num(a.kcal),
    pr = num(a.p),
    c = num(a.c),
    f = num(a.f);
  if (name.length < 2 || kcal === null || pr === null || c === null || f === null) return null;
  if (kcal > 900 || pr > 100 || c > 100 || f > 100 || pr + c + f > 105) return null;
  const macros = 4 * pr + 4 * c + 9 * f;
  if (
    macros > kcal * 1.25 + 25 ||
    (kcal > 50 && macros < kcal * 0.5 && !/beer|wine|cider|stout|lager|spirit|vodka|whisk|gin\b/i.test(name))
  )
    return null;
  const opt = (x, max) => (num(x) !== null && num(x) <= max ? Math.round(num(x) * 100) / 100 : null);
  const r1 = x => Math.round(x * 10) / 10;
  return {
    found: true,
    name: name.slice(0, 80),
    brand: String(a.brand || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40),
    kcal: Math.round(kcal),
    p: r1(pr),
    c: r1(c),
    f: r1(f),
    sf: opt(a.sf, 100),
    su: opt(a.su, 100),
    fi: opt(a.fi, 100),
    salt: opt(a.salt, 100),
    serving_g: opt(a.serving_g, 2000) || null,
    pack_g: opt(a.pack_g, 5000) || null,
  };
}
/**
 * @param {{ whoIs: Function, products: { byBarcode: Function, put: Function, since?: Function, addsToday?: Function }, fetch: typeof fetch, now?: () => Date }} deps
 */
export function createHandler({ whoIs, products, fetch: send, now = () => new Date() }) {
  /* A product typed from its label. It never replaces what Open Food Facts gave, nor another person's entry:
     the first stands. Who added it is not kept with it; only how many each person added today is counted. */
  async function add(user, body) {
    const code = cleanCode(body.barcode);
    if (!code) return fail(400, 'bad_request', 'Not a barcode.');
    const product = fromLabel(body);
    if (!product) return fail(400, 'bad_label', 'Those figures cannot be right for a label.');
    const saved = await products.byBarcode(code).catch(() => null);
    // one that several people reported and was hidden gives way to the next person's label
    if (saved && saved.found && !saved.hidden) return { status: 200, body: { saved: 'kept', barcode: code } };
    const n = products.addsToday ? await products.addsToday(user.id).catch(() => 0) : 0;
    if (n > ADDS_A_DAY) return fail(429, 'too_many', 'That is enough new products for one day.');
    await products.put({ barcode: code, source: 'user', ...product });
    return { status: 200, body: { saved: 'added', barcode: code } };
  }

  /* The saved products changed after a time, oldest first, so the app can page through them. */
  async function list(body) {
    const t = new Date(body.since || 0);
    const from = isNaN(t.getTime()) ? new Date(0) : t;
    const rows = products.since ? await products.since(from.toISOString(), LIST_MAX).catch(() => []) : [];
    return {
      status: 200,
      body: {
        products: rows,
        more: rows.length >= LIST_MAX,
      },
    };
  }

  return async function handle({ token, body }) {
    const user = token ? await whoIs(token) : null;
    if (!user) return fail(401, 'session_expired', 'Sign in again.');
    if (body && body.add && typeof body.add === 'object') return add(user, body.add);
    if (body && 'since' in body) return list(body);
    const code = cleanCode(body && body.barcode);
    if (!code) return fail(400, 'bad_request', 'Not a barcode.');
    const reply = product => ({
      status: 200,
      body: product ? { ...product, barcode: code } : { found: false, barcode: code },
    });
    const saved = await products.byBarcode(code).catch(() => null);
    const age = saved ? now() - new Date(saved.checked_at) : 0;
    // a person's entry is good for a month, then Open Food Facts is asked again in case it now has the product
    // a person's entry that three people said was wrong is hidden (the database counts the reports): the scan is
    // answered as if nobody knew the product, after one more look at Open Food Facts
    const hidden = !!(saved && saved.found && saved.hidden);
    const stale = saved && saved.found && saved.source === 'user' && (hidden || age > RECHECK_USER_DAYS * 864e5);
    const known = () => {
      if (hidden) return reply(null);
      const { checked_at, hidden: h, ...product } = saved;
      return reply(product);
    };
    if (saved && !stale && (saved.found || age < RECHECK_MISS_DAYS * 864e5)) return saved.found ? known() : reply(null);
    let res;
    try {
      res = await send(`https://world.openfoodfacts.org/api/v2/product/${code}?fields=${FIELDS}`, {
        headers: { 'User-Agent': OFF_AGENT, Accept: 'application/json' },
      });
    } catch (e) {
      if (stale) return known();
      return fail(502, 'upstream_error', 'The product database could not be reached.');
    }
    // 429 and 5xx mean "not now": say so and save nothing, so it is tried again next time
    if (res.status === 429 || res.status >= 500)
      return stale ? known() : fail(502, 'upstream_error', 'The product database is busy.');
    const data = await res.json().catch(() => null);
    const product = data && data.status === 1 ? fromOpenFoodFacts(data.product) : null;
    if (stale && !product) {
      // still only the person's entry: keep it, and do not ask again for another month
      // (a hidden one is left as it is, so it stays hidden and is asked about again at the next scan)
      if (hidden) return known();
      const { checked_at, hidden: h, ...keep } = saved;
      await products.put({ ...keep, barcode: code }).catch(() => {});
      return known();
    }
    await products
      .put({
        barcode: code,
        found: !!product,
        source: 'openfoodfacts',
        ...(product || {}),
      })
      .catch(() => {});
    return reply(product ? { ...product, source: 'openfoodfacts' } : null);
  };
}
