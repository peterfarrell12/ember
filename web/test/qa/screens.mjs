import { fileURLToPath } from 'node:url';
// Every screen the QA agent visits, by name: how to reach it from a fresh coach view, which source files draw it
// (so a change to a file picks the screens to check), and the area it belongs to in the report.
// Add a line here when a feature adds a screen. `go` starts from the coach view with nothing open.
import { act, settle, tap } from './boot.mjs';

const tab = t => pg => act(pg, 'tab', { tab: t });
const client =
  (t, id = 's0') =>
  async pg => {
    await act(pg, 'tab', { tab: 'clients' });
    await act(pg, 'coClient', { id });
    await settle(pg, 500);
    if (t !== 'over') await act(pg, 'ccTab', { t });
  };
const shelf = s => async pg => {
  await act(pg, 'tab', { tab: 'library' });
  await act(pg, 'lbShelf', { s });
};
const setting = sec => async pg => {
  await act(pg, 'tab', { tab: 'settings' });
  await act(pg, 'stGo', { sec });
};
const sales = v => async pg => {
  await pg.evaluate(() => (window.__salesStand = window.__salesStand || { leads: 'people' }));
  await act(pg, 'tab', { tab: 'biz' });
  await pg.waitForSelector('#slPage', { timeout: 8000 });
  await act(pg, 'slView', { v });
};
// Coach Command on one of its halves (kept on the device, so every screen sets the one it needs)
const half = h => async pg => {
  await act(pg, 'tab', { tab: 'home' });
  await act(pg, 'cmHalf', { h });
  if (h === 'b' && !(await pg.locator('#bkSample').count())) await act(pg, 'bkSample');
  await settle(pg, 300);
};
const click = (selector, before) => async pg => {
  if (before) await before(pg);
  await tap(pg, selector);
};

// Finance reads the coach's terms from the server, so in this device-only mode an empty stand-in answers for it
// (window.__termStand) and the three tabs are looked at on the sample it offers
const finance = v => async pg => {
  await pg.evaluate(() => {
    const none = () => [];
    window.__termStand = window.__termStand || {
      client_terms_mine: none,
      money_ledger: none,
      money_owed: none,
      money_owed_ahead: none,
      money_offers: none,
    };
  });
  await act(pg, 'tab', { tab: 'money' });
  await settle(pg, 300);
  if (!v) return;
  if (!(await pg.locator('#mnSampleBar').count())) await act(pg, 'mnSample');
  await act(pg, 'mnOpen', { v });
};

