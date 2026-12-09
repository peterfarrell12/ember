/* ================= a client's nutrition, in depth (the coach's view) =================
   Everything here is worked out from what the client shares: the fortnight of diary entries and the lines of
   the last weeks (cvData). Nothing is read from a client's rows, nothing is sent to Ember AI, and where a
   figure rests on entries that carry no such figure, or on when something was logged rather than eaten, the
   card says so. Health lines are general guidance for adults, never advice about one person.

   Sample clients get a sample diary, so a coach can see every card filled in before a real client shares
   food. It is invented, it is made here on the device, and the section says so at the top. */

/* ---------- a sample diary for a sample client ---------- */
// name, kcal, protein, carbohydrate, fat, fibre, sugars, saturates, sodium in mg, meal, source, portion, the hour
// it tends to be logged, and its weight in grams where it is a plate that can be a bigger or smaller helping
const SAMPLE_FOODS = [
  ['Porridge with semi-skimmed milk', 305, 15, 46, 7, 4.5, 13, 3, 110, 'b', 'M', '', 7.5, 300],
  ['Scrambled eggs on wholemeal toast', 420, 24, 32, 22, 5, 3, 9, 620, 'b', 'M', '', 8, 220],
  ['Greek yogurt with berries and honey', 190, 18, 24, 1, 2, 21, 0.4, 60, 'b', 'M', '', 7.75, 200],
  ['Banana', 105, 1.3, 27, 0.4, 3, 14, 0.1, 1, 'b', 'M', '1 medium', 8.25],
  ['Flat white', 110, 6, 9, 6, 0, 9, 3.6, 80, 'b', 'AK', '1 regular', 9.5],
  ['Chicken salad wrap', 430, 31, 44, 14, 4, 5, 3.5, 850, 'l', 'AI', '1 wrap', 13],
  ['Tuna and sweetcorn sandwich', 390, 27, 42, 12, 6, 6, 2, 780, 'l', 'B', '1 pack', 13.25],
  ['Chicken, rice and vegetable bowl', 560, 45, 62, 12, 6, 6, 3, 540, 'l', 'R', '', 13, 420],
  ['Vegetable soup with brown bread', 310, 10, 48, 8, 8, 9, 2, 900, 'l', 'M', '', 12.75, 430],
  ['Spaghetti bolognese', 640, 36, 72, 22, 7, 12, 8, 700, 'd', 'R', '', 19, 450],
  ['Salmon, potatoes and broccoli', 580, 40, 42, 26, 7, 4, 5, 220, 'd', 'M', '', 19.25, 430],
  ['Chicken curry with rice, takeaway', 890, 44, 96, 34, 6, 12, 12, 1500, 'd', 'AI', '', 20, 600],
  ['Steak, chips and salad', 780, 48, 55, 40, 6, 5, 14, 600, 'd', 'AI', '', 19.5, 480],
  ['Beef and vegetable stir-fry with noodles', 610, 38, 68, 18, 7, 10, 5, 1200, 'd', 'R', '', 19, 450],
  ['Pizza, takeaway', 800, 34, 92, 32, 5, 8, 14, 1700, 'd', 'AI', '3 slices', 20.5],
  ['Protein bar', 204, 20, 18, 7, 3, 2, 3.5, 150, 's', 'B', '1 bar', 16],
  ['Apple', 80, 0.4, 19, 0.2, 3.5, 16, 0, 1, 's', 'M', '1 medium', 15.5],
  ['Chocolate digestive biscuits', 170, 2.2, 22, 8, 1, 10, 4.2, 140, 's', 'B', '2 biscuits', 21],
  ['Crisps', 130, 1.5, 13, 8, 1, 0.2, 0.7, 130, 's', 'B', '1 bag, 25 g', 16.5],
  ['Whey protein shake', 120, 24, 3, 1.5, 0, 2, 0.8, 90, 's', 'B', '1 scoop', 17.5],
  ['Lager', 230, 1.7, 17, 0, 0, 0, 0, 20, 's', 'M', '1 pint', 21.5],
];
// vitamins and minerals for the sample foods marked UK, in the order of MICROS: only those foods carry them
const SAMPLE_MI = {
  0: [420, 250, 60, 1.6, 1.6, 60, 4, 40, 0, 0.6, 0.8, 20, 2],
  1: [300, 120, 55, 3.2, 2.4, 55, 28, 240, 3.2, 2.4, 2.6, 75, 0],
  2: [330, 190, 22, 0.4, 0.9, 60, 5, 15, 0, 0.5, 0.6, 25, 22],
  3: [400, 7, 32, 0.3, 0.2, 9, 1, 3, 0, 0.3, 0, 16, 10],
  8: [520, 90, 50, 2.4, 1.2, 8, 8, 320, 0, 1.2, 0, 50, 12],
  10: [1150, 80, 85, 1.8, 1.6, 40, 36, 60, 10, 4.5, 5.2, 110, 70],
  16: [120, 6, 6, 0.1, 0, 0, 0, 3, 0, 0.2, 0, 4, 8],
  20: [190, 28, 40, 0, 0, 0, 0, 0, 0, 0, 0.6, 30, 0],
};
const SAMPLE_DIARY = {};
function sampleDiary(c) {
  const key = c.id + '|' + today();
  if (SAMPLE_DIARY[key]) return SAMPLE_DIARY[key];
  // the same client gets the same diary every time: a small generator seeded from their name
  let seed = 7;
  for (const ch of String(c.id) + c.name) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    pick = list => list[Math.floor(rnd() * list.length)],
    F = SAMPLE_FOODS,
    of = m => F.filter(f => f[9] === m),
    st = c.st || {},
    want = st.kcalAvg || 2100,
    wantP = st.protAvg || 110,
    quiet = Math.min(st.updAgo || 0, 7), // nothing logged in the days since they were last seen
    week = Array.from({ length: 7 - quiet }, (_, i) => i + quiet), // the last seven days, by how long ago
    days = {},
    hist = {};
  // the last seven days hold as many logged days as the client's other figures say
  for (let drop = week.length - Math.min(st.logged7 == null ? 6 : st.logged7, week.length); drop > 0; drop--)
    week.splice(1 + Math.floor(rnd() * (week.length - 1)), 1);
  for (let i = 55; i >= 0; i--) {
    const k = addDays(today(), -i),
      weekend = wdOf(k) >= 5;
    if (i < 7 ? !week.includes(i) : rnd() > (weekend ? 0.72 : 0.86)) continue;
    const part = i === 0, // today holds only what would have been logged by now
      raw = [pick(of('b').slice(0, 3))];
    if (rnd() < 0.55) raw.push(F[4]);
    if (rnd() < 0.3) raw.push(F[3]);
    raw.push(pick(of('l')));
    raw.push(weekend && rnd() < 0.6 ? pick([F[11], F[14], F[12]]) : pick(of('d').slice(0, 5)));
    if (rnd() < 0.5) raw.push(pick([F[16], F[17], F[18]]));
    if (weekend && rnd() < 0.5) raw.push(F[20], F[20]);
    // the day comes out near what this client averages: a little under in the week, over at the weekend
    const aim = want * (weekend ? 1.14 : 0.95) * (0.93 + rnd() * 0.14),
      sum = (list, j) => list.reduce((n, f) => n + f[j], 0),
      plates = () => raw.filter(f => f[13]),
      size = () => clamp((aim - sum(raw, 1) + sum(plates(), 1)) / (sum(plates(), 1) || 1), 0.7, 1.45),
      prot = () => sum(raw, 2) - sum(plates(), 2) + sum(plates(), 2) * size(),
      wantDay = (wantP * aim) / want;
    // someone whose protein runs high for their calories has a shake or a bar most days
    if (prot() < wantDay - 10) raw.push(prot() < wantDay - 30 ? F[19] : pick([F[15], F[19]]));
    if (prot() < wantDay - 22) raw.push(F[19]);
    // someone who eats a lot has more on the day, not only bigger plates
    for (const more of [F[3], F[15], F[16], F[17], F[19]]) if (sum(raw, 1) * 1.3 < aim) raw.push(more);
    const f = size(),
      base = pdate(k).setHours(0, 0, 0, 0),
      all = raw.map((x, j) => {
        const g = x[13] ? Math.round((x[13] * f) / 5) * 5 : 0,
          m = g ? g / x[13] : 1,
          mi = SAMPLE_MI[F.indexOf(x)];
        return {
          id: 'sd' + i + '-' + j,
          n: x[0],
          b: '',
          u: x[11],
          ...(g ? { g } : {}),
          k: r0(x[1] * m),
          p: r1(x[2] * m),
          c: r1(x[3] * m),
          f: r1(x[4] * m),
          fi: r1(x[5] * m),
          su: r1(x[6] * m),
          sf: r1(x[7] * m),
          na: r0(x[8] * m),
          m: x[9],
          src: x[10],
          t: base + (x[12] + (rnd() - 0.5) * 0.8) * 3600000,
          ...(mi ? { mi: scaleMicros(mi, m) } : {}),
        };
      }),
      e = part ? all.filter(x => x.t <= Date.now()) : all;
    if (!e.length) continue;
    const t = totals({ e, x: [] }),
      w = Math.round((1300 + rnd() * 1500) / 250) * 250 * (part ? 0.5 : 1),
      cf = e.filter(x => x.n === 'Flat white').length * 130;
    hist[k] = { k: r0(t.k), p: r0(t.p), c: r0(t.c), f: r0(t.f), n: e.length, w, m3: part ? 0 : 1, cf };
    if (i < 14) days[k] = { date: k, e, x: [], w };
  }
  const kT = st.kcalT || Math.round(want / 50) * 50,
    pT = st.protT || 120,
    fT = r0((kT * 0.3) / 9);
  return (SAMPLE_DIARY[key] = { days, hist, t: { k: kT, p: pT, f: fT, c: r0((kT - pT * 4 - fT * 9) / 4), w: 2500 } });
}

