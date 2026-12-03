/* ================= a coach's settings: one place for everything they set up =================
   Until now each of these was reached from somewhere different: the page from the side bar, the tone from a
   draft, saved replies from a reply, sample clients from a banner. This page gathers them. Each card says how
   things stand and opens the screen that changes it; the name and the photo are changed here directly.
   Nothing new is stored: every card reads what its own feature already keeps. */
const setRow = (label, value) =>
  `<div class="between small set-r"><span class="muted">${label}</span><span class="set-v">${value}</span></div>`;
const setCard = (id, title, rows, buttons, note = '') =>
  `<section class="card stack set-c" id="${id}"><h2>${title}</h2><div>${rows}</div>${buttons ? `<div class="row set-b">${buttons}</div>` : ''}${note ? `<p class="tiny muted">${note}</p>` : ''}</section>`;
const setBtn = (act, label, icon = '', data = '') =>
  `<button class="btn sm ghost" data-act="${act}" ${data}>${icon ? ic(icon) + ' ' : ''}${label}</button>`;
const setOn = yes => `<span class="pill ${yes ? 'good' : ''}">${yes ? 'On' : 'Off'}</span>`;
/* what is being typed is kept as it is typed: the page is drawn again whenever a message arrives */
const SET = { name: null };
I.setName = el => {
  SET.name = el.value;
};
function coSettings() {
  const on = coachingOn(),
    page = CG.page || null,
    name = P.coachName || (page && page.name) || '',
    starter = CO.starter || null,
    forms = Object.keys(CO.forms || {}).length,
    rules = auRules().filter(r => r.enabled).length,
    slots = (SL.list || []).filter(s => !s.link_id && Date.parse(s.starts_at) > Date.now()).length,
    lib = LIB.items || [],
    files = lib.filter(it => it.kind === 'file'),
    filesMb = files.reduce((n, it) => n + ((it.body || {}).size || 0), 0) / 1048576,
    samples = clientList().filter(c => c.kind === 'sample').length,
    live = clientList().filter(c => c.kind === 'live').length;
  if (on && SL.list === null) slotsLoad();
  if (on && LIB.items === null) libLoad();
  const out = [];
  // who they are, to their clients
  out.push(
    setCard(
      'setYou',
      'You',
      `<div class="row set-me"><span id="setPh">${pgPhotoHtml((page && page.photo) || '', name || 'You')}</span><div class="stack" style="gap:6px;min-width:0;flex:1"><label class="f" style="margin:0">Your name, as clients see it<input class="inp" id="setName" maxlength="40" value="${esc(SET.name == null ? name : SET.name)}" autocomplete="off" data-on="setName"></label></div></div>
      ${on ? `<div class="row" style="gap:14px;flex-wrap:wrap;margin-top:10px"><button class="link" data-act="setPhoto">${page && page.photo ? 'Change your photo' : 'Add a photo'}</button>${page && page.photo ? `<button class="link" data-act="setPhotoX">Remove it</button>` : ''}</div>` : ''}`,
      `<button class="btn sm" data-act="setNameSave" id="setNameGo" style="width:auto">Save name</button>`,
      on
        ? 'Your photo shows at the top of each conversation and on the chat button in your clients’ apps. It is cut to a small square before it is stored.'
        : '',
    ),
  );
  if (on) {
    out.push(
      setCard(
        'setPage',
        'Your page',
        page
          ? setRow('Address', `<b>${esc(page.slug)}</b>`) +
              setRow(
                'Applications',
                `<span class="pill ${page.open ? 'good' : ''}">${page.open ? 'Open' : 'Closed'}</span>`,
              ) +
              setRow('Your colour', `<i class="set-sw" style="background:${esc(page.brand || '#0f3d2e')}"></i>`)
          : `<p class="small muted">A short page people reach from a link, in your bio for example. They read it and apply; you choose who to take on.</p>`,
        setBtn('cgPage', page ? 'Edit your page' : 'Set up your page', 'flag') +
          (page ? setBtn('cgPageCopy', 'Copy your link', 'copy') + setBtn('csShare', 'Share it', 'send') : ''),
      ),
    );
    out.push(
      setCard(
        'setNew',
        'For each new client',
        setRow('A welcome message', starter && starter.msg ? '<b>Written</b>' : '<span class="muted">None</span>') +
          setRow('Start them on the weekly check-in', setOn(!!(starter && starter.ck))) +
          setRow('Send your consultation form', setOn(!!(starter && starter.consult))) +
          setRow(
            'Start a package',
            starter && starter.pkg && typeof pkgList === 'function' && pkgList().some(x => x.id === starter.pkg)
              ? `<b>${esc(pkgList().find(x => x.id === starter.pkg).title)}</b>`
              : '<span class="muted">None</span>',
          ),
        setBtn('cgPage', 'Change', 'edit'),
        'Sent once, when someone first becomes your client. It is set with your page.',
      ),
    );
    out.push(
      setCard(
        'setForms',
        'Check-ins and forms',
        setRow('Your forms', `<b>${forms || 'Ember’s starters'}</b>`) +
          setRow('Saved replies', `<b>${(CO.snips || []).length}</b>`) +
          setRow('Waiting for your reply', `<b>${cdToAnswer()}</b>`) +
          setRow(
            'New check-ins send themselves',
            (() => {
              const k = ckSendOf(CO.ckSend);
              return `<b>${k.auto.on ? CK_DAYS[ckNewDay(CO.ckSend)] + 's at ' + k.tm + (k.late.on ? ', reminder after ' + k.late.n + ' day' + (k.late.n === 1 ? '' : 's') : '') : 'Off'}</b>`;
            })(),
          ),
        setBtn('cfForms', 'Your forms', 'pen') +
          setBtn('snips', 'Saved replies', 'chat') +
          setBtn('tab', 'Open Check-ins', 'edit', 'data-tab="inbox"'),
        'Each client has their own form, how often, on which day and at what time: open a client, then Check-ins. Your ready message and reminder go in your own words even when Ember is closed, and new clients get what you chose last.',
      ),
    );
    out.push(
      setCard(
        'setHabits',
        'Habits',
        setRow('Saved habits', `<b>${(CO.hlib || []).length}</b>`) +
          setRow('In the library', `<b>${HABIT_LIB.length}</b>`),
        setBtn('coHabitLib', 'Saved habits', 'check') + setBtn('hbsOpen', 'All habits', 'chart'),
        "Set a client's habits from their page, or one habit for several clients from the Habits page. Save one in the habit form to use it with others.",
      ),
    );
    out.push(
      setCard(
        'setAI',
        'Ember AI',
        setRow(
          'How you write',
          CO.tone
            ? `<span class="ell" style="max-width:220px;display:inline-block;vertical-align:bottom">${esc(CO.tone)}</span>`
            : '<span class="muted">Not described yet</span>',
        ) + setRow('Requests a day', `<b>${AI_DAILY}</b>`),
        setBtn('coToneEdit', CO.tone ? 'Change how you write' : 'Describe how you write', 'spark'),
        'Ember AI prepares and you send: nothing it writes goes out by itself. Drafts follow the style you describe.',
      ),
    );
    out.push(
      setCard(
        'setRules',
        'Automations',
        setRow('Rules switched on', `<b>${rules}</b>`) +
          setRow(
            'Waiting for you',
            `<b>${auRuns().filter(r => r.state === 'pending' || r.state === 'drafting').length}</b>`,
          ) +
          setRow('Sent so far', `<b>${auRuns().filter(r => r.state === 'sent').length}</b>`),
        setBtn('coRules', 'Your rules', 'bolt'),
        'A rule acts when something happens: your message, a reminder, a form, a habit or a lesson. Ember AI drafts wait for you.',
      ),
    );
    out.push(
      setCard(
        'setCalls',
        'Calls',
        setRow('Open times you have put up', `<b>${slots}</b>`),
        setBtn('coSlots', 'Times for calls', 'clock'),
        'Clients book one of your open times from their Coach space. Nobody sees who else has booked.',
      ),
    );
    out.push(
      setCard(
        'setNotify',
        'Messages',
        notifyCan()
          ? setRow('Notifications on this computer', setOn(notifyOn()))
          : setRow('Notifications', '<span class="muted">Not available in this browser</span>'),
        (notifyCan()
          ? `<button class="btn sm ghost" data-act="setNotify">${notifyOn() ? 'Switch off' : 'Switch on'}</button>`
          : '') + setBtn('tab', 'Open Messages', 'chat', 'data-tab="msgs"'),
        'While Ember is open in a tab, a new message shows who wrote and the first line. A message does not reach a closed app yet.',
      ),
    );
    if (planIsOn()) {
      const pc = PAY.plan.coach || {};
      out.push(
        setCard(
          'setPlan',
          'Your Ember plan',
          setRow(
            'Plan',
            pc.tier && pc.status !== 'ended'
              ? `<b>${esc(PLANS[pc.tier].name)}</b>`
              : '<span class="muted">None yet</span>',
          ) +
            setRow('Clients', `<b>${esc(clientsWords(pc.used, PAY.plan.limits ? pc.limit : null))}</b>`) +
            setRow('Status', esc(coachPlanLine(pc, payDay).line)),
          setBtn('payPlan', 'Your plan', 'card'),
          'Invitations not yet accepted count as clients; sample clients never do. Your clients have Premium included.',
        ),
      );
    }
    if (PAY.srv)
      out.push(
        setCard(
          'setPay',
          'Payments',
          setRow(
            'Stripe',
            PAY.srv.set_up
              ? `<span class="pill ${PAY.srv.ready ? 'good' : 'gold'}">${PAY.srv.ready ? 'Ready to take payments' : PAY.srv.connected ? 'Finish setting up' : 'Not connected'}</span>`
              : '<span class="muted">Not switched on for Ember yet</span>',
          ),
          PAY.srv.set_up ? setBtn('payHome', 'Payments', 'card') : '',
          'A client pays you directly through your own Stripe account. Ember never holds the money.',
        ),
      );
    out.push(
      setCard(
        'setLib',
        'Library and files',
        setRow('In your vault', `<b>${lib.filter(it => !isFood(it) && !isExVideo(it)).length}</b>`) +
          setRow('Recipes, books and menus', `<b>${lib.filter(it => isFood(it) && it.kind !== 'file').length}</b>`) +
          setRow('Files uploaded', `<b>${files.length} of 300</b>${files.length ? ' · ' + r1(filesMb) + ' MB' : ''}`),
        setBtn('tab', 'Vault', 'db', 'data-tab="vault"') +
          setBtn('tab', 'Recipes and menus', 'fork', 'data-tab="recipes"') +
          setBtn('ktUploadVault', 'Upload a file', 'upload'),
        'PDFs and pictures, up to 25 MB each. Only you and the clients you send a file to can open it.',
      ),
    );
    out.push(grSettingsCard());
  }
  out.push(
    setCard(
      'setTable',
      'Clients',
      setRow('Clients with their own account', `<b>${live}</b>`) +
        setRow('Sample clients', samples ? `<b>${samples}</b> shown` : '<span class="muted">Hidden</span>'),
      (coDesk() ? setBtn('setCols', 'Columns in the table', 'menu') : '') +
        (samples ? setBtn('coDropSamples', 'Hide the samples', '') : setBtn('coDemoOn', 'Show sample clients', '')) +
        (on ? setBtn('cgInvite', 'Invite a client', 'link') : '') +
        setBtn('mvOpen', 'Move clients from another app', 'swap'),
      'Sample clients are invented, with made-up figures, a sample diary and sample check-ins, so you can see every screen working. They are always marked Sample.',
    ),
  );
  out.push(
    setCard(
      'setData',
      'Your data',
      setRow('What you keep about clients', '<b>Tags, goals, notes, the record of changes</b>') +
        setRow('What clients share', '<b>Only what each one switched on</b>'),
      setBtn('coExport', 'Export your work', 'book') +
        `<a class="btn sm ghost" href="privacy.html" target="_blank" rel="noopener">Privacy notice</a>`,
      'What you keep about a client stays in your own account and is never sent to them.',
    ),
  );
  out.push(
    setCard(
      'setAcct',
      'Account',
      (Store.account
        ? setRow(
            'Signed in as',
            `<b class="ell" style="max-width:230px;display:inline-block;vertical-align:bottom">${esc(Store.account)}</b>`,
          )
        : setRow('Account', '<span class="muted">This device only</span>')) +
        setRow('You are in', '<b>The coach view</b>'),
      setBtn('modeToggle', 'Open my own view', 'swap') +
        (Store.account ? setBtn('setPassword', 'Change password', 'lock') + setBtn('signOut', 'Sign out', '') : ''),
      Store.account
        ? 'Deleting your account is under My view, You. It removes your clients’ links to you, your library and your files.'
        : '',
    ),
  );
  const head = coDesk()
    ? cdHead('Settings', 'Everything you set up as a coach, in one place')
    : `<div class="between"><h2 class="sec-h" style="font-size:22px">Settings</h2></div>`;
  return `${head}<div class="set-grid">${out.join('')}</div>`;
}
A.setNameSave = async () => {
  const name = ($('#setName').value || '').trim().slice(0, 40);
  if (!name) return toast('Add your name.');
  const go = $('#setNameGo');
  go.disabled = true;
  P.coachName = name;
  SET.name = null;
  saveProfile();
  // a coach with a page: the name on it, and beside it in each client's app, follows
  if (coachingOn() && CG.page && CG.page.name !== name) {
    try {
      await setPageSave({ name });
    } catch (e) {
      go.disabled = false;
      return toast(cgWhy(e));
    }
  }
  render();
  toast('Saved.', 'good');
};
/* the page as it stands with one thing changed, saved, and sent on to each client as the page's own save does */
async function setPageSave(patch) {
  const api = await cgApi(),
    p = CG.page,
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
  await api.savePage(page);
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
A.setPhoto = async () => {
  if (!CG.page)
    return toast('Your photo is kept with your page. Set the page up first, and add the photo there.', '', {
      label: 'Set it up',
      act: 'cgPage',
    });
  const file = await pickFile('image/jpeg,image/png,image/webp');
  if (!file) return;
  try {
    const got = await squarePhoto(file);
    if (!photoOk(got)) throw new Error('size');
    await setPageSave({ photo: got });
    render();
    toast('Photo saved. Your clients see it at the top of your conversation.', 'good');
  } catch (e) {
    toast(e && e.code ? cgWhy(e) : 'That picture could not be read. Try a JPEG or a PNG.');
  }
};
A.setPhotoX = async () => {
  if (!CG.page) return;
  try {
    await setPageSave({ photo: '' });
    render();
    toast('Photo removed.');
  } catch (e) {
    toast(cgWhy(e));
  }
};
A.setNotify = async () => {
  await A.chNotify(null, null);
  render();
};
A.setCols = () => {
  A.tab({ tab: 'clients' });
  setTimeout(() => A.cdColsPick(), 60);
};
