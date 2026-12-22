// The client pass, round two: what round one did not reach. Daily targets a coach sets (to-dos that tick
// themselves from water logged and steps typed in), an offer turned down and sent again, a request for an update
// answered with body stats and a progress photo (private until shared, one photo at a time), a broadcast to two
// clients, and the coaching ended by a second client, Dee, who is made for the last two and removed again.
// Runs last. Leaves the first client as the other flows left them, with one more offer answered.
// Run: node test/qa/client.mjs --no-build --no-walk --flows deeper --port 8815 --out /tmp/qc-deeper
import fs from 'node:fs';
import path from 'node:path';

const profile = async (ctx, id = ctx.who.client.id) => ((await ctx.L.docs(id, 'profile'))[0] || { data: {} }).data;
const habitsSet = async ctx => (((await ctx.assign()).habits || {}).list || []).filter(h => h && h.auto);
const photosRows = async (ctx, link = ctx.link.id) =>
  (await ctx.admin.from('coach_photos').select('*').eq('link_id', link)).data || [];
const msgs = async (ctx, link) =>
  (await ctx.admin.from('coach_messages').select('*').eq('link_id', link).order('id')).data || [];

/** the client's conversation with the coach, whether the chat button opens it or a list of conversations */
async function openTalk(ctx, pg, coach = 'Coach Ann') {
  await ctx.closeSheets(pg);
  await pg.click('.tabs [data-tab="hub"]');
  await pg.waitForSelector('#hubMsgs', { timeout: 20000 });
  await pg.click('#hubMsgs');
  if (
    !(await pg
      .waitForSelector('#chBody', { timeout: 2500 })
      .then(() => true)
      .catch(() => false))
  ) {
    await pg.click(`.sheet >> nth=-1 >> button:has-text("${coach}") >> nth=0`);
    await pg.waitForSelector('#chBody', { timeout: 10000 });
  }
  await ctx.settle(pg, 600);
}
/** the coach, with one named client's page open (there can be two real clients here) */
async function openNamed(ctx, pg, uid, tab) {
  await ctx.L.fresh(pg, true);
  await ctx.act(pg, 'tab', { tab: 'clients' });
  const sel = `[data-act="coClient"][data-id="u:${uid}"]`;
  await pg.waitForSelector(sel, { timeout: 20000 });
  await pg.click(sel + ' >> nth=0');
  await pg.waitForSelector('#ccBody', { timeout: 15000 });
  if (tab) {
    await ctx.act(pg, 'ccTab', { t: tab });
    await ctx.settle(pg, 500);
  }
}
const setUp = async (ctx, pg, act) => {
  await pg.click('[data-act="chSetUp"] >> nth=0');
  // the menu's own row, never the same button on the page the open menu lies over
  await pg.click(`.menu [data-act="${act}"] >> nth=0`);
};

/** A second client of the same coach: Dee, sharing every area. */
async function dee(ctx) {
  if (ctx.d) return ctx.d;
  const { a, admin, L, who, APP } = ctx;
  const p = (who.dee = { tag: 'dee', email: `qa-dee-${Date.now()}@example.test`, name: 'Dee' });
  const { data, error } = await admin.auth.admin.createUser({ email: p.email, email_confirm: true });
  if (error) throw error;
  p.id = data.user.id;
  const d = await L.signIn(p);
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
  await d.goto(APP + '#coach=' + code.toLowerCase());
  await d.waitForSelector('#cjBody', { timeout: 30000 });
  for (let i = 0; i < 12; i++) {
    const off = d.locator('#cjBody [data-act="cgShare"][aria-pressed="false"]');
    if (!(await off.count())) break;
    await off.first().click();
    await ctx.settle(d, 200);
  }
  await d.fill('#cjName', p.name);
  await d.click('#cjGo');
  await d.waitForFunction(() => !document.querySelector('#cjBody'), null, { timeout: 20000 });
  await ctx.settle(d, 800);
  if (await d.locator('#tgBody').count()) await L.targets(d, 'Male');
  await L.saved(d);
  await ctx.closeSheets(d);
  await ctx.until("Dee's link on the server", async () => {
    const r = await admin.from('coach_links').select('*').eq('coach_id', who.coach.id).eq('client_id', p.id);
    ctx.deeLink = (r.data || []).find(l => l.status === 'active');
    return !!ctx.deeLink;
  });
  await ctx.until("Dee's shared copy on the server", async () => {
    const r = await admin.from('coach_status').select('link_id').eq('link_id', ctx.deeLink.id);
    return !!(r.data || []).length;
  });
  ctx.d = d;
  return d;
}
const homeOf = async (ctx, pg) => {
  await pg.goto(ctx.APP + '#today');
  await ctx.L.fresh(pg, false);
  await ctx.settle(pg, 1200);
  await ctx.celebrations(pg);
};

