/* ================= habits, the coach's side (round two, December 2026) =================
   The rules are in habits.js and the client's screens in 08wh-habits.js. This file holds:
     - the habit library, by area, that a coach starts a habit from (HABIT_LIB); each can name what comes next
     - what a coach knows of each habit of each client (hbFor), from the weekly summaries the client's app
       sends: counts, runs and which days of the week each habit the coach set was done (owner's decision,
       3 December 2026), never the amounts, the client's notes or the client's own habits
     - the Habits page: a row for each client with their week day by day, on a computer and a phone
     - a message about a habit, or about one day of it, in one tap (A.hbAbout)
     - setting one habit for several clients, by everyone, a tag or chosen clients
     - "what comes next" when a habit has run its course: offered in To do, never sent by itself
     - the fuller section on a client's page: eight weeks of each habit, a word of praise or a nudge in the
       coach's own words, and a line for the check-in in review
   Sample clients have sample habits (sampleHabits), invented on the device and marked Sample. */

const HABIT_AREAS = [
  ['nutrition', 'Nutrition'],
  ['movement', 'Movement'],
  ['sleep', 'Sleep'],
  ['mindset', 'Mindset'],
  ['recovery', 'Recovery'],
];
/* n what to do, why the reason the client reads, next the habit that usually follows it (by its n) */
const HABIT_LIB = [
  {
    area: 'nutrition',
    n: 'Hit your protein target',
    why: 'Protein keeps you full and protects your muscle',
    next: 'Eat a portion of vegetables with two meals',
  },
  {
    area: 'nutrition',
    n: 'Eat a portion of protein at every meal',
    why: 'The simplest way to reach your target without counting',
    next: 'Hit your protein target',
  },
  {
    area: 'nutrition',
    n: 'Eat a portion of vegetables with two meals',
    why: 'Fibre fills you up for very few calories',
    k: 'amt',
    amt: 2,
    u: 'meals',
    step: 1,
    next: 'Log breakfast, lunch and dinner',
  },
  {
    area: 'nutrition',
    n: 'Log breakfast, lunch and dinner',
    why: 'What gets written down gets noticed',
    next: 'Sit down for one meal without a screen',
  },
  { area: 'nutrition', n: 'Drink 2 litres of water', why: 'Thirst is easy to mistake for hunger' },
  {
    area: 'nutrition',
    n: 'Sit down for one meal without a screen',
    why: 'Noticing your food is the first step to enjoying it',
    next: 'Pause halfway through a meal',
  },
  { area: 'nutrition', n: 'Pause halfway through a meal', why: 'Check in: still hungry, or just finishing the plate?' },
  { area: 'nutrition', n: 'Eat something you enjoy, on purpose', why: 'No food is off limits' },
  { area: 'nutrition', n: 'Drink a glass of water with each meal', why: '' },
  { area: 'nutrition', n: 'Weigh in', why: '' },
  {
    area: 'nutrition',
    n: 'No eating straight from the packet',
    why: 'A plate lets you see how much it is',
    k: 'avoid',
  },
  {
    area: 'nutrition',
    n: "Plan tomorrow's meals",
    why: 'A decision made tonight is one you do not make hungry',
    tod: 'eve',
  },
  {
    area: 'movement',
    n: '8,000 steps',
    why: 'Everyday movement adds up to more than the gym does',
    next: '10,000 steps',
  },
  { area: 'movement', n: '10,000 steps', why: 'Everyday movement adds up to more than the gym does' },
  {
    area: 'movement',
    n: 'Walk for 10 minutes after a meal',
    why: 'Helps digestion and steadies your energy',
    k: 'amt',
    amt: 10,
    u: 'minutes',
    step: 5,
    next: 'Walk for 20 minutes after dinner',
  },
  { area: 'movement', n: 'Walk for 20 minutes after dinner', why: 'Helps digestion and winds you down', tod: 'eve' },
  {
    area: 'movement',
    n: 'Train three times',
    why: 'Three sessions a week is where progress starts',
    k: 'wk',
    x: 3,
    next: 'Train four times',
  },
  { area: 'movement', n: 'Train four times', why: 'One more session, when three feels settled', k: 'wk', x: 4 },
  {
    area: 'movement',
    n: 'Stand up once an hour',
    why: 'Long sitting stiffens hips and back',
    k: 'amt',
    amt: 6,
    u: 'times',
    step: 1,
  },
  { area: 'movement', n: 'Take the stairs', why: 'Small efforts, repeated, are the habit' },
  {
    area: 'sleep',
    n: 'In bed by 10:30',
    why: 'Sleep is when the training pays off',
    tod: 'eve',
    next: 'No screens for 30 minutes before bed',
  },
  {
    area: 'sleep',
    n: 'No screens for 30 minutes before bed',
    why: 'Bright screens tell your body it is still daytime',
    tod: 'eve',
    k: 'avoid',
    next: 'Same wake-up time, weekends too',
  },
  {
    area: 'sleep',
    n: 'Same wake-up time, weekends too',
    why: "A steady morning sets the whole day's rhythm",
    tod: 'am',
  },
  {
    area: 'sleep',
    n: 'No caffeine after 2 pm',
    why: 'Caffeine is still at work six hours later',
    tod: 'pm',
    k: 'avoid',
  },
  {
    area: 'sleep',
    n: 'Get outside in the morning light',
    why: 'Morning light helps you fall asleep that night',
    tod: 'am',
  },
  {
    area: 'mindset',
    n: 'Write down one win from today',
    why: 'What you notice, you repeat',
    tod: 'eve',
    next: 'Plan tomorrow in two minutes',
  },
  {
    area: 'mindset',
    n: 'Plan tomorrow in two minutes',
    why: 'Tomorrow goes better when it starts tonight',
    tod: 'eve',
  },
  { area: 'mindset', n: 'Five slow breaths before you eat', why: 'A short pause between the day and the meal' },
  {
    area: 'mindset',
    n: 'Do one thing just because you enjoy it',
    why: 'Rest and pleasure are part of the plan',
    k: 'wk',
    x: 2,
  },
  {
    area: 'mindset',
    n: 'Ten minutes for yourself',
    why: 'Rest is part of the plan',
    k: 'amt',
    amt: 10,
    u: 'minutes',
    step: 5,
  },
  {
    area: 'recovery',
    n: 'Stretch for 5 minutes',
    why: 'A little, often, keeps you moving well',
    k: 'amt',
    amt: 5,
    u: 'minutes',
    step: 5,
    tod: 'eve',
    next: 'Stretch for 10 minutes',
  },
  {
    area: 'recovery',
    n: 'Stretch for 10 minutes',
    why: 'A little, often, keeps you moving well',
    k: 'amt',
    amt: 10,
    u: 'minutes',
    step: 5,
    tod: 'eve',
  },
  {
    area: 'recovery',
    n: 'Take a full rest day',
    why: 'You get fitter while you recover, not while you train',
    k: 'wk',
    x: 1,
  },
  { area: 'recovery', n: 'Drink a glass of water when you wake', why: 'An easy first win of the day', tod: 'am' },
  {
    area: 'recovery',
    n: 'No alcohol on weeknights',
    why: 'Alcohol takes the depth out of sleep',
    k: 'avoid',
    days: [0, 1, 2, 3],
  },
  // questions answered once a day: a rating from 1 to 5, or a number (the daily check-in, December 2026)
  { area: 'sleep', n: 'Rate your sleep', why: 'How rested you feel says more than the hours', k: 'rate', tod: 'am' },
  { area: 'sleep', n: 'Hours slept', why: 'A week of these shows the pattern', k: 'num', u: 'hours', tod: 'am' },
  { area: 'mindset', n: 'Rate your energy', why: 'So we can see which days carry you', k: 'rate', tod: 'eve' },
  {
    area: 'mindset',
    n: 'Rate your stress',
    why: 'High weeks are a reason to ease off, not push',
    k: 'rate',
    tod: 'eve',
  },
  {
    area: 'nutrition',
    n: 'Rate your hunger',
    why: 'Hunger that stays high means the plan needs to change',
    k: 'rate',
    tod: 'eve',
  },
  {
    area: 'recovery',
    n: 'Rate how sore you are',
    why: 'Soreness that lingers is worth a lighter day',
    k: 'rate',
    tod: 'am',
  },
  // linked to a figure Ember holds, so they tick themselves (links.js); new ones go here, at the end
  {
    area: 'movement',
    n: 'Move for 30 minutes',
    why: 'Any exercise counts, logged or from a watch',
    auto: 'move',
    v: 30,
  },
  { area: 'movement', n: 'Do a workout', why: 'Showing up is the habit', auto: 'train', k: 'wk', x: 3 },
  { area: 'sleep', n: 'Sleep 7 hours', why: 'Sleep is when the training pays off', auto: 'sleep', v: 7 },
  {
    area: 'nutrition',
    n: 'Eat 30 g of fibre',
    why: 'Fibre fills you up and most people fall short',
    auto: 'fibre',
    v: 30,
  },
  {
    area: 'recovery',
    n: 'Do your recovery check-in',
    why: 'A minute that tells you how hard to push',
    auto: 'ready',
    tod: 'am',
  },
];
/** the library habit that usually follows one, if it names one */
function hbNextOf(n) {
  const cur = HABIT_LIB.find(h => h.n.toLowerCase() === String(n || '').toLowerCase());
  return (cur && cur.next && HABIT_LIB.find(h => h.n === cur.next)) || null;
}

/* ---------- what a coach knows of a client's habits ---------- */
/** { set, weeks, per, sample }: the habits set, the weeks that came back with a line for each, the newest */
function hbFor(c) {
  const sample = c.kind === 'sample',
    sm = sample ? sampleHabits(c) : null,
    own = ((CO.clients[c.id] || {}).habits || []).map(cleanHabit).filter(Boolean),
    // a sample client's own invented habits, and any the coach set on them here (weigh-ins and photos, kept on
    // the device and sent to nobody)
    set = sample ? sm.list.map(cleanHabit).concat(own.filter(h => !sm.list.some(x => x.id === h.id))) : own,
    all = sample ? sm.weeks : (cgLinked(c) && (CG.wk || {})[c.link]) || [],
    weeks = all.filter(w => w.data && w.data.hab && w.data.hab.per).slice(-8),
    last = weeks.slice(-1)[0];
  return { set, weeks, per: last ? Object.fromEntries(last.data.hab.per.map(x => [x.id, x])) : {}, sample };
}
/** where one habit stands: 'built', 'done' (finished, not built), 'hold', 'soon', 'slip', 'run', 'ok', 'none' */
function hbState(h, x) {
  const t = today();
  if (x && x.bu) return 'built';
  if (isOver(h, t)) return 'done';
  if (onHold(h, t)) return 'hold';
  if (h.from && h.from > t) return 'soon';
  if (!x) return 'none';
  if (x.m >= (x.w ? 2 : 3)) return 'slip';
  if (x.r >= (x.w ? 2 : 3)) return 'run';
  return 'ok';
}
const HB_STATE = {
  built: ['Built', 'good'],
  done: ['Finished', ''],
  hold: ['On hold', ''],
  soon: ['Not started', ''],
  slip: ['Slipping', 'gold'],
  run: ['On a run', 'good'],
  ok: ['Going', ''],
  none: ['Nothing back yet', ''],
};
const hbPill = st => `<span class="pill ${HB_STATE[st][1]}">${HB_STATE[st][0]}</span>`;
/* eight weeks of one habit as bars, from the weeks that came back */
function hbCoachBars(h, weeks) {
  const w0 = weekStart(today()),
    by = Object.fromEntries(weeks.map(w => [w.week, (w.data.hab.per || []).find(x => x.id === h.id)]));
  return `<div class="hb-wk" role="img" aria-label="The last eight weeks">${Array.from({ length: 8 }, (_, i) => {
    const w = addDays(w0, -7 * (7 - i)),
      x = by[w],
      f = x && x.o ? x.d / x.o : 0;
    return `<i class="${!x || !x.o ? 'none' : f >= BUILT_AT ? 'good' : ''}" style="height:${x && x.o ? Math.max(8, Math.round(f * 100)) : 8}%" title="${esc('Week of ' + wkDate(w) + ': ' + (x && x.o ? x.d + ' of ' + x.o : 'nothing back'))}"></i>`;
  }).join('')}</div>`;
}
const hbLine = (h, x) =>
  !x
    ? 'Nothing back yet'
    : x.bu || (isOver(h, today()) && x.of)
      ? `${x.t} of ${x.of} ${x.w ? 'times' : 'practise days'}`
      : `${x.d} of ${x.o} ${x.w ? 'times' : 'practise days'} this week · ${x.r ? runWords(x.r, x.w).toLowerCase() : 'no run yet'} · best ${x.b}${x.z ? ' · ' + x.z + (x.z === 1 ? ' freeze used' : ' freezes used') : ''}`;

