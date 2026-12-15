// Ember AI's limits in the app: a coach's allowance in Settings (their clients' and their own diary apart, this
// month by kind, counts only), and an Ember admin's screen (today's spend against each side's limit, the figures,
// the two off switches, the bell row). A stand-in answers for the database (ailimits-stand.js). Every width the
// owner checks, in light and dark.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { serve, browser, coachPage, act, settle, tap } from '../qa/boot.mjs';

const stand = { path: fileURLToPath(new URL('./ailimits-stand.js', import.meta.url)) };
const s = await serve(8829),
  br = await browser(),
  results = [];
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
          .slice(0, 6)
          .join(' | '),
    ]);
  }
};
const shot = async (pg, name) =>
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: false });
const wide = (pg, sel) =>
  pg.evaluate(
    q => [...document.querySelectorAll(q + ' *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length,
    sel,
  );
const aiSection = async pg => {
  await act(pg, 'stOpen', { sec: 'ai' });
  await pg.waitForSelector('#aiMine');
  await settle(pg, 300);
};

for (const [width, theme] of [
  [1440, 'light'],
  [1280, 'dark'],
  [390, 'light'],
  [320, 'dark'],
]) {
  const pg = await coachPage(br, s.url, { width, height: width < 500 ? 844 : 900, theme, init: stand });
  await step(
    `a coach sees what is left today, apart for clients and their own diary (${width}, ${theme})`,
    async () => {
      await aiSection(pg);
      const t = await pg.innerText('#aiMine');
      assert.match(t, /12 of 150 left for your clients, 37 of 40 for your own diary\. It starts again at midnight\./);
      const m = await pg.innerText('#aiMonth');
      assert.match(m, /212\s*Reads and briefs[\s\S]*96\s*Drafted messages[\s\S]*18\s*Logging food · own diary/);
      assert.match(m, /What was asked is never kept/);
      assert.equal(/\$|€|price|upgrade/i.test(t + m), false, 'no price or plan beside the allowance');
      assert.equal(await wide(pg, '#main'), 0);
      await shot(pg, `ail-coach-${width}-${theme}`);
    },
  );
  await step(`someone who is not an Ember admin has no way to the limits (${width})`, async () => {
    await act(pg, 'stOpen', { sec: 'acct' });
    await settle(pg, 300);
    assert.equal(await pg.locator('[data-act="aiAdmin"]').count(), 0);
  });
  await pg.evaluate(() => (window.__ailStand.admin = true));
  await step(`an Ember admin sees today's spend against each side's limit (${width}, ${theme})`, async () => {
    await act(pg, 'stOpen', { sec: 'ai' });
    await act(pg, 'stOpen', { sec: 'acct' });
    await pg.waitForSelector('[data-act="aiAdmin"]');
    await tap(pg, '[data-act="aiAdmin"]');
    await pg.waitForSelector('#ailToday');
    const t = await pg.innerText('#ailToday');
    assert.match(
      t,
      /Coaches\s*\$25\.40 of \$30\.00[\s\S]*14 people today[\s\S]*Everyday use\s*\$3\.10 of \$15\.00[\s\S]*120 people today/,
    );
    assert.equal(await pg.locator('#ailToday .ail-bar i.hot').count(), 1, 'the coach side is past 80%');
    assert.match(await pg.innerText('#ailMonth'), /client_brief[\s\S]*900 · \$8\.10/);
    assert.equal(/@|00000000/.test(await pg.innerText('#ailAdmB')), false, 'no person on the screen');
    assert.equal(await wide(pg, '#ailAdmB'), 0);
    await shot(pg, `ail-admin-${width}-${theme}`);
  });
  await step(`a figure saves when it is left, cleaned; an off switch saves at once (${width})`, async () => {
    await pg.fill('#ailK0', '200');
    await pg.press('#ailK0', 'Enter');
    await settle(pg, 400);
    let saved = await pg.evaluate(() => window.__ailStand.saved.at(-1));
    assert.equal(saved.desk.none, 200);
    assert.equal(saved.ceiling.coach, 30);
    await pg.fill('#ailCC', '-4');
    await pg.press('#ailCC', 'Enter');
    await settle(pg, 400);
    saved = await pg.evaluate(() => window.__ailStand.saved.at(-1));
    assert.equal(saved.ceiling.coach, 30, 'a figure out of range falls back to Ember’s own');
    await tap(pg, '[data-act="aiOff"][data-side="coach"]');
    await settle(pg, 400);
    saved = await pg.evaluate(() => window.__ailStand.saved.at(-1));
    assert.equal(saved.off.coach, true);
    assert.equal(saved.off.me, false);
    assert.equal(await pg.getAttribute('[data-act="aiOff"][data-side="coach"]', 'aria-checked'), 'true');
    await tap(pg, '[data-act="aiOff"][data-side="coach"]');
    await settle(pg, 400);
    assert.equal((await pg.evaluate(() => window.__ailStand.saved.at(-1))).off.coach, false);
  });
  await step(`no page errors (${width})`, async () => {
    assert.deepEqual(pg.qaErrors, []);
  });
  await pg.context().close();
}

await br.close();
s.stop();
for (const [k, n] of results) console.log(k, n);
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(bad ? `${bad} of ${results.length} failed` : `all ${results.length} passed`);
process.exit(bad ? 1 : 0);
