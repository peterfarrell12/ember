/* ---------- the everyday app's sections (owner's approval, 5 December 2026, of "Client nav, Train and
   Nutrition: the plan") ----------
   With an account the tab bar is Today, Train, the plus, Nutrition, Progress. Quests opens from the flame in
   the header, as a page with a way back. Train is one page in a fixed order; Nutrition is a new page that
   shows the same day's diary as Today, in more depth, with what is around it. Both only rearrange what the
   app already holds: nothing new is stored, sent to a coach or sent to Ember AI. The device-only tests keep
   the prototype's four tabs and its Train page. */
const navNew = () => guided() && !isCoach() && !isGym();

/* ---------- Quests, from the flame ---------- */
/* a dot on the flame when there is something to collect or to protect: a streak not yet kept today, or
   three quests done and the chest not opened */
function questDot() {
  const tk = today(),
    d = S.days[tk],
    st = streak();
  if (st.atRisk && !onBreak()) return true;
  return !!d && !d.chest && questsFor(tk).every(id => d.q[id]);
}
function questsHead() {
  if (!navNew()) return '';
  return `<div class="nv-back" id="nvQuests"><button class="icon-btn solid" data-act="tab" data-tab="${esc(S.qBack && S.qBack !== 'quests' ? S.qBack : 'today')}" aria-label="Back">${ic('chev-l')}</button><h2>Streak and quests</h2><span class="grow"></span><span class="pill gold" id="nvGems">${ic('gem')} ${fmt(P.gems)} gems</span></div>`;
}

/* ---------- small pieces both pages use ---------- */
const nvRow = (act, icon, title, sub, o = {}) =>
  `<button class="nv-r" data-act="${act}" ${o.attr || ''}><span class="io ${o.cls || ''}">${ic(icon)}</span><span class="grow"><b>${title}</b><small>${sub}</small></span>${o.end || ic('chev-r')}</button>`;
const nvTonnes = kg => (kg >= 1000 ? r1(kg / 1000) + ' t' : fmt(kg) + ' kg');

/* ================= Train ================= */
/* what else is planned for today that is training: the coach's workout or cardio on the day. Each row opens
   the item, and ticks itself when it is logged (calitems). */
function alsoToday(tk) {
  if (typeof calTodayRows !== 'function') return '';
  const rows = calTodayRows(tk).filter(r => (r.ck === 'workout' || r.ck === 'cardio') && r.st !== 'no');
  if (!rows.length) return '';
  return `<div class="nv-also" id="nvAlso">${rows
    .map(
      r =>
        `<button class="nv-al ${r.done ? 'done' : ''}" data-act="calGo" data-id="${esc(r.data.id)}"><span class="tb">${r.done ? ic('check') : ''}</span><span class="grow"><b>${esc(r.title)}</b><small>From ${esc(CG.coach.coach_name || 'your coach')}${r.done ? '. Done' : '. Ticks itself when it is logged'}</small></span>${ic('chev-r')}</button>`,
    )
    .join('')}</div>`;
}
/* lifts in the programme where it is time to add load: every set reached the top of the range last time,
   or the coach raised it. The same suggestion the session opens with. */