/* ---------- a habit's week as seven marks (3 December 2026) ----------
   The client's app sends, for each habit the coach set, the week's seven marks (weekMarks in habits.js):
   done, missed, covered by a freeze, or nothing asked. The grids below read those and nothing else; a
   client whose app has not sent marks yet shows counts as before. */
let HBW = 0; // how many weeks back the grids look: 0 is this week, 3 the furthest
const HB_BACK = 3;
A.hbWeek = ({ d }) => {
  HBW = Math.max(0, Math.min(HB_BACK, HBW + (+d || 0)));
  if ($('#ccBody') && getClient(CC) && S.tab !== 'hbs') renderClient();
  else render();
};
const isWk = h => h.k === 'wk';
const hbWkKey = () => addDays(weekStart(today()), -7 * HBW);
/** the line the client's app sent for one habit in one week, if it has */
function hbWeekRow(f, h, week) {
  const w = f.weeks.find(x => x.week === week);
  return (w && (w.data.hab.per || []).find(x => x.id === h.id)) || null;
}
/** the seven marks of one habit in one week: from that week's own line, else from a later line's history (hx) */
function hbMarksAt(f, h, week) {
  const own = hbWeekRow(f, h, week);
  if (own && own.ds) return own.ds;
  for (let n = 1; n <= HIST_WEEKS; n++) {
    const x = hbWeekRow(f, h, addDays(week, 7 * n));
    if (x && x.hx) return x.hx.slice((HIST_WEEKS - n) * 7, (HIST_WEEKS - n) * 7 + 7);
  }
  return '';
}
/** six weeks of one habit, oldest first, each with its marks ('' where none came) */
const hbHist = (f, h) =>
  Array.from({ length: 6 }, (_, i) => addDays(weekStart(today()), -7 * (5 - i))).map(week => ({
    week,
    ds: hbMarksAt(f, h, week),
  }));
/** a week's answers to a number or a rating: from that week's own line, else from a later line's history (vx) */
function hbValsAt(f, h, week) {
  if (!isAsk(h)) return null;
  const own = hbWeekRow(f, h, week);
  if (own && own.vs) return own.vs;
  for (let n = 1; n <= HIST_WEEKS; n++) {
    const x = hbWeekRow(f, h, addDays(week, 7 * n));
    if (x && x.vx) return x.vx.slice((HIST_WEEKS - n) * 7, (HIST_WEEKS - n) * 7 + 7);
  }
  return null;
}
/* an answer small enough for a cell: 4, 7.5, 12k */
const hbValShort = v => (v >= 10000 ? Math.round(v / 1000) + 'k' : v >= 1000 ? (v / 1000).toFixed(1) + 'k' : hbNum(v));
const hbCount = ds => ({ d: [...ds].filter(m => m === '1').length, o: [...ds].filter(m => m !== '-').length });
/** has the coach written about this habit in the last five days: then it is not asked for again */
const hbSaid = (c, h) =>
  threadOf(c).some(m => m.f === 'c' && m.ref && m.ref.k === 'hb' && m.ref.id === h.id && m.ts > Date.now() - 5 * 864e5);
const HB_MARK = {
  1: ['on', 'Done'],
  0: ['miss', 'Missed'],
  z: ['ice', 'Covered by a streak freeze'],
  '-': ['off', 'Nothing asked'],
};
const hbWeekNav = () =>
  `<div class="hbw-nav"><button class="icon-btn" data-act="hbWeek" data-d="1" aria-label="The week before" ${HBW >= HB_BACK ? 'disabled' : ''}>${ic('chev-l')}</button><b class="small" id="hbWkOf">${HBW ? 'Week of ' + wkDate(hbWkKey()) : 'This week'}</b><button class="icon-btn" data-act="hbWeek" data-d="-1" aria-label="The week after" ${HBW ? '' : 'disabled'}>${ic('chev-r')}</button></div>`;
const hbDayHead = () =>
  DAY_SHORT.map(
    (d, i) => `<span class="hbw-h${weekdayOf(today()) === i ? ' now' : ''}" aria-hidden="true">${d[0]}</span>`,
  ).join('');
/* seven cells for one habit's week. With a client and a habit, a day that was asked is a button that opens a
   message about that day. */
function hbCells(ds, week, c, h, vs) {
  return `<span class="hbw">${[...ds]
    .map((m, i) => {
      const [cls0, word] = HB_MARK[m],
        k = addDays(week, i),
        // a number or a rating: the cell holds the answer itself
        v = vs && m === '1' && typeof vs[i] === 'number' ? vs[i] : null,
        cls = v === null ? cls0 : 'val' + (h.k === 'rate' ? ' r' + v : ''),
        lab = esc(shortDate(k) + ': ' + (v === null ? word : hbValText(h, v))),
        mark = v !== null ? hbValShort(v) : m === '1' ? ic('check') : m === 'z' ? ic('snow') : '';
      return c && m !== '-'
        ? `<button class="hbw-c ${cls}${k === today() ? ' now' : ''}" data-wd="${DAY_SHORT[i][0]}" data-act="hbAbout" data-id="${c.id}" data-h="${esc(h.id)}" data-d="${k}" data-m="${m}"${v === null ? '' : ` data-v="${v}"`} aria-label="${lab}" title="${lab}">${mark}</button>`
        : `<i class="hbw-c ${cls}${k === today() ? ' now' : ''}" data-wd="${DAY_SHORT[i][0]}" role="img" aria-label="${lab}" title="${lab}">${mark}</i>`;
    })
    .join('')}</span>`;
}
/* a client's whole week as seven cells: on each day, how many of the habits asked were done */
function hbDayCells(list, week) {
  return `<span class="hbw">${Array.from({ length: 7 }, (_, i) => {
    const ms = list.map(ds => ds[i]).filter(m => m !== '-'),
      d = ms.filter(m => m === '1').length,
      cls = !ms.length ? 'off' : d === ms.length ? 'on' : d ? 'part' : ms.every(m => m === 'z') ? 'ice' : 'miss',
      lab = esc(shortDate(addDays(week, i)) + ': ' + (ms.length ? d + ' of ' + ms.length + ' done' : 'nothing asked'));
    return `<i class="hbw-c ${cls}${addDays(week, i) === today() ? ' now' : ''}" data-wd="${DAY_SHORT[i][0]}" role="img" aria-label="${lab}" title="${lab}">${cls === 'on' ? ic('check') : cls === 'part' ? d : ''}</i>`;
  }).join('')}</span>`;
}
/** what a coach knows of one client's habits for the week on show: a row for each habit, and the sums */
function hbWeekOf(c) {
  const f = hbFor(c),
    t = today(),
    week = hbWkKey(),
    end = addDays(week, 6),
    rows = f.set
      .filter(h => (!h.from || h.from <= end) && (HBW ? !h.to || h.to >= week : true))
      .map(h => {
        const x = HBW ? hbWeekRow(f, h, week) : f.per[h.id],
          ds = hbMarksAt(f, h, week),
          // an earlier week known only from its marks is counted from them
          n = x ? { d: x.d, o: x.o } : ds && !isWk(h) ? hbCount(ds) : null;
        return {
          h,
          x,
          ds,
          n,
          vs: hbValsAt(f, h, week),
          was: hbMarksAt(f, h, addDays(week, -7)),
          st: hbState(h, f.per[h.id]),
        };
      }),
    live = rows.filter(r => (HBW ? r.n : !['done', 'built', 'hold', 'soon'].includes(r.st))),
    sum = live.reduce((a, r) => ({ d: a.d + (r.n ? r.n.d : 0), o: a.o + (r.n ? r.n.o : 0) }), { d: 0, o: 0 }),
    // the week before, from its marks, for the habits counted by the day
    last = live
      .filter(r => r.was && !isWk(r.h))
      .reduce((a, r) => ({ d: a.d + hbCount(r.was).d, o: a.o + hbCount(r.was).o }), { d: 0, o: 0 }),
    run = Math.max(0, ...live.filter(r => r.x && !r.x.w).map(r => r.x.r)),
    best = Math.max(0, ...rows.filter(r => r.x && !r.x.w).map(r => r.x.b)),
    missed = live.reduce((n, r) => n + [...r.ds].filter(m => m === '0').length, 0),
    back = live.some(r => r.n),
    // today, for this week only: of the habits asked today, how many are in. A day's mark is done or still
    // open until the day is over, so this is "logged so far", never "missed".
    ti = weekdayOf(t),
    due = HBW ? [] : live.filter(r => r.ds && (r.ds[ti] === '1' || (isDue(r.h, t) && !isWk(r.h)))),
    now = { d: due.filter(r => r.ds[ti] === '1').length, o: due.length },
    st = !live.length
      ? 'idle'
      : !back
        ? 'none'
        : live.some(r => r.st === 'slip')
          ? 'slip'
          : sum.o > 0 && !sum.d
            ? 'quiet'
            : live.some(r => r.st === 'run')
              ? 'run'
              : 'ok';
  return { f, week, rows, live, sum, last, run, best, missed, st, t, now };
}
const HB_CLIENT = {
  slip: ['Slipping', 'gold'],
  quiet: ['Nothing this week', 'gold'],
  run: ['On a run', 'good'],
  ok: ['Going', ''],
  none: ['Nothing back yet', ''],
  idle: ['No habit going', ''],
};
/* the Done column for a number or a rating: the week's average, with how many days were answered */
const hbAvgCell = vs => {
  const st = valStats(vs || []);
  return st.n ? `avg ${hbNum(st.avg)}` : '–';
};
const hbDoneCell = (h, x, n) =>
  !x ? (n ? `${n.d} of ${n.o}` : '–') : x.bu || (isOver(h, today()) && x.of) ? `${x.t} of ${x.of}` : `${x.d} of ${x.o}`;

