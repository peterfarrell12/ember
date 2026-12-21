// @ts-check
// Marketing's home (16 December 2026, from "Marketing: the research and the improved feature set", Wave A): the
// rules behind the Overview, the sources report and the two "what is live" lists. The screens are in
// 08vz-mkhome.js, the database's side in supabase/migrations/20270213100000_marketing_home.sql.
//
// The rules that hold through all of it:
//   - every figure is a row of mkt_sources, which takes its lead counts from Sales' sales_figures and nothing
//     else: this file adds rows up and puts them in words, and never counts a lead itself
//   - a figure Ember cannot count is not drawn, never shown as nought; a rate needs five behind it
//   - a visit is counted only for a link or the plain address, so only those rows can have a rate
//   - the coach's strip says "Not open yet" and never names a setting or a person at Ember
//   - a sample is marked Sample, invented here, kept nowhere and counted in nothing
//   - every sentence here was drafted for the owner and Cillian to check

/** The pages of Marketing, in the order of its chips (the rethink of 17 December 2026: the path a coach works
 * along, from the page people find, to every way they come in, to what keeps them warm). */
export const MKT_VIEWS = /** @type {const} */ ([
  ['home', 'Home'],
  ['page', 'Your page'],
  ['capture', 'Capture'],
  ['grow', 'Grow'],
]);
/** What Grow holds, behind a switch of its own. */
export const MKT_GROW = /** @type {const} */ ([
  ['content', 'Content plan'],
  ['mail', 'Email'],
]);
const VIEWS = ['home', 'page', 'capture', 'content', 'mail'];
/**
 * The page a kept choice or an older way in lands on. Links and sources is now inside Capture, and Content and
 * Email inside Grow, so a kept 'links' opens Capture and 'grow' opens the content plan.
 * @param {string} v
 * @param {boolean} mail whether this coach has the Email pages
 */
export function mktView(v, mail) {
  let k = v === 'links' ? 'capture' : v === 'grow' ? 'content' : v;
  if (!VIEWS.includes(k)) k = 'home';
  return k === 'mail' && !mail ? 'home' : k;
}
/** The chip lit for a page. @param {string} v */
export const mktChip = v => (v === 'content' || v === 'mail' ? 'grow' : v === 'links' ? 'capture' : v);

/** The periods the report offers. */
export const MKT_PERIODS = /** @type {const} */ ([
  ['7', '7 days'],
  ['30', '30 days'],
  ['90', '90 days'],
  ['m', 'This month'],
  ['pm', 'Last month'],
]);
const iso = d => d.toISOString().slice(0, 10);
/**
 * A period's two dates, both counted, and how to say it.
 * @param {string} k one of MKT_PERIODS
 * @param {string} today YYYY-MM-DD
 */
export function mktPeriod(k, today) {
  const t = new Date(today + 'T00:00:00Z');
  if (k === 'm') return { k, from: today.slice(0, 8) + '01', to: today, words: 'this month' };
  if (k === 'pm') {
    const end = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 0)),
      start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1));
    return { k, from: iso(start), to: iso(end), words: 'last month' };
  }
  const n = k === '7' ? 7 : k === '90' ? 90 : 30;
  return { k: String(n), from: iso(new Date(t.getTime() - (n - 1) * 864e5)), to: today, words: `the last ${n} days` };
}

/** A rate is shown only with this many behind it. */
export const MKT_RATE_MIN = 5;
/**
 * @param {number} n
 * @param {number|undefined|null} of
 * @returns {number|null} a whole percentage, or null where it would mislead
 */
export function mktRate(n, of) {
  if (typeof of !== 'number' || !(of >= MKT_RATE_MIN)) return null;
  return Math.round((100 * Math.max(0, n || 0)) / of);
}

/**
 * @typedef {{ kind: 'link'|'page'|'nolink'|'hand'|'gone', code?: string, src: string, label?: string, gone?: boolean,
 *   visits?: number, leads: number, booked: number, showed: number, won: number, collected?: number }} SrcRow
 */
const PAGE_SRC = {
  page: 'Your page, the plain address',
  book: 'Your booking page',
  form: 'A form you sent',
  download: 'A download from your page',
};

/**
 * What a row is called. `name` gives a channel's own name (Sales' list of sources).
 * @param {SrcRow} r
 * @param {(k: string) => string} name
 */
