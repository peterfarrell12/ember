/* ================= a client's page: a programme in one sheet, and weigh-ins and photos on a schedule =================
   Plan 7 of the coach walkthrough of 7 December 2026, approved by the owner as recommended.

   A programme: Set up, Programme (and Give one or Change on the Training section) open one sheet with the three
   ways a coach makes one for a client: with Ember AI, built by days and body parts, or from their Library, with
   a preview of each. Every way ends in the same Assign, with a first day. For a client with their own account the
   programme is still an offer, as always: it reaches them on that day and nothing changes until they accept.

   Weigh-ins and photos: which days to weigh in (every day, set days, or so many times a week) and how often to
   take progress photos (every one, two or four weeks). Each is a habit from the coach that ticks itself (auto
   'weigh' from a logged weight, auto 'photo' from a progress photo saved), so it has a run, uses the streak
   freezes, shows on the Habits page, and three missed in a row put it in the coach's To do as any slipping habit
   does. Only that a photo was taken counts: the photo stays private unless the client shares it.

   Nothing new is stored: the programme goes through assignItem, the habits through the client's habits list. */

/* ---------- the first day of a programme ---------- */
let PGM = null; // { cid, q, open, start }
/* the day a programme given to this client starts, chosen in the sheet; '' for today */
function pgmStart(cid) {
  return PGM && PGM.cid === cid && PGM.start > today() ? PGM.start : '';
}
const nextMonday = () => addDays(weekStart(today()), 7);
function pgmStartHtml() {
  const s = PGM.start || today(),
    mon = nextMonday();
  return `<div class="f pgm-start"><span>Starts</span><div class="row" style="gap:8px;flex-wrap:wrap">${segHtml(
    'pgmStart',
    [
      [today(), 'Today'],
      [mon, 'Next Monday'],
      ['pick', 'Another day'],
    ],
    s === today() || s === mon ? s : 'pick',
  )}<input class="inp" type="date" id="pgmDate" min="${today()}" value="${s}" aria-label="The first day" style="width:auto;${s === today() || s === mon ? 'display:none' : ''}"></div></div>`;
}

/* ---------- the programme sheet ---------- */
/* the first day offered: today, or next Monday for someone still in the last week of the one they are on */
const pgmFirst = c =>
  ((st, wk) => (st.progN && wk && st.progWk === wk ? nextMonday() : today()))(c.st || {}, (c.st || {}).progWeeks);
