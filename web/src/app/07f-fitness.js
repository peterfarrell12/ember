/* ================= Fitness: the day's movement, the block, and the workout =================
   Cillian's feedback of 8 December 2026 (piece P9 of "Cillian's first feedback: the plan",
   https://claude.ai/artifact/Mo1aiv6o4szHuJaBwMcu42; Peter approved the build the same day, and stressed that
   easy access to exercise videos is a major ask). With an account:

   - the page opens with today's steps and active minutes against the person's targets (their Daily targets,
     the same linked to-dos, so nothing new is stored), then the workout with the block and week they are on
     and the day the next block starts;
   - a programme in blocks moves on by date (progRoll): its days become the next block's on the day it starts;
   - the workout is drawn the way Cillian laid it out (fitPlayer): a video on every exercise, a letter, chips
     for only what the coach set, the coach's cue, the person's own notes, last time under the sets, reps left
     in reserve as a column when the programme asks for them, and the rest timer saying what is next;
   - a set type, and reps in reserve, are explained on a tap (A.stHelp), in words written by hand;
   - an AMRAP or an EMOM is a group with its own clock.

   A video plays in place, in a box that stays at the top of the workout while sets are ticked. A coach's
   uploaded video is opened as their other files are; a YouTube or Vimeo link is only asked for after the tap,
   through the players that set no cookies; nothing is loaded from another site before that, and no picture of
   a video is ever fetched. Where there is no video the tile opens Ember's own steps and diagram.

   Nothing here goes to Ember AI. What a coach is sent is what Training already shares, with the reps left in
   reserve the person logged beside each set. The device-only tests keep the prototype's player. */

/* ---------- blocks, by date ---------- */
/* the block of a programme the person is on today; when the next one starts, its days come to the front */
function progRoll(p) {
  if (!P.prog || !hasBlocks(p)) return;
  const at = blockAt(p, P.prog.started || today(), today());
  if ((p.bi || 0) !== at.i) {
    const b = progBlocks(p)[at.i];
    p.days = b.days;
    p.weeks = b.weeks;
    p.bi = at.i;
    Store.put('programs', p.id, p); // the programme was not changed, so its date stays
  }
  if ((P.prog.b || 0) !== at.i) {
    P.prog.b = at.i;
    P.prog.at = 0; // a new block starts on its first day
    saveProfile();
  }
}
/* where the person is in their programme, in words: "Block 2, week 3 of 6", and what follows */
function progNow(p) {
  if (!p || !P.prog) return null;
  if (hasBlocks(p)) {
    const at = blockAt(p, P.prog.started || today(), today());
    return { words: blockWords(at), next: at.next, done: at.done };
  }
  const wk = Math.floor(P.prog.at / p.days.length) + 1,
    done = !!p.weeks && wk > p.weeks;
  return { words: done ? 'Block complete' : 'Week ' + wk + (p.weeks ? ' of ' + p.weeks : ''), next: null, done };
}

