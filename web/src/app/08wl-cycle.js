/* ================= cycle tracking: a person's own =================
   Round 1 of "Cycle tracking: the plan" (owner's approval, 4 December 2026:
   https://claude.ai/artifact/541gvWVSpHE7TMgAA4HMA1). The rules are in cycle.js; this file holds the screens:
     - the switch and the set-up, with the consent, under Settings, Profile and targets
     - the log: one tap for a period starting or ending, and flow, symptoms and a note if she wants them
     - a few words beside the date on Today (never a card), one row in To do today on the days a period is
       expected, the days marked on the calendar, a Cycle view under Progress, and the days shaded on her
       weight chart
     - her own export, and one button that deletes all of it

   The rules that must hold:
     - It is off until the person switches it on, and nothing about it shows before then.
     - The record is a document of its own (CY, Store 'meta' 'cycle'), never part of the profile or a day. So it
       is not in what a coach is sent, not in what Ember AI is told, not in the phone's widgets, not in a squad,
       a group or a sharing card. Do not copy any of it into P or a day.
     - It is not counted in usage: a count of the days something was logged would itself be the dates.
     - Every prediction is marked Estimate. No fertile window, no ovulation day: the Cycle view says it is not
       for contraception or planning a pregnancy, and that it is general guidance, not medical advice.
     - The consent wording (CY_CONSENT) is the owner's to change. */
let CY = null; // the record, or null when there has never been one
let CYS = null; // the log that is open: { date }
const CY_CONSENT =
  'Your cycle is health information. By switching this on you agree to Ember keeping what you log here in your account, to show it to you and to work out the estimates. It is not sent to Ember AI, and a coach sees none of it unless you later choose to share it with them, which is a separate choice and off until you make it. You can stop, or delete all of it, at any time in Settings.';
const CY_NOTE =
  'Estimates are worked out from the dates you log, and get closer as you log more. This is general guidance, not medical advice, and it is not for contraception or for planning a pregnancy.';
/* said to the person only, never to a coach, when no period has been logged for more than 90 days (longGap).
   The owner's wording to change. */
const CY_GAP_LINE =
  'No period has been logged for more than 90 days. If that is not what you would expect, it is worth mentioning to your GP. Periods can stop for many reasons, and eating too little for the training you do is one of them. This is general guidance, not a diagnosis.';
/* what a person agrees to before any of it goes to their coach: consent wording, so the owner's to change */
const CY_SHARE_CONSENT =
  'Your cycle is health information. By sharing it you agree to Ember sending what you choose here to your coach, so they can take it into account in your training and when they read your weight. Your notes are never sent, and none of it goes to Ember AI. You can change this or switch it off at any time, and your coach stops seeing it at once.';
const CY_WHY = {
  irr: 'You said your cycles are irregular, so Ember makes no predictions. It keeps a record of what you log.',
  hc: 'You said you are on hormonal contraception, so Ember makes no predictions. It keeps a record of what you log.',
  none: 'You said you have no periods at the moment, so Ember makes no predictions. It keeps a record of anything you log.',
};
/* where cycle tracking is offered at all: a person's own app, with an account or the guided first run */
const cyHere = () => mineOn() && !DEMO;
const cyOn = () => cyHere() && !!(CY && CY.on);
/** the record as saving keeps it in step with the person's other devices (liveDoc in 01-core.js) */
const cyLive = () => ({ get: () => CY, set: v => (CY = cleanCycle(v)) });
async function cyLoad() {
  try {
    const c = await Store.get('meta', 'cycle');
    CY = c ? cleanCycle(c) : null;
  } catch (e) {
    /* not reached: whatever was loaded before stands */
  }
}
function cySave() {
  Store.put('meta', 'cycle', CY);
  render();
  renderCal();
  cyDraw();
}
/* "5 Dec", with the year when it is not this one; today and tomorrow in words */
const cyDate = (k, plain) => {
  const d = pdate(k);
  if (!plain && k === today()) return 'today';
  if (!plain && k === addDays(today(), 1)) return 'tomorrow';
  return (
    d.getDate() +
    ' ' +
    MONTHS[d.getMonth()].slice(0, 3) +
    (d.getFullYear() !== pdate(today()).getFullYear() ? ' ' + d.getFullYear() : '')
  );
};
const cyDays = n => n + (n === 1 ? ' day' : ' days');
/* when the next period is expected, as a sentence, or '' when Ember does not say */
function cyNextLine() {
  const np = nextPeriod(CY, today());
  if (!np) return '';
  const span = np.from !== np.to ? cyDate(np.from) + ' to ' + cyDate(np.to) : 'around ' + cyDate(np.on),
    basis = np.n ? 'from your last ' + (np.n === 1 ? 'cycle' : np.n + ' cycles') : 'from what you said at set-up';
  return np.late > 0
    ? `Your period was expected ${span}. Log it when it starts.`
    : `Next period expected ${span}, ${basis}.`;
}

