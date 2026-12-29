// The researched Sales set in a real browser, with the stand-in for the server the Sales tests use: how long
// someone new has waited in working time, time to first reply on the report, targets read from Coach Command,
// and what follows in the same wave. The plain rules are in salesreport.test.mjs and salescalls.test.mjs and
// the database's own in supabase/tests/sales-next.sql.
//   node web/test/browser/salesnext.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { serve, browser, coachPage, act, settle } from '../qa/boot.mjs';

// this file holds the older Sales to what it does, for as long as ?try=off goes back to it
process.env.EMBER_OLDER_SALES = '1';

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
// every hour of every day is working time here, so the test reads the same on a Sunday night
const ALWAYS = { mins: 60, days: [0, 1, 2, 3, 4, 5, 6], from: '00:00', to: '23:59' };
const world = (more = {}) => ({
  settings: { cur: 'EUR', reply: ALWAYS },
  leads: [
    lead('a', 'Aoife', 'ig', 'working'),
    lead('b', 'Brian', 'ig', 'working'),
    lead('c', 'Ciara', 'ref', 'working'),
    lead('d', 'Dara', 'ref', 'working'),
    lead('e', 'Eoin', 'ref', 'working', { firstTouch: ago(28) }),
    lead('f', 'Fionn', 'ig', 'new', { at: ago(3.2), firstTouch: null }),
    lead('g', 'Grace', 'ig', 'new', { at: ago(0.2), firstTouch: null }),
  ],
  ...more,
});
const seed = o => ({ content: `window.__salesStand = ${JSON.stringify(o)};` });
const s = await serve(8823),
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
const open = async (pg, v = 'today') => {
  await act(pg, 'tab', { tab: 'biz' });
  await pg.waitForSelector('#slPage');
  await act(pg, 'slView', { v });
  await settle(pg, 250);
};

const desk = await coachPage(br, s.url, { width: 1440, init: seed(world()) });
await step('someone new says how long they have waited, oldest first, and turns amber past the hour', async () => {
  await open(desk, 'today');
  const rows = await desk.$$eval('#slToday [data-grp="fresh"] .sl-r', l =>
    l.map(r => [
      r.querySelector('b').textContent,
      r.querySelector('.sl-flag').textContent,
      r.querySelector('.sl-flag').className,
    ]),
  );
  assert.equal(rows.length, 2);
  assert.match(rows[0][0], /Fionn/);
  assert.match(rows[0][1], /New · waiting 3\sh/);
  assert.match(rows[0][2], /late/);
  assert.match(rows[1][1], /New · waiting 1[12]\smin/);
  assert.doesNotMatch(rows[1][2], /late/);
  await shot(desk, 'today-waiting-1440');
});
await step('the report says the usual time to a first reply, in working time', async () => {
  await open(desk, 'report');
  await desk.waitForSelector('#slrP');
  await desk.selectOption('#slrP', '12w');
  await desk.waitForSelector('#slrReply');
  assert.equal((await desk.innerText('#slrReply b')).trim(), '30 min');
  assert.match(await desk.innerText('#slrReply'), /The middle of 5 first replies/);
  assert.match(await desk.innerText('#slrReply'), /You aim for 1 h/);
  const rows = await desk.$$eval('#slrParts tbody tr', l => l.map(r => r.innerText.replace(/\s+/g, ' ').trim()));
  // by source there are fewer than five answered in each, so each is a count and never a time
  assert.match(rows.join('\n'), /Instagram .*2 answered/);
  assert.match(rows.join('\n'), /3 answered/);
});
await step('the owner sets what to aim for and the hours that count', async () => {
  await act(desk, 'slStages');
  await desk.waitForSelector('#slEdRm');
  await desk.selectOption('#slEdRm', '240');
  await desk.click('#slEdSave');
  await desk.waitForSelector('#slEd', { state: 'detached' });
  await open(desk, 'today');
  const cls = await desk.$eval('#slToday [data-grp="fresh"] .sl-r .sl-flag', el => el.className);
  assert.doesNotMatch(cls, /late/, 'three hours is inside four');
});
await step('a target set in Coach Command is read beside the figure, with its grade in words', async () => {
  await open(desk, 'report');
  await desk.waitForSelector('#slrTgLine');
  assert.match(await desk.innerText('#slrTgLine'), /Set a target in Coach Command/);
  assert.equal(await desk.locator('.slr-tg').count(), 0, 'no target, nothing drawn');
  await desk.click('#slrTgLine button');
  await desk.waitForSelector('#bkTgB [data-tg="leads"][data-per="m"]');
  await desk.fill('#bkTgB [data-tg="leads"][data-per="m"]', '4');
  await desk.click('[data-act="bkTargetsSave"]');
  await settle(desk, 400);
  await open(desk, 'report');
  await desk.selectOption('#slrP', 'tm');
  await desk.waitForSelector('#slrFunnel');
  const n = await desk.$eval('#slrFunnel .slr-step[data-k="leads"] b', el => Number(el.textContent));
  if (n) {
    await desk.waitForSelector('#slrFunnel .slr-tg[data-tg="leads"]');
    assert.match(await desk.innerText('#slrFunnel .slr-tg[data-tg="leads"]'), /Target 4/);
    assert.match(await desk.innerText('#slrFunnel .slr-tg[data-tg="leads"]'), /On target|Close|Behind/);
  }
  assert.match(await desk.innerText('#slrTgLine'), /Change targets/);
  await shot(desk, 'report-targets-1440');
  assert.deepEqual(desk.qaErrors, []);
});
await desk.context().close();

