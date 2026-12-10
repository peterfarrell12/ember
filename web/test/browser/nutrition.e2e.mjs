// A client's Nutrition section in the coach view, in a real browser, on a sample client with a sample diary.
// The diary is invented on the device and says so; every card is worked out from it as it would be from the
// entries a real client shares.
//   node web/test/browser/nutrition.e2e.mjs  (after a build)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');

/* the Library with everything in it: from Programmes in the side bar on a computer, from More on a phone
   (the device-only frame still has a Library tab) */
const toLibrary = async pg => {
  if (await pg.locator('nav.tabs [data-tab="library"]').count()) return pg.click('nav.tabs [data-tab="library"]');
  if (await pg.locator('nav.tabs [data-tab="more"]').count()) {
    await pg.click('nav.tabs [data-tab="more"]');
    return pg.click('#dhShort [data-tab="library"]');
  }
  await pg.click('nav.tabs [data-tour="nav.ltrain"]');
  await pg.click('#lbRail [data-act="lbShelf"][data-s=""]');
};
const web = fileURLToPath(new URL('../..', import.meta.url));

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
  await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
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

try {
  const pg = await coach(1280);

  await step('a sample client has a sample diary, and the section says it is invented', async () => {
    await openFood(pg, 's0');
    assert.match(
      await text(pg, '#nuSample'),
      /A sample diary\. Aoife is a sample client, so this food diary is invented[\s\S]*Nothing here is a real person/,
    );
    const ids = await pg.evaluate(() => [...document.querySelectorAll('#ccBody section[id]')].map(e => e.id));
    for (const id of [
      'nuDay',
      'nuSum',
      'nuTable',
      'cvDiary',
      'nuMacros',
      'nuTiming',
      'nuFoods',
      'nuSources',
      'nuMicros',
      'nuVits',
      'nuTrend',
      'cvGrid',
    ])
      assert.ok(ids.includes(id), id + ' is on the page');
  });

  await step('the fortnight in eight figures, against the targets', async () => {
    const t = await text(pg, '#nuSum');
    assert.match(t, /The last fortnight \| \d+ of 14 days logged/);
    assert.match(t, /kcal a day, (on|[\d,]+ (over|under)) the 2,200 target/);
    assert.match(t, /Protein a day, of 130 g · [\d.]+ g per kg/);
    assert.match(t, /\d+ of \d+ \| Days within 10% of calories \| \d+ of \d+ \| Days the protein target was met/);
    assert.match(t, /\d+% \| Of calories from Estimate or Recalled entries/);
  });

  await step("the fortnight in charts: calories and protein against target, and each day's split", async () => {
    assert.equal(await pg.locator('#nuCharts svg.chart').count(), 2);
    assert.equal(await pg.locator('#nuCharts svg.chart >> nth=0 >> rect').count(), 14);
    assert.equal(await pg.locator('#nuCharts .nu-spl .nu-sp').count(), 14);
    assert.match(
      await text(pg, '#nuCharts'),
      /The fortnight in charts[\s\S]*Calories[\s\S]*Target 2,200[\s\S]*Protein[\s\S]*Target 130 g[\s\S]*Where each day's calories came from/,
    );
    assert.match(
      await pg.getAttribute('#nuCharts svg.chart >> nth=0', 'aria-label'),
      /Calories each day for the last fortnight/,
    );
    // the strip at the top goes to each part
    assert.match(
      await text(pg, '#nuNav'),
      /A day \| In brief \| Charts \| Table \| Diary \| Breakdown \| Trends \| Targets \| Supplements/,
    );
    await pg.click('#nuNav [data-to="nuTrend"]');
    await pg.waitForFunction(() => {
      const r = document.querySelector('#nuTrend').getBoundingClientRect();
      return r.top < innerHeight && r.bottom > 0;
    });
    assert.equal(await pg.locator('#nuTrend #nuWt svg.chart').count(), 1, 'weight beside what was eaten');
  });

  await step('fourteen days in a table, with averages for the week and the weekend', async () => {
    assert.equal(await pg.locator('#nuTable tbody tr:not(.avg)').count(), 14);
    const t = await pg.innerText('#nuTable');
    assert.match(t, /Day\s+kcal\s+Of target\s+Protein\s+Carbs\s+Fat\s+Fibre\s+Water, ml\s+Meals/);
    assert.match(t, /Average\s+[\d,]+\s+\d+%\s+\d+ g/);
    assert.match(t, /Monday to Friday\s+[\d,]+[\s\S]*Saturday and Sunday\s+[\d,]+/);
    // the six days before today are all logged: this sample client's other figures say seven of seven
    assert.ok((await pg.locator('#nuTable tbody tr[data-act]').count()) >= 6);
  });

  await step('a day in the table opens that day at the top and in the diary, with each entry in full', async () => {
    const row = pg.locator('#nuTable tbody tr[data-act]').nth(2),
      day = await row.getAttribute('data-d');
    await row.click();
    await pg.waitForSelector(`#nuDay .nd-d[data-d="${day}"][aria-pressed="true"]`);
    const top = await text(pg, '#nuDay');
    assert.match(top, /[\d,]+ \| of 2,200 kcal/);
    assert.match(
      top,
      /Protein \| \d+ g of 130 g[\s\S]*Carbs \| \d+ g of \d+ g[\s\S]*Fat \| \d+ g of \d+ g[\s\S]*Fibre \| \d+ g of 30 g/,
    );
    const t = await text(pg, '#cvDiary');
    assert.match(t, /\d+ g fibre · \d+ g sugars · \d+ g saturates · [\d.]+ g salt/);
    // an entry: where its figures came from, when it was logged, how much, and its protein, carbohydrate and fat
    assert.match(
      t,
      /(UK|Label|Recipe|Estimate|Recalled) \| \d\d:\d\d · [^|]+ · \d+ g protein · \d+ g carbs · \d+ g fat/,
    );
    assert.equal(await pg.locator(`#nuTable tr.on[data-d="${day}"]`).count(), 1);
  });

  await step('the day at the top can show the fortnight on average, and steps a day at a time', async () => {
    await pg.click('#nuDay [data-act="nuDv"][data-v="avg"]');
    assert.match(await text(pg, '#nuDay'), /The fortnight, a finished day on average/);
    assert.equal(await pg.locator('#nuDay .nd-d[aria-pressed="true"]').count(), 0);
    await pg.click('#nuDay [data-act="nuDv"][data-v="day"]');
    const was = await pg.getAttribute('#nuDay .nd-d[aria-pressed="true"]', 'data-d');
    await pg.click('#nuDay [data-act="nuStep"][data-by="-1"]');
    assert.notEqual(await pg.getAttribute('#nuDay .nd-d[aria-pressed="true"]', 'data-d'), was);
  });

  await step('where the calories come from, when, and from which foods', async () => {
    assert.match(
      await text(pg, '#nuMacros'),
      /Protein \| \d+% · target \d+% \| Carbohydrate \| \d+%[\s\S]*By meal, on the days it was logged \| Breakfast/,
    );
    assert.match(
      await text(pg, '#nuTiming'),
      /First thing logged, on average \| 0\d:\d\d \| Last thing logged \| (1|2)\d:\d\d[\s\S]*can be later than when it was eaten/,
    );
    assert.match(
      await text(pg, '#nuFoods'),
      /\d+ different foods[\s\S]*kcal \| \d+% of the fortnight, logged \d+ times?/,
    );
    await pg.click('[data-seg="nuTop"] [data-val="x"]');
    await pg.waitForFunction(() => /kcal each time/.test(document.querySelector('#nuFoods').innerText));
    await pg.click('[data-seg="nuTop"] [data-val="p"]');
    await pg.waitForFunction(() => /\d g\n/.test(document.querySelector('#nuFoods').innerText));
  });

  await step('how firm the figures are adds up, and Estimate and Recalled are named', async () => {
    const shares = await pg.evaluate(() =>
      [...document.querySelectorAll('#nuSources .nu-src b')].map(b => parseInt(b.textContent)),
    );
    const sum = shares.reduce((a, b) => a + b, 0);
    assert.ok(sum >= 97 && sum <= 103, 'the shares come to ' + sum + '%');
    assert.match(
      await text(pg, '#nuSources'),
      /A food table[\s\S]*Estimate[\s\S]*An Estimate is Ember AI's reading of a photo or a description/,
    );
  });

  await step(
    'fibre, sugars, saturates and salt, and vitamins, are general guidance with their limits said',
    async () => {
      assert.match(
        await text(pg, '#nuMicros'),
        /Fibre \| \d+ g of 30 g \| Sugars \| \d+ g of at most 90 g \| Saturates \| \d+ g of at most 20 g \| Salt \| [\d.]+ g of at most 6 g[\s\S]*General guidance, not medical advice/,
      );
      assert.match(
        await text(pg, '#nuVits'),
        /Vitamins and minerals[\s\S]*Vitamin D[\s\S]*Counted from \d+ of the \d+ entries: only foods from the UK food tables[\s\S]*at least this much[\s\S]*General guidance, not medical advice/,
      );
    },
  );

  await step('eight weeks of weekly averages, with the week against the weekend', async () => {
    assert.equal(await pg.locator('#nuTrend .nu-wkb > span:not(.nu-tg)').count(), 8);
    assert.match(
      await text(pg, '#nuTrend'),
      /Target 2,200[\s\S]*Monday to Friday came to [\d,]+ kcal a day and Saturday and Sunday to [\d,]+/,
    );
  });

  await step('targets: every one a coach may set, said back as they are typed, and shown on the page', async () => {
    await pg.click('#cvTargets [data-act="coTargets"]');
    await pg.waitForSelector('#ctK');
    for (const id of ['K', 'KT', 'P', 'C', 'F', 'Fi', 'W', 'Su', 'Sf', 'Sa', 'Caf', 'St'])
      assert.equal(await pg.locator('#ct' + id).count(), 1, 'a box for ' + id);
    await pg.fill('#ctK', '2300');
    await pg.fill('#ctP', '140');
    await pg.click('[data-act="tgFill"]');
    assert.equal(await pg.inputValue('#ctF'), '75'); // 30% of the calories
    assert.equal(await pg.inputValue('#ctC'), '265'); // what is left
    assert.match(
      await text(pg, '#tgSum'),
      /Protein is 24% of the calories, [\d.]+ g for each kg of body weight[\s\S]*come to [\d,]+ kcal, which matches the 2,300/,
    );
    // grams that cannot fit in the calories are refused
    await pg.fill('#ctC', '600');
    await pg.click('[data-act="coTargetsSave"]');
    await pg.waitForSelector('.toast:has-text("add up to more than the calories")');
    await pg.fill('#ctC', '265');
    await pg.fill('#ctKT', '2500');
    await pg.fill('#ctFi', '35');
    await pg.fill('#ctSa', '5');
    await pg.fill('#ctCaf', '300');
    await pg.fill('#ctSt', '9000');
    await pg.click('[data-act="coTargetsSave"]');
    await pg.waitForFunction(() => /2,300/.test(document.querySelector('#cvTargets').innerText));
    const t = await text(pg, '#cvTargets');
    assert.match(
      t,
      /2,300 \| kcal a day \| 2,500 on training days \| 140 g \| Protein \| 24% of calories · [\d.]+ g per kg \| 265 g \| Carbohydrate \| 46% of calories \| 75 g \| Fat/,
    );
    assert.match(t, /35 g \| Fibre[\s\S]*5 g \| Salt, at most \| 300 mg \| Caffeine, at most \| 9,000 \| Steps a day/);
    // and the cards measure against them
    assert.match(await text(pg, '#nuSum'), /the 2,300 target[\s\S]*of 140 g/);
    assert.match(
      await text(pg, '#nuMicros'),
      /Fibre \| \d+ g of 35 g[\s\S]*Salt \| [\d.]+ g of at most 5 g[\s\S]*a target or a limit of your own/,
    );
  });

  await step('the diary is the same each time, and a client who went quiet shows the gap', async () => {
    const first = await pg.innerText('#nuTable');
    await pg.reload();
    if (await pg.locator('.sb-i[data-tab="clients"]').count()) await pg.click('.sb-i[data-tab="clients"]');
    await openFood(pg, 's0');
    assert.equal(await pg.innerText('#nuTable'), first);
    // the third sample client has not been seen for six days: nothing is logged in them
    await pg.click('.sheet-h [data-act="close"]');
    await openFood(pg, 's2');
    const rows = await pg.evaluate(() =>
      [...document.querySelectorAll('#nuTable tbody tr:not(.avg)')].slice(0, 6).map(r => r.className),
    );
    assert.deepEqual(rows, Array(6).fill('none'));
  });

  await step("from a client's page, an item in the side bar goes there and puts the page away", async () => {
    assert.equal(await pg.locator('#ccBody').count(), 1);
    await toLibrary(pg);
    await pg.waitForFunction(() => !document.querySelector('#ccBody'));
    assert.match(await pg.innerText('#main'), /Library/);
    assert.equal(await pg.getAttribute('.sb-i[data-tab="library"]', 'aria-current'), 'page');
    await pg.click('.sb-i[data-tab="clients"]');
  });

  await step('on a phone the section fits the screen, at 390 and 320 wide', async () => {
    for (const w of [390, 320]) {
      const ph = await coach(w, 844);
      await openFood(ph, 's0');
      assert.equal(
        await ph.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
        false,
        'nothing runs off the side at ' + w,
      );
      // the eight weeks are rows here, not columns
      assert.equal(await ph.locator('#nuTrend .nu-wr > div').count(), 8);
      assert.equal(await ph.locator('#nuTrend .nu-wk').isVisible(), false);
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
