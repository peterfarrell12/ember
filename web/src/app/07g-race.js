/* Training for a hybrid race: runs with a station after each. Three things, all with an account only:
     splits     a piece done for time where every run and station gets its own time (rcSplitCard and the rest)
     weights    a row marked "race weight" takes its weight from the race and division of whoever trains (rcWeigh)
     race day   the person's race, counted down on Fitness and on their calendar (raceCard, raceEd)
   The rules, and where every distance and weight was read, are in race.js. Nothing here names or suggests a tie
   with any organiser. A person's own race is P.race and one from their coach is P.co.race (part 'race' of
   coach_assign); their own wins. The race and the splits reach a coach where Training is shared; nothing goes to
   Ember AI. The coach's screens are in 08vw-racedesk.js. */

/* ---------- whose race it is ---------- */
/* the coach's race for them, unless they put that one away */
const raceFromCoach = () => {
  const r = coached() && P.co && cleanRace(P.co.race);
  return r && P.raceX !== r.at ? r : null;
};
const myRace = () => cleanRace(P.race) || raceFromCoach();
/* the race the session under way is for: a client trained in person has their own */
const wkRace = () => (WK && WK.client ? raceOfClient(getClient(WK.client)) : myRace());

/* ---------- race weight on a row of the session ---------- */
function rcWeigh(x) {
  const w = raceKg(wkRace(), x.ex);
  x.t.rw = 1;
  if (!w) return;
  x.sets.forEach(s => (s.w = w.kg));
  x.tip = '';
}
/* the chip on an exercise with race weight: the weight, or the way to say which race */
function rcWeightChip(it) {
  const w = raceKg(wkRace(), it.ex);
  if (w) return `<span class="ft-chip rx-chip">Race weight ${esc(w.words)}</span>`;
  if (WK.client || !raceStation(it.ex)) return '';
  return `<button class="ft-chip tap rx-chip" data-act="raceEd">Set your race for the weight</button>`;
}
/* a race chosen while a session is open: rows with race weight and nothing done take it */
function rcReweigh() {
  if (!WK || WK.client) return;
  for (const x of WK.items) if (x.t.rw && !x.sets.some(s => s.done)) rcWeigh(x);
  saveDraft();
  renderPlayer();
}

/* ---------- splits: a time for every run and station ---------- */
const rcStations = i => fitGroupEnd(i) - i + 1;
const rcLeg = i => {
  const it = WK.items[i];
  return legAt((it.lg || []).length, rcStations(i), it.t.rounds || 1);
};
const rcAllLegs = i => rcLeg(i).over;
/* the row that carries the clock of the group a row is in, or -1 */
function rcHeadOf(i) {
  let k = i;
  while (k >= 0 && WK.items[k] && WK.items[k].t.min && !WK.items[k].t.head) k--;
  return k >= 0 && WK.items[k] && WK.items[k].t.head && fitGroupEnd(k) >= i ? k : -1;
}
/* whether splits have started in the group this row is in */
function rcCounting(i) {
  const h = rcHeadOf(i);
  return h >= 0 && !!WK.items[h].t.sp && (WK.items[h].lg || []).length > 0;
}
const rcInSplits = it => {
  const h = rcHeadOf(WK.items.indexOf(it));
  return h >= 0 && !!WK.items[h].t.sp;
};
/* in a race a run is a run, not a "Run interval" */
const rcName = id => (id === 'run' ? 'Run' : exn(id));
/* "Run 800 m", "Sled push 50 m" */
const rcAsk = it => rcName(it.ex) + (it.t.reps ? ' ' + repsWords(it.t.reps) : '');
/* seconds into the leg under way */
function rcLegGone(i, c) {
  const lg = WK.items[i].lg || [];
  return Math.max(0, c.total - c.left - (lg[lg.length - 1] || 0));
}
const rcResult = it =>
  cleanFt(it.ft)
    ? 'Finished in ' + raceTime(it.ft)
    : (it.lg || []).length
      ? it.lg.length + ' of ' + legAt(0, rcStations(WK.items.indexOf(it)), it.t.rounds || 1).of + ' done'
      : '';
