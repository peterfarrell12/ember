/* ================= the calendar across every client =================
   Cillian's ask (C15, approved by the owner 8 December 2026): one month and one week for everyone a coach
   works with, with sessions planned and done, check-ins due and in, calls, and what the coach put on a
   client's day. It has its own side bar entry (tab `ccal`) and, on a phone, a tile under More.

   It reads exactly what each client's own calendar reads (calDay with calCtx, 08vj-calendar.js), asked for less
   (ctx.lite: no cycle, habits, package steps or meals, which would bury the day), plus the calls booked into
   the coach's times (coach_slots, the coach's own list). So an area a client does not share leaves no mark, a
   Sample client stays marked Sample, and nothing new is stored or sent: the view and the filter are kept on
   this computer. A row opens that client's own calendar on that day, where anything is changed.

   On a computer it is a month (or a week) with the chosen day in full beside it; on a phone the week strip and
   month of the other phone calendars (07ca-calstrip.js), with the day's list under it. */
/* the filters: what each one keeps */
const CCL_F = [
  ['all', 'Everything'],
  ['train', 'Sessions'],
  ['ck', 'Check-ins'],
  ['call', 'Calls'],
  ['set', 'What you set'],
];
const CCL = { v: 'm', f: 'all', only: 'all', sel: '', mon: '', open: false, dir: 0, asked: 0 };
{
  const kept = LS.get('ember:ccal', null);
  if (kept && typeof kept === 'object') {
    if (['m', 'w'].includes(kept.v)) CCL.v = kept.v;
    if ([...CCL_F.map(([k]) => k), 'c', 's', 'm'].includes(kept.f)) CCL.f = kept.f;
  }
}
/* which filter an item of calDay belongs to; null for anything this calendar leaves out */
function cclGroup(it) {
  if (it.kind === 'train' || it.kind === 'rehab' || it.kind === 'miss') return 'train';
  if (it.kind === 'ck') return 'ck';
  if (it.kind === 'ev') return it.icon === 'flag' ? 'set' : 'call'; // a phase ending is the coach's own plan
  if (it.kind === 'co') return it.ck === 'workout' || it.ck === 'cardio' ? 'train' : it.ck === 'form' ? 'ck' : 'set';
  return null;
}
const cclSave = () => LS.set('ember:ccal', { v: CCL.v, f: CCL.f });
/* the clients on the calendar: everyone the coach works with, not archived and not paused (a paused client's
   training days would read as planned sessions that nobody expects) */
const cclClients = () => clientList().filter(c => c.kind !== 'me' && !coArchived(c) && !c.paused);
/* a first name and an initial, as there is room for in a day of the month */
const cclName = name => {
  const p = String(name || '')
    .trim()
    .split(/\s+/);
  return p.length > 1 ? p[0] + ' ' + p[p.length - 1][0].toUpperCase() + '.' : p[0] || 'Client';
};
/* each client's data and calendar context, made once a drawing */
let CCL_PREP = null;
function cclPrep() {
  if (CCL_PREP) return CCL_PREP;
  CCL_PREP = cclClients().map(c => {
    const D = cvData(c);
    return { c, D, ctx: { ...calCtx(c, D), lite: true } };
  });
  setTimeout(() => (CCL_PREP = null)); // fresh for the next drawing
  return CCL_PREP;
}
/* the calls booked into the times the coach put up, on one day */
function cclSlots(k) {
  if (!(coachingOn() && Store.durable)) return [];
  if (!SL.list && !SL.busy) slotsLoad().then(() => S.tab === 'ccal' && !sheets.length && render());
  const out = [];
  for (const x of SL.list || []) {
    const w = slotWhen(x.starts_at),
      c = w.d === k && x.link_id && clientList().find(p => p.link === x.link_id);
    if (c && !coArchived(c))
      out.push({
        c,
        it: {
          kind: 'ev',
          icon: 'clock',
          done: 1,
          label: x.label || 'Call',
          sub: w.tm + ', booked by them, ' + x.mins + ' min',
          tm: w.tm,
        },
      });
  }
  return out;
}
/* the sales calls on one day: a lead's booking (from their page or by the team) is the coach's call too. Only the
   signed-in person's own, as the fortnight ahead lists them (slAgendaRows); a row opens the lead in Sales. */
