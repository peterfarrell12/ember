/* ================= Progress: body, measurements, photos, strength and sleep in one view =================
   The Progress section of a client's page with an account (feature 11 of the founders' call, December 2026),
   and the person's own Body view under Progress, drawn by the same code (meClient(), worded with D.me).

   One period for everything (four weeks, twelve weeks, since they started with the coach, or all), then a
   headline strip of what changed, the weight trend against the goal, every measurement as its own line,
   photos from two dates side by side with the figures from those dates, strength, and sleep.

   The rules: everything a coach sees comes from the copy a client shares (cvData, the shared copy's
   measurements and lift history, and the weekly summaries); measurements show with Weight shared, strength
   with Training, sleep with Recovery, and an area that is not shared says so. Photos are only the ones the
   client chose to share. A one-rep best is worked out from logged sets and marked Estimate. Nothing here is
   sent to Ember AI. A sample client has sample measurements and lifts, invented on the device and marked.
   A coach can ask for an update (measurements, photos, a weigh-in): it reaches the client as a request
   they can put aside, never as a change to their diary. */
const PG = { p: '12', a: '', b: '' };
const PG_PER = [
  ['4', '4 weeks'],
  ['12', '12 weeks'],
  ['since', 'Since they started'],
  ['all', 'All'],
];
const PG_FAT = 'Body fat';
const pgUnit = k => (k === PG_FAT ? '%' : ' cm');
const pgSign = (v, dp = 1) => (v == null ? '' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(dp));
const pgE1 = h => Math.round(h[1] * (1 + h[2] / 30) * 10) / 10;

/* the day a client started with this coach: the link accepted, or the day they were added */
function pgSince(c) {
  if (c.kind === 'me') return '';
  if (c.kind === 'live' && c.link) {
    const l = (CG.clients || []).find(x => x.id === c.link);
    if (l && l.accepted_at) return dkey(new Date(l.accepted_at));
  }
  return (CO.clients[c.id] || {}).since || '';
}
function pgFrom(c) {
  const tk = today();
  if (PG.p === '4') return addDays(tk, -27);
  if (PG.p === 'since') return pgSince(c) || addDays(tk, -83);
  if (PG.p === 'all') return '0000-00-00';
  return addDays(tk, -83);
}
const pgPerLabel = c =>
  PG.p === 'since'
    ? 'since ' + niceDate(pgFrom(c))
    : PG.p === 'all'
      ? 'over everything recorded'
      : 'over ' + PG.p + ' weeks';

/* the weight trend for any list of weigh-ins: the same smoothing as the person's own chart (trendSeries) */
function pgTrend(wts) {
  const w = (wts || []).filter(x => x && x.d && x.kg > 0).sort((a, b) => (a.d < b.d ? -1 : 1));
  let t = null,
    prev = null;
  return w.map(x => {
    if (t === null) t = x.kg;
    else t += (1 - Math.pow(0.85, Math.max(1, Math.round((pdate(x.d) - pdate(prev)) / 864e5)))) * (x.kg - t);
    prev = x.d;
    return { d: x.d, kg: x.kg, t: Math.round(t * 100) / 100 };
  });
}
/* a series of { d, v } from a start: the value at or before the start, else the first after it, to the latest */
function pgSpan(list, from) {
  const s = list.filter(x => x.v != null).sort((a, b) => (a.d < b.d ? -1 : 1));
  if (!s.length) return null;
  const before = s.filter(x => x.d <= from).pop(),
    inside = s.filter(x => x.d > from),
    pts = (before ? [before] : []).concat(inside);
  if (!pts.length) return null;
  const a = pts[0],
    b = pts[pts.length - 1];
  return { a, b, pts, d: pts.length > 1 ? Math.round((b.v - a.v) * 10) / 10 : null };
}

/* ---------- sample clients: measurements and a lift history, invented on the device ---------- */
const SAMPLE_PG = {};
function sampleProgress(c, D) {
  const key = c.id + '|' + today();
  if (SAMPLE_PG[key]) return SAMPLE_PG[key];
  let seed = 23;
  for (const ch of String(c.id) + c.name) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    kg30 = (c.st && c.st.kg30) || 0,
    dir = kg30 < -0.2 ? -1 : kg30 > 0.2 ? 1 : 0,
    base = {
      Waist: 84 + rnd() * 14,
      Hips: 96 + rnd() * 10,
      Chest: 98 + rnd() * 10,
      Thigh: 56 + rnd() * 6,
      Arm: 32 + rnd() * 5,
    },
    fat = 18 + rnd() * 10,
    meas = [];
  for (let n = 6; n >= 0; n--) {
    const ago = n * 14 + 2,
      step = 6 - n,
      v = {};
    for (const [k, b] of Object.entries(base)) {
      const rate = k === 'Waist' ? 0.55 : k === 'Arm' ? (dir > 0 ? -0.2 : 0.08) : 0.3;
      v[k] = r1(b + dir * rate * step + (rnd() - 0.5) * 0.6);
    }
    v[PG_FAT] = r1(fat + dir * 0.35 * step + (rnd() - 0.5) * 0.4);
    meas.push({ d: addDays(today(), -ago), v });
  }
  // a lift history of about twelve weeks for the lifts in their programme, rising slowly
  const lifts = {};
  for (const [id, L] of Object.entries(D.lifts || {})) {
    const top = (L.h || []).slice(-1)[0];
    if (!top) continue;
    const h = [];
    for (let n = 10; n >= 0; n--) {
      const w = round25(top[1] * (1 - n * (0.008 + rnd() * 0.006)));
      h.push([addDays(today(), -(n * 8 + 2)), w, top[2]]);
    }
    lifts[id] = { ...L, h };
  }
  return (SAMPLE_PG[key] = { meas, lifts });
}

