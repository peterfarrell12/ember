// Messages, both ends: the coach writes, the client's chat button and Today say so, the client reacts, replies to
// that one message and sends a run; the coach sees Seen and reacts back. A message about one meal. Then the
// client's notification settings for their coach.
const msgs = async ctx =>
  (await ctx.admin.from('coach_messages').select('*').eq('link_id', ctx.link.id).order('id')).data || [];
const send = async (ctx, pg, t) => {
  await ctx.fillSure(pg, '#chT', t);
  await pg.click('[data-act="chatGo"]');
  await ctx.until('"' + t.slice(0, 30) + '" on the server', async () => (await msgs(ctx)).some(m => m.body === t));
  await ctx.settle(pg, 250);
};
const bub = t => `#chBody .bub:has-text("${t}") >> nth=0`;
const LONG =
  'Long one, sorry. Saturday I was at my sister’s for dinner and had no idea what was in half of it, so I logged it as best I could and it came out way over. Sunday I was back on plan but I only slept about five hours and the session felt heavy from the first set. Is it better to move tomorrow’s session to Wednesday or keep it and go lighter? Also the supermarket was out of the yoghurt you suggested, would https://www.example.com/products/high-protein-yoghurt-natural-500g?ref=coach-ann-list&utm_source=ember do instead';