/* ---------- Today: a few words beside the date ---------- */
// eslint-disable-next-line no-unused-vars -- drawn by viewToday (03b-home.js)
function cyLine(date) {
  if (!cyOn()) return '';
  const t = today(),
    w = cycleWords(CY, date, t),
    info = dayInfo(CY, date, t),
    est = date > t ? !!w : info.est;
  return `<button class="cy-line${info.p ? ' p' : ''}" id="cyLine" data-act="cyOpen" data-date="${date > t ? t : date}" aria-label="Cycle: ${esc(w || 'open the log')}"><i></i><span>${esc(w || 'Cycle')}</span>${est ? '<small>Estimate</small>' : ''}${ic('chev-r')}</button>`;
}
/* one row in To do today, only on the days there is something to ask */
todoFrom('cycle', k => {
  if (!cyOn() || k !== today()) return [];
  const ask = dueAsk(CY, k);
  if (!ask) return [];
  return [
    {
      kind: 'cycle',
      title: ask === 'start' ? 'Has your period started?' : 'Has your period ended?',
      sub: ask === 'start' ? 'Expected around now · Estimate' : 'Tap to say when',
      done: false,
      act: 'cyOpen',
      data: { date: k },
    },
  ];
});

/* ---------- the log ---------- */
A.cyOpen = async ({ date } = {}) => {
  if (!cyHere()) return;
  if (!CY || !CY.on) return A.cySetup();
  CYS = { date: date && date <= today() ? date : today() };
  const box = openSheet(cySheetHtml());
  box.dataset.cy = '1';
  sheets[sheets.length - 1]._onClose = () => (CYS = null);
};
/* redraw the log in place after something in it changed */
function cyDraw() {
  const box = topSheet();
  if (!CYS || !box || !box.dataset.cy) return;
  const keep = box.querySelector('.sheet-b') ? box.querySelector('.sheet-b').scrollTop : 0;
  box.innerHTML = cySheetHtml();
  if (box.querySelector('.sheet-b')) box.querySelector('.sheet-b').scrollTop = keep;
}
function cySheetHtml() {
  const t = today(),
    k = CYS.date,
    info = dayInfo(CY, k, t),
    w = cycleWords(CY, k, t),
    ps = periods(CY, t),
    last = ps[ps.length - 1],
    open = last && last.open ? last : null,
    day = (CY.d || {})[k] || {},
    part = info.part && CY_PARTS[info.part],
    isT = k === t,
    on = isT ? 'today' : 'on ' + cyDate(k),
    ask = isT ? dueAsk(CY, t) : '';
  // the one thing most taps are for
  let main;
  if (open && k >= open.s)
    main = `<button class="btn" data-act="cyEnd" id="cyEndBtn">Period ended ${on}</button>${k > open.s ? '' : `<p class="tiny muted">Or leave it: Ember will ask in a few days.</p>`}`;
  else if (info.p) main = `<p class="small muted">A period day. Change the dates under Period dates.</p>`;
  else
    main = `<button class="btn" data-act="cyStart" id="cyStartBtn">Period started ${on}</button>${ask === 'start' ? `<button class="btn ghost" data-act="cyNotYet">Not yet</button>` : ''}`;
  const next = isT ? cyNextLine() : '';
  return `${sh('Cycle')}<div class="sheet-b stack">
    <label class="f">Day<input class="inp" type="date" id="cyD" value="${k}" max="${t}" data-on="cyDay"></label>
    <div class="cy-now${info.p ? ' p' : ''}" id="cyNow"><b>${esc(w || (CY.ps.length ? 'Nothing to show for this day' : 'No period logged yet'))}</b>${part && part[1] ? `<small>${part[1]}${info.est ? ' · Estimate' : ''}</small>` : ''}</div>
    ${next ? `<p class="small muted" id="cyNext">${esc(next)} <span class="pill">Estimate</span></p>` : ''}
    ${!next && isT && CY.kind !== 'reg' ? `<p class="small muted">${CY_WHY[CY.kind]}</p>` : ''}
    <div class="stack" style="gap:8px">${main}</div>
    ${
      info.p
        ? `<div class="f">Flow, if you want to note it<div class="opts" id="cyFlow">${CY_FLOWS.map(([v, l]) => `<button type="button" data-act="cyFlow" data-v="${v}" aria-pressed="${day.f === v}">${l}</button>`).join('')}</div></div>`
        : ''
    }
    <div class="f">Anything you noticed<div class="opts" id="cySym">${CY_SYMPTOMS.map(([v, l]) => `<button type="button" data-act="cySym" data-v="${v}" aria-pressed="${(day.s || []).includes(v)}">${l}</button>`).join('')}</div></div>
    <label class="f">A note, only ever for you<input class="inp" id="cyN" maxlength="200" value="${esc(day.n || '')}" autocomplete="off" autocapitalize="sentences" data-save="cyNote"></label>
  </div><div class="sheet-f"><button class="btn ghost" data-act="cyView">Open your Cycle view</button></div>`;
}
I.cyDay = el => {
  if (!CYS || !/^\d{4}-\d{2}-\d{2}$/.test(el.value) || el.value > today()) return;
  CYS.date = el.value;
  cyDraw();
};
A.cyStart = () => {
  if (!CYS) return;
  CY = startPeriod(CY, CYS.date, today());
  cySave();
  toast('Period logged.');
};
A.cyEnd = () => {
  if (!CYS) return;
  CY = endPeriod(CY, CYS.date, today());
  cySave();
  toast('Saved.');
};
A.cyNotYet = () => {
  CY.ask = today();
  Store.put('meta', 'cycle', CY);
  closeSheet();
  render();
};
A.cyFlow = ({ v }) => {
  if (!CYS) return;
  const cur = ((CY.d || {})[CYS.date] || {}).f;
  CY = setDay(CY, CYS.date, { f: cur === +v ? 0 : +v });
  cySave();
};
A.cySym = ({ v }) => {
  if (!CYS) return;
  const cur = ((CY.d || {})[CYS.date] || {}).s || [];
  CY = setDay(CY, CYS.date, { s: cur.includes(v) ? cur.filter(x => x !== v) : cur.concat([v]) });
  cySave();
};
STV.cyNote = el => {
  if (!CYS) return;
  CY = setDay(CY, CYS.date, { n: el.value });
  Store.put('meta', 'cycle', CY);
};
A.cyView = () => {
  closeAll();
  S.tab = 'progress';
  S.pv = 'cyc';
  render();
  $('#main').scrollTop = 0;
  segShow();
};

