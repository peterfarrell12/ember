/* ================= v3: training, rehab, recovery, tasks ================= */
let TR = null;
S.progs = {};
const defaultTR = () => ({ lifts: {}, sess: [], rehab: null, rplans: {}, rlog: {}, ready: {}, cx: {} });
const saveTR = () => Store.put('meta', 'train', TR);
const lifts = () =>
  WK && WK.client && CO.clients[WK.client]
    ? CO.clients[WK.client].lifts || (CO.clients[WK.client].lifts = {})
    : TR.lifts;
const exn = it =>
  typeof it === 'string' ? (EXS[it] && EXS[it].n) || (TR.cx[it] && TR.cx[it].n) || it : it.name || exn(it.ex);
const exg = id => (EXS[id] && EXS[id].g) || (TR.cx[id] && TR.cx[id].g) || 'legs';
const isLift = id => LIFT_GROUPS.includes(exg(id));
/* what a row's reps are counted in: reps, seconds, minutes, metres, kilometres or calories (progplan.js) */
const parseReps = s => repsUnit(s);
const itemLine = it =>
  it.sets +
  ' × ' +
  it.reps +
  (it.rest ? ' · rest ' + (it.rest >= 120 && it.rest % 60 === 0 ? it.rest / 60 + ' min' : it.rest + ' s') : '');
const mmss = s => Math.floor(s / 60) + ':' + pad(Math.floor(s % 60));
let actx = null;
function initAudio() {
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
  } catch (e) {}
}
/* A short buzz where the phone can (Android; iPhones ignore it), for a rest or an interval ending in a pocket. */
function buzz() {
  try {
    if (navigator.vibrate) navigator.vibrate(180);
  } catch (e) {}
}
/* Keeps the screen on while a timer is running, where the browser allows it; asked for again when the app comes back. */
let wakeLock = null,
  wakeWanted = false;
async function keepAwake(on) {
  wakeWanted = on;
  try {
    const wl = /** @type {any} */ (navigator).wakeLock;
    if (on && !wakeLock && wl) {
      wakeLock = await wl.request('screen');
      wakeLock.addEventListener('release', () => (wakeLock = null));
    } else if (!on && wakeLock) {
      const w = wakeLock;
      wakeLock = null;
      await w.release();
    }
  } catch (e) {
    wakeLock = null;
  }
}
document.addEventListener('visibilitychange', () => {
  if (wakeWanted && document.visibilityState === 'visible') keepAwake(true);
});
/* the session's tones can be switched off from its Timers sheet; kept on the device */
const wkMuted = () => !!LS.get('ember:wkMute');
function beep(f = 880, ms = 200) {
  try {
    if (!actx || wkMuted()) return;
    const o = actx.createOscillator(),
      g = actx.createGain();
    o.frequency.value = f;
    o.connect(g);
    g.connect(actx.destination);
    g.gain.setValueAtTime(0.18, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + ms / 1000);
    o.start();
    o.stop(actx.currentTime + ms / 1000);
  } catch (e) {}
}

/* ---------- programs ---------- */
const activeProg = () => {
  const p = P.prog && S.progs[P.prog.id] && S.progs[P.prog.id].days.length ? S.progs[P.prog.id] : null;
  if (p && p.blocks && guided()) progRoll(p); // a programme in blocks moves on by date (07f-fitness.js)
  return p;
};
function daysHtml(p, startable) {
  if (guided()) return fitDaysHtml(p, startable);
  return p.days
    .map(
      (
        d,
        i,
      ) => `<div class="card"><div class="between"><h2>${esc(d.n)}</h2>${startable ? `<button class="btn sm ghost" data-act="trainDay" data-i="${i}">${ic('play', 'fill')} Start</button>` : `<span class="muted small">${d.items.length} exercises</span>`}</div>${d.focus || d.goal ? `<p class="small muted" style="margin:2px 0 var(--s2)">${esc(d.focus || d.goal)}</p>` : ''}
    ${d.items.map((it, j) => `<div class="entry" style="cursor:default"><span class="n">${ssTag(d.items, j)}${esc(exn(it))}</span><span class="k muted small">${esc(it.sets + ' × ' + it.reps)}</span>${it.note ? `<span class="s">${esc(it.note)}</span>` : ''}</div>`).join('')}${ssNote(d.items)}</div>`,
    )
    .join('');
}
A.progs = () => {
  const mine = Object.values(S.progs),
    act = activeProg();
  openSheet(
    `${sh('Programmes')}<div class="sheet-b">
    <div class="two"><button class="act" data-act="progAI">${ic('spark')}<span>Build one for me<small>Goal, days, kit</small></span></button><button class="act" data-act="progNew">${ic('edit')}<span>Make my own<small>Your routine</small></span></button></div>
    ${mine.length ? `<div class="grp">Yours</div><div class="list">${mine.map(p => `<button class="res" data-act="progView" data-id="${p.id}"><span class="n">${esc(p.n)}</span><span class="k">${act && act.id === p.id ? '<span class="pill good">Active</span>' : ''}</span><span class="s">${p.days.length} day${p.days.length === 1 ? '' : 's'} a week${p.weeks ? ' · ' + p.weeks + ' weeks' : ''}</span></button>`).join('')}</div>` : ''}
    <div class="grp">Ready-made</div><div class="list">${TEMPLATES.map(t => `<button class="res" data-act="tplView" data-id="${t.id}"><span class="n">${esc(t.n)}</span><span class="k"><span class="pill">${esc(t.tag)}</span></span><span class="s" style="white-space:normal">${esc(t.about)}</span></button>`).join('')}</div></div>`,
    true,
  );
};
A.tplView = ({ id }) => {
  const t = TEMPLATES.find(x => x.id === id);
  openSheet(
    `${sh(t.n)}<div class="sheet-b"><p class="muted">${esc(t.about)} Runs for ${t.weeks} weeks.</p>${daysHtml(t)}</div><div class="sheet-f">${isCoach() ? coachBtn('prog', id) : `<button class="btn ember" data-act="progUse" data-tpl="${id}">Start this programme</button>`}</div>`,
    true,
  );
};
A.progView = ({ id }) => {
  const p = S.progs[id];
  if (!p) return;
  const act = activeProg() && P.prog.id === id;
  openSheet(
    `${sh(p.n)}<div class="sheet-b">${p.about ? `<p class="muted">${esc(p.about)}</p>` : ''}${ruleLine(p)}${guided() ? fitBlocksLine(p, act) : ''}${daysHtml(p, act)}</div><div class="sheet-f"><button class="btn ghost" style="width:auto" data-act="progDelete" data-id="${id}" aria-label="Delete programme">${ic('trash')}</button><button class="btn ghost" style="width:auto" data-act="progEdit" data-id="${id}" aria-label="Edit programme">${ic('edit')}</button>${isCoach() ? coachBtn('prog', id) : act ? '' : `<button class="btn ember" data-act="progUse" data-id="${id}">Make this my programme</button>`}</div>`,
    true,
  );
};
function saveProg(p) {
  p.ed = Date.now(); // when it was last changed, for the coach's Library
  S.progs[p.id] = p;
  Store.put('programs', p.id, p);
}
A.progUse = ({ id, tpl }) => {
  if (tpl) {
    const t = TEMPLATES.find(x => x.id === tpl);
    const p = clone({ id: newId(), n: t.n, about: t.about, weeks: t.weeks, days: t.days, src: 'tpl' });
    saveProg(p);
    id = p.id;
  }
  P.prog = { id, at: 0, n: 0, started: progStart(S.progs[id], today()) }; // one made for a race counts back from it
  saveProfile();
  closeAll();
  S.tab = 'train';
  render();
  // with an account: which days it is trained on, asked once as it starts (07f-fitness.js)
  if (guided() && fitDaysAsk(S.progs[id])) return;
  toast('Programme set. Your first session is ready.');
};
/* The programme under way is asked about first, and any one deleted can be put back from the toast: the button is a
   small bin beside Edit, and one stray tap took weeks of a coach's work with it. */
let progGone = null;
A.progDelete = ({ id, sure }) => {
  const p = S.progs[id],
    on = !!(P.prog && P.prog.id === id);
  if (guided() && p && on && sure !== '1')
    return void openSheet(
      `${sh('Delete this programme?')}<div class="sheet-b" id="pgDel"><p>You are on ${esc(p.n)} now. Deleting it takes its sessions off your calendar. The workouts you have done stay in your history.</p></div><div class="sheet-f"><button class="btn ghost" data-act="progDelete" data-id="${esc(id)}" data-sure="1">Delete it</button><button class="btn" data-act="close">Keep it</button></div>`,
    );
  progGone = p ? { p, at: on ? P.prog : null } : null;
  delete S.progs[id];
  Store.del('programs', id);
  if (on) {
    P.prog = null;
    saveProfile();
  }
  closeAll();
  render();
  toast('Programme deleted', '', guided() && p ? { act: 'progBack', label: 'Undo' } : null);
};
A.progBack = () => {
  if (!progGone) return;
  const { p, at } = progGone;
  progGone = null;
  S.progs[p.id] = p;
  Store.put('programs', p.id, p);
  if (at && !P.prog) {
    P.prog = at;
    saveProfile();
  }
  render();
  toast(p.n + ' is back');
};
A.progAI = () => {
  const sel = (id, opts) =>
    `<select class="inp" id="${id}">${opts.map(o => `<option>${o}</option>`).join('')}</select>`;
  openSheet(
    `${sh('Build a programme')}<div class="sheet-b" id="aiBody">
    <label class="f">Main goal${sel('aiGoal', ['Build muscle', 'Get stronger', 'Lose fat and keep muscle', 'Hybrid race performance', 'Field sport performance', 'Padel or tennis performance', 'Running performance', 'General fitness'])}</label>
    <div class="grid2"><label class="f">Days a week${sel('aiDays', [3, 2, 4, 5, 6])}</label><label class="f">Session length${sel('aiLen', ['60 minutes', '30 minutes', '45 minutes', '75 minutes'])}</label></div>
    <label class="f">Kit${sel('aiKit', ['Full gym', 'Dumbbells and a bench', 'Bands and bodyweight', 'Bodyweight only'])}</label>
    <label class="f">Experience${sel('aiLvl', ['Trained for a year or more', 'New to lifting', 'Trained for several years'])}</label>
    <label class="f">Anything to work around, optional<input class="inp" id="aiNote" placeholder="Matches on Sundays. Tight hips." autocomplete="off"></label>
  </div><div class="sheet-f"><button class="btn ember" data-act="progAIGo">${ic('spark')} Write my programme</button></div>`,
    true,
  );
};
const CATALOG = () =>
  Object.values(EXS)
    .map(e => e.id + ': ' + e.n + ' (' + e.g + ', ' + EQUIP[e.eq].toLowerCase() + ')')
    .join('\n');
function cleanItems(items) {
  return (Array.isArray(items) ? items : [])
    .map(it => {
      if (!it) return null;
      let ex = EXS[it.ex] ? it.ex : '';
      const name = String(it.name || '')
        .trim()
        .slice(0, 60);
      if (!ex && name) {
        const hit = exNamed(name);
        if (hit) ex = hit.id;
        else {
          ex = 'x' + newId();
          TR.cx[ex] = { n: name, g: 'rehab' };
        }
      }
      return ex
        ? {
            ex,
            sets: clamp(r0(num(it.sets, 3)), 1, 10),
            reps: String(it.reps || '10').slice(0, 14),
            rest: clamp(r0(num(it.rest, 60)), 0, 600),
            ...(it.note ? { note: String(it.note).slice(0, 90) } : {}),
          }
        : null;
    })
    .filter(Boolean);
}
A.progAIGo = async () => {
  if (!AI.sample)
    return toast(
      'Building a programme needs Ember AI, which is not available in this view. Pick a ready-made one instead.',
    );
  const v = id => $(id).value;
  const ask = `Goal: ${v('#aiGoal')}. ${v('#aiDays')} sessions a week of about ${v('#aiLen')}. Kit: ${v('#aiKit')}. Experience: ${v('#aiLvl')}.${v('#aiNote').trim() ? ' Work around: ' + v('#aiNote').trim().slice(0, 300) + '.' : ''}`;
  const body = $('#aiBody'),
    foot = topSheet().querySelector('.sheet-f');
  foot.classList.add('hide');
  body.innerHTML = `<div class="busy"><div class="spinner"></div>Writing your programme</div>`;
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
    const p = {
      id: newId(),
      n: String(r.name || 'My programme').slice(0, 50),
      about: String(r.about || '').slice(0, 200),
      weeks: clamp(r0(num(r.weeks, 8)), 1, 26),
      days,
      src: 'ai',
    };
    saveProg(p);
    saveTR();
    closeAll();
    A.progView({ id: p.id });
  } catch (e) {
    closeSheet();
    toast(aiError(e));
  }
};

