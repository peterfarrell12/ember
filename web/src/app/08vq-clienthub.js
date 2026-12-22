/* ================= a client's page, taken further (owner's request, 3 December 2026: "10x") =================
   Ten things, for a coach who goes from one client to the next all day:
   - the client's name is a way to another client (swOpen, swGo, swStep), and the section open stays open;
   - a header half the height: who they are in one line, Message, and one "Set up" menu (chHead);
   - dots on the sections where something waits, and number keys to move between them (chTabs);
   - on the Overview: what changed since the coach last looked (chSince), the fortnight day by day
     (chFortnight), everything set for the client in one card (chPlan), wins worth a word (chWins) and a note
     without leaving the page (chNotes);
   - for the client: their coach on Today (coachTodayCard), "Your plan" in the Coach space (myPlanCard) and
     the same fortnight on their own Insights.

   The rules are the page's own (08q-clientpage.js): everything is read from what the coach already holds, an
   area the client does not share says so, and nothing here is sent to the client or to Ember AI. When the
   coach last looked, and the wins they put aside, are kept in the coach's own record. "Say well done" only
   writes a line in the box: the coach sends it. With an account only: the device-only tests keep the
   prototype's header. */

/* ---------- when the coach last looked ---------- */
const LOOK_GAP = 30 * 6e4; // opening the same client again within half an hour is the same sitting
function chLook(id) {
  if (!id || id === 'me' || !guided() || !getClient(id)) return;
  const r = recOf(id),
    now = Date.now(),
    l = r.look || { at: 0, prev: 0 };
  if (now - l.at <= LOOK_GAP) return;
  r.look = { at: now, prev: l.at };
  saveCO();
}
/* why a client needs the coach, in a few words each: for the switcher and the dots on the sections */
function chWhy(c) {
  const s = ckStatus(c),
    un = unreadFrom(c),
    out = [];
  if (s && s.k === 'wait') out.push('Check-in to answer');
  if (un) out.push(un + ' unread');
  if (s && s.k === 'late') out.push('Check-in late');
  return out.concat(alertsFor(c.st, c));
}

/* ---------- from one client to another ---------- */
const SW = { q: '', i: 0, pop: null };
/* the order the arrows follow: the clients table as it is filtered and sorted, else everyone */
function swOrder() {
  const ids = cdRows()
    .map(x => x.c.id)
    .filter(id => id !== 'me');
  return ids.includes(CC)
    ? ids
    : clientList()
        .filter(c => c.kind !== 'me' && !coArchived(c))
        .map(c => c.id);
}
function swRows() {
  const q = SW.q.trim().toLowerCase(),
    rows = clientList()
      .filter(
        c =>
          c.kind !== 'me' &&
          !coArchived(c) &&
          (!q || c.name.toLowerCase().includes(q) || coTagsOf(c).some(t => t.toLowerCase().includes(q))),
      )
      .map(c => ({ c, why: chWhy(c) })),
    name = (a, b) => a.c.name.localeCompare(b.c.name);
  return { need: rows.filter(r => r.why.length).sort(name), rest: rows.filter(r => !r.why.length).sort(name) };
}
function swListHtml() {
  const { need, rest } = swRows(),
    all = need.concat(rest);
  SW.i = clamp(SW.i, 0, Math.max(0, all.length - 1));
  let n = 0;
  const row = ({ c, why }) => {
    const st = c.st || {},
      un = unreadFrom(c),
      i = n++;
    return `<button class="sw-r ${i === SW.i ? 'on' : ''}" role="option" data-act="swGo" data-id="${esc(c.id)}" aria-selected="${c.id === CC}"><span class="av sm">${esc(initials(c.name))}</span><span class="grow" style="min-width:0"><b class="ell">${esc(c.name)}${c.kind === 'sample' ? ' <span class="pill">Sample</span>' : ''}${c.self ? ' ' + youPill(c) : ''}</b><small class="ell ${why.length ? '' : 'muted'}">${esc(why.length ? why.slice(0, 2).join(' · ') : st.progN || c.goal || 'Nothing waiting')}</small></span>${un ? `<b class="tab-n" style="position:static">${un}</b>` : c.id === CC ? ic('check') : ''}</button>`;
  };
  if (!all.length) return `<p class="empty">No client matches that.</p>`;
  return `${need.length ? `<div class="sw-g">Need you</div>${need.map(row).join('')}` : ''}${rest.length ? `<div class="sw-g">${need.length ? 'Everyone else' : 'Your clients'}</div>${rest.map(row).join('')}` : ''}`;
}
function swClose() {
  if (!SW.pop) return;
  SW.pop.remove();
  SW.pop = null;
  document.removeEventListener('mousedown', swOutside, true);
  const b = $('#ccSw');
  if (b) b.setAttribute('aria-expanded', 'false');
}
function swOutside(e) {
  if (SW.pop && !SW.pop.contains(e.target) && !(e.target.closest && e.target.closest('#ccSw'))) swClose();
}
A.swOpen = () => {
  const was = SW.pop && SW.pop.isConnected; // a list left behind by a page that closed is cleared, not toggled
  swClose();
  if (was) return;
  const b = $('#ccSw'),
    box = b && b.closest('.sheet');
  if (!box) return;
  SW.q = '';
  SW.i = 0;
  const p = document.createElement('div');
  p.className = 'sw-pop';
  p.setAttribute('role', 'dialog');
  p.setAttribute('aria-label', 'Go to another client');
  p.innerHTML = `<div class="sw-q">${ic('search')}<input class="inp" id="swQ" type="search" placeholder="Go to a client" data-on="swQ" autocomplete="off" aria-label="Search your clients" aria-controls="swList"></div><div class="sw-l" id="swList" role="listbox">${swListHtml()}</div>`;
  const r = b.getBoundingClientRect(),
    o = box.getBoundingClientRect();
  p.style.top = r.bottom - o.top + 6 + 'px';
  p.style.left = Math.max(12, Math.min(r.left - o.left, o.width - 372)) + 'px';
  box.appendChild(p);
  SW.pop = p;
  b.setAttribute('aria-expanded', 'true');
  document.addEventListener('mousedown', swOutside, true);
  // on a phone the keyboard would cover the list: the search is there to tap, not opened for them
  if (coDesk()) $('#swQ').focus();
};
I.swQ = el => {
  SW.q = el.value;
  SW.i = 0;
  $('#swList').innerHTML = swListHtml();
};
/* another client, on the page that is already open: the section, the conversation's place and the way back stay */
function swGo(id) {
  const c = getClient(id);
  swClose();
  if (!c || !$('#ccBody')) return;
  if (id === CC) return;
  const t = CT;
  csSampleSeen(id);
  chLook(id);
  CC = id;
  cvReset();
  CT = cvTabs(c).some(x => x[0] === t) ? t : 'over';
  renderClient();
  $('#ccBody').scrollTop = 0;
}
A.swGo = ({ id }) => swGo(id);
A.swStep = ({ n }) => {
  const ids = swOrder(),
    next = ids[ids.indexOf(CC) + +n];
  if (next) swGo(next);
};
/* the name in the page's header, and the arrows beside it */
function chName(c) {
  const ids = swOrder(),
    at = ids.indexOf(c.id),
    nm = id => (id ? esc(getClient(id).name) : ''),
    arrow = (n, id, icon, word) =>
      `<button class="icon-btn solid" data-act="swStep" data-n="${n}"${n > 0 ? ' data-tour="client.step"' : ''} ${id ? '' : 'disabled'} aria-label="${word} client${id ? ': ' + nm(id) : ''}" title="${id ? nm(id) : ''}">${ic(icon)}</button>`;
  $('#ccName').innerHTML =
    `<button class="sw-b" id="ccSw" data-tour="client.name" data-act="swOpen" aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(c.name)}. Go to another client"><span class="ell">${esc(c.name)}</span>${ic('chev-d')}</button>`;
  const nav = $('#ccNav');
  if (nav)
    nav.innerHTML =
      ids.length > 1 && at >= 0
        ? `${arrow(-1, ids[at - 1], 'chev-l', 'Previous')}<span class="tiny muted tn sw-at">${at + 1} of ${ids.length}</span>${arrow(1, ids[at + 1], 'chev-r', 'Next')}`
        : '';
}

