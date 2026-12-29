// What a client shares, both ends. Her cycle: tracked, shared at the first level and the second from its own
// screen, then not shared, when the coach's screens must draw nothing about a cycle at all. Then the areas:
// what the coach can see, Weight off and on, pausing and resuming, and where ending is offered (never confirmed).
// Runs last: it leaves every area shared, sharing resumed, the coaching going and the cycle tracked, not shared.
const two = n => String(n).padStart(2, '0');
const dayKey = back => {
  const d = new Date();
  d.setDate(d.getDate() - back);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
const linkNow = async ctx => (await ctx.admin.from('coach_links').select('*').eq('id', ctx.link.id)).data[0];
const CY_IDS =
  '#cyAbout, #cvCycle, #cySample, #cvCyNext, #cvCyNoEst, #cvCySym, #cvCyNote, #cyWtNote, #cyCk, #cyStall, .cy-pill, .cy-line';
const CY_WORDS = /\bcycle\b|menstru|\bperiod (day|start|expected|due)|their period|her period|\bflow\b/i;

/* every section of the client's page, as the coach has it: the cards in each (their ids or headings), anything
   that carries a cycle's id, and any words about a cycle */
/* every section of a client's page in turn: each of the seven tabs, and each section inside a tab that holds a few */
async function eachSection(ctx, a, fn) {
  const tabs = await a.$$eval('.ctabs [data-act="ccTab"]', els => els.map(e => e.dataset.t));
  for (const tab of tabs) {
    await a.click(`.ctabs [data-act="ccTab"][data-t="${tab}"]`);
    await ctx.settle(a, 400);
    const subs = await a.$$eval('.csub [data-act="ccSub"]', els => els.map(e => e.dataset.t));
    for (const t of subs.length ? subs : [tab]) {
      if (t !== tab) {
        await a.click(`.csub [data-act="ccSub"][data-t="${t}"]`);
        await ctx.settle(a, 400);
      }
      await fn(t);
    }
  }
}
async function coachSections(ctx, a) {
  await ctx.openClient(a);
  await ctx.settle(a, 2500); // the weekly summaries arrive a moment after the page
  const out = {};
  await eachSection(ctx, a, async t => {
    out[t] = await a.evaluate(
      ([ids]) => {
        const b = document.querySelector('#ccBody');
        return {
          cards: [...b.querySelectorAll('section.card, .banner')].map(
            s => s.id || (s.querySelector('h2') || {}).textContent || s.className,
          ),
          cy:
            b.querySelectorAll(ids).length +
            document.querySelectorAll('.sheet ' + ids.split(', ').join(', .sheet ')).length,
          text: (document.querySelector('.scrim:last-of-type .sheet') || b).innerText.replace(/\s+/g, ' '),
        };
      },
      [CY_IDS],
    );
  });
  return out;
}
const nothingOfACycle = (assert, secs, when) => {
  for (const [t, s] of Object.entries(secs)) {
    assert.equal(s.cy, 0, `${when}: the coach's "${t}" section draws something of a cycle`);
    const m = s.text.match(CY_WORDS);
    assert.ok(
      !m,
      `${when}: the coach's "${t}" section says "${m && s.text.slice(Math.max(0, m.index - 60), m.index + 60)}"`,
    );
  }
};
const shape = secs => Object.fromEntries(Object.entries(secs).map(([t, s]) => [t, s.cards]));

async function yourCoach(ctx, b) {
  await ctx.closeSheets(b);
  await ctx.act(b, 'myCoach');
  await b.waitForSelector('.sheet [data-act="cgSees"]');
}

export default [
  {
    id: 'sh.cycle',
    name: 'her cycle: tracked with its consent, shared at level 1 and 2 from its own screen, then not shared: the coach is shown nothing at all',
    run: async ctx => {
      const { a, b, assert, snap, until, text } = ctx;
      const start = dayKey(10);
      // before she tracks anything: what the coach's page looks like, section by section
      const before = await coachSections(ctx, a);
      nothingOfACycle(assert, before, 'before she tracks');
      await ctx.home(b);
      await yourCoach(ctx, b);
      assert.equal(await b.locator('#cyShareRow').count(), 0, 'no cycle row under Your coach while nothing is tracked');
      await ctx.closeSheets(b);

      // she switches tracking on: one screen, with the consent
      await ctx.act(b, 'tab', { tab: 'settings' });
      await ctx.act(b, 'stGo', { sec: 'prof' });
      await b.waitForSelector('#stCycle [role="switch"]');
      assert.equal(await b.getAttribute('#stCycle [role="switch"]', 'aria-checked'), 'false', 'off until switched on');
      await b.click('#stCycle [role="switch"]');
      await b.waitForSelector('#cySetup #cyConsent');
      const consent = await text(b, '.sheet >> nth=-1');
      assert.match(
        consent,
        /When did your last period start\?[\s\S]*How long is your cycle, usually\?[\s\S]*Which fits you best\?/,
      );
      assert.match(consent, /Predictions are only made for regular cycles/);
      assert.match(consent, /Privacy notice[\s\S]*Switch on cycle tracking[\s\S]*Not now/);
      assert.equal(await b.inputValue('#cyS'), '', 'nothing is filled in for her');
      await snap(b, 'sh.cy.consent', {
        all: true,
        name: 'Cycle tracking: the three questions and the consent',
        area: 'Sharing',
      });
      await b.fill('#cyS', start);
      assert.equal(await b.locator('#cyKind [aria-pressed="true"]').count(), 0, 'which fits is not chosen for her');
      await b.click('#cyKind button:has-text("Regular")');
      await b.click('#cyGo');
      await b.waitForSelector('#stCycle [role="switch"][aria-checked="true"]');
      await ctx.L.saved(b);
      await ctx.settle(b, 2500);
      let l = await linkNow(ctx);
      assert.equal('cycle' in l.share, false, 'tracking is not sharing');
      assert.ok(!JSON.stringify(await ctx.shared()).includes('"cy"'), 'nothing of the cycle in the copy the coach has');
      nothingOfACycle(assert, await coachSections(ctx, a), 'tracked, not shared');

      // a period starting today, with flow, a symptom and a note that is only ever hers
      await ctx.home(b);
      assert.match(await text(b, '#cyLine'), /Day 11/, 'Today says where she is, in a few words beside the date');
      await ctx.act(b, 'cyOpen');
      await b.waitForSelector('#cyStartBtn');
      await snap(b, 'sh.cy.log', { name: 'The cycle sheet: one tap to log a period', area: 'Sharing' });
      await b.click('#cyStartBtn');
      await b.waitForSelector('#cyFlow');
      await b.click('#cyFlow [data-act="cyFlow"] >> nth=1');
      await b.click('#cySym [data-act="cySym"] >> nth=0');
      await b.fill('#cyN', 'Cramps woke me at four');
      await b.locator('#cyN').blur();
      await ctx.settle(b, 500);
      await snap(b, 'sh.cy.logged', { name: 'A period day with flow, a symptom and a note', area: 'Sharing' });
      await ctx.closeSheets(b);
      await ctx.home(b);
      assert.match(await text(b, '#cyLine'), /Period|Day 1/);
      await b.locator('#cyLine').scrollIntoViewIfNeeded();
      await snap(b, 'sh.cy.today', { name: 'Today with a few words about the cycle beside the date', area: 'Sharing' });

      // sharing is a choice of its own, on its own screen, with its own consent
      await yourCoach(ctx, b);
      assert.match(await text(b, '#cyShareRow'), /Cycle \| Not shared\. Separate from the rest: tap to choose/);
      await snap(b, 'sh.coach.sheet', {
        all: true,
        name: 'Your coach: what you share, with the cycle on a row of its own',
        area: 'Sharing',
      });
      await b.click('#cyShareRow');
      await b.waitForSelector('#cyShareConsent');
      assert.match(
        await text(b, '#cyShare'),
        /Not shared[\s\S]*Where you are and period days[\s\S]*Also flow and symptoms[\s\S]*Your notes are never sent/,
      );
      assert.equal(
        await b.getAttribute('[data-act="cyShareLv"][data-v="0"]', 'aria-checked'),
        'true',
        'nothing is chosen for her',
      );
      await b.click('[data-act="cyShareLv"][data-v="1"]');
      assert.equal(await b.innerText('#cyShareGo'), 'Agree and share');
      await snap(b, 'sh.cy.share', {
        all: true,
        name: 'Share your cycle with your coach: the levels and the consent',
        area: 'Sharing',
      });
      await b.click('#cyShareGo');
      await b.waitForSelector('.toast:has-text("where you are in your cycle and your period days")');
      await until('level 1 in the copy the coach has', async () => {
        const c = await ctx.shared();
        return (await linkNow(ctx)).share.cycle === 1 && c.cy && c.cy.lv === 1 && c.cy.ps.some(p => p.s === dayKey(0));
      });
      let copy = await ctx.shared();
      assert.deepEqual(
        Object.keys(copy.cy).sort(),
        ['est', 'len', 'lv', 'ps'],
        'period days and nothing else: ' + JSON.stringify(copy.cy),
      );
      assert.ok(!JSON.stringify(copy).includes('Cramps woke me'), 'her note is never in the copy');
      await ctx.closeSheets(b);

      // the coach: a line opening the Overview on a phone, and a card under Wellness
      await ctx.openClient(a);
      await a.waitForSelector('#cyAbout', { timeout: 20000 });
      const line = await text(a, '#cyAbout');
      assert.match(line, /Day 1\b|Period/, 'where she is: ' + line);
      assert.doesNotMatch(line, /Sample/);
      await snap(a, 'sh.cy.coach.ov', { name: "The coach's Overview with where she is in her cycle", area: 'Sharing' });
      await a.click('#cyAbout');
      await a.waitForSelector('#cvCycle');
      const card1 = await text(a, '#cvCycle');
      assert.doesNotMatch(card1, /Cramps/i);
      assert.equal(await a.locator('#cvCySym').count(), 0, 'no symptoms at level 1');
      await a.locator('#cvCycle').scrollIntoViewIfNeeded();
      await snap(a, 'sh.cy.coach.l1', { all: true, name: 'Wellness: her cycle at level 1', area: 'Sharing' });

      // level 2: flow and symptoms too, never the note
      await yourCoach(ctx, b);
      assert.match(await text(b, '#cyShareRow'), /Cycle \| Where you are and period days\. Tap to change/);
      await b.click('#cyShareRow');
      await b.click('[data-act="cyShareLv"][data-v="2"]');
      await b.click('#cyShareGo');
      await until('level 2 in the copy the coach has', async () => {
        const c = await ctx.shared();
        return (await linkNow(ctx)).share.cycle === 2 && c.cy && c.cy.lv === 2;
      });
      copy = await ctx.shared();
      assert.ok(!JSON.stringify(copy).includes('Cramps woke me'), 'her note is never in the copy, at level 2 either');
      assert.ok(!('kind' in copy.cy), 'why Ember makes no estimate is never sent');
      console.log('      level 2 carries:', JSON.stringify(copy.cy).slice(0, 300));
      await ctx.closeSheets(b);
      await ctx.openClient(a, 'well');
      await a.waitForSelector('#cvCycle');
      await a.locator('#cvCycle').scrollIntoViewIfNeeded();
      assert.equal(await a.locator('#cvCySym').count(), 1, 'flow and symptoms at level 2');
      assert.doesNotMatch(await text(a, '#ccBody'), /Cramps woke me/);
      await snap(a, 'sh.cy.coach.l2', { name: 'Wellness: her cycle at level 2', area: 'Sharing' });
      // what she is told the coach sees
      await yourCoach(ctx, b);
      await b.click('.sheet [data-act="cgSees"]');
      await b.waitForFunction(() =>
        /What your coach sees/.test([...document.querySelectorAll('.sheet')].pop().innerText),
      );
      assert.match(await text(b, '.sheet >> nth=-1'), /Cycle/);
      await snap(b, 'sh.sees.cy', { name: 'What your coach sees, with the cycle shared', area: 'Sharing' });
      await ctx.closeSheets(b);

      // she stops sharing it: the coach's screens draw nothing of a cycle, as before she ever tracked
      await yourCoach(ctx, b);
      await b.click('#cyShareRow');
      await b.click('[data-act="cyShareLv"][data-v="0"]');
      await b.click('#cyShareGo');
      await b.waitForSelector('.toast:has-text("Your cycle is no longer shared.")');
      await until('the cycle gone from the link and the copy', async () => {
        const c = await ctx.shared();
        return !('cycle' in (await linkNow(ctx)).share) && !('cy' in c) && !('cycle' in (c.share || {}));
      });
      await ctx.closeSheets(b);
      // (her app sends the weekly summaries again when it next opens: see sh.weeks for what happens to them)
      await ctx.home(b);
      await until(
        'the weekly summaries back on the server',
        async () =>
          ((await ctx.admin.from('coach_weeks').select('week').eq('link_id', ctx.link.id)).data || []).length > 0,
      );
      const after = await coachSections(ctx, a);
      nothingOfACycle(assert, after, 'after she stops sharing');
      for (const t of Object.keys(before))
        if (!['food', 'nut'].includes(t))
          assert.deepEqual(
            shape(after)[t].filter(x => !/banner/.test(x)),
            shape(before)[t].filter(x => !/banner/.test(x)),
            `the coach's "${t}" section has the same cards as before she ever tracked a cycle: ${JSON.stringify(shape(before)[t])} then ${JSON.stringify(shape(after)[t])}`,
          );
      await ctx.act(a, 'ccTab', { t: 'well' });
      await ctx.settle(a, 500);
      await snap(a, 'sh.cy.coach.none', {
        name: 'Wellness once the cycle is not shared: nothing of it',
        area: 'Sharing',
      });
      await ctx.closeSheets(a);
      await ctx.L.coachView(a);
      await ctx.act(a, 'tab', { tab: 'clients' });
      await ctx.home(b);
    },
  },
  {
    id: 'sh.weeks',
    name: "sharing her cycle (sharing more, not less) leaves the coach's weeks of history as they were",
    run: async ctx => {
      const { b, assert, until } = ctx;
      const weeks = async () =>
        ((await ctx.admin.from('coach_weeks').select('week').eq('link_id', ctx.link.id).order('week')).data || []).map(
          w => w.week,
        );
      // a finished week from a month ago, as her app would have written it then
      const old = (() => {
        const d = new Date();
        d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 28);
        return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
      })();
      const put = await ctx.admin
        .from('coach_weeks')
        .upsert({ link_id: ctx.link.id, week: old, data: { days: 6, kcal: 1810, prot: 118, sess: 3, plan: 3 } });
      assert.ok(!put.error, 'the old week could be written: ' + JSON.stringify(put.error));
      await ctx.home(b);
      const had = await weeks();
      assert.ok(had.includes(old));
      let now = [];
      try {
        await yourCoach(ctx, b);
        await b.click('#cyShareRow');
        await b.click('[data-act="cyShareLv"][data-v="1"]');
        await b.click('#cyShareGo');
        await until('the cycle shared', async () => (await linkNow(ctx)).share.cycle === 1);
        await ctx.settle(b, 6000);
        const soon = await weeks();
        console.log(
          '      weeks the coach had:',
          had.join(', '),
          '| a few seconds after she shared her cycle:',
          soon.join(', ') || 'none',
        );
        await ctx.closeSheets(b);
        await ctx.home(b); // her app opening again sends this week and last
        await ctx.settle(b, 3000);
        now = await weeks();
        console.log('      after her app next opened:', now.join(', ') || 'none');
      } finally {
        // not shared again, and the made-up week taken away
        await yourCoach(ctx, b);
        if (await b.locator('#cyShareRow[aria-pressed="true"]').count()) {
          await b.click('#cyShareRow');
          await b.click('[data-act="cyShareLv"][data-v="0"]');
          await b.click('#cyShareGo');
          await until('the cycle not shared', async () => !('cycle' in (await linkNow(ctx)).share));
        }
        await ctx.closeSheets(b);
        await ctx.admin.from('coach_weeks').delete().eq('link_id', ctx.link.id).eq('week', old);
        await ctx.home(b);
      }
      assert.ok(
        now.includes(old),
        `the coach's week of ${old} was deleted when she shared her cycle, and her app only sends this week and last again (now: ${now.join(', ') || 'none'})`,
      );
    },
  },
  {
    id: 'sh.race',
    name: 'a switch turned while the app is reading the link again stays where it was put, on the screen and in the copy',
    run: async ctx => {
      const { b, assert, until } = ctx;
      await ctx.home(b);
      await yourCoach(ctx, b);
      // the account's answer to the next read of the link is taken now and held back until the switch has been turned
      let held = null,
        letGo = () => {};
      const go = new Promise(r => (letGo = () => r(null)));
      const reads = u => u.pathname.endsWith('/rest/v1/coach_links') && !u.searchParams.has('id');
      await b.route(reads, async route => {
        if (route.request().method() !== 'GET' || held) return route.fallback();
        held = await route.fetch();
        await go;
        await route.fulfill({ response: held });
      });
      await until('the read an open app makes every so often, with the old answer', () => !!held, 40000);
      const pressed = () => b.getAttribute('.sheet [data-act="cgShare"][data-area="weight"]', 'aria-pressed');
      await b.click('.sheet [data-act="cgShare"][data-area="weight"]');
      await until('weight off on the server', async () => (await linkNow(ctx)).share.weight === false);
      letGo();
      await ctx.settle(b, 2500);
      await yourCoach(ctx, b);
      assert.equal(await pressed(), 'false', 'the old answer does not put the switch back on');
      assert.ok(!((await ctx.shared()).share || {}).weight, 'and the copy is still cut to the new choice');
      await b.unroute(reads);
      await b.click('.sheet [data-act="cgShare"][data-area="weight"]');
      await until(
        'weight shared again',
        async () => (await linkNow(ctx)).share.weight === true && !!((await ctx.shared()).share || {}).weight,
      );
      await ctx.closeSheets(b);
    },
  },
  {
    id: 'sh.areas',
    name: 'what the coach can see; Weight off and on; stopping sharing and sharing again, with the coach told in the bell; ending it is for the coach, and asking for it is a message',
    run: async ctx => {
      const { a, b, assert, snap, until, text } = ctx;
      await ctx.home(b);
      await yourCoach(ctx, b);
      const areas = await b.$$eval('.sheet [data-act="cgShare"]', els =>
        els.map(e => [e.dataset.area, e.getAttribute('aria-pressed')]),
      );
      assert.ok(
        areas.length >= 4 && areas.every(x => x[1] === 'true'),
        'every area is shared to begin with: ' + JSON.stringify(areas),
      );
      await b.click('.sheet [data-act="cgSees"]');
      await b.waitForFunction(() =>
        /What your coach sees/.test([...document.querySelectorAll('.sheet')].pop().innerText),
      );
      const sees = await text(b, '.sheet >> nth=-1');
      assert.match(sees, /Each week[\s\S]*Progress photos/);
      assert.doesNotMatch(sees, /Not shared:/);
      await snap(b, 'sh.sees', { all: true, name: 'See exactly what your coach sees', area: 'Sharing' });
      await b.keyboard.press('Escape');
      await ctx.settle(b, 300);

      // Weight off
      await b.click('.sheet [data-act="cgShare"][data-area="weight"]');
      await until(
        'weight no longer shared, on the link and in the copy',
        async () => {
          const c = await ctx.shared();
          return (
            (await linkNow(ctx)).share.weight === false &&
            c.view &&
            c.view.profile &&
            c.view.profile.kg === undefined &&
            !(c.share || {}).weight
          );
        },
        30000,
      );
      const copy = await ctx.shared();
      assert.ok(
        !/"(kg|w|wt)":\s*64\b/.test(JSON.stringify(copy.view.profile)),
        'her weight is not in the profile the coach has: ' + JSON.stringify(copy.view.profile).slice(0, 300),
      );
      await snap(b, 'sh.weight.off', { name: 'Your coach, with Weight switched off', area: 'Sharing' });
      await b.click('.sheet [data-act="cgSees"]');
      await b.waitForFunction(() =>
        /What your coach sees/.test([...document.querySelectorAll('.sheet')].pop().innerText),
      );
      assert.match(await text(b, '.sheet >> nth=-1'), /Not shared: weight\./);
      await ctx.closeSheets(b);
      await ctx.openClient(a, 'prog');
      await a.waitForSelector('#cvWeight');
      assert.match(await text(a, '#cvWeight'), /Weight is not shared with you\./);
      await snap(a, 'sh.weight.coach', {
        all: true,
        name: "The coach's Progress with Weight not shared",
        area: 'Sharing',
      });
      await eachSection(ctx, a, async t => {
        const tx = await text(a, '#ccBody');
        assert.doesNotMatch(
          tx,
          /\b64(\.0)?\s?kg\b/,
          `the coach's "${t}" section shows no weight while it is not shared`,
        );
      });
      await a.click('[data-act="ccTab"][data-t="over"]').catch(() => {});
      await ctx.settle(a, 400);
      await snap(a, 'sh.weight.coach.ov', { name: "The coach's Overview with Weight not shared", area: 'Sharing' });
      await ctx.closeSheets(a);
      // and back on
      await yourCoach(ctx, b);
      await b.click('.sheet [data-act="cgShare"][data-area="weight"]');
      await until(
        'weight shared again',
        async () => (await linkNow(ctx)).share.weight === true && !!((await ctx.shared()).share || {}).weight,
        30000,
      );

      // stop sharing: the sheet says what it does and does not do, then the coach sees nothing
      assert.equal(await b.locator('.sheet [data-act="cgEnd"]').count(), 0, 'a client is not offered ending it');
      assert.match(
        await text(b, '.sheet >> nth=-1'),
        /Stop sharing with this coach \| Only Coach Ann can end the coaching itself\. To end it, message them\./,
      );
      await b.click('.sheet [data-act="cgStop"]');
      await b.waitForSelector('#cgStopBody');
      const stop = await text(b, '.sheet >> nth=-1');
      assert.match(
        stop,
        /Stop sharing with this coach\?[\s\S]*Coach Ann will see nothing of yours from now on, until you choose to share again\. They are told that you stopped sharing\.[\s\S]*stays in your app[\s\S]*This does not end the coaching\. Only Coach Ann can end it[\s\S]*You can delete your Ember account at any time, under Settings, Account\.[\s\S]*Message Coach Ann[\s\S]*Cancel[\s\S]*Stop sharing/,
      );
      await snap(b, 'sh.stop', { all: true, name: 'Stop sharing with this coach? (not confirmed)', area: 'Sharing' });
      await b.click('.sheet >> nth=-1 >> [data-act="cgPause"]');
      await b.waitForSelector('.toast:has-text("Stopped. Your coach sees nothing until you share again.")');
      await until('paused, and the copy gone from the server', async () => {
        const { data } = await ctx.admin.from('coach_status').select('link_id').eq('link_id', ctx.link.id);
        return (await linkNow(ctx)).status === 'paused' && !(data || []).length;
      });
      await ctx.home(b);
      await ctx.act(b, 'coachSpace');
      await ctx.settle(b, 800);
      assert.match(
        await text(b, '.sheet >> nth=-1'),
        /You have stopped sharing\. Coach Ann sees nothing until you share again\./,
      );
      await snap(b, 'sh.pause.space', { all: true, name: 'The Coach space while sharing is paused', area: 'Sharing' });
      await ctx.closeSheets(b);
      await yourCoach(ctx, b);
      assert.match(
        await text(b, '.sheet >> nth=-1'),
        /Coach Ann \| Not sharing \| You have stopped sharing\. Coach Ann sees nothing until you share again\. What they set for you is still in your app\. \| Share again/,
      );
      await snap(b, 'sh.pause.sheet', { name: 'Your coach, paused', area: 'Sharing' });
      await ctx.openClient(a);
      const paused = await text(a, '#ccBody');
      assert.match(
        paused,
        /Bee has stopped sharing with you\. You will see their figures again if they share again\. They are still your client, and count toward your plan, until you end the coaching\. End coaching/,
      );
      assert.ok((await linkNow(ctx)).paused_at, 'when sharing stopped is written down');
      assert.doesNotMatch(paused, /kcal a day|days logged|\b64(\.0)?\s?kg\b/);
      await snap(a, 'sh.pause.coach', {
        all: true,
        name: "The coach's page of a client who paused sharing",
        area: 'Sharing',
      });
      await eachSection(ctx, a, async t => {
        const tx = await text(a, '#ccBody');
        assert.doesNotMatch(tx, /\b64(\.0)?\s?kg\b|Cramps/, `paused: the coach's "${t}" section shows nothing of hers`);
        ctx.pausedTabs = { ...(ctx.pausedTabs || {}), [t]: tx.slice(0, 160) };
      });
      await ctx.closeSheets(a);
      // the coach was told in the bell
      await a.click('#chipBell');
      await a.waitForSelector('#bellBody');
      assert.match(await text(a, '#bellBody'), /Bee[\s\S]{0,40}Stopped sharing with you/);
      await snap(a, 'sh.stop.bell', { name: "The coach's bell: a client stopped sharing", area: 'Sharing' });
      await a.keyboard.press('Escape');
      await ctx.closeSheets(a);

      // resume
      await b.click('.sheet [data-act="cgResume"]');
      await b.waitForSelector('.toast:has-text("Sharing again.")');
      await until(
        'sharing again, with the copy back',
        async () => (await linkNow(ctx)).status === 'active' && !!Object.keys(await ctx.shared()).length,
        30000,
      );

      // to end it, a client writes to their coach: a line to start from, sent by nobody
      await yourCoach(ctx, b);
      await b.click('.sheet [data-act="cgAskEnd"]');
      await b.waitForSelector('#chT');
      await b.waitForFunction(() => /end my coaching/.test(document.querySelector('#chT').value));
      await snap(b, 'sh.askend', { name: 'Asking the coach to end the coaching (not sent)', area: 'Sharing' });
      await b.fill('#chT', '');
      assert.equal((await linkNow(ctx)).status, 'active', 'the coaching goes on');
      await ctx.closeSheets(b);

      // tidy: every area shared, the coach sees her again
      const l = await linkNow(ctx);
      assert.ok(
        Object.entries(l.share).every(([, v]) => v === true),
        'every area shared again: ' + JSON.stringify(l.share),
      );
      await ctx.openClient(a);
      assert.doesNotMatch(await text(a, '#ccBody'), /has stopped sharing/);
      await ctx.closeSheets(a);
      await ctx.L.coachView(a);
      await ctx.act(a, 'tab', { tab: 'clients' });
      await ctx.home(b);
    },
  },
];