/* what the section reads, from the copy the client shares */
function pgData(c, D) {
  const v = c.view && c.view.profile,
    sample = c.kind === 'sample' ? sampleProgress(c, D) : null;
  return {
    sample: !!sample,
    meas: D.me ? P.meas || [] : D.live ? (v && v.meas) || [] : sample ? sample.meas : D.rec.meas || [],
    lifts: sample ? sample.lifts : D.lifts || {},
    goalKg: D.me
      ? P.goalKg || 0
      : D.live
        ? (v && v.goalKg) || 0
        : num((String(c.goal || '').match(/([\d.]+) ?kg/) || [])[1]),
    weeks: D.live && c.link ? (CG.wk || {})[c.link] || [] : [],
    photos: D.me ? photoSet('') : photoSet(c.id),
  };
}

/* ---------- the parts ---------- */
function pgPeriod(c, D) {
  const opts = PG_PER.filter(([k]) => k !== 'since' || (!D.me && pgSince(c)));
  if (!opts.some(([k]) => k === PG.p)) PG.p = '12';
  return `<div class="seg pg-per" id="pgPer">${opts.map(([k, l]) => `<button type="button" data-act="pgPer" data-p="${k}" aria-pressed="${PG.p === k}">${l}</button>`).join('')}</div>`;
}
A.pgPer = ({ p }) => {
  PG.p = p;
  PG.a = PG.b = '';
  pgRedraw();
};
function pgRedraw() {
  if ($('#ccBody') && typeof renderClient === 'function' && CC) renderClient();
  else render();
}

function pgMeasKeys(meas) {
  const seen = [];
  for (const m of meas) for (const k of Object.keys(m.v || {})) if (!seen.includes(k)) seen.push(k);
  const order = ['Waist', 'Hips', 'Chest', 'Thigh', 'Arm', PG_FAT];
  return seen.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
}
const pgMeasSeries = (meas, k) => meas.map(m => ({ d: m.d, v: m.v && m.v[k] > 0 ? m.v[k] : null }));