function cclSales(k) {
  if (typeof slAgendaRows !== 'function') return [];
  return slAgendaRows(k, k, jnOn())
    .filter(r => r.k === 'call')
    .map(r => ({
      c: { id: '', name: r.n || 'A lead', kind: 'lead' },
      lead: r.lead,
      it: {
        kind: 'ev',
        icon: 'video',
        done: 1,
        label: 'Sales call',
        sub: r.tm + (r.mins ? ', ' + r.mins + ' min' : ''),
        tm: r.tm,
      },
    }));
}
const cclSalesAny = () =>
  typeof slAgendaRows === 'function' &&
  slAgendaRows('0000-01-01', '9999-12-31').some(r => r.k === 'call' || (jnOn() && r.k === 'lead'));
/* everything on one day, for every client, as { c, it, g } in the order a coach reads it */
function cclDay(k, f = cclNow()) {
  const out = [];
  for (const { c, D, ctx } of cclPrep())
    for (const it of calDay(c, D, k, ctx)) {
      const g = cclGroup(it);
      if (g && cclKeeps(g, f)) out.push({ c, it, g });
    }
  for (const x of [
    ...cclSlots(k).map(x => ({ ...x, g: 'call' })),
    ...cclSales(k).map(x => ({ ...x, g: 'sales' })),
    ...cclFollows(k),
    ...cclOut(k),
  ])
    if (cclKeeps(x.g, f)) out.push(x);
  const order = { call: 0, sales: 0, follow: 1, ck: 2, out: 3, train: 4, set: 5 };
  return out.sort(
    (a, b) =>
      order[a.g] - order[b.g] || (a.it.tm || '99').localeCompare(b.it.tm || '99') || a.c.name.localeCompare(b.c.name),
  );
}
/* one line of a day, naming the client */
const cclLine = x => (x.out ? x.c.name : cclName(x.c.name)) + ': ' + x.it.label;
/* a day of the month in a few words, a line for each kind ("6 sessions", "1 check-in"), with more read aloud */
function cclSum(list) {
  const n = (a, one, many) => a + ' ' + (a === 1 ? one : many),
    tr = list.filter(x => x.g === 'train' && x.it.kind !== 'miss'),
    done = tr.filter(x => x.it.done).length,
    miss = list.filter(x => x.g === 'train' && x.it.kind === 'miss').length,
    due = list.filter(x => x.g === 'ck' && !x.it.done && x.it.kind === 'ck'),
    ckIn = list.filter(x => x.g === 'ck' && (x.it.done || x.it.kind === 'co')),
    sold = jnOn() ? list.filter(x => x.g === 'sales').length : 0, // Sales' own colour once it has one
    calls = list.filter(x => x.g === 'call' || x.g === 'sales').length - sold,
    follow = list.filter(x => x.g === 'follow').length,
    going = list.filter(x => x.g === 'out'),
    mails = going.filter(x => x.mail).length,
    posts = going.length - mails,
    set = list.filter(x => x.g === 'set').length,
    out = [];
  if (tr.length)
    out.push({
      cls: 'train' + (done === tr.length ? ' done' : done ? ' part' : ''),
      t: n(tr.length, 'session', 'sessions'),
      say: n(tr.length, 'session', 'sessions') + (done ? `, ${done} done` : ''),
    });
  if (miss)
    out.push({
      cls: 'miss',
      t: n(miss, 'missed', 'missed'),
      say: n(miss, 'training day', 'training days') + ' with nothing logged',
    });
  if (due.length + ckIn.length)
    out.push({
      cls: 'ck' + (due.length ? '' : ' done'),
      t: n(due.length + ckIn.length, 'check-in', 'check-ins'),
      say:
        n(due.length + ckIn.length, 'check-in', 'check-ins') +
        (due.length && ckIn.length ? `, ${due.length} due` : due.length ? ' due' : ''),
    });
  if (sold)
    out.push({ cls: 'a-s', t: n(sold, 'sales call', 'sales calls'), say: n(sold, 'sales call', 'sales calls') });
  if (calls)
    out.push({
      cls: jnOn() ? 'a-c' : 'ev done',
      t: n(calls, 'call', 'calls'),
      say: n(calls, 'call or event', 'calls or events'),
    });
  if (follow)
    out.push({ cls: 'a-s', t: n(follow, 'follow-up', 'follow-ups'), say: n(follow, 'follow-up', 'follow-ups') });
  if (posts) out.push({ cls: 'a-m', t: n(posts, 'post', 'posts'), say: n(posts, 'post', 'posts') });
  if (mails) out.push({ cls: 'a-m', t: n(mails, 'email', 'emails'), say: n(mails, 'email', 'emails') });
  if (set)
    out.push({
      cls: 'co',
      t: set + ' set by you',
      say: n(set, 'thing you set', 'things you set'),
    });
  return out;
}
/* a row of the chosen day: the client, what it is, and a way to their own calendar on that day */
function cclRow(x, k, compact) {
  const { c, it } = x,
    to = x.lead
      ? `data-act="slOpen" data-lead="${esc(x.lead)}"`
      : x.camp
        ? `data-act="cclMail" data-id="${esc(x.camp)}"`
        : x.out
          ? `data-act="mqOpen" data-id="${esc(x.out)}"`
          : `data-act="cclOpen" data-id="${esc(c.id)}" data-d="${k}"`;
  return `<button class="cal-it ccl-it ${jnOn() ? 'a-' + cclArea(x.g) : ''} ${it.kind} ${it.kind === 'co' ? it.st || '' : ''} ${it.done ? 'done' : ''}" ${to}><span class="cal-ic">${ic(it.icon)}</span><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(compact && !x.out ? cclName(c.name) : c.name)}${c.kind === 'sample' && !compact ? ' <span class="pill">Sample</span>' : ''}</b><small class="muted ${compact ? 'ell' : ''}" style="display:block">${esc(compact && jnOn() && it.tm ? it.tm + ' ' + it.label.replace(', ' + it.tm, '') : [it.label, it.sub].filter(Boolean).join(compact ? ' · ' : '. '))}</small></span></button>`;
}
/* the chosen day in full, grouped as the filters are */
function cclDayFull(k) {
  const tk = today(),
    list = cclDay(k),
    say = cclBook(k),
    book = say ? `<p class="small muted ccl-book">${esc(say)}</p>` : '',
    groups = [
      ['call', 'Calls and events'],
      ['follow', 'Follow-ups'],
      ['ck', 'Check-ins'],
      ['out', 'Going out'],
      ['train', 'Training'],
      ['set', 'What you set'],
    ]
      .map(([g, name]) => ({ name, items: list.filter(x => (x.g === 'sales' ? 'call' : x.g) === g) }))
      .filter(x => x.items.length);
  return groups.length
    ? groups
        .map(
          g =>
            `<div class="cs-grp"><h3>${g.name}<span class="muted"> ${g.items.length}</span></h3>${g.items.map(x => cclRow(x, k, false)).join('')}</div>`,
        )
        .join('') + book
    : book ||
        `<p class="empty">Nothing ${k > tk ? 'planned' : 'recorded'} for ${k === tk ? 'today' : 'this day'}${
          cclNow() === 'all'
            ? ''
            : ' under ' +
              cclFilters()
                .find(([f]) => f === cclNow())[1]
                .toLowerCase()
        }.</p>`;
}
/* the figures across the top: this week, for everyone */
function cclWeekFigures(k) {
  const tk = today(),
    w0 = weekStart(k),
    keys = Array.from({ length: 7 }, (_, i) => addDays(w0, i)),
    all = keys.flatMap(d => cclDay(d, 'all').map(x => ({ ...x, d }))),
    planned = all.filter(x => x.g === 'train' && x.it.kind !== 'rehab'),
    done = planned.filter(x => x.it.done),
    due = all.filter(x => x.g === 'ck' && x.it.label === 'Check-in due'),
    calls = all.filter(x => x.g === 'call' || x.g === 'sales'),
    stat = (v, l) => `<div class="stat"><div class="num">${v}</div><span>${l}</span></div>`,
    sessions = planned.filter(x => x.it.kind !== 'miss');
  return `${stat(done.length + (sessions.length > done.length ? `<small> of ${sessions.length}</small>` : ''), w0 <= tk && tk < addDays(w0, 7) ? 'Sessions done this week, of those on the calendar' : 'Sessions that week')}${stat(all.filter(x => x.g === 'ck' && x.it.kind === 'ck' && x.it.label !== 'Check-in due').length + (due.length ? `<small> + ${due.length} due</small>` : ''), 'Check-ins in')}${stat(calls.length, calls.length === 1 ? 'Call or event' : 'Calls and events')}${stat(planned.filter(x => x.it.kind === 'miss').length, 'Training days with nothing logged')}`;
}
/* the header: the title, the view, Today and the arrows, and the calendar link where it exists */
function cclHead(title, away, navAct) {
  return `<div class="between cal-h ccl-h"><h1 class="sec-h pg-t">${esc(title)}</h1><div class="row" style="gap:6px;flex-wrap:wrap">${segHtml(
    'cclV',
    [
      ['m', coDesk() ? 'Month' : 'Day'],
      ['w', 'Week'],
    ],
    CCL.v,
  )}${away ? `<button class="btn sm ghost" data-act="${navAct}" data-n="0">Today</button>` : ''}<button class="icon-btn solid" data-act="${navAct}" data-n="-1" aria-label="Earlier">${ic('chev-l')}</button><button class="icon-btn solid" data-act="${navAct}" data-n="1" aria-label="Later">${ic('chev-r')}</button></div></div>`;
}
/* the filters, and the calendar link (Google, Apple or Outlook) once that part of Ember is there */
const cclTools = () =>
  `<div class="between ccl-tools" style="gap:8px;flex-wrap:wrap"><div class="row wrap ccl-f">${segHtml('cclF', cclFilters(), cclNow())}${cclOnly()}</div>${jnOn() && !coDesk() ? '' : cclActs()}</div>${cclSamples()}`;
