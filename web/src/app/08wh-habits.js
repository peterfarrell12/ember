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
     - round three, the daily check-in (December 2026): the week as seven rings at the top of To do today
       (ydStrip), Log my day, which goes through the day's habits a card at a time (ldOpen), and a habit that
       is a question: a number or a rating answered once a day (isAsk), kept on the day (d.hq) and by habit
       (P.hbv), with a line over 7, 30 or 90 days on its page
   What a coach is sent, for the habits the coach set, is counts, runs and which days of the week each was
   done (perHabit; owner's decision, 3 December 2026), and the answers to a number or a rating the coach
   asked for, never the amounts or the notes, and nothing of the person's own habits. The coach's side is
   in 08wi-habitdesk.js. */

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
  if (h.k === 'amt') return { v: (d.ha || {})[h.id] || 0, of: h.amt, u: h.u || '' };
  // linked to a figure Ember holds: water, steps, active minutes, sleep, protein, fibre (links.js)
  return h.auto ? linkProgress(h, hbFacts(d, h)) : null;
}
/* where a linked to-do's figure came from, or what to do when there is none yet: said on its row */
function hbLinkNote(h, d) {
  if (!h.auto) return '';
  if (hbWhoopHeld(h, d))
    return (
      "WHOOP's figures count here once you share Recovery with " + (hasCoach() ? CG.coach.coach_name : 'your coach')
    );
  const hist = P.hist[d.date] || {},
    typed = Array.isArray(hist.ty) ? hist.ty : [],
    f = h.auto === 'steps' ? 'st' : h.auto === 'sleep' ? 'sl' : '';
  if (!f) return '';
  if (!(hist[f] > 0)) return d.date === today() ? 'Tap to type ' + (f === 'st' ? 'them' : 'it') + ' in' : '';
  return typed.includes(f) ? 'Typed in' : 'From ' + (RD_SRC[rdSrcOf(hist)] || 'your watch');
}
let hbRecheckT = 0;
function hbRecheckSoon(wait = 2500) {
  clearTimeout(hbRecheckT);
  hbRecheckT = setTimeout(() => hbRecheck().catch(() => {}), wait);
}
/* the words on the button that goes there */
const hbLinkDo = h =>
  ({
    water: 'Add water',
    steps: 'Type your steps in',
    sleep: 'Type your sleep in',
    move: 'Add exercise',
    train: 'Go to Train',
    protein: 'Log food',
    fibre: 'Log food',
    log: 'Log food',
    weigh: 'Add a weigh-in',
    photo: 'Add a photo',
    ready: 'Do the check-in',
  })[h.auto] || 'Open';
/* a tap on a linked to-do goes to the thing that ticks it */
function hbLinkGo(h) {
  const go = {
    water: () => A.waterSheet(),
    steps: () => A.bodyType({}),
    sleep: () => A.bodyType({}),
    move: () => A.addExercise(),
    train: () => A.tab({ tab: 'train' }),
    protein: () => A.add({}),
    fibre: () => A.add({}),
    log: () => A.add({}),
    weigh: () => A.addWeight(),
    photo: () => A.phAdd({}),
    ready: () => A.ready(),
  }[h.auto];
  return go ? go() : toast('This one ticks itself when you do it.');
}
/* a glass of water from the row itself */
A.hbWater = async () => {
  await A.water({ n: 250 });
};
/* A watch, a check-in or a typed figure can reach a day without the day being saved again. Linked to-dos are
   looked at afresh: today through the usual way (so the run, the XP and the moment are had), and the six days
   before by adding the date where a target is now met. Nothing is ever unticked here. */
async function hbRecheck(days = 7) {
  if (!guided() || !P || !P.onboarded) return;
  const hs = allHabits().filter(h => h.auto);
  if (!hs.length) return;
  let changed = false,
    coach = false;
  for (let i = days - 1; i >= 0; i--) {
    const k = addDays(today(), -i),
      due = hs.filter(h => isDue(h, k) && !hbDates(h.id).includes(k));
    if (!due.length) continue;
    const d = await loadDay(k),
      met = due.filter(h => habitDone(h, d));
    if (!met.length) continue;
    if (i === 0) {
      commitDay(d);
      continue;
    }
    for (const h of met) {
      P.hbd = markDone(P.hbd, h.id, k, true);
      if (h.src !== 'me') coach = true;
    }
    changed = true;
  }
  if (!changed) return;
  saveProfile();
  if (coach && coached()) {
    clearTimeout(CG.wkLater);
    CG.wkLater = setTimeout(cgWeeksSend, 4000);
  }
  render();
}
const hbRing = f =>
  `<svg class="hb-ring" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5"/><circle class="v" cx="12" cy="12" r="10.5" stroke-dasharray="${(Math.max(0, Math.min(1, f)) * 65.97).toFixed(1)} 65.97" transform="rotate(-90 12 12)"/></svg>`;
/** the answer given on a day to a habit that is a question, or null */
const hbAnswer = (h, d) => (isAsk(h) ? cleanVal(h, ((d && d.hq) || {})[h.id]) : null);
/** an answer in words: "4 out of 5", "7.5 hours" */
const hbValText = (h, v) => (h.k === 'rate' ? v + ' out of 5' : hbNum(v) + (h.u ? ' ' + h.u : ''));
/** Keep, change or take away the answer for a day. It is kept on the day and, by habit, in the profile, so a
    line over the weeks can be drawn without opening every day. */
