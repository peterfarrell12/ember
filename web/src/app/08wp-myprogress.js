/* ================= A person's own progress: Your progress on Overview, and the Progress page =================
   Owner's approval, 10 December 2026, of "Client Progress rebuild plan"
   (https://claude.ai/artifact/YRs1Vt7baweHibxV6hVR2D), after he found the section "poor" and asked for the
   page and its menu to be improved too. The rules are in myprogress.js, the styles in web/src/progress.css.

   Overview's Your progress (fvProgress): the goal card (kg to go, start, trend and goal on one track, twelve
   weeks of trend, the date at the current pace marked Estimate), this week in four rings, tiles drawn only with
   a figure behind them (strength, steps, sleep, photos first beside latest), up to two wins made by rules, the
   coach's roadmap where there is one, and one way into the page.

   The Progress page (prPage, with an account): it opens on a summary, one period for it, and a door for each
   section showing its headline figure. A section opens as a page whose name is a switcher; on a computer the
   sections are a list beside the open one. The keys of S.pv did not change, so every older way in still lands.

   Everything is worked out on the device from what Ember already keeps; nothing new is stored, sent to a coach
   or sent to Ember AI. WHOOP's figures are shown to the person as everywhere else; Strava is in no figure. */

/* ---------- the weight trend, and where it stands against a goal ---------- */
function prWeight(tk) {
  const ts = trendSeries();
  if (!ts.length) return null;
  const last = ts[ts.length - 1],
    pace = weeklyPace(ts),
    goal = goalPlan({ now: last.t, start: P.startKg || ts[0].kg, goal: P.goalKg || 0, pace, today: tk }),
    was = trendAt(ts, addDays(tk, -28)),
    d28 = was == null ? null : r1(last.t - was);
  return { ts, last, pace, goal, d28 };
}
const prSign = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1);
const prShort = k => {
  const d = pdate(k);
  return d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3);
};
/* the trend as a line inside the green card, the goal dashed where it is in view */
function prLine(vals, goal, W = 300, H = 64) {
  if (vals.length < 2) return '';
  const g =
      goal && Math.abs(goal - vals[vals.length - 1]) < Math.max(2, (Math.max(...vals) - Math.min(...vals)) * 2)
        ? goal
        : null,
    all = g ? vals.concat(g) : vals,
    lo = Math.min(...all),
    hi = Math.max(...all),
    sp = hi - lo || 1,
    X = i => (i / (vals.length - 1)) * (W - 8) + 4,
    Y = v => 6 + (H - 12) * (1 - (v - lo) / sp),
    pts = vals.map((v, i) => X(i).toFixed(1) + ',' + Y(v).toFixed(1));
  const end = pts[pts.length - 1].split(',');
  return `<svg class="pr-ln" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${g ? `<line x1="0" x2="${W}" y1="${Y(g).toFixed(1)}" y2="${Y(g).toFixed(1)}" class="pr-lg" vector-effect="non-scaling-stroke"/>` : ''}<polyline points="${pts.join(' ')}" vector-effect="non-scaling-stroke"/><circle cx="${end[0]}" cy="${end[1]}" r="3.5"/></svg>`;
}