/* ---------- the fortnight, day by day ---------- */
const NU = { top: 'k' };
const NU_SALT = na => (na * 2.5) / 1000; // sodium in mg to salt in g
/* the last fourteen days: the day's entries and their totals, or nothing where nothing was logged */
function nuDays(D) {
  return Array.from({ length: 14 }, (_, i) => addDays(today(), i - 13)).map(k => {
    const d = D.days[k],
      e = (d && d.e) || [];
    return { k, e, w: (d && d.w) || (D.hist[k] || {}).w || 0, t: e.length ? totals({ e, x: [] }) : null };
  });
}
const nuAvg = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const nuKg = (c, D) => (D.wts.length ? D.wts[D.wts.length - 1].kg : (c.st || {}).kg) || 0;
const nuGuess = e => e.src === 'AI' || e.src === 'AK' || e.src === 'WB';
const nuStat = (num, label) => `<div class="stat"><div class="num">${num}</div><span>${label}</span></div>`;
/* ---------- one day at the top: a strip of the fortnight, the day's calories and four macro bars ---------- */
const nuDaySel = days => {
  const got = days.filter(d => d.t);
  return days.some(d => d.k === CV.day) ? CV.day : got.length ? got[got.length - 1].k : today();
};
A.nuDv = ({ v }) => {
  NU.dv = v;
  renderClient();
};
A.nuStep = ({ by }) => {
  const c = getClient(CC);
  if (!c) return;
  const days = nuDays(cvData(c)),
    i = days.findIndex(d => d.k === nuDaySel(days)),
    j = Math.max(0, Math.min(days.length - 1, i + +by));
  NU.dv = 'day';
  A.cvDaySel({ d: days[j].k });
};
function nuDay(c, D) {
  if (!D.diary || !D.shares('food')) return '';
  const days = nuDays(D);
  if (!days.some(d => d.t)) return '';
  const tg = D.t || {},
    sel = nuDaySel(days),
    i = days.findIndex(d => d.k === sel),
    day = days[i],
    fin = days.filter(d => d.t && d.k < today()),
    avg = NU.dv === 'avg' && fin.length,
    pick = f => (avg ? nuAvg(fin.map(d => f(d.t))) : day.t ? f(day.t) : 0),
    t = {
      k: pick(x => x.k),
      p: pick(x => x.p),
      c: pick(x => x.c),
      f: pick(x => x.f),
      fi: pick(x => x.fi),
    },
    top = Math.max(tg.k || 0, ...days.map(d => (d.t ? d.t.k : 0))) * 1.08 || 1,
    strip = days
      .map(d => {
        const h = d.t ? Math.max(6, Math.round((d.t.k / top) * 100)) : 0,
          near = d.t ? cvNear(d.t.k, tg.k) : 'none';
        return `<button class="nd-d ${near}" data-act="cvDaySel" data-d="${d.k}" aria-pressed="${!avg && d.k === sel}" aria-label="${longDate(d.k)}, ${d.t ? fmt(r0(d.t.k)) + ' kcal' : 'nothing logged'}"><small>${WD[wdOf(d.k)].slice(0, 1)}</small><span class="nd-col">${tg.k ? `<i class="nd-tg" style="bottom:${Math.round((tg.k / top) * 100)}%"></i>` : ''}${d.t ? `<i class="nd-b" style="height:${h}%"></i>` : ''}</span><b class="tn">${pdate(d.k).getDate()}</b></button>`;
      })
      .join(''),
    bar = (l, v, tgt, cls, ref) => {
      const pct = tgt ? Math.round((v / tgt) * 100) : 0;
      return `<div class="nd-m ${cls}"><div class="between small"><span class="nd-ml">${l}</span><span class="tn"><b>${fmt(r0(v))} g</b>${tgt ? `<span class="muted"> of ${fmt(tgt)} g${ref ? ' ' + ref : ''}</span>` : ''}</span></div><span class="nd-br"><span class="nd-bar" role="img" aria-label="${l}: ${fmt(r0(v))} g${tgt ? ' of ' + fmt(tgt) + ' g, ' + pct + '%' : ''}"><i style="width:${Math.min(100, pct)}%"></i></span>${tgt ? `<span class="tiny muted tn">${pct}%</span>` : ''}</span></div>`;
    },
    kPct = tg.k ? Math.round((t.k / tg.k) * 100) : 0,
    near = cvNear(t.k, tg.k),
    meals = avg
      ? ''
      : Object.keys(MEALS)
          .map(m => {
            const es = day.e.filter(e => e.m === m),
              sum = f => r0(es.reduce((n, e) => n + (e[f] || 0), 0));
            return es.length
              ? `<div class="nd-ml-r"><span class="grow"><b>${MEALS[m]}</b><span class="tiny muted">${es.length === 1 ? esc(es[0].n) : es.length + ' foods'}</span></span><span class="tn small muted nd-pcf">P ${sum('p')} · C ${sum('c')} · F ${sum('f')}</span><b class="tn">${fmt(sum('k'))}</b></div>`
              : sel < today()
                ? `<div class="nd-ml-r none"><span class="grow"><b>${MEALS[m]}</b><span class="tiny muted">Nothing logged</span></span></div>`
                : '';
          })
          .join(''),
    head = avg
      ? `<b>The fortnight, a finished day on average</b><span class="tiny muted">${fin.length} day${fin.length === 1 ? '' : 's'} logged, today left out</span>`
      : `<b>${sel === today() ? 'Today, so far' : longDate(sel)}</b><span class="tiny muted">${day.t ? day.e.length + ' entr' + (day.e.length === 1 ? 'y' : 'ies') + (day.w ? ' · ' + fmt(day.w) + ' ml water' : '') : 'Nothing logged'}</span>`;
  return `<section class="card stack wide nd" id="nuDay" data-tour="client.food"><div class="between nd-h"><h2>Day by day</h2><div class="seg nd-seg" role="tablist"><button role="tab" data-act="nuDv" data-v="day" aria-pressed="${!avg}">A day</button>${fin.length ? `<button role="tab" data-act="nuDv" data-v="avg" aria-pressed="${!!avg}">Fortnight average</button>` : ''}</div></div>
    <div class="nd-strip" role="group" aria-label="The last fortnight, a bar a day">${strip}</div>
    <div class="nd-body">
      <div class="nd-kc"><div class="nd-when">${avg ? '' : `<button class="icon-btn" data-act="nuStep" data-by="-1" aria-label="The day before" ${i ? '' : 'disabled'}>${ic('chev-l')}</button>`}<span class="stack" style="gap:1px;min-width:0">${head}</span>${avg ? '' : `<button class="icon-btn" data-act="nuStep" data-by="1" aria-label="The day after" ${i < days.length - 1 ? '' : 'disabled'}>${ic('chev-r')}</button>`}</div>
        ${
          day.t || avg
            ? `<div class="nd-big"><b class="tn">${fmt(r0(t.k))}</b><span class="muted">${tg.k ? 'of ' + fmt(tg.k) + ' kcal' : 'kcal'}</span>${
                !tg.k
                  ? ''
                  : !avg && sel === today() && t.k < tg.k
                    ? `<span class="pill">${fmt(r0(tg.k - t.k))} left</span>`
                    : `<span class="pill ${near === 'in' ? 'good' : near === 'over' ? 'gold' : ''}">${near === 'in' ? 'Within 10%' : near === 'over' ? kPct - 100 + '% over' : 100 - kPct + '% under'}</span>`
              }</div>
        <div class="nd-ms">${bar('Protein', t.p, tg.p, 'p')}${bar('Carbs', t.c, tg.c, 'c')}${bar('Fat', t.f, tg.f, 'f')}${bar('Fibre', t.fi, tg.fi || 30, 'fi', tg.fi ? '' : '(guideline)')}</div>`
            : `<p class="empty">Nothing logged on this day.</p>`
        }
      </div>
      ${meals ? `<div class="nd-meals">${meals}</div>` : ''}
    </div>
    <div class="row nd-go"><button class="btn sm ghost" data-act="nuJump" data-to="cvDiary">${ic('book')} Every entry</button><button class="btn sm ghost" data-act="nuJump" data-to="nuTable">${ic('grid')} The 14 days as a table</button></div></section>`;
}
function nuSummary(c, D) {
  const days = nuDays(D),
    on = days.filter(d => d.t && d.k < today()), // finished days: today is still being eaten
    use = on.length ? on : days.filter(d => d.t);
  if (!use.length) return '';
  const tg = D.t || {},
    k = nuAvg(use.map(d => d.t.k)),
    p = nuAvg(use.map(d => d.t.p)),
    fi = nuAvg(use.map(d => d.t.fi)),
    kg = nuKg(c, D),
    near = use.filter(d => tg.k && cvNear(d.t.k, tg.k) === 'in').length,
    hit = use.filter(d => tg.p && d.t.p >= tg.p).length,
    all = use.flatMap(d => d.e),
    kcal = all.reduce((n, e) => n + (e.k || 0), 0) || 1,
    guess = Math.round((all.filter(nuGuess).reduce((n, e) => n + (e.k || 0), 0) / kcal) * 100),
    diff = tg.k ? r0(k - tg.k) : 0;
  return `<section class="card stack wide" id="nuSum"><div class="between"><h2>The last fortnight</h2><span class="muted small">${use.length} of 14 days logged${on.length ? ', today left out' : ''}</span></div>
    <div class="stat4 nu-st">${nuStat(fmt(Math.round(k / 10) * 10), tg.k ? `kcal a day, ${Math.abs(diff) < 50 ? 'on' : fmt(Math.abs(Math.round(diff / 10) * 10)) + (diff > 0 ? ' over' : ' under')} the ${fmt(tg.k)} target` : 'kcal a day')}
    ${nuStat(r0(p) + ' g', 'Protein a day' + (tg.p ? ', of ' + tg.p + ' g' : '') + (kg ? ` · ${r1(p / kg)} g per kg` : ''))}
    ${nuStat(tg.k ? near + ' of ' + use.length : 'n/a', 'Days within 10% of calories')}
    ${nuStat(tg.p ? hit + ' of ' + use.length : 'n/a', 'Days the protein target was met')}
    ${nuStat(r0(nuAvg(use.map(d => d.t.c))) + ' g', 'Carbohydrate a day' + (tg.c ? ', of ' + tg.c + ' g' : ''))}
    ${nuStat(r0(nuAvg(use.map(d => d.t.f))) + ' g', 'Fat a day' + (tg.f ? ', of ' + tg.f + ' g' : ''))}
    ${nuStat(r0(fi) + ' g', 'Fibre a day, where entries carry it')}
    ${nuStat(guess + '%', 'Of calories from Estimate or Recalled entries')}</div></section>`;
}
function nuTable(c, D) {
  const days = nuDays(D),
    on = days.filter(d => d.t);
  if (!on.length) return '';
  const tg = D.t || {},
    meal = (d, m) => (d.e.some(e => e.m === m) ? `<b>${MEALS[m][0]}</b>` : `<i>${MEALS[m][0]}</i>`),
    row = d =>
      d.t
        ? `<tr data-act="cvDaySel" data-d="${d.k}" data-go="1" role="button" tabindex="0" class="${d.k === CV.day ? 'on' : ''}"><td>${WD[wdOf(d.k)]} ${pdate(d.k).getDate()}${d.k === today() ? ' <span class="muted">so far</span>' : ''}</td><td class="tn"><span class="nu-k ${cvNear(d.t.k, tg.k)}">${fmt(r0(d.t.k))}</span></td><td class="tn muted">${tg.k ? Math.round((d.t.k / tg.k) * 100) + '%' : ''}</td><td class="tn ${tg.p && d.t.p >= tg.p ? 'ok' : ''}">${r0(d.t.p)} g</td><td class="tn">${r0(d.t.c)} g</td><td class="tn">${r0(d.t.f)} g</td><td class="tn">${r0(d.t.fi)} g</td><td class="tn">${d.w ? fmt(d.w) : ''}</td><td class="nu-m">${Object.keys(
            MEALS,
          )
            .map(m => meal(d, m))
            .join('')}</td></tr>`
        : `<tr class="none"><td>${WD[wdOf(d.k)]} ${pdate(d.k).getDate()}</td><td colspan="8" class="muted">Nothing logged</td></tr>`,
    avg = (list, label) => {
      const xs = list.filter(d => d.t && d.k < today());
      return xs.length
        ? `<tr class="avg"><td>${label}</td><td class="tn">${fmt(r0(nuAvg(xs.map(d => d.t.k))))}</td><td class="tn muted">${tg.k ? Math.round((nuAvg(xs.map(d => d.t.k)) / tg.k) * 100) + '%' : ''}</td><td class="tn">${r0(nuAvg(xs.map(d => d.t.p)))} g</td><td class="tn">${r0(nuAvg(xs.map(d => d.t.c)))} g</td><td class="tn">${r0(nuAvg(xs.map(d => d.t.f)))} g</td><td class="tn">${r0(nuAvg(xs.map(d => d.t.fi)))} g</td><td class="tn">${fmt(r0(nuAvg(xs.map(d => d.w)) / 50) * 50)}</td><td class="muted">${xs.length} day${xs.length === 1 ? '' : 's'}</td></tr>`
        : '';
    };
  return `<section class="card wide" id="nuTable"><div class="between"><h2>Day by day</h2><span class="muted small">Tap a day to open its diary</span></div>
    <div class="nu-tw tscroll"><table class="mini nud"><thead><tr><th>Day</th><th>kcal</th><th>Of target</th><th>Protein</th><th>Carbs</th><th>Fat</th><th>Fibre</th><th>Water, ml</th><th>Meals</th></tr></thead><tbody>${days
      .slice()
      .reverse()
      .map(row)
      .join('')}${avg(days, 'Average')}${avg(
      days.filter(d => wdOf(d.k) < 5),
      'Monday to Friday',
    )}${avg(
      days.filter(d => wdOf(d.k) >= 5),
      'Saturday and Sunday',
    )}</tbody></table></div>
    <div class="row tiny muted" style="gap:12px;flex-wrap:wrap;margin-top:8px"><span class="row" style="gap:5px"><i class="ag-k in"></i>Within 10% of the calorie target</span><span class="row" style="gap:5px"><i class="ag-k under"></i>Under</span><span class="row" style="gap:5px"><i class="ag-k over"></i>Over</span><span>B L D S: breakfast, lunch, dinner, snacks logged</span></div></section>`;
}

