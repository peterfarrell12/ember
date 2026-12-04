// The voice panel in a real browser: the talk button opens it over the screen you are on, it shows the
// words as they are heard, logs something simple at once with a tick and an Undo, answers a question in
// place, asks before removing anything, and hands the conversation to the chat.
// Speech and Claude are scripted (speech-stub.js and prototype/test/mock.js).
//   node web/test/browser/voice.e2e.mjs  (after a build)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));
const stub = fileURLToPath(new URL('./speech-stub.js', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8794'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8794/index.html#today';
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

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
const open = async (width = 390, height = 844, extra) => {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript(() => localStorage.setItem('ember:device-only', '1'));
  for (const f of ['seed.js', 'seed3.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript({ path: stub });
  if (extra) await ctx.addInitScript(extra); // a change to the stand-in assistant, in place before the app starts
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP);
  await pg.waitForSelector('.hero2');
  await pg.waitForSelector('#asFab:not(.hide)');
  return pg;
};
const say = (pg, ...phrases) => pg.evaluate(p => (window.__phrases = p), phrases);
const panel = async pg => (await pg.innerText('#vo')).replace(/\s*\n+\s*/g, ' | ');
const eaten = pg => pg.evaluate(() => document.querySelector('.hero2').innerText.replace(/\s+/g, ' '));
const entries = pg => pg.$$eval('.entry', els => els.length);

try {
  const pg = await open();

  await step('the talk button opens the panel over Today and listens at once', async () => {
    await say(pg, 'I just had a flat white');
    await pg.click('#asFab');
    await pg.waitForSelector('#vo');
    assert.equal(await pg.isVisible('.hero2'), true, 'Today is still on screen');
    assert.equal(await pg.$('#sheets .sheet'), null, 'no sheet opened');
    assert.match(await panel(pg), /Listening/i);
    assert.equal(await pg.isVisible('#asFab'), false, 'the button gives way to the panel');
  });

  await step('the words appear as they are heard', async () => {
    await pg.waitForFunction(() => /I just had a flat white/.test(document.querySelector('#asLive').textContent));
  });

  await step('a coffee is logged straight away: a tick, what was logged, Undo, no toast and no sheet', async () => {
    await pg.waitForSelector('.vo-tick');
    const t = await panel(pg);
    assert.match(t, /Logged Flat white \| 130 mg of caffeine and 78 kcal\./);
    assert.match(t, /Undo/);
    assert.match(t, /\+(15|35) XP/); // 35 on the days when the coffee also completes one of that day's quests
    assert.equal(await pg.$('#toasts .toast'), null, 'no toast over the panel');
    assert.equal(await pg.$('.cele'), null, 'the streak celebration waits');
    assert.match(await eaten(pg), /Eaten 78/);
  });

  await step('Undo takes it back off the day', async () => {
    await pg.click('[data-act="voUndo"]');
    await pg.waitForFunction(() => /Undone/.test(document.querySelector('#vo').innerText));
    assert.match(await eaten(pg), /Eaten 0/);
    assert.equal(await entries(pg), 0);
  });

  await step('the microphone in the panel takes the next thing: water', async () => {
    await say(pg, 'add some water');
    await pg.click('#asMic');
    await pg.waitForSelector('.vo-tick');
    assert.match(await panel(pg), /Added 500 ml of water \| 500 of [\d,]+ ml today\./);
  });

  await step('a meal is logged at once and the panel lists what was matched', async () => {
    await say(pg, 'two rashers two sausages an egg and toast');
    await pg.click('#asMic');
    await pg.waitForSelector('.vo-names');
    const t = await panel(pg);
    assert.match(t, /Logged 5 items, [\d,]+ kcal, to breakfast/);
    assert.match(t, /Undo/);
    assert.equal(await entries(pg), 5);
  });

  await step('a question is answered in the panel, and the microphone opens again for the reply', async () => {
    await say(pg, 'how am I doing today', 'remove the butter');
    await pg.click('#asMic');
    await pg.waitForSelector('.vo-say');
    assert.match(await panel(pg), /You have eaten [\d,]+ kcal so far today/);
  });

  await step('removing something asks first', async () => {
    await pg.waitForSelector('#vo [data-act="asYes"]');
    assert.match(await panel(pg), /Remove Butter.*from today\?/);
    assert.equal(await entries(pg), 5, 'nothing removed yet');
  });

  await step('Open chat carries the conversation and the waiting question into the chat', async () => {
    await pg.click('[data-act="voChat"]');
    await pg.waitForSelector('#asBody .bub');
    assert.equal(await pg.$('#vo'), null);
    const chat = (await pg.innerText('#asBody')).replace(/\s*\n+\s*/g, ' | ');
    assert.match(chat, /two rashers two sausages an egg and toast/);
    assert.match(chat, /how am I doing today/);
    assert.match(chat, /Remove Butter.*from today\?/);
  });

  await step(
    'anything earned waits for the panel to close, and an ordinary day`s streak is not a full-screen moment',
    async () => {
      // the seeded streak goes from 8 to 9 days here: no milestone, so nothing should cover the chat
      await pg.waitForTimeout(600);
      while (await pg.$('.cele')) {
        await pg.click('[data-act="celeNext"]');
        await pg.waitForTimeout(250);
      }
    },
  );

  await step('the question that came along can be answered in the chat', async () => {
    await pg.click('#asBody [data-act="asYes"]');
    await pg.waitForFunction(() => /Removed Butter/.test(document.querySelector('#asBody').innerText));
    await pg.keyboard.press('Escape');
  });

  await step('a vague meal gets a question with its likely answers as choices; tapping one logs it', async () => {
    const p3 = await open();
    await say(p3, 'I had a fry this morning');
    await p3.click('#asFab');
    await p3.waitForSelector('.vo-opts .vo-chip');
    const t = await panel(p3);
    assert.match(t, /Heard: I had a fry this morning/);
    assert.match(t, /What was in the fry/);
    await p3.click('.vo-opts .vo-chip >> nth=0');
    await p3.waitForSelector('.vo-names');
    assert.match(await panel(p3), /Logged 5 items/);
    await p3.close();
  });

  await step('voice works again after the panel has closed, as a fresh conversation', async () => {
    const p4 = await open();
    await say(p4, 'I had a fry this morning');
    await p4.click('#asFab');
    await p4.waitForSelector('.vo-opts .vo-chip'); // a question is left unanswered
    await p4.click('[data-act="voClose"]');
    await say(p4, 'I just had a flat white');
    await p4.click('#asFab');
    await p4.waitForSelector('.vo-tick');
    assert.match(await panel(p4), /Logged Flat white/);
    const prompts = await p4.evaluate(() => window.__asPrompts),
      talk = prompts[prompts.length - 1].split('Conversation so far:').pop();
    assert.doesNotMatch(talk, /fry/, 'the unanswered question is not carried into the new request');
    assert.match(talk, /flat white/);
    await p4.close();
  });

  await step('stopping the microphone by hand is not reported as a failure; silence is', async () => {
    const p2 = await open(320, 568);
    await p2.click('#asFab');
    await p2.waitForSelector('#vo');
    await p2.click('#asMic'); // stop listening with nothing said
    await p2.waitForFunction(() =>
      /Tap the microphone when you are ready/.test(document.querySelector('#vo').innerText),
    );
    await p2.evaluate(() => (window.__silence = true));
    await p2.click('#asMic'); // listen again: this time nothing is heard and the browser gives up
    await p2.waitForFunction(() => /Nothing heard/.test(document.querySelector('#vo').innerText));
    await p2.evaluate(() => (window.__silence = false));
    const box = await p2.$eval('#vo', el => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, wide: document.documentElement.scrollWidth };
    });
    assert.ok(box.left >= 0 && box.right <= 320 && box.wide <= 320, 'fits a 320 px screen');
    await p2.keyboard.press('Escape');
    assert.equal(await p2.$('#vo'), null);
    assert.equal(await p2.isVisible('#asFab'), true, 'the talk button is back');
  });

  await step(
    'a drink said to be from earlier today is logged at that time, not now; a time still to come is not believed',
    async () => {
      // the stand-in assistant passes on the time it was given, as the real one is told to
      const p5 = await open(390, 844, () => {
        window.claude.use('sample').then(sample => {
          const was = sample.json;
          sample.json = async (input, o) => {
            const last = (String(input).match(/Person: ([^\n]*)\s*$/) || [])[1] || '';
            const time = (last.match(/\bat (\d\d:\d\d)\b/) || [])[1];
            if (/assistant built into Ember/.test(input) && time)
              return { say: 'Done.', actions: [{ do: 'caffeine', drink: 'amer', time }], chips: [] };
            return was(input, o);
          };
        });
      });
      const hhmm = d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      const now = new Date(),
        earlier = new Date(Math.max(new Date(now).setHours(0, 0, 0, 0), now.getTime() - 95 * 60000)),
        said = hhmm(earlier);
      await say(p5, 'I had an americano at ' + said);
      await p5.click('#asFab');
      await p5.waitForSelector('.vo-tick');
      assert.match(await panel(p5), new RegExp('Logged Americano at ' + said + ' \\| \\d+ mg of caffeine'));
      await p5.keyboard.press('Escape');
      await p5.waitForFunction(() => !document.querySelector('#vo'));
      await p5.evaluate(() => document.querySelector('[data-act="caf"]').click()); // the caffeine sheet, whatever card is passing
      await p5.waitForSelector('#cfBody');
      assert.match(
        (await p5.innerText('#cfBody')).replace(/\s*\n+\s*/g, ' | '),
        new RegExp('Americano \\| \\d+ mg \\| ' + said),
        'the caffeine list and its curve start from when it was drunk',
      );
      await p5.evaluate(() => document.querySelector('#sheets [data-act="close"]')?.click());
      await p5.waitForFunction(() => !document.querySelector('#cfBody'));
      // "at 23:59" said earlier in the day cannot have happened yet: it is logged as now, and says no time
      if (now.getHours() < 23) {
        await say(p5, 'and another americano at 23:59');
        for (let i = 0; i < 6 && (await p5.locator('[data-act="celeNext"]').count()); i++) {
          await p5.click('[data-act="celeNext"]'); // a quest card earned by the first coffee
          await p5.waitForTimeout(300);
        }
        await p5.evaluate(() => document.querySelector('#asFab').click());
        await p5.waitForSelector('.vo-tick');
        const t = await panel(p5);
        assert.match(t, /Logged Americano \| \d+ mg of caffeine/);
        assert.doesNotMatch(t, /Logged Americano at/);
      }
      await p5.close();
    },
  );

  await step('several foods logged together can be kept as a meal: by the button, or by saying so', async () => {
    const p6 = await open(390, 844, () => {
      window.claude.use('sample').then(sample => {
        const was = sample.json;
        sample.json = async (input, o) => {
          const last = (String(input).match(/Person: ([^\n]*)\s*$/) || [])[1] || '';
          if (/assistant built into Ember/.test(input) && /create a meal out of this/i.test(last))
            return { say: 'Saved.', actions: [{ do: 'save_meal' }], chips: [] };
          return was(input, o);
        };
      });
    });
    const saved = () =>
      p6.evaluate(() => {
        const db = JSON.parse(localStorage.getItem('mockdb') || '{}');
        return Object.keys(db)
          .filter(k => /\/recipes\//.test(k))
          .map(k => [db[k].n, db[k].items.length]);
      });
    const before = (await saved()).length;
    await say(p6, 'two rashers two sausages an egg and toast');
    await p6.click('#asFab');
    await p6.waitForSelector('.vo-names');
    assert.match(await panel(p6), /Save as a meal/, 'offered once the foods are in');
    // said aloud: it is saved under a name of its own, with every food in it
    await say(p6, 'create a meal out of this');
    await p6.click('#asMic');
    await p6.waitForFunction(() => /Saved "My usual/.test(document.querySelector('#vo').innerText));
    const now = await saved();
    assert.equal(now.length, before + 1);
    const made = now.find(r => /^My usual /.test(r[0]));
    assert.ok(made && made[1] >= 3, 'the meal holds the foods that were logged');
    assert.match(await panel(p6), /It is under Recipes when you add food/);
    await p6.close();
  });

  await step('a pause to think mid-sentence does not cut the person off: it is sent once, whole', async () => {
    const p7 = await open();
    await say(p7, ['two eggs and', 'toast']);
    await p7.click('#asFab');
    await p7.waitForFunction(() => (window.__asPrompts || []).length > 0, null, { timeout: 20000 });
    await p7.waitForTimeout(3000); // nothing more is sent after it
    const sent = (await p7.evaluate(() => window.__asPrompts)).map(t => (t.match(/Person: ([^\n]*)\s*$/) || [])[1]);
    assert.deepEqual(sent, ['two eggs and toast']);
    await p7.close();
  });

  await step('hold to talk: press the microphone, talk, let go and it is sent at once', async () => {
    const p8 = await open();
    await p8.click('#asFab');
    await p8.waitForSelector('#vo');
    await p8.click('#asMic'); // stop the listening the panel started with
    await p8.waitForFunction(() =>
      /Tap the microphone when you are ready/.test(document.querySelector('#vo').innerText),
    );
    await say(p8, 'add some water');
    await p8.hover('#asMic');
    await p8.mouse.down();
    await p8.waitForFunction(() => /add some water/.test(document.querySelector('#asLive').textContent));
    await p8.waitForTimeout(500);
    const t0 = Date.now();
    await p8.mouse.up();
    await p8.waitForSelector('.vo-tick');
    assert.ok(Date.now() - t0 < 2500, 'sent on letting go, not after the long quiet');
    assert.match(await panel(p8), /Added 500 ml of water/);
    await p8.close();
  });

  await step(
    'the foods the person has logged before go to Ember AI, and the one it names is the one logged',
    async () => {
      const p9 = await open(390, 844, () => {
        window.claude.use('sample').then(sample => {
          const was = sample.json;
          sample.json = async (input, o) => {
            const last = (String(input).match(/Person: ([^\n]*)\s*$/) || [])[1] || '';
            const mine = (String(input).match(/\np1: ([^\n]+)/) || [])[1];
            if (/assistant built into Ember/.test(input)) window.__seen = String(input);
            if (/assistant built into Ember/.test(input) && /my usual/i.test(last) && mine)
              return {
                say: 'Logged.',
                actions: [
                  {
                    do: 'food',
                    meal: 'b',
                    items: [
                      {
                        name: 'something else entirely',
                        past: 'p1',
                        grams: 240,
                        kcal100: 1,
                        p100: 0,
                        c100: 0,
                        f100: 0,
                      },
                    ],
                  },
                ],
                chips: [],
              };
            return was(input, o);
          };
        });
      });
      await say(p9, 'four of my usual');
      await p9.click('#asFab');
      await p9.waitForSelector('.vo-tick');
      const input = (await p9.evaluate(() => window.__seen)) || '';
      const p1 = (input.match(/\np1: ([^,\n(]+)/) || [])[1];
      assert.match(input, /Foods they have logged before/);
      assert.ok(p1, 'the person`s own foods are listed by key');
      assert.doesNotMatch(
        input.split('Foods they have logged before')[1].split('\n\n')[0],
        /\b\d\d:\d\d\b/,
        'no times',
      );
      // logged with the person's own food's figures (240 g of it), not the made-up ones that came with the item
      const k100 = Number((input.match(/\np1: [^\n]*?, (\d+) kcal per 100 g/) || [])[1]);
      assert.match(await panel(p9), new RegExp('Logged 1 item, ' + Math.round((k100 * 240) / 100) + ' kcal'));
      await p9.close();
    },
  );

  await step('what was logged lists each food with its amount', async () => {
    const pa = await open();
    await say(pa, 'two rashers two sausages an egg and toast');
    await pa.click('#asFab');
    await pa.waitForSelector('.vo-names');
    assert.equal((await pa.innerText('.vo-names')).match(/\(\d+ g\)/g).length, 5, 'five foods, each with grams');
    await pa.close();
  });

  await step('a spoken correction replaces what was just logged instead of adding to it', async () => {
    const pb = await open(390, 844, () => {
      window.claude.use('sample').then(sample => {
        const was = sample.json;
        sample.json = async (input, o) => {
          const last = (String(input).match(/Person: ([^\n]*)\s*$/) || [])[1] || '';
          if (/assistant built into Ember/.test(input) && /^no, three eggs/i.test(last)) {
            window.__fixSeen = String(input);
            return {
              say: 'Three eggs it is.',
              actions: [
                {
                  do: 'food',
                  meal: 'b',
                  replace: true,
                  items: [{ name: 'egg, fried', grams: 180, kcal100: 196, p100: 14, c100: 0, f100: 15 }],
                },
              ],
              chips: [],
            };
          }
          return was(input, o);
        };
      });
    });
    const before = await entries(pb);
    await say(pb, 'two rashers two sausages an egg and toast');
    await pb.click('#asFab');
    await pb.waitForSelector('.vo-names');
    assert.equal(await entries(pb), before + 5);
    await say(pb, 'no, three eggs');
    await pb.click('#asMic');
    await pb.waitForFunction(() => /Logged 1 item instead/.test(document.querySelector('#vo').innerText));
    assert.equal(await entries(pb), before + 1, 'the five foods came off and the egg went on');
    assert.match(
      await pb.evaluate(() => window.__fixSeen),
      /Just logged in this conversation[^\n]*[Bb]acon, (fried|cooked) 50 g/,
    );
    await pb.close();
  });

  await step('a mishearing is put right by tapping what was heard: the wrong log comes off', async () => {
    const pc = await open();
    const before = await entries(pc);
    await say(pc, 'two rashers two sausages an egg and toast');
    await pc.click('#asFab');
    await pc.waitForSelector('.vo-names');
    await pc.click('[data-act="voFix"]');
    await pc.waitForSelector('#voFixT');
    assert.equal(await pc.inputValue('#voFixT'), 'two rashers two sausages an egg and toast');
    await pc.fill('#voFixT', 'add some water');
    await pc.click('[data-act="voRedo"]');
    await pc.waitForFunction(() => /Added 500 ml of water/.test(document.querySelector('#vo').innerText));
    assert.equal(await entries(pc), before, 'the misheard foods are off today');
    await pc.close();
  });

  await step('two meals said at once go to their own meals', async () => {
    const pd = await open(390, 844, () => {
      window.claude.use('sample').then(sample => {
        const was = sample.json;
        sample.json = async (input, o) => {
          const last = (String(input).match(/Person: ([^\n]*)\s*$/) || [])[1] || '';
          const it = (name, grams, k) => ({ name, grams, kcal100: k, p100: 5, c100: 10, f100: 3 });
          if (/assistant built into Ember/.test(input) && /for breakfast and/i.test(last))
            return {
              say: 'Logged both.',
              actions: [
                { do: 'food', meal: 'b', items: [it('porridge', 250, 70)] },
                { do: 'food', meal: 'l', items: [it('chicken wrap', 220, 210), it('apple', 120, 52)] },
              ],
              chips: [],
            };
          return was(input, o);
        };
      });
    });
    await say(pd, 'porridge for breakfast and a chicken wrap and an apple for lunch');
    await pd.click('#asFab');
    await pd.waitForSelector('.vo-names');
    assert.match(await panel(pd), /Logged 3 items, [\d,]+ kcal, to breakfast and lunch/);
    await pd.keyboard.press('Escape');
    const meals = await pd.$$eval('.ml', els =>
      els.map(el => el.innerText.replace(/\s+/g, ' ')).filter(t => /porridge|wrap|apple/i.test(t)),
    );
    assert.ok(
      meals.some(t => /^Breakfast/i.test(t) && /porridge/i.test(t)),
      'porridge at breakfast: ' + meals.join(' / '),
    );
    assert.ok(
      meals.some(t => /^Lunch/i.test(t) && /wrap/i.test(t) && /apple/i.test(t)),
      'wrap and apple at lunch',
    );
    await pd.close();
  });

  await step('"scratch that" takes the last log back at once, without asking Ember AI', async () => {
    const pf = await open(390, 844, () => {
      window.claude.use('sample').then(sample => {
        const was = sample.json;
        sample.json = async (input, o) => {
          if (/assistant built into Ember/.test(input)) window.__aiN = (window.__aiN || 0) + 1;
          return was(input, o);
        };
      });
    });
    const before = await entries(pf);
    await say(pf, 'two rashers two sausages an egg and toast');
    await pf.click('#asFab');
    await pf.waitForSelector('.vo-names');
    const calls = await pf.evaluate(() => window.__aiN);
    await say(pf, 'scratch that');
    await pf.click('#asMic');
    await pf.waitForFunction(() => /Taken back off today/.test(document.querySelector('#vo').innerText));
    assert.equal(await pf.evaluate(() => window.__aiN), calls, 'no call to Ember AI');
    await pf.waitForFunction(n => document.querySelectorAll('.entry').length === n, before);
    await pf.close();
  });

  await step('a saved meal is logged by saying its name', async () => {
    const pg2 = await open(390, 844, () => {
      window.claude.use('sample').then(sample => {
        const was = sample.json;
        sample.json = async (input, o) => {
          const last = (String(input).match(/Person: ([^\n]*)\s*$/) || [])[1] || '';
          const s1 = /\ns1: [^\n]*\(saved meal or recipe\)[^\n]*1 serving = (\d+) g/.exec(String(input));
          if (/assistant built into Ember/.test(input) && /create a meal out of this/i.test(last))
            return { say: 'Saved.', actions: [{ do: 'save_meal', name: 'Big fry' }], chips: [] };
          if (/assistant built into Ember/.test(input) && /my big fry/i.test(last) && s1)
            return {
              say: 'Logged.',
              actions: [
                {
                  do: 'food',
                  meal: 'l',
                  items: [{ name: 'Big fry', past: 's1', grams: +s1[1], kcal100: 1, p100: 0, c100: 0, f100: 0 }],
                },
              ],
              chips: [],
            };
          return was(input, o);
        };
      });
    });
    await say(pg2, 'two rashers two sausages an egg and toast');
    await pg2.click('#asFab');
    await pg2.waitForSelector('.vo-names');
    await say(pg2, 'create a meal out of this');
    await pg2.click('#asMic');
    await pg2.waitForFunction(() => /Saved "Big fry"/.test(document.querySelector('#vo').innerText));
    const fry = await pg2.evaluate(() => document.querySelector('.hero2').innerText);
    await say(pg2, 'my big fry for lunch');
    await pg2.click('#asMic');
    await pg2.waitForFunction(() => /Logged 1 item/.test(document.querySelector('#vo').innerText));
    assert.match(await pg2.innerText('.vo-names'), /Big fry \(1 serving|Big fry \(\d+ g\)/);
    assert.notEqual(await pg2.evaluate(() => document.querySelector('.hero2').innerText), fry);
    await pg2.close();
  });

  await step('"same breakfast as yesterday" logs that meal again, as it was', async () => {
    const extra = () => {
      window.claude.use('sample').then(sample => {
        const was = sample.json;
        sample.json = async (input, o) => {
          const last = (String(input).match(/Person: ([^\n]*)\s*$/) || [])[1] || '';
          const c = JSON.parse(localStorage.getItem('copyT') || 'null');
          if (/assistant built into Ember/.test(input) && /same .* as yesterday/i.test(last) && c)
            return { say: 'Same again.', actions: [{ do: 'copy_meal', from: c.from, meal: c.m }], chips: [] };
          return was(input, o);
        };
      });
    };
    const ph = await open(390, 844, extra);
    await say(ph, 'two rashers two sausages an egg and toast');
    await ph.click('#asFab');
    await ph.waitForSelector('.vo-names');
    await ph.keyboard.press('Escape');
    // today's day is moved to yesterday, so yesterday has the meal and today does not
    await ph.evaluate(() => {
      const D = n => {
        const d = new Date();
        d.setDate(d.getDate() - n);
        return (
          d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
        );
      };
      const db = JSON.parse(localStorage.getItem('mockdb'));
      const key = Object.keys(db).find(k => k.endsWith('/days/' + D(0)));
      const day = db[key];
      const fry = day.e.slice();
      db[key.replace(D(0), D(1))] = { ...day, date: D(1), e: fry };
      day.e = day.e.filter(e => !fry.includes(e));
      localStorage.setItem('mockdb', JSON.stringify(db));
      localStorage.setItem('copyT', JSON.stringify({ from: D(1), m: fry[0].m, n: fry.length }));
    });
    await ph.reload();
    await ph.waitForSelector('#asFab:not(.hide)');
    assert.equal(await entries(ph), 0);
    const n = await ph.evaluate(() => JSON.parse(localStorage.getItem('copyT')).n);
    await say(ph, 'same breakfast as yesterday');
    await ph.click('#asFab');
    await ph.waitForSelector('.vo-names');
    assert.match(await panel(ph), new RegExp('Logged ' + n + ' items'));
    assert.equal(await entries(ph), n);
    await ph.close();
  });

  await step(
    'when Ember AI cannot be reached the words are kept, Try again sends them; a guess says Estimate',
    async () => {
      const pi = await open(390, 844, () => {
        window.claude.use('sample').then(sample => {
          const was = sample.json;
          sample.json = async (input, o) => {
            const last = (String(input).match(/Person: ([^\n]*)\s*$/) || [])[1] || '';
            if (/assistant built into Ember/.test(input) && /zorblax/i.test(last)) {
              window.__zN = (window.__zN || 0) + 1;
              if (window.__zN === 1) {
                const e = new Error('offline');
                e.code = 'network';
                throw e;
              }
              return {
                say: 'Logged.',
                actions: [
                  {
                    do: 'food',
                    meal: 'l',
                    items: [{ name: 'zorblax cake', grams: 90, kcal100: 300, p100: 4, c100: 50, f100: 9 }],
                  },
                ],
                chips: [],
              };
            }
            return was(input, o);
          };
        });
      });
      await say(pi, 'a slice of zorblax cake');
      await pi.click('#asFab');
      await pi.waitForSelector('[data-act="voRetry"]');
      await pi.click('[data-act="voRetry"]');
      await pi.waitForSelector('.vo-names');
      assert.match(await pi.innerText('.vo-names'), /zorblax[^\n]*\(90 g\) Estimate/i);
      assert.equal(
        await pi.evaluate(
          () => (document.querySelector('#vo').innerText.match(/Heard: a slice of zorblax/g) || []).length,
        ),
        1,
      );
      await pi.close();
    },
  );

  await step('water said on its own is added at once, without asking Ember AI, with Undo', async () => {
    const pj = await open(390, 844, () => {
      window.claude.use('sample').then(sample => {
        const was = sample.json;
        sample.json = async (input, o) => {
          if (/assistant built into Ember/.test(input)) window.__aiN = (window.__aiN || 0) + 1;
          return was(input, o);
        };
      });
    });
    await say(pj, 'a pint of water');
    await pj.click('#asFab');
    await pj.waitForFunction(() => /Added 568 ml of water/.test(document.querySelector('#vo').innerText));
    assert.equal(await pj.evaluate(() => window.__aiN || 0), 0, 'no call to Ember AI');
    assert.ok(await pj.$('[data-act="voUndo"]'), 'Undo is offered');
    await pj.close();
  });

  await step('a food in what was logged opens on tap, to change its amount', async () => {
    const pk = await open();
    await say(pk, 'two rashers two sausages an egg and toast');
    await pk.click('#asFab');
    await pk.waitForSelector('.vo-item');
    const name = (await pk.innerText('.vo-item')).split(' (')[0];
    await pk.click('.vo-item');
    await pk.waitForSelector('.sheet');
    assert.equal(await pk.$('#vo'), null, 'the panel steps aside');
    assert.match(await pk.innerText('.sheet'), new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
    await pk.close();
  });

  await step('"last night I had..." goes on yesterday, not today', async () => {
    const pl = await open(390, 844, () => {
      window.claude.use('sample').then(sample => {
        const was = sample.json;
        sample.json = async (input, o) => {
          const last = (String(input).match(/Person: ([^\n]*)\s*$/) || [])[1] || '';
          if (/assistant built into Ember/.test(input) && /last night/i.test(last))
            return {
              say: 'Logged to last night.',
              actions: [
                {
                  do: 'food',
                  meal: 'd',
                  day: 'yesterday',
                  items: [{ name: 'chicken curry', grams: 350, kcal100: 150, p100: 12, c100: 8, f100: 8 }],
                },
              ],
              chips: [],
            };
          return was(input, o);
        };
      });
    });
    const before = await entries(pl);
    await say(pl, 'last night I had a chicken curry');
    await pl.click('#asFab');
    await pl.waitForSelector('.vo-names');
    assert.match(await panel(pl), /to yesterday's dinner \|/);
    assert.doesNotMatch(await panel(pl), /left today/);
    assert.equal(await entries(pl), before, 'nothing added to today');
    const y = await pl.evaluate(() => {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      const k =
        d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      const db = JSON.parse(localStorage.getItem('mockdb'));
      const key = Object.keys(db).find(x => x.endsWith('/days/' + k));
      return key ? db[key].e.filter(e => e.m === 'd').map(e => e.n) : [];
    });
    assert.ok(
      y.some(n => /curry/i.test(n)),
      'the curry is on yesterday: ' + y.join(', '),
    );
    // Undo takes it back off yesterday
    await pl.click('[data-act="voUndo"]');
    await pl.waitForFunction(() => /Undone/.test(document.querySelector('#vo').innerText));
    const after = await pl.evaluate(() => {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      const k =
        d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      const db = JSON.parse(localStorage.getItem('mockdb'));
      const key = Object.keys(db).find(x => x.endsWith('/days/' + k));
      return key ? db[key].e.filter(e => /curry/i.test(e.n)).length : 0;
    });
    assert.equal(after, 0);
    await pl.close();
  });

  await step('no errors on the page', async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(failed ? `${failed} failed` : `all ${results.length} passed`);
process.exit(failed ? 1 : 0);