export function srcRowName(r, name) {
  if (r.kind === 'link') return r.label || r.code || 'A link';
  if (r.kind === 'gone') return `?s=${r.code || ''}`;
  if (r.kind === 'page') return PAGE_SRC[r.src] || 'Your page';
  if (r.kind === 'hand') return r.src === 'other' || !r.src ? 'No source given' : name(r.src) || r.src;
  return name(r.src) || r.src || 'Somewhere else';
}
/** The quiet line under a row's name: how the people in it got there. */
export function srcRowNote(r, name) {
  if (r.kind === 'link') return `${name(r.src) || r.src} · ?s=${r.code}${r.gone ? ' · Retired' : ''}`;
  if (r.kind === 'gone') return 'Visits through a link you no longer list';
  if (r.kind === 'page') return r.src === 'page' ? 'No link in the address' : 'Came in by themselves';
  if (r.kind === 'hand') return 'Added by hand';
  return 'No link: the source came with them';
}
/** Whether a row has anything at all behind it. */
export const srcRowAny = r =>
  !!r && ((r.visits || 0) > 0 || r.leads > 0 || r.booked > 0 || r.showed > 0 || r.won > 0 || (r.collected || 0) !== 0);

/**
 * What a row opens in Sales: the same people, for the same dates. A link's row is its tag; any other is its
 * source word. Rows with nobody in them (a link with visits only) open nothing.
 * @param {SrcRow} r
 * @param {{ from: string, to: string }} p
 * @returns {{ src?: string, link?: string, from: string, to: string }|null}
 */
export function srcRowOpen(r, p) {
  if (!r || !(r.leads > 0 || r.booked > 0 || r.won > 0)) return null;
  if (r.kind === 'gone') return null;
  if (r.kind === 'link') return { link: r.code || '', from: p.from, to: p.to };
  return { src: r.kind === 'hand' && (!r.src || r.src === 'other') ? 'other' : r.src, from: p.from, to: p.to };
}

const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const inWords = n => (n >= 0 && n <= 10 ? WORDS[n] : String(n));

/**
 * The period in one or two sentences, made by counting and by nothing else. Empty when nobody enquired and
 * nobody became a client, so nothing is said about nothing.
 * @param {{ rows: SrcRow[], total: Record<string, number> }} res
 * @param {(k: string) => string} name
 */
export function mktSourcesLine(res, name) {
  const rows = ((res && res.rows) || []).filter(r => r.kind !== 'gone');
  const leads = rows.filter(r => r.leads > 0).sort((a, b) => b.leads - a.leads);
  const won = rows.filter(r => r.won > 0).sort((a, b) => b.won - a.won);
  const out = [];
  const call = r => {
    const n = srcRowName(r, name);
    if (r.kind === 'link') return `your link “${n}”`;
    if (r.kind === 'hand')
      return r.src === 'other' || !r.src ? 'people you added with no source' : `${n.toLowerCase()} (added by hand)`;
    if (r.kind === 'page') return n.charAt(0).toLowerCase() + n.slice(1);
    return n;
  };
  if (leads.length) {
    const top = leads[0],
      all = leads.reduce((s, r) => s + r.leads, 0),
      tie = leads.length > 1 && leads[1].leads === top.leads;
    if (leads.length === 1)
      out.push(`${all === 1 ? 'Your one enquiry' : `All ${inWords(all)} enquiries`} came through ${call(top)}.`);
    else if (tie)
      out.push(
        `${many(all, 'enquiry', 'enquiries')}, with no one source ahead: ${call(top)} and ${call(leads[1])} brought ${inWords(top.leads)} each.`,
      );
    else out.push(`Most enquiries came through ${call(top)}: ${top.leads} of ${all}.`);
  }
  if (won.length) {
    const all = won.reduce((s, r) => s + r.won, 0);
    if (won.length === 1)
      out.push(`${all === 1 ? 'Your new client' : `Your ${inWords(all)} new clients`} came through ${call(won[0])}.`);
    else
      out.push(
        `Your ${inWords(all)} new clients came through ${won
          .slice(0, 3)
          .map(r => `${call(r)} (${r.won})`)
          .join(', ')}${won.length > 3 ? ' and others' : ''}.`,
      );
  }
  return out.join(' ');
}

/**
 * The four figures at the top of the Overview: only the ones counted, and none at all when every one is nought
 * (a new coach never sees four zeros).
 * @param {{ total?: Record<string, number> }|null} res
 * @returns {{ k: string, n: number, w: string }[]}
 */
