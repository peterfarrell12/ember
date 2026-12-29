/* ================= Settings: one layout for a coach and for an everyday user =================
   Owner's request, 3 December 2026 ("way better laid out, way easier to use"), to the approved plan "Ember
   Settings Redesign" (https://claude.ai/artifact/TvgYwGvpm8NBsfMvmiSkBL). A few sections; on a computer they run
   down the left and one is open on the right, on a phone they are a list to tap into. Every row is a setting
   changed where it stands (a switch, a field, a choice) and saves itself; only the big editors (forms, rules,
   the page's text) open a screen of their own, and the row says so with an arrow. Figures that are not settings
   (check-ins waiting, messages sent) are left to the dashboard. Nothing new is stored: each row reads and writes
   what its own feature already keeps. The coach's sections are below; the everyday user's are in 08wk-settings.js. */
const SET = { name: null, sec: '', q: '', ok: '', d: {} };
/* a section: { id, t: title, i: icon, g: group on the phone's list, line: how it stands, find: the rows' names,
   body: () => html } */
const stCap = t => t.charAt(0).toUpperCase() + t.slice(1);
const stWide = () => (isCoach() ? coDesk() : meDesk());
const stRowHtml = (label, sub, control, id = '') =>
  `<div class="st-r"${id ? ` id="${id}"` : ''}><div class="st-k"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</div>${control ? `<div class="st-c">${control}${SET.ok && SET.ok === id ? '<span class="st-ok" role="status">Saved</span>' : ''}</div>` : ''}</div>`;
/* a row that opens something: an arrow, and how it stands now on the right */
const stLink = (act, label, sub = '', value = '', data = '') =>
  `<button class="st-r st-a" data-act="${act}" ${data}><span class="st-k"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span>${value ? `<span class="st-v">${value}</span>` : ''}${ic('chev-r')}</button>`;
const stGroup = (title, rows, note = '') => {
  const body = (Array.isArray(rows) ? rows.filter(Boolean).join('') : rows) || '';
  return body
    ? `${title ? `<h3 class="st-gh">${title}</h3>` : ''}<div class="st-l">${body}</div>${note ? `<p class="st-n">${note}</p>` : ''}`
    : '';
};
const stSwitch = (act, on, label, data = '') =>
  `<button class="st-t" role="switch" aria-checked="${on ? 'true' : 'false'}" aria-label="${esc(label)}" data-act="${act}" ${data}><i></i></button>`;
const stBtn = (act, label, data = '', cls = '') =>
  `<button class="btn sm ghost ${cls}" data-act="${act}" ${data}>${label}</button>`;
/* "Saved" beside the row that was just changed, for a moment */
let stOkT = 0;
function stOk(id) {
  SET.ok = id;
  render();
  clearTimeout(stOkT);
  stOkT = setTimeout(() => {
    SET.ok = '';
    if (S.tab === 'settings') render();
  }, 1800);
}
/* a field saves when it is left (the change event); while it is typed in, what is typed is kept (SET.d) so a
   redraw underneath it, when a message arrives for example, does not lose it */
const STV = {};
document.addEventListener('change', e => {
  const el = /** @type {HTMLInputElement} */ (e.target),
    k = el && el.dataset && el.dataset.save;
  if (k && STV[k]) STV[k](el);
});
/* a redraw while a field was being typed in gives it a fresh element already holding the draft, so leaving it
   fires no change event: a draft still kept when the field is left is saved here (each save clears its draft,
   so a field that did fire change is not saved twice) */
document.addEventListener('focusout', e => {
  const el = /** @type {HTMLInputElement} */ (e.target),
    k = el && el.dataset && el.dataset.save;
  if (k && STV[k] && el.isConnected && el.id && SET.d[el.id] != null) STV[k](el);
});
document.addEventListener('keydown', e => {
  const el = /** @type {HTMLInputElement} */ (e.target);
  if (e.key === 'Enter' && el && el.tagName === 'INPUT' && el.dataset && el.dataset.save) el.blur();
});
I.stDraft = el => {
  SET.d[el.id] = el.value;
};
const stVal = (id, cur) => (SET.d[id] != null ? SET.d[id] : cur == null ? '' : cur);
const stDone = id => delete SET.d[id];
I.stQ = el => {
  SET.q = el.value;
  render();
};
A.stGo = ({ sec }) => {
  SET.sec = sec;
  SET.q = '';
  render();
  $('#main').scrollTop = 0;
};
A.stBack = () => {
  SET.sec = '';
  render();
  $('#main').scrollTop = 0;
};
A.stOpen = ({ sec } = {}) => {
  SET.sec = sec || '';
  SET.q = '';
  A.tab({ tab: 'settings' });
};
/* what a search finds: each row's name, with its section */
function stFound(secs) {
  const q = SET.q.trim().toLowerCase();
  if (!q) return '';
  const hits = [];
  for (const s of secs)
    for (const r of [s.t, ...(s.find || [])])
      if (r.toLowerCase().includes(q))
        hits.push(stLink('stGo', esc(r), r === s.t ? '' : esc(s.t), '', `data-sec="${s.id}"`));
  return `<div class="st-l st-hits">${hits.join('') || `<p class="st-none">Nothing called that. Try a shorter word.</p>`}</div>`;
}
const stSearch = () =>
  `<label class="st-q">${ic('search')}<input class="inp" id="stQ" type="search" placeholder="Find a setting" value="${esc(SET.q)}" autocomplete="off" data-on="stQ" aria-label="Find a setting"></label>`;