/* the green card: a goal and how far along, or the trend where there is no goal. `page` is the summary's own */
function prGoalCard(tk, page) {
  const w = prWeight(tk);
  if (!w) return '';
  const { ts, last, pace, goal, d28 } = w,
    since = addDays(tk, -83),
    line = prLine(
      ts.filter(x => x.d >= since).map(x => x.t),
      goal ? P.goalKg : null,
    ),
    wk = sevenDay(P.wts, tk),
    paceTxt = pace != null && Math.abs(pace) >= 0.05 ? ', about ' + r1(Math.abs(pace)) + ' kg a week' : '',
    moved =
      d28 != null && Math.abs(d28) >= 0.1
        ? `${r1(Math.abs(d28))} kg ${d28 < 0 ? 'down' : 'up'} in 4 weeks${paceTxt}.`
        : d28 != null
          ? 'Steady over the last 4 weeks.'
          : '',
    week = wk
      ? wk.n > 1
        ? ` This week averaged ${wk.avg} kg, low ${wk.lo}, high ${wk.hi}.`
        : ` One weigh-in this week, ${wk.last.kg} kg.`
      : '',
    open = `<button class="pr-hit" data-act="fvProg" data-v="weight" aria-label="Weight and goal. Open Body"></button>`;
  if (!goal)
    return `<section class="pr-hero" id="prGoal" ${page ? '' : 'data-tour="today.progress"'}>${open}
      <div class="pr-hr"><div><div class="pr-k">Weight, trend</div><div class="pr-big num">${r1(last.t)}<small> kg</small></div></div><button class="pr-set" data-act="setGoal">${ic('flag')}Set a goal</button></div>
      ${line}<p class="pr-fc">${esc((moved + week).trim() || 'Weigh in a few more times and your trend shows here.')}</p></section>`;
  const start = r1(P.startKg || ts[0].kg),
    pct = clamp(goal.pct, 0, 100),
    eta = goal.eta
      ? `<span class="pr-est" title="Worked out from your pace over the last four weeks">Estimate · ${esc(prShort(goal.eta))}</span>`
      : '',
    fc = goal.reached
      ? 'Your trend weight is at your goal.'
      : goal.away
        ? 'Your trend is moving away from the goal at the moment, so there is no date for it.'
        : goal.eta
          ? `At this pace you reach ${P.goalKg} kg around ${prDate(goal.eta, tk)}.`
          : '';
  return `<section class="pr-hero" id="prGoal" ${page ? '' : 'data-tour="today.progress"'}>${open}
    <div class="pr-hr"><div><div class="pr-k">Goal ${P.goalKg} kg</div><div class="pr-big num">${goal.reached ? 'Reached' : `${goal.toGo}<small> kg to go</small>`}</div></div>${eta}</div>
    <div class="pr-track" role="img" aria-label="${goal.done} of ${goal.total} kg, ${pct}% of the way"><u style="width:${pct}%"></u><s style="left:${pct}%"></s></div>
    <div class="pr-tl"><span>Start <b class="tn">${start}</b></span><span>Trend now <b class="tn">${r1(last.t)}</b></span><span>Goal <b class="tn">${P.goalKg}</b></span></div>
    ${line}<p class="pr-fc">${esc([moved + week, fc].join(' ').replace(/\s+/g, ' ').trim())}</p></section>`;
}

/* ---------- this week in four rings ---------- */
function prWeek(tk) {
  const ws = weekStart(tk),
    p = activeProg(),
    hs = allHabits(),
    d = S.days[tk] || day();
  return weekCounts({
    today: tk,
    week: ws,
    hist: P.hist,
    todayLogged: !!(d.e && d.e.length),
    budget: h => P.t.k + (P.exAdd && h ? h.ex || 0 : 0),
    sessions: TR.sess.filter(s => s.d >= ws && s.d <= tk && s.kind === 'train').length,
    planned: p ? p.days.length : 0,
    habits: hs.length ? dayRings(hs, P.hbd || {}, ws, tk, P.hbz || []).filter(r => !r.fut) : [],
  });
}
function prRing(v, of, tone) {
  const r = 16,
    C = 2 * Math.PI * r,
    a = of ? Math.min(1, v / of) : v ? 1 : 0;
  return `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="${r}" class="pr-rb"/><circle cx="20" cy="20" r="${r}" class="pr-rf ${tone}" stroke-dasharray="${(a * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 20 20)"/></svg>`;
}
function prRings(tk, wk) {
  const one = (x, tone, label, v, say) =>
    x
      ? `<button class="pr-r" data-act="fvProg" data-v="${v}" aria-label="${esc(say)}">${prRing(x.v, x.of, tone)}<b class="tn">${x.of ? x.v + ' of ' + x.of : x.v}</b><span>${label}</span></button>`
      : '';
  const rs = [
    one(wk.logged, 'em', 'days logged', 'food', `${wk.logged && wk.logged.v} of ${wk.days} days logged this week`),
    // one part-logged day is not a verdict: nothing hit yet is said only once there are three days behind it
    one(
      wk.target && (wk.target.v || wk.target.of > 2) ? wk.target : null,
      'gd',
      'on target',
      'food',
      `${wk.target && wk.target.v} of ${wk.target && wk.target.of} finished days on your calorie target`,
    ),
    one(
      wk.sessions,
      'pr',
      wk.sessions && wk.sessions.of ? 'sessions' : wk.sessions && wk.sessions.v === 1 ? 'session' : 'sessions',
      'train',
      `${wk.sessions && wk.sessions.v} training sessions this week`,
    ),
    one(
      wk.habits,
      'gl',
      'habits',
      'hab',
      `${wk.habits && wk.habits.v} of ${wk.habits && wk.habits.of} habits done this week`,
    ),
  ].filter(Boolean);
  if (!rs.length) return '';
  return `<div class="pr-wk n${rs.length}" id="prWeek"><div class="pr-wh">This week</div>${rs.join('')}</div>`;
}

