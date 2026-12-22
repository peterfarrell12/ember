/* ================= v3: coach view ================= */
let CO = { clients: {}, seeded: false },
  LIVE = {};
const isCoach = () => FEATURES.coach && P && P.mode === 'coach' && Store.owner !== false;
const daysAgo = k => (k ? Math.round((pdate(today()) - pdate(k)) / 864e5) : null);
const initials = n =>
  String(n || '?')
    .split(/\s+/)
    .map(w => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/* A compact picture of one athlete, built from their own data. */
function myStatus() {
  const tk = today(),
    hs = [];
  for (let i = 0; i < 7; i++) {
    const h = P.hist[addDays(tk, -i)];
    if (h && h.n > 0) hs.push(h);
  }
  const avg = f => (hs.length ? r0(hs.reduce((s, h) => s + (h[f] || 0), 0) / hs.length) : 0);
  const p = activeProg(),
    ts = trendSeries(),
    last = ts[ts.length - 1],
    b30 = trendAt(ts, addDays(tk, -30));
  const rl = Object.keys(TR.rlog).sort(),
    rp = TR.rehab && rehabPlan(TR.rehab.id),
    from = addDays(tk, -13),
    td = S.days[tk] ? tasksFor(S.days[tk]) : [];
  return {
    upd: tk,
    streak: streak().count,
    sess7: TR.sess.filter(s => s.kind === 'train' && s.d >= addDays(tk, -6)).length,
    plan7: p && !progHeld() ? p.days.length : 0,
    lastSess: TR.sess.length ? TR.sess[0].d : null,
    kcalAvg: avg('k'),
    kcalT: P.t.k,
    protAvg: avg('p'),
    protT: P.t.p,
    logged7: hs.length,
    kg: last ? r1(last.t) : null,
    kg30: last && b30 != null ? r1(last.t - b30) : null,
    ...(rn => ({
      ready: rn ? rn.score : null,
      readyK: rn ? (rn.k === 'ck' ? 'ck' : rdSrcOf(P.hist[tk])) : null, // a check-in, or a device's own score
      readyWs: rn && rn.ws ? 1 : 0, // some of it from WHOOP: left out of what Ember AI is told
    }))(recoveryToday(tk)),
    pain: rl.length ? TR.rlog[rl[rl.length - 1]].pain : null,
    painPrev: rl.length > 1 ? TR.rlog[rl[rl.length - 2]].pain : null,
    rehabN: rp ? rp.n : '',
    rehabPh: rp ? TR.rehab.phase + 1 : 0,
    progN: p ? p.n : '',
    progWk: p ? Math.floor(P.prog.at / p.days.length) + 1 : 0,
    progWeeks: p ? p.weeks || 0 : 0,
    prs14: TR.sess.filter(s => s.d >= from).reduce((a, s) => a + (s.prs || 0), 0),
    // the last session with a personal best: its day and how many, for the coach's "A personal best" rule
    ...(s => (s ? { prD: s.d, prN: s.prs } : {}))(TR.sess.find(s => (s.prs || 0) > 0)),
    tasksDone: td.filter(t => t.done).length,
    tasksTot: td.length,
  };
}
function myEvents() {
  const from = addDays(today(), -14);
  const ev = TR.sess
    .filter(s => s.d >= from)
    .map(s => ({
      id: s.id, // the key a coach's Like names (08vw-like.js)
      d: s.d,
      k: s.kind === 'rehab' ? 'pulse' : s.prs ? 'trophy' : 'dumbbell',
      s:
        (s.kind === 'rehab' ? 'Rehab: ' : 'Finished ') +
        s.n +
        ', ' +
        s.dur +
        ' min' +
        (s.prs ? ', ' + s.prs + ' record' + (s.prs === 1 ? '' : 's') : '') +
        (s.kind === 'rehab' && TR.rlog[s.d] ? ', pain ' + TR.rlog[s.d].pain + '/10' : ''),
    }));
  Object.keys(TR.ready)
    .filter(k => k >= from && TR.ready[k].score < 40)
    .forEach(k => ev.push({ d: k, k: 'alert', s: 'Low recovery score: ' + TR.ready[k].score }));
  // a device's own recovery score in its red band, on a day with no check-in
  Object.keys(P.hist)
    .filter(k => k >= from && !TR.ready[k] && P.hist[k].rd > 0 && P.hist[k].rd < 34)
    .forEach(k =>
      ev.push({
        d: k,
        k: 'alert',
        s: 'Low recovery: ' + RD_SRC[rdSrcOf(P.hist[k])].replace(/^y/, 'Y') + ' ' + r0(P.hist[k].rd) + '%',
      }),
    );
  P.wts
    .filter(w => w.d >= from)
    .slice(-3)
    .forEach(w => ev.push({ id: 'w:' + w.d, d: w.d, k: 'scale', s: 'Weighed in at ' + w.kg + ' kg' }));
  // a day of the last week on which every habit the coach set was done: the coach already sees those days
  // (weekMarks), so this says nothing new, and it gives them something to like. The person's own habits are
  // never counted in it.
  ev.push(...habitDayEvents());
  return ev.sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, 12);
}
function habitDayEvents() {
  if (typeof coachHabits !== 'function' || !coached()) return [];
  const hs = coachHabits();
  if (!hs.length) return [];
  const t = today(),
    from = addDays(t, -6),
    ws = weekStart(t),
    days = [...dayRings(hs, P.hbd || {}, addDays(ws, -7), t), ...dayRings(hs, P.hbd || {}, ws, t)];
  return days
    .filter(x => x.k >= from && x.k <= t && x.o > 0 && x.d >= x.o)
    .slice(-3)
    .map(x => ({ id: 'h:' + x.k, d: x.k, k: 'check', s: 'Did every habit you set' }));
}
/* a client's alerts in words: the reasons their own status gives, by the one rule (attention.js) at the coach's
   thresholds. Who needs the coach is attnOf (08va-attention.js), which adds check-ins and the first fortnight. */