/* ---------- the header: who they are in a line, and what a coach does most ---------- */
/* the time where the client is, when it is not the coach's own */
function chTheirTime(c) {
  const l = c.link ? (CG.clients || []).find(x => x.id === c.link) : null;
  if (!l || !l.tz) return '';
  try {
    const f = tz =>
        new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(
          new Date(),
        ),
      theirs = f(l.tz);
    return theirs === f(undefined) ? '' : theirs + ' where they are';
  } catch {
    return '';
  }
}
const chSince0 = c =>
  c.since ||
  (l => (l && l.accepted_at ? dkey(new Date(l.accepted_at)) : ''))((CG.clients || []).find(x => x.id === c.link));
function chWeeksWith(c) {
  const d = chSince0(c);
  if (!d) return null;
  return Math.max(0, Math.floor((pdate(today()) - pdate(d)) / 6048e5));
}
/* the day their check-in is due, where one is set */
function chCkDay(c) {
  const f = c.kind === 'sample' ? { wd: 6 } : cgLinked(c) ? (CO.clients[c.id] || {}).ck : null;
  return f && Number.isInteger(f.wd) && CK_DAYS[f.wd] ? 'Check-in ' + CK_DAYS[f.wd] : '';
}
function chWhere(c) {
  const st = c.st || {},
    idle = daysAgo(st.upd),
    wk = chWeeksWith(c);
  return [
    c.kind === 'live' && !c.link ? 'Invited, not joined yet' : '',
    // a break the coach set leads the line while it runs (08va-break.js)
    guided() && brkOnFor(c) ? lifeFor(c).words : '',
    trmWhere(c),
    idle == null
      ? ''
      : idle <= 0
        ? 'Active today'
        : idle === 1
          ? 'Active yesterday'
          : 'Last active ' + idle + ' days ago',
    wk == null ? '' : wk < 1 ? 'With you since this week' : wk + ' week' + (wk === 1 ? '' : 's') + ' with you',
    st.progN ? st.progN + (st.progWk ? ', week ' + st.progWk + (st.progWeeks ? ' of ' + st.progWeeks : '') : '') : '',
    st.streak ? st.streak + '-day streak' : '',
    chCkDay(c),
    chTheirTime(c),
  ].filter(Boolean);
}
/* everything a coach can set up for a client, in one menu */
A.chSetUp = (_, el) => {
  const c = getClient(CC);
  if (!c) return;
  const linked = cgLinked(c),
    own = c.kind === 'manual' || c.kind === 'sample',
    it = (act, icon, label, data) => ({ act, icon, label, data });
  openMenu(
    el,
    [
      { head: 'Food and training' },
      it('coTargets', 'target', 'Calories and protein'),
      it('nfOpen', 'fork', 'Calculator and meal plan', { c: c.id }),
      linked && it('mpStartFor', 'book', 'Meal plan', { c: c.id }),
      it('pgmOpen', 'dumbbell', 'Programme'),
      linked && it('pkgStartFor', 'flag', 'Phase', { c: c.id }),
      raceCan(c) && it('raceEd', 'flag', 'Race day', { who: 'c' }),
      { head: 'Day to day' },
      it('coHabits', 'check', 'Habits'),
      tgCan(c) && it('tgOpen', 'pulse', 'Daily targets: steps, water', { who: 'c' }),
      wpCan(c) && it('wpOpen', 'scale', 'Weigh-ins and photos'),
      calCan(c, cvData(c)) && it('calAdd', 'cal', 'Something on a day'),
      { head: 'Check-ins and calls' },
      linked && it('cgCkForm', 'edit', 'Check-in schedule', { kind: 'ck' }),
      linked && it('cgCkForm', 'edit', 'Daily check-in', { kind: 'daily' }),
      ckExcCan(c) &&
        (ckExcused(c)
          ? it('ckExcuseUndo', 'edit', "Ask for this week's check-in after all", { id: c.id })
          : it('ckExcuse', 'edit', "Excuse this week's check-in", { id: c.id })),
      linked && it('coEv', 'clock', 'Call or event'),
      linked && it('pgAsk', 'camera', 'Ask for an update'),
      own && it('coWeigh', 'scale', 'Add a weigh-in'),
      own && it('coCheckin', 'edit', 'Add a check-in'),
      { head: 'Their coaching' },
      trmCan(c) && it('trmEdit', 'cal', 'Term and fee', { c: c.id }),
      (linked || own) && it('rmEdit', 'flag', 'Roadmap'),
      fcOf(c) && it('fcOpen', 'edit', 'From their consultation'),
      it('coTag', 'label', 'Tags'),
      brkCan(c) && it('brkOpen', 'clock', brkOf(c) ? 'Their break' : 'A break', { id: c.id }),
      linked && it('coEndAsk', 'lock', 'End coaching'),
    ]
      .filter(Boolean)
      // a heading with nothing under it is not drawn
      .filter((x, i, l) => !x.head || (l[i + 1] && !l[i + 1].head)),
  );
};
/* a dot on a section where something waits */
function chDots(c) {
  const s = ckStatus(c),
    al = alertsFor(c.st, c).join(' | ');
  return {
    over: guided() && hoUnread(c) ? 'Joined from sales: a note for you' : '',
    ck:
      s && (s.k === 'wait' || s.k === 'late')
        ? s.k === 'wait'
          ? 'A check-in to answer'
          : 'Their check-in is late'
        : '',
    food: /Food logged/.test(al) ? 'Little food logged this week' : '',
    train: /session|Pain/.test(al) ? 'Behind on training, or pain reported' : '',
    well: /recovery/i.test(al) ? 'Low recovery' : '',
  };
}
/* a section inside a tab: the same move as a tab, under a name of its own so a tab is one button on the page */
A.ccSub = o => A.ccTab(o);
function chTabs(c) {
  const dots = chDots(c),
    tabs = cvTabs7(c),
    cur = tabs.find(t => t.secs.some(([k]) => k === CT)) || tabs[0],
    dot = say => (say ? `<i class="ct-dot" role="img" aria-label="${esc(say)}"></i>` : '');
  return `<div class="ctabs" role="tablist" data-tour="client.tabs">${tabs
    .map(t => {
      const k = t.secs[0][0],
        on = t === cur,
        say = t.secs.map(([x]) => dots[x]).find(Boolean) || '';
      return `<button role="tab" data-act="ccTab" data-t="${k}" data-tour="client.tab.${k}" aria-selected="${on}" aria-pressed="${on}"${say ? ` title="${esc(say)}"` : ''}>${t.name}${dot(say)}</button>`;
    })
    .join('')}</div>${
    cur && cur.secs.length > 1
      ? `<div class="csub wide" role="tablist" aria-label="${esc(cur.name)}">${cur.secs
          .map(
            ([k, l], i) =>
              `<button role="tab" data-act="ccSub" data-t="${k}"${i ? ` data-tour="client.tab.${k}"` : ''} aria-selected="${CT === k}"${dots[k] && CT !== k ? ` title="${esc(dots[k])}"` : ''}>${l}${CT !== k ? dot(dots[k]) : ''}</button>`,
          )
          .join('')}</div>`
      : ''
  }`;
}
/* why this client needs the coach, by the one rule: the same words as their card on Coach Command */
function chAttn(c) {
  if (c.kind === 'me' || c.paused || coArchived(c) || (guided() && lifeQuiet(c))) return '';
  const a = attnOf(c);
  if (a.level === 'ok') return '';
  return `<div class="at-line" id="chAttn" data-attn="${a.level}"><b>${ATTN_NAME[a.level]}</b>${a.level === 'unknown' ? '' : attnWhyHtml(a, 3)}</div>`;
}
function chHead(c) {
  const un = unreadFrom(c),
    line = chWhere(c);
  return `<div class="ch-hd wide" id="chHd" data-tour="client.head"><span class="av lg ch-av">${esc(initials(c.name))}</span>
    <div class="ch-who"><div class="small muted ch-line">${esc(line.join(' · ')) || 'Nothing from them yet'}</div>${chAttn(c)}
      <div class="row ch-pills">${kindPill(c)}${guided() ? lifePill(lifeFor(c)) : c.paused ? '<span class="pill">Paused</span>' : ''}${c.goal ? `<span class="pill">${esc(c.goal)}</span>` : ''}${cyPill(c)}${tagPills(c)}<button class="pill tag add" data-act="coTag">${ic('plus')} Tag</button>${coArchived(c) && !guided() ? '<span class="pill">Archived</span>' : ''}<span class="tl-ph">${tlBtns(c)}</span></div></div>
    <div class="ch-acts cv-qa">${tlBtns(c)}<span id="chRecord">${rvwRecBtn(c)}</span><button class="btn sm ch-msg ${un ? 'ember' : ''}" data-act="chat" data-id="${c.id}">${ic('chat')} ${un ? un + ' unread' : 'Message'}</button>${AI.sample ? `<button class="btn sm ghost" data-act="coClientBrief">${ic('spark')} Brief me</button>` : ''}<button class="btn sm ghost" data-act="chSetUp" id="chSetUp" data-tour="client.setup" aria-haspopup="menu">${ic('plus')} Set up</button></div></div>${typeof fdStrip === 'function' ? fdStrip(c) : ''}${chPkgStrip(c)}${chTabs(c)}`;
}

