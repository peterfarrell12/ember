/* ================= your own insights (the everyday user) =================
   What a coach is shown about a client, turned on a person's own diary: the week at a glance, what holds
   their weight level, week against week, patterns in what they eat, eight weeks against target, how their
   lifts are moving and which are ready to go up, recovery, goals, and a report of their own to keep or share.
   Plus habits of their own (some tick themselves) and a daily note of how they feel.

   Everything is worked out on the device from the person's own diary. Nothing here is sent anywhere, and
   nothing here is Ember AI: a figure that is worked out rather than measured is marked Estimate.
   It shows for people with an account (guided()); the device-only tests keep the prototype's screens. */
const MINE = { days: null, busy: false };
const mineOn = () => guided() && !LENS;
const meClient = () => ({ id: 'me', kind: 'me', name: 'You', goal: '', st: myStatus(), ev: myEvents(), notes: [] });
/* the person's own data in the shape the coach's cards read (cvData), with the last fortnight of entries */
function mineData() {
  const c = meClient(),
    D = cvData(c);
  if (MINE.days) D.days = { ...MINE.days, ...S.days };
  return { c, D };
}
async function mineLoad() {
  if (MINE.days || MINE.busy) return;
  MINE.busy = true;
  const out = {};
  try {
    const from = addDays(today(), -14);
    for (const d of await Store.list('days')) if (d.date && d.date >= from) out[d.date] = d;
  } catch (e) {}
  MINE.days = out;
  MINE.busy = false;
  if (S.tab === 'progress' && S.pv === 'ins') render();
}
/* ---------- what holds your weight level ----------
   The same figure as under Weight and in the weekly review (measuredTdee): one sum, shown in one more place. */
function myMaintCard() {
  const m = measuredTdee();
  if (!m.ok)
    return `<section class="card stack" id="myMaint"><div class="between"><h2>What you burn</h2>${srcBadge('AI')}</div><p class="small muted">${
      m.odd
        ? 'Your logged food and your weigh-ins do not add up to a sensible figure yet. A few more complete days will settle it.'
        : 'Once you have ' +
          cgList(
            [
              m.need.days ? m.need.days + ' more logged day' + (m.need.days === 1 ? '' : 's') : '',
              m.need.weighs ? m.need.weighs + ' more weigh-in' + (m.need.weighs === 1 ? '' : 's') : '',
              m.need.span && !m.need.weighs ? 'weigh-ins across ' + r0(m.need.span) + ' more days' : '',
            ].filter(Boolean),
          ) +
          ', Ember works out what holds your weight level from what you ate and how your weight moved.'
    }</p></section>`;
  const gap = P.t.k - m.tdee,
    rate = Math.round(((Math.abs(gap) * 7) / 7700) * 10) / 10;
  return `<section class="card stack" id="myMaint"><div class="between"><h2>What you burn</h2>${srcBadge('AI')}</div><div class="row" style="align-items:baseline;gap:8px"><span class="num" style="font-size:34px;line-height:1">${fmt(m.tdee)}</span><span class="muted small">kcal a day would hold your weight level</span></div>
    <p class="small">Over the last ${m.days} logged days you ate about ${fmt(m.avg)} kcal a day, and your trend weight moved the way it did.${Math.abs(gap) >= 50 ? ` Your target of ${fmt(P.t.k)} is ${fmt(Math.abs(gap))} ${gap < 0 ? 'under' : 'over'} that, which works out at about ${rate} kg a week ${gap < 0 ? 'down' : 'up'}.` : ' Your target is about level with it.'}</p>
    <p class="tiny muted">Worked out from what you logged and weighed, not measured, and only as good as the logging. Nothing changes by itself.</p><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-act="pview" data-v="weight">How it is worked out</button><button class="btn sm ghost" data-act="openTargets">Look at my targets</button></div></section>`;
}

