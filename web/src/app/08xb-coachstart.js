/* ================= a coach's first run =================
   The plan "Coach onboarding: review and plan", approved by the owner on 3 December 2026. The rules (steps,
   what can be read from a coach's own words, the checklist, a new client's first fortnight) are in
   coachstart.js; this file is the screens.

     coach account        the date of birth (18 and over) and the coach terms, in place of the everyday health
                          screen: a coach is asked about their own health information only when they open their
                          own diary (consentGate)
     about                their name and one box: a few lines about their coaching, read as they type, and
                          what they already use (files, links, a long paste), held by 08xc-context.js
     set-up               one screen of short lines (owner's request, 4 December 2026, after "still not happy":
                          the review and the week were two long forms). Each line says what it holds now and
                          opens to change; a tick leaves it out. What every new client gets (welcome,
                          consultation, check-in with its day and time, first package), then how the coach
                          works (page, replies, calls, ready-made rules). Their own material stands wherever
                          it had something to say (each line opens beside its original), Ember AI's draft
                          from their lines fills the rest (task coach_setup), Ember's starters where neither
                          gave a form. The client's phone and first fortnight are beside it and follow
                          every change.
     first clients        bringing them over, inviting one, or looking round with the Sample clients first

   It lies over the coach's desk (#csRun) and sheets open above it. "Do this later" keeps data-act
   coachSetupLater. Nothing here sends anything to a client: what is set is what each new client gets once
   they accept. Afterwards the desk carries "Get set up" until each thing is done or the coach hides it. */
