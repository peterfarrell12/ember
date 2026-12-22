// Money B1, both ends: a client sees nothing of their term until the coach switches it on for them; then a Your
// coaching row in Your plan (Hub) with dates and no amount; the fee only once the coach also shows it, and only on
// the web; switched off, the row goes. Round two: the next payment's day and "I've paid", a message with no amount. What the client is sent is dates and the fee, never what is owed or a note.
const hub = async (ctx, b) => {
  await ctx.home(b);
  await b.click('.tabs [data-tab="hub"]');
  await b.waitForSelector('#hubMsgs');
  await ctx.settle(b, 1200);
};
const bill = async ctx => {
  await ctx.openClient(ctx.a, 'notes');
  await ctx.act(ctx.a, 'ccSub', { t: 'bill' });
  await ctx.a.waitForSelector('#trmShow', { timeout: 15000 });
};

export default [
  {
    id: 'money.term',
    name: 'the client sees their term only after the coach switches it on, dates first, the fee only when shown',
    run: async ctx => {
      const { a, b, assert, admin, until, snap } = ctx;
      const d = new Date().toISOString().slice(0, 10);
      const { error } = await admin.from('client_terms').insert({
        coach_id: ctx.link.coach_id,
        client_ref: ctx.link.id,
        link_id: ctx.link.id,
        name: 'Bee',
        starts_on: d,
        kind: 'months',
        len: 3,
        ends_on: new Date(Date.parse(d) + 92 * 864e5).toISOString().slice(0, 10),
        fee: 150,
        every: 'month',
        note: 'a private note',
      });
      assert.equal(error, null, error && error.message);

      await hub(ctx, b);
      assert.equal(await b.locator('#myTermRow').count(), 0, 'nothing before the switch');

      await bill(ctx);
      await a.click('#trmShow [data-act="trmShow"][data-k="on"]');
      await until('the term part sent', async () => ((await ctx.assign()).term || {}).on === 1, 15000);
      const sent = (await ctx.assign()).term;
      assert.equal(sent.fee, undefined, 'no fee unless shown');
      assert.equal(sent.note, undefined, 'never the note');
      assert.equal(sent.starts_on, d);

      await hub(ctx, b);
      await b.waitForSelector('#myTermRow', { timeout: 15000 });
      const row = await b.innerText('#myTermRow');
      assert.match(row, /Your coaching/);
      assert.doesNotMatch(row, /150|€/);
      await b.click('#myTermRow');
      await b.waitForSelector('#myTermB');
      assert.doesNotMatch(await b.innerText('#myTermB'), /€|150/);
      // round two: the next payment's day, never its amount, and "I've paid" as one message with no amount
      assert.match(await b.innerText('#myTermB'), /Next payment due/);
      await b.click('#myPaidB');
      await until(
        'the message saying they paid',
        async () => {
          const { data } = await admin.from('coach_messages').select('ref, body').eq('link_id', ctx.link.id);
          return (data || []).some(m => m.ref && m.ref.k === 'term' && m.ref.id === 'paid' && !/€|150/.test(m.body));
        },
        15000,
      );
      await b.waitForSelector('#myPaidSaid', { timeout: 10000 });
      await snap(b, 'money.term.client', { name: 'Client: Your coaching', area: 'Money' });
      await ctx.closeSheets(b);

      await a.click('#trmShow [data-act="trmShow"][data-k="fee"]');
      await until('the fee sent', async () => ((await ctx.assign()).term || {}).fee === 150, 15000);
      await hub(ctx, b);
      await b.click('#myTermRow');
      await b.waitForSelector('#myTermB');
      assert.match(await b.innerText('#myTermB'), /€150/);
      await ctx.closeSheets(b);

      await bill(ctx);
      await a.click('#trmShow [data-act="trmShow"][data-k="on"]');
      await until('switched off', async () => ((await ctx.assign()).term || {}).on === 0, 15000);
      await hub(ctx, b);
      assert.equal(await b.locator('#myTermRow').count(), 0, 'switched off, the row goes');
    },
  },
  {
    id: 'money.fresh',
    name: 'a payment that looks missed is in To do on a fresh open, before the Money page was ever opened',
    run: async ctx => {
      const { a, assert, admin, until } = ctx;
      const ago = new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10);
      // the term from the step before, started 40 days back and paid nothing since: a fee period is missed
      const { error } = await admin
        .from('client_terms')
        .update({ starts_on: ago, kind: 'rolling', len: null, ends_on: null })
        .eq('link_id', ctx.link.id)
        .is('ended_on', null);
      assert.equal(error, null, error && error.message);
      await ctx.home(a);
      await until(
        'the missed payment in To do',
        async () => /A payment looks missed/.test(await a.innerText('#main')),
        20000,
      );
      assert.doesNotMatch(await a.innerText('#main'), /A payment looks missed[^\n]*€/, 'no amount beside it');
    },
  },
  {
    id: 'money.pause',
    name: 'a break: the coach pauses the fee, the term closes as paused, and starting again opens the next from today',
    run: async ctx => {
      const { a, assert, admin, until } = ctx;
      const d = new Date().toISOString().slice(0, 10);
      const open = async () =>
        (await admin.from('client_terms').select('*').eq('link_id', ctx.link.id).is('ended_on', null)).data || [];
      const was = (await open())[0];
      assert.ok(was, 'the term from the steps before');
      await ctx.openClient(a, 'notes');
      await ctx.act(a, 'ccSub', { t: 'bill' });
      await a.waitForSelector('#trmPauseB', { timeout: 15000 });
      await a.click('#trmPauseB');
      await a.waitForSelector('#tpzGo');
      await a.click('#tpzGo');
      await a.waitForSelector('#trmPaused', { timeout: 15000 });
      const p = (await admin.from('client_terms').select('*').eq('id', was.id).single()).data;
      assert.equal(p.closed, 'paused');
      assert.equal(p.ended_on, d);
      assert.equal((await open()).length, 0, 'nothing open while paused');
      await a.click('#trmResumeB');
      await until('started again', async () => (await open()).length === 1, 15000);
      const now = (await open())[0];
      assert.equal(now.starts_on, d);
      assert.equal(Number(now.fee), Number(was.fee));
      assert.equal((await admin.from('client_terms').select('next_id').eq('id', was.id).single()).data.next_id, now.id);
      await a.waitForSelector('#trmPauseB', { timeout: 15000 });
    },
  },
  {
    id: 'money.agree',
    name: 'an agreement from a template: fields filled, signed as sent, and its end sets the term',
    run: async ctx => {
      const { a, b, assert, admin, until } = ctx;
      const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
      const open = async () =>
        ((await admin.from('client_terms').select('*').eq('link_id', ctx.link.id).is('ended_on', null)).data || [])[0];
      const t = await open();
      assert.ok(t, 'the term from the steps before');
      await admin
        .from('client_terms')
        .update({ kind: 'weeks', len: 12, ends_on: day(80) })
        .eq('id', t.id);
      await ctx.openClient(a, 'ck');
      await a.waitForSelector('#cgAgree [data-act="coAgree"]', { timeout: 15000 });
      await a.click('#cgAgree [data-act="coAgree"]');
      await a.waitForSelector('#agT');
      await a.fill(
        '#agT',
        'I, {name}, agree to twelve weeks of coaching from {start} to {end}. My guidance is general fitness guidance.',
      );
      await a.fill('#agE', day(100));
      await a.fill('#agTn', 'Twelve weeks');
      await ctx.act(a, 'agTplSave');
      await ctx.settle(a, 300);
      assert.match(await a.innerText('#agTpl'), /Twelve weeks/);
      await ctx.act(a, 'coAgreeSend');
      await until('the agreement sent', async () => !!((await ctx.assign()).agree || {}).text, 15000);
      const sent = (await ctx.assign()).agree.text;
      assert.doesNotMatch(sent, /\{name\}|\{start\}|\{end\}/, 'every field filled');
      assert.match(sent, /^I, \S+/);

      await ctx.home(b);
      await b.waitForSelector('#agreeCard [data-act="agreeOpen"]', { timeout: 20000 });
      await b.click('#agreeCard [data-act="agreeOpen"]');
      await b.waitForSelector('#agName');
      assert.equal((await b.innerText('.sheet-b p.small')).trim(), sent.trim(), 'they read exactly what was sent');
      await b.fill('#agName', 'Bee Tester');
      await b.click('#agGo');
      await until(
        'signed',
        async () =>
          (
            (await admin.from('coach_checkins').select('answers').eq('link_id', ctx.link.id).eq('kind', 'agree'))
              .data || []
          ).length === 1,
        15000,
      );
      const kept = (await admin.from('coach_checkins').select('answers').eq('link_id', ctx.link.id).eq('kind', 'agree'))
        .data[0].answers;
      assert.equal(kept[0].a, sent, 'what was signed is what was sent');

      await ctx.openClient(a, 'ck');
      await a.waitForSelector('#agTerm', { timeout: 15000 });
      assert.match(await a.innerText('#cgAgree'), /Signed by Bee Tester/);
      await a.click('#agTerm [data-act="agTerm"]');
      await until('the term ends with the agreement', async () => (await open()).ends_on === day(100), 15000);
    },
  },
  {
    id: 'money.renew',
    name: 'the renewal conversation (switch on): near the end the client says carry on, one message about their coaching',
    run: async ctx => {
      const { a, b, assert, admin, until } = ctx;
      const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
      const t = ((await admin.from('client_terms').select('*').eq('link_id', ctx.link.id).is('ended_on', null)).data ||
        [])[0];
      assert.ok(t, 'the term from the steps before');
      await admin
        .from('client_terms')
        .update({ ends_on: day(20) })
        .eq('id', t.id);
      // the coach shows them their term; opening the page reads the terms and sends the new end
      await bill(ctx);
      if (!/They see when they started/.test(await a.innerText('#trmShow')))
        await a.click('#trmShow [data-act="trmShow"][data-k="on"]');
      await until('the new end sent', async () => ((await ctx.assign()).term || {}).ends_on === day(20), 20000);

      await b.evaluate(() => localStorage.setItem('ember:features', JSON.stringify({ renewTalk: true })));
      await hub(ctx, b);
      await b.click('#myTermRow');
      await b.waitForSelector('#myRenew [data-k="carry"]', { timeout: 10000 });
      assert.doesNotMatch(await b.innerText('#myRenew'), /€|£/);
      await b.click('#myRenew [data-k="carry"]');
      await until(
        'one message about their coaching',
        async () =>
          ((await admin.from('coach_messages').select('ref').eq('link_id', ctx.link.id)).data || []).filter(
            // the "I've paid" message from an earlier step is about the term too, so count only this kind
            m => m.ref && m.ref.k === 'term' && m.ref.id === 'term',
          ).length === 1,
        15000,
      );
      await b.waitForFunction(() =>
        /Nothing changes until/.test((document.querySelector('#myRenew') || {}).textContent || ''),
      );
      assert.match(await b.innerText('#myRenew'), /Nothing changes until/);
      assert.equal(await b.locator('#myRenew [data-k]').count(), 0, 'not offered twice');
      await ctx.closeSheets(b);
      await b.evaluate(() => localStorage.removeItem('ember:features'));

      // the coach: the message says what it is about and opens their term
      await ctx.openClient(a);
      await ctx.act(a, 'chat', { id: ctx.clientId });
      await a.waitForSelector('#chBody .bub-ref.go[data-k="term"]', { timeout: 15000 });
      assert.match(await a.innerText('#chBody .bub-ref.go[data-k="term"]'), /On their coaching/);
      await a.click('#chBody .bub-ref.go[data-k="term"]');
      await a.waitForSelector('#trmCard', { timeout: 10000 });
    },
  },
];
