// The client pass, adding a client in one screen (Cillian's feedback, C8): the coach fills in a name, an email,
// a programme and start photos, sees what happens next, and the client finds both waiting the moment they accept.
export default [
  {
    id: 'add.one',
    name: 'one screen: what happens next is listed, and the programme and start photos arrive when the client accepts',
    run: async ctx => {
      const { a, admin, L, who, APP, assert, snap, until, text } = ctx;
      const p = (who.fin = { tag: 'fin', email: `qa-fin-${Date.now()}@example.test`, name: 'Fin' });
      const { data, error } = await admin.auth.admin.createUser({ email: p.email, email_confirm: true });
      if (error) throw error;
      p.id = data.user.id;
      const f = await L.signIn(p);
      await ctx.closeSheets(a);
      await L.fresh(a, true);
      // on a computer first: the form beside what happens next, light and dark
      await a.setViewportSize({ width: 1440, height: 900 });
      await ctx.act(a, 'coAdd');
      await a.waitForSelector('#ciNext .ci-steps', { timeout: 15000 });
      for (const theme of ['light', 'dark']) {
        await a.emulateMedia({ colorScheme: theme });
        await ctx.settle(a, 400);
        await a.screenshot({ path: `${ctx.out}/shots/cl.add.one.sheet@1440-${theme}.jpg`, type: 'jpeg', quality: 70 });
      }
      await a.emulateMedia({ colorScheme: 'light' });
      await ctx.closeSheets(a);
      await a.setViewportSize({ width: 390, height: 844 });
      await ctx.settle(a, 400);
      await ctx.act(a, 'coAdd');
      await a.waitForSelector('#ciFirst', { timeout: 15000 });
      if (
        await a
          .locator('#ciMe')
          .isVisible()
          .catch(() => false)
      )
        await a.fill('#ciMe', who.coach.name);
      await a.fill('#ciFirst', 'Fin');
      await a.fill('#ciLast', 'Walsh');
      await a.fill('#ciMail', p.email);
      await a.selectOption('#ciProg', { index: 1 });
      const prog = (await a.locator('#ciProg option:checked').innerText()).split(' · ')[0];
      if ((await a.getAttribute('#ciPh', 'aria-pressed')) !== 'true') await a.click('#ciPh');
      const next = await text(a, '#ciNext');
      assert.match(next, /What happens next, automatically/);
      assert.match(next, /An invitation to Fin/);
      // one timeline through the first fortnight: a day's first line carries its name, the rest sit under it
      assert.equal(await a.locator('#ciDays li[data-d="-1"].ci-d1').count(), 1);
      assert.ok((await a.locator('#ciDays li.ci-d1').count()) >= 2, 'more than one day');
      assert.match(next, /start photos and measurements/);
      assert.ok(next.includes(prog + ', offered to them to accept'), next);
      await snap(a, 'add.one.sheet', { all: true, name: 'Coach: add a client in one screen', area: 'Adding a client' });
      await a.click('#ciGo');
      await a.waitForSelector('#ciOut .sq-code', { timeout: 15000 });
      assert.match(await text(a, '#ciOut'), /Fin is added/);
      const code = (await a.innerText('#ciOut .sq-code')).trim();
      await ctx.closeSheets(a);
      // what was chosen is kept with the invitation, where only the coach reads it
      const { data: inv } = await admin.from('coach_links').select('id').eq('code', code);
      const { data: st } = await admin.from('coach_invite_starts').select('start').eq('link_id', inv[0].id);
      assert.equal(st[0].start.prog.p.n, prog);
      assert.deepEqual(st[0].start.upd.what, ['photo', 'meas']);

      await f.goto(APP + '#coach=' + code.toLowerCase());
      await f.waitForSelector('#cjBody', { timeout: 30000 });
      await f.fill('#cjName', 'Fin');
      await f.click('#cjGo');
      // nothing was switched on: Ember asks once before leaving it so
      await f.click('[data-act="cgJoinNone"]');
      // if the sheet stays, say what it says: the join was refused, or never answered
      await f
        .waitForFunction(() => !document.querySelector('#cjBody'), null, { timeout: 20000 })
        .catch(async e => {
          const busy = await f.locator('#cjGo').isDisabled();
          const says = (await text(f, '#cjBody')).slice(0, 400);
          throw new Error(`the join sheet is still open (Join is ${busy ? 'still working' : 'ready again'}): ${says}`, {
            cause: e,
          });
        });
      await ctx.settle(f, 800);
      if (await f.locator('#tgBody').count()) await L.targets(f, 'Male');
      await ctx.closeSheets(f);
      // handed over by the server in the moment they accepted
      const { data: as } = await admin.from('coach_assign').select('data').eq('link_id', inv[0].id);
      assert.equal(as[0].data.prog.p.n, prog);
      assert.deepEqual(as[0].data.upd.what, ['photo', 'meas']);
      await f.goto(APP + '#today');
      await L.fresh(f, false);
      await until('the start photos request on Today', async () => (await f.locator('#pgUpd').count()) > 0, 30000);
      assert.match(await text(f, '#pgUpd'), /photos and measurements/i);
      await snap(f, 'add.one.client', {
        all: true,
        name: 'Client: start photos asked for on Today',
        area: 'Adding a client',
      });
      await f.context().close();
    },
  },
];
