/* ================= a client's cycle, as their coach sees it =================
   Round 2 of cycle tracking (owner's approval, 4 December 2026, of "Cycle tracking: the plan":
   https://claude.ai/artifact/541gvWVSpHE7TMgAA4HMA1). The person's own side is 08wl-cycle.js; the rules are cycle.js.

   A coach sees a client's cycle only where the client chose to share it, at the level they chose: where they
   are in their cycle and their period days (1), or those with the flow and symptoms they log (2). It arrives
   in the copy the client's own app sends (c.cy, cut by cycleForCoach on their device), never from a table.

   The rules that hold here:
   - Where nothing is shared, nothing is drawn: no empty card, no "not shared". A coach cannot tell someone
     who does not track their cycle from someone who does not share it, and the screens must not let them.
   - A note is never shared, and the reason Ember makes no estimate (irregular, contraception, no periods) is
     not either: the coach is told only that there is no estimate.
   - Every prediction is marked Estimate, there is no fertile window and no ovulation day, and what is said
     about the scale or training is general guidance, never a diagnosis.
   - Nothing here goes to Ember AI, the bell, a rule (automation), a widget or the usage counts.
   - A sample client's cycle is invented on the device and marked Sample. */

/* which sample clients come with a sample cycle, and at which level, so both can be seen; the rest share none */
const SAMPLE_CY = { 'Aoife Brennan': 2, 'Niamh Kilroy': 1, 'Sinead Fahy': 2 };
const CY_COACH_PART = {
  period: 'Period',
  after: 'After a period',
  mid: 'Mid-cycle',
  before: 'Before a period',
  due: 'Period expected',
};
let cyCoKey = '',
  cyCoGot = null;
/* what this client shares of their cycle: { lv, rec, sample } or null. Everything a coach's screen reads about
   a cycle comes through here, so a sample and a real client are drawn by the same code */
function cyOf(c) {
  if (!c || !guided()) return null;
  if (c.kind === 'live') return c.paused || !c.cy ? null : cycleFromCoach(c.cy);
  if (c.kind !== 'sample' || !SAMPLE_CY[c.name]) return null;
  const key = c.id + '|' + c.name + '|' + today();
  if (cyCoKey !== key) {
    let seed = 7;
    for (const ch of String(c.id) + c.name) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
    const got = cycleFromCoach(sampleCycle(seed, today(), SAMPLE_CY[c.name]));
    cyCoGot = got ? { ...got, sample: true } : null;
    cyCoKey = key;
  }
  return cyCoGot;
}
const cySamplePill = got => (got.sample ? ' <span class="pill">Sample</span>' : '');
/* "Period, day 2", "Day 22 · Before a period": a day in a coach's words, '' when there is nothing to say */
function cyCoWords(got, date) {
  const t = today(),
    d = dayInfo(got.rec, date, t);
  if (date > t) return expectedDays(got.rec, t).has(date) ? 'Period expected' : '';
  if (d.p) return 'Period, day ' + d.pd;
  if (!d.cd) return '';
  return d.part ? 'Day ' + d.cd + ' · ' + CY_COACH_PART[d.part] : 'Cycle day ' + d.cd;
}
const cyCoEst = (got, date) => date > today() || dayInfo(got.rec, date, today()).est;
/* when the next period is expected, in a coach's words */
function cyCoNext(got) {
  const np = nextPeriod(got.rec, today());
  if (!np) return '';
  const span = np.from !== np.to ? cyDate(np.from) + ' to ' + cyDate(np.to) : 'around ' + cyDate(np.on);
  return np.late > 0 ? `A period was expected ${span} and none is logged yet.` : `Next period expected ${span}.`;
}

/* ---------- the top of a client's page: where they are, as a pill beside their goal and tags ----------
   On a computer only: a phone's header is kept short, so there the same words open the Overview (cyOvLine). */
