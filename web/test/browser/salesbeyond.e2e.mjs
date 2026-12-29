// Sales round 4, beyond the other tools, in a real browser (08vz-salesbeyond.js, the rules in salesbeyond.js), with
// the in-memory stand-in for the server (salesLocal in sales.js): how a lead reads in At a glance, clients who stay
// on Numbers, win-back on Today with words to copy, and a setter's own morning with no money in it.
// The database's half is tested in supabase/tests/sales-beyond.sql.
//   node web/test/browser/salesbeyond.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { serve, browser, coachPage, act } from '../qa/boot.mjs';

// this file holds the older Sales to what it does, for as long as ?try=off goes back to it
process.env.EMBER_OLDER_SALES = '1';

const ago = d => new Date(Date.now() - d * 864e5).toISOString();
const seed = o => ({ content: `window.__salesStand = ${JSON.stringify(o)};` });
const s = await serve(8825),
  br = await browser(),
  results = [];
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
          .slice(0, 6)
          .join(' | '),
    ]);
  }
};
const shot = async (pg, name) =>
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
const db = pg => pg.evaluate(() => JSON.parse(JSON.stringify(window.__salesStand._db)));
const errors = [];
const watch = pg => pg.on('pageerror', e => errors.push(String(e)));
const open = async pg => {
  await act(pg, 'tab', { tab: 'biz' });
  await pg.waitForSelector('#slPage');
};

const world = {
  leads: 'people',
  stay: [
    { by: 'src', k: 'ig', joined: 9, due: 6, stayed: 5 },
    { by: 'src', k: 'referral', joined: 7, due: 5, stayed: 2 },
    { by: 'src', k: 'page', joined: 2, due: 0, stayed: 0 },
  ],
  former: [
    { id: 'f1', link_id: 'k1', name: 'Eve Walsh', started_at: ago(400), ended_at: ago(95), why: 'coach' },
    { id: 'f2', link_id: 'k2', name: 'Fionn Ryan', started_at: ago(100), ended_at: ago(10), why: 'client' },
  ],
};
const desk = await coachPage(br, s.url, { width: 1440, init: seed(world) });
watch(desk);
await desk.context().grantPermissions(['clipboard-read', 'clipboard-write']);
await open(desk);

await step(
  'a lead reads in words: what they did of their own accord, how fast they answer, never a score',
  async () => {
    const d = await db(desk);
    // the lead with the most conversation on their timeline
    const talk = {};
    for (const e of d.events) if (e.kind === 'talk') talk[e.lead] = (talk[e.lead] || 0) + 1;
    const id = Object.entries(talk).sort((a, b) => b[1] - a[1])[0][0];
    await act(desk, 'slLeadOpen', { id });
    await desk.waitForSelector('#slReach');
    await desk.waitForSelector('#slRead');
    const t = await desk.innerText('#slRead');
    assert.match(t, /How they read/);
    assert.match(t, /Never a score, and never Ember AI/);
    assert.doesNotMatch(t, /\d+ ?%|\/ ?100/);
    assert.ok(['warm', 'mixed', 'cool'].includes(await desk.getAttribute('#slRead', 'data-k')));
    await shot(desk, 'salesbeyond-read-1440');
  },
);

await step('Numbers: clients who stay, by source, a rate only from five at three months', async () => {
  await act(desk, 'slHome');
  await act(desk, 'slView', { v: 'report' });
  await desk.waitForSelector('#slStay');
  const t = await desk.innerText('#slStay');
  assert.match(t, /Clients who stay/);
  assert.match(t, /83% still coaching \(5 of 6\)/);
  assert.match(t, /40% still coaching \(2 of 5\)/);
  assert.match(t, /None at three months yet/);
  assert.match(await desk.innerText('#slStayLine'), /stay best: 5 of 6/);
  // a coach working alone is not offered setter or closer
  assert.equal(await desk.locator('#slStay [data-act="slbStayBy"]').count(), 0);
  await shot(desk, 'salesbeyond-stay-1440');
});