/* the page: on a computer the list and the open section side by side; on a phone the list, or one section */
function stPage(secs, head) {
  const wide = stWide(),
    cur = secs.find(s => s.id === SET.sec) || (wide ? secs[0] : null),
    nav = s =>
      `<button class="st-i" data-act="stGo" data-sec="${s.id}" ${cur && cur.id === s.id ? 'aria-current="page"' : ''}><span class="st-ic">${ic(s.i)}</span><span>${s.t}</span></button>`,
    pane = s =>
      `<section class="st-p" id="st-${s.id}" aria-labelledby="sth-${s.id}"><h2 class="st-h" id="sth-${s.id}">${s.t}</h2>${s.sub ? `<p class="st-sub">${s.sub}</p>` : ''}${s.body()}</section>`;
  if (wide)
    return `${head}<div class="st-w"><nav class="st-nav" aria-label="Settings sections">${stSearch()}${SET.q.trim() ? stFound(secs) : secs.map(nav).join('')}</nav>${pane(cur)}</div>`;
  if (cur)
    return `<div class="st-m"><button class="st-back" data-act="stBack">${ic('chev-l')}Settings</button>${pane(cur)}</div>`;
  const groups = [];
  for (const s of secs) {
    const g = groups.find(x => x.g === (s.g || ''));
    if (g) g.s.push(s);
    else groups.push({ g: s.g || '', s: [s] });
  }
  return `<div class="st-m">${head}${stSearch()}${
    SET.q.trim()
      ? stFound(secs)
      : groups
          .map(g =>
            stGroup(
              g.g,
              g.s.map(s => (s.top ? s.top() : stLink('stGo', s.t, stCap(s.line || ''), '', `data-sec="${s.id}"`))),
            ),
          )
          .join('')
  }</div>`;
}