// ---- what keeps a follow-up moving: the next touch, messages with no reply, did they show ----
const day = n => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA');
const said = (dir, h) => ({ kind: 'talk', at: ago(h), body: { dir, t: dir === 'us' ? 'Hi, any thoughts?' : 'Hello' } });
const follow = (more = {}) => ({
  settings: {
    cur: 'EUR',
    reply: ALWAYS,
    calls: {
      tz: 'Europe/Dublin',
      week: { 1: [['09:00', '17:00']] },
      types: [{ id: 'intro', n: 'Intro call', mins: 30 }],
    },
  },
  leads: [
    lead('a', 'Aoife', 'ig', 'working', { phone: '+353871234567', _events: [said('them', 90), said('us', 80)] }),
    lead('b', 'Brian', 'ig', 'working', { _events: [said('them', 90), said('us', 80), said('us', 50)] }),
    lead('c', 'Ciara', 'ref', 'working', { _events: [said('us', 80), said('us', 50), said('us', 20)] }),
    lead('d', 'Dara', 'ref', 'booked', {
      phone: '+353871234568',
      _calls: [{ id: 'k1', type: 'intro', n: 'Intro call', at: ago(0.3) }],
    }),
    lead('e', 'Eoin', 'ref', 'booked', { _calls: [{ id: 'k2', type: 'intro', n: 'Intro call', at: ago(0.05) }] }),
    lead('f', 'Fionn', 'ig', 'working', { _tasks: [{ what: 'Message them', due: day(0) }] }),
  ],
  ...more,
});
const one = async (pg, id) => {
  await open(pg, 'today');
  await act(pg, 'slLeadOpen', { id });
  await pg.waitForSelector('#slOne[data-id="' + id + '"]');
  await pg.waitForSelector('#slTl, #slTimeline, .sl-tl', { timeout: 3000 }).catch(() => {});
  await settle(pg, 250);
};
const say = async (pg, words) => {
  await pg.fill('#slText', words);
  await pg.click('#slLogGo');
  await settle(pg, 400);
};
const flw = await coachPage(br, s.url, { width: 1440, init: seed(follow()) });
await step(
  'after a conversation is written down, the days to come back on are offered and none is chosen',
  async () => {
    await one(flw, 'a');
    assert.equal(await flw.locator('#slnNext').count(), 0, 'nothing is asked until something is logged');
    await say(flw, 'Sent her the details');
    await flw.waitForSelector('#slnNext');
    assert.match(await flw.innerText('#slnNext'), /When will you come back to Aoife\?/);
    assert.deepEqual(await flw.$$eval('#slnNext .sl-pick', l => l.map(b => b.textContent.trim())), [
      'Tomorrow',
      'In 3 days',
      'In a week',
      'Pick a day',
      'No follow-up',
    ]);
    assert.equal(await flw.locator('#slnNext .sl-pick[aria-pressed="true"]').count(), 0, 'nothing preselected');
    assert.equal(await flw.locator('#slNext .sl-task').count(), 0, 'and nothing set yet');
    await shot(flw, 'next-touch-1440');
    await flw.click('#slnNext [data-act="slnNextGo"][data-n="3"]');
    await flw.waitForSelector('#slNext .sl-task');
    assert.match(await flw.innerText('#slNext .sl-task'), /Last try|Follow up/);
    assert.equal(await flw.locator('#slnNext').count(), 0, 'the row goes once a day is chosen');
  },
);
await step('"No follow-up" is a choice, and a note asks nothing', async () => {
  await one(flw, 'b');
  await flw.click('[data-act="slCompTab"][data-k="note"]');
  await say(flw, 'Prefers mornings');
  assert.equal(await flw.locator('#slnNext').count(), 0, 'a note is not a conversation');
  await flw.click('[data-act="slCompTab"][data-k="talk"]');
  await say(flw, 'Asked again');
  await flw.waitForSelector('#slnNext');
  await flw.click('#slnNext [data-said="1"]');
  await settle(flw, 200);
  assert.equal(await flw.locator('#slnNext').count(), 0);
  assert.equal(await flw.locator('#slNext .sl-task').count(), 0, 'nothing was set');
});
await step('a follow-up that was due is ticked off by choosing the next day, and the row says so first', async () => {
  await one(flw, 'f');
  await say(flw, 'Messaged about the plan');
  await flw.waitForSelector('#slnNextDue');
  assert.match(await flw.innerText('#slnNextDue'), /also ticks off “Message them”/);
  await flw.click('#slnNext [data-act="slnNextGo"][data-n="7"]');
  await settle(flw, 500);
  const tasks = await flw.$$eval('#slNext .sl-task b', l => l.map(b => b.textContent));
  assert.deepEqual(tasks, ['Follow up']);
});
await flw.context().close();

