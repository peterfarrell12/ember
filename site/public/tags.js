// Where a visitor came from: the names, for the page (index.html) and the link maker (links.html).
//
// A link to the site carries a source as ?s=ig&t=bio: `s` a word from the list below, `t` a short label of our own.
// The same two things are kept on a lead in Sales (src, src_tag) and on a coach's tracked link, so a source means
// one thing everywhere; the database has the same list (site_src in
// supabase/migrations/20270113100000_site_sources.sql). A word outside the list counts as "other", never as typed.
// No cookie: the first tag of a visit is held in the tab's own memory (sessionStorage) and goes when the tab closes.
(() => {
  const SRC = [
    ['ig', 'Instagram'],
    ['tt', 'TikTok'],
    ['fb', 'Facebook'],
    ['yt', 'YouTube'],
    ['li', 'LinkedIn'],
    ['wa', 'WhatsApp'],
    ['dm', 'A direct message'],
    ['email', 'An email'],
    ['ref', 'A referral'],
    ['partner', 'A partner'],
    ['client', 'A client'],
    ['friend', 'A friend or client'],
    ['gym', 'At the gym'],
    ['search', 'A search online'],
    ['event', 'An event'],
    ['ad', 'An advert'],
    ['qr', 'A QR code'],
    ['story', 'A story'],
    ['post', 'A post'],
    ['bio', 'The link in a bio'],
    ['social', 'Social media'],
    ['other', 'Somewhere else'],
  ];
  // What other tools write in utm_source, as one of ours.
  const UTM = {
    instagram: 'ig', insta: 'ig', tiktok: 'tt', facebook: 'fb', meta: 'fb', youtube: 'yt', linkedin: 'li',
    whatsapp: 'wa', newsletter: 'email', mail: 'email', google: 'search', bing: 'search', duckduckgo: 'search',
  };
  const KEY = 'ember:src';

  /** A word as a source: one of the list, 'other' for anything else, '' for nothing. */
  const srcOf = v => {
    const w = String(v == null ? '' : v).trim().toLowerCase();
    return !w ? '' : SRC.some(x => x[0] === w) ? w : 'other';
  };
  /** A label: small letters, digits and hyphens, 40 at most. */
  const tagOf = v =>
    String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

  /** The source an address carries: ?s= and ?t=, else utm_source and utm_campaign. Null when it carries none. */
  const fromSearch = search => {
    const q = new URLSearchParams(search || '');
    if ((q.get('s') || '').trim()) return { s: srcOf(q.get('s')), t: tagOf(q.get('t')) };
    const u = (q.get('utm_source') || '').trim().toLowerCase();
    if (!u) return null;
    const known = UTM[u] || (SRC.some(x => x[0] === u) ? u : '');
    return known ? { s: known, t: tagOf(q.get('utm_campaign')) } : { s: 'other', t: tagOf(u) };
  };

  /** This visit's source: the first tagged link wins and is kept until the tab closes. */
  const visit = () => {
    try {
      const had = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      if (had && typeof had.s === 'string') return { s: srcOf(had.s), t: tagOf(had.t) };
    } catch {}
    const now = fromSearch(location.search) || { s: '', t: '' };
    try {
      if (now.s) sessionStorage.setItem(KEY, JSON.stringify(now));
    } catch {}
    return now;
  };

  /** A tagged link to the site. */
  const link = (base, s, t) => {
    const src = srcOf(s);
    const tag = src ? tagOf(t) : '';
    return base + (src ? '?s=' + src + (tag ? '&t=' + tag : '') : '');
  };

  window.EmberTags = { SRC, srcOf, tagOf, fromSearch, visit, link };
})();
