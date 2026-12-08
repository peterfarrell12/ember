// What the iPhone's widgets are told, and what comes back from them, in a real browser. A stand-in plays the
// phone (EMBER_WIDGETS_STUB): it keeps each summary the app hands over and gives back what was "tapped" on
// a widget or said to Siri while the app was shut. Speech and Ember AI are scripted.
//   node web/test/browser/widgets.e2e.mjs  (after a build)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));
const speech = fileURLToPath(new URL('./speech-stub.js', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8819'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8819/index.html#today';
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
const TODAY = '2026-12-12';
const open = async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.clock.install({ time: new Date(TODAY + 'T13:00:00') });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript({ path: speech });
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
    window.EMBER_WIDGETS_STUB = {
      puts: [],
      queue: [],
      link: '',
      async put({ json }) {
        this.puts.push(JSON.parse(json));
      },
      async drain() {
        const r = { json: JSON.stringify(this.queue), link: this.link };
        this.queue = [];
        this.link = '';
        return r;
      },
      async key() {},
      async workout() {},
      async endWorkout() {},
    };
  });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP);
  await pg.waitForSelector('#hcCard');
  await pg.fill('#hcD', '12');
  await pg.fill('#hcM', '6');
  await pg.fill('#hcY', '1990');
  await pg.click('#hcCard .btn');
  await pg.waitForSelector('.tabs [data-tab="today"], .fab');
  return { pg, ctx };
};
/* the summary the phone was last handed */
const last = pg => pg.evaluate(() => window.EMBER_WIDGETS_STUB.puts[window.EMBER_WIDGETS_STUB.puts.length - 1] || null);
const puts = pg => pg.evaluate(() => window.EMBER_WIDGETS_STUB.puts.length);
/* something happened on a widget while Ember was shut, and now Ember comes to the front */
const back = async (pg, ctx, acts, link = '') => {
  const n = await puts(pg);
  await pg.evaluate(
    ([a, l]) => {
      window.EMBER_WIDGETS_STUB.queue = a;
      window.EMBER_WIDGETS_STUB.link = l;
      document.dispatchEvent(new Event('visibilitychange'));
    },
    [acts, link],
  );
  await ctx.clock.runFor(1500);
  return n;
};
const award = async pg => {
  const b = pg.locator('[data-act="celeNext"]');
  await b.waitFor({ timeout: 1200 }).catch(() => {});
  while (await b.count()) await b.first().click();
};
const at = () => new Date(TODAY + 'T12:55:00').getTime();