/* ---------- program and rehab plan editor ---------- */
let PE = null;
A.progNew = () => openEditor({ kind: 'prog', p: { id: '', n: '', days: [{ n: 'Day 1', focus: '', items: [] }] } });
A.progEdit = ({ id }) => openEditor({ kind: 'prog', p: clone(S.progs[id]) });
function openEditor(pe) {
  PE = pe;
  closeAll();
  const rh = pe.kind === 'rehab';
  openSheet(
    `${sh(rh ? 'Rehab plan' : pe.p.id ? 'Edit programme' : 'New programme')}<div class="sheet-b" id="peBody"></div><div class="sheet-f"><button class="btn" data-act="peSave">Save ${rh ? 'and start' : 'programme'}</button></div>`,
    true,
  );
  renderEditor();
}
function renderEditor() {
  const b = $('#peBody');
  if (!b) return lbAfterEdit(); // the Library's builder edits the same PE, on a page (08vn-library.js)
  const rh = PE.kind === 'rehab',
    w = rh ? 'phase' : 'day';
  b.innerHTML = `<label class="f">Name<input class="inp" value="${esc(PE.p.n)}" placeholder="${rh ? 'Physio plan' : 'My routine'}" data-on="peName" autocomplete="off"></label>
    ${PE.p.days
      .map(
        (
          d,
          i,
        ) => `<div class="card stack"><input class="inp" value="${esc(d.n)}" data-on="peDay" data-i="${i}" aria-label="Name of this ${w}">
      <div>${d.items.map((it, j) => `<button class="entry" data-act="peItem" data-i="${i}" data-j="${j}"><span class="n">${ssTag(d.items, j)}${esc(exn(it))}</span><span class="k muted small">${ic('edit')}</span><span class="s">${esc(itemLine(it))}${it.note ? ' · ' + esc(it.note) : ''}</span></button>`).join('') || `<p class="empty">No exercises yet.</p>`}</div>
      <button class="addline" data-act="peAdd" data-i="${i}">${ic('plus')} Add an exercise</button>${peBlockLinks(d, i)}${PE.p.days.length > 1 ? `<button class="link" data-act="peDelDay" data-i="${i}" style="align-self:flex-start;color:var(--muted)">Remove this ${w}</button>` : ''}</div>`,
      )
      .join('')}
    <button class="btn ghost" data-act="peAddDay">${ic('plus')} Add a ${w}</button>${rh ? '' : ruleCard(PE.p)}`;
}
I.peName = el => (PE.p.n = el.value);
I.peDay = el => (PE.p.days[+el.dataset.i].n = el.value);
A.peAddDay = () => {
  PE.p.days.push({ n: (PE.kind === 'rehab' ? 'Phase ' : 'Day ') + (PE.p.days.length + 1), focus: '', items: [] });
  renderEditor();
};
A.peDelDay = ({ i }) => {
  PE.p.days.splice(+i, 1);
  renderEditor();
};
A.peAdd = ({ i }) =>
  openPicker(id => {
    PE.p.days[+i].items.push({
      ex: id,
      sets: 3,
      reps: exg(id) === 'mobility' ? '30s' : isLift(id) ? '8-12' : '10',
      rest: isLift(id) ? 90 : 30,
    });
    renderEditor();
  });
A.peItem = ({ i, j }) => {
  const it = PE.p.days[+i].items[+j];
  openSheet(`${sh(exn(it))}<div class="sheet-b"><div class="grid3"><label class="f">Sets<input class="inp" id="piS" inputmode="numeric" value="${it.sets}"></label><label class="f">Reps or time<input class="inp" id="piR" value="${esc(it.reps)}"></label><label class="f">Rest, s<input class="inp" id="piT" inputmode="numeric" value="${it.rest || 0}"></label></div>
    <label class="f">Note, optional<input class="inp" id="piN" value="${esc(it.note || '')}" autocomplete="off"></label>${(isCoach() && coachingOn()) || lbMe() ? `${lbMe() ? '' : `<label class="f">Your video of this exercise, optional<input class="inp" id="piU" value="${esc(it.url || '')}" maxlength="300" placeholder="A link to your own demo" autocomplete="off" autocapitalize="none"></label>`}<div class="grid2"><label class="f">Tempo, optional<input class="inp" id="piTp" maxlength="16" value="${esc(it.tempo || '')}" placeholder="3-1-1" autocomplete="off"></label><label class="f">Effort, optional<input class="inp" id="piE" maxlength="24" value="${esc(it.effort || '')}" placeholder="RPE 8, or 2 in reserve" autocomplete="off"></label></div><label class="f">Load as a share of ${lbMe() ? 'your' : 'their'} best, in %, optional<input class="inp" id="piPc" inputmode="numeric" maxlength="3" value="${it.pct || ''}" placeholder="75" autocomplete="off"></label><label class="f">${lbMe() ? 'You can' : 'They can'} swap it for, optional<input class="inp" id="piA" maxlength="120" value="${esc((it.alt || []).join(', '))}" placeholder="Goblet squat, leg press" autocomplete="off"></label><button class="chk" id="piSS" data-act="cgPageOpen" aria-pressed="${it.ss ? 'true' : 'false'}"><span class="tb"></span><span>${guided() ? 'Pair with the next exercise' : 'Superset with the next exercise'}</span></button>${guided() ? `<div class="grid3"><label class="f">Set type<select class="inp" id="piSt">${ST_PICK.map(t => `<option value="${t.k}" ${cleanSt(it.st) === t.k ? 'selected' : ''}>${esc(t.short || t.n)}</option>`).join('')}</select></label><label class="f">Minutes, for an AMRAP, EMOM or For time<input class="inp" id="piMin" inputmode="numeric" maxlength="2" value="${isTimed(it) ? cleanMin(it.min) : ''}" placeholder="10"></label><label class="f">Reps in reserve<input class="inp" id="piRir" maxlength="5" value="${esc(it.rir || '')}" placeholder="1-2" autocomplete="off"></label></div>` : ''}` : ''}<p class="tiny muted">Reps can be a number, a range like 8-12, a hold like 30s, a distance like 400 m, or calories on a machine like 15 cal.</p></div>
    <div class="sheet-f"><button class="btn ghost" style="width:auto" data-act="piDel" aria-label="Remove exercise">${ic('trash')}</button><button class="btn" data-act="piOk">Done</button></div>`);
  A.piOk = () => {
    it.sets = clamp(r0(num($('#piS').value, 3)), 1, 12);
    it.reps = $('#piR').value.trim() || '10';
    it.rest = clamp(r0(num($('#piT').value)), 0, 900);
    const n = $('#piN').value.trim();
    if (n) it.note = n;
    else delete it.note;
    if ($('#piTp')) {
      if ($('#piU')) {
        const u = safeUrl($('#piU').value.trim());
        if (u) it.url = u;
        else delete it.url;
      }
      // what a coach adds to an exercise: how fast, how hard, what it can be swapped for, and whether it pairs with the next
      const put = (k, v) => (v && (!Array.isArray(v) || v.length) ? (it[k] = v) : delete it[k]);
      put('tempo', $('#piTp').value.trim().slice(0, 16));
      put('effort', $('#piE').value.trim().slice(0, 24));
      put('pct', (p => (p >= 30 && p <= 105 ? p : 0))(r0(num($('#piPc').value))));
      put(
        'alt',
        $('#piA')
          .value.split(',')
          .map(x => x.trim().slice(0, 40))
          .filter(Boolean)
          .slice(0, 4),
      );
      put('ss', $('#piSS').getAttribute('aria-pressed') === 'true' ? 1 : 0);
      if ($('#piSt')) {
        put('st', cleanSt($('#piSt').value));
        put('rir', cleanRir($('#piRir').value));
        isTimed(it) ? (it.min = cleanMin($('#piMin').value)) : delete it.min;
      }
    }
    closeSheet();
    renderEditor();
  };
  A.piDel = () => {
    PE.p.days[+i].items.splice(+j, 1);
    closeSheet();
    renderEditor();
  };
};
A.peSave = () => {
  const p = PE.p;
  p.n = (p.n || '').trim();
  if (!p.n) return toast('Give it a name.');
  p.days = p.days.filter(d => d.items.length);
  if (!p.days.length) return toast('Add at least one exercise.');
  if (PE.kind === 'client') {
    const c = CO.clients[PE.cid];
    c.prog = { n: p.n, weeks: (c.prog && c.prog.weeks) || 0, days: p.days };
    saveCO();
    saveTR();
    const cid = PE.cid;
    closeAll();
    render();
    A.coClient({ id: cid });
    toast('Programme updated');
    return;
  }
  if (PE.kind === 'rehab') {
    const id = p.id || 'c' + newId();
    TR.rplans[id] = {
      id,
      n: p.n,
      intro: 'Your own plan.',
      custom: true,
      phases: p.days.map(d => ({ n: d.n, goal: d.focus || '', items: d.items })),
    };
    startRehab(id);
    return;
  }
  if (!p.id) p.id = newId();
  saveProg(p);
  saveTR();
  progChanged(p.id); // a coach's clients on this programme can be sent the change
  if (!activeProg()) P.prog = { id: p.id, at: 0, n: 0, started: today() };
  saveProfile();
  closeAll();
  S.tab = 'train';
  render();
  toast('Programme saved');
};