const cclActs = () =>
  `<div class="row wrap ccl-act">${cclHoursBtn()}${typeof A.calFeed === 'function' ? `<button class="btn sm ghost" data-act="calFeed">${ic('cal')} Add to your calendar</button>` : ''}</div>`;
function cclAbout(prep) {
  const n = prep.length,
    samples = prep.some(p => p.c.kind === 'sample');
  if (jnOn())
    return [
      n ? 'A client’s days show only what they share with you.' : '',
      samples
        ? `Sample clients, invented: ${prep
            .filter(p => p.c.kind === 'sample')
            .map(p => esc(cclName(p.c.name)))
            .join(', ')}`
        : '',
    ]
      .filter(Boolean)
      .join(' ');
  return `${n} client${n === 1 ? '' : 's'}. Drawn from what each client shares and your own record of them: their training days, sessions they logged, check-ins, calls and what you put on their days. Habits, meals and anything about a cycle stay on each client's own calendar. Paused and archived clients are left out.${samples ? ' Clients marked Sample are invented.' : ''} Open a row to go to that client's calendar on that day, where things are moved or added.`;
}

/* ---------- the page ---------- */
function cclPage() {
  const tk = today();
  if (!/^\d{4}-\d\d-\d\d$/.test(CCL.sel)) CCL.sel = tk;
  if (!/^\d{4}-\d\d$/.test(CCL.mon)) CCL.mon = CCL.sel.slice(0, 7);
  cclAreasLoad();
  const prep = cclPrep();
  if (!prep.length && !cclSalesAny() && !(mnOn() && mqList().some(p => p.d)))
    return `<div class="pg-ccal stack">${cclHead('Calendar', false, 'cclNav')}<section class="card stack"><p class="empty">Your clients' days show here once you have clients: their training days, check-ins due, calls and what you put on their calendar.</p><button class="btn sm" data-act="coAdd" style="align-self:flex-start">${ic('plus')} Add a client</button>${smpOffer()}</section></div>`;
  return coDesk() ? cclDesk(prep) : cclPhone(prep);
}
/* a computer: a month or a week, with the chosen day beside it */
function cclDesk(prep) {
  const tk = today(),
    sel = CCL.sel,
    week = CCL.v === 'w',
    mon = CCL.mon,
    y = +mon.slice(0, 4),
    m = +mon.slice(5) - 1,
    title = week ? 'Week of ' + wkDate(weekStart(sel)) : MONTHS[m] + ' ' + y,
    away = week ? weekStart(sel) !== weekStart(tk) : mon !== tk.slice(0, 7) || sel !== tk;
  let body;
  if (week) {
    body = `<div class="cal-wk ccl-wk">${weekKeys(sel)
      .map(k => {
        const list = cclDay(k);
        return `<div class="cal-wd ${k === tk ? 'now' : ''}"><button class="cal-wh" data-act="cclSel" data-d="${k}" aria-pressed="${k === sel}"><small>${WD[wdOf(k)]}</small><b class="tn">${pdate(k).getDate()}</b></button><div class="cal-wb">${cclBrief(list, k) || `<span class="tiny muted">${k > tk ? 'Nothing planned' : 'Nothing recorded'}</span>`}${cclBook(k) ? `<small class="muted ccl-book">${esc(cclBook(k, true))}</small>` : ''}</div></div>`;
      })
      .join('')}</div>`;
  } else {
    const cells = monthKeys(mon)
      .map(k => {
        const list = cclDay(k),
          out = k.slice(0, 7) !== mon;
        return `<div class="cal-c ${k === tk ? 'now' : ''} ${k === sel ? 'sel' : ''} ${out ? 'out' : ''}" role="button" tabindex="0" data-act="cclSel" data-d="${k}" aria-label="${esc(
          longDate(k) +
            (list.length
              ? ': ' +
                cclSum(list)
                  .map(x => x.say)
                  .join(', ')
              : ''),
        )}"><b class="tn">${pdate(k).getDate()}</b><span class="ccl-sum">${cclSum(list)
          .map(x => `<span class="cal-ch ${x.cls}"><i></i><span class="ell">${x.t}</span></span>`)
          .join('')}</span></div>`;
      })
      .join('');
    body = `<div class="cal-m ccl-m" data-tour="ccal.view"><div><div class="calhd">${WD.map(w => `<span>${w}</span>`).join('')}</div><div class="cal-g">${cells}</div>
      ${jnOn() ? '' : `<div class="row tiny muted cal-lg"><span class="cal-ch train"><i></i>Sessions planned</span><span class="cal-ch train done"><i></i>All done</span><span class="cal-ch miss"><i></i>Training days with nothing logged</span><span class="cal-ch ck"><i></i>Check-ins</span><span class="cal-ch ev done"><i></i>Calls and events</span><span class="cal-ch co"><i></i>What you set</span></div>`}</div>
      <div class="stack cal-day ccl-day" id="cclDay" data-tour="ccal.day"><b>${sel === tk ? 'Today' : longDate(sel)}</b>${cclDayFull(sel)}</div></div>`;
  }
  return `<div class="pg-ccal stack" id="cclPg">${cclHead(title, away, 'cclNav')}
    ${jnOn() ? '' : `<div class="stat4 cal-st wide" id="cclStats">${cclWeekFigures(sel)}</div>`}
    <section class="card wide stack" id="cclCal" ${week ? 'data-tour="ccal.view"' : ''}>${cclTools()}${body}${jnOn() ? cclStatsFold(sel) : ''}<p class="tiny muted">${cclAbout(prep)}</p></section></div>`;
}
/* the week in figures, folded to a line */
function cclStatsFold(sel) {
  const w = weekKeys(sel).flatMap(k => cclDay(k, 'all')),
    s = w.filter(x => x.g === 'train' && x.it.kind !== 'miss' && x.it.kind !== 'rehab'),
    calls = w.filter(x => x.g === 'call' || x.g === 'sales').length;
  return `<details class="cs-stats"><summary>This week: ${s.filter(x => x.it.done).length} of ${s.length} sessions, ${calls} call${calls === 1 ? '' : 's'}</summary><div class="stat4 cal-st">${cclWeekFigures(sel)}</div></details>`;
}
/* a phone: the week strip (or the month, pulled open) with the chosen day under it, or the week a row a day */
function cclPhone(prep) {
  const tk = today(),
    sel = CCL.sel,
    week = CCL.v === 'w',
    open = CCL.open && !week,
    mon = CCL.mon,
    mark = k => {
      const list = cclDay(k),
        ring = list
          .filter(x => x.g === 'train')
          .map(x => ({ done: !!x.it.done, missed: x.it.kind === 'miss' || ['missed', 'no'].includes(x.it.st) }))
          .filter(x => k >= tk || x.done || x.missed);
      return {
        ...dayMark(ring, list.filter(x => x.g !== 'train').length),
        food: '',
        say: list.map(cclLine).join(', '),
      };
    },
    dir = CCL.dir;
  CCL.dir = 0;
  const view = segHtml(
      'cclV',
      [
        ['m', 'Day'],
        ['w', 'Week'],
      ],
      CCL.v,
    ),
    head = csHead({
      title: week ? 'Week of ' + wkDate(weekStart(sel)) : monthTitle(mon),
      open,
      tog: 'cclTog',
      nav: 'cclPhNav',
      today: 'cclToday',
      away: week ? weekStart(sel) !== weekStart(tk) : sel !== tk || (open && mon !== tk.slice(0, 7)),
    }),
    body = week
      ? `<div class="cal-wk2 ${dir ? (dir > 0 ? 'in-r' : 'in-l') : ''}" data-swipe="cclStrip">${weekKeys(sel)
          .map(k => {
            const list = cclDay(k);
            return `<div class="cal-wr ${k === tk ? 'now' : ''}">${csTile(k, { sel: '', mark, act: 'cclSel', can: null })}<button class="grow cal-wt" data-act="cclSel" data-d="${k}" data-to="m"><b class="ell">${list.length ? esc(dayBrief(list.map(cclLine))) : `<span class="muted">${k > tk ? 'Nothing planned' : 'Nothing recorded'}</span>`}</b>${list.length ? `<small class="ell">${list.length} thing${list.length === 1 ? '' : 's'}</small>` : ''}</button>${ic('chev-r')}</div>`;
          })
          .join('')}</div>`
      : `${csDays({ sel, open, month: mon, mark, act: 'cclSel', can: null, swipe: 'cclStrip', dir, tog: 'cclTog' })}
        <div class="cs-day cal-day ${dir ? (dir > 0 ? 'in-r' : 'in-l') : ''}" id="cclDay" data-swipe="cclDay" data-tour="ccal.day"><h2>${sel === tk ? 'Today' : longDate(sel)}</h2>${cclDayFull(sel)}</div>`;
  return `<div class="pg-ccal stack" id="cclPg"><div class="between"><h1 class="sec-h pg-t">Calendar</h1>${jnOn() ? view : ''}</div>
    <section class="card stack cal-ph" id="cclCal" data-tour="ccal.view">${jnOn() ? '' : view}${head}${cclTools()}${body}
    ${cclStatsFold(sel)}
    ${jnOn() ? cclActs() : ''}
    <p class="tiny muted">${cclAbout(prep)}</p>
    ${csKey({ done: 'Every session that day was done', miss: 'A training day went by with nothing logged, or something you set was not done', note: 'The ring counts everyone’s sessions on the day; the number counts everything on it.' })}</section></div>`;
}

