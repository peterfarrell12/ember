/* ---------- account: sign in with an emailed link, sign out, move a device's diary into the account ---------- */
/* Consent is no longer asked for on the sign-in form: creating an account says only that the Terms apply and
   the Privacy notice has been read. Health information has a screen of its own straight after sign-in, the AI
   features ask the first time one is used, and emails about Ember are an unticked choice under You (all in
   08x-onboard.js). An account made before that split agreed to all of it with one tick here; that record
   (ember:consent on the device, then meta/consent on the account) still stands. */
const termsHtml = () =>
  `<p class="tiny muted si-terms">By creating an account you agree to the <a class="link" href="./terms.html" target="_blank" rel="noopener">Terms</a> and have read the <a class="link" href="./privacy.html" target="_blank" rel="noopener">Privacy notice</a>.</p>`;
/* Once signed in, note on the account the consent an older sign-in form left on this device. */
function recordConsent() {
  const c = LS.get('ember:consent');
  if (!Store.durable || !c || LS.get('ember:consent-noted:' + Store.uid) === c.v) return;
  if (!CONSENT) {
    Store.put('meta', 'consent', c);
    CONSENT = c;
  }
  LS.set('ember:consent-noted:' + Store.uid, c.v);
}
/* What the account is for, in one line: shown wherever an account is made or signed in to. */
const SI_WHY_ACCOUNT =
  'Your account keeps your diary safe and on every device, and is what links you to a coach or a squad.';
/* the same line for a coach, who is here for their business rather than a diary */
const SI_WHY_COACH =
  'Your account holds your clients, forms and programmes on every device, and is how each client links to you.';
const validEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

/* ---------- the sign-in form ----------
   Four ways through one form, used on the signed-out screen and in the sign-in sheet:
     in     an email and a password
     new    create an account with an email and a password (the consent tick is asked here)
     link   an emailed link that signs you in, no password (it creates the account if there is none, so it asks too)
     reset  an emailed link to choose a new password
   Someone who has used this device before starts on "in"; anyone else on "new". */
const PASSWORD_MIN = 8;
const SI = {
  mode: '',
  invited: false,
  coach: false,
  asCoach: false,
  wantCoach: false,
  picked: false,
  scenes: null,
  run: 0,
};
const siMode = () => SI.mode || (LS.get('ember:consent') || LS.get('ember:known') ? 'in' : 'new');
const SI_FORM = {
  in: { title: 'Sign in to Ember', lead: 'Sign in with your email and password.', go: 'Sign in' },
  new: {
    title: 'Create your account',
    lead: 'Create your account with an email and a password.',
    go: 'Create account',
  },
  link: {
    title: 'Sign in with a link',
    lead: 'Enter your email and we will send you a link that signs you in. No password needed.',
    go: 'Email me a link',
  },
  reset: {
    title: 'Reset your password',
    lead: 'Enter your email and we will send you a link to choose a new password.',
    go: 'Email me a reset link',
  },
};
const SI_WHY = {
  invalid_credentials:
    'That email and password do not match. If you have only ever signed in with an emailed link, choose "Email me a link instead", then set a password under Settings, Account.',
  email_not_confirmed: 'Confirm your email first: open the link we sent when you created the account.',
  user_already_exists: 'There is already an account with that email. Sign in, or reset your password.',
  email_exists: 'There is already an account with that email. Sign in, or reset your password.',
  weak_password: 'Choose a longer or less common password.',
  same_password: 'That is the password you already have.',
  over_email_send_rate_limit: 'Too many emails asked for. Wait a few minutes and try again.',
  over_request_rate_limit: 'Too many tries. Wait a minute and try again.',
  unreachable: 'Could not reach Ember. Check your connection and try again.',
};
const siWhy = e => SI_WHY[e && e.code] || 'That did not work. Check your connection and try again.';
const siLink = (mode, label) =>
  `<button class="link" type="button" data-act="siMode" data-mode="${mode}">${label}</button>`;
const passField = (id, label, fresh) =>
  `<label class="f">${label}<span class="pwrow"><input class="inp" id="${id}" name="password" type="password" autocomplete="${fresh ? 'new-password' : 'current-password'}" autocapitalize="off" spellcheck="false"><button class="link" type="button" data-act="pwShow" data-for="${id}" aria-label="Show the password">Show</button></span>${fresh ? `<small class="muted">At least ${PASSWORD_MIN} characters.</small>` : ''}</label>`;