/* ---------- exercise picker and library ---------- */
let PK = null;
function openPicker(cb, title = 'Add an exercise', g = '') {
  if (guided()) return xbPick(cb, title, g); // with an account, the one exercise browser (07e-exercises.js)
  PK = { cb, q: '', g };
  openSheet(
    `${sh(title)}<div class="sheet-b"><div class="searchbar">${ic('search')}<input id="pkQ" type="text" placeholder="Search ${Object.keys(EXS).length} exercises" data-on="pk" autocomplete="off" autocapitalize="off"></div>
    <select class="inp" id="pkG" data-on="pk" aria-label="Type"><option value="">All types</option>${Object.entries(
      GROUPS,
    )
      .map(([k, v]) => `<option value="${k}" ${k === g ? 'selected' : ''}>${v}</option>`)
      .join('')}</select><div id="pkList"></div></div>`,
    true,
  );
  renderPicker();
}
const EX_ALIAS = {
  bicep: ['arms:curl', 'chin-up'],
  biceps: ['arms:curl', 'chin-up'],
  tricep: ['tricep', 'pushdown', 'skull', 'dip'],
  triceps: ['tricep', 'pushdown', 'skull', 'dip'],
  abs: ['core'],
  ab: ['core'],
  pecs: ['chest'],
  lats: ['back'],
  delts: ['shoulders'],
  quads: ['squat', 'leg extension', 'leg press', 'lunge'],
  hams: ['hamstring', 'romanian', 'leg curl'],
  calves: ['calf'],
  cardio: ['cond'],
};
/* Two-word names people type for one exercise: the search also looks for the listed name. */
const EX_SAID = [
  [/\bpress[- ]?ups?\b/, 'push-up'],
  [/\bsit ?ups?\b/, 'sit-up'],
  [/\bpull ?ups?\b/, 'pull-up'],
  [/\bchin ?ups?\b/, 'chin-up'],
  [/\bstep ?ups?\b/, 'step-up'],
];
function renderPicker() {
  const typed = PK.q.trim().toLowerCase(),
    said = EX_SAID.reduce((t, [re, to]) => t.replace(re, to), typed),
    qs = [typed].concat(said !== typed ? [said] : []).map(t => t.split(/\s+/).filter(Boolean));
  const all = Object.values(EXS).concat(
    Object.entries(TR.cx).map(([id, c]) => ({ id, n: c.n, g: c.g, eq: 'other', mine: true })),
  );
  // a word finds an exercise by its name, by the name run together ("pullup" finds Pull-up), by its short name
  // ("rdl", "ohp"), by its muscle group, or by what people call the muscle ("bicep" finds the curls)
  const squash = t => t.replace(/[^a-z0-9]/g, ''),
    rank = (e, t) => {
      const n = e.n.toLowerCase(),
        ts = squash(t),
        id = String(e.id).toLowerCase();
      if (ts.length >= 3 && (id === ts || id === ts.replace(/s$/, ''))) return 0;
      if (n.startsWith(t)) return 1;
      if (n.includes(' ' + t)) return 2;
      if (ts.length >= 3 && (squash(n).includes(ts) || id.includes(ts))) return 3;
      if (e.g === t || (GROUPS[e.g] || '').toLowerCase() === t) return 4;
      if (
        (EX_ALIAS[t] || []).some(a =>
          a.includes(':') ? e.g === a.split(':')[0] && n.includes(a.split(':')[1]) : n.includes(a) || e.g === a,
        )
      )
        return 4;
      return n.includes(t) ? 5 : -1;
    };
  const score = e => {
    let best = -1;
    for (const q of qs) {
      const r = q.map(t => rank(e, t));
      if (r.every(x => x >= 0)) {
        const worst = Math.max(0, ...r);
        best = best < 0 ? worst : Math.min(best, worst);
      }
    }
    return best;
  };
  const hits = all
    .map(e => ({ e, r: score(e) }))
    .filter(x => (!PK.g || x.e.g === PK.g) && x.r >= 0)
    .sort((a, b) => a.r - b.r)
    .map(x => x.e)
    .slice(0, 80);
  $('#pkList').innerHTML =
    (hits.length
      ? `<div class="list">${hits.map(e => `<button class="res" data-act="pkPick" data-id="${e.id}"><span class="n">${esc(e.n)}</span><span class="k muted small">${lifts()[e.id] && lifts()[e.id].pr ? 'Best ' + r0(lifts()[e.id].pr) + ' kg' : ''}</span><span class="s">${GROUPS[e.g] || ''}${e.mine ? ' · yours' : ' · ' + EQUIP[e.eq]}</span></button>`).join('')}</div>`
      : `<p class="empty">Nothing matches.</p>`) +
    (PK.q.trim().length > 2
      ? `<button class="btn sm ghost" data-act="pkNew" style="margin-top:10px">${ic('plus')} Add "${esc(PK.q.trim())}" as my own exercise</button>`
      : '');
}
I.pk = () => {
  PK.q = $('#pkQ').value;
  PK.g = $('#pkG').value;
  renderPicker();
};
A.pkPick = ({ id }) => {
  const cb = PK.cb;
  if (!PK.keep) {
    closeSheet();
    // chosen from an exercise's own page, or from a copy made there: the page and the list under it close too
    for (let k = 0; k < 3 && guided() && XB.pick; k++) closeSheet();
  }
  if (guided()) xbTouch(id);
  cb(id);
};
A.pkNew = () => {
  const id = 'x' + newId();
  TR.cx[id] = { n: PK.q.trim().slice(0, 60), g: PK.g || 'legs' };
  saveTR();
  A.pkPick({ id });
};
/* Browsing the library: an exercise opens over the list, so closing it comes back to the search you were in. */
A.exLib = () => {
  if (guided()) return xbBrowse();
  openPicker(id => A.exInfo({ id }), 'Exercise library');
  PK.keep = true;
};
A.exInfo = ({ id }) => {
  if (guided()) return xpOpen(id);
  const mine = TR.cx[id] || {},
    e = EXS[id] || { n: exn(id), g: exg(id), eq: mine.eq || 'other', cue: mine.cue || '' },
    L = lifts()[id];
  let chart = '';
  if (L && L.h && L.h.length > 1) {
    const v = L.h.map(h => h[1] * (1 + h[2] / 30)),
      lo = Math.min(...v) * 0.97,
      hi = Math.max(...v) * 1.03,
      W = 320,
      H = 90;
    const pts = v
      .map(
        (y, i) =>
          (8 + ((W - 16) * i) / (v.length - 1)).toFixed(1) +
          ',' +
          (8 + (H - 26) * (1 - (y - lo) / (hi - lo || 1))).toFixed(1),
      )
      .join(' ');
    chart = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Strength over time"><polyline points="${pts}" fill="none" stroke="var(--ember)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/><text x="8" y="${H - 4}">${niceDate(L.h[0][0])}</text><text x="${W - 8}" y="${H - 4}" text-anchor="end">${niceDate(L.h[L.h.length - 1][0])}</text></svg>`;
  }
  // each session's best set, newest first, and the heaviest of them
  let hist = '';
  if (L && L.h && L.h.length) {
    const top = L.h.reduce((b, h) => (h[1] > b[1] ? h : b), L.h[0]);
    hist = `<div class="grp">Your history</div><div class="list">${L.h
      .slice(-10)
      .reverse()
      .map(
        h =>
          `<div class="res" style="cursor:default"><span class="n tn">${h[1]} kg × ${h[2]}</span><span class="k muted small tn">${r0(h[1] * (1 + h[2] / 30))} kg est. max</span><span class="s">${niceDate(h[0])}${h === top ? ' · heaviest' : ''}</span></div>`,
      )
      .join(
        '',
      )}</div><p class="tiny muted">The best set of each session. The estimated one-rep max is worked out from weight and reps.</p>`;
  }
  openSheet(`${sh(e.n)}<div class="sheet-b"><div class="row"><span class="pill">${GROUPS[e.g] || 'Exercise'}</span><span class="pill">${EQUIP[e.eq] || 'Your exercise'}</span></div>${e.cue ? `<p>${esc(e.cue)}</p>` : ''}
    ${L && (L.pr || L.last) ? `<div class="card stack">${L.pr ? `<div><span class="num" style="font-size:30px">${r0(L.pr)} kg</span> <span class="muted small">best estimated one-rep max</span></div><div class="small muted tn">${[90, 80, 70, 60].map(p => p + '% is ' + round25((L.pr * p) / 100) + ' kg').join(' · ')}</div>` : ''}${L.note ? `<div class="small">${ic('pen')} ${esc(L.note)}</div>` : ''}${L.last ? `<div class="small">Last time: ${esc(L.last.map(s => (s[0] ? s[0] + ' kg × ' : '') + s[1]).join(', '))}</div>` : ''}${chart}</div>${hist}` : `<p class="small muted">No sessions logged for this one yet.</p>`}</div>`);
};

/* ---------- workout player ---------- */
let WK = LS.get('ember:wk'),
  wkTimer = 0;
const saveDraft = () => {
  WK ? LS.set('ember:wk', WK) : LS.del('ember:wk');
  wgWorkout(); // the lock screen follows the session
};
function suggest(it) {
  const up = coachLoad(it.ex);
  if (up) return { w: up.w, tip: 'Raised by ' + up.by + ' to ' + up.w + ' kg.', coach: 1 };
  const L = lifts()[it.ex];
  if (!L || !L.last || !L.last.length) return { w: '', tip: '' };
  const ws = L.last.map(s => s[0]).filter(w => w > 0);
  if (!ws.length) return { w: '', tip: '' };
  const w = Math.max(...ws),
    rp = parseReps(it.reps);
  if (rp.u === 'reps' && rp.hi && L.last.length >= (it.sets || 1) && L.last.every(s => s[1] >= rp.hi && s[0] >= w)) {
    const up = w >= 40 ? 2.5 : w >= 10 ? 1 : 0.5;
    return { w: w + up, tip: 'You hit ' + rp.hi + ' on every set last time, so go up to ' + (w + up) + ' kg.' };
  }
  return { w, tip: '' };
}
const mkItem = it => {
  const s = ruleSuggest(it, suggest(it));
  return {
    ex: it.ex,
    sets: Array.from({ length: it.sets || 3 }, () => ({ w: s.w, r: '', done: 0 })),
    t: {
      reps: it.reps || '',
      rest: it.rest || 0,
      note: it.note || '',
      ...(it.url ? { url: it.url } : {}),
      ...(it.tempo ? { tempo: String(it.tempo).slice(0, 16) } : {}),
      ...(it.effort ? { effort: String(it.effort).slice(0, 24) } : {}),
      ...(it.pct >= 30 && it.pct <= 105 ? { pct: r0(it.pct) } : {}),
      ...(Array.isArray(it.alt) && it.alt.length ? { alt: it.alt.slice(0, 4).map(x => String(x).slice(0, 40)) } : {}),
      ...(it.ss ? { ss: 1 } : {}),
      ...(it.vid ? { vid: String(it.vid).slice(0, 200) } : {}),
      ...(it.cue ? { cue: String(it.cue).slice(0, 200) } : {}),
    },
    tip: s.tip,
  };
};
function startSession(name, items, meta = {}) {
  initAudio();
  WK = {
    name,
    start: Date.now(),
    kind: meta.kind || 'train',
    progId: meta.progId || '',
    pd: typeof meta.pd === 'number' ? meta.pd : -1,
    client: meta.client || '',
    items: [],
    pain: 0,
    rpe: 7,
    timer: null,
  };
  WK.items = items.map(mkItem);
  fitSessionMeta(items); // letters, set types, the clock and reps in reserve (07f-fitness.js)
  saveDraft();
  openPlayer();
}
A.trainStart = () => {
  const p = activeProg();
  if (!p) return A.progs();
  const d = p.days[P.prog.at % p.days.length];
  startSession(d.n, d.items, { progId: p.id, pd: P.prog.at % p.days.length });
};
A.trainDay = ({ i }) => {
  const p = activeProg();
  const d = p.days[+i];
  P.prog.at = +i;
  startSession(d.n, d.items, { progId: p.id, pd: +i });
};
/* a session already under way is never replaced without a word: it opens, and can be finished or discarded there */
A.quickStart = () => {
  if (WK) {
    openPlayer();
    return toast('You have a session in progress. Finish or discard it first.');
  }
  startSession('Workout', [], {});
};
A.wkResume = () => openPlayer();
let wkGone = null;
A.wkDiscard = () => {
  wkGone = WK;
  WK = null;
  saveDraft();
  render();
  toast('Session discarded', '', { act: 'wkUndiscard', label: 'Undo' });
};
A.wkUndiscard = () => {
  if (!wkGone || WK) return;
  WK = wkGone;
  wkGone = null;
  saveDraft();
  render();
  toast('Session restored');
};
function openPlayer() {
  closeAll();
  openSheet(
    `<div class="sheet-h"><h3>${esc(WK.name)}${WK.client && CO.clients[WK.client] ? `<span class="small muted" style="display:block;font-family:var(--body);font-weight:600">with ${esc(CO.clients[WK.client].name)}</span>` : ''}</h3><span class="pill tn" id="wkClock">0:00</span>${guided() ? `<button class="icon-btn" data-act="wkTimers" aria-label="Timers and sounds">${ic('timer')}</button>` : ''}<button class="icon-btn" data-act="wkHide" aria-label="Close and keep for later">${ic('x')}</button></div>${guided() ? `<div class="wk-prog" id="wkProg" role="img" hidden></div>` : ''}<div class="sheet-b" id="wkBody"></div>
    <div class="sheet-f" style="flex-direction:column">${
      guided()
        ? `<div class="wk-dock hide" id="wkRest"><div class="wk-dt"><b class="tn" id="wkRestT"></b><span class="tiny muted ell" id="wkRestN"></span></div><div class="wk-db rest"><button class="btn sm ghost" data-act="wkRestAdj" data-n="-15" aria-label="15 seconds less">-15</button><button class="btn sm ghost" data-act="wkRestAdj" data-n="15" aria-label="15 seconds more">+15</button><button class="btn sm" data-act="wkSkip">Skip</button></div><div class="wk-db clock"><button class="btn sm ghost" data-act="wkDockPause">Pause</button><button class="btn sm" data-act="wkDockShow">Show</button></div><i class="ft-bar wk-dbar"><u id="wkRestBar"></u></i></div>`
        : `<div class="row hide" id="wkRest"><b class="tn" id="wkRestT" style="min-width:92px"></b><span class="tiny muted ell" id="wkRestN"></span><div class="grow prog"><i id="wkRestBar"></i></div><button class="link" data-act="wkRestAdj" data-n="-15">-15</button><button class="link" data-act="wkRestAdj" data-n="15">+15</button><button class="link" data-act="wkSkip">Skip</button></div>`
    }
    ${WK.kind === 'rehab' ? `<label class="f">Pain during this session, 0 is none and 10 is the worst: <b id="wkPainV" style="color:var(--ink)">${WK.pain || 0}</b><input type="range" min="0" max="10" step="1" value="${WK.pain || 0}" id="wkPain" data-on="wkPain"></label>` : ''}
    ${WK.kind === 'train' && !(finNew() && !WK.client) ? `<label class="f">How hard was it, 1 easy to 10 all out: <b id="wkRpeV" style="color:var(--ink)">${WK.rpe || 7}</b><input type="range" min="1" max="10" step="1" value="${WK.rpe || 7}" id="wkRpe" data-on="wkRpe"></label>` : ''}
    ${!WK.client && typeof hasCoach === 'function' && hasCoach() && guided() ? `<details class="wk-cn"><summary class="small">A note for ${esc(CG.coach.coach_name)}, optional</summary><textarea class="inp" id="wkCn" rows="2" maxlength="280" placeholder="Felt strong on the squats" data-on="wkCn">${esc(WK.cn || '')}</textarea><label class="row small" style="gap:8px"><input type="checkbox" id="wkHurt" data-on="wkHurt" ${WK.hurt ? 'checked' : ''}> Something hurt</label></details>` : ''}
    <button class="btn ember" data-act="wkFinish">${ic('check')} Finish session</button></div>`,
    true,
  );
  const w = sheets[sheets.length - 1];
  w._locked = true;
  if (guided()) w.classList.add('wk-dlg'); // on a computer: the cards with the steps and the session beside them
  w._onClose = () => {
    clearInterval(wkTimer);
    keepAwake(false);
  };
  if (guided()) fitPlayerOpen();
  renderPlayer();
  clearInterval(wkTimer);
  wkTimer = setInterval(wkClock, 400);
  wkClock();
}
let wkSeen = 0; // when the session's clock was last looked at, for the tones due since
function wkClock() {
  if (!WK || !$('#wkClock')) return clearInterval(wkTimer);
  $('#wkClock').textContent = mmss((Date.now() - WK.start) / 1000);
  const t = WK.timer,
    box = $('#wkRest'),
    now = Date.now();
  if (!t) {
    wkSeen = 0;
    return box.classList.add('hide');
  }
  const left = (t.end - now) / 1000;
  // with an account: a tick on the last seconds, a tone as a finisher starts and at each minute of an EMOM
  if (guided() && wkSeen && left > 0)
    for (const c of timerCues(t, wkSeen, now)) {
      if (c === 'tick') beep(600, 70);
      else if (c === 'go') beep(880, 260);
      else if (c === 'minute') beep(660, 160);
    }
  wkSeen = now;
  if (left <= 0) {
    wkSeen = 0;
    beep(t.then ? 660 : 880, guided() ? 320 : 200);
    buzz();
    keepAwake(false);
    WK.timer = null;
    if (t.clock !== undefined) {
      if (guided()) fitClockEnd(t.clock, 1); // the stations are ticked: the work was done against the clock
      setTimeout(renderPlayer, 0); // the clock card offers Start again
    }
    if (t.then) {
      const s = WK.items[t.then[0]] && WK.items[t.then[0]].sets[t.then[1]];
      if (s && !s.done) setDone(t.then[0], t.then[1]);
    }
    box.classList.add('hide');
    saveDraft();
    return;
  }
  box.classList.remove('hide');
  if (!wakeWanted) keepAwake(true); // the screen stays on while a rest is counting down
  if (guided()) {
    fitDock(t, now);
    if (t.clock !== undefined) fitClockTick(); // the group's own tile shows the same clock
    return;
  }
  $('#wkRestT').textContent = t.label + ' ' + mmss(Math.ceil(left));
  if ($('#wkRestN')) $('#wkRestN').textContent = t.next ? 'Next: ' + t.next : '';
  // an EMOM sounds at the top of every minute
  if (t.every) {
    const m = Math.floor((t.total - left) / t.every);
    if (m > (t.m || 0)) {
      t.m = m;
      beep(660, 160);
    }
  }
  $('#wkRestBar').style.width = clamp(100 - (left / t.total) * 100, 0, 100) + '%';
  if (t.clock !== undefined && guided()) fitClockTick(); // the group's own tile shows the same clock
}
function renderPlayer() {
  const b = $('#wkBody');
  if (!b) return;
  if (guided()) return fitPlayer(b); // with an account: a video on every exercise, chips, last time (07f-fitness.js)
  b.innerHTML =
    WK.items
      .map((it, i) => {
        const rp = parseReps(it.t.reps),
          L = lifts()[it.ex],
          g = exg(it.ex);
        const showW = (!['cond', 'mobility'].includes(g) && rp.u === 'reps') || it.sets.some(s => s.w !== '');
        const hold = rp.u === 's' || rp.u === 'min';
        return `<section class="card"><div class="between"><button class="wkn" data-act="exInfo" data-id="${it.ex}">${ssTag(
          WK.items.map(x => x.t),
          i,
        )}${esc(exn(it.ex))}</button><button class="icon-btn" data-act="wkMenu" data-i="${i}" aria-label="Options">${ic('more', 'fill')}</button></div>
      <div class="small muted">${it.t.reps ? esc(it.sets.length + ' × ' + it.t.reps) : ''}${it.t.rest ? ' · rest ' + it.t.rest + ' s' : ''}${it.t.note ? ' · ' + esc(it.t.note) : ''}</div>${coachCues(it.t, it.ex)}${it.t.vid ? `<button class="link small" data-act="vidOpen" data-path="${esc(it.t.vid)}" data-n="${esc(exn(it.ex))}" style="display:block;margin-top:3px">${ic('play', 'fill')} Watch your coach's demonstration</button>` : ''}${it.t.url && safeUrl(it.t.url) ? `<a class="link small" href="${esc(safeUrl(it.t.url))}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:4px">${ic('play')} Watch your coach's demo</a>` : ''}
      ${L && L.last ? `<div class="tiny muted" style="margin-top:3px">Last time: ${esc(L.last.map(s => (s[0] ? s[0] + ' × ' : '') + s[1]).join(', '))}</div>` : ''}${L && L.note ? `<div class="tiny" style="margin-top:3px">${ic('pen')} ${esc(L.note)}</div>` : ''}${it.tip ? `<div class="pill good" style="margin-top:6px;white-space:normal">${ic('chart')} ${esc(it.tip)}</div>` : ''}
      <div class="sets"><div class="sethead" aria-hidden="true"><span class="w22"></span>${showW ? '<span>kg</span>' : ''}<span>${hold ? 'seconds' : 'reps'}</span>${hold ? '<span class="w38"></span>' : ''}<span class="w44"></span></div>${it.sets.map((s, j) => `<div class="setrow ${s.done ? 'on' : ''}"><span class="sn">${j + 1}</span>${showW ? `<input class="inp" inputmode="decimal" placeholder="kg" value="${s.w}" data-on="wk" data-i="${i}" data-j="${j}" data-f="w" aria-label="Weight, set ${j + 1}">` : ''}<input class="inp" inputmode="decimal" placeholder="${esc(it.t.reps || 'reps')}" value="${s.r}" data-on="wk" data-i="${i}" data-j="${j}" data-f="r" aria-label="${hold ? 'Time' : 'Reps'}, set ${j + 1}">${hold ? `<button class="icon-btn solid" data-act="wkHold" data-i="${i}" data-j="${j}" aria-label="Start the timer">${ic('timer')}</button>` : ''}<button class="tick" data-act="wkTick" data-i="${i}" data-j="${j}" aria-label="Set ${j + 1} done" aria-pressed="${!!s.done}">${ic('check')}</button></div>`).join('')}</div>
      <button class="link" data-act="wkAddSet" data-i="${i}" style="font-size:13px">+ Add a set</button></section>`;
      })
      .join('') +
    `<button class="btn ghost" data-act="wkAdd">${ic('plus')} Add an exercise</button>${WK.items.length ? '' : `<p class="empty">Add your first exercise to get going.</p>`}`;
  // nothing in it yet: how hard it was is not asked, and finishing is not the loud button
  const foot = b.closest('.sheet') && b.closest('.sheet').querySelector('.sheet-f');
  if (foot) foot.classList.toggle('wk-none', !WK.items.length);
}
/* a set's weight and reps: kept within what a person can do, so one slip of the thumb cannot wreck the records;
   a weight typed into one set fills the empty sets after it */
I.wk = el => {
  const f = el.dataset.f,
    max = f === 'w' ? 500 : f === 'rir' ? 10 : 600,
    v = num(el.value);
  if (el.value !== '' && (v < 0 || v > max)) {
    el.value = String(clamp(v, 0, max));
    toast(
      v < 0
        ? 'A set cannot be below zero.'
        : f === 'rir'
          ? 'Reps in reserve go from 0 to 10.'
          : f === 'w'
            ? 'The most a set can be is 500 kg.'
            : 'The most reps in a set is 600.',
    );
  }
  const it = WK.items[+el.dataset.i];
  it.sets[+el.dataset.j][f] = el.value;
  if (f === 'w') {
    delete it.sets[+el.dataset.j].auto;
    it.sets.forEach((s, j) => {
      if (j <= +el.dataset.j || s.done || !(s.w === '' || s.w == null || s.auto)) return;
      s.w = el.value;
      s.auto = 1;
      const box = /** @type {HTMLInputElement} */ (
        $(`#wkBody input[data-i="${el.dataset.i}"][data-j="${j}"][data-f="w"]`)
      );
      if (box) box.value = el.value;
    });
  }
  saveDraft();
};
I.wkRpe = el => {
  WK.rpe = +el.value;
  $('#wkRpeV').textContent = el.value;
  saveDraft();
};
A.wkRestAdj = ({ n }) => {
  if (!WK.timer) return;
  WK.timer.end += +n * 1000;
  WK.timer.total = Math.max(5, WK.timer.total + +n);
  wkClock();
  wgWorkout();
};
I.wkCn = el => {
  WK.cn = String(el.value || '').slice(0, 280);
  saveDraft();
};
I.wkHurt = el => {
  WK.hurt = el.checked ? 1 : 0;
  saveDraft();
};
I.wkPain = el => {
  WK.pain = +el.value;
  $('#wkPainV').textContent = el.value;
  saveDraft();
};
function setDone(i, j) {
  const it = WK.items[i],
    s = it.sets[j];
  s.done = 1;
  if (s.r === '' || s.r == null) {
    const rp = parseReps(it.t.reps),
      L = guided() && lifts()[it.ex],
      was = L && L.last && L.last[j];
    // with an account the box shows last time's reps in grey, so a tick logs what it shows
    s.r = (was && was[1]) || rp.hi || '';
  }
  saveDraft();
  renderPlayer();
}
A.wkTick = ({ i, j }) => {
  initAudio();
  const it = WK.items[+i],
    s = it.sets[+j];
  if (s.done) {
    s.done = 0;
    saveDraft();
    return renderPlayer();
  }
  WK.at = +i; // the exercise in hand stays open when its last set is ticked
  setDone(+i, +j);
  const lastOne = WK.items.every(x => x.sets.every(y => y.done));
  // a station of a finisher has no rest of its own, and a clock that is running is never replaced by a rest
  if (guided() && (it.t.min || (WK.timer && WK.timer.clock !== undefined))) return;
  // inside a superset or a circuit there is no rest until its last exercise: straight on to the next
  if (it.t.ss && WK.items[+i + 1] && !lastOne) toast('Straight on to ' + exn(WK.items[+i + 1].ex) + '.');
  else if (it.t.rest > 0 && !lastOne)
    WK.timer = {
      end: Date.now() + it.t.rest * 1000,
      total: it.t.rest,
      label: 'Rest',
      ...(guided() ? { next: fitNext() } : {}),
    };
  saveDraft();
  wkClock();
};
A.wkHold = ({ i, j }) => {
  initAudio();
  const it = WK.items[+i],
    rp = parseReps(it.t.reps);
  const secs = num(it.sets[+j].r) || (rp.u === 'min' ? rp.hi * 60 : rp.hi) || 30;
  if (guided() && WK.timer && WK.timer.clock !== undefined) return toast('A finisher is on the clock. Pause it first.');
  WK.at = +i;
  WK.timer = { end: Date.now() + secs * 1000, total: secs, label: 'Hold', then: [+i, +j] };
  beep(520, 120);
  wkClock();
  wgWorkout();
};
A.wkSkip = () => {
  WK.timer = null;
  wkClock();
  wgWorkout();
};
A.wkAddSet = ({ i }) => {
  const it = WK.items[+i],
    l = it.sets[it.sets.length - 1];
  it.sets.push({ w: l ? l.w : '', r: '', done: 0 });
  saveDraft();
  renderPlayer();
};
A.wkAdd = () =>
  openPicker(id => {
    WK.items.push(
      mkItem({
        ex: id,
        sets: 3,
        reps: isLift(id) ? '8-12' : exg(id) === 'mobility' ? '30s' : '10',
        rest: isLift(id) ? 90 : 30,
      }),
    );
    saveDraft();
    renderPlayer();
  });
