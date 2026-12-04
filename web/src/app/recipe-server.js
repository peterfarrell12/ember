// @ts-check
// The app's side of the `recipe` server function: read the recipe on a web page. The server fetches the page
// and returns the recipe's name, how many it serves, the minutes, its ingredients as text and the nutrition the
// site gives. The method comes only when `steps` is asked for (a person's own recipe book), and the page's
// words only when `text` is asked for and the page publishes no recipe data.

/**
 * @typedef {{ k: number, p?: number, c?: number, f?: number, fi?: number, su?: number, sf?: number }} SiteNutrition what the site says a serving comes to
 * @typedef {{ found: true, name: string, servings: number | null, ingredients: string[], site: string, mins?: number, nutrition?: SiteNutrition, steps?: string[] } | { found: false, site?: string, title?: string, text?: string }} RecipeRead
 * @param {{ url: string, key: string, token: () => Promise<string | undefined>, fetch?: typeof fetch }} access
 * @param {string} link the page's address
 * @param {{ steps?: boolean, text?: boolean }} [want] steps: the method too; text: the page's words when it has no recipe data
 * @returns {Promise<RecipeRead>} Rejects with { code } when the page could not be read:
 *   not_a_link, page_unreachable, page_refused, personal_limit, session_expired or unreachable.
 */
export async function readRecipe(access, link, want = {}) {
  const send = access.fetch || ((...a) => fetch(...a));
  let res, out;
  try {
    const token = await access.token();
    if (!token) throw 0;
    res = await send(access.url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, apikey: access.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: link, ...(want.steps ? { steps: true } : {}), ...(want.text ? { text: true } : {}) }),
    });
    out = await res.json().catch(() => null);
  } catch (e) {
    throw { code: 'unreachable' };
  }
  if (res.ok && out && out.found === true && Array.isArray(out.ingredients)) return out;
  if (res.ok && out && out.found === false)
    return typeof out.text === 'string' && out.text
      ? { found: false, site: String(out.site || ''), title: String(out.title || ''), text: out.text }
      : { found: false };
  throw { code: (out && out.error && out.error.code) || 'unreachable' };
}
