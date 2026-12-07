/* ---------- widgets on the iPhone: what the app tells them, and what comes back ----------
   The rules and the bridge are in widgets.js; this file gathers what the app knows (wgInput), hands the
   summary over whenever the screen is redrawn (wgSync), collects what was tapped on a widget while the app
   was shut (wgDrain), and takes a tap on a widget to the right place (wgGo). In a browser, on Android and in
   the device-only tests none of it runs.

   Strava is never read here. WHOOP's figures are, for the person's own Recovery widget only: they stay on
   the phone, and go from the summary when WHOOP is disconnected because they go from the diary's lines. */
const wgHere = () => widgetsOn() && !DEMO && !LENS && S.ready && P && P.onboarded && guided();

/* one part of the summary failing must not take the rest with it */
const wgTry = (fn, or = null) => {
  try {
    return fn();
  } catch (e) {
    return or;
  }
};

/* the To do today list as a widget shows it: a habit can be ticked there, anything else opens Ember */
function wgTodo(k) {
  const hs = allHabits(),
    d = S.days[k] || newDay(k);
  // the row about a period is never on a widget: a lock screen is not private (08wl-cycle.js)
  const rows = todoRows(k)
    .filter(r => r.kind !== 'cycle')
    .map(r => {
      const h = r.kind === 'habit' && r.data ? hs.find(x => x.id === r.data.id) : null,
        canTick = h && !h.auto && r.act === 'hbTick',
        pr = h && h.k === 'amt' ? hbProgress(h, d) : null;
      return {
        id: h ? h.id : '',
        t: r.title,
        s: h && h.pkg ? h.pkg : '',
        done: !!r.done,
        k: canTick ? (pr ? 'amt' : 'tick') : 'open',
        ...(pr ? { v: pr.v, of: pr.of, step: h.step || 1, u: pr.u || '' } : {}),
      };
    });
  return { rows, all: rows.length, done: rows.filter(r => r.done).length };
}

/* planned, done or neither, for each day of this week */
function wgWeek() {
  const ws = weekStart(today());
  return Array.from({ length: 7 }, (_, i) => {
    const k = addDays(ws, i);
    if (TR.sess.some(s => s.d === k && s.kind === 'train')) return 2;
    return trainPlanned(k) ? 1 : 0;
  });
}

function wgDay(k, st) {
  const isT = k === today(),
    d = S.days[k] || newDay(k),
    t = totals(d),
    td = wgTry(() => wgTodo(k), { rows: [], all: 0, done: 0 }),
    it = wgTry(() => planFor(k).find(x => x.type === 'train'), null),
    dy = it && it.plan ? wgTry(() => sessionOn(k), null) : null;
  return {
    d: k,
    eaten: t.k,
    target: budget(d), // the figure Today shows: exercise raises it only where a coach has set that
    p: t.p,
    pT: P.t.p,
    c: t.c,
    cT: P.t.c,
    f: t.f,
    fT: P.t.f,
    water: d.w,
    waterT: P.t.w,
    logged: t.n > 0,
    streak: st.count,
    streakDone: st.todayDone,
    freezes: P.fr || 0,
    brk: !!breakOn(k),
    todo: td.rows,
    todoAll: td.all,
    todoDone: td.done,
    session:
      it && (it.plan || it.done)
        ? { name: it.t, time: it.tm || '', min: it.min || 0, n: dy ? dy.items.length : 0, done: !!it.done }
        : null,
    week: isT ? wgWeek() : [],
  };
}

/* the last night with anything from a watch or a band on it: today's line, else yesterday's */
function wgRec() {
  const tk = today(),
    k = [tk, addDays(tk, -1)].find(x => {
      const h = P.hist[x];
      return h && (h.rd != null || h.sl != null || h.hv != null || h.rh != null);
    });
  if (!k) return null;
  const h = P.hist[k],
    th = P.hist[tk] || {},
    back = Array.from({ length: 14 }, (_, i) => P.hist[addDays(tk, i - 13)] || {});
  return {
    d: k,
    score: h.rd,
    sleep: h.sl,
    need: h.sq,
    perf: h.sp,
    hrv: h.hv,
    rhr: h.rh,
    strain: h.sn,
    steps: th.st,
    stepGoal: stepGoal(),
    src: h.ws ? 'whoop' : hkOn() ? 'health' : '',
    scores: back.map(x => (x.rd == null ? null : x.rd)),
    sleeps: back.map(x => (x.sl == null ? null : x.sl)),
  };
}