/* Draw the form for the current way in, keeping the email already typed. */
function siDraw() {
  const body = $('#siBody'),
    foot = $('#siFoot');
  if (!body || !foot) return;
  const mode = siMode(),
    f = SI_FORM[mode],
    email = String(($('#siEmail') || {}).value || '');
  const title = $('#siTitle');
  if (title)
    title.textContent = SI.asCoach
      ? mode === 'in'
        ? 'Sign in to set up your coaching'
        : mode === 'new'
          ? 'Create your coach account'
          : f.title
      : SI.coach || SI.wantCoach
        ? mode === 'in'
          ? 'Sign in to join ' + siFromWho()
          : mode === 'new'
            ? 'Create your account to join ' + siFromWho()
            : f.title
        : !SI.invited
          ? f.title
          : mode === 'in'
            ? 'Sign in to join the squad'
            : mode === 'new'
              ? 'Create your account to join the squad'
              : f.title;
  const invite = SI.asCoach
    ? 'Set up your coaching on Ember Train: your clients, their plans and their check-ins in one place. '
    : SI.wantCoach
      ? 'Once you are in, Ember asks for the code your coach gave you. '
      : SI.coach
        ? SI.from && SI.from.name
          ? ''
          : 'Your coach has invited you to work with them on Ember. '
        : SI.invited
          ? 'You have been invited to a squad. '
          : '';
  body.innerHTML = `<p class="small">${invite}${f.lead}</p>${mode === 'in' || mode === 'new' || mode === 'link' ? `<p class="small muted">${SI.asCoach ? SI_WHY_COACH : SI_WHY_ACCOUNT}</p>` : ''}
    <label class="f">Email<input class="inp" id="siEmail" name="email" type="email" inputmode="email" autocomplete="${mode === 'new' ? 'email' : 'username'}" autocapitalize="off" spellcheck="false" value="${esc(email)}"></label>
    ${mode === 'in' || mode === 'new' ? passField('siPass', 'Password', mode === 'new') : ''}${mode === 'new' || mode === 'link' ? termsHtml() : ''}<div id="siMsg" role="alert"></div>`;
  foot.innerHTML = `<button class="btn ember" data-act="signInGo" id="siGo">${f.go}</button>
    <div class="si-links">${
      mode === 'in'
        ? siLink('reset', 'Forgot your password?') +
          siLink('link', 'Email me a link instead') +
          siLink('new', 'New here? Create an account')
        : mode === 'new'
          ? siLink('in', 'Already have an account? Sign in') + siLink('link', 'Use an emailed link instead')
          : siLink('in', 'Back to sign in')
    }</div>`;
}
const siSay = text => {
  const m = $('#siMsg');
  if (m) m.innerHTML = text ? `<div class="banner">${ic('label')}<span>${esc(text)}</span></div>` : '';
};
/* what the form shows once an email is on its way */
function siSent(text, email) {
  $('#siBody').innerHTML = `<p>${text}</p><p class="small muted">Sent to ${esc(email)}.</p>`;
  $('#siFoot').innerHTML = S.ready
    ? `<button class="btn ghost" data-act="close">Done</button>`
    : `<button class="btn ghost" data-act="signInAgain">Back to sign in</button>`;
}
A.siMode = ({ mode }) => {
  SI.mode = SI_FORM[mode] ? mode : '';
  siDraw();
  const first = $('#siEmail');
  if (first && !first.value) first.focus();
};
A.pwShow = ({ for: id }, el) => {
  const inp = $('#' + id);
  if (!inp) return;
  const show = inp.type === 'password';
  inp.type = show ? 'text' : 'password';
  el.textContent = show ? 'Hide' : 'Show';
  el.setAttribute('aria-label', show ? 'Hide the password' : 'Show the password');
};
A.signIn = () => {
  SI.invited = SI.coach = false;
  openSheet(
    `${sh('Sign in to Ember')}<div class="sheet-b" id="siBody"></div><div class="sheet-f stack" id="siFoot"></div>`,
  );
  topSheet().querySelector('.sheet-h h3').id = 'siTitle';
  siDraw();
};
/* Ember needs an account: nobody uses the app signed out. This is the whole screen until they sign in.
   (The browser tests, and anyone developing without a backend, can ask for the old device-only mode with the
   localStorage key ember:device-only; it only ever shows that device's own data.) */