const CS = {
  step: 'about',
  draft: /** @type {any} */ (null),
  ai: false,
  from: /** @type {Record<string, string>} */ ({}), // each part: 'own' (their material), 'ai' or 'starter'
  src: /** @type {Record<string, string>} */ ({}), // each part read from their material: which piece
  orig: '', // the part whose original is open beside it
  open: '', // the line of the set-up that is open to change
  keep: { page: true, welcome: true, consult: true, checkin: true, pkg: true },
  about: /** @type {any} */ ({ desc: '' }),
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
const CS_ORDER = ['terms', 'about', 'setup', 'bring'];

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
  // what a coach adds in the first box is held by the context reader, which tells this screen when it changes
  if (!CX.busy) ctxFresh();
  CX.changed = csCtxChanged;
  csWire(el);
  document.body.classList.add('cs-on');
  csStep('coach_account');
  csDraw();
}
function csClose() {
  const el = $('#csRun');
  if (el) el.remove();
  if (CX.changed) Object.assign(CX, { changed: null, step: 'done' }); // the desk's own sheet starts afresh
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

/* ---------- about your coaching: one box for their words, their files and their links ---------- */
const csCanRead = () => !!AI.sample;
const csCanLink = () => csCanRead() && Store.durable && authConfigured();
function csAboutStep() {
  const a = CS.about;
  return `<div class="cs-col"><h1 id="csT">Set up your coaching in a minute</h1>
    <p class="cs-lead">Say how you coach${csCanRead() ? ', add what you already use, or both' : ''}. Ember AI builds your page, your welcome, your forms and a first package for you to check. Nothing reaches a client.</p>
    <label class="f">Your name, as clients will see it<input class="inp" id="csName" maxlength="40" value="${esc(CS.name)}" autocomplete="name" data-on="csName"></label>
    <div class="cs-box" id="csBox"><textarea class="cs-desc" id="csDesc" aria-label="Your coaching" rows="5" maxlength="1200" data-on="csDesc" autofocus placeholder="For example: I coach busy parents online, mostly fat loss and getting stronger. About 12 clients on Trainerize, check-ins on Sunday evenings, and I reply within a day on weekdays.">${esc(a.desc)}</textarea>
      <div class="cs-srcs" id="csSrcs">${csSrcsHtml()}</div>
      ${
        csCanRead()
          ? `<div class="cs-box-f"><button type="button" class="btn sm ghost" data-act="csAdd" id="csAdd">${ic('upload')} Add files</button><span class="tiny muted">Your forms, welcome pack or guides: PDF, Word, Excel or photos${csCanLink() ? '. Or paste a link to a Google Sheet, Doc or Form' : ''}.</span></div>`
          : ''
      }</div>
    <div class="cs-read" id="csRead" aria-live="polite">${csReadLine()}</div>
    <div class="cs-acts"><button class="btn ember" data-act="csDraft" id="csDraftGo">${ic('spark')} Build my set-up</button>
    <button class="link" data-act="csStarters">Skip this and start from Ember's starters</button></div>
    <p class="tiny muted">When you tap Build, your words and the words of what you added go to Ember AI, an outside AI service in the United States. Bring your own templates, never a client’s filled-in copy: nothing about any client is sent, and a list of clients is set aside on this device. Ember never asks for a password to another app.</p></div>`;
}
/* what they added, as chips in the box; anything that cannot be read says why underneath */
function csSrcsHtml() {
  if (!CX.srcs.length && !CX.err) return '';
  const off = s => s.state === 'bad' || s.state === 'people' || s.state === 'fail';
  return `${CX.srcs
    .map(
      s =>
        `<span class="cs-src ${off(s) ? 'off' : ''} ${s.state === 'read' ? 'done' : ''}">${s.state === 'now' ? `<span class="spinner sm"></span>` : ic(s.state === 'read' ? 'check' : ctxSrcIcon(s))}<b class="ell">${esc(s.name)}</b>${CS.busy ? '' : `<button type="button" class="cs-src-x" data-act="ctxDrop" data-id="${s.id}" aria-label="Remove ${esc(s.name)}">${ic('x')}</button>`}</span>`,
    )
    .join('')}${CX.srcs
    .filter(off)
    .map(
      s =>
        `<p class="tiny cs-src-n"><b>${esc(s.name)}:</b> ${esc(ctxSrcState(s))}${s.state === 'people' ? '. Bring your clients in with Moving to Ember, at the end of this set-up.' : ''}</p>`,
    )
    .join('')}${CX.err && !CX.srcs.some(s => s.state === 'fail') ? `<p class="tiny cs-src-n">${esc(CX.err)}</p>` : ''}`;
}
/* the context reader (08xc-context.js) calls this whenever what was added, read or ticked changes */
function csCtxChanged() {
  if (CS.step === 'about') {
    const el = $('#csSrcs');
    if (el) el.innerHTML = csSrcsHtml();
    if (CS.busy && CX.busy && $('#csRead')) $('#csRead').innerHTML = `<span class="small muted">${esc(CX.busy)}</span>`;
  } else if (CS.step === 'setup') {
    const el = $('#csExtra');
    if (el) el.outerHTML = csExtraCard();
  }
}
A.csAdd = async () => {
  const files = await mvPickMany(
    'application/pdf,.pdf,.docx,.xlsx,.csv,.tsv,.txt,.md,text/plain,image/jpeg,image/png,image/webp',
  );
  if (files.length) ctxAddFiles(files);
};
/* files dropped anywhere on the step; a link or a long document pasted into the box becomes something added,
   so the box keeps only the coach's own few lines */
function csWire(/** @type {HTMLElement} */ el) {
  const on = () => CS.step === 'about' && csCanRead() && !CS.busy,
    over = (/** @type {boolean} */ y) => $('#csBox') && $('#csBox').classList.toggle('over', y);
  el.addEventListener('dragover', e => {
    if (!on()) return;
    e.preventDefault();
    over(true);
  });
  el.addEventListener('dragleave', () => over(false));
  el.addEventListener('drop', e => {
    if (!on()) return;
    e.preventDefault();
    over(false);
    ctxAddFiles([...((e.dataTransfer && e.dataTransfer.files) || [])]);
  });
  el.addEventListener('paste', e => {
    const t = /** @type {HTMLElement} */ (e.target);
    if (!on() || !t || t.id !== 'csDesc') return;
    const files = [...((e.clipboardData && e.clipboardData.files) || [])],
      text = ((e.clipboardData && e.clipboardData.getData('text/plain')) || '').trim();
    if (files.length) {
      e.preventDefault();
      return void ctxAddFiles(files);
    }
    const links = csCanLink() && /^(https?:\/\/\S+\s*)+$/i.test(text) ? ctxLinks(text) : [];
    if (links.length) {
      e.preventDefault();
      return void ctxAddLinks(links);
    }
    if (pastedDoc(text)) {
      e.preventDefault();
      ctxAddText(text);
    }
  });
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
  // how many clients, where from and the check-in day are read from their words, and said back
  const r = readAbout(el.value),
    a = CS.about;
  if (r.from) a.from = r.from;
  if (r.size) a.size = r.size;
  if (Number.isInteger(r.wd)) {
    a.wd = r.wd;
    if (r.tm) a.tm = r.tm;
  }
  if (!CS.busy) $('#csRead').innerHTML = csReadLine();
};
function csAboutKeep() {
  const n = ($('#csName') ? $('#csName').value : CS.name).trim();
  if (!n) {
    toast('Add the name your clients will see.');
    if ($('#csName')) $('#csName').focus();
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
A.csStarters = () => {
  if (CS.busy || !csAboutKeep()) return;
  CS.draft = csStarterDraft();
  CS.week.hours = CS.week.hours || readAbout(CS.about.desc).hours || '';
  CS.ai = false;
  CS.from = { welcome: 'starter', consult: 'starter', checkin: 'starter' };
  CS.src = {};
  CS.open = '';
  CS.keep = { page: false, welcome: true, consult: true, checkin: true, pkg: false };
  csGo('setup');
};
/* Ember AI's draft from the coach's words alone (task coach_setup), checked again here */
async function csAskSetup(/** @type {string} */ words) {
  const raw = await AI.sample.json(
    [
      'coach_setup',
      {
        about: words.slice(0, 1200),
        name: CS.name,
        size: CS.about.size || 'not said',
        from: CS.about.from || 'not said',
        habits: HABIT_LIB.map(h => h.n).join(' | '),
      },
    ],
    { cache: false },
  );
  const got = coachSetupCheck(raw);
  if (got && got.pkg) {
    // the app keeps only habits that are in Ember's own library, word for word
    const names = new Set(HABIT_LIB.map(h => h.n));
    got.pkg.habits = got.pkg.habits.filter(h => names.has(h));
    if (!got.pkg.lessons.length && !got.pkg.habits.length) got.pkg = null;
  }
  if (!got) throw Object.assign(new Error('nothing usable'), { code: 'invalid_json' });
  return got;
}
/* the pieces of a coach's own material that take a place in the set-up, and the ones kept beside it */
const CS_CORE = ['consult', 'checkin', 'welcome', 'about'];
const CS_NOTED = ['screening', 'people', 'programme', 'recipes'];
const csOwnPiece = (/** @type {string} */ part) => CX.pieces.find(p => p.id === CS.src[part]);
const csExtras = () => CX.pieces.filter(p => !CS_CORE.includes(p.kind) && !CS_NOTED.includes(p.kind));
const csHasOwn = () => Object.values(CS.from).some(v => v === 'own' || v === 'mix');
A.csDraft = async () => {
  if (CS.busy || !csAboutKeep()) return;
  // a link typed among their words is read as a link, and is not part of the description
  let words = CS.about.desc.trim();
  if (csCanLink()) {
    const typed = words.match(/https?:\/\/\S+/gi) || [];
    if (typed.length) {
      ctxAddLinks(ctxLinks(typed.join(' ')));
      words = words
        .replace(/https?:\/\/\S+/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }
  }
  const toRead = csCanRead() && CX.srcs.some(s => ['new', 'fail', 'read'].includes(s.state));
  if (!toRead && words.length < 20)
    return toast(
      csCanRead()
        ? 'Say a little about your coaching, or add a file, so Ember AI has something to work from.'
        : 'A few more words, so Ember AI has something to work from.',
    );
  if (!AI.sample) return A.csStarters();
  const go = $('#csDraftGo'),
    idle = () => {
      CS.busy = false;
      if (!$('#csDraftGo')) return;
      go.disabled = false;
      go.innerHTML = `${ic('spark')} Build my set-up`;
      $('#csRead').innerHTML = csReadLine();
      csCtxChanged();
    };
  CS.busy = true;
  go.disabled = true;
  go.innerHTML = `<span class="spinner sm"></span> Building your set-up`;
  csCtxChanged();
  let ai = null;
  if (words.length >= 20) {
    $('#csRead').innerHTML =
      `<ol class="cs-making">${['Your page', 'Your welcome', 'Your consultation form', 'Your weekly check-in', 'A first package'].map((t, i) => `<li style="animation-delay:${i * 0.9}s">${esc(t)}</li>`).join('')}</ol>`;
    try {
      ai = await csAskSetup(words);
    } catch (e) {
      idle();
      if (e && (e.code === 'ai_declined' || e.code === 'ai_off'))
        return toast(
          'No problem. Start from Ember’s starters, or switch Ember AI on under Settings, Ember AI and automations.',
        );
      return toast(aiError(e));
    }
  }
  if (toRead) await ctxReadAll();
  if (!ai && !CX.pieces.some(p => !CS_NOTED.includes(p.kind))) {
    const why = CX.err;
    idle();
    return toast(why || 'Nothing Ember can use was found in that. Add the form or guide itself, or say how you coach.');
  }
  CS.busy = false;
  csMerge(ai);
  csGo('setup');
};
/* One set-up from both: the coach's own material stands wherever it has something to say, Ember AI's draft
   fills what it does not, and Ember's starter stands in for a form neither gave. CS.from says which. */
function csMerge(/** @type {any} */ ai) {
  const d = { ...csStarterDraft(), ...(ai || {}) },
    first = (/** @type {string} */ k) => CX.pieces.find(p => p.kind === k);
  CS.from = {};
  CS.src = {};
  CS.orig = '';
  CS.open = '';
  for (const kind of ['consult', 'checkin']) {
    const p = first(kind);
    if (p) {
      d[kind] = { title: p.title, qs: p.qs };
      CS.src[kind] = p.id;
    }
    CS.from[kind] = p ? 'own' : d[kind] ? 'ai' : 'starter';
  }
  const w = first('welcome');
  if (w) {
    d.welcome = String(w.text).slice(0, 600);
    CS.src.welcome = w.id;
  }
  CS.from.welcome = w ? 'own' : ai ? 'ai' : 'starter';
  const ab = first('about'),
    pg = d.page || { about: '', offers: '', how: '' };
  if (ab) {
    d.page = { about: ab.about || pg.about, offers: ab.offers || pg.offers, how: ab.how || pg.how };
    CS.src.page = ab.id;
  }
  const hasPage = !!(d.page && (d.page.about || d.page.offers || d.page.how));
  // a page partly theirs says so: Ember AI's words are never passed off as the coach's own
  const filled = ab && ['about', 'offers', 'how'].some(f => !ab[f] && pg[f]);
  if (hasPage) CS.from.page = ab ? (filled ? 'mix' : 'own') : 'ai';
  if (d.pkg) CS.from.pkg = 'ai';
  CS.draft = d;
  CS.ai = !!ai;
  // a form nobody gave falls back to Ember's starter: a new client is never left with no form
  CS.keep = { page: hasPage, welcome: true, consult: true, checkin: true, pkg: !!d.pkg };
  if (ai) {
    if (!CS.about.size && ai.size) CS.about.size = ai.size;
    if (!CS.about.from && ai.from) CS.about.from = ai.from;
    if (ai.ck && !Number.isInteger(CS.about.wd)) Object.assign(CS.week, { wd: ai.ck.wd, tm: ai.ck.tm });
    if (ai.hours) CS.week.hours = ai.hours;
    else CS.week.hours = CS.week.hours || readAbout(CS.about.desc).hours || '';
  }
}

/* ---------- the set-up, with what a client sees beside it ---------- */
const CS_FROM_T = {
  own: 'From your material',
  mix: 'Yours, with gaps drafted by Ember AI',
  ai: 'Drafted by Ember AI',
  starter: 'Ember’s starter',
};
function csSetupStep() {
  const d = CS.draft || csStarterDraft(),
    k = CS.keep,
    w = CS.week,
    own = csHasOwn(),
    qList = f => `<ol class="cs-qs">${f.qs.map(q => `<li>${esc(q.t)}</li>`).join('')}</ol>`,
    // beside a part that came from the coach's own material: where it came from, and the original to check
    mark = id =>
      own && CS.from[id]
        ? `<span class="pill ${CS.from[id] === 'own' || CS.from[id] === 'mix' ? 'gold' : ''}">${CS_FROM_T[CS.from[id]]}</span>`
        : '',
    orig = id => {
      const p = csOwnPiece(id);
      if (!p) return '';
      const open = CS.orig === id;
      return `<button class="link cs-orig-b" data-act="csOrig" data-k="${id}" aria-expanded="${open}">${open ? 'Close your original' : 'See your original'}</button>${open ? `<div class="cx-look"><div class="cx-mine"><div class="tiny muted">What Ember AI read</div>${ctxPieceBody(p)}</div>${ctxOrigHtml(p)}</div>` : ''}`;
    },
    chk = (id, on, label, act = 'csTick') =>
      `<button class="chk" id="${id}" data-act="${act}" data-k="${id}" aria-pressed="${on}"><span class="tb"></span><span>${label}</span></button>`,
    days = (name, sel, multi) =>
      `<div class="cs-days" role="group" aria-label="${multi ? 'Days' : 'Check-in day'}">${WEEKDAYS.map((x, i) => `<button type="button" data-act="csDay" data-k="${name}" data-v="${i}" aria-pressed="${multi ? sel.includes(i) : sel === i}" aria-label="${x}">${x.slice(0, 3)}</button>`).join('')}</div>`,
    // one line each: what it is and what it says now. A tap opens it to change; the tick leaves it out.
    row = (id, icon, title, inner, can = false) => {
      const open = CS.open === id;
      return `<section class="cs-row cs-part ${open ? 'open' : ''} ${can && !k[id] ? 'off' : ''}" id="csP-${id}"><div class="cs-row-h"><button class="cs-row-b" data-act="csRow" data-k="${id}" aria-expanded="${open}"><span class="cs-row-i">${ic(icon)}</span><span class="grow"><span class="cs-row-t"><b>${title}</b>${mark(id)}</span><small id="csS-${id}">${esc(csSum(id))}</small></span><span class="cs-row-c">${ic('chev-r')}</span></button>${can ? `<button class="chk cs-keep" data-act="csKeep" data-k="${id}" aria-pressed="${k[id]}" aria-label="Keep ${title}"><span class="tb"></span></button>` : ''}</div><div class="cs-in stack">${inner}${orig(id)}</div></section>`;
    };
  const page = d.page || { about: '', offers: '', how: '' };
  const hasPage = !!(page.about || page.offers || page.how);
  const client = [
    row(
      'welcome',
      'chat',
      'Welcome message',
      `<textarea class="inp" id="csHello" rows="4" maxlength="600" data-on="csHello" aria-label="Your welcome">${esc(d.welcome || '')}</textarea><p class="tiny muted">In your conversation with each new client, the day they accept.</p>`,
      true,
    ),
    row(
      'consult',
      'edit',
      'Consultation form',
      d.consult
        ? qList(d.consult)
        : `<p class="small muted">Ember’s starter consultation form. Write your own under Forms whenever you like.</p>`,
      true,
    ),
    row(
      'checkin',
      'check',
      'Weekly check-in',
      `${
        d.checkin
          ? qList(d.checkin)
          : `<p class="small muted">Ember’s starter check-in. Their figures for the week come with every answer.</p>`
      }<div class="f cs-f"><span>The day and time it is due</span>${days('wd', w.wd, false)}</div>
      <label class="f">At<input class="inp" type="time" id="csTm" value="${w.tm}" data-on="csWk"></label>
      ${chk('auto', w.auto, 'Send it for me, in my words, at that time where they are')}
      ${chk('late', w.late, 'Remind them once if it is not in after a day')}`,
      true,
    ),
    d.pkg
      ? row(
          'pkg',
          'flag',
          'First phase',
          `${d.pkg.about ? `<p class="small">${esc(d.pkg.about)}</p>` : ''}<ol class="cs-qs">${d.pkg.lessons.map((l, i) => `<li><b>Week ${i + 1}:</b> ${esc(l.t)}</li>`).join('')}${d.pkg.habits.map(h => `<li><b>Habit:</b> ${esc(h)}</li>`).join('')}</ol><p class="tiny muted">It starts for each new client the day they join. Change it under Phases in your Library.</p>`,
          true,
        )
      : '',
  ];
  const yours = [
    hasPage
      ? row(
          'page',
          'user',
          'Your page',
          `<label class="f">About you<textarea class="inp" id="csAbout" rows="3" maxlength="600">${esc(page.about)}</textarea></label>
      <label class="f">What you offer<textarea class="inp" id="csOffers" rows="3" maxlength="600">${esc(page.offers)}</textarea></label>
      <label class="f">How we work together<textarea class="inp" id="csHow" rows="3" maxlength="800">${esc(page.how)}</textarea></label><p class="tiny muted">People reach it from your link and apply. Add your photo and colour later.</p>`,
          true,
        )
      : '',
    row(
      'hours',
      'clock',
      'When you reply',
      `<label class="f">When clients can expect to hear from you<input class="inp" id="csHours" maxlength="100" value="${esc(w.hours)}" placeholder="I reply within a day, Monday to Friday." data-on="csWk"></label>`,
    ),
    row(
      'call',
      'cal',
      'Calls clients can book',
      `${chk('call', w.call, 'Put up times clients can book')}
      <div class="stack ${w.call ? '' : 'hide'}" id="csCall">${days('days', w.days, true)}
      <div class="grid3"><label class="f">From<input class="inp" type="time" id="csFrom" value="${w.from}" data-on="csWk"></label><label class="f">To<input class="inp" type="time" id="csTo" value="${w.to}" data-on="csWk"></label><label class="f">Each<select class="inp" id="csMins" data-on="csWk">${[15, 20, 30, 45, 60].map(m => `<option value="${m}" ${m === w.mins ? 'selected' : ''}>${m} min</option>`).join('')}</select></label></div>
      <p class="tiny muted" id="csCallN">${csCallWords()}</p></div>`,
    ),
    row(
      'sets',
      'bolt',
      'Ready-made rules',
      `<p class="tiny muted">Your own words at the right moment. Each waits in To do for you to send until you say otherwise.</p>
      ${Object.entries(AUTO_SETS)
        .map(([id, s]) =>
          chk(
            'set-' + id,
            !!w.sets[id],
            `<b>${esc(s.name)}</b><small class="muted" style="display:block;font-weight:400">${esc(s.about)}</small>`,
          ),
        )
        .join('')}`,
    ),
  ];
  const first = (CS.name || '').split(/\s+/)[0];
  return `<div class="cs-split cs-ready"><div class="cs-col"><div class="row" style="gap:8px;flex-wrap:wrap"><h1 id="csT">${first ? esc(first) + ', your' : 'Your'} coaching is ready to check</h1></div>
    <p class="cs-lead">${own ? `<span class="pill gold">From your own material</span> ` : CS.ai ? `<span class="pill gold">Drafted by Ember AI</span> ` : `<span class="pill">Ember's starters</span> `}${own ? (CS.ai ? 'Your own words wherever you gave them, and Ember AI’s draft for the rest.' : 'Read by Ember AI from what you added, in your own words.') + ' Open a line to check it against your original.' : CS.ai ? 'Open any line to change it, or untick it to leave it out.' : 'Ready for your first client. Open any line to change it.'} Nothing goes to anyone yet.</p>
    <div class="grp">What every new client gets</div><div class="card cs-rows">${client.join('')}</div>
    <div class="grp">How you work</div><div class="card cs-rows">${yours.join('')}</div>
    ${csExtraCard()}
    <div class="cs-acts"><button class="btn ember" data-act="csSetupNext">Looks good. Next: your first clients</button><button class="link" data-act="csBack">Back</button></div></div>
    <aside class="cs-side" aria-label="What a new client sees"><div id="csPhoneW">${csPhone()}</div><div id="csFort">${csFortnight()}</div></aside></div>`;
}
/* a line's summary: what it says now, in a few words */
function csSum(/** @type {string} */ id) {
  const d = CS.draft || csStarterDraft(),
    w = CS.week,
    cut = (/** @type {string} */ t) => {
      const s = String(t || '')
        .replace(/\s+/g, ' ')
        .trim();
      return s.length > 90 ? s.slice(0, 88).trimEnd() + '…' : s;
    },
    qs = f => `${f.title} · ${f.qs.length} question${f.qs.length === 1 ? '' : 's'}`;
  if (id === 'welcome')
    return cut($('#csHello') ? $('#csHello').value : d.welcome) || 'Nothing written: no message is sent';
  if (id === 'consult') return (d.consult ? qs(d.consult) : 'Ember’s starter form') + ' · sent once, when they join';
  if (id === 'checkin')
    return `${d.checkin ? qs(d.checkin) : 'Ember’s starter form'} · ${WEEKDAYS[w.wd]}s at ${w.tm}${w.auto ? ', sent for you' : ''}`;
  if (id === 'pkg')
    return d.pkg
      ? `${d.pkg.title} · ${[d.pkg.lessons.length && d.pkg.lessons.length + ' lesson' + (d.pkg.lessons.length === 1 ? '' : 's'), d.pkg.habits.length && d.pkg.habits.length + ' habit' + (d.pkg.habits.length === 1 ? '' : 's')].filter(Boolean).join(', ')}`
      : '';
  if (id === 'page')
    return cut($('#csAbout') ? $('#csAbout').value : (d.page || {}).about) || 'What people read before they apply';
  if (id === 'hours') return cut(w.hours) || 'Not said yet';
  if (id === 'call')
    return w.call && w.days.length
      ? `${w.days.map(i => WEEKDAYS[i].slice(0, 3)).join(', ')}, ${w.from} to ${w.to}`
      : 'Off for now';
  const on = Object.keys(w.sets).filter(s => w.sets[s] && AUTO_SETS[s]);
  return on.length ? on.map(s => AUTO_SETS[s].name).join(', ') : 'None for now';
}
/* after any change: every line's summary, the client's phone and their first fortnight */
function csFresh() {
  for (const el of $$('#csBody [id^="csS-"]')) el.textContent = csSum(el.id.slice(4));
  const p = $('#csPhoneW');
  if (p) p.innerHTML = csPhone();
  const f = $('#csFort');
  if (f) f.innerHTML = csFortnight();
  const n = $('#csCallN');
  if (n) n.textContent = csCallWords();
}
/* open one line to change it; opening another closes the first */
A.csRow = ({ k }) => {
  CS.open = CS.open === k ? '' : k;
  for (const el of $$('#csBody .cs-row')) {
    const on = el.id === 'csP-' + CS.open;
    el.classList.toggle('open', on);
    $('.cs-row-b', el).setAttribute('aria-expanded', String(on));
  }
  csFresh();
};
/* everything else that was in the coach's material: kept for the Forms page, the Library and Your habits when
   ticked, and what Ember does not bring in said plainly */
function csExtraCard() {
  const ex = csExtras(),
    noted = CX.pieces.filter(p => CS_NOTED.includes(p.kind)),
    people = CX.srcs.filter(s => s.state === 'people');
  if (!ex.length && !noted.length && !people.length && !CX.missed.length) return '<div id="csExtra" hidden></div>';
  const row = p => {
    const open = CX.open === p.id,
      body = ctxPieceBody(p);
    return `<div class="cx-piece ${CX.keep.has(p.id) ? '' : 'off'}" id="cx-${p.id}"><div class="cx-ph"><button class="chk" data-act="ctxKeep" data-id="${p.id}" aria-pressed="${CX.keep.has(p.id)}" aria-label="Keep ${esc(p.title || p.name || CTX_KIND_T[p.kind])}"><span class="tb"></span></button><span class="grow"><b>${esc(p.kind === 'habit' ? p.name : p.title || CTX_KIND_T[p.kind])}</b> <span class="pill">${CTX_KIND_T[p.kind]}</span><small>${esc(ctxPieceSub(p))}</small></span>${body ? `<button class="link" data-act="ctxLook" data-id="${p.id}" aria-expanded="${open}">${open ? 'Close' : 'Look'}</button>` : ''}</div>${open && body ? `<div class="cx-look"><div class="cx-mine"><div class="tiny muted">What Ember AI read</div>${body}</div>${ctxOrigHtml(p)}</div>` : ''}</div>`;
  };
  const note = (icon, t, s) =>
    `<div class="cx-src off">${ic(icon)}<span class="grow"><b>${esc(t)}</b><small>${esc(s)}</small></span></div>`;
  return `<section class="card stack cs-part" id="csExtra"><div><h2>Also in your material</h2><p class="tiny muted">${ex.length ? 'Kept as your own when ticked: forms on your Forms page, guides, checklists and links in your Library, habits under Your habits. None of it is sent to a client.' : 'What Ember does not bring in by itself.'}</p></div>
    ${ex.length ? `<div class="stack cx-list">${ex.map(row).join('')}</div>` : ''}
    ${
      noted.length || people.length
        ? `<div class="stack cx-list">${noted
            .map(p =>
              note(
                p.kind === 'programme' ? 'dumbbell' : 'label',
                p.title || CTX_KIND_T[p.kind],
                p.kind === 'programme' || p.kind === 'recipes'
                  ? ctxPieceSub(p) + ' Offered when you finish here.'
                  : ctxPieceSub(p),
              ),
            )
            .join(
              '',
            )}${people.map(s => note('users', s.name, 'A list of people: not sent to Ember AI. Bring them in with Moving to Ember, on the last step.')).join('')}</div>`
        : ''
    }
    ${CX.missed.length ? `<p class="tiny muted">Left out because it fits nothing above: ${esc(CX.missed.join('; '))}.</p>` : ''}</section>`;
}
A.csOrig = ({ k }) => {
  csSetupKeep();
  CS.orig = CS.orig === k ? '' : k;
  const y = $('#csRun').scrollTop;
  csDraw();
  $('#csRun').scrollTop = y;
};
I.csHello = el => {
  if (CS.draft) CS.draft.welcome = el.value;
  csFresh();
};
A.csKeep = ({ k }, el) => {
  CS.keep[k] = !CS.keep[k];
  el.setAttribute('aria-pressed', String(CS.keep[k]));
  $('#csP-' + k).classList.toggle('off', !CS.keep[k]);
  csFresh();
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
  csStep('coach_week');
  csGo('bring');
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

/* ---------- how the week runs: lines of the same screen ---------- */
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
const csWeekRedraw = () => csFresh();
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

/* ---------- first clients ---------- */
function csBringStep() {
  const from = CS.about.from || '',
    moving = from && from !== 'none',
    app = moving ? (COACH_FROM.find(x => x[0] === from) || ['', 'another app'])[1] : '',
    planNote =
      planIsOn() && !(PAY.plan && PAY.plan.coach && PAY.plan.coach.live)
        ? payCanBuy()
          ? `<p class="tiny muted">Inviting a real client needs a plan, free for the first ${trialDays()} days. It is on your list under Get set up.</p>`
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
            from === 'sheet' ? 'Bring your clients in from a list' : 'Bring your clients over from ' + esc(app),
            from === 'sheet'
              ? 'Drop in your spreadsheet or paste your list. You tick who comes over.'
              : 'Export your client list and programmes from ' +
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
    }${big('look', 'users', 'Take the tour first', 'A walk round every screen on invented clients, marked Sample. Nothing reaches a real person.')}</div>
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
  const rest = ctxHandOffList();
  if (fails.length) toast('Saved, except ' + fails.join(' and ') + '. Try again from Get set up.');
  else if (rest.length)
    toast(
      `Your coaching is set up. ${rest.length === 1 ? (rest[0].kind === 'programme' ? 'A programme was' : 'Recipes were') : 'A programme and recipes were'} also in your material.`,
      'good',
      { label: 'Read', act: 'ctxRest' },
    );
  else toast('Your coaching is set up.', 'good');
  if (then === 'bring') A.mvOpen();
  else if (then === 'invite') A.cgInvite();
  else if (then === 'look') A.tuStart();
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
    const form = {
      id: newId(),
      kind,
      title: f.title,
      qs: f.qs,
      at: today(),
      ...(CS.from[kind] === 'own' ? { rd: 1 } : { ai: 1 }),
    };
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
  // the rest of their own material that was ticked: forms, guides, checklists, links and habits
  const extra = csExtras().filter(p => CX.keep.has(p.id));
  if (extra.length)
    try {
      await ctxSavePieces(extra, false);
    } catch (e) {
      fails.push('some of your own material');
    }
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
    trialDays: trialDays(),
    plan: pc.live ? pc.tier || 'on' : '',
    clients: (CG.clients || []).filter(l => l.status !== 'invited').length,
    invited: (CG.clients || []).filter(l => l.status === 'invited').length,
    from: (CO.about && CO.about.from) || '',
    page: CG.page || null,
    progs: lbProgs().length,
    nutOnly: nutritionOnly((CO.about && CO.about.desc) || ''),
    recipes: (LIB.items || []).filter(x => x.kind === 'recipe' || x.kind === 'menu').length,
    app: isNative() || !!CO.appSeen,
    tour: tourProgress('coach', CO.tour, tuWho('coach')),
    sales:
      slOn() && !SLS.sample && Array.isArray(SLS.home) && slOwner()
        ? { calls: slSetupFacts().types > 0, leads: SLS.leads.length }
        : null,
    terms: coachingOn() && TRN.at ? TRN.rows.length : null,
  };
};
/* Get set up has something left on it, whether or not the coach hid it: Arrange, Settings and the command bar
   offer it back only then */
function csSetupLeft() {
  if (!(coachingOn() || (guided() && CO.about)) || DEMO || !P.coachSetup) return false;
  return setupItems(csSetupState()).some(x => !x.done);
}
function csSetupCard() {
  if (CO.setupHide || !csSetupLeft()) return '';
  const items = setupItems(csSetupState()),
    done = items.filter(x => x.done).length;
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
  const next = items.filter(x => !x.done).slice(0, CS_NEXT),
    // a thing just done lights up beside what is next, so finishing one is seen
    shown = csAllOpen ? items : items.filter(x => next.includes(x) || fresh.includes(x.k)),
    more = items.length - next.length;
  return `<section class="card stack cs-setup" id="csSetup" data-tour="setup.card"><div class="between"><div class="row" style="gap:12px">${ring}<div><h2>Get set up</h2><p class="tiny muted">${done} of ${items.length} done</p></div></div><button class="link" data-act="csHide">Hide</button></div>
    <div class="cs-items">${shown
      .map(
        x =>
          `<button class="cs-item ${x.done ? 'done' : ''} ${fresh.includes(x.k) ? 'just' : ''}" data-act="${x.act}" ${x.done ? 'aria-label="' + esc(x.t) + ', done"' : ''}><span class="cs-tick">${x.done ? ic('check') : ''}</span><span class="grow"><b>${esc(x.t)}</b><small>${esc(x.s)}</small></span>${x.done ? '' : ic('chev-r')}</button>`,
      )
      .join(
        '',
      )}</div>${more > 0 ? `<button class="link" data-act="csAll" aria-expanded="${csAllOpen}" style="align-self:flex-start">${csAllOpen ? 'Show only what is next' : `See all ${items.length} steps`}</button>` : ''}
    <div class="row" style="gap:16px;flex-wrap:wrap">${CG.page && CG.page.slug && CG.page.about && CG.page.photo ? `<button class="link" data-act="csShare">${ic('send')} Share your page</button>` : ''}${AI.sample ? `<button class="link" data-act="ctxOpen">${ic('upload')} Bring what you already use</button>` : ''}<button class="link" data-act="csAsk">${ic('chat')} Stuck? Ask</button><button class="link" data-act="coachSetup">${CO.starter ? 'Run the set-up again' : 'Run the set-up'}</button></div></section>`;
}
A.csHide = () => {
  CO.setupHide = 1;
  saveCO();
  render();
  const sheet = $('#dhArr');
  if (sheet) {
    sheet.innerHTML = dhArrangeHtml();
    return;
  }
  toast('Hidden. Bring it back from Arrange on Coach Command, or Settings, New clients.', '', {
    label: 'Undo',
    act: 'csShow',
  });
};
/* Get set up back on the dashboard, from Arrange, Settings, the command bar or Undo */
A.csShow = () => {
  if (!csSetupLeft()) return toast('Everything on Get set up is done.');
  delete CO.setupHide;
  saveCO();
  const sheet = $('#dhArr');
  if (sheet) sheet.innerHTML = dhArrangeHtml();
  const home = coHomeTab();
  if (!sheet && S.tab !== home) A.tab({ tab: home });
  else render();
  if (!sheet) toast('Get set up is back on Coach Command.', 'good');
};
A.csFlip = () => (CO.setupHide ? A.csShow() : A.csHide());
A.csLook = () => {
  if (!smpOn()) A.coDemoOn();
  const s = clientList().find(c => c.kind === 'sample');
  if (!s) return toast('There are no Sample clients. Show them again from Clients.');
  A.coClient({ id: s.id });
};
A.csPlan = () => A.payPlanFull();
A.csBring = () => A.mvOpen();
A.csPage = () => (typeof mhOn === 'function' && mhOn() ? A.mhGo({ v: 'page' }) : A.cgPage());
A.csCalls = async () => {
  await A.slOpen({ view: 'today' });
  A.slSetup();
};
A.csLead = async () => {
  await A.slOpen({ view: 'today' });
  A.slQuick();
};
A.csTerm = () => {
  const c = clientList().find(x => x.kind === 'live' && !x.self) || clientList().find(x => x.kind === 'manual');
  if (c) A.coClientAt({ id: c.id, t: 'bill' });
};
/* the next three things to do stand on the card; the rest, and what is done, are a press away */
const CS_NEXT = 3;
let csAllOpen = false;
A.csAll = () => {
  csAllOpen = !csAllOpen;
  render();
};
A.csProg = () => A.tab({ tab: 'ltrain' });
A.csFood = () => A.tab({ tab: 'recipes' });
A.csApp = () => {
  openSheet(
    `${sh('Ember on your phone')}<div class="sheet-b"><p>The same account on iPhone and Android: your clients, messages and check-ins wherever you are. On a phone the coach view has Command, Clients, Messages and More, with everything else under More.</p>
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
// the address on the web once it opens there; until then the one that opens the page inside Ember
const csPageLink = () => (wpLive() ? webLink(CG.page.slug) : cgPageLink(CG.page.slug));
A.csShare = async () => {
  const page = CG.page;
  if (!page || !page.slug) return A.cgPage();
  if (!WEB.asked) await wpLoad();
  const link = csPageLink(),
    caps = (CO.captions || []).filter(c => typeof c === 'string' && c);
  openSheet(
    `${sh('Share your page')}<div class="sheet-b"><p class="small">People who open your link read your page and apply. ${wpLive() ? '' : 'Your page on the web is not open yet, so this link opens it inside Ember. '}Applications land in Sales, and you choose who to take on.${page.open === false ? ' <b>Your page is not taking applications at the moment</b>; switch that on under Your page.' : ''}</p>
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
  const link = csPageLink();
  try {
    await navigator.share({ title: CG.page.name, url: link });
  } catch (e) {
    if (e && e.name !== 'AbortError') copyText(link, 'Link copied.');
  }
};
A.csShareCopy = ({ t, i }) =>
  t === 'cap'
    ? copyText((CO.captions || [])[+i] || '', 'Caption copied. Add your link where you post it.')
    : copyText(csPageLink(), 'Link copied.');
A.csQrSave = async () => {
  const svg = await qrSvg(csPageLink(), 1024).catch(() => '');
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
    <div id="csA" aria-live="polite"></div><p class="tiny muted">Ember AI answers from Ember's own notes on how it works. If they do not cover it, write to hello@embertrain.com.</p>${feedbackOn() ? `<button class="link" data-act="feedback" style="align-self:flex-start">Something is not working? Report it</button>` : ''}${tuOn() ? `<button class="link" data-act="tuOpen" style="align-self:flex-start">Or take the tour of the coach view</button>` : ''}</div>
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
