/* ================= coaching depth (upgrade plan, phase 3) =================
   What a coach reads out of the diary and the training log, and a few things that save them typing.
   Everything a coach sees here is worked out from the copy a client shares and their weekly summaries, by
   cvData; anything worked out rather than measured is marked Estimate and is never applied by itself. */

/* ---------- nutrition: what the diary says ---------- */
const cvWeeksOf = c => (c.kind === 'live' && c.link && !c.paused ? (CG.wk || {})[c.link] || null : null);
const cvFloor = c => kcalFloor((c.view && c.view.profile && c.view.profile.sex) || 'f');
/* low intake or fast loss, for the coach to raise: general guidance, never a diagnosis */
function cvIntakeFlags(c) {
  const weeks = cvWeeksOf(c);
  return weeks ? intakeFlags({ weeks, thisWeek: ckWeek(), floor: cvFloor(c) }) : [];
}
function cvFlagsCard(c) {
  const fl = cvIntakeFlags(c);
  return fl.length
    ? `<div class="banner wide" id="cvFlags" style="background:var(--ember-soft)">${ic('alert')}<span>${fl.map(esc).join('. ')}. Worth a conversation before anything else changes. This is general guidance, not a diagnosis: a GP or a registered dietitian is the person for anything medical.</span></div>`
    : '';
}
/* what holds their weight level, from weeks of intake and weight: for the coach, marked as an estimate */
function cvMaintCard(c, D) {
  const weeks = cvWeeksOf(c),
    m = weeks && D.shares('food') && D.shares('weight') ? maintenance({ weeks, thisWeek: ckWeek() }) : null;
  if (!m) return '';
  const tg = (D.t || {}).k,
    gap = tg ? tg - m.kcal : 0,
    rate = Math.round(((Math.abs(gap) * 7) / 7700) * 10) / 10;
  return `<section class="card stack" id="cvMaint"><div class="between"><h2>Maintenance</h2>${srcBadge('AI')}</div><div class="row" style="align-items:baseline;gap:8px"><span class="num" style="font-size:34px;line-height:1">${fmt(m.kcal)}</span><span class="muted small">kcal a day would hold their weight level</span></div>
    <p class="small">Over ${m.weeks} logged weeks they ate about ${fmt(m.intake)} kcal a day and their weekly average went from ${m.from} kg to ${m.to} kg.${tg && Math.abs(gap) >= 50 ? ` Their target of ${fmt(tg)} is ${fmt(Math.abs(gap))} ${gap < 0 ? 'under' : 'over'} that, which works out at about ${rate} kg a week ${gap < 0 ? 'down' : 'up'}.` : tg ? ' Their target is about level with it.' : ''}</p>
    <p class="tiny muted">Worked out from what they logged and weighed, not measured, and only as good as the logging. It is yours to weigh up; nothing changes by itself.</p></section>`;
}
/* the fortnight of entries and eight weeks of days, read for patterns */
function cvPatterns(c, D) {
  if (!D.shares('food') || !D.diary) return '';
  const days = Object.values(D.days).filter(d => (d.e || []).length),
    es = days.flatMap(d => d.e);
  if (days.length < 3) return '';
  const kc = list => list.reduce((n, e) => n + (e.k || 0), 0),
    total = kc(es) || 1,
    byMeal = Object.keys(MEALS)
      .map(m => [
        MEALS[m],
        kc(es.filter(e => e.m === m)),
        es.filter(e => e.m === m).reduce((n, e) => n + (e.p || 0), 0),
      ])
      .filter(x => x[1] > 0),
    guess = kc(es.filter(e => e.src === 'AI' || e.src === 'AK')),
    counts = {};
  for (const e of es) counts[e.n] = (counts[e.n] || 0) + 1;
  const top = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  // weekdays against the weekend, over the days logged in the last eight weeks
  const hist = Object.entries(D.hist).filter(([k, h]) => h.n > 0 && !h.im && k >= addDays(today(), -56)),
    avg = xs => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length / 10) * 10 : null),
    wkd = avg(hist.filter(([k]) => wdOf(k) < 5).map(([, h]) => h.k)),
    wke = avg(hist.filter(([k]) => wdOf(k) >= 5).map(([, h]) => h.k)),
    row = (l, v) =>
      `<div class="between small"><span class="muted">${l}</span><b style="text-align:right">${v}</b></div>`;
  return `<section class="card stack" id="cvPatterns"><div class="between"><h2>Patterns</h2><span class="muted small">${days.length} days of entries</span></div>
    ${wkd && wke ? row('Monday to Friday', fmt(wkd) + ' kcal a day') + row('Saturday and Sunday', fmt(wke) + ' kcal a day' + (Math.abs(wke - wkd) >= 150 ? `, ${fmt(Math.abs(wke - wkd))} ${wke > wkd ? 'more' : 'less'}` : '')) : ''}
    <div><div class="tiny muted" style="margin-bottom:4px">Where the calories come from</div><div class="mbar">${byMeal.map(([l, k], i) => `<i class="m${i}" style="width:${Math.round((k / total) * 100)}%" title="${l}"></i>`).join('')}</div><div class="row tiny muted" style="gap:10px;flex-wrap:wrap;margin-top:6px">${byMeal.map(([l, k, p], i) => `<span class="row" style="gap:4px"><i class="ag-k m${i}"></i>${l} ${Math.round((k / total) * 100)}%, ${Math.round(p / days.length)} g protein a day</span>`).join('')}</div></div>
    <div><div class="tiny muted" style="margin-bottom:4px">Logged most often</div>${top.map(([n, x]) => row(esc(n), x + ' time' + (x === 1 ? '' : 's'))).join('')}</div>
    ${guess ? `<p class="tiny muted">${Math.round((guess / total) * 100)}% of the calories in these entries are marked Estimate or Recalled rather than read from a label or a food table.</p>` : `<p class="tiny muted">Every figure in these entries came from a label, a food table or was typed by hand.</p>`}</section>`;
}

