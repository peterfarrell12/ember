// End-to-end check of accounts and sync, in a real browser against the LOCAL Supabase:
// a device with a diary signs in, moves the diary into the account, keeps logging; a second
// browser signs in as the same person and sees the same diary; signing out returns to device-only.
//   cd supabase && npm run start && npm run test:e2e
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../../web', import.meta.url));
const env = Object.fromEntries(
  execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8' })
    .split('\n')
    .map(l => l.match(/^(\w+)="?(.*?)"?$/))
    .filter(Boolean)
    .map(m => [m[1], m[2]]),
);
assert.match(env.API_URL || '', /^http:\/\/(127\.0\.0\.1|localhost):/, 'this test only runs against a local Supabase');

// build the app pointed at the local Supabase, and serve it
execFileSync('npx', ['vite', 'build', '--outDir', 'dist-local', '--logLevel', 'error'], {
  cwd: web,
  env: {
    ...process.env,
    VITE_SUPABASE_URL: env.API_URL,
    VITE_SUPABASE_KEY: env.ANON_KEY,
  },
  stdio: 'inherit',
});
const server = spawn('python3', ['-m', 'http.server', '8765'], {
  cwd: web + '/dist-local',
  stdio: 'ignore',
});
const APP = 'http://127.0.0.1:8765/index.html';
await new Promise(r => setTimeout(r, 1000));

const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const email = `e2e-${Date.now()}@example.test`;
const { data: made, error: madeErr } = await admin.auth.admin.createUser({
  email,
  email_confirm: true,
});
if (madeErr) throw madeErr;
const uid = made.user.id;
const link = async () => {
  const { data, error } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email,
    options: { redirectTo: APP },
  });
  if (error) throw error;
  return data.properties.action_link;
};
const rows = async () => (await admin.from('user_docs').select('kind, id, data').eq('user_id', uid)).data;
const until = async (what, test, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (await test()) return;
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('timed out waiting for: ' + what);
};
const logFood = async (pg, q) => {
  await closeSheets(pg);
  await pg.click('.fab[data-act="add"], #chipAdd:not(.hide), .sb-log');
  await pg.click('#quickAdd .qa-t[data-to="add"]', { timeout: 1500 }).catch(() => {});
  await pg.fill('#q', q);
  await pg.click('#addList .res >> nth=0');
  await pg.click('#fdGo');
  await pg.waitForTimeout(600);
  await closeSheets(pg);
};
// the tab bar is in the page from the start; the diary is ready when the start-up screen has gone
const ready = async pg => {
  await pg.waitForSelector('nav.tabs .tab');
  await pg.waitForFunction(
    () => !document.querySelector('#main .boot') && document.querySelector('#main').children.length > 0,
  );
};
/* how many foods the diary shows, whichever meals they fell in: the diary is on Nutrition, where a meal with food
   lists every food (`.nv-e`); count there, and come back to Overview */
const foodsShown = async pg => {
  await pg.click('nav.tabs [data-tab="nutrition"]');
  await pg.waitForSelector('#nvDiary');
  const n = await pg.locator('#nvDiary .nv-e').count();
  await pg.click('nav.tabs [data-tab="today"]');
  return n;
};
const closeSheets = async pg => {
  for (let i = 0; i < 6; i++) {
    // a celebration (streak, level) or an open sheet sits over the screen: dismiss whichever is there
    if (await pg.locator('[data-act="celeNext"]').count()) await pg.click('[data-act="celeNext"]');
    else if (await pg.locator('.sheet').count()) await pg.keyboard.press('Escape');
    else break;
    await pg.waitForTimeout(300);
  }
};