export function mktFigures(res) {
  const t = (res && res.total) || {};
  const all = [
    ['visits', 'Visits to your page'],
    ['leads', 'Enquiries'],
    ['booked', 'Calls booked'],
    ['won', 'New clients'],
  ]
    .filter(([k]) => typeof t[k] === 'number')
    .map(([k, w]) => ({ k, n: t[k], w }));
  return all.some(f => f.n > 0) ? all : [];
}

/** The words for each state of the strip. `open` says where a tap goes. */
const LIVE = {
  page: {
    t: 'Your page',
    none: 'Not set up',
    draft: 'Draft',
    waiting: 'Published · Not open yet',
    live: 'Live',
  },
  form: {
    t: 'Enquiry form',
    none: 'Not set up',
    draft: 'On your draft page',
    closed: 'Not taking enquiries',
    waiting: 'Ready · Not open yet',
    live: 'Taking enquiries',
  },
  booking: {
    t: 'Booking',
    none: 'Not set up',
    closed: 'Set up · Switched off',
    waiting: 'Ready · Not open yet',
    live: 'Taking bookings',
  },
  email: {
    t: 'Email',
    none: 'Not set up',
    waiting: 'Ready · Not open yet',
    paused: 'Paused',
    live: 'Ready to send',
  },
};
/**
 * The strip at the top of Marketing: four things a visitor can meet, each in a word.
 * @param {Record<string, string>|null} st mkt_live's answer
 * @returns {{ k: 'page'|'form'|'booking'|'email', t: string, st: string, w: string, tone: 'good'|'wait'|'none' }[]}
 */
export function mkLive(st) {
  st = st || {};
  return /** @type {const} */ (['page', 'form', 'booking', 'email']).map(k => {
    const s = LIVE[k][st[k]] ? st[k] : 'none';
    return {
      k,
      t: LIVE[k].t,
      st: s,
      w: LIVE[k][s],
      tone: s === 'live' ? 'good' : s === 'none' || s === 'draft' || s === 'closed' ? 'none' : 'wait',
    };
  });
}
/** Said once under the strip while anything is ready and waiting. It names nobody and no setting. */
export const MKT_NOT_OPEN =
  'Not open yet: your part is done. Ember opens these for every coach together, and yours go live that moment.';

/**
 * Next steps, made by rules from what is there: three at most, the first thing first.
 * @param {{ live?: Record<string, string>|null, rows?: SrcRow[]|null, waiting?: number, contacts?: number|null, mail?: boolean }} x
 * @returns {{ k: string, t: string, line: string, act: string }[]}
 */
export function mkNext(x) {
  const live = (x && x.live) || {},
    rows = (x && x.rows) || [],
    out = [];
  const links = rows.filter(r => r.kind === 'link' && !r.gone);
  if (!live.page || live.page === 'none')
    out.push({
      k: 'page',
      t: 'Set up your page',
      line: 'A short page people reach from your bio, read, and enquire from.',
      act: 'page',
    });
  else if (live.page === 'draft')
    out.push({
      k: 'publish',
      t: 'Publish your page',
      line: 'It is a draft: nobody else can read it yet.',
      act: 'page',
    });
  if ((x.waiting || 0) >= 3)
    out.push({
      k: 'answer',
      t: `${x.waiting} enquiries are waiting for an answer`,
      line: 'The sooner someone hears back, the likelier they are to book.',
      act: 'sales',
    });
  if (
    live.page &&
    live.page !== 'none' &&
    live.page !== 'draft' &&
    links.length &&
    !links.some(r => (r.visits || 0) > 0 || r.leads > 0)
  )
    out.push({
      k: 'share',
      t: 'Put a link in your bio',
      line: 'Each link counts its own visits, so you can see which place brings people.',
      act: 'links',
    });
  if (live.page && live.page !== 'none' && live.booking === 'none')
    out.push({
      k: 'booking',
      t: 'Let people book a first call',
      line: 'Set your hours and a kind of call in Sales, and your page’s button books it.',
      act: 'calls',
    });
  if (x.mail && live.email === 'none')
    out.push({
      k: 'sender',
      t: 'Set up your email sender',
      line: 'The name and address your emails come from.',
      act: 'sender',
    });
  if (x.mail && x.contacts === 0)
    out.push({
      k: 'contact',
      t: 'Add a first contact',
      line: 'People who agreed to hear from you, by hand or from a list.',
      act: 'contacts',
    });
  return out.slice(0, 3);
}

