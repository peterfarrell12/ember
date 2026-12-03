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
     - round two (December 2026): amounts with a ring, things to avoid, times a week, a streak freeze that
       covers a missed practise day (hbSettle; the same freezes as the diary's, P.fr), yesterday ticked until
       midday, a page for each habit with its month, a private note and a reminder, and Habits under Progress
   What a coach is sent, for the habits the coach set, is counts, runs and which days of the week each was
   done (perHabit; owner's decision, 3 December 2026), never the amounts or the notes, and nothing of the
   person's own habits. The coach's side is in 08wi-habitdesk.js. */

/* a day nothing is held against: a break, or a day a freeze already covered for the logging streak (one
   freeze covers the day, for the diary and for habits alike) */
const hbBreak = k => !!breakOn(k) || !!(P.hist[k] && P.hist[k].z);
const hbHour = () => new Date().getHours();
/* a day that does not break a run: a break, a day a freeze covered, and yesterday while it can still be ticked */
const hbHeld = k =>
  hbBreak(k) || (P.hbz || []).includes(k) || (guided() && k === addDays(today(), -1) && hbHour() < 12);
const hbDates = id => (P.hbd || {})[id] || [];
/** how far along a habit with a number is on a day: { v, of, u }, or null for a plain tick */
function hbProgress(h, d) {
  const hist = P.hist[d.date] || {};
  if (h.k === 'amt') return { v: (d.ha || {})[h.id] || 0, of: h.amt, u: h.u || '' };
  if (h.auto === 'water')
    return { v: Math.round((d.w || 0) / 100) / 10, of: Math.round((h.v || 2000) / 100) / 10, u: 'L' };
  if (h.auto === 'steps') return { v: hist.st || 0, of: h.v || 8000, u: 'steps' };
  if (h.auto === 'protein' && P.t.p > 0)
    return { v: Math.round(totals({ e: d.e || [], x: [] }).p), of: P.t.p, u: 'g protein' };
  return null;
}
const hbRing = f =>
  `<svg class="hb-ring" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5"/><circle class="v" cx="12" cy="12" r="10.5" stroke-dasharray="${(Math.max(0, Math.min(1, f)) * 65.97).toFixed(1)} 65.97" transform="rotate(-90 12 12)"/></svg>`;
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
    const wk = h.k === 'wk',
      run = runOf(h, hbDates(h.id), today(), hbHeld),
      // a weekly habit has its moment when the week is met, not at each tick
      moment = wk ? weekCount(h, hbDates(h.id), d.date) === h.x : isMilestone(run),
      seen = (P.hbc || {})[h.id] === d.date + ':' + run; // ticked, unticked and ticked again: one moment
    d.hr = d.hr || {};
    if (!d.hr[h.id]) {
      d.hr[h.id] = 1;
      grant(5, 0, d, !wk && run > 1 && !isMilestone(run) ? runWords(run).toLowerCase() : 'Habit done');
    }
    // every seventh day in a row earns a streak freeze, up to the two a person can hold
    const earned =
      guided() &&
      earnsFreeze(run, wk) &&
      (wk ? moment : true) &&
      (P.hbe || {})[h.id] !== run &&
      (P.fr || 0) < FREEZE_MAX;
    if (earned) {
      P.hbe = { ...(P.hbe || {}), [h.id]: run };
      P.fr = (P.fr || 0) + 1;
    }
    if (moment && !seen) {
      P.hbc = { ...(P.hbc || {}), [h.id]: d.date + ':' + run };
      celeQ.push({
        icon: 'flame',
        fill: true,
        tone: 'ember',
        title: wk && run < 2 ? 'Week done' : runWords(run, wk),
        sub:
          h.n +
          (wk ? ', ' + whenLabel(h) + '.' : (h.days || []).length ? ', every practise day.' : ', every day.') +
          (h.src === 'coach' && hasCoach() ? ' ' + CG.coach.coach_name + ' will see your run.' : ''),
        ...(earned ? { rewards: ['+1 streak freeze'] } : {}),
        confetti: wk ? run >= 4 : isBig(run),
      });
    } else if (earned && !seen)
      celeQ.push({
        icon: 'snow',
        tone: 'ice',
        title: 'Streak freeze earned',
        sub: runWords(run, wk) + ' on ' + h.n + '. A freeze covers a practise day you miss, so a run carries on.',
      });
  }
  if (coachChanged && coached()) {
    clearTimeout(CG.wkLater);
    CG.wkLater = setTimeout(cgWeeksSend, 4000); // the week's counts, once the ticking has stopped
  }
}
A.hbTick = async ({ id, y, by }) => {
  const k = y ? addDays(today(), -1) : S.date,
    h = allHabits().find(x => x.id === id);
  if (!h) return;
  if (k > today()) return toast('This one can be ticked on the day.');
  // with an account a day closes: today, or yesterday until midday (the device-only tests keep any day)
  if (guided() && !canTick(k, today(), hbHour()))
    return toast(
      k === addDays(today(), -1)
        ? 'Yesterday could be ticked until midday.'
        : 'That day is closed. A day can be ticked until midday the next day.',
    );
  const d = await loadDay(k);
  if (h.auto && !(d.hb || {})[id])
    return toast(habitDone(h, d) ? 'Done already: this one ticks itself.' : 'This one ticks itself when you do it.');
  if (h.k === 'amt') {
    const cur = (d.ha || {})[id] || 0,
      next = Math.max(0, Math.round((cur + (by ? +by : h.step || 1)) * 10) / 10);
    if (!by && cur >= h.amt) return A.hbPage({ id });
    d.ha = { ...(d.ha || {}), [id]: next };
    if (!next) delete d.ha[id];
  } else {
    d.hb = { ...(d.hb || {}) };
    if (d.hb[id]) delete d.hb[id];
    else d.hb[id] = 1;
    if (d.hs) delete d.hs[id];
  }
  commitDay(d);
  if (CG.recent) CG.recent[d.date] = d;
  if (y) render();
  if ($('#hbPage')) hbPageDraw();
};
/* a day that was not kept, for a habit of keeping away from something: said, never counted against anyone
   but the run */
A.hbSlip = async ({ id }) => {
  const d = await loadDay(today());
  d.hs = { ...(d.hs || {}), [id]: 1 };
  if (d.hb) delete d.hb[id];
  commitDay(d);
  hbPageDraw();
  toast('Noted. Tomorrow is a new day.');
};

