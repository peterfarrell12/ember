// @ts-check
// A coach's Business page: its rules, so they can be tested on their own. The screens are in 08vu-business.js.
//
// Three things live on that page: the coach's own page (the link people apply from), enquiries on their way to
// becoming clients, and money. Nothing here reads a client's diary: it is handed what the coach's app already
// holds (the coach's own leads, the applications to their page, their invitations) and says where each stands.

/** The columns of the enquiries board, in the order someone moves through them. */
export const ENQ_STAGES = /** @type {const} */ ([
  ['applied', 'Applied'],
  ['talk', 'Talking'],
  ['invited', 'Invited'],
  ['won', 'Became a client'],
]);

/** What someone applying is asked, "How did you hear about me?", and the words for each answer. */
export const HEARD = /** @type {const} */ ([
  ['social', 'Social media'],
  ['friend', 'A friend or client'],
  ['gym', 'At the gym'],
  ['search', 'A search online'],
  ['other', 'Somewhere else'],
]);
/** The marks a link to a coach's page can carry (the QR code, the launch kit's links), as the database allows. */
export const LINK_FROM = ['qr', 'story', 'post', 'bio'];
/** @param {unknown} s a source as the database keeps it, or '' */
export const srcOk = s => (typeof s === 'string' && (LINK_FROM.includes(s) || HEARD.some(h => h[0] === s)) ? s : '');

/**
 * The parts of a link to a coach's page: #c=their-address, then &by= (who recommended them) and &from= (a mark
 * such as the QR code), in any order. Null when it is not such a link.
 * @param {string} hash
 */
export function pageHash(hash) {
  const m = /^#c=([a-z0-9][a-z0-9-]{2,29})((?:&[a-z]+=[^&]{0,60})*)$/i.exec(hash || '');
  if (!m) return null;
  /** @type {Record<string, string>} */
  const q = {};
  for (const part of m[2].split('&').filter(Boolean)) {
    const i = part.indexOf('=');
    try {
      q[part.slice(0, i)] = decodeURIComponent(part.slice(i + 1));
    } catch (e) {
      q[part.slice(0, i)] = '';
    }
  }
  return {
    slug: m[1].toLowerCase(),
    by: (q.by || '').replace(/[<>]/g, '').slice(0, 40),
    from: LINK_FROM.includes(q.from || '') ? q.from : '',
  };
}

/**
 * @typedef {{ id: string, n: string, contact?: string, note?: string, stage: string, follow?: string, at?: string,
 *   src?: string, app?: string }} Lead
 * @typedef {{ id: string, name: string, note?: string, status: string, code?: string | null, src?: string,
 *   created_at: string }} Application
 * @typedef {{ id: string, status: string, code?: string, client_name?: string, created_at?: string,
 *   accepted_at?: string | null }} Link
 * @typedef {{ kind: 'lead' | 'app' | 'inv', id: string, n: string, sub: string, src: string, follow: string,
 *   at: string, code: string, app: string, stage: string }} Card
 */

const lower = (/** @type {string | undefined} */ s) =>
  String(s || '')
    .trim()
    .toLowerCase();

/**
 * Everyone on their way to becoming a client, in one board. A lead is the coach's own note about a person; an
 * application came from their page; an invitation is a code waiting to be used. One person shows once: a lead
 * made from an application carries the application's id, an application the coach accepted carries its
 * invitation's code, and a lead the coach invited is matched to its invitation by name.
 * @param {{ leads?: Lead[], apps?: Application[], links?: Link[], today: string }} o
 * @returns {{ applied: Card[], talk: Card[], invited: Card[], won: Card[], lost: Card[] }}
 */