/* ---------- a meal plan built from Ember's food list ---------- */
let MPK = null; // which day of the plan a food is being added to
/* a day's meals as typed, added up */
function cmTotals(i) {
  const items = ($('#cmD' + i).value || '').split('\n').map(mealLine).filter(Boolean),
    el = $('#cmTot' + i),
    k = items.reduce((n, x) => n + x.k, 0),
    p = items.reduce((n, x) => n + x.p, 0),
    tg = MPK && MPK.t;
  if (el)
    el.textContent = items.length
      ? `${fmt(k)} kcal and ${p} g protein in ${items.length} meal${items.length === 1 ? '' : 's'}` +
        (tg && tg.k ? `, against ${fmt(tg.k)} kcal${tg.p ? ' and ' + tg.p + ' g' : ''}` : '')
      : '';
}
I.cmDay = el => cmTotals(+el.dataset.i);
A.cmFood = ({ i }) => {
  MPK = { ...(MPK || {}), day: +i, meal: 'b' };
  openSheet(
    `${sh('Add from the food list')}<div class="sheet-b"><input class="inp" id="cmQ" type="search" placeholder="Porridge, chicken breast, a brand" data-on="cmQ" autocomplete="off" aria-label="Search foods">${segHtml('cmMeal', Object.entries(MEALS), 'b')}<div class="list" id="cmRes"></div><p class="tiny muted">Figures from Ember's food data for a usual portion. You can change the line afterwards.</p></div>`,
    true,
  );
  SEG.cmMeal = v => (MPK.meal = v);
  $('#cmQ').focus();
  loadDB('gen');
};
// words typed before the food lists were in are looked up again once they are
document.addEventListener('dbready', () => {
  const q = $('#cmQ');
  if (q && q.value.trim().length > 1) I.cmQ(q);
});
I.cmQ = el => {
  const q = el.value.trim(),
    box = $('#cmRes');
  // the same search as the Add sheet: the person's own foods, then everyday foods, then branded ones
  const r = q.length < 2 ? { mine: [], gen: [], br: [] } : searchAll(q, 8);
  MPK.rows = [...r.mine, ...r.gen, ...r.br].map(x => x.food).slice(0, 16);
  box.innerHTML = MPK.rows
    .map((f, i) => {
      const a = defAmount(f),
        pt = portion(f, a.g);
      return `<button class="res" data-act="cmPick" data-i="${i}"><span class="n">${esc(f.n)}</span><span class="k tn">${fmt(pt.k)}<small> kcal</small></span><span class="s">${srcBadge(f.src)}<span class="ell">${esc([f.b, a.label, r0(pt.p) + ' g protein'].filter(Boolean).join(' · '))}</span></span></button>`;
    })
    .join('');
};
A.cmPick = ({ i }) => {
  const f = MPK.rows[+i];
  if (!f) return;
  const a = defAmount(f),
    pt = portion(f, a.g),
    box = $('#cmD' + MPK.day),
    line = `${MEALS[MPK.meal]}: ${f.n.replace(/[|:]/g, ' ')}${a.label ? ', ' + a.label.replace(/[|:]/g, ' ') : ''} | ${r0(pt.k)} | ${r0(pt.p)}`;
  closeSheet();
  box.value = (box.value.trim() ? box.value.replace(/\s*$/, '\n') : '') + line;
  cmTotals(MPK.day);
};
/* the client: everything in their coach's plan as a list to shop from */
A.csShop = () => {
  const mp = (P.co || {}).mealplan;
  if (!mp || !mp.days) return;
  const names = [...new Set(mp.days.flatMap(d => d.items.map(x => x.n)))];
  openSheet(
    `${sh('Shopping list')}<div class="sheet-b"><p class="small muted">Everything in ${esc(mp.title || 'your meal plan')}, once each. Amounts are in the plan.</p><div class="list">${names.map(n => `<div class="res" style="cursor:default"><span class="n" style="white-space:normal">${esc(n)}</span></div>`).join('')}</div></div><div class="sheet-f"><button class="btn" data-act="csShopCopy">${ic('copy')} Copy the list</button></div>`,
    true,
  );
};
A.csShopCopy = () => {
  const mp = (P.co || {}).mealplan,
    names = [...new Set(mp.days.flatMap(d => d.items.map(x => x.n)))];
  copyText(names.join('\n'), 'Shopping list copied.');
};