/* ---------- the section on a client's page: four figures, then each habit's week ---------- */
// eslint-disable-next-line no-unused-vars -- drawn by cvHabits in 08q-clientpage.js
function cgHabitsCard(c) {
  if (!cgLinked(c) && c.kind !== 'sample') return '';
  const w = hbWeekOf(c),
    { f, week, rows, live, sum } = w,
    sample = f.sample,
    set = f.set,
    first = c.name.split(' ')[0],
    marks = rows.some(r => r.ds);
  return `<section class="card stack wide" id="cvHab"><div class="between"><h2>Habits</h2>${sample ? '<span class="pill">Sample</span>' : `<button class="link" data-act="coHabits">${set.length ? 'Change' : 'Set'}</button>`}</div>${
    set.length
      ? `<div class="hb-tiles four" id="cvHabFigs"><div><b class="tn">${sum.o ? Math.round((sum.d / sum.o) * 100) + '%' : '–'}</b><small>Done ${HBW ? 'that week' : 'this week'}${w.last.o ? `<span class="hb-was">${Math.round((w.last.d / w.last.o) * 100)}% the week before</span>` : ''}</small></div><div><b class="tn">${w.best || '–'}</b><small>Best run</small></div><div><b class="tn">${marks ? w.missed : '–'}</b><small>Missed days</small></div><div><b class="tn">${live.length}</b><small>${live.length === 1 ? 'Habit' : 'Habits'}</small></div></div>
      ${hbWeekNav()}
      <div class="hbg" id="cvHabGrid"><div class="hbg-r hbg-h"><span>Habit</span><span class="hbw">${hbDayHead()}</span><span>Done</span><span>Run</span><span>Eight weeks</span><span></span></div>${rows
        .map(({ h, x, ds, n, st, vs }) => {
          const low = h.n.charAt(0).toLowerCase() + h.n.slice(1),
            px = f.per[h.id],
            say =
              st === 'built'
                ? `You kept up "${low}" for its whole run, ${first}. That one is yours now.`
                : st === 'run'
                  ? `${runWords(px.r, px.w)} on "${low}", ${first}. That is how habits stick.`
                  : st === 'slip'
                    ? `Hi ${first}, how is "${low}" going? If it is not fitting your days, tell me and we will change it.`
                    : '',
            nx = (st === 'built' || st === 'done') && !sample && !hbFollowed(set, h);
          return `<div class="hbg-r cv-hab"><button class="hbg-n" data-act="hbOne" data-id="${c.id}" data-h="${esc(h.id)}" aria-label="${esc(h.n)}: six weeks, day by day"><b class="small">${esc(h.n)}</b><small class="muted">${esc(hbSub(h))}</small></button>${ds ? hbCells(ds, week, c, h, vs) : `<span class="hbw none small muted">${x ? 'Days not sent yet' : 'Nothing back yet'}</span>`}<span class="tn" data-l="${vs ? 'Average' : 'Done'}">${vs ? hbAvgCell(vs) : hbDoneCell(h, x, n)}</span><span class="tn" data-l="Run">${x && !HBW ? x.r + (x.w ? ' wk' : '') : '–'}</span><span class="hbg-b">${hbCoachBars(h, f.weeks)}</span><span class="hbg-s">${hbPill(st)}<button class="icon-btn" data-act="hbAbout" data-id="${c.id}" data-h="${esc(h.id)}" data-say="${esc(say)}" aria-label="Message ${esc(first)} about ${esc(h.n)}">${ic('chat')}</button></span>${nx ? `<button class="link hbg-x" data-act="coHabitNext" data-id="${c.id}" data-h="${esc(h.id)}">Choose what comes next</button>` : ''}</div>`;
        })
        .join('')}</div>`
      : `<p class="small muted">Small things to practise on the days you choose: a tick, an amount, a number of times a week, something to keep away from, or a number or a rating to answer each day. They show first on their To do today list, and each day in a row builds a run they see.</p>`
  }${set.length ? `<p class="tiny muted" id="cvHabNote">Tap a habit for its last six weeks, or a day to message ${esc(first)} about it. You see the days of habits you set, and the answers to a number or a rating you ask for; their own habits, notes and amounts stay with them.</p>` : ''}</section>`;
}

/* ---------- a message about a habit, or about one day of it ----------
   Opens with what was logged above the box and three lines to start from. It goes in the conversation with
   the habit attached (a ref of kind hb), and nothing is sent until the coach presses Send. */
let HBA = null;
const HB_QUICK = {
  1: ['Great work on this one.', 'That is how habits stick.', 'Noticed this. Well done.'],
  0: ['What got in the way here?', 'No stress. Back to it tomorrow.', 'Would a different day suit this better?'],
  z: [
    'A freeze covered this one. Back to it today?',
    'What got in the way here?',
    'Would a different day suit this better?',
  ],
  '': ['Great work this week.', 'How is this one going?', 'Should we change this one?'],
};
const HB_QUICK_VAL = {
  low: ['What was behind this one?', 'Thanks for being straight with me on this.', 'Anything I can change to help?'],
  ok: ['Thanks for keeping this up.', 'Good to see this.', 'How did this feel compared with last week?'],
};
A.hbAbout = ({ id, h, d, m, say, v }) => {
  const c = getClient(id),
    f = c && hbFor(c),
    hab = f && f.set.find(x => x.id === h);
  if (!hab) return;
  const first = c.name.split(' ')[0],
    x = f.per[h],
    mk = d && HB_MARK[m] ? m : '',
    val = d && isAsk(hab) ? cleanVal(hab, v) : null,
    quick = val === null ? HB_QUICK[mk] : HB_QUICK_VAL[hab.k === 'rate' && val <= 2 ? 'low' : 'ok'];
  if ($('#hbOne')) closeSheet(); // from a habit's six weeks: the message takes its place
  HBA = { cid: id, ref: { k: 'hb', id: h, d: d || '', n: hab.n.slice(0, 80) } };
  openSheet(
    `${sh('Message ' + first)}<div class="sheet-b" id="hbAbout"><div class="hba"><b>${esc(hab.n)}</b><span class="small">${d ? `${esc(shortDate(d))} · <b>${val === null ? HB_MARK[mk][1] : 'Answered ' + esc(hbValText(hab, val))}</b>` : esc(hbLine(hab, x))}</span></div><div class="chips hba-q">${quick.map(q => `<button class="chip-b" data-act="hbAboutQuick">${esc(q)}</button>`).join('')}</div><label class="f">Your message<textarea class="inp" id="cmtT" rows="3" maxlength="600" autocapitalize="sentences">${esc(say || '')}</textarea></label><button class="link" data-act="snips" style="align-self:flex-start">Saved replies</button><p class="tiny muted">${c.kind === 'sample' ? 'A sample client: it is kept on this device and sent to nobody.' : `It goes in your conversation with ${esc(first)}, with this habit above it.`}</p></div><div class="sheet-f"><button class="btn ember" data-act="hbAboutGo" id="hbaGo">Send</button></div>`,
  );
  $('#cmtT').focus();
};
A.hbAboutQuick = (_, el) => {
  const b = $('#cmtT');
  b.value = el.textContent;
  b.focus();
};
A.hbAboutGo = async () => {
  const text = ($('#cmtT').value || '').trim(),
    c = HBA && getClient(HBA.cid);
  if (!c) return;
  if (!text) return toast('Write the message first.');
  $('#hbaGo').disabled = true;
  if ((await msgSend(c, text, HBA.ref)) === false) return void ($('#hbaGo').disabled = false);
  HBA = null;
  closeSheet();
  if ($('#ccBody') && S.tab !== 'hbs') renderClient();
  else render();
  // the conversation beside the page shows it at once
  if (CH && CH.panel && CH.cid === c.id) renderChat(true);
  toast(c.kind === 'sample' ? 'Kept on this device.' : sentSay(msgSend.how, 'Sent.'));
};
/** is there a habit that began after this one ended */
const hbFollowed = (set, h) => set.some(o => o.id !== h.id && h.to && o.from > h.to);

/* ---------- what comes next ---------- */
/** habits that have run their course with nothing set after them: for the coach's To do */
// eslint-disable-next-line no-unused-vars -- asked by coQueue in 08r-desk.js
function hbNextDue(c) {
  if (!cgLinked(c)) return [];
  const { set, per } = hbFor(c),
    t = today();
  return set
    .filter(h => isOver(h, t) && h.to >= addDays(t, -21) && !hbFollowed(set, h))
    .map(h => ({ h, x: per[h.id], next: hbNextOf(h.n) }));
}
A.coHabitNext = ({ id, h }) => {
  const c = getClient(id);
  if (!c) return;
  if (CC !== id || S.tab !== 'client') A.coClient({ id });
  const set = (CO.clients[c.id] || {}).habits || [],
    old = set.find(x => x.id === h),
    nx = old && hbNextOf(old.n);
  hbOpen('coach', set, 'Habits for ' + c.name);
  if (nx) {
    HF.ed = { id: '', why: '', days: [], from: today(), to: endOf(today(), 4), ...hbBare(nx) };
    HF.next = old.n;
    hbDraw();
  } else if (old) {
    HF.area = (HABIT_LIB.find(x => x.n === old.n) || {}).area || HABIT_AREAS[0][0];
    hbDraw();
  }
};

/* ---------- one habit for several clients ---------- */
let HM = null;
A.hbMany = () => {
  if (!hbCands().length) return toast('Habits are set for clients with their own Ember account. Invite one first.');
  HM = { to: 'all', tag: '', ids: {} };
  hbOpen('many', [], 'A habit for several clients');
};
function hbManyWho() {
  const cs = hbCands();
  return HM.to === 'all'
    ? cs
    : HM.to === 'tag'
      ? cs.filter(c => coTagsOf(c).includes(HM.tag))
      : cs.filter(c => HM.ids[c.id]);
}
/** does a client already have one of these habits going: the same saved habit, or the same name */
function hbHasAny(c, add) {
  const t = today();
  return ((CO.clients[c.id] || {}).habits || [])
    .map(cleanHabit)
    .filter(h => h && !isOver(h, t))
    .some(h => add.some(a => (a.lib && h.lib === a.lib) || h.n.toLowerCase() === String(a.n).toLowerCase()));
}
// eslint-disable-next-line no-unused-vars -- drawn by hbDraw in 08wh-habits.js
function hbManyPick() {
  const a = HM.aud,
    rank = c => (!a ? 0 : a.hit.includes(c.id) ? 0 : a.unknown.some(x => x.id === c.id) ? 1 : 2),
    cs = hbCands().sort((x, y) => rank(x) - rank(y)),
    tags = [...new Set(cs.flatMap(c => coTagsOf(c)))],
    n = hbManyWho().length,
    why = c => (a && (a.unknown.find(x => x.id === c.id) || {}).why) || '';
  return `<div class="stack" style="gap:8px" id="hmWho">${HM.ai ? htWhoHtml() : ''}<div class="f">Who gets ${HF.list.length === 1 ? 'it' : 'them'}<div class="chips">${[
    ['all', 'Everyone (' + cs.length + ')'],
    ...tags.map(t => ['tag:' + t, t]),
    ['pick', 'Choose'],
  ]
    .map(
      ([k, l]) =>
        `<button class="chip-b" data-act="hbManyTo" data-k="${esc(k)}" aria-pressed="${(HM.to === 'tag' ? 'tag:' + HM.tag : HM.to) === k ? 'true' : 'false'}">${esc(l)}</button>`,
    )
    .join('')}</div></div>${
    HM.to === 'pick'
      ? cs
          .map(
            c =>
              `<button class="chk" data-act="hbManyId" data-id="${c.id}" aria-pressed="${HM.ids[c.id] ? 'true' : 'false'}"><span class="tb">${HM.ids[c.id] ? ic('check') : ''}</span><span class="grow">${esc(c.name)}${c.kind === 'sample' ? ' <span class="pill">Sample</span>' : ''}</span>${hbHasAny(c, HF.list) ? '<small class="muted">Has it</small>' : why(c) ? `<small class="muted">${esc(why(c))}</small>` : ''}</button>`,
          )
          .join('')
      : ''
  }<p class="tiny muted">${n} client${n === 1 ? '' : 's'}. Anyone who already has it going is left as they are.${cs.some(c => c.kind === 'sample') ? ' A client marked Sample is given it on this device only.' : ''} ${HF.list.length === 1 ? 'It is' : 'They are'} added to the habits each already has, and each client sees ${HF.list.length === 1 ? 'it' : 'them'} first on their To do today.</p></div>`;
}
A.hbManyTo = ({ k }) => {
  if (k.startsWith('tag:')) Object.assign(HM, { to: 'tag', tag: k.slice(4) });
  else HM.to = k;
  hbDraw();
};
A.hbManyId = ({ id }) => {
  HM.ids[id] = !HM.ids[id];
  hbDraw();
};
// eslint-disable-next-line no-unused-vars -- called by A.hbSave in 08wh-habits.js
async function hbManySend() {
  const who = hbManyWho(),
    add = HF.list;
  if (!add.length) return toast('Add a habit first.');
  if (!who.length) return toast('Choose who gets it.');
  let sent = 0,
    had = 0;
  for (const c of who) {
    if (hbHasAny(c, add)) {
      had++;
      continue;
    }
    // each client gets a copy of their own, so changing it for one later changes it for nobody else
    let list = ((CO.clients[c.id] || {}).habits || []).map(cleanHabit).filter(Boolean);
    for (const h of add) list = putIn(list, { ...h, id: 'h' + hashStr(h.n + ':' + c.id + ':' + Date.now()) });
    list = list.slice(-20);
    if (!(await hbSendTo(c, list))) continue;
    sent++;
  }
  saveCO();
  closeSheet();
  render();
  toast(
    (sent ? 'Sent to ' + sent + ' client' + (sent === 1 ? '' : 's') + '.' : 'Nothing was sent.') +
      (had ? ' ' + had + (had === 1 ? ' already has it.' : ' already have it.') : ''),
  );
}

