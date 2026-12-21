// @ts-check
/* ================= Sales, rebuilt: round 3, ways in =================
   Owner's approval, 17 December 2026, "Approve as recommended", of "Sales, rebuilt: the plan":
   https://claude.ai/artifact/Tz1icb82zw2t6CNXqP98Tp (round 3, decisions 3 and 4). The screens are in
   08vz-salesin.js.

   The rules, all worked out on the device and never by Ember AI:
   - a profile shared from Instagram, TikTok, Facebook, LinkedIn or X is read from its address only: Ember opens
     nothing on that site, reads no picture and asks it nothing;
   - a chat shared as text is two people talking, or it is not a chat; which of the two is the lead is asked;
   - a contact picked from the phone gives a name, a number and an email address, and only that one contact;
   - a package brought in from Stripe is the coach's own price on their own Stripe account, copied as Stripe
     holds it: nothing is worked out, and a price Ember cannot read plainly is listed and not brought in. */
import { igKey, emailOk } from './sales.js';
import { chatWho } from './salesnext.js';

/* ---------- a profile shared from another app ---------- */
/** The networks a profile can be shared from, with the source word (SL_SRC) a new lead from there gets. */
export const SOCIAL = /** @type {const} */ ([
  ['ig', 'Instagram'],
  ['tt', 'TikTok'],
  ['fb', 'Facebook'],
  ['li', 'LinkedIn'],
  ['x', 'X'],
]);
export const socialWord = k => (SOCIAL.find(x => x[0] === k) || ['', ''])[1];
// a path on Instagram that is a page of the site's own, never a person
const IG_NOT = new Set([
  'p',
  'reel',
  'reels',
  'stories',
  'explore',
  'accounts',
  'direct',
  'tv',
  'about',
  'legal',
  'developer',
  's',
]);
const FB_NOT = new Set([
  'groups',
  'pages',
  'events',
  'watch',
  'marketplace',
  'share',
  'story.php',
  'photo.php',
  'reel',
  'login',
]);
const X_NOT = new Set(['home', 'i', 'search', 'explore', 'intent', 'share', 'hashtag', 'settings', 'messages']);

/**
 * A person's profile from a link to it, or null when the link is not one (a post, a reel, a group, another site).
 * @param {string} s @returns {{ net: 'ig' | 'tt' | 'fb' | 'li' | 'x', user: string, url: string } | null}
 */
export function profileFrom(s) {
  let u;
  try {
    u = new URL(String(s || '').trim());
  } catch (e) {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m|mobile|vm)\./, ''),
    parts = u.pathname.split('/').filter(Boolean);
  const out = (net, user, url) => (user ? { net, user, url } : null);
  if (host === 'instagram.com' || host === 'instagr.am') {
    if (parts.length !== 1 || IG_NOT.has(parts[0].toLowerCase())) return null;
    const user = igKey(parts[0]);
    return out('ig', user, 'https://www.instagram.com/' + user + '/');
  }
  if (host === 'tiktok.com') {
    if (parts.length !== 1 || !/^@[A-Za-z0-9._]{2,24}$/.test(parts[0])) return null;
    const user = parts[0].slice(1).toLowerCase();
    return out('tt', user, 'https://www.tiktok.com/@' + user);
  }
  if (host === 'facebook.com' || host === 'fb.com') {
    if (parts[0] === 'profile.php') {
      const id = u.searchParams.get('id') || '';
      return /^\d{5,20}$/.test(id) ? out('fb', id, 'https://www.facebook.com/profile.php?id=' + id) : null;
    }
    if (parts.length !== 1 || FB_NOT.has(parts[0].toLowerCase()) || !/^[A-Za-z0-9.]{5,50}$/.test(parts[0])) return null;
    return out('fb', parts[0], 'https://www.facebook.com/' + parts[0]);
  }
  if (host === 'linkedin.com') {
    if (parts.length !== 2 || parts[0] !== 'in' || !/^[A-Za-z0-9-]{3,100}$/.test(parts[1])) return null;
    return out('li', parts[1], 'https://www.linkedin.com/in/' + parts[1]);
  }
  if (host === 'x.com' || host === 'twitter.com') {
    if (parts.length !== 1 || X_NOT.has(parts[0].toLowerCase()) || !/^[A-Za-z0-9_]{1,15}$/.test(parts[0])) return null;
    return out('x', parts[0], 'https://x.com/' + parts[0]);
  }
  return null;
}

/**
 * The name a share from a social app puts in its words ("Check out Aoife Brennan (@aoife.runs) on Instagram"),
 * split into first and last; empty when the words do not say it plainly.
 * @param {string} text @returns {{ first: string, last: string }}
 */
