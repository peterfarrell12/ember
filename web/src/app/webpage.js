// @ts-check
// A coach's page on the web, at embertrain.com/<address> (build thread 3, Marketing M1 to M3, M7, M10 to M13, M15,
// M16, M20, M23 to M29): the rules, so they can be tested on their own. The screens are in 08vu-webpage.js; the
// page itself is drawn by the site's Worker (site/src/page.js), from what the database lets anyone read
// (coach_page_web in supabase/migrations/20270114110000_coach_page_web.sql).
//
// Nothing here reads a client's data. A visit is counted by the database as a number a link a day; an enquiry
// from the page is a lead in the Sales area, with the link it came through as its first source.

export const WEB_SITE = 'https://embertrain.com';

/** The page's sections, with the headings a visitor reads (the same as SECTION_TITLES in site/src/page.js). */
export const WP_SECS = /** @type {const} */ ([
  ['about', 'About', 'Who you are and how you coach', 600],
  ['who', 'Who it is for', 'The people you help most, in a few lines', 400],
  ['offers', 'What I offer', 'Online coaching, programmes, in person', 600],
  ['how', 'How it works', 'A first call, a plan within the week, a check-in every Sunday', 800],
]);
const SEC_KEYS = WP_SECS.map(s => s[0]);

/** The coach's order of sections, every section once, any unknown left out. */
export function wpOrder(ord) {
  const out = (Array.isArray(ord) ? ord : []).filter((k, i, a) => SEC_KEYS.includes(k) && a.indexOf(k) === i);
  for (const k of SEC_KEYS) if (!out.includes(k)) out.push(k);
  return out;
}

/** Move a section one place up (-1) or down (1). */
export function wpMove(ord, k, dir) {
  const o = wpOrder(ord),
    i = o.indexOf(k),
    j = i + dir;
  if (i < 0 || j < 0 || j >= o.length) return o;
  [o[i], o[j]] = [o[j], o[i]];
  return o;
}

/** Where a tracked link was shared, as one of the Sales area's source keys (SL_SRC), with the words for it. */
export const WP_CH = /** @type {const} */ ([
  ['ig', 'Instagram'],
  ['tt', 'TikTok'],
  ['fb', 'Facebook'],
  ['yt', 'YouTube'],
  ['wa', 'WhatsApp'],
  ['li', 'LinkedIn'],
  ['email', 'Email'],
  ['bio', 'Link in bio'],
  ['story', 'A story'],
  ['post', 'A post'],
  ['qr', 'QR code'],
  ['ad', 'An ad'],
  ['event', 'An event'],
  ['gym', 'The gym'],
  ['partner', 'A partner'],
  ['client', 'A client'],
  ['ref', 'A referral'],
  ['friend', 'A friend'],
  ['search', 'Search'],
  ['social', 'Social media'],
  ['other', 'Somewhere else'],
]);
export const wpChWords = ch => {
  const c = WP_CH.find(x => x[0] === ch);
  return c ? c[1] : '';
};

/** The four links every page starts with, so what the old page counted (bio, story, post, QR) carries on. */
export const WP_STARTERS = /** @type {const} */ ([
  ['bio', 'Link in bio', 'bio'],
  ['story', 'Stories', 'story'],
  ['post', 'Posts', 'post'],
  ['qr', 'QR code', 'qr'],
]);

/** A link's code from its name: small letters, numbers and hyphens, 24 at most, not one already taken. */
export function linkCode(label, taken = []) {
  const base =
    String(label || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 20)
      .replace(/-+$/, '') || 'link';
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; n < 1000; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
  return base + '-' + Date.now().toString(36).slice(-3);
}
export const codeOk = c => /^[a-z0-9][a-z0-9-]{0,23}$/.test(String(c || ''));

/** The page's address on the web, with a tracked link's code and who referred them when given. */
export function webLink(slug, code, by) {
  if (!slug) return '';
  const q = [code ? 's=' + encodeURIComponent(code) : '', by ? 'by=' + encodeURIComponent(by) : ''].filter(Boolean);
  return `${WEB_SITE}/${slug}${q.length ? '?' + q.join('&') : ''}`;
}

/** The page's state as the coach reads it: draft, published, or published but closed to enquiries. */
export function wpState(p, publicOn) {
  if (!p || !p.slug) return { k: 'none', w: 'Not set up' };
  if (p.state !== 'published') return { k: 'draft', w: 'Draft' };
  if (!publicOn) return { k: 'waiting', w: 'Published, waiting for Ember to open public pages' };
  if (p.open === false) return { k: 'closed', w: 'Published, not taking enquiries' };
  return { k: 'live', w: 'Live' };
}

/** What stops a page being published, in words; empty when it can go. */
export function wpMissing(p) {
  const out = [];
  if (!String(p.name || '').trim()) out.push('your name');
  if (!/^[a-z0-9][a-z0-9-]{2,29}$/.test(String(p.slug || ''))) out.push('an address');
  if (!String(p.headline || '').trim()) out.push('a headline');
  if (!SEC_KEYS.some(k => String(p[k] || '').trim())) out.push('at least one section');
  return out;
}

/** What search engines show: the coach's own words, else made from the page (as seoOf in site/src/page.js). */
export function wpSeo(p) {
  const title = String(p.seo_title || '').trim() || `${p.name || ''}${p.headline ? ' · ' + p.headline : ''}`;
  const raw = String(p.seo_desc || '').trim() || String(p.sub || p.about || '').trim();
  const desc = raw.length > 160 ? raw.slice(0, 157).replace(/\s+\S*$/, '') + '...' : raw;
  return { title: title.slice(0, 90), desc };
}

/**
 * The figures by link over a period: one row for each of the coach's links (gone ones only where they had
 * anything), and one for the page reached with no link (code ''), each with visits, enquiries and the share
 * of visits that became an enquiry. `figs` is coach_page_figs: [{ code, visits, leads }].
 */
export function figsByLink(links, figs) {
  const by = new Map((figs || []).map(f => [f.code, { v: Number(f.visits) || 0, l: Number(f.leads) || 0 }]));
  const rows = (links || [])
    .map(k => ({ code: k.code, label: k.label, ch: k.ch, gone: !!k.gone, ...(by.get(k.code) || { v: 0, l: 0 }) }))
    .filter(r => !r.gone || r.v || r.l);
  const none = by.get('') || { v: 0, l: 0 };
  rows.push({ code: '', label: 'No link', ch: '', gone: false, ...none });
  const total = rows.reduce((t, r) => ({ v: t.v + r.v, l: t.l + r.l }), { v: 0, l: 0 });
  return { rows: rows.map(r => ({ ...r, rate: r.v ? Math.round((r.l / r.v) * 100) : null })), total };
}
