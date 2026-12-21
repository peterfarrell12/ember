/* the Library with everything in it: from Programmes in the side bar on a computer, from More on a phone
   (the device-only frame still has a Library tab) */
const toLibrary = async pg => {
  if (await pg.locator('nav.tabs [data-tab="library"]').count()) return pg.click('nav.tabs [data-tab="library"]');
  if (await pg.locator('nav.tabs [data-tab="more"]').count()) {
    await pg.click('nav.tabs [data-tab="more"]');
    return pg.click('#dhShort [data-tab="library"]');
  }
  await pg.click('nav.tabs [data-tour="nav.ltrain"]');
  await pg.click('#lbRail [data-act="lbShelf"][data-s=""]');
};
// The client pass, the Library: what a coach keeps once and assigns (guides, checklists, recipes, a meal plan, a
// package) and times for a call, each seen from the client's side and then again from the coach's.
// Run: node test/qa/client.mjs --no-build --no-walk --flows library --port 8814 --out /tmp/qc-library
const pad = n => String(n).padStart(2, '0');
const key = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => key(new Date());
const monday = () => {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return key(d);
};
const wd = () => (new Date().getDay() + 6) % 7; // today's column in a week, Monday first

const shelf = async (a, s) => {
  await toLibrary(a);
  await a.click(`[data-act="lbShelf"][data-s="${s}"]`);
  await a.waitForTimeout(400);
};
const noSheet = (pg, ms = 15000) => pg.waitForFunction(() => !document.querySelector('.sheet'), null, { timeout: ms });
const items = async (ctx, kind) =>
  (
    await ctx.admin.from('coach_items').select('id, kind, title, to_all, body').eq('coach_id', ctx.who.coach.id)
  ).data.filter(i => !kind || i.kind === kind);
const itemOf = async (ctx, title) => (await items(ctx)).find(i => i.title === title);
const sendOf = async (ctx, id) =>
  (
    await ctx.admin
      .from('coach_item_sends')
      .select('item_id, direct, opened_at, done_at, start_on')
      .eq('item_id', id)
      .eq('link_id', ctx.link.id)
  ).data[0];
const days = async (ctx, k = today()) =>
  ((await ctx.L.docs(ctx.who.client.id, 'days')).find(d => d.id === k) || { data: { e: [] } }).data;
const space = async (ctx, wait = '#csBody') => {
  const { b } = ctx;
  await ctx.closeSheets(b);
  await ctx.act(b, 'coachSpace');
  await b.waitForSelector(wait, { timeout: 20000 });
  await ctx.settle(b, 600);
};
/** scroll what is open (the top sheet, else the page) so an element is in view before a picture */
const show = (pg, sel) =>
  pg.evaluate(s => {
    const el = document.querySelector(s);
    if (el) el.scrollIntoView({ block: 'start' });
  }, sel);

/** what makes the page wider than the screen, if anything does: a lead for a sideways scroll */
export const wide = pg =>
  pg.evaluate(() => {
    const de = document.documentElement,
      over = de.scrollWidth - innerWidth;
    if (over <= 0) return '';
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width && r.right > innerWidth + 2 && getComputedStyle(el).position !== 'fixed')
        out.push(
          (el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className).split(' ').join('.')) +
            ' right ' +
            Math.round(r.right),
        );
    }
    return over + 'px over, scrollX ' + scrollX + ': ' + out.slice(0, 8).join(', ');
  });

/** The coach writes a recipe with figures of their own, assigned to everyone. */
async function typedRecipe(ctx, name, k, p, c, f) {
  const { a } = ctx;
  await a.click('.pg-a [data-act="ktNew"], #main [data-act="ktNew"]:not([data-kind]) >> nth=0');
  await a.click('.sheet [data-act="ktNew"][data-kind="recipe"]');
  await a.fill('#ktT', name);
  await a.fill('#ktLn', '60 g oats');
  await a.click('[data-act="ktLine"]');
  await a.fill('#ktLn', '200 ml milk');
  await a.press('#ktLn', 'Enter');
  await a.click('[data-act="ktHand"]');
  await a.fill('#ktPk', String(k));
  await a.fill('#ktPp', String(p));
  await a.fill('#ktPc', String(c));
  await a.fill('#ktPf', String(f));
  await a.fill('#ktSteps', 'Stir it all together.\nLeave it overnight.');
  await a.click('[data-act="ktAud"]');
  await a.click('[data-act="audAll"][data-v="1"]');
  await a.click('[data-act="audDone"]');
  await a.click('#ktGo');
  await noSheet(a);
}
/** The two recipes the later flows build on; made once. */
async function recipes(ctx) {
  const { a } = ctx;
  if (await itemOf(ctx, 'Overnight oats')) return;
  await ctx.closeSheets(a);
  await shelf(a, 'recipe');
  await a.waitForSelector('[data-act="ktNew"]');
  await typedRecipe(ctx, 'Overnight oats', 420, 24, 55, 11);
  // one built from the food list: its figures are Ember's, worked out from the ingredients
  await a.click('.pg-a [data-act="ktNew"], #main [data-act="ktNew"]:not([data-kind]) >> nth=0');
  await a.click('.sheet [data-act="ktNew"][data-kind="recipe"]');
  await a.fill('#ktT', 'Chicken and rice');
  for (const [q, g] of [
    ['chicken breast', '300'],
    ['basmati rice', '150'],
  ]) {
    await a.click('[data-act="ktFood"]');
    await a.fill('#q', q);
    await a.waitForSelector('[data-act="pickFood"]', { timeout: 15000 });
    await a.click('[data-act="pickFood"] >> nth=0');
    await a.waitForSelector('#fdGo');
    ctx.fdSeen = ctx.fdSeen || (await ctx.text(a, '.sheet >> nth=-1'));
    if (await a.locator('#fdQ').count()) await a.fill('#fdQ', g);
    await a.click('#fdGo');
    await a.waitForFunction(() => !document.querySelector('#fdGo'), null, { timeout: 10000 });
    if (await a.locator('#q').count()) await a.keyboard.press('Escape');
    await a.waitForSelector('#ktIng');
    await ctx.settle(a, 300);
  }
  await a.fill('#ktSv', '2').catch(() => {});
  await a.fill('#ktSteps', 'Cook the rice.\nFry the chicken.');
  await a.fill('#ktAl', 'Check your stock cube for celery');
  ctx.recipePrev = await ctx.text(a, '#ktPrev');
  await a.click('[data-act="ktAud"]');
  await a.click('[data-act="audAll"][data-v="1"]');
  await a.click('[data-act="audDone"]');
  await a.click('#ktGo');
  await noSheet(a);
  await ctx.until('both recipes in the library, for everyone', async () => {
    const r = await items(ctx, 'recipe');
    return r.length === 2 && r.every(x => x.to_all);
  });
}