function rcSplitSay(i, c) {
  const it = WK.items[i],
    l = rcLeg(i);
  if (c.over)
    return (it.cap ? 'Time cap reached, ' + (it.lg || []).length + ' of ' + l.of + ' done' : rcResult(it)) || 'Time';
  if (c.on || c.paused)
    return (
      (c.paused ? 'Paused. ' : '') +
      ((it.lg || []).length + 1) +
      ' of ' +
      l.of +
      ((it.t.rounds || 1) > 1 ? ', round ' + l.round + ' of ' + it.t.rounds : '')
    );
  return 'Start the clock, then tap once as you finish each run and station. Each one gets its own time.';
}
function rcSplitCard(i) {
  const head = WK.items[i],
    c = fitClockAt(i),
    l = rcLeg(i),
    n = rcStations(i),
    lg = head.lg || [],
    times = legTimes(lg),
    live = c.on && !c.lead,
    begun = c.on || c.paused || lg.length > 0,
    cur = WK.items[i + l.at],
    after = lg.length + 1 < l.of ? WK.items[i + ((lg.length + 1) % n)] : null,
    race = wkRace(),
    aim = cur && cur.ex === 'run' && race ? aimFor(cur.t.reps, race.pc) : 0,
    face = c.lead ? c.face : raceTime(head.ft || (c.over ? c.total : c.total - c.left)),
    row = (it, k) => {
      const mine = times.filter((_, x) => x % n === k),
        now = begun && !c.over && l.at === k,
        s = it.sets[0],
        rw = it.t.rw && raceKg(race, it.ex),
        g = exg(it.ex),
        weighed =
          raceStation(it.ex) ||
          s.w !== '' ||
          (g !== 'cond' && g !== 'mobility' && repsOf(it.t.reps).u === 'reps' && EXS[it.ex]?.log !== 'br');
      return `<div class="rx-r ${now ? 'now' : ''} ${mine.length ? 'ok' : ''}" data-ex="${i + k}"><span class="rx-n tn">${k + 1}</span><span class="rx-w"><button class="wkn" data-act="exInfo" data-id="${esc(it.ex)}">${esc(rcName(it.ex))}</button><small>${esc([repsWords(it.t.reps), it.t.cue || it.t.note].filter(Boolean).join(' · '))}${rw ? ` <b class="rx-rw">Race weight ${esc(rw.words)}</b>` : ''}</small></span>${
        weighed
          ? `<label class="rx-kg"><input class="inp tn" inputmode="decimal" placeholder="–" value="${s.w}" data-on="wk" data-i="${i + k}" data-j="0" data-f="w" aria-label="Weight in kg for ${esc(exn(it.ex))}"><i>kg</i></label>`
          : ''
      }${
        begun
          ? `<span class="rx-t tn">${mine.length ? mine.map(raceTime).join('<br>') : now ? 'Now' : ''}</span>`
          : `<button class="icon-btn ft-sm" data-act="wkMenu" data-i="${i + k}" aria-label="Options for ${esc(exn(it.ex))}">${ic('more', 'fill')}</button>`
      }</div>`;
    },
    needRace = !race && !WK.client && WK.items.slice(i, i + n).some(x => x.t.rw && !x.sets[0].w),
    btn = (act, cls, label) => `<button class="btn ${cls}" data-act="${act}" data-i="${i}">${label}</button>`,
    undo = lg.length ? btn('wkLegBack', 'ghost sm', 'Undo last') : '',
    small = c.on
      ? btn('wkClockPause', 'ghost sm', 'Pause') + undo
      : c.paused
        ? btn('wkClockReset', 'ghost sm', 'Reset') + undo
        : c.over
          ? btn('wkClockGo', 'ghost sm', 'Start again') + undo
          : '';
  return `<section class="card ft-clock rx-clock k-fortime ${c.on ? 'run' : ''} ${c.over ? 'over' : ''}" id="ftClock${i}" data-clock="${i}">
    <div class="between ft-ch"><button class="ft-chip type" data-act="stHelp" data-k="fortime" aria-label="For time: what it means">${esc(clockWords('fortime', head.t.min, head.t.rounds || 0))}<i class="ft-i" aria-hidden="true">i</i></button><span class="tiny muted">Splits</span></div>
    <div class="ft-face"><b class="ft-time tn ${c.lead > 0 ? 'lead' : ''} ${face.length > 5 ? 'long' : ''}" id="ftTime${i}" aria-live="off">${face}</b><p class="ft-now" id="ftNow${i}">${esc(fitClockSay(i, c))}</p></div>
    <i class="ft-bar rx-bar"><u style="width:${(lg.length / l.of) * 100}%"></u></i>
    ${
      live || c.paused
        ? `<div class="rx-now"><div><b>${esc(rcAsk(cur))}</b><small>${aim ? `Aim ${raceTime(aim)}. ` : ''}${after ? 'Next: ' + esc(rcAsk(after)) : 'The last one'}</small></div><span class="tn" id="ftLeg${i}">${raceTime(rcLegGone(i, c))}</span></div>`
        : ''
    }
    <div class="rx-go">${
      c.on || c.over
        ? ''
        : `<button class="btn ember rx-tap" data-act="wkClockGo" data-i="${i}">${ic('play', 'fill')} ${c.paused ? 'Resume' : 'Start'}</button>`
    }${small ? `<div class="rx-sm">${small}</div>` : ''}</div>
    ${needRace ? `<button class="nv-r rx-need" data-act="raceEd"><span class="ic-w">${ic('flag')}</span><span class="grow"><b>Set your race for the weights</b><small>Pick the race and division and each station fills in.</small></span>${ic('chev-r')}</button>` : ''}
    <div class="rx-rows">${WK.items
      .slice(i, i + n)
      .map(row)
      .join('')}</div>
    ${begun ? '' : `<button class="link small rx-no" data-act="rcPlain" data-i="${i}">Do it without splits</button>`}</section>`;
}
/* while the clock runs the foot of the sheet is one thing: the tap for the run or station in hand, always within
   reach, with Finish session out of its way until the clock is paused or done */
