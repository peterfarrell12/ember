// Ember Call in two real browsers: a coach starts a call from the app and a lead joins from the page their
// booking gave them (call.html). Chrome's fake camera and microphone stand in for real ones, so the two really
// connect (WebRTC, on this machine). The database and the server function are a stand-in kept here in Node,
// which both pages reach (window.__callStand): open, the signals, the two yeses, leaving, the words and Keep.
// Then the end of the call for the coach: the words, Ember AI's notes on a press (a stand-in), and Keep.
//   node web/test/browser/call.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));
const PORT = 8811;
const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
for (let i = 0; i < 40; i++) {
  const up = await fetch(`http://127.0.0.1:${PORT}/call.html`).then(
    r => r.ok,
    () => false,
  );
  if (up) break;
  await new Promise(r => setTimeout(r, 250));
}
const BASE = `http://127.0.0.1:${PORT}/`;
const SHOTS = process.env.SHOTS;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const shot = async (pg, name) => SHOTS && pg.screenshot({ path: path.join(SHOTS, name + '.png') });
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
          .slice(0, 4)
          .join(' | '),
    ]);
  }
};

/* ---------- the database's side, kept here (the rules are tested for real in supabase/tests/ember-calls.sql) ---------- */
const KEY = 'k'.repeat(36);
const db = {
  room: null,
  sig: [],
  n: 0,
  kept: [],
  calls: [],
  words: true,
  at: new Date(Date.now() + 5 * 6e4).toISOString(),
};
const view = s => {
  const r = db.room;
  return {
    id: r.id,
    side: s,
    kind: 'sales',
    at: db.at,
    mins: 30,
    other: s === 'h' ? 'Sam' : 'Alex Coaching',
    me: s === 'h' ? '' : 'Sam',
    here: { h: Date.now() - r.seen.h < 20000, g: Date.now() - r.seen.g < 20000 },
    rec: { h: !!r.rec.h, g: !!r.rec.g },
    v: 'call-rec-1',
    ended: !!r.ended,
  };
};
const sideOf = a => (a.p_key ? (a.p_key === KEY ? 'g' : null) : 'h');
function rpc(name, a) {
  db.calls.push(name);
  if (name === 'ember_call_open') {
    const s = sideOf(a);
    if (!s) throw { code: 'not_found' };
    if (!db.room) db.room = { id: 'room-1', seen: { h: 0, g: 0 }, rec: {}, ended: false };
    if (s === 'h' && db.room.ended) db.room = { ...db.room, ended: false, rec: {} };
    db.room.seen[s] = Date.now();
    return view(s);
  }
  const s = sideOf(a);
  if (!db.room || !s) throw { code: 'not_found' };
  if (name === 'ember_call_take') {
    db.room.seen[s] = Date.now();
    return { ...view(s), sig: db.sig.filter(x => x.side !== s && x.id > a.p_after).slice(0, 200) };
  }
  if (name === 'ember_call_send') {
    db.room.seen[s] = Date.now();
    db.sig.push({ id: ++db.n, side: s, kind: a.p_kind, body: a.p_body });
    return db.n;
  }
  if (name === 'ember_call_consent') {
    db.room.rec[s] = !!a.p_yes && a.p_v === 'call-rec-1';
    return view(s);
  }
  if (name === 'ember_call_leave') {
    if (s === 'h') db.room.ended = true;
    db.sig.push({ id: ++db.n, side: s, kind: 'bye', body: {} });
    return null;
  }
  if (name === 'ember_call_keep') {
    if (!(db.room.rec.h && db.room.rec.g)) throw { code: 'no_consent' };
    db.kept.push({ words: a.p_words, title: a.p_title });
    return 'kept-1';
  }
  if (name === 'ember_call_words_list') return [];
  return null;
}