/**
 * Where the page stands, said one way everywhere (Peter, 17 December 2026: a draft must never look published).
 * `share` is true only once a visitor can open it: until then no link or QR code is handed out.
 * @param {Record<string, string>|null|undefined} live mkt_live's answer
 * @returns {{ k: 'none'|'draft'|'waiting'|'live', w: string, line: string, share: boolean, tone: 'good'|'wait'|'none' }}
 */
export function mktPageState(live) {
  const st = (live && live.page) || 'none';
  if (st === 'live')
    return { k: 'live', w: 'Live', line: 'Anyone with your link can open it.', share: true, tone: 'good' };
  if (st === 'waiting')
    return {
      k: 'waiting',
      w: 'Published, not open yet',
      line: 'Your part is done. Ember opens coach pages for everyone together, and yours goes live that moment. Until then only you can see it, with Preview.',
      share: false,
      tone: 'wait',
    };
  if (st === 'draft')
    return {
      k: 'draft',
      w: 'Draft',
      line: 'Nobody else can see it. Press Publish when it reads well.',
      share: false,
      tone: 'none',
    };
  return {
    k: 'none',
    w: 'Not built yet',
    line: 'Build it in a minute from where you are online.',
    share: false,
    tone: 'none',
  };
}

/**
 * The path from a visit to a client: four steps, each counted only where Ember counts it, and a step it cannot
 * count is a step to set up, never nought.
 * @param {{ total?: Record<string, number> }|null} res
 * @returns {{ k: string, w: string, n: number|null, to: string }[]}
 */
export function mktPath(res) {
  const t = (res && res.total) || {};
  return [
    ['visits', 'Visited your page', 'capture'],
    ['leads', 'Enquired', 'sales'],
    ['booked', 'Booked a call', 'calls'],
    ['won', 'Became a client', 'won'],
  ].map(([k, w, to]) => ({ k, w, n: typeof t[k] === 'number' ? t[k] : null, to }));
}
/** The path in words, made by counting: "8 enquired, 3 booked a call, 1 became a client". Empty for nothing. */
export function mktPathLine(path) {
  const by = Object.fromEntries(path.map(s => [s.k, s.n]));
  const bits = [];
  if (typeof by.visits === 'number' && by.visits > 0) bits.push(`${by.visits} ${by.visits === 1 ? 'visit' : 'visits'}`);
  if (typeof by.leads === 'number' && (by.leads > 0 || bits.length)) bits.push(`${by.leads} enquired`);
  if (typeof by.booked === 'number' && by.leads > 0) bits.push(`${by.booked} booked a call`);
  if (typeof by.won === 'number' && (by.won > 0 || by.booked > 0))
    bits.push(`${by.won} became ${by.won === 1 ? 'a client' : 'clients'}`);
  return bits.length > 1 || (bits.length === 1 && by.leads > 0) ? bits.join(', ') + '.' : '';
}
/**
 * Three steps to start, for a coach with nothing counted yet: build the page, open a way in, share the link.
 * @param {Record<string, string>|null|undefined} live
 * @param {{ shared?: boolean }} [x] whether anyone has come in yet
 */
export function mktStart(live, x = {}) {
  live = live || {};
  const page = mktPageState(live).k;
  return [
    {
      k: 'page',
      t: 'Build your page',
      line: 'From your Instagram screenshots, a Linktree or website, or a few lines.',
      done: page === 'live' || page === 'waiting',
      act: 'build',
    },
    {
      k: 'capture',
      t: 'Let people in',
      line: 'Your enquiry form and a first call they can book, on the page.',
      done: ['live', 'waiting'].includes(live.form || '') && ['live', 'waiting'].includes(live.booking || ''),
      act: 'capture',
    },
    {
      k: 'share',
      t: 'Share your link',
      line: 'In your bio, your stories and your messages, each counted on its own.',
      done: !!x.shared,
      act: 'share',
    },
  ];
}

/**
 * Today's jobs on Marketing's Home, each one press: four at most, the most pressing first. Nothing when there is
 * nothing to do (the screen says so in one line).
 * @param {{ waiting?: number, posts?: number, page?: string, mags?: { title: string, n: number }[], answered?: boolean }} x
 * @returns {{ k: string, t: string, line: string, act: string }[]}
 */
