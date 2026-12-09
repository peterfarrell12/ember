// The client pass, forms: what a coach asks and how the answer comes back. The invite link before sign-in, targets
// as an offer, the consultation one question a screen (kept part-way, sent, read by the coach), and the weekly
// check-in with a reply written area by area. Run on its own with
//   node test/qa/client.mjs --no-build --no-walk --flows forms --port 8811 --out /tmp/qc-forms
const NOT_SAMPLE = '[data-act="cgInboxOpen"]:not([data-link^="sample:"])';
const top = pg => pg.locator('.sheet').last();
const topText = async pg => (await top(pg).innerText()).replace(/\s*\n+\s*/g, ' | ');
const toastOf = async pg =>
  (
    await pg
      .locator('.toast')
      .allInnerTexts()
      .catch(() => [])
  )
    .join(' | ')
    .replace(/\s+/g, ' ');
/* a form on a phone goes one question a screen: Next until question i is the one showing */
const showQ = async (pg, i) => {
  for (let n = 0; n < 40 && (await pg.locator('.sheet .fq-st').count()); n++) {
    if (await pg.locator(`.sheet .fq-st[data-st="${i}"]`).isVisible()) return;
    await pg.click('#ckGo');
    await pg.waitForTimeout(150);
  }
};
/* our own rows in coach_checkins: never anyone else's, the database is shared */
const cks = async (ctx, kind) => {
  const { data } = await ctx.admin.from('coach_checkins').select('*').eq('link_id', ctx.link.id).eq('kind', kind);
  return data || [];
};
const profile = async ctx => ((await ctx.L.docs(ctx.who.client.id, 'profile'))[0] || { data: {} }).data;
/* the coach's queue, with our client's answer in it, opened in review */
const openReview = async (ctx, title) => {
  const { a, L, act } = ctx;
  await L.fresh(a, true);
  await act(a, 'tab', { tab: 'home' }); // Needs you, on Coach Command
  const row = `${NOT_SAMPLE}:has-text("${title}")`;
  await a.waitForSelector(NOT_SAMPLE, { timeout: 20000 });
  await a.click((await a.locator(row).count()) ? row + ' >> nth=0' : NOT_SAMPLE + ' >> nth=0');
  await a.waitForSelector('#ckrBody', { timeout: 15000 });
};
const railGo = async (pg, name) => {
  await pg.click(`.ckr-rail button:has-text("${name}")`);
  await pg.waitForSelector(`.ckr-rail button[aria-current="step"]:has-text("${name}")`);
};
const LONG =
  'Monday to Thursday went to plan: porridge in the morning, a proper lunch, dinner at home. Friday we were at a wedding in Castlerea and I stopped counting after the main course. ' +
  'Saturday was a takeaway (chicken curry, fried rice, half a bag of chips) and Sunday I was back on it. ' +
  'I also found this at the shop: https://www.example.com/a-very-long-link/that-does-not-break/anywhere-at-all/protein-yoghurt-pots-12x150g and wondered if it is worth it. ' +
  'Supercalifragilisticexpialidociousandthensomemorewithnospacesatalltoseewhatawordthislongdoestothecard. ' +
  'Overall I would say five good days out of seven, which is two more than the week before.';