const mustSignIn = () => Store.mode === 'local' && authConfigured() && !LS.get('ember:device-only');
function signInGate() {
  document.body.classList.add('gate', 'gate-signin');
  SI.invited = !!LS.get('ember:join'); // arrived by a squad's invite link: it is offered once they are in
  SI.coach = !!LS.get('ember:coachcode') && FEATURES.coach; // arrived by a coach's invite link: the same
  SI.asCoach = !!LS.get('ember:ascoach') && FEATURES.coach; // the link for coaches (#coach-start), or chose "I am a coach"
  SI.wantCoach = !!LS.get('ember:askcoach') && FEATURES.coach && !SI.coach; // chose "With my coach", no code yet
  const role = SI.asCoach ? 'coach' : SI.coach || SI.wantCoach ? 'client' : '',
    back = siMode() === 'in', // someone who has used this device before: the form comes first
    // a first visit with nothing to say who they are: ask, before any form
    choose = FEATURES.coach && !back && !role && !SI.picked && !SI.invited,
    canGoBack = FEATURES.coach && !SI.coach && !SI.invited && (SI.picked || !!role);
  const point = (icon, text) => `<li>${ic(icon)}<span>${text}</span></li>`,
    pick = (r, icon, title, sub) =>
      `<button class="gate-role" data-act="gateRole" data-role="${r}">${ic(icon)}<span><b>${title}</b><small>${sub}</small></span>${ic('chev-r')}</button>`;
  SI.scenes = GATE_SCENES[back ? 'self' : role || (choose ? 'all' : 'self')];
  $('#main').innerHTML = `<div class="gate-wrap si${back || SI.coach ? ' is-back' : ''}">
    <section class="gate-hero"><div class="gate-brand"><svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.2a7.8 7.8 0 1 0 7.8 7.8" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/><circle class="dot" cx="18.1" cy="5.9" r="2.5"/></svg><span>Ember Train</span></div>
      <h1 id="gateHead">${SI.coach ? esc(siFromHead()) : back ? 'Welcome back.' : SI.scenes[0].h}</h1>
      <div class="gate-show"><div class="gd" id="gateDemo" aria-hidden="true"></div>
      <div class="gate-dots" id="gateDots">${SI.scenes.map((sc, i) => `<button data-act="gateScene" data-i="${i}" aria-label="Show: ${esc(sc.h)}"></button>`).join('')}</div></div></section>
    <div class="gate-form"><div class="card stack gate-card">${canGoBack && !choose ? `<button class="link gate-back" type="button" data-act="gateBack">${ic('chev-l')} Back</button>` : ''}${SI.coach ? `<div id="siFrom">${siFromHtml()}</div>` : ''}<h2 id="siTitle">${choose ? 'How will you use Ember?' : 'Sign in to Ember'}</h2>
      ${
        choose
          ? `<div class="stack gate-roles">${pick('self', 'user', 'For myself', 'Food, training and streaks. Free.')}${pick('client', 'users', 'With my coach', 'My coach invited me.')}${pick('coach', 'chart', 'I am a coach', 'Set up my clients and their plans.')}</div>
             <button class="link" type="button" data-act="gateHave" style="align-self:center;min-height:40px">I already have an account</button>`
          : `<div class="stack" id="siBody"></div><div class="stack" id="siFoot"></div>`
      }</div></div>
    <div class="gate-pitch"><ul>${
      role === 'coach'
        ? point('users', 'Invite clients by link. Each one chooses what you can see.') +
          point('edit', 'Build your own consultation forms and check-ins, and reply in one place.') +
          point('target', 'Set phases, targets, meal plans, habits and programmes for each client.')
        : role === 'client'
          ? point(
              'target',
              'Everything your coach sets is in one place: your plan, your check-ins and your messages.',
            ) +
            point('lock', 'You choose what your coach sees, and can change it or stop at any time.') +
            point('mic', 'Log a meal by talking, a photo, a barcode or a search, with Irish and UK foods and portions.')
          : point(
              'mic',
              'Log a meal by talking, a photo, a barcode or a search, with Irish and UK foods and portions.',
            ) +
            point('dumbbell', 'Follow a training programme and log your sets.') +
            point('flame', 'Keep a streak going with quests, and a weekly board with your friends.')
    }</ul>
      <p class="small gate-free">${role === 'coach' ? `<span id="siFreeDays">${trialDays()}</span> days free to try. Your clients use Ember free. No adverts and no trackers.` : 'Free to use. No adverts and no trackers.'}</p></div></div>`;
  siDraw();
  gateShow(0, true);
  if (SI.coach) siFromLoad();
  // the free days are the server's figure (ember_plans): said from the last known, then set right
  if (role === 'coach')
    planFactsLoad().then(() => {
      const d = $('#siFreeDays');
      if (d) d.textContent = String(trialDays());
    });
  if (signInLinkFailed) toast('That link has expired or was already used. Ask for a new one.');
}
/* Arrived by a coach's invite link: the screen says who it is from, with the photo from their page, before
   there is an account (coach_invite_peek gives the name and photo the coach chose to show, and nothing else).
   A code that is not waiting any more says nothing here; accepting it later explains. */
const siFromWho = () =>
  SI.coach && SI.from && SI.from.name
    ? SI.from.name.length <= 18
      ? SI.from.name
      : coachCalled(SI.from.name)
    : 'your coach';
const siFromHead = () =>
  SI.from && SI.from.name ? `Join ${SI.from.name} on Ember Train.` : 'Join your coach on Ember Train.';