/* ---------- streak freezes: a missed practise day is covered, once it can no longer be ticked ---------- */
/** Settle the days that have closed. Called as the app opens and as the day turns (dayChecks). */
// eslint-disable-next-line no-unused-vars -- called from dayChecks in 04-flows.js
function hbSettle() {
  if (!guided() || !P || !P.onboarded) return;
  const hs = allHabits(),
    p = freezePlan(hs, P.hbd || {}, P.hbz || [], P.hbs || '', today(), hbHour(), P.fr || 0, hbBreak);
  let changed = p.settled !== (P.hbs || '');
  P.hbs = p.settled;
  const name = id => (hs.find(h => h.id === id) || { n: 'your habit' }).n;
  if (p.days.length) {
    P.hbz = [...(P.hbz || []), ...p.days].slice(-90);
    P.fr = p.left;
    const top = p.saved.slice().sort((a, b) => b.run - a.run)[0];
    celeQ.push({
      icon: 'snow',
      tone: 'ice',
      title: p.days.length === 1 ? 'Streak freeze used' : p.days.length + ' streak freezes used',
      sub:
        (p.days.length === 1 ? 'It covered ' + longDay(p.days[0]) : 'They covered the days you missed') +
        '. Your run of ' +
        top.run +
        ' on ' +
        name(top.id) +
        (p.saved.length > p.days.length ? ' and your other runs are' : ' is') +
        ' safe. ' +
        (p.left ? p.left + ' left.' : 'None left: seven days in a row earns another.'),
    });
  }
  if (p.lost.length) {
    const top = p.lost.slice().sort((a, b) => b.run - a.run)[0];
    P.hbl = { id: top.id, run: top.run, day: top.day };
  }
  // a habit that ran its course with most of its days done: said once
  for (const h of hs)
    if (isBuilt(h, hbDates(h.id), today()) && !(P.hbb || {})[h.id]) {
      P.hbb = { ...(P.hbb || {}), [h.id]: 1 };
      changed = true;
      if (h.to >= addDays(today(), -14))
        celeQ.push({
          icon: 'trophy',
          tone: '',
          title: 'Habit built',
          sub: h.n + ': you kept it up for its whole run. That is how it becomes part of your day.',
          confetti: true,
        });
    }
  if (changed || p.days.length || p.lost.length) {
    saveProfile();
    if (coached() && hs.some(h => h.src !== 'me')) {
      clearTimeout(CG.wkLater);
      CG.wkLater = setTimeout(cgWeeksSend, 4000);
    }
  }
}
const longDay = k => pdate(k).toLocaleDateString('en-IE', { weekday: 'long' });
A.hbFreezes = () =>
  openSheet(
    `${sh('Streak freezes')}<div class="sheet-b"><div class="row" style="gap:10px"><span class="pill ice" style="white-space:nowrap;flex:none">${ic('snow')} ${P.fr || 0} of ${FREEZE_MAX}</span><span class="small">ready to use</span></div><p class="small">A streak freeze covers a practise day you miss, so the run you built carries on. It is used by itself, the day after, once the day can no longer be ticked.</p><p class="small muted">You earn one every seven days in a row on any habit, and you can hold two. The same freezes look after your logging streak.</p><div class="between"><span class="small">Or add one now</span><button class="btn sm ghost" data-act="buyFreeze" ${(P.fr || 0) >= FREEZE_MAX || P.gems < 50 ? 'disabled' : ''}>${ic('gem')} 50</button></div></div>`,
  );
