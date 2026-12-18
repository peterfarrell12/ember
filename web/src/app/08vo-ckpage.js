/* ================= a client's Check-ins, as one view =================
   The owner wanted the client's check-ins to be "way better" (December 2026). They were four separate cards and
   a list. Now the section reads top to bottom:

     where they stand   status, when the next one is due, how often it comes in on time, how quickly you reply
     what changed       their latest against the one before: numbers that moved, a yes that became a no, the
                        figures that came with it. Worked out by comparing answers; Ember AI is not asked
     over the weeks     each number they answer as a small line, yes-or-no questions counted, and a table of
                        every answer week by week
     two weeks          any two of their check-ins side by side
     every one          a timeline: when it went out, was opened, came in, how late, and when you replied
     what is set        their check-in, consultation, screening and self check-in in one card

   All of it reads the check-ins the client sent and the rounds the server opened (CG.rounds), through ckList, so
   a sample client is drawn by the same code and marked Sample. Nothing here is sent anywhere. */
const CKC = {}; // the two check-ins compared, by client
const ckpForm = c =>
  c.kind === 'sample' ? { qs: SAMPLE_CK_QS, every: 1, wd: 6 } : (CO.clients[c.id] || {}).ck || null;
const ckpStat = (num, label) => `<div class="stat"><div class="num">${num}</div><span>${label}</span></div>`;
/* the day the next one is ready: a period on from the last one in, or this week's day for the first */
function ckpNext(form, cks) {
  if (!form || !form.qs || !form.qs.length) return null;
  const wk = cks[0] ? addDays(cks[0].week, 7 * (form.every || 1)) : ckWeek();
  return addDays(wk, form.wd || 0);
}