/* ---------- today's movement against the person's targets ---------- */
function fitTargets(tk) {
  const d = S.days[tk];
  if (!d) return '';
  const hs = allHabits().filter(h => h.auto === 'steps' || h.auto === 'move'),
    by = k => hs.find(h => h.auto === k),
    facts = k => (by(k) ? hbFacts(d, by(k)) : dayFacts(d, P.hist[tk], {})),
    steps = facts('steps').st || 0,
    mins = facts('move').xm || 0,
    hist = P.hist[tk] || {};
  const cell = (k, icon, label, now, unit) => {
    const h = by(k),
      t = h ? Number(h.v) || 0 : 0,
      pc = t ? clamp((now / t) * 100, 0, 100) : 0;
    return `<button class="ft-c ${t && now >= t ? 'done' : ''}" data-act="${h ? 'hbLinkGo' : 'tgOpen'}" ${h ? `data-id="${esc(h.id)}"` : ''} aria-label="${label}: ${fmt(now)}${t ? ' of ' + fmt(t) : ''}${unit ? ' ' + unit : ''}">
      <span class="ft-k">${ic(icon)}${label}</span><span class="ft-v"><b class="tn">${fmt(now)}</b>${t ? `<small class="tn"> / ${fmt(t)}${unit ? ' ' + unit : ''}</small>` : unit && now ? `<small> ${unit}</small>` : ''}</span>
      ${t ? `<i class="ft-bar"><u style="width:${pc}%"></u></i>` : `<span class="ft-set">Set a target</span>`}</button>`;
  };
  const typed = Array.isArray(hist.ty) && hist.ty.includes('st'),
    held = by('steps') && hbWhoopHeld(by('steps'), d),
    from = held
      ? hbLinkNote(by('steps'), d)
      : hist.st > 0
        ? typed
          ? 'Steps typed in'
          : 'Steps from ' + (RD_SRC[rdSrcOf(hist)] || 'your watch')
        : '';
  const coachSet = hs.some(h => h.src === 'coach') && hasCoach() ? 'Targets from ' + CG.coach.coach_name : '';
  return `<section class="nv-card ft-tg" id="ftTargets" data-tour="fit.targets"><div class="ft-2">${cell('steps', 'pulse', 'Steps', steps, '')}${cell('move', 'timer', 'Active minutes', mins, 'min')}</div>${from || coachSet ? `<p class="tiny muted ft-from">${esc([from, coachSet].filter(Boolean).join(' · '))}</p>` : ''}</section>`;
}

/* ---------- today's workout, on the page ---------- */
/* the rows of the day in the hero: a letter, the exercise, and what is asked */
function fitHeroRows(day, n = 4) {
  const L = rowLetters(day.items),
    show = day.items.slice(0, n);
  return `<div class="th-list ft-list">${show
    .map((it, j) => {
      const s = suggest(it),
        timed = minOf(day.items, j);
      return `<div class="th-x"><span class="ell"><i class="ft-l tn">${L[j]}</i>${esc(exn(it))}</span><span class="tn">${timed ? esc(stLabel(day.items, j)) : it.sets + ' × ' + esc(it.reps)}</span><b class="tn ${s.tip ? 'up' : ''}">${s.w !== '' && !timed ? (s.tip ? '<i>up</i> ' : '') + s.w + ' kg' : ''}</b></div>`;
    })
    .join(
      '',
    )}${day.items.length > show.length ? `<div class="th-more">+ ${day.items.length - show.length} more</div>` : ''}</div>`;
}
/* under the hero: the week so far, and the day the next block starts */
function fitFoot(tk, p) {
  if (!p) return '';
  const ws = weekStart(tk),
    n = TR.sess.filter(s => s.d >= ws && s.kind === 'train').length,
    now = progNow(p);
  return `<div class="ft-foot" id="ftFoot"><span>This week: ${n} of ${p.days.length} ${p.days.length === 1 ? 'session' : 'sessions'}</span>${now && now.next ? `<span>${esc(now.next.n)} starts ${esc(midDate(now.next.on))}</span>` : now && now.done ? '<span>Programme complete</span>' : ''}</div>`;
}