function alertsFor(st, c) {
  if (!st) return [];
  const since = c && c.kind !== 'me' ? attnSince(c) : '';
  return statusReasons(st, {
    set: typeof CO === 'object' && CO ? CO.attn : null,
    idle: daysAgo(st.upd),
    lastSess: daysAgo(st.lastSess),
    days: since ? daysAgo(since) : null, // someone who joined this week is not behind on the week before
  }).map(r => r.words);
}
const SEED_V = 3;
const SAMPLES = [
  {
    name: 'Aoife Brennan',
    goal: 'Race doubles in March',
    tpl: 't-hyrox',
    at: 9,
    st: {
      updAgo: 0,
      lastAgo: 0,
      streak: 23,
      sess7: 4,
      kcalAvg: 2150,
      kcalT: 2200,
      protAvg: 128,
      protT: 130,
      logged7: 7,
      kg: 64.2,
      kg30: -0.6,
      ready: 78,
      prs14: 2,
    },
    ev: [
      [0, 'trophy', 'Finished Strength and sleds, 58 min, 1 record'],
      [1, 'dumbbell', 'Finished Engine, 46 min'],
      [3, 'dumbbell', 'Finished Upper and ergs, 52 min'],
    ],
    notes: [[6, 'Sled push is the limiter. Add a heavy set on Mondays.']],
    msgs: [[7, 'Great week, Aoife. Hold the run pace on Thursday and we add load next block.']],
  },
  {
    name: 'Conor Devlin',
    goal: 'Back playing after a hamstring strain',
    tpl: 't-field2',
    at: 5,
    rehab: 'r-ham',
    phase: 1,
    st: {
      updAgo: 1,
      lastAgo: 3,
      streak: 4,
      sess7: 1,
      kcalAvg: 2840,
      kcalT: 2700,
      protAvg: 141,
      protT: 170,
      logged7: 4,
      kg: 88.4,
      kg30: 0.3,
      ready: 52,
      pain: 5,
      painPrev: 3,
      prs14: 0,
    },
    ev: [
      [1, 'pulse', 'Rehab: Hamstring, pain 5/10'],
      [3, 'dumbbell', 'Finished Strength and power, 41 min'],
      [4, 'pulse', 'Rehab: Hamstring, pain 3/10'],
    ],
    notes: [[2, 'Pain jumped after Tuesday training. Hold phase 2, no sprinting yet.']],
    msgs: [[4, 'Conor, keep the Nordics slow and stop at four reps for now.']],
  },
  {
    name: 'Niamh Kilroy',
    goal: 'Lose 6 kg and get stronger',
    tpl: 't-home3',
    at: 4,
    st: {
      updAgo: 6,
      lastAgo: 8,
      streak: 0,
      sess7: 0,
      kcalAvg: 1980,
      kcalT: 1750,
      protAvg: 74,
      protT: 115,
      logged7: 1,
      kg: 76.9,
      kg30: 0.4,
      ready: null,
      prs14: 0,
    },
    ev: [
      [8, 'dumbbell', 'Finished Day A, 33 min'],
      [10, 'scale', 'Weighed in at 76.5 kg'],
    ],
    notes: [[5, 'Gone quiet since the work trip. Call rather than message.']],
    msgs: [[9, 'How did the week away go? Two short sessions is a win this week.']],
  },
  {
    name: 'Darragh Feeney',
    goal: 'Stay strong through the league',
    tpl: 't-field2',
    at: 8,
    st: {
      updAgo: 0,
      lastAgo: 1,
      streak: 12,
      sess7: 2,
      kcalAvg: 3050,
      kcalT: 3100,
      protAvg: 172,
      protT: 175,
      logged7: 6,
      kg: 84.1,
      kg30: 0.2,
      ready: 71,
      prs14: 1,
    },
    ev: [
      [1, 'trophy', 'Finished Strength and power, 44 min, 1 record'],
      [4, 'dumbbell', 'Finished Speed and resilience, 39 min'],
    ],
    notes: [[3, 'Match on Sunday. Keep Thursday light.']],
    msgs: [],
  },
  {
    name: 'Sinead Fahy',
    goal: 'Padel league and a stronger shoulder',
    tpl: 't-padel2',
    at: 6,
    rehab: 'r-shoulder',
    phase: 1,
    st: {
      updAgo: 0,
      lastAgo: 0,
      streak: 9,
      sess7: 2,
      kcalAvg: 1890,
      kcalT: 1950,
      protAvg: 104,
      protT: 110,
      logged7: 5,
      kg: 61,
      kg30: -0.2,
      ready: 66,
      pain: 2,
      painPrev: 3,
      prs14: 0,
    },
    ev: [
      [0, 'pulse', 'Rehab: Shoulder, pain 2/10'],
      [2, 'dumbbell', 'Finished Rotate and push, 37 min'],
    ],
    notes: [[8, 'Shoulder settling. Move to phase 3 if pain stays at 2 next week.']],
    msgs: [[2, 'Pain is trending the right way, Sinead. Same again this week.']],
  },
  {
    name: 'Tomas Hegarty',
    goal: 'Lose 10 kg before June',
    tpl: 't-full3',
    at: 13,
    st: {
      updAgo: 0,
      lastAgo: 1,
      streak: 31,
      sess7: 2,
      kcalAvg: 2010,
      kcalT: 2000,
      protAvg: 150,
      protT: 160,
      logged7: 7,
      kg: 97.3,
      kg30: -2.1,
      ready: 60,
      prs14: 3,
    },
    ev: [
      [1, 'trophy', 'Finished Day B, 51 min, 2 records'],
      [2, 'scale', 'Weighed in at 97.1 kg'],
      [3, 'dumbbell', 'Finished Day A, 48 min'],
    ],
    notes: [[10, 'Thirty days of logging. Raise calories by 100 if the pace goes over 0.7 kg a week.']],
    msgs: [[3, 'Two kilos down in a month and three records. Do not change a thing.']],
  },
  {
    name: 'Ciara Mulvey',
    goal: 'First half marathon in April',
    tpl: 't-bw3',
    at: 3,
    st: {
      updAgo: 0,
      lastAgo: 2,
      streak: 6,
      sess7: 1,
      kcalAvg: 1720,
      kcalT: 2100,
      protAvg: 82,
      protT: 105,
      logged7: 3,
      kg: 58.2,
      kg30: 0,
      ready: 34,
      prs14: 0,
    },
    ev: [
      [0, 'alert', 'Low recovery score: 34'],
      [2, 'dumbbell', 'Finished Day A, 28 min'],
    ],
    notes: [[1, 'Under-eating against her mileage. Raise it at the next check-in.']],
    msgs: [],
  },
  {
    name: 'Eoin Brannigan',
    goal: 'Build muscle',
    tpl: 't-ul4',
    at: 18,
    st: {
      updAgo: 0,
      lastAgo: 0,
      streak: 18,
      sess7: 4,
      kcalAvg: 3350,
      kcalT: 3300,
      protAvg: 181,
      protT: 180,
      logged7: 7,
      kg: 79.8,
      kg30: 0.9,
      ready: 74,
      prs14: 4,
    },
    ev: [
      [0, 'trophy', 'Finished Upper B, 62 min, 1 record'],
      [1, 'dumbbell', 'Finished Lower A, 58 min'],
      [2, 'trophy', 'Finished Upper A, 60 min, 2 records'],
    ],
    notes: [],
    msgs: [[6, 'Weight is climbing at the right rate, Eoin. Add a set to the rows.']],
  },
];
function seedSamples() {
  Object.keys(CO.clients).forEach(k => {
    if (CO.clients[k].kind === 'sample') delete CO.clients[k];
  });
  const ago = arr => (arr || []).map(a => ({ d: addDays(today(), -a[0]), t: a[1] }));
  SAMPLES.forEach((s, i) => {
    const t = TEMPLATES.find(x => x.id === s.tpl),
      rp = s.rehab && rehabPlan(s.rehab);
    const id = 's' + i;
    CO.clients[id] = {
      id,
      kind: 'sample',
      name: s.name,
      goal: s.goal,
      since: addDays(today(), -60 - i * 20),
      prog: clone({ n: t.n, weeks: t.weeks, days: t.days }),
      progAt: s.at,
      rehab: rp ? { id: rp.id, n: rp.n, phase: s.phase || 0 } : null,
      tasks: ['ready', 'train', 'protein'],
      t: { k: s.st.kcalT, p: s.st.protT },
      notes: ago(s.notes),
      msgs: ago(s.msgs),
      st: clone(s.st),
      ev: s.ev.filter(e => e[1] !== 'dumbbell' && e[1] !== 'trophy').map(e => ({ ago: e[0], k: e[1], s: e[2] })),
    };
    fillSample(CO.clients[id], s, i);
  });
  CO.seeded = true;
  CO.seedV = SEED_V;
  CO.demo = true;
  saveCO();
}
const needSeed = () => CO.demo !== false && (CO.seedV || 0) < SEED_V;
/* The clients a coach's lists show. With an account the coach's own diary is "My view", not a client in the
   list with alerts of its own; on a device alone it stays, as in the prototype. */
const clientsShown = () => clientList().filter(c => !(c.kind === 'me' && coachingOn()));
/* The Sample clients, with an account, are somewhere to look round and never part of the coach's own day: they are
   on the screens only while the coach has them switched on (for this visit, kept in the tab) or a coach chapter of
   the tour is open. The device-only mode shows them always, as the prototype does. */
const SMP_KEY = 'ember:smp';
function smpSwitched() {
  try {
    return sessionStorage.getItem(SMP_KEY) === '1';
  } catch (e) {
    return false;
  }
}
function smpSet(on) {
  try {
    if (on) sessionStorage.setItem(SMP_KEY, '1');
    else sessionStorage.removeItem(SMP_KEY);
  } catch (e) {}
}
const smpTour = () => !!TU.ch && TU.side === 'coach';
const smpOn = () => !coachingOn() || smpSwitched() || smpTour();
/* Every client in one shape, whatever their source, with the Sample clients only while they are on (smpOn). */
const clientList = () => (smpOn() ? clientsAll() : clientsAll().filter(c => c.kind !== 'sample'));
function clientsAll() {
  const out = [
    {
      id: 'me',
      kind: 'me',
      name: 'You',
      goal: P.goalKg
        ? 'Reach ' + P.goalKg + ' kg'
        : P.goal === 'lose'
          ? 'Lose weight'
          : P.goal === 'gain'
            ? 'Gain'
            : 'Maintain',
      st: myStatus(),
      ev: myEvents(),
      msgs: P.cmsgs || [],
      notes: P.cnotes || [],
    },
  ];
  Object.keys(LIVE).forEach(uid => {
    const d = LIVE[uid],
      c = CO.clients['u:' + uid] || {};
    out.push({
      id: 'u:' + uid,
      kind: 'live',
      uid,
      ...(uid === Store.uid ? { self: true } : {}), // the coach as their own client (cgOwn in 08l-coaching.js)
      name: d.name || 'Client ' + uid.slice(-4),
      goal: d.goal || '',
      st: d.st || {},
      ev: d.ev || [],
      ...(d._link
        ? {
            link: d._link,
            paused: d._status === 'paused',
            share: d.share || null,
            view: d.view || null,
            resp: d.resp || {},
            calr: d.calr || {},
            less: d.less || {},
            pkg: d.pkg || {},
            pkr: d.pkr || {},
            ech: d.ech || [], // Ember challenges they chose to tell their coach about (08vm-challenges.js)
            cy: d.cy || null, // their cycle, only where they chose to share it (08wm-cyclecoach.js)
          }
        : {}),
      msgs: c.msgs || [],
      notes: c.notes || [],
    });
  });
  Object.values(CO.clients)
    .filter(c => c.kind === 'manual' || c.kind === 'sample')
    .forEach(c =>
      out.push({
        ...c,
        st: clientStatus(c),
        ev: (c.ev || []).map(e => ({ d: e.d || addDays(today(), -(e.ago || 0)), k: e.k, s: e.s })),
      }),
    );
  return out;
}
const getClient = id => clientList().find(c => c.id === id);
const adher = st => (st.plan7 ? Math.min(100, r0((st.sess7 / st.plan7) * 100)) : null);
/* the coach as their own client is marked You wherever a client is named */
const youPill = c => (c && c.self ? '<span class="pill gold" data-you>You</span>' : '');
const kindPill = c =>
  c.kind === 'me' || c.self
    ? '<span class="pill gold" data-you>You</span>'
    : c.kind === 'sample'
      ? '<span class="pill">Sample</span>'
      : c.kind === 'live'
        ? '<span class="pill good">Live</span>'
        : '';

