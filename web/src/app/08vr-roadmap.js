/* ================= a client's roadmap: one page for the coach and for the client =================
   Cillian's feedback of 8 December 2026 (C12 and P13 in "Cillian's first feedback: the plan"): the plan a coach
   lays out for one client, as OneFit's roadmap does, on one page both of them read. The goal; the phases, with
   where they are now; the phase's targets against their averages; their weight week by week against what the
   plan expects; the events that matter to them (a wedding, a holiday); and the coach's note on each week.

   The roadmap is the `phases` the coach already sent (08n-coachkit.js), with three new optional keys: a goal,
   a goal weight and a start weight (`goal`, `gkg`, `kg0`), and events (`ev`). The rules are in roadplan.js.
   Nothing new is stored on the server and nothing here goes to Ember AI. A coach reads the weekly summaries the
   client's app sends (through ckWeeks), so an area the client does not share leaves its figure blank; the
   client reads their own diary (myWeek). The expected weight is the plan's arithmetic and is said to be the
   plan, never a promise. A sample client has a sample roadmap, invented on the device, kept there and marked
   Sample; one for a client added by hand is kept in the coach's own record and sent to nobody. */

/* ---------- the roadmap for a client, whatever kind of client ---------- */
const SAMPLE_RM = {};
function sampleRoadmap(c) {
  if (SAMPLE_RM[c.id]) return SAMPLE_RM[c.id];
  const st = c.st || {},
    D = cvData(c),
    t = D.t || {},
    kg = st.kg || 0,
    month = st.kg30 || 0,
    dir = month < -0.2 ? -1 : month > 0.2 ? 1 : 0,
    rate = dir ? Math.max(0.25, Math.round((Math.abs(month) / 4) * 4) / 4) : 0,
    goalKg = num((String(c.goal || '').match(/([\d.]+) ?kg/) || [])[1]) || (kg && dir ? r1(kg + dir * 6) : 0);
  return (SAMPLE_RM[c.id] = {
    sample: true,
    start: addDays(ckWeek(), -7 * 6),
    goal: c.goal ? String(c.goal).slice(0, 120) : 'Feel fitter and keep the routine through the year',
    ...(goalKg ? { gkg: goalKg } : {}),
    list: [
      {
        id: 's1',
        n: 'Ignite',
        why: 'Build the routine: training days, logging and sleep.',
        w: 4,
        k: t.k || 0,
        p: t.p || 0,
        sess: st.plan7 || 3,
        rate: 0,
      },
      {
        id: 's2',
        n: 'Transform',
        why: 'The main block of work towards the goal.',
        w: 10,
        k: t.k || 0,
        p: t.p || 0,
        sess: st.plan7 || 3,
        rate,
      },
      {
        id: 's3',
        n: 'Thrive',
        why: 'Hold the result and loosen the reins.',
        w: 8,
        k: t.k ? t.k + 200 : 0,
        p: t.p || 0,
        sess: st.plan7 || 3,
        rate: 0,
      },
    ],
    ev: [
      {
        id: 'se1',
        d: addDays(ckWeek(), 7 * 7 + 5),
        t: 'Holiday',
        note: 'A week away. Plan for the weekend is in their notes.',
      },
    ],
    notes: {},
  });
}
/* the roadmap a coach has for a client: their own, a sample's, or none */
function rmOf(c) {
  if (!c || c.kind === 'me') return null;
  const ph = (CO.clients[c.id] || {}).phases;
  if (ph && ph.list && ph.list.length) return ph;
  return c.kind === 'sample' ? sampleRoadmap(c) : null;
}
/* a week's figures for a client: what their app sends, a sample's, or worked out from what the coach typed */
function rmWeekFn(c, D) {
  if (c.kind === 'live') {
    if (c.link && (CG.wk || {})[c.link] === undefined) cgWeeksLoad(c);
    const m = Object.fromEntries(ckWeeks(c).map(w => [w.week, w.data]));
    return w => m[w];
  }
  if (c.kind === 'sample') {
    const m = Object.fromEntries(ckWeeks(c).map(w => [w.week, w.data]));
    return w => m[w];
  }
  return w =>
    weekSummary(
      { week: w, hist: D.hist, wts: D.wts, sess: D.sess, planned: 0 },
      { food: true, training: true, weight: true, recovery: true },
    );
}
/* the weigh-ins a start weight is found from: each weigh-in, and each week's average */
const rmWts = (wts, weekOf, ph) => {
  const out = (wts || []).slice();
  for (const p of rmDated(ph).slice(0, 1)) {
    const d = weekOf(p.from) || {};
    if (d.kg > 0 && !out.some(w => w.d >= p.from && w.d <= addDays(p.from, 6))) out.push({ d: p.from, kg: d.kg });
  }
  return out;
};
/* the expected weight for a client on a day, from their roadmap: null with no roadmap or no goal weight.
   Other screens (a check-in's weight card) draw their expected line from this. */
