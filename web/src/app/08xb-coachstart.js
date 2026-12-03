/* ================= a coach's first run =================
   The plan "Coach onboarding: review and plan", approved by the owner on 3 December 2026. The rules (steps,
   what can be read from a coach's own words, the checklist, a new client's first fortnight) are in
   coachstart.js; this file is the screens.

     coach account        the date of birth (18 and over) and the coach terms, in place of the everyday health
                          screen: a coach is asked about their own health information only when they open their
                          own diary (consentGate)
     about                their name and a few lines about their coaching, read as they type
     set-up               what Ember AI drafts from those lines (task coach_setup), or Ember's starters, with the
                          client's view of it beside; each part can be kept or left out
     your week            the check-in's day and time, the reply promise, times for calls, ready-made rules,
                          and a new client's first fortnight laid out from all of it
     first clients        bringing them over, inviting one, or looking round with the Sample clients first

   It lies over the coach's desk (#csRun) and sheets open above it. "Do this later" keeps data-act
   coachSetupLater. Nothing here sends anything to a client: what is set is what each new client gets once
   they accept. Afterwards the desk carries "Get set up" until each thing is done or the coach hides it. */
const CS = {
  step: 'about',
  draft: /** @type {any} */ (null),
  ai: false,
  own: false, // the set-up came from the coach's own material (08xc-context.js)
  keep: { page: true, welcome: true, consult: true, checkin: true, pkg: true },
  about: /** @type {{ desc: string, size?: string, from?: string, wd?: number, tm?: string }} */ ({ desc: '' }),
  week: {
    wd: 4,
    tm: '18:00',
    auto: true,
    late: true,
    hours: '',
    call: false,
    days: [1, 3],
    from: '18:00',
    to: '20:00',
    mins: 30,
    sets: /** @type {Record<string, boolean>} */ ({ start: true, week: false, keep: false }),
  },
  name: '',
  busy: false,
  arrived: false, // came in by the coach's own sign-up link
};
const CS_TERMS_V = '2026-12-03';
const CS_ORDER = ['terms', 'about', 'setup', 'week', 'bring'];

/* the furthest step a coach reached, kept with the account's first-run record for the owner's pilot views */
function csStep(/** @type {string} */ k) {
  if (!guided() || DEMO) return;
  const rec = OB.rec || {},
    next = coachFurthest(rec.coach || '', k);
  if (next === rec.coach) return;
  OB.rec = { ...rec, coach: next, coachAt: nowIso(), as: 'coach' };
  Store.put('meta', 'onboarding', OB.rec);
}
const csTermsOk = () => !!(CONSENT && CONSENT.coach);

/* ---------- the coach account: in place of the health screen for someone who arrived as a coach ---------- */
function csAccountDraw() {
  $('#main').innerHTML =
    `<div class="gate-wrap"><div class="card stack gate-card" id="csAcct"><div class="row" style="gap:8px"><h2>Your coach account</h2><span class="pill">For coaches</span></div>
    <p class="small">Your account holds your clients, forms and programmes on every device, and is how each client links to you.</p>
    ${csDobFields()}
    ${csTermsTick()}
    <div id="hcMsg" role="alert"></div>
    <button class="btn ember" data-act="csAccountGo" id="csAcctGo">Continue</button>
    <p class="tiny muted">Your own food and training diary is separate and private. Ember asks about it only if you open it. <a class="link" href="./privacy.html" target="_blank" rel="noopener">Privacy notice</a></p>
    ${Store.account ? `<button class="link" data-act="signOut" style="align-self:center">Sign out</button>` : ''}</div></div>`;
}
const csDobFields = () =>
  `<fieldset class="dob"><legend>Date of birth</legend><div class="grid3">
      <label class="f">Day<input class="inp" id="hcD" inputmode="numeric" autocomplete="bday-day" maxlength="2" placeholder="DD"></label>
      <label class="f">Month<input class="inp" id="hcM" inputmode="numeric" autocomplete="bday-month" maxlength="2" placeholder="MM"></label>
      <label class="f">Year<input class="inp" id="hcY" inputmode="numeric" autocomplete="bday-year" maxlength="4" placeholder="YYYY"></label></div>
      <p class="tiny muted">Coaches on Ember are ${MIN_AGE} or over.</p></fieldset>`;
const csTermsTick = () =>
  `<button class="chk" id="csTerms" data-act="cgPageOpen" aria-pressed="false"><span class="tb"></span><span class="small">I agree to the <a class="link" href="./terms.html#coaches" target="_blank" rel="noopener">terms for coaches</a>: I coach as a business, I use what clients share only to coach them, and the coaching I give is my own responsibility.</span></button>`;
const csMark = () =>
  `<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2a8.8 8.8 0 1 0 8.8 8.8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle class="dot" cx="18.1" cy="5.9" r="2.5"/></svg>`;
/* the date of birth and the terms tick, as one check; returns the date of birth, or '' having said why not */
function csAccountRead() {
  const say = t => ($('#hcMsg').innerHTML = `<div class="banner">${ic('label')}<span>${esc(t)}</span></div>`);
  let dob = P.dob || '';
  if ($('#hcD')) {
    dob = dobFrom($('#hcD').value, $('#hcM').value, $('#hcY').value);
    const age = ageOn(dob, today());
    if (!dob || !(age >= 0)) return void say('Enter your date of birth as day, month and year.');
    if (age > 110) return void say('Check the year you were born.');
    if (age < MIN_AGE) return void say(`Coaches on Ember are ${MIN_AGE} or over.`);
  }
  if ($('#csTerms').getAttribute('aria-pressed') !== 'true') return void say('Tick to agree to the terms for coaches.');
  return dob;
}
function csAccountSave(/** @type {string} */ dob) {
  // health: false is written out, because a record with neither health nor ai is read as an older full consent
  const h = consentOf(CONSENT).health;
  saveConsent({ v: (CONSENT && CONSENT.v) || CONSENT_VERSION, health: h, coach: CS_TERMS_V, coachAt: nowIso() });
  if (dob && dob !== P.dob) {
    P.dob = dob;
    P.age = ageOn(dob, today());
    saveProfile();
  }
  csStep('coach_terms');
}
A.csAccountGo = () => {
  const dob = csAccountRead();
  if (!dob) return;
  csAccountSave(dob);
  document.body.classList.remove('gate');
  $('#main').innerHTML = `<div class="boot"><div class="busy"><div class="spinner"></div>Opening your desk</div></div>`;
  boot();
};