/* in each page: the stand reaches the Node side for the database; the words come back here, from the sound */
const stand = () => {
  window.__callStand = {
    rpc: async (n, a) => {
      const r = await window.__callRpc(n, a);
      if (r && r.__throw) throw r.__throw;
      return r;
    },
    fn: async body => {
      if (typeof FormData !== 'undefined' && body instanceof FormData) {
        const meta = JSON.parse(String(body.get('meta') || '[]'));
        window.__callSent = { parts: meta.length, sizes: meta.map((_, i) => (body.get('s' + i) || { size: 0 }).size) };
        return {
          segs: [
            { who: 'a', at: 1000, u: [{ start: 0.5, end: 2, transcript: 'Hi Sam, thanks for making the time.' }] },
            { who: 'b', at: 1000, u: [{ start: 3, end: 6, transcript: 'No problem, I want to get stronger.' }] },
          ],
        };
      }
      return window.__callRpc('fn', body);
    },
  };
};
const fnSide = body =>
  body.ask === 'state' ? { turn: false, words: db.words } : body.ask === 'ice' ? { ice: [] } : {};
const callRpc = async (n, a) => {
  if (n === 'fn') return fnSide(a);
  try {
    return rpc(n, a);
  } catch (e) {
    return { __throw: e };
  }
};

/* Ember AI's stand-in for the call's notes */
const aiStand = () => {
  const use = window.claude.use;
  window.claude.use = async n => {
    const cap = await use(n);
    if (n !== 'sample' || !cap) return cap;
    const json = cap.json;
    cap.json = async (input, o) => {
      if (!/words of a video call between/.test(input)) return json(input, o);
      window.__aiAsked = input;
      return {
        notes: ['Wants to get stronger'],
        coach: ['send a programme by Friday'],
        client: ['train three times'],
        message: 'Great to talk today, Sam.',
      };
    };
    return cap;
  };
};

const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
const errs = [];
const mk = async (width, colorScheme = 'light') => {
  const ctx = await browser.newContext({
    viewport: { width, height: 820 },
    colorScheme,
    deviceScaleFactor: SHOTS ? 2 : 1,
    permissions: ['camera', 'microphone'],
  });
  await ctx.exposeFunction('__callRpc', callRpc);
  await ctx.addInitScript(stand);
  return ctx;
};

/* the coach, in the app (device-only mode, so the stand is honoured) */
const cctx = await mk(1280);
for (const f of ['seed.js', 'mock.js']) await cctx.addInitScript({ path: proto + f });
await cctx.addInitScript(aiStand);
await cctx.addInitScript(() => localStorage.setItem('ember:device-only', '1'));
const coach = await cctx.newPage();
coach.setDefaultTimeout(15000);
coach.on('pageerror', e => errs.push('coach: ' + e));
await coach.goto(BASE + 'index.html#today');
await coach.waitForSelector('nav.tabs');

/* the lead, on the page their booking gave them, on a phone */
const lctx = await mk(390, 'dark');
const lead = await lctx.newPage();
lead.setDefaultTimeout(15000);
lead.on('pageerror', e => errs.push('lead: ' + e));

await step('the coach opens the call and sees the preview before joining', async () => {
  await coach.evaluate(at => {
    const b = document.createElement('button');
    b.id = 'tStart';
    b.dataset.act = 'callStart';
    b.dataset.k = 'sales';
    b.dataset.id = 'call-1';
    b.dataset.at = at;
    b.textContent = 'Start';
    b.style.cssText = 'position:fixed;left:8px;top:8px;z-index:10';
    document.body.appendChild(b);
  }, db.at);
  await coach.click('#tStart');
  await coach.waitForSelector('#callLayer #callPre');
  await coach.waitForSelector('#callJoin');
  assert.match(await coach.textContent('#callPre'), /Your call with Sam/);
  assert.ok(await coach.evaluate(() => document.body.classList.contains('in-call')));
  await shot(coach, 'coach-pre');
});

await step('a link with a wrong key does not open a call', async () => {
  await lead.goto(BASE + 'call.html?k=wrong');
  await lead.waitForSelector('#callErr');
  assert.match(await lead.textContent('#callErr'), /does not open a call/);
});

await step('the two join and are joined, camera to camera', async () => {
  await coach.click('#callJoin');
  await coach.waitForSelector('#callStage');
  assert.match(await coach.textContent('#callStatus'), /Waiting for Sam|Sam/);
  await lead.goto(BASE + 'call.html?k=' + KEY);
  await lead.waitForSelector('#callJoin');
  assert.match(await lead.textContent('#callPre'), /Alex Coaching/);
  await shot(lead, 'lead-pre');
  await lead.click('#callJoin');
  await coach.waitForSelector('#callStage.on', { timeout: 25000 });
  await lead.waitForSelector('#callStage.on', { timeout: 25000 });
  await coach.waitForFunction(() => {
    const v = document.querySelector('#callRemote');
    return v && v.srcObject && v.videoWidth > 0;
  });
  await lead.waitForFunction(() => {
    const v = document.querySelector('#callRemote');
    return v && v.srcObject && v.videoWidth > 0;
  });
  await shot(coach, 'coach-in');
  await shot(lead, 'lead-in');
});

