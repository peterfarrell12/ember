// The client pass, groups: a group chat (shaped like Messages) and a journey (a page of its own for the coach, a
// row in To do today for the client). A second client, Cy, joins for these flows so there is another member to
// see, to report and to be hidden from; the last flow removes Cy again.
// Run: node test/qa/client.mjs --no-build --no-walk --flows groups --port 8814 --out /tmp/qc-library
const pad = n => String(n).padStart(2, '0');
const today = () => {
  const d = new Date();
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
};
const CHAT = 'Strength club',
  JOURNEY = 'Winter miles';

const groupOf = async (ctx, name) =>
  ((await ctx.admin.from('coach_groups').select('*').eq('coach_id', ctx.who.coach.id)).data || []).find(
    g => g.name === name,
  );
const membersOf = async (ctx, gid) =>
  (await ctx.admin.from('coach_group_members').select('*').eq('group_id', gid)).data || [];
const postsOf = async (ctx, gid) =>
  (await ctx.admin.from('coach_group_posts').select('*').eq('group_id', gid).order('id')).data || [];

/** A second client of the same coach, made once: Cy, sharing every area, joined by an invitation. */
async function cy(ctx) {
  if (ctx.c) return ctx.c;
  const { a, admin, L, who, APP, assert } = ctx;
  const p = (who.cy = { tag: 'cy', email: `qa-cy-${Date.now()}@example.test`, name: 'Cy' });
  const { data, error } = await admin.auth.admin.createUser({ email: p.email, email_confirm: true });
  if (error) throw error;
  p.id = data.user.id;
  const c = await L.signIn(p);
  await ctx.closeSheets(a);
  await L.fresh(a, true);
  await ctx.act(a, 'cgInvite');
  await a.waitForSelector('#ciFirst', { timeout: 15000 });
  if (
    await a
      .locator('#ciMe')
      .isVisible()
      .catch(() => false)
  )
    await a.fill('#ciMe', who.coach.name);
  await a.fill('#ciFirst', p.name);
  await a.click('#ciGo');
  await a.waitForSelector('#ciOut .sq-code', { timeout: 15000 });
  const code = (await a.innerText('#ciOut .sq-code')).trim();
  await ctx.closeSheets(a);
  // on a slow connection the invitation is read while they type their name: the box they are in keeps every letter
  await c.route('**/rpc/coach_invite_info', async r => {
    await new Promise(done => setTimeout(done, 1200));
    await r.continue();
  });
  await c.goto(APP + '#coach=' + code.toLowerCase());
  await c.waitForSelector('#cjBody', { timeout: 30000 });
  await c.fill('#cjName', '');
  await c.locator('#cjName').pressSequentially(p.name, { delay: 1500 });
  assert.match(await c.innerText('#cjBody'), new RegExp(who.coach.name), 'the invitation was read while they typed');
  assert.equal(await c.inputValue('#cjName'), p.name, 'the name typed as the invitation was read');
  await c.click('#cjGo');
  await c.click('[data-act="cgJoinNone"]');
  // Cy is not one of the two people a failed step photographs, so what their screen says is put in the error
  await c
    .waitForFunction(() => !document.querySelector('#cjBody'), null, { timeout: 20000 })
    .catch(async () => {
      const said = await c.evaluate(() =>
        [...document.querySelectorAll('#cjBody .banner, .toast, #cjGo')].map(x => x.outerHTML.slice(0, 200)).join(' '),
      );
      const { data } = await admin.from('coach_links').select('status, client_id').eq('code', code);
      throw new Error(`Cy could not join: ${said} | link ${JSON.stringify(data)} | ${c.qaErrors.join('; ')}`);
    });
  await ctx.settle(c, 800);
  if (await c.locator('#tgBody').count()) await L.targets(c, 'Male');
  await L.saved(c);
  await ctx.closeSheets(c);
  await ctx.until("Cy's link on the server", async () => {
    const { data } = await admin.from('coach_links').select('*').eq('coach_id', who.coach.id).eq('client_id', p.id);
    ctx.cyLink = (data || []).find(l => l.status === 'active');
    return !!ctx.cyLink;
  });
  ctx.c = c;
  return c;
}
/** the client reloads, and the list of their groups has come back from the server */
async function homeWith(ctx, pg, name) {
  await pg.goto(ctx.APP + '#today');
  await ctx.L.fresh(pg, false);
  await ctx.celebrations(pg);
  await pg
    .waitForFunction(
      n => {
        try {
          // eslint-disable-next-line no-undef
          return (CG.groups || []).some(g => g.name === n);
        } catch (e) {
          return true; // the app's own state is not reachable from here: fall back on the wait below
        }
      },
      name,
      { timeout: 20000 },
    )
    .catch(() => {});
  await ctx.settle(pg, 1500);
}
/** press and hold a message, as a finger would, and wait for its menu */
async function hold(pg, textOf) {
  const bub = pg.locator(`#gcBody .bub:has-text("${textOf}")`).last();
  await bub.scrollIntoViewIfNeeded();
  await bub.dispatchEvent('contextmenu');
  await pg.waitForSelector('.gc-menu', { timeout: 5000 });
}
const coachChat = async (ctx, name) => {
  const { a } = ctx;
  await ctx.closeSheets(a);
  await ctx.L.fresh(a, true);
  await ctx.act(a, 'tab', { tab: 'groups' });
  await a.waitForSelector(`[data-act="grOpen"]:has-text("${name}")`, { timeout: 20000 });
  await a.click(`[data-act="grOpen"]:has-text("${name}")`);
  await a.waitForSelector('#gc', { timeout: 15000 });
  await ctx.settle(a, 1200);
};
const say = async (pg, words) => {
  await pg.waitForSelector('#gcT', { timeout: 15000 });
  await pg.fill('#gcT', words);
  await pg.click('[data-act="gcSend"]');
  // it shows at once, still on its way (its id starts with a q), and is drawn again once the server has it
  await pg.waitForSelector(`#gcBody .bub:not([data-id^="q"]):has-text("${words}")`, { timeout: 15000 });
};