/* ---------- the run itself, over the desk ---------- */
// with an account; on a device alone only for someone who arrived as a coach (the browser tests' way in)
const csWillOpen = () => (coachingOn() || (guided() && CS.arrived)) && !DEMO && !P.coachSetup && !CO.starter;
function coachSetupOffer() {
  if (!csWillOpen()) return;
  setTimeout(() => !sheets.length && !$('#csRun') && csOpen(), 0);
}
A.coachSetup = () => csOpen();
function csOpen() {
  CS.step = csTermsOk() ? 'about' : 'terms';
  CS.name = P.coachName || (CG.page && CG.page.name) || '';
  CS.about = aboutClean({ ...(CO.about || {}), desc: (CO.about && CO.about.desc) || '' });
  const ck = CO.ckSend ? ckSendOf(CO.ckSend) : null;
  if (ck) Object.assign(CS.week, { tm: ck.tm, auto: ck.auto.on, late: ck.late.on, wd: ckNewDay(CO.ckSend) });
  CS.week.hours = CO.hours || '';
  const el = document.createElement('div');
  el.id = 'csRun';
  el.className = 'cs-run';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'csT');
  $('#app').appendChild(el);
  document.body.classList.add('cs-on');
  csStep('coach_account');
  csDraw();
}
function csClose() {
  const el = $('#csRun');
  if (el) el.remove();
  document.body.classList.remove('cs-on');
}
function csDraw(/** @type {number} */ dir = 0) {
  const el = $('#csRun');
  if (!el) return;
  const order = CS_ORDER.filter(s => s !== 'terms' || !csTermsOk() || CS.step === 'terms'),
    at = order.indexOf(CS.step);
  const body =
    CS.step === 'terms'
      ? csTermsStep()
      : CS.step === 'about'
        ? csAboutStep()
        : CS.step === 'setup'
          ? csSetupStep()
          : CS.step === 'week'
            ? csWeekStep()
            : csBringStep();
  el.innerHTML = `<div class="cs-top"><div class="cs-brand">${csMark()}<span>Ember Train</span></div>
    <ol class="cs-dots" aria-label="Step ${at + 1} of ${order.length}">${order.map((s, i) => `<li class="${i < at ? 'done' : i === at ? 'on' : ''}"></li>`).join('')}</ol>
    <button class="link" data-act="coachSetupLater">Do this later</button></div>
    <div class="cs-body ${dir > 0 ? 'in-r' : dir < 0 ? 'in-l' : ''}" id="csBody">${body}</div>`;
  el.scrollTop = 0;
  const f = $('#csBody [autofocus]');
  if (f && !matchMedia('(pointer: coarse)').matches) /** @type {HTMLElement} */ (f).focus({ preventScroll: true });
}
const csGo = (/** @type {string} */ step) => {
  const d = CS_ORDER.indexOf(step) - CS_ORDER.indexOf(CS.step);
  CS.step = step;
  csDraw(d);
};
A.coachSetupLater = () => {
  P.coachSetup = true;
  saveProfile();
  csClose();
  closeSheet();
  render();
};
A.csBack = () => csGo(CS_ORDER[Math.max(0, CS_ORDER.indexOf(CS.step) - 1)]);

/* an existing account opening the coach view for the first time: the terms, and the date of birth if not known */
function csTermsStep() {
  return `<div class="cs-col"><h1 id="csT">Coaching on Ember</h1>
    <p class="cs-lead">Before your first client: you agree to the terms for coaches.${P.dob ? '' : ' Ember also needs your date of birth, since coaches are ' + MIN_AGE + ' or over.'}</p>
    ${P.dob ? '' : csDobFields()}${csTermsTick()}<div id="hcMsg" role="alert"></div>
    <div class="cs-acts"><button class="btn ember" data-act="csTermsGo">Continue</button></div></div>`;
}
A.csTermsGo = () => {
  const dob = csAccountRead();
  if (!dob) return;
  csAccountSave(dob);
  csGo('about');
};

