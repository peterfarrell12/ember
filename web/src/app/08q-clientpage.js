/* ================= a client's page: its sections =================
   One client, laid out as a record with sections of its own: Overview, Nutrition, Training, Calendar,
   Check-ins, Progress, Habits, Files, Notes and Billing. The same sections show on a computer (a page beside
   the side bar) and on a phone (a sheet with a strip of sections that scrolls sideways).

   Everything here is drawn from what the coach already holds: their own record of the client (CO.clients),
   and, for someone with their own account, the copy that client's app sends (c.view, cut to what they
   share), their weekly summaries (CG.wk) and their form answers (CG.ck). Nothing here reads a client's rows.
   A figure the client does not share says "Not shared" rather than showing as empty. */
const CV = { tl: 'all', more: false, day: '', mon: '', sel: '', it: '' };
const cvReset = () => Object.assign(CV, { tl: 'all', more: false, day: '', mon: '', sel: '', it: '' });

/* the client's data in one shape, whatever kind of client they are */
function cvData(c) {
  const rec = CO.clients[c.id] || {},
    live = c.kind === 'live',
    me = c.kind === 'me',
    v = (live && c.view) || null,
    sd = c.kind === 'sample' ? sampleDiary(c) : null, // a sample client has a sample diary, made on the device
    sh = c.share || {};
  return {
    rec,
    live,
    me,
    own: c.kind === 'manual' || c.kind === 'sample',
    diary: live || me || !!sd, // there is a diary to read: their own, a client's shared copy, or a sample
    first: c.name.split(' ')[0],
    shares: a => !live || !!sh[a],
    hist: me ? P.hist : v ? v.profile.hist || {} : sd ? sampleHist(c, sd.hist) : {},
    days: me ? S.days : v ? v.days || {} : sd ? sd.days : {},
    t: me ? P.t : (v && v.profile.t) || (sd && !rec.tSet ? { ...sd.t, ...rec.t } : rec.t) || null, // a sample client's targets are part of the sample until the coach sets their own
    sess: me ? TR.sess : live ? (v && v.train && v.train.sess) || [] : rec.sess || [],
    lifts: me ? TR.lifts : live ? (v && v.train && v.train.lifts) || {} : rec.lifts || {},
    wts: me ? P.wts : live ? (v && v.profile.wts) || [] : rec.wts || [],
    plan: me ? P.plan : v ? v.profile.plan : null,
    cks: live && c.link ? (CG.ck || {})[c.link] || [] : sd ? sampleCheckins(c) : [],
  };
}
const cvOff = '<span class="muted">Not shared</span>';
const CV_SECS = [
  ['over', 'Overview'],
  ['food', 'Nutrition'],
  ['train', 'Training'],
  ['well', 'Wellness'],
  ['cal', 'Calendar'],
  ['road', 'Roadmap'],
  ['ck', 'Check-ins'],
  ['prog', 'Progress'],
  ['habits', 'Habits'],
  ['files', 'Files'],
  ['notes', 'Notes'],
  ['bill', 'Billing'],
  ['road', 'Roadmap'],
  ['sum', 'Where they stand'],
];
/* With an account a client's page has seven tabs (Cillian's feedback, 8 December 2026): Check-in, Calendar,
   Roadmap, Training, Nutrition, Progress, Notes. The sections are the same ones underneath, so every older way
   in (ccTab with a section's key) still lands: a tab holds one section or a few, and where it holds a few a short
   row under the tabs moves between them. Each line: the tab's name, then its sections with the name each has in
   that row. The first is the one the tab opens on. */
const CV_TABS7 = [
  [
    'Check-in',
    [
      ['over', 'This week'],
      ['ck', 'All check-ins'],
    ],
  ],
  ['Calendar', [['cal', 'Calendar']]],
  ['Roadmap', [['road', 'Roadmap']]],
  ['Training', [['train', 'Training']]],
  ['Nutrition', [['food', 'Nutrition']]],
  [
    'Progress',
    [
      ['prog', 'Body and strength'],
      ['sum', 'Where they stand'],
      ['well', 'Wellness'],
      ['habits', 'Habits'],
    ],
  ],
  [
    'Notes',
    [
      ['notes', 'Notes'],
      ['files', 'Files'],
      ['bill', 'Billing'],
    ],
  ],
];
const cvSeven = c => guided() && c.kind !== 'me';
/* the seven tabs for this client, each cut to the sections they have */
function cvTabs7(c) {
  const has = new Set(cvTabs(c).map(t => t[0]));
  return CV_TABS7.map(([name, secs]) => ({ name, secs: secs.filter(([k]) => has.has(k)) })).filter(t => t.secs.length);
}
function cvTabs(c) {
  const live = c.kind === 'live' && c.link;
  return CV_SECS.filter(
    ([k]) =>
      ((k !== 'road' && k !== 'sum') || cvSeven(c)) &&
      (k !== 'files' || live) &&
      (k !== 'bill' || trmCan(c) || (live && PAY.srv && PAY.srv.set_up)) &&
      (k !== 'ck' || live || c.kind === 'manual' || c.kind === 'sample') &&
      (k !== 'habits' || c.kind !== 'sample' || guided()) && // sample habits show with an account
      (k !== 'well' || c.kind !== 'me') &&
      (k !== 'road' || (c.kind !== 'me' && guided())), // with an account; the device-only tests keep the prototype's sections
  );
}