const lad = await coachPage(br, s.url, { width: 1440, init: seed(follow()) });
await step('two messages with no reply: the next is the last try, with the closing words to copy', async () => {
  await one(lad, 'b');
  await lad.waitForSelector('#slnLadder[data-step="last"]');
  assert.match(await lad.innerText('#slnLadder'), /2 messages with no reply/);
  await lad.click('#slnLadder [data-act="slnLast"]');
  await settle(lad, 300);
  assert.match(await lad.inputValue('#slText'), /^Hi Brian, I have not heard back/);
  assert.equal(await lad.$eval('#slOne', el => el.dataset.id), 'b', 'nobody was moved');
  await one(lad, 'a');
  assert.equal(await lad.locator('#slnLadder').count(), 0, 'one message: nothing said yet');
});
await step(
  'three with no reply: Not now or Lost are offered, "Went quiet" is already picked, and nothing moves without a press',
  async () => {
    await one(lad, 'c');
    await lad.waitForSelector('#slnLadder[data-step="done"]');
    assert.match(await lad.innerText('#slnLadder'), /No reply after 3 messages/);
    await shot(lad, 'ladder-done-1440');
    await lad.click('#slnLadder [data-act="slnQuiet"]');
    await lad.waitForSelector('#slWhy');
    assert.equal(await lad.$eval('#slWhy [aria-pressed="true"]', b => b.dataset.k), 'quiet');
    assert.match(
      await lad.innerText('#slOneStage'),
      /Talking|talk/i,
      'still where they were until the sheet is pressed',
    );
    await lad.click('#slLostGo');
    await settle(lad, 500);
    await one(lad, 'c');
    assert.match(await lad.innerText('#slOneStage'), /Lost/i);
    assert.equal(await lad.locator('#slnLadder').count(), 0, 'someone lost is not on the ladder');
  },
);
await step('"Keep going" puts the line away until another message goes unanswered', async () => {
  const pg = await coachPage(br, s.url, { width: 1440, init: seed(follow()) });
  await one(pg, 'c');
  await pg.click('#slnLadder [data-act="slnKeep"]');
  await settle(pg, 200);
  assert.equal(await pg.locator('#slnLadder').count(), 0);
  await say(pg, 'One more try');
  await pg.waitForSelector('#slnLadder[data-step="done"]');
  assert.match(await pg.innerText('#slnLadder'), /after 4 messages/);
  assert.deepEqual(pg.qaErrors, []);
  await pg.context().close();
});
await lad.context().close();