function siFromHtml() {
  const f = SI.from;
  if (!f || !f.name) return '';
  return `<div class="gate-from">${f.photo ? `<img src="${esc(f.photo)}" alt="" width="44" height="44">` : `<span class="av">${esc(initials(f.name))}</span>`}<div><b>${esc(f.name)}</b><small>invited you to work with them on Ember Train</small></div></div>`;
}
async function siFromLoad() {
  const code = LS.get('ember:coachcode');
  if (!code || (SI.from && SI.from.code === code)) return;
  try {
    const c = await supabaseClient(),
      { data } = await c.rpc('coach_invite_peek', { p_code: code });
    const name = String((data && data.coach_name) || '')
      .replace(/[<>]/g, '')
      .trim()
      .slice(0, 40);
    if (!name) return;
    SI.from = { code, name, photo: photoOk(data.photo) ? data.photo : '' };
  } catch (e) {
    return;
  }
  if (!SI.coach) return;
  if ($('#gateHead')) $('#gateHead').textContent = siFromHead();
  if ($('#siFrom')) $('#siFrom').innerHTML = siFromHtml();
  siDraw();
}
/* the three ways in, chosen on the first screen */
A.gateRole = ({ role }) => {
  LS.del('ember:ascoach');
  LS.del('ember:askcoach');
  if (role === 'coach') LS.set('ember:ascoach', 1); // the first run then opens the coach's desk (08x-onboard.js)
  if (role === 'client') LS.set('ember:askcoach', 1); // the first run then asks for the coach's code
  SI.picked = true;
  SI.mode = 'new';
  signInGate();
};
A.gateBack = () => {
  LS.del('ember:ascoach');
  LS.del('ember:askcoach');
  SI.picked = false;
  SI.mode = LS.get('ember:consent') || LS.get('ember:known') ? 'new' : '';
  signInGate();
};
A.gateHave = () => {
  SI.picked = true;
  SI.mode = 'in';
  signInGate();
};

/* ---------- the pictures on the sign-in screen ----------
   Each is a headline and a small moving example of one thing Ember does. They are illustrations, and every
   one is labelled Example: the people, foods and figures are made up to show the screen, not anyone's data.
   Which set shows depends on who is arriving: someone on their own, someone with a coach, or a coach. */
const GD_BUDGET = 2100;
const GD_LOG = [
  {
    icon: 'mic',
    say: 'Two eggs on toast and a flat white',
    rows: [
      ['Eggs on toast', 380, ''],
      ['Flat white', 120, ''],
    ],
  },
  { icon: 'camera', say: 'A photo of your lunch', rows: [['Chicken wrap', 520, 'AI']] },
  { icon: 'barcode', say: 'A barcode from the fridge', rows: [['Protein yoghurt', 150, 'B']] },
];
const gdTop = (tag, right) =>
  `<div class="gd-top"><span class="gd-tag">${tag}</span><span class="gd-right">${right || ''}</span></div>`;
const gdLine = (name, value, extra = '') =>
  `<div class="gd-row"><span class="n">${name}</span>${extra}<span class="k tn">${value}</span></div>`;
