/* ---------- Today: budget gauge, one next step, one-tap repeats, meals, trackers ---------- */
const WARM = { pend: {}, bad: {} };
/* Load a neighbouring day in the background so Today and Add can offer "same as yesterday". */
function warmDay(k) {
  if (S.days[k] || WARM.pend[k] || WARM.bad[k]) return;
  WARM.pend[k] = 1;
  Store.get('days', k).then(
    d => {
      delete WARM.pend[k];
      if (!S.days[k]) S.days[k] = d ? { ...newDay(k), ...d } : newDay(k);
      if (ADD && $('#addList')) renderAddList();
      else if (S.tab === 'today' && !isCoach() && !sheets.length) render();
    },
    () => {
      delete WARM.pend[k];
      WARM.bad[k] = 1;
    },
  );
}
/* The amount a food is logged at when no amount is asked for: last time's, else its first household measure, else 100 g. */
function defAmount(food) {
  const units = unitsFor(food),
    { ui, qty, sv } = startAmount(food, units),
    u = units[ui],
    g = r1(qty * u.g * sv),
    bw = units[0].bw || 'g';
  return { qty, sv, u, g, label: amtLabel(u, qty, sv, g, bw, food.nog) };
}
/* Foods logged most often at this meal, most frequent first. */
function usuals(meal, n, min = 1) {
  return P.rec
    .map((r, i) => ({ r, i, c: (r.ms && r.ms[meal]) || 0 }))
    .filter(x => x.c >= min)
    .sort((a, b) => b.c - a.c || a.i - b.i)
    .slice(0, n)
    .map(x => x.r);
}
let lastLog = null;
async function quickLog(food, meal, opts = {}) {
  const a = defAmount(food);
  if (!(a.g > 0)) return openFood(food, { meal });
  remember(food, a.qty, a.u.short, meal, a.sv);
  const e = { ...portion(food, a.g), m: meal, u: a.label, q: a.qty, us: a.u.short, sv: a.sv };
  const ids = await logEntries([e], undefined, { keep: !!opts.keep, quiet: true });
  lastLog = { date: S.date, ids };
  if (!opts.silent) toast(food.n + ' added to ' + MEALS[meal].toLowerCase(), '', { act: 'undoLog', label: 'Undo' });
  return { id: ids[0], n: food.n, k: e.k };
}
async function removeEntries(date, ids) {
  const d = await loadDay(date),
    n = dropEntries(d, ids);
  if (n) commitDay(d);
  return n;
}
/* The drink logged most often from the caffeine tracker, or plain coffee until there is one. */
function usualDrink() {
  let best = DRINK.filter,
    n = 0;
  for (const [id, v] of Object.entries(P.dr || {}))
    if (DRINK[id] && (v.n || 0) > n) {
      best = DRINK[id];
      n = v.n;
    }
  return best;
}
const HOME = { rows: [] };
/* grams of fibre a day: the adult guideline in the UK (SACN, 2015) and the figure used in Ireland */
const FIBRE_GUIDE = 30;