/* ---------- about your coaching ---------- */
function csAboutStep() {
  const a = CS.about,
    chips = (name, opts, val) =>
      `<div class="chips" role="group" data-cs="${name}">${opts.map(([v, l]) => `<button type="button" class="chip-b" data-act="csPick" data-k="${name}" data-v="${v}" aria-pressed="${v === val}">${l}</button>`).join('')}</div>`;
  return `<div class="cs-col"><h1 id="csT">Tell Ember about your coaching</h1>
    <p class="cs-lead">A few lines in your own words. Ember AI drafts your page, your welcome, your forms and a first package from them, for you to check. Nothing reaches a client.</p>
    <label class="f">Your name, as clients will see it<input class="inp" id="csName" maxlength="40" value="${esc(CS.name)}" autocomplete="name" data-on="csName"></label>
    <label class="f">Your coaching<textarea class="inp cs-desc" id="csDesc" rows="6" maxlength="1200" data-on="csDesc" autofocus placeholder="For example: I coach busy parents online, mostly fat loss and getting stronger. About 12 clients on Trainerize, check-ins on Sunday evenings, and I reply within a day on weekdays.">${esc(a.desc)}</textarea></label>
    <div class="cs-read" id="csRead" aria-live="polite">${csReadLine()}</div>
    <div class="f cs-f"><span>How many clients you coach now</span>${chips('size', COACH_SIZES, a.size)}</div>
    <div class="f cs-f"><span>Where you coach them now</span>${chips('from', COACH_FROM, a.from)}</div>
    <div class="cs-acts"><button class="btn ember" data-act="csDraft" id="csDraftGo">${ic('spark')} Draft my set-up</button>
    <button class="link" data-act="csStarters">Skip this and start from Ember's starters</button></div>
    ${
      AI.sample
        ? `<button class="cs-choice cs-own" data-act="csOwn" id="csOwnGo">${ic('upload')}<span><b>Already coaching? Bring what you already use</b><small>Your own forms, welcome pack, guides and links, as files, a Google Sheet or pasted text. Ember AI reads them and sets you up in your own words.</small></span>${ic('chev-r')}</button>`
        : ''
    }
    <p class="tiny muted">When you tap Draft, these words go to Ember AI, an outside AI service in the United States. Nothing about any client is sent.</p></div>`;
}
/* what was read from their words so far, said back to them */
function csReadLine() {
  const a = CS.about,
    bits = [];
  if (a.from)
    bits.push(
      (COACH_FROM.find(x => x[0] === a.from) || [])[1] === 'Nowhere yet'
        ? 'New to coaching apps'
        : 'Coming from ' + (COACH_FROM.find(x => x[0] === a.from) || ['', ''])[1],
    );
  if (a.size) bits.push((COACH_SIZES.find(x => x[0] === a.size) || ['', ''])[1] + ' clients');
  if (Number.isInteger(a.wd))
    bits.push('Check-ins on ' + WEEKDAYS[/** @type {number} */ (a.wd)] + (a.tm ? 's at ' + a.tm : 's'));
  return bits.length
    ? `<span class="tiny muted">Ember read:</span> ${bits.map(b => `<span class="pill">${esc(b)}</span>`).join(' ')}`
    : '';
}
I.csName = el => (CS.name = el.value);
I.csDesc = el => {
  CS.about.desc = el.value;
  // what their words say plainly fills a choice they have not made themselves
  const r = readAbout(el.value),
    a = CS.about;
  for (const k of /** @type {const} */ (['from', 'size'])) if (r[k] && !a['_' + k]) a[k] = r[k];
  if (Number.isInteger(r.wd)) {
    a.wd = r.wd;
    if (r.tm) a.tm = r.tm;
  }
  for (const k of ['size', 'from'])
    $$(`[data-cs="${k}"] button`).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === a[k])));
  $('#csRead').innerHTML = csReadLine();
};
A.csPick = ({ k, v }) => {
  CS.about[k] = CS.about[k] === v ? '' : v;
  CS.about['_' + k] = 1; // their own choice: their words no longer change it
  $$(`[data-cs="${k}"] button`).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === CS.about[k])));
  $('#csRead').innerHTML = csReadLine();
};
function csAboutKeep() {
  const n = ($('#csName') ? $('#csName').value : CS.name).trim();
  if (!n) {
    toast('Add the name your clients will see.');
    return false;
  }
  CS.name = n;
  if (Number.isInteger(CS.about.wd)) CS.week.wd = /** @type {number} */ (CS.about.wd);
  if (CS.about.tm) CS.week.tm = CS.about.tm;
  csStep('coach_about');
  return true;
}
/* Ember's starters: the forms Ember ships, a welcome in plain words, and no package */
function csStarterDraft() {
  return {
    page: { about: '', offers: '', how: '' },
    welcome:
      'Welcome, and thank you for joining me. Fill in the consultation form when you have ten minutes, and I will set your plan from your answers.',
    hours: '',
    ck: null,
    consult: null,
    checkin: null,
    pkg: null,
    captions: [],
    size: '',
    from: '',
  };
}
/* their own material instead of a description: read in the context sheet (08xc-context.js), which hands the
   welcome, the page and the two forms back here to check, and keeps the rest (Library, habits) itself */
A.csOwn = () => {
  if (!csAboutKeep()) return;
  A.ctxOpen({ run: 1 });
};
function csFromOwn(/** @type {any} */ got) {
  CS.draft = { ...csStarterDraft(), ...got };
  CS.ai = false;
  CS.own = true;
  const pg = CS.draft.page || {};
  CS.keep = { page: !!(pg.about || pg.offers || pg.how), welcome: true, consult: true, checkin: true, pkg: false };
  csGo('setup');
}
A.csStarters = () => {
  if (!csAboutKeep()) return;
  CS.draft = csStarterDraft();
  CS.ai = false;
  CS.own = false;
  CS.keep = { page: false, welcome: true, consult: true, checkin: true, pkg: false };
  csGo('setup');
};
A.csDraft = async () => {
  if (!csAboutKeep()) return;
  if (CS.about.desc.trim().length < 20) return toast('A few more words, so Ember AI has something to work from.');
  if (!AI.sample) return A.csStarters();
  const go = $('#csDraftGo');
  go.disabled = true;
  go.innerHTML = `<span class="spinner sm"></span> Drafting your set-up`;
  $('#csRead').innerHTML =
    `<ol class="cs-making">${['Your page', 'Your welcome', 'Your consultation form', 'Your weekly check-in', 'A first package'].map((t, i) => `<li style="animation-delay:${i * 0.9}s">${esc(t)}</li>`).join('')}</ol>`;
  let got = null;
  try {
    const raw = await AI.sample.json(
      [
        'coach_setup',
        {
          about: CS.about.desc.slice(0, 1200),
          name: CS.name,
          size: CS.about.size || 'not said',
          from: CS.about.from || 'not said',
          habits: HABIT_LIB.map(h => h.n).join(' | '),
        },
      ],
      { cache: false },
    );
    got = coachSetupCheck(raw);
    if (got && got.pkg) {
      // the app keeps only habits that are in Ember's own library, word for word
      const names = new Set(HABIT_LIB.map(h => h.n));
      got.pkg.habits = got.pkg.habits.filter(h => names.has(h));
      if (!got.pkg.lessons.length && !got.pkg.habits.length) got.pkg = null;
    }
    if (!got) throw Object.assign(new Error('nothing usable'), { code: 'invalid_json' });
  } catch (e) {
    if ($('#csDraftGo')) {
      go.disabled = false;
      go.innerHTML = `${ic('spark')} Draft my set-up`;
      $('#csRead').innerHTML = csReadLine();
    }
    if (e && (e.code === 'ai_declined' || e.code === 'ai_off'))
      return toast('No problem. Start from Ember’s starters, or switch Ember AI on under You.');
    return toast(aiError(e));
  }
  CS.draft = got;
  CS.ai = true;
  CS.own = false;
  // a form Ember AI did not draft falls back to Ember's starter: a new client is never left with no form
  CS.keep = { page: true, welcome: true, consult: true, checkin: true, pkg: !!got.pkg };
  if (!CS.about._size && got.size) CS.about.size = got.size;
  if (!CS.about._from && got.from) CS.about.from = got.from;
  if (got.ck && !Number.isInteger(CS.about.wd)) Object.assign(CS.week, { wd: got.ck.wd, tm: got.ck.tm });
  if (got.hours) CS.week.hours = got.hours;
  csGo('setup');
};

