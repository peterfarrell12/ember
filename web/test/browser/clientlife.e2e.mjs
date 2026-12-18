// Where each client is (clientlife.js, 08va-life.js) and a break the coach sets (08va-break.js), in a real
// browser on the Sample clients: the tabs over the clients table with their counts, the Programme column no
// longer covered by the name beside it, a break set from a client's Set up (the header, the tab, no light, the
// To do as it ends), ended again, an archived client under Archived, and the phone's rows with their labels.
// Device-only mode, so invitations (which need an account) are left to `npm run qa:client`.
//   node web/test/browser/clientlife.e2e.mjs  (after a build)
import assert from 'node:assert/strict';
import { serve, browser, coachPage, act, settle } from '../qa/boot.mjs';

const s = await serve(8819),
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
const clients = async pg => {
  await act(pg, 'tab', { tab: 'clients' });
  await settle(pg, 500);
};
const tabs = pg =>
  pg.$$eval('#cdLife .lf-t:not([hidden])', a =>
    Object.fromEntries(a.map(e => [e.dataset.k, +e.querySelector('.tn').textContent])),
  );
const iso = d => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);

const desk = await coachPage(br, s.url, { width: 1440 });
await step('the tabs over the table: Everyone and Active with their counts, empty ones not drawn', async () => {
  await clients(desk);
  const t = await tabs(desk);
  assert.ok(t.all >= 5, 'everyone ' + t.all);
  assert.equal(t.active + (t.joining || 0), t.all);
  assert.equal(t.break, undefined, 'no break yet, so no tab for it');
  assert.equal(await desk.getAttribute('#cdLife [data-k="all"]', 'aria-selected'), 'true');
});
await step('the Programme column starts where its heading does: the name column does not cover it', async () => {
  const hit = await desk.evaluate(() => {
    const td = document.querySelectorAll('td.c-prog')[1],
      r = td.getBoundingClientRect();
    return document.elementFromPoint(r.left + 18, r.top + r.height / 2).closest('td') === td;
  });
  assert.equal(hit, true);
});
await step('a break from Set up: the dates say what happens, and the header says On a break', async () => {
  await act(desk, 'coClient', { id: 's0' });
  await settle(desk, 500);
  await desk.click('#chSetUp');
  await desk.click('.menu [data-act="brkOpen"]');
  await settle(desk, 300);
  await desk.fill('#brkTo', iso(9));
  await desk.dispatchEvent('#brkTo', 'input');
  await settle(desk, 200);
  const what = await desk.innerText('#brkWhat');
  assert.match(what, /10 days/);
  assert.match(what, /programme holds/);
  await desk.click('[data-act="brkWhy"][data-k="ill"]');
  assert.equal(await desk.getAttribute('[data-act="brkWhy"][data-k="ill"]', 'aria-pressed'), 'true');
  await desk.click('[data-act="brkGo"]');
  await settle(desk, 400);
  assert.match(await desk.innerText('#chHd'), /On a break/);
  assert.equal(await desk.locator('#chAttn').count(), 0, 'no reason drawn while on a break');
});
await step('the clients table: an On a break tab with one in it, and no light on that row', async () => {
  await act(desk, 'close').catch(() => {});
  await clients(desk);
  assert.equal((await tabs(desk)).break, 1);
  await desk.click('#cdLife [data-k="break"]');
  await settle(desk, 300);
  assert.equal(await desk.locator('#cdBody tr[data-act="coClient"]').count(), 1);
  assert.match(await desk.innerText('#cdLifeAbout'), /Check-ins wait/);
  const row = desk.locator('#cdBody tr[data-act="coClient"]').first();
  assert.match(await row.innerText(), /On a break/);
  assert.equal(await row.locator('.tl-pill, [data-light]').count(), 0);
});
await step('a break ending in two days is in the To do on Coach Command', async () => {
  await act(desk, 'brkOpen', { id: 's0' });
  await settle(desk, 300);
  await desk.fill('#brkFrom', iso(0));
  await desk.fill('#brkTo', iso(1));
  await desk.click('[data-act="brkGo"]');
  await settle(desk, 400);
  await act(desk, 'tab', { tab: 'home' });
  await settle(desk, 600);
  assert.match(await desk.innerText('#app'), /Break ends/);
});
await step('ending it today puts them back: the tab goes, the header no longer says it', async () => {
  await act(desk, 'brkOpen', { id: 's0' });
  await settle(desk, 300);
  await desk.click('[data-act="brkEnd"]');
  await settle(desk, 400);
  await clients(desk);
  // the tab stays only while it is the one chosen, with nobody in it
  assert.ok(!(await tabs(desk)).break);
  assert.doesNotMatch(await desk.innerText('#cdBody'), /On a break/);
});
await step('a break that cannot be: longer than 13 weeks is refused in words', async () => {
  await act(desk, 'brkOpen', { id: 's1' });
  await settle(desk, 300);
  await desk.fill('#brkTo', iso(120));
  await desk.dispatchEvent('#brkTo', 'input');
  await settle(desk, 200);
  assert.match(await desk.innerText('#brkErr'), /13 weeks/);
  await act(desk, 'close');
});
await step('an archived client is under Archived, and Everyone no longer counts them', async () => {
  await clients(desk);
  const before = (await tabs(desk)).all;
  await act(desk, 'coArchive', { id: 's2' });
  await settle(desk, 400);
  await clients(desk);
  const t = await tabs(desk);
  assert.equal(t.all, before - 1);
  assert.equal(t.archived, 1);
  await desk.click('#cdLife [data-k="archived"]');
  await settle(desk, 300);
  assert.equal(await desk.locator('#cdBody tr[data-act="coClient"]').count(), 1);
  await act(desk, 'coArchive', { id: 's2' });
});
await step('ready views: Waiting on you shows only those whose last message is theirs, with how long ago', async () => {
  await clients(desk);
  await desk.click('#cdLife [data-k="all"]');
  await settle(desk, 200);
  const chip = desk.locator('[data-act="cdReady"][data-k="you"]');
  const n = +(await chip.locator('.tn').textContent());
  assert.ok(n >= 1, 'waiting on you ' + n);
  await chip.click();
  await settle(desk, 300);
  assert.equal(await chip.getAttribute('aria-pressed'), 'true');
  assert.equal(await desk.locator('#cdBody tr[data-act="coClient"]').count(), n);
  assert.match(await desk.innerText('#cdBody .rv-w'), /^Wrote .+ ago$/);
  await chip.click();
  await settle(desk, 300);
  assert.equal(await chip.getAttribute('aria-pressed'), 'false');
});
await step('a quick look from a row: the panel, J to the next client, Esc to close, Open their page', async () => {
  await clients(desk);
  await desk.click('#cdBody tr[data-act="coClient"] [data-act="cdPeek"]');
  await settle(desk, 300);
  const first = await desk.innerText('#cdPeek .pv-h b');
  assert.ok(await desk.locator('#cdPeek #pkMsgs').count(), 'messages in the look');
  assert.equal(await desk.locator('#cdBody tr.pv-on').count(), 1);
  await desk.keyboard.press('j');
  await settle(desk, 200);
  assert.notEqual(await desk.innerText('#cdPeek .pv-h b'), first);
  await desk.keyboard.press('Escape');
  await settle(desk, 200);
  assert.equal(await desk.locator('#cdPeek').count(), 0);
  assert.equal(await desk.locator('#cdBody tr.pv-on').count(), 0);
  await desk.click('#cdBody tr[data-act="coClient"] [data-act="cdPeek"]');
  await settle(desk, 300);
  await desk.click('#cdPeek [data-to="coClient"]');
  await settle(desk, 500);
  assert.equal(await desk.locator('#cdPeek').count(), 0);
  assert.ok(await desk.locator('#chHd').count(), 'their page opened');
  await act(desk, 'close');
  // leaving Clients by any way puts the look away
  await clients(desk);
  await desk.click('#cdBody tr[data-act="coClient"] [data-act="cdPeek"]');
  await settle(desk, 300);
  await act(desk, 'tab', { tab: 'dash' });
  await settle(desk, 400);
  assert.equal(await desk.locator('#cdPeek').count(), 0, 'the look went with the page');
});
await step('the name cell keeps its words clear of the buttons, and the table fits its card', async () => {
  await clients(desk);
  const r = await desk.evaluate(() => {
    const row = [...document.querySelectorAll('#cdBody tr[data-act="coClient"]')].find(r =>
        r.querySelector('.cd-btns:not(:empty)'),
      ),
      who = row.querySelector('.cd-who').getBoundingClientRect(),
      btns = row.querySelector('.cd-btns').getBoundingClientRect(),
      t = document.querySelector('table.ctab'),
      wrap = t.parentElement;
    return { gap: btns.left - who.right, over: t.scrollWidth - wrap.clientWidth };
  });
  assert.ok(r.gap >= 0, 'words run under the buttons by ' + -r.gap);
});
await step('no errors on the computer', async () => assert.deepEqual(desk.qaErrors, []));

for (const [w, th] of [
  [390, 'light'],
  [320, 'dark'],
]) {
  const ph = await coachPage(br, s.url, { width: w, height: 760, theme: th });
  await step(`on a phone at ${w}: each row says what its figures are, and nothing runs off the side`, async () => {
    await ph.click('.tabs [data-tab="clients"]');
    await settle(ph, 500);
    const t = await ph.innerText('#cmList');
    assert.match(t, /of sessions/);
    assert.match(t, /to look at/);
    assert.equal(await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(ph.qaErrors, []);
  });
}

await br.close();
s.stop();
for (const r of results) console.log(r.join(' '));
if (results.some(r => r[0] === 'FAIL')) process.exit(1);
