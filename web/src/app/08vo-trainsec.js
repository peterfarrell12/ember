// @ts-check
/* A client's Training section, with an account (owner's approval of "Plan: a new Library, with training at its
   heart", December 2026). Everything here is worked out from what the client shares: the session summaries,
   the sets of their last twelve sessions (`train.sx` in the shared copy), their lifts, their programme and the
   days they train on. A sample client's sets are invented on the device from their sample programme, and
   say so. What the coach keeps (which sessions they reviewed, which loads they raised) is in the coach's own
   record of the client; a review and a raised load reach a client with their own account as something to see
   (`trv` and `load` in coach_assign), never as a change to their diary. The device-only tests keep the
   prototype's section (cvTraining). Rules on their own are in library.js. */

const TRS = { pick: /** @type {Record<string, boolean>} */ ({}) };

/* the client's programme as they follow it */
function trProgOf(c, D) {
  if (D.own) return D.rec.prog || null;
  const v = c.view;
  return v && v.profile && v.profile.prog && v.progs ? v.progs[v.profile.prog.id] || null : null;
}

/* a sample client's sets, invented from their programme's day and their lifts: the same each time */
function trSampleItems(c, D, s, prog) {
  const day = prog && prog.days ? prog.days.find(d => d.n === s.n) : null;
  if (!day) return [];
  let seed = 7;
  for (const ch of String(c.id) + s.id) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return day.items.map(it => {
    const L = D.lifts[it.ex],
      rp = parseReps(it.reps),
      top = rp.hi || rp.lo || 10,
      w = L && L.last && L.last[0] ? L.last[0][0] : exg(it.ex) === 'core' || exg(it.ex) === 'cond' ? 0 : 20,
      n = Math.max(1, (Number(it.sets) || 3) - (rnd() < 0.18 ? 1 : 0));
    return {
      ex: it.ex,
      n: exn(it),
      sets: Array.from({ length: n }, (_, j) => [w, Math.max(1, top - (j === n - 1 && rnd() < 0.4 ? 1 : 0))]),
    };
  });
}

/* the sessions, newest first, each with its sets where they were shared */
function trSessions(c, D, prog) {
  if (c.kind === 'sample')
    return D.sess.map((s, k) =>
      k < 12 && s.kind !== 'rehab' ? raceSampleSess({ ...s, items: trSampleItems(c, D, s, prog) }) : s,
    );
  if (!D.live) return D.sess;
  const sx = (c.view && c.view.train && c.view.train.sx) || [],
    by = new Map(sx.filter(x => x && x.id).map(x => [x.id, x]));
  return D.sess.map(s => (by.has(s.id) ? { ...s, ...by.get(s.id) } : s));
}

/* the programme day a session was: its own record where it has one, else the day of the same name */
function trDayOf(prog, s) {
  if (!prog || !prog.days) return null;
  if (typeof s.pd === 'number' && prog.days[s.pd] && prog.days[s.pd].n === s.n) return prog.days[s.pd];
  return prog.days.find(d => d.n === s.n) || (typeof s.pd === 'number' ? prog.days[s.pd] : null) || null;
}

const trRv = D => D.rec.rv || {};
const trWd = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const TR_ST = {
  done: 'Done',
  late: 'Done a day late',
  missed: 'Missed',
  extra: 'Extra session',
  today: 'Planned today',
  ahead: 'Planned',
  none: '',
};