/* the person's own place on a group's journey. Only their own distance: nobody else's marker goes to a widget. */
function wgJourney() {
  if (!grcOn()) return null;
  const tk = today(),
    g = grcList().find(x => x.state === 'joined' && cleanChallenge(x.challenge));
  if (!g) return null;
  const ch = cleanChallenge(g.challenge),
    mine = grMine(ch),
    v = (CG.grView || {})[g.id],
    me = v && v.map.find(p => p.me),
    km = me ? me.km : mine.km,
    nx = nextMark(ch, km, ch.finish),
    w = wayOf(dayKept(grKept(tk), ch.counts)),
    len = Math.round((pdate(challengeEnd(ch)) - pdate(ch.start)) / 864e5) + 1;
  wgJourneyId = g.id;
  return {
    name: ch.name,
    km,
    finish: ch.finish, // the person's own finish, also where a group travels together
    next: nx ? nx.name : '',
    nextKm: nx ? nx.km - km : 0,
    way: w ? w.label : '',
    streak: mine.streak,
    day: Math.max(1, Math.min(len, Math.round((pdate(tk) - pdate(ch.start)) / 864e5) + 1)),
    len,
    state: challengeState(ch, tk),
  };
}
let wgJourneyId = '';

/* the next meal on a coach's plan that is not logged yet: a plan to follow if it suits, as on Today */
let wgMealId = '';
function wgMeal() {
  if (!hasCoach() || isCoach()) return null;
  const tk = today(),
    it = mpCur(tk);
  if (!it) return null;
  const b = it.body,
    at = planDayAt(b, it.start, tk);
  if (at.state !== 'on' || !b.days[at.i].meals.length) return null;
  const sv = dayServings(b, b.days[at.i], P.t.k),
    es = (S.days[tk] || newDay(tk)).e,
    left = mpShown(it, at.i, tk).filter(r => !slotLogged(r.x, es)),
    order = Object.keys(MEALS),
    next = left.slice().sort((a, b2) => order.indexOf(a.y.m) - order.indexOf(b2.y.m))[0];
  if (!next) return null;
  wgMealId = it.id;
  return {
    plan: it.title,
    name: next.y.n,
    slot: MEALS[next.y.m] || '',
    kcal: (next.y.k || 0) * sv,
    p: (next.y.p || 0) * sv,
    left: left.length,
    est: sv !== 1,
  };
}

function wgCoach() {
  if (!coached() || isCoach()) return null;
  const due = wgTry(ckNextDue, null),
    call = (CG.slots || [])
      .filter(x => x.mine && Date.parse(x.starts_at) > Date.now())
      .map(x => Date.parse(x.starts_at))
      .sort((a, b) => a - b)[0],
    run = wgTry(() => pkgMine().find(r => pkgProgress(r, today()).started && !pkgProgress(r, today()).ended), null),
    p = run ? pkgProgress(run, today()) : null,
    step = run
      ? wgTry(
          () =>
            pkgOn([run], today(), today(), pkgTitleOf)
              .filter(pkgSeen)
              .find(x => !x.done),
          null,
        )
      : null;
  return {
    name: CG.coach.coach_name || '',
    unread: wgTry(myUnread, 0),
    ckDue: due ? due.date : '',
    call: call || 0,
    pkg: run ? { title: run.title, day: p.day + 1, len: p.len, step: step ? step.title || '' : '' } : null,
  };
}