function raceFoot() {
  const foot = $('#wkBody') && $('#wkBody').parentElement.querySelector('.sheet-f');
  if (!foot) return;
  const t = WK && WK.timer,
    i = t && t.clock !== undefined && WK.items[t.clock] && WK.items[t.clock].t.sp ? t.clock : -1,
    c = i >= 0 ? fitClockAt(i) : null,
    on = !!c && c.on && !c.over;
  foot.classList.toggle('rx-live', on);
  let b = $('#rcTap');
  if (!on) return b && b.remove();
  if (!b) {
    foot.insertAdjacentHTML('beforeend', '<button class="btn ember rx-tap" id="rcTap" data-act="wkLeg"></button>');
    b = $('#rcTap');
  }
  const l = rcLeg(i),
    lead = c.lead > 0,
    say = lead ? 'Get ready' : l.last ? 'Finish' : rcName(WK.items[i + l.at].ex) + ' done';
  b.dataset.i = i;
  b.toggleAttribute('disabled', lead);
  if (b.textContent.trim() !== say) b.innerHTML = (lead ? '' : ic('check') + ' ') + esc(say);
}
/* each second: the whole time past the hour, and the time in this run or station */
function rcSplitTick(i, c) {
  raceFoot();
  const leg = $('#ftLeg' + i),
    time = $('#ftTime' + i);
  if (c.lead) return;
  if (leg) leg.textContent = raceTime(Math.floor(rcLegGone(i, c)));
  if (time) {
    time.textContent = raceTime(Math.floor(c.total - c.left));
    time.classList.toggle('long', time.textContent.length > 5);
  }
}
/* a run or station finished */
A.wkLeg = ({ i }) => {
  const it = WK && WK.items[+i],
    t = WK && WK.timer;
  if (!it || !t || t.clock !== +i || !it.t.sp) return;
  const n = timerNow(t, Date.now()),
    lg = it.lg || (it.lg = []),
    was = lg[lg.length - 1] || 0;
  if (n.lead > 0 || rcAllLegs(+i) || n.gone - was < 1) return; // a double tap is one tap
  const k = lg.length,
    of = rcStations(+i),
    row = WK.items[+i + (k % of)],
    rounds = it.t.rounds || 1;
  lg.push(Math.max(was + 1, Math.round(n.gone)));
  if (Math.floor(k / of) + 1 === rounds) {
    const s = row.sets[0];
    s.done = 1;
    if (s.r === '' || s.r == null) s.r = repsOf(row.t.reps).hi || '';
  }
  if (rounds > 1) it.rd = Math.floor(lg.length / of) || undefined;
  WK.at = +i;
  initAudio();
  if (rcAllLegs(+i)) return A.wkClockDone({ i });
  beep(700, 90);
  buzz();
  saveDraft();
  renderPlayer();
};
/* the last tap taken back; after the finish the clock runs on from where it was */
A.wkLegBack = ({ i }) => {
  const it = WK && WK.items[+i];
  if (!it || !it.lg || !it.lg.length) return;
  const of = rcStations(+i),
    k = it.lg.length - 1,
    end = it.ft ? it.lg[k] : 0;
  it.lg.pop();
  WK.items[+i + (k % of)].sets[0].done = 0;
  if (it.t.rounds > 1) it.rd = Math.floor(it.lg.length / of) || undefined;
  if (end) {
    // finished by mistake: the clock picks up as if it had never stopped
    const total = it.t.min * 60,
      gone = end + (Date.now() - (it.doneAt || Date.now())) / 1000;
    if (gone < total) {
      WK.timer = clockTimer('fortime', +i, total, total - gone, Date.now());
      for (const f of ['ft', 'ran', 'cap', 'doneAt']) delete it[f];
    } else {
      delete it.ft;
      it.cap = 1;
    }
  }
  saveDraft();
  renderPlayer();
  wkClock();
  wgWorkout();
};
/* splits about to be cleared: they can be put back */
let RCK = null;
function rcKeep(it) {
  const i = WK.items.indexOf(it),
    keep = {};
  for (const k of ['lg', 'ft', 'cap', 'rd', 'ran', 'left', 'doneAt']) if (it[k] !== undefined) keep[k] = clone(it[k]);
  const group = WK.items.slice(i, fitGroupEnd(i) + 1);
  RCK = { it, keep, done: group.map(x => x.sets[0].done) };
  group.forEach(x => (x.sets[0].done = 0));
  toast('Splits cleared.', '', { label: 'Undo', act: 'rcPutBack' });
}
A.rcPutBack = () => {
  const i = RCK && WK ? WK.items.indexOf(RCK.it) : -1;
  if (i < 0) return;
  if (WK.timer && WK.timer.clock === i) WK.timer = null;
  for (const k of ['lg', 'ft', 'cap', 'rd', 'ran', 'left', 'doneAt']) delete RCK.it[k];
  Object.assign(RCK.it, RCK.keep);
  RCK.done.forEach((d, k) => WK.items[i + k] && (WK.items[i + k].sets[0].done = d));
  RCK = null;
  saveDraft();
  renderPlayer();
  wkClock();
};
/* this once, as an ordinary piece for time: a tick a station and one time */
A.rcPlain = ({ i }) => {
  const it = WK && WK.items[+i];
  if (!it) return;
  delete it.t.sp;
  saveDraft();
  renderPlayer();
};

/* what goes on the finished session: one line for each block with splits */
function rcSplitsOut() {
  return WK.items.flatMap((it, i) => {
    if (!it.t.head || !it.t.sp || !(it.lg || []).length) return [];
    const group = WK.items.slice(i, fitGroupEnd(i) + 1),
      spl = cleanSpl({
        ex: group.map(x => x.ex),
        q: group.map(x => x.t.reps),
        w: group.map(x => num(x.sets[0].w)),
        s: legTimes(it.lg),
        of: legAt(0, group.length, it.t.rounds || 1).of,
        ft: it.ft,
      });
    return spl ? [spl] : [];
  });
}