/* ---------- since the coach last looked ---------- */
function chSince(c, D) {
  const look = D.rec.look || {},
    sample = c.kind === 'sample';
  // a sample client has not been looked at before: it shows the last three days, so the strip can be seen
  if (!look.prev && !sample) return '';
  const prevDay = look.prev ? dkey(new Date(look.prev)) : addDays(today(), -3),
    from = prevDay < addDays(today(), -30) ? addDays(today(), -30) : prevDay,
    ts0 = look.prev || pdate(from).getTime(),
    first = esc(D.first),
    chips = [],
    chip = (tab, n, words) =>
      chips.push(
        `<button class="ch-chip" data-act="ccTab" data-t="${tab}"><b class="tn">${n}</b><span>${words}</span></button>`,
      ),
    pl = (n, w) => w + (n === 1 ? '' : 's');
  if (D.shares('training')) {
    const ss = D.sess.filter(s => s.d >= from && s.kind !== 'rehab'),
      prs = ss.reduce((n, s) => n + (s.prs || 0), 0);
    if (ss.length)
      chip('train', ss.length, pl(ss.length, 'session') + (prs ? ', ' + prs + ' ' + pl(prs, 'record') : ''));
  }
  if (D.shares('weight')) {
    const ws = D.wts.filter(w => w.d >= from),
      last = ws[ws.length - 1],
      base = D.wts.filter(w => w.d < from).slice(-1)[0];
    if (last) {
      const d = base ? r1(last.kg - base.kg) : null;
      chip('prog', last.kg + ' kg', d ? (d > 0 ? 'up ' : 'down ') + Math.abs(d) + ' kg' : pl(ws.length, 'weigh-in'));
    }
  }
  if (D.shares('food') && D.diary) {
    const days = [];
    for (let k = from; k <= today(); k = addDays(k, 1)) days.push(k);
    const got = days.filter(k => (D.hist[k] || {}).n > 0).length;
    if (days.length > 1 || got) chip('food', got + ' of ' + days.length, pl(days.length, 'day') + ' of food logged');
  }
  const cks = D.cks.filter(k => dkey(new Date(k.created_at)) >= from);
  if (cks.length) chip('ck', cks.length, pl(cks.length, 'check-in') + ' in');
  const msgs = threadOf(c).filter(m => m.f === 'u' && m.ts > ts0).length;
  if (msgs)
    chips.push(
      `<button class="ch-chip" data-act="chat" data-id="${c.id}"><b class="tn">${msgs}</b><span>${pl(msgs, 'message')} from ${first}</span></button>`,
    );
  const when = from === today() ? 'earlier today' : inDate(from);
  return `<section class="card wide stack" id="chSince" data-tour="client.since"><div class="between"><h2>Since ${look.prev ? 'you last looked' : esc(when)}</h2><span class="muted small">${look.prev ? esc(when.charAt(0).toUpperCase() + when.slice(1)) : ''}${sample ? ' <span class="pill">Sample</span>' : ''}</span></div>${
    chips.length
      ? `<div class="ch-chips">${chips.join('')}</div>`
      : `<p class="small muted">Nothing new from ${first} since then.</p>`
  }</section>`;
}

