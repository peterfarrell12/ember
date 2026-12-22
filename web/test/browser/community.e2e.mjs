// Community's Overview (08vz-cmyhome.js) on the Sample clients' sample chat and journey: the bar of three pages
// with How this works and Set up, the welcome card, Needs you with a question and someone to welcome, Welcome
// opening the chat with the words started and nothing sent, the week's counts, the group lines, the side bar's
// Overview, the Set up sheet and its rows, and the phone at 390 and 320 in light and dark.
//   node web/test/browser/community.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { serve, browser, coachPage, act, settle } from '../qa/boot.mjs';

const s = await serve(8831),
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
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
const open = async pg => {
  await act(pg, 'tab', { tab: 'community' });
  await pg.waitForSelector('#cmhPage');
  await settle(pg, 250);
};
const wide = pg =>
  pg.evaluate(
    () =>
      [...document.querySelectorAll('#main *, .sheet *')].filter(
        e => !e.closest('.gx, .mx-l') && e.getBoundingClientRect().right > innerWidth + 1,
      ).length,
  );

const desk = await coachPage(br, s.url, { width: 1440 });
await step('the side bar has Overview first under Community, and it opens the Overview', async () => {
  await desk.waitForSelector('[data-tour="nav.cmyhome"]');
  await desk.click('[data-tour="nav.cmyhome"]');
  await desk.waitForSelector('#cmhPage');
  assert.equal(await desk.getAttribute('[data-tour="nav.cmyhome"]', 'aria-current'), 'page');
  const chips = await desk.locator('.cmy-seg button').allInnerTexts();
  assert.deepEqual(chips, ['Overview', 'Group chats', 'Challenges']);
  assert.equal(await desk.locator('#ahHow').count(), 1);
  assert.equal(await desk.locator('#ahSetBtn').count(), 1);
  assert.match(await desk.getAttribute('#ahSetBtn', 'aria-label'), /0 of 3 done/);
});
await step('a first visit has the welcome card; the sample is marked and its needs are shown', async () => {
  const t = await desk.innerText('#ahWel');
  assert.match(t, /Welcome to Community/);
  assert.equal(await desk.locator('#cmhSample').count(), 1);
  const needs = await desk.innerText('#cmhNeeds');
  assert.match(needs, /asked a question in January group \(Sample\)/);
  assert.match(needs, /swap Thursday/);
  assert.match(needs, /Welcome \w+ to January group/);
  assert.match(needs, /gone quiet on January reset/);
  const week = await desk.innerText('#cmhWeek');
  assert.match(week, /in your chats/);
  assert.match(week, /Nobody is ranked/);
  const gs = await desk.innerText('#cmhGroups');
  assert.match(gs, /January group \(Sample\)/);
  assert.match(gs, /took part this week/);
  assert.match(gs, /Challenge/);
  assert.doesNotMatch(needs + gs, /Byrne|Walsh|@/); // chosen first names only
  await shot(desk, 'cmy-home-1440-light');
});
await step('Welcome opens the chat with the words started, and nothing is sent', async () => {
  const name = await desk.getAttribute('#cmhNeeds [data-act="cmhWelcome"]', 'data-name');
  await desk.click('#cmhNeeds [data-act="cmhWelcome"]');
  await desk.waitForSelector('#gcT');
  await settle(desk, 200);
  assert.equal(await desk.inputValue('#gcT'), `Welcome, ${name}! `);
  assert.equal(await desk.evaluate(() => document.activeElement && document.activeElement.id), 'gcT');
  assert.equal(await desk.getAttribute('.cmy-seg [data-to="groups"]', 'aria-pressed'), 'true');
  await desk.click('[data-act="gcSend"]');
  await settle(desk, 200);
  assert.match(await desk.innerText('body'), /A sample group: nothing is sent/);
  await desk.fill('#gcT', ''); // a draft the coach empties is not put back
});
await step('Reply opens the chat with the composer ready, and the bar stays on every page', async () => {
  await open(desk);
  const who = await desk.getAttribute('#cmhNeeds [data-act="cmhReply"]', 'data-name');
  await desk.click('#cmhNeeds [data-act="cmhReply"]');
  await desk.waitForSelector('#gcT');
  assert.equal(await desk.inputValue('#gcT'), `${who}, `);
  assert.equal(await desk.locator('#ahSetBtn').count(), 1);
  await desk.click('.cmy-seg [data-to="journeys"]');
  await settle(desk, 200);
  assert.equal(await desk.locator('#ahSetBtn').count(), 1);
  assert.equal(await desk.getAttribute('.cmy-seg [data-to="journeys"]', 'aria-pressed'), 'true');
});
await step('Got it puts the welcome away; How this works brings it back', async () => {
  await open(desk);
  await desk.click('#ahGot');
  await settle(desk, 200);
  assert.equal(await desk.locator('#ahWel').count(), 0);
  await desk.click('#ahHow');
  await desk.waitForSelector('#ahHowB');
  assert.match(await desk.innerText('#ahHowB'), /nothing in a group goes to Ember AI/);
  await act(desk, 'ahAgain', { a: 'community' });
  await desk.waitForSelector('#ahWel');
});
await step('Set up: three rows to get it working, none ticked by the sample, and where it connects', async () => {
  await desk.click('#ahSetBtn');
  await desk.waitForSelector('#ahSetup');
  for (const k of ['chat', 'people', 'pin', 'rhythm', 'journey', 'everyone'])
    assert.equal(await desk.locator('#ahR-' + k).count(), 1, k);
  assert.equal(await desk.locator('#ahSetup .ah-row.done').count(), 0);
  assert.match(await desk.innerText('#ahSetup'), /0 of 3 to get it working/);
  for (const k of ['clients', 'habits', 'library']) assert.equal(await desk.locator('#ahL-' + k).count(), 1, k);
  await shot(desk, 'cmy-setup-1440-light');
  await act(desk, 'closeAll');
  assert.deepEqual(desk.qaErrors, []);
});
await step('the sample chat has a poll and a live call; an answer shows the shares and is not kept', async () => {
  await act(desk, 'tab', { tab: 'groups' });
  await act(desk, 'grOpen', { id: 'sample' });
  await desk.waitForSelector('#gcBody .gc-poll');
  assert.match(await desk.innerText('#gcBody .gc-call'), /Live Q and A: your first month/);
  assert.match(await desk.innerText('#gcBody .gc-call'), /4 going/);
  assert.match(await desk.innerText('#gcBody .gc-poll'), /Saturday\s*50%/);
  assert.match(await desk.innerText('#gcBody .gc-poll'), /Nobody sees who chose what/);
  // the coach's composer offers both, and a poll's sheet checks its options before anything is posted
  assert.equal(await desk.locator('.gc-opts [data-act="gcCall"]').count(), 0); // a sample has no composer options
  await act(desk, 'gcPoll');
  await desk.waitForSelector('#gqPq');
  await desk.fill('#gqPq', 'Which day?');
  await desk.locator('.gq-po').first().fill('Saturday');
  await act(desk, 'gcPollGo');
  await settle(desk, 150);
  assert.equal(await desk.locator('#gqPq').count(), 1, 'one option is not a poll');
  await desk.locator('.gq-po').nth(1).fill('Sunday');
  await act(desk, 'gcPollGo');
  await settle(desk, 200);
  assert.equal(await desk.locator('#gqPq').count(), 0);
  await shot(desk, 'cmy-chat-ask-1440-light');
  await act(desk, 'closeAll');
  assert.deepEqual(desk.qaErrors, []);
});
await step('an answer on the sample: counts change, an answer is taken back, and nothing is kept', async () => {
  await act(desk, 'tab', { tab: 'groups' });
  await act(desk, 'grOpen', { id: 'sample' });
  await desk.waitForSelector('#gcBody .gc-poll');
  await act(desk, 'gcVote', { id: '80', c: '1' });
  await settle(desk, 150);
  assert.match(await desk.innerText('#gcBody .gc-poll'), /7 answers/);
  await act(desk, 'gcVote', { id: '80', c: '1' });
  await settle(desk, 150);
  assert.match(await desk.innerText('#gcBody .gc-poll'), /6 answers/);
  await act(desk, 'gcVote', { id: '81', c: '0' });
  await settle(desk, 150);
  assert.match(await desk.innerText('#gcBody .gc-call'), /5 going/);
  assert.deepEqual(desk.qaErrors, []);
});
await step('the command bar finds the Overview by its name', async () => {
  await desk.keyboard.press('Control+k');
  await settle(desk, 200);
  const box = desk.locator('#ckQ');
  if (await box.count()) {
    await box.fill('community overview');
    await settle(desk, 200);
    assert.match(await desk.innerText('#ckList'), /Community/);
  }
  await desk.keyboard.press('Escape');
});
await desk.context().close();