A.wkMenu = ({ i }, el, e) => {
  e.stopPropagation();
  openMenu(el, [
    ...(guided() ? fitSwaps(+i) : []), // what the coach said it can be swapped for comes first
    ...(guided() &&
    !WK.items[+i].t.min &&
    repsOf(WK.items[+i].t.reps).u === 'reps' &&
    !fitShowW(WK.items[+i], repsOf(WK.items[+i].t.reps))
      ? [{ act: 'wkKg', icon: 'dumbbell', label: 'Add a weight', data: { i } }]
      : []),
    { act: 'wkTools', icon: 'scale', label: 'Warm-up sets and plates', data: { i } },
    { act: 'wkNote', icon: 'pen', label: 'Note for this exercise', data: { i } },
    { act: 'wkSwap', icon: 'copy', label: 'Swap for another exercise', data: { i } },
    ...(guided() && !WK.items[+i].t.min
      ? [{ act: 'wkRirOn', icon: 'chart', label: P.rirOn ? 'Stop logging reps in reserve' : 'Log reps in reserve' }]
      : []),
    ...(guided() && WK.items[+i].t.min
      ? []
      : [{ act: 'wkDelSet', icon: 'minus', label: 'Remove the last set', data: { i } }]),
    { act: 'wkDelEx', icon: 'trash', label: 'Remove this exercise', data: { i } },
  ]);
};
A.wkSwap = ({ i }) => {
  const swap = id => {
    if (guided()) return fitSwapInto(+i, id);
    const it = WK.items[+i];
    const fresh = mkItem({ ex: id, sets: it.sets.length, reps: it.t.reps, rest: it.t.rest });
    WK.items[+i] = fresh;
    saveDraft();
    renderPlayer();
  };
  // with an account the list opens on what does the same job, before everything else
  if (guided()) return xbPick(swap, 'Swap exercise', '', WK.items[+i].ex);
  openPicker(swap, 'Swap exercise', exg(WK.items[+i].ex));
};
A.wkDelSet = ({ i }) => {
  const it = WK.items[+i];
  if (it.sets.length > 1) it.sets.pop();
  saveDraft();
  renderPlayer();
};
A.wkDelEx = ({ i }) => {
  const gone = WK.items[+i],
    next = WK.items[+i + 1];
  // the splits are counted station by station, so none can go once the first is in
  if (guided() && gone && rcCounting(+i)) return toast('Splits are being recorded. Finish or reset them first.');
  // a station that carried its group's clock hands it to the next station
  if (guided() && gone && gone.t.head && next && next.t.min && !next.t.head) {
    next.t.head = 1;
    next.t.st = gone.t.st;
    for (const k of ['rd', 'left', 'ran', 'ft', 'cap']) if (gone[k] !== undefined) next[k] = gone[k];
    if (gone.t.sp) next.t.sp = 1;
    if (gone.t.rounds) next.t.rounds = gone.t.rounds;
    if (WK.timer && WK.timer.clock > +i) WK.timer.clock--; // at +i the next station takes this place
  } else if (WK.timer && WK.timer.clock !== undefined) {
    if (WK.timer.clock === +i) WK.timer = null;
    else if (WK.timer.clock > +i) WK.timer.clock--;
  }
  WK.items.splice(+i, 1);
  saveDraft();
  renderPlayer();
};
A.wkHide = () => {
  closeSheet();
  render();
};
/* with sets still to tick, Finish asks first: the button sits under the rest's Skip, and a session ended by a slip
   of the thumb was over for good. Stations of a finisher are not counted: their clock settles them. */