/* straight to it for one client, from Needs you: their Training behind, the programmes in front */
A.pgmFor = ({ id }) => {
  A.coClientAt({ id, t: 'train' });
  A.pgmOpen();
};
A.pgmOpen = () => {
  const c = getClient(CC);
  if (!c) return;
  PGM = { cid: c.id, q: '', open: '', start: PGM && PGM.cid === c.id && PGM.start ? PGM.start : pgmFirst(c) };
  const first = esc(c.name.split(' ')[0]),
    st = c.st || {},
    way = (act, icon, title, sub) =>
      `<button class="res pgm-way" data-act="${act}"><span class="pgm-wi">${ic(icon)}</span><span class="grow"><span class="n">${title}</span><span class="s">${sub}</span></span>${ic('chev-r')}</button>`;
  openSheet(
    `${sh('A programme for ' + c.name)}<div class="sheet-b" id="pgmBody">
    ${st.progN ? `<p class="small muted">${first} is on ${esc(st.progN)} now. A new one takes its place${c.kind === 'live' ? ' once they accept it' : ''}; their past sessions stay.</p>` : ''}
    ${pgmStartHtml()}
    <div class="list pgm-ways">${ptOn() ? way('pgmAi', 'spark', 'Build with Ember AI', `Starts from your training note on ${first}. Only your words go to Ember AI.`) : ''}${way('pgmQuick', 'bolt', 'Quick build', 'Choose the days and the body parts for each, built at once from the exercise library.')}</div>
    <div class="between" style="margin-top:4px"><h3 class="small" style="margin:0">From your Library</h3><button class="link" data-act="pgmLib">Open the Library</button></div>
    <input class="inp" id="pgmQ" type="search" placeholder="Search your programmes and Ember's starters" data-on="pgmFind" aria-label="Search programmes" autocomplete="off">
    <div class="list" id="pgmList"></div></div>`,
    true,
  );
  SEG.pgmStart = v => {
    const box = $('#pgmDate');
    if (v === 'pick') {
      box.style.display = '';
      box.focus();
      PGM.start = box.value || today();
    } else {
      box.style.display = 'none';
      box.value = v;
      PGM.start = v;
    }
  };
  $('#pgmDate').addEventListener('change', e => {
    const v = /** @type {HTMLInputElement} */ (e.target).value;
    PGM.start = v && v >= today() ? v : today();
  });
  pgmDraw();
};
/* the coach's own programmes first, then Ember's starters; each opens to show its days */
function pgmRows() {
  const q = PGM.q.trim().toLowerCase(),
    mine = Object.values(S.progs || {}).map(p => ({ id: p.id, p, tag: 'Yours' })),
    starters = TEMPLATES.map(t => ({ id: t.id, p: t, tag: t.tag || "Ember's starter" }));
  return mine
    .concat(starters)
    .filter(
      r =>
        !q ||
        [r.p.n, r.p.about || '', r.tag, ...(r.p.days || []).map(d => d.n + ' ' + (d.focus || ''))]
          .join(' ')
          .toLowerCase()
          .includes(q),
    );
}
function pgmPreview(p) {
  return `<div class="pgm-pv stack" id="pgmPv">${p.about ? `<p class="small muted">${esc(p.about)}</p>` : ''}${(
    p.days || []
  )
    .map(
      d =>
        `<div class="pgm-day"><b class="small">${esc(d.n)}${d.focus ? ` <span class="muted">· ${esc(d.focus)}</span>` : ''}</b><span class="tiny muted">${(d.items || []).map(it => esc(exn(it))).join(' · ') || 'Rest'}</span></div>`,
    )
    .join(
      '',
    )}<button class="btn ember" data-act="pgmGive" data-id="${esc(p.id)}">${ic('check')} Assign${PGM.start > today() ? ', from ' + esc(midDate(PGM.start)) : ''}</button></div>`;
}
function pgmDraw() {
  const box = $('#pgmList');
  if (!box) return;
  const rows = pgmRows();
  box.innerHTML = rows.length
    ? rows
        .map(
          r =>
            `<button class="res" data-act="pgmPeek" data-id="${esc(r.id)}" aria-expanded="${PGM.open === r.id}"><span class="n">${esc(r.p.n)}</span><span class="k"><span class="pill">${esc(r.tag)}</span></span><span class="s">${lbPl((r.p.days || []).length, 'day')} a week${r.p.weeks ? ' · ' + r.p.weeks + ' weeks' : ''}</span></button>${PGM.open === r.id ? pgmPreview(r.p) : ''}`,
        )
        .join('')
    : `<p class="empty">Nothing matches. Build one above instead.</p>`;
}
I.pgmFind = el => {
  PGM.q = el.value;
  pgmDraw();
};
A.pgmPeek = ({ id }) => {
  PGM.open = PGM.open === id ? '' : id;
  pgmDraw();
};
A.pgmGive = async ({ id }) => {
  const c = getClient(PGM.cid);
  if (!c) return;
  closeSheet();
  await assignItem(c.id, 'prog', id);
  renderClient();
  render();
};
A.pgmAi = () => {
  closeSheet();
  A.ptClient();
};
A.pgmQuick = () => {
  closeSheet();
  A.pbClient();
};
A.pgmLib = () => {
  closeAll();
  A.lbShelf({ s: 'progs' });
};

/* ---------- weigh-ins and photos on a schedule ---------- */
const WP_W = { n: 'Weigh in', why: 'Ticks itself when you log a weight.' },
  WP_P = {
    n: 'Take progress photos',
    why: 'Ticks itself when you add a progress photo. Your photos stay private unless you share one.',
  };
