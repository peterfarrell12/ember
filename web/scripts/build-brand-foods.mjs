// Builds the two branded food lists (web/data/foods-brands.json and foods-brands-more.json) from Open Food
// Facts' full export, choosing products by where they are sold: Ireland and the UK first (owner's approval,
// 16 December 2026, of "More Irish and UK foods: the plan": https://claude.ai/artifact/4vrbH3cfFXAYhCtwR2K7YR).
//
//   curl -sL https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz | gunzip \
//     | node web/scripts/build-brand-foods.mjs
//   node web/scripts/build-brand-foods.mjs path/to/en.openfoodfacts.org.products.csv
//
// The export is about 1 GB compressed, so it is read as a stream and never kept. The "Food lists" workflow
// (.github/workflows/food-lists.yml) runs this on GitHub and puts the result on a branch to review.
//
// The rules:
//   - Every figure is the label's as Open Food Facts holds it, per 100 g or 100 ml. Nothing is typed in or
//     worked out, and a figure the product does not give is left unknown.
//   - A product is kept only if it passes the checks a scanned barcode passes (`fromOpenFoodFacts` in the
//     `product` server function): a name, energy, protein, carbohydrate and fat, with the energy agreeing
//     with the macros. Its name is tidied the same way.
//   - "Sold in Ireland" and "sold in the UK" are Open Food Facts' own countries tags. Only a product with no
//     country at all is placed by its barcode (539 is Irish-registered, 50 is the UK range).
//   - One row a barcode. The same product entered twice under the same name, brand, figures and pack is one row.
//   - A country tag alone is not always believed (see `soldIn`), and a product sold only in the UK that nobody
//     has scanned is kept only when it is a shop's own, which holds the download near what it was.
//   - Most products sold only elsewhere are left out; the most scanned of them are kept for holidays and
//     imported food. A product left out is still found by scanning its barcode.
//
// A row: [name, brand, kcal, protein, carbs, fat, fibre, sugars, saturates, salt, serving g, pack g,
//         barcode, scans, sold]. Sugars, saturates and salt are -1 when unknown. `sold` is 1 for Ireland,
//         2 for the UK, 3 for both and 0 for elsewhere.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanCode, fromOpenFoodFacts } from '../../supabase/functions/product/handler.js';

export const SOLD_IE = 1;
export const SOLD_UK = 2;
export const DEFAULTS = { first: 45000, local: 160000, world: 10000 };
const WORLD_MIN = 3; // a product sold only elsewhere needs this many scans to be in the running

const plain = s =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/* The shops whose own-brand food people search for by the shop's name. Each is written many ways by the
   volunteers who type products in; these are folded to one spelling so "tesco" finds them all. A sub-brand
   keeps its name with the shop in front ("Lidl Milbona"), since that is how people look for it. */
export const RETAILERS = [
  ['Tesco', ['tesco', 'tesco ireland', 'tesco stores', 'tesco stores ltd']],
  ['Dunnes Stores', ['dunnes stores', 'dunnes', 'dunnes store']],
  ['SuperValu', ['supervalu', 'super valu', 'supervalue']],
  ['Centra', ['centra']],
  ['Spar', ['spar']],
  ['Aldi', ['aldi', 'aldi stores', 'aldi ireland', 'aldi uk']],
  ['Lidl', ['lidl', 'lidl ireland', 'lidl uk', 'lidl gb']],
  ["Sainsbury's", ['sainsbury s', 'sainsburys', 'sainsbury', 'by sainsbury s', 'j sainsbury']],
  [
    'Marks & Spencer',
    ['marks spencer', 'marks spencers', 'marks and spencer', 'm s', 'm s food', 'marks spencer food'],
  ],
  ['Asda', ['asda']],
  ['Morrisons', ['morrisons', 'morrison', 'morrissons', 'wm morrison', 'morrison s']],
  ['Waitrose', ['waitrose', 'waitrose partners', 'waitrose and partners', 'waitrose ltd']],
  ['Co-op', ['co op', 'coop', 'the co operative', 'co operative', 'the co op', 'co op food']],
  ['Iceland', ['iceland', 'iceland foods']],
  ['Ocado', ['ocado']],
  ['Londis', ['londis']],
  ['Mace', ['mace']],
  ['Boots', ['boots']],
];
const RETAILER_OF = new Map(RETAILERS.flatMap(([name, ways]) => ways.map(w => [w, name])));