await step('win-back: a former client a while after they left, words to copy, put away with Undo', async () => {
  await act(desk, 'slView', { v: 'today' });
  await desk.waitForSelector('#slWin');
  const t = await desk.innerText('#slWin');
  assert.match(t, /Eve Walsh/);
  assert.doesNotMatch(t, /Fionn/, 'ten days after leaving is too soon');
  await desk.click('#slWin [data-key="f:f1"] [data-act="slbWinCopy"]');
  const words = await desk.evaluate(() => navigator.clipboard.readText());
  assert.match(words, /^Hi Eve, it's been a while!/);
  const before = (await db(desk)).leads.length;
  await desk.click('#slWin [data-key="f:f1"] [data-act="slbWinPut"]');
  await desk.waitForFunction(() => !document.querySelector('#slWin [data-key="f:f1"]'));
  await desk.click('#toasts [data-act="slbWinBack"]');
  await desk.waitForSelector('#slWin [data-key="f:f1"]');
  assert.equal((await db(desk)).leads.length, before, 'nothing was added or sent');
  await shot(desk, 'salesbeyond-win-1440');
});

await step("a setter's morning: their own list and reply time, no money, no former clients", async () => {
  const ph = await coachPage(br, s.url, { width: 390, init: seed({ ...world, role: 'setter' }) });
  watch(ph);
  await open(ph);
  await ph.waitForSelector('#slMorning');
  const t = await ph.innerText('#slMorning');
  assert.match(t, /Good (morning|afternoon|evening)/);
  assert.match(t, /(need|needs) you today|Nobody of yours is waiting on you/);
  assert.doesNotMatch(t, /€|£|\$/);
  assert.equal(await ph.locator('#slWin [data-key^="f:"]').count(), 0, 'former clients are the owner’s');
  const wide = await ph.evaluate(
    () =>
      [...document.querySelectorAll('#slPage *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length,
  );
  assert.equal(wide, 0);
  await shot(ph, 'salesbeyond-morning-390');
  await ph.close();
});

await step('a package put on a page: its line, what it includes, the price only if shown, and its link', async () => {
  const pg = await coachPage(br, s.url, {
    width: 1440,
    init: seed({
      leads: 'people',
      live: true,
      slug: 'coach-test',
      settings: { offers: [{ id: 'o12', n: '12 weeks of coaching', value: 499, months: 3, inst: 1, dep: 100 }] },
    }),
  });
  watch(pg);
  await open(pg);
  await act(pg, 'slOffers');
  await pg.waitForSelector('#slxOff .slx-off.open');
  await pg.check('#slxOff input[data-k="page"]');
  await pg.fill('#slxOff textarea[data-k="about"]', 'One to one, for people starting again.');
  await pg.fill('#slxOff textarea[data-k="points"]', '- A plan written for you each week\n\nA check-in every Sunday');
  assert.match(await pg.innerText('#slxOff'), /Save to get its link/);
  await pg.check('#slxOff input[data-k="price"]');
  await act(pg, 'slxOffSave');
  const o = (await db(pg)).settings.offers[0];
  assert.equal(o.page, true);
  assert.equal(o.price, true);
  assert.equal(o.about, 'One to one, for people starting again.');
  assert.deepEqual(o.points, ['A plan written for you each week', 'A check-in every Sunday']);
  await act(pg, 'slOffers');
  await pg.waitForSelector('#slxOff .slx-off.open');
  await pg.waitForSelector('#slxOffLink');
  assert.match(await pg.innerText('#slxOffLink'), /lead\.html\?o=coach-test&p=o12/);
  await shot(pg, 'salesbeyond-offer-1440');
  await pg.close();
});

const leadStand = () => {
  window.__leadStand = async (name, a) => {
    if (name !== 'sales_pub_offer') throw new Error('not expected: ' + name);
    if (a.p_offer !== 'o12') return { error: 'no_offer', name: 'Cillian McCahey' };
    return {
      name: 'Cillian McCahey',
      photo: '',
      offer: {
        id: 'o12',
        n: '12 weeks of coaching',
        about: 'One to one, for people starting again.',
        points: ['A plan written for you each week', 'A check-in every Sunday'],
        months: 3,
        price: 499,
        cur: 'EUR',
      },
      book: 'intro',
      enquiry: true,
    };
  };
};
for (const [width, theme] of [
  [390, 'light'],
  [320, 'dark'],
]) {
  await step(`a lead opens the package page at ${width}: what it is, what it costs, and a call to book`, async () => {
    const ctx = await br.newContext({ viewport: { width, height: 760 }, colorScheme: theme });
    await ctx.addInitScript(leadStand);
    const lp = await ctx.newPage();
    watch(lp);
    await lp.goto(s.url.replace(/index\.html$/, '') + 'lead.html?o=coach-test&p=o12&from=bio');
    await lp.waitForSelector('#ldOffer');
    assert.equal(await lp.innerText('#ldOffer'), '12 weeks of coaching');
    assert.match(await lp.innerText('#ldFacts'), /3 months · €499/);
    assert.equal(await lp.locator('#ldPoints li').count(), 2);
    assert.match(await lp.getAttribute('#ldBook', 'href'), /lead\.html\?b=coach-test&t=intro&from=bio$/);
    assert.match(await lp.getAttribute('#ldAsk', 'href'), /lead\.html\?e=coach-test&from=bio$/);
    assert.match(await lp.innerText('#lead'), /Nothing is paid or agreed on this page/);
    const wide = await lp.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    assert.equal(wide, false);
    await shot(lp, `salesbeyond-offerpage-${width}`);
    await lp.goto(s.url.replace(/index\.html$/, '') + 'lead.html?o=coach-test&p=gone');
    await lp.waitForSelector('#lead .ld-card');
    assert.match(await lp.innerText('#lead'), /This package is not here just now/);
    await ctx.close();
  });
}

// the Instagram inbox (08vz-salesig.js), with a stand-in for the database and the function
const igStand = `(() => {
  const now = Date.now(), ago = h => new Date(now - h * 36e5).toISOString();
  const was = sessionStorage.getItem('igc') === '1';
  const st = { offered: true, connected: was, username: was ? 'coach.ig' : '', unread: 0, comments: false };
  const threads = [
    { id: 't1', username: 'aoife.runs', name: 'Aoife', lead: null, last_in_at: ago(2), open_until: new Date(now + 22 * 36e5).toISOString(), last_at: ago(2), last_line: 'How much is coaching?', last_dir: 'them', unread: 1 },
    { id: 't2', username: 'old.chat', name: '', lead: null, last_in_at: ago(40), open_until: ago(16), last_at: ago(40), last_line: 'Thanks', last_dir: 'them', unread: 0 },
  ];
  const msgs = { t1: [{ dir: 'them', t: 'How much is coaching?', at: ago(2) }], t2: [{ dir: 'them', t: 'Thanks', at: ago(40) }] };
  const coms = [
    { id: 'c1', username: 'roisin.lifts', t: 'How do I start?', at: ago(3), post: 'Three things I would do again', link: 'https://www.instagram.com/reel/abc/', lead: null, new: true, pub: '', priv: '', dm_until: new Date(now + 165 * 36e5).toISOString() },
    { id: 'c2', username: 'old.fan', t: 'Class', at: ago(24 * 9), post: '', link: '', lead: null, new: false, pub: '', priv: '', dm_until: ago(48) },
  ];
  window.__igSent = [];
  window.__igStand = async (name, a) => {
    if (name === 'ig_state') return { ...st, unread: threads.reduce((n, t) => n + t.unread, 0), comments: st.connected && !window.__igOldLink, comments_new: coms.filter(c => c.new).length };
    if (name === 'fn:start') { sessionStorage.setItem('igc', '1'); return { url: 'https://www.instagram.com/oauth/authorize?x=1' }; }
    if (name === 'ig_threads_list') return threads.map(t => ({ ...t }));
    if (name === 'ig_thread_read') { const t = threads.find(x => x.id === a.p_thread); t.unread = 0; return { ...t, messages: msgs[t.id].slice() }; }
    if (name === 'fn:send') { const t = threads.find(x => x.id === a.thread); if (new Date(t.open_until) < new Date()) throw { code: 'window_shut' }; window.__igSent.push(a); msgs[t.id].push({ dir: 'us', t: a.text, at: new Date().toISOString() }); return { ok: true, text: a.text }; }
    if (name === 'ig_thread_lead') { const t = threads.find(x => x.id === a.p_thread); t.lead = 'igl1'; return 'igl1'; }
    if (name === 'ig_comments_list') { const out = coms.map(c => ({ ...c })); coms.forEach(c => (c.new = false)); return out; }
    if (name === 'fn:comment') { const c = coms.find(x => x.id === a.comment); if (c[a.how]) throw { code: 'answered' }; c[a.how] = a.text; window.__igSent.push(a); return { ok: true, text: a.text }; }
    if (name === 'ig_comment_lead') { coms.find(x => x.id === a.p_comment).lead = 'igl2'; return 'igl2'; }
    if (name === 'ig_disconnect') { st.connected = false; return true; }
    throw new Error('not expected: ' + name);
  };
})();`;
await step(
  'Instagram messages: connected from Set up, a card on Today, a reply only by Send inside 24 hours',
  async () => {
    const pg = await coachPage(br, s.url, { width: 390, init: { content: seed(world).content + igStand } });
    watch(pg);
    await open(pg);
    await act(pg, 'slSetup');
    await pg.waitForSelector('#slIgRow');
    assert.match(await pg.innerText('#slIgRow'), /Instagram messages/);
    await pg.click('#slIgRow');
    await pg.waitForSelector('#slgConnect');
    assert.match(await pg.innerText('#slgSet'), /Ember sends nothing by itself/);
    await pg.click('#slgConnect');
    await pg.waitForFunction(() => /instagram\.com\/oauth/.test(window.__igWent || ''));
    // back from Instagram: the page opens again with #ig=connected
    await pg.evaluate(() => (location.hash = 'ig=connected'));
    await pg.reload();
    await open(pg);
    await pg.waitForSelector('#slIg');
    assert.match(await pg.innerText('#slIg'), /2 new on Instagram\s+1 message and 1 comment to @coach\.ig/);
    await pg.click('#slIgOpen');
    await pg.waitForSelector('#slgBox .slg-row');
    assert.equal(await pg.locator('#slgBox .slg-row').count(), 2);
    await pg.click('#slgBox [data-id="t1"]');
    await pg.waitForSelector('#slgText');
    assert.match(await pg.innerText('#slgLeft'), /reply here for 22 more hours/);
    assert.equal(await pg.evaluate(() => window.__igSent.length), 0, 'nothing sent by opening');
    await pg.fill('#slgText', 'Hi Aoife, happy to talk it through.');
    await pg.click('#slgSend');
    await pg.waitForSelector('.slg-m.us');
    assert.equal(await pg.evaluate(() => window.__igSent.length), 1);
    await shot(pg, 'salesbeyond-ig-390');
    await act(pg, 'slgList');
    await pg.click('#slgBox [data-id="t2"]');
    await pg.waitForSelector('#slgLeft');
    assert.match(await pg.innerText('#slgLeft'), /24 hours have passed/);
    assert.equal(await pg.locator('#slgText').count(), 0, 'no box to write in once the window shut');
    assert.match(await pg.getAttribute('#slgBox a[href*="ig.me"]', 'href'), /ig\.me\/m\/old\.chat/);
    const wide = await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    assert.equal(wide, false);
  },
);

for (const [width, theme] of [
  [390, 'light'],
  [320, 'dark'],
  [1440, 'dark'],
]) {
  await step(`Instagram comments at ${width}: read, answered privately and under the post only by Send`, async () => {
    const pg = await coachPage(br, s.url, {
      width,
      theme,
      init: { content: seed(world).content + `sessionStorage.setItem('igc', '1');` + igStand },
    });
    watch(pg);
    await open(pg);
    await pg.waitForSelector('#slIg');
    await pg.click('#slIgOpen');
    await pg.waitForSelector('#slgBox .slg-row');
    assert.match(await pg.innerText('#slgViews'), /Messages \(1\)\s*Comments \(1\)/);
    await pg.click('#slgViews [data-v="coms"]');
    await pg.waitForSelector('#slgComs .slg-row');
    assert.equal(await pg.locator('#slgComs .slg-row').count(), 2);
    assert.match(await pg.innerText('#slIg'), /1 new on Instagram\s+1 message to/, 'the card under the sheet follows');
    await shot(pg, `salesbeyond-comments-${width}`);
    await pg.click('#slgComs [data-id="c1"]');
    await pg.waitForSelector('#slgHow');
    assert.match(await pg.innerText('#slgPost'), /Three things I would do again/);
    assert.match(await pg.innerText('#slgHowSay'), /Only they see this/);
    assert.equal(await pg.evaluate(() => window.__igSent.length), 0, 'nothing sent by opening');
    await pg.fill('#slgText', 'Hi Roisin, start with two days a week.');
    await pg.click('#slgHow [data-k="pub"]');
    assert.equal(await pg.inputValue('#slgText'), 'Hi Roisin, start with two days a week.', 'the words are kept');
    assert.match(await pg.innerText('#slgHowSay'), /Everyone who sees the post/);
    assert.match(await pg.innerText('#slgSend'), /Send for everyone/);
    await shot(pg, `salesbeyond-comment-${width}`);
    await pg.click('#slgSend');
    await pg.waitForSelector('.slg-m.us[data-k="pub"]');
    // the other way is still open, once
    await pg.fill('#slgText', 'I sent you a line here too.');
    await pg.click('#slgSend');
    await pg.waitForSelector('.slg-m.us[data-k="priv"]');
    assert.deepEqual(await pg.evaluate(() => window.__igSent.map(x => x.how)), ['pub', 'priv']);
    assert.equal(await pg.locator('#slgText').count(), 0, 'each way once');
    await pg.click('#slgComAdd');
    await pg.waitForSelector('#slgComAdd', { state: 'detached' });
    // nine days on, only under the post
    await act(pg, 'slgList');
    await pg.click('#slgComs [data-id="c2"]');
    await pg.waitForSelector('#slgText');
    assert.equal(await pg.locator('#slgHow').count(), 0);
    assert.match(await pg.innerText('#slgSend'), /Send for everyone/);
    assert.equal(await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await pg.close();
  });
}
await step('connected before comments: told to connect again, and messages carry on', async () => {
  const pg = await coachPage(br, s.url, {
    width: 390,
    init: { content: seed(world).content + `window.__igOldLink = 1; sessionStorage.setItem('igc', '1');` + igStand },
  });
  watch(pg);
  await open(pg);
  await pg.waitForSelector('#slIg');
  await act(pg, 'slgSetup');
  await pg.waitForSelector('#slgAgain');
  assert.match(await pg.innerText('#slgAgain'), /Connect again/);
  await shot(pg, 'salesbeyond-ig-again-390');
  await pg.close();
});

await step('no page errors', async () => {
  assert.deepEqual(errors, []);
});

await br.close();
s.stop();
for (const [k, n] of results) console.log(k, n);
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - bad} of ${results.length} steps pass`);
process.exit(bad ? 1 : 0);