/* ---------- moving about ---------- */
SEG.cclV = v => {
  CCL.v = v === 'w' ? 'w' : 'm';
  CCL.open = false;
  CCL.mon = CCL.sel.slice(0, 7);
  cclSave();
  render();
};
SEG.cclF = v => {
  CCL.f = cclFilters().some(([k]) => k === v) ? v : 'all';
  cclSave();
  render();
};
A.cclSel = ({ d, to }) => {
  if (!/^\d{4}-\d\d-\d\d$/.test(d || '')) return;
  CCL.dir = d > CCL.sel ? 1 : d < CCL.sel ? -1 : 0;
  CCL.sel = d;
  if (to === 'm' || (!coDesk() && CCL.open)) CCL.v = 'm';
  if (!coDesk()) CCL.open = false;
  CCL.mon = d.slice(0, 7);
  render();
  if (coDesk() && CCL.v === 'w') return;
  const el = $('#cclDay');
  if (el && !coDesk()) el.scrollIntoView({ block: 'nearest' });
};
/* a computer: a month (or a week) at a time; 0 is today */
A.cclNav = ({ n }) => {
  const tk = today();
  if (+n === 0) {
    CCL.sel = tk;
    CCL.mon = tk.slice(0, 7);
  } else if (CCL.v === 'w') {
    CCL.sel = addDays(CCL.sel, 7 * +n);
    CCL.mon = CCL.sel.slice(0, 7);
  } else {
    CCL.mon = monthShift(CCL.mon, +n);
    CCL.sel = CCL.mon === tk.slice(0, 7) ? tk : CCL.mon + '-01';
  }
  render();
};
/* a phone: a week at a time, or a month while it is open */
A.cclPhNav = ({ n }) => {
  CCL.dir = +n;
  if (CCL.open && CCL.v === 'm') CCL.mon = monthShift(CCL.mon, +n);
  else {
    CCL.sel = addDays(CCL.sel, 7 * +n);
    CCL.mon = CCL.sel.slice(0, 7);
  }
  render();
};
A.cclToday = () => {
  CCL.dir = today() > CCL.sel ? 1 : -1;
  CCL.sel = today();
  CCL.mon = CCL.sel.slice(0, 7);
  CCL.open = false;
  render();
};
A.cclTog = () => {
  CCL.open = CCL.v === 'm' ? !CCL.open : true;
  CCL.v = 'm';
  CCL.mon = CCL.sel.slice(0, 7);
  render();
};
CS_SWIPE.cclStrip = s => {
  if (!$('#cclCal')) return;
  if (s.x) return A.cclPhNav({ n: s.x });
  if (CCL.v === 'm' && s.y > 0 && !CCL.open) A.cclTog();
};
CS_SWIPE.cclDay = s => {
  if (!$('#cclCal') || !s.x) return;
  A.cclSel({ d: addDays(CCL.sel, s.x) });
};
/* a row: that client's own calendar, on that day */
A.cclOpen = ({ id, d }) => {
  const c = getClient(id);
  if (!c) return;
  A.coClient({ id });
  CV.sel = d;
  CV.mon = d.slice(0, 7);
  CV.calv = 'm';
  CV.calo = false;
  A.ccTab({ t: 'cal' });
};
