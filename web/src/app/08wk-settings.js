/* ================= an everyday user's Settings =================
   The same layout as the coach's (08vf-settings.js): sections down the side on a computer, a list to tap into
   on a phone, and each row a setting changed where it stands. The You page keeps the person and their tools;
   what they set (connections, reminders, appearance, sharing, privacy, the account) is here. Only with an
   account or the guided first run (guided()); the device-only tests keep the prototype's You page. */
function meSetSecs() {
  const name = P.coachName || '',
    r = remState(),
    syncAt = hkOn() && P.hk.at ? P.hk.at : whOn() && P.wh.at ? P.wh.at : P.ad ? P.ad.at : '';
  const secs = [
    {
      id: 'prof',
      t: 'Profile and targets',
      i: 'user',
      line: fmt(P.t.k) + ' kcal, ' + P.t.p + ' g protein',
      find: [
        'Your name',
        'Targets',
        'Calories',
        'Protein',
        'Calories on training days',
        'Take a break',
        'Daily targets',
        'Steps target',
        'Water target',
        'Sleep target',
      ].concat(
        cyHere()
          ? [
              'Cycle tracking',
              'Period dates',
              'Your cycle records',
              'Share your cycle with your coach',
              'Remind me before a period',
              'Read periods from Apple Health',
            ]
          : [],
      ),
      top: () =>
        `<button class="st-r st-a st-me" data-act="stGo" data-sec="prof"><span class="st-av"><span class="av lg">${esc(initials(name || 'You'))}</span></span><span class="st-k"><b>${esc(name || 'Add your name')}</b><small>Profile and targets</small></span>${ic('chev-r')}</button>`,
      body: meSetProf,
    },
    {
      id: 'conn',
      t: 'Apps and devices',
      i: 'link',
      g: 'Your app',
      line: syncAt ? 'Synced ' + niceDate(syncAt.slice(0, 10)).toLowerCase() : 'Devices and files',
      find: [
        'Apple Health',
        'Health Connect',
        'WHOOP',
        'Strava',
        'Garmin',
        'Fitbit',
        'Oura',
        'Samsung Health',
        'Huawei Health',
        'Food from another app',
        'MyFitnessPal',
        'Cronometer',
        'MacroFactor',
        'Nutracheck',
        'Connections',
        'Import a file',
        'Bring your history from another app',
        'Hevy',
        'Strong',
        'Fitbod',
        'FitNotes',
      ],
      body: meSetConn,
    },
    {
      id: 'rem',
      t: 'Reminders',
      i: 'bell',
      g: 'Your app',
      line: !canRemind()
        ? 'In the phone app'
        : r.log.on || r.train.on
          ? [r.log.on ? 'Log nudge at ' + r.log.time : '', r.train.on ? 'before sessions' : '']
              .filter(Boolean)
              .join(', ')
          : 'Off',
      find: [
        'Nudge me if I have not logged',
        'Before a planned session',
        'Notifications',
        'Push notifications',
        'Quiet hours',
      ],
      body: () => meSetPush() + meSetRem(),
    },
    {
      id: 'look',
      t: 'Appearance',
      i: 'moon',
      g: 'Your app',
      line: P.theme === 'light' ? 'Light' : P.theme === 'dark' ? 'Dark' : 'Match phone',
      find: ['Light', 'Dark', 'Theme'],
      body: () =>
        stGroup('', [
          stRowHtml(
            'Theme',
            '',
            segHtml(
              'theme',
              [
                ['auto', 'Match phone'],
                ['light', 'Light'],
                ['dark', 'Dark'],
              ],
              P.theme || 'auto',
            ),
          ),
        ]),
    },
    FEATURES.coach &&
      coachingOn() && {
        id: 'coach',
        t: 'Your coach',
        i: 'users',
        g: 'People',
        line: hasCoach() ? esc(CG.coach.coach_name) : 'Join a coach with a code',
        find: [
          'What your coach sees',
          'Join a coach',
          'Payments',
          'Premium',
          'Messages with your coach',
          'Ask me before my targets change',
          'Email me news from my coach',
        ],
        body: meSetCoach,
      },
    {
      id: 'priv',
      t: 'Privacy and data',
      i: 'shield',
      g: 'Privacy',
      line: 'Ember AI ' + (consentOf(CONSENT).ai === true ? 'on' : 'off') + ', export',
      find: [
        'Ember AI',
        'Emails about Ember',
        'Share how you use Ember',
        'Copy my data',
        'Download as a spreadsheet',
        'Food data and sources',
        'Privacy policy',
        'Terms',
      ],
      body: meSetPriv,
    },
    {
      id: 'acct',
      t: 'Account',
      i: 'lock',
      g: 'Privacy',
      line: Store.account || 'This device only',
      find: [
        'Take the tour',
        'Email',
        'Change password',
        'Sign in',
        'Sign out',
        'Delete account',
        ...(amCoach() ? ['Open coach view', 'Open Ember in'] : []),
      ],
      body: meSetAcct,
    },
  ];
  return secs.filter(Boolean);
}
function viewMySettings() {
  const head = meDesk()
    ? `<div class="st-head"><h2 class="sec-h pg-t st-title">Settings</h2></div>`
    : `<button class="st-back" data-act="tab" data-tab="you">${ic('chev-l')}You</button><h2 class="sec-h pg-t st-title">Settings</h2>`;
  return stPage(meSetSecs(), head);
}
function meSetProf() {
  return (
    stGroup('You', [
      stRowHtml(
        'Your name',
        FEATURES.coach ? 'As your coach and your squad see it' : '',
        `<input class="inp" id="meName" maxlength="40" value="${esc(stVal('meName', P.coachName || ''))}" autocomplete="off" data-on="stDraft" data-save="meName" aria-label="Your name">`,
        'stMeName',
      ),
    ]) +
    stGroup(
      'Targets',
      [
        stLink('openTargets', 'Your targets', 'Calories, protein, carbohydrate, fat and water', fmt(P.t.k) + ' kcal'),
        mineOn() &&
          stLink(
            'tgOpen',
            'Daily targets',
            'To-dos that tick themselves: steps, water, movement, sleep',
            (n => (n ? n + ' on' : 'None'))(TARGET_ROWS.filter(k => targetsNow(tgMine(), today())[k].on).length),
          ),
        typeof A.myTrainKcal === 'function' &&
          stLink('myTrainKcal', 'Calories on training days', 'A little more on the days you train'),
      ],
      'Suggested calories are a starting point, not medical advice.',
    ) +
    cySetRows()
  );
}
function meSetConn() {
  const st = (on, at) =>
    on
      ? `<span class="pill good">${at ? 'Synced ' + niceDate(at.slice(0, 10)).toLowerCase() : 'Connected'}</span>`
      : 'Off';
  return (
    stGroup(
      'Devices',
      [
        hkHere() &&
          stLink('openConnections', hkName(), 'Steps, workouts, weight and sleep', st(hkOn(), P.hk && P.hk.at)),
        whHere() && stLink('openConnections', 'WHOOP', 'Recovery, sleep and workouts', st(whOn(), P.wh && P.wh.at)),
        svHere() &&
          stLink(
            'openConnections',
            'Strava',
            'Shown beside your day, kept a week',
            svOn() ? '<span class="pill good">Connected</span>' : 'Off',
          ),
        stLink(
          'openConnections',
          'Garmin',
          hkHere() ? 'Through ' + hkName() + ', or a file' : 'From a file you export',
          '',
        ),
        stLink('openConnections', 'Other watches', 'Fitbit, Oura, Samsung Health, Huawei Health', ''),
        stLink(
          'openConnections',
          'Food from another app',
          'MyFitnessPal, Cronometer, MacroFactor',
          hfOn() ? '<span class="pill good">On</span>' : foodHealthHere() ? 'Off' : 'In the phone app',
        ),
        AI.mcp &&
          stLink(
            'openConnections',
            'athletedata',
            'Apple Health, Garmin and WHOOP through your connector',
            P.ad ? st(true, P.ad.at) : '',
          ),
      ],
      'Exercise a device sends is recorded but does not raise your calories: your activity level already counts how much you move.',
    ) +
    stGroup('Files', [
      stLink('openConnections', 'Import a file', 'Weight or workouts from a CSV, or an Apple Health export'),
      stLink(
        'importDiary',
        'Bring your history from another app',
        'MyFitnessPal, Cronometer, Hevy, Strong and others',
        P.imp ? fmt(P.imp.days) + ' days' : '',
      ),
    ])
  );
}
function meSetRem() {
  const r = remState();
  if (!canRemind())
    return stGroup('', [
      stRowHtml('Reminders', 'They work in the Ember phone app. A website can only remind you while it is open.', ''),
      stLink('cal', 'Open the calendar', 'Put your training plan into your phone’s own calendar, with alerts'),
    ]);
  return stGroup(
    '',
    [
      stRowHtml(
        'Nudge me if I have not logged',
        'Only on days with nothing logged, never during a break',
        stSwitch('stRem', r.log.on, 'Nudge me if I have not logged', 'data-k="log"'),
        'stRemLog',
      ),
      r.log.on &&
        stRowHtml(
          'At',
          '',
          `<input class="inp st-tm" type="time" value="${r.log.time}" data-save="stRemTime" aria-label="Time of the nudge">`,
          'stRemTime',
        ),
      stRowHtml(
        'Remind me before a planned session',
        'Sessions with no time set are announced at 08:00',
        stSwitch('stRem', r.train.on, 'Remind me before a planned session', 'data-k="train"'),
        'stRemTrain',
      ),
      r.train.on &&
        stRowHtml(
          'How long before',
          '',
          segHtml(
            'stRemLead',
            [
              ['15', '15 min'],
              ['30', '30 min'],
              ['60', '1 hour'],
            ],
            String(r.train.lead),
          ),
        ),
    ],
    'Reminders are set on this phone, a week ahead, each time you open Ember. Nothing is sent from a server. A habit’s reminder is set on the habit.',
  );
}
function meSetCoach() {
  const row = (act, icon, title, sub) => stLink(act, title, sub),
    un = myUnread();
  return stGroup('', [
    cgYouRow(row),
    hasCoach() && stLink('chat', 'Messages with your coach', un ? un + ' unread' : 'Ask about your plan'),
    hasCoach() && stLink('coachSpace', 'Your coach space', 'What your coach has set for you'),
    hasCoach() &&
      stRowHtml(
        'Ask me before my targets change',
        P.tgAsk
          ? 'A change to calories or protein waits on Today until you accept it'
          : 'Off: a change your coach makes to calories, protein or steps applies straight away and you are told',
        stSwitch('tgAskFlip', !!P.tgAsk, 'Ask me before my targets change'),
        'stTgAsk',
      ),
    clientMailRow(), // a check-in ready, a reply, a message waiting: shown once Ember sends them (08vn-mail.js)
    newsRow(), // "Email me news from my coach": off until they turn it on (08vn-mail.js)
    payYouRow(row),
  ]);
}
function meSetPriv() {
  const c = consentOf(CONSENT || {}),
    sw = (k, on, title, sub, id) => stRowHtml(title, sub, stSwitch('stConsent', on, title, `data-k="${k}"`), id);
  return (
    (CONSENT
      ? stGroup('What you allow', [
          sw(
            'aiToggle',
            c.ai === true,
            'Ember AI',
            'Photo, voice and chat features, processed by an outside AI service in the United States',
            'stAI',
          ),
          sw(
            'mktToggle',
            !!CONSENT.mkt,
            'Emails about Ember',
            'News and tips now and then. Never needed to use the app',
            'stMkt',
          ),
          Store.durable &&
            authConfigured() &&
            sw('useToggle', CONSENT.use === true, 'Share how you use Ember', USAGE_WHAT, 'stUse'),
        ])
      : '') +
    stGroup('Your data', [
      stRowHtml(
        'Where it is kept',
        Store.mode === 'cloud'
          ? 'Saved to your account as you go, private to you'
          : 'Saved on this device only. Sign in to keep it safe and use it on your other devices.',
        '',
      ),
      stLink('copyData', 'Copy my data as JSON', 'Everything, to keep as a backup'),
      stRowHtml('Download as a spreadsheet', 'CSV files you can open in Excel or Numbers', ''),
      `<div class="st-r st-full st-btns">${stBtn('exportCsv', 'Food diary', 'data-what="diary"')}${stBtn('exportCsv', 'Weigh-ins', 'data-what="weights"')}${stBtn('exportCsv', 'Training', 'data-what="sessions"')}</div>`,
      stLink('dataSources', 'Food data and sources', 'Where the figures come from, and how Ember keeps them honest'),
    ]) +
    stGroup('', [
      `<a class="st-r st-a" href="./privacy.html" target="_blank" rel="noopener"><span class="st-k"><b>Privacy policy</b></span>${ic('chev-r')}</a>`,
      `<a class="st-r st-a" href="./terms.html" target="_blank" rel="noopener"><span class="st-k"><b>Terms</b></span>${ic('chev-r')}</a>`,
    ])
  );
}
function meSetAcct() {
  return stGroup('', [
    Store.account
      ? stRowHtml('Signed in as', `<span class="st-mail">${esc(Store.account)}</span>`, '')
      : stRowHtml(
          'Account',
          'This device only',
          Store.mode !== 'cloud' && authConfigured() ? stBtn('signIn', 'Sign in') : '',
        ),
    Store.account && stLink('setPassword', 'Change password'),
    tuOn() && stLink('tuOpen', 'Take the tour', tuLine()),
    amCoach() && stLink('modeToggle', 'Open coach view', 'Your clients, check-ins and messages'),
    openInRow(),
    feedbackOn() &&
      stLink('feedback', 'Report a problem', 'Something not right, or an idea. It goes to the people who build Ember'),
    ecAdminRow(),
    mtAdminRow(),
    aiAdminRow(),
    rpAdminRow(),
    Store.account && stLink('signOut', 'Sign out'),
    Store.account &&
      `<button class="st-r st-a st-bad" data-act="deleteAccount"><span class="st-k"><b>Delete account</b><small>Your diary, photos and everything else, for good</small></span>${ic('chev-r')}</button>`,
  ]);
}

/* ---------- saving ---------- */
STV.meName = el => {
  P.coachName = (el.value || '').trim().slice(0, 40);
  stDone('meName');
  saveProfile();
  lastPub = 0;
  publishStatus();
  publishSquad(true);
  stOk('stMeName');
};
A.stConsent = ({ k }) => {
  A[k]();
  stOk(k === 'aiToggle' ? 'stAI' : k === 'mktToggle' ? 'stMkt' : 'stUse');
};
A.stRem = async ({ k }) => {
  const r = remState();
  if (!r[k].on && !(await askToRemind()))
    return toast("Notifications are switched off for Ember in your phone's settings. Turn them on there first.");
  r[k].on = !r[k].on;
  saveProfile();
  remSync();
  stOk(k === 'log' ? 'stRemLog' : 'stRemTrain');
};
STV.stRemTime = el => {
  if (!/^\d\d:\d\d$/.test(el.value)) return;
  remState().log.time = el.value;
  saveProfile();
  remSync();
  stOk('stRemTime');
};
SEG.stRemLead = v => {
  remState().train.lead = +v;
  saveProfile();
  remSync();
};
