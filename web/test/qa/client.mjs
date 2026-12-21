// The QA agent's client pass: Ember as someone who has a coach, both ends of each flow. Against a LOCAL Supabase
// only, it makes a throwaway coach and a throwaway client (qa-...@example.test), joins them by an invitation with
// every area shared, and then runs the flows in flows/client/*.mjs: the coach does a thing in the coach view, the
// client's app is checked and photographed, the client answers, and the coach's side is checked again. At the
// end the client's screens are walked at every width and theme with the layout checks. Both accounts are deleted.
//   cd supabase && npm ci && npm run start && cd ../web && node test/qa/client.mjs [--out qa-out]
//     [--flows forms,training] [--no-walk] [--widths 320,390,1280,1440] [--themes light,dark] [--no-build] [--port 8799]
// Writes <out>/client.json (steps) and adds its screens to <out>/walk.json as ids starting "cl.".
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { act, settle } from './boot.mjs';
import { sigOf, capture, line } from './capture.mjs';
import { WIDTHS } from './screens.mjs';
import { local, until, text, closeSheets, celebrations, fillSure } from './local.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const has = k => process.argv.includes('--' + k);
const out = path.resolve(arg('out', 'qa-out'));
const widths = arg('widths', '320,390,1280,1440').split(',').map(Number);
const themes = arg('themes', 'light,dark').split(',');
const ALL = [
  'start',
  'forms',
  'training',
  'race',
  'habits',
  'library',
  'nutrition',
  'groups',
  'messages',
  'media',
  'refer',
  'sharing',
  // after sharing: an ended break changes what the client's page draws, and sharing compares its cards before and after
  'life',
  'deeper',
  'addclient',
  'winask',
  'money',
];
const wanted = arg('flows', ALL.join(',')).split(',').filter(Boolean);
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });

const L = await local({ port: +arg('port', 8799), build: !has('no-build') });
const { admin, APP } = L;
const stamp = Date.now();
const who = {
  coach: { tag: 'coach', email: `qa-coach-${stamp}@example.test`, name: 'Coach Ann' },
  client: { tag: 'client', email: `qa-client-${stamp}@example.test`, name: 'Bee' },
};
const steps = [];
const results = [];
let pages = [];
const step = async (name, run) => {
  const t0 = Date.now();
  try {
    await run();
    steps.push({ ok: true, name });
    console.log('ok  ', name, `(${Math.round((Date.now() - t0) / 1000)}s)`);
    return true;
  } catch (e) {
    const msg = String((e && e.message) || e)
      .split('\n')
      .slice(0, 4)
      .join(' | ');
    steps.push({ ok: false, name, error: msg });
    console.log('FAIL', name, '\n     ', msg);
    for (const pg of pages) {
      const seen = await pg
        .evaluate(() => {
          const open = [...document.querySelectorAll('.sheet')].map(x => (x.id || x.className).slice(0, 40));
          const t = (document.querySelector('.scrim:last-of-type .sheet') || document.querySelector('#main')).innerText;
          return 'sheets: [' + open.join(', ') + '] text: ' + t.replace(/\s+/g, ' ').slice(0, 300);
        })
        .catch(e => 'unreadable: ' + e.message);
      console.log('      ', pg.qaWho + ':', seen);
      // what was on the screen when it failed, since a failure is often the finding
      const f = `shots/fail-${steps.length}-${pg.qaWho}.jpg`;
      await pg.screenshot({ path: path.join(out, f), type: 'jpeg', quality: 60 }).catch(() => {});
    }
    for (const pg of pages) await closeSheets(pg).catch(() => {});
    return false;
  }
};

/** Photograph and lint what one person has open now, at phone sizes: 390 light and 320 dark, or all four.
 *  The window goes back to 390 by 844, light. Pictures are <out>/shots/cl.<id>@<width>-<theme>.jpg */
async function snap(pg, id, { all = false, name = id, area = 'Flows' } = {}) {
  const combos = all
    ? [
        [390, 'light'],
        [390, 'dark'],
        [320, 'light'],
        [320, 'dark'],
      ]
    : [
        [390, 'light'],
        [320, 'dark'],
      ];
  for (const [w, theme] of combos) {
    const h = WIDTHS[w] || 844;
    await pg.setViewportSize({ width: w, height: h });
    await pg.emulateMedia({ colorScheme: theme });
    await settle(pg, 350);
    const r = { id: 'cl.' + id, area, name, w, theme, acct: true, opened: true, who: pg.qaWho };
    try {
      await capture(pg, r, { out, w, h, base: `cl.${id}@${w}-${theme}` });
    } catch (e) {
      r.error = String(e.message || e).split('\n')[0];
    }
    results.push(r);
    console.log('     ', line(r));
  }
  await pg.setViewportSize({ width: 390, height: 844 });
  await pg.emulateMedia({ colorScheme: 'light' });
  await settle(pg, 300);
}