/* ---------- the Habits page: every client's habits in one place, and the coach's own habits ---------- */
let HBF = 'all',
  HBV = 'mine'; // 'mine' (the coach's own habits, first: Plan 10, 7 Dec 2026) or 'clients'
const HBX = {}; // the clients whose habits are laid open on the page
A.hbRow = ({ id }) => {
  HBX[id] = !HBX[id];
  render();
};
A.hbsView = ({ k }) => {
  HBV = k;
  render();
};
A.hbFilter = ({ k }) => {
  HBF = k;
  render();
};
// eslint-disable-next-line no-unused-vars -- drawn as the hbs tab by 08-coach.js and 08p-codesk.js
function coHabitsPage() {
  if (HBV === 'mine') return hlPage();
  const cs = clientList().filter(c => c.kind !== 'me' && !coArchived(c) && (cgLinked(c) || c.kind === 'sample')),
    all = cs.map(c => ({ c, w: hbWeekOf(c) })),
    rows = all.filter(r => r.w.live.length),
    // who has anything asked of them today, and who has logged any of it so far
    asked = rows.filter(r => r.w.now.o),
    logged = asked.filter(r => r.w.now.d),
    hit = (r, k) =>
      k === 'word'
        ? r.w.st === 'slip' || r.w.st === 'quiet'
        : k === 'today'
          ? r.w.now.o > 0 && !r.w.now.d
          : r.w.st === k,
    counts = k => rows.filter(r => hit(r, k)).length,
    filters = [
      ['all', 'All', rows.length],
      ...(HBW ? [] : [['today', 'Not yet today', counts('today')]]),
      ['word', 'Need a word', counts('word')],
      ['run', 'On a run', counts('run')],
      ['none', 'Nothing back yet', counts('none')],
    ].filter(f => f[0] === 'all' || f[2]),
    order = { slip: 0, quiet: 1, none: 2, ok: 3, run: 4 },
    shown = rows.filter(r => HBF === 'all' || hit(r, HBF)).sort((a, b) => order[a.w.st] - order[b.w.st]),
    wk = rows.reduce((a, r) => ({ d: a.d + r.w.sum.d, o: a.o + r.w.sum.o }), { d: 0, o: 0 }),
    was = rows.reduce((a, r) => ({ d: a.d + r.w.last.d, o: a.o + r.w.last.o }), { d: 0, o: 0 }),
    without = all.filter(r => cgLinked(r.c) && !r.w.f.set.some(h => !isOver(h, today()))).map(r => r.c),
    head = hbHead('Who kept their habits, day by day.');
  if (!filters.some(f => f[0] === HBF)) HBF = 'all';
  const none = (x, st) =>
      `<span class="hbw none small muted">${st === 'none' || !x ? 'Nothing back yet' : 'Days not sent yet'}</span>`,
    name = (c, h, top, under) =>
      `<button class="hbg-n" data-act="hbOne" data-id="${c.id}" data-h="${esc(h.id)}" aria-label="${esc(top)}: six weeks, day by day"><span class="small">${esc(top)}</span><small class="muted">${esc(under)}</small></button>`,
    line = (c, w, r, top, under) =>
      `<div class="hbc-h">${name(c, r.h, top, under)}${r.ds ? hbCells(r.ds, w.week, c, r.h, r.vs) : none(r.x)}<span class="tn" data-l="${r.vs ? 'Average' : 'Done'}">${r.vs ? hbAvgCell(r.vs) : hbDoneCell(r.h, r.x, r.n)}</span><span class="tn" data-l="Run">${r.x && !HBW ? r.x.r + (r.x.w ? ' wk' : '') : '–'}</span><span class="hbc-s">${hbPill(r.st)}</span><span></span></div>`,
    byClient = () =>
      shown
        .map(({ c, w }) => {
          const open = !!HBX[c.id],
            list = w.live.map(r => r.ds).filter(Boolean),
            n = w.live.length;
          return `<div class="hbc-c${open ? ' open' : ''}" data-id="${c.id}"><div class="hbc-r"><button class="hbc-m" data-act="hbRow" data-id="${c.id}" aria-expanded="${open}"><span class="hbt-c"><b class="ell">${esc(c.name)}</b>${w.f.sample ? '<span class="pill">Sample</span>' : ''}</span><small class="muted">${n} habit${n === 1 ? '' : 's'}${w.now.o ? ` · <span class="hb-today${w.now.d ? ' in' : ''}">${w.now.d ? w.now.d + ' of ' + w.now.o + ' today' : 'not yet today'}</span>` : ''}</small></button>${list.length ? hbDayCells(list, w.week) : none(1, w.st)}<span class="tn" data-l="Done">${w.sum.o ? w.sum.d + ' of ' + w.sum.o : '–'}</span><span class="tn" data-l="Longest run">${HBW ? '–' : w.run}</span><span class="hbc-s"><span class="pill ${HB_CLIENT[w.st][1]}">${HB_CLIENT[w.st][0]}</span></span><span class="hbc-a"><button class="icon-btn" data-act="chat" data-id="${c.id}" aria-label="Message ${esc(c.name)}">${ic('chat')}</button><button class="icon-btn" data-act="hbRow" data-id="${c.id}" aria-label="${open ? 'Hide' : 'Show'} each habit">${ic('chev-r', open ? 'rot-u' : 'rot-d')}</button></span></div>${open ? `<div class="hbc-x">${w.rows.map(r => line(c, w, r, r.h.n, whenLabel(r.h))).join('')}<button class="link" data-act="coClientAt" data-id="${c.id}" data-t="habits">Open ${esc(c.name.split(' ')[0])}'s habits</button></div>` : ''}</div>`;
        })
        .join(''),
    // the same habits the other way round: one row for each habit, whoever has it
    groups = () => {
      const by = new Map();
      for (const { c, w } of rows)
        for (const r of w.live) {
          const k = r.h.lib || r.h.n.toLowerCase();
          if (!by.has(k)) by.set(k, { k, n: r.h.n, who: [] });
          by.get(k).who.push({ c, w, r });
        }
      return [...by.values()]
        .map(g => {
          const sum = g.who.reduce((a, x) => ({ d: a.d + (x.r.n ? x.r.n.d : 0), o: a.o + (x.r.n ? x.r.n.o : 0) }), {
            d: 0,
            o: 0,
          });
          return { ...g, sum, pct: sum.o ? sum.d / sum.o : -1 };
        })
        .sort((a, b) => b.who.length - a.who.length || a.pct - b.pct);
    },
    byHabit = () =>
      groups()
        .map(g => {
          const open = !!HBX['g:' + g.k],
            list = g.who.map(x => x.r.ds).filter(Boolean),
            n = g.who.length,
            slip = g.who.filter(x => x.r.st === 'slip').length,
            p = g.pct < 0 ? null : Math.round(g.pct * 100);
          return `<div class="hbc-c${open ? ' open' : ''}"><div class="hbc-r"><button class="hbc-m" data-act="hbRow" data-id="g:${esc(g.k)}" aria-expanded="${open}"><span class="hbt-c"><b class="ell">${esc(g.n)}</b></span><small class="muted">${n} client${n === 1 ? '' : 's'}</small></button>${list.length ? hbDayCells(list, hbWkKey()) : none(1)}<span class="tn" data-l="Done">${g.sum.o ? g.sum.d + ' of ' + g.sum.o : '–'}</span><span class="tn" data-l="Kept">${p == null ? '–' : p + '%'}</span><span class="hbc-s"><span class="pill ${slip ? 'gold' : p != null && p >= 80 ? 'good' : ''}">${slip ? slip + ' slipping' : p != null && p >= 80 ? 'Sticking' : 'Going'}</span></span><span class="hbc-a"><button class="icon-btn" data-act="hbRow" data-id="g:${esc(g.k)}" aria-label="${open ? 'Hide' : 'Show'} each client">${ic('chev-r', open ? 'rot-u' : 'rot-d')}</button></span></div>${open ? `<div class="hbc-x">${g.who.map(x => line(x.c, x.w, x.r, x.c.name, whenLabel(x.r.h) + (x.w.f.sample ? ' · Sample' : ''))).join('')}</div>` : ''}</div>`;
        })
        .join(''),
    pct = t => Math.round((t.d / t.o) * 100);
  return `${head}${hbAskHtml()}
  <div class="grid3 hb-figs" id="hbFigs"><div class="stat"><div class="num">${rows.length}</div><span>Clients on habits</span></div>${HBW ? '' : `<div class="stat" id="hbToday"><div class="num">${asked.length ? logged.length + ' of ' + asked.length : 'n/a'}</div><span>Logged today<small class="hb-was">${asked.length ? 'so far, of those with something to do' : 'nothing asked today'}</small></span></div>`}<div class="stat"><div class="num">${wk.o ? pct(wk) + '%' : 'n/a'}</div><span>Done ${HBW ? 'that week' : 'this week'}${wk.o && was.o ? `<small class="hb-was">${pct(was)}% the week before</small>` : ''}</span></div><div class="stat"><div class="num">${counts('word')}</div><span>Need a word</span></div></div>
  ${cs.some(c => c.kind === 'sample') ? `<div class="banner" id="hbSample">${ic('users')}<span>Habits of clients marked Sample are invented, so you can see this page working.</span></div>` : ''}
  ${HBW ? '' : hbNudges(rows)}
  ${
    rows.length
      ? `<div class="between hbc-bar"><div class="row" style="gap:8px;flex-wrap:wrap"><div class="seg sm" id="hbBy"><button data-act="hbBy" data-k="client" aria-pressed="${HBG === 'client'}">By client</button><button data-act="hbBy" data-k="habit" aria-pressed="${HBG === 'habit'}">By habit</button></div>${HBG === 'client' ? `<div class="chips" id="hbFilters">${filters.map(([k, l, n]) => `<button class="chip-b" data-act="hbFilter" data-k="${k}" aria-pressed="${HBF === k ? 'true' : 'false'}">${l} <span class="tn muted">${n}</span></button>`).join('')}</div>` : ''}</div>${hbWeekNav()}</div>
  <section class="card hbc" id="hbTable" data-tour="hbs.table"><div class="hbc-r hbc-hd"><span>${HBG === 'client' ? 'Client' : 'Habit'}</span><span class="hbw">${hbDayHead()}</span><span>Done</span><span>${HBG === 'client' ? 'Longest run' : 'Kept'}</span><span>How it is going</span><span></span></div>${HBG === 'client' ? byClient() : byHabit()}</section>`
      : `<p class="empty">No habits set yet. Set one from a client's page, or for several clients at once.</p>${cs.length ? '' : smpOffer()}`
  }
  ${without.length ? `<section class="card stack" id="hbWithout"><h2>With no habit going</h2><div class="chips">${without.map(c => `<button class="chip-b" data-act="coClientAt" data-id="${c.id}" data-t="habits">${esc(c.name)}</button>`).join('')}</div></section>` : ''}
  <p class="tiny muted" id="hbNote">A filled day is every habit done, a number is how many were; for a number or a rating you ask for, the cell holds the answer. Open a row to see each habit, tap a habit for its last six weeks, or a day to message them about it. You see the days of habits you set; a client's own habits, notes and amounts stay with them.</p>`;
}

/* ---------- who needs a word, and who has earned a cheer ----------
   Worked out from what came back, nothing more. Each opens a message with words to start from; once the coach
   has written about that habit it is not offered again for five days. Nothing is sent by itself. */