const dark = await coachPage(br, s.url, { width: 1280, theme: 'dark' });
await step('at 1280 in dark: two columns that fit', async () => {
  await open(dark);
  assert.equal(await wide(dark), 0);
  await shot(dark, 'cmy-home-1280-dark');
  assert.deepEqual(dark.qaErrors, []);
});
await dark.context().close();

for (const [width, theme] of [
  [390, 'light'],
  [390, 'dark'],
  [320, 'light'],
  [320, 'dark'],
]) {
  const ph = await coachPage(br, s.url, { width, height: 844, theme });
  await step(`on a phone at ${width} in ${theme}: More has the Overview, and the page fits`, async () => {
    await act(ph, 'tab', { tab: 'more' });
    await ph.waitForSelector('[data-tour="nav.cmyhome"]');
    await ph.click('[data-tour="nav.cmyhome"]');
    await ph.waitForSelector('#cmhPage');
    await settle(ph, 250);
    assert.equal(await wide(ph), 0);
    const r = await ph.evaluate(() => {
      const b = document.querySelector('#ahSetBtn').getBoundingClientRect();
      return b.right;
    });
    assert.ok(r <= width, 'Set up is on the screen');
    await shot(ph, `cmy-home-${width}-${theme}`);
    await ph.click('#ahSetBtn');
    await ph.waitForSelector('#ahSetup');
    await settle(ph, 400);
    assert.equal(await wide(ph), 0);
    await shot(ph, `cmy-setup-${width}-${theme}`);
    assert.deepEqual(ph.qaErrors, []);
  });
  await ph.context().close();
}

await br.close();
s.stop();
for (const r of results) console.log(r.join(' '));
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length} steps, ${bad ? bad + ' failing' : 'all passing'}`);
process.exit(bad ? 1 : 0);
