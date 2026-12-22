/* ================= the Check-ins page =================
   Peter's walkthrough of 7 December 2026 made it a queue; on 10 December he asked for it to be "massively
   improved" (plan "Check-ins for everyone", part A: https://claude.ai/artifact/XaTWjeRubpNq1RdKFJ1azK). With an
   account only: the device-only tests keep the older page (coInboxDesk).

   It reads top to bottom:
     the week       seven days, each with whose check-in falls on it and how each stands (qBoard)
     the figures    to answer, late, still to come, replied this week, in on time over four weeks
     the list       To answer, Late, Still to come and Replied; each row with the figures that came with it (only
                    what the client shares) and up to three things that stand out (qFlags), sorted by what needs
                    the coach most, the longest wait, or name, and filtered by day, form, tag and light
     the preview    on a computer, the chosen check-in beside the list: the week as squares, the answers with last
                    time's, Message and Open the review. J and K move, Enter opens
   A late client has Remind, which shows the coach's own reminder words and sends them only on Send. Schedules lists
   every client's check-in in one table. The rules are in ckqueue.js; Ember AI is never asked, and a check-in opens
   on its client's page, in the Check-in tab (08vw-review.js). */

const CKQ = { f: 'wait', form: '', tag: '', light: '', day: '', by: 'need', sel: '', wk: false };
const CKQ_TABS = [
  ['wait', 'To answer'],
  ['late', 'Late'],
  ['due', 'Still to come'],
  ['done', 'Replied'],
  ['daily', 'Daily'],
];
const CKQ_BY = [
  ['need', 'Needs you most'],
  ['old', 'Waiting longest'],
  ['name', 'Name'],
];
/* the form a client's check-in follows: a sample's is the sample form, every Sunday */
const ckqForm = c =>
  c.kind === 'sample'
    ? { title: 'Weekly check-in', qs: SAMPLE_CK_QS, every: 1, wd: 6 }
    : (CO.clients[c.id] || {}).ck || null;
const ckqWeekDays = () => Array.from({ length: 7 }, (_, i) => addDays(ckWeek(), i));

/* where each client's check-in stands this week, on the day it falls: the week's board and Still to come read it */
function ckqMarks(clients, st) {
  const ws = ckWeek(),
    now = today(),
    inbox = ckInbox();
  return clients.flatMap(c => {
    const f = ckqForm(c),
      s = st.get(c.id);
    if (!f || !f.qs || !f.qs.length || !s || s.k === 'off' || s.k === 'none' || s.k === 'exc') return [];
    const mine = inbox.filter(k => k.link_id === ckLink(c) && k.kind === 'checkin'),
      here = mine.find(k => k.week === ws),
      last = mine
        .map(k => k.week)
        .sort()
        .pop(),
      every = f.every || 1;
    // a check-in every two or four weeks falls this week only when its period has come round
    if (!here && every > 1 && last && weeksSince(last) < every) return [];
    const d = addDays(ws, f.wd || 0),
      since = c.kind === 'sample' ? '' : attnSince(c),
      first = !here && firstCkAhead(f, since, now, last);
    // a new client is not asked for a day before they joined, or the day itself
    if (first && !f.mo && d <= since && s.k !== 'sent') return [];
    const mark = here
      ? here.feedback
        ? 'done'
        : 'in'
      : s.k === 'late' || (d < now && !first)
        ? 'late'
        : s.k === 'sent'
          ? 'out'
          : 'ahead';
    return [{ c, d, st: mark, tm: f.tm || '' }];
  });
}

