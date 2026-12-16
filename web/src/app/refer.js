// @ts-check
/* A client's referral link (Marketing B3 of "Marketing: the research and the improved feature set",
   https://claude.ai/artifact/UevdTFhRDz1WmtVJyPcZsU): the words and the small rules. The screens are
   08wo-refer.js, the database supabase/migrations/20270215100000_marketing_refer.sql.

   Built with FEATURES.referLink off: whether it is offered at all, every sentence a client reads here and
   the coach's thank-you line are the owner's decision (decision 5 of that report). The rules that hold:
   the link carries a random token and never a name; the client is told a number and never who; Ember pays
   nothing, promises nothing and tracks no reward; nothing here is pushed or nagged. */

const SITE = 'https://embertrain.com';

/** the client's own link to their coach's page */
export const referLink = (slug, token) =>
  slug && /^r[0-9a-f]{20}$/.test(String(token || '')) ? `${SITE}/${slug}?by=${token}` : '';

/** how many got in touch through it, in words; nothing for none, since a nought is nothing to tell */
export const referCount = n =>
  n > 0 ? `${n === 1 ? '1 person has' : n + ' people have'} got in touch through your link` : '';

/** what the server answered, made safe: null when there is nothing to share */
export function referState(r) {
  if (!r || typeof r !== 'object' || !r.slug) return null;
  const token = /^r[0-9a-f]{20}$/.test(String(r.token || '')) ? String(r.token) : '';
  return {
    slug: String(r.slug),
    coach: String(r.coach || '').slice(0, 80),
    line: String(r.line || '').slice(0, 140),
    on: !!token,
    token,
    n: Math.max(0, Math.floor(+r.n || 0)),
  };
}

/** the words on the Hub tile and the sheet; drafts for the owner to check */
export const REFER_WORDS = {
  title: 'Share your coach',
  tileOff: 'A link of your own to pass on',
  tileOn: 'Your link is ready to pass on',
  about: who =>
    `If someone you know is looking for a coach, you can send them ${who}’s page with a link of your own. ${who} sees that they came through you, by your first name and the first letter of your surname.`,
  make: 'Make my link',
  told: 'You are told how many people got in touch through your link, never who.',
  ember: who =>
    `Ember gives nothing for this and keeps no tally of rewards. Anything ${who} offers is between the two of you.`,
  off: 'Switch my link off',
  offSay: 'Your link stops working for good. If you switch it on again you get a new one.',
  lineHint: 'Shown to a client beside their own link. Ember gives no reward and does not check yours.',
  shareText: who => `${who} coaches me. This is their page:`,
};
