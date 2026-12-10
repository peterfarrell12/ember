/* ---------- the everyday app in five tabs (owner's decision, 8 December 2026: "Tab bar lets go with
   Cillian's"; pieces P1, P2, P11 and P16 of "Cillian's first feedback: the plan for coach and client") ----------
   With an account the tab bar is Nutrition, Fitness, Overview in the centre, Hub, More. Overview is the home
   screen: tiles for today, each opening the page that holds the detail. Hub holds the people side (check-in,
   messages, groups, journeys, what the coach sent). More holds what is used now and then. Quick add opens from
   the green plus in the header on every screen. The floating chat button is gone (messages are in Hub, with a
   count on its tab); the microphone stays.

   The tab ids did not change, so everything that goes somewhere still lands: `today` is Overview, `train` is
   Fitness, `you` is More, and `progress`, `quests` and `settings` are pages with a way back. Nothing new is
   stored, sent to a coach or sent to Ember AI: every tile draws what the app already holds, and a tile with
   nothing behind it is not drawn. The device-only tests keep the prototype's tabs. */

/* which tab is lit: a page reached from a tab lights the tab it came from */
const nvCur = () =>
  S.tab === 'progress' || S.tab === 'quests'
    ? 'today'
    : S.tab === 'settings' || S.tab === 'devices' || S.tab === 'myck'
      ? 'you'
      : S.tab === 'cookbook' || S.tab === 'shop'
        ? 'nutrition'
        : S.tab === 'pbuild'
          ? 'train'
          : S.tab;
/* what waits in Hub: unread messages from the coach and the groups, and forms that are due */
const hubCount = () => (coached() ? myUnread() + grcUnread() + formsDue().length : 0);
const EMBER_MARK = `<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.2a7.8 7.8 0 1 0 7.8 7.8" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/><circle cx="18.1" cy="5.9" r="2.5" fill="currentColor"/></svg>`;
/** @param {(t: string, i: string, l: string) => string} tab */
function fiveTabs(tab) {
  const cur = nvCur(),
    n = hubCount();
  return (
    tab('nutrition', 'fork', 'Nutrition') +
    tab('train', 'dumbbell', 'Fitness') +
    `<button class="fab home" data-act="tab" data-tab="today" data-tour="nav.today" ${cur === 'today' ? 'aria-current="page"' : ''}>${EMBER_MARK}<span>Overview</span></button>` +
    `<button class="tab" data-act="tab" data-tab="hub" data-tour="nav.hub" ${cur === 'hub' ? 'aria-current="page"' : ''}>${ic('grid')}Hub<b class="tab-n${n ? '' : ' hide'}" id="hubN">${n > 9 ? '9+' : n}</b></button>` +
    `<button class="tab" data-act="tab" data-tab="you" data-tour="nav.you" ${cur === 'you' ? 'aria-current="page"' : ''}>${ic('more', 'fill')}More</button>`
  );
}
/* a new message while a page is open: the count on the Hub tab follows without the page being drawn again */
function hubDot() {
  const b = $('#hubN');
  if (!b) return;
  const n = hubCount();
  b.classList.toggle('hide', !n);
  b.textContent = n > 9 ? '9+' : String(n || '');
}
/* a page reached from a tab: a way back, and its name */
const nvBackHead = (title, to, id, right = '') =>
  `<div class="nv-back" id="${id}"><button class="icon-btn solid" data-act="tab" data-tab="${to}" aria-label="Back">${ic('chev-l')}</button><h2>${title}</h2><span class="grow"></span>${right}</div>`;