const gdPill = (text, tone = '') => `<span class="gd-pill ${tone}">${text}</span>`;
const GD = {
  log: () =>
    `${gdTop('Example day', `${ic('flame')}<b>12</b> day streak`)}<div class="gd-num"><b class="num" id="gdLeft">${fmt(GD_BUDGET)}</b><span>kcal left of ${fmt(GD_BUDGET)}</span></div>
     <div class="gd-bar"><i id="gdBar"></i></div><div class="gd-say"><span id="gdIcon">${ic('mic')}</span><span id="gdSay"></span></div><div class="gd-rows" id="gdRows"></div>`,
  train: () =>
    `${gdTop('Example session', 'Upper body')}<div class="gd-rows">${gdLine('Bench press', '3 × 8 · 60 kg', gdPill('New best', 'hot'))}${gdLine('Seated row', '3 × 10 · 50 kg')}${gdLine('Shoulder press', '3 × 8 · 30 kg')}${gdLine('Plank', '3 × 40 s')}</div>
     <div class="gd-foot">Next session: Thursday, lower body</div>`,
  streak: () =>
    `${gdTop('Example week', '')}<div class="gd-num"><b class="num">12</b><span>day streak</span></div>
     <div class="gd-week">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => `<span class="gd-row gd-day${i < 5 ? ' on' : ''}">${i < 5 ? ic('flame') : ''}<small>${d}</small></span>`).join('')}</div>
     <div class="gd-rows">${gdLine('Quest: log five foods', '4 of 5')}${gdLine('Squad board this week', '2nd of 6')}</div>`,
  plan: () =>
    `${gdTop('Example', 'From your coach')}<div class="gd-phase"><b>Ignite</b><span>Week 2 of 4</span></div>
     <div class="gd-rows">${gdLine('Check-in', 'Due Friday', gdPill('To do', 'hot'))}${gdLine('Targets', '2,100 kcal · 140 g protein')}${gdLine('Sessions this week', '2 of 3')}${gdLine('Habits today', '3 of 4')}</div>`,
  share: () =>
    `${gdTop('Example', 'You decide')}<div class="gd-rows">${[
      ['Food', 1],
      ['Training', 1],
      ['Weight', 0],
      ['Recovery', 0],
    ]
      .map(([n, on]) => gdLine(n, on ? 'Shared' : 'Private', `<span class="gd-sw${on ? ' on' : ''}"></span>`))
      .join('')}</div><div class="gd-foot">Progress photos are shared one at a time, only if you choose.</div>`,
  clients: () =>
    `${gdTop('Example clients', '3 of 24')}<div class="gd-rows">${gdLine('Aoife B.', '6 of 7 days logged', gdPill('On track', 'good'))}${gdLine('Conor D.', '1 of 3 sessions', gdPill('Slipping', 'warn'))}${gdLine('Niamh K.', 'Check-in sent today', gdPill('To answer', 'hot'))}</div>
     <div class="gd-foot">You see only what each client chooses to share.</div>`,
  checkin: () =>
    `${gdTop('Example check-in', 'Your own questions')}<div class="gd-rows">${gdLine('How was the week?', '8 out of 10')}${gdLine('Food logged', '6 of 7 days')}${gdLine('Average', '2,080 kcal · 138 g protein')}${gdLine('Weight', '84.1 kg')}</div>
     <div class="gd-foot">Their week's figures arrive with their answers.</div>`,
  kit: () =>
    `${gdTop('Example plan', 'For one client')}<div class="gd-rows">${gdLine('Phase', 'Transform, 12 weeks', gdPill('Sent', 'good'))}${gdLine('Targets', '2,100 kcal · 140 g', gdPill('Accepted', 'good'))}${gdLine('Meal plan', '2 days', gdPill('Sent', 'good'))}${gdLine('Habits', '4 a day', gdPill('Sent', 'good'))}</div>`,
};
const GATE_SCENES = {
  all: [
    { h: 'Say it, snap it or scan it.', k: 'log' },
    { h: 'Train with a plan that fits.', k: 'train' },
    { h: 'Keep the streak alive.', k: 'streak' },
    { h: 'Coach, or be coached, in the same app.', k: 'plan' },
  ],
  self: [
    { h: 'Say it, snap it or scan it.', k: 'log' },
    { h: 'Train with a plan that fits.', k: 'train' },
    { h: 'Keep the streak alive.', k: 'streak' },
  ],
  client: [
    { h: 'Your coach’s plan, in your pocket.', k: 'plan' },
    { h: 'Log it your way.', k: 'log' },
    { h: 'You choose what your coach sees.', k: 'share' },
  ],
  coach: [
    { h: 'Every client on one screen.', k: 'clients' },
    { h: 'Your forms. Your check-ins.', k: 'checkin' },
    { h: 'Phases, plans and habits, sent in a tap.', k: 'kit' },
  ],
};
A.gateScene = ({ i }) => gateShow(+i, false);
/* Show one picture. `auto` moves on to the next by itself; tapping a dot stops that. */
function gateShow(i, auto) {
  const el = $('#gateDemo'),
    scenes = SI.scenes || [],
    sc = scenes[i];
  if (!el || !sc) return;
  const run = (SI.run = (SI.run || 0) + 1),
    live = () => el.isConnected && SI.run === run,
    wait = ms => new Promise(r => setTimeout(r, ms)),
    still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches),
    head = $('#gateHead'),
    back = !!$('.gate-wrap.is-back');
  el.dataset.k = sc.k;
  el.innerHTML = GD[sc.k]();
  if (head && !back && !SI.coach) head.textContent = sc.h; // an invitation keeps saying who it is from
  $$('#gateDots button').forEach((b, n) => b.setAttribute('aria-current', n === i ? 'true' : 'false'));
  const rows = () => $$('.gd-row', el);
  (async () => {
    if (sc.k === 'log') {
      const left = $('#gdLeft'),
        bar = $('#gdBar'),
        say = $('#gdSay'),
        icon = $('#gdIcon'),
        list = $('#gdRows'),
        all = GD_LOG.flatMap(x => x.rows),
        set = eaten => {
          left.textContent = fmt(GD_BUDGET - eaten);
          bar.style.width = Math.round((eaten / GD_BUDGET) * 100) + '%';
        },
        row = ([n, k, src]) => gdLine(esc(n), k + ' kcal', src ? srcBadge(src) : '');
      if (still) {
        say.textContent = 'Say it, snap it or scan it';
        list.innerHTML = all.map(row).join('');
        rows().forEach(r => r.classList.add('in'));
        return set(all.reduce((n, r) => n + r[1], 0));
      }
      let eaten = 0;
      for (const step of GD_LOG) {
        icon.innerHTML = ic(step.icon);
        say.textContent = '';
        say.classList.add('typing');
        for (const ch of step.say) {
          if (!live()) return;
          say.textContent += ch;
          await wait(26);
        }
        say.classList.remove('typing');
        await wait(400);
        for (const r of step.rows) {
          if (!live()) return;
          list.insertAdjacentHTML('beforeend', row(r));
          const added = list.lastElementChild;
          await wait(30);
          added.classList.add('in');
          eaten += r[1];
          set(eaten);
          await wait(480);
        }
        await wait(700);
      }
      await wait(1800);
    } else {
      if (still) return rows().forEach(r => r.classList.add('in'));
      await wait(60);
      for (const r of rows()) {
        if (!live()) return;
        r.classList.add('in');
        await wait(sc.k === 'streak' ? 140 : 320);
      }
      await wait(3600);
    }
    if (live() && auto && scenes.length > 1) gateShow((i + 1) % scenes.length, true);
  })();
}
A.signInAgain = () => {
  SI.mode = 'in';
  S.ready ? siDraw() : signInGate();
};
A.signInGo = async () => {
  const mode = siMode(),
    email = String(($('#siEmail') || {}).value || '').trim(),
    password = String(($('#siPass') || {}).value || '');
  siSay('');
  if (!validEmail(email)) return toast('Enter your email address.');
  if ((mode === 'in' || mode === 'new') && !password) return toast('Enter your password.');
  if (mode === 'new' && password.length < PASSWORD_MIN)
    return toast(`Choose a password of at least ${PASSWORD_MIN} characters.`);
  const go = $('#siGo');
  go.disabled = true;
  try {
    if (mode === 'in') {
      await signInWithPassword(email, password);
      return location.reload();
    }
    if (mode === 'new') {
      if ((await createAccount(email, password)) === 'signed_in') return location.reload();
      return siSent(
        'Check your email and open the link to confirm your address. If you already have an account, sign in or reset your password instead.',
        email,
      );
    }
    if (mode === 'reset') {
      await sendPasswordReset(email);
      return siSent('Check your email. The link lets you choose a new password.', email);
    }
    await sendSignInLink(email);
    siSent('Check your email. The link signs you in on this device.', email);
  } catch (e) {
    go.disabled = false;
    const code = e && e.code;
    siSay(
      mode === 'link' && (e.status === 429 || /rate|seconds/i.test(e.message || ''))
        ? 'Too many links asked for. Wait a minute and try again.'
        : mode === 'link' && !code
          ? 'Could not send the link. Check your connection and try again.'
          : siWhy(e),
    );
  }
};
/* Enter in the email or password box does what the button does */
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const id = e.target && /** @type {HTMLElement} */ (e.target).id;
  if (id === 'siEmail' || id === 'siPass') A.signInGo();
  else if (id === 'npPass') A.setPasswordGo();
});