/* ---------- splits, read back ---------- */
/* the sessions a session sits among: the person's own, or those of the client it was trained with */
const rcMates = s => (TR.sess.some(x => x.id === s.id) ? TR.sess : (CC && CO.clients[CC] && CO.clients[CC].sess) || []);
/* one set of splits as a table: every run and station with its time, a run's pace, and the change since last time */
function rcSplitsOne(spl, hist, sample) {
  const t = splitTable(spl);
  if (!t) return '';
  const prev = t.whole && hist[0] ? splitTable(hist[0].spl) : null,
    top = Math.max(1, ...t.rows.map(r => r.s)),
    both = t.runs > 0 && t.stations > 0,
    fig = (v, l) => `<div><b class="tn">${v}</b><span>${l}</span></div>`,
    says = splitSays(spl, hist[0] && hist[0].spl, rcName);
  return `<section class="rx-spl"><div class="between"><h4>Splits</h4>${sample ? '<span class="pill">Sample</span>' : ''}</div>
    <div class="rx-figs">${fig(raceTime(t.total), t.whole ? 'Total' : t.rows.length + ' of ' + t.of + ' done')}${both ? fig(raceTime(t.runs), 'Running') + fig(raceTime(t.stations), 'Stations') : ''}</div>
    ${says.length ? `<ul class="rx-says">${says.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <div class="rx-tab" role="table" aria-label="Every split">${t.rows
      .map((r, k) => {
        const was = prev && prev.rows[k] ? prev.rows[k].s : 0,
          d = was ? r.s - was : 0;
        return `<div class="rx-tr ${r.run ? 'run' : ''}" role="row"><span class="rx-w" role="cell"><b>${esc(legName(t, k, rcName))}</b><small class="tn">${esc([repsWords(r.q), kgOf(r.ex, r.w), r.pace ? raceTime(r.pace) + ' /km' : ''].filter(Boolean).join(' · '))}</small></span><i aria-hidden="true"><u style="width:${(r.s / top) * 100}%"></u></i><span class="rx-t tn" role="cell"><b>${raceTime(r.s)}</b>${was ? `<small class="${d < 0 ? 'up' : ''}">${d ? (d < 0 ? '−' : '+') + raceTime(Math.abs(d)) : 'same'}</small>` : ''}</span></div>`;
      })
      .join(
        '',
      )}</div>${prev ? `<p class="tiny muted">The small figure is the change since ${esc(inDate(hist[0].d))}.</p>` : ''}</section>`;
}
function rcSplitsHtml(s, sessions, sample) {
  if (!Array.isArray(s.spl)) return '';
  return s.spl
    .map(x =>
      rcSplitsOne(
        x,
        splitHistory(sessions, x, s.id).filter(h => h.d <= s.d),
        sample,
      ),
    )
    .join('');
}
/* on the finish card: runs and stations apart, and what stands out */
function rcFinish(spl, sess, id) {
  const t = splitTable(spl),
    h = splitHistory(sess, spl, id)[0],
    says = splitSays(spl, h && h.spl, exn);
  if (!t || t.rows.length < 2) return '';
  return `<div class="rx-fin" id="rcFin">${t.runs && t.stations ? `<div class="rx-figs"><div><b class="tn">${raceTime(t.runs)}</b><span>Running</span></div><div><b class="tn">${raceTime(t.stations)}</b><span>Stations</span></div></div>` : ''}${says.length ? `<ul class="rx-says">${says.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>`;
}
/* the rows of a session with splits, to do it again: the same stations, rounds and weights */
function rcAgain(s) {
  const race = myRace(),
    out = s.spl.flatMap(x => {
      const c = cleanSpl(x);
      if (!c) return [];
      const n = c.ex.length;
      return c.ex.map((ex, k) => {
        const w = raceKg(race, ex);
        return {
          ex,
          reps: c.q[k],
          rest: 0,
          sets: k ? 1 : Math.max(1, Math.round(c.of / n)),
          ...(k < n - 1 ? { ss: 1 } : {}),
          ...(k ? {} : { st: 'fortime', sp: 1, min: cleanMin(Math.max(30, Math.ceil((c.ft || 5400) / 40))) }),
          ...(w && w.kg === c.w[k] ? { rw: 1 } : c.w[k] ? { kg0: c.w[k] } : {}),
        };
      });
    });
  return out;
}

/* ---------- the race itself: set, changed, removed ---------- */
let RCE = null;
/* who 'c' is a client's race, set by their coach (08vw-racedesk.js); otherwise it is the person's own */
A.raceEd = ({ who } = {}) => {
  const c = who === 'c' ? getClient(CC) : null,
    r = c ? raceOfClient(c) : myRace();
  if (who === 'c' && !c) return;
  // a race gone by leaves its format and division for the next one
  const past = r && r.d < today();
  RCE = {
    who: c ? 'c' : '',
    had: !!r,
    f: r ? r.f : '',
    div: r ? r.div : '',
    d: r && !past ? r.d : '',
    n: r && !past ? r.n : '',
    goal: r ? r.goal : 0,
    pc: r && !past ? r.pc : 0,
    more: 0,
  };
  openSheet(
    `${sh(c ? 'Race for ' + c.name.split(' ')[0] : r && !past ? 'Your race' : 'Set your race')}<div class="sheet-b" id="raceEd"></div><div class="sheet-f">${r && !past ? `<button class="btn ghost" style="width:auto" data-act="raceDel" aria-label="Remove this race">${ic('trash')}</button>` : ''}<button class="btn ember" data-act="raceSave" id="raceGo">Save</button></div>`,
  );
  raceEdDraw();
};
/* a race's stations with their distances and weights */
function raceTableHtml(r) {
  return `<div class="rx-wt" role="table" aria-label="Stations and weights">${raceTable(r)
    .map(
      (x, k) =>
        `<div role="row"><span class="tn muted" role="cell">${k + 1}</span><span class="grow" role="cell"><b>${esc(exn(x.ex))}</b>${x.how ? `<small>${esc(x.how)}</small>` : ''}</span><span class="tn rx-wq" role="cell">${esc(repsWords(x.q))}${x.kg ? `<b>${esc(x.kg)}</b>` : ''}</span></div>`,
    )
    .join('')}</div>`;
}
function raceEdDraw() {
  const b = $('#raceEd'),
    e = RCE;
  if (!b || !e) return;
  const keep = b.scrollTop,
    pick = (act, list, v, lab) =>
      `<div class="chips" role="group" aria-label="${lab}">${list.map(x => `<button class="chip-b" data-act="${act}" data-k="${x.k}" aria-pressed="${v === x.k}">${esc(x.n)}</button>`).join('')}</div>`;
  b.innerHTML = `<div class="grp">Which race</div>${`<div class="rx-fm">${RACE_FORMATS.map(f => `<button class="rx-f" data-act="raceF" data-k="${f.k}" aria-pressed="${e.f === f.k}"><b>${esc(f.n)}</b><small>${esc('Eight stations, ' + (f.run * 8) / 1000 + ' km of running')}</small></button>`).join('')}</div>`}
    ${e.f ? `<div class="grp">Division</div>${pick('raceDiv', raceDivs(e.f), e.div, 'Division')}<p class="tiny muted">Same-sex doubles use the singles weights.</p>` : ''}
    <div class="grid2"><label class="f">Race day<input class="inp" type="date" id="raceD" value="${esc(e.d)}" min="${today()}" data-on="raceIn" data-f="d"></label><label class="f">Goal time, optional<input class="inp" id="raceG" inputmode="numeric" placeholder="1:20:00" value="${e.goal ? raceTime(e.goal) : ''}" data-on="raceIn" data-f="goal" autocomplete="off"></label></div>
    <label class="f">Name, optional<input class="inp" id="raceN" maxlength="60" placeholder="Dublin, spring" value="${esc(e.n)}" data-on="raceIn" data-f="n" autocomplete="off"></label>
    ${e.f && e.div ? `<div class="grp">Your stations</div>${raceTableHtml(e)}<p class="tiny muted">${esc(raceSource(e.f))}</p>`.replace('Your stations', e.who ? 'Their stations' : 'Your stations') : ''}`;
  b.scrollTop = keep;
}
A.raceF = ({ k }) => {
  if (!RCE) return;
  RCE.f = k;
  if (!raceDivs(k).some(d => d.k === RCE.div)) RCE.div = '';
  raceEdDraw();
};
A.raceDiv = ({ k }) => {
  if (!RCE) return;
  RCE.div = k;
  raceEdDraw();
};
I.raceIn = el => {
  if (!RCE) return;
  const f = el.dataset.f;
  if (f === 'goal') {
    RCE.goalBad = el.value.trim() && !parseRaceTime(el.value) ? 1 : 0;
    RCE.goal = parseRaceTime(el.value);
  } else RCE[f] = el.value;
};
A.raceSave = async () => {
  const e = RCE;
  if (!e) return;
  if (!e.f) return toast('Pick the race first.');
  if (!e.div) return toast('Pick a division, so the weights are right.');
  if (!e.d) return toast('Pick the day of the race.');
  if (e.d < today()) return toast('That day has gone. Pick the day of the next race.');
  if (e.goalBad) return toast('Write the goal as hours, minutes and seconds, like 1:20:00.');
  const r = cleanRace({ ...e, at: Date.now() });
  if (!r) return toast('That date does not look right.');
  if (e.who) {
    if (!(await raceToClient(r))) return;
  } else {
    P.race = r;
    saveProfile();
  }
  RCE = null;
  closeSheet();
  if (e.who) return;
  rcReweigh();
  render();
  toast(raceIn(r.d, today()).words + '.', 'good');
};
A.raceDel = async () => {
  if (!RCE) return;
  if (RCE.who) {
    if (!(await raceToClient(null))) return;
  } else {
    const was = { race: P.race, x: P.raceX },
      co = P.co && cleanRace(P.co.race);
    delete P.race;
    if (co) P.raceX = co.at; // the coach's is put away with it
    saveProfile();
    RCB = was;
    toast('Race removed.', '', { label: 'Undo', act: 'raceBack' });
  }
  const own = !RCE.who;
  RCE = null;
  closeSheet();
  if (own) render();
};
let RCB = null;
A.raceBack = () => {
  if (!RCB) return;
  RCB.race ? (P.race = RCB.race) : delete P.race;
  RCB.x ? (P.raceX = RCB.x) : delete P.raceX;
  RCB = null;
  saveProfile();
  render();
};
/* their coach's race in place of their own */
A.raceTake = () => {
  const r = raceFromCoach();
  if (!r) return;
  RCB = { race: P.race, x: P.raceX };
  delete P.race;
  saveProfile();
  render();
  toast('Now counting down to the race from ' + CG.coach.coach_name + '.', '', { label: 'Undo', act: 'raceBack' });
};
/* the finish time, once race day has come */
A.raceRes = () => {
  const r = myRace();
  if (!r) return;
  openSheet(
    `${sh('Your finish time')}<div class="sheet-b"><label class="f">Hours, minutes and seconds<input class="inp" id="raceT" inputmode="numeric" placeholder="1:20:00" value="${r.res ? raceTime(r.res) : ''}" autocomplete="off"></label></div><div class="sheet-f"><button class="btn ember" data-act="raceResOk">Save</button></div>`,
  );
};
A.raceResOk = () => {
  const s = parseRaceTime(/** @type {HTMLInputElement} */ ($('#raceT')).value),
    r = myRace();
  if (!r) return;
  if (!s) return toast('Write it as hours, minutes and seconds, like 1:20:00.');
  P.race = cleanRace({ ...r, res: s });
  saveProfile();
  closeSheet();
  render();
  toast('Saved: ' + raceTime(s) + (r.goal ? ', ' + toGoal(s, r.goal) : '') + '.', 'good');
};

/* ---------- the countdown, on Fitness ---------- */
/* the last day of the programme in use, or '' when it has no end */
function rcProgEnd() {
  const p = activeProg();
  if (!p || !P.prog || !p.days.length) return '';
  if (hasBlocks(p)) {
    const w = progBlocks(p).reduce((a, b) => (a === null || !b.weeks ? null : a + b.weeks), 0);
    return w && P.prog.started ? addDays(P.prog.started, w * 7 - 1) : '';
  }
  if (!p.weeks) return '';
  const left = p.weeks - Math.floor(P.prog.at / p.days.length);
  return left > 0 ? addDays(weekStart(today()), left * 7 - 1) : '';
}
const raceTitle = r => r.n || raceFormat(r.f).n;
/* the large figure and what it counts, or the word for the day */
function raceBig(r) {
  const x = raceIn(r.d, today());
  return x.state === 'past' || x.state === 'today'
    ? `<div class="rx-big word"><b>${x.state === 'today' ? 'Race day' : 'Race done'}</b><span>${x.state === 'today' ? 'Today' : esc(niceDate(r.d))}</span></div>`
    : `<div class="rx-big" role="img" aria-label="${esc(x.words)}"><b class="tn">${x.n}</b><span>${esc(x.unit)}</span></div>`;
}
/* whole races simulated, a bar each, the newest last */
function raceTrendHtml(list, goal, who = '') {
  if (list.length < 2) return '';
  const top = Math.max(...list.map(x => x.ft));
  return `<div class="rx-tr-l">${list
    .slice(-5)
    .map(
      x =>
        `<button data-act="raceSpl" data-id="${esc(x.id)}" data-who="${who}" aria-label="Simulation ${esc(wkDate(x.d))}, ${raceTime(x.ft)}: every split"><span class="tn">${esc(wkDate(x.d))}</span><i aria-hidden="true"><u style="width:${(x.runs / top) * 100}%"></u><s style="width:${(x.stations / top) * 100}%"></s></i><b class="tn">${raceTime(x.ft)}</b></button>`,
    )
    .join(
      '',
    )}<p class="tiny muted"><span class="rx-k run"></span>Running <span class="rx-k"></span>Stations${goal ? '. Goal ' + raceTime(goal) : ''}</p></div>`;
}
function raceCard() {
  const r = myRace();
  if (!r) return '';
  const x = raceIn(r.d, today()),
    f = raceFormat(r.f),
    sims = simTrend(TR.sess, r),
    last = sims[sims.length - 1],
    co = raceFromCoach(),
    past = x.state === 'past',
    done = past || x.state === 'today',
    prog = past ? '' : progToRace(rcProgEnd(), r.d),
    fig = (v, l, sub) => `<div><b class="tn">${v}</b><span>${l}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`,
    figs = [
      r.res ? fig(raceTime(r.res), 'Your time', toGoal(r.res, r.goal)) : '',
      r.goal ? fig(raceTime(r.goal), 'Goal') : '',
      last && !r.res ? fig(raceTime(last.ft), 'Last full simulation', toGoal(last.ft, r.goal) || inDate(last.d)) : '',
    ].join('');
  // a race a month gone with its time in has been said
  if (past && r.res && x.days < -30) return '';
  return `<section class="nv-card rx-card" id="raceCard"><div class="nv-hd"><h2>${esc(raceTitle(r))}</h2><button class="link" data-act="raceEd">${past ? 'Next race' : 'Change'}</button></div>
    <div class="rx-top">${raceBig(r)}<div class="rx-sub"><b>${esc(longDate(r.d))}</b><span>${esc(raceDiv(r.div).n)}</span>${r.n ? `<span>${esc(f.n)}</span>` : ''}${co && sameRace(co, r) ? `<span>From ${esc(CG.coach.coach_name)}</span>` : ''}</div></div>
    ${figs ? `<div class="rx-figs">${figs}</div>` : ''}
    ${prog ? `<p class="small muted rx-pg">${esc(prog)}</p>` : ''}
    ${done ? '' : racePaceLine(r) + raceProgLine(r, activeProg())}
    ${raceTrendHtml(sims, r.goal)}
    ${co && !sameRace(co, r) ? `<div class="rx-co"><span class="grow small"><b>${esc(CG.coach.coach_name)} set a different race</b><br>${esc(raceTitle(co) + ', ' + niceDate(co.d))}</span><button class="btn sm ghost" data-act="raceTake">Use it</button></div>` : ''}
    <div class="rx-bt">${done ? `<button class="btn sm ember" data-act="raceRes">${r.res ? 'Change your time' : 'Add your time'}</button>` : `<button class="btn sm ember" data-act="raceSim">Race simulation</button>`}<button class="btn sm ghost" data-act="raceKgs">Stations and weights</button></div></section>`;
}
/* the goal shared out between running and stations at a pace the person picks: sums, never an estimate */
function racePaceLine(r, who = '') {
  if (!r.goal) return '';
  const p = pacePlan(r, r.pc);
  return `<button class="nv-r rx-pace" data-act="racePace" data-who="${who}"><span class="grow">${
    p
      ? `<b>Runs at <span class="tn">${raceTime(r.pc)}</span> a kilometre</b><small>${p.ok ? `Leaves ${raceTime(p.each)} a station, on average` : 'Leaves no time for the stations'}</small>`
      : `<b>${who ? 'Plan a run pace' : 'Plan your run pace'}</b><small>See what it leaves for the stations</small>`
  }</span>${ic('chev-r')}</button>`;
}
let RCP = null;
A.racePace = ({ who } = {}) => {
  const c = who === 'c' ? getClient(CC) : null,
    r = c ? raceOfClient(c) : myRace();
  if (!r || !r.goal) return;
  const sims = simTrend(c ? raceSims(c, cvData(c), r) : TR.sess, r),
    last = sims[sims.length - 1],
    was = simPace(r, last);
  RCP = { who: c ? 'c' : '', r, last, was, pc: r.pc || (was ? Math.round(was / 5) * 5 : 330) };
  openSheet(
    `${sh('Run pace for ' + raceTime(r.goal))}<div class="sheet-b" id="racePc"></div><div class="sheet-f"><button class="btn ember" data-act="racePaceOk">Save</button></div>`,
  );
  racePaceDraw();
};
function racePaceDraw() {
  const b = $('#racePc'),
    e = RCP;
  if (!b || !e) return;
  const p = pacePlan(e.r, e.pc),
    f = raceFormat(e.r.f),
    row = (n, v, sub = '') =>
      `<div><span class="grow"><b>${n}</b>${sub ? `<small>${sub}</small>` : ''}</span><b class="tn">${v}</b></div>`;
  b.innerHTML = `<div class="rx-step"><button class="icon-btn" data-act="racePaceBy" data-n="-5" aria-label="5 seconds a kilometre faster">${ic('minus')}</button><div aria-live="polite"><b class="tn">${raceTime(e.pc)}</b><span>a kilometre</span></div><button class="icon-btn" data-act="racePaceBy" data-n="5" aria-label="5 seconds a kilometre slower">${ic('plus')}</button></div>
    ${
      p && p.ok
        ? `<div class="rx-wt">${row(`Each ${f.run === 1000 ? '1 km' : f.run + ' m'} run`, raceTime(p.run))}${row('All eight runs', raceTime(p.runs))}${row('Left for the stations', raceTime(p.left), 'With the time getting in and out of them')}${row('A station, on average', raceTime(p.each))}</div>`
        : '<p class="small">At this pace the runs alone take longer than the goal.</p>'
    }
    ${e.was ? `<p class="small muted">${e.who ? 'Their' : 'Your'} last full simulation: ${raceTime(e.was)} a kilometre, ${raceTime(Math.round(e.last.stations / 8))} a station.</p>` : ''}
    <p class="tiny muted">${e.who ? 'They see it as an aim on each run of a simulation.' : 'In a simulation each run shows this as your aim.'}</p>`;
}
A.racePaceBy = ({ n }) => {
  if (!RCP) return;
  RCP.pc = cleanPace(RCP.pc + +n) || RCP.pc;
  racePaceDraw();
};
A.racePaceOk = async () => {
  if (!RCP) return;
  const r = cleanRace({ ...RCP.r, pc: RCP.pc, ...(RCP.who ? { at: Date.now() } : {}) });
  if (RCP.who) {
    if (!(await raceToClient(r))) return;
  } else {
    P.race = r;
    saveProfile();
  }
  const own = !RCP.who;
  RCP = null;
  closeSheet();
  if (own) render();
};
/* a programme that ends on race day (raceplan.js), offered while there is time for one and none is under way */
const raceProgLine = (r, on, who = '') =>
  !planFits(r.d, today()) || (on && on.race === r.d)
    ? ''
    : `<button class="nv-r rx-pace" data-act="raceProg" data-who="${who}"><span class="grow"><b>A programme to race day</b><small>${planWeeks(r.d, today())} weeks, the last one ending on the day</small></span>${ic('chev-r')}</button>`;
let RPL = null;
A.raceProg = ({ who } = {}) => {
  const c = who === 'c' ? getClient(CC) : null,
    r = c ? raceOfClient(c) : myRace();
  if (!r || !planFits(r.d, today())) return;
  RPL = { cid: c ? c.id : '', r, days: 4, open: '' };
  openSheet(
    `${sh('A programme to race day')}<div class="sheet-b" id="racePl"></div><div class="sheet-f"><button class="btn ghost" data-act="raceProgEd">${c ? 'Open in the builder' : 'Change it first'}</button><button class="btn ember" data-act="raceProgGo">${c ? 'Assign to ' + esc(c.name.split(' ')[0]) : 'Start it'}</button></div>`,
  );
  raceProgDraw();
};
function raceProgDraw() {
  const b = $('#racePl'),
    e = RPL;
  if (!b || !e) return;
  const p = racePlanMake(e.r, today(), e.days),
    keep = b.scrollTop,
    on = e.cid ? null : activeProg();
  b.innerHTML = `<p class="small">${esc(raceTitle(e.r))}, ${esc(longDate(e.r.d))}. The weeks count back from the day.</p>
    <div class="grp">Sessions a week</div><div class="chips" role="group" aria-label="Sessions a week">${[3, 4].map(n => `<button class="chip-b" data-act="raceProgN" data-n="${n}" aria-pressed="${e.days === n}">${n}</button>`).join('')}</div>
    <div class="rx-pl">${planDates(p, today())
      .map((w, i) => {
        const k = String(i);
        return `<div><button class="nv-r" data-act="raceProgOpen" data-k="${k}" aria-expanded="${e.open === k}"><span class="grow"><b>${esc(w.n)}<span class="muted"> · ${w.weeks === 1 ? '1 week' : w.weeks + ' weeks'}</span></b><small>${esc(niceDate(w.from))} to ${esc(niceDate(w.to))}. ${esc(Object.values(PLAN_BLOCKS).find(x => x.n === w.n).about)}</small></span>${ic(e.open === k ? 'chev-d' : 'chev-r')}</button>${
          e.open === k
            ? p.blocks[i].days
                .map(
                  d =>
                    `<div class="rx-pd"><b>${esc(d.n)}</b><small>${esc(d.focus)}</small><span>${esc([...new Set(d.items.map(it => rcName(it.ex)))].join(', '))}</span></div>`,
                )
                .join('')
            : ''
        }</div>`;
      })
      .join('')}</div>
    ${on ? `<p class="small muted">It takes the place of ${esc(on.n)}, which stays in your programmes.</p>` : ''}
    <p class="tiny muted">General guidance, laid out by rules from the race. Stations use the race weight of ${e.cid ? 'their' : 'your'} division, and every part of it can be changed.</p>`;
  b.scrollTop = keep;
}
A.raceProgN = ({ n }) => {
  if (!RPL) return;
  RPL.days = +n;
  raceProgDraw();
};
A.raceProgOpen = ({ k }) => {
  if (!RPL) return;
  RPL.open = RPL.open === k ? '' : k;
  raceProgDraw();
};
/* kept among the person's programmes, or in the coach's Library, before it is started, given or changed */
function raceProgKeep() {
  const p = { id: newId(), ...racePlanMake(RPL.r, today(), RPL.days) };
  if (RPL.cid) p.tags = ['Hybrid race'];
  delete p.tag;
  saveProg(p);
  return p.id;
}
A.raceProgGo = async () => {
  if (!RPL) return;
  const { cid } = RPL,
    id = raceProgKeep();
  RPL = null;
  closeSheet();
  if (!cid) return A.progUse({ id });
  await assignItem(cid, 'prog', id);
  renderClient();
};
A.raceProgEd = () => {
  if (!RPL) return;
  const { cid } = RPL,
    id = raceProgKeep();
  RPL = null;
  closeSheet();
  if (!cid) return A.progEdit({ id });
  A.lbEdit({ id });
  if (LB.ed) LB.ed.cid = cid; // Done then offers it to them
};
/* with no race set: a line in the page's last card */
const raceRow = () =>
  myRace()
    ? ''
    : nvRow(
        'raceEd',
        'flag',
        'Training for a race?',
        'Count down to race day, with the stations and weights of your division',
      );
A.raceKgs = ({ who } = {}) => {
  const c = who === 'c' ? getClient(CC) : null,
    r = c ? raceOfClient(c) : myRace();
  if (!r) return A.raceEd({ who });
  openSheet(
    `${sh('Stations and weights')}<div class="sheet-b"><p class="small"><b>${esc(raceDiv(r.div).n)}</b>, ${esc(raceFormat(r.f).n)}. A run of ${raceFormat(r.f).run === 1000 ? '1 km' : raceFormat(r.f).run + ' m'} comes before each station.</p>${raceTableHtml(r)}<p class="tiny muted">${esc(raceSource(r.f))}</p></div>${c ? '' : '<div class="sheet-f"><button class="btn ghost" data-act="raceSim">Race simulation</button></div>'}`,
  );
};
/* a simulation, started now: the whole race or part of it, with a split at every run and station */
A.raceSim = () => {
  const r = myRace();
  if (!r) return A.raceEd();
  openSheet(
    `${sh('Race simulation')}<div class="sheet-b"><p class="small muted">Every run and station gets its own time. The weights are your division's, and you can change any of them before you start.</p><div class="rx-fm">${SIM_KINDS.map(
      k => {
        const rows = simRows(r.f, k.k),
          h = splitHistory(TR.sess, { ex: rows.map(x => x.ex), q: rows.map(x => x.reps), s: [1], of: rows.length })[0];
        return `<button class="rx-f" data-act="raceGo" data-k="${k.k}"><b>${esc(k.n)}</b><small>${esc(k.about)}${h ? ' Last time ' + raceTime(h.spl.ft) + ', ' + esc(inDate(h.d)) + '.' : ''}</small></button>`;
      },
    ).join(
      '',
    )}</div><p class="tiny muted">A full race is a hard day. Most people do one only now and then, with easy days either side.</p></div>`,
  );
};
A.raceGo = ({ k }) => {
  const r = myRace();
  if (!r) return;
  if (WK) {
    openPlayer();
    return toast('You have a session in progress. Finish or discard it first.');
  }
  startSession(simName(k), simRows(r.f, k), { kind: 'train' });
};
/* race day, on the person's calendar */
function racePlan(k) {
  const r = myRace();
  return r && r.d === k
    ? [
        {
          type: 'ev',
          id: 'race',
          k: 'raceday',
          t: r.n ? 'Race day: ' + r.n : 'Race day',
          tm: '',
          min: 0,
          sub: raceDiv(r.div).n + ', ' + raceFormat(r.f).short,
          done: !!r.res,
        },
      ]
    : [];
}
/* the race on the calendar opened: where it is set */
A.raceOpen = () => (myRace() && myRace().d < today() ? A.raceRes() : A.raceEd());