function readyToGoUp(p) {
  if (!p) return [];
  const seen = new Set(),
    out = [];
  for (const dy of p.days)
    for (const it of dy.items) {
      if (seen.has(it.ex)) continue;
      seen.add(it.ex);
      const s = suggest(it),
        L = TR.lifts[it.ex];
      if (!s.tip || s.w === '' || !L || !L.last) continue;
      const was = Math.max(0, ...L.last.map(x => x[0]).filter(w => w > 0));
      if (!(s.w > was)) continue;
      out.push({
        ex: it.ex,
        was,
        to: s.w,
        why: s.coach ? s.tip.replace(/ to [\d.]+ kg\.$/, '') : 'Top of the range on every set last time',
      });
    }
  return out.slice(0, 3);
}
function nvWeekCard(tk, p) {
  const ws = weekStart(tk),
    wk = TR.sess.filter(s => s.d >= ws),
    tr = wk.filter(s => s.kind === 'train');
  if (!TR.sess.length) return '';
  const st = (v, l) => `<div><b class="tn">${v}</b><span>${l}</span></div>`;
  const mg = {};
  tr.forEach(s => Object.entries(s.mg || {}).forEach(([g, n]) => (mg[g] = (mg[g] || 0) + n)));
  const mgs = LIFT_GROUPS.map(g => [g, mg[g] || 0]),
    mx = Math.max(12, ...mgs.map(x => x[1])),
    up = readyToGoUp(p);
  return `<section class="nv-card" id="nvWeek"><div class="nv-hd"><h2>This week</h2><button class="link" data-act="trainStats">Trends</button></div>
    ${
      !wk.length
        ? ''
        : `<div class="nv-s4">${st(tr.length + (p ? ' of ' + p.days.length : ''), tr.length === 1 && !p ? 'Session' : 'Sessions')}${st(fmt(wk.reduce((s, x) => s + (x.sets || 0), 0)), 'Sets')}${st(nvTonnes(wk.reduce((s, x) => s + (x.vol || 0), 0)), 'Lifted')}${st(
            wk.reduce((s, x) => s + (x.prs || 0), 0),
            'Records',
          )}</div>`
    }
    ${mgs.some(x => x[1]) ? `<div class="nv-g">Sets by muscle group</div><div class="nv-mg">${mgs.map(([g, n]) => `<div><span>${GROUPS[g]}</span><i><u class="${n >= 10 ? '' : 'lo'}" style="width:${(n / mx) * 100}%"></u></i><em class="tn">${n}</em></div>`).join('')}</div>` : ''}
    ${up.length ? `<div class="nv-g">Ready to go up</div>${up.map(u => `<button class="nv-r plain" data-act="exInfo" data-id="${esc(u.ex)}"><span class="grow"><b>${esc(exn(u.ex))}</b><small>${esc(u.why)}</small></span><span class="v tn">${u.was} kg <b class="nv-up">to ${u.to} kg</b></span></button>`).join('')}` : ''}
    ${!wk.length ? `<p class="small muted" style="padding:4px 0 6px">Nothing trained yet this week.</p>` : ''}</section>`;
}
/* the programme, a row for each of its days: done this week, next, or still to come */
function nvProgCard(tk, p) {
  if (!p) return '';
  const ws = weekStart(tk),
    n = p.days.length,
    at = P.prog.at % n,
    wkN = Math.floor(P.prog.at / n) + 1,
    wk = TR.sess.filter(s => s.d >= ws && s.kind === 'train'),
    used = new Set(),
    nx = nextTrainDate(),
    didToday = wk.some(s => s.d === tk);
  const rows = p.days
    .map((dy, i) => {
      const s = wk.find(x => !used.has(x.id) && (x.pd === i || (x.pd === undefined && x.n === dy.n)));
      if (s) used.add(s.id);
      const sets = dy.items.reduce((a, it) => a + (it.sets || 0), 0);
      if (s)
        return nvRow(
          'sessView',
          'check',
          esc(dy.n),
          `${s.d === tk ? 'Today' : s.d === addDays(tk, -1) ? 'Yesterday' : WDL[wdOf(s.d)]}. ${s.dur ? s.dur + ' min, ' : ''}${s.sets} sets${s.prs ? ', ' + s.prs + (s.prs === 1 ? ' record' : ' records') : ''}`,
          {
            cls: 'ok',
            attr: `data-id="${esc(s.id)}"`,
            end: '<span class="v">Done</span>',
          },
        );
      const next = i === at;
      return nvRow(
        'progView',
        'dumbbell',
        esc(dy.n),
        `${next ? (nx === tk && !didToday ? 'Today' + (plan().tm ? ' at ' + plan().tm : '') : nx ? midDate(nx) : 'Next') + '. ' : ''}${dy.items.length} exercises, ${sets} sets, about ${estMin(dy.items)} min`,
        {
          cls: next ? 'now' : '',
          attr: `data-id="${esc(p.id)}"`,
          end: next ? '<span class="v nv-next">Next</span>' : '',
        },
      );
    })
    .join('');
  const rule = typeof ruleWords === 'function' ? ruleWords(p.rule) : '',
    by = coachProgBy(p);
  return `<section class="nv-card" id="nvProg"><div class="nv-hd"><h2>Your programme</h2><span>${esc(p.n)}${p.weeks ? (wkN > p.weeks ? ', block complete' : ', week ' + wkN + ' of ' + p.weeks) : ''}</span></div>
    ${rows}
    ${by || rule ? `<p class="tiny muted" style="padding:8px 0 0">${by ? 'From ' + esc(by) + '. ' : ''}${rule ? esc(rule.charAt(0).toUpperCase() + rule.slice(1)) + '.' : ''}</p>` : ''}
    <div class="nv-lk"><button data-act="progView" data-id="${esc(p.id)}">Whole programme</button><button data-act="cal">Training days</button><button data-act="progs">Change</button></div></section>`;
}
/* a programme the coach gave says so */
function coachProgBy(p) {
  return p && p.src === 'coach' && hasCoach() ? CG.coach.coach_name || 'your coach' : '';
}
/* sessions trained in Ember and activities logged or sent by a device, newest first */
function nvHistAll() {
  const acts = P.xlog
    .filter(x => !TR.sess.some(s => s.d === x.d && s.n === x.n))
    .map(x => ({ act: 1, d: x.d, n: x.n, min: x.min, k: x.k, kind: 'move' }));
  return TR.sess.concat(acts).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
}
const nvHistRow = s =>
  s.act
    ? `<button class="entry" data-act="goDate" data-date="${s.d}"><span class="n">${esc(s.n)}</span><span class="k muted small">${s.min ? s.min + ' min' : ''}</span><span class="s">${niceDate(s.d)}${s.k ? ' · about ' + fmt(s.k) + ' kcal' : ''}</span></button>`
    : `<button class="entry" data-act="sessView" data-id="${s.id}"><span class="n">${esc(s.n)}</span><span class="k muted small">${s.dur ? s.dur + ' min' : ''}</span><span class="s">${niceDate(s.d)} · ${s.sets} sets${s.im && s.im !== 'Another app' ? ' · ' + esc(s.im) : ''}${s.vol ? ' · ' + fmt(s.vol) + ' kg' : ''}${s.prs ? ' · ' + s.prs + ' record' + (s.prs === 1 ? '' : 's') : ''}</span></button>`;
