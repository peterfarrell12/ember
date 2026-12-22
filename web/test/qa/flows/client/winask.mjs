// A client's win offered as a result for the coach's page (Clients C2). It is built switched off
// (FEATURES.winAsk, the owner's decision), so first the button must be absent with a win on the page; then, with
// the switch on, "Ask to share this" opens the results ask for that client with the win's words as the hint, and
// nothing is asked of the client until the coach sends it.
const flag = async (pg, on) =>
  pg.evaluate(v => {
    const f = JSON.parse(localStorage.getItem('ember:features') || '{}');
    if (v) f.winAsk = true;
    else delete f.winAsk;
    localStorage.setItem('ember:features', JSON.stringify(f));
  }, on);

export default [
  {
    id: 'winask.ask',
    name: 'a weigh-in is a win; with the switch off there is no Ask to share this, with it on it opens the results ask for that client',
    run: async ctx => {
      const { a, b, assert, until, text, snap, act, settle } = ctx;
      // the client weighs in today, and it reaches the coach in the copy their app sends
      await ctx.home(b);
      await act(b, 'pgBody');
      await b.waitForSelector('#pgKg');
      await b.fill('#pgKg', '64.2');
      await b.click('[data-act="pgBodySave"]');
      await b.waitForSelector('.toast:has-text("Saved.")');
      await ctx.celebrations(b);
      await ctx.home(b);
      await until('the weigh-in in the shared copy', async () => JSON.stringify(await ctx.shared()).includes('64.2'));

      // off: the win is there, the button is not
      await flag(a, false);
      await ctx.openClient(a, 'over');
      await a.waitForSelector('#chWins', { timeout: 15000 });
      assert.match(await text(a, '#chWins'), /Weighed in[\s\S]*64\.2 kg/);
      assert.equal(await a.locator('#chWins [data-act="chWinShare"]').count(), 0, 'no ask while the switch is off');

      // on: the button opens the results ask, this client chosen and the win named
      await flag(a, true);
      await ctx.openClient(a, 'over');
      await a.waitForSelector('#chWins [data-act="chWinShare"]', { timeout: 15000 });
      await snap(a, 'wa.win', { name: "A client's win with Ask to share this", area: 'Clients' });
      // by its words: a full week of sessions can be a win above it
      await a.locator('#chWins .ov-n', { hasText: 'Weighed in' }).locator('[data-act="chWinShare"]').click();
      await a.waitForSelector('#wrEd');
      assert.equal(await a.inputValue('#wrL'), ctx.link.id, 'the client of the win is the one chosen');
      assert.match(await text(a, '#wrFrom'), /From their win: Weighed in[\s\S]*64\.2 kg/);
      await snap(a, 'wa.ask', { name: 'The results ask, opened from a win', area: 'Clients' });
      // nothing has been asked of the client yet
      const { data } = await ctx.admin.from('coach_page_results').select('id').eq('link_id', ctx.link.id);
      assert.equal((data || []).length, 0, 'nothing asked until the coach sends it');
      await ctx.closeSheets(a);
      await flag(a, false);
      await settle(a, 300);
    },
  },
];
