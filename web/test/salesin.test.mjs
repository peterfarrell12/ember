// Sales round 3, ways in: the rules in salesin.js (a profile from its link, a shared chat, a picked contact, a
// Stripe price as a package) and the contact bridge in contacts.js outside the phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  profileFrom,
  nameFromShare,
  shareLead,
  splitName,
  contactLead,
  stripeEvery,
  stripeRow,
  stripeOffer,
} from '../src/app/salesin.js';
import { chatWho } from '../src/app/salesnext.js';
import { shareIn } from '../src/app/share.js';
import { slOfferClean, slOffersOf } from '../src/app/salesclose.js';
import { contactsHere, pickContact } from '../src/app/contacts.js';

test('a profile is read from its link only, and a post, a reel or a group is not a profile', () => {
  assert.deepEqual(profileFrom('https://www.instagram.com/Aoife.Runs?igsh=abc'), {
    net: 'ig',
    user: 'aoife.runs',
    url: 'https://www.instagram.com/aoife.runs/',
  });
  assert.equal(profileFrom('https://www.instagram.com/p/C1234/'), null);
  assert.equal(profileFrom('https://www.instagram.com/reel/C1234/'), null);
  assert.equal(profileFrom('https://www.instagram.com/stories/aoife/123'), null);
  assert.equal(profileFrom('https://www.tiktok.com/@conor.fit').net, 'tt');
  assert.equal(profileFrom('https://www.tiktok.com/@conor.fit/video/123'), null);
  assert.equal(profileFrom('https://www.facebook.com/profile.php?id=1000123456').user, '1000123456');
  assert.equal(profileFrom('https://www.facebook.com/groups/runners'), null);
  assert.equal(profileFrom('https://www.linkedin.com/in/sarah-byrne-123').net, 'li');
  assert.equal(profileFrom('https://x.com/home'), null);
  assert.equal(profileFrom('https://x.com/sarahb').url, 'https://x.com/sarahb');
  assert.equal(profileFrom('https://www.bbcgoodfood.com/recipes/stew'), null);
  assert.equal(profileFrom('javascript:alert(1)'), null);
  assert.equal(profileFrom('https://user:pw@instagram.com/aoife'), null);
});

test('the name a social app puts in its words, and nothing guessed when it does not', () => {
  assert.deepEqual(nameFromShare('Check out Aoife Brennan (@aoife.runs) on Instagram'), {
    first: 'Aoife',
    last: 'Brennan',
  });
  assert.deepEqual(nameFromShare('See Síle Ní Bhriain (@sile) on Instagram'), { first: 'Síle', last: 'Ní Bhriain' });
  assert.deepEqual(nameFromShare('https://www.instagram.com/aoife.runs'), { first: '', last: '' });
  assert.deepEqual(nameFromShare('Check out 100% GAINS!!! (@gains) on Instagram'), { first: '', last: '' });
});

test('a share is a profile, a chat between two people, or nothing for Sales', () => {
  const p = shareLead(
    shareIn({ text: 'Check out Aoife Brennan (@aoife.runs) on Instagram https://www.instagram.com/aoife.runs?igsh=x' }),
  );
  assert.equal(p.kind, 'profile');
  assert.equal(p.user, 'aoife.runs');
  assert.equal(p.first, 'Aoife');
  // a recipe link goes on to the recipe reader
  assert.equal(shareLead(shareIn({ url: 'https://www.bbcgoodfood.com/recipes/stew' })), null);
  // shareIn keeps the words only for a social link, so a recipe's share is as it was
  assert.equal('said' in shareIn({ url: 'https://example.org/r', text: 'Great recipe' }), false);
  const chat = shareLead(
    shareIn({
      text: '[12/12/2026, 19:40:01] Conor Walsh: Hey, Paddy said you helped him\n[12/12/2026, 19:41:12] Me: Happy to help! What are you after?\n[12/12/2026, 19:43:00] Conor Walsh: 3 months',
    }),
  );
  assert.equal(chat.kind, 'chat');
  assert.deepEqual(chat.names, ['Conor Walsh', 'Me']);
  assert.equal(chat.ch, 'wa');
  // three people, or words that are not a chat, are not taken
  assert.deepEqual(chatWho('A: hi\nB: hello\nC: hey there'), []);
  assert.equal(
    shareLead(shareIn({ text: 'A long note about a stew with lentils, carrots, onions and a good stock' })),
    null,
  );
  assert.equal(shareLead(null), null);
});

