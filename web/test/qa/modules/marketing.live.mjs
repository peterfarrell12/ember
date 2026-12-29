// Hawkeye's live pass on Marketing: is the area joined up end to end? One throwaway coach on a LOCAL Supabase only.
// A page, two tracked links, visits, enquiries through the page's own door, leads added by hand, calls and
// sales are seeded through the areas' own functions, with numbers that cannot agree by accident. Each figure is
// then read everywhere it is shown: the rows themselves, sales_figures, mkt_sources, the Overview's four
// figures, the Links and sources table and the Sales list a row opens. One number, read in several places,
// must be the same number. Then a link is retired on the screen and must still be retired after a reload.
//   cd supabase && npm run start && cd ../web && node test/qa/modules/marketing.live.mjs [--no-build] [--out qa-out]
// Writes <out>/live-marketing.json (the ledger and the saved-and-read-back checks) and pictures in <out>/shots.
import fs from 'node:fs';
import path from 'node:path';
import { act, settle } from '../boot.mjs';
import { local, closeSheets, until } from '../local.mjs';
import { asUser, ledger, num, words } from '../probe.mjs';
import { CALL_STARTER } from '../../../src/app/salescalls.js';

// this pass was written for the older Marketing, which ?try=off goes back to
process.env.EMBER_OLDER_MARKETING = '1';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', 'qa-out'));
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
const L = await local({ port: +arg('port', 8794), build: !process.argv.includes('--no-build') });
const { admin } = L;
const stamp = Date.now();
const me = { tag: 'coach', email: `qa-hawkeye-mkt-${stamp}@example.test`, name: 'Clint Barton' };
const slug = `hk-${stamp}`;
const book = ledger();
const trips = [];
const notes = [];
const note = (sev, title, detail) => {
  notes.push({ sev, title, detail });
  console.log(`note ${sev} ${title}: ${detail}`);
};
let pg = null;
const shot = (name, full = true) =>
  pg
    .screenshot({ path: path.join(out, `shots/live-marketing.${name}.jpg`), type: 'jpeg', quality: 70, fullPage: full })
    .catch(() => {});
const iso = d => d.toISOString().slice(0, 10);
const hours = h => new Date(Date.now() + h * 36e5);
const must = r => {
  if (r && r.error) throw new Error(r.error.message || String(r.error));
  return r && r.data;
};

/* what the seed makes true, for the last 30 days */
const WANT = {
  visits: 12, // 7 through the bio link, 2 through the gym poster, 3 to the plain address
  leads: 8, // 3 bio, 1 poster, 1 plain, 1 with another site's words only, 2 added by hand as referrals
  booked: 3, // two bio leads and one referral
  showed: 2,
  won: 2, // one bio lead on her call, one referral by hand
  collected: 800, // 500 and 300
  bio: { visits: 7, leads: 3, booked: 2, showed: 1, won: 1, collected: 500 },
  gym: { visits: 2, leads: 1, booked: 0, showed: 0, won: 0 },
  page: { visits: 3, leads: 1 },
  ref: { leads: 2, booked: 1, showed: 1, won: 1, collected: 300 },
  tt: { leads: 1 },
};
let pagesWas = null;

