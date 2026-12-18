// Clients round two on two real accounts (clientlife.js, 08va-life.js, 08va-break.js, 08va-peek.js): an
// invitation as a row of the coach's table and of the phone's list, Email it again with the invite function
// answering as the local project would (no email sender: email_off), a break the coach sets reaching the client
// as dates only with the week's check-in not asked, the break ended and the strip gone, and the quick look and
// ready views on a real client. Each coach screen is photographed at 320, 390, 1280 and 1440, light and dark.
import path from 'node:path';
import { capture, line } from '../../capture.mjs';
import { WIDTHS } from '../../screens.mjs';

const ALL4 = [320, 390, 1280, 1440].flatMap(w => [
  [w, 'light'],
  [w, 'dark'],
]);
/* photograph what is open at each size; `before` re-opens it after the window changes, when it must */
async function shoot(ctx, pg, id, name, combos, before) {
  for (const [w, theme] of combos) {
    const h = WIDTHS[w] || 844;
    await pg.setViewportSize({ width: w, height: h });
    await pg.emulateMedia({ colorScheme: theme });
    await ctx.settle(pg, 400);
    if (before) await before(w);
    await ctx.settle(pg, 300);
    const r = { id: 'cl.' + id, area: 'Clients', name, w, theme, acct: true, opened: true, who: pg.qaWho };
    try {
      await capture(pg, r, { out: ctx.out, w, h, base: `cl.${id}@${w}-${theme}` });
    } catch (e) {
      r.error = String(e.message || e).split('\n')[0];
    }
    console.log('     ', line(r));
    (ctx.lifeShots = ctx.lifeShots || []).push(r);
  }
  await pg.setViewportSize({ width: 390, height: 844 });
  await pg.emulateMedia({ colorScheme: 'light' });
}

/* the invite function as the local project runs it: its own handler, with no email sender (on: false), or with
   a stand-in sender that sends nothing (on: true) so the database's own limits answer */
async function inviteFn(ctx, pg, on) {
  const { createHandler } = await import(
    path.resolve(new URL('../../../../../supabase/functions/invite/handler.js', import.meta.url).pathname)
  );
  const handle = createHandler({
    on,
    appUrl: 'http://127.0.0.1/',
    whoIs: async t => {
      const { data, error } = await ctx.admin.auth.getUser(t);
      return error || !data.user ? null : { id: data.user.id };
    },
    claim: async (coach, link) => {
      const { data, error } = await ctx.admin.rpc('coach_invite_email_claim', { p_coach: coach, p_link: link });
      if (error) throw new Error(error.message);
      return data;
    },
    send: async () => {},
  });
  await pg.unroute('**/functions/v1/invite').catch(() => {});
  await pg.route('**/functions/v1/invite', async route => {
    const req = route.request();
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors, body: 'ok' });
    const token = (req.headers()['authorization'] || '').replace(/^Bearer\s+/i, '');
    const r = await handle({ token, body: JSON.parse(req.postData() || '{}') });
    route.fulfill({
      status: r.status,
      headers: { ...cors, 'Content-Type': 'application/json' },
      body: JSON.stringify(r.body),
    });
  });
}
const iso = d => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
const monday = () => {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};
const clients = async (ctx, pg) => {
  await ctx.L.fresh(pg, true);
  await ctx.act(pg, 'tab', { tab: 'clients' });
  await ctx.settle(pg, 900);
};