function rmExpectFn(c, D) {
  const ph = rmOf(c);
  if (!ph) return () => null;
  const weekOf = rmWeekFn(c, D),
    goal = ph.gkg || pgData(c, D).goalKg || 0,
    dated = rmDated(ph),
    kg0 = rmStartKg(ph, rmWts(D.wts, weekOf, ph));
  return day => rmExpected(dated, kg0, goal, day);
}
const rmExpectFor = (c, D, day) => rmExpectFn(c, D)(day);

/* ---------- the page, for both sides ----------
   ctx: { ph, weekOf, wts, goalKg, me (the client reading their own), first, edit (the coach's buttons), sample, shareWeight } */
function rmPageHtml(ctx) {
  const { ph, weekOf, me, edit } = ctx,
    tk = today(),
    dated = rmDated(ph),
    where = rmWhere(dated, tk),
    goal = ph.gkg || ctx.goalKg || 0,
    kg0 = rmStartKg(ph, rmWts(ctx.wts, weekOf, ph)),
    totalW = dated.reduce((n, p) => n + Math.max(1, +p.w || 1), 0),
    doneW = Math.max(0, Math.min(totalW, Math.floor((pdate(tk) - pdate(dated[0].from)) / 6048e5))),
    you = me ? 'You' : esc(ctx.first),
    out = [];

  // where they are: the goal, the phase and the week, and how far through the whole roadmap
  const now =
    where.state === 'now'
      ? `Phase ${where.i + 1} of ${dated.length}: ${esc(where.p.n)} · week ${where.wk} of ${where.of}`
      : where.state === 'before'
        ? `Starts the week of ${wkDate(dated[0].from)}`
        : `Finished ${wkDate(dated[dated.length - 1].to)}`;
  out.push(`<section class="card stack wide rm-head" data-tour="client.roadmap">
    <div class="between" style="align-items:flex-start;gap:10px"><div style="min-width:0"><div class="tiny muted rm-k">${me ? 'Goal set with ' + esc(ctx.coach || 'your coach') : 'Goal'}</div><h2 class="rm-goal">${ph.goal ? esc(ph.goal) : me ? 'Your coach has not written a goal yet' : 'No goal written yet'}</h2>${goal ? `<div class="small muted">Goal weight ${goal} kg</div>` : ''}</div>${edit ? `<button class="btn sm ghost" data-act="rmEdit">${ic('edit')} Change</button>` : ''}</div>
    <div><div class="between small"><b>${now}</b><span class="muted tn">${doneW} of ${totalW} weeks</span></div>${bar(doneW, totalW, 'good')}</div>
    <div class="rm-strip">${dated
      .map((p, i) => {
        const st = tk > p.to ? 'done' : tk >= p.from ? 'now' : 'next';
        return `<div class="rm-ph ${st}" style="flex:${Math.max(1, +p.w || 1)}"><b class="ell">${esc(p.n)}</b><small class="muted ell">${st === 'done' ? 'Done' : st === 'now' ? 'Now' : wkDate(p.from)}</small></div>`;
      })
      .join('')}</div></section>`);

  // the phase's targets against their averages
  const cur = where.state === 'now' ? where.p : where.state === 'after' ? dated[dated.length - 1] : null;
  if (cur) {
    const thisWk = ckWeek(),
      lastDone = addDays(thisWk, -1),
      vs = rmVs(cur, weekOf, thisWk, rmExpected(dated, kg0, goal, lastDone > cur.to ? cur.to : lastDone));
    const head = vs.thisOnly ? 'This week so far' : vs.weeks > 1 ? 'Last ' + vs.weeks + ' weeks' : 'Last week',
      one = vs.thisOnly || vs.weeks === 1; // a single week needs one column
    out.push(
      `<section class="card stack" id="rmVs"><div class="between"><h2>${esc(cur.n)}: targets and ${me ? 'your' : 'their'} averages</h2></div>${
        vs.rows.length
          ? `<table class="mini rm-vs"><thead><tr><th></th><th>Target</th><th>${head}</th>${one ? '' : '<th>Last week</th>'}</tr></thead><tbody>${vs.rows
              .map(
                r =>
                  `<tr><td>${r.label}</td><td>${r.k === 'kg' || r.k === 'sess' ? r.target : fmt(r.target)}</td><td class="${r.on === true ? 'rm-on' : ''}">${r.avg == null ? '<span class="muted">None</span>' : r.k === 'kg' || r.k === 'sess' ? r.avg : fmt(r.avg)}</td>${one ? '' : `<td>${r.last == null ? '<span class="muted">None</span>' : r.k === 'kg' || r.k === 'sess' ? r.last : fmt(r.last)}</td>`}</tr>`,
              )
              .join('')}</tbody></table>
          <p class="tiny muted">${me ? 'Averages from your own diary, a day logged at a time.' : 'Averages from the weekly figures ' + esc(ctx.first) + ' shares. A blank is a week with nothing shared.'} Within a tenth of the target is shown in green.${vs.rows.some(r => r.k === 'kg') ? ' Expected weight is the plan, not a promise.' : ''}</p>`
          : `<p class="small muted">${edit ? 'This phase has no targets yet. Change the roadmap to add calories, protein, steps, sessions or a rate of change.' : 'No targets set for this phase.'}</p>`
      }</section>`,
    );
  }

  // weight, week by week, against what the plan expects
  if (ctx.shareWeight !== false) {
    const pts = rmWeightWeeks(dated, weekOf, kg0, goal, tk),
      got = pts.filter(p => p.kg != null),
      exp = pts.some(p => p.exp != null),
      lastGot = got[got.length - 1],
      lastExp = lastGot ? (pts.find(p => p.week === lastGot.week) || {}).exp : null;
    out.push(
      `<section class="card stack" id="rmWeight"><div class="between"><h2>Weight against the plan</h2>${lastGot ? `<span class="small muted tn">${lastGot.kg} kg${lastExp != null ? ' · expected ' + lastExp : ''}</span>` : ''}</div>${
        got.length >= 2
          ? chBox(
              chLine(
                pts.map(p => p.kg),
                {
                  tone: 'ember',
                  alt: exp ? pts.map(p => p.exp) : null,
                  guide: goal || null,
                  guideLabel: goal ? 'Goal ' + goal + ' kg' : '',
                  labels: [wkDate(pts[0].week), wkDate(pts[pts.length - 1].week)],
                  say: 'Weekly average weight' + (exp ? ' against the expected line' : ''),
                },
              ),
            ) +
            `<div class="rm-key tiny muted"><span><i class="rm-sw"></i>Weekly average</span>${exp ? '<span><i class="rm-sw alt"></i>Expected</span>' : ''}</div>`
          : `<p class="small muted">${got.length ? 'One week of weigh-ins so far. Two make a line.' : me ? 'No weigh-ins in the roadmap yet.' : 'No weigh-ins shared in the roadmap yet.'}</p>`
      }<p class="tiny muted">${
        exp
          ? 'The expected line starts at ' +
            kg0 +
            ' kg and moves by each phase’s kg a week, stopping at the goal. It is the plan, not a promise of a result.'
          : edit
            ? 'Add a goal weight and a kg a week to a phase to see the expected line.'
            : 'Each point is the average of the week’s weigh-ins.'
      }</p></section>`,
    );
  }

  // events
  const ev = rmEvents(ph, tk),
    evRow = (e, past) =>
      `<div class="rm-ev ${past ? 'past' : ''}"><span class="rm-evd"><b>${pdate(e.d).getDate()}</b><small>${MONTHS[pdate(e.d).getMonth()].slice(0, 3)}</small></span><span class="grow" style="min-width:0"><b>${esc(e.t)}</b><small class="muted" style="display:block">${esc(niceDate(e.d))}${rmPhaseOf(dated, e.d) ? ' · ' + esc(rmPhaseOf(dated, e.d)) : ''}</small>${e.note ? `<small style="display:block">${esc(e.note)}</small>` : ''}</span>${edit ? `<button class="link" data-act="rmEv" data-id="${esc(e.id)}">Change</button>` : ''}</div>`;
  if (edit || ev.next.length || ev.past.length)
    out.push(
      `<section class="card stack" id="rmEvents"><div class="between"><h2>Events</h2>${edit ? `<button class="btn sm ghost" data-act="rmEv">${ic('plus')} Add</button>` : ''}</div>${
        ev.next.length || ev.past.length
          ? ev.next.map(e => evRow(e, false)).join('') +
            (ev.past.length
              ? `<div class="grp">Gone by</div>${ev.past
                  .slice(0, 5)
                  .map(e => evRow(e, true))
                  .join('')}`
              : '')
          : `<p class="small muted">A wedding, a holiday, a race or a busy week at work: anything that shapes the plan. ${esc(ctx.first)} sees them on their roadmap.</p>`
      }</section>`,
    );

  // the phases in full, week by week, with the coach's notes
  out.push(`<div class="grp wide">Week by week</div>${roadmapHtml(ph, weekOf, edit)}`);
  out.push(
    `<p class="tiny muted wide">${me ? 'Dates are the plan, not a promise of a result. Weekly figures are your own, from your diary.' : 'Weekly figures come from what ' + you + ' shares. A week with nothing shared shows no figures.'}</p>`,
  );
  return out.join('');
}
/* the phase a day falls in, by name */
const rmPhaseOf = (dated, d) => (dated.find(p => d >= p.from && d <= p.to) || {}).n || '';

