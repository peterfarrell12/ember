// Tests for the `product` server function (barcode lookup), with stand-ins for the session check, the saved
// products and Open Food Facts. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createHandler,
  fromOpenFoodFacts,
  tidyName,
  fromLabel,
  cleanCode,
  OFF_AGENT,
  ADDS_A_DAY,
  LIST_MAX,
} from '../functions/product/handler.js';

const snickers = {
  code: '5000159461122',
  product_name: 'Snickers',
  brands: 'Mars Wrigley Confectionery UK Limited, Snickers',
  serving_quantity: 50,
  product_quantity: 50,
  nutriments: {
    'energy-kcal_100g': 481,
    proteins_100g: 8.6,
    carbohydrates_100g: 60.5,
    fat_100g: 22.5,
    fiber_100g: 4.3,
    sugars_100g: 51.8,
    'saturated-fat_100g': 7.9,
    salt_100g: 0.62875,
  },
};
const expected = {
  found: true,
  name: 'Snickers',
  brand: 'Snickers',
  kcal: 481,
  p: 8.6,
  c: 60.5,
  f: 22.5,
  sf: 7.9,
  su: 51.8,
  fi: 4.3,
  salt: 0.62875,
  serving_g: 50,
  pack_g: 50,
};

function setup(over = {}) {
  const rows = new Map();
  const calls = [];
  const adds = {};
  let today = over.today || '2026-11-19T12:00:00Z';
  const handle = createHandler({
    whoIs: async t => (t === 'good' ? { id: 'u1' } : null),
    now: () => new Date(today),
    products: {
      byBarcode: async c => rows.get(c) || null,
      put: async p => void rows.set(p.barcode, { ...p, checked_at: today }),
      since: async (from, limit) =>
        [...rows.values()]
          .filter(r => r.found && new Date(r.checked_at) > new Date(from))
          .sort((a, b) => (a.checked_at < b.checked_at ? -1 : 1))
          .slice(0, limit)
          .map(({ checked_at, found, ...r }) =>
            r.hidden ? { barcode: r.barcode, hidden: true, at: checked_at } : { ...r, at: checked_at },
          ),
      addsToday: async id => (adds[id] = (adds[id] || 0) + 1),
    },
    fetch: async (url, init) => {
      calls.push({ url, init });
      if (over.fetch) return over.fetch(url);
      return new Response(JSON.stringify(over.off || { status: 1, product: snickers }), { status: 200 });
    },
  });
  return { handle, rows, calls, setToday: d => (today = d) };
}
const scan = (h, barcode = '5000159461122') => h({ token: 'good', body: { barcode } });

test('only real barcodes are looked up', () => {
  assert.equal(cleanCode('5000159461122'), '5000159461122');
  assert.equal(cleanCode(' 5000 1594 61122 '), '5000159461122');
  for (const bad of ['', '123', 'abc', null, '1'.repeat(15), '../../etc/passwd'])
    assert.equal(cleanCode(bad), '', String(bad));
});

test('an Open Food Facts product becomes per-100 figures, with the brand people know it by', () => {
  assert.deepEqual(fromOpenFoodFacts(snickers), expected);
  const kj = fromOpenFoodFacts({
    ...snickers,
    nutriments: { ...snickers.nutriments, 'energy-kcal_100g': undefined, 'energy-kj_100g': 2018 },
  });
  assert.equal(kj.kcal, 482);
});

test('a product without the basics, or with figures that cannot be right, is treated as not found', () => {
  const n = snickers.nutriments;
  assert.equal(fromOpenFoodFacts({ ...snickers, product_name: '' }), null);
  assert.equal(fromOpenFoodFacts({ ...snickers, nutriments: { ...n, fat_100g: undefined } }), null);
  assert.equal(
    fromOpenFoodFacts({ ...snickers, nutriments: { ...n, 'energy-kcal_100g': 48 } }),
    null,
    'calories far below the macros',
  );
  assert.equal(fromOpenFoodFacts({ ...snickers, nutriments: { ...n, 'energy-kcal_100g': 4810 } }), null);
  assert.equal(
    fromOpenFoodFacts({ ...snickers, nutriments: { ...n, proteins_100g: 1, carbohydrates_100g: 1, fat_100g: 1 } }),
    null,
    'calories far above the macros',
  );
  assert.ok(
    fromOpenFoodFacts({
      ...snickers,
      product_name: 'Draught Stout',
      nutriments: { 'energy-kcal_100g': 35, proteins_100g: 0.3, carbohydrates_100g: 3, fat_100g: 0 },
    }),
    'a drink whose energy is mostly alcohol',
  );
  assert.equal(fromOpenFoodFacts(null), null);
});

test('a signed-out request is refused, and so is anything that is not a barcode', async () => {
  const { handle, calls } = setup();
  assert.equal((await handle({ token: '', body: { barcode: '5000159461122' } })).status, 401);
  assert.equal((await handle({ token: 'good', body: { barcode: 'hello' } })).status, 400);
  assert.equal((await handle({ token: 'good', body: null })).status, 400);
  assert.equal(calls.length, 0);
});

