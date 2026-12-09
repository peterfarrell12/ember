// The QA agent's two-account pass: what the device-only walk cannot reach because it needs real accounts.
// Against a LOCAL Supabase only (it refuses anything else), it makes a throwaway coach and a throwaway client
// (qa-...@example.test, made with the local service key and signed in by a link the local server issues),
// the coach invites, the client accepts sharing everything, they exchange a message each way, and then every
// account-only coach screen, the real client's page and the client's own side are walked at each width and theme
// with the same checks and pictures as walk.mjs. Both accounts are deleted at the end, whatever happened.
//   cd supabase && npm ci && npm run start && cd ../web && node test/qa/accounts.mjs [--out qa-out] [--widths 390,1440]
// Writes <out>/accounts.json (steps) and adds its screens to <out>/walk.json as ids starting "acct.".
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { browser, act, settle, tap, WEB } from './boot.mjs';
import { sigOf, capture, line } from './capture.mjs';
import { COACH_SCREENS, WIDTHS } from './screens.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', 'qa-out'));
const widths = arg('widths', '390,1440').split(',').map(Number);
const themes = arg('themes', 'light,dark').split(',');
const PORT = +arg('port', 8798);
const SUPA = fileURLToPath(new URL('../../../supabase', import.meta.url));
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });

const env = Object.fromEntries(
  execFileSync('npx', ['supabase', 'status', '-o', 'env'], { cwd: SUPA, encoding: 'utf8' })
    .split('\n')
    .map(l => l.match(/^(\w+)="?(.*?)"?$/))
    .filter(Boolean)
    .map(m => [m[1], m[2]]),
);
assert.match(
  env.API_URL || '',
  /^http:\/\/(127\.0\.0\.1|localhost):/,
  'the two-account pass only runs against a local Supabase',
);

execFileSync('npx', ['vite', 'build', '--outDir', 'dist-qa', '--logLevel', 'error'], {
  cwd: WEB,
  env: { ...process.env, VITE_SUPABASE_URL: env.API_URL, VITE_SUPABASE_KEY: env.ANON_KEY },
  stdio: 'inherit',
});
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], {
  cwd: path.join(WEB, 'dist-qa'),
  stdio: 'ignore',
});
const APP = `http://127.0.0.1:${PORT}/index.html`;
await new Promise(r => setTimeout(r, 1000));

const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const stamp = Date.now();
const who = {
  coach: { email: `qa-coach-${stamp}@example.test` },
  client: { email: `qa-client-${stamp}@example.test` },
};
const br = await browser();
const steps = [];
const results = [];
let onScreen = [];
const step = async (name, run) => {
  try {
    await run();
    steps.push({ ok: true, name });
    console.log('ok  ', name);
  } catch (e) {
    const msg = String((e && e.message) || e)
      .split('\n')
      .slice(0, 3)
      .join(' | ');
    steps.push({ ok: false, name, error: msg });
    console.log('FAIL', name, '\n     ', msg);
    // what each person had on the screen, since the pictures are only in the download
    for (const pg of onScreen) {
      const seen = await pg
        .evaluate(() => {
          const open = [...document.querySelectorAll('.sheet')].map(x => (x.id || x.className).slice(0, 40));
          const t = (document.querySelector('.sheet:last-of-type') || document.body).innerText;
          return 'sheets: [' + open.join(', ') + '] text: ' + t.replace(/\s+/g, ' ').slice(0, 240);
        })
        .catch(e => 'unreadable: ' + e.message);
      console.log('      ', pg.qaWho || '?', seen);
    }
  }
};
const until = async (what, test, ms = 20000) => {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (await test()) return;
    await new Promise(r => setTimeout(r, 300));
  }
  throw new Error('timed out waiting for: ' + what);
};
const closeSheets = async pg => {
  for (let i = 0; i < 6 && (await pg.locator('.sheet, .scrim').count()); i++) {
    await pg.keyboard.press('Escape');
    await pg.waitForTimeout(300);
  }
};
const celebrations = async pg => {
  for (let i = 0; i < 6; i++) {
    await pg.waitForTimeout(300);
    if (await pg.locator('[data-act="celeNext"]').count()) await pg.click('[data-act="celeNext"]');
    else break;
  }
};
// the server functions are not served by the local stack: the app is told they are off, as it is when one is down
const offFunctions = async ctx =>
  ctx.route('**/functions/v1/**', route =>
    route.fulfill({
      status: route.request().method() === 'OPTIONS' ? 200 : 503,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': '*',
        'Content-Type': 'application/json',
      },
      body:
        route.request().method() === 'OPTIONS'
          ? 'ok'
          : JSON.stringify({ error: { code: 'off', message: 'not served in QA' } }),
    }),
  );