/* ---------- the tiles ---------- */
let fvPhotosAsked = false;
function prTiles(tk) {
  const keys = Array.from({ length: 7 }, (_, i) => addDays(tk, i - 6)),
    hs = keys.map(k => P.hist[k] || {}),
    avg = a => {
      const v = a.filter(x => x > 0);
      return v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0;
    },
    out = [];
  // strength: the best estimated one-rep best of the main lifts over four weeks, marked Estimate
  const c = meClient(),
    D = cvData(c),
    top = pgLifts(pgData(c, D).lifts, addDays(tk, -27))[0];
  if (top)
    out.push(
      `<button class="pr-t" data-act="fvProg" data-v="train" id="fvStrength"><span class="pr-tk">${ic('dumbbell')}Strength</span><b class="num">${r0(top.sp.b.v)} kg</b><small>${esc(top.n)}, best estimate${top.sp.d ? ` <span class="${top.sp.d > 0 ? 'pr-up' : ''}">${top.sp.d > 0 ? '+' : '−'}${Math.abs(r0(top.sp.d))} kg</span> in 4 weeks` : ''}</small>${srcBadge('AI')}</button>`,
    );
  const steps = hs.map(h => +h.st || 0),
    sg = fvStepGoal();
  if (steps.some(Boolean))
    out.push(
      `<button class="pr-t" data-act="fvProg" data-v="move" id="fvSteps"><span class="pr-tk">${ic('pulse')}Steps</span><b class="num">${fmt(r0(avg(steps)))}</b><small>a day, last 7 days</small>${fvBars(steps, sg ? sg.v : 0)}</button>`,
    );
  const sleep = hs.map(h => +h.sl || 0);
  if (sleep.some(Boolean)) {
    // where the latest night came from is said: WHOOP, typed in, or the phone's health store
    const lk = keys.filter(k => +(P.hist[k] || {}).sl > 0).slice(-1)[0] || tk,
      lh = P.hist[lk] || {},
      from = lh.ws
        ? 'WHOOP'
        : Array.isArray(lh.ty) && lh.ty.includes('sl')
          ? 'Typed by you'
          : hkOn()
            ? hkName()
            : 'Wearable';
    out.push(
      `<button class="pr-t" data-act="body" data-date="${lk}" id="fvSleep" aria-label="Sleep, ${sleepTxt(avg(sleep))} a night over the last 7 days. ${from}. Open the night in detail"><span class="pr-tk">${ic('moon')}Sleep</span><b class="num">${sleepTxt(avg(sleep))}m</b><small>a night, last 7 days · ${esc(from)}</small>${fvLine(sleep) || fvBars(sleep, 0)}</button>`,
    );
  }
  // photos: the first beside the latest, each with the weight nearest that day. Not before the link with a coach
  // has been read: loadPhotos asks the server which photos are shared, and with no coach known yet it would mark
  // every photo as not shared
  if (!PHO.list && !fvPhotosAsked && (!coachingOn() || CG.at)) {
    fvPhotosAsked = true;
    loadPhotos().then(() => {
      if (PHO.list && PHO.list.length && S.tab === 'today' && !isCoach() && !sheets.length) render();
    });
  }
  const ph = PHO.list || [];
  if (ph.length) {
    const two = ph.length > 1 ? [ph[ph.length - 1], ph[0]] : [ph[0]],
      kgOn = k => {
        const w =
          P.wts.filter(x => x.d <= k && x.d >= addDays(k, -3)).pop() ||
          P.wts.find(x => x.d > k && x.d <= addDays(k, 3));
        return w ? ' · ' + w.kg : '';
      };
    out.push(
      `<section class="pr-t pr-ph" id="fvPhotos"><div class="pr-tk">${ic('camera')}Photos<span class="grow"></span><button class="link" data-act="photos">${ph.length > 1 ? 'Compare' : 'Open'}</button></div><div class="pr-phs n${two.length}">${two
        .map(
          p =>
            `<button data-act="photos" aria-label="Progress photo, ${niceDate(p.d)}">${photoUrl(p) ? `<img src="${esc(photoUrl(p))}" alt="">` : '<i></i>'}<small class="tn">${esc(prShort(p.d))}${kgOn(p.d)}</small></button>`,
        )
        .join('')}</div></section>`,
    );
  }
  return out;
}