A.wkFinish = () => {
  const open = WK.items.filter(it => !it.t.min).reduce((n, it) => n + it.sets.filter(s => !s.done).length, 0),
    some = WK.items.some(it => it.rd > 0 || it.ft || it.sets.some(s => s.done));
  if (!guided() || !open || !some) return A.wkFinishGo();
  openSheet(
    `${sh('Finish this session?')}<div class="sheet-b" id="wkSure"><p>${open === 1 ? 'One set is' : open + ' sets are'} not ticked. Finish now and only what you ticked is saved.</p></div><div class="sheet-f"><button class="btn ghost" data-act="wkFinishGo">Finish anyway</button><button class="btn ember" data-act="close">Keep going</button></div>`,
  );
};
/* The session finished last today can be opened again: a set ticked wrong, or a finish pressed too soon. The one
   saved stays as it is until the person finishes again, and only then is it replaced, so nothing is lost by
   closing or discarding. What the finish changed is kept on the device to be taken back: the lifts as they stood,
   the programme's place, the counts and the XP, which is never paid twice. */
const WK_LAST = 'ember:wkLast';
const wkLastOf = id => {
  const b = LS.get(WK_LAST);
  return guided() && b && b.id === id && b.d === today() && b.uid === (Store.uid || 'me') ? b : null;
};
A.sessReopen = () => {
  const s = SV,
    b = s && wkLastOf(s.id);
  if (!b) return;
  if (WK) return toast('You have a session in progress. Finish or discard it first.');
  WK = { ...clone(b.wk), sid: s.id, start: Date.now() - (s.dur || 1) * 60000, timer: null };
  saveDraft();
  openPlayer();
};
function wkTakeBack(b, d) {
  const LS2 = lifts();
  for (const [ex, L] of Object.entries(b.lifts)) L ? (LS2[ex] = L) : delete LS2[ex];
  TR.sess = TR.sess.filter(x => x.id !== b.id);
  const xi = d.x.findIndex(x => x.id === b.x),
    li = P.xlog.findIndex(x => x.d === b.d && x.n === b.wk.name);
  if (xi >= 0) d.x.splice(xi, 1);
  if (li >= 0) P.xlog.splice(li, 1);
  P.st.work = Math.max(0, P.st.work - 1);
  if (b.wk.kind === 'rehab') P.st.rehab = Math.max(0, (P.st.rehab || 0) - 1);
  else {
    P.st.sess = Math.max(0, (P.st.sess || 0) - 1);
    P.st.prs = Math.max(0, (P.st.prs || 0) - b.prs);
    if (b.moved && P.prog && P.prog.id === b.wk.progId && P.prog.at > 0) {
      P.prog.at--;
      P.prog.n = Math.max(0, P.prog.n - 1);
    }
  }
}
A.wkFinishGo = async () => {
  const wkWas = guided() && !WK.client ? clone({ ...WK, timer: null }) : null;
  if (guided()) fitFinishClocks();
  const done = WK.items
    .map(it => ({
      ex: it.ex,
      // reps left in reserve ride third on a set when the person gave them (progplan.js)
      sets: it.sets.filter(s => s.done).map(s => (guided() ? setOut(s) : [num(s.w), num(s.r)])),
      ...(guided() && it.rd > 0 ? { rd: it.rd } : {}),
      // a piece done for time: its time in seconds, or that the cap came first
      ...(guided() && cleanFt(it.ft) ? { ft: cleanFt(it.ft) } : {}),
      ...(guided() && it.cap && !cleanFt(it.ft) ? { cap: 1 } : {}),
      // part of a piece with splits: metres are not reps, and a race effort says nothing about a best lift
      ...(guided() && rcInSplits(it) ? { sp: 1 } : {}),
      ...(guided() && it.t.rw ? { rw: 1 } : {}),
    }))
    .filter(it => it.sets.length);
  const spl = guided() ? rcSplitsOut() : []; // the time of every run and station (07g-race.js)
  if (!done.length) return toast('Tick at least one set before you finish.');
  const own = !WK.client,
    cl = own ? null : CO.clients[WK.client],
    d = own ? await loadDay(today()) : null,
    date = today(),
    again = own && WK.sid ? wkLastOf(WK.sid) : null, // this session, opened again: the first one gives way to it
    felt = again && TR.sess.find(x => x.id === again.id && x.rf);
  if (again) wkTakeBack(again, d);
  const LS2 = lifts(),
    liftsWas = wkWas ? Object.fromEntries(done.map(it => [it.ex, LS2[it.ex] ? clone(LS2[it.ex]) : null])) : {};
  const dur = clamp(Math.round((Date.now() - WK.start) / 60000), 1, 240),
    kind = WK.kind;
  let vol = 0,
    nsets = 0;
  const prs = [],
    mg = {};
  for (const it of done) {
    if (it.sp || it.rw) {
      nsets += it.sets.length;
      continue;
    }
    const L = LS2[it.ex] || (LS2[it.ex] = { h: [], pr: 0 });
    let best = 0,
      top = null;
    if (kind === 'train') mg[exg(it.ex)] = (mg[exg(it.ex)] || 0) + it.sets.length;
    for (const [w, r] of it.sets) {
      nsets++;
      if (w > 0 && r > 0) {
        vol += w * r;
        const e1 = w * (1 + r / 30);
        if (e1 > best) {
          best = e1;
          top = [w, r];
        }
      }
    }
    if (kind === 'train' && isLift(it.ex) && top) {
      if (best > (L.pr || 0) * 1.001) {
        if (L.pr) prs.push(exn(it.ex) + ', ' + top[0] + ' kg × ' + top[1]);
        L.pr = Math.round(best * 10) / 10;
      }
      L.h = (L.h || []).concat([[date, top[0], top[1]]]).slice(-24);
    }
    L.last = it.sets;
    delete L.li; // what another app left as the last sets is behind them now
  }
  const rpe = kind === 'train' ? (felt ? felt.rpe : WK.rpe || 7) : 3,
    id = again ? again.id : date + '-' + newId(),
    sum = {
      id,
      d: date,
      n: WK.name,
      dur,
      vol: r0(vol),
      sets: nsets,
      prs: prs.length,
      kind,
      rpe,
      load: rpe * dur,
      mg,
      ...(WK.pd >= 0 ? { pd: WK.pd } : {}),
      ...(!cl && WK.cn && WK.cn.trim() ? { cn: WK.cn.trim() } : {}),
      ...(!cl && WK.hurt ? { hurt: 1 } : {}),
      ...(spl.length ? { spl } : {}),
      // asked on the finish card instead of in the player (08vw-like.js): not said until the person says it
      ...(!cl && kind === 'train' && finNew() ? (felt ? { rf: 1 } : { rn: 1 }) : {}),
    };
  const items = done.map(it => ({
    ex: it.ex,
    n: exn(it.ex),
    sets: it.sets,
    ...(it.rd ? { rd: it.rd } : {}),
    ...(it.ft ? { ft: it.ft } : {}),
    ...(it.cap ? { cap: 1 } : {}),
    ...(it.sp ? { sp: 1 } : {}),
  }));
  // what each finisher came to, for the finish card: "AMRAP 12 min", "5 rounds"
  const fins = guided()
    ? WK.items
        .filter(it => it.t.head && it.sets.some(s => s.done))
        .map(it => [
          clockWords(clockKind(it.t.st) || 'amrap', it.t.min, it.t.rounds || 0),
          it.t.sp ? rcResult(it) : finisherResult(it.t.st, it, it.t.rounds || 0),
        ])
        .filter(f => f[1])
    : [];
  const cele = xp => ({
    icon: kind === 'rehab' ? 'pulse' : 'dumbbell',
    tone: prs.length ? '' : 'good',
    title: prs.length
      ? prs.length === 1
        ? 'New personal record'
        : prs.length + ' personal records'
      : kind === 'rehab'
        ? 'Rehab done'
        : 'Session complete',
    sub: WK.name + (cl ? ' with ' + cl.name : ''),
    confetti: prs.length > 0,
    list: [
      ['Time', dur + ' min', 1],
      ['Sets', String(nsets), 1],
    ].concat(
      vol ? [['Volume lifted', fmt(vol) + ' kg', 1]] : [],
      fins.map(f => [f[0], f[1], 1]),
      prs.map(p => [p, 'Record', 1]),
    ),
    ...(spl.length ? { more: rcFinish(spl[0], cl ? cl.sess : TR.sess, id) } : {}),
    rewards: xp ? ['+' + xp + ' XP'].concat(prs.length ? ['+5 gems'] : []) : [],
    // a person's own training session, with an account, ends with a high five, how it felt and Share
    ...(!cl && kind === 'train' && finNew() ? { fin: { id }, icon: 'hand', tone: 'ember high5' } : {}),
  });
  if (cl) {
    cl.sess = [{ ...sum, items }].concat(cl.sess || []).slice(0, 40);
    cl.sess.forEach((s, k) => {
      if (k >= 12) delete s.items;
    });
    if (kind === 'rehab') {
      cl.st.painPrev = cl.st.pain ?? null;
      cl.st.pain = WK.pain || 0;
    } else if (WK.progId === 'client' && cl.prog) cl.progAt = (cl.progAt || 0) + 1;
    cl.st.upd = date;
    delete cl.st.updAgo;
    cl.ev = [
      {
        d: date,
        k: prs.length ? 'trophy' : kind === 'rehab' ? 'pulse' : 'dumbbell',
        s:
          (kind === 'rehab' ? 'Rehab: ' : 'Finished ') +
          WK.name +
          ', ' +
          dur +
          ' min' +
          (prs.length ? ', ' + prs.length + ' record' + (prs.length === 1 ? '' : 's') : '') +
          (kind === 'rehab' ? ', pain ' + (WK.pain || 0) + '/10' : ''),
      },
    ]
      .concat(cl.ev || [])
      .slice(0, 12);
    celeQ.unshift(cele(0));
    const cid = cl.id;
    WK = null;
    saveDraft();
    clearInterval(wkTimer);
    saveCO();
    closeAll();
    render();
    flushCele();
    A.coClient({ id: cid });
    return;
  }
  Store.put('sessions', id, { ...sum, items });
  TR.sess = [sum].concat(TR.sess).slice(0, 80);
  const met = kind === 'rehab' ? 2.5 : done.filter(it => exg(it.ex) === 'cond').length * 2 > done.length ? 8 : 5;
  const x = { id: newId(), n: WK.name, k: xk(met, 1, dur), min: dur, src: 'm', tr: kind };
  d.x.push(x);
  xlogAdd(d.date, x);
  P.st.work++;
  usageCount('workout_done');
  if (kind === 'rehab') {
    TR.rlog[d.date] = { pain: WK.pain || 0, done: 1 };
    P.st.rehab = (P.st.rehab || 0) + 1;
    const ks = Object.keys(TR.rlog).sort();
    ks.slice(0, Math.max(0, ks.length - 120)).forEach(k => delete TR.rlog[k]);
  } else {
    P.st.sess = (P.st.sess || 0) + 1;
    P.st.prs = (P.st.prs || 0) + prs.length;
    if (WK.progId && P.prog && P.prog.id === WK.progId) {
      P.prog.at++;
      P.prog.n++;
    }
  }
  const xpAll = kind === 'rehab' ? 15 : 30 + 10 * Math.min(prs.length, 3),
    xp = Math.max(0, xpAll - (again ? again.xp : 0));
  grant(xp, prs.length && !(again && again.gems) ? 5 : 0, d, false);
  if (wkWas)
    LS.set(WK_LAST, {
      id,
      d: date,
      uid: Store.uid || 'me',
      wk: wkWas,
      lifts: liftsWas,
      x: x.id,
      prs: prs.length,
      moved: !!(kind === 'train' && WK.progId && P.prog && P.prog.id === WK.progId),
      xp: Math.max(xpAll, again ? again.xp : 0),
      gems: !!(prs.length || (again && again.gems)),
    });
  celeQ.unshift(cele(xp));
  WK = null;
  saveDraft();
  clearInterval(wkTimer);
  saveTR();
  closeAll();
  S.tab = 'train';
  commitDay(d);
};
/* sets with no weight are reps, unless the exercise is timed or measured another way: "10, 10, 8 reps" */
const sessUnit = it =>
  guided() && it.sets.every(x => !x[0]) && /^[wb]r$/.test((exOf(it.ex, TR.cx) || {}).log || '') ? ' reps' : '';