/* ---------- where the calories and the protein come from ---------- */
function nuMacros(c, D) {
  const use = nuDays(D).filter(d => d.t);
  if (!use.length) return '';
  const tg = D.t || {},
    p = nuAvg(use.map(d => d.t.p)),
    cb = nuAvg(use.map(d => d.t.c)),
    f = nuAvg(use.map(d => d.t.f)),
    tot = p * 4 + cb * 4 + f * 9 || 1,
    split = [
      ['Protein', (p * 4) / tot, tg.k && tg.p ? (tg.p * 4) / tg.k : null],
      ['Carbohydrate', (cb * 4) / tot, tg.k && tg.c ? (tg.c * 4) / tg.k : null],
      ['Fat', (f * 9) / tot, tg.k && tg.f ? (tg.f * 9) / tg.k : null],
    ],
    pct = x => Math.round(x * 100) + '%',
    byMeal = Object.keys(MEALS).map(m => {
      const per = use.map(d => d.e.filter(e => e.m === m)).filter(es => es.length);
      return {
        m,
        days: per.length,
        k: per.length ? nuAvg(per.map(es => es.reduce((n, e) => n + (e.k || 0), 0))) : 0,
        p: per.length ? nuAvg(per.map(es => es.reduce((n, e) => n + (e.p || 0), 0))) : 0,
      };
    }),
    topK = Math.max(1, ...byMeal.map(x => x.k)),
    topP = Math.max(1, ...byMeal.map(x => x.p));
  return `<section class="card stack" id="nuMacros"><h2>Where the calories come from</h2>
    <div><div class="mbar">${split.map(([l, v], i) => `<i class="m${i}" style="width:${Math.round(v * 100)}%" title="${l}"></i>`).join('')}</div>
    ${split.map(([l, v, t], i) => `<div class="between small" style="padding:5px 0"><span class="row" style="gap:6px"><i class="ag-k m${i}"></i>${l}</span><span><b class="tn">${pct(v)}</b>${t != null ? `<span class="muted"> · target ${pct(t)}</span>` : ''}</span></div>`).join('')}</div>
    <div><b class="small">By meal, on the days it was logged</b>${byMeal
      .map(
        x =>
          `<div class="nu-meal"><span>${MEALS[x.m]}<small class="muted">${x.days ? x.days + ' day' + (x.days === 1 ? '' : 's') : 'never logged'}</small></span><span class="nu-bars"><span class="bar"><i style="width:${Math.round((x.k / topK) * 100)}%"></i></span><span class="bar good"><i style="width:${Math.round((x.p / topP) * 100)}%"></i></span></span><span class="tn small"><b>${fmt(r0(x.k))}</b> kcal<br>${r0(x.p)} g protein</span></div>`,
      )
      .join('')}</div>
    <p class="tiny muted">Shares are of the calories that protein, carbohydrate and fat account for, beside the shares their targets come to. Alcohol is not counted in any of the three.</p></section>`;
}

