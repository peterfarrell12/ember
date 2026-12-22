// Bring your history, in a real browser: MyFitnessPal's free report as a PDF, a saved page and pasted text; lifting
// from Hevy and Strong, set by set, with the question about pounds; an Excel file, weigh-ins and measurements; the same
// file twice; taking it out again; a file that is nothing; and the page at 320, 390, 1280 and 1440 in light and dark.
//   node web/test/browser/bring.e2e.mjs [folder for pictures]  (after a build)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { reportHtml } from '../mfp-report.mjs';
import { zip } from '../zip.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));
const shots = process.argv[2] || '';
const server = spawn('python3', ['-m', 'http.server', '8847'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8847/index.html#today';
const results = [];
const step = async (name, run) => {
  try {
    await run();
    results.push(['ok  ', name]);
  } catch (e) {
    const why = String(e && e.message)
      .split('\n')
      .slice(0, 5)
      .join(' | ');
    results.push(['FAIL', name + '\n      ' + why]);
  }
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
const open = async ({ width = 390, dark = false, clean = false } = {}) => {
  const ctx = await browser.newContext({
    viewport: { width, height: 844 },
    colorScheme: dark ? 'dark' : 'light',
    deviceScaleFactor: shots ? 2 : 1,
  });
  for (const f of clean ? ['mock.js'] : ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
  });
  const pg = await ctx.newPage();
  pg.setDefaultTimeout(8000);
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(APP);
  await pg.waitForSelector('#hcCard');
  await pg.fill('#hcD', '12');
  await pg.fill('#hcM', '6');
  await pg.fill('#hcY', '1990');
  await pg.click('#hcCard .btn');
  await pg.waitForSelector('#hcCard', { state: 'detached' });
  await pg.waitForSelector('#fvHead');
  return pg;
};
const bring = async pg => {
  await pg.evaluate(() => {
    const b = document.createElement('button');
    b.dataset.act = 'importDiary';
    b.id = 'tGo';
    document.body.append(b);
  });
  await pg.evaluate(() => document.getElementById('tGo').click());
  await pg.waitForSelector('#bhBody');
};
const give = (pg, name, body, mimeType = 'text/csv') =>
  pg.setInputFiles('#fileDiary', { name, mimeType, buffer: Buffer.isBuffer(body) ? body : Buffer.from(body) });
const found = async pg => {
  await pg.waitForSelector('#bhLead, #bhOut .banner', { timeout: 12000 });
  return text(pg, '#bhBody');
};
const go = async pg => {
  await pg.click('#bhGo');
  await pg.waitForSelector('#bhDone', { timeout: 30000 });
  // the sample person's own streak has badges waiting, which any save shows: put them away
  const b = pg.locator('[data-act="celeNext"]');
  await b.waitFor({ timeout: 1000 }).catch(() => {});
  while (await b.count()) await b.first().click();
  return text(pg, '#bhDone');
};
const shot = async (pg, name) => shots && (await pg.screenshot({ path: path.join(shots, name + '.png') }));

const day = n => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
};
const long = d => d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
const hevyDate = (d, t) =>
  `${d.getDate()} ${d.toLocaleDateString('en-GB', { month: 'short' }).slice(0, 3)} ${d.getFullYear()}, ${t}`;
const report = reportHtml({ first: long(day(200)), second: long(day(199)) });
const HEVY =
  'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe\n' +
  [70, 63, 56]
    .map((n, i) =>
      [
        ['Bench Press (Barbell)', 'warmup', 40, 10],
        ['Bench Press (Barbell)', 'normal', 100 + i * 5, 5],
        ['Nautilus Pullover Thing', 'normal', 50, 10],
      ]
        .map(
          ([ex, ty, w, r], j) =>
            `"Upper ${i + 1}","${hevyDate(day(n), '18:00')}","${hevyDate(day(n), '19:05')}","","${ex}",,"",${j},"${ty}",${w},${r},,,`,
        )
        .join('\n'),
    )
    .join('\n');
const iso = d => d.toLocaleDateString('en-CA');

const pg = await open();
await step('the page says what to do for each app, and opens MyFitnessPal’s report by username alone', async () => {
  await bring(pg);
  assert.match(await text(pg, '#bhBody'), /Have your file already\?.*MyFitnessPal.*Hevy.*Strong.*Apple Health/s);
  await shot(pg, '1-page-390');
  await pg.click('#bh-mfp .dv-row');
  await pg.evaluate(() => (window.open = u => (window.__went = u)));
  await pg.click('[data-act="bhReport"]');
  assert.equal(await pg.evaluate(() => window.__went), undefined, 'no username, nothing opened');
  await pg.fill('#bhUser', 'sam_b');
  await pg.click('#bhMonths [data-n="3"]');
  await pg.click('[data-act="bhReport"]');
  assert.match(
    await pg.evaluate(() => window.__went),
    /^https:\/\/www\.myfitnesspal\.com\/reports\/printable_diary\/sam_b\?from=\d{4}-\d\d-\d\d&to=\d{4}-\d\d-\d\d$/,
  );
  await shot(pg, '2-myfitnesspal-390');
  const kept = await pg.evaluate(() => JSON.stringify({ ...localStorage }));
  assert.ok(!kept.includes('sam_b'), 'the username is not kept');
});
const maker = await browser.newPage();
await maker.setContent(report);
const pdf = await maker.pdf({ format: 'A4' });
await step('the report as a PDF: every food, in its meal, into the diary', async () => {
  await give(pg, 'Printable Diary.pdf', pdf, 'application/pdf');
  const t = await found(pg);
  assert.match(t, /Food from MyFitnessPal \| 2 days.*6 foods/);
  assert.match(t, /Training from MyFitnessPal \| 1 session/);
  assert.ok(!/do not add up/.test(t), t);
  assert.ok(await pg.isDisabled('#bhGo'), 'pounds or kilograms is asked first');
  await shot(pg, '3-found-390');
  await pg.click('#bhUnit [data-v="kg"]');
  assert.match(await go(pg), /Food \| 2 days, 6 foods.*Training \| 1 session/);
  await shot(pg, '4-done-390');
  await pg.click('[data-act="bhSee"][data-to="food"]');
  await pg.waitForTimeout(400);
});
await step(
  'Hevy: sessions, a best and last sets, an exercise kept under its own name; the same file twice adds nothing',
  async () => {
    await bring(pg);
    await give(pg, 'workouts.csv', HEVY);
    const t = await found(pg);
    assert.match(t, /Training from Hevy \| 3 sessions.*6 sets/);
    assert.match(t, /3 warm-up sets left out/);
    assert.match(t, /1 exercise kept under its own name/);
    await shot(pg, '5-hevy-390');
    assert.match(await go(pg), /Training \| 3 sessions, 2 exercises/);
    await pg.click('[data-act="bhSee"][data-to="train"]');
    await pg.waitForTimeout(500);
    const h = await text(pg, 'body');
    assert.match(h, /Upper 3/);
    assert.match(h, /Hevy/);
    await shot(pg, '6-history-390');
    await pg.click('text=Upper 3');
    await pg.waitForTimeout(300);
    const s = await pg.locator('.sheet').last().innerText();
    assert.match(s, /65 min.*From Hevy.*110 kg × 5/s);
    await shot(pg, '7-session-390');
    await pg.reload();
    await pg.waitForSelector('#fvHead');
    await pg.waitForTimeout(600);
    await bring(pg);
    assert.match(await text(pg, '#bhHad'), /2 days of food.*4 sessions/s);
    await give(pg, 'workouts.csv', HEVY);
    await found(pg);
    await go(pg);
    await pg.click('[data-act="bhAgain"]');
    assert.match(await text(pg, '#bhHad'), /4 sessions/);
  },
);
await step('taking the training out leaves the food; then the food goes too', async () => {
  await pg.click('#bhUnlift');
  await pg.click('#bhUnlift');
  await pg.waitForTimeout(500);
  const t = await text(pg, '#bhHad');
  assert.ok(!/session/.test(t), t);
  assert.match(t, /2 days of food/);
  await pg.click('[data-act="diaryUnimport"]');
  await pg.waitForTimeout(1200);
  await bring(pg);
  assert.equal(await pg.locator('#bhHad').count(), 0);
});
await step('the report saved as a page, and pasted, read the same; a total that does not agree is said', async () => {
  await give(pg, 'diary.html', report, 'text/html');
  assert.match(await found(pg), /2 days.*6 foods/);
  await pg.click('[data-act="bhAgain"]');
  await pg.click('#bh-mfp .dv-row');
  if (!(await pg.locator('[data-act="bhPaste"]').count())) await pg.click('#bh-mfp .dv-row');
  await maker.setContent(report.replace('1,184', '2,000'));
  const copied = await maker.evaluate(() => {
    getSelection().selectAllChildren(document.body);
    return getSelection().toString();
  });
  await pg.click('[data-act="bhPaste"]');
  await pg.fill('#bhText', copied);
  await pg.click('[data-act="bhPasteGo"]');
  const t = await found(pg);
  assert.match(t, /2 days.*6 foods/);
  assert.match(t, /On 1 day the foods Ember read do not add up/);
  await pg.click('[data-act="bhAgain"]');
});
await step('an Excel file, and weigh-ins in pounds with measurements beside them', async () => {
  const cell = (r, i, v) => `<c r="${'ABCDEF'[i]}${r}" t="inlineStr"><is><t>${v}</t></is></c>`,
    rows = [
      ['Date', 'Food Name', 'Serving Qty', 'Calories (kcal)', 'Protein (g)', 'Fat (g)'],
      [iso(day(180)), 'Greek yogurt', '1', '120', '18', '1'],
      [iso(day(180)), 'Berries', '1', '60', '1', '0'],
    ],
    xl = zip([
      [
        'xl/worksheets/sheet1.xml',
        `<worksheet><sheetData>${rows.map((r, n) => `<row r="${n + 1}">${r.map((v, i) => cell(n + 1, i, v)).join('')}</row>`).join('')}</sheetData></worksheet>`,
        true,
      ],
    ]);
  await give(
    pg,
    'MacroFactor.xlsx',
    Buffer.from(xl),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  assert.match(await found(pg), /Food from MacroFactor \| 1 day.*2 foods/);
  await pg.click('[data-act="bhAgain"]');
  await give(pg, 'measurements.csv', `date,weight_lbs,waist_in\n"${hevyDate(day(400), '08:00')}",200,34`);
  assert.match(await found(pg), /1 weigh-in, measurements on 1 day/);
  assert.match(await go(pg), /Weigh-ins \| 1 \| Measurements \| 1 day/);
  const kg = await pg.evaluate(() =>
    Object.keys(localStorage)
      .map(k => localStorage[k])
      .join(' '),
  );
  assert.match(kg, /90\.7/);
  assert.match(kg, /86\.4/);
  await pg.click('[data-act="bhAgain"]');
});
await step('a file with nothing in it is said plainly, and the page stays', async () => {
  await give(pg, 'notes.txt', 'just some words\nand more', 'text/plain');
  assert.match(await found(pg), /Ember found no food diary/);
  await maker.setContent('<p>An invoice for a bicycle</p>');
  await give(pg, 'invoice.pdf', await maker.pdf(), 'application/pdf');
  assert.match(await found(pg), /not MyFitnessPal’s diary report/);
  await give(pg, 'broken.zip', 'nope', 'application/zip');
  assert.match(await found(pg), /could not be opened/);
  assert.ok(await pg.isVisible('#bh-hevy'));
});
await Promise.all(
  [
    [320, false],
    [320, true],
    [390, true],
    [1280, false],
    [1440, true],
  ].map(([width, dark]) =>
    step(`nothing runs off the page at ${width}${dark ? ' in the dark' : ''}`, async () => {
      const p = await open({ width, dark });
      await bring(p);
      const wide = () =>
        p.evaluate(() => {
          const b = document.querySelector('#bhBody');
          return b.scrollWidth - b.clientWidth + Math.max(0, document.documentElement.scrollWidth - innerWidth);
        });
      await p.click('#bh-mfp .dv-row');
      assert.ok((await wide()) <= 0, 'the list');
      await shot(p, `8-page-${width}${dark ? '-dark' : ''}`);
      await give(p, 'workouts.csv', HEVY.replaceAll('weight_kg', 'weight'));
      await found(p);
      assert.ok((await wide()) <= 0, 'what was found');
      await shot(p, `9-found-${width}${dark ? '-dark' : ''}`);
      await p.context().close();
    }),
  ),
);
await step('no errors on the page', async () => assert.deepEqual(errs, []));

await browser.close();
server.kill();
for (const [a, b] of results) console.log(a, b);
process.exit(results.some(r => r[0] === 'FAIL') ? 1 : 0);