function sessSheet(s) {
  SV = s;
  openSheet(
    `${sh(s.n)}<div class="sheet-b"><div class="row" style="flex-wrap:wrap"><span class="pill">${niceDate(s.d)}</span>${s.dur || !s.im ? `<span class="pill">${s.dur} min</span>` : ''}${s.im ? `<span class="pill">From ${esc(s.im === 'Another app' ? 'another app' : s.im)}</span>` : ''}${s.vol ? `<span class="pill">${fmt(s.vol)} kg lifted</span>` : ''}${s.rpe && s.kind === 'train' && (s.rf || !s.rn) ? `<span class="pill">${s.rf && feelWord(s.rpe) ? 'Felt ' + feelWord(s.rpe).toLowerCase() : 'Effort ' + s.rpe + '/10'}</span>` : ''}${s.prs ? `<span class="pill gold">${s.prs} record${s.prs === 1 ? '' : 's'}</span>` : ''}</div>
    ${TR.sess.some(x => x.id === s.id) && coachReviewed(s.id) ? `<p class="small muted">${ic('check')} Reviewed by ${esc(coachReviewed(s.id))}</p>` : ''}${TR.sess.some(x => x.id === s.id) && likedSess(s.id) ? `<p class="small lk-by">${ic('heart', 'fill')} Liked by ${esc(likedSess(s.id))}</p>` : ''}${s.cn ? `<p class="small">Your note: ${esc(s.cn)}</p>` : ''}${s.hurt ? `<p class="small">You said something hurt in this session.</p>` : ''}
    ${TR.sess.some(x => x.id === s.id) ? cmtNotes('sess', s.id) + askCoachBtn('sess', s.d, s.id, s.n) : ''}${guided() ? rcSplitsHtml(s, rcMates(s)) : ''}${
      (s.items || []).length
        ? `<div class="list">${s.items
            .filter(it => !guided() || !it.sp || !s.spl)
            .map(
              it =>
                `<div class="res" style="cursor:default"><span class="n">${esc(it.n)}</span><span class="k"></span><span class="s" style="white-space:normal">${esc(it.sets.map(x => (x[0] ? x[0] + ' kg × ' : '') + x[1]).join(', ') + sessUnit(it) + (guided() && resultShort(it) ? ' · ' + resultShort(it) : ''))}</span></div>`,
            )
            .join('')}</div>`
        : `<p class="small muted">Only the summary was kept for this one.</p>`
    }
    ${TR.sess.some(x => x.id === s.id) ? `<div class="row" style="gap:18px;justify-content:center"><button class="link" data-act="shareSession">Share this session</button><button class="link" data-act="sessDel" id="sessDel" style="color:var(--bad)">Delete this session</button></div>` : ''}</div>
    ${(s.items || []).length && !WK ? `<div class="sheet-f">${wkLastOf(s.id) ? `<button class="btn" data-act="sessReopen">${ic('edit')} Change it or carry on</button>` : `<button class="btn" data-act="sessAgain">${ic('play', 'fill')} Do this session again</button>`}</div>` : ''}`,
    true,
  );
}
let SV = null;
/* Deleting a session of your own: for the one logged by mistake or with a slip of the thumb in it. It leaves the
   list, the day's exercise and the lift history; each lift's record is worked out again from what remains.
   Asked for twice, since it cannot be undone. XP already earned and the program's place stay as they are. */
A.sessDel = async (_, el) => {
  const s = SV;
  if (!s || !TR.sess.some(x => x.id === s.id)) return;
  if (el.dataset.sure !== '1') {
    el.dataset.sure = '1';
    el.textContent = 'Tap again to delete it for good';
    return;
  }
  TR.sess = TR.sess.filter(x => x.id !== s.id);
  Store.del('sessions', s.id);
  const LS2 = lifts();
  (s.items || []).forEach(it => {
    const L = LS2[it.ex];
    if (!L || !L.h) return;
    const top = it.sets.reduce(
      (b, [w, r]) => (w > 0 && r > 0 && w * (1 + r / 30) > b[0] ? [w * (1 + r / 30), w, r] : b),
      [0],
    );
    const at = L.h.findIndex(h => h[0] === s.d && h[1] === top[1] && h[2] === top[2]);
    if (at >= 0) L.h.splice(at, 1);
    const best = hs => hs.reduce((b, h) => Math.max(b, Math.round(h[1] * (1 + h[2] / 30) * 10) / 10), 0),
      was = L.pr;
    L.pr = best(L.h);
    if (L.pr0 == null) return;
    // with history from another app, the best can be older than the chart goes back: it stands unless it was this one
    if (!s.im) L.pr0 = best(L.h.filter(h => !h[3]));
    if (was > Math.round(top[0] * 10) / 10) L.pr = was;
  });
  saveTR();
  const d = await loadDay(s.d),
    xi = d.x.findIndex(x => x.tr === s.kind && x.n === s.n);
  if (xi >= 0) d.x.splice(xi, 1);
  const li = P.xlog.findIndex(x => x.d === s.d && x.n === s.n);
  if (li >= 0) P.xlog.splice(li, 1);
  closeSheet();
  commitDay(d);
  toast('Session deleted');
};
A.sessView = async ({ id }) => {
  let s = null;
  try {
    s = await Store.get('sessions', id);
  } catch (e) {}
  if (!s) return toast('That session could not be loaded.');
  sessSheet(s);
};
A.sessAgain = () => {
  const s = SV;
  if (!s) return;
  const mode = a => {
    const c = {};
    a.forEach(v => (c[v] = (c[v] || 0) + 1));
    return Object.keys(c).sort((x, y) => c[y] - c[x])[0];
  };
  // where the session is a day of the program in use, each exercise keeps what the program prescribes
  // (4 sets of 5 to 8, 150 s rest, a 45 s hold); otherwise it is rebuilt from what was logged
  const p = activeProg(),
    dy = p && p.days.find(d => d.n === s.n),
    rx = {};
  if (dy) dy.items.forEach(it => (rx[it.ex] = rx[it.ex] || it));
  // a piece with splits is done again as it was: the programme's own day, or the same runs and stations
  if (guided() && s.spl)
    return startSession(s.n, dy ? dy.items : rcAgain(s), {
      kind: 'train',
      client: s.client || '',
      ...(dy ? { progId: p.id, pd: p.days.indexOf(dy) } : {}),
    });
  startSession(
    s.n,
    s.items.map(it => ({
      ex: it.ex,
      sets: rx[it.ex] ? rx[it.ex].sets : it.sets.length,
      reps: rx[it.ex] ? rx[it.ex].reps : String(mode(it.sets.map(x => x[1])) || 10),
      rest: rx[it.ex] ? rx[it.ex].rest : isLift(it.ex) ? 90 : 30,
    })),
    { kind: s.kind === 'rehab' ? 'rehab' : 'train', client: SV.client || '' },
  );
};

/* ---------- rehab ---------- */
/* what a plan from a coach says under it, wherever it is shown to the person */
const REHAB_COACH =
  'From your coach. General guidance, not a diagnosis. If pain gets worse, stop and see a physio or doctor.';
const rehabPlan = id => REHAB.find(r => r.id === id) || TR.rplans[id] || null;
function addTask(auto) {
  if (!P.tasks.some(t => t.auto === auto)) P.tasks.push({ id: auto, auto });
}
function startRehab(id) {
  TR.rehab = { id, phase: 0, started: today() };
  addTask('rehab');
  saveTR();
  saveProfile();
  closeAll();
  S.tab = 'train';
  render();
  toast('Rehab plan started');
}
A.rehabList = () =>
  openSheet(
    `${sh('Rehab plans')}<div class="sheet-b"><div class="banner">${ic('pulse')}<span>These are general strengthening progressions, not a diagnosis. ${FLAGS}</span></div>
  <button class="act" data-act="rehabCustom">${ic('label')}<span>Use my physio's plan<small>Type it, paste it or photograph the sheet</small></span></button>
  <div class="list">${REHAB.concat(Object.values(TR.rplans))
    .map(
      r =>
        `<button class="res" data-act="rehabView" data-id="${r.id}"><span class="n">${esc(r.n)}</span><span class="k muted small">${r.phases.length} phase${r.phases.length === 1 ? '' : 's'}</span><span class="s" style="white-space:normal">${esc(r.intro || '')}</span></button>`,
    )
    .join('')}</div></div>`,
    true,
  );