function heroCard(d, t, z) {
  const left = r0(z.b - t.k),
    state = t.k > z.hi ? 'over' : t.k >= z.lo ? 'in' : '';
  const max = Math.max(z.hi * 1.1, t.k * 1.03),
    pc = v => clamp((v / max) * 100, 0, 100);
  const note =
    state === 'in'
      ? 'Inside your zone'
      : state === 'over'
        ? fmt(r0(t.k - z.hi)) + ' kcal past your zone'
        : !t.k
          ? 'Nothing logged yet'
          : fmt(r0(z.lo - t.k)) + ' kcal to reach your zone';
  const mac = (l, cur, goal, cls) =>
    `<div class="hm"><div class="hm-l">${l}</div><div class="bar hb ${cls}"><i style="width:${clamp(goal ? (cur / goal) * 100 : 0, 0, 100)}%"></i></div><div class="hm-v tn"><b>${r0(cur)}</b> / ${goal} g</div></div>`;
  // with an account fibre sits beside the macros (owner's request, December 2026): a coach's target if one is
  // set, otherwise the guideline for adults. The device-only tests keep the prototype's three.
  const fiT = guided() ? P.t.fi || FIBRE_GUIDE : 0;
  return `<section class="hero2 ${state}" data-tour="today.hero">
    <div class="h-top"><div><div class="num h-n">${fmt(Math.abs(left))}</div><div class="h-cap">kcal ${left >= 0 ? 'left' : 'over'}</div></div>
      <div class="h-kv tn"><span>Eaten</span><b>${fmt(t.k)}</b>${t.ex ? `<span>Exercise</span><b>${P.exAdd ? '+' : ''}${fmt(t.ex)}</b>` : ''}<span>Budget</span><b>${fmt(z.b)}</b></div></div>
    <div class="gauge" role="img" aria-label="${fmt(t.k)} of ${fmt(z.b)} kcal eaten. Your zone is ${fmt(z.lo)} to ${fmt(z.hi)}."><i class="gz" style="left:${pc(z.lo)}%;width:${pc(z.hi) - pc(z.lo)}%"></i><i class="gf" style="width:${pc(t.k)}%"></i><i class="gt" style="left:${pc(z.b)}%"></i></div>
    <div class="g-lab"><span>${note}</span><span class="tn">Zone ${fmt(z.lo)}–${fmt(z.hi)}</span></div>
    <button class="h-mac${fiT ? ' four' : ''}" data-act="dayNut" aria-label="Protein ${r0(t.p)} of ${P.t.p} g, carbs ${r0(t.c)} of ${P.t.c} g, fat ${r0(t.f)} of ${P.t.f} g${fiT ? `, fibre ${r0(t.fi)} of ${fiT} g, ${P.t.fi ? 'set by your coach' : 'the guideline for adults'}` : ''}. Open the full nutrition for the day, with ${fiT ? '' : 'fibre, '}sugars and salt.">${mac('Protein', t.p, P.t.p, 'p')}${mac('Carbs', t.c, P.t.c, 'c')}${mac('Fat', t.f, P.t.f, 'f')}${fiT ? mac('Fibre', t.fi, fiT, 'fi') : ''}</button>
  </section>`;
}
/* The last time this meal was logged before a date: the day before for everyone, and with an account up to two
   weeks back, so a few days away do not cost the one-tap "Same again". A day not read yet is fetched and the page
   draws again once it is here. */
const LAST_BACK = 14;
function lastHad(m, date) {
  for (let i = 1; i <= (guided() ? LAST_BACK : 1); i++) {
    const k = addDays(date, -i),
      d = S.days[k];
    if (!d) {
      if (i === 1 || (P.hist[k] || {}).n > 0) {
        warmDay(k);
        if (!WARM.bad[k]) return null;
      }
      continue;
    }
    const es = d.e.filter(e => e.m === m);
    if (es.length) return { es, i, k, day: lastDayWord(k, i) };
  }
  return null;
}
/* "yesterday's", "Saturday's", "last Tuesday's" */
const lastDayWord = (k, i) =>
  i === 1 ? "yesterday's" : (i > 6 ? 'last ' : '') + pdate(k).toLocaleDateString('en-IE', { weekday: 'long' }) + "'s";