/* ---------- switching it on: one screen, with the consent ---------- */
let CYF = null; // the set-up form: { kind, edit }
A.cySetup = ({ edit } = {}) => {
  if (!cyHere()) return;
  const had = CY && CY.at,
    ed = !!edit && !!had;
  CYF = { kind: ed ? CY.kind || 'reg' : '', edit: ed }; // switching it on, nothing is chosen for her
  SEG.cyKind = v => (CYF.kind = v);
  const last = CY && CY.ps.length ? CY.ps[CY.ps.length - 1].s : '';
  openSheet(
    `${sh(ed ? 'Your cycle' : 'Cycle tracking')}<div class="sheet-b stack" id="cySetup">
    ${ed ? '' : `<p class="small muted">One tap when your period starts is all Ember needs. It then marks the days ahead on your calendar and sets your weight beside your cycle.</p>`}
    ${
      ed
        ? ''
        : `<label class="f">When did your last period start?<input class="inp" type="date" id="cyS" max="${today()}" value="${last}"></label><p class="tiny muted" style="margin-top:-6px">Leave it empty if you are not sure.</p>`
    }
    <label class="f">How long is your cycle, usually? In days<input class="inp" id="cyL" inputmode="numeric" maxlength="2" placeholder="Not sure" value="${CY && CY.len ? CY.len : ''}"></label><p class="tiny muted" style="margin-top:-6px">From the first day of one period to the first day of the next. Empty starts at 28.</p>
    <div class="f">Which fits you best?<div class="opts" data-seg="cyKind" id="cyKind">${CY_KINDS.map(([v, l]) => `<button type="button" data-act="seg" data-name="cyKind" data-val="${v}" aria-pressed="${v === CYF.kind}">${l}</button>`).join('')}</div></div>
    <p class="tiny muted">Predictions are only made for regular cycles. For the others Ember keeps a record of what you log.</p>
    ${ed ? '' : `<p class="small" id="cyConsent">${CY_CONSENT}</p><p class="tiny muted"><a class="link" href="./privacy.html#cycle" target="_blank" rel="noopener">Privacy notice</a></p>`}
    </div><div class="sheet-f stack"><button class="btn" data-act="cySetupGo" id="cyGo">${ed ? 'Save' : 'Switch on cycle tracking'}</button>${ed ? '' : `<button class="btn ghost" data-act="close">Not now</button>`}</div>`,
  );
};
A.cySetupGo = () => {
  if (!CYF) return;
  const sEl = /** @type {HTMLInputElement} */ ($('#cyS')),
    s = sEl ? sEl.value : '',
    lenRaw = String($('#cyL').value || '').trim(),
    len = Math.round(+lenRaw || 0);
  if (lenRaw && !(len >= 21 && len <= 45))
    return toast('A cycle is usually between 21 and 45 days. Leave it empty if you are not sure.');
  if (s && s > today()) return toast('That date is in the future.');
  if (!CYF.kind) return toast('Choose which fits you best.');
  let c = cleanCycle({ ...(CY || {}), kind: CYF.kind, len });
  if (!CYF.edit) {
    c.on = true;
    c.at = nowIso();
    c.cv = CY_CONSENT_V;
    if (s) c = startPeriod(c, s, today());
  }
  CY = c;
  const was = CYF.edit;
  CYF = null;
  closeSheet();
  cySave();
  if (S.tab === 'settings') stOk('stCycle');
  toast(was ? 'Saved.' : 'Cycle tracking is on.');
};
/* the switch in Settings */
A.cyFlip = () => {
  if (!cyHere()) return;
  if (CY && CY.on) {
    CY.on = false;
    cySave();
    cyShareSet(0); // switched off, nothing of it is shared
    stOk('stCycle');
    return toast('Cycle tracking is off. What you logged is kept until you delete it.');
  }
  A.cySetup();
};