A.hbLostSeen = () => {
  delete P.hbl;
  saveProfile();
  render();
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
  const box =
      r.ring != null && !r.done ? hbRing(r.ring) : `<span class="tb">${r.done && r.self ? ic('check') : ''}</span>`,
    btn = `<button class="chk todo-r" data-act="${esc(r.act || '')}"${data} aria-pressed="${r.done ? 'true' : 'false'}">${box}<span class="grow">${esc(r.title)}${r.sub ? `<small class="muted">${esc(r.sub)}</small>` : ''}</span>${r.go ? ic('chev-r') : ''}</button>`;
  return r.page
    ? `<div class="todo-w">${btn}<button class="todo-i" data-act="hbPage" data-id="${esc(r.page)}" aria-label="About ${esc(r.title)}">${ic('chev-r')}</button></div>`
    : btn;
}
const hbNum = v => (v >= 1000 ? fmt(Math.round(v)) : String(Math.round(v * 10) / 10));
function habitRows(hs, d, k) {
  return hs
    .filter(h => isDue(h, k))
    .map(h => {
      const wk = h.k === 'wk',
        cnt = wk ? weekCount(h, hbDates(h.id), k) : 0,
        // a weekly habit met for the week is done for today too, with nothing more to tick
        met = wk && cnt >= h.x && !(d.hb || {})[h.id],
        done = habitDone(h, d) || met,
        run = runOf(h, hbDates(h.id), k, hbHeld),
        pr = hbProgress(h, d),
        slipped = h.k === 'avoid' && (d.hs || {})[h.id],
        sub = [
          h.pkg,
          pr ? hbNum(pr.v) + ' of ' + hbNum(pr.of) + (pr.u ? ' ' + pr.u : '') : '',
          wk ? cnt + ' of ' + h.x + ' this week' : '',
          slipped
            ? 'Not today. Tomorrow is a new day.'
            : h.k === 'avoid' && !done
              ? 'Tick it when the day is kept'
              : '',
          h.why,
          h.auto ? 'Ticks itself' : '',
          run > 1 ? runWords(run, wk) : '',
          (h.days || []).length ? daysLabel(h.days) : '',
          h.to ? 'until ' + midDate(h.to) : '',
        ].filter(Boolean);
      return {
        kind: 'habit',
        title: h.n,
        sub: sub.join(' · '),
        done,
        self: (done && h.auto && !(d.hb || {})[h.id]) || met,
        ring: pr && pr.of ? pr.v / pr.of : null,
        tod: h.tod || '',
        page: guided() ? h.id : '',
        act: met ? 'hbPage' : 'hbTick',
        data: { id: h.id },
      };
    });
}
/* yesterday's habits that can still be ticked, until midday */
function hbYesterday() {
  const y = addDays(today(), -1);
  if (hbHour() >= 12 || hbBreak(y) || (P.hbz || []).includes(y)) return [];
  return allHabits()
    .filter(h => isDue(h, y) && !h.auto && h.k !== 'amt' && !hbDates(h.id).includes(y))
    .filter(h => h.k !== 'wk' || !weekMet(h, hbDates(h.id), y))
    .slice(0, 4);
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
  const yest = k === today() ? hbYesterday() : [];
  if (!rows.length && !fin.length && !yest.length) return '';
  const left = rows.filter(r => !r.done),
    done = rows.filter(r => r.done),
    anyHabit = allHabits().length > 0,
    lost = P.hbl && k === today() ? allHabits().find(h => h.id === P.hbl.id) : null,
    fins =
      fin
        .map(h => {
          const c = countBetween(h, hbDates(h.id), h.from || h.to, h.to, h.to),
            built = isBuilt(h, hbDates(h.id), today());
          return `<div class="todo-fin"><span class="grow small"><b>${built ? 'Habit built' : 'Finished'}: ${esc(h.n)}</b><br><span class="muted">You ${h.k === 'wk' ? 'did it ' + c.d + ' of ' + c.o + ' times' : 'practised it on ' + c.d + ' of ' + c.o + ' day' + (c.o === 1 ? '' : 's')}.${h.src === 'coach' && hasCoach() ? ' ' + esc(CG.coach.coach_name) + ' can see how it went.' : ''}</span></span><button class="link" data-act="hbFinSeen" data-id="${esc(h.id)}">Got it</button></div>`;
        })
        .join('') +
      (lost
        ? `<div class="todo-fin" id="hbLost"><span class="grow small"><b>A run ended at ${P.hbl.run}</b><br><span class="muted">${esc(lost.n)}: ${esc(longDay(P.hbl.day))} was missed with no streak freeze to cover it. Your best run is kept, and a new one starts with today.</span></span><button class="link" data-act="hbLostSeen">Got it</button></div>`
        : ''),
    // with a time of day on any of them, what is left is laid out by morning, afternoon and evening
    byTod = left.some(r => r.tod),
    groups = byTod
      ? [...TODS, ['', 'Any time']]
          .map(([t, label]) => {
            const rs = left.filter(r => (r.tod || '') === t);
            return rs.length ? `<div class="todo-g tiny muted">${label}</div>${rs.map(todoRow).join('')}` : '';
          })
          .join('')
      : left.map(todoRow).join(''),
    yBox = yest.length
      ? `<div class="todo-y" id="todoY"><div class="tiny muted">Yesterday, open until midday</div>${yest
          .map(h =>
            todoRow({
              title: h.n,
              sub: (r => (r > 1 ? 'Keeps your run of ' + r : ''))(
                runOf(h, hbDates(h.id), addDays(today(), -1), hbHeld),
              ),
              done: false,
              act: 'hbTick',
              data: { id: h.id, y: 1 },
            }),
          )
          .join('')}</div>`
      : '';
  return `<section class="card stack" id="todo"><div class="between"><h2>${k === today() ? 'To do today' : 'To do, ' + midDate(k)}</h2><span class="row" style="gap:8px">${anyHabit ? `<button class="pill ice" data-act="hbFreezes" id="hbFr" aria-label="Streak freezes: ${P.fr || 0} of ${FREEZE_MAX}">${ic('snow')} ${P.fr || 0}</button>` : ''}${rows.length ? `<span class="muted small tn">${done.length} of ${rows.length} done</span>` : ''}</span></div>${fins}${
    left.length
      ? groups
      : rows.length
        ? `<p class="small muted">All done for ${k === today() ? 'today' : 'the day'}.</p>`
        : ''
  }${yBox}${done.length ? `<details class="todo-done"${left.length ? '' : ' open'}><summary class="small muted">${done.length} done</summary>${done.map(todoRow).join('')}</details>` : ''}${
    hasCo
      ? `<p class="tiny muted">Your coach sees which days you did the habits they set, and how many in a row. Your own habits and your notes stay with you.</p>`
      : ''
  }${mineOn() ? `<div class="row" style="gap:16px;flex-wrap:wrap"><button class="link" data-act="myHabitsEdit">${(P.habits || []).length ? 'Change your habits' : 'Add a habit of your own'}</button>${anyHabit ? `<button class="link" data-act="hbView">How your habits are going</button>` : ''}</div>` : ''}</section>`;
}
// eslint-disable-next-line no-unused-vars -- the side bar and the search open it
A.hbView = () => {
  S.pv = 'hab';
  A.tab({ tab: 'progress' });
  segShow();
};