/* ---------- when it is eaten: from when each entry was logged ---------- */
function nuTiming(c, D) {
  const use = nuDays(D).filter(d => d.t && d.k < today() && d.e.every(e => e.t));
  if (use.length < 3) return '';
  const hr = t => {
      const x = new Date(t);
      return x.getHours() + x.getMinutes() / 60;
    },
    clock = h => pad(Math.floor(h)) + ':' + pad(Math.round((h % 1) * 60) % 60),
    first = nuAvg(use.map(d => Math.min(...d.e.map(e => hr(e.t))))),
    last = nuAvg(use.map(d => Math.max(...d.e.map(e => hr(e.t))))),
    late = nuAvg(use.map(d => d.e.filter(e => hr(e.t) >= 20).reduce((n, e) => n + (e.k || 0), 0) / (d.t.k || 1))),
    meals = nuAvg(use.map(d => new Set(d.e.map(e => e.m)).size)),
    // calories in each part of the day
    parts = [
      ['Before noon', 0, 12],
      ['Noon to 5 pm', 12, 17],
      ['5 to 8 pm', 17, 20],
      ['After 8 pm', 20, 24],
    ].map(([l, a, b]) => [
      l,
      nuAvg(use.map(d => d.e.filter(e => hr(e.t) >= a && hr(e.t) < b).reduce((n, e) => n + (e.k || 0), 0))),
    ]),
    top = Math.max(1, ...parts.map(x => x[1])),
    row = (l, v) =>
      `<div class="between small" style="padding:5px 0;border-top:1px solid var(--line)"><span class="muted">${l}</span><b class="tn">${v}</b></div>`;
  return `<section class="card stack" id="nuTiming"><h2>When it is eaten</h2>
    <div>${row('First thing logged, on average', clock(first))}${row('Last thing logged', clock(last))}${row('From first to last', r1(last - first) + ' hours')}${row('Meals logged a day', r1(meals) + ' of 4')}${row('Calories after 8 pm', Math.round(late * 100) + '%')}</div>
    <div>${parts.map(([l, v]) => `<div class="mg-row nu-part"><span>${l}</span><span class="bar"><i style="width:${Math.round((v / top) * 100)}%"></i></span><b class="tn">${fmt(r0(v))} kcal</b></div>`).join('')}</div>
    <p class="tiny muted">Worked out from when each entry was logged, which can be later than when it was eaten. Over ${use.length} finished days.</p></section>`;
}