function cvTrainSec(c, D) {
  const first = esc(D.first);
  if (!D.shares('training'))
    return `<section class="card wide"><h2>Training</h2><p class="empty">${first} does not share training with you, so there is nothing to show. They can turn it on in their Coach space.</p></section>${trSetup(c, D)}`;
  const prog = trProgOf(c, D),
    sess = trSessions(c, D, prog),
    tk = today(),
    days = calPlanDays(c, D),
    // count from when they started: with the coach, or their first session where the whole history is here
    oldest = sess.length && sess.length < 30 ? sess[sess.length - 1].d : '',
    since = [c.since || (D.rec && D.rec.since) || '', oldest].sort()[1],
    grid = adherenceGrid(tk, 8, k => days.includes(wdOf(k)) && (!since || k >= since), sess),
    last4 = sess.filter(s => s.d > addDays(tk, -28)),
    train4 = last4.filter(s => s.kind !== 'rehab'),
    withSets = sess.filter(s => Array.isArray(s.items) && s.items.length),
    done = setsDone(prog, withSets),
    want = done.reduce((a, r) => a + r.want, 0),
    got = done.reduce((a, r) => a + r.got, 0),
    prs = last4.reduce((a, s) => a + (s.prs || 0), 0),
    sample = c.kind === 'sample';
  const cell = (v, l, sub) =>
    `<div><b class="tn">${v}</b><span>${l}</span>${sub ? `<small class="muted">${sub}</small>` : ''}</div>`;
  const strip = `<section class="card wide trs-strip-c"><div class="between"><h2>Training</h2>${sample ? '<span class="pill">Sample</span>' : ''}</div><div class="trs-strip">${[
    cell(
      grid.pct == null ? '–' : grid.pct + '%',
      'Planned sessions done',
      grid.plan ? grid.hit + ' of ' + grid.plan + ', 8 weeks' : 'No training days set',
    ),
    cell(String(train4.length), 'Sessions, 4 weeks', grid.extra ? grid.extra + ' extra in 8 weeks' : ''),
    cell(
      want ? Math.round((got / want) * 100) + '%' : '–',
      'Sets done',
      want ? 'of those asked for' : 'No sets shared yet',
    ),
    cell(String(prs), 'Records, 4 weeks', ''),
    cell(sess[0] ? esc(niceDate(sess[0].d)) : '–', 'Last session', sess[0] ? esc(sess[0].n) : ''),
  ].join(
    '',
  )}</div>${sample ? `<p class="tiny muted" style="margin-top:12px">${esc(D.first)} is a sample client: the sessions, sets and lifts here are invented, to show what you will see when a client shares training with you.</p>` : ''}</section>`;
  return `${strip}${raceDeskCard(c, D)}${trGrid(grid, days)}${trProgCard(c, D, prog)}${trReview(c, D, sess, prog)}${trLifts(c, D)}${trVolume(sess, done)}${trCardio(D)}${trMovement(c, D)}${trRehab(c, D)}${trSetup(c, D)}`;
}

/* planned days against sessions, eight weeks */
function trGrid(g, days) {
  const legend = ['done', 'late', 'missed', 'extra']
    .map(k => `<span><i class="trs-c ${k}"></i>${TR_ST[k]}</span>`)
    .join('');
  return `<section class="card stack wide" id="trsGrid"><div class="between"><h2>Planned and done</h2><span class="small muted">${days.length ? days.length + ' days a week' : 'No training days'}</span></div>
    ${
      days.length
        ? `<div class="trs-grid" role="table" aria-label="Planned and done, eight weeks"><div class="trs-row trs-h" role="row"><span></span>${trWd.map(d => `<span role="columnheader">${d}</span>`).join('')}</div>${g.rows
            .map(
              r =>
                `<div class="trs-row" role="row"><span class="tiny muted">${esc(wkDate(r.w))}</span>${r.cells.map(x => `<span class="trs-c ${x.st}" role="cell" title="${esc(longDate(x.k) + (TR_ST[x.st] ? ': ' + TR_ST[x.st] : ''))}"></span>`).join('')}</div>`,
            )
            .join(
              '',
            )}</div><div class="trs-leg tiny muted">${legend}</div><p class="tiny muted">A planned day missed and trained the next day counts as done.</p>`
        : `<p class="small muted">Set the days they train on and each one is checked against what they log.</p>`
    }</section>`;
}

