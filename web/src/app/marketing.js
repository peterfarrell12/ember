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

/** The pages of Marketing, in the order of its chips. */
export const MKT_VIEWS = /** @type {const} */ ([
  ['home', 'Overview'],
  ['page', 'Your page'],
  ['links', 'Links and sources'],
  ['content', 'Content'],
  ['mail', 'Email'],
]);
/**
 * The page a kept choice or an older way in lands on. Before the Overview there were two chips, 'page' and
 * 'mail', and both still land where they did.
 * @param {string} v
 * @param {boolean} mail whether this coach has the Email pages
 */
export function mktView(v, mail) {
  const k = MKT_VIEWS.some(x => x[0] === v) ? v : 'home';
  return k === 'mail' && !mail ? 'home' : k;
}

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