/* ---------- training: what the log says ---------- */
/* sessions and volume by week, how the main lifts are moving, and which are ready to go up */
/* sets a week for each muscle group: the last four weeks beside the four before (a session keeps the count) */
function cvMuscles(D) {
  const wk0 = ckWeek(),
    from = addDays(wk0, -21),
    before = addDays(wk0, -49),
    now = {},
    was = {};
  for (const s of D.sess) {
    if (!s.mg || s.d < before) continue;
    for (const [g, n] of Object.entries(s.mg)) {
      if (!GROUPS[g] || g === 'rehab' || g === 'mobility') continue;
      const to = s.d >= from ? now : was;
      to[g] = (to[g] || 0) + n;
    }
  }
  const rows = Object.keys(GROUPS)
    .filter(g => now[g] || was[g])
    .map(g => ({ g, n: Math.round(((now[g] || 0) / 4) * 10) / 10, p: Math.round(((was[g] || 0) / 4) * 10) / 10 }));
  if (!rows.some(r => r.n)) return '';
  const top = Math.max(...rows.map(r => r.n), 1),
    anyWas = rows.some(r => r.p);
  return `<div id="cvMuscles"><b class="small">Sets a week by muscle group</b>${rows
    .map(r => {
      const d = Math.round((r.n - r.p) * 10) / 10;
      return `<div class="mg-row"><span>${GROUPS[r.g]}</span><span class="bar"><i style="width:${Math.round((r.n / top) * 100)}%"></i></span><b class="tn">${r.n}</b><small class="muted tn">${anyWas ? (d ? (d > 0 ? '+' : '') + d : 'level') : ''}</small></div>`;
    })
    .join(
      '',
    )}<p class="tiny muted" style="margin-top:6px">Working sets, averaged over the last four weeks${anyWas ? ', with the change from the four before' : ''}.</p></div>`;
}
function cvTrainReview(c, D) {
  if (!D.shares('training') || !D.sess.length) return '';
  const wk0 = ckWeek(),
    weeks = Array.from({ length: 8 }, (_, i) => addDays(wk0, -7 * (7 - i))),
    inWeek = (s, w) => s.d >= w && s.d <= addDays(w, 6),
    n = weeks.map(w => D.sess.filter(s => inWeek(s, w) && s.kind !== 'rehab').length),
    vol = weeks.map(w => D.sess.filter(s => inWeek(s, w)).reduce((a, s) => a + (s.vol || 0), 0)),
    top = Math.max(1, ...n),
    lifts = Object.entries(D.lifts)
      .filter(([id, L]) => isLift(id) && (L.h || []).length > 1)
      .map(([id, L]) => {
        const e = L.h.map(h => Math.round(h[1] * (1 + h[2] / 30)));
        return { id, e, d: e[e.length - 1] - e[0] };
      })
      .sort((a, b) => b.e[b.e.length - 1] - a.e[a.e.length - 1])
      .slice(0, 5),
    ready = cvReady(c, D);
  return `<section class="card stack wide" id="cvTrainReview"><div class="between"><h2>The last eight weeks</h2><span class="muted small">${n.reduce((a, b) => a + b, 0)} sessions</span></div>
    <div class="tr-wk">${weeks.map((w, i) => `<div><span class="tr-b"><i style="height:${Math.round((n[i] / top) * 100)}%"></i></span><b class="tn">${n[i]}</b><small>${wkDate(w)}</small></div>`).join('')}</div>
    ${
      vol.some(Boolean)
        ? `<p class="small muted">Weight lifted each week: ${vol
            .slice(-4)
            .map(v => fmt(v) + ' kg')
            .join(', ')}, the last four.</p>`
        : ''
    }
    ${cvMuscles(D)}
    ${lifts.length ? `<div><div class="between"><b class="small">Main lifts</b>${srcBadge('AI')}</div>${lifts.map(l => `<div class="between small" style="padding:6px 0;border-top:1px solid var(--line)"><span>${esc(exn(l.id))}</span><span class="row" style="gap:8px">${spark(l.e)}<b class="tn">${l.e[l.e.length - 1]} kg</b><span class="muted">${l.d ? (l.d > 0 ? '+' : '') + l.d + ' kg' : 'level'}</span></span></div>`).join('')}<p class="tiny muted" style="margin-top:6px">One-rep best worked out from the sets ${D.me ? 'you' : 'they'} logged, not tested.</p></div>` : ''}
    ${ready.length ? `<div id="cvReady"><b class="small">Ready to go up</b>${ready.map(r => `<div class="small" style="padding:6px 0;border-top:1px solid var(--line)">${esc(r.n)}: ${r.w} kg for ${r.reps.join(', ')}, the top of the range in every set. Next time: <b>${r.next} kg</b>.</div>`).join('')}<p class="tiny muted" style="margin-top:6px">${D.me ? 'A suggestion from your last session. Nothing is changed in your programme.' : 'A suggestion from their last session, for you to decide. Nothing is changed in their programme.'}</p></div>` : ''}</section>`;
}
/* lifts where every set last time reached the top of the programme's rep range at the same weight */
function cvReady(c, D) {
  const v = c.view,
    pr = D.me ? activeProg() : v && v.profile.prog && (v.progs || {})[v.profile.prog.id],
    prog = D.own ? D.rec.prog : pr;
  if (!prog || !prog.days) return [];
  const out = [];
  for (const it of prog.days.flatMap(d => d.items)) {
    const L = D.lifts[it.ex],
      hi = parseReps(it.reps).hi || parseReps(it.reps).lo;
    if (!L || !L.last || L.last.length < 2 || !hi || parseReps(it.reps).u !== 'reps' || out.some(x => x.id === it.ex))
      continue;
    const w = L.last[0][0];
    if (w > 0 && L.last.every(s => s[0] === w && s[1] >= hi))
      out.push({ id: it.ex, n: exn(it.ex), w, reps: L.last.map(s => s[1]), next: round25(w + 2.5) });
  }
  return out.slice(0, 6);
}
/* a programme in the library was changed: the clients it was sent to can be sent the change */
let PROG_PUSH = '';
function progChanged(id) {
  if (!isCoach()) return;
  const on = Object.values(CO.clients).filter(r => r.progId === id && r.kind !== 'sample' && !r.arch);
  if (!on.length) return;
  PROG_PUSH = id;
  setTimeout(
    () =>
      toast(on.length + ' client' + (on.length === 1 ? ' is' : 's are') + ' on this programme.', '', {
        label: 'Send them the change',
        act: 'progPush',
      }),
    600,
  );
}
A.progPush = async () => {
  const id = PROG_PUSH,
    ids = Object.values(CO.clients)
      .filter(r => r.progId === id && !r.arch)
      .map(r => r.id);
  for (const cid of ids) if (getClient(cid)) await assignItem(cid, 'prog', id);
  render();
  toast('Sent to ' + ids.length + '. A client with their own account is asked before it replaces theirs.');
};