/** A fresh browser for one person at one size, signed in by a link the local server issues. */
async function signIn(p, { width, height, theme }) {
  const ctx = await br.newContext({ viewport: { width, height }, colorScheme: theme, serviceWorkers: 'block' });
  await ctx.addInitScript(() => {
    if (sessionStorage.getItem('quiet')) return;
    sessionStorage.setItem('quiet', '1');
    localStorage.setItem('ember:usage:asked', '1');
  });
  await offFunctions(ctx);
  const pg = await ctx.newPage();
  pg.qaErrors = [];
  pg.on('pageerror', e => pg.qaErrors.push(String(e.message || e)));
  pg.on('console', m => {
    // a write the server refused is dropped by the app with a warning: say it, with whose page it was
    if (m.type() === 'warning' && /save failed|sign-in check/.test(m.text()))
      Promise.all(m.args().map(a => a.jsonValue().catch(() => '?'))).then(v =>
        console.log('      [' + p.email.split('-')[1] + ']', JSON.stringify(v).slice(0, 400)),
      );
    if (m.type() === 'error' && !/favicon|functions\/v1|503/.test(m.text())) pg.qaErrors.push(m.text());
  });
  pg.on('dialog', d => d.dismiss().catch(() => {}));
  // every document the app writes, with what the server answered: the first run must reach the server
  const tag = '      [' + p.email.split('-')[1] + ']';
  pg.on('response', r => {
    const q = r.request();
    if (!/\/rest\/v1\/user_docs/.test(q.url()) || !/POST|PATCH|DELETE/.test(q.method())) return;
    let what = '';
    try {
      const b = JSON.parse(q.postData() || '{}');
      what = []
        .concat(b)
        .map(x => x.kind + '/' + x.id)
        .join(',');
    } catch (e) {}
    console.log(tag, q.method(), what, r.status());
  });
  pg.on('requestfailed', q => {
    if (/\/rest\/v1\//.test(q.url()))
      console.log(tag, 'request failed', q.method(), q.url().split('?')[0], q.failure()?.errorText);
  });
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email: p.email, options: { redirectTo: APP } });
  if (link.error) throw link.error;
  await pg.goto(link.data.properties.action_link);
  await pg.waitForSelector('#hcGo, nav.tabs .tab, .sb-i', { timeout: 30000 });
  // the tab bar is drawn before the app has asked the server about consent: a new account's health screen
  // comes a moment later, and the first run must not be passed over because the tabs were there first
  if (!p.seen) await pg.waitForSelector('#hcGo', { timeout: 10000 }).catch(() => {});
  p.seen = true;
  await firstRun(pg);
  await celebrations(pg);
  await closeSheets(pg);
  return pg;
}

/** The first run (health information, targets, the first-log sheet), as a new person meets it, if it is showing. */
async function firstRun(pg) {
  if (await pg.locator('#hcGo').count()) {
    await pg.fill('#hcD', '03');
    await pg.fill('#hcM', '03');
    await pg.fill('#hcY', '1990');
    await pg.click('#hcGo');
    // someone already set up who is shown the health screen again goes straight on to the app
    // the tab bar may already be there behind the screen, so the targets sheet (or an invitation) is waited for itself
    await pg.waitForSelector('#tgBody, #cjBody', { timeout: 10000 }).catch(() => {});
    if (!(await pg.locator('#tgBody').count())) return;
    await targets(pg);
  }
  // what was saved reaches the server a moment later; a reload before then would show the first run again
  await saved(pg);
}