/* ---------- what the coach keeps about a client: a pinned note, goals, a record of changes ---------- */
/* a line in the record of what the coach changed for this client, newest first */
const CV_PART = {
  prog: 'Sent a programme',
  rehab: 'Sent a rehab plan',
  t: 'Sent new targets',
  tasks: 'Set daily tasks',
  habits: 'Changed their habits',
  supps: 'Changed their supplements',
  extras: 'Changed their own guides and files',
  steps: 'Set steps and cardio',
  mealplan: 'Sent a meal plan',
  phases: 'Changed the phases',
  ck: 'Set the check-in',
  consult: 'Sent the consultation form',
  self: 'Set the self check-in',
  ev: 'Offered a call or event',
  days: 'Suggested training days',
  race: 'Set their race',
  upd: 'Asked for an update',
};
function cvLog(id, s) {
  if (!id || id === 'me' || !s) return;
  const r = recOf(id);
  r.log = [{ ts: Date.now(), s: String(s).slice(0, 140) }].concat(r.log || []).slice(0, 60);
  saveCO();
}
A.cvWhy = ({ ts }) => {
  const r = CO.clients[CC] || {},
    e = (r.log || []).find(x => String(x.ts) === String(ts));
  if (!e) return;
  openSheet(
    `${sh('Why this change')}<div class="sheet-b"><p class="small muted">${esc(e.s)}, ${niceDate(dkey(new Date(e.ts))).toLowerCase()}.</p><label class="f">Your reason<textarea class="inp" id="cvWhyT" rows="3" maxlength="240" placeholder="Weight held for three weeks; down 100 kcal">${esc(e.why || '')}</textarea></label><p class="tiny muted">Only you see this. It is your record of why the plan changed.</p></div><div class="sheet-f"><button class="btn" data-act="cvWhySave" data-ts="${e.ts}">Save</button></div>`,
  );
};
A.cvWhySave = ({ ts }) => {
  const e = ((CO.clients[CC] || {}).log || []).find(x => String(x.ts) === String(ts));
  if (!e) return;
  e.why = ($('#cvWhyT').value || '').trim().slice(0, 240);
  saveCO();
  closeSheet();
  renderClient();
};
A.cvPin = ({ i }) => {
  const c = getClient(CC),
    n = (c.notes || [])[+i];
  if (!n || c.kind === 'me') return;
  recOf(c.id).pin = n.t;
  saveCO();
  renderClient();
  toast('Pinned to the top of their overview');
};
A.cvUnpin = () => {
  delete recOf(CC).pin;
  saveCO();
  renderClient();
};
A.cvGoal = () => {
  const c = getClient(CC);
  openSheet(
    `${sh('A goal for ' + c.name)}<div class="sheet-b"><label class="f">The goal<input class="inp" id="cvgT" maxlength="80" placeholder="Reach 72 kg, or run 5 km without stopping" autocomplete="off"></label><div class="grid2"><label class="f">Target weight in kg, optional<input class="inp" id="cvgK" inputmode="decimal"></label><label class="f">By, optional<input class="inp" type="date" id="cvgD" min="${today()}"></label></div><p class="tiny muted">With a target weight, Ember shows how far along they are from the weigh-ins they share. Goals are your own record; your client does not see them.</p></div><div class="sheet-f"><button class="btn" data-act="cvGoalSave">Add goal</button></div>`,
  );
  $('#cvgT').focus();
};
A.cvGoalSave = () => {
  const t = ($('#cvgT').value || '').trim().slice(0, 80),
    kg = r1(num($('#cvgK').value));
  if (!t) return toast('Say what the goal is.');
  const c = getClient(CC),
    D = cvData(c),
    last = D.wts[D.wts.length - 1],
    r = recOf(c.id);
  r.goals = (r.goals || [])
    .concat([
      {
        id: newId(),
        t,
        ...(kg >= 25 && kg <= 400 ? { kg, from: last ? last.kg : null } : {}),
        by: $('#cvgD').value || '',
        at: today(),
      },
    ])
    .slice(-8);
  saveCO();
  closeSheet();
  renderClient();
};
A.cvGoalDone = ({ id }) => {
  const g = ((CO.clients[CC] || {}).goals || []).find(x => x.id === id);
  if (!g) return;
  g.done = g.done ? '' : today();
  saveCO();
  renderClient();
};
A.cvGoalDel = ({ id }) => {
  const r = recOf(CC);
  r.goals = (r.goals || []).filter(x => x.id !== id);
  saveCO();
  renderClient();
};
function cvGoals(c, D) {
  if (D.me) return '';
  const gs = D.rec.goals || [],
    last = D.wts[D.wts.length - 1];
  return `<section class="card stack" id="cvGoals"><div class="between"><h2>Goals</h2><button class="link" data-act="cvGoal">Add</button></div>${
    gs.length
      ? gs
          .map(g => {
            const span = g.kg != null && g.from != null ? g.from - g.kg : 0,
              pct =
                span && last && D.shares('weight')
                  ? clamp(Math.round(((g.from - last.kg) / span) * 100), 0, 100)
                  : null;
            return `<div class="goal ${g.done ? 'done' : ''}"><button class="tick sm" data-act="cvGoalDone" data-id="${g.id}" aria-pressed="${!!g.done}" aria-label="Reached">${ic('check')}</button><span class="grow" style="min-width:0"><b>${esc(g.t)}</b><small class="muted">${[g.done ? 'Reached ' + niceDate(g.done).toLowerCase() : '', !g.done && g.by ? 'By ' + shortDate(g.by) : '', pct != null && !g.done ? pct + '% of the way, now ' + last.kg + ' kg' : ''].filter(Boolean).join(' · ') || 'Set ' + niceDate(g.at).toLowerCase()}</small>${pct != null && !g.done ? `<span class="bar good" style="margin-top:6px;display:block"><i style="width:${pct}%"></i></span>` : ''}</span><button class="icon-btn" data-act="cvGoalDel" data-id="${g.id}" aria-label="Remove this goal">${ic('x')}</button></div>`;
          })
          .join('')
      : `<p class="small muted">What ${esc(D.first)} is working towards, with a date if there is one.</p>`
  }</section>`;
}