/* ---------- habits that tick themselves: to-dos linked to a figure Ember holds (the rules are in links.js) ---------- */
/* which link a line names, from its wording, with its number if it has one */
const habitKind = n => fromName(n);
/* the six there were first, as lines to start from in the older habit sheet (08n-coachkit.js) */
const HABIT_AUTO = ['protein', 'steps', 'water', 'log', 'weigh', 'photo'].map(k => [
  k,
  null,
  linkName(k, (linkOf(k) || {}).def),
]);
/* For a habit a coach set, WHOOP's own figures are left out unless the person shares Recovery with that coach:
   the coach is told the day was done, and WHOOP's terms let a coach see its figures only through the areas a
   person shares. A person's own to-dos always count them. */
const hbWhoopOut = h =>
  !!h && h.src !== 'me' && coached() && !!CG.coach && !(CG.coach.share && CG.coach.share.recovery);
/* what a day holds, as the links read it (dayFacts). Strava is never in the diary, so it is never here. */
const hbFacts = (d, h) =>
  dayFacts(d, P.hist[d.date], {
    tp: P.t.p || 0,
    weighed: P.wts.some(w => w.d === d.date),
    ready: !!((TR && TR.ready) || {})[d.date],
    whoopOut: hbWhoopOut(h),
  });
/* is a figure WHOOP sent being left out of this habit on this day (said on its row) */
const hbWhoopHeld = (h, d) => hbWhoopOut(h) && whoopHeld(h.auto, d, P.hist[d.date]);
/* is a habit done on a day: ticked by hand, or met by what the diary already holds */
function habitDone(h, d) {
  if (!d) return false;
  if (h.k === 'amt') return ((d.ha || {})[h.id] || 0) >= h.amt; // an amount to reach, tapped up through the day
  if (isAsk(h)) return cleanVal(h, (d.hq || {})[h.id]) !== null; // a number or a rating: done once answered
  if ((d.hb || {})[h.id]) return true;
  // 'photo' is ticked on the day when a progress photo is saved (phTickHabits in 08f-photos.js)
  return h.auto ? linkDone(h, hbFacts(d, h)) : false;
}
A.coHabitAdd = (_, el) => {
  const box = $('#clT');
  box.value = (box.value.trim() ? box.value.replace(/\s*$/, '\n') : '') + el.textContent;
};