/* ================= small charts for the tiles ================= */
function fvBars(vals, goal) {
  const W = 150,
    H = 44,
    mx = Math.max(goal || 0, ...vals, 1) * 1.08,
    bw = W / vals.length;
  return `<svg class="fv-ch" viewBox="0 0 ${W} ${H}" aria-hidden="true">${vals
    .map((v, i) => {
      const h = v ? Math.max(3, (v / mx) * H) : 2;
      return `<rect x="${(i * bw + bw * 0.18).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${v ? 'var(--hero)' : 'var(--line)'}"/>`;
    })
    .join(
      '',
    )}${goal ? `<line x1="0" x2="${W}" y1="${(H - (goal / mx) * H).toFixed(1)}" y2="${(H - (goal / mx) * H).toFixed(1)}" stroke="var(--ink)" stroke-dasharray="3 4" opacity=".55"/>` : ''}</svg>`;
}
function fvLine(vals, W = 150, H = 44) {
  const pts = vals.map((v, i) => [i, v]).filter(p => p[1] > 0);
  if (pts.length < 2) return '';
  const lo = Math.min(...pts.map(p => p[1])),
    hi = Math.max(...pts.map(p => p[1])),
    span = hi - lo || 1,
    n = Math.max(1, vals.length - 1),
    xy = pts.map(
      ([i, v]) => ((i / n) * (W - 6) + 3).toFixed(1) + ',' + (4 + (H - 10) * (1 - (v - lo) / span)).toFixed(1),
    ),
    x0 = xy[0].split(',')[0],
    x1 = xy[xy.length - 1].split(',')[0];
  return `<svg class="fv-ch" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polygon points="${x0},${H} ${xy.join(' ')} ${x1},${H}" fill="var(--surface-2)"/><polyline points="${xy.join(' ')}" fill="none" stroke="var(--hero)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

/* ================= Overview ================= */
const fvFirst = () =>
  String(P.name || P.coachName || '')
    .trim()
    .split(/\s+/)[0] || '';
const fvCoachFirst = () =>
  hasCoach()
    ? String(CG.coach.coach_name || '')
        .trim()
        .split(/\s+/)[0] || 'your coach'
    : '';
/* the step target for the day: the coach's, else a to-do the person linked to their steps */
function fvStepGoal() {
  const g = stepGoal();
  if (g) return { v: g, co: true };
  const h = allHabits().find(x => x.auto === 'steps' && x.v > 0 && !x.off);
  return h ? { v: +h.v, co: h.src === 'coach' } : null;
}
/* today's session, if there is one to do or it was done */
function fvSession(tk) {
  const p = activeProg();
  if (!p) return null;
  const did = TR.sess.find(s => s.d === tk && s.kind === 'train'),
    pl = plan(),
    fixed = pl.since && pl.days.length;
  if (did) return { n: did.n, did, p };
  if (WK) return { n: WK.name, live: true, p };
  if (fixed && !trainPlanned(tk)) return { rest: true, p };
  const day = p.days[P.prog.at % p.days.length];
  return { n: day.n, day, p };
}
/* "Today from your coach": the day's targets, only the ones that are set. With a coach it shows what the coach
   set and names the phase and week; on your own it shows your own targets. */
function fvTargets(tk, t, z) {
  const co = coached(),
    byCo = co && P.tBy === 'coach',
    st = fvStepGoal(),
    se = fvSession(tk),
    h = P.hist[tk] || {},
    seCo = se && se.p.src === 'coach' && co,
    any = byCo || (st && st.co && co) || seCo,
    cells = [],
    cell = (act, attr, v, l, sub) =>
      cells.push(
        `<button class="fv-tc" data-act="${act}" ${attr}><b class="tn">${v}</b><span>${l}</span>${sub ? `<small class="tn">${sub}</small>` : ''}</button>`,
      );
  // with a coach, a figure the coach did not set is left out; if they set none of them the person's own show
  const show = mine => !any || mine;
  if (show(byCo)) {
    cell('tab', 'data-tab="nutrition"', fmt(z.b), 'kcal', fmt(r0(t.k)) + ' eaten');
    if (P.t.p) cell('tab', 'data-tab="nutrition"', P.t.p + ' g', 'protein', r0(t.p) + ' g so far');
  }
  if (st && show(st.co && co))
    cell('bodyType', `data-date="${tk}"`, fmt(st.v), 'steps', h.st ? fmt(h.st) + ' so far' : '');
  if (se && !se.rest && show(seCo))
    cell('tab', 'data-tab="train"', esc(se.n), 'session', se.did ? 'Done' : se.live ? 'Under way' : '');
  if (!cells.length) return '';
  const ph = co && P.co && P.co.phases && P.co.phases.list && P.co.phases.list.length ? phaseNow(P.co.phases) : null,
    wk = ph ? Math.floor((pdate(tk).getTime() - pdate(ph.from).getTime()) / 6048e5) + 1 : 0;
  return `<section class="fv-tg" id="fvTargets" data-tour="today.hero"><div class="fv-tgh"><span>${any ? 'Today from ' + esc(fvCoachFirst()) : 'Your targets today'}</span>${ph ? `<span>${esc(ph.n)} · week ${wk}</span>` : ''}</div><div class="fv-tcs n${cells.length}">${cells.join('')}</div></section>`;
}
/* the nutrition tile: calories and macros so far. The diary itself is in Nutrition. */
function fvNutrition(t, z) {
  const fiT = P.t.fi || FIBRE_GUIDE,
    mac = (l, cur, goal, c) =>
      `<div class="fv-m"><span>${l}</span><i><u style="width:${clamp(goal ? (cur / goal) * 100 : 0, 0, 100)}%;background:${c}"></u></i><em class="tn"><b>${r0(cur)}</b> / ${goal} g</em></div>`;
  return `<button class="fv-card fv-nu" id="fvNutrition" data-act="tab" data-tab="nutrition" data-tour="today.meals" aria-label="Nutrition: ${fmt(r0(t.k))} of ${fmt(z.b)} kcal, protein ${r0(t.p)} of ${P.t.p} g, carbohydrate ${r0(t.c)} of ${P.t.c} g, fat ${r0(t.f)} of ${P.t.f} g, fibre ${r0(t.fi)} of ${fiT} g${P.t.fi ? ', set by your coach' : ', the guideline for adults'}. Open your diary"><div class="fv-hd"><h2>${ic('fork')}Nutrition</h2><span class="tn">${fmt(r0(t.k))} of ${fmt(z.b)} kcal</span></div><div class="fv-bar"><i style="width:${clamp(z.b ? (t.k / z.b) * 100 : 0, 0, 100)}%" class="${t.k > z.hi ? 'over' : ''}"></i></div><div class="fv-ms">${mac('Protein', t.p, P.t.p, 'var(--m-p)')}${mac('Carbs', t.c, P.t.c, 'var(--m-c)')}${mac('Fat', t.f, P.t.f, 'var(--m-f)')}${mac('Fibre', t.fi, fiT, 'var(--good)')}</div></button>`;
}
/* the workout tile: today's session with Start, and the week's sessions as dots. Not drawn with no programme. */
function fvWorkout(tk) {
  const se = fvSession(tk);
  if (!se) return '';
  const p = se.p,
    n = p.days.length,
    done = TR.sess.filter(s => s.d >= weekStart(tk) && s.kind === 'train').length,
    dots = `<span class="fv-dots" aria-hidden="true">${Array.from({ length: Math.min(n, 7) }, (_, i) => `<i class="${i < done ? 'on' : ''}"></i>`).join('')}</span><span class="small muted">${Math.min(done, n)} of ${n} sessions this week</span>`,
    nx = nextTrainDate();
  let name, meta, btn;
  if (se.live) {
    name = esc(se.n);
    meta = 'Started ' + Math.max(1, Math.round((Date.now() - WK.start) / 60000)) + ' min ago';
    btn = `<button class="btn sm ember" data-act="wkResume">Resume</button>`;
  } else if (se.did) {
    name = esc(se.n);
    meta = 'Done today · ' + se.did.dur + ' min';
    btn = `<button class="btn sm ghost" data-act="sessView" data-id="${esc(se.did.id)}">See it</button>`;
  } else if (se.rest) {
    name = 'Rest day';
    meta = nx ? 'Next: ' + esc(sessionOn(nx).n) + ', ' + midDate(nx) : '';
    btn = `<button class="btn sm ghost" data-act="tab" data-tab="train">Open</button>`;
  } else {
    name = esc(se.n);
    meta = se.day.items.length + ' exercises · about ' + estMin(se.day.items) + ' min';
    btn = `<button class="btn sm" data-act="trainStart">Start</button>`;
  }
  return `<section class="fv-card fv-wo" id="fvWorkout" data-tour="today.next"><button class="fv-hd" data-act="tab" data-tab="train" aria-label="${name}. Open Fitness"><h2>${ic('dumbbell')}${name}</h2><span>${meta}</span></button><div class="fv-wf">${dots}<span class="grow"></span>${btn}</div></section>`;
}
/* "Your progress": how things are trending, each a small chart that opens the full view. A tile is drawn only
   when there is something to draw. */
let fvPhotosAsked = false;
function fvProgress(tk) {
  const keys = Array.from({ length: 7 }, (_, i) => addDays(tk, i - 6)),
    hs = keys.map(k => P.hist[k] || {}),
    avg = a => {
      const v = a.filter(x => x > 0);
      return v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0;
    },
    tiles = [],
    wide = [];
  const steps = hs.map(h => +h.st || 0),
    sg = fvStepGoal();
  if (steps.some(Boolean))
    tiles.push(
      `<button class="fv-pt" data-act="fvProg" data-v="move" id="fvSteps"><span class="fv-pk">${ic('pulse')}Steps</span><b class="num">${fmt(r0(avg(steps)))}</b><small>a day, last 7 days</small>${fvBars(steps, sg ? sg.v : 0)}</button>`,
    );
  const sleep = hs.map(h => +h.sl || 0);
  if (sleep.some(Boolean)) {
    // where the latest night came from is said, as the Recovery tile said it: WHOOP, typed in, or the phone's health store
    const lk = keys.filter(k => +(P.hist[k] || {}).sl > 0).slice(-1)[0] || tk,
      lh = P.hist[lk] || {},
      from = lh.ws
        ? 'WHOOP'
        : Array.isArray(lh.ty) && lh.ty.includes('sl')
          ? 'Typed by you'
          : hkOn()
            ? hkName()
            : 'Wearable';
    tiles.push(
      `<button class="fv-pt" data-act="body" data-date="${lk}" id="fvSleep" aria-label="Sleep, ${sleepTxt(avg(sleep))} a night over the last 7 days. ${from}. Open the night in detail"><span class="fv-pk">${ic('moon')}Sleep</span><b class="num">${sleepTxt(avg(sleep))}m</b><small>a night, last 7 days · ${esc(from)}</small>${fvLine(sleep) || fvBars(sleep, 0)}</button>`,
    );
  }
  // weight: the average of the last seven days' weigh-ins with the low and the high, so one heavy day reads as one day
  const wts = P.wts.slice().sort((a, b) => (a.d < b.d ? -1 : 1));
  if (wts.length) {
    const wk = wts.filter(w => w.d >= keys[0]),
      use = wk.length ? wk : wts.slice(-1),
      kg = use.map(w => w.kg),
      line = fvLine(
        wts.slice(-30).map(w => w.kg),
        170,
        50,
      );
    wide.push(
      `<button class="fv-card fv-wt" data-act="fvProg" data-v="weight" id="fvWeight"><span class="fv-wl"><span class="fv-pk">${ic('scale')}Weight</span><b class="num">${r1(avg(kg))} kg</b><small>${wk.length > 1 ? 'Low ' + r1(Math.min(...kg)) + ' · high ' + r1(Math.max(...kg)) + ' this week' : wk.length ? 'One weigh-in this week' : 'Last weighed ' + niceDate(use[0].d).toLowerCase()}</small></span><span class="fv-wr"><small>${wk.length > 1 ? '7-day average' : ''}</small>${line}</span></button>`,
    );
  }
  // photos: the newest three, private as ever; Compare opens the photos with before and after
  // not before the link with a coach has been read: loadPhotos asks the server which photos are shared, and with
  // no coach known yet it would mark every photo as not shared
  if (!PHO.list && !fvPhotosAsked && (!coachingOn() || CG.at)) {
    fvPhotosAsked = true;
    loadPhotos().then(() => {
      if (PHO.list && PHO.list.length && S.tab === 'today' && !isCoach() && !sheets.length) render();
    });
  }
  const ph = (PHO.list || []).slice(0, 3).reverse();
  if (ph.length)
    wide.push(
      `<section class="fv-card fv-ph" id="fvPhotos"><div class="fv-hd"><h2>${ic('camera')}Photos</h2><button class="link" data-act="photos">${ph.length > 1 ? 'Compare' : 'Open'}</button></div><div class="fv-phs">${ph.map(p => `<button data-act="photos" aria-label="Progress photo, ${niceDate(p.d)}">${photoUrl(p) ? `<img src="${esc(photoUrl(p))}" alt="">` : '<i></i>'}<small>${midDate(p.d)}</small></button>`).join('')}</div></section>`,
    );
  // the roadmap: the phase and week the coach laid out. Its page is the roadmap thread's (A.roadmapMine);
  // until that is here the tile opens the Coach space, where the roadmap is today.
  const phs =
    coached() && P.co && P.co.phases && P.co.phases.list && P.co.phases.list.length ? phaseDates(P.co.phases) : [];
  if (phs.length) {
    const now = phs.find(p => tk >= p.from && tk <= p.to),
      wkN = now ? Math.floor((pdate(tk).getTime() - pdate(now.from).getTime()) / 6048e5) + 1 : 0,
      wks = now ? Math.max(1, Math.round((pdate(now.to).getTime() - pdate(now.from).getTime() + 864e5) / 6048e5)) : 0,
      f = P.ckForm;
    wide.push(
      `<button class="fv-card fv-rm" data-act="${A.roadmapMine ? 'roadmapMine' : 'coachSpace'}" id="fvRoadmap"><div class="fv-hd"><h2>${ic('flag')}Your roadmap</h2>${ic('chev-r')}</div><div class="fv-segs" aria-hidden="true">${phs.map(p => `<i class="${tk > p.to ? 'done' : p === now ? 'now' : ''}">${p === now ? `<u style="width:${clamp((wkN / wks) * 100, 8, 100)}%"></u>` : ''}</i>`).join('')}</div><div class="between small"><span>${now ? `<b>${esc(now.n)}</b> · week ${wkN} of ${wks}` : 'Between phases today'}</span>${f && f.qs && f.qs.length ? `<span class="muted">Check-in ${WD[f.wd || 0]}</span>` : ''}</div></button>`,
    );
  }
  const chips = [
    ['food', 'Food'],
    ['weight', mineOn() ? 'Body' : 'Weight'],
    ['move', 'Activity'],
    ['train', 'Training'],
  ]
    .concat(
      mineOn()
        ? [
            ['hab', 'Habits'],
            ['ins', 'Insights'],
          ].concat(cyOn() ? [['cyc', 'Cycle']] : [])
        : [],
    )
    .map(([v, l]) => `<button class="chip-b" data-act="fvProg" data-v="${v}">${l}</button>`)
    .join('');
  return `<div class="fv-ph1" id="fvProgress" data-tour="today.progress"><h2>Your progress</h2><button class="link" data-act="tab" data-tab="progress">All of it</button></div>
    ${tiles.length ? `<div class="fv-p2 n${tiles.length}">${tiles.join('')}</div>` : ''}${wide.join('')}
    ${tiles.length || wide.length ? '' : `<p class="small muted fv-none">Weigh in, add a progress photo or connect a watch, and how you are trending shows here.</p>`}
    <div class="chips fv-chips">${chips}</div>`;
}
/* Coming up (Cillian's call, 9 December 2026): the next week at a glance, as a coach's client page has it. The
   training the plan holds, what a coach or a package put on a day, a check-in falling due and a call booked, four
   at most, each opening that day on the calendar. Today's own things are on the tiles above, so it starts tomorrow
   (a call later today is the exception). Habits and daily rehab are left out, or every day would be in it. Drawn
   only with something in it. Reads what the calendar already draws: nothing new is stored or sent. */
function fvComing(tk) {
  const rows = [],
    pl = plan(),
    end = addDays(tk, 7),
    icon = it =>
      it.type === 'coach'
        ? (CAL_KINDS[it.ck] || {}).ic || 'cal'
        : it.type === 'ev'
          ? (PLAN_KINDS[it.k] || PLAN_KINDS.other)[1]
          : it.type === 'pkg'
            ? 'book'
            : it.type === 'rehab'
              ? 'pulse'
              : 'dumbbell';
  for (let k = addDays(tk, 1); k <= end; k = addDays(k, 1))
    for (const it of planFor(k)) {
      if (it.skipped || it.done || it.missed || it.no || it.type === 'act') continue;
      if (it.type === 'rehab' && pl.rehab === 'daily') continue;
      rows.push({ k, tm: it.tm || '', i: icon(it), t: it.t, sub: it.sub || '' });
    }
  const ck = typeof ckNextDue === 'function' ? ckNextDue() : null;
  if (ck && ck.date > tk && ck.date <= end)
    rows.push({ k: ck.date, tm: '', i: 'edit', t: 'Check-in due', sub: 'For ' + fvCoachFirst() });
  if (coached())
    for (const x of CG.slots || []) {
      const at = Date.parse(x.starts_at),
        w = slotWhen(x.starts_at);
      if (x.mine && at > Date.now() && w.d <= end)
        rows.push({
          k: w.d,
          tm: w.tm,
          i: 'chat',
          t: (x.label || 'Call') + ' with ' + fvCoachFirst(),
          sub: x.mins + ' min',
        });
    }
  // a programme with no days of the week given to it lays nothing out: say so, with the way to give it days
  if (!rows.length)
    return activeProg() && !pl.days.length
      ? `<section class="fv-card fv-cu" id="fvComing" data-tour="today.coming"><div class="fv-hd"><h2>${ic('cal')}Coming up</h2></div><button class="fv-cr" data-act="fvDays"><span class="fv-ci">${ic('dumbbell')}</span><span class="grow"><b>Pick your training days</b><small style="white-space:normal">${esc(activeProg().n)} has ${activeProg().days.length} sessions a week. Give them days and they show here and on your calendar.</small></span>${ic('chev-r')}</button></section>`
      : '';
  rows.sort((a, b) => (a.k !== b.k ? (a.k < b.k ? -1 : 1) : (a.tm || '99') < (b.tm || '99') ? -1 : 1));
  const day = k => (k === tk ? 'Today' : k === addDays(tk, 1) ? 'Tomorrow' : WD[wdOf(k)] + ' ' + pdate(k).getDate());
  return `<section class="fv-card fv-cu" id="fvComing" data-tour="today.coming"><div class="fv-hd"><h2>${ic('cal')}Coming up</h2><button class="link" data-act="cal">Calendar</button></div>${rows
    .slice(0, 4)
    .map(
      r =>
        `<button class="fv-cr" data-act="cal" data-date="${r.k}" aria-label="${esc(niceDate(r.k) + ': ' + r.t)}"><span class="fv-cd"><b>${esc(day(r.k))}</b>${r.tm ? `<small class="tn">${esc(r.tm)}</small>` : ''}</span><span class="fv-ci">${ic(r.i)}</span><span class="grow"><b class="ell">${esc(r.t)}</b>${r.sub ? `<small class="ell">${esc(r.sub)}</small>` : ''}</span>${ic('chev-r')}</button>`,
    )
    .join(
      '',
    )}${rows.length > 4 ? `<p class="tiny muted fv-cm">And ${rows.length - 4} more this week</p>` : ''}</section>`;
}
/* Join a journey (Cillian's call, 9 December 2026): one strip at the foot of Overview while no journey is under way.
   An invitation from the coach comes first; otherwise a journey of one's own, which nobody else sees. Journeys keep
   their rules: behaviours only, nobody ranked, never with strangers. A journey under way is already a row in To do
   today, so the strip steps aside. "Not now" puts it away on this device. */
function fvJourney() {
  const inv =
    coached() && typeof grcList === 'function'
      ? grcList().filter(g => g.state === 'asked' && grcIsJ(g) && !g.closed)
      : [];
  if (inv.length)
    return `<div class="pstrip fv-jr" id="fvJourney"><button class="grow fv-jg" data-act="grInvite" data-id="${esc(inv[0].id)}">${ic('flag')}<span class="grow" style="min-width:0"><b>Join ${esc(inv[0].name)}</b><small style="white-space:normal">${esc(fvCoachFirst())} invited you. Join under a name you choose. Nobody is ranked.</small></span>${ic('chev-r')}</button></div>`;
  if (typeof myJrOn !== 'function' || !myJrOn() || LS.get('ember:fvJrNo')) return '';
  const live =
    myJrLive().length ||
    (typeof grcList === 'function' && grcList().some(g => g.state === 'joined' && grcIsJ(g) && !g.closed));
  if (live) return '';
  // one invitation to travel at a time: an Ember challenge on offer or under way speaks first
  if (typeof ecStrip === 'function' && (ecStrip() || ecLive().length)) return '';
  return `<div class="pstrip fv-jr" id="fvJourney"><button class="grow fv-jg" data-act="myJrNew">${ic('flag')}<span class="grow" style="min-width:0"><b>Join a journey</b><small style="white-space:normal">Travel the Wild Atlantic Way or another Irish or UK route by keeping your habits. Just you, nobody ranked.</small></span>${ic('chev-r')}</button><button class="icon-btn" data-act="fvJrNo" aria-label="Not now">${ic('x')}</button></div>`;
}
// Coming up asks for training days: the calendar's own settings sheet.
A.fvDays = () => A.calSet();

A.fvJrNo = () => {
  LS.set('ember:fvJrNo', 1);
  render();
};
A.fvProg = ({ v }) => {
  S.pv = v || 'food';
  A.tab({ tab: 'progress' });
  if (typeof segShow === 'function') segShow();
};
/* Overview opens on today, always: another day's diary is in Nutrition and the calendar is in More */
function viewOverview() {
  const tk = today(),
    d = S.days[tk] || day(),
    t = totals(d),
    z = zone(d);
  warmDay(addDays(tk, -1));
  const banner =
      Store.mode === 'local'
        ? authConfigured()
          ? `<div class="banner" data-act="signIn" role="button" tabindex="0">${ic('lock')}<span>Saved on this device only. Sign in to keep your diary safe and use it on your other devices.</span></div>`
          : `<div class="banner">${ic('lock')}<span>Saved on this device only.</span></div>`
        : '',
    nx = nextUp(d, t, z),
    // the session has a tile of its own here, with Start on it
    next = nx && nx.i === 'dumbbell' && fvSession(tk) ? null : nx,
    note = noteCard(),
    know = note || insightStrip(),
    name = fvFirst();
  return `${banner}
  <div class="fv-h" id="fvHead"><button class="fv-date" data-act="cal" aria-label="${esc(pdate(tk).toLocaleDateString('en-IE', { weekday: 'long', day: 'numeric', month: 'long' }))}. Open the calendar">${esc(pdate(tk).toLocaleDateString('en-IE', { weekday: 'long', day: 'numeric', month: 'long' }))}${ic('chev-r')}</button><h1>${name ? 'Hi, ' + esc(name) : 'Today'}</h1></div>
  ${cyLine(tk)}
  ${nextCard(next, true)}${tuStrip()}${ecStrip()}
  ${fvTargets(tk, t, z)}${ownTargetsNote()}
  ${fvNutrition(t, z)}
  ${foodTodayCard()}
  ${coBox()}
  ${planStrip(tk)}
  ${todoCard()}${calTodayCard()}${pulseCard()}${pkgTodayCard()}${cmtNotes('day', tk)}
  ${fvWorkout(tk)}
  ${exerciseCard(d, t)}${svSection(d)}
  ${P.fast && P.fast.on ? `<div class="trks q fv-fast">${fastTile(trackerTiles(d, t, false).tile)}</div>` : ''}
  ${fvComing(tk)}
  ${fvProgress(tk)}
  ${fvJourney()}
  ${hkNudge()}${weekReviewCard()}${know}`;
}

/* ================= quick add ================= */
/* what comes in by itself, so nobody logs it twice */
function qaSyncLine() {
  const from = [hkOn() ? hkName() : '', whOn() ? 'WHOOP' : ''].filter(Boolean);
  return from.length
    ? `<p class="qa-sync">${ic('link')}<span>Steps, sleep and workouts come in on their own from <b>${esc(from.join(' and '))}</b>. Add here only what your watch can't see.</span></p>`
    : `<button class="qa-sync" data-act="qaGo" data-to="openConnections">${ic('link')}<span>Connect a watch or a health app and steps, sleep and workouts come in on their own.</span>${ic('chev-r')}</button>`;
}
A.quickAdd = () => {
  const tile = (to, icon, label) =>
    `<button class="qa-t" data-act="qaGo" data-to="${to}"><span>${ic(icon)}</span>${label}</button>`;
  openSheet(
    `${sh('Add')}<div class="sheet-b" id="quickAdd"><div class="qa-g">${tile('activity', 'dumbbell', 'Activity')}${tile('add', 'fork', 'Meal')}${tile('waterSheet', 'drop', 'Water')}${tile('caf', 'cup', 'Caffeine')}${tile('photos', 'camera', 'Photos')}${tile('body', 'scale', 'Body stats')}${tile('sleep', 'moon', 'Sleep')}${tile('habit', 'check', 'Habit')}</div>
    <div class="qa-more"><button class="link" data-act="qaGo" data-to="fast">Fasting timer</button>${cyOn() ? `<button class="link" data-act="qaGo" data-to="cycle">Cycle</button>` : ''}</div>
    ${qaSyncLine()}</div>`,
  );
};
A.qaGo = ({ to }) => {
  closeSheet();
  const tk = today();
  if (to === 'workout') return WK ? A.wkResume() : activeProg() ? A.tab({ tab: 'train' }) : A.quickStart();
  // one Activity tile for anything that is movement (Cillian and Peter, 9 December 2026): a session in Ember,
  // or cardio and anything else done away from it
  if (to === 'activity') {
    const row = (go, icon, n, s) =>
      `<button class="res" data-act="qaGo" data-to="${go}"><span class="n">${ic(icon)} ${n}</span><span class="s">${s}</span></button>`;
    return openSheet(
      `${sh('Add activity')}<div class="sheet-b" id="qaActivity"><div class="list">${row('workout', 'dumbbell', WK ? 'Back to your session' : activeProg() ? "Today's workout" : 'Start a workout', WK ? 'The one you have under way' : 'Sets and reps, logged as you train')}${row('addExercise', 'pulse', 'Cardio or anything else', 'A run, a class, a match, a walk: what it was and how long')}</div></div>`,
    );
  }
  if (to === 'add') return openAdd({});
  if (to === 'body') return mineOn() ? A.pgBody() : A.addWeight();
  if (to === 'sleep') return A.bodyType({ date: tk });
  if (to === 'habit') return allHabits().some(h => isDue(h, tk)) ? A.ldOpen({}) : A.myHabitsEdit();
  if (to === 'fast') return P.fast && P.fast.on ? A.fastSheet() : A.fastOn();
  if (to === 'cycle') return A.fvProg({ v: 'cyc' });
  if (A[to]) return A[to]({});
};

