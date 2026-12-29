// Connections in a real browser (Settings, Connections), with a stand-in for the server (window.__connStand, honoured
// only in the device-only mode): the page with nothing connected, an address made and shown once, a test and then a real
// one arriving while the sheet is open, one that could not be read, removing it; Calendly's token used and cleared; a
// list read from HubSpot page by page into Sales' check screen and one from Mailchimp into Email's; a key turned down;
// the ways in from Sales, Marketing and the search; a call booked in Calendly; and every screen at 320, 390, 1280 and
// 1440, light and dark. The server's half is tested in supabase/tests/connections.sql and connect-handler.test.mjs.
//   node web/test/browser/connect.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { serve, browser, act, settle } from '../qa/boot.mjs';

const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));
const s = await serve(8841),
  br = await browser();

/* the server, in the page: connections kept in memory, and what each tool would answer */
const stand = () => {
  const st = { rows: [], calls: [], n: 0 };
  window.__conn = st;
  window.__campStand = { people: [], camps: [], ready: 'ok', fields: { coach: 'Dara Coach', slug: 'dara', book: '' } };
  const soon = new Date(Date.now() + 864e5).toISOString();
  window.__salesStand = {
    settings: { cur: 'EUR' },
    leads: [
      {
        id: 'l1',
        first: 'Niamh',
        last: 'Test',
        email: 'niamh@example.com',
        src: 'other',
        kind: 'booked',
        stage: 'booked',
        at: new Date().toISOString(),
        _calls: [{ type: 'calendly', n: 'Intro call', at: soon, mins: 30 }],
      },
    ],
  };
  const fail = code => Object.assign(new Error(code), { code });
  const people = (from, n) =>
    Array.from({ length: n }, (_, i) => ({
      first: 'Person',
      last: 'No' + (from + i),
      email: `p${from + i}@example.com`,
      phone: '',
      tags: ['Runner'],
      status: from + i === 1 ? 'unsubscribed' : from + i === 2 ? 'unconfirmed' : '',
    }));
  window.__connStand = async (name, a) => {
    st.calls.push([name, a]);
    if (name === 'connect_list') return st.rows.map(r => ({ ...r }));
    if (name === 'connect_make') {
      if (a.p_tool !== 'other') st.rows = st.rows.filter(r => r.tool !== a.p_tool);
      const row = { id: 'c' + ++st.n, tool: a.p_tool, label: a.p_label, made_at: soon, last_at: null, n: 0, err: '' };
      st.rows.push(row);
      return { ...row, key: String(st.n).repeat(36).slice(0, 36) };
    }
    if (name === 'mkt_hook_drop') {
      st.rows = st.rows.filter(r => r.id !== a.p_id);
      return null;
    }
    if (name === 'fn:calendly') {
      if (a.key === 'wrong') throw fail('bad_key');
      st.rows.push({ id: 'cal', tool: 'calendly', label: 'Calendly', n: 0, tested_at: null, last_at: null });
      return { ok: true, ahead: 2 };
    }
    if (name === 'fn:pull') {
      if (a.key === 'wrong') throw fail('bad_key');
      if (a.tool === 'ghl' && !a.extra.location) throw fail('no_location');
      const from = Number(a.cursor || 0);
      return { people: people(from, from ? 20 : 600), next: from ? '' : '600' };
    }
    throw new Error('not in the stand-in: ' + name);
  };
};
async function coach({ width = 1280, height = 900, theme = 'light', scale = 1 } = {}) {
  const ctx = await br.newContext({ viewport: { width, height }, colorScheme: theme, deviceScaleFactor: scale });
  ctx.setDefaultTimeout(8000);
  await ctx.addInitScript({ path: proto + 'mock.js' });
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
    // the older Marketing, held to what it does for as long as ?try=off goes back to it
    localStorage.setItem('ember:marketingNew', '0');
  });
  await ctx.addInitScript(stand);
  const pg = await ctx.newPage();
  pg.errs = [];
  pg.on('pageerror', e => pg.errs.push('page error: ' + String(e).slice(0, 300)));
  await pg.goto(s.url + '#coach-start');
  await pg.waitForSelector('#csAcct');
  await pg.fill('#hcD', '03');
  await pg.fill('#hcM', '03');
  await pg.fill('#hcY', '1988');
  await pg.click('#csTerms');
  await pg.click('#csAcctGo');
  await pg.waitForSelector('#csRun');
  await pg.click('[data-act="coachSetupLater"]');
  await pg.waitForSelector('#dhHead');
  await pg.waitForTimeout(1500);
  return pg;
}
const results = [];
const step = async (name, run) => {
  try {
    await run();
    results.push(['ok  ', name]);
  } catch (e) {
    results.push([
      'FAIL',
      name +
        '\n      ' +
        String(e && e.message)
          .split('\n')
          .slice(0, 9)
          .join(' | '),
    ]);
  }
};
const shot = async (pg, name) =>
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
const page = async pg => {
  await act(pg, 'cnOpen');
  await pg.waitForSelector('#cnPage');
};
const tool = async (pg, k) => {
  await act(pg, 'cnOpen');
  await pg.click('#cn-' + k);
  await pg.waitForSelector('#cnTool h3');
};
const again = pg => pg.waitForTimeout(6600); // the sheet looks again every six seconds
const fits = pg =>
  pg.evaluate(() => {
    const out = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push('the page scrolls sideways');
    for (const box of document.querySelectorAll('#cnPage .st-l, #cnTool .card'))
      for (const e of box.querySelectorAll('button, b, small, p, li, input, pre, .pill'))
        if (e.getClientRects().length && e.getBoundingClientRect().right > box.getBoundingClientRect().right + 1)
          out.push(e.textContent.trim().slice(0, 40));
    return out;
  });