let WP = null;
const wpHabits = c => ((CO.clients[c.id] || {}).habits || []).map(cleanHabit).filter(Boolean);
/* what is set now: the weigh-in and photo habits among the client's habits from the coach */
function wpNow(c) {
  const hs = wpHabits(c).filter(h => !isOver(h, today())),
    w = hs.find(h => h.auto === 'weigh'),
    p = hs.find(h => h.auto === 'photo');
  return {
    w: !w ? 'off' : w.k === 'wk' ? 'wk' : (w.days || []).length ? 'days' : 'day',
    days: w && w.k !== 'wk' && (w.days || []).length ? w.days.slice() : [0, 3, 6],
    x: w && w.k === 'wk' ? w.x : 3,
    p: !p ? 0 : p.ev || 1,
    wid: w ? w.id : '',
    pid: p ? p.id : '',
    wfrom: w ? w.from : '',
    pfrom: p ? p.from : '',
  };
}
/* a line for the client's page: how weigh-ins and photos are set, or '' */
function wpSays(c) {
  if (!wpCan(c)) return '';
  const n = wpNow(c),
    w =
      n.w === 'off'
        ? ''
        : n.w === 'day'
          ? 'weigh-ins every day'
          : n.w === 'wk'
            ? 'weigh-ins ' + n.x + (n.x === 1 ? ' time' : ' times') + ' a week'
            : 'weigh-ins on ' + daysLabel(n.days),
    p = !n.p ? '' : n.p === 1 ? 'photos every week' : 'photos every ' + n.p + ' weeks';
  return [w, p].filter(Boolean).join(', ');
}
/* for a client with an account, and for a sample client, where it is kept on the device and sent to nobody */
const wpCan = c => !!c && (cgLinked(c) || c.kind === 'sample');
A.wpOpen = () => {
  const c = getClient(CC);
  if (!wpCan(c)) return;
  WP = { cid: c.id, ...wpNow(c) };
  openSheet(
    `${sh('Weigh-ins and photos for ' + c.name)}<div class="sheet-b" id="wpBody"></div><div class="sheet-f"><button class="btn" data-act="wpSave">Save and send</button></div>`,
    true,
  );
  SEG.wpW = v => {
    WP.w = v;
    wpDraw();
  };
  SEG.wpX = v => {
    WP.x = +v;
    wpDraw();
  };
  SEG.wpP = v => {
    WP.p = +v;
    wpDraw();
  };
  wpDraw();
};
function wpDraw() {
  const b = $('#wpBody'),
    c = getClient(WP.cid);
  if (!b || !c) return;
  const first = esc(c.name.split(' ')[0]);
  b.innerHTML = `<section class="stack" id="wpWeigh" style="gap:8px"><h3 class="small" style="margin:0">${ic('scale')} Weigh-ins</h3>
    ${segHtml(
      'wpW',
      [
        ['off', 'Off'],
        ['day', 'Every day'],
        ['days', 'Set days'],
        ['wk', 'Times a week'],
      ],
      WP.w,
    )}
    ${WP.w === 'days' ? `<div class="chips" id="wpD">${DAY_SHORT.map((x, i) => `<button type="button" class="chip-b" data-act="wpDay" data-i="${i}" aria-pressed="${WP.days.includes(i)}">${x}</button>`).join('')}</div>` : ''}
    ${
      WP.w === 'wk'
        ? `<div class="f">How many times${segHtml(
            'wpX',
            [1, 2, 3, 4, 5].map(n => [n, n]),
            WP.x,
          )}</div><p class="tiny muted">On whichever days suit them.</p>`
        : ''
    }
    </section>
    <section class="stack" id="wpPhoto" style="gap:8px"><h3 class="small" style="margin:0">${ic('camera')} Progress photos</h3>
    ${segHtml(
      'wpP',
      [
        [0, 'Off'],
        [1, 'Every week'],
        [2, 'Every 2 weeks'],
        [4, 'Every 4 weeks'],
      ],
      WP.p,
    )}
    ${WP.p ? `<p class="tiny muted">${ic('lock')} Their photos stay private to them. You see that one was taken; you see the photo only if they choose to share it.</p>` : ''}</section>
    <p class="small muted" id="wpSays">${esc(wpSaysNew(first))}</p>
    <p class="tiny muted">Each is a habit from you that ticks itself when ${first} logs a weight or adds a photo, so it builds a run and shows on your Habits page. If ${first} misses three in a row, it shows under Needs you.</p>`;
}
function wpSaysNew(first) {
  const w =
      WP.w === 'off'
        ? ''
        : WP.w === 'day'
          ? 'weigh in every day'
          : WP.w === 'wk'
            ? 'weigh in ' + WP.x + (WP.x === 1 ? ' time' : ' times') + ' a week'
            : WP.days.length
              ? 'weigh in on ' + daysLabel(WP.days)
              : '',
    p = !WP.p ? '' : WP.p === 1 ? 'take progress photos once a week' : 'take progress photos every ' + WP.p + ' weeks';
  const both = [w, p].filter(Boolean);
  return both.length
    ? first + ' is asked to ' + both.join(' and ') + ', starting today.'
    : 'Nothing is asked. Saving takes any weigh-ins or photos you set before off their To do today.';
}
A.wpDay = ({ i }, el) => {
  const n = +i;
  WP.days = WP.days.includes(n) ? WP.days.filter(x => x !== n) : WP.days.concat(n).sort();
  el.setAttribute('aria-pressed', String(WP.days.includes(n)));
  const s = $('#wpSays'),
    c = getClient(WP.cid);
  if (s && c) s.textContent = wpSaysNew(esc(c.name.split(' ')[0]));
};
/** the two habits as the sheet says, keeping the id of one already set so its run carries on */
function wpBuild() {
  const t = today(),
    out = [];
  if (WP.w !== 'off') {
    const days = WP.w === 'days' ? WP.days : [];
    out.push(
      cleanHabit({
        id: WP.wid || 'hw' + hashStr(WP.cid + ':weigh:' + Date.now()),
        ...WP_W,
        days,
        from: (WP.wid && WP.wfrom) || t,
        auto: 'weigh',
        ...(WP.w === 'wk' ? { k: 'wk', x: WP.x } : {}),
      }),
    );
  }
  if (WP.p)
    out.push(
      cleanHabit({
        id: WP.pid || 'hp' + hashStr(WP.cid + ':photo:' + Date.now()),
        ...WP_P,
        days: [],
        from: (WP.pid && WP.pfrom) || t,
        auto: 'photo',
        k: 'wk',
        x: 1,
        ...(WP.p > 1 ? { ev: WP.p } : {}),
      }),
    );
  return out.filter(Boolean);
}
A.wpSave = async () => {
  const c = getClient(WP.cid);
  if (!c) return;
  if (WP.w === 'days' && !WP.days.length) return toast('Pick at least one day, or choose Off.');
  const t = today(),
    sched = h => h.auto === 'weigh' || h.auto === 'photo',
    // those already over stay, as do the rest of their habits
    keep = wpHabits(c).filter(h => !sched(h) || isOver(h, t)),
    // one now switched off ends yesterday, so its days stay counted for the coach; one set today just goes
    ended = wpHabits(c)
      .filter(h => sched(h) && !isOver(h, t) && (h.from || '') < t)
      .filter(h => (h.auto === 'weigh' && WP.w === 'off') || (h.auto === 'photo' && !WP.p))
      .map(h => ({ ...h, to: addDays(t, -1) })),
    list = keep.concat(ended, wpBuild()).slice(-20);
  const sample = c.kind === 'sample';
  if (!sample && !(await pushAssign(c.uid, 'habits', { list }))) return;
  recOf(c.id).habits = list;
  saveCO();
  closeSheet();
  renderClient();
  toast(
    sample
      ? 'Saved. ' + c.name.split(' ')[0] + ' is a sample client, so it is kept here and sent to nobody.'
      : wpBuild().length
        ? 'Sent. It is on their To do today.'
        : 'Switched off.',
  );
};