A.rehabView = ({ id }) => {
  const r = rehabPlan(id);
  if (!r) return;
  openSheet(
    `${sh(r.n)}<div class="sheet-b"><p class="muted">${esc(r.intro || '')}</p>${r.custom ? (r.flags ? `<div class="banner">${ic('pulse')}<span>${esc(r.flags)}</span></div>` : '') : `<div class="banner">${ic('pulse')}<span>${esc(r.flags || FLAGS)}</span></div>`}${daysHtml({ days: r.phases })}${r.custom ? (id === 'coach' ? `${r.gate ? `<p class="small muted">${GATE}</p>` : ''}<p class="small muted" id="rhGuide">${REHAB_COACH}</p>` : '') : `<p class="small muted">${GATE}</p>`}</div>
    <div class="sheet-f">${r.custom ? `<button class="btn ghost" style="width:auto" data-act="rehabDel" data-id="${id}" aria-label="Delete plan">${ic('trash')}</button>` : ''}${isCoach() ? coachBtn('rehab', id) : `<button class="btn ember" data-act="rehabStart" data-id="${id}">Start this plan</button>`}</div>`,
    true,
  );
};
A.rehabStart = ({ id }) => startRehab(id);
A.rehabDel = ({ id }) => {
  delete TR.rplans[id];
  if (TR.rehab && TR.rehab.id === id) TR.rehab = null;
  saveTR();
  closeAll();
  render();
};
A.rehabGo = () => {
  const r = rehabPlan(TR.rehab.id),
    ph = r.phases[TR.rehab.phase];
  startSession(r.n + ': ' + ph.n, ph.items, { kind: 'rehab' });
};
A.rehabPhase = ({ n }) => {
  const r = rehabPlan(TR.rehab.id);
  TR.rehab.phase = clamp(TR.rehab.phase + +n, 0, r.phases.length - 1);
  saveTR();
  render();
};
A.rehabEnd = () => {
  TR.rehab = null;
  P.tasks = P.tasks.filter(t => t.auto !== 'rehab');
  saveTR();
  saveProfile();
  render();
  toast('Rehab plan ended');
};
/* where a laid-out physio's plan goes: '' the person's own editor, to start it; 'lib' a coach's Library builder
   (08vn-library.js), to save it and assign it */
let RC_TO = '';
A.rehabCustom = () => {
  RC_TO = '';
  rcSheet(false);
};
function rcSheet(lib) {
  openSheet(
    `${sh(lib ? "From a physio's sheet" : "Your physio's plan")}<div class="sheet-b" id="rcBody"><textarea class="inp" id="rcText" placeholder="Phase 1: clamshells 3 x 15 each side, glute bridge 3 x 12, side plank 3 x 20 seconds..."></textarea>
    ${AI.sample && AI.images ? `<button class="btn ghost" data-act="rcPhoto">${ic('camera')} Photograph the sheet instead</button>` : ''}
    <p class="small muted">Ember AI lays it out exactly as written, without adding or changing exercises. Check it against the original before you ${lib ? 'save it' : 'start'}.</p>${lib ? `<p class="tiny muted">Only the sheet is sent, never anything about a client.</p>` : ''}</div>
    <div class="sheet-f"><button class="btn ghost" data-act="rcHand">Build by hand</button><button class="btn ember" data-act="rcGo">${ic('spark')} Lay it out</button></div>`,
    true,
  );
}
A.rcHand = () =>
  RC_TO === 'lib'
    ? A.lbRehabHand()
    : openEditor({ kind: 'rehab', p: { id: '', n: '', days: [{ n: 'Phase 1', focus: '', items: [] }] } });
A.rcPhoto = () => {
  const inp = $('#fileMenu');
  inp.dataset.for = 'rehab';
  inp.click();
};
async function rehabFromAI(text, files) {
  if (!AI.sample) return toast('This needs Ember AI, which is not available in this view. Use Build by hand.');
  const body = $('#rcBody'),
    foot = topSheet().querySelector('.sheet-f');
  foot.classList.add('hide');
  body.innerHTML = `<div class="busy"><div class="spinner"></div>Laying out the plan</div>`;
  try {
    const r = await AI.sample.json(
      [
        'read_rehab_plan',
        {
          intro: files ? 'The photo shows' : 'Below is',
          catalog: CATALOG(),
          plan: files ? '' : '\n\nPlan:\n"""' + text.slice(0, 4000) + '"""',
        },
      ],
      { cache: false, ...(files ? { images: await prepImages(files) } : {}) },
    );
    const phases = (r && Array.isArray(r.phases) ? r.phases : [])
      .map((p, i) => ({
        n: String(p.name || 'Phase ' + (i + 1)).slice(0, 40),
        focus: String(p.goal || '').slice(0, 120),
        items: cleanItems(p.items),
      }))
      .filter(p => p.items.length);
    if (!phases.length) throw { code: 'invalid_json' };
    if (RC_TO === 'lib') {
      closeAll();
      lbEditStart({
        kind: 'rehab',
        read: true,
        p: { id: '', n: String(r.name || 'Physio plan').slice(0, 50), about: '', days: phases },
      });
      return toast('Check it against the original, then save.');
    }
    openEditor({ kind: 'rehab', p: { id: '', n: String(r.name || 'Physio plan').slice(0, 50), days: phases } });
    toast('Check it against the original, then save.');
  } catch (e) {
    closeSheet();
    toast(aiError(e));
  }
}
A.rcGo = () => {
  const t = ($('#rcText').value || '').trim();
  if (t.length < 10) return toast('Type or paste the plan first.');
  rehabFromAI(t);
};
$('#fileMenu').addEventListener(
  'change',
  e => {
    if (e.target.dataset.for !== 'rehab') return;
    e.stopImmediatePropagation();
    const f = e.target.files[0];
    e.target.value = '';
    delete e.target.dataset.for;
    if (f && $('#rcBody')) rehabFromAI('', [f]);
  },
  true,
);

/* ---------- recovery: readiness check-in and timed routines ---------- */
const RD_F = [
  ['h', 'Hours slept', 3, 10, 0.5, 7.5],
  ['q', 'Sleep quality', 1, 5, 1, 3],
  ['so', 'Soreness', 1, 5, 1, 2],
  ['en', 'Energy', 1, 5, 1, 3],
  ['st', 'Stress', 1, 5, 1, 2],
];
const RD_L = {
  q: ['', 'Awful', 'Poor', 'OK', 'Good', 'Great'],
  so: ['', 'None', 'A little', 'Some', 'Sore', 'Very sore'],
  en: ['', 'Flat', 'Low', 'OK', 'Good', 'Flying'],
  st: ['', 'Calm', 'Low', 'Some', 'High', 'Very high'],
};
const readyScore = v =>
  r0(
    100 *
      (0.3 * clamp((v.h - 4) / 4, 0, 1) +
        (0.2 * (v.q - 1)) / 4 +
        0.2 * (1 - (v.so - 1) / 4) +
        (0.2 * (v.en - 1)) / 4 +
        0.1 * (1 - (v.st - 1) / 4)),
  );
const readyBand = s =>
  s >= 75
    ? ['Good to push', 'good', 'You are recovered. A hard session will land well today.']
    : s >= 55
      ? ['Train as planned', '', 'Nothing unusual. Do the session you had planned.']
      : s >= 40
        ? ['Keep it easy', 'gold', 'Take the intensity down a notch, or shorten the session.']
        : ['Recover today', 'bad', 'Mobility, a walk and an early night will do more for you than training.'];