const ctx = {
  L,
  admin,
  APP,
  who,
  out,
  step,
  snap,
  act,
  settle,
  until,
  text,
  closeSheets,
  celebrations,
  fillSure,
  assert,
  link: null, // the coach_links row once joined
  clientId: '', // the client's id in the coach's app ("u:...")
  /** the part of what the coach has set for this client, as the server holds it */
  assign: async () => {
    const { data } = await admin.from('coach_assign').select('data').eq('link_id', ctx.link.id);
    return (data && data[0] && data[0].data) || {};
  },
  /** the copy the client's app last sent the coach */
  shared: async () => {
    const { data } = await admin.from('coach_status').select('data').eq('link_id', ctx.link.id);
    return (data && data[0] && data[0].data) || {};
  },
  /** the coach: reload (which reads what clients sent), in the coach view, with this client's page open */
  openClient: async (pg, tab) => {
    await L.fresh(pg, true);
    await act(pg, 'tab', { tab: 'clients' });
    await pg.waitForSelector('[data-act="coClient"][data-id^="u:"]', { timeout: 20000 });
    await pg.click('[data-act="coClient"][data-id^="u:"]');
    await pg.waitForSelector('#ccBody', { timeout: 15000 });
    if (tab) {
      // a section inside one of the seven tabs has no button until its tab is open: the action reaches either
      await act(pg, 'ccTab', { t: tab });
      await settle(pg, 500);
    }
  },
  /** the client: reload on Today, with whatever arrived */
  home: async pg => {
    await pg.goto(APP + '#today');
    await L.fresh(pg, false);
    await settle(pg, 1200);
    await celebrations(pg);
  },
};

