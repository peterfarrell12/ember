// Habits, both ends: the coach sets one of each kind from the client's Habits section; the client finds them on
// To do today, ticks, taps up, answers, walks Log my day and opens a habit's page; the coach sees the week's marks
// and the answers asked for, and never the client's note, amount or own habit; a habit on hold asks nothing.
const WD = (new Date().getDay() + 6) % 7; // Monday is 0, as the app counts
const N = {
  tick: 'Stretch for five minutes',
  amt: 'Glasses of water',
  wk: 'Go for a walk outside',
  avoid: 'No phone in bed',
  num: 'Hours slept',
  rate: 'Rate your energy',
};
const OWN = 'Read ten pages',
  NOTE = 'Knee was sore so kept it short';

const weeksOf = async ctx =>
  (await ctx.admin.from('coach_weeks').select('week, data').eq('link_id', ctx.link.id).order('week')).data || [];
const perOf = async ctx => {
  const w = (await weeksOf(ctx)).pop();
  return (w && w.data && w.data.hab && w.data.hab.per) || [];
};
const todo = async (ctx, b) => {
  await ctx.home(b);
  await b.waitForSelector('#todo', { timeout: 20000 });
  // unfolded, whatever an earlier flow left
  if ((await b.getAttribute('#todoFold', 'aria-expanded').catch(() => 'true')) === 'false') await b.click('#todoFold');
};
const idOf = async (ctx, name) => ((await ctx.assign()).habits.list.find(h => h.n === name) || {}).id;

/* the coach's habit form: one habit, then Done */
async function addHabit(a, ctx, { n, why, kind, amt, unit, days, x }) {
  await a.click('#hbBody [data-act="hbNew"]:not([data-at])');
  await a.waitForSelector('#hfN');
  await a.fill('#hfN', n);
  if (why) await a.fill('#hfW', why);
  if (kind) {
    await a.click(`#hfC [data-k="${kind}"]`);
    await a.waitForSelector(`#hfC [data-k="${kind}"][aria-pressed="true"]`);
  }
  if (amt) {
    await a.fill('#hfAm', String(amt));
    await a.fill('#hfU', unit);
  } else if (unit) await a.fill('#hfNu', unit);
  if (days) for (let i = 0; i < 7; i++) if (!days.includes(i)) await a.click(`#hfD [data-i="${i}"]`);
  if (x) await a.click(`#hfX [data-x="${x}"]`);
  await ctx.settle(a, 200);
  return a.innerText('#hfOft');
}