function hbNudges(rows) {
  const ask = [],
    cheer = [],
    days = ds =>
      [...ds]
        .map((m, i) => (m === '0' ? DAY_SHORT[i] : ''))
        .filter(Boolean)
        .join(', ')
        .replace(/, ([^,]*)$/, ' and $1');
  for (const { c, w } of rows) {
    const first = c.name.split(' ')[0];
    for (const { h, x, ds, st } of w.live) {
      if (!x || hbSaid(c, h)) continue;
      const low = h.n.charAt(0).toLowerCase() + h.n.slice(1),
        miss = [...ds].filter(m => m === '0').length;
      if (st === 'slip' || miss >= 2)
        ask.push({
          c,
          h,
          why: miss ? 'Missed ' + days(ds) : x.m + ' practise days missed in a row',
          say: `Hi ${first}, how is "${low}" going? If it is not fitting your days, tell me and we will change it.`,
        });
      else if (x.bu)
        cheer.push({
          c,
          h,
          why: 'Built: ' + x.t + ' of ' + x.of,
          say: `You kept up "${low}" for its whole run, ${first}. That one is yours now.`,
        });
      else if (x.w ? [4, 8, 12].includes(x.r) : isMilestone(x.r))
        cheer.push({
          c,
          h,
          why: runWords(x.r, x.w),
          say: `${runWords(x.r, x.w)} on "${low}", ${first}. That is how habits stick.`,
        });
    }
  }
  if (!ask.length && !cheer.length) return '';
  const card = (id, title, list, empty) =>
    `<section class="card stack hbn" id="${id}"><div class="between"><h2>${title}</h2>${list.length ? `<span class="tn muted">${list.length}</span>` : ''}</div>${
      list.length
        ? `<div class="hbn-l">${list
            .slice(0, 4)
            .map(
              x =>
                `<button class="hbn-i" data-act="hbAbout" data-id="${x.c.id}" data-h="${esc(x.h.id)}" data-say="${esc(x.say)}"><span><b class="small">${esc(x.c.name)}${x.c.kind === 'sample' ? ' <span class="pill">Sample</span>' : ''}</b><small>${esc(x.h.n)} · ${esc(x.why)}</small></span>${ic('chat')}</button>`,
            )
            .join(
              '',
            )}</div>${list.length > 4 ? `<p class="tiny muted">And ${list.length - 4} more, once these are answered.</p>` : ''}`
        : `<p class="small muted">${empty}</p>`
    }</section>`;
  return `<div class="hbn-2" id="hbNudge" data-tour="hbs.nudge">${card('hbAsk', 'Needs a word', ask, 'Nobody is slipping this week.')}${card('hbCheer', 'Worth a cheer', cheer, 'No run has reached a milestone yet.')}</div>`;
}
let HBG = 'client'; // the table by client or by habit
A.hbBy = ({ k }) => {
  HBG = k === 'habit' ? 'habit' : 'client';
  render();
};

/* ---------- one habit of one client: six weeks, day by day, and what stands out ---------- */
A.hbOne = ({ id, h }) => {
  const c = getClient(id),
    f = c && hbFor(c),
    hab = f && f.set.find(x => x.id === h);
  if (!hab) return;
  const first = c.name.split(' ')[0],
    x = f.per[h],
    hist = hbHist(f, hab),
    got = hist.filter(w => w.ds),
    st = markStats(got.map(w => w.ds)),
    cur = hist[5].ds ? hbCount(hist[5].ds) : null,
    notes = [];
  if (st.worst) notes.push(`${st.worst.day}s are missed most: ${st.worst.miss} of ${st.worst.o}.`);
  if (st.best) notes.push(`Never missed on a ${st.best.day}: ${st.best.o} of ${st.best.o}.`);
  if (st.was != null && st.now != null && Math.abs(st.now - st.was) >= 15)
    notes.push(`${st.now > st.was ? 'Up' : 'Down'} from ${st.was}% to ${st.now}% over these weeks.`);
  if (st.z) notes.push(`${st.z} missed day${st.z === 1 ? ' was' : 's were'} covered by a streak freeze.`);
  const low = hab.n.charAt(0).toLowerCase() + hab.n.slice(1),
    state = hbState(hab, x),
    say =
      state === 'slip'
        ? `Hi ${first}, how is "${low}" going? If it is not fitting your days, tell me and we will change it.`
        : state === 'run'
          ? `${runWords(x.r, x.w)} on "${low}", ${first}. That is how habits stick.`
          : '';
  // a number or a rating: the answers over the six weeks, and what they add up to
  const ask = isAsk(hab),
    vals = ask ? hist.map(w => hbValsAt(f, hab, w.week) || Array(7).fill(null)) : [],
    flat = vals.flat(),
    vst = valStats(flat),
    half = valStats(flat.slice(0, 21)),
    late = valStats(flat.slice(21)),
    byDay = ask ? DAY_SHORT.map((_, i) => ({ i, st: valStats(vals.map(w => w[i])) })).filter(x => x.st.n >= 3) : [],
    lowDay = byDay.slice().sort((a, b) => a.st.avg - b.st.avg)[0],
    show = v => (v === null ? '–' : hbNum(v));
  if (ask) {
    notes.length = 0;
    if (
      half.n >= 3 &&
      late.n >= 3 &&
      Math.abs(late.avg - half.avg) >= (hab.k === 'rate' ? 0.5 : Math.abs(half.avg) * 0.1)
    )
      notes.push(
        `${late.avg > half.avg ? 'Up' : 'Down'} from an average of ${show(half.avg)} to ${show(late.avg)} over these weeks.`,
      );
    if (lowDay && byDay.length > 2 && lowDay.st.avg < vst.avg - (hab.k === 'rate' ? 0.5 : Math.abs(vst.avg) * 0.1))
      notes.push(
        `Lowest on ${['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'][lowDay.i]}: ${show(lowDay.st.avg)} on average.`,
      );
    if (st.o - st.d >= 3) notes.push(`${st.o - st.d} days were not answered.`);
  }
  openSheet(
    `${sh(hab.n)}<div class="sheet-b" id="hbOne"><div class="between" style="gap:8px"><span class="small muted">${esc(c.name)}${f.sample ? ' · Sample' : ''} · ${esc(hbSub(hab))}</span>${hbPill(state)}</div>
    ${
      ask
        ? `<div class="hb-tiles four" id="hbOneVals"><div><b class="tn">${show(vst.avg)}</b><small>Average${hab.u ? ', ' + esc(hab.u) : hab.k === 'rate' ? ' out of 5' : ''}</small></div><div><b class="tn">${show(vst.last)}</b><small>Latest</small></div><div><b class="tn">${vst.n ? show(vst.min) + ' to ' + show(vst.max) : '–'}</b><small>Lowest to highest</small></div><div><b class="tn">${st.pct == null ? '–' : st.pct + '%'}</b><small>Days answered</small></div></div>${vst.n >= 2 ? chBox(chLine(flat, { ...(hab.k === 'rate' ? { min: 1, max: 5 } : {}), dots: vst.n < 15, h: 110, tone: 'good', say: `${vst.n} answers over six weeks: average ${show(vst.avg)}, latest ${show(vst.last)}`, labels: [wkDate(hist[0].week), 'Today'] })) : ''}`
        : `<div class="hb-tiles four"><div><b class="tn">${x ? x.r : '–'}</b><small>${x && x.w ? 'Weeks' : 'Days'} in a row</small></div><div><b class="tn">${x ? x.b : '–'}</b><small>Best run</small></div><div><b class="tn">${cur && !isWk(hab) ? cur.d + ' of ' + cur.o : x ? x.d + ' of ' + x.o : '–'}</b><small>This week</small></div><div><b class="tn">${st.pct == null || isWk(hab) ? '–' : st.pct + '%'}</b><small>Six weeks</small></div></div>`
    }
    <div class="hb6" id="hb6"><div class="hb6-r hb6-h"><span></span><span class="hbw">${hbDayHead()}</span><span></span></div>${hist
      .map(
        (w, i) =>
          `<div class="hb6-r"><span class="small muted">${i === 5 ? 'This week' : wkDate(w.week)}</span>${w.ds ? hbCells(w.ds, w.week, c, hab, ask ? vals[i] : null) : '<span class="hbw none small muted">Days not sent yet</span>'}<span class="tn small">${ask ? (w.ds ? hbAvgCell(vals[i]) : '') : w.ds && !isWk(hab) ? hbCount(w.ds).d + ' of ' + hbCount(w.ds).o : w.ds ? hbCount(w.ds).d : ''}</span></div>`,
      )
      .join('')}</div>
    <div class="hb-key tiny muted"><span><i class="on"></i>${ask ? 'Answered' : 'Done'}</span><span><i class="miss"></i>${ask ? 'Not answered' : 'Missed'}</span><span><i class="ice"></i>Freeze</span><span><i class="off"></i>Nothing asked</span></div>
    ${got.length ? `<div class="stack" style="gap:4px" id="hbOut"><b class="small">What stands out</b>${notes.length ? notes.map(n => `<span class="small">${esc(n)}</span>`).join('') : '<span class="small muted">Nothing stands out yet.</span>'}<span class="tiny muted">Counted from the days above. An observation to talk about, nothing more.</span></div>` : ''}
    ${cmtMine(c, 'hb', hab.id)}</div><div class="sheet-f"><button class="btn ember" data-act="hbAbout" data-id="${c.id}" data-h="${esc(hab.id)}" data-say="${esc(say)}">${ic('chat')} Message ${esc(first)} about it</button></div>`,
  );
};

/* ---------- a check-in in review: the week's habits, one line each ---------- */
// eslint-disable-next-line no-unused-vars -- drawn by rvWeek in 08s-review.js
function hbReviewLines(c, hab) {
  const set = hbFor(c).set,
    per = (hab && hab.per) || [];
  return per
    .map(x => ({ x, h: set.find(h => h.id === x.id) }))
    .filter(r => r.h)
    .map(
      ({ x, h }) =>
        `<div class="between small" style="gap:10px"><span class="ell">${esc(h.n)}</span><span class="tn" style="flex:none"><b>${x.d} of ${x.o}</b>${x.r > 1 ? ' · ' + x.r + (x.w ? ' weeks' : '') + ' in a row' : ''}${x.z ? ' · freeze' : ''}</span></div>`,
    )
    .join('');
}

/* ---------- a sample client's habits: invented on the device, marked Sample, never stored or sent ---------- */
/* a sample week's seven marks, made to agree with its counts: the run's days at the end, a freeze where one
   is said to have been used, and today left open when it is not done yet */
