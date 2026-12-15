// @ts-check
// The page a link in an email opens (email.html). Nobody is signed in here: the key in the link is what the
// email carried. ?u= is the unsubscribe link at the foot of a coach's email: one press stops that coach's
// email to that address, at once. ?c= is the link a coach is sent to confirm the address replies go to.
// The sentences here were drafted for the owner and a solicitor to check.
import { SUPABASE_URL } from './app/config.js';

const FN = SUPABASE_URL + '/functions/v1/mail';
const q = new URLSearchParams(location.search);
const u = q.get('u') || '';
const c = q.get('c') || '';
const root = /** @type {HTMLElement} */ (document.getElementById('mail'));

/** @returns {HTMLElement} */
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
/** @returns {Promise<any>} the answer, null when the key is not one of Ember's */
async function ask(body) {
  const res = await fetch(FN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('unreachable');
  return res.json();
}
function page(title, lines, extra) {
  root.textContent = '';
  root.append(el('h1', '', title));
  const card = el('div', 'paycard');
  for (const l of lines) card.append(el('p', 'say', l));
  if (extra) card.append(extra);
  root.append(card);
}
const down = () =>
  page('That did not work just now', ['Check your connection and open the link again. Nothing has changed.']);

function unsubDone(biz) {
  page('You are unsubscribed', [
    `${biz} will not email you news or offers again.`,
    'If you booked a call or are working with them, you may still get emails about that, such as a booking confirmation.',
    'Changed your mind? If you use Ember, turn it back on under Settings, Your coach. Otherwise ask them to add you again.',
  ]);
}
async function unsub() {
  const r = await ask({ do: 'peek', u });
  if (!r)
    return page('This link is not valid', [
      'It may have been cut short when it was copied. Open it again from the email.',
    ]);
  if (r.done) return unsubDone(r.biz);
  const go = /** @type {HTMLButtonElement} */ (el('button', 'paybtn', 'Unsubscribe'));
  go.id = 'mailGo';
  go.type = 'button';
  go.onclick = async () => {
    go.disabled = true;
    try {
      const d = await ask({ do: 'unsub', u });
      if (d) unsubDone(d.biz);
      else down();
    } catch (_e) {
      down();
    }
  };
  page(
    `Stop email from ${r.biz}?`,
    ['One press and they will not email you news or offers again. You do not need to sign in.'],
    go,
  );
}
async function confirm() {
  const r = await ask({ do: 'confirm', c });
  if (!r)
    return page('This link is not valid', [
      'It works once, for one day. In Ember, open Settings, Messages and calls, Email sender and send yourself a new one.',
    ]);
  page('Your reply address is confirmed', [
    'Replies to the emails you send from Ember Train will come to this address. You can close this page.',
  ]);
}

(async () => {
  try {
    if (/^[0-9a-f]{64}$/.test(u)) await unsub();
    else if (/^[0-9a-f]{64}$/.test(c)) await confirm();
    else
      page('This link is not valid', ['It may have been cut short when it was copied. Open it again from the email.']);
  } catch (_e) {
    down();
  }
})();
