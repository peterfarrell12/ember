import { fileURLToPath } from 'node:url';
// Every screen an everyday user (no coach) can reach, for the QA agent: how to get there from Today, which
// source files draw it, and its area in the report. `fresh: 'hc' | 'tg' | 'first' | 'signin'` starts from a
// new person on a new device instead (the first run). Add a line here when a feature adds a screen.
import { act, logUsual, settle, tap } from './boot.mjs';

const tab = t => pg => act(pg, 'tab', { tab: t });
const on =
  (t, name, data = {}) =>
  async pg => {
    await act(pg, 'tab', { tab: t });
    await act(pg, name, data);
  };
const then =
  (first, ...steps) =>
  async pg => {
    await first(pg);
    for (const s of steps) typeof s === 'string' ? await tap(pg, s) : await s(pg);
  };
const pview = v => on('progress', 'pview', { v });
const setting = sec => on('settings', 'stGo', { sec });
const addSheet = on('today', 'add', { meal: 'l' });
const type = (sel, text) => async pg => {
  await pg.fill(sel, text);
  await settle(pg, 900);
};
/* a day with food on it, so the diary, the bars and the editors have something to show */
export const logSome = async pg => {
  await act(pg, 'tab', { tab: 'today' });
  await logUsual(pg);
  await act(pg, 'water', { n: '250' });
  await settle(pg, 500);
  // what the first log of the day earns is shown, then put away, so it does not cover the screen being looked at
  for (let i = 0; i < 4 && (await pg.locator('.cele [data-act="celeNext"]').count()); i++) {
    await pg.evaluate(() => document.querySelector('.cele [data-act="celeNext"]').click());
    await settle(pg, 350);
  }
  await settle(pg, 2700); // the toasts fade
};

/* the meal the logged food went to (it follows the time of day) */
const mealOf = pg =>
  pg.evaluate(
    () =>
      document.querySelector('#main [data-act="editEntry"]')?.closest('.ml')?.querySelector('[data-act="mealMenu"]')
        ?.dataset.meal || 'd',
  );

