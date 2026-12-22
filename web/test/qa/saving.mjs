// Nothing entered is lost, and nothing is there twice: Ember on a bad connection, on two devices at once, closed
// half way and updated while it is open. Against a LOCAL Supabase only, on two throwaway accounts (a coach and a
// client of theirs), which are deleted at the end.
//   cd supabase && npm run start && cd ../web && npm run qa:saving [-- --no-build] [--port 8803] [--out dir]
//
// The connection is played three ways: 'off' (nothing gets there), 'deaf' (what is sent gets there and is done,
// and the answer is lost, which is what makes an app send twice) and 'on'.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { WEB, act, settle } from './boot.mjs';
import { celebrations, closeSheets, fillSure, local, until } from './local.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = arg('out', '');
if (out) fs.mkdirSync(out, { recursive: true });
const L = await local({ port: +arg('port', 8803), build: !process.argv.includes('--no-build') });
const { admin, env } = L;
const stamp = Date.now();
const who = {
  coach: { tag: 'coach', email: `qa-save-coach-${stamp}@example.test`, name: 'Coach Ann' },
  client: { tag: 'client', email: `qa-save-client-${stamp}@example.test`, name: 'Bee' },
};
const pages = [];
let failed = 0;
const step = async (name, run) => {
  const t0 = Date.now();
  try {
    await run();
    console.log('ok  ', name, `(${Math.round((Date.now() - t0) / 1000)}s)`);
  } catch (e) {
    failed++;
    console.log(
      'FAIL',
      name,
      '\n     ',
      String((e && e.stack) || e)
        .split('\n')
        .slice(0, 6)
        .join('\n      '),
    );
    for (const pg of pages) {
      net(pg, 'on');
      const t = await pg.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 300)).catch(() => '?');
      console.log('      ', pg.qaWho + ':', t);
      if (out) await pg.screenshot({ path: path.join(out, `fail-${failed}-${pg.qaWho}.png`) }).catch(() => {});
      await closeSheets(pg).catch(() => {});
    }
  }
};
/* back 'on', the browser says so, as it does when a phone finds its signal again */
const net = (pg, how) => {
  pg.net = how;
  if (how === 'on') pg.evaluate(() => window.dispatchEvent(new Event('online'))).catch(() => {});
};
async function person(p, o) {
  const pg = await L.signIn(p, o);
  pg.net = 'on';
  await pg.context().route(env.API_URL + '/**', async route => {
    const m = route.request().method();
    if (pg.net === 'off') return route.abort('internetdisconnected');
    if (pg.net === 'deaf' && m !== 'GET' && m !== 'OPTIONS' && m !== 'HEAD') {
      await route.fetch().catch(() => {});
      return route.abort('connectionreset').catch(() => {});
    }
    return route.fallback();
  });
  pages.push(pg);
  return pg;
}
/* the diary is on the screen: with nothing to be had from the account that is the copy kept on the device */
const open = pg =>
  pg.waitForFunction(() => !/Opening your diary/.test(document.querySelector('#main').innerText), null, {
    timeout: 30000,
  });
const reload = async pg => {
  await pg.reload();
  await open(pg);
  await celebrations(pg);
  await closeSheets(pg);
};
const row = async (uid, kind, id) =>
  ((await admin.from('user_docs').select('data').eq('user_id', uid).eq('kind', kind).eq('id', id)).data || [])[0]?.data;
const today = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
};
const day = async () => (await row(who.client.id, 'days', today())) || {};
const eaten = async () => ((await day()).e || []).length;
const msgs = async () => (await admin.from('coach_messages').select('*').eq('link_id', link.id).order('id')).data || [];
const said = async t => (await msgs()).filter(m => m.body === t).length;
const bar = pg => pg.evaluate(() => document.querySelector('#saveBar:not(.hide)')?.innerText || '');
const type = async (pg, t) => {
  await fillSure(pg, '#chT', t);
  await pg.click('[data-act="chatGo"]');
};
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAACgAAAAeCAIAAADRv8uKAAAAL0lEQVR4nO3NIQEAMAgAsPMapKK/JQgVcJitwKIr34V/sorFYrFYLBaLxWKxeGUAU0cBjK2Wr+4AAAAASUVORK5CYII=',
  'base64',
);
let link,
  ate = 0;