function nvHistCard() {
  const all = nvHistAll();
  if (!all.length) return ''; // nothing drawn with nothing in it (Cillian's P16): it appears with the first session
  return `<section class="nv-card" id="nvHist"><div class="nv-hd"><h2>History</h2>${all.length > 3 ? `<button class="link" data-act="trHistory">All ${all.length}</button>` : ''}</div>
    ${all.length ? all.slice(0, 3).map(nvHistRow).join('') : `<p class="empty">Finished sessions and logged activities are listed here.</p>`}</section>`;
}
/* every session and activity, by month, with a filter by kind and a search by name */
let TH = { k: '', q: '' };
const TH_KINDS = [
  ['', 'All'],
  ['train', 'Strength'],
  ['cond', 'Conditioning'],
  ['rehab', 'Rehab'],
  ['move', 'Activities'],
];
A.trHistory = () => {
  TH = { k: '', q: '' };
  openSheet(
    `${sh('Training history')}<div class="sheet-b"><input class="inp" id="thQ" type="search" placeholder="Search by name" data-on="thIn" autocomplete="off"><div class="chips" id="thK"></div><div id="thBody"></div></div>`,
    true,
  );
  thDraw();
};
function thDraw() {
  const el = $('#thBody');
  if (!el) return;
  $('#thK').innerHTML = TH_KINDS.map(
    ([k, l]) => `<button class="chip-b" data-act="thKind" data-k="${k}" aria-pressed="${TH.k === k}">${l}</button>`,
  ).join('');
  const q = TH.q.trim().toLowerCase(),
    list = nvHistAll().filter(s => (!TH.k || s.kind === TH.k) && (!q || String(s.n).toLowerCase().includes(q)));
  if (!list.length)
    return void (el.innerHTML = `<p class="empty">Nothing here${q || TH.k ? ' for that' : ' yet'}.</p>`);
  let html = '',
    mon = '';
  for (const s of list.slice(0, 300)) {
    const m = s.d.slice(0, 7);
    if (m !== mon) {
      if (mon) html += '</section>';
      const n = list.filter(x => x.d.slice(0, 7) === m).length;
      html += `<div class="grp">${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)} · ${n}</div><section class="card">`;
      mon = m;
    }
    html += nvHistRow(s);
  }
  el.innerHTML = html + '</section>';
}
A.thKind = ({ k }) => {
  TH.k = k || '';
  thDraw();
};
I.thIn = el => {
  TH.q = el.value;
  thDraw();
};
let nvRtAll = false;
A.nvRoutines = () => {
  nvRtAll = true;
  render();
};
function nvRecoverCard(tk) {
  const on = TR.rehab && rehabPlan(TR.rehab.id);
  return `${on ? rehabCard(tk) : ''}<section class="nv-card" id="nvRecover"><div class="nv-hd"><h2>${on ? 'Recovery routines' : 'Recovery and rehab'}</h2><span>Guided, with a timer</span></div>
    ${ROUTINES.slice(0, nvRtAll ? 99 : 3)
      .map(r =>
        nvRow('routine', 'clock', esc(r.n), `${esc(r.about)} ${Math.round(rtTotal(r) / 60)} min`, {
          attr: `data-id="${esc(r.id)}"`,
        }),
      )
      .join('')}
    ${!nvRtAll && ROUTINES.length > 3 ? `<div class="nv-lk"><button data-act="nvRoutines">All ${ROUTINES.length} routines</button></div>` : ''}
    ${on ? '' : nvRow('rehabList', 'shield', 'Start a rehab plan', "Staged plans for hips, knees, ankles, backs and shoulders, or load your physio's")}</section>`;
}
function nvLibCard() {
  return `<section class="nv-card" id="nvLib"><div class="nv-hd"><h2>Library</h2></div>
    ${nvRow('exLib', 'book', 'Exercises', 'How to do each one, with your numbers and records')}
    ${nvRow('progs', 'copy', 'Programmes', 'Ember’s plans, your own' + (AI.sample ? ', or have Ember AI build one' : ''))}
    ${raceRow()}
    ${nvRow('importDiary', 'upload', 'Bring your training from another app', TR.imp ? fmt(TR.imp.n) + ' sessions brought in' : 'Hevy, Strong, Fitbod, FitNotes and others')}
    ${coached() ? nvRow('coachSpace', 'users', 'From ' + esc(CG.coach.coach_name || 'your coach'), 'What your coach has set and sent you') : ''}</section>`;
}
function viewTrainNew() {
  const tk = today(),
    p = activeProg();
  return `${trainWeek(tk, p)}${fitTargets(tk)}${trainHero(tk, p)}${raceCard()}
  <div class="nv-3"><button class="nv-t" data-act="quickStart">${ic('bolt')}Quick workout</button><button class="nv-t" data-act="addExercise">${ic('pulse')}Log activity</button><button class="nv-t" data-act="timer">${ic('timer')}Timer</button></div>
  ${nvWeekCard(tk, p)}${nvProgCard(tk, p)}${nvHistCard()}${nvRecoverCard(tk)}${nvLibCard()}`;
}

