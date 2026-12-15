// @ts-check
// Email sending, the app's side: the words and the rules of a coach's Email sender screen and of the client's
// switch (build thread 4; owner's approval, 15 December 2026, of "Email sending: the plan":
// https://claude.ai/artifact/NEkATYV9KazwWiGZ9bm6YK). What may be sent, to whom and how many is decided in the
// database (email_add, email_claim); nothing here can send anything. The screens are in 08vn-mail.js.
//
// Every sentence a client or a coach reads here was drafted for the owner and a solicitor to check.

/** the version of the words a client agreed to, kept with their consent record. Change the words, change this */
export const NEWS_WORDING = 'client-news-1';
/**
 * The client's switch, in the words they agree to.
 * @param {string} coach the coach's name
 * @param {boolean} on
 */
export const newsWords = (coach, on) => ({
  title: `Email me news from ${coach || 'my coach'}`,
  sub: on
    ? `On. ${coach || 'Your coach'} may email you news and offers. Turn it off here, or from the link in any of those emails.`
    : `Off. ${coach || 'Your coach'} may email you news and offers only if you turn this on. Emails about your own coaching, such as a booking, do not depend on it.`,
});

/** @typedef {{ on?: boolean, marketing?: boolean, shared?: string | null, from_name?: string, reply_to?: string | null,
 *   reply_ok?: boolean, biz?: string, addr?: string, mode?: string, domain?: string | null, domain_state?: string,
 *   records?: any[], paused_at?: string | null, paused_why?: string | null, first_sent_on?: string | null,
 *   left?: number, sent_today?: number, limits?: Record<string, number>, delivered?: number, complaints?: number,
 *   never?: number, own_room?: boolean }} Sender */

/** what is still missing before this coach can send, in the order to do it */
export function senderMissing(s) {
  const out = [];
  if (!(s.from_name || '').trim()) out.push('your from name');
  if (!s.reply_to) out.push('a reply address');
  else if (!s.reply_ok) out.push('your reply address confirmed');
  if (!(s.biz || '').trim()) out.push('your business name');
  if (!(s.addr || '').trim()) out.push('a contact address');
  return out;
}
/** is the coach's own domain the one in use? Until it is checked, email goes from the shared address */
export const ownInUse = s => s.mode === 'own' && s.domain_state === 'ok' && !!s.domain;

/**
 * Where a coach's sender stands, as one word and one sentence.
 * @param {Sender | null} s
 * @returns {{ k: 'load' | 'off' | 'setup' | 'paused' | 'hold' | 'warn' | 'ready', line: string, say: string }}
 */
export function senderState(s) {
  if (!s) return { k: 'load', line: '', say: '' };
  const miss = senderMissing(s);
  if (s.paused_at) return { k: 'paused', line: 'Paused', say: PAUSED[s.paused_why || 'ember'] || PAUSED.ember };
  if (miss.length)
    return {
      k: 'setup',
      line: 'Not set up',
      say:
        'Still needed: ' +
        miss.join(', ') +
        '.' +
        (s.on ? '' : ' You can set it up now; nothing is sent until Ember switches email on.'),
    };
  if (!s.on)
    return {
      k: 'off',
      line: 'Set up, not switched on',
      say: 'Ember has not switched email on yet. Your details are saved and nothing is sent until it is.',
    };
  if (!s.marketing)
    return {
      k: 'hold',
      line: 'Set up, not switched on',
      say: 'Your sender is ready. Emails to clients and leads are not switched on yet; a test to yourself works.',
    };
  if (senderWarn(s))
    return {
      k: 'warn',
      line: 'Ready, with a warning',
      say: `Your sender is working, but ${pct(complaintRate(s))} of your last ${fmt(Number(s.delivered) || 0)} emails were marked as spam. Ember pauses a sender at ${pct(pauseAt(s))}. Email only people who asked for it, and less often for a while.`,
    };
  return { k: 'ready', line: 'Ready', say: 'Your sender is ready.' };
}
const complaintRate = s => {
  const del = Number(s.delivered) || 0;
  return del ? (Number(s.complaints) || 0) / del : 0;
};
const pauseAt = s => Number((s.limits || {}).pause) || 0.003;
/** complaints have reached the line Ember warns at (0.1% unless the owner's settings say otherwise) */
export function senderWarn(s) {
  return !!s && !s.paused_at && complaintRate(s) >= (Number((s.limits || {}).warn) || 0.001) && complaintRate(s) > 0;
}
/**
 * The coach's bell: a sender that was paused, or one with a warning. Counts and reasons only, never an address.
 * The key carries the day it was paused, so a later pause comes up again.
 * @param {Sender & { err?: number }} s
 * @returns {{ key: string, at: string, s: string }[]}
 */