/* ---------- overview ---------- */
/* the last seven days in eight figures; a figure the client does not share says so */
function cvWeekTiles(c, D) {
  const st = c.st || {},
    tk = today(),
    lines = Array.from({ length: 7 }, (_, i) => D.hist[addDays(tk, -i)]).filter(Boolean),
    avg = f => {
      const xs = lines.map(h => h[f]).filter(x => x > 0);
      return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    },
    steps = avg('st'),
    sleep = avg('sl'),
    a = adher(st),
    tile = (num, label, area) =>
      // a person's own page leaves out a figure nothing has fed yet (no watch, no sessions), not four loud "n/a"s
      num == null && D.me
        ? ''
        : `<div class="stat"><div class="num">${num == null ? (area && !D.shares(area) ? '<small class="muted">Not shared</small>' : 'n/a') : num}</div><span>${label}</span></div>`;
  return `<div class="stat4 cv-wk">${tile(st.logged7 != null ? st.logged7 + ' of 7' : null, 'Days of food logged', 'food')}${tile(st.kcalAvg ? fmt(st.kcalAvg) : null, st.kcalT ? 'kcal a day against ' + fmt(st.kcalT) : 'kcal a day', 'food')}${tile(st.protAvg ? st.protAvg + ' g' : null, st.protT ? 'Protein a day, of ' + st.protT + ' g' : 'Protein a day', 'food')}${tile(st.plan7 ? st.sess7 + ' of ' + st.plan7 : st.sess7 ? String(st.sess7) : null, a == null ? 'Sessions in 7 days' : 'Sessions in 7 days, ' + a + '%', 'training')}${tile(steps ? fmt(r0(steps)) : null, 'Steps a day', 'recovery')}${tile(sleep ? sleepTxt(sleep) : null, 'Sleep a night', 'recovery')}${tile(st.kg != null ? st.kg + ' kg' : null, st.kg30 != null ? (st.kg30 > 0 ? '+' : '') + st.kg30 + ' kg in a month' : 'Weight', 'weight')}${tile(st.ready != null ? st.ready + (st.readyK && st.readyK !== 'ck' ? '%' : '') : null, st.readyK && st.readyK !== 'ck' ? 'Recovery, from ' + esc(RD_SRC[st.readyK] || 'their watch').replace(/^your /, 'their ') : 'Recovery score', 'recovery')}</div>`;
}
/* up to twelve weeks side by side, newest first, each with the change from the week before */
function cvWeeksRows(c, D) {
  if (D.live) {
    const ws = c.link ? (CG.wk || {})[c.link] : [];
    if (ws === undefined) {
      cgWeeksLoad(c);
      return null;
    }
    return (ws || []).map(w => ({ week: w.week, ...w.data }));
  }
  // a client tracked by hand has no diary here, so food is left out rather than shown as nothing logged
  const all = { food: D.me, training: true, weight: true, recovery: D.me },
    hist = D.me ? P.hist : {},
    out = [];
  for (let i = 11; i >= 0; i--) {
    const week = addDays(weekStart(today()), -7 * i),
      d = weekSummary({ week, hist, wts: D.wts, sess: D.sess, planned: (c.st && c.st.plan7) || 0 }, all);
    if (d.days || d.weighs || d.sess) out.push({ ...d, week });
  }
  return out;
}
function cvWeeks(c, D) {
  const rows = cvWeeksRows(c, D);
  if (!rows || !rows.length) return '';
  const last = rows.slice(-12),
    none = '<span class="muted">none</span>',
    delta = (now, was, dp, unit) => {
      if (now == null || was == null || !now || !was) return '';
      const d = Math.round((now - was) * 10 ** dp) / 10 ** dp;
      return d ? `<small class="dl">${d > 0 ? '+' : ''}${dp ? d.toFixed(dp) : fmt(d)}${unit}</small>` : '';
    };
  const body = last
    .map((d, i) => {
      const p = last[i - 1] || {},
        food = d.days != null,
        wt = d.weighs != null,
        tr = d.sess != null;
      return `<tr><td class="muted">${wkDate(d.week)}</td>
        ${
          D.own
            ? ''
            : `<td>${food ? d.days + ' of 7' : cvOff}</td>
        <td>${food ? (d.days ? fmt(d.kcal) + delta(d.kcal, p.kcal, 0, '') : none) : cvOff}</td>
        <td>${food ? (d.days ? d.prot + ' g' + delta(d.prot, p.prot, 0, '') : none) : cvOff}</td>`
        }
        <td>${wt ? (d.weighs ? d.kg + ' kg' + delta(d.kg, p.kg, 1, '') : none) : cvOff}</td>
        <td>${tr ? d.sess + (d.plan ? ' of ' + d.plan : '') : cvOff}</td>
        ${
          D.own
            ? ''
            : `<td>${d.steps ? fmt(d.steps) + delta(d.steps, p.steps, 0, '') : tr || D.shares('recovery') ? none : cvOff}</td>
        <td>${d.hab ? d.hab.done + ' of ' + d.hab.of : ''}</td>`
        }</tr>`;
    })
    .reverse()
    .join('');
  return `<section class="card wide" id="cvWeeks"><div class="between"><h2>Week against week</h2><span class="muted small">Weekly averages, with the change from the week before</span></div><div class="tscroll" style="margin-top:8px"><table class="mini wkt"><tr><th>Week of</th>${D.own ? '' : '<th>Food logged</th><th>kcal a day</th><th>Protein</th>'}<th>Weight</th><th>Sessions</th>${D.own ? '' : '<th>Steps a day</th><th>Habits</th>'}</tr>${body}</table></div></section>`;
}
/* everything that happened, newest first, from what the coach holds */
const CV_TL = [
  ['all', 'All'],
  ['train', 'Training'],
  ['food', 'Food'],
  ['weight', 'Weight'],
  ['ck', 'Check-ins'],
  ['plan', 'Your changes'],
];
function cvEvents(c, D) {
  const out = [],
    from = addDays(today(), -45),
    add = (d, cat, k, s, extra) => d && d >= from && out.push({ d, cat, k, s, ...extra });
  if (D.own) {
    // a client the coach tracks by hand: their record already holds the list
    for (const e of c.ev || [])
      add(e.d, e.k === 'scale' ? 'weight' : e.k === 'edit' ? 'ck' : e.k === 'user' ? 'plan' : 'train', e.k, e.s);
  } else {
    D.sess.forEach((s, i) =>
      add(
        s.d,
        'train',
        s.prs ? 'trophy' : s.kind === 'rehab' ? 'pulse' : 'dumbbell',
        'Finished ' + s.n + ', ' + s.dur + ' min' + (s.prs ? ', ' + s.prs + ' record' + (s.prs === 1 ? '' : 's') : ''),
        { act: 'cvSess', i },
      ),
    );
    for (const w of D.wts) add(w.d, 'weight', 'scale', 'Weighed in at ' + w.kg + ' kg');
    for (const [d, h] of Object.entries(D.hist))
      if (h.n > 0)
        add(
          d,
          'food',
          'fork',
          'Logged ' +
            h.n +
            ' thing' +
            (h.n === 1 ? '' : 's') +
            ', ' +
            fmt(h.k) +
            ' kcal' +
            (h.p ? ', ' + h.p + ' g protein' : ''),
          D.days[d] ? { act: 'cvDay', d } : {},
        );
    for (const e of c.ev || []) if (e.k === 'alert') add(e.d, 'train', 'alert', e.s);
    for (const k of D.cks)
      add(dkey(new Date(k.created_at)), 'ck', 'edit', (k.kind === 'self' ? 'Filled in ' : 'Sent ') + ckLabel(k), {
        act: 'cgCkOpen',
        id: k.id,
      });
  }
  for (const e of D.rec.log || []) add(dkey(new Date(e.ts)), 'plan', 'pen', e.s + (e.why ? ': ' + e.why : ''));
  return out.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
}
function cvTimeline(c, D) {
  const all = cvEvents(c, D),
    list = all.filter(e => CV.tl === 'all' || e.cat === CV.tl),
    show = list.slice(0, CV.more ? 80 : 12);
  return `<section class="card wide" id="cvTimeline"><div class="between" style="flex-wrap:wrap;gap:8px"><h2>Timeline</h2><div class="chips">${CV_TL.filter(
    ([k]) => k === 'all' || all.some(e => e.cat === k),
  )
    .map(([k, l]) => `<button class="chip-b" data-act="cvTl" data-k="${k}" aria-pressed="${CV.tl === k}">${l}</button>`)
    .join('')}</div></div>${
    show.length
      ? show
          .map(e => {
            const inner = `<span class="av sm">${ic(e.k || 'dumbbell')}</span><span class="grow" style="min-width:0"><span class="small" style="display:block">${esc(e.s)}</span></span><span class="tiny muted" style="white-space:nowrap">${niceDate(e.d)}</span>`;
            return e.act
              ? `<button class="crow" data-act="${e.act}" ${e.i != null ? `data-i="${e.i}"` : ''} ${e.d && e.act === 'cvDay' ? `data-d="${e.d}"` : ''} ${e.id ? `data-id="${e.id}"` : ''}>${inner}</button>`
              : `<div class="crow" style="cursor:default">${inner}</div>`;
          })
          .join('') +
        (list.length > show.length
          ? `<button class="link" data-act="cvMore" style="margin-top:8px">Show ${list.length - show.length} more</button>`
          : '')
      : `<p class="empty">${D.live && !c.view ? 'Nothing to show until they share something.' : 'Nothing in the last six weeks.'}</p>`
  }</section>`;
}
A.cvTl = ({ k }) => {
  CV.tl = k;
  CV.more = false;
  renderClient();
};
A.cvMore = () => {
  CV.more = true;
  renderClient();
};
A.cvSess = ({ i }) => {
  const c = getClient(CC),
    s = cvData(c).sess[+i];
  if (!s) return;
  sessSheet(s);
  // what the coach has said about this session, and a way to say something
  if (c.link && s.id)
    topSheet()
      .querySelector('.sheet-b')
      .insertAdjacentHTML(
        'beforeend',
        `${cmtMine(c, 'sess', s.id)}<button class="btn sm ghost" data-act="cmtOn" data-k="sess" data-d="${s.d}" data-id="${esc(s.id)}" data-n="${esc(s.n)}" style="align-self:flex-start">${ic('chat')} Comment on this session</button>`,
      );
};
A.cvDay = ({ d }) => {
  CV.day = d;
  A.ccTab({ t: 'food' });
};
function cvOverview(c, D) {
  // a client's Overview is the fuller one (08vi-overview.js); this one is your own diary seen as a client
  if (c.kind !== 'me') return ovPage(c, D);
  const al = alertsFor(c.st, c),
    pin = D.rec.pin;
  return `${cgClientNote(c)}${pin ? `<div class="banner cv-pin">${ic('flag')}<span style="white-space:pre-wrap">${esc(pin)} <button class="link" data-act="cvUnpin">Unpin</button></span></div>` : ''}${al.length ? `<div class="banner" style="background:var(--ember-soft)">${ic('alert')}<span>${esc(al.join('. '))}.${c.kind !== 'me' && AI.sample ? ` <button class="link" data-act="coBriefDraft">Draft a message about this</button>` : ''}</span></div>` : ''}
    ${cvWeekTiles(c, D)}${cvFlagsCard(c)}${cvStall(c, D)}${cgClientCheckins(c)}${cgClientEngage(c)}${cvGoals(c, D)}${cvWeeks(c, D)}${cvTimeline(c, D)}
    ${c.kind === 'me' ? `<button class="btn ghost" data-act="modeToggle">${ic('swap')} Open my own view</button>` : ''}`;
}

