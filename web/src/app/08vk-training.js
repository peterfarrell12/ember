/* ================= training for coaches: a programme in a minute, a client's training profile, a library to browse =================
   Building a programme was either a ready-made one, a blank editor, or Ember AI from six drop-downs. This adds
   the quick way a coach asked for: say how many days, tap the body parts for each day (or pick a split), say
   what kit there is and what to work around, and a programme is laid out at once from the exercise library,
   with no wait and no AI. Each exercise can be swapped for the next best fit before it is saved. Or describe it
   in a few lines and Ember AI writes it from the same library.

   Built for a client, it starts from that client's training profile: how many days they can train, the kit
   they have, their level, and anything to work around. The profile is the coach's own note about the client,
   kept in the coach's documents and never sent to the client. "Work around" leaves out the movements that most
   often aggravate that area; it is general guidance for laying out a programme, never a diagnosis or a rehab
   plan, and the screen says so.

   Also here: the exercise library as a page to browse (by body part and kit, with the coach's own exercises
   and their demonstration links), and what a client's Training section shows above their programme. */
const TP_LVL = [
  ['new', 'New to lifting'],
  ['mid', 'A year or more'],
  ['adv', 'Several years'],
];
const TP_KIT = [
  ['gym', 'Full gym'],
  ['db', 'Dumbbells and a bench'],
  ['band', 'Bands and bodyweight'],
  ['bw', 'Bodyweight only'],
];
const TP_KIT_EQ = { gym: null, db: ['db', 'bw', 'band', 'other'], band: ['band', 'bw', 'other'], bw: ['bw'] };
const TP_GOAL = [
  ['muscle', 'Build muscle'],
  ['strength', 'Get stronger'],
  ['lean', 'Lose fat, keep muscle'],
  ['fit', 'General fitness'],
];
/* an area to work around, and the movements left out for it: the ones that most often aggravate it */
const TP_LIMITS = {
  knee: ['Knee', /squat|lunge|step-up|leg extension|jump|wall sit|box|sprint|burpee/i],
  back: [
    'Lower back',
    /deadlift|barbell row|t-bar row|rack pull|good morning|back squat|superman|kettlebell swing|clean|snatch/i,
  ],
  shoulder: [
    'Shoulder',
    /overhead|shoulder press|arnold|push press|kettlebell press|military|dip|upright row|snatch|handstand|wall walk|pull-up|chin-up|bench press/i,
  ],
  hamstring: ['Hamstring', /romanian|nordic|leg curl|deadlift|sprint|good morning|swing/i],
  wrist: ['Wrist or elbow', /push-up|barbell curl|skull|dip|front squat|clean|handstand|plank/i],
  ankle: ['Ankle', /jump|calf raise|skipping|box|sprint|run|burpee/i],
  hip: ['Hip', /lunge|split squat|hip thrust|sumo|step-up/i],
};
const PB_PARTS = ['legs', 'glutes', 'chest', 'back', 'shoulders', 'arms', 'core', 'cond'];
const PB_SPLITS = {
  full: ['Full body', () => [['legs', 'chest', 'back', 'shoulders', 'core']]],
  ul: [
    'Upper and lower',
    () => [
      ['chest', 'back', 'shoulders', 'arms'],
      ['legs', 'glutes', 'core'],
    ],
  ],
  ppl: [
    'Push, pull, legs',
    () => [
      ['chest', 'shoulders', 'arms'],
      ['back', 'arms', 'core'],
      ['legs', 'glutes', 'core'],
    ],
  ],
  own: ['Your own', () => [[]]],
};
const PB_DAY_NAMES = {
  full: ['Full body A', 'Full body B', 'Full body C', 'Full body D', 'Full body E', 'Full body F'],
  ul: ['Upper A', 'Lower A', 'Upper B', 'Lower B', 'Upper C', 'Lower C'],
  ppl: ['Push A', 'Pull A', 'Legs A', 'Push B', 'Pull B', 'Legs B'],
};
const tpOf = c => (c && c.kind !== 'me' ? (CO.clients[c.id] || {}).tp || {} : {});
const tpWords = tp =>
  [
    tp.days ? tp.days + (tp.days === 1 ? ' day' : ' days') + ' a week' : '',
    tp.len ? tp.len + ' minutes' : '',
    tp.kit ? (TP_KIT.find(k => k[0] === tp.kit) || [])[1] : '',
    tp.lvl ? (TP_LVL.find(k => k[0] === tp.lvl) || [])[1] : '',
    (tp.limits || []).length ? 'work around: ' + tp.limits.map(l => TP_LIMITS[l][0].toLowerCase()).join(', ') : '',
  ]
    .filter(Boolean)
    .join(' · ');

/* ---------- a client's training profile: the coach's own note of how they can train ---------- */
function tpCard(c) {
  const tp = tpOf(c),
    has = Object.keys(tp).length > 0;
  return `<section class="card stack" id="tpCard"><div class="between"><h2>Training profile</h2><button class="link" data-act="tpEdit">${has ? 'Change' : 'Fill in'}</button></div>
    ${has ? `<p class="small">${esc(tpWords(tp)) || 'Nothing set yet.'}</p>${tp.note ? `<p class="small muted" style="white-space:pre-wrap">${esc(tp.note)}</p>` : ''}` : `<p class="small muted">How many days they can train, the kit they have, their level and anything to work around. A programme you build for ${esc(c.name.split(' ')[0])} starts from this.</p>`}
    ${guided() ? fcTpLine(c) : ''}<p class="tiny muted">Your own note. It stays with you and is never sent to ${esc(c.name.split(' ')[0])}.</p></section>`;
}
let TPE = null;
A.tpEdit = () => {
  const c = getClient(CC);
  if (!c) return;
  const tp = tpOf(c);
  TPE = {
    limits: (tp.limits || []).slice(),
    lvl: tp.lvl || '',
    kit: tp.kit || '',
    days: tp.days || 0,
    len: tp.len || 0,
  };
  openSheet(
    `${sh('Training profile for ' + c.name)}<div class="sheet-b"><div class="f">Days a week they can train${segHtml(
      'tpDays',
      [2, 3, 4, 5, 6].map(n => [n, n]),
      TPE.days,
    )}</div>
    <div class="f">A session, in minutes${segHtml(
      'tpLen',
      [30, 45, 60, 75].map(n => [n, n]),
      TPE.len,
    )}</div>
    <div class="f">Kit they have${segHtml('tpKit', TP_KIT, TPE.kit)}</div>
    <div class="f">Experience${segHtml('tpLvl', TP_LVL, TPE.lvl)}</div>
    <div class="f">Anything to work around<div class="chips" id="tpLim">${Object.entries(TP_LIMITS)
      .map(
        ([k, [l]]) =>
          `<button class="chip-b" data-act="tpLimit" data-k="${k}" aria-pressed="${TPE.limits.includes(k)}">${l}</button>`,
      )
      .join('')}</div></div>
    <label class="f">A note, optional<textarea class="inp" id="tpNote" rows="3" maxlength="400" placeholder="Left knee after a ligament repair in 2024. Cleared to train by their physio. Matches on Sundays.">${esc(tp.note || '')}</textarea></label>
    <p class="tiny muted">This is your note about ${esc(c.name.split(' ')[0])}, kept with you. An area to work around leaves out the movements that most often aggravate it when you build a programme. It is general guidance, not a diagnosis: for an injury, go by what their physio or doctor has said.</p></div>
    <div class="sheet-f"><button class="btn" data-act="tpSave">Save</button></div>`,
    true,
  );
};
SEG.tpDays = v => (TPE.days = +v);
SEG.tpLen = v => (TPE.len = +v);
SEG.tpKit = v => (TPE.kit = v);
SEG.tpLvl = v => (TPE.lvl = v);
A.tpLimit = ({ k }, el) => {
  TPE.limits = TPE.limits.includes(k) ? TPE.limits.filter(x => x !== k) : TPE.limits.concat(k);
  el.setAttribute('aria-pressed', String(TPE.limits.includes(k)));
};
A.tpSave = () => {
  const c = getClient(CC),
    r = recOf(c.id);
  r.tp = { ...TPE, note: ($('#tpNote').value || '').trim().slice(0, 400) };
  for (const k of Object.keys(r.tp)) if (!r.tp[k] || (Array.isArray(r.tp[k]) && !r.tp[k].length)) delete r.tp[k];
  saveCO();
  closeSheet();
  renderClient();
  toast('Saved. It stays with you.');
};

