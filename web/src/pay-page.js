// @ts-check
// The page a payment link opens (pay.html). Nobody is signed in here: the code in the link is what the coach
// sent. It says what the payment is for and who it goes to, then hands over to Stripe's own page, where the
// card is typed. Coming back from Stripe is not proof of payment: the page asks Ember's server, which only
// believes Stripe's signed notice.
import { SUPABASE_URL } from './app/config.js';
import { termsWords } from './app/pay.js';

const FN = SUPABASE_URL + '/functions/v1/pay';
const q = new URLSearchParams(location.search);
const code = q.get('c') || '';
const root = /** @type {HTMLElement} */ (document.getElementById('pay'));

/** @returns {HTMLElement} */
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const day = when => new Date(when).toLocaleDateString('en-IE', { day: 'numeric', month: 'long' });

async function info() {
  const res = await fetch(FN + '?c=' + encodeURIComponent(code) + '&info=1', { cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('unreachable');
  return res.json();
}

function show(r, waiting) {
  root.textContent = '';
  if (!r) {
    root.append(el('h1', '', 'This payment link is not valid'), el('p', '', 'Ask your coach to send you a new one.'));
    return;
  }
  const coach = r.coach_name || 'Your coach';
  root.append(el('h1', '', r.status === 'open' ? coach + ' has asked you to pay' : 'Payment to ' + coach));
  const card = el('div', 'paycard');
  card.append(el('p', 'what', r.name), el('p', 'terms', termsWords(r)));
  if (r.status === 'open' && waiting) card.append(el('p', 'state', 'Thank you. Stripe is confirming your payment.'));
  else if (r.status === 'open' && r.can_pay) {
    const go = /** @type {HTMLAnchorElement} */ (el('a', 'paybtn', 'Continue to payment'));
    go.href = FN + '?c=' + encodeURIComponent(code);
    go.id = 'payGo';
    card.append(go);
  } else if (r.status === 'open')
    card.append(el('p', 'state', 'This cannot be paid just now. Try again later, or ask ' + coach + '.'));
  else if (r.status === 'paid') card.append(el('p', 'state', 'Paid. Thank you.'));
  else if (r.status === 'active')
    card.append(
      el('p', 'state', 'Paid. Thank you.' + (r.period_end ? ' Next payment ' + day(r.period_end) + '.' : '')),
    );
  else if (r.status === 'cancelling')
    card.append(
      el(
        'p',
        'state',
        (r.period_end ? 'Stops on ' + day(r.period_end) + '. ' : 'Stopping. ') + 'No more payments are taken.',
      ),
    );
  else if (r.status === 'late')
    card.append(el('p', 'state', 'The last payment did not go through. Ask ' + coach + ' for a new link.'));
  else card.append(el('p', 'state', 'This link is no longer open.'));
  root.append(card);
  if (q.get('e') === 'later' && r.status === 'open')
    root.append(el('p', 'payalert', "Stripe's payment page could not be opened. Try again in a minute."));
  if (r.status === 'open' && !waiting) {
    root.append(
      el(
        'p',
        'paynote',
        `You pay by card on a secure page run by Stripe, the payment company. Your payment goes to ${coach}, who is the seller. Ember passes the request on and never holds your money or your card details.`,
      ),
    );
    if (r.every !== 'once')
      root.append(
        el(
          'p',
          'paynote',
          `This is taken ${r.every_n > 1 ? 'every ' + r.every_n + ' ' + (r.every === 'week' ? 'weeks' : r.every === 'year' ? 'years' : 'months') : r.every === 'week' ? 'every week' : r.every === 'year' ? 'every year' : 'every month'} until it is stopped. You can stop it at any time: in Ember under You, Payments if you use Ember, or by asking ${coach}.`,
        ),
      );
  }
}

async function start() {
  if (!/^[a-z0-9]{20,64}$/.test(code)) return show(null, false);
  try {
    let r = await info();
    const back = q.get('done') === '1';
    show(r, back);
    // back from Stripe: wait for Stripe's own word to reach Ember, which is usually a few seconds
    for (let i = 0; back && r && r.status === 'open' && i < 20; i++) {
      await new Promise(done => setTimeout(done, 3000));
      r = await info();
      show(r, true);
    }
    if (back && r && r.status === 'open') {
      root.append(
        el(
          'p',
          'paynote',
          'This is taking longer than usual. Stripe emails a receipt when a payment goes through; you can close this page and your coach will be told as soon as it does.',
        ),
      );
    }
  } catch (e) {
    root.textContent = '';
    root.append(
      el('h1', '', 'This could not be loaded'),
      el('p', '', 'Check your connection and open the link again.'),
    );
  }
}
start();