export function senderBell(s) {
  if (!s || s.err) return [];
  if (s.paused_at)
    return [
      {
        key: 'mlp:' + String(s.paused_at).slice(0, 10),
        at: new Date(Date.parse(s.paused_at) || Date.now()).toISOString(),
        s:
          {
            complaints: 'Paused: too many spam complaints',
            bounces: 'Paused: too many addresses that failed',
            dns: 'Paused: a DNS record has gone missing',
          }[s.paused_why] || 'Paused by Ember',
      },
    ];
  if (senderWarn(s) && senderState(s).k === 'warn')
    return [
      {
        key: 'mlw:' + (Number(s.complaints) || 0),
        at: new Date().toISOString(),
        s: 'Spam complaints are near the line where sending pauses',
      },
    ];
  return [];
}
const PAUSED = {
  complaints:
    'Paused, because too many people marked your emails as spam. Nothing more goes until Ember has looked at it with you. Write to hello@embertrain.com.',
  bounces:
    'Paused, because too many of your emails went to addresses that do not exist. Nothing more goes until Ember has looked at your list with you. Write to hello@embertrain.com.',
  dns: 'Paused, because a DNS record for your domain has gone missing. Put it back, then press Check again, or switch to the shared address.',
  ember: 'Paused by Ember. Write to hello@embertrain.com.',
};

/** the address email comes from, as the coach's contacts see it */
export function fromLine(s) {
  const addr = ownInUse(s) ? 'hello@' + s.domain : s.shared || '';
  return addr ? `${(s.from_name || '').trim() || 'Your name'} <${addr}>` : '';
}

/** today's limit in a sentence: how many are left, and why the figure is what it is */
export function limitWords(s) {
  const l = s.limits || {},
    left = Math.max(0, Number(s.left) || 0),
    sent = Math.max(0, Number(s.sent_today) || 0);
  if (s.paused_at) return 'Nothing can be sent while your sender is paused.';
  const head = `${left.toLocaleString('en-IE')} left today${sent ? `, ${sent.toLocaleString('en-IE')} sent` : ''}.`;
  if (ownInUse(s)) return `${head} On your own domain the limit is ${fmt(l.own)} a day.`;
  const days = Number(l.shared_days) || 14,
    first = s.first_sent_on ? Date.parse(s.first_sent_on + 'T00:00:00Z') : NaN,
    warm = !s.first_sent_on || (Date.now() - first) / 864e5 < days;
  return warm
    ? `${head} A new sender starts at ${fmt(l.shared_first)} a day for ${days} days, then ${fmt(l.shared_after)}: mailbox providers trust a sender that starts slowly.`
    : `${head} The limit on the shared address is ${fmt(l.shared_after)} a day.`;
}
const fmt = n => (Number(n) || 0).toLocaleString('en-IE');

/**
 * What Gmail and Yahoo ask of anyone who sends in bulk, and where this sender stands on each. `ok` null is
 * "not yet known" (nothing delivered yet).
 * @param {Sender} s
 * @returns {{ t: string, sub: string, ok: boolean | null }[]}
 */