/* ---------- a session: what the table added, on each exercise ---------- */
/* called as a session starts: the letter of every row, how its sets are done, the clock, and reps in reserve */
function fitSessionMeta(items) {
  if (!guided() || !WK) return;
  const L = rowLetters(items);
  WK.items.forEach((x, j) => {
    const it = items[j] || {},
      st = stOf(items, j),
      min = minOf(items, j),
      rir = cleanRir(it.rir);
    x.t.L = L[j] || '';
    if (st) x.t.st = st;
    if (min) {
      x.t.min = min;
      if (isTimed(it)) x.t.head = 1; // the row that carries the clock
      x.sets = x.sets.slice(0, 1); // against the clock there is one line to fill in
    }
    if (rir) x.t.rir = rir;
    // a coach following their own programme, or training a client in person, has their own videos and cue on it
    const mine = TR.cx[x.ex] || (TR.cov && TR.cov[x.ex]);
    if (mine) {
      if (mine.vid && !x.t.vid) x.t.vid = mine.vid;
      if (mine.url && !x.t.url) x.t.url = mine.url;
      if (mine.cue && !x.t.cue) x.t.cue = mine.cue;
    }
  });
}
const fitRest = s => (s >= 120 && s % 60 === 0 ? s / 60 + ' min' : s + ' s');
/* what comes after the set just ticked: "set 3, incline press" */
function fitNext() {
  for (let i = 0; i < WK.items.length; i++) {
    const j = WK.items[i].sets.findIndex(s => !s.done);
    if (j >= 0) return 'set ' + (j + 1) + ', ' + exn(WK.items[i].ex).toLowerCase();
  }
  return '';
}
/* the video of an exercise in the session: the coach's upload, a link that plays in place, or a link to open */
function fitVid(t) {
  const url = t.url ? safeUrl(t.url) : '';
  return { vid: t.vid || '', url, emb: url ? videoEmbed(url) : null };
}
function fitTile(it, i) {
  const v = fitVid(it.t),
    n = esc(exn(it.ex));
  if (v.vid || v.emb)
    return `<button class="ft-tile has" data-act="wkVid" data-i="${i}" aria-label="Play the video of ${n}">${ic('play', 'fill')}</button>`;
  if (v.url)
    return `<a class="ft-tile has" href="${esc(v.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open the video of ${n}">${ic('play', 'fill')}</a>`;
  // no video: Ember's own steps and diagram, one tap away
  return `<button class="ft-tile how" data-act="exInfo" data-id="${esc(it.ex)}" aria-label="How to do ${n}">${ic('book')}<small>How to</small></button>`;
}
function fitCard(it, i) {
  const t = it.t,
    rp = parseReps(t.reps),
    L = lifts()[it.ex],
    g = exg(it.ex),
    timed = !!t.min,
    showW = (!['cond', 'mobility'].includes(g) && rp.u === 'reps') || it.sets.some(s => s.w !== ''),
    hold = !timed && (rp.u === 's' || rp.u === 'min'),
    // reps in reserve: where the coach asked for them, or on lifts when the person chose to log them
    rir = !timed && (!!t.rir || (!!P.rirOn && isLift(it.ex) && rp.u === 'reps')),
    type = t.st && !timed ? setType(t.st) : null,
    chip = (txt, cls = '') => `<span class="ft-chip ${cls}">${txt}</span>`,
    chips = [
      timed ? '' : chip(it.sets.length + (it.sets.length === 1 ? ' set' : ' sets')),
      t.reps
        ? chip(esc(t.reps) + (rp.u === 'reps' && /^\d/.test(t.reps) && !/[a-z]/i.test(t.reps) ? ' reps' : ''))
        : '',
      t.rest && !timed && !t.ss ? chip('Rest ' + fitRest(t.rest)) : '',
      t.tempo && !timed ? chip('Tempo ' + esc(t.tempo)) : '',
      rir && t.rir
        ? `<button class="ft-chip tap" data-act="stHelp" data-k="rir" aria-label="RIR ${esc(t.rir)}: what it means">RIR ${esc(t.rir)}<i class="ft-i" aria-hidden="true">i</i></button>`
        : '',
      type
        ? `<button class="ft-chip type" data-act="stHelp" data-k="${type.k}" aria-label="${esc(type.n)}: what it means">${esc(type.n)}<i class="ft-i" aria-hidden="true">i</i></button>`
        : '',
    ].join(''),
    cue = [t.cue, t.note].filter(Boolean).join(' '),
    pr = t.pct && TR.lifts[it.ex] && TR.lifts[it.ex].pr,
    more = [
      t.pct
        ? pr
          ? t.pct + '% of your estimated best is about ' + round25((pr * t.pct) / 100) + ' kg'
          : t.pct + '% of your best: log this lift once and Ember works the weight out'
        : '',
      t.effort || '',
    ].filter(Boolean),
    last = L && L.last ? L.last : null,
    lastLine = last
      ? last.every(s => s[0] === last[0][0]) && last[0][0]
        ? last[0][0] + ' kg × ' + last.map(s => s[1]).join(', ')
        : last.map(s => (s[0] ? s[0] + ' × ' : '') + s[1]).join(', ')
      : '';
  return `<section class="card ft-ex ${t.ss || (timed && !t.head) ? 'ss' : ''}" data-ex="${i}">
    <div class="ft-top">${fitTile(it, i)}<div class="ft-hd"><button class="wkn" data-act="exInfo" data-id="${esc(it.ex)}">${esc(exn(it.ex))}</button><div class="ft-chips">${chips}</div></div><span class="ft-side">${t.L ? `<span class="pb-l tn">${esc(t.L)}</span>` : ''}<button class="icon-btn" data-act="wkMenu" data-i="${i}" aria-label="Options">${ic('more', 'fill')}</button></span></div>
    ${cue ? `<p class="ft-cue"><b>${WK.client ? 'Cue' : hasCoach() && WK.progId === 'coach' ? 'Coach' : 'Cue'}:</b> ${esc(cue)}</p>` : ''}
    ${more.length ? `<p class="tiny ft-more">${esc(more.join(' · '))}</p>` : ''}
    ${t.alt && t.alt.length ? `<p class="tiny muted ft-more">You can swap it for ${esc(t.alt.join(', '))}, from the menu.</p>` : ''}
    <button class="ft-note ${L && L.note ? 'has' : ''}" data-act="wkNote" data-i="${i}"><b>My notes:</b> ${L && L.note ? esc(L.note) : '<span>add one for next time</span>'}</button>
    ${it.tip ? `<div class="pill good" style="white-space:normal">${ic('chart')} ${esc(it.tip)}</div>` : ''}
    <div class="sets ft-sets ${rir ? 'rir' : ''}"><div class="sethead" aria-hidden="true"><span class="w22">Set</span>${showW ? '<span>kg</span>' : ''}<span>${timed ? 'each round' : hold ? 'seconds' : 'reps'}</span>${rir ? '<span>RIR</span>' : ''}${hold ? '<span class="w38"></span>' : ''}<span class="w44"></span></div>${it.sets
      .map((s, j) => {
        const was = last && last[j];
        return `<div class="setrow ${s.done ? 'on' : ''}"><span class="sn">${j + 1}</span>${showW ? `<input class="inp" inputmode="decimal" placeholder="${was && was[0] ? was[0] : 'kg'}" value="${s.w}" data-on="wk" data-i="${i}" data-j="${j}" data-f="w" aria-label="Weight, set ${j + 1}">` : ''}<input class="inp" inputmode="decimal" placeholder="${was && was[1] ? was[1] : esc(t.reps || 'reps')}" value="${s.r}" data-on="wk" data-i="${i}" data-j="${j}" data-f="r" aria-label="${hold ? 'Time' : 'Reps'}, set ${j + 1}">${rir ? `<input class="inp" inputmode="numeric" placeholder="${esc(t.rir || 'RIR')}" value="${s.rir ?? ''}" data-on="wk" data-i="${i}" data-j="${j}" data-f="rir" aria-label="Reps left in reserve, set ${j + 1}">` : ''}${hold ? `<button class="icon-btn solid" data-act="wkHold" data-i="${i}" data-j="${j}" aria-label="Start the timer">${ic('timer')}</button>` : ''}<button class="tick" data-act="wkTick" data-i="${i}" data-j="${j}" aria-label="Set ${j + 1} done" aria-pressed="${!!s.done}">${ic('check')}</button></div>`;
      })
      .join('')}</div>
    ${lastLine ? `<p class="tiny muted ft-last">Last time: ${esc(lastLine)}</p>` : ''}
    ${timed ? '' : `<button class="ft-add" data-act="wkAddSet" data-i="${i}">${ic('plus')} Add set</button>`}</section>`;
}
/* ---------- an AMRAP or an EMOM: one tile, with its clock, its stations and its rounds ----------
   Cillian's ask on the call of 9 December 2026: "a tile with the four exercises and a timer". The stations of a
   timed group are rows of one card under the clock, each with its video, what to do each round and one tick.
   What is saved is what was saved before: one line an exercise, and the rounds on the first. */