export default [
  {
    id: 'life.invite',
    name: "an invitation is a row of the coach's table and of the phone's list, and Email it again says why it did not go",
    run: async ctx => {
      const { a, assert, act, settle, until, text } = ctx;
      // a second invitation, with an email, that nobody accepts
      await ctx.L.fresh(a, true);
      await act(a, 'cgInvite');
      await a.waitForSelector('#ciFirst', { timeout: 15000 });
      await a.fill('#ciFirst', 'Cara');
      if (await a.locator('#ciLast').count()) await a.fill('#ciLast', 'Quinn');
      await a.fill('#ciMail', `qa-cara-${Date.now()}@example.test`);
      await a.click('#ciGo');
      await a.waitForSelector('#ciOut .sq-code', { timeout: 15000 });
      ctx.invText = await text(a, '#ciOut');
      await ctx.closeSheets(a);
      const { data } = await ctx.admin
        .from('coach_links')
        .select('*')
        .eq('coach_id', ctx.who.coach.id)
        .eq('status', 'invited');
      assert.equal((data || []).length, 1, 'one invitation waiting');
      ctx.invId = data[0].id;

      // the computer's table
      await a.setViewportSize({ width: 1440, height: 900 });
      await clients(ctx, a);
      await a.waitForSelector('tr.lf-inv', { timeout: 15000 });
      const row = await text(a, 'tr.lf-inv');
      assert.match(row, /Cara/);
      assert.match(row, /Invited today/);
      assert.match(row, /Copy link[\s\S]*Copy a reminder[\s\S]*Email it again/);
      assert.match(await text(a, 'tr.lf-grp'), /Invited, not joined yet/);
      const tabs = await a.$$eval('#cdLife .lf-t:not([hidden])', x =>
        Object.fromEntries(x.map(e => [e.dataset.k, +e.querySelector('.tn').textContent])),
      );
      ctx.lifeTabs = tabs;
      assert.equal(tabs.invited, 1, 'an Invited tab with one in it: ' + JSON.stringify(tabs));
      assert.ok(tabs.joining >= 1, 'the client who joined today is Joining: ' + JSON.stringify(tabs));
      // the ready views on a client who joined today and has had no message yet
      ctx.readyChips = await a.$$eval('[data-act="cdReady"]', x => x.map(e => e.innerText.replace(/\s+/g, ' ')));
      await shoot(
        ctx,
        a,
        'life.table',
        'Clients: tabs, the client Joining and the invitation as a row',
        ALL4,
        async w => {
          if (w < 1000) {
            await act(a, 'tab', { tab: 'clients' });
            await settle(a, 600);
          } else {
            await act(a, 'tab', { tab: 'clients' });
            await settle(a, 600);
          }
        },
      );

      // the Invited tab and its line
      await a.setViewportSize({ width: 1440, height: 900 });
      await clients(ctx, a);
      await a.click('#cdLife [data-k="invited"]');
      await settle(a, 400);
      assert.match(await text(a, '#cdLifeAbout'), /not accepted yet/);
      assert.equal(await a.locator('#cdBody tr[data-act="coClient"]').count(), 0, 'only the invitation under Invited');
      assert.equal(await a.locator('tr.lf-inv').count(), 1);
      await shoot(ctx, a, 'life.invtab', 'Clients: the Invited tab', [
        [1280, 'light'],
        [1440, 'dark'],
      ]);

      // Email it again, as the local project answers: no email sender
      await a.setViewportSize({ width: 1440, height: 900 });
      await inviteFn(ctx, a, false);
      await a.click('tr.lf-inv [data-act="lfEmail"]');
      await a.waitForSelector('.toast', { timeout: 10000 });
      ctx.toastOff = await text(a, '.toast');
      assert.match(ctx.toastOff, /not sending emails yet/, 'email_off said in words: ' + ctx.toastOff);
      await shoot(ctx, a, 'life.emailoff', 'Email it again: no email sender', [[1440, 'light']]);
      // with a sender that sends nothing, the database's own twelve-hour rule answers the second press
      await a.setViewportSize({ width: 1440, height: 900 });
      await settle(a, 3500);
      await inviteFn(ctx, a, true);
      await a.click('tr.lf-inv [data-act="lfEmail"]');
      await until('a toast', async () => /Emailed again|could not|twelve hours/.test(await a.innerText('body')));
      ctx.toastSent = await text(a, '.toast').catch(() => '');
      await settle(a, 3500);
      await a.click('tr.lf-inv [data-act="lfEmail"]');
      await until('the second toast', async () =>
        /twelve hours|three times|could not/.test(await a.innerText('.toast').catch(() => '')),
      );
      ctx.toastSoon = await text(a, '.toast');
      await a.unroute('**/functions/v1/invite').catch(() => {});

      // the phone
      for (const [w, theme] of [
        [390, 'light'],
        [320, 'dark'],
      ]) {
        await a.setViewportSize({ width: w, height: WIDTHS[w] });
        await a.emulateMedia({ colorScheme: theme });
        await clients(ctx, a);
        await a.waitForSelector('#cmInv', { timeout: 15000 });
        assert.match(await text(a, '#cmInvH'), /Invited, not joined yet/i);
        assert.match(await text(a, '#cmInv'), /Cara[\s\S]*Invited today/);
        assert.equal(
          await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
          'nothing runs off at ' + w,
        );
      }
      await shoot(
        ctx,
        a,
        'life.phone',
        "The phone's Clients: the invitation in its own list",
        [
          [390, 'light'],
          [390, 'dark'],
          [320, 'light'],
          [320, 'dark'],
        ],
        async () => {
          await act(a, 'tab', { tab: 'clients' });
          await settle(a, 600);
          await a.evaluate(() => {
            const el = document.querySelector('#cmInvH');
            if (el) el.scrollIntoView();
          });
        },
      );
    },
  },
  {
    id: 'life.break',
    name: 'a break the coach sets: the client reads the dates only, the check-in is not asked, and the strip goes when it ends',
    run: async ctx => {
      const { a, b, assert, act, settle, until, text } = ctx;
      // a weekly check-in due today, so there is a week for the break to excuse
      const wd = (new Date().getDay() + 6) % 7;
      await a.setViewportSize({ width: 390, height: 844 });
      await ctx.openClient(a, 'ck');
      await a.click('[data-act="cgCkForm"][data-kind="ck"]');
      await a.waitForSelector('#ckPick');
      await a.locator('.sheet').last().locator('[data-act="cfNew"][data-kind="checkin"]').click();
      await a.waitForSelector('#feTitle');
      await a.fill('#feTitle', 'Weekly check-in');
      await a.fill('#feQ0', 'How did the week go?');
      for (let i = await a.locator('[id^="feQ"]').count(); i > 1; i--)
        await a.click(`[data-act="feDel"][data-i="${i - 1}"]`);
      await a.click('[data-act="cfSave"]');
      await a.waitForFunction(() => !document.querySelector('#feTitle'));
      await a.selectOption('#ckWd', String(wd));
      await a.fill('#ckTm', '00:00');
      await a.click('[data-act="cgCkFormSave"]');
      await until('the check-in on the server', async () => {
        const ck = (await ctx.assign()).checkin;
        return !!(ck && ck.form && ck.form.qs.length === 1 && ck.wd === wd);
      });
      await ctx.closeSheets(a);
      const DUE = '[data-act="cgCheckin"][data-kind="checkin"], [data-act="cgCheckin"]:not([data-kind])';
      await ctx.home(b);
      // in a full run the forms flow has already answered this week's check-in, so it may not be due
      ctx.dueBefore = await b
        .waitForSelector(DUE, { timeout: 20000 })
        .then(() => true)
        .catch(() => false);

      // the coach sets a break from today for a week, for an illness, with a note
      await a.setViewportSize({ width: 1440, height: 900 });
      await ctx.openClient(a);
      await a.click('#chSetUp');
      await a.waitForSelector('.menu [data-act="brkOpen"]', { timeout: 10000 });
      await a.click('.menu [data-act="brkOpen"]');
      await a.waitForSelector('#brkSheet');
      await a.fill('#brkTo', iso(6));
      await a.dispatchEvent('#brkTo', 'input');
      await a.click('[data-act="brkWhy"][data-k="ill"]');
      await a.fill('#brkNote', 'Flu, back next week');
      await settle(a, 300);
      ctx.brkWhat = await text(a, '#brkWhat');
      await shoot(ctx, a, 'life.brk', 'A break: the sheet', ALL4, async w => {
        if (!(await a.locator('#brkSheet').count())) {
          await ctx.openClient(a);
          await act(a, 'brkOpen', { id: ctx.clientId });
          await a.waitForSelector('#brkSheet');
          await a.fill('#brkTo', iso(6));
          await a.dispatchEvent('#brkTo', 'input');
          await a.click('[data-act="brkWhy"][data-k="ill"]');
          await a.fill('#brkNote', 'Flu, back next week');
        }
      });
      await a.setViewportSize({ width: 1440, height: 900 });
      await settle(a, 300);
      if (!(await a.locator('#brkSheet').count())) {
        await ctx.openClient(a);
        await act(a, 'brkOpen', { id: ctx.clientId });
        await a.waitForSelector('#brkSheet');
        await a.fill('#brkTo', iso(6));
        await a.dispatchEvent('#brkTo', 'input');
        await a.click('[data-act="brkWhy"][data-k="ill"]');
        await a.fill('#brkNote', 'Flu, back next week');
      }
      await a.click('[data-act="brkGo"]');
      await a.waitForSelector('.toast', { timeout: 10000 });
      ctx.brkToast = await text(a, '.toast');
      await until('the break on the server', async () => {
        const as = await ctx.assign();
        return !!(as.brk && as.brk.from === iso(0) && as.brk.to === iso(6));
      });
      const as = await ctx.assign();
      ctx.brkSent = as.brk;
      ctx.excSent = as.checkin && as.checkin.exc;
      assert.deepEqual(
        Object.keys(as.brk).filter(k => !['from', 'to', 'v', 'at'].includes(k)),
        [],
        'only the dates go: ' + JSON.stringify(as.brk),
      );
      assert.ok(!/ill|Flu/i.test(JSON.stringify(as.brk)), 'no reason or note in what is sent');
      assert.ok(
        (as.checkin.exc || []).some(x => (x.p || x) === monday() || JSON.stringify(x).includes(monday())),
        'this week excused: ' + JSON.stringify(as.checkin.exc),
      );
      await ctx.L.fresh(a, true);
      await ctx.openClient(a);
      assert.match(await text(a, '#chHd'), /On a break/);
      await shoot(
        ctx,
        a,
        'life.brkhead',
        "A client's page: on a break",
        [
          [1440, 'light'],
          [1280, 'dark'],
          [390, 'light'],
          [320, 'dark'],
        ],
        async () => {
          await ctx.openClient(a);
        },
      );

      // the client: the strip with the dates, no reason, and no check-in asked this week
      await ctx.home(b);
      await b.waitForSelector('#brkStrip', { timeout: 20000 });
      ctx.strip = await text(b, '#brkStrip');
      assert.match(ctx.strip, /On a break until/);
      assert.ok(!/\b(ill|illness|flu)\b/i.test(await b.innerText('#main')), 'no reason on the client side');
      assert.equal(await b.locator(DUE).count(), 0, 'the check-in is not asked during the break');
      await shoot(
        ctx,
        b,
        'life.client.brk',
        "The client's Overview: on a break",
        ALL4.filter(([w]) => w < 1000),
        async () => {
          await b.evaluate(
            () =>
              document.querySelector('#brkStrip') &&
              document.querySelector('#brkStrip').scrollIntoView({ block: 'center' }),
          );
        },
      );
      await b.setViewportSize({ width: 1440, height: 900 });
      await ctx.home(b);
      await shoot(
        ctx,
        b,
        'life.client.brkdesk',
        "The client's Overview on a computer: on a break",
        [
          [1440, 'light'],
          [1280, 'dark'],
        ],
        async () => {
          await b.evaluate(
            () =>
              document.querySelector('#brkStrip') &&
              document.querySelector('#brkStrip').scrollIntoView({ block: 'center' }),
          );
        },
      );
      await b.setViewportSize({ width: 390, height: 844 });

      // the coach's table: On a break tab, quick look and ready views on a real client
      await a.setViewportSize({ width: 1440, height: 900 });
      await clients(ctx, a);
      const t2 = await a.$$eval('#cdLife .lf-t:not([hidden])', x =>
        Object.fromEntries(x.map(e => [e.dataset.k, +e.querySelector('.tn').textContent])),
      );
      ctx.lifeTabs2 = t2;
      assert.equal(t2.break, 1, 'On a break tab: ' + JSON.stringify(t2));
      await a.click(`#cdBody tr[data-id="${ctx.clientId}"] [data-act="cdPeek"]`);
      await a.waitForSelector('#cdPeek');
      ctx.peek = await text(a, '#cdPeek');
      await shoot(
        ctx,
        a,
        'life.peek',
        'The quick look on a real client on a break',
        [
          [1440, 'light'],
          [1440, 'dark'],
          [1280, 'light'],
          [1280, 'dark'],
        ],
        async () => {
          if (!(await a.locator('#cdPeek').count())) {
            await clients(ctx, a);
            await a.click(`#cdBody tr[data-id="${ctx.clientId}"] [data-act="cdPeek"]`);
          }
        },
      );
      await a.keyboard.press('Escape');

      // the coach ends it today: the client is back, the strip goes, the check-in is asked again
      await a.setViewportSize({ width: 1440, height: 900 });
      await ctx.openClient(a);
      await act(a, 'brkOpen', { id: ctx.clientId });
      await a.waitForSelector('[data-act="brkEnd"]');
      ctx.endLabel = await text(a, '[data-act="brkEnd"]');
      await a.click('[data-act="brkEnd"]');
      await a.waitForSelector('.toast', { timeout: 10000 });
      ctx.endToast = await text(a, '.toast');
      await until('the break taken off on the server', async () => {
        const x = (await ctx.assign()).brk;
        return !!x && !x.from;
      });
      await ctx.home(b);
      await settle(b, 1500);
      assert.equal(await b.locator('#brkStrip').count(), 0, 'the strip is gone');
      ctx.dueAfter = await b.locator(DUE).count();
      if (ctx.dueBefore) assert.ok(ctx.dueAfter > 0, 'the check-in is asked again once the break is taken back');
    },
  },
  {
    id: 'life.dump',
    name: 'what was read along the way',
    run: async ctx => {
      const keys = [
        'invText',
        'lifeTabs',
        'readyChips',
        'toastOff',
        'toastSent',
        'toastSoon',
        'brkWhat',
        'brkToast',
        'brkSent',
        'excSent',
        'strip',
        'lifeTabs2',
        'peek',
        'endLabel',
        'endToast',
        'dueAfter',
      ];
      console.log('LIFE ' + JSON.stringify(Object.fromEntries(keys.map(k => [k, ctx[k]])), null, 1));
    },
  },
];