/* their programme, laid out by day */
function trProgCard(c, D, prog) {
  const st = c.st || {},
    first = esc(D.first),
    lib = D.rec.progId && S.progs[D.rec.progId];
  // a programme given to start on a later day (08vr-schedule.js)
  const on = D.rec.progOn > today() ? D.rec.progOn : '',
    onLine = on
      ? `<p class="small" id="trsOn">${ic('cal')} ${esc((S.progs[D.rec.progId] || TEMPLATES.find(t => t.id === D.rec.progId) || { n: 'The new programme' }).n)} starts ${esc(midDate(on))}${c.kind === 'live' ? `: it reaches ${first} that day, to accept` : ''}.</p>`
      : '';
  if (!prog)
    return `<section class="card stack wide" id="trsProg"><div class="between"><h2>Programme</h2><button class="link" data-act="pgmOpen">Give one</button></div>${onLine || `<p class="small muted">${first} is not on a programme from you yet. Give one from your Library, or build one below.</p>`}</section>`;
  const next = D.own ? prog.days[(D.rec.progAt || 0) % prog.days.length] : null;
  return `<section class="card stack wide" id="trsProg"><div class="between"><div><h2>${esc(prog.n || st.progN || 'Programme')}</h2><p class="small muted">${[st.progWk ? 'Week ' + st.progWk + (st.progWeeks ? ' of ' + st.progWeeks : '') : '', lbPl(prog.days.length, 'day') + ' a week', next ? 'next: ' + esc(next.n) : ''].filter(Boolean).join(' · ')}</p></div><div class="row lb-acts" style="margin:0">${D.own ? `<button class="btn sm ghost" data-act="coEditProg">${ic('edit')} Edit for ${first}</button>` : ''}${lib ? `<button class="btn sm ghost" data-act="lbOpen" data-id="p:${esc(lib.id)}">${ic('book')} Open in Library</button>` : ''}<button class="btn sm ghost" data-act="pgmOpen">Change</button></div></div>${onLine}
    <div class="trs-days">${prog.days.map((d, i) => lbDayCard(d, i, prog, false)).join('')}</div>
    ${trShowHtml(c, D, lib || prog)}
    ${D.own && next ? `<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ember" data-act="coStart" style="width:auto">${ic('play', 'fill')} Run ${esc(next.n)} with ${first}</button><button class="btn sm ghost" data-act="coCopyPlan" style="width:auto">Copy as text</button></div>` : ''}
    ${D.live && c.link ? `<div class="between"><span class="small ${D.rec.hold ? '' : 'muted'}">${D.rec.hold ? 'Paused ' + inDate(D.rec.hold.d) + (D.rec.hold.why ? ': ' + esc(D.rec.hold.why) : '') : 'Away or ill? Pause it and it carries on from the same session.'}</span><button class="link" data-act="coHold" id="coHold">${D.rec.hold ? 'Start it again' : 'Pause'}</button></div>` : ''}</section>`;
}

/* Tempo and reps in reserve for this one client: the programme's own switches, changed for them alone. It is the
   coach's own note until the programme is sent again; a client the coach tracks by hand has it at once. */
function trShowHtml(c, D, prog) {
  if (!guided() || !prog || c.kind === 'me') return '';
  const s = showOf(prog, D.rec.show),
    base = showOf(prog),
    first = esc(D.first),
    b = (f, l) => `<button class="chip-b" data-act="trShow" data-f="${f}" aria-pressed="${s[f]}">${l}</button>`,
    own = s.tempo !== base.tempo || s.rir !== base.rir;
  return `<div class="trs-show" id="trsShow"><span class="small"><b>In ${first}'s workout</b></span><div class="chips">${b('tempo', 'Tempo')}${b('rir', 'Reps in reserve')}</div><span class="tiny muted">${own ? `Different from the programme, for ${first} only.` : 'As the programme has it. Change either for ' + first + ' alone.'}</span></div>`;
}
A.trShow = ({ f }) => {
  if (f !== 'tempo' && f !== 'rir') return;
  const c = getClient(CC),
    r = c && recOf(c.id),
    prog = r && (S.progs[r.progId] || TEMPLATES.find(t => t.id === r.progId) || r.prog);
  if (!prog) return;
  const now = showOf(prog, r.show),
    base = showOf(prog),
    next = { ...now, [f]: !now[f] },
    over = {};
  // only what differs from the programme is kept
  for (const k of ['tempo', 'rir']) if (next[k] !== base[k]) over[k] = next[k];
  const o = cleanShowOver(over);
  o ? (r.show = o) : delete r.show;
  if (c.kind !== 'live' && r.prog) r.prog.show = next;
  saveCO();
  renderClient();
  const first = c.name.split(' ')[0],
    what = f === 'tempo' ? 'Tempo' : 'Reps in reserve';
  if (c.kind === 'live' && r.progId)
    toast(`${what} ${next[f] ? 'on' : 'off'} for ${first}. It reaches them when the programme is sent again.`, '', {
      label: 'Send it now',
      act: 'trShowSend',
    });
  else toast(`${what} ${next[f] ? 'on' : 'off'} for ${first}.`);
};
A.trShowSend = async () => {
  const c = getClient(CC),
    r = c && recOf(c.id);
  if (!r || !r.progId) return;
  await assignItem(c.id, 'prog', r.progId);
  renderClient();
};