/* ---------- mode switch ---------- */
/* Someone who coaches: they agreed to the coach terms or finished the coach set-up (with an account only, so the
   device-only tests keep the prototype's header). For them Ember opens in the coach view, and one switch, in the
   same place in both views, goes between the two (owner's request and approval, 5 December 2026). */
const amCoach = () =>
  FEATURES.coach && guided() && !DEMO && Store.owner !== false && !!P && !!(P.coachSetup || (CONSENT && CONSENT.coach));
/* the screen each view was left on, for this visit: going back to a view returns to it */
const MODE_WAS = { coach: '', me: '' };
/* A fresh open (a sign-in, a new tab, the phone app started) puts a coach in the coach view, unless they chose
   "Where I left off" in Settings. A page reloaded in the same tab stays where it was. Called from consentGate,
   before the health question, which a coach is only asked on opening their own diary. */
function coachFirst() {
  let again = false;
  try {
    again = !!sessionStorage.getItem('ember:open');
    sessionStorage.setItem('ember:open', '1');
  } catch (e) {}
  if (again || !amCoach() || !P.onboarded || P.openIn === 'last' || P.mode === 'coach') return;
  P.mode = 'coach';
  saveProfile();
}
/* the switch itself: both views named, the one open marked. One tap goes to the other. Both halves are the
   same width and the mark is one piece that slides between them (msegSlide), so nothing changes size or place. */
const modeSegHtml = () => {
  const co = isCoach();
  return `<span class="mseg" data-on="${co ? 'coach' : 'me'}" aria-hidden="true"><b class="knob"></b><i class="${co ? 'on' : ''}">Coach</i><i class="${co ? '' : 'on'}">Me</i></span>`;
};
/* The side bar and the header are drawn afresh on each render, often more than once as a view opens, so the
   mark slides by a CSS animation that each new drawing joins part-way through (a negative delay): it reaches
   the other half once, in about 200 ms, however many times it is drawn on the way. */
const MSEG = { on: '', at: -1e9 };
function msegSlide() {
  const now = isCoach() ? 'coach' : 'me',
    t = performance.now();
  if (MSEG.on && MSEG.on !== now) MSEG.at = t;
  MSEG.on = now;
  const gone = t - MSEG.at;
  if (gone >= 200) return;
  for (const s of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.mseg'))) {
    s.classList.add('slide');
    s.style.setProperty('--gone', -Math.round(gone) + 'ms');
  }
}
/* the coach's first screen: Coach Command with an account or on a computer, the list of clients in the device-only mode */
const coHomeTab = () => (coDesk() || guided() ? 'home' : 'clients');
const modeSideHtml = () =>
  amCoach()
    ? `<button class="sb-mode" data-act="modeToggle" data-tour="nav.mode" role="switch" aria-checked="${isCoach() ? 'true' : 'false'}" aria-label="${isCoach() ? 'Coach view. Switch to your own view' : 'Your own view. Switch to coach view'}">${modeSegHtml()}</button>`
    : slSeat()
      ? seatSideHtml()
      : '';
A.modeToggle = () => {
  // a coach who agreed only to the coach terms is asked about their own health information before their diary
  if (P.mode === 'coach' && guided() && !DEMO && !consentOf(CONSENT).health) {
    P.mode = 'me';
    saveProfile();
    closeAll();
    document.body.classList.add('gate');
    return consentDraw();
  }
  const keep = amCoach(); // a coach comes back to the screen they left in each view
  MODE_WAS[P.mode === 'coach' ? 'coach' : 'me'] = keep ? S.tab : '';
  P.mode = P.mode === 'coach' ? 'me' : 'coach';
  if (P.mode === 'coach' && needSeed()) seedSamples();
  saveProfile();
  closeAll();
  S.tab = (keep && MODE_WAS[P.mode === 'coach' ? 'coach' : 'me']) || (P.mode === 'coach' ? coHomeTab() : 'today');
  render();
  $('#main').scrollTop = 0;
  if (!(P.mode === 'coach' && csWillOpen())) toast(P.mode === 'coach' ? 'Coach view' : 'Your view');
  if (P.mode === 'coach') loadLive();
  if (P.mode === 'coach') coachSetupOffer(); // the first time in: how clients see you and what each new one gets
};
function renderChrome() {
  const gy = isGym(),
    co = isCoach() || gy;
  $('#chipStreak').classList.toggle('hide', co);
  $('#chipGems').classList.toggle('hide', co || navNew());
  $('#chipStreak').classList.toggle('dot', navNew() && questDot());
  $('#chipStreak').classList.toggle('on', navNew() && S.tab === 'quests');
  // with the five tabs the calendar and You are in More, and the header's green plus is quick add
  const five = navNew();
  $('#chipYou').classList.toggle('hide', co || (five && !meDesk()));
  $('#chipCal').classList.toggle('hide', co || five);
  $('#chipAdd').classList.toggle('hide', !five || meDesk()); // on a computer it is the side bar's Add
  $('#brandTag').classList.toggle('hide', !co);
  // on a wide screen in a browser the coach view is a workspace with a side bar (08p-codesk.js, body.cow);
  // the gym view, and a coach in a narrow window, keep the two panes (body.desk)
  const wide = coDesk();
  document.body.classList.toggle('cow', wide);
  // an everyday user on a computer gets a side bar and columns too (08w-mine.js, body.mew)
  const mine = !wide && meDesk();
  document.body.classList.toggle('mew', mine);
  document.body.classList.toggle('desk', co && !wide);
  const m = $('#chipMode');
  m.classList.toggle('hide', Store.owner === false || !co);
  {
    const L = levelOf(P.xp),
      lo = 50 * (L - 1) * L,
      hi = 50 * L * (L + 1),
      y = $('#chipYou');
    y.style.setProperty('--p', clamp(((P.xp - lo) / (hi - lo)) * 100, 3, 100));
    y.innerHTML = `<span>${P.coachName ? esc(initials(P.coachName)) : ic('user')}</span>`;
    y.setAttribute('aria-label', 'You: level ' + L + ', settings and connections');
    y.dataset.act = 'tab';
    y.dataset.tab = 'you';
    y.removeAttribute('aria-haspopup');
    // a coach: their photo in the header. On a phone it opens Settings, one tap away (08vf-settings.js); on a
    // computer, in either view, it opens a small menu beside the bell (youMenu)
    if (isCoach() && guided()) {
      const ph = CG.page && CG.page.photo;
      y.classList.remove('hide');
      y.classList.add('co');
      y.dataset.tab = 'settings';
      y.style.setProperty('--p', 0);
      y.innerHTML = photoOk(ph) ? `<img src="${ph}" alt="">` : `<span>${esc(initials(P.coachName || 'You'))}</span>`;
      y.setAttribute('aria-label', 'Settings');
    } else y.classList.remove('co');
    if (amCoach() && (wide || mine)) {
      y.dataset.act = 'youMenu';
      y.setAttribute('aria-haspopup', 'menu');
      y.setAttribute('aria-label', 'Your profile, Settings and signing out');
    }
  }
  m.innerHTML = co ? ic('user') + '<span>My view</span>' : ic('users');
  m.setAttribute('aria-label', co ? 'Switch to your own view' : 'Switch to coach or gym view');
  m.dataset.act = co ? 'modeBack' : 'modeMenu';
  // a coach has the same switch in both views: in the header on a phone, at the top of the side bar on a computer
  const sw = amCoach() && !gy && !FEATURES.gym;
  m.classList.toggle('sw', sw);
  if (sw) {
    m.classList.toggle('hide', wide || mine);
    m.innerHTML = modeSegHtml();
    m.dataset.act = co ? 'modeBack' : 'modeToggle';
    m.setAttribute('role', 'switch');
    m.setAttribute('aria-checked', isCoach() ? 'true' : 'false');
    m.setAttribute(
      'aria-label',
      isCoach() ? 'Coach view. Switch to your own view' : 'Your own view. Switch to coach view',
    );
  } else {
    m.removeAttribute('role');
    m.removeAttribute('aria-checked');
  }
  // a setter or closer who does not coach has Sales and Me where a coach has Coach and Me (08vz-salesseat.js)
  if (!sw && !co && slSeat()) seatChip(m, wide || mine);
  document.body.classList.toggle('slseat', !!slSeatMode());
  document.body.classList.toggle('amco', sw && !co);
  $('#brandTag').textContent = gy ? 'Gym' : 'Coach';
  $('#brandTag').style.borderColor = '';
  for (const k of ['data-act', 'role', 'tabindex', 'aria-label']) $('#brandTag').removeAttribute(k);
  cgBrandTag();
  if (sw && co) $('#brandTag').classList.add('hide'); // the switch already says Coach
  bellChip();
  askChip();
  // with an account, a coach's workspace on a computer has the search and Add client across the top (08p-codesk.js)
  for (const [id, html] of [
    ['#coTop', coTopFind],
    ['#coTopR', coTopRight],
  ]) {
    const el = $(id),
      on = wide && guided();
    el.classList.toggle('hide', !on);
    el.innerHTML = on ? html() : '';
  }
  const tab = (t, i, l) =>
    `<button class="tab" data-act="tab" data-tab="${t}" data-tour="nav.${t}" ${S.tab === t ? 'aria-current="page"' : ''}>${ic(i)}${l}</button>`;
  $('nav.tabs').innerHTML = wide
    ? coSidebar()
    : mine
      ? slSeatMode()
        ? seatSidebar()
        : meSidebar()
      : gy
        ? tab('gday', 'home', 'Today') +
          tab('gtime', 'cal', 'Timetable') +
          `<button class="fab" data-act="gAdd" aria-label="Add a class, member or announcement">${ic('plus')}</button>` +
          tab('gpeople', 'users', 'People') +
          `<button class="tab" data-act="modeBack">${ic('swap')}My view</button>`
        : co
          ? coTabs(tab)
          : slSeatMode()
            ? seatTabs()
            : meTabs(tab);
  msegSlide();
}
/* On a computer a coach's photo beside the bell opens a small menu: their page (in the coach view, once
   coaching is on), You (in their own view), Settings and Sign out. Nothing here stores anything. */