/* the figures that came with one check-in, only for what the client shares */
function ckqFigs(c, k) {
  const D = cvData(c),
    W = rvwWeekData(c, D, rvwDays(k)),
    out = [],
    logged = W.days.filter(d => d.k);
  if (D.shares('weight')) {
    const days = Array.from({ length: 14 }, (_, i) => addDays(W.days[6].d, i - 13)),
      v = rollAvg(D.wts, days, addDays),
      a = v[6],
      b = v[13];
    if (a != null && b != null) {
      const m = r1(b - a);
      out.push(['Weight', (m > 0 ? '+' : m < 0 ? '−' : '') + Math.abs(m) + ' kg']);
    }
  }
  if (W.shares.food && logged.length && W.t.k)
    out.push([
      'Calories',
      Math.round((logged.filter(d => Math.abs((d.k || 0) - W.t.k) <= W.t.k * 0.1).length / logged.length) * 100) +
        '% on target',
    ]);
  if (W.shares.training) {
    // planned days trained, of planned days, as the flags count them; with nothing planned, every session
    const plan = W.days.filter(d => d.planned && d.past !== false).length,
      hit = W.days.filter(d => d.planned && d.past !== false && d.done).length,
      all = W.days.reduce((n, d) => n + (d.done || 0), 0);
    if (plan) out.push(['Sessions', hit + ' of ' + plan + ' planned']);
    else if (all) out.push(['Sessions', String(all)]);
  }
  if (W.shares.recovery) {
    const sl = W.days.map(d => d.sl || 0).filter(Boolean);
    if (sl.length) out.push(['Sleep', sleepTxt(sl.reduce((a, b) => a + b, 0) / sl.length)]);
  }
  if (!out.length) out.push(['', D.live ? 'Nothing shared for this week' : 'No figures for this week']);
  return { W, D, out };
}
/* a row's flags, from the same week and how its answers moved */
function ckqFlagsOf(c, k, W) {
  const moves = ckrRows(c, k).flatMap(g => g.rows),
    photos = (k.answers || []).some(a => a && a.ph);
  return qFlags(W.days, W.t, W.shares, moves, { photos });
}

/* ---------- daily check-ins: one row a person, today's answers and how they moved ---------- */
/* the daily check-in a client has: a sample's is the sample one */
const ckqDailyForm = c => (c.kind === 'sample' ? sampleDailyForm(c) : (CO.clients[c.id] || {}).daily || null);
/* a client's daily answers, newest first: read apart from the inbox (CG.daily), a fortnight of them */
const ckqDailies = c =>
  c.kind === 'sample'
    ? sampleDailies(c)
    : (CG.daily || []).filter(k => k.link_id === c.link).sort((a, b) => (a.week < b.week ? 1 : -1));
function ckqDaily(clients) {
  const now = today(),
    from = addDays(now, -6);
  return clients
    .map(c => {
      const f = ckqDailyForm(c);
      if (!f || !f.qs || !f.qs.length) return null;
      const list = ckqDailies(c),
        s = schedOf(f),
        asked = dueDays(s, from, now),
        got = new Set(list.map(k => k.week)),
        k = list.find(x => x.week === now) || null,
        prev = list.find(x => x.week < now),
        flags = k ? qFlags([], {}, {}, qDailyMoves(k.answers, prev && prev.answers)) : [],
        figs = k
          ? k.answers
              .filter(a => /^\d{1,2}$/.test(String(a.a || '').trim()))
              .slice(0, 4)
              .map(a => [qShort(a.q), String(a.a)])
          : [],
        words = k ? (k.answers.find(a => a.a && !/^\d{1,2}$/.test(String(a.a).trim())) || {}).a || '' : '',
        today_ = dueOn(s, now);
      return {
        k: null,
        dk: k,
        c,
        name: c.name,
        light: (tlOf(c) || {}).c || '',
        worries: flags.filter(x => x.k === 'w').length,
        at: k ? k.created_at : '',
        d: now,
        figs,
        flags,
        sub: [
          words ? '“' + String(words).slice(0, 90) + '”' : '',
          asked.length ? asked.filter(d => got.has(d)).length + ' of the last ' + asked.length + ' days' : '',
        ]
          .filter(Boolean)
          .join(' · '),
        pill: k
          ? `<span class="pill good">${esc(hm(Date.parse(k.created_at)))}</span>`
          : today_
            ? '<span class="pill">Not yet</span>'
            : '<span class="pill">Not today</span>',
      };
    })
    .filter(Boolean);
}

