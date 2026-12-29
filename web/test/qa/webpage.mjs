// A coach's page on the web, on one throwaway account on a LOCAL Supabase only (never the live app): the coach
// has a page; On the web shows its state, the starter links and Preview; the editor is filled in and saved;
// the page is published and a new link made with its QR code; then the screens at 320, 390 and 1280 in light
// and dark, and the public page itself as the site's Worker draws it. The account is deleted.
//   cd supabase && npm ci && npm run start && cd ../web && node test/qa/webpage.mjs [--no-build] [--out qa-out]
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { act, settle } from './boot.mjs';
import { local, closeSheets, until, celebrations } from './local.mjs';
import { pageHtml, thanksHtml } from '../../../site/src/page.js';

// this pass was written for the older Marketing, which ?try=off goes back to
process.env.EMBER_OLDER_MARKETING = '1';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', 'qa-out'));
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
const L = await local({ port: +arg('port', 8797), build: !process.argv.includes('--no-build') });
const { admin } = L;
const me = { tag: 'coach', email: `qa-web-${Date.now()}@example.test` };
const cl = { tag: 'client', email: `qa-webc-${Date.now()}@example.test`, name: 'Niamh' };
const shot = (pg, name) =>
  pg.screenshot({ path: path.join(out, `shots/web.${name}.jpg`), type: 'jpeg', quality: 80, fullPage: true });
let fails = 0;
const step = async (name, run) => {
  try {
    await run();
    console.log('ok  ', name);
  } catch (e) {
    fails++;
    console.log(
      'FAIL',
      name,
      '\n     ',
      String((e && e.message) || e)
        .split('\n')
        .slice(0, 4)
        .join(' | '),
    );
  }
};
let pagesWas;
const biz = async pg => {
  await L.fresh(pg, true);
  // Your page is a tab of Marketing (tab mkt): its state card says Draft, Published or Live
  await act(pg, 'tab', { tab: 'mkt' });
  await pg.waitForSelector('#mkSeg [data-v="page"]', { timeout: 20000 });
  await pg.click('#mkSeg [data-v="page"]');
  await pg.waitForSelector('#mkpState', { timeout: 20000 });
  await settle(pg, 400);
};
// the links are on Capture, one table
const capture = async pg => {
  await pg.click('#mkSeg [data-v="capture"]');
  await pg.waitForSelector('#mhTbl', { timeout: 20000 });
};