/** The targets sheet of the first run, then the sheet that follows the first targets. */
async function targets(pg) {
  await pg.click('#tgBody button:has-text("Female")');
  await pg.fill('#tgBody [data-k="cm"]', '168');
  await pg.fill('#tgBody [data-k="kg"]', '64');
  await pg.click('[data-act="saveTargets"]');
  await pg.waitForSelector('#obLinks', { timeout: 20000 });
  await pg.click('#obLinks [data-act="close"]');
  await settle(pg, 500);
}

async function saved(pg) {
  await until('the first run saved to the server', () =>
    pg.evaluate(() =>
      Object.keys(localStorage)
        .filter(k => k.startsWith('ember:outbox:'))
        .every(k => !Object.keys(JSON.parse(localStorage.getItem(k) || '{}') || {}).length),
    ),
  ).catch(e => console.log('      ' + e.message));
}

async function coachView(pg) {
  // the coach view is the one with a Clients tab (the side bar on a computer, the tab bar on a phone); modeGo
  // toggles, so it is pressed only from the person's own view
  if (await pg.locator('[data-act="tab"][data-tab="clients"]').count()) return;
  await act(pg, 'modeGo', { m: 'coach' });
  await settle(pg, 800);
  if (await pg.locator('#csRun, [data-act="coachSetupLater"]').count()) {
    await pg.click('[data-act="coachSetupLater"]');
    await settle(pg, 500);
  }
  await closeSheets(pg);
}

async function fresh(pg, coach) {
  await pg.reload();
  await pg.waitForSelector('nav.tabs .tab, .sb-i', { timeout: 30000 });
  await celebrations(pg);
  await closeSheets(pg);
  if (coach) await coachView(pg);
}