/* ---------- the set-up, drafted, with what a client sees beside it ---------- */
function csSetupStep() {
  const d = CS.draft || csStarterDraft(),
    k = CS.keep,
    keep = (id, on) =>
      `<button class="chk cs-keep" data-act="csKeep" data-k="${id}" aria-pressed="${on}"><span class="tb"></span><span>Keep</span></button>`,
    qList = f =>
      `<ol class="cs-qs">${f.qs
        .slice(0, 5)
        .map(q => `<li>${esc(q.t)}</li>`)
        .join('')}${f.qs.length > 5 ? `<li class="muted">and ${f.qs.length - 5} more</li>` : ''}</ol>`,
    part = (id, title, inner, sub = '') =>
      `<section class="card stack cs-part ${k[id] ? '' : 'off'}" id="csP-${id}"><div class="between"><div><h2>${title}</h2>${sub ? `<p class="tiny muted">${sub}</p>` : ''}</div>${keep(id, k[id])}</div><div class="cs-in">${inner}</div></section>`;
  const page = d.page || { about: '', offers: '', how: '' };
  const hasPage = !!(page.about || page.offers || page.how);
  const parts = [
    !hasPage
      ? ''
      : part(
          'page',
          'Your page',
          `<label class="f">About you<textarea class="inp" id="csAbout" rows="3" maxlength="600">${esc(page.about)}</textarea></label>
      <label class="f">What you offer<textarea class="inp" id="csOffers" rows="3" maxlength="600">${esc(page.offers)}</textarea></label>
      <label class="f">How we work together<textarea class="inp" id="csHow" rows="3" maxlength="800">${esc(page.how)}</textarea></label>`,
          'People reach it from your link and apply. Add your photo and colour later.',
        ),
    part(
      'welcome',
      'Your welcome',
      `<textarea class="inp" id="csHello" rows="3" maxlength="600" data-on="csHello" aria-label="Your welcome">${esc(d.welcome || '')}</textarea>`,
      'In your conversation with each new client, the day they accept.',
    ),
    part(
      'consult',
      d.consult ? esc(d.consult.title) : 'Consultation form',
      d.consult
        ? qList(d.consult)
        : `<p class="small muted">Ember’s starter consultation form. Write your own under Forms whenever you like.</p>`,
      'Sent once, when they first join.',
    ),
    part(
      'checkin',
      d.checkin ? esc(d.checkin.title) : 'Weekly check-in',
      d.checkin
        ? qList(d.checkin)
        : `<p class="small muted">Ember’s starter check-in. Their figures for the week come with every answer.</p>`,
      'You choose the day and time next.',
    ),
  ];
  if (d.pkg)
    parts.push(
      part(
        'pkg',
        esc(d.pkg.title),
        `${d.pkg.about ? `<p class="small">${esc(d.pkg.about)}</p>` : ''}<ol class="cs-qs">${d.pkg.lessons.map((l, i) => `<li><b>Week ${i + 1}:</b> ${esc(l.t)}</li>`).join('')}${d.pkg.habits.map(h => `<li><b>Habit:</b> ${esc(h)}</li>`).join('')}</ol>`,
        'A first package. It starts for each new client the day they join; change it under Packages.',
      ),
    );
  return `<div class="cs-split"><div class="cs-col"><div class="row" style="gap:8px;flex-wrap:wrap"><h1 id="csT">Your set-up</h1>${CS.own ? `<span class="pill gold">From your own material</span>` : CS.ai ? `<span class="pill gold">Drafted by Ember AI</span>` : `<span class="pill">Ember's starters</span>`}</div>
    <p class="cs-lead">${CS.own ? 'Read by Ember AI from what you brought, in your own words. Check each part against your original. Nothing goes to anyone yet.' : CS.ai ? 'Check each part. Change the words, or leave a part out. Nothing goes to anyone yet.' : 'Ember’s starters, ready for your first client. Change any of it later.'}</p>
    ${parts.join('')}
    <div class="cs-acts"><button class="btn ember" data-act="csSetupNext">Next: your week</button><button class="link" data-act="csBack">Back</button></div></div>
    <aside class="cs-side" aria-label="What a new client sees">${csPhone()}</aside></div>`;
}
I.csHello = el => {
  if (CS.draft) CS.draft.welcome = el.value;
  const b = $('#csPhBubble');
  if (b) b.textContent = el.value || '';
};
A.csKeep = ({ k }, el) => {
  CS.keep[k] = !CS.keep[k];
  el.setAttribute('aria-pressed', String(CS.keep[k]));
  $('#csP-' + k).classList.toggle('off', !CS.keep[k]);
  const side = $('.cs-side');
  if (side) side.innerHTML = csPhone();
};
function csSetupKeep() {
  const d = CS.draft || (CS.draft = csStarterDraft());
  if ($('#csAbout'))
    d.page = { about: $('#csAbout').value.trim(), offers: $('#csOffers').value.trim(), how: $('#csHow').value.trim() };
  if ($('#csHello')) d.welcome = $('#csHello').value.trim();
}
A.csSetupNext = () => {
  csSetupKeep();
  csStep('coach_setup');
  csGo('week');
};
/* a new client's phone, as what was kept here will reach it */
function csPhone() {
  const d = CS.draft || csStarterDraft(),
    k = CS.keep,
    w = CS.week,
    first = (CS.name || 'Your coach').split(/\s+/)[0];
  const row = (icon, t, s) =>
    `<div class="cs-ph-row">${ic(icon)}<div><b>${esc(t)}</b><small>${esc(s)}</small></div></div>`;
  return `<div class="cs-ph-cap tiny muted">What a new client sees</div><div class="cs-phone"><div class="cs-ph-top"><span class="av">${esc(initials(CS.name || 'Coach'))}</span><b>${esc(CS.name || 'Your coach')}</b></div>
    <div class="cs-ph-body">${k.welcome && d.welcome ? `<div class="cs-ph-msg"><small>${esc(first)}</small><p id="csPhBubble">${esc(d.welcome)}</p></div>` : ''}
    ${k.consult ? row('edit', d.consult ? d.consult.title : 'Consultation form', `${d.consult ? d.consult.qs.length : 'A few'} questions, once`) : ''}
    ${k.checkin ? row('check', 'Weekly check-in', WEEKDAYS[w.wd] + 's at ' + w.tm) : ''}
    ${k.pkg && d.pkg ? row('flag', d.pkg.title, d.pkg.lessons.length ? 'Week 1: ' + d.pkg.lessons[0].t : 'Starts today') : ''}
    ${CS.week.hours ? `<p class="tiny muted cs-ph-hours">${esc(CS.week.hours)}</p>` : ''}</div></div>
    <p class="tiny muted">They see this once they accept your invitation and choose what to share with you.</p>`;
}

/* ---------- how the week runs ---------- */
function csWeekStep() {
  const w = CS.week,
    chk = (id, on, label, act = 'csTick') =>
      `<button class="chk" id="${id}" data-act="${act}" data-k="${id}" aria-pressed="${on}"><span class="tb"></span><span>${label}</span></button>`,
    days = (name, sel, multi) =>
      `<div class="cs-days" role="group" aria-label="${multi ? 'Days' : 'Check-in day'}">${WEEKDAYS.map((d, i) => `<button type="button" data-act="csDay" data-k="${name}" data-v="${i}" aria-pressed="${multi ? sel.includes(i) : sel === i}" aria-label="${d}">${d.slice(0, 3)}</button>`).join('')}</div>`;
  return `<div class="cs-split"><div class="cs-col"><h1 id="csT">How your week runs</h1>
    <p class="cs-lead">Set it once. Each new client gets it from the day they join, and you can change any of it for one client.</p>
    <section class="card stack"><h2>Check-ins</h2>${days('wd', w.wd, false)}
      <label class="f">At<input class="inp" type="time" id="csTm" value="${w.tm}" data-on="csWk"></label>
      ${chk('auto', w.auto, 'Send it for me, in my words, at that time where they are')}
      ${chk('late', w.late, 'Remind them once if it is not in after a day')}</section>
    <section class="card stack"><h2>Replies</h2><label class="f">When clients can expect to hear from you<input class="inp" id="csHours" maxlength="100" value="${esc(w.hours)}" placeholder="I reply within a day, Monday to Friday." data-on="csWk"></label></section>
    <section class="card stack"><h2>Calls</h2>${chk('call', w.call, 'Put up times clients can book')}
      <div class="stack ${w.call ? '' : 'hide'}" id="csCall">${days('days', w.days, true)}
      <div class="grid3"><label class="f">From<input class="inp" type="time" id="csFrom" value="${w.from}" data-on="csWk"></label><label class="f">To<input class="inp" type="time" id="csTo" value="${w.to}" data-on="csWk"></label><label class="f">Each<select class="inp" id="csMins" data-on="csWk">${[15, 20, 30, 45, 60].map(m => `<option value="${m}" ${m === w.mins ? 'selected' : ''}>${m} min</option>`).join('')}</select></label></div>
      <p class="tiny muted" id="csCallN">${csCallWords()}</p></div></section>
    <section class="card stack"><h2>Ready-made rules</h2><p class="tiny muted">Your own words at the right moment. Each waits in To do for you to send until you say otherwise.</p>
      ${Object.entries(AUTO_SETS)
        .map(([id, s]) =>
          chk(
            'set-' + id,
            !!w.sets[id],
            `<b>${esc(s.name)}</b><small class="muted" style="display:block;font-weight:400">${esc(s.about)}</small>`,
          ),
        )
        .join('')}</section>
    <div class="cs-acts"><button class="btn ember" data-act="csWeekNext">Next: your first clients</button><button class="link" data-act="csBack">Back</button></div></div>
    <aside class="cs-side" aria-label="A new client's first fortnight" id="csFort">${csFortnight()}</aside></div>`;
}
const csCallWords = () => {
  const w = CS.week,
    n = slotPattern({ days: w.days, from: w.from, to: w.to, mins: w.mins, weeks: 4 }, today()).length;
  return n
    ? `${n} times over the next four weeks, ${w.mins} minutes each. Clients book them in their Coach space; nobody sees who else booked.`
    : 'Choose at least one day, and a window longer than one call.';
};
function csFortnight() {
  const w = CS.week,
    k = CS.keep,
    d = CS.draft || {},
    list = firstFortnight({
      joinWd: (new Date(today() + 'T12:00:00Z').getUTCDay() + 6) % 7,
      msg: k.welcome && !!d.welcome,
      consult: k.consult,
      call: w.call,
      ck: k.checkin,
      ckWd: w.wd,
      ckTm: w.tm,
      pkg: k.pkg && d.pkg ? d.pkg.title : '',
      autoStart: !!w.sets.start,
    });
  const day = n => (n === 0 ? 'The day they join' : 'Day ' + (n + 1));
  return `<div class="cs-ph-cap tiny muted">A new client's first fortnight</div><ol class="cs-fort">${list
    .map(x => `<li><span class="tiny muted">${day(x.d)}</span><b>${esc(x.t)}</b></li>`)
    .join('')}</ol>${list.length ? '' : '<p class="small muted">Nothing is set for new clients yet.</p>'}`;
}
const csWeekRedraw = () => {
  const f = $('#csFort');
  if (f) f.innerHTML = csFortnight();
  const n = $('#csCallN');
  if (n) n.textContent = csCallWords();
};
I.csWk = () => {
  const w = CS.week,
    t = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (t.test($('#csTm').value)) w.tm = $('#csTm').value;
  w.hours = $('#csHours').value;
  if (t.test($('#csFrom').value)) w.from = $('#csFrom').value;
  if (t.test($('#csTo').value)) w.to = $('#csTo').value;
  w.mins = +$('#csMins').value || 30;
  csWeekRedraw();
};
A.csDay = ({ k, v }, el) => {
  const w = CS.week,
    i = +v;
  if (k === 'wd') {
    w.wd = i;
    $$('button', el.parentNode).forEach(b => b.setAttribute('aria-pressed', String(b === el)));
  } else {
    w.days = w.days.includes(i) ? w.days.filter(x => x !== i) : [...w.days, i].sort();
    el.setAttribute('aria-pressed', String(w.days.includes(i)));
  }
  csWeekRedraw();
};
A.csTick = ({ k }, el) => {
  const w = CS.week,
    on = el.getAttribute('aria-pressed') !== 'true';
  el.setAttribute('aria-pressed', String(on));
  if (k.startsWith('set-')) w.sets[k.slice(4)] = on;
  else w[k] = on;
  if (k === 'call') $('#csCall').classList.toggle('hide', !on);
  csWeekRedraw();
};
A.csWeekNext = () => {
  csStep('coach_week');
  csGo('bring');
};

/* ---------- first clients ---------- */
function csBringStep() {
  const from = CS.about.from || '',
    moving = from && from !== 'none',
    app = moving ? (COACH_FROM.find(x => x[0] === from) || ['', 'another app'])[1] : '',
    planNote =
      planIsOn() && !(PAY.plan && PAY.plan.coach && PAY.plan.coach.live)
        ? payCanBuy()
          ? `<p class="tiny muted">Inviting a real client needs a plan, free for the first ${COACH_TRIAL_DAYS} days. It is on your list under Get set up.</p>`
          : `<p class="tiny muted">Inviting clients opens once your coach plan is active.</p>`
        : '';
  const big = (then, icon, t, s, primary) =>
    `<button class="cs-choice ${primary ? 'pri' : ''}" data-act="csFinish" data-then="${then}">${ic(icon)}<span><b>${t}</b><small>${s}</small></span>${ic('chev-r')}</button>`;
  return `<div class="cs-col"><h1 id="csT">Your first clients</h1>
    <p class="cs-lead">Everything you set is saved when you choose. Clients see nothing of it until they accept.</p>
    <div class="stack">${
      moving
        ? big(
            'bring',
            'upload',
            'Bring your clients over from ' + esc(app),
            'Export your client list and programmes from ' +
              esc(app) +
              ' and drop the files in. You tick who comes over. Ember never asks for your password.',
            true,
          ) + big('invite', 'link', 'Invite one client first', 'A link, a ready message or a QR code.')
        : big(
            'invite',
            'link',
            'Invite your first client',
            'A link, a ready message for WhatsApp, a text or an email, or a QR code.',
            true,
          )
    }${big('look', 'users', 'Look round with the Sample clients first', 'Invented clients, marked Sample, so you can see every screen working.')}</div>
    ${planNote}
    <div class="cs-acts"><button class="link" data-act="csFinish" data-then="desk">Finish and go to my desk</button><button class="link" data-act="csBack">Back</button></div></div>`;
}

/* ---------- saving all of it ---------- */
A.csFinish = async ({ then }) => {
  if (CS.busy) return;
  CS.busy = true;
  $$('#csBody .cs-choice').forEach(b => /** @type {HTMLButtonElement} */ (b.disabled = true));
  const fails = [];
  try {
    await csApply(fails);
  } finally {
    CS.busy = false;
  }
  csClose();
  render();
  if (fails.length) toast('Saved, except ' + fails.join(' and ') + '. Try again from Get set up.');
  else toast('Your coaching is set up.', 'good');
  if (then === 'bring') A.mvOpen();
  else if (then === 'invite') A.cgInvite();
  else if (then === 'look') A.csLook();
};
/* a coach's page saved from words (the set-up, or their own material): at an address made from their name,
   keeping whatever the page already has that these words do not replace */
async function csSavePage(api, name, page) {
  const cur = CG.page || {},
    base = cur.slug || slugFrom(name) || 'coach';
  let ok = false;
  for (let i = 0; i < 5 && !ok; i++) {
    const slug = i ? (base.slice(0, 26) + '-' + (i + 1)).replace(/--+/g, '-') : base;
    if (!slugOk(slug)) continue;
    try {
      await api.savePage({
        name: name || cur.name,
        slug,
        about: page.about || cur.about || '',
        offers: page.offers || cur.offers || '',
        how: page.how || cur.how || '',
        book: cur.book || '',
        brand: cur.brand || '#0f3d2e',
        open: cur.open !== false,
        photo: cur.photo || '',
      });
      ok = true;
    } catch (e) {
      if (!(e && e.code === 'taken')) break;
    }
  }
  if (ok) CG.page = await api.myPage().catch(() => CG.page);
  return ok;
}
async function csApply(/** @type {string[]} */ fails) {
  const d = CS.draft || csStarterDraft(),
    k = CS.keep,
    w = CS.week;
  P.coachName = CS.name;
  P.coachSetup = true;
  saveProfile();
  CO.about = aboutClean({ ...CS.about, wd: w.wd, tm: w.tm });
  if (!CO.starter) {
    // the clients already here are not new
    CO.welcomed = CO.welcomed || {};
    for (const l of CG.clients || []) if (l.client_id) CO.welcomed[l.id] = 1;
  }
  // forms Ember AI drafted become the coach's own, chosen for new clients; otherwise Ember's starters stand
  await formsLoad().catch(() => {});
  for (const kind of /** @type {const} */ (['consult', 'checkin'])) {
    const f = d[kind];
    if (!k[kind] || !f) continue;
    const form = { id: newId(), kind, title: f.title, qs: f.qs, at: today(), ...(CS.own ? { rd: 1 } : { ai: 1 }) };
    Store.put('forms', form.id, form);
    if (Array.isArray(FORMS)) FORMS.push(form);
    CO.newForm = { ...(CO.newForm || {}), [kind]: form.id };
  }
  CO.starter = {
    ...(CO.starter || {}),
    msg: k.welcome ? (d.welcome || '').slice(0, 600) : '',
    consult: k.consult,
    ck: k.checkin,
  };
  const send = ckSendOf(CO.ckSend);
  CO.ckSend = {
    ...send,
    tm: w.tm,
    wd: w.wd,
    auto: { ...send.auto, on: w.auto },
    late: { ...send.late, on: w.late, n: 1 },
  };
  if (w.hours.trim()) CO.hours = w.hours.trim().slice(0, 100);
  if (d.captions && d.captions.length) CO.captions = d.captions.slice(0, 3);
  saveCO();
  csStep('coach_bring');
  if (!coachingOn() || !Store.account) return;
  let api = null;
  try {
    api = await cgApi();
  } catch (e) {
    fails.push('what needs a connection');
    return;
  }
  // the page, at an address made from their name, open for applications
  if (k.page && d.page && (d.page.about || d.page.offers || d.page.how))
    if (!(await csSavePage(api, CS.name, d.page))) fails.push('your page');
  // the first package, starting for each new client the day they join
  if (k.pkg && d.pkg) {
    try {
      const steps = [
        ...d.pkg.lessons.map((l, i) => ({ id: stepId(), d: i * 7, k: 'lesson', t: l.t, nt: l.nt, key: l.key })),
        ...d.pkg.habits.map(h => {
          const lib = HABIT_LIB.find(x => x.n === h);
          return { id: stepId(), d: 0, k: 'habit', t: h, len: 28, why: lib ? lib.why : '' };
        }),
      ];
      const body = pkgClean({ about: d.pkg.about, every: 7, order: 'day', steps, stages: [] });
      const [it] = await api.itemsAdd([
        { kind: 'package', title: d.pkg.title, body, folder: '', pinned: false, to_all: false, pos: 0 },
      ]);
      if (it && it.id) {
        CO.starter = { ...CO.starter, pkg: it.id, pkgWhen: 'now' };
        saveCO();
      }
    } catch (e) {
      fails.push('the package');
    }
  }
  // times for calls over the next four weeks
  if (w.call) {
    const rows = slotPattern({ days: w.days, from: w.from, to: w.to, mins: w.mins, weeks: 4 }, today())
      .map(s => ({ starts_at: new Date(s.date + 'T' + s.time + ':00').toISOString(), mins: s.mins, label: '' }))
      .filter(r => Date.parse(r.starts_at) > Date.now() && Date.parse(r.starts_at) < Date.now() + 90 * 864e5);
    if (rows.length)
      try {
        await api.slotAdd(rows);
      } catch (e) {
        fails.push('the times for calls');
      }
  }
  // the ready-made rules, each asking first
  const sets = Object.keys(w.sets).filter(id => w.sets[id] && AUTO_SETS[id]);
  if (sets.length)
    try {
      await auLoad();
      for (const id of sets) await A.auSet({ id, noWelcome: !!(CO.starter && CO.starter.msg) });
    } catch (e) {
      fails.push('the rules');
    }
  await cgKitSync(api); // so the first client invited has all of it the moment they accept
}

/* ---------- "Get set up": on the desk until each thing is done ---------- */
const csSetupState = () => {
  const cs = clientList(),
    pc = (PAY.plan && PAY.plan.coach) || {};
  return {
    samples: cs.some(c => c.kind === 'sample'),
    sampleSeen: !!CO.sampleSeen,
    plansOn: planIsOn() && payCanBuy(),
    plan: pc.live ? pc.tier || 'on' : '',
    clients: (CG.clients || []).filter(l => l.status !== 'invited').length,
    invited: (CG.clients || []).filter(l => l.status === 'invited').length,
    from: (CO.about && CO.about.from) || '',
    page: CG.page || null,
    progs: lbProgs().length,
    nutOnly: nutritionOnly((CO.about && CO.about.desc) || ''),
    recipes: (LIB.items || []).filter(x => x.kind === 'recipe' || x.kind === 'menu').length,
    app: isNative() || !!CO.appSeen,
  };
};
function csSetupCard() {
  if (!(coachingOn() || (guided() && CO.about)) || DEMO || !P.coachSetup || CO.setupHide) return '';
  const items = setupItems(csSetupState()),
    done = items.filter(x => x.done).length;
  if (done === items.length) return '';
  // a thing done since the desk was last drawn lights up once
  const seen = new Set(CO.setupSeen || []),
    fresh = items.filter(x => x.done && !seen.has(x.k)).map(x => x.k);
  if (fresh.length) {
    CO.setupSeen = [...seen, ...fresh];
    saveCO();
  }
  const r = 20,
    c = 2 * Math.PI * r,
    gap = 3,
    seg = c / items.length - gap;
  const ring = `<svg class="cs-ring" viewBox="0 0 48 48" aria-hidden="true">${items
    .map(
      (x, i) =>
        `<circle cx="24" cy="24" r="${r}" class="${x.done ? 'on' : ''} ${fresh.includes(x.k) ? 'just' : ''}" stroke-dasharray="${seg.toFixed(2)} ${(c - seg).toFixed(2)}" stroke-dashoffset="${(-(c / items.length) * i).toFixed(2)}"/>`,
    )
    .join('')}</svg>`;
  return `<section class="card stack cs-setup" id="csSetup"><div class="between"><div class="row" style="gap:12px">${ring}<div><h2>Get set up</h2><p class="tiny muted">${done} of ${items.length} done</p></div></div><button class="link" data-act="csHide">Hide</button></div>
    <div class="cs-items">${items
      .map(
        x =>
          `<button class="cs-item ${x.done ? 'done' : ''} ${fresh.includes(x.k) ? 'just' : ''}" data-act="${x.act}" ${x.done ? 'aria-label="' + esc(x.t) + ', done"' : ''}><span class="cs-tick">${x.done ? ic('check') : ''}</span><span class="grow"><b>${esc(x.t)}</b><small>${esc(x.s)}</small></span>${x.done ? '' : ic('chev-r')}</button>`,
      )
      .join('')}</div>
    <div class="row" style="gap:16px;flex-wrap:wrap">${CG.page && CG.page.slug ? `<button class="link" data-act="csShare">${ic('send')} Share your page</button>` : ''}${AI.sample ? `<button class="link" data-act="ctxOpen">${ic('upload')} Bring what you already use</button>` : ''}<button class="link" data-act="csAsk">${ic('chat')} Stuck? Ask</button><button class="link" data-act="coachSetup">${CO.starter ? 'Run the set-up again' : 'Run the set-up'}</button></div></section>`;
}
A.csHide = () => {
  CO.setupHide = 1;
  saveCO();
  render();
  toast('Hidden. Settings has everything on it.');
};
A.csLook = () => {
  const s = clientList().find(c => c.kind === 'sample');
  if (!s) return toast('There are no Sample clients. Show them again from Clients.');
  A.coClient({ id: s.id });
};
A.csPlan = () => A.payPlanFull();
A.csBring = () => A.mvOpen();
A.csProg = () => A.tab({ tab: 'ltrain' });
A.csFood = () => A.tab({ tab: 'recipes' });
A.csApp = () => {
  openSheet(
    `${sh('Ember on your phone')}<div class="sheet-b"><p>The same account on iPhone and Android: your clients, messages and check-ins wherever you are. On a phone the coach view has Clients, Library, Messages and My view.</p>
    <p class="small">Open <b>${esc(
      siteBase()
        .replace(/^https?:\/\//, '')
        .replace(/\/$/, ''),
    )}</b> on your phone and sign in with the same email. To keep it on your home screen, use your browser's Share or menu button, then Add to Home Screen.</p>
    <div class="cs-qr" id="csAppQr"></div></div>
    <div class="sheet-f"><button class="btn" data-act="csAppDone">Done</button></div>`,
  );
  qrSvg(siteBase(), 180)
    .then(svg => $('#csAppQr') && ($('#csAppQr').innerHTML = svg))
    .catch(() => {});
};
A.csAppDone = () => {
  CO.appSeen = 1;
  saveCO();
  closeSheet();
  render();
};
/* opening a Sample client counts as looking round */
function csSampleSeen(/** @type {string} */ id) {
  if (CO.sampleSeen) return;
  const c = clientList().find(x => x.id === id);
  if (c && c.kind === 'sample') {
    CO.sampleSeen = 1;
    saveCO();
  }
}

/* ---------- sharing their page: the link, a QR code and the captions Ember AI drafted; Ember never posts ---------- */
A.csShare = async () => {
  const page = CG.page;
  if (!page || !page.slug) return A.cgPage();
  const link = cgPageLink(page.slug),
    caps = (CO.captions || []).filter(c => typeof c === 'string' && c);
  openSheet(
    `${sh('Share your page')}<div class="sheet-b"><p class="small">People who open your link read your page and apply. Applications land in Leads, and you choose who to take on.${page.open === false ? ' <b>Your page is not taking applications at the moment</b>; switch that on under Your page.' : ''}</p>
    <div class="card stack"><div class="small ell" id="csLink"><b>${esc(link)}</b></div><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ember" data-act="csShareGo" style="width:auto">${ic('send')} Share</button><button class="btn sm ghost" data-act="csShareCopy" data-t="link" style="width:auto">${ic('copy')} Copy the link</button><button class="btn sm ghost" data-act="csQrSave" style="width:auto">Save the QR code</button></div></div>
    <div class="cs-qr" id="csQr"></div><p class="tiny muted" style="text-align:center">For a poster, a card or a screen at the gym: people point their phone's camera at it.</p>
    ${caps.length ? `<div class="grp">Captions to start from</div>${caps.map((c, i) => `<div class="card stack cs-cap"><p class="small" style="white-space:pre-wrap">${esc(c)}</p><button class="link" data-act="csShareCopy" data-t="cap" data-i="${i}" style="align-self:flex-start">${ic('copy')} Copy</button></div>`).join('')}<p class="tiny muted">Drafted by Ember AI from your own words. Read each before you post it, and add your link. Ember never posts for you.</p>` : ''}</div>`,
    true,
  );
  try {
    const svg = await qrSvg(link, 200);
    if ($('#csQr')) $('#csQr').innerHTML = svg;
  } catch (e) {}
};
A.csShareGo = async () => {
  const link = cgPageLink(CG.page.slug);
  try {
    await navigator.share({ title: CG.page.name, url: link });
  } catch (e) {
    if (e && e.name !== 'AbortError') copyText(link, 'Link copied.');
  }
};
A.csShareCopy = ({ t, i }) =>
  t === 'cap'
    ? copyText((CO.captions || [])[+i] || '', 'Caption copied. Add your link where you post it.')
    : copyText(cgPageLink(CG.page.slug), 'Link copied.');
A.csQrSave = async () => {
  const svg = await qrSvg(cgPageLink(CG.page.slug), 1024).catch(() => '');
  if (!svg) return toast('The QR code could not be made.');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  a.download = 'ember-train-' + CG.page.slug + '-qr.svg';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

/* ---------- Stuck? Ask: Ember AI answers from Ember's own notes on how it works, and nothing else ---------- */
A.csAsk = () => {
  openSheet(
    `${sh('Stuck? Ask')}<div class="sheet-b"><label class="f">Your question<input class="inp" id="csQ" maxlength="300" placeholder="How do clients pay me?" autocomplete="off"></label>
    <div id="csA" aria-live="polite"></div><p class="tiny muted">Ember AI answers from Ember's own notes on how it works. If they do not cover it, write to hello@embertrain.com.</p></div>
    <div class="sheet-f"><button class="btn" data-act="csAskGo" id="csAskGo">Ask</button></div>`,
  );
  setTimeout(() => $('#csQ') && $('#csQ').focus(), 50);
};
A.csAskGo = async () => {
  const q = ($('#csQ').value || '').trim();
  if (q.length < 4) return toast('Ask a question in a few words.');
  if (!AI.sample)
    return ($('#csA').innerHTML =
      `<p class="small">Ember AI is not available here. Write to hello@embertrain.com and a person will answer.</p>`);
  const go = $('#csAskGo');
  go.disabled = true;
  go.textContent = 'Asking…';
  try {
    const r = await AI.sample.json(['coach_help', { question: q }], { cache: false });
    const a = String((r && r.answer) || '')
      .replace(/[<>]/g, '')
      .slice(0, 600);
    $('#csA').innerHTML = a
      ? `<div class="card stack cs-answer"><p class="small">${esc(a)}</p>${r.found === false ? `<a class="link small" href="mailto:hello@embertrain.com">Write to hello@embertrain.com</a>` : ''}</div>`
      : '';
  } catch (e) {
    toast(aiError(e));
  }
  if ($('#csAskGo')) {
    go.disabled = false;
    go.textContent = 'Ask';
  }
};
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && /** @type {HTMLElement} */ (e.target).id === 'csQ') A.csAskGo();
});