const YM = { pop: /** @type {HTMLElement|null} */ (null) };
A.youMenu = () => {
  if (YM.pop) return youMenuClose();
  const b = $('#chipYou'),
    p = document.createElement('div'),
    co = isCoach(),
    row = (act, icon, label, more = '') =>
      `<button class="ym-i" role="menuitem" data-act="${act}" ${more}>${ic(icon)}<span>${label}</span></button>`;
  p.className = 'ymenu';
  p.setAttribute('role', 'menu');
  p.setAttribute('aria-label', 'Your profile');
  p.innerHTML = `<div class="ym-h"><b class="ell">${esc(P.coachName || P.name || 'You')}</b>${Store.account ? `<span class="tiny muted ell">${esc(Store.account)}</span>` : ''}</div>
    ${co ? (coachingOn() ? row('cgPage', 'flag', 'Your page') : '') : row('tab', 'user', 'You', 'data-tab="you"')}
    ${row('tab', 'sliders', 'Settings', 'data-tab="settings"')}
    ${Store.account ? `<div class="ym-sep"></div>${row('signOut', 'out', 'Sign out')}` : ''}`;
  const app = $('#app').getBoundingClientRect(),
    r = b.getBoundingClientRect();
  p.style.top = r.bottom - app.top + 8 + 'px';
  p.style.right = Math.max(12, app.right - r.right) + 'px';
  $('#app').appendChild(p);
  YM.pop = p;
  b.setAttribute('aria-expanded', 'true');
  /** @type {HTMLElement|null} */ (p.querySelector('.ym-i'))?.focus({ preventScroll: true });
  // a choice in the menu closes it after its action has run
  p.addEventListener('click', e => {
    if (/** @type {HTMLElement} */ (e.target).closest('.ym-i')) setTimeout(youMenuClose);
  });
  document.addEventListener('mousedown', youMenuOutside, true);
  document.addEventListener('keydown', youMenuKey, true);
};
function youMenuOutside(e) {
  if (YM.pop && !YM.pop.contains(e.target) && !$('#chipYou').contains(e.target)) youMenuClose();
}
function youMenuKey(e) {
  if (!YM.pop) return;
  if (e.key === 'Escape') {
    e.stopPropagation();
    youMenuClose();
    $('#chipYou').focus();
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const its = [...YM.pop.querySelectorAll('.ym-i')],
      at = its.indexOf(/** @type {Element} */ (document.activeElement));
    /** @type {HTMLElement} */ (its[(at + (e.key === 'ArrowDown' ? 1 : its.length - 1)) % its.length])?.focus();
  }
}
function youMenuClose() {
  if (!YM.pop) return;
  document.removeEventListener('mousedown', youMenuOutside, true);
  document.removeEventListener('keydown', youMenuKey, true);
  YM.pop.remove();
  YM.pop = null;
  $('#chipYou').removeAttribute('aria-expanded');
}
/* the phone's tab bars. Each entry is either lit by a step of the guided tour or listed in TOUR_LEFT_OUT
   (tours.js) with the reason, and web/test/tours.test.mjs reads these two functions to check it */
/** @param {(t: string, i: string, l: string) => string} tab */
/* The coach's bar on a phone. With an account it is Command, Clients, Add, Messages and More (Cillian's, 8 December
   2026): Command is the day (dhPhone), Clients the list (cmClientsPhone), and More every other page (cmMore), with
   the Coach and Me switch in the header. The device-only tests keep the prototype's bar. */
function coTabs(tab) {
  if (guided())
    return (
      `<button class="tab" data-act="tab" data-tab="home" data-tour="nav.home" ${coTabLit('home') ? 'aria-current="page"' : ''}>${ic('target')}Command</button>` +
      tab('clients', 'users', 'Clients') +
      `<button class="fab" data-act="coAdd" data-tour="nav.coAdd" aria-label="Add a client">${ic('plus')}</button>` +
      `<button class="tab" data-act="tab" data-tab="msgs" data-tour="nav.msgs" ${S.tab === 'msgs' ? 'aria-current="page"' : ''}>${ic('chat')}Messages${cdUnread() ? `<b class="tab-n">${cdUnread()}</b>` : ''}</button>` +
      `<button class="tab" data-act="tab" data-tab="more" data-tour="nav.more" ${coTabLit('more') ? 'aria-current="page"' : ''}>${ic('more')}More</button>`
    );
  return (
    tab('clients', 'users', 'Clients') +
    `<button class="tab" data-act="tab" data-tab="library" data-tour="nav.library" ${lbIsTab(S.tab) ? 'aria-current="page"' : ''}>${ic('book')}Library</button>` +
    `<button class="fab" data-act="coAdd" data-tour="nav.coAdd" aria-label="Add a client">${ic('plus')}</button>` +
    tab('feed', 'pulse', 'Feed') +
    `<button class="tab" data-act="modeToggle" data-tour="nav.mode">${ic('swap')}My view</button>`
  );
}
/* the coach's phone bar: Command is lit on the day and on anything it opens, More on a page reached from it
   (render() in 03-ui.js asks this too, since it marks the bar again after every draw) */
/** @param {string} t */
const coTabLit = t =>
  t === 'home'
    ? !['clients', 'msgs', 'more'].includes(S.tab) && !coMoreTab()
    : t === 'more'
      ? S.tab === 'more' || coMoreTab()
      : S.tab === t;