export function nameFromShare(text) {
  const t = String(text || '').replace(/\s+/g, ' ');
  const m =
    t.match(/(?:check out|see)\s+([^()@\n]{2,60}?)\s*\(@[A-Za-z0-9._]{1,30}\)/i) ||
    t.match(/^([^()@\n:]{2,60}?)\s*\(@[A-Za-z0-9._]{1,30}\)/);
  const words = m
    ? m[1]
        .replace(/['’]s\b.*$/, '')
        .trim()
        .split(' ')
        .filter(w => /^\p{L}[\p{L}'’.-]*$/u.test(w))
    : [];
  if (!words.length || words.length > 4) return { first: '', last: '' };
  return { first: words[0].slice(0, 40), last: words.slice(1).join(' ').slice(0, 40) };
}

/**
 * What a share is, for Sales: a person's profile, a chat between two people, or neither (a recipe, a page).
 * `got` is what shareIn in share.js made of it.
 * @param {{ kind: string, link?: string, text?: string, said?: string } | null} got
 */
export function shareLead(got) {
  if (!got) return null;
  if (got.kind === 'link' && got.link) {
    const p = profileFrom(got.link);
    return p ? { kind: 'profile', ...p, ...nameFromShare(got.said || '') } : null;
  }
  if (got.kind === 'text' && got.text) {
    const names = chatWho(got.text);
    // a WhatsApp export carries its own time stamps; anything else is taken as Instagram's or another app's
    const wa = /^\s*\[?\d{1,4}[./-]\d{1,2}[./-]\d{1,4},?\s+\d{1,2}[:.]\d{2}/m.test(got.text);
    return names.length === 2 ? { kind: 'chat', names, text: got.text, ch: wa ? 'wa' : 'other' } : null;
  }
  return null;
}

/** First and last name from a chat speaker's name or a contact's ("Aoife Brennan" -> Aoife, Brennan). */
export function splitName(n) {
  const w = String(n || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  return { first: (w[0] || '').slice(0, 40), last: w.slice(1).join(' ').slice(0, 40) };
}

/* ---------- a contact picked from the phone ---------- */
/**
 * A picked contact as the fields of a lead. The picker hands over one contact the person chose; nothing else
 * from the phone's contacts is read.
 * @param {{ name?: string, given?: string, family?: string, phones?: string[], emails?: string[] } | null} c
 */
export function contactLead(c) {
  if (!c) return null;
  const named =
    c.given || c.family
      ? { first: String(c.given || '').trim(), last: String(c.family || '').trim() }
      : splitName(c.name);
  const phone =
      (Array.isArray(c.phones) ? c.phones : [])
        .map(p =>
          String(p || '')
            .replace(/[^0-9+ ]/g, '')
            .trim(),
        )
        .find(p => p.replace(/\D/g, '').length >= 6) || '',
    email =
      (Array.isArray(c.emails) ? c.emails : [])
        .map(e =>
          String(e || '')
            .trim()
            .toLowerCase(),
        )
        .find(emailOk) || '';
  const first = named.first.slice(0, 40) || (named.last ? named.last.slice(0, 40) : '');
  if (!first) return null;
  return {
    first,
    last: named.first ? named.last.slice(0, 40) : '',
    phone: phone.slice(0, 24),
    email: email.slice(0, 120),
  };
}

/* ---------- packages brought in from Stripe ---------- */
/** How often a Stripe price repeats, as Money's word for it (TERM_EVERY's keys), or '' when it is not one of them. */
export function stripeEvery(p) {
  const r = p && p.recurring;
  if (!r) return 'full';
  const n = Number(r.count) || 1;
  if (r.interval === 'week' && n === 1) return 'week';
  if (r.interval === 'week' && n === 4) return '4wk';
  if (r.interval === 'month') return n === 1 ? 'month' : n === 3 ? '3mo' : n === 6 ? '6mo' : n === 12 ? '12mo' : '';
  if (r.interval === 'year' && n === 1) return '12mo';
  return '';
}
/**
 * A price on the coach's Stripe account as a line to choose from: whether it can be brought in, and why not.
 * @param {{ id: string, name?: string, amount?: number | null, currency?: string, recurring?: { interval: string, count?: number } | null }} p
 * @param {{ sp?: string }[]} have the offers already kept
 */
/** A name longer than an offer's 60 characters, cut at a word with "…" so it never stops mid-word. */
export function cutName(n) {
  if (n.length <= 60) return n;
  const head = n.slice(0, 59);
  const sp = head.lastIndexOf(' ');
  return (sp > 30 ? head.slice(0, sp) : head).replace(/[\s,.;:-]+$/, '') + '…';
}
export function stripeRow(p, have = []) {
  const amount = Number(p && p.amount);
  const every = stripeEvery(p);
  const why =
    !p || !/^price_[A-Za-z0-9]+$/.test(String(p.id || ''))
      ? 'Not a price Ember can read.'
      : !String(p.name || '').trim()
        ? 'It has no name on Stripe.'
        : !(amount > 0)
          ? 'It has no fixed amount (a customer chooses what to pay), so it is left on Stripe.'
          : !every
            ? 'It repeats in a way Ember does not keep yet.'
            : '';
  return {
    id: String((p && p.id) || ''),
    n: cutName(String((p && p.name) || '').trim()),
    amount: amount > 0 ? amount / 100 : null,
    cur: String((p && p.currency) || 'eur').toUpperCase(),
    every,
    had: have.some(o => o && o.sp === (p && p.id)),
    why,
  };
}
/**
 * An offer (what Sales and Money call a package) from a price brought in, with the payment link Ember made for
 * it on the coach's own account. One payment: worth what it costs, paid in one. Repeating: a fee, how often.
 * @param {ReturnType<typeof stripeRow>} row @param {string} url
 */
export function stripeOffer(row, url) {
  const once = row.every === 'full';
  return {
    id: '',
    n: row.n,
    value: once ? String(row.amount) : '',
    months: '',
    inst: 1,
    dep: '',
    pkg: '',
    prog: '',
    pay: url || '',
    fee: once ? '' : String(row.amount),
    every: once ? 'month' : row.every,
    sp: row.id,
  };
}