/* the main lifts, each with its estimated one-rep best over time */
function pgLifts(lifts, from) {
  return Object.entries(lifts || {})
    .filter(([id, L]) => isLift(id) && (L.h || []).length)
    .map(([id, L]) => {
      const all = (L.h || []).slice().sort((a, b) => (a[0] < b[0] ? -1 : 1)),
        sp = pgSpan(
          all.map(h => ({ d: h[0], v: pgE1(h) })),
          from,
        );
      // records in the period: a session whose estimate beat every one before it
      let best = 0;
      const prs = [];
      for (const h of all) {
        const e = pgE1(h);
        if (best && e > best * 1.001 && h[0] > from) prs.push({ d: h[0], e, w: h[1], r: h[2] });
        best = Math.max(best, e);
      }
      return sp ? { id, n: exn(id), sp, prs } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.sp.b.v - a.sp.b.v);
}

/* nights of sleep, resting heart rate and HRV across the period: from the daily lines where there are any,
   and from the weekly summaries for the weeks the daily lines no longer reach */
function pgNights(D, X, from) {
  const tk = today(),
    start = from > addDays(tk, -730) ? from : addDays(tk, -365),
    weeks = [];
  for (let w = weekStart(start); w <= tk; w = addDays(w, 7)) weeks.push(w);
  const sum = Object.fromEntries(X.weeks.map(w => [w.week, w.data || {}]));
  const per = f =>
    weeks.map(w => {
      const got = Array.from({ length: 7 }, (_, i) => (D.hist[addDays(w, i)] || {})[f]).filter(v => v > 0);
      return got.length ? got.reduce((a, b) => a + b, 0) / got.length : sum[w] && sum[w][f] > 0 ? sum[w][f] : null;
    });
  const sl = per('sl'),
    rh = per('rh'),
    hv = per('hv'),
    // start at the first week with anything in it, so a line does not begin halfway across
    i0 = Math.max(
      0,
      weeks.findIndex((w, i) => sl[i] != null || rh[i] != null || hv[i] != null),
    );
  return { weeks: weeks.slice(i0), sl: sl.slice(i0), rh: rh.slice(i0), hv: hv.slice(i0) };
}
const pgMean = xs => {
  const g = xs.filter(v => v != null);
  return g.length ? g.reduce((a, b) => a + b, 0) / g.length : null;
};

/* the headline strip: what changed over the period, one tile each */
function pgStrip(c, D, X, from) {
  const tile = (id, label, big, sub, sk) =>
    `<div class="stat pg-t" id="${id}"><span>${label}</span><div class="num">${big}</div>${sub ? `<small class="muted">${sub}</small>` : ''}${sk || ''}</div>`;
  const off = (id, label) => tile(id, label, '<small>Not shared</small>', '');
  const out = [];
  if (!D.shares('weight')) out.push(off('pgTW', 'Weight'), off('pgTM', 'Measurements'));
  else {
    const tr = pgTrend(D.me ? P.wts : D.wts),
      sp = pgSpan(
        tr.map(x => ({ d: x.d, v: x.t })),
        from,
      );
    // the person's own Body view has the weight card right below, so the strip leaves weight to it
    if (sp && !D.me)
      out.push(
        tile(
          'pgTW',
          'Weight, trend',
          r1(sp.b.v) + '<small> kg</small>',
          sp.d != null ? pgSign(sp.d) + ' kg ' + pgPerLabel(c) : 'One weigh-in in the period',
          spark(sp.pts.map(x => x.v)),
        ),
      );
    const waist = pgMeasKeys(X.meas).find(k => /waist/i.test(k)),
      ws = waist && pgSpan(pgMeasSeries(X.meas, waist), from);
    if (ws)
      out.push(
        tile(
          'pgTWaist',
          'Waist',
          ws.b.v + '<small> cm</small>',
          ws.d != null ? pgSign(ws.d) + ' cm ' + pgPerLabel(c) : 'Measured once in the period',
          spark(ws.pts.map(x => x.v)),
        ),
      );
    let tot = 0,
      n = 0;
    for (const k of pgMeasKeys(X.meas).filter(k => k !== PG_FAT)) {
      const s = pgSpan(pgMeasSeries(X.meas, k), from);
      if (s && s.d != null) {
        tot += s.d;
        n++;
      }
    }
    // a tile is drawn only with a figure behind it (P16): until two sets of measurements make a change, none
    if (n)
      out.push(
        tile(
          'pgTM',
          'All measurements',
          pgSign(Math.round(tot * 10) / 10) + '<small> cm</small>',
          'Across ' + n + ' site' + (n === 1 ? '' : 's') + ', ' + pgPerLabel(c),
        ),
      );
  }
  // strength and sleep have sections of their own on the person's Progress page (Training, Activity and sleep)
  if (D.me);
  else if (!D.shares('training')) out.push(off('pgTL', 'Strength'));
  else {
    const top = pgLifts(X.lifts, from)[0];
    if (top)
      out.push(
        tile(
          'pgTL',
          esc(top.n) + ', best',
          r0(top.sp.b.v) + '<small> kg</small>',
          (top.sp.d != null ? pgSign(top.sp.d, 0) + ' kg, ' : '') + 'Estimate',
          spark(top.sp.pts.map(x => x.v)),
        ),
      );
  }
  if (c.kind === 'manual' || D.me) out.push('');
  else if (!D.shares('recovery')) out.push(off('pgTS', 'Sleep'));
  else {
    const nt = pgNights(D, X, from),
      half = Math.max(1, Math.floor(nt.sl.length / 2)),
      now = pgMean(nt.sl.slice(-half)),
      was = pgMean(nt.sl.slice(0, nt.sl.length - half)),
      avg = pgMean(nt.sl);
    if (avg != null)
      out.push(
        tile(
          'pgTS',
          'Sleep a night',
          sleepTxt(avg),
          now != null && was != null && Math.abs(now - was) >= 0.1
            ? (now > was ? 'Up ' : 'Down ') + Math.round(Math.abs(now - was) * 60) + ' min, late against early'
            : pgPerLabel(c).replace(/^over /, 'Average over '),
          spark(nt.sl),
        ),
      );
  }
  const got = out.filter(Boolean);
  return got.length ? `<div class="stat4 pg-strip n${got.length}" id="pgStrip">${got.join('')}</div>` : '';
}

/* the weight trend over the period, against the goal */
function pgWeight(c, D, X, from) {
  if (!D.shares('weight'))
    return `<section class="card stack" id="cvWeight"><h2>Weight</h2><p class="small muted">Weight is not shared with you.</p></section>`;
  const tr = pgTrend(D.wts).filter(x => x.d >= from),
    add = D.own ? `<button class="btn sm ghost" data-act="coWeigh">${ic('plus')} Weigh-in</button>` : '';
  if (tr.length < 2)
    return `<section class="card stack" id="cvWeight"><div class="between"><h2>Weight</h2>${add}</div><p class="small muted">${tr.length ? 'One weigh-in in this period: ' + tr[0].kg + ' kg.' : 'No weigh-ins in this period.'}</p></section>`;
  const goal = X.goalKg && Math.abs(X.goalKg - tr[tr.length - 1].t) < 15 ? X.goalKg : null,
    d = r1(tr[tr.length - 1].t - tr[0].t),
    left = goal ? r1(tr[tr.length - 1].t - goal) : null,
    spans = cyWtSpans(c, tr); // period days and the days before, where the client shares their cycle
  const ex = rmExpectFn(c, D),
    exp = tr.map(x => ex(x.d)),
    hasExp = exp.filter(v => v != null).length > 1;
  return `<section class="card stack" id="cvWeight"><div class="between"><h2>Weight</h2>${add || `<span class="muted small">${pgSign(d)} kg, trend</span>`}</div>
    ${wt7Html(D.wts, false)}
    ${chBox(
      chLine(
        tr.map(x => x.t),
        {
          tone: 'ember',
          guide: goal,
          guideLabel: goal ? 'Goal ' + goal + ' kg' : '',
          labels: [shortDate(tr[0].d), shortDate(tr[tr.length - 1].d)],
          spans,
          alt: hasExp ? exp : null,
          say: 'Weight trend ' + pgPerLabel(c) + (hasExp ? ', with the weight their roadmap expects' : ''),
        },
      ),
    )}
    <p class="small muted">${tr.length} weigh-ins. The line is the trend, which smooths out the day-to-day swing of water and food.${goal && left ? ' ' + Math.abs(left) + ' kg from the goal of ' + goal + ' kg.' : ''}${hasExp ? ' The dashed line is what their roadmap expects, the plan rather than a promise.' : ''}</p>${cyWtNote(c, spans)}</section>`;
}

/* every measurement as its own line: start, now and the change */
function pgMeasures(c, D, X, from) {
  if (!D.shares('weight'))
    return `<section class="card stack" id="pgMeas"><h2>Measurements</h2><p class="small muted">Measurements come with weight, which ${esc(D.first)} does not share with you.</p></section>`;
  const keys = pgMeasKeys(X.meas),
    log = D.me ? `<button class="btn sm ghost" data-act="pgBody">${ic('plus')} Log body stats</button>` : '';
  if (!keys.length)
    return `<section class="card stack" id="pgMeas"><div class="between"><h2>Measurements</h2>${log}</div><p class="small muted">${D.me ? 'Waist, hips, chest, thigh and arm, and body fat if you know it. Every two to four weeks is plenty; the tape shows change the scale can miss.' : `No measurements yet. ${D.own ? '' : esc(D.first) + ' can add them under Progress, or you can ask for them below.'}`}</p></section>`;
  const rows = keys
    .map(k => {
      const sp = pgSpan(pgMeasSeries(X.meas, k), from);
      if (!sp) return '';
      const u = pgUnit(k);
      return `<div class="pg-m"><div class="between small"><b>${esc(k)}</b><span class="tn">${sp.d != null ? `${sp.a.v}${u} to <b>${sp.b.v}${u}</b> <span class="muted">${pgSign(sp.d)}${u}</span>` : `<b>${sp.b.v}${u}</b> <span class="muted">${niceDate(sp.b.d)}</span>`}</span></div>${
        sp.pts.length > 1
          ? chBox(
              chLine(
                sp.pts.map(x => x.v),
                { h: 56, dots: true, tone: k === PG_FAT ? 'gold' : 'ice', say: k + ' ' + pgPerLabel(c) },
              ),
            )
          : ''
      }</div>`;
    })
    .filter(Boolean);
  return `<section class="card stack" id="pgMeas"><div class="between"><h2>Measurements</h2>${log || (X.sample ? '<span class="pill">Sample</span>' : '')}</div>
    ${rows.length ? `<div class="pg-ms">${rows.join('')}</div>` : `<p class="small muted">None taken in this period.</p>`}
    ${D.live ? '' : measTable(X.meas)}
    <p class="tiny muted">${D.me ? 'Your own, in centimetres. Body fat is the figure you enter, from a scale or a test; Ember does not work it out.' : 'In centimetres, as ' + esc(D.first) + ' measured them. Body fat is their own figure, from a scale or a test.'}</p></section>`;
}

/* photos: a timeline by date, and two dates side by side with the weight and waist from each */
function pgPhotos(c, D, X, from) {
  const ps = X.photos || [],
    note = D.me
      ? hasCoach()
        ? 'Your photos stay private unless you share one with your coach.'
        : 'Your photos are private to you.'
      : c.kind === 'sample'
        ? 'Sample clients have no photos.'
        : c.kind === 'live'
          ? esc(D.first) + ' chooses which photos to share with you.'
          : 'Photos you add for ' + esc(D.first) + ' stay in your account.';
  const add = D.me
    ? `<button class="btn sm ghost" data-act="phAdd">${ic('camera')} Add a photo</button>`
    : c.kind === 'manual'
      ? `<button class="btn sm ghost" data-act="phAdd" data-cid="${c.id}">${ic('camera')} Add</button>`
      : '';
  if (!ps.length)
    return `<section class="card stack" id="pgPhotos"><div class="between"><h2>Photos</h2>${add}</div><p class="small muted">No photos here yet.</p><p class="tiny muted">${ic('lock')} ${note}</p></section>`;
  const dates = [...new Set(ps.map(p => p.d))].sort(),
    inPer = dates.filter(d => d >= from),
    a = dates.includes(PG.a) ? PG.a : (inPer.length > 1 ? inPer : dates)[0],
    b = dates.includes(PG.b) ? PG.b : dates[dates.length - 1],
    cid = D.me ? '' : c.id,
    trend = pgTrend(D.wts),
    near = (list, d) => {
      let best = null;
      for (const x of list)
        if (
          Math.abs(pdate(x.d) - pdate(d)) <= 4 * 864e5 &&
          (!best || Math.abs(pdate(x.d) - pdate(d)) < Math.abs(pdate(best.d) - pdate(d)))
        )
          best = x;
      return best;
    },
    waist = pgMeasKeys(X.meas).find(k => /waist/i.test(k)),
    figs = d => {
      const w = D.shares('weight') && near(trend, d),
        m =
          waist &&
          D.shares('weight') &&
          near(
            pgMeasSeries(X.meas, waist).filter(x => x.v != null),
            d,
          );
      return (
        [w ? w.kg + ' kg' : '', m ? 'waist ' + m.v + ' cm' : ''].filter(Boolean).join(', ') || 'No figures that week'
      );
    },
    sel = (id, on, val) =>
      `<select class="inp" id="${id}" data-on="${on}" aria-label="${on === 'pgPhA' ? 'Before' : 'After'}">${dates.map(d => `<option value="${d}" ${d === val ? 'selected' : ''}>${niceDate(d)}</option>`).join('')}</select>`,
    poses = Object.keys(POSES).filter(
      k => ps.some(p => p.d === a && p.pose === k) || ps.some(p => p.d === b && p.pose === k),
    ),
    pick = (d, pose) => ps.find(p => p.d === d && p.pose === pose) || (pose ? null : ps.find(p => p.d === d)),
    cell = (d, pose) => {
      const p = pick(d, pose);
      return p
        ? `<button class="pht" data-act="phView" data-id="${p.id}" data-cid="${cid}"><img alt="${POSES[p.pose] || 'Photo'}, ${niceDate(p.d)}" loading="lazy" src="${photoUrl(p)}"></button>`
        : `<div class="pht pg-none"><span class="tiny muted">No ${(POSES[pose] || 'photo').toLowerCase()} that day</span></div>`;
    },
    rows = (poses.length ? poses : ['']).map(
      pose =>
        `${pose ? `<div class="tiny muted pg-pose">${POSES[pose]}</div>` : ''}<div class="pg-cmp">${cell(a, pose)}${cell(b, pose)}</div>`,
    ),
    days = Math.round((pdate(b) - pdate(a)) / 864e5);
  return `<section class="card stack" id="pgPhotos"><div class="between"><h2>Photos side by side</h2>${add}</div>
    ${
      dates.length > 1
        ? `<div class="pg-cmp pg-sel"><label class="f">Before${sel('pgPhA', 'pgPhA', a)}</label><label class="f">After${sel('pgPhB', 'pgPhB', b)}</label></div>
    <div class="pg-cmp pg-figs small"><span>${esc(figs(a))}</span><span>${esc(figs(b))}</span></div>
    ${rows.join('')}
    <p class="small muted">${days} day${days === 1 ? '' : 's'} apart.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-act="phCompare" data-id="${(pick(b, '') || {}).id || ''}" data-cid="${cid}" data-way="slide">${ic('swap')} Slide between two</button><button class="btn sm ghost" data-act="phCompare" data-id="${(pick(b, '') || {}).id || ''}" data-cid="${cid}" data-way="over" id="pgOverlay">${ic('copy')} Overlay</button></div>`
        : `<p class="small muted">One day of photos so far, ${niceDate(dates[0])}. A second set makes a comparison.</p>`
    }
    <div class="grp">Every photo, newest first</div>
    <div class="pg-tl">${dates
      .slice()
      .reverse()
      .map(
        d =>
          `<div class="pg-tld"><div class="between small"><b>${niceDate(d)}</b><span class="muted">${esc(figs(d))}</span></div><div class="phg">${ps
            .filter(p => p.d === d)
            .map(p => photoTile(p, cid))
            .join('')}</div></div>`,
      )
      .join('')}</div>
    <p class="tiny muted">${ic('lock')} ${note}</p></section>`;
}
I.pgPhA = el => {
  PG.a = el.value;
  pgRedraw();
};
I.pgPhB = el => {
  PG.b = el.value;
  pgRedraw();
};

/* strength: each main lift's estimated best over the period, records set in it, and weekly volume */
function pgStrength(c, D, X, from) {
  if (!D.shares('training'))
    return `<section class="card stack" id="pgStr"><h2>Strength</h2><p class="small muted">${esc(D.first)} does not share training with you.</p></section>`;
  const ls = pgLifts(X.lifts, from).slice(0, 4),
    prs = pgLifts(X.lifts, from)
      .flatMap(l => l.prs.map(p => ({ ...p, n: l.n })))
      .sort((a, b) => (a.d < b.d ? 1 : -1)),
    tk = today(),
    nW = Math.min(16, Math.max(4, Math.ceil((pdate(tk) - pdate(from > '2000' ? from : addDays(tk, -111))) / 6048e5))),
    w0 = weekStart(tk),
    weeks = Array.from({ length: nW }, (_, i) => addDays(w0, -7 * (nW - 1 - i))),
    vol = weeks.map(w => D.sess.filter(s => s.d >= w && s.d <= addDays(w, 6)).reduce((a, s) => a + (s.vol || 0), 0));
  if (!ls.length && !vol.some(Boolean))
    return `<section class="card stack" id="pgStr"><h2>Strength</h2><p class="small muted">No lifts logged yet. The best set of each main lift shows here once ${D.me ? 'you train' : esc(D.first) + ' trains'} in Ember.</p></section>`;
  return `<section class="card stack" id="pgStr"><div class="between"><h2>Strength</h2>${srcBadge('AI')}</div>
    ${ls
      .map(
        l =>
          `<div class="pg-m"><div class="between small"><b>${esc(l.n)}</b><span class="tn">${l.sp.d != null ? `${r0(l.sp.a.v)} to <b>${r0(l.sp.b.v)} kg</b> <span class="${l.sp.d > 0 ? 'pg-up' : 'muted'}">${pgSign(l.sp.d, 0)} kg</span>` : `<b>${r0(l.sp.b.v)} kg</b>`}</span></div>${
            l.sp.pts.length > 1
              ? chBox(
                  chLine(
                    l.sp.pts.map(x => x.v),
                    { h: 56, dots: true, tone: 'good', say: l.n + ', estimated best ' + pgPerLabel(c) },
                  ),
                )
              : ''
          }</div>`,
      )
      .join('')}
    ${
      prs.length
        ? `<div><b class="small">Records in the period</b>${prs
            .slice(0, 5)
            .map(
              p =>
                `<div class="between small pg-pr"><span>${esc(p.n)}, ${p.w} kg for ${p.r}</span><span class="muted">${niceDate(p.d)}</span></div>`,
            )
            .join('')}</div>`
        : ''
    }
    ${
      vol.some(Boolean)
        ? `<div><b class="small">Weight lifted each week</b>${chBox(
            chBars(
              vol.map((v, i) => ({ v, tip: 'Week of ' + wkDate(weeks[i]) + ': ' + fmt(v) + ' kg' })),
              { h: 80, labels: [wkDate(weeks[0]), wkDate(weeks[weeks.length - 1])], say: 'Weight lifted each week' },
            ),
          )}</div>`
        : ''
    }
    <p class="tiny muted">A one-rep best is worked out from the heaviest set of each session, not tested.${X.sample ? ' This lift history is a sample, invented for a sample client.' : ''}</p></section>`;
}

/* sleep and recovery over the period, beside the body figures: the summary, with Wellness for the detail */
function pgSleep(c, D, X, from) {
  if (c.kind === 'manual') return '';
  if (!D.shares('recovery'))
    return `<section class="card stack" id="pgSleep"><h2>Sleep and recovery</h2><p class="small muted">${esc(D.first)} does not share Recovery with you.</p></section>`;
  const nt = pgNights(D, X, from),
    labels = [wkDate(nt.weeks[0]), wkDate(nt.weeks[nt.weeks.length - 1])],
    row = (f, label, show, tone) => {
      const s = nt[f],
        got = s.filter(v => v != null);
      if (got.length < 2) return '';
      const half = Math.max(1, Math.floor(s.length / 2)),
        now = pgMean(s.slice(-half)),
        was = pgMean(s.slice(0, s.length - half));
      return `<div class="pg-m"><div class="between small"><span>${label}</span><span class="tn"><b>${show(pgMean(s))}</b> <span class="muted">average${was != null && now != null ? ', ' + show(was) + ' early to ' + show(now) + ' late' : ''}</span></span></div>${chBox(chLine(s, { h: 56, tone, labels, say: label + ' each week ' + pgPerLabel(c) }))}</div>`;
    },
    body = [
      row('sl', 'Sleep a night', v => sleepTxt(v), 'ice'),
      row('rh', 'Resting heart rate', v => r0(v) + ' bpm', 'ember'),
      row('hv', 'Heart rate variability', v => r0(v) + ' ms', 'good'),
    ].join('');
  if (!body)
    return `<section class="card stack" id="pgSleep"><h2>Sleep and recovery</h2><p class="small muted">Nothing recorded in this period. Sleep and heart rate arrive from ${D.me ? 'your' : esc(D.first) + "'s"} watch or phone once one is connected.</p></section>`;
  return `<section class="card stack" id="pgSleep"><div class="between"><h2>Sleep and recovery</h2>${D.me ? '' : `<button class="link" data-act="ccTab" data-t="well">Wellness</button>`}</div>${body}<p class="tiny muted">Week by week. Read the direction rather than the exact figure, since devices differ. General guidance, not a diagnosis.</p></section>`;
}

/* ---------- asking for an update: the coach's side ---------- */
const PG_ASK = [
  ['meas', 'Measurements'],
  ['photo', 'Photos'],
  ['weigh', 'A weigh-in'],
];
/* what has come in since the coach asked, from the shared copy */
function pgAskState(c, X) {
  const a = (CO.clients[c.id] || {}).upd;
  if (!a) return null;
  const wts = (c.view && c.view.profile && c.view.profile.wts) || [],
    got = {
      meas: X.meas.some(m => m.d >= a.d),
      photo: (X.photos || []).some(p => p.d >= a.d),
      weigh: wts.some(w => w.d >= a.d),
    };
  return { a, got, done: a.what.every(k => got[k]) };
}
function pgAskCard(c, D, X) {
  if (c.kind !== 'live' || !c.link || D.me) return '';
  const s = pgAskState(c, X);
  return `<section class="card stack" id="pgAsk"><div class="between"><h2>Ask for an update</h2><button class="link" data-act="pgAsk">${s && !s.done ? 'Ask again' : 'Ask'}</button></div>${
    s
      ? `<p class="small">You asked ${inDate(s.a.d)} for ${esc(cgList(s.a.what.map(k => (PG_ASK.find(x => x[0] === k) || [k, k])[1].toLowerCase())))}.</p><div class="row" style="gap:6px;flex-wrap:wrap">${s.a.what.map(k => `<span class="pill ${s.got[k] ? 'good' : ''}">${(PG_ASK.find(x => x[0] === k) || [k, k])[1]}: ${s.got[k] ? 'in' : 'waiting'}</span>`).join('')}</div>`
      : `<p class="small muted">Ask ${esc(D.first)} for measurements, photos or a weigh-in. They see it as a request in their app and can put it aside; photos still reach you only if they choose to share them.</p>`
  }</section>`;
}
let PGA = null;
A.pgAsk = () => {
  const c = getClient(CC);
  if (!c) return;
  PGA = { what: ['meas', 'photo'] };
  openSheet(
    `${sh('Ask ' + c.name.split(' ')[0] + ' for an update')}<div class="sheet-b"><div class="row" style="gap:8px;flex-wrap:wrap" id="pgAskW">${PG_ASK.map(([k, l]) => `<button type="button" class="chip-b" data-act="pgAskW" data-k="${k}" aria-pressed="${PGA.what.includes(k)}">${l}</button>`).join('')}</div>
    <label class="f">A line from you (optional)<input class="inp" id="pgAskWhy" maxlength="120" placeholder="Four weeks in: let's see how far you've come"></label>
    <p class="tiny muted">It shows on their Overview and in their Coach space as a request. Nothing is changed in their diary, and photos stay theirs to share or not.</p></div><div class="sheet-f"><button class="btn ember" data-act="pgAskSend">Send the request</button></div>`,
  );
};
A.pgAskW = ({ k }, el) => {
  PGA.what = PGA.what.includes(k) ? PGA.what.filter(x => x !== k) : PGA.what.concat(k);
  el.setAttribute('aria-pressed', String(PGA.what.includes(k)));
};
A.pgAskSend = async () => {
  const c = getClient(CC);
  if (!c || !PGA) return;
  if (!PGA.what.length) return toast('Choose at least one thing to ask for.');
  const what = PG_ASK.map(x => x[0]).filter(k => PGA.what.includes(k)),
    val = { what, why: ($('#pgAskWhy').value || '').trim().slice(0, 120), d: today() };
  if (!(await pushAssign(c.uid, 'upd', val))) return;
  recOf(c.id).upd = { what, d: today() };
  saveCO();
  closeSheet();
  renderClient();
  toast('Sent. It is in their app now.', 'good');
};

/* ---------- the client: a request from the coach, and one sheet for every body stat ---------- */
function pgUpdCard() {
  const u = coached() && P.co && P.co.upd;
  if (!u || !u.what || P.updSeen === u.v) return '';
  // the photos are read from the account only when something needs them: until they are in, a photo is not
  // asked for again (after a reload a request already answered with a shared photo used to come back)
  const loaded = !!PHO.list;
  if (!loaded && u.what.includes('photo') && !PHO.busy) loadPhotos(); // which draws the screen again
  const since = (PHO.list || []).filter(p => p.d >= u.d),
    got = {
      meas: (P.meas || []).some(m => m.d >= u.d),
      photo: loaded ? since.some(p => p.sh) : true,
      weigh: P.wts.some(w => w.d >= u.d),
    },
    left = u.what.filter(k => got[k] === false);
  if (!left.length) return '';
  const words = cgList(left.map(k => (PG_ASK.find(x => x[0] === k) || [k, k])[1].toLowerCase())),
    // a photo taken since the coach asked and kept private: say so, and offer to share it or leave it there
    kept = left.length === 1 && left[0] === 'photo' && since.length > 0;
  return `<section class="card stack" style="border-color:var(--ember)" id="pgUpd"><div><div class="tiny muted">From your coach, ${esc(CG.coach.coach_name)}</div><h2>An update: ${esc(words)}</h2></div>${u.why ? `<p class="small">"${esc(u.why)}"</p>` : ''}<p class="small muted">${
    kept
      ? `Your photo is saved and private. ${esc(CG.coach.coach_name)} sees it only if you open it and share it.`
      : (left.includes('photo') ? 'Photos reach your coach only if you share them, one at a time. ' : '') +
        'Do it when it suits you.'
  }</p><div class="two">${
    kept
      ? `<button class="btn sm ember" data-act="photos" id="pgUpdPh">Open my photos</button>`
      : left.some(k => k !== 'photo')
        ? `<button class="btn sm ember" data-act="pgBody">Log body stats</button>`
        : `<button class="btn sm ember" data-act="phAdd">${ic('camera')} Add a photo</button>`
  }<button class="btn sm ghost" data-act="pgUpdLater">${kept ? 'Keep it private' : 'Not now'}</button></div></section>`;
}
A.pgUpdLater = () => {
  P.updSeen = P.co.upd.v;
  saveProfile();
  render();
};
/* weight, the measurements and body fat in one sheet */
const PG_SITES = ['Waist', 'Hips', 'Chest', 'Thigh', 'Arm'];
A.pgBody = () => {
  const last = (P.meas || []).slice(-1)[0],
    lw = P.wts.length ? P.wts[P.wts.length - 1].kg : '',
    ph = k => (last && last.v[k] ? last.v[k] : '');
  openSheet(
    `${sh('Body stats')}<div class="sheet-b"><p class="small muted">Today's. Fill in what you have; leave the rest.${coached() && CG.coach.share.weight ? ' Your coach sees these because you share weight with them.' : ''}</p>
    <div class="grid2"><label class="f">Weight in kg<input class="inp" id="pgKg" inputmode="decimal" placeholder="${lw}"></label><label class="f">Body fat %<input class="inp" id="pgFat" inputmode="decimal" placeholder="${ph(PG_FAT)}"></label></div>
    <div class="grp">Measurements in centimetres</div>
    <div class="grid2">${PG_SITES.map(m => `<label class="f">${m}<input class="inp" id="pgM${m}" inputmode="decimal" placeholder="${ph(m)}"></label>`).join('')}</div>
    <p class="tiny muted">Measure at the same point each time, first thing in the morning. Body fat is your own figure, from a scale or a test.</p></div><div class="sheet-f"><button class="btn ember" data-act="pgBodySave">Save</button></div>`,
    true,
  );
};
/* today's weight and measurements into the person's own record (the body sheet, and the weekly check-in's last step) */
function bodyPut(kg, vals) {
  measAdd(vals);
  if (kg) {
    const had = P.wts.some(w => w.d === today());
    P.wts = P.wts
      .filter(w => w.d !== today())
      .concat([{ d: today(), kg }])
      .sort((a, b) => (a.d < b.d ? -1 : 1))
      .slice(-1500);
    P.kg = kg;
    if (!had) P.st.weigh++;
  }
}
A.pgBodySave = async () => {
  const kg = r1(num($('#pgKg').value)),
    fat = r1(num($('#pgFat').value)),
    vals = Object.fromEntries(PG_SITES.map(m => [m, r1(num($('#pgM' + m).value))]));
  if (kg && (kg < 25 || kg > 400)) return toast('Enter a weight in kilograms.');
  if (fat && (fat < 2 || fat > 70)) return toast('Body fat is a percentage between 2 and 70.');
  if (fat) vals[PG_FAT] = fat;
  if (!kg && !Object.values(vals).some(x => x > 0)) return toast('Enter at least one figure.');
  bodyPut(kg, vals);
  saveProfile();
  lastPub = 0;
  publishStatus();
  closeSheet();
  if (kg) commitDay(await loadDay(today()));
  render();
  toast('Saved.', 'good');
};

/* ---------- the section, for a coach and for the person themselves ---------- */
function cvProgressAll(c, D) {
  const X = pgData(c, D),
    per = pgPeriod(c, D),
    from = pgFrom(c);
  return `${X.sample ? `<div class="banner wide" id="pgSample">${ic('users')}<span><b>Sample figures.</b> ${esc(D.first)} is a sample client, so the measurements and lift history here are invented, to show what you will see when a client shares weight and training with you.</span></div>` : ''}
    <div class="wide pg-top">${per}</div>
    ${pgStrip(c, D, X, from)}
    ${pgAskCard(c, D, X)}
    ${pgWeight(c, D, X, from)}${cgPhysique(c)}${pgMeasures(c, D, X, from)}${pgPhotos(c, D, X, from)}${pgStrength(c, D, X, from)}${pgSleep(c, D, X, from)}
    ${cvReportCard(c)}${rmCoachCard(c)}`;
}
/* the person's own Body view under Progress: the same parts, with their own weight chart and goal above */
function viewBody() {
  const c = meClient(),
    D = cvData(c),
    X = pgData(c, D),
    from = pgFrom(c);
  // weight is said once: the 7-day average, low and high sit inside the weight card (viewWeight), not in a card
  // of their own; strength and sleep are in Training and in Activity and sleep
  return `${pgPeriod(c, D)}${pgStrip(c, D, X, from)}${viewWeight(PG.p === '4' ? 28 : PG.p === '12' ? 84 : 0)}${pgMeasures(c, D, X, from)}${pgPhotos(c, D, X, from)}`;
}