/* ================= Hub ================= */
/* the check-in on top: feedback to read, a form to fill in, or when the next one is due. Not drawn when the
   coach has set no check-in. The check-in itself, and the feedback page, are the check-ins thread's
   (A.cgCheckin, A.ckFb, ckFbNew). */
function hubCheckin() {
  if (!coached()) return '';
  const who = esc(fvCoachFirst()),
    due = formsDue(),
    last = (CG.cks || []).find(k => k.feedback),
    // the newest reply not yet read (the check-ins thread's ckFbNew() says the same, once it is here)
    fresh = last && last.feedback_at > (P.ckSeen || '') ? last : null,
    f = P.ckForm,
    card = (pill, cls, text, act) =>
      `<button class="hub-ck ${cls}" id="hubCheckin" data-tour="hub.checkin" ${act}><span class="hub-ckh"><b>${ic('edit')}Check-in</b>${pill ? `<span class="pill">${pill}</span>` : ''}</span><span class="hub-ckt">${text}</span></button>`;
  if (fresh)
    return card(
      'Feedback ready',
      'hot',
      `${who} replied to your ${fresh.kind === 'consult' ? 'consultation' : 'check-in'}.`,
      A.ckFb ? `data-act="ckFb" data-id="${esc(fresh.id || '')}"` : 'data-act="myReplies"',
    );
  if (due.length)
    return card(
      'Ready to fill in',
      'hot',
      `${esc(due[0].form.title || FORM_KINDS[due[0].kind])}${due.length > 1 ? ', and ' + (due.length - 1) + ' more' : ''}. ${esc(due[0].note)}`,
      `data-act="cgCheckin" data-kind="${due[0].kind}"`,
    );
  if (f && f.qs && f.qs.length)
    return card(
      '',
      '',
      `Your next check-in is due on ${WD_LONG[f.wd || 0].slice(0, -1)}${f.tm ? ' at ' + f.tm : ''}.${last ? ' Tap to read ' + who + "'s replies again." : ''}`,
      last ? 'data-act="myReplies"' : 'data-act="coachSpace"',
    );
  return '';
}
function viewHub() {
  const tile = (act, attr, icon, title, sub, o = {}) =>
    `<button class="hub-t" data-act="${act}" ${attr}>${o.face ? `<img class="hub-i hub-face" src="${esc(o.face)}" alt="">` : `<span class="hub-i">${ic(icon)}</span>`}${o.n ? `<b class="hub-n">${o.n > 9 ? '9+' : o.n}</b>` : ''}<b>${title}</b><small>${sub}</small>${o.bar != null ? `<span class="fv-bar"><i style="width:${clamp(o.bar * 100, 0, 100)}%"></i></span>` : ''}</button>`;
  const tiles = [],
    co = hasCoach(),
    who = co ? esc(fvCoachFirst()) : '';
  if (co) {
    const un = myUnread(),
      last = myThread().slice(-1)[0];
    tiles.push(
      tile(
        'chat',
        'id="hubMsgs"',
        'chat',
        'Messages',
        last
          ? esc((last.f === 'u' ? 'You: ' : who + ': ') + last.t.slice(0, 60))
          : 'Ask ' + who + ' anything about your plan',
        { n: un, face: photoOk(P.coachPhoto) ? P.coachPhoto : '' },
      ),
    );
    // group chats: one opens straight away, several (or an invitation) open the list
    const gs = grcJoined(),
      asked = grcAsked(),
      gn = grcUnread();
    if (gs.length === 1 && !asked.length)
      tiles.push(
        tile(
          'grClient',
          `data-id="${esc(gs[0].id)}" id="hubGroup"`,
          'users',
          esc(gs[0].name),
          gn ? gn + ' new in the group chat' : gs[0].members + (gs[0].members === 1 ? ' member' : ' members'),
          { n: gn },
        ),
      );
    else if (gs.length || asked.length)
      tiles.push(
        tile(
          'msgHub',
          'id="hubGroup"',
          'users',
          'Group chats',
          asked.length
            ? 'You are invited to ' + esc(asked[0].name)
            : gs.length + ' chats' + (gn ? ' · ' + gn + ' new' : ''),
          { n: gn + asked.length },
        ),
      );
    // journeys: under way, coming up, or an invitation
    for (const g of grcList().filter(x => x.state !== 'declined' && grcIsJ(x) && !x.closed)) {
      const ch = cleanChallenge(g.challenge),
        row = grTodoRows(today()).find(r => r.data && r.data.id === g.id);
      tiles.push(
        g.state === 'asked'
          ? tile(
              'grInvite',
              `data-id="${esc(g.id)}"`,
              'flag',
              esc(g.name),
              'You are invited. Join under a name you choose',
              { n: 1 },
            )
          : tile(
              'grClient',
              `data-id="${esc(g.id)}" data-t="journey"`,
              'flag',
              esc(g.name),
              row
                ? esc(row.title.replace(g.name + ': ', ''))
                : ch
                  ? challengeState(ch, today()) === 'soon'
                    ? 'Starts ' + inDate(ch.start)
                    : challengeState(ch, today()) === 'over'
                      ? 'Finished'
                      : esc(ch.name)
                  : 'A journey',
              row ? { bar: row.ring } : {},
            ),
      );
    }
    // the vault: what the coach sent, with what is new and how far through the lessons
    const lib = (CG.lib || []).filter(it => !pkgHidden().has(it.id)),
      fresh = lib.filter(it => it.id && !it.opened).length,
      runs = pkgMine().filter(r => pkgProgress(r, today()).started),
      pr = runs.length ? pkgProgress(runs[0], today()) : null;
    if (lib.length || runs.length || (S.progs && S.progs.coach))
      tiles.push(
        tile(
          'hubVault',
          'id="hubVault" data-tour="hub.vault"',
          'book',
          'Vault',
          runs.length
            ? esc(runs[0].title) + (pr && pr.of ? ' · ' + pr.done + ' of ' + pr.of : '')
            : fresh
              ? fresh + ' new from ' + who
              : 'What ' + who + ' has sent you',
          { n: fresh, ...(pr && pr.of ? { bar: pr.done / pr.of } : {}) },
        ),
      );
  }
  // journeys of one's own, with a coach or without, and the tile to start one
  // Ember's own challenges, open to everyone (08vm-challenges.js), then journeys of one's own
  tiles.push(...ecTiles(tile));
  tiles.push(...myJrTiles(tile));
  const squads = squadsOn() ? squadsCard() : '';
  return `<div class="nv-h1">Hub</div>
  ${co && CG.coach.status === 'paused' ? `<div class="banner">${ic('lock')}<span>You have stopped sharing. ${who} sees nothing until you share again.</span></div>` : ''}
  ${hubCheckin()}
  ${tiles.length ? `<div class="hub-g" id="hubTiles" data-tour="hub.tiles">${tiles.join('')}</div>` : ''}
  ${
    co
      ? `${myPlanCard()}${cgSlotsBlock()}${payCoachSpace()}
  <section class="nv-card" id="hubCoach">${nvRow('coachSpace', 'users', 'Everything from ' + who, 'Your roadmap, supplements, what they sent and what they can see')}</section>`
      : `<section class="nv-card" id="hubJoin"><div class="nv-hd"><h2>Working with a coach?</h2></div><p class="small muted" style="padding:0 0 8px">Your check-ins, messages, group chats, journeys and everything your coach sends you live here.</p>${coachingOn() ? nvRow('cgJoin', 'users', 'Join your coach', 'With the link or code they sent you') : ''}</section>`
  }
  ${squads}`;
}
/* the vault as a sheet: everything the coach sent, in the Library's own order, with the packages under way */
A.hubVault = () => {
  const who = esc(CG.coach.coach_name);
  openSheet(
    `${sh('Vault')}<div class="sheet-b" id="hubVaultB"><p class="small muted">From ${who}.</p>${fromCoachHtml(P.co || {}, who)}</div>`,
    true,
  );
};