export default [
  {
    id: 'msg.talk',
    name: 'the coach writes; the chat button counts it and Today shows it; a reaction, a reply to one message, a run, a long one; Seen',
    run: async ctx => {
      const { a, b, assert, snap, until, text } = ctx;
      await ctx.home(b);
      // a brand-new pair: the conversation before anything is said
      if (!(await msgs(ctx)).length) {
        await b.click('.tabs [data-tab="hub"]');
        await b.waitForSelector('#hubMsgs');
        assert.equal(await b.locator('#hubN:not(.hide)').count(), 0, 'no count on Hub with nothing unread');
        await b.click('#hubMsgs');
        await b.waitForSelector('#chBody');
        assert.match(await text(b, '#chBody'), /No messages yet\. Ask your coach anything about your plan\./);
        await snap(b, 'msg.empty', { all: true, name: 'The conversation before anything is said', area: 'Messages' });
        await ctx.closeSheets(b);
      }
      // the coach writes
      await ctx.L.fresh(a, true);
      await ctx.act(a, 'tab', { tab: 'clients' });
      await a.waitForSelector('[data-act="coClient"][data-id^="u:"]');
      await ctx.act(a, 'chat', { id: ctx.clientId });
      await a.waitForSelector('#chT');
      await send(ctx, a, 'Morning Bee, how did the weekend go?');
      assert.match(await text(a, '#chBody'), /Morning Bee, how did the weekend go\?[\s\S]*Sent/);

      // the client: the button counts it, Today's coach box says it
      await ctx.home(b);
      await b.waitForSelector('#hubN:not(.hide)', { timeout: 20000 });
      assert.equal((await b.innerText('#hubN')).trim(), '1');
      await b.click('.tabs [data-tab="hub"]');
      await b.waitForSelector('#hubMsgs');
      assert.match(await text(b, '#hubMsgs'), /Messages[\s\S]*Morning Bee, how did the weekend go\?/);
      assert.match(await b.title(), /\(1\)|1 /, 'the tab title carries the count: ' + (await b.title()));
      await snap(b, 'msg.today', {
        all: true,
        name: 'Hub: Messages with a new message, and the count on the tab',
        area: 'Messages',
      });

      await b.evaluate(() => (document.querySelector('#main').scrollTop = 0));
      await b.click('#hubMsgs');
      await b.waitForSelector(bub('Morning Bee'));
      await until("the client's read time on the server", async () =>
        ((await ctx.admin.from('coach_reads').select('user_id').eq('link_id', ctx.link.id)).data || []).some(
          r => r.user_id === ctx.who.client.id,
        ),
      );
      // press and hold (a right-click here): Ember's own five icons, then Reply and Copy
      await b.click(bub('Morning Bee'), { button: 'right' });
      await b.waitForSelector('.rx-menu');
      assert.equal(await b.locator('.rx-menu [data-act="chReact"]').count(), 5);
      const menu = await b.innerHTML('.rx-menu');
      assert.doesNotMatch(menu, /\p{Extended_Pictographic}/u, "the reactions are icons of Ember's own, never emoji");
      assert.equal(
        await b.locator('.rx-menu [data-act="chReact"] svg').count(),
        4,
        'four drawn icons and the question mark',
      );
      await snap(b, 'msg.menu', { all: true, name: 'A message held: react, reply or copy', area: 'Messages' });
      if (!(await b.locator('.rx-menu').count())) await b.click(bub('Morning Bee'), { button: 'right' });
      await b.click('.rx-menu [data-act="chReact"][data-k="heart"]');
      await b.waitForSelector(bub('Morning Bee') + ' >> .rx');
      const first = (await msgs(ctx)).find(m => /Morning Bee/.test(m.body));
      await until('the reaction on the server', async () =>
        ((await ctx.admin.from('coach_reactions').select('*').eq('message_id', first.id)).data || []).some(
          r => r.user_id === ctx.who.client.id && r.kind === 'heart',
        ),
      );
      // a reply to that one message
      await b.click(bub('Morning Bee'), { button: 'right' });
      await b.click('.rx-menu [data-act="chReply"]');
      await b.waitForSelector('#chReply .ch-rp');
      assert.match(await text(b, '#chReply'), /Replying to Morning Bee, how did the weekend go\?/);
      await send(ctx, b, 'Good, mostly. Ate out on Saturday.');
      const rep = (await msgs(ctx)).find(m => /Ate out on Saturday/.test(m.body));
      assert.equal(rep.ref && rep.ref.k, 'msg', 'the reply names the message it answers: ' + JSON.stringify(rep.ref));
      assert.match(
        await text(b, '#chBody'),
        /Morning Bee, how did the weekend go\? \| Good, mostly\. Ate out on Saturday\./,
      );
      // a few in a row are one run of bubbles
      await send(ctx, b, 'Back on it Sunday.');
      await send(ctx, b, 'Slept badly though.');
      assert.ok(
        await b
          .locator(bub('Slept badly though.'))
          .evaluate(e => e.classList.contains('run') && e.classList.contains('tail')),
      );
      assert.ok(
        await b
          .locator(bub('Back on it Sunday.'))
          .evaluate(e => e.classList.contains('run') && !e.classList.contains('tail')),
      );
      assert.match(await text(b, '#chBody'), /Slept badly though\. \| Sent/);
      // a long message with a link in it
      await send(ctx, b, LONG);
      const fit = await b.locator(bub('Long one, sorry')).evaluate(e => {
        const r = e.getBoundingClientRect(),
          p = e.querySelector('p');
        return {
          right: r.right,
          left: r.left,
          vw: innerWidth,
          spill: p.scrollWidth - p.clientWidth,
          a: e.querySelectorAll('a').length,
        };
      });
      assert.ok(
        fit.right <= fit.vw && fit.left >= 0 && fit.spill <= 1,
        'a long message with a long link stays inside the screen: ' + JSON.stringify(fit),
      );
      ctx.msgLinkIsLink = fit.a > 0;

      // the coach: the reaction, the reply with what it answers, and Seen once read
      await ctx.L.fresh(a, true);
      await ctx.act(a, 'tab', { tab: 'clients' });
      await a.waitForSelector('[data-act="coClient"][data-id^="u:"]');
      await snap(a, 'msg.coach.list', { name: "The coach's clients with an unread message", area: 'Messages' });
      await ctx.act(a, 'chat', { id: ctx.clientId });
      await a.waitForSelector(bub('Slept badly though.'));
      await a.waitForSelector(bub('Morning Bee') + ' >> .rx');
      assert.match(
        await text(a, '#chBody'),
        /Morning Bee, how did the weekend go\? \| Good, mostly\. Ate out on Saturday\./,
      );
      await a.click(bub('Slept badly though.'), { button: 'right' });
      await a.click('.rx-menu [data-act="chReact"][data-k="up"]');
      await a.waitForSelector(bub('Slept badly though.') + ' >> .rx');
      await send(ctx, a, 'Keep the session, go lighter. That yoghurt is fine.');
      await snap(a, 'msg.coach.chat', { name: "The coach's side of the conversation", area: 'Messages' });

      // the client, with the conversation still open: the reaction and the reply arrive by themselves, and the
      // coach's last message is read, so the coach sees Seen
      await b.waitForSelector(bub('Keep the session'), { timeout: 15000 });
      await b.waitForSelector(bub('Slept badly though.') + ' >> .rx', { timeout: 15000 });
      await a.waitForSelector('#chBody .ch-seen', { timeout: 20000 });
      await send(ctx, b, 'Will do, thanks.');
      await b.waitForSelector('#chBody .ch-seen', { timeout: 20000 });
      await snap(b, 'msg.chat', {
        all: true,
        name: 'The conversation with the coach: runs, a reply, reactions, Seen',
        area: 'Messages',
      });
      // the bottom of the conversation as it sits on a phone, not stretched tall
      await b.screenshot({ path: ctx.out + '/shots/cl.msg.chat.foot@390-light.jpg', type: 'jpeg', quality: 72 });
      await ctx.closeSheets(b);
      await ctx.closeSheets(a);
      await ctx.home(b);
      assert.equal(await b.locator('#hubN:not(.hide)').count(), 0, 'nothing unread once read');
      await b.click('.tabs [data-tab="hub"]');
      assert.match(await text(b, '#hubMsgs'), /You: Will do, thanks\./);
      await snap(b, 'msg.today.read', { name: 'Hub with nothing new', area: 'Messages' });
    },
  },
  {
    id: 'msg.meal',
    name: 'Ask my coach about this, from a logged meal: the meal is attached and the coach opens it from the line above',
    run: async ctx => {
      const { a, b, assert, snap, until, text } = ctx;
      await ctx.home(b);
      await ctx.act(b, 'quick', {});
      await b.waitForSelector('#qaK');
      await b.fill('#qaK', '520');
      await b.fill('#qaP', '38');
      await b.fill('#qaN', 'Chicken wrap from the deli');
      await b.click('[data-act="quickGo"]');
      await ctx.celebrations(b);
      await ctx.closeSheets(b);
      await b.click('.tabs [data-tab="nutrition"]');
      await b.waitForSelector('#main [data-act="editEntry"]:has-text("Chicken wrap")', { timeout: 15000 });
      await b.click('#main [data-act="editEntry"]:has-text("Chicken wrap")');
      await b.waitForSelector('.sheet [data-act="askCoach"]');
      await snap(b, 'msg.meal.sheet', { name: 'A logged meal, with Ask my coach about this', area: 'Messages' });
      await b.click('.sheet [data-act="askCoach"]');
      await b.waitForSelector('#chReply .ch-rp');
      assert.match(await text(b, '#chReply'), /About Chicken wrap from the deli/);
      await send(ctx, b, 'Was this a fair guess for a deli wrap?');
      const m = (await msgs(ctx)).find(x => /fair guess/.test(x.body));
      assert.equal(m.ref.k, 'meal');
      assert.equal(m.ref.n, 'Chicken wrap from the deli');
      assert.match(
        await text(b, '#chBody'),
        /On Chicken wrap from the deli, [^|]*\| Was this a fair guess for a deli wrap\?/,
      );
      await snap(b, 'msg.meal.sent', {
        name: 'The question in the conversation with the meal above it',
        area: 'Messages',
      });
      // the line above it takes the client back to that day
      await b.click(bub('fair guess') + ' >> .bub-ref.go');
      await ctx.settle(b, 500);
      await ctx.closeSheets(b);
      await ctx.L.saved(b);
      await until(
        "the meal in the client's shared copy",
        async () => JSON.stringify(((await ctx.shared()).view || {}).days || {}).includes('Chicken wrap from the deli'),
        40000,
      ).catch(async () => {
        await ctx.home(b);
        await until("the meal in the client's shared copy, after a reload", async () =>
          JSON.stringify(((await ctx.shared()).view || {}).days || {}).includes('Chicken wrap from the deli'),
        );
      });

      // the coach: the line above the message opens that day's diary on the client's page
      await ctx.L.fresh(a, true);
      await ctx.act(a, 'tab', { tab: 'clients' });
      await a.waitForSelector('[data-act="coClient"][data-id^="u:"]');
      await ctx.act(a, 'chat', { id: ctx.clientId });
      await a.waitForSelector(bub('fair guess') + ' >> .bub-ref.go');
      assert.match(await a.innerText(bub('fair guess') + ' >> .bub-ref'), /On Chicken wrap from the deli, /);
      await a.click(bub('fair guess') + ' >> .bub-ref.go');
      await a.waitForSelector('#ccBody', { timeout: 15000 });
      await ctx.settle(a, 800);
      assert.match(await text(a, '#ccBody'), /Chicken wrap from the deli/, "the client's diary for that day is open");
      await snap(a, 'msg.meal.coach', {
        name: 'From the line above the message: the meal in the client’s diary',
        area: 'Messages',
      });
      // and the coach's comment on the meal shows under it for the client
      // the wrap's own Comment button: earlier flows can leave other meals on the same day (a meal plan's dinner)
      const wrapCmt = '#ccBody [data-act="cmtOn"][data-k="meal"][data-n="Chicken wrap from the deli"]';
      if (await a.locator(wrapCmt).count()) {
        await a.click(wrapCmt + ' >> nth=0');
        await a.waitForSelector('#cmtT');
        await a.fill('#cmtT', 'Fair guess. Ask for no mayo next time.');
        await a.click('#cmtGo');
        await until('the comment on the server', async () =>
          (await msgs(ctx)).some(x => /no mayo/.test(x.body) && x.ref && x.ref.k === 'meal'),
        );
        await ctx.closeSheets(a);
        await ctx.home(b);
        await ctx.act(b, 'tab', { tab: 'nutrition' }); // the diary, and so a comment on a meal, is on Nutrition
        await b.waitForSelector('#main .cmt', { timeout: 20000 });
        assert.match(
          await text(b, '#main'),
          /Chicken wrap from the deli[\s\S]*Coach Ann Fair guess\. Ask for no mayo next time\./,
        );
        await b.locator('#main .cmt').scrollIntoViewIfNeeded();
        await snap(b, 'msg.meal.comment', {
          name: "The coach's comment under the meal on Nutrition",
          area: 'Messages',
        });
        // read, so nothing is left unread for the flows that follow
        await b.click('#main .cmt');
        await b.waitForSelector('#chBody .bub');
        await ctx.settle(b, 800);
        await ctx.closeSheets(b);
      } else ctx.noCmt = true;
      await ctx.closeSheets(a);
      await ctx.L.coachView(a);
      await ctx.act(a, 'tab', { tab: 'clients' });
      await ctx.home(b);
    },
  },
  {
    id: 'msg.meal.food',
    name: 'Ask my coach about this is also on a food logged from the food list, not only on a quick add',
    run: async ctx => {
      const { b, assert, snap } = ctx;
      await ctx.home(b);
      await b.click('.fab[data-act="add"], #chipAdd:not(.hide), .sb-log');
      await b.click('#quickAdd .qa-t[data-to="add"]', { timeout: 1500 }).catch(() => {});
      await b.waitForSelector('#addCuts');
      await b.click('#addCuts [data-k="snack"]');
      await b.waitForSelector('#cutList .qadd');
      await b.click('#cutList .qadd >> nth=0');
      await b.waitForSelector('#addFoot:not(.hide)');
      await ctx.celebrations(b);
      await b.click('#addFoot [data-act="close"]');
      await ctx.celebrations(b);
      await ctx.closeSheets(b);
      await b.click('.tabs [data-tab="nutrition"]');
      const rows = b.locator('#main [data-act="editEntry"]:not(:has-text("Chicken wrap"))');
      await rows.first().waitFor({ timeout: 15000 });
      await rows.first().click();
      await ctx.settle(b, 600);
      await snap(b, 'msg.food.sheet', { name: 'A food from the food list, opened from the diary', area: 'Messages' });
      const n = await b.locator('.sheet [data-act="askCoach"]').count();
      await ctx.closeSheets(b);
      await ctx.home(b);
      assert.equal(n, 1, 'a food logged from the food list offers "Ask my coach about this" in its sheet');
    },
  },
  {
    id: 'msg.push',
    name: "the client's notification settings for their coach: the kinds, quiet hours, what a message says; saved for that person",
    run: async ctx => {
      const { b, assert, snap, until, text } = ctx;
      const prefs = async () =>
        ((await ctx.admin.from('push_prefs').select('*').eq('user_id', ctx.who.client.id)).data || [])[0] || null;
      await ctx.home(b);
      await ctx.act(b, 'tab', { tab: 'settings' });
      await ctx.act(b, 'stGo', { sec: 'rem' });
      await b.waitForSelector('[data-act="pushFlip"][data-k="msg"]', { timeout: 15000 });
      const t = await text(b, '#main');
      assert.match(
        t,
        /From your coach[\s\S]*Your coach messages you[\s\S]*Your check-in is ready[\s\S]*On the day your coach set[\s\S]*A call with your coach starts within the hour/i,
      );
      assert.match(
        t,
        /Quiet hours[\s\S]*Anything in these hours waits until they end[\s\S]*Show what a message says[\s\S]*Off: a notification says who wrote, never what they wrote/,
      );
      assert.match(t, /A notification says who and what kind of thing, never a figure, a food or a weight\./);
      await b.locator('[data-act="pushFlip"][data-k="msg"]').scrollIntoViewIfNeeded();
      await snap(b, 'msg.push', {
        all: true,
        name: 'Settings, Reminders: notifications from your coach',
        area: 'Messages',
      });
      // this device: the row is there and says something sensible when it cannot be turned on here
      const here = await b.evaluate(() => {
        const g = [...document.querySelectorAll('.st-r, [id^="stPush"], #stNotify')].find(e =>
          /Notifications on this|While Ember is open/.test(e.innerText),
        );
        return g ? g.innerText.replace(/\s*\n+\s*/g, ' | ') : '';
      });
      console.log('      this device:', here);
      assert.ok(here.length > 20, 'the row for this device is there: ' + here);
      if (await b.locator('[data-act="pushHere"]').count()) {
        await b.click('[data-act="pushHere"]');
        await b.waitForSelector('.toast', { timeout: 8000 });
        console.log('      turning this device on said:', (await b.locator('.toast').allInnerTexts()).join(' / '));
        if ((await b.getAttribute('[data-act="pushHere"]', 'aria-checked')) === 'true') {
          await b.click('[data-act="pushHere"]');
          await ctx.settle(b, 800);
        }
      }
      // what a message says
      assert.equal(await b.getAttribute('[data-act="pushPrev"]', 'aria-checked'), 'false');
      await b.click('[data-act="pushPrev"]');
      await until('previews saved for the client', async () => ((await prefs()) || {}).previews === true);
      assert.match(await text(b, '#main'), /The first words show, on a locked screen too/);
      // a kind switched off
      await b.click('[data-act="pushFlip"][data-k="ckdue"]');
      await until('the kind saved as off', async () => (((await prefs()) || {}).kinds || {}).ckdue === 'off');
      // quiet hours: the end moved, then off
      await b.selectOption('select[data-k="to"]', '8');
      await until('quiet hours end saved', async () => ((await prefs()) || {}).quiet_to === 8);
      await b.click('[data-act="pushQuiet"]');
      await until('quiet hours off saved', async () => ((await prefs()) || {}).quiet === false);
      assert.match(await text(b, '#main'), /Off: notifications come at any hour/);
      assert.equal(await b.locator('select[data-k="from"]').count(), 0, 'the hours go when quiet hours are off');
      await snap(b, 'msg.push.changed', {
        name: 'Notifications: previews on, a kind off, quiet hours off',
        area: 'Messages',
      });
      // it is there after a reload
      await ctx.home(b);
      await ctx.act(b, 'tab', { tab: 'settings' });
      await ctx.act(b, 'stGo', { sec: 'rem' });
      await b.waitForSelector('[data-act="pushPrev"][aria-checked="true"]', { timeout: 15000 });
      assert.equal(await b.getAttribute('[data-act="pushFlip"][data-k="ckdue"]', 'aria-checked'), 'false');
      // and back as it was
      await b.click('[data-act="pushPrev"]');
      await b.click('[data-act="pushFlip"][data-k="ckdue"]');
      await b.click('[data-act="pushQuiet"]');
      await until('the settings back as they were', async () => {
        const p = (await prefs()) || {};
        return p.previews === false && p.quiet === true && (p.kinds || {}).ckdue !== 'off';
      });
      const p = await prefs();
      assert.equal(p.user_id, ctx.who.client.id);
      await ctx.home(b);
    },
  },
  {
    id: 'msg.news',
    name: 'Email me news from my coach: off until the client turns it on, a consent record each way, and nothing is queued',
    run: async ctx => {
      const { b, assert, snap, until, text } = ctx;
      const records = async () =>
        (await ctx.admin.from('email_consents').select('*').eq('ws', ctx.link.coach_id).order('id')).data || [];
      await ctx.home(b);
      await ctx.act(b, 'tab', { tab: 'settings' });
      await ctx.act(b, 'stGo', { sec: 'coach' });
      await b.waitForSelector('#stNews [data-act="newsFlip"]', { timeout: 15000 });
      assert.equal(await b.getAttribute('[data-act="newsFlip"]', 'aria-checked'), 'false', 'it starts off');
      assert.match(await text(b, '#stNews'), /Email me news from[\s\S]*Off\.[\s\S]*only if you turn this on/);
      assert.equal((await records()).length, 0, 'nothing is recorded before they choose');
      await snap(b, 'msg.news.off', { name: 'Settings, Your coach: Email me news, off', area: 'Messages' });
      await b.click('[data-act="newsFlip"]');
      await until('the consent recorded', async () => (await records()).length === 1);
      let r = (await records())[0];
      assert.deepEqual(
        [r.what, r.agreed, r.how, r.wording, r.detail.link],
        ['marketing', true, 'app', 'client-news-1', ctx.link.id],
      );
      await b.waitForSelector('[data-act="newsFlip"][aria-checked="true"]');
      assert.match(await text(b, '#stNews'), /On\.[\s\S]*Turn it off here, or from the link in any of those emails/);
      await snap(b, 'msg.news.on', { name: 'Settings, Your coach: Email me news, on', area: 'Messages' });
      // it is on after a reload, and off again adds a second record: the first is never changed
      await ctx.home(b);
      await ctx.act(b, 'tab', { tab: 'settings' });
      await ctx.act(b, 'stGo', { sec: 'coach' });
      await b.waitForSelector('[data-act="newsFlip"][aria-checked="true"]', { timeout: 15000 });
      await b.click('[data-act="newsFlip"]');
      await until('the withdrawal recorded', async () => (await records()).length === 2);
      r = (await records())[1];
      assert.deepEqual([r.agreed, r.how], [false, 'app']);
      assert.equal((await records())[0].agreed, true);
      const q = (await ctx.admin.from('email_queue').select('id')).data || [];
      assert.equal(q.length, 0, 'turning the switch on or off sends nothing');
      await ctx.home(b);
    },
  },
];