/* periods read from Apple Health: a switch of its own, where iOS asks for the permission (cyclehealth.js) */
A.cyHkFlip = async () => {
  if (!cyOn() || !cycleHealthHere()) return;
  if (CY.hk) {
    CY.hk = false;
    cySave();
    stOk('stCycleHk');
    return toast('Ember no longer reads periods from Apple Health. What it brought in stays until you remove it.');
  }
  if (!(await cycleHealthAsk())) return toast('Apple Health could not be asked on this phone.');
  CY.hk = true;
  cySave();
  stOk('stCycleHk');
  const n = await cyHkSync();
  toast(n ? cyDays(n).replace('day', 'period') + ' added from Apple Health.' : 'On. Nothing new in Apple Health yet.');
};
/* read the last six months or so and lay it into the record; what was logged in Ember always stands */
let cyHkAt = 0;
async function cyHkSync() {
  if (!cyOn() || !CY.hk || !cycleHealthHere()) return 0;
  cyHkAt = Date.now();
  const days = await cycleHealthRead(addDays(today(), -200));
  if (!cyOn() || !CY.hk) return 0;
  const n = mergeHealth(CY, days, today());
  if (n) cySave();
  return n;
}
/* when the app is opened or comes back to the front, at most every ten minutes */
// eslint-disable-next-line no-unused-vars -- called at start-up (04-flows.js)
function cyHkTick() {
  if (Date.now() - cyHkAt > 6e5) cyHkSync();
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) cyHkTick();
});

/* a reminder the day before a period is expected: on the phone only, and worded so a locked screen says nothing */
A.cyRemFlip = async () => {
  if (!cyOn() || !canRemind()) return;
  if (!CY.rem && !(await askToRemind())) return toast('Notifications are off for Ember in your phone settings.');
  CY.rem = CY.rem ? '' : '09:00';
  cySave();
  remSync();
  stOk('stCycleRem');
};
/* for the phone to schedule, with the other reminders (remInput in 05e-extras.js) */
// eslint-disable-next-line no-unused-vars -- called from remInput
function cyReminders() {
  const r = cyOn() ? cycleReminder(CY, today()) : null;
  return r
    ? [
        {
          ...r,
          title: 'A reminder from Ember',
          body: 'Something you asked to be reminded about. Open Ember to see it.',
        },
      ]
    : [];
}

/* ---------- period dates, changed by hand ---------- */
A.cyEdit = () => {
  if (!CY) return;
  const box = openSheet(cyEditHtml());
  box.dataset.cye = '1';
};
function cyEditHtml() {
  const t = today(),
    ps = CY.ps.slice().reverse();
  return `${sh('Period dates')}<div class="sheet-b stack" id="cyEdit">
    <p class="small muted">The first and last day of each period. A last day Ember assumed is marked.</p>
    ${
      ps.length
        ? ps
            .map(
              p =>
                `<div class="cy-pr" data-s="${p.s}"><label class="f">First day${p.h ? ' <span class="pill">Apple Health</span>' : ''}<input class="inp" type="date" max="${t}" value="${p.s}" data-save="cyPer" data-was="${p.s}" data-k="s"></label><label class="f">Last day${p.x ? ' <span class="pill">Assumed</span>' : ''}<input class="inp" type="date" max="${t}" value="${p.e}" data-save="cyPer" data-was="${p.s}" data-k="e"></label><button class="icon-btn" data-act="cyPerDel" data-s="${p.s}" aria-label="Remove the period that began ${cyDate(p.s, 1)}">${ic('trash')}</button></div>`,
            )
            .join('')
        : `<p class="empty">No periods logged yet.</p>`
    }
    <div class="cy-pr add"><label class="f">Add a period that began on<input class="inp" type="date" id="cyAddS" max="${t}"></label><button class="btn sm" data-act="cyPerAdd">Add</button></div>
  </div>`;
}
function cyEditDraw() {
  const box = topSheet();
  if (box && box.dataset.cye) box.innerHTML = cyEditHtml();
}
STV.cyPer = el => {
  const row = el.closest('.cy-pr'),
    ins = $$('input', row),
    s = ins[0].value,
    e = ins[1].value;
  if (!s || s > today() || (e && (e < s || e > today()))) {
    toast('Check those dates: the last day cannot be before the first, or in the future.');
    return cyEditDraw();
  }
  CY = setPeriod(CY, el.dataset.was, s, e);
  cySave();
  cyEditDraw();
};
A.cyPerDel = ({ s }) => {
  if (CY.hk) CY.hx = [...(CY.hx || []), s]; // so the next read from Apple Health does not bring it back
  CY = setPeriod(CY, s);
  cySave();
  cyEditDraw();
};
A.cyPerAdd = () => {
  const s = $('#cyAddS').value;
  if (!s || s > today()) return toast('Choose the day it began.');
  CY = startPeriod(CY, s, today());
  cySave();
  cyEditDraw();
};