/* every row the page can show, by tab */
function ckqRows() {
  const inbox = ckInbox(),
    clients = clientList().filter(c => c.kind !== 'me' && !coArchived(c)),
    st = new Map(clients.map(c => [c.id, ckStatus(c)])),
    marks = ckqMarks(clients, st),
    ws = ckWeek(),
    light = c => (tlOf(c) || {}).c || '',
    wait = rvQueue()
      .map(k => ({ k, c: ckClient(k.link_id) }))
      .filter(r => r.c)
      .map(r => {
        const { W, out } = ckqFigs(r.c, r.k),
          flags = ckqFlagsOf(r.c, r.k, W);
        return {
          ...r,
          name: r.c.name,
          at: r.k.created_at,
          light: light(r.c),
          worries: flags.filter(x => x.k === 'w').length,
          figs: out,
          flags,
          d: dkey(new Date(r.k.created_at)),
        };
      }),
    late = clients
      .filter(c => (st.get(c.id) || {}).k === 'late')
      .map(c => ({ k: null, c, name: c.name, light: light(c), sub: (st.get(c.id) || {}).sub || '', d: '' })),
    due = marks
      .filter(m => m.st === 'ahead' || m.st === 'out')
      .map(m => ({
        k: null,
        c: m.c,
        name: m.c.name,
        light: light(m.c),
        d: m.d,
        at: m.d,
        out: m.st === 'out',
        sub:
          (m.st === 'out' ? (st.get(m.c.id) || {}).sub : 'Goes out ' + WD[wdOf(m.d)] + (m.tm ? ' at ' + m.tm : '')) ||
          '',
      })),
    done = inbox
      .filter(
        k => k.feedback && k.feedback_at && ckClient(k.link_id) && Date.now() - Date.parse(k.feedback_at) < 28 * 864e5,
      )
      .sort((a, b) => (a.feedback_at < b.feedback_at ? 1 : -1))
      .slice(0, 40)
      .map(k => {
        const c = ckClient(k.link_id);
        return {
          k,
          c,
          name: c.name,
          light: light(c),
          at: k.feedback_at,
          d: dkey(new Date(k.created_at)),
          sub: 'You replied ' + inDate(dkey(new Date(k.feedback_at))),
        };
      }),
    // in on time, over the last four weeks of weekly check-ins that came in
    recent = inbox.filter(
      k => k.kind === 'checkin' && !ckSample(k) && Date.now() - Date.parse(k.created_at) < 28 * 864e5,
    ),
    onTime = recent.filter(k => {
      const c = ckClient(k.link_id),
        f = c && ckqForm(c);
      return ckLateDays(k, (f && f.wd) || 0) <= 1;
    }).length,
    repliedWeek = inbox.filter(k => k.feedback_at && dkey(new Date(k.feedback_at)) >= ws).length,
    daily = ckqDaily(clients);
  return {
    daily,
    dailyToday: daily.filter(r => r.dk).length,
    wait,
    late,
    due,
    done,
    marks,
    onTime: recent.length ? { on: onTime, of: recent.length } : null,
    repliedWeek,
  };
}

/* ---------- the week ---------- */
function ckqBoardHtml(all) {
  const days = ckqWeekDays(),
    b = qBoard(all.marks, days),
    now = today(),
    tot = b.reduce(
      (a, x) => ({ n: a.n + x.n, done: a.done + x.done, late: a.late + x.late, ahead: a.ahead + x.ahead + x.out }),
      { n: 0, done: 0, late: 0, ahead: 0 },
    ),
    line = `${tot.n} due this week · ${tot.done} done${tot.late ? ' · ' + tot.late + ' late' : ''} · ${tot.ahead} to come`;
  if (!tot.n) return '';
  const pct = (x, n) => (n ? (x / n) * 100 : 0);
  return `<section class="ckq-wk${CKQ.wk ? ' open' : ''}" data-tour="ck.board" aria-label="This week">
  <button class="ckq-wkl" data-act="ckqWk" aria-expanded="${CKQ.wk}">${ic('cal')}<span class="grow">${esc(line)}</span>${ic('chev-d')}</button>
  <div class="ckq-days" role="list">${b
    .map((x, i) => {
      const tm = (all.marks.find(m => m.d === x.d && m.tm) || {}).tm;
      return `<button role="listitem" class="ckq-day${x.d === now ? ' today' : ''}${CKQ.day === x.d ? ' on' : ''}" data-act="ckqDay" data-d="${x.d}" ${x.n ? '' : 'disabled'} aria-pressed="${CKQ.day === x.d}"><b>${WD[i]}${x.d === now ? ', today' : ''}</b><span class="small">${x.n ? x.n + ' due' : '&nbsp;'}</span><span class="ckq-pb" aria-hidden="true"><i class="d" style="width:${pct(x.done, x.n)}%"></i><i class="w" style="width:${pct(x.in + x.out, x.n)}%"></i><i class="l" style="width:${pct(x.late, x.n)}%"></i></span><small class="muted">${esc(qDaySays(x, tm))}</small></button>`;
    })
    .join('')}</div></section>`;
}