export function mktToday(x) {
  x = x || {};
  const out = [];
  const w = Number(x.waiting) || 0;
  if (w > 0)
    out.push({
      k: 'reply',
      t: w === 1 ? 'Someone new is waiting for a first reply' : `${w} people are waiting for a first reply`,
      line: 'The sooner someone hears back, the likelier they are to book.',
      act: 'sales',
    });
  const posts = Number(x.posts) || 0;
  if (posts > 0)
    out.push({
      k: 'post',
      t: posts === 1 ? 'A post is planned for today' : `${posts} posts are planned for today`,
      line: 'Copy the words and your link, post it, and tick it done.',
      act: 'content',
    });
  if (x.page === 'draft')
    out.push({
      k: 'publish',
      t: 'Your page is still a draft',
      line: 'Nobody can see it until you publish it.',
      act: 'build',
    });
  for (const m of x.mags || [])
    if (out.length < 4 && m && m.n === 0)
      out.push({
        k: 'mag',
        t: `Nobody took “${m.title}” this month`,
        line: 'Share its link in a story or your bio: it is the easiest yes on your page.',
        act: 'capture',
      });
  return out.slice(0, 4);
}

/**
 * One suggestion made by rules from the report, or null. It names a place and says what to try; it never guesses.
 * @param {SrcRow[]} rows
 * @param {(r: SrcRow) => string} nameOf
 * @param {{ freebie?: boolean }} [x]
 */
export function mktTip(rows, nameOf, x = {}) {
  const links = (rows || []).filter(r => r.kind === 'link' && !r.gone);
  const quiet = links
    .filter(r => (r.visits || 0) >= 20 && r.leads === 0)
    .sort((a, b) => (b.visits || 0) - (a.visits || 0))[0];
  if (quiet)
    return {
      k: 'quiet',
      line: `${nameOf(quiet)} brought ${quiet.visits} visits and no enquiries: ${x.freebie ? 'point that link at your free download instead' : 'a free download there gives people an easier first yes'}.`,
    };
  const stuck = (rows || []).filter(r => r.leads >= 5 && r.booked === 0).sort((a, b) => b.leads - a.leads)[0];
  if (stuck)
    return {
      k: 'stuck',
      line: `${stuck.leads} people enquired from ${nameOf(stuck)} and none booked a call: offer them a time in your first reply.`,
    };
  return null;
}

/**
 * Every way someone comes in, as Capture's cards: what it is, whether it is on, how many came in by it where Ember
 * counts that exactly, where they land and what happens next. A way not built is not listed.
 * @param {{ live?: Record<string, string>|null, rows?: SrcRow[]|null, links?: number, mags?: number,
 *   refer?: boolean, email?: boolean, quizzes?: number, hooks?: number, hooksWait?: boolean }} x
 */
