// Moving to Ember: a coach brings their client list over from another app, in a real browser (device-only, so
// each client is one they track themselves). The reading itself is tested in test/migrate.test.mjs.
//   node web/test/browser/migrate.e2e.mjs  (after a build)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8793'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8793/index.html#today';
const results = [];
const step = async (name, run) => {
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
          .slice(0, 4)
          .join(' | '),
    ]);
  }
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
/* a person with a diary, past the first run, switched to the coach view with its sample clients */
const coach = async (width, height = 900) => {
  const ctx = await browser.newContext({ viewport: { width, height } });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  // Ember AI's reading of a programme, as it would come back: one exercise with no set count, one not in the list
  await ctx.addInitScript(() => {
    const use = window.claude.use;
    window.claude.use = async n => {
      const cap = await use(n);
      if (n !== 'sample' || !cap) return cap;
      const json = cap.json;
      cap.json = async (input, o) => {
        if (!/a coach wrote in another coaching app/.test(input)) return json(input, o);
        window.__progRead = { docs: o && o.docs ? o.docs.length : 0, text: /Programme:/.test(input) };
        return {
          name: 'Strength block A',
          weeks: 4,
          days: [
            {
              name: 'Lower',
              items: [
                { ex: 'squat', name: 'Back squat', sets: 4, reps: '6-8', rest: 150, note: '3-1-1 tempo', doubt: '' },
                {
                  ex: '',
                  name: 'Sandbag bear hug squat',
                  group: 'legs',
                  sets: null,
                  reps: '10-12',
                  rest: null,
                  doubt: '',
                },
              ],
            },
          ],
          missed: ['Warm-up: 5 minutes on the bike'],
        };
      };
      return cap;
    };
  });
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
  });
  const pg = await ctx.newPage();
  // The test's own start-up scripts (seed.js, mock.js) also run inside the frame that shows a PDF, where there is
  // no localStorage; what they throw there is the harness's, not the app's.
  pg.on('pageerror', e => {
    if (!/Cannot read properties of null \(reading '(getItem|setItem)'\)/.test(String(e))) errs.push(String(e));
  });
  await pg.goto(APP);
  await pg.waitForSelector('#hcCard');
  await pg.fill('#hcD', '12');
  await pg.fill('#hcM', '6');
  await pg.fill('#hcY', '1990');
  await pg.click('#hcCard .btn');
  await pg.waitForSelector('.tabs [data-tab="today"], .sb-i');
  await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
  await pg.click('[data-act="modeGo"][data-m="coach"]');
  await pg.waitForTimeout(600);
  if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  return pg;
};
const shot = async (pg, name) => process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');

const CSV =
  'First Name,Last Name,Email,Phone,Status\n' +
  'Ciara,Doyle,ciara@example.com,087 111 2222,Active\n' +
  'Darragh,Keane,,,Active\n' +
  'Old,Client,old@example.com,,Deactivated\n' +
  'Ciara,Doyle,ciara@example.com,,Active\n';