/* ---------- a habit's own page: its runs, its month, a private note, a reminder ---------- */
let HP = '';
A.hbPage = ({ id }) => {
  HP = id;
  if (!allHabits().some(h => h.id === id)) return;
  openSheet(`${sh('Habit')}<div class="sheet-b" id="hbPage"></div>`, true);
  hbPageDraw();
};
/* the last five weeks as a grid, Monday to Sunday: done, covered by a freeze, missed, or not a practise day */
function hbGrid(h, weeks = 5) {
  const t = today(),
    has = new Set(hbDates(h.id)),
    first = addDays(weekStart(t), -7 * (weeks - 1));
  let out = DAY_SHORT.map(x => `<span class="hg-h">${x[0]}</span>`).join('');
  for (let i = 0; i < weeks * 7; i++) {
    const k = addDays(first, i),
      st =
        k > t
          ? 'fut'
          : has.has(k)
            ? 'on'
            : !isDue(h, k) || (h.k === 'wk' && k !== t)
              ? 'off'
              : (P.hbz || []).includes(k)
                ? 'ice'
                : hbBreak(k)
                  ? 'off'
                  : k === t || canTick(k, t, hbHour())
                    ? 'open'
                    : 'miss',
      say = {
        on: 'done',
        ice: 'covered by a streak freeze',
        miss: 'missed',
        off: 'not a practise day',
        open: 'still open',
        fut: '',
      }[st];
    out += `<span class="hg-c ${st}${k === t ? ' now' : ''}"${say ? ` title="${esc(midDate(k) + ': ' + say)}"` : ''}>${st === 'ice' ? ic('snow') : pdate(k).getDate()}</span>`;
  }
  return `<div class="hb-grid" role="img" aria-label="The last ${weeks} weeks">${out}</div><div class="hb-key tiny muted"><span><i class="on"></i>Done</span><span><i class="ice"></i>Freeze</span><span><i class="miss"></i>Missed</span><span><i class="off"></i>Not a practise day</span></div>`;
}
function hbStats(h) {
  const t = today(),
    done = hbDates(h.id),
    four = countBetween(h, done, addDays(t, -27) < (h.from || '') ? h.from : addDays(t, -27), t, t);
  return { run: runOf(h, done, t, hbHeld), best: bestRun(h, done, t, hbHeld), four, wk: h.k === 'wk' };
}
function hbPageDraw() {
  const el = $('#hbPage'),
    h = allHabits().find(x => x.id === HP);
  if (!el || !h) return;
  const t = today(),
    d = S.days[t] || newDay(t),
    st = hbStats(h),
    pr = hbProgress(h, d),
    done = habitDone(h, d),
    from =
      h.src === 'coach' && hasCoach()
        ? 'From ' + CG.coach.coach_name
        : h.pkg
          ? h.pkg
          : h.src === 'me'
            ? 'Your own'
            : '',
    note = ((P.hbn || {})[h.id] || {})[t] || '',
    notes = Object.entries((P.hbn || {})[h.id] || {})
      .filter(([k, v]) => k !== t && v)
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .slice(0, 5),
    rem = (P.hbr || {})[h.id] || '',
    unit = st.wk ? 'weeks' : 'days';
  el.innerHTML = `<div class="stack" style="gap:4px"><h2 style="margin:0">${esc(h.n)}</h2><div class="small muted">${esc([from, whenLabel(h), h.tod ? TODS.find(x => x[0] === h.tod)[1] : '', h.to ? 'until ' + midDate(h.to) : 'ongoing', h.auto ? 'ticks itself' : ''].filter(Boolean).join(' · '))}</div>${h.why ? `<p class="small" style="margin:6px 0 0">${esc(h.why)}</p>` : ''}</div>
  ${h.src === 'coach' ? cmtNotes('hb', h.id) : ''}
  <div class="hb-tiles"><div><b class="tn">${st.run}</b><small>${unit} in a row</small></div><div><b class="tn">${st.best}</b><small>best run</small></div><div><b class="tn">${st.four.o ? Math.round((st.four.d / st.four.o) * 100) + '%' : 'New'}</b><small>last 4 weeks</small></div></div>
  ${
    isDue(h, t) && h.k === 'amt'
      ? `<div class="hb-amt"><button class="btn ghost sm" data-act="hbTick" data-id="${esc(h.id)}" data-by="${-(h.step || 1)}" aria-label="Less" ${pr.v <= 0 ? 'disabled' : ''}>${ic('minus')}</button><div class="grow" style="text-align:center"><b class="tn" style="font-size:22px">${hbNum(pr.v)}</b> <span class="muted">of ${hbNum(pr.of)} ${esc(pr.u)} today</span><div class="bar ${done ? 'good' : ''}" style="margin-top:6px"><i style="width:${Math.min(100, Math.round((pr.v / pr.of) * 100))}%"></i></div></div><button class="btn sm" data-act="hbTick" data-id="${esc(h.id)}" data-by="${h.step || 1}" aria-label="More">${ic('plus')}</button></div>`
      : isDue(h, t) && !h.auto
        ? `<div class="row" style="gap:10px;flex-wrap:wrap"><button class="btn sm ${done ? 'ghost' : ''}" data-act="hbTick" data-id="${esc(h.id)}">${ic('check')} ${done ? 'Done today. Undo' : h.k === 'avoid' ? 'Mark today kept' : 'Mark today done'}</button>${h.k === 'avoid' && !done && !(d.hs || {})[h.id] ? `<button class="link" data-act="hbSlip" data-id="${esc(h.id)}">Not today</button>` : ''}</div>`
        : pr
          ? `<div class="small">${hbNum(pr.v)} of ${hbNum(pr.of)} ${esc(pr.u)} today. This one ticks itself.<div class="bar ${done ? 'good' : ''}" style="margin-top:6px"><i style="width:${Math.min(100, Math.round((pr.v / pr.of) * 100))}%"></i></div></div>`
          : ''
  }
  ${hbGrid(h)}
  <div class="between"><span class="row small" style="gap:8px"><span class="pill ice" style="white-space:nowrap;flex:none">${ic('snow')} ${P.fr || 0} of ${FREEZE_MAX}</span>Streak freezes</span><button class="link" data-act="hbFreezes">How they work</button></div>
  <label class="f">A note for today<textarea class="inp" id="hbNote" rows="2" maxlength="200" placeholder="What made it easy or hard today">${esc(note)}</textarea></label>
  <p class="tiny muted" style="margin-top:-6px">Only you see your notes. They are not sent to your coach or to Ember AI.</p>
  ${notes.length ? `<div class="stack" style="gap:6px">${notes.map(([k, v]) => `<div class="small"><span class="muted">${esc(midDate(k))}</span> ${esc(v)}</div>`).join('')}</div>` : ''}
  ${
    canRemind()
      ? `<label class="f">Remind me on its days<input class="inp" type="time" id="hbRem" value="${esc(rem)}"></label>${rem ? `<button class="link" data-act="hbRemOff" data-id="${esc(h.id)}" style="align-self:flex-start">Stop reminding me</button>` : ''}`
      : `<p class="tiny muted">A reminder for this habit can be set in the Ember phone app.</p>`
  }
  ${h.src !== 'me' && hasCoach() ? `<p class="tiny muted">Your coach sees which days you did the habits they set, and how many in a row. Your own habits and your notes stay with you.</p>` : ''}
  ${h.src === 'coach' ? askCoachBtn('hb', '', h.id, h.n) : ''}
  ${h.src === 'me' ? `<button class="link" data-act="myHabitsEdit" style="align-self:flex-start">Change or remove it</button>` : ''}`;
  $('#hbNote').addEventListener('change', e => {
    const v = /** @type {HTMLTextAreaElement} */ (e.target).value.trim().slice(0, 200),
      mine = { ...((P.hbn || {})[h.id] || {}) };
    if (v) mine[t] = v;
    else delete mine[t];
    // the newest thirty notes of each habit are kept
    const keep = Object.fromEntries(Object.entries(mine).sort().slice(-30));
    P.hbn = { ...(P.hbn || {}), [h.id]: keep };
    saveProfile();
    toast('Note kept');
  });
  if ($('#hbRem'))
    $('#hbRem').addEventListener('change', async e => {
      const v = /** @type {HTMLInputElement} */ (e.target).value;
      if (!/^\d\d:\d\d$/.test(v)) return;
      if (!(await askToRemind())) return toast('Notifications are off for Ember in your phone settings.');
      P.hbr = { ...(P.hbr || {}), [h.id]: v };
      saveProfile();
      remSync();
      hbPageDraw();
      toast('Reminder set for ' + v);
    });
}
A.hbRemOff = ({ id }) => {
  const r = { ...(P.hbr || {}) };
  delete r[id];
  P.hbr = r;
  saveProfile();
  remSync();
  hbPageDraw();
};
/** the reminders for habits over the coming week, for the phone to schedule (remInput in 05e-extras.js) */
// eslint-disable-next-line no-unused-vars -- called from remInput
function hbReminders() {
  const r = P.hbr || {},
    t = today(),
    out = [];
  if (!guided() || !Object.keys(r).length) return out;
  const hs = allHabits().filter(h => r[h.id]);
  for (let i = 0; i < 7; i++) {
    const k = addDays(t, i);
    if (hbBreak(k)) continue;
    for (const h of hs) {
      if (!isDue(h, k) || (i === 0 && hbDates(h.id).includes(k))) continue;
      if (h.k === 'wk' && weekMet(h, hbDates(h.id), k)) continue;
      const run = runOf(h, hbDates(h.id), t, hbHeld);
      out.push({
        date: k,
        time: r[h.id],
        title: h.n,
        body: i === 0 && run > 1 ? runWords(run, h.k === 'wk') + ' so far. Keep it going.' : 'On your list for today.',
      });
    }
  }
  return out.slice(0, 24);
}