export function enquiryBoard({ leads = [], apps = [], links = [], today }) {
  /** @type {{ applied: Card[], talk: Card[], invited: Card[], won: Card[], lost: Card[] }} */
  const b = { applied: [], talk: [], invited: [], won: [], lost: [] };
  const byCode = new Map(links.filter(l => l.code).map(l => [l.code, l])),
    appById = new Map(apps.map(a => [a.id, a])),
    used = new Set(); // invitations already shown on someone's card
  const put = (/** @type {string} */ k, /** @type {Card} */ c) => /** @type {any} */ (b[k] || b.lost).push(c);
  // where an accepted application or an invitation stands now
  const linkStage = (/** @type {Link | undefined} */ l) =>
    !l ? '' : l.status === 'invited' ? 'invited' : l.status === 'ended' ? 'lost' : 'won';

  for (const l of leads) {
    const a = l.app ? appById.get(l.app) : undefined,
      inv = a && a.code ? byCode.get(a.code) : undefined;
    if (inv) used.add(inv.id);
    let stage = l.stage === 'new' ? 'applied' : l.stage === 'lost' ? 'lost' : l.stage;
    if (a && a.status === 'declined') stage = 'lost';
    else if (inv && linkStage(inv) === 'won') stage = 'won';
    else if (inv && stage !== 'won') stage = 'invited';
    let code = inv ? inv.code || '' : '';
    if (stage === 'invited' && !inv) {
      // invited by hand from the lead: its invitation carries the name the coach typed
      const same = links.find(x => x.status === 'invited' && !used.has(x.id) && lower(x.client_name) === lower(l.n));
      if (same) {
        used.add(same.id);
        code = same.code || '';
      }
    }
    put(stage, {
      kind: 'lead',
      id: l.id,
      n: l.n,
      sub: [l.contact, l.note || (a && a.note)].filter(Boolean).join(' · '),
      src: srcOk(l.src) || srcOk(a && a.src),
      follow: stage === 'won' || stage === 'lost' ? '' : l.follow || '',
      at: l.at || (a ? a.created_at.slice(0, 10) : ''),
      code,
      app: a ? a.id : '',
      stage,
    });
  }
  const inLeads = new Set(leads.map(l => l.app).filter(Boolean));
  for (const a of apps) {
    if (inLeads.has(a.id)) continue;
    const inv = a.code ? byCode.get(a.code) : undefined;
    if (inv) used.add(inv.id);
    const stage = a.status === 'new' ? 'applied' : a.status === 'declined' ? 'lost' : linkStage(inv) || 'won';
    put(stage, {
      kind: 'app',
      id: a.id,
      n: a.name,
      sub: a.note || '',
      src: srcOk(a.src),
      follow: '',
      at: a.created_at.slice(0, 10),
      code: inv ? inv.code || '' : '',
      app: a.id,
      stage,
    });
  }
  for (const l of links)
    if (l.status === 'invited' && !used.has(l.id))
      b.invited.push({
        kind: 'inv',
        id: l.id,
        n: l.client_name || 'No name',
        sub: '',
        src: '',
        follow: '',
        at: (l.created_at || '').slice(0, 10),
        code: l.code || '',
        app: '',
        stage: 'invited',
      });
  // a day to get back to someone that has come goes first, then the nearest day, then the newest
  const order = (/** @type {Card} */ x, /** @type {Card} */ y) => {
    const dx = x.follow && x.follow <= today ? 0 : 1,
      dy = y.follow && y.follow <= today ? 0 : 1;
    if (dx !== dy) return dx - dy;
    if ((x.follow || '9') !== (y.follow || '9')) return (x.follow || '9') < (y.follow || '9') ? -1 : 1;
    return x.at < y.at ? 1 : x.at > y.at ? -1 : 0;
  };
  for (const k of /** @type {const} */ (['applied', 'talk', 'invited', 'won', 'lost'])) b[k].sort(order);
  b.won = b.won.slice(0, 12);
  b.lost = b.lost.slice(0, 30);
  return b;
}

/**
 * A sessions pack with one or none left: worth a word about the next one. @param {{ of?: number, used?: number } | undefined} pk
 */
export const packLow = pk => !!(pk && pk.of && pk.of - (pk.used || 0) <= 1);

/**
 * Applications to the coach's page in the last so many days.
 * @param {{ created_at: string }[]} apps
 * @param {number} now
 * @param {number} [days]
 */
export const appsSince = (apps, now, days = 30) =>
  (apps || []).filter(a => Date.parse(a.created_at) > now - days * 864e5).length;
