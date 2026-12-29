/* ================= the guided tour =================
   A walk round the real screens, a chapter at a time: the screen dims, the real control stays lit, and a small
   card beside it says what it is. Some steps ask the person to press what is lit and move on when they do.
   What the tour says, and in what order, is in tours.js; this file only draws it and moves it along.

   How it finds things: a step names what it points at ("dash.todo") and the screen carries that name as
   data-tour="dash.todo". Nothing here knows how a screen is built. When a name is not on the screen, the step
   is passed over. When it is there but out of reach (another page, under a sheet), the step's move (TOUR_GO)
   takes the person to it first.

   The rules it keeps: a coach's tour runs on the Sample clients only and presses nothing that sends; every word
   is fixed, and Ember AI is never asked; no step names a price; only with an account (the device-only tests
   keep the prototype's screens). What is kept is which chapters are done and the place in one left part-way:
   a coach's in the coach's own record (CO.tour), a person's own in their profile (P.tour). */
const TU = {
  side: '', // 'coach' or 'me'
  ch: null, // the chapter open
  steps: [], // its steps in this frame
  i: 0,
  el: null, // what is lit
  rect: '', // where it was when last drawn
  busy: false, // between a press and the next step
  n: 0, // goes up with every step shown, so a wait that has been overtaken stops
  raf: 0,
  seen: [], // the steps shown this run, for the tests
  money: false, // the Finance chapter switched its sample figures on
  sales: false, // the Sales chapter switched the sample pipeline on
};
const tuOn = () => guided();
const tuSide = () => (isCoach() ? 'coach' : 'me');
const tuState = side => (side === 'coach' ? CO.tour : P.tour) || {};
function tuSave(side, st) {
  if (side === 'coach') {
    CO.tour = st;
    saveCO();
  } else {
    P.tour = st;
    saveProfile();
  }
}
/* a chapter for people with a coach is offered only to them */
// the areas whose page this coach has, so a chapter about one is offered only where it is drawn
const tuAreas = () =>
  /** @type {string[]} */ (
    [
      areaOn('mkt') && 'mkt',
      areaOn('money') && 'money',
      areaOn('ai') && 'ai',
      typeof teamOn === 'function' && teamOn() && 'team',
    ].filter(Boolean)
  );
const tuWho = side => (side === 'me' ? { coached: coached() } : { areas: tuAreas() });
const tuDesk = () => (TU.side === 'coach' ? coDesk() : meDesk());