/* ================= More ================= */
function viewMoreNew() {
  const name = P.coachName || P.name || 'You',
    L = levelOf(P.xp),
    st = streak(),
    co = hasCoach(),
    since = co && CG.coach.accepted_at ? MONTHS[new Date(CG.coach.accepted_at).getMonth()] : '',
    own = Store.owner !== false,
    row = (act, icon, title, sub, attr) =>
      `<button class="navrow" data-act="${act}" ${attr || ''}><span class="ni">${ic(icon)}</span><span class="grow"><b>${title}</b><small>${sub}</small></span>${ic('chev-r')}</button>`,
    grp = (title, rows, id) =>
      rows.filter(Boolean).length
        ? `<div class="mgrp"${id ? ` id="${id}"` : ''}>${title ? `<h3>${title}</h3>` : ''}<div class="card mlist">${rows.filter(Boolean).join('')}</div></div>`
        : '',
    conn = [hkOn() ? hkName() : '', whOn() ? 'WHOOP' : '', svOn() ? 'Strava' : ''].filter(Boolean);
  return `<div class="nv-h1">More</div>
    <section class="card mo-me" id="moMe"><button class="pav" data-act="setCoachName" aria-label="Change your name">${esc(initials(name))}</button><div class="grow" style="min-width:0"><h2 class="ell">${esc(name)}</h2><small class="muted ell">${co ? 'Coached by ' + esc(fvCoachFirst()) + (since ? ' · since ' + since : '') : Store.account ? esc(Store.account) : 'Your own diary'}</small></div></section>
    <button class="pstrip mo-q" data-act="tab" data-tab="quests" id="moQuests">${ic('flame', 'fill')}<span class="grow" style="min-width:0"><b>${st.count}-day streak</b><small style="white-space:normal">Level ${L} · ${fmt(P.gems)} gems · quests and awards</small></span>${ic('chev-r')}</button>
    ${grp(
      '',
      [
        row('cal', 'cal', 'Calendar', 'Everything you have done, day by day', 'data-tour="more.cal"'),
        row('exLib', 'dumbbell', 'Exercise library', 'How to do every exercise'),
        row(
          'openConnections',
          'link',
          'Apps and devices',
          conn.length ? esc(conn.join(', ')) : 'Apple Health, Health Connect, WHOOP and more',
        ),
        feedbackOn() ? row('feedback', 'chat', 'Tech support', 'A problem or a question for the Ember team') : '',
        row(
          'stOpen',
          'sliders',
          'Account and settings',
          'Targets, reminders, appearance, privacy',
          'data-tour="more.settings"',
        ),
      ],
      'moMain',
    )}
    ${grp(
      'Your plan',
      [
        row('openTargets', 'target', 'Targets and profile', fmt(P.t.k) + ' kcal, ' + P.t.p + ' g protein'),
        row('photos', 'camera', 'Progress photos', 'Private, with before and after'),
        row(
          'mckList',
          'edit',
          'Your check-ins',
          MCK.list.length
            ? fmPlural(MCK.list.length, 'check-in') + ', private to you'
            : 'Questions you ask yourself, daily, weekly or monthly',
          'data-tour="more.myck"',
        ),
        row('weekReview', 'chart', 'Last week in review', 'Averages, trend and whether your target still fits'),
        row(
          'takeBreak',
          'snow',
          'Take a break',
          onBreak() ? breakLine() : 'Hold your streak while you are away or unwell',
        ),
        row(
          'dailyNote',
          'pen',
          'Daily note',
          P.note && P.note.auto
            ? 'On, ' + (P.note.tone === 'straight' ? 'straight' : 'gentle')
            : 'A few lines each morning from your diary',
        ),
      ],
      'moPlan',
    )}
    ${FEATURES.coach ? grp('People', [coachingOn() ? cgYouRow(row) : '', payYouRow(row)], 'moPeople') : ''}
    ${grp(
      'Ember',
      [
        row('assistant', 'mic', 'Ember AI', 'Talk or type to log, ask and plan'),
        A.tuOpen ? row('tuOpen', 'flag', 'Take the tour', 'A walk round your own screens') : '',
        roadmapOn() ? row('roadmap', 'flag', 'What should Ember build next?', 'Vote, or suggest something') : '',
        row(
          'preview',
          'spark',
          DEMO ? 'Exit the preview' : 'Preview with sample data',
          DEMO ? 'Back to your own data' : 'See Ember with a wearable, a workout and a full week',
        ),
      ],
      'moEmber',
    )}
    ${own && !DEMO && (FEATURES.coach || FEATURES.gym) ? grp('For professionals', [FEATURES.coach ? row('modeGo', 'users', 'Coach view', 'Clients, programmes and messages', 'data-m="coach"') : '', FEATURES.gym ? row('modeGo', 'home', 'Gym view', 'Timetable, bookings and members', 'data-m="gym"') : '']) : ''}`;
}