export function mktWays(x) {
  x = x || {};
  const live = x.live || {},
    rows = x.rows || [],
    sum = f => rows.filter(f).reduce((n, r) => n + (r.leads || 0), 0),
    on = s => ['live', 'waiting'].includes(s || ''),
    st = (s, words) => ({
      w: words[s] || words.none,
      tone: s === 'live' ? 'good' : s === 'waiting' ? 'wait' : 'none',
      on: on(s),
    });
  const ways = [
    {
      k: 'form',
      t: 'Your page’s enquiry form',
      st: st(live.form, {
        live: 'On',
        waiting: 'On, not open yet',
        closed: 'Off',
        draft: 'On your draft page',
        none: 'Not set up',
      }),
      n: null,
      lands: 'In Sales as someone new, tagged with the link they came in on.',
      next: `You are told at once.${x.email ? ' “After an enquiry” emails start if you switched that set on.' : ' Reply from their page in Sales.'}`,
      act: 'form',
    },
    {
      k: 'booking',
      t: 'A first call they book themselves',
      st: st(live.booking, { live: 'On', waiting: 'On, not open yet', closed: 'Off', none: 'Not set up' }),
      n: null,
      lands: 'In Sales at Call booked, with the call on your calendar.',
      next: x.email
        ? 'They get a confirmation and a reminder by email.'
        : 'You confirm it with them; Sales reminds you the day before.',
      act: 'booking',
    },
    {
      k: 'freebie',
      t: 'A free download',
      st: {
        w: x.mags ? (x.mags === 1 ? '1 on your page' : `${x.mags} on your page`) : 'Not set up',
        tone: x.mags ? 'good' : 'none',
        on: !!x.mags,
      },
      n: sum(r => r.src === 'download'),
      lands: 'In Sales as someone new, tagged Download.',
      next: `They get the file straight away${x.email ? ', and by email' : ''}. “After a download” emails start if that set is on.`,
      act: 'freebie',
    },
    {
      k: 'links',
      t: 'Tracked links and QR codes',
      st: {
        w: x.links ? `${x.links} ${x.links === 1 ? 'link' : 'links'}` : 'None yet',
        tone: x.links ? 'good' : 'none',
        on: !!x.links,
      },
      n: sum(r => r.kind === 'link'),
      lands: 'Wherever they go on your page, counted under the link they used.',
      next: 'Each link shows its visits, enquiries, calls and clients below.',
      act: 'links',
    },
  ];
  // a quiz: one of the forms on its own with results (capture.js)
  ways.push({
    k: 'quiz',
    t: 'A quiz',
    st: {
      w: x.quizzes ? (x.quizzes === 1 ? '1 on your page' : `${x.quizzes} on your page`) : 'Not set up',
      tone: x.quizzes ? 'good' : 'none',
      on: !!x.quizzes,
    },
    n: null,
    lands: 'In Sales as someone new, with their answers.',
    next: 'They see their result straight away. You reply from their page in Sales.',
    act: 'quiz',
  });
  // another app (Zapier, Make, a form builder) sending to an address of the coach's
  ways.push({
    k: 'apps',
    t: 'Other apps',
    st: {
      w: x.hooks
        ? `${x.hooks === 1 ? '1 address' : `${x.hooks} addresses`}${x.hooksWait ? ', not open yet' : ''}`
        : 'None yet',
      tone: x.hooks ? (x.hooksWait ? 'wait' : 'good') : 'none',
      on: !!x.hooks,
    },
    n: null,
    lands: 'In Sales as someone new, tagged with the name you gave the address.',
    next: 'Treated as an enquiry: you are told at once, as for your page’s form.',
    act: 'apps',
  });
  if (x.refer)
    ways.push({
      k: 'refer',
      t: 'Your clients’ own link',
      st: { w: 'On', tone: 'good', on: true },
      n: sum(r => r.src === 'ref' && r.kind !== 'hand'),
      lands: 'In Sales as someone new, “Sent by” the client’s first name.',
      next: 'The client sees how many came by their link, and nothing about them.',
      act: 'refer',
    });
  ways.push({
    k: 'hand',
    t: 'Added by hand, or from a chat',
    st: { w: 'Always on', tone: 'good', on: true },
    n: sum(r => r.kind === 'hand'),
    lands: 'In Sales, where you add them, with where they came from.',
    next: 'Someone who messaged you on Instagram or WhatsApp goes in here.',
    act: 'hand',
  });
  return ways;
}

/**
 * A call on an outside booking page, read from its words: its name, its length in minutes and a line about it.
 * Only what the page says is taken; anything it does not say is left empty, never guessed. Free times are never
 * read.
 * @param {string} title the page's title
 * @param {string} text the page's words
 */
export function bookingFromText(title, text) {
  const t = String(text || ''),
    tt = String(title || '')
      .replace(/\s*[|·–-]\s*(Calendly|Cal\.com|TidyCal|Acuity.*|Google.*|Book.*)$/i, '')
      .trim();
  const m = t.match(/\b(\d{1,3})\s*(?:min|mins|minutes)\b/i) || tt.match(/\b(\d{1,3})\s*(?:min|mins|minutes)\b/i);
  const mins = m && Number(m[1]) >= 5 && Number(m[1]) <= 180 ? Number(m[1]) : 0;
  const name = tt.slice(0, 60);
  const line =
    t
      .split(/\n+/)
      .map(x => x.trim())
      .find(x => x.length >= 30 && x.length <= 300 && !/cookie|privacy|javascript|sign in|log in/i.test(x)) || '';
  return { name, mins, desc: line.slice(0, 300) };
}

/**
 * Ember's own list of what keeps Marketing off, for an admin: one row a lock, each saying what it stops and who
 * opens it. `ok` is true, false, or null where Ember cannot tell from here. No key or secret is ever in it:
 * `keys` holds yes-or-no answers only.
 * @param {Record<string, any>|null} st mkt_admin_state's answer
 * @param {{ worker?: boolean|null, project?: boolean|null, match?: boolean|null }|null} keys the site's answer
 * @param {{ form?: string, take?: string, ask?: string, news?: string, lead?: string }} v the wording versions in the code
 */
