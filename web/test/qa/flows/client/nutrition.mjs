// The client pass, nutrition in one flow and supplement stacks (Cillian's feedback, 8 Dec 2026: C10, C11, P8):
// the coach works out a target from what the client shares and sends it, makes a stack template and adds it to
// this client; the client finds the stack under Nutrition, opens a supplement, copies the code, and ticks it.
// Run: node test/qa/client.mjs --no-build --no-walk --flows nutrition --port 8814 --out /tmp/qc-nutrition
const num = s => Number(String(s).replace(/,/g, ''));

export default [
  {
    id: 'nf-target',
    name: 'the coach opens Targets and meal plan: the calculator starts from what the client shares, and Send offers the target',
    run: async ctx => {
      const { a, assert, until, text, snap } = ctx;
      await ctx.openClient(a, 'food');
      await a.click('#cvTargets [data-act="nfOpen"]');
      await a.waitForSelector('#nfBox', { timeout: 15000 });
      // the client shares weight, so sex, age, height and weight are there already
      assert.ok(num(await a.inputValue('#nfKg')) > 30, 'weight from the shared copy');
      assert.ok(num(await a.inputValue('#nfCm')) > 120, 'height from the shared copy');
      await a.click('#nfCalc [data-name="nfRate"][data-val="-0.25"]');
      const out = await text(a, '#nfOut');
      assert.match(out, /BMR[\s\S]*Estimate[\s\S]*Daily burn[\s\S]*Estimate/i);
      ctx.nfK = num(await a.inputValue('#nfK'));
      assert.ok(ctx.nfK >= 1200, 'a target');
      assert.match(await text(a, '#nfPlan'), /Build a plan to [\d,]+ kcal/);
      await snap(a, 'nf.flow', { name: 'Targets and meal plan, the coach', area: 'Nutrition' });
      await a.click('#nfGo');
      await until('the target offered on the server', async () => ((await ctx.assign()).t || {}).k === ctx.nfK);
      await ctx.closeSheets(a);
    },
  },
  {
    id: 'nf-stack',
    name: 'a stack template with a dose, brand, link, code and note, added to the client as their own copy',
    run: async ctx => {
      const { a, assert, until, text } = ctx;
      await ctx.openClient(a, 'food');
      await a.click('#cvTargets [data-act="nfOpen"]');
      await a.waitForSelector('#nfSupp', { timeout: 15000 });
      await a.click('#nfSupp [data-act="skLib"]');
      await a.waitForSelector('#skLib');
      if (await a.locator('[data-act="skExamples"]').count()) await a.click('[data-act="skExamples"]');
      await a.click('#skRows [data-act="skEdit"] >> nth=0');
      await a.waitForSelector('#skItems');
      await a.fill('#skItems [data-i="0"][data-k="amt"]', '2,000 IU');
      await a.fill('#skItems [data-i="0"][data-k="brand"]', 'Example brand');
      await a.fill('#skItems [data-i="0"][data-k="url"]', 'https://shop.example.ie/d3');
      await a.fill('#skItems [data-i="0"][data-k="code"]', 'BEE10');
      await a.fill('#skItems [data-i="0"][data-k="tags"]', 'Bones, Winter');
      await a.fill('#skItems [data-i="0"][data-k="note"]', 'Through the winter months.');
      await a.click('#skGo');
      await a.waitForTimeout(300);
      await ctx.closeSheets(a);
      await ctx.openClient(a, 'food');
      await a.click('#cvTargets [data-act="nfOpen"]');
      await a.waitForSelector('#nfTpls [data-act="skGive"]', { timeout: 15000 });
      await a.click('#nfTpls [data-act="skGive"] >> nth=0');
      await until('the stack on the server, in the supplements part', async () => {
        const s = (await ctx.assign()).supps || {};
        const d3 = (s.list || []).find(x => x.n === 'Vitamin D3');
        return !!(d3 && d3.code === 'BEE10' && d3.st && (s.stacks || []).some(m => m.sid === d3.st && m.from));
      });
      // the sheet is drawn once the server has answered the app, a moment after the row is there to read
      await a.waitForFunction(() => /Vitamin D3/.test((document.querySelector('#nfStacks') || {}).textContent || ''));
      assert.match(await text(a, '#nfStacks'), /Morning stack[\s\S]*Vitamin D3[\s\S]*2,000 IU/);
      await ctx.closeSheets(a);
    },
  },
  {
    id: 'nf-client',
    name: 'the client: Supplements under Nutrition, a supplement with its details, the code copied, ticked for today',
    run: async ctx => {
      const { b, assert, until, text, snap } = ctx;
      await ctx.home(b);
      await ctx.act(b, 'tab', { tab: 'nutrition' });
      await b.waitForSelector('#nvKitchen [data-act="suppPage"]', { timeout: 20000 });
      await b.click('#nvKitchen [data-act="suppPage"]');
      await b.waitForSelector('#suppBody');
      const pg = await text(b, '#suppBody');
      assert.match(pg, /Morning stack[\s\S]*Vitamin D3[\s\S]*2,000 IU/i);
      assert.match(pg, /General guidance from your coach, not medical advice/);
      await snap(b, 'supps.page', { all: true, name: 'Supplements, the client', area: 'Nutrition' });
      await b.click('#suppBody [data-act="suppItem"]:has-text("Vitamin D3")');
      await b.waitForSelector('#spItem');
      const it = await text(b, '#spItem');
      assert.match(it, /Bones[\s\S]*Dose[\s\S]*2,000 IU[\s\S]*Brand[\s\S]*Example brand/);
      assert.match(it, /BEE10/);
      assert.match(it, /Open shop\.example\.ie/);
      assert.match(it, /Through the winter months/);
      assert.equal(await b.getAttribute('#spBuy', 'rel'), 'noopener noreferrer');
      await snap(b, 'supps.item', { all: true, name: 'A supplement, the client', area: 'Nutrition' });
      await b
        .context()
        .grantPermissions(['clipboard-read', 'clipboard-write'])
        .catch(() => {});
      await b.click('[data-act="suppCode"]');
      await b.waitForTimeout(300);
      await ctx.closeSheets(b);
      // ticked from the page, which is the same tick To do today has
      await b.click('#nvKitchen [data-act="suppPage"]');
      await b.waitForSelector('#suppBody');
      const id = await b.getAttribute('#suppBody .sp-row:has-text("Vitamin D3") [data-act="suppTick"]', 'data-id');
      await b.click('#suppBody .sp-row:has-text("Vitamin D3") [data-act="suppTick"]');
      await until(
        'ticked on the page',
        async () =>
          (await b.getAttribute(`#suppBody [data-act="suppTick"][data-id="${id}"]`, 'aria-pressed')) === 'true',
      );
      await ctx.closeSheets(b);
    },
  },
];