/* ---------- recovery: what a watch says, over four weeks ---------- */
function cvRecovery(c, D) {
  if (!D.shares('recovery') || D.own) return '';
  const days = Array.from({ length: 28 }, (_, i) => addDays(today(), i - 27)),
    series = f => days.map(k => (D.hist[k] || {})[f] || null),
    rows = [
      ['sl', 'Sleep', v => sleepTxt(v)],
      ['rh', 'Resting heart rate', v => r0(v) + ' bpm'],
      ['hv', 'Heart rate variability', v => r0(v) + ' ms'],
      ['st', 'Steps', v => fmt(r0(v))],
    ]
      .map(([f, l, show]) => {
        const s = series(f),
          got = s.filter(v => v != null);
        return got.length >= 3
          ? `<div class="between small" style="padding:6px 0;border-top:1px solid var(--line)"><span>${l}</span><span class="row" style="gap:8px">${spark(s)}<b class="tn">${show(got.reduce((a, b) => a + b, 0) / got.length)}</b><span class="muted">average</span></span></div>`
          : '';
      })
      .join(''),
    last3 = days
      .slice(-4)
      .map(k => (D.hist[k] || {}).sl)
      .filter(v => v != null)
      .slice(-3),
    short = last3.length === 3 && last3.every(v => v < 6);
  if (!rows) return '';
  return `<section class="card stack" id="cvRecovery"><div class="between"><h2>Recovery</h2><span class="muted small">The last four weeks${D.me ? '' : ', from their watch'}</span></div>${short ? `<p class="small" style="color:var(--bad)">Under six hours of sleep three nights running.</p>` : ''}<div>${rows}</div></section>`;
}

/* ---------- phases: every client on one list ---------- */
function coPhasesCard() {
  const rows = clientList()
    .filter(c => !coArchived(c))
    .map(c => ({ c, p: cdPhase(c) }))
    .filter(x => x.p)
    .sort((a, b) => (a.p.to < b.p.to ? -1 : 1));
  if (!rows.length) return '';
  return `<section class="card" id="coPhases"><div class="between"><h2>Phases</h2><span class="muted small">Soonest to end first</span></div>${rows
    .map(({ c, p }) => {
      const wk = Math.floor((pdate(today()) - pdate(p.from)) / 6048e5) + 1,
        of = p.w || 1;
      return `<button class="crow" data-act="coClientAt" data-id="${c.id}" data-t="prog"><span class="grow" style="min-width:0"><span class="between"><b class="ell">${esc(c.name)}</b><span class="tiny muted" style="white-space:nowrap">ends ${inDate(p.to)}</span></span><span class="small muted ell" style="display:block">${esc(p.n)}, week ${wk} of ${of}</span><span class="bar" style="margin-top:5px;display:block"><i style="width:${Math.min(100, Math.round((wk / of) * 100))}%"></i></span></span></button>`;
    })
    .join('')}</section>`;
}