/* each session, planned against done, and whether the coach has looked at it */
function trReview(c, D, sess, prog) {
  const rv = trRv(D),
    list = sess.slice(0, 14),
    open = list.filter(s => s.kind !== 'rehab' && !rv[s.id] && s.d > addDays(today(), -14)).length;
  return `<section class="card stack wide" id="trsSess"><div class="between"><h2>Sessions</h2><span class="small muted">${open ? open + ' to review' : list.length ? 'All reviewed' : ''}</span></div>${
    list.length
      ? `<div class="trs-list">${list
          .map((s, k) => {
            const day = trDayOf(prog, s),
              asked = day ? day.items.reduce((a, it) => a + (Number(it.sets) || 0), 0) : 0,
              didN = (s.items || []).reduce((a, it) => a + (it.sets || []).length, 0),
              part = s.items && s.items.length && asked ? Math.min(100, Math.round((didN / asked) * 100)) : null;
            return `<button class="trs-s" data-act="trSess" data-i="${k}"><span class="trs-sd"><b>${esc(s.n)}</b><small class="muted">${esc(niceDate(s.d))}${s.dur ? ' · ' + s.dur + ' min' : ''}${s.sets ? ' · ' + s.sets + ' sets' : ''}${s.prs ? ' · ' + lbPl(s.prs, 'record') : ''}</small></span><span class="trs-sm">${part != null ? `<span class="trs-p ${part >= 90 ? 'good' : part >= 60 ? '' : 'low'}">${part}% of plan</span>` : ''}${s.hurt ? `<span class="pill bad">Something hurt</span>` : ''}${s.cn ? ic('chat') : ''}${rv[s.id] ? `<span class="tiny muted">Reviewed</span>` : s.kind !== 'rehab' ? `<span class="trs-dot" aria-label="Not reviewed"></span>` : ''}</span></button>`;
          })
          .join('')}</div>`
      : `<p class="empty">No sessions logged yet.</p>`
  }</section>`;
}
A.trSess = ({ i }) => {
  const c = getClient(CC);
  if (!c) return;
  const D = cvData(c),
    prog = trProgOf(c, D),
    s = trSessions(c, D, prog)[+i];
  if (!s) return;
  const day = trDayOf(prog, s),
    spl = guided() ? s.spl || [] : [], // a time for every run and station (07g-race.js)
    rows = (s.items && s.items.length ? plannedVsDone(day, s) : []).filter(
      r => !spl.some(x => (x.ex || []).includes(r.ex)),
    ),
    rv = trRv(D)[s.id],
    sets = x => {
      // the same weight throughout reads as "75 kg × 8, 8, 7"
      const xs = x || [],
        // reps left in reserve, where the client logged them, after the sets: "RIR 2, 1, 1"
        rir = xs.some(z => z.length > 2) ? ' · RIR ' + xs.map(z => (z.length > 2 ? z[2] : '–')).join(', ') : '';
      return (
        (xs.length > 1 && xs.every(z => z[0] === xs[0][0])
          ? (xs[0][0] ? xs[0][0] + ' kg × ' : '') + xs.map(z => z[1]).join(', ')
          : xs.map(z => (z[0] ? z[0] + ' kg × ' : '') + z[1]).join(', ')) + rir
      );
    };
  openSheet(
    `${sh(s.n)}<div class="sheet-b"><div class="row" style="flex-wrap:wrap;gap:6px"><span class="pill">${esc(niceDate(s.d))}</span>${s.dur ? `<span class="pill">${s.dur} min</span>` : ''}${s.vol ? `<span class="pill">${fmt(s.vol)} kg lifted</span>` : ''}${s.rpe && s.kind !== 'rehab' ? `<span class="pill">Effort ${s.rpe}/10</span>` : ''}${s.prs ? `<span class="pill gold">${lbPl(s.prs, 'record')}</span>` : ''}${c.kind === 'sample' ? '<span class="pill">Sample</span>' : ''}</div>
    ${s.hurt ? `<div class="banner">${ic('alert')}<span>${esc(D.first)} said something hurt in this session. Ask them about it before the next one.</span></div>` : ''}
    ${s.cn ? `<div class="cmt" style="cursor:default">${ic('chat')}<span><b>${esc(D.first)}</b> ${esc(s.cn)}</span></div>` : ''}
    ${rcSplitsHtml({ ...s, spl }, trSessions(c, D, prog), c.kind === 'sample')}
    ${
      rows.length
        ? `<div class="trs-pv"><div class="trs-pvh tiny muted"><span>Exercise</span><span>Asked</span><span>Done</span></div>${rows
            .map(r => {
              const n = r.sets.length,
                want = r.plan ? Number(r.plan.sets) || 0 : 0,
                short = r.plan && n < want;
              return `<div class="trs-pvr ${!r.plan ? 'add' : short ? 'short' : ''}"><span>${esc(exn(r.plan || { ex: r.ex }))}${!r.plan ? ' <small class="muted">not in the plan</small>' : ''}</span><span class="tn">${r.plan ? esc(r.plan.sets + ' × ' + r.plan.reps) : '–'}</span><span class="tn">${n ? esc(sets(r.sets)) : '<span class="muted">Not done</span>'}${short && n ? ` <small class="muted">${n} of ${want}</small>` : ''}</span></div>`;
            })
            .join(
              '',
            )}</div>${day ? '' : `<p class="tiny muted">This session is not a day of their programme, so there is nothing to set it against.</p>`}`
        : spl.length
          ? ''
          : `<p class="small muted">${D.live ? 'The sets of their last twelve sessions are shared; this one has only its summary.' : 'Only the summary was kept for this one.'}</p>`
    }
    ${c.link && s.id ? cmtMine(c, 'sess', s.id) : ''}</div>
    <div class="sheet-f row trs-sf" style="gap:8px;flex-wrap:wrap">${s.id ? likeBtn(c, likeOfSess(s)) : ''}${c.link && s.id ? `<button class="btn ghost" data-act="cmtOn" data-k="sess" data-d="${s.d}" data-id="${esc(s.id)}" data-n="${esc(s.n)}">${ic('chat')} Comment</button>` : ''}<button class="btn ${rv ? 'ghost' : 'ember'}" data-act="trRev" data-id="${esc(s.id)}">${rv ? 'Reviewed ' + esc(niceDate(dkey(new Date(rv))).toLowerCase()) + '. Undo' : 'Mark reviewed'}</button></div>`,
    true,
  );
};
/* the coach looked at a session: kept in their record, and a client with an account sees "Reviewed by" */
A.trRev = async ({ id }) => {
  const c = getClient(CC);
  if (!c || !id) return;
  const r = recOf(c.id);
  r.rv = { ...(r.rv || {}) };
  if (r.rv[id]) delete r.rv[id];
  else r.rv[id] = Date.now();
  // the newest sixty are enough: a session older than that is not reviewed now
  r.rv = Object.fromEntries(
    Object.entries(r.rv)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 60),
  );
  saveCO();
  if (c.kind === 'live' && c.uid) await pushAssign(c.uid, 'trv', { ids: Object.keys(r.rv).slice(0, 30) });
  closeSheet();
  renderClient();
  toast(r.rv[id] ? 'Marked reviewed' : 'No longer marked reviewed');
};