/* ---------- goals of your own ---------- */
function myGoalsCard(D) {
  const gs = P.goals || [],
    last = D.wts[D.wts.length - 1];
  return `<section class="card stack" id="myGoals"><div class="between"><h2>Goals</h2><button class="link" data-act="myGoal">Add</button></div>${
    gs.length
      ? gs
          .map(g => {
            const span = g.kg != null && g.from != null ? g.from - g.kg : 0,
              pct = span && last ? clamp(Math.round(((g.from - last.kg) / span) * 100), 0, 100) : null;
            return `<div class="goal ${g.done ? 'done' : ''}"><button class="tick sm" data-act="myGoalDone" data-id="${g.id}" aria-pressed="${!!g.done}" aria-label="Reached">${ic('check')}</button><span class="grow" style="min-width:0"><b>${esc(g.t)}</b><small class="muted">${[g.done ? 'Reached ' + niceDate(g.done).toLowerCase() : '', !g.done && g.by ? 'By ' + shortDate(g.by) : '', pct != null && !g.done ? pct + '% of the way, now ' + last.kg + ' kg' : ''].filter(Boolean).join(' · ') || 'Set ' + niceDate(g.at).toLowerCase()}</small>${pct != null && !g.done ? `<span class="bar good" style="margin-top:6px;display:block"><i style="width:${pct}%"></i></span>` : ''}</span><button class="icon-btn" data-act="myGoalDel" data-id="${g.id}" aria-label="Remove this goal">${ic('x')}</button></div>`;
          })
          .join('')
      : `<p class="small muted">What you are working towards, with a date if there is one. A goal with a target weight shows how far along you are.</p>`
  }</section>`;
}
A.myGoal = () => {
  openSheet(
    `${sh('A goal')}<div class="sheet-b"><label class="f">The goal<input class="inp" id="mgT" maxlength="80" placeholder="Reach 72 kg, or run 5 km without stopping" autocomplete="off"></label><div class="grid2"><label class="f">Target weight in kg, optional<input class="inp" id="mgK" inputmode="decimal"></label><label class="f">By, optional<input class="inp" type="date" id="mgD" min="${today()}"></label></div></div><div class="sheet-f"><button class="btn" data-act="myGoalSave">Add goal</button></div>`,
  );
  $('#mgT').focus();
};
A.myGoalSave = () => {
  const t = ($('#mgT').value || '').trim().slice(0, 80),
    kg = r1(num($('#mgK').value)),
    last = P.wts[P.wts.length - 1];
  if (!t) return toast('Say what the goal is.');
  P.goals = (P.goals || [])
    .concat([
      {
        id: newId(),
        t,
        ...(kg >= 25 && kg <= 400 ? { kg, from: last ? last.kg : null } : {}),
        by: $('#mgD').value || '',
        at: today(),
      },
    ])
    .slice(-8);
  saveProfile();
  closeSheet();
  render();
};
A.myGoalDone = ({ id }) => {
  const g = (P.goals || []).find(x => x.id === id);
  if (!g) return;
  g.done = g.done ? '' : today();
  saveProfile();
  render();
  if (g.done) toast('Goal reached. Well done.', 'good');
};
A.myGoalDel = ({ id }) => {
  P.goals = (P.goals || []).filter(x => x.id !== id);
  saveProfile();
  render();
};

/* ---------- habits of your own: some tick themselves ---------- */
const myHabits = () => (mineOn() ? P.habits || [] : []);
function myHabitsCard() {
  const hs = myHabits();
  if (!hs.length || S.date > today()) return '';
  const d = day(),
    done = d.hb || {},
    wk = Array.from({ length: 7 }, (x, i) => S.days[addDays(ckWeek(), i)]).filter(Boolean);
  return `<section class="card stack" id="myHabits"><div class="between"><h2>Habits</h2><button class="link" data-act="myHabitsEdit">Change</button></div>${hs
    .map(h => {
      const n = wk.filter(x => habitDone(h, x)).length,
        on = habitDone(h, d);
      return `<button class="chk" data-act="myHabitTick" data-id="${h.id}" aria-pressed="${on ? 'true' : 'false'}"><span class="tb">${on && h.auto && !done[h.id] ? ic('check') : ''}</span><span>${esc(h.n)}<small class="muted" style="display:block;font-weight:400">${h.auto ? 'Ticks itself · ' : ''}${n} day${n === 1 ? '' : 's'} this week</small></span></button>`;
    })
    .join('')}</section>`;
}
A.myHabitTick = async ({ id }) => {
  const d = await loadDay(S.date),
    h = myHabits().find(x => x.id === id);
  if (!h) return;
  if (h.auto && !(d.hb || {})[id])
    return toast(habitDone(h, d) ? 'Done already: this one ticks itself.' : 'This one ticks itself when you do it.');
  d.hb = { ...(d.hb || {}) };
  if (d.hb[id]) delete d.hb[id];
  else d.hb[id] = 1;
  commitDay(d);
  render();
};
A.myHabitsEdit = () =>
  openSheet(
    `${sh('Your habits')}<div class="sheet-b"><label class="f">One habit on each line<textarea class="inp" id="mhT" rows="6" maxlength="800" placeholder="Walk after dinner">${esc((P.habits || []).map(h => h.n).join('\n'))}</textarea></label><div><div class="tiny muted" style="margin-bottom:6px">These tick themselves from what Ember already records. Tap to add one, and change the number if you like.</div><div class="chips">${HABIT_AUTO.map(h => `<button class="chip-b" data-act="myHabitAdd">${h[2]}</button>`).join('')}</div></div><p class="tiny muted">Small things to tick off each day, shown on Today. Leave it empty to have none.</p></div><div class="sheet-f"><button class="btn" data-act="myHabitsSave">Save</button></div>`,
    true,
  );