/* ---------- Habits, under Progress: how each one is going ---------- */
/* eight weeks as bars: the share of practise days done in each */
function hbWeeksStrip(h) {
  const t = today(),
    w0 = weekStart(t);
  return `<div class="hb-wk" role="img" aria-label="The last eight weeks">${Array.from({ length: 8 }, (_, i) => {
    const w = addDays(w0, -7 * (7 - i)),
      c = countBetween(h, hbDates(h.id), w, addDays(w, 6), t),
      f = c.o ? c.d / c.o : 0;
    return `<i class="${!c.o ? 'none' : f >= BUILT_AT ? 'good' : ''}" style="height:${c.o ? Math.max(8, Math.round(f * 100)) : 8}%" title="${esc('Week of ' + midDate(w) + ': ' + (c.o ? c.d + ' of ' + c.o : 'not set'))}"></i>`;
  }).join('')}</div>`;
}
// eslint-disable-next-line no-unused-vars -- drawn by the Progress tab in 05-plus.js
/* this week, every habit on one grid: the same seven marks a coach is shown for the habits they set, drawn
   here from the person's own days for all of them. Worked out on the device. */
function hbMyWeek(live) {
  const t = today(),
    week = weekStart(t),
    rows = live.filter(h => !h.from || h.from <= addDays(week, 6));
  if (!rows.length) return '';
  let d = 0,
    o = 0;
  const html = rows
    .map(h => {
      const ds = weekMarks(h, hbDates(h.id), week, t, P.hbz || [], hbHeld),
        wk = countBetween(h, hbDates(h.id), week, addDays(week, 6), t);
      d += wk.d;
      o += wk.o;
      return `<div class="hbg-r"><button class="hbg-n" data-act="hbPage" data-id="${esc(h.id)}"><b class="small">${esc(h.n)}</b><small class="muted">${esc(whenLabel(h))}</small></button>${hbCells(ds, week)}<span class="tn" data-l="Done">${wk.d} of ${wk.o}</span></div>`;
    })
    .join('');
  return `<section class="card stack" id="hbMyWeek"><div class="between"><h2>This week</h2><span class="tn muted">${d} of ${o} done</span></div><div class="hbg mine">${html}</div><div class="hb-key tiny muted"><span><i class="on"></i>Done</span><span><i class="miss"></i>Missed</span><span><i class="ice"></i>Freeze</span><span><i class="off"></i>Not a practise day, or still to come</span></div></section>`;
}
function viewHabits() {
  const t = today(),
    hs = allHabits(),
    live = hs.filter(h => !isOver(h, t)),
    past = hs.filter(h => isOver(h, t)),
    card = h => {
      const st = hbStats(h);
      return `<button class="card stack hb-card" data-act="hbPage" data-id="${esc(h.id)}"><div class="between" style="align-items:flex-start;gap:8px"><span class="grow" style="min-width:0"><b>${esc(h.n)}</b><small class="muted" style="display:block">${esc([h.src === 'coach' && hasCoach() ? CG.coach.coach_name : h.pkg || (h.src === 'me' ? 'Your own' : ''), whenLabel(h)].filter(Boolean).join(' · '))}</small></span>${isBuilt(h, hbDates(h.id), t) ? '<span class="pill good">Built</span>' : onHold(h, t) ? '<span class="pill">On hold</span>' : st.run >= (st.wk ? 2 : 3) ? `<span class="pill good tn">${st.run}${st.wk ? ' weeks' : ''} in a row</span>` : ''}</div>${hbWeeksStrip(h)}<div class="hb-tiles sm"><div><b class="tn">${st.run}</b><small>${st.wk ? 'weeks' : 'days'} in a row</small></div><div><b class="tn">${st.best}</b><small>best run</small></div><div><b class="tn">${st.four.o ? Math.round((st.four.d / st.four.o) * 100) + '%' : 'New'}</b><small>last 4 weeks</small></div></div></button>`;
    };
  if (!hs.length)
    return `<section class="card stack" id="hbNone"><h2>Habits</h2><p class="small muted">Small things to practise on the days you choose. Each day in a row builds a run, and seven in a row earns a streak freeze.</p><button class="btn sm" data-act="myHabitsEdit" style="align-self:flex-start">${ic('plus')} Add a habit</button></section>`;
  return `<section class="card" id="hbTop"><div class="between"><span class="row small" style="gap:8px"><span class="pill ice" style="white-space:nowrap;flex:none">${ic('snow')} ${P.fr || 0} of ${FREEZE_MAX}</span>Streak freezes</span><button class="link" data-act="hbFreezes">How they work</button></div></section>
  ${hbMyWeek(live)}
  <div class="hb-cards" id="hbCards">${live.map(card).join('')}</div>
  ${past.length ? `<div class="grp">Finished</div><div class="hb-cards">${past.map(card).join('')}</div>` : ''}
  <button class="link" data-act="myHabitsEdit" style="align-self:flex-start">${(P.habits || []).length ? 'Change your own habits' : 'Add a habit of your own'}</button>
  <p class="tiny muted">The eight bars are the last eight weeks: how many of your practise days you did in each. All of it is worked out on your device.</p>`;
}
A.hbFinSeen = ({ id }) => {
  P.hbf = { ...(P.hbf || {}), [id]: 1 };
  saveProfile();
  render();
};