/* ---------- the figures ---------- */
function ckqNumsHtml(all) {
  const n = (v, l, k, hot) =>
    `<button class="ckq-num${hot ? ' hot' : ''}" ${k ? `data-act="ckqGo" data-k="${k}"` : 'disabled'}><b class="tn">${v}</b><small>${l}</small></button>`;
  return `<div class="ckq-nums">${n(all.wait.length, 'To answer', 'wait', all.wait.length > 0)}${n(all.late.length, 'Late', 'late')}${n(all.due.length, 'Still to come', 'due')}${n(all.repliedWeek, 'Replied this week', 'done')}${all.onTime ? n(Math.round((all.onTime.on / all.onTime.of) * 100) + '%', 'In on time, 4 weeks') : ''}${all.daily.length ? n(all.dailyToday + ' of ' + all.daily.length, 'Daily answers today', 'daily') : ''}</div>`;
}

/* ---------- one row ---------- */
const ckqLight = c => {
  const t = tlOf(c);
  return t ? `<i class="ckq-tl ${t.c}" title="${esc((TL.find(x => x[0] === t.c) || [])[1] || '')}"></i>` : '';
};
const ckqInit = n =>
  esc(
    String(n || '')
      .split(/\s+/)
      .map(w => w[0] || '')
      .join('')
      .slice(0, 2)
      .toUpperCase(),
  );
function ckqRowHtml(r) {
  const c = r.c,
    sample = c.kind === 'sample' ? ' <span class="pill">Sample</span>' : '',
    // on a computer, a check-in to answer is chosen first and opens beside the list; on a phone it opens at once
    open =
      CKQ.f === 'daily'
        ? `data-act="coClient" data-id="${c.id}"`
        : r.k && CKQ.f === 'wait' && coDesk()
          ? `data-act="ckqSel" data-id="${esc(r.k.id)}" aria-pressed="${CKQ.sel === r.k.id}"`
          : r.k
            ? `data-act="cgInboxOpen" data-link="${esc(r.k.link_id)}" data-id="${esc(r.k.id)}" data-q="1"`
            : `data-act="coClient" data-id="${c.id}"`,
    sel = CKQ.f === 'wait' && r.k && CKQ.sel === r.k.id,
    pill =
      CKQ.f === 'daily'
        ? r.pill
        : CKQ.f === 'wait' && r.k
          ? `<span class="pill ${qWaitTone(r.k.created_at)}">${esc(qWaited(r.k.created_at))}</span>`
          : CKQ.f === 'late'
            ? '<span class="pill bad">Late</span>'
            : CKQ.f === 'done'
              ? '<span class="pill good">Replied</span>'
              : CKQ.f === 'due'
                ? `<span class="pill">${r.out ? 'Sent' : 'To come'}</span>`
                : ckPill(c),
    figs = (r.figs || []).map(([l, v]) => `<span>${l ? esc(l) + ' ' : ''}<b>${esc(v)}</b></span>`).join(''),
    flags = (r.flags || []).map(f => `<span class="ckq-fl ${f.k}">${esc(f.t)}</span>`).join(''),
    // a late or coming check-in can be excused for the week (B2); a sample one too, kept on this device
    excuse =
      (CKQ.f === 'late' || CKQ.f === 'due') && !r.k && !ckExcused(c)
        ? `<button class="btn sm ghost" data-act="ckExcuse" data-id="${c.id}">Excuse</button>`
        : '',
    remind =
      (CKQ.f === 'late'
        ? `<button class="btn sm ghost" data-act="ckqRemind" data-id="${c.id}">${ic('bell')} Remind</button>`
        : '') + excuse;
  return `<div class="ckq-row${sel ? ' sel' : ''}" data-row="${esc(r.k ? r.k.id : c.id)}"><button class="entry" ${open}><span class="ckq-av" aria-hidden="true">${ckqInit(c.name)}${ckqLight(c)}</span><span class="ckq-m"><span class="n">${esc(c.name)}${sample}${tagPills(c)}</span><span class="s">${r.k ? esc(ckLabel(r.k)) + (r.sub ? ' · ' + esc(r.sub) : '') : r.dk ? esc((r.dk.title || 'Daily check-in') + (r.sub ? ' · ' + r.sub : '')) : esc(r.sub || '')}</span>${figs ? `<span class="ckq-figs">${figs}</span>` : ''}${flags ? `<span class="ckq-fls">${flags}</span>` : ''}</span><span class="k">${pill}</span></button>${remind}</div>`;
}