A.copyLast = ({ meal }) => {
  const l = lastHad(meal, S.date);
  if (l) logEntries(l.es.map(copyOf));
};
/* How many days since anything was logged, when that is more than one: null with nothing ever logged. */
function daysAway(date) {
  const last = Object.keys(P.hist)
    .filter(k => k < date && P.hist[k].n > 0)
    .sort()
    .pop();
  return last ? Math.round((pdate(date) - pdate(last)) / 864e5) : null;
}
/* The single most useful thing to do next, or nothing. */
function nextUp(d, t, z) {
  // the coach ended the coaching: said once, before anything else (08l-coaching.js)
  if (P.coEnded && d.date === today())
    return {
      i: 'users',
      t: P.coEnded.n ? 'Your coaching with ' + P.coEnded.n + ' has ended' : 'Your coaching has ended',
      s: 'They no longer see anything of yours. A programme, a rehab plan or targets you accepted stay in your app. Their habits, forms, meal plan and what they sent you went with them.',
      b: [['coEndedOk', 'Got it']],
    };
  // a session under way is what the person is doing now: it comes before a first food or anything else
  const wkNow = WK && {
    i: 'dumbbell',
    t: 'Session in progress',
    s: WK.name + ', started ' + Math.max(1, Math.round((Date.now() - WK.start) / 60000)) + ' min ago.',
    b: [['wkResume', 'Resume']],
  };
  if (wkNow && navNew() && d.date === today()) return wkNow;
  const first = obNext(d);
  if (first) return first;
  if (P.exNote && d.date === today())
    return {
      i: 'pulse',
      t: 'Exercise no longer adds to your budget',
      s: 'Your activity level already counts how much you move, so eating exercise back counts it twice and stalls progress. Exercise is still recorded. A coach can turn this on for you if your training needs it.',
      b: [['exNoteOk', 'Got it']],
    };
  if (P.tgSkip && d.date === today())
    return {
      i: 'target',
      t: 'Set your own targets',
      s: 'You started as a coach, so Ember has not worked out targets for you yet. It takes a minute.',
      b: [['openTargets', 'Set my targets']],
    };
  if (d.date !== today()) return null;
  const h = new Date().getHours(),
    st = streak(),
    m = mealNow();
  const has = k => d.e.some(e => e.m === k);
  if (wkNow) return wkNow;
  if (!d.done) {
    const slot = !has(m) && (m !== 's' || !d.e.length) ? m : null;
    if (slot) {
      const last = lastHad(slot, d.date),
        ys = last ? last.es : [],
        away = guided() && !d.e.length ? daysAway(d.date) : null,
        name = MEALS[slot].toLowerCase();
      const title = !d.e.length
        ? onBreak()
          ? 'You are on a break'
          : st.count > 0
            ? 'Log something to keep your ' + st.count + '-day streak'
            : away > 1
              ? 'Good to see you back'
              : "Start today's diary"
        : MEALS[slot] + ' is not logged yet';
      if (ys.length)
        return {
          i: 'flame',
          fill: !d.e.length,
          t: title,
          s:
            last.day[0].toUpperCase() +
            last.day.slice(1) +
            ' ' +
            name +
            ': ' +
            ys
              .slice(0, 3)
              .map(e => e.n)
              .join(', ') +
            (ys.length > 3 ? ' and ' + (ys.length - 3) + ' more' : '') +
            ', ' +
            fmt(ys.reduce((s, e) => s + e.k, 0)) +
            ' kcal.',
          b: [
            [guided() ? 'copyLast' : 'copyYesterday', 'Same again', slot],
            ['add', 'Something else', slot],
          ],
        };
      return {
        i: 'flame',
        fill: !d.e.length,
        t: title,
        s:
          away > 1 && !onBreak()
            ? 'Everything is where you left it. One meal is enough to start again.'
            : 'Search for it, say it, or take a photo.',
        b: [['add', 'Log ' + name, slot]],
      };
    }
    const pl = r0(P.t.p - t.p),
      kl = r0(z.b - t.k);
    if (h >= 15 && pl >= P.t.p * 0.35 && kl > 150)
      return {
        i: 'spark',
        t: pl + ' g of protein still to go',
        s: 'You have ' + fmt(kl) + ' kcal left to fit it into.',
        b: [['ideas', 'See what fits']],
      };
    if (h >= 20 && has('d'))
      return {
        i: 'check',
        t: 'Close out today',
        s:
          fmt(t.k) +
          ' kcal eaten' +
          (t.k >= z.lo && t.k <= z.hi ? ', inside your zone' : '') +
          '. Closing the day banks your XP.',
        b: [['closeDay', 'Close the day']],
      };
  }
  const p = activeProg();
  const pl = plan(),
    fixed = pl.since && pl.days.length,
    due = fixed
      ? trainPlanned(d.date)
      : TR.sess.filter(s => s.d >= weekStart(d.date) && s.kind === 'train').length < (p ? p.days.length : 0);
  if (p && h >= 6 && h < 22 && !d.x.some(x => x.tr === 'train') && due)
    return {
      i: 'dumbbell',
      t: (fixed ? 'Planned for today: ' : 'Next session: ') + p.days[P.prog.at % p.days.length].n,
      s: p.n + (fixed && pl.tm ? ', at ' + pl.tm : '') + '.',
      b: [
        ['trainStart', 'Start'],
        ['tab', 'Open training', 'train'],
      ],
    };
  const lw = P.wts.length ? P.wts[P.wts.length - 1] : null,
    gap = lw ? Math.round((pdate(d.date) - pdate(lw.d)) / 864e5) : 99;
  // with an account anyone losing or gaining is asked, goal weight or not: the trend is how they see it working
  if ((P.goalKg || (guided() && P.goal !== 'keep')) && gap >= 7)
    return {
      i: 'scale',
      t: 'Time for a weigh-in',
      s: lw
        ? 'Your last one was ' + gap + ' days ago. A weekly weigh-in keeps the trend line honest.'
        : 'One weigh-in starts your trend line.',
      b: [['addWeight', 'Weigh in']],
    };
  return null;
}
function nextCard(n, slim) {
  if (!n) return '';
  const btn = ([act, label, arg], i) =>
    `<button class="btn sm ${i ? 'ghost' : 'ember'}" data-act="${act}" ${arg ? (act === 'tab' ? `data-tab="${arg}"` : `data-meal="${arg}"`) : ''}>${label}</button>`;
  return `<section class="next${slim ? ' slim' : ''}" data-tour="today.next"><div class="nx-i">${ic(n.i, n.fill ? 'fill' : '')}</div><div class="grow"><h2>${esc(n.t)}</h2><p>${esc(n.s)}</p><div class="row" style="margin-top:10px;flex-wrap:wrap;gap:8px">${n.b.map(btn).join('')}</div></div></section>`;
}
function againRail(d) {
  const m = mealNow(),
    keyOf = r => (r.n + '|' + (r.b || '')).toLowerCase(),
    // what you had around this time on earlier days comes first, then what you usually have at this meal
    near = d.date === today() ? aroundNow(4).map(x => x.r) : [],
    nearKeys = new Set(near.map(keyOf)),
    us = near.concat(usuals(m, 8).filter(r => !nearKeys.has(keyOf(r)))),
    seen = new Set(us.map(keyOf));
  // what is already in this meal today is not offered again: the strip is for what is still to log
  const have = new Set(d.e.filter(e => e.m === m).map(keyOf));
  const list = us
    .concat(P.rec.filter(r => !seen.has(keyOf(r))))
    .filter(r => !have.has(keyOf(r)))
    .slice(0, 8);
  if (!list.length) return '';
  const strong = !near.length && us.length && us[0].ms && us[0].ms[m] >= 2;
  HOME.rows = [];
  return `<div class="rail-w"><div class="rail-h"><h2>${near.length && !have.has(keyOf(near[0])) ? 'Around this time' : strong ? 'Your usual ' + MEALS[m].toLowerCase() : 'Log again'}</h2><span class="muted tiny">One tap adds it to ${MEALS[m].toLowerCase()}</span></div>
    <div class="rail">${list
      .map(r => {
        const f = resolveRecent(r),
          a = defAmount(f),
          i = HOME.rows.push(f) - 1;
        return `<button class="chipf" data-act="again" data-i="${i}" aria-label="Add ${esc(f.n)}, ${esc(a.label)}">${ic('plus')}<span><b>${esc(f.n)}</b><small class="tn">${fmt(portion(f, a.g).k)} kcal, ${esc(a.u.short === 'g' ? a.g + ' g' : (a.qty === 1 ? '' : a.qty + ' × ') + a.u.short)}</small></span></button>`;
      })
      .join('')}</div></div>`;
}
function mealsCard(d) {
  return `<section class="card meals" data-tour="today.meals">${Object.keys(MEALS)
    .map(m => {
      const es = d.e.filter(e => e.m === m),
        mk = es.reduce((s, e) => s + e.k, 0),
        mp = es.reduce((s, e) => s + e.p, 0),
        name = MEALS[m].toLowerCase();
      return `<div class="ml"><div class="ml-h"><button class="ml-t" data-act="add" data-meal="${m}"><h2>${MEALS[m]}</h2><small>${es.length ? es.length + (es.length === 1 ? ' food, ' : ' foods, ') + r0(mp) + ' g protein' : 'Nothing yet'}</small></button>
      ${es.length ? `<span class="ml-k tn">${fmt(mk)}<small> kcal</small></span>` : ''}<button class="icon-btn" data-act="mealMenu" data-meal="${m}" aria-label="${MEALS[m]} options">${ic('more', 'fill')}</button><button class="ml-add" data-act="add" data-meal="${m}" aria-label="Add to ${name}">${ic('plus')}</button></div>
      ${es.map(e => `<button class="entry" data-act="editEntry" data-id="${e.id}"><span class="n">${esc(e.n)}</span><span class="k">${fmt(e.k)}</span><span class="s">${srcBadge(e.src)}<span class="ell">${esc([e.b, e.u || (e.g ? e.g + ' g' : '')].filter(Boolean).join(' · '))}</span></span></button>${cmtNotes('meal', e.id)}`).join('')}</div>`;
    })
    .join('')}</section>`;
}
/* The trackers, each by name. Large (the prototype's Today, kept for the device-only tests) or quick: a small
   tile with one button to add, whose heading opens the rest. */