/* a page that is reached from More on a phone: More is the tab that is lit while it is open */
const coMoreTab = () =>
  lbIsTab(S.tab) ||
  [
    'inbox',
    'ccal',
    'casts',
    'groups',
    'journeys',
    'hbs',
    'settings',
    'forms',
    'biz',
    'mkt',
    'money',
    'community',
    'ai',
  ].includes(S.tab);
/** @param {(t: string, i: string, l: string) => string} tab */
function meTabs(tab) {
  // with an account: Nutrition, Fitness, Overview, Hub, More (08wo-frame.js)
  if (navNew()) return fiveTabs(tab);
  return (
    tab('today', 'home', 'Today') +
    tab('train', 'dumbbell', 'Train') +
    `<button class="fab" data-act="add" data-tour="today.add" aria-label="Add food, water, exercise or a weigh-in">${ic('plus')}</button>` +
    tab('progress', 'chart', 'Progress') +
    tab('quests', 'trophy', 'Quests')
  );
}
function viewCoach() {
  if (coDesk()) return coDeskView();
  mxStop();
  return lbIsTab(S.tab)
    ? `<div class="pg-lb">${lbView(S.tab)}</div>`
    : S.tab === 'feed'
      ? coFeed()
      : S.tab === 'msgs' && guided()
        ? coMessagesPhone()
        : S.tab === 'casts' && (coachingOn() || !!libStand())
          ? libCastsPage()
          : S.tab === 'groups'
            ? guided()
              ? cmyPage('groups')
              : grPage()
            : S.tab === 'journeys'
              ? guided()
                ? cmyPage('journeys')
                : jrPage()
              : S.tab === 'hbs'
                ? coHabitsPage()
                : S.tab === 'settings'
                  ? coSettings()
                  : S.tab === 'forms'
                    ? fmPage()
                    : S.tab === 'biz'
                      ? bzPage()
                      : areaTab(S.tab)
                        ? areaView(S.tab)
                        : S.tab === 'team' && teamOn()
                          ? tmPage()
                          : S.tab === 'ccal' && guided()
                            ? cclPage()
                            : !guided()
                              ? coClients()
                              : S.tab === 'inbox' && (coachingOn() || ckInbox().length)
                                ? coInboxQueue()
                                : S.tab === 'clients'
                                  ? cmClientsPhone()
                                  : S.tab === 'more'
                                    ? cmMore()
                                    : dhPhone();
}

/* ---------- clients ---------- */
function coClients() {
  const cs = clientsShown().filter(c => !coArchived(c)),
    arch = clientsShown().filter(coArchived),
    withAl = cs.map(c => ({ c, al: alertsFor(c.st, c) }));
  const flagged = withAl.filter(x => x.al.length),
    ad = cs.map(c => adher(c.st)).filter(v => v != null);
  const row = ({ c, al }) => {
    const a = adher(c.st);
    return `<button class="crow" data-act="coClient" data-id="${c.id}"><span class="av">${esc(initials(c.name))}</span><span class="grow"><span class="row" style="gap:6px"><b class="ell">${esc(c.name)}</b>${kindPill(c)}${engPill(c)}${tagPills(c)}</span><span class="small muted ell" style="display:block">${esc(c.st.progN || 'No programme')}${c.st.rehabN ? ' · rehab: ' + esc(c.st.rehabN) : ''}</span>${a != null ? `<span class="bar ${a >= 75 ? 'good' : a >= 50 ? 'gold' : 'ember'}" style="margin-top:6px;display:block"><i style="width:${a}%"></i></span>` : ''}</span><span class="cr">${a != null ? `<b class="tn">${a}%</b>` : ''}${al.length ? `<span class="pill bad">${al.length}</span>` : ''}${(n => (n ? `<span class="pill ice">${ic('chat')} ${n}</span>` : ''))(unreadFrom(c))}</span></button>`;
  };
  const tc = trustChecks(coachProfile());
  return `<div class="between"><h2 class="sec-h pg-t">Clients</h2><button class="btn sm ghost" data-act="coAdd">${ic('plus')} Add</button></div>
  ${csSetupCard()}
  ${WK ? `<section class="card stack" style="border-color:var(--ember)"><div class="between"><b>${esc(WK.name)}${WK.client && CO.clients[WK.client] ? ' with ' + esc(CO.clients[WK.client].name) : ''}</b><span class="pill gold">In progress</span></div><div class="two"><button class="btn sm ember" data-act="wkResume">Resume</button><button class="btn sm ghost" data-act="wkDiscard">Discard</button></div></section>` : ''}
  <div class="two">${coachingOn() ? `<button class="act" data-act="cgPage">${ic('flag')}<span>Your page<small>${CG.page ? 'Your link ends #c=' + esc(CG.page.slug) : 'A link people can apply from'}</small></span></button>` : `<button class="act" data-act="coProfile">${ic('shield')}<span>Your profile<small>${tc.filter(t => t[1]).length} of ${tc.length} trust checks</small></span></button>`}${FEATURES.community ? `<button class="act" data-act="catalogue">${ic('search')}<span>Coach catalogue<small>How clients find you</small></span></button>` : `<button class="act" data-act="cgInvite">${ic('link')}<span>Invite a client<small>They choose what you see</small></span></button>`}</div>${cgInvitesCard()}${coBriefCard()}${coQueueCard(6)}
  <div class="grid3"><div class="stat"><div class="num">${cs.length}</div><span>Clients</span></div><div class="stat"><div class="num">${ad.length ? r0(ad.reduce((a, b) => a + b, 0) / ad.length) + '%' : 'n/a'}</div><span>Sessions done</span></div><div class="stat"><div class="num">${flagged.length}</div><span>Need a look</span></div></div>
  <section class="card" style="padding:4px 14px">${withAl.map(row).join('')}</section>
  ${coAgendaCard()}
  ${arch.length ? `<div class="grp">Archived</div><section class="card" style="padding:4px 14px">${arch.map(c => row({ c, al: [] })).join('')}</section>` : ''}
  <div class="row" style="gap:18px;flex-wrap:wrap"><button class="link" data-act="cdMany">Add several clients at once</button><button class="link" data-act="mvOpen">Move clients from another app</button>${fmrLink()}<button class="link" data-act="coHeat">Everyone, day by day</button>${guided() ? `<button class="link" data-act="tab" data-tab="hbs">Habits</button>` : ''}<button class="link" data-act="tab" data-tab="settings">Settings</button><button class="link" data-act="coLeads">Leads</button>${coachingOn() ? `<button class="link" data-act="coSlots">Times for calls</button>` : ''}<button class="link" data-act="coRules">Automations</button><button class="link" data-act="coExport">Export your work</button><button class="link" data-act="coToneEdit">How you write</button></div>
  ${cs.some(c => c.kind === 'sample') ? `<div class="banner">${ic('users')}<span>Clients marked Sample are invented, with made-up numbers, plans and notes, so you can see this view working. <button class="link" data-act="coDropSamples">Put the Sample clients away</button></span></div>` : `<button class="link" data-act="coDemoOn" style="align-self:flex-start">Show the Sample clients</button>`}
  <p class="tiny muted">${coachingOn() ? 'Live clients are people who accepted your invitation and chose what to share with you.' : 'Live clients are people who share this workspace and open Ember after you share it with them as contributors.'} Everyone else you add here is tracked by you.</p>`;
}
/* over any page while the Sample clients are switched on, with the way back to the coach's own */
const smpBanner = () =>
  coachingOn() && smpSwitched() && !smpTour()
    ? `<div class="banner smp-on" id="smpOn">${ic('users')}<span><b>You are looking round with the Sample clients.</b> They are invented, and nothing you do with them reaches anyone. <button class="link" data-act="coDropSamples">Put them away</button></span></div>`
    : '';
/* the way in, on a page that is empty until there is a client */
const smpOffer = () =>
  coachingOn() && !smpOn()
    ? `<button class="btn sm ghost" data-act="coDemoOn" style="align-self:flex-start;width:auto">${ic('users')} See it with Sample clients</button>`
    : '';