export const ME_SCREENS = [
  // Overview (the centre tab; its id is still `today`)
  {
    id: 'today',
    area: 'Overview',
    name: 'Overview',
    go: tab('today'),
    files: ['08wo-frame.js', '03b-home.js', '08wh-habits.js'],
  },
  {
    id: 'today.logged',
    area: 'Overview',
    name: 'Overview with food logged',
    go: logSome,
    files: ['08wo-frame.js', '04-flows.js'],
  },
  {
    id: 'today.add',
    area: 'Overview',
    name: 'The green plus: quick add',
    go: on('today', 'quickAdd'),
    files: ['08wo-frame.js'],
  },
  { id: 'hub', area: 'Hub', name: 'Hub', go: tab('hub'), files: ['08wo-frame.js'] },
  {
    id: 'hub.challenge',
    area: 'Hub',
    name: 'An Ember challenge, joined',
    // challenges live on the server, so the pictures are of the stand-in the browser test uses (invented travellers)
    go: async pg => {
      if (!(await pg.evaluate(() => !!window.__echStand)))
        await pg.addScriptTag({ path: fileURLToPath(new URL('../browser/challenges-stand.js', import.meta.url)) });
      await pg.evaluate(async () => {
        const st = window.__echStand;
        await st.join('ec-now-000001', 'Castlerea Walker', true, false);
      });
      await tab('hub')(pg);
      await pg.waitForSelector('#hubTiles [data-ec]', { timeout: 8000 });
      await act(pg, 'ecOpen', { id: 'ec-now-000001' });
      await pg.waitForSelector('#ecYou', { timeout: 8000 });
    },
    files: ['08vm-challenges.js', 'challenges.js', 'challenges.css'],
  },
  {
    id: 'today.past',
    area: 'Nutrition',
    name: 'A day last week, on Nutrition',
    go: on('nutrition', 'shiftDate', { n: '-3' }),
    files: ['08wn-nav.js'],
  },
  {
    id: 'today.nut',
    area: 'Today',
    name: "Today's nutrition",
    go: then(logSome, pg => act(pg, 'dayNut')),
    files: ['03b-home.js'],
  },
  {
    id: 'today.mealmenu',
    area: 'Today',
    name: "A meal's menu",
    go: then(logSome, async pg => act(pg, 'mealMenu', { meal: await mealOf(pg) })),
    files: ['04-flows.js'],
  },
  {
    id: 'today.copy',
    area: 'Today',
    name: 'Copy a meal to other days',
    go: then(logSome, async pg => act(pg, 'copyTo', { meal: await mealOf(pg) })),
    files: ['04-flows.js'],
  },
  { id: 'today.week', area: 'Today', name: 'Week in review', go: on('today', 'weekReviewOpen'), files: ['05-plus.js'] },
  {
    id: 'today.ready',
    area: 'Today',
    name: 'Recovery check-in',
    go: on('today', 'taskGo', { k: 'ready' }),
    files: ['07-train.js', 'recovery.js'],
  },
  {
    id: 'habits.edit',
    area: 'Habits',
    name: 'Your habits',
    go: on('today', 'myHabitsEdit'),
    files: ['08wh-habits.js', '08w-mine.js'],
  },
  {
    id: 'habits.new',
    area: 'Habits',
    name: 'A new habit',
    go: then(on('today', 'myHabitsEdit'), pg => act(pg, 'hbNew')),
    files: ['08wh-habits.js'],
  },
  {
    id: 'targets.daily',
    area: 'Habits',
    name: 'Daily targets',
    go: then(
      on('today', 'tgOpen'),
      pg => act(pg, 'tgFlip', { k: 'steps' }),
      pg => act(pg, 'tgFlip', { k: 'water' }),
    ),
    files: ['08wj-targets.js', 'links.js'],
  },
  {
    id: 'today.targets',
    area: 'Habits',
    name: 'Today with daily targets set',
    go: then(
      on('today', 'tgOpen'),
      pg => act(pg, 'tgFlip', { k: 'steps' }),
      pg => act(pg, 'tgFlip', { k: 'water' }),
      pg => act(pg, 'tgFlip', { k: 'sleep' }),
      '#tgSave',
      async pg => {
        for (let i = 0; i < 6 && (await pg.locator('.cele [data-act="celeNext"]').count()); i++) {
          await pg.evaluate(() => document.querySelector('.cele [data-act="celeNext"]').click());
          await settle(pg, 350);
        }
        await settle(pg, 2700);
        await pg.evaluate(() => document.querySelector('#todoTg')?.scrollIntoView({ block: 'center' }));
      },
    ),
    files: ['08wj-targets.js', '08wh-habits.js', 'links.js'],
  },
  {
    id: 'sleepsteps',
    area: 'Trackers',
    name: 'Sleep and steps typed in',
    go: on('today', 'bodyType'),
    files: ['08wm-today.js'],
  },
  { id: 'water', area: 'Trackers', name: 'Water', go: on('today', 'waterSheet'), files: ['04-flows.js'] },
  { id: 'weighin', area: 'Trackers', name: 'Weigh-in', go: on('today', 'addWeight'), files: ['04-flows.js'] },
  {
    id: 'exercise',
    area: 'Trackers',
    name: 'Add exercise',
    go: on('today', 'addExercise'),
    files: ['04-flows.js', '05-plus.js'],
  },
  { id: 'caffeine', area: 'Trackers', name: 'Caffeine', go: on('today', 'caf'), files: ['05-plus.js'] },
  // Add and logging
  { id: 'add', area: 'Add', name: 'The Add sheet', go: addSheet, files: ['04b-add.js', 'shortcuts.js'] },
  {
    id: 'add.search',
    area: 'Add',
    name: 'Searching for a food',
    go: then(addSheet, type('#q', 'chicken')),
    files: ['04b-add.js', '02-foods.js'],
  },
  {
    id: 'add.amount',
    area: 'Add',
    name: 'A food typed with its amount',
    go: then(addSheet, type('#q', '2 eggs')),
    files: ['04b-add.js'],
  },
  {
    id: 'add.none',
    area: 'Add',
    name: 'A search with nothing found',
    go: then(addSheet, type('#q', 'zzqqxv')),
    files: ['04b-add.js'],
  },
  {
    id: 'add.browse',
    area: 'Add',
    name: 'Browse by group',
    go: then(addSheet, pg => act(pg, 'seg', { name: 'addTab', val: 'browse' })),
    files: ['04b-add.js'],
  },
  {
    id: 'add.foods',
    area: 'Add',
    name: 'My foods tab',
    go: then(addSheet, pg => act(pg, 'seg', { name: 'addTab', val: 'foods' })),
    files: ['04b-add.js'],
  },
  {
    id: 'add.recipes',
    area: 'Add',
    name: 'Recipes tab',
    go: then(addSheet, pg => act(pg, 'seg', { name: 'addTab', val: 'recipes' })),
    files: ['04b-add.js'],
  },
  ...['season', 'alc', 'hot', 'out', 'snack'].map(k => ({
    id: 'add.cut.' + k,
    area: 'Add',
    name: 'Shortcut: ' + k,
    go: then(addSheet, pg => act(pg, 'addCut', { k })),
    files: ['04b-add.js', 'shortcuts.js'],
  })),
  {
    id: 'add.food',
    area: 'Add',
    name: "A food's sheet",
    go: then(addSheet, type('#q', 'chicken breast'), '#addBody [data-act="pickFood"]'),
    files: ['04-flows.js', '04b-add.js'],
  },
  {
    id: 'add.quick',
    area: 'Add',
    name: 'Quick add',
    go: then(addSheet, pg => act(pg, 'quick')),
    files: ['04-flows.js'],
  },
  {
    id: 'add.say',
    area: 'Add',
    name: 'Describe what you ate',
    go: then(addSheet, pg => act(pg, 'say')),
    files: ['04-flows.js'],
  },
  {
    id: 'add.photo',
    area: 'Add',
    name: 'Meal photo',
    go: then(addSheet, pg => act(pg, 'photo')),
    files: ['04-flows.js', '04d-photoread.js'],
  },
  {
    id: 'add.barcode',
    area: 'Add',
    name: 'Barcode',
    go: then(addSheet, pg => act(pg, 'barcode')),
    files: ['04-flows.js', '04c-scan.js'],
  },
  {
    id: 'entry',
    area: 'Add',
    name: 'Editing a logged food',
    // the diary's foods are on Nutrition in the five tabs
    go: then(
      logSome,
      pg => act(pg, 'tab', { tab: 'nutrition' }),
      '#main [data-act="editEntry"], #main [data-act="entry"]',
    ),
    files: ['04-flows.js'],
  },
  {
    id: 'voice',
    area: 'Ember AI',
    name: 'Voice panel',
    go: on('today', 'voice'),
    files: ['08g-voice.js', 'voicelog.js'],
  },
  { id: 'assistant', area: 'Ember AI', name: 'Assistant', go: on('you', 'assistant'), files: ['06-assistant.js'] },
  { id: 'ideas', area: 'Ember AI', name: 'What can I eat?', go: on('today', 'ideas'), files: ['05-plus.js'] },
  { id: 'dailynote', area: 'Ember AI', name: 'Daily note', go: on('you', 'dailyNote'), files: ['05-plus.js'] },
  // Train
  {
    id: 'train',
    area: 'Train',
    name: 'Train',
    go: tab('train'),
    files: ['08wn-nav.js', '07c-trainview.js', 'nav.css'],
  },
  {
    id: 'train.setup',
    area: 'Train',
    name: 'Find your programme',
    go: on('train', 'trainSetup'),
    files: ['07-train.js'],
  },
  { id: 'train.progs', area: 'Train', name: 'Programmes', go: on('train', 'progs'), files: ['07-train.js'] },
  {
    id: 'train.tpl',
    area: 'Train',
    name: "One of Ember's programmes",
    go: then(on('train', 'progs'), pg => act(pg, 'tplView', { id: 't-full3' })),
    files: ['07-train.js'],
  },
  {
    id: 'train.ai',
    area: 'Train',
    name: 'Build one with Ember AI',
    go: on('train', 'progAI'),
    files: ['08vt-progtalk.js'],
  },
  {
    id: 'train.workout',
    area: 'Train',
    name: 'A workout under way',
    go: on('train', 'quickStart'),
    files: ['07-train.js'],
  },
  {
    id: 'train.picker',
    area: 'Train',
    name: 'Adding an exercise to a workout',
    go: then(on('train', 'quickStart'), pg => act(pg, 'wkAdd')),
    files: ['07e-exercises.js'],
  },
  { id: 'train.timer', area: 'Train', name: 'Interval timer', go: on('train', 'timer'), files: ['07-train.js'] },
  {
    id: 'train.routine',
    area: 'Train',
    name: 'A mobility routine',
    go: on('train', 'routine', { id: 'q-morning' }),
    files: ['07-train.js'],
  },
  { id: 'train.routines', area: 'Train', name: 'All routines', go: on('train', 'nvRoutines'), files: ['08wn-nav.js'] },
  { id: 'train.rehab', area: 'Train', name: 'Rehab plans', go: on('train', 'rehabList'), files: ['07-train.js'] },
  {
    id: 'train.rehab1',
    area: 'Train',
    name: 'One rehab plan',
    go: then(on('train', 'rehabList'), pg => act(pg, 'rehabView', { id: 'r-knee' })),
    files: ['07-train.js'],
  },
  {
    id: 'train.exlib',
    area: 'Train',
    name: 'Exercise library',
    go: on('train', 'exLib'),
    files: ['07e-exercises.js', 'exercises.js'],
  },
  {
    id: 'train.ex',
    area: 'Train',
    name: 'One exercise',
    go: then(on('train', 'exLib'), pg => act(pg, 'xbOpen', { id: 'squat' })),
    files: ['07e-exercises.js'],
  },
  {
    id: 'train.started',
    area: 'Train',
    name: 'Train with a programme started',
    go: then(
      on('train', 'trainSetup'),
      pg => act(pg, 'trainSetupGo'),
      '.sheet .btn.primary, .sheet .btn',
      tab('train'),
    ),
    files: ['08wn-nav.js', '07-train.js'],
  },
  // Nutrition
  { id: 'nutrition', area: 'Nutrition', name: 'Nutrition', go: tab('nutrition'), files: ['08wn-nav.js', 'nav.css'] },
  {
    id: 'nutrition.logged',
    area: 'Nutrition',
    name: 'Nutrition with food logged',
    go: then(logSome, tab('nutrition')),
    files: ['08wn-nav.js'],
  },
  {
    id: 'recipes',
    area: 'Nutrition',
    name: 'Recipes and saved meals',
    go: on('nutrition', 'openRecipes'),
    files: ['04-flows.js'],
  },
  {
    id: 'recipes.new',
    area: 'Nutrition',
    name: 'A new recipe',
    go: then(on('nutrition', 'openRecipes'), pg => act(pg, 'newRecipe')),
    files: ['04-flows.js', '04e-ingredient.js'],
  },
  { id: 'foods', area: 'Nutrition', name: 'My foods', go: on('nutrition', 'openFoods'), files: ['04-flows.js'] },
  {
    id: 'foods.new',
    area: 'Nutrition',
    name: 'A new food from a label',
    go: then(on('nutrition', 'openFoods'), pg => act(pg, 'newFood')),
    files: ['04-flows.js'],
  },
  { id: 'mealplan', area: 'Nutrition', name: 'Meal plan', go: on('nutrition', 'mealPlan'), files: ['05-plus.js'] },
  {
    id: 'targets',
    area: 'Nutrition',
    name: 'Targets and profile',
    go: on('nutrition', 'openTargets'),
    files: ['04-flows.js', '08x-onboard.js'],
  },
  {
    id: 'trainkcal',
    area: 'Nutrition',
    name: 'Calories on training days',
    go: on('nutrition', 'myTrainKcal'),
    files: ['08w-mine.js'],
  },
  { id: 'fasting', area: 'Nutrition', name: 'Fasting', go: on('nutrition', 'fastOn'), files: ['05-plus.js'] },
  {
    id: 'import',
    area: 'Nutrition',
    name: 'Bring your diary with you',
    go: on('nutrition', 'importDiary'),
    files: ['05f-import.js'],
  },
  {
    id: 'sources',
    area: 'Nutrition',
    name: 'Food data and sources',
    go: on('nutrition', 'dataSources'),
    files: ['05-plus.js'],
  },
  // Progress
  ...[
    ['sum', 'Summary'],
    ['food', 'Food'],
    ['weight', 'Body'],
    ['move', 'Activity'],
    ['train', 'Training'],
    ['hab', 'Habits'],
    ['ins', 'Insights'],
  ].map(([v, n]) => ({
    id: 'progress.' + v,
    area: 'Progress',
    name: 'Progress: ' + n,
    go: pview(v),
    files: ['03-ui.js', '05-plus.js', '08vp-progress.js', '08wp-myprogress.js', '08w-mine.js', '08wh-habits.js'],
  })),
  {
    id: 'progress.body',
    area: 'Progress',
    name: 'Weight, measurements and body fat',
    go: then(pview('weight'), pg => act(pg, 'pgBody')),
    files: ['08vp-progress.js'],
  },
  {
    id: 'progress.goal',
    area: 'Progress',
    name: 'Goal weight',
    go: then(pview('weight'), pg => act(pg, 'setGoal')),
    files: ['03-ui.js'],
  },
  {
    id: 'progress.mygoal',
    area: 'Progress',
    name: 'A goal of your own',
    go: then(pview('ins'), pg => act(pg, 'myGoal')),
    files: ['08w-mine.js'],
  },
  {
    id: 'progress.report',
    area: 'Progress',
    name: 'Your report',
    go: then(pview('ins'), pg => act(pg, 'myReport')),
    files: ['08w-mine.js'],
  },
  { id: 'photos', area: 'Progress', name: 'Progress photos', go: on('you', 'photos'), files: ['08f-photos.js'] },
  // Streak and quests
  {
    id: 'quests',
    area: 'Streak and quests',
    name: 'Streak and quests',
    go: tab('quests'),
    files: ['08wn-nav.js', '03-ui.js'],
  },
  {
    id: 'quests.break',
    area: 'Streak and quests',
    name: 'Take a break',
    go: on('quests', 'takeBreak'),
    files: ['05-plus.js'],
  },
  {
    id: 'quests.boss',
    area: 'Streak and quests',
    name: 'Pick a boss',
    go: on('quests', 'bossPick'),
    files: ['03-ui.js'],
  },
  // Calendar
  {
    id: 'cal',
    area: 'Calendar',
    name: 'Calendar',
    go: on('today', 'cal'),
    files: ['07d-calendar.js', '07ca-calstrip.js', 'calview.css'],
  },
  {
    id: 'cal.month',
    area: 'Calendar',
    name: 'Calendar, the month',
    go: then(on('today', 'cal'), pg => act(pg, 'calFold')),
    files: ['07d-calendar.js', '07ca-calstrip.js'],
  },
  {
    id: 'cal.set',
    area: 'Calendar',
    name: 'Calendar settings',
    go: then(on('today', 'cal'), pg => act(pg, 'calSet')),
    files: ['07d-calendar.js'],
  },
  {
    id: 'cal.add',
    area: 'Calendar',
    name: 'Add to a day',
    go: then(on('today', 'cal'), pg => act(pg, 'calAddMenu')),
    files: ['07d-calendar.js'],
  },
  // A person's own check-ins
  {
    id: 'myck',
    area: 'Check-ins',
    name: 'Your check-ins',
    go: tab('myck'),
    files: ['08wp-myck.js', 'myck.js', 'myck.css'],
  },
  {
    id: 'myck.new',
    area: 'Check-ins',
    name: 'A check-in of your own, from a starter',
    go: then(tab('myck'), pg => act(pg, 'mckNew', { k: 'weekly' })),
    files: ['08wp-myck.js', 'myck.js'],
  },
  // You and Settings
  { id: 'you', area: 'More and Settings', name: 'More', go: tab('you'), files: ['08wo-frame.js', '08i-user.js'] },
  {
    id: 'you.name',
    area: 'You and Settings',
    name: 'Your name',
    go: on('you', 'setCoachName'),
    files: ['08i-user.js'],
  },
  {
    id: 'settings',
    area: 'You and Settings',
    name: 'Settings',
    go: tab('settings'),
    files: ['08wk-settings.js', '08vf-settings.js'],
  },
  ...['prof', 'conn', 'rem', 'look', 'priv', 'acct'].map(sec => ({
    id: 'settings.' + sec,
    area: 'You and Settings',
    name: 'Settings: ' + sec,
    go: setting(sec),
    files: ['08wk-settings.js', '08vf-settings.js'],
  })),
  {
    id: 'connections',
    area: 'You and Settings',
    name: 'Apps and devices',
    go: then(setting('conn'), pg => act(pg, 'openConnections')),
    files: [
      '05-plus.js',
      '05g-health.js',
      '05h-whoop.js',
      '05i-strava.js',
      '05l-devices.js',
      'devices.js',
      'devices.css',
    ],
  },
  {
    id: 'cycle.on',
    area: 'You and Settings',
    name: 'Switching cycle tracking on',
    go: then(setting('prof'), pg => act(pg, 'cyFlip')),
    files: ['08wl-cycle.js', 'cycle.css'],
  },
  {
    id: 'tour',
    area: 'Tour',
    name: 'Tour, first step',
    go: then(setting('acct'), pg => act(pg, 'tuOpen')),
    files: ['08zt-tour.js', 'tours.js', 'tour.css'],
  },
  // The first run: a new person on a new device
  {
    id: 'first.signin',
    area: 'First run',
    name: 'Sign-in screen',
    fresh: 'signin',
    go: async () => {},
    files: ['08y-account.js', 'auth.js'],
  },
  {
    id: 'first.health',
    area: 'First run',
    name: 'Health information',
    fresh: 'hc',
    go: async () => {},
    files: ['08x-onboard.js', 'onboarding.js'],
  },
  {
    id: 'first.targets',
    area: 'First run',
    name: 'Targets',
    fresh: 'tg',
    go: async () => {},
    files: ['08x-onboard.js', '04-flows.js'],
  },
  {
    id: 'first.log',
    area: 'First run',
    name: 'The first log',
    fresh: 'first',
    go: async () => {},
    files: ['08x-onboard.js'],
  },
  {
    id: 'first.today',
    area: 'First run',
    name: 'Today on day one',
    fresh: 'today',
    go: async () => {},
    files: ['08x-onboard.js', '03b-home.js'],
  },
];