/* ---------- a progress report: the client's own figures over a stretch, with a few lines from the coach ---------- */
let RP = null;
function reportFigures(c, n) {
  const D = cvData(c),
    rows = (cvWeeksRows(c, D) || []).filter(w => w.week < ckWeek()).slice(-n),
    out = [],
    mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null),
    wt = rows.filter(w => w.weighs > 0);
  if (wt.length > 1) {
    const d = Math.round((wt[wt.length - 1].kg - wt[0].kg) * 10) / 10;
    out.push(['Weight', `${wt[0].kg} kg to ${wt[wt.length - 1].kg} kg (${d > 0 ? '+' : ''}${d} kg)`]);
  }
  const food = rows.filter(w => w.days != null);
  if (food.length) {
    out.push(['Food logged', Math.round(mean(food.map(w => w.days)) * 10) / 10 + ' days a week']);
    const kc = food.filter(w => w.days > 0);
    if (kc.length)
      out.push([
        'Calories',
        fmt(Math.round(mean(kc.map(w => w.kcal)) / 10) * 10) + ' kcal a day',
        'Protein',
        Math.round(mean(kc.map(w => w.prot))) + ' g a day',
      ]);
  }
  const tr = rows.filter(w => w.sess != null);
  if (tr.length) {
    const done = tr.reduce((a, w) => a + w.sess, 0),
      plan = tr.reduce((a, w) => a + (w.plan || 0), 0);
    out.push(['Sessions', done + (plan ? ' of ' + plan + ' planned' : '')]);
  }
  const st = rows.filter(w => w.steps);
  if (st.length) out.push(['Steps', fmt(Math.round(mean(st.map(w => w.steps)) / 100) * 100) + ' a day']);
  const hb = rows.filter(w => w.hab && w.hab.of);
  if (hb.length)
    out.push([
      'Habits',
      Math.round((hb.reduce((a, w) => a + w.hab.done, 0) / hb.reduce((a, w) => a + w.hab.of, 0)) * 100) + '% ticked',
    ]);
  const prs = D.sess.filter(s => rows.length && s.d >= rows[0].week).reduce((a, s) => a + (s.prs || 0), 0);
  if (prs) out.push(['Records', String(prs)]);
  // pairs of label and value, flattened where two were pushed together
  return {
    figs: out.flatMap(r =>
      r.length === 4
        ? [
            [r[0], r[1]],
            [r[2], r[3]],
          ]
        : [r],
    ),
    from: rows.length ? rows[0].week : '',
    to: rows.length ? addDays(rows[rows.length - 1].week, 6) : '',
    weeks: rows.length,
  };
}
A.coReport = ({ n } = {}) => {
  const c = getClient(CC);
  if (!c || !c.link) return;
  RP = { n: +n || 8 };
  const r = reportFigures(c, RP.n);
  if (n) closeSheet();
  openSheet(
    `${sh('A progress report for ' + c.name.split(' ')[0])}<div class="sheet-b">${segHtml(
      'rpN',
      [
        [4, '4 weeks'],
        [8, '8 weeks'],
        [12, '12 weeks'],
      ],
      RP.n,
    )}
    ${r.weeks ? `<div class="card" style="padding:6px 14px"><div class="tiny muted" style="padding-top:6px">${wkDate(r.from)} to ${wkDate(r.to)}, from what ${esc(c.name.split(' ')[0])} shares</div>${ckFigureRows(r.figs)}</div>` : `<p class="empty">There are no finished weeks to report on yet.</p>`}
    <label class="f">From you<textarea class="inp" id="rpNote" rows="5" maxlength="1500" autocapitalize="sentences" placeholder="What changed, what you are proud of them for, and what comes next."></textarea></label>
    <p class="tiny muted">These are their own figures, laid out for them to keep. They see it in their app, with your words.</p></div><div class="sheet-f"><button class="btn ember" data-act="coReportSend" ${r.weeks ? '' : 'disabled'}>Send it</button></div>`,
    true,
  );
  SEG.rpN = v => A.coReport({ n: v });
};
A.coReportSend = async () => {
  const c = getClient(CC),
    r = reportFigures(c, RP.n),
    note = ($('#rpNote').value || '').trim().slice(0, 1500);
  if (note.length < 2) return toast('Add a few words of your own.');
  const rep = { figs: r.figs.slice(0, 12), from: r.from, to: r.to, weeks: r.weeks, note, d: today() };
  if (!(await pushAssign(c.uid, 'report', rep))) return;
  const rec = recOf(c.id);
  rec.reports = [{ d: today(), weeks: r.weeks }].concat(rec.reports || []).slice(0, 12);
  saveCO();
  cvLog(c.id, 'Sent a progress report for ' + r.weeks + ' weeks');
  closeSheet();
  renderClient();
  toast('Sent. It is in their app now.', 'good');
};
function cvReportCard(c) {
  if (c.kind !== 'live' || !c.link) return '';
  const last = ((CO.clients[c.id] || {}).reports || [])[0];
  return `<section class="card stack" id="cvReport"><div class="between"><h2>Progress report</h2><button class="link" data-act="coReport">Write one</button></div><p class="small muted">${last ? 'The last one went ' + inDate(last.d) + ', covering ' + last.weeks + ' weeks.' : 'Their figures over four, eight or twelve weeks, laid out for them to keep, with a few lines from you.'}</p></section>`;
}
/* the client: the report as a card on Today until it is put away, and kept in the Coach space */
function reportBody(r) {
  return `<div class="card" style="padding:6px 14px"><div class="tiny muted" style="padding-top:6px">${wkDate(r.from)} to ${wkDate(r.to)}</div>${ckFigureRows((r.figs || []).filter(f => Array.isArray(f) && f.length === 2))}</div><p class="small" style="white-space:pre-wrap">${esc(r.note || '')}</p>`;
}
function reportCard() {
  const r = coached() && P.co && P.co.report;
  if (!r || !r.weeks || P.reportSeen === r.v) return '';
  return `<section class="card stack" style="border-color:var(--ember)" id="reportCard"><div><div class="tiny muted">From your coach, ${esc(CG.coach.coach_name)}</div><h2>Your ${r.weeks} weeks</h2></div>${reportBody(r)}<button class="btn sm ghost" data-act="reportSeen" style="align-self:flex-start">Got it</button></section>`;
}
A.reportSeen = () => {
  P.reportSeen = P.co.report.v;
  saveProfile();
  render();
  toast('Kept in your Coach space.');
};

