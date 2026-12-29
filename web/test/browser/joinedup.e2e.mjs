// Sales and Marketing joined up (round 3 of the simpler Sales and Marketing), in a real browser with their
// stand-ins: the calendar with follow-ups, posts and emails, its three filters and the hours people can book;
// Business under Clients in the side bar and under More; a post that needs the coach on Coach Command; Results by
// promotion; the older calendar untouched while both switches are off; and the calendar at every width and theme.
//   node web/test/browser/joinedup.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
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
const day9 = [['09:00', '17:00']];
const sales = (more = {}) => ({
  slug: 'dara',
  live: true,
  settings: {
    cur: 'EUR',
    calls: {
      tz: 'Europe/Dublin',
      week: { 0: day9, 1: day9, 2: day9, 3: day9, 4: day9, 5: day9, 6: day9 },
      off: [],
      types: [{ id: 'intro', n: 'Intro call', len: 30, on: true, pub: true }],
    },
    pub: { on: true },
  },
  leads: [
    {
      id: 'b',
      first: 'Brian',
      last: 'Walsh',
      kind: 'working',
      stage: 'talk',
      src: 'ref',
      at: new Date(Date.now() - 9 * 864e5).toISOString(),
      _tasks: [{ what: 'Send him the prices', due: iso(0) }],
    },
    {
      id: 'c',
      first: 'Ciara',
      last: 'Daly',
      kind: 'booked',
      stage: 'booked',
      src: 'ig',
      at: new Date(Date.now() - 9 * 864e5).toISOString(),
      _calls: [{ id: 'k2', at: new Date(Date.now() + 864e5).toISOString(), n: 'Intro call' }],
    },
  ],
  ...more,
});
const seed = (c, s, off = false) => ({
  content: `window.__campStand = ${JSON.stringify(c)}; window.__salesStand = ${JSON.stringify(s || sales())}; window.__pushStand = true; { const v = ${off ? "'0'" : "'1'"}; localStorage.setItem('ember:marketingNew', v); localStorage.setItem('ember:salesNew', v); }`,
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
        !/header\.top|chipBell|sb-|mq-row|cs-d|cal-wr/.test(x.selector || x.sel || x.message || ''),
    )
    .map(x => `${x.sev} ${x.rule}: ${x.msg || x.message} ${x.sel || ''}`);
};
const s = await serve(8847),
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

const cal = async p => {
  await act(p, 'tab', { tab: 'ccal' });
  await p.waitForSelector('#cclCal');
  await settle(p, 500);
};
const plan = async p => {
  await mkt(p);
  await p.click('#mqStart [data-k="places"]');
  await p.fill('#mqNg', '3');
  await p.click('#mqGo');
  if (await p.waitForSelector('[data-act="aiYes"]', { timeout: 3000 }).catch(() => null))
    await p.click('[data-act="aiYes"]');
  await p.waitForSelector('#mqOne');
  await settle(p, 400);
};
const areas = p =>
  p.$$eval('#cclDay .ccl-it', b => [...new Set(b.map(x => (x.className.match(/a-[csm]/) || [''])[0]))].sort());