/* ================= a coach's sections ================= */
function coSetSecs() {
  const on = coachingOn(),
    page = CG.page || null,
    name = P.coachName || (page && page.name) || '',
    st = CO.starter || {},
    pc = planIsOn() ? PAY.plan.coach || {} : null,
    rules = auRules().filter(r => r.enabled).length;
  if (on && SL.list === null) slotsLoad();
  if (on && LIB.items === null) libLoad();
  const k = ckSendOf(CO.ckSend),
    secs = [
      {
        id: 'me',
        t: 'Profile and page',
        i: 'user',
        sub: 'How you appear to clients and to people who find you.',
        find: [
          'Photo',
          'Your name',
          'Page address',
          'Copy your link',
          'Taking applications',
          'Your colour',
          'Edit your page',
        ],
        top: () =>
          `<button class="st-r st-a st-me" data-act="stGo" data-sec="me"><span class="st-av">${pgPhotoHtml((page && page.photo) || '', name || 'You')}</span><span class="st-k"><b>${esc(name || 'Add your name')}</b><small>Profile and page</small></span>${ic('chev-r')}</button>`,
        body: coSetMe,
      },
      on && {
        id: 'new',
        t: 'New clients',
        i: 'plus',
        g: 'Coaching',
        sub: 'What each person gets once, when they first become your client. Clients you already have are not changed.',
        line:
          (st.msg ? 'Welcome on, ' : '') +
          (st.ck ? 'check-in ' + CK_DAYS[ckNewDay(CO.ckSend)] + 's at ' + k.tm : 'no weekly check-in'),
        find: [
          'Get set up',
          'Set up each area',
          'Run the set-up',
          'Set up from what you already use',
          'Upload your forms',
          'Welcome message',
          'Consultation form',
          'Start a phase',
          'Weekly check-in',
          'Check-in form',
          'Send it for me',
          'Remind them',
          'Your forms',
        ],
        body: coSetNew,
      },
      {
        id: 'msg',
        t: 'Messages and calls',
        i: 'chat',
        g: 'Coaching',
        line: (CO.snips || []).length + ' saved replies',
        find: ['When you reply', 'Saved replies', 'Times for calls', 'Google Calendar', 'Calendar link', 'Outlook'],
        body: coSetMsg,
      },
      mailAcct() && {
        id: 'mail',
        t: 'Email sender',
        i: 'send',
        g: 'Coaching',
        sub: 'How your emails are signed, where they come from, and your limits. Nothing is sent from this page.',
        line: mailLine(),
        find: [
          'From name',
          'Reply address',
          'Business name',
          'Contact address',
          'Your own domain',
          'DNS records',
          'Sending limit',
          'Unsubscribe',
          'Never email again',
          'Send yourself a test',
        ],
        body: coSetMail,
      },
      pushAcct() && {
        id: 'notif',
        t: 'Notifications',
        i: 'bell',
        g: 'Coaching',
        sub: 'What you are told about, on which devices, and when not to be disturbed.',
        line: pushLine(),
        find: [
          'Push notifications',
          'Notifications on this computer',
          'Notifications on this phone',
          'Quiet hours',
          'Show what a message says',
          'Check-in late',
          'Later',
          'Call booked',
        ],
        body: coSetPush,
      },
      {
        id: 'ai',
        t: 'Ember AI and automations',
        i: 'spark',
        g: 'Coaching',
        line:
          (CO.tone ? 'Your style described' : 'Style not described') +
          ', ' +
          rules +
          ' rule' +
          (rules === 1 ? '' : 's') +
          ' on',
        find: [
          'How you write',
          'Requests a day',
          'What Ember AI knows about you',
          'Your business and your words',
          'Words you never use',
          'Forget everything',
          'Automations',
          'Rules',
        ],
        body: coSetAI,
      },
      (pc || PAY.srv || on) && {
        id: 'plan',
        t: 'Plan and payments',
        i: 'card',
        g: 'Business',
        line:
          pc && pc.tier && pc.status !== 'ended'
            ? planName(pc.tier) + ', ' + clientsWords(pc.used, PAY.plan.limits ? pc.limit : null)
            : 'No plan yet',
        find: ['Your Ember plan', 'Clients on your plan', 'Files uploaded', 'Payments from clients', 'Stripe'],
        body: coSetPlan,
      },
      cnOn() && {
        id: 'conn',
        t: 'Connections',
        i: 'link',
        g: 'Business',
        line: cnLine(),
        find: [
          'Connect your tools',
          'Bring in leads',
          'Bring in an email list',
          'Webhooks',
          'Zapier',
          ...CONN_TOOLS.map(t => t.n),
        ],
        body: coSetConn,
      },
      {
        id: 'cl',
        t: 'Clients and data',
        i: 'users',
        g: 'Business',
        line:
          smpOn() && clientList().some(c => c.kind === 'sample') ? 'Sample clients shown' : 'Sample clients put away',
        find: [
          'Sample clients',
          'Who needs you',
          'Days quiet, check-ins missed, sessions done',
          'Columns in the table',
          'Move clients from another app',
          'Be your own client',
          'See what a client sees',
          'Former clients',
          'Team',
          'Coaches in your team',
          'Export your work',
          'Privacy notice',
        ],
        body: coSetClients,
      },
      {
        id: 'acct',
        t: 'Account',
        i: 'lock',
        g: 'Business',
        line: Store.account || 'This device only',
        find: [
          'Take the tour',
          'Email',
          'Change password',
          'Open my own view',
          'Open Ember in',
          'Sign out',
          'Delete account',
        ],
        body: coSetAcct,
      },
    ];
  return secs.filter(Boolean);
}
function coSettings() {
  const head = coDesk()
    ? cdHead('Settings', 'Your profile, what new clients get, and your account')
    : `<h2 class="sec-h pg-t st-title">Settings</h2>`;
  return stPage(coSetSecs(), head);
}