/* the coach's desk: counts, who is waiting (first name and initial only, see shortName), today's calls */
function wgDesk() {
  const q = coQueue(),
    cs = clientList().filter(c => c.kind !== 'me' && !coArchived(c)),
    kind = id => String(id).split(':')[0],
    now = Date.now(),
    until = pdate(addDays(today(), 2)).getTime(),
    name = id => (cs.find(c => c.link === id) || {}).name || '';
  if (SL.list === null && Store.durable && coachingOn() && !SL.busy) slotsLoad();
  const st = cs.map(c => ({ c, s: wgTry(() => ckStatus(c), null) })).filter(x => x.s),
    set = st.filter(x => x.s.k !== 'off' && x.s.k !== 'none'),
    un = cs.map(c => ({ c, n: wgTry(() => unreadFrom(c), 0) })).filter(x => x.n > 0);
  const hab = { set: 0, run: 0, slip: 0, built: 0 };
  for (const c of cs)
    wgTry(() => {
      const hb = hbFor(c);
      for (const h of hb.set) {
        const s = hbState(h, hb.per[h.id]);
        if (s === 'done' || s === 'soon') continue;
        hab.set++;
        if (s === 'run') hab.run++;
        else if (s === 'slip') hab.slip++;
        else if (s === 'built') hab.built++;
      }
    });
  const week = Array.from({ length: 7 }, (_, i) => addDays(today(), -i));
  return {
    todo: q.length,
    ck: q.filter(x => kind(x.id) === 'ck').length,
    msg: q.filter(x => kind(x.id) === 'msg').length,
    late: q.filter(x => kind(x.id) === 'late').length,
    rows: q.slice(0, 6).map(x => ({
      n: x.c ? x.c.name : x.name || '',
      what: x.what,
      sample: !!(x.c && x.c.kind === 'sample'),
    })),
    calls: (SL.list || [])
      .filter(x => x.link_id && Date.parse(x.starts_at) > now - 36e5 && Date.parse(x.starts_at) < until)
      .map(x => ({ at: Date.parse(x.starts_at), n: name(x.link_id), label: x.label || 'Call' })),
    week: {
      of: set.length,
      review: set.filter(x => x.s.k === 'wait').length,
      late: set.filter(x => x.s.k === 'late').length,
      due: set.filter(x => x.s.k === 'due' || x.s.k === 'sent').length,
      in: set.filter(x => x.s.k === 'wait' || x.s.k === 'done').length,
    },
    unread: un.reduce((s, x) => s + x.n, 0),
    from: un.map(x => x.c.name),
    hab: hab.set ? hab : null,
    clients: cs.map(c => {
      const s = (st.find(x => x.c === c) || {}).s,
        D = wgTry(() => cvData(c), null),
        food = D && D.shares('food') && D.diary,
        train = D && D.shares('training');
      return {
        id: c.id,
        n: c.name,
        sample: c.kind === 'sample',
        ck: s ? s.label : '',
        tone: s ? s.tone : '',
        // what is not shared is left out, and the widget says so
        logged: food ? week.filter(k => D.hist[k] && D.hist[k].n > 0 && !D.hist[k].im).length : null,
        sess: train ? D.sess.filter(x => x.d >= week[6] && x.kind !== 'rehab').length : null,
      };
    }),
  };
}

/* The foods the person usually has at each meal, each at the amount they last had it, so a widget can log
   one in a tap. Only what the diary already remembers about their own foods (P.rec); a food with no amount to
   log it at is left for the app. The widget shows the meal for the hour it is. */
function wgUsual() {
  const out = [];
  for (const m of Object.keys(MEALS))
    for (const r of usuals(m, USUAL_PER_MEAL + 2, 1)) {
      const food = resolveRecent(r),
        a = defAmount(food);
      if (!(a.g > 0) || !food.n) continue;
      const pt = portion(food, a.g);
      out.push({
        id: usualId(r.n, r.b),
        m,
        n: food.n,
        s: a.label,
        kcal: pt.k,
        p: pt.p,
        c: pt.c,
        f: pt.f,
        est: !!(SRC[food.src] && SRC[food.src][1] === 'e'),
      });
    }
  return out;
}

/* A coach has a diary of their own too, and looks at one or the other. The desk is worked out while they are
   in the coach view and kept for the widgets while they are in their own diary. */
function wgInput() {
  const tk = today(),
    st = streak(),
    coach = FEATURES.coach && P.mode === 'coach' && isCoach();
  let desk = null;
  if (coach) {
    desk = wgTry(wgDesk, null);
    if (desk) LS.set('ember:wgDesk:' + (Store.uid || ''), desk);
  } else if (FEATURES.coach) desk = LS.get('ember:wgDesk:' + (Store.uid || '')) || null;
  const lw = P.wts.length ? P.wts[P.wts.length - 1] : null,
    ts = lw ? wgTry(trendSeries, []) : [];
  return {
    who: coach || desk ? 'coach' : 'client',
    name: String(P.name || '').split(' ')[0],
    days: Array.from({ length: WIDGET_DAYS }, (_, i) => wgTry(() => wgDay(addDays(tk, i), st), null)).filter(Boolean),
    fast: P.fast && P.fast.on ? { on: true, start: P.fast.start || 0, goal: P.fast.goal } : null,
    weight: lw
      ? { kg: lw.kg, d: lw.d, pace: wgTry(() => weeklyPace(ts), null), pts: ts.slice(-30).map(x => x.t) }
      : null,
    coach: wgTry(wgCoach, null),
    meal: wgTry(wgMeal, null),
    rec: wgTry(wgRec, null),
    journey: wgTry(wgJourney, null),
    usual: wgTry(wgUsual, []),
    desk,
  };
}