const extra = [];
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--no-sandbox'],
});
// the question about sharing usage (usage.e2e.mjs checks it) is marked as asked, so it does not cover these screens
const quietContext = async (o) => {
  const ctx = await browser.newContext(o);
  await ctx.addInitScript(() => {
    // once per tab, so a device the app has wiped (signing out, deleting the account) stays wiped
    if (sessionStorage.getItem('quiet')) return;
    sessionStorage.setItem('quiet', '1');
    localStorage.setItem('ember:usage:asked', '1');
  });
  return ctx;
};
const results = [];
const step = async (name, run) => {
  if (process.env.TRACE) console.error('…', name);
  try {
    await run();
    results.push(['ok  ', name]);
  } catch (e) {
    results.push([
      'FAIL',
      name +
        '\n      ' +
        String(e && e.message)
          .split('\n')
          .slice(0, 6)
          .join(' | '),
    ]);
  }
};
/* what a person sets is under Settings, reached from the You page */
const toSettings = async (pg, sec) => {
  await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
  await pg.click('[data-act="stOpen"]');
  await pg.click(`[data-act="stGo"][data-sec="${sec}"]`);
};
/* WHOOP and Strava are rows of Apps and devices with an account: open the page, then the row in place */
const toConn = async (pg, id) => {
  await toSettings(pg, 'conn');
  await pg.click('#st-conn [data-act="openConnections"] >> nth=0');
  await pg.waitForSelector(`#dv-${id}`);
  if (!(await pg.locator(`#dv-${id} .dv-in`).count())) await pg.click(`#dv-${id} .dv-row`);
  await pg.waitForSelector(`#dv-${id} .dv-in`);
};
try {
  const phone = { viewport: { width: 390, height: 844 } };
  const a = await (await quietContext(phone)).newPage();
  const errs = [];
  a.on('pageerror', e => errs.push(String(e)));
  const setUp = async pg => {
    // health information first, with a date of birth; then the targets, which take the age from it
    await pg.waitForSelector('#hcGo');
    assert.equal(await pg.locator('#tgBody').count(), 0, 'no questions before the health information screen');
    await pg.fill('#hcD', '03');
    await pg.fill('#hcM', '03');
    await pg.fill('#hcY', '1992');
    await pg.click('#hcGo');
    await pg.waitForSelector('#tgBody');
    assert.equal(await pg.locator('[data-k="age"]').count(), 0, 'age is not asked twice');
    await pg.click('#tgBody button:has-text("Male")');
    await pg.fill('[data-k="cm"]', '183');
    await pg.fill('[data-k="kg"]', '86');
    await pg.click('[data-act="saveTargets"]');
    // straight to "What have you eaten today?"; these tests log through their own helper
    await pg.waitForSelector('#obLinks');
    await closeSheets(pg);
  };
  const entries = async () => ((await rows()).find(x => x.kind === 'days') || { data: { e: [] } }).data.e.length;

  await step('before sign-in there is only the sign-in screen', async () => {
    await a.goto(APP);
    // a device that has never signed in is first asked how the person will use Ember
    await a.waitForSelector('[data-act="gateRole"]');
    assert.equal(await a.locator('#siEmail').count(), 0, 'no form until they have said');
    assert.match(
      await a.innerText('#main'),
      /How will you use Ember\?[\s\S]*For myself[\s\S]*With my coach[\s\S]*I am a coach[\s\S]*I already have an account/,
    );
    assert.match(await a.innerText('#gateDemo'), /Example/i, 'the picture is labelled as an example');
    await a.click('[data-act="gateRole"][data-role="coach"]');
    assert.match(await a.innerText('#main'), /Every client on one screen[\s\S]*Create your coach account/);
    await a.click('[data-act="gateBack"]');
    await a.click('[data-act="gateRole"][data-role="client"]');
    assert.match(await a.innerText('#main'), /Create your account to join your coach/);
    await a.click('[data-act="gateBack"]');
    await a.click('[data-act="gateHave"]');
    assert.match(await a.innerText('#main'), /Welcome back[\s\S]*Sign in to Ember/);
    await a.click('[data-act="gateBack"]');
    await a.click('[data-act="gateRole"][data-role="self"]');
    await a.waitForSelector('#siEmail');
    assert.deepEqual(
      await a.evaluate(() => [localStorage.getItem('ember:ascoach'), localStorage.getItem('ember:askcoach')]),
      [null, null],
      'choosing again clears the earlier choice',
    );
    // then a new account is offered first, with the other ways in one tap away
    assert.match(
      await a.innerText('#main'),
      /Create your account[\s\S]*Email[\s\S]*Password[\s\S]*At least 8 characters[\s\S]*Create account[\s\S]*Already have an account\? Sign in[\s\S]*Use an emailed link instead/,
    );
    assert.equal(await a.locator('#tgBody').count(), 0, 'no setup before sign-in');
    for (const sel of ['nav.tabs', '#chipYou', '#chipAdd', '#sync'])
      assert.equal(await a.isVisible(sel), false, sel + ' is hidden');
    await a.click('[data-act="siMode"][data-mode="in"]');
    assert.match(
      await a.innerText('#main'),
      /Sign in to Ember[\s\S]*Sign in with your email and password[\s\S]*Forgot your password\?[\s\S]*Email me a link instead[\s\S]*New here\? Create an account/,
    );
    assert.equal(await a.locator('.si-terms').count(), 0, 'signing in to an account that exists shows no terms line');
    await a.click('[data-act="siMode"][data-mode="link"]');
    assert.match(await a.innerText('#main'), /Sign in with a link[\s\S]*No password needed[\s\S]*Email me a link/);
    await a.click('[data-act="signInGo"]');
    assert.equal(await a.locator('#siEmail').count(), 1, 'an empty email is not accepted');
    // no tick on this screen any more: a line on the terms, and health information is asked on its own screen later
    assert.match(
      await a.innerText('.si-terms'),
      /By creating an account you agree to the Terms and have read the Privacy notice/,
    );
    assert.equal(await a.locator('#main input[type="checkbox"]').count(), 0, 'nothing to tick');
    assert.match(await a.innerText('#main'), /Your account keeps your diary safe and on every device/);
    for (const page of ['privacy.html', 'terms.html']) {
      const res = await a.request.get(APP.replace('index.html', page));
      assert.equal(res.status(), 200, page);
      assert.match(
        await res.text(),
        page === 'privacy.html'
          ? /Privacy policy[\s\S]*Anthropic[\s\S]*Data Protection Commission/
          : /Terms of use[\s\S]*Not medical advice/,
      );
    }
  });
  await step(
    'opening the emailed link signs in; a new account goes through setup and saves to the account',
    async () => {
      await a.goto(await link());
      await setUp(a);
      await logFood(a, 'banana');
      await until('profile and day rows', async () => {
        const r = await rows();
        return r.some(x => x.kind === 'profile') && r.some(x => x.kind === 'days' && x.data.e.length === 1);
      });
      for (const sel of ['nav.tabs', '#chipYou:not(.hide), .tabs [data-tab="you"]']) assert.equal(await a.isVisible(sel), true, sel + ' is back');
      assert.equal(await a.locator('.banner[data-act="signIn"]').count(), 0);
    },
  );
  await step('what is logged next is saved to the account', async () => {
    await logFood(a, 'porridge');
    await until('two entries in the day row', async () => (await entries()) === 2);
  });
  await step('logging with no connection is kept, shown as offline, and sent on reconnect', async () => {
    await a.context().setOffline(true);
    await logFood(a, 'apple');
    await a.waitForTimeout(1500);
    assert.match(await a.getAttribute('#sync', 'title'), /^Offline\. Your changes are kept on this device/);
    assert.equal(await entries(), 2, 'nothing reached the server while offline');
    await a.context().setOffline(false);
    await until('three entries on the server', async () => (await entries()) === 3, 40000);
    await until(
      'the offline mark clears',
      async () => (await a.getAttribute('#sync', 'title')) === 'Saved to your account',
    );
  });
  await step('a write that never got through survives closing and reopening the app', async () => {
    // let reads through, drop every write
    const block = r => (r.request().method() === 'GET' ? r.continue() : r.abort());
    await a.route('**/rest/v1/user_docs**', block);
    await logFood(a, 'orange');
    await a.waitForTimeout(1200);
    assert.equal(await entries(), 3, 'the write did not reach the server');
    await a.reload();
    await ready(a);
    await closeSheets(a);
    assert.equal(await foodsShown(a), 4, 'the unsent entry still shows after reopening');
    await a.unroute('**/rest/v1/user_docs**', block);
    await a.evaluate(() => window.dispatchEvent(new Event('online')));
    await until('four entries on the server', async () => (await entries()) === 4, 40000);
  });
  await step(
    'with no connection at all the app still opens, shows the diary, takes a new entry and sends it on reconnect',
    async () => {
      await until(
        'the service worker to be installed',
        () => a.evaluate(() => navigator.serviceWorker.getRegistration().then(r => !!(r && r.active))),
        30000,
      );
      await a.reload(); // once more online, so the page and the food list it uses are in the device's keep
      await ready(a);
      await closeSheets(a);
      await until(
        'the five food lists to be kept on the device',
        () => a.evaluate(async () => (await (await caches.open('ember-lists')).keys()).length === 5),
        60000,
      );
      await a.context().setOffline(true);
      await a.reload();
      await ready(a);
      await closeSheets(a);
      assert.equal(await foodsShown(a), 4, 'the diary shows from the copy kept on the device');
      assert.match(await a.getAttribute('#sync', 'title'), /^Offline\./);
      await logFood(a, 'banana');
      assert.equal(await foodsShown(a), 5);
      assert.equal(await entries(), 4, 'nothing reached the server');
      await a.context().setOffline(false);
      await a.evaluate(() => window.dispatchEvent(new Event('online')));
      await until('five entries on the server', async () => (await entries()) === 5, 40000);
    },
  );
  let b;
  await step('a second browser signed in as the same person sees the same diary, with no setup', async () => {
    b = await (await quietContext(phone)).newPage();
    b.on('pageerror', e => errs.push('second browser: ' + e));
    await b.goto(await link());
    await ready(b);
    await b.waitForTimeout(800);
    assert.equal(await b.locator('#tgBody').count(), 0, 'no setup');
    assert.equal(await b.locator('[data-act="moveYes"]').count(), 0, 'nothing to move');
    assert.equal(await foodsShown(b), 5, 'all five entries show');
  });
  await step('what one device logs shows on the other within a few seconds, without reloading', async () => {
    await closeSheets(b);
    await logFood(a, 'pear');
    await until('six foods on the second browser', async () => (await foodsShown(b)) === 6, 15000);
  });
  await step(
    'the first screen needs only the first part of the app, and what is tapped before the rest is in is done once it is',
    async () => {
      const slow = await quietContext({ ...phone, serviceWorkers: 'block' }); // or the device's own copy answers
      const pg = await slow.newPage();
      pg.on('pageerror', e => errs.push('slow connection: ' + e));
      await pg.goto(await link());
      await ready(pg);
      const waiting = [];
      let asked = 0;
      await pg.route('**/*ember-rest*', r => (++asked === 1 ? r.abort() : waiting.push(r)));
      await pg.reload();
      await ready(pg);
      await closeSheets(pg);
      assert.equal(await foodsShown(pg), 6, 'the day and the diary are there');
      for (const t of ['train', 'hub', 'you']) {
        await pg.click(`nav.tabs [data-tab="${t}"]`);
        await pg.waitForFunction(() => !document.querySelector('#main .boot'));
      }
      await until('the rest to be asked for again after it failed', async () => waiting.length > 0);
      await pg.click('[data-act="stOpen"]');
      await pg.waitForTimeout(500);
      assert.equal(await pg.locator('[data-act="stGo"]').count(), 0, 'Settings is in the second part');
      waiting.forEach(r => r.continue());
      await pg.waitForSelector('[data-act="stGo"]');
      await slow.close();
    },
  );
  await step(
    'a progress photo goes to private storage and is shown through a signed link, on both devices',
    async () => {
      await a.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
      await a.click('[data-act="photos"]');
      const [chooser] = await Promise.all([a.waitForEvent('filechooser'), a.click('#phBody [data-act="phAdd"]')]);
      await chooser.setFiles(fileURLToPath(new URL('../../prototype/test/p1.jpg', import.meta.url)));
      await a.click('#phGoBtn');
      await a.waitForSelector('#phBody .pht img');
      const shown = async pg =>
        pg.evaluate(async () => {
          const im = document.querySelector('#phBody .pht img');
          await im.decode().catch(() => {});
          return { src: im.src, ok: im.naturalWidth > 0 };
        });
      const mine = await shown(a);
      assert.match(mine.src, /\/storage\/v1\/object\/sign\/photos\/.+token=/, 'a signed link, not a public one');
      assert.ok(mine.ok, 'the picture loads');
      const files = (await admin.storage.from('photos').list(uid)).data;
      assert.equal(files.length, 1);
      // the picture shows as soon as the file is stored; its record is saved a moment later, so wait for it
      let rec;
      await until(
        'the photo record on the server',
        async () => !!(rec = (await rows()).find(x => x.kind === 'photos')),
      );
      assert.ok(
        rec && rec.data.aid.startsWith(uid + '/') && !rec.data.src,
        'the record points at the file and holds no image data',
      );
      const open = await fetch(`${env.API_URL}/storage/v1/object/public/photos/${rec.data.aid}`);
      assert.notEqual(open.status, 200, 'the file is not reachable without a signed link');
      await closeSheets(a);
      await closeSheets(b);
      await b.reload();
      await ready(b);
      await b.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
      await b.click('[data-act="photos"]');
      await b.waitForSelector('#phBody .pht img');
      await until('the photo to load on the second browser', async () => (await shown(b)).ok);
      await closeSheets(b);
    },
  );
  await step(
    'WHOOP: connecting comes back to the app, a sync fills in the day, and disconnecting takes WHOOP`s figures away',
    async () => {
      // the `whoop` server function is stood in for here; its own behaviour is tested in whoop-handler.test.mjs
      const asked = [];
      const y = new Date(Date.now() - 864e5),
        yesterday = y.getFullYear() + '-' + String(y.getMonth() + 1).padStart(2, '0') + '-' + String(y.getDate()).padStart(2, '0');
      const cors = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-allow-methods': 'POST, OPTIONS',
      };
      await a.route('**/functions/v1/whoop', async route => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
        const body = JSON.parse(route.request().postData() || '{}');
        asked.push(body.action);
        const reply = out =>
          route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(out) });
        if (body.action === 'start') return reply({ url: APP + '?from=whoop#whoop=ok' });
        if (body.action === 'sync')
          return reply({
            days: [
              {
                date: yesterday,
                recovery: 67,
                strain: 12.3,
                sleepHours: 7.3,
                hrvMs: 72,
                restingHr: 52,
                steps: 9120,
                avgHr: 68,
                maxHr: 171,
                spo2: 96,
                skinTemp: 33.7,
                stages: [240, 90, 105, 60],
                sleepNeed: 8,
                sleepPerf: 91,
                sleepEff: 88,
                respRate: 15.2,
              },
            ],
            workouts: [
              { id: 'w-1', date: yesterday, start: '18:02', name: 'Running', minutes: 31, kcal: 402, km: 5.2, strain: 10.4, avgHr: 148, maxHr: 171, climbM: 47, zones: [1, 2, 8, 12, 7, 2] },
              { id: 'w-2', date: yesterday, start: '07:00', name: 'Weightlifting', minutes: 50, kcal: 290, km: 0, strain: 6.1, avgHr: 112, maxHr: 150 },
            ],
          });
        return reply({ connected: false });
      });
      const profile = async () => (await rows()).find(x => x.kind === 'profile').data;
      // yesterday's run is already in the diary the way it arrives through Apple Health when WHOOP wrote it
      // there: a "Workout" and little else
      await closeSheets(a);
      assert.equal(
        (
          await admin.from('user_docs').upsert({
            user_id: uid,
            kind: 'days',
            id: yesterday,
            data: { date: yesterday, e: [], x: [{ id: 'hk1', n: 'Workout', k: 300, min: 31, src: 'ah', via: 'WHOOP', at: '18:04', sid: 'HK-1' }] },
          })
        ).error,
        null,
      );
      await a.reload();
      await ready(a);
      await a.click('nav.tabs [data-tab="today"]');
      await a.click('.tabs [data-tab="nutrition"]');
      await a.click('[data-act="shiftDate"][data-n="-1"]');
      await a.waitForFunction(() => /Workout/.test(document.querySelector('#main').innerText), null, { timeout: 20000 });
      assert.match((await a.innerText('#exCard')).replace(/\s*\n+\s*/g, ' | '), /Workout \| 300 \| WHOOP \| 18:04 · 31 min/);
      await a.click('[data-act="shiftDate"][data-n="1"]');
      await toConn(a, 'whoop');
      await a.waitForSelector('[data-act="whConnect"]');
      assert.match(
        await a.innerText('#whCard'),
        /You sign in on WHOOP's own page[\s\S]*are not sent to Ember AI[\s\S]*only through the areas you share/,
      );
      await a.click('[data-act="whConnect"]'); // off to "WHOOP", which sends the browser straight back
      await a.waitForSelector('nav.tabs .tab', { timeout: 20000 });
      await until('WHOOP`s day in the diary', async () => ((await profile()).hist[yesterday] || {}).rd === 67, 20000);
      const p = await profile(),
        h = p.hist[yesterday];
      assert.deepEqual([h.rd, h.sn, h.sl, h.hv, h.rh, h.st, h.ws], [67, 12.3, 7.3, 72, 52, 9120, 1]);
      assert.deepEqual([h.da, h.dx, h.ox, h.tc, h.sq, h.sp, h.se, h.rr, h.ss], [68, 171, 96, 33.7, 8, 91, 88, 15.2, [240, 90, 105, 60]]);
      assert.deepEqual([h.wm, h.wk], [81, 692], 'what WHOOP`s own workouts add up to, kept apart so Ember AI is not told it');
      assert.equal(p.wh.on, true);
      assert.ok(!/#whoop/.test(a.url()), 'the result is taken out of the address');
      const day = (await rows()).find(x => x.kind === 'days' && x.id === yesterday).data;
      // WHOOP's own account of the run replaces the bare copy that came through Apple Health, in its place;
      // the session only WHOOP knew of is added
      assert.deepEqual(
        day.x.map(x => [x.id === 'hk1', x.n, x.min, x.k, x.src, x.at, x.hr, x.hx, x.sn, x.up, x.sid, x.via]),
        [
          [true, 'Running', 31, 402, 'wh', '18:02', 148, 171, 10.4, 47, 'w-1', undefined],
          [false, 'Weightlifting', 50, 290, 'wh', '07:00', 112, 150, 6.1, undefined, 'w-2', undefined],
        ],
      );
      assert.deepEqual(day.x[0].z, [1, 2, 8, 12, 7, 2]);
      // on the day: the workouts sit with the body's figures, say what they were and where they came from
      await a.click('.tabs [data-tab="nutrition"]');
      await a.click('[data-act="shiftDate"][data-n="-1"]');
      await a.waitForFunction(() => /Running/.test(document.querySelector('#main').innerText));
      const flat = async sel => (await a.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
      assert.match(await flat('#exCard'), /Exercise \| 692 kcal \| Running \| 402 \| WHOOP \| 18:02 · 31 min · 5\.2 km · 148 bpm · strain 10\.4 \| Weightlifting \| 290 \| WHOOP \| 07:00 · 50 min · 112 bpm · strain 6\.1/);
      // the exercise sits under the day's diary on Nutrition; sleep is a tile on Overview that says where it came from
      assert.ok(
        await a.evaluate(() => {
          const ex = document.querySelector('#exCard'),
            diary = document.querySelector('#nvDiary');
          return ex && diary && ex.getBoundingClientRect().top > diary.getBoundingClientRect().top;
        }),
        'under the diary',
      );
      const shots = async name => {
        if (!process.env.SHOTS) return;
        for (const [width, colorScheme] of [
          [320, 'dark'],
          [390, 'light'],
        ]) {
          await a.setViewportSize({ width, height: 760 });
          await a.emulateMedia({ colorScheme });
          await a.waitForTimeout(300);
          await a.screenshot({ path: `${process.env.SHOTS}/${name}-${width}-${colorScheme}.png` });
          await a.evaluate(() => {
            const b = [...document.querySelectorAll('.sheet .sheet-b')].pop();
            (b || document.querySelector('#main')).scrollTop = 420;
          });
          await a.waitForTimeout(200);
          await a.screenshot({ path: `${process.env.SHOTS}/${name}-${width}-${colorScheme}-b.png` });
          await a.evaluate(() => {
            const b = [...document.querySelectorAll('.sheet .sheet-b')].pop();
            (b || document.querySelector('#main')).scrollTop = 0;
          });
        }
        await a.setViewportSize(phone.viewport);
        await a.emulateMedia({ colorScheme: 'light' });
      };
      await shots('wh-day');
      await a.click('#exCard [data-act="xOpen"] >> nth=0');
      await a.waitForSelector('#xBody');
      assert.match(
        await flat('.sheet >> nth=-1'),
        /Running[\s\S]*18:02 to 18:33 · From WHOOP \| 31 min \| Duration \| 402 kcal \| Active energy \| 5\.2 km \| Distance \| 148 bpm \| Average heart rate \| 171 bpm \| Highest heart rate \| 10\.4 \| Strain, out of 21 \| 47 m \| Climbed \| Time in heart-rate zones[\s\S]*Zone 5 \| 2 min \| 6%[\s\S]*Zone 3 \| 12 min \| 38%[\s\S]*not sent to Ember AI/,
      );
      await shots('wh-workout');
      await closeSheets(a);
      // the night and the morning in detail, from the recovery tracker
      await a.click('.tabs [data-tab="today"]');
      assert.match(await flat('#fvSleep'), /Sleep \|[\s\S]*WHOOP/);
      await a.click('#fvSleep');
      await a.waitForSelector('#bdSleep');
      assert.match(
        await flat('.sheet >> nth=-1'),
        /The night before \| 7h 18 asleep \| Awake \| 1h 00 \| 12% \| Light \| 4h 00 \| 48% \| Deep \| 1h 30 \| 18% \| REM \| 1h 45 \| 21% \| 8h 00 \| Needed \| 91% \| Of what you needed \| 88% \| Of time in bed asleep \| 15\.2 \| Breaths a minute[\s\S]*96% \| Blood oxygen \| 33\.7 °C \| Skin temperature[\s\S]*68 bpm \| Average heart rate \| 171 bpm \| Highest heart rate[\s\S]*The last fortnight/i,
      );
      await shots('wh-body');
      await closeSheets(a);
      await a.click('.tabs [data-tab="nutrition"]');
      await a.click('[data-act="shiftDate"][data-n="-1"]');
      await a.waitForSelector('#exCard');
      // a session taken off the day stays off it: the next sync does not bring it back
      // a tap only ever opens a workout; taking it off is a button inside, and can be undone at once
      await a.click('#exCard [data-act="xOpen"] >> nth=1');
      await a.waitForSelector('#xBody');
      await a.click('[data-act="xRemove"]');
      await a.waitForFunction(() => !/Weightlifting/.test(document.querySelector('#exCard').innerText));
      await a.click('.toast [data-act="xUndo"]');
      await a.waitForFunction(() => /Weightlifting/.test(document.querySelector('#exCard').innerText));
      assert.equal(await a.locator('#exCard [data-act="delExercise"]').count(), 0, 'no row removes a workout by a single tap');
      await a.click('#exCard [data-act="xOpen"]:has-text("Weightlifting")');
      await a.waitForSelector('#xBody');
      await a.click('[data-act="xRemove"]');
      await a.waitForFunction(() => !/Weightlifting \|/.test(document.querySelector('#exCard').innerText.replace(/\n+/g, ' | ')));
      assert.match(await a.innerText('#exCard'), /1 workout from a device was removed from this day\.\s+Bring it back/);
      await a.click('[data-act="shiftDate"][data-n="1"]');
      assert.deepEqual(asked, ['start', 'sync']);
      // disconnecting
      await closeSheets(a);
      await toConn(a, 'whoop');
      await a.waitForSelector('[data-act="whOff"]');
      assert.match(await a.innerText('#whCard'), /Last time: 1 workout, and recovery, strain or sleep for 1 day/);
      await a.click('[data-act="whSyncNow"]');
      await a.waitForFunction(() => /Last time: 0 workouts/.test(document.querySelector('#whCard').innerText));
      const dayNow = async () => (await rows()).find(x => x.kind === 'days' && x.id === yesterday).data;
      await until('the one taken off staying off, and the other not doubled', async () => {
        const again = await dayNow();
        return JSON.stringify([again.x.map(x => x.n), again.xr]) === JSON.stringify([['Running'], ['w-2']]);
      });
      // until the person asks for it back: the day forgets it was removed and WHOOP is asked again
      await closeSheets(a);
      await a.click('nav.tabs [data-tab="today"]');
      await a.click('.tabs [data-tab="nutrition"]');
      await a.click('[data-act="shiftDate"][data-n="-1"]');
      await a.click('#exCard [data-act="xRestore"]');
      await a.waitForFunction(() => /Weightlifting/.test(document.querySelector('#exCard').innerText), null, { timeout: 20000 });
      await until('both workouts on the day again, and nothing remembered as removed', async () => {
        const back = await dayNow();
        return JSON.stringify([back.x.map(x => x.n).sort(), back.xr || null]) === JSON.stringify([['Running', 'Weightlifting'], null]);
      });
      await a.click('[data-act="shiftDate"][data-n="1"]');
      await toConn(a, 'whoop');
      await a.waitForSelector('[data-act="whOff"]');
      if (process.env.SHOTS) {
        // pictures of the card for a look at phone widths, light and dark
        for (const [width, colorScheme] of [
          [320, 'dark'],
          [390, 'light'],
        ]) {
          await a.setViewportSize({ width, height: 760 });
          await a.emulateMedia({ colorScheme });
          await a.waitForTimeout(300);
          await a.screenshot({ path: `${process.env.SHOTS}/whoop-${width}-${colorScheme}.png` });
        }
        await a.setViewportSize(phone.viewport);
        await a.emulateMedia({ colorScheme: 'light' });
      }
      await a.click('[data-act="whOff"]');
      await a.waitForSelector('[data-act="whConnect"]');
      await until('WHOOP`s figures gone from the diary', async () => (await profile()).hist[yesterday].rd === undefined);
      const after = (await profile()).hist[yesterday];
      assert.deepEqual([after.rd, after.sn, after.ws], [undefined, undefined, undefined]);
      assert.deepEqual([after.ss, after.sp, after.ox, after.da], [undefined, undefined, undefined, undefined]);
      assert.equal(asked.at(-1), 'disconnect');
      await a.unroute('**/functions/v1/whoop');
      await closeSheets(a);
    },
  );
  await step(
    'Strava: activities are shown on their day to the person only, never reach the server, and go after a week or on disconnecting',
    async () => {
      // the `strava` server function is stood in for here; its own behaviour is tested in strava-handler.test.mjs
      const asked = [];
      let answer = 'ok';
      const key = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      const todayKey = key(new Date()),
        yesterday = key(new Date(Date.now() - 864e5));
      const cors = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-allow-methods': 'POST, OPTIONS',
      };
      await a.route('**/functions/v1/strava', async route => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
        const body = JSON.parse(route.request().postData() || '{}');
        asked.push(body.action);
        const reply = (out, status = 200) =>
          route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(out) });
        // a different address each time, so the browser loads the page afresh as it does coming back from Strava
        if (body.action === 'start') return reply({ url: APP + '?from=strava' + asked.length + '#strava=ok' });
        if (body.action === 'sync') {
          if (answer === 'down') return reply({ error: { code: 'strava_unreachable' } }, 502);
          if (answer === 'withdrawn') return reply({ error: { code: 'reconnect' } }, 409);
          return reply({
            days: 30,
            workouts: [
              // the same half-hour run WHOOP put in yesterday's diary in the step above: not listed twice
              { id: '9002', date: yesterday, name: 'Run', title: 'Evening Run', minutes: 31, km: 5.2, kj: 0 },
              { id: '9001', date: todayKey, name: 'Run', title: 'Zebra Loop', minutes: 42, km: 8.1, kj: 0 },
            ],
          });
        }
        return reply({ connected: false });
      });
      const profile = async () => (await rows()).find(x => x.kind === 'profile').data;
      const kept = () =>
        a.evaluate(() => {
          const k = Object.keys(localStorage).find(x => x.startsWith('ember:strava:'));
          return k ? JSON.parse(localStorage.getItem(k)) : null;
        });
      const before = (await profile()).hist[todayKey] || {};
      const toToday = async () => {
        await closeSheets(a);
        await a.click('nav.tabs [data-tab="today"]');
        await a.waitForSelector('#main .h-kv, #main .hero', { timeout: 10000 }).catch(() => {});
      };
      await closeSheets(a);
      await toConn(a, 'strava');
      await a.waitForSelector('[data-act="svConnect"]');
      assert.match(
        await a.innerText('#svCard'),
        /You sign in on Strava's own page[\s\S]*for your eyes only[\s\S]*never sent to Ember AI[\s\S]*never shown to a coach or a squad[\s\S]*a week at most/,
      );
      assert.match(await a.innerText('#main'), /Garmin/);
      await a.click('[data-act="svConnect"]'); // off to "Strava", which sends the browser straight back
      await a.waitForSelector('nav.tabs .tab', { timeout: 20000 });
      await a.waitForSelector('#svDay', { timeout: 20000 });
      assert.match(await a.innerText('#svDay'), /From Strava[\s\S]*Only you see this[\s\S]*Zebra Loop[\s\S]*42 min[\s\S]*8\.1 km[\s\S]*View on Strava/);
      assert.equal(await a.getAttribute('#svDay a.entry', 'href'), 'https://www.strava.com/activities/9001');
      assert.ok(!/#strava/.test(a.url()), 'the result is taken out of the address');
      assert.deepEqual(asked, ['start', 'sync']);
      assert.equal((await kept()).list.length, 2);
      // nothing of it is in the account: not the profile, not the day, not any figure worked out from it
      await until('the connection saved', async () => ((await profile()).sv || {}).on === true);
      assert.deepEqual((await profile()).sv, { on: true });
      const all = JSON.stringify(await rows());
      // the ids as values ("9001"), not four digits anywhere: those turn up by chance inside timestamps
      const leak = all.match(/Zebra Loop|Evening Run|strava\.com\/activities|"900[12]"|(?<![\d.])900[12](?![\d.])/);
      assert.ok(!leak, 'no Strava activity is stored on the server' + (leak ? ': found ' + all.slice(Math.max(0, leak.index - 60), leak.index + 60) : ''));
      const now = (await profile()).hist[todayKey] || {};
      assert.deepEqual([now.ex, now.xm], [before.ex, before.xm], 'and the day`s exercise figures have not moved');
      // yesterday already holds that run from WHOOP, so Strava's copy of it is not listed again
      await a.click('.tabs [data-tab="nutrition"]');
      await a.click('[data-act="shiftDate"][data-n="-1"]');
      await a.waitForFunction(() => /Running/.test(document.querySelector('#main').innerText));
      assert.equal(await a.locator('#svDay').count(), 0);
      await a.click('[data-act="shiftDate"][data-n="1"]');
      await a.waitForSelector('#svDay');
      if (process.env.SHOTS) {
        for (const [width, colorScheme] of [
          [320, 'dark'],
          [390, 'light'],
        ]) {
          await a.setViewportSize({ width, height: 760 });
          await a.emulateMedia({ colorScheme });
          await toToday();
          await a.locator('#svDay').scrollIntoViewIfNeeded();
          await a.waitForTimeout(300);
          await a.screenshot({ path: `${process.env.SHOTS}/strava-day-${width}-${colorScheme}.png` });
          await toConn(a, 'strava');
          await a.locator('#svCard').scrollIntoViewIfNeeded();
          await a.waitForTimeout(300);
          await a.screenshot({ path: `${process.env.SHOTS}/strava-card-${width}-${colorScheme}.png` });
          await a.locator('#svCard + .card').scrollIntoViewIfNeeded();
          await a.waitForTimeout(200);
          await a.screenshot({ path: `${process.env.SHOTS}/garmin-card-${width}-${colorScheme}.png` });
          await closeSheets(a);
        }
        await a.setViewportSize(phone.viewport);
        await a.emulateMedia({ colorScheme: 'light' });
      }
      // a copy that has reached a week old is not shown and is removed, even when Strava cannot be reached
      answer = 'down';
      await a.evaluate(() => {
        const k = Object.keys(localStorage).find(x => x.startsWith('ember:strava:'));
        const copy = JSON.parse(localStorage.getItem(k));
        copy.at = Date.now() - 7 * 864e5 - 60000;
        localStorage.setItem(k, JSON.stringify(copy));
      });
      await a.reload();
      await ready(a);
      await toToday();
      assert.match(await a.innerText('#main'), /your targets today/i);
      assert.equal(await a.locator('#svDay').count(), 0);
      assert.equal(await kept(), null, 'the old copy is gone from the device');
      // back within reach: the card says what it holds, and the day shows it again
      answer = 'ok';
      await toConn(a, 'strava');
      await a.waitForSelector('[data-act="svSyncNow"]');
      await a.click('[data-act="svSyncNow"]');
      await a.waitForFunction(() => /2 activities from the last 30 days/.test(document.querySelector('#svCard').innerText));
      // disconnecting removes them at once
      await a.click('[data-act="svOff"]');
      await a.waitForSelector('[data-act="svConnect"]');
      assert.equal(asked.at(-1), 'disconnect');
      assert.equal(await kept(), null);
      await until('the connection saved as off', async () => (await profile()).sv.on === false);
      await toToday();
      assert.match(await a.innerText('#main'), /your targets today/i);
      assert.equal(await a.locator('#svDay').count(), 0);
      // access withdrawn on Strava's own site: at the next sync Ember drops what it holds and asks to connect again
      await toConn(a, 'strava');
      await a.click('[data-act="svConnect"]');
      await a.waitForSelector('nav.tabs .tab', { timeout: 20000 });
      await a.waitForSelector('#svDay', { timeout: 20000 });
      answer = 'withdrawn';
      await toConn(a, 'strava');
      await a.waitForSelector('[data-act="svSyncNow"]');
      await a.click('[data-act="svSyncNow"]');
      await a.waitForFunction(() => /Strava needs you to connect again/.test(document.querySelector('#svCard').innerText));
      assert.equal(await kept(), null);
      await toToday();
      assert.match(await a.innerText('#main'), /your targets today/i);
      assert.equal(await a.locator('#svDay').count(), 0);
      await a.unroute('**/functions/v1/strava');
    },
  );
  await step('the export holds everything', async () => {
    const out = await a.evaluate(async () => {
      let text = '';
      navigator.clipboard.writeText = async t => void (text = t);
      document.querySelector('#chipYou').click();
      await new Promise(r => setTimeout(r, 300));
      document.querySelector('[data-act="stOpen"]').click();
      await new Promise(r => setTimeout(r, 300));
      document.querySelector('[data-act="stGo"][data-sec="priv"]').click();
      await new Promise(r => setTimeout(r, 300));
      document.querySelector('[data-act="copyData"]').click();
      await new Promise(r => setTimeout(r, 1500));
      return JSON.parse(text);
    });
    assert.deepEqual(Object.keys(out).sort(), [
      'days',
      'exported',
      'foods',
      'photos',
      'profile',
      'programs',
      'recipes',
      'sessions',
      'train',
    ]);
    // the day with the food on it (WHOOP's workout, in the step above, made a day of its own for yesterday)
    assert.equal(Math.max(...Object.values(out.days).map(d => d.e.length)), 6);
    assert.ok(Object.values(out.days).some(d => d.x.some(x => x.src === 'wh')), 'the workout WHOOP brought in is in the export');
    assert.equal(Object.keys(out.photos).length, 1);
    await closeSheets(a);
  });
  await step(
    'deleting the account removes every row, every photo and the sign-in, and returns to the sign-in screen',
    async () => {
      await toSettings(b, 'acct');
      assert.match(await b.innerText('#st-acct'), new RegExp('Signed in as\\s+' + email.replace(/[.+]/g, '\\$&')));
      await b.click('[data-act="deleteAccount"]');
      assert.match(
        await b.innerText('.sheet >> nth=-1'),
        /This deletes your diary, photos and account for good\. It cannot be undone\. Type DELETE to confirm\./,
      );
      assert.equal(await b.isDisabled('#daGo'), true, 'nothing happens until DELETE is typed');
      await b.fill('#daText', 'delete');
      assert.equal(await b.isDisabled('#daGo'), true, 'lower case is not enough');
      await b.fill('#daText', 'DELETE');
      await b.click('#daGo');
      // the device is wiped with the account, so it is back at the welcome screen like a new one
      await b.waitForSelector('[data-act="gateRole"]');
      assert.deepEqual(await rows(), []);
      assert.deepEqual((await admin.storage.from('photos').list(uid)).data, []);
      assert.ok((await admin.auth.admin.getUserById(uid)).error, 'the sign-in record is gone');
      assert.deepEqual(
        await b.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('ember:'))),
        [],
        'nothing of theirs is left on the device',
      );
    },
  );
  await step('a device that already holds a diary is offered the move on first sign-in', async () => {
    // a diary made on the device before accounts existed (the device-only mode the tests and the prototype use)
    const c = await (await quietContext(phone)).newPage();
    await c.goto(APP);
    // ember:guided gives it the same first run as an account, so the diary carries its health consent with it
    await c.evaluate(() => {
      localStorage.setItem('ember:device-only', '1');
      localStorage.setItem('ember:guided', '1');
    });
    await c.reload();
    await setUp(c);
    await logFood(c, 'banana');
    await c.evaluate(() => {
      localStorage.removeItem('ember:device-only');
      localStorage.removeItem('ember:guided');
    });
    const email2 = `e2e-move-${Date.now()}@example.test`;
    const { data: u2 } = await admin.auth.admin.createUser({
      email: email2,
      email_confirm: true,
    });
    extra.push(u2.user.id);
    const l2 = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email: email2,
      options: { redirectTo: APP },
    });
    await c.goto(l2.data.properties.action_link);
    await c.waitForSelector('[data-act="moveYes"]');
    assert.match(await c.innerText('#main'), /Bring your diary with you\?[\s\S]*1 day in it/);
    assert.equal(await c.isVisible('nav.tabs'), false, 'nothing else can be tapped while the question shows');
    await c.click('[data-act="moveYes"]');
    await ready(c);
    await until('the moved rows', async () => {
      const r = (await admin.from('user_docs').select('kind, data').eq('user_id', u2.user.id)).data;
      return (
        r.some(x => x.kind === 'profile') &&
        r.some(x => x.kind === 'days' && x.data.e.length === 1) &&
        r.some(x => x.kind === 'meta' && x.data.health === true)
      );
    });
    assert.equal(await c.isVisible('nav.tabs'), true);
  });
  await step('signing out returns to the sign-in screen and leaves the account intact', async () => {
    const c = browser.contexts().at(-1).pages()[0];
    await closeSheets(c);
    await toSettings(c, 'acct');
    await c.click('[data-act="signOut"]');
    await c.waitForSelector('#siEmail');
    assert.equal(await c.isVisible('nav.tabs'), false);
    const r = (await admin.from('user_docs').select('kind').eq('user_id', extra[0])).data;
    assert.ok(r.length >= 2, 'the rows are still there');
  });
  // ---- an email and a password
  const d = await (await quietContext(phone)).newPage();
  d.on('pageerror', e => errs.push('password: ' + String(e)));
  const mail = `pw-${Date.now()}@example.test`;
  const signOutOf = async pg => {
    await closeSheets(pg);
    await toSettings(pg, 'acct');
    await pg.click('[data-act="signOut"]');
    await pg.waitForSelector('#siEmail');
    if (!(await pg.locator('#siPass').count()) || (await pg.locator('.si-terms').count()))
      await pg.click('[data-act="siMode"][data-mode="in"]');
  };
  const signInWith = async (pg, password) => {
    await pg.fill('#siEmail', mail);
    await pg.fill('#siPass', password);
    await pg.click('#siGo');
  };
  const account = async () =>
    (await admin.auth.admin.listUsers({ perPage: 1000 })).data.users.find(u => u.email === mail);
  await step(
    'an account is created with an email and a password, not with a short one; health consent is recorded after its own screen',
    async () => {
      await d.goto(APP);
      await d.click('[data-act="gateRole"][data-role="self"]');
      await d.waitForSelector('#siPass');
      await d.fill('#siEmail', mail);
      await d.fill('#siPass', 'short');
      await d.click('#siGo');
      await d.waitForTimeout(400);
      assert.equal(await account(), undefined, 'a short password creates nothing');
      await d.fill('#siPass', 'first-password-1');
      await d.click('#siGo');
      await d.waitForSelector('#hcGo');
      const user = await account();
      assert.ok(user, 'the account exists');
      extra.push(user.id);
      const meta = async () =>
        (await admin.from('user_docs').select('id,data').eq('user_id', user.id).eq('kind', 'meta')).data;
      await d.waitForTimeout(800);
      assert.ok(!(await meta()).some(r => r.id === 'consent'), 'no consent is recorded until the person agrees');
      await setUp(d);
      await until('the consent on the account', async () =>
        (await meta()).some(r => r.id === 'consent' && r.data.health === true && r.data.ai === undefined),
      );
      await until('the furthest step on the account', async () =>
        (await meta()).some(r => r.id === 'onboarding' && r.data.step === 'targets'),
      );
    },
  );
  await step(
    'signing in again needs the right password, and a wrong one says so without saying which part',
    async () => {
      await signOutOf(d);
      await signInWith(d, 'not-the-password');
      await d.waitForSelector('#siMsg .banner');
      assert.match(await d.innerText('#siMsg'), /That email and password do not match/);
      assert.equal(await d.isVisible('nav.tabs'), false);
      await signInWith(d, 'first-password-1');
      await ready(d);
      assert.equal(await d.isVisible('nav.tabs'), true);
      assert.equal(await d.locator('#tgBody').count(), 0, 'an account that is already set up goes straight in');
    },
  );
  await step('a signed-in person changes their password, and the old one stops working', async () => {
    await closeSheets(d);
    await toSettings(d, 'acct');
    await d.click('[data-act="setPassword"]');
    await d.fill('#npPass', 'short');
    await d.click('#npGo');
    await d.waitForTimeout(300);
    assert.equal(await d.locator('#npPass').count(), 1, 'a short password is not taken');
    await d.fill('#npPass', 'second-password-2');
    await d.click('#npGo');
    await d.waitForFunction(() => !document.querySelector('#npPass'));
    await signOutOf(d);
    await signInWith(d, 'first-password-1');
    await d.waitForSelector('#siMsg .banner');
    await signInWith(d, 'second-password-2');
    await ready(d);
  });
  await step('a reset link signs the person in and asks for a new password, which then works', async () => {
    await signOutOf(d);
    const { data, error } = await admin.auth.admin.generateLink({
      type: 'recovery',
      email: mail,
      options: { redirectTo: APP },
    });
    if (error) throw error;
    await d.goto(data.properties.action_link);
    await d.waitForSelector('#npPass', { timeout: 20000 });
    assert.match(
      await d.innerText('.sheet >> nth=-1'),
      /Choose a new password[\s\S]*You are signed in from the link we sent/,
    );
    await d.fill('#npPass', 'third-password-3');
    await d.click('#npGo');
    await d.waitForFunction(() => !document.querySelector('#npPass'));
    await d.reload();
    await ready(d);
    assert.equal(await d.locator('#npPass').count(), 0, 'it is asked once, not on every visit');
    await signOutOf(d);
    await signInWith(d, 'second-password-2');
    await d.waitForSelector('#siMsg .banner');
    await signInWith(d, 'third-password-3');
    await ready(d);
  });
  await step('no page errors', async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
  await admin.auth.admin.deleteUser(uid).catch(() => {});
  for (const id of extra) await admin.auth.admin.deleteUser(id).catch(() => {});
}
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(failed ? `${failed} of ${results.length} steps failed` : `all ${results.length} steps passed`);
process.exit(failed ? 1 : 0);