await step('muting and the camera are buttons that say what they do', async () => {
  await lead.click('#callMic');
  assert.equal(await lead.getAttribute('#callMic', 'aria-pressed'), 'true');
  assert.equal(await lead.getAttribute('#callMic', 'aria-label'), 'Unmute');
  await lead.click('#callMic');
  assert.equal(await lead.getAttribute('#callMic', 'aria-pressed'), 'false');
});

await step('nothing is written down on one yes; with both, the coach records', async () => {
  await coach.click('#callWords');
  await coach.waitForSelector('#callRecPanel');
  await coach.click('#callRecYes');
  await coach.waitForFunction(() => /agree/i.test(document.querySelector('#callRecLine')?.textContent || ''));
  assert.equal(await coach.locator('#callRecPill').count(), 0);
  await lead.click('#callWords');
  await lead.waitForSelector('#callRecPanel');
  await lead.waitForFunction(() => /agreed/.test(document.querySelector('#callRecLine')?.textContent || ''));
  await shot(lead, 'lead-consent');
  await lead.click('#callRecYes');
  await coach.waitForSelector('#callRecPill', { timeout: 10000 });
  await lead.waitForSelector('#callRecPill', { timeout: 10000 });
  await coach.waitForTimeout(2500);
});

await step('the coach ends the call: the lead is told, and the words come back to the coach', async () => {
  await coach.click('#callLeave');
  await lead.waitForSelector('#callEnd', { timeout: 15000 });
  await shot(lead, 'lead-ended');
  await coach.waitForSelector('#callWordsText', { timeout: 15000 });
  const sent = await coach.evaluate(() => window.__callSent);
  assert.ok(sent && sent.parts >= 2, 'both sides recorded: ' + JSON.stringify(sent));
  assert.ok(
    sent.sizes.every(n => n > 0),
    'each piece has sound',
  );
  const words = await coach.textContent('#callWordsText');
  assert.match(words, /You.*Hi Sam/);
  assert.match(words, /Sam.*get stronger/);
  await shot(coach, 'coach-words');
});

await step('done without Keep keeps nothing, and closes the layer', async () => {
  assert.equal(await coach.isChecked('#callKeep'), false);
  await coach.click('#callDone');
  await coach.waitForSelector('#callLayer', { state: 'detached' });
  assert.equal(db.kept.length, 0);
  assert.ok(!(await coach.evaluate(() => document.body.classList.contains('in-call'))));
});

await step('a second call, both yeses, Keep ticked: the words are kept once', async () => {
  await coach.click('#tStart');
  await coach.click('#callJoin');
  await lead.goto(BASE + 'call.html?k=' + KEY);
  await lead.click('#callJoin');
  await coach.waitForSelector('#callStage.on', { timeout: 25000 });
  await coach.click('#callWords');
  await coach.click('#callRecYes');
  await lead.click('#callWords');
  await lead.click('#callRecYes');
  await coach.waitForSelector('#callRecPill', { timeout: 10000 });
  await coach.waitForTimeout(2000);
  await coach.click('#callLeave');
  await coach.waitForSelector('#callKeep');
  await coach.check('#callKeep');
  await coach.click('#callDone');
  await coach.waitForSelector('#callLayer', { state: 'detached' });
  assert.equal(db.kept.length, 1);
  assert.match(db.kept[0].words, /\[0:0\d\] You: Hi Sam/);
});

await step('a lead who leaves can join again; the coach is told they left', async () => {
  await coach.click('#tStart');
  await coach.click('#callJoin');
  await lead.goto(BASE + 'call.html?k=' + KEY);
  await lead.click('#callJoin');
  await coach.waitForSelector('#callStage.on', { timeout: 25000 });
  await lead.click('#callLeave');
  await lead.waitForSelector('#callBack');
  await coach.waitForFunction(() => /left/i.test(document.querySelector('#callStatus')?.textContent || ''), null, {
    timeout: 15000,
  });
  await lead.click('#callBack');
  await lead.click('#callJoin');
  await coach.waitForSelector('#callStage.on', { timeout: 25000 });
  await coach.click('#callLeave');
  await coach.waitForSelector('#callLayer #callEnd, #callLayer #callWordsEnd');
  await coach.click('#callLayer .call-btn.quiet, #callLayer #callDone');
});