/* the main lifts as a table, and the ones ready to go up, raised together */
function trLifts(c, D) {
  const lifts = c.kind === 'sample' ? sampleProgress(c, D).lifts : D.lifts,
    rows = liftTable(lifts, today(), isLift).slice(0, 10),
    ready = cvReady(c, D),
    load = D.rec.load || {},
    first = esc(D.first);
  if (!rows.length && !ready.length)
    return `<section class="card wide" id="trsLifts"><h2>Lifts</h2><p class="empty">Lifts show once ${first} logs weighted sets.</p></section>`;
  const d = v =>
    v == null
      ? '<span class="muted">–</span>'
      : `<span class="${v > 0 ? 'up' : v < 0 ? 'down' : ''}">${v > 0 ? '+' : ''}${v}</span>`;
  return `<section class="card stack wide" id="trsLifts"><div class="between"><h2>Lifts</h2>${srcBadge('AI')}</div>
    ${
      rows.length
        ? `<div class="trs-tw"><table class="trs-t"><thead><tr><th>Lift</th><th class="n">Best now</th><th class="n">4 weeks</th><th class="n">8 weeks</th><th class="n hide-s">Best set</th><th class="n hide-s">Last top set</th><th class="hide-s"></th></tr></thead><tbody>${rows
            .map(
              r =>
                `<tr><td>${esc(exn(r.id))}</td><td class="n tn"><b>${r.now} kg</b></td><td class="n tn">${d(r.d4)}</td><td class="n tn">${d(r.d8)}</td><td class="n tn hide-s">${r.best.w} × ${r.best.r}</td><td class="n tn hide-s">${r.last.w} × ${r.last.r} <small class="muted">${esc(niceDate(r.last.d))}</small></td><td class="hide-s">${spark(r.trend)}</td></tr>`,
            )
            .join(
              '',
            )}</tbody></table></div><p class="tiny muted">Best now is a one-rep best worked out from the sets ${first} logged, not tested. The change is against the best up to four and eight weeks ago.</p>`
        : ''
    }
    ${
      ready.length
        ? `<div id="trsReady"><div class="between"><b class="small">Ready to go up</b>${D.live || D.own ? `<button class="btn sm ember" data-act="trRaise" style="width:auto" id="trRaise">Raise ${ready.filter(r => TRS.pick[r.id] !== false && !(load[r.id] && load[r.id].w >= r.next)).length || ''}</button>` : ''}</div>${ready
            .map(r => {
              const done = load[r.id] && load[r.id].w >= r.next;
              return `<label class="trs-up ${done ? 'done' : ''}"><input type="checkbox" data-on="trPick" data-id="${esc(r.id)}" ${done ? 'disabled checked' : TRS.pick[r.id] === false ? '' : 'checked'}><span><b>${esc(r.n)}</b>: ${r.w} kg for ${r.reps.join(', ')}, the top of the range in every set.</span><span class="tn">${done ? 'Raised to ' + load[r.id].w + ' kg' : r.w + ' → <b>' + r.next + ' kg</b>'}</span></label>`;
            })
            .join(
              '',
            )}<p class="tiny muted">${D.live ? `Raised loads go into ${first}'s programme as the weight to use next time, marked as raised by you. They can still change it in the session.` : `Raised loads are kept in your record of ${first} and used when you run their session.`}</p></div>`
        : ''
    }</section>`;
}
I.trPick = el => {
  TRS.pick[el.dataset.id] = /** @type {HTMLInputElement} */ (el).checked;
  const b = $('#trRaise'),
    n = $$('#trsReady input[type=checkbox]:not(:disabled)').filter(
      x => /** @type {HTMLInputElement} */ (x).checked,
    ).length;
  if (b) b.textContent = 'Raise ' + (n || '');
};
A.trRaise = async () => {
  const c = getClient(CC);
  if (!c) return;
  const D = cvData(c),
    r = recOf(c.id),
    load = { ...(r.load || {}) },
    pick = cvReady(c, D).filter(x => TRS.pick[x.id] !== false && !(load[x.id] && load[x.id].w >= x.next));
  if (!pick.length) return toast('Tick the lifts to raise first.');
  for (const x of pick) load[x.id] = { w: x.next, d: today() };
  // a raise is kept until it is older than eight weeks
  const old = addDays(today(), -56);
  r.load = Object.fromEntries(Object.entries(load).filter(([, v]) => v.d >= old));
  if (c.kind === 'live' && c.uid) {
    const ok = await pushAssign(c.uid, 'load', {
      list: Object.entries(r.load).map(([ex, v]) => ({ ex, w: v.w, d: v.d })),
    });
    if (!ok) return;
  }
  saveCO();
  cvLog(c.id, 'Raised ' + pick.map(x => exn(x.id) + ' to ' + x.next + ' kg').join(', '));
  renderClient();
  toast(
    c.kind === 'live'
      ? 'Raised. ' + D.first + ' sees the new weight at the start of their next session.'
      : 'Raised, in your record of ' + D.first + '.',
  );
};