function cvCheckins(c, D) {
  const live = c.kind === 'live' && c.link;
  if (live && (CG.ck || {})[c.link] === undefined) cgCkLoad(c);
  const list = ckList(c),
    cks = list.filter(k => k.kind === 'checkin');
  return `${ckpStrip(c, cks)}${ckpChanged(c, cks)}${ckpTimeline(c, list)}${ckpWeeks(c, cks)}${ckpCompare(c, cks)}${ckpSet(c)}${cgAgreeCard(c)}${cgPulseCard(c)}${
    D.own ? ckpOwn(c, D) : ''
  }${
    live && !list.length && !(D.rec.ck || D.rec.consult || D.rec.self)
      ? `<p class="small muted">Nothing has come in yet. Set a check-in above and their answers arrive here with the week's figures.</p>`
      : ''
  }`;
}

/* ---------- where they stand ---------- */
function ckpStrip(c, cks) {
  const s = ckStatus(c);
  if (!s || s.k === 'off') return '';
  const form = ckpForm(c),
    wd = (form && form.wd) || 0,
    next = ckpNext(form, cks),
    t = ckOnTime(cks, wd),
    rh = ckReplyHours(cks),
    answered = cks.filter(k => k.feedback).length;
  return `<section class="card stack wide" id="ckStat"><div class="between"><h2>Check-in</h2><span class="pill ${s.tone}">${s.label}</span></div>
    <p class="small">${
      s.k === 'wait'
        ? `${esc(c.name.split(' ')[0])}'s answers are in and waiting for your reply.`
        : s.k === 'late'
          ? `Nothing has come in for this period. ${s.sub}.`
          : s.k === 'done'
            ? `Nothing is waiting. ${s.sub}.`
            : s.k === 'sent'
              ? `It went out on schedule and nothing has come back yet. ${s.sub}.`
              : s.k === 'due'
                ? `The first one is ${s.label.replace('Due', 'due')}.`
                : 'No check-in is set for this client yet.'
    }</p>
    <div class="stat4 nu-st">${ckpStat(next ? esc(shortDate(next)) : 'n/a', next ? (next < today() ? 'Was due' : 'Next one due') + (form.tm ? ', at ' + form.tm : '') : 'No check-in set')}${ckpStat(t.of ? t.on + ' of ' + t.of : 'n/a', t.of ? 'In on time, of the last ' + t.of : 'On time: none in yet')}${ckpStat(rh == null ? 'n/a' : esc(ckHoursWords(rh).replace(/^about /, '')), 'Your usual reply time')}${ckpStat(cks.length, `${cks.length === 1 ? 'check-in' : 'check-ins'} so far, ${answered} answered by you`)}</div>
    ${s.k === 'wait' ? `<button class="btn sm ember" data-act="cgCkOpen" data-id="${esc(s.id)}" style="align-self:flex-start">${ic('edit')} Review and reply</button>` : s.k === 'late' ? `<button class="btn sm ghost" data-act="chat" data-id="${c.id}" style="align-self:flex-start">${ic('chat')} Message them</button>` : ''}
    ${c.kind === 'sample' ? `<p class="tiny muted">${srcBadge('Q').replace('Quick add', 'Sample')} These check-ins are invented, like the client. A reply you write is kept on this device and sent to nobody.</p>` : ''}</section>`;
}

/* ---------- what changed since last time ---------- */
function ckpChanged(c, cks) {
  if (!cks.length) return '';
  if (cks.length < 2)
    return `<section class="card stack" id="ckChg"><h2>What changed since last time</h2><p class="small muted">This is their first check-in. From the second, what moved shows here.</p></section>`;
  const ch = ckChanges(cks[0], cks[1]),
    row = x =>
      `<div class="ckp-c"><span class="grow small">${esc(x.t)}</span><span class="small muted tn">${esc(x.from)}</span><span class="small muted">to</span><b class="small tn">${esc(x.to)}</b>${x.d != null ? `<span class="pill ${x.fig ? '' : x.d > 0 ? 'good' : 'gold'}">${x.d > 0 ? 'up' : 'down'} ${Math.abs(x.d)}</span>` : '<span class="pill">changed</span>'}</div>`,
    qs = ch.filter(x => !x.fig),
    figs = ch.filter(x => x.fig);
  return `<section class="card stack" id="ckChg"><div class="between"><h2>What changed since last time</h2><button class="link" data-act="cgCkOpen" data-id="${esc(cks[0].id)}">Open it</button></div><p class="small muted">Week of ${wkDate(cks[0].week)} against week of ${wkDate(cks[1].week)}.</p>
    ${ch.length ? `${qs.length ? `<div class="ckp-cs">${qs.map(row).join('')}</div>` : ''}${figs.length ? `<div class="tiny muted" style="margin-top:4px">The figures that came with it</div><div class="ckp-cs">${figs.map(row).join('')}</div>` : ''}` : `<p class="small">Their numbers and yes-or-no answers are the same as last time.</p>`}
    <p class="tiny muted">Worked out by comparing their answers, not by Ember AI. What they wrote is in the check-in itself.</p></section>`;
}

/* ---------- over the weeks ---------- */
function ckpWeeks(c, cks) {
  if (cks.length < 2) return '';
  const run = cks.slice(0, 12),
    old = run.slice().reverse(),
    qs = ckQuestions(run),
    nums = qs.filter(q => q.shape === 'num').slice(0, 6),
    yns = qs.filter(q => q.shape === 'yn'),
    labels = [...new Set(run.flatMap(k => Object.keys(k.figures || {})))].filter(
      l => run.filter(k => ckNum((k.figures || {})[l]) != null).length >= 2,
    ),
    labs = [wkDate(old[0].week), wkDate(old[old.length - 1].week)];
  const line = (title, vals, last) =>
    `<div class="ckp-ch"><div class="between small"><span class="ell">${esc(title)}</span><b class="tn">${esc(last || '')}</b></div>${chBox(chLine(vals, { h: 80, dots: true, say: title + ': ' + vals.filter(v => v != null).join(', ') }))}<div class="ch-x"><span>${labs[0]}</span><span>${labs[1]}</span></div></div>`;
  const charts = nums
    .map(q =>
      line(
        q.q,
        old.map(k => ckNum(q.by[k.id])),
        q.by[run[0].id],
      ),
    )
    .concat(
      labels.slice(0, 4).map(l =>
        line(
          l,
          old.map(k => ckNum((k.figures || {})[l])),
          (run[0].figures || {})[l],
        ),
      ),
    );
  const ynRows = yns.map(q => {
    const got = old.filter(k => q.by[k.id]),
      yes = got.filter(k => /^yes$/i.test(q.by[k.id].trim())).length;
    return `<div class="ckp-c"><span class="grow small">${esc(q.q)}</span><span class="ckp-yn">${old.map(k => `<i class="${/^yes$/i.test((q.by[k.id] || '').trim()) ? 'y' : q.by[k.id] ? 'n' : ''}" title="${wkDate(k.week)}: ${esc(q.by[k.id] || 'not asked')}"></i>`).join('')}</span><b class="small tn">Yes ${yes} of ${got.length}</b></div>`;
  });
  const cols = run.slice(0, 8),
    cell = (q, k) => {
      const a = (q.by[k.id] || '').trim();
      return `<td${a.length > 60 ? ` title="${esc(a)}"` : ''}>${esc(a.length > 60 ? a.slice(0, 58) + '…' : a)}</td>`;
    };
  return `<section class="card stack wide" id="ckWeeks"><div class="between"><h2>Over the weeks</h2><span class="muted small">${run.length} check-ins${c.kind === 'sample' ? ' · <span class="pill">Sample</span>' : ''}</span></div>
    ${charts.length ? `<div class="ckp-g">${charts.join('')}</div>` : ''}
    ${ynRows.length ? `<div class="ckp-cs">${ynRows.join('')}</div>` : ''}
    <div class="tscroll"><table class="mini ckp-t"><tr><th></th>${cols.map(k => `<th><button class="link" data-act="cgCkOpen" data-id="${esc(k.id)}">${wkDate(k.week)}</button></th>`).join('')}</tr>${qs
      .map(q => `<tr><td class="muted">${esc(q.q)}</td>${cols.map(k => cell(q, k)).join('')}</tr>`)
      .join(
        '',
      )}${labels.map(l => `<tr><td class="muted">${esc(l)}</td>${cols.map(k => `<td class="tn">${esc((k.figures || {})[l] || '')}</td>`).join('')}</tr>`).join('')}</table></div>
    <p class="tiny muted">Their answers as they gave them, newest first, with the figures their app sent alongside. A number is drawn as a line when every answer to it is a number.</p></section>`;
}

/* ---------- two weeks side by side ---------- */
function ckpCompare(c, cks) {
  if (cks.length < 2) return '';
  const st = (CKC[c.id] = CKC[c.id] || {}),
    has = id => cks.some(k => k.id === id),
    a = cks.find(k => k.id === (has(st.a) ? st.a : cks[0].id)),
    b = cks.find(k => k.id === (has(st.b) ? st.b : cks[Math.min(3, cks.length - 1)].id)),
    pick = (w, cur) =>
      `<select class="inp" data-on="ckpCmp" data-w="${w}" aria-label="${w === 'a' ? 'One check-in' : 'The other check-in'}">${cks.map(k => `<option value="${esc(k.id)}" ${k.id === cur.id ? 'selected' : ''}>Week of ${wkDate(k.week)}</option>`).join('')}</select>`,
    qs = ckQuestions([a, b]),
    figs = [...new Set([a, b].flatMap(k => Object.keys(k.figures || {})))],
    tr = (l, x, y) =>
      `<tr class="${(x || '').trim().toLowerCase() !== (y || '').trim().toLowerCase() ? 'df' : ''}"><td class="muted">${esc(l)}</td><td>${esc(x || '')}</td><td>${esc(y || '')}</td></tr>`;
  return `<section class="card stack wide" id="ckCmp"><div class="between"><h2>Two check-ins side by side</h2></div><div class="two">${pick('a', a)}${pick('b', b)}</div>
    <div class="tscroll"><table class="mini ckp-t ckp-cmp"><tr><th></th><th>Week of ${wkDate(a.week)}</th><th>Week of ${wkDate(b.week)}</th></tr>${qs
      .map(q => tr(q.q, q.by[a.id], q.by[b.id]))
      .join('')}${figs.map(l => tr(l, (a.figures || {})[l], (b.figures || {})[l])).join('')}</table></div>
    <p class="tiny muted">Rows that differ are marked.</p></section>`;
}
I.ckpCmp = el => {
  const c = getClient(CC);
  if (!c) return;
  CKC[c.id] = { ...(CKC[c.id] || {}), [el.dataset.w]: el.value };
  renderClient();
};

/* ---------- every check-in and form, with when it went out and came back ---------- */
function ckpTimeline(c, list) {
  const sample = c.kind === 'sample',
    form = ckpForm(c),
    wd = (form && form.wd) || 0,
    rounds = sample ? [] : (CG.rounds || []).filter(r => r.link_id === c.link),
    at = ts => inDate(dkey(new Date(ts))) + ' at ' + hm(new Date(ts).getTime()),
    rows = list
      .map(k => ({ w: k.week, k }))
      .concat(
        rounds
          .filter(r => !r.answered_at && !list.some(k => k.kind === 'checkin' && k.week === r.week))
          .map(r => ({ w: r.week, r })),
      )
      // a week the coach excused, where nothing came in (B2): the reason is the coach's own
      .concat(
        ((CO.clients[c.id] || {}).exc || [])
          .filter(x => excWeeks([x]).length && !list.some(k => k.kind === 'checkin' && k.week === x.p))
          .map(x => ({ w: x.p, x })),
      );
  if (!rows.length) return '';
  rows.sort((x, y) => (x.w < y.w ? 1 : x.w > y.w ? -1 : 0));
  const line = ({ k, r, x }) => {
    if (x)
      return `<div class="entry" style="cursor:default"><span class="n">${esc((form && form.title) || 'Check-in')}, week of ${wkDate(x.p)}</span><span class="k"><span class="pill">Excused</span></span><span class="s" style="white-space:normal">${x.why ? esc(x.why) + ' · ' : ''}not asked, no reminder</span></div>`;
    if (r && excWeeks((CO.clients[c.id] || {}).exc).includes(r.week)) return '';
    if (r)
      return `<div class="entry" style="cursor:default"><span class="n">${esc((form && form.title) || 'Check-in')}, week of ${wkDate(r.week)}</span><span class="k"><span class="pill bad">Not in</span></span><span class="s" style="white-space:normal">${[r.sent_at ? 'Sent ' + at(r.sent_at) : '', r.opened_at ? 'opened ' + at(r.opened_at) : 'not opened', r.reminded_at ? 'reminded ' + at(r.reminded_at) : ''].filter(Boolean).join(' · ')}</span></div>`;
    const rd = k.kind === 'checkin' && rounds.find(x => x.week === k.week),
      late = k.kind === 'checkin' ? ckLateDays(k, wd) : 0,
      rh = k.feedback_at ? (Date.parse(k.feedback_at) - Date.parse(k.created_at)) / 36e5 : null,
      bits = [
        rd && rd.sent_at ? 'Sent ' + at(rd.sent_at) : '',
        rd && rd.opened_at ? 'opened ' + at(rd.opened_at) : '',
        'came in ' + inDate(dkey(new Date(k.created_at))) + (late > 1 ? `, ${late} days late` : ''),
        rh != null && rh >= 0
          ? 'you replied ' + (ckHoursWords(rh) === 'within the hour' ? 'within the hour' : 'in ' + ckHoursWords(rh))
          : '',
      ].filter(Boolean);
    return `<button class="entry" data-act="cgCkOpen" data-id="${esc(k.id)}"><span class="n">${esc(ckLabel(k))}</span><span class="k">${k.feedback || k.kind === 'self' ? '' : '<span class="pill gold">To answer</span>'}${late > 1 ? '<span class="pill bad">Late</span>' : ''}</span><span class="s" style="white-space:normal">${esc(bits.join(' · ').replace(/^./, x => x.toUpperCase()))}</span></button>`;
  };
  return `<section class="card" id="ckForms"><div class="between"><h2>Check-ins and forms</h2>${sample ? '<span class="pill">Sample</span>' : ''}</div>${rows.slice(0, 30).map(line).join('')}</section>`;
}

/* ---------- what is set for them ---------- */
function ckpSet(c) {
  if (c.kind !== 'live' || !c.link) return '';
  const rec = CO.clients[c.id] || {},
    each = (f, a) => (FORMS || []).find(x => x.id === f.fid) || a,
    row = (kind, title, on, off) => {
      const f = rec[kind];
      return `<div class="ckp-s"><span class="grow" style="min-width:0"><b class="small">${title}</b><span class="tiny muted" style="display:block">${f ? on(f) : off}</span></span><button class="link" data-act="cgCkForm" data-kind="${kind}">${f ? 'Change' : 'Set'}</button></div>`;
    };
  const name = f => esc(each(f, f).title || f.title || 'Form');
  return `<section class="card stack" id="ckSet"><div class="between"><h2>What is set for ${esc(c.name.split(' ')[0])}</h2><button class="link" data-act="cfForms">Your forms</button></div>
    ${row(
      'ck',
      'Check-in',
      f =>
        `${name(f)}, ${fmPlural(f.qs.length, 'question')}, ${ckOftenLow(f)}${ckSendOn(f) ? '. Sends itself' + (f.late && f.late.on ? ', and reminds after ' + fmPlural(f.late.n || 2, 'day') : '') : ''}.`,
      'Ask your own questions on a schedule. Their figures for the week come with the answers.',
    )}
    ${row(
      'daily',
      'Daily check-in',
      f => `${name(f)}, ${fmPlural(f.qs.length, 'question')}, ${ckOftenLow(f)}.`,
      'A few short questions on the days you choose, beside the weekly one. Nobody needs to reply.',
    )}
    ${row(
      'consult',
      'Consultation',
      f =>
        `${name(f)}, ${fmPlural(f.qs.length, 'question')}. ${rec.consultIn ? 'Answered.' : 'Waiting for their answers.'}`,
      'Sent once. They are asked to fill it in when they next open Ember.',
    )}
    ${row(
      'screen',
      'Health screening',
      f =>
        `${name(f)}, ${fmPlural(f.qs.length, 'question')}. ${((CG.ck || {})[c.link] || []).some(k => k.kind === 'screen') ? 'Answered.' : 'Waiting for their answers.'}`,
      'Asked once, before they train with you: yes or no questions to check with your insurer. Not a medical assessment.',
    )}
    ${row(
      'self',
      'Self check-in',
      f => `${name(f)}, ${fmPlural(f.qs.length, 'question')}, ${ckOftenLow(f)}.`,
      'A few questions they answer for themselves on a schedule.',
    )}</section>`;
}

/* ---------- a client added by hand: what they tell the coach, logged by the coach ---------- */
function ckpOwn(c, D) {
  const cks = D.rec.checks || [];
  return `<section class="card stack wide"><div class="between"><h2>Check-ins</h2><button class="btn sm ghost" data-act="coCheckin">${ic('plus')} Log one</button></div>${
    cks.length
      ? cks
          .slice(0, 12)
          .map(
            k =>
              `<div class="entry" style="cursor:default"><span class="n" style="white-space:normal;font-weight:500">${esc([k.sess != null ? k.sess + ' sessions on their own' : '', k.kg != null ? k.kg + ' kg' : '', k.ready != null ? 'recovery ' + k.ready : '', k.pain != null ? 'pain ' + k.pain + '/10' : '', k.kcal != null ? fmt(k.kcal) + ' kcal a day' : ''].filter(Boolean).join(' · ') || 'Check-in')}</span><span class="k"></span><span class="s" style="white-space:normal">${niceDate(k.d)}${k.note ? ' · ' + esc(k.note) : ''}</span></div>`,
          )
          .join('')
      : `<p class="small muted">Log what ${esc(D.first)} tells you each week: sessions done alone, weight, how they feel.</p>`
  }</section>`;
}