export function senderChecks(s) {
  const own = s.mode === 'own' && !!s.domain,
    del = Number(s.delivered) || 0,
    rate = del ? (Number(s.complaints) || 0) / del : 0,
    l = s.limits || {};
  return [
    {
      t: 'Signed by the domain it comes from (SPF, DKIM and DMARC)',
      sub: own
        ? s.domain_state === 'ok'
          ? `${s.domain} is checked.`
          : `${s.domain} is not checked yet, so email goes from the shared address, which is.`
        : s.on
          ? "Ember's shared address is signed for you."
          : "Ember's shared address will be signed for you once email is switched on.",
      ok: own && s.domain_state === 'ok' ? true : s.on ? true : null,
    },
    {
      t: 'One-click unsubscribe in every email',
      sub: 'Ember adds the link and the header, and takes the person off at once. You cannot leave it out.',
      ok: true,
    },
    {
      t: 'Who it is from, and a real address for replies',
      sub: senderMissing(s).length
        ? 'Still needed: ' + senderMissing(s).join(', ') + '.'
        : 'Your name, your business name and contact address are in every email.',
      ok: !senderMissing(s).length,
    },
    {
      t: 'Spam complaints under 0.1%, and never 0.3%',
      sub: !del
        ? 'Nothing delivered yet.'
        : `${pct(rate)} of your last ${fmt(del)} delivered. Ember warns at ${pct(Number(l.warn) || 0.001)} and pauses your sending at ${pct(Number(l.pause) || 0.003)}.`,
      ok: !del ? null : rate < (Number(l.warn) || 0.001),
    },
    {
      t: 'Only people who asked for it',
      sub: 'Ember sends your email only to an address with a record of agreeing, and never to one on your never-email list.',
      ok: true,
    },
  ];
}
const pct = r => (Math.round(r * 10000) / 100).toLocaleString('en-IE') + '%';

/** a DNS record as the screen shows it: what it is for, its type, name and value, each to copy */
export function recordRows(records) {
  return (Array.isArray(records) ? records : [])
    .filter(r => r && r.type && r.value)
    .slice(0, 12)
    .map(r => ({
      what: String(r.what || r.type),
      type: String(r.type).toUpperCase(),
      name: String(r.name || '@'),
      value: String(r.value),
      priority: r.priority == null ? '' : String(r.priority),
      ok: !!r.ok,
    }));
}
/** a domain as it may be typed: no scheme, no path, small letters */
export const domainTyped = t =>
  String(t || '')
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/^.*@/, '')
    .replace(/[/?#].*$/, '')
    .replace(/\.$/, '');

/** why something was refused, for a toast */
export const MAIL_WHY = {
  email_off: 'Ember has not switched email on yet.',
  marketing_off: 'Emails to clients and leads are not switched on yet.',
  no_sender: 'Set your from name, business name and contact address, and confirm your reply address first.',
  bad_address: 'That is not an email address.',
  too_many: 'That is five tests today. Try again tomorrow.',
  too_soon: 'One was sent in the last five minutes. Check your inbox, and your spam folder.',
  suppressed: 'That address cannot be emailed.',
  paused: 'Your sender is paused.',
  bad_domain: 'That is not a domain you can send from. Use one you own, such as mail.yourname.ie.',
  no_room: 'Your own domain cannot be added just now. Email goes from the shared address meanwhile.',
  taken: 'Another coach already sends from that domain.',
  no_domain: 'No domain is set up.',
  service: 'The email service did not answer. Try again in a minute.',
  unreachable: 'That did not work. Check your connection and try again.',
};
export const mailWhy = k => MAIL_WHY[k] || MAIL_WHY.unreachable;

/** why an address is on the never-email list, in words */
export const NEVER_WHY = {
  unsub: 'Unsubscribed',
  complaint: 'Marked an email as spam',
  bounce: 'Address does not exist',
  soft: 'Mailbox kept refusing',
};

/**
 * One call to the mail server function for a signed-in coach (their own domain).
 * @param {{ url: string, key: string, token: () => Promise<string | null>, fetch?: typeof fetch }} access
 * @param {Record<string, unknown>} body
 * @returns {Promise<{ ok: true, data: any } | { ok: false, why: string }>}
 */
export async function mailCall(access, body) {
  const send = access.fetch || ((...a) => fetch(...a));
  try {
    const token = await access.token();
    if (!token) return { ok: false, why: 'unreachable' };
    const res = await send(access.url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, apikey: access.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const out = await res.json().catch(() => null);
    if (res.ok && out) return { ok: true, data: out };
    return { ok: false, why: (out && out.error && out.error.code) || 'unreachable' };
  } catch (e) {
    return { ok: false, why: 'unreachable' };
  }
}
