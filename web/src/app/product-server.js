// @ts-check
// The app's side of the `product` server function, the shared product database behind a barcode scan.
// lookupBarcode: a barcode the lists shipped with the app do not have. Returns the product's per-100 figures,
// null when nobody knows the barcode, or 'unreachable' when the lookup could not be done just now.
// shareProduct: a product typed from its label, kept for the next person who scans it (never with who added it).
// productsSince: the saved products changed after a time, for the copy the app searches on the device.

/**
 * @param {{ url: string, key: string, token: () => Promise<string | undefined>, fetch?: typeof fetch }} access
 * @param {string} barcode
 */
export async function lookupBarcode(access, barcode) {
  const send = access.fetch || ((...a) => fetch(...a));
  try {
    const token = await access.token();
    if (!token) return 'unreachable';
    const res = await send(access.url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, apikey: access.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ barcode }),
    });
    const out = await res.json().catch(() => null);
    if (!res.ok || !out) return 'unreachable';
    return out.found === true ? out : null;
  } catch (e) {
    return 'unreachable';
  }
}

/** @param {{ url: string, key: string, token: () => Promise<string | undefined>, fetch?: typeof fetch }} access */
async function post(access, body) {
  const send = access.fetch || ((...a) => fetch(...a));
  const token = await access.token();
  if (!token) return null;
  const res = await send(access.url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, apikey: access.key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const out = await res.json().catch(() => null);
  return res.ok ? out : null;
}

/**
 * What of a saved food is shared: the product as its label gives it, per 100 g, and nothing about the person
 * (no amounts, no meals, no dates). Null for a food that cannot be shared: no barcode, no weight, or a label
 * whose calories do not square with its protein, carbohydrate and fat.
 * @param {{ n: string, b?: string, k: number, p: number, c: number, f: number, fi?: number, su?: number | null, sf?: number | null, na?: number | null, ports?: [string, number][], code?: string, nog?: boolean }} food
 */
export function shareable(food) {
  // without leading zeros, as a scan asks for it
  const code = String((food && food.code) || '')
    .replace(/\D/g, '')
    .replace(/^0+/, '');
  if (!food || food.nog || code.length < 8 || code.length > 14 || !String(food.n || '').trim()) return null;
  const made = 4 * food.p + 4 * food.c + 9 * food.f;
  if (!(food.k >= 0) || made > food.k * 1.25 + 25 || (food.k > 50 && made < food.k * 0.5)) return null;
  const port = l => ((food.ports || []).find(x => x[0] === l) || [])[1];
  const serving = (food.ports || []).find(x => x[0] !== '1 pack');
  return {
    barcode: code,
    name: String(food.n).trim().slice(0, 80),
    brand: String(food.b || '')
      .trim()
      .slice(0, 40),
    kcal: food.k,
    p: food.p,
    c: food.c,
    f: food.f,
    fi: food.fi ?? null,
    su: food.su ?? null,
    sf: food.sf ?? null,
    salt: food.na == null ? null : Math.round(food.na / 4) / 100,
    serving_g: serving ? serving[1] : null,
    pack_g: port('1 pack') || null,
  };
}

/**
 * @param {Parameters<typeof post>[0]} access
 * @param {Parameters<typeof shareable>[0]} food
 * @returns {Promise<'added' | 'kept' | null>} null when it was not shared
 */
export async function shareProduct(access, food) {
  const add = shareable(food);
  if (!add) return null;
  try {
    const out = await post(access, { add });
    return out && (out.saved === 'added' || out.saved === 'kept') ? out.saved : null;
  } catch (e) {
    return null;
  }
}

/**
 * @param {Parameters<typeof post>[0]} access
 * @param {string} since an ISO time, or '' for everything
 * @returns {Promise<{ products: any[], more: boolean } | null>}
 */
export async function productsSince(access, since) {
  try {
    const out = await post(access, { since: since || '' });
    return out && Array.isArray(out.products) ? { products: out.products, more: !!out.more } : null;
  } catch (e) {
    return null;
  }
}
