// Building a programme or a workout by talking to Ember AI, in a real browser: the box on the Library, Ember AI
// beside the builder (changes marked, Undo, an exercise that is not in the library left out, a reply that
// fails), the phone's bar at the foot, a programme for one client, and a person's own on the Train tab.
// Ember AI is a stand-in here.
//   node web/test/browser/progtalk.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');

/* the Library with everything in it: from Programmes in the side bar on a computer, from More on a phone
   (the device-only frame still has a Library tab) */
const toLibrary = async pg => {
  if (await pg.locator('nav.tabs [data-tab="library"]').count()) return pg.click('nav.tabs [data-tab="library"]');
  if (await pg.locator('nav.tabs [data-tab="more"]').count()) {
    await pg.click('nav.tabs [data-tab="more"]');
    return pg.click('#dhShort [data-tab="library"]');
  }
  await pg.click('nav.tabs [data-tour="nav.ltrain"]');
  await pg.click('#lbRail [data-act="lbShelf"][data-s=""]');
};
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8798'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8798/index.html#today';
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

/* the stand-in for Ember AI: a first draft from the library's own exercises, and a change read from the words */
const standIn = () => {
  const use = window.claude.use;
  window.claude.use = async n => {
    const cap = await use(n);
    if (n !== 'sample' || !cap) return cap;
    const json = cap.json;
    cap.json = async (input, o) => {
      if (!/^You are Ember AI, helping /.test(input)) return json(input, o);
      window.__ptPrompts = (window.__ptPrompts || []).concat([input]);
      await new Promise(r => setTimeout(r, 150));
      const ask = (/What they ask now: (.*)/.exec(input) || [])[1] || '',
        now = /The (?:programme|workout) now, as JSON: (.*)\nCatalog:/s.exec(input),
        it = (ex, sets, reps, rest, x = {}) => ({ ex, sets, reps, rest, ...x });
      if (/garbage/.test(ask)) return { hello: 'there' };
      if (/not sure/.test(ask)) return { q: 'How many days a week can they train?' };
      if (!now) {
        if (/training workout/.test(input))
          return {
            say: 'One session of about 30 minutes.',
            name: 'Hotel room session',
            about: 'Bodyweight, no kit',
            weeks: 0,
            days: [
              { name: 'Session', focus: 'Full body', items: [it('pushup', 3, '10-12', 45), it('plank', 3, '30s', 30)] },
            ],
          };
        return {
          say: 'A first draft: two upper and two lower days. I assumed about 45 minutes. This is general guidance, not a diagnosis.',
          name: 'Upper and lower, dumbbells',
          about: 'Four days, two upper and two lower',
          weeks: 8,
          days: [
            {
              name: 'Upper A',
              focus: 'Push first',
              items: [it('dbbench', 4, '6-8', 120), it('dbrow', 4, '8-10', 90), it('dbcurl', 3, '10-12', 60)],
            },
            {
              name: 'Lower A',
              focus: 'Legs',
              items: [it('goblet', 3, '8-10', 90), it('dbrdl', 3, '8-10', 90), it('plank', 3, '30s', 45)],
            },
            { name: 'Upper B', focus: 'Pull first', items: [it('dbrow', 4, '8-10', 90), it('incline', 3, '8-10', 90)] },
            {
              name: 'Lower B',
              focus: 'Single leg',
              items: [it('split', 3, '8 a side', 90), it('deadbug', 3, '10', 45)],
            },
          ],
        };
      }
      const p = JSON.parse(now[1]);
      let say = 'Done.';
      if (/knee/.test(ask)) {
        const d = p.days.find(x => x.name === 'Lower A');
        d.items[0] = it('dbhipthr', 3, '8-10', 90);
        d.items.push(it('glutebr', 3, '10-12', 60));
        say = 'Two changes on Lower A. This is general guidance, not a diagnosis.';
      }
      if (/unicorn/.test(ask))
        p.days[0].items.push({ ex: 'zzz', name: 'Unicorn press', sets: 3, reps: '10', rest: 60 });
      if (/3 days|three days/i.test(ask)) p.days.pop();
      if (/shorter/i.test(ask)) p.days.forEach(d => d.items.length > 1 && d.items.pop());
      if (/supersets/i.test(ask)) p.days.forEach(d => d.items.length > 1 && (d.items[0].ss = 1));
      if (/lighter week/i.test(ask)) p.rule = { deload: 4 };
      return { say, ...p };
    };
    return cap;
  };
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
/* a person with a diary, past the first run; a coach is switched to the coach view with its sample clients */
const open = async (width, height = 900, { coach = true, guided = true, colorScheme = 'light' } = {}) => {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript(standIn);
  await ctx.addInitScript(g => {
    localStorage.setItem('ember:device-only', '1');
    if (g) localStorage.setItem('ember:guided', '1');
    window.__libStand = { items: [], sends: [] };
  }, guided);
  const pg = await ctx.newPage();
  pg.setDefaultTimeout(10000);
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP);
  if (guided) {
    await pg.waitForSelector('#hcCard');
    await pg.fill('#hcD', '12');
    await pg.fill('#hcM', '6');
    await pg.fill('#hcY', '1990');
    await pg.click('#hcCard .btn');
  }
  await pg.waitForSelector('.tabs [data-tab="today"], .sb-i');
  if (coach) {
    await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
    await pg.click('[data-act="modeGo"][data-m="coach"]');
    await pg.waitForTimeout(600);
    if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
    await pg.waitForSelector('#dhHead, #main');
    await pg.waitForTimeout(2600);
  } else await pg.waitForTimeout(800);
  return pg;
};
const shot = async (pg, name, full = false) => {
  if (!process.env.SHOTS) return;
  await pg.waitForTimeout(450); // let a sheet finish sliding in
  await pg.mouse.move(0, 0); // and no row underlined by the pointer
  await pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: full });
};
const fits = pg =>
  pg.evaluate(() => {
    const m = document.querySelector('#main');
    return m.scrollWidth <= m.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
  });
