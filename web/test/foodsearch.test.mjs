// The search scorecard: everyday searches, each with the food that should come first (test/food-searches.json).
// A string names a core ingredient; { re } is for a search that should NOT be answered by a core ingredient
// ("chicken curry" is a dish, not chicken). Run with SCORE=1 to print every miss, and with SCORE=before to see
// how the search did before the core ingredients, judged by the same list.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadSearch } from './helpers/foods-vm.mjs';

const cases = JSON.parse(fs.readFileSync(new URL('./food-searches.json', import.meta.url), 'utf8'));

function score(X) {
  const rows = new Map(X.coreList.map(c => [c[0], new Set(c[3].map(f => f[2]))]));
  const is = (hit, want) => {
    if (!hit) return false;
    if (typeof want !== 'string') return hit.food.core == null && new RegExp(want.re, 'i').test(hit.food.n);
    if (hit.food.core != null) return X.coreList[hit.food.core][0] === want;
    return rows.get(want).has(hit.row); // before the core list: the source row of any of its forms counts
  };
  let first = 0,
    top3 = 0;
  const misses = [];
  for (const [q, want] of cases) {
    const got = X.searchAll(q, 14).gen;
    if (typeof want === 'string') assert.ok(rows.has(want), `"${want}" is not a core food (search "${q}")`);
    if (is(got[0], want)) first++;
    else
      misses.push(
        `${q} -> ${got[0] ? got[0].food.n : 'nothing'} (wanted ${typeof want === 'string' ? want : '/' + want.re + '/'})`,
      );
    if (got.slice(0, 3).some(h => is(h, want))) top3++;
  }
  return { first, top3, n: cases.length, misses };
}

test('everyday searches find the right food first', () => {
  const r = score(loadSearch());
  if (process.env.SCORE) {
    const b = score(loadSearch({ core: false }));
    console.log(`before: first ${b.first}/${b.n}, in the first three ${b.top3}/${b.n}`);
    console.log(`after:  first ${r.first}/${r.n}, in the first three ${r.top3}/${r.n}`);
    console.log((process.env.SCORE === 'before' ? b : r).misses.join('\n'));
  }
  assert.ok(r.first / r.n >= 0.95, `right food first for ${r.first} of ${r.n}:\n` + r.misses.join('\n'));
  assert.equal(r.top3, r.n, 'every search has the right food in its first three:\n' + r.misses.join('\n'));
});

test('a form word chooses the form, and a recipe opens on raw', () => {
  const X = loadSearch();
  const top = (q, o) => X.searchAll(q, 5, o).gen[0].food.n;
  assert.equal(top('basmati rice uncooked'), 'Basmati rice, raw');
  assert.equal(top('basmati rice'), 'Basmati rice, boiled');
  assert.equal(top('basmati rice', { rawFirst: true }), 'Basmati rice, raw');
  assert.equal(top('tinned chickpeas'), 'Chickpeas, tinned, drained');
  assert.equal(top('toast'), 'White bread, toasted');
  assert.equal(top('chicken breast cooked'), 'Chicken breast, no skin, grilled');
});

test('a core food is one row: its source rows are folded into it', () => {
  const X = loadSearch();
  const names = X.searchAll('sweet potato', 14).gen.map(x => x.food.n);
  assert.equal(names[0], 'Sweet potato, baked');
  assert.ok(!names.includes('Sweet potato, raw, flesh only'));
});

test('a slip is corrected, and the result says so', () => {
  const X = loadSearch();
  const r = X.searchAll('chiken breast', 5);
  assert.equal(r.meant, 'chicken breast');
  assert.equal(X.searchAll('chicken breast', 5).meant, undefined);
});

test('every figure of a core food is a row of the UK tables or USDA', () => {
  const X = loadSearch();
  const byName = new Map(X.DB.gen.map(r => [r[0], r]));
  for (const c of X.coreList)
    for (const f of c[3]) {
      const r = byName.get(f[2]);
      assert.ok(r, f[2]);
      assert.ok(/^[MFNS]$/.test(f[3]));
    }
});

test('foods-core.json is what core-foods.txt builds', async () => {
  const { build } = await import('../scripts/build-core-foods.mjs');
  const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
  const made = build(
    read('../data/core-foods.txt'),
    JSON.parse(read('../data/foods-uk.json')),
    JSON.parse(read('../../prototype/app/foods-generic.json')),
  );
  assert.equal(JSON.stringify(made) + '\n', read('../data/foods-core.json'));
});