await step('with no key for the words the screen says so and offers no yes', async () => {
  db.room.ended = false; // the coach has the room open again
  db.words = false;
  await lead.goto(BASE + 'call.html?k=' + KEY);
  await lead.click('#callJoin');
  await lead.click('#callWords');
  assert.equal(await lead.locator('#callRecYes').count(), 0);
  assert.match(await lead.textContent('#callRecLine'), /not open/i);
  await lead.click('#callLeave');
});

await step('at 320 wide the call bar fits without scrolling sideways', async () => {
  db.room.ended = false; // the coach has the room open again
  await lead.setViewportSize({ width: 320, height: 640 });
  await lead.goto(BASE + 'call.html?k=' + KEY);
  await lead.click('#callJoin');
  await lead.waitForSelector('#callStage');
  const over = await lead.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(over <= 0, 'scrolls sideways by ' + over);
  const box = await lead.locator('.call-bar').boundingBox();
  assert.ok(box && box.x >= 0 && box.x + box.width <= 320);
  await shot(lead, 'lead-320');
});

await step('a client call: Ember AI reads the words only on a press, and its draft is marked', async () => {
  db.room.ended = false;
  db.words = true;
  await coach.evaluate(() => {
    const b = document.getElementById('tStart');
    b.dataset.k = 'client';
  });
  await coach.click('#tStart');
  await coach.click('#callJoin');
  await lead.goto(BASE + 'call.html?k=' + KEY);
  await lead.click('#callJoin');
  await coach.waitForSelector('#callStage.on', { timeout: 25000 });
  await coach.click('#callWords');
  await coach.click('#callRecYes');
  await lead.click('#callWords');
  await lead.click('#callRecYes');
  await coach.waitForSelector('#callRecPill', { timeout: 10000 });
  await coach.waitForTimeout(1500);
  await coach.click('#callLeave');
  await coach.waitForSelector('#callWordsText', { timeout: 15000 });
  assert.equal(await coach.evaluate(() => window.__aiAsked || ''), '');
  await coach.click('#callAi');
  await coach.waitForSelector('#callAiOut');
  assert.match(await coach.textContent('#callAiOut'), /Drafted by Ember AI · not sent/);
  assert.match(await coach.textContent('#callAiOut'), /send a programme by Friday/);
  assert.match(await coach.evaluate(() => window.__aiAsked), /Hi Sam, thanks for making the time/);
  await shot(coach, 'coach-ai');
  await coach.click('#callDone');
  await coach.waitForSelector('#callLayer', { state: 'detached' });
  assert.equal(db.kept.length, 1, 'nothing more was kept');
});

await step("the lead's own call page offers Join only near the time, and only with no outside link", async () => {
  const page = await lctx.newPage();
  const at = db.at;
  await page.addInitScript(a => {
    window.__leadStand = async n =>
      n === 'sales_pub_call' ? { n: 'Intro call', at: a, mins: 30, coach: 'Alex Coaching', first: 'Sam' } : null;
  }, at);
  await page.goto(BASE + 'lead.html?c=' + KEY);
  await page.waitForSelector('#ldCall');
  assert.equal(await page.getAttribute('#ldJoin', 'href'), './call.html?k=' + KEY);
  await page.close();
  const far = await lctx.newPage();
  await far.addInitScript(() => {
    window.__leadStand = async n =>
      n === 'sales_pub_call'
        ? { n: 'Intro call', at: new Date(Date.now() + 864e5).toISOString(), mins: 30, coach: 'Alex', first: 'Sam' }
        : null;
  });
  await far.goto(BASE + 'lead.html?c=' + KEY);
  await far.waitForSelector('#ldCall');
  assert.equal(await far.locator('#ldJoin').count(), 0);
  await far.close();
});

await step('no page errors', async () => {
  assert.deepEqual(errs, []);
});

await browser.close();
server.kill();
for (const [s, n] of results) console.log(s + ' ' + n);
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - bad} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