try {
  for (const p of Object.values(who)) {
    const { data, error } = await admin.auth.admin.createUser({ email: p.email, email_confirm: true });
    if (error) throw error;
    p.id = data.user.id;
  }
  const a = (ctx.a = await L.signIn(who.coach));
  const b = (ctx.b = await L.signIn(who.client));
  pages = [a, b];

  const joined = await step('the coach invites, the client shares every area and accepts', async () => {
    await L.coachView(a);
    await act(a, 'cgInvite');
    await a.waitForSelector('#ciFirst', { timeout: 15000 });
    if (await a.locator('#ciMe').isHidden()) await act(a, 'cgInviteName');
    await a.fill('#ciMe', who.coach.name);
    await a.fill('#ciFirst', who.client.name);
    await a.click('#ciGo');
    await a.waitForSelector('#ciOut .sq-code', { timeout: 15000 });
    ctx.code = (await a.innerText('#ciOut .sq-code')).trim();
    await closeSheets(a);
    await b.goto(APP + '#coach=' + ctx.code.toLowerCase());
    await b.waitForSelector('#cjBody', { timeout: 30000 });
    if (wanted.includes('start'))
      await snap(b, 'join', { all: true, name: 'The invitation: what to share', area: 'Joining' });
    for (let i = 0; i < 12; i++) {
      const off = b.locator('#cjBody [data-act="cgShare"][aria-pressed="false"]');
      if (!(await off.count())) break;
      await off.first().click();
      await settle(b, 200);
    }
    await b.fill('#cjName', who.client.name);
    await b.click('#cjGo');
    await b.waitForFunction(() => !document.querySelector('#cjBody'), null, { timeout: 20000 });
    await settle(b, 800);
    if (await b.locator('#tgBody').count()) await L.targets(b);
    await L.saved(b);
    await closeSheets(b);
    await until('the link on the server', async () => {
      const { data } = await admin.from('coach_links').select('*').eq('coach_id', who.coach.id);
      ctx.link = (data || []).find(l => l.client_id === who.client.id && l.status === 'active');
      return !!ctx.link;
    });
    await until("the client's shared copy on the server", async () => !!Object.keys(await ctx.shared()).length);
    await L.fresh(a, true);
    await act(a, 'tab', { tab: 'clients' });
    await a.waitForSelector('[data-act="coClient"][data-id^="u:"]', { timeout: 20000 });
    ctx.clientId = await a.getAttribute('[data-act="coClient"][data-id^="u:"]', 'data-id');
  });

  if (joined)
    for (const f of wanted) {
      const file = new URL(`./flows/client/${f}.mjs`, import.meta.url);
      if (!fs.existsSync(file)) continue;
      const mod = await import(file);
      for (const fl of mod.default) {
        if (arg('only', '') && !arg('only', '').split(',').includes(fl.id)) continue;
        const before = [a.qaErrors.length, b.qaErrors.length];
        await step(`${f}: ${fl.name}`, () => fl.run(ctx));
        const errs = a.qaErrors.slice(before[0]).concat(b.qaErrors.slice(before[1]));
        if (errs.length) {
          steps.push({
            ok: false,
            name: `${f}: ${fl.name}: no errors on either page`,
            error: errs.slice(0, 3).join(' | '),
          });
          console.log('FAIL errors during', fl.id, errs.slice(0, 3).join(' | ').slice(0, 400));
        }
      }
    }
  await a.context().close();
  await b.context().close();
  pages = [];

  // the client's own screens, in the state the flows left them, at every width and theme
  if (joined && !has('no-walk')) {
    const { CLIENT_SCREENS } = await import('./flows/client/screens.mjs');
    for (const w of widths)
      for (const theme of themes) {
        const h = WIDTHS[w] || 900;
        let pg;
        try {
          pg = await L.signIn(who.client, { width: w, height: h, theme });
        } catch (e) {
          steps.push({ ok: false, name: `sign in as the client at ${w} ${theme}`, error: String(e.message || e) });
          continue;
        }
        const home = await sigOf(pg);
        for (const sc of CLIENT_SCREENS) {
          if ((sc.desk && w < 1000) || (sc.phone && w >= 1000)) continue;
          const r = { id: 'cl.' + sc.id, area: sc.area, name: sc.name, w, theme, acct: true, who: 'client' };
          const before = pg.qaErrors.length;
          try {
            await pg.setViewportSize({ width: w, height: h });
            await L.fresh(pg, false);
            await sc.go(pg, ctx);
            await settle(pg, 800);
            r.sig = await sigOf(pg);
            r.opened = sc.id === 'today' || r.sig !== home;
            await capture(pg, r, { out, w, h, base: `cl.${sc.id}@${w}-${theme}` });
          } catch (e) {
            r.error = String(e.message || e)
              .split('\n')[0]
              .slice(0, 300);
          }
          r.errors = pg.qaErrors.slice(before);
          results.push(r);
          console.log(line(r));
        }
        await pg.context().close();
      }
  }
} finally {
  await L.stop();
  if (!has('keep'))
    for (const p of Object.values(who)) if (p.id) await admin.auth.admin.deleteUser(p.id).catch(() => {});
}

fs.writeFileSync(path.join(out, 'client.json'), JSON.stringify({ at: new Date().toISOString(), steps }, null, 1));
const wf = path.join(out, 'walk.json');
const walk = fs.existsSync(wf)
  ? JSON.parse(fs.readFileSync(wf, 'utf8'))
  : { at: new Date().toISOString(), results: [] };
walk.results = walk.results.filter(r => !String(r.id).startsWith('cl.')).concat(results);
fs.writeFileSync(wf, JSON.stringify(walk, null, 1));
const tally = {};
for (const r of results)
  for (const f of r.findings || []) {
    if (f.sev === 'P3') continue;
    const k = f.sev + ' ' + f.rule;
    const t = (tally[k] = tally[k] || { n: 0, at: new Set(), eg: [] });
    t.n++;
    t.at.add(r.id.slice(3) + '@' + r.w + r.theme[0]);
    if (t.eg.length < 4 && !t.eg.includes(f.msg)) t.eg.push(f.msg + (f.text ? ' "' + f.text.slice(0, 50) + '"' : ''));
  }
console.log("\nFindings on the client's screens, by rule:");
for (const k of Object.keys(tally).sort())
  console.log(
    `  ${k}: ${tally[k].n} on ${tally[k].at.size} views (${[...tally[k].at].slice(0, 6).join(', ')})\n    ${tally[k].eg.join('\n    ')}`,
  );
const failed = steps.filter(s => !s.ok).length;
console.log(`\n${steps.length - failed} of ${steps.length} steps passed; ${results.length} screen views in ${wf}`);
process.exit(failed ? 1 : 0);