/* the last station of the group that starts at i */
function fitGroupEnd(i) {
  let k = i;
  while (WK.items[k + 1] && WK.items[k + 1].t.min && !WK.items[k + 1].t.head) k++;
  return k;
}
/* seconds left on a group's clock: running, paused part-way, or not yet started */
function fitClockLeft(i) {
  const it = WK.items[i],
    t = WK.timer;
  if (t && t.clock === i) return Math.max(0, Math.ceil((t.end - Date.now()) / 1000));
  return it.left > 0 ? it.left : it.t.min * 60;
}
/* which minute an EMOM is in, and whose turn it is */
function fitEmomNow(i) {
  const it = WK.items[i],
    total = it.t.min * 60,
    gone = total - fitClockLeft(i),
    n = fitGroupEnd(i) - i + 1,
    m = Math.min(it.t.min, Math.floor(gone / 60) + 1);
  return 'Minute ' + m + ' of ' + it.t.min + ': ' + exn(WK.items[i + ((m - 1) % n)].ex);
}
function fitStation(it, i) {
  const t = it.t,
    s = it.sets[0],
    g = exg(it.ex),
    rp = parseReps(t.reps),
    showW = (!['cond', 'mobility'].includes(g) && rp.u === 'reps') || s.w !== '',
    cue = [t.cue, t.note].filter(Boolean).join(' ');
  return `<div class="ft-st ${s.done ? 'on' : ''}" data-ex="${i}">${fitTile(it, i)}<div class="ft-sb"><div class="ft-sn">${t.L ? `<span class="pb-l tn">${esc(t.L)}</span>` : ''}<button class="wkn" data-act="exInfo" data-id="${esc(it.ex)}">${esc(exn(it.ex))}</button></div>${cue ? `<p class="tiny muted ft-sc">${esc(cue)}</p>` : ''}<div class="ft-si">${showW ? `<input class="inp" inputmode="decimal" placeholder="kg" value="${s.w}" data-on="wk" data-i="${i}" data-j="0" data-f="w" aria-label="Weight for ${esc(exn(it.ex))}">` : ''}<input class="inp" inputmode="decimal" placeholder="${esc(t.reps || 'reps')}" value="${s.r}" data-on="wk" data-i="${i}" data-j="0" data-f="r" aria-label="${esc(exn(it.ex))}, each round"><span class="tiny muted">each round</span></div></div><span class="ft-sa"><button class="tick" data-act="wkTick" data-i="${i}" data-j="0" aria-label="${esc(exn(it.ex))} done" aria-pressed="${!!s.done}">${ic('check')}</button><button class="icon-btn" data-act="wkMenu" data-i="${i}" aria-label="Options for ${esc(exn(it.ex))}">${ic('more', 'fill')}</button></span></div>`;
}
function fitClockCard(i) {
  const head = WK.items[i],
    t = head.t,
    type = setType(t.st),
    end = fitGroupEnd(i),
    on = !!(WK.timer && WK.timer.clock === i),
    left = fitClockLeft(i),
    total = t.min * 60,
    paused = !on && head.left > 0 && head.left < total,
    amrap = t.st === 'amrap',
    stations = WK.items
      .slice(i, end + 1)
      .map((it, n) => fitStation(it, i + n))
      .join('');
  return `<section class="card ft-clock ${on ? 'run' : ''}" id="ftClock${i}" data-clock="${i}">
    <div class="between ft-ch"><button class="ft-chip type" data-act="stHelp" data-k="${t.st}" aria-label="${esc(type.n)}: what it means">${esc(type.n)} ${t.min} min<i class="ft-i" aria-hidden="true">i</i></button><span class="tiny muted">${end - i + 1} ${end === i ? 'station' : 'stations'}${head.ran ? ' · clock finished' : ''}</span></div>
    <div class="ft-cl"><b class="ft-time tn" id="ftTime${i}" aria-live="off">${mmss(left)}</b><div class="ft-cb">${
      on
        ? `<button class="btn sm ghost" data-act="wkClockPause" data-i="${i}">Pause</button>`
        : `<button class="btn sm" data-act="wkClockGo" data-i="${i}">${ic('timer')} ${paused ? 'Resume' : 'Start ' + mmss(total)}</button>${paused ? `<button class="link small" data-act="wkClockReset" data-i="${i}">Reset</button>` : ''}`
    }</div></div>
    <i class="ft-bar ft-cbar"><u id="ftBar${i}" style="width:${clamp(100 - (left / total) * 100, 0, 100)}%"></u></i>
    ${amrap ? '' : `<p class="small ft-now" id="ftNow${i}">${on || paused ? esc(fitEmomNow(i)) : 'Start each station at the top of its minute. A tone sounds every minute.'}</p>`}
    <div class="ft-sts">${stations}</div>
    ${amrap ? `<div class="ft-rd"><span>Rounds</span><span class="ft-rs"><button class="icon-btn solid" data-act="wkRound" data-i="${i}" data-by="-1" aria-label="One round fewer">${ic('minus')}</button><input class="inp tn" inputmode="numeric" maxlength="3" value="${head.rd ?? ''}" data-on="wkRd" data-i="${i}" placeholder="0" aria-label="Rounds finished"><button class="btn sm" data-act="wkRound" data-i="${i}" data-by="1">${ic('plus')} Round</button></span></div>` : ''}</section>`;
}
function fitPlayer(b) {
  if (!$('#wkList')) b.innerHTML = `<div id="wkVid" class="ft-vid" hidden></div><div id="wkList"></div>`;
  let skip = -1;
  $('#wkList').innerHTML =
    WK.items
      .map((it, i) => {
        if (i <= skip) return ''; // a station, drawn inside its group's tile
        if (it.t.head) {
          skip = fitGroupEnd(i);
          return fitClockCard(i);
        }
        return fitCard(it, i);
      })
      .join('') +
    `<button class="btn ghost" data-act="wkAdd">${ic('plus')} Add an exercise</button>${WK.items.length ? '' : `<p class="empty">Add your first exercise to get going.</p>`}`;
  const foot = b.closest('.sheet') && b.closest('.sheet').querySelector('.sheet-f');
  if (foot) foot.classList.toggle('wk-none', !WK.items.length);
}
/* called as the session's clock ticks: the time on a running group's tile, and whose minute it is */
function fitClockTick() {
  const t = WK && WK.timer;
  if (!t || t.clock === undefined) return;
  const i = t.clock,
    left = fitClockLeft(i),
    time = $('#ftTime' + i),
    bar = $('#ftBar' + i),
    now = $('#ftNow' + i);
  if (time) time.textContent = mmss(left);
  if (bar) bar.style.width = clamp(100 - (left / t.total) * 100, 0, 100) + '%';
  if (now) now.textContent = fitEmomNow(i);
}
/* the clock ran out: every station not yet ticked is ticked at what was asked, so the work is kept */
function fitClockEnd(i) {
  const head = WK.items[i];
  if (!head || !head.t.head) return;
  head.ran = 1;
  delete head.left;
  for (let k = i; k <= fitGroupEnd(i); k++) {
    const s = WK.items[k].sets[0];
    if (!s || s.done) continue;
    s.done = 1;
    if (s.r === '' || s.r == null) s.r = parseReps(WK.items[k].t.reps).hi || '';
  }
}
A.wkRound = ({ i, by }) => {
  const it = WK && WK.items[+i];
  if (!it) return;
  it.rd = clamp((it.rd || 0) + (+by || 1), 0, 200);
  if (!it.rd) delete it.rd;
  if (+by > 0) {
    initAudio();
    beep(700, 70);
  }
  saveDraft();
  const box = /** @type {HTMLInputElement} */ ($(`#ftClock${+i} [data-on="wkRd"]`));
  if (box) box.value = it.rd ? String(it.rd) : '';
};
A.wkClockPause = ({ i }) => {
  const it = WK && WK.items[+i];
  if (!it || !WK.timer || WK.timer.clock !== +i) return;
  it.left = fitClockLeft(+i);
  WK.timer = null;
  saveDraft();
  renderPlayer();
  wkClock();
};
A.wkClockReset = ({ i }) => {
  const it = WK && WK.items[+i];
  if (!it) return;
  delete it.left;
  saveDraft();
  renderPlayer();
};
I.wkRd = el => {
  const it = WK.items[+el.dataset.i],
    n = r0(num(el.value));
  if (!it) return;
  el.value === '' ? delete it.rd : (it.rd = clamp(n, 0, 200));
  saveDraft();
};
A.wkClockGo = ({ i }) => {
  initAudio();
  const it = WK.items[+i],
    t = it.t,
    total = t.min * 60,
    secs = it.left > 0 && it.left < total ? it.left : total;
  delete it.left;
  delete it.ran;
  WK.timer = {
    end: Date.now() + secs * 1000,
    total,
    label: t.st === 'emom' ? 'EMOM' : 'AMRAP',
    clock: +i,
    ...(t.st === 'emom' ? { every: 60, m: Math.floor((total - secs) / 60) } : {}),
  };
  beep(520, 120);
  saveDraft();
  renderPlayer();
  wkClock();
  wgWorkout();
};