/* ---------- set or change the password: from Your data, or after opening a reset link ---------- */
if (recoveryLink) LS.set('ember:recover', 1); // noted before sign-in finishes, acted on once the app is open
A.setPassword = ({ recover } = {}) => {
  openSheet(
    `${sh(recover ? 'Choose a new password' : 'Set or change your password')}<div class="sheet-b"><p class="small">${recover ? 'You are signed in from the link we sent. Choose a new password for next time.' : 'Your password signs you in on any device, with your email. If you have only used emailed links so far, this adds one.'}</p>
    ${passField('npPass', 'New password', true)}<div id="siMsg" role="alert"></div></div>
    <div class="sheet-f"><button class="btn" data-act="setPasswordGo" id="npGo">Save password</button></div>`,
  );
  setTimeout(() => $('#npPass') && $('#npPass').focus(), 60);
};
A.setPasswordGo = async () => {
  const password = String(($('#npPass') || {}).value || '');
  siSay('');
  if (password.length < PASSWORD_MIN) return toast(`Choose a password of at least ${PASSWORD_MIN} characters.`);
  const go = $('#npGo');
  go.disabled = true;
  try {
    await setPassword(password);
    closeSheet();
    toast('Password saved.', 'good');
  } catch (e) {
    go.disabled = false;
    siSay(siWhy(e));
  }
};
/* after a reset link has signed the person in: ask for the new password once the app is on screen */
function offerNewPassword() {
  if (!LS.get('ember:recover')) return;
  LS.del('ember:recover');
  if (Store.durable) A.setPassword({ recover: 1 });
}
A.signOut = async ({ sure } = {}) => {
  if (OUTQ) OUTQ.flush();
  Store.wake();
  // let what is on its way finish first
  for (let i = 0; i < 40 && navigator.onLine !== false && (Store.unsent || (OUTQ && OUTQ.waiting())); i++)
    await sleep(100);
  const left = savedList();
  if (left.length && !sure)
    return void openSheet(
      `${sh('Not everything has saved yet')}<div class="sheet-b stack" id="soLeft"><p>${left.length === 1 ? 'One thing you entered is' : left.length + ' things you entered are'} on this device and not in your account yet:</p>${left
        .slice(0, 6)
        .map(x => `<div class="svd-r"><b>${esc(x.w)}</b></div>`)
        .join(
          '',
        )}<p class="small muted">Stay signed in until there is signal and they go by themselves. If you sign out now they stay on this device, and go the next time you sign in here.</p></div><div class="sheet-f"><button class="btn ghost" data-act="signOut" data-sure="1">Sign out anyway</button><button class="btn" data-act="close">Stay signed in</button></div>`,
    );
  if (OUTQ) OUTQ.stop();
  if (Store.docs) Store.docs.stop();
  // the copy of the diary kept for opening offline does not stay on a device after its owner signs out
  LS.keys('ember:kept:' + Store.uid + ':').forEach(k => LS.del(k));
  svDrop(); // nor does what Strava supplied
  LS.keys('ember:fmDraft:').forEach(k => LS.del(k)); // nor a form kept part-way
  LS.keys('ember:coach:').forEach(k => LS.del(k)); // nor who their coach is
  LS.keys(DRAFTS).forEach(k => LS.del(k)); // nor a message kept part-way
  LS.del('ember:wkLast'); // nor the session last finished, kept so it can be opened again
  LS.del('ember:ckrDraft'); // nor a coach's reply to a check-in kept part-way (08vw-review.js)
  try {
    await pushDropHere(); // this device stops taking the person's notifications
    await wgKeyDrop(); // a coach's widgets can no longer ask the server for counts
    mailForget(); // the email sender and the news switch are read again by whoever signs in next
    await widgetsClear(); // the widgets show nothing of anyone's once they are signed out
    await signOut();
  } catch (e) {}
  location.reload();
};