export const COACH_SCREENS = [
  // Dashboard
  {
    id: 'dash',
    area: 'Dashboard',
    name: 'Coach Command',
    go: half('c'),
    files: ['08vq-dash.js', 'dash.js', 'dash.css', '08p-codesk.js', '08vq-command.js', 'command.js', 'command.css'],
  },
  {
    id: 'dash.light',
    area: 'Dashboard',
    name: 'A client’s light and note',
    go: click('#cmBoard .cm-set', half('c')),
    files: ['08vq-command.js', 'command.css'],
  },
  {
    id: 'dash.biz',
    area: 'Dashboard',
    name: 'Coach Command, Business half (sample figures)',
    go: half('b'),
    files: ['08vr-bizcmd.js', 'bizkpi.js', 'bizcmd.css', '08vq-dash.js'],
  },
  {
    id: 'dash.biz.fig',
    area: 'Dashboard',
    name: 'A business figure’s page',
    go: async pg => (await half('b')(pg), act(pg, 'bkFig', { k: 'leads' })),
    files: ['08vr-bizcmd.js', 'bizkpi.js', 'bizcmd.css'],
  },
  {
    id: 'dash.biz.targets',
    area: 'Dashboard',
    name: 'Business targets',
    go: async pg => (await half('b')(pg), act(pg, 'bkTargets')),
    files: ['08vr-bizcmd.js', 'bizcmd.css'],
  },
  {
    id: 'dash.more',
    area: 'Dashboard',
    name: 'More, on a phone',
    go: tab('more'),
    files: ['08vq-command.js', '08-coach.js', 'command.css'],
  },
  {
    id: 'dash.arrange',
    area: 'Dashboard',
    name: 'Arrange the dashboard',
    go: async pg => (await half('c')(pg), act(pg, 'dhArrange')),
    files: ['08vq-dash.js'],
  },
  {
    id: 'bell',
    area: 'Activity and command bar',
    name: 'Activity (bell)',
    go: async pg => (await tab('home')(pg), act(pg, 'bell')),
    files: ['08vm-bell.js', 'bell.js'],
  },
  {
    id: 'cmdk',
    area: 'Activity and command bar',
    name: 'Command bar',
    go: async pg => (await tab('home')(pg), act(pg, 'cmdk')),
    files: ['08r-desk.js'],
    desk: true,
  },
  // Clients
  {
    id: 'clients',
    area: 'Clients',
    name: 'Clients',
    go: tab('clients'),
    files: ['08p-codesk.js', '08r-desk.js', '08-coach.js'],
  },
  {
    id: 'clients.cols',
    area: 'Clients',
    name: 'Choose columns',
    go: click('[data-act="cdColsPick"]', tab('clients')),
    files: ['08p-codesk.js'],
    desk: true,
  },
  {
    id: 'clients.add',
    area: 'Clients',
    name: 'Add a client',
    go: async pg => (await tab('clients')(pg), act(pg, 'coAdd')),
    files: ['08-coach.js', '08l-coaching.js'],
  },
  {
    id: 'clients.many',
    area: 'Clients',
    name: 'Add several clients',
    go: async pg => (await tab('clients')(pg), act(pg, 'cdMany')),
    files: ['08r-desk.js'],
  },
  {
    id: 'clients.migrate',
    area: 'Clients',
    name: 'Moving to Ember',
    go: async pg => (await tab('clients')(pg), act(pg, 'mvOpen')),
    files: ['08vl-migrate.js', '08vl-movetrack.js', '08vl-mealread.js', 'migrate.js', 'mealread.js'],
  },
  {
    id: 'ccal',
    area: 'Clients',
    name: 'Calendar across every client',
    go: tab('ccal'),
    files: ['08vv-calall.js', '08vj-calendar.js', 'calview.css'],
  },
  {
    id: 'ccal.week',
    area: 'Clients',
    name: 'Calendar across every client, the week',
    go: async pg => (await tab('ccal')(pg), act(pg, 'seg', { name: 'cclV', val: 'w' })),
    files: ['08vv-calall.js'],
  },
  {
    id: 'biz',
    area: 'Business',
    name: 'Sales: the enquiries board',
    go: tab('biz'),
    files: ['08vu-business.js', 'business.js', 'business.css', '08v-business.js', '08vz-areas.js'],
  },
  {
    id: 'ai',
    area: 'Ember AI',
    name: 'Ember AI: ask, today’s allowance, where it works, what it knows',
    go: tab('ai'),
    files: ['08vz-askai.js', '08vz-aimemory.js', 'ask.js', 'aitrust.js', 'aimemory.js', 'askai.css'],
  },
  {
    id: 'mkt',
    area: 'Business',
    name: 'Marketing: your page',
    go: tab('mkt'),
    files: [
      '08vu-business.js',
      '08vz-areas.js',
      'business.css',
      '08vn-campaigns.js',
      'campaigns.js',
      'campaigns.css',
      '08vz-mkhome.js',
      'marketing.js',
      'marketing.css',
    ],
  },
  {
    id: 'mkt-new',
    area: 'Business',
    name: 'The simpler Marketing: Promote, on its sample',
    go: async p => {
      await p.evaluate(() => localStorage.setItem('ember:marketingNew', '1'));
      await tab('mkt')(p);
      await act(p, 'mqSample', { on: 1 });
      await p.evaluate(() => localStorage.removeItem('ember:marketingNew'));
    },
    files: ['08vz-mktnew.js', '08vz-mktpage.js', 'promos.js', 'marketingnew.css'],
  },
  {
    id: 'money',
    area: 'Business',
    name: 'Finance, before anything is set (web only)',
    go: finance(''),
    files: [
      '08vy-moneytabs.js',
      '08vy-money.js',
      '08vy-moneyc.js',
      '08vy-moneyd.js',
      '08vz-areahelp.js',
      'terms.js',
      'money.css',
    ],
  },
  {
    id: 'money-month',
    area: 'Business',
    name: 'Finance: This month (sample)',
    go: finance('month'),
    files: [
      '08vy-moneytabs.js',
      '08vy-money.js',
      '08vy-moneyc.js',
      '08vy-moneyd.js',
      '08vz-areahelp.js',
      'terms.js',
      'money.css',
    ],
  },
  {
    id: 'money-renew',
    area: 'Business',
    name: 'Finance: Renewals (sample)',
    go: finance('renew'),
    files: [
      '08vy-moneytabs.js',
      '08vy-money.js',
      '08vy-moneyc.js',
      '08vy-moneyd.js',
      '08vz-areahelp.js',
      'terms.js',
      'money.css',
    ],
  },
  {
    id: 'money-results',
    area: 'Business',
    name: 'Finance: Results (sample)',
    go: finance('results'),
    files: [
      '08vy-moneytabs.js',
      '08vy-money.js',
      '08vy-moneyc.js',
      '08vy-moneyd.js',
      '08vz-areahelp.js',
      'terms.js',
      'money.css',
    ],
  },
  {
    id: 'team',
    area: 'Team',
    name: 'Team: your coaches and the clients who chose to share with you',
    // a team lives on the server, so the pictures are of the stand-in the browser test uses (invented people)
    go: async pg => {
      if (!(await pg.evaluate(() => !!window.__teamStand))) {
        await pg.addScriptTag({ path: fileURLToPath(new URL('../browser/team-stand.js', import.meta.url)) });
        await pg.evaluate(() => window.__teamStand.ready());
      }
      await tab('team')(pg);
      await pg.waitForSelector('#tmRows', { timeout: 8000 });
    },
    files: ['08vw-team.js', 'team.js', 'team.css'],
  },
  // Sales lives on the server, so the pictures are of the stand-in the browser test uses (ten invented people)
  ...[
    ['sales', 'Sales: Today, who to answer and follow up', 'today'],
    ['sales-board', 'Sales: the pipeline, a column a stage', 'board'],
    ['sales-list', 'Sales: everyone as a list', 'list'],
    ['sales-calls', 'Sales: calls, and where call types, hours and booking are set', 'calls'],
    ['sales-report', 'Sales: the report, a period against the one before', 'report'],
  ].map(([id, name, v]) => ({
    id,
    area: 'Sales',
    name,
    go: sales(v),
    files: [
      '08vz-sales.js',
      '08vz-salescalls.js',
      '08vz-salesclose.js',
      '08vz-salesreport.js',
      '08vz-salesseat.js',
      '08vz-salesai.js',
      '08vz-salestidy.js',
      'sales.js',
      'salescalls.js',
      'salesclose.js',
      'salesreport.js',
      'salesai.js',
      'salestidy.js',
      '08vz-salesnext.js',
      'salesnext.js',
      'sales.css',
    ],
  })),
  {
    id: 'sales-call',
    area: 'Sales',
    name: 'Sales: the call screen, with notes, objections and End the call',
    go: async pg => {
      await sales('calls')(pg);
      const id = await pg.evaluate(async () => {
        const api = window.__salesStand;
        await api.salesSettingsSave({
          calls: {
            tz: 'Europe/Dublin',
            week: {
              0: [['00:00', '23:59']],
              1: [['00:00', '23:59']],
              2: [['00:00', '23:59']],
              3: [['00:00', '23:59']],
              4: [['00:00', '23:59']],
              5: [['00:00', '23:59']],
              6: [['00:00', '23:59']],
            },
            types: [{ id: 'intro', n: 'Intro call', mins: 30, notice: 0, ahead: 14 }],
          },
        });
        const at = new Date(Math.ceil((Date.now() + 26 * 36e5) / 18e5) * 18e5).toISOString();
        return api.salesCallBook('lead-5', { type: 'intro', at });
      });
      await act(pg, 'slCallOpen', { id });
      await pg.waitForSelector('#slxCall', { timeout: 8000 });
    },
    files: ['08vz-salesclose.js', 'salesclose.js', 'sales.css'],
  },
  {
    id: 'sales-sale',
    area: 'Sales',
    name: 'Sales: a sale, what was agreed and its payment plan',
    go: async pg => (await sales('list')(pg), act(pg, 'slSaleOpen', { lead: 'lead-8' })),
    files: ['08vz-salesclose.js', 'salesclose.js', 'sales.css'],
  },
  {
    id: 'sales-offers',
    area: 'Sales',
    name: 'Sales: what you sell',
    go: async pg => (await sales('list')(pg), act(pg, 'slOffers')),
    files: ['08vz-salesclose.js', 'sales.css'],
  },
  {
    id: 'sales-import',
    area: 'Sales',
    name: 'Sales: bringing leads in from a file or a paste',
    go: async pg => (await sales('list')(pg), act(pg, 'slImport')),
    files: ['08vz-salestidy.js', 'salestidy.js', 'sales.css'],
  },
  {
    id: 'sales-bulk',
    area: 'Sales',
    name: 'Sales: changing several people at once',
    go: async pg => (await sales('list')(pg), act(pg, 'slBulk')),
    files: ['08vz-salestidy.js', 'salestidy.js', 'sales.css'],
  },
  {
    id: 'sales-lead',
    area: 'Sales',
    name: 'Sales: one person, their timeline, next step and details',
    go: async pg => {
      await sales('list')(pg);
      await act(pg, 'slLeadOpen', { id: 'lead-5' });
      await pg.waitForSelector('#slOne', { timeout: 8000 });
    },
    files: ['08vz-saleslead.js', '08vz-sales.js', 'sales.js', 'sales.css'],
  },
  {
    id: 'sales-add',
    area: 'Sales',
    name: 'Sales: adding a lead',
    go: async pg => (await sales('list')(pg), act(pg, 'slAdd')),
    files: ['08vz-sales.js', 'sales.css'],
  },
  {
    id: 'sales-stages',
    area: 'Sales',
    name: 'Sales: stages and settings',
    go: async pg => (await sales('board')(pg), act(pg, 'slStages')),
    files: ['08vz-sales.js', 'sales.css'],
  },
  {
    id: 'leads',
    area: 'Business',
    name: 'Adding someone to Enquiries',
    go: async pg => (await tab('biz')(pg), act(pg, 'leadEdit')),
    files: ['08v-business.js'],
  },
  {
    id: 'export',
    area: 'Business',
    name: 'Export your work',
    go: async pg => (await tab('home')(pg), act(pg, 'coExport')),
    files: ['08v-business.js'],
  },
  // A client's page
  {
    id: 'client.over',
    area: "A client's page",
    name: 'Overview',
    go: client('over'),
    files: ['08vi-overview.js', '08vq-clienthub.js', '08q-clientpage.js'],
  },
  { id: 'client.food', area: "A client's page", name: 'Nutrition', go: client('food'), files: ['08vc-nutrition.js'] },
  {
    id: 'client.train',
    area: "A client's page",
    name: 'Training',
    go: client('train'),
    files: ['08vo-trainsec.js', '08vk-training.js'],
  },
  { id: 'client.prog', area: "A client's page", name: 'Progress', go: client('prog'), files: ['08vp-progress.js'] },
  {
    id: 'client.road',
    area: "A client's page",
    name: 'Roadmap',
    go: client('road'),
    files: ['08vr-roadmap.js', 'roadplan.js'],
  },
  {
    id: 'client.well',
    area: "A client's page",
    name: 'Wellness',
    go: client('well'),
    files: ['08vh-wellness.js', '08vg-charts.js'],
  },
  {
    id: 'client.ck',
    area: "A client's page",
    name: 'Check-ins',
    go: client('ck'),
    files: ['08vo-ckpage.js', 'ckweeks.js', '08ve-checkins.js'],
  },
  {
    id: 'client.habits',
    area: "A client's page",
    name: 'Habits',
    go: client('habits'),
    files: ['08wi-habitdesk.js', 'habits.js'],
  },
  {
    id: 'client.cal',
    area: "A client's page",
    name: 'Calendar',
    go: client('cal'),
    files: ['08vj-calendar.js', '08vl-calitems.js', 'calview.js', '07ca-calstrip.js'],
  },
  { id: 'client.notes', area: "A client's page", name: 'Notes', go: client('notes'), files: ['08q-clientpage.js'] },
  {
    id: 'client.setup',
    area: "A client's page",
    name: 'Set up menu',
    go: click('#chSetUp', client('over')),
    files: ['08vq-clienthub.js'],
  },
  {
    id: 'client.switch',
    area: "A client's page",
    name: 'Go to another client',
    go: async pg => (await client('over')(pg), act(pg, 'swOpen')),
    files: ['08vq-clienthub.js'],
  },
  {
    id: 'client.targets',
    area: "A client's page",
    name: 'Targets sheet',
    go: async pg => (await client('over')(pg), act(pg, 'coTargets', { id: 's0' })),
    files: ['08-coach.js'],
  },
  {
    id: 'client.cycle',
    area: "A client's page",
    name: 'Wellness of a client sharing a cycle',
    go: client('well', 's1'),
    files: ['08wm-cyclecoach.js'],
  },
  // Messages
  { id: 'msgs', area: 'Messages', name: 'Messages', go: tab('msgs'), files: ['08e-chat.js', '08vn-msgpanel.js'] },
  {
    id: 'msgs.thread',
    area: 'Messages',
    name: 'A conversation',
    go: async pg => (await tab('msgs')(pg), act(pg, 'chat', { id: 's0' })),
    files: ['08e-chat.js', '08vn-msgpanel.js'],
  },
  // Check-ins and Forms
  {
    id: 'inbox',
    area: 'Check-ins and Forms',
    name: 'Check-ins',
    go: tab('inbox'),
    files: ['08vr-ckreview.js', 'ckqueue.js', '08ve-checkins.js', '08s-review.js', '08r-desk.js'],
  },
  {
    id: 'inbox.review',
    area: 'Check-ins and Forms',
    name: 'A check-in in review',
    go: click('[data-act="cgInboxOpen"]', tab('inbox')),
    files: ['08s-review.js'],
  },
  {
    id: 'forms',
    area: 'Check-ins and Forms',
    name: 'Forms',
    go: async pg => act(pg, 'cfForms'),
    files: ['08vn-forms.js', '08m-forms.js', '08vu-formtalk.js'],
  },
  // Habits
  {
    id: 'hbs',
    area: 'Habits',
    name: 'Habits across clients',
    go: tab('hbs'),
    files: ['08wi-habitdesk.js', 'habits.js'],
  },
  // Library
  {
    id: 'lib',
    area: 'Library',
    name: 'Library, Everything',
    go: tab('library'),
    files: ['08vs-shelves.js', 'library.css', 'library.js'],
  },
  {
    id: 'lib.new',
    area: 'Library',
    name: 'Library, New menu',
    go: async pg => (await tab('library')(pg), act(pg, 'lbNew')),
    files: ['08vs-shelves.js'],
  },
  {
    id: 'lib.progs',
    area: 'Library',
    name: 'Programmes',
    go: shelf('progs'),
    files: ['08vn-library.js', '08vk-training.js'],
  },
  { id: 'lib.wos', area: 'Library', name: 'Workouts', go: shelf('wos'), files: ['08vn-library.js'] },
  { id: 'lib.ex', area: 'Library', name: 'Exercises', go: shelf('ex'), files: ['07e-exercises.js', 'exercises.css'] },
  { id: 'lib.rehab', area: 'Library', name: 'Rehab plans', go: shelf('rehab'), files: ['08vn-library.js'] },
  {
    id: 'lib.rehab.new',
    area: 'Library',
    name: 'New rehab plan',
    go: async pg => (await shelf('rehab')(pg), act(pg, 'lbNewRehab')),
    files: ['08vn-library.js'],
  },
  {
    id: 'lib.rehab.build',
    area: 'Library',
    name: 'A rehab plan in the builder',
    go: async pg => (await shelf('rehab')(pg), act(pg, 'lbRehabHand')),
    files: ['08vn-library.js', '07-train.js'],
  },
  { id: 'lib.recipe', area: 'Library', name: 'Recipes', go: shelf('recipe'), files: ['08vd-recipes.js'] },
  {
    id: 'lib.menu',
    area: 'Library',
    name: 'Meal plans',
    go: shelf('menu'),
    files: ['08vn-mealplans.js', 'mealplan.js'],
  },
  { id: 'lib.book', area: 'Library', name: 'Recipe books', go: shelf('book'), files: ['08vd-recipes.js'] },
  {
    id: 'lib.pkgs',
    area: 'Library',
    name: 'Phases',
    go: shelf('pkgs'),
    files: ['08vl-packages.js', 'packages.js', '08vu-phasetalk.js'],
  },
  { id: 'lib.vault', area: 'Library', name: 'Guides and files', go: shelf('vault'), files: ['08vb-library.js'] },
  {
    id: 'lib.several',
    area: 'Library',
    name: 'Choosing several things to assign together',
    go: async pg => (await shelf('rehab')(pg), act(pg, 'lbmStart')),
    files: ['08vs-several.js', 'several.js'],
  },
  {
    id: 'lib.build',
    area: 'Library',
    name: 'Programme builder',
    go: async pg => (await shelf('progs')(pg), act(pg, 'lbNewGo', { kind: 'prog' })),
    files: ['08vk-training.js'],
  },
  // Reach your clients (need an account: recorded as not reachable on samples if they do not open)
  {
    id: 'groups',
    area: 'Reach your clients',
    name: 'Group chats',
    go: tab('groups'),
    files: ['08vz-areas.js', '08vl-groups.js', '08vn-groupchat.js', 'groups.js', 'groups.css'],
  },
  {
    id: 'groups.det',
    area: 'Reach your clients',
    name: 'A group chat with its details open',
    go: async pg => {
      await act(pg, 'tab', { tab: 'groups' });
      await act(pg, 'grOpen', { id: 'sample' });
      await act(pg, 'gxDet');
    },
    files: ['08vl-groups.js', 'groups.css'],
  },
  {
    id: 'journeys',
    area: 'Reach your clients',
    name: 'Journeys',
    go: tab('journeys'),
    files: [
      '08vl-journeys.js',
      '08vl-groups.js',
      'groups.js',
      'groups.css',
      '08vm-challenges.js',
      'challenges.js',
      'challenges.css',
    ],
  },
  {
    id: 'journey',
    area: 'Reach your clients',
    name: 'One journey',
    go: async pg => act(pg, 'jrOpen', { id: 'samplej' }),
    files: ['08vl-journeys.js', '08vl-groups.js', 'groups.css'],
  },
  {
    id: 'casts',
    area: 'Reach your clients',
    name: 'Broadcasts',
    go: tab('casts'),
    files: ['08vb-library.js'],
    acct: true,
  },
  {
    id: 'rules',
    area: 'Reach your clients',
    name: 'Automations',
    go: async pg => act(pg, 'coRules'),
    files: ['08u-assist.js', 'automations.js'],
  },
  // Business
  {
    id: 'page',
    area: 'Business',
    name: 'Your page',
    go: async pg => act(pg, 'cgPage'),
    files: ['08l-coaching.js'],
    acct: true,
  },
  {
    id: 'slots',
    area: 'Business',
    name: 'Times for calls',
    go: async pg => act(pg, 'coSlots'),
    files: ['08v-business.js'],
    acct: true,
  },
  // Settings
  ...['me', 'new', 'msg', 'ai', 'plan', 'cl', 'acct'].map(sec => ({
    id: 'settings.' + sec,
    area: 'Settings',
    name: 'Settings: ' + sec,
    go: setting(sec),
    files: ['08vf-settings.js'],
  })),
  {
    id: 'settings.conn',
    area: 'Settings',
    name: 'Settings: Connections',
    go: setting('conn'),
    files: ['08vz-connect.js', 'connect.js', 'connect.css'],
    acct: true,
  },
  {
    id: 'settings.mail',
    area: 'Settings',
    name: 'Settings: Email sender',
    go: setting('mail'),
    files: ['08vn-mail.js', 'mailsender.js', 'mail.css'],
    acct: true,
  },
  // Tour
  {
    id: 'tour',
    area: 'Tours',
    name: 'Tour, first step',
    go: async pg => (await tab('home')(pg), act(pg, 'tuStart')),
    files: ['08zt-tour.js', 'tours.js', 'tour.css'],
  },
];

export const WIDTHS = { 320: 640, 390: 844, 1280: 800, 1440: 900 };