test('the first scan asks Open Food Facts, identifying the app; the second is answered from the saved copy', async () => {
  const { handle, calls, rows } = setup();
  const first = await scan(handle);
  assert.deepEqual(first.body, { ...expected, source: 'openfoodfacts', barcode: '5000159461122' });
  assert.match(calls[0].url, /^https:\/\/world\.openfoodfacts\.org\/api\/v2\/product\/5000159461122\?fields=/);
  assert.equal(calls[0].init.headers['User-Agent'], OFF_AGENT);
  assert.equal(rows.get('5000159461122').found, true);
  const second = await scan(handle);
  assert.deepEqual(second.body, first.body);
  assert.equal(calls.length, 1, 'no second request');
});

test('a barcode Open Food Facts does not know is remembered for a week, then asked for again', async () => {
  const { handle, calls, setToday } = setup({ off: { status: 0, status_verbose: 'product not found' } });
  assert.deepEqual((await scan(handle)).body, { found: false, barcode: '5000159461122' });
  await scan(handle);
  assert.equal(calls.length, 1);
  setToday('2026-11-27T12:00:00Z');
  await scan(handle);
  assert.equal(calls.length, 2);
});

test('when Open Food Facts is busy or unreachable the app is told to try again and nothing is saved', async () => {
  for (const fetch of [
    async () => new Response('slow down', { status: 429 }),
    async () => new Response('oops', { status: 503 }),
    async () => Promise.reject(new TypeError('fetch failed')),
  ]) {
    const { handle, rows } = setup({ fetch });
    const r = await scan(handle);
    assert.deepEqual([r.status, r.body.error.code], [502, 'upstream_error']);
    assert.equal(rows.size, 0);
  }
});

const label = {
  barcode: '5391234567890',
  name: '  Castlerea  Granola ',
  brand: 'Local',
  kcal: 452,
  p: 10.2,
  c: 60,
  f: 17.5,
  salt: 0.3,
};
const addIt = (h, add = label) => h({ token: 'good', body: { add } });

test('a product typed from its label is cleaned, and one whose figures cannot be right is refused', () => {
  const p = fromLabel(label);
  assert.equal(p.name, 'Castlerea Granola');
  assert.equal(p.kcal, 452);
  assert.equal(p.salt, 0.3);
  assert.equal(p.su, null);
  assert.equal(fromLabel({ ...label, name: '' }), null);
  assert.equal(fromLabel({ ...label, f: undefined }), null);
  assert.equal(fromLabel({ ...label, kcal: 45 }), null, 'calories far below the macros');
  assert.equal(fromLabel({ ...label, kcal: 1200 }), null);
  assert.equal(fromLabel({ ...label, p: 60, c: 60 }), null);
});

test("a product nobody knew is kept for the next scan, as a person's entry and without who added it", async () => {
  const { handle, rows, calls } = setup();
  const out = await addIt(handle);
  assert.deepEqual(out.body, { saved: 'added', barcode: '5391234567890' });
  const row = rows.get('5391234567890');
  assert.equal(row.source, 'user');
  assert.ok(!JSON.stringify(row).includes('u1'), 'no person on the product');
  const next = await scan(handle, '5391234567890');
  assert.equal(next.body.found, true);
  assert.equal(next.body.source, 'user');
  assert.equal(next.body.name, 'Castlerea Granola');
  assert.equal(calls.length, 0, 'answered from the saved copy');
});

test('an added product never replaces one already known, and a bad label or barcode is refused', async () => {
  const { handle, rows } = setup();
  await scan(handle);
  const out = await addIt(handle, { ...label, barcode: '5000159461122' });
  assert.equal(out.body.saved, 'kept');
  assert.equal(rows.get('5000159461122').name, 'Snickers');
  assert.equal((await addIt(handle, { ...label, kcal: 45 })).body.error.code, 'bad_label');
  assert.equal((await addIt(handle, { ...label, barcode: 'abc' })).status, 400);
  assert.equal((await handle({ token: '', body: { add: label } })).status, 401);
});

test('one person can add only so many products in a day', async () => {
  const { handle, rows } = setup();
  for (let i = 0; i < ADDS_A_DAY; i++)
    assert.equal((await addIt(handle, { ...label, barcode: String(50000000 + i) })).status, 200);
  const over = await addIt(handle, { ...label, barcode: '59999999' });
  assert.equal(over.status, 429);
  assert.equal(rows.has('59999999'), false);
});