/* ---------- courses: a vault folder whose lessons are done in order ---------- */
const COURSE_RE = /^course:\s*/i;
const lessonKey = v => 'l' + hashStr((v.f || '') + '|' + v.t);
/* a course whose name ends ", one a day" or ", one a week" releases a lesson that long after the one before */
const COURSE_PACE = /,\s*one a (day|week)\s*$/i;
const coursePace = f => ((COURSE_PACE.exec(f || '') || [])[1] || '').toLowerCase();
const courseName = f => (f || '').replace(COURSE_RE, '').replace(COURSE_PACE, '');
/* a course for the client: each lesson opens once the one before is marked done, and after its wait if it has one */
function courseHtml(g) {
  const done = P.lessons || {},
    n = g.list.filter(v => done[lessonKey(v)]).length,
    pace = coursePace(g.f),
    gap = pace === 'week' ? 7 : pace === 'day' ? 1 : 0;
  let open = true, // the first lesson not yet done is the one to do; those after it wait
    opens = ''; // the day the next one is released, when the course has a pace
  return `<div class="grp between"><span>${esc(courseName(g.f))}</span><span class="tn">${n} of ${g.list.length} done</span></div><section class="card" style="padding:4px 14px">${g.list
    .map((v, i) => {
      const k = lessonKey(v),
        is = !!done[k],
        due = opens && opens > today() ? opens : '',
        can = open && !due;
      if (!is) open = false;
      else opens = gap && /^\d{4}-\d\d-\d\d$/.test(done[k]) ? addDays(done[k], gap) : '';
      return `<div class="entry lesson ${can || is ? '' : 'wait'}" style="cursor:default;grid-template-columns:auto 1fr auto;align-items:center;column-gap:10px"><button class="tick sm" data-act="lessonDone" data-k="${k}" data-iid="${v.iid || ''}" aria-pressed="${is}" aria-label="Done" ${can || is ? '' : 'disabled'}>${ic('check')}</button><span style="min-width:0"><b style="display:block">${i + 1}. ${esc(v.t)}</b><small class="muted" style="white-space:normal">${can || is ? esc(v.note || '') : due && i && done[lessonKey(g.list[i - 1])] ? 'Opens ' + inDate(due) : 'After the one before'}</small></span>${(can || is) && v.iid && v.kind !== 'link' ? `<button class="btn sm ghost" data-act="libOpen" data-id="${v.iid}">Open</button>` : v.url && (can || is) ? `<a class="btn sm ghost" href="${esc(v.url)}" target="_blank" rel="noopener noreferrer" ${v.iid ? `data-act="libSeen" data-id="${v.iid}"` : ''}>Open</a>` : '<span></span>'}</div>`;
    })
    .join('')}</section>`;
}
A.lessonDone = ({ k, iid }) => {
  P.lessons = { ...(P.lessons || {}) };
  if (P.lessons[k]) delete P.lessons[k];
  else P.lessons[k] = today();
  if (iid) libMark(iid, !!P.lessons[k]);
  saveProfile();
  lastPub = 0;
  cgPublish(); // the coach sees how far along the course is, not when or what else was opened
  coachSpaceRedraw();
};
/* how far a client is through each course, to send with the copy: { course name: [done, of] } */
function lessonCounts() {
  const all = libMine().map(libAsLesson),
    out = {};
  for (const v of all)
    if (COURSE_RE.test(v.f || '')) {
      const nm = courseName(v.f).slice(0, 60),
        o = (out[nm] = out[nm] || [0, 0]);
      o[1]++;
      if ((P.lessons || {})[lessonKey(v)]) o[0]++;
    }
  return out;
}
function cvCourses(c) {
  const rows = Object.entries(c.less || {});
  return rows.length
    ? `<section class="card stack" id="cvCourses"><h2>Courses</h2>${rows.map(([n, [d, of]]) => `<div><div class="between small"><span>${esc(n)}</span><b class="tn">${d} of ${of} lessons</b></div><div class="bar ${d === of ? 'good' : ''}" style="margin-top:4px"><i style="width:${of ? Math.round((d / of) * 100) : 0}%"></i></div></div>`).join('')}<p class="tiny muted">You see how far along they are. Name a folder in your guides and files "Course: ..." and its lines become lessons done in order. End the name with ", one a day" or ", one a week" to release them at that pace.</p></section>`
    : '';
}

/* ---------- a programme on hold: paused by the coach, picked up where it was left ---------- */
const progHeld = () => coached() && (!!(P.co && P.co.hold && P.co.hold.on) || myBreakOn());
function holdStrip() {
  if (myBreakOn() && !(P.co.hold && P.co.hold.on)) return myBreakStrip();
  return progHeld()
    ? `<div class="banner" id="holdStrip">${ic('clock')}<span>Your programme is paused by ${esc(CG.coach.coach_name)}${P.co.hold.why ? ': ' + esc(P.co.hold.why) : ''}. Nothing is planned or counted as missed, and it starts again where you left off.</span></div>`
    : '';
}
A.coHold = async () => {
  const c = getClient(CC),
    r = recOf(c.id);
  if (r.hold) {
    if (!(await pushAssign(c.uid, 'hold', { on: false }))) return;
    delete r.hold;
    saveCO();
    cvLog(c.id, 'Started their programme again');
    renderClient();
    return toast('Their programme is running again, from where they left off.');
  }
  openSheet(
    `${sh('Pause the programme for ' + c.name.split(' ')[0])}<div class="sheet-b"><label class="f">Why, in a few words (they see this)<input class="inp" id="hdWhy" maxlength="80" placeholder="Away until the 14th" autocomplete="off"></label><p class="small muted">While it is paused nothing is planned in their calendar and no session counts as missed. When you start it again it carries on from the same session.</p></div><div class="sheet-f"><button class="btn" data-act="coHoldGo">Pause it</button></div>`,
  );
};
A.coHoldGo = async () => {
  const c = getClient(CC),
    why = ($('#hdWhy').value || '').trim().slice(0, 80);
  if (!(await pushAssign(c.uid, 'hold', { on: true, why }))) return;
  recOf(c.id).hold = { why, d: today() };
  saveCO();
  cvLog(c.id, 'Paused their programme' + (why ? ': ' + why : ''));
  closeSheet();
  renderClient();
  toast('Paused. They are told in their app.');
};

