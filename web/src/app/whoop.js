// @ts-check
// The app's side of the `whoop` server function. The person signs in to WHOOP on WHOOP's own page; the
// server keeps the connection and fetches their days. The app never holds a WHOOP token or Ember's WHOOP
// secret: it only asks the server to start, to sync, or to disconnect.

/**
 * @param {{ url: string, key: string, token: () => Promise<string | undefined>, fetch?: typeof fetch }} access
 * @param {'start' | 'sync' | 'status' | 'disconnect'} action
 * @param {Record<string, any>} [extra]
 * @returns {Promise<any>} Rejects with { code }: not_set_up, not_connected, reconnect, whoop_busy,
 *   whoop_unreachable, session_expired or unreachable.
 */
export async function whoopCall(access, action, extra = {}) {
  const send = access.fetch || ((...a) => fetch(...a));
  let res, out;
  try {
    const token = await access.token();
    if (!token) throw 0;
    res = await send(access.url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, apikey: access.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...extra }),
    });
    out = await res.json().catch(() => null);
  } catch (e) {
    throw { code: 'unreachable' };
  }
  if (res.ok && out) return out;
  throw { code: (out && out.error && out.error.code) || 'unreachable' };
}

/** What the redirect back from WHOOP says: 'ok', 'declined' or 'failed'; null if the address is not one. */
export function whoopResult(address) {
  const m = /(?:#whoop=|[?&]result=)(ok|declined|failed)\b/.exec(String(address || ''));
  if (!m) return null;
  return /^ie\.ember\.app:\/\/whoop/.test(address) || /#whoop=/.test(address)
    ? /** @type {'ok' | 'declined' | 'failed'} */ (m[1])
    : null;
}