const cyNowWords = got => {
  const t = today(),
    w = cyCoWords(got, t);
  return `${esc(w || 'No period logged lately')}${w && cyCoEst(got, t) ? ' · Estimate' : ''}${got.sample ? ' · Sample' : ''}`;
};
// eslint-disable-next-line no-unused-vars -- drawn by chHead (08vq-clienthub.js)
function cyPill(c) {
  const got = cyOf(c);
  return got && coDesk()
    ? `<button class="pill cy-pill" id="cyAbout" data-act="ccTab" data-t="well" title="Open Wellness, where their cycle is">${cyNowWords(got)}</button>`
    : '';
}
// eslint-disable-next-line no-unused-vars -- drawn by ovPage (08vi-overview.js)
function cyOvLine(c) {
  const got = cyOf(c);
  return got && !coDesk()
    ? `<button class="cy-line wide" id="cyAbout" data-act="ccTab" data-t="well" aria-label="Their cycle, in Wellness"><i></i><span>${cyNowWords(got)}</span>${ic('chev-r')}</button>`
    : '';
}

/* ---------- Wellness: the cycle in a card of its own ---------- */
// eslint-disable-next-line no-unused-vars -- drawn with the Wellness section (08q-clientpage.js)
function cvCycle(c, D) {
  const got = cyOf(c);
  if (!got) return '';
  const t = today(),
    first = esc(D.first),
    rec = got.rec,
    info = dayInfo(rec, t, t),
    w = cyCoWords(got, t),
    st = cycleStats(rec),
    est = rec.kind === 'reg',
    list = cycleList(rec, t).slice(0, 6),
    next = cyCoNext(got),
    longest = Math.max(st.hi, ...list.map(x => x.len || 0), 28),
    sym = got.lv === 2 ? symptomCounts(rec, addDays(t, -90)) : [],
    part = info.part && CY_PARTS[info.part];
  return `<section class="card stack wide" id="cvCycle"><div class="between wl-h"><h2>Cycle</h2><span class="muted small">${got.sample ? '<span class="pill">Sample</span>' : 'Shared by ' + first}</span></div>
    ${got.sample ? `<p class="small muted" id="cySample">A sample cycle, invented on this device to show what you see when a client chooses to share theirs. It is nobody's real cycle.</p>` : ''}
    <div><div class="cy-big${info.p ? ' p' : ''}">${esc(w || 'No period logged lately')}</div>${part && part[1] ? `<div class="tiny muted">${part[1]}${info.est ? ' · Estimate' : ''}</div>` : ''}</div>
    ${next ? `<p class="small" id="cvCyNext">${esc(next)} <span class="pill">Estimate</span></p>` : ''}
    ${est ? '' : `<p class="small muted" id="cvCyNoEst">Ember makes no estimate for ${first}'s cycle, so only the days they log are shown.</p>`}
    ${
      list.length
        ? `${est && st.n >= 1 ? `<p class="small muted">Usually ${st.typ} days${st.hi - st.lo >= 2 ? ', from ' + st.lo + ' to ' + st.hi : ''}. Periods last about ${cyDays(st.plen)}.</p>` : ''}<div class="cy-rows">${list
            .map(x => {
              const len = x.len || (x.now ? Math.min(cyDiff(x.s, t) + 1, 60) : 0);
              return `<div class="cy-row"><span class="tn">${cyDate(x.s, 1)}</span><span class="cy-bar"><i style="width:${Math.min(100, ((len || x.plen) / longest) * 100).toFixed(1)}%"><u style="width:${Math.min(100, (x.plen / (len || x.plen)) * 100).toFixed(1)}%"></u></i></span><span class="tn muted">${x.now ? 'Day ' + (cyDiff(x.s, t) + 1 > 60 ? '60+' : cyDiff(x.s, t) + 1) : x.len ? cyDays(x.len) : 'Gap'}</span></div>`;
            })
            .join(
              '',
            )}</div><p class="tiny muted">Each bar is one cycle, from the first day of a period to the day before the next. The darker part is the period.</p>`
        : `<p class="small muted">No period in the last six months or so.</p>`
    }
    ${
      got.lv === 2
        ? `<div id="cvCySym"><div class="small" style="font-weight:600;margin-bottom:6px">What they noticed, last 90 days</div>${
            sym.length
              ? `<div class="cy-rows">${sym.map(([, l, n]) => `<div class="cy-row"><span>${l}</span><span class="cy-bar"><i class="plain" style="width:${Math.min(100, (n / sym[0][2]) * 100).toFixed(1)}%"></i></span><span class="tn muted">${cyDays(n)}</span></div>`).join('')}</div>`
              : `<p class="small muted">Nothing noted.</p>`
          }</div>`
        : ''
    }
    <p class="tiny muted" id="cvCyNote">${got.sample ? 'A real client chooses' : first + ' chose'} to share ${got.lv === 2 ? 'where they are in their cycle, their period days and the flow and symptoms they log' : 'where they are in their cycle and their period days, not their symptoms'}. Their notes are never shared, and they can stop sharing at any time. Estimates are worked out from the dates they log. This is general guidance, not a diagnosis, it is not for contraception or for planning a pregnancy, and none of it is sent to Ember AI.</p></section>`;
}

/* ---------- Calendar: the first day of each period, and of the next one expected ---------- */
// eslint-disable-next-line no-unused-vars -- part of a day on the coach's calendar (08vj-calendar.js)
function cyCalDay(c, k) {
  const got = cyOf(c);
  if (!got) return [];
  const t = today(),
    p = periods(got.rec, t).find(x => x.s === k);
  if (p)
    return [
      {
        kind: 'cyc',
        done: 1,
        icon: 'drop',
        label: 'Period started',
        sub: (p.open ? 'Still going' : cyDays(cyDiff(p.s, p.e) + 1)) + (got.sample ? '. Sample' : ''),
      },
    ];
  if (k > t && expectedDays(got.rec, t).has(k) && !expectedDays(got.rec, t).has(addDays(k, -1)))
    return [{ kind: 'cyc', icon: 'drop', label: 'Period expected', sub: 'Estimate' + (got.sample ? '. Sample' : '') }];
  return [];
}

/* ---------- Progress: period days and the days before, shaded under the weight trend ---------- */
/* the stretches of a run of weigh-ins that fall on period days or the days before one: [first, last, kind] by
   position in the run, because that chart is spaced by weigh-in and not by date */
// eslint-disable-next-line no-unused-vars -- read by pgWeight (08vp-progress.js)
function cyWtSpans(c, tr) {
  const got = cyOf(c);
  if (!got || tr.length < 2) return [];
  const t = today(),
    out = [];
  for (const b of shadeBands(got.rec, tr[0].d, t, t)) {
    const ix = tr.map((x, i) => (x.d >= b.a && x.d <= b.b ? i : -1)).filter(i => i >= 0);
    if (ix.length) out.push([ix[0], ix[ix.length - 1], b.k]);
  }
  return out;
}
// eslint-disable-next-line no-unused-vars -- read by pgWeight (08vp-progress.js)
const cyWtNote = (c, spans) =>
  spans.length
    ? `<p class="tiny muted" id="cyWtNote"><span class="cy-key period"></span>Weigh-ins on period days <span class="cy-key pre"></span>and in the days before one, when the scale often reads higher from water. That is general guidance, not a reading of ${esc(c.name.split(' ')[0])}.${cyOf(c).sample ? ' Sample.' : ''}</p>`
    : '';

/* ---------- a check-in in review: where in their cycle it was sent ---------- */
// eslint-disable-next-line no-unused-vars -- drawn by rvOpen (08s-review.js)
function cyCkLine(c, k) {
  const got = cyOf(c);
  if (!got || !k || !k.created_at) return '';
  const d = dkey(new Date(k.created_at)),
    w = cyCoWords(got, d);
  return w
    ? `<p class="small muted" id="cyCk">Sent on: ${esc(w)}${cyCoEst(got, d) ? ' <span class="pill">Estimate</span>' : ''}${cySamplePill(got)}</p>`
    : '';
}

/* ---------- beside the stall estimate: a word when the scale may be reading high ---------- */
// eslint-disable-next-line no-unused-vars -- drawn after the stall card (08q-clientpage.js)
function cyStallNote(c) {
  const got = cyOf(c);
  if (!got) return '';
  const t = today(),
    b = shadeBands(got.rec, addDays(t, -7), t, t).find(x => x.b >= addDays(t, -2));
  return b
    ? `<p class="tiny muted wide" id="cyStall">${esc(c.name.split(' ')[0])} ${b.k === 'period' ? 'is on, or just past, a period' : 'is in the days before a period'}${b.est ? ' (Estimate)' : ''}, when the scale often reads higher from water. Worth weighing this week's figure against that. General guidance, not a diagnosis.</p>`
    : '';
}