try {
  const { data, error } = await admin.auth.admin.createUser({ email: me.email, email_confirm: true });
  if (error) throw error;
  me.id = data.user.id;
  const slug = 'qa-web-' + String(Date.now()).slice(-6);
  await admin.from('coach_pages').insert({
    coach_id: me.id,
    slug,
    name: 'Aoife Brennan',
    about: 'I coach busy parents to get strong, three sessions a week.',
    offers: 'Twelve weeks online, a call every fortnight.',
    open: true,
    brand: '#1f6f50',
  });
  await admin
    .from('user_docs')
    .insert({ user_id: me.id, kind: 'coach', id: 'main', data: { terms: 1 } })
    .then(
      () => {},
      () => {},
    );
  const pg = await L.signIn(me, { width: 1280, height: 860 });
  pg.on('pageerror', e => console.log('     page error:', e.message));
  pg.on('console', m => m.type() === 'error' && console.log('     console:', m.text().slice(0, 200)));
  await L.firstRun(pg);

  await step('Your page says Draft plainly, shows no link to share, and the starter links are on Capture', async () => {
    await biz(pg);
    assert.equal(await pg.getAttribute('#mkpState', 'data-st'), 'draft');
    assert.match(await pg.innerText('#mkpStW'), /Draft/);
    assert.match(await pg.innerText('#mkpReady'), /Before you publish, add/);
    assert.equal(await pg.locator('#mkpLink').count(), 0, 'no link to share while a draft');
    assert.equal(await pg.locator('#mkpState [data-act="wpCopy"]').count(), 0);
    await shot(pg, 'card-draft-1280');
    await capture(pg);
    const lt = await pg.innerText('#mhLinks');
    for (const w of ['Link in bio', 'Stories', 'Posts', 'QR code']) assert.match(lt, new RegExp(w));
    assert.equal(await pg.locator('#mhLinks [data-act="wpQr"]').count(), 0, 'no QR code before the page is live');
    await pg.click('#mkSeg [data-v="page"]');
    await pg.waitForSelector('#mkpState');
  });
  await step('the editor saves a headline, the order of sections and the search words', async () => {
    await act(pg, 'webOpen');
    await pg.waitForSelector('#wpEd');
    await pg.fill('#wpH', 'Strength coaching for busy parents');
    await pg.fill('#wpSub', 'Online, from Galway.');
    // the editor is cards: a section is a line until it is opened, in place
    assert.equal(await pg.locator('#wpS-who').isVisible(), false);
    assert.match(await pg.innerText('.wp-card[data-c="who"]'), /Empty, so not on your page/);
    await pg.click('.wp-card[data-c="who"] .wp-card-t');
    await pg.fill('#wpS-who', 'Parents with an hour three times a week.');
    await pg.click('[data-act="wpSecMove"][data-k="who"][data-d="-1"]');
    // the page is drawn beside the editor as it is typed, with no request to the site
    const pv = pg.frameLocator('#wpPv');
    await pv.locator('.hl').filter({ hasText: 'Strength coaching for busy parents' }).waitFor({ timeout: 5000 });
    const order = await pv.locator('section h2').allTextContents();
    assert.ok(order.length >= 2, 'the sections are drawn');
    await pg.fill('#wpH', 'Strength coaching for busy parents, online');
    await pv.locator('.hl').filter({ hasText: 'online' }).waitFor({ timeout: 5000 });
    await pg.click('[data-act="wpPvW"][data-w="1280"]');
    await settle(pg, 300);
    await shot(pg, 'editor-1280');
    await pg.fill('#wpH', 'Strength coaching for busy parents');
    // a draft page is written as it is typed: nothing is pressed, and a half-typed section survives a reload
    await pg.click('.wp-card[data-c="about"] .wp-card-t');
    await pg.fill('#wpS-about', 'I coach parents who');
    let typed = {};
    for (let k = 0; k < 40 && typed.about !== 'I coach parents who'; k++) {
      await settle(pg, 250);
      typed = (await admin.from('coach_pages').select('about, headline, state').eq('coach_id', me.id).single()).data;
    }
    assert.equal(await pg.getAttribute('#asSt', 'data-st'), 'saved');
    assert.equal(typed.about, 'I coach parents who');
    assert.equal(typed.state, 'draft');
    await pg.reload();
    await pg.waitForSelector('#dhHead, #mkPage, #coTop, #mkpState');
    await settle(pg, 1500);
    await act(pg, 'webOpen');
    await pg.waitForSelector('#wpEd');
    assert.match(await pg.innerText('.wp-card[data-c="about"]'), /I coach parents who/);
    await pg.click('.wp-card[data-c="about"] .wp-card-t');
    assert.equal(await pg.inputValue('#wpS-about'), 'I coach parents who');
    await pg.fill('#wpS-about', '');
    assert.equal(await pg.innerText('#wpGo'), 'Done');
    await pg.click('#wpGo');
    await settle(pg, 1200);
    await biz(pg);
    const { data: row } = await admin.from('coach_pages').select('*').eq('coach_id', me.id).single();
    assert.equal(row.headline, 'Strength coaching for busy parents');
    assert.equal(row.about, '');
    assert.deepEqual(row.ord, ['who', 'about', 'offers', 'how', 'results', 'faqs', 'team']);
    assert.equal(row.state, 'draft');
  });
  await step('Publish is one step with a confirm, then says plainly it is not open yet, with no link', async () => {
    await pg.click('#mkpPub');
    await pg.waitForSelector('#mkpPubGo');
    await shot(pg, 'publish-confirm-1280');
    await pg.click('#mkpPubGo');
    await until('published', async () => (await pg.getAttribute('#mkpState', 'data-st').catch(() => '')) === 'waiting');
    assert.match(await pg.innerText('#mkpStW'), /not open yet/i);
    assert.equal(await pg.locator('#mkpWait').count(), 1);
    assert.equal(await pg.locator('#mkpLink').count(), 0, 'no link while public pages are shut');
    await shot(pg, 'card-waiting-1280');
    const { data: row } = await admin.from('coach_pages').select('state, published_at').eq('coach_id', me.id).single();
    assert.equal(row.state, 'published');
    assert.ok(row.published_at);
  });
  await step('a new link is made and listed on Capture; its QR code waits for the page to be live', async () => {
    await act(pg, 'wpLinkNew');
    await pg.fill('#wpLn', 'Reel, 2 December');
    await pg.selectOption('#wpLc', 'ig');
    await pg.click('#wpLgo');
    await settle(pg, 1000);
    await capture(pg);
    await pg.waitForFunction(() => /Reel, 2 December/.test(document.querySelector('#mhLinks').textContent));
    // a QR code is refused until the page is live, and says why
    await act(pg, 'wpQr', { code: 'reel-2-december' });
    await settle(pg, 400);
    assert.equal(await pg.locator('.wp-qr svg').count(), 0, 'no QR code before the page is live');
    await closeSheets(pg);
    await pg.click('#mkSeg [data-v="page"]');
    await pg.waitForSelector('#mkpState');
  });
  await step('the editor keeps an offer and a question, and leaves an unanswered starter off the page', async () => {
    await act(pg, 'webOpen');
    await pg.waitForSelector('#wpEd');
    await pg.click('.wp-card[data-c="offers"] .wp-card-t');
    await pg.click('[data-act="wpPlanAdd"]');
    await pg.fill('#wpPlans .wp-plan [data-pf="n"]', '12 weeks online');
    await pg.fill('#wpPlans .wp-plan [data-pf="l"]', 'For anyone starting again');
    await pg.fill('#wpPlans .wp-plan [data-pf="pts"]', 'A programme built for you\nA check-in every week');
    await pg.fill('#wpPlans .wp-plan [data-pf="from"]', '€149 a month');
    await pg.click('.wp-card[data-c="faqs"] .wp-card-t');
    await pg.click('[data-act="wpFaqAdd"][data-q="Do I need a gym?"]');
    await pg.fill('#wpFaqs .wp-faq [data-ff="a"]', 'No. A pair of dumbbells is enough to start.');
    await pg.click('[data-act="wpFaqAdd"][data-q="What does it cost?"]');
    // moving a section keeps what was typed
    await pg.click('[data-act="wpSecMove"][data-k="faqs"][data-d="-1"]');
    assert.equal(await pg.inputValue('#wpFaqs .wp-faq [data-ff="a"]'), 'No. A pair of dumbbells is enough to start.');
    await shot(pg, 'editor-deeper-1280');
    // the page is published: what is typed is kept as the coach's own draft, and the public page is untouched
    await pg.waitForFunction(() => (document.querySelector('#asSt') || {}).dataset?.st === 'draft', null, {
      timeout: 8000,
    });
    assert.match(await pg.innerText('#asSt'), /Draft saved.*Your published page has not changed/);
    const { data: before } = await admin.from('coach_pages').select('plans, faqs').eq('coach_id', me.id).single();
    assert.deepEqual(before.plans, []);
    assert.deepEqual(before.faqs, []);
    // the draft survives a reload, and can be put away or published
    await settle(pg, 600);
    await pg.reload();
    await pg.waitForSelector('#dhHead, #mkPage, #coTop, #mkpState');
    await settle(pg, 1500);
    await act(pg, 'webOpen');
    await pg.waitForSelector('#wpEd');
    assert.match(await pg.innerText('.wp-card[data-c="offers"]'), /1 offer/);
    assert.equal(await pg.locator('#asUpd').isVisible(), true);
    assert.equal(await pg.innerText('#wpGo'), 'Publish changes');
    await pg.click('#wpGo');
    await settle(pg, 1200);
    await biz(pg);
    const { data: row } = await admin.from('coach_pages').select('plans, faqs, ord').eq('coach_id', me.id).single();
    assert.deepEqual(row.plans, [
      {
        n: '12 weeks online',
        l: 'For anyone starting again',
        pts: ['A programme built for you', 'A check-in every week'],
        from: '€149 a month',
      },
    ]);
    assert.equal(row.faqs.length, 2);
    assert.deepEqual(row.ord.slice(4), ['faqs', 'results', 'team']);
    const { data: web } = await admin.rpc('coach_page_web', { p_slug: slug, p_key: null }).then(
      x => x,
      () => ({ data: null }),
    );
    if (web) assert.equal((web.faqs || []).length, 1, 'only the answered question is public');
  });
  await step('a free download and a form of its own are made, refused a health question, and listed', async () => {
    await act(pg, 'wpMagOpen');
    await pg.fill('#wmT', 'Seven high-protein breakfasts');
    await pg.click('#wmLive');
    await pg.click('#wmGo');
    await settle(pg, 500);
    assert.ok(await pg.locator('#wmGo').count(), 'a live download without a file is not saved');
    await pg.setInputFiles('#wmFi', {
      name: 'breakfasts.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'),
    });
    await pg.waitForFunction(() => /breakfasts\.pdf/.test(document.querySelector('#wmF').innerText), null, {
      timeout: 20000,
    });
    await shot(pg, 'download-1280');
    await pg.click('#wmGo');
    await pg.waitForSelector('#wpItems .wp-i', { timeout: 20000 });
    await act(pg, 'wpFormOpen');
    await pg.fill('#wfT', 'January group');
    await act(pg, 'wpQAdd');
    await pg.fill('#wfQs .wp-q [data-qf="q"]', 'Any injuries we should know about?');
    await pg.click('#wfLive');
    await pg.click('#wfGo');
    await settle(pg, 500);
    assert.ok(await pg.locator('#wfGo').count(), 'a health question is refused');
    await pg.fill('#wfQs .wp-q [data-qf="q"]', 'What would you most like help with?');
    await pg.selectOption('#wfQs .wp-q [data-qf="k"]', 'one');
    await pg.waitForSelector('#wfQs [data-qf="opts"]');
    await pg.fill('#wfQs [data-qf="opts"]', 'Getting stronger\nLosing weight\nFeeling better');
    await pg.fill('#wfN', '12');
    await shot(pg, 'form-1280');
    await pg.click('#wfGo');
    await until('both listed', async () => (await pg.locator('#wpItems .wp-i').count()) === 2);
    const t = await pg.innerText('#wpItems');
    assert.match(t, /seven-high-protein-breakfasts/);
    assert.match(t, /january-group/);
    const { data: f } = await admin.from('coach_page_forms').select('qs, cap, live').eq('coach_id', me.id).single();
    assert.deepEqual(f.qs, [
      {
        q: 'What would you most like help with?',
        k: 'one',
        opts: ['Getting stronger', 'Losing weight', 'Feeling better'],
      },
    ]);
    assert.equal(f.cap, 12);
    assert.equal(f.live, true);
  });
  await step('a quiz from Ember’s starter saves with its results, and every choice pointing at one', async () => {
    await act(pg, 'wpFormOpen', { starter: '1' });
    await pg.waitForSelector('#wfRes .wp-res');
    assert.equal(await pg.inputValue('#wfC'), 'focus');
    // a choice typed in gets its own pointer, and the box keeps its place
    const box = pg.locator('#wfQs .wp-q').first().locator('[data-qf="opts"]');
    await box.focus();
    await box.press('Control+End');
    await box.type('\nSleep better');
    const sel = pg.locator('#wfQs .wp-q').first().locator('[data-qr]').last();
    await sel.selectOption('2');
    await pg.click('#wfLive');
    await shot(pg, 'quiz-1280');
    await pg.click('#wfGo');
    // saved is the sheet gone: "+ Quiz" is a button on this card before there is one
    await pg.waitForSelector('#wfGo', { state: 'detached' });
    await until('quiz listed', async () => /Quiz/.test(await pg.innerText('#wpItems')));
    const { data: f } = await admin
      .from('coach_page_forms')
      .select('qs, quiz')
      .eq('coach_id', me.id)
      .eq('code', 'focus')
      .single();
    assert.equal(f.quiz.results.length, 3);
    assert.deepEqual(f.qs[0].r, [0, 1, 2, 2, 2]);
    assert.ok(f.qs.every(q => Array.isArray(q.r) && q.r.length === q.opts.length));
  });
  await step(
    'once public pages open, it says Live, the link and share appear, and pictures are drawn in three sizes',
    async () => {
      // pictures wait for the page to be live, like the link
      await act(pg, 'wpPics');
      await settle(pg, 400);
      assert.equal(await pg.locator('#wppPv').count(), 0, 'no pictures before the page is live');
      await closeSheets(pg);
      // open public pages on this local database only, as the owner's switch would, and put it back after
      const { data: was } = await admin.from('ember_settings').select('value').eq('key', 'pages_public').maybeSingle();
      pagesWas = was ? was.value : false;
      await admin.from('ember_settings').upsert({ key: 'pages_public', value: true });
      await pg.reload();
      await pg.waitForSelector('#dhHead, #mkPage, #coTop, #mkpState');
      await settle(pg, 1500);
      await biz(pg);
      await until('live', async () => (await pg.getAttribute('#mkpState', 'data-st').catch(() => '')) === 'live');
      assert.match(await pg.innerText('#mkpStW'), /Live/);
      assert.match(await pg.innerText('#mkpLink'), /embertrain\.com\//);
      await shot(pg, 'card-live-1280');
      await act(pg, 'wpPics');
      await pg.waitForSelector('#wppPv img', { timeout: 20000 });
      for (const k of ['square', 'story', 'card']) {
        await pg.click(`[data-act="wpPicSize"][data-k="${k}"]`);
        await pg.waitForFunction(
          want => {
            const im = document.querySelector('#wppPv img');
            return im && im.naturalWidth === want;
          },
          k === 'card' ? 1240 : 1080,
          { timeout: 20000 },
        );
        await settle(pg, 400);
        await pg
          .locator('#wppPv')
          .screenshot({ path: path.join(out, `shots/web.picture-${k}.jpg`), type: 'jpeg', quality: 80 });
      }
      await closeSheets(pg);
    },
  );
  await step('a result is asked of a client, who agrees in their app; then it is on the page', async () => {
    const { data: u, error } = await admin.auth.admin.createUser({ email: cl.email, email_confirm: true });
    if (error) throw error;
    cl.id = u.user.id;
    const { data: lk, error: le } = await admin
      .from('coach_links')
      .insert({
        coach_id: me.id,
        client_id: cl.id,
        code: 'QW' + String(Date.now()).slice(-6),
        status: 'active',
        coach_name: 'Aoife',
        client_name: 'Niamh Kelly',
        accepted_at: new Date().toISOString(),
      })
      .select('id')
      .single();
    if (le) throw le;
    await biz(pg);
    await pg.waitForSelector('#wpRes [data-act="wpResOpen"]', { timeout: 20000 });
    await pg.click('#wpRes [data-act="wpResOpen"]');
    await pg.fill('#wrW', 'Ran her first 5 km after twelve weeks, having never run before.');
    await pg.fill('#wrWho', 'Niamh, Galway');
    await pg.fill('#wrF', '12 weeks');
    await pg.click('#wrGo');
    await pg.waitForSelector('#wpRes .wp-r', { timeout: 20000 });
    assert.match(await pg.innerText('#wpRes'), /Waiting for their answer/);
    await shot(pg, 'results-asked-1280');
    const b = await L.signIn(cl, { width: 390, height: 844 });
    await L.firstRun(b).catch(() => {});
    await b.goto(L.APP + '#today').catch(() => {});
    await L.fresh(b, false);
    await act(b, 'tab', { tab: 'today' }).catch(() => {});
    await settle(b, 1500);
    await celebrations(b);
    await b.waitForSelector('#wrAsk', { timeout: 30000 });
    assert.match(await b.innerText('#wrAsk'), /May Aoife share this on their page\?/);
    assert.match(await b.innerText('#wrAsk'), /Ran her first 5 km/);
    await b.locator('#wrAsk').scrollIntoViewIfNeeded();
    await b
      .locator('#wrAsk')
      .screenshot({ path: path.join(out, 'shots/web.client-asked-390.jpg'), type: 'jpeg', quality: 80 });
    await b.click('#wrAsk [data-act="wrSay"][data-say="yes"]');
    await until('the yes on the server', async () => {
      const { data } = await admin.from('coach_page_results').select('state').eq('link_id', lk.id);
      return data && data[0] && data[0].state === 'yes';
    });
    await settle(b, 500);
    assert.equal(await b.locator('#wrAsk').count(), 0);
    await act(b, 'myCoach');
    await b.waitForSelector('#wrMine', { timeout: 15000 });
    await b.locator('#wrMine').scrollIntoViewIfNeeded();
    await b
      .locator('#wrMine')
      .screenshot({ path: path.join(out, 'shots/web.client-your-coach-390.jpg'), type: 'jpeg', quality: 80 });
    await b.context().close();
    await biz(pg);
    await pg.waitForFunction(
      () => /Agreed, on your page/.test((document.querySelector('#wpRes') || {}).innerText || ''),
      null,
      {
        timeout: 20000,
      },
    );
  });
  await step('the card at every width, light and dark', async () => {
    for (const [w, h] of [
      [1280, 860],
      [390, 844],
      [320, 640],
    ])
      for (const theme of ['light', 'dark']) {
        const p2 = await L.signIn(me, { width: w, height: h, theme, first: false });
        await biz(p2);
        await p2.waitForSelector('#wpItems .wp-i', { timeout: 20000 });
        for (const id of ['mkpState', 'mkpBook', 'wpRes', 'wpItems']) {
          await p2.locator('#' + id).scrollIntoViewIfNeeded();
          await p2
            .locator('#' + id)
            .screenshot({ path: path.join(out, `shots/web.${id}-${w}-${theme}.jpg`), type: 'jpeg', quality: 80 });
        }
        const over = await p2.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        assert.ok(!over, `the page scrolls sideways at ${w}`);
        if (w === 320) {
          // the editor's cards on the narrowest phone, one opened in place
          await act(p2, 'webOpen');
          await p2.waitForSelector('#wpEd');
          await p2.click('.wp-card[data-c="offers"] .wp-card-t');
          await settle(p2, 300);
          assert.ok(!(await p2.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
          const wide = await p2.$$eval(
            '#wpEd .wp-card',
            (cs, vw) => cs.filter(c => c.getBoundingClientRect().right > vw + 0.5).length,
            w,
          );
          assert.equal(wide, 0, 'a card is wider than the phone');
          await shot(p2, `editor-320-${theme}`);
          await closeSheets(p2);
        }
        if (w === 390) {
          await act(p2, 'webOpen');
          await p2.waitForSelector('#wpEd');
          await shot(p2, `editor-390-${theme}`);
          // on a phone the editor and the page take turns
          await p2.click('#wpPvT');
          await p2.frameLocator('#wpPv').locator('h1').waitFor({ timeout: 5000 });
          await settle(p2, 300);
          await shot(p2, `editor-page-390-${theme}`);
          await closeSheets(p2);
          await act(p2, 'wpFormOpen', {
            id: (
              await admin.from('coach_page_forms').select('id').eq('coach_id', me.id).is('quiz', null).limit(1).single()
            ).data.id,
          });
          await p2.waitForSelector('#wfQs');
          await shot(p2, `form-390-${theme}`);
        }
        await p2.context().close();
      }
  });

  // the public page as the Worker draws it, served with the site's own files
  await step('the public page and the thank-you at 320, 390 and 1280, light and dark', async () => {
    const { data: row } = await admin.from('coach_pages').select('*').eq('coach_id', me.id).single();
    const dir = path.join(out, 'site');
    fs.cpSync(path.resolve('../site/public'), dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'page.html'),
      pageHtml({ ...row, how: 'A first call, a plan within the week.' }, { code: 'bio' }),
    );
    fs.writeFileSync(path.join(dir, 'thanks.html'), thanksHtml(row, 'Niamh'));
    fs.writeFileSync(
      path.join(dir, 'pv.html'),
      pageHtml(row, {
        preview: true,
        form: { values: { first: 'Niamh' }, error: 'That email does not look right. Check it and send again.' },
      }),
    );
    const { spawn } = await import('node:child_process');
    const srv = spawn('python3', ['-m', 'http.server', '8794', '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' });
    await new Promise(r => setTimeout(r, 800));
    try {
      for (const [w, h] of [
        [1280, 860],
        [390, 844],
        [320, 640],
      ])
        for (const theme of ['light', 'dark']) {
          const ctx = await L.br.newContext({ viewport: { width: w, height: h }, colorScheme: theme });
          const p3 = await ctx.newPage();
          for (const f of ['page', 'thanks', 'pv']) {
            await p3.goto(`http://127.0.0.1:8794/${f}.html`);
            await settle(p3, 300);
            const over = await p3.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
            assert.ok(!over, `${f} scrolls sideways at ${w}`);
            await p3.screenshot({
              path: path.join(out, `shots/web.public-${f}-${w}-${theme}.jpg`),
              type: 'jpeg',
              quality: 80,
              fullPage: true,
            });
          }
          await ctx.close();
        }
    } finally {
      srv.kill();
    }
  });
} finally {
  if (pagesWas !== undefined) await admin.from('ember_settings').upsert({ key: 'pages_public', value: pagesWas });
  if (cl.id) await admin.auth.admin.deleteUser(cl.id).catch(() => {});
  if (me.id) await admin.auth.admin.deleteUser(me.id).catch(() => {});
  await L.stop();
}
console.log(fails ? `${fails} step(s) failed` : 'all steps passed');
process.exit(fails ? 1 : 0);