A.myHabitAdd = (_, el) => {
  const box = $('#mhT');
  box.value = (box.value.trim() ? box.value.replace(/\s*$/, '\n') : '') + el.textContent;
};
A.myHabitsSave = () => {
  P.habits = ($('#mhT').value || '')
    .split('\n')
    .map(l => l.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 8)
    .map(n => ({ id: 'm' + hashStr(n), n, ...habitKind(n) }));
  saveProfile();
  closeSheet();
  render();
  toast(P.habits.length ? 'Saved. They are on Today.' : 'Removed.');
};

/* ---------- how you feel, a line over the weeks ---------- */
function myPulseCard(D) {
  const on = !!P.pulseSelf,
    days = Array.from({ length: 28 }, (_, i) => addDays(today(), i - 27)),
    any = days.some(k => (D.hist[k] || {}).pm);
  return `<section class="card stack" id="myPulse"><div class="between"><h2>How you feel</h2><button class="link" data-act="myPulseFlip">${on ? 'Stop asking me' : 'Ask me each day'}</button></div>${
    any
      ? PULSE.map(([k, l]) => {
          const vs = days.map(d => (D.hist[d] || {})['p' + k] || 0),
            got = vs.filter(Boolean);
          return `<div><div class="between small"><span>${l}</span><b class="tn">${got.length ? (got.reduce((a, b) => a + b, 0) / got.length).toFixed(1) : 'n/a'}</b></div><div class="pbars">${vs.map(v => `<i style="height:${v ? v * 20 : 4}%" class="${v ? '' : 'none'}"></i>`).join('')}</div></div>`;
        }).join('') + `<p class="tiny muted">The last four weeks, a bar a day, out of 5.</p>`
      : `<p class="small muted">${on ? 'You are asked on Today. Your answers show here from tomorrow.' : 'Three taps a day for mood, energy and hunger, and a line over the weeks to set beside your food and training.'}</p>`
  }</section>`;
}
A.myPulseFlip = () => {
  P.pulseSelf = !P.pulseSelf;
  saveProfile();
  render();
  toast(P.pulseSelf ? 'You are asked each day on Today.' : 'Stopped.');
};

/* ---------- different calories on the days you train ---------- */
A.myTrainKcal = () =>
  openSheet(
    `${sh('Calories on training days')}<div class="sheet-b"><p class="small">Your target is ${fmt(P.t.k)} kcal a day. If you want more on the days you train, set it here: Ember uses it on a day with a session planned in your calendar, or one you have trained.</p><label class="f">Calories on training days<input class="inp" id="mtK" inputmode="numeric" value="${P.t.kT || ''}" placeholder="Leave empty to use ${fmt(P.t.k)} every day"></label></div><div class="sheet-f"><button class="btn" data-act="myTrainKcalSave">Save</button></div>`,
  );
A.myTrainKcalSave = () => {
  const raw = ($('#mtK').value || '').trim(),
    k = r0(num(raw));
  if (raw && !(k >= Math.max(1000, kcalFloor(P.sex)) && k <= 6000))
    return toast('Set it between ' + fmt(Math.max(1000, kcalFloor(P.sex))) + ' and 6,000, or leave it empty.');
  if (raw) P.t.kT = k;
  else delete P.t.kT;
  saveProfile();
  closeSheet();
  render();
  toast(raw ? 'Saved. It is used on the days you train.' : 'Removed: the same target every day.');
};