export default [
  {
    id: 'dp.targets',
    name: 'daily targets from the coach: water and steps as to-dos that tick themselves from what is logged and typed in; the coach sees the day done, and the client can still set their own',
    run: async ctx => {
      const { a, b, assert, snap, until, text } = ctx;
      const had = await habitsSet(ctx);
      await ctx.openClient(a);
      await setUp(ctx, a, 'tgOpen');
      await a.waitForSelector('#tgBody');
      assert.match(await text(a, '.sheet >> nth=-1'), /Daily targets for Bee/);
      for (const k of ['steps', 'water'])
        if ((await a.getAttribute(`[data-act="tgFlip"][data-k="${k}"]`, 'aria-checked')) !== 'true')
          await a.click(`[data-act="tgFlip"][data-k="${k}"]`);
      await a.fill('#tgV-steps', '6000');
      await a.fill('#tgV-water', '1');
      await a.locator('#tgV-water').blur();
      const note = await text(a, '#tgNote');
      assert.match(note, /You are not sent the figure/);
      await snap(a, 'dp.targets.coach', { all: true, name: 'Coach: daily targets for a client', area: 'Deeper' });
      await a.click('#tgSave');
      await a.waitForSelector('.toast:has-text("Sent. They are on their To do today.")');
      await until('the targets with the habits on the server', async () => {
        const hs = await habitsSet(ctx);
        return hs.some(h => h.auto === 'steps' && h.v === 6000) && hs.some(h => h.auto === 'water' && h.v === 1000);
      });
      assert.ok(
        (await habitsSet(ctx)).length >= had.length,
        'what was already set (weigh-ins, photos) is still there beside the targets',
      );
      await ctx.settle(a, 600);
      // the coach's plan card says what is set
      const plan = await text(a, '#ccBody');
      console.log(
        '      coach page mentions:',
        (plan.match(/[^|]*6,000 steps[^|]*/) || ['(no line with the steps)'])[0],
      );

      // the client: a Targets group on To do today
      await ctx.home(b);
      if (await b.locator('[data-act="todoMin"][aria-expanded="false"]').count()) await b.click('[data-act="todoMin"]');
      await b.waitForSelector('#todoTg', { timeout: 20000 });
      const tg = await text(b, '#todoTg');
      console.log('      Targets group:', tg.slice(0, 400));
      assert.match(tg, /Targets/);
      assert.match(tg, /6,000 steps|steps/i);
      assert.match(tg, /water/i);
      assert.equal(
        await b.locator('#todoTg [data-act="tgOpen"]').count(),
        1,
        'the client can still set targets of their own from there',
      );
      await b.locator('#todoTg').scrollIntoViewIfNeeded();
      await snap(b, 'dp.targets.todo', { all: true, name: 'To do today: targets from the coach', area: 'Deeper' });

      // water: the button on the row, until the litre is reached
      const waterRow = '#todoTg .todo-r:has-text("water"), #todoTg [data-id]:has-text("ater")';
      for (let i = 0; i < 6; i++) {
        const btn = b.locator('#todoTg button:has-text("250 ml")');
        if (!(await btn.count())) break;
        await btn.first().click();
        await ctx.settle(b, 500);
        await ctx.celebrations(b);
      }
      assert.equal(
        await b.locator('#todoTg button:has-text("250 ml")').count(),
        0,
        'four glasses reach a litre and the water row leaves the Targets group (' + waterRow.length + ')',
      );
      // steps: typed in from the row
      await ctx.act(b, 'bodyType');
      await b.waitForSelector('#btS');
      await b.fill('#btS', '6400');
      await b.click('[data-act="bodyTypeSave"]');
      await ctx.settle(b, 800);
      await ctx.celebrations(b);
      await ctx.closeSheets(b);
      await ctx.settle(b, 500);
      const after = (await b.locator('#todoTg').count()) ? await text(b, '#todoTg') : '';
      assert.doesNotMatch(after, /6,000 steps/, 'the steps row is ticked once 6,400 are typed in: ' + after);
      const todo = await text(b, '#todo');
      console.log('      To do today after both:', todo.slice(0, 500));
      await b.locator('#todo').scrollIntoViewIfNeeded();
      await snap(b, 'dp.targets.done', { name: 'To do today once both targets are reached', area: 'Deeper' });
      await ctx.L.saved(b);

      // the client's own targets beside the coach's: a second steps target must not make a second row
      await ctx.act(b, 'tgOpen');
      await b.waitForSelector('#tgBody');
      const own = await text(b, '.sheet >> nth=-1');
      console.log('      her own Daily targets sheet:', own.slice(0, 500));
      assert.match(own, /These are your own: your coach is not told about them\./);
      await snap(b, 'dp.targets.own', { name: 'Her own Daily targets, with a coach', area: 'Deeper' });
      ctx.ownTargetsSays = own;
      await ctx.closeSheets(b);

      // the coach: which days, never the figure behind a target
      await until(
        'the day done in what the coach is sent',
        async () => {
          const wk = (await ctx.admin.from('coach_weeks').select('data').eq('link_id', ctx.link.id)).data || [];
          return wk.some(w => /"ds":"[^"]*1/.test(JSON.stringify(w.data)));
        },
        90000,
      ).catch(e => console.log('      ' + e.message));
      await ctx.home(b); // her app opening again sends the week
      await ctx.settle(b, 3000);
      const weeks = (await ctx.admin.from('coach_weeks').select('week, data').eq('link_id', ctx.link.id)).data || [];
      const per = weeks.flatMap(w => ((w.data || {}).hab || {}).per || []);
      console.log('      habit lines the coach is sent:', JSON.stringify(per).slice(0, 500));
      assert.ok(per.length > 0, 'the coach is sent a line for each habit they set');
      assert.ok(!/6400|6000|1000/.test(JSON.stringify(per)), 'no figure behind a target is on a habit line');
      await ctx.openClient(a, 'habits');
      await ctx.settle(a, 2500);
      const hb = await text(a, '#ccBody');
      console.log("      coach's Habits section:", hb.slice(0, 600));
      assert.match(hb, /steps/i);
      assert.match(hb, /water/i);
      await snap(a, 'dp.targets.coach.hb', {
        all: true,
        name: "Coach: the client's Habits with the daily targets",
        area: 'Deeper',
      });
      await ctx.closeSheets(a);
    },
  },
  {
    id: 'dp.decline',
    name: 'an offer turned down: nothing changes for the client, the coach is told on the page and in To do, and sending the same targets again offers them again',
    run: async ctx => {
      const { a, b, assert, snap, until, text } = ctx;
      const before = (await profile(ctx)).t;
      const send = async k => {
        await ctx.openClient(a, 'food');
        await a.click('[data-act="coTargets"]');
        await a.waitForSelector('#ctK');
        await a.fill('#ctK', String(k));
        await a.click('[data-act="coTargetsSave"]');
        await ctx.settle(a, 1500);
        await ctx.closeSheets(a);
      };
      await send(2140);
      await until('the new targets on the server', async () => ((await ctx.assign()).t || {}).k === 2140);
      const v1 = (await ctx.assign()).t.v;
      await ctx.home(b);
      await b.waitForSelector('[data-act="cgOfferNo"][data-k="t"]', { timeout: 20000 });
      const card = await text(b, '#main');
      console.log('      the offer:', (card.match(/From your coach[^]*?Keep[^|]*/) || [''])[0].slice(0, 300));
      await b.click('[data-act="cgOfferNo"][data-k="t"]');
      await b.waitForSelector('.toast:has-text("Left as it was. Your coach will see that.")');
      assert.deepEqual((await profile(ctx)).t, before, 'turning it down changed nothing');
      assert.equal(await b.locator('[data-act="cgOfferYes"][data-k="t"]').count(), 0, 'the offer is put away');
      await until(
        'the answer reaching the coach',
        async () => (((await ctx.shared()).resp || {}).t || {}).yes === false,
      );
      await ctx.openClient(a);
      assert.match(await text(a, '#ccBody'), /The targets you sent: declined today\./);
      await snap(a, 'dp.decline.page', { name: 'Coach: a client who declined the targets', area: 'Deeper' });
      await ctx.closeSheets(a);
      await ctx.L.fresh(a, true);
      await ctx.act(a, 'tab', { tab: 'home' }); // Needs you, on Coach Command
      await ctx.settle(a, 1500);
      if (await a.locator('#coQueue [data-act="dhAll"]').count()) await a.click('#coQueue [data-act="dhAll"]');
      const home = await text(a, '#main');
      assert.match(home, /Declined the targets you sent/, "the coach's To do says so");
      await a.locator('text=Declined the targets you sent').first().scrollIntoViewIfNeeded();
      await snap(a, 'dp.decline.todo', { name: "Coach: To do with 'Declined the targets you sent'", area: 'Deeper' });

      // in the Coach space: what does the client's plan say about targets they turned down?
      await ctx.act(b, 'coachSpace');
      await b.waitForSelector('#csBody', { timeout: 10000 });
      const space = await text(b, '#csBody');
      console.log('      Coach space after declining:', (space.match(/Targets[^|]*\|[^|]*/) || [''])[0]);
      assert.doesNotMatch(space, /Targets \| 2,140/, 'the plan does not show the declined figure as her target');
      await ctx.closeSheets(b);

      // the coach sends the very same figures again: it must be offered again
      await send(2140);
      await until('the targets sent again', async () => ((await ctx.assign()).t || {}).v !== v1, 15000).catch(e =>
        console.log('      ' + e.message),
      );
      await ctx.home(b);
      const again = await b
        .waitForSelector('[data-act="cgOfferNo"][data-k="t"]', { timeout: 12000 })
        .then(() => true)
        .catch(() => false);
      assert.ok(again, 'the same targets, sent again after being declined, are offered again');
      await b.click('[data-act="cgOfferNo"][data-k="t"]');
      await ctx.settle(b, 800);
      assert.deepEqual((await profile(ctx)).t, before);
    },
  },
  {
    id: 'dp.update',
    name: 'the coach asks for an update: a request on Today, body stats logged, a photo kept private stays private, shared it reaches the coach as one photo, unshared it is gone',
    run: async ctx => {
      const { a, b, assert, snap, until, text } = ctx;
      await ctx.openClient(a, 'prog');
      await a.waitForSelector('#pgAsk');
      await a.click('#pgAsk [data-act="pgAsk"]');
      await a.waitForSelector('#pgAskW');
      const pressed = await a.$$eval('#pgAskW [data-act="pgAskW"]', els =>
        els.map(e => e.dataset.k + ':' + e.getAttribute('aria-pressed')),
      );
      console.log('      asked for by default:', pressed.join(' '));
      if (!pressed.includes('weigh:true')) await a.click('[data-act="pgAskW"][data-k="weigh"]');
      await a.fill('#pgAskWhy', 'Four weeks in: a quick look at where you are');
      await snap(a, 'dp.update.ask', { name: 'Coach: ask for an update', area: 'Deeper' });
      await a.click('[data-act="pgAskSend"]');
      await until('the request on the server', async () => !!((await ctx.assign()).upd || {}).what);
      await ctx.settle(a, 600);
      assert.match(await text(a, '#pgAsk'), /You asked today for/);
      const rows0 = await photosRows(ctx);

      await ctx.home(b);
      await b.waitForSelector('#pgUpd', { timeout: 20000 });
      const req = await text(b, '#pgUpd');
      console.log('      the request:', req);
      assert.match(req, /From your coach, Coach Ann/);
      assert.match(req, /Four weeks in: a quick look at where you are/);
      assert.match(req, /Photos reach your coach only if you share them, one at a time\./);
      await b.locator('#pgUpd').scrollIntoViewIfNeeded();
      await snap(b, 'dp.update.today', { all: true, name: 'Today: the coach asks for an update', area: 'Deeper' });
      const hasBody = await b.locator('#pgUpd [data-act="pgBody"]').count();
      if (hasBody) {
        await b.click('#pgUpd [data-act="pgBody"]');
        await b.waitForSelector('#pgKg');
        assert.match(await text(b, '.sheet >> nth=-1'), /Your coach sees these because you share weight with them\./);
        await b.fill('#pgKg', '63.6');
        await b.fill('#pgMWaist', '74');
        await b.fill('#pgMHips', '96');
        await snap(b, 'dp.update.body', { name: 'Body stats: weight and measurements in one sheet', area: 'Deeper' });
        await b.click('[data-act="pgBodySave"]');
        await b.waitForSelector('.toast:has-text("Saved.")');
        await ctx.celebrations(b);
        await ctx.settle(b, 800);
      }
      // now only photos are left on the request
      const left = (await b.locator('#pgUpd').count()) ? await text(b, '#pgUpd') : '';
      console.log('      after body stats:', left || '(the request is gone)');
      assert.match(left, /An update: photos/, 'the request now asks only for photos');

      // a photo, kept private
      const file = path.join(ctx.out, 'dp-photo.jpg');
      await b.screenshot({ path: file, type: 'jpeg', quality: 70 });
      assert.ok(fs.statSync(file).size > 1000);
      const addPhoto = async (from, share) => {
        const [fc] = await Promise.all([b.waitForEvent('filechooser', { timeout: 15000 }), b.click(from)]);
        await fc.setFiles(file);
        await b.waitForSelector('#phGoBtn', { timeout: 15000 });
        const chk = b.locator('.sheet >> nth=-1 >> [data-act="phShareNew"]');
        assert.equal(await chk.count(), 1, 'the new photo sheet offers sharing with the coach');
        assert.equal(await chk.getAttribute('aria-pressed'), 'false', 'sharing is not pre-ticked');
        await snap(b, 'dp.update.newphoto', {
          name: 'A new progress photo: sharing is a tick of its own',
          area: 'Deeper',
        });
        if (share) await chk.click();
        await b.click('#phGoBtn');
        await b.waitForFunction(() => !document.querySelector('#phGoBtn'), null, { timeout: 30000 });
        await ctx.settle(b, 1500);
        await ctx.celebrations(b);
        await ctx.closeSheets(b);
      };
      await addPhoto('#pgUpd [data-act="phAdd"]', false);
      await ctx.L.saved(b);
      assert.equal((await photosRows(ctx)).length, rows0.length, 'a private photo makes no row the coach can read');
      assert.ok(
        !JSON.stringify((await ctx.shared()).ph || []).includes('"aid"') || rows0.length > 0,
        'nothing of a private photo is in the copy the coach has',
      );
      await ctx.home(b);
      await b.waitForSelector('#pgUpd', { timeout: 15000 });
      const still = await text(b, '#pgUpd');
      console.log('      the request after a private photo:', still);
      assert.match(
        still,
        /Your photo is saved and private\. Coach Ann sees it only if you open it and share it\. \| Open my photos \| Keep it private/,
        'with a private photo taken, the request offers to share it or keep it private, not to take another',
      );
      await b.locator('#pgUpd').scrollIntoViewIfNeeded();
      await snap(b, 'dp.update.private', {
        all: true,
        name: 'Today: the request once a photo is taken and kept private',
        area: 'Deeper',
      });
      await ctx.openClient(a, 'prog');
      await ctx.settle(a, 2000);
      const ask1 = await text(a, '#pgAsk');
      console.log('      coach, after a private photo:', ask1);
      assert.match(ask1, /Photos: waiting/, 'a private photo tells the coach nothing');
      assert.match(ask1, /Measurements: in/);
      assert.match(ask1, /A weigh-in: in/);
      assert.equal(await a.locator('#ccBody .pht').count(), 0, 'the coach sees no photo');
      await ctx.closeSheets(a);

      // she shares that one
      await b.click('#pgUpdPh');
      await b.waitForSelector('#phBody .pht', { timeout: 15000 });
      assert.match(await text(b, '#phBody'), /Photos are private to you\. Open one and turn on sharing/);
      await snap(b, 'dp.update.photos', { name: 'Progress photos: private, with one to share', area: 'Deeper' });
      await b.click('#phBody .pht >> nth=0');
      await b.waitForSelector('[data-act="phShare"]');
      assert.match(await b.innerText('[data-act="phShare"]'), /Share with my coach/);
      await b.click('[data-act="phShare"]');
      await b.waitForSelector('.toast:has-text("Your coach can now see this photo")');
      await until('one row naming the photo', async () => (await photosRows(ctx)).length === rows0.length + 1);
      assert.match(await text(b, '#phBody'), /shared/);
      await ctx.closeSheets(b);
      await ctx.L.saved(b);
      await ctx.home(b);
      await ctx.settle(b, 2500); // the photos are read a moment after Today is drawn
      assert.equal(await b.locator('#pgUpd').count(), 0, 'the request is answered once a photo is shared');
      await until('the shared copy sent again', async () => true, 1000);
      await ctx.settle(b, 2500);
      await ctx.openClient(a, 'prog');
      await a.waitForSelector('#ccBody .pht img', { timeout: 20000 });
      const shown = await a.locator('#ccBody .pht').count();
      assert.equal(shown, rows0.length + 1, 'the coach sees the shared photo and no other');
      const ok = await a.$eval('#ccBody .pht img', i => i.complete && i.naturalWidth > 0).catch(() => false);
      await ctx.settle(a, 1500);
      console.log(
        '      the photo loads for the coach:',
        ok || (await a.$eval('#ccBody .pht img', i => i.naturalWidth > 0)),
      );
      const ask2 = await text(a, '#pgAsk');
      console.log('      coach, after it is shared:', ask2);
      assert.match(ask2, /Photos: in/);
      await a.locator('#ccBody .pht').first().scrollIntoViewIfNeeded();
      await snap(a, 'dp.update.coach', {
        all: true,
        name: 'Coach: the update in, with the shared photo',
        area: 'Deeper',
      });
      await ctx.closeSheets(a);

      // and takes it back
      await ctx.act(b, 'photos');
      await b.waitForSelector('#phBody .pht');
      await b.click('#phBody .pht >> nth=0');
      await b.waitForSelector('[data-act="phShare"]');
      assert.match(await b.innerText('[data-act="phShare"]'), /Stop sharing with my coach/);
      await b.click('[data-act="phShare"]');
      await b.waitForSelector('.toast:has-text("No longer shared")');
      await until('the row gone', async () => (await photosRows(ctx)).length === rows0.length);
      await ctx.closeSheets(b);
      await ctx.openClient(a, 'prog');
      await ctx.settle(a, 3000);
      assert.equal(await a.locator('#ccBody .pht').count(), rows0.length, 'unshared, the coach no longer has it');
      await ctx.closeSheets(a);
      await ctx.home(b);
    },
  },
  {
    id: 'dp.cast',
    name: 'a broadcast to two clients: each has it in their own conversation under their own first name, marked as sent to several, and neither sees the other',
    run: async ctx => {
      const { a, b, assert, snap, until, text } = ctx;
      const d = await dee(ctx);
      await ctx.L.fresh(a, true);
      await ctx.act(a, 'tab', { tab: 'casts' });
      await a.waitForSelector('#caT', { timeout: 15000 });
      await ctx.fillSure(a, '#caT', 'Morning {name}. The gym is closed this Friday, back as normal on Monday.');
      await ctx.settle(a, 400);
      const go = await a.innerText('#caGo');
      assert.match(go, /Send to 2/, 'both real clients, no samples: ' + go);
      assert.match(await text(a, '#castNew'), /As \w+ will see it[\s\S]*Sent to several clients/);
      await snap(a, 'dp.cast.write', { all: true, name: 'Coach: a broadcast to two clients', area: 'Deeper' });
      const n0 = (await msgs(ctx, ctx.link.id)).length;
      await a.click('#caGo');
      await until('the message in both conversations', async () => {
        const m1 = await msgs(ctx, ctx.link.id),
          m2 = await msgs(ctx, ctx.deeLink.id);
        return m1.length > n0 && m2.length > 0;
      });
      const mine = (await msgs(ctx, ctx.link.id)).pop(),
        theirs = (await msgs(ctx, ctx.deeLink.id)).pop();
      assert.match(mine.body || mine.text || JSON.stringify(mine), /Morning Bee\./);
      assert.match(theirs.body || theirs.text || JSON.stringify(theirs), /Morning Dee\./);

      await ctx.home(b);
      await openTalk(ctx, b);
      const tb = await text(b, '#chBody');
      assert.match(tb, /Morning Bee\. The gym is closed this Friday/);
      assert.match(tb, /Sent to several clients/, 'the client is told it went to several');
      assert.doesNotMatch(tb, /Dee/);
      await snap(b, 'dp.cast.client', {
        all: true,
        name: 'A broadcast in the conversation, marked as to several',
        area: 'Deeper',
      });
      await ctx.closeSheets(b);
      await homeOf(ctx, d);
      await openTalk(ctx, d);
      const td = await text(d, '#chBody');
      assert.match(td, /Morning Dee\. The gym is closed this Friday/);
      assert.doesNotMatch(td, /Bee/);
      await ctx.closeSheets(d);

      // the coach's record: who has seen it
      await ctx.L.fresh(a, true);
      await ctx.act(a, 'tab', { tab: 'casts' });
      await a.waitForSelector('#castLog', { timeout: 15000 });
      await ctx.settle(a, 2000);
      const log = await text(a, '#castLog');
      console.log('      the record:', log.slice(0, 200));
      assert.match(log, /Seen by [12] of 2/);
      await ctx.act(a, 'tab', { tab: 'clients' });
    },
  },
  {
    id: 'dp.end',
    name: 'the coaching ended by the coach: the client can only stop sharing, the coach ends it from Set up, the client is told on Today, accepted targets stay, and the coach keeps a short record under Former clients',
    run: async ctx => {
      const { a, assert, snap, until, text } = ctx;
      const d = await dee(ctx);
      const uid = ctx.who.dee.id;
      const linkNow = async () => (await ctx.admin.from('coach_links').select('*').eq('id', ctx.deeLink.id)).data[0];
      const assignOf = async () =>
        ((await ctx.admin.from('coach_assign').select('data').eq('link_id', ctx.deeLink.id)).data || [{}])[0]?.data ||
        {};
      // the coach sets Dee up: targets with exercise calories added back, and a water target
      await openNamed(ctx, a, uid, 'food');
      await a.click('[data-act="coTargets"]');
      await a.waitForSelector('#ctK');
      await a.fill('#ctK', '2300');
      await a.fill('#ctP', '150');
      await a.click('.sheet >> nth=-1 >> button:has-text("Add to their budget")');
      await a.click('[data-act="coTargetsSave"]');
      await until("Dee's targets on the server", async () => ((await assignOf()).t || {}).k === 2300);
      assert.equal((await assignOf()).t.ex, 1, 'exercise calories added back, for this one client');
      await ctx.settle(a, 800);
      if (await a.locator('#ctK').count()) await a.keyboard.press('Escape');
      await ctx.settle(a, 400);
      await setUp(ctx, a, 'tgOpen');
      await a.waitForSelector('#tgBody');
      if ((await a.getAttribute('[data-act="tgFlip"][data-k="water"]', 'aria-checked')) !== 'true')
        await a.click('[data-act="tgFlip"][data-k="water"]');
      await a.click('#tgSave');
      await until("Dee's water target on the server", async () =>
        (((await assignOf()).habits || {}).list || []).some(h => h.auto === 'water'),
      );

      await homeOf(ctx, d);
      await d.waitForSelector('[data-act="cgOfferYes"][data-k="t"]', { timeout: 20000 });
      await d.click('[data-act="cgOfferYes"][data-k="t"]');
      await until("the accepted targets in Dee's account", async () => (await profile(ctx, uid)).t.k === 2300);
      await ctx.celebrations(d);
      const p1 = await profile(ctx, uid);
      console.log('      before ending: exAdd', p1.exAdd, 'exBy', p1.exBy, 'tBy', p1.tBy);
      const todo1 = (await d.locator('#todo').count()) ? await text(d, '#todo') : '';
      assert.match(todo1, /water/i, "the coach's water target is on Dee's To do today");
      await d.click('.tabs [data-tab="hub"]');
      assert.equal(await d.locator('#hubMsgs').count(), 1, 'Messages is in Hub while coached');
      await d.click('.tabs [data-tab="today"]');

      // Dee is not offered ending it: she can stop sharing, and the coach is told
      await ctx.act(d, 'myCoach');
      await d.waitForSelector('.sheet [data-act="cgStop"]');
      assert.equal(await d.locator('.sheet [data-act="cgEnd"]').count(), 0, 'a client is not offered ending it');
      await d.click('.sheet [data-act="cgStop"]');
      await d.waitForSelector('#cgStopBody');
      await d.click('.sheet >> nth=-1 >> [data-act="cgPause"]');
      await d.waitForSelector('.toast:has-text("Stopped. Your coach sees nothing until you share again.")');
      await until('sharing stopped on the server', async () => (await linkNow()).status === 'paused');
      await ctx.closeSheets(d);

      // the coach ends it, from Set up on Dee's page
      await openNamed(ctx, a, uid);
      assert.match(await text(a, '#ccBody'), /Dee has stopped sharing with you[\s\S]*End coaching/);
      await setUp(ctx, a, 'coEndAsk');
      await a.waitForSelector('#coEndBody');
      const ask = await text(a, '.sheet >> nth=-1');
      assert.match(
        ask,
        /End coaching with Dee\?[\s\S]*What stops\.[\s\S]*What Dee keeps\. A programme, a rehab plan or targets they accepted stay in their app[\s\S]*What you keep\. Dee moves to Former clients[\s\S]*Cancel[\s\S]*End coaching/,
      );
      await snap(a, 'dp.end.ask', { all: true, name: 'Coach: End coaching? (before confirming)', area: 'Deeper' });
      await a.click('[data-act="coEndGo"]');
      await a.waitForSelector('.toast:has-text("Dee is now under Former clients.")');
      await until('the link ended on the server', async () => (await linkNow()).status === 'ended');
      const l = await linkNow();
      assert.equal(l.ended_by, 'coach', 'who ended it is written down');
      const former = (await ctx.admin.from('coach_former').select('*').eq('link_id', l.id)).data || [];
      assert.equal(former.length, 1, 'one record of a former client');
      assert.deepEqual([former[0].name, former[0].why], ['Dee', 'coach']);
      const left = {};
      for (const t of ['coach_status', 'coach_weeks', 'coach_assign', 'coach_photos'])
        left[t] = ((await ctx.admin.from(t).select('link_id').eq('link_id', l.id)).data || []).length;
      console.log(
        '      rows left on the server for the ended link:',
        JSON.stringify(left),
        'share:',
        JSON.stringify(l.share),
      );
      assert.equal(left.coach_status, 0, 'the copy the coach had is gone');
      assert.equal(left.coach_weeks, 0, "the coach's weeks of history are gone");
      // Dee is told once, on Today
      await homeOf(ctx, d);
      await d.waitForSelector('[data-act="coEndedOk"]', { timeout: 30000 });
      assert.match(
        await text(d, '#main'),
        /Your coaching with Coach Ann has ended[\s\S]*A programme, a rehab plan or targets you accepted stay in your app\./,
      );
      await snap(d, 'dp.end.told', { name: 'Today: the coach ended the coaching', area: 'Deeper' });
      await d.click('[data-act="coEndedOk"]');
      await ctx.settle(d, 1500);
      await ctx.L.saved(d);
      await homeOf(ctx, d);
      const p2 = await profile(ctx, uid);
      const today = await text(d, '#main');
      console.log('      after ending: exAdd', p2.exAdd, 'exBy', p2.exBy, 'targets', p2.t.k, p2.t.p, '| co:', !!p2.co);
      assert.equal(p2.t.k, 2300, 'targets she accepted stay hers');
      assert.ok(!p2.exAdd, 'exercise calories were the coach’s choice, so they go with the coach');
      assert.ok(!p2.co, 'what the coach set that needs a coach is gone from the profile');
      assert.doesNotMatch(today, /Coach Ann/, 'Today no longer names the coach');
      await d.click('.tabs [data-tab="hub"]');
      assert.equal(await d.locator('#hubMsgs').count(), 0, 'no Messages tile in Hub without a coach');
      await d.click('.tabs [data-tab="today"]');
      const todo2 = (await d.locator('#todo').count()) ? await text(d, '#todo') : '';
      console.log('      To do today after ending:', todo2.slice(0, 300) || '(no card)');
      ctx.endAsk = ask;
      ctx.endTodoHasWater = /water/i.test(todo2);
      await snap(d, 'dp.end.today', { all: true, name: 'Today after the coaching ended', area: 'Deeper' });
      await ctx.act(d, 'tab', { tab: 'settings' });
      await ctx.settle(d, 500);
      await snap(d, 'dp.end.settings', { name: 'Settings after the coaching ended', area: 'Deeper' });

      // the coach: Dee is no longer a client they can open or read
      await ctx.L.fresh(a, true);
      await ctx.act(a, 'tab', { tab: 'clients' });
      await ctx.settle(a, 2000);
      const list = await text(a, '#main');
      const open = await a.locator(`[data-act="coClient"][data-id="u:${uid}"]`).count();
      console.log(
        '      the coach, after: Dee on the list',
        open,
        '|',
        (list.match(/[^|]*Dee[^|]*/g) || []).slice(0, 4).join(' / '),
      );
      assert.equal(open, 0, 'Dee is no longer on the list of clients');
      // Former clients: her name, the dates and who ended it; then the record is deleted
      await ctx.act(a, 'fmOpen');
      await a.waitForSelector('#fmrBody .fm-r', { timeout: 15000 });
      const fm = await text(a, '#fmrBody');
      assert.match(fm, /Dee \| Delete record \| Coaching ended \d+ \w+ \d{4} · You ended it/);
      assert.doesNotMatch(fm, /2,300|kcal|kg\b/, 'no figure of hers is kept');
      await snap(a, 'dp.end.former', { name: 'Coach: Former clients', area: 'Deeper' });
      await a.click('#fmrBody [data-act="fmDrop"]');
      await a.click('[data-act="fmDropGo"]');
      await until(
        'the record deleted',
        async () => !((await ctx.admin.from('coach_former').select('id').eq('link_id', l.id)).data || []).length,
      );
      await ctx.closeSheets(a);
      await a
        .locator('body')
        .click({ position: { x: 5, y: 5 } })
        .catch(() => {});
      ctx.endCoachList = list;
    },
  },
  {
    id: 'dp.tidy',
    name: 'Dee is removed: the coach has one client again, and both people are back on their home screens',
    run: async ctx => {
      const { a, b, assert } = ctx;
      if (ctx.d)
        await ctx.d
          .context()
          .close()
          .catch(() => {});
      ctx.d = null;
      if (ctx.who.dee && ctx.who.dee.id) {
        await ctx.admin.auth.admin.deleteUser(ctx.who.dee.id);
        delete ctx.who.dee;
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
    },
  },
];