A.coDropSamples = () => {
  if (coachingOn()) {
    smpSet(false);
    closeAll();
    render();
    return toast('Sample clients put away. They are in Settings, Clients and data.');
  }
  Object.keys(CO.clients).forEach(k => {
    if (CO.clients[k].kind === 'sample') delete CO.clients[k];
  });
  CO.demo = false;
  saveCO();
  closeAll();
  render();
  toast('Demo data removed');
};
A.coDemoOn = () => {
  if (coachingOn()) {
    if (!clientsAll().some(c => c.kind === 'sample')) seedSamples();
    smpSet(true);
    closeAll();
    render();
    return toast('Looking round with the Sample clients. Nothing you do with them reaches anyone.');
  }
  CO.demo = true;
  CO.seedV = 0;
  seedSamples();
  closeAll();
  render();
  toast('Demo data is back');
};
const recOf = id => CO.clients[id] || (CO.clients[id] = { id, kind: 'live', msgs: [], notes: [] });
async function pushAssign(uid, part, val) {
  if (coachingOn()) {
    const ok = await cgAssign(uid, part, val);
    if (ok && CV_PART[part]) cvLog('u:' + uid, CV_PART[part]); // the coach's own record of what they changed
    return ok;
  }
  try {
    const ref = Store.db.doc('assign/' + uid);
    const cur = await ref.get();
    const data = cur.exists ? clone(cur.data()) : {};
    data[part] = { ...val, v: Date.now() };
    await ref.set(data);
    return true;
  } catch (e) {
    toast('That could not be sent to the client. Check your connection and try again.');
    return false;
  }
}
/* A rehab plan as a client is sent it: the coach's own exercises carry their names (and cue, link, video), as a
   programme's do (progForClient), and a plan copied from Ember's keeps its warning signs (flags). */
function rehabForClient(plan) {
  const p = progForClient({
    n: plan.n,
    days: plan.phases.map(ph => ({ n: ph.n, focus: ph.goal || '', items: ph.items })),
  });
  return {
    n: plan.n,
    intro: plan.intro || '',
    // Ember's own plans carry Ember's warning signs and its rule for moving on a phase; a coach's own carry what
    // the coach wrote (or what the plan it was copied from had)
    ...(plan.flags ? { flags: plan.flags } : plan.custom ? {} : { flags: FLAGS }),
    ...(plan.custom ? {} : { gate: 1 }),
    phases: p.days.map((d, i) => ({ n: d.n, goal: plan.phases[i].goal || '', items: d.items })),
  };
}
/* Assign a program or rehab plan to one client, whatever kind of client they are. */
/* true once it has gone; quiet when several things go together and one line at the end says so (08vs-several.js) */
async function assignItem(cid, what, id, start, quiet) {
  const c = getClient(cid);
  if (!c) return;
  // the first day chosen in the programme sheet (08vr-schedule.js): later than today, or none
  const on = what === 'prog' ? (start && start > today() ? start : pgmStart(cid)) : '';
  if (what === 'prog' && PGM && PGM.cid === cid) PGM = null; // used once
  const tpl = TEMPLATES.find(t => t.id === id);
  const prog = what === 'prog' ? tpl || S.progs[id] : null,
    plan = what === 'rehab' ? rehabPlan(id) : null;
  const name = (prog || plan).n;
  if (c.kind === 'me') {
    if (prog) {
      let pid = id;
      if (tpl) {
        const p = clone({ id: newId(), n: tpl.n, about: tpl.about, weeks: tpl.weeks, days: tpl.days, src: 'tpl' });
        saveProg(p);
        pid = p.id;
      }
      P.prog = { id: pid, at: 0, n: 0, started: today() };
    } else {
      TR.rehab = { id, phase: 0, started: today() };
      addTask('rehab');
      saveTR();
    }
    saveProfile();
  } else if (c.kind === 'live') {
    if (
      !(await pushAssign(
        c.uid,
        what,
        prog ? { p: progForClient(prog, recOf(cid).show), ...(on ? { on } : {}) } : { plan: rehabForClient(plan) },
      ))
    )
      return false;
    if (prog) {
      recOf(cid).progId = id;
      recOf(cid).progGave = today(); // so nobody is asked to plan what is already with the client (progLined)
      if (on) recOf(cid).progOn = on;
      else delete recOf(cid).progOn;
      saveCO();
    }
  } else {
    const r = CO.clients[cid];
    if (prog) {
      r.prog = clone({
        n: prog.n,
        weeks: prog.weeks || 0,
        days: prog.days,
        ...(hasBlocks(prog) ? { blocks: prog.blocks } : {}),
        ...(guided() ? { show: showOf(prog, r.show) } : {}),
      });
      if (r.progId !== id) r.progAt = 0; // the same programme sent again keeps its place
      if (r.progId !== id || !r.progSent) r.progSent = today(); // the day it went, for the first fortnight's marks
      r.progId = id;
      if (on) r.progOn = on;
      else delete r.progOn;
    } else r.rehab = { id, n: plan.n, phase: 0 };
    r.ev = [{ d: today(), k: 'book', s: 'Assigned ' + name + (on ? ', starting ' + midDate(on) : '') }]
      .concat(r.ev || [])
      .slice(0, 12);
    saveCO();
  }
  if (!quiet) toast(name + ' assigned to ' + c.name + (on ? ', from ' + midDate(on) : ''));
  return true;
}
let CA = null;
A.coPick = ({ what }) => {
  CA = { cid: CC, what };
  const rows =
    what === 'prog'
      ? Object.values(S.progs)
          .map(p => [p.id, p.n, p.days.length + ' days a week', 'Yours'])
          .concat(TEMPLATES.map(t => [t.id, t.n, t.about, t.tag]))
      : REHAB.concat(Object.values(TR.rplans)).map(r => [r.id, r.n, r.intro || '', r.phases.length + ' phases']);
  openSheet(
    `${sh(what === 'prog' ? 'Assign a programme' : 'Assign a rehab plan')}<div class="sheet-b"><div class="list">${rows.map(r => `<button class="res" data-act="coPickGo" data-id="${r[0]}"><span class="n">${esc(r[1])}</span><span class="k"><span class="pill">${esc(r[3])}</span></span><span class="s" style="white-space:normal">${esc(r[2])}</span></button>`).join('')}</div></div>`,
    true,
  );
};
A.coPickGo = async ({ id }) => {
  closeSheet();
  await assignItem(CA.cid, CA.what, id);
  renderClient();
  render();
};
A.coAssignFrom = ({ what, id }) => {
  CA = { what, id };
  openSheet(
    `${sh('Assign to')}<div class="sheet-b"><div class="list">${clientList()
      .map(
        c =>
          `<button class="res" data-act="coAssignTo" data-id="${c.id}"><span class="n">${esc(c.name)}</span><span class="k">${kindPill(c)}</span><span class="s">${esc(what === 'prog' ? c.st.progN || 'No programme yet' : c.st.rehabN || 'No rehab plan')}</span></button>`,
      )
      .join('')}</div></div>`,
  );
};
A.coAssignTo = async ({ id }) => {
  closeAll();
  await assignItem(id, CA.what, CA.id);
  render();
};
const coachBtn = (what, id) =>
  isCoach()
    ? `<button class="btn" data-act="coAssignFrom" data-what="${what}" data-id="${id}">${ic('users')} Assign to a client</button>`
    : '';
A.coTasks = () => {
  const c = getClient(CC);
  const cur = c.kind === 'me' ? P.tasks.filter(t => t.auto).map(t => t.auto) : recOf(c.id).tasks || [];
  CA = { keys: new Set(cur) };
  openSheet(
    `${sh('Daily tasks for ' + c.name)}<div class="sheet-b"><div class="list" id="ctList"></div></div><div class="sheet-f"><button class="btn" data-act="coTasksSave">Save</button></div>`,
  );
  const draw = () => {
    $('#ctList').innerHTML = Object.entries(TASK_AUTO)
      .map(
        ([k, v]) =>
          `<button class="res" data-act="coTaskT" data-k="${k}"><span class="n">${v[0]}</span><span class="k"><span class="pill ${CA.keys.has(k) ? 'good' : ''}">${CA.keys.has(k) ? 'On' : 'Off'}</span></span></button>`,
      )
      .join('');
  };
  A.coTaskT = ({ k }) => {
    CA.keys.has(k) ? CA.keys.delete(k) : CA.keys.add(k);
    draw();
  };
  draw();
};
A.coTasksSave = async () => {
  const c = getClient(CC),
    keys = [...CA.keys];
  if (c.kind === 'me') {
    P.tasks = P.tasks.filter(t => !t.auto).concat(keys.map(k => ({ id: k, auto: k })));
    saveProfile();
  } else if (c.kind === 'live') {
    if (!(await pushAssign(c.uid, 'tasks', { keys }))) return;
    recOf(c.id).tasks = keys;
    saveCO();
  } else {
    CO.clients[c.id].tasks = keys;
    saveCO();
  }
  closeSheet();
  renderClient();
  toast('Tasks set');
};
/* every target a coach may want to set for a client. Calories are the only one that must be there; the
   limits (sugars, saturates, salt, caffeine) stand at the usual references unless the coach sets their own */