/* ---------- finding what a step points at ---------- */
/* the first thing on the screen carrying this name that can be seen */
function tuFind(name) {
  if (!name) return null;
  for (const el of $$(`[data-tour~="${name}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden') return el;
  }
  return null;
}
/* can it be pressed where it stands: nothing of the app lies over its middle */
function tuReach(el) {
  if (!el || !el.isConnected) return false;
  const r = el.getBoundingClientRect(),
    x = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1),
    y = Math.min(Math.max(r.top + Math.min(r.height, innerHeight) / 2, 1), innerHeight - 1);
  if (r.bottom < 0 || r.top > innerHeight) return false;
  const top = document.elementsFromPoint(x, y).find(n => !n.closest('#tour'));
  return !!top && el.contains(top);
}
/* bring it into view inside whatever scrolls it */
function tuBring(el) {
  const r = el.getBoundingClientRect(),
    // on a phone the card takes the foot of the screen, so what is lit has the room above it
    room = innerWidth < 640 ? innerHeight - TU_PHONE_CARD : innerHeight - 90;
  if (r.top >= 70 && r.bottom <= room && r.left >= 0 && r.right <= innerWidth) return;
  el.scrollIntoView({ block: r.height > room - 80 ? 'start' : 'center', inline: 'nearest' });
}
const TU_PHONE_CARD = 230; // about how much of a phone's screen the card takes, with its margin
const tuWait = ms => new Promise(r => setTimeout(r, ms));

/* ---------- the moves a step can ask for ---------- */
const tuSample = () => {
  const cs = clientList().filter(c => c.kind === 'sample' && !coArchived(c));
  // one with something waiting reads best: their page has "Needs you" on it
  return cs.find(c => ckList(c).some(ckWaits)) || cs[0] || null;
};
function tuHome() {
  closeAll();
  ckClose();
  const tab = TU.side === 'coach' ? coHomeTab() : 'today';
  if (S.tab !== tab) A.tab({ tab });
  // the coaching cards are on the Coaching half of Command
  if (TU.side === 'coach' && typeof cmHalf === 'function' && cmHalf() !== 'c') A.cmHalf({ h: 'c' });
}
/* whether this chapter's page is the rebuilt one, which has its own words (nw in tours.js) */
const tuNew = ch => (ch.area === 'mkt' ? mnOn() : ['co-cal', 'co-start', 'co-desk'].includes(ch.id) ? jnOn() : snOn());
/* a Sales screen for the tour, always on the sample pipeline and never on the coach's own people */
async function tuSales(then) {
  closeAll();
  ckClose();
  if (typeof slOn !== 'function' || !slOn()) return;
  // the sample first, the page after: the coach's own people are never on the screen under a tour card
  if (!SLS.sample) {
    TU.sales = true;
    await A.slSampleOn();
  }
  if (S.tab !== 'biz') A.tab({ tab: 'biz' });
  SLS.open = '';
  then();
}
function tuMkt(promote) {
  closeAll();
  ckClose();
  if (promote && !MQ.sample) {
    TU.mkt = true;
    A.mqSample({ on: 1 });
  }
  if (S.tab !== 'mkt') A.tab({ tab: 'mkt' });
  A.mqTab({ v: promote ? 'promote' : 'page' });
}
/* Finance for the tour, on its sample figures: a coach's own clients and amounts are never under a tour card */
function tuMoney(/** @type {string} */ v) {
  closeAll();
  if (!MNS.sample) {
    TU.money = true;
    MNS.sample = true;
  }
  A.mnOpen({ v });
}
const TOUR_GO = {
  'co.home': () => tuHome(),
  'co.shut': () => {
    tuHome();
    A.dhShut();
  },
  'co.client': () => {
    const c = tuSample();
    if (!c) return;
    // a client's page already open goes back to its Overview; otherwise one is opened
    if ($('#chHd') && CC) return A.ccTab({ t: 'over' });
    tuHome();
    A.coClient({ id: c.id });
  },
  'co.review': () => {
    // a Sample client's check-in, as the To do row's Review opens it
    const k = ckInbox().find(x => ckSample(x) && ckWaits(x)) || ckInbox().find(x => ckSample(x));
    if (!k) return;
    tuHome();
    A.cgInboxOpen({ link: k.link_id, id: k.id });
  },
  // the same check-in, on its last step: the reply as the client will get it
  'co.reviewReply': async () => {
    if (!$('#ckrBody')) TOUR_GO['co.review']();
    for (let t = 0; t < 25 && !$('#ckrBody'); t++) await tuWait(80);
    if ($('#ckrBody')) A.ckrGo({ n: 'reply' });
  },
  'co.inbox': () => {
    closeAll();
    A.tab({ tab: 'inbox' });
  },
  'co.msgs': () => {
    closeAll();
    A.tab({ tab: 'msgs' });
  },
  // what reaches every client: down the side bar on a computer, under More on a phone
  'co.reach': () => {
    closeAll();
    if (coDesk()) return;
    ckClose();
    if (S.tab !== 'more') A.tab({ tab: 'more' });
  },
  // the Library on Everything, where the box, New and the one search are
  'co.library': () => {
    if (S.tab !== 'library' || LBX.q || LB.open) A.lbShelf({ s: '' });
    else closeAll();
  },
  'co.forms': () => {
    closeAll();
    if (S.tab !== 'forms') A.tab({ tab: 'forms' });
  },
  'co.hbs': () => {
    closeAll();
    if (S.tab !== 'hbs') A.tab({ tab: 'hbs' });
  },
  // the Habits page turned to Clients, which opens on the coach's own habits
  'co.hbsClients': () => {
    TOUR_GO['co.hbs']();
    if (HBV !== 'clients') A.hbsView({ k: 'clients' });
  },
  // the calendar across every client: the side bar on a computer, a tile under More on a phone
  'co.ccalNav': () => {
    closeAll();
    if (!coDesk() && S.tab !== 'more') A.tab({ tab: 'more' });
  },
  'co.ccal': () => {
    closeAll();
    if (S.tab !== 'ccal') A.tab({ tab: 'ccal' });
  },
  // a Sample client's calendar, as their Calendar section opens it
  'co.cal': () => {
    if (!($('#chHd') && CC)) TOUR_GO['co.client']();
    A.ccTab({ t: 'cal' });
  },
  'co.rules': () => {
    closeAll();
    A.coRules();
  },
  /* Sales, on the sample pipeline: the first of these switches it on, and tuEnd puts it away again */
  'co.sales': () => tuSales(() => A.slView({ v: 'today' })),
  'co.salesBoard': () => tuSales(() => A.slView({ v: 'board' })),
  'co.salesReport': () => tuSales(() => A.slView({ v: 'report' })),
  // one sample person with something said and something to do, so every card on their page has something in it
  'co.salesLead': () =>
    tuSales(() => {
      const open = SLS.leads.filter(l => !['won', 'lost', 'nurture'].includes(l.kind)),
        l = open.find(x => x.next) || open[0] || SLS.leads[0];
      if (l) A.slLeadOpen({ id: l.id });
    }),
  // the sample's person who said yes, for the track of what comes after
  'co.salesWon': () =>
    tuSales(() => {
      const l = SLS.leads.find(x => x.kind === 'won');
      if (l) A.slLeadOpen({ id: l.id });
    }),
  /* the areas of the business, each by its own page */
  'co.mkt': () => {
    closeAll();
    if (S.tab !== 'mkt') A.tab({ tab: 'mkt' });
    if (typeof mkMailOn === 'function' && mkMailOn() && mkView() !== 'home') A.mkV({ v: 'home' });
  },
  'co.mktPage': () => {
    closeAll();
    if (S.tab !== 'mkt') A.tab({ tab: 'mkt' });
    if (typeof mkMailOn === 'function' && mkMailOn() && mkView() !== 'page') A.mkV({ v: 'page' });
  },
  'co.mktCapture': () => {
    closeAll();
    if (S.tab !== 'mkt') A.tab({ tab: 'mkt' });
    if (typeof mkMailOn === 'function' && mkMailOn() && mkView() !== 'capture') A.mkV({ v: 'capture' });
  },
  /* the simpler Marketing, on its sample: a coach's own promotions are never under a tour card */
  'co.mktNew': () => tuMkt(true),
  'co.mktMine': () => tuMkt(false),
  'co.money': () => tuMoney('month'),
  'co.moneyRenew': () => tuMoney('renew'),
  'co.moneyResults': () => tuMoney('results'),
  // a Sample client's Billing, where their term and fee are
  'co.term': () => {
    if (!($('#chHd') && CC)) TOUR_GO['co.client']();
    A.ccTab({ t: 'bill' });
  },
  'co.ai': () => {
    closeAll();
    if (S.tab !== 'ai') A.tab({ tab: 'ai' });
  },
  'co.team': () => {
    closeAll();
    if (S.tab !== 'team') A.tab({ tab: 'team' });
  },
  // Community's Overview: on the samples while the chapter runs (cmhData reads TU.ch)
  'co.cmy': () => {
    closeAll();
    ckClose();
    if (S.tab !== 'community') A.tab({ tab: 'community' });
  },
  'co.add': () => {
    tuHome();
    A.coAdd();
  },
  /* a person's own app */
  'me.today': () => {
    tuHome();
    if (S.date !== today() || S.tab !== 'today') A.tab({ tab: 'today' });
    $('#main').scrollTop = 0;
  },
  'me.hub': () => {
    closeAll();
    A.tab({ tab: 'hub' });
  },
  'me.coach': () => A.coachSpace(),
  'me.share': () => {
    closeAll();
    A.myCoach();
  },
};

/* ---------- drawing ---------- */
function tuRoot() {
  let el = $('#tour');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'tour';
  el.innerHTML = `<div class="tu-dim"></div><div class="tu-block"></div><div class="tu-ring"></div><div class="tu-card" role="dialog" aria-modal="false" aria-labelledby="tuT" aria-describedby="tuS" tabindex="-1"></div>`;
  document.body.appendChild(el);
  return el;
}
/* the dim with a hole in it: clip-path cuts the hole out of the picture and out of what takes a press */
function tuHole(r, pad, rad) {
  const W = innerWidth,
    H = innerHeight;
  if (!r) return `path(evenodd, "M0 0H${W}V${H}H0Z")`;
  const x = Math.max(0, r.x - pad),
    y = Math.max(0, r.y - pad),
    x2 = Math.min(W, r.x + r.w + pad),
    y2 = Math.min(H, r.y + r.h + pad),
    q = Math.max(0, Math.min(rad, (x2 - x) / 2, (y2 - y) / 2));
  return `path(evenodd, "M0 0H${W}V${H}H0Z M${x + q} ${y}H${x2 - q}A${q} ${q} 0 0 1 ${x2} ${y + q}V${y2 - q}A${q} ${q} 0 0 1 ${x2 - q} ${y2}H${x + q}A${q} ${q} 0 0 1 ${x} ${y2 - q}V${y + q}A${q} ${q} 0 0 1 ${x + q} ${y}Z")`;
}
function tuDraw(force) {
  const root = $('#tour');
  if (!root || !TU.ch) return;
  const step = TU.steps[TU.i],
    el = TU.el && TU.el.isConnected ? TU.el : (TU.el = step && step.at ? tuFind(step.at) : null),
    b = el ? el.getBoundingClientRect() : null,
    r = b ? { x: b.left, y: b.top, w: b.width, h: b.height } : null,
    key = (r ? [r.x, r.y, r.w, r.h].map(Math.round).join(',') : 'none') + '|' + innerWidth + 'x' + innerHeight;
  if (!force && key === TU.rect) return;
  TU.rect = key;
  const cardEl = $('.tu-card', root),
    place = tourPlace(
      r && { x: r.x - 6, y: r.y - 6, w: r.w + 12, h: r.h + 12 },
      { w: cardEl.offsetWidth, h: cardEl.offsetHeight },
      { w: innerWidth, h: innerHeight },
    );
  // on a phone, something taller than the room above the card is lit only down to the card: never under it
  if (r && place.cut != null && r.y + r.h > place.cut - 6) r.h = Math.max(24, place.cut - 6 - r.y);
  const dim = $('.tu-dim', root),
    block = $('.tu-block', root),
    ring = $('.tu-ring', root),
    card = $('.tu-card', root),
    pad = 6,
    rad = 14;
  dim.style.clipPath = tuHole(r, pad, rad);
  // only a step that asks for a press lets one through
  block.style.clipPath = tuHole(step && step.try ? r : null, pad, rad);
  if (r) {
    const x = Math.max(2, r.x - pad),
      y = Math.max(2, r.y - pad);
    ring.style.cssText = `display:block;left:${x}px;top:${y}px;width:${Math.min(innerWidth - 2, r.x + r.w + pad) - x}px;height:${Math.min(innerHeight - 2, r.y + r.h + pad) - y}px`;
  } else ring.style.display = 'none';
  const at = place;
  card.style.left = Math.round(at.x) + 'px';
  card.style.top = Math.round(at.y) + 'px';
  card.dataset.side = at.side;
}
function tuLoop() {
  cancelAnimationFrame(TU.raf);
  if (!TU.ch) return;
  const step = TU.steps[TU.i];
  // what was lit has been drawn again by the page: find it afresh
  if (step && step.at && (!TU.el || !TU.el.isConnected)) TU.el = tuFind(step.at);
  // a step that waits for something to show is done when it does
  if (step && step.try && step.until && !TU.busy && tuFind(step.until)) tuAdvance();
  tuDraw(false);
  TU.raf = requestAnimationFrame(tuLoop);
}
function tuCard() {
  const step = TU.steps[TU.i],
    n = TU.steps.length,
    last = TU.i === n - 1,
    card = $('#tour .tu-card');
  card.dataset.step = (step.at || 'intro') + '';
  card.dataset.i = String(TU.i);
  const list = tourList(TU.side, tuState(TU.side), tuWho(TU.side)),
    chN = list.findIndex(c => c.id === TU.ch.id) + 1,
    left = Math.max(1, Math.ceil((TU.ch.mins * (n - TU.i)) / n));
  card.innerHTML = `<div class="tu-top"><span class="tu-ch"><span class="tu-chn">Chapter ${chN} of ${list.length}, about ${left} min left</span>${esc(TU.ch.t)}, <span class="tu-n" aria-label="Step ${TU.i + 1} of ${n}">${TU.i + 1} of ${n}</span></span><button class="icon-btn tu-x" data-act="tuClose" aria-label="Close the tour">${ic('x')}</button></div>
    <h3 id="tuT">${esc(step.t)}</h3><p id="tuS">${esc(step.s)}</p>
    <div class="tu-foot"><span class="tu-btns">${TU.i ? `<button class="btn sm ghost" data-act="tuBack">Back</button>` : ''}${
      step.try
        ? `<button class="btn sm ghost" data-act="tuShow">Show me</button>`
        : `<button class="btn sm ember" data-act="tuNext">${last ? 'Done' : 'Next'}</button>`
    }</span></div>`;
  card.classList.toggle('try', !!step.try);
}

/* ---------- moving along ---------- */
/* show step i, having travelled in direction dir: go to it if it is out of reach, pass over it if it is not there */
async function tuGoto(i, dir = 1) {
  const run = ++TU.n;
  TU.busy = true;
  try {
    for (let hops = 0; hops < 60; hops++) {
      if (i >= TU.steps.length) return tuFinish();
      if (i < 0) {
        // nothing before this could be shown: carry on forwards from where we were
        i = TU.i + 1;
        dir = 1;
        continue;
      }
      const step = TU.steps[i];
      let el = step.at ? tuFind(step.at) : null;
      if (el) {
        tuBring(el);
        await tuWait(60);
      }
      let ok = step.at ? tuReach(el) : !step.go || tuAt(step.go);
      // the Sales chapter is only ever shown on the sample pipeline: its move switches it on first
      if (ok && step.go && TU.ch.needs === 'pipeline' && typeof SLS === 'object' && !SLS.sample) ok = false;
      if (!ok && step.go && TOUR_GO[step.go]) {
        try {
          // a move that has something to wait for says so; never for long, so nobody is left behind the dim
          const moved = /** @type {any} */ (TOUR_GO[step.go]());
          if (moved && typeof moved.then === 'function') await Promise.race([moved, tuWait(4000)]);
        } catch (e) {
          console.warn('tour move failed', step.go, e);
        }
        // the page is drawn, then anything it opens slides in
        for (let t = 0; t < 30 && run === TU.n; t++) {
          await tuWait(80);
          el = step.at ? tuFind(step.at) : null;
          if (!step.at) break;
          // nowhere on the screen after a good half second: this frame or this account does not have it
          if (!el && t >= 7) break;
          if (el) {
            tuBring(el);
            await tuWait(60);
            if (tuReach(el)) break;
          }
        }
        ok = step.at ? tuReach(el) : true;
      }
      if (run !== TU.n || !TU.ch) return;
      if (!ok) {
        i += dir;
        continue;
      }
      TU.i = i;
      TU.el = el;
      TU.rect = '';
      TU.seen.push(step.at || 'intro');
      tuCard();
      tuDraw(true);
      tuSave(TU.side, tourKeep(tuState(TU.side), TU.ch.id, i));
      const card = $('#tour .tu-card');
      card.focus({ preventScroll: true });
      return;
    }
  } finally {
    if (run === TU.n) TU.busy = false;
  }
}
/* a step with no name of its own (an opening card) is "there" when its move has nothing left to do */
function tuAt(go) {
  if (go === 'co.home')
    return !sheets.length && S.tab === coHomeTab() && !(typeof cmHalf === 'function' && cmHalf() !== 'c');
  if (go === 'me.today') return !sheets.length && S.tab === 'today' && S.date === today();
  return false;
}
function tuAdvance() {
  if (TU.busy) return;
  TU.busy = true;
  // the press is the app's first: the tour moves once the page has answered it
  setTimeout(() => {
    TU.busy = false;
    if (TU.ch) tuGoto(TU.i + 1, 1);
  }, 260);
}
A.tuNext = () => !TU.busy && tuGoto(TU.i + 1, 1);
A.tuBack = () => !TU.busy && tuGoto(TU.i - 1, -1);
/* press what is lit for them */
A.tuShow = () => {
  const el = TU.el && TU.el.isConnected ? TU.el : null;
  if (!el || TU.busy) return;
  const hit = el.matches('[data-act], button, a') ? el : el.querySelector('[data-act], button, a');
  if (hit) hit.click();
  const step = TU.steps[TU.i];
  if (!step.until) tuAdvance();
};
/* leaving part-way keeps the place */
A.tuClose = () => {
  const ch = TU.ch;
  tuEnd();
  if (ch) toast('The tour is in Settings whenever you want it. Your place is kept.');
  render();
};
function tuEnd() {
  TU.ch = null;
  TU.el = null;
  TU.n++;
  TU.busy = false;
  cancelAnimationFrame(TU.raf);
  const root = $('#tour');
  if (root) root.remove();
  document.documentElement.classList.remove('touring');
  // the sample pipeline the Sales chapter switched on goes away with it
  if (TU.sales) {
    TU.sales = false;
    if (typeof SLS === 'object' && SLS.sample) A.slSampleOff();
  }
  if (TU.mkt) {
    TU.mkt = false;
    if (MQ.sample) A.mqSample({});
  }
  // and so do Finance's sample figures
  if (TU.money) {
    TU.money = false;
    MNS.sample = false;
    MNS.tab = 'month';
    if (S.tab === 'money') render();
  }
}
function tuFinish() {
  const side = TU.side,
    ch = TU.ch;
  tuEnd();
  tuSave(side, tourDone(side, tuState(side), ch.id));
  usageCount('tour_chapter');
  // leave them on a tidy screen, not inside whatever the last step opened
  TU.side = side;
  tuHome();
  if (side === 'coach') A.dhShut();
  const pr = tourProgress(side, tuState(side), tuWho(side)),
    next = tourNext(side, tuState(side), tuWho(side));
  if (pr.all) usageCount('tour_done');
  // a person's own tour pays a little XP, once, when the last chapter is done
  if (pr.all && side === 'me' && !P.tour.xp) {
    P.tour.xp = 1;
    grant(20, 0, null, 'The tour');
    saveProfile();
  }
  render();
  openSheet(
    `${sh(pr.all ? 'That is the tour' : 'Chapter done')}<div class="sheet-b stack tu-fin" id="tuFin">
      <p><b>${esc(ch.t)}.</b> ${esc(ch.s)}</p>
      ${
        pr.all
          ? `<p class="small muted">Every chapter is in Settings, under Take the tour, to go through again whenever you like.</p>`
          : `<div class="tu-next"><span class="tiny muted">Next, about ${next.mins} ${next.mins === 1 ? 'minute' : 'minutes'}</span><b>${esc(next.t)}</b><span class="small muted">${esc(next.s)}</span></div>`
      }</div>
    <div class="sheet-f row" style="gap:10px">${pr.all ? `<button class="btn" data-act="close">Done</button>` : `<button class="btn ember" data-act="tuStart" data-id="${next.id}">Next chapter</button><button class="btn ghost" data-act="close">That will do for now</button>`}</div>`,
  );
}

/* ---------- starting ---------- */
/* a coach's tour needs the Sample clients. A coach who removed them is asked before they are put back. */
const tuReady = ch => ch.needs !== 'samples' || clientsAll().some(c => c.kind === 'sample');
A.tuSamples = ({ id }) => {
  seedSamples();
  closeAll();
  render();
  A.tuStart({ id });
};
A.tuStart = ({ id, from } = {}) => {
  if (!tuOn()) return;
  const side = tuSide(),
    st = tuState(side),
    list = tourList(side, st, tuWho(side)),
    ch = (id && list.find(c => c.id === id)) || tourNext(side, st, tuWho(side)) || list[0];
  if (!ch) return;
  closeAll();
  // someone in a Sales seat takes the tour of their own Ember in their own view, where its screens are
  if (side === 'me' && typeof slSeatMode === 'function' && slSeatMode()) LS.set('ember:slSeatMe', '1');
  // with an account they are on the screens only while the chapter is open, so there is nothing to ask first
  if (!tuReady(ch) && coachingOn()) seedSamples();
  if (!tuReady(ch))
    return openSheet(
      `${sh('The tour uses the Sample clients')}<div class="sheet-b stack"><p>You removed the Sample clients. The tour walks round them, so that nothing in it touches a real client.</p><p class="small muted">They are invented, marked Sample, and can be removed again from Clients when you are done.</p></div><div class="sheet-f row" style="gap:10px"><button class="btn ember" data-act="tuSamples" data-id="${ch.id}">Show them and start</button><button class="btn ghost" data-act="close">Not now</button></div>`,
    );
  if (!tourProgress(side, st, tuWho(side)).began) usageCount('tour_started');
  tuEnd();
  TU.side = side;
  TU.ch = ch;
  TU.steps = tourSteps(ch, tuDesk(), tuNew(ch));
  TU.seen = [];
  tuSave(side, tourKeep({ ...st, off: 1 }, ch.id, from === 'top' ? 0 : Math.max(0, ch.at)));
  render(); // the offer on the desk goes once the tour is under way
  tuRoot();
  document.documentElement.classList.add('touring');
  tuLoop();
  // a chapter left part-way opens where it was left; one done before starts again
  tuGoto(from === 'top' || ch.done ? 0 : Math.max(0, ch.at), 1);
};
/* the list of chapters: from Settings, Get set up and the command bar */
A.tuOpen = () => {
  if (!tuOn()) return;
  const side = tuSide(),
    list = tourList(side, tuState(side), tuWho(side)),
    pr = tourProgress(side, tuState(side), tuWho(side)),
    next = tourNext(side, tuState(side), tuWho(side));
  openSheet(
    `${sh('Take the tour')}<div class="sheet-b stack" id="tuList">
      <p class="small muted">${side === 'coach' ? 'A walk round the coach view on your Sample clients, a chapter at a time. Nothing in it reaches a real person.' : 'A walk round Ember on your own screens, a chapter at a time. Nothing is logged or changed while you look.'} ${pr.all ? 'You have done every chapter.' : pr.done ? `${pr.done} of ${pr.n} done, about ${pr.mins} ${pr.mins === 1 ? 'minute' : 'minutes'} left.` : `${pr.n === 1 ? 'One chapter' : pr.n + ' chapters'}, about ${pr.mins} ${pr.mins === 1 ? 'minute' : 'minutes'} in all.`}</p>
      <div class="tu-chs">${list
        .map(
          (c, i) =>
            `<button class="tu-chr${c.done ? ' done' : ''}" data-act="tuStart" data-id="${c.id}" data-from="${c.done || c.at < 0 ? 'top' : ''}"><span class="tu-tick">${c.done ? ic('check') : i + 1}</span><span class="grow"><b>${esc(c.t)}</b><small>${esc(c.s)}</small></span><span class="tu-st">${c.done ? 'Again' : c.fresh ? 'Updated' : c.at > 0 ? 'Carry on' : c.mins + ' min'}</span></button>`,
        )
        .join('')}</div></div>
    ${next ? `<div class="sheet-f"><button class="btn ember" data-act="tuStart" data-id="${next.id}">${pr.began ? 'Carry on' : 'Start the tour'}</button></div>` : ''}`,
  );
};
/* the offer, once, on the desk: until it is started or put aside */
function tuOfferCard() {
  if (!tuOn() || TU.ch) return '';
  const side = tuSide(),
    st = tuState(side),
    pr = tourProgress(side, st, tuWho(side));
  if (st.off || pr.began || pr.all) return '';
  return `<section class="card tu-offer" id="tuOffer"><div class="grow"><h2>New here? Take the tour</h2><p class="small muted">${side === 'coach' ? `${pr.n} short chapters on your Sample clients, about ${pr.mins} minutes in all. You press the real buttons, and nothing reaches a real person.` : `${pr.n === 1 ? 'One short chapter' : pr.n + ' short chapters'} on your own screens, about ${pr.mins} ${pr.mins === 1 ? 'minute' : 'minutes'} in all.`}</p></div><div class="row tu-offer-a"><button class="btn sm ember" data-act="tuStart">Start the tour</button><button class="btn sm ghost" data-act="tuLater">Not now</button></div></section>`;
}
/* a person's own Today: one strip in their first fortnight, until the tour is begun or put aside */
function tuStrip() {
  if (!tuOn() || TU.ch || isCoach() || S.date !== today()) return '';
  const st = tuState('me'),
    pr = tourProgress('me', st, tuWho('me'));
  if (st.off || pr.began || pr.all || !pr.n || P.created < addDays(today(), -14)) return '';
  return `<div class="pstrip tu-strip" id="tuStrip"><button class="tu-strip-go" data-act="tuStart">${ic('flag')}<span class="grow"><b>New here? Take the tour</b><small style="display:block">A walk round your own screens, about ${pr.mins} ${pr.mins === 1 ? 'minute' : 'minutes'}. Nothing is logged while you look.</small></span></button><button class="icon-btn" data-act="tuLater" aria-label="Not now">${ic('x')}</button></div>`;
}
A.tuLater = () => {
  const side = tuSide(),
    st = tourClean(tuState(side));
  st.off = 1;
  tuSave(side, st);
  render();
  toast('It is in Settings, under Take the tour, whenever you want it.');
};
/* how the tour stands, for Get set up and Settings */
const tuLine = () => {
  const pr = tourProgress(tuSide(), tuState(tuSide()), tuWho(tuSide()));
  return pr.all
    ? 'Done'
    : pr.began
      ? `${pr.done} of ${pr.n} chapters done`
      : `${pr.n} ${pr.n === 1 ? 'chapter' : 'chapters'}, about ${pr.mins} ${pr.mins === 1 ? 'minute' : 'minutes'}`;
};

/* ---------- keys and presses while a tour is open ---------- */
/* The tour has the keyboard: the app's own shortcuts (J, K, 1 to 9, Ctrl K) stay quiet, Escape leaves, the
   arrows move, and Tab stays on the card. A box inside what is lit on a "press this" step is still typed in. */
window.addEventListener(
  'keydown',
  e => {
    if (!TU.ch) return;
    const step = TU.steps[TU.i],
      t = /** @type {HTMLElement} */ (e.target),
      inLit = step && step.try && TU.el && TU.el.contains(t),
      card = $('#tour .tu-card');
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      return A.tuClose();
    }
    if (inLit) return;
    e.stopImmediatePropagation();
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (step && !step.try) A.tuNext();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      A.tuBack();
    } else if (e.key === 'Tab') {
      const stops = $$('button', card);
      if (!stops.length) return e.preventDefault();
      const at = stops.indexOf(/** @type {any} */ (document.activeElement)),
        to = e.shiftKey ? (at <= 0 ? stops.length - 1 : at - 1) : at < 0 || at === stops.length - 1 ? 0 : at + 1;
      e.preventDefault();
      stops[to].focus();
    }
  },
  true,
);
/* a press on what is lit, on a step that asks for one, is the step done */
window.addEventListener(
  'click',
  e => {
    if (!TU.ch || TU.busy) return;
    const step = TU.steps[TU.i];
    if (step && step.try && !step.until && TU.el && TU.el.contains(/** @type {Node} */ (e.target))) tuAdvance();
  },
  true,
);
/* a press on the dimmed part does nothing but draw the eye to the card */
document.addEventListener('mousedown', e => {
  const t = /** @type {HTMLElement} */ (e.target);
  if (!TU.ch || !t.classList || !t.classList.contains('tu-block')) return;
  const card = $('#tour .tu-card');
  card.classList.remove('nudge');
  void card.offsetWidth;
  card.classList.add('nudge');
});
/* turning a phone, or the window crossing between the two frames, ends a tour whose steps were for the other */
window.addEventListener('resize', () => {
  if (!TU.ch) return;
  const steps = tourSteps(TU.ch, tuDesk(), tuNew(TU.ch));
  if (steps.length !== TU.steps.length) {
    const at = TU.steps[TU.i];
    TU.steps = steps;
    tuGoto(Math.max(0, steps.indexOf(at)), 1);
  } else tuDraw(true);
});
window.__tour = TU;
window.__tourAct = name => A[name]({});
window.__tourStart = id => A.tuStart({ id, from: 'top' });
