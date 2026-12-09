// Messages in a client's area, on sample clients, in a real browser (the guided first run already behind):
// the conversation beside a client's page on a computer, folding it away, the clients table, and replying from a
// client's Overview on a phone.
//   node web/test/browser/messages.e2e.mjs  (after a build)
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
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
    /* a stand-in for Ember AI's answer to a question about one client; the prompts are kept to check what was sent */
    const use = window.claude.use;
    window.claude.use = async n => {
      const cap = await use(n);
      if (n !== 'sample' || !cap) return cap;
      const json = cap.json;
      cap.json = async (input, o) => {
        if (!/The coach's question: /.test(input)) return json(input, o);
        window.__askPrompts = (window.__askPrompts || []).concat([input]);
        await new Promise(r => setTimeout(r, 150));
        return {
          answer: 'Protein has been about 110 g a day against 130 g for the last three weeks.',
          reply:
            'Hi Aoife, protein is the one thing to nudge this week: a yoghurt at lunch would close most of the gap.',
        };
      };
      return cap;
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
  await pg.waitForSelector('.tabs [data-tab="today"], .sb-i');
  await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
  await pg.click('[data-act="modeGo"][data-m="coach"]');
  await pg.waitForTimeout(600);
  if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  return pg;
};
const shot = async (pg, name) => process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');

try {
  const pg = await coach(1280);

  await step('each row of the clients table has a button to answer', async () => {
    await pg.click('.sb-i[data-tab="clients"]');
    await pg.waitForSelector('#cdBody tr');
    assert.ok((await pg.locator('#cdBody [data-act="cpMsg"]').count()) >= 3);
    await shot(pg, 'msg-clients');
  });

  await step('a client opens with the conversation down the right of the page, the cursor in the box', async () => {
    await pg.click('#cdBody [data-act="cpMsg"][data-id="s0"]');
    await pg.waitForSelector('#ccPn #chBody');
    assert.match(await pg.innerText('#ccPn .ch-h'), /Messages[\s\S]*Sample client/);
    await pg.waitForFunction(() => document.activeElement && document.activeElement.id === 'chT');
    // the page and the conversation sit side by side
    const a = await pg.locator('#ccBody').boundingBox(),
      b = await pg.locator('#ccPn').boundingBox();
    assert.ok(b.x >= a.x + a.width - 2 && b.width > 300, JSON.stringify([a, b]));
    await shot(pg, 'msg-panel');
  });

  await step('sending from beside the page: it shows there, and the section stays where it was', async () => {
    await pg.click('[data-act="ccTab"][data-t="food"]');
    await pg.fill('#ccPn #chT', 'Lovely breakfast choices this week.');
    await pg.click('#ccPn [data-act="chatGo"]');
    await pg.waitForFunction(() =>
      /Lovely breakfast choices/.test(document.querySelector('#ccPn #chBody').textContent),
    );
    assert.equal(await pg.inputValue('#ccPn #chT'), '');
    assert.equal(await pg.getAttribute('[data-act="ccTab"][data-t="food"]', 'aria-selected'), 'true');
  });

  await step('what is being typed stays while the coach moves between sections', async () => {
    await pg.fill('#ccPn #chT', 'Half written');
    await pg.click('[data-act="ccTab"][data-t="train"]');
    // the Check-in tab folds the conversation to give the check-in the width, and the words are still kept
    await pg.click('[data-act="ccTab"][data-t="over"]');
    await pg.waitForSelector('#ccPn .cp-bar');
    await pg.click('[data-act="ccTab"][data-t="road"]');
    assert.equal(await pg.inputValue('#ccPn #chT'), 'Half written');
    await pg.fill('#ccPn #chT', '');
  });

  await step(
    'beside the open conversation the header has no Message button, and the M key goes to the box',
    async () => {
      await pg.click('#ccBody').catch(() => {});
      assert.equal(await pg.locator('.cv-qa [data-act="chat"]').isVisible(), false);
      await pg.keyboard.press('m');
      assert.equal(await pg.locator('.chat-pg').count(), 0);
      await pg.waitForFunction(() => document.activeElement && document.activeElement.id === 'chT');
      await pg.locator('#ccPn #chT').blur();
      await pg.keyboard.press('m');
      await pg.waitForFunction(() => document.activeElement && document.activeElement.id === 'chT');
      assert.equal(await pg.inputValue('#ccPn #chT'), '');
    },
  );

  await step('it folds to a bar, stays folded on the next client, and opens again', async () => {
    await pg.click('#ccPn [data-act="cpFlip"]');
    await pg.waitForSelector('#ccPn .cp-bar');
    assert.equal(await pg.locator('#ccPn #chBody').count(), 0);
    // folded, the Message button is back in the header, and opens the box
    assert.ok(await pg.locator('.cv-qa [data-act="chat"]').isVisible());
    await shot(pg, 'msg-folded');
    await pg.click('.sheet-h [data-act="close"]');
    await pg.click('[data-act="coClient"][data-id="s1"] >> nth=0');
    await pg.waitForSelector('#ccPn .cp-bar');
    await pg.click('#ccPn .cp-bar');
    await pg.waitForSelector('#ccPn #chBody');
    assert.doesNotMatch(await pg.innerText('#ccPn #chBody'), /Lovely breakfast choices/); // the next client's own
  });

  await step('the dashboard and the Messages page still work as before', async () => {
    await pg.click('.sheet-h [data-act="close"]');
    await pg.click('.sb-i[data-tab="msgs"]');
    await pg.waitForSelector('#mxConv #chBody');
    await pg.click('[data-act="mxOpen"]:has-text("Aoife Brennan")');
    await pg.waitForFunction(() => /Lovely breakfast choices/.test(document.querySelector('#mxConv').textContent));
  });

  await step(
    'on the Messages page the details start folded, open to Ask Ember AI, and stay as they were left',
    async () => {
      assert.equal(await pg.locator('.mx.fold .mx-bar').count(), 1);
      assert.equal(await pg.locator('.mx-s').count(), 0);
      await shot(pg, 'msgs-folded');
      await pg.click('.mx-bar [data-ask="1"]');
      await pg.waitForSelector('.mx-s .mx-ask #mxQ');
      assert.equal(await pg.locator('.mx.fold').count(), 0);
      await pg.fill('#mxQ', 'How has her protein been?');
      await pg.press('#mxQ', 'Enter');
      await pg.waitForSelector('[data-act="aiYes"]'); // Ember AI asks before its first use
      await pg.click('[data-act="aiYes"]');
      await pg.waitForFunction(() => /110 g a day/.test(document.querySelector('.mx-ask').textContent));
      const sent = await pg.evaluate(() => window.__askPrompts[0]);
      assert.match(sent, /The coach's question: How has her protein been\?/);
      assert.doesNotMatch(sent, /\bsteps\b|HRV|heart rate|recovery score/i, 'no watch figures are sent'); // a check-in's own answers may name sleep
      await pg.fill('#chT', '');
      await pg.click('[data-act="mxAskUse"]');
      assert.match(await pg.inputValue('#chT'), /a yoghurt at lunch/);
      await shot(pg, 'msgs-ask');
      // what is being typed stays when another question is answered beside it
      await pg.fill('#mxQ', 'Anything to raise on Friday?');
      await pg.click('#mxAskGo');
      await pg.waitForFunction(
        () => document.querySelectorAll('.mx-qa').length === 2 && !document.querySelector('.mx-qa .busy'),
      );
      assert.match(await pg.inputValue('#chT'), /a yoghurt at lunch/);
      assert.equal(await pg.evaluate(() => localStorage.getItem('ember:mxDet')), '1');
      await pg.click('.sb-i[data-tab="clients"]');
      await pg.click('.sb-i[data-tab="msgs"]');
      await pg.waitForSelector('#mxConv #chBody');
      assert.equal(await pg.locator('.mx-s').count(), 1, 'open is remembered on this computer');
      await pg.click('.mx-s [data-act="mxDet"]');
      await pg.waitForSelector('.mx.fold .mx-bar');
    },
  );

  await step('one Settings button holds notifications, when you reply and saved replies', async () => {
    await pg.click('[data-act="mxSet"]');
    await pg.waitForSelector('#mxSetB');
    const t = await pg.innerText('#mxSetB');
    assert.match(t, /When you reply/);
    assert.match(t, /Saved replies/);
    await shot(pg, 'msgs-settings');
    await pg.click('#mxSetB [data-act="coHours"]');
    await pg.waitForSelector('#chH');
    await pg.fill('#chH', 'I reply Monday to Friday');
    await pg.click('[data-act="coHoursSave"]');
    await pg.click('.sheet-h [data-act="close"]').catch(() => {});
  });

  await step('on a phone, a client Overview has the last messages and a line to reply', async () => {
    const ph = await coach(390, 844);
    await ph.click('[data-act="coClient"][data-id="s0"] >> nth=0').catch(async () => {
      await ph.click('.tabs [data-tab="clients"]');
      await ph.click('[data-act="coClient"][data-id="s0"] >> nth=0');
    });
    await ph.waitForSelector('#ovMsg');
    assert.equal(await ph.locator('#ccPn').count(), 0);
    await shot(ph, 'msg-phone-overview');
    await ph.fill('#ovMsgT', 'See you Thursday.');
    await ph.click('[data-act="ovMsgGo"]');
    await ph.waitForFunction(() => /See you Thursday/.test(document.querySelector('#ovMsg').textContent));
    assert.equal(await ph.inputValue('#ovMsgT'), '');
    // a tap on the messages opens the whole conversation
    await ph.click('#ovMsg .ov-msg-th');
    await ph.waitForSelector('.chat-pg #chBody');
    assert.match(await ph.innerText('.chat-pg #chBody'), /See you Thursday/);
    await shot(ph, 'msg-phone-chat');
    await ph.context().close();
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