function coSetMe() {
  const on = coachingOn(),
    page = CG.page || null,
    name = P.coachName || (page && page.name) || '';
  return (
    stGroup(
      'You',
      [
        on &&
          stRowHtml(
            'Photo',
            'Shown at the top of each conversation in your clients’ apps',
            `<span id="setPh">${pgPhotoHtml((page && page.photo) || '', name || 'You')}</span>${stBtn('setPhoto', page && page.photo ? 'Change' : 'Add a photo')}${page && page.photo ? stBtn('setPhotoX', 'Remove') : ''}`,
            'stPhoto',
          ),
        stRowHtml(
          'Your name',
          'As clients see it',
          `<input class="inp" id="setName" maxlength="40" value="${esc(stVal('setName', name))}" autocomplete="off" data-on="stDraft" data-save="setName" aria-label="Your name, as clients see it">`,
          'stName',
        ),
      ],
      on ? 'Your photo is cut to a small square on this device before it is stored.' : '',
    ) +
    (on
      ? stGroup(
          'Your page',
          page
            ? [
                stRowHtml(
                  'Address',
                  esc(cgPageLink(page.slug)),
                  stBtn('cgPageCopy', ic('copy') + ' Copy link') + stBtn('csShare', ic('send') + ' Share'),
                  'stSlug',
                ),
                stRowHtml(
                  'Taking applications',
                  page.open ? 'People can apply from your page' : 'Your page is up; the Apply button is hidden',
                  stSwitch('setPgOpen', page.open, 'Taking applications'),
                  'stOpen',
                ),
                stRowHtml(
                  'Your colour',
                  'Beside your name in your clients’ apps',
                  `<input class="st-col" type="color" id="setBrand" value="${esc(page.brand || '#0f3d2e')}" data-save="setBrand" aria-label="Your colour">`,
                  'stBrand',
                ),
                stLink('cgPage', 'About you, what you offer, how it works', 'The words on your page', 'Edit'),
              ]
            : [
                stLink(
                  'cgPage',
                  'Set up your page',
                  'A short page people reach from a link, in your bio for example. They read it and apply; you choose who to take on.',
                ),
              ],
        )
      : '')
  );
}
/* Get set up shown or hidden on the dashboard, changed where it stands */
A.stSetupFlip = () => {
  if (CO.setupHide) delete CO.setupHide;
  else CO.setupHide = 1;
  saveCO();
  stOk('stSetup');
};
function coSetNew() {
  const st = CO.starter || {},
    k = ckSendOf(CO.ckSend),
    pk = typeof pkgList === 'function' ? pkgList() : [],
    nf = CO.newForm || {};
  if (FORMS === null) formsLoad().then(() => S.tab === 'settings' && render());
  const formPick = (kind, id) =>
    `<select class="inp st-sel" id="${id}" data-save="setNewForm" data-kind="${kind}" aria-label="Which form">${formsOf(
      kind,
    )
      .map(f => `<option value="${f.id}" ${nf[kind] === f.id ? 'selected' : ''}>${esc(f.title)}</option>`)
      .join(
        '',
      )}<option value="" ${formsOf(kind).some(f => f.id === nf[kind]) ? '' : 'selected'}>Ember's starter: ${esc(FORM_STARTERS[kind].title)}</option></select>`;
  return (
    stGroup('', [
      ahAny()
        ? stLink('ahAll', 'Set up each area', 'What Sales and the other areas need to work for you, and what is done')
        : '',
      stLink(
        'coachSetup',
        CO.starter ? 'Run the set-up again' : 'Run the set-up',
        'Describe your coaching and Ember AI drafts your welcome, forms and a first phase for you to check',
      ),
      AI.sample
        ? stLink(
            'ctxOpen',
            'Set up from what you already use',
            'Your own forms, welcome pack, guides and links, from files, a Google Sheet or pasted text',
          )
        : '',
      csSetupLeft()
        ? stRowHtml(
            'Get set up on Coach Command',
            'Your first things to do, until each is done',
            stSwitch('stSetupFlip', !CO.setupHide, 'Show Get set up on Coach Command'),
            'stSetup',
          )
        : '',
    ]) +
    stGroup('When someone becomes your client', [
      stRowHtml(
        'Welcome message',
        'Sent in your conversation, in your words',
        stSwitch('setStarter', !!st.msg || SET.d.setHello != null, 'Welcome message', 'data-k="msg"'),
        'stHello',
      ),
      st.msg || SET.d.setHello != null
        ? `<div class="st-r st-full"><textarea class="inp" id="setHello" rows="3" maxlength="600" placeholder="Welcome. Here is how we will work together." data-on="stDraft" data-save="setHello" aria-label="Your welcome message">${esc(stVal('setHello', st.msg))}</textarea></div>`
        : '',
      stRowHtml(
        'Send your consultation form',
        'Answered once, before you start',
        stSwitch('setStarter', !!st.consult, 'Send your consultation form', 'data-k="consult"'),
        'stConsult',
      ),
      st.consult ? stRowHtml('Consultation form', '', formPick('consult', 'setCsForm'), 'stCsForm') : '',
      stRowHtml(
        'Start a phase',
        pk.length ? 'Coaching laid out by day' : 'You have no phases yet. Build one in the Library.',
        pk.length
          ? `<select class="inp st-sel" id="setPkg" data-save="setPkg" aria-label="Start a phase"><option value="">None</option>${pk.map(x => `<option value="${x.id}" ${st.pkg === x.id ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select>`
          : '',
        'stPkg',
      ),
      st.pkg && pk.some(x => x.id === st.pkg)
        ? stRowHtml(
            'It starts',
            '',
            segHtml(
              'pkgWhen',
              [
                ['now', 'The day they join'],
                ['mon', 'The Monday after'],
              ],
              st.pkgWhen === 'mon' ? 'mon' : 'now',
            ),
          )
        : '',
    ]) +
    stGroup(
      'Weekly check-in',
      [
        stRowHtml(
          'Start them on it',
          '',
          stSwitch('setStarter', !!st.ck, 'Start them on the weekly check-in', 'data-k="ck"'),
          'stCk',
        ),
        st.ck && stRowHtml('Form', '', formPick('checkin', 'setCkForm'), 'stCkForm'),
        st.ck &&
          stRowHtml(
            'Ready on',
            '',
            `<select class="inp st-sel" id="setCkWd" data-save="setCk" aria-label="Day">${CK_DAYS.map((d, i) => `<option value="${i}" ${i === ckNewDay(CO.ckSend) ? 'selected' : ''}>${d}</option>`).join('')}</select><input class="inp st-tm" type="time" id="setCkTm" value="${k.tm}" data-save="setCk" aria-label="Time">`,
            'stCkWhen',
          ),
        st.ck &&
          stRowHtml(
            'Send it for me',
            'Your ready message goes at that time where they are, even when Ember is closed',
            stSwitch('setCkSw', k.auto.on, 'Send it for me', 'data-k="auto"'),
            'stCkAuto',
          ),
        st.ck &&
          k.auto.on &&
          `<div class="st-r st-full"><textarea class="inp" id="setCkAutoT" rows="2" maxlength="600" data-on="stDraft" data-save="setCk" aria-label="Your message when it is ready">${esc(stVal('setCkAutoT', k.auto.text))}</textarea></div>`,
        st.ck &&
          stRowHtml(
            'Remind them if it is not in',
            'Sent once',
            `${k.late.on ? `<select class="inp st-sel" id="setCkLateN" data-save="setCk" aria-label="When to remind them">${[1, 2, 3].map(n => `<option value="${n}" ${n === k.late.n ? 'selected' : ''}>After ${n} day${n === 1 ? '' : 's'}</option>`).join('')}</select>` : ''}${stSwitch('setCkSw', k.late.on, 'Remind them if it is not in', 'data-k="late"')}`,
            'stCkLate',
          ),
        st.ck &&
          k.late.on &&
          `<div class="st-r st-full"><textarea class="inp" id="setCkLateT" rows="2" maxlength="600" data-on="stDraft" data-save="setCk" aria-label="Your reminder">${esc(stVal('setCkLateT', k.late.text))}</textarea></div>`,
        stLink('cfForms', 'Your forms', 'Write and change your check-in and consultation forms'),
      ],
      '{name} in a message becomes their first name. To change one client’s check-in, open the client, then Check-ins.',
    )
  );
}
function coSetMsg() {
  const on = coachingOn(),
    slots = (SL.list || []).filter(s => !s.link_id && Date.parse(s.starts_at) > Date.now()).length;
  return (
    stGroup(
      'Messages',
      [
        pushAcct() &&
          stLink(
            'stGo',
            'Notifications',
            'When a client messages you, and everything else',
            pushLine(),
            'data-sec="notif"',
          ),
        stLink(
          'coHours',
          'When you reply',
          'Shown to clients at the top of your conversation',
          esc(CO.hours ? 'Set' : 'Not set'),
        ),
        stLink(
          'snips',
          'Saved replies',
          'Lines you send often, a tap away when you reply',
          String((CO.snips || []).length),
        ),
        mailAcct() &&
          stLink(
            'stGo',
            'Email sender',
            'How your emails are signed, and where they come from',
            esc(mailLine()),
            'data-sec="mail"',
          ),
      ],
      '',
    ) +
    (on
      ? stGroup('Calls', [
          stLink(
            'coSlots',
            'Times for calls',
            'Clients book one of your open times. Nobody sees who else has booked.',
            slots ? slots + ' open' : 'None open',
          ),
          Store.durable &&
            stLink(
              'calFeed',
              'Your calendar in Google',
              'Calls, check-ins due and what you put off, in Google Calendar, Apple or Outlook',
              CO.feed ? 'On' : 'Off',
            ),
        ])
      : '')
  );
}
function coSetAI() {
  const rules = auRules().filter(r => r.enabled).length,
    wait = auRuns().filter(r => r.state === 'pending' || r.state === 'drafting').length;
  return (
    stGroup(
      'Ember AI',
      [
        stRowHtml('How you write', 'Ember AI follows this when it drafts a reply or a message for you', '', 'stTone'),
        `<div class="st-r st-full"><textarea class="inp" id="setTone" rows="3" maxlength="400" placeholder="Short and direct. First names. I never use exclamation marks. I always end with one thing to focus on." data-on="stDraft" data-save="setTone" aria-label="How you write">${esc(stVal('setTone', CO.tone))}</textarea></div>`,
        ...aiAllowanceRows(),
      ],
      'Ember AI prepares and you send: nothing it writes goes out by itself.',
    ) +
    aiMemoryGroup() +
    stGroup('Automations', [
      stLink(
        'coRules',
        'Your rules',
        'A rule acts when something happens: your message, a reminder, a form, a habit or a lesson',
        rules + ' on' + (wait ? ', ' + wait + ' waiting' : ''),
      ),
    ])
  );
}
function coSetPlan() {
  const on = coachingOn(),
    lib = LIB.items || [],
    files = lib.filter(it => it.kind === 'file'),
    mb = files.reduce((n, it) => n + ((it.body || {}).size || 0), 0) / 1048576,
    pc = planIsOn() ? PAY.plan.coach || {} : null;
  return (
    (pc
      ? stGroup(
          'Your Ember plan',
          [
            stLink(
              'payPlan',
              pc.tier && pc.status !== 'ended' ? esc(planName(pc.tier)) : 'Choose a plan',
              esc(coachPlanLine(pc, payDay).line),
            ),
            stRowHtml(
              'Clients on your plan',
              'Invitations not yet accepted count; sample clients never do',
              `<span class="st-v">${esc(clientsWords(pc.used, PAY.plan.limits ? pc.limit : null))}</span>`,
            ),
          ],
          'Your clients have Premium included.',
        )
      : '') +
    (on
      ? stGroup('Storage', [
          stRowHtml(
            'Files uploaded',
            'PDFs and pictures, up to 25 MB each. Only you and the clients you send a file to can open it.',
            `<span class="st-v">${files.length} of 300${files.length ? ' · ' + r1(mb) + ' MB' : ''}</span>`,
          ),
        ])
      : '') +
    (PAY.srv
      ? stGroup(
          'Payments from clients',
          [
            PAY.srv.set_up
              ? stLink(
                  'payHome',
                  'Stripe',
                  'A client pays you directly through your own Stripe account',
                  `<span class="pill ${PAY.srv.ready ? 'good' : 'gold'}">${PAY.srv.ready ? 'Ready' : PAY.srv.connected ? 'Finish setting up' : 'Not connected'}</span>`,
                )
              : stRowHtml('Stripe', 'Payments from clients are coming later', ''),
          ],
          'Ember never holds the money.',
        )
      : '')
  );
}
function coSetClients() {
  const samples = clientList().filter(c => c.kind === 'sample').length;
  return (
    stGroup('Clients', [
      stRowHtml(
        'Sample clients',
        'Invented clients with made-up figures, so you can see every screen working. Always marked Sample.',
        stSwitch(samples ? 'coDropSamples' : 'coDemoOn', !!samples, 'Sample clients'),
        'stSamples',
      ),
      guided() &&
        stLink(
          'attnOpen',
          'Who needs you',
          (s =>
            `Quiet after ${s.quiet} days · ${s.missed} check-in${s.missed === 1 ? '' : 's'} missed · under ${s.sess}% of sessions`)(
            attnCfg(),
          ),
        ),
      coDesk() && stLink('setCols', 'Columns in the clients table', 'Choose what each row shows'),
      stLink('mvOpen', 'Move clients from another app', 'Trainerize, Kahunas, 1Fit and others, from a file you export'),
      // a coach as their own client (cgOwn in 08l-coaching.js): here too, since Add a client is shut with a full plan
      coachingOn() &&
        (ownClient() || !hasCoach()) &&
        stLink(
          'cgSelf',
          'Be your own client',
          ownClient()
            ? 'You are your own client, marked You. Switch to Me to see what a client sees'
            : 'See what your clients see, in your own diary. Never counts toward your plan',
        ),
      coachingOn() &&
        stLink('fmOpen', 'Former clients', 'People whose coaching has ended: their name, the dates and your notes'),
      teamOn() && stLink('tmGo', 'Team', 'Coaches who work with you, and the clients who chose to share with you'),
    ]) +
    stGroup(
      'Your data',
      [
        stLink('coExport', 'Export your work', 'Clients, notes, programmes and forms, as files'),
        `<a class="st-r st-a" href="privacy.html" target="_blank" rel="noopener"><span class="st-k"><b>Privacy notice</b></span>${ic('chev-r')}</a>`,
      ],
      'What you keep about a client (tags, goals, notes) stays in your own account and is never sent to them. You see only what each client switched on.',
    )
  );
}
function coSetAcct() {
  return stGroup('', [
    Store.account
      ? stRowHtml('Signed in as', `<span class="st-mail">${esc(Store.account)}</span>`, '')
      : stRowHtml('Account', 'This device only', ''),
    Store.account && stLink('setPassword', 'Change password'),
    tuOn() && stLink('tuOpen', 'Take the tour', tuLine()),
    stLink('modeToggle', 'Open my own view', 'Your own diary, training and progress'),
    openInRow(),
    feedbackOn() &&
      stLink('feedback', 'Report a problem', 'Something not right, or an idea. It goes to the people who build Ember'),
    ecAdminRow(),
    mtAdminRow(),
    aiAdminRow(),
    rpAdminRow(),
    wpAdminRow(),
    slnAdminRow(),
    snAdminRow(),
    mqAdminRow(),
    mhAdminRow(),
    mnAdminRow(),
    Store.account && stLink('signOut', 'Sign out'),
    Store.account &&
      `<button class="st-r st-a st-bad" data-act="deleteAccount"><span class="st-k"><b>Delete account</b><small>Removes your clients’ links to you, your library and your files</small></span>${ic('chev-r')}</button>`,
  ]);
}

/* where a coach lands on opening Ember (coachFirst in 08-coach.js) */
STV.setOpenIn = el => {
  if (el.value === 'last') P.openIn = 'last';
  else delete P.openIn;
  saveProfile();
  stOk('stOpenIn');
};
/* the Settings row, the same in a coach's settings and in their own */
const openInRow = () =>
  amCoach()
    ? stRowHtml(
        'Open Ember in',
        'Where you land when you sign in or open the app',
        `<select class="inp st-sel" id="setOpenIn" data-save="setOpenIn" aria-label="Open Ember in"><option value="">Coach view</option><option value="last" ${P.openIn === 'last' ? 'selected' : ''}>Where I left off</option></select>`,
        'stOpenIn',
      )
    : '';
/* ---------- saving ---------- */
/* one save of the name at a time, in the order they were made, so a quick change back is not overtaken */
let stNameQ = Promise.resolve();
STV.setName = el => {
  const name = (el.value || '').trim().slice(0, 40);
  if (!name) return toast('Add your name.');
  stDone('setName');
  stNameQ = stNameQ.then(() => stNameSave(name)).catch(() => {});
};
async function stNameSave(name) {
  if (name === (P.coachName || '') && (!coachingOn() || !CG.page || CG.page.name === name)) return;
  P.coachName = name;
  saveProfile();
  // a coach with a page: the name on it, and beside it in each client's app, follows
  if (coachingOn() && CG.page && CG.page.name !== name) {
    try {
      await setPageSave({ name });
    } catch (e) {
      return toast(cgWhy(e));
    }
  }
  stOk('stName');
}
STV.setBrand = async el => {
  if (!CG.page || !/^#[0-9a-f]{6}$/i.test(el.value)) return;
  try {
    await setPageSave({ brand: el.value });
    stOk('stBrand');
  } catch (e) {
    toast(cgWhy(e));
  }
};
A.setPgOpen = async () => {
  if (!CG.page) return;
  try {
    await setPageSave({ open: !CG.page.open });
    stOk('stOpen');
  } catch (e) {
    toast(cgWhy(e));
  }
};
/* switching the welcome, the consultation or the check-in for new clients on or off */
A.setStarter = ({ k }) => {
  if (!CO.starter) {
    // first time: the clients already here are not new
    CO.welcomed = CO.welcomed || {};
    for (const l of CG.clients || []) if (l.client_id) CO.welcomed[l.id] = 1;
  }
  const st = { ...(CO.starter || {}) };
  if (k === 'msg') {
    if (st.msg || SET.d.setHello != null) {
      st.msg = '';
      stDone('setHello');
    } else SET.d.setHello = ''; // opens the box to write it in; saved when it is left
  } else st[k] = !st[k];
  CO.starter = st;
  saveCO();
  stOk(k === 'msg' ? 'stHello' : k === 'ck' ? 'stCk' : 'stConsult');
  if (k === 'msg' && SET.d.setHello === '') setTimeout(() => $('#setHello') && $('#setHello').focus(), 30);
};
STV.setHello = el => {
  const msg = (el.value || '').trim().slice(0, 600);
  stDone('setHello');
  CO.starter = { ...(CO.starter || {}), msg };
  saveCO();
  stOk('stHello');
};
STV.setNewForm = el => {
  const kind = el.dataset.kind;
  CO.newForm = { ...(CO.newForm || {}) };
  if (el.value) CO.newForm[kind] = el.value;
  else delete CO.newForm[kind];
  saveCO();
  stOk(kind === 'consult' ? 'stCsForm' : 'stCkForm');
};
STV.setPkg = el => {
  const st = { ...(CO.starter || {}) };
  if (el.value) st.pkg = el.value;
  else delete st.pkg;
  CO.starter = st;
  saveCO();
  stOk('stPkg');
};
/* the check-in each new client gets: when, and the two messages */
A.setCkSw = ({ k }) => {
  const s = ckSendOf(CO.ckSend);
  s[k] = { ...s[k], on: !s[k].on };
  CO.ckSend = { ...s, wd: ckNewDay(CO.ckSend) };
  saveCO();
  stOk(k === 'auto' ? 'stCkAuto' : 'stCkLate');
};
STV.setCk = () => {
  const s = ckSendOf(CO.ckSend),
    tm = $('#setCkTm') ? $('#setCkTm').value : s.tm,
    at = $('#setCkAutoT'),
    lt = $('#setCkLateT');
  if (!CK_TM.test(tm || '')) return toast('Choose a time, such as 09:00.');
  if (at && !at.value.trim()) return toast('Write the message, or switch it off.');
  if (lt && !lt.value.trim()) return toast('Write the reminder, or switch it off.');
  CO.ckSend = {
    tm,
    wd: $('#setCkWd') ? clamp(r0(num($('#setCkWd').value)), 0, 6) : ckNewDay(CO.ckSend),
    auto: { ...s.auto, ...(at ? { text: at.value.trim().slice(0, 600) } : {}) },
    late: {
      ...s.late,
      ...($('#setCkLateN') ? { n: clamp(r0(num($('#setCkLateN').value)), 1, 3) } : {}),
      ...(lt ? { text: lt.value.trim().slice(0, 600) } : {}),
    },
  };
  stDone('setCkAutoT');
  stDone('setCkLateT');
  saveCO();
  stOk('stCkWhen');
};
STV.setTone = el => {
  CO.tone = (el.value || '').trim().slice(0, 400);
  stDone('setTone');
  saveCO();
  stOk('stTone');
};

/* the page as it stands with one thing changed, saved, and sent on to each client as the page's own save does.
   With no page yet (a photo added first), one is made at an address from their name, closed to applications,
   as the coach's first run does; they open it when they are ready. */
async function setPageSave(patch) {
  const api = await cgApi(),
    p = CG.page || {
      name: P.coachName || '',
      slug: '',
      open: false,
    },
    page = {
      name: p.name,
      slug: p.slug,
      about: p.about || '',
      offers: p.offers || '',
      how: p.how || '',
      book: p.book || '',
      brand: p.brand || '#0f3d2e',
      open: !!p.open,
      photo: p.photo || '',
      ...patch,
    };
  if (!page.name) throw Object.assign(new Error('name'), { why: 'Add your name first.' });
  if (CG.page) await api.savePage(page);
  else {
    const base = slugFrom(page.name) || 'coach';
    let ok = false;
    for (let i = 0; i < 6 && !ok; i++) {
      const slug = i ? (base.slice(0, 25) + '-' + (i + 1)).replace(/--+/g, '-') : base;
      if (!slugOk(slug)) continue;
      try {
        await api.savePage({ ...page, slug });
        ok = true;
      } catch (e) {
        if (!(e && e.code === 'taken')) throw e;
      }
    }
    if (!ok) throw Object.assign(new Error('taken'), { why: 'Set up your page first, with an address of your own.' });
  }
  CG.page = await api.myPage();
  for (const l of CG.clients.filter(x => x.client_id && x.status !== 'invited'))
    await api
      .assign(l.id, 'brand', {
        name: page.name,
        colour: page.brand,
        slug: page.open ? page.slug : '',
        photo: page.photo || '',
      })
      .catch(() => {});
}
const setWhy = e => (e && e.why) || (e && e.code ? cgWhy(e) : 'That picture could not be read. Try a JPEG or a PNG.');
A.setPhoto = async () => {
  if (!CG.page && !(P.coachName || '').trim()) return toast('Add your name first.');
  const file = await pickFile('image/jpeg,image/png,image/webp');
  if (!file) return;
  try {
    const got = await squarePhoto(file);
    if (!photoOk(got)) throw new Error('size');
    await setPageSave({ photo: got });
    stOk('stPhoto');
  } catch (e) {
    toast(setWhy(e));
  }
};
A.setPhotoX = async () => {
  if (!CG.page) return;
  try {
    await setPageSave({ photo: '' });
    stOk('stPhoto');
  } catch (e) {
    toast(cgWhy(e));
  }
};
A.setNotify = async () => {
  await A.chNotify(null, null);
  stOk('stNotify');
};
A.setCols = () => {
  A.tab({ tab: 'clients' });
  setTimeout(() => A.cdColsPick(), 60);
};
