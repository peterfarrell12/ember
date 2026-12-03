/* ================= habits, the coach's side (round two, December 2026) =================
   The rules are in habits.js and the client's screens in 08wh-habits.js. This file holds:
     - the habit library, by area, that a coach starts a habit from (HABIT_LIB); each can name what comes next
     - what a coach knows of each habit of each client (hbFor), from the weekly summaries the client's app
       sends: counts and runs, never the dates, the amounts or the client's notes
     - the Habits page: every client's habits in one place, on a computer and a phone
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
    set = sample ? sm.list.map(cleanHabit) : ((CO.clients[c.id] || {}).habits || []).map(cleanHabit).filter(Boolean),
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

/* ---------- the section on a client's page ---------- */
// eslint-disable-next-line no-unused-vars -- drawn by cvHabits in 08q-clientpage.js
function cgHabitsCard(c) {
  if (!cgLinked(c) && c.kind !== 'sample') return '';
  const { set, weeks, per, sample } = hbFor(c),
    first = c.name.split(' ')[0];
  return `<section class="card stack wide" id="cvHab"><div class="between"><h2>Habits</h2>${sample ? '<span class="pill">Sample</span>' : `<button class="link" data-act="coHabits">${set.length ? 'Change' : 'Set'}</button>`}</div>${
    set.length
      ? `<div class="hb-cv">${set
          .map(h => {
            const x = per[h.id],
              st = hbState(h, x),
              low = h.n.charAt(0).toLowerCase() + h.n.slice(1),
              say =
                st === 'built'
                  ? `You kept up "${low}" for its whole run, ${first}. That one is yours now.`
                  : st === 'run'
                    ? `${runWords(x.r, x.w)} on "${low}", ${first}. That is how habits stick.`
                    : st === 'slip'
                      ? `Hi ${first}, how is "${low}" going? If it is not fitting your days, tell me and we will change it.`
                      : '',
              nx = (st === 'built' || st === 'done') && !sample && !hbFollowed(set, h) ? hbNextOf(h.n) : null;
            return `<div class="cv-hab"><div class="between" style="gap:8px;align-items:flex-start"><span class="grow" style="min-width:0"><b class="small">${esc(h.n)}</b><div class="tiny muted">${esc(hbSub(h))}</div></span>${x && st === 'run' ? `<span class="pill good tn">${x.r}${x.w ? ' weeks' : ''} in a row</span>` : x && st === 'slip' ? `<span class="pill gold">Missed ${x.m}</span>` : hbPill(st)}</div>${hbCoachBars(h, weeks)}<div class="small">${hbLine(h, x)}</div>${
              say && !sample
                ? `<div class="row" style="gap:14px;flex-wrap:wrap"><button class="link" data-act="hbSay" data-id="${c.id}" data-say="${esc(say)}">${st === 'slip' ? 'Check in with them' : 'Say well done'}</button>${nx || st === 'built' || st === 'done' ? `<button class="link" data-act="coHabitNext" data-id="${c.id}" data-h="${esc(h.id)}">Choose what comes next</button>` : ''}</div>`
                : (st === 'done' || st === 'built') && !sample && !hbFollowed(set, h)
                  ? `<button class="link" data-act="coHabitNext" data-id="${c.id}" data-h="${esc(h.id)}" style="align-self:flex-start">Choose what comes next</button>`
                  : ''
            }</div>`;
          })
          .join('')}</div>`
      : `<p class="small muted">Small things to practise on the days you choose: a tick, an amount, a number of times a week, or something to keep away from. They show first on their To do today list, and each day in a row builds a run they see.</p>`
  }<p class="tiny muted">You see counts and runs of days, not which days. The bars are the last eight weeks. A streak freeze covers a practise day they missed, so a run carries on.</p></section>`;
}
/* a message opens in the conversation with the coach's words ready to change; nothing is sent by itself */
A.hbSay = ({ id, say }) => chatWith(id, say);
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
  if (!clientList().some(cgLinked))
    return toast('Habits are set for clients with their own Ember account. Invite one first.');
  HM = { to: 'all', tag: '', ids: {} };
  hbOpen('many', [], 'A habit for several clients');
};
function hbManyWho() {
  const cs = clientList().filter(c => cgLinked(c) && !coArchived(c));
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
  const cs = clientList().filter(c => cgLinked(c) && !coArchived(c)),
    tags = [...new Set(cs.flatMap(c => coTagsOf(c)))],
    n = hbManyWho().length;
  return `<div class="stack" style="gap:8px" id="hmWho"><div class="f">Who gets ${HF.list.length === 1 ? 'it' : 'them'}<div class="chips">${[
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
              `<button class="chk" data-act="hbManyId" data-id="${c.id}" aria-pressed="${HM.ids[c.id] ? 'true' : 'false'}"><span class="tb">${HM.ids[c.id] ? ic('check') : ''}</span><span class="grow">${esc(c.name)}</span>${hbHasAny(c, HF.list) ? '<small class="muted">Has it</small>' : ''}</button>`,
          )
          .join('')
      : ''
  }<p class="tiny muted">${n} client${n === 1 ? '' : 's'}. Anyone who already has it going is left as they are. ${HF.list.length === 1 ? 'It is' : 'They are'} added to the habits each already has, and each client sees ${HF.list.length === 1 ? 'it' : 'them'} first on their To do today.</p></div>`;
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
    if (!(await pushAssign(c.uid, 'habits', { list }))) continue;
    recOf(c.id).habits = list;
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
  HBV = 'clients'; // 'clients' or 'mine'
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
  const seg = `<div class="seg" id="hbView" role="tablist"><button data-act="hbsView" data-k="clients" aria-pressed="${HBV === 'clients'}">Clients</button><button data-act="hbsView" data-k="mine" aria-pressed="${HBV === 'mine'}">Your habits${(CO.hlib || []).length ? ' <span class="tn muted">' + CO.hlib.length + '</span>' : ''}</button></div>`;
  if (HBV === 'mine') return hlPage(seg);
  const cs = clientList().filter(c => c.kind !== 'me' && !coArchived(c) && (cgLinked(c) || c.kind === 'sample')),
    rows = cs.flatMap(c => {
      const f = hbFor(c);
      return f.set.map(h => ({ c, h, x: f.per[h.id], st: hbState(h, f.per[h.id]), weeks: f.weeks, sample: f.sample }));
    }),
    counts = k => rows.filter(r => r.st === k).length,
    filters = [
      ['all', 'All', rows.length],
      ['slip', 'Slipping', counts('slip')],
      ['run', 'On a run', counts('run')],
      ['built', 'Built', counts('built')],
      ['done', 'Finished', counts('done')],
      ['hold', 'On hold', counts('hold')],
    ].filter(f => f[0] === 'all' || f[2]),
    order = { slip: 0, run: 1, ok: 2, none: 3, built: 4, done: 5, soon: 6, hold: 7 },
    shown = rows.filter(r => HBF === 'all' || r.st === HBF).sort((a, b) => order[a.st] - order[b.st]),
    live = rows.filter(r => !['done', 'built', 'hold', 'soon'].includes(r.st)),
    wk = live.reduce((a, r) => ({ d: a.d + (r.x ? r.x.d : 0), o: a.o + (r.x ? r.x.o : 0) }), { d: 0, o: 0 }),
    without = cs.filter(c => cgLinked(c) && !hbFor(c).set.some(h => !isOver(h, today()))),
    head =
      typeof libHead === 'function'
        ? libHead(
            'Habits',
            'Every habit you have set, and how each is going.',
            `<button class="btn sm" data-act="hbMany">${ic('plus')} Set for several clients</button>`,
          )
        : '';
  if (!filters.some(f => f[0] === HBF)) HBF = 'all';
  return `${head}${seg}
  <div class="grid3" id="hbFigs"><div class="stat"><div class="num">${live.length}</div><span>Habits going</span></div><div class="stat"><div class="num">${wk.o ? Math.round((wk.d / wk.o) * 100) + '%' : 'n/a'}</div><span>Done this week</span></div><div class="stat"><div class="num">${counts('slip')}</div><span>Slipping</span></div></div>
  ${cs.some(c => c.kind === 'sample') ? `<div class="banner" id="hbSample">${ic('users')}<span>Habits of clients marked Sample are invented, so you can see this page working.</span></div>` : ''}
  ${
    rows.length
      ? `<div class="chips" id="hbFilters">${filters.map(([k, l, n]) => `<button class="chip-b" data-act="hbFilter" data-k="${k}" aria-pressed="${HBF === k ? 'true' : 'false'}">${l} <span class="tn muted">${n}</span></button>`).join('')}</div>
  <section class="card hbt" id="hbTable"><div class="hbt-r hbt-h"><span>Client</span><span>Habit</span><span>Last eight weeks</span><span>This week</span><span>Run</span><span>Best</span><span></span></div>${shown
    .map(
      ({ c, h, x, st, weeks, sample }) =>
        `<button class="hbt-r" data-act="coClientAt" data-id="${c.id}" data-t="habits"><span class="hbt-c"><b class="ell">${esc(c.name)}</b>${sample ? '<span class="pill">Sample</span>' : ''}</span><span class="hbt-n"><span class="ell">${esc(h.n)}</span><small class="muted ell">${esc(whenLabel(h))}</small></span><span class="hbt-b">${hbCoachBars(h, weeks)}</span><span class="tn" data-l="This week">${x && !isOver(h, today()) ? x.d + ' of ' + x.o : x && x.of ? x.t + ' of ' + x.of : '–'}</span><span class="tn" data-l="Run">${x ? x.r + (x.w ? ' wk' : '') : '–'}</span><span class="tn" data-l="Best">${x ? x.b : '–'}</span><span class="hbt-s">${hbPill(st)}</span></button>`,
    )
    .join('')}</section>`
      : `<p class="empty">No habits set yet. Set one from a client's page, or for several clients at once.</p>`
  }
  ${without.length ? `<section class="card stack" id="hbWithout"><h2>With no habit going</h2><div class="chips">${without.map(c => `<button class="chip-b" data-act="coClientAt" data-id="${c.id}" data-t="habits">${esc(c.name)}</button>`).join('')}</div></section>` : ''}
  <p class="tiny muted">You see counts and runs of days for each habit, never which days, the amounts or a client's own notes. A client's own habits are theirs and are not shown here.</p>`;
}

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
  return clientList()
    .filter(c => c.kind !== 'me' && cgLinked(c) && !coArchived(c))
    .flatMap(c => {
      const h = ((CO.clients[c.id] || {}).habits || [])
        .map(cleanHabit)
        .filter(Boolean)
        .find(x => !isOver(x, t) && (x.lib ? x.lib === sv.lid : x.n.toLowerCase() === low));
      return h ? [{ c, h }] : [];
    });
}
/** "A tick · 3 times a week, on weekdays · morning · 4 weeks" */
function hlSub(sv) {
  const h = cleanHabit({ ...sv, id: 'x' }) || {};
  return [
    h.auto || habitKind(sv.n).auto
      ? 'Ticks itself'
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
function hlPage(seg) {
  const list = hlList(),
    q = HLQ.trim().toLowerCase(),
    hit = h => !q || (h.n + ' ' + (h.why || '')).toLowerCase().includes(q),
    mine = list.filter(hit),
    starters = HABIT_LIB.map((h, i) => ({ h, i })).filter(({ h }) => hit(h) && !list.some(x => x.n === h.n)),
    groups = [...HABIT_AREAS, ['', 'Other']],
    head =
      typeof libHead === 'function'
        ? libHead(
            'Habits',
            'Your own habits, kept in your account, to set for any client.',
            `<button class="btn sm" data-act="hlNew">${ic('plus')} New habit</button>`,
          )
        : '',
    row = sv => {
      const n = hlHolders(sv).length;
      return `<div class="hl-r"><button class="grow hl-t" data-act="hlOpen" data-l="${esc(sv.lid)}"><b>${esc(sv.n)}</b><small class="muted">${esc(hlSub(sv))}</small></button><span class="tn small muted hl-n">${n ? n + (n === 1 ? ' client' : ' clients') : 'No clients'}</span><button class="btn sm ghost" data-act="hlAssign" data-l="${esc(sv.lid)}">Assign</button></div>`;
    };
  return `${head}${seg}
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
  <p class="tiny muted">Changing one of your habits changes nothing a client has unless you choose to update theirs too. You see counts and runs of days, never which days.</p>`;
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
      ...(sv.k ? {} : habitKind(sv.n)),
    });
    if (!(await pushAssign(c.uid, 'habits', { list: next }))) continue;
    recOf(c.id).habits = next;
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
    }<p class="tiny muted">You see counts and runs of days, never which days.</p></div>`,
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
   Ahead and today: the practise days of each habit the coach set. Before today the coach knows counts, never
   which days (the line the client reads), so a past week shows its count once, on its Sunday. */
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