/* ---------- the preview beside the list, on a computer ---------- */
function ckqPreviewHtml(r) {
  if (!r || !r.k) return '';
  const c = r.c,
    k = r.k,
    D = cvData(c),
    W = rvwWeekData(c, D, rvwDays(k)),
    t = tlOf(c),
    sq = (label, on, cells) =>
      `<div class="ckq-sq"><span>${label}</span>${on ? cells.join('') : '<em class="muted small">Not shared</em>'}</div>`,
    cell = st => `<i class="${st}"></i>`,
    rows = ckrRows(c, k)
      .flatMap(g => g.rows)
      .slice(0, 5);
  return `<aside class="card ckq-pv" data-tour="ck.preview" aria-label="${esc(c.name)}'s check-in">
  <div><h2>${esc(c.name)}${c.kind === 'sample' ? ' <span class="pill">Sample</span>' : ''}</h2><p class="small muted">${esc(ckLabel(k))}${t ? ' · ' + esc((TL.find(x => x[0] === t.c) || [])[1] || '') + (t.n ? ', your note: “' + esc(t.n) + '”' : '') : ''}</p></div>
  <div class="ckq-sqs">${sq(
    'Sessions',
    W.shares.training,
    W.days.map(d => {
      const s = rvSession(d.planned, d.done, d.past);
      return cell(s === 'done' ? 'ok' : s === 'missed' ? 'off' : 'rest');
    }),
  )}${sq(
    'Calories',
    W.shares.food,
    W.days.map(d => cell(rvCell('k', d.k, W.t.k))),
  )}${sq(
    'Sleep',
    W.shares.recovery,
    W.days.map(d => cell(rvCell('sl', d.sl))),
  )}</div>
  ${rows
    .map(
      x =>
        `<div class="ckq-qa"><b>${esc(x.q)}</b><span>${esc(String(x.a == null ? '' : x.a))}</span>${x.was != null && x.was !== '' ? `<small class="muted">Last time: ${esc(String(x.was))}</small>` : ''}</div>`,
    )
    .join('')}
  <div class="ckq-pvf"><button class="btn ghost" data-act="chat" data-id="${c.id}">${ic('chat')} Message</button><button class="btn ember" data-act="cgInboxOpen" data-link="${esc(k.link_id)}" data-id="${esc(k.id)}" data-q="1">Open the review</button></div>
  <p class="tiny muted">J and K move down the list, Enter opens the review.</p></aside>`;
}

/* ---------- the page ---------- */
const ckqKeep = r =>
  (!CKQ.tag || coTagsOf(r.c).includes(CKQ.tag)) &&
  (!CKQ.form || (r.k && r.k.kind === CKQ.form)) &&
  (!CKQ.light || ((tlOf(r.c) || {}).c || '') === CKQ.light) &&
  (!CKQ.day || r.d === CKQ.day);