/* ---------- Settings: the rows under Profile and targets ---------- */
// eslint-disable-next-line no-unused-vars -- drawn by meSetProf (08wk-settings.js)
function cySetRows() {
  if (!cyHere()) return '';
  const on = !!(CY && CY.on),
    kind = CY ? CY_KINDS.find(k => k[0] === CY.kind)[1] : '';
  return stGroup(
    'Cycle',
    [
      stRowHtml(
        'Cycle tracking',
        'Log your period and see it beside your weight and training. Off until you switch it on',
        stSwitch('cyFlip', on, 'Cycle tracking'),
        'stCycle',
      ),
      on &&
        stLink(
          'cySetup',
          'Your cycle',
          'What Ember works from',
          kind + (CY.len ? ', ' + CY.len + ' days' : ''),
          'data-edit="1"',
        ),
      on &&
        stLink('cyEdit', 'Period dates', 'Add, change or remove a period', CY.ps.length ? String(CY.ps.length) : ''),
      on &&
        cycleHealthHere() &&
        stRowHtml(
          'Read periods from Apple Health',
          'Period days you log in Apple Health, or that another app saves there, are added to your cycle here. What you log in Ember always stands. Ember only reads them, and saves nothing back',
          stSwitch('cyHkFlip', !!CY.hk, 'Read periods from Apple Health'),
          'stCycleHk',
        ),
      on &&
        CY.kind === 'reg' &&
        stRowHtml(
          'Remind me before a period',
          canRemind()
            ? 'The day before one is expected, at 9 in the morning. The notification says only "A reminder from Ember", so nothing about your cycle shows on a locked phone'
            : 'A reminder the day before a period is expected can be switched on in the Ember phone app',
          canRemind() ? stSwitch('cyRemFlip', !!CY.rem, 'Remind me before a period') : '',
          'stCycleRem',
        ),
      on &&
        hasCoach() &&
        stLink(
          'cyShare',
          'Share with your coach',
          'Off unless you choose it, and never part of sharing anything else',
          cyShareLv() ? (cyShareLv() === 2 ? 'With symptoms' : 'Period days') : 'Not shared',
        ),
      CY &&
        stRowHtml(
          'Your cycle records',
          'Save a copy, or delete everything logged about your cycle',
          stBtn('cyExport', 'Save a copy') + stBtn('cyDelete', 'Delete'),
          'stCycleData',
        ),
    ],
    !on
      ? ''
      : cyShareLv()
        ? 'Kept in your account and never sent to Ember AI. Your coach sees what you chose to share, and nothing else.'
        : hasCoach()
          ? 'Kept in your account and shown only to you. It is never sent to Ember AI, and your coach sees none of it unless you share it.'
          : 'Kept in your account and shown only to you. It is not sent to a coach or to Ember AI.',
  );
}
A.cyExport = () => {
  const rows = CY ? cycleRows(CY, today()) : [];
  if (rows.length < 2) return toast('There is nothing to export yet.');
  saveFile('ember-cycle.csv', csv(rows), 'text/csv');
  toast(fmt(rows.length - 1) + ' rows saved as ember-cycle.csv');
};
A.cyDelete = () => {
  openSheet(
    `${sh('Delete your cycle records')}<div class="sheet-b"><p>This deletes every period, symptom and note you logged about your cycle, and switches cycle tracking off. It cannot be undone.</p></div>
    <div class="sheet-f stack"><button class="btn" data-act="cyDeleteGo" id="cyDelGo" style="background:var(--bad);color:#fff">Delete everything</button><button class="btn ghost" data-act="close">Keep it</button></div>`,
  );
};
A.cyDeleteGo = () => {
  cyShareSet(0); // the coach's copy goes with it
  CY = null;
  Store.del('meta', 'cycle');
  if (S.pv === 'cyc') S.pv = 'food';
  closeAll();
  render();
  toast('Your cycle records are deleted.');
};

/* ---------- offered once, on a visit after the first day, to a profile that says female ---------- */
// eslint-disable-next-line no-unused-vars -- called at start-up (04-flows.js)
function cyOffer() {
  // with an account only; the browser test for it sets ember:cycle-offer so no other test meets the question
  if (!cyHere() || !(Store.durable || LS.get('ember:cycle-offer')) || isCoach()) return;
  if (CY || P.cyAsk || !P.onboarded || P.sex !== 'f' || !(P.created < today())) return;
  if (Store.durable && CONSENT && CONSENT.use === undefined && !CONSENT.useAsked) return; // one question a visit
  setTimeout(() => {
    if (sheets.length || celeOpen || !S.ready || CY || P.cyAsk) return; // never on top of something else
    P.cyAsk = 1;
    saveProfile();
    openSheet(
      `${sh('Track your cycle in Ember?')}<div class="sheet-b stack" id="cyOffer">
      <p>Ember can keep your cycle beside your food, weight and training: one tap when your period starts, and it marks the days ahead.</p>
      <p class="small muted">It is off unless you switch it on, and shown only to you. You can find it later in Settings, under Profile and targets.</p></div>
      <div class="sheet-f stack"><button class="btn" data-act="cyOfferYes">Set it up</button><button class="btn ghost" data-act="close">Not now</button></div>`,
    );
  }, 2500);
}
A.cyOfferYes = () => {
  closeSheet();
  A.cySetup();
};