/* ---------- the foods behind the numbers ---------- */
function nuFoods(c, D) {
  const es = nuDays(D).flatMap(d => d.e);
  if (es.length < 4) return '';
  const by = {};
  for (const e of es) {
    const x = (by[e.n] = by[e.n] || { n: e.n, x: 0, k: 0, p: 0, src: e.src });
    x.x++;
    x.k += e.k || 0;
    x.p += e.p || 0;
  }
  const all = Object.values(by),
    f = NU.top,
    total = all.reduce((n, x) => n + x[f], 0) || 1,
    list = all
      .slice()
      .sort((a, b) => b[f] - a[f])
      .slice(0, 8),
    once = all.filter(x => x.x === 1).length;
  return `<section class="card stack" id="nuFoods"><div class="between"><h2>The foods behind it</h2><span class="muted small">${all.length} different foods, ${once} logged once</span></div>
    ${segHtml(
      'nuTop',
      [
        ['k', 'Calories'],
        ['p', 'Protein'],
        ['x', 'How often'],
      ],
      f,
    )}
    <div>${list
      .map(
        x =>
          `<div class="nu-food"><div class="between" style="gap:10px"><span class="ell">${esc(x.n)}</span><b class="tn">${f === 'k' ? fmt(r0(x.k)) + ' kcal' : f === 'p' ? r0(x.p) + ' g' : x.x + ' time' + (x.x === 1 ? '' : 's')}</b></div><span class="bar ${f === 'p' ? 'good' : ''}"><i style="width:${Math.round((x[f] / list[0][f]) * 100)}%"></i></span><div class="between tiny muted"><span>${f === 'x' ? fmt(r0(x.k / x.x)) + ' kcal each time' : Math.round((x[f] / total) * 100) + '% of the fortnight, logged ' + x.x + ' time' + (x.x === 1 ? '' : 's')}</span>${srcBadge(x.src)}</div></div>`,
      )
      .join('')}</div></section>`;
}
SEG.nuTop = v => {
  NU.top = v;
  renderClient();
};