/* ---------- the coach's Roadmap section of a client's page ---------- */
function cvRoadmap(c, D) {
  if (c.kind === 'me') return '';
  if (c.kind === 'live' && !c.link)
    return `<section class="card stack"><h2>Roadmap</h2><p class="small muted">Once ${esc(D.first)} accepts your invitation you can lay out their roadmap here.</p></section>`;
  const ph = rmOf(c);
  if (!ph)
    return `<section class="card stack wide" data-tour="client.roadmap"><h2>Roadmap</h2><p class="small muted">Lay out the months ahead for ${esc(D.first)}: the goal, named phases with what each aims for, and the events that matter to them, like a wedding or a holiday. Each week fills in with their averages against the targets, and their weight against what the plan expects. ${c.kind === 'live' ? 'They see the roadmap in their app.' : 'It stays in your account.'}</p><button class="btn" data-act="rmEdit" style="align-self:flex-start">${ic('flag')} Build their roadmap</button></section>`;
  return `${c.kind === 'sample' ? `<div class="banner wide" id="rmSample">${ic('users')}<span><b>Sample.</b> ${esc(D.first)} is a sample client, so the roadmap, its event and the weekly figures here are invented, to show what you will see. Changes stay on this device.</span></div>` : ''}${rmPageHtml(
    {
      ph,
      weekOf: rmWeekFn(c, D),
      wts: D.wts,
      goalKg: pgData(c, D).goalKg,
      first: D.first,
      edit: true,
      shareWeight: D.shares('weight'),
    },
  )}`;
}
/* the short card under Progress: where they are, and the way to the whole roadmap */
function rmCoachCard(c) {
  if (c.kind === 'me' || (c.kind === 'live' && !c.link)) return '';
  const ph = rmOf(c),
    w = ph && rmWhere(rmDated(ph), today());
  return `<section class="card stack"><div class="between"><h2>Roadmap</h2><button class="link" data-act="ccTab" data-t="road">Open</button></div><p class="small muted">${
    !ph
      ? 'No roadmap yet. Lay out the goal, phases and events in their Roadmap section.'
      : w.state === 'now'
        ? `${esc(w.p.n)}, week ${w.wk} of ${w.of}.${ph.sample ? ' Sample.' : ''}`
        : w.state === 'before'
          ? 'Starts the week of ' + wkDate(rmDated(ph)[0].from) + '.'
          : 'Every phase is done.'
  }</p></section>`;
}

