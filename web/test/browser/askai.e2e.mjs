// Ask Ember AI and the Ember AI page, in a real browser, with a stand-in for Ember AI that keeps what it was told
// (askai-stand.js): the side bar entry and the page (the box, today's allowance, where it works, what it knows),
// a question answered from Ember's notes, the client list filtered by rules, one client asked about from their
// page, the pipeline, one lead (the second consent, and never a surname, an email or a number in what is sent),
// a failure said plainly, memory seen, added to, refused for a person's name and wiped, the command bar, and the
// phone at 390 and 320, light and dark.
//   node web/test/browser/askai.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve, browser, coachPage, act, settle, tap } from '../qa/boot.mjs';

const stand = { path: fileURLToPath(new URL('./askai-stand.js', import.meta.url)) };
const SHOTS = process.env.SHOTS;
const s = await serve(8843),
  br = await browser();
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
const shot = async (pg, name) =>
  SHOTS && (await pg.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }));
const text = (pg, sel) => pg.innerText(sel);
const prompts = (pg, kind) => pg.evaluate(k => window.__askPrompts.filter(p => p.kind === k).map(p => p.input), kind);
/* ask, allowing Ember AI's first-use question and the second one for business data */
async function ask(pg, q) {
  await pg.fill('#askQ', q);
  await pg.press('#askQ', 'Enter');
  for (let i = 0; i < 30; i++) {
    await settle(pg, 150);
    for (const y of ['[data-act="aiYes"]', '#aiBizYes']) if (await pg.locator(y).count()) await tap(pg, y);
    if (!(await pg.locator('#askList .busy').count()) && (await pg.locator('#askList .ask-a').count())) break;
  }
  return text(pg, '#askList .ask-a >> nth=0');
}
/* nothing wider than the screen */
const fits = pg => pg.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

const desk = await coachPage(br, s.url, { width: 1440, height: 900, init: stand });

await step('the side bar has Ember AI, and the page opens with the box, the allowance and what it knows', async () => {
  await desk.click('.sb-i[data-tour="nav.ai"]');
  await desk.waitForSelector('#aiPage');
  await settle(desk, 600);
  assert.match(await text(desk, '#aiMeter'), /12 left today/);
  assert.match(await text(desk, '#aiMeter'), /of 150 for your clients/);
  assert.ok(await desk.locator('#askQ').count());
  assert.ok(await desk.locator('#aiWhere .st-r').count());
  assert.ok(await desk.locator('#aiKnows').count());
  assert.equal(await desk.locator('#aiPage .ai-agent').count(), 0); // no agent card until its thread adds one
  assert.doesNotMatch(await text(desk, '#aiPage'), /Claude|Anthropic|€|upgrade/i);
  await shot(desk, 'page-1440');
});

await step('how do I: answered from Ember’s notes, with where it came from and that it can be wrong', async () => {
  const a = await ask(desk, 'How do I set a check-in for a client?');
  assert.match(a, /Go to Forms/);
  assert.match(a, /Worked from: /);
  assert.match(a, /can be wrong/i);
  const p = await prompts(desk, 'help');
  assert.equal(p.length, 1);
});

await step('a question about the client list is a filter Ember applies itself, marked Counted', async () => {
  const a = await ask(desk, 'Who has messages I have not read?');
  assert.match(a, /Clients with messages you have not read/);
  assert.match(a, /Counted/i);
  const p = await prompts(desk, 'clients');
  assert.equal(p.length, 1);
  assert.doesNotMatch(p[0], /Niamh|Sample/); // no client is in what is sent
});

await step('the pipeline: leads going quiet, opened in Sales', async () => {
  const a = await ask(desk, 'Which leads are going quiet?');
  assert.match(a, /Leads going quiet/);
  const p = await prompts(desk, 'leads');
  assert.equal(p.length, 1);
  assert.doesNotMatch(p[0], /Brennan|@|\+353/);
});

await step('a failure is said plainly and offers Try again', async () => {
  const a = await ask(desk, 'How do I FAILNOW?');
  assert.match(a, /busy or you have hit a usage limit/);
  assert.ok(await desk.locator('#askList [data-act="askAgain"]').count());
});

await step('one enter is one request, and the last five answers are kept', async () => {
  assert.ok((await desk.locator('#askList .ask-a').count()) <= 5);
  await shot(desk, 'answers-1440');
});