/* ---------- the fortnight, day by day ---------- */
/* one grid: a column a day, a row for each area. For a coach it reads what the client shares; for the person
   (D.me) it is their own diary. Habits are left out: a coach is told a habit's count, not its days. */
function chFortnight(c, D) {
  const tk = today(),
    N = ovDays(),
    days = ovSpan(N),
    span = N === 7 ? 'week' : N === 14 ? 'fortnight' : 'last 30 days',
    tg = (D.t || {}).k || 0,
    who = D.me ? 'you' : 'they',
    rows = [],
    cell = (cls, tip, act) =>
      act
        ? `<button class="fn-c ${cls}" ${act} title="${esc(tip)}" aria-label="${esc(tip)}"></button>`
        : `<i class="fn-c ${cls}" title="${esc(tip)}"></i>`,
    row = (tab, label, cells, sum, off) =>
      rows.push(
        `<div class="fn-r"><button class="fn-l" data-act="${D.me ? 'fnNone' : 'ccTab'}" data-t="${tab}" ${D.me ? 'disabled' : ''}>${label}</button><span class="fn-s small muted tn">${off ? 'Not shared' : sum}</span><div class="fn-d ${off ? 'off' : ''}">${off ? days.map(() => '<i class="fn-c na"></i>').join('') : cells}</div></div>`,
      ),
    avg = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  // food: each day against the calorie target
  if (D.diary || D.me) {
    if (!D.shares('food')) row('food', 'Food', '', '', true);
    else {
      const on = days.filter(k => (D.hist[k] || {}).n > 0);
      row(
        'food',
        'Food',
        days
          .map(k => {
            const h = D.hist[k],
              got = h && h.n > 0;
            return cell(
              got ? { in: 'good', under: 'ice', over: 'gold' }[cvNear(h.k, tg)] : 'none',
              shortDate(k) + ': ' + (got ? fmt(h.k) + ' kcal' : 'nothing logged'),
              !D.me && got && D.days[k] ? `data-act="cvDay" data-d="${k}"` : '',
            );
          })
          .join(''),
        on.length + ' of ' + N + ' days',
      );
    }
  }
  // training: a session done, a record in it, or a planned day that passed without one
  if (!D.shares('training')) row('train', 'Training', '', '', true);
  else {
    const plan = D.plan && D.plan.days ? D.plan.days : null,
      ss = D.sess.filter(s => s.d >= days[0]),
      n = ss.filter(s => s.kind !== 'rehab').length;
    row(
      'train',
      'Training',
      days
        .map(k => {
          const on = ss.filter(s => s.d === k),
            pr = on.some(s => s.prs),
            due = plan && plan.includes(wdOf(k));
          return cell(
            on.length ? (pr ? 'on pr' : 'on') : due ? (k < tk ? 'miss' : 'due') : 'none',
            shortDate(k) +
              ': ' +
              (on.length
                ? on.map(s => s.n + (s.prs ? ', ' + s.prs + ' record' + (s.prs === 1 ? '' : 's') : '')).join(', ')
                : due
                  ? k < tk
                    ? 'planned, nothing logged'
                    : 'planned'
                  : 'no session'),
          );
        })
        .join(''),
      n + ' session' + (n === 1 ? '' : 's'),
    );
  }
  // weigh-ins
  if (!D.shares('weight')) row('prog', 'Weight', '', '', true);
  else {
    const ws = D.wts.filter(w => w.d >= days[0]);
    row(
      'prog',
      'Weight',
      days
        .map(k => {
          const w = ws.find(x => x.d === k);
          return cell(w ? 'on' : 'none', shortDate(k) + ': ' + (w ? w.kg + ' kg' : 'no weigh-in'));
        })
        .join(''),
      ws.length
        ? ws[ws.length - 1].kg + ' kg' + (ws.length > 1 ? ', ' + ws.length + ' weigh-ins' : '')
        : 'No weigh-ins',
    );
  }
  // sleep and steps, where a watch or phone sends them
  if (D.diary || D.me) {
    if (!D.shares('recovery')) row('well', 'Sleep and steps', '', '', true);
    else {
      const sl = days.map(k => ((D.hist[k] || {}).sl > 0 ? D.hist[k].sl : null)),
        stp = days.map(k => ((D.hist[k] || {}).st > 0 ? D.hist[k].st : null)),
        goal = (D.rec.steps || {}).goal || 0,
        a = avg(sl.filter(v => v != null)),
        b = avg(stp.filter(v => v != null));
      if (a != null)
        row(
          'well',
          'Sleep',
          days
            .map((k, i) =>
              cell(
                sl[i] == null ? 'none' : sl[i] < 6 ? 'gold' : sl[i] >= 7 ? 'good' : 'ice',
                shortDate(k) + ': ' + (sl[i] ? sleepTxt(sl[i]) : 'nothing recorded'),
              ),
            )
            .join(''),
          sleepTxt(a) + ' a night',
        );
      if (b != null)
        row(
          'well',
          'Steps',
          days
            .map((k, i) =>
              cell(
                stp[i] == null
                  ? 'none'
                  : !goal
                    ? 'mid'
                    : stp[i] >= goal
                      ? 'good'
                      : stp[i] >= goal * 0.7
                        ? 'ice'
                        : 'gold',
                shortDate(k) + ': ' + (stp[i] ? fmt(stp[i]) + ' steps' : 'nothing recorded'),
              ),
            )
            .join(''),
          fmt(Math.round(b / 50) * 50) + ' a day',
        );
    }
  }
  if (!rows.length) return '';
  return `<section class="card wide stack" id="chFort"><div class="between"><h2>${D.me ? 'Your ' + span : 'The ' + span + ', day by day'}</h2>${D.me ? ovSeg() : c.kind === 'sample' ? '<span class="pill">Sample</span>' : `<span class="muted small">${shortDate(days[0])} to today</span>`}</div>
    <div class="fn" style="--fn-n:${N}"><div class="fn-r fn-hd"><span class="fn-l"></span><span class="fn-s"></span><div class="fn-d">${days.map(k => `<span class="${k === tk ? 'now' : ''} ${wdOf(k) >= 5 ? 'we' : ''}"><small>${WD[wdOf(k)].slice(0, 1)}</small><b class="tn">${N > 14 && wdOf(k) && k !== tk ? '' : pdate(k).getDate()}</b></span>`).join('')}</div></div>${rows.join('')}</div>
    <div class="row tiny muted fn-k"><span><i class="fn-c good"></i>${tg ? 'Within 10% of ' + fmt(tg) + ' kcal' : 'On target'}</span><span><i class="fn-c ice"></i>Under</span><span><i class="fn-c gold"></i>Over, or short on sleep</span><span><i class="fn-c on"></i>Done</span><span><i class="fn-c on pr"></i>A record</span><span><i class="fn-c miss"></i>Planned, not logged</span></div>
    <p class="tiny muted">${D.me ? 'Worked out on your device from your own diary.' : D.live ? 'Drawn from what ' + esc(D.first) + ' shares. Food is each day against the target ' + who + ' have today.' : 'From your record of ' + esc(D.first) + '.'}${D.me ? '' : ' A day with food opens its diary.'}</p></section>`;
}
A.fnNone = () => {};

