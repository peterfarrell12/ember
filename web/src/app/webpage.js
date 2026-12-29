// @ts-check
// A coach's page on the web, at embertrain.com/<address> (build thread 3, Marketing M1 to M3, M7, M10 to M13, M15,
// M16, M20, M23 to M29): the rules, so they can be tested on their own. The screens are in 08vu-webpage.js; the
// page itself is drawn by the site's Worker (site/src/page.js), from what the database lets anyone read
// (coach_page_web in supabase/migrations/20270114110000_coach_page_web.sql).
//
// Nothing here reads a client's data. A visit is counted by the database as a number a link a day; an enquiry
// from the page is a lead in the Sales area, with the link it came through as its first source.
import { pageHtml } from '../../../site/src/page.js';

export const WEB_SITE = 'https://embertrain.com';

/** The page's sections, with the headings a visitor reads (the same as SECTION_TITLES in site/src/page.js). */
export const WP_SECS = /** @type {const} */ ([
  ['about', 'About', 'Who you are and how you coach', 600],
  ['who', 'Who it is for', 'The people you help most, in a few lines', 400],
  ['offers', 'What I offer', 'Online coaching, programmes, in person', 600],
  ['how', 'How it works', 'A first call, a plan within the week, a check-in every Sunday', 800],
]);
const SEC_KEYS = WP_SECS.map(s => s[0]);
/** Sections that are lists rather than words (build thread 38): placed in the same order, drawn when they hold
 * something. A team's Coaches only for the owner of a team. */
export const WP_LISTS = /** @type {const} */ ([
  ['results', 'Results'],
  ['faqs', 'Questions'],
  ['team', 'Coaches'],
]);
const ORD_KEYS = [...SEC_KEYS, ...WP_LISTS.map(s => s[0])];

/** The coach's order of sections, every section once, any unknown left out. */
export function wpOrder(ord) {
  const out = (Array.isArray(ord) ? ord : []).filter((k, i, a) => ORD_KEYS.includes(k) && a.indexOf(k) === i);
  for (const k of ORD_KEYS) if (!out.includes(k)) out.push(k);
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
  ['dm', 'Direct messages'],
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

/** The links every page starts with: what the old page counted (bio, story, post, QR), and one for direct messages. */
export const WP_STARTERS = /** @type {const} */ ([
  ['bio', 'Link in bio', 'bio'],
  ['story', 'Stories', 'story'],
  ['post', 'Posts', 'post'],
  ['qr', 'QR code', 'qr'],
  ['dm', 'DMs', 'dm'],
]);
/**
 * A link as it reads best pasted into a message: the address alone, with no "https://" in front and no
 * words around it. Message apps make it a link by themselves.
 */
export const msgLink = (slug, code) => webLink(slug, code).replace(/^https?:\/\//, '');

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

/* ================= the page, deepened (build thread 38: Marketing M4 to M6, M14, M17, M19, M22) ================= */

/** An offer as the database keeps it ({n, l, pts, from}), cut to its limits; null without a name. */
export function cleanPlan(o) {
  if (!o) return null;
  const n = String(o.n || '')
    .trim()
    .slice(0, 40);
  if (!n) return null;
  const pts = (Array.isArray(o.pts) ? o.pts : [])
    .map(x =>
      String(x || '')
        .trim()
        .slice(0, 80),
    )
    .filter(Boolean)
    .slice(0, 6);
  return {
    n,
    l: String(o.l || '')
      .trim()
      .slice(0, 120),
    pts,
    from: String(o.from || '')
      .trim()
      .slice(0, 30),
  };
}
export const cleanPlans = list => (Array.isArray(list) ? list : []).map(cleanPlan).filter(Boolean).slice(0, 3);

/** A question and answer; an unanswered one is kept for the coach but never shown on the page. */
export function cleanFaqs(list) {
  return (Array.isArray(list) ? list : [])
    .map(f => ({
      q: String((f && f.q) || '')
        .trim()
        .slice(0, 120),
      a: String((f && f.a) || '')
        .trim()
        .slice(0, 600),
    }))
    .filter(f => f.q)
    .slice(0, 10);
}
/** Starter questions, offered empty: the answers are the coach's alone. */
export const FAQ_STARTERS = ['How do check-ins work?', 'What does it cost?', 'Do I need a gym?'];

/** Words that name a price or a payment. Inside the phone apps nothing of the kind is shown (Peter's rule). */
export const PRICE_RE =
  /[€$£]|\b(eur|euro|euros|gbp|usd|price|prices|cost|costs|per month|a month|\/month|pay|paid|payment|fee|fees)\b/i;
/** An offer as the phone apps may draw it: never the "from" figure. */
export const planInApp = o => ({ ...o, from: '' });
/** A question as the phone apps may draw it: its answer is left out where it names a price. */
export const faqInApp = f => (PRICE_RE.test(f.q + ' ' + f.a) ? { ...f, a: '' } : f);

/** A result's words, checked as the database checks them; '' when they can be asked about. */
export function resultWhy(r) {
  const w = String((r && r.words) || '').trim();
  if (!w) return 'Write the result as it will read.';
  if (w.length > 200) return 'Keep it to 200 characters.';
  if (/(https?:|www\.|<|>)/i.test(w)) return 'A result cannot have a link in it.';
  if (/(https?:|www\.|<|>|@)/i.test(String(r.who || ''))) return 'A name cannot have a link in it.';
  return '';
}
/** Where a result stands, as the coach reads it. The client's no is never shown as a no. */
export const resultState = st =>
  st === 'yes'
    ? { k: 'yes', w: 'Agreed, on your page' }
    : st === 'back'
      ? { k: 'back', w: 'Taken back, not shown' }
      : { k: 'asked', w: 'Waiting for their answer' };

/** A magnet's or a form's code from its title: as linkCode, up to 40, never a word the page itself uses. */
export function itemCode(title, taken = []) {
  const base =
    String(title || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36)
      .replace(/-+$/, '') || 'free';
  const used = new Set([...taken, 'enquire', 'thanks', 'download']);
  const ok = base.length >= 2 ? base : base + '-1';
  if (!used.has(ok)) return ok;
  for (let n = 2; n < 1000; n++) if (!used.has(`${ok}-${n}`)) return `${ok}-${n}`;
  return ok;
}
export const itemCodeOk = c =>
  /^[a-z0-9][a-z0-9-]{1,39}$/.test(String(c || '')) && !['enquire', 'thanks', 'download'].includes(c);

/** Question kinds on a form of its own. There is no health question: a health screening is never asked here. */
export const ITEM_Q_KINDS = /** @type {const} */ ([
  ['text', 'Short answer'],
  ['one', 'One choice'],
  ['yn', 'Yes or no'],
]);
/** A form's questions, as the database keeps them; a choice needs two to six options. */
export function cleanQs(list) {
  return (Array.isArray(list) ? list : [])
    .map(x => {
      const q = String((x && x.q) || '')
          .trim()
          .slice(0, 120),
        k = ITEM_Q_KINDS.some(z => z[0] === (x && x.k)) ? x.k : 'text';
      if (!q) return null;
      if (k !== 'one') return { q, k };
      const opts = (Array.isArray(x.opts) ? x.opts : [])
        .map(o =>
          String(o || '')
            .trim()
            .slice(0, 40),
        )
        .filter((o, i, a) => o && a.indexOf(o) === i)
        .slice(0, 6);
      return opts.length >= 2 ? { q, k, opts } : null;
    })
    .filter(Boolean)
    .slice(0, 5);
}
/** Words that ask about health. A form on its own is never a health screening, so such a question is refused. */
export const HEALTH_RE =
  /\b(health|medical|medication|medicine|injur|condition|pregnan|diagnos|illness|disease|surgery|blood pressure|heart|diabet|asthma|allerg|eating disorder|mental health|par-?q)/i;

/** A magnet's or a form's state as the coach reads it. */
export function itemState(it, today) {
  if (!it.live) return { k: 'draft', w: 'Draft' };
  if (it.kind === 'form' || it.qs) {
    if (it.closes && today && it.closes < today) return { k: 'closed', w: 'Closed' };
    if (it.cap && (it.sent || 0) >= it.cap) return { k: 'full', w: 'Full' };
  }
  return { k: 'live', w: 'Live' };
}

/** The share pictures, made on the device (M14): square, a story, and a card for a poster. */
export const SHARE_SIZES = /** @type {const} */ ([
  ['square', 'Square', 1080, 1080],
  ['story', 'Story', 1080, 1920],
  ['card', 'Poster card', 1240, 1748],
]);
/** Words cut to lines of at most n characters, broken between words, at most max lines (the last ends ...). */
export function wrapWords(text, n, max) {
  const words = String(text || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean),
    lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= n) cur += ' ' + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > max) {
    const keep = lines.slice(0, max);
    keep[max - 1] = keep[max - 1].replace(/\s*\S*$/, '') + '...';
    return keep;
  }
  return lines;
}

