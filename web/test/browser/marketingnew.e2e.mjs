// The simpler Marketing in a real browser (its switch on), with the stand-ins Marketing's own test uses: a coach
// with nothing yet, a promotion planned by a stand-in for Ember AI, one post checked and put on the clock, one
// copied, a story as a reminder, an email read and tested, the leads a promotion brought opened in Sales, the
// sample, going back to the older Marketing, and every screen at 320, 390, 1280 and 1440, light and dark.
// My page needs an account: test/qa/marketingnew.mjs walks it on a local Supabase.
//   node web/test/browser/marketingnew.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { serve, browser, act, settle } from '../qa/boot.mjs';
import { LINT } from '../qa/capture.mjs';

const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));
const iso = n => {
  const d = new Date(Date.now() + n * 864e5);
  return new Date(+d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
};
const LIVE = { page: 'live', form: 'live', booking: 'live', email: 'live', slug: 'dara' };
const camp = (more = {}) => ({
  people: [
    { key: 'l:1', kind: 'lead', name: 'Orla Dunne', email: 'orla@example.test', st: 'ok', tags: [], consents: [] },
  ],
  camps: [],
  ready: 'ok',
  fields: { coach: 'Dara Coach', slug: 'dara', book: '' },
  live: LIVE,
  posts: { offered: true, connected: true, live: ['ig'], rows: [] },
  ...more,
});
const sales = (leads = []) => ({ settings: { cur: 'EUR' }, leads });
const seed = (c, s) => ({
  content: `window.__campStand = ${JSON.stringify(c)}; window.__salesStand = ${JSON.stringify(s || sales())}; window.__pushStand = true; localStorage.setItem('ember:marketingNew', '1'); localStorage.setItem('ember:salesNew', '1');`,
});
/* the stand-in for Ember AI: a plan for a promotion, and one more post */
const aiStand = () => {
  const use = window.claude.use;
  window.claude.use = async n => {
    const cap = await use(n);
    if (n !== 'sample' || !cap) return cap;
    const json = cap.json;
    cap.json = async (input, o) => {
      const p = String(input);
      if (/one more post for/i.test(p) || /another way/.test(p))
        return { ideas: [{ title: 'Said again', platform: 'ig', hook: 'Said again.', caption: 'In other words.' }] };
      if (/promot/i.test(p) && /posts/i.test(p)) {
        window.__mqPrompt = p;
        return {
          posts: [
            {
              k: 'post',
              title: 'Three places for the new year',
              words: 'I have three places. Tell me what you want to change.',
            },
            { k: 'post', title: 'What the first week is like', words: 'A call, a plan and one small habit.' },
            { k: 'post', title: 'Drop two stone', words: 'You will lose 10 kg in 4 weeks.' },
            { k: 'story', title: 'Ask me anything', words: 'Questions about coaching?' },
          ],
          email: {
            subject: 'Three places',
            preview: 'For the new year',
            words: 'Hi {first_name}, I am opening three places.',
          },
        };
      }
      return json(input, o);
    };
    return cap;
  };
};
const lintPage = async p => {
  const r = await p.evaluate(LINT);
  return (r.findings || r.out || r || [])
    .filter(
      x =>
        x.sev !== 'P3' &&
        x.rule !== 'tap-small' &&
        !/header\.top|chipBell|sb-|mq-row/.test(x.selector || x.sel || x.message || ''),
    )
    .map(x => `${x.sev} ${x.rule}: ${x.msg || x.message} ${x.sel || ''}`);
};
const s = await serve(8841),
  br = await browser();
async function coachPage({ width = 1280, height = 900, theme = 'light', init } = {}) {
  const ctx = await br.newContext({ viewport: { width, height }, colorScheme: theme });
  ctx.setDefaultTimeout(8000);
  await ctx.addInitScript({ path: proto + 'mock.js' });
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
  });
  await ctx.addInitScript(aiStand);
  await ctx.addInitScript(init);
  const pg = await ctx.newPage();
  pg.qaErrors = [];
  pg.on('pageerror', e => pg.qaErrors.push(String(e).slice(0, 300)));
  await pg.goto(s.url + '#coach-start');
  await pg.waitForSelector('#csAcct');
  await pg.fill('#hcD', '03');
  await pg.fill('#hcM', '03');
  await pg.fill('#hcY', '1988');
  await pg.click('#csTerms');
  await pg.click('#csAcctGo');
  await pg.waitForSelector('#csRun');
  await pg.click('[data-act="coachSetupLater"]');
  await pg.waitForFunction(() => !document.querySelector('#csRun'));
  await pg.waitForSelector('#dhHead');
  await pg.waitForTimeout(2600);
  return pg;
}
const results = [];
const step = async (name, run) => {
  try {
    await run();
    results.push(['ok  ', name]);
    console.log('ok  ', name);
  } catch (e) {
    results.push([
      'FAIL',
      name +
        '\n      ' +
        String(e && e.message)
          .split('\n')
          .slice(0, 9)
          .join(' | '),
    ]);
    console.log(results[results.length - 1].join(' '));
    if (process.env.SHOTS && pg)
      await pg.screenshot({ path: `${process.env.SHOTS}/fail-${results.length}.png` }).catch(() => {});
  }
};
const shot = async (p, name) =>
  process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: !/sheet/.test(name) });
