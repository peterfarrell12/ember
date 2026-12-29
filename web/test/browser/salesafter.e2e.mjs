// Sales round 2, after a win, in a real browser (08vz-salesafter.js, the rules in salesafter.js), with the in-memory
// stand-in for the server the Sales tests use: the track on a won lead's page, the board's Won column split into
// Paying, Invited and Coaching, anyone stuck after a yes on Today (with a package that says "Invite when paid"),
// Your packages with what a package starts, and the Library's packages now called Phases.
//   node web/test/browser/salesafter.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { serve, browser, coachPage, act, settle } from '../qa/boot.mjs';

// this file holds the older Sales to what it does, for as long as ?try=off goes back to it
process.env.EMBER_OLDER_SALES = '1';

const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const ago = d => new Date(Date.now() - d * 864e5).toISOString();
const world = {
  settings: {
    cur: 'EUR',
    offers: [{ id: 'twelve', n: 'Twelve weeks', value: 600, months: 3, inst: 1, dep: 0, inv: true }],
  },
  leads: [
    {
      id: 'lead-p',
      first: 'Pauline',
      last: 'Kerr',
      kind: 'won',
      stage: 'won',
      value: 600,
      stageAt: ago(1),
      _sale: {
        offer: 'Twelve weeks',
        plan: { inst: [{ id: 'i1', due: day(-1), amount: 600 }] },
        pays: [{ amount: 600, on: day(-1), ref: 'i1', how: 'bank' }],
      },
    },
    { id: 'lead-y', first: 'Ian', last: 'Byrne', kind: 'won', stage: 'won', stageAt: ago(5) },
    { id: 'lead-i', first: 'Orla', last: 'Nolan', kind: 'won', stage: 'won', stageAt: ago(9), code: 'ABCD1234' },
    {
      id: 'lead-c',
      first: 'Conor',
      last: 'Hayes',
      kind: 'won',
      stage: 'won',
      stageAt: ago(20),
      code: 'EFGH5678',
      link: 'k-c',
    },
  ],
};
const seed = o => ({ content: `window.__salesStand = ${JSON.stringify(o)};` });
const s = await serve(8826),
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
const errors = [];
const open = async (pg, v = 'today') => {
  await act(pg, 'tab', { tab: 'biz' });
  await pg.waitForSelector('#slPage');
  await act(pg, 'slView', { v });
  await settle(pg, 300);
};

const desk = await coachPage(br, s.url, { width: 1440, init: seed(world) });
desk.on('pageerror', e => errors.push(String(e)));

await step(
  'Today: stuck after a yes, a paid lead whose package says "Invite when paid" first in line, no amount',
  async () => {
    await open(desk);
    await desk.waitForSelector('#slStuck', { timeout: 8000 });
    const t = await desk.innerText('#slStuck');
    assert.match(t, /Stuck after a yes/);
    assert.match(t, /Invite Pauline/);
    assert.match(t, /Invite Ian/);
    assert.match(t, /Orla has not joined/);
    assert.doesNotMatch(t, /Conor/);
    assert.doesNotMatch(t, /€|600/);
    await shot(desk, 'salesafter-today-1440');
  },
);

await step("a won lead's page: the track from the yes to their first fortnight, the next step a button", async () => {
  await act(desk, 'slLeadOpen', { id: 'lead-y' });
  await desk.waitForSelector('#slTrack');
  const t = await desk.innerText('#slTrack');
  assert.match(t, /After the yes/);
  for (const w of ['Said yes', 'Invited', 'First fortnight']) assert.match(t, new RegExp(w));
  assert.equal(await desk.getAttribute('#slTrack .sla-s[data-k="yes"]', 'class'), 'sla-s done');
  assert.match(t, /Stuck/);
  // no sale yet: not paid, and the next step is the invitation, as the lead's next move says
  assert.doesNotMatch(await desk.getAttribute('#slTrack .sla-s[data-k="paid"]', 'class'), /done/);
  assert.match(await desk.getAttribute('#slTrack .sla-s[data-k="inv"]', 'class'), /now/);
  await shot(desk, 'salesafter-track-1440');
});

await step('the board: Won is Paying, Invited and Coaching, each person once', async () => {
  await act(desk, 'slHome');
  await open(desk, 'board');
  await desk.waitForSelector('[data-stage$=":pay"]');
  // Invited and Coaching fold to a strip on a computer, as Lost and Not now do: they wait on the client
  assert.match(await desk.getAttribute('[data-stage$=":inv"]', 'aria-label'), /Invited: 1/);
  await desk.click('[data-stage$=":inv"]');
  await desk.waitForSelector('.sl-col[data-stage$=":inv"]');
  const col = async k => desk.innerText(`[data-stage$=":${k}"]`);
  assert.match(await col('pay'), /Pauline/);
  assert.match(await col('pay'), /Ian/);
  assert.match(await col('inv'), /Orla/);
  assert.match(await desk.getAttribute('[data-stage$=":coach"]', 'aria-label'), /Coaching: 1/);
  await desk.click('[data-stage$=":coach"]');
  await desk.waitForSelector('.sl-col[data-stage$=":coach"]');
  assert.match(await col('coach'), /Conor/);
  assert.doesNotMatch(await col('pay'), /Orla|Conor/);
  // only Paying takes a dropped card (it is the Won stage); Invited and Coaching follow the invitation
  assert.equal(await desk.getAttribute('[data-stage$=":pay"]', 'data-sl-drop'), 'won');
  assert.equal(await desk.getAttribute('[data-stage$=":inv"]', 'data-sl-drop'), null);
  await shot(desk, 'salesafter-board-1440');
});

await step('the board at 1280: every column in view, the paid lead first in Stuck', async () => {
  const lap = await coachPage(br, s.url, { width: 1280, init: seed(world) });
  await open(lap, 'board');
  await lap.waitForSelector('#slBoard');
  assert.ok(
    await lap.evaluate(
      () => document.querySelector('#slBoard').scrollWidth <= document.querySelector('#slBoard').clientWidth + 1,
    ),
  );
  await open(lap);
  await lap.waitForSelector('#slStuck .sla-row');
  assert.equal(await lap.getAttribute('#slStuck .sla-row', 'data-lead'), 'lead-p');
  await lap.context().close();
});

await step('Your packages: the word, Invite when paid ticked, and what a package starts', async () => {
  await open(desk);
  await act(desk, 'slOffers');
  await desk.waitForSelector('#slxOff');
  const t = await desk.innerText('.sheet');
  assert.match(t, /Your packages/);
  assert.match(t, /Add a package/);
  assert.ok(await desk.isChecked('#slxOff input[data-k="inv"]'));
  assert.match(t, /Their invitation is ready for you to send once it is paid/);
  await shot(desk, 'salesafter-packages-1440');
  await act(desk, 'close');
});

const phone = await coachPage(br, s.url, { width: 320, init: seed(world), theme: 'dark' });
phone.on('pageerror', e => errors.push(String(e)));
await step('the phone at 320 in the dark: the track fits', async () => {
  await open(phone);
  await act(phone, 'slLeadOpen', { id: 'lead-p' });
  await phone.waitForSelector('#slTrack');
  const over = await phone.evaluate(
    () =>
      [...document.querySelectorAll('#slTrack *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length,
  );
  assert.equal(over, 0);
  await shot(phone, 'salesafter-track-320-dark');
});

await step('no page errors', async () => assert.deepEqual(errors, []));

await br.close();
s.stop();
for (const [k, n] of results) console.log(k, n);
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - bad} of ${results.length} passed`);
process.exit(bad ? 1 : 0);