/* what is waiting, by id, as the page lists it: a review opened from a row goes on down the same list (rvQueue) */
const ckqOrder = () => qSort(ckqRows().wait.filter(ckqKeep), /** @type {any} */ (CKQ.by)).map(r => r.k.id);
function coInboxQueue() {
  const all = ckqRows(),
    tags = [...new Set(clientList().flatMap(c => (c.kind === 'me' ? [] : coTagsOf(c))))].sort(),
    kinds = [...new Set(ckInbox().map(k => k.kind))].filter(x => x !== 'self' && x !== 'agree'),
    rows = qSort(
      (all[CKQ.f] || []).filter(ckqKeep),
      /** @type {any} */ (CKQ.f === 'due' ? 'old' : CKQ.f === 'daily' && CKQ.by === 'old' ? 'name' : CKQ.by),
    ),
    rh = ckReplyHours(ckInbox().filter(k => k.feedback_at && !ckSample(k))),
    first = qSort(all.wait.filter(ckqKeep), 'old')[0],
    desk = coDesk() && CKQ.f === 'wait' && rows.length > 0;
  if (CKQ.tag && !tags.includes(CKQ.tag)) CKQ.tag = '';
  if (CKQ.f === 'daily' && !all.daily.length) CKQ.f = 'wait';
  if (desk && !rows.some(r => r.k.id === CKQ.sel)) CKQ.sel = rows[0].k.id;
  const kindName = kd =>
      kd === 'checkin'
        ? 'Weekly check-in'
        : ckLabel({ kind: kd, created_at: new Date().toISOString() }).replace(/,.*/, ''),
    sub = [
      'Week of ' + wkDate(ckWeek()),
      all.wait.length ? all.wait.length + ' to answer' : 'nothing waiting for an answer',
      rh != null
        ? 'you usually reply ' + (ckHoursWords(rh) === 'within the hour' ? 'within the hour' : 'in ' + ckHoursWords(rh))
        : '',
    ]
      .filter(Boolean)
      .join(' · '),
    filters = [
      kinds.length > 1 && (CKQ.f === 'wait' || CKQ.f === 'done')
        ? `<label class="ckq-sel"><span class="sr">Form</span><select class="inp" data-on="ckqForm"><option value="">Every form</option>${kinds.map(kd => `<option value="${esc(kd)}" ${CKQ.form === kd ? 'selected' : ''}>${esc(kindName(kd))}</option>`).join('')}</select></label>`
        : '',
      CKQ.f !== 'due'
        ? `<label class="ckq-sel"><span class="sr">Sort</span><select class="inp" data-on="ckqBy">${CKQ_BY.map(([k, l]) => `<option value="${k}" ${CKQ.by === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`
        : '',
      `<label class="ckq-sel"><span class="sr">Your light</span><select class="inp" data-on="ckqLight"><option value="">Any light</option>${TL.map(([k, l]) => `<option value="${k}" ${CKQ.light === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`,
    ].join(''),
    lateAll =
      CKQ.f === 'late' && rows.length > 1
        ? `<button class="btn sm ghost" data-act="ckqRemindAll">${ic('bell')} Remind all ${rows.length}</button>`
        : '',
    empty = `<p class="empty">${CKQ.f === 'wait' ? 'Nothing waiting for an answer.' : CKQ.f === 'late' ? 'Nobody is late.' : CKQ.f === 'due' ? 'Nothing more due this week.' : CKQ.f === 'daily' ? 'Nobody has a daily check-in. Set one from a client’s page, Set up, Daily check-in.' : 'No replies in the last four weeks.'}${CKQ.tag || CKQ.form || CKQ.light || CKQ.day ? ' <button class="link" data-act="ckqClear">Show everyone</button>' : ''}</p>`;
  // nobody to check in yet: what will be here and the way to start, not a row of noughts and filters
  if (guided() && !CKQ_TABS.some(([k]) => all[k].length) && !clientList().some(c => c.kind !== 'me'))
    return `${cdHead('Check-ins', 'Answers waiting for you, and who is late')}
  <section class="card stack ckq" id="ckqNone" data-tour="ck.page"><p class="empty">Your clients' check-ins come in here once you have a client: the oldest first, with what changed since last time beside each answer.</p><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ember" data-act="coAdd" style="width:auto">${ic('plus')} Add a client</button><button class="btn sm ghost" data-act="cfForms" style="width:auto">Your forms</button>${smpOffer()}</div></section>`;
  return `${cdHead(
    'Check-ins',
    esc(sub),
    `<button class="btn ghost nw" data-act="ckqSched">${ic('cal')} Schedules</button>${
      first
        ? `<button class="btn ember nw" data-act="cgInboxOpen" data-link="${esc(first.k.link_id)}" data-id="${esc(first.k.id)}">Review the oldest first</button>`
        : ''
    }`,
  )}
  <div class="ckq" data-tour="ck.page">
  ${ckqBoardHtml(all)}
  ${ckqNumsHtml(all)}
  <div class="ckq-tabs" role="tablist">${CKQ_TABS.filter(([k]) => k !== 'daily' || all.daily.length)
    .map(
      ([k, l]) =>
        `<button role="tab" class="chip-b" data-act="ckqTab" data-k="${k}" aria-pressed="${CKQ.f === k}">${l} <span class="tn">${all[k].length}</span></button>`,
    )
    .join('')}</div>
  <div class="ckq-bar">${filters}${CKQ.day ? `<button class="chip-b" data-act="ckqDay" data-d="${CKQ.day}" aria-pressed="true">${esc(inDate(CKQ.day))} ${ic('x')}</button>` : ''}${tags.map(t => `<button class="chip-b" data-act="ckqTag" data-t="${esc(t)}" aria-pressed="${CKQ.tag === t}">${esc(t)}</button>`).join('')}${lateAll}</div>
  <div class="ckq-split${desk ? ' two' : ''}">
  <section class="card ckq-list">${rows.length ? rows.map(ckqRowHtml).join('') : empty}</section>
  ${desk ? ckqPreviewHtml(rows.find(r => r.k.id === CKQ.sel)) : ''}
  </div>
  <p class="tiny muted">Counted by Ember from what each client shares; Ember AI is not asked. ${CKQ.f === 'wait' ? 'Finishing one opens the next.' : CKQ.f === 'daily' ? 'A daily check-in needs no reply, so it never waits in To answer. A drop of two or more since the day before is pointed out.' : ''} <button class="link" data-act="cfForms">Your forms</button></p>
  </div>`;
}
A.ckqTab = ({ k }) => {
  CKQ.f = k;
  CKQ.sel = '';
  render();
  const t = $('.ckq-tabs [aria-pressed="true"]');
  if (t && t.scrollIntoView) t.scrollIntoView({ block: 'nearest', inline: 'center' });
};
/* a figure opens the list it counts */
A.ckqGo = ({ k }) => A.ckqTab({ k });
A.ckqSel = ({ id }) => {
  CKQ.sel = id;
  render();
};
A.ckqTag = ({ t }) => {
  CKQ.tag = CKQ.tag === t ? '' : t;
  render();
};
A.ckqDay = ({ d }) => {
  CKQ.day = CKQ.day === d ? '' : d;
  render();
};
A.ckqWk = () => {
  CKQ.wk = !CKQ.wk;
  render();
};
I.ckqForm = el => {
  CKQ.form = el.value;
  render();
};
I.ckqBy = el => {
  CKQ.by = el.value;
  render();
};
I.ckqLight = el => {
  CKQ.light = el.value;
  render();
};
A.ckqClear = () => {
  CKQ.tag = CKQ.form = CKQ.light = CKQ.day = '';
  render();
};

/* ---------- Remind: the coach's own words, sent only on Send ---------- */
const ckqLateText = c => {
  const f = ckqForm(c);
  return ckSendOf(c.kind === 'sample' ? null : f).late.text;
};
let CKQ_REM = [];
function ckqRemindSheet(cs) {
  CKQ_REM = cs.map(c => c.id);
  const one = cs.length === 1,
    words = one ? qRemindText(ckqLateText(cs[0]), cs[0].name) : ckqLateText(cs[0]);
  openSheet(
    `${sh(one ? 'Remind ' + cs[0].name.split(' ')[0] : 'Remind ' + cs.length + ' clients')}<div class="sheet-b">
    ${one ? '' : `<p class="small">${cs.map(c => esc(c.name)).join(', ')}</p>`}
    <label class="f">Your words<textarea class="inp" id="ckqRemT" rows="4" maxlength="600">${esc(words)}</textarea></label>
    <p class="tiny muted">${one ? 'It goes in your conversation with them, as you wrote it.' : 'Each gets it in your conversation with them, with {name} as their first name.'} Your reminder for late check-ins is set with each client's check-in.${cs.some(c => c.kind === 'sample') ? ' A Sample client’s copy stays on this device.' : ''}</p></div>
    <div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="ckqRemindGo">Send${one ? '' : ' to ' + cs.length}</button></div>`,
  );
}
A.ckqRemind = ({ id }) => {
  const c = getClient(id);
  if (c) ckqRemindSheet([c]);
};
A.ckqRemindAll = () => {
  const cs = ckqRows().late.map(r => r.c);
  if (cs.length) ckqRemindSheet(cs);
};
A.ckqRemindGo = async () => {
  const t = ($('#ckqRemT') || {}).value || '';
  if (!t.trim()) return toast('Write the reminder first.');
  const go = $('[data-act="ckqRemindGo"]');
  if (go) go.setAttribute('disabled', ''); // one press, one reminder each
  let sent = 0;
  for (const id of CKQ_REM) {
    const c = getClient(id);
    if (!c) continue;
    if ((await msgSend(c, qRemindText(t.trim(), c.name))) !== false) sent++;
  }
  closeSheet();
  toast(
    sent
      ? sentSay(msgSend.how, sent === 1 ? 'Reminder sent.' : sent + ' reminders sent.')
      : 'It did not go. Try again.',
  );
  render();
};

/* ---------- Schedules: every client's check-in in one table ---------- */
A.ckqSched = () => {
  const cs = clientList()
    .filter(c => (c.kind === 'live' || c.kind === 'sample') && !coArchived(c))
    .sort((a, b) => a.name.localeCompare(b.name));
  openSheet(
    `${sh('Schedules')}<div class="sheet-b"><p class="small muted">Each client's check-ins: the form, how often, the day and the time it goes out, and a daily one where they have it. Tap one to change it.</p>
    <div class="ckq-sch" role="list">${cs
      .map(c => {
        const f = ckqForm(c),
          set = f && f.qs && f.qs.length,
          dy = ckqDailyForm(c),
          line = x => esc((x.title || 'Check-in') + ' · ' + ckOftenWords(x)),
          name = `<span class="n">${esc(c.name)}${c.kind === 'sample' ? ' <span class="pill">Sample</span>' : ''}</span>`;
        return `<button role="listitem" class="entry" data-act="ckqSchGo" data-id="${c.id}">${name}<span class="k">${ic('chev-r')}</span><span class="s">${set ? line(f) : 'No check-in set'}</span></button>${
          dy && dy.qs && dy.qs.length
            ? `<button role="listitem" class="entry ckq-sch-d" data-act="ckqSchGo" data-id="${c.id}" data-k="daily" aria-label="${esc(c.name)}, daily check-in"><span class="s">${line(dy)}</span><span class="k">${ic('chev-r')}</span></button>`
            : ''
        }`;
      })
      .join('')}</div></div>`,
  );
};
A.ckqSchGo = ({ id, k }) => {
  const c = getClient(id);
  if (!c) return;
  if (c.kind === 'sample') return toast('A Sample client’s check-in is part of the sample.');
  closeSheet();
  CC = c.id;
  A.cgCkForm({ kind: k === 'daily' ? 'daily' : 'ck' });
};

/* ---------- J, K and Enter on the list ---------- */
document.addEventListener('keydown', e => {
  const t = /** @type {HTMLElement} */ (e.target),
    typing = t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.isContentEditable);
  if (typing || e.ctrlKey || e.metaKey || e.altKey || sheets.length || S.tab !== 'inbox' || !$('.ckq-pv')) return;
  if (e.key !== 'j' && e.key !== 'k' && e.key !== 'Enter') return;
  const ids = [...document.querySelectorAll('.ckq-list .ckq-row')].map(x => x.getAttribute('data-row') || ''),
    at = ids.indexOf(CKQ.sel);
  if (e.key === 'Enter') {
    const b = /** @type {HTMLElement} */ (document.querySelector(`.ckq-row[data-row="${CSS.escape(CKQ.sel)}"] .entry`));
    if (b && document.activeElement === document.body) {
      e.preventDefault();
      b.click();
    }
    return;
  }
  e.preventDefault();
  const next = ids[clamp(at + (e.key === 'j' ? 1 : -1), 0, ids.length - 1)];
  if (next && next !== CKQ.sel) {
    CKQ.sel = next;
    render();
    const on = document.querySelector('.ckq-row.sel');
    if (on) on.scrollIntoView({ block: 'nearest' });
  }
});
