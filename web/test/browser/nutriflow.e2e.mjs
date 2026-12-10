// A client's nutrition in one flow (calculator, target, meal plan, supplement stack) and supplement stacks, in the
// coach view, in a real browser, on a sample client: nothing is sent, and the sample's stacks stay on the device.
//   node web/test/browser/nutriflow.e2e.mjs  (after a build)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8796'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8796/index.html#today';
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
/* a new person on this device, switched to the coach view, with the sample clients it starts with */
const coach = async (width, height = 900) => {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript(() => localStorage.setItem('ember:device-only', '1'));
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP);
  await pg.waitForSelector('#tgBody');
  await pg.click('#tgBody button:has-text("Male")');
  for (const [k, v] of [
    ['age', '34'],
    ['cm', '183'],
    ['kg', '86'],
  ])
    await pg.fill(`#tgBody [data-k="${k}"]`, v);
  await pg.click('[data-act="saveTargets"]');
  for (let i = 0; i < 6; i++) {
    await pg.waitForTimeout(300);
    if (await pg.locator('[data-act="celeNext"]').count()) await pg.click('[data-act="celeNext"]');
    else break;
  }
  await pg.click('#chipYou');
  await pg.click('[data-act="modeGo"][data-m="coach"]');
  await pg.waitForTimeout(600);
  if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  if (await pg.locator('.sb-i[data-tab="clients"]').count()) await pg.click('.sb-i[data-tab="clients"]');
  return pg;
};
const openFood = async (pg, id) => {
  await pg.click(`[data-act="coClient"][data-id="${id}"] >> nth=0`);
  await pg.waitForSelector('#ccBody .ctabs');
  await pg.click('[data-act="ccTab"][data-t="food"]');
  await pg.waitForSelector('#nuSum');
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
const val = async (pg, sel) => Number((await pg.inputValue(sel)).replace(/,/g, ''));

try {
  const pg = await coach(1280);

  await step('Targets and meal plan opens from the Nutrition section, in three columns on a computer', async () => {
    await openFood(pg, 's0');
    await pg.click('#cvTargets [data-act="nfOpen"]');
    await pg.waitForSelector('#nfBox');
    for (const id of ['#nfCalc', '#nfPlan', '#nfSupp']) assert.ok(await pg.locator(id).isVisible(), id);
    const [a, b, c] = await Promise.all(['#nfCalc', '#nfPlan', '#nfSupp'].map(s => pg.locator(s).boundingBox()));
    assert.ok(a.x < b.x && b.x < c.x && Math.abs(a.y - c.y) < 4, 'side by side');
    assert.match(await text(pg, '#nfPlan'), /sample client/);
  });

  await step('the calculator says BMR and daily burn as estimates, and the target follows the rate', async () => {
    await pg.click('#nfCalc [data-name="nfSex"][data-val="f"]');
    await pg.fill('#nfAge', '34');
    await pg.fill('#nfCm', '168');
    await pg.fill('#nfKg', '69.5');
    await pg.selectOption('#nfAct', '1.375');
    await pg.fill('#nfPpk', '1.8');
    await pg.click('#nfCalc [data-name="nfRate"][data-val="0"]');
    const out = await text(pg, '#nfOut');
    assert.match(out, /BMR \| 1,414 \| Estimate/i);
    assert.match(out, /Daily burn \| 1,940 \| Estimate/i);
    assert.equal(await val(pg, '#nfK'), 1940);
    await pg.click('#nfCalc [data-name="nfRate"][data-val="-0.5"]');
    assert.equal(await val(pg, '#nfK'), 1390);
    assert.equal(await val(pg, '#nfP'), 125);
    assert.match(await text(pg, '#nfSum'), /which matches the target/);
  });

  await step('a figure typed by hand stays, and everything is kept for the coach as they type', async () => {
    await pg.fill('#nfK', '1500');
    await pg.waitForTimeout(700);
    assert.match(await text(pg, '#nfSaved'), /Saved for you/);
    await pg.keyboard.press('Escape');
    await pg.click('#cvTargets [data-act="nfOpen"]');
    await pg.waitForSelector('#nfBox');
    assert.equal(await val(pg, '#nfK'), 1500);
    assert.equal(await val(pg, '#nfAge'), 34);
  });

  await step("Save sets the sample client's targets, on this device only", async () => {
    assert.match(await text(pg, '#nfSum'), /which matches the target/);
    await pg.click('#nfGo');
    await pg.waitForTimeout(500);
    assert.match(await text(pg, '#toasts'), /Targets saved/);
    await pg.keyboard.press('Escape');
    assert.match(await text(pg, '#cvTargets'), /1,500/);
  });

  await step('a supplement stack is made once as a template, with every detail', async () => {
    await pg.click('#cvTargets [data-act="nfOpen"]');
    await pg.waitForSelector('#nfSupp');
    assert.match(await text(pg, '#nfSupp'), /No supplements set/);
    await pg.click('#nfSupp [data-act="skLib"]');
    await pg.waitForSelector('#skEmpty');
    await pg.click('[data-act="skExamples"]');
    assert.equal(await pg.locator('#skRows .nf-row').count(), 2);
    await pg.click('#skRows [data-act="skEdit"] >> nth=0');
    await pg.waitForSelector('#skItems');
    await pg.fill('#skItems [data-i="0"][data-k="amt"]', '2,000 IU');
    await pg.fill('#skItems [data-i="0"][data-k="brand"]', 'Example brand');
    await pg.fill('#skItems [data-i="0"][data-k="url"]', 'shop.example.ie/d3');
    await pg.fill('#skItems [data-i="0"][data-k="code"]', 'AOIFE10');
    await pg.fill('#skItems [data-i="0"][data-k="note"]', 'Through the winter months.');
    await pg.click('#skGo');
    await pg.waitForTimeout(200);
    assert.match(await text(pg, '#skRows'), /Vitamin D3 2,000 IU/);
  });

  await step('a template is added to the client as a copy of their own, and changed for them alone', async () => {
    await pg.keyboard.press('Escape');
    await pg.click('#nfTpls [data-act="skGive"] >> nth=0');
    await pg.waitForTimeout(200);
    assert.match(await text(pg, '#nfStacks'), /Morning stack[\s\S]*Vitamin D3 \| 2,000 IU/);
    await pg.click('#nfStacks [data-act="skEdit"] >> nth=0');
    await pg.waitForSelector('#skItems');
    await pg.fill('#skItems [data-i="0"][data-k="amt"]', '1,000 IU');
    await pg.click('#skGo');
    await pg.waitForTimeout(200);
    assert.match(await text(pg, '#nfStacks'), /1,000 IU/);
    await pg.click('#nfSupp [data-act="skLib"]');
    assert.match(await text(pg, '#skRows'), /2,000 IU[\s\S]*1 client/);
    await pg.keyboard.press('Escape');
    await pg.keyboard.press('Escape');
    assert.match(await text(pg, '#skCard'), /Morning stack[\s\S]*1,000 IU/);
  });

  await step('a link that is not a web address is not saved', async () => {
    await pg.click('#skCard [data-act="nfOpen"]');
    await pg.waitForSelector('#nfStacks');
    await pg.click('#nfStacks [data-act="skEdit"] >> nth=0');
    await pg.fill('#skItems [data-i="0"][data-k="url"]', 'javascript:alert(1)');
    await pg.click('#skGo');
    await pg.waitForTimeout(200);
    assert.ok(await pg.locator('#skItems').count(), 'the editor stays open');
    await pg.keyboard.press('Escape');
    await pg.keyboard.press('Escape');
  });

  await step('on a phone the flow is one column and fits, at 390 and 320 wide', async () => {
    for (const w of [390, 320]) {
      const ph = await coach(w, 844);
      await openFood(ph, 's0');
      await ph.click('#cvTargets [data-act="nfOpen"]');
      await ph.waitForSelector('#nfBox');
      const [a, b] = await Promise.all(['#nfCalc', '#nfPlan'].map(s => ph.locator(s).boundingBox()));
      assert.ok(b.y > a.y + a.height - 2, 'one after another at ' + w);
      assert.equal(
        await ph.evaluate(() => {
          const s = document.querySelector('#nfBox');
          return s.scrollWidth > s.clientWidth + 1;
        }),
        false,
        'nothing runs off the side at ' + w,
      );
      await ph.context().close();
    }
  });

  await step('no errors on the page', async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} of ${results.length} steps passed`);
process.exit(failed ? 1 : 0);