/* ---------- saving: sent to a client with an account, kept on the device for anyone else ---------- */
async function rmKeep(c, ph) {
  const clean = rmClean(ph);
  if (c.kind === 'live') {
    if (!(await pushAssign(c.uid, 'phases', clean))) return false;
  } else if (c.kind === 'manual' || c.kind === 'sample') delete SAMPLE_RM[c.id];
  else return false;
  recOf(c.id).phases = clone(clean);
  saveCO();
  return true;
}

/* an event: a date, a name and a note, added or changed from the Events card */
let RMEV = null;
A.rmEv = ({ id }) => {
  const c = getClient(CC),
    ph = rmOf(c);
  if (!c) return;
  const e = (ph && (ph.ev || []).find(x => x.id === id)) || null;
  if (!e && ph && (ph.ev || []).length >= RM_EVENTS) return toast('Twenty events is the most a roadmap holds.');
  RMEV = { id: e ? e.id : '' };
  openSheet(
    `${sh(e ? 'Change the event' : 'Add an event')}<div class="sheet-b"><label class="f">What it is<input class="inp" id="rmeT" maxlength="60" value="${esc(e ? e.t : '')}" placeholder="Wedding, holiday, 10 km race" autocomplete="off"></label><label class="f">The day<input class="inp" type="date" id="rmeD" value="${e ? e.d : ''}"></label><label class="f">A note, optional<textarea class="inp" id="rmeN" rows="2" maxlength="200" placeholder="Plan for the weekend is in your notes">${esc(e ? e.note || '' : '')}</textarea></label><p class="tiny muted">${c.kind === 'live' ? esc(c.name.split(' ')[0]) + ' sees this on their roadmap.' : 'Kept in your account.'} Keep anything private in Notes.</p></div><div class="sheet-f">${e ? `<button class="btn ghost" data-act="rmEvDel">${ic('trash')} Remove</button>` : ''}<button class="btn" data-act="rmEvSave">Save</button></div>`,
  );
  $('#rmeT').focus();
};
A.rmEvSave = async () => {
  const c = getClient(CC),
    t = ($('#rmeT').value || '').trim().slice(0, 60),
    d = $('#rmeD').value || '';
  if (!t) return toast('Say what the event is.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return toast('Choose the day.');
  const ph = clone(rmOf(c) || { start: ckWeek(), list: [], notes: {} }),
    id = RMEV.id || newId(),
    e = { id, d, t, note: ($('#rmeN').value || '').trim().slice(0, 200) };
  delete ph.sample;
  ph.ev = (ph.ev || []).filter(x => x.id !== id).concat([e]);
  if (!ph.list.length) return toast('Build the roadmap first.');
  if (!(await rmKeep(c, ph))) return;
  closeSheet();
  renderClient();
  toast('Saved.', 'good');
};
A.rmEvDel = async () => {
  const c = getClient(CC),
    ph = clone(rmOf(c));
  delete ph.sample;
  ph.ev = (ph.ev || []).filter(x => x.id !== RMEV.id);
  if (!(await rmKeep(c, ph))) return;
  closeSheet();
  renderClient();
  toast('Removed.');
};

/* ---------- the client's side: their roadmap, a row on Today, a card in the Coach space ---------- */
const myRoadmap = () => {
  const ph = rmClean((P.co || {}).phases);
  return hasCoach() && ph && ph.list && ph.list.length && ph.start ? ph : null;
};
/* a line on where they are, for Today and the Coach space */
function rmMyLine() {
  const ph = myRoadmap();
  if (!ph) return '';
  const w = rmWhere(rmDated(ph), today());
  return w.state === 'now'
    ? `Phase ${w.i + 1}: ${esc(w.p.n)} · week ${w.wk} of ${w.of}`
    : w.state === 'before'
      ? 'Starts the week of ' + wkDate(w.p.from)
      : 'Every phase is done';
}
/* the tile: the phase and week, the next event, and the way to the page (Today's coach box, the Coach space) */
function rmTileHtml() {
  const ph = myRoadmap();
  if (!ph) return '';
  const nx = rmEvents(ph, today()).next[0];
  return `<button class="pstrip" data-act="rmMine" data-tour="me.roadmap">${ic('flag')}<span class="grow" style="min-width:0"><b>Your roadmap</b><small class="ell" style="display:block">${rmMyLine()}${nx ? ' · ' + esc(nx.t) + ' ' + esc(inDate(nx.d)) : ''}</small></span>${ic('chev-r')}</button>`;
}
A.rmMine = () => {
  const ph = myRoadmap();
  if (!ph) return;
  openSheet(
    `${sh('Your roadmap')}<div class="sheet-b stack rm-page" id="rmMineBody">${rmPageHtml({
      ph,
      weekOf: myWeek,
      wts: P.wts,
      goalKg: P.goalKg || 0,
      me: true,
      first: 'You',
      coach: (CG.coach && CG.coach.coach_name) || 'your coach',
      edit: false,
    })}</div>`,
    true,
  );
};

/* ---------- weight over the last seven days (P14): for a coach's Progress and the person's own Body view ----------
   The latest weigh-in, the 7-day average, and the week's low and high, so one heavy day reads as one day.
   `me` words it for the person. */
function wt7Html(wts, me) {
  const s = sevenDay(wts, today());
  if (!s) return '';
  const ch = sevenDayChange(wts, today()),
    st = (id, label, big, sub) =>
      `<div class="stat" id="${id}"><span>${label}</span><div class="num">${big}<small> kg</small></div>${sub ? `<small class="muted">${sub}</small>` : ''}</div>`;
  return `<div class="stat4 wt7" id="wt7">${st(
    'wt7Last',
    'Latest',
    s.last.kg,
    esc(inDate(s.last.d)).replace(/^./, m => m.toUpperCase()),
  )}${st(
    'wt7Avg',
    '7-day average',
    s.avg,
    ch == null
      ? s.n + ' weigh-in' + (s.n === 1 ? '' : 's')
      : ch === 0
        ? 'Same as the week before'
        : pgSign(ch) + ' kg on the week before',
  )}${st('wt7Lo', 'Low this week', s.lo, '')}${st('wt7Hi', 'High this week', s.hi, '')}</div>${
    s.n > 1 && s.hi - s.lo >= 1
      ? `<p class="tiny muted">${me ? 'Your' : 'Their'} weight moved ${r1(s.hi - s.lo)} kg within the week. A day’s weight moves with water and food; the average is the figure to watch.</p>`
      : ''
  }`;
}
/* the weight the person's own roadmap expects on a day, for their charts */
function rmExpectMine(day) {
  const ph = myRoadmap();
  if (!ph) return null;
  return rmExpected(rmDated(ph), rmStartKg(ph, P.wts), ph.gkg || P.goalKg || 0, day);
}
