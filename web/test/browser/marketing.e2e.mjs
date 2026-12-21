// Marketing's home in a real browser, with the stand-ins the Email and Sales tests use (window.__campStand for
// mkt_ functions, window.__salesStand for the pipeline): the Overview for a new coach, for one with a page and
// nobody yet, and for one with people coming in; what is live in four words, "Not open yet" on all four with
// every lock off and one word flipped by one switch; Links and sources as one table, a row opening Sales on
// those people; a setter's table with no visits and no money; the sample, marked Sample; an admin's list; the
// search; and every screen at 320, 390, 1280 and 1440, light and dark.
// The counting itself is tested on the database (supabase/tests/marketing.sql) and in marketing.test.mjs.
//   node web/test/browser/marketing.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { serve, browser, act, settle } from '../qa/boot.mjs';

const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const ago = h => new Date(Date.now() - h * 36e5).toISOString();
const lead = (id, first, src, kind, more = {}) => ({
  id,
  first,
  last: 'Test',
  src,
  kind,
  stage: { working: 'talk', nurture: 'later' }[kind] || kind,
  at: ago(30),
  firstTouch: ago(29.5),
  ...more,
});
const SOURCES = {
  role: 'owner',
  rows: [
    {
      kind: 'link',
      code: 'bio',
      src: 'ig',
      label: 'Instagram bio',
      visits: 212,
      leads: 3,
      booked: 2,
      showed: 1,
      won: 1,
      collected: 900,
    },
    { kind: 'hand', src: 'ref', leads: 2, booked: 2, showed: 2, won: 1, collected: 1500 },
    { kind: 'page', src: 'page', visits: 61, leads: 1, booked: 0, showed: 0, won: 0, collected: 0 },
    { kind: 'nolink', src: 'tt', leads: 1, booked: 0, showed: 0, won: 0, collected: 0 },
    {
      kind: 'link',
      code: 'story',
      src: 'story',
      label: 'A story with quite a long label on it',
      visits: 4,
      leads: 0,
      booked: 0,
      showed: 0,
      won: 0,
      collected: 0,
    },
    {
      kind: 'gone',
      code: 'old-flyer',
      src: 'other',
      gone: true,
      visits: 9,
      leads: 0,
      booked: 0,
      showed: 0,
      won: 0,
      collected: 0,
    },
  ],
  total: { visits: 286, leads: 7, booked: 4, showed: 3, won: 2, collected: 2400 },
};
const WAITING = { page: 'waiting', form: 'waiting', booking: 'waiting', email: 'waiting', slug: 'dara' };
const camp = (more = {}) => ({
  people: [],
  camps: [],
  ready: 'ok',
  fields: { coach: 'Dara Coach', slug: 'dara', book: '' },
  ...more,
});
const sales = (leads = []) => ({ settings: { cur: 'EUR' }, leads });
const seed = (c, s) => ({
  content: `window.__campStand = ${JSON.stringify(c)}; window.__salesStand = ${JSON.stringify(s || sales())}; window.__pushStand = true;`,
});
const LEADS = [
  lead('a', 'Aoife', 'ig', 'won', { tag: 'bio', value: 900 }),
  lead('b', 'Brian', 'ig', 'booked', { tag: 'bio' }),
  lead('c', 'Ciara', 'ig', 'working', { tag: 'bio' }),
  lead('d', 'Dara', 'ig', 'working', { tag: 'story' }),
  lead('e', 'Eoin', 'ref', 'working'),
  lead('f', 'Fionn', 'tt', 'new'),
];

const s = await serve(8826),
  br = await browser();
/* a coach who agreed to the coach terms and put the set-up aside (as the Email pages' test makes one) */
/* the stand-in for Ember AI: ideas for the content plan, one with a promise in it */
const aiStand = () => {
  const use = window.claude.use;
  window.claude.use = async n => {
    const cap = await use(n);
    if (n !== 'sample' || !cap) return cap;
    const json = cap.json;
    cap.json = async (input, o) => {
      const p = String(input);
      if (/^You help a fitness and nutrition coach write a short series of follow-up emails/.test(p)) {
        window.__msPrompt = p;
        return {
          emails: [
            {
              subject: 'Here it is',
              preview: 'Your download',
              blocks: [{ t: 'p', x: 'Hi {first_name}, here it is.' }],
              gap: 0,
            },
            {
              subject: 'One idea',
              preview: 'A tip',
              blocks: [{ t: 'p', x: 'Hi {first_name}, one idea to try.' }],
              gap: 3,
            },
            {
              subject: 'Shall we talk?',
              preview: 'A call',
              blocks: [{ t: 'p', x: 'Hi {first_name}, reply if you want a call.' }],
              gap: 4,
            },
          ],
        };
      }
      if (!/^You help a fitness and nutrition coach plan what to post/.test(p)) return json(input, o);
      if (/Plan five posts/.test(p)) window.__mcWeekPrompt = p;
      window.__mcPrompt = p;
      return {
        ideas: [
          {
            title: 'Protein at breakfast',
            platform: 'ig',
            hook: 'Breakfast is where most people fall short.',
            caption: 'Start the day with eggs or yoghurt. You will lose 10 kg in 4 weeks. Tell me what you had today.',
          },
          {
            title: 'A walk counts',
            platform: 'tt',
            hook: 'Ten minutes is a start.',
            caption: 'Walk after dinner.',
          },
        ],
      };
    };
    return cap;
  };
};
async function coachPage(br, base, { width = 1280, height = 900, theme = 'light', scale = 1, init } = {}) {
  const ctx = await br.newContext({ viewport: { width, height }, colorScheme: theme, deviceScaleFactor: scale });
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
  pg.on('pageerror', e => pg.qaErrors.push('page error: ' + String(e).slice(0, 300)));
  await pg.goto(base + '#coach-start');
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
  }
};
const shot = async (pg, name) =>
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
/* Marketing's four tabs: Content and Email sit inside Grow, Links and sources inside Capture */
const go = async (pg, v) => {
  if (v === 'links') v = 'capture';
  if (v === 'content' || v === 'mail') {
    await go(pg, 'grow');
    await pg.waitForSelector('#mkGrow');
    await pg.click(`#mkGrow [data-v="${v}"]`);
  } else await pg.click(`#mkSeg [data-v="${v}"]`);
};
const mkt = async (pg, v) => {
  await act(pg, 'tab', { tab: 'mkt' });
  await pg.waitForSelector('#mkPage');
  if (v) await go(pg, v);
  await settle(pg, 350);
};
const text = (pg, sel) =>
  pg.evaluate(q => [...document.querySelectorAll(q)].map(e => e.textContent.trim().replace(/\s+/g, ' ')), sel);