let pg = await coachPage({ init: seed(camp(), sales()) });
await step('Business is under Clients in the side bar', async () => {
  assert.deepEqual(await pg.$$eval('.sb-grp', g => g.map(x => x.dataset.g)), [
    'clients',
    'business',
    'library',
    'community',
  ]);
});
await step('the calendar has a follow-up due today, by name, and the hours people can book', async () => {
  await cal(pg);
  assert.match(await text(pg, '#cclDay'), /Follow-ups 1 Brian Walsh Send him the prices/);
  assert.match(await text(pg, '#cclDay'), /People can book 09:00 to 17:00/);
  assert.equal(await pg.locator('#cclHours').count(), 1);
  assert.equal(await pg.locator('#cclStats, .cal-lg').count(), 0, 'one key, and the figures folded');
});
await step('Clients keeps the narrower choices it always had; Sales shows only Sales', async () => {
  assert.equal(await pg.locator('#cclOnly').count(), 0);
  await pg.click('[data-name="cclF"][data-val="c"]');
  assert.match(await text(pg, '#cclCal .cal-g'), /sessions/);
  assert.doesNotMatch(await text(pg, '#cclCal .cal-g'), /follow-up/);
  await pg.selectOption('#cclOnly', 'ck');
  await settle(pg, 200);
  assert.doesNotMatch(await text(pg, '#cclCal .cal-g'), /session/);
  await pg.selectOption('#cclOnly', 'all');
  await pg.click('[data-name="cclF"][data-val="s"]');
  assert.doesNotMatch(await text(pg, '#cclCal .cal-g'), /session|check-in/);
  assert.match(await text(pg, '#cclCal .cal-g'), /1 follow-up/);
  assert.match(await text(pg, '#cclCal .cal-g'), /1 sales call/);
  assert.deepEqual(await areas(pg), ['a-s']);
});
await step('a follow-up opens that lead in Sales', async () => {
  await pg.click('#cclDay .ccl-it:has-text("Brian")');
  await pg.waitForSelector('#slPage');
  assert.match(await text(pg, '#slPage'), /Send him the prices/);
});
await step('what a promotion plans is on the calendar, and Promote leads there', async () => {
  await plan(pg);
  await mkt(pg);
  if (await pg.locator('.mq-back').count()) await pg.click('.mq-back');
  await settle(pg, 300);
  await pg.click('#mqCal');
  await pg.waitForSelector('#cclCal');
  await settle(pg, 400);
  assert.equal(await pg.getAttribute('[data-name="cclF"][data-val="m"]', 'aria-pressed'), 'true');
  await act(pg, 'cclSel', { d: iso(4) });
  await settle(pg, 200);
  assert.match(await text(pg, '#cclDay'), /Going out 1 .*Not scheduled yet/);
  assert.deepEqual(await areas(pg), ['a-m']);
  await shot(pg, 'cal-marketing');
});
await step('a post is opened and moved from the calendar, and the calendar follows', async () => {
  const name = await text(pg, '#cclDay .ccl-it b');
  await pg.click('#cclDay .ccl-it');
  await pg.waitForSelector('#mqEd');
  await pg.fill('#mqD', iso(5));
  await pg.click('#mqKeep');
  await settle(pg, 500);
  await shut(pg);
  assert.doesNotMatch(await text(pg, '#cclDay'), new RegExp(name));
  await act(pg, 'cclSel', { d: iso(5) });
  await settle(pg, 200);
  assert.match(await text(pg, '#cclDay'), new RegExp(name));
});
await step('a post Ember could not send is on Coach Command, and opens', async () => {
  await settle(pg, 300);
  await pg.click('#cclDay .ccl-it:has-text("Instagram")');
  await pg.waitForSelector('#mqEd');
  await pg.fill('#mqD', iso(1));
  await pg.click('#mqSch');
  await settle(pg, 900);
  await shut(pg);
  await pg.evaluate(() => window.__campStand.posts.rows.forEach(r => ((r.state = 'failed'), (r.why = 'other'))));
  await pg.evaluate(
    () =>
      (Date.now = (
        n => () =>
          n() + 25e3
      )(Date.now)),
  );
  await mkt(pg);
  await settle(pg, 600);
  await act(pg, 'tab', { tab: 'home' });
  await settle(pg, 500);
  assert.match(await text(pg, '#coQueue'), /A post did not go out/);
  assert.match(await text(pg, '#coQueue'), /Brian Walsh/);
  await pg.click('#coQueue [data-act="mqOpen"]');
  await pg.waitForSelector('#mqEd');
  await shut(pg);
  assert.ok(await pg.locator('#coQueue').count(), 'still on Command');
  assert.match(await text(pg, '#cmGlance'), /Leads waiting/);
});
await step('Results says what each promotion brought, and its leads open', async () => {
  // the promotion's own link, as Marketing keeps it
  const code = await pg.evaluate(() =>
    JSON.stringify(localStorage).match(/link[^A-Za-z0-9]+([a-z0-9-]+)[^}]*goal|goal[^}]*link[^A-Za-z0-9]+([a-z0-9-]+)/),
  );
  const link = code && (code[1] || code[2]);
  assert.ok(link);
  await pg.evaluate(c => {
    window.__campStand.sources = {
      rows: [{ code: c, label: 'Places', leads: 5, booked: 3, showed: 2, won: 1 }],
      total: { visits: 0, leads: 5, booked: 3, showed: 2, won: 1 },
      role: 'owner',
    };
  }, link);
  await act(pg, 'slOpen', { view: 'report' });
  await pg.waitForSelector('#snResults');
  await settle(pg, 700);
  assert.match(await text(pg, '#snPromos'), /By promotion.*5 3 1/);
  await shot(pg, 'results');
});
assert.deepEqual(pg.qaErrors, []);
await pg.context().close();

await step('with both switches off the calendar and the side bar are as they were', async () => {
  pg = await coachPage({ init: seed(camp(), sales(), true) });
  assert.deepEqual(await pg.$$eval('.sb-grp', g => g.map(x => x.dataset.g)), [
    'clients',
    'library',
    'community',
    'business',
  ]);
  await cal(pg);
  assert.equal(
    await pg.$$eval('[data-name="cclF"]', b => b.map(x => x.textContent.trim()).join('|')),
    'Everything|Sessions|Check-ins|Calls|What you set',
  );
  assert.equal(await pg.locator('#cclKey, #cclHours, .a-c, .a-s').count(), 0);
  await pg.click('[data-name="cclF"][data-val="call"]');
  await act(pg, 'cclSel', { d: iso(1) });
  assert.match(await text(pg, '#cclDay'), /Ciara/);
  await pg.context().close();
});

const small = async ([width, theme]) =>
  step(`the calendar at ${width} in ${theme}: month or day, week, no sideways scroll`, async () => {
    const p = await coachPage({ width, height: width < 700 ? 800 : 900, theme, init: seed(camp(), sales()) });
    await plan(p);
    if (width < 700) {
      await act(p, 'tab', { tab: 'more' });
      await settle(p, 300);
      assert.equal(
        await p.$$eval('.cm-grp', g =>
          g
            .map(x => x.dataset.g)
            .slice(0, 2)
            .join(),
        ),
        'clients,business',
      );
    }
    for (const v of ['m', 'w']) {
      await cal(p);
      await p.click(`[data-name="cclV"][data-val="${v}"]`);
      await settle(p, 300);
      await shot(p, `cal-${v}-${width}-${theme}`);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(over <= 0, `${over} px too wide`);
      assert.deepEqual(await lintPage(p), []);
    }
    await p.context().close();
  });
await Promise.all([small([320, 'light']), small([1280, 'light'])]);
await Promise.all([small([390, 'dark']), small([1440, 'dark'])]);
await br.close();
s.stop();
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`${results.length - bad} of ${results.length} passed`);
process.exit(bad ? 1 : 0);