/* ---------- reusable blocks: a warm-up, a finisher or a circuit saved once and dropped into any day ---------- */
function peBlockLinks(d, i) {
  if (!isCoach() || PE.kind === 'rehab') return '';
  const have = (CO.blocks || []).length;
  return have || d.items.length
    ? `<div class="row" style="gap:16px;flex-wrap:wrap">${have ? `<button class="link" data-act="peBlockAdd" data-i="${i}">Add one of your blocks</button>` : ''}${d.items.length ? `<button class="link" data-act="peBlockSave" data-i="${i}">Save these as a block</button>` : ''}</div>`
    : '';
}
let PEB = 0;
A.peBlockSave = ({ i }) => {
  PEB = +i;
  const d = PE.p.days[PEB];
  openSheet(
    `${sh('Save as a block')}<div class="sheet-b"><label class="f">Call it<input class="inp" id="pbN" maxlength="40" placeholder="Warm-up, finisher, core circuit" autocomplete="off"></label><p class="small muted">${d.items.map(it => esc(exn(it))).join(' · ')}</p><p class="tiny muted">A block is these exercises with their sets, reps, rest and notes. Add it to any day of any programme; changing it there does not change the block.</p></div><div class="sheet-f"><button class="btn" data-act="peBlockSaveGo">Save</button></div>`,
  );
  $('#pbN').focus();
};
A.peBlockSaveGo = () => {
  const n = ($('#pbN').value || '').trim().slice(0, 40);
  if (!n) return toast('Give the block a name.');
  CO.blocks = (CO.blocks || [])
    .filter(b => b.n !== n)
    .concat([{ id: newId(), n, items: clone(PE.p.days[PEB].items).slice(0, 20) }])
    .slice(-30);
  saveCO();
  closeSheet();
  renderEditor();
  toast('Saved. It is under "Add one of your blocks" in any programme.');
};
A.peBlockAdd = ({ i }) => {
  PEB = +i;
  openSheet(
    `${sh('Your blocks')}<div class="sheet-b"><div class="list">${(CO.blocks || []).map(b => `<div class="res" style="grid-template-columns:1fr auto;cursor:default"><button class="n" data-act="peBlockUse" data-id="${b.id}" style="text-align:left;white-space:normal">${esc(b.n)}<span class="small muted" style="display:block;font-weight:400">${b.items.map(it => esc(exn(it))).join(' · ')}</span></button><button class="icon-btn" data-act="peBlockDel" data-id="${b.id}" aria-label="Remove ${esc(b.n)}">${ic('x')}</button></div>`).join('')}</div></div>`,
    true,
  );
};
A.peBlockUse = ({ id }) => {
  const b = (CO.blocks || []).find(x => x.id === id);
  if (!b) return;
  PE.p.days[PEB].items.push(...clone(b.items));
  closeSheet();
  renderEditor();
};
A.peBlockDel = ({ id }) => {
  CO.blocks = (CO.blocks || []).filter(x => x.id !== id);
  saveCO();
  closeSheet();
  if (CO.blocks.length) A.peBlockAdd({ i: PEB });
  renderEditor();
};

/* ---------- the days of the week a client trains on: the coach suggests, the client decides ---------- */
function cgDaysCard(c) {
  if (c.kind !== 'live' || !c.link) return '';
  const rec = CO.clients[c.id] || {},
    theirs = (c.view && c.view.profile.plan && c.view.profile.plan.days) || [],
    r = (c.resp || {}).days;
  return `<section class="card stack" id="cgDays"><div class="between"><h2>Training days</h2><button class="link" data-act="coDays">${rec.days ? 'Change' : 'Suggest'}</button></div><p class="small muted">${theirs.length && cvData(c).shares('training') ? 'They train on ' + esc(cgList(theirs.map(n => CK_DAYS[n]))) + '.' : 'The days their programme is planned on in their calendar.'}${rec.days ? ' You suggested ' + esc(cgList(rec.days.map(n => CK_DAYS[n]))) + (r ? ': ' + (r.yes ? 'accepted' : 'declined') + ' ' + inDate(r.d) + '.' : ', not answered yet.') : ''}</p></section>`;
}
A.coDays = () => {
  const c = getClient(CC),
    cur = (CO.clients[c.id] || {}).days || (c.view && c.view.profile.plan && c.view.profile.plan.days) || [];
  openSheet(
    `${sh('Training days for ' + c.name.split(' ')[0])}<div class="sheet-b"><div class="chips" id="dyPick">${CK_DAYS.map((d, i) => `<button class="chip-b" data-act="cgPageOpen" data-n="${i}" aria-pressed="${cur.includes(i)}">${d.slice(0, 3)}</button>`).join('')}</div><p class="tiny muted">${esc(c.name.split(' ')[0])} is asked before anything changes. If they accept, their programme is planned on these days in their calendar; they can still move or skip a session.</p></div><div class="sheet-f"><button class="btn" data-act="coDaysSend">Suggest these days</button></div>`,
  );
};
A.coDaysSend = async () => {
  const c = getClient(CC),
    days = $$('#dyPick [aria-pressed="true"]').map(b => +b.dataset.n);
  if (!days.length) return toast('Choose at least one day.');
  if (!(await pushAssign(c.uid, 'days', { days }))) return;
  recOf(c.id).days = days;
  saveCO();
  closeSheet();
  renderClient();
  toast('Sent. You will see their answer here.');
};