/* ---------- the calendar ---------- */
let cyExp = { k: '', v: '', d: new Set() };
/* the days ahead a period is expected on, worked out once for each drawing of the record */
function cyExpected() {
  const k = today(),
    v = JSON.stringify([CY.ps, CY.kind, CY.len]);
  if (cyExp.k !== k || cyExp.v !== v) cyExp = { k, v, d: expectedDays(CY, k) };
  return cyExp.d;
}
/* a class for a day's square: a period day, or a day one is expected */
// eslint-disable-next-line no-unused-vars -- drawn by renderCal (07d-calendar.js)
function cyCal(k) {
  if (!cyOn()) return '';
  const t = today();
  if (k > t) return cyExpected().has(k) ? 'cye' : '';
  return dayInfo(CY, k, t).p ? 'cyp' : '';
}
/* the line for the day chosen on the calendar */
// eslint-disable-next-line no-unused-vars -- drawn by renderCal (07d-calendar.js)
function cyCalRow(k) {
  if (!cyOn()) return '';
  const t = today(),
    w = cycleWords(CY, k, t);
  if (!w) return '';
  const est = k > t || dayInfo(CY, k, t).est;
  return `<div class="ag" id="cyCalRow"><span class="tm tn"></span><span class="ag-i cyc">${ic('drop')}</span><button class="grow ag-t" data-act="cyOpen" data-date="${k}"><b>${esc(w)}</b><small>${est ? 'Estimate' : 'Your cycle'}</small></button></div>`;
}
// eslint-disable-next-line no-unused-vars -- drawn by renderCal (07d-calendar.js)
const cyCalKey = () =>
  cyOn()
    ? `<span class="row cm" style="gap:5px;height:auto"><i class="cyp"></i>Period</span><span class="row cm" style="gap:5px;height:auto"><i class="cye"></i>Expected</span>`
    : '';

/* ---------- the weight chart: period days and the days before, shaded ---------- */
// eslint-disable-next-line no-unused-vars -- drawn by viewWeight (05-plus.js)
function cyBands(from, X, y0, y1) {
  if (!cyOn()) return '';
  const t = today();
  return shadeBands(CY, from, t, t)
    .map(b => {
      const x0 = X(b.a),
        x1 = X(cyAdd(b.b, 1));
      return `<rect class="cy-band ${b.k}" x="${x0.toFixed(1)}" y="${y0}" width="${Math.max(1.5, Math.min(x1, X(t)) - x0 + (b.b >= t ? 1.5 : 0)).toFixed(1)}" height="${y1 - y0}"/>`;
    })
    .join('');
}
// eslint-disable-next-line no-unused-vars -- drawn by viewWeight (05-plus.js)
const cyBandNote = () =>
  cyOn() && CY.ps.length
    ? `<p class="tiny muted" id="cyBandNote"><span class="cy-key period"></span>Period days <span class="cy-key pre"></span>The days before, when the scale often reads higher from water. That is general guidance, not a reading of you.</p>`
    : '';