/* what was tapped on a widget while the app was shut joins the diary, at the time it really happened */
let wgDue = true, // collect before the first hand-over, and again each time the app comes back to the front
  wgBusy = false;
async function wgDrain() {
  const { acts, link } = await widgetsDrain();
  if (link) wgGo(link); // a control in Control Centre asked for a screen
  if (!acts.length) return;
  const days = {},
    foods = [],
    said = [];
  let fast = false,
    prof = false;
  for (const a of acts) {
    if (a.k === 'fastStart' || a.k === 'fastEnd') {
      const f = fastState();
      if (a.k === 'fastStart' && !f.start) {
        f.on = true;
        f.start = a.at;
        fast = true;
      } else if (a.k === 'fastEnd' && f.start && a.at > f.start) {
        if (a.at - f.start >= 30 * 60000) f.log = f.log.concat([{ s: f.start, e: a.at }]).slice(-60);
        f.start = 0;
        fast = true;
      }
      continue;
    }
    if (a.k === 'say') {
      said.push(a);
      continue;
    }
    if (a.d > today()) continue;
    if (a.k === 'food') {
      foods.push(a);
      continue;
    }
    if (a.k === 'weight') {
      // a weigh-in said to Siri: saved as the weigh-in sheet saves one
      const had = P.wts.some(w => w.d === a.d);
      P.wts = P.wts
        .filter(w => w.d !== a.d)
        .concat([{ d: a.d, kg: a.kg }])
        .sort((x, y) => (x.d < y.d ? -1 : 1))
        .slice(-1500);
      P.kg = P.wts[P.wts.length - 1].kg;
      if (!had) {
        P.st.weigh++;
        grant(10, 0, null, 'Weigh-in');
      }
      prof = true;
      continue;
    }
    const d = days[a.d] || (days[a.d] = await loadDay(a.d));
    if (a.k === 'water') d.w = Math.max(0, d.w + a.n);
    else {
      const h = allHabits().find(x => x.id === a.id);
      if (!h || h.auto) continue;
      if (a.k === 'amt' && h.k === 'amt')
        d.ha = { ...(d.ha || {}), [h.id]: Math.round((((d.ha || {})[h.id] || 0) + a.by) * 10) / 10 };
      else if (a.k === 'tick' && h.k !== 'amt') {
        d.hb = { ...(d.hb || {}), [h.id]: 1 };
        if (d.hs) delete d.hs[h.id];
      }
    }
  }
  if (fast || prof) saveProfile();
  for (const d of Object.values(days)) {
    commitDay(d);
    if (CG.recent) CG.recent[d.date] = d;
  }
  // a usual food tapped on a widget is logged as the plus beside it in the Add sheet logs it: the same food at
  // the amount the person last had, on the day and at the time it was tapped. One no longer remembered is left.
  for (const a of foods) {
    const r = P.rec.find(x => usualId(x.n, x.b) === a.id);
    if (!r) continue;
    const food = resolveRecent(r),
      am = defAmount(food);
    if (!(am.g > 0)) continue;
    remember(food, am.qty, am.u.short, a.m, am.sv);
    await logEntries(
      [{ ...portion(food, am.g), m: a.m, u: am.label, q: am.qty, us: am.u.short, sv: am.sv }],
      undefined,
      {
        date: a.d,
        at: a.at,
        keep: true,
        quiet: true,
        noCaf: true,
      },
    );
    if (CG.recent && S.days[a.d]) CG.recent[a.d] = S.days[a.d];
  }
  if (said.length) {
    const key = 'ember:wgSaid:' + (Store.uid || '');
    LS.set(key, (LS.get(key) || []).concat(said).slice(-20));
  }
}
/* Words said to Siri ("Tell Ember what I had") wait on the phone until the person is looking at their own
   diary. Then the voice panel opens with them, and they go to Ember AI as words spoken in the app do: the
   panel shows what was heard, what was logged, Fix and Undo. Nothing is logged out of the person's sight. */
function wgSaid() {
  const key = 'ember:wgSaid:' + (Store.uid || ''),
    notes = LS.get(key);
  if (!Array.isArray(notes) || !notes.length) return;
  if (AS || isCoach() || !AI.sample || sheets.length || celeOpen) return; // wait for a quiet moment in their own view
  const text = saidWords(cleanActions(notes), today());
  LS.del(key);
  if (text) A.voice({ say: text });
}
let wgTimer = 0;
/* A coach's widgets keep their counts fresh while Ember is closed by asking the server with a key of their
   own, which opens four numbers and nothing else (widget_counts). It is made once for this phone, and the
   phone is given it again each time the app starts, in case the widgets lost it. */