/* ---------- how far the figures can be trusted ---------- */
function nuSources(c, D) {
  const es = nuDays(D).flatMap(d => d.e);
  if (!es.length) return '';
  const groups = [
      ['A food table', ['M', 'F', 'N', 'S', 'DR']],
      ['A label or a barcode', ['B', 'LB']],
      ['Their own foods and recipes', ['C', 'R']],
      ['Estimate', ['AI']],
      ['Recalled', ['AK']],
      ['Found on the web', ['WB']],
      ['Brought in from another app', ['IM']],
      ['Logged in another app', ['HF']],
    ],
    total = es.reduce((n, e) => n + (e.k || 0), 0) || 1,
    rows = groups.map(([l, codes]) => [l, es.filter(e => codes.includes(e.src)).reduce((n, e) => n + (e.k || 0), 0)]),
    other = total - rows.reduce((n, r) => n + r[1], 0);
  if (other > 1) rows.push(['Typed in by hand', other]);
  const firm = rows[0][1] + rows[1][1];
  return `<section class="card stack" id="nuSources"><h2>How firm the figures are</h2>
    <p class="small">${Math.round((firm / total) * 100)}% of the fortnight's calories came from a food table or a label. The rest are ${D.me ? 'your' : 'the client’s'} own figures, or were worked out by Ember AI.</p>
    <div>${rows
      .filter(r => r[1] > 0)
      .map(
        ([l, k]) =>
          `<div class="mg-row nu-src"><span>${l}</span><span class="bar"><i style="width:${Math.round((k / total) * 100)}%"></i></span><b class="tn">${Math.round((k / total) * 100)}%</b></div>`,
      )
      .join('')}</div>
    <p class="tiny muted">An Estimate is Ember AI's reading of a photo or a description. Recalled is a maker's figure as Ember AI remembers it. Both are marked on each entry in the diary.</p></section>`;
}

/* ---------- fibre, sugars, saturated fat and salt ---------- */
function nuMicros(c, D) {
  const use = nuDays(D).filter(d => d.t && d.k < today()),
    es = use.flatMap(d => d.e);
  if (!use.length) return '';
  const miss = k => es.filter(e => e[k] == null).length,
    gaps = Math.max(miss('su'), miss('sf'), miss('na')),
    tg = D.t || {},
    own = tg.su || tg.sf || tg.sa || tg.fi,
    fT = tg.fi || 30,
    row = (l, v, u, ref, limit) =>
      `<div class="nu-mi"><div class="between small"><span>${l}</span><span class="tn"><b>${v} ${u}</b><span class="muted"> ${limit ? 'of at most' : 'of'} ${ref} ${u}</span></span></div><div class="bar ${limit ? (v > ref ? 'gold' : '') : v >= ref ? 'good' : ''}"><i style="width:${Math.min(100, Math.round((v / ref) * 100))}%"></i></div></div>`;
  if (gaps === es.length) return '';
  return `<section class="card stack" id="nuMicros"><h2>Fibre, sugars, saturates and salt</h2>
    ${row('Fibre', r0(nuAvg(use.map(d => d.t.fi))), 'g', fT)}${row('Sugars', r0(nuAvg(use.map(d => d.t.su))), 'g', tg.su || 90, 1)}${row('Saturates', r0(nuAvg(use.map(d => d.t.sf))), 'g', tg.sf || 20, 1)}${row('Salt', r1(nuAvg(use.map(d => NU_SALT(d.t.na)))), 'g', tg.sa || 6, 1)}
    <p class="tiny muted">The average of a finished day. Sugars, saturates and salt are set against the reference intakes for an average adult printed on food labels; fibre against the 30 g a day advised for adults.${own ? ' Where you have set a target or a limit of your own, that is the one shown.' : ''} General guidance, not medical advice.${gaps ? ` ${gaps} of the ${es.length} entries do not list sugars, saturates or salt, so those averages may be higher.` : ''}</p></section>`;
}

/* ---------- vitamins and minerals: only foods from the UK tables list them, so this is a floor ---------- */
function nuVits(c, D) {
  const use = nuDays(D).filter(d => d.t && d.k < today()),
    es = use.flatMap(d => d.e),
    withMi = es.filter(e => e.mi);
  if (!withMi.length) return '';
  const avg = MICROS.map((_, i) => withMi.reduce((s, e) => s + (e.mi[i] || 0), 0) / use.length),
    nice = v => (v >= 100 ? fmt(v) : v >= 10 ? r0(v) : r1(v));
  return `<section class="card stack" id="nuVits"><div class="between"><h2>Vitamins and minerals</h2><span class="muted small">A day, as % of daily reference</span></div>
    <div class="nu-vit">${MICROS.map(([n, u, ref], i) => `<div><div class="between small"><span>${n}</span><span class="tn"><b>${nice(avg[i])} ${u}</b><span class="muted"> ${r0((avg[i] / +ref) * 100)}%</span></span></div><div class="bar ${avg[i] >= ref ? 'good' : ''}"><i style="width:${Math.min(100, Math.round((avg[i] / +ref) * 100))}%"></i></div></div>`).join('')}</div>
    <p class="tiny muted">Counted from ${withMi.length} of the ${es.length} entries: only foods from the UK food tables (marked UK) list these, so the real amounts are at least this much, and a low bar here may only mean the food was logged another way. Reference values are those printed on food labels for an average adult. General guidance, not medical advice.</p></section>`;
}