/* ---------- everything set for this client, in one card ---------- */
function chPlan(c, D) {
  const st = c.st || {},
    rec = D.rec,
    linked = cgLinked(c),
    sample = c.kind === 'sample',
    tg = sample ? D.t : rec.t,
    ck = ckStatus(c),
    hb = guided() && (linked || sample) ? hbFor(c).set.filter(h => !isOver(h, today())) : [],
    ph = cdPhase(c),
    call = (rec.calls || []).filter(e => e.d >= today()).sort((a, b) => (a.d < b.d ? -1 : 1))[0],
    wk = chWeeksWith(c),
    none = w => `<span class="muted">${w}</span>`,
    row = (label, val, act, cta) =>
      `<button class="pl-r" ${act}><span class="pl-l">${label}</span><span class="pl-v">${val}</span><span class="pl-go">${cta ? `<span class="link">${cta}</span>` : ic('chev-r')}</span></button>`;
  if (linked && LIB.items === null) libLoad();
  const mp = linked ? mpOfClient(c) : sample ? mpSamplePlan(c) : null,
    runs = linked || sample ? pkgRunsOf(c) : [],
    out = [];
  out.push(
    row(
      'Targets',
      tg && tg.k ? `<b>${fmt(tg.k)} kcal</b>${tg.p ? ' · ' + tg.p + ' g protein' : ''}` : none('Not set'),
      'data-act="coTargets"',
      tg && tg.k ? '' : 'Set',
    ),
  );
  out.push(
    row(
      'Programme',
      st.progN
        ? `<b>${esc(st.progN)}</b>${st.progWk ? ' · week ' + st.progWk + (st.progWeeks ? ' of ' + st.progWeeks : '') : ''}`
        : D.rec.progOn > today()
          ? `<b>${esc((S.progs[D.rec.progId] || TEMPLATES.find(t => t.id === D.rec.progId) || { n: 'A programme' }).n)}</b> · starts ${esc(midDate(D.rec.progOn))}`
          : none(D.shares('training') ? 'None' : 'Training is not shared'),
      st.progN || D.rec.progOn > today() ? 'data-act="ccTab" data-t="train"' : 'data-act="pgmOpen"',
      st.progN || D.rec.progOn > today() ? '' : 'Choose',
    ),
  );
  if (guided()) out.push(...racePlanRow(c, row)); // the race they are training for (08vw-racedesk.js)
  if (st.rehabN) out.push(row('Rehab', `<b>${esc(st.rehabN)}</b>`, 'data-act="ccTab" data-t="train"'));
  if (linked || sample)
    out.push(
      row(
        'Meal plan',
        mp && (mp.it || mp.title) ? `<b>${esc((mp.it || mp).title)}</b>` : none('None'),
        mp || !linked ? 'data-act="ccTab" data-t="food"' : `data-act="mpStartFor" data-c="${esc(c.id)}"`,
        mp || !linked ? '' : 'Assign',
      ),
    );
  if (ck)
    out.push(
      row(
        'Check-in',
        ck.k === 'none' || ck.k === 'off'
          ? none(ck.label)
          : `<b>${esc(ck.label)}</b>${ck.sub ? ' · ' + esc(ck.sub) : ''}`,
        'data-act="ccTab" data-t="ck"',
        ck.k === 'none' ? 'Set' : '',
      ),
    );
  if (guided() && (linked || sample))
    out.push(
      row(
        'Habits',
        hb.length
          ? `<b>${hb.length}</b> · ${esc(
              hb
                .slice(0, 2)
                .map(h => h.n)
                .join(', '),
            )}${hb.length > 2 ? ' and ' + (hb.length - 2) + ' more' : ''}`
          : none('None'),
        cvTabs(c).some(t => t[0] === 'habits') ? 'data-act="ccTab" data-t="habits"' : 'data-act="coHabits"',
        hb.length ? '' : 'Add',
      ),
    );
  // an Ember challenge they chose to tell their coach about (08vm-challenges.js): a row only when there is one
  if (guided()) out.push(...echPlanRows(c, row));
  // steps, water, movement, sleep and food as to-dos that tick themselves (08wj-targets.js)
  if (guided() && tgCan(c)) {
    const tg = tgSays(c);
    out.push(
      row(
        'Daily targets',
        tg ? `<b>${esc(tg.replace(/^./, x => x.toUpperCase()))}</b>` : none('Not set'),
        'data-act="tgOpen" data-who="c"',
        tg ? '' : 'Set',
      ),
    );
  }
  // weigh-ins and progress photos on a schedule (08vr-schedule.js)
  if (guided() && wpCan(c)) {
    const wp = wpSays(c);
    out.push(
      row(
        'Weigh-ins and photos',
        wp ? `<b>${esc(wp.replace(/^./, x => x.toUpperCase()))}</b>` : none('Not set'),
        'data-act="wpOpen"',
        wp ? '' : 'Set',
      ),
    );
  }
  if (runs.length)
    out.push(
      row(
        runs.length === 1 ? 'Phase' : 'Phases',
        `<b>${esc(runs[0].title || 'A phase')}</b>${runs.length > 1 ? ' and ' + (runs.length - 1) + ' more' : ''}${runs[0].paused ? ' · paused' : ''}`,
        cvTabs(c).some(t => t[0] === 'files') ? 'data-act="ccTab" data-t="files"' : 'data-act="fnNone"',
      ),
    );
  if (ph) out.push(row('Phase', `<b>${esc(ph.n)}</b> · to ${wkDate(ph.to)}`, 'data-act="ccTab" data-t="prog"'));
  if ((rec.steps || {}).goal)
    out.push(row('Steps', `<b>${fmt(rec.steps.goal)}</b> a day`, 'data-act="ccTab" data-t="train"'));
  if (linked)
    out.push(
      row(
        'Next call',
        call
          ? `<b>${shortDate(call.d)}${call.tm ? ' at ' + call.tm : ''}</b> · ${esc(call.t || 'Call')}`
          : none('None booked'),
        call ? 'data-act="ccTab" data-t="cal"' : 'data-act="coEv"',
        call ? '' : 'Offer',
      ),
    );
  const about = [
    c.goal ? 'Working towards ' + c.goal.charAt(0).toLowerCase() + c.goal.slice(1) : '',
    wk == null ? '' : wk < 1 ? 'with you since this week' : 'with you ' + wk + ' week' + (wk === 1 ? '' : 's'),
    D.live
      ? 'shares ' + (cgList(['food', 'training', 'weight', 'recovery'].filter(a => D.shares(a))) || 'nothing yet')
      : '',
  ].filter(Boolean);
  return `<section class="card stack" id="chPlan"><div class="between"><h2>${esc(D.first)}'s plan</h2>${kindPill(c)}</div><div class="pl">${out.join('')}</div>${about.length ? `<p class="tiny muted">${esc(about.join(', ').replace(/^./, x => x.toUpperCase()))}.</p>` : ''}</section>`;
}