/* ================= Nutrition =================
   The Nutrition tab (owner's approval, 8 December 2026, piece P3 of "Cillian's first feedback: the plan for coach
   and client"): the week and the streak, the day's calories and macros, the diary by meal, then tiles for
   Recipes, AI recipes, Menus of the week, the Shopping list and Supplements. Every way to log a food lives inside
   the meal (the plus opens the Add sheet named for it). The diary is one diary: the same entries Overview's tile
   counts, opened and changed by the same actions. A meal on the coach's plan that is not logged yet sits in its
   meal's row with one tap to log it. Nothing new is stored or sent. */

/* the week, Monday to Sunday, a circle a day, with the streak beside it */
function nvStreak() {
  const tk = today(),
    ws = weekStart(tk),
    st = streak();
  const days = WD.map((w, i) => {
    const k = addDays(ws, i),
      h = P.hist[k],
      logged = !!(h && h.n > 0 && !h.im),
      cov = !logged && hasDay(k) && k <= tk,
      cls = k > tk ? 'fut' : logged ? 'on' : cov ? 'cov' : k === tk ? 'now' : 'miss';
    return `<button class="nv-wd ${cls}${k === S.date ? ' sel' : ''}" data-act="goDate" data-date="${k}" ${k > tk ? 'disabled' : ''} aria-label="${niceDate(k)}: ${logged ? 'logged' : cov ? 'covered' : k > tk ? 'still to come' : 'nothing logged'}"><span>${w[0]}</span><i>${logged ? ic('check') : cov ? ic('snow') : ''}</i></button>`;
  }).join('');
  return `<section class="nv-card nv-st" id="nvStreak"><div class="nv-wk">${days}</div><button class="nv-fl${st.count ? '' : ' off'}" data-act="tab" data-tab="quests" aria-label="${st.count ? st.count + ' day streak' : 'No streak yet'}. Open streak and quests">${ic('flame', 'fill')}<b class="tn">${st.count}</b><small>${st.count === 1 ? 'day' : 'days'}</small></button></section>`;
}
/* calories left, eaten against target, and protein, carbs and fat; the rest of the label folds under More figures */
function nvDayCard(d, t, z) {
  const left = r0(z.b - t.k),
    isToday = d.date === today(),
    open = !!LS.get('ember:nvMore'),
    fiT = P.t.fi || FIBRE_GUIDE,
    salt = (t.na * 2.5) / 1000;
  const mac = (l, cur, goal, col) =>
      `<div><span>${l}</span><i><u style="width:${clamp(goal ? (cur / goal) * 100 : 0, 0, 100)}%;background:${col}"></u></i><em class="tn">${r0(cur)} / ${r0(goal)} g</em></div>`,
    br = (l, cur, goal, col, unit = 'g', ref) =>
      `<div><span>${l}</span><i><u style="width:${clamp(goal ? (cur / goal) * 100 : 0, 0, 100)}%;background:${col}"></u></i><em class="tn">${cur}${ref ? '' : ' / ' + goal} ${unit}</em></div>`;
  return `<section class="nv-card nv-cal" id="nvDay"><div class="nv-big"><span><b class="tn">${fmt(Math.abs(left))}</b> ${left >= 0 ? 'kcal left' : 'kcal over'}</span><small class="tn">${fmt(r0(t.k))} eaten · ${fmt(z.b)}</small></div>
    <div class="nv-bar"><i class="${t.k > z.hi ? 'over' : ''}" style="width:${clamp(z.b ? (t.k / z.b) * 100 : 0, 0, 100)}%"></i></div>
    <div class="nv-m3">${mac('Protein', t.p, P.t.p, 'var(--m-p)')}${mac('Carbs', t.c, P.t.c, 'var(--m-c)')}${mac('Fat', t.f, P.t.f, 'var(--m-f)')}</div>
    <button class="nv-more" data-act="nvMore" aria-expanded="${open}">${open ? 'Fewer figures' : 'More figures'}${ic('chev-d')}</button>
    ${
      open
        ? `<div class="nv-mg nv-nr" id="nvMoreBox">${br('Fibre', r0(t.fi), fiT, 'var(--good)')}${br('Sugars', r0(t.su), P.t.su || 90, 'var(--muted)', 'g', 1)}${br('Saturates', r0(t.sf), P.t.sf || 20, 'var(--muted)', 'g', 1)}${br('Salt', r1(salt), P.t.sa || 6, 'var(--muted)', 'g', 1)}${br('Water', r1((d.w || 0) / 1000), r1(P.t.w / 1000), 'var(--ice)', 'l')}</div>
    <div class="nv-lk"><button data-act="dayNut">Vitamins, minerals and the full label${isToday ? '' : ' for that day'}</button></div>`
        : ''
    }</section>`;
}
A.nvMore = () => {
  LS.set('ember:nvMore', !LS.get('ember:nvMore'));
  render();
};
/* the coach's plan for the day on the screen: the meals of it not logged yet, by meal */
function nvPlanned() {
  if (typeof mpCur !== 'function' || !hasCoach() || LENS || isCoach()) return null;
  const it = mpCur(S.date);
  if (!it) return null;
  const at = planDayAt(it.body, it.start, S.date);
  if (at.state !== 'on' || !it.body.days[at.i].meals.length) return null;
  const es = day().e;
  return {
    it,
    i: at.i,
    sv: mpSv(it, at.i, S.date),
    rows: mpShown(it, at.i, S.date).filter(r => !slotLogged(r.x, es)),
  };
}
/* the diary by meal: each meal a row with what is in it and its calories, and a plus (or Log, when it is empty).
   A meal with food in it opens to every food with its amount, where its figures come from and its protein,
   carbohydrate and fat. Which meals are open is kept on this device. */
