/* ================= a client's calendar, for the coach =================
   The Calendar section of a client's page, with an account. Three ways to look at the same days: a month with
   what happened written on each day, a week laid out day by day in full, and what is coming up. A day holds
   their sessions (done, and planned from the days they train on), calls and events, check-ins (in, and the
   day the next is due), a line for food, sleep and steps, and a weigh-in.

   Everything is read from what the client shares (cvData) and the coach's own record of them: an area that is
   not shared leaves no mark. The device-only tests keep the prototype's calendar (cvCalendar). */
const CAL_PLAN_DAYS = {
  1: [2],
  2: [1, 4],
  3: [0, 2, 4],
  4: [0, 1, 3, 5],
  5: [0, 1, 2, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
  7: [0, 1, 2, 3, 4, 5, 6],
};
/* the weekdays a client trains on: their own plan where they have one; for a sample, spread from how many
   sessions a week their sample programme has */
function calPlanDays(c, D) {
  if (!D.shares('training')) return [];
  if (D.own && (D.rec.planDays || []).length) return D.rec.planDays; // the days the coach has put them on, in the coach's own record
  if (D.plan && (D.plan.days || []).length) return D.plan.days;
  return c.kind === 'sample' ? CAL_PLAN_DAYS[(c.st || {}).plan7] || [] : [];
}
/* the names of the programme's days in order, so a planned session can say which one it is */
function calProgDays(c, D) {
  const p = D.own
    ? D.rec.prog
    : c.view && c.view.profile && c.view.profile.prog && c.view.progs
      ? c.view.progs[c.view.profile.prog.id]
      : null;
  return p && p.days ? p.days.map(d => d.n) : [];
}
/* everything on one day, as a list of items in the order a coach reads them */
function calDay(c, D, k, ctx) {
  const tk = today(),
    out = [],
    resp = c.resp || {},
    sess = D.sess.filter(s => s.d === k);
  // what the coach put on this day: first, as the plan for the day
  for (const it of calOn(ctx.items || [], k)) {
    const st = calState(it, (ctx.calr || {})[it.id], tk),
      r = (ctx.calr || {})[it.id];
    out.push({
      kind: 'co',
      ck: it.k,
      st,
      done: st === 'done' ? 1 : 0,
      icon: CAL_KINDS[it.k].ic,
      label: it.t,
      sub: [CAL_ST[st](r), calSub(it)].filter(Boolean).join('. '),
      act: `data-act="calIt" data-id="${esc(it.id)}"`,
      drag: ctx.canEdit && st !== 'done' ? it.id : '',
    });
  }
  for (const s of sess)
    out.push({
      kind: s.kind === 'rehab' ? 'rehab' : 'train',
      done: 1,
      icon: 'check',
      label: s.n,
      sub: [
        s.dur ? s.dur + ' min' : '',
        s.sets ? s.sets + ' sets' : '',
        s.prs ? s.prs + ' record' + (s.prs === 1 ? '' : 's') : '',
      ]
        .filter(Boolean)
        .join(', '),
      act: D.own
        ? `data-act="coSess" data-id="${D.sess.indexOf(s)}" data-i="${D.sess.indexOf(s)}"`
        : D.me
          ? ''
          : `data-act="cvSess" data-i="${D.sess.indexOf(s)}"`,
    });
  if (
    !sess.some(s => s.kind !== 'rehab') &&
    ctx.planDays.includes(wdOf(k)) &&
    !calOn(ctx.items || [], k).some(x => x.k === 'workout')
  ) {
    if (k > tk)
      out.push({
        kind: 'train',
        icon: 'dumbbell',
        label: ctx.nextName(k) || 'Session planned',
        sub: 'Planned',
        plan: k,
      });
    else if (k < tk && k >= addDays(tk, -28) && c.kind !== 'sample')
      // a sample's past sessions are a handful of invented ones, not a record to judge
      out.push({ kind: 'miss', icon: 'x', label: 'No session', sub: 'A training day with nothing logged' });
  }
  for (const e of (D.rec.calls || []).filter(e => e.d === k)) {
    const r = resp['ev' + e.id];
    out.push({
      kind: 'ev',
      done: r && r.yes ? 1 : 0,
      icon: 'clock',
      label: e.t,
      sub:
        (e.tm ? e.tm + ', ' : '') +
        (D.own ? 'in your record' : r ? (r.yes ? 'in their calendar' : 'declined') : 'offered, not answered yet'),
    });
  }
  for (const x of D.cks.filter(x => dkey(new Date(x.created_at)) === k))
    out.push({
      kind: 'ck',
      done: x.feedback ? 1 : 0,
      icon: 'edit',
      label: ckLabel(x),
      sub: x.feedback || x.kind === 'self' ? 'Answered' : 'Waiting for your reply',
      act: `data-act="cgCkOpen" data-id="${esc(x.id)}"`,
    });
  if (ctx.ckDay != null && wdOf(k) === ctx.ckDay && k > tk)
    out.push({ kind: 'ck', icon: 'edit', label: 'Check-in due', sub: 'Their answers arrive with the week’s figures' });
  // the calendar across every client asks for less (ctx.lite): no cycle, habits, package steps or meals
  if (!ctx.lite) {
    out.push(...cyCalDay(c, k)); // a period starting, or expected, where they share their cycle (08wm-cyclecoach.js)
    out.push(...hbCalDay(c, D, k)); // the habits set for them (08wi-habitdesk.js)
    out.push(...cvPkgDay(c, k)); // the steps of a package on the day
    out.push(...mpCalDay(c, D, k)); // the meals of their meal plan on the day
  }
  out.push(...raceCalDay(c, k)); // race day (08vw-racedesk.js)
  const ph = ctx.phases.find(p => p.to === k);
  if (ph) out.push({ kind: 'ev', icon: 'flag', label: ph.n + ' ends', sub: 'A phase of their roadmap' });
  return out;
}
/* the day's figures, where they are shared */
function calFacts(D, k) {
  const h = D.hist[k] || {},
    w = D.wts.find(x => x.d === k),
    tg = D.t || {};
  return {
    food: D.shares('food') && h.n > 0 ? { k: h.k, p: h.p, near: cvNear(h.k, tg.k) } : null,
    sleep: D.shares('recovery') && h.sl ? h.sl : null,
    steps: D.shares('recovery') && h.st ? h.st : null,
    kg: w ? w.kg : null,
  };
}
SEG.calV = v => {
  CV.calv = v;
  renderClient();
};
A.calWk = ({ n }) => {
  const cur = CV.sel || today();
  CV.sel = +n === 0 ? today() : addDays(cur, 7 * +n);
  CV.mon = CV.sel.slice(0, 7);
  renderClient();
};
/* what calDay needs to know about a client besides their data: what the coach set, the days they train on, the
   day a check-in is due, the phases. Shared with the calendar across every client (08vv-calall.js). */
function calCtx(c, D) {
  const tk = today(),
    progDays = calProgDays(c, D),
    planDays = calPlanDays(c, D),
    at = D.own ? D.rec.progAt || 0 : 0,
    ckForm = c.kind === 'sample' ? { wd: 6 } : (CO.clients[c.id] || {}).ck;
  return {
    items: calItemsOf(c, D),
    calr: calRespOf(c, D),
    canEdit: calCan(c, D),
    planDays,
    phases: D.rec.phases ? phaseDates(D.rec.phases) : [],
    ckDay: ckForm && (c.kind === 'sample' || (ckForm.qs && ckForm.qs.length)) ? ckForm.wd || 0 : null,
    // which day of the programme a planned session will be: the next one, then round again
    nextName: k => rotationName({ planDays, progDays, at, tk }, k),
  };
}
function calPage(c, D) {
  if (calPhone()) calPhFix(c);
  const tk = today(),
    view = CV.calv || 'm',
    mon = /^\d{4}-\d\d$/.test(CV.mon) ? CV.mon : tk.slice(0, 7),
    y = +mon.slice(0, 4),
    m = +mon.slice(5) - 1,
    firstDay = new Date(y, m, 1),
    lead = (firstDay.getDay() + 6) % 7,
    dim = new Date(y, m + 1, 0).getDate(),
    start = addDays(dkey(firstDay), -lead),
    keys = Array.from({ length: Math.ceil((lead + dim) / 7) * 7 }, (_, i) => addDays(start, i)),
    sel =
      CV.sel && (view !== 'm' || CV.sel.slice(0, 7) === mon) ? CV.sel : tk.slice(0, 7) === mon ? tk : dkey(firstDay),
    ctx = calCtx(c, D),
    { planDays, canEdit } = ctx,
    chip = it =>
      it.kind === 'co'
        ? `<span class="cal-ch co ${it.st}" ${it.drag ? `draggable="true" data-cal="${esc(it.drag)}"` : ''}><i>${ic(it.icon)}</i><span class="ell">${esc(it.label)}</span></span>`
        : `<span class="cal-ch ${it.kind} ${it.done ? 'done' : ''}" ${it.plan ? `draggable="true" data-drag="${it.plan}" title="Drag to another day"` : ''}><i></i><span class="ell">${esc(it.label)}</span></span>`,
    itemRow = (it, compact) => {
      // with an account, an item or a session opens in place, under its row (08vq-clientplus.js); a narrow
      // column of the week keeps the sheet
      const key = guided() && !compact ? calInKey(it) : '',
        open = key && CV.it === key,
        act = key ? `data-act="calIn" data-key="${esc(key)}" aria-expanded="${open ? 'true' : 'false'}"` : it.act || '',
        tag = act && !it.drag && !it.plan ? 'button' : 'div', // a row that can be dragged, or holds Move, is not a button
        attrs = `${act}${act && tag === 'div' ? ' role="button" tabindex="0"' : ''}${it.drag ? ` draggable="true" data-cal="${esc(it.drag)}"` : ''}${it.plan ? ` draggable="true" data-drag="${it.plan}"` : ''}`;
      return `<${tag} class="cal-it ${it.kind} ${it.kind === 'co' ? it.st : ''} ${it.done ? 'done' : ''} ${open ? 'open' : ''}" ${attrs}><span class="cal-ic">${ic(it.icon)}</span><span class="grow" style="min-width:0"><b class="${compact ? 'ell' : ''}" style="display:block">${esc(it.label)}</b><small class="muted">${esc(it.sub || '')}</small></span>${it.plan ? `<button class="link small" data-act="calPlanAsk" data-d="${it.plan}" style="flex:none">Move</button>` : key ? `<span class="cal-chev">${ic('chev-d')}</span>` : ''}</${tag}>${open ? calInHtml(c, D, key) : ''}`;
    },
    first = esc(D.first);
  // this month in figures
  const inMonth = keys.filter(k => pdate(k).getMonth() === m && k <= tk),
    sessN = D.sess.filter(s => s.d.slice(0, 7) === mon && s.kind !== 'rehab').length,
    plannedN = keys.filter(k => pdate(k).getMonth() === m && planDays.includes(wdOf(k))).length,
    foodN = D.shares('food') ? inMonth.filter(k => (D.hist[k] || {}).n > 0).length : null,
    wN = D.shares('weight') ? D.wts.filter(w => w.d.slice(0, 7) === mon).length : null,
    stat = (v, l) => `<div class="stat"><div class="num">${v}</div><span>${l}</span></div>`;
  const head = `<div class="between cal-h"><h2>${view === 'w' ? 'Week of ' + wkDate(weekStart(sel)) : view === 'a' ? 'Coming up' : MONTHS[m] + ' ' + y}</h2><div class="row" style="gap:6px;flex-wrap:wrap">${segHtml(
    'calV',
    [
      ['m', 'Month'],
      ['w', 'Week'],
      ['a', 'Coming up'],
    ],
    view,
  )}${
    view === 'a'
      ? ''
      : `${view === 'w' && canEdit && ctx.items.some(x => x.d >= weekStart(sel) && x.d < addDays(weekStart(sel), 7)) ? `<button class="btn sm ghost" data-act="calCopyWk" data-w="${weekStart(sel)}">${ic('copy')} Copy this week</button>` : ''}${(view === 'm' ? mon !== tk.slice(0, 7) : weekStart(sel) !== weekStart(tk)) ? `<button class="btn sm ghost" data-act="${view === 'm' ? 'cvCalNav' : 'calWk'}" data-n="0">Today</button>` : ''}<button class="icon-btn solid" data-act="${view === 'm' ? 'cvCalNav' : 'calWk'}" data-n="-1" aria-label="Earlier">${ic('chev-l')}</button><button class="icon-btn solid" data-act="${view === 'm' ? 'cvCalNav' : 'calWk'}" data-n="1" aria-label="Later">${ic('chev-r')}</button>`
  }</div></div>`;
  const legend = `<div class="row tiny muted cal-lg"><span class="cal-ch train done"><i></i>Trained</span><span class="cal-ch train"><i></i>Planned</span><span class="cal-ch miss"><i></i>Missed</span><span class="cal-ch rehab done"><i></i>Rehab</span><span class="cal-ch ev done"><i></i>Call or event</span><span class="cal-ch ck done"><i></i>Check-in</span>${!D.me && (c.kind === 'sample' || cgLinked(c)) ? '<span class="cal-ch hab"><i></i>Habits</span>' : ''}${canEdit || ctx.items.length ? `<span class="cal-ch co done"><i>${ic('check')}</i>${D.me ? 'From your coach' : 'Set by you'}, done</span><span class="cal-ch co missed"><i>${ic('x')}</i>Not done</span>` : ''}<span class="row" style="gap:5px"><u class="cal-fd in"></u>Food logged</span></div>`;
  /* one day in full: used under the month, and for each day of the week */
  const dayFull = (k, compact) => {
    const items = calDay(c, D, k, ctx),
      f = calFacts(D, k),
      row = it => itemRow(it, compact),
      facts = [
        f.food
          ? `<span class="cal-f"><u class="cal-fd ${f.food.near}"></u>${fmt(f.food.k)} kcal${f.food.p ? ', ' + r0(f.food.p) + ' g protein' : ''}</span>`
          : '',
        f.sleep ? `<span class="cal-f">${ic('moon')}${sleepTxt(f.sleep)}</span>` : '',
        f.steps ? `<span class="cal-f">${ic('pulse')}${fmt(f.steps)} steps</span>` : '',
        f.kg ? `<span class="cal-f">${ic('scale')}${f.kg} kg</span>` : '',
      ].filter(Boolean);
    return `${items.map(row).join('') || (compact ? '' : `<p class="empty">Nothing ${k > tk ? 'planned' : 'recorded'} for this day.</p>`)}${facts.length ? `<div class="cal-facts">${facts.join('')}</div>` : ''}${!compact && f.food && D.days[k] && (D.days[k].e || []).length ? `<button class="link" data-act="cvDay" data-d="${k}" style="align-self:flex-start">Open the diary for this day</button>` : ''}`;
  };
  const addBtns = k =>
    `${canEdit && k >= tk ? `<button class="btn sm" data-act="calAdd" data-date="${k}">${ic('plus')} Add to this day</button>` : ''}${D.live && c.link && !canEdit ? `<button class="btn sm ghost" data-act="coEv" data-date="${k >= tk ? k : ''}">${ic('plus')} Call or event</button>` : ''}${D.own ? `<button class="btn sm ghost" data-act="coLogSess">${ic('plus')} Session</button><button class="btn sm ghost" data-act="coWeigh">${ic('scale')} Weigh-in</button>` : ''}`;
  const aheadHtml = () => {
    const ahead = Array.from({ length: 21 }, (_, i) => addDays(tk, i))
      .map(k => ({ k, items: calDay(c, D, k, ctx) }))
      .filter(x => x.items.length);
    return ahead.length
      ? `<div class="cal-ag">${ahead
          .map(
            ({ k, items }) =>
              `<div class="cal-ad"><div class="cal-an"><b>${k === tk ? 'Today' : k === addDays(tk, 1) ? 'Tomorrow' : WDL[wdOf(k)]}</b><small class="muted">${pdate(k).getDate()} ${MONTHS[pdate(k).getMonth()].slice(0, 3)}</small></div><div class="grow" style="min-width:0">${items.map(it => itemRow(it, false)).join('')}</div></div>`,
          )
          .join('')}</div>`
      : `<p class="empty">Nothing is planned for ${first} in the next three weeks. Their training days, calls and the day a check-in is due show here.</p>`;
  };
  const statTiles = `${stat(sessN + (plannedN ? '<small> of ' + plannedN + '</small>' : ''), plannedN ? 'Sessions, of those planned in ' + MONTHS[m] : 'Sessions in ' + MONTHS[m])}${foodN != null ? stat(foodN + '<small> of ' + inMonth.length + '</small>', 'Days of food logged') : ''}${wN != null ? stat(wN, 'Weigh-ins') : ''}${stat(D.cks.filter(x => dkey(new Date(x.created_at)).slice(0, 7) === mon).length, 'Check-ins and forms')}${(t => (t.set ? stat(t.done + '<small> of ' + t.set + '</small>', 'Done of what you set') : ''))(calTally(ctx.items, ctx.calr, mon + '-01', mon + '-31', tk))}`,
    about = `${D.live ? `Drawn from what ${first} shares: sessions and weigh-ins they logged, days with food in the diary, and the calls you offered.` : c.kind === 'sample' ? `${first} is a sample client: the days here are invented. Planned sessions are spread across the week from their sample programme.` : `Sessions, weigh-ins and check-ins from your record of ${first}.`} A planned session is a day they train on: drag it to another day, or use Move, to change the days${D.live ? `, which ${first} is asked about first` : ''}.${D.live && D.rec.days && JSON.stringify(D.rec.days) !== JSON.stringify((D.plan || {}).days || []) ? ` You suggested ${esc(cgList(D.rec.days.map(n => CK_DAYS[n])))}; their calendar changes when they accept.` : ''}${canEdit ? ` What you add to a day goes straight onto ${c.kind === 'live' ? 'their calendar and their Today, and ticks itself off when they log it' : c.kind === 'sample' ? 'this sample calendar, kept on this device and sent to nobody' : 'your record of them'}.${coDesk() ? ' Drag one of your items to another day to move it; hold Ctrl or Option as you drop to copy it.' : ''}` : ''}`;
  // on a phone: the week strip with the day under it (calPhHtml, below); the wide month is the computer's
  if (calPhone())
    return calPhHtml({ c, D, ctx, itemRow, aheadHtml, statTiles, about, mon, sessN, plannedN, foodN, wN, inMonth });
  let body;
  if (view === 'w') {
    const w0 = weekStart(sel),
      days = Array.from({ length: 7 }, (_, i) => addDays(w0, i));
    body = `<div class="cal-wk">${days
      .map(
        k =>
          `<div class="cal-wd ${k === tk ? 'now' : ''}" data-drop="${k}"><button class="cal-wh" data-act="cvCalSel" data-d="${k}" aria-pressed="${k === sel}"><small>${WD[wdOf(k)]}</small><b class="tn">${pdate(k).getDate()}</b></button><div class="cal-wb">${canEdit && k >= tk ? `<button class="cal-add" data-act="calAdd" data-date="${k}" aria-label="Add to ${longDate(k)}">${ic('plus')}</button>` : ''}${dayFull(k, true) || `<span class="tiny muted">${k > tk ? 'Nothing planned' : 'Nothing recorded'}</span>`}</div></div>`,
      )
      .join('')}</div>`;
  } else if (view === 'a') {
    body = aheadHtml();
  } else {
    const cells = keys
      .map(k => {
        const items = calDay(c, D, k, ctx),
          f = calFacts(D, k),
          out = pdate(k).getMonth() !== m;
        const can = canEdit && k >= tk,
          max = canEdit ? 4 : 3;
        return `<div class="cal-c ${k === tk ? 'now' : ''} ${k === sel ? 'sel' : ''} ${out ? 'out' : ''}" role="button" tabindex="0" data-act="cvCalSel" data-d="${k}" data-drop="${k}" aria-label="${longDate(k)}${items.length ? ': ' + esc(items.map(i => i.label).join(', ')) : ''}"><span class="between"><b class="tn">${pdate(k).getDate()}</b><span class="row" style="gap:4px">${f.food ? `<u class="cal-fd ${f.food.near}" title="${fmt(f.food.k)} kcal"></u>` : ''}${can ? `<button class="cal-plus" data-act="calAdd" data-date="${k}" aria-label="Add to ${longDate(k)}">${ic('plus')}</button>` : ''}</span></span><span class="cal-chs">${items.slice(0, max).map(chip).join('')}${items.length > max ? `<span class="tiny muted">+${items.length - max}</span>` : ''}</span></div>`;
      })
      .join('');
    body = `<div class="cal-m" data-tour="cal.view"><div><div class="calhd">${WD.map(w => `<span>${w}</span>`).join('')}</div><div class="cal-g">${cells}</div>${legend}</div>
      <div class="stack cal-day" id="calDay" data-tour="cal.day"><div class="stack" style="gap:8px"><b>${sel === tk ? 'Today' : longDate(sel)}</b>${(b => (b ? `<span class="row" style="gap:6px;flex-wrap:wrap">${b}</span>` : ''))(addBtns(sel))}</div>${dayFull(sel, false)}</div></div>`;
  }
  return `<div class="stat4 cal-st wide" id="calStats" data-tour="cal.stats">${statTiles}</div>
    <section class="card wide stack" id="cvCal">${head}${body}
    <p class="tiny muted">${about}</p></section>`;
}

/* ================= the same calendar on a phone =================
   A strip of the week to swipe, the chosen day in full under it and the month one pull away: the shape of a
   person's own calendar (07ca-calstrip.js, calview.js), so a coach who uses both learns one. Week is seven short
   rows, a day each; Coming up is as on a computer. An item, or a planned session, is moved by touch: Move, then
   tap the day. Everything is read through calDay and calFacts, as the wide month is, so an area that is not
   shared still leaves no mark. */
const calPhone = () => !coDesk();
function calPhFix(c) {
  if (!/^\d{4}-\d\d-\d\d$/.test(CV.sel || '')) CV.sel = today();
  if (!CV.calo || !/^\d{4}-\d\d$/.test(CV.mon || '')) CV.mon = CV.sel.slice(0, 7);
  if (CV.mv && CV.mv.cid !== c.id) CV.mv = null;
}
/* where the thing being moved can go */
function calPhCan(c, D, k) {
  const mv = CV.mv,
    tk = today();
  if (!mv) return false;
  if (mv.plan) return k > tk && !calPlanDays(c, D).includes(wdOf(k));
  return k >= tk;
}
function calPhHtml(o) {
  const { c, D, ctx, itemRow, mon } = o,
    tk = today(),
    sel = CV.sel,
    view = CV.calv || 'm',
    open = !!CV.calo && view === 'm',
    first = esc(D.first),
    mark = k => {
      const items = calDay(c, D, k, ctx),
        f = calFacts(D, k),
        ring = items
          .filter(it => ['co', 'train', 'rehab', 'miss'].includes(it.kind))
          .map(it => ({
            done: !!it.done,
            missed: it.kind === 'miss' || (it.kind === 'co' && (it.st === 'missed' || it.st === 'no')),
          }))
          .filter(x => k >= tk || x.done || x.missed);
      return {
        ...dayMark(ring, items.filter(it => !['co', 'train', 'rehab', 'miss'].includes(it.kind)).length),
        food: f.food ? f.food.near : '',
        cls: items.some(it => it.kind === 'cyc') ? (k > tk ? 'cye' : 'cyp') : '',
        say: items.map(it => it.label).join(', '),
      };
    },
    mv = CV.mv,
    mvIt = mv && mv.id ? ctx.items.find(x => x.id === mv.id) : null,
    can = mv ? moveTargets(open ? monthKeys(mon) : weekKeys(sel), k => calPhCan(c, D, k)) : null,
    days = () =>
      csDays({
        sel,
        open,
        month: mon,
        mark,
        act: 'calPhSel',
        can,
        swipe: 'coStrip',
        dir: CV.dir || 0,
        tog: 'calPhTog',
      });
  /* the chosen day in full */
  const dayHtml = () => {
    const items = calDay(c, D, sel, ctx),
      f = calFacts(D, sel),
      diary = f.food && D.days[sel] && (D.days[sel].e || []).length ? `data-act="cvDay" data-d="${sel}"` : '',
      figs = [
        f.food
          ? csFig(
              `<u class="cs-f ${f.food.near}"></u>`,
              `${fmt(f.food.k)} kcal${f.food.p ? ', ' + r0(f.food.p) + ' g protein' : ''}`,
              diary,
            )
          : '',
        f.sleep ? csFig(ic('moon'), sleepTxt(f.sleep)) : '',
        f.steps ? csFig(ic('pulse'), fmt(f.steps) + ' steps') : '',
        f.kg ? csFig(ic('scale'), f.kg + ' kg') : '',
      ].filter(Boolean),
      groups = groupDay(items, [
        [D.me ? 'From your coach' : 'What you set', it => it.kind === 'co'],
        ['Training', it => ['train', 'rehab', 'miss'].includes(it.kind)],
        ['Check-ins and calls', it => it.kind === 'ck' || (it.kind === 'ev' && !['fork', 'flag'].includes(it.icon))],
        ['Habits', it => it.kind === 'hab'],
        ['Meal plan and package', it => it.kind === 'pkg' || it.icon === 'fork'],
        ['Also on this day', () => true],
      ]),
      adds = [
        ctx.canEdit && sel >= tk
          ? ['calAdd', 'plus', 'Something for them to do', 'A workout, cardio, a body stat, photos, a form or a lesson']
          : null,
        D.live && c.link && !ctx.canEdit ? ['coEv', 'clock', 'A call or event', 'Offered to them first'] : null,
        D.own && sel <= tk ? ['coLogSess', 'dumbbell', 'A session', 'One they did, for your record'] : null,
        D.own && sel <= tk ? ['coWeigh', 'scale', 'A weigh-in', 'For your record of them'] : null,
      ].filter(Boolean),
      add = !adds.length
        ? ''
        : adds.length === 1
          ? `<button class="btn sm" data-act="${adds[0][0]}" data-date="${sel}">${ic('plus')} Add</button>`
          : `<button class="btn sm" data-act="calPhAdd" data-date="${sel}">${ic('plus')} Add</button>`;
    CALPH_ADDS = adds;
    return `<div class="cs-day cal-day ${CV.dir ? (CV.dir > 0 ? 'in-r' : 'in-l') : ''}" id="calDay" data-swipe="coDay" data-tour="cal.day"><div class="between"><h2>${sel === tk ? 'Today' : longDate(sel)}</h2>${add}</div>
      ${figs.length ? `<div class="cs-figs">${figs.join('')}</div>` : ''}
      ${groups.map(g => `<div class="cs-grp"><h3>${g.name}</h3>${g.items.map(it => itemRow(it, false)).join('')}</div>`).join('') || `<p class="empty">Nothing ${sel > tk ? 'planned' : 'recorded'} for this day.</p>`}</div>`;
  };
  /* the week at a glance: a short row a day */
  const weekHtml = () => {
    const w0 = weekStart(sel),
      has = ctx.canEdit && ctx.items.some(x => x.d >= w0 && x.d < addDays(w0, 7));
    return `<div class="cal-wk2 ${CV.dir ? (CV.dir > 0 ? 'in-r' : 'in-l') : ''}" data-swipe="coStrip">${weekKeys(sel)
      .map(k => {
        const items = calDay(c, D, k, ctx),
          f = calFacts(D, k),
          facts = [
            f.food ? fmt(f.food.k) + ' kcal' : '',
            f.sleep ? sleepTxt(f.sleep) : '',
            f.steps ? fmt(f.steps) + ' steps' : '',
            f.kg ? f.kg + ' kg' : '',
          ]
            .filter(Boolean)
            .join(', ');
        return `<div class="cal-wr ${k === tk ? 'now' : ''}">${csTile(k, { sel: '', mark, act: 'calPhSel', can: null })}<button class="grow cal-wt" data-act="calPhSel" data-d="${k}"><b class="ell">${esc(dayBrief(items.map(it => it.label))) || `<span class="muted">${k > tk ? 'Nothing planned' : 'Nothing recorded'}</span>`}</b>${facts ? `<small class="ell">${facts}</small>` : ''}</button>${ic('chev-r')}</div>`;
      })
      .join(
        '',
      )}</div>${has ? `<button class="btn sm ghost" data-act="calCopyWk" data-w="${w0}" style="align-self:flex-start">${ic('copy')} Copy this week</button>` : ''}`;
  };
  const sums = [
      o.plannedN ? `${o.sessN} of ${o.plannedN} sessions` : `${o.sessN} session${o.sessN === 1 ? '' : 's'}`,
      o.foodN != null ? `food on ${o.foodN} of ${o.inMonth.length} days` : '',
      o.wN != null ? `${o.wN} weigh-in${o.wN === 1 ? '' : 's'}` : '',
    ].filter(Boolean),
    short = D.live
      ? `Drawn from what ${first} shares.`
      : c.kind === 'sample'
        ? `${first} is a sample client: these days are invented, kept on this device and sent to nobody.`
        : `From your record of ${first}.`,
    head =
      view === 'a'
        ? `<div class="cs-h"><h2 class="cs-t">Coming up</h2></div>`
        : csHead({
            title: view === 'w' ? 'Week of ' + wkDate(weekStart(sel)) : monthTitle(mon),
            open,
            tog: 'calPhTog',
            nav: 'calPhNav',
            today: 'calPhToday',
            away: view === 'w' ? weekStart(sel) !== weekStart(tk) : sel !== tk || (open && mon !== tk.slice(0, 7)),
          }),
    out = `<section class="card wide stack cal-ph" id="cvCal" data-tour="cal.view">${segHtml(
      'calV',
      [
        ['m', 'Day'],
        ['w', 'Week'],
        ['a', 'Coming up'],
      ],
      view,
    )}${head}${
      view === 'a'
        ? o.aheadHtml()
        : view === 'w'
          ? weekHtml()
          : `${days()}${mv ? csMoving(mv.plan ? `Tap the day the ${CK_DAYS[wdOf(mv.plan)]} session moves to. It changes the day of the week they train on.` : `Tap the day to ${mv.copy ? 'copy' : 'move'} ${mvIt ? mvIt.t : 'it'} to.`, 'calPhMoveX') : ''}${dayHtml()}`
    }
    <details class="cs-stats" id="calStats" data-tour="cal.stats"><summary>${MONTHS[+mon.slice(5) - 1]}: ${sums.join(', ')}</summary><div class="stat4 cal-st">${o.statTiles}</div></details>
    <p class="tiny muted" id="calAbout">${short}</p>
    ${csKey({ food: 'in', done: 'All of it is done', miss: 'Something set was not done, or a training day went by with nothing logged', note: o.about })}</section>`;
  CV.dir = 0;
  return out;
}
let CALPH_ADDS = []; // what Add offers on the chosen day, when it is more than one thing
A.calPhAdd = ({ date }) => {
  openSheet(
    `${sh('Add to ' + (date === today() ? 'today' : shortDate(date)))}<div class="sheet-b"><div class="cs-opts">${CALPH_ADDS.map(([act, icon, t, sub]) => `<button class="cs-opt" data-act="calPhAddDo" data-k="${act}" data-date="${date}"><span class="ag-i">${ic(icon)}</span><span class="grow"><b>${t}</b><small>${sub}</small></span>${ic('chev-r')}</button>`).join('')}</div></div>`,
  );
};
A.calPhAddDo = ({ k, date }) => {
  closeSheet();
  if (!['calAdd', 'coEv', 'coLogSess', 'coWeigh'].includes(k)) return;
  A[k]({ date });
  // a session or a weigh-in for the record opens on today: put it on the day it was added from
  const el = /** @type {HTMLInputElement} */ ($(k === 'coLogSess' ? '#clD' : k === 'coWeigh' ? '#cwD' : '#none'));
  if (el && date <= today()) el.value = date;
};
A.calPhSel = async ({ d }) => {
  const c = getClient(CC),
    mv = CV.mv;
  if (!c) return;
  if (mv) {
    if (!calPhCan(c, cvData(c), d))
      return toast(
        mv.plan
          ? d <= today()
            ? 'Move it to a day that has not happened yet.'
            : `${c.name.split(' ')[0]} already trains on ${CK_DAYS[wdOf(d)]}s.`
          : 'Move it to today or a day after.',
      );
    CV.mv = null;
    if (mv.plan) {
      CV.sel = d;
      await A.calPlanMove({ from: mv.plan, to: d });
    } else if (await calMoveTo(mv.id, d, mv.copy)) CV.sel = d;
    else CV.mv = mv; // it could not go there (a form on that day already): still being moved
    return renderClient();
  }
  CV.dir = d > CV.sel ? 1 : d < CV.sel ? -1 : 0;
  CV.sel = d;
  CV.mon = d.slice(0, 7);
  CV.calo = false;
  CV.calv = 'm';
  renderClient();
};
A.calPhNav = ({ n }) => {
  CV.dir = +n;
  if (CV.calo && (CV.calv || 'm') === 'm') CV.mon = monthShift(CV.mon, +n);
  else CV.sel = addDays(CV.sel || today(), 7 * +n);
  renderClient();
};
A.calPhToday = () => {
  CV.dir = today() > CV.sel ? 1 : -1;
  CV.sel = today();
  CV.calo = false;
  renderClient();
};
A.calPhTog = () => {
  CV.calo = (CV.calv || 'm') === 'm' ? !CV.calo : true;
  CV.calv = 'm';
  CV.mon = (CV.sel || today()).slice(0, 7);
  CV.dir = 0;
  renderClient();
};
/* Move, or Copy to another day, from an item's sheet: the strip lights the days it can go to */
A.calPhMove = ({ id, copy, plan }) => {
  const c = getClient(CC);
  if (!c) return;
  calShut(); // a sheet over the page, never the page: the item may have been open in place
  CV.it = '';
  CV.mv = plan ? { cid: c.id, plan } : { cid: c.id, id, copy: !!copy };
  CV.calv = 'm';
  CV.calo = false;
  renderClient();
  const el = $('#cvCal');
  if (el) el.scrollIntoView({ block: 'start' });
};
A.calPhMoveX = () => {
  CV.mv = null;
  renderClient();
};
CS_SWIPE.coStrip = s => {
  if (!$('#cvCal.cal-ph')) return;
  if (s.x) return A.calPhNav({ n: s.x });
  if ((CV.calv || 'm') === 'm' && s.y > 0 && !CV.calo) A.calPhTog();
};
CS_SWIPE.coDay = s => {
  if (!$('#cvCal.cal-ph') || !s.x || CV.mv) return;
  CV.dir = s.x;
  CV.sel = addDays(CV.sel || today(), s.x);
  CV.mon = CV.sel.slice(0, 7);
  CV.calo = false;
  renderClient();
};

/* ---------- moving a planned session to another day ----------
   A planned session stands for a day of the week the client trains on, so moving one changes those days. For a
   client the coach tracks themselves it is changed in the coach's record. For a client with their own account
   it is sent as a suggestion, as training days always are: their calendar changes only when they accept. */
A.calPlanMove = async ({ from, to, wd }) => {
  const c = getClient(CC);
  if (!c || !from) return;
  const D = cvData(c),
    days = calPlanDays(c, D).slice(),
    a = wdOf(from),
    b = wd != null && wd !== '' ? +wd : wdOf(to);
  if (to && to <= today()) return toast('Move it to a day that has not happened yet.');
  if (a === b) return;
  if (!days.includes(a)) return;
  if (days.includes(b)) return toast(`${c.name.split(' ')[0]} already trains on ${CK_DAYS[b]}s.`);
  const next = days
    .filter(x => x !== a)
    .concat(b)
    .sort((x, y) => x - y);
  if (D.live) {
    if (!(await pushAssign(c.uid, 'days', { days: next }))) return;
    recOf(c.id).days = next;
    saveCO();
    cvLog(c.id, 'Suggested training days: ' + cgList(next.map(n => CK_DAYS[n])));
    closeSheet();
    renderClient();
    return toast(
      `Suggested to ${c.name.split(' ')[0]}: ${cgList(next.map(n => CK_DAYS[n]))}. Their calendar changes when they accept.`,
      'good',
    );
  }
  recOf(c.id).planDays = next;
  saveCO();
  if ($('#calMoveB')) closeSheet();
  renderClient();
  toast(`Moved. ${c.name.split(' ')[0]} now trains on ${cgList(next.map(n => CK_DAYS[n]))}.`, 'good');
};
/* without a mouse: the same move, from a list of the days they do not train on */
A.calPlanAsk = ({ d }) => {
  if (calPhone() && $('#cvCal.cal-ph')) return A.calPhMove({ plan: d }); // on a phone: tap the day it goes to
  const c = getClient(CC),
    days = calPlanDays(c, cvData(c));
  openSheet(
    `${sh('Move the ' + CK_DAYS[wdOf(d)] + ' session')}<div class="sheet-b" id="calMoveB"><p class="small muted">Which day instead? This changes the day of the week they train on, from now on.</p><div class="chips">${CK_DAYS.map((n, i) => (days.includes(i) ? '' : `<button class="chip-b" data-act="calPlanMove" data-from="${d}" data-wd="${i}">${n}</button>`)).join('')}</div></div>`,
  );
};
let CALDRAG = ''; // what is being dragged: the day of a planned session, or 'item:' and the id of something the coach put on a day
const calDropOf = e =>
  CALDRAG && e.target instanceof Element ? /** @type {HTMLElement} */ (e.target.closest('[data-drop]')) : null;
const calCopyKey = e => e.ctrlKey || e.altKey || e.metaKey; // held as an item is dropped: copy it, do not move it
document.addEventListener('dragstart', e => {
  const el =
    e.target instanceof Element ? /** @type {HTMLElement} */ (e.target.closest('[data-drag], [data-cal]')) : null;
  CALDRAG = el ? (el.dataset.cal ? 'item:' + el.dataset.cal : el.dataset.drag) : '';
  if (el && e.dataTransfer) {
    e.dataTransfer.effectAllowed = el.dataset.cal ? 'copyMove' : 'move';
    e.dataTransfer.setData('text/plain', CALDRAG);
    el.classList.add('dragging');
  }
});
document.addEventListener('dragover', e => {
  const el = calDropOf(e);
  if (!el) return;
  e.preventDefault();
  if (e.dataTransfer && CALDRAG.startsWith('item:')) e.dataTransfer.dropEffect = calCopyKey(e) ? 'copy' : 'move';
  $$('.cal-over').forEach(x => x !== el && x.classList.remove('cal-over'));
  el.classList.add('cal-over');
});
document.addEventListener('drop', e => {
  const el = calDropOf(e);
  $$('.cal-over').forEach(x => x.classList.remove('cal-over'));
  if (!el) return;
  e.preventDefault();
  const from = CALDRAG;
  CALDRAG = '';
  if (from.startsWith('item:')) calMoveTo(from.slice(5), el.dataset.drop, calCopyKey(e));
  else A.calPlanMove({ from, to: el.dataset.drop });
});
document.addEventListener('dragend', () => {
  CALDRAG = '';
  $$('.cal-over, .dragging').forEach(x => x.classList.remove('cal-over', 'dragging'));
});