/* ---------- eight weeks of calories and protein ---------- */
function nuTrend(c, D) {
  const wk0 = weekStart(today()),
    tg = D.t || {},
    weeks = Array.from({ length: 8 }, (_, i) => addDays(wk0, -7 * (7 - i))).map(w => {
      const lines = Array.from({ length: 7 }, (_, d) => addDays(w, d))
        .filter(k => k < today()) // today is still being eaten
        .map(k => D.hist[k])
        .filter(h => h && h.n > 0 && !h.im);
      return {
        w,
        n: lines.length,
        k: lines.length ? nuAvg(lines.map(h => h.k)) : 0,
        p: lines.length ? nuAvg(lines.map(h => h.p)) : 0,
      };
    });
  if (weeks.filter(x => x.n).length < 2) return '';
  const top = Math.max(tg.k || 0, ...weeks.map(x => x.k)) * 1.08 || 1,
    lines = Object.entries(D.hist).filter(([k, h]) => h.n > 0 && !h.im && k >= weeks[0].w && k < today()),
    part = test => nuAvg(lines.filter(([k]) => test(wdOf(k))).map(([, h]) => h.k)),
    wkd = part(w => w < 5),
    wke = part(w => w >= 5);
  return `<section class="card stack wide" id="nuTrend"><div class="between"><h2>Week by week</h2><span class="muted small">The average of the days logged in each of eight weeks</span></div>
    <div><div class="nu-wk"><div class="nu-wkb">${tg.k ? `<span class="nu-tg" style="bottom:${Math.round((tg.k / top) * 100)}%"><small>Target ${fmt(tg.k)}</small></span>` : ''}${weeks.map(x => `<span><i class="${x.n ? cvNear(x.k, tg.k) : ''}" style="height:${Math.round((x.k / top) * 100)}%"></i></span>`).join('')}</div>
    <div class="nu-wkl">${weeks.map(x => `<div><b class="tn">${x.n ? fmt(Math.round(x.k / 10) * 10) : 'n/a'}</b><small class="tn ${tg.p && x.n && x.p >= tg.p ? 'hit' : ''}">${x.n ? r0(x.p) + ' g' : ''}</small><small>${wkDate(x.w)}</small><small>${x.n} of 7</small></div>`).join('')}</div></div>
    <div class="nu-wr">${weeks.map(x => `<div><span class="muted">${wkDate(x.w)}</span><span class="bar ${x.n ? { in: 'good', under: 'ice', over: 'gold' }[cvNear(x.k, tg.k)] : ''}"><i style="width:${Math.round((x.k / top) * 100)}%"></i></span><b class="tn">${x.n ? fmt(Math.round(x.k / 10) * 10) : 'n/a'}</b><small class="tn ${tg.p && x.n && x.p >= tg.p ? 'hit' : ''}">${x.n ? r0(x.p) + ' g' : ''}</small><small class="tn">${x.n} of 7</small></div>`).join('')}</div></div>
    ${nuWeightLine(c, D)}
    ${wkd && wke ? `<p class="small">Over these weeks, Monday to Friday came to ${fmt(Math.round(wkd / 10) * 10)} kcal a day and Saturday and Sunday to ${fmt(Math.round(wke / 10) * 10)}${Math.abs(wke - wkd) >= 150 ? `, ${fmt(Math.round(Math.abs(wke - wkd) / 10) * 10)} ${wke > wkd ? 'more' : 'less'}` : ''}.</p>` : ''}
    <p class="tiny muted">Calories in the bars, with protein, the week it began and the days logged beside each. A week with few days logged says less than its bar suggests.</p></section>`;
}

/* ---------- water and caffeine ---------- */
function nuDrinks(c, D) {
  const lines = Array.from({ length: 14 }, (_, i) => D.hist[addDays(today(), -1 - i)]).filter(h => h && h.n > 0),
    w = lines.filter(h => h.w > 0),
    cf = lines.filter(h => h.cf > 0);
  if (!w.length && !cf.length) return '';
  const tg = (D.t || {}).w,
    avgW = w.length ? nuAvg(w.map(h => h.w)) : 0,
    row = (l, v) =>
      `<div class="between small" style="padding:5px 0;border-top:1px solid var(--line)"><span class="muted">${l}</span><b class="tn" style="flex:none">${v}</b></div>`;
  return `<section class="card stack" id="nuDrinks"><h2>Water and caffeine</h2><div>${w.length ? row('Water a day, on the days it was logged', fmt(Math.round(avgW / 50) * 50) + ' ml' + (tg ? ' of ' + fmt(tg) : '')) + row('Days water was logged', w.length + ' of ' + lines.length) : ''}${cf.length ? row('Caffeine on the days there was any', r0(nuAvg(cf.map(h => h.cf))) + ' mg' + ((D.t || {}).caf ? ' of at most ' + D.t.caf : '')) + row('Days with caffeine', cf.length + ' of ' + lines.length) : ''}</div></section>`;
}