/* Everything the person has stored, for a backup or to take elsewhere. Photos are listed by record; the image files are not included. */
async function exportAll() {
  const byId = async kind => Object.fromEntries((await Store.list(kind)).map(d => [d.id || d.date, d]));
  const [days, recipes, foods, programs, sessions, photos, train] = await Promise.all([
    byId('days'),
    byId('recipes'),
    byId('foods'),
    byId('programs'),
    byId('sessions'),
    byId('photos'),
    Store.get('meta', 'train'),
  ]);
  return {
    exported: new Date().toISOString(),
    profile: P,
    days,
    recipes,
    foods,
    programs,
    sessions,
    photos,
    train,
    ...(CY ? { cycle: CY } : {}),
  };
}
A.deleteAccount = () => {
  openSheet(
    `${sh('Delete my account')}<div class="sheet-b"><p>This deletes your diary, photos and account for good. It cannot be undone. Type DELETE to confirm.</p>
    <label class="f">Confirm<input class="inp" id="daText" autocomplete="off" autocapitalize="characters" spellcheck="false" data-on="daText"></label></div>
    <div class="sheet-f"><button class="btn" id="daGo" data-act="deleteAccountGo" disabled style="background:var(--bad);color:#fff">Delete my account</button></div>`,
  );
};
I.daText = el => ($('#daGo').disabled = el.value.trim() !== 'DELETE');
A.deleteAccountGo = async () => {
  if (String(($('#daText') || {}).value || '').trim() !== 'DELETE' || !Store.durable) return;
  const go = $('#daGo');
  go.disabled = true;
  go.textContent = 'Deleting…';
  try {
    const client = await supabaseClient();
    if (P.wh && P.wh.on) await whoopCall(whoopAccess, 'disconnect').catch(() => {}); // the tokens go with the account either way
    if (P.sv && P.sv.on) await stravaCall(stravaAccess, 'disconnect').catch(() => {}); // Strava is told the access is withdrawn
    if (payHere()) await payCall(payAccess, 'leaving').catch(() => {}); // nobody is charged for, or by, an account that is gone
    await supabasePhotos(client, Store.uid).removeAll();
    await coachingApi(client, Store.uid).filesRemoveAll(); // what a coach uploaded for their clients goes too
    await groupsApi(client).photosRemoveAll(Store.uid); // photos posted in a group chat go too
    await rpPicsRemoveAll(client); // pictures sent with a report to Ember go too
    // the pictures a coach put in their emails go too: they sit at a public address
    for (;;) {
      const r = await client.storage.from('mail-pictures').list(Store.uid, { limit: 100 });
      if (r.error || !r.data || !r.data.length) break;
      const gone = await client.storage.from('mail-pictures').remove(r.data.map(f => Store.uid + '/' + f.name));
      if (gone.error) break;
    }
    await deleteAccount(client);
  } catch (e) {
    go.disabled = false;
    go.textContent = 'Delete my account';
    return toast(
      'Could not delete your account. Nothing was removed from your diary. Check your connection and try again.',
    );
  }
  // nothing of theirs stays on this device either
  LS.keys('ember:').forEach(k => LS.del(k));
  try {
    await widgetsClear(); // the widgets show nothing of anyone's once they are signed out
    await signOut();
  } catch (e) {}
  location.reload();
};

/* The documents kept on this device, as [kind, id, data]. */
const LOCAL_KINDS = ['days', 'meta', 'foods', 'recipes', 'programs', 'sessions', 'photos', 'clphotos', 'cl'];
function localDocs() {
  const out = [];
  const p = LS.get(Store.key('profile'));
  if (p) out.push(['profile', undefined, p]);
  for (const kind of LOCAL_KINDS)
    for (const k of LS.keys(Store.key(kind) + ':')) {
      const data = LS.get(k);
      if (data) out.push([kind, k.slice(Store.key(kind).length + 1), data]);
    }
  return out;
}
/* First sign-in on a device that already holds a diary, into an account that has none: offer to move it.
   An account that already has a diary is shown as it is; the device's own copy stays on the device, untouched. */