function sampleMarks(h, x, week, t, seed) {
  const ask = [];
  for (let i = 0; i < 7; i++) {
    const k = addDays(week, i);
    if (k <= t && isDue(h, k)) ask.push(i);
  }
  const out = Array(7).fill('-'),
    wk = h.k === 'wk',
    open = ask.length && addDays(week, ask[ask.length - 1]) === t && x.d < ask.length ? 1 : 0,
    pool = ask.slice(0, ask.length - open),
    miss = Math.max(0, pool.length - x.d),
    // misses sit together early in the week when a run is going, at the end when it is slipping
    at = x.m
      ? pool.length - miss
      : Math.min(Math.max(0, pool.length - miss - Math.min(x.r || 0, pool.length)), seed % 3);
  if (wk) for (let n = 0; n < Math.min(x.d, pool.length); n++) out[pool[Math.floor((n * pool.length) / x.d)]] = '1';
  else pool.forEach((i, j) => (out[i] = j >= at && j < at + miss ? '0' : '1'));
  if (x.z) {
    const z = out.indexOf('0');
    if (z >= 0) out[z] = 'z';
  }
  return out.join('');
}
// eslint-disable-next-line no-unused-vars -- used by hbFor and the client page
function sampleHabits(c) {
  const t = today(),
    w0 = weekStart(t),
    from = addDays(w0, -35),
    seed = parseInt(hashStr(c.id + c.name), 36) || 7,
    rnd = i => ((seed >> (i % 13)) + i * 7) % 10,
    list = [
      { id: 's1', n: 'Hit your protein target', why: '', days: [], from, to: '', auto: 'protein' },
      {
        id: 's2',
        n: 'Walk for 20 minutes after dinner',
        why: 'Helps digestion and winds you down',
        days: [0, 2, 4],
        from,
        to: '',
        tod: 'eve',
      },
      { id: 's3', n: 'Train three times', why: '', k: 'wk', x: 3, from, to: '' },
      {
        id: 's4',
        n: 'Eat a portion of vegetables with two meals',
        why: '',
        k: 'amt',
        amt: 2,
        u: 'meals',
        step: 1,
        days: [],
        from: addDays(w0, -49),
        to: addDays(w0, -22),
      },
      { id: 's5', n: 'Rate your sleep', why: '', k: 'rate', days: [], from, to: '', tod: 'am' },
    ].filter(h => h.id !== 's4' || seed % 3 === 0),
    run = 3 + (seed % 8),
    weeks = Array.from({ length: 8 }, (_, i) => {
      const week = addDays(w0, -7 * (7 - i)),
        cur = i === 7,
        days = cur ? weekdayOf(t) + 1 : 7,
        per = [];
      if (week >= addDays(from, -6)) {
        const d1 = Math.min(days, cur ? days - (seed % 2) : 5 + (rnd(i) % 3));
        per.push({
          id: 's1',
          d: Math.max(0, d1),
          o: days,
          r: cur ? run : 0,
          b: run + 2,
          m: 0,
          ...(cur && seed % 3 === 0 ? { z: 1 } : {}),
        });
        const o2 = cur ? [0, 2, 4].filter(x => x <= weekdayOf(t)).length : 3,
          slip = seed % 2 === 1;
        per.push({
          id: 's2',
          d: cur && slip ? 0 : Math.min(o2, 1 + (rnd(i + 3) % 3)),
          o: o2,
          r: cur && slip ? 0 : 1,
          b: 4,
          m: cur && slip ? 3 : 0,
        });
        per.push({
          id: 's3',
          d: Math.min(3, cur ? Math.min(3, Math.ceil(days / 2)) : 2 + (rnd(i + 5) % 2)),
          o: 3,
          r: cur ? 2 : 0,
          b: 3,
          m: 0,
          w: 1,
        });
      }
      if (seed % 3 === 0 && week >= addDays(w0, -49) && week <= addDays(w0, -22))
        per.push({ id: 's4', d: 6, o: 7, r: 0, b: 11, m: 0 });
      if (cur && seed % 3 === 0) per.push({ id: 's4', d: 0, o: 0, r: 0, b: 11, m: 0, t: 24, of: 28, bu: 1 });
      // a rating asked each morning: answered most days, the answers made up
      if (week >= addDays(from, -6))
        per.push({ id: 's5', d: Math.max(0, days - (rnd(i + 1) % 2)), o: days, r: cur ? 2 : 0, b: 6, m: 0 });
      for (const x of per) {
        const h = list.find(o => o.id === x.id);
        if (h && x.o) x.ds = sampleMarks(cleanHabit(h), x, week, t, seed + i);
        if (x.id === 's5' && x.ds)
          x.vs = [...x.ds].map((m, j) => (m === '1' ? 2 + ((seed + i * 3 + j * 5) % 4) : null));
      }
      return { week, data: { hab: { done: 0, of: 0, per } } };
    });
  return { list, weeks };
}
A.hbsOpen = () => A.tab({ tab: 'hbs' });
/** how many habits are slipping across live clients: the number beside Habits in the side bar */
// eslint-disable-next-line no-unused-vars -- shown by the side bar in 08p-codesk.js
function hbSlipCount() {
  return clientList()
    .filter(c => cgLinked(c) && !coArchived(c))
    .reduce((n, c) => {
      const f = hbFor(c);
      return n + f.set.filter(h => hbState(h, f.per[h.id]) === 'slip').length;
    }, 0);
}

/* ---------- the coach's own habits: a library kept in their coach record, on the server with their account ----------
   A saved habit is what makes the habit (hbBare) with lid its id, area, and len its usual length in weeks.
   A client's copy carries lib, the lid it was set from, so the coach can see who has it. Older saved habits,
   from before December 2026, are given a lid the first time they are listed. */
function hlList() {
  const list = CO.hlib || [];
  if (list.some(h => !h.lid)) {
    CO.hlib = list.map(h => (h.lid ? h : { ...h, lid: 'L' + hashStr(h.n + ':' + Math.random()) }));
    saveCO();
  }
  return CO.hlib || [];
}
const hlGet = lid => hlList().find(h => h.lid === lid);
const hlArea = h =>
  h.area || (HABIT_LIB.find(x => x.n.toLowerCase() === String(h.n || '').toLowerCase()) || {}).area || '';
/** the clients who have a saved habit going now: { c, h } */
function hlHolders(sv) {
  const t = today(),
    low = String(sv.n || '').toLowerCase();
  return hbCands().flatMap(c => {
    const h = ((CO.clients[c.id] || {}).habits || [])
      .map(cleanHabit)
      .filter(Boolean)
      .find(x => !isOver(x, t) && (x.lib ? x.lib === sv.lid : x.n.toLowerCase() === low));
    return h ? [{ c, h }] : [];
  });
}
/** how a saved habit is going this week, across everyone who has it: days done of days asked */
function hlWeek(who) {
  return who.reduce(
    (a, { c, h }) => {
      const r = hbWeekOf(c).rows.find(x => x.h.id === h.id),
        n = r && r.n;
      return n ? { d: a.d + n.d, o: a.o + n.o } : a;
    },
    { d: 0, o: 0 },
  );
}
/** "A tick · 3 times a week, on weekdays · morning · 4 weeks" */
function hlSub(sv) {
  const h = cleanHabit({ ...sv, id: 'x' }) || {};
  return [
    h.auto || habitKind(sv.n).auto
      ? (l => l.charAt(0).toUpperCase() + l.slice(1))(linkSays(h.auto ? h : habitKind(sv.n)) || 'ticks itself')
      : h.k === 'amt'
        ? hbNum(h.amt) + (h.u ? ' ' + h.u : '') + ' a day'
        : h.k === 'avoid'
          ? 'To keep away from'
          : '',
    whenLabel(h),
    h.tod ? TODS.find(x => x[0] === h.tod)[1].toLowerCase() : '',
    sv.len ? sv.len + (sv.len === 1 ? ' week' : ' weeks') : 'ongoing',
  ]
    .filter(Boolean)
    .join(' · ');
}
/** keep a habit set for a client in the coach's own habits, from the tick box on the form; returns its lid */
// eslint-disable-next-line no-unused-vars -- called by A.hbDone in 08wh-habits.js
function hlKeep(h, weeks) {
  const was = hlList().find(x => x.lid === h.lib || x.n.toLowerCase() === h.n.toLowerCase()),
    lid = was ? was.lid : 'L' + hashStr(h.n + ':' + Date.now());
  CO.hlib = [
    { ...hbBare(h), lid, area: (was && was.area) || hlArea(h) || HF.area || '', len: weeks || 0 },
    ...hlList().filter(x => x.lid !== lid),
  ].slice(0, 60);
  saveCO();
  return lid;
}

let HLQ = '';
I.hlQ = el => {
  HLQ = el.value;
  const at = el.selectionStart;
  render();
  const again = /** @type {HTMLInputElement} */ ($('#hlQ'));
  if (again) {
    again.focus();
    again.setSelectionRange(at, at);
  }
};
function hlPage() {
  const list = hlList(),
    q = HLQ.trim().toLowerCase(),
    hit = h => !q || (h.n + ' ' + (h.why || '')).toLowerCase().includes(q),
    mine = list.filter(hit),
    starters = HABIT_LIB.map((h, i) => ({ h, i })).filter(({ h }) => hit(h) && !list.some(x => x.n === h.n)),
    groups = [...HABIT_AREAS, ['', 'Other']],
    head = hbHead('Your own habits, kept in your account, to set for any client.'),
    row = sv => {
      const who = hlHolders(sv),
        n = who.length,
        wk = hlWeek(who);
      return `<div class="hl-r"><button class="grow hl-t" data-act="hlOpen" data-l="${esc(sv.lid)}"><b>${esc(sv.n)}</b><small class="muted">${esc(hlSub(sv))}</small></button><span class="tn small muted hl-n">${n ? n + (n === 1 ? ' client' : ' clients') : 'No clients'}${wk.o ? `<small class="hl-wk">${wk.d} of ${wk.o} this week</small>` : ''}</span><button class="btn sm ghost" data-act="hlAssign" data-l="${esc(sv.lid)}">Assign</button></div>`;
    };
  return `${head}${hbAskHtml()}
  ${list.length > 4 || q ? `<div class="searchbar">${ic('search')}<input id="hlQ" type="text" placeholder="Search habits" autocomplete="off" data-on="hlQ" value="${esc(HLQ)}"></div>` : ''}
  ${
    mine.length
      ? groups
          .map(([k, l]) => {
            const g = mine.filter(h => hlArea(h) === k);
            return g.length
              ? `<section class="card hl-g" data-area="${k}"><h2>${l}</h2>${g.map(row).join('')}</section>`
              : '';
          })
          .join('')
      : `<section class="card stack" id="hlEmpty"><h2>${q ? 'Nothing found in your habits' : 'No habits of your own yet'}</h2><p class="small muted">Write the habits you set most, with how often, which days and for how long, and assign any of them to one client or many. Each client gets a copy of their own.</p>${q ? '' : `<button class="btn sm" data-act="hlNew" style="align-self:flex-start">${ic('plus')} New habit</button>`}</section>`
  }
  ${
    starters.length
      ? `<section class="card stack" id="hlStart"><div><h2>Ember's starters</h2><p class="small muted">Add one to your habits to word it your own way.</p></div>${groups
          .map(([k, l]) => {
            const g = starters.filter(({ h }) => h.area === k);
            return g.length
              ? `<div class="tiny muted hl-a">${l}</div>${g
                  .map(
                    ({ h, i }) =>
                      `<div class="hl-r"><span class="grow hl-t"><b>${esc(h.n)}</b>${h.why ? `<small class="muted">${esc(h.why)}</small>` : ''}</span><button class="btn sm ghost" data-act="hlNew" data-at="${i}" aria-label="Add ${esc(h.n)} to your habits">${ic('plus')}<span class="hl-bl"> Add to mine</span></button></div>`,
                  )
                  .join('')}`
              : '';
          })
          .join('')}</section>`
      : ''
  }
  <p class="tiny muted">Changing one of your habits changes nothing a client has unless you choose to update theirs too. You see the days a client did a habit you set, their counts and their runs. Their own habits and notes stay with them.</p>`;
}