for (const [w, dark] of [
  [1440, false],
  [390, true],
  [320, false],
]) {
  const pg = await coachPage(br, s.url, { width: w, dark, init: seed(follow()) });
  await step(`did they show (${w}): asked ten minutes in, not three; no show gives the words to send`, async () => {
    await open(pg, 'today');
    await pg.waitForSelector('#slnShow');
    const rows = await pg.$$eval('#slnShow .sln-show-r', l => l.map(r => r.innerText.replace(/\s+/g, ' ')));
    assert.equal(rows.length, 1, 'Eoin’s call began three minutes ago');
    assert.match(rows[0], /Dara .*Intro call.*Showed.*No show.*Running late/);
    assert.ok(
      !(await pg.locator('#slcToday').count()) || !/Dara/.test(await pg.innerText('#slcToday')),
      'the Calls card does not ask about the same call again',
    );
    assert.ok(
      await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'nothing runs off the side',
    );
    await shot(pg, `did-they-show-${w}${dark ? '-dark' : ''}`);
    if (w === 390) {
      await pg.click('#slnShow [data-act="slnLate"]');
      await settle(pg, 250);
      assert.equal(await pg.locator('#slnShow').count(), 0, 'running late: asked again in ten minutes');
      return;
    }
    await pg.click('#slnShow [data-act="slnNoShow"]');
    await pg.waitForSelector('#slnRbWords');
    assert.match(await pg.innerText('#slnRbWords'), /^Hi Dara, sorry we missed each other/);
    assert.doesNotMatch(await pg.innerText('#slnRbWords'), /lead\.html/, 'the booking page is not open, so no link');
    assert.match(await pg.innerText('#slnRb'), /Ember tells them nothing/);
    await shot(pg, `book-again-${w}`);
    await act(pg, 'close');
    await settle(pg, 300);
    assert.equal(await pg.locator('#slnShow').count(), 0);
    assert.deepEqual(pg.qaErrors, []);
  });
  await pg.context().close();
}
{
  const pg = await coachPage(br, s.url, {
    width: 1440,
    init: seed(follow({ live: true, slug: 'dara', settings: { ...follow().settings, pub: { on: true } } })),
  });
  await step('with the booking page open, the words after a no show carry the link to book again', async () => {
    await open(pg, 'today');
    await pg.click('#slnShow [data-act="slnNoShow"]');
    await pg.waitForFunction(() =>
      /lead\.html\?b=dara&t=intro/.test((document.querySelector('#slnRbWords') || {}).textContent || ''),
    );
    await pg.click('#slnShow [data-act="slnShowed"]').catch(() => {});
  });
  await pg.context().close();
}

// ---- the booking window, booking emails, and Ember's own card ----
const setup = await coachPage(br, s.url, { width: 1440, init: seed(follow({ admin: true })) });
await step('a kind of call is booked from a short list of windows, and the figure saved stays among them', async () => {
  await open(setup, 'calls');
  await act(setup, 'slCallsEd', { tab: 'types' });
  await setup.waitForSelector('#slcTypes');
  const sel = p => `#slcTypes select[data-p="calls.types.0.${p}"]`;
  if (!(await setup.locator(sel('ahead')).count())) await setup.click('#slcTypes [data-act="slcTypeOpen"]');
  await setup.waitForSelector(sel('ahead'));
  assert.deepEqual(await setup.$$eval(sel('ahead') + ' option', l => l.map(o => o.textContent)), [
    '3 days',
    '7 days',
    '2 weeks',
    '3 weeks',
    '30 days',
  ]);
  assert.equal(await setup.inputValue(sel('ahead')), '21', 'what was saved before the list is kept');
  assert.deepEqual(await setup.$$eval(sel('notice') + ' option', l => l.map(o => o.textContent)), [
    '2 hours before',
    '12 hours before',
    '1 day before',
    '2 days before',
  ]);
  await setup.selectOption(sel('ahead'), '7');
  await setup.selectOption(sel('notice'), '2');
  await act(setup, 'slcTab', { t: 'pages' });
  await setup.waitForSelector('#slcMailNote');
  assert.match(await setup.innerText('#slcMailNote'), /Not sending yet/);
  assert.equal(await setup.getAttribute('[data-act="slcFlip"][data-p="calls.mail"]', 'aria-pressed'), 'true');
  await setup.click('[data-act="slcFlip"][data-p="calls.mail"]');
  await setup.click('#slcEdSave');
  await setup.waitForSelector('#slcEd', { state: 'detached' });
  const c = await setup.evaluate(async () => (await window.__salesStand.salesHome())[0].settings.calls);
  assert.equal(c.mail, false);
  assert.equal(c.types[0].ahead, 7);
  assert.equal(c.types[0].notice, 2);
});
await step('an Ember admin reads what the lead’s side waits on; it switches nothing', async () => {
  await act(setup, 'slnAdmin');
  await setup.waitForSelector('#slnAdmRows');
  const rows = await setup.$$eval('#slnAdmRows .sln-adm-r', l => l.map(r => [r.dataset.k, r.dataset.ok]));
  assert.deepEqual(rows, [
    ['consent', 'yes'],
    ['privacy', 'unknown'],
    ['pub', 'no'],
    ['email', 'no'],
    ['pages', 'no'],
  ]);
  assert.match(await setup.innerText('#slnAdm'), /version lead-1/);
  assert.equal(await setup.locator('#slnAdm button, #slnAdm input').count(), 0, 'nothing to press');
  await shot(setup, 'admin-lead-side-1440');
  assert.deepEqual(setup.qaErrors, []);
});
await setup.context().close();
{
  const pg = await coachPage(br, s.url, { width: 1440, init: seed(follow()) });
  await step('a coach who is not an Ember admin has no such card', async () => {
    await open(pg, 'today');
    await act(pg, 'slnAdmin');
    await settle(pg, 200);
    assert.equal(await pg.locator('#slnAdm').count(), 0);
  });
  await pg.context().close();
}