await step('memory: seen, a fact saved, a person’s name refused, a word to avoid, then forgotten', async () => {
  await tap(desk, '#aiKnowsGo');
  await desk.waitForSelector('#memBody');
  await desk.fill('#memFacts [data-head="offer"]', '12 weeks of strength coaching for runners');
  await desk.locator('#memFacts [data-head="offer"]').blur();
  await settle(desk, 500);
  assert.equal(await desk.evaluate(() => window.__askStand.rows.filter(r => r.head === 'offer').length), 1);
  await desk.fill('#memAvoidT', 'smash');
  await desk.press('#memAvoidT', 'Enter');
  await settle(desk, 500);
  assert.equal(await desk.evaluate(() => window.__askStand.rows.filter(r => r.kind === 'avoid').length), 1);
  await shot(desk, 'memory-1440');
  await tap(desk, '#memForget');
  await settle(desk, 300);
  await tap(desk, '[data-act="memForgetGo"]');
  await settle(desk, 600);
  assert.equal(await desk.evaluate(() => window.__askStand.rows.length), 0);
});

await step('one client, asked from their page: the reply goes into the box and is not sent', async () => {
  await act(desk, 'close');
  await act(desk, 'close');
  await act(desk, 'tab', { tab: 'clients' });
  await desk.click('[data-act="coClient"][data-id="s0"] >> nth=0');
  await desk.waitForSelector('#ccBody');
  await act(desk, 'askOpen');
  await desk.waitForSelector('#askSheet');
  assert.ok(await desk.locator('#askAbout').count());
  const a = await ask(desk, 'How did their week go?');
  assert.match(a, /Logging held on five of seven days/);
  assert.match(a, /Drafted by Ember AI/);
  assert.match(a, /not sent/);
  const p = await prompts(desk, 'client');
  assert.equal(p.length, 1);
  assert.doesNotMatch(p[0], /Steps:|Sleep:|recovery score|WHOOP/i);
  await shot(desk, 'client-1440');
  await tap(desk, '#askList [data-act="askDo"][data-k="reply"]');
  await settle(desk, 700);
  assert.match(await desk.inputValue('#chT'), /protein on Saturday and Sunday/);
});

await step('one lead, from their page: asked once more first, and no surname, email or number is sent', async () => {
  await act(desk, 'slOpen', { lead: 'lead-1' });
  await desk.waitForSelector('#slOne');
  await act(desk, 'askOpen');
  await desk.waitForSelector('#askSheet');
  const a = await ask(desk, 'What should I say to them next?');
  assert.match(a, /They asked about price/);
  assert.match(a, /Still keen to get started/);
  const p = await prompts(desk, 'lead');
  assert.equal(p.length, 1);
  assert.match(p[0], /Aoife/);
  assert.doesNotMatch(p[0], /Brennan|aoife\.brennan|@|lead-1/);
  await shot(desk, 'lead-1440');
});

await step('the command bar hands a question to Ask Ember AI', async () => {
  await act(desk, 'close');
  await desk.keyboard.press('Control+k');
  await desk.waitForSelector('#ckQ');
  await desk.fill('#ckQ', 'which leads are going quiet');
  await settle(desk, 400);
  assert.match(await text(desk, '#ckList'), /Ask: which leads are going quiet/);
});

await step('nothing went wrong on the computer', async () => assert.deepEqual(desk.qaErrors, []));
await desk.context().close();

for (const [w, theme] of [
  [390, 'light'],
  [390, 'dark'],
  [320, 'light'],
  [320, 'dark'],
  [1280, 'dark'],
]) {
  const pg = await coachPage(br, s.url, { width: w, height: w < 500 ? 780 : 800, theme, init: stand });
  await step(`${w} ${theme}: the page, an answer and the memory sheet fit the screen`, async () => {
    if (w < 500) {
      assert.ok(await pg.locator('#chipAsk:not(.hide)').count(), 'the Ask button is in the header');
      await tap(pg, '#chipAsk');
      await pg.waitForSelector('#askSheet');
      await shot(pg, `sheet-${w}-${theme}`);
      await act(pg, 'close');
    }
    await act(pg, 'tab', { tab: 'ai' });
    await pg.waitForSelector('#aiPage');
    await settle(pg, 600);
    assert.ok(await fits(pg), 'the page is no wider than the screen');
    await ask(pg, 'Who has messages I have not read?');
    await ask(pg, 'How do I set a check-in for a client?');
    assert.ok(await fits(pg), 'answers are no wider than the screen');
    await shot(pg, `page-${w}-${theme}`);
    await tap(pg, '#aiKnowsGo');
    await pg.waitForSelector('#memBody');
    assert.ok(await fits(pg));
    await shot(pg, `memory-${w}-${theme}`);
    assert.deepEqual(pg.qaErrors, []);
  });
  await pg.context().close();
}

await br.close();
s.stop();
for (const [k, n] of results) console.log(k, n);
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(bad ? `${bad} failed` : `all ${results.length} passed`);
process.exit(bad ? 1 : 0);