export function mktAdminChecks(st, keys, v) {
  st = st || {};
  keys = keys || {};
  v = v || {};
  const yn = b => (b === true ? true : b === false ? false : null);
  const draft = s => !s || /draft/i.test(String(s));
  const word = (k, t, ver, where, stops) => ({
    k,
    t,
    ok: null,
    line: `${ver ? `Version ${ver}. ` : ''}${where} Ember cannot tell from here whether it has been approved.`,
    stops,
    who: 'The owner, with a solicitor; a developer changes the version if the words change',
  });
  const keyOk = keys.worker === true && keys.project === true && keys.match === true;
  return [
    {
      k: 'pages',
      t: 'Public coach pages',
      ok: !!st.pages,
      line: st.pages
        ? 'On: every published page can be read at embertrain.com.'
        : 'Off for everyone. Coaches build and preview; nobody else can read a page and no form sends.',
      stops: 'Every coach’s page, its enquiry form, downloads and forms of their own',
      who: 'An Ember admin, here under Settings, Account, Public coach pages',
    },
    {
      k: 'key',
      t: 'The key between the website and the database',
      ok: keys.worker == null && keys.project == null ? null : keyOk,
      line:
        keys.worker == null && keys.project == null
          ? 'The website could not be asked just now.'
          : keyOk
            ? 'In place on both sides, and they match.'
            : `On the website: ${keys.worker ? 'set' : 'missing'}. In the project: ${keys.project === null ? 'could not be asked' : keys.project ? 'set' : 'missing'}.${keys.worker && keys.project && keys.match === false ? ' Both are set and they are not the same.' : ''}`,
      stops: 'Every form on a coach’s page: without it on both sides nothing a visitor sends is taken',
      who: 'A developer: the secret PAGE_KEY, the same value on the website’s Worker and in the Supabase project',
    },
    {
      k: 'email',
      t: 'The email service',
      ok: yn(st.email),
      line: st.email ? 'Ready: Ember can send.' : 'Not ready: no email of any kind is queued.',
      stops:
        'The enquiry and booking confirmations, a download by email, the confirmation of a news sign-up, and all of a coach’s email',
      who: 'A developer: the email service’s key, sender and webhook secret in the Supabase project',
    },
    {
      k: 'marketing',
      t: 'Coaches’ marketing email',
      ok: yn(st.marketing),
      line: st.marketing
        ? 'On: a coach’s campaigns and news can go to people with a consent record.'
        : 'Off: nothing in a coach’s own words is sent, except a test to themselves.',
      stops: 'Campaigns, the email copy of a broadcast, and follow-up sets',
      who: 'The owner, in SQL: ember_settings, email_marketing, after a solicitor’s read',
    },
    {
      k: 'confirm',
      t: 'Confirming a news sign-up by email',
      ok: yn(st.confirm),
      line: st.confirm
        ? 'On: a ticked box on a public form counts only once the person presses the button in an email.'
        : 'Off: a ticked box on a public form is taken as consent at once.',
      stops: 'Nothing: it is a safeguard, and it needs the email service to do its work',
      who: 'The owner, in SQL: ember_settings, email_confirm',
    },
    {
      k: 'sales',
      t: 'The pages a lead can open',
      ok: yn(st.sales),
      line: st.sales
        ? 'On: booking pages, enquiry forms and private links work for every coach who has opened theirs.'
        : 'Off for everyone: no booking page opens, so a coach’s page falls back to their own outside booking link.',
      stops: 'Booking through Ember from a coach’s page, and the emails about a booking',
      who: 'The owner, in SQL: ember_settings, sales_public (Sales has its own card beside this one)',
    },
    word(
      'w-form',
      'The wording under the enquiry form',
      v.form,
      'Recorded with every enquiry.',
      'Opening public coach pages',
    ),
    word(
      'w-take',
      'The wording under a download or a form of the coach’s own',
      v.take,
      'Recorded with every send.',
      'Opening public coach pages',
    ),
    word(
      'w-ask',
      'What a client is asked before a result is shown',
      v.ask,
      'Recorded with every yes.',
      'Results on a coach’s page',
    ),
    word('w-news', 'What “Email me news” says', v.news, 'Recorded with every switch.', 'Coaches’ marketing email'),
    {
      ...word(
        'w-lead',
        'The wording a lead agrees to when booking',
        v.lead,
        'Recorded with every booking.',
        'The pages a lead can open',
      ),
      ok: draft(v.lead) ? false : null,
      line: draft(v.lead)
        ? `Still a draft (${v.lead || 'no version'}).`
        : `Version ${v.lead}. Ember cannot tell from here whether it has been approved.`,
    },
    word('p-enq', 'Privacy notice: enquiries', '', 'Drafted at privacy.html#enquiries.', 'Opening public coach pages'),
    word('p-res', 'Privacy notice: results', '', 'Drafted at privacy.html#results.', 'Results on a coach’s page'),
    word('p-mail', 'Privacy notice: email', '', 'Drafted at privacy.html#email.', 'Coaches’ marketing email'),
    word('p-lead', 'Privacy notice: leads', '', 'Drafted at privacy.html#leads.', 'The pages a lead can open'),
  ];
}
/** The counts under the admin's list, in a line. */
export function mktAdminCounts(st) {
  st = st || {};
  const n = (k, one, more) => many(Number(st[k]) || 0, one, more);
  return `${n('published', 'coach has', 'coaches have')} published a page, ${n('booking', 'has', 'have')} opened booking and ${n('senders', 'has', 'have')} a confirmed email sender.`;
}