function trackerTiles(d, t, quick) {
  const tot = cafOf(d).reduce((s, c) => s + c.mg, 0),
    atBed = r0(cafLevel(cafDoses(d.date), bedTime(d.date)));
  const h = P.hist[d.date] || {},
    mins = xmin(d);
  const lw = P.wts.length ? P.wts[P.wts.length - 1] : null,
    pace = lw ? weeklyPace(trendSeries()) : null;
  // fibre: a coach's target if one is set; otherwise the guideline for adults in Ireland and the UK. (The
  // browser tests' device-only mode keeps Today as the prototype had it, without the tile.)
  const fiT = P.t.fi || (guided() ? FIBRE_GUIDE : 0);
  // q is the one thing a quick tile adds: [action, its data- fields, what it says to a screen reader]
  const tile = (icon, name, val, unit, sub, extra, acts, open, wide, q, openData = '') => {
    const head = `<${open ? `button data-act="${open}"${openData}` : 'div'} class="trk-h">${ic(icon)}<span>${name}</span></${open ? 'button' : 'div'}><div class="trk-v"><b class="num">${val}</b> ${unit}</div>${quick ? '' : extra}<div class="trk-s">${sub}</div>`;
    if (quick)
      return `<div class="trk q"><div class="trk-l">${head}</div>${q ? `<button class="tkb" data-act="${q[0]}"${q[1] || ''} aria-label="${esc(q[2])}">${ic('plus')}</button>` : ''}</div>`;
    return wide
      ? `<div class="trk wide"><div class="trk-l">${head}</div><div class="trk-a">${acts}</div></div>`
      : `<div class="trk">${head}<div class="trk-a">${acts}</div></div>`;
  };
  const dr = usualDrink();
  return {
    tile,
    water: () =>
      tile(
        'drop',
        'Water',
        fmt(d.w),
        '/ ' + fmt(P.t.w) + ' ml',
        d.w >= P.t.w ? 'Target reached' : fmt(P.t.w - d.w) + (S.date < today() ? ' ml short' : ' ml to go'),
        bar(d.w, P.t.w, 'ice'),
        `<button class="tkb" data-act="water" data-n="-250" aria-label="Remove 250 ml">${ic('minus')}</button><button class="tkb w" data-act="water" data-n="250">${ic('plus')} 250 ml</button>`,
        'waterSheet',
        true,
        ['water', ' data-n="250"', 'Add 250 ml of water'],
      ),
    fibre: () =>
      fiT
        ? tile(
            'fork',
            'Fibre',
            r0(t.fi),
            '/ ' + fiT + ' g',
            t.fi >= fiT
              ? 'Target reached'
              : r0(fiT - t.fi) + ' g to go, ' + (P.t.fi ? 'set by your coach' : 'the guideline for adults'),
            bar(t.fi, fiT, 'gold'),
            `<button class="tkb w" data-act="dayNut">The day's nutrition</button>`,
            'dayNut',
            true,
          )
        : '',
    caf: () =>
      tile(
        'cup',
        'Caffeine',
        fmt(tot),
        '/ ' + (P.t.caf || CAF_MAX) + ' mg',
        tot
          ? atBed > 50
            ? 'About ' + atBed + ' mg still active at ' + P.bed
            : 'About ' + atBed + ' mg left by ' + P.bed
          : S.date === today()
            ? 'None today'
            : 'None that day',
        bar(tot, P.t.caf || CAF_MAX, tot > (P.t.caf || CAF_MAX) ? 'ember' : 'gold'),
        `<button class="tkb" data-act="caf" aria-label="All drinks and your caffeine curve">${ic('chart')}</button><button class="tkb w" data-act="cafAdd" data-id="${dr.id}">${ic('plus')}<span class="ell">${esc(dr.s || dr.n)}</span></button>`,
        'caf',
        true,
        ['cafAdd', ` data-id="${dr.id}"`, 'Add ' + (dr.s || dr.n)],
      ),
    ex: () =>
      tile(
        'pulse',
        'Exercise',
        fmt(t.ex),
        'kcal',
        [
          mins ? mins + ' min' : '',
          h.st
            ? fmt(h.st) + (stepGoal() ? ' of ' + fmt(stepGoal()) : '') + ' steps'
            : stepGoal()
              ? 'Step target ' + fmt(stepGoal())
              : '',
        ]
          .filter(Boolean)
          .join(', ') || (d.x.length ? d.x.length + (d.x.length === 1 ? ' activity' : ' activities') : 'Nothing yet'),
        '',
        `<button class="tkb w" data-act="addExercise">${ic('plus')} Add</button>`,
        '',
        false,
        ['addExercise', '', 'Add exercise'],
      ),
    wt: () =>
      tile(
        'scale',
        'Weight',
        lw ? lw.kg : '–',
        'kg',
        lw
          ? (lw.d === today() ? 'Weighed in today' : 'Last ' + niceDate(lw.d)) +
              (pace != null && Math.abs(pace) >= 0.05
                ? ', ' + (pace < 0 ? 'down ' : 'up ') + Math.abs(r1(pace)) + ' kg a week'
                : '')
          : 'No weigh-ins yet',
        '',
        `<button class="tkb" data-act="tab" data-tab="progress" aria-label="Weight trend">${ic('chart')}</button><button class="tkb w" data-act="addWeight">${ic('plus')} Weigh in</button>`,
        quick ? 'tab' : '',
        false,
        ['addWeight', '', 'Weigh in'],
        ' data-tab="progress" aria-label="Weight, open your progress"',
      ),
    // the body's figures from a watch or strap, in one tile that opens the day's Body page; with an account
    // sleep and steps can be typed in by hand there too, with no watch (bodyType in 08wm-today.js)
    rec: () => {
      const typ = Array.isArray(h.ty) ? h.ty : [],
        add = guided() ? ['bodyType', ` data-date="${d.date}"`, 'Add sleep or steps'] : null;
      return hasBody(h)
        ? tile(
            'heart',
            h.rd ? 'Recovery' : 'Sleep',
            h.rd ? r0(h.rd) : h.sl ? sleepTxt(h.sl) : '–',
            h.rd ? '%' : '',
            // where the figures came from is said first, so it is never the part cut short on a narrow phone
            [
              h.ws ? 'WHOOP' : typ.includes('sl') && !h.rd ? 'Typed by you' : hkOn() ? hkName() : 'Wearable',
              h.rd && h.sl ? sleepTxt(h.sl) + ' sleep' : '',
              h.sn ? 'strain ' + (+h.sn).toFixed(1) : '',
              !h.sl || !h.rd ? (h.st ? fmt(h.st) + ' steps' : '') : '',
            ]
              .filter(Boolean)
              .join(', '),
            '',
            '',
            'body',
            false,
            add,
            ` data-date="${d.date}"`,
          )
        : h.st && typ.includes('st')
          ? tile(
              'heart',
              'Steps',
              fmt(h.st),
              '',
              'Typed by you',
              '',
              '',
              'bodyType',
              false,
              add,
              ` data-date="${d.date}"`,
            )
          : tile(
              'heart',
              guided() ? 'Sleep and steps' : 'Recovery',
              '–',
              '',
              guided()
                ? 'Add them by hand'
                : d.date === today()
                  ? 'Nothing from your wearable yet today'
                  : 'Nothing from your wearable that day',
              '',
              '',
              guided() ? 'bodyType' : '',
              false,
              add,
              guided() ? ` data-date="${d.date}"` : '',
            );
    },
  };
}
function trackers(d, t) {
  const T = trackerTiles(d, t, false);
  return `<div class="trks">
    ${T.water()}
    ${fastTile(T.tile)}
    ${T.fibre()}
    ${T.caf()}
    ${T.ex()}
    ${T.wt()}
  </div>`;
}
function questStrip(d, t) {
  const ids = questsFor(d.date),
    doneN = ids.filter(id => d.q[id]).length,
    nx = ids.find(id => !d.q[id]);
  let sub = 'All three done. Chest opened.';
  if (nx) {
    const q = QUESTS[nx],
      [a, b] = q.prog(d, t);
    sub = q.t + ', ' + fmt(a) + ' of ' + fmt(b) + (q.u || '');
  }
  return `<button class="qs" data-act="tab" data-tab="quests"><span class="qs-p">${ids.map(id => `<i class="${d.q[id] ? 'on' : ''}">${ic(d.q[id] ? 'check' : QUESTS[id].i)}</i>`).join('')}</span><span class="grow"><b>Daily quests</b><small>${esc(sub)}</small></span><span class="pill ${d.chest ? 'good' : 'gold'}">${ic('chest')} ${doneN} of 3</span></button>`;
}
/* Today with an account (owner's approval, 4 December 2026, of "Today screen, simpler: the plan"). One fixed
   order: how the day stands, the one next step, what the coach has sent, what there is to do, food, four quick
   trackers, and one thing worth knowing. The rules that keep it short:
   - everything from the coach is inside one box (coBox), a row each, never a card of its own;
   - something to do is a row in To do today; something to read is a strip;
   - nothing sits here that a tab or a button already holds (quests, training, the chat).
   Since 8 December 2026 the screen itself is Overview (viewOverview in 08wo-frame.js), which keeps this box for
   what needs an answer; the coach's face and messages moved to Hub. The device-only tests keep the prototype's
   Today, below. */