async function hbValPut(h, k, v) {
  const d = await loadDay(k),
    c = cleanVal(h, v),
    mine = { ...((P.hbv || {})[h.id] || {}) };
  d.hq = { ...(d.hq || {}) };
  if (c === null) {
    delete d.hq[h.id];
    delete mine[k];
  } else {
    d.hq[h.id] = c;
    mine[k] = c;
  }
  // the newest 120 answers of each are kept
  P.hbv = { ...(P.hbv || {}), [h.id]: Object.fromEntries(Object.entries(mine).sort().slice(-120)) };
  commitDay(d);
  if (CG.recent) CG.recent[d.date] = d;
  if (h.src !== 'me' && coached()) {
    clearTimeout(CG.wkLater);
    CG.wkLater = setTimeout(cgWeeksSend, 4000);
  }
  return d;
}
/** what a person with a coach is told about what the coach sees of their habits (drafted for the owner to check) */
function hbCoachLine() {
  return (
    'Your coach sees which days you did the habits they set, and how many in a row.' +
    (coachHabits().some(isAsk) ? ' They also see your answers to the numbers and ratings they ask for.' : '') +
    ' Your own habits and your notes stay with you.'
  );
}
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
  if (isAsk(h)) return A.ldOpen({ id, y }); // a question is answered, not ticked
  if (k > today()) return toast('This one can be ticked on the day.');
  // with an account a day closes: today, or yesterday until midday (the device-only tests keep any day)
  if (guided() && !canTick(k, today(), hbHour()))
    return toast(
      k === addDays(today(), -1)
        ? 'Yesterday could be ticked until midday.'
        : 'That day is closed. A day can be ticked until midday the next day.',
    );
  const d = await loadDay(k);
  if (h.auto && !(d.hb || {})[id]) {
    if (habitDone(h, d)) return toast('Done already: this one ticks itself.');
    // a tap opens the way to do it, today (with an account; the device-only tests keep the words)
    if (k === today() && (guided() || h.auto === 'weigh' || h.auto === 'photo')) return hbLinkGo(h);
    return toast('This one ticks itself when you do it.');
  }
  if (h.k === 'amt') {
    const cur = (d.ha || {})[id] || 0,
      next = Math.max(0, Math.round((cur + (by ? +by : h.step || 1)) * 10) / 10);
    if (!by && cur >= h.amt) return A.hbPage({ id });
    d.ha = { ...(d.ha || {}), [id]: next };
    if (!next) delete d.ha[id];
  } else {
    d.hb = { ...(d.hb || {}) };
    const on = !d.hb[id];
    for (const x of [h, ...(h.auto ? [] : habitTwins(allHabits(), h, k))]) {
      if (on) d.hb[x.id] = 1;
      else delete d.hb[x.id];
      if (d.hs) delete d.hs[x.id];
    }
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
    quick =
      r.quick && !r.done
        ? `<button class="todo-q tn" data-act="${esc(r.quick.act)}" aria-label="${esc(r.quick.say)}">${esc(r.quick.label)}</button>`
        : '',
    btn = `<button class="chk todo-r" data-act="${esc(r.act || '')}"${data} aria-pressed="${r.done ? 'true' : 'false'}">${box}<span class="grow">${esc(r.title)}${r.sub ? `<small class="muted">${esc(r.sub)}</small>` : ''}</span>${r.go ? ic('chev-r') : ''}</button>`;
  return r.page
    ? `<div class="todo-w">${btn}${quick}<button class="todo-i" data-act="hbPage" data-id="${esc(r.page)}" aria-label="About ${esc(r.title)}">${ic('chev-r')}</button></div>`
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
        ask = isAsk(h),
        ans = hbAnswer(h, d),
        sub = [
          h.pkg,
          ask
            ? ans !== null
              ? hbValText(h, ans)
              : h.k === 'rate'
                ? 'A rating out of 5'
                : 'A number' + (h.u ? ' in ' + h.u : '')
            : '',
          pr ? hbNum(pr.v) + ' of ' + hbNum(pr.of) + (pr.u ? ' ' + pr.u : '') : '',
          wk ? cnt + ' of ' + h.x + ' this week' : '',
          slipped
            ? 'Not today. Tomorrow is a new day.'
            : h.k === 'avoid' && !done
              ? 'Tick it when the day is kept'
              : '',
          h.why,
          // a linked to-do says where its figure came from; one with no figure to show says it ticks itself
          // (once: a coach's weigh-in or photo habit already says so in its reason)
          /^Ticks itself/.test(h.why || '')
            ? ''
            : h.auto && guided()
              ? hbLinkNote(h, d) || (pr ? '' : 'Ticks itself')
              : h.auto
                ? 'Ticks itself'
                : '',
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
        auto: !!h.auto,
        link: h.auto || '',
        ...(h.auto === 'water' && k === today() && guided()
          ? { quick: { act: 'hbWater', label: '+250 ml', say: 'Add a glass of water, 250 ml' } }
          : {}),
        page: guided() ? h.id : '',
        act: ask ? 'ldOpen' : met ? 'hbPage' : 'hbTick',
        data: { id: h.id },
      };
    });
}
/* yesterday's habits that can still be ticked, until midday */
function hbYesterday() {
  const y = addDays(today(), -1);
  if (hbHour() >= 12 || hbBreak(y) || (P.hbz || []).includes(y)) return [];
  return allHabits()
    .filter(h => isDue(h, y) && !h.auto && h.k !== 'amt' && !isAsk(h) && !hbDates(h.id).includes(y))
    .filter(h => h.k !== 'wk' || !weekMet(h, hbDates(h.id), y))
    .slice(0, 4);
}
function todoRows(k) {
  const d = S.days[k] || newDay(k),
    isT = k === today(),
    hs = allHabits(),
    rows = habitRows(
      // the same habit from the coach and from a package is one row, and one tick ticks both (habitsOnce)
      habitsOnce(
        hs.filter(h => h.src !== 'me'),
        k,
      ),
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
    // the coach's daily check-in, once answered today: ticked, with its run of days
    const dy = (P.co || {}).daily;
    if (coached() && dy && dy.form && dy.form.qs && dy.form.qs.length && P.dailySent === today()) {
      const run = dailyRun();
      rows.push({
        kind: 'form',
        title: dy.form.title || FORM_KINDS.daily,
        sub: 'Sent to ' + CG.coach.coach_name + (run > 1 ? ' · ' + run + ' days in a row' : ''),
        done: true,
        act: '',
      });
    }
    const sp = d.sp || {};
    if (coached())
      for (const s of suppFlat())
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
        sub: t.auto ? TASK_HOW[t.auto] || 'Ticks itself' : '',
        auto: !!t.auto,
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
/* opened by hand for now, whatever is kept: until the day or the tab changes */
let TODO_OPEN = false;
/* the two folds inside the card (what ticks itself, yesterday) stay as they were opened while the screen is
   redrawn, and start closed the next time the app is opened */
const TODO_PEEK = { self: false, y: false };
A.todoPeek = ({ k }) => {
  TODO_PEEK[k] = !TODO_PEEK[k];
  render();
};
A.todoFold = () => {
  const open = /** @type {HTMLElement | null} */ (document.querySelector('#todoFold'));
  const min = !!open && open.getAttribute('aria-expanded') === 'false';
  // unfolding a card that folded itself because all was done keeps nothing: tomorrow it is open again
  if (min && P.todoMin == null) TODO_OPEN = true;
  else {
    TODO_OPEN = false;
    P.todoMin = min ? 0 : 1;
    saveProfile();
  }
  render();
};
/* folded by the person's own hand (a card that folded itself has nothing left in it) */
const todoMinNow = () => !!P.todoMin && !TODO_OPEN;
function todoCard() {
  if (!guided() || S.date > today()) return '';
  // what the coach put on the day ticks itself from what was logged, before the rows are drawn
  if (calMine().length) calSweep();
  const k = S.date,
    rows = todoRows(k),
    fin = hbFinished(),
    hasCo = rows.some(r => r.kind === 'habit') && coachHabits().some(h => isDue(h, k));
  const yest = k === today() ? hbYesterday() : [];
  // nothing set yet: one quiet card with the two ways to start, so the list can be found (today only)
  if (!rows.length && !fin.length && !yest.length)
    return mineOn() && k === today() && !P.todoMin
      ? `<section class="card stack" id="todo" data-tour="today.todo"><div class="between"><h2>To do today</h2></div><p class="small muted">Nothing set yet. Link a to-do to your steps, water or training and it ticks itself.</p><div class="row" style="gap:16px;flex-wrap:wrap"><button class="link" data-act="tgOpen" id="tgStart">Set daily targets</button><button class="link" data-act="myHabitsEdit">Add a habit of your own</button></div></section>`
      : '';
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
    // what is left is in labelled groups, so that habits are found at a glance (owner's request, December
    // 2026): Habits (by morning, afternoon and evening when any has a time of day), then what the coach set
    // for the day, then the person's own tasks. What Ember ticks by itself folds under one quiet line.
    // a to-do linked to a figure shows that figure, in a group of its own (Targets); what else ticks itself
    // (a daily task) still folds under one quiet line
    targets = left.filter(r => r.auto && r.kind === 'habit'),
    hand = left.filter(r => !r.auto),
    self = left.filter(r => r.auto && r.kind !== 'habit'),
    habits = hand.filter(r => r.kind === 'habit'),
    tasks = hand.filter(r => r.kind === 'task'),
    other = hand.filter(r => r.kind !== 'habit' && r.kind !== 'task'),
    byTod = habits.some(r => r.tod),
    gh = (label, extra = '') => `<div class="todo-gh"><b>${label}</b>${extra}</div>`,
    edit = mineOn() ? `<button class="link" data-act="myHabitsEdit">Add or change</button>` : '',
    groups =
      (habits.length
        ? gh('Habits', edit) +
          (byTod
            ? [...TODS, ['', 'Any time']]
                .map(([t, label]) => {
                  const rs = habits.filter(r => (r.tod || '') === t);
                  return rs.length ? `<div class="todo-g tiny muted">${label}</div>${rs.map(todoRow).join('')}` : '';
                })
                .join('')
            : habits.map(todoRow).join(''))
        : '') +
      (targets.length
        ? `<div id="todoTg">${gh('Targets', mineOn() ? `<button class="link" data-act="tgOpen">Set targets</button>` : '')}${targets.map(todoRow).join('')}</div>`
        : '') +
      (other.length
        ? gh(hasCoach() ? 'From ' + esc(CG.coach.coach_name) : 'Also today') + other.map(todoRow).join('')
        : '') +
      (tasks.length
        ? gh(other.length || !hasCoach() ? 'Your tasks' : 'Also today') + tasks.map(todoRow).join('')
        : '') +
      (self.length
        ? hand.length || targets.length
          ? `<details class="todo-self" id="todoSelf"${TODO_PEEK.self ? ' open' : ''}><summary class="small muted" data-act="todoPeek" data-k="self">Ember ticks these for you<span class="tn">${self.length}</span></summary>${self.map(todoRow).join('')}</details>`
          : self.map(todoRow).join('')
        : ''),
    // Log my day: for anything there is to tick or answer by hand, today or (until midday) yesterday
    canLog = k === today() && (ldList(k).length > 0 || yest.length > 0),
    yBox = yest.length
      ? `<details class="todo-y" id="todoY"${TODO_PEEK.y ? ' open' : ''}><summary class="small muted" data-act="todoPeek" data-k="y">Yesterday, open until midday<span class="tn">${yest.length}</span></summary>${yest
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
          .join('')}</details>`
      : '',
    // the whole card folds to one line. It stays the way the person left it (P.todoMin), and folds itself once
    // everything is ticked, unless there is something to read or yesterday is still open
    quiet = rows.length > 0 && !left.length && !fins && !yest.length,
    min = P.todoMin != null ? !!P.todoMin && !TODO_OPEN : quiet && !TODO_OPEN,
    said = [
      habits.length ? habits.length + (habits.length === 1 ? ' habit' : ' habits') : '',
      targets.length ? targets.length + (targets.length === 1 ? ' target' : ' targets') : '',
      other.length ? other.length + (hasCoach() ? ' from ' + esc(CG.coach.coach_name) : ' more') : '',
      tasks.length ? tasks.length + (tasks.length === 1 ? ' task' : ' tasks') : '',
      self.length ? self.length + ' that tick themselves' : '',
      yest.length ? yest.length + ' from yesterday' : '',
    ].filter(Boolean),
    fold = `<button class="icon-btn todo-f" data-act="todoFold" id="todoFold" aria-expanded="${!min}" aria-label="${min ? 'Show' : 'Fold'} To do today">${ic('chev-r')}</button>`,
    head = `<div class="between"><h2>${k === today() ? 'To do today' : 'To do, ' + midDate(k)}</h2><span class="row" style="gap:8px">${anyHabit ? `<button class="pill ice" data-act="hbFreezes" id="hbFr" aria-label="Streak freezes: ${P.fr || 0} of ${FREEZE_MAX}">${ic('snow')} ${P.fr || 0}</button>` : ''}${rows.length ? `<span class="muted small tn">${done.length} of ${rows.length} done</span>` : ''}${fold}</span></div>`;
  if (min)
    return `<section class="card stack min" id="todo" data-tour="today.todo">${head}<button class="todo-min small" data-act="todoFold">${said.length ? said.join(', ') + ' to do' : rows.length ? 'All done for ' + (k === today() ? 'today' : 'the day') + '.' : 'Nothing set for the day.'}</button></section>`;
  return `<section class="card stack" id="todo" data-tour="today.todo">${head}${k === today() ? ydStrip(canLog) : ''}${fins}${
    left.length
      ? groups
      : rows.length
        ? `<p class="small muted">All done for ${k === today() ? 'today' : 'the day'}.</p>`
        : ''
  }${yBox}${done.length ? `<details class="todo-done"${left.length ? '' : ' open'}><summary class="small muted">${done.length} done</summary>${done.map(todoRow).join('')}</details>` : ''}${
    hasCo ? `<p class="tiny muted" id="todoCo">${hbCoachLine()}</p>` : ''
  }${mineOn() ? `<div class="row" style="gap:16px;flex-wrap:wrap">${habits.length ? '' : `<button class="link" data-act="myHabitsEdit">${(P.habits || []).length ? 'Change your habits' : 'Add a habit of your own'}</button>`}${targets.length ? '' : `<button class="link" data-act="tgOpen">Set daily targets</button>`}${anyHabit ? `<button class="link" data-act="hbView">How your habits are going</button>` : ''}</div>` : ''}</section>`;
}
/* ---------- the week on Today: Monday to Sunday as seven rings ---------- */
function ydStrip(canLog) {
  const hs = allHabits();
  if (!hs.length) return '';
  const t = today(),
    rings = dayRings(hs, P.hbd || {}, weekStart(t), t, P.hbz || []),
    say =
      'This week: ' +
      rings
        .filter(r => !r.fut && r.o)
        .map(r => longDay(r.k) + ' ' + r.d + ' of ' + r.o)
        .join(', ');
  return `<div class="yd" id="ydWeek"><div class="yd-w" role="img" aria-label="${esc(say)}">${rings
    .map((r, i) => {
      const none = r.fut || !r.o,
        full = !none && r.d >= r.o,
        cls = r.fut
          ? 'fut'
          : !r.o
            ? 'off'
            : full
              ? 'full'
              : r.ice
                ? 'ice'
                : r.k < t && !r.d && !hbHeld(r.k)
                  ? 'miss'
                  : '';
      return `<span class="yd-d ${cls}${r.k === t ? ' now' : ''}"><span class="yd-r">${hbRing(none ? 0 : r.d / r.o)}${full ? ic('check') : r.ice ? ic('snow') : `<b class="tn">${none ? '' : r.d}</b>`}</span><small>${DAY_SHORT[i][0]}</small></span>`;
    })
    .join('')}</div>${canLog ? `<button class="btn sm" data-act="ldOpen" id="ldGo">Log my day</button>` : ''}</div>`;
}

/* ---------- Log my day: the day's habits a card at a time ----------
   Everything there is to tick or answer by hand on a day, in the order of the day, then the daily pulse if
   it is asked for. Each card writes to the diary exactly as the list does, so the two never disagree; what
   Ember ticks by itself is left out and said at the end. Today, or yesterday until midday. */
let LD = null;
const LD_ORDER = { am: 0, pm: 1, eve: 2, '': 3 };
function ldList(k) {
  return allHabits()
    .filter(h => isDue(h, k) && !h.auto)
    .filter(h => h.k !== 'wk' || hbDates(h.id).includes(k) || !weekMet(h, hbDates(h.id), k))
    .map((h, i) => ({ h, i }))
    .sort((a, b) => LD_ORDER[a.h.tod || ''] - LD_ORDER[b.h.tod || ''] || a.i - b.i)
    .map(x => x.h);
}
const ldSteps = () => [...LD.list, ...(LD.pulse ? [{ pulse: 1, id: '~pulse' }] : [])];
const ldNow = () => (LD && !LD.end ? ldSteps()[LD.i] : null);
const ldSettled = (h, d) =>
  h.pulse ? PULSE.every(([x]) => (d.pu || {})[x]) : habitDone(h, d) || (h.k === 'avoid' && !!(d.hs || {})[h.id]);
/* may yesterday still be logged: until midday, unless it was a break or a freeze has already covered it */
function ldYOk() {
  const y = addDays(today(), -1);
  return hbHour() < 12 && !hbBreak(y) && !(P.hbz || []).includes(y) && ldList(y).length > 0;
}
const ldFrom = h =>
  h.src === 'coach' && hasCoach() ? 'From ' + CG.coach.coach_name : h.pkg ? h.pkg : h.src === 'me' ? 'Your own' : '';
async function ldStart(k, id) {
  const d = await loadDay(k);
  LD = { k, d, list: ldList(k), pulse: k === today() && pulseOn() && !LENS, i: 0, end: false };
  const steps = ldSteps(),
    at = id ? steps.findIndex(h => h.id === id) : steps.findIndex(h => !ldSettled(h, d));
  LD.i = Math.max(0, at);
}
A.ldOpen = async ({ id, y } = {}) => {
  if (!guided()) return;
  const t = today();
  await ldStart(y && canTick(addDays(t, -1), t, hbHour()) ? addDays(t, -1) : t, id);
  if (!ldSteps().length) {
    LD = null;
    return toast('Nothing to log by hand today.');
  }
  openSheet(`${sh('Log my day')}<div class="sheet-b" id="ld"></div>`, true);
  ldDraw();
};
/* one habit as a card. pv draws it as a picture of itself, for a coach writing the habit: nothing in it acts */
function ldCard(h, d, k, from, pv) {
  const a = n => (pv ? 'tabindex="-1"' : `data-act="${n}"`),
    done = !pv && habitDone(h, d),
    slipped = !pv && h.k === 'avoid' && !!(d.hs || {})[h.id],
    run = pv ? 0 : runOf(h, hbDates(h.id), k, hbHeld),
    ans = pv ? null : hbAnswer(h, d),
    pr = h.k === 'amt' ? { v: pv ? 0 : (d.ha || {})[h.id] || 0, of: h.amt, u: h.u || '' } : null,
    day = k === today() ? 'today' : 'yesterday',
    two = (yes, no) =>
      `<div class="ld-two"><button class="btn ghost" ${a('ldSet')} data-v="0" aria-pressed="${slipped}">${no}</button><button class="btn" ${a('ldSet')} data-v="1" aria-pressed="${done}">${ic('check')} ${yes}</button></div><p class="tiny muted ld-sw">Or swipe: right for ${yes.toLowerCase()}, left for not ${day}.</p>`,
    body =
      h.k === 'rate'
        ? `<div class="opts scale ld-rate" data-many="0">${[1, 2, 3, 4, 5].map(n => `<button type="button" ${a('ldVal')} data-v="${n}" aria-pressed="${ans === n}">${n}</button>`).join('')}</div><div class="between tiny muted"><span>1 is low</span><span>5 is high</span></div>`
        : h.k === 'num'
          ? `<div class="ld-num"><input class="inp"${pv ? ' disabled' : ' id="ldN"'} inputmode="decimal" autocomplete="off" value="${ans === null ? '' : ans}" placeholder="0" aria-label="${esc(h.n)}">${h.u ? `<span class="muted">${esc(h.u)}</span>` : ''}</div><button class="btn" ${a('ldNum')}>Save</button>`
          : pr
            ? `<div class="hb-amt"><button class="btn ghost sm" ${a('ldAmt')} data-by="${-(h.step || 1)}" aria-label="Less" ${pr.v <= 0 ? 'disabled' : ''}>${ic('minus')}</button><div class="grow" style="text-align:center"><b class="tn" style="font-size:26px">${hbNum(pr.v)}</b> <span class="muted">of ${hbNum(pr.of)} ${esc(pr.u)}</span><div class="bar ${done ? 'good' : ''}" style="margin-top:6px"><i style="width:${Math.min(100, Math.round((pr.v / pr.of) * 100))}%"></i></div></div><button class="btn sm" ${a('ldAmt')} data-by="${h.step || 1}" aria-label="More">${ic('plus')}</button></div><button class="btn" ${a('ldStep')} data-by="1">${done ? 'Reached. Next' : 'Next'}</button>`
            : h.k === 'avoid'
              ? two('Kept', 'Not ' + day)
              : two('Done', 'Not ' + day),
    meta = [
      from,
      whenLabel(h),
      h.k === 'wk' && !pv ? weekCount(h, hbDates(h.id), k) + ' of ' + h.x + ' this week' : '',
      run > 1 ? runWords(run, h.k === 'wk') : '',
    ].filter(Boolean),
    note = !isAsk(h)
      ? ''
      : pv || (h.src !== 'me' && hasCoach())
        ? `<p class="tiny muted">Your answer goes to ${pv ? 'your coach' : esc(CG.coach.coach_name)}.</p>`
        : h.src === 'me'
          ? `<p class="tiny muted">Kept in your diary. Only you see it.</p>`
          : '';
  return `<div class="ld-card${pv ? ' pv' : ''}"${pv ? ' aria-hidden="true"' : ''}><div class="tiny muted ld-from">${esc(meta.join(' · '))}</div><h2>${esc(h.n)}</h2>${h.why ? `<p class="small ld-why">${esc(h.why)}</p>` : ''}${body}${note}</div>`;
}
function ldPulseCard() {
  const pu = LD.d.pu || {};
  return `<div class="ld-card"><div class="tiny muted ld-from">${pulseCoach() ? 'For your coach, ' + esc(CG.coach.coach_name) : 'For you'}</div><h2>How are you today?</h2>${PULSE.map(
    ([k, l]) =>
      `<div class="f">${l}<div class="opts scale" data-many="0">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-act="ldPulse" data-k="${k}" data-n="${n}" aria-pressed="${pu[k] === n}">${n}</button>`).join('')}</div></div>`,
  ).join('')}<p class="tiny muted">1 is low, 5 is high. ${pulseSay()}</p></div>`;
}
/* the last screen: the day is logged, the run that stands, the next milestone, and any freeze used */
function ldEndHtml() {
  const k = LD.k,
    t = today(),
    y = k !== t,
    on = h => hbDates(h.id).includes(k),
    due = allHabits().filter(h => isDue(h, k)),
    asked = due.filter(h => h.k !== 'wk' || on(h) || !weekMet(h, hbDates(h.id), k)),
    d = asked.filter(on).length,
    top = due
      .filter(h => h.k !== 'wk' && on(h))
      .map(h => ({ h, r: runOf(h, hbDates(h.id), k, hbHeld) }))
      .sort((a, b) => b.r - a.r)[0],
    self = due.filter(h => h.auto && !on(h)),
    ice = (P.hbz || []).filter(z => z >= weekStart(t)).sort(),
    lines = [];
  if (top && top.r > 0) {
    const left = nextMilestone(top.r) - top.r;
    lines.push([
      'flame',
      runWords(top.r) + ' on ' + top.h.n + '.',
      left + (left === 1 ? ' more day' : ' more days') + ' to ' + nextMilestone(top.r) + ' in a row.',
    ]);
  }
  if (ice.length)
    lines.push([
      'snow',
      'A streak freeze covered ' + ice.map(longDay).join(' and ') + '.',
      (P.fr || 0) + ' of ' + FREEZE_MAX + ' ready to use.',
    ]);
  else
    lines.push([
      'snow',
      (P.fr || 0) + ' of ' + FREEZE_MAX + ' streak freezes ready.',
      'One covers a practise day you miss, so a run carries on.',
    ]);
  if (self.length)
    lines.push([
      'bolt',
      self.length === 1 ? 'One more ticks itself.' : self.length + ' more tick themselves.',
      self.map(h => h.n).join(', '),
    ]);
  return `<div class="ld-end" id="ldEnd"><span class="ld-big">${hbRing(asked.length ? d / asked.length : 1)}<b class="tn">${asked.length ? d : ic('check')}</b></span><h2>${y ? 'Yesterday' : 'Today'} is logged</h2><p class="muted" id="ldSum">${asked.length ? d + ' of ' + asked.length + ' done' + (d < asked.length && !y ? '. The rest can still be ticked today.' : '.') : 'Your answers are kept.'}</p><div class="ld-lines">${lines
    .map(
      ([i, a, b]) =>
        `<div class="ld-l">${ic(i)}<span><b class="small">${esc(a)}</b><small class="muted">${esc(b)}</small></span></div>`,
    )
    .join(
      '',
    )}</div>${hasCoach() && due.some(h => h.src !== 'me') ? `<p class="tiny muted">${hbCoachLine()}</p>` : ''}<div class="ld-two"><button class="btn ghost" data-act="ldStep" data-by="-1">Back</button><button class="btn" data-act="ldClose" id="ldDone">Done</button></div>${
    y
      ? `<button class="link" data-act="ldDay" data-y="">Now log today</button>`
      : ldYOk() && hbYesterday().length
        ? `<button class="link" data-act="ldDay" data-y="1">Yesterday is open until midday. Log it too</button>`
        : ''
  }</div>`;
}
function ldDraw() {
  const el = $('#ld');
  if (!el || !LD) return;
  const steps = ldSteps(),
    y = LD.k !== today(),
    seg =
      y || ldYOk()
        ? `<div class="seg sm" id="ldDay"><button data-act="ldDay" data-y="" aria-pressed="${!y}">Today</button><button data-act="ldDay" data-y="1" aria-pressed="${y}">Yesterday</button></div>`
        : '',
    dots = `<div class="ld-dots" aria-hidden="true">${steps.map((h, i) => `<i class="${i === LD.i && !LD.end ? 'now' : ''}${ldSettled(h, LD.d) ? ' on' : ''}"></i>`).join('')}</div>`;
  if (LD.end || !steps.length) {
    el.innerHTML = `${seg}${dots}${ldEndHtml()}`;
    return;
  }
  const h = steps[LD.i];
  el.innerHTML = `${seg}<div class="between small muted"><span id="ldAt">${LD.i + 1} of ${steps.length}</span><span>${y ? 'Yesterday, open until midday' : 'Today'}</span></div>${dots}${h.pulse ? ldPulseCard() : ldCard(h, LD.d, LD.k, ldFrom(h))}<div class="between ld-nav"><button class="link" data-act="ldStep" data-by="-1" ${LD.i ? '' : 'disabled'}>Back</button><button class="link" data-act="ldStep" data-by="1" id="ldSkip">${ldSettled(h, LD.d) ? 'Next' : 'Skip'}</button></div>`;
  ldSwipe(/** @type {HTMLElement} */ (el.querySelector('.ld-card')), h);
  const n = $('#ldN');
  if (n)
    n.addEventListener('keydown', e => {
      if (/** @type {KeyboardEvent} */ (e).key === 'Enter') A.ldNum();
    });
}
/* a tick card can be swiped: right for done, left for not today */
function ldSwipe(card, h) {
  if (!card || h.pulse || isAsk(h) || h.k === 'amt') return;
  let x0 = null;
  card.addEventListener(
    'touchstart',
    e => {
      x0 = e.touches[0].clientX;
    },
    { passive: true },
  );
  card.addEventListener(
    'touchmove',
    e => {
      if (x0 === null) return;
      card.style.transform = `translateX(${Math.max(-90, Math.min(90, e.touches[0].clientX - x0)) / 2}px)`;
    },
    { passive: true },
  );
  card.addEventListener('touchend', e => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    card.style.transform = '';
    if (Math.abs(dx) > 70) A.ldSet({ v: dx > 0 ? '1' : '0' });
  });
}
function ldGo(by) {
  const n = ldSteps().length;
  if (LD.end) {
    LD.end = false;
    LD.i = Math.max(0, n - 1);
  } else {
    LD.i += by;
    if (LD.i >= n) {
      LD.end = true;
      LD.i = n - 1;
    }
    if (LD.i < 0) LD.i = 0;
  }
  ldDraw();
}
/* a day closes: today, or yesterday until midday */
function ldOpenDay() {
  if (canTick(LD.k, today(), hbHour())) return true;
  toast('Yesterday could be ticked until midday.');
  return false;
}
async function ldWrite(fn) {
  const d = await loadDay(LD.k);
  fn(d);
  commitDay(d);
  if (CG.recent) CG.recent[d.date] = d;
  LD.d = d;
}
A.ldSet = async ({ v }) => {
  const h = ldNow();
  if (!h || h.pulse || isAsk(h) || h.k === 'amt' || !ldOpenDay()) return;
  await ldWrite(d => {
    d.hb = { ...(d.hb || {}) };
    if (v === '1') {
      d.hb[h.id] = 1;
      if (d.hs) delete d.hs[h.id];
    } else {
      delete d.hb[h.id];
      if (h.k === 'avoid') d.hs = { ...(d.hs || {}), [h.id]: 1 };
    }
  });
  if (LD) ldGo(1);
};
A.ldAmt = async ({ by }) => {
  const h = ldNow();
  if (!h || h.k !== 'amt' || !ldOpenDay()) return;
  await ldWrite(d => {
    const next = Math.max(0, Math.round((((d.ha || {})[h.id] || 0) + +by) * 10) / 10);
    d.ha = { ...(d.ha || {}), [h.id]: next };
    if (!next) delete d.ha[h.id];
  });
  ldDraw();
};
A.ldVal = async ({ v }) => {
  const h = ldNow();
  if (!h || !isAsk(h) || !ldOpenDay()) return;
  // the same answer tapped again takes it away
  const off = hbAnswer(h, LD.d) === +v;
  LD.d = await hbValPut(h, LD.k, off ? null : v);
  if (off) ldDraw();
  else ldGo(1);
};
A.ldNum = async () => {
  const h = ldNow(),
    el = $('#ldN');
  if (!h || !el || !ldOpenDay()) return;
  const raw = el.value.trim();
  if (!raw && hbAnswer(h, LD.d) === null) return toast('Type a number, or skip this one.');
  if (raw && cleanVal(h, raw) === null) return toast('That does not look like a number.');
  LD.d = await hbValPut(h, LD.k, raw || null);
  if (raw) ldGo(1);
  else ldDraw();
};
A.ldPulse = async ({ k, n }) => {
  if (!LD || !PULSE.some(([x]) => x === k)) return;
  await ldWrite(d => {
    d.pu = { ...(d.pu || {}), [k]: clamp(+n, 1, 5) };
  });
  if (PULSE.every(([x]) => LD.d.pu[x])) {
    S.puEdit = false;
    return ldGo(1);
  }
  ldDraw();
};
A.ldStep = ({ by }) => LD && ldGo(+by || 1);
A.ldDay = async ({ y }) => {
  const t = today();
  if (y && !ldYOk()) return toast('Yesterday could be ticked until midday.');
  await ldStart(y ? addDays(t, -1) : t);
  ldDraw();
};
A.ldClose = () => {
  LD = null;
  closeSheet();
  render();
};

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
/* a number or a rating on its page: today's answer, and the answers as a line over 7, 30 or 90 days with
   where it started, the average and the newest */
let HPR = 30;
function hbAskBlock(h, d) {
  const t = today(),
    ans = hbAnswer(h, d),
    vals = (P.hbv || {})[h.id] || {},
    days = Array.from({ length: HPR }, (_, i) => addDays(t, i - HPR + 1)),
    list = days.map(k => cleanVal(h, vals[k])),
    st = valStats(list),
    show = v => (v === null ? '–' : hbNum(v)),
    input = !isDue(h, t)
      ? ''
      : h.k === 'rate'
        ? `<div class="f">Today<div class="opts scale" data-many="0" id="hbAns">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-act="hbAns" data-id="${esc(h.id)}" data-v="${n}" aria-pressed="${ans === n}">${n}</button>`).join('')}</div></div>`
        : `<label class="f">Today<span class="ld-num"><input class="inp" id="hbAnsN" inputmode="decimal" autocomplete="off" value="${ans === null ? '' : ans}" placeholder="0">${h.u ? `<span class="muted">${esc(h.u)}</span>` : ''}<button type="button" class="btn sm" data-act="hbAnsNum" data-id="${esc(h.id)}">Save</button></span></label>`;
  return `${input}<div class="stack hb-val" id="hbVal"><div class="between" style="gap:8px;flex-wrap:wrap"><b class="small">${h.k === 'rate' ? 'Your ratings' : 'Your numbers'}</b><div class="seg sm" id="hbRange">${[7, 30, 90].map(n => `<button data-act="hbRange" data-n="${n}" aria-pressed="${HPR === n}">${n} days</button>`).join('')}</div></div><div class="hb-tiles"><div><b class="tn">${show(st.first)}</b><small>start</small></div><div><b class="tn">${show(st.avg)}</b><small>average</small></div><div><b class="tn">${show(st.last)}</b><small>latest</small></div></div>${
    st.n >= 2
      ? chBox(
          chLine(list, {
            ...(h.k === 'rate' ? { min: 1, max: 5 } : {}),
            dots: st.n < 15,
            h: 110,
            tone: 'good',
            say: `${st.n} answers over ${HPR} days: started at ${show(st.first)}, average ${show(st.avg)}, latest ${show(st.last)}`,
            labels: [shortDate(days[0]), shortDate(t)],
          }),
        )
      : `<p class="small muted">${st.n ? 'One answer so far. The line starts with the second.' : 'Answer it for a few days and a line shows here.'}</p>`
  }</div>`;
}
A.hbAns = async ({ id, v }) => {
  const h = allHabits().find(x => x.id === id);
  if (!h || !isAsk(h)) return;
  const d = await loadDay(today());
  await hbValPut(h, today(), hbAnswer(h, d) === +v ? null : v);
  hbPageDraw();
};
A.hbAnsNum = async ({ id }) => {
  const h = allHabits().find(x => x.id === id),
    el = $('#hbAnsN');
  if (!h || !el) return;
  const raw = el.value.trim();
  if (raw && cleanVal(h, raw) === null) return toast('That does not look like a number.');
  await hbValPut(h, today(), raw || null);
  hbPageDraw();
  toast(raw ? 'Saved' : 'Removed');
};
A.hbRange = ({ n }) => {
  HPR = [7, 30, 90].includes(+n) ? +n : 30;
  hbPageDraw();
};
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
  el.innerHTML = `<div class="stack" style="gap:4px"><h2 style="margin:0">${esc(h.n)}</h2><div class="small muted">${esc([from, whenLabel(h), h.tod ? TODS.find(x => x[0] === h.tod)[1] : '', h.to ? 'until ' + midDate(h.to) : 'ongoing', h.auto ? linkSays(h) || 'ticks itself' : ''].filter(Boolean).join(' · '))}</div>${h.why ? `<p class="small" style="margin:6px 0 0">${esc(h.why)}</p>` : ''}</div>
  ${h.src === 'coach' ? cmtNotes('hb', h.id) : ''}
  <div class="hb-tiles"><div><b class="tn">${st.run}</b><small>${st.run === 1 ? unit.replace(/s$/, '') : unit} in a row</small></div><div><b class="tn">${st.best}</b><small>best run</small></div><div><b class="tn">${st.four.o ? Math.round((st.four.d / st.four.o) * 100) + '%' : 'New'}</b><small>last 4 weeks</small></div></div>
  ${
    isAsk(h)
      ? hbAskBlock(h, d)
      : isDue(h, t) && h.k === 'amt'
        ? `<div class="hb-amt"><button class="btn ghost sm" data-act="hbTick" data-id="${esc(h.id)}" data-by="${-(h.step || 1)}" aria-label="Less" ${pr.v <= 0 ? 'disabled' : ''}>${ic('minus')}</button><div class="grow" style="text-align:center"><b class="tn" style="font-size:22px">${hbNum(pr.v)}</b> <span class="muted">of ${hbNum(pr.of)} ${esc(pr.u)} today</span><div class="bar ${done ? 'good' : ''}" style="margin-top:6px"><i style="width:${Math.min(100, Math.round((pr.v / pr.of) * 100))}%"></i></div></div><button class="btn sm" data-act="hbTick" data-id="${esc(h.id)}" data-by="${h.step || 1}" aria-label="More">${ic('plus')}</button></div>`
        : isDue(h, t) && !h.auto
          ? `<div class="row" style="gap:10px;flex-wrap:wrap"><button class="btn sm ${done ? 'ghost' : ''}" data-act="hbTick" data-id="${esc(h.id)}">${ic('check')} ${done ? 'Done today. Undo' : h.k === 'avoid' ? 'Mark today kept' : 'Mark today done'}</button>${h.k === 'avoid' && !done && !(d.hs || {})[h.id] ? `<button class="link" data-act="hbSlip" data-id="${esc(h.id)}">Not today</button>` : ''}</div>`
          : pr
            ? `<div class="small" id="hbLk">${hbNum(pr.v)} of ${hbNum(pr.of)} ${esc(pr.u)} today. This one ticks itself.${hbLinkNote(h, d) ? ' ' + esc(hbLinkNote(h, d)) + '.' : ''}<div class="bar ${done ? 'good' : ''}" style="margin-top:6px"><i style="width:${Math.min(100, Math.round((pr.v / pr.of) * 100))}%"></i></div>${isDue(h, t) && !done && guided() ? `<button class="btn sm ghost" data-act="hbTick" data-id="${esc(h.id)}" style="margin-top:10px">${esc(hbLinkDo(h))}</button>` : ''}</div>`
            : h.auto && isDue(h, t) && guided()
              ? `<div class="small" id="hbLk">${done ? 'Done today.' : 'Not yet today.'} This one ticks itself.${!done ? `<div><button class="btn sm ghost" data-act="hbTick" data-id="${esc(h.id)}" style="margin-top:10px">${esc(hbLinkDo(h))}</button></div>` : ''}</div>`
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
  ${h.src !== 'me' && hasCoach() ? `<p class="tiny muted">${hbCoachLine()}</p>` : ''}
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
      return `<button class="card stack hb-card" data-act="hbPage" data-id="${esc(h.id)}"><div class="between" style="align-items:flex-start;gap:8px"><span class="grow" style="min-width:0"><b>${esc(h.n)}</b><small class="muted" style="display:block">${esc([h.src === 'coach' && hasCoach() ? CG.coach.coach_name : h.pkg || (h.src === 'me' ? 'Your own' : ''), whenLabel(h)].filter(Boolean).join(' · '))}</small></span>${isBuilt(h, hbDates(h.id), t) ? '<span class="pill good">Built</span>' : onHold(h, t) ? '<span class="pill">On hold</span>' : st.run >= (st.wk ? 2 : 3) ? `<span class="pill good tn">${st.run}${st.wk ? ' weeks' : ''} in a row</span>` : ''}</div>${hbWeeksStrip(h)}<div class="hb-tiles sm"><div><b class="tn">${st.run}</b><small>${st.wk ? 'weeks' : 'days'} in a row</small></div><div><b class="tn">${st.best}</b><small>best run</small></div>${
        isAsk(h)
          ? `<div><b class="tn">${(a => (a === null ? '–' : hbNum(a)))(
              valStats(
                Object.entries((P.hbv || {})[h.id] || {})
                  .filter(([k]) => k >= addDays(t, -29))
                  .map(([, v]) => cleanVal(h, v)),
              ).avg,
            )}</b><small>average, 30 days</small></div>`
          : `<div><b class="tn">${st.four.o ? Math.round((st.four.d / st.four.o) * 100) + '%' : 'New'}</b><small>last 4 weeks</small></div>`
      }</div></button>`;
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
  for (const k of ['n', 'why', 'k', 'amt', 'u', 'step', 'x', 'tod', 'days', 'auto', 'v'])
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
    h.k === 'num' ? 'a number each day' + (h.u ? ', in ' + h.u : '') : '',
    h.k === 'rate' ? 'a rating out of 5' : '',
    h.tod ? TODS.find(x => x[0] === h.tod)[1].toLowerCase() : '',
    h.from && h.from > today() ? 'from ' + midDate(h.from) : '',
    h.to ? 'until ' + midDate(h.to) : 'ongoing',
    h.auto ? linkSays(h) || 'ticks itself' : '',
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
  b.classList.remove('hf2');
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
              `<div class="res"><button class="grow" data-act="hbEdit" data-id="${esc(h.id)}" style="text-align:left"><span class="n">${esc(h.n)}</span><span class="s">${esc(hbSub(h))}</span></button>${coach && !many && h.from <= today() && !isOver(h, today()) ? `<button class="link" data-act="hbHold" data-id="${esc(h.id)}">${onHold(h, today()) ? 'Resume' : 'Hold'}</button>` : ''}<button class="link" data-act="hbDel" data-id="${esc(h.id)}">Remove</button></div>`,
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
        `<button class="res" data-act="hbNew" data-at="${h.at}" data-n="${esc(h.n)}" style="text-align:left"><span class="grow"><span class="n">${esc(h.n)}</span><span class="s">${esc([h.auto || habitKind(h.n).auto ? 'Ticks itself' : h.k === 'amt' ? 'An amount' : h.k === 'wk' ? 'Times a week' : h.k === 'avoid' ? 'To keep away from' : h.k === 'num' ? 'A number each day' : h.k === 'rate' ? 'A rating out of 5' : '', h.why].filter(Boolean).join(' · '))}</span></span>${ic('plus')}</button>`,
    )
    .join('')}</div></div>`;
  // a draft from Ember AI (08wi-habitdesk.js): what it did and a line to change it, the habits it drafted, then
  // who they matched, and Assign at the foot
  const ai = many && HM && HM.ai,
    drafted = ai && b.querySelector(':scope > .list');
  if (many && HF.list.length)
    if (drafted) drafted.insertAdjacentHTML('afterend', hbManyPick());
    else b.insertAdjacentHTML('afterbegin', hbManyPick());
  if (ai) b.insertAdjacentHTML('afterbegin', htPanel());
  f.innerHTML = ai
    ? htFoot()
    : `<button class="btn" data-act="hbSave">${many ? 'Send' : coach ? 'Save and send' : 'Save'}</button>`;
}
function hbFormDraw() {
  const h = HF.ed,
    b = $('#hbBody'),
    f = $('#hbFoot');
  const lenNow = !h.to ? 0 : Math.round((Date.parse(h.to) - Date.parse(h.from || today())) / 864e5 + 1) / 7,
    oft = oftenOf(h);
  b.innerHTML = `<div class="hf-f">${HF.next ? `<div class="banner" id="hfNext">${ic('flag')}<span>What usually follows "${esc(HF.next)}". Change anything, or go back and pick another.</span></div>` : ''}<label class="f">What to do<input class="inp" id="hfN" maxlength="80" value="${esc(h.n)}" placeholder="Eat a portion of protein at every meal" autocomplete="off"></label>
  <label class="f">Why, optional<input class="inp" id="hfW" maxlength="140" value="${esc(h.why || '')}" placeholder="Protein keeps you full and protects your muscle" autocomplete="off"></label>
  <div class="f">How it is counted<div class="chips" id="hfC">${[
    ['', 'A tick'],
    ...(guided() ? [['link', 'Linked']] : []),
    ['amt', 'An amount'],
    ['avoid', 'Keeping away'],
    ['num', 'A number'],
    ['rate', 'A rating'],
  ]
    .map(
      ([k, l]) =>
        `<button type="button" class="chip-b" data-act="hbKind" data-k="${k}" aria-pressed="${(h.auto && guided() ? 'link' : h.k === 'wk' ? '' : h.k || '') === k ? 'true' : 'false'}">${l}</button>`,
    )
    .join('')}</div>${
    h.auto && guided()
      ? hfLinkHtml(h)
      : h.k === 'amt'
        ? `<div class="row" style="gap:8px;margin-top:8px"><label class="f" style="flex:1">Each day<input class="inp" id="hfAm" inputmode="decimal" value="${esc(h.amt || '')}" placeholder="8"></label><label class="f" style="flex:1.4">Of what<input class="inp" id="hfU" maxlength="12" value="${esc(h.u || '')}" placeholder="glasses" autocomplete="off"></label><label class="f" style="flex:1">One tap adds<input class="inp" id="hfS" inputmode="decimal" value="${esc(h.step || 1)}"></label></div><p class="tiny muted">${HF.mode === 'me' ? 'Tap it up through the day and watch the ring fill.' : 'They tap it up through the day and see a ring fill. You are told the days it was reached, not the amounts.'}</p>`
        : h.k === 'avoid'
          ? `<p class="tiny muted">Worded as what to keep away from, like "No phone in bed". ${HF.mode === 'me' ? 'Tick the day when it was kept.' : 'They tick the day when it was kept.'}</p>`
          : h.k === 'num'
            ? `<label class="f" style="margin-top:8px">Measured in, optional<input class="inp" id="hfNu" maxlength="12" value="${esc(h.u || '')}" placeholder="hours" autocomplete="off"></label><p class="tiny muted">Worded as what to write down, like "Hours slept". ${HF.mode === 'me' ? 'Answer once a day and see it as a line on its page.' : "They answer once a day. You see each day's answer, and they are told so."}</p>`
            : h.k === 'rate'
              ? `<p class="tiny muted">1 to 5, where 1 is low and 5 is high: word it so that reads right, like "Rate your sleep". ${HF.mode === 'me' ? 'Answer once a day and see it as a line on its page.' : "They answer once a day. You see each day's answer, and they are told so."}</p>`
              : ''
  }</div>
  <div class="f" id="hfO">How often${
    h.k === 'amt' || h.k === 'avoid' || isAsk(h)
      ? ''
      : `<div class="tiny muted">Times a week</div><div class="chips" id="hfX">${[1, 2, 3, 4, 5, 6, 7].map(x => `<button type="button" class="chip-b" data-act="hbX" data-x="${x}" aria-pressed="${oft.x === x ? 'true' : 'false'}">${x}</button>`).join('')}</div>`
  }<div class="tiny muted">On which days</div><div class="chips" id="hfD">${DAY_SHORT.map((x, i) => `<button type="button" class="chip-b hf-d" data-act="hbDay" data-i="${i}" aria-pressed="${!h.days.length || h.days.includes(i) ? 'true' : 'false'}">${x}</button>`).join('')}</div><div class="row" style="gap:14px"><button class="link" data-act="hbDays" data-v="all">Every day</button><button class="link" data-act="hbDays" data-v="wk">Weekdays</button></div><p class="small" id="hfOft"></p></div>
  <div class="f">When in the day<div class="chips" id="hfT">${[['', 'Any time'], ...TODS].map(([k, l]) => `<button type="button" class="chip-b" data-act="hbTod" data-k="${k}" aria-pressed="${(h.tod || '') === k ? 'true' : 'false'}">${l}</button>`).join('')}</div></div>
  ${HF.mode === 'lib' ? `<div class="f">Area<div class="chips" id="hfAr">${HABIT_AREAS.map(([k, l]) => `<button type="button" class="chip-b" data-act="hbAr" data-k="${k}" aria-pressed="${(HF.area || '') === k ? 'true' : 'false'}">${l}</button>`).join('')}</div></div>` : `<label class="f">Starts<input class="inp" type="date" id="hfF" value="${esc(h.from || today())}"></label>`}
  <div class="f">${HF.mode === 'lib' ? 'Usual length' : 'For how long'}<div class="chips" id="hfL">${LENGTHS.map(w => `<button type="button" class="chip-b" data-act="hbLen" data-w="${w}" aria-pressed="${w === (LENGTHS.includes(lenNow) ? lenNow : 0) ? 'true' : 'false'}">${w ? w + (w === 1 ? ' week' : ' weeks') : 'Ongoing'}</button>`).join('')}</div></div>
  ${HF.mode === 'coach' || HF.mode === 'many' ? `<button class="chk" data-act="hbKeep" id="hfK" aria-pressed="false"><span class="tb"></span><span>Keep it in my saved habits, to use with others</span></button>` : ''}
  <p class="tiny muted" id="hfA">${!h.k && !h.auto && !h.nolink && habitKind(h.n).auto ? 'This one ticks itself from what Ember already records.' : ''}</p></div>${HF.mode === 'me' ? '' : `<div class="hf-pv" id="hfPv"><div class="tiny muted" id="hfPvL">What they see in Log my day</div><div class="hf-ph" id="hfPh"></div></div>`}`;
  b.classList.toggle('hf2', HF.mode !== 'me');
  f.innerHTML = `<div class="row" style="gap:10px;width:100%"><button class="btn ghost" data-act="hbBack" style="flex:1">Back</button><button class="btn" data-act="hbDone" style="flex:1">Done</button></div>`;
  $('#hfN').addEventListener('input', e => {
    const a = $('#hfA');
    if (a)
      a.textContent =
        !HF.ed.auto && !HF.ed.nolink && habitKind(/** @type {HTMLInputElement} */ (e.target).value).auto
          ? 'This one ticks itself from what Ember already records.'
          : '';
  });
  hbOftSync();
  if ($('#hfLv'))
    $('#hfLv').addEventListener('input', () => {
      // the name follows the number while the name is still Ember's own
      const f = hbFormRead(),
        n = /** @type {HTMLInputElement} */ ($('#hfN'));
      if (n && (!n.value.trim() || n.value.trim() === HF.autoName)) n.value = HF.autoName = linkName(f.auto, f.v);
    });
  for (const id of ['#hfN', '#hfW', '#hfNu', '#hfAm', '#hfU', '#hfS', '#hfLv'])
    if ($(id)) $(id).addEventListener('input', hfPvSync);
  hfPvSync();
  if (!h.n) $('#hfN').focus();
}
/* beside the form, for a coach: the card their client will have in Log my day, as it is being written */
function hfPvSync() {
  const box = $('#hfPh');
  if (!box) return;
  const f = hbFormRead(),
    h = cleanHabit({ id: 'pv', ...f, n: f.n || 'What to do', days: f.days.length ? f.days : [], amt: f.amt || 1 });
  if ($('#hfPvL')) $('#hfPvL').textContent = f.auto ? 'What they see on To do today' : 'What they see in Log my day';
  if (h && f.auto) {
    // a linked to-do is not in Log my day: it is a row with its figure, drawn here with nothing reached yet
    const of = targetOf(h, { tp: 0 }),
      l = linkOf(f.auto),
      pr = linkProgress(h, {});
    box.innerHTML = `<div class="hf-row" inert>${todoRow({
      title: h.n,
      sub: pr
        ? '0 of ' + hbNum(pr.of) + (pr.u ? ' ' + pr.u : '')
        : f.auto === 'protein' && !of
          ? '0 of their protein target'
          : 'Ticks itself' + (l && l.k === 'train' && h.k === 'wk' ? ' · 0 of ' + h.x + ' this week' : ''),
      ring: pr || f.auto === 'protein' ? 0 : null,
      done: false,
      act: '',
    })}</div>`;
    return;
  }
  box.innerHTML = h ? ldCard(h, newDay(today()), today(), 'From you', true) : '';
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
    // a starter whose wording names a link opens linked, so the form shows what it ticks from
    ...(guided() && !src.k && !src.auto ? habitKind(n || src.n || '') : {}),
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
    wk =
      !!$('#hfX') && !$('#hfC [aria-pressed="true"]:not([data-k=""]):not([data-k="link"])') && oft.x < oft.days.length,
    val = id => ($(id) ? $(id).value : ''),
    press = sel => {
      const el = $(sel + ' [aria-pressed="true"]');
      return el ? el.dataset : {};
    },
    kc = press('#hfC').k === 'link' ? '' : press('#hfC').k,
    lk = press('#hfC').k === 'link' ? press('#hfLk').k || '' : '',
    lv = $('#hfLv') ? num(val('#hfLv')) * (lk === 'water' ? 1000 : 1) : 0;
  return {
    n: val('#hfN').trim(),
    why: val('#hfW').trim(),
    days: hbOftRead().days,
    from: /^\d{4}-\d{2}-\d{2}$/.test(val('#hfF')) ? val('#hfF') : today(),
    weeks: +(press('#hfL').w || 0),
    k: kc || (wk ? 'wk' : ''),
    tod: press('#hfT').k || '',
    // linked to a figure Ember holds (links.js): the link, and its target in the link's own unit
    ...(lk ? { auto: lk, v: lk === 'protein' && !(lv > 0) ? 0 : cleanTarget(lk, lv) } : {}),
    ...($('#hfAm') ? { amt: num(val('#hfAm')), u: val('#hfU').trim(), step: num(val('#hfS')) || 1 } : {}),
    ...($('#hfNu') ? { u: val('#hfNu').trim() } : {}),
    ...(wk ? { x: oft.x } : {}),
  };
}
A.hbKind = ({ k }) => {
  const { weeks, auto, v, ...f } = hbFormRead(),
    { auto: a0, v: v0, nolink, ...ed } = HF.ed,
    link = k === 'link' ? auto || a0 || 'steps' : '';
  HF.ed = {
    ...ed,
    ...f,
    to: endOf(f.from, weeks),
    k: k && k !== 'link' ? k : f.k === 'wk' ? 'wk' : '',
    // Linked keeps the link there was; any other choice lets go of it, and "A tick" chosen by hand stays a
    // tick whatever the wording says
    ...(link
      ? { auto: link, v: auto ? v : v0 || cleanTarget(link, 0) }
      : k === '' && (auto || a0)
        ? { nolink: 1 }
        : {}),
  };
  if (link) hfLinkName(a0, v0);
  hbDraw();
};
/* the name follows the link while it is empty or still the name Ember gave */
function hfLinkName(wasK, wasV) {
  const h = HF.ed,
    own = h.n && h.n !== HF.autoName && h.n !== linkName(wasK, wasV);
  if (!own) h.n = HF.autoName = linkName(h.auto, h.v);
}
A.hbLink = ({ k }) => {
  const { weeks, auto, v, ...f } = hbFormRead();
  HF.ed = { ...HF.ed, ...f, to: endOf(f.from, weeks), auto: k, v: cleanTarget(k, 0) };
  hfLinkName(auto, v);
  hbDraw();
};
/* the part of the form for a linked to-do: which figure, and the number to reach */
function hfLinkHtml(h) {
  const l = linkOf(h.auto) || LINKS[0],
    me = HF.mode === 'me',
    shown = l.k === 'water' ? Math.round(((h.v || l.def) / 1000) * 10) / 10 : h.v || (l.k === 'protein' ? '' : l.def),
    unit = {
      water: 'litres a day',
      steps: 'steps a day',
      move: 'minutes a day',
      sleep: 'hours a night',
      protein: 'g a day',
      fibre: 'g a day',
    }[l.k],
    how = {
      water: 'the water ' + (me ? 'you' : 'they') + ' log',
      steps: (me ? 'your' : 'their') + ' watch or phone, or steps typed in',
      move: 'exercise logged, sessions in Ember and workouts a watch sends',
      train: 'a session in Ember, exercise logged, or a workout a watch sends',
      sleep: (me ? 'your' : 'their') + ' watch, or sleep typed in',
      protein: 'the food ' + (me ? 'you' : 'they') + ' log',
      fibre: 'the food ' + (me ? 'you' : 'they') + ' log',
      log: 'the food diary: breakfast, lunch and dinner each with something in them',
      weigh: 'a weigh-in logged that day',
      photo: 'a progress photo saved that day. The photo stays private',
      ready: 'the recovery check-in under Fitness',
    }[l.k];
  return `<div class="tiny muted" style="margin-top:8px">Linked to</div><div class="chips" id="hfLk">${LINKS.map(x => `<button type="button" class="chip-b" data-act="hbLink" data-k="${x.k}" aria-pressed="${x.k === l.k ? 'true' : 'false'}">${x.label}</button>`).join('')}</div>${
    l.max
      ? `<label class="f" style="margin-top:8px">Target, ${unit}<input class="inp" id="hfLv" inputmode="decimal" autocomplete="off" value="${esc(shown)}" placeholder="${l.k === 'protein' ? (me ? 'Your protein target' : 'Their protein target') : ''}"></label>`
      : ''
  }<p class="tiny muted" id="hfLs">Ticks itself from ${how}. ${me ? '' : 'You are told the days it was reached, not the figure. '}${l.k === 'sleep' ? 'A usual figure, not advice for a condition. ' : ''}${l.k === 'train' ? 'Set how many times a week below.' : ''}</p>`;
}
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
/* a person's own habits are kept as each is made or removed, so closing the sheet with the cross loses nothing
   (everyday QA, 7 December 2026: a habit added and then closed was gone). A coach's still go when Save is pressed. */