try {
  for (const [w, dark] of [
    [1280, false],
    [390, false],
    [320, true],
  ]) {
    const pg = await coach(w);
    if (dark) await pg.emulateMedia({ colorScheme: 'dark' });
    await step(`${w} wide: choose Trainerize and see how to export`, async () => {
      if (w >= 1000) await pg.click('.sb-i[data-tab="clients"]');
      else await pg.click('.tabs [data-tab="clients"]');
      // on a computer it is under the arrow beside Add a client
      if (w >= 1000) await pg.click('[data-act="cdAddMenu"]');
      await pg.click('[data-act="mvOpen"]');
      await pg.waitForSelector('[data-act="mvFrom"][data-id="trainerize"]');
      assert.match(await pg.innerText('.sheet'), /never asks for your password/);
      await shot(pg, `migrate-${w}-from`);
      await pg.click('[data-act="mvFrom"][data-id="trainerize"]');
      await pg.click('[data-act="mvClients"]');
      assert.match(await text(pg, '.sheet'), /open Clients[\s\S]*export button[\s\S]*cannot be exported/);
      await shot(pg, `migrate-${w}-steps`);
    });
    await step(`${w} wide: the file is read and each client checked before anything is added`, async () => {
      const chooser = pg.waitForEvent('filechooser');
      await pg.click('[data-act="mvPick"]');
      await (await chooser).setFiles({ name: 'clients.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
      await pg.waitForSelector('.mv-r');
      const t = await text(pg, '.sheet');
      assert.match(t, /3 clients found in clients\.csv/);
      assert.match(t, /1 row was left out/);
      assert.match(t, /Darragh Keane[\s\S]*No email/);
      assert.match(t, /Old Client[\s\S]*Marked deactivated/);
      // the deactivated one is not ticked
      assert.equal(await pg.locator('.mv-r input:checked').count(), 2);
      assert.equal(await pg.innerText('#mvGo'), 'Bring 2 in');
      const box = await pg.locator('.sheet').boundingBox();
      assert.ok(box && box.width <= w, 'the sheet fits the screen');
      assert.equal(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await shot(pg, `migrate-${w}-review`);
    });
    await step(`${w} wide: bringing them in adds them, and a second go sees them already there`, async () => {
      await pg.click('#mvGo');
      await pg.waitForSelector('.sheet:has-text("2 added")');
      await shot(pg, `migrate-${w}-done`);
      await pg.click('.sheet .sheet-f [data-act="close"]');
      const all = await pg.evaluate(() => document.body.innerText);
      assert.match(all, /Ciara Doyle/);
      if (w >= 1000) await pg.click('[data-act="cdAddMenu"]');
      await pg.click('[data-act="mvOpen"]');
      await pg.click('[data-act="mvFrom"][data-id="sheet"]');
      await pg.click('[data-act="mvClients"]');
      // the same email is the same client; the same name alone is only said
      await pg.fill('#mvT', 'Ciara Doyle, ciara@example.com\nDarragh Keane, darragh@example.com\nNew Person');
      await pg.click('[data-act="mvPaste"]');
      await pg.waitForSelector('.mv-r');
      const t = await text(pg, '.sheet');
      assert.match(t, /Ciara Doyle[\s\S]*Already your client/);
      assert.match(t, /Darragh Keane[\s\S]*already have a client with this name/);
      assert.equal(await pg.innerText('#mvGo'), 'Bring 1 in');
    });
    await step(
      `${w} wide: a programme PDF is read, checked beside the original, the gap filled, then saved`,
      async () => {
        while (await pg.locator('.scrim').count())
          await pg.locator('.scrim .sheet-h [data-act="close"]').last().click();
        if (w >= 1000) await pg.click('[data-act="cdAddMenu"]');
        await pg.click('[data-act="mvOpen"]');
        await pg.click('[data-act="mvFrom"][data-id="trainerize"]');
        await pg.click('[data-act="mvProgs"]');
        assert.match(await text(pg, '.sheet'), /Choose Print, then Save as PDF/);
        const chooser = pg.waitForEvent('filechooser');
        await pg.click('[data-act="mvProgPick"]');
        await (
          await chooser
        ).setFiles({ name: 'strength-a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
        // the first use of Ember AI asks first; the screen underneath is left as it was
        await pg.waitForSelector('[data-act="aiYes"]');
        await pg.click('[data-act="aiYes"]');
        await pg.waitForSelector('.mv-cmp');
        assert.deepEqual(await pg.evaluate(() => window.__progRead), { docs: 1, text: false });
        const t = await text(pg, '.sheet');
        assert.match(t, /The original[\s\S]*Ember’s reading/);
        assert.match(t, /Back squat[\s\S]*4 × 6-8 · rest 150 s[\s\S]*3-1-1 tempo/);
        assert.match(t, /Sandbag bear hug squat[\s\S]*Not in Ember’s exercise list/);
        assert.match(t, /Not brought in[\s\S]*Warm-up/);
        // nothing is filled in for it: the set count is asked for before saving
        assert.equal(await pg.isDisabled('#mvSave'), true);
        await shot(pg, `migrate-${w}-check`);
        await pg.fill('.mv-it.need input[data-on="mvSets"]', '3');
        assert.equal(await pg.isDisabled('#mvSave'), false);
        await pg.click('#mvSave');
        await pg.waitForSelector('.toast:has-text("Saved: Strength block A")');
        const saved = await pg.evaluate(() =>
          Object.keys(localStorage)
            .filter(k => /programs/.test(k))
            .map(k => localStorage.getItem(k))
            .join(' '),
        );
        assert.match(
          saved + JSON.stringify(await pg.evaluate(() => localStorage.getItem('mockdb'))),
          /Strength block A/,
        );
      },
    );
    await step(
      `${w} wide: targets are copied exactly; ones that do not add up wait for the coach to choose`,
      async () => {
        while (await pg.locator('.scrim').count())
          await pg.locator('.scrim .sheet-h [data-act="close"]').last().click();
        if (w >= 1000) await pg.click('[data-act="cdAddMenu"]');
        await pg.click('[data-act="mvOpen"]');
        await pg.click('[data-act="mvFrom"][data-id="trainerize"]');
        await pg.click('[data-act="mvTargets"]');
        const row = pg.locator('.mv-tg', { hasText: 'Ciara Doyle' });
        await row.locator('[data-k="k"]').fill('2400');
        await row.locator('[data-k="p"]').fill('180');
        await row.locator('[data-k="c"]').fill('200');
        await row.locator('[data-k="f"]').fill('70');
        assert.match(await row.innerText(), /make 2,150 kcal, not 2,400/);
        assert.equal(await pg.isDisabled('#mvTgGo'), true);
        // a figure in kilojoules is caught too
        const other = pg.locator('.mv-tg', { hasText: 'Darragh Keane' });
        await other.locator('[data-k="k"]').fill('9000');
        assert.match(await other.innerText(), /looks like kilojoules: that is about 2,150 kcal/);
        await shot(pg, `migrate-${w}-targets`);
        await row.locator('[data-p="made"]').click();
        assert.equal(await pg.innerText('#mvTgGo'), 'Save 1');
        await pg.click('#mvTgGo');
        await pg.waitForSelector('.toast:has-text("1 saved")');
        const all = await pg.evaluate(() => Object.values(localStorage).join(' '));
        assert.match(all, /"k":2150,"p":180,"c":200,"f":70/);
      },
    );
    await step(
      `${w} wide: a client is shown how to get their history out, and it goes into the diary import`,
      async () => {
        while (await pg.locator('.scrim').count())
          await pg.locator('.scrim .sheet-h [data-act="close"]').last().click();
        // the button lives in a client's Coach space, which needs a coach's account; the action is the same
        await pg.evaluate(() => {
          const b = document.createElement('button');
          b.dataset.act = 'histOpen';
          b.id = 'histT';
          document.body.appendChild(b);
          b.click();
          b.remove();
        });
        const t = await text(pg, '.sheet');
        assert.match(t, /Bring your history[\s\S]*Kahunas[\s\S]*GDPR/);
        await pg.waitForTimeout(500);
        await shot(pg, `migrate-${w}-history`);
        await pg.click('.sheet [data-act="importDiary"]');
        await pg.waitForSelector('.sheet:has-text("Bring your diary with you")');
      },
    );
    await pg.context().close();
  }
  await step('no errors on the page', async () => assert.deepEqual(errs, [], errs.join(' | ')));
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} of ${results.length} steps passed`);
process.exit(failed ? 1 : 0);