export default [
  {
    id: 'lib-items',
    name: 'a guide and a checklist for this client, two recipes for everyone: the Coach space lists them, the client opens, finishes, logs and keeps; the coach sees opened and finished',
    run: async ctx => {
      const { a, b, assert, until, text, snap } = ctx;
      // an empty Coach space first: what a client with a coach and nothing assigned yet is shown
      await space(ctx);
      ctx.emptySpace = await text(b, '#csBody');
      await snap(b, 'space.empty', { name: 'The Coach space with nothing assigned yet', area: 'Library' });
      await ctx.closeSheets(b);

      await ctx.closeSheets(a);
      await shelf(a, 'vault');
      await a.waitForSelector('[data-act="libNew"]');
      await a.click('[data-act="libNew"]');
      await a.click('.sheet [data-act="libNew"][data-kind="guide"]');
      await a.fill('#liT', 'Eating out');
      await a.fill(
        '#liB',
        '# The short version\nPick the protein first.\n\n- One starter or one dessert\n- Water between drinks\n\nMore at https://example.com/eating-out',
      );
      await a.click('[data-act="libAud"]');
      await a.click('#audBody [data-act="audAll"][data-v=""]');
      await a.click(`#audBody [data-act="audOne"]:has-text("${ctx.who.client.name}")`);
      await a.click('[data-act="audDone"]');
      assert.equal(await a.innerText('#liAud'), '1 client');
      await a.click('#liGo');
      await a.waitForSelector('#libList .lib-i:has-text("Eating out")', { timeout: 15000 });
      await a.click('[data-act="libNew"]');
      await a.click('.sheet [data-act="libNew"][data-kind="list"]');
      await a.fill('#liT', 'Before your first session');
      await a.fill('#liL', 'Fill in the consultation form\nBook your first call');
      await a.click('[data-act="libAud"]');
      await a.click('#audBody [data-act="audAll"][data-v=""]');
      await a.click(`#audBody [data-act="audOne"]:has-text("${ctx.who.client.name}")`);
      await a.click('[data-act="audDone"]');
      await a.click('#liGo');
      await a.waitForSelector('#libList .lib-i:has-text("Before your first session")', { timeout: 15000 });
      await until('the guide and the checklist on the server, for this client by name', async () => {
        const g = await itemOf(ctx, 'Eating out'),
          l = await itemOf(ctx, 'Before your first session');
        const s1 = g && (await sendOf(ctx, g.id)),
          s2 = l && (await sendOf(ctx, l.id));
        return !!(g && l && !g.to_all && !l.to_all && s1 && s1.direct && s2 && s2.direct && !s1.opened_at);
      });
      await recipes(ctx);
      assert.match(
        ctx.recipePrev,
        /Worked out from the ingredients in Ember.s food data/i,
        "the coach's preview says whose figures a food-list recipe carries",
      );

      // the client: one list, "From Coach Ann", under Nutrition and Learning, New on what is unopened
      await ctx.home(b);
      await space(ctx, '#cgLib [data-act="libOpen"]');
      const sp = await text(b, '#csBody');
      assert.match(sp, /From Coach Ann[\s\S]*Nutrition[\s\S]*Chicken and rice[\s\S]*Learning[\s\S]*Eating out/i);
      assert.doesNotMatch(sp.split(/From Coach Ann/i)[1], /Training/, 'no Training heading with nothing under it');
      assert.match(await text(b, '#cgLib [data-act="libOpen"]:has-text("Eating out")'), /Eating out\s+New/);
      assert.match(await text(b, '#cgLib'), /Before your first session\s+New/);
      assert.match(sp, /See all: 2 recipes · 2 new/);
      await show(b, '#cgFoodAll');
      await snap(b, 'space.from', { all: true, name: 'The Coach space: From Coach Ann', area: 'Library' });
      // the guide
      await b.click('#cgLib [data-act="libOpen"]:has-text("Eating out")');
      await b.waitForSelector('.sheet .guide');
      assert.match(
        await text(b, '.sheet >> nth=-1'),
        /Eating out[\s\S]*The short version \| Pick the protein first\.[\s\S]*General guidance, not medical advice/,
      );
      assert.equal(await b.getAttribute('.sheet .guide a', 'href'), 'https://example.com/eating-out');
      await snap(b, 'lib.guide', { all: true, name: 'A guide from the coach, open', area: 'Library' });
      await b.keyboard.press('Escape');
      await until('the guide marked opened, and not finished', async () => {
        const s = await sendOf(ctx, (await itemOf(ctx, 'Eating out')).id);
        return !!(s && s.opened_at && !s.done_at);
      });
      // the checklist: finished when every line is ticked
      await b.click('#cgLib [data-act="libOpen"]:has-text("Before your first session")');
      await b.waitForSelector('#libOpenB .chk');
      await b.click('#libOpenB .chk >> nth=0');
      await snap(b, 'lib.checklist', { name: 'A checklist from the coach, half ticked', area: 'Library' });
      await b.click('#libOpenB .chk >> nth=1');
      await until('the checklist marked finished', async () => {
        const s = await sendOf(ctx, (await itemOf(ctx, 'Before your first session')).id);
        return !!(s && s.done_at);
      });
      await b.keyboard.press('Escape');
      await ctx.celebrations(b);
      await b.waitForSelector('#cgLib');
      assert.match(await text(b, '#cgLib'), /Before your first session\s+Done/);
      assert.doesNotMatch(await text(b, '#cgLib'), /New/);

      // a recipe with the coach's own figures: says whose they are, logs as entered by hand
      await b.click('#csBody [data-act="foodOpen"]:has-text("Overnight oats")');
      await b.waitForSelector('#foLog');
      assert.match(
        await text(b, '#foBody'),
        /A serving \| 420 \| kcal \| 24 g \| protein[\s\S]*Your coach.s own figures, as typed\. Ember has not worked them out\.[\s\S]*60 g oats/i,
      );
      assert.equal(await b.locator('#foKeep').count(), 0, 'nothing to keep without ingredients Ember knows');
      await snap(b, 'lib.recipe.typed', {
        all: true,
        name: "A coach's recipe with the coach's own figures",
        area: 'Library',
      });
      await b.click('[data-seg="foodMeal"] [data-val="s"]');
      await b.click('#foLog');
      await until('a serving of the oats in the diary, as entered by hand', async () =>
        (await days(ctx)).e.some(e => e.n === 'Overnight oats' && e.k === 420 && e.src === 'Q' && e.m === 's'),
      );
      await until('the coach told it was logged', async () => {
        const s = await sendOf(ctx, (await itemOf(ctx, 'Overnight oats')).id);
        return !!(s && s.opened_at && s.done_at);
      });
      await ctx.celebrations(b);
      // the one from the food list: Ember's figures, the coach's allergen note as the coach's, and it can be kept
      await space(ctx, '#csBody [data-act="foodOpen"]');
      assert.match(await text(b, '#csBody [data-act="foodOpen"]:has-text("Overnight oats")'), /Logged/);
      await b.click('#csBody [data-act="foodOpen"]:has-text("Chicken and rice")');
      await b.waitForSelector('#foKeep');
      assert.match(
        await text(b, '#foBody'),
        /Worked out from the ingredients in Ember.s food data\.[\s\S]*From your coach: Check your stock cube for celery This is your coach.s own note\. Ember has not checked it[\s\S]*Method \| Cook the rice\. \| Fry the chicken\./i,
      );
      await snap(b, 'lib.recipe.ember', {
        all: true,
        name: "A coach's recipe worked out from Ember's food data",
        area: 'Library',
      });
      await b.click('#foKeep');
      await until("the recipe in the client's own recipe book", async () =>
        (await ctx.L.docs(ctx.who.client.id, 'recipes')).some(r => r.data.n === 'Chicken and rice'),
      );
      await ctx.celebrations(b);
      await ctx.closeSheets(b);

      // the coach: opened and finished, and nothing else
      await ctx.L.fresh(a, true);
      await shelf(a, 'vault');
      await a.waitForSelector('#libList .lib-i:has-text("Eating out")', { timeout: 20000 });
      assert.match(await text(a, '#libList .lib-i:has-text("Eating out")'), /Opened by 1 of 1/);
      await a.click('#libList .lib-i:has-text("Before your first session") [data-act="libEdit"]');
      await a.waitForSelector('#liWho');
      assert.match(await text(a, '#liWho'), /Bee \| Finished/);
      await snap(a, 'coach.lib.who', { name: "The coach's checklist: who has finished", area: 'Library' });
      await ctx.closeSheets(a);
      const cols = Object.keys(
        (await ctx.admin.from('coach_item_sends').select('*').eq('link_id', ctx.link.id)).data[0],
      ).sort();
      ctx.sendCols = cols;
      assert.ok(
        !cols.some(c => /body|note|answer|tick/.test(c)),
        'a send carries opened and finished, not what was ticked: ' + cols,
      );
      await a.click('nav.tabs [data-tab="clients"]');
    },
  },
  {
    id: 'lib-several',
    name: 'two guides chosen together and assigned in one go: both reach the client, and choosing is over',
    run: async ctx => {
      const { a, b, assert, until, text, snap } = ctx;
      const names = ['Packing for a trip', 'Sunday prep'];
      await ctx.closeSheets(a);
      await shelf(a, 'vault');
      for (const n of names) {
        await a.click('[data-act="libNew"]');
        await a.click('.sheet [data-act="libNew"][data-kind="guide"]');
        await a.fill('#liT', n);
        await a.fill('#liB', 'Keep it simple.');
        await a.click('[data-act="libAud"]');
        await a.click('#audBody [data-act="audAll"][data-v=""]');
        await a.click('[data-act="audDone"]');
        await a.click('#liGo');
        await a.waitForSelector(`#libList .lib-i:has-text("${n}")`, { timeout: 15000 });
      }
      assert.equal(await sendOf(ctx, (await itemOf(ctx, names[0])).id), undefined, 'nobody has it yet');
      await a.click('[data-act="lbmStart"]');
      for (const n of names) await a.click(`#libList .lib-i:has-text("${n}") [data-act="lbmPick"] >> nth=0`);
      assert.match(await text(a, '#lbmBar'), /2 chosen/);
      await a.click('#lbmGo');
      await a.waitForSelector('#lbmWho');
      await a.click(`#lbmWho [data-act="lbmOne"]:has-text("${ctx.who.client.name}")`);
      await snap(a, 'coach.lib.several', { name: 'Several things assigned together: who they go to', area: 'Library' });
      await a.click('#lbmSend');
      await noSheet(a);
      await until('both on the server for this client', async () => {
        for (const n of names) if (!(await sendOf(ctx, (await itemOf(ctx, n)).id))) return false;
        return true;
      });
      assert.equal(await a.locator('#lbmBar').count(), 0, 'choosing is over once they went');
      await ctx.home(b);
      await space(ctx, '#cgLib [data-act="libOpen"]');
      const got = await text(b, '#cgLib');
      for (const n of names) assert.match(got, new RegExp(n));
      await ctx.closeSheets(b);
      await a.click('nav.tabs [data-tab="clients"]');
    },
  },
  {
    id: 'lib-plan',
    name: 'a meal plan: a week from the recipes with one swap, started this Monday; the client has today on Today, the page, the swap, a meal logged, the shopping list; the coach sees how it is followed',
    run: async ctx => {
      const { a, b, assert, until, text, snap } = ctx;
      await ctx.closeSheets(a);
      await ctx.L.fresh(a, true);
      await recipes(ctx);
      if (!(await itemOf(ctx, 'Beef chilli'))) {
        await shelf(a, 'recipe');
        await a.waitForSelector('[data-act="ktNew"]');
        await a.click('.pg-a [data-act="ktNew"], #main [data-act="ktNew"]:not([data-kind]) >> nth=0');
        await a.click('.sheet [data-act="ktNew"][data-kind="recipe"]');
        await a.fill('#ktT', 'Beef chilli');
        await a.fill('#ktLn', '500 g beef mince');
        await a.click('[data-act="ktLine"]');
        await a.click('[data-act="ktHand"]');
        await a.fill('#ktPk', '590');
        await a.fill('#ktPp', '45');
        await a.fill('#ktPc', '50');
        await a.fill('#ktPf', '22');
        await a.click('#ktGo');
        await noSheet(a);
      }
      await shelf(a, 'menu');
      await a.click('#ktList [data-act="ktNew"][data-days="7"]');
      await a.waitForSelector('#mpGrid .mp-cell');
      await a.fill('#mpT', 'A week at 1,300');
      await a.fill('#mpTk', '1300');
      await a.fill('#mpTp', '100');
      const add = async (d, m, name) => {
        await a.click(`#mpGrid [data-act="mpAdd"][data-d="${d}"][data-m="${m}"]`);
        await a.click(`#mpPkList [data-act="mpPickRecipe"]:has-text("${name}")`);
        await a.waitForFunction(() => !document.querySelector('#mpPkList'));
      };
      await add(0, 'b', 'Overnight oats');
      await add(0, 'd', 'Chicken and rice');
      await a.click('#mpGrid [data-act="mpAdd"][data-d="0"][data-m="s"]');
      await a.fill('#mpPkN', 'Greek yoghurt and honey');
      await a.fill('#mpPkK', '210');
      await a.fill('#mpPkP', '18');
      await a.click('[data-act="mpPickType"]');
      await a.waitForFunction(() => !document.querySelector('#mpPkList'));
      // one swap the coach allows, for dinner
      await a.click('#mpGrid .mp-slot:has-text("Chicken and rice")');
      await a.click('[data-act="mpAltAdd"]');
      await a.click('#mpPkList [data-act="mpPickRecipe"]:has-text("Beef chilli")');
      await a.waitForSelector('#mpSl:has-text("Beef chilli")');
      await a.keyboard.press('Escape');
      await ctx.settle(a, 400);
      await a.click('#mpGrid [data-act="mpDayMenu"][data-i="0"]');
      for (const btn of await a.locator('#mpCopyTo .chk').all()) await btn.click();
      await a.click('[data-act="mpDayCopyGo"]');
      await a.waitForFunction(() => document.querySelectorAll('#mpGrid .mp-slot').length === 21);
      ctx.planDay = await text(a, '#mpGrid .mp-col:first-child');
      await a.click('#mpGo');
      await a.waitForSelector('.toast [data-act="mpStartLast"]', { timeout: 15000 });
      await a.click('.toast [data-act="mpStartLast"]');
      await a.waitForSelector('#mpSt');
      // plans can be lined up after the one a client is on; this one starts from a date
      if (await a.locator('#mpWhen [data-h="date"]').count()) await a.click('#mpWhen [data-h="date"]');
      await a.fill('#mpD', monday());
      await a.click(`#mpSt [data-act="mpStartPick"]:has-text("${ctx.who.client.name}")`);
      await snap(a, 'coach.plan.start', { name: 'The coach starts a client on a meal plan', area: 'Library' });
      await a.click('#mpSGo');
      await until('the plan sent with this Monday as its first day', async () => {
        const it = await itemOf(ctx, 'A week at 1,300'),
          s = it && (await sendOf(ctx, it.id));
        return !!(s && s.start_on === monday());
      });
      await ctx.closeSheets(a);

      // the client: today's meals on Today, as a plan to follow if it suits
      const before = (await days(ctx)).e.length;
      await ctx.home(b);
      await b.waitForSelector('#menuToday', { timeout: 20000 });
      const t = await text(b, '#menuToday');
      assert.match(t, /From your coach, Coach Ann[\s\S]*A week at 1,300/);
      assert.match(
        t,
        /Overnight oats[\s\S]*Chicken and rice[\s\S]*Swap[\s\S]*Greek yoghurt and honey[\s\S]*Log the whole day/,
      );
      assert.match(t, /A plan to follow if it suits the day, not a rule/);
      assert.equal((await days(ctx)).e.length, before, 'starting a plan writes nothing in the diary');
      await show(b, '#menuToday');
      await snap(b, 'plan.today', {
        all: true,
        name: "Today with the day's meals from the coach's plan",
        area: 'Meal plan',
      });
      // the swap the coach allowed
      await b.click('#menuToday [data-act="mpSwap"]');
      await b.waitForSelector('#mpSwList');
      assert.match(await text(b, '#mpSwList'), /Chicken and rice[\s\S]*as planned[\s\S]*Beef chilli/);
      await snap(b, 'plan.swap', { name: 'Swapping a meal for one the coach allowed', area: 'Meal plan' });
      await b.click('#mpSwList [data-act="mpSwapGo"][data-a="1"]');
      await b.waitForFunction(() => /Beef chilli/.test(document.querySelector('#menuToday')?.textContent || ''));
      await b.click('#menuToday .entry:has-text("Beef chilli") [data-act="mpLogT"]');
      await b.waitForFunction(() => /Logged/.test(document.querySelector('#menuToday')?.textContent || ''), null, {
        timeout: 15000,
      });
      await ctx.celebrations(b);
      await until('the chilli in the diary', async () => (await days(ctx)).e.some(e => e.n === 'Beef chilli'));
      const chilli = (await days(ctx)).e.find(e => e.n === 'Beef chilli');
      assert.ok(
        chilli.src === 'Q' && chilli.m === 'd',
        "the coach's own figures go in as entered by hand, at dinner: " + JSON.stringify(chilli),
      );
      ctx.chilli = chilli;
      console.log('      Today after the swap:', await text(b, '#menuToday'));
      assert.match(await text(b, '#menuToday'), /Beef chilli[\s\S]*Logged[\s\S]*Log the rest of the day/);
      // the plan's page
      await b.click('#mpOpenB');
      await b.waitForSelector('#mpPg #mpDayCard');
      assert.match(await text(b, '#mpPg'), /Today[\s\S]*Overnight oats[\s\S]*Beef chilli[\s\S]*Logged/);
      assert.equal(await b.locator('#mpPgStrip button').count(), 7);
      await snap(b, 'plan.page', { all: true, name: "The meal plan's page", area: 'Meal plan' });
      await b.click('.sheet-f [data-act="mpShop"]');
      await b.waitForSelector('#mpShopList .chk');
      ctx.shop = await text(b, '#sheets .scrim:last-child .sheet');
      assert.match(ctx.shop, /Also on the plan[\s\S]*Greek yoghurt and honey/i);
      await b.click('#mpShopList .chk');
      assert.equal(await b.getAttribute('#mpShopList .chk', 'aria-pressed'), 'true');
      await snap(b, 'plan.shop', { all: true, name: "The week's shopping list", area: 'Meal plan' });
      await ctx.closeSheets(b);
      // opened from Today, the plan is no longer New in the Coach space
      const planSend = async () => sendOf(ctx, (await itemOf(ctx, 'A week at 1,300')).id);
      await until('the plan marked opened on the server', async () => !!(await planSend()).opened_at, 8000).catch(
        () => {},
      );
      console.log('      the plan, once opened from Today: opened_at', (await planSend()).opened_at);
      await ctx.home(b);
      await space(ctx, '#csBody [data-act="foodOpen"]');
      const planRow = await text(b, '#csBody [data-act="foodOpen"]:has-text("A week at 1,300")');
      await ctx.closeSheets(b);
      assert.doesNotMatch(planRow, /New/, 'a plan the client has opened and logged from is not marked New: ' + planRow);
      const names = (await days(ctx)).e.map(e => e.n);
      assert.ok(
        !names.includes('Greek yoghurt and honey') && !names.includes('Chicken and rice'),
        'only what was logged is in the diary: ' + names,
      );

      // the coach: the plan on the client's Nutrition section, and how it is followed
      await until(
        "the client's copy with the chilli",
        async () =>
          ((((await ctx.shared()).view || {}).days || {})[today()] || { e: [] }).e.some(e => e.n === 'Beef chilli'),
        100000,
      );
      await ctx.openClient(a, 'food');
      await a.waitForFunction(
        () => /A week at 1,300/.test(document.querySelector('#mpCard')?.textContent || ''),
        null,
        { timeout: 20000 },
      );
      const card = await text(a, '#mpCard');
      ctx.planCard = card;
      assert.match(
        card,
        /Meal plan[\s\S]*A week at 1,300[\s\S]*from Mon[\s\S]*1 of \d+ planned meals logged in the last seven days/,
      );
      await show(a, '#mpCard');
      await snap(a, 'coach.plan.card', {
        name: "The coach: a client's meal plan and how it is followed",
        area: 'Meal plan',
      });
      await ctx.closeSheets(a);
      await a.click('nav.tabs [data-tab="clients"]');
    },
  },
  {
    id: 'lib-package',
    name: 'a package: a lesson with a question, a habit, a weigh-in and a note on day 3, started today; the client has the step on Today, the lesson, a reflection sent, the journey; the coach sees progress and the reflection',
    run: async ctx => {
      const { a, b, assert, until, text, snap } = ctx;
      await ctx.closeSheets(a);
      await ctx.L.fresh(a, true);
      await shelf(a, 'pkgs');
      await a.waitForSelector('[data-act="pkgNew"]');
      await a.click('[data-act="pkgNew"]');
      await a.fill('#pkT', 'Ignite phase');
      await a.fill('#pkA', 'Two weeks to build the habits that make the rest easy.');
      await a.click('[data-act="pkgCover"][data-c="sea"]');
      // a lesson written in the package, with the one thing to remember and a question
      await a.click('[data-act="pkgAdd"][data-k="lesson"]');
      ctx.lessonSheet = await text(a, '.sheet >> nth=-1');
      if (await a.locator('[data-act="pkgPick"]:has-text("Eating out")').count()) {
        await a.click('[data-act="pkgPick"]:has-text("Eating out")');
        await a.click('[data-act="pkgPickDone"]');
        await a.click('.pk-chip.k-lesson');
      }
      await a.fill('#plQ', 'What made you start?');
      await a.fill('#pkSD', '1');
      await a.click('[data-act="pkgStepSave"]');
      await a.click('[data-act="pkgAdd"][data-k="stat"]');
      await a.fill('#pkSD', '1');
      await a.click('[data-act="pkgStepSave"]');
      await a.click('[data-act="pkgAdd"][data-k="habit"]');
      await a.fill('#phT', 'Protein at breakfast');
      await a.fill('#pkSD', '1');
      await a.click('[data-act="pkgStepSave"]');
      await a.click('[data-act="pkgAdd"][data-k="note"]');
      await a.fill('#pnT', 'Two days in. Proud of you.');
      await a.fill('#pkSD', '3');
      await a.click('[data-act="pkgStepSave"]');
      assert.equal(await a.locator('.pk-board .pk-chip').count(), 4);
      await a.click('#pkGo');
      await a.waitForSelector('.pk-view', { timeout: 15000 });
      await a.click('.pk-view [data-act="pkgStartFor"]');
      await a.fill('#pkD', today());
      await a.click(`[data-act="pkgStartPick"]:has-text("${ctx.who.client.name}")`);
      await a.click('#pkSGo');
      await a.waitForFunction(() => /Bee/.test(document.querySelector('.pk-view')?.textContent || ''), null, {
        timeout: 15000,
      });
      assert.match(await text(a, '.pk-view'), /Bee[\s\S]*Day 1 of 14 · 0 of 3 done/);

      // the client: the day's step on Today, the habit and the weigh-in in To do today
      await ctx.home(b);
      await b.waitForSelector('#pkToday', { timeout: 20000 });
      assert.match(await text(b, '#pkToday'), /Ignite phase[\s\S]*Eating out/);
      assert.match(await text(b, '#main'), /To do today[\s\S]*Protein at breakfast/);
      await show(b, '#pkToday');
      await snap(b, 'pkg.today', { all: true, name: "Today with the package's step of the day", area: 'Package' });
      await b.click('#pkToday .pk-hero');
      await b.waitForSelector('#libOpenB .pk-q');
      assert.match(await text(b, '#libOpenB'), /Pick the protein first[\s\S]*What made you start\?/);
      ctx.lessonClient = await text(b, '.sheet >> nth=-1');
      await b.fill('#pkRf', "My daughter's wedding in June.");
      await snap(b, 'pkg.lesson', { all: true, name: 'A lesson of a package, with its question', area: 'Package' });
      await b.click('[data-act="pkgRefl"][data-send="1"]');
      await b.waitForSelector('#pkFoot :text("Done. Undo")');
      await snap(b, 'pkg.lesson.sent', { name: 'The lesson once the reflection is sent', area: 'Package' });
      await ctx.closeSheets(b);
      await ctx.celebrations(b);
      await b.waitForSelector('#pkToday .pk-hero.done, #pkToday [data-act="pkgDone"][aria-pressed="true"]');
      ctx.pkTodayAfter = await text(b, '#pkToday');
      await b.click('#pkToday .pk-today-h');
      await b.waitForSelector('#pkJr .pk-cv');
      const jr = await text(b, '#pkJr');
      ctx.pkJr = jr;
      assert.match(
        jr,
        /Ignite phase[\s\S]*Day 1 of 14[\s\S]*of 3 done[\s\S]*Week 1[\s\S]*Eating out[\s\S]*Weigh-in[\s\S]*A note from your coach/i,
      );
      assert.doesNotMatch(jr, /Proud of you/, 'the note for day 3 is not readable on day 1');
      await snap(b, 'pkg.journey', { all: true, name: "The package's journey page", area: 'Package' });
      await ctx.closeSheets(b);

      // the coach: the strip under the client's header, and the package's page with the reflection
      await until(
        "the client's copy with the lesson done and the reflection",
        async () => {
          const s = await ctx.shared();
          return Object.keys(s.pkr || {}).length === 1 && Object.keys(s.pkg || {}).length === 1;
        },
        60000,
      );
      const sent = await ctx.shared();
      assert.match(JSON.stringify(sent.pkr), /wedding in June/);
      await ctx.openClient(a);
      await a.waitForFunction(() => /Ignite phase/.test(document.querySelector('#chPkg')?.textContent || ''), null, {
        timeout: 15000,
      });
      ctx.chPkg = await text(a, '#chPkg');
      assert.match(ctx.chPkg, /Ignite phase[\s\S]*Day 1 of 14 · [12] of 3 done/);
      await snap(a, 'coach.pkg.strip', {
        name: "The coach: the package strip under a client's header",
        area: 'Package',
      });
      await ctx.closeSheets(a);
      await shelf(a, 'pkgs');
      await a.click('#pkgList [data-act="lbGo"]:has-text("Ignite phase")');
      await a.waitForSelector('.pk-refl', { timeout: 15000 });
      assert.match(await text(a, '.pk-view'), /Bee[\s\S]*What made you start\?[\s\S]*wedding in June/);
      await snap(a, 'coach.pkg.page', {
        name: "The coach: a package's page with who is on it and reflections",
        area: 'Package',
      });
      await a.click('nav.tabs [data-tab="clients"]');
    },
  },
  {
    id: 'lib-call',
    name: 'booking a call: the coach puts up two times, the client books one from the Coach space, it is in their calendar, and they give it back',
    run: async ctx => {
      const { a, b, assert, until, text, snap } = ctx;
      const slots = async () =>
        (
          await ctx.admin
            .from('coach_slots')
            .select('id, link_id, mins, label')
            .eq('coach_id', ctx.who.coach.id)
            .order('starts_at')
        ).data;
      const evs = async () =>
        ((((await ctx.L.docs(ctx.who.client.id, 'profile'))[0] || {}).data || {}).plan || {}).ev || [];
      await ctx.closeSheets(a);
      await ctx.L.fresh(a, true);
      await a.click('nav.tabs [data-tab="clients"]');
      await ctx.act(a, 'coSlots');
      await a.waitForSelector('#slBody #slD');
      await a.fill('#slD', new Date(Date.now() + 2 * 864e5).toLocaleDateString('en-CA'));
      await a.fill('#slT', '18:00');
      await a.selectOption('#slW', '2');
      await a.fill('#slL', 'Check-in call');
      await a.click('[data-act="slotAdd"]');
      await a.waitForSelector('#slList');
      await until('two open times', async () => (await a.locator('#slList .pill:has-text("Open")').count()) === 2);
      assert.equal((await slots()).length, 2);
      await ctx.closeSheets(a);

      await ctx.home(b);
      await space(ctx, '#cgSlots [data-act="slotBook"]');
      assert.match(await text(b, '#cgSlots'), /Pick a time that suits you[\s\S]*18:00 30 min/);
      await show(b, '#cgSlots');
      await snap(b, 'call.open', { all: true, name: 'The Coach space: times for a call', area: 'Calls' });
      await b.click('#cgSlots [data-act="slotBook"] >> nth=0');
      await b.waitForSelector('#cgSlots [data-act="slotCancel"]');
      ctx.callBooked = await text(b, '#cgSlots');
      assert.match(ctx.callBooked, /at 18:00 \| Check-in call, 30 minutes\. It is in your calendar\./);
      await show(b, '#cgSlots');
      await snap(b, 'call.booked', { all: true, name: 'The Coach space: a call booked', area: 'Calls' });
      await until(
        'the booking on the server',
        async () => (await slots()).filter(x => x.link_id === ctx.link.id).length === 1,
      );
      await until("the call in the client's own calendar", async () =>
        (await evs()).some(e => /^sl/.test(e.id) && e.tm === '18:00' && /Check-in call with/.test(e.t)),
      );
      // it shows on their calendar on that day
      await ctx.closeSheets(b);
      await b.click('.tabs [data-tab="today"]');
      await b.click('#fvHead [data-act="cal"]');
      await ctx.settle(b, 800);
      // the calendar is a page of its own now, not a sheet
      ctx.calText = await text(b, (await b.locator('.sheet').count()) ? '.sheet >> nth=-1' : '#main');
      await snap(b, 'call.calendar', { name: "The client's calendar with the call on it", area: 'Calls' });
      await ctx.closeSheets(b);
      // the coach sees who booked
      await ctx.act(a, 'coSlots');
      await a.waitForSelector(`#slList .pill.good:has-text("${ctx.who.client.name}")`, { timeout: 20000 });
      await snap(a, 'coach.call', { name: "The coach's times, one booked", area: 'Calls' });
      await ctx.closeSheets(a);
      // giving it back opens the time again and takes it out of the calendar
      await space(ctx, '#cgSlots [data-act="slotCancel"]');
      await b.click('#cgSlots [data-act="slotCancel"]');
      await until('the time open again', async () => (await slots()).every(x => !x.link_id));
      await until('gone from the calendar', async () => !(await evs()).some(e => /^sl/.test(e.id)));
      await b.waitForSelector('#cgSlots [data-act="slotBook"]');
      await ctx.closeSheets(b);
      // the coach takes the open times down, so nothing is left for later flows
      await ctx.admin.from('coach_slots').delete().eq('coach_id', ctx.who.coach.id);
      await ctx.home(b);
    },
  },
  {
    id: 'lib-misc',
    name: 'the rest: the search over what the coach gave, the chat button when Today is scrolled, the day after a swap',
    run: async ctx => {
      const { b, assert, text } = ctx;
      await ctx.home(b);
      // does the page scroll sideways once the chat button has tucked away?
      await b.evaluate(() => {
        const m = document.scrollingElement;
        m.scrollTop = 600;
        const el = document.querySelector('#main');
        if (el) el.scrollTop = 600;
        window.scrollTo(0, 600);
      });
      await ctx.settle(b, 900);
      const side = await b.evaluate(() => {
        const de = document.documentElement,
          fab = document.querySelector('#msgFab'),
          r = fab && fab.getBoundingClientRect();
        window.scrollTo(200, window.scrollY);
        const out = {
          over: de.scrollWidth - innerWidth,
          scrollX: window.scrollX,
          fab: r ? Math.round(r.left) + '..' + Math.round(r.right) : 'none',
          cls: fab ? fab.className : '',
          ox: getComputedStyle(de).overflowX + '/' + getComputedStyle(document.body).overflowX,
        };
        window.scrollTo(0, 0);
        return out;
      });
      console.log('      Today scrolled down:', JSON.stringify(side));
      ctx.side = side;
      await b.evaluate(() => window.scrollTo(0, 0));
      // one search across everything the coach gave, once there are more than six things
      await space(ctx);
      if (await b.locator('#cgLibQ').count()) {
        await b.fill('#cgLibQ', 'eating');
        await ctx.settle(b, 600);
        const found = await text(b, '#fromCo');
        assert.match(found, /Eating out/);
        assert.doesNotMatch(found, /Overnight oats/, 'a search for the guide leaves the recipes out');
        await b.fill('#cgLibQ', 'zzzz');
        await ctx.settle(b, 600);
        assert.match(await text(b, '#fromCo'), /Nothing matches that/);
        await ctx.snap(b, 'space.search.none', {
          name: 'The Coach space: a search that finds nothing',
          area: 'Library',
        });
        await b.fill('#cgLibQ', '');
        await ctx.settle(b, 400);
      } else console.log('      (six things or fewer from the coach: no search box to try)');
      await ctx.closeSheets(b);
      assert.equal(side.scrollX, 0, 'Today does not scroll sideways: ' + JSON.stringify(side));
    },
  },
  {
    id: 'lib-plan-swap-size',
    name: "a day sized to the client's calories still comes to about their target after a swap",
    run: async ctx => {
      const { b, assert, text } = ctx;
      const it = await itemOf(ctx, 'A week at 1,300');
      assert.ok(it, 'the meal plan from the flow before');
      await ctx.home(b);
      try {
        await b.waitForSelector('#menuToday', { timeout: 20000 });
        if (!/Beef chilli/.test(await text(b, '#menuToday'))) {
          await b.click('#menuToday [data-act="mpSwap"]');
          await b.click('#mpSwList [data-act="mpSwapGo"][data-a="1"]');
          await b.waitForFunction(() => /Beef chilli/.test(document.querySelector('#menuToday')?.textContent || ''));
        }
        await b.click('#mpOpenB');
        await b.waitForSelector('#mpPg #mpDayCard');
        const pg = await text(b, '#mpPg'),
          tm = pg.match(/Today \| ([\d,]+) kcal/),
          gm = pg.match(/Sized to your own target of ([\d,]+) kcal/);
        assert.ok(tm, 'the plan page names the day: ' + pg.slice(0, 600));
        if (!gm) {
          // a target within a quarter serving of what the day was built to leaves it at one serving, unsized
          console.log('      (the day is at one serving for this target, so there is no sizing to check)');
          return;
        }
        const total = Number(tm[1].replace(',', '')),
          target = Number(gm[1].replace(',', ''));
        assert.ok(
          total <= target * 1.15,
          `the page says the day is sized to ${target} kcal, and the day shown comes to ${total} kcal`,
        );
      } finally {
        await ctx.closeSheets(b);
      }
    },
  },
];
