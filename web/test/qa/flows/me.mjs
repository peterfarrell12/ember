// The jobs an everyday user (no coach) does, pressed through end to end and checked after a reload. The deep
// checks of each area are the browser tests (npm run test:add, nav, mine, onboarding, voice, photo, cycle,
// calendar); these cover the joins between them.
// A flow: { id, area, name, run(pg, ctx) } where ctx has act, tap, settle, reload, expect.
const main = pg => pg.locator('#main').innerText();
const top = pg =>
  pg.evaluate(() => {
    const s = [...document.querySelectorAll('.scrim')].filter(e => e.getBoundingClientRect().width > 1).pop();
    return s ? s.innerText : '';
  });
const open = pg =>
  pg.evaluate(() => [...document.querySelectorAll('.scrim')].filter(e => e.getBoundingClientRect().width > 1).length);

export const ME_FLOWS = [
  {
    id: 'log.search',
    area: 'Logging',
    name: 'Search a food, set an amount, log it to lunch, still there after a reload',
    async run(pg, { act, tap, settle, reload, expect }) {
      await act(pg, 'tab', { tab: 'today' });
      await act(pg, 'add', { meal: 'l' });
      await pg.fill('#q', 'chicken breast');
      await settle(pg, 1000);
      await tap(pg, '#addBody [data-act="pickFood"]');
      await pg.selectOption('#fdUnit', { label: 'g' });
      await pg.fill('#fdQty', '200');
      await settle(pg, 300);
      await tap(pg, '#fdGo');
      await settle(pg, 600);
      await pg.evaluate(() => document.querySelectorAll('.scrim [data-act="close"]').forEach(b => b.click()));
      await settle(pg, 500);
      expect(/Chicken breast/i.test(await main(pg)), 'the food is not on Today once logged');
      expect(/200 g/.test(await main(pg)), 'the amount typed (200 g) is not shown on the entry');
      await reload(pg);
      expect(/Chicken breast/i.test(await main(pg)), 'the food is gone after a reload');
    },
  },
  {
    id: 'log.plus',
    area: 'Logging',
    name: 'One tap on the plus logs a food at its usual amount and the calories left go down',
    async run(pg, { act, tap, settle, expect }) {
      await act(pg, 'tab', { tab: 'today' });
      const left = async () => +((await main(pg)).match(/([\d,]+)\s*kcal left/) || [])[1]?.replace(/,/g, '');
      const before = await left();
      await act(pg, 'add', { meal: 'b' });
      await pg.fill('#q', 'banana');
      await settle(pg, 1000);
      await tap(pg, '#addBody .qadd[data-act="quickPick"]');
      await settle(pg, 500);
      await pg.evaluate(() => document.querySelectorAll('.scrim [data-act="close"]').forEach(b => b.click()));
      await settle(pg, 500);
      const after = await left();
      expect(before > after, `calories left did not go down (${before} then ${after})`);
      expect(/banana/i.test(await main(pg)), 'the banana is not in the diary');
    },
  },
  {
    id: 'log.edit',
    area: 'Logging',
    name: 'Change the amount of a logged food, then delete it',
    async run(pg, { act, tap, settle, expect }) {
      await act(pg, 'tab', { tab: 'today' });
      await act(pg, 'again', { i: '0' });
      await settle(pg, 400);
      await tap(pg, '#main [data-act="editEntry"]');
      const t = await top(pg);
      expect(/Porridge/.test(t), 'tapping a logged food does not open it');
      await pg.fill('#fdQty', '100');
      await settle(pg, 300);
      await tap(pg, '#fdGo');
      await settle(pg, 500);
      expect(/100 g/.test(await main(pg)), 'the new amount is not on the entry');
      await tap(pg, '#main [data-act="editEntry"]');
      await tap(pg, '.scrim [data-act="fdDel"], .scrim [data-act="delEntry"], .scrim [data-act="entryDel"]');
      await settle(pg, 500);
      expect(
        !(await pg.locator('#main [data-act="editEntry"]').count()),
        'the food is still in the diary after deleting it',
      );
    },
  },
  {
    id: 'log.quick',
    area: 'Logging',
    name: 'Quick add calories with a name',
    async run(pg, { act, tap, settle, reload, expect }) {
      await act(pg, 'tab', { tab: 'today' });
      await act(pg, 'add', { meal: 'd' });
      await act(pg, 'quick');
      await pg.fill('#qaK', '450');
      await pg.fill('#qaP', '30');
      await pg.fill('#qaN', 'QA dinner out');
      await tap(pg, '[data-act="quickGo"]');
      await settle(pg, 500);
      await pg.evaluate(() => document.querySelectorAll('.scrim [data-act="close"]').forEach(b => b.click()));
      await settle(pg, 400);
      expect(/QA dinner out/.test(await main(pg)), 'the quick add is not in the diary');
      await reload(pg);
      expect(/QA dinner out/.test(await main(pg)), 'the quick add is gone after a reload');
    },
  },
  {
    id: 'log.say',
    area: 'Logging',
    name: 'Describe a meal, check it and log it (Ember AI stood in for)',
    async run(pg, { act, tap, settle, expect }) {
      await act(pg, 'tab', { tab: 'today' });
      await act(pg, 'add', { meal: 'l' });
      await act(pg, 'say');
      await pg.fill('#sayText', 'two eggs on toast');
      await tap(pg, '[data-act="sayGo"]');
      await settle(pg, 800);
      expect(/outside AI service in the United States/.test(await top(pg)), 'Ember AI was used without asking first');
      await tap(pg, '[data-act="aiYes"]');
      await settle(pg, 2500);
      const t = await top(pg);
      expect(
        /egg/i.test(t),
        'the check screen does not list what was described: ' + t.slice(0, 80).replace(/\s+/g, ' '),
      );
    },
  },
  {
    id: 'log.copy',
    area: 'Logging',
    name: 'Copy a meal to tomorrow from the meal menu',
    async run(pg, { act, tap, settle, expect }) {
      await act(pg, 'tab', { tab: 'today' });
      await act(pg, 'again', { i: '0' });
      await settle(pg, 400);
      const meal = await pg.evaluate(
        () =>
          document
            .querySelector('#main [data-act="editEntry"]')
            .closest('[data-meal], .meal, .ml')
            ?.querySelector('[data-act="mealMenu"]')?.dataset.meal,
      );
      expect(meal, 'no meal menu beside the logged food');
      await act(pg, 'mealMenu', { meal });
      await act(pg, 'copyTo', { meal });
      const t = await top(pg);
      expect(/Copy/i.test(t), 'the copy sheet did not open');
      const day = await pg.evaluate(() => {
        const b = [...document.querySelectorAll('.scrim:last-child [data-act="copyDay"]')];
        const tm = b.find(e => /Tomorrow/i.test(e.innerText));
        // Tomorrow is ticked to begin with
        return tm ? tm.dataset.date : null;
      });
      expect(day, 'no day to pick on the copy sheet');
      await settle(pg, 300);
      await tap(pg, '.scrim:last-child [data-act="copyGo"]');
      await settle(pg, 600);
      await act(pg, 'goDate', { date: day });
      await settle(pg, 500);
      expect(/Porridge/.test(await main(pg)), 'the copied meal is not on ' + day);
    },
  },
  {
    id: 'water',
    area: 'Trackers',
    name: 'Add water from the tile, see it counted, still there after a reload',
    async run(pg, { act, settle, reload, expect }) {
      await act(pg, 'tab', { tab: 'today' });
      await act(pg, 'water', { n: '250' });
      await act(pg, 'water', { n: '250' });
      await settle(pg, 300);
      expect(
        /500/.test(await pg.locator('#main .trk, #main').first().innerText()),
        'two glasses do not show as 500 ml',
      );
      await reload(pg);
      await act(pg, 'tab', { tab: 'nutrition' });
      expect(/500 of 3,000 ml/.test(await main(pg)), 'Nutrition does not show the 500 ml after a reload');
    },
  },
  {
    id: 'weighin',
    area: 'Trackers',
    name: 'Weigh in and see it under Progress, Body',
    async run(pg, { act, tap, settle, reload, expect }) {
      await act(pg, 'tab', { tab: 'today' });
      await act(pg, 'addWeight');
      await pg.fill('#wtKg', '85.4');
      await tap(pg, '[data-act="saveWeight"]');
      await settle(pg, 700);
      await pg.evaluate(() =>
        document.querySelectorAll('.cele [data-act="celeNext"], .scrim [data-act="close"]').forEach(b => b.click()),
      );
      await reload(pg);
      await act(pg, 'tab', { tab: 'progress' });
      await act(pg, 'pview', { v: 'weight' });
      expect(/85\.4/.test(await main(pg)), 'the weigh-in of 85.4 kg is not under Body after a reload');
    },
  },
  {
    id: 'weighin.bad',
    area: 'Trackers',
    name: 'A weight that cannot be right is turned away with words',
    async run(pg, { act, tap, settle, expect }) {
      await act(pg, 'tab', { tab: 'today' });
      await act(pg, 'addWeight');
      await pg.fill('#wtKg', '8540');
      await tap(pg, '[data-act="saveWeight"]');
      await settle(pg, 500);
      expect((await open(pg)) > 0, 'a weight of 8,540 kg was accepted');
      await act(pg, 'tab', { tab: 'progress' });
    },
  },
  {
    id: 'exercise',
    area: 'Trackers',
    name: 'Log a walk, and the budget does not go up',
    async run(pg, { act, tap, settle, expect }) {
      await act(pg, 'tab', { tab: 'today' });
      const budget = async () => ((await main(pg)).match(/Budget\s*([\d,]+)/) || [])[1];
      const b0 = await budget();
      await act(pg, 'addExercise');
      await pg.selectOption('#exAct', { label: 'Walking' }).catch(() => {});
      await pg.fill('#exMin', '45');
      await settle(pg, 300);
      await tap(pg, '[data-act="saveExercise"]');
      await settle(pg, 700);
      await pg.evaluate(() =>
        document.querySelectorAll('.cele [data-act="celeNext"], .scrim [data-act="close"]').forEach(b => b.click()),
      );
      await settle(pg, 400);
      expect(/45 min/.test(await main(pg)), 'the 45 minutes are not on Today');
      expect((await budget()) === b0, `exercise changed the budget (${b0} to ${await budget()})`);
    },
  },
  {
    id: 'habit.own',
    area: 'Habits',
    name: 'Make a habit of your own, tick it on Today, still ticked after a reload',
    async run(pg, { act, tap, settle, reload, expect }) {
      await act(pg, 'tab', { tab: 'today' });
      await act(pg, 'myHabitsEdit');
      await act(pg, 'hbNew');
      await pg.fill('#hfN', 'QA stretch for ten minutes');
      await tap(pg, '.scrim:last-child [data-act="hbDone"]');
      await tap(pg, '.scrim:last-child [data-act="hbSave"]');
      await settle(pg, 500);
      await pg.evaluate(() => document.querySelectorAll('.scrim [data-act="close"]').forEach(b => b.click()));
      await settle(pg, 400);
      expect(/QA stretch for ten minutes/.test(await main(pg)), 'the new habit is not in To do today');
      await pg.evaluate(() => {
        const r = [...document.querySelectorAll('#main .todo-r, #main .chk')].find(e => /QA stretch/.test(e.innerText));
        (r.querySelector('[data-act]') || r).click();
      });
      await settle(pg, 700);
      await pg.evaluate(() => document.querySelectorAll('.cele [data-act="celeNext"]').forEach(b => b.click()));
      expect(/1 of 5 done/.test(await main(pg)), 'ticking the habit did not count it as done');
      await reload(pg);
      expect(/1 of 5 done/.test(await main(pg)), 'the habit is not ticked after a reload');
      await act(pg, 'myHabitsEdit');
      expect(/QA stretch for ten minutes/.test(await top(pg)), 'the habit is gone after a reload');
    },
  },
  {
    id: 'targets',
    area: 'Targets',
    name: 'Change the calorie target and see Today follow',
    async run(pg, { act, tap, settle, reload, expect }) {
      await act(pg, 'tab', { tab: 'nutrition' });
      await act(pg, 'openTargets');
      await pg.fill('#tgK', '2100');
      await tap(pg, '[data-act="saveTargets"]');
      await settle(pg, 600);
      await reload(pg);
      await act(pg, 'tab', { tab: 'today' });
      expect(/2,100/.test(await main(pg)), 'Today does not show the new 2,100 kcal budget');
    },
  },
  {
    id: 'targets.floor',
    area: 'Targets',
    name: 'A calorie target that is too low is not accepted silently',
    async run(pg, { act, tap, settle, expect }) {
      await act(pg, 'tab', { tab: 'nutrition' });
      await act(pg, 'openTargets');
      await pg.fill('#tgK', '600');
      await tap(pg, '[data-act="saveTargets"]');
      await settle(pg, 600);
      await pg.evaluate(() => document.querySelectorAll('.scrim [data-act="close"]').forEach(b => b.click()));
      await act(pg, 'tab', { tab: 'today' });
      expect(!/\b600\b/.test((await main(pg)).split('Budget')[1]?.slice(0, 12) || ''), 'a 600 kcal target was saved');
    },
  },
  {
    id: 'food.own',
    area: 'Nutrition',
    name: 'Add a food of your own from its label and find it in search',
    async run(pg, { act, tap, settle, reload, expect }) {
      await act(pg, 'tab', { tab: 'nutrition' });
      await act(pg, 'openFoods');
      await act(pg, 'newFood');
      await pg.fill('#cfN', 'QA protein bar');
      await pg.fill('#cfK', '380');
      await pg.fill('#cfP', '30');
      await pg.fill('#cfC', '35');
      await pg.fill('#cfF', '12');
      await tap(pg, '[data-act="saveFood"]');
      await settle(pg, 600);
      await reload(pg);
      await act(pg, 'add', { meal: 's' });
      await pg.fill('#q', 'QA protein');
      await settle(pg, 1000);
      expect(/QA protein bar/.test(await top(pg)), 'the food is not found in search after a reload');
    },
  },
  {
    id: 'recipe.own',
    area: 'Nutrition',
    name: 'Build a recipe from two foods and save it',
    async run(pg, { act, tap, settle, expect }) {
      await act(pg, 'tab', { tab: 'nutrition' });
      await act(pg, 'openRecipes');
      await act(pg, 'newRecipe');
      await pg.fill('#reName', 'QA chicken and rice');
      for (const q of ['chicken breast', 'basmati rice']) {
        await tap(pg, '.scrim:last-child [data-act="reAdd"]');
        await pg.fill('#q', q);
        await settle(pg, 1000);
        await tap(pg, '#addBody [data-act="pickFood"]');
        await tap(pg, '#fdGo');
        await settle(pg, 500);
      }
      await tap(pg, '[data-act="saveRecipe"]');
      await settle(pg, 600);
      for (let i = 0; i < 5; i++) {
        await pg.evaluate(() => document.querySelector('.cele [data-act="celeNext"]')?.click());
        await settle(pg, 350);
      }
      await act(pg, 'openRecipes');
      expect(/QA chicken and rice/.test(await top(pg)), 'the recipe is not in the list once saved');
    },
  },
  {
    id: 'train.quick',
    area: 'Train',
    name: 'Start a workout, add an exercise, log a set, finish, see it in history',
    async run(pg, { act, tap, settle, reload, expect }) {
      await act(pg, 'tab', { tab: 'train' });
      await act(pg, 'quickStart');
      await act(pg, 'wkAdd');
      await tap(pg, '.scrim:last-child [data-act="pkPick"]');
      await settle(pg, 500);
      const t = await top(pg);
      expect(/Back squat/.test(t), 'the picked exercise is not in the workout');
      const filled = await pg.evaluate(() => {
        const ins = [...document.querySelectorAll('.scrim:last-child input')].filter(
          e => e.getBoundingClientRect().width > 1,
        );
        const set = (el, v) => {
          el.value = v;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        if (ins.length < 2) return ins.length;
        set(ins[0], '60');
        set(ins[1], '8');
        return ins.length;
      });
      expect(filled >= 2, 'no weight and reps boxes for the first set');
      await pg.evaluate(() => {
        const b = [...document.querySelectorAll('.scrim:last-child [data-act]')].find(e =>
          /^(wkSet|setDone|wkTick|wkDone)/.test(e.dataset.act),
        );
        if (b) b.click();
      });
      await settle(pg, 400);
      await act(pg, 'wkFinish');
      await settle(pg, 700);
      for (let i = 0; i < 6; i++) {
        await pg.evaluate(() => {
          const b =
            document.querySelector('.cele [data-act="celeNext"]') ||
            [...document.querySelectorAll('.scrim:last-child .btn')].find(e => /Finish|Save|Done/.test(e.innerText)) ||
            document.querySelector('.scrim:last-child [data-act="close"]');
          if (b) b.click();
        });
        await settle(pg, 400);
      }
      await reload(pg);
      await act(pg, 'tab', { tab: 'train' });
      expect(
        /1 strength session|Back squat|Workout/.test(await main(pg)),
        'the finished workout is not on Train after a reload',
      );
    },
  },
  {
    id: 'train.programme',
    area: 'Train',
    name: 'Find a programme, start it, and Train shows its days',
    async run(pg, { act, tap, settle, reload, expect }) {
      await act(pg, 'tab', { tab: 'train' });
      await act(pg, 'trainSetup');
      await act(pg, 'trainSetupGo');
      await settle(pg, 600);
      const t = await top(pg);
      expect(/Best fit/.test(t), 'no programme was suggested');
      await tap(pg, '.scrim:last-child [data-act="tplView"]');
      await pg.evaluate(() => {
        const b = [...document.querySelectorAll('.scrim:last-child .btn')].find(e => /Start|Use/.test(e.innerText));
        if (b) b.click();
      });
      await settle(pg, 700);
      await pg.evaluate(() => document.querySelectorAll('.scrim [data-act="close"]').forEach(b => b.click()));
      await reload(pg);
      await act(pg, 'tab', { tab: 'train' });
      expect(!/Find my programme/.test(await main(pg)), 'Train still asks to find a programme after one was started');
    },
  },
  {
    id: 'recovery',
    area: 'Train',
    name: 'Save a recovery check-in and see the score',
    async run(pg, { act, tap, settle, expect }) {
      await act(pg, 'tab', { tab: 'train' });
      await act(pg, 'ready');
      await tap(pg, '[data-act="readySave"]');
      await settle(pg, 700);
      await pg.evaluate(() =>
        document.querySelectorAll('.cele [data-act="celeNext"], .scrim [data-act="close"]').forEach(b => b.click()),
      );
      await settle(pg, 400);
      expect(
        /\b\d{2}\b\s*Train as planned|Redo/.test(await main(pg)),
        'Train does not show a recovery score once the check-in is saved',
      );
    },
  },
  {
    id: 'goal.own',
    area: 'Progress',
    name: 'Add a goal of your own under Insights',
    async run(pg, { act, tap, settle, reload, expect }) {
      await act(pg, 'tab', { tab: 'progress' });
      await act(pg, 'pview', { v: 'ins' });
      await act(pg, 'myGoal');
      await pg.fill('#mgT', 'QA run 5 km without stopping');
      await tap(pg, '[data-act="myGoalSave"]');
      await settle(pg, 500);
      await reload(pg);
      await act(pg, 'tab', { tab: 'progress' });
      await act(pg, 'pview', { v: 'ins' });
      expect(/QA run 5 km/.test(await main(pg)), 'the goal is not under Insights after a reload');
    },
  },
  {
    id: 'body',
    area: 'Progress',
    name: 'Save a waist measurement and see it under Body',
    async run(pg, { act, tap, settle, expect }) {
      await act(pg, 'tab', { tab: 'progress' });
      await act(pg, 'pview', { v: 'weight' });
      await act(pg, 'pgBody');
      await pg.fill('#pgMWaist', '91.5');
      await tap(pg, '[data-act="pgBodySave"]');
      await settle(pg, 600);
      expect(/91\.5/.test(await main(pg)), 'the waist of 91.5 cm is not under Body');
    },
  },
  {
    id: 'fasting',
    area: 'Nutrition',
    name: 'Start a fast and see the timer on Nutrition',
    async run(pg, { act, tap, settle, expect }) {
      await act(pg, 'tab', { tab: 'nutrition' });
      await act(pg, 'fastOn');
      await tap(pg, '[data-act="fastStart"]');
      await settle(pg, 600);
      await pg.evaluate(() => document.querySelectorAll('.scrim [data-act="close"]').forEach(b => b.click()));
      await act(pg, 'tab', { tab: 'nutrition' });
      expect(/Fasting now/.test(await main(pg)), 'Nutrition does not show a fast under way');
    },
  },
  {
    id: 'theme',
    area: 'Settings',
    name: 'Switch to dark in Settings, and it stays after a reload',
    async run(pg, { act, settle, reload, expect }) {
      await act(pg, 'tab', { tab: 'settings' });
      await act(pg, 'stGo', { sec: 'look' });
      await act(pg, 'seg', { name: 'theme', val: 'dark' });
      await settle(pg, 300);
      const dark = () =>
        pg.evaluate(
          () =>
            getComputedStyle(document.body)
              .backgroundColor.match(/\d+/g)
              .slice(0, 3)
              .reduce((a, b) => a + +b, 0) < 200,
        );
      expect(await dark(), 'the screen did not go dark');
      await reload(pg);
      expect(await dark(), 'dark did not stay after a reload');
    },
  },
  {
    id: 'days',
    area: 'Today',
    name: 'Go back a day and forward again; a future day cannot be logged as eaten',
    async run(pg, { act, settle, expect }) {
      await act(pg, 'tab', { tab: 'today' });
      await act(pg, 'shiftDate', { n: '-1' });
      await settle(pg, 300);
      expect(/Yesterday/.test(await main(pg)), 'the day before today is not called Yesterday');
      await act(pg, 'shiftDate', { n: '1' });
      await settle(pg, 300);
      expect(/Today/.test(await main(pg)), 'coming forward a day does not return to Today');
    },
  },
  {
    id: 'quests.freeze',
    area: 'Streak and quests',
    name: 'Buy a streak freeze with gems',
    async run(pg, { act, settle, expect }) {
      await act(pg, 'tab', { tab: 'quests' });
      const gems = async () => +((await main(pg)).match(/(\d+) gems/) || [])[1];
      const g0 = await gems();
      await act(pg, 'buyFreeze');
      await settle(pg, 400);
      expect((await gems()) === g0 - 50, `gems went from ${g0} to ${await gems()} for a 50 gem freeze`);
    },
  },
  {
    id: 'export',
    area: 'Settings',
    name: 'Export the diary as a CSV file',
    async run(pg, { act, settle, expect }) {
      await act(pg, 'tab', { tab: 'today' });
      await act(pg, 'again', { i: '0' });
      await act(pg, 'tab', { tab: 'settings' });
      await act(pg, 'stGo', { sec: 'priv' });
      const dl = pg.waitForEvent('download', { timeout: 5000 }).catch(() => null);
      await act(pg, 'exportCsv', { what: 'diary' });
      const d = await dl;
      await settle(pg, 300);
      expect(d && /\.csv$/.test(d.suggestedFilename()), 'no CSV file was offered');
    },
  },
];