/* a coach working alone never meets team words: every Sales screen is read for them */
{
  const TEAM = /\b(setters?|closers?|pool|seats?|hand(ed)? (on|to)|your team|by person)\b/i;
  const walk = async pg => {
    let all = '';
    const take = async sel => {
      all += '\n' + (await pg.innerText(sel));
    };
    for (const v of ['today', 'board', 'list', 'calls', 'report']) {
      await open(pg, v);
      await take('#slPage');
    }
    await act(pg, 'slLeadOpen', { id: 'a' });
    await pg.waitForSelector('#slOne');
    await take('#slOne');
    await act(pg, 'slTask', { lead: 'a' });
    await pg.waitForSelector('.scrim .sheet');
    await take('.scrim .sheet');
    await act(pg, 'close');
    await open(pg, 'list');
    await act(pg, 'slStages');
    await pg.waitForSelector('.scrim .sheet');
    await take('.scrim .sheet');
    await act(pg, 'close');
    await act(pg, 'slAdd');
    await pg.waitForSelector('.scrim .sheet');
    await take('.scrim .sheet');
    await act(pg, 'close');
    const call = await pg.evaluate(async () => {
      const at = new Date(Math.ceil((Date.now() + 26 * 36e5) / 18e5) * 18e5).toISOString();
      return window.__salesStand.salesCallBook('a', { type: 'intro', at, any: true });
    });
    await act(pg, 'slCallOpen', { id: call });
    await pg.waitForSelector('#slxCall section');
    await take('#slxCall');
    await act(pg, 'close');
    all +=
      '\n' +
      (await pg.evaluate(() =>
        [...document.querySelectorAll('#slPage [placeholder], #slOne [placeholder]')]
          .map(e => e.getAttribute('placeholder'))
          .join('\n'),
      ));
    return all;
  };
  const solo = await coachPage(br, s.url, { width: 1440, init: seed(follow()) });
  await step('a coach working alone: no screen of Sales says setter, closer, whose, pool or seat', async () => {
    const all = await walk(solo);
    assert.ok(all.length > 2000, 'the screens were read');
    const hit = all.split('\n').filter(l => TEAM.test(l) || /^\s*Whose\s*$/.test(l));
    assert.deepEqual(hit, []);
    assert.deepEqual(solo.qaErrors, []);
  });
  await solo.context().close();
  const team = await coachPage(br, s.url, {
    width: 1440,
    init: seed(follow({ people: [{ id: 'u2', name: 'Sam Setter', setter: true, closer: false, status: 'active' }] })),
  });
  await step('once a setter has joined, the same screens have Whose and the setter column', async () => {
    const all = await walk(team);
    assert.match(all, /Whose/);
    assert.match(all, /Setter/);
  });
  await team.context().close();
}