test('a finished word is not the start of another food, but a word still being typed is', () => {
  const X = loadSearch();
  const names = q =>
    X.searchAll(q, 8)
      .gen.filter(x => x.food.core != null)
      .map(x => x.food.n);
  assert.ok(!names('peas').some(n => /barley/i.test(n)), 'peas is not pearl barley');
  assert.ok(!names('crisps').some(n => /crispbread/i.test(n)), 'crisps is not crispbread');
  assert.ok(!names('raisins').some(n => /flour/i.test(n)), 'raisins is not self-raising flour');
  assert.match(names('chick')[0], /^Chicken/);
  assert.match(names('chicken br')[0], /^Chicken breast/);
});

test('an amount typed with the food is not part of its name', () => {
  const X = loadSearch();
  const top = q => X.searchAll(q, 5).gen[0].food.n;
  assert.equal(top('2 eggs'), 'Egg, boiled');
  assert.equal(top('100 g rice'), 'Basmati rice, boiled');
  assert.equal(top('5% mince'), 'Beef mince, 5% fat, browned in the pan');
  assert.equal(top('1% milk'), '1% milk');
});

test('a shared product the server has hidden leaves the device copy, and the scan remembered for it', () => {
  const X = loadSearch();
  const p = {
    barcode: '5391234500017',
    source: 'user',
    name: 'Castlerea Granola',
    brand: '',
    kcal: 450,
    p: 10,
    c: 60,
    f: 18,
  };
  X.sharedKeep([p, { ...p, barcode: '5391234500024', name: 'Another' }]);
  X.store['ember:barcodes'] = { 5391234500017: { n: 'Castlerea Granola' } };
  assert.equal(X.sharedCode('5391234500017').n, 'Castlerea Granola');
  X.sharedKeep([{ barcode: '5391234500017', hidden: true, at: '2026-12-03T20:00:00Z' }]);
  assert.equal(X.sharedCode('5391234500017'), null);
  assert.deepEqual(X.store['ember:barcodes'], {});
  assert.equal(X.sharedCode('5391234500024').n, 'Another');
  // a person who reports one stops seeing it at once
  X.sharedDrop('5391234500024');
  assert.equal(X.sharedCode('5391234500024'), null);
});

test('snacks and drinks are core foods, and drinks are poured in millilitres', () => {
  const X = loadSearch();
  const top = q => X.searchAll(q, 5).gen[0].food;
  assert.equal(top('guinness').n, 'Stout');
  assert.ok(top('guinness').ports.some(([l, g]) => l === '1 pint' && g === 568));
  assert.equal(top('crisps').n, 'Crisps, standard');
  assert.equal(top('cup of tea').n, 'Tea, with semi-skimmed milk');
  // a product of its own is not answered by the everyday drink
  for (const q of ['guinness 0.0', 'coke zero']) assert.ok(!X.searchAll(q, 5).gen.some(x => x.food.core != null), q);
  assert.ok(X.CORE_GROUPS.some(([k, l]) => k === 'snack' && l === 'Snacks and drinks'));
});

/* Branded searches (Tesco, Dunnes, Aldi, Lidl and the names on Irish shelves) have a scorecard of their own:
   each line is a search and what the product and its brand must read like. Add a line when one is found wanting. */
test('branded searches find a product of that brand first', () => {
  const X = loadSearch();
  for (const [k, file] of [
    ['br', 'foods-brands.json'],
    ['more', 'foods-brands-more.json'],
  ]) {
    X.DB[k] = JSON.parse(fs.readFileSync(new URL('../data/' + file, import.meta.url), 'utf8'));
    X.DB.L[k] = X.DB[k].map(r => X.norm(r[0] + ' ' + r[1]));
    X.DB.st[k] = 'ready';
  }
  const cases = JSON.parse(fs.readFileSync(new URL('./brand-searches.json', import.meta.url), 'utf8'));
  let first = 0;
  const misses = [];
  for (const [q, re] of cases) {
    const got = X.searchAll(q, 14).br.map(x => x.food.n + ' [' + x.food.b + ']'),
      want = new RegExp(re, 'i');
    if (got[0] && want.test(got[0])) first++;
    else misses.push(q + ' -> ' + (got[0] || 'nothing'));
    assert.ok(
      got.slice(0, 3).some(g => want.test(g)),
      q + ' has it in the first three: ' + got.slice(0, 3).join(' ; '),
    );
  }
  assert.ok(first / cases.length >= 0.95, `right product first for ${first} of ${cases.length}:\n` + misses.join('\n'));
});