/* ---------- the section ---------- */
/* ---------- the fortnight as charts: calories and protein against their targets, and the split day by day ---------- */
function nuCharts(c, D) {
  const days = nuDays(D),
    on = days.filter(d => d.t);
  if (on.length < 2) return '';
  const tg = D.t || {},
    labels = chDayLabels(days.map(d => d.k)),
    kcal = chBars(
      days.map(d => ({
        v: d.t ? d.t.k : null,
        tone: d.t ? { in: 'good', under: 'ice', over: 'gold' }[cvNear(d.t.k, tg.k)] : '',
        tip: shortDate(d.k) + ': ' + (d.t ? fmt(r0(d.t.k)) + ' kcal' : 'nothing logged'),
      })),
      {
        guide: tg.k || 0,
        guideLabel: tg.k ? 'Target ' + fmt(tg.k) : '',
        labels,
        say: 'Calories each day for the last fortnight',
      },
    ),
    prot = chBars(
      days.map(d => ({
        v: d.t ? d.t.p : null,
        tone: d.t && tg.p && d.t.p >= tg.p ? 'good' : '',
        tip: shortDate(d.k) + ': ' + (d.t ? r0(d.t.p) + ' g protein' : 'nothing logged'),
      })),
      {
        guide: tg.p || 0,
        guideLabel: tg.p ? 'Target ' + tg.p + ' g' : '',
        labels,
        say: 'Protein each day for the last fortnight',
      },
    ),
    // each day's calories shared out between protein, carbohydrate and fat
    split = days
      .map(d => {
        if (!d.t) return `<span class="nu-sp none" title="${shortDate(d.k)}: nothing logged"></span>`;
        const p = d.t.p * 4,
          cb = d.t.c * 4,
          f = d.t.f * 9,
          all = p + cb + f || 1;
        return `<span class="nu-sp" title="${shortDate(d.k)}: protein ${Math.round((p / all) * 100)}%, carbohydrate ${Math.round((cb / all) * 100)}%, fat ${Math.round((f / all) * 100)}%"><i class="m0" style="flex:${p}"></i><i class="m1" style="flex:${cb}"></i><i class="m2" style="flex:${f}"></i></span>`;
      })
      .join('');
  return `<section class="card stack wide" id="nuCharts"><div class="between"><h2>The fortnight in charts</h2><span class="muted small">A bar a day, with today so far</span></div>
    <div class="nu-ch2"><div><div class="between small"><b>Calories</b><span class="row tiny muted" style="gap:10px"><span class="row" style="gap:4px"><i class="ag-k in"></i>Within 10%</span><span class="row" style="gap:4px"><i class="ag-k under"></i>Under</span><span class="row" style="gap:4px"><i class="ag-k over"></i>Over</span></span></div>${chBox(kcal)}</div>
    <div><div class="between small"><b>Protein</b><span class="row tiny muted" style="gap:4px"><i class="ag-k in"></i>Target met</span></div>${chBox(prot)}</div></div>
    <div><div class="between small"><b>Where each day's calories came from</b><span class="row tiny muted" style="gap:10px"><span class="row" style="gap:4px"><i class="ag-k m0"></i>Protein</span><span class="row" style="gap:4px"><i class="ag-k m1"></i>Carbohydrate</span><span class="row" style="gap:4px"><i class="ag-k m2"></i>Fat</span></span></div><div class="nu-spl" role="img" aria-label="The share of each day's calories from protein, carbohydrate and fat">${split}</div><div class="ch-x">${labels.map(l => `<span>${esc(l)}</span>`).join('')}</div></div></section>`;
}
/* weight beside what was eaten: the weekly average of each, where weight is shared */
function nuWeightLine(c, D) {
  if (!D.shares('weight') || D.wts.length < 3) return '';
  const wk0 = weekStart(today()),
    weeks = Array.from({ length: 8 }, (_, i) => addDays(wk0, -7 * (7 - i))),
    avg = w => {
      const xs = D.wts.filter(x => x.d >= w && x.d <= addDays(w, 6)).map(x => x.kg);
      return xs.length ? r1(nuAvg(xs)) : null;
    },
    vals = weeks.map(avg),
    got = vals.filter(v => v != null);
  if (got.length < 2) return '';
  return `<div id="nuWt"><div class="between small"><b>Weight, weekly average</b><span class="tn">${got[0]} kg to ${got[got.length - 1]} kg</span></div>${chBox(chLine(vals, { h: 80, dots: 1, say: 'Weekly average weight over the same eight weeks', labels: [wkDate(weeks[0]), wkDate(weeks[7])] }))}</div>`;
}
/* the section's own strip: each part in a tap, so a long page is not one long scroll */
const NU_PARTS = [
  ['nuDay', 'A day'],
  ['nuSum', 'In brief'],
  ['nuCharts', 'Charts'],
  ['nuTable', 'Table'],
  ['cvDiary', 'Diary'],
  ['nuMacros', 'Breakdown'],
  ['nuTrend', 'Trends'],
  ['cvTargets', 'Targets'],
  ['skCard', 'Supplements'],
];
A.nuJump = ({ to }) => {
  const el = $('#' + to);
  if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
};
function cvNutrition(c, D) {
  const sample = c.kind === 'sample' && D.diary,
    maint = cvMaintCard(c, D); // where there is no estimate yet, water and caffeine sit beside the targets
  return `${sample ? `<div class="banner wide" id="nuSample">${ic('users')}<span><b>A sample diary.</b> ${esc(D.first)} is a sample client, so this food diary is invented, to show what you will see when a client with their own Ember account shares food with you. Nothing here is a real person's eating.</span></div>` : ''}${
    D.diary && D.shares('food')
      ? `<div class="nu-nav wide" id="nuNav">${NU_PARTS.filter(([id]) => id !== 'skCard' || skCan(c))
          .map(([id, l]) => `<button class="chip-b" data-act="nuJump" data-to="${id}">${l}</button>`)
          .join('')}</div>`
      : ''
  }${cvFlagsCard(c)}${nuDay(c, D)}${cvStall(c, D)}${nuSummary(c, D)}${nuCharts(c, D)}${cvTargetsCard(c, D)}${mpClientCard(c)}${skClientCard(c)}${maint || nuDrinks(c, D)}${nuTable(c, D)}${cvDiary(c, D)}${nuMacros(c, D)}${nuTiming(c, D)}${nuFoods(c, D)}${nuSources(c, D)}${nuMicros(c, D)}${nuVits(c, D)}${nuTrend(c, D)}${maint ? nuDrinks(c, D) : ''}${cvGrid(c, D)}`;
}