const TG_FIELDS = [
  ['kT', 'KT', 'On training days', 'kcal', 1000, 6000],
  ['p', 'P', 'Protein', 'g', 20, 400],
  ['c', 'C', 'Carbohydrate', 'g', 20, 900],
  ['f', 'F', 'Fat', 'g', 15, 300],
  ['fi', 'Fi', 'Fibre', 'g', 5, 80],
  ['w', 'W', 'Water', 'ml', 500, 6000],
  ['su', 'Su', 'Sugars, at most', 'g', 10, 300],
  ['sf', 'Sf', 'Saturates, at most', 'g', 5, 100],
  ['sa', 'Sa', 'Salt, at most', 'g', 1, 15],
  ['caf', 'Caf', 'Caffeine, at most', 'mg', 50, 600],
];
const TG_USUAL = { fi: 30, su: 90, sf: 20, sa: 6, caf: 400 };
/* Exercise calories are never eaten back unless the coach turns it on for this client (owner's decision,
   December 2026). It travels with the targets as t.ex and reaches the client as part of the same offer. */
let CT_EX = false;
A.coTargets = () => {
  const c = getClient(CC),
    me = c.kind === 'me',
    t = (me ? P.t : c.kind === 'sample' ? cvData(c).t : recOf(c.id).t) || { k: '', p: '' },
    steps = ((CO.clients[c.id] || {}).steps || {}).goal || '';
  // your own diary seen as a client keeps the two figures it always had: the rest is under You
  if (me)
    return openSheet(
      `${sh('Targets for ' + c.name)}<div class="sheet-b"><div class="grid2"><label class="f">Calories a day<input class="inp" id="ctK" inputmode="numeric" value="${t.k}"></label><label class="f">Protein, g<input class="inp" id="ctP" inputmode="numeric" value="${t.p}"></label></div></div><div class="sheet-f"><button class="btn" data-act="coTargetsSave">Save</button></div>`,
    );
  const inp = key => {
      const [, id, label, unit] = TG_FIELDS.find(f => f[0] === key);
      return `<label class="f">${label}, ${unit}<input class="inp" id="ct${id}" inputmode="decimal" value="${t[key] || ''}" placeholder="${TG_USUAL[key] ? 'Usually ' + TG_USUAL[key] : 'Optional'}" data-on="tgSum"></label>`;
    },
    first = esc(c.name.split(' ')[0]);
  CT_EX = !!t.ex;
  SEG.ctEx = v => (CT_EX = v === '1');
  openSheet(
    `${sh('Targets for ' + c.name)}<div class="sheet-b"><div class="grp" style="margin-top:0">Energy</div>
    <div class="grid2 tg-g"><label class="f">Calories a day, kcal<input class="inp" id="ctK" inputmode="numeric" value="${t.k}" data-on="tgSum"></label>${inp('kT')}</div>
    <div class="f"><span class="tiny muted" style="font-weight:700">Exercise calories</span>${segHtml(
      'ctEx',
      [
        ['0', 'Record only'],
        ['1', 'Add to their budget'],
      ],
      CT_EX ? '1' : '0',
    )}<small class="muted tg-why">Off for everyone unless you turn it on. Their activity level already counts how much they move, so adding exercise back counts it twice. Turn it on only where the training needs the food, such as endurance work; calories on training days are usually the steadier way.</small></div>
    <div class="grp">Protein, carbohydrate and fat</div><div class="grid3 tg-g">${inp('p')}${inp('c')}${inp('f')}</div>
    <div class="card stack" style="gap:6px" id="tgSum"></div>
    <div class="grp">Fibre and water</div><div class="grid2 tg-g">${inp('fi')}${inp('w')}</div>
    <div class="grp">Limits</div><div class="grid2 tg-g">${inp('su')}${inp('sf')}${inp('sa')}${inp('caf')}</div>
    <div class="grp">Movement</div><label class="f">Steps a day<input class="inp" id="ctSt" inputmode="numeric" value="${steps}" placeholder="Optional"></label>
    <p class="tiny muted">${c.kind === 'live' ? `${first} is asked before any of this changes in their app, and you see their answer. Anything left empty goes back to what Ember uses for everyone: carbohydrate is what is left after protein and fat, and the limits are the reference figures printed on food labels.` : 'Anything left empty stands at what Ember uses for everyone: the limits are the reference figures printed on food labels.'} General guidance, not medical advice.</p></div>
    <div class="sheet-f"><button class="btn" data-act="coTargetsSave">${c.kind === 'live' ? 'Send to ' + first : 'Save'}</button></div>`,
    true,
  );
  I.tgSum();
};
/* what the figures typed so far come to, said back as they are typed */
I.tgSum = () => {
  const box = $('#tgSum');
  if (!box) return;
  const v = id => num(($('#ct' + id) || {}).value),
    k = v('K'),
    p = v('P'),
    cb = v('C'),
    f = v('F'),
    c = getClient(CC),
    D = c ? cvData(c) : null,
    kg = D && D.wts.length ? D.wts[D.wts.length - 1].kg : (c && c.st && c.st.kg) || 0,
    made = p * 4 + cb * 4 + f * 9,
    pct = x => (k ? Math.round((x / k) * 100) + '%' : ''),
    lines = [];
  if (k && p)
    lines.push(
      `Protein is ${pct(p * 4)} of the calories${kg ? ', ' + r1(p / kg) + ' g for each kg of body weight' : ''}.`,
    );
  if (k && cb && f)
    lines.push(
      `Protein, carbohydrate and fat come to ${fmt(made)} kcal, ${made > k * 1.1 ? 'more than' : Math.abs(made - k) <= k * 0.05 ? 'which matches' : made < k ? fmt(k - made) + ' under' : fmt(made - k) + ' over'} the ${fmt(k)}.`,
    );
  box.innerHTML = `${lines.map(l => `<p class="small">${l}</p>`).join('') || '<p class="small muted">Set calories and protein, and Ember says what they come to.</p>'}${k && p ? `<button class="link" data-act="tgFill" style="align-self:flex-start">Work out carbohydrate and fat from the calories</button>` : ''}`;
};
/* fat at 30% of the calories and carbohydrate as what is left: a starting point for the coach to change */
A.tgFill = () => {
  const k = num($('#ctK').value),
    p = num($('#ctP').value);
  if (!(k >= 1000) || !p) return;
  const f = Math.round((k * 0.3) / 9 / 5) * 5;
  $('#ctF').value = String(f);
  $('#ctC').value = String(Math.max(20, Math.round((k - p * 4 - f * 9) / 4 / 5) * 5));
  I.tgSum();
};
A.coTargetsSave = async () => {
  const c = getClient(CC),
    k = r0(num($('#ctK').value)),
    p = r0(num($('#ctP').value));
  if (!(k >= 1000 && k <= 6000)) return toast('Set calories between 1,000 and 6,000.');
  if (c.kind === 'me') {
    P.t.k = k;
    P.t.p = p;
    P.t.c = Math.max(50, Math.round((k - p * 4 - P.t.f * 9) / 4 / 5) * 5);
    saveProfile();
  } else {
    const t = { k };
    for (const [key, id, label, , lo, hi] of TG_FIELDS) {
      const raw = (($('#ct' + id) || {}).value || '').trim(),
        v = key === 'sa' ? r1(num(raw)) : r0(num(raw));
      if (!raw || !v) continue;
      if (v < lo || v > hi)
        return toast(`${label.replace(', at most', '')} should be between ${fmt(lo)} and ${fmt(hi)}.`);
      t[key] = v;
    }
    if ((t.p || 0) * 4 + (t.c || 0) * 4 + (t.f || 0) * 9 > k * 1.1)
      return toast('Those grams add up to more than the calories. Check the figures.');
    if (CT_EX) t.ex = 1;
    const steps = clamp(r0(num(($('#ctSt') || {}).value)), 0, 60000),
      was = (CO.clients[c.id] || {}).steps || {};
    if (!(await setTargets(c, t))) return;
    if (c.kind === 'live' && steps !== (was.goal || 0))
      if (!(await pushAssign(c.uid, 'steps', { goal: steps, cardio: was.cardio || '' }))) return;
    const r = recOf(c.id);
    if (steps !== (was.goal || 0)) r.steps = steps || was.cardio ? { goal: steps, cardio: was.cardio || '' } : null;
    saveCO();
  }
  closeSheet();
  renderClient();
  toast('Targets set');
};
/* a client's targets as the coach sets them: to a client with an account they go as an offer they accept;
   for one the coach tracks, they are kept with the coach. Used by the targets sheet and by Moving to Ember. */