export default [
  {
    id: 'grp-chat',
    name: 'a group chat: the coach makes one and asks two clients; the client finds it in Messages, is told what others see, joins as "Bee B", writes, reacts, reports; the coach sees the chosen name and the report',
    run: async ctx => {
      const { a, b, assert, until, text, snap } = ctx;
      const c = await cy(ctx);
      // the coach: Group chats is shaped like Messages, a list and then the chat
      await ctx.closeSheets(a);
      await ctx.L.fresh(a, true);
      await ctx.act(a, 'tab', { tab: 'groups' });
      await a.waitForSelector('[data-act="grNew"]', { timeout: 20000 });
      await snap(a, 'coach.chats.empty', { name: 'The coach: Group chats, before the first', area: 'Groups' });
      await a.click('[data-act="grNew"] >> nth=0');
      await a.fill('#grN', CHAT);
      await a.click(`#grPick [data-act="grPickOne"]:has-text("${ctx.who.client.name}")`);
      await a.click('#grPick [data-act="grPickOne"]:has-text("Cy")');
      await snap(a, 'coach.chat.new', { name: 'The coach: a new group chat', area: 'Groups' });
      await a.click('[data-act="grSave"]');
      await until('the chat on the server, both asked', async () => {
        const g = await groupOf(ctx, CHAT);
        return !!g && (await membersOf(ctx, g.id)).filter(m => m.state === 'asked').length === 2;
      });
      const g = await groupOf(ctx, CHAT);
      assert.notEqual(g.kind, 'journey');
      await a.waitForSelector('#gcT', { timeout: 15000 });
      await say(a, 'Welcome, all. Say hello when you are in.');

      // the client: nothing about it on Today or in the Coach space; it is in Messages
      await homeWith(ctx, b, CHAT);
      assert.doesNotMatch(await text(b, '#main'), new RegExp(CHAT), 'a group chat is not a card on Today');
      await ctx.act(b, 'coachSpace');
      await b.waitForSelector('#csBody');
      assert.doesNotMatch(
        await text(b, '#csBody'),
        new RegExp(CHAT),
        'a group chat is in Messages, not in the Coach space',
      );
      await ctx.closeSheets(b);
      await ctx.act(b, 'msgHub');
      await b.waitForSelector(`[data-act="grInvite"]:has-text("${CHAT}")`, { timeout: 15000 });
      ctx.hub = await text(b, '.sheet >> nth=-1');
      assert.match(
        ctx.hub,
        /Coach Ann[\s\S]*Just the two of you[\s\S]*You are invited: Strength club[\s\S]*A group chat\. Join under a name you choose/,
      );
      await snap(b, 'chat.hub', {
        all: true,
        name: 'Messages: the coach, and an invitation to a group chat',
        area: 'Groups',
      });
      await b.click(`[data-act="grInvite"]:has-text("${CHAT}")`);
      await b.waitForSelector('#gjN');
      ctx.join = await text(b, '.sheet >> nth=-1');
      assert.match(
        ctx.join,
        /If you join[\s\S]*everyone in the group sees what you write and the photos you post there, under the name you choose[\s\S]*not your real name, or the food, weight or photos in your diary/i,
      );
      assert.equal(await b.inputValue('#gjN'), '', 'no name is filled in for them');
      await b.fill('#gjN', 'Bee B');
      await snap(b, 'chat.join', {
        all: true,
        name: 'Joining a group chat: what others will see, and the name',
        area: 'Groups',
      });
      await b.click('[data-act="grJoin"]');
      await b.waitForSelector('#gcT', { timeout: 15000 });
      await until('joined on the server under the chosen name', async () =>
        (await membersOf(ctx, g.id)).some(m => m.link_id === ctx.link.id && m.state === 'joined' && m.name === 'Bee B'),
      );
      await b.waitForSelector('#gcBody .bub:has-text("Welcome, all")', { timeout: 15000 });
      await say(b, 'Hello from me. First week done.');
      // a reaction to the coach's message
      await hold(b, 'Welcome, all');
      ctx.coachMenu = await text(b, '.gc-menu');
      assert.doesNotMatch(ctx.coachMenu, /Report/, "the coach's own message is not one to report to the coach");
      await b.click('.gc-menu [data-act="gcReact"] >> nth=0');
      await until('the reaction on the server', async () => {
        const ps = await postsOf(ctx, g.id);
        const { data } = await ctx.admin
          .from('coach_group_reacts')
          .select('*')
          .in(
            'post_id',
            ps.map(p => p.id),
          );
        return (data || []).length === 1;
      });

      // Cy joins as "Cy C" and writes something worth reporting
      await homeWith(ctx, c, CHAT);
      await ctx.act(c, 'msgHub');
      await c.click(`[data-act="grInvite"]:has-text("${CHAT}")`);
      await c.fill('#gjN', 'Cy C');
      await c.click('[data-act="grJoin"]');
      await c.waitForSelector('#gcT', { timeout: 15000 });
      await c.waitForSelector('#gcBody .bub:has-text("Hello from me")', { timeout: 15000 });
      const cySees = await text(c, '#gcBody');
      assert.match(cySees, /Bee B/, 'another member sees the chosen name');
      assert.doesNotMatch(cySees.replace(/Bee B/g, ''), /\bBee\b/, 'and never the real one');
      await say(c, 'Buy my fat burners, half price this week');

      await b.waitForSelector('#gcBody .bub:has-text("fat burners")', { timeout: 20000 });
      const beeSees = await text(b, '#gcBody');
      assert.match(beeSees, /Cy C/);
      await ctx.settle(b, 600);
      await snap(b, 'chat.open', { all: true, name: 'A group chat as a member', area: 'Groups' });
      await hold(b, 'fat burners');
      await snap(b, 'chat.menu', { name: 'Press and hold on a message in a group chat', area: 'Groups' });
      await b.click('.gc-menu [data-act="gcReport"]');
      await b.waitForSelector('#gqWhy');
      await b.fill('#gqWhy', 'Selling something');
      await snap(b, 'chat.report', { name: 'Reporting a message', area: 'Groups' });
      await b.click('[data-act="gcReportGo"]');
      await b.waitForFunction(() => !/fat burners/.test(document.querySelector('#gcBody')?.textContent || ''), null, {
        timeout: 10000,
      });
      await until('the report on the server', async () => {
        const ps = await postsOf(ctx, g.id);
        const { data } = await ctx.admin
          .from('coach_group_reports')
          .select('*')
          .in(
            'post_id',
            ps.map(p => p.id),
          );
        return (data || []).length === 1;
      });
      // the member's own page in the chat: their name here, how to leave
      await b.click('[data-act="gcTab"][data-t="you"]');
      await ctx.settle(b, 500);
      ctx.youTab = await text(b, '#grBody');
      assert.match(ctx.youTab, /Your name here \| Bee B/);
      await snap(b, 'chat.you', { name: 'A group chat: You', area: 'Groups' });
      await ctx.closeSheets(b);
      // Cy is not told
      await ctx.settle(c, 3000);
      assert.doesNotMatch(await text(c, '.sheet >> nth=-1'), /report/i, 'whoever wrote it is not told it was reported');
      await ctx.closeSheets(c);

      // the coach: the post under the chosen name, and the report
      await coachChat(ctx, CHAT);
      const coachSees = await text(a, '#gc');
      assert.match(coachSees, /Bee B[\s\S]*Hello from me/);
      assert.match(coachSees, /A message was reported\. Look at it/);
      await snap(a, 'coach.chat', { name: 'The coach: a group chat with a reported message', area: 'Groups' });
      await a.click('[data-act="gcReports"]');
      await a.waitForSelector('[data-act="gcRepKeep"]');
      ctx.reports = await text(a, '.sheet >> nth=-1');
      assert.match(ctx.reports, /Cy C[\s\S]*fat burners[\s\S]*Said: Selling something/);
      assert.doesNotMatch(ctx.reports, /Bee/, 'the sheet does not say who reported it');
      await snap(a, 'coach.chat.reports', { name: 'The coach: reported messages', area: 'Groups' });
      await a.click('[data-act="gcRepRemove"]');
      await until(
        'the reported message removed',
        async () => !(await postsOf(ctx, g.id)).some(p => /fat burners/.test(p.body)),
      );
      await ctx.closeSheets(a);
      await a.click('[data-act="gcTab"][data-t="details"]');
      await ctx.settle(a, 600);
      ctx.details = await text(a, '#main');
      assert.match(ctx.details, /Members[\s\S]*Bee B[\s\S]*Only you see real names/);
      await snap(a, 'coach.chat.details', { name: "The coach: a group chat's details", area: 'Groups' });
    },
  },
  {
    id: 'grp-coach-only',
    name: 'the coach makes the chat coach-only: the client can no longer write, is told why, and can still react',
    run: async ctx => {
      const { a, b, assert, until, text, snap } = ctx;
      const g = await groupOf(ctx, CHAT);
      assert.ok(g, 'the group chat from the flow before');
      // the client has the chat open while the coach changes it
      await homeWith(ctx, b, CHAT);
      await ctx.act(b, 'msgHub');
      await b.click(`[data-act="msgHubGo"]:has-text("${CHAT}")`);
      await b.waitForSelector('#gcT', { timeout: 15000 });
      await coachChat(ctx, CHAT);
      await a.click('[data-act="gcTab"][data-t="details"]');
      await a.click('[data-seg="grTalkNow"] [data-val="coach"]');
      await until('coach-only on the server', async () => (await groupOf(ctx, CHAT)).talk === 'coach');
      // within a few seconds the open chat says so
      const live = await b
        .waitForFunction(
          () =>
            !document.querySelector('#gcT') &&
            /writes here for now/.test(document.querySelector('.gc-f')?.textContent || ''),
          null,
          { timeout: 12000 },
        )
        .then(() => true)
        .catch(() => false);
      ctx.coachOnlyLive = live;
      if (!live) {
        // what happens when they try: said in a toast?
        await b.fill('#gcT', 'Am I still able to write?');
        await b.click('[data-act="gcSend"]');
        await ctx.settle(b, 1500);
        ctx.coachOnlyToast = (await b.locator('.toast').allInnerTexts()).join(' | ');
        await snap(b, 'chat.coachonly.stale', {
          name: 'A chat open while the coach made it coach-only',
          area: 'Groups',
        });
        await ctx.closeSheets(b);
        await homeWith(ctx, b, CHAT);
        await ctx.act(b, 'msgHub');
        await b.click(`[data-act="msgHubGo"]:has-text("${CHAT}")`);
      }
      await b.waitForSelector('.gc-f', { timeout: 15000 });
      await b.waitForFunction(
        () => /writes here for now/.test(document.querySelector('.gc-f')?.textContent || ''),
        null,
        { timeout: 15000 },
      );
      assert.equal(await b.locator('#gcT').count(), 0, 'no box to write in');
      assert.match(await text(b, '.gc-f'), /Only Coach Ann writes here for now\. You can react to anything\./);
      await snap(b, 'chat.coachonly', { all: true, name: 'A group chat only the coach writes in', area: 'Groups' });
      const n = (await postsOf(ctx, g.id)).length;
      await hold(b, 'Welcome, all');
      ctx.coachOnlyMenu = await text(b, '.gc-menu');
      await snap(b, 'chat.coachonly.menu', {
        name: 'Press and hold in a chat only the coach writes in',
        area: 'Groups',
      });
      // a reaction still goes
      await b.click('.gc-menu [data-act="gcReact"] >> nth=1');
      await ctx.settle(b, 1000);
      console.log(
        '      coach-only: the open chat changed by itself:',
        live,
        '| the menu offers:',
        ctx.coachOnlyMenu,
        '| toast on trying:',
        ctx.coachOnlyToast || '-',
      );
      assert.equal((await postsOf(ctx, g.id)).length, n);
      await ctx.closeSheets(b);
      assert.ok(
        live,
        'the open chat stops offering the box within a few seconds of the coach changing it' +
          (ctx.coachOnlyToast ? '; trying to send said: ' + ctx.coachOnlyToast : ''),
      );
    },
  },
  {
    id: 'grp-journey',
    name: "a journey: the coach starts one in four steps; the client finds it in the Coach space, joins privately, has a row in To do today that opens the map, moves by logging; privately keeps them off the other member's map; the coach sees who moved",
    run: async ctx => {
      const { a, b, assert, until, text, snap } = ctx;
      const c = await cy(ctx);
      await ctx.closeSheets(a);
      await ctx.L.fresh(a, true);
      await ctx.act(a, 'tab', { tab: 'journeys' });
      await a.waitForSelector('[data-act="jrNew"]', { timeout: 20000 });
      await a.click('[data-act="jrNew"] >> nth=0');
      await a.waitForSelector('#jrN');
      await a.fill('#jrN', JOURNEY);
      await snap(a, 'coach.journey.new1', { name: 'The coach: a new journey, the route', area: 'Journeys' });
      await a.click('[data-act="jrStep"][data-d="1"]');
      await a.fill('#jrS', today());
      await a.fill('#jrD', '14');
      await a.fill('#jrF', '300');
      await a.click('[data-act="jrStep"][data-d="1"]');
      ctx.jrCounts = await text(a, '#jrB');
      assert.match(ctx.jrCounts, /Behaviours only: weight lost or calories under a target never count/);
      await a.click('[data-act="jrStep"][data-d="1"]');
      await a.click(`#grPick [data-act="grPickOne"]:has-text("${ctx.who.client.name}")`);
      await a.click('#grPick [data-act="grPickOne"]:has-text("Cy")');
      await snap(a, 'coach.journey.new4', { name: 'The coach: a new journey, who it is for', area: 'Journeys' });
      await a.click('[data-act="jrSave"]');
      await until('the journey on the server, both asked', async () => {
        const j = await groupOf(ctx, JOURNEY);
        return !!j && j.kind === 'journey' && (await membersOf(ctx, j.id)).length === 2;
      });
      const j = await groupOf(ctx, JOURNEY);

      // the client: the invitation is in the Coach space (not in Messages), and nothing is on Today yet
      await homeWith(ctx, b, JOURNEY);
      // nothing in To do today before they join; the one place it is named is the strip at the foot of Overview
      // (Join a journey, 9 December 2026), which leads with a coach's invitation
      assert.doesNotMatch(
        await b.evaluate(() => (document.querySelector('#todo') || {}).innerText || ''),
        new RegExp(JOURNEY),
        'no row in To do today before they join',
      );
      assert.match(
        await text(b, '#fvJourney'),
        new RegExp(JOURNEY),
        'the invitation is the strip at the foot of Overview',
      );
      await ctx.act(b, 'msgHub');
      await b.waitForSelector('[data-act="msgHubGo"]');
      assert.doesNotMatch(await text(b, '.sheet >> nth=-1'), new RegExp(JOURNEY), 'a journey is not in Messages');
      await ctx.closeSheets(b);
      await ctx.act(b, 'coachSpace');
      await b.waitForSelector(`#csBody [data-act="grInvite"]:has-text("${JOURNEY}")`, { timeout: 15000 });
      await b.evaluate(() =>
        document.querySelector('#csBody [data-act="grInvite"]').scrollIntoView({ block: 'center' }),
      );
      await snap(b, 'journey.invited', { name: 'The Coach space: invited to a journey', area: 'Journeys' });
      await b.click(`#csBody [data-act="grInvite"]:has-text("${JOURNEY}")`);
      await b.waitForSelector('#gjN');
      ctx.jJoin = await text(b, '.sheet >> nth=-1');
      assert.match(
        ctx.jJoin,
        /Everyone on the journey sees the name you choose, your marker on the map and how you travel this week[\s\S]*Only habits count, never weight or calories/i,
      );
      assert.equal(
        await b.getAttribute('#gjP', 'aria-pressed'),
        'false',
        'travelling privately is not pre-chosen either way',
      );
      await b.fill('#gjN', 'Bee B');
      await b.click('#gjP');
      await snap(b, 'journey.join', {
        all: true,
        name: 'Joining a journey: what others see, the name, privately',
        area: 'Journeys',
      });
      await b.click('[data-act="grJoin"]');
      await b.waitForSelector('#grBody .gr-j', { timeout: 15000 });
      await until('joined privately on the server', async () =>
        (await membersOf(ctx, j.id)).some(
          m => m.link_id === ctx.link.id && m.state === 'joined' && m.private === true && m.name === 'Bee B',
        ),
      );
      await ctx.closeSheets(b);

      // something that counts: food logged today
      if (!(await ctx.L.docs(ctx.who.client.id, 'days')).some(d => d.id === today() && (d.data.e || []).length)) {
        await ctx.act(b, 'add', { meal: 'b' });
        await b.fill('#q', 'egg');
        await b.waitForSelector('[data-act="quickPick"]', { timeout: 15000 });
        await b.click('[data-act="quickPick"] >> nth=0');
        await ctx.settle(b, 800);
        await ctx.closeSheets(b);
        await ctx.celebrations(b);
      }
      await homeWith(ctx, b, JOURNEY);
      const mine = async link =>
        (
          (await ctx.admin.from('coach_group_days').select('*').eq('group_id', j.id).eq('link_id', link)).data || []
        ).reduce((n, r) => n + r.km, 0);
      await until("the client's day counted by the database", async () => (await mine(ctx.link.id)) >= 10, 30000);
      ctx.beeKm = await mine(ctx.link.id);

      // Today: one row in To do today, and no card
      await homeWith(ctx, b, JOURNEY);
      await b.waitForSelector(`#todo [data-act="grClient"]:has-text("${JOURNEY}")`, { timeout: 15000 });
      ctx.todoRow = await text(b, `#todo [data-act="grClient"]:has-text("${JOURNEY}")`);
      assert.match(ctx.todoRow, /Winter miles: \d+ km to .+ \| \d+ km so far/);
      const outside = await b.evaluate(n => {
        const m = document.querySelector('#main').cloneNode(true);
        m.querySelector('#todo')?.remove();
        return m.textContent.includes(n);
      }, JOURNEY);
      assert.equal(outside, false, 'the journey is a row in To do today and nowhere else on Today');
      await b.evaluate(() => document.querySelector('#todo').scrollIntoView({ block: 'start' }));
      await snap(b, 'journey.todo', { all: true, name: 'To do today with a journey under way', area: 'Journeys' });
      await b.click(`#todo [data-act="grClient"]:has-text("${JOURNEY}")`);
      await b.waitForSelector('#grBody .gr-j', { timeout: 15000 });
      await ctx.settle(b, 1500);
      ctx.jPage = await text(b, '#grBody');
      assert.match(ctx.jPage, new RegExp(ctx.beeKm + ' \\| km of 300'));
      assert.doesNotMatch(ctx.jPage, /\b(1st|2nd|3rd|rank|leader|ahead of|behind)\b/i, 'nobody is ranked');
      await snap(b, 'journey.page', { all: true, name: 'A journey as a member: the map', area: 'Journeys' });
      await b.evaluate(() => document.querySelector('#grBody svg')?.scrollIntoView({ block: 'center' }));
      await snap(b, 'journey.map', { all: true, name: "A journey's map", area: 'Journeys' });
      await b.click('[data-act="gcTab"][data-t="you"]');
      await ctx.settle(b, 800);
      ctx.jYouTab = /Your name here/.test(await text(b, '#grBody')); // checked in the flow after this one
      if (!ctx.jYouTab) {
        await ctx.closeSheets(b);
        await ctx.act(b, 'grClient', { id: j.id, t: 'you' });
        await b.waitForSelector('[data-act="grMe"]');
      }
      ctx.jYou = await text(b, '#grBody');
      assert.match(ctx.jYou, /On the others. map \| No, travelling privately/);
      await snap(b, 'journey.you', { name: 'A journey: You', area: 'Journeys' });
      await ctx.closeSheets(b);

      // Cy joins openly: Cy's map has Cy alone, and a count of who travels privately; never Bee's name
      await homeWith(ctx, c, JOURNEY);
      await ctx.act(c, 'coachSpace');
      await c.click(`#csBody [data-act="grInvite"]:has-text("${JOURNEY}")`);
      await c.fill('#gjN', 'Cy C');
      await c.click('[data-act="grJoin"]');
      await c.waitForSelector('#grBody .gr-j', { timeout: 15000 });
      await ctx.settle(c, 2500);
      ctx.cyPage = await text(c, '#grBody');
      assert.doesNotMatch(ctx.cyPage, /Bee/, "someone travelling privately is not on another member's map");
      assert.match(ctx.cyPage, /1 more travelling privately/);
      await snap(c, 'journey.other', {
        name: "Another member's map while the client travels privately",
        area: 'Journeys',
      });
      await ctx.closeSheets(c);
      // the client stops travelling privately: Cy now sees the chosen name, and only that
      await ctx.act(b, 'grClient', { id: j.id, t: 'you' });
      await b.waitForSelector('[data-act="grMe"]');
      await b.click('[data-act="grMe"]');
      await b.click('#gmP');
      await b.click('[data-act="grMeSave"]');
      await until('no longer private on the server', async () =>
        (await membersOf(ctx, j.id)).some(m => m.link_id === ctx.link.id && m.private === false),
      );
      await ctx.closeSheets(b);
      await ctx.act(c, 'grClient', { id: j.id, t: 'journey' });
      await c.waitForFunction(() => /Bee B/.test(document.querySelector('#grBody')?.textContent || ''), null, {
        timeout: 15000,
      });
      ctx.cyPage2 = await text(c, '#grBody');
      assert.doesNotMatch(ctx.cyPage2.replace(/Bee B/g, ''), /\bBee\b/, 'others see the chosen name only');
      assert.doesNotMatch(
        ctx.cyPage2,
        new RegExp('\\b' + ctx.beeKm + ' km\\b'),
        "another member's distance is not shown as a figure",
      );
      await snap(c, 'journey.other2', { name: "Another member's map with both on it", area: 'Journeys' });
      await ctx.closeSheets(c);

      // the coach: the journey's page says who moved
      await ctx.closeSheets(a);
      await ctx.L.fresh(a, true);
      await ctx.act(a, 'tab', { tab: 'journeys' });
      await a.waitForSelector(`[data-act="jrOpen"]:has-text("${JOURNEY}")`, { timeout: 20000 });
      ctx.jrCard = await text(a, `[data-act="jrOpen"]:has-text("${JOURNEY}")`);
      await snap(a, 'coach.journeys', { name: 'The coach: Journeys', area: 'Journeys' });
      await a.click(`[data-act="jrOpen"]:has-text("${JOURNEY}")`);
      await a.waitForSelector('.jr-pg .jr-who table', { timeout: 20000 });
      await a.waitForFunction(
        km => new RegExp(km + ' km').test(document.querySelector('.jr-who')?.textContent || ''),
        ctx.beeKm,
        { timeout: 20000 },
      );
      ctx.jrWho = await text(a, '.jr-who');
      assert.match(ctx.jrWho, new RegExp('Bee B[\\s\\S]*' + ctx.beeKm + ' km'));
      assert.match(await text(a, '.jr-pg'), /Travelling[\s\S]*Members are never shown who is ahead/);
      await snap(a, 'coach.journey', { name: "The coach: a journey's page", area: 'Journeys' });
      await ctx.act(a, 'jrBack');
      await a.click('nav.tabs [data-tab="clients"]').catch(() => {});
    },
  },
  {
    id: 'grp-journey-you',
    name: "on a journey's page the You tab opens: the name others see, travelling privately, leaving",
    run: async ctx => {
      const { b, assert, text } = ctx;
      const j = await groupOf(ctx, JOURNEY);
      assert.ok(j, 'the journey from the flow before');
      await homeWith(ctx, b, JOURNEY);
      try {
        await b.click(`#todo [data-act="grClient"]:has-text("${JOURNEY}")`);
        await b.waitForSelector('#grBody .gr-j', { timeout: 15000 });
        await b.click('[data-act="gcTab"][data-t="you"]');
        await ctx.settle(b, 1000);
        const t = await text(b, '#grBody');
        assert.match(
          t,
          /Your name here \| Bee B[\s\S]*Leave/,
          'tapping You on a journey shows the You page; it showed: ' + t.slice(0, 160),
        );
      } finally {
        await ctx.closeSheets(b);
      }
    },
  },
  {
    id: 'grp-tidy',
    name: 'the second client leaves: the coach has one client again, and both people are back on their home screens',
    run: async ctx => {
      const { a, b, assert } = ctx;
      if (ctx.c)
        await ctx.c
          .context()
          .close()
          .catch(() => {});
      ctx.c = null;
      if (ctx.who.cy && ctx.who.cy.id) {
        await ctx.admin.auth.admin.deleteUser(ctx.who.cy.id);
        delete ctx.who.cy;
      }
      await ctx.closeSheets(b);
      await ctx.home(b);
      await ctx.closeSheets(a);
      await ctx.L.fresh(a, true);
      await ctx.act(a, 'tab', { tab: 'clients' });
      await a.waitForSelector('[data-act="coClient"][data-id^="u:"]', { timeout: 20000 });
      const ids = await a.$$eval('[data-act="coClient"][data-id^="u:"]', els => [
        ...new Set(els.map(e => e.dataset.id)),
      ]);
      assert.deepEqual(ids, [ctx.clientId], 'one real client on the list again');
      assert.equal(await a.getAttribute('[data-act="coClient"][data-id^="u:"]', 'data-id'), ctx.clientId);
    },
  },
];
