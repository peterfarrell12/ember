// A client's referral link, both ends (Marketing B3). The feature is built switched off, so first the tile must
// be absent; then, with the switch on for both pages and the coach's page published, the client makes a link,
// an enquiry comes through it as the site's server would send it, the coach reads "Sent by" a first name and
// initial on the lead, the client reads a count of one and never who, and switching the link off kills it.
const flag = async (ctx, pg, on) => {
  await pg.evaluate(v => {
    const f = JSON.parse(localStorage.getItem('ember:features') || '{}');
    if (v) f.referLink = true;
    else delete f.referLink;
    localStorage.setItem('ember:features', JSON.stringify(f));
  }, on);
  await pg.reload();
  await ctx.settle(pg, 1500);
};
const hub = async (ctx, b) => {
  await ctx.home(b);
  await b.click('.tabs [data-tab="hub"]');
  await b.waitForSelector('#hubMsgs');
  await ctx.settle(b, 1200);
};

export default [
  {
    id: 'refer.off',
    name: 'with the switch off there is no Share your coach tile, and the action does nothing',
    run: async ctx => {
      const { b, assert } = ctx;
      await hub(ctx, b);
      assert.equal(await b.locator('#hubRefer').count(), 0);
      await ctx.act(b, 'rfOpen');
      await ctx.settle(b, 300);
      assert.equal(await b.locator('#rfBody').count(), 0);
    },
  },
  {
    id: 'refer.link',
    name: 'the client makes a link; an enquiry through it is "Sent by" for the coach and a count of one for the client; off kills it',
    run: async ctx => {
      const { a, b, assert, admin, until, text, snap } = ctx;
      const coach = ctx.link.coach_id;
      // a published page for the coach, pages open, and the coach's own thank-you line
      await admin.from('ember_settings').upsert({ key: 'pages_public', value: true });
      const slug = 'qa-refer-' + String(Date.now()).slice(-7);
      const { error: e1 } = await admin.from('coach_pages').upsert(
        {
          coach_id: coach,
          slug,
          name: 'Coach QA',
          about: 'About',
          open: true,
          state: 'published',
          refer_line: 'Thank you for passing my name on.',
        },
        { onConflict: 'coach_id' },
      );
      assert.equal(e1, null, e1 && e1.message);
      const { data: pg } = await admin.from('coach_pages').select('slug').eq('coach_id', coach).single();

      await flag(ctx, b, true);
      await hub(ctx, b);
      await b.waitForSelector('#hubRefer', { timeout: 20000 });
      assert.match(await text(b, '#hubRefer'), /Share your coach/);
      await b.click('#hubRefer');
      await b.waitForSelector('#rfMake');
      assert.match(await text(b, '#rfBody'), /never who/);
      assert.match(await text(b, '#rfLine'), /Thank you for passing my name on\./);
      assert.equal(await b.locator('#rfLink').count(), 0, 'nothing is made until asked for');
      await snap(b, 'refer.before', { all: true, name: 'Share your coach, before a link is made', area: 'Hub' });
      await b.click('#rfMake');
      await b.waitForSelector('#rfLink');
      const shown = await text(b, '#rfLink');
      const token = (shown.match(/\?by=(r[0-9a-f]{20})/) || [])[1];
      assert.ok(token, 'the link carries a token: ' + shown);
      assert.ok(shown.includes(`embertrain.com/${pg.slug}?by=`), shown);
      await snap(b, 'refer.link', { all: true, name: 'Share your coach, with the link', area: 'Hub' });
      await ctx.closeSheets(b);

      // the enquiry, as the site's server sends it
      const { data: res, error: e2 } = await admin.rpc('coach_page_enquire', {
        p_slug: pg.slug,
        p: { first: 'Niamh', last: 'Friend', email: `niamh.${Date.now()}@example.test`, by: token },
        p_net: 'qa-refer',
      });
      assert.equal(e2, null, e2 && e2.message);
      assert.equal(res.ok, true);
      const { data: leads } = await admin
        .from('coach_leads')
        .select('id, src, src_tag')
        .eq('ws', coach)
        .eq('first', 'Niamh');
      assert.equal(leads.length, 1);
      assert.equal(leads[0].src + '|' + leads[0].src_tag, 'client|referral');

      // the coach: the lead says who sent them, by first name and initial, and never the token
      await ctx.L.fresh(a, true);
      await ctx.act(a, 'slOpen', { lead: leads[0].id });
      await a.waitForFunction(() => /Niamh Friend/.test(document.body.innerText), null, { timeout: 20000 });
      await ctx.settle(a, 800);
      const page = await a.evaluate(() => document.body.innerText);
      assert.match(page, /Sent by: [A-Z][a-z]+( [A-Z]\.)?/);
      assert.ok(!page.includes(token), 'the token is never shown to the coach');
      await ctx.closeSheets(a);

      // the client: a count, never who
      await hub(ctx, b);
      await until('the count on the tile', async () => {
        await b.reload();
        await hub(ctx, b);
        return /1 person has got in touch/.test(await text(b, '#hubRefer'));
      });
      await b.click('#hubRefer');
      await b.waitForSelector('#rfCount');
      assert.ok(!/Niamh/.test(await text(b, '#rfBody')), 'never who');
      // switched off: the link is gone, and an enquiry with the old token is an ordinary one
      await b.click('#rfOff');
      await b.waitForSelector('#rfMake');
      await ctx.closeSheets(b);
      const { data: again } = await admin.rpc('coach_page_enquire', {
        p_slug: pg.slug,
        p: { first: 'Oisin', email: `oisin.${Date.now()}@example.test`, by: token },
        p_net: 'qa-refer-2',
      });
      assert.equal(again.ok, true);
      const { data: l2 } = await admin.from('coach_leads').select('src').eq('ws', coach).eq('first', 'Oisin');
      assert.equal(l2[0].src, 'page');
      // left as it was found: the switch off again
      await flag(ctx, b, false);
    },
  },
];