async function offerMove() {
  if (Store.mode !== 'cloud' || !Store.account) return;
  const mine = LS.get(Store.key('profile'));
  if (!mine || !mine.onboarded || LS.get('ember:move:' + Store.uid)) return;
  if (await Store.get('profile')) return;
  const docs = localDocs(),
    days = docs.filter(d => d[0] === 'days').length;
  document.body.classList.add('gate');
  const choice = await new Promise(res => {
    A.moveYes = () => res(true);
    A.moveNo = () => res(false);
    $('#main').innerHTML =
      `<div class="boot"><div class="card stack" style="max-width:340px;text-align:left;color:var(--ink);font-weight:400"><h2>Bring your diary with you?</h2>
      <p class="small">This device has a diary${days ? ' with ' + days + (days === 1 ? ' day' : ' days') + ' in it' : ''}. Move it into your account so it is saved and on your other devices.</p>
      <button class="btn ember" data-act="moveYes">Move it to my account</button><button class="btn ghost" data-act="moveNo">Start fresh</button></div></div>`;
  });
  document.body.classList.remove('gate');
  if (!choice) return LS.set('ember:move:' + Store.uid, 'no');
  $('#main').innerHTML = `<div class="boot"><div class="busy"><div class="spinner"></div>Moving your diary</div></div>`;
  try {
    // the profile goes last: its presence is what marks the move as complete
    for (const [kind, id, data] of docs.filter(d => d[0] !== 'profile')) await Store.backend.set(kind, id, data);
    await Store.backend.set('profile', undefined, mine);
    LS.set('ember:move:' + Store.uid, 'yes');
    Store.open(); // what was asked for as the app opened is from before the move
  } catch (e) {
    toast('Could not move your diary. It is still on this device. Try again later.');
  }
}

/* ---------- "These figures are wrong": flag a product from the lists for checking ---------- */
A.fdWrong = () => {
  if (!FD) return;
  openSheet(
    `${sh('These figures are wrong')}<div class="sheet-b"><p class="small">Tell us what does not match the pack and we will check it. To use the right figures straight away, add the product yourself under My foods.</p>
    <label class="f">What is wrong? Optional<textarea class="inp" id="fwNote" rows="3" maxlength="500"></textarea></label></div>
    <div class="sheet-f"><button class="btn" data-act="fdWrongGo" id="fwGo">Send</button></div>`,
  );
};
A.fdWrongGo = async () => {
  const f = FD && FD.food;
  if (!f) return closeSheet();
  const go = $('#fwGo');
  go.disabled = true;
  try {
    await reportProduct(await supabaseClient(), {
      product: String(f.code || f.id || '').slice(0, 100),
      name: String(f.n || '').slice(0, 200),
      brand: String(f.b || '').slice(0, 100),
      shown: { k: f.k, p: f.p, c: f.c, f: f.f, fi: f.fi, su: f.su, sf: f.sf, na: f.na, src: f.src },
      note: String(($('#fwNote') || {}).value || '')
        .trim()
        .slice(0, 500),
    });
    // a product another person typed in is put away on this device at once; three reports hide it for everyone
    const shared = f.src === 'UB' && f.code;
    if (shared) sharedDrop(f.code);
    closeSheet();
    toast(shared ? 'Thanks. You will not be shown it again.' : 'Thanks. It has been flagged for checking.');
    if (shared && ADD) renderAddList();
  } catch (e) {
    go.disabled = false;
    toast('That did not send. Check your connection and try again.');
  }
};

/* ---------- inside the phone app: the back button, and sign-in links that open the app ---------- */
nativeStart({
  onBack: () => {
    if (celeOpen) return (A.celeNext(), true);
    if (sheets.length) return (closeSheet(), true);
    if (S.ready && S.tab !== 'today') return (A.tab({ tab: 'today' }), true);
    return false;
  },
  onLink: async url => {
    const whoop = whoopResult(url); // back from WHOOP's sign-in page
    if (whoop) return void whBack(whoop);
    const strava = stravaResult(url); // back from Strava's sign-in page
    if (strava) return void svBack(strava);
    const pay = payResult(url); // back from one of Stripe's pages
    if (pay) return void payBack(pay);
    if (isShareLink(url)) return void rsNative(); // something was shared to Ember from another app
    const widget = widgetLink(url); // a tap on a widget
    if (widget) return void wgGo(widget);
    const ok = await signInFromLink(url);
    if (ok && /[#&?]type=recovery\b/.test(url)) LS.set('ember:recover', 1); // a reset link: ask for the new password next
    if (ok) location.reload();
    else if (ok === false) toast('That sign-in link has expired or was already used. Ask for a new one.');
  },
});