/** True for a shop's own product ("Tesco", "Lidl Milbona"). */
const ofShop = brand => RETAILERS.some(([name]) => brand === name || brand.startsWith(name + ' '));

/**
 * The brand shown beside a product, and the shop named with it. The brand is the first one given, with a
 * shop's name folded to one spelling. A shop named after another brand ("Milbona, Lidl") is given back apart:
 * whether that brand is the shop's own label is decided from the whole export (`ownLabels`), not from one row,
 * because "Heinz, Morrisons" is Heinz.
 */
export function brandOf(brands) {
  const list = String(brands || '')
    .split(',')
    .map(b => b.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (!list.length) return { brand: '', shop: '' };
  if (RETAILER_OF.has(plain(list[0]))) {
    const shop = RETAILER_OF.get(plain(list[0]));
    return { brand: shop, shop };
  }
  return { brand: list[0].slice(0, 40), shop: list.map(shopIn).find(Boolean) || '' };
}

/* The shop a piece of text names: all of it ("lidl"), or as words inside it ("Milbona (Lidl)", "Simply Better
   by Dunnes Stores"). The two-letter "m s" is only taken whole: M&M's would read as M&S. */
const INSIDE = [...RETAILER_OF].filter(([way]) => way.length >= 4).sort((a, b) => b[0].length - a[0].length);
function shopIn(text) {
  const t = plain(text);
  if (RETAILER_OF.has(t)) return RETAILER_OF.get(t);
  const hit = INSIDE.find(([way]) => (' ' + t + ' ').includes(' ' + way + ' '));
  return hit ? hit[1] : '';
}

/** The shop a product's name starts with ("Centra Ketchup", "Aldi Hot Spicy Chicken"), and the name without it. */
export function shopFirst(name) {
  const words = String(name || '')
    .trim()
    .split(/\s+/);
  for (let n = Math.min(3, words.length - 1); n >= 1; n--) {
    const shop = RETAILER_OF.get(plain(words.slice(0, n).join(' ')));
    if (shop) return { shop, rest: words.slice(n).join(' ') };
  }
  return null;
}

/**
 * Which brands are a shop's own label: the same shop is named with it on at least six of its products and
 * at least one in twelve. The line was set by reading the export's own counts (`withShop` in the stats):
 * volunteers leave the shop out nine times in ten (Milbona is named with Lidl on a tenth of its products),
 * while a maker's brand is named with a shop on a handful at most (Greggs with Iceland on four).
 * Rows carry the brand at 1 and the shop named with it at 15. Gives a map from the brand, plainly spelt, to its shop.
 */
const OWN_MIN = 6;
const OWN_SHARE = 0.08;
export function ownLabels(rows, tally) {
  const seen = new Map();
  for (const r of rows) {
    if (!r[1] || ofShop(r[1])) continue;
    const k = plain(r[1]);
    if (!seen.has(k)) seen.set(k, { n: 0, shops: new Map() });
    const t = seen.get(k);
    t.n++;
    if (r[15]) t.shops.set(r[15], (t.shops.get(r[15]) || 0) + 1);
  }
  const own = new Map();
  for (const [k, t] of seen) {
    const [shop, n] = [...t.shops].sort((a, b) => b[1] - a[1])[0] || [];
    if (!shop) continue;
    if (tally) tally.push([k, t.n, shop, n]);
    if (n >= OWN_MIN && n / t.n >= OWN_SHARE) own.set(k, shop);
  }
  return own;
}

/* A barcode from the Irish or UK ranges, or a short one (shops' own products and small packs carry those). */
const homeCode = code => (code.length === 13 ? code.startsWith('539') || code.startsWith('50') : code.length === 8);

/**
 * Where a product is sold, from Open Food Facts' countries tags; by its barcode only when it has none.
 *
 * A tag alone is not always believed. Open Food Facts holds tens of thousands of products marked as sold in
 * Ireland that plainly are not (French hypermarkets' own lines, American imports of records): nobody has ever
 * scanned them, and their barcodes are from somewhere else. So a product marked for one of the two countries
 * only counts when something else agrees: it is marked for both, somebody has scanned it, its barcode is
 * from the Irish or UK ranges, or one of the shops here is named on it.
 */
export function soldIn(tags, code, { scans = 1, shop = '' } = {}) {
  const t = String(tags || '')
    .toLowerCase()
    .split(',')
    .map(x => x.trim())
    .filter(Boolean);
  const c = String(code || '');
  if (!t.length) {
    if (c.length !== 13) return 0;
    return c.startsWith('539') ? SOLD_IE : c.startsWith('50') ? SOLD_UK : 0;
  }
  let sold = 0;
  if (t.includes('en:ireland')) sold |= SOLD_IE;
  if (t.includes('en:united-kingdom')) sold |= SOLD_UK;
  if (!sold || sold === (SOLD_IE | SOLD_UK) || scans >= 1 || homeCode(c)) return sold;
  return shop ? sold : 0;
}

const r1 = x => Math.round(x * 10) / 10;
const r2 = x => Math.round(x * 100) / 100;
const orUnknown = (x, round) => (x == null ? -1 : round(x));

/**
 * One product of the export, as an object of its named columns, to a row; or null with the reason it was
 * left out. The checks are the `product` server function's, so the lists and a scan agree.
 */
const ENTITY = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
/* Some names were saved with a web page's escapes in them ("Farina tipo &quot;00&quot;"). Only those are undone. */
const unescape = s =>
  String(s || '')
    .replace(/&(amp|quot|apos|lt|gt|nbsp);/g, (_, k) => ENTITY[k])
    .replace(/&#(\d{2,5});/g, (_, n) => String.fromCodePoint(Number(n)));

export function rowFrom(p) {
  const code = cleanCode(p.code);
  if (!code) return { no: 'code' };
  const name = unescape(p.product_name);
  /* A name nobody here could type (Chinese, Cyrillic, Greek, Arabic and the like) is left to the scanner. */
  if (
    /[\u0370-\u03ff\u0400-\u052f\u0590-\u06ff\u0900-\u0dff\u0e00-\u0eff\u1100-\u11ff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(
      name,
    )
  )
    return { no: 'script' };
  let { brand, shop } = brandOf(unescape(p.brands));
  /* a shop at the start of the name is the brand when none was given, and says whose label another brand is */
  const led = shopFirst(name);
  if (led && !brand) brand = led.shop;
  if (led && !shop) shop = led.shop;
  const got = fromOpenFoodFacts({
    product_name: name,
    /* A shop's name in front of its own product is dropped, as the brand beside it says it ("Tesco Greek
       Style Yogurt"). A maker's is kept: "Heineken 0.0" and "Guinness Draught" are what the product is called. */
    brands: ofShop(brand) ? brand : '',
    serving_quantity: p.serving_quantity,
    product_quantity: p.product_quantity,
    nutriments: {
      'energy-kcal_100g': p['energy-kcal_100g'],
      'energy-kj_100g': p['energy-kj_100g'] !== '' && p['energy-kj_100g'] != null ? p['energy-kj_100g'] : p.energy_100g,
      proteins_100g: p.proteins_100g,
      carbohydrates_100g: p.carbohydrates_100g,
      fat_100g: p.fat_100g,
      'saturated-fat_100g': p['saturated-fat_100g'],
      sugars_100g: p.sugars_100g,
      fiber_100g: p.fiber_100g,
      salt_100g: p.salt_100g,
    },
  });
  if (!got) return { no: 'figures' };
  if (got.name.length < 2) return { no: 'name' };
  const scans = Math.max(0, Math.round(Number(p.unique_scans_n) || 0));
  return {
    row: [
      got.name,
      brand,
      Math.round(got.kcal),
      r1(got.p),
      r1(got.c),
      r1(got.f),
      got.fi == null ? 0 : r1(got.fi),
      orUnknown(got.su, r1),
      orUnknown(got.sf, r1),
      orUnknown(got.salt, r2),
      got.serving_g ? r1(got.serving_g) : 0,
      got.pack_g ? r1(got.pack_g) : 0,
      code,
      scans,
      soldIn(p.countries_tags, code, { scans, shop }),
      shop, // put away before the lists are written
    ],
  };
}

/* A barcode without its leading zeros, as text of its own: a key cut from a line of the export would keep
   that whole piece of the export in memory, and there are millions. */
const bare = code => Buffer.from(String(code).replace(/^0+/, ''), 'latin1').toString('latin1');
const sameAs = r => [plain(r[0]), plain(r[1]), r[2], r[3], r[4], r[5], r[11]].join('|');
/* of two entries for one product, the more scanned; then the one that says more */
const fuller = r =>
  r[13] * 10 + (r[1] ? 2 : 0) + (r[7] >= 0 ? 1 : 0) + (r[8] >= 0 ? 1 : 0) + (r[9] >= 0 ? 1 : 0) + (r[10] ? 1 : 0);
const better = (a, b) => (fuller(b) > fuller(a) ? b : a);

/** Takes rows as they come and gives back the two lists and what was counted on the way. */
export function collector(opts = {}) {
  const { first, local, world } = { ...DEFAULTS, ...opts };
  const byCode = new Map();
  const left = { code: 0, figures: 0, name: 0, script: 0, twice: 0, elsewhere: 0, quiet: 0 };
  let read = 0;
  return {
    add(p) {
      read++;
      const got = rowFrom(p);
      if (!got.row) return void left[got.no]++;
      /* of the millions sold only elsewhere a few thousand are kept, so the barely scanned are not held */
      if (!got.row[14] && got.row[13] < WORLD_MIN) return void left.elsewhere++;
      const k = bare(got.row[12]),
        was = byCode.get(k);
      if (was) left.twice++;
      /* held as text: a cell cut from a line would keep the whole line in memory */
      byCode.set(k, JSON.stringify(was ? better(JSON.parse(was), got.row) : got.row));
    },
    done() {
      const once = new Map();
      for (const text of byCode.values()) {
        const r = JSON.parse(text);
        const k = sameAs(r),
          was = once.get(k);
        if (was) left.twice++;
        once.set(k, was ? better(was, r) : r);
      }
      /* a shop's own label carries the shop's name in front ("Lidl Milbona"): that is how people look for it */
      const tally = [];
      const own = ownLabels(once.values(), tally);
      for (const r of once.values()) {
        const shop = own.get(plain(r[1]));
        if (!shop) continue;
        if (!plain(r[1]).startsWith(plain(shop))) r[1] = (shop + ' ' + r[1]).slice(0, 40);
        r[15] = shop;
      }
      /* the most scanned first; of two scanned as often, Ireland's, then a barcode from here */
      const near = r => (r[14] & SOLD_IE ? 2 : 0) + (homeCode(r[12]) ? 1 : 0);
      const byScans = (a, b) => b[13] - a[13] || near(b) - near(a) || (a[12] < b[12] ? -1 : 1);
      const all = [...once.values()];
      /* To keep the download near what it was: a product sold only in the UK that nobody has scanned stays
         only when it is a shop's own. (About 30,000 are left out this way; a scan still finds each.) */
      const quiet = r => r[14] === SOLD_UK && !r[13] && !r[15];
      left.quiet = all.reduce((n, r) => n + (quiet(r) ? 1 : 0), 0);
      const here = all.filter(r => r[14] && !quiet(r)).sort(byScans),
        away = all.filter(r => !r[14]).sort(byScans);
      const kept = here.slice(0, local);
      /* the first list is what loads first: every product sold in Ireland, then the most scanned of the UK's */
      const irish = kept.filter(r => r[14] & SOLD_IE),
        uk = kept.filter(r => !(r[14] & SOLD_IE));
      const room = Math.max(0, first - irish.length);
      for (const r of all) r.length = 15;
      const br = irish.concat(uk.slice(0, room)).sort(byScans),
        more = uk.slice(room).concat(away.slice(0, world)).sort(byScans);
      const count = (rows, test) => rows.reduce((n, r) => n + (test(r) ? 1 : 0), 0);
      const both = br.concat(more);
      const shops = Object.fromEntries(
        RETAILERS.map(([name]) => [name, count(both, r => r[1] === name || r[1].startsWith(name + ' '))]),
      );
      return {
        br,
        more,
        stats: {
          read,
          passed: all.length,
          left,
          soldHere: here.length,
          soldElsewhere: away.length,
          first: br.length,
          second: more.length,
          ireland: count(both, r => r[14] & SOLD_IE),
          irelandOnly: count(both, r => r[14] === SOLD_IE),
          uk: count(both, r => r[14] & SOLD_UK),
          elsewhere: count(both, r => !r[14]),
          notScanned: count(both, r => !r[13]),
          irishBarcode: count(both, r => r[12].length === 13 && r[12].startsWith('539')),
          shops,
          /* brands often named with a shop: [brand, products, shop, products naming it], to judge the line by */
          withShop: tally
            .filter(t => t[1] >= 5 && t[3] / t[1] >= 0.05)
            .sort((x, y) => y[1] - x[1])
            .slice(0, 400),
          ownLabels: Object.fromEntries(
            RETAILERS.map(([name]) => [name, [...own].filter(([, s]) => s === name).map(([k]) => k)]).filter(
              ([, l]) => l.length,
            ),
          ),
        },
      };
    },
  };
}

const NEEDED = ['code', 'product_name', 'brands', 'countries_tags', 'proteins_100g', 'carbohydrates_100g', 'fat_100g'];
const WANTED = [
  'energy-kcal_100g',
  'energy-kj_100g',
  'energy_100g',
  'saturated-fat_100g',
  'sugars_100g',
  'fiber_100g',
  'salt_100g',
  'serving_quantity',
  'product_quantity',
  'unique_scans_n',
];

/** Reads the export (tab-separated, one product a line, its first line the column names) from a stream. */
export async function readExport(input, each) {
  let at = null;
  const take = line => {
    const cells = line.split('\t');
    if (!at) {
      const cols = new Map(cells.map((c, i) => [c.trim(), i]));
      const missing = NEEDED.filter(c => !cols.has(c));
      if (missing.length) throw new Error('The export has no column named ' + missing.join(', '));
      if (!cols.has('energy-kcal_100g') && !cols.has('energy_100g') && !cols.has('energy-kj_100g'))
        throw new Error('The export has no energy column');
      const absent = WANTED.filter(c => !cols.has(c));
      if (absent.length) console.error('Columns not in this export, left unknown: ' + absent.join(', '));
      at = NEEDED.concat(WANTED)
        .filter(c => cols.has(c))
        .map(c => [c, cols.get(c)]);
      return;
    }
    const p = {};
    for (const [name, i] of at) p[name] = cells[i] ?? '';
    each(p);
  };
  /* read piece by piece, so the stream waits for us: a line reader that queues lines fills the memory */
  input.setEncoding?.('utf8');
  let rest = '';
  for await (const piece of input) {
    const lines = (rest + piece).split('\n');
    rest = lines.pop();
    for (const line of lines) if (line) take(line.endsWith('\r') ? line.slice(0, -1) : line);
  }
  if (rest) take(rest);
  if (!at) throw new Error('The export was empty');
}

const write = (file, rows) => fs.writeFileSync(file, '[\n' + rows.map(r => JSON.stringify(r)).join(',\n') + '\n]\n');

async function main() {
  const args = process.argv.slice(2);
  const opt = name => {
    const i = args.indexOf('--' + name);
    return i >= 0 ? Number(args.splice(i, 2)[1]) : undefined;
  };
  const opts = Object.fromEntries(
    Object.keys(DEFAULTS)
      .map(k => [k, opt(k)])
      .filter(([, v]) => Number.isFinite(v)),
  );
  const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data');
  const c = collector(opts);
  await readExport(args[0] ? fs.createReadStream(args[0]) : process.stdin, p => c.add(p));
  const { br, more, stats } = c.done();
  /* a broken or cut-off download must never replace good lists */
  if (stats.read < 1000000 || br.length < 20000)
    throw new Error(
      `Only ${stats.read} products read and ${br.length} kept: the export looks cut short. Nothing written.`,
    );
  write(path.join(out, 'foods-brands.json'), br);
  write(path.join(out, 'foods-brands-more.json'), more);
  fs.writeFileSync(
    path.join(out, 'foods-brands-stats.json'),
    JSON.stringify({ built: new Date().toISOString().slice(0, 10), ...stats }, null, 2) + '\n',
  );
  console.log(JSON.stringify(stats, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch(e => {
    console.error(e.message);
    process.exit(1);
  });