/* ---------- a video, played in place ---------- */
let FV = -1;
A.wkVid = async ({ i }) => {
  const box = $('#wkVid'),
    it = WK && WK.items[+i];
  if (!box || !it) return;
  const v = fitVid(it.t),
    head = `<div class="ft-vh"><b class="ell">${esc(exn(it.ex))}</b><button class="icon-btn" data-act="wkVidX" aria-label="Close the video">${ic('x')}</button></div>`;
  FV = +i;
  box.hidden = false;
  if (v.emb) {
    box.innerHTML = `${head}<div class="ft-frame"><iframe src="${esc(v.emb.src)}" title="Video of ${esc(exn(it.ex))}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" loading="lazy"></iframe></div>`;
    return;
  }
  box.innerHTML = `${head}<div class="busy"><div class="spinner"></div>Getting it ready</div>`;
  let url = '';
  try {
    url = (await (await cgApi()).fileUrls([v.vid]))[v.vid] || '';
  } catch (e) {}
  if (FV !== +i || !$('#wkVid')) return;
  box.innerHTML =
    head +
    (url
      ? `<video class="ex-vid" src="${esc(url)}" controls playsinline autoplay preload="metadata"></video>`
      : `<p class="small muted" style="padding:4px 0 8px">That video could not be opened. ${WK.client ? 'Check your connection and try again.' : 'Your coach may have taken it down.'}</p>`);
};
A.wkVidX = () => {
  const box = $('#wkVid');
  FV = -1;
  if (!box) return;
  box.innerHTML = ''; // stops whatever was playing
  box.hidden = true;
};
/* the same player for a link on an exercise's own page */
A.fitPlay = ({ url, n }) => {
  const emb = videoEmbed(url);
  if (!emb) return;
  openSheet(
    `${sh(n || 'Demonstration')}<div class="sheet-b"><div class="ft-frame"><iframe src="${esc(emb.src)}" title="${esc(n || 'Demonstration')}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div></div>`,
  );
};