/* ---------- a programme from body parts: laid out at once from the exercise library ---------- */
let PB = null;
/* the exercises for a body part that fit the kit and what is being worked around, best first */
/* the same areas, by what an exercise is (its movement and main muscle) and not only by its name, so that an
   exercise added to the list later is left out as well. Still only the movements that most often aggravate an area. */
const TP_LIMIT_TAGS = {
  knee: e => ['squat', 'lunge', 'jump'].includes(e.mv),
  back: e => e.mv === 'hinge' && e.m === 'lowback',
  shoulder: e => e.mv === 'pushv',
  hamstring: e => e.m === 'hams' && e.mv === 'hinge',
  hip: e => e.mv === 'lunge',
};
const tpLimitHit = (e, limits) =>
  (limits || []).find(l => TP_LIMITS[l][1].test(e.n) || (TP_LIMIT_TAGS[l] && TP_LIMIT_TAGS[l](e)));
function pbPool(group, opt) {
  const eqs = TP_KIT_EQ[opt.kit],
    out = [],
    left = [];
  Object.values(EXS)
    .filter(e => e.g === group)
    .forEach((e, i) => {
      if (eqs && !eqs.includes(e.eq)) return;
      const hit = tpLimitHit(e, opt.limits);
      if (hit) return left.push({ id: e.id, why: hit });
      if (opt.lvl === 'new' && e.lv === 3) return; // nothing marked advanced for someone new
      // someone new starts on machines, dumbbells and bodyweight before the barbell
      out.push({
        id: e.id,
        rank: i + (opt.lvl === 'new' && e.eq === 'bb' ? 8 : 0) + (opt.lvl === 'adv' && e.eq === 'machine' ? 3 : 0),
      });
    });
  return { ids: out.sort((a, b) => a.rank - b.rank).map(x => x.id), left };
}
/* sets, reps and rest for the place an exercise has in the session */
function pbDose(group, at, opt, eq) {
  const cap = n => (opt.lvl === 'new' ? Math.min(3, n) : n);
  // a bodyweight or band movement is not loaded like a barbell: more reps, shorter rests
  if ((eq === 'bw' || eq === 'band') && group !== 'core' && group !== 'cond')
    return { sets: 3, reps: '8-12', rest: 75 };
  if (group === 'cond') return { sets: 1, reps: opt.len >= 60 ? '12 min' : '8 min', rest: 0 };
  if (group === 'core') return { sets: 3, reps: '12', rest: 45 };
  const lead = at < 2;
  return opt.goal === 'strength'
    ? lead
      ? { sets: cap(5), reps: '5', rest: 150 }
      : { sets: 3, reps: '8', rest: 90 }
    : opt.goal === 'lean'
      ? { sets: 3, reps: lead ? '10-12' : '12-15', rest: 45 }
      : opt.goal === 'fit'
        ? { sets: 3, reps: '10', rest: 60 }
        : lead
          ? { sets: cap(4), reps: '6-8', rest: 120 }
          : { sets: 3, reps: '10-12', rest: 75 };
}
function pbBuild(opt) {
  const perDay = { 30: 4, 45: 5, 60: 6, 75: 7 }[opt.len] || 6,
    pools = {},
    used = {},
    left = [];
  for (const g of PB_PARTS) {
    pools[g] = pbPool(g, opt);
    used[g] = 0;
    for (const x of pools[g].left) if (!left.some(y => y.id === x.id)) left.push(x);
  }
  const days = opt.parts
    .map((parts, di) => {
      const items = [],
        mine = parts.filter(g => pools[g] && pools[g].ids.length);
      if (!mine.length) return null;
      // round the day's body parts in turn: the first lift of each, then the second, until the session is full
      for (let round = 0; items.length < perDay && round < 6; round++)
        for (const g of mine) {
          if (items.length >= perDay) break;
          if ((g === 'core' || g === 'cond') && round > 0) continue;
          const pool = pools[g].ids,
            id = pool[used[g] % pool.length];
          used[g]++;
          if (items.some(it => it.ex === id)) continue;
          items.push({ ex: id, g, ...pbDose(g, round === 0 ? items.length : 9, opt, EXS[id].eq) });
        }
      // the heavy lifts first, core and conditioning last
      items.sort((a, b) => (a.g === 'cond') - (b.g === 'cond') || (a.g === 'core') - (b.g === 'core'));
      // supersets: the lighter exercises after the two main lifts go in pairs; a circuit: everything, as rounds
      if (opt.mode === 'ss')
        for (let i = 2; i + 1 < items.length; i += 2) {
          if (items[i].g === 'cond' || items[i + 1].g === 'cond') continue;
          Object.assign(items[i], { ss: 1, rest: 0 });
          items[i + 1].rest = 75;
        }
      else if (opt.mode === 'circuit')
        items.forEach((it, i) =>
          Object.assign(it, {
            sets: 3,
            rest: i === items.length - 1 ? 90 : 0,
            ...(i < items.length - 1 ? { ss: 1 } : {}),
          }),
        );
      return {
        n: opt.names[di] || 'Day ' + (di + 1),
        focus: mine.map(g => GROUPS[g]).join(', '),
        items: items.map(({ g, ...it }) => it), // eslint-disable-line no-unused-vars
      };
    })
    .filter(Boolean);
  return { days, left };
}
A.pbOpen = ({ client } = {}) => {
  const c = client ? getClient(CC) : null,
    tp = tpOf(c),
    days = clamp(tp.days || (c && (c.st || {}).plan7) || 3, 2, 6);
  PB = {
    cid: c ? c.id : '',
    days,
    split: days <= 3 ? 'full' : days === 4 ? 'ul' : 'ppl',
    parts: [],
    kit: tp.kit || 'gym',
    lvl: tp.lvl || 'mid',
    len: tp.len || 60,
    goal: 'muscle',
    limits: (tp.limits || []).slice(),
    prog: null,
  };
  pbSplit();
  openSheet(
    `${sh(c ? 'A programme for ' + c.name : 'Build a programme')}<div class="sheet-b" id="pbBody"></div><div class="sheet-f"><button class="btn ember" data-act="pbGo" id="pbGo">${ic('bolt')} Lay it out</button></div>`,
    true,
  );
  pbDraw();
};
A.pbClient = () => A.pbOpen({ client: 1 });
/* the body parts of each day, from the split chosen */
function pbSplit() {
  const tpl = PB_SPLITS[PB.split][1]();
  PB.parts = Array.from({ length: PB.days }, (_, i) =>
    PB.split === 'own' ? PB.parts[i] || [] : tpl[i % tpl.length].slice(),
  );
}
function pbDraw() {
  const b = $('#pbBody');
  if (!b) return;
  const c = PB.cid ? getClient(PB.cid) : null,
    names = PB_DAY_NAMES[PB.split] || [];
  b.innerHTML = `${c ? `<div class="banner">${ic('user')}<span>${Object.keys(tpOf(c)).length ? `Starting from ${esc(c.name.split(' ')[0])}'s training profile: ${esc(tpWords(tpOf(c)))}.` : `${esc(c.name.split(' ')[0])} has no training profile yet, so this starts from the usual. Fill it in on their Training page and the next one starts from it.`}</span></div>` : ''}
    <div class="f">Days a week${segHtml(
      'pbDays',
      [2, 3, 4, 5, 6].map(n => [n, n]),
      PB.days,
    )}</div>
    <div class="f">How the week is split${segHtml(
      'pbSplit',
      Object.entries(PB_SPLITS).map(([k, v]) => [k, v[0]]),
      PB.split,
    )}</div>
    <div class="stack" style="gap:8px" id="pbDaysBox">${PB.parts
      .map(
        (parts, di) =>
          `<div class="card pb-day"><b class="small">${esc(names[di] || 'Day ' + (di + 1))}</b><div class="chips">${PB_PARTS.map(g => `<button class="chip-b" data-act="pbPart" data-d="${di}" data-g="${g}" aria-pressed="${parts.includes(g)}">${GROUPS[g]}</button>`).join('')}</div></div>`,
      )
      .join('')}</div>
    <div class="f">Kit${segHtml('pbKit', TP_KIT, PB.kit)}</div>
    <div class="f">Experience${segHtml('pbLvl', TP_LVL, PB.lvl)}</div>
    <div class="grid2"><div class="f">A session, minutes${segHtml(
      'pbLen',
      [30, 45, 60, 75].map(n => [n, n]),
      PB.len,
    )}</div><div class="f">Aim${segHtml(
      'pbGoal',
      TP_GOAL.map(([k, l]) => [k, l.split(',')[0]]),
      PB.goal,
    )}</div></div>
    <div class="f">Work around<div class="chips">${Object.entries(TP_LIMITS)
      .map(
        ([k, [l]]) =>
          `<button class="chip-b" data-act="pbLimit" data-k="${k}" aria-pressed="${PB.limits.includes(k)}">${l}</button>`,
      )
      .join(
        '',
      )}</div><small class="muted">Leaves out the movements that most often aggravate that area. General guidance, not a diagnosis or a rehab plan.</small></div>
    <div class="f">How the sets are done${segHtml(
      'pbMode',
      [
        ['straight', 'Straight sets'],
        ['ss', 'Supersets'],
        ['circuit', 'A circuit'],
      ],
      PB.mode || 'straight',
    )}<small class="muted">Supersets pair the lighter exercises to save time. A circuit runs the whole session as rounds.</small></div>
    ${AI.sample ? `<div class="card stack"><b>Or describe it</b><textarea class="inp" id="pbSay" rows="3" maxlength="600" placeholder="Four days, upper and lower. She plays camogie on Sundays, so keep Saturday light. Glutes and hamstrings are the priority.">${esc(PB.say || '')}</textarea><button class="btn sm ghost" data-act="pbDescribe" style="align-self:flex-start">${ic('spark')} Write it with Ember AI</button><p class="tiny muted">Ember AI is sent what you write here and the choices above, and picks from the same exercise library. Counts as one of today's ${aiDaily()} requests.</p></div>` : ''}`;
}
const pbRedraw = () => {
  const say = $('#pbSay');
  if (say) PB.say = say.value;
  pbDraw();
};
SEG.pbDays = v => {
  PB.days = +v;
  pbSplit();
  pbRedraw();
};
SEG.pbSplit = v => {
  PB.split = v;
  pbSplit();
  pbRedraw();
};
SEG.pbKit = v => (PB.kit = v);
SEG.pbLvl = v => (PB.lvl = v);
SEG.pbLen = v => (PB.len = +v);
SEG.pbGoal = v => (PB.goal = v);
SEG.pbMode = v => (PB.mode = v);
A.pbPart = ({ d, g }, el) => {
  const parts = PB.parts[+d];
  PB.parts[+d] = parts.includes(g) ? parts.filter(x => x !== g) : parts.concat(g);
  el.setAttribute('aria-pressed', String(PB.parts[+d].includes(g)));
};
A.pbLimit = ({ k }, el) => {
  PB.limits = PB.limits.includes(k) ? PB.limits.filter(x => x !== k) : PB.limits.concat(k);
  el.setAttribute('aria-pressed', String(PB.limits.includes(k)));
};
const pbName = () => {
  const c = PB.cid ? getClient(PB.cid) : null;
  return (
    (c ? c.name.split(' ')[0] + ': ' : '') +
    (PB.split === 'own' ? 'Programme' : PB_SPLITS[PB.split][0]) +
    ', ' +
    PB.days +
    ' days'
  ).slice(0, 50);
};
A.pbGo = () => {
  if (!PB.parts.some(p => p.length)) return toast('Tap the body parts for at least one day.');
  const names = PB_DAY_NAMES[PB.split] || [],
    { days, left } = pbBuild({ ...PB, names });
  if (!days.length)
    return toast('Nothing in the library fits that kit for those body parts. Change the kit or the parts.');
  PB.prog = {
    id: '',
    n: pbName(),
    about: (TP_GOAL.find(g => g[0] === PB.goal) || [])[1] + ', about ' + PB.len + ' minutes a session.',
    weeks: 8,
    days,
    src: 'quick',
  };
  PB.left = left;
  pbPreview();
};
/* the programme laid out, to look over, swap from and save */
function pbPreview() {
  const p = PB.prog,
    c = PB.cid ? getClient(PB.cid) : null,
    leftBy = {};
  for (const x of PB.left || []) (leftBy[x.why] = leftBy[x.why] || []).push(EXS[x.id].n);
  if (!$('#pbPrev')) {
    openSheet(
      `${sh('Look it over')}<div class="sheet-b" id="pbPrev"></div><div class="sheet-f row" style="gap:8px;flex-wrap:wrap">${c ? `<button class="btn ember" data-act="pbGive" id="pbGive" style="flex:1 1 180px">Give it to ${esc(c.name.split(' ')[0])}</button>` : ''}<button class="btn ${c ? 'ghost' : ''}" data-act="pbSave" style="flex:1 1 140px">Save to your programmes</button><button class="btn ghost" data-act="pbEdit" style="flex:1 1 140px">Open in the editor</button></div>`,
      true,
    );
  }
  $('#pbPrev').innerHTML =
    `<label class="f">Name<input class="inp" id="pbN" maxlength="50" value="${esc(p.n)}" data-on="pbN" autocomplete="off"></label>
    ${p.src === 'ai' ? `<div class="banner">${ic('spark')}<span>Written by Ember AI from what you described. Read it through before it goes to anyone.</span></div>` : ''}
    ${p.days
      .map(
        (d, di) =>
          `<section class="card pb-pv"><div class="between"><h2>${esc(d.n)}</h2><span class="muted small">${esc(d.focus || '')}</span></div>${d.items
            .map(
              (it, i) =>
                `<div class="pb-it"><span class="grow" style="min-width:0"><b class="ell" style="display:block">${ssTag(d.items, i)}${esc(exn(it.ex))}</b><small class="muted">${it.sets} × ${esc(it.reps)}${it.rest ? ' · rest ' + it.rest + ' s' : ''} · ${EQUIP[(EXS[it.ex] || {}).eq] || 'Your exercise'}</small></span>${i < d.items.length - 1 ? `<button class="link small" data-act="pbPair" data-d="${di}" data-i="${i}">${it.ss ? 'Unpair' : 'Pair with next'}</button>` : ''}<button class="btn sm ghost" data-act="pbSwap" data-d="${di}" data-i="${i}">Swap</button><button class="icon-btn" data-act="pbDrop" data-d="${di}" data-i="${i}" aria-label="Remove ${esc(exn(it.ex))}">${ic('x')}</button></div>`,
            )
            .join('')}${ssNote(d.items)}</section>`,
      )
      .join('')}
    ${ruleCard(p)}
    ${
      Object.keys(leftBy).length
        ? `<div class="banner">${ic('alert')}<span>${Object.entries(leftBy)
            .map(
              ([k, list]) =>
                `<b>Working around the ${TP_LIMITS[k][0].toLowerCase()}:</b> ${esc(list.slice(0, 8).join(', '))}${list.length > 8 ? ' and ' + (list.length - 8) + ' more' : ''} left out.`,
            )
            .join(
              ' ',
            )} General guidance for laying out a programme, not a diagnosis: for an injury, go by what their physio or doctor has said.</span></div>`
        : ''
    }
    <p class="tiny muted">${p.days.length} days a week for ${p.weeks} weeks. Every weight, set and rep can be changed in the editor, and ${c ? esc(c.name.split(' ')[0]) + ' is asked before a programme you give them replaces the one they are on' : 'a client is asked before a programme you give them replaces the one they are on'}.</p>`;
}
I.pbN = el => (PB.prog.n = el.value.slice(0, 50));
/* the next exercise for the same body part that fits, round and round */
A.pbSwap = ({ d, i }) => {
  const it = PB.prog.days[+d].items[+i],
    g = exg(it.ex),
    pool = pbPool(g, PB).ids.filter(id => id === it.ex || !PB.prog.days[+d].items.some(x => x.ex === id));
  if (pool.length < 2) return toast('Nothing else in the library fits for that body part and kit.');
  it.ex = pool[(pool.indexOf(it.ex) + 1) % pool.length];
  pbPreview();
};
/* run this exercise straight into the next, or take that back */
A.pbPair = ({ d, i }) => {
  const items = PB.prog.days[+d].items,
    it = items[+i];
  if (it.ss) {
    delete it.ss;
    if (!it.rest) it.rest = 60;
  } else Object.assign(it, { ss: 1, rest: 0 });
  pbPreview();
};
A.pbDrop = ({ d, i }) => {
  PB.prog.days[+d].items.splice(+i, 1);
  PB.prog.days = PB.prog.days.filter(x => x.items.length);
  if (!PB.prog.days.length) return closeSheet();
  pbPreview();
};
function pbKeep() {
  const p = { ...PB.prog, id: PB.prog.id || newId(), n: (PB.prog.n || '').trim() || pbName() };
  PB.prog = p;
  saveProg(p);
  return p;
}
A.pbSave = () => {
  const p = pbKeep();
  closeSheet();
  closeSheet();
  render();
  if ($('#ccBody')) renderClient();
  toast(`Saved as "${p.n}". It is in your Library.`, 'good');
};
A.pbEdit = () => {
  const p = pbKeep();
  A.progEdit({ id: p.id });
};
A.pbGive = async () => {
  const c = getClient(PB.cid);
  if (!c) return;
  const go = $('#pbGive');
  go.disabled = true;
  const p = pbKeep();
  closeSheet();
  closeSheet();
  await assignItem(c.id, 'prog', p.id);
  renderClient();
  render();
};
/* described in the coach's own words: Ember AI writes it from the same library, and it is looked over the same way */
A.pbDescribe = async () => {
  if (!AI.sample) return toast('Ember AI is not available in this view. Lay it out from the body parts instead.');
  const say = ($('#pbSay').value || '').trim();
  if (say.length < 10) return toast('Describe the programme in a line or two first.');
  PB.say = say;
  const c = PB.cid ? getClient(PB.cid) : null,
    tp = tpOf(c),
    ask = `${say.slice(0, 600)} ${PB.days} sessions a week of about ${PB.len} minutes. Kit: ${(TP_KIT.find(k => k[0] === PB.kit) || [])[1]}. Experience: ${(TP_LVL.find(k => k[0] === PB.lvl) || [])[1]}.${PB.limits.length ? ' Work around: ' + PB.limits.map(l => TP_LIMITS[l][0].toLowerCase()).join(', ') + '.' : ''}${tp.note ? ' Coach’s note: ' + tp.note.slice(0, 300) : ''}`,
    body = $('#pbBody'),
    was = body.innerHTML;
  body.innerHTML = `<div class="busy"><div class="spinner"></div>Writing the programme</div>`;
  $('#pbGo').disabled = true;
  try {
    const r = await AI.sample.json(['build_program', { ask, catalog: CATALOG() }], {
      cache: false,
      modelTier: 'default',
    });
    const days = (r && Array.isArray(r.days) ? r.days : [])
      .map((d, i) => ({
        n: String(d.name || 'Day ' + (i + 1)).slice(0, 40),
        focus: String(d.focus || '').slice(0, 80),
        items: cleanItems(d.items),
      }))
      .filter(d => d.items.length);
    if (!days.length) throw { code: 'invalid_json' };
    saveTR(); // an exercise it named that is not in the library is kept as one of the coach's own
    PB.prog = {
      id: '',
      n: String(r.name || pbName()).slice(0, 50),
      about: String(r.about || '').slice(0, 200),
      weeks: clamp(r0(num(r.weeks, 8)), 1, 26),
      days,
      src: 'ai',
    };
    PB.left = [];
    body.innerHTML = was;
    $('#pbGo').disabled = false;
    pbPreview();
  } catch (e) {
    if ($('#pbBody')) {
      body.innerHTML = was;
      $('#pbGo').disabled = false;
    }
    toast(aiError(e));
  }
};