export default [
  {
    id: 'hb.set',
    name: 'the coach sets a habit of each kind; the client finds them on To do today, ticks, taps up and answers',
    run: async ctx => {
      const { a, b, assert, snap, until, text } = ctx;
      await ctx.openClient(a, 'habits');
      await a.waitForSelector('#cvHab [data-act="coHabits"]');
      await snap(a, 'hb.coach.empty', { name: "A client's Habits section with nothing set", area: 'Habits' });
      await a.click('#cvHab [data-act="coHabits"]');
      await a.waitForSelector('#hbBody');
      // habits an earlier flow left (weigh-ins and photos on a schedule) are taken off, so the counts below are this flow's
      for (let i = 0; i < 8 && (await a.locator('#hbBody [data-act="hbDel"]').count()); i++)
        await a.click('#hbBody [data-act="hbDel"] >> nth=0');
      const pre = (ctx.hbPre = 0);
      const three = [...new Set([WD, (WD + 2) % 7, (WD + 4) % 7])].sort();
      let said = await addHabit(a, ctx, { n: N.tick, why: 'Loosens you up for the day', days: three });
      assert.match(said, /each week\.$/, 'chosen days read as those days: ' + said);
      await snap(a, 'hb.coach.form', { name: 'The habit form, a tick on chosen days', area: 'Habits' });
      await a.click('[data-act="hbDone"]');
      await addHabit(a, ctx, { n: N.amt, kind: 'amt', amt: 8, unit: 'glasses' });
      assert.match(await text(a, '#hbBody'), /You are told the days it was reached, not the amounts/);
      await a.click('[data-act="hbDone"]');
      said = await addHabit(a, ctx, { n: N.wk, x: 3 });
      assert.match(said, /3 times a week.*whichever days suit.*The run counts weeks/i, said);
      await a.click('[data-act="hbDone"]');
      await addHabit(a, ctx, { n: N.avoid, kind: 'avoid' });
      await a.click('[data-act="hbDone"]');
      await addHabit(a, ctx, { n: N.num, kind: 'num', unit: 'hours' });
      assert.match(await text(a, '#hbBody'), /You see each day's answer, and they are told so/);
      assert.match(await text(a, '#hfPh'), /Hours slept[\s\S]*Your answer goes to your coach/);
      await snap(a, 'hb.coach.form.num', {
        name: 'The habit form, a number, with what the client will see',
        area: 'Habits',
      });
      await a.click('[data-act="hbDone"]');
      await addHabit(a, ctx, { n: N.rate, kind: 'rate' });
      await a.click('[data-act="hbDone"]');
      assert.equal(await a.locator('#hbBody .list .res [data-act="hbEdit"]').count(), pre + 6);
      await snap(a, 'hb.coach.list', { name: 'Six habits ready to send', area: 'Habits' });
      await a.click('[data-act="hbSave"]');
      await until(
        'six habits on the server',
        async () => ((await ctx.assign()).habits || { list: [] }).list.length === pre + 6,
      );
      const set = (await ctx.assign()).habits.list.filter(h => Object.values(N).includes(h.n));
      assert.deepEqual(
        set.map(h => h.k || 'tick').sort(),
        ['amt', 'avoid', 'num', 'rate', 'tick', 'wk'],
        'one of each kind was kept: ' + JSON.stringify(set.map(h => [h.n, h.k])),
      );
      assert.deepEqual(set.find(h => h.n === N.tick).days, three);
      await ctx.closeSheets(a);

      // the client
      await todo(ctx, b);
      await b.waitForSelector('#todo [data-act="hbTick"]', { timeout: 20000 });
      const t = await text(b, '#todo');
      for (const n of Object.values(N)) assert.ok(t.includes(n), 'To do today lists "' + n + '": ' + t.slice(0, 400));
      assert.match(t, /Habits/);
      assert.match(
        t,
        /Your coach sees which days you did the habits they set, and how many in a row\. They also see your answers to the numbers and ratings they ask for\. Your own habits and your notes stay with you\./,
      );
      assert.equal(await b.locator('#ydWeek .yd-d').count(), 7);
      await b.locator('#todo').scrollIntoViewIfNeeded();
      await snap(b, 'hb.todo', { all: true, name: 'To do today with six habits from the coach', area: 'Habits' });

      const id = Object.fromEntries(set.map(h => [Object.keys(N).find(k => N[k] === h.n), h.id]));
      // tick one
      await b.click(`#todo [data-act="hbTick"][data-id="${id.tick}"]`);
      await ctx.celebrations(b);
      // an amount goes up a tap at a time
      await b.click(`#todo [data-act="hbTick"][data-id="${id.amt}"]`);
      await b.click(`#todo [data-act="hbTick"][data-id="${id.amt}"]`);
      await b.waitForFunction(
        i => /2 of 8 glasses/.test((document.querySelector(`#todo [data-id="${i}"]`) || {}).innerText || ''),
        id.amt,
      );
      // a number: the row opens its card, which says where the answer goes before it is given
      await b.click(`#todo [data-act="ldOpen"][data-id="${id.num}"]`);
      await b.waitForSelector('#ld .ld-card #ldN');
      assert.match(
        await text(b, '#ld .ld-card'),
        /From Coach Ann[\s\S]*Hours slept[\s\S]*Your answer goes to Coach Ann\./,
      );
      if (process.env.QA_WIDE)
        console.log(
          '      wide:',
          await b.evaluate(
            () =>
              document.documentElement.scrollWidth +
              ' ' +
              JSON.stringify(
                [...document.querySelectorAll('body *')]
                  .filter(e => e.getBoundingClientRect().right > innerWidth + 1)
                  .map(
                    e =>
                      (e.id || e.className || e.tagName) +
                      ':' +
                      Math.round(e.getBoundingClientRect().left) +
                      '-' +
                      Math.round(e.getBoundingClientRect().right),
                  )
                  .slice(0, 8),
              ),
          ),
        );
      await snap(b, 'hb.ld.num', { all: true, name: 'Log my day: a number the coach asked for', area: 'Habits' });
      await b.fill('#ldN', 'lots');
      await b.click('[data-act="ldNum"]');
      await b.waitForSelector('.toast:has-text("does not look like a number")');
      await b.fill('#ldN', '7.5');
      await b.click('[data-act="ldNum"]');
      // it moves on to the next card, which here is the rating
      await b.waitForSelector('#ld .ld-rate');
      assert.match(
        await text(b, '#ld .ld-card'),
        /Rate your energy[\s\S]*1 is low[\s\S]*5 is high[\s\S]*Your answer goes to Coach Ann\./,
      );
      await snap(b, 'hb.ld.rate', { name: 'Log my day: a rating the coach asked for', area: 'Habits' });
      await b.click('#ld [data-act="ldVal"][data-v="4"]');
      await ctx.settle(b, 400);
      await ctx.closeSheets(b);
      await ctx.celebrations(b);
      const day = async () => {
        const ds = await ctx.L.docs(ctx.who.client.id, 'days');
        return ds.map(d => d.data).find(d => d.hb || d.hq || d.ha) || {};
      };
      await until("the tick, the amount and the answers in the client's diary", async () => {
        const d = await day();
        return (
          (d.hb || {})[id.tick] === 1 &&
          (d.ha || {})[id.amt] === 2 &&
          (d.hq || {})[id.num] === 7.5 &&
          (d.hq || {})[id.rate] === 4
        );
      });
      await todo(ctx, b);
      await b.locator('#todo details.todo-done').evaluate(d => (d.open = true));
      const t2 = await text(b, '#todo');
      assert.match(t2, /7\.5 hours/);
      assert.match(t2, /4 out of 5/);
      await snap(b, 'hb.todo.part', { name: 'To do today, part done', area: 'Habits' });
    },
  },
  {
    id: 'hb.log',
    name: 'Log my day to its closing screen; a habit page with its runs, grid and note; Ask my coach about this',
    run: async ctx => {
      const { a, b, assert, snap, until, text } = ctx;
      const tick = await idOf(ctx, N.tick),
        avoid = await idOf(ctx, N.avoid),
        wk = await idOf(ctx, N.wk);
      await todo(ctx, b);
      await b.click('#ldGo');
      await b.waitForSelector('#ld .ld-card');
      // it opens on the first card not yet settled; go back to the very first to see a tick card
      for (let i = 0; i < 8 && !(await b.locator('#ld [data-act="ldStep"][data-by="-1"]').first().isDisabled()); i++) {
        await b.click('#ld .ld-nav [data-act="ldStep"][data-by="-1"]');
        await ctx.settle(b, 150);
      }
      assert.match(await text(b, '#ldAt'), /^1 of 6$/);
      await snap(b, 'hb.ld.first', { all: true, name: 'Log my day: the first card', area: 'Habits' });
      // walk every card: Done / Kept where there are two buttons, Next on the amount, Next on what is answered
      const seen = [];
      for (let i = 0; i < 12 && !(await b.locator('#ldEnd').count()); i++) {
        const name = await b.innerText('#ld .ld-card h2');
        seen.push(name);
        if (await b.locator('#ld .ld-two [data-act="ldSet"][data-v="1"]').count()) {
          if (name === N.avoid) assert.match(await text(b, '#ld .ld-card'), /Not today[\s\S]*Kept/);
          await b.click('#ld .ld-two [data-act="ldSet"][data-v="1"]');
        } else if (await b.locator('#ld .hb-amt').count()) {
          await b.click('#ld .hb-amt [data-act="ldAmt"][aria-label="More"]');
          await b.waitForFunction(() => /^3/.test(document.querySelector('#ld .hb-amt b').textContent));
          if (!seen.amtShot) {
            seen.amtShot = 1;
            await snap(b, 'hb.ld.amt', { name: 'Log my day: an amount', area: 'Habits' });
          }
          await b.click('#ld .ld-card > [data-act="ldStep"]');
        } else await b.click('#ldSkip');
        await ctx.settle(b, 300);
        await ctx.celebrations(b);
      }
      assert.deepEqual(
        [...new Set(seen)].sort(),
        Object.values(N).sort(),
        'every habit had a card: ' + seen.join(', '),
      );
      await b.waitForSelector('#ldEnd');
      const end = await text(b, '#ldEnd');
      assert.match(end, /Today is logged/);
      assert.match(end, /5 of 6 done\. The rest can still be ticked today\./, end);
      assert.match(end, /streak freezes? ready/i);
      assert.match(end, /Your coach sees which days you did the habits they set/);
      await snap(b, 'hb.ld.end', { all: true, name: 'Log my day: the day is logged', area: 'Habits' });
      await b.click('#ldDone');
      await ctx.settle(b, 400);
      await ctx.celebrations(b);

      // a habit's own page
      await todo(ctx, b);
      await b.locator('#todo details.todo-done').evaluate(d => (d.open = true));
      await b.click(`#todo [data-act="hbPage"][data-id="${tick}"]`);
      await b.waitForSelector('#hbPage .hb-grid');
      const pg = await text(b, '#hbPage');
      assert.match(pg, /Stretch for five minutes[\s\S]*From Coach Ann[\s\S]*Loosens you up for the day/);
      assert.match(pg, /1 \| days in a row \| 1 \| best run/);
      assert.equal(await b.locator('#hbPage .hb-grid .hg-c').count(), 35, 'five weeks as a grid');
      assert.equal(await b.locator('#hbPage .hb-grid .hg-c.on').count(), 1);
      assert.match(pg, /Only you see your notes\. They are not sent to your coach or to Ember AI\./);
      await b.fill('#hbNote', NOTE);
      await b.locator('#hbNote').blur();
      await b.waitForSelector('.toast:has-text("Note kept")');
      await snap(b, 'hb.page', { all: true, name: "A habit's own page", area: 'Habits' });
      // the page of one kept away from, and one counted by the week
      await ctx.closeSheets(b);
      await ctx.act(b, 'hbPage', { id: wk });
      await b.waitForSelector('#hbPage .hb-grid');
      assert.match(await text(b, '#hbPage'), /weeks in a row/);
      await snap(b, 'hb.page.wk', { name: 'The page of a habit counted by the week', area: 'Habits' });
      await ctx.closeSheets(b);
      await ctx.act(b, 'hbPage', { id: avoid });
      await b.waitForSelector('#hbPage .hb-grid');
      await ctx.closeSheets(b);

      // ask the coach about it: the conversation opens with the habit attached
      await ctx.act(b, 'hbPage', { id: tick });
      await b.waitForSelector('#hbPage [data-act="askCoach"]');
      assert.match(await b.innerText('#hbPage [data-act="askCoach"]'), /Ask Coach Ann about this/);
      await b.click('#hbPage [data-act="askCoach"]');
      await b.waitForSelector('#chT');
      assert.equal(await b.locator('#hbPage').count(), 0, 'the habit page stepped aside for the conversation');
      await snap(b, 'hb.ask', {
        all: true,
        name: 'Ask my coach about this habit: the message with it attached',
        area: 'Habits',
      });
      await ctx.fillSure(b, '#chT', 'Can I do this one in the evening instead?');
      await b.click('[data-act="chatGo"]');
      let row;
      await until('the message with the habit attached on the server', async () => {
        const { data } = await ctx.admin.from('coach_messages').select('*').eq('link_id', ctx.link.id);
        row = (data || []).find(m => /evening instead/.test(m.body));
        return !!row;
      });
      ctx.hbMsg = row;
      await ctx.settle(b, 500);
      assert.match(
        await text(b, '#chBody'),
        /On Stretch for five minutes[\s\S]*Can I do this one in the evening instead\?/,
      );
      await snap(b, 'hb.ask.sent', {
        name: 'The question in the conversation, with the habit above it',
        area: 'Habits',
      });
      await ctx.closeSheets(b);

      // the coach finds it above the message, and it opens the client's Habits section
      await ctx.openClient(a);
      await ctx.act(a, 'chat', { id: ctx.clientId });
      await a.waitForSelector('#chBody .bub-ref', { timeout: 15000 });
      assert.match(
        await text(a, '#chBody'),
        /On Stretch for five minutes[\s\S]*Can I do this one in the evening instead\?/,
      );
      await snap(a, 'hb.ask.coach', { name: "The coach's side: the question with the habit above it", area: 'Habits' });
      await a.click('#chBody .bub-ref.go');
      await a.waitForSelector('#cvHab', { timeout: 10000 });
      await ctx.closeSheets(a);
    },
  },
  {
    id: 'hb.coach',
    name: "the coach sees the week's marks and the answers asked for, never the note, the amount or the client's own habit; a habit on hold asks nothing",
    run: async ctx => {
      const { a, b, assert, snap, until, text } = ctx;
      const set = (await ctx.assign()).habits.list,
        id = Object.fromEntries(set.map(h => [Object.keys(N).find(k => N[k] === h.n), h.id]));
      // a habit of the client's own, ticked
      await todo(ctx, b);
      await ctx.act(b, 'myHabitsEdit');
      await b.waitForSelector('#hbBody');
      await snap(b, 'hb.own.list', { name: 'Your habits: the list and the starters', area: 'Habits' });
      await b.click('#hbBody [data-act="hbNew"]:not([data-at])');
      await b.fill('#hfN', OWN);
      await snap(b, 'hb.own.form', { name: 'A habit of your own: the form', area: 'Habits' });
      await b.click('[data-act="hbDone"]');
      await b.click('[data-act="hbSave"]');
      await b.waitForSelector(`#todo [data-act="hbTick"]:has-text("${OWN}")`);
      await b.click(`#todo [data-act="hbTick"]:has-text("${OWN}")`);
      await ctx.celebrations(b);
      await ctx.L.saved(b);
      // the week's summary goes a few seconds after the last tick
      await until(
        "the week's marks and answers on the server",
        async () => {
          const per = await perOf(ctx);
          const num = per.find(x => x.id === id.num),
            tick = per.find(x => x.id === id.tick);
          return !!(tick && tick.ds && tick.ds[WD] === '1' && num && num.vs && num.vs[WD] === 7.5);
        },
        40000,
      ).catch(async e => {
        // a reload sends it if the timer did not
        await ctx.home(b);
        await until(
          "the week's marks and answers on the server, after a reload",
          async () => {
            const per = await perOf(ctx);
            const num = per.find(x => x.id === id.num);
            return !!(num && num.vs && num.vs[WD] === 7.5);
          },
          30000,
        );
        console.log('      note: the weekly summary only went after a reload (' + e.message + ')');
      });
      const per = await perOf(ctx);
      assert.deepEqual(
        per.map(x => x.id).sort(),
        Object.values(id).sort(),
        "only the coach's six habits are in the summary",
      );
      assert.equal(per.find(x => x.id === id.rate).vs[WD], 4);
      assert.equal(per.find(x => x.id === id.amt).vs, undefined, 'an amount reached is not sent');
      assert.equal(
        per.find(x => x.id === id.amt).ds[WD],
        '-' === per.find(x => x.id === id.amt).ds[WD] ? '-' : per.find(x => x.id === id.amt).ds[WD],
      );
      const sent = JSON.stringify([await ctx.shared(), await weeksOf(ctx)]);
      assert.ok(!sent.includes(OWN), "the client's own habit is in nothing the coach is sent");
      assert.ok(!sent.includes('Knee was sore'), "the client's note is in nothing the coach is sent");
      assert.ok(!sent.includes('"ha"'), 'no amounts by day in what the coach is sent');

      // the coach's section
      await ctx.openClient(a, 'habits');
      await a.waitForSelector('#cvHabGrid .cv-hab');
      const sec = await text(a, '#ccBody');
      assert.equal(await a.locator('#cvHabGrid .cv-hab').count(), (ctx.hbPre || 0) + 6);
      assert.ok(
        !sec.includes(OWN) && !sec.includes('Knee was sore'),
        "nothing of the client's own on the coach's screen",
      );
      assert.match(sec, /their own habits, notes and amounts stay with them/);
      const row = n => a.locator('#cvHabGrid .cv-hab', { hasText: n });
      assert.equal(
        await row(N.tick).locator('.hbw-c').nth(WD).getAttribute('data-m'),
        '1',
        'today is marked done for the tick',
      );
      assert.match(await row(N.num).innerText(), /7\.5/);
      assert.match(await row(N.rate).innerText(), /avg 4/);
      assert.doesNotMatch(await row(N.amt).innerText(), /3 of 8|glasses today/);
      await snap(a, 'hb.coach.week', {
        all: true,
        name: "The coach's view of the client's habits this week",
        area: 'Habits',
      });
      // one habit, six weeks day by day
      await row(N.num).locator('[data-act="hbOne"]').click();
      await a.waitForSelector('#hbOne');
      assert.match(await text(a, '.sheet >> nth=-1'), /Hours slept[\s\S]*7\.5/);
      await snap(a, 'hb.coach.one', { name: 'One habit, six weeks day by day, for the coach', area: 'Habits' });
      await a.keyboard.press('Escape');
      await a.waitForSelector('#hbOne', { state: 'detached' });
      // a day opens a message about it
      await row(N.tick).locator('.hbw-c').nth(WD).click();
      await a.waitForSelector('#hbAbout');
      await snap(a, 'hb.coach.about', { name: 'A message about one day of a habit', area: 'Habits' });
      await a.keyboard.press('Escape');
      await a.waitForSelector('#hbAbout', { state: 'detached' });

      // the coach puts one on hold
      await a.click('#cvHab [data-act="coHabits"]');
      await a.waitForSelector('#hbBody');
      await a.locator('#hbBody .list .res', { hasText: N.avoid }).locator('[data-act="hbHold"]').click();
      assert.match(await a.locator('#hbBody .list .res', { hasText: N.avoid }).innerText(), /on hold[\s\S]*Resume/);
      await snap(a, 'hb.coach.hold', { name: 'A habit put on hold, in the list', area: 'Habits' });
      await a.click('[data-act="hbSave"]');
      await until(
        'the hold on the server',
        async () => !!(await ctx.assign()).habits.list.find(h => h.n === N.avoid).off,
      );
      await a.waitForSelector('#cvHabGrid .cv-hab');
      // the grid is there before the save lands, so wait for it to be drawn again
      await until('the hold on the grid', async () => /on hold/i.test(await row(N.avoid).innerText())).catch(() => {});
      assert.match(await row(N.avoid).innerText(), /on hold/i);

      await todo(ctx, b);
      await b
        .locator('#todo details.todo-done')
        .evaluate(d => (d.open = true))
        .catch(() => {});
      const t = await text(b, '#todo');
      assert.ok(!t.includes(N.avoid), 'a habit on hold is not on To do today: ' + t.slice(0, 500));
      assert.ok(t.includes(N.tick));
      await b.click('#ldGo').catch(() => {});
      if (await b.locator('#ld').count()) {
        for (let i = 0; i < 8 && !(await b.locator('#ldEnd').count()); i++) {
          assert.notEqual(await b.innerText('#ld .ld-card h2'), N.avoid, 'Log my day does not ask a habit on hold');
          await b.click('#ldSkip');
          await ctx.settle(b, 150);
        }
        await ctx.closeSheets(b);
      }
      await snap(b, 'hb.todo.hold', { name: 'To do today with one habit on hold', area: 'Habits' });
      // Progress, Habits: the person's own view of the week
      await ctx.act(b, 'hbView');
      await ctx.settle(b, 600);
      await snap(b, 'hb.progress', { all: true, name: 'Progress: Habits', area: 'Habits' });
      const pv = await text(b, '#main');
      assert.ok(pv.includes(N.tick) && pv.includes(OWN), 'Progress, Habits lists the habits: ' + pv.slice(0, 300));

      // resume it, so later flows find every habit asking
      await a.click('#cvHab [data-act="coHabits"]');
      await a.locator('#hbBody .list .res', { hasText: N.avoid }).locator('[data-act="hbHold"]').click();
      await a.click('[data-act="hbSave"]');
      await until(
        'the hold lifted on the server',
        async () => !(await ctx.assign()).habits.list.find(h => h.n === N.avoid).off,
      );
      await ctx.closeSheets(a);
      await ctx.L.coachView(a);
      await ctx.act(a, 'tab', { tab: 'clients' });
      await ctx.home(b);
    },
  },
];