/* ---------- wins worth a word ---------- */
/* the same wins the desk shows (coWins, 08r-desk.js), all of this client's rather than the best of each client;
   one put aside here is put aside there too */
function chWinsFor(c) {
  const out = [],
    st = c.st || {},
    first = c.name.split(' ')[0],
    wk = ckWeek(),
    D = cvData(c),
    add = (k, what, say, tab) => {
      const id = 'win:' + c.id + ':' + k;
      if (!queueHidden(id)) out.push({ id, what, say, tab });
    };
  const prs = D.shares('training') ? D.sess.filter(s => s.prs && (daysAgo(s.d) || 0) <= 7).slice(0, 2) : [];
  for (const s of prs)
    add(
      'pr:' + s.d,
      s.n + ': ' + s.prs + ' record' + (s.prs === 1 ? '' : 's') + ', ' + inDate(s.d),
      `Saw the record${s.prs === 1 ? '' : 's'} in ${s.n}, ${first}. That is real progress.`,
      'train',
    );
  if (!prs.length) {
    const pr = (c.ev || []).find(e => e.k === 'trophy' && (daysAgo(e.d) || 0) <= 3);
    if (pr)
      add(
        'pr:' + pr.d,
        pr.s.replace(/^Finished /, ''),
        `Saw the record${/2|3|4/.test(pr.s) ? 's' : ''} in your session, ${first}. That is real progress.`,
        'train',
      );
  }
  for (const { x, h } of cgLinked(c) ? hbWins(c) : [])
    add(
      'hb:' + h.id + ':' + x.r,
      h.n + ': ' + runWords(x.r).toLowerCase(),
      `${runWords(x.r)} on ${h.n.charAt(0).toLowerCase() + h.n.slice(1)}, ${first}. That is how habits stick.`,
      'habits',
    );
  if (STREAK_MARKS.includes(st.streak))
    add(
      'st:' + st.streak,
      st.streak + '-day streak',
      `${st.streak} days in a row, ${first}. That consistency is what gets results.`,
      '',
    );
  if (st.plan7 >= 3 && st.sess7 >= st.plan7)
    add(
      'ss:' + wk,
      'Every planned session done this week',
      `Every session done this week, ${first}. Well done.`,
      'train',
    );
  if (st.logged7 === 7)
    add(
      'fd:' + wk,
      'Food logged every day this week',
      `Seven days out of seven logged, ${first}. That makes my job easy.`,
      'food',
    );
  const w = D.shares('weight') ? D.wts[D.wts.length - 1] : null;
  if (w && w.d >= addDays(today(), -1))
    add(
      'wt:' + w.d,
      'Weighed in ' + inDate(w.d) + ': ' + w.kg + ' kg',
      `Saw your weigh-in, ${first}. Thanks for keeping it going.`,
      'prog',
    );
  return out.slice(0, 4);
}
/* a win may be offered as a result for the coach's page (Clients C2, behind FEATURES.winAsk): only for a client
   with an account, never a sample or the coach themselves, and it opens the results ask as it is */
const chWinAskable = c =>
  FEATURES.winAsk === true && guided() && c && c.kind === 'live' && !!c.link && !c.self && !c.sample;