function nvDiary(d) {
  const tm = ts => {
      const x = new Date(ts);
      return isNaN(+x) ? '' : pad(x.getHours()) + ':' + pad(x.getMinutes());
    },
    shut = LS.get('ember:nvShut') || {},
    plan = nvPlanned();
  const meals = Object.keys(MEALS)
    .map(m => {
      const es = d.e.filter(e => e.m === m),
        sum = f => r0(es.reduce((s, e) => s + (e[f] || 0), 0)),
        first = es.length ? Math.min(...es.map(e => e.t || 0).filter(Boolean)) : 0,
        us = es.length ? [] : usuals(m, 2, 2),
        name = MEALS[m].toLowerCase(),
        open = es.length && !shut[m],
        pl = plan ? plan.rows.filter(r => r.y.m === m) : [],
        what = es.length
          ? esc(es.map(e => e.n).join(', '))
          : us.length
            ? 'Nothing logged yet. Usually ' + esc(us.map(u => u.n).join(', '))
            : 'Nothing logged yet';
      return `<div class="nv-ml${open ? ' open' : ''}" data-meal="${m}"><div class="nv-mlh"><button class="grow nv-mlb" data-act="${es.length ? 'nvMeal' : 'add'}" data-meal="${m}" ${es.length ? `aria-expanded="${!!open}"` : ''}><h3>${MEALS[m]}</h3><small class="ell">${what}</small></button>
        ${es.length ? `<span class="mc"><b class="tn">${fmt(sum('k'))}</b><i>kcal</i></span><button class="ml-add" data-act="add" data-meal="${m}" aria-label="Add to ${name}">${ic('plus')}</button>` : `<button class="btn sm nv-log" data-act="add" data-meal="${m}" aria-label="Log ${name}">Log</button>`}</div>
        ${pl
          .map(
            ({ y, xi }) =>
              `<div class="nv-pl"><span class="grow"><small>On your plan</small><b class="ell">${esc(y.n)}</b></span><span class="tn small muted">${fmt(y.k * plan.sv)} kcal</span><button class="btn sm ghost" data-act="mpLogT" data-id="${plan.it.id}" data-i="${plan.i}" data-x="${xi}" aria-label="Log ${esc(y.n)}">Log</button></div>`,
          )
          .join('')}
        ${
          open
            ? `<div class="nv-in"><div class="nv-mt tn"><span>${first && isFinite(first) ? 'Logged ' + tm(first) + ' · ' : ''}P ${sum('p')} · C ${sum('c')} · F ${sum('f')}</span><button class="icon-btn" data-act="mealMenu" data-meal="${m}" aria-label="${MEALS[m]} options">${ic('more', 'fill')}</button></div>${es
                .map(
                  e =>
                    `<button class="nv-e" data-act="editEntry" data-id="${e.id}"><span class="grow"><b>${esc(e.n)}</b><small>${srcBadge(e.src)}<span class="ell">${esc([e.b, e.u || (e.g ? e.g + ' g' : '')].filter(Boolean).join(' · '))}</span></small></span><span class="mc"><b class="tn">${fmt(e.k)}</b><small class="tn">P ${r0(e.p)} · C ${r0(e.c)} · F ${r0(e.f)}</small></span></button>${cmtNotes('meal', e.id)}`,
                )
                .join('')}</div>`
            : ''
        }</div>`;
    })
    .join('');
  return `<section class="nv-card nv-diary" id="nvDiary"><div class="nv-hd"><h2>Food</h2>${d.e.length ? `<button class="link" data-act="copyTo">Copy this day</button>` : `<span>Tap a meal to log it</span>`}</div>${meals}
  ${plan ? `<div class="nv-plan" id="nvPlan"><button class="grow" data-act="mpOpen" data-id="${plan.it.id}">${ic('cal')}<span class="ell">${esc(plan.it.title)}, from ${esc(CG.coach.coach_name || 'your coach')}${plan.sv !== 1 ? '. Sized to your target: an estimate' : ''}</span></button>${plan.rows.length > 1 ? `<button class="btn sm ghost" data-act="mpLogDayT" data-id="${plan.it.id}" data-i="${plan.i}">Log the rest</button>` : ''}</div>` : ''}</section>`;
}
A.nvMeal = ({ meal }) => {
  const shut = LS.get('ember:nvShut') || {};
  shut[meal] = !shut[meal];
  LS.set('ember:nvShut', shut);
  render();
};
/* the five tiles under the diary; a tile with nothing behind it is not drawn */
function nvTiles() {
  const cards = cbCards(),
    left = shopLeft(),
    coachMenu = typeof mpMineNow === 'function' ? mpMineNow() : null,
    tile = (act, icon, t, sub, id, data = '') =>
      `<button class="nv-k" data-act="${act}" id="${id}" ${data}>${ic(icon)}<span><b>${t}</b><small>${sub}</small></span></button>`,
    ts = [
      tile(
        'cbOpen',
        'book',
        'Recipes',
        cards.length ? (cards.length === 1 ? 'One recipe' : cards.length + ' recipes') : 'Build once, log in a tap',
        'nvRecipes',
      ),
    ];
  if (AI.sample)
    ts.push(
      typeof A.airOpen === 'function'
        ? tile('airOpen', 'spark', 'AI recipes', 'From what you have', 'nvAir')
        : tile('ideas', 'spark', 'AI recipes', 'What fits today', 'nvAir'),
    );
  if (typeof A.mpMine === 'function' && coachMenu)
    ts.push(tile('mpMine', 'cal', 'Menus', esc(coachMenu.title), 'nvMenus'));
  else if (coachMenu)
    ts.push(tile('mpOpen', 'cal', 'Menus', esc(coachMenu.title), 'nvMenus', `data-id="${coachMenu.id}"`));
  else if (AI.sample)
    ts.push(
      tile(
        'mealPlan',
        'cal',
        'Menus',
        P.mp && P.mp.days ? 'Planned ' + niceDate(P.mp.d).toLowerCase() : 'This week’s meals',
        'nvMenus',
      ),
    );
  ts.push(
    tile(
      'shopOpen',
      'bag',
      'Shopping list',
      left ? (left === 1 ? 'One thing to get' : left + ' things to get') : 'Empty',
      'nvShop',
    ),
  );
  // supplements from the coach (08wo-supps.js, where that is part of the app)
  // eslint-disable-next-line no-undef -- part of the app once the supplements work is merged; until then not drawn
  if (A.suppPage && typeof suppStacks === 'function' && suppStacks().length)
    ts.push(
      tile(
        'suppPage',
        'leaf',
        'Supplements',
        'From ' + esc((CG.coach && CG.coach.coach_name) || 'your coach'),
        'nvSupps',
      ),
    );
  return `<div class="nv-2 nv-tiles${ts.length % 2 ? ' odd' : ''}" id="nvKitchen">${ts.join('')}</div>`;
}
/* this week against target: a bar a day, the averages, and one sentence made by counting */
function nvFoodWeek() {
  const tk = today(),
    ws = weekStart(tk),
    keys = WD.map((_, i) => addDays(ws, i)),
    hs = keys.map(k => P.hist[k]),
    // today is still open, so it is drawn but not judged or averaged until there is something in it
    done = keys.map((k, i) => (hs[i] && hs[i].n > 0 && k <= tk ? hs[i] : null)),
    full = done.filter((h, i) => h && keys[i] < tk),
    use = full.length ? full : done.filter(Boolean),
    avg = f => (use.length ? use.reduce((s, h) => s + (h[f] || 0), 0) / use.length : 0),
    bud = h => P.t.k + (P.exAdd && h ? h.ex || 0 : 0),
    mx = Math.max(P.t.k * 1.25, ...hs.map(h => (h && h.k) || 0)),
    st = (v, l) => `<div><b class="tn">${v}</b><span>${l}</span></div>`;
  // no bars and averages of nothing (P16): the card is drawn from the week's first day with food
  if (!use.length) return '';
  const cls = h => (h.k > bud(h) * 1.08 ? 'o' : h.k >= bud(h) * 0.9 ? '' : 'u'),
    zone = full.filter(h => cls(h) === '').length,
    over = keys.filter((k, i) => done[i] && k < tk && cls(done[i]) === 'o').map(k => WDL[wdOf(k)]),
    gap = r0(P.t.p - avg('p'));
  const say = !full.length
    ? 'Today is the first day logged this week. A day is measured against your target once it is over.'
    : [
        over.length
          ? (over.length > 2
              ? over.length + ' days were'
              : over.join(' and ') + (over.length === 1 ? ' was' : ' were')) + ' over.'
          : full.length
            ? 'No day over so far.'
            : '',
        gap > 5
          ? `Protein is ${gap} g a day short of target.`
          : gap < -5
            ? `Protein is ${-gap} g a day above target.`
            : 'Protein is on target.',
      ]
        .filter(Boolean)
        .join(' ');
  return `<section class="nv-card" id="nvFoodWeek"><div class="nv-hd"><h2>This week</h2><button class="link" data-act="nvFoodTrends">All food trends</button></div>
    <div class="nv-wb" style="--t:${(P.t.k / mx).toFixed(3)}">${keys
      .map((k, i) => {
        const h = k <= tk && hs[i] && hs[i].n > 0 ? hs[i] : null;
        return `<button data-act="goDate" data-date="${k}" ${k > tk ? 'disabled' : ''} aria-label="${niceDate(k)}: ${h ? fmt(h.k) + ' kcal' : 'nothing logged'}"><span class="b"><i class="${h ? cls(h) : 'n'}" style="height:${h ? Math.max(4, (h.k / mx) * 100) : 0}%"></i></span><span class="${k === S.date ? 'sel' : ''}">${WD[i][0]}</span></button>`;
      })
      .join('')}</div>
    <div class="nv-s4">${st(use.length ? fmt(r0(avg('k'))) : '0', 'Avg kcal')}${st(r0(avg('p')) + ' g', 'Avg protein')}${st(full.length ? zone + ' of ' + full.length : 'n/a', 'In zone')}${st(done.filter(Boolean).length + ' of 7', 'Days logged')}</div>
    <p class="tiny muted" style="padding:6px 0 2px">${say}</p></section>`;
}
A.nvFoodTrends = () => {
  S.pv = 'food';
  A.tab({ tab: 'progress' });
};
/* Fluids: water and caffeine side by side under the calories card, one tap each (Cillian's call, 9 December
   2026). They were rows at the foot of Targets and tools. Water adds 250 ml, caffeine the drink logged most often;
   each heading opens its own sheet for any other amount or drink. Both are on the day shown, as the rest of the page. */
