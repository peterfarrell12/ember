/* ================= a client's wellness: sleep, steps, recovery and how they feel =================
   The Wellness section of a client's page. It reads the lines of the last four weeks from the copy the client
   shares (cvData), and only where they share Recovery: sleep, steps, the recovery score, resting heart rate
   and heart rate variability from their watch or phone, and the daily pulse they tap in on Today (mood,
   energy, hunger). Nothing is read from a client's rows, nothing here is sent to Ember AI, and what stands
   out is said as an observation, never as a diagnosis.

   A sample client has sample figures, invented on the device, and the section says so. */
const SAMPLE_WL = {};
function sampleWellness(c) {
  const key = c.id + '|' + today();
  if (SAMPLE_WL[key]) return SAMPLE_WL[key];
  let seed = 11;
  for (const ch of String(c.id) + c.name) seed = (seed * 37 + ch.charCodeAt(0)) % 2147483647;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    st = c.st || {},
    mood = sampleMood(c),
    base = {
      well: { sl: 7.5, st: 10500, rd: 76, rh: 52, hv: 72, m: 4.1 },
      steady: { sl: 7.1, st: 8600, rd: 68, rh: 57, hv: 58, m: 3.7 },
      rehab: { sl: 7.3, st: 6200, rd: 62, rh: 58, hv: 55, m: 3.4 },
      hard: { sl: 5.9, st: 4300, rd: 44, rh: 65, hv: 41, m: 2.6 },
    }[mood],
    ready = st.ready || base.rd,
    out = {};
  for (let i = 55; i >= 0; i--) {
    const k = addDays(today(), -i),
      weekend = wdOf(k) >= 5,
      // the last week leans the way this client's other figures say: tired, or on form
      lean = i < 7 ? (ready - base.rd) / 40 : 0,
      n = () => rnd() - 0.5,
      // someone finding it hard has had a short week of sleep, so the section has something to point at
      sl = clamp(
        base.sl + (weekend ? 0.5 : 0) + n() * 1.6 + lean * 0.8 - (mood === 'hard' && i < 7 ? 0.6 : 0),
        3.8,
        9.6,
      ),
      pulse = v => clamp(Math.round(base.m + v + lean * 1.2 + n() * 1.6), 1, 5);
    out[k] = {
      sl: Math.round(sl * 4) / 4,
      st: Math.max(900, Math.round((base.st * (weekend ? 0.85 : 1.05) + n() * base.st * 0.5) / 50) * 50),
      rd: clamp(Math.round((i < 3 ? ready : base.rd) + (sl - base.sl) * 9 + n() * 18), 8, 99),
      rh: Math.round(base.rh + (base.sl - sl) * 2.2 + n() * 4),
      hv: Math.round(base.hv + (sl - base.sl) * 6 + n() * 12),
      ...(i === 0 ? {} : { pm: pulse(0), pe: pulse(-0.1), ph: pulse(-0.4) }),
    };
  }
  return (SAMPLE_WL[key] = out);
}
/* a sample client's lines: the food lines of the sample diary, with the wellness figures laid over every day */
function sampleHist(c, food) {
  const wl = sampleWellness(c),
    out = {};
  for (const k of Object.keys(wl)) out[k] = { ...(food[k] || {}), ...wl[k] };
  return out;
}
const WL_PULSE = [
  ['m', 'Mood'],
  ['e', 'Energy'],
  ['h', 'Hunger'],
];
const wlAvg = xs => {
  const got = xs.filter(v => v != null && v > 0);
  return got.length ? got.reduce((a, b) => a + b, 0) / got.length : null;
};
function cvWellness(c, D) {
  const first = esc(D.first);
  if (!D.shares('recovery'))
    return `<section class="card wide"><h2>Wellness</h2><p class="empty">${first} does not share Recovery with you, so sleep, steps, recovery and how they feel stay with them. They can switch it on under You, Your coach.</p>${c.link ? `<button class="btn sm ghost" data-act="coAskShare" style="align-self:flex-start">Ask to see more</button>` : ''}</section>`;
  const days = Array.from({ length: 28 }, (_, i) => addDays(today(), i - 27)),
    line = k => D.hist[k] || {},
    ser = f => days.map(k => (line(k)[f] > 0 ? line(k)[f] : null)),
    last7 = f => wlAvg(ser(f).slice(-7)),
    prev7 = f => wlAvg(ser(f).slice(-14, -7)),
    any = f => ser(f).some(v => v != null),
    goal =
      (D.rec.steps || {}).goal ||
      (D.live && c.view && c.view.profile && (c.view.profile.co || {}).steps ? c.view.profile.co.steps.goal : 0) ||
      0,
    sample = c.kind === 'sample';
  if (!['sl', 'st', 'rd', 'rh', 'hv', 'pm'].some(any))
    return `<section class="card wide"><h2>Wellness</h2><p class="empty">${D.own && !sample ? `Wellness shows here for clients with their own Ember account who share Recovery with you. For ${first}, log how they are doing under Check-ins.` : `Nothing has come in yet. Sleep, steps and recovery arrive from ${first}'s watch or phone once they connect one, and how they feel from the daily pulse if you ask for it.`}</p></section>`;
  const tile = (num, label, sub) =>
      `<div class="stat"><div class="num">${num}</div><span>${label}</span>${sub ? `<small class="muted">${sub}</small>` : ''}</div>`,
    sl = last7('sl'),
    stp = last7('st'),
    rd = last7('rd'),
    rh = last7('rh'),
    hv = last7('hv'),
    md = last7('pm'),
    en = last7('pe'),
    tiles = [
      sl != null ? tile(sleepTxt(sl), 'Sleep a night', chDelta(sl * 60, (prev7('sl') || 0) * 60, ' min')) : '',
      stp != null
        ? tile(
            fmt(Math.round(stp / 50) * 50),
            'Steps a day' + (goal ? ', of ' + fmt(goal) : ''),
            chDelta(stp, prev7('st')),
          )
        : '',
      rd != null ? tile(r0(rd), 'Recovery score, of 100', chDelta(rd, prev7('rd'))) : '',
      rh != null ? tile(r0(rh) + '<small> bpm</small>', 'Resting heart rate', chDelta(rh, prev7('rh'), ' bpm')) : '',
      hv != null ? tile(r0(hv) + '<small> ms</small>', 'Heart rate variability', chDelta(hv, prev7('hv'), ' ms')) : '',
      md != null ? tile(md.toFixed(1), 'Mood, of 5', chDelta(md, prev7('pm'), '', 1)) : '',
      en != null ? tile(en.toFixed(1), 'Energy, of 5', chDelta(en, prev7('pe'), '', 1)) : '',
    ].filter(Boolean),
    labels = chDayLabels(days);
  // what stands out: said as it is, for the coach to weigh up
  const notes = [],
    slW = ser('sl').slice(-7),
    short = slW.filter(v => v != null && v < 6).length,
    met = goal
      ? ser('st')
          .slice(-7)
          .filter(v => v != null && v >= goal).length
      : 0,
    usualRh = wlAvg(ser('rh').slice(0, 21)),
    lowRd = ser('rd')
      .slice(-5)
      .filter(v => v != null && v < 45).length;
  if (short >= 3) notes.push(`Under six hours of sleep on ${short} of the last seven nights.`);
  if (sl != null && prev7('sl') != null && Math.abs(sl - prev7('sl')) >= 0.5)
    notes.push(
      `Sleep is ${sl > prev7('sl') ? 'up' : 'down'} about ${Math.round(Math.abs(sl - prev7('sl')) * 60)} minutes a night on the week before.`,
    );
  if (goal && stp != null) notes.push(`Met the step target on ${met} of the last seven days.`);
  if (rh != null && usualRh != null && rh - usualRh >= 4)
    notes.push(
      `Resting heart rate is about ${r0(rh - usualRh)} bpm above their usual. That often goes with a hard week, short sleep or a cold coming.`,
    );
  if (lowRd >= 3) notes.push(`Recovery has been under 45 on ${lowRd} of the last five days.`);
  if (md != null && md < 2.8) notes.push(`Mood has averaged ${md.toFixed(1)} out of 5 this week.`);
  const card = (id, title, sub, body, note = '') =>
      `<section class="card stack" id="${id}"><div class="between wl-h"><h2>${title}</h2><span class="muted small">${sub}</span></div>${body}${note ? `<p class="tiny muted">${note}</p>` : ''}</section>`,
    sleepCard = any('sl')
      ? card(
          'wlSleep',
          'Sleep',
          `${sleepTxt(wlAvg(ser('sl')))} a night over four weeks`,
          chBox(
            chBars(
              days.map(k => {
                const v = line(k).sl || null;
                return {
                  v,
                  tone: v == null ? '' : v < 6 ? 'gold' : v >= 7 ? 'good' : 'ice',
                  tip: shortDate(k) + ': ' + (v ? sleepTxt(v) : 'nothing recorded'),
                };
              }),
              { guide: 7, guideLabel: '7 h', labels, say: 'Sleep each night for four weeks' },
            ),
          ) +
            `<div class="row tiny muted" style="gap:12px;flex-wrap:wrap"><span class="row" style="gap:5px"><i class="ag-k in"></i>Seven hours or more</span><span class="row" style="gap:5px"><i class="ag-k under"></i>Six to seven</span><span class="row" style="gap:5px"><i class="ag-k over"></i>Under six</span></div>`,
          `${ser('sl').filter(v => v != null).length} of 28 nights recorded. Seven to nine hours is the usual advice for adults; it is general guidance.`,
        )
      : '',
    stepsCard = any('st')
      ? card(
          'wlSteps',
          'Steps',
          `${fmt(Math.round(wlAvg(ser('st')) / 50) * 50)} a day over four weeks`,
          chBox(
            chBars(
              days.map(k => {
                const v = line(k).st || null;
                return {
                  v,
                  tone: goal && v >= goal ? 'good' : '',
                  tip: shortDate(k) + ': ' + (v ? fmt(v) + ' steps' : 'nothing recorded'),
                };
              }),
              {
                guide: goal || 0,
                guideLabel: goal ? 'Target ' + fmt(goal) : '',
                labels,
                say: 'Steps each day for four weeks',
              },
            ),
          ),
          goal
            ? `Target met on ${ser('st').filter(v => v != null && v >= goal).length} of ${ser('st').filter(v => v != null).length} days.`
            : `No step target is set for ${first}. Set one with their targets.`,
        )
      : '',
    recCard =
      any('rd') || any('rh') || any('hv')
        ? card(
            'wlRec',
            'Recovery',
            'From their watch or strap',
            `${any('rd') ? `<div><div class="between small"><span>Recovery score</span><b class="tn">${r0(wlAvg(ser('rd').slice(-7)))} this week</b></div>${chBox(chLine(ser('rd'), { min: Math.max(0, Math.min(...ser('rd').filter(v => v != null)) - 12), max: 100, band: [67, 100], labels, say: 'Recovery score for four weeks', h: 110 }))}</div>` : ''}
            ${any('rh') ? `<div><div class="between small"><span>Resting heart rate</span><b class="tn">${r0(rh)} bpm this week</b></div>${chBox(chLine(ser('rh'), { tone: 'ember', say: 'Resting heart rate for four weeks', h: 70 }))}</div>` : ''}
            ${any('hv') ? `<div><div class="between small"><span>Heart rate variability</span><b class="tn">${r0(hv)} ms this week</b></div>${chBox(chLine(ser('hv'), { tone: 'ice', say: 'Heart rate variability for four weeks', h: 70 }))}</div>` : ''}`,
            'The shaded band is a recovery score of 67 or more. How a device works these out differs from one maker to the next, so read the direction, not the exact figure.',
          )
        : '',
    pulseCard = any('pm')
      ? card(
          'wlPulse',
          'How they feel',
          'The daily pulse, out of 5',
          WL_PULSE.map(([k, l]) => {
            const vs = days.map(d => line(d)['p' + k] || 0),
              got = vs.filter(Boolean);
            return `<div><div class="between small"><span>${l}</span><b class="tn">${got.length ? (got.reduce((a, b) => a + b, 0) / got.length).toFixed(1) : 'n/a'}</b></div><div class="pbars">${vs.map(v => `<i style="height:${v ? v * 20 : 4}%" class="${v ? '' : 'none'}"></i>`).join('')}</div></div>`;
          }).join(''),
          'Three taps a day on Today, a bar a day for four weeks. Their own words about a week are in their check-in.',
        )
      : '';
  return `${sample ? `<div class="banner wide" id="wlSample">${ic('users')}<span><b>Sample figures.</b> ${first} is a sample client, so the sleep, steps, recovery and mood here are invented, to show what you will see when a client shares Recovery with you.</span></div>` : ''}
    <div class="stat4 wl-st wide" id="wlTiles">${tiles.join('')}</div>
    ${notes.length ? `<section class="card stack wide" id="wlNotes"><h2>What stands out</h2>${notes.map(n => `<p class="small">${n}</p>`).join('')}<p class="tiny muted">Read from the figures below, for you to weigh up with what you know of ${first}. General guidance, not a diagnosis.</p></section>` : ''}
    ${sleepCard}${stepsCard}${recCard}${pulseCard}${D.shares('food') ? nuDrinks(c, D) : ''}
    <p class="tiny muted wide">From ${first}'s watch, strap or phone, and what they tap in on Today, shown because they share Recovery with you. None of it is sent to Ember AI.</p>`;
}