function chWins(c) {
  const wins = chWinsFor(c);
  if (!wins.length) return '';
  const ask = chWinAskable(c);
  return `<section class="card stack" id="chWins"><div class="between"><h2>Wins</h2><span class="muted small">Worth a word</span></div><div>${wins
    .map(
      w =>
        `<div class="ov-n"><span class="av sm">${ic('trophy')}</span><span class="grow small" style="min-width:0">${esc(w.what)}</span><button class="btn sm ghost" data-act="chCheer" data-id="${esc(w.id)}" data-say="${esc(w.say)}">Say well done</button>${ask ? `<button class="btn sm ghost" data-act="chWinShare" data-link="${esc(c.link)}" data-what="${esc(w.what)}">Ask to share this</button>` : ''}<button class="icon-btn" data-act="chWinOff" data-id="${esc(w.id)}" aria-label="Put this one aside">${ic('x')}</button></div>`,
    )
    .join(
      '',
    )}</div><p class="tiny muted">It opens the conversation with a line written for you to change. Nothing is sent until you send it.</p></section>`;
}
A.chCheer = ({ id, say }) => {
  queueHide(id, 14);
  chatWith(CC, say);
  renderClient();
};
A.chWinShare = ({ link, what }) => {
  if (FEATURES.winAsk !== true) return;
  A.wpResOpen({ link, what });
};
A.chWinOff = ({ id }) => {
  queueHide(id, 14);
  renderClient();
};

/* ---------- a note without leaving the page ---------- */
function chNotes(c, D) {
  const notes = (c.notes || []).slice(0, 3),
    more = (c.notes || []).length - notes.length;
  return `<section class="card stack" id="chNotes" data-tour="client.notes"><div class="between"><h2>Your notes</h2><button class="link" data-act="ccTab" data-t="notes">${more > 0 ? 'All ' + (c.notes || []).length : 'Open notes'}</button></div>
    <div class="row ch-note"><input class="inp" id="chNote" maxlength="600" placeholder="A note about ${esc(D.first)}, only you see it" autocomplete="off" aria-label="A private note about ${esc(c.name)}"><button class="btn sm" data-act="chNoteSave">Save</button></div>
    ${notes.length ? `<div>${notes.map((m, i) => `<div class="ch-nt"><span class="small" style="white-space:pre-wrap">${esc(m.t)}</span><span class="tiny muted">${niceDate(m.d)} · <button class="link" data-act="${D.rec.pin === m.t ? 'cvUnpin' : 'cvPin'}" data-i="${i}">${D.rec.pin === m.t ? 'Unpin' : 'Pin'}</button></span></div>`).join('')}</div>` : `<p class="tiny muted">What you want to remember before the next call. ${coDesk() ? 'Press N from anywhere on this page.' : ''}</p>`}</section>`;
}
A.chNoteSave = () => {
  const el = $('#chNote'),
    t = ((el && el.value) || '').trim(),
    c = getClient(CC);
  if (!t) return toast('Write something first.');
  if (!c || c.kind === 'me') return;
  const r = recOf(c.id);
  r.notes = [{ d: today(), t: t.slice(0, 600) }].concat(r.notes || []).slice(0, 20);
  saveCO();
  renderClient();
  toast('Note saved');
};

/* ---------- keys on a client's page, on a computer: 1 to 9 for the sections, N for a note ---------- */
document.addEventListener(
  'keydown',
  e => {
    if (SW.pop && !SW.pop.isConnected) swClose();
    if (SW.pop) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        swClose();
        const b = $('#ccSw');
        if (b) b.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        SW.i += e.key === 'ArrowDown' ? 1 : -1;
        $('#swList').innerHTML = swListHtml();
        const on = $('#swList .sw-r.on');
        if (on) on.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        const on = $('#swList .sw-r.on');
        if (on) {
          e.preventDefault();
          e.stopPropagation();
          swGo(on.dataset.id);
        }
      }
      return;
    }
    const t = /** @type {HTMLElement} */ (e.target),
      typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
    if (typing) {
      // Enter in the note line saves it
      if (e.key === 'Enter' && t.id === 'chNote') {
        e.preventDefault();
        A.chNoteSave();
      }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey || !$('#ccBody') || !guided() || !isCoach() || !coDesk()) return;
    if (sheets.length !== 1 || $('.menu')) return; // something is open over the page
    const c = getClient(CC);
    if (!c || c.kind === 'me') return;
    if (/^[1-9]$/.test(e.key)) {
      // 1 to 7 are the seven tabs, each opening on its first section
      const tab = cvTabs7(c)[+e.key - 1];
      if (tab) {
        e.preventDefault();
        A.ccTab({ t: tab.secs[0][0] });
      }
    } else if (e.key === 'n') {
      e.preventDefault();
      if (CT !== 'over') A.ccTab({ t: 'over' });
      const el = $('#chNote');
      if (el) {
        el.scrollIntoView({ block: 'center' });
        el.focus();
      }
    }
  },
  true,
);