/* ---------- the exercise library, as a page to browse ---------- */
const XL = { g: '', eq: '', q: '' };
/* every exercise there is: the coach's own first, so a new one is in sight, then the built-in ones */
const xlAll = () =>
  Object.entries(TR.cx)
    .map(([id, x]) => ({ id, n: x.n, g: x.g, eq: x.eq || 'other', cue: x.cue || '', url: x.url || '', mine: true }))
    .concat(Object.values(EXS).map(e => ({ ...e })));
A.exLibrary = () => {
  if (guided()) return xbBrowse();
  openSheet(`${sh('Exercise library')}<div class="sheet-b" id="xlBody"></div>`, true);
  xlDraw();
};
/* the library, in its sheet or on the Library's Exercises page (page: cards in a grid, with where each is used) */
function xlDraw() {
  if (guided()) {
    xbDraw();
    if (LB.ed && $('#lbBuild')) render();
    return;
  }
  const b = $('#xlBody');
  if (b) b.innerHTML = xlHtml(false);
  const pg = $('#lbEx');
  if (pg) pg.innerHTML = xlHtml(true);
  if (LB.ed && $('#lbBuild')) render(); // an exercise added from the builder's panel shows in it
}
const xlUsed = id =>
  Object.values(S.progs || {}).filter(p => p && p.days && p.days.some(d => d.items.some(it => it.ex === id))).length;