/**
 * The page as a visitor will see it, drawn beside the editor from what the coach has typed so far: the Worker's
 * own drawing (site/src/page.js) with its stylesheet and fonts written in, the cover read from storage, no script
 * and nothing in it that can be pressed. Inside the phone apps an offer's "from" and a priced answer are left out,
 * as they are everywhere there. It stays on the device: a picture, never sent.
 * @param {any} p the page, with what the editor holds laid over it
 * @param {{ css?: string, fonts?: Record<string, string>, coverBase?: string, inApp?: boolean }} [a]
 */
export function previewDoc(p, a = {}) {
  const list = v => (Array.isArray(v) ? v : []);
  const faqs = list(p.faqs).map(f => (a.inApp ? faqInApp(f) : f));
  const page = {
    ...p,
    plans: list(p.plans).map(o => (a.inApp ? planInApp(o) : o)),
    faqs: faqs.filter(f => f && String(f.q || '').trim() && String(f.a || '').trim()),
  };
  let css = a.css || '';
  for (const [from, to] of Object.entries(a.fonts || {})) css = css.split(from).join(to);
  return pageHtml(page, { now: 0 })
    .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${css}</style>`)
    .replace(/<link rel="(?:preload|icon)"[^>]*>/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '')
    .replace(/ (src|href)="\/_c\//g, (_, at) => ` ${at}="${a.coverBase || ''}`)
    .replace('</head>', '<style>a,button,input,select,textarea,summary,label{pointer-events:none}</style></head>');
}

/**
 * What the picture beside the editor leaves out for the blocks a coach has hidden, the same way the database does
 * for a visitor (coach_page_web, 20270521100000_coach_posts.sql).
 * @param {string[]} [hid]
 */
export function pageHidden(hid) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const h of hid || [])
    if (SEC_KEYS.includes(/** @type {any} */ (h))) out[h] = '';
    else if (['plans', 'faqs', 'results', 'team', 'magnets', 'forms'].includes(h)) out[h] = [];
    else if (h === 'booking') Object.assign(out, { booking: false, times: null, book: '' });
  return out;
}