let clientId = '';
let gateAgain = false;
try {
  for (const p of Object.values(who)) {
    const { data, error } = await admin.auth.admin.createUser({ email: p.email, email_confirm: true });
    if (error) throw error;
    p.id = data.user.id;
  }

  const a = await signIn(who.coach, { width: 1440, height: 900, theme: 'light' });
  const b = await signIn(who.client, { width: 390, height: 844, theme: 'light' });
  a.qaWho = 'coach:';
  b.qaWho = 'client:';
  onScreen = [a, b];
  let code = '';

  await step('the coach opens the coach view and makes an invitation', async () => {
    await coachView(a);
    // the dashboard has no Invite button of its own (Add a client leads to it), so the sheet is opened by its action
    await act(a, 'cgInvite');
    await a.waitForSelector('#ciFirst', { timeout: 15000 });
    if (await a.locator('#ciMe').isHidden()) await act(a, 'cgInviteName');
    await a.fill('#ciMe', 'QA Coach');
    await a.fill('#ciFirst', 'QA Client');
    await a.click('#ciGo');
    await a.waitForSelector('#ciOut .sq-code', { timeout: 15000 });
    code = (await a.innerText('#ciOut .sq-code')).trim();
    assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/);
    await closeSheets(a);
  });

  await step('the client logs a food, opens the invitation, shares every area and accepts', async () => {
    await fresh(b, false);
    await act(b, 'add');
    await b.waitForSelector('#q', { timeout: 15000 });
    await b.fill('#q', 'banana');
    await b.click('#addList .res >> nth=0');
    await b.click('#fdGo');
    await celebrations(b);
    await closeSheets(b);
    await b.goto(APP + '#coach=' + code.toLowerCase());
    await settle(b, 800);
    if (await b.locator('#hcGo').isVisible()) {
      // a finding in itself: someone already set up is asked about their health information again
      const { data, error } = await admin.from('user_docs').select('kind, id, data').eq('user_id', who.client.id);
      const box = await b.evaluate(() =>
        Object.keys(localStorage)
          .filter(k => /outbox|consent/.test(k))
          .map(k => k + '=' + String(localStorage.getItem(k)).slice(0, 200)),
      );
      console.log(
        '      the health screen showed again. Server rows:',
        error
          ? error.message
          : (data || []).map(r => r.kind + '/' + r.id + (r.id === 'consent' ? JSON.stringify(r.data) : '')).join(', '),
      );
      console.log('      on the device:', box.join(' | '));
      gateAgain = true;
      await firstRun(b);
    }
    // the link is kept through any of the first run still to do, and offered once the app is open
    await b.waitForSelector('#cjBody', { timeout: 30000 });
    assert.match(await b.innerText('#cjBody'), /QA Coach/);
    // each tap redraws the list, so the next switch still off is found afresh each time
    for (let i = 0; i < 12; i++) {
      const off = b.locator('#cjBody [data-act="cgShare"][aria-pressed="false"]');
      if (!(await off.count())) break;
      await off.first().click();
      await settle(b, 200);
    }
    await b.fill('#cjName', 'QA Client');
    await b.click('#cjGo');
    await b.waitForFunction(() => !document.querySelector('#cjBody'), null, { timeout: 20000 });
    // someone joining before their own set-up is finished is taken to it straight after
    await settle(b, 800);
    if (await b.locator('#tgBody').count()) await targets(b);
    await saved(b);
    await closeSheets(b);
  });

  await step('the coach sees the real client, with what they share', async () => {
    await until("the client's shared copy on the server", async () => {
      const { data } = await admin.from('coach_status').select('data');
      return (data || []).length === 1;
    });
    await fresh(a, true);
    await act(a, 'tab', { tab: 'clients' });
    await a.waitForSelector('[data-act="coClient"][data-id^="u:"]', { timeout: 20000 });
    clientId = await a.getAttribute('[data-act="coClient"][data-id^="u:"]', 'data-id');
  });

  await step('messages go both ways', async () => {
    await act(a, 'coClient', { id: clientId });
    await settle(a, 800);
    await act(a, 'chat', { id: clientId });
    await a.waitForSelector('#chT', { timeout: 15000 });
    await a.fill('#chT', 'Hi, how did the week go?');
    await a.click('[data-act="chatGo"]');
    await until("the coach's message on the server", async () => {
      const { data } = await admin.from('coach_messages').select('body');
      return (data || []).some(m => m.body === 'Hi, how did the week go?');
    });
    await fresh(b, false);
    await b.waitForTimeout(2000);
    await act(b, 'chat');
    await b.waitForSelector('#chT', { timeout: 15000 });
    await b.fill('#chT', 'Good, thanks. Legs are sore.');
    await b.click('[data-act="chatGo"]');
    await until("the client's reply on the server", async () => {
      const { data } = await admin.from('coach_messages').select('body');
      return (data || []).some(m => m.body === 'Good, thanks. Legs are sore.');
    });
    await closeSheets(a);
    await closeSheets(b);
  });
  await a.context().close();
  await b.context().close();

  // what the device-only walk could not open, now with a real account and a real client
  const realClient = t => async pg => {
    await act(pg, 'tab', { tab: 'clients' });
    await act(pg, 'coClient', { id: clientId });
    await settle(pg, 600);
    if (t !== 'over') await act(pg, 'ccTab', { t });
  };
  const coachScreens = [
    ...COACH_SCREENS.filter(
      s => s.acct || ['forms', 'inbox', 'settings.new', 'settings.plan', 'clients', 'dash', 'msgs'].includes(s.id),
    ),
    ...['over', 'food', 'train', 'prog', 'well', 'ck', 'habits', 'cal', 'notes'].map(t => ({
      id: 'client.' + t,
      area: "A real client's page",
      name: 'Real client: ' + t,
      go: realClient(t),
    })),
    {
      id: 'msgs.thread',
      area: 'Messages',
      name: 'A real conversation',
      go: async pg => (await act(pg, 'tab', { tab: 'msgs' }), act(pg, 'chat', { id: clientId })),
    },
    { id: 'invite', area: 'Clients', name: 'Invite a client', go: async pg => act(pg, 'cgInvite') },
  ];
  const clientScreens = [
    {
      id: 'me.today',
      area: "The client's side",
      name: 'Client: Today with a coach',
      go: async pg => act(pg, 'tab', { tab: 'today' }),
    },
    {
      id: 'me.coach',
      area: "The client's side",
      name: 'Client: their Coach space',
      go: async pg => tap(pg, '#chipYou:not(.hide), .tabs [data-tab="you"]'),
    },
    { id: 'me.chat', area: "The client's side", name: 'Client: the conversation', go: async pg => act(pg, 'chat') },
  ];

  for (const [p, list, coach] of [
    [who.coach, coachScreens, true],
    [who.client, clientScreens, false],
  ])
    for (const w of widths)
      for (const theme of themes) {
        const h = WIDTHS[w] || 900;
        let pg;
        try {
          pg = await signIn(p, { width: w, height: h, theme });
          if (coach) await coachView(pg);
        } catch (e) {
          steps.push({
            ok: false,
            name: `sign in as the ${coach ? 'coach' : 'client'} at ${w} ${theme}`,
            error: String(e.message || e),
          });
          continue;
        }
        const home = await sigOf(pg);
        for (const sc of list) {
          if ((sc.desk && w < 1000) || (sc.phone && w >= 1000)) continue;
          const r = { id: 'acct.' + sc.id, area: sc.area, name: sc.name, w, theme, files: sc.files, acct: true };
          const before = pg.qaErrors.length;
          try {
            await pg.setViewportSize({ width: w, height: h });
            await fresh(pg, coach);
            await sc.go(pg);
            await settle(pg, 800);
            r.sig = await sigOf(pg);
            r.opened = sc.id === 'dash' || r.sig !== home;
            await capture(pg, r, { out, w, h, base: `acct.${sc.id}@${w}-${theme}` });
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
} finally {
  await br.close();
  server.kill();
  for (const p of Object.values(who)) if (p.id) await admin.auth.admin.deleteUser(p.id).catch(() => {});
}

steps.push({
  ok: !gateAgain,
  name: 'a client already set up is not asked about their health information again when an invitation opens',
  ...(gateAgain
    ? {
        error: 'the health screen showed again after the invitation link (see the log for the consent the server held)',
      }
    : {}),
});
fs.writeFileSync(path.join(out, 'accounts.json'), JSON.stringify({ at: new Date().toISOString(), steps }, null, 1));
// the screens join the walk's, so the report draws them with the rest
const wf = path.join(out, 'walk.json');
const walk = fs.existsSync(wf)
  ? JSON.parse(fs.readFileSync(wf, 'utf8'))
  : { at: new Date().toISOString(), results: [] };
walk.results = walk.results.filter(r => !String(r.id).startsWith('acct.')).concat(results);
fs.writeFileSync(wf, JSON.stringify(walk, null, 1));
// what the screens found, by rule, so the job's log says it without the download
const tally = {};
for (const r of results)
  for (const f of r.findings || []) {
    const k = f.sev + ' ' + f.rule;
    const t = (tally[k] = tally[k] || { n: 0, at: new Set(), eg: [] });
    t.n++;
    t.at.add(r.id.slice(5) + '@' + r.w + r.theme[0]);
    if (t.eg.length < 3 && !t.eg.includes(f.msg)) t.eg.push(f.msg + (f.text ? ' "' + f.text.slice(0, 50) + '"' : ''));
  }
console.log('\nFindings on the real accounts, by rule:');
for (const k of Object.keys(tally).sort())
  console.log(
    `  ${k}: ${tally[k].n} on ${tally[k].at.size} views (${[...tally[k].at].slice(0, 5).join(', ')})\n    ${tally[k].eg.join('\n    ')}`,
  );
for (const r of results)
  if ((r.errors || []).length)
    console.log('  console on', r.id, r.w, r.theme, r.errors.slice(0, 2).join(' | ').slice(0, 300));
const failed = steps.filter(s => !s.ok).length;
console.log(
  `\n${steps.length - failed} of ${steps.length} steps passed; ${results.length} screen views added to ${wf}`,
);
process.exit(failed ? 1 : 0);