/* ---------- the Cycle view, under Progress ---------- */
// eslint-disable-next-line no-unused-vars -- drawn by viewProgress (05-plus.js)
function viewCycle() {
  if (!cyOn())
    return `<section class="card stack"><h2>Cycle</h2><p class="small muted">Cycle tracking is off.</p><button class="btn" data-act="cySetup">Set it up</button></section>`;
  const t = today(),
    info = dayInfo(CY, t, t),
    w = cycleWords(CY, t, t),
    st = cycleStats(CY),
    list = cycleList(CY, t).slice(0, 8),
    part = info.part && CY_PARTS[info.part],
    next = cyNextLine(),
    longest = Math.max(st.hi, ...list.map(c => c.len || 0), 28),
    sym = symptomCounts(CY, addDays(t, -90));
  const now = `<section class="card stack" id="cyTop"><div class="between" style="align-items:flex-start"><div><div class="muted small" style="font-weight:600">Today</div><div class="cy-big${info.p ? ' p' : ''}">${esc(w || (CY.ps.length ? 'Nothing to show yet' : 'No period logged yet'))}</div>${part && part[1] ? `<div class="tiny muted">${part[1]}${info.est ? ' · Estimate' : ''}</div>` : ''}</div><button class="btn sm ghost" data-act="cyOpen">${ic('plus')} Log</button></div>
    ${longGap(CY, t) ? `<p class="small" id="cyGap">${CY_GAP_LINE}</p>` : ''}
    ${next ? `<p class="small" id="cyViewNext">${esc(next)} <span class="pill">Estimate</span></p>` : ''}
    ${CY.kind !== 'reg' ? `<p class="small muted" id="cyWhy">${CY_WHY[CY.kind]}</p>` : !CY.ps.length ? `<p class="small muted">Log your next period, or add your last one under Period dates, and Ember starts to estimate the days ahead.</p>` : ''}</section>`;
  const usual =
    st.n >= 1
      ? `Usually ${st.typ} days${st.hi - st.lo >= 2 ? ', from ' + st.lo + ' to ' + st.hi : ''}, from your last ${st.n === 1 ? 'cycle' : st.n + ' cycles'}. Periods last about ${cyDays(st.plen)}.`
      : CY.kind === 'reg'
        ? `Working from ${st.typ} days until two periods are logged.`
        : '';
  const cycles = `<section class="card stack" id="cyList"><div class="between"><h2>Your cycles</h2><button class="link" data-act="cyEdit">Period dates</button></div>
    ${usual ? `<p class="small muted">${usual}</p>` : ''}
    ${
      list.length
        ? `<div class="cy-rows">${list
            .map(c => {
              const len = c.len || (c.now ? Math.min(cyDiff(c.s, t) + 1, 60) : 0);
              return `<div class="cy-row"><span class="tn">${cyDate(c.s, 1)}</span><span class="cy-bar"><i style="width:${Math.min(100, ((len || c.plen) / longest) * 100).toFixed(1)}%"><u style="width:${Math.min(100, (c.plen / (len || c.plen)) * 100).toFixed(1)}%"></u></i></span><span class="tn muted">${c.now ? 'Day ' + (cyDiff(c.s, t) + 1 > 60 ? '60+' : cyDiff(c.s, t) + 1) : c.len ? cyDays(c.len) : 'Gap'}</span></div>`;
            })
            .join(
              '',
            )}</div><p class="tiny muted">Each bar is one cycle, from the first day of a period to the day before the next. The darker part is the period.</p>`
        : `<p class="empty">Nothing logged yet.</p>`
    }</section>`;
  const syms = `<section class="card stack" id="cySyms"><h2>What you noticed</h2>${
    sym.length
      ? `<div class="cy-rows">${sym.map(([, l, n]) => `<div class="cy-row"><span>${l}</span><span class="cy-bar"><i class="plain" style="width:${Math.min(100, (n / sym[0][2]) * 100).toFixed(1)}%"></i></span><span class="tn muted">${cyDays(n)}</span></div>`).join('')}</div><p class="tiny muted">The last 90 days.</p>`
      : `<p class="small muted">Nothing noted in the last 90 days. Tap Log on any day to add what you notice.</p>`
  }</section>`;
  const parts = symptomParts(CY, t),
    wm = weightMatch(CY, P.wts, t),
    pat =
      parts.length || wm
        ? `<section class="card stack" id="cyPat"><h2>Your patterns</h2>${
            wm
              ? `<p class="small" id="cyWm">On day ${wm.cd} of this cycle you weigh <b>${wm.now.kg} kg</b>. Around the same day of your last cycle (${cyDate(wm.was.d, 1)}) it was ${wm.was.kg} kg: <b>${wm.diff === 0 ? 'the same' : (wm.diff > 0 ? 'up ' : 'down ') + Math.abs(wm.diff) + ' kg'}</b>. Comparing the same point of each cycle leaves out most of the swing from water.</p>`
              : ''
          }${
            parts.length
              ? `<div class="stack" style="gap:6px" id="cyParts">${parts
                  .map(
                    r =>
                      `<div class="small"><b>${r.label}</b> <span class="muted">${r.top ? 'mostly ' + { period: 'during your period', after: 'after your period', mid: 'mid-cycle', before: 'in the days before your period' }[r.top] : 'at different points of your cycle'}, ${cyDays(r.n)} noted</span></div>`,
                  )
                  .join('')}</div>`
              : ''
          }<p class="tiny muted">Worked out on your device from what you logged. It describes what you noted, it does not explain it: general guidance, not a diagnosis.</p></section>`
        : '';
  return `${now}${cycles}${syms}${pat}<p class="tiny muted" id="cyNote">${CY_NOTE} ${cyShareLv() ? `It is not sent to Ember AI. Your coach sees ${cyShareLv() === 2 ? 'where you are in your cycle, your period days and the flow and symptoms you log' : 'where you are in your cycle and your period days'}, never your notes. <button class="link" data-act="cyShare">Change</button>` : `Shown only to you: it is not sent to Ember AI${hasCoach() ? ', and your coach sees none of it unless you share it' : ' or to a coach'}.`}</p>`;
}