const deviceLine = h =>
  h
    ? [
        h.rd ? 'recovery ' + r0(h.rd) + '%' : '',
        h.hv ? 'HRV ' + r0(h.hv) + ' ms' : '',
        h.rh ? 'resting heart rate ' + r0(h.rh) : '',
        h.sl ? r1(h.sl) + ' h sleep' : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
let RD = null,
  RD_SRCS = {};
/* where a day's device figures came from: WHOOP marks the days it filled (ws) */
const rdSrcOf = h =>
  h && h.ws
    ? 'wh'
    : h && Array.isArray(h.ty) && h.ty.includes('sl')
      ? 'ty' // sleep the person typed in themselves (03b-home.js)
      : typeof hkOn === 'function' && hkOn()
        ? hkAndroid()
          ? 'hc'
          : 'hk'
        : 'dv';
/* the check-in as it is kept: the five answers, which a device filled, the nudge from the heart figures and
   the score. ws when any of it came from WHOOP, so it stays out of Ember AI and widgets. */
function readyRec(v, src, tk) {
  const h = P.hist[tk] || {},
    hn = heartNudge(P.hist, tk, addDays),
    nd = hn ? hn.n : 0,
    srcs = Object.fromEntries(Object.entries(src || {}).filter(([k]) => RD_F.some(f => f[0] === k))),
    ws = Object.values(srcs).includes('wh') || (nd !== 0 && !!h.ws);
  return {
    ...Object.fromEntries(RD_F.map(f => [f[0], v[f[0]]])),
    score: clamp(readyScore(v) + nd, 0, 100),
    ...(Object.keys(srcs).length ? { src: srcs } : {}),
    ...(nd ? { nd } : {}),
    ...(ws ? { ws: 1 } : {}),
  };
}
/* today's recovery, from the check-in or a device's own score (recovery.js): what the coach's status, the
   Train tab and the phone's widgets read */
const recoveryToday = (tk = today()) => recoveryNow(TR.ready[tk], P.hist[tk]);
A.ready = () => {
  const tk = today(),
    h = P.hist[tk] || {},
    had = TR.ready[tk];
  RD = { ...Object.fromEntries(RD_F.map(f => [f[0], f[5]])) };
  RD_SRCS = {};
  if (had) {
    RD_F.forEach(f => had[f[0]] != null && (RD[f[0]] = had[f[0]]));
    RD_SRCS = { ...(had.src || {}) };
  } else {
    const fill = readyFill(h, rdSrcOf(h));
    Object.assign(RD, fill.v);
    RD_SRCS = fill.src;
  }
  const hn = heartNudge(P.hist, tk, addDays),
    filled = Object.keys(RD_SRCS).length;
  openSheet(`${sh('Recovery check-in')}<div class="sheet-b">${filled ? `<p class="small muted">${'Sleep filled in from ' + RD_SRC[Object.values(RD_SRCS)[0]] + '. Move a slider if it is not right, then add how you feel.'}</p>` : ''}${RD_F.map(([k, l, mn, mx, st]) => `<label class="f"><span class="row" style="gap:5px">${l}: <span><b id="rdV-${k}" style="color:var(--ink)"></b> <span class="tiny muted" id="rdS-${k}"></span></span></span><input type="range" min="${mn}" max="${mx}" step="${st}" value="${RD[k]}" data-on="rd" data-k="${k}"></label>`).join('')}
    <div class="card" id="rdOut"></div>${deviceLine(h) ? `<p class="small muted">Your devices this morning: ${deviceLine(h)}.</p>` : ''}${hn ? '' : h.hv > 0 || h.rh > 0 ? `<p class="tiny muted">After ${RD_BASE_MIN} days of heart rate variability or resting heart rate, they move your score up or down a little against your own normal.</p>` : ''}</div><div class="sheet-f"><button class="btn" data-act="readySave">Save check-in</button></div>`);
  rdUpdate();
};
function rdUpdate() {
  RD_F.forEach(([k]) => {
    $('#rdV-' + k).textContent = k === 'h' ? RD.h + ' h' : RD_L[k][RD[k]];
    const s = $('#rdS-' + k);
    if (s) s.textContent = RD_SRCS[k] ? 'from ' + RD_SRC[RD_SRCS[k]] : '';
  });
  const tk = today(),
    hn = heartNudge(P.hist, tk, addDays),
    s = readyRec(RD, RD_SRCS, tk).score,
    b = readyBand(s),
    why =
      hn && hn.n
        ? `Your heart figures moved this ${hn.n > 0 ? 'up' : 'down'} ${Math.abs(hn.n)}: ${[hn.hv ? 'HRV ' + hn.hv.now + ' ms against your usual ' + hn.hv.base : '', hn.rh ? 'resting heart rate ' + hn.rh.now + ' against ' + hn.rh.base : ''].filter(Boolean).join(', ')}.`
        : '';
  $('#rdOut').innerHTML =
    `<div class="row" style="align-items:baseline;gap:10px"><span class="num" style="font-size:40px;line-height:1">${s}</span><span class="pill ${b[1]}">${b[0]}</span></div><p class="small muted" style="margin-top:6px">${b[2]}</p>${why ? `<p class="tiny muted" style="margin-top:6px">${why}</p>` : ''}`;
}
I.rd = el => {
  RD[el.dataset.k] = +el.value;
  delete RD_SRCS[el.dataset.k]; // the person said otherwise: it is theirs now
  rdUpdate();
};
A.readySave = async () => {
  const tk = today(),
    first = !TR.ready[tk];
  TR.ready[tk] = readyRec(RD, RD_SRCS, tk);
  const ks = Object.keys(TR.ready).sort();
  ks.slice(0, Math.max(0, ks.length - 120)).forEach(k => delete TR.ready[k]);
  saveTR();
  closeSheet();
  const d = await loadDay(tk);
  if (first) {
    P.st.ready = (P.st.ready || 0) + 1;
    grant(5, 0, d, 'Check-in');
  }
  commitDay(d);
};
let RT = null,
  rtTimer = 0;
const rtTotal = r => r.steps.reduce((s, x) => s + x[1], 0);
A.routine = ({ id }) => {
  const r = ROUTINES.find(x => x.id === id);
  RT = { r, i: -1, end: 0, paused: 0 };
  openSheet(`${sh(r.n)}<div class="sheet-b" id="rtBody"></div><div class="sheet-f" id="rtFoot"></div>`, true);
  sheets[sheets.length - 1]._onClose = () => {
    clearInterval(rtTimer);
    RT = null;
  };
  renderRoutine();
};
function renderRoutine() {
  const b = $('#rtBody');
  if (!b || !RT) return;
  const r = RT.r;
  if (RT.i < 0) {
    b.innerHTML = `<p class="muted">${esc(r.about)} ${Math.round(rtTotal(r) / 60)} minutes.</p><div class="list">${r.id === 'q-breath' ? `<div class="res" style="cursor:default"><span class="n">In 4, hold 4, out 4, hold 4</span><span class="k muted small">15 rounds</span></div>` : r.steps.map(s => `<div class="res" style="cursor:default"><span class="n">${esc(s[0])}</span><span class="k muted small">${s[1]} s</span><span class="s">${esc(s[2])}</span></div>`).join('')}</div>`;
    $('#rtFoot').innerHTML = `<button class="btn ember" data-act="rtStart">${ic('play', 'fill')} Start</button>`;
    return;
  }
  const s = r.steps[RT.i],
    nx = r.steps[RT.i + 1];
  b.innerHTML = `<div class="rt"><div class="tiny muted">${RT.i + 1} of ${r.steps.length}</div><div class="num rtn" id="rtN"></div><h2 style="font-size:24px">${esc(s[0])}</h2><p class="muted">${esc(s[2])}</p><div class="prog" style="width:100%"><i id="rtBar"></i></div><p class="small muted">${nx ? 'Next: ' + esc(nx[0]) : 'Last one'}</p></div>`;
  $('#rtFoot').innerHTML =
    `<button class="btn ghost" data-act="rtPause">${RT.paused ? 'Resume' : 'Pause'}</button><button class="btn ghost" data-act="rtNext">Skip</button>`;
  rtTick();
}
function rtTick() {
  if (!RT || RT.i < 0 || !$('#rtN')) return;
  const s = RT.r.steps[RT.i];
  const left = RT.paused ? RT.paused : (RT.end - Date.now()) / 1000;
  if (left <= 0) return rtAdvance(true);
  $('#rtN').textContent = Math.ceil(left);
  $('#rtBar').style.width = clamp(100 - (left / s[1]) * 100, 0, 100) + '%';
}
/* on: the step ran out by itself, so the next one starts when it was due to end (and any the page slept through
   are passed over); otherwise it was skipped by hand and the next starts now */
function rtAdvance(on) {
  let end = on === true && RT.end ? RT.end : Date.now();
  do {
    RT.i++;
    if (RT.i >= RT.r.steps.length) return rtDone();
    end += RT.r.steps[RT.i][1] * 1000;
  } while (end <= Date.now());
  beep(RT.r.id === 'q-breath' ? 440 : 760, 160);
  RT.paused = 0;
  RT.end = end;
  renderRoutine();
}
A.rtStart = () => {
  initAudio();
  RT.started = Date.now();
  RT.i = -1;
  rtAdvance();
  clearInterval(rtTimer);
  rtTimer = setInterval(rtTick, 200);
  keepAwake(true);
};
A.rtPause = () => {
  if (RT.paused) {
    RT.end = Date.now() + RT.paused * 1000;
    RT.paused = 0;
  } else RT.paused = Math.max(0.1, (RT.end - Date.now()) / 1000);
  renderRoutine();
};
A.rtNext = () => rtAdvance();
async function rtDone() {
  clearInterval(rtTimer);
  keepAwake(false);
  const r = RT.r,
    min = Math.max(1, Math.round((Date.now() - RT.started) / 60000));
  beep(990, 400);
  closeSheet();
  const d = await loadDay(today());
  const first = !d.x.some(x => x.tr === 'mob');
  const x = { id: newId(), n: r.n, k: xk(2.3, 1, min), min, src: 'm', tr: 'mob' };
  d.x.push(x);
  xlogAdd(d.date, x);
  P.st.mob = (P.st.mob || 0) + 1;
  if (first) grant(10, 0, d, r.n + ' done');
  else toast(r.n + ' done');
  commitDay(d);
}

/* ---------- daily tasks ---------- */
/* what ticks each one, said on To do today: "Ticks itself" leaves people waiting for something to happen */
const TASK_HOW = {
  ready: 'Ticks when you do the check-in',
  train: 'Ticks when you finish a session',
  move: 'Ticks at 30 minutes of activity',
  mob: 'Ticks when you do a routine',
  rehab: 'Ticks when you do your rehab',
  nocaf: 'Ticks after 2 pm if you have had none',
  protein: 'Ticks when your food reaches it',
  water: 'Ticks when your water reaches it',
  steps: 'Ticks when your steps reach 8,000',
  weigh: 'Ticks when you log your weight',
  close: 'Ticks when you close the day',
};
const TASK_AUTO = {
  ready: ['Recovery check-in', d => !!TR.ready[d.date]],
  train: ['Training session', d => d.x.some(x => x.tr === 'train')],
  move: ['Move for 30 minutes', d => xmin(d) >= 30],
  mob: ['Mobility or recovery routine', d => d.x.some(x => x.tr === 'mob')],
  rehab: ['Rehab session', d => d.x.some(x => x.tr === 'rehab')],
  nocaf: [
    'No caffeine after 2 pm',
    d => new Date().getHours() >= 14 && !cafOf(d).some(c => new Date(c.t).getHours() >= 14),
  ],
  protein: ['Hit your protein target', (d, t) => t.p >= P.t.p * 0.95],
  water: ['Hit your water target', d => d.w >= P.t.w],
  steps: ['8,000 steps', d => ((P.hist[d.date] || {}).st || 0) >= 8000],
  weigh: ['Weigh in', d => P.wts.some(w => w.d === d.date)],
  close: ['Close out the day', d => !!d.done],
};
/* A task that ticks itself cannot be ticked by hand, so a tap on it goes to the thing that ticks it. */
A.taskGo = ({ k }) => {
  const d = day();
  if (TASK_AUTO[k] && TASK_AUTO[k][1](d, totals(d))) return toast('Done for today. This one ticks itself.');
  const go = {
    ready: () => A.ready(),
    train: () => A.trainStart(),
    move: () => A.addExercise(),
    mob: () => A.routine({ id: ROUTINES[0].id }),
    rehab: () => (TR.rehab ? A.rehabGo() : A.rehabList()),
    weigh: () => A.addWeight(),
    protein: () => A.tab({ tab: 'today' }),
    water: () => A.waterSheet(),
    close: () => A.tab({ tab: 'today' }),
    nocaf: () => A.caf(),
  }[k];
  if (go) return go();
  toast('This one ticks itself: ' + (k === 'steps' ? 'when your steps for the day reach 8,000.' : 'when it is done.'));
};
function tasksFor(d) {
  const t = totals(d);
  return P.tasks
    .filter(x => !x.auto || TASK_AUTO[x.auto])
    .map(x => ({
      id: x.id,
      auto: x.auto,
      label: x.auto ? TASK_AUTO[x.auto][0] : x.t,
      done: x.auto ? !!TASK_AUTO[x.auto][1](d, t) : !!(d.tk && d.tk[x.id]),
    }));
}
function checkTasks(d) {
  if (d.date !== today()) return;
  d.tk = d.tk || {};
  for (const t of tasksFor(d))
    if (t.done && !d.tk['r:' + t.id]) {
      d.tk['r:' + t.id] = 1;
      grant(5, 0, d, 'Task done');
    }
}
A.taskTick = async ({ id }) => {
  const d = await loadDay(today());
  d.tk = d.tk || {};
  if (d.tk[id]) delete d.tk[id];
  else d.tk[id] = 1;
  commitDay(d);
};
A.taskManage = () => {
  openSheet(`${sh('Daily tasks')}<div class="sheet-b" id="tmBody"></div>`, true);
  renderTasks();
};
function renderTasks() {
  const b = $('#tmBody');
  if (!b) return;
  const on = k => P.tasks.some(t => t.auto === k);
  b.innerHTML = `<p class="muted small">These tick themselves when Ember can see you did them. Each one pays 5 XP.</p><div class="list">${Object.entries(
    TASK_AUTO,
  )
    .map(
      ([k, v]) =>
        `<button class="res" data-act="taskToggle" data-k="${k}"><span class="n">${v[0]}</span><span class="k"><span class="pill ${on(k) ? 'good' : ''}">${on(k) ? 'On' : 'Off'}</span></span></button>`,
    )
    .join('')}</div>
    <div class="grp">Your own</div>${
      P.tasks.filter(t => !t.auto).length
        ? `<div class="list">${P.tasks
            .filter(t => !t.auto)
            .map(
              t =>
                `<button class="res" data-act="taskDel" data-id="${t.id}"><span class="n">${esc(t.t)}</span><span class="k muted small">Remove</span></button>`,
            )
            .join('')}</div>`
        : ''
    }
    <div class="row"><input class="inp" id="tmNew" placeholder="Cold shower, creatine, 10 pages" autocomplete="off"><button class="btn sm" data-act="taskAdd">Add</button></div>`;
}
A.taskToggle = ({ k }) => {
  if (P.tasks.some(t => t.auto === k)) P.tasks = P.tasks.filter(t => t.auto !== k);
  else P.tasks.push({ id: k, auto: k });
  saveProfile();
  renderTasks();
  render();
};
A.taskAdd = () => {
  const t = ($('#tmNew').value || '').trim();
  if (!t) return;
  P.tasks.push({ id: 't' + newId(), t: t.slice(0, 60) });
  saveProfile();
  renderTasks();
  render();
};
A.taskDel = ({ id }) => {
  P.tasks = P.tasks.filter(t => t.id !== id);
  saveProfile();
  renderTasks();
  render();
};

/* ---------- train tab ---------- */
function trainContext() {
  const tk = today(),
    from = addDays(tk, -14);
  const ss = TR.sess.filter(s => s.d >= from);
  const rd = Object.keys(TR.ready)
    .filter(k => k >= from)
    .map(k => TR.ready[k].score);
  const p = activeProg();
  const rl = Object.keys(TR.rlog)
    .sort()
    .slice(-7)
    .map(k => TR.rlog[k].pain);
  return `\nTraining: ${p ? 'on the program "' + p.n + '" (' + p.days.length + ' sessions a week), ' : 'no program set, '}${ss.filter(s => s.kind === 'train').length} strength sessions and ${ss.filter(s => s.kind === 'rehab').length} rehab sessions in the last 14 days, ${ss.reduce((a, s) => a + (s.prs || 0), 0)} personal records.${rd.length ? ' Recovery check-in scores (0 to 100): ' + rd.join(', ') + '.' : ''}${TR.rehab && rehabPlan(TR.rehab.id) ? ' Doing a rehab plan for: ' + rehabPlan(TR.rehab.id).n + ', phase ' + (TR.rehab.phase + 1) + (rl.length ? ', recent pain scores out of 10: ' + rl.join(', ') : '') + '.' : ''}`;
}

/* what a coach added to an exercise, under it in the workout: tempo, effort, a superset, and what it can be swapped for */
function coachCues(t, ex) {
  // a load set as a share of the person's best: worked out here from their own estimated one-rep best
  const pr = t.pct && ex && TR.lifts[ex] && TR.lifts[ex].pr,
    a = [
      t.pct
        ? pr
          ? t.pct + '% of your estimated best is about ' + round25((pr * t.pct) / 100) + ' kg'
          : t.pct + '% of your best: log this lift once and Ember works the weight out'
        : '',
      t.tempo ? 'Tempo ' + t.tempo : '',
      t.effort || '',
      t.ss ? 'Superset: go straight to the next exercise' : '',
    ].filter(Boolean);
  return (
    (t.cue ? `<div class="tiny" style="margin-top:3px">Your coach: ${esc(t.cue)}</div>` : '') +
    (a.length ? `<div class="tiny" style="margin-top:3px">${esc(a.join(' · '))}</div>` : '') +
    (t.alt && t.alt.length
      ? `<div class="tiny muted" style="margin-top:3px">Your coach says you can swap it for ${esc(t.alt.join(', '))}.</div>`
      : '')
  );
}