try {
  const made = await admin.auth.admin.createUser({ email: me.email, email_confirm: true });
  if (made.error) throw made.error;
  me.id = made.data.user.id;
  const ws = me.id;

  /* ---------- the seed ---------- */
  // pages are public on this LOCAL database for the length of the pass, as the owner would switch them on
  pagesWas = ((await admin.from('ember_settings').select('value').eq('key', 'pages_public')).data || [])[0];
  must(await admin.from('ember_settings').update({ value: true }).eq('key', 'pages_public'));
  must(
    await admin.from('coach_pages').insert({
      coach_id: ws,
      slug,
      name: 'Coach Clint',
      about: 'Strength for people who sit all day.',
      open: true,
      state: 'published',
    }),
  );
  must(
    await admin.from('coach_page_links').insert([
      { coach_id: ws, code: 'hkbio', label: 'Hawkeye bio', ch: 'ig' },
      { coach_id: ws, code: 'hkgym', label: 'Hawkeye poster', ch: 'gym' },
    ]),
  );
  const count = async (code, n) => {
    for (let i = 0; i < n; i++) must(await admin.rpc('coach_page_count', { p_slug: slug, p_code: code }));
  };
  await count('hkbio', WANT.bio.visits);
  await count('hkgym', WANT.gym.visits);
  await count('', WANT.page.visits);
  const enquire = async (first, more, net) => {
    const r = must(
      await admin.rpc('coach_page_enquire', {
        p_slug: slug,
        p: { first, email: `${first.toLowerCase()}.${stamp}@example.test`, ...more },
        p_net: `hk-net-${net}-${stamp}`,
      }),
    );
    if (!r || !r.ok) throw new Error(`the enquiry for ${first} was refused: ${JSON.stringify(r)}`);
  };
  await enquire('Ava', { s: 'hkbio' }, 1);
  await enquire('Ben', { s: 'hkbio' }, 2);
  await enquire('Cara', { s: 'hkbio' }, 3);
  await enquire('Dan', { s: 'hkgym' }, 4);
  await enquire('Eve', {}, 5);
  await enquire('Finn', { utm: { src: 'tt', source: 'tiktok', campaign: 'Hawkeye Reset' } }, 6);

  pg = await L.signIn(me, { width: 1440, height: 900 });
  await L.coachView(pg);
  const db = await asUser(L, me);
  const idOf = async first =>
    ((await admin.from('coach_leads').select('id').eq('ws', ws).eq('first', first)).data || [{}])[0].id;
  const id = {};
  for (const n of ['Ava', 'Ben', 'Cara', 'Dan', 'Eve', 'Finn']) id[n] = await idOf(n);
  for (const n of ['Gus', 'Hal']) {
    const r = await db.call('sales_lead_save', { p_ws: ws, p_id: null, p: { first: n, last: 'Ledger', src: 'ref' } });
    id[n] = (r && (r.id || (r.lead && r.lead.id))) || r;
  }
  const home0 = ((await db.call('sales_home')) || []).find(h => h.ws === ws) || {};
  const set0 = home0.settings || {};
  await db.call('sales_settings_save', {
    p: {
      ...set0,
      cur: 'EUR',
      calls: { ...(set0.calls || {}), tz: 'Europe/Dublin', types: [{ id: 'disc', n: 'Discovery call', mins: 15 }] },
    },
  });
  const stages = (((await db.call('sales_home')) || []).find(h => h.ws === ws) || {}).stages || [];
  const stage = kind => (stages.find(s => s.kind === kind) || {}).k;
  // three calls: Ava (bio) and Gus (referral) showed, Ben's (bio) is still to come
  const call = {};
  for (const [i, n] of ['Ava', 'Ben', 'Gus'].entries())
    call[n] = await db.call('sales_call_book', {
      p_lead: id[n],
      p: { type: 'disc', at: hours(30 + i * 2).toISOString() },
    });
  for (const [i, n] of ['Ava', 'Gus'].entries())
    must(
      await admin
        .from('coach_calls')
        .update({ starts_at: hours(-(3 + i)).toISOString() })
        .eq('id', call[n]),
    );
  for (const n of ['Ava', 'Gus']) await db.call('sales_call_outcome', { p_id: call[n], p_outcome: 'showed' });
  // Ava says yes on her call; Hal, a referral with no call, is won by hand
  await db.call('sales_call_close', { p_id: call.Ava, p: { result: 'won', value: '1500', offer: '12 weeks' } });
  await db.call('sales_lead_move', { p_id: id.Hal, p_to: stage('won'), p: { value: '900' } });
  const sale = async n => {
    const s = await db.call('sales_sale', { p_lead: id[n] });
    return (s && (s.id || (s.sale && s.sale.id))) || null;
  };
  await db.call('sales_pay_put', {
    p_sale: await sale('Ava'),
    p: { amount: '500', on: iso(new Date()), how: 'bank' },
  });
  await db.call('sales_pay_put', {
    p_sale: await sale('Hal'),
    p: { amount: '300', on: iso(new Date()), how: 'bank' },
  });

  /* ---------- the rows themselves ---------- */
  const t = async (table, col = 'ws') => (await admin.from(table).select('*').eq(col, ws)).data || [];
  const leads = await t('coach_leads'),
    calls = await t('coach_calls'),
    sales = await t('coach_sales'),
    pays = await t('coach_sale_payments'),
    visits = await t('coach_page_visits', 'coach_id');
  const vsum = f => visits.filter(f).reduce((a, v) => a + +(v.n ?? v.count ?? v.visits ?? 0), 0);
  const vcode = v => v.code ?? v.link ?? '';
  const by = (src, tag) => leads.filter(l => l.src === src && (tag === undefined || (l.src_tag || '') === tag));
  const rows = {
    visits: vsum(() => true),
    bioVisits: vsum(v => vcode(v) === 'hkbio'),
    leads: leads.length,
    bioLeads: by('ig', 'hkbio').length,
    booked: calls.length,
    showed: calls.filter(c => c.outcome === 'showed').length,
    won: sales.filter(s => !s.void_at).length,
    collected: pays.reduce((a, p) => a + +p.amount, 0),
  };

  /* ---------- the functions ---------- */
  const from = iso(hours(-24 * 29)),
    to = iso(new Date());
  const fig = ((await db.call('sales_figures', { p_ws: ws, p_from: from, p_to: to, p_by: '' })).rows || [])[0] || {};
  const byTag = (await db.call('sales_figures', { p_ws: ws, p_from: from, p_to: to, p_by: 'tag' })).rows || [];
  const tagBio = byTag.find(r => /^ig\|hkbio\|/.test(r.k)) || {};
  const src = await db.call('mkt_sources', { p_from: from, p_to: to });
  const sr = (kind, key) => (src.rows || []).find(r => r.kind === kind && (r.code || r.src) === key) || {};
  const sBio = sr('link', 'hkbio'),
    sGym = sr('link', 'hkgym'),
    sPage = sr('page', 'page'),
    sRef = sr('hand', 'ref'),
    sTt = sr('nolink', 'tt');
  const live = await db.call('mkt_live');

  /* ---------- Marketing: the Overview ---------- */
  await L.fresh(pg, true);
  await closeSheets(pg);
  if (await pg.locator('[data-act="coachSetupLater"]').count()) await act(pg, 'coachSetupLater');
  await act(pg, 'tab', { tab: 'mkt' });
  await pg.waitForSelector('#mkPage', { timeout: 20000 });
  await act(pg, 'mhGo', { v: 'home' });
  await until('the Overview’s figures', async () => (await pg.locator('#mhFigs [data-k]').count()) > 0, 20000).catch(
    () => {},
  );
  await settle(pg, 600);
  const ovr = {};
  for (const k of ['visits', 'leads', 'booked', 'won']) ovr[k] = num(await words(pg, `#mhFigs [data-k="${k}"] b`));
  const strip = {};
  for (const k of ['page', 'form', 'booking', 'email'])
    strip[k] = await words(pg, `#mkLive .mh-live-i[data-k="${k}"] b`);
  const ovrLine = await words(pg, '#mhLine');
  await shot('overview');

  /* ---------- Marketing: Links and sources ---------- */
  await act(pg, 'mhGo', { v: 'links' });
  await until('the sources table', async () => (await pg.locator('#mhTbl .mh-r').count()) > 1, 20000).catch(() => {});
  await settle(pg, 600);
  const cell = async (rowSel, w) => num(await words(pg, `#mhTbl ${rowSel} .mh-c[data-w="${w}"]`));
  const rowOf = async sel => ({
    visits: await cell(sel, 'Visits'),
    leads: await cell(sel, 'Enquiries'),
    booked: await cell(sel, 'Calls booked'),
    showed: await cell(sel, 'Showed'),
    won: await cell(sel, 'Clients'),
    collected: await cell(sel, 'Collected'),
  });
  const tBio = await rowOf('.mh-r[data-code="hkbio"]'),
    tGym = await rowOf('.mh-r[data-code="hkgym"]'),
    tRef = await rowOf('.mh-r[data-kind="hand"][data-src="ref"]'),
    tPage = await rowOf('.mh-r[data-kind="page"]'),
    tTt = await rowOf('.mh-r[data-kind="nolink"][data-src="tt"]'),
    tAll = await rowOf('.mh-r.mh-tot');
  const tblLine = await words(pg, '#mhLine');
  await shot('sources');

  /* ---------- a row opens Sales on those people ---------- */
  let opened = null,
    openedRef = null;
  const openRow = async sel => {
    await act(pg, 'tab', { tab: 'mkt' });
    await act(pg, 'mhGo', { v: 'links' });
    await pg.waitForSelector(`#mhTbl ${sel} .mh-open`, { timeout: 15000 });
    await pg.click(`#mhTbl ${sel} .mh-open`);
    await pg.waitForSelector('#slPage', { timeout: 20000 });
    await until('the Sales list', async () => (await pg.locator('#slList').count()) > 0, 15000).catch(() => {});
    await settle(pg, 600);
    return pg.evaluate(() => {
      const l = document.querySelector('#slList');
      if (!l) return null;
      const body = l.querySelectorAll('tbody tr').length;
      return body || l.querySelectorAll('.sl-rows > *').length;
    });
  };
  try {
    opened = await openRow('.mh-r[data-code="hkbio"]');
    await shot('sales-from-link');
    openedRef = await openRow('.mh-r[data-kind="hand"][data-src="ref"]');
  } catch (e) {
    note('P2', 'A source row did not open Sales', String((e && e.message) || e).split('\n')[0]);
  }

  /* ---------- a lead's page names the link ---------- */
  let leadSays = null;
  try {
    await act(pg, 'slOpen', { lead: id.Ava });
    await settle(pg, 1200);
    leadSays = await pg.evaluate(() => {
      const el = document.querySelector('#slLead, #sllBody, .sll, [id^="sll"]') || document.body;
      const t = el.innerText.replace(/\s+/g, ' ');
      const m = t.match(/[^.|]{0,60}Hawkeye bio[^.|]{0,20}/);
      return m ? m[0].trim() : null;
    });
    await shot('lead');
    await closeSheets(pg);
  } catch (e) {
    note('P3', 'The lead’s page could not be read', String((e && e.message) || e).split('\n')[0]);
  }

  /* ---------- the ledger ---------- */
  book.figure('Visits to the page (all)', WANT.visits, {
    'the rows': rows.visits,
    'mkt_sources total': src.total && src.total.visits,
    'the Overview': ovr.visits,
    'Links and sources, Everything': tAll.visits,
  });
  book.figure('Enquiries (all)', WANT.leads, {
    'the rows': rows.leads,
    sales_figures: +fig.leads,
    'mkt_sources total': src.total && src.total.leads,
    'the Overview': ovr.leads,
    'Links and sources, Everything': tAll.leads,
  });
  book.figure('Calls booked (all)', WANT.booked, {
    'the rows': rows.booked,
    sales_figures: +fig.booked,
    'mkt_sources total': src.total && src.total.booked,
    'the Overview': ovr.booked,
    'Links and sources, Everything': tAll.booked,
  });
  book.figure('Calls that showed (all)', WANT.showed, {
    'the rows': rows.showed,
    sales_figures: +fig.showed,
    'mkt_sources total': src.total && src.total.showed,
    'Links and sources, Everything': tAll.showed,
  });
  book.figure('New clients (all)', WANT.won, {
    'the rows': rows.won,
    sales_figures: +fig.won,
    'mkt_sources total': src.total && src.total.won,
    'the Overview': ovr.won,
    'Links and sources, Everything': tAll.won,
  });
  book.figure('Collected (all)', WANT.collected, {
    'the rows': rows.collected,
    sales_figures: +fig.collected,
    'mkt_sources total': src.total && +src.total.collected,
    'Links and sources, Everything': tAll.collected,
  });
  book.figure('The bio link: visits', WANT.bio.visits, {
    'the rows': rows.bioVisits,
    mkt_sources: sBio.visits,
    'Links and sources': tBio.visits,
  });
  book.figure('The bio link: enquiries', WANT.bio.leads, {
    'the rows': rows.bioLeads,
    'sales_figures by link': tagBio.leads == null ? undefined : +tagBio.leads,
    mkt_sources: sBio.leads,
    'Links and sources': tBio.leads,
    'the Sales list its row opens': opened == null ? undefined : opened,
  });
  book.figure('The bio link: calls booked', WANT.bio.booked, {
    'sales_figures by link': tagBio.booked == null ? undefined : +tagBio.booked,
    mkt_sources: sBio.booked,
    'Links and sources': tBio.booked,
  });
  book.figure('The bio link: showed', WANT.bio.showed, { mkt_sources: sBio.showed, 'Links and sources': tBio.showed });
  book.figure('The bio link: clients', WANT.bio.won, { mkt_sources: sBio.won, 'Links and sources': tBio.won });
  book.figure('The bio link: collected', WANT.bio.collected, {
    mkt_sources: sBio.collected == null ? undefined : +sBio.collected,
    'Links and sources': tBio.collected,
  });
  book.figure('The gym poster: visits', WANT.gym.visits, {
    mkt_sources: sGym.visits,
    'Links and sources': tGym.visits,
  });
  book.figure('The gym poster: enquiries', WANT.gym.leads, {
    mkt_sources: sGym.leads,
    'Links and sources': tGym.leads,
  });
  book.figure('The plain address: visits', WANT.page.visits, {
    mkt_sources: sPage.visits,
    'Links and sources': tPage.visits,
  });
  book.figure('The plain address: enquiries', WANT.page.leads, {
    mkt_sources: sPage.leads,
    'Links and sources': tPage.leads,
  });
  book.figure('Referrals added by hand: enquiries', WANT.ref.leads, {
    mkt_sources: sRef.leads,
    'Links and sources': tRef.leads,
    'the Sales list its row opens': openedRef == null ? undefined : openedRef,
  });
  book.figure('Referrals added by hand: clients', WANT.ref.won, {
    mkt_sources: sRef.won,
    'Links and sources': tRef.won,
  });
  book.figure('Referrals added by hand: collected', WANT.ref.collected, {
    mkt_sources: sRef.collected == null ? undefined : +sRef.collected,
    'Links and sources': tRef.collected,
  });
  book.figure('Another site’s words, no link: enquiries', WANT.tt.leads, {
    mkt_sources: sTt.leads,
    'Links and sources': tTt.leads,
  });
  // a row with no visit count draws none, never a nought
  for (const [name, row, srow] of [
    ['Referrals added by hand', tRef, sRef],
    ['Another site’s words', tTt, sTt],
  ])
    if (row.visits != null || 'visits' in srow)
      note(
        'P2',
        `${name}: a visit figure is drawn`,
        `the table shows ${row.visits}; a source typed by hand has no visits to count`,
      );
  // the sentence above the table is made by counting: it must be the same on both screens
  if (ovrLine && tblLine && ovrLine !== tblLine)
    note('P2', 'The line in words differs between the Overview and the table', `"${ovrLine}" against "${tblLine}"`);
  // the strip, against what the database says is live
  const liveWant = live && (live.page || live.rows || live);
  notes.push({
    sev: 'info',
    title: 'What is live, as the strip said it',
    detail: `Your page: ${strip.page}. Enquiry form: ${strip.form}. Booking: ${strip.booking}. Email: ${strip.email}. (mkt_live answered ${JSON.stringify(liveWant).slice(0, 300)})`,
  });
  if (strip.page && !/live/i.test(strip.page))
    note(
      'P1',
      'The strip does not say the page is live',
      `pages are public and the page is published, and the strip says "${strip.page}"`,
    );
  if (leadSays == null)
    note(
      'P2',
      'A lead’s page does not name the link they came in on',
      'Ava came through "Hawkeye bio"; her page does not say so',
    );
  else notes.push({ sev: 'info', title: 'A lead’s page names its link', detail: leadSays });

  /* ---------- changed on the screen, and still so after a reload: a link retired ---------- */
  const trip = { name: 'Retire the poster link from the sources table', want: 'retired', ok: false, steps: {} };
  try {
    await act(pg, 'tab', { tab: 'mkt' });
    await act(pg, 'mhGo', { v: 'links' });
    await pg.waitForSelector('#mhTbl .mh-r[data-code="hkgym"] [data-act="wpLinkGone"]', { timeout: 15000 });
    await pg.click('#mhTbl .mh-r[data-code="hkgym"] [data-act="wpLinkGone"]');
    await settle(pg, 600);
    // a sheet may ask first
    const yes = pg.locator('.scrim [data-act="wpLinkGoneGo"], .scrim .btn.danger, .scrim [data-act$="Go"]').first();
    if (await yes.count()) await yes.click();
    await settle(pg, 800);
    trip.steps.said = true;
    const gone = async () =>
      ((await admin.from('coach_page_links').select('gone').eq('coach_id', ws).eq('code', 'hkgym')).data || [{}])[0]
        .gone;
    await until('the link retired in the database', gone, 8000).catch(() => {});
    trip.steps.stored = (await gone()) ? 'retired' : 'still live';
    await L.fresh(pg, true);
    await act(pg, 'tab', { tab: 'mkt' });
    await act(pg, 'mhGo', { v: 'links' });
    await until('the sources table', async () => (await pg.locator('#mhTbl .mh-r').count()) > 1, 20000).catch(() => {});
    await settle(pg, 600);
    const row = pg.locator('#mhTbl .mh-r[data-code="hkgym"]');
    trip.steps.shown = !(await row.count())
      ? 'row gone'
      : (await row.first().getAttribute('class')).includes('gone')
        ? 'retired'
        : 'still live';
    // its past is kept: two visits and one enquiry stand behind it
    const kept = await rowOf('.mh-r[data-code="hkgym"]');
    trip.ok = trip.steps.stored === 'retired' && trip.steps.shown === 'retired' && kept.leads === WANT.gym.leads;
    if (!trip.ok)
      trip.why = `database: ${trip.steps.stored}; after a reload: ${trip.steps.shown}; enquiries kept: ${kept.leads}`;
    await shot('retired');
  } catch (e) {
    trip.why = String((e && e.message) || e)
      .split('\n')[0]
      .slice(0, 240);
  }
  console.log(`${trip.ok ? 'ok  ' : 'FAIL'} saved and read back: ${trip.name}${trip.ok ? '' : ' :: ' + trip.why}`);
  trips.push(trip);

  /* ---------- every width and theme, on the seeded account ---------- */
  for (const [w, h] of [
    [320, 700],
    [390, 844],
    [1280, 800],
    [1440, 900],
  ])
    for (const theme of ['light', 'dark']) {
      await pg.setViewportSize({ width: w, height: h });
      await pg.emulateMedia({ colorScheme: theme });
      await L.fresh(pg, true);
      for (const v of ['home', 'links']) {
        await act(pg, 'tab', { tab: 'mkt' });
        await act(pg, 'mhGo', { v });
        await until(
          'the page',
          async () => (await pg.locator(v === 'home' ? '#mhFigs [data-k]' : '#mhTbl .mh-r').count()) > 0,
          15000,
        ).catch(() => {});
        await settle(pg, 700);
        const wide = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (wide > 2)
          note(
            'P1',
            `Marketing ${v === 'home' ? 'Overview' : 'Links and sources'} scrolls sideways at ${w}`,
            `${wide}px wider than the screen (${theme})`,
          );
        await pg
          .screenshot({
            path: path.join(out, `shots/mkt-${v}@${w}-${theme}.jpg`),
            type: 'jpeg',
            quality: 70,
            fullPage: true,
          })
          .catch(() => {});
      }
    }
  await pg.emulateMedia({ colorScheme: 'light' });
  await pg.setViewportSize({ width: 1440, height: 900 });

  /* ---------- round 2: the page editor as cards; a published page keeps a draft until Publish changes ---------- */
  const edit = {
    name: 'A published page: a new headline waits as a draft through a reload, then goes live on Publish changes',
    want: 'Hawkeye was here',
    ok: false,
    steps: {},
  };
  try {
    const headline = async () =>
      ((await admin.from('coach_pages').select('headline').eq('coach_id', ws)).data || [{}])[0].headline || '';
    const openEd = async () => {
      await act(pg, 'tab', { tab: 'mkt' });
      await act(pg, 'mhGo', { v: 'page' });
      await settle(pg, 1500);
      await act(pg, 'webOpen');
      await pg.waitForSelector('#wpEd .wp-card', { timeout: 15000 });
      if (
        !(await pg
          .locator('#wpH')
          .isVisible()
          .catch(() => false))
      )
        await pg.click('#wpEd .wp-card[data-c="head"] .wp-card-t');
      await pg.waitForSelector('#wpH', { state: 'visible', timeout: 8000 });
    };
    const before = await headline();
    await pg.setViewportSize({ width: 320, height: 700 });
    await L.fresh(pg, true);
    await openEd();
    await settle(pg, 500);
    const wide = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (wide > 2)
      note('P1', 'The page editor scrolls sideways at 320 with a card open', `${wide}px wider than the screen`);
    await shot('editor-320', false);
    await pg.fill('#wpH', edit.want);
    await pg.locator('#wpH').blur();
    await settle(pg, 3500);
    await shot('editor-320-draft', false);
    await closeSheets(pg);
    await settle(pg, 2500);
    edit.steps.whileDraft = (await headline()) === before ? 'visitors still read the old one' : 'went live at once';
    await pg.setViewportSize({ width: 1440, height: 900 });
    await L.fresh(pg, true);
    await openEd();
    edit.steps.afterReload = await pg.inputValue('#wpH');
    await shot('editor-1440', false);
    await pg.click('#wpGo');
    await until('the headline published', async () => (await headline()) === edit.want, 10000).catch(() => {});
    edit.steps.stored = await headline();
    await closeSheets(pg);
    edit.ok =
      edit.steps.whileDraft === 'visitors still read the old one' &&
      edit.steps.afterReload === edit.want &&
      edit.steps.stored === edit.want;
    if (!edit.ok) edit.why = JSON.stringify(edit.steps);
  } catch (e) {
    edit.why = String((e && e.message) || e)
      .split('\n')[0]
      .slice(0, 240);
    await shot('editor-stopped', false);
    await closeSheets(pg).catch(() => {});
  }
  console.log(`${edit.ok ? 'ok  ' : 'FAIL'} saved and read back: ${edit.name}${edit.ok ? '' : ' :: ' + edit.why}`);
  trips.push(edit);

  /* ---------- round 2: Content, and Email's follow-up sets, at a phone's width and a computer's ---------- */
  for (const [w, h] of [
    [320, 700],
    [1280, 800],
  ]) {
    await pg.setViewportSize({ width: w, height: h });
    await L.fresh(pg, true);
    for (const [v, name] of [
      ['content', 'Content'],
      ['mail', 'Email'],
    ]) {
      await act(pg, 'tab', { tab: 'mkt' });
      await act(pg, 'mhGo', { v }).catch(() => {});
      await settle(pg, 2000);
      const wide = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (wide > 2) note('P1', `Marketing ${name} scrolls sideways at ${w}`, `${wide}px wider than the screen`);
      await pg
        .screenshot({
          path: path.join(out, `shots/mkt-${v}@${w}-light.jpg`),
          type: 'jpeg',
          quality: 70,
          fullPage: true,
        })
        .catch(() => {});
    }
  }
  await pg.setViewportSize({ width: 1440, height: 900 });

  /* ---------- the handoff: a call booked from the public page's button, through a tracked link ---------- */
  // The coach's page sends a visitor who came in on a link to lead.html?b=<address>&from=<the link's code>.
  // The booking must land in Sales as a booked call, filed under that link, and Marketing's table must count it.
  const hand = {
    name: 'A call booked from the page’s button keeps its link: Sales has the call, Marketing counts it',
    want: `one more enquiry and one more call booked on "Hawkeye bio"`,
    ok: false,
    steps: {},
  };
  const pubWas = ((await admin.from('ember_settings').select('value').eq('key', 'sales_public')).data || [])[0];
  try {
    must(await admin.from('ember_settings').upsert({ key: 'sales_public', value: true }));
    const st0 = (((await db.call('sales_home')) || []).find(h => h.ws === ws) || {}).settings || {};
    const all = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, [['00:00', '23:45']]]));
    await db.call('sales_settings_save', {
      p: {
        ...st0,
        calls: {
          ...(st0.calls || {}),
          tz: 'Europe/Dublin',
          week: all,
          off: [],
          types: [{ ...CALL_STARTER(), notice: 1, ahead: 7 }],
        },
        pub: { ...(st0.pub || {}), on: true },
      },
    });
    // what the site's Worker is told about this page, asked as a visitor would be
    const web = await fetch(`${L.env.API_URL}/rest/v1/rpc/coach_page_web`, {
      method: 'POST',
      headers: {
        apikey: L.env.ANON_KEY,
        Authorization: 'Bearer ' + L.env.ANON_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_slug: slug }),
    })
      .then(r => r.json())
      .catch(() => null);
    hand.steps.pageSaysBooking = !!(web && (web.booking === true || (web.page && web.page.booking === true)));
    await act(pg, 'tab', { tab: 'mkt' });
    await act(pg, 'mhGo', { v: 'links' });
    await until('the sources table', async () => (await pg.locator('#mhTbl .mh-r').count()) > 1, 20000).catch(() => {});
    await settle(pg, 600);
    const before = await rowOf('.mh-r[data-code="hkbio"]');
    const SITE = L.APP.replace(/index\.html$/, '');
    const ctx = await L.br.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const v = await ctx.newPage();
    await v.goto(`${SITE}lead.html?b=${slug}&from=hkbio`);
    await v.waitForSelector('#lead .ld-card', { timeout: 20000 });
    await v.fill('#ldFirst', 'Ivy');
    await v.fill('#ldLast', 'Handoff');
    await v.fill('#ldEmail', `ivy.${stamp}@example.test`);
    await v.click('#ldNext');
    await v.waitForSelector('#ldTimes .ld-time', { timeout: 20000 });
    hand.steps.nothingTicked = !(await v.isChecked('#ldAgree'));
    await v.click('#ldTimes .ld-time:nth-child(1)');
    await v.check('#ldAgree');
    await v.click('#ldBook');
    await v.waitForSelector('#ldBooked', { timeout: 20000 });
    await v
      .screenshot({ path: path.join(out, 'shots/live-marketing.handoff-booked-390.jpg'), type: 'jpeg', quality: 70 })
      .catch(() => {});
    await ctx.close();
    const ivy =
      ((await admin.from('coach_leads').select('id,kind,src,src_tag').eq('ws', ws).eq('first', 'Ivy')).data || [])[0] ||
      {};
    hand.steps.lead = `${ivy.kind} · src ${ivy.src} · tag ${ivy.src_tag}`;
    const ivyCalls = ivy.id
      ? ((await admin.from('coach_calls').select('id').eq('lead_id', ivy.id)).data || []).length
      : 0;
    hand.steps.calls = ivyCalls;
    await L.fresh(pg, true);
    await act(pg, 'tab', { tab: 'mkt' });
    await act(pg, 'mhGo', { v: 'links' });
    await until('the sources table', async () => (await pg.locator('#mhTbl .mh-r').count()) > 1, 20000).catch(() => {});
    await settle(pg, 800);
    const after = await rowOf('.mh-r[data-code="hkbio"]');
    hand.steps.table = `enquiries ${before.leads} to ${after.leads}, calls booked ${before.booked} to ${after.booked}`;
    await shot('handoff-sources');
    // and Sales shows the person, under the link's name, with the call
    await act(pg, 'slOpen', { lead: ivy.id });
    await until('her page', async () => (await pg.locator('#slTl').count()) > 0, 15000).catch(() => {});
    await settle(pg, 800);
    const her = await pg.evaluate(() => document.body.innerText);
    hand.steps.salesNamesLink = /Hawkeye bio/.test(her);
    hand.steps.salesHasCall = /Intro call/i.test(her);
    await shot('handoff-lead');
    await closeSheets(pg);
    hand.ok =
      hand.steps.pageSaysBooking &&
      ivy.kind === 'booked' &&
      ivy.src === 'ig' &&
      ivy.src_tag === 'hkbio' &&
      ivyCalls === 1 &&
      after.leads === (before.leads || 0) + 1 &&
      after.booked === (before.booked || 0) + 1 &&
      hand.steps.salesNamesLink &&
      hand.steps.salesHasCall;
    if (!hand.ok) hand.why = JSON.stringify(hand.steps);
  } catch (e) {
    hand.why =
      String((e && e.message) || e)
        .split('\n')[0]
        .slice(0, 240) +
      ' ' +
      JSON.stringify(hand.steps);
  } finally {
    if (pubWas) await admin.from('ember_settings').update({ value: pubWas.value }).eq('key', 'sales_public');
  }
  console.log(`${hand.ok ? 'ok  ' : 'FAIL'} saved and read back: ${hand.name}${hand.ok ? '' : ' :: ' + hand.why}`);
  trips.push(hand);

  /* ---------- an Ember admin's list of what is switched on ---------- */
  try {
    must(await admin.from('ember_admins').insert({ user_id: ws }));
    const adm = await db.call('mkt_admin_state');
    notes.push({ sev: 'info', title: 'mkt_admin_state, as an admin', detail: JSON.stringify(adm).slice(0, 600) });
    await L.fresh(pg, true);
    // the app learns who is an admin when the page's own card is read
    await act(pg, 'tab', { tab: 'mkt' });
    await act(pg, 'mhGo', { v: 'page' });
    await settle(pg, 2500);
    await act(pg, 'mhAdmin').catch(() => {});
    await until('the admin’s list', async () => (await pg.locator('#mhAdm').count()) > 0, 8000).catch(() => {});
    await settle(pg, 1500);
    const admText = await words(pg, '#mhAdm');
    if (!admText) note('P2', 'The admin’s Marketing list did not open', 'A.mhAdmin drew no #mhAdm for an Ember admin');
    else notes.push({ sev: 'info', title: 'The admin’s list on the screen', detail: admText.slice(0, 500) });
    await shot('admin', false);
    await closeSheets(pg);
    await admin.from('ember_admins').delete().eq('user_id', ws);
  } catch (e) {
    note('P3', 'The admin’s list could not be checked', String((e && e.message) || e).split('\n')[0]);
  }
} catch (e) {
  note(
    'P0',
    'The live pass stopped',
    String((e && e.stack) || e)
      .split('\n')
      .slice(0, 3)
      .join(' | '),
  );
  if (pg) await shot('stopped');
} finally {
  if (pagesWas) await admin.from('ember_settings').update({ value: pagesWas.value }).eq('key', 'pages_public');
  if (me.id) {
    await admin.from('ember_admins').delete().eq('user_id', me.id);
    await admin.auth.admin.deleteUser(me.id).catch(() => {});
  }
  fs.writeFileSync(
    path.join(out, 'live-marketing.json'),
    JSON.stringify(
      { at: new Date().toISOString(), want: WANT, ledger: book.lines, trips, notes, errors: (pg && pg.qaErrors) || [] },
      null,
      1,
    ),
  );
  await L.stop();
}
const bad = book.lines.filter(l => l.state === 'disagree').length,
  gap = book.lines.filter(l => l.state === 'not-shown').length;
console.log(
  `\nLedger: ${book.lines.length} figures, ${bad} disagree, ${gap} not shown somewhere. Saved and read back: ${trips.filter(t => t.ok).length} of ${trips.length}.`,
);
process.exit(0);