function hbKeepMine() {
  if (!HF || HF.mode !== 'me') return;
  P.habits = HF.list.slice(0, 8);
  saveProfile();
  render();
}
A.hbDel = ({ id }) => {
  HF.list = HF.list.filter(h => h.id !== id);
  hbKeepMine();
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
      ev: old.ev,
      // a habit counted by the week can still tick itself (weigh in three times a week). A link chosen in the
      // form stands; with none, the wording may still name one, unless "A tick" was chosen by hand
      ...(f.auto ? {} : (f.k && f.k !== 'wk') || old.nolink ? {} : habitKind(n)),
    });
  if (HF.mode === 'lib') return hlSave(h, weeks);
  if (HF.mode !== 'me' && $('#hfK') && $('#hfK').getAttribute('aria-pressed') === 'true') h.lib = hlKeep(h, weeks);
  HF.list = putIn(HF.list, h);
  HF.ed = null;
  HF.next = null;
  hbKeepMine();
  hbDraw();
};
A.hbSave = async () => {
  if (!HF) return;
  if (HF.mode === 'many') return hbManySend();
  const list = HF.list.slice(0, 20);
  if (HF.mode === 'me') {
    P.habits = list.slice(0, 14);
    saveProfile();
    closeSheet();
    render();
    return toast(
      !P.habits.length
        ? 'Removed.'
        : P.habits.length === 1
          ? 'Saved. It is on To do today.'
          : 'Saved. They are on To do today.',
    );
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
