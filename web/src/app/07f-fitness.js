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
  // nothing drawn with nothing in it (Cillian's P16): no target set and nothing counted yet today
  if (!hs.length && !steps && !mins) return '';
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
  return `<section class="nv-card ft-tg" id="ftTargets" data-tour="fit.targets"><div class="ft-2">${by('steps') || steps ? cell('steps', 'pulse', 'Steps', steps, '') : ''}${by('move') || mins ? cell('move', 'timer', 'Active minutes', mins, 'min') : ''}</div>${from || coachSet ? `<p class="tiny muted ft-from">${esc([from, coachSet].filter(Boolean).join(' · '))}</p>` : ''}</section>`;
}

/* ---------- today's workout, on the page ---------- */
/* the rows of the day in the hero: a letter, the exercise, and what is asked */
function fitHeroRows(day, n = 6) {
  const L = rowLetters(day.items),
    clocks = clockGroups(day.items),
    rows = [];
  for (let j = 0; j < day.items.length; j++) {
    const it = day.items[j],
      g = clocks.find(c => c.from === j);
    if (g) {
      // a finisher is one line: what it is, and how many stations
      const n2 = g.to - g.from + 1;
      rows.push(
        `<div class="th-x"><span class="ell"><i class="ft-l tn">${L[j].replace(/\d+$/, '')}</i>${esc(clockWords(g.k, g.min, g.rounds))}</span><span class="tn">${n2} ${n2 === 1 ? 'station' : 'stations'}</span><b></b></div>`,
      );
      j = g.to;
      continue;
    }
    const s = suggest(it);
    rows.push(
      `<div class="th-x"><span class="ell"><i class="ft-l tn">${L[j]}</i>${esc(exn(it))}</span><span class="tn">${it.sets + ' × ' + esc(it.reps)}</span><b class="tn ${s.tip ? 'up' : ''}">${s.w !== '' ? (s.tip ? '<i>up</i> ' : '') + s.w + ' kg' : ''}</b></div>`,
    );
  }
  return `<div class="th-list ft-list">${rows.slice(0, n).join('')}${rows.length > n ? `<div class="th-more">+ ${rows.length - n} more</div>` : ''}</div>`;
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
  const L = rowLetters(items),
    clocks = clockGroups(items),
    p = WK.progId && S.progs[WK.progId];
  // what the coach chose to show on this programme (it travels with the programme; an older one has none)
  if (p && p.show && typeof p.show === 'object')
    WK.show = { tempo: p.show.tempo !== false, ...(typeof p.show.rir === 'boolean' ? { rir: p.show.rir } : {}) };
  WK.items.forEach((x, j) => {
    const it = items[j] || {},
      g = clocks.find(c => j >= c.from && j <= c.to),
      st = g ? g.k : stOf(items, j),
      rir = cleanRir(it.rir);
    x.t.L = L[j] || '';
    if (st) x.t.st = st;
    if (g) {
      x.t.min = g.min;
      if (j === g.from) {
        x.t.head = 1; // the row that carries the clock
        if (g.rounds) x.t.rounds = g.rounds;
        if (g.sp) x.t.sp = 1; // a time for each station (07g-race.js)
      }
      x.sets = x.sets.slice(0, 1); // against the clock there is one line to fill in
    }
    if (rir) x.t.rir = rir;
    if (it.rw) rcWeigh(x); // the weight is their own race weight (07g-race.js)
    if (it.kg0 > 0) x.sets.forEach(s => (s.w = it.kg0)); // a session done again keeps its weights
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
  const it = WK.items[nextAt(WK.items, WK.at)];
  return it ? (it.t.min ? '' : 'set ' + (it.sets.findIndex(s => !s.done) + 1) + ', ') + exn(it.ex).toLowerCase() : '';
}
/* the video of an exercise in the session: the coach's upload, a link that plays in place, or a link to open */
function fitVid(t) {
  const url = t.url ? safeUrl(t.url) : '';
  return { vid: t.vid || '', url, emb: url ? videoEmbed(url) : null };
}
/* Ember's own diagram of the muscles an exercise works, small enough for a tile */
function fitMap(id) {
  const e = exOf(id, TR.cx);
  return e && e.m ? muscleMap(e.m, e.m2 || []) : '';
}
/* The tile of an exercise (Cillian, 9 December 2026: "bigger, so you can see it"). A video where the coach gave
   one; otherwise Ember's own diagram, which opens the steps in place. No picture is ever fetched from a site. */
function fitTile(it, i, small) {
  const v = fitVid(it.t),
    n = esc(exn(it.ex)),
    play = `<span class="ft-tl">${ic('play', 'fill')}<small>Video</small></span>`;
  if (v.vid || v.emb)
    return `<button class="ft-tile has" data-act="wkVid" data-i="${i}" aria-label="Play the video of ${n}">${play}</button>`;
  if (v.url)
    return `<a class="ft-tile has" href="${esc(v.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open the video of ${n}">${play}</a>`;
  const map = small ? '' : fitMap(it.ex);
  return `<button class="ft-tile how ${map ? 'map' : ''}" data-act="wkHow" data-i="${i}" aria-label="How to do ${n}">${map ? `<span class="ft-map" aria-hidden="true">${map}</span>` : ''}<span class="ft-tl">${ic('book')}<small>How to</small></span></button>`;
}
/* whether reps in reserve are a column on this exercise: where the coach asked for them on the row, where the
   coach switched them on for the programme, or on lifts when the person chose to log them */
function fitRirOn(it, rp) {
  const t = it.t;
  if (t.min) return false;
  if (t.rir) return true;
  return !!((WK.show && WK.show.rir === true) || P.rirOn) && isLift(it.ex) && rp.u === 'reps';
}
/* what a finished exercise came to, in a line: "40 kg × 10, 10, 9" */
function fitDoneLine(it) {
  const done = it.sets.filter(s => s.done),
    w = done.length && done.every(s => s.w !== '' && s.w === done[0].w) ? done[0].w : null;
  if (w !== null && num(w) > 0) return w + ' kg × ' + done.map(s => s.r || 0).join(', ');
  return done.map(s => (num(s.w) > 0 ? s.w + ' × ' : '') + (s.r || 0)).join(', ');
}
/* Whether a lift has a weight to fill in. A bodyweight movement has none until the person asks for one from its
   menu, or has used one before: a kg box beside squats with no kit only raises a question. */
function fitShowW(it, rp) {
  if (it.sets.some(s => s.w !== '')) return true;
  if (['cond', 'mobility'].includes(exg(it.ex)) || rp.u !== 'reps') return false;
  const L = lifts()[it.ex];
  return EXS[it.ex]?.log !== 'br' || !!it.kg || !!(L && L.last && L.last.some(s => s[0] > 0));
}
A.wkKg = ({ i }) => {
  const it = WK && WK.items[+i];
  if (!it) return;
  it.kg = 1;
  WK.at = +i;
  saveDraft();
  renderPlayer();
};
function fitCard(it, i, at) {
  const t = it.t,
    rp = repsOf(t.reps),
    L = lifts()[it.ex],
    g = exg(it.ex),
    nDone = it.sets.filter(s => s.done).length,
    all = it.sets.length > 0 && nDone === it.sets.length,
    cur = at.cur === i,
    showW = fitShowW(it, rp),
    hold = rp.u === 's' || rp.u === 'min',
    rir = fitRirOn(it, rp),
    type = t.st ? setType(t.st) : null,
    count = `<span class="ft-n tn ${all ? 'ok' : ''}" aria-label="${nDone} of ${it.sets.length} sets done">${all ? ic('check') : ''}${nDone}/${it.sets.length}</span>`,
    title = act =>
      `<div class="ft-title">${t.L ? `<span class="pb-l tn">${esc(t.L)}</span>` : ''}<button class="wkn" data-act="${act}" ${act === 'exInfo' ? `data-id="${esc(it.ex)}"` : `data-i="${i}" aria-expanded="false"`}>${esc(exn(it.ex))}</button>${count}<button class="icon-btn" data-act="wkMenu" data-i="${i}" aria-label="Options">${ic('more', 'fill')}</button></div>`;
  // done, and the person has moved on: one line, opened again by a tap
  if (all && WK.at !== i)
    return `<section class="card ft-ex fold" data-ex="${i}">${title('wkOpen')}<button class="ft-sum tn" data-act="wkOpen" data-i="${i}"><span class="ell">${esc(fitDoneLine(it))}</span><b>Show</b></button></section>`;
  const chip = (txt, cls = '') => `<span class="ft-chip ${cls}">${txt}</span>`,
    chips = [
      chip(it.sets.length + (it.sets.length === 1 ? ' set' : ' sets')),
      t.reps ? chip(esc(repsWords(t.reps))) : '',
      t.rw ? rcWeightChip(it) : '',
      t.rest && !t.ss ? chip('Rest ' + fitRest(t.rest)) : '',
      t.tempo && !(WK.show && WK.show.tempo === false) ? chip('Tempo ' + esc(t.tempo)) : '',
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
      : '',
    next = cur ? it.sets.findIndex(s => !s.done) : -1;
  return `<section class="card ft-ex ${cur ? 'cur' : ''} ${all ? 'done' : ''}" data-ex="${i}">
    ${title('exInfo')}
    <div class="ft-top">${fitTile(it, i)}<div class="ft-hd"><div class="ft-chips">${chips}</div>${cue ? `<p class="ft-cue"><b>${WK.client ? 'Cue' : hasCoach() && WK.progId === 'coach' ? 'Coach' : 'Cue'}:</b> ${esc(cue)}</p>` : ''}</div></div>
    ${more.length ? `<p class="tiny ft-more">${esc(more.join(' · '))}</p>` : ''}
    ${t.alt && t.alt.length ? `<p class="tiny muted ft-more">You can swap it for ${esc(t.alt.join(', '))}, from the menu.</p>` : ''}
    ${it.tip ? `<div class="pill good" style="white-space:normal">${ic('chart')} ${esc(it.tip)}</div>` : ''}
    <div class="sets ft-sets ${rir ? 'rir' : ''}"><div class="sethead" aria-hidden="true"><span class="w22">Set</span>${showW ? '<span>kg</span>' : ''}<span>${repsHead(rp.u)}</span>${rir ? '<span>RIR</span>' : ''}${hold ? '<span class="w38"></span>' : ''}<span class="w44"></span></div>${it.sets
      .map((s, j) => {
        const was = last && last[j];
        return `<div class="setrow ${s.done ? 'on' : ''} ${j === next ? 'now' : ''}"><span class="sn">${j + 1}</span>${showW ? `<input class="inp" inputmode="decimal" placeholder="${was && was[0] ? was[0] : 'kg'}" value="${s.w}" data-on="wk" data-i="${i}" data-j="${j}" data-f="w" aria-label="Weight, set ${j + 1}">` : ''}<input class="inp" inputmode="decimal" placeholder="${was && was[1] ? was[1] : esc(t.reps || 'reps')}" value="${s.r}" data-on="wk" data-i="${i}" data-j="${j}" data-f="r" aria-label="${hold ? 'Time' : rp.u === 'cal' ? 'Calories' : rp.u === 'm' || rp.u === 'km' ? 'Distance' : 'Reps'}, set ${j + 1}">${rir ? `<input class="inp" inputmode="numeric" placeholder="${esc(t.rir || 'RIR')}" value="${s.rir ?? ''}" data-on="wk" data-i="${i}" data-j="${j}" data-f="rir" aria-label="Reps left in reserve, set ${j + 1}">` : ''}${hold ? `<button class="icon-btn solid" data-act="wkHold" data-i="${i}" data-j="${j}" aria-label="Start the timer">${ic('timer')}</button>` : ''}<button class="tick" data-act="wkTick" data-i="${i}" data-j="${j}" aria-label="Set ${j + 1} done" aria-pressed="${!!s.done}">${ic('check')}</button></div>`;
      })
      .join('')}</div>
    ${lastLine ? `<p class="tiny muted ft-last">Last time: ${esc(lastLine)}</p>` : ''}
    <div class="ft-acts"><button class="ft-add" data-act="wkAddSet" data-i="${i}">${ic('plus')} Add set</button><button class="ft-note ${L && L.note ? 'has' : ''}" data-act="wkNote" data-i="${i}"><b>My notes:</b> ${L && L.note ? esc(L.note) : '<span>add one for next time</span>'}</button></div></section>`;
}
/* a finished exercise folded to a line opens again; the one last touched stays open */
A.wkOpen = ({ i }) => {
  if (!WK || !WK.items[+i]) return;
  WK.at = +i;
  saveDraft();
  renderPlayer();
};

/* ---------- a finisher: one tile, with a large clock, its stations and its rounds ----------
   Cillian's ask on the call of 9 December 2026: "a tile with the four exercises and a timer". An AMRAP and an
   EMOM count down; a piece done for time counts up to its cap and is stopped by the person. The stations are
   rows of the one card under the clock, each with what to do each round and one tick. What is saved is one line
   an exercise, with the rounds, the time (for time) and whether the cap was reached on the first. */
/* the last station of the group that starts at i */
function fitGroupEnd(i) {
  let k = i;
  while (WK.items[k + 1] && WK.items[k + 1].t.min && !WK.items[k + 1].t.head) k++;
  return k;
}
/* where a group's clock stands: running, in its "get ready", paused part-way, finished or not yet started */
function fitClockAt(i) {
  const head = WK.items[i],
    k = clockKind(head.t.st) || 'amrap',
    total = head.t.min * 60,
    t = WK.timer && WK.timer.clock === i ? WK.timer : null,
    n = t ? timerNow(t, Date.now()) : null,
    paused = !t && head.left > 0 && head.left < total,
    left = n ? n.left : paused ? head.left : total,
    ft = cleanFt(head.ft),
    over = !t && !paused && !!(head.ran || ft);
  return {
    k,
    total,
    on: !!t,
    lead: n ? n.lead : 0,
    left,
    paused,
    over,
    face: n
      ? n.face
      : ft
        ? mmss(ft)
        : over
          ? mmss(k === 'fortime' ? total : 0)
          : mmss(k === 'fortime' ? total - left : left),
    pct: over ? 100 : clamp(100 - (left / total) * 100, 0, 100),
  };
}
/* seconds left on a group's clock */
const fitClockLeft = i => Math.ceil(fitClockAt(i).left);
/* which minute an EMOM is in, and whose turn it is */
function fitEmomNow(i) {
  const it = WK.items[i],
    e = emomAt(it.t.min * 60, fitClockAt(i).left, fitGroupEnd(i) - i + 1);
  return 'Minute ' + e.minute + ' of ' + e.of + ': ' + exn(WK.items[i + e.at].ex);
}
/* the line under the clock: what to do now, or what it came to */
function fitClockSay(i, c) {
  const head = WK.items[i],
    t = head.t,
    rounds = t.rounds || 0;
  if (c.lead > 0) return 'Get ready';
  if (t.sp) return rcSplitSay(i, c);
  if (c.over) return finisherResult(c.k, head, rounds) || 'Time';
  if (c.k === 'emom')
    return c.on || c.paused
      ? (c.paused ? 'Paused. ' : '') + fitEmomNow(i)
      : 'Start each station at the top of its minute. A tone sounds every minute.';
  if (c.k === 'fortime')
    return c.on || c.paused
      ? (c.paused ? 'Paused. ' : '') +
          (rounds > 1
            ? 'Round ' + Math.min(rounds, (head.rd || 0) + 1) + ' of ' + rounds
            : 'Stop the clock when the last rep is done')
      : (rounds > 1 ? rounds + ' rounds of' : 'Work through') +
          ' the stations as fast as you can with good form. Stop the clock when you finish.';
  return c.on || c.paused
    ? (c.paused ? 'Paused. ' : '') + 'As many rounds as you can'
    : 'Work through the stations in order, as many rounds as you can in ' + t.min + ' minutes.';
}
function fitStation(it, i) {
  const t = it.t,
    s = it.sets[0],
    g = exg(it.ex),
    rp = repsOf(t.reps),
    // under a clock a station asks only for its reps: a weight only for a lift that carries one (not a burpee)
    showW = (!['cond', 'mobility'].includes(g) && rp.u === 'reps' && EXS[it.ex]?.log !== 'br') || s.w !== '',
    cue = [t.cue, t.note].filter(Boolean).join(' ');
  return `<div class="ft-st ${s.done ? 'on' : ''}" data-ex="${i}">${fitTile(it, i, true)}<div class="ft-sb"><div class="ft-sn">${t.L ? `<span class="pb-l tn">${esc(t.L)}</span>` : ''}<button class="wkn" data-act="exInfo" data-id="${esc(it.ex)}">${esc(exn(it.ex))}</button><button class="icon-btn ft-sm" data-act="wkMenu" data-i="${i}" aria-label="Options for ${esc(exn(it.ex))}">${ic('more', 'fill')}</button></div>${cue ? `<p class="tiny muted ft-sc">${esc(cue)}</p>` : ''}${t.rw ? `<p>${rcWeightChip(it)}</p>` : ''}<div class="ft-si">${showW ? `<input class="inp" inputmode="decimal" placeholder="kg" value="${s.w}" data-on="wk" data-i="${i}" data-j="0" data-f="w" aria-label="Weight for ${esc(exn(it.ex))}">` : ''}<input class="inp" inputmode="decimal" placeholder="${esc(t.reps || 'reps')}" value="${s.r}" data-on="wk" data-i="${i}" data-j="0" data-f="r" aria-label="${esc(exn(it.ex))}, each round"><span class="tiny muted">each round</span></div></div><span class="ft-sa"><button class="tick" data-act="wkTick" data-i="${i}" data-j="0" aria-label="${esc(exn(it.ex))} done" aria-pressed="${!!s.done}">${ic('check')}</button></span></div>`;
}
function fitClockCard(i) {
  if (WK.items[i].t.sp) return rcSplitCard(i); // a time for each run and station (07g-race.js)
  const head = WK.items[i],
    t = head.t,
    c = fitClockAt(i),
    type = setType(c.k) || FOR_TIME,
    end = fitGroupEnd(i),
    rounds = t.rounds || 0,
    counts = c.k === 'amrap' || (c.k === 'fortime' && rounds > 1),
    stations = WK.items
      .slice(i, end + 1)
      .map((it, n) => fitStation(it, i + n))
      .join(''),
    go = (label, cls = 'ember') =>
      `<button class="btn ${cls}" data-act="wkClockGo" data-i="${i}">${ic('play', 'fill')} ${label}</button>`,
    btns = c.on
      ? (c.k === 'fortime' && !c.lead
          ? `<button class="btn ember" data-act="wkClockDone" data-i="${i}">${ic('check')} Finished</button>`
          : '') + `<button class="btn ghost" data-act="wkClockPause" data-i="${i}">Pause</button>`
      : c.paused
        ? go('Resume') + `<button class="btn ghost" data-act="wkClockReset" data-i="${i}">Reset</button>`
        : c.over
          ? go('Start again', 'ghost')
          : go('Start');
  return `<section class="card ft-clock k-${c.k} ${c.on ? 'run' : ''} ${c.over ? 'over' : ''}" id="ftClock${i}" data-clock="${i}">
    <div class="between ft-ch"><button class="ft-chip type" data-act="stHelp" data-k="${c.k}" aria-label="${esc(type.n)}: what it means">${esc(clockWords(c.k, t.min, rounds))}<i class="ft-i" aria-hidden="true">i</i></button><span class="tiny muted">${end - i + 1} ${end === i ? 'station' : 'stations'}</span></div>
    <div class="ft-face"><b class="ft-time tn ${c.lead > 0 ? 'lead' : ''}" id="ftTime${i}" aria-live="off">${c.face}</b><p class="ft-now" id="ftNow${i}">${esc(fitClockSay(i, c))}</p></div>
    <i class="ft-bar ft-cbar"><u id="ftBar${i}" style="width:${c.pct}%"></u></i>
    <div class="ft-cb">${btns}</div>
    ${counts ? `<div class="ft-rd"><button class="btn ft-rp" data-act="wkRound" data-i="${i}" data-by="1">${ic('plus')} Round</button><span class="ft-rs"><button class="icon-btn solid" data-act="wkRound" data-i="${i}" data-by="-1" aria-label="One round fewer">${ic('minus')}</button><input class="inp tn" inputmode="numeric" maxlength="3" value="${head.rd ?? ''}" data-on="wkRd" data-i="${i}" placeholder="0" aria-label="Rounds finished"><span class="small muted">${rounds > 1 ? 'of ' + rounds : head.rd === 1 ? 'round' : 'rounds'}</span></span></div>` : ''}
    <div class="ft-sts">${stations}</div></section>`;
}
/* rows done one after the other with no rest between: drawn as one group, named */
function fitGroupWrap(cards, n) {
  return `<div class="ft-grp"><p class="ft-gh"><b>${n > 2 ? 'Circuit' : 'Superset'}</b> One after the other, rest after the last.</p>${cards}</div>`;
}
/* where the session stands, in its header: sets done of all, and a bar */
function fitProgress(at) {
  const el = $('#wkProg');
  if (!el) return;
  el.hidden = !at.sets;
  el.innerHTML = `<span class="tn"><b>${at.done}</b> of ${at.sets} sets</span><i class="ft-bar"><u style="width:${at.pct}%"></u></i>`;
  el.setAttribute(
    'aria-label',
    at.done + ' of ' + at.sets + ' sets done, ' + at.exDone + ' of ' + at.exN + ' exercises',
  );
}
/* on a computer: the session's exercises as a list to jump through, beside the cards */
function fitJump(at) {
  const el = $('#wkJump');
  if (!el) return;
  el.innerHTML = WK.items.length
    ? `<h4>This session</h4>${WK.items
        .map((it, i) => {
          const n = it.sets.filter(s => s.done).length,
            all = it.sets.length > 0 && n === it.sets.length;
          return `<button class="ft-j ${at.cur === i ? 'cur' : ''} ${all ? 'ok' : ''}" data-act="wkJump" data-i="${i}">${it.t.L ? `<span class="pb-l tn">${esc(it.t.L)}</span>` : ''}<span class="ell">${esc(exn(it.ex))}</span><small class="tn">${all ? ic('check') : n + '/' + it.sets.length}</small></button>`;
        })
        .join('')}`
    : '';
}
A.wkJump = ({ i }) => {
  if (!WK || !WK.items[+i]) return;
  WK.at = +i;
  renderPlayer();
  const el = $(`#wkList [data-ex="${+i}"]`);
  if (el)
    el.scrollIntoView({
      block: 'center',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
};
const fitWide = () => matchMedia('(min-width: 1000px)').matches && !!$('#wkJump') && $('#wkJump').offsetParent !== null;
function fitPlayer(b) {
  if (!$('#wkList'))
    b.innerHTML = `<div id="wkSide"><div id="wkVid" class="ft-vid" hidden></div><nav id="wkJump" class="ft-jump" aria-label="This session"></nav></div><div id="wkList"></div>`;
  const at = { ...sessionAt(WK.items), cur: nextAt(WK.items, WK.at) }; // follows the person, not the list
  let skip = -1,
    out = '';
  for (let i = 0; i < WK.items.length; i++) {
    const it = WK.items[i];
    if (i <= skip) continue; // a station, drawn inside its group's tile
    if (it.t.head) {
      skip = fitGroupEnd(i);
      out += fitClockCard(i);
    } else if (it.t.ss && !it.t.min && WK.items[i + 1] && !WK.items[i + 1].t.min) {
      // a superset or a circuit: its cards sit together
      let k = i;
      while (WK.items[k].t.ss && WK.items[k + 1] && !WK.items[k + 1].t.min) k++;
      let cards = '';
      for (let n = i; n <= k; n++) cards += fitCard(WK.items[n], n, at);
      out += fitGroupWrap(cards, k - i + 1);
      skip = k;
    } else out += fitCard(it, i, at);
  }
  $('#wkList').innerHTML =
    out +
    `<button class="btn ghost" data-act="wkAdd">${ic('plus')} Add an exercise</button>${WK.items.length ? '' : `<p class="empty">Add your first exercise to get going.</p>`}`;
  fitProgress(at);
  fitJump(at);
  const foot = b.closest('.sheet') && b.closest('.sheet').querySelector('.sheet-f');
  if (foot) foot.classList.toggle('wk-none', !WK.items.length);
  raceFoot();
  // on a computer the steps of the exercise in hand sit beside the cards, until the person shuts them
  if (fitWide() && FV < 0 && !FH.off && at.cur >= 0 && !WK.items[at.cur].t.min && FH.i !== at.cur) fitHow(at.cur);
}
/* called as the session's clock ticks: the time on a running group's tile, and what to do now */
function fitClockTick() {
  const t = WK && WK.timer;
  if (!t || t.clock === undefined) return;
  const i = t.clock,
    c = fitClockAt(i),
    time = $('#ftTime' + i),
    bar = $('#ftBar' + i),
    now = $('#ftNow' + i);
  if (time) {
    // the lead-in ending brings Finished and the rounds into reach
    if (time.classList.contains('lead') && !c.lead) return renderPlayer();
    time.textContent = c.face;
  }
  if (bar) bar.style.width = c.pct + '%';
  if (now) now.textContent = fitClockSay(i, c);
  if (WK.items[i].t.sp) rcSplitTick(i, c);
}
/* the clock stopped: every station not yet ticked is ticked at what was asked, so the work is kept */
function fitClockEnd(i, cap) {
  const head = WK.items[i];
  if (!head || !head.t.head) return;
  head.ran = 1;
  delete head.left;
  if (cap && head.t.st === 'fortime') head.cap = 1; // the cap came before the work was done
  for (let k = i; k <= fitGroupEnd(i); k++) {
    const s = WK.items[k].sets[0];
    if (!s || s.done) continue;
    if (head.t.sp && k - i >= (head.lg || []).length) continue; // with splits, only what was reached
    s.done = 1;
    if (s.r === '' || s.r == null) s.r = repsOf(WK.items[k].t.reps).hi || '';
  }
}
/* as the session is finished: a finisher with rounds counted or a time has its stations ticked, so its work and
   its result are kept even when no station was ticked by hand */
function fitFinishClocks() {
  WK.items.forEach((it, i) => {
    if (!it.t.head || !(it.rd > 0 || cleanFt(it.ft) || (it.lg && it.lg.length))) return;
    const ran = it.ran;
    fitClockEnd(i);
    ran ? 0 : delete it.ran;
  });
}
A.wkRound = ({ i, by }) => {
  const it = WK && WK.items[+i];
  if (!it) return;
  const most = it.t.st === 'fortime' && it.t.rounds ? it.t.rounds : 200;
  it.rd = clamp((it.rd || 0) + (+by || 1), 0, most);
  if (!it.rd) delete it.rd;
  if (+by > 0) {
    initAudio();
    beep(700, 70);
  }
  // the last round of a piece done for time stops its clock
  if (+by > 0 && it.t.st === 'fortime' && it.rd === most && WK.timer && WK.timer.clock === +i && !fitClockAt(+i).lead)
    return A.wkClockDone({ i });
  saveDraft();
  if (it.t.st === 'fortime') return renderPlayer();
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
  wgWorkout();
};
A.wkClockReset = ({ i }) => {
  const it = WK && WK.items[+i];
  if (!it) return;
  if (it.t.sp && it.lg && it.lg.length) rcKeep(it); // splits wiped by mistake can be put back
  for (const k of ['left', 'ran', 'ft', 'cap', 'lg', 'doneAt', ...(it.t.sp ? ['rd'] : [])]) delete it[k];
  saveDraft();
  renderPlayer();
};
I.wkRd = el => {
  const it = WK.items[+el.dataset.i],
    n = r0(num(el.value));
  if (!it) return;
  el.value === '' ? delete it.rd : (it.rd = clamp(n, 0, it.t.st === 'fortime' && it.t.rounds ? it.t.rounds : 200));
  saveDraft();
};
A.wkClockGo = ({ i }) => {
  initAudio();
  const it = WK.items[+i],
    t = it.t,
    total = t.min * 60,
    again = it.left > 0 && it.left < total;
  if (!again && t.sp && it.lg && it.lg.length) rcKeep(it); // the last set of splits can be put back
  if (!again) for (const k of ['ft', 'cap', 'rd', 'lg', 'doneAt']) delete it[k]; // a fresh start counts from nothing
  WK.timer = clockTimer(clockKind(t.st) || 'amrap', +i, total, again ? it.left : 0, Date.now(), again ? 0 : 3);
  delete it.left;
  delete it.ran;
  WK.at = +i;
  beep(520, 120);
  saveDraft();
  renderPlayer();
  wkClock();
  wgWorkout();
};
/* a piece done for time, finished: the clock stops and its time is the score */
A.wkClockDone = ({ i }) => {
  const head = WK && WK.items[+i],
    t = WK && WK.timer;
  if (!head || !t || t.clock !== +i) return;
  const n = timerNow(t, Date.now());
  if (n.lead > 0) return;
  if (head.t.sp && !rcAllLegs(+i)) return; // with splits the last one stops the clock
  WK.timer = null;
  fitClockEnd(+i);
  // with splits the time is the last station's own, so the parts always add up to it
  if (head.t.sp) head.doneAt = Date.now(); // the last tap can be taken back and the clock run on
  head.ft = cleanFt(Math.max(1, head.t.sp ? head.lg[head.lg.length - 1] : n.gone));
  delete head.cap;
  if (head.t.rounds) head.rd = head.t.rounds;
  beep(880, 300);
  buzz();
  saveDraft();
  renderPlayer();
  wkClock();
  wgWorkout();
};
/* the clock in the session's footer: a rest with what is next, or a finisher's clock with a way back to it */
function fitDock(t, now) {
  const n = timerNow(t, now),
    box = $('#wkRest'),
    clk = t.clock !== undefined;
  box.classList.toggle('clk', clk);
  box.classList.toggle('lead', n.lead > 0);
  box.classList.toggle('last', !n.lead && !t.up && n.left <= 3.05);
  $('#wkRestT').innerHTML = `<small>${n.lead > 0 ? 'Get ready' : esc(t.label)}</small> ${n.face}`;
  $('#wkRestN').textContent = clk ? '' : t.next ? 'Next: ' + t.next : '';
  $('#wkRestBar').style.width = n.pct + '%';
}
A.wkDockShow = () => {
  const el = WK && WK.timer && $('#ftClock' + WK.timer.clock);
  if (el)
    el.scrollIntoView({
      block: 'start',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
};
A.wkDockPause = () => WK && WK.timer && WK.timer.clock !== undefined && A.wkClockPause({ i: WK.timer.clock });

/* ---------- timers, and what the session does while it runs ---------- */
A.wkTimers = () => {
  const rests = [30, 60, 90, 120, 180];
  openSheet(
    `${sh('Timers')}<div class="sheet-b" id="wkTm"><div class="grp">Rest now</div><div class="ft-rests">${rests.map(s => `<button class="btn ghost" data-act="wkRestGo" data-s="${s}">${s === 60 ? '1 min' : fitRest(s)}</button>`).join('')}</div>
    <div class="list" style="margin-top:var(--s3)"><button class="res" data-act="timer"><span class="n">Interval timer</span><span class="k">${ic('chev-r')}</span><span class="s" style="white-space:normal">EMOM, AMRAP, Tabata or your own work and rest</span></button></div>
    <div class="grp">While you train</div>
    <label class="ft-sw"><span><b>Sounds</b><small>A tone when a rest ends, and through a finisher</small></span><input type="checkbox" data-on="wkMute" ${wkMuted() ? '' : 'checked'}></label>
    <label class="ft-sw"><span><b>Reps in reserve</b><small>A column on your lifts, to fill in for the sets you want to</small></span><input type="checkbox" data-on="wkRirSw" ${P.rirOn ? 'checked' : ''}></label>
    <button class="link small" data-act="stHelp" data-k="rir">What reps in reserve means</button></div>`,
  );
};
A.wkRestGo = ({ s }) => {
  if (!WK) return;
  if (WK.timer && WK.timer.clock !== undefined) return toast('A finisher is on the clock. Pause it first.');
  initAudio();
  WK.timer = restTimer(+s, Date.now(), fitNext());
  saveDraft();
  closeSheet();
  wkClock();
  wgWorkout();
};
I.wkMute = el => LS.set('ember:wkMute', !el.checked);
I.wkRirSw = el => {
  if (!!P.rirOn !== el.checked) A.wkRirOn();
};

/* ---------- a video, or Ember's own steps, in place ---------- */
/* the session's sheet was opened: nothing is playing, and the steps may open by themselves on a computer */
function fitPlayerOpen() {
  FV = -1;
  FH.i = -1;
  FH.off = 0;
}
let FV = -1;
const FH = { i: -1, off: 0 }; // the exercise whose steps are open, and whether the person shut them on a computer
/* how to do an exercise, in the box that stays put while sets are ticked: the diagram, the muscles, the coach's
   cue and Ember's steps. General guidance on how a movement is done. */
function fitHow(i) {
  const box = $('#wkVid'),
    it = WK && WK.items[i];
  if (!box || !it) return;
  const e = exOf(it.ex, TR.cx) || { m: '', m2: [], cue: '', steps: [] },
    map = fitMap(it.ex),
    mus = [e.m]
      .concat(e.m2 || [])
      .map(m => MUSCLES[m])
      .filter(Boolean),
    cue = it.t.cue || e.cue || '',
    soft = ['mobility', 'rehab'].includes(exg(it.ex));
  FV = -1;
  FH.i = i;
  box.hidden = false;
  box.classList.add('how');
  box.innerHTML = `<div class="ft-vh"><b class="ell">${esc(exn(it.ex))}</b><button class="icon-btn" data-act="wkVidX" aria-label="Close how to do it">${ic('x')}</button></div>
    <div class="ft-how" id="ftHow">${map ? `<div class="ft-hmap">${map}</div>` : ''}<div class="ft-hb">${mus.length ? `<p class="small"><b>${esc(mus[0])}</b>${mus.length > 1 ? `<span class="muted">, with ${esc(mus.slice(1).join(', ').toLowerCase())}</span>` : ''}</p>` : ''}${cue ? `<p class="small ft-hc">${esc(cue)}</p>` : ''}${
      e.mine
        ? e.steps && e.steps.length
          ? `<ol class="xp-steps">${e.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>`
          : ''
        : EXS[it.ex]
          ? `<div data-steps="${esc(it.ex)}"><div class="busy"><div class="spinner"></div></div></div>`
          : ''
    }${soft ? `<p class="tiny muted">General guidance on how the movement is done. It is not a diagnosis or a rehab plan.</p>` : ''}<button class="link small" data-act="exInfo" data-id="${esc(it.ex)}">Everything about this exercise</button></div></div>`;
  xpFill();
}
A.wkHow = ({ i }) => {
  FH.off = 0;
  if (FH.i === +i && $('#ftHow')) return A.wkVidX(); // a second tap puts it away
  fitHow(+i);
  const box = $('#wkVid');
  if (box && !fitWide()) box.scrollIntoView({ block: 'nearest' });
};
A.wkVid = async ({ i }) => {
  const box = $('#wkVid'),
    it = WK && WK.items[+i];
  if (!box || !it) return;
  const v = fitVid(it.t),
    head = `<div class="ft-vh"><b class="ell">${esc(exn(it.ex))}</b><button class="link small" data-act="wkHow" data-i="${+i}">Steps</button><button class="icon-btn" data-act="wkVidX" aria-label="Close the video">${ic('x')}</button></div>`;
  FV = +i;
  FH.i = -1;
  box.hidden = false;
  box.classList.remove('how');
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
  if (FV < 0 && FH.i >= 0) FH.off = 1; // the steps were shut: they do not open again by themselves
  FV = -1;
  FH.i = -1;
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
  const t = k === 'rir' ? RIR_HELP : setType(k) || (k === 'fortime' ? FOR_TIME : null);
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

/* ---------- the days a programme is trained on, asked as it starts ----------
   Peter's and Cillian's call of 9 December 2026: starting a programme said nothing about when, so nothing showed
   on the calendar until the person found the setting. Asked once, with a spread of days already picked, and
   skipped when the days picked already fit. It writes what the calendar's own setting writes. */
let FDY = null;
function fitDaysAsk(p) {
  const pl = plan(),
    n = p && p.days ? p.days.length : 0;
  if (!n || !daysAsk(n, pl.days)) return false;
  FDY = { n, days: daysFor(n, pl.days), name: p.n };
  openSheet(
    `${sh('When will you train?')}<div class="sheet-b" id="fdBody"></div><div class="sheet-f"><button class="btn ghost" data-act="close">Not now</button><button class="btn ember" data-act="fdSave">Save days</button></div>`,
  );
  fdDraw();
  return true;
}
function fdDraw() {
  const b = $('#fdBody');
  if (!b || !FDY) return;
  const off = FDY.days.length - FDY.n;
  b.innerHTML = `<p>${esc(FDY.name)} has ${FDY.n} ${FDY.n === 1 ? 'session' : 'sessions'} a week. Pick the days and each session goes on your calendar. You can change them at any time.</p>
    <div class="wds fd-wds">${WD.map((w, i) => `<button data-act="fdDay" data-wd="${i}" aria-pressed="${FDY.days.includes(i)}" aria-label="${WDL[i]}">${w}</button>`).join('')}</div>
    <p class="small ${off ? 'muted' : ''}" id="fdSay">${FDY.days.length ? esc(trainDaysWords(FDY.days)) + '.' : 'No days picked.'}${off ? ' ' + (off > 0 ? 'That is ' + off + ' more than the programme has.' : 'The programme has ' + -off + ' more.') : ''}</p>
    <label class="f" style="max-width:200px">Usual time, optional<input class="inp" type="time" id="fdTm" value="${esc(plan().tm || '')}"></label>`;
}
A.fdDay = ({ wd }) => {
  if (!FDY) return;
  const i = +wd;
  FDY.days = FDY.days.includes(i) ? FDY.days.filter(x => x !== i) : FDY.days.concat([i]).sort();
  const tm = /** @type {HTMLInputElement} */ ($('#fdTm')),
    was = tm ? tm.value : '';
  fdDraw();
  if ($('#fdTm')) /** @type {HTMLInputElement} */ ($('#fdTm')).value = was;
};
A.fdSave = () => {
  if (!FDY) return;
  if (!FDY.days.length) return toast('Pick at least one day, or choose Not now.');
  const pl = plan(),
    tm = /** @type {HTMLInputElement} */ ($('#fdTm')),
    days = FDY.days.slice();
  pl.days = days;
  if (!pl.since) pl.since = today();
  if (tm) pl.tm = /^\d\d:\d\d$/.test(tm.value) ? tm.value : '';
  FDY = null;
  closeSheet();
  planSave();
  toast('Training days saved: ' + trainDaysWords(days) + '.');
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
  for (const k of ['L', 'st', 'min', 'head', 'rir', 'rounds', 'sp']) if (it.t[k] !== undefined) fresh.t[k] = it.t[k];
  if (it.t.min) fresh.sets = fresh.sets.slice(0, 1); // against a clock there is one line
  for (const k of ['rd', 'left', 'ran', 'ft', 'cap', 'lg']) if (it[k] !== undefined) fresh[k] = it[k];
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
