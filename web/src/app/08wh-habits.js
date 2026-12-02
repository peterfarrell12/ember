/* ================= habits with days to practise them, runs of days, and the one list for today =================
   The rules (which days count, runs, what a coach is sent) are in habits.js. This file holds:
     - every habit a person has, wherever it came from: their coach (P.co.habits), a package (worked out
       from the package each time, pkgHabits, so a pause or a moved start is followed), another feature
       (P.hx, through habitPut and habitEnd) and their own (P.habits)
     - the dates each was done (P.hbd), kept as the diary changes (checkHabits, from commitDay), and the
       moments: a note for each day in a row, a celebration card at a milestone
     - To do today, the one list on Today: habits first, then what other features add (todoFrom), then
       check-ins due, supplements, daily tasks and the person's own habits
     - the form a habit is set with, for a coach setting one for a client and for a person's own
   What a coach is sent is counts and runs for each habit (perHabit), never the dates. */

const hbHeld = k => !!breakOn(k);
const hbDates = id => (P.hbd || {})[id] || [];
/** every habit the person has: the coach's and other features' first, their own last */
function allHabits() {
  const co = coached() ? ((P.co || {}).habits || {}).list || [] : [];
  return [
    ...co.map(h => cleanHabit({ ...h, src: 'coach' })),
    // a package's habits, for the run of days each is set for, with the package's name to show beside them
    ...pkgHabits(pkgMine(), today()).map(h => {
      const c = cleanHabit(h);
      return c && { ...c, pkg: String(h.pkgName || '').slice(0, 80) };
    }),
    ...(P.hx || []).map(cleanHabit),
    ...myHabits().map(h => cleanHabit({ ...h, src: 'me' })),
  ].filter(Boolean);
}
/** the habits a coach hears about: theirs and those a package added, never the person's own */
const coachHabits = () => allHabits().filter(h => h.src !== 'me');

/* ---------- one way in, for packages and anything else that gives a person a habit ---------- */
/** Add a habit, or change the one with its id. { id, n, why, days, from, to, src } as in habits.js. */
// eslint-disable-next-line no-unused-vars -- called by packages and other features
function habitPut(h) {
  P.hx = putIn(P.hx || [], { src: 'pkg', ...h });
  saveProfile();
  render();
}
/** End a habit from habitPut: it stops yesterday and its days are kept. */
// eslint-disable-next-line no-unused-vars -- called by packages and other features
function habitEnd(id) {
  P.hx = endIn(P.hx || [], id, today());
  saveProfile();
  render();
}

/* ---------- keeping the dates, and the moments ---------- */
function checkHabits(d) {
  if (d.date > today()) return;
  let coachChanged = false;
  for (const h of allHabits()) {
    if (!isDue(h, d.date)) continue;
    const on = habitDone(h, d),
      was = hbDates(h.id).includes(d.date);
    if (on === was) continue;
    P.hbd = markDone(P.hbd, h.id, d.date, on);
    if (h.src !== 'me') coachChanged = true;
    if (!on || d.date !== today()) continue;
    const run = runOf(h, hbDates(h.id), today(), hbHeld),
      seen = (P.hbc || {})[h.id] === d.date + ':' + run; // ticked, unticked and ticked again: one moment
    d.hr = d.hr || {};
    if (!d.hr[h.id]) {
      d.hr[h.id] = 1;
      grant(5, 0, d, run > 1 && !isMilestone(run) ? runWords(run).toLowerCase() : 'Habit done');
    }
    if (isMilestone(run) && !seen) {
      P.hbc = { ...(P.hbc || {}), [h.id]: d.date + ':' + run };
      celeQ.push({
        icon: 'flame',
        fill: true,
        tone: 'ember',
        title: runWords(run),
        sub:
          h.n +
          ((h.days || []).length ? ', every practise day.' : ', every day.') +
          (h.src === 'coach' && hasCoach() ? ' ' + CG.coach.coach_name + ' will see your run.' : ''),
        confetti: isBig(run),
      });
    }
  }
  if (coachChanged && coached()) {
    clearTimeout(CG.wkLater);
    CG.wkLater = setTimeout(cgWeeksSend, 4000); // the week's counts, once the ticking has stopped
  }
}
A.hbTick = async ({ id }) => {
  const d = await loadDay(S.date),
    h = allHabits().find(x => x.id === id);
  if (!h) return;
  if (S.date > today()) return toast('This one can be ticked on the day.');
  if (h.auto && !(d.hb || {})[id])
    return toast(habitDone(h, d) ? 'Done already: this one ticks itself.' : 'This one ticks itself when you do it.');
  d.hb = { ...(d.hb || {}) };
  if (d.hb[id]) delete d.hb[id];
  else d.hb[id] = 1;
  commitDay(d);
  if (CG.recent) CG.recent[d.date] = d;
};
/* the older cards' actions lead to the same place */
A.habitTick = A.hbTick;
A.myHabitTick = A.hbTick;