/* ---------- wins, made by rules ---------- */
function prWinsHtml(tk, wk) {
  const w = prWeight(tk),
    c = meClient(),
    D = cvData(c),
    records = pgLifts(pgData(c, D).lifts, addDays(tk, -6)).flatMap(l =>
      l.prs.map(r => ({ n: l.n, d: r.d, w: r.w, r: r.r })),
    ),
    dir = P.goalKg && w ? (P.goalKg < (P.startKg || w.ts[0].kg) ? -1 : 1) : 0,
    wins = progressWins({
      today: tk,
      trend: w ? w.ts.map(x => ({ d: x.d, t: x.t })) : [],
      dir,
      start: P.startD || (w ? w.ts[0].d : ''),
      records,
      week: { logged: wk.logged, sessions: wk.sessions },
    });
  if (!wins.length) return '';
  return `<div class="pr-wins" id="prWins">${wins
    .map(
      x => `<div class="pr-win" data-k="${x.k}"><i>${ic('check')}</i><span><b>${esc(x.b)}</b> ${esc(x.t)}</span></div>`,
    )
    .join('')}</div>`;
}

/* the roadmap the coach laid out, the phase and week: a row under the tiles */
function prRoadmap(tk) {
  const phs =
    coached() && P.co && P.co.phases && P.co.phases.list && P.co.phases.list.length ? phaseDates(P.co.phases) : [];
  if (!phs.length) return '';
  const now = phs.find(p => tk >= p.from && tk <= p.to),
    wkN = now ? Math.floor((pdate(tk).getTime() - pdate(now.from).getTime()) / 6048e5) + 1 : 0,
    wks = now ? Math.max(1, Math.round((pdate(now.to).getTime() - pdate(now.from).getTime() + 864e5) / 6048e5)) : 0,
    f = P.ckForm;
  return `<button class="fv-card fv-rm" data-act="${A.roadmapMine ? 'roadmapMine' : 'coachSpace'}" id="fvRoadmap"><div class="fv-hd"><h2>${ic('flag')}Your roadmap</h2>${ic('chev-r')}</div><div class="fv-segs" aria-hidden="true">${phs.map(p => `<i class="${tk > p.to ? 'done' : p === now ? 'now' : ''}">${p === now ? `<u style="width:${clamp((wkN / wks) * 100, 8, 100)}%"></u>` : ''}</i>`).join('')}</div><div class="between small"><span>${now ? `<b>${esc(now.n)}</b> · week ${wkN} of ${wks}` : 'Between phases today'}</span>${f && f.qs && f.qs.length ? `<span class="muted">Check-in ${WD[f.wd || 0]}</span>` : ''}</div></button>`;
}

/* Overview's Your progress: one section, the goal card beside the week and the tiles on a computer */
function fvProgress(tk) {
  const wk = prWeek(tk),
    hero = prGoalCard(tk, false),
    rings = prRings(tk, wk),
    tiles = prTiles(tk),
    wins = prWinsHtml(tk, wk),
    road = prRoadmap(tk),
    side = rings + (tiles.length ? `<div class="pr-ts n${tiles.length}">${tiles.join('')}</div>` : '');
  const empty = !hero && !rings && !tiles.length && !road;
  return `<section class="pr-ov" id="fvProgress"${hero ? '' : ' data-tour="today.progress"'}>
    <div class="pr-oh"><h2>Your progress</h2></div>
    ${empty ? `<p class="small muted pr-none">Log a day, weigh in or finish a session, and how you are getting on shows here.</p>` : `<div class="pr-g${hero && side ? ' pr-2' : ''}">${hero}${side ? `<div class="pr-side">${side}</div>` : ''}</div>`}
    ${wins}${road}
    <button class="pr-all" data-act="prAll" data-tab="progress">See all progress${ic('chev-r')}</button></section>`;
}
A.prAll = () => {
  S.pv = 'sum';
  A.tab({ tab: 'progress' });
};

/* ================= the Progress page ================= */
const prSecs = () => PR_SECS.filter(([k]) => (k !== 'cyc' || cyOn()) && (k !== 'mck' || mckOn()));
const prSecName = v => (PR_SECS.find(s => s[0] === v) || [])[1] || 'Progress';
/* the section open: the summary unless one was chosen; Cycle only while it is switched on */
function prCur() {
  const v = S.pv || 'sum';
  return v === 'sum' || prSecs().some(s => s[0] === v) ? v : 'sum';
}