/* ================= the client's side ================= */
/* their coach on Today: a face, the one thing waiting, the next call. It takes the place of the message strip. */
function coachTodayCard() {
  if (!guided() || !coached() || LENS || isCoach() || S.date !== today()) return '';
  const l = CG.coach,
    who = esc(l.coach_name || 'Your coach'),
    face = photoOk(P.coachPhoto) ? P.coachPhoto : '',
    wk = l.accepted_at ? Math.floor((Date.now() - Date.parse(l.accepted_at)) / 6048e5) : null,
    call = (CG.slots || [])
      .filter(x => x.mine && Date.parse(x.starts_at) + (x.mins || 0) * 6e4 > Date.now())
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0],
    un = myUnread(),
    last = myThread().slice(-1)[0],
    // a form that is due is a row in To do today; it is said here only while that card is folded away
    due = todoMinNow() ? formsDue()[0] : null,
    wait = [],
    line = (text, act, go) =>
      wait.push(
        `<div class="cy-w"><i class="ov-dot gold"></i><span class="grow small">${text}</span><button class="btn sm ${wait.length ? 'ghost' : 'ember'}" ${act}>${go}</button></div>`,
      );
  if (due)
    line(
      `<b>${esc(due.form.title || FORM_KINDS[due.kind])}</b> is ready for you.`,
      `data-act="cgCheckin" data-kind="${due.kind}"`,
      'Fill in',
    );
  if (un)
    line(
      `<b>${un === 1 ? 'A new message' : un + ' new messages'}</b>${last && last.f === 'c' ? ': ' + esc(last.t.slice(0, 80)) : ''}`,
      'data-act="chat"',
      'Read',
    );
  likeLines(line); // what the coach liked, each said once (08vw-like.js)
  const sub = [
    wk == null ? '' : wk < 1 ? 'Your first week together' : 'Week ' + (wk + 1) + ' together',
    call ? 'Call ' + slotWords(call) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return `<section class="card cy" id="coachToday"><button class="cy-h" data-act="coachSpace" aria-label="Your coach, ${who}. Open your Coach space">${face ? `<img class="av cy-p" src="${esc(face)}" alt="">` : `<span class="av">${esc(initials(l.coach_name || 'Coach'))}</span>`}<span class="grow" style="min-width:0"><small class="muted">Your coach</small><b class="ell">${who}</b>${sub ? `<small class="muted ell">${esc(sub)}</small>` : ''}</span>${ic('chev-r')}</button>${wait.join('')}${
    wait.length
      ? ''
      : `<div class="cy-w"><span class="grow small muted ell">${last ? esc((last.f === 'u' ? 'You: ' : '') + last.t.slice(0, 90)) : 'Ask anything about your plan.'}</span><button class="btn sm ghost" data-act="chat">${ic('chat')} Message</button></div>`
  }${
    // where they are on the coach's roadmap: one row, opening the whole page (08vr-roadmap.js)
    myRoadmap()
      ? `<div class="cy-w" id="rmRow">${ic('flag')}<span class="grow small ell"><b>Your roadmap</b> · ${rmMyLine()}</span><button class="btn sm ghost" data-act="rmMine" data-tour="me.roadmap">Open</button></div>`
      : ''
  }</section>`;
}
/* "Your plan": what the coach has set, in one list at the top of the Coach space */
function myPlanCard() {
  if (!guided() || !coached()) return '';
  const co = P.co || {},
    who = esc(CG.coach.coach_name || 'your coach'),
    p = activeProg(),
    mp = mpCur(today()),
    f = P.ckForm,
    hb = ((co.habits || {}).list || []).length,
    call = (CG.slots || [])
      .filter(x => x.mine && Date.parse(x.starts_at) + (x.mins || 0) * 6e4 > Date.now())
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0],
    due = formsDue().find(d => d.kind === 'checkin'),
    row = (label, val, act) =>
      act
        ? `<button class="pl-r" ${act}><span class="pl-l">${label}</span><span class="pl-v">${val}</span><span class="pl-go">${ic('chev-r')}</span></button>`
        : `<div class="pl-r"><span class="pl-l">${label}</span><span class="pl-v">${val}</span></div>`,
    out = [];
  out.push(
    row(
      'Targets',
      `<b>${fmt(P.t.k)} kcal</b>${P.t.p ? ' · ' + P.t.p + ' g protein' : ''}${P.offer && P.offer.t ? ' · <span class="pill gold">New ones to look at</span>' : ''}`,
      'data-act="myPlanGo" data-to="targets"',
    ),
  );
  if (typeof myTermRow === 'function') {
    const tr = myTermRow(row);
    if (tr) out.push(tr);
  }
  if (p)
    out.push(
      row(
        'Programme',
        `<b>${esc(p.n)}</b> · next: ${esc(p.days[P.prog.at % p.days.length].n)}`,
        'data-act="myPlanGo" data-to="train"',
      ),
    );
  if (mp) out.push(row('Meal plan', `<b>${esc(mp.title)}</b>`, `data-act="mpOpen" data-id="${esc(mp.id)}"`));
  if (f && f.qs && f.qs.length)
    out.push(
      row(
        'Check-in',
        due ? '<b>Ready to fill in</b>' : `<b>${esc(ckOftenWords(f).replace(/ at 00:00$/, ''))}</b>`,
        due ? 'data-act="cgCheckin" data-kind="checkin"' : '',
      ),
    );
  // the coach's daily check-in: ready, or done today with its run of days
  const dy = (P.co || {}).daily;
  if (dy && dy.form && dy.form.qs && dy.form.qs.length) {
    const run = dailyRun();
    out.push(
      row(
        esc(dy.form.title || 'Daily check-in'),
        dailyDue()
          ? '<b>Ready to fill in</b>'
          : `<b>${esc(ckOftenWords(dy))}</b>${run > 1 ? ' · ' + run + ' days in a row' : ''}`,
        dailyDue() ? 'data-act="cgCheckin" data-kind="daily"' : '',
      ),
    );
  }
  // a reply already read can be read again: every reply to a check-in or consultation, newest first
  if ((CG.cks || []).some(k => k.feedback))
    out.push(row('Replies', '<b>To your check-ins</b> · read them again', 'data-act="myReplies"'));
  if (hb) out.push(row('Habits', `<b>${hb}</b> on To do today`, 'data-act="myPlanGo" data-to="today"'));
  if ((co.steps || {}).goal) out.push(row('Steps', `<b>${fmt(co.steps.goal)}</b> a day`, 'data-act="stepsToday"'));
  if (call) out.push(row('Next call', `<b>${slotWords(call)}</b>`, 'data-act="myPlanGo" data-to="call"'));
  return `<div class="grp">Your plan</div><section class="card" id="myPlan" data-tour="coach.plan"><div class="pl">${out.join('')}</div></section><p class="tiny muted">What ${who} has set for you, in one place. Your diary stays your own: a new programme arrives as an offer you accept, and a change to your calorie, protein or steps target applies straight away unless you ask to be asked first.</p>`;
}
A.myReplies = async () => {
  if (!hasCoach()) return;
  let list = CG.cks || [];
  try {
    list = await (await cgApi()).checkins(CG.coach.id, 12);
  } catch (e) {
    // offline: the last few the app already holds
  }
  list = list.filter(k => k.feedback);
  openSheet(
    `${sh('Replies from ' + CG.coach.coach_name)}<div class="sheet-b" id="myReplies">${
      list
        .map(
          k =>
            `<section class="card stack"><div class="tiny muted">${k.kind === 'consult' ? 'Your consultation' : 'Your check-in'}${k.feedback_at ? ', answered ' + niceDate(dkey(new Date(k.feedback_at))).toLowerCase() : ''}</div>${fbCard(k.feedback, k.answers, k.id)}${guided() ? `<button class="btn sm ghost" data-act="ckFb" data-id="${esc(k.id)}" style="align-self:flex-start">Open feedback</button>` : ''}</section>`,
        )
        .join('') || '<p class="muted">No replies yet.</p>'
    }</div>`,
    true,
  );
};
const WD_LONG = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
A.myPlanGo = ({ to }) => {
  while (sheets.length) closeSheet();
  if (to === 'targets') return A.openTargets();
  if (to === 'call') {
    A.tab({ tab: 'hub' });
    const el = $('#cgSlots');
    if (el) el.scrollIntoView({ block: 'center' });
    return;
  }
  A.tab({ tab: to });
};