try {
  const { pg, ctx } = await open();

  await step('the phone is handed a summary of the day, in the version the Swift side reads', async () => {
    await ctx.clock.runFor(1500);
    const s = await last(pg);
    assert.ok(s, 'a summary was handed over');
    assert.equal(s.v, 2);
    assert.equal(s.who, 'client');
    assert.equal(s.days.length, 4);
    assert.equal(s.days[0].d, TODAY);
  });

  let id = '';
  await step('a food logged at lunch becomes a usual for lunch, at the amount it was had', async () => {
    await pg.click('.fab[data-act="add"], #chipAdd:not(.hide), .sb-log');
    await pg.click('#quickAdd .qa-t[data-to="add"]', { timeout: 1500 }).catch(() => {});
    await pg.waitForSelector('#addList .qadd');
    await pg.click('#addList .qadd >> nth=0');
    await award(pg);
    await pg.keyboard.press('Escape');
    await pg.evaluate(
      () => document.querySelector('[data-act="close"]') && document.querySelector('[data-act="close"]').click(),
    );
    await ctx.clock.runFor(1500);
    const s = await last(pg);
    assert.ok(Array.isArray(s.usual) && s.usual.length >= 1, 'usual foods are in the summary');
    const u = s.usual.find(x => x.m === 'l');
    assert.ok(u, 'one for lunch');
    assert.equal(u.n, 'Porridge');
    assert.match(u.id, /^u[0-9a-z]+$/);
    assert.ok(u.kcal > 0 && u.s);
    assert.equal(s.days[0].eaten, u.kcal);
    id = u.id;
  });

  await step('that food tapped on the Usuals widget joins the diary when Ember comes back', async () => {
    const before = (await last(pg)).days[0];
    await back(pg, ctx, [{ k: 'food', id, m: 'l', d: TODAY, n: 0, at: at() }]);
    await award(pg);
    await ctx.clock.runFor(1500);
    const s = await last(pg);
    assert.equal(s.days[0].eaten, before.eaten * 2, 'the same food at the same amount again');
    await pg.click('.tabs [data-tab="nutrition"]');
    assert.equal(await pg.$$eval('#nvDiary .nv-e', els => els.length), 2);
  });

  await step('a food the diary no longer knows, and a tap for a day still to come, change nothing', async () => {
    const before = (await last(pg)).days[0].eaten;
    await back(pg, ctx, [
      { k: 'food', id: 'unknown1', m: 'l', d: TODAY, at: at() },
      { k: 'food', id, m: 'l', d: '2026-12-20', at: at() },
    ]);
    assert.equal(await pg.$$eval('#nvDiary .nv-e', els => els.length), 2);
    assert.equal((await last(pg)).days[0].eaten, before);
  });

  await step('two glasses of water from a widget and a control are added to the day', async () => {
    const before = (await last(pg)).days[0].water;
    await back(pg, ctx, [
      { k: 'water', n: 250, d: TODAY, at: at() },
      { k: 'water', n: 500, d: TODAY, at: at() + 1 },
    ]);
    assert.equal((await last(pg)).days[0].water, before + 750);
  });

  await step("a weigh-in said to Siri is saved as today's", async () => {
    await back(pg, ctx, [{ k: 'weight', kg: 81.6, d: TODAY, at: at() }]);
    await ctx.clock.runFor(1500);
    const s = await last(pg);
    assert.equal(s.weight.kg, 81.6);
    assert.equal(s.weight.d, TODAY);
  });

  await step('words said to Siri open the voice panel and are worked out in sight, with what was heard', async () => {
    await pg.evaluate(() => document.querySelectorAll('#toasts .toast').forEach(t => t.remove()));
    await back(pg, ctx, [{ k: 'say', t: 'I just had a flat white', d: TODAY, at: at() }]);
    await pg.waitForSelector('#vo');
    await ctx.clock.runFor(3000);
    // Ember AI asks before its first use, here as anywhere: the words wait for the answer
    assert.match(await pg.innerText('#sheets'), /Use Ember AI\?/);
    assert.equal(await pg.$('.vo-tick'), null, 'nothing is logged before the person agrees');
    await pg.click('text=Allow and continue');
    await ctx.clock.runFor(3000);
    await pg.waitForSelector('.vo-tick');
    const t = (await pg.innerText('#vo')).replace(/\s*\n+\s*/g, ' | ');
    assert.match(t, /Logged Flat white/);
    assert.match(t, /Heard: I just had a flat white/);
    assert.match(t, /Undo/);
  });

  await step('the note is used once: coming back again does not send it twice', async () => {
    await pg.click('[data-act="voClose"]');
    const n = await pg.$$eval('.entry', els => els.length);
    await back(pg, ctx, []);
    await ctx.clock.runFor(2000);
    assert.equal(await pg.$('#vo'), null);
    assert.equal(await pg.$$eval('.entry', els => els.length), n);
  });

  await step('a control or the Action button asking for voice opens Ember listening, at once', async () => {
    await pg.evaluate(p => (window.__phrases = p), ['add some water']);
    await pg.evaluate(() => {
      window.EMBER_WIDGETS_STUB.link = 'ie.ember.app://w/talk';
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await ctx.clock.runFor(400); // well inside a second: no 0.9 second wait before looking
    await pg.waitForSelector('#vo', { timeout: 3000 });
    await ctx.clock.runFor(4000);
    await pg.waitForSelector('.vo-tick');
    assert.match(await pg.innerText('#vo'), /Added 500 ml of water/);
    await pg.click('[data-act="voClose"]');
  });

  await step('nothing went wrong on the page', async () => {
    assert.deepEqual(errs, []);
  });
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(bad ? `\n${bad} of ${results.length} failed` : `\nall ${results.length} passed`);
process.exit(bad ? 1 : 0);