/* ---------- sharing it with a coach: a choice of its own, off until it is made ---------- */
/* my record, for the copy my coach is sent (cut to the level I chose by sharedCopy), or null */
// eslint-disable-next-line no-unused-vars -- read by cgPublish and A.cgSees (08l-coaching.js)
const cyMine = () => (cyOn() ? CY : null);
/* how much my coach sees: 0, 1 or 2. Kept on the link, so a new coach starts with nothing */
const cyShareLv = () => (cyOn() && hasCoach() && CG.coach ? cyLevel((CG.coach.share || {}).cycle) : 0);
/* write the level to the link, and send my coach a fresh copy cut to it */
async function cyShareSet(lv) {
  const l = typeof hasCoach === 'function' && hasCoach() ? await cgSureNow() : null;
  if (!l && CG.coach) return false; // the account could not be asked, and that was said
  if (!l || cyLevel((l.share || {}).cycle) === cyLevel(lv)) return true;
  const share = { ...l.share, cycle: cyLevel(lv) };
  if (!share.cycle) delete share.cycle;
  try {
    await (await cgApi()).setShare(l.id, share);
    l.share = share;
    cgLinkKeep(l);
    CG.sent = '';
    CG.wkSent = {}; // the weekly summaries are removed with any change to what is shared: send them again
    lastPub = 0;
    cgPublish();
    return true;
  } catch (e) {
    toast(cgWhy(e));
    return false;
  }
}
let CYSH = null; // the sharing sheet: { lv }
A.cyShare = () => {
  if (!hasCoach()) return;
  if (!cyOn()) return A.cySetup(); // nothing to share until it is tracked
  CYSH = { lv: cyShareLv() };
  openSheet(
    `${sh('Share your cycle with your coach')}<div class="sheet-b stack" id="cyShare"></div><div class="sheet-f"><button class="btn" data-act="cyShareGo" id="cyShareGo">Save</button></div>`,
    true,
  );
  cyShareDraw();
};
function cyShareDraw() {
  const b = $('#cyShare');
  if (!b || !CYSH) return;
  b.innerHTML = `<p class="small">Choose how much ${esc(CG.coach.coach_name)} sees. This is separate from everything else you share, and it stays off unless you switch it on here.</p>
    <div class="stack" style="gap:8px" role="radiogroup" aria-label="How much your coach sees">${CY_LEVELS.map(
      ([v, n, d]) =>
        `<button class="chk" role="radio" data-act="cyShareLv" data-v="${v}" aria-checked="${CYSH.lv === v}" aria-pressed="${CYSH.lv === v}"><span class="tb"></span><span><b>${n}</b><small class="muted" style="display:block;font-weight:400">${d}</small></span></button>`,
    ).join('')}</div>
    <p class="tiny muted" id="cyShareConsent">${CY_SHARE_CONSENT}</p>
    ${CG.coach.status === 'paused' ? `<p class="tiny muted">You have stopped sharing with your coach, so they see nothing until you share again.</p>` : ''}`;
  const go = $('#cyShareGo');
  if (go) go.textContent = CYSH.lv && !cyShareLv() ? 'Agree and share' : 'Save';
}
A.cyShareLv = ({ v }) => {
  if (!CYSH) return;
  CYSH.lv = cyLevel(+v);
  cyShareDraw();
};
A.cyShareGo = async () => {
  if (!CYSH || !cyOn()) return;
  const lv = CYSH.lv,
    was = cyShareLv();
  if (!(await cyShareSet(lv))) return;
  if (lv) {
    CY.sat = new Date().toISOString();
    CY.sv = CY_SHARE_V;
  } else {
    CY.sat = '';
    CY.sv = 0;
  }
  if (P.offer && P.offer.cyask) {
    delete P.offer.cyask; // answered, either way; the coach is not told which
    saveProfile();
  }
  CYSH = null;
  closeSheet();
  cySave();
  if ($('#stCycle')) stOk('stCycle');
  if (lv !== was)
    toast(
      lv
        ? 'Your coach can now see ' +
            (lv === 2 ? 'your cycle, with flow and symptoms.' : 'where you are in your cycle and your period days.')
        : 'Your cycle is no longer shared.',
    );
};
/* the row under Your coach: where it stands, and the way to change it. Nothing when it is not tracked */
// eslint-disable-next-line no-unused-vars -- drawn by A.myCoach (08l-coaching.js)
function cyShareRow() {
  if (!cyOn() || !hasCoach()) return '';
  const lv = cyShareLv();
  return `<button class="chk" id="cyShareRow" data-act="cyShare" aria-pressed="${lv ? 'true' : 'false'}"><span class="tb"></span><span><b>Cycle</b><small class="muted" style="display:block;font-weight:400">${lv ? CY_LEVELS[lv][1] + '. Tap to change' : 'Not shared. Separate from the rest: tap to choose'}</small></span></button>`;
}
/* the lines of "See exactly what your coach sees" */
// eslint-disable-next-line no-unused-vars -- read by A.cgSees (08l-coaching.js)
function cySeesRows(cy) {
  if (!cy) return [];
  const got = cycleFromCoach(cy),
    t = today(),
    np = got && nextPeriod(got.rec, t);
  if (!got) return [];
  return [
    ['Cycle', esc(cycleWords(got.rec, t, t) || 'Nothing to show yet')],
    ['Period dates', got.rec.ps.length + (got.rec.ps.length === 1 ? ' period' : ' periods') + ', first and last day'],
    ['Next period', np ? 'The estimate you see' : 'No estimate'],
    ['Flow and symptoms', got.lv === 2 ? 'The last 90 days' : 'Not shared'],
    ['Your cycle notes', 'Never sent'],
  ];
}
/* a coach asked whether I would share it: a quiet card on Today. What I answer, and whether I track at all,
   is not sent back; the coach only ever sees the cycle itself, if I share it */
// eslint-disable-next-line no-unused-vars -- drawn with the other things from a coach (08l-coaching.js)
function cyAskCard() {
  const a = P.offer && P.offer.cyask;
  if (!a || !cyHere() || !hasCoach() || cyShareLv()) return '';
  return `<section class="card stack" style="border-color:var(--ember)" id="cyAsk"><div><div class="tiny muted">From your coach, ${esc(CG.coach.coach_name)}</div><h2>Share your cycle too?</h2></div><p class="small">${a.why ? '"' + esc(a.why) + '" ' : ''}${cyOn() ? 'You choose how much they see, and you can switch it off again at any time.' : 'You are not tracking your cycle in Ember. If you would like to, you can set it up first and then choose what your coach sees.'} Your coach is not told what you answer here, or whether you track your cycle at all.</p><div class="two"><button class="btn sm ember" data-act="${cyOn() ? 'cyShare' : 'cySetup'}">${cyOn() ? 'Choose what to share' : 'Set it up'}</button><button class="btn sm ghost" data-act="cyAskNo">Not now</button></div></section>`;
}
A.cyAskNo = () => {
  if (P.offer) delete P.offer.cyask;
  saveProfile();
  render();
};