/* ---------- a report of your own, to keep or share ---------- */
let MYR = 8;
A.myReport = ({ n } = {}) => {
  if (n) {
    MYR = +n;
    closeSheet();
  }
  const r = reportFigures(meClient(), MYR);
  openSheet(
    `${sh('Your ' + MYR + ' weeks')}<div class="sheet-b">${segHtml(
      'myRp',
      [
        [4, '4 weeks'],
        [8, '8 weeks'],
        [12, '12 weeks'],
      ],
      MYR,
    )}
    ${r.weeks ? `<div class="card" style="padding:6px 14px"><div class="tiny muted" style="padding-top:6px">${wkDate(r.from)} to ${wkDate(r.to)}</div>${ckFigureRows(r.figs)}</div>` : `<p class="empty">There are no finished weeks to report on yet. Come back after your first full week.</p>`}
    <p class="tiny muted">Your own figures over the weeks that have finished. Nothing is sent anywhere unless you share it.</p></div>${r.weeks ? `<div class="sheet-f"><button class="btn" data-act="myReportShare">${ic('send')} Share as a picture</button></div>` : ''}`,
    true,
  );
  SEG.myRp = v => A.myReport({ n: v });
};
A.myReportShare = () => {
  const r = reportFigures(meClient(), MYR);
  if (!r.weeks) return;
  const wt = r.figs.find(f => f[0] === 'Weight'),
    rest = r.figs.filter(f => f[0] !== 'Weight').slice(0, 4);
  shareCard(
    {
      big: r.weeks + ' weeks',
      label: wt ? wt[1] : 'of showing up',
      lines: rest.map(f => f[0] + ': ' + f[1]),
      foot: longDate(r.from) + ' to ' + longDate(r.to),
    },
    'ember-' + r.weeks + '-weeks',
  );
};

/* ---------- one thing worth knowing today, on Today ---------- */
function myInsights() {
  const out = [],
    { c, D } = mineData(),
    ready = cvReady(c, D)[0];
  if (ready)
    out.push(
      `${ready.n} looks ready to go up: ${ready.w} kg for ${ready.reps.join(', ')} last time. Try ${ready.next} kg.`,
    );
  const hist = Object.entries(P.hist).filter(([k, h]) => h.n > 0 && !h.im && k >= addDays(today(), -56) && k < today()),
    avg = xs => (xs.length >= 3 ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length / 10) * 10 : null),
    wkd = avg(hist.filter(([k]) => wdOf(k) < 5).map(([, h]) => h.k)),
    wke = avg(hist.filter(([k]) => wdOf(k) >= 5).map(([, h]) => h.k));
  if (wkd && wke && Math.abs(wke - wkd) >= 250)
    out.push(`Your weekends run about ${fmt(Math.abs(wke - wkd))} kcal ${wke > wkd ? 'over' : 'under'} your weekdays.`);
  const last7 = Array.from({ length: 7 }, (_, i) => P.hist[addDays(today(), -1 - i)]).filter(h => h && h.n > 0);
  if (last7.length >= 4 && P.t.p) {
    const hit = last7.filter(h => h.p >= P.t.p).length;
    out.push(`You hit your protein target on ${hit} of the last ${last7.length} days you logged.`);
  }
  const m = measuredTdee();
  if (m.ok) out.push(`From your last ${m.days} logged days, about ${fmt(m.tdee)} kcal a day holds your weight level.`);
  return out;
}
function insightStrip() {
  if (!mineOn() || S.date !== today()) return '';
  const all = myInsights();
  if (!all.length) return '';
  const pick = all[Math.floor(pdate(today()).getTime() / 864e5) % all.length];
  return `<button class="pstrip" data-act="myInsightsOpen" id="insightStrip">${ic('chart')}<span class="grow" style="min-width:0"><b>Worth knowing</b><small style="white-space:normal">${esc(pick)}</small></span>${ic('chev-r')}</button>`;
}
A.myInsightsOpen = () => {
  S.pv = 'ins';
  A.tab({ tab: 'progress' });
};

/* ---------- the Insights view, under Progress ---------- */
function viewInsights() {
  mineLoad();
  const { c, D } = mineData();
  return `${cvWeekTiles(c, D)}
    <div class="two"><button class="act" data-act="myReport">${ic('chart')}<span>Your report<small>4, 8 or 12 weeks, to keep or share</small></span></button><button class="act" data-act="myHabitsEdit">${ic('check')}<span>Habits<small>${(P.habits || []).length ? (P.habits || []).length + ' on Today' : 'Some tick themselves'}</small></span></button></div>
    ${myGoalsCard(D)}${myMaintCard()}${cvWeeks(c, D)}${cvPatterns(c, D)}${cvGrid(c, D)}${cvTrainReview(c, D)}${cvRecovery(c, D)}${myPulseCard(D)}
    <section class="card stack"><div class="between"><h2>Training days</h2><button class="link" data-act="myTrainKcal">${P.t.kT ? 'Change' : 'Set'}</button></div><p class="small muted">${P.t.kT ? fmt(P.t.kT) + ' kcal on the days you train, ' + fmt(P.t.k) + ' on the others.' : 'Eat more on the days you train: set a different calorie target for them.'}</p></section>
    <p class="tiny muted">All of this is worked out on your device from your own diary. A figure marked Estimate is worked out, not measured.</p>`;
}