const libTab = pg => toLibrary(pg);
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ');
const prompts = pg => pg.evaluate(() => window.__ptPrompts || []);
/* ask in the builder and wait for the reply */
const say = async (pg, words) => {
  const n = await pg.locator('.pt-ai:not(.busy), .pt-dl').count();
  await pg.fill('#ptIn', words);
  await pg.press('#ptIn', 'Enter');
  await pg.waitForFunction(() => !document.querySelector('.pt-ai.busy, .pt-dl .spinner'));
  await pg.waitForTimeout(150);
  return n;
};
/* Ember AI asks before its first use */
const allow = async pg => {
  await pg.waitForSelector('[data-act="aiYes"]', { timeout: 5000 });
  await pg.click('[data-act="aiYes"]');
};
/* whether the programme Ember AI drafted has been kept in the store the tests stand on */
const count = async (pg, n) =>
  assert.equal(
    await pg.evaluate(
      () => ((localStorage.getItem('mockdb') || '').match(/"n":"Upper and lower, dumbbells"/g) || []).length,
    ),
    n,
    'programmes saved',
  );
const rows = pg => pg.$$eval('.lb-row:not(.lb-rh) .lb-rn .ell', els => els.map(e => e.textContent.trim()));

try {
  const pg = await open(1440, 1000);

  await step('the Library opens with one box for Ember AI, and New is a line under it', async () => {
    await libTab(pg);
    await pg.waitForSelector('#ptAsk');
    assert.match(
      await text(pg, '#ptAsk'),
      /Make something with Ember AI.*nothing reaches a client until you assign it/,
    );
    assert.match(
      await text(pg, '.pt-hand'),
      /Blank programme.*Lay out by body part.*Ember's starters.*Everything else/,
    );
    assert.equal(await pg.locator('#lbNewB').count(), 1);
    assert.equal(await pg.locator('.btn#lbNewB').count(), 0, 'the header has no New button of its own');
    await pg.click('#lbNewB');
    await pg.waitForSelector('#lbNewS');
    const menu = await text(pg, '#lbNewS');
    assert.doesNotMatch(menu, /A programme with Ember AI/);
    assert.match(menu, /A programme, written out.*A workout/);
    await pg.locator('.sheet [data-act="close"]').last().click();
    assert.ok(await fits(pg));
    await pg.click('[data-act="ptEg"] >> nth=0');
    assert.match(await pg.inputValue('#ptAskT'), /4 days, upper and lower/);
    await pg.fill(
      '#ptAskT',
      'A 4-day upper and lower programme for a beginner, dumbbells and a bench only. She has a sore knee.',
    );
    await shot(pg, '1440-library-ask');
  });

  await step(
    'what was asked for opens in the builder, drafted, with Ember AI beside it and nothing saved',
    async () => {
      await pg.click('#ptAsk .pt-go');
      await allow(pg);
      await pg.waitForSelector('#lbBuild #ptPanel');
      await pg.waitForFunction(
        () => !document.querySelector('.pt-ai.busy') && document.querySelectorAll('.lb-bday').length === 4,
      );
      assert.match(await text(pg, '#ptPill'), /Drafted by Ember AI · not saved/);
      assert.equal(await pg.inputValue('.lb-name'), 'Upper and lower, dumbbells');
      assert.deepEqual((await rows(pg)).slice(0, 4), [
        'Dumbbell bench press',
        'One-arm dumbbell row',
        'Dumbbell curl',
        'Goblet squat',
      ]);
      const talk = await text(pg, '#ptBody');
      assert.match(talk, /A 4-day upper and lower programme.*A first draft.*not a diagnosis/);
      assert.match(talk, /Undo the draft/);
      assert.doesNotMatch(talk, /Show before/);
      assert.equal(await pg.locator('.lb-row.pt-chg').count(), 0, 'a first draft has nothing marked');
      assert.match(
        await text(pg, '.pt-note'),
        /only from the exercises in the library.*not a diagnosis or a rehab plan/,
      );
      const [first] = await prompts(pg);
      assert.match(first, /helping a fitness coach build a training programme to give to clients/);
      assert.match(first, /Write the programme they ask for/);
      assert.ok(first.split('\n').length > 600, 'the first draft is sent with the whole exercise list');
      assert.doesNotMatch(first, /Aoife|Sample|kcal/, 'nothing about a client goes with it');
      await count(pg, 0);
      await shot(pg, '1440-first-draft');
    },
  );

  await step('a change is made in the programme, said line by line from what really changed, and marked', async () => {
    await say(pg, 'The lower days look hard on the knee, swap the goblet squat and add a glute bridge');
    const talk = await text(pg, '#ptBody');
    assert.match(talk, /Goblet squat is now Dumbbell hip thrust on Lower A/);
    assert.match(talk, /Glute bridge added to Lower A/);
    assert.match(talk, /Undo these.*Show before/);
    assert.equal(await pg.locator('.lb-row.pt-chg').count(), 2);
    assert.match(await text(pg, '.lb-row.pt-chg >> nth=0'), /Dumbbell hip thrust.*Changed/);
    const all = await prompts(pg),
      change = all[all.length - 1];
    assert.match(change, /Keep every day and every exercise they did not ask to change exactly as it is/);
    assert.match(change, /The conversation so far:\nCoach: A 4-day upper and lower programme/);
    assert.ok(change.length < all[0].length / 2, 'a change goes with only the exercises that could fit it');
    assert.doesNotMatch(change, /\(legs, barbell\)/, 'no kit the programme does not use');
    assert.ok(await fits(pg));
    await shot(pg, '1440-change');
    await pg.click('[data-act="ptBefore"]');
    await pg.waitForSelector('.sheet .pt-day');
    assert.match(await text(pg, '.sheet'), /Before this change.*Goblet squat/);
    await pg.locator('.sheet [data-act="close"]').last().click();
  });

  await step('Undo puts the programme back as it was', async () => {
    await pg.click('[data-act="ptUndo"]');
    await pg.waitForFunction(() => !document.querySelector('.lb-row.pt-chg'));
    assert.ok((await rows(pg)).includes('Goblet squat'));
    assert.ok(!(await rows(pg)).includes('Glute bridge'));
    assert.match(await text(pg, '#ptBody'), /Undone\./);
    assert.equal(await pg.locator('[data-act="ptBefore"]').count(), 0);
  });

  await step(
    'an exercise that is not in the library is left out and said, and a useless reply changes nothing',
    async () => {
      await say(pg, 'add a unicorn press to the first day');
      assert.match(
        await text(pg, '#ptBody'),
        /Nothing in it changed.*Left out, because it is not in your library: Unicorn press/,
      );
      assert.ok(!(await rows(pg)).includes('Unicorn press'));
      const was = await rows(pg);
      await say(pg, 'garbage');
      assert.equal(await pg.locator('.pt-ai.err').count(), 1);
      assert.deepEqual(await rows(pg), was);
      assert.equal(await pg.locator('[data-act="ptAgain"]').count(), 1);
      await say(pg, 'not sure what I want');
      assert.match(await text(pg, '.pt-ai >> nth=-1'), /How many days a week can they train\?/);
      assert.deepEqual(await rows(pg), was);
    },
  );

  await step('the builder still works by hand beside it, and a one-tap suggestion is sent as words', async () => {
    await pg.click('#ptSeg [data-v="x"]');
    await pg.waitForSelector('.lb-panel');
    const n = (await rows(pg)).length;
    await pg.click('.lb-x [data-act="lbAddX"] >> nth=0');
    assert.equal((await rows(pg)).length, n + 1);
    await pg.click('#ptSeg [data-v="ai"]');
    assert.match(await text(pg, '#ptBody'), /A first draft/, 'the conversation is still there');
    await pg.click('.pt-hints [data-act="ptHint"]:has-text("Make it 3 days")');
    await pg.waitForFunction(
      () => !document.querySelector('.pt-ai.busy') && document.querySelectorAll('.lb-bday').length === 3,
    );
    assert.match(await text(pg, '.pt-ai >> nth=-1'), /Lower B removed/);
    const all = await prompts(pg);
    assert.match(
      all[all.length - 1],
      /"ex":"dbbench"/,
      'Ember AI is told the programme as it stands, with what was added by hand',
    );
  });

  await step('saving keeps it as a programme of the coach, with Assign on its page', async () => {
    await pg.click('#lbEdSave');
    await pg.waitForSelector('#lbBuild', { state: 'detached' });
    assert.match(await pg.innerText('#main'), /Upper and lower, dumbbells/);
    assert.equal(await pg.locator('#ptPill').count(), 0);
    await count(pg, 1);
  });

  await step('a saved programme can be opened and changed by asking', async () => {
    await pg.click('[data-act="lbEdit"]');
    await pg.waitForSelector('#lbBuild #ptSeg');
    assert.equal(await pg.locator('#ptPill').count(), 0, 'a saved programme is not a draft');
    await pg.click('#ptSeg [data-v="ai"]');
    assert.match(await text(pg, '.pt-empty'), /Ask for a change to this programme/);
    await say(pg, 'pair into supersets');
    assert.match(await text(pg, '.pt-ai >> nth=-1'), /1 exercise on Upper A now runs into the next/);
    assert.ok((await pg.locator('.lb-row.ss').count()) >= 2);
    await say(pg, 'Every fourth week should be a lighter week');
    assert.match(await text(pg, '.pt-ai >> nth=-1'), /A lighter week every 4 weeks, at about 60%/);
    assert.equal(
      await pg.locator('#ruleCard [aria-pressed="true"], #ruleCard [aria-selected="true"]').last().innerText(),
      'Every 4th',
      'and the Progression card shows it',
    );
    await shot(pg, '1440-lighter-week');
    // with an account the change saved as it came; the way out is Done (the back link)
    await pg.click('[data-act="lbEdDone"] >> nth=0');
    await pg.waitForSelector('#lbBuild', { state: 'detached' });
  });

  await step('the Workouts shelf has its own box, and a workout is one session', async () => {
    await libTab(pg);
    await pg.click('[data-act="lbShelf"][data-s="wos"]');
    await pg.waitForSelector('#ptAsk');
    assert.match(await text(pg, '#ptAsk'), /Describe a workout.*Blank workout/);
    await pg.fill('#ptAskT', 'A 30 minute hotel room session with no kit');
    await pg.press('#ptAskT', 'Enter');
    await pg.waitForFunction(
      () => !document.querySelector('.pt-ai.busy') && document.querySelectorAll('.lb-row .lb-rn').length === 2,
    );
    assert.equal(await pg.locator('.lb-bday').count(), 1);
    assert.match(await pg.innerText('#lbEdSave'), /Save workout/);
    const all = await prompts(pg);
    assert.match(all[all.length - 1], /training workout to give to clients.*exactly one day/s);
    await pg.click('#lbEdSave');
    await pg.waitForSelector('#lbBuild', { state: 'detached' });
    assert.match(await pg.innerText('#main'), /Hotel room session/);
  });

  await step('the Programmes shelf says "Describe a programme", and a kind said in the words is heard', async () => {
    await libTab(pg);
    await pg.click('[data-act="lbShelf"][data-s="progs"]');
    await pg.waitForSelector('#ptAsk');
    assert.match(await text(pg, '#ptAsk'), /Describe a programme/);
    await libTab(pg);
    await pg.fill('#ptAskT', 'a quick workout for a hotel room');
    await pg.click('#ptAsk .pt-go');
    await pg.waitForFunction(
      () => !document.querySelector('.pt-ai.busy') && document.querySelectorAll('.lb-row .lb-rn').length === 2,
    );
    assert.match(await pg.innerText('#lbEdSave'), /Save workout/);
    await pg.click('[data-act="lbEdCancel"]');
  });

  await step("from a client: the words start from the coach's own note, and saving offers to assign it", async () => {
    await pg.click('.sb-i[data-tab="clients"]');
    await pg.click('[data-act="coClient"][data-id="s0"] >> nth=0');
    await pg.click('.ctabs button:has-text("Training"), .cp-nav button:has-text("Training")');
    await pg.waitForSelector('#trBuild [data-act="ptClient"]');
    await pg.click('#trBuild [data-act="ptClient"]');
    await pg.waitForSelector('.sheet #ptAskT');
    assert.match(
      (await pg.locator('.sheet').last().innerText()).replace(/\s+/g, ' '),
      /Only these words go to Ember AI, nothing from .* diary/,
    );
    await pg.fill('.sheet #ptAskT', 'A programme. 4 sessions a week, dumbbells only.');
    await pg.click('.sheet [data-act="ptAsk"]');
    await pg.waitForFunction(
      () => !document.querySelector('.pt-ai.busy') && document.querySelectorAll('.lb-bday').length === 4,
    );
    await pg.click('#lbEdSave');
    await pg.waitForSelector('.toast [data-act="ptGive"]');
    assert.match(await text(pg, '.toast:has([data-act="ptGive"])'), /Programme saved\..*Assign to/);
  });

  for (const w of [1280]) {
    const p2 = await open(w, 800);
    await step(`at ${w} wide the box and the builder with Ember AI fit`, async () => {
      await libTab(p2);
      await p2.waitForSelector('#ptAsk');
      assert.ok(await fits(p2));
      await p2.fill('#ptAskT', 'Four days, upper and lower, dumbbells');
      await p2.press('#ptAskT', 'Enter');
      await allow(p2);
      await p2.waitForFunction(
        () => !document.querySelector('.pt-ai.busy') && document.querySelectorAll('.lb-bday').length === 4,
      );
      await say(p2, 'easier on the knee please');
      assert.ok(await fits(p2));
      await shot(p2, `${w}-change`);
    });
    await p2.context().close();
  }

  for (const [w, scheme] of [
    [390, 'light'],
    [320, 'dark'],
  ]) {
    const ph = await open(w, 780, { colorScheme: scheme });
    await step(`a coach on a phone, ${w} wide, ${scheme}: the box, then a bar at the foot of the builder`, async () => {
      await libTab(ph);
      await ph.waitForSelector('#ptAsk');
      assert.ok(await fits(ph));
      await shot(ph, `${w}-${scheme}-library`);
      await ph.fill('#ptAskT', 'Four days, upper and lower, dumbbells');
      await ph.click('#ptAsk .pt-go');
      await allow(ph);
      await ph.waitForSelector('#ptDock');
      await ph.waitForFunction(
        () => !document.querySelector('.pt-dl .spinner') && document.querySelectorAll('.lb-bday').length === 4,
      );
      assert.equal(await ph.locator('#ptPanel').count(), 0);
      assert.match(await text(ph, '.pt-dl'), /A first draft, not saved\..*Undo/);
      await say(ph, 'easier on the knee please');
      assert.match(await text(ph, '.pt-dl'), /2 changes, marked below\..*Undo/);
      assert.equal(await ph.locator('.lb-row.pt-chg').count(), 2);
      assert.ok(await fits(ph));
      const dock = await ph.locator('#ptDock').boundingBox(),
        bar = await ph.locator('nav.tabs').boundingBox();
      assert.ok(dock.y + dock.height <= (bar ? bar.y : 780) + 1, 'the bar sits above the tab bar');
      await shot(ph, `${w}-${scheme}-builder`);
      await ph.click('[data-act="ptOpen"]');
      await ph.waitForSelector('#ptConv');
      assert.match(await text(ph, '#ptConv'), /Dumbbell hip thrust.*Glute bridge added to Lower A/);
      await shot(ph, `${w}-${scheme}-conversation`);
      await ph.click('#ptConv [data-act="ptUndo"]');
      await ph.waitForFunction(() => !document.querySelector('.lb-row.pt-chg'));
      assert.match(await text(ph, '.pt-dl'), /Undone\./);
      // the whole conversation has its own box: asking from it closes the sheet and the change shows in the builder
      await ph.click('[data-act="ptOpen"]');
      await ph.waitForSelector('#ptInS');
      await ph.fill('#ptInS', 'easier on the knee please');
      await ph.click('.pt-sf .pt-go');
      await ph.waitForFunction(() => !document.querySelector('#ptConv'));
      await ph.waitForFunction(() => document.querySelectorAll('.lb-row.pt-chg').length === 2);
      assert.match(await text(ph, '.pt-dl'), /2 changes, marked below/);
    });
    await ph.context().close();
  }

  for (const [w, scheme] of [
    [390, 'light'],
    [320, 'dark'],
  ]) {
    const me = await open(w, 780, { coach: false, colorScheme: scheme });
    await step(`a person's own programme on Train, ${w} wide, ${scheme}: described, changed, started`, async () => {
      await me.click('.tabs [data-tab="train"]');
      await me.click('[data-act="progs"] >> nth=0');
      await me.click('.sheet [data-act="progAI"]');
      await me.waitForSelector('#pmBody');
      assert.match(await text(me, '#pmBody'), /Say what you are after/);
      assert.equal(await me.locator('#aiGoal').count(), 0, 'the six drop-downs are gone');
      await shot(me, `${w}-${scheme}-me-start`);
      await me.fill('#ptIn', 'Four days a week at home with dumbbells');
      await me.press('#ptIn', 'Enter');
      await allow(me);
      await me.waitForFunction(() => document.querySelectorAll('#pmBody .pt-day').length === 4);
      assert.match(await text(me, '#pmBody'), /Upper and lower, dumbbells.*Drafted by Ember AI · not saved/);
      const all = await prompts(me);
      assert.match(all[0], /helping a person build their own training programme/);
      await me.fill('#ptIn', 'make it three days');
      await me.press('#ptIn', 'Enter');
      await me.waitForFunction(() => document.querySelectorAll('#pmBody .pt-day').length === 3);
      assert.match(await text(me, '#pmBody'), /Lower B removed.*Undo this/);
      assert.equal(
        await me.evaluate(() => {
          const s = document.querySelector('.sheet');
          return s.scrollWidth <= s.clientWidth + 1;
        }),
        true,
      );
      await shot(me, `${w}-${scheme}-me-draft`);
      await me.click('#pmStart');
      await me.waitForSelector('#pmBody', { state: 'detached' });
      assert.match(await me.innerText('#main'), /Upper A/);
    });
    await me.context().close();
  }

  const old = await open(1280, 800, { guided: false });
  await step('the device-only mode keeps the New menu and the form', async () => {
    await libTab(old);
    await old.waitForSelector('#lbNewB');
    assert.equal(await old.locator('#ptAsk').count(), 0);
    await old.click('#lbNewB');
    assert.match(await text(old, '#lbNewS'), /A programme with Ember AI/);
    await old.click('[data-act="lbNewGo"][data-a="progAI"]');
    await old.waitForSelector('#aiGoal');
  });
  await old.context().close();

  await step('nothing threw', async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
}

for (const [s, n] of results) console.log(s, n);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