/* ---------- To do today ---------- */
/* Other features add their rows here: todoFrom('calendar', date => [{ kind, title, sub, done, act, data }]).
   act is an action name; data is passed to it as data- fields. Rows are drawn in the order of registering. */
const TODO_SRC = {};
// eslint-disable-next-line no-unused-vars -- called by the calendar, packages and other features
function todoFrom(name, fn) {
  TODO_SRC[name] = fn;
}
function todoRow(r) {
  const data = Object.entries(r.data || {})
    .map(([k, v]) => ` data-${esc(k)}="${esc(String(v))}"`)
    .join('');
  return `<button class="chk todo-r" data-act="${esc(r.act || '')}"${data} aria-pressed="${r.done ? 'true' : 'false'}"><span class="tb">${r.done && r.self ? ic('check') : ''}</span><span class="grow">${esc(r.title)}${r.sub ? `<small class="muted">${esc(r.sub)}</small>` : ''}</span>${r.go ? ic('chev-r') : ''}</button>`;
}
function habitRows(hs, d, k) {
  return hs
    .filter(h => isDue(h, k))
    .map(h => {
      const done = habitDone(h, d),
        run = runOf(h, hbDates(h.id), k, hbHeld),
        sub = [
          h.pkg,
          h.why,
          h.auto ? 'Ticks itself' : '',
          run > 1 ? runWords(run) : '',
          (h.days || []).length ? daysLabel(h.days) : '',
          h.to ? 'until ' + midDate(h.to) : '',
        ].filter(Boolean);
      return {
        kind: 'habit',
        title: h.n,
        sub: sub.join(' · '),
        done,
        self: done && h.auto && !(d.hb || {})[h.id],
        act: 'hbTick',
        data: { id: h.id },
      };
    });
}
function todoRows(k) {
  const d = S.days[k] || newDay(k),
    isT = k === today(),
    hs = allHabits(),
    rows = habitRows(
      hs.filter(h => h.src !== 'me'),
      d,
      k,
    );
  for (const fn of Object.values(TODO_SRC))
    try {
      rows.push(...(fn(k) || []).filter(r => r && r.title));
    } catch (e) {}
  if (isT) {
    if (hasCoach())
      for (const f of formsDue())
        rows.push({
          kind: 'form',
          title: f.form.title || FORM_KINDS[f.kind],
          sub:
            'For ' +
            CG.coach.coach_name +
            ' · ' +
            f.form.qs.length +
            ' question' +
            (f.form.qs.length === 1 ? '' : 's') +
            (f.note ? '. ' + f.note : ''),
          done: false,
          act: 'cgCheckin',
          data: { kind: f.kind },
          go: true,
        });
    const sp = d.sp || {};
    if (coached())
      for (const s of ((P.co || {}).supps || {}).list || [])
        rows.push({
          kind: 'supp',
          title: s.n,
          sub: [s.amt, s.when].filter(Boolean).join(', '),
          done: !!sp[s.id],
          act: 'suppTick',
          data: { id: s.id },
        });
    const named = new Set(hs.map(h => h.n.toLowerCase()));
    for (const t of tasksFor(d).filter(t => !named.has(t.label.toLowerCase())))
      rows.push({
        kind: 'task',
        title: t.label,
        sub: t.auto ? 'Ticks itself' : '',
        done: t.done,
        self: t.done && !!t.auto,
        act: t.auto ? 'taskGo' : 'taskTick',
        data: t.auto ? { k: t.auto } : { id: t.id },
      });
  }
  rows.push(
    ...habitRows(
      hs.filter(h => h.src === 'me'),
      d,
      k,
    ),
  );
  return rows;
}
/* habits whose time has run out in the last week, until the person has seen how it went */
function hbFinished() {
  const t = today();
  return allHabits().filter(h => isOver(h, t) && h.to >= addDays(t, -7) && !(P.hbf || {})[h.id]);
}
function todoCard() {
  if (!guided() || S.date > today()) return '';
  const k = S.date,
    rows = todoRows(k),
    fin = hbFinished(),
    hasCo = rows.some(r => r.kind === 'habit') && coachHabits().some(h => isDue(h, k));
  if (!rows.length && !fin.length) return '';
  const left = rows.filter(r => !r.done),
    done = rows.filter(r => r.done),
    fins = fin
      .map(h => {
        const c = countBetween(h, hbDates(h.id), h.from || h.to, h.to, h.to);
        return `<div class="todo-fin"><span class="grow small"><b>Finished: ${esc(h.n)}</b><br><span class="muted">You practised it on ${c.d} of ${c.o} day${c.o === 1 ? '' : 's'}.${h.src === 'coach' && hasCoach() ? ' ' + esc(CG.coach.coach_name) + ' can see how it went.' : ''}</span></span><button class="link" data-act="hbFinSeen" data-id="${esc(h.id)}">Got it</button></div>`;
      })
      .join('');
  return `<section class="card stack" id="todo"><div class="between"><h2>${k === today() ? 'To do today' : 'To do, ' + midDate(k)}</h2>${rows.length ? `<span class="muted small tn">${done.length} of ${rows.length} done</span>` : ''}</div>${fins}${
    left.length
      ? left.map(todoRow).join('')
      : rows.length
        ? `<p class="small muted">All done for ${k === today() ? 'today' : 'the day'}.</p>`
        : ''
  }${done.length ? `<details class="todo-done"${left.length ? '' : ' open'}><summary class="small muted">${done.length} done</summary>${done.map(todoRow).join('')}</details>` : ''}${
    hasCo
      ? `<p class="tiny muted">Your coach sees how many days in a row and how many this week, not which days.</p>`
      : ''
  }${mineOn() ? `<button class="link" data-act="myHabitsEdit" style="align-self:flex-start">${(P.habits || []).length ? 'Change your habits' : 'Add a habit of your own'}</button>` : ''}</section>`;
}
A.hbFinSeen = ({ id }) => {
  P.hbf = { ...(P.hbf || {}), [id]: 1 };
  saveProfile();
  render();
};