/* ---------- nutrition: targets, and the diary as the coach may see it ---------- */
const cvNear = (k, t) => (t ? (k < t * 0.9 ? 'under' : k > t * 1.1 ? 'over' : 'in') : 'in');
function cvDiary(c, D) {
  if (!D.shares('food'))
    return `<section class="card wide"><h2>Food diary</h2><p class="empty">${esc(D.first)} does not share food with you. They can switch it on under ${setAt('coach')}.</p></section>`;
  if (!D.diary)
    return `<section class="card wide"><h2>Food diary</h2><p class="empty">A food diary shows here for clients with their own Ember account who share food with you.</p></section>`;
  const keys = Object.keys(D.days)
    .filter(k => (D.days[k].e || []).length)
    .sort()
    .slice(-14);
  if (!keys.length)
    return `<section class="card wide"><h2>Food diary</h2><p class="empty">Nothing logged in the last fortnight.</p></section>`;
  // with an account the day is chosen in the card at the top of Nutrition, which also offers days with nothing in them
  if (guided() && CV.day && !keys.includes(CV.day) && CV.day >= addDays(today(), -13) && CV.day <= today())
    return `<section class="card wide stack" id="cvDiary"><div class="between"><h2>Food diary</h2><span class="muted small">The last fortnight, as ${esc(D.first)} logged it</span></div><p class="empty">Nothing logged on ${CV.day === today() ? 'today yet' : longDate(CV.day)}.</p></section>`;
  const sel = keys.includes(CV.day) ? CV.day : keys[keys.length - 1],
    d = { e: [], x: [], ...D.days[sel] },
    t = totals(d),
    tg = D.t || {},
    strip = keys
      .map(k => {
        const kc = r0((D.days[k].e || []).reduce((n, e) => n + (e.k || 0), 0));
        return `<button class="dchip ${cvNear(kc, tg.k)}" data-act="cvDaySel" data-d="${k}" aria-pressed="${k === sel}" aria-label="${longDate(k)}, ${fmt(kc)} kcal"><small>${WD[wdOf(k)]}</small><b class="tn">${pdate(k).getDate()}</b><span class="tn">${fmt(kc)}</span></button>`;
      })
      .join('');
  const meals = Object.keys(MEALS)
    .map(m => {
      const es = d.e.filter(e => e.m === m);
      if (!es.length) return '';
      return `<div class="grp between"><span>${MEALS[m]}</span><span class="tn">${fmt(r0(es.reduce((n, e) => n + (e.k || 0), 0)))} kcal · ${r0(es.reduce((n, e) => n + (e.p || 0), 0))} g protein</span></div>${es
        .map(
          e =>
            `<div class="entry" style="cursor:default"><span class="n">${esc(e.n)}</span><span class="k">${fmt(e.k)}</span><span class="s">${srcBadge(e.src)}<span class="ell">${esc(
              [
                e.t && dkey(new Date(e.t)) === sel ? hm(e.t) : '',
                e.b,
                e.g ? e.g + ' g' : e.u,
                r0(e.p || 0) + ' g protein',
                r0(e.c || 0) + ' g carbs',
                r0(e.f || 0) + ' g fat',
              ]
                .filter(Boolean)
                .join(' · '),
            )}</span></span></div>${cmtMine(c, 'meal', e.id)}${D.live && c.link ? `<button class="link cmt-b" data-act="cmtOn" data-k="meal" data-d="${sel}" data-id="${esc(e.id)}" data-n="${esc(e.n)}">Comment</button>` : ''}`,
        )
        .join('')}`;
    })
    .join('');
  const est = d.e.filter(e => e.src === 'AI' || e.src === 'AK').length,
    bar = (l, v, tgt, u, cls) =>
      `<div><div class="between small"><span>${l}</span><span class="tn"><b>${fmt(r0(v))}</b>${tgt ? '<span class="muted"> of ' + fmt(tgt) + '</span>' : ''} ${u}</span></div><div class="bar ${cls}"><i style="width:${tgt ? Math.min(100, Math.round((v / tgt) * 100)) : 0}%"></i></div></div>`,
    line = [
      r0(t.fi) + ' g fibre',
      r0(t.su) + ' g sugars',
      r0(t.sf) + ' g saturates',
      r1((t.na * 2.5) / 1000) + ' g salt',
      d.w ? fmt(d.w) + ' ml water' : '',
    ]
      .filter(Boolean)
      .join(' · '),
    missing = Object.keys(MEALS).filter(m => !d.e.some(e => e.m === m));
  return `<section class="card wide stack" id="cvDiary"><div class="between"><h2>Food diary</h2><span class="muted small">The last fortnight, as ${esc(D.first)} logged it</span></div>
    ${
      guided()
        ? `<div class="between"><b>${sel === today() ? 'Today' : longDate(sel)}</b>${d.done ? '<span class="pill good">Day closed</span>' : ''}</div><p class="small muted">${line}${missing.length && sel < today() ? '. Nothing logged for ' + missing.map(m => MEALS[m].toLowerCase()).join(' or ') : ''}.</p>`
        : `<div class="dstrip">${strip}</div>
    <div><div class="between"><b>${sel === today() ? 'Today' : longDate(sel)}</b>${d.done ? '<span class="pill good">Day closed</span>' : ''}</div><div class="nu-day">${bar('Calories', t.k, tg.k, 'kcal', cvNear(t.k, tg.k) === 'over' ? 'gold' : '')}${bar('Protein', t.p, tg.p, 'g', 'p')}${bar('Carbs', t.c, tg.c, 'g', 'c')}${bar('Fat', t.f, tg.f, 'g', 'f')}</div><p class="small muted" style="margin-top:8px">${line}${missing.length && sel < today() ? '. Nothing logged for ' + missing.map(m => MEALS[m].toLowerCase()).join(' or ') : ''}.</p></div>`
    }
    <div>${meals}</div>${cmtMine(c, 'day', sel)}${D.live && c.link ? `<button class="btn sm ghost" data-act="cmtOn" data-k="day" data-d="${sel}" data-id="${sel}" data-n="" style="align-self:flex-start">${ic('chat')} Comment on this day</button>` : ''}
    <p class="tiny muted">${est ? est + ' of ' + d.e.length + ' entries ' + (est === 1 ? 'is' : 'are') + ' marked Estimate or Recalled: Ember AI or the person worked those figures out, they were not read from a label or a food table. ' : ''}The badge beside each entry says where its figures came from.</p></section>`;
}
A.cvDaySel = ({ d, go }) => {
  CV.day = d;
  renderClient();
  // from the table of days, go to the diary it opens
  if (go && $('#cvDiary')) $('#cvDiary').scrollIntoView({ block: 'start', behavior: 'smooth' });
};
/* eight weeks of days, coloured by how close the day's calories came to today's target */
function cvGrid(c, D) {
  if (!D.shares('food') || !D.diary) return '';
  const tg = (D.t || {}).k,
    end = addDays(weekStart(today()), 6),
    keys = Array.from({ length: 56 }, (_, i) => addDays(end, i - 55)),
    past = keys.filter(k => k <= today()),
    logged = past.filter(k => (D.hist[k] || {}).n > 0 && !(D.hist[k] || {}).im),
    near = logged.filter(k => cvNear(D.hist[k].k, tg) === 'in');
  if (!logged.length) return '';
  return `<section class="card stack" id="cvGrid"><div class="between"><h2>Eight weeks</h2><span class="muted small">${logged.length} of ${past.length} days logged${tg ? ', ' + near.length + ' within 10% of target' : ''}</span></div>
    <div><div class="calhd">${WD.map(w => `<span>${w}</span>`).join('')}</div><div class="agrid">${keys
      .map(k => {
        const h = D.hist[k],
          on = h && h.n > 0 && !h.im;
        return `<i class="${k > today() ? 'fut' : on ? cvNear(h.k, tg) : 'none'}" title="${shortDate(k)}${on ? ': ' + fmt(h.k) + ' kcal' : k > today() ? '' : ': nothing logged'}"></i>`;
      })
      .join('')}</div></div>
    <div class="row tiny muted" style="gap:12px;flex-wrap:wrap"><span class="row" style="gap:5px"><i class="ag-k in"></i>Within 10%</span><span class="row" style="gap:5px"><i class="ag-k under"></i>Under</span><span class="row" style="gap:5px"><i class="ag-k over"></i>Over</span><span class="row" style="gap:5px"><i class="ag-k none"></i>Not logged</span></div>
    <p class="tiny muted">Each day against the target ${D.me ? 'you' : 'they'} have today${tg ? ', ' + fmt(tg) + ' kcal' : ''}. A day brought in from another app is not counted.</p></section>`;
}
/* every target set for this client, and what the main ones come to */
function cvTargetsCard(c, D) {
  const tg = D.me ? P.t : c.kind === 'sample' ? D.t : D.rec.t,
    kg = D.wts.length ? D.wts[D.wts.length - 1].kg : (c.st || {}).kg || 0,
    steps = (D.rec.steps || {}).goal,
    cell = (v, l, sub) => `<div><b class="tn">${v}</b><span>${l}</span>${sub ? `<small>${sub}</small>` : ''}</div>`,
    pct = x => (tg.k ? Math.round((x / tg.k) * 100) + '% of calories' : '');
  if (!tg)
    return `<section class="card stack" id="cvTargets"><div class="between"><h2>Nutrition targets</h2><span class="row" style="gap:12px">${D.me ? '' : `<button class="link" data-act="nfOpen" data-c="${esc(c.id)}">Work it out</button>`}<button class="link" data-act="coTargets">Set</button></span></div><p class="small muted">None set. Calories, protein, carbohydrate, fat, fibre, water and the limits you want kept to.</p></section>`;
  return `<section class="card stack" id="cvTargets"><div class="between"><h2>Nutrition targets</h2><span class="row" style="gap:12px">${D.me ? '' : `<button class="link" data-act="nfOpen" data-c="${esc(c.id)}" id="nfFrom">Calculator and meal plan</button>`}<button class="link" data-act="coTargets">${D.me ? 'Set' : 'Change'}</button></span></div>
    <div class="tg-grid">${cell(fmt(tg.k), 'kcal a day', tg.kT ? fmt(tg.kT) + ' on training days' : '')}${tg.p ? cell(tg.p + ' g', 'Protein', [pct(tg.p * 4), kg ? r1(tg.p / kg) + ' g per kg' : ''].filter(Boolean).join(' · ')) : ''}${tg.c ? cell(tg.c + ' g', 'Carbohydrate', pct(tg.c * 4)) : ''}${tg.f ? cell(tg.f + ' g', 'Fat', pct(tg.f * 9)) : ''}${tg.fi ? cell(tg.fi + ' g', 'Fibre') : ''}${tg.w ? cell(fmt(tg.w) + ' ml', 'Water') : ''}${tg.su ? cell(tg.su + ' g', 'Sugars, at most') : ''}${tg.sf ? cell(tg.sf + ' g', 'Saturates, at most') : ''}${tg.sa ? cell(tg.sa + ' g', 'Salt, at most') : ''}${tg.caf ? cell(tg.caf + ' mg', 'Caffeine, at most') : ''}${steps ? cell(fmt(steps), 'Steps a day') : ''}</div>
    ${!D.me && tg.ex ? `<p class="tiny muted">Exercise they log is added to that day's budget. You turned this on; it is off for everyone else.</p>` : ''}
    ${D.live && D.t && D.t.k !== tg.k ? `<p class="tiny muted">In their app today: ${esc(tgWords(D.t))}. What you set is an offer until they accept it.</p>` : ''}${
      !D.me && !(tg.c && tg.f && tg.fi && tg.w)
        ? `<p class="tiny muted">${[
            !tg.c || !tg.f ? 'carbohydrate and fat' : '',
            !tg.fi ? 'fibre' : '',
            !tg.w ? 'water' : '',
          ]
            .filter(Boolean)
            .join(', ')
            .replace(/^./, x => x.toUpperCase())} not set yet.</p>`
        : ''
    }</section>`;
}
const cvStall = (c, D) =>
  D.live && c.link && !c.paused && (CG.wk || {})[c.link]
    ? (card => (card ? card + cyStallNote(c) : ''))(cgStallCard(c, CG.wk[c.link]))
    : '';
/* the section itself, cvNutrition, is in 08vc-nutrition.js with the cards that go into depth */

/* ---------- training ---------- */
function cvTraining(c, D) {
  const st = c.st || {},
    rec = D.rec,
    nx = D.own && rec.prog ? rec.prog.days[(rec.progAt || 0) % rec.prog.days.length] : null,
    rp = D.own && rec.rehab ? rehabPlan(rec.rehab.id) : null,
    prs = Object.entries(D.lifts)
      .filter(([id, L]) => L.pr && isLift(id))
      .sort((x, y) => y[1].pr - x[1].pr)
      .slice(0, 6);
  return `${c.kind !== 'me' ? trTop(c, D) : ''}<section class="card stack"><div class="between"><h2>Programme</h2><button class="link" data-act="coPick" data-what="prog">${st.progN ? 'Change' : 'Assign'}</button></div><p class="small ${st.progN ? '' : 'muted'}">${st.progN ? esc(st.progN) + ' · week ' + st.progWk + (st.progWeeks ? ' of ' + st.progWeeks : '') : D.shares('training') ? 'Nothing assigned yet.' : 'Training is not shared, so you cannot see what they are following.'}</p>
        ${nx ? `<p class="small">Next: <b>${esc(nx.n)}</b>${nx.focus ? ' · ' + esc(nx.focus) : ''}</p><button class="btn ember" data-act="coStart">${ic('play', 'fill')} Run this session with ${esc(D.first)}</button><div class="row" style="gap:16px;flex-wrap:wrap"><button class="link" data-act="coEditProg">Edit for ${esc(D.first)}</button><button class="link" data-act="coCopyPlan">Copy plan as text</button></div>` : ''}${D.live && c.link && (st.progN || rec.hold) ? `<div class="between"><span class="small ${rec.hold ? '' : 'muted'}">${rec.hold ? 'Paused ' + inDate(rec.hold.d) + (rec.hold.why ? ': ' + esc(rec.hold.why) : '') : 'Away or ill? Pause it and it carries on from the same session.'}</span><button class="link" data-act="coHold" id="coHold">${rec.hold ? 'Start it again' : 'Pause'}</button></div>` : ''}</section>
      <section class="card stack"><div class="between"><h2>Rehab</h2><button class="link" data-act="coPick" data-what="rehab">${st.rehabN ? 'Change' : 'Assign'}</button></div><p class="small ${st.rehabN ? '' : 'muted'}">${st.rehabN ? esc(st.rehabN) + ' · phase ' + st.rehabPh + (rp ? ' of ' + rp.phases.length + ': ' + esc(rp.phases[rec.rehab.phase].n) : '') + (st.pain != null ? ' · last pain score ' + st.pain + '/10' : '') : 'No rehab plan.'}</p>
        ${rp ? `<button class="btn" data-act="coRehabGo">${ic('play', 'fill')} Run the rehab session</button><div class="row" style="gap:16px;flex-wrap:wrap">${rec.rehab.phase < rp.phases.length - 1 ? `<button class="link" data-act="coRehabPhase" data-n="1">Move to phase ${rec.rehab.phase + 2}</button>` : ''}${rec.rehab.phase > 0 ? `<button class="link" data-act="coRehabPhase" data-n="-1">Back a phase</button>` : ''}<button class="link" data-act="coRehabPhase" data-n="0" style="color:var(--muted)">End rehab</button></div>` : ''}</section>
      ${cgDaysCard(c)}${cgStepsCard(c)}${cgPackCard(c)}${cvTrainReview(c, D)}
      ${D.own ? `<div class="two"><button class="btn sm ghost" data-act="coQuick">${ic('play', 'fill')} Quick session</button><button class="btn sm ghost" data-act="coLogSess">${ic('edit')} Add one by hand</button></div>` : ''}
      <section class="card" id="cvSess"><h2>Sessions</h2>${
        !D.shares('training')
          ? `<p class="empty">Training is not shared with you.</p>`
          : D.sess.length
            ? D.sess
                .slice(0, 14)
                .map(
                  (s, k) =>
                    `<button class="entry" data-act="${D.me ? 'sessView' : D.own ? 'coSess' : 'cvSess'}" data-id="${D.me ? s.id : k}" data-i="${k}"><span class="n">${esc(s.n)}</span><span class="k muted small">${s.dur ? s.dur + ' min' : ''}</span><span class="s">${niceDate(s.d)}${s.sets ? ' · ' + s.sets + ' sets' : ''}${s.vol ? ' · ' + fmt(s.vol) + ' kg' : ''}${s.rpe && s.kind !== 'rehab' ? ' · effort ' + s.rpe + '/10' : ''}${s.prs ? ' · ' + s.prs + ' record' + (s.prs === 1 ? '' : 's') : ''}</span></button>`,
                )
                .join('')
            : `<p class="empty">No sessions logged yet.</p>`
      }</section>
      <section class="card"><h2>Strongest lifts</h2>${prs.length ? prs.map(([id, L]) => `<div class="entry" style="cursor:default"><span class="n">${esc(exn(id))}</span><span class="k">${r0(L.pr)} kg</span><span class="s">${srcBadge('AI')} one-rep max worked out from their sets${L.last && L.last[0] ? ' · last ' + L.last[0][0] + ' kg × ' + L.last[0][1] : ''}</span></div>`).join('') : `<p class="empty">Records appear once weighted sets are logged.</p>`}</section>`;
}

/* ---------- calendar: the client's month ---------- */
function cvCalendar(c, D) {
  // a client's calendar is the fuller one (08vj-calendar.js); this one is your own diary seen as a client
  if (c.kind !== 'me') return calPage(c, D);
  const tk = today(),
    mon = /^\d{4}-\d\d$/.test(CV.mon) ? CV.mon : tk.slice(0, 7),
    y = +mon.slice(0, 4),
    m = +mon.slice(5) - 1,
    first = new Date(y, m, 1),
    lead = (first.getDay() + 6) % 7,
    dim = new Date(y, m + 1, 0).getDate(),
    start = addDays(dkey(first), -lead),
    keys = Array.from({ length: Math.ceil((lead + dim) / 7) * 7 }, (_, i) => addDays(start, i)),
    sel = CV.sel && CV.sel.slice(0, 7) === mon ? CV.sel : tk.slice(0, 7) === mon ? tk : dkey(first);
  const calls = D.rec.calls || [],
    resp = c.resp || {},
    planned = k => !!(D.plan && (D.plan.days || []).includes(wdOf(k)) && k > tk && D.shares('training')),
    on = k => ({
      sess: D.sess.filter(s => s.d === k),
      calls: calls.filter(e => e.d === k),
      cks: D.cks.filter(x => dkey(new Date(x.created_at)) === k),
      h: D.hist[k],
      w: D.wts.find(x => x.d === k),
    });
  const cells = keys
    .map(k => {
      const o = on(k),
        out = pdate(k).getMonth() !== m,
        marks = o.sess
          .map(s => `<i class="${s.kind === 'rehab' ? 'rehab' : 'train'} done"></i>`)
          .concat(
            !o.sess.length && planned(k) ? ['<i class="train"></i>'] : [],
            o.calls.map(e => `<i class="ev ${(resp['ev' + e.id] || {}).yes ? 'done' : ''}"></i>`),
            o.cks.map(() => '<i class="ck done"></i>'),
          )
          .slice(0, 3)
          .join('');
      return `<button class="cd ${k === tk ? 'now' : ''} ${k === sel ? 'sel' : ''} ${out ? 'out' : ''}" data-act="cvCalSel" data-d="${k}" aria-label="${longDate(k)}"><b class="tn">${pdate(k).getDate()}</b><span class="cm">${marks}</span>${o.h && o.h.n ? `<u class="${o.h.zn ? 'zn' : ''}"></u>` : ''}</button>`;
    })
    .join('');
  const o = on(sel),
    ph = D.rec.phases ? phaseDates(D.rec.phases).find(p => sel >= p.from && sel <= p.to) : null,
    row = (icon, cls, title, sub, act = '') =>
      `<${act ? 'button' : 'div'} class="ag ${act ? '' : 'done'}" ${act} style="width:100%;text-align:left"><span class="tm tn"></span><span class="ag-i ${cls}">${ic(icon)}</span><span class="grow"><b>${title}</b><small>${sub}</small></span></${act ? 'button' : 'div'}>`,
    items = o.sess
      .map(s =>
        row(
          'check',
          s.kind === 'rehab' ? 'rehab' : 'train',
          esc(s.n),
          (s.dur ? s.dur + ' min' : '') +
            (s.sets ? (s.dur ? ', ' : '') + s.sets + ' sets' : '') +
            (s.prs ? ', ' + s.prs + ' record' + (s.prs === 1 ? '' : 's') : ''),
          D.own || D.me ? '' : `data-act="cvSess" data-i="${D.sess.indexOf(s)}"`,
        ),
      )
      .concat(
        !o.sess.length && planned(sel)
          ? [row('dumbbell', 'train', 'A session is planned', 'From the days they train on')]
          : [],
        o.calls.map(e => {
          const r = resp['ev' + e.id];
          return row(
            'clock',
            'ev',
            esc(e.t),
            (e.tm ? e.tm + ', ' : '') + (r ? (r.yes ? 'in their calendar' : 'declined') : 'offered, not answered yet'),
          );
        }),
        o.cks.map(k =>
          row(
            'edit',
            'ev',
            esc(ckLabel(k)),
            k.feedback ? 'Answered' : 'Waiting for your reply',
            `data-act="cgCkOpen" data-id="${k.id}"`,
          ),
        ),
      ),
    facts = [
      o.h && o.h.n ? fmt(o.h.k) + ' kcal' + (o.h.p ? ' and ' + o.h.p + ' g protein' : '') + ' logged' : '',
      o.h && o.h.st ? fmt(o.h.st) + ' steps' : '',
      o.h && o.h.sl ? sleepTxt(o.h.sl) + ' asleep' : '',
      o.w ? 'weighed ' + o.w.kg + ' kg' : '',
    ]
      .filter(Boolean)
      .join(', ');
  return `<section class="card wide stack" id="cvCal"><div class="between"><h2>${MONTHS[m]} ${y}</h2><div class="row" style="gap:6px">${mon !== tk.slice(0, 7) ? `<button class="btn sm ghost" data-act="cvCalNav" data-n="0">Today</button>` : ''}<button class="icon-btn solid" data-act="cvCalNav" data-n="-1" aria-label="Earlier">${ic('chev-l')}</button><button class="icon-btn solid" data-act="cvCalNav" data-n="1" aria-label="Later">${ic('chev-r')}</button></div></div>
    <div class="cv-cal"><div><div class="calhd">${WD.map(w => `<span>${w}</span>`).join('')}</div><div class="calgrid">${cells}</div>
      <div class="row tiny muted" style="gap:12px;margin-top:10px;flex-wrap:wrap"><span class="row cm" style="gap:5px;height:auto"><i class="train done"></i>Trained</span><span class="row cm" style="gap:5px;height:auto"><i class="train"></i>Planned</span><span class="row cm" style="gap:5px;height:auto"><i class="rehab done"></i>Rehab</span><span class="row cm" style="gap:5px;height:auto"><i class="ev done"></i>Call or event</span><span class="row cm" style="gap:5px;height:auto"><i class="ck done"></i>Check-in</span><span class="row" style="gap:5px"><u class="lg"></u>Food logged</span></div></div>
    <div class="stack"><div class="between"><b>${sel === tk ? 'Today' : longDate(sel)}</b>${D.live && c.link ? `<button class="btn sm ghost" data-act="coEv" data-date="${sel >= tk ? sel : ''}">${ic('plus')} Call or event</button>` : ''}</div>${ph ? `<span class="pill" style="align-self:flex-start">${esc(ph.n)}, week ${Math.floor((pdate(sel) - pdate(ph.from)) / 6048e5) + 1} of ${ph.w || 1}</span>` : ''}
      <div>${items.join('') || `<p class="empty">Nothing ${sel > tk ? 'planned' : 'recorded'} for this day.</p>`}</div>
      ${facts ? `<p class="small muted">${facts.charAt(0).toUpperCase() + facts.slice(1)}.${D.days[sel] && (D.days[sel].e || []).length ? ` <button class="link" data-act="cvDay" data-d="${sel}">Open the diary for this day</button>` : ''}</p>` : ''}</div></div>
    <p class="tiny muted">${D.live ? 'Drawn from what ' + esc(D.first) + ' shares: sessions and weigh-ins they logged, days with food in the diary, and the calls you offered.' : 'Sessions, weigh-ins and check-ins from your record of ' + esc(D.first) + '.'}</p></section>`;
}
A.cvCalSel = ({ d }) => {
  CV.sel = d;
  CV.mon = d.slice(0, 7);
  renderClient();
};
A.cvCalNav = ({ n }) => {
  if (+n === 0) {
    CV.mon = today().slice(0, 7);
    CV.sel = today();
  } else {
    const cur = /^\d{4}-\d\d$/.test(CV.mon) ? CV.mon : today().slice(0, 7),
      d = new Date(+cur.slice(0, 4), +cur.slice(5) - 1 + +n, 1);
    CV.mon = dkey(d).slice(0, 7);
    CV.sel = '';
  }
  renderClient();
};

/* ---------- check-ins, progress, habits, files, notes, billing ---------- */
/* cvCheckins: 08vo-ckpage.js */
function cvProgress(c, D) {
  const sg = v => (v == null ? '' : (v > 0 ? '+' : '') + v + ' kg in a month'),
    wts = D.me
      ? trendSeries()
          .slice(-16)
          .map(w => ({ d: w.d, v: r1(w.t) }))
      : D.wts.slice(-16).map(w => ({ d: w.d, v: w.kg }));
  return `<section class="card stack" id="cvWeight"><div class="between"><h2>Weight</h2>${D.own ? `<button class="btn sm ghost" data-act="coWeigh">${ic('plus')} Weigh-in</button>` : `<span class="muted small">${esc(sg((c.st || {}).kg30))}</span>`}</div>${
    !D.shares('weight')
      ? `<p class="small muted">Weight is not shared with you.</p>`
      : miniLine(wts, 'Weight over time') ||
        `<p class="small muted">${wts.length ? 'One weigh-in so far: ' + wts[0].v + ' kg.' : 'No weigh-ins yet.'}</p>`
  }</section>${cgPhysique(c)}${cvRecovery(c, D)}${cvReportCard(c)}${cgPhasesCard(c)}<div class="grp">Photos</div>${clientPhotos(c)}`;
}
function cvHabits(c, D) {
  const tasks = D.me
      ? P.tasks.map(t => (t.auto ? TASK_AUTO[t.auto][0] : t.t))
      : (D.rec.tasks || []).map(k => (TASK_AUTO[k] ? TASK_AUTO[k][0] : k)),
    st = c.st || {},
    wk = (D.live && c.link && (CG.wk || {})[c.link]) || [],
    hab = wk.filter(w => w.data && w.data.hab).slice(-8);
  return `<section class="card stack"><div class="between"><h2>Daily tasks</h2><button class="link" data-act="coTasks">Set</button></div><p class="small ${tasks.length ? '' : 'muted'}">${tasks.length ? esc(tasks.join(' · ')) : 'None set.'}${st.tasksTot ? ' Today: ' + st.tasksDone + ' of ' + st.tasksTot + '.' : ''}</p></section>${cgHabitsCard(c, D)}${
    hab.length
      ? `<section class="card wide stack"><h2>Habits ticked, week by week</h2>${hab
          .reverse()
          .map(
            w =>
              `<div><div class="between small"><span>Week of ${wkDate(w.week)}</span><b class="tn">${w.data.hab.done} of ${w.data.hab.of}</b></div><div class="bar ${w.data.hab.done / w.data.hab.of >= 0.8 ? 'good' : ''}" style="margin-top:4px"><i style="width:${Math.round((w.data.hab.done / w.data.hab.of) * 100)}%"></i></div></div>`,
          )
          .join('')}<p class="tiny muted">Every habit you set, added up for each week.</p></section>`
      : ''
  }`;
}
function cvFiles(c) {
  return `${cvPackages(c)}${cvCourses(c)}${cgListCard(c, 'extras')}<section class="card stack"><h2>Your guides and files</h2><p class="small muted">What every client of yours gets: links and notes in the folders you name.</p><button class="btn sm ghost" data-act="coVault" style="align-self:flex-start">${ic('db')} Open Guides and files</button></section>`;
}
/* a client's phone number: the coach's own note of it, brought over with their list or typed here; never sent */
function cvContact(c, D) {
  if (D.me || c.kind === 'sample' || !guided()) return '';
  const ph = D.rec.ph || '',
    tel = ph.replace(/[^\d+]/g, '');
  return `<section class="card stack" id="cvContact"><h2>Contact</h2><label class="f">Phone<input class="inp" type="tel" inputmode="tel" maxlength="30" value="${esc(ph)}" data-on="cvPhone" placeholder="Add a number" autocomplete="off"></label>
    <div class="row" style="gap:var(--s3);align-items:center"><a class="btn sm ghost" href="tel:${esc(tel)}" id="cvCall" ${ph && tel.length >= 6 ? '' : 'hidden'}>Call</a><span class="tiny muted">Only you see this. It is not sent to ${esc(D.first)} or to Ember AI.${D.rec.was ? ' Status in ' + esc(D.rec.wasIn || 'the file you brought over') + ': ' + esc(D.rec.was) + '.' : ''}</span></div>${typeof slnRefLine === 'function' ? slnRefLine(c) : ''}</section>`;
}
I.cvPhone = el => {
  const rec = recOf(CC);
  if (!rec || CC === 'me') return;
  const v = el.value.replace(/\s+/g, ' ').trim().slice(0, 30);
  if (v) rec.ph = v;
  else delete rec.ph;
  // the Call link follows what is typed
  const call = $('#cvCall'),
    tel = v.replace(/[^\d+]/g, '');
  if (call) {
    call.hidden = tel.length < 6;
    call.setAttribute('href', 'tel:' + tel);
  }
  clearTimeout(cvContact.t);
  cvContact.t = setTimeout(saveCO, 500);
};
function cvNotes(c, D) {
  const notes = (c.notes || []).slice(0, 12),
    th = threadOf(c),
    lm = th[th.length - 1],
    un = unreadFrom(c),
    log = (D.rec.log || []).slice(0, 20);
  return `<button class="pstrip ${un ? 'hot' : ''}" data-act="chat" data-id="${c.id}">${ic('chat')}<span class="grow" style="min-width:0"><b>${un ? un + ' unread from ' + esc(D.first) : 'Messages'}</b><small class="ell">${lm ? esc((lm.f === 'c' ? 'You: ' : D.first + ': ') + lm.t) : 'Start the thread with ' + esc(D.me ? 'yourself' : D.first)}</small></span>${un ? `<span class="pill bad">${un}</span>` : ic('chev-r')}</button>
      ${cvContact(c, D)}
      ${/^u:/.test(c.id) ? callWordsCard('client', c.id.slice(2)) : ''}
      <section class="card stack"><h2>Private notes</h2><textarea class="inp" id="ccMsg" aria-label="A note only you see" style="min-height:72px" placeholder="Only you see these"></textarea>
        <div class="row" style="gap:8px"><button class="btn sm" data-act="coSend" data-as="note">Save note</button>${dictBtn('#ccMsg')}</div>
        ${notes.map((m, i) => `<div class="entry" style="cursor:default"><span class="n" style="white-space:pre-wrap;font-weight:500">${esc(m.t)}</span><span class="k">${D.me ? '' : `<button class="link" data-act="cvPin" data-i="${i}">${D.rec.pin === m.t ? 'Pinned' : 'Pin'}</button>`}</span><span class="s">${niceDate(m.d)}</span></div>`).join('')}</section>
      ${
        D.me
          ? ''
          : `<section class="card stack" id="cvLog"><h2>What you changed, and why</h2>${
              log.length
                ? log
                    .map(
                      e =>
                        `<div class="entry" style="cursor:default"><span class="n" style="white-space:normal;font-weight:500">${esc(e.s)}</span><span class="k"><button class="link" data-act="cvWhy" data-ts="${e.ts}">${e.why ? 'Edit' : 'Add why'}</button></span><span class="s" style="white-space:normal">${niceDate(dkey(new Date(e.ts)))}${e.why ? ' · ' + esc(e.why) : ''}</span></div>`,
                    )
                    .join('')
                : `<p class="small muted">Each time you send targets, a programme, a plan or a form, it is listed here with the date. Add your reason and you have a record of why the plan changed.</p>`
            }</section>`
      }
      ${D.me ? '' : `<button class="btn ghost" data-act="coArchive">${ic('db')} ${coArchived(c) ? 'Bring ' + esc(D.first) + ' back into your list' : 'Archive ' + esc(D.first)}</button>`}
      ${D.own ? `<button class="btn ghost" data-act="coRemove">${ic('trash')} Remove ${esc(D.first)}</button>` : ''}`;
}

/* the Roadmap tab: where the client is headed and everything set for them. The roadmap itself (phases, targets
   against averages, the expected weight) is drawn by cvRoadmap where it exists (08vr-roadmap.js). */
/* Where they stand: the five areas over 7, 14 or 30 days, the fortnight day by day and how engaged they are. It was
   the middle of the Overview until the Check-in tab took that place; it sits under Progress. */
function cvSum(c, D) {
  if (c.paused) return `<p class="empty">Nothing is counted while the coaching is paused.</p>`;
  return `<div class="between wide ov-per" id="ovPer"><h2>Where they stand</h2>${ovSeg()}</div><div class="ov-grid stat4 wide" id="ovAreas">${ovFood(c, D)}${ovTrain(c, D)}${ovWeight(c, D)}${ovWell(c, D)}${ovCheckin(c)}</div>${chFortnight(c, D)}${cgClientEngage(c)}`;
}
function cvRoad(c, D) {
  return `${rvwRoad(c, D) || cgPhasesCard(c)}${chPlan(c, D)}${cvGoals(c, D)}${fcCard(c, D)}${slxHandCard(c, D)}${guided() ? hoRoadCopy(c, D) : ''}`;
}
/* the body of the section that is open */
function cvBody(c, t) {
  const D = cvData(c);
  return t === 'food'
    ? cvNutrition(c, D)
    : t === 'train'
      ? guided() && c.kind !== 'me'
        ? cvTrainSec(c, D) // with an account; the device-only tests keep the prototype's section
        : cvTraining(c, D)
      : t === 'well'
        ? cvWellness(c, D) + cvCycle(c, D)
        : t === 'cal'
          ? cvCalendar(c, D) + cgCallsCard(c)
          : t === 'ck'
            ? cvCheckins(c, D)
            : t === 'prog'
              ? guided()
                ? cvProgressAll(c, D) // with an account; the device-only tests keep the prototype's section
                : cvProgress(c, D)
              : t === 'habits'
                ? cvHabits(c, D)
                : t === 'files'
                  ? cvFiles(c)
                  : t === 'notes'
                    ? cvNotes(c, D)
                    : t === 'bill'
                      ? termCard(c) + (payClientCard(c) || '') || `<p class="empty">Nothing to show.</p>`
                      : t === 'road'
                        ? cvRoad(c, D)
                        : t === 'sum'
                          ? cvSum(c, D)
                          : (guided() ? hoFirst(c, D) : '') + cvOverview(c, D);
}
/* the strip under the name: who they are, and the things a coach does most */
function cvHead(c) {
  const st = c.st || {},
    un = unreadFrom(c),
    live = c.kind === 'live' && c.link;
  return `<div class="row" style="flex-wrap:wrap;gap:6px">${kindPill(c)}${engPill(c)}${c.paused ? '<span class="pill">Paused</span>' : ''}${c.goal ? `<span class="pill">${esc(c.goal)}</span>` : ''}${st.streak ? `<span class="pill">${st.streak}-day streak</span>` : ''}${c.kind === 'me' ? '' : tagPills(c) + `<button class="pill tag add" data-act="coTag">${ic('plus')} Tag</button>`}${coArchived(c) ? '<span class="pill">Archived</span>' : ''}</div>
    <div class="cv-qa"><button class="btn sm ${un ? 'ember' : 'ghost'}" data-act="chat" data-id="${c.id}">${ic('chat')} ${un ? un + ' unread' : 'Message'}</button>${AI.sample && c.kind !== 'me' ? `<button class="btn sm ghost" data-act="coClientBrief">${ic('spark')} Brief me</button>` : ''}<button class="btn sm ghost" data-act="coTargets">${ic('fork')} Targets</button><button class="btn sm ghost" data-act="coPick" data-what="prog">${ic('dumbbell')} Programme</button>${live ? `<button class="btn sm ghost" data-act="coEv">${ic('clock')} Call</button>` : ''}${c.kind === 'manual' || c.kind === 'sample' ? `<button class="btn sm ghost" data-act="coWeigh">${ic('scale')} Weigh-in</button><button class="btn sm ghost" data-act="coCheckin">${ic('edit')} Check-in</button>` : ''}</div>
    <div class="ctabs" role="tablist">${cvTabs(c)
      .map(
        ([k, l]) =>
          `<button role="tab" data-act="ccTab" data-t="${k}" aria-selected="${CT === k}" aria-pressed="${CT === k}">${l}</button>`,
      )
      .join('')}</div>`;
}