function nvFluids(d) {
  const isT = d.date === today(),
    w = d.w || 0,
    wt = P.t.w || 2000,
    cf = cafOf(d).reduce((s, c) => s + c.mg, 0),
    cmax = P.t.caf || CAF_MAX,
    bed = cf ? r0(cafLevel(cafDoses(d.date), bedTime(d.date))) : 0,
    dr = usualDrink(),
    half = (act, attr, icon, name, val, of, pc, col, sub, add) =>
      `<div class="flu"><button class="flu-h" data-act="${act}" ${attr}><span class="flu-k">${ic(icon)}${name}${ic('chev-r')}</span><span class="flu-v"><b class="tn">${val}</b> <small class="tn">${of}</small></span></button><i class="flu-b"><u style="width:${clamp(pc, 0, 100)}%;background:${col}"></u></i><small class="flu-s">${sub}</small>${add}</div>`;
  return `<section class="nv-card nv-fluid" id="nvFluids"><div class="nv-hd"><h2>Fluids</h2></div><div class="flu2">${half(
    'waterSheet',
    'aria-label="Water: more amounts"',
    'drop',
    'Water',
    fmt(w),
    'of ' + fmt(wt) + ' ml',
    (w / wt) * 100,
    'var(--ice)',
    w >= wt ? 'Target reached' : fmt(wt - w) + (isT ? ' ml to go' : ' ml short'),
    `<button class="btn sm ghost flu-a" data-act="water" data-n="250" id="nvWater" aria-label="Add 250 ml of water">${ic('plus')} 250 ml</button>`,
  )}${half(
    'caf',
    'aria-label="Caffeine: every drink and the curve"',
    'cup',
    'Caffeine',
    fmt(cf),
    'mg',
    (cf / cmax) * 100,
    cf > cmax ? 'var(--ember)' : 'var(--gold)',
    !cf
      ? isT
        ? 'None today'
        : 'None that day'
      : bed > 50
        ? 'About ' + bed + ' mg still active at ' + esc(P.bed || '23:00')
        : 'About ' + bed + ' mg left by ' + esc(P.bed || '23:00'),
    `<button class="btn sm ghost flu-a" data-act="cafAdd" data-id="${esc(dr.id)}" id="nvCaf" aria-label="Add ${esc(dr.n)}">${ic('plus')}<span class="ell">${esc(dr.s || dr.n)}</span></button>`,
  )}</div></section>`;
}
function nvTools(d) {
  const f = P.fast;
  return `<section class="nv-card" id="nvTools"><div class="nv-hd"><h2>Targets and tools</h2></div>
    ${nvRow('openFoods', 'label', 'My foods', Object.keys(S.foods).length ? Object.keys(S.foods).length + ' saved, from labels' : 'Add a food from its label')}
    ${recipeLinkOn() ? nvRow('newRecipeLink', 'link', 'Recipe from a link', 'Any recipe site, read and matched to the food data') : ''}
    ${nvRow('openTargets', 'target', fmt(P.t.k) + ' kcal a day', `Protein ${P.t.p} g, carbs ${P.t.c} g, fat ${P.t.f} g${P.tBy === 'coach' && hasCoach() ? '. Set by ' + esc(CG.coach.coach_name || 'your coach') : ''}`)}
    ${nvRow('myTrainKcal', 'dumbbell', 'Training days', P.t.kT ? fmt(P.t.kT) + ' kcal on the days you train' : 'Set a different calorie target for the days you train')}
    ${nvRow(f && f.on ? 'fastSheet' : 'fastOn', 'clock', 'Fasting timer', f && f.on ? (f.start ? 'Fasting now' : f.goal + ' hour fasts') : 'Off. Turn on to time your fasts')}
    ${nvRow('importDiary', 'upload', 'Bring your history from another app', P.imp ? fmt(P.imp.days) + ' days brought in ' + niceDate(P.imp.at).toLowerCase() : 'MyFitnessPal, Cronometer, Lose It! and others')}
    ${nvRow('dataSources', 'db', 'Data and sources', 'Where the food figures come from')}</section>`;
}
/* closing out the day: it was at the foot of Today, and belongs with the diary it closes */
function nvCloseDay(d, isToday) {
  return d.done
    ? `<div class="between card" id="nvClosed"><span class="row">${ic('check')}<b>Day closed</b></span><span class="pill ${d.zone ? 'good' : ''}">${d.zone ? 'In your zone' : 'Outside your zone'}</span></div>`
    : d.e.length
      ? `<button class="btn" data-act="closeDay" id="nvClose">${ic('check')} Close out ${isToday ? 'today' : 'this day'}</button>`
      : '';
}
function viewNutrition() {
  const d = day(),
    t = totals(d),
    z = zone(d),
    isToday = S.date === today(),
    m = isToday ? measuredTdee() : { ok: false };
  warmDay(addDays(S.date, -1));
  return `<div class="nv-h1">Nutrition</div>
  <div class="datenav"><button class="icon-btn solid" data-act="shiftDate" data-n="-1" aria-label="Previous day">${ic('chev-l')}</button><button class="d" data-act="cal" aria-label="${niceDate(S.date)}, open the calendar">${ic('cal')}${niceDate(S.date)}</button><button class="icon-btn solid" data-act="shiftDate" data-n="1" aria-label="Next day">${ic('chev-r')}</button></div>
  ${nvStreak()}${nvDayCard(d, t, z)}${nvFluids(d)}${nvDiary(d)}
  ${exerciseCard(d, t)}${svSection(d)}
  ${nvCloseDay(d, isToday)}
  ${nvTiles()}
  ${nvFoodWeek()}${nvTools(d)}
  ${m.ok ? `<button class="pstrip" data-act="myInsightsOpen" id="nvKnow">${ic('chart')}<span class="grow" style="min-width:0"><b>Worth knowing</b><small style="white-space:normal">From your last ${m.days} logged days, about ${fmt(m.tdee)} kcal a day holds your weight level. Estimate.</small></span>${ic('chev-r')}</button>` : ''}`;
}