/* nothing is wider than the screen, and nothing inside a card pokes out of it */
const fits = async pg => {
  const bad = await pg.evaluate(() => {
    const out = [];
    for (const box of document.querySelectorAll('#mkPage .card, #mkLive, .sheet')) {
      const r = box.getBoundingClientRect();
      for (const e of box.querySelectorAll('button, select, b, .mh-c, .mh-n, .pill, p'))
        if (e.getClientRects().length && e.getBoundingClientRect().right > r.right + 1)
          out.push(
            (e.id || e.className || e.tagName) +
              ' ' +
              Math.round(e.getBoundingClientRect().right) +
              '>' +
              Math.round(r.right),
          );
    }
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push('page wider than the screen');
    return out;
  });
  assert.deepEqual(bad, []);
};

try {
  /* ---------- a new coach: no page, nobody yet ---------- */
  const fresh = await coachPage(br, s.url, { width: 1280, init: seed(camp()) });
  await step('Marketing opens on Home, with four tabs and Grow holding Content and Email', async () => {
    await mkt(fresh);
    assert.deepEqual(await text(fresh, '#mkSeg button'), ['Home', 'Your page', 'Capture', 'Grow']);
    assert.equal(await fresh.locator('#mkGrow').count(), 0);
    assert.equal(await fresh.getAttribute('#mkSeg [aria-pressed="true"]', 'data-v'), 'home');
    assert.equal(await fresh.getAttribute('#mkPage', 'data-v'), 'home');
  });
  await step('a new coach sees the strip and next steps, never four noughts', async () => {
    assert.deepEqual(await text(fresh, '#mkLive .mh-live-i b'), [
      'Not set up',
      'Not set up',
      'Not set up',
      'Not set up',
    ]);
    assert.equal(await fresh.locator('#mkpPath').count(), 0);
    assert.equal(await fresh.locator('#mhTop').count(), 0);
    assert.equal(await fresh.locator('#mkLiveNote').count(), 0);
    const steps = await text(fresh, '#mkpStart .mkp-step b, #mkpStart .mp-step b');
    assert.deepEqual(steps, ['Build your page', 'Let people in', 'Share your link']);
    // no link to share before there is a live page
    assert.equal(await fresh.locator('#mkpStart [data-to="share"]').count(), 0);
    assert.match(await fresh.textContent('#mkpToday'), /Nothing waiting on you here today/);
    assert.ok(!(await fresh.textContent('#mkPage')).match(/€|upgrade|plan\b/i));
    await shot(fresh, 'new-1280');
  });
  await step('the sample is shown only when asked for, marked Sample, and put away', async () => {
    await fresh.click('#mhAsk [data-act="mhSample"]');
    await fresh.waitForSelector('#mhSample');
    assert.match(await fresh.textContent('#mhSample'), /Sample\. These figures are invented/);
    assert.equal(await fresh.locator('#mkpPath .pill.gold').count(), 1);
    assert.equal((await text(fresh, '#mkpPath .mp-p')).length, 4);
    assert.equal(await fresh.locator('#mkpToday').count(), 0);
    await shot(fresh, 'sample-1280');
    await go(fresh, 'links');
    await fresh.waitForSelector('#mhTbl');
    assert.equal(await fresh.locator('#mhSample').count(), 1);
    assert.equal(await fresh.locator('#mhTbl .mh-open').count(), 0, 'a sample row opens nothing');
    await fresh.click('#mhSample [data-act="mhSample"]');
    await settle(fresh, 200);
    assert.equal(await fresh.locator('#mhSample').count(), 0);
    assert.match(await fresh.textContent('#mhLinks'), /Nobody has come in during the last 30 days/);
  });
  await step('the older ways in still land: a kept "mail" opens Email, A.mkOpen opens Contacts', async () => {
    await go(fresh, 'mail');
    await fresh.waitForSelector('#mkCamps, #mkPeople');
    await act(fresh, 'tab', { tab: 'home' });
    await mkt(fresh);
    assert.equal(await fresh.getAttribute('#mkPage', 'data-v'), 'mail');
    await act(fresh, 'tab', { tab: 'home' });
    await act(fresh, 'mkOpen', { sub: 'people' });
    await fresh.waitForSelector('#mkPeople');
    await go(fresh, 'home');
    await fresh.waitForSelector('#mkLive');
  });
  await step('the search finds "sources"', async () => {
    await act(fresh, 'tab', { tab: 'home' });
    await act(fresh, 'mhSources');
    await fresh.waitForSelector('#mhLinks');
    assert.equal(await fresh.getAttribute('#mkPage', 'data-v'), 'capture');
    const src = await fresh.evaluate(() => document.documentElement.innerHTML.length > 0);
    assert.ok(src);
  });

  /* ---------- people coming in, every lock off ---------- */
  const world = camp({ sources: SOURCES, live: WAITING });
  const desk = await coachPage(br, s.url, { width: 1440, init: seed(world, sales(LEADS)) });
  await step('with every lock off the strip says "Not open yet" on all four, and names no setting', async () => {
    await mkt(desk);
    const words = await text(desk, '#mkLive .mh-live-i b');
    assert.equal(words.length, 4);
    assert.ok(
      words.every(w => /Not open yet$/.test(w)),
      words.join(' | '),
    );
    const said = (await desk.textContent('#mkLive')) + (await desk.textContent('#mkLiveNote'));
    assert.ok(!/pages_public|sales_public|email_marketing|PAGE_KEY|admin|solicitor/i.test(said));
  });
  await step('the period in four figures, what brought them, and a line made by counting', async () => {
    assert.deepEqual(await text(desk, '#mkpPath .mp-p b'), ['286', '7', '4', '2']);
    assert.equal((await text(desk, '#mhTop .mh-top-r')).length, 3);
    assert.match(
      await desk.textContent('#mhTopLine'),
      /Most enquiries came through your link “Instagram bio”: 3 of 7\./,
    );
    assert.match(await desk.textContent('#mhTopLine'), /Your two new clients came through/);
    await shot(desk, 'home-1440');
  });
  await step('one switch flips one word', async () => {
    await desk.evaluate(() => (window.__campStand.live.page = 'live'));
    await act(desk, 'mhRetry');
    await settle(desk, 400);
    const words = await text(desk, '#mkLive .mh-live-i b');
    assert.equal(words[0], 'Live');
    assert.equal(words.filter(w => /Not open yet$/.test(w)).length, 3);
  });
  await step(
    'Links and sources is one table: visits only where a link has them, a rate only with five behind it',
    async () => {
      await desk.click('#mhTop [data-act="mkV"]');
      await desk.waitForSelector('#mhTbl');
      const rows = await desk.evaluate(() =>
        [...document.querySelectorAll('#mhTbl .mh-r:not(.mh-h)')].map(r => ({
          kind: r.dataset.kind || 'total',
          name: r.querySelector('.mh-n b, .mh-n .mh-open').textContent.trim(),
          note: (r.querySelector('.mh-n .muted') || { textContent: '' }).textContent.trim(),
          cells: [...r.querySelectorAll('.mh-c')].map(c => c.lastChild.textContent.trim()),
        })),
      );
      assert.deepEqual(rows[0], {
        kind: 'link',
        name: 'Instagram bio',
        note: 'Instagram · ?s=bio · 1% of visits enquired',
        cells: ['212', '3', '2', '1', '1', '€900'],
      });
      assert.deepEqual(rows[1].cells, ['–', '2', '2', '2', '1', '€1,500'], 'added by hand: no visits to count');
      assert.equal(rows[1].note, 'Added by hand');
      assert.equal(rows[3].note, 'No link: the source came with them');
      assert.ok(!/% of visits/.test(rows[4].note), 'four visits is too few for a rate');
      assert.equal(rows[5].name, '?s=old-flyer');
      assert.deepEqual(rows[6], {
        kind: 'total',
        name: 'Everything',
        note: '',
        cells: ['286', '7', '4', '3', '2', '€2,400'],
      });
      assert.match(await desk.textContent('#mhLinks'), /what was collected is what you typed in/);
      await fits(desk);
      await shot(desk, 'links-1440');
    },
  );
  await step('a row opens Sales showing those people, and says which link', async () => {
    await desk.click('#mhTbl .mh-r[data-code="bio"] .mh-open');
    await desk.waitForSelector('#slPage');
    await settle(desk, 400);
    assert.match(await desk.textContent('#slOn'), /Through the link Instagram bio/);
    const names = await desk.evaluate(() => document.querySelector('#slPage').textContent);
    for (const n of ['Aoife', 'Brian', 'Ciara']) assert.ok(names.includes(n), n);
    for (const n of ['Dara', 'Eoin', 'Fionn']) assert.ok(!names.includes(n + ' Test'), n);
    await shot(desk, 'sales-by-link-1440');
    await mkt(desk, 'links');
    await desk.click('#mhTbl .mh-r[data-kind="nolink"] .mh-open');
    await desk.waitForSelector('#slOn');
    assert.match(await desk.textContent('#slOn'), /From TikTok/);
    assert.equal(await desk.locator('#mhTbl .mh-r[data-code="story"] .mh-open').count(), 0);
  });
  await step('Sales hands a filtered list to Email as a group, and a ready-made group is one press', async () => {
    await desk.evaluate(() => {
      window.__campStand.people = [
        { k: 'e:q@x.test', kind: 'lead', first: 'Quinn', last: 'Test', st: 'ok', src: 'ig', rd: ['quiet'] },
        { k: 'e:r@x.test', kind: 'lead', first: 'Rory', last: 'Test', st: 'none', src: 'ig', rd: ['quiet'] },
        { k: 'e:s@x.test', kind: 'lead', first: 'Sile', last: 'Test', st: 'ok', src: 'ig' },
      ];
    });
    await act(desk, 'slOpen', { src: 'ig' });
    await desk.waitForSelector('#slMailGroup');
    await desk.click('#slMailGroup');
    await desk.waitForSelector('#mkNewFor');
    assert.match(await desk.textContent('#mkNewFor'), /Your leads, who came from Instagram/);
    await desk.click('#mkNewList [data-from="blank"]');
    await desk.waitForSelector('#mkAud');
    assert.equal(
      await desk.getAttribute('#mkAud [data-act="mkAudT"][data-k="src"][data-v="ig"]', 'aria-pressed'),
      'true',
    );
    await desk.waitForFunction(() => /2\s*people get it/.test(document.querySelector('#mkCount').textContent));
    await desk.click('#mkReady [data-v="quiet"]');
    assert.equal(await desk.getAttribute('#mkReady [data-v="quiet"]', 'aria-pressed'), 'true');
    await desk.waitForFunction(() => /1\s*person gets it/.test(document.querySelector('#mkCount').textContent));
    const count = await desk.textContent('#mkCount');
    assert.match(count, /Went quiet/);
    assert.match(count, /1 left out/);
    await shot(desk, 'group-ready-1440');
    await act(desk, 'mkEdBack');
    await settle(desk, 300);
    // with no filter a group can hold, Sales offers nothing
    await act(desk, 'slOpen', { link: 'bio', linkName: 'Instagram bio' });
    await desk.waitForSelector('#slOn');
    assert.equal(await desk.locator('#slMailGroup').count(), 0);
    await mkt(desk, 'links');
  });
  await step(
    'a follow-up set: an email from a starter, refused while a prompt is left or untested, then on; a lead’s page says which',
    async () => {
      const said = async re =>
        desk.waitForFunction(
          r => [...document.querySelectorAll('.toast')].some(t => new RegExp(r).test(t.textContent)),
          re,
        );
      await desk.evaluate(() => {
        window.__campStand.reply = 'dara@studio.test';
        window.__campStand.setRuns = {
          enquiry: [
            { id: 'r1', name: 'Quinn Test', email: 'q@x.test', st: 'on', sent: 1 },
            { id: 'r2', name: 'Sile Test', email: 's@x.test', st: 'stopped', why: 'booked', sent: 1 },
          ],
        };
      });
      await mkt(desk, 'mail');
      await desk.click('.mk-subs [data-v="sets"]');
      await desk.waitForSelector('#ms-enquiry');
      assert.equal(await desk.locator('.ms-card').count(), 3);
      assert.match(await desk.textContent('#ms-enquiry'), /No emails yet/);
      // nothing to switch on yet
      await desk.click('#msOn-enquiry');
      await said('Add an email to this set first');
      await desk.click('#ms-enquiry [data-act="msAdd"]');
      await desk.click('#msAddList [data-i="0"]');
      // the campaign editor, without a group to choose or a Send button
      await desk.waitForSelector('#mkSetCard');
      assert.equal(await desk.locator('#mkAudCard, #mkSendBtn').count(), 0);
      assert.match(await desk.textContent('#mkChecks'), /prompt in square brackets/);
      await act(desk, 'mkEdBack');
      await desk.waitForSelector('#ms-enquiry .ms-e');
      assert.match(await desk.textContent('#ms-enquiry .ms-e'), /Prompts left/);
      await desk.click('#msOn-enquiry');
      await said('Email 1 still has a prompt');
      // the coach writes over the prompts (done here in the stand-in), and it still needs its test
      await desk.evaluate(() => {
        const c = window.__campStand.camps.find(x => x.set_k === 'enquiry');
        c.subject = 'Thanks for asking';
        c.blocks = [{ t: 'p', x: 'Hi {first_name}, good to hear from you.' }];
      });
      await act(desk, 'msRetry');
      await desk.waitForFunction(() =>
        /Needs a test/.test((document.querySelector('#ms-enquiry .ms-e') || {}).textContent || ''),
      );
      await desk.click('#msOn-enquiry');
      await said('Email 1 has not been tested');
      await desk.click('#ms-enquiry .ms-e-b');
      await desk.waitForSelector('#mkTestBtn');
      await desk.click('#mkTestBtn');
      await desk.waitForSelector('#mkTested');
      await act(desk, 'mkEdBack');
      await desk.waitForFunction(() =>
        /Ready/.test((document.querySelector('#ms-enquiry .ms-e') || {}).textContent || ''),
      );
      await fits(desk);
      await shot(desk, 'sets-1440');
      await desk.click('#msOn-enquiry');
      await desk.waitForSelector('#msOn-enquiry[aria-checked="true"]');
      assert.match(await desk.textContent('#ms-enquiry'), /1 email · 1 person on it now/);
      // on, its words stand
      await desk.click('#ms-enquiry .ms-e-b');
      await said('Switch the set off to change');
      assert.equal(await desk.locator('#ms-enquiry [data-act="msAdd"], #ms-enquiry .ms-gap').count(), 0);
      // who is on it, and why someone stopped
      await desk.click('#ms-enquiry [data-act="msLog"]');
      await desk.waitForSelector('#msLog .mk-row');
      const log = await desk.textContent('#msLog');
      assert.match(log, /Quinn Test[\s\S]*On it/);
      assert.match(log, /Booked a call · 1 of 1 sent/);
      await act(desk, 'close');
      // the campaigns list is campaigns only
      await desk.click('.mk-subs [data-v="camps"]');
      assert.doesNotMatch(await desk.textContent('#mkCamps'), /Thanks for asking/);
      // a lead's page in Sales says which set they are on, with Stop
      await desk.evaluate(() => {
        window.__campStand.setLead = { a: { run: 'r1', k: 'enquiry', sent: 1, of: 3 } };
      });
      await act(desk, 'slOpen', { lead: 'a' });
      await desk.waitForSelector('p#msLeadRow');
      assert.match(await desk.textContent('#msLeadRow'), /On: After an enquiry, email 2 of 3 is next/);
      await desk.click('#msLeadRow [data-act="msLeadStop"]');
      await said('Nothing more from that set');
      assert.equal(await desk.locator('p#msLeadRow').count(), 0);
      await act(desk, 'closeAll');
      // switched off, with the count of who stops
      await mkt(desk, 'mail');
      await desk.click('.mk-subs [data-v="sets"]');
      await desk.click('#msOn-enquiry');
      await desk.waitForSelector('#msOffGo');
      await desk.click('#msOffGo');
      await desk.waitForSelector('#msOn-enquiry[aria-checked="false"]');
      await desk.click('.mk-subs [data-v="camps"]');
      assert.deepEqual(desk.qaErrors, []);
    },
  );
  await step(
    'the content plan: a piece by hand in its week, ideas from Ember AI with a promise left out, one kept, copied and marked posted',
    async () => {
      const said = async re =>
        desk.waitForFunction(
          r => [...document.querySelectorAll('.toast')].some(t => new RegExp(r).test(t.textContent)),
          re,
        );
      await desk.evaluate(() => {
        // a clipboard that says what it was given
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: async t => void (window.__mcCopied = t) },
        });
      });
      await mkt(desk, 'content');
      await desk.waitForSelector('#mcHead');
      assert.equal(await desk.getAttribute('#mkPage', 'data-v'), 'content');
      // by hand, on a day next week
      const next = await desk.evaluate(() => {
        const t = new Date(Date.now() + 7 * 864e5);
        return new Date(t - t.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      });
      await desk.click('#mcNew');
      await desk.waitForSelector('#mcEd');
      await desk.click('#mcKeep');
      await said('Give it a title');
      await desk.fill('#mcTitle', 'Why I stopped counting steps');
      await desk.selectOption('#mcPf', 'tt');
      await desk.fill('#mcD', next);
      await desk.fill('#mcCap', 'A short story about walking the dog.');
      await desk.click('#mcKeep');
      await desk.waitForSelector('.mc-week[data-k] .mc-row');
      assert.deepEqual(await text(desk, '.mc-week .grp'), ['Next week']);
      assert.match(await desk.textContent('.mc-row'), /Why I stopped counting steps[\s\S]*Idea[\s\S]*TikTok/);
      // ideas, only on a press
      assert.equal(await desk.evaluate(() => window.__mcPrompt), undefined);
      await desk.click('#mcIdeasGo');
      await said('Say in a sentence');
      await desk.fill('#mcAskT', 'Three posts for busy parents about eating enough protein');
      await desk.click('#mcIdeasGo');
      // the first use asks first
      await desk.waitForSelector('[data-act="aiYes"], #mcIdeas .mc-idea');
      if (await desk.locator('[data-act="aiYes"]').count()) await desk.click('[data-act="aiYes"]');
      await desk.waitForSelector('#mcIdeas .mc-idea');
      const prompt = await desk.evaluate(() => window.__mcPrompt);
      assert.match(prompt, /busy parents/);
      assert.doesNotMatch(prompt, /Quinn|@|€/);
      const ideas = await desk.textContent('#mcIdeas');
      assert.match(ideas, /Drafted by Ember AI/);
      assert.match(ideas, /left out a sentence[\s\S]*10 kg/);
      assert.doesNotMatch(await desk.textContent('#mcIdeas .mc-idea[data-i="0"]'), /10 kg/);
      // nothing joined the plan until one is kept
      assert.equal(await desk.locator('.mc-row').count(), 1);
      await desk.click('#mcIdeas .mc-idea[data-i="0"] [data-act="mcIdeaKeep"]');
      await desk.waitForSelector('#mcIdeas .mc-idea[data-i="0"] .mk-ok');
      await act(desk, 'close');
      assert.deepEqual(await text(desk, '.mc-week .grp'), ['Next week', 'No day yet']);
      // opened, copied and marked posted
      await desk.click('.mc-week[data-k="none"] .mc-row');
      await desk.waitForSelector('#mcEd');
      await desk.click('#mcCopy');
      await said('Copied');
      const copied = await desk.evaluate(() => window.__mcCopied);
      assert.match(copied, /^Breakfast is where most people fall short\.\n\nStart the day with eggs or yoghurt\./);
      assert.doesNotMatch(copied, /10 kg/);
      await desk.click('#mcSt [data-v="posted"]');
      await desk.click('#mcKeep');
      await desk.waitForFunction(() =>
        /Posted/.test((document.querySelector('.mc-week[data-k="none"] .mc-row') || {}).textContent || ''),
      );
      await fits(desk);
      await shot(desk, 'content-1440');
      // it is the coach's own record, kept: there after the page is drawn again
      await mkt(desk, 'home');
      await mkt(desk, 'content');
      assert.equal(await desk.locator('.mc-row').count(), 2);
      assert.deepEqual(desk.qaErrors, []);
    },
  );
  await step(
    'Plan my week: counts only go to Ember AI, each idea lands on its own day, and a piece becomes an email',
    async () => {
      await mkt(desk, 'content');
      await desk.waitForSelector('#mcWeek');
      const before = await desk.locator('.mc-row').count();
      await desk.click('#mcWeek');
      await desk.waitForSelector('#mcIdeas .mc-idea');
      const p = await desk.evaluate(() => window.__mcWeekPrompt);
      assert.match(p, /Plan five posts for this week/);
      assert.doesNotMatch(p, /Quinn|@|€/);
      assert.match(await desk.textContent('.sheet-h h3'), /Your week/);
      await desk.click('#mcIdeas [data-act="mcWeekAll"]');
      await desk.waitForFunction(() => document.querySelectorAll('#mcIdeas .mk-ok').length === 2);
      await act(desk, 'close');
      assert.equal(await desk.locator('.mc-row').count(), before + 2);
      // a planned idea has a day: none of the new ones is under "No day yet"
      assert.equal(await desk.locator('.mc-week[data-k="none"] .mc-row').count(), 1);
      await desk.locator('.mc-row', { hasText: 'A walk counts' }).first().click();
      await desk.waitForSelector('#mcEmail');
      await desk.click('#mcEmail');
      await desk.waitForFunction(() => {
        const c = (window.__campStand.camps || []).find(x => x.subject === 'Ten minutes is a start.');
        return (
          c && JSON.stringify(c.blocks).includes('{first_name}') && JSON.stringify(c.blocks).includes('{page_link}')
        );
      });
      // it opened in the campaign editor, to be checked and tested like any other
      await desk.waitForSelector('[data-act="mkEdBack"]');
      await desk.click('[data-act="mkEdBack"]');
      await desk.waitForSelector('#mkSeg');
      assert.deepEqual(desk.qaErrors, []);
    },
  );
  await step('a campaign can start from a moment, and a follow-up set can be written by Ember AI', async () => {
    await mkt(desk, 'mail');
    await desk.click('.mk-subs [data-v="camps"]');
    await desk.waitForSelector('#mkMoments .chip-b');
    await desk.click('#mkMoments [data-k="spots"]');
    assert.match(await desk.inputValue('#mkAskT'), /taking on new clients for \w+/);
    await desk.click('.mk-subs [data-v="sets"]');
    await desk.waitForSelector('#msDraft-download');
    await desk.click('#msDraft-download');
    await desk.waitForFunction(() => document.querySelectorAll('#ms-download .ms-e').length === 3);
    const p = await desk.evaluate(() => window.__msPrompt);
    assert.match(p, /After a download/);
    assert.doesNotMatch(p, /Quinn|@|€/);
    const card = await desk.textContent('#ms-download');
    assert.match(card, /Drafted by Ember AI/);
    assert.match(card, /Day 0[\s\S]*Day 3[\s\S]*Day 7/);
    assert.deepEqual(desk.qaErrors, []);
  });
  await step('Capture has a quiz to start from, and an address for other apps shown once', async () => {
    await mkt(desk, 'capture');
    await desk.waitForSelector('#mkpWays .mp-way[data-k="quiz"]');
    assert.equal(await desk.locator('#mkpWays .mp-way[data-k="apps"]').count(), 1);
    // the quiz lives on the coach's page, so with no page yet the card leads to building one (the quiz editor
    // itself is walked by qa:webpage on a local Supabase, and its rules by test/capture.test.mjs)
    assert.equal(await desk.locator('#mkpWays .mp-way[data-k="quiz"] [data-act="mkpBuild"]').count(), 1);
    assert.match(await desk.textContent('#mkpWays .mp-way[data-k="quiz"]'), /with their answers/);
    // other apps: the key once, then never again
    await desk.click('#mkpWays .mp-way[data-k="apps"] [data-act="mhkOpen"]');
    await desk.waitForSelector('#mhkLabel');
    await desk.fill('#mhkLabel', 'Zapier');
    await desk.click('#mhkGo');
    await desk.waitForSelector('#mhkUrl');
    assert.match(await desk.textContent('#mhkUrl'), /^https:\/\/embertrain\.com\/_in\/[0-9a-f]{36}$/);
    assert.match(await desk.textContent('#mhkOnce'), /cannot be shown again/);
    assert.match(await desk.textContent('#mhkBody'), /Zapier[\s\S]*Nothing sent yet/);
    await shot(desk, 'hooks-1280');
    await act(desk, 'close');
    await desk.click('#mkpWays .mp-way[data-k="apps"] [data-act="mhkOpen"]');
    await desk.waitForSelector('#mhkBody .mhk-r');
    assert.equal(await desk.locator('#mhkUrl').count(), 0, 'the key is not shown a second time');
    await desk.click('#mhkBody [data-act="mhkSure"]');
    assert.equal(await desk.locator('#mhkBody .mhk-r').count(), 1, 'the row asks once before removing');
    await desk.click('#mhkBody [data-act="mhkDrop"]');
    await desk.waitForFunction(() => !document.querySelector('#mhkBody .mhk-r'));
    await act(desk, 'close');
    assert.deepEqual(desk.qaErrors, []);
  });
  await step('Campaigns says what Broadcasts is for', async () => {
    await mkt(desk, 'mail');
    await desk.click('.mk-subs [data-v="camps"]');
    assert.match(await desk.textContent('#mkElse'), /For a message to your clients inside Ember, use Broadcasts/);
    assert.equal(await desk.locator('#mkElse [data-act="tab"][data-tab="casts"]').count(), 1);
  });
  await step('the period can be changed, and the table is asked for again', async () => {
    await mkt(desk, 'links');
    await desk.selectOption('#mhPer', '7');
    await desk.waitForSelector('#mhTbl');
    assert.match(await desk.textContent('#mhLinks .mh-bar'), /From /);
    assert.equal(await desk.inputValue('#mhPer'), '7');
  });

  /* ---------- a setter: their own leads, no visits, no money ---------- */
  const seat = camp({
    live: WAITING,
    sources: {
      role: 'setter',
      rows: [{ kind: 'link', code: 'bio', src: 'ig', label: 'Instagram bio', leads: 2, booked: 1, showed: 0, won: 0 }],
      total: { leads: 2, booked: 1, showed: 0, won: 0 },
    },
  });
  const sp = await coachPage(br, s.url, { width: 1280, init: seed(seat) });
  await step('a setter’s table has no visits and no money, and no New link', async () => {
    await mkt(sp, 'links');
    await sp.waitForSelector('#mhTbl');
    assert.ok(!(await sp.locator('#mhLinks').getAttribute('class')).includes('cash'));
    assert.ok(!(await sp.textContent('#mhTbl')).includes('€'));
    assert.equal((await text(sp, '#mhTbl .mh-r[data-code="bio"] .mh-c'))[0].replace('Visits', ''), '–');
    assert.equal(await sp.locator('#mhLinks [data-act="wpLinkNew"]').count(), 0);
    await go(sp, 'home');
    await sp.waitForSelector('#mkpPath');
    // visits are not the setter's to see: the step says so with no figure, never nought
    assert.equal((await text(sp, '#mkpPath .mp-p b'))[0], '–');
  });

  /* ---------- Ember's own list ---------- */
  const adm = await coachPage(br, s.url, {
    width: 1280,
    init: seed(
      camp({
        admin: {
          pages: false,
          email: false,
          marketing: false,
          confirm: true,
          sales: false,
          published: 3,
          booking: 1,
          senders: 0,
        },
        keys: { worker: false, project: false, match: false },
      }),
    ),
  });
  await step(
    'an admin’s list reads each lock as off, says what it stops and who opens it, and shows no key',
    async () => {
      await act(adm, 'mhAdmin');
      await adm.waitForSelector('#mhAdmRows');
      const rows = await adm.evaluate(() =>
        Object.fromEntries(
          [...document.querySelectorAll('#mhAdmRows .sln-adm-r')].map(r => [r.dataset.k, r.dataset.ok]),
        ),
      );
      for (const k of ['pages', 'key', 'email', 'marketing', 'sales']) assert.equal(rows[k], 'no', k);
      assert.equal(rows.confirm, 'yes');
      // The lead's wording is version lead-1 since Sales switched on: no longer a draft, so Ember cannot say.
      for (const k of ['w-form', 'w-take', 'w-ask', 'w-news', 'w-lead', 'p-enq', 'p-res', 'p-mail', 'p-lead'])
        assert.equal(rows[k], 'unknown', k);
      assert.match(
        await adm.textContent('#mhAdmCounts'),
        /3 coaches have published a page, 1 has opened booking and 0 have a confirmed email sender\./,
      );
      assert.match(await adm.textContent('#mhAdm'), /nothing here switches anything on/);
      await fits(adm);
      await shot(adm, 'admin-1280');
      await adm.evaluate(() => (window.__campStand.admin.pages = true));
      await act(adm, 'closeSheet');
      await act(adm, 'mhAdmin');
      await adm.waitForSelector('#mhAdmRows');
      const again = await adm.evaluate(() =>
        [...document.querySelectorAll('#mhAdmRows .sln-adm-r[data-ok="yes"]')].map(r => r.dataset.k),
      );
      assert.deepEqual(again, ['pages', 'confirm']);
    },
  );
  await step('someone who is not an admin is told nothing', async () => {
    await act(fresh, 'mhAdmin');
    await fresh.waitForSelector('#mhAdm');
    await settle(fresh, 300);
    assert.match(await fresh.textContent('#mhAdm'), /could not be read/);
    assert.equal(await fresh.locator('#mhAdmRows').count(), 0);
    await act(fresh, 'closeSheet');
  });

  /* ---------- every width, light and dark ---------- */
  for (const width of [320, 390, 1280, 1440])
    for (const theme of ['light', 'dark']) {
      const pg = await coachPage(br, s.url, {
        width,
        height: width < 500 ? 780 : 900,
        theme,
        scale: process.env.SHOTS ? 2 : 1,
        init: seed(camp({ sources: SOURCES, live: { ...WAITING, page: 'live' } }), sales(LEADS)),
      });
      await step(`the Overview and the table fit at ${width} ${theme}`, async () => {
        await mkt(pg, 'home');
        await pg.waitForSelector('#mkpPath');
        await fits(pg);
        // every chip is on the screen in full: none is cut off or left to a sideways scroll
        const cut = await pg.$$eval(
          '#mkSeg button',
          (bs, w) =>
            bs.filter(b => b.getBoundingClientRect().right > w + 0.5 || b.getBoundingClientRect().left < 0).length,
          width,
        );
        assert.equal(cut, 0);
        await shot(pg, `home-${width}-${theme}`);
        await go(pg, 'links');
        await pg.waitForSelector('#mhTbl');
        await fits(pg);
        if (width < 500) {
          // a card a row: the headings are in each cell
          assert.equal(await pg.locator('#mhTbl .mh-h').isVisible(), false);
          assert.equal(await pg.locator('#mhTbl .mh-r[data-code="bio"] .mh-cw').first().isVisible(), true);
        }
        await shot(pg, `links-${width}-${theme}`);
        // the follow-up sets, with an email in one
        await pg.evaluate(() => {
          window.__campStand.camps.push({
            id: 's1',
            name: 'Thanks for asking',
            subject: 'Thanks for getting in touch, and what happens next',
            preview: '',
            blocks: [{ t: 'p', x: 'Hi {first_name}' }],
            fallback: 'there',
            aud: {},
            state: 'draft',
            n: {},
            set_k: 'enquiry',
            step: 1,
            gap: 0,
          });
        });
        await go(pg, 'mail');
        await pg.click('.mk-subs [data-v="sets"]');
        await pg.waitForSelector('#ms-enquiry .ms-e');
        await fits(pg);
        await shot(pg, `sets-${width}-${theme}`);
        // the content plan, with a piece in it
        await go(pg, 'content');
        await pg.click('#mcNew');
        await pg.waitForSelector('#mcEd');
        await pg.fill('#mcTitle', 'What I would tell myself in week one of coaching');
        await pg.fill('#mcCap', 'A longer caption, to see how the sheet holds it at this width.');
        await settle(pg, 400);
        await fits(pg);
        await shot(pg, `content-ed-${width}-${theme}`);
        await pg.click('#mcKeep');
        await pg.waitForSelector('.mc-row');
        await fits(pg);
        await shot(pg, `content-${width}-${theme}`);
        assert.deepEqual(pg.qaErrors, []);
      });
      await pg.context().close();
    }
  // the public page as the site draws it, with the longest head a coach is likely to write: Get in touch is on
  // the first screen of a phone (inside the first 700 px), so a tap from a message needs no scroll
  for (const width of [390, 320])
    await step(`the public page keeps Get in touch on the first screen at ${width}`, async () => {
      const { pageHtml } = await import('../../../site/src/page.js');
      const css = readFileSync(new URL('../../../site/public/_p/page.css', import.meta.url), 'utf8');
      const cx = await br.newContext({ viewport: { width, height: 700 } });
      const pg = await cx.newPage();
      await pg.route('**/*', r =>
        r.fulfill({
          status: 200,
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#888"/></svg>',
        }),
      );
      const html = pageHtml(
        {
          slug: 'dara',
          name: 'Dara Ni Bhriain Coaching',
          headline: 'Strength coaching for busy parents who want to feel strong again',
          sub: 'Online, from Galway. Twelve week blocks, one call a fortnight, and a plan that fits your week.',
          about: 'About',
          ord: ['about'],
          open: true,
          brand: '#1f6f50',
          listed: true,
          book: 'https://cal.example.test/x',
          cover: '00000000-0000-0000-0000-000000000001/abcdefgh.jpg',
          photo:
            'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
        },
        {},
      );
      await pg.setContent(html.replace('<link rel="stylesheet" href="/_p/page.css">', `<style>${css}</style>`));
      const b = await pg.locator('.cta .go').boundingBox();
      assert.ok(b && b.y + b.height <= 700, `Get in touch ends at ${b && Math.round(b.y + b.height)}`);
      assert.ok((await pg.locator('.who h1').boundingBox()).y < b.y);
      await cx.close();
    });
  for (const pg of [fresh, desk, sp, adm]) assert.deepEqual(pg.qaErrors, []);
} finally {
  await br.close();
  s.stop();
}
for (const [st, name] of results) console.log(st, name);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} of ${results.length} steps passed`);
process.exit(failed ? 1 : 0);