/* sets a week by muscle group over four weeks, against a general range, and the balance between them */
function trVolume(sess, done) {
  const from = addDays(today(), -28),
    mg = {};
  for (const s of sess) {
    if (s.d <= from || s.kind === 'rehab') continue;
    const tally = s.mg || {};
    if (!s.mg) for (const it of s.items || []) tally[exg(it.ex)] = (tally[exg(it.ex)] || 0) + (it.sets || []).length;
    for (const [g, n] of Object.entries(tally)) if (GROUPS[g] && g !== 'mobility') mg[g] = (mg[g] || 0) + n / 4;
  }
  // finer than the groups: sets by the main muscle of each exercise, from the sessions whose sets were sent
  const fine = {};
  let fineN = 0;
  for (const s of sess) {
    if (s.d <= from || s.kind === 'rehab' || !(s.items || []).some(it => Array.isArray(it.sets))) continue;
    fineN++;
    for (const it of s.items) {
      const e = EXS[it.ex],
        n = Array.isArray(it.sets) ? it.sets.length : 0;
      if (e && e.m && e.m !== 'full' && !['mobility', 'rehab', 'cond'].includes(e.g) && n)
        fine[e.m] = (fine[e.m] || 0) + n;
    }
  }
  const fineRows = Object.entries(fine).sort((a, b) => b[1] - a[1]);
  const rows = Object.entries(mg)
    .map(([g, n]) => ({ g, n: Math.round(n * 10) / 10 }))
    .filter(r => r.n)
    .sort((a, b) => b.n - a.n);
  const low = done.filter(r => r.pct < 80).slice(0, 4);
  if (!rows.length && !low.length) return '';
  const top = Math.max(SET_RANGE[1], ...rows.map(r => r.n)),
    b = balance(mg),
    ratio = (x, y) => (x && y ? Math.round((x / y) * 10) / 10 : null),
    pp = ratio(b.push, b.pull),
    ul = ratio(b.upper, b.lower);
  return `<section class="card stack" id="trsVol"><h2>Volume and balance</h2>${
    rows.length
      ? `<div class="trs-vol">${rows
          .map(
            r =>
              `<div class="trs-vr"><span>${esc(GROUPS[r.g])}</span><span class="trs-vb"><i class="${setZone(r.n)}" style="width:${Math.round((r.n / top) * 100)}%"></i><em style="left:${Math.round((SET_RANGE[0] / top) * 100)}%;width:${Math.round(((SET_RANGE[1] - SET_RANGE[0]) / top) * 100)}%"></em></span><b class="tn">${r.n}</b></div>`,
          )
          .join(
            '',
          )}</div><p class="tiny muted">Working sets a week, the last four weeks. The shaded band is ${SET_RANGE[0]} to ${SET_RANGE[1]}, a general range for building muscle, not a target for everyone.</p>${pp || ul ? `<p class="small">${[pp ? 'Push to pull ' + pp + ' to 1' : '', ul ? 'upper to lower ' + ul + ' to 1' : ''].filter(Boolean).join(', ')}.</p>` : ''}`
      : ''
  }${fineRows.length > 1 ? `<div id="trsFine"><b class="small">By muscle, from ${fineN === 1 ? 'the last session' : 'the last ' + fineN + ' sessions'} sent in full</b><div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px">${fineRows.map(([m, n]) => `<span class="pill">${MUSCLES[m]} ${n}</span>`).join('')}</div><p class="tiny muted">Sets counted for the main muscle of each exercise only.</p></div>` : ''}${low.length ? `<div><b class="small">Sets most often left out</b>${low.map(r => `<div class="between small" style="padding:5px 0;border-top:1px solid var(--line)"><span>${esc(exn(r.ex))}</span><span class="tn">${r.got} of ${r.want} · ${r.pct}%</span></div>`).join('')}</div>` : ''}</section>`;
}