/* ---------- a set type, explained ---------- */
function stPic(pic) {
  return `<div class="st-pic" aria-hidden="true">${pic.map(([h, l]) => `<span class="${h ? '' : 'gap'}"><i style="height:${h ? Math.max(18, h * 0.7) : 0}px"></i><small>${esc(l)}</small></span>`).join('')}</div>`;
}
A.stHelp = ({ k }) => {
  const t = k === 'rir' ? RIR_HELP : setType(k);
  if (!t) return;
  openSheet(
    `${sh(t.n)}<div class="sheet-b st-help" id="stHelp">${stPic(t.pic)}<p>${esc(t.how)}</p><p class="muted">Why: ${esc(t.why)}</p></div><div class="sheet-f"><button class="btn" data-act="close">Got it</button></div>`,
  );
};

/* ---------- reps in reserve, when the person wants to log them ----------
   A coach's aim on a row always shows its column. Anyone can also switch the column on for their own lifts
   (Peter, 9 December 2026: "the one thing we're missing here is the RIR"). It is kept as P.rirOn; what is logged
   rides third on the set, as it does when a coach asked for it. */
A.wkRirOn = () => {
  P.rirOn = P.rirOn ? 0 : 1;
  saveProfile();
  renderPlayer();
  toast(
    P.rirOn
      ? 'Reps in reserve is now a column on your lifts. Fill it in for the sets you want to.'
      : 'Reps in reserve is off, except where your programme asks for it.',
    '',
    P.rirOn ? { label: 'What it means', act: 'stHelp', data: { k: 'rir' } } : undefined,
  );
};