const mkt = async p => {
  await act(p, 'tab', { tab: 'mkt' });
  await p.waitForSelector('#mqTabs');
  await settle(p, 400);
};
const text = (p, sel) => p.$eval(sel, e => e.innerText.replace(/\s+/g, ' ').trim());
const shut = async p => {
  while (await p.$('.scrim')) {
    await act(p, 'close');
    await p.waitForTimeout(350);
  }
};

let pg = await coachPage({ init: seed(camp()) });
await step('it opens on Promote with two tabs, one thing to start, and no old tabs', async () => {
  await mkt(pg);
  assert.equal(await pg.$$eval('#mqTabs button', b => b.map(x => x.textContent.trim()).join('|')), 'Promote|My page');
  assert.equal(await pg.locator('#mkSeg').count(), 0);
  assert.match(await text(pg, '#mqStart'), /What do you want to fill/);
  assert.equal(await pg.locator('#mqFigs').count(), 0, 'nothing is drawn with nothing in it');
  await shot(pg, 'start');
});
await step('a promotion is planned: posts, a story, an email and a link, with the promise left out', async () => {
  await pg.click('#mqStart [data-k="places"]');
  await pg.fill('#mqNg', '3');
  await pg.fill('#mqNa', 'For people who sit at a desk');
  await shot(pg, 'sheet-new');
  await pg.click('#mqGo');
  await pg.click('[data-act="aiYes"]');
  await pg.waitForSelector('#mqOne');
  await settle(pg, 400);
  const t = await text(pg, '#mkPage');
  assert.match(t, /Three places for the new year/);
  assert.match(t, /Ask me anything/);
  assert.doesNotMatch(t, /10 kg/);
  assert.match(t, /0 of 3 ?places filled/);
  assert.match(await pg.evaluate(() => window.__mqPrompt), /desk/);
  assert.doesNotMatch(await pg.evaluate(() => window.__mqPrompt), /Orla/, 'no lead is ever sent to Ember AI');
  await shot(pg, 'one');
});
await step('a post is checked, given a day and scheduled; it is on the server with its words and picture', async () => {
  await pg.click('.mq-row:has-text("Three places for the new year") .mq-what');
  await pg.waitForSelector('#mqEd');
  await settle(pg, 300);
  await shot(pg, 'sheet-post');
  await pg.fill('#mqW', 'I have three places. Tell me what you want to change this year.');
  await pg.fill('#mqD', iso(3));
  await pg.fill('#mqTm', '18:30');
  await pg.click('#mqSch');
  await pg.waitForFunction(() => !document.querySelector('.scrim') || document.querySelector('#toast.on, .toast'));
  await settle(pg, 500);
  const put = await pg.evaluate(() => window.__campStand.posted || []);
  assert.equal(put.length, 1, 'one row went to the server');
  assert.match(put[0].words, /this year/);
  assert.deepEqual(put[0].to, ['ig']);
  assert.ok(put[0].pic, 'with a picture');
  await shut(pg);
  assert.match(await text(pg, '#mkPage'), /Scheduled/);
});
await step('stopping it takes it off the clock and keeps it on the plan', async () => {
  await pg.click('.mq-row[data-st="sched"] .mq-what');
  await pg.click('#mqStop');
  await settle(pg, 500);
  assert.equal(await pg.evaluate(() => window.__campStand.posts.rows.length), 0);
  await shut(pg);
  assert.equal(await pg.locator('.mq-row[data-st="sched"]').count(), 0);
});
await step('all of it goes on the clock in one press', async () => {
  const n = +(await text(pg, '#mqAllGo')).match(/\d+/)[0];
  assert.ok(n >= 2);
  await pg.click('#mqAllGo');
  await settle(pg, 1500);
  await shut(pg);
  assert.ok((await pg.evaluate(() => window.__campStand.posts.rows.length)) >= 2);
  // the email waits for a test of it, and says so; nothing else is left
  assert.equal(await pg.locator('.mq-row[data-st="draft"]').count(), 1);
  assert.equal((await pg.locator('.mq-row[data-st="draft"] [data-act="mqRead"]').count()) > 0, true);
});
const rows = () => pg.evaluate(() => window.__campStand.posts.rows.map(r => ({ id: r.id, words: r.words, at: r.at })));
const lose = on => pg.evaluate(v => (window.__campStand.posts.lost = v), on);
await step('a change to a post on the clock changes what goes out, and says so when it cannot', async () => {
  const had = await rows();
  await pg.click('.mq-row[data-st="sched"]:has-text("Three places for the new year") .mq-what');
  await pg.fill('#mqW', 'Two places left now.');
  await lose(true);
  await pg.click('#mqKeep');
  await settle(pg, 500);
  assert.ok(await pg.locator('#mqEd').count(), 'the sheet stays, with the words in it');
  assert.deepEqual(await rows(), had, 'the server still has the old one');
  await lose(false);
  await pg.click('#mqKeep');
  await settle(pg, 500);
  assert.ok((await rows()).some(r => /^Two places left now/.test(r.words)));
  assert.equal((await rows()).length, had.length);
});
await step('no day, and it comes off the clock instead of going out as it was', async () => {
  const had = (await rows()).length;
  await pg.click('.mq-row[data-st="sched"]:has-text("Three places for the new year") .mq-what');
  await pg.fill('#mqD', '');
  await pg.click('#mqKeep');
  await settle(pg, 500);
  assert.equal((await rows()).length, had - 1);
  await pg.click('.mq-row:has-text("Three places for the new year") .mq-what');
  await pg.fill('#mqD', iso(3));
  await pg.click('#mqSch');
  await settle(pg, 700);
  await shut(pg);
  assert.equal((await rows()).length, had);
});
await step('finishing with no connection stops nothing and finishes nothing', async () => {
  const had = (await rows()).length;
  await lose(true);
  await pg.click('#mqMenu');
  await pg.click('.menu [data-act="mqEnd"]');
  await settle(pg, 600);
  assert.equal((await rows()).length, had);
  assert.doesNotMatch(await text(pg, '#mqOne'), /Finished/);
  assert.match(await pg.evaluate(() => document.body.innerText), /could not be stopped/);
  await lose(false);
});
await step('the email opens to read, says who gets it, and cannot go before a test', async () => {
  await pg.click('.mq-row .btn[data-act="mqRead"]');
  await pg.waitForSelector('#mqMail');
  await settle(pg, 300);
  await shot(pg, 'sheet-mail');
  assert.match(await text(pg, '#mqMail'), /opening three places/);
  assert.ok(await pg.locator('#mqMailTest').count());
  await shut(pg);
});
await step('Promote lists what goes out next and what is being promoted, with figures over them', async () => {
  await pg.click('#mqBack');
  await pg.waitForSelector('#mqFigs');
  assert.match(await text(pg, '#mqFigs'), /planned for the next nine days/);
  assert.match(await text(pg, '#mqFigs'), /0 of 3 ?places filled/);
  assert.match(await text(pg, '#mqWhat'), /places/);
  assert.ok((await pg.$$('#mqNext .mq-row')).length <= 4);
  await shot(pg, 'promote');
});
await step('a post of its own, written by hand, lands on the plan', async () => {
  await pg.click('#mqAdd');
  await pg.click('.menu [data-act="mqOne1"][data-k="post"]:not([data-win])');
  await pg.waitForSelector('#mqEd');
  await pg.fill('#mqT', 'Why I never skip a warm-up');
  await pg.fill('#mqW', 'Five minutes is enough.');
  await pg.fill('#mqD', iso(1));
  await pg.click('#mqKeep');
  await settle(pg, 400);
  assert.match(await text(pg, '#mqNext'), /never skip a warm-up/);
});
await step('the tour walks it on the sample, in its own words, and puts the sample away', async () => {
  await act(pg, 'tuStart', { id: 'co-mkt', from: 'top' });
  const seen = [];
  for (let i = 0; i < 9 && (await pg.locator('#tour').count()); i++) {
    await pg.waitForTimeout(900);
    seen.push(await text(pg, '#tour'));
    const n = pg.locator('#tour [data-act="tuNext"]');
    if (!(await n.count())) break;
    await n.first().click();
  }
  const all = seen.join(' ');
  for (const w of ['What it brings', 'Going out next', 'What you are promoting', 'Help, whenever you want it'])
    assert.match(all, new RegExp(w));
  await act(pg, 'tuEnd').catch(() => {});
  await pg.keyboard.press('Escape');
  await settle(pg, 500);
  await shut(pg);
  await mkt(pg);
  assert.equal(await pg.locator('#mqSampleBar').count(), 0);
  assert.match(await text(pg, '#mqWhat'), /places/);
});
await step('no page error on the way', async () => assert.deepEqual(pg.qaErrors, []));
await pg.context().close();