/* each section's headline over the period at the top of the summary: a figure, a line and a small chart, or
   only what the section holds when there is nothing to count yet */
function prDoorFig(v, from, tk) {
  const lo = from > addDays(tk, -364) ? from : addDays(tk, -364),
    span = pgPerLabel(meClient());
  if (v === 'weight') {
    const ts = trendSeries(),
      sp = pgSpan(
        ts.map(x => ({ d: x.d, v: x.t })),
        from,
      );
    if (!sp) return null;
    return {
      v: r1(sp.b.v) + ' kg',
      s: sp.d != null ? prSign(sp.d) + ' kg ' + span : 'One weigh-in ' + span,
      ch: fvLine(sp.pts.map(x => x.v)),
      f: r1(sp.b.v) + ' kg',
    };
  }
  if (v === 'train') {
    const ss = TR.sess.filter(s => s.kind === 'train' && s.d >= lo && s.d <= tk);
    let planned = 0;
    if (activeProg()) for (let k = lo; k <= tk; k = addDays(k, 1)) if (trainPlanned(k)) planned++;
    if (!ss.length && !planned) return null;
    const of = planned >= ss.length && planned ? ' of ' + planned : '';
    return {
      v: ss.length + of,
      s: (of ? 'sessions done ' : ss.length === 1 ? 'session ' : 'sessions ') + span,
      ch: fvBars(
        prByWeek(lo, tk, k => ss.filter(s => s.d === k).length),
        0,
      ),
      f: ss.length + of,
    };
  }
  if (v === 'food') {
    const ks = [];
    for (let k = lo; k <= tk; k = addDays(k, 1)) ks.push(k);
    const first = Object.keys(P.hist)
        .filter(k => (P.hist[k] || {}).n > 0)
        .sort()[0],
      inSpan = ks.filter(k => !first || k >= first),
      got = inSpan.filter(k => (P.hist[k] || {}).n > 0);
    if (!got.length) return null;
    return {
      v: got.length + ' of ' + inSpan.length,
      s: 'days logged ' + span,
      ch: fvBars(
        prByWeek(lo, tk, k => ((P.hist[k] || {}).n > 0 ? 1 : 0)),
        0,
      ),
      f: got.length + ' of ' + inSpan.length,
    };
  }
  if (v === 'move') {
    const ks = [];
    for (let k = lo; k <= tk; k = addDays(k, 1)) ks.push(k);
    const st = ks.map(k => +(P.hist[k] || {}).st || 0).filter(Boolean),
      sl = ks.map(k => +(P.hist[k] || {}).sl || 0).filter(Boolean);
    if (st.length)
      return {
        v: fmt(r0(st.reduce((a, b) => a + b, 0) / st.length)),
        s: 'steps a day ' + span,
        ch: fvLine(prByWeek(lo, tk, k => +(P.hist[k] || {}).st || 0)),
        f: fmt(r0(st.reduce((a, b) => a + b, 0) / st.length)),
      };
    if (sl.length)
      return {
        v: sleepTxt(sl.reduce((a, b) => a + b, 0) / sl.length) + 'm',
        s: 'asleep a night ' + span,
        ch: '',
        f: sleepTxt(sl.reduce((a, b) => a + b, 0) / sl.length) + 'm',
      };
    return null;
  }
  if (v === 'hab') {
    const hs = allHabits();
    if (!hs.length) return null;
    let d = 0,
      o = 0;
    const wks = [];
    for (let w = weekStart(lo); w <= tk; w = addDays(w, 7)) {
      const rs = dayRings(hs, P.hbd || {}, w, tk, P.hbz || []).filter(r => !r.fut && r.k >= lo),
        wd = rs.reduce((s, r) => s + r.d, 0),
        wo = rs.reduce((s, r) => s + r.o, 0);
      d += wd;
      o += wo;
      wks.push(wo ? wd / wo : 0);
    }
    if (!o) return null;
    return {
      v: r0((d / o) * 100) + '%',
      s: 'of habits done ' + span,
      ch: fvBars(wks.slice(-12), 0),
      f: r0((d / o) * 100) + '%',
    };
  }
  if (v === 'ins') {
    const m = measuredTdee();
    return m.ok
      ? { v: fmt(m.tdee), s: 'kcal a day you really burn, Estimate', ch: '', f: fmt(m.tdee) + ' kcal' }
      : null;
  }
  return null;
}
function prDoors(from, tk) {
  return `<div class="pr-doors" id="prDoors">${prSecs()
    .map(([v, n, what]) => {
      const f = v === 'cyc' || v === 'mck' ? null : prDoorFig(v, from, tk);
      return `<button class="pr-door${f ? '' : ' bare'}" data-act="pview" data-v="${v}"><span class="pr-dk"><b>${n}</b>${ic('chev-r')}</span>${f ? `<span class="pr-dv num">${esc(f.v)}</span><small>${esc(f.s)}</small>${f.ch || ''}` : `<small>${esc(what)}</small>`}</button>`;
    })
    .join('')}</div>`;
}
/* the period, then the goal and the week, then a door for each section */
function prSummary(tk) {
  const c = meClient(),
    D = cvData(c),
    from = pgFrom(c),
    wk = prWeek(tk);
  return `<div class="pr-sum" id="prSum">${pgPeriod(c, D)}${prGoalCard(tk, true)}${prRings(tk, wk)}${prWinsHtml(tk, wk)}${prDoors(from, tk)}</div>`;
}