/* ---------- setting habits: a list, and a short form for each ---------- */
let HF = null;
/** what makes a habit the habit it is, without whose it is or when: for the library and saved habits */
function hbBare(h) {
  const o = {};
  for (const k of ['n', 'why', 'k', 'amt', 'u', 'step', 'x', 'tod', 'days'])
    if (h[k] != null && h[k] !== '') o[k] = h[k];
  return o;
}
const hbIdFor = (pre, n) => pre + hashStr(n + ':' + Date.now());
function hbSub(h) {
  return [
    onHold(h, today()) ? 'on hold' : '',
    whenLabel(h),
    h.k === 'amt' ? hbNum(h.amt) + (h.u ? ' ' + h.u : '') + ' a day' : '',
    h.k === 'avoid' ? 'to keep away from' : '',
    h.tod ? TODS.find(x => x[0] === h.tod)[1].toLowerCase() : '',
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
  const many = HF.mode === 'many',
    coach = HF.mode === 'coach' || many,
    saved = coach ? CO.hlib || [] : [],
    area = HF.area || (saved.length ? 'mine' : HABIT_AREAS[0][0]),
    lib = [
      ...(area === 'mine' ? saved.map((h, i) => ({ ...h, at: 's' + i })) : []),
      ...HABIT_LIB.map((h, i) => ({ ...h, at: 'l' + i })).filter(h => h.area === area),
    ];
  b.innerHTML = `${
    HF.list.length
      ? `<div class="list">${HF.list
          .map(
            h =>
              `<div class="res"><button class="grow" data-act="hbEdit" data-id="${esc(h.id)}" style="text-align:left"><span class="n">${esc(h.n)}</span><span class="s">${esc(hbSub(h))}</span></button>${coach && h.from <= today() && !isOver(h, today()) ? `<button class="link" data-act="hbHold" data-id="${esc(h.id)}">${onHold(h, today()) ? 'Resume' : 'Hold'}</button>` : ''}<button class="link" data-act="hbDel" data-id="${esc(h.id)}">Remove</button></div>`,
          )
          .join('')}</div>`
      : `<p class="small muted">${many ? 'Add the habit once, then choose who gets it.' : coach ? 'Small things to practise on the days you choose. They show first on their To do today list, and each day in a row counts towards a run they see.' : 'Small things to tick off on the days you choose, shown on To do today.'}</p>`
  }
  ${HF.list.filter(h => !isOver(h, today())).length > 3 ? `<p class="tiny muted">Most people do best working on one or two habits at a time.</p>` : ''}
  <button class="btn sm ghost" data-act="hbNew" style="align-self:flex-start">${ic('plus')} Add a habit</button>
  <div class="stack" style="gap:8px" id="hbLib"><div class="tiny muted">${saved.length ? "Or start from your habits, or Ember's starters." : "Or start from Ember's starters."} Each one opens ready to change.</div><div class="chips">${[
    ...(saved.length ? [['mine', 'Your habits']] : []),
    ...HABIT_AREAS,
  ]
    .map(
      ([k, l]) =>
        `<button class="chip-b" data-act="hbArea" data-k="${k}" aria-pressed="${k === area ? 'true' : 'false'}">${l}</button>`,
    )
    .join('')}</div><div class="list">${lib
    .map(
      h =>
        `<button class="res" data-act="hbNew" data-at="${h.at}" data-n="${esc(h.n)}" style="text-align:left"><span class="grow"><span class="n">${esc(h.n)}</span><span class="s">${esc([h.auto || habitKind(h.n).auto ? 'Ticks itself' : h.k === 'amt' ? 'An amount' : h.k === 'wk' ? 'Times a week' : h.k === 'avoid' ? 'To keep away from' : '', h.why].filter(Boolean).join(' · '))}</span></span>${ic('plus')}</button>`,
    )
    .join('')}</div></div>`;
  if (many && HF.list.length) b.insertAdjacentHTML('afterbegin', hbManyPick());
  f.innerHTML = `<button class="btn" data-act="hbSave">${many ? 'Send' : coach ? 'Save and send' : 'Save'}</button>`;
}
function hbFormDraw() {
  const h = HF.ed,
    b = $('#hbBody'),
    f = $('#hbFoot');
  const lenNow = !h.to ? 0 : Math.round((Date.parse(h.to) - Date.parse(h.from || today())) / 864e5 + 1) / 7,
    oft = oftenOf(h);
  b.innerHTML = `${HF.next ? `<div class="banner" id="hfNext">${ic('flag')}<span>What usually follows "${esc(HF.next)}". Change anything, or go back and pick another.</span></div>` : ''}<label class="f">What to do<input class="inp" id="hfN" maxlength="80" value="${esc(h.n)}" placeholder="Eat a portion of protein at every meal" autocomplete="off"></label>
  <label class="f">Why, optional<input class="inp" id="hfW" maxlength="140" value="${esc(h.why || '')}" placeholder="Protein keeps you full and protects your muscle" autocomplete="off"></label>
  <div class="f">How it is counted<div class="chips" id="hfC">${[
    ['', 'A tick'],
    ['amt', 'An amount'],
    ['avoid', 'Keeping away'],
  ]
    .map(
      ([k, l]) =>
        `<button type="button" class="chip-b" data-act="hbKind" data-k="${k}" aria-pressed="${(h.k === 'wk' ? '' : h.k || '') === k ? 'true' : 'false'}">${l}</button>`,
    )
    .join('')}</div>${
    h.k === 'amt'
      ? `<div class="row" style="gap:8px;margin-top:8px"><label class="f" style="flex:1">Each day<input class="inp" id="hfAm" inputmode="decimal" value="${esc(h.amt || '')}" placeholder="8"></label><label class="f" style="flex:1.4">Of what<input class="inp" id="hfU" maxlength="12" value="${esc(h.u || '')}" placeholder="glasses" autocomplete="off"></label><label class="f" style="flex:1">One tap adds<input class="inp" id="hfS" inputmode="decimal" value="${esc(h.step || 1)}"></label></div><p class="tiny muted">${HF.mode === 'me' ? 'Tap it up through the day and watch the ring fill.' : 'They tap it up through the day and see a ring fill. You are told the days it was reached, not the amounts.'}</p>`
      : h.k === 'avoid'
        ? `<p class="tiny muted">Worded as what to keep away from, like "No phone in bed". ${HF.mode === 'me' ? 'Tick the day when it was kept.' : 'They tick the day when it was kept.'}</p>`
        : ''
  }</div>
  <div class="f" id="hfO">How often${
    h.k === 'amt' || h.k === 'avoid'
      ? ''
      : `<div class="tiny muted">Times a week</div><div class="chips" id="hfX">${[1, 2, 3, 4, 5, 6, 7].map(x => `<button type="button" class="chip-b" data-act="hbX" data-x="${x}" aria-pressed="${oft.x === x ? 'true' : 'false'}">${x}</button>`).join('')}</div>`
  }<div class="tiny muted">On which days</div><div class="chips" id="hfD">${DAY_SHORT.map((x, i) => `<button type="button" class="chip-b hf-d" data-act="hbDay" data-i="${i}" aria-pressed="${!h.days.length || h.days.includes(i) ? 'true' : 'false'}">${x}</button>`).join('')}</div><div class="row" style="gap:14px"><button class="link" data-act="hbDays" data-v="all">Every day</button><button class="link" data-act="hbDays" data-v="wk">Weekdays</button></div><p class="small" id="hfOft"></p></div>
  <div class="f">When in the day<div class="chips" id="hfT">${[['', 'Any time'], ...TODS].map(([k, l]) => `<button type="button" class="chip-b" data-act="hbTod" data-k="${k}" aria-pressed="${(h.tod || '') === k ? 'true' : 'false'}">${l}</button>`).join('')}</div></div>
  ${HF.mode === 'lib' ? `<div class="f">Area<div class="chips" id="hfAr">${HABIT_AREAS.map(([k, l]) => `<button type="button" class="chip-b" data-act="hbAr" data-k="${k}" aria-pressed="${(HF.area || '') === k ? 'true' : 'false'}">${l}</button>`).join('')}</div></div>` : `<label class="f">Starts<input class="inp" type="date" id="hfF" value="${esc(h.from || today())}"></label>`}
  <div class="f">${HF.mode === 'lib' ? 'Usual length' : 'For how long'}<div class="chips" id="hfL">${LENGTHS.map(w => `<button type="button" class="chip-b" data-act="hbLen" data-w="${w}" aria-pressed="${w === (LENGTHS.includes(lenNow) ? lenNow : 0) ? 'true' : 'false'}">${w ? w + (w === 1 ? ' week' : ' weeks') : 'Ongoing'}</button>`).join('')}</div></div>
  ${HF.mode === 'coach' || HF.mode === 'many' ? `<button class="chk" data-act="hbKeep" id="hfK" aria-pressed="false"><span class="tb"></span><span>Keep it in my saved habits, to use with others</span></button>` : ''}
  <p class="tiny muted" id="hfA">${!h.k && habitKind(h.n).auto ? 'This one ticks itself from what Ember already records.' : ''}</p>`;
  f.innerHTML = `<div class="row" style="gap:10px;width:100%"><button class="btn ghost" data-act="hbBack" style="flex:1">Back</button><button class="btn" data-act="hbDone" style="flex:1">Done</button></div>`;
  $('#hfN').addEventListener('input', e => {
    const a = $('#hfA');
    if (a)
      a.textContent = habitKind(/** @type {HTMLInputElement} */ (e.target).value).auto
        ? 'This one ticks itself from what Ember already records.'
        : '';
  });
  hbOftSync();
  if (!h.n) $('#hfN').focus();
}
/* How often: the times a week never outnumber the days, and the line under it says what was chosen.
   As many times as days is those days exactly; fewer is that many times on whichever of them suit. */
function hbOftRead() {
  const days = $$('#hfD .hf-d')
      .map((el, i) => (el.getAttribute('aria-pressed') === 'true' ? i : -1))
      .filter(i => i >= 0),
    p = $('#hfX [aria-pressed="true"]');
  return { days, x: p ? +(p.dataset.x || 7) : days.length };
}
function hbOftSync(fixed) {
  const { days } = hbOftRead(),
    n = days.length;
  let { x } = hbOftRead();
  if ($('#hfX')) {
    if (fixed || x > n) x = n;
    $$('#hfX .chip-b').forEach(el => {
      const v = +(el.dataset.x || 0);
      el.setAttribute('aria-pressed', String(v === x));
      el.toggleAttribute('disabled', v > n);
    });
  }
  const o = $('#hfOft');
  if (!o) return;
  if (!n) {
    o.textContent = 'Pick at least one day.';
    return;
  }
  const flex = $('#hfX') && x < n;
  o.textContent = flex
    ? whenLabel({ k: 'wk', x, days: n === 7 ? [] : days }) +
      (n === 7 ? ', on whichever days suit' : ', whichever of those suit') +
      '. The run counts weeks.'
    : (n === 7 ? 'Every day' : daysLabel(days)) + ', each week.';
}
A.hbNew = ({ n, why, at }) => {
  // from the library or the coach's saved habits: it opens with its kind, amount and time of day filled in
  const src = at ? (at[0] === 's' ? (CO.hlib || [])[+at.slice(1)] : HABIT_LIB[+at.slice(1)]) || {} : {},
    from = HF.from || today();
  HF.ed = {
    id: '',
    n: n || '',
    why: why || '',
    days: [],
    from,
    to: src.len ? endOf(from, src.len) : '',
    ...hbBare(src),
    ...(src.lid ? { lib: src.lid } : {}),
  };
  if (HF.next && !at) HF.next = null;
  hbDraw();
};
A.hbArea = ({ k }) => {
  HF.area = k;
  hbDraw();
};
/* what the form holds now, so a change of kind does not lose what was typed */
function hbFormRead() {
  const oft = hbOftRead(),
    wk = !!$('#hfX') && !$('#hfC [aria-pressed="true"]:not([data-k=""])') && oft.x < oft.days.length,
    val = id => ($(id) ? $(id).value : ''),
    press = sel => {
      const el = $(sel + ' [aria-pressed="true"]');
      return el ? el.dataset : {};
    };
  return {
    n: val('#hfN').trim(),
    why: val('#hfW').trim(),
    days: hbOftRead().days,
    from: /^\d{4}-\d{2}-\d{2}$/.test(val('#hfF')) ? val('#hfF') : today(),
    weeks: +(press('#hfL').w || 0),
    k: press('#hfC').k || (wk ? 'wk' : ''),
    tod: press('#hfT').k || '',
    ...($('#hfAm') ? { amt: num(val('#hfAm')), u: val('#hfU').trim(), step: num(val('#hfS')) || 1 } : {}),
    ...(wk ? { x: oft.x } : {}),
  };
}
A.hbKind = ({ k }) => {
  const { weeks, ...f } = hbFormRead();
  HF.ed = { ...HF.ed, ...f, to: endOf(f.from, weeks), k: k || (f.k === 'wk' ? 'wk' : '') };
  hbDraw();
};
A.hbX = (_, el) => {
  if (el.hasAttribute('disabled')) return;
  $$('#hfX .chip-b').forEach(b => b.setAttribute('aria-pressed', String(b === el)));
  hbOftSync();
};
A.hbTod = (_, el) => $$('#hfT .chip-b').forEach(b => b.setAttribute('aria-pressed', String(b === el)));
A.hbHold = ({ id }) => {
  HF.list = HF.list.map(h => (h.id === id ? cleanHabit(holdSet(h, !onHold(h, today()), today())) : h));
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
  if (HF.mode === 'lib') return closeSheet();
  HF.ed = null;
  HF.next = null;
  hbDraw();
};
/* while the times match the days, the habit is those days, and adding a day keeps it so */
const hbFixed = () => {
  const { x, days } = hbOftRead();
  return x >= days.length;
};
A.hbDay = (_, el) => {
  const fixed = hbFixed();
  el.setAttribute('aria-pressed', el.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
  hbOftSync(fixed);
};
A.hbDays = ({ v }) => {
  const fixed = hbFixed();
  $$('#hfD .hf-d').forEach((el, i) => el.setAttribute('aria-pressed', String(v === 'all' || i < 5)));
  hbOftSync(fixed);
};
A.hbLen = (_, el) => $$('#hfL .chip-b').forEach(b => b.setAttribute('aria-pressed', String(b === el)));
A.hbKeep = (_, el) => el.setAttribute('aria-pressed', el.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
A.hbDone = () => {
  const f = hbFormRead(),
    { n, days, from, weeks } = f;
  if (!n) return toast('Say what to do first.');
  if (!days.length) return toast('Pick at least one day.');
  if (f.k === 'amt' && !(f.amt > 0)) return toast('Say how much each day.');
  const old = HF.ed,
    h = cleanHabit({
      id: old.id || hbIdFor(HF.mode === 'me' ? 'm' : 'h', n),
      ...f,
      to: endOf(from, weeks),
      off: old.off,
      gaps: old.gaps,
      lib: old.lib,
      ...(f.k ? {} : habitKind(n)),
    });
  if (HF.mode === 'lib') return hlSave(h, weeks);
  if (HF.mode !== 'me' && $('#hfK') && $('#hfK').getAttribute('aria-pressed') === 'true') h.lib = hlKeep(h, weeks);
  HF.list = putIn(HF.list, h);
  HF.ed = null;
  HF.next = null;
  hbDraw();
};
A.hbSave = async () => {
  if (!HF) return;
  if (HF.mode === 'many') return hbManySend();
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

/* ---------- a coach's saved habits: from Settings, they open on the Habits page (08wi-habitdesk.js) ---------- */
A.coHabitLib = () => {
  HBV = 'mine';
  A.tab({ tab: 'hbs' });
};

/* ---------- a coach's dashboard: a run worth a word, a habit slipping ---------- */
function hbWins(c) {
  const { set, per } = hbFor(c);
  return Object.values(per)
    .map(x => ({ x, h: set.find(h => h.id === x.id) }))
    .filter(({ x, h }) => h && !x.w && WIN_RUNS.includes(x.r));
}
function hbSlipping(c) {
  const { set, per } = hbFor(c),
    hit = set.map(h => ({ h, x: per[h.id] })).find(({ h, x }) => hbState(h, x) === 'slip');
  return hit || null;
}

/* ---------- habits on the person's own calendar (07d-calendar.js) ----------
   A day ahead lists what is to practise; today and the days before say how many were done. A habit counted by
   the week shows the week's count on each of its days. With an account only: the device-only tests keep the
   prototype's calendar. */
/** the habits on a day: { t, sub, done, fut } or null */
// eslint-disable-next-line no-unused-vars -- drawn by renderCal and planView in 07d-calendar.js
function calHabits(k) {
  if (!guided()) return null;
  const tk = today(),
    hs = allHabits().filter(h => isDue(h, k));
  if (!hs.length) return null;
  const fixed = hs.filter(h => h.k !== 'wk'),
    flex = hs.filter(h => h.k === 'wk'),
    one = hs.length === 1 ? hs[0] : null;
  if (k > tk)
    return {
      t: one ? one.n : hs.length + ' habits',
      sub: one
        ? one.k === 'wk'
          ? one.x + (one.x === 1 ? ' time' : ' times') + ' this week'
          : 'To practise'
        : hs.map(h => h.n + (h.k === 'wk' ? ' (' + h.x + ' this week)' : '')).join(', '),
      done: false,
      fut: true,
    };
  const d = fixed.filter(h => hbDates(h.id).includes(k)).length,
    met = flex.filter(h => weekMet(h, hbDates(h.id), k)).length,
    parts = [
      fixed.length
        ? one
          ? d
            ? 'Done'
            : k === tk
              ? 'Not done yet'
              : 'Not done'
          : d + ' of ' + fixed.length + ' done'
        : '',
      ...flex.map(h => (one ? '' : h.n + ' ') + weekCount(h, hbDates(h.id), k) + ' of ' + h.x + ' this week'),
    ];
  return {
    t: one ? one.n : 'Habits',
    sub: parts.filter(Boolean).join(' · '),
    done: d === fixed.length && met === flex.length,
    fut: false,
  };
}
/* a day's habits in full: each one, how it stood, and its page */
A.hbDayOpen = ({ date }) => {
  const k = /^\d{4}-\d\d-\d\d$/.test(date || '') ? date : today(),
    tk = today(),
    hs = allHabits().filter(h => isDue(h, k));
  openSheet(
    `${sh(k === tk ? 'Habits today' : 'Habits, ' + longDate(k))}<div class="sheet-b" id="hbDay">${
      hs.length
        ? `<div class="list">${hs
            .map(h => {
              const wk = h.k === 'wk',
                on = hbDates(h.id).includes(k),
                st =
                  k > tk
                    ? wk
                      ? h.x + (h.x === 1 ? ' time' : ' times') + ' this week'
                      : 'To practise'
                    : wk
                      ? weekCount(h, hbDates(h.id), k) + ' of ' + h.x + ' this week'
                      : on
                        ? 'Done'
                        : (P.hbz || []).includes(k)
                          ? 'Covered by a streak freeze'
                          : k === tk
                            ? 'Not done yet'
                            : 'Not done';
              return `<button class="res" data-act="hbPage" data-id="${esc(h.id)}" style="text-align:left"><span class="grow"><span class="n">${esc(h.n)}</span><span class="s">${esc([st, h.src === 'coach' ? 'from your coach' : h.pkg || ''].filter(Boolean).join(' · '))}</span></span>${ic('chev-r')}</button>`;
            })
            .join('')}</div>`
        : `<p class="empty">No habits on this day.</p>`
    }${k === tk ? `<p class="tiny muted">Tick them on To do today.</p>` : ''}</div>`,
  );
};
