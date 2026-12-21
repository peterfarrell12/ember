// @ts-check
// The page a lead opens to join a call in Ember (call.html?k=<the key of their own call>), with no account.
// The key is the same one their own call page (lead.html?c=) was given when the call was booked; the
// database checks it (ember_call_* with p_key) and refuses while Ember's switch for the lead's side is off.
// The page loads nothing from any other site: the call goes straight between the two browsers, and only the
// network addresses (stun, or Cloudflare's relay once Ember has its keys) come from Ember's own server.
import { SUPABASE_URL, SUPABASE_KEY } from './app/config.js';
import { mountCall } from './app/callui.js';

const q = new URLSearchParams(location.search);
const key = (q.get('k') || '').slice(0, 80);
const root = /** @type {HTMLElement} */ (document.getElementById('callPage'));

/** The browser test answers for the database and the server with window.__callStand. */
async function rpc(name, args) {
  const stand = /** @type {any} */ (window).__callStand;
  if (stand) return stand.rpc(name, args);
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    cache: 'no-store',
    headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!res.ok) {
    // the database says why in its message (not_found, too_early, over, off...): pass the word on
    const j = await res.json().catch(() => ({}));
    throw { code: String((j && j.message) || 'unreachable') };
  }
  return res.json();
}

async function fn(body) {
  const stand = /** @type {any} */ (window).__callStand;
  if (stand) return stand.fn(body);
  const res = await fetch(`${SUPABASE_URL}/functions/v1/call`, {
    method: 'POST',
    cache: 'no-store',
    headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('unreachable');
  return res.json();
}

let room = /** @type {any} */ (null);
const back = () => {
  location.href = './lead.html?c=' + encodeURIComponent(key);
};

if (!key) {
  root.innerHTML =
    '<div class="call-card"><h2>This link does not open a call</h2><p>Check it, or ask your coach for a new one.</p></div>';
} else
  (async () => {
    // whether the words can be written down at all (Ember's key for the service): asked once, and a failure is no
    const state = await fn({ ask: 'state' }).catch(() => ({}));
    mountCall(root, {
      words: !!(state && state.words),
      api: {
        open: async () => (room = await rpc('ember_call_open', { p_kind: 'sales', p_ref: null, p_key: key })),
        take: after => rpc('ember_call_take', { p_id: room.id, p_key: key, p_after: after }),
        send: (k, b) => rpc('ember_call_send', { p_id: room.id, p_key: key, p_kind: k, p_body: b }),
        consent: (yes, v) => rpc('ember_call_consent', { p_id: room.id, p_key: key, p_yes: yes, p_v: v }),
        leave: () => rpc('ember_call_leave', { p_id: room.id, p_key: key }),
      },
      ice: async () => (await fn({ ask: 'ice', id: room && room.id, key })).ice,
      onClose: back,
    });
  })();