let wgKeyed = false;
async function wgKey() {
  if (wgKeyed || !Store.durable || !Store.uid) return;
  wgKeyed = true;
  try {
    const at = 'ember:wgKey:' + Store.uid;
    let key = LS.get(at);
    if (!key) {
      const { data, error } = await (await supabaseClient()).rpc('widget_key_make');
      if (error || !data) throw error || new Error('no key');
      key = data;
      LS.set(at, key);
    }
    if (!(await widgetsKey(countsConfig(key)))) wgKeyed = false;
  } catch (e) {
    wgKeyed = false;
  }
}
/* signing out: the key stops working on the server, and the phone forgets it (widgetsClear) */
async function wgKeyDrop() {
  if (!wgHere() || !Store.uid || !LS.get('ember:wgKey:' + Store.uid)) return;
  LS.del('ember:wgKey:' + Store.uid);
  try {
    await (await supabaseClient()).rpc('widget_key_drop');
  } catch (e) {}
}
/* soon: the app has just come to the front, perhaps from a control or the Action button, so where it was asked
   to open is looked for at once and not after the usual pause */
function wgSync(soon) {
  if (!wgHere()) return;
  clearTimeout(wgTimer);
  wgTimer = setTimeout(
    async () => {
      if (wgBusy || !wgHere()) return;
      wgBusy = true;
      try {
        if (wgDue) {
          wgDue = false;
          await wgDrain();
        }
        const input = wgInput();
        await widgetsPut(widgetSnapshot(input));
        if (input.who === 'coach') await wgKey();
        wgSaid();
      } catch (e) {}
      wgBusy = false;
    },
    soon === true || wgDue ? 60 : 900,
  );
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  wgDue = true;
  wgSync(true);
});

/* a tap on a widget opened the app: go where it pointed, once the diary is there */
async function wgGo(link) {
  for (let i = 0; i < 100 && !(S.ready && P && P.onboarded); i++) await sleep(100);
  if (!S.ready || !P || !P.onboarded) return;
  closeAll();
  const coachTo = ['desk', 'messages', 'checkins', 'habits', 'client'].includes(link.to);
  if (coachTo) {
    if (!FEATURES.coach) return;
    if (P.mode !== 'coach') return void toast('Open the coach view to see that.');
    if (link.to === 'client' && link.id && getClient(link.id)) return void A.coClient({ id: link.id });
    return void A.tab({
      tab:
        link.to === 'messages' ? 'msgs' : link.to === 'habits' ? 'hbs' : link.to === 'checkins' ? 'forms' : 'clients',
    });
  }
  if (isCoach()) return; // a diary widget tapped while the coach view is open: the app simply opens
  if (S.tab !== 'today' || S.date !== today()) {
    S.date = today();
    A.tab({ tab: 'today' });
  }
  const to = link.to;
  if (to === 'search') A.add({});
  else if (to === 'scan') A.bcScan();
  else if (to === 'talk') A.voice();
  else if (to === 'photo') A.photo();
  else if (to === 'train') WK ? openPlayer() : A.tab({ tab: 'train' });
  else if (to === 'weight') A.addWeight();
  else if (to === 'fast') A.fastSheet();
  else if (to === 'water') A.waterSheet();
  else if (to === 'coach' && coached()) A.chat();
  else if (to === 'meal' && wgTry(wgMeal, null)) A.mpOpen({ id: wgMealId });
  else if (to === 'recovery') A.body();
  else if (to === 'journey' && wgTry(wgJourney, null)) A.grClient({ id: wgJourneyId, t: 'journey' });
}

/* the live session on the lock screen: brought up to date whenever the session is saved, ended when it ends */
function wgWorkout() {
  if (!widgetsOn()) return;
  if (!WK || WK.client) return void workoutLive(null); // a session run for a client is the coach's screen, not their lock screen
  const L = lifts();
  workoutLive(
    workoutState({
      name: WK.name,
      start: WK.start,
      timer: WK.timer,
      items: WK.items.map(it => {
        const s = it.sets.find(x => !x.done) || it.sets[it.sets.length - 1] || {},
          last = L[it.ex] && L[it.ex].last && L[it.ex].last[0];
        return {
          name: exn(it.ex),
          sets: it.sets.map(x => ({ done: !!x.done })),
          load:
            s.w !== '' && s.w != null
              ? s.w + ' kg' + (it.t.reps ? ' × ' + it.t.reps : '')
              : last && last[0]
                ? last[0] + ' kg last time'
                : it.t.reps || '',
        };
      }),
    }),
  );
}