async function setTargets(c, t) {
  if (c.kind === 'live' && !(await pushAssign(c.uid, 't', t))) return false;
  const r = recOf(c.id);
  r.t = t;
  r.tSent = today(); // the day they went, for the first fortnight's marks
  if (c.kind === 'sample') r.tSet = 1;
  if (c.kind !== 'live' && r.st) {
    r.st.kcalT = t.k;
    r.st.protT = t.p || 0;
  }
  saveCO();
  return true;
}
A.coSend = async ({ as }) => {
  const t = ($('#ccMsg').value || '').trim();
  if (!t) return toast('Write something first.');
  const c = getClient(CC),
    item = { d: today(), t: t.slice(0, 600) },
    key = as === 'msg' ? 'msgs' : 'notes';
  if (c.kind === 'me') {
    const pk = as === 'msg' ? 'cmsgs' : 'cnotes';
    P[pk] = [item].concat(P[pk] || []).slice(0, 20);
    if (as === 'msg') P.coachMsg = item;
    saveProfile();
  } else {
    if (as === 'msg' && c.kind === 'live' && !(await pushAssign(c.uid, 'msg', item))) return;
    const r = recOf(c.id);
    r[key] = [item].concat(r[key] || []).slice(0, 20);
    saveCO();
  }
  renderClient();
  if (as === 'msg' && (c.kind === 'manual' || c.kind === 'sample'))
    copyText(item.t, 'Saved and copied. Paste it into a message to them.');
  else toast(as === 'msg' ? 'Sent' : 'Note saved');
};
A.coDraft = async () => {
  if (!AI.sample) return toast('Drafting needs Ember AI, which is not available in this view.');
  const c = getClient(CC),
    st = c.st,
    box = $('#ccMsg');
  box.value = 'Drafting…';
  try {
    const r = await AI.sample.json(
      [
        'coach_draft',
        {
          p0: c.kind === 'me' ? 'the coach themself, so write it as a note to self' : c.name,
          p1: c.goal || 'not stated',
          p2: st.sess7 ?? 'unknown',
          p3: st.plan7 || 'none',
          p4: st.progN || 'no program',
          p5: st.prs14 || 0,
          p6: st.logged7 ?? 'unknown',
          p7: st.kcalAvg || 'unknown',
          p8: st.kcalT || 'no target',
          p9: st.protAvg || 'unknown',
          p10: st.protT || 'no target',
          p11: st.kg ?? 'unknown',
          p12: st.kg30 ?? 'unknown',
          p13: st.readyWs ? 'not given' : (readyWords(st) ?? 'not checked in'),
          p14: st.rehabN
            ? 'Rehab: ' +
              st.rehabN +
              ', phase ' +
              st.rehabPh +
              ', last pain ' +
              (st.pain ?? 'unknown') +
              '/10, before that ' +
              (st.painPrev ?? 'unknown') +
              '/10.'
            : 'No rehab plan.',
          p15:
            alertsFor(st)
              .filter(a => !st.readyWs || !/recovery/i.test(a))
              .join('; ') || 'none',
        },
      ],
      { cache: false },
    );
    if ($('#ccMsg')) $('#ccMsg').value = String((r && r.text) || '').slice(0, 600);
  } catch (e) {
    if ($('#ccMsg')) $('#ccMsg').value = '';
    toast(aiError(e));
  }
};
A.coRemove = () => {
  delete CO.clients[CC];
  saveCO();
  closeAll();
  render();
  toast('Client removed');
};

/* ---------- library and feed ---------- */
function coFeed() {
  const ev = clientList()
    .flatMap(c => (c.ev || []).map(e => ({ ...e, c })))
    .sort((a, b) => (a.d < b.d ? 1 : -1))
    .slice(0, 40);
  return `<div class="between"><h2 class="sec-h pg-t">Feed</h2></div>
  ${inboxCard()}
  ${squadCard()}
  ${ev.length ? `<section class="card" style="padding:4px 14px">${ev.map(e => `<div class="lk-row"><button class="crow" data-act="coClient" data-id="${e.c.id}"><span class="av sm">${ic(e.k || 'dumbbell')}</span><span class="grow"><b>${esc(e.c.name)}</b><span class="small" style="display:block">${esc(e.s)}</span><span class="tiny muted">${niceDate(e.d)}</span></span></button>${likeBtn(e.c, e)}</div>`).join('')}</section>` : `<p class="empty">Sessions, check-ins and weigh-ins from your clients will show up here.</p>`}`;
}

/* ---------- live clients: shared status and assignments, for people in the same Claude organisation ---------- */
let lastPub = 0;
async function publishStatus() {
  if (!FEATURES.coach) return;
  if (coachingOn()) return cgPublish();
  if (DEMO || Store.mode !== 'cloud' || Store.owner !== false || Date.now() - lastPub < 60000) return;
  lastPub = Date.now();
  try {
    await Store.db.doc('clients/' + Store.uid).set({
      name: P.coachName || '',
      goal: P.goalKg ? 'Reach ' + P.goalKg + ' kg' : '',
      st: myStatus(),
      ev: myEvents().slice(0, 10),
      msgs: (P.thread || []).filter(m => m.f === 'u').slice(-30),
      ph: sharedPhotos(),
      v: Date.now(),
    });
  } catch (e) {}
}
async function loadLive() {
  if (!FEATURES.coach) return;
  if (coachingOn()) return cgLoad(true);
  if (Store.mode !== 'cloud' || Store.owner === false) return;
  try {
    const qs = await withTimeout(Store.db.collection('clients').limit(200).get());
    const next = {};
    qs.docs.forEach(d => {
      if (d.id !== Store.uid) next[d.id] = clone(d.data());
    });
    LIVE = next;
    if (isCoach() && !sheets.length) render();
  } catch (e) {}
}
/* A client's app picks up what their coach assigned. */
async function pullAssign() {
  if (!FEATURES.coach) return;
  if (coachingOn()) return cgLoad();
  if (Store.mode !== 'cloud' || Store.owner !== false) return;
  try {
    const s = await withTimeout(Store.db.doc('assign/' + Store.uid).get());
    if (!s.exists) return;
    applyAssign(clone(s.data()));
  } catch (e) {}
}
/* Apply what a coach has set. `offer` (real accounts): a programme or new targets are put to the person as
   an offer they accept or decline, not applied behind their back. */
function applyAssign(a, offer) {
  {
    const seen = P.asg || (P.asg = {});
    let ch = false;
    const fresh = k => a[k] && a[k].v > (seen[k] || 0);
    if (offer && cgOffers(a, seen)) ch = true;
    if (offer && cgApplyMore(a, seen)) ch = true;
    if (!offer && fresh('prog') && a.prog.p) {
      const p = { ...a.prog.p, id: 'coach', src: 'coach' };
      saveProg(p);
      P.prog = { id: 'coach', at: 0, n: 0, started: today() };
      seen.prog = a.prog.v;
      ch = true;
    }
    if (!offer && fresh('rehab') && a.rehab.plan) {
      TR.rplans.coach = { ...a.rehab.plan, id: 'coach', custom: true };
      TR.rehab = { id: 'coach', phase: 0, started: today() };
      addTask('rehab');
      saveTR();
      seen.rehab = a.rehab.v;
      ch = true;
    }
    if (fresh('tasks')) {
      P.tasks = P.tasks
        .filter(t => !t.auto)
        .concat((a.tasks.keys || []).filter(k => TASK_AUTO[k]).map(k => ({ id: k, auto: k })));
      seen.tasks = a.tasks.v;
      ch = true;
    }
    if (!offer && fresh('t')) {
      P.t.k = a.t.k;
      if (a.t.p) P.t.p = a.t.p;
      seen.t = a.t.v;
      ch = true;
    }
    if (fresh('msg')) {
      P.coachMsg = { d: a.msg.d, t: a.msg.t };
      seen.msg = a.msg.v;
      ch = true;
    }
    if (a.chat && a.chat.list) {
      const th = myThread(),
        add = a.chat.list.filter(m => !th.some(x => x.id === m.id));
      if (add.length) {
        P.thread = th
          .concat(add)
          .sort((x, y) => x.ts - y.ts)
          .slice(-CHAT_MAX);
        saveProfile();
        if (!sheets.length) render();
        if (!CH) toast('New message from your coach');
      }
    }
    if (ch) {
      // a habit that ticks itself may already be done today (a weigh-in this morning): count it now, not at the
      // next thing logged
      if (offer && S.ready && S.date === today()) checkHabits(day());
      saveProfile();
      render();
      toast('Your coach updated your plan');
    }
  }
}
A.coachMsgOk = () => {
  P.coachMsg = null;
  saveProfile();
  render();
};