/* a section's own content, the person's side of each view */
function prSection(v) {
  const c = meClient();
  if (v === 'weight') return viewBody();
  if (v === 'train') {
    const D = cvData(c),
      X = pgData(c, D),
      from = pgFrom(c),
      lifts = pgLifts(X.lifts, from).length;
    return `${lifts ? pgPeriod(c, D) : ''}${viewTraining()}${lifts ? pgStrength(c, D, X, from) : ''}`;
  }
  if (v === 'move') {
    const D = cvData(c),
      X = pgData(c, D),
      from = pgFrom(c),
      nt = pgNights(D, X, from),
      sleep = nt.sl.filter(x => x != null).length > 1 || nt.rh.filter(x => x != null).length > 1;
    return `${viewMove()}${sleep ? pgSleep(c, D, X, from) : ''}`;
  }
  if (v === 'hab') return viewHabits();
  if (v === 'ins') return viewInsights();
  if (v === 'cyc') return viewCycle();
  if (v === 'mck' && mckOn()) return viewMyCkProgress();
  return viewFood();
}

/* the header: on the summary a way back to Overview; in a section a way back to the summary, and its name opens
   the list of sections. On a computer the list is beside the page, so the name is only a name */
function prHead(v) {
  if (v === 'sum' || meDesk())
    return `<div class="nv-back pr-head" id="nvProgress"><button class="icon-btn solid" data-act="tab" data-tab="today" aria-label="Back">${ic('chev-l')}</button><h2>Progress</h2></div>`;
  return `<div class="nv-back pr-head" id="nvProgress"><button class="icon-btn solid" data-act="pview" data-v="sum" aria-label="Back to the summary">${ic('chev-l')}</button><button class="pr-swb" data-act="prSwitch" aria-haspopup="menu" aria-label="${esc(prSecName(v))}. Go to another part of Progress"><h2>${esc(prSecName(v))}</h2>${ic('chev-d')}</button></div>`;
}
A.prSwitch = (_, el, e) => {
  if (e) e.stopPropagation();
  const v = prCur();
  openMenu(el, [
    { act: 'pview', label: 'Summary', data: { v: 'sum' }, on: v === 'sum' },
    ...prSecs().map(([k, n]) => ({ act: 'pview', label: n, data: { v: k }, on: v === k })),
  ]);
};
/* on a computer: the sections as a list beside the open one, each with its headline figure */
function prRail(v, tk) {
  const c = meClient(),
    from = pgFrom(c);
  return `<nav class="pr-rail" id="prRail" aria-label="Progress">${[['sum', 'Summary']]
    .concat(prSecs().map(([k, n]) => [k, n]))
    .map(([k, n]) => {
      const f = k === 'sum' || k === 'cyc' || k === 'mck' ? null : prDoorFig(k, from, tk);
      return `<button data-act="pview" data-v="${k}" ${k === v ? 'aria-current="page"' : ''}><span>${n}</span>${f ? `<em class="tn">${esc(f.f)}</em>` : ''}</button>`;
    })
    .join('')}</nav>`;
}
function prPage() {
  const v = prCur(),
    tk = today(),
    body = v === 'sum' ? prSummary(tk) : `<div class="pr-sec" id="prSec" data-v="${v}">${prSection(v)}</div>`;
  if (meDesk()) return `${prHead(v)}<div class="pr-page">${prRail(v, tk)}<div class="pr-main">${body}</div></div>`;
  return `${prHead(v)}${body}`;
}