function coBox() {
  const head = navNew() ? '' : coachTodayCard(),
    parts = [
      // the coach's first words to a new client lead the box until they are answered or put aside
      // a new client's short list for their first fortnight (08va-started.js)
      gsCard(),
      fromCoachCard(),
      planUpdRow(),
      // a Like from the coach, said once; without the five tabs it is a line of the coach's card (head)
      navNew() && typeof likeRows === 'function' ? likeRows() : '',
      head || (S.date === today() && myUnread() ? msgStrip() : ''),
      cgOfferCard(),
      cgAskCards(),
      agreeCard(),
      tmMoveCard(),
      tmAwayLine(),
      tmAskCard(),
      typeof wrAskCard === 'function' ? wrAskCard() : '',
      holdStrip(),
      reportCard(),
      cgCheckinCard(),
    ].join('');
  return parts ? `<div class="cobox${head ? ' named' : ''}" id="coBox" data-tour="coach.box">${parts}</div>` : '';
}
/* the home screen without an account; with one it is Overview, in tiles (viewOverview in 08wo-frame.js) */
function viewToday() {
  const d = day(),
    t = totals(d),
    z = zone(d),
    isToday = S.date === today();
  warmDay(addDays(S.date, -1));
  const ws = weekStart(S.date),
    tk = today();
  const week = WD.map((w, i) => {
    const k = addDays(ws, i),
      h = P.hist[k];
    const done = h && h.n > 0,
      fr = h && h.z && !done;
    const cls = done
      ? 'done'
      : fr
        ? 'frozen'
        : k === tk
          ? 'today'
          : k > tk
            ? 'future'
            : k >= P.created
              ? 'missed'
              : 'future';
    return `<button class="wk ${cls} ${k === S.date ? 'sel' : ''}" data-act="goDate" data-date="${k}" aria-label="${niceDate(k)}"><span class="node">${done ? ic('flame', 'fill') : fr ? ic('snow') : `<b class="tn">${pdate(k).getDate()}</b>`}</span>${w}</button>`;
  }).join('');
  const ts = isToday ? tasksFor(d) : [],
    p = activeProg();
  // a day a watch or strap recorded workouts on has them at the top, with the body's figures: what you did
  // beside how you are. Otherwise the exercise list stays below the trackers, where it has always been.
  const exTop = d.x.some(xRich);
  const closeBtn = d.done
    ? `<div class="between card"><span class="row">${ic('check')}<b>Day closed</b></span><span class="pill ${d.zone ? 'good' : ''}">${d.zone ? 'In your zone' : 'Outside your zone'}</span></div>`
    : d.e.length
      ? `<button class="btn" data-act="closeDay">${ic('check')} Close out ${isToday ? 'today' : 'this day'}</button>`
      : '';
  const banner =
    Store.mode === 'local'
      ? authConfigured()
        ? `<div class="banner" data-act="signIn" role="button" tabindex="0">${ic('lock')}<span>Saved on this device only. Sign in to keep your diary safe and use it on your other devices.</span></div>`
        : `<div class="banner">${ic('lock')}<span>Saved on this device only.</span></div>`
      : '';
  const dates = `<div class="datenav"><button class="icon-btn solid" data-act="shiftDate" data-n="-1" aria-label="Previous day">${ic('chev-l')}</button><button class="d" data-act="cal" aria-label="${niceDate(S.date)}, open the calendar">${ic('cal')}${niceDate(S.date)}</button><button class="icon-btn solid" data-act="shiftDate" data-n="1" aria-label="Next day">${ic('chev-r')}</button></div>
  ${cyLine(S.date)}
  <div class="week" data-tour="today.week">${week}</div>`;
  return `
  ${banner}
  ${dates}
  ${heroCard(d, t, z)}${ownTargetsNote()}
  ${fromCoachCard()}
  ${bodyCard(S.date)}
  ${exTop ? exerciseCard(d, t) : ''}
  ${coachTodayCard() || (isToday && myUnread() ? msgStrip() : '')}
  ${planStrip(S.date)}
  ${todoCard()}
  ${cgOfferCard()}${calTodayCard()}${cgAskCards()}${foodTodayCard()}${agreeCard()}${holdStrip()}${reportCard()}${cgCheckinCard()}${pulseCard()}${cmtNotes('day', S.date)}${pkgTodayCard()}${hkNudge()}${weekReviewCard()}${insightStrip()}
  ${noteCard()}
  ${nextCard(nextUp(d, t, z))}
  ${againRail(d)}
  ${mealsCard(d)}
  ${trackers(d, t)}
  ${exTop ? '' : exerciseCard(d, t)}${svSection(d)}
  ${isToday ? questStrip(d, t) : ''}
  <div class="two"><button class="act" style="grid-column:1/-1" data-act="tab" data-tab="train">${ic('dumbbell')}<span>${WK ? 'Session in progress: ' + esc(WK.name) : p ? 'Next session: ' + esc(p.days[P.prog.at % p.days.length].n) : 'Training, rehab and recovery'}<small>${ts.length ? ts.filter(x => x.done).length + ' of ' + ts.length + ' tasks done today' : 'Programmes, routines and tasks'}</small></span></button>
    <button class="act" data-act="coach">${ic('chat')}<span>Coach<small>Review and questions</small></span></button><button class="act" data-act="ideas">${ic('spark')}<span>What can I eat?<small>${fmt(Math.max(0, r0(z.b - t.k)))} kcal left</small></span></button></div>
  ${closeBtn}`;
}
