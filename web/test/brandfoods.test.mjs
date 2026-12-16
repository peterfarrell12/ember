// The branded food lists (web/data/foods-brands.json and foods-brands-more.json) and the script that builds
// them from Open Food Facts (web/scripts/build-brand-foods.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import {
  brandOf,
  collector,
  ownLabels,
  readExport,
  rowFrom,
  soldIn,
  SOLD_IE,
  SOLD_UK,
} from '../scripts/build-brand-foods.mjs';

const list = f => JSON.parse(fs.readFileSync(new URL('../data/' + f, import.meta.url), 'utf8'));
const product = over => ({
  code: '5391234567890',
  product_name: 'TAYTO CHEESE & ONION',
  brands: 'Tayto',
  countries_tags: 'en:ireland',
  'energy-kcal_100g': '526',
  proteins_100g: '6.1',
  carbohydrates_100g: '50',
  fat_100g: '33',
  ...over,
});

test('a shop is one spelling, and its own label carries its name', () => {
  assert.deepEqual(brandOf('tesco'), { brand: 'Tesco', shop: 'Tesco' });
  assert.deepEqual(brandOf('Tesco Finest,Tesco'), { brand: 'Tesco Finest', shop: 'Tesco' });
  assert.deepEqual(brandOf('Milbona, Lidl'), { brand: 'Milbona', shop: 'Lidl' });
  assert.equal(brandOf('M&S').brand, 'Marks & Spencer');
  assert.equal(brandOf('marks and spencer').brand, 'Marks & Spencer');
  assert.equal(brandOf('By Sainsbury’s').brand, "Sainsbury's");
  assert.equal(brandOf('Dunnes').brand, 'Dunnes Stores');
  assert.deepEqual(brandOf("Kellogg's, Kelloggs"), { brand: "Kellogg's", shop: '' });
  assert.deepEqual(brandOf(''), { brand: '', shop: '' });
  assert.deepEqual(brandOf('Milbona (Lidl)'), { brand: 'Milbona (Lidl)', shop: 'Lidl' });
  assert.equal(brandOf('Simply Better by Dunnes Stores').shop, 'Dunnes Stores');
  assert.equal(brandOf("M&M's").shop, '', "M&M's is not M&S");
  assert.equal(brandOf('Sparkling Ice').shop, '');
  // a shop at the start of the name stands in for a brand nobody gave
  assert.deepEqual(rowFrom(product({ product_name: 'Centra Ketchup', brands: '' })).row.slice(0, 2), [
    'Ketchup',
    'Centra',
  ]);
  assert.equal(rowFrom(product({ product_name: 'Aldi Hot Chicken', brands: 'Everyday Essentials' })).row[15], 'Aldi');
  assert.equal(rowFrom(product({ product_name: '黑醋', brands: 'M&S' })).no, 'script');
  assert.equal(
    rowFrom(product({ product_name: 'Tesco Greek Style Yogurt', brands: 'Tesco' })).row[0],
    'Greek Style Yogurt',
  );
  assert.equal(rowFrom(product({ product_name: 'Heineken 0.0', brands: 'Heineken' })).row[0], 'Heineken 0.0');
  // a label is a shop's own when most of its products name that shop; Heinz beside Morrisons is still Heinz
  const row = (brand, shop) => Object.assign(Array(16).fill(0), { 1: brand, 15: shop });
  const own = ownLabels([
    ...Array(6).fill(row('Milbona', 'Lidl')),
    ...Array(54).fill(row('Milbona', '')),
    ...Array(4).fill(row('Greggs', 'Iceland')),
    ...Array(30).fill(row('Greggs', '')),
    row('Heinz', 'Morrisons'),
    ...Array(19).fill(row('Heinz', '')),
    ...Array(3).fill(row('Tiny', 'Aldi')),
  ]);
  assert.deepEqual([...own], [['milbona', 'Lidl']]);
});

test('where a product is sold comes from its countries, and from its barcode only when it has none', () => {
  assert.equal(soldIn('en:ireland', '3000000000000'), SOLD_IE);
  assert.equal(soldIn('en:france,en:united-kingdom', '3000000000000'), SOLD_UK);
  assert.equal(soldIn('en:ireland,en:united-kingdom', ''), SOLD_IE | SOLD_UK);
  assert.equal(soldIn('en:france', '5391234567890'), 0, 'a country that is given is believed');
  assert.equal(soldIn('', '5391234567890'), SOLD_IE);
  assert.equal(soldIn('', '5000000000001'), SOLD_UK);
  assert.equal(soldIn('', '3000000000000'), 0);
  // a tag on its own is not believed for a product nobody has scanned, with a barcode from elsewhere
  assert.equal(soldIn('en:ireland', '3000000000000', { scans: 0 }), 0);
  assert.equal(soldIn('en:ireland', '3000000000000', { scans: 1 }), SOLD_IE);
  assert.equal(soldIn('en:ireland', '4056489422365', { scans: 0, shop: 'Lidl' }), SOLD_IE);
  assert.equal(soldIn('en:ireland', '5391536661649', { scans: 0 }), SOLD_IE);
  assert.equal(soldIn('en:united-kingdom', '20173005', { scans: 0 }), SOLD_UK);
  assert.equal(soldIn('en:ireland,en:united-kingdom', '3000000000000', { scans: 0 }), SOLD_IE | SOLD_UK);
});