test("a person's entry is checked against Open Food Facts after a month, which takes over if it has the product", async () => {
  const { handle, rows, calls, setToday } = setup();
  await addIt(handle, { ...label, barcode: '5000159461122' });
  setToday('2026-12-10T12:00:00Z');
  assert.equal((await scan(handle)).body.source, 'user');
  assert.equal(calls.length, 0, 'not asked within the month');
  setToday('2026-12-25T12:00:00Z');
  const later = await scan(handle);
  assert.equal(calls.length, 1);
  assert.equal(later.body.name, 'Snickers');
  assert.equal(rows.get('5000159461122').source, 'openfoodfacts');
});

test("a person's entry Open Food Facts still does not have is kept, and not asked about for another month", async () => {
  const { handle, rows, calls, setToday } = setup({ off: { status: 0 } });
  await addIt(handle);
  setToday('2026-12-25T12:00:00Z');
  const out = await scan(handle, '5391234567890');
  assert.equal(out.body.name, 'Castlerea Granola');
  assert.equal(rows.get('5391234567890').source, 'user');
  await scan(handle, '5391234567890');
  assert.equal(calls.length, 1);
});

test("a person's entry is still answered when Open Food Facts cannot be reached", async () => {
  const { handle, setToday } = setup({ fetch: async () => new Response('busy', { status: 503 }) });
  await addIt(handle);
  setToday('2026-12-25T12:00:00Z');
  assert.equal((await scan(handle, '5391234567890')).body.name, 'Castlerea Granola');
});

test('the products changed since a time are listed for the device copy, found ones only, a page at a time', async () => {
  const { handle, setToday } = setup({ off: { status: 0 } });
  await scan(handle, '50000001');
  await addIt(handle);
  setToday('2026-11-20T12:00:00Z');
  await addIt(handle, { ...label, barcode: '5391234567891', name: 'Later' });
  const all = (await handle({ token: 'good', body: { since: '' } })).body;
  assert.deepEqual(
    all.products.map(p => p.name),
    ['Castlerea Granola', 'Later'],
  );
  assert.equal(all.more, false);
  assert.ok(LIST_MAX > 0);
  const after = (await handle({ token: 'good', body: { since: all.products[0].at } })).body;
  assert.deepEqual(
    after.products.map(p => p.name),
    ['Later'],
  );
  assert.equal((await handle({ token: '', body: { since: '' } })).status, 401);
});

test('a person`s entry hidden after reports is no longer given to a scan, and the next label takes its place', async () => {
  const { handle, rows, setToday } = setup({ off: { status: 0 } });
  await addIt(handle);
  assert.equal((await scan(handle, '5391234567890')).body.name, 'Castlerea Granola');
  // the database hides it once three people have reported it
  const row = rows.get('5391234567890');
  setToday('2026-11-20T12:00:00Z');
  rows.set('5391234567890', { ...row, hidden: true, checked_at: '2026-11-20T12:00:00Z' });
  const miss = (await scan(handle, '5391234567890')).body;
  assert.equal(miss.found, false);
  assert.equal(miss.name, undefined);
  assert.equal(rows.get('5391234567890').hidden, true, 'a scan does not bring it back');
  // the device copies are told to drop it, with none of its figures
  const list = (await handle({ token: 'good', body: { since: '2026-11-19T12:00:00Z' } })).body.products;
  assert.deepEqual(list, [{ barcode: '5391234567890', hidden: true, at: '2026-11-20T12:00:00Z' }]);
  // and the next person who types the label replaces it
  const again = await addIt(handle, { ...label, name: 'Castlerea Granola, checked' });
  assert.equal(again.body.saved, 'added');
  assert.equal((await scan(handle, '5391234567890')).body.name, 'Castlerea Granola, checked');
});

test('Open Food Facts takes over a hidden entry when it has the product', async () => {
  const { handle, rows } = setup();
  rows.set('5000159461122', {
    barcode: '5000159461122',
    source: 'user',
    found: true,
    hidden: true,
    name: 'Wrong',
    kcal: 1,
    p: 0,
    c: 0,
    f: 0,
    checked_at: '2026-11-19T11:00:00Z',
  });
  const got = (await scan(handle)).body;
  assert.equal(got.found, true);
  assert.equal(got.source, 'openfoodfacts');
  assert.notEqual(got.name, 'Wrong');
});

test('a product name is tidied in its lettering only', () => {
  assert.equal(tidyName('GREEK STYLE YOGURT', 'Tesco'), 'Greek style yogurt');
  assert.equal(tidyName('Tesco Greek Style Yogurt', 'Tesco'), 'Greek Style Yogurt');
  assert.equal(tidyName('  Brennans   Wholemeal  Bread , ', ''), 'Brennans Wholemeal Bread');
  assert.equal(tidyName('PROTEIN BAR 60G', ''), 'Protein bar 60G');
  assert.equal(tidyName('Snickers', 'Snickers'), 'Snickers', 'a name that is only the brand stays');
  assert.equal(tidyName('7UP', '7UP'), '7UP');
  assert.equal(tidyName('Dairy Milk', 'Cadbury'), 'Dairy Milk', 'a name already in order is left alone');
});