/* a sale from yes to paid on one sheet; the coach's own payment link only where it is switched on */
{
  const OFFER = {
    id: 'twelve',
    n: '12 weeks of coaching',
    value: 1800,
    months: 3,
    inst: 1,
    pay: 'https://buy.stripe.com/test_abc123',
  };
  const won = (feats, width = 1440) =>
    coachPage(br, s.url, {
      width,
      init: {
        content:
          `window.__salesStand = ${JSON.stringify(
            world({
              settings: { cur: 'EUR', reply: ALWAYS, offers: [OFFER] },
              leads: [lead('w', 'Orla', 'ig', 'won', { value: 1800, _sale: { offer: OFFER.n, value: 1800 } })],
            }),
          )};` + (feats ? `localStorage.setItem('ember:features', ${JSON.stringify(JSON.stringify(feats))});` : ''),
      },
    });
  const sale = async pg => {
    await open(pg, 'list');
    await act(pg, 'slSaleOpen', { lead: 'w' });
    await pg.waitForSelector('#slxGetPaid');
  };
  const off = await won({ salesPayLink: false });
  await step('a sale says where it stands; the agreement is ticked; the rest is marked paid in one press', async () => {
    await sale(off);
    assert.equal(await off.innerText('#slxState'), 'Awaiting payment');
    assert.equal(await off.locator('#slxLink').count(), 0, 'no payment link until it is switched on');
    await off.click('#slxGetPaid [data-k="sent"]');
    await off.waitForSelector('#slxGetPaid [data-k="sent"][aria-pressed="true"]');
    assert.equal(await off.getAttribute('#slxGetPaid [data-k="signed"]', 'aria-pressed'), 'false');
    await off.click('#slxPaidAll');
    await off.waitForFunction(() => document.querySelector('#slxState').textContent === 'Paid');
    assert.match(await off.innerText('#slxSums'), /Collected\s*€1,800/);
    assert.equal(await off.locator('#slxPaidAll').count(), 0);
    await shot(off, 'sale-paid-1440');
    assert.deepEqual(off.qaErrors, []);
  });
  await off.context().close();
  const on = await won({ salesPayLink: true }, 390);
  await step('switched on: the offer’s own link is there to copy, with words that say no amount', async () => {
    await sale(on);
    assert.match(await on.innerText('#slxLink'), /buy\.stripe\.com\/test_abc123/);
    assert.match(await on.innerText('#slxGetPaid'), /Ember takes no payment/);
    assert.equal(await on.locator('#slxGetPaid a[href]').count(), 0, 'copied, never opened from here');
    assert.ok(await on.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await shot(on, 'sale-link-390');
    assert.deepEqual(on.qaErrors, []);
  });
  await on.context().close();
}

for (const w of [1440, 320]) {
  const pg = await coachPage(br, s.url, { width: w, init: seed(follow()) });
  await step(
    `a pasted chat (${w}) is offered as separate messages, theirs and yours, and nothing is split unasked`,
    async () => {
      await one(pg, 'a');
      await pg.fill('#slText', 'She asked about price. I said from January.');
      assert.equal(await pg.locator('#slSplit').count(), 0, 'plain words are one entry');
      await pg.fill(
        '#slText',
        '[15/12/2026, 14:03:11] Aoife Test: Hi, is the January group full?\n[15/12/2026, 14:10:02] Dara: Two places left.\n[15/12/2026, 14:12:00] Aoife Test: Put me down',
      );
      await pg.waitForSelector('#slSplit');
      assert.match(await pg.innerText('#slSplit'), /2 from Aoife, 1 from you/);
      assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      const before = await pg.evaluate(async () => (await window.__salesStand.salesLead('a')).events.length);
      await pg.click('#slSplitGo');
      await settle(pg, 600);
      const ev = await pg.evaluate(async () => (await window.__salesStand.salesLead('a')).events);
      assert.equal(ev.length - before >= 3, true);
      const talks = ev.filter(e => e.kind === 'talk' && e.body && e.body.paste).map(e => [e.body.dir, e.body.t]);
      assert.deepEqual(talks.slice().sort(), [
        ['them', 'Hi, is the January group full?'],
        ['them', 'Put me down'],
        ['us', 'Two places left.'],
      ]);
      assert.equal(await pg.inputValue('#slText'), '');
      await shot(pg, `chat-split-${w}`);
      assert.deepEqual(pg.qaErrors, []);
    },
  );
  await pg.context().close();
}

{
  // the hours must end after they start, so this day is over from a minute past midnight
  const over = { ...ALWAYS, to: '00:01' };
  // just after midnight "twelve minutes ago" is yesterday: keep these people inside today
  const dawn = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z').getTime();
  const ago = h => new Date(Math.max(dawn + (1 - h) * 1000, Date.now() - h * 36e5)).toISOString();
  const day = more =>
    world({
      settings: { cur: 'EUR', reply: over },
      leads: [
        lead('a', 'Aoife', 'ig', 'working', { at: ago(0.1), firstTouch: ago(0.05) }),
        lead('f', 'Fionn', 'ig', 'new', { at: ago(0.05), firstTouch: null }),
        lead('w', 'Orla', 'ig', 'won', {
          at: ago(0.2),
          firstTouch: ago(0.1),
          stageAt: ago(0.05),
          value: 900,
          _sale: { value: 900, pays: [{ on: new Date().toISOString().slice(0, 10), amount: 300 }] },
        }),
      ],
      ...more,
    });
  for (const w of [1440, 320]) {
    const pg = await coachPage(br, s.url, { width: w, init: seed(day()) });
    await step(`the end of the day (${w}): today in numbers, counted, once the working hours are over`, async () => {
      await open(pg, 'today');
      await pg.waitForSelector('#slnDay');
      const t = (await pg.innerText('#slnDay')).replace(/\s+/g, ' ');
      assert.match(t, /Today in numbers/);
      assert.match(t, /3 new leads/);
      assert.match(t, /2 of 3 answered/);
      assert.match(t, /1 said yes/);
      assert.match(t, /€300 collected Typed in/);
      assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await shot(pg, `day-end-${w}`);
      assert.deepEqual(pg.qaErrors, []);
    });
    await pg.context().close();
  }
  const early = await coachPage(br, s.url, {
    width: 1440,
    init: seed(day({ settings: { cur: 'EUR', reply: ALWAYS } })),
  });
  await step('before the working day ends there is no such card', async () => {
    await open(early, 'today');
    await settle(early, 500);
    assert.equal(await early.locator('#slnDay').count(), 0);
  });
  await early.context().close();
}

// ---------- the fit mark ----------
{
  const QS = [
    { id: 'when', q: 'When do you want to start?', k: 'pick', o: ['Now', 'Within a month', 'Later'] },
    { id: 'coach', q: 'Have you worked with a coach before?', k: 'yn' },
    { id: 'goal', q: 'What do you want to achieve?', k: 'long' },
  ];
  const fitWorld = () =>
    world({
      settings: { cur: 'EUR', reply: ALWAYS, qual: QS },
      leads: [
        lead('a', 'Aoife', 'ig', 'working', { qual: { when: 'Later' } }),
        lead('b', 'Brian', 'ig', 'working', { qual: { when: 'Now', coach: 'yes' } }),
        lead('c', 'Ciara', 'ref', 'working'),
      ],
    });
  for (const w of [1440, 320]) {
    const pg = await coachPage(br, s.url, { width: w, init: seed(fitWorld()) });
    await step(
      `the fit mark (${w}): the coach says what a good fit answers; a lead is marked by counting`,
      async () => {
        await one(pg, 'b');
        assert.equal(await pg.locator('#slFit:not([hidden])').count(), 0, 'no rules, no mark');
        await act(pg, 'closeAll', {}).catch(() => {});
        await open(pg, 'calls');
        await act(pg, 'slCallsEd', { tab: 'qs' });
        await pg.waitForSelector('#slcQs');
        assert.equal(await pg.locator('#slcQs [data-act="slcFitOn"]').count(), 2, 'a written answer cannot count');
        await pg.click('#slcFit0 [data-act="slcFitOn"]');
        await pg.click('#slcFit0 [data-act="slcFitOk"][data-v="Now"]');
        await pg.click('#slcFit1 [data-act="slcFitOn"]');
        await pg.click('#slcFit1 [data-act="slcFitOk"][data-v="yes"]');
        assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        await shot(pg, `fit-setup-${w}`);
        await pg.click('#slcEdSave');
        await settle(pg, 500);
        const st = await pg.evaluate(async () => (await window.__salesStand.salesHome())[0].settings);
        assert.deepEqual(st.fit, [
          { q: 'when', ok: ['Now'] },
          { q: 'coach', ok: ['yes'] },
        ]);
        assert.ok(
          st.qual.every(q => !('fit' in q)),
          'the questions a lead’s page is given carry nothing about fit',
        );
        await one(pg, 'b');
        await pg.waitForSelector('#slFit[data-k="strong"]');
        await pg.click('#slFit summary');
        const t = (await pg.innerText('#slFit')).replace(/\s+/g, ' ');
        assert.match(t, /Strong fit/);
        assert.match(t, /2 of 2/);
        assert.match(t, /Now: counts/);
        await shot(pg, `fit-lead-${w}`);
        // an answer changed is counted again at once
        await pg.selectOption('#slcQual select[data-q="coach"]', 'no');
        await pg.waitForSelector('#slFit[data-k="possible"]');
        await one(pg, 'a');
        await pg.waitForSelector('#slFit[data-k="unlikely"]');
        await one(pg, 'c');
        assert.equal(await pg.locator('#slFit:not([hidden])').count(), 0, 'no answer is not a poor fit');
        await act(pg, 'slHome', {});
        await open(pg, 'list');
        await act(pg, 'slSort', { k: 'fit' });
        await settle(pg, 250);
        const names = await pg.$$eval('#slList [data-lead]', l => l.map(x => x.dataset.lead));
        assert.deepEqual(names, ['b', 'a', 'c']);
        assert.deepEqual(pg.qaErrors, []);
      },
    );
    await pg.context().close();
  }
}

// ---------- what stood in the way, on the report ----------
{
  const whyWorld = () =>
    world({
      leads: [
        lead('a', 'Aoife', 'ig', 'showed', {
          _calls: [{ at: ago(5), outcome: 'showed', obj: ['price', 'timing'] }],
        }),
        lead('b', 'Brian', 'ig', 'showed', { _calls: [{ at: ago(6), outcome: 'showed', obj: ['price'] }] }),
        lead('c', 'Ciara', 'ref', 'lost', { lostWhy: 'price', stageAt: ago(4) }),
        lead('d', 'Dara', 'ref', 'lost', { lostWhy: 'quiet', stageAt: ago(3) }),
        lead('e', 'Eoin', 'ref', 'working'),
      ],
    });
  for (const w of [1440, 320]) {
    const pg = await coachPage(br, s.url, { width: w, init: seed(whyWorld()) });
    await step(
      `what stood in the way (${w}): objections and lost reasons counted, with notes that name nobody`,
      async () => {
        await open(pg, 'report');
        await pg.selectOption('#slrP', '12w');
        await pg.waitForSelector('#slrWhy');
        const obj = (await pg.innerText('#slrWhyObj')).replace(/\s+/g, ' ');
        assert.match(obj, /The price 2/);
        assert.match(obj, /Not the right time 1/);
        assert.ok(obj.indexOf('The price') < obj.indexOf('Not the right time'), 'most common first');
        assert.equal(await pg.locator('#slrWhyLost li').count(), 2);
        const all = await pg.innerText('#slrWhy');
        for (const n of ['Aoife', 'Brian', 'Ciara', 'Dara']) assert.ok(!all.includes(n), 'no name on the card');
        assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        await shot(pg, `why-${w}`);
        assert.deepEqual(pg.qaErrors, []);
      },
    );
    await pg.context().close();
  }
}

// ---------- referred by a client ----------
{
  const refWorld = () =>
    world({
      leads: [lead('a', 'Aoife', 'client', 'working'), lead('b', 'Brian', 'ig', 'working')],
    });
  for (const w of [1440, 390]) {
    const pg = await coachPage(br, s.url, { width: w, init: seed(refWorld()) });
    await step(
      `referred by a client (${w}): the coach says which client, and that client's notes count it`,
      async () => {
        // a client the coach keeps by hand: the Sample clients are never offered
        await act(pg, 'coAdd', { hand: '1' });
        await pg.waitForSelector('#caN');
        await pg.fill('#caN', 'Maeve Kelly');
        await act(pg, 'coAddGo', {});
        await settle(pg, 400);
        await act(pg, 'closeAll', {}).catch(() => {});
        await one(pg, 'b');
        await act(pg, 'slTab', { t: 'details' }).catch(() => {});
        assert.equal(await pg.locator('#slRefBy').count(), 0, 'only for someone who came from a client');
        await one(pg, 'a');
        if (!(await pg.locator('#slRefBy').count()))
          await pg.click('[data-act="slOneTab"][data-t="details"]').catch(() => {});
        await pg.waitForSelector('#slRefBy');
        const names = await pg.$$eval('#slRefBy option', l => l.map(o => o.textContent));
        assert.deepEqual(names, ['Not said', 'Maeve Kelly'], 'no Sample client, and not the coach');
        await pg.selectOption('#slRefBy', { label: 'Maeve Kelly' });
        await settle(pg, 300);
        assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        await shot(pg, `ref-lead-${w}`);
        const id = await pg.inputValue('#slRefBy');
        await act(pg, 'slHome', {});
        await act(pg, 'coClient', { id });
        await settle(pg, 500);
        await act(pg, 'ccTab', { t: 'notes' });
        await pg.waitForSelector('#cvRefs');
        assert.match(await pg.innerText('#cvRefs'), /Sent you 1 person/);
        assert.match(await pg.innerText('#cvRefs'), /Maeve is not told/);
        await shot(pg, `ref-client-${w}`);
        assert.deepEqual(pg.qaErrors, []);
      },
    );
    await pg.context().close();
  }
}

await br.close();
s.stop();
for (const r of results) console.log(r.join(' '));
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length} steps, ${bad ? bad + ' failing' : 'all passing'}`);
process.exit(bad ? 1 : 0);