const desk = await coach();
await step('the page lists every tool with nothing connected, and what is not open says so', async () => {
  await page(desk);
  const t = await desk.textContent('#cnPage');
  for (const n of ['Calendly', 'Typeform', 'Google Forms', 'GoHighLevel', 'HubSpot', 'Mailchimp', 'Kajabi'])
    assert.ok(t.includes(n), n);
  assert.match(t, /Not open yet[\s\S]*WhatsApp[\s\S]*Nothing here works until it leaves this list/);
  assert.equal(await desk.locator('#cnPage .cn-r .pill').count(), 0, 'nothing reads as connected');
  await shot(desk, 'page-1280');
});
await step('an address is shown once, and the sheet follows what arrives', async () => {
  await tool(desk, 'typeform');
  assert.doesNotMatch(await desk.textContent('#cnTool'), /Waiting|Receiving/);
  await desk.click('#cnMake');
  await desk.waitForSelector('#cnOnce');
  assert.match(await desk.textContent('#cnUrl'), /\/connect\/in\/1{36}$/);
  assert.match(await desk.textContent('#cnState'), /Waiting[\s\S]*Nothing has arrived/);
  await shot(desk, 'typeform-made');
  await desk.evaluate(() => (window.__conn.rows[0].tested_at = new Date().toISOString()));
  await again(desk);
  assert.match(await desk.textContent('#cnState'), /Test received/);
  await desk.evaluate(() => Object.assign(window.__conn.rows[0], { last_at: new Date().toISOString(), n: 1 }));
  await again(desk);
  assert.match(await desk.textContent('#cnState'), /Receiving[\s\S]*1 brought in, last heard from just now/);
  await act(desk, 'close');
  await desk.click('#cn-typeform');
  await desk.waitForSelector('#cnState .cn-st');
  assert.equal(await desk.locator('#cnUrl').count(), 0, 'the address is not shown again');
  await desk.evaluate(() => (window.__conn.rows[0].err = 'no_contact'));
  await again(desk);
  assert.match(await desk.textContent('#cnState'), /Needs a look[\s\S]*no email, phone number/);
});
await step('disconnecting asks once in the row', async () => {
  await desk.click('#cnState [data-act="cnSure"]');
  await desk.click('#cnState [data-act="cnKeep"]');
  await desk.click('#cnState [data-act="cnSure"]');
  await desk.click('#cnState [data-act="cnDrop"]');
  await desk.waitForFunction(() => !document.querySelector('#cnState .cn-st'));
  assert.equal(await desk.evaluate(() => window.__conn.rows.length), 0);
});
await step('Google Forms gives a script with the address in it, and Zapier asks for a name', async () => {
  await tool(desk, 'gforms');
  await desk.click('#cnMake');
  await desk.waitForSelector('#cnOnce');
  assert.match(await desk.textContent('#cnUrl'), /sendToEmber[\s\S]*connect\/in\/2{36}/);
  await shot(desk, 'gforms-made');
  await tool(desk, 'other');
  await desk.fill('#cnLabel', 'Zapier');
  await desk.click('#cnMake');
  await desk.waitForSelector('#cnBody');
  assert.match(await desk.textContent('#cnState'), /Zapier: Waiting/);
  await page(desk);
  assert.match(await desk.textContent('#cn-other'), /Waiting/);
});
await step('Calendly: a wrong token is said, a right one connects and is cleared', async () => {
  await tool(desk, 'calendly');
  await desk.fill('#cnKey', 'wrong');
  await desk.click('#cnCal');
  await desk.waitForSelector('#cnLive .banner');
  assert.match(await desk.textContent('#cnLive .banner'), /Calendly did not accept that key/);
  await desk.fill('#cnKey', 'right');
  await desk.click('#cnCal');
  await desk.waitForSelector('#cnState .cn-st');
  assert.equal(await desk.inputValue('#cnKey'), '');
  assert.match(await desk.textContent('body'), /2 calls already booked are in Sales/);
  assert.equal(await desk.evaluate(() => JSON.stringify(localStorage).includes('right"')), false);
  await shot(desk, 'calendly');
});
await step('HubSpot’s list is read page by page into Sales’ check screen, all of it brought in', async () => {
  await tool(desk, 'hubspot');
  await desk.fill('#cnPullKey', 'key');
  await desk.click('#cnPull');
  await desk.waitForSelector('#slImpSum');
  assert.match(await desk.textContent('#slImpSum'), /620 to bring in from HubSpot/);
  assert.match(await desk.textContent('#slImpList'), /and 20 more/);
  assert.match(await desk.textContent('#slImpGo'), /Bring in 620/);
  await shot(desk, 'hubspot-check');
  await desk.click('#slImpGo');
  await desk.waitForSelector('#slImpDone');
  assert.match(await desk.textContent('#slImpDone'), /620 people brought in/);
});
await step('GoHighLevel asks for the location, and says so', async () => {
  await tool(desk, 'ghl');
  await desk.fill('#cnPullKey', 'key');
  await desk.click('#cnPull');
  await desk.waitForSelector('#cnOver .banner');
  assert.match(await desk.textContent('#cnOver .banner'), /Add the location ID/);
  assert.equal(await desk.inputValue('#cnPullKey'), 'key', 'what was typed stays');
});
await step('Mailchimp’s list goes to Email’s check screen, who never confirmed left out', async () => {
  await tool(desk, 'mailchimp');
  await desk.fill('#cnPullKey', 'key-us1');
  await desk.click('#cnPull');
  await desk.waitForSelector('#mkImpN');
  assert.match(await desk.textContent('#mkImpN'), /619[\s\S]*1marked unsubscribed or bounced[\s\S]*1never confirmed/);
});
await step('Sales, Marketing and the search lead here', async () => {
  await act(desk, 'close');
  await act(desk, 'slOpen', { view: 'today' });
  await desk.waitForSelector('#slPage, #slViews, #slBar');
  await act(desk, 'slSetup');
  await desk.click('.sl-su-r[data-act="cnOpen"]');
  await desk.waitForSelector('#cnPage');
  await act(desk, 'mkOpen', { sub: 'capture' });
  await desk.waitForSelector('#mkpWays .mp-way[data-k="apps"]');
  await settle(desk, 400);
  assert.match(await desk.textContent('#mkpWays .mp-way[data-k="apps"]'), /3 connected/);
  await desk.click('#mkpWays .mp-way[data-k="apps"] [data-act="cnOpen"]');
  await desk.waitForSelector('#cnPage');
  await act(desk, 'mkImport');
  await desk.click('#mkImp [data-act="cnOpen"]');
  await desk.waitForSelector('#cnPage');
});
await step('a call booked in Calendly is moved there, not here', async () => {
  await act(desk, 'slOpen', { view: 'calls' });
  await desk.waitForSelector('[data-act="slcMenu"]');
  assert.equal(await desk.locator('[data-act="callOpen"]').count(), 0, 'no call in Ember for it');
  await desk.click('[data-act="slcMenu"]');
  await desk.waitForSelector('text=Move or call off in Calendly');
  await shot(desk, 'call-menu');
});
await step('no errors on the page', async () => assert.deepEqual(desk.errs, []));
await desk.context().close();

/* every width and theme, two at a time */
const looks = [320, 390, 1280, 1440].flatMap(w => ['light', 'dark'].map(t => [w, t]));
const look = async ([width, theme]) => {
  const pg = await coach({ width, height: width < 500 ? 844 : 900, theme });
  await step(`fits at ${width}, ${theme}`, async () => {
    await page(pg);
    await shot(pg, `page-${width}-${theme}`);
    assert.deepEqual(await fits(pg), []);
    for (const k of ['calendly', 'gforms', 'ghl', 'manychat', 'acuity']) {
      await tool(pg, k);
      if (k !== 'calendly' && k !== 'acuity') {
        await pg.click('#cnMake');
        await pg.waitForSelector('#cnOnce');
      }
      await shot(pg, `${k}-${width}-${theme}`);
      assert.deepEqual(await fits(pg), [], k);
    }
    assert.deepEqual(pg.errs, []);
  });
  await pg.context().close();
};
for (let i = 0; i < looks.length; i += 4) await Promise.all(looks.slice(i, i + 4).map(look));

await br.close();
s.stop();
for (const [r, n] of results) console.log(r, n);
process.exit(results.some(r => r[0] === 'FAIL') ? 1 : 0);
