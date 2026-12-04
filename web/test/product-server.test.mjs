// Unit tests for the app's side of the barcode lookup. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupBarcode, shareable, shareProduct, productsSince } from '../src/app/product-server.js';

const reply = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const access = (fetch, token = 'tok') => ({
  url: 'https://x.test/functions/v1/product',
  key: 'pub',
  token: async () => token,
  fetch,
});

test('a known barcode comes back as a product; an unknown one as null', async () => {
  let seen;
  const found = await lookupBarcode(
    access(async (url, init) => ((seen = { url, init }), reply(200, { found: true, name: 'Snickers', kcal: 481 }))),
    '5000159461122',
  );
  assert.equal(found.name, 'Snickers');
  assert.deepEqual(JSON.parse(seen.init.body), { barcode: '5000159461122' });
  assert.equal(seen.init.headers.Authorization, 'Bearer tok');
  assert.equal(
    await lookupBarcode(
      access(async () => reply(200, { found: false })),
      '5000159461122',
    ),
    null,
  );
});

test('any failure is reported as unreachable, which the app shows as "try again", never as "not found"', async () => {
  assert.equal(
    await lookupBarcode(
      access(async () => reply(502, { error: { code: 'upstream_error' } })),
      '1',
    ),
    'unreachable',
  );
  assert.equal(
    await lookupBarcode(
      access(async () => Promise.reject(new TypeError('Failed to fetch'))),
      '1',
    ),
    'unreachable',
  );
  assert.equal(
    await lookupBarcode(
      access(async () => new Response('not json', { status: 200 })),
      '1',
    ),
    'unreachable',
  );
  assert.equal(
    await lookupBarcode(
      access(async () => reply(200, { found: true }), ''),
      '1',
    ),
    'unreachable',
  );
});

const mine = {
  n: ' Castlerea Granola ',
  b: 'Local',
  k: 452,
  p: 10.2,
  c: 60,
  f: 17.5,
  na: 120,
  ports: [
    ['1 serving', 45],
    ['1 pack', 500],
  ],
  code: '5391234567890',
  src: 'L',
};

test('what is shared of a saved food is the product alone: per-100 figures, its serving and its pack', () => {
  assert.deepEqual(shareable(mine), {
    barcode: '5391234567890',
    name: 'Castlerea Granola',
    brand: 'Local',
    kcal: 452,
    p: 10.2,
    c: 60,
    f: 17.5,
    fi: null,
    su: null,
    sf: null,
    salt: 0.3,
    serving_g: 45,
    pack_g: 500,
  });
});

test('a food with no barcode, no weight or figures that do not add up is not shared', () => {
  assert.equal(shareable({ ...mine, code: '' }), null);
  assert.equal(shareable({ ...mine, code: '123' }), null);
  assert.equal(shareable({ ...mine, nog: true }), null);
  assert.equal(shareable({ ...mine, n: ' ' }), null);
  assert.equal(shareable({ ...mine, k: 45 }), null);
  assert.equal(shareable(null), null);
});

test('sharing a product says whether it was added or one was already there, and fails quietly', async () => {
  let seen;
  const ok = await shareProduct(
    access(async (url, init) => ((seen = JSON.parse(init.body)), reply(200, { saved: 'added' }))),
    mine,
  );
  assert.equal(ok, 'added');
  assert.deepEqual(Object.keys(seen), ['add']);
  assert.equal(seen.add.barcode, '5391234567890');
  assert.equal(
    await shareProduct(
      access(async () => reply(200, { saved: 'kept' })),
      mine,
    ),
    'kept',
  );
  let asked = 0;
  assert.equal(
    await shareProduct(
      access(async () => (asked++, reply(200, {}))),
      { ...mine, code: '' },
    ),
    null,
  );
  assert.equal(asked, 0, 'nothing is sent for a food that cannot be shared');
  assert.equal(
    await shareProduct(
      access(async () => reply(429, { error: { code: 'too_many' } })),
      mine,
    ),
    null,
  );
  assert.equal(
    await shareProduct(
      access(async () => Promise.reject(new TypeError('Failed to fetch'))),
      mine,
    ),
    null,
  );
});

test('the device copy asks for products changed since a time, and nothing else is sent', async () => {
  let seen;
  const out = await productsSince(
    access(
      async (url, init) => ((seen = JSON.parse(init.body)), reply(200, { products: [{ name: 'A' }], more: true })),
    ),
    '2026-12-01T00:00:00Z',
  );
  assert.deepEqual(seen, { since: '2026-12-01T00:00:00Z' });
  assert.deepEqual(out, { products: [{ name: 'A' }], more: true });
  assert.equal(
    await productsSince(
      access(async () => reply(500, {})),
      '',
    ),
    null,
  );
  assert.equal(
    await productsSince(
      access(async () => reply(200, {}), ''),
      '',
    ),
    null,
  );
});