/* ================= on a computer: a side bar, columns and a search (body.mew) =================
   The everyday app in a browser on a wide screen. The same screens and the same cards at the width they were
   drawn for, laid out in columns, with the sections down the side. Never inside the phone app, and not for
   the device-only tests, which keep the phone layout at any width. */
const meDesk = () => guided() && !isCoach() && !isGym() && !isNative() && !DEMO && matchMedia(CO_WIDE).matches;
matchMedia(CO_WIDE).addEventListener('change', () => {
  if (S.ready && !isCoach()) render();
});
function meSidebar() {
  const item = (tab, icon, label, on) =>
      `<button class="sb-i" data-act="tab" data-tab="${tab}" ${on === undefined ? (S.tab === tab ? 'aria-current="page"' : '') : on ? 'aria-current="page"' : ''}>${ic(icon)}<span>${label}</span></button>`,
    tool = (act, icon, label, n) =>
      `<button class="sb-i" data-act="${act}">${ic(icon)}<span>${label}</span>${n ? `<b class="sb-n hot">${n}</b>` : ''}</button>`,
    ins = S.tab === 'progress' && S.pv === 'ins';
  return `<button class="btn ember sb-log" data-act="add">${ic('plus')} Log food</button>
    <button class="sb-find" data-act="cmdk">${ic('search')}<span>Search or jump to</span><kbd>Ctrl K</kbd></button>
    <div class="sb-g">Your diary</div>
    ${item('today', 'home', 'Today')}
    ${item('train', 'dumbbell', 'Train')}
    ${item('progress', 'chart', 'Progress', S.tab === 'progress' && !ins)}
    <button class="sb-i" data-act="myInsightsOpen" ${ins ? 'aria-current="page"' : ''}>${ic('spark')}<span>Insights</span></button>
    ${item('quests', 'trophy', 'Quests')}
    <div class="sb-g">Tools</div>
    ${tool('cal', 'cal', 'Calendar')}
    ${tool('addWeight', 'scale', 'Weigh in')}
    ${AI.sample ? tool('voice', 'mic', 'Talk to Ember AI') : ''}
    ${coached() ? tool('coachSpace', 'users', esc(CG.coach.coach_name || 'Your coach'), myUnread()) : ''}
    <div class="sb-g">You</div>
    ${item('you', 'user', 'Settings')}`;
}
/* the search for an everyday user: foods to log, places to go, things to do */
const ME_GO = [
  ['today', 'Today', 'home'],
  ['train', 'Train', 'dumbbell'],
  ['progress', 'Progress', 'chart'],
  ['quests', 'Quests', 'trophy'],
  ['you', 'Settings and connections', 'user'],
];
const ME_DO = [
  ['add', 'Log food', 'plus'],
  ['addWeight', 'Weigh in', 'scale'],
  ['myInsightsOpen', 'Insights', 'spark'],
  ['cal', 'Calendar', 'cal'],
  ['myReport', 'Your report', 'chart'],
  ['myGoal', 'Add a goal', 'target'],
  ['myHabitsEdit', 'Your habits', 'check'],
  ['openTargets', 'Your targets', 'target'],
  ['myTrainKcal', 'Calories on training days', 'dumbbell'],
  ['openConnections', 'Connections', 'link'],
];
function ckFindMe(q) {
  const s = q.trim().toLowerCase(),
    out = [];
  if (s.length > 1) {
    const r = searchAll(q.trim(), 5),
      seen = new Set();
    for (const x of [...r.mine, ...r.gen, ...r.br]) {
      const n = x.food.n + (x.food.b ? ', ' + x.food.b : '');
      if (seen.has(n) || seen.size >= 5) continue;
      seen.add(n);
      out.push({ icon: 'fork', t: n, s: 'Log', act: 'addFind', d: { q: x.food.n } });
    }
    out.push({
      icon: 'search',
      t: 'Search foods for "' + q.trim().slice(0, 40) + '"',
      s: 'Log',
      act: 'addFind',
      d: { q: q.trim() },
    });
  }
  for (const [tab, l, icon] of ME_GO)
    if (!s || l.toLowerCase().includes(s)) out.push({ icon, t: l, s: 'Go to', act: 'tab', d: { tab } });
  for (const [act, l, icon] of ME_DO)
    if ((!s || l.toLowerCase().includes(s)) && A[act]) out.push({ icon, t: l, s: 'Do', act, d: {} });
  return out.slice(0, 16);
}
A.addFind = ({ q }) => {
  openAdd({ q });
  const box = $('#q');
  if (box) I.q(box);
};