/* cardio and other exercise from the days they share */
function trCardio(D) {
  const rows = Object.keys(D.days || {})
    .sort()
    .reverse()
    .flatMap(k => ((D.days[k] || {}).x || []).filter(x => x && !x.tr).map(x => ({ ...x, d: k })))
    .slice(0, 8);
  if (!rows.length) return '';
  const min = rows.reduce((a, x) => a + (Number(x.min) || 0), 0);
  return `<section class="card stack" id="trsCardio"><div class="between"><h2>Cardio and other exercise</h2><span class="small muted">${fmt(min)} min</span></div>${rows.map(x => `<div class="between small" style="padding:6px 0;border-top:1px solid var(--line)"><span>${esc(x.n || 'Exercise')}</span><span class="muted tn">${esc(niceDate(x.d))} · ${x.min || 0} min</span></div>`).join('')}<p class="tiny muted">From the last fortnight of their diary.</p></section>`;
}

/* their rehab plan, as before; general guidance, never a diagnosis */
function trRehab(c, D) {
  const st = c.st || {},
    rec = D.rec,
    rp = D.own && rec.rehab ? rehabPlan(rec.rehab.id) : null;
  return `<section class="card stack" id="trsRehab"><div class="between"><h2>Rehab</h2><button class="link" data-act="coPick" data-what="rehab">${st.rehabN ? 'Change' : 'Give a plan'}</button></div><p class="small ${st.rehabN ? '' : 'muted'}">${st.rehabN ? esc(st.rehabN) + ' · phase ' + st.rehabPh + (rp ? ' of ' + rp.phases.length + ': ' + esc(rp.phases[rec.rehab.phase].n) : '') + (st.pain != null ? ' · last pain score ' + st.pain + '/10' : '') : 'No rehab plan.'}</p>
    ${rp ? `<button class="btn sm" data-act="coRehabGo" style="width:auto">${ic('play', 'fill')} Run the rehab session</button><div class="row" style="gap:16px;flex-wrap:wrap">${rec.rehab.phase < rp.phases.length - 1 ? `<button class="link" data-act="coRehabPhase" data-n="1">Move to phase ${rec.rehab.phase + 2}</button>` : ''}${rec.rehab.phase > 0 ? `<button class="link" data-act="coRehabPhase" data-n="-1">Back a phase</button>` : ''}<button class="link" data-act="coRehabPhase" data-n="0" style="color:var(--muted)">End rehab</button></div>` : ''}
    <p class="tiny muted">Rehab plans are general guidance, not a diagnosis or treatment.</p></section>`;
}