/* ---------- swaps the coach allows, first in the menu ---------- */
function fitSwaps(i) {
  const t = WK.items[i].t;
  return (t.alt || [])
    .map(n => {
      const e = exNamed(n);
      return e && e.id !== WK.items[i].ex
        ? { act: 'wkSwapTo', icon: 'swap', label: 'Swap for ' + e.n, data: { i, id: e.id } }
        : null;
    })
    .filter(Boolean);
}
/* a swap keeps what was set for the place in the session: sets, reps, rest, the set type, reps in reserve */
function fitSwapInto(i, id) {
  const it = WK.items[i],
    fresh = mkItem({ ex: id, sets: it.sets.length, reps: it.t.reps, rest: it.t.rest, tempo: it.t.tempo, ss: it.t.ss });
  for (const k of ['L', 'st', 'min', 'head', 'rir']) if (it.t[k] !== undefined) fresh.t[k] = it.t[k];
  if (it.t.min) fresh.sets = fresh.sets.slice(0, 1); // against a clock there is one line
  for (const k of ['rd', 'left', 'ran']) if (it[k] !== undefined) fresh[k] = it[k];
  WK.items[i] = fresh;
  saveDraft();
  renderPlayer();
}
A.wkSwapTo = ({ i, id }) => {
  if (!WK || !WK.items[+i]) return;
  fitSwapInto(+i, id);
  toast('Swapped for ' + exn(id) + '.');
};