export default [
  {
    id: 'invite',
    name: 'an invite link names the coach before sign-in, before any form',
    run: async ctx => {
      const { a, L, act, APP, admin, who, assert, closeSheets, snap, text } = ctx;
      await L.coachView(a);
      await act(a, 'cgInvite');
      await a.waitForSelector('#ciFirst', { timeout: 15000 });
      await a.fill('#ciFirst', 'Cara');
      await a.click('#ciGo');
      await a.waitForSelector('#ciOut .sq-code', { timeout: 15000 });
      const code = (await a.innerText('#ciOut .sq-code')).trim();
      await snap(a, 'forms.invite.made', { name: 'Coach: the invitation with its code and link', area: 'Forms' });
      await closeSheets(a);
      const c = await L.br.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
      try {
        const pg = await c.newPage();
        pg.qaWho = 'visitor';
        const errs = [];
        pg.on('pageerror', e => errs.push(String(e.message || e)));
        await pg.goto(APP + '#coach=' + code.toLowerCase());
        await pg.waitForSelector('#gateHead', { timeout: 30000 });
        await pg.waitForSelector('.gate-from', { timeout: 15000 });
        const seen = await text(pg, 'body');
        await snap(pg, 'forms.invite.signin', { all: true, name: 'Signed out, from an invite link', area: 'Forms' });
        assert.match(seen, /Join Coach Ann on Ember Train\./, 'the heading names the coach');
        assert.match(seen, /Coach Ann \| invited you to work with them on Ember Train/);
        // the name comes before the first field of the form
        const order = await pg.evaluate(() => {
          const from = document.querySelector('.gate-from').getBoundingClientRect(),
            f = [...document.querySelectorAll('input, select, textarea')].filter(e => e.offsetParent)[0];
          return { from: from.top, field: f ? f.getBoundingClientRect().top : null };
        });
        if (order.field != null) assert.ok(order.from < order.field, 'the coach is named above the first field');
        assert.doesNotMatch(
          seen,
          /@example\.test|Cara/,
          'nothing about the coach but the name, nothing about who was invited',
        );
        assert.deepEqual(errs, []);
      } finally {
        await c.close();
      }
      // tidy: the spare invitation is taken back, so the coach's desk is as the next flow expects
      await admin.from('coach_links').delete().eq('coach_id', who.coach.id).eq('code', code).eq('status', 'invited');
    },
  },
  {
    id: 'targets',
    name: "targets arrive as an offer: nothing changes in the client's profile until they accept, and the coach is told",
    run: async ctx => {
      const { a, b, assert, until, snap, text, closeSheets } = ctx;
      const before = (await profile(ctx)).t;
      await ctx.openClient(a, 'food');
      await a.click('[data-act="coTargets"]');
      await a.waitForSelector('#ctK');
      await a.fill('#ctK', '1850');
      await a.fill('#ctP', '125');
      await a.fill('#ctFi', '30');
      await a.fill('#ctW', '2500');
      await snap(a, 'forms.targets.coach', { name: 'Coach: targets for a client', area: 'Forms' });
      await a.click('[data-act="coTargetsSave"]');
      await until('the targets on the server', async () => ((await ctx.assign()).t || {}).k === 1850);
      await closeSheets(a);
      assert.notEqual(before.k, 1850);
      await ctx.home(b);
      await b.waitForSelector('[data-act="cgOfferYes"][data-k="t"]', { timeout: 20000 });
      await snap(b, 'forms.targets.offer', { all: true, name: 'Today: new targets offered', area: 'Forms' });
      const main = await text(b, '#main');
      assert.match(
        main,
        /From your coach, Coach Ann \| New targets \| 1,850 kcal a day, 125 g protein, 30 g fibre, 2,500 ml water/,
      );
      assert.deepEqual((await profile(ctx)).t, before, 'the offer alone changed nothing in the profile');
      // the Coach space says there are new ones to look at
      await ctx.act(b, 'coachSpace');
      await b.waitForSelector('#csBody', { timeout: 10000 });
      assert.match(await text(b, '#csBody'), /Targets[\s\S]*New ones to look at/);
      await snap(b, 'forms.targets.space', { name: 'Coach space: your plan, with targets waiting', area: 'Forms' });
      await closeSheets(b);
      await b.click('[data-act="cgOfferYes"][data-k="t"]');
      await until("the accepted targets in the client's account", async () => (await profile(ctx)).t.k === 1850);
      const t = (await profile(ctx)).t;
      assert.deepEqual([t.p, t.fi, t.w], [125, 30, 2500]);
      await ctx.celebrations(b);
      assert.equal(
        await b.locator('[data-act="cgOfferYes"][data-k="t"]').count(),
        0,
        'the offer is gone once accepted',
      );
      await until('the answer reaching the coach', async () => !!((await ctx.shared()).resp || {}).t);
      await ctx.openClient(a);
      assert.match(await text(a, '#ccBody'), /The targets you sent: accepted/);
      await closeSheets(a);
    },
  },
  {
    id: 'consult',
    name: 'the consultation: one question a screen, kept part-way, sent, read by the coach, with its linked answers offered',
    run: async ctx => {
      const { a, b, assert, until, snap, text, closeSheets, settle } = ctx;
      await ctx.openClient(a, 'ck');
      await a.click('[data-act="cgCkForm"][data-kind="consult"]');
      await a.waitForSelector('#ckPick');
      assert.match(await a.locator('#ckPick option:checked').innerText(), /Ember's starter: Consultation/);
      await a.click('[data-act="cgCkFormSave"]');
      await until(
        'the consultation on the server',
        async () => (((await ctx.assign()).consult || {}).form || { qs: [] }).qs.length === 11,
      );
      await closeSheets(a);

      const DUE = '[data-act="cgCheckin"][data-kind="consult"]';
      await ctx.home(b);
      await b.waitForSelector(DUE, { timeout: 20000 });
      await snap(b, 'forms.consult.today', { all: true, name: 'Today: a consultation to fill in', area: 'Forms' });
      assert.match(
        await text(b, '#main'),
        /Consultation \| For Coach Ann · 11 questions\. Your coach reads this before building your plan\./,
      );
      // the Coach space says it is waiting too
      await ctx.act(b, 'coachSpace');
      await b.waitForSelector('#csBody');
      const space = await text(b, '#csBody');
      await snap(b, 'forms.consult.space', { name: 'Coach space: a consultation waiting', area: 'Forms' });
      await closeSheets(b);
      assert.match(space, /Consultation/, 'the Coach space names the consultation that is waiting');

      await b.click(DUE + ' >> nth=0');
      await b.waitForSelector('#fmStepN');
      assert.equal(await b.innerText('#fmStepN'), 'Question 1 of 11');
      assert.equal(await b.locator('.sheet .fq-st:visible').count(), 1, 'one question on the screen');
      assert.equal(
        await b.evaluate(() => document.activeElement && document.activeElement.id),
        'ckA0',
        'the first box has the cursor',
      );
      await snap(b, 'forms.consult.q1', { all: true, name: 'Consultation: the first question', area: 'Forms' });
      // a needed question left empty does not move on
      await b.click('#ckGo');
      await settle(b, 300);
      assert.equal(await b.innerText('#fmStepN'), 'Question 1 of 11', 'a needed question holds the screen');
      assert.match(await toastOf(b), /Please answer this one: it is needed\./);
      await b.fill('#ckA0', 'Lose 5 kg by the summer and run 5 km without stopping');
      await b.click('#ckGo');
      assert.equal(await b.innerText('#fmStepN'), 'Question 2 of 11');
      await b.fill('#ckA1', 'Shift work, and I lose interest after about three weeks.');
      await showQ(b, 2);
      await b.click('#ckA2 [data-v="3"]');
      await showQ(b, 3);
      await b.click('#ckA3 [data-v="A gym"]');
      await b.click('#ckA3 [data-v="Outdoors"]');
      await snap(b, 'forms.consult.q4', {
        all: true,
        name: 'Consultation: a middle question, several choices',
        area: 'Forms',
      });
      // Back goes back and keeps what was said
      await b.click('#fmBack');
      assert.equal(await b.innerText('#fmStepN'), 'Question 3 of 11');
      assert.equal(await b.locator('#ckA2 [aria-pressed="true"]').innerText(), '3');
      await showQ(b, 4);
      // finish later: kept on this phone, and nothing sent
      await b.click('#fmLater');
      await b.waitForFunction(() => !document.querySelector('.sheet'));
      assert.match(await toastOf(b), /Saved on this phone\. Open it again to carry on\./);
      assert.equal((await cks(ctx, 'consult')).length, 0, 'nothing is sent by finishing later');
      await snap(b, 'forms.consult.later', { name: 'Today after Finish later', area: 'Forms' });
      // even after a reload
      await ctx.home(b);
      await b.waitForSelector(DUE, { timeout: 20000 });
      await b.click(DUE + ' >> nth=0');
      await b.waitForSelector('#fmPicked');
      assert.equal(await b.innerText('#fmStepN'), 'Question 5 of 11', 'it opens where it was left');
      await snap(b, 'forms.consult.resume', { name: 'Consultation: picking up where you left off', area: 'Forms' });
      await b.click('#fmBack');
      await b.click('#fmBack');
      assert.equal(await b.locator('#ckA2 [aria-pressed="true"]').innerText(), '3', 'the choice was kept');
      assert.equal(
        await b.inputValue('#ckA0'),
        'Lose 5 kg by the summer and run 5 km without stopping',
        'the words were kept',
      );
      await showQ(b, 5);
      await b.click('#ckA5 [data-v="No"]');
      await showQ(b, 7);
      await b.fill('#ckA7', 'Shellfish, mushrooms');
      await showQ(b, 8);
      await b.fill('#ckA8', '7');
      await snap(b, 'forms.consult.q9', { name: 'Consultation: a number with its unit', area: 'Forms' });
      await showQ(b, 9);
      await b.click('#ckA9 [data-v="6"]');
      await snap(b, 'forms.consult.q10', { all: true, name: 'Consultation: a scale of ten', area: 'Forms' });
      await showQ(b, 10);
      assert.equal(await b.innerText('#fmStepN'), 'Question 11 of 11');
      assert.match(await b.innerText('#ckGo'), /^Send to Coach Ann$/);
      await snap(b, 'forms.consult.last', { all: true, name: 'Consultation: the last question', area: 'Forms' });
      await b.click('#ckGo');
      await until('the consultation on the server', async () => (await cks(ctx, 'consult')).length === 1);
      await b.waitForFunction(() => !document.querySelector('.sheet'));
      const sent = (await cks(ctx, 'consult'))[0];
      assert.equal(sent.answers[3].a, 'A gym, Outdoors');
      assert.equal(sent.answers[8].a, '7 hours');
      assert.equal(sent.answers[0].f, 'goal', 'a linked answer says which part of the profile it is for');
      assert.equal(await b.locator(DUE).count(), 0, 'asked once');
      assert.equal(
        await b.evaluate(() =>
          Object.keys(localStorage)
            .filter(k => k.startsWith('ember:fmDraft:'))
            .map(k => localStorage.getItem(k))
            .join(''),
        ),
        '{}',
        'what was kept part-way is dropped once sent',
      );

      // the coach: in the queue, read area by area, and the linked answers offered on the Overview
      await openReview(ctx, 'Consultation');
      await snap(a, 'forms.consult.review', { name: 'Coach: a consultation in review', area: 'Forms' });
      const n = await a.locator('.ckr-rail button').count();
      let read = await text(a, '.ckr-h');
      for (let i = 0; i < n; i++) {
        await a.click(`.ckr-rail button >> nth=${i}`);
        await a.waitForSelector(`.ckr-rail li:nth-child(${i + 1}) button[aria-current="step"]`);
        read += ' | ' + (await text(a, '#ckrBody'));
      }
      assert.match(read, /Bee: Consultation/);
      assert.match(read, /What do you want to achieve, and by when\? \| Lose 5 kg by the summer/);
      assert.match(read, /Where will you train\? \| A gym, Outdoors/);
      assert.match(read, /Foods you do not eat or cannot eat \| Shellfish, mushrooms/);
      await a.waitForSelector('#ckReply');
      await a.fill('#ckReply', 'Thanks Bee. Three days a week suits what you told me; your plan follows on Friday.');
      await snap(a, 'forms.consult.reply', { name: 'Coach: the reply to a consultation', area: 'Forms' });
      await a.click('#ckSend');
      await until('the reply on the server', async () =>
        /Thanks Bee/.test((await cks(ctx, 'consult'))[0].feedback || ''),
      );
      await closeSheets(a);
      // the client: the reply to the consultation is on Today
      await ctx.home(b);
      await b.waitForSelector('[data-act="cgCkRead"]', { timeout: 20000 });
      await snap(b, 'forms.consult.replied', { name: 'Today: a reply to your consultation', area: 'Forms' });
      assert.match(
        await text(b, '#main'),
        /From your coach, Coach Ann \| A reply to your consultation \| Thanks Bee\./,
      );
      await b.click('[data-act="cgCkRead"]');
      await settle(b, 400);
      assert.equal(await b.locator('[data-act="cgCkRead"]').count(), 0);
    },
  },
  {
    id: 'fromconsult',
    name: "the coach opens the client's page and the linked answers are offered: From their consultation, on the Overview and in Set up",
    run: async ctx => {
      const { a, assert, snap, text, closeSheets, settle } = ctx;
      await ctx.openClient(a);
      // it should be there as the page opens; give the answers time to be read
      const onOpen = await a
        .waitForSelector('#fcCard', { timeout: 8000 })
        .then(() => true)
        .catch(() => false);
      if (!onOpen) {
        await snap(a, 'forms.consult.nocard', {
          name: 'Coach: the Overview on opening, no card from the consultation',
          area: 'Forms',
        });
        // going to Check-ins and back is what reads the answers
        await a.click('[data-act="ccTab"][data-t="ck"]');
        await settle(a, 1500);
        await snap(a, 'forms.consult.ckpage', {
          name: "Coach: the client's Check-ins section with a consultation in",
          area: 'Forms',
        });
        await a.click('[role="tab"][data-act="ccTab"] >> nth=0');
      }
      await a.waitForSelector('#fcCard', { timeout: 10000 });
      const fc = await text(a, '#fcCard');
      await a.locator('#fcCard').scrollIntoViewIfNeeded();
      await snap(a, 'forms.consult.fromcard', {
        name: 'Coach: From their consultation, on the Overview',
        area: 'Forms',
      });
      assert.match(fc, /From their consultation/);
      assert.match(fc, /Lose 5 kg by the summer/);
      assert.match(fc, /3 days a week/);
      assert.match(fc, /Shellfish, mushrooms/);
      assert.match(fc, /they are not sent anywhere/);
      await a.click('#fcCard [data-act="fcOpen"]');
      await a.waitForSelector('#fcList');
      await snap(a, 'forms.consult.fromsheet', {
        name: 'Coach: choosing what to copy from the consultation',
        area: 'Forms',
      });
      await a.click('[data-act="fcCopy"]');
      await settle(a, 800);
      await closeSheets(a);
      await ctx.openClient(a);
      await settle(a, 1500);
      assert.equal(await a.locator('#fcCard').count(), 0, 'once copied there is nothing left to offer');
      await closeSheets(a);
      // nothing of it was sent to the client
      const sent = JSON.stringify(await ctx.assign());
      assert.doesNotMatch(sent, /Shellfish/, "the coach's copy stays in the coach's record");
      assert.ok(
        onOpen,
        "the card was not on the Overview when the client's page opened: it appeared only after the Check-ins section had been opened",
      );
    },
  },
  {
    id: 'checkin',
    name: "the weekly check-in: the coach's own form, due today, sent once, and a reply that comes back area by area",
    run: async ctx => {
      const { a, b, assert, until, snap, text, closeSheets, settle } = ctx;
      const wd = (new Date().getDay() + 6) % 7;
      await ctx.openClient(a, 'ck');
      await a.click('[data-act="cgCkForm"][data-kind="ck"]');
      await a.waitForSelector('#ckPick');
      await a.locator('.sheet').last().locator('[data-act="cfNew"][data-kind="checkin"]').click();
      await a.waitForSelector('#feTitle');
      await a.fill('#feTitle', "Ann's weekly check-in");
      // six questions, one for each area the review sorts by
      await a.fill('#feQ0', 'How did the week go overall?');
      await a.fill('#feQ1', 'How did your eating go this week?');
      await a.fill('#feQ2', 'How many training sessions did you get done?');
      await a.selectOption('#feK2', 'num');
      await a.fill('#feQ3', 'How was your sleep?');
      await a.fill('#feQ4', 'Waist');
      await a.selectOption('#feK4', 'meas');
      await a.fill('#feQ5', 'Anything else you want to tell me?');
      for (let i = await a.locator('[id^="feQ"]').count(); i > 6; i--)
        await a.click(`[data-act="feDel"][data-i="${i - 1}"]`);
      assert.equal(await a.locator('[id^="feQ"]').count(), 6);
      await snap(a, 'forms.ck.builder', { name: 'Coach: the form builder on a phone', area: 'Forms' });
      await a.click('[data-act="cfSave"]');
      await a.waitForFunction(() => !document.querySelector('#feTitle'));
      assert.equal(await a.locator('#ckPick option:checked').innerText(), "Ann's weekly check-in");
      await a.selectOption('#ckWd', String(wd));
      await a.fill('#ckTm', '00:00');
      await snap(a, 'forms.ck.schedule', { name: 'Coach: the check-in and its schedule', area: 'Forms' });
      await a.click('[data-act="cgCkFormSave"]');
      await until('the questions on the server', async () => {
        const ck = (await ctx.assign()).checkin;
        return !!(ck && ck.form && ck.form.qs.length === 6 && ck.wd === wd && ck.tm === '00:00');
      });
      await closeSheets(a);

      const DUE = '[data-act="cgCheckin"][data-kind="checkin"], [data-act="cgCheckin"]:not([data-kind])';
      await ctx.home(b);
      await b.waitForSelector(DUE, { timeout: 20000 });
      const today = await text(b, '#main');
      await snap(b, 'forms.ck.today', { all: true, name: 'Today: the check-in is ready', area: 'Forms' });
      assert.match(today, /To do today[\s\S]*Ann's weekly check-in/);
      await ctx.act(b, 'coachSpace');
      await b.waitForSelector('#csBody');
      assert.match(await text(b, '#myPlan'), /Check-in \| Ready to fill in/);
      await snap(b, 'forms.ck.space', { name: 'Coach space: the check-in ready to fill in', area: 'Forms' });
      await closeSheets(b);

      await b.click(DUE.split(', ')[0] + ' >> nth=0').catch(() => b.click('[data-act="cgCheckin"] >> nth=0'));
      await b.waitForSelector('#fmStepN');
      const first = await topText(b);
      await snap(b, 'forms.ck.q1', {
        all: true,
        name: 'Check-in: the first question with the week in figures',
        area: 'Forms',
      });
      assert.match(first, /Ann's weekly check-in for Coach Ann/);
      assert.match(first, /Sent with your answers, from your diary/);
      assert.equal(await b.innerText('#fmStepN'), 'Question 1 of 6');
      await b.click('#ckGo');
      await settle(b, 300);
      assert.equal(await b.innerText('#fmStepN'), 'Question 1 of 6', 'the needed question holds the screen');
      assert.equal((await cks(ctx, 'checkin')).length, 0);
      await b.click('#ckA0 [data-v="7"]');
      await showQ(b, 1);
      await b.fill('#ckA1', LONG);
      assert.equal(await b.evaluate(() => document.activeElement && document.activeElement.id), 'ckA1');
      await snap(b, 'forms.ck.long', { all: true, name: 'Check-in: a very long answer', area: 'Forms' });
      await showQ(b, 2);
      await b.fill('#ckA2', '3');
      // Enter in a one-line box should not lose or send anything
      await b.press('#ckA2', 'Enter');
      await settle(b, 300);
      assert.equal((await cks(ctx, 'checkin')).length, 0, 'Enter does not send the form');
      await showQ(b, 3);
      await b.click('#ckA3 [data-v="2"]');
      await snap(b, 'forms.ck.scale5', { name: 'Check-in: a scale of five', area: 'Forms' });
      await showQ(b, 4);
      await b.fill('#ckA4', '84.5');
      await showQ(b, 5);
      await b.fill('#ckA5', 'Away with work Tuesday and Wednesday next week.');
      assert.match(await b.innerText('#ckGo'), /^Send to Coach Ann$/);
      await snap(b, 'forms.ck.last', { name: 'Check-in: the last question', area: 'Forms' });
      await b.click('#ckGo');
      await until('the check-in on the server', async () => (await cks(ctx, 'checkin')).length === 1);
      await b.waitForFunction(() => !document.querySelector('.sheet'));
      const row = (await cks(ctx, 'checkin'))[0];
      assert.equal(row.answers[1].a, LONG, 'a long answer arrives whole');
      assert.equal(row.answers[4].a, '84.5 cm');
      assert.equal(row.answers[2].a, '3');
      // asked once a week: gone from Today and from To do today, also after a reload
      assert.equal(await b.locator('[data-act="cgCheckin"]').count(), 0, 'not asked again the same week');
      await ctx.home(b);
      await settle(b, 800);
      assert.equal(await b.locator('[data-act="cgCheckin"]').count(), 0, 'not asked again after a reload');
      await ctx.act(b, 'coachSpace');
      await b.waitForSelector('#myPlan');
      assert.doesNotMatch(await text(b, '#myPlan'), /Ready to fill in/);
      assert.match(await text(b, '#myPlan'), /Check-in \| Every week/);
      await snap(b, 'forms.ck.sent', { name: 'Coach space once the check-in is in', area: 'Forms' });
      await closeSheets(b);
      await ctx.act(b, 'cgCheckin', { kind: 'checkin' });
      await settle(b, 400);
      assert.equal(await b.locator('#ckGo').count(), 0, 'nothing opens when nothing is waiting');
      assert.equal((await cks(ctx, 'checkin')).length, 1);
      await closeSheets(b);

      // the coach: the queue, the review by area, two notes and an overall reply
      await openReview(ctx, "Ann's weekly check-in");
      assert.match(await text(a, '.ckr-h'), /Bee: Ann's weekly check-in/);
      const rail = await text(a, '.ckr-rail');
      for (const nm of ['Food', 'Training', 'Body', 'Sleep and energy', 'Mood', 'Their own words', 'Your reply'])
        assert.ok(rail.includes(nm), 'the rail has ' + nm + ': ' + rail);
      await railGo(a, 'Food');
      const food = await text(a, '#ckrBody');
      await snap(a, 'forms.ck.review.food', {
        all: true,
        name: 'Coach: the Food area of a check-in, with a long answer',
        area: 'Forms',
      });
      assert.match(food, /How did your eating go this week\?/);
      assert.ok(food.includes('five good days out of seven'), 'the long answer is there to its end');
      await a.fill(
        '#ckrPart',
        'Five days out of seven is a good week. For the wedding weekends, eat as normal until the meal and do not try to make it up after.',
      );
      await railGo(a, 'Training');
      assert.match(await text(a, '#ckrBody'), /How many training sessions did you get done\? \| 3/);
      await a.fill('#ckrPart', 'Three from three. Add 2.5 kg to the squat on Wednesday.');
      await railGo(a, 'Body');
      assert.match(await text(a, '#ckrBody'), /Waist \| 84\.5 cm/);
      await railGo(a, 'Sleep and energy');
      assert.match(await text(a, '#ckrBody'), /How was your sleep\? \| 2/);
      await snap(a, 'forms.ck.review.sleep', { name: 'Coach: the Sleep and energy area', area: 'Forms' });
      await railGo(a, 'Mood');
      assert.match(await text(a, '#ckrBody'), /How did the week go overall\? \| 7/);
      await railGo(a, 'Their own words');
      assert.match(await text(a, '#ckrBody'), /Anything else you want to tell me\? \| Away with work/);
      await railGo(a, 'Your reply');
      await a.waitForSelector('#ckReply');
      await a.fill('#ckReply', 'A solid week, Bee. Same plan next week, and pack the resistance band for the trip.');
      await settle(a, 300);
      await snap(a, 'forms.ck.review.reply', {
        all: true,
        name: 'Coach: the reply, with a note under each area',
        area: 'Forms',
      });
      const pv = await text(a, '#ckrBody');
      assert.match(pv, /Food[\s\S]*Five days out of seven is a good week/);
      assert.match(pv, /Training[\s\S]*Three from three/);
      // a video with the reply (piece C7): recorded with the browser's made-up camera, watched back, kept for sending
      await a.click('#ckrVideo [data-act="mdRec"]');
      await a.waitForFunction(() => document.querySelector('#rcLive')?.srcObject, null, { timeout: 15000 });
      await a.click('[data-act="rcStart"]');
      await a.waitForTimeout(3000);
      await a.click('[data-act="rcStop"]');
      await a.waitForSelector('[data-act="rcUse"]', { timeout: 15000 });
      await a.click('[data-act="rcUse"]');
      await a.waitForSelector('#ckrVideo video.md-v');
      assert.match(
        await text(a, '#ckrVideo'),
        /A video with your reply[\s\S]*It goes when you send the reply[\s\S]*Record again[\s\S]*Remove/,
      );
      await snap(a, 'forms.ck.review.video', { all: true, name: 'Coach: a video kept with the reply', area: 'Forms' });
      await a.click('#ckSend');
      await until('the reply on the server', async () => !!(await cks(ctx, 'checkin'))[0].feedback);
      const ck0 = (await cks(ctx, 'checkin'))[0];
      const vids = ((await ctx.admin.from('coach_messages').select('*').eq('link_id', ctx.link.id)).data || []).filter(
        m => m.media && m.media.k === 'video' && m.ref && m.ref.k === 'ck' && m.ref.id === ck0.id,
      );
      assert.equal(vids.length, 1, 'the video went as one message about this check-in');
      const fb = ck0.feedback;
      assert.equal(
        fb,
        'A solid week, Bee. Same plan next week, and pack the resistance band for the trip.\n\nFood:\nFive days out of seven is a good week. For the wedding weekends, eat as normal until the meal and do not try to make it up after.\n\nTraining:\nThree from three. Add 2.5 kg to the squat on Wednesday.',
      );
      await closeSheets(a);

      // the client: the reply on Today, each note under its area and what they said there
      await ctx.home(b);
      await b.waitForSelector('[data-act="cgCkRead"]', { timeout: 20000 });
      const card = await text(b, '#coBox');
      await snap(b, 'forms.ck.replied', {
        all: true,
        name: 'Today: the reply to the check-in, area by area',
        area: 'Forms',
      });
      assert.match(
        card,
        /From your coach, Coach Ann \| A reply to your check-in \| A video from your coach · 0:0\d \| A solid week, Bee\./,
      );
      await b.waitForFunction(() => (document.querySelector('#coBox .vf-top video') || {}).readyState >= 1, null, {
        timeout: 20000,
      });
      assert.match(card, /Food \| How did your eating go this week\?[\s\S]*Five days out of seven is a good week/);
      assert.match(
        card,
        /Training \| How many training sessions did you get done\? 3 \| Three from three\. Add 2\.5 kg to the squat on Wednesday\./,
      );
      assert.doesNotMatch(card, /Food:|Training:/, 'the area names are headings, not left in the words');
      assert.equal(await b.locator('[data-act="cgCheckin"]').count(), 0, 'a reply does not ask for the check-in again');
      // the Coach space: is the reply there to read again?
      await ctx.act(b, 'coachSpace');
      await b.waitForSelector('#csBody');
      const space = await text(b, '#csBody');
      await snap(b, 'forms.ck.replied.space', { all: true, name: 'Coach space with a reply waiting', area: 'Forms' });
      await closeSheets(b);
      ctx.formsSpaceHasReply = /A solid week, Bee/.test(space);
      await b.click('[data-act="cgCkRead"]');
      await settle(b, 500);
      assert.equal(await b.locator('[data-act="cgCkRead"]').count(), 0, 'Got it puts the reply away');
      await ctx.L.saved(b);
    },
  },
  {
    id: 'reread',
    name: 'a reply the client has put away can still be found and read again',
    run: async ctx => {
      const { b, assert, text, closeSheets, snap, settle } = ctx;
      await ctx.home(b);
      await settle(b, 600);
      const places = [];
      if (/A solid week, Bee/.test(await text(b, '#main'))) places.push('Today');
      await ctx.act(b, 'coachSpace');
      await b.waitForSelector('#csBody');
      if (/A solid week, Bee/.test(await text(b, '#csBody'))) places.push('Coach space');
      await snap(b, 'forms.reread.space', { name: 'Coach space after the reply was put away', area: 'Forms' });
      // Your plan has a Replies row: every reply the coach has written, to read again
      if (await b.locator('#myPlan [data-act="myReplies"]').count()) {
        await b.click('#myPlan [data-act="myReplies"]');
        await b.waitForSelector('#myReplies');
        await ctx.until(async () => /A solid week, Bee/.test(await text(b, '#myReplies')), 8000).catch(() => {});
        if (/A solid week, Bee/.test(await text(b, '#myReplies'))) places.push('Replies');
        await snap(b, 'forms.reread.replies', { name: 'Replies from the coach, to read again', area: 'Forms' });
      }
      await closeSheets(b);
      await ctx.act(b, 'chat');
      await settle(b, 1200);
      if (/A solid week, Bee/.test(await text(b, 'body'))) places.push('Messages');
      await snap(b, 'forms.reread.chat', { name: 'The conversation after a check-in reply', area: 'Forms' });
      await closeSheets(b);
      await ctx.home(b);
      assert.ok(
        places.length,
        "after Got it the reply is nowhere in the client's app: not on Today, the Coach space or the conversation",
      );
    },
  },
];