function xlHtml(page) {
  if (guided()) return xbHtml(page ? 'page' : 'sheet');
  const q = XL.q.trim().toLowerCase(),
    all = xlAll(),
    list = all.filter(
      e =>
        (!XL.g || (XL.g === 'mine' ? e.mine : e.g === XL.g)) &&
        (!XL.eq || e.eq === XL.eq) &&
        (!q || e.n.toLowerCase().includes(q)),
    );
  const row = e =>
    page
      ? `<button class="card lb-pc lb-xc" data-act="${e.mine ? 'cxEdit' : 'exInfo'}" data-id="${e.id}"><span class="between" style="gap:8px"><b class="ell">${esc(e.n)}</b>${e.mine ? '<span class="src m">Yours</span>' : ''}</span><span class="small muted">${[GROUPS[e.g] || 'Exercise', EQUIP[e.eq] || ''].filter(Boolean).join(' · ')}</span>${e.cue ? `<span class="tiny muted">${esc(e.cue)}</span>` : ''}${e.mine ? `<span class="tiny ${xlUsed(e.id) ? '' : 'muted'}">${(TR.cx[e.id] || {}).vid ? 'Your video · ' : e.url ? 'Your demo link · ' : ''}${xlUsed(e.id) ? 'In ' + xlUsed(e.id) + ' programme' + (xlUsed(e.id) === 1 ? '' : 's') : 'Not in a programme yet'}</span>` : ''}</button>`
      : `<button class="res" data-act="${e.mine ? 'cxEdit' : 'exInfo'}" data-id="${e.id}"><span class="n">${esc(e.n)}</span><span class="k"><span class="pill">${GROUPS[e.g] || 'Exercise'}</span></span><span class="s" style="white-space:normal">${e.mine ? '<span class="src m">Yours</span>' : ''}<span>${esc([EQUIP[e.eq] || '', e.cue].filter(Boolean).join(' · '))}</span></span></button>`;
  return `<div class="searchbar">${ic('search')}<input id="xlQ" type="text" placeholder="Search ${all.length} exercises" autocomplete="off" data-on="xlQ" value="${esc(XL.q)}"></div>
    <div class="chips xl-ch">${[['', 'Every body part']]
      .concat(Object.entries(GROUPS), [['mine', 'Your own']])
      .map(([k, l]) => `<button class="chip-b" data-act="xlG" data-g="${k}" aria-pressed="${XL.g === k}">${l}</button>`)
      .join('')}</div>
    <div class="chips xl-ch">${[['', 'Any kit']]
      .concat(Object.entries(EQUIP))
      .map(
        ([k, l]) => `<button class="chip-b" data-act="xlEq" data-eq="${k}" aria-pressed="${XL.eq === k}">${l}</button>`,
      )
      .join('')}</div>
    <div class="between"><span class="small muted" id="xlN">${list.length} exercise${list.length === 1 ? '' : 's'}</span><button class="btn sm ghost" data-act="cxNew" style="width:auto">${ic('plus')} Add your own</button></div>
    <div class="${page ? 'lb-grid' : 'list'}" id="xlList">${
      list
        .slice(0, page ? 240 : 400)
        .map(row)
        .join('') || '<p class="empty">Nothing matches that. Add it as one of your own.</p>'
    }</div>`;
}
I.xlQ = el => {
  XL.q = el.value;
  const at = el.selectionStart;
  xlDraw();
  const again = /** @type {HTMLInputElement} */ ($('#xlQ'));
  if (again) {
    again.focus();
    again.setSelectionRange(at, at);
  }
};
A.xlG = ({ g }) => {
  XL.g = g;
  xlDraw();
};
A.xlEq = ({ eq }) => {
  XL.eq = eq;
  xlDraw();
};
/* one of the coach's own exercises: a name, where it belongs, the kit, a cue and a link to a demonstration */
let CXE = null;
function cxSheet(id, d) {
  const x = id
    ? TR.cx[id]
    : d
      ? { g: (d.m && MUSCLE_GROUP[d.m]) || 'legs', ...d, eq: d.eq || 'other' }
      : { n: XL.q.trim(), g: XL.g && XL.g !== 'mine' ? XL.g : 'legs', eq: XL.eq || 'other', cue: '', url: '' };
  CXE = { id: id || '', g: x.g || 'legs', eq: x.eq || 'other', from: (!id && d && d.from) || '' };
  const more = guided(),
    opts = (o, on, none) =>
      (none ? `<option value="">${none}</option>` : '') +
      Object.entries(o)
        .map(([k, l]) => `<option value="${k}" ${String(k) === String(on || '') ? 'selected' : ''}>${l}</option>`)
        .join('');
  openSheet(
    `${sh(id ? 'Your exercise' : 'Add your own exercise')}<div class="sheet-b"><label class="f">Name<input class="inp" id="cxN" maxlength="60" value="${esc(x.n || '')}" autocomplete="off" placeholder="Landmine press"></label>
    <label class="f">Body part<select class="inp" id="cxG">${opts(GROUPS, CXE.g)}</select></label>
    <label class="f">Kit<select class="inp" id="cxEq">${opts(EQUIP, CXE.eq)}</select></label>
    ${
      more
        ? `<div class="grid2"><label class="f">Main muscle<select class="inp" id="cxM">${opts(MUSCLES, x.m, 'Not set')}</select></label><label class="f">Movement<select class="inp" id="cxMv">${opts(MOVES, x.mv, 'Not set')}</select></label></div>
    <div class="f"><span>Also works, optional</span><div class="chips" id="cxM2">${Object.entries(MUSCLES)
      .filter(([k]) => k !== 'full')
      .map(
        ([k, l]) =>
          `<button class="chip-b" type="button" data-act="cxM2" data-m="${k}" aria-pressed="${(x.m2 || []).includes(k)}">${l}</button>`,
      )
      .join('')}</div></div>
    <div class="grid2"><label class="f">Level<select class="inp" id="cxLv">${opts(LEVELS, x.lv, 'Not set')}</select></label><label class="f">Logged as<select class="inp" id="cxLog">${opts(LOGS, x.log || 'wr')}</select></label></div>`
        : ''
    }
    <label class="f">How to do it, in a line<textarea class="inp" id="cxCue" rows="2" maxlength="200" placeholder="One end of the bar in the corner, press up and across, ribs down.">${esc(x.cue || '')}</textarea></label>
    ${more ? `<label class="f">The steps, one to a line, optional<textarea class="inp" id="cxSteps" rows="4" maxlength="900" placeholder="Set up, then the movement, then the finish">${esc((x.steps || []).join('\n'))}</textarea></label>` : ''}
    <label class="f">A link to your demonstration, optional<input class="inp" id="cxUrl" type="url" maxlength="300" value="${esc(x.url || '')}" placeholder="https://" autocapitalize="off" spellcheck="false"><small class="muted">Your own video, wherever you keep it. It opens outside Ember.</small></label>
    ${more && !isCoach() ? '' : id && libOn() ? `<div class="card stack" id="cxVid"><b>Your video, uploaded</b>${x.vid ? `<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-act="vidOpen" data-path="${esc(x.vid)}" data-n="${esc(x.n)}" style="width:auto">${ic('play', 'fill')} Watch it</button><button class="btn sm ghost" data-act="cxVideo" id="cxVidGo" style="width:auto">Replace it</button><button class="link" data-act="cxVideoX">Remove</button></div>` : `<button class="btn sm ghost" data-act="cxVideo" id="cxVidGo" style="align-self:flex-start;width:auto">${ic('upload')} Upload a video</button>`}<p class="tiny muted">An MP4, MOV or WebM up to 50 MB. Only you and your clients can open it, and a client sees it on this exercise in their session.</p></div>` : id ? '' : `<p class="tiny muted">Save the exercise, then open it again to upload a video of it.</p>`}</div>
    <div class="sheet-f row" style="gap:8px">${id ? `<button class="btn ghost" style="width:auto" data-act="cxDel">Delete</button>` : ''}<button class="btn" data-act="cxSave">Save</button></div>`,
    true,
  );
}
A.cxM2 = (_, el) => el.setAttribute('aria-pressed', String(el.getAttribute('aria-pressed') !== 'true'));
A.cxNew = () => (guided() ? A.xbNew({}) : cxSheet(''));
A.cxEdit = ({ id }) => cxSheet(id);
A.cxSave = () => {
  const n = ($('#cxN').value || '').trim().slice(0, 60),
    url = ($('#cxUrl').value || '').trim();
  if (!n) return toast('Give it a name.');
  if (url && !/^https:\/\/[^\s<>"']{4,290}$/.test(url)) return toast('The link should start with https://');
  const fresh = !CXE.id,
    id = CXE.id || 'x' + newId(),
    was = TR.cx[id] || {},
    val = k => ($(k) ? $(k).value : ''),
    m2 = $$('#cxM2 [aria-pressed="true"]')
      .map(b => b.dataset.m)
      .filter(k => k !== val('#cxM'))
      .slice(0, 5),
    steps = val('#cxSteps')
      .split('\n')
      .map(t => t.trim().slice(0, 160))
      .filter(Boolean)
      .slice(0, 8);
  TR.cx[id] = {
    n,
    g: $('#cxG').value,
    eq: $('#cxEq').value,
    ...(($('#cxCue').value || '').trim() ? { cue: $('#cxCue').value.trim().slice(0, 200) } : {}),
    ...(url ? { url } : {}),
    ...(val('#cxM') ? { m: val('#cxM') } : {}),
    ...(m2.length ? { m2 } : {}),
    ...(val('#cxMv') ? { mv: val('#cxMv') } : {}),
    ...(+val('#cxLv') ? { lv: +val('#cxLv') } : {}),
    ...(val('#cxLog') && val('#cxLog') !== 'wr' ? { log: val('#cxLog') } : {}),
    ...(steps.length ? { steps } : {}),
    ...(CXE.from || was.from ? { from: CXE.from || was.from } : {}),
    ...(was.vid ? { vid: was.vid } : {}),
    ...(was.vidItem ? { vidItem: was.vidItem } : {}),
  };
  saveTR();
  closeSheet();
  // added while choosing an exercise: it is the one chosen
  if (guided() && XB.pick && fresh && PK && PK.cb) return A.pkPick({ id });
  // a new one is shown among the person's own, where it can be seen
  if (guided() && fresh) Object.assign(XB, { tab: 'mine', q: '', n: 40, sel: id });
  xlDraw();
  if (guided()) xpDraw(id);
  toast('Saved to your exercises.', 'good');
};
A.cxDel = () => {
  if (!CXE.id) return;
  const used = Object.values(S.progs).some(p => p.days.some(d => d.items.some(it => it.ex === CXE.id)));
  if (used) return toast('One of your programmes uses it. Take it out of the programme first.');
  delete TR.cx[CXE.id];
  saveTR();
  closeSheet();
  xlDraw();
  toast('Deleted.');
};

/* ---------- a client's Training section: what sits above their programme ---------- */
function trTop(c, D) {
  const first = esc(D.first);
  return `<section class="card stack" id="trBuild"><h2>Build a programme for ${first}</h2><p class="small muted">${Object.keys(tpOf(c)).length ? esc(tpWords(tpOf(c))) : 'Tap the body parts for each day, or describe it. Fill in the training profile and it starts from that.'}</p>
      <div class="row" style="gap:8px;flex-wrap:wrap">${ptOn() ? `<button class="btn sm ember" data-act="ptClient" style="width:auto">${ic('spark')} With Ember AI</button>` : ''}<button class="btn sm ${ptOn() ? 'ghost' : 'ember'}" data-act="pbClient" style="width:auto">${ic('bolt')} By body part</button><button class="btn sm ghost" data-act="coPick" data-what="prog" style="width:auto">${ic('book')} From your library</button><button class="btn sm ghost" data-act="exLibrary" style="width:auto">${ic('search')} Exercises</button></div></section>
    ${tpCard(c)}`;
}

/* ---------- supersets and circuits ----------
   An exercise marked `ss` runs straight into the next with no rest between. A run of two is a superset, a run
   of three or more a circuit. They are named the way a coach writes them: A1, A2, then B1, B2. */
function ssGroups(items) {
  const out = [];
  let n = 0;
  for (let i = 0; i < items.length; i++) {
    if (!(items[i] && items[i].ss && items[i + 1])) continue;
    let j = i;
    while (items[j] && items[j].ss && items[j + 1]) j++;
    out.push({ from: i, to: j, letter: String.fromCharCode(65 + (n++ % 26)) });
    i = j;
  }
  return out;
}
const ssTag = (items, i) => {
  const g = ssGroups(items).find(x => i >= x.from && i <= x.to);
  return g ? `<span class="ss-t">${g.letter}${i - g.from + 1}</span>` : '';
};
const ssNote = items => {
  const gs = ssGroups(items);
  return gs.length
    ? `<p class="tiny muted" style="padding:6px 0 2px">${gs.map(g => (g.to - g.from >= 2 ? 'Circuit ' : 'Superset ') + g.letter).join(', ')}: one exercise straight after the other, and the rest comes after the last.</p>`
    : '';
};

/* ---------- progression: how a programme moves on from week to week ---------- */
const RULE_UP = [
  ['reps', 'Reps first'],
  ['load', 'Add load'],
  ['none', 'Leave it to them'],
];
const ruleWords = r =>
  !r
    ? ''
    : [
        r.up === 'load'
          ? `add ${r.kg || 2.5} kg ${(r.every || 1) > 1 ? 'every ' + r.every + ' weeks' : 'each week'} once every set was done`
          : r.up === 'none'
            ? 'the weight stays where they left it'
            : 'go up in weight once every set reaches the top of its reps',
        r.deload ? `every ${ordinal(r.deload)} week is a lighter one, at about 60%` : '',
      ]
        .filter(Boolean)
        .join('; ');
function ruleLine(p) {
  const w = ruleWords(p && p.rule);
  return w
    ? `<p class="small" id="ruleLine"><b>Progression:</b> ${esc(w.charAt(0).toUpperCase() + w.slice(1))}.</p>`
    : '';
}
/* the programme whose rule is being set: the one in the builder's preview, else the one in the editor */
const ruleTarget = () => ($('#pbPrev') && PB && PB.prog ? PB.prog : PE && PE.p);
function ruleCard(p) {
  if (!(isCoach() || guided())) return '';
  const r = p.rule || {};
  return `<div class="card stack" id="ruleCard"><h2>Progression</h2><div class="f">From week to week${segHtml('ruleUp', RULE_UP, r.up || 'reps')}</div>
    <div class="grid2 ${r.up === 'load' ? '' : 'hide'}" id="ruleLoad"><label class="f">Add, kg<input class="inp" id="ruleKg" inputmode="decimal" value="${r.kg || 2.5}" data-on="ruleIn"></label><label class="f">Every how many weeks<input class="inp" id="ruleEv" inputmode="numeric" value="${r.every || 1}" data-on="ruleIn"></label></div>
    <div class="f">A lighter week${segHtml(
      'ruleDl',
      [
        [0, 'None'],
        [4, 'Every 4th'],
        [5, 'Every 5th'],
        [6, 'Every 6th'],
      ],
      r.deload || 0,
    )}</div>
    <p class="tiny muted">Reps first: the weight goes up once every set reaches the top of its rep range. The weight Ember suggests at the start of each session follows this. It is a suggestion each time: the person lifting has the last word.</p></div>`;
}
const ruleSet = patch => {
  const p = ruleTarget();
  if (p) p.rule = { up: 'reps', ...(p.rule || {}), ...patch };
};
SEG.ruleUp = v => {
  ruleSet({ up: v });
  if ($('#ruleLoad')) $('#ruleLoad').classList.toggle('hide', v !== 'load');
};
SEG.ruleDl = v => ruleSet({ deload: +v });
I.ruleIn = () =>
  ruleSet({
    kg: clamp(Math.round(num($('#ruleKg').value, 2.5) * 4) / 4, 0.5, 20),
    every: clamp(r0(num($('#ruleEv').value, 1)), 1, 8),
  });
/* the weight suggested for an exercise at the start of a session, by the programme's own rule. `s` is what Ember
   would suggest anyway (the last weight, or a step up when every set reached the top of its reps). */
function ruleSuggest(it, s) {
  const p = WK && WK.progId && !WK.client ? S.progs[WK.progId] : null,
    r = p && p.rule,
    L = lifts()[it.ex];
  if (s.coach || !r || s.w === '' || !L || !L.last) return s;
  const ws = L.last.map(x => x[0]).filter(w => w > 0);
  if (!ws.length) return s;
  const base = Math.max(...ws),
    start = (P.prog && P.prog.id === p.id && P.prog.started) || today(),
    weekOf = d => Math.floor((pdate(d) - pdate(start)) / 6048e5) + 1,
    week = weekOf(today());
  if (r.deload && week > 1 && week % r.deload === 0) {
    const w = Math.max(2.5, round25(base * 0.6));
    return { w, tip: `A lighter week in your programme: about 60% of last time, ${w} kg.` };
  }
  if (r.up === 'none') return { w: base, tip: '' };
  if (r.up === 'load') {
    const lastD = L.h && L.h.length ? L.h[L.h.length - 1][0] : '',
      since = lastD ? week - weekOf(lastD) : 0;
    if (L.last.length >= (it.sets || 1) && since >= (r.every || 1)) {
      const w = base + (r.kg || 2.5);
      return {
        w,
        tip: `Your programme adds ${r.kg || 2.5} kg ${(r.every || 1) > 1 ? 'every ' + r.every + ' weeks' : 'each week'}: ${w} kg today.`,
      };
    }
    return { w: base, tip: '' };
  }
  return s;
}

/* ---------- a coach's own demonstration video ----------
   Uploaded to the coach's files and filed as a library item for every client (kind file, area ex), so a client
   may open it and nobody else can. A programme given to a client carries the file's path on that exercise. */
const VID_TYPES = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
const VID_MAX = 50 * 1024 * 1024;
const isExVideo = it => it.kind === 'file' && (it.body || {}).area === 'ex';
A.cxVideo = async () => {
  if (!libOn()) return toast('Sign in and invite a client first: videos are kept with your account.');
  if (!CXE || !CXE.id) return toast('Save the exercise first, then add its video.');
  const file = await pickFile(Object.keys(VID_TYPES).join(','));
  if (!file) return;
  if (!VID_TYPES[file.type]) return toast('Use an MP4, a MOV or a WebM video.');
  if (file.size > VID_MAX)
    return toast(
      'That video is over 50 MB. Trim it, or record at a lower quality: a demonstration rarely needs more than 30 seconds.',
    );
  const go = $('#cxVidGo');
  if (go) {
    go.disabled = true;
    go.textContent = 'Uploading…';
  }
  try {
    const api = await cgApi(),
      x = TR.cx[CXE.id],
      path = await api.fileUp(file, VID_TYPES[file.type], file.type);
    if (LIB.items === null) await libLoad();
    try {
      const made = await api.itemsAdd([
        {
          kind: 'file',
          title: ('Demonstration: ' + x.n).slice(0, 80),
          body: { path, name: file.name.slice(0, 120), size: file.size, type: file.type, area: 'ex' },
          folder: '',
          pos: 0,
          to_all: true,
        },
      ]);
      if (x.vid) await cxVideoDrop(api, x);
      x.vid = path;
      x.vidItem = made[0].id;
    } catch (e) {
      await api.filesDel([path]).catch(() => {});
      throw e;
    }
    saveTR();
    await libRefresh();
    closeSheet();
    cxSheet(CXE.id);
    toast('Video saved. Your clients can watch it from the exercise in their session.', 'good');
  } catch (e) {
    if (go) {
      go.disabled = false;
      go.textContent = 'Upload a video';
    }
    toast(/exceed|too large|size/i.test((e && e.message) || '') ? 'That video is too large.' : cgWhy(e));
  }
};
async function cxVideoDrop(api, x) {
  if (x.vidItem) await api.itemsDel([x.vidItem]).catch(() => {});
  if (x.vid) await api.filesDel([x.vid]).catch(() => {});
  delete x.vid;
  delete x.vidItem;
}
A.cxVideoX = async () => {
  const x = CXE && TR.cx[CXE.id];
  if (!x || !x.vid) return;
  await cxVideoDrop(await cgApi(), x);
  saveTR();
  await libRefresh().catch(() => {});
  closeSheet();
  cxSheet(CXE.id);
  toast('Video removed.');
};
/* watch one: the coach their own, a client the one their coach uploaded */
A.vidOpen = async ({ path, n }) => {
  openSheet(
    `${sh(n || 'Demonstration')}<div class="sheet-b" id="vidBody"><div class="busy"><div class="spinner"></div>Getting it ready</div></div>`,
  );
  let url = '';
  try {
    url = (await (await cgApi()).fileUrls([path]))[path] || '';
  } catch (e) {}
  if (!$('#vidBody')) return;
  $('#vidBody').innerHTML = url
    ? `<video class="ex-vid" src="${esc(url)}" controls playsinline preload="metadata"></video><p class="tiny muted">${isCoach() ? 'Your own video. Only you and your clients can open it.' : 'From your coach.'}</p>`
    : `<p class="empty">That video could not be opened. ${isCoach() ? 'Check your connection and try again.' : 'Your coach may have taken it down.'}</p>`;
};
/* a programme as it goes to a client: an exercise of the coach's own takes its name, and its video if it has one */
/* `over` is the coach's own choice of tempo and reps in reserve for this one client, laid over the programme's
   switches (progplan.js): a client is always told which of the two their workout uses, and with one off no row
   carries it. */
function progForClient(prog, over) {
  // a programme in blocks goes with every block (08vw-progblocks.js); its days are the first block's
  const blocks = guided() ? blocksOut(prog) : null;
  const out = clone({
    n: prog.n,
    about: prog.about || '',
    weeks: blocks ? blocks[0].weeks : prog.weeks || 0,
    days: blocks ? blocks[0].days : prog.days,
    ...(prog.rule ? { rule: prog.rule } : {}),
    ...(blocks ? { blocks, bi: 0 } : {}),
    ...(blocks && prog.race ? { race: prog.race } : {}), // its weeks count back from the race (raceplan.js)
  });
  if (blocks) out.blocks[0].days = out.days;
  const all = blocks ? out.blocks.flatMap(b => b.days) : out.days;
  if (guided()) {
    out.show = showOf(prog, over);
    showApply(all, out.show);
  }
  for (const d of all)
    for (const it of d.items) {
      const x = TR.cx[it.ex],
        cov = TR.cov && TR.cov[it.ex];
      // the coach's own cue, link and video on a built-in exercise travel with it; their note never does
      if (cov && EXS[it.ex]) {
        if (cov.cue) it.cue = cov.cue;
        if (cov.vid) it.vid = cov.vid;
        if (cov.url && !it.url) it.url = cov.url;
      }
      if (!x) continue;
      if (!it.name) it.name = x.n;
      if (x.vid) it.vid = x.vid;
      if (x.cue) it.cue = x.cue;
      if (x.url && !it.url) it.url = x.url;
    }
  return out;
}