/* the form for one of the coach's own habits: the habit form from 08wh-habits.js, in mode 'lib' */
function hlForm(src, lid, title) {
  const from = today();
  HF = {
    mode: 'lib',
    list: [],
    title,
    lid,
    area: hlArea(src) || HABIT_AREAS[0][0],
    ed: { id: 'x', n: '', why: '', days: [], from, to: src.len ? endOf(from, src.len) : '', ...hbBare(src) },
  };
  openSheet(`${sh(title)}<div class="sheet-b" id="hbBody"></div><div class="sheet-f" id="hbFoot"></div>`, true);
  hbDraw();
}
A.hlNew = ({ at } = {}) => {
  closeSheet();
  hlForm(at != null && at !== '' ? HABIT_LIB[+at] || {} : {}, '', 'New habit');
};
A.hlEdit = ({ l }) => {
  const sv = hlGet(l);
  if (!sv) return;
  closeSheet();
  hlForm(sv, sv.lid, 'Change habit');
};
A.hbAr = ({ k }, el) => {
  HF.area = k;
  $$('#hfAr .chip-b').forEach(b => b.setAttribute('aria-pressed', String(b === el)));
};
let HLP = null; // a change waiting on "update theirs too"
const HL_KEYS = ['n', 'why', 'k', 'amt', 'u', 'step', 'x', 'tod', 'days'];
// eslint-disable-next-line no-unused-vars -- called by A.hbDone in 08wh-habits.js
function hlSave(h, weeks) {
  const old = HF.lid ? hlGet(HF.lid) : null,
    sv = {
      ...hbBare(h),
      lid: old ? old.lid : 'L' + hashStr(h.n + ':' + Date.now()),
      area: HF.area || '',
      len: weeks || 0,
    };
  if (!old && hlList().some(x => x.n.toLowerCase() === sv.n.toLowerCase()))
    return toast('You already have a habit with that name.');
  CO.hlib = old ? hlList().map(x => (x.lid === old.lid ? sv : x)) : [sv, ...hlList()].slice(0, 60);
  saveCO();
  closeSheet();
  HBV = 'mine';
  render();
  const same =
      old && JSON.stringify(HL_KEYS.map(k => hbBare(old)[k])) === JSON.stringify(HL_KEYS.map(k => hbBare(sv)[k])),
    who = old && !same ? hlHolders(old) : [];
  if (!who.length) return toast(old ? 'Saved.' : 'Added to your habits.');
  HLP = { lid: sv.lid, who: who.map(x => x.c.id) };
  openSheet(
    `${sh('Update it for your clients too?')}<div class="sheet-b" id="hlAsk"><p class="small">${who.length === 1 ? esc(who[0].c.name) + ' has' : who.length + ' clients have'} "${esc(sv.n)}" going. Saved, your habit has changed; theirs is as it was until you update it.</p><p class="small muted">Updating changes what to do, how often and which days. Their run carries on, and when it started and ends stay as they are.</p><div class="list">${who.map(x => `<div class="res"><span class="grow"><span class="n">${esc(x.c.name)}</span><span class="s">${esc(hbSub(x.h))}</span></span></div>`).join('')}</div></div><div class="sheet-f"><div class="row" style="gap:10px;width:100%"><button class="btn ghost" data-act="hlKeepTheirs" style="flex:1">Only my habit</button><button class="btn" data-act="hlPush" style="flex:1">Update theirs too</button></div></div>`,
  );
}
A.hlKeepTheirs = () => {
  HLP = null;
  closeSheet();
  toast('Saved. Your clients keep the version they have.');
};
A.hlPush = async () => {
  if (!HLP) return;
  const sv = hlGet(HLP.lid),
    ids = HLP.who;
  HLP = null;
  closeSheet();
  if (!sv) return;
  let sent = 0;
  for (const id of ids) {
    const c = getClient(id);
    if (!c) continue;
    const mine = hlHolders(sv).find(x => x.c.id === id);
    if (!mine) continue;
    const { id: hid, from, to, off, gaps, src } = mine.h,
      list = ((CO.clients[c.id] || {}).habits || []).map(cleanHabit).filter(Boolean);
    const next = putIn(list, {
      id: hid,
      from,
      to,
      off,
      gaps,
      src,
      lib: sv.lid,
      ...hbBare(sv),
      ...(sv.k && sv.k !== 'wk' ? {} : habitKind(sv.n)),
    });
    if (!(await hbSendTo(c, next))) continue;
    sent++;
  }
  saveCO();
  render();
  toast(sent ? 'Updated for ' + sent + ' client' + (sent === 1 ? '' : 's') + '.' : 'Nothing was sent.');
};
A.hlDup = ({ l }) => {
  const sv = hlGet(l);
  if (!sv) return;
  let n = sv.n + ' (copy)';
  for (let i = 2; hlList().some(x => x.n === n); i++) n = sv.n + ' (copy ' + i + ')';
  CO.hlib = [{ ...sv, n: n.slice(0, 80), lid: 'L' + hashStr(n + ':' + Date.now()) }, ...hlList()].slice(0, 60);
  saveCO();
  closeSheet();
  render();
  toast('Duplicated.');
};
A.hlDel = ({ l }) => {
  CO.hlib = hlList().filter(x => x.lid !== l);
  saveCO();
  closeSheet();
  render();
  toast('Removed from your habits. Clients who have it keep it.');
};
A.hlGo = ({ id }) => {
  closeSheet();
  A.coClientAt({ id, t: 'habits' });
};
/* one saved habit: what it is, and who has it going */
A.hlOpen = ({ l }) => {
  const sv = hlGet(l);
  if (!sv) return;
  const who = hlHolders(sv);
  openSheet(
    `${sh(esc(sv.n))}<div class="sheet-b" id="hlPage"><p class="small muted">${esc(hlSub(sv))}</p>${sv.why ? `<p class="small">${esc(sv.why)}</p>` : ''}
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="hlAssign" data-l="${esc(sv.lid)}">Assign</button><button class="btn sm ghost" data-act="hlEdit" data-l="${esc(sv.lid)}">Change</button><button class="btn sm ghost" data-act="hlDup" data-l="${esc(sv.lid)}">Duplicate</button><button class="btn sm ghost" data-act="hlDel" data-l="${esc(sv.lid)}">Delete</button></div>
    <h3 style="margin-top:6px">Who has it</h3>${
      who.length
        ? `<div class="list" id="hlWho">${who
            .map(({ c, h }) => {
              const x = hbFor(c).per[h.id];
              return `<button class="res" data-act="hlGo" data-id="${c.id}" style="text-align:left"><span class="grow"><span class="n">${esc(c.name)}</span><span class="s">${esc(hbLine(h, x))}</span></span>${hbPill(hbState(h, x))}</button>`;
            })
            .join('')}</div>`
        : `<p class="small muted">Nobody has it going yet.</p>`
    }<p class="tiny muted">The Habits page shows each client's week, day by day.</p></div>`,
  );
};
/* assign: the habit, ready to change for this send, and who gets it */
A.hlAssign = ({ l }) => {
  const sv = hlGet(l);
  if (!sv) return;
  if (!clientList().some(cgLinked))
    return toast('Habits are set for clients with their own Ember account. Invite one first.');
  closeSheet();
  const from = today();
  HM = { to: 'pick', tag: '', ids: {} };
  hbOpen(
    'many',
    [
      {
        id: 'h' + hashStr(sv.lid + ':' + Date.now()),
        ...hbBare(sv),
        lib: sv.lid,
        from,
        to: sv.len ? endOf(from, sv.len) : '',
      },
    ],
    'Assign "' + sv.n + '"',
  );
  HF.lib = sv.lid;
  hbDraw();
};

/* ---------- habits on the coach's calendar of a client (08vj-calendar.js) ----------
   Ahead and today: the practise days of each habit the coach set. A past week shows its count once, on its
   Sunday; which days were done is on the client's Habits section, where the week's marks are drawn. */
// eslint-disable-next-line no-unused-vars -- drawn by calDay in 08vj-calendar.js
function hbCalDay(c, D, k) {
  if (D.me || !(c.kind === 'sample' || cgLinked(c))) return [];
  const { set, weeks, sample } = hbFor(c),
    tk = today(),
    act = `data-act="ccTab" data-t="habits"`;
  if (k >= tk) {
    const hs = set.filter(h => isDue(h, k));
    if (!hs.length) return [];
    const wkPart = h =>
      h.x +
      (h.x === 1 ? ' time' : ' times') +
      ' this week, on whichever ' +
      (h.days.length ? 'of its days' : 'days') +
      ' suit';
    return [
      {
        kind: 'hab',
        icon: 'flame',
        label: hs.length === 1 ? 'Habit: ' + hs[0].n : hs.length + ' habits',
        sub:
          (hs.length === 1
            ? hs[0].k === 'wk'
              ? wkPart(hs[0])
              : 'A practise day'
            : hs.map(h => h.n + (h.k === 'wk' ? ' (' + h.x + ' this week)' : '')).join(', ')) +
          (sample ? '. Sample' : ''),
        act,
      },
    ];
  }
  if (wdOf(k) !== 6) return [];
  const w = weeks.find(x => x.week === weekStart(k));
  if (!w) return [];
  const t = (w.data.hab.per || []).reduce((a, x) => ({ d: a.d + (x.d || 0), o: a.o + (x.o || 0) }), { d: 0, o: 0 });
  if (!t.o) return [];
  return [
    {
      kind: 'hab',
      done: t.d >= t.o ? 1 : 0,
      icon: 'flame',
      label: 'Habits this week',
      sub: t.d + ' of ' + t.o + ' done across the week' + (sample ? '. Sample' : ''),
      act,
    },
  ];
}
/* from a day on the client's calendar: the habit sheet, with that day as the start */
A.hbFromDay = ({ date }) => {
  const c = getClient(CC);
  if (!c || !cgLinked(c)) return;
  closeSheet();
  hbOpen('coach', (CO.clients[c.id] || {}).habits || [], 'Habits for ' + c.name);
  HF.from = /^\d{4}-\d\d-\d\d$/.test(date || '') && date >= today() ? date : today();
  hbDraw();
};

/* ---------- Your habits first, and habits set by talking to Ember AI ----------
   Plan 10 of "Coach walkthrough part two, 7 Dec" (https://claude.ai/artifact/SkW8nAXKFN9UacEz1NYeTE), approved by
   the owner 7 December 2026: the coach's own habits are the page's first view and clients the second, with the
   view switch, New habit and Assign in one row of the header; and a box where the coach says what to set and for
   whom ("All my female clients: a 10 minute walk after dinner, Wednesday and Friday, for six weeks").

   The rules (habittalk.js has the ones that can be tested on their own):
   - Ember AI is told the coach's words, the last few turns, the draft and the names of the coach's own tags.
     Never a client's name, figure or anything a client shares.
   - It drafts the habits and describes who they are for; who that is, is worked out here from what the app holds
     (audienceOf). A client's sex is known only when they share Weight: anyone it cannot tell for is listed apart
     to tick by hand, never guessed. A programme is the one the coach gave (their own record).
   - The draft opens unsaved in the habit sheet, marked "Drafted by Ember AI · not saved". Nothing reaches a client
     until the coach presses Assign, and each client gets a copy of their own, exactly as when set by hand.
   - A sample client is assigned on this device only and sent to nobody, as the weigh-ins and photos of Plan 7.
   - Each turn is one request against the day's allowance. Nothing from a client's habits goes to Ember AI. */
const htOn = () => typeof ptOn === 'function' && ptOn();
/* the sample clients' sex, invented with them: a sample stands for someone who shares Weight */
const SAMPLE_SEX = {
  'Aoife Brennan': 'f',
  'Conor Devlin': 'm',
  'Niamh Kilroy': 'f',
  'Darragh Feeney': 'm',
  'Sinead Fahy': 'f',
  'Tomas Hegarty': 'm',
  'Ciara Mulvey': 'f',
  'Eoin Brannigan': 'm',
};
/* the clients a habit can be set for: those with their own account, and the samples (kept on this device) */
const hbCands = () => clientList().filter(c => (cgLinked(c) || c.kind === 'sample') && !coArchived(c));
/** set a client's habits: sent to a client with an account, kept on this device for a sample */
async function hbSendTo(c, list) {
  if (c.kind === 'sample') {
    recOf(c.id).habits = list;
    return true;
  }
  if (!(await pushAssign(c.uid, 'habits', { list }))) return false;
  recOf(c.id).habits = list;
  return true;
}
/* what the app knows of each client to work out who a description means; nothing here is sent anywhere */
function htPeople() {
  return hbCands().map(c => {
    const rec = CO.clients[c.id] || {},
      v = c.view,
      sex =
        c.kind === 'sample'
          ? SAMPLE_SEX[c.name] || null
          : (c.share || {}).weight && v && v.profile && (v.profile.sex === 'f' || v.profile.sex === 'm')
            ? v.profile.sex
            : null,
      given = rec.progId && S.progs && S.progs[rec.progId];
    return {
      id: c.id,
      name: c.name,
      tags: coTagsOf(c),
      sex,
      prog: (given && given.n) || (rec.prog && rec.prog.n) || '',
    };
  });
}

/* the page's header: the view switch, New habit and Assign in one row */
function hbHead(sub) {
  const n = (CO.hlib || []).length,
    // the count beside Habits in the side bar is of clients' habits: said on the switch, so it leads somewhere
    slip = hbSlipCount(),
    seg = `<div class="seg" id="hbView" role="tablist" data-tour="hbs.mine"><button data-act="hbsView" data-k="mine" aria-pressed="${HBV === 'mine'}">Your habits${n ? ' <span class="tn muted">' + n + '</span>' : ''}</button><button data-act="hbsView" data-k="clients" aria-pressed="${HBV === 'clients'}">Clients${slip ? ` <span class="tn hb-slipn" title="${slip === 1 ? '1 habit' : slip + ' habits'} slipping">${slip}</span>` : ''}</button></div>`;
  return typeof libHead === 'function'
    ? libHead(
        'Habits',
        sub,
        `<div class="row hb-hd">${seg}<button class="btn sm ghost" data-act="hlNew" id="hbNewB">${ic('plus')} New habit</button><button class="btn sm" data-act="hbMany" id="hbAssignB">Assign</button></div>`,
      )
    : '';
}