/* one thing eaten, by hand, the way a person with no usual foods yet would */
const eat = async pg => {
  await act(pg, 'quick', {});
  await pg.waitForSelector('#qaK');
  await pg.fill('#qaK', '200');
  await pg.fill('#qaN', 'Snack ' + ++ate);
  await pg.click('[data-act="quickGo"]');
  await settle(pg, 500);
  await celebrations(pg);
  await pg.evaluate(() => document.querySelectorAll('.scrim [data-act="close"]').forEach(b => b.click()));
  await settle(pg, 450);
};

try {
  for (const p of Object.values(who)) {
    const { data, error } = await admin.auth.admin.createUser({ email: p.email, email_confirm: true });
    if (error) throw error;
    p.id = data.user.id;
  }
  const all = { food: true, training: true, weight: true, recovery: true };
  const made = await admin
    .from('coach_links')
    .insert({
      coach_id: who.coach.id,
      client_id: who.client.id,
      code: 'SV' + String(stamp).slice(-6),
      status: 'active',
      coach_name: who.coach.name,
      client_name: who.client.name,
      share: all,
    })
    .select()
    .single();
  if (made.error) throw made.error;
  link = made.data;
  await admin.from('coach_assign').insert({ link_id: link.id });

  const b = await person(who.client);
  const b2 = await person(who.client, { width: 1280, height: 900 });

  /* ---------- the diary ---------- */
  await step('food logged while every answer is lost is saved once', async () => {
    net(b, 'deaf');
    await eat(b);
    await celebrations(b);
    await settle(b, 2500);
    net(b, 'on');
    await L.saved(b);
    assert.equal(await eaten(), 1);
  });

  await step(
    'food logged with no connection is still there after a reload, says it is waiting, and goes later',
    async () => {
      net(b, 'off');
      await eat(b);
      await celebrations(b);
      await until('the line saying so', async () => /kept on this device/i.test(await bar(b)), 15000);
      if (out) await b.screenshot({ path: path.join(out, 'waiting.png') });
      await b.click('#saveBar');
      await b.waitForSelector('#svdList');
      assert.match(await b.innerText('#svdList'), /Your diary/);
      if (out) await b.screenshot({ path: path.join(out, 'waiting-list.png') });
      await closeSheets(b);
      assert.equal(await eaten(), 1, 'not on the server yet');
      await reload(b); // the page itself loads; the account cannot be reached
      net(b, 'on');
      await L.saved(b);
      assert.equal(await eaten(), 2);
    },
  );

  await step('two devices log at the same time, one of them out of signal: both are kept', async () => {
    const before = await eaten();
    net(b, 'off');
    await eat(b);
    await celebrations(b);
    await eat(b2);
    await celebrations(b2);
    await L.saved(b2);
    await act(b2, 'water', { n: '1' });
    await L.saved(b2);
    net(b, 'on');
    await L.saved(b);
    await until('both on the server', async () => (await eaten()) === before + 2);
    const d = await day();
    assert.equal(new Set(d.e.map(x => x.id)).size, d.e.length, 'none twice');
    await reload(b2);
    await L.saved(b2);
    assert.equal(await eaten(), before + 2, 'the second device does not take one away');
  });

  await step('the profile changed on both devices keeps both changes', async () => {
    net(b, 'off');
    await act(b, 'fastStart');
    const was = await row(who.client.id, 'profile', '');
    await eat(b2);
    await L.saved(b2);
    net(b, 'on');
    await L.saved(b);
    const now = await row(who.client.id, 'profile', '');
    assert.ok(now.xp >= was.xp, 'points are not taken back');
  });

  /* ---------- a workout ---------- */
  await step(
    'a workout: sets ticked, reloaded with no connection, finished with the answer lost, saved once',
    async () => {
      await act(b, 'quickStart');
      await b.waitForSelector('#wkBody');
      await b.click('#wkBody [data-act="wkAdd"]');
      await b.waitForSelector('[data-act="pkPick"]');
      await b.click('[data-act="pkPick"] >> nth=0');
      await settle(b, 500);
      if (await b.locator('[data-act="pkDone"]').count()) await b.click('[data-act="pkDone"]');
      await b.waitForSelector('#wkBody [data-act="wkTick"]');
      if (await b.locator('#wkBody [data-f="w"]').count()) await b.fill('#wkBody [data-f="w"] >> nth=0', '40');
      await b.fill('#wkBody [data-f="r"] >> nth=0', '8');
      await b.click('#wkBody [data-act="wkTick"] >> nth=0');
      net(b, 'off');
      await reload(b);
      await act(b, 'wkResume');
      await b.waitForSelector('#wkBody');
      await settle(b, 600);
      // done, it is either ticked or folded to its line of what was lifted
      assert.match(await b.innerHTML('#wkBody'), /aria-pressed="true"|setrow on|40 kg|× ?8|1 set/);
      net(b, 'deaf');
      await act(b, 'wkFinishGo');
      await settle(b, 2500);
      await celebrations(b);
      await closeSheets(b);
      net(b, 'on');
      await L.saved(b);
      const { data } = await admin.from('user_docs').select('id').eq('user_id', who.client.id).eq('kind', 'sessions');
      assert.equal(data.length, 1);
    },
  );

  /* ---------- a history brought in from another app ---------- */
  const back = n => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  };
  const DAYS = 60;
  const food =
    'Date,Meal,Calories,Fat (g),Carbohydrates (g),Protein (g)\n' +
    Array.from({ length: DAYS }, (_, i) => `${back(i + 20)},Breakfast,${300 + i},10,40,20`).join('\n');
  const lifts =
    'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe\n' +
    [40, 35, 30]
      .map(
        n => `"Upper","${back(n)} 18:00:00","${back(n)} 19:00:00","","Bench Press (Barbell)",,"",0,"normal",100,5,,,`,
      )
      .join('\n');
  const bring = async (pg, name, body) => {
    await act(pg, 'importDiary');
    await pg.waitForSelector('#bhBody');
    await pg.setInputFiles('#fileDiary', { name, mimeType: 'text/csv', buffer: Buffer.from(body) });
    await pg.waitForSelector('#bhGo', { timeout: 15000 });
  };
  const brought = async () => {
    const { data } = await admin.from('user_docs').select('kind,id,data').eq('user_id', who.client.id);
    return {
      days: data.filter(x => x.kind === 'days' && (x.data.e || []).some(e => e.src === 'IM')),
      sess: data.filter(x => x.kind === 'sessions' && x.data.im),
    };
  };
  await step(
    'a history brought in with no connection does not hang, waits through a reload and arrives once',
    async () => {
      await bring(b, 'food.csv', food);
      net(b, 'off');
      await b.click('#bhGo');
      await b.waitForSelector('#bhDone', { timeout: 40000 });
      await celebrations(b);
      await closeSheets(b);
      await bring(b, 'workouts.csv', lifts);
      await b.click('#bhGo');
      await b.waitForSelector('#bhDone', { timeout: 40000 });
      await celebrations(b);
      await closeSheets(b);
      await reload(b);
      net(b, 'on');
      await until(
        'every day and session on the server',
        async () => {
          const x = await brought();
          return x.days.length === DAYS && x.sess.length === 3;
        },
        60000,
      );
      await L.saved(b);
      const x = await brought();
      assert.ok(
        x.days.every(d => d.data.e.filter(e => e.src === 'IM').length === 1),
        'each food once',
      );
    },
  );
  await step('the same history brought in on the other device adds nothing, and can be taken out there', async () => {
    await reload(b2);
    await bring(b2, 'food.csv', food);
    await b2.click('#bhGo');
    await b2.waitForSelector('#bhDone', { timeout: 60000 });
    await celebrations(b2);
    await closeSheets(b2);
    await L.saved(b2);
    let x = await brought();
    assert.equal(x.days.length, DAYS);
    assert.ok(
      x.days.every(d => d.data.e.filter(e => e.src === 'IM').length === 1),
      'each food still once',
    );
    await act(b2, 'diaryUnimport');
    await until('the food gone', async () => !(await brought()).days.length, 60000);
    await L.saved(b2);
    await reload(b);
    await L.saved(b);
    x = await brought();
    assert.equal(x.days.length, 0, 'the first device does not bring it back');
    assert.equal(x.sess.length, 3, 'the training stays');
  });

  /* ---------- messages ---------- */
  await step('a message whose answer is lost is there once', async () => {
    await act(b, 'chat', { id: 'me' });
    await b.waitForSelector('#chT');
    net(b, 'deaf');
    await type(b, 'Sent on the train');
    await until('it on the server', async () => (await said('Sent on the train')) > 0);
    await settle(b, 3000);
    net(b, 'on');
    await until('nothing waiting', () =>
      b.evaluate(() => !Object.keys(localStorage).some(k => k.startsWith('ember:send:'))),
    );
    await settle(b, 2500);
    assert.equal(await said('Sent on the train'), 1);
    assert.equal(await b.locator('#chBody .bub:has-text("Sent on the train")').count(), 1, 'one bubble');
  });

  await step('messages with no connection wait in order through a reload, and a half-written one is kept', async () => {
    net(b, 'off');
    await type(b, 'First of two');
    await type(b, 'Second of two');
    await b.waitForSelector('#chBody .bub:has-text("Second of two") .bub-w');
    await b.fill('#chT', 'Half a thou');
    await settle(b, 300);
    if (out) await b.screenshot({ path: path.join(out, 'chat-waiting.png') });
    await reload(b);
    await act(b, 'chat', { id: 'me' });
    await b.waitForSelector('#chT');
    assert.equal(await b.inputValue('#chT'), 'Half a thou');
    // opened with no signal, Ember still knows who the coach is: what is written now goes to them too
    await type(b, 'Third, opened offline');
    await b.waitForSelector('#chBody .bub:has-text("Third, opened offline") .bub-w');
    net(b, 'on');
    await until('both there', async () => (await said('First of two')) + (await said('Second of two')) === 2, 40000);
    await until('the third too', async () => (await said('Third, opened offline')) === 1, 20000);
    const order = (await msgs()).map(m => m.body);
    assert.ok(order.indexOf('First of two') < order.indexOf('Second of two'));
    await b.waitForFunction(() => !document.querySelector('#chBody .bub-w'), null, { timeout: 15000 });
    assert.equal(await b.locator('#chBody .bub:has-text("of two")').count(), 2);
  });

  await step('the line, the list and a waiting message fit every width, in light and dark', async () => {
    await closeSheets(b);
    net(b, 'off');
    await eat(b);
    await act(b, 'chat', { id: 'me' });
    await b.waitForSelector('#chT');
    await type(b, 'Will the gym on the long road out of town be open early on Saturday, or is it nine again?');
    await b.waitForSelector('#chBody .bub-w');
    await closeSheets(b);
    await until('the line', () => bar(b), 12000);
    const looks = {
      page: () => {},
      list: () => act(b, 'savedOpen', {}),
      chat: () => act(b, 'chat', { id: 'me' }),
    };
    for (const theme of ['light', 'dark']) {
      await b.emulateMedia({ colorScheme: theme });
      for (const w of [320, 390, 1280, 1440]) {
        await b.setViewportSize({ width: w, height: w < 500 ? 780 : 860 });
        for (const [k, go] of Object.entries(looks)) {
          await go();
          await settle(b, 450);
          if (out) await b.screenshot({ path: path.join(out, `look-${k}-${w}-${theme}.png`) });
          const wide = await b.evaluate(() =>
            [document.documentElement, ...document.querySelectorAll('#saveBar, #svdList, #chBody')]
              .filter(e => e.scrollWidth > e.clientWidth + 1)
              .map(e => e.id || e.tagName),
          );
          assert.deepEqual(wide, [], `${k} at ${w} ${theme} runs off the side`);
          const at = await b.evaluate(() => {
            const box = s => document.querySelector(s).getBoundingClientRect();
            return { line: box('#saveBar').top - box('header.top').bottom, gap: innerHeight - box('#main').bottom };
          });
          assert.ok(Math.abs(at.line) < 2, `the line is not under the header, ${k} at ${w} ${theme}: ${at.line}`);
          if (w > 500) assert.ok(at.gap < 2, `the page stops ${at.gap} px short at ${w} ${theme}`);
          await closeSheets(b);
        }
      }
    }
    await b.emulateMedia({ colorScheme: 'light' });
    await b.setViewportSize({ width: 390, height: 844 });
    net(b, 'on');
    await until('nothing waiting', async () => !(await bar(b)) || /Everything/.test(await bar(b)), 40000);
    await act(b, 'chat', { id: 'me' });
    await b.waitForSelector('#chT');
  });

  await step('Send pressed twice quickly sends once', async () => {
    await fillSure(b, '#chT', 'Pressed twice');
    await b.evaluate(() => {
      const go = document.querySelector('[data-act="chatGo"]');
      go.click();
      go.click();
    });
    await until('it there', async () => (await said('Pressed twice')) > 0);
    await settle(b, 1500);
    assert.equal(await said('Pressed twice'), 1);
  });

  await step('a photo in the conversation: every answer lost, one file and one message', async () => {
    await b.click('.md-add');
    await b.waitForSelector('#mdTray');
    await b.setInputFiles('#mdTray input[data-on="mdPhoto"]', { name: 'p.png', mimeType: 'image/png', buffer: PNG });
    await b.waitForSelector('#mdGo');
    net(b, 'deaf');
    await b.click('#mdGo');
    await until('the message there', async () => (await msgs()).some(m => m.media), 30000).catch(() => {});
    await settle(b, 1500);
    net(b, 'on');
    await until('the message there', async () => (await msgs()).some(m => m.media), 40000);
    await until(
      'nothing waiting',
      () => b.evaluate(() => !Object.keys(localStorage).some(k => k.startsWith('ember:send:'))),
      40000,
    );
    const withFile = (await msgs()).filter(m => m.media);
    assert.equal(withFile.length, 1);
    const p = withFile[0].media.path;
    const files = await admin.storage.from('chat-media').list(p.split('/').slice(0, -1).join('/'));
    assert.equal(files.data.length, 1, 'one file');
    await closeSheets(b);
  });

  await step('a message the server refuses is said to be, and the words come back', async () => {
    await admin.from('coach_links').update({ status: 'paused' }).eq('id', link.id);
    await act(b, 'chat', { id: 'me' });
    await b.waitForSelector('#chT');
    await type(b, 'While it is stopped');
    await until('the words back in the box', async () => (await b.inputValue('#chT')) === 'While it is stopped');
    assert.equal(await said('While it is stopped'), 0);
    await admin.from('coach_links').update({ status: 'active' }).eq('id', link.id);
    await b.fill('#chT', '');
    await closeSheets(b);
  });

  /* ---------- signing out ---------- */
  await step('signing out with something unsent asks first', async () => {
    net(b, 'off');
    await eat(b);
    await act(b, 'signOut');
    await b.waitForSelector('#soLeft', { timeout: 15000 });
    assert.match(await b.innerText('#soLeft'), /Your diary/);
    if (out) await b.screenshot({ path: path.join(out, 'sign-out.png') });
    await closeSheets(b);
    net(b, 'on');
    await L.saved(b);
  });

  /* ---------- a coach on two devices ---------- */
  const a = await person(who.coach, { width: 1280, height: 900 });
  await L.coachView(a);
  const a2 = await person(who.coach);
  await L.coachView(a2);
  const cid = 'u:' + who.client.id;
  const note = async (pg, t) => {
    await act(pg, 'coClient', { id: cid });
    await pg.waitForSelector('#ccBody');
    await act(pg, 'ccTab', { t: 'road' });
    if (!(await pg.locator('#chNote').count())) await act(pg, 'ccTab', { t: 'over' });
    await pg.waitForSelector('#chNote', { timeout: 8000 });
    await pg.fill('#chNote', t);
    await pg.click('[data-act="chNoteSave"]');
    await settle(pg, 300);
  };
  await step('a coach writes a note on two devices, one out of signal: both are kept', async () => {
    net(a, 'off');
    await note(a, 'From the laptop');
    await note(a2, 'From the phone');
    await L.saved(a2);
    net(a, 'on');
    await L.saved(a);
    const rec = await row(who.coach.id, 'cl', cid);
    assert.deepEqual(rec.notes.map(n => n.t).sort(), ['From the laptop', 'From the phone']);
  });

  await step('a coach replies with the answer lost, and it is there once', async () => {
    await act(a2, 'chat', { id: cid });
    await a2.waitForSelector('#chT');
    net(a2, 'deaf');
    await type(a2, 'Good session yesterday');
    await settle(a2, 4000);
    net(a2, 'on');
    await until(
      'nothing waiting',
      () => a2.evaluate(() => !Object.keys(localStorage).some(k => k.startsWith('ember:send:'))),
      40000,
    );
    assert.equal(await said('Good session yesterday'), 1);
    await closeSheets(a2);
  });

  /* a group chat, made by hand here: only the sending is this test's */
  await step('a group message with the answer lost is there once', async () => {
    const g = await admin
      .from('coach_groups')
      .insert({ coach_id: who.coach.id, name: 'January', kind: 'chat' })
      .select()
      .single();
    if (g.error) throw g.error;
    await reload(a);
    await act(a, 'tab', { tab: 'groups' });
    await act(a, 'grOpen', { id: g.data.id });
    await a.waitForSelector('#gcT', { timeout: 15000 });
    net(a, 'deaf');
    await fillSure(a, '#gcT', 'Morning everyone');
    await a.click('[data-act="gcSend"]');
    await settle(a, 4000);
    net(a, 'on');
    await until(
      'nothing waiting',
      () => a.evaluate(() => !Object.keys(localStorage).some(k => k.startsWith('ember:send:'))),
      40000,
    );
    const { data } = await admin
      .from('coach_group_posts')
      .select('id')
      .eq('group_id', g.data.id)
      .eq('body', 'Morning everyone');
    assert.equal(data.length, 1);
    await settle(a, 1500);
    assert.equal(await a.locator('#gcBody :text-is("Morning everyone")').count(), 1, 'and once on the screen');
  });

  await step('no page broke along the way', async () => {
    // what the test itself cut off is reported by the browser as a failed fetch, and is not a fault
    const bad = pages.flatMap(p => p.qaErrors.map(e => p.qaWho + ' ' + e)).filter(e => !/ERR_|Failed to fetch/.test(e));
    assert.deepEqual(bad, []);
  });

  /* ---------- an update while Ember is open ---------- */
  await step(
    'a new version arrives while Ember is open: the open page still loads its own files, and opens offline',
    async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-sw-'));
      fs.cpSync(path.join(WEB, 'dist-qa'), dir, { recursive: true });
      const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json' };
      const srv = http.createServer((q, r) => {
        const f = path.join(dir, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
        // as the live host does: a file that is not there is answered with the page
        const have = f.startsWith(dir) && fs.existsSync(f) ? f : path.join(dir, 'index.html');
        r.writeHead(200, { 'Content-Type': types[path.extname(have)] || 'application/octet-stream' });
        r.end(fs.readFileSync(have));
      });
      await new Promise(r => srv.listen(0, '127.0.0.1', r));
      const base = `http://127.0.0.1:${srv.address().port}/`;
      const cx = await L.br.newContext();
      try {
        const pg = await cx.newPage();
        await pg.goto(base);
        await pg.evaluate(async () => {
          await navigator.serviceWorker.register('./sw.js');
          await navigator.serviceWorker.ready;
        });
        await pg.waitForFunction(() => navigator.serviceWorker.controller);
        // the next version: every script has another name, and the old ones are gone from the server
        const old = fs.readdirSync(path.join(dir, 'assets')).filter(f => f.endsWith('.js'));
        let page = fs.readFileSync(path.join(dir, 'index.html'), 'utf8'),
          sw = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8');
        for (const f of old) {
          const now = f.replace(/\.js$/, 'x.js');
          fs.renameSync(path.join(dir, 'assets', f), path.join(dir, 'assets', now));
          page = page.replaceAll(f, now);
          sw = sw.replaceAll(f, now);
        }
        fs.writeFileSync(
          path.join(dir, 'index.html'),
          page.replace('</head>', '<meta name="next" content="1"></head>'),
        );
        fs.writeFileSync(path.join(dir, 'sw.js'), sw.replace(/ember-([0-9a-f]{10})/, 'ember-next000000'));
        await pg.evaluate(async () => {
          const changed = new Promise(r =>
            navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }),
          );
          await (await navigator.serviceWorker.getRegistration()).update();
          await changed;
        });
        const got = await pg.evaluate(
          async list => Promise.all(list.map(f => fetch('./assets/' + f).then(r => r.headers.get('content-type')))),
          old,
        );
        assert.ok(
          got.every(t => /javascript/.test(t)),
          'the version that is open still has its files: ' + got,
        );
        await cx.setOffline(true);
        await pg.reload();
        assert.match(await pg.content(), /name="next"/, 'offline it opens on the new version');
        assert.ok(await pg.evaluate(() => [...document.scripts].filter(s => s.src).length > 0));
        const fine = await pg.evaluate(() =>
          Promise.all([...document.scripts].filter(s => s.src).map(s => fetch(s.src).then(r => r.ok))),
        );
        assert.ok(fine.every(Boolean), 'with its own scripts');
      } finally {
        await cx.close();
        srv.close();
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );
} catch (e) {
  failed++;
  console.log('FAIL', e);
} finally {
  for (const p of Object.values(who)) if (p.id) await admin.auth.admin.deleteUser(p.id).catch(() => {});
  await L.stop();
}
console.log(failed ? `${failed} failed` : 'saving: all ok');
process.exit(failed ? 1 : 0);
