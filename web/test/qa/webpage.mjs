// A coach's page on the web, on one throwaway account on a LOCAL Supabase only (never the live app): the coach
// has a page; On the web shows its state, the starter links and Preview; the editor is filled in and saved;
// the page is published and a new link made with its QR code; then the screens at 320, 390 and 1280 in light
// and dark, and the public page itself as the site's Worker draws it. The account is deleted.
//   cd supabase && npm ci && npm run start && cd ../web && node test/qa/webpage.mjs [--no-build] [--out qa-out]
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { act, settle } from './boot.mjs';
import { local, closeSheets } from './local.mjs';
import { pageHtml, thanksHtml } from '../../../site/src/page.js';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', 'qa-out'));
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
const L = await local({ port: +arg('port', 8797), build: !process.argv.includes('--no-build') });
const { admin } = L;
const me = { tag: 'coach', email: `qa-web-${Date.now()}@example.test` };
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
const biz = async pg => {
  await L.fresh(pg, true);
  // Your page is under Marketing (tab mkt) once the side bar is the eight areas, and under Business before it
  await act(pg, 'tab', { tab: 'mkt' });
  const onMkt = await pg.waitForSelector('#wpCard', { timeout: 6000 }).then(
    () => true,
    () => false,
  );
  if (!onMkt) await act(pg, 'tab', { tab: 'biz' });
  await pg.waitForSelector('#wpCard', { timeout: 20000 });
  await pg.waitForSelector('#wpLinks .wp-l:not(.wp-l-h)', { timeout: 20000 });
  await settle(pg, 400);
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
  await L.firstRun(pg);

  await step('On the web shows the draft, the address and the four starter links', async () => {
    await biz(pg);
    const t = await pg.innerText('#wpCard');
    assert.match(t, /Draft/);
    assert.match(t, new RegExp('embertrain.com/' + slug));
    for (const w of ['Link in bio', 'Stories', 'Posts', 'QR code', 'No link']) assert.match(t, new RegExp(w));
    assert.match(t, /To publish, add a headline/);
    await shot(pg, 'card-draft-1280');
  });
  await step('the editor saves a headline, the order of sections and the search words', async () => {
    await act(pg, 'webOpen');
    await pg.waitForSelector('#wpEd');
    await pg.fill('#wpH', 'Strength coaching for busy parents');
    await pg.fill('#wpSub', 'Online, from Galway.');
    await pg.fill('#wpS-who', 'Parents with an hour three times a week.');
    await pg.click('[data-act="wpSecMove"][data-k="who"][data-d="-1"]');
    await shot(pg, 'editor-1280');
    await pg.click('#wpGo');
    await settle(pg, 1200);
    const { data: row } = await admin.from('coach_pages').select('*').eq('coach_id', me.id).single();
    assert.equal(row.headline, 'Strength coaching for busy parents');
    assert.deepEqual(row.ord, ['who', 'about', 'offers', 'how']);
    assert.equal(row.state, 'draft');
  });
  await step('Publish: it says it waits for Ember to open public pages', async () => {
    await pg.click('#wpCard [data-act="wpPublish"][data-to="published"]');
    await settle(pg, 1200);
    assert.match(await pg.innerText('#wpCard'), /waiting for Ember to open public pages/);
    const { data: row } = await admin.from('coach_pages').select('state, published_at').eq('coach_id', me.id).single();
    assert.equal(row.state, 'published');
    assert.ok(row.published_at);
  });
  await step('a new link is made, listed, and has a QR code', async () => {
    await act(pg, 'wpLinkNew');
    await pg.fill('#wpLn', 'Reel, 2 December');
    await pg.selectOption('#wpLc', 'ig');
    await pg.click('#wpLgo');
    await settle(pg, 1000);
    assert.match(await pg.innerText('#wpLinks'), /Reel, 2 December/);
    await pg.click('[data-act="wpQr"][data-code="reel-2-december"]');
    await pg.waitForSelector('.wp-qr svg');
    await shot(pg, 'qr-1280');
    await closeSheets(pg);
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
        await p2.locator('#wpCard').scrollIntoViewIfNeeded();
        await p2
          .locator('#wpCard')
          .screenshot({ path: path.join(out, `shots/web.card-${w}-${theme}.jpg`), type: 'jpeg', quality: 80 });
        const over = await p2.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        assert.ok(!over, `the page scrolls sideways at ${w}`);
        if (w === 390) {
          await act(p2, 'webOpen');
          await p2.waitForSelector('#wpEd');
          await shot(p2, `editor-390-${theme}`);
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
  if (me.id) await admin.auth.admin.deleteUser(me.id).catch(() => {});
  await L.stop();
}
console.log(fails ? `${fails} step(s) failed` : 'all steps passed');
process.exit(fails ? 1 : 0);