test('a row holds the label figures and nothing made up', () => {
  const { row } = rowFrom(product({ sugars_100g: '2.1', product_quantity: '37', unique_scans_n: '40' }));
  assert.deepEqual(row, [
    'Tayto cheese & onion',
    'Tayto',
    526,
    6.1,
    50,
    33,
    0,
    2.1,
    -1,
    -1,
    0,
    37,
    '5391234567890',
    40,
    1,
    '',
  ]);
  // kilojoules stand in when the label gives no kilocalories
  assert.equal(rowFrom(product({ 'energy-kcal_100g': '', energy_100g: '2201' })).row[2], 526);
  assert.equal(
    rowFrom(product({ product_name: 'Farina tipo &quot;00&quot; &amp; more' })).row[0],
    'Farina tipo "00" & more',
  );
  assert.equal(rowFrom(product({ proteins_100g: '' })).no, 'figures', 'no protein, no row');
  assert.equal(rowFrom(product({ 'energy-kcal_100g': '52' })).no, 'figures', 'calories that cannot be the macros');
  assert.equal(rowFrom(product({ code: '123' })).no, 'code');
});

test('one row a barcode, Ireland in the first list, and only the most scanned from elsewhere', async () => {
  const head = Object.keys(product({ unique_scans_n: '' }));
  const line = p => head.map(k => p[k] ?? '').join('\t');
  const text = [
    head.join('\t'),
    line(product({ unique_scans_n: '1' })),
    line(product({ code: '05391234567890', product_name: 'Cheese and onion crisps', unique_scans_n: '9' })),
    line(
      product({
        code: '5000000000001',
        product_name: 'Skyr',
        brands: 'Lidl',
        countries_tags: 'en:united-kingdom',
        unique_scans_n: '500',
      }),
    ),
    line(
      product({
        code: '5000000000002',
        product_name: 'Quark',
        brands: 'Lidl',
        countries_tags: 'en:united-kingdom',
        unique_scans_n: '5',
      }),
    ),
    line(
      product({
        code: '5000000000003',
        product_name: 'Unscanned',
        brands: 'Acme',
        countries_tags: 'en:united-kingdom',
        unique_scans_n: '0',
      }),
    ),
    line(
      product({
        code: '3000000000001',
        product_name: 'Fromage',
        brands: 'Picard',
        countries_tags: 'en:france',
        unique_scans_n: '900',
      }),
    ),
    line(
      product({
        code: '3000000000002',
        product_name: 'Beurre',
        brands: 'Picard',
        countries_tags: 'en:france',
        unique_scans_n: '4',
      }),
    ),
  ].join('\n');
  const c = collector({ first: 2, world: 1 });
  await readExport(Readable.from([text]), p => c.add(p));
  const { br, more, stats } = c.done();
  assert.deepEqual(
    br.map(r => r[0]),
    ['Skyr', 'Cheese and onion crisps'],
  );
  assert.deepEqual(
    more.map(r => r[0]),
    ['Fromage', 'Quark'],
  );
  assert.equal(stats.left.twice, 1);
  assert.equal(stats.left.quiet, 1, 'a UK product nobody has scanned, not a shop own-brand, is left out');
  await assert.rejects(
    readExport(Readable.from(['code\tproduct_name\n1\tx']), () => {}),
    /no column named/,
  );
});

test('the lists that ship: mostly sold here, every row whole, no barcode twice', () => {
  const br = list('foods-brands.json'),
    more = list('foods-brands-more.json'),
    all = br.concat(more);
  assert.ok(br.length >= 30000 && all.length >= 60000, `${br.length} and ${more.length} rows`);
  const seen = new Set();
  for (const r of all) {
    assert.equal(r.length, 15, JSON.stringify(r));
    assert.ok(typeof r[0] === 'string' && r[0].length >= 2 && typeof r[1] === 'string', JSON.stringify(r));
    for (let i = 2; i <= 11; i++) assert.ok(Number.isFinite(r[i]), JSON.stringify(r));
    assert.ok(r[2] >= 0 && r[2] <= 900 && r[3] >= 0 && r[4] >= 0 && r[5] >= 0, JSON.stringify(r));
    assert.match(r[12], /^\d{8,14}$/);
    assert.ok([0, 1, 2, 3].includes(r[14]));
    const k = r[12].replace(/^0+/, '');
    assert.ok(!seen.has(k), 'barcode twice: ' + r[12]);
    seen.add(k);
  }
  assert.ok(
    br.every(r => r[14]),
    'the first list is all sold in Ireland or the UK',
  );
  const here = all.filter(r => r[14]).length;
  assert.ok(here / all.length >= 0.8, `${here} of ${all.length} sold in Ireland or the UK`);
  const stats = list('foods-brands-stats.json');
  assert.equal(stats.first, br.length);
  assert.equal(stats.second, more.length);
});