/* ---------- setting habits: a list, and a short form for each ---------- */
let HF = null;
const hbIdFor = (pre, n) => pre + hashStr(n + ':' + Date.now());
function hbSub(h) {
  return [
    daysLabel(h.days),
    h.from && h.from > today() ? 'from ' + midDate(h.from) : '',
    h.to ? 'until ' + midDate(h.to) : 'ongoing',
    h.auto ? 'ticks itself' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
/** open the list of habits: for one of a coach's clients (mode 'coach'), or the person's own (mode 'me') */
function hbOpen(mode, list, title) {
  HF = { mode, list: (list || []).map(cleanHabit).filter(Boolean), title, ed: null };
  openSheet(`${sh(title)}<div class="sheet-b" id="hbBody"></div><div class="sheet-f" id="hbFoot"></div>`, true);
  hbDraw();
}
function hbDraw() {
  const b = $('#hbBody'),
    f = $('#hbFoot');
  if (!b || !HF) return;
  if (HF.ed) return hbFormDraw();
  const coach = HF.mode === 'coach',
    saved = coach ? CO.hlib || [] : [],
    starters = coach ? HABIT_START.map(l => l.split('|').map(x => x.trim())) : [];
  b.innerHTML = `${
    HF.list.length
      ? `<div class="list">${HF.list
          .map(
            h =>
              `<div class="res"><button class="grow" data-act="hbEdit" data-id="${esc(h.id)}" style="text-align:left"><span class="n">${esc(h.n)}</span><span class="s">${esc(hbSub(h))}</span></button><button class="link" data-act="hbDel" data-id="${esc(h.id)}">Remove</button></div>`,
          )
          .join('')}</div>`
      : `<p class="small muted">${coach ? 'Small things to practise on the days you choose. They show first on their To do today list, and each day in a row counts towards a run they see.' : 'Small things to tick off on the days you choose, shown on To do today.'}</p>`
  }
  ${HF.list.filter(h => !isOver(h, today())).length > 3 ? `<p class="tiny muted">Most people do best working on one or two habits at a time.</p>` : ''}
  <button class="btn sm ghost" data-act="hbNew" style="align-self:flex-start">${ic('plus')} Add a habit</button>
  <div><div class="tiny muted" style="margin-bottom:6px">${coach ? 'Start from one of these. Those marked as ticking themselves are met by what Ember already records.' : 'These tick themselves from what Ember already records.'}</div><div class="chips">${[
    ...saved.map(h => [h.n, h.why || '', 'saved']),
    ...starters.map(([n, why]) => [n, why || '', '']),
    ...HABIT_AUTO.map(h => [h[2], '', 'auto']),
  ]
    .map(
      ([n, why]) =>
        `<button class="chip-b" data-act="hbNew" data-n="${esc(n)}" data-why="${esc(why)}">${esc(n)}</button>`,
    )
    .join('')}</div></div>`;
  f.innerHTML = `<button class="btn" data-act="hbSave">${coach ? 'Save and send' : 'Save'}</button>`;
}
function hbFormDraw() {
  const h = HF.ed,
    b = $('#hbBody'),
    f = $('#hbFoot');
  const lenNow = !h.to ? 0 : Math.round((Date.parse(h.to) - Date.parse(h.from || today())) / 864e5 + 1) / 7;
  b.innerHTML = `<label class="f">What to do<input class="inp" id="hfN" maxlength="80" value="${esc(h.n)}" placeholder="Eat a portion of protein at every meal" autocomplete="off"></label>
  <label class="f">Why, optional<input class="inp" id="hfW" maxlength="140" value="${esc(h.why || '')}" placeholder="Protein keeps you full and protects your muscle" autocomplete="off"></label>
  <div class="f">Days to practise it<div class="chips" id="hfD">${DAY_SHORT.map((x, i) => `<button type="button" class="chip-b hf-d" data-act="hbDay" data-i="${i}" aria-pressed="${!h.days.length || h.days.includes(i) ? 'true' : 'false'}">${x}</button>`).join('')}</div><div class="row" style="gap:14px"><button class="link" data-act="hbDays" data-v="all">Every day</button><button class="link" data-act="hbDays" data-v="wk">Weekdays</button></div></div>
  <label class="f">Starts<input class="inp" type="date" id="hfF" value="${esc(h.from || today())}"></label>
  <div class="f">For how long<div class="chips" id="hfL">${LENGTHS.map(w => `<button type="button" class="chip-b" data-act="hbLen" data-w="${w}" aria-pressed="${w === (LENGTHS.includes(lenNow) ? lenNow : 0) ? 'true' : 'false'}">${w ? w + (w === 1 ? ' week' : ' weeks') : 'Ongoing'}</button>`).join('')}</div></div>
  ${HF.mode === 'coach' ? `<button class="chk" data-act="hbKeep" id="hfK" aria-pressed="false"><span class="tb"></span><span>Keep it in my saved habits, to use with others</span></button>` : ''}
  <p class="tiny muted" id="hfA">${habitKind(h.n).auto ? 'This one ticks itself from what Ember already records.' : ''}</p>`;
  f.innerHTML = `<div class="row" style="gap:10px;width:100%"><button class="btn ghost" data-act="hbBack" style="flex:1">Back</button><button class="btn" data-act="hbDone" style="flex:1">Done</button></div>`;
  $('#hfN').addEventListener('input', e => {
    const a = $('#hfA');
    if (a)
      a.textContent = habitKind(/** @type {HTMLInputElement} */ (e.target).value).auto
        ? 'This one ticks itself from what Ember already records.'
        : '';
  });
  if (!h.n) $('#hfN').focus();
}
A.hbNew = ({ n, why }) => {
  HF.ed = { id: '', n: n || '', why: why || '', days: [], from: today(), to: '' };
  hbDraw();
};
A.hbEdit = ({ id }) => {
  HF.ed = { ...HF.list.find(h => h.id === id) };
  hbDraw();
};
A.hbDel = ({ id }) => {
  HF.list = HF.list.filter(h => h.id !== id);
  hbDraw();
};
A.hbBack = () => {
  HF.ed = null;
  hbDraw();
};
A.hbDay = (_, el) => {
  el.setAttribute('aria-pressed', el.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
};
A.hbDays = ({ v }) =>
  $$('#hfD .hf-d').forEach((el, i) => el.setAttribute('aria-pressed', String(v === 'all' || i < 5)));
A.hbLen = (_, el) => $$('#hfL .chip-b').forEach(b => b.setAttribute('aria-pressed', String(b === el)));
A.hbKeep = (_, el) => el.setAttribute('aria-pressed', el.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
A.hbDone = () => {
  const n = ($('#hfN').value || '').trim(),
    days = $$('#hfD .hf-d')
      .map((el, i) => (el.getAttribute('aria-pressed') === 'true' ? i : -1))
      .filter(i => i >= 0),
    from = /^\d{4}-\d{2}-\d{2}$/.test($('#hfF').value) ? $('#hfF').value : today(),
    wsEl = $('#hfL [aria-pressed="true"]'),
    weeks = wsEl ? +wsEl.dataset.w : 0;
  if (!n) return toast('Say what to do first.');
  if (!days.length) return toast('Pick at least one day.');
  const old = HF.ed,
    h = cleanHabit({
      id: old.id || hbIdFor(HF.mode === 'coach' ? 'h' : 'm', n),
      n,
      why: ($('#hfW').value || '').trim(),
      days,
      from,
      to: endOf(from, weeks),
      ...habitKind(n),
    });
  if (HF.mode === 'coach' && $('#hfK') && $('#hfK').getAttribute('aria-pressed') === 'true') {
    CO.hlib = [{ n: h.n, why: h.why }, ...(CO.hlib || []).filter(x => x.n !== h.n)].slice(0, 40);
    saveCO();
  }
  HF.list = putIn(HF.list, h);
  HF.ed = null;
  hbDraw();
};
A.hbSave = async () => {
  if (!HF) return;
  const list = HF.list.slice(0, 20);
  if (HF.mode === 'me') {
    P.habits = list.slice(0, 8);
    saveProfile();
    closeSheet();
    render();
    return toast(P.habits.length ? 'Saved. They are on To do today.' : 'Removed.');
  }
  const c = getClient(CC);
  if (!(await pushAssign(c.uid, 'habits', { list }))) return;
  recOf(c.id).habits = list;
  saveCO();
  closeSheet();
  renderClient();
  toast(list.length ? 'Habits sent.' : 'Removed.');
};
/* a person's own habits, and a coach's for a client, open the same list */
A.myHabitsEdit = () => hbOpen('me', P.habits || [], 'Your habits');
A.coHabits = () => {
  const c = getClient(CC);
  hbOpen('coach', (CO.clients[c.id] || {}).habits || [], 'Habits for ' + c.name);
};

/* ---------- a coach's saved habits, from Settings ---------- */
A.coHabitLib = () =>
  openSheet(
    `${sh('Saved habits')}<div class="sheet-b"><p class="small muted">Habits you keep to set for any client. Save one from the habit form on a client's page.</p>${
      (CO.hlib || []).length
        ? `<div class="list">${CO.hlib
            .map(
              (h, i) =>
                `<div class="res"><span class="grow"><span class="n">${esc(h.n)}</span>${h.why ? `<span class="s">${esc(h.why)}</span>` : ''}</span><button class="link" data-act="coHabitLibDel" data-i="${i}">Remove</button></div>`,
            )
            .join('')}</div>`
        : `<p class="small muted">None saved yet.</p>`
    }</div>`,
  );
A.coHabitLibDel = ({ i }) => {
  CO.hlib = (CO.hlib || []).filter((x, j) => j !== +i);
  saveCO();
  closeSheet();
  A.coHabitLib();
};

/* ---------- what the coach sees: each habit, its week and its run ---------- */
function cgHabitsCard(c, D) {
  if (!cgLinked(c) && c.kind !== 'sample') return '';
  const set =
      c.kind === 'sample'
        ? sampleHabits(c).list
        : ((CO.clients[c.id] || {}).habits || []).map(cleanHabit).filter(Boolean),
    wk = c.kind === 'sample' ? sampleHabits(c).weeks : (D.live && c.link && (CG.wk || {})[c.link]) || [],
    last = wk.filter(w => w.data && w.data.hab && w.data.hab.per).slice(-1)[0],
    per = last ? Object.fromEntries(last.data.hab.per.map(x => [x.id, x])) : {},
    t = today();
  return `<section class="card stack" id="cvHab"><div class="between"><h2>Habits</h2>${c.kind === 'sample' ? '<span class="pill">Sample</span>' : `<button class="link" data-act="coHabits">${set.length ? 'Change' : 'Set'}</button>`}</div>${
    set.length
      ? set
          .map(h => {
            const x = per[h.id],
              over = isOver(h, t),
              line = x
                ? over && x.of
                  ? `Finished: ${x.t} of ${x.of} practise days`
                  : `${x.d} of ${x.o} practise days this week · ${x.r ? runWords(x.r).toLowerCase() : 'no run yet'} · best ${x.b}`
                : 'Nothing back yet';
            return `<div class="cv-hab"><div class="between"><b class="small">${esc(h.n)}</b>${x && x.r >= 3 && !over ? `<span class="pill good tn">${x.r} in a row</span>` : x && x.m >= 3 && !over ? `<span class="pill warn">Missed ${x.m}</span>` : ''}</div><div class="tiny muted">${esc(hbSub(h))}</div><div class="small">${line}</div>${x && x.o ? `<div class="bar ${x.d / x.o >= 0.8 ? 'good' : ''}" style="margin-top:4px"><i style="width:${Math.round((x.d / x.o) * 100)}%"></i></div>` : ''}</div>`;
          })
          .join('')
      : `<p class="small muted">Small things to practise on the days you choose. They show first on their To do today list, and each day in a row builds a run they see.</p>`
  }<p class="tiny muted">You see counts and runs of days, not which days.</p></section>`;
}
/* a sample client's habits: invented on the device, marked Sample, never stored or sent */
function sampleHabits(c) {
  const t = today(),
    from = addDays(weekStart(t), -14),
    list = [
      { id: 's1', n: 'Hit your protein target', why: '', days: [], from, to: addDays(from, 27), auto: 'protein' },
      {
        id: 's2',
        n: 'Walk for 20 minutes after dinner',
        why: 'Helps digestion and winds you down',
        days: [0, 2, 4],
        from,
        to: '',
      },
    ],
    seed = hashStr(c.id + c.name),
    run = 3 + (parseInt(seed, 36) % 8);
  return {
    list,
    weeks: [
      {
        week: weekStart(t),
        data: {
          hab: {
            done: 0,
            of: 0,
            per: [
              { id: 's1', d: Math.min(run, 7), o: weekdayOf(t) + 1, r: run, b: run + 2, m: 0, t: 12, of: 28 },
              { id: 's2', d: 1, o: 2, r: 1, b: 4, m: 1 },
            ],
          },
        },
      },
    ],
  };
}

/* ---------- a coach's dashboard: a run worth a word, a habit slipping ---------- */
function hbWins(c) {
  const wk = (CG.wk || {})[c.link] || [],
    last = wk.filter(w => w.data && w.data.hab && w.data.hab.per).slice(-1)[0];
  if (!last) return [];
  const set = ((CO.clients[c.id] || {}).habits || []).map(cleanHabit).filter(Boolean);
  return last.data.hab.per
    .map(x => ({ x, h: set.find(h => h.id === x.id) }))
    .filter(({ x, h }) => h && WIN_RUNS.includes(x.r));
}
function hbSlipping(c) {
  const wk = (CG.wk || {})[c.link] || [],
    last = wk.filter(w => w.data && w.data.hab && w.data.hab.per).slice(-1)[0];
  if (!last) return null;
  const set = ((CO.clients[c.id] || {}).habits || []).map(cleanHabit).filter(Boolean);
  const hit = last.data.hab.per.find(x => x.m >= 3 && set.some(h => h.id === x.id && !isOver(h, today())));
  return hit ? { x: hit, h: set.find(h => h.id === hit.id) } : null;
}