/* ---------- the whole programme, as its sheet shows it ---------- */
function fitDaysHtml(p, startable) {
  return p.days
    .map((d, i) => {
      const L = rowLetters(d.items);
      return `<div class="card"><div class="between"><h2>${esc(d.n)}</h2>${startable ? `<button class="btn sm ghost" data-act="trainDay" data-i="${i}">${ic('play', 'fill')} Start</button>` : `<span class="muted small">${d.items.length} exercises</span>`}</div>${d.focus || d.goal ? `<p class="small muted" style="margin:2px 0 var(--s2)">${esc(d.focus || d.goal)}</p>` : ''}
    ${d.items
      .map((it, j) => {
        const words = [stOf(d.items, j) ? stLabel(d.items, j) : '', it.rir ? 'RIR ' + it.rir : '', it.note || '']
          .filter(Boolean)
          .join(' · ');
        return `<div class="entry" style="cursor:default"><span class="n"><span class="pb-l tn">${L[j]}</span>${esc(exn(it))}</span><span class="k muted small">${esc(minOf(d.items, j) ? it.reps : it.sets + ' × ' + it.reps)}</span>${words ? `<span class="s">${esc(words)}</span>` : ''}</div>`;
      })
      .join('')}</div>`;
    })
    .join('');
}
/* the blocks of a programme someone is following: where they are, and what is to come */
function fitBlocksLine(p, act) {
  if (!hasBlocks(p)) return '';
  const bs = progBlocks(p),
    at = act ? blockAt(p, P.prog.started || today(), today()) : null;
  return `<div class="ft-blocks" id="ftBlocks">${bs.map((b, i) => `<span class="${at && i === at.i ? 'on' : at && i < at.i ? 'was' : ''}"><b>${esc(b.n)}</b><small>${b.weeks ? b.weeks + (b.weeks === 1 ? ' week' : ' weeks') : 'ongoing'}${at && i === at.i ? ' · now' : ''}</small></span>`).join('')}</div>${at && at.next ? `<p class="small muted">${esc(at.next.n)} starts ${esc(midDate(at.next.on))}. The days below are the block you are on.</p>` : ''}`;
}