/* a promotion that has brought people */
const lead = (id, first, kind) => ({
  id,
  first,
  last: 'Test',
  src: 'post',
  kind,
  stage: { working: 'talk' }[kind] || kind,
  tag: 'january-places',
  at: new Date(Date.now() - 1e8).toISOString(),
});
pg = await coachPage({
  init: seed(
    camp({
      posts: { offered: false, connected: false, live: [], rows: [] },
      sources: {
        role: 'owner',
        rows: [
          {
            kind: 'link',
            code: 'january-places',
            src: 'post',
            label: 'January places',
            visits: 40,
            leads: 2,
            booked: 1,
            showed: 1,
            won: 1,
          },
        ],
        total: { visits: 40, leads: 2, booked: 1, showed: 1, won: 1 },
      },
    }),
    sales([lead('a', 'Aoife', 'won'), lead('b', 'Brian', 'working'), { ...lead('c', 'Ciara', 'working'), tag: 'bio' }]),
  ),
});
await step('the sample is marked Sample, keeps nothing, and goes away', async () => {
  await mkt(pg);
  await act(pg, 'mqSample', { on: 1 });
  await settle(pg, 300);
  assert.match(await text(pg, '#mqSampleBar'), /Sample/);
  assert.match(await text(pg, '#mkPage'), /New year places/);
  await shot(pg, 'sample');
  await pg.click('#mqSampleBar [data-act="mqSample"]');
  await settle(pg, 300);
  assert.equal(await pg.locator('#mqSampleBar').count(), 0);
  assert.ok(await pg.locator('#mqStart').count(), 'nothing of the sample is kept');
});
await step('with nothing connected, a post is copied by hand and a reminder is offered', async () => {
  await pg.click('#mqAdd');
  await pg.click('.menu [data-act="mqOne1"][data-k="story"]');
  await pg.waitForSelector('#mqEd');
  assert.match(await text(pg, '#mqSch'), /Remind me/);
  await pg.fill('#mqW', 'Two places left');
  await pg.fill('#mqD', iso(1));
  await pg.click('#mqKeep');
  await settle(pg, 400);
  assert.equal(await pg.evaluate(() => (window.__campStand.posted || []).length), 0);
});
await step('the older Marketing is one press away and back again', async () => {
  await act(pg, 'mqTurn', {});
  await pg.waitForSelector('#mkSeg');
  assert.equal(await pg.locator('#mqTabs').count(), 0);
  await act(pg, 'mqTurn', { on: 1 });
  await pg.waitForSelector('#mqTabs');
});
await step('no page error on the way', async () => assert.deepEqual(pg.qaErrors, []));
await pg.context().close();

/* every width and theme, on the sample, whose screens are full */
const small = async ([width, theme]) => {
  await step(`Promote, one promotion and a post at ${width} px, ${theme}`, async () => {
    const pg = await coachPage({ width, height: width < 500 ? 780 : 900, theme, init: seed(camp()) });
    await mkt(pg);
    await act(pg, 'mqSample', { on: 1 });
    await settle(pg, 400);
    const look = async n => {
      await shot(pg, `${n}-${width}-${theme}`);
      const w = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(w <= 0, `${n} is ${w} px wider than the screen`);
      const bad = await lintPage(pg);
      assert.deepEqual(bad, [], n);
    };
    await look('promote');
    await pg.click('#mqWhat .mq-pm');
    await settle(pg, 300);
    await look('one');
    await pg.click('.mq-row .mq-what');
    await settle(pg, 400);
    await look('sheet-post');
    await pg.context().close();
  });
};
// two at a time: a phone and a computer
await Promise.all([small([320, 'light']), small([1280, 'light'])]);
await Promise.all([small([390, 'dark']), small([1440, 'dark'])]);
await br.close();
s.stop();
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`${results.length - bad} of ${results.length} passed`);
process.exit(bad ? 1 : 0);