/**
 * A sample of the report, shown only when the coach asks and marked Sample: invented, kept nowhere.
 * @param {string} today YYYY-MM-DD
 */
export function sampleMarketing(today) {
  const p = mktPeriod('30', today);
  /** @type {SrcRow[]} */
  const rows = [
    {
      kind: 'link',
      code: 'bio',
      src: 'ig',
      label: 'Instagram bio',
      visits: 212,
      leads: 9,
      booked: 5,
      showed: 4,
      won: 2,
      collected: 1800,
    },
    { kind: 'hand', src: 'ref', leads: 3, booked: 3, showed: 3, won: 2, collected: 1500 },
    {
      kind: 'link',
      code: 'story',
      src: 'story',
      label: 'Instagram story',
      visits: 96,
      leads: 4,
      booked: 1,
      showed: 1,
      won: 0,
      collected: 0,
    },
    { kind: 'page', src: 'page', visits: 61, leads: 2, booked: 1, showed: 0, won: 0, collected: 0 },
    {
      kind: 'link',
      code: 'qr',
      src: 'qr',
      label: 'Gym poster',
      visits: 18,
      leads: 1,
      booked: 0,
      showed: 0,
      won: 0,
      collected: 0,
    },
    {
      kind: 'link',
      code: 'post',
      src: 'post',
      label: 'A post',
      visits: 7,
      leads: 0,
      booked: 0,
      showed: 0,
      won: 0,
      collected: 0,
    },
  ];
  const sum = k => rows.reduce((s, r) => s + (r[k] || 0), 0);
  return {
    sample: true,
    from: p.from,
    to: p.to,
    role: 'owner',
    rows,
    total: {
      visits: sum('visits'),
      leads: sum('leads'),
      booked: sum('booked'),
      showed: sum('showed'),
      won: sum('won'),
      collected: sum('collected'),
    },
    live: { page: 'live', form: 'live', booking: 'live', email: 'live' },
  };
}

/**
 * The report as a CSV: sources and links, never a person. A cell a spreadsheet would run is kept as text.
 * @param {{ rows: SrcRow[] }} res
 * @param {(k: string) => string} name
 * @param {boolean} cash whether amounts may be shown here
 */
export function mktSourcesCsv(res, name, cash) {
  const cell = v => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ['Source', 'How', 'Visits', 'Enquiries', 'Calls booked', 'Calls showed', 'New clients'].concat(
    cash ? ['Collected (typed in)'] : [],
  );
  const lines = ((res && res.rows) || []).map(r =>
    [
      srcRowName(r, name),
      srcRowNote(r, name),
      typeof r.visits === 'number' ? r.visits : '',
      r.leads,
      r.booked,
      r.showed,
      r.won,
    ]
      .concat(cash ? [typeof r.collected === 'number' ? r.collected : ''] : [])
      .map(cell)
      .join(','),
  );
  return [head.map(cell).join(',')].concat(lines).join('\n');
}