/* ---------- the box ---------- */
const HTA = { t: '', busy: false, err: '', q: false };
function hbAskHtml() {
  if (!htOn()) return '';
  const tag = [...new Set(hbCands().flatMap(c => coTagsOf(c)))][0],
    eg = [
      'Everyone: drink 2 litres of water a day, ongoing',
      'My female clients: a 10 minute walk after dinner, Wednesday and Friday, for 6 weeks',
      tag
        ? `Clients tagged ${tag}: protein at every meal for 4 weeks`
        : 'Lights out by 11 on weeknights for 4 weeks, everyone',
    ];
  return `<section class="card pt-ask ht-ask" id="htAsk"><h2>${ic('spark')}Set habits with Ember AI</h2><p class="small muted">Say what to practise, how often, for how long and who it is for. Ember AI drafts it, you see which clients it matches and change anything, and nothing reaches a client until you assign it.</p>
    <div class="pt-box big"><textarea class="inp" id="htAskT" rows="2" placeholder="All my female clients: a 10 minute walk after dinner, Wednesday and Friday, for 6 weeks" data-on="htAskIn" aria-label="Say what habit to set, and for whom" autocomplete="off" maxlength="${HT_ASK_MAX}"${HTA.busy ? ' disabled' : ''}>${esc(HTA.t)}</textarea>${ptMic('#htAskT')}<button class="icon-btn solid pt-go" data-act="htAsk" aria-label="Draft it with Ember AI"${HTA.busy ? ' disabled' : ''}>${ic('send')}</button></div>
    ${HTA.busy ? `<p class="small muted ht-busy" id="htBusy"><span class="spinner sm"></span> Ember AI is drafting it</p>` : HTA.err ? `<p class="small ${HTA.q ? 'ht-q' : 'ht-err'}" id="htErr">${HTA.q ? `<b>Ember AI asks:</b> ` : ''}${esc(HTA.err)}${HTA.q ? ' Add it to what you wrote and send again.' : ''}</p>` : `<div class="chips pt-hints">${eg.map(s => `<button class="chip-b" data-act="htEg" data-t="${esc(s)}">${esc(s)}</button>`).join('')}</div>`}</section>`;
}
I.htAskIn = el => (HTA.t = el.value);
A.htEg = ({ t }) => {
  const el = /** @type {HTMLTextAreaElement} */ ($('#htAskT'));
  if (!el) return;
  HTA.t = el.value = t;
  el.focus();
};
/* from anywhere (the Library's box): go to the Habits page with the words, and draft */
A.hbAskGo = ({ t } = {}) => {
  HBV = 'mine';
  HTA.t = String(t || '').slice(0, HT_ASK_MAX);
  HTA.err = '';
  closeAll();
  A.tab({ tab: 'hbs' });
  if (HTA.t.trim().length >= 6) A.htAsk();
};
A.htAsk = async () => {
  const el = /** @type {HTMLTextAreaElement} */ ($('#htAskT')),
    text = (el ? el.value : HTA.t).trim();
  if (HTA.busy) return;
  if (text.length < 6) {
    if (el) el.focus();
    return toast('Say what habit to set first, in a line or two.');
  }
  if (!htOn()) return toast('Ember AI is not available in this view.');
  if (AI.dict) AI.dict.stop().catch(() => {});
  HTA.t = text;
  HTA.busy = true;
  HTA.err = '';
  render();
  const T = { turns: [], hist: [], who: null, busy: false, t: '' },
    got = await htTurn(T, text, []);
  HTA.busy = false;
  if (!got) {
    const last = T.turns[T.turns.length - 1];
    HTA.err = last ? last.t : 'Ember AI could not draft that. Try saying it another way.';
    HTA.q = !!(last && last.q);
    return render();
  }
  HTA.t = '';
  render();
  htOpen(T, got);
};

/* ---------- one turn: the habits as they stand go, and come back whole ---------- */
async function htTurn(T, text, list) {
  text = String(text || '')
    .trim()
    .slice(0, HT_ASK_MAX);
  T.turns.push({ who: 'me', t: text });
  T.busy = true;
  try {
    const r = habitTalkCheck(
      await AI.sample.json(
        [
          'habit_talk',
          {
            ask: text,
            talk: htHistory(T.turns.slice(0, -1)),
            draft: talkDraftJson(list, T.who),
            tags: [...new Set(hbCands().flatMap(c => coTagsOf(c)))].slice(0, 30).join(', '),
            today: today(),
          },
        ],
        { cache: false, modelTier: 'default' },
      ),
    );
    T.busy = false;
    if (!r) throw Object.assign(new Error('nothing usable'), { code: 'invalid_json' });
    if ('q' in r) {
      T.turns.push({ who: 'ai', t: r.q, q: 1 });
      return null;
    }
    const byName = new Map(list.map(h => [h.n.toLowerCase(), h])),
      next = r.habits
        .map(d => {
          const was = byName.get(d.n.toLowerCase()),
            base = toHabit(d, today(), was ? was.id : 'h' + hashStr(d.n + ':' + Date.now() + Math.random()));
          return cleanHabit({
            ...base,
            ...(was && was.lib ? { lib: was.lib } : {}),
            ...(d.k === 'tick' || d.k === 'wk' ? habitKind(d.n) : {}),
          });
        })
        .filter(Boolean);
    if (!next.length) throw Object.assign(new Error('nothing usable'), { code: 'invalid_json' });
    const first = !list.length,
      lines = first ? [] : habitsDiff(list, next),
      whoChanged = JSON.stringify(T.who) !== JSON.stringify(r.who);
    T.hist.push({ list, who: T.who });
    T.who = r.who;
    if (!first && whoChanged) lines.push('Who: ' + (r.who.words || 'changed'));
    T.turns.push({
      who: 'ai',
      t: r.say || (first ? 'Here is a draft.' : 'Done.'),
      lines,
      h: T.hist.length - 1,
      same: !first && !lines.length,
    });
    return { list: next, whoChanged: first || whoChanged };
  } catch (e) {
    T.busy = false;
    T.turns.push({ who: 'ai', t: aiError(e), err: 1, again: text });
    return null;
  }
}

/* the draft opens in the habit sheet for several clients, with who it matched already ticked */
function htOpen(T, got) {
  HM = { to: 'pick', tag: '', ids: {}, ai: T, aud: null };
  hbOpen('many', got.list, 'Drafted with Ember AI');
  htWho();
  hbDraw();
}
/* work out who the description means, and tick them */
function htWho() {
  if (!HM || !HM.ai) return;
  const who = HM.ai.who || { all: 1, words: 'Everyone' },
    aud = audienceOf(htPeople(), who);
  HM.aud = { ...aud, words: who.words || 'Everyone', sex: who.sex || '' };
  HM.to = 'pick';
  HM.ids = Object.fromEntries(aud.hit.map(id => [id, true]));
}
/* Ember AI beside the draft: what it did, what changed, a line to ask for a change, Undo */
// eslint-disable-next-line no-unused-vars -- drawn by hbDraw in 08wh-habits.js
function htPanel() {
  const T = HM.ai,
    turns = T.turns.filter(t => t.who === 'ai').slice(-1),
    last = turns[0],
    canUndo = last && !last.err && !last.q && !last.undone && last.h === T.hist.length - 1 && last.h > 0;
  return `<div class="ht-panel stack" id="htPanel"><div class="row" style="gap:8px;flex-wrap:wrap"><span class="pill gold">${ic('spark')}Drafted by Ember AI · not saved</span></div>${
    last
      ? `<div class="pt-ai${last.err ? ' err' : ''}${last.undone ? ' undone' : ''}" id="htSay"><p class="small">${esc(last.t)}</p>${
          last.lines && last.lines.length
            ? `<ul class="small">${last.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>`
            : last.same
              ? '<p class="tiny muted">Nothing in the draft changed.</p>'
              : ''
        }${canUndo ? `<button class="link" data-act="htUndo">Undo</button>` : ''}${last.err && last.again ? `<button class="link" data-act="htAgain">Try again</button>` : ''}</div>`
      : ''
  }<div class="pt-box"><textarea class="inp" id="htMoreT" rows="1" placeholder="Ask for a change" data-on="htMoreIn" aria-label="Ask Ember AI for a change" autocomplete="off" maxlength="${HT_ASK_MAX}"${T.busy ? ' disabled' : ''}>${esc(T.t)}</textarea>${ptMic('#htMoreT')}<button class="icon-btn solid pt-go" data-act="htMore" aria-label="Ask Ember AI"${T.busy ? ' disabled' : ''}>${ic('send')}</button></div>${T.busy ? '<p class="small muted"><span class="spinner sm"></span> Ember AI is changing it</p>' : ''}<p class="tiny muted">Ember AI is told your words and the names of your tags, never anything about a client. Tap a habit to change it by hand.</p></div>`;
}
I.htMoreIn = el => HM && HM.ai && (HM.ai.t = el.value);
async function htMoreSay(text) {
  if (!HM || !HM.ai || HM.ai.busy) return;
  const T = HM.ai;
  text = String(text || '').trim();
  if (text.length < 2) return toast('Say what to change first.');
  T.t = '';
  T.busy = true;
  hbDraw();
  const got = await htTurn(T, text, HF.list);
  if (!HF || HF.mode !== 'many' || !HM || HM.ai !== T) return; // the sheet was closed while it was written
  if (got) {
    HF.list = got.list;
    if (got.whoChanged) htWho();
  }
  hbDraw();
}
A.htMore = () => {
  const el = /** @type {HTMLTextAreaElement} */ ($('#htMoreT'));
  htMoreSay(el ? el.value : HM && HM.ai ? HM.ai.t : '');
};
A.htAgain = () => {
  const T = HM && HM.ai,
    last = T && T.turns[T.turns.length - 1];
  if (last && last.again) {
    T.turns.pop();
    T.turns.pop();
    htMoreSay(last.again);
  }
};
A.htUndo = () => {
  const T = HM && HM.ai;
  if (!T || !T.hist.length) return;
  const last = T.turns.filter(t => t.who === 'ai').slice(-1)[0];
  if (!last || last.h !== T.hist.length - 1) return;
  const was = T.hist.pop(),
    whoChanged = JSON.stringify(was.who) !== JSON.stringify(T.who);
  HF.list = was.list;
  T.who = was.who;
  last.undone = 1;
  if (whoChanged) htWho();
  hbDraw();
  toast('Back as it was.');
};
/* the foot of the drafted sheet: keep the habits in your own, and assign */
// eslint-disable-next-line no-unused-vars -- drawn by hbDraw in 08wh-habits.js
function htFoot() {
  const n = hbManyWho().length,
    kept = HF.list.length && HF.list.every(h => h.lib && hlGet(h.lib));
  return `<div class="row" style="gap:10px;width:100%"><button class="btn ghost" data-act="htKeep" style="flex:1"${kept ? ' disabled' : ''}>${kept ? 'In your habits' : 'Save to your habits'}</button><button class="btn" data-act="hbSave" id="htAssign" style="flex:1" aria-label="Assign to ${n} client${n === 1 ? '' : 's'}"${n ? '' : ' disabled'}>${n ? 'Assign to ' + n : 'Assign'}</button></div>`;
}
A.htKeep = () => {
  if (!HF || !HF.list.length) return;
  HF.list = HF.list.map(h => ({ ...h, lib: hlKeep(h, Math.round(weeksOf(h))) }));
  hbDraw();
  toast(HF.list.length === 1 ? 'Saved to your habits.' : HF.list.length + ' saved to your habits.');
};
/* who the description matched: said first, above the usual choice of who gets it */
// eslint-disable-next-line no-unused-vars -- drawn by hbManyPick
function htWhoHtml() {
  const a = HM.aud;
  if (!a) return '';
  const name = id => (getClient(id) || {}).name || '',
    u = a.unknown.length;
  return `<div class="ht-who" id="htWho"><p class="small"><b>${esc(a.words)}</b>: ${a.hit.length ? a.hit.length + (a.hit.length === 1 ? ' client matches.' : ' clients match.') : 'no client matches yet.'}</p>${
    u
      ? `<p class="small muted" id="htUnknown">${u === 1 ? esc(name(a.unknown[0].id)) + " doesn't" : u + " clients don't"} share ${a.sex ? 'Weight' : 'what this needs'}, so Ember can't tell whether they match. Tick by hand anyone below who should have it.</p>`
      : ''
  }${a.unmatched.length ? `<p class="small muted" id="htUnmatched">Not found among your clients or tags: ${a.unmatched.map(esc).join(', ')}.</p>` : ''}</div>`;
}