/* building and setting up, below what they did */
function trSetup(c, D) {
  return `${trTop(c, D)}${cgDaysCard(c)}${cgStepsCard(c)}${cgPackCard(c)}${D.own ? `<div class="two"><button class="btn sm ghost" data-act="coQuick">${ic('play', 'fill')} Quick session</button><button class="btn sm ghost" data-act="coLogSess">${ic('edit')} Add one by hand</button></div>` : ''}`;
}

/* ---------- the client's side: what their coach did with their training ---------- */
const trCoachName = () => (CG.coach && CG.coach.coach_name) || 'your coach';
/* a load the coach raised, until the client has trained that lift since */
function coachLoad(ex) {
  const L = (P.co && P.co.load) || null;
  if (!L || !Array.isArray(L.list) || (WK && WK.client)) return null;
  const x = L.list.find(y => y && y.ex === ex && num(y.w) > 0);
  if (!x) return null;
  const h = (lifts()[ex] || {}).h || [],
    last = h.length ? h[h.length - 1][0] : '';
  return last && last > x.d ? null : { w: num(x.w), by: trCoachName() };
}
/* whether the coach marked one of their sessions reviewed */
const coachReviewed = id => {
  const v = P.co && P.co.trv;
  return v && Array.isArray(v.ids) && v.ids.includes(id) ? trCoachName() : '';
};