test('a contact picked from the phone is a first name, a last name, one number and one email', () => {
  assert.deepEqual(
    contactLead({ given: 'Sarah', family: 'Byrne', phones: ['(087) 123-4567'], emails: ['SARAH@x.ie'] }),
    {
      first: 'Sarah',
      last: 'Byrne',
      phone: '087 1234567',
      email: 'sarah@x.ie',
    },
  );
  assert.deepEqual(contactLead({ name: 'Conor Walsh', phones: [], emails: ['not an email'] }), {
    first: 'Conor',
    last: 'Walsh',
    phone: '',
    email: '',
  });
  assert.equal(contactLead({ name: '' }), null);
  assert.equal(contactLead(null), null);
  assert.deepEqual(splitName('  Mary  Kate   Byrne '), { first: 'Mary', last: 'Kate Byrne' });
});

test('outside the phone with no picker there is no contacts button, and nothing is picked', async () => {
  assert.equal(contactsHere(), false);
  assert.equal(await pickContact(), null);
  globalThis.__emberContacts = { pick: async () => ({ name: 'Aoife Brennan', phones: ['0871234567'] }) };
  assert.equal(contactsHere(), true);
  assert.equal((await pickContact()).name, 'Aoife Brennan');
  globalThis.__emberContacts = { pick: async () => ({}) };
  assert.equal(await pickContact(), null);
  delete globalThis.__emberContacts;
});

test('a Stripe price as a package: as Stripe holds it, and one Ember cannot read plainly is left', () => {
  assert.equal(stripeEvery({ recurring: null }), 'full');
  assert.equal(stripeEvery({ recurring: { interval: 'month', count: 1 } }), 'month');
  assert.equal(stripeEvery({ recurring: { interval: 'month', count: 3 } }), '3mo');
  assert.equal(stripeEvery({ recurring: { interval: 'year', count: 1 } }), '12mo');
  assert.equal(stripeEvery({ recurring: { interval: 'day', count: 1 } }), '');
  const once = stripeRow({ id: 'price_abc123', name: '12-week transformation', amount: 60000, currency: 'eur' });
  assert.deepEqual(once, {
    id: 'price_abc123',
    n: '12-week transformation',
    amount: 600,
    cur: 'EUR',
    every: 'full',
    had: false,
    why: '',
  });
  assert.match(stripeRow({ id: 'price_x12345', name: 'Tip', amount: null }).why, /no fixed amount/);
  assert.match(stripeRow({ id: 'price_x12345', name: '', amount: 100 }).why, /no name/);
  assert.match(
    stripeRow({ id: 'price_x12345', name: 'Daily', amount: 100, recurring: { interval: 'day', count: 1 } }).why,
    /repeats/,
  );
  assert.equal(stripeRow({ id: 'price_abc123', name: 'A', amount: 1 }, [{ sp: 'price_abc123' }]).had, true);
  // one payment is worth what it costs; a repeating price is a fee and how often
  const a = slOfferClean(stripeOffer(once, 'https://buy.stripe.com/test_1'));
  assert.equal(a.value, 600);
  assert.equal(a.sp, 'price_abc123');
  assert.equal(a.pay, 'https://buy.stripe.com/test_1');
  const monthly = stripeOffer(
    stripeRow({
      id: 'price_m12345',
      name: 'Monthly coaching',
      amount: 15000,
      recurring: { interval: 'month', count: 1 },
    }),
    'https://buy.stripe.com/test_2',
  );
  assert.equal(monthly.value, '');
  assert.equal(monthly.fee, '150');
  assert.equal(monthly.every, 'month');
  // the price id is kept only when it is one
  assert.equal('sp' in slOfferClean({ n: 'Typed by hand', sp: 'nope' }), false);
  assert.equal(slOffersOf({ offers: [stripeOffer(once, '')] })[0].sp, 'price_abc123');
});

test('a long Stripe name is cut at a word, with an ellipsis', async () => {
  const { cutName } = await import('../src/app/salesin.js');
  const n = cutName('Twelve weeks of online coaching with a weekly check-in and a full nutrition plan');
  assert.ok(n.length <= 60 && n.endsWith('…') && !/ \S{1,2}…$/.test(n), n);
  assert.equal(cutName('Monthly coaching'), 'Monthly coaching');
});
