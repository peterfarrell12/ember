/* ================= packages: a phase of coaching, laid out by day, started for a client from a date =================
   Owner's request, December 2026 (the founders' call: Cillian's mindset lessons bundled with habits and forms
   into a phase such as "Ignite phase", dropped into a client's calendar every second day), then "Packages need
   to be 10xed" (2 December 2026, plan "Packages, 10x"): any kind of step, a board to drag on, covers, a page of
   its own for the client, lessons with a question to reflect on, packages in a row, a start for each new
   client, a page for each package showing where clients drop off, and a client's own copy.

   A package is a library item (coach_items, kind 'package'). Its body holds the steps; packages.js works out
   which falls on which day from a client's start date, for the client's app and for the coach alike. A coach
   starts a package for chosen clients from a day (coach_package_start), pauses it, moves it, changes it for
   one client (coach_item_sends.mods), or stops it.

   The rules that hold:
   - A step opens on its day, never before. One past and not done stays open to catch up, with no red marks.
   - A workout, cardio, a body stat or photos are calendar items on the client's side (calMine in
     08vl-calitems.js asks pkgCalItems), so they tick themselves off from what is logged.
   - What comes back to the coach is which steps a client marked done (in the shared copy, as step ids), the
     ticks on those calendar items, a reflection only when the client taps "Send to my coach", and opened and
     finished on the library rows, as for anything else in the library. Nothing else.
   - The lessons, videos and meal plans a package uses are sent to the clients on it, so their files can be
     opened by them and by nobody else. A lesson is hidden from a client's library until its day comes.
   - A form in a package is answered as a form of its own kind ('pkg'), so it never replaces a check-in.
   - A message step is the coach's own words and waits in the coach's To do on its day: the coach sends it.
   - Nothing here is written to a client's diary. A phase can be drafted and changed by talking to Ember AI
     (08vu-phasetalk.js), which is told the coach's words, the phase and the titles of what the coach has, and
     nothing about any client or anything a client did.
   - Videos a coach uploads live in the private coach-videos bucket, opened by links that last six hours; a
     cover picture is one of the coach's files (body.photo), opened the same way. */
const PKG_BODY_MAX = 29000; // a little under what the database takes for one item
const PKG = { ed: null, startFor: null, open: {}, view: '', urls: {}, at: null };
const isPkg = it => it.kind === 'package';
const pkgList = () => (LIB.items || []).filter(isPkg);
/* what can be a lesson: anything in the vault, and a file or a video */
const pkgCanLesson = it => !isPkg(it) && !isFood(it);
const PK_ICON = {
  lesson: 'book',
  habit: 'check',
  form: 'edit',
  note: 'chat',
  workout: 'dumbbell',
  cardio: 'bolt',
  stat: 'scale',
  photo: 'camera',
  message: 'send',
  menu: 'fork',
};
const PK_NAME = PKG_KIND_NAME;
/* what each kind is for, on the coach's buttons */
const PK_HINT = {
  lesson: 'From your guides and files, or written here',
  workout: 'A day of one of your programmes',
  cardio: 'A walk, a run, a ride',
  habit: 'For a run of days',
  form: 'One of yours, on a day',
  stat: 'A weigh-in or measurements',
  photo: 'Progress photos',
  menu: 'One of your meal plans',
  note: 'A few words on a day',
  message: 'You send it on the day',
};
const PK_ADD_ORDER = ['lesson', 'workout', 'cardio', 'habit', 'form', 'stat', 'photo', 'menu', 'note', 'message'];
const PK_COVER_NAME = { forest: 'Forest', ember: 'Ember', slate: 'Slate', sand: 'Sand', plum: 'Plum', sea: 'Sea' };
const pkgEveryWords = n =>
  n === 1 ? 'every day' : n === 7 ? 'once a week' : 'every ' + (n === 2 ? 'second' : 'third') + ' day';
const PK_EVERY_SHORT = { 1: 'Daily', 2: 'Every 2nd day', 3: 'Every 3rd day', 7: 'Weekly' };
const pkgDayWord = d => 'Day ' + (d + 1);
const pkgPlural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');

/* ---------- covers: a plain colour of Ember's own, or the coach's own picture ---------- */
function pkgCoverHtml(b, title, o = {}) {
  const body = pkgClean(b);
  return `<div class="pk-cv c-${body.cover} ${o.cls || ''}" ${body.photo ? `data-ph="${esc(body.photo)}"` : ''}>${o.inner || ''}${title ? `<b class="pk-cv-t">${esc(title)}</b>` : ''}</div>`;
}
/* the pictures on covers: a link for each, made once for a few hours, laid on once it comes */
async function pkgPhotos() {
  const els = $$('[data-ph]').filter(e => !e.style.backgroundImage),
    need = [...new Set(els.map(e => e.dataset.ph))].filter(p => !PKG.urls[p] || PKG.urls[p].at < Date.now() - 3600e3);
  if (need.length && coachingOn() && !DEMO) {
    try {
      const got = await (await cgApi()).fileUrls(need);
      for (const p of need) PKG.urls[p] = { u: got[p] || '', at: Date.now() };
    } catch (e) {
      for (const p of need) PKG.urls[p] = { u: '', at: Date.now() };
    }
  }
  for (const e of $$('[data-ph]')) {
    const u = (PKG.urls[e.dataset.ph] || {}).u;
    if (u && !e.style.backgroundImage) {
      e.style.backgroundImage = `url("${u.replace(/"/g, '%22')}")`;
      e.classList.add('ph');
    }
  }
}
const pkgPhotosSoon = () => setTimeout(pkgPhotos, 0);
/* a ring for how much is done, drawn from two numbers */
function pkgRing(done, of, size = 56) {
  const r = size / 2 - 4,
    c = 2 * Math.PI * r,
    f = of ? Math.min(1, done / of) : 0;
  return `<svg class="pk-ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="bg"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="fg" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/><text x="50%" y="50%" dy="0.35em" text-anchor="middle">${Math.round(f * 100)}%</text></svg>`;
}

/* ---------- the coach: who is on a package, as runs the schedule understands ---------- */
const pkgSendStart = s => s.start_on || (s.sent_at || '').slice(0, 10);
const pkgSendOf = (id, link) => LIB.sends.find(x => x.item_id === id && x.link_id === link && x.direct);
/* a client's runs of the coach's packages, with what their shared copy says they did */
function pkgRunsFor(c) {
  if (!c || c.kind !== 'live' || !c.link || !LIB.items) return [];
  const doneIds = c.pkg || {};
  return pkgList()
    .map(it => {
      const s = pkgSendOf(it.id, c.link);
      if (!s) return null;
      const run = {
        id: it.id,
        title: it.title,
        body: it.body,
        start: pkgSendStart(s),
        paused: s.paused_on || null,
        mods: s.mods || null,
      };
      return {
        ...run,
        done: pkgDoneWith(run, Object.fromEntries((doneIds[it.id] || []).map(k => [k, '1'])), c.calr || {}),
      };
    })
    .filter(Boolean);
}
/* a lesson's title, for whoever is asking */
const pkgTitleOf = iid => {
  const it = ((isCoach() ? LIB.items : CG.lib) || []).find(x => x.id === iid);
  return it ? it.title : '';
};

/* ---------- a sample package for sample clients: invented on the device, never stored or sent ---------- */
const PK_SAMPLE_LESSONS = [
  'Why motivation fades',
  'Habits beat willpower',
  'The all-or-nothing trap',
  'Hunger, cravings and boredom',
  'Planning the week ahead',
  'Eating out without guilt',
  'Sleep and appetite',
];
function pkgSampleRun(c) {
  const steps = PK_SAMPLE_LESSONS.map((t, i) => ({ id: 's' + i, d: i * 2, k: 'lesson', iid: 'sample' + i }));
  steps.push({ id: 'h0', d: 0, k: 'habit', t: 'Protein at breakfast', len: 14 });
  steps.push({ id: 'n0', d: 7, k: 'note', t: 'One week in. Proud of you.' });
  steps.push({ id: 'w0', d: 0, k: 'stat', w: 1 }, { id: 'w1', d: 7, k: 'stat', w: 1 });
  steps.push({ id: 'p0', d: 0, k: 'photo', p: ['front', 'side'] });
  const seed = parseInt(hashStr(c.id || 'x'), 36);
  return {
    id: 'sample',
    title: 'Ignite phase',
    sample: true,
    body: { about: 'A sample phase', every: 2, cover: 'ember', steps },
    start: addDays(today(), -(7 + (seed % 4))),
    paused: null,
    done:
      seed % 2
        ? { s0: '1', s1: '1', h0: '1', w0: '1', p0: '1' }
        : { s0: '1', s1: '1', s2: '1', n0: '1', w0: '1', w1: '1' },
    titles: Object.fromEntries(PK_SAMPLE_LESSONS.map((t, i) => ['sample' + i, 'Sample lesson: ' + t])),
  };
}
const pkgRunsOf = c => (c && c.kind === 'sample' && guided() ? [pkgSampleRun(c)] : coachingOn() ? pkgRunsFor(c) : []);
const pkgTitles = run => iid => (run.titles && run.titles[iid]) || pkgTitleOf(iid);
/* the clients on a package, with their run and where they are */
function pkgPeople(id) {
  return libClients()
    .map(c => {
      const r = pkgRunsFor(c).find(x => x.id === id);
      return r ? { c, r, p: pkgProgress(r, today()) } : null;
    })
    .filter(Boolean);
}

/* ---------- the coach: the Packages page, a gallery ---------- */
/* what a phase's row says besides its name: who is behind on it, and what follows it */
function pkgRowMore(it, people) {
  const behind = people.filter(x => x.p.behind && !x.p.paused).length,
    next = pkgClean(it.body).next;
  return `${behind ? `<span class="pill gold">${behind} behind</span>` : ''}${next ? `<span class="pill">Then ${esc((pkgList().find(x => x.id === next) || {}).title || 'another')}</span>` : ''}`;
}
function pkgPage() {
  if (!libOn())
    return `${libHead('Phases', '', '')}<p class="empty">Phases work between real accounts: sign in, and invite a client.</p>`;
  if (LIB.items === null) {
    libLoad();
    return `${libHead('Phases', '', '')}<div class="busy"><div class="spinner"></div>Opening your phases</div>`;
  }
  if (PKG.view && pkgList().some(x => x.id === PKG.view)) return pkgViewPage(PKG.view);
  PKG.view = '';
  const list = pkgList();
  const courses = [...new Set((LIB.items || []).filter(it => COURSE_RE.test(it.folder || '')).map(it => it.folder))];
  return `${libHead(
    'Phases',
    list.length
      ? pkgPlural(list.length, 'phase') + '. Coaching laid out by day, built once and started for anyone'
      : 'Coaching laid out by day, built once and started for anyone',
    `<button class="btn sm ghost" data-act="pkgExamples">${ic('copy')} From an example</button><button class="btn sm ember" data-act="pkgNew">${ic('plus')} New phase</button>`,
  )}
    ${ptOn() ? ptAskHtml('pkg') : ''}
    <div id="pkgList">${
      list.length
        ? lbRowsHtml(
            list
              .map(lbRowItem)
              .map((r, i) => [r, i])
              .sort((x, y) => y[0].ed - x[0].ed || x[1] - y[1])
              .map(x => x[0]),
            { kind: false },
          )
        : `<section class="card stack pk-empty">${pkgCoverHtml({ cover: 'forest' }, 'Ignite phase', { cls: 'sm' })}<h2>Build a phase once, give it to anyone</h2><p class="small muted">Lay out lessons, workouts, habits, check-ins and messages week by week. Start it for a client from a date of your choosing and each step lands on their Today and in their calendar on its day. You see who is keeping up, and where people drop off.</p><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ember" data-act="pkgNew" style="width:auto">${ic('plus')} New phase</button><button class="btn sm ghost" data-act="pkgExamples" style="width:auto">From an example</button></div></section>`
    }</div>
    ${
      courses.length
        ? `<div class="grp">Courses in your guides and files</div><section class="card stack">${courses.map(f => `<div class="between small"><span>${esc(courseName(f))}</span><button class="link" data-act="pkgFromCourse" data-f="${esc(f)}">Turn into a phase</button></div>`).join('')}<p class="tiny muted">A phase keeps the lessons' order and pace, and adds a start date, the calendar and Today. The course keeps working as it is until you remove it.</p></section>`
        : ''
    }
    <div class="row" style="gap:8px"><button class="btn sm ghost" data-act="vidUpload" style="width:auto">${ic('upload')} Upload a lesson video</button></div>
    <p class="tiny muted">A client sees a step on its day, not before. You see which steps they marked done, and a reflection only when they choose to send it.</p>`;
}
A.pkgView = ({ id }) => {
  PKG.view = id || '';
  if (S.tab !== 'pkgs') return A.tab({ tab: 'pkgs' });
  render();
  window.scrollTo(0, 0);
};

/* ---------- the coach: one package's page: who is on it, how far, and where they drop off ---------- */
function pkgViewPage(id) {
  const it = pkgList().find(x => x.id === id),
    b = pkgClean(it.body),
    people = pkgPeople(id),
    behind = people.filter(x => x.p.behind && !x.p.paused),
    funnel = pkgFunnel(
      b,
      people.map(x => x.r),
      today(),
    ),
    refl = pkgReflsOf(id),
    auto = (CO.starter || {}).pkg === id,
    next = b.next && pkgList().find(x => x.id === b.next),
    prev = pkgList().filter(x => pkgClean(x.body).next === id);
  pkgPhotosSoon();
  const table = people.length
    ? `<div class="tbl-wrap"><table class="tbl pk-tbl"><thead><tr><th>Client</th><th>Where</th><th>Done</th><th>Late</th><th></th></tr></thead><tbody>${people
        .map(({ c, r, p }) => {
          const pc = p.of ? Math.round((p.done / p.of) * 100) : 0;
          return `<tr><td><button class="link" data-act="coClient" data-id="${c.id}">${esc(c.name)}</button>${r.mods && ((r.mods.skip || []).length || Object.keys(r.mods.at || {}).length) ? '<small class="muted" style="display:block">Their own copy</small>' : ''}</td><td class="tn small">${esc(pkgWhere(r, p))}</td><td><div class="bar ${pc === 100 ? 'good' : ''}" style="min-width:70px"><i style="width:${pc}%"></i></div><small class="tn muted">${p.done} of ${p.of}</small></td><td>${p.paused ? '<span class="pill">Paused</span>' : p.late ? `<span class="pill ${p.behind ? 'gold' : ''}">${p.late}</span>` : '<span class="muted small">None</span>'}</td><td><button class="link" data-act="pkgClientMenu" data-id="${id}" data-c="${c.id}">Change</button></td></tr>`;
        })
        .join('')}</tbody></table></div>`
    : `<p class="small muted">Nobody is on it yet. Assign it to one client or several, each from a day of your choosing.</p>`;
  const most = Math.max(1, ...funnel.map(x => x.reached));
  const steps = funnel.length
    ? `<div class="pk-fun">${funnel
        .map(({ step, reached, done }) => {
          const t = pkgStepTitle(step, b, pkgTitleOf);
          return `<div class="pk-fun-r"><span class="pk-fun-d tn">${pkgDayWord(step.d)}</span><span class="cal-ic sm">${ic(PK_ICON[step.k])}</span><span class="grow" style="min-width:0"><span class="ell small" style="display:block">${esc(t)}</span><span class="pk-fun-bar"><i class="r" style="width:${((reached / most) * 100).toFixed(1)}%"></i><i class="d" style="width:${((done / most) * 100).toFixed(1)}%"></i></span></span><span class="tn small muted pk-fun-n">${reached ? done + ' of ' + reached : 'Not yet'}</span></div>`;
        })
        .join(
          '',
        )}</div><div class="row tiny muted pk-lg"><span><u class="d"></u>Done</span><span><u class="r"></u>Reached the day, not done</span></div>`
    : '<p class="small muted">No steps yet.</p>';
  return `<div class="stack pk-view"><button class="link" data-act="pkgView" data-id="" style="align-self:flex-start">${ic('chev-l')} Library / Phases</button>
    ${pkgCoverHtml(b, it.title, { cls: 'hero', inner: `<span class="pk-cv-s">${esc(pkgSummary(b))}</span>` })}
    ${b.about ? `<p>${esc(b.about)}</p>` : ''}
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" style="width:auto" data-act="pkgDup" data-id="${id}">${ic('copy')} Duplicate</button><button class="btn sm ghost" style="width:auto" data-act="pkgEdit" data-id="${id}">${ic('pen')} Edit</button><button class="btn sm ember" style="width:auto" data-act="pkgStartFor" data-id="${id}">${ic('users')} Assign</button>${behind.length ? `<button class="btn sm ghost" style="width:auto" data-act="pkgNudgeAll" data-id="${id}">${ic('chat')} Message the ${behind.length} behind</button>` : ''}</div>
    <div class="pk-view-g">
      <section class="card stack"><div class="between"><h2>Who is on it</h2><span class="muted small">${people.length ? pkgPlural(people.length, 'client') + (behind.length ? ', ' + behind.length + ' behind' : '') : ''}</span></div>${table}</section>
      <section class="card stack"><div class="between"><h2>Each step</h2><span class="muted small">How many reached it, and did it</span></div>${steps}</section>
      <section class="card stack"><h2>Reflections</h2>${
        refl.length
          ? refl
              .map(
                x =>
                  `<div class="pk-refl"><div class="between small"><b>${esc(x.c.name)}</b><span class="muted tn">${x.d ? esc(inDate(x.d)) : ''}</span></div><div class="tiny muted">${esc(x.lesson)}${x.q ? ': ' + esc(x.q) : ''}</div><p class="small" style="white-space:pre-wrap">${esc(x.t)}</p></div>`,
              )
              .join('')
          : `<p class="small muted">A lesson can end with a question. A client's answer appears here only when they choose "Send to my coach".</p>`
      }</section>
      <section class="card stack"><h2>Running it</h2>
        <button class="chk" data-act="pkgAuto" data-id="${id}" aria-pressed="${auto}"><span class="tb"></span><span>Start it for each new client<small class="muted" style="display:block;font-weight:400">${auto ? ((CO.starter || {}).pkgWhen === 'mon' ? 'From the Monday after they join' : 'From the day they join') : 'When someone becomes your client, they start on it'}</small></span></button>
        ${
          auto
            ? `<div class="row" style="gap:6px;flex-wrap:wrap"><span class="small muted">From</span>${segHtml(
                'pkgWhen',
                [
                  ['now', 'The day they join'],
                  ['mon', 'The Monday after'],
                ],
                (CO.starter || {}).pkgWhen === 'mon' ? 'mon' : 'now',
              )}</div>`
            : ''
        }
        <div class="small">${next ? `When it ends, <b>${esc(next.title)}</b> starts the next day.` : 'Nothing follows it. Choose one in the editor, under "When it ends".'}${prev.length ? ` It follows ${prev.map(x => '<b>' + esc(x.title) + '</b>').join(', ')}.` : ''}</div>
        <div class="small">Lessons open ${b.order === 'seq' ? 'one after another: each once the one before it is done' : 'on their day'}.</div>
      </section>
    </div></div>`;
}
SEG.pkgWhen = v => {
  CO.starter = { ...(CO.starter || {}), pkgWhen: v === 'mon' ? 'mon' : 'now' };
  saveCO();
  render();
};
A.pkgAuto = ({ id }) => {
  const st = { ...(CO.starter || {}) };
  if (st.pkg === id) delete st.pkg;
  else st.pkg = id;
  CO.starter = st;
  saveCO();
  render();
  toast(st.pkg ? 'Each new client starts on it from now on. Clients you have already are not changed.' : 'Turned off.');
};
/* the reflections clients chose to send, newest first */
function pkgReflsOf(id) {
  const it = pkgList().find(x => x.id === id),
    b = it && pkgClean(it.body);
  if (!b) return [];
  const out = [];
  for (const c of libClients())
    for (const [step, r] of Object.entries((c.pkr || {})[id] || {})) {
      const s = b.steps.find(x => x.id === step);
      out.push({ c, d: r.d, t: r.t, lesson: s ? pkgStepTitle(s, b, pkgTitleOf) : 'A lesson', q: s ? s.q : '' });
    }
  return out.sort((x, y) => (x.d < y.d ? 1 : -1));
}

/* ---------- the coach: examples and copies ---------- */
A.pkgExamples = () => {
  openSheet(
    `${sh('Start from an example')}<div class="sheet-b"><p class="small muted">A frame to build on: the regular weigh-ins, photos and check-ins are laid out for you. The lessons, workouts, habits and words are yours to add, so nothing is written for you.</p>
    <button class="act" data-act="pkgExample" data-w="start">${ic('cal')}<span>A four-week start<small>A weigh-in each week, photos on the first and last day, your check-in each week</small></span></button>
    <button class="act" data-act="pkgExample" data-w="phase">${ic('cal')}<span>A twelve-week phase<small>Three stages of four weeks, a weigh-in each week, photos every six weeks, your check-in every four</small></span></button></div>`,
  );
};
A.pkgExample = async ({ w }) => {
  closeSheet();
  await formsLoad().catch(() => {});
  const f = formsOf('checkin')[0] || FORM_STARTERS.checkin,
    body = pkgExample(w === 'phase' ? 'phase' : 'start', { id: f.id || 'checkin', title: f.title, qs: f.qs });
  pkgEditor({ id: '', title: w === 'phase' ? 'Twelve-week phase' : 'Four-week start', body });
  toast('An example to build on. Name it, then add your lessons and workouts.');
};
A.pkgDup = ({ id }) => {
  const it = pkgList().find(x => x.id === id);
  if (!it) return;
  pkgEditor({ id: '', title: (it.title + ' (copy)').slice(0, 80), body: pkgClean(it.body) });
};

/* ---------- the coach: building a package ---------- */
A.pkgNew = () => {
  if (!libOn()) return toast('Sign in and invite a client first: phases are kept with your account.');
  pkgEditor({ id: '', title: '', body: { about: '', every: 2, steps: [] } });
};
A.pkgEdit = ({ id }) => {
  const it = pkgList().find(x => x.id === id);
  if (it) pkgEditor(it);
};
A.pkgFromCourse = ({ f }) => {
  const its = (LIB.items || []).filter(it => it.folder === f && pkgCanLesson(it));
  if (!its.length) return toast('That course has no lessons.');
  pkgEditor({
    id: '',
    title: courseName(f).slice(0, 80),
    body: pkgFromCourse(
      its.map(it => it.id),
      coursePace(f),
    ),
  });
};
function pkgEditor(it) {
  const b = pkgClean(it.body);
  PKG.ed = { id: it.id, title: it.title, ...b, steps: b.steps.map(s => ({ ...s })), wk: { ...b.wk }, fresh: !it.id };
  PKG.at = null;
  // with an account it saves as the coach works (08vw-autosave.js); a draft of the coach's own opens if there is one
  if (asOn() && !asDraftInto('pkg', PKG.ed)) asStart('pkg');
  formsLoad().catch(() => {});
  const box = openSheet(
    `${sh(it.id ? 'Change the phase' : 'New phase')}<div class="sheet-b" id="pkB"></div>
    <div class="sheet-f row" style="gap:8px" id="pkFoot">${pkgFootHtml()}</div>`,
    true,
  );
  box.parentElement.classList.add('lib-dlg', 'pk-dlg');
  /** @type {any} */ (box.parentElement)._onClose = asBeforeClose;
  pkgDrag(box);
  pkgDraw();
}
/* the foot of the editor: Done where it saves as the coach works, Save for a draft of Ember AI's until it is kept */
function pkgFootHtml() {
  const id = PKG.ed && PKG.ed.id;
  return asFor('pkg')
    ? `${asStatusHtml('pkg')}${id ? `<button class="btn ghost" style="width:auto" data-act="pkgDel">Delete</button>` : ''}<button class="btn ghost" style="width:auto" data-act="asUpdate" id="asUpd" ${AV.st === 'draft' ? '' : 'hidden'}>Update for clients</button><button class="btn" data-act="pkgEdDone" id="pkGo" style="width:auto">Done</button>`
    : `${PKG.ed && PKG.ed.ai ? '<span class="pill pt-pill" id="ptPill">Drafted by Ember AI · not saved</span>' : ''}${id ? `<button class="btn ghost" style="width:auto" data-act="pkgDel">Delete</button>` : ''}<button class="btn" data-act="pkgSave" id="pkGo">${id ? 'Save' : 'Save the phase'}</button>`;
}
function pkgFoot() {
  if ($('#pkFoot')) $('#pkFoot').innerHTML = pkgFootHtml();
}
/* keep what was typed before the editor is drawn again */
function pkgKeep() {
  const ed = PKG.ed;
  if (!ed || !$('#pkT')) return;
  ed.title = ($('#pkT').value || '').trim().slice(0, 80);
  ed.about = ($('#pkA').value || '').trim().slice(0, 300);
}
/* the words for a step on the board and in lists */
const pkgEdTitle = s => {
  const t = pkgStepTitle(s, PKG.ed, pkgTitleOf);
  return s.k === 'lesson' && s.iid && !pkgTitleOf(s.iid) && !s.t ? 'A lesson no longer in your library' : t;
};
function pkgDraw() {
  const ed = PKG.ed,
    b = $('#pkB');
  if (!ed || !b) return;
  const at = b.scrollTop,
    steps = ed.steps.slice().sort((x, y) => x.d - y.d),
    len = Math.max(pkgLength({ steps, wk: ed.wk }), 7),
    weeks = Math.min(Math.ceil((PKG_MAX_DAY + 1) / 7), Math.ceil(len / 7) + 1), // one empty week to grow into
    lessons = steps.filter(s => s.k === 'lesson').length,
    others = pkgList().filter(x => x.id !== ed.id);
  const stageAt = d => (ed.stages || []).find(x => x.d === d);
  const week = w => {
    const st = stageAt(w * 7),
      cells = Array.from({ length: 7 }, (_, i) => {
        const d = w * 7 + i,
          on = steps.filter(s => s.d === d),
          hab = steps.some(s => s.k === 'habit' && s.d <= d && d < s.d + s.len);
        return `<div class="pk-cell ${hab ? 'hab' : ''} ${d >= len ? 'out' : ''} ${PKG.at === d ? 'sel' : ''}" data-d="${d}"><button class="pk-dn tn" data-act="pkgAt" data-d="${d}" aria-label="Add to ${pkgDayWord(d)}">${d + 1}</button>${on
          .map(
            s =>
              `<button class="pk-chip k-${s.k} ${phMarked(s.id) ? 'pt-chg' : ''}" draggable="true" data-id="${s.id}" data-act="pkgStepEd" title="${esc(PK_NAME[s.k] + ': ' + pkgEdTitle(s) + (phMarked(s.id) ? ' (changed)' : ''))}">${ic(PK_ICON[s.k])}<span>${esc(pkgEdTitle(s))}</span></button>`,
          )
          .join('')}</div>`;
      }).join('');
    return `<div class="pk-wk"><div class="pk-wh"><span class="tiny"><b>Week ${w + 1}</b>${st ? ' · <span class="pk-stage">' + esc(st.n) + '</span>' : ''}</span><span class="row" style="gap:10px"><button class="link tiny" data-act="pkgStage" data-w="${w}">${st ? 'Rename stage' : 'Name a stage'}</button>${steps.some(s => s.d >= w * 7 && s.d < w * 7 + 7) ? `<button class="link tiny" data-act="pkgCopyWk" data-w="${w}">Copy to week ${w + 2}</button>` : ''}</span></div><div class="pk-row">${cells}</div></div>`;
  };
  b.innerHTML = `<div class="pk-ed">${phTalkHtml()}
    <div class="pk-ed-side stack">
      <label class="f">Name<input class="inp" id="pkT" maxlength="80" value="${esc(ed.title)}" autocomplete="off" placeholder="Ignite phase"></label>
      <label class="f">The promise, for your clients<textarea class="inp" id="pkA" rows="2" maxlength="300" placeholder="Four weeks to build the habits that make the rest easy.">${esc(ed.about)}</textarea></label>
      <div class="f">Cover<div class="pk-sw">${PKG_COVERS.map(k => `<button class="pk-cv c-${k} sw" data-act="pkgCover" data-c="${k}" aria-pressed="${!ed.photo && ed.cover === k}" aria-label="${PK_COVER_NAME[k]}"></button>`).join('')}<button class="pk-sw-up ${ed.photo ? 'on' : ''}" data-act="pkgCoverUp" aria-pressed="${!!ed.photo}">${ic('camera')}<span>${ed.photo ? 'Your picture' : 'A picture'}</span></button></div>${ed.photo ? `<button class="link tiny" data-act="pkgCoverX" style="align-self:flex-start">Use a colour instead</button>` : ''}</div>
      <div class="grp" style="margin-top:2px">Add a step${PKG.at != null ? ' on ' + pkgDayWord(PKG.at).toLowerCase() : ''}</div>
      <div class="pk-kinds">${PK_ADD_ORDER.map(k => `<button class="pk-kind" data-act="pkgAdd" data-k="${k}">${ic(PK_ICON[k])}<span>${PK_NAME[k]}<small>${PK_HINT[k]}</small></span></button>`).join('')}</div>
      <p class="tiny muted">Tap a day's number to add to that day. ${coDesk() ? 'Drag a step to move it.' : 'Tap a step to change or move it.'}</p>
      <details class="pk-more" ${ed.id ? '' : 'open'}><summary>How it runs</summary><div class="stack" style="gap:12px;margin-top:10px">
        <div class="f">Lessons come${segHtml(
          'pkgEvery',
          PKG_EVERY.map(n => [n, PK_EVERY_SHORT[n]]),
          ed.every,
        )}${lessons > 1 ? `<button class="link tiny" data-act="pkgSpace" style="align-self:flex-start;margin-top:6px">Space the lessons ${pkgEveryWords(ed.every)} again</button>` : ''}</div>
        <div class="f">Lessons open${segHtml(
          'pkgOrder',
          [
            ['day', 'On their day'],
            ['seq', 'One after another'],
          ],
          ed.order,
        )}<small class="muted">${ed.order === 'seq' ? 'A lesson opens on its day once the one before it is done, as in a course.' : 'Each opens on its day, done or not the one before.'}</small></div>
        <label class="f">A welcome video, optional<select class="inp" id="pkW" data-on="pkgWelcome"><option value="">None</option>${(
          LIB.items || []
        )
          .filter(x => x.kind === 'video')
          .map(x => `<option value="${x.id}" ${ed.welcome === x.id ? 'selected' : ''}>${esc(x.title)}</option>`)
          .join(
            '',
          )}</select><small class="muted">Shown at the top of their phase. Upload one under Phases.</small></label>
        <label class="f">When it ends<select class="inp" id="pkN" data-on="pkgNext"><option value="">Nothing follows</option>${others.map(x => `<option value="${x.id}" ${ed.next === x.id ? 'selected' : ''}>Start ${esc(x.title)} the next day</option>`).join('')}</select></label>
      </div></details>
      ${ed.id ? pkgWhoCard(ed.id) : ''}
    </div>
    <div class="pk-ed-main stack" style="gap:10px">
      <div class="between"><b>${esc(pkgSummary({ steps, wk: ed.wk }))}</b><span class="tiny muted">${pkgPlural(steps.length, 'step')} of ${PKG_MAX_STEPS}</span></div>
      <div class="pk-board" aria-label="Each day of the phase">${Array.from({ length: weeks }, (_, w) => week(w)).join('')}</div>
      <div class="row tiny muted pk-lg">${['lesson', 'workout', 'form', 'note'].map(k => `<span><i class="k-${k}"></i>${PK_NAME[k]}</span>`).join('')}<span><u></u>Habit running</span></div>
      <p class="tiny muted">A client sees each step on its day and can catch up on any they missed. Changes reach everyone on the phase from now on; what they already did stays done.</p>
    </div></div>`;
  b.scrollTop = at;
  pkgPhotosSoon();
}
/* dragging a step to another day, on a computer: one set of listeners on the editor */
function pkgDrag(box) {
  let id = '';
  box.addEventListener('dragstart', e => {
    const ch = e.target.closest && e.target.closest('.pk-chip');
    if (!ch) return;
    id = ch.dataset.id;
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('text/plain', id);
    ch.classList.add('drag');
  });
  box.addEventListener('dragend', () => {
    id = '';
    $$('.pk-cell.over', box).forEach(x => x.classList.remove('over'));
  });
  box.addEventListener('dragover', e => {
    const cell = e.target.closest && e.target.closest('.pk-cell');
    if (!cell || !id) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = e.altKey || e.ctrlKey ? 'copy' : 'move';
    $$('.pk-cell.over', box).forEach(x => x !== cell && x.classList.remove('over'));
    cell.classList.add('over');
  });
  box.addEventListener('drop', e => {
    const cell = e.target.closest && e.target.closest('.pk-cell');
    if (!cell || !id) return;
    e.preventDefault();
    const s = PKG.ed.steps.find(x => x.id === id),
      d = +cell.dataset.d;
    if (!s) return;
    pkgKeep();
    if (e.altKey || e.ctrlKey) {
      if (PKG.ed.steps.length >= PKG_MAX_STEPS) return toast('A phase holds up to ' + PKG_MAX_STEPS + ' steps.');
      PKG.ed.steps.push({ ...s, id: stepId(), d });
    } else s.d = d;
    id = '';
    pkgDraw();
  });
}
A.pkgAt = ({ d }) => {
  pkgKeep();
  PKG.at = PKG.at === +d ? null : +d;
  pkgDraw();
  if (PKG.at != null && !coDesk()) {
    const k = $('.pk-kinds');
    if (k) k.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
};
A.pkgCover = ({ c }) => {
  pkgKeep();
  PKG.ed.cover = c;
  delete PKG.ed.photo;
  pkgDraw();
};
A.pkgCoverX = () => A.pkgCover({ c: PKG.ed.cover || 'forest' });
A.pkgCoverUp = async () => {
  pkgKeep();
  const file = await pickFile('image/jpeg,image/png,image/webp');
  if (!file) return;
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast('Use a JPEG, PNG or WebP picture.');
  if (file.size > 5 * 1024 * 1024) return toast('That picture is over 5 MB. Use a smaller one.');
  toast('Uploading the picture…');
  try {
    const path = await (await cgApi()).fileUp(file, file.type.split('/')[1].replace('jpeg', 'jpg'), file.type);
    PKG.ed.photo = path;
    pkgDraw();
    toast('Your picture is the cover. Clients on the phase see it.', 'good');
  } catch (e) {
    toast(cgWhy(e));
  }
};
I.pkgWelcome = el => {
  pkgKeep();
  PKG.ed.welcome = el.value || '';
};
I.pkgNext = el => {
  pkgKeep();
  PKG.ed.next = el.value || '';
};
A.pkgEvery = ({ n }) => {
  pkgKeep();
  PKG.ed.every = +n;
  PKG.ed.steps = pkgSpread(
    PKG.ed.steps.slice().sort((x, y) => x.d - y.d),
    PKG.ed.every,
    Math.min(...PKG.ed.steps.filter(s => s.k === 'lesson').map(s => s.d), 0),
  );
  pkgDraw();
};
SEG.pkgEvery = v => A.pkgEvery({ n: v });
SEG.pkgOrder = v => {
  pkgKeep();
  PKG.ed.order = v === 'seq' ? 'seq' : 'day';
  pkgDraw();
};
A.pkgSpace = () => A.pkgEvery({ n: PKG.ed.every });
A.pkgCopyWk = ({ w }) => {
  pkgKeep();
  const before = PKG.ed.steps.length;
  PKG.ed.steps = pkgCopyWeek(PKG.ed.steps, +w);
  pkgDraw();
  const n = PKG.ed.steps.length - before;
  toast(n ? pkgPlural(n, 'step') + ' copied to week ' + (+w + 2) + '.' : 'Nothing could be copied.');
};
A.pkgStage = ({ w }) => {
  pkgKeep();
  const d = +w * 7,
    st = (PKG.ed.stages || []).find(x => x.d === d);
  openSheet(
    `${sh('A stage from week ' + (+w + 1))}<div class="sheet-b"><label class="f">Its name<input class="inp" id="psN" maxlength="40" value="${esc(st ? st.n : '')}" placeholder="Foundations"></label><p class="tiny muted">It runs until the next stage you name. Clients see it on their phase.</p></div>
    <div class="sheet-f">${st ? `<button class="btn ghost" style="width:auto" data-act="pkgStageGo" data-w="${w}" data-x="1">Remove</button>` : ''}<button class="btn" data-act="pkgStageGo" data-w="${w}">Keep it</button></div>`,
  );
};
A.pkgStageGo = ({ w, x }) => {
  const d = +w * 7,
    n = x ? '' : ($('#psN').value || '').trim().slice(0, 40);
  PKG.ed.stages = (PKG.ed.stages || []).filter(s => s.d !== d);
  if (n) PKG.ed.stages.push({ d, n });
  PKG.ed.stages.sort((a, b) => a.d - b.d);
  closeSheet();
  pkgDraw();
};
const pkgNextLessonDay = () => {
  const ls = PKG.ed.steps.filter(s => s.k === 'lesson');
  return ls.length ? Math.min(PKG_MAX_DAY, Math.max(...ls.map(s => s.d)) + PKG.ed.every) : 0;
};
/* the day a new step goes on: the day picked on the board, or a sensible one for its kind */
const pkgDayFor = k =>
  PKG.at != null
    ? PKG.at
    : k === 'lesson'
      ? pkgNextLessonDay()
      : k === 'form'
        ? Math.max(0, pkgLength({ steps: PKG.ed.steps, wk: PKG.ed.wk }) - 1)
        : 0;

/* ---------- one step: added or changed, each kind with what it needs ---------- */
A.pkgAdd = ({ k }) => {
  pkgKeep();
  if (PKG.ed.steps.length >= PKG_MAX_STEPS) return toast('A phase holds up to ' + PKG_MAX_STEPS + ' steps.');
  if (k === 'lesson' && PKG.at == null) return A.pkgAddLessons();
  pkgStepSheet(k, null);
};
A.pkgStepEd = ({ id }) => {
  pkgKeep();
  const s = PKG.ed.steps.find(x => x.id === id);
  if (s) pkgStepSheet(s.k, s);
};
async function pkgStepSheet(k, s) {
  const v = s || {},
    day = s ? s.d : pkgDayFor(k);
  let body = '';
  if (k === 'lesson') {
    const its = (LIB.items || []).filter(pkgCanLesson);
    body = `<label class="f">The lesson<select class="inp" id="plI" data-on="pkgLsrc"><option value="">Written here, by you</option>${its.map(x => `<option value="${x.id}" ${v.iid === x.id ? 'selected' : ''}>${esc(x.title)} (${esc(libSub(x))})</option>`).join('')}</select></label>
      <label class="f" id="plTw">Title<input class="inp" id="plT" maxlength="80" value="${esc(v.t || '')}" placeholder="Why motivation fades"></label>
      <label class="f">Notes, optional<textarea class="inp" id="plN" rows="5" maxlength="2000" placeholder="The words of the lesson, or notes beside the video.">${esc(v.nt || '')}</textarea></label>
      <label class="f">The one thing to remember, optional<input class="inp" id="plK" maxlength="200" value="${esc(v.key || '')}" placeholder="Habits beat motivation, every time."></label>
      <label class="f">A question to reflect on, optional<input class="inp" id="plQ" maxlength="200" value="${esc(v.q || '')}" placeholder="When did you last skip a session, and why?"></label>
      <p class="tiny muted">They answer the question for themselves. It comes to you only if they choose "Send to my coach".</p>
      ${s ? '' : `<button class="act" data-act="vidUpload" data-pk="1">${ic('upload')}<span>Upload a video for it<small>MP4 or MOV, up to 200 MB</small></span></button>`}`;
  } else if (k === 'workout') {
    const mine = Object.values(S.progs || {}).filter(x => x && x.days && x.days.length),
      cur = v.w && PKG.ed.wk[v.w];
    body = `<label class="f">Which workout<select class="inp" id="pwW" data-on="pkgWsrc">${cur ? `<option value="k:${esc(v.w)}">${esc(cur.t)} (as it is)</option>` : ''}${Object.entries(
      PKG.ed.wk,
    )
      .filter(([key]) => key !== v.w)
      .map(([key, x]) => `<option value="k:${esc(key)}">${esc(x.t)} (in this phase)</option>`)
      .join('')}${mine
      .slice(0, 20)
      .map(
        x =>
          `<optgroup label="Your programme: ${esc(x.n)}">${x.days.map((d, i) => `<option value="p:${esc(x.id)}:${i}">${esc(d.n)}</option>`).join('')}</optgroup>`,
      )
      .join('')}<option value="w">Write one out</option></select></label>
      <div id="pwWw" class="stack" style="gap:10px;display:none"><label class="f">Name<input class="inp" id="pwT" maxlength="80" placeholder="Full body A"></label><label class="f">Exercises, one on each line<textarea class="inp" id="pwEx" rows="5" placeholder="Goblet squat 3 x 10\nPress-up 3 x 12\nPlank 3 x 30s"></textarea></label></div>
      <p class="tiny muted">It lands on their calendar and Today, ready to start, and ticks itself off when they train that day. ${mine.length ? '' : 'Build programmes under Training to pick a day of one here.'}</p>`;
  } else if (k === 'cardio') {
    body = `<div class="f">Kind<div class="opts">${Object.entries(CARDIO)
      .map(
        ([c, x]) =>
          `<button type="button" data-act="calOne" data-g="pty" data-v="${c}" aria-pressed="${(v.ty || 'walk') === c}">${x.n}</button>`,
      )
      .join(
        '',
      )}</div></div><div class="grid2"><label class="f">Minutes<input class="inp" id="pcMin" inputmode="numeric" value="${v.min || 30}"></label><label class="f">Target, optional<input class="inp" id="pcTg" maxlength="60" value="${esc(v.tg || '')}" placeholder="Easy pace, zone 2"></label></div><p class="tiny muted">It ticks itself off when they log a session of that kind that day.</p>`;
  } else if (k === 'stat') {
    const w = s ? !!v.w : true,
      m = v.m || [];
    body = `<div class="f">What to take<div class="opts"><button type="button" data-act="calTog" data-g="pst" data-v="w" aria-pressed="${w}">Weight</button>${MEAS_KEYS.map(x => `<button type="button" data-act="calTog" data-g="pst" data-v="${x}" aria-pressed="${m.includes(x)}">${x}</button>`).join('')}</div></div>`;
  } else if (k === 'photo') {
    const p = v.p || ['front', 'side', 'back'];
    body = `<div class="f">Poses<div class="opts">${POSE_KEYS.map(x => `<button type="button" data-act="calTog" data-g="pph" data-v="${x}" aria-pressed="${p.includes(x)}">${POSES[x]}</button>`).join('')}</div></div><p class="tiny muted">${ic('lock')} Their photos stay private. They choose, photo by photo, whether you see one.</p>`;
  } else if (k === 'form') {
    const forms = await formsLoad().catch(() => []),
      starters = Object.entries(FORM_STARTERS).filter(([fk]) => fk !== 'screen');
    body = `<label class="f">Which form<select class="inp" id="pfF">${s ? `<option value="keep">${esc(v.t || 'Form')} (as it is)</option>` : ''}${forms.map(f => `<option value="${esc(f.id)}">${esc(f.title)}</option>`).join('')}${starters.map(([fk, f]) => `<option value="starter:${fk}">Ember's starter: ${esc(f.title)}</option>`).join('')}</select></label><p class="tiny muted">The questions go with the phase as they are now. Answers come to you like a check-in, and never take the place of one.</p>`;
  } else if (k === 'habit') {
    body = `<label class="f">The habit<input class="inp" id="phT" maxlength="80" value="${esc(v.t || '')}" placeholder="30 g of protein at breakfast" autocomplete="off"></label>
      <label class="f">Why, optional<input class="inp" id="phW" maxlength="140" value="${esc(v.why || '')}" placeholder="Keeps you full until lunch"></label>
      <label class="f">For how many days<input class="inp tn" id="phL" type="number" inputmode="numeric" min="1" max="${PKG_HABIT_MAX}" value="${v.len || 14}"></label>
      <p class="tiny muted">It joins their habits on Overview for those days, to tick each day.</p>`;
  } else if (k === 'note') {
    body = `<label class="f">What it says<textarea class="inp" id="pnT" rows="4" maxlength="400" placeholder="Halfway there. Look how far you have come.">${esc(v.t || '')}</textarea></label><p class="tiny muted">It shows in their phase on its day.</p>`;
  } else if (k === 'message') {
    body = `<label class="f">The message<textarea class="inp" id="pmT" rows="4" maxlength="600" placeholder="Day 3: how did the first workout feel? Reply here and tell me.">${esc(v.t || '')}</textarea></label><p class="tiny muted">On its day it waits under Needs you for each client on the phase, ready to send in one tap. You can change it before it goes. Nothing is sent by itself.</p>`;
  } else if (k === 'menu') {
    const menus = (LIB.items || []).filter(x => x.kind === 'menu');
    body = menus.length
      ? `<label class="f">Which meal plan<select class="inp" id="pmI">${menus.map(x => `<option value="${x.id}" ${v.iid === x.id ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></label><p class="tiny muted">It opens for them on its day, and its meals show on their Today as a plan to follow if it suits.</p>`
      : `<p class="empty">You have no meal plans yet. Lay one out under Recipes and menus first.</p>`;
  }
  openSheet(
    `${sh((s ? 'Change: ' : 'Add: ') + PK_NAME[k])}<div class="sheet-b">${body}
    <div class="f">On day<div class="row" style="gap:6px;align-items:center"><button type="button" class="icon-btn" data-act="pkgDayBy" data-n="-1" aria-label="A day earlier">${ic('minus')}</button><input class="inp tn" id="pkSD" type="number" inputmode="numeric" min="1" max="${PKG_MAX_DAY + 1}" value="${day + 1}" style="width:90px;text-align:center"><button type="button" class="icon-btn" data-act="pkgDayBy" data-n="1" aria-label="A day later">${ic('plus')}</button><button type="button" class="link small" data-act="pkgDayBy" data-n="7">A week later</button></div><small class="muted" id="pkSDw">${esc(pkgDayHint(day))}</small></div></div>
    <div class="sheet-f">${s ? `<button class="btn ghost" style="width:auto" data-act="pkgStepDel" data-id="${s.id}">Remove</button>` : ''}<button class="btn" data-act="pkgStepSave" data-k="${k}" data-id="${s ? s.id : ''}">${s ? 'Keep the change' : 'Add it'}</button></div>`,
    true,
  );
  if (k === 'lesson') I.pkgLsrc($('#plI'));
  if (k === 'workout') I.pkgWsrc($('#pwW'));
}
const pkgDayHint = d => 'Week ' + (Math.floor(d / 7) + 1) + ', day ' + ((d % 7) + 1) + ' of the week';
A.pkgDayBy = ({ n }) => {
  const el = $('#pkSD'),
    v = clamp(Math.round(num(el.value)) + +n, 1, PKG_MAX_DAY + 1);
  el.value = String(v);
  $('#pkSDw').textContent = pkgDayHint(v - 1);
};
I.pkgLsrc = el => {
  if ($('#plT'))
    $('#plT').placeholder = el.value ? 'The library title, unless you give it another' : 'Why motivation fades';
};
I.pkgWsrc = el => {
  const w = $('#pwWw');
  if (w) w.style.display = el.value === 'w' ? '' : 'none';
};
A.pkgStepSave = async ({ k, id }) => {
  const ed = PKG.ed,
    d = clamp(Math.round(num($('#pkSD').value)) - 1, 0, PKG_MAX_DAY),
    old = id ? ed.steps.find(x => x.id === id) : null,
    s = { id: old ? old.id : stepId(), d, k };
  if (k === 'lesson') {
    s.iid = $('#plI').value || '';
    s.t = ($('#plT').value || '').trim().slice(0, 80);
    s.nt = ($('#plN').value || '').trim().slice(0, 2000);
    s.key = ($('#plK').value || '').trim().slice(0, 200);
    s.q = ($('#plQ').value || '').trim().slice(0, 200);
    if (!s.iid && !(s.t && s.nt))
      return toast('Pick a lesson from your guides and files, or give it a title and notes.');
  } else if (k === 'workout') {
    const v = $('#pwW').value;
    if (v.startsWith('k:')) s.w = v.slice(2);
    else {
      let t = '',
        its = [];
      if (v.startsWith('p:')) {
        const [, pid, i] = v.split(':'),
          day = ((S.progs || {})[pid] || {}).days?.[+i];
        if (!day) return toast('That workout is no longer there.');
        t = day.n;
        its = day.items.map(x => ({ ...x, name: exn(x) }));
      } else {
        its = ($('#pwEx').value || '').split('\n').map(calExLine).filter(Boolean);
        t = ($('#pwT').value || '').trim() || 'Workout';
        if (!its.length) return toast('Write at least one exercise, or pick a workout.');
      }
      const same = Object.entries(ed.wk).find(([, x]) => x.t === t && JSON.stringify(x.its) === JSON.stringify(its));
      if (same) s.w = same[0];
      else {
        if (Object.keys(ed.wk).length >= PKG_MAX_WK)
          return toast('A phase holds up to ' + PKG_MAX_WK + ' different workouts. Use one already in it.');
        s.w = stepId();
        ed.wk[s.w] = { t: t.slice(0, 80), its };
      }
    }
  } else if (k === 'cardio') {
    s.ty = calPicked('pty')[0] || 'walk';
    s.min = clamp(r0(num($('#pcMin').value)), 0, 600);
    s.tg = ($('#pcTg').value || '').trim().slice(0, 60);
  } else if (k === 'stat') {
    const p = calPicked('pst');
    if (!p.length) return toast('Choose what to take.');
    s.w = p.includes('w') ? 1 : 0;
    s.m = p.filter(x => x !== 'w');
  } else if (k === 'photo') {
    s.p = calPicked('pph');
    if (!s.p.length) return toast('Choose at least one pose.');
  } else if (k === 'form') {
    const v = $('#pfF').value;
    if (v === 'keep' && old) Object.assign(s, { fid: old.fid, t: old.t, qs: old.qs });
    else {
      const f = v.startsWith('starter:') ? FORM_STARTERS[v.slice(8)] : (FORMS || []).find(x => x.id === v);
      if (!f || !(f.qs || []).length) return toast('That form has no questions yet.');
      Object.assign(s, { fid: v.slice(0, 40), t: (f.title || 'Form').slice(0, 80), qs: clone(f.qs.slice(0, 30)) });
    }
    if (ed.steps.filter(x => x.k === 'form' && x.id !== s.id).length >= 6)
      return toast('A phase holds up to six forms.');
  } else if (k === 'habit') {
    s.t = ($('#phT').value || '').trim().slice(0, 80);
    if (!s.t) return toast('Say what the habit is.');
    s.why = ($('#phW').value || '').trim().slice(0, 140);
    s.len = clamp(Math.round(num($('#phL').value)) || 7, 1, PKG_HABIT_MAX);
  } else if (k === 'note') {
    s.t = ($('#pnT').value || '').trim().slice(0, 400);
    if (!s.t) return toast('Write the note first.');
  } else if (k === 'message') {
    s.t = ($('#pmT').value || '').trim().slice(0, 600);
    if (!s.t) return toast('Write the message first.');
  } else if (k === 'menu') {
    if (!$('#pmI')) return toast('Lay out a meal plan first.');
    s.iid = $('#pmI').value;
  }
  // a step that does not survive the package's own rules is not added
  if (!pkgClean({ steps: [s], wk: ed.wk }).steps.length) return toast('That step is missing something.');
  if (old) Object.keys(old).forEach(x => delete old[x]);
  if (old) Object.assign(old, s);
  else ed.steps.push(s);
  closeSheet();
  pkgDraw();
};
A.pkgStepDel = ({ id }) => {
  PKG.ed.steps = PKG.ed.steps.filter(s => s.id !== id);
  closeSheet();
  pkgDraw();
};
/* lessons: tick the ones to add, in the order they should come */
A.pkgAddLessons = () => {
  pkgKeep();
  const have = new Set(PKG.ed.steps.filter(s => s.k === 'lesson').map(s => s.iid)),
    its = (LIB.items || []).filter(pkgCanLesson);
  PKG.pick = [];
  openSheet(
    `${sh('Add lessons')}<div class="sheet-b"><p class="small muted">Tick them in the order they should come. Each is laid out ${pkgEveryWords(PKG.ed.every)} after the last lesson.</p>
    <div class="two"><button class="act" data-act="vidUpload" data-pk="1">${ic('upload')}<span>Upload a video<small>MP4 or MOV, up to 200 MB</small></span></button><button class="act" data-act="pkgLessonOwn">${ic('pen')}<span>Write one here<small>A title, notes and a question</small></span></button></div>
    ${
      its.length
        ? `<div class="stack" style="gap:6px">${its
            .map(
              it =>
                `<button class="chk" data-act="pkgPick" data-id="${it.id}" aria-pressed="false" ${have.has(it.id) ? 'disabled' : ''}><span class="tb"></span><span style="min-width:0"><span class="ell" style="display:block">${esc(it.title)}</span><small class="muted ell" style="display:block;font-weight:400">${have.has(it.id) ? 'In this phase already' : esc(libSub(it))}</small></span><span class="pill tn" id="pkN${it.id}" hidden></span></button>`,
            )
            .join('')}</div>`
        : `<p class="empty">You have no lessons yet. Upload a video, write a lesson here, or add a link or a guide in Guides and files.</p>`
    }</div><div class="sheet-f"><button class="btn" data-act="pkgPickDone">Add them</button></div>`,
    true,
  );
};
A.pkgLessonOwn = () => {
  closeSheet();
  pkgStepSheet('lesson', null).then(() => {
    const sel = $('#plI');
    if (sel) {
      sel.value = '';
      I.pkgLsrc(sel);
    }
  });
};
A.pkgPick = ({ id }, el) => {
  const i = PKG.pick.indexOf(id);
  if (i >= 0) PKG.pick.splice(i, 1);
  else PKG.pick.push(id);
  el.setAttribute('aria-pressed', String(i < 0));
  PKG.pick.forEach((x, n) => {
    const p = $('#pkN' + x);
    if (p) {
      p.hidden = false;
      p.textContent = String(n + 1);
    }
  });
  if (i >= 0 && $('#pkN' + id)) $('#pkN' + id).hidden = true;
};
A.pkgPickDone = () => {
  closeSheet();
  for (const iid of PKG.pick) {
    if (PKG.ed.steps.length >= PKG_MAX_STEPS) break;
    PKG.ed.steps.push({ id: stepId(), d: pkgNextLessonDay(), k: 'lesson', iid });
  }
  PKG.pick = [];
  pkgDraw();
};
/* the body as kept: the schedule's shape, with each form's questions */
function pkgBodyOf(ed) {
  const b = pkgClean({
    about: ed.about,
    every: ed.every,
    steps: ed.steps,
    cover: ed.cover,
    photo: ed.photo,
    welcome: ed.welcome,
    order: ed.order,
    next: ed.next && ed.next !== ed.id ? ed.next : '',
    stages: ed.stages,
    wk: ed.wk,
  });
  b.steps = b.steps.map(s => {
    if (s.k !== 'form') return s;
    const src = ed.steps.find(x => x.id === s.id);
    return { ...s, qs: (src && src.qs) || [] };
  });
  return b;
}
A.pkgSave = async () => {
  pkgKeep();
  const ed = PKG.ed;
  if (!ed.title) return toast('Give the phase a name.');
  if (!ed.steps.length) return toast('Add at least one step.');
  const body = pkgBodyOf(ed);
  if (JSON.stringify(body).length > PKG_BODY_MAX)
    return toast('That is too much for one phase. Split it in two, and set the second to follow the first.');
  const go = $('#pkGo');
  go.disabled = true;
  try {
    const api = await cgApi(),
      row = { kind: 'package', title: ed.title, body, folder: '', pinned: false, to_all: false };
    let id = ed.id;
    if (id) await api.itemSet(id, { title: row.title, body });
    else
      id = (await api.itemsAdd([{ ...row, pos: (LIB.items || []).reduce((m, x) => Math.max(m, x.pos), 0) + 1 }]))[0].id;
    // clients already on it get any lesson that is new to them
    const links = LIB.sends.filter(s => s.item_id === id && s.direct).map(s => s.link_id);
    if (links.length) await pkgSendLessons(body, links);
    asDraftDrop(asKey('pkg', id)); // what is saved is what clients have: no draft of it is left
    await libRefresh();
    closeSheet();
    PKG.view = id;
    if (S.tab === 'pkgs') render();
    else A.tab({ tab: 'pkgs' });
    if (ed.fresh != null ? ed.fresh : !ed.id) {
      toast('Saved. Now assign it to a client.', 'good', { label: 'Assign', act: 'pkgStartFor', data: { id } });
      PKG.last = id;
    } else toast(links.length ? 'Saved. Everyone on it sees the change from now on.' : 'Saved.', 'good');
  } catch (e) {
    go.disabled = false;
    toast(cgWhy(e));
  }
};
/* Done, with an account: a package nobody is on was saved as the coach worked; one that clients are on keeps the
   changes as a draft until they press Update for clients */
A.pkgEdDone = async () => {
  pkgKeep();
  const ed = PKG.ed,
    r = await asDone();
  if (r.live || (!ed.id && AS_B.pkg.empty(ed))) {
    closeSheet();
    render();
    if (r.live && r.draft)
      toast('Your changes are kept as a draft. Clients still have the last version until you update them.');
    return;
  }
  return A.pkgSave();
};
A.pkgDel = async () => {
  const id = PKG.ed && PKG.ed.id;
  if (!id) return;
  if (!$('#pkGo').dataset.sure) {
    $('#pkGo').dataset.sure = '1';
    return toast('This stops it for everyone on it. Lessons stay in your guides and files.', '', {
      label: 'Delete it',
      act: 'pkgDel',
    });
  }
  try {
    await (await cgApi()).itemsDel([id]);
    if ((CO.starter || {}).pkg === id) {
      CO.starter = { ...CO.starter };
      delete CO.starter.pkg;
      saveCO();
    }
    await libRefresh();
    closeSheet();
    PKG.view = '';
    render();
    toast('Deleted.');
  } catch (e) {
    toast(cgWhy(e));
  }
};
/* the lessons, videos and meal plans in a package go to the clients on it, so they can open them on the day */
async function pkgSendLessons(body, links) {
  const b = pkgClean(body),
    iids = [...new Set([...b.steps.filter(s => s.iid).map(s => s.iid), ...(b.welcome ? [b.welcome] : [])])];
  if (iids.length) await ktSpread(iids, { all: false, tags: [], ids: links });
}

/* ---------- the coach: who is on it, and starting it for someone ---------- */
function pkgWhoCard(id) {
  const it = pkgList().find(x => x.id === id);
  if (!it) return '';
  const rows = pkgPeople(id);
  return `<div class="card stack" style="gap:2px" id="pkWho"><div class="between"><b>Who is on it</b><button class="link" data-act="pkgStartFor" data-id="${id}">Assign it to someone</button></div>${
    rows.length
      ? rows
          .map(
            ({ c, r, p }) =>
              `<div class="pk-who"><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(c.name)}</b><small class="muted">${pkgWhere(r, p)}</small></span><span class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-end">${p.paused ? '<span class="pill">Paused</span>' : p.behind ? `<span class="pill gold">${p.late} behind</span>` : ''}<button class="link" data-act="pkgClientMenu" data-id="${id}" data-c="${c.id}">Change</button></span></div>`,
          )
          .join('')
      : `<p class="small muted">Nobody yet.</p>`
  }</div>`;
}
/* where a client is on a package, in words */
function pkgWhere(r, p) {
  if (!isDay(r.start)) return '';
  if (!p.started) return 'Starts ' + inDate(r.start);
  if (p.ended) return 'Finished its days · ' + p.done + ' of ' + p.of + ' done';
  return pkgDayWord(p.day) + ' of ' + p.len + ' · ' + p.done + ' of ' + p.of + ' done' + (p.paused ? ' · paused' : '');
}
const pkgBodyById = id => {
  const it = pkgList().find(x => x.id === id);
  return it ? it.body : null;
};
A.pkgStartFor = ({ id, c, date } = {}) => {
  id = id || (PKG.ed && PKG.ed.id) || PKG.last;
  const it = pkgList().find(x => x.id === id);
  if (!it) {
    // from a client's page or a calendar day: choose the package first
    const list = pkgList();
    if (!list.length)
      return toast('Make a phase first, under Library, Phases.', '', {
        label: 'Phases',
        act: 'tab',
        data: { tab: 'pkgs' },
      });
    return openSheet(
      `${sh('Start a phase')}<div class="sheet-b">${list.map(p => `<button class="act" data-act="pkgStartFor" data-id="${p.id}" data-c="${esc(c || '')}" data-date="${esc(date || '')}">${ic('cal')}<span>${esc(p.title)}<small>${esc(pkgSummary(p.body))}</small></span></button>`).join('')}</div>`,
    );
  }
  const cs = libClients(),
    on = new Set(LIB.sends.filter(s => s.item_id === id && s.direct).map(s => s.link_id)),
    pre = c ? getClient(c) || cs.find(x => x.link === c) : null,
    chain = pkgChain(id, today(), pkgBodyById);
  PKG.startFor = { id, links: pre && pre.link && !on.has(pre.link) ? [pre.link] : [] };
  if (sheets.length && $('#pkSt')) closeSheet();
  const mon = addDays(today(), (8 - pdate(today()).getDay()) % 7 || 7);
  openSheet(
    `${sh('Start ' + it.title)}<div class="sheet-b" id="pkSt"><label class="f">Day 1 is<input class="inp" type="date" id="pkD" value="${esc(isDay(date) && date >= today() ? date : addDays(today(), 1))}" min="${addDays(today(), -30)}"></label>
    <div class="row" style="gap:6px;flex-wrap:wrap"><button class="chip-b" data-act="pkgStartDay" data-d="${today()}">Today</button><button class="chip-b" data-act="pkgStartDay" data-d="${addDays(today(), 1)}">Tomorrow</button><button class="chip-b" data-act="pkgStartDay" data-d="${mon}">Next Monday</button></div>
    <div class="f">For<div class="row" style="gap:10px;margin:4px 0"><button class="link small" data-act="pkgStartAll">Everyone not on it</button></div><div class="stack" style="gap:6px;margin-top:2px">${
      cs
        .map(
          x =>
            `<button class="chk" data-act="pkgStartPick" data-l="${x.link}" aria-pressed="${PKG.startFor.links.includes(x.link)}" ${on.has(x.link) ? 'disabled' : ''}><span class="tb"></span><span>${esc(x.name)}${on.has(x.link) ? '<small class="muted" style="display:block;font-weight:400">On it already</small>' : ''}</span></button>`,
        )
        .join('') || '<p class="small muted">No clients with their own account yet.</p>'
    }</div></div>
    ${
      chain.length > 1
        ? `<p class="small">Then, in a row: ${chain
            .slice(1)
            .map(x => '<b>' + esc((pkgList().find(p => p.id === x.id) || {}).title || '') + '</b>')
            .join(', then ')}, each starting the day after the one before ends.</p>`
        : ''
    }
    <p class="tiny muted">Each client gets the phase from their own start, and its lessons arrive in their library on their day.</p></div>
    <div class="sheet-f"><button class="btn ember" data-act="pkgStartGo" id="pkSGo">Start it</button></div>`,
  );
};
A.pkgStartDay = ({ d }) => {
  const el = $('#pkD');
  if (el) el.value = d;
};
A.pkgStartAll = () =>
  $$('#pkSt [data-act="pkgStartPick"]:not([disabled])').forEach(el => {
    if (el.getAttribute('aria-pressed') !== 'true') A.pkgStartPick(el.dataset, el);
  });
A.pkgStartPick = ({ l }, el) => {
  const ls = PKG.startFor.links,
    i = ls.indexOf(l);
  if (i >= 0) ls.splice(i, 1);
  else ls.push(l);
  el.setAttribute('aria-pressed', String(i < 0));
};
/* start a package, and those that follow it, for some clients from a day */
async function pkgStartChain(api, id, links, start) {
  let n = 0;
  for (const x of pkgChain(id, start, pkgBodyById)) {
    const body = pkgBodyById(x.id),
      k = await api.pkgStart(x.id, links, x.start);
    if (x.id === id) n = k;
    await pkgSendLessons(body, links);
  }
  return n;
}
A.pkgStartGo = async () => {
  const st = PKG.startFor,
    it = pkgList().find(x => x.id === st.id),
    start = ($('#pkD').value || '').trim();
  if (!it) return;
  if (!isDay(start)) return toast('Pick the day it starts.');
  if (!st.links.length) return toast('Pick who it is for.');
  const go = $('#pkSGo');
  go.disabled = true;
  try {
    const n = await pkgStartChain(await cgApi(), it.id, st.links, start);
    await libRefresh();
    closeSheet();
    pkgRedrawCoach();
    toast(`Started for ${n} client${n === 1 ? '' : 's'} from ${start === today() ? 'today' : inDate(start)}.`, 'good');
  } catch (e) {
    go.disabled = false;
    toast(
      e && /plan_lapsed/.test(e.message || '') ? 'Your plan has lapsed: renew it to start something new.' : cgWhy(e),
    );
  }
};
function pkgRedrawCoach() {
  if ($('#pkB')) pkgDraw();
  else if ($('#ccBody')) renderClient();
  else render();
}
/* each new client: started by the coach's app the first time it sees them (cgWelcome in 08l-coaching.js) */
async function pkgWelcome(api, linkId) {
  const st = CO.starter || {};
  if (!st.pkg) return;
  if (!LIB.items) await libLoad();
  if (!pkgList().some(x => x.id === st.pkg)) return;
  const start = st.pkgWhen === 'mon' ? addDays(today(), (8 - pdate(today()).getDay()) % 7 || 7) : today();
  await pkgStartChain(api, st.pkg, [linkId], start);
}

/* ---------- one client on a package: move, pause, their own copy, or stop ---------- */
A.pkgClientMenu = ({ id, c }) => {
  const cl = getClient(c),
    r = cl && pkgRunsFor(cl).find(x => x.id === id);
  if (!r) return;
  PKG.cm = { id, c };
  const p = pkgProgress(r, today()),
    own = r.mods && ((r.mods.skip || []).length || Object.keys(r.mods.at || {}).length);
  openSheet(
    `${sh(cl.name + ': ' + r.title)}<div class="sheet-b"><p class="small">${esc(pkgWhere(r, p))}${p.late ? '. ' + p.late + ' past their day and not marked done.' : '.'}</p>
    <label class="f">Day 1 is<input class="inp" type="date" id="pkMv" value="${esc(r.start)}"></label>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-act="pkgMove">Move the start</button>${p.paused ? `<button class="btn sm ghost" data-act="pkgPause" data-on="">Resume</button>` : p.started && !p.ended ? `<button class="btn sm ghost" data-act="pkgPause" data-on="1">Pause</button>` : ''}<button class="btn sm ghost" data-act="pkgOwn">${own ? 'Their own copy' : 'Change it for ' + esc(cl.name.split(' ')[0])}</button><button class="btn sm ghost" data-act="pkgNudgeIt">Message them</button></div>
    <p class="tiny muted">Pausing stops new steps from arriving; resuming picks up on the day they were on. A phase that follows this one moves with it. Stopping takes the phase away; lessons they already have stay in their library.</p></div>
    <div class="sheet-f"><button class="btn ghost" data-act="pkgStop" id="pkStop">Stop it for ${esc(cl.name.split(' ')[0])}</button></div>`,
  );
};
/* the packages started to follow this one for a client: those whose start is the day after the one before */
function pkgFollowers(cl, id) {
  const out = [];
  let cur = pkgRunsFor(cl).find(x => x.id === id);
  const seen = new Set([id]);
  while (cur) {
    const nx = pkgClean(cur.body).next;
    if (!nx || seen.has(nx)) break;
    seen.add(nx);
    const r = pkgRunsFor(cl).find(x => x.id === nx);
    if (!r || r.start !== dayAdd(cur.start, Math.max(1, pkgLength(cur.body, cur.mods)))) break;
    out.push(r);
    cur = r;
  }
  return out;
}
async function pkgDates(patch, msg, shift = 0) {
  const { id, c } = PKG.cm,
    cl = getClient(c);
  try {
    const api = await cgApi(),
      follow = shift ? pkgFollowers(cl, id) : [];
    await api.pkgDates(id, cl.link, patch);
    for (const r of follow) await api.pkgDates(r.id, cl.link, { start_on: dayAdd(r.start, shift) });
    await libRefresh();
    closeSheet();
    pkgRedrawCoach();
    toast(msg, 'good');
  } catch (e) {
    toast(cgWhy(e));
  }
}
A.pkgMove = () => {
  const v = ($('#pkMv').value || '').trim(),
    { id, c } = PKG.cm,
    r = pkgRunsFor(getClient(c)).find(x => x.id === id);
  if (!isDay(v) || !r) return toast('Pick a day.');
  pkgDates({ start_on: v }, 'Day 1 is now ' + inDate(v) + '.', dayDiff(r.start, v));
};
A.pkgPause = ({ on }) => {
  const { id, c } = PKG.cm,
    r = pkgRunsFor(getClient(c)).find(x => x.id === id);
  if (!r) return;
  if (on) return pkgDates({ paused_on: today() }, 'Paused. Nothing new arrives until you resume it.');
  // resuming: the days on pause are added to the start, so they pick up on the day they were on
  const gap = Math.max(0, dayDiff(r.paused, today()));
  pkgDates(
    { start_on: dayAdd(r.start, gap), paused_on: null },
    'Resumed from ' + pkgDayWord(pkgDayNow(r, today())) + '.',
    gap,
  );
};
A.pkgStop = async () => {
  const { id, c } = PKG.cm,
    cl = getClient(c);
  if (!$('#pkStop').dataset.sure) {
    $('#pkStop').dataset.sure = '1';
    const f = pkgFollowers(cl, id).filter(r => !pkgProgress(r, today()).started);
    return toast(
      'This takes the phase away from ' +
        cl.name.split(' ')[0] +
        (f.length ? ', and ' + pkgPlural(f.length, 'package') + ' set to follow it' : '') +
        '.',
      '',
      { label: 'Stop it', act: 'pkgStop' },
    );
  }
  try {
    const api = await cgApi();
    for (const r of pkgFollowers(cl, id).filter(r => !pkgProgress(r, today()).started))
      await api.itemUnsend(r.id, [cl.link]);
    await api.itemUnsend(id, [cl.link]);
    await libRefresh();
    closeSheet();
    pkgRedrawCoach();
    toast('Stopped.');
  } catch (e) {
    toast(cgWhy(e));
  }
};
A.pkgNudgeIt = () => {
  const { id, c } = PKG.cm,
    cl = getClient(c),
    it = pkgList().find(x => x.id === id);
  closeAll();
  chatWith(
    cl.id,
    `Hi ${cl.name.split(' ')[0]}, how are you finding ${it ? it.title : 'the phase'}? Your next steps are waiting on Overview.`,
  );
};
/* their own copy: leave steps out for them, or put one on another day */
A.pkgOwn = () => {
  const { id, c } = PKG.cm,
    cl = getClient(c),
    r = cl && pkgRunsFor(cl).find(x => x.id === id);
  if (!r) return;
  const b = pkgClean(r.body),
    m = pkgModsClean(r.mods, b);
  PKG.own = { skip: [...m.skip], at: { ...m.at } };
  openSheet(
    `${sh(cl.name.split(' ')[0] + "'s own copy")}<div class="sheet-b"><p class="small muted">Changes here are for ${esc(cl.name.split(' ')[0])} alone; everyone else keeps the phase as it is. To add something just for them, put it on a day in their calendar.</p>
    <section class="card" style="padding:2px 14px">${b.steps
      .map(
        s =>
          `<div class="pk-s"><button class="tick sm" data-act="pkgOwnTog" data-id="${s.id}" aria-pressed="${!m.skip.includes(s.id)}" aria-label="Keep ${esc(pkgStepTitle(s, b, pkgTitleOf))}">${ic('check')}</button><span class="cal-ic sm">${ic(PK_ICON[s.k])}</span><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(pkgStepTitle(s, b, pkgTitleOf))}</b><small class="muted">${PK_NAME[s.k]}${m.at[s.id] != null ? ' · moved for them' : ''}</small></span><label class="pk-day"><span class="tiny muted">Day</span><input class="inp tn" type="number" inputmode="numeric" min="1" max="${PKG_MAX_DAY + 1}" value="${(m.at[s.id] != null ? m.at[s.id] : s.d) + 1}" data-on="pkgOwnDay" data-id="${s.id}" data-d="${s.d}"></label></div>`,
      )
      .join('')}</section></div>
    <div class="sheet-f">${m.skip.length || Object.keys(m.at).length ? `<button class="btn ghost" style="width:auto" data-act="pkgOwnSave" data-x="1">Back to the phase as it is</button>` : ''}<button class="btn" data-act="pkgOwnSave">Keep their copy</button></div>`,
    true,
  );
};
A.pkgOwnTog = ({ id }, el) => {
  const i = PKG.own.skip.indexOf(id);
  if (i >= 0) PKG.own.skip.splice(i, 1);
  else PKG.own.skip.push(id);
  el.setAttribute('aria-pressed', String(i >= 0));
};
I.pkgOwnDay = el => {
  const v = Math.round(num(el.value)) - 1;
  if (!(v >= 0)) return;
  if (v === +el.dataset.d) delete PKG.own.at[el.dataset.id];
  else PKG.own.at[el.dataset.id] = clamp(v, 0, PKG_MAX_DAY);
};
A.pkgOwnSave = ({ x }) => {
  const m = x ? null : PKG.own;
  pkgDates(
    { mods: m && (m.skip.length || Object.keys(m.at).length) ? m : null },
    x ? 'They have the phase as it is again.' : 'Kept. Only they see these changes.',
  );
};
/* message the clients who are behind, in the coach's own words */
A.pkgNudgeAll = ({ id }) => {
  const it = pkgList().find(x => x.id === id),
    behind = pkgPeople(id).filter(x => x.p.behind && !x.p.paused);
  if (!it || !behind.length) return;
  PKG.nudge = { id, links: behind.map(x => x.c.link) };
  openSheet(
    `${sh('Message the ' + behind.length + ' behind')}<div class="sheet-b"><p class="small muted">To ${esc(behind.map(x => x.c.name.split(' ')[0]).join(', '))}. Each gets it in their own conversation with you.</p><label class="f">Your message<textarea class="inp" id="pkNu" rows="4" maxlength="600">Hi, a few steps of ${esc(it.title)} are waiting for you on Overview. No pressure to do them all at once: pick one today and go from there.</textarea></label></div><div class="sheet-f"><button class="btn ember" data-act="pkgNudgeGo" id="pkNuGo">Send to ${behind.length}</button></div>`,
  );
};
A.pkgNudgeGo = async () => {
  const t = ($('#pkNu').value || '').trim();
  if (!t) return toast('Write the message first.');
  const go = $('#pkNuGo');
  go.disabled = true;
  try {
    const api = await cgApi();
    for (const l of PKG.nudge.links) await api.send(l, t);
    closeSheet();
    toast('Sent to ' + pkgPlural(PKG.nudge.links.length, 'client') + '.', 'good');
  } catch (e) {
    go.disabled = false;
    toast(cgWhy(e));
  }
};
/* a message step on its day: the coach sends it, from their To do */
const pkgMsgKey = (link, pkg, step) => link.slice(0, 8) + pkg.slice(0, 8) + step;
A.pkgMsg = ({ c, pkg, step }) => {
  const cl = getClient(c),
    it = pkgList().find(x => x.id === pkg),
    s = it && pkgClean(it.body).steps.find(x => x.id === step);
  if (!cl || !s) return;
  PKG.msg = { c, pkg, step };
  openSheet(
    `${sh('Message for ' + cl.name.split(' ')[0])}<div class="sheet-b"><p class="small muted">${esc(it.title)}, ${pkgDayWord(s.d).toLowerCase()}. Change it as you like before it goes.</p><label class="f">Your message<textarea class="inp" id="pkMs" rows="5" maxlength="600">${esc(s.t)}</textarea></label></div><div class="sheet-f"><button class="btn ghost" style="width:auto" data-act="pkgMsgSkip">Skip it</button><button class="btn ember" data-act="pkgMsgGo" id="pkMsGo">Send</button></div>`,
  );
};
function pkgMsgMark() {
  const { c, pkg, step } = PKG.msg,
    cl = getClient(c);
  CO.pkgSent = { ...(CO.pkgSent || {}), [pkgMsgKey(cl.link, pkg, step)]: today() };
  // only the last 400 are remembered
  const ks = Object.keys(CO.pkgSent);
  if (ks.length > 400) for (const k of ks.slice(0, ks.length - 400)) delete CO.pkgSent[k];
  saveCO();
}
A.pkgMsgSkip = () => {
  pkgMsgMark();
  closeSheet();
  render();
};
A.pkgMsgGo = async () => {
  const t = ($('#pkMs').value || '').trim(),
    cl = getClient(PKG.msg.c);
  if (!t) return toast('Write the message first.');
  const go = $('#pkMsGo');
  go.disabled = true;
  try {
    await (await cgApi()).send(cl.link, t);
    pkgMsgMark();
    closeSheet();
    render();
    toast('Sent.', 'good');
  } catch (e) {
    go.disabled = false;
    toast(cgWhy(e));
  }
};

/* ---------- the coach: a client's packages, on their page ---------- */
function cvPackages(c) {
  if (!guided() || (c.kind !== 'live' && c.kind !== 'sample')) return '';
  if (c.kind === 'live' && (!coachingOn() || !c.link)) return '';
  if (c.kind === 'live' && LIB.items === null) libLoad();
  const runs = pkgRunsOf(c),
    sample = c.kind === 'sample';
  if (!runs.length && sample) return '';
  pkgPhotosSoon();
  return `<section class="card stack" id="cvPkgs"><div class="between"><h2>Phases</h2>${sample ? '<span class="pill">Sample</span>' : `<button class="link" data-act="pkgStartFor" data-c="${c.id}">Start one</button>`}</div>${
    runs.length
      ? runs
          .map(r => {
            const p = pkgProgress(r, today()),
              pc = p.of ? Math.round((p.done / p.of) * 100) : 0,
              refl = Object.keys((c.pkr || {})[r.id] || {}).length;
            return `<${sample ? 'div' : 'button'} class="pk-run" ${sample ? '' : `data-act="pkgClientMenu" data-id="${r.id}" data-c="${c.id}"`}><span class="pk-run-cv">${pkgCoverHtml(r.body, '', { cls: 'xs' })}</span><span class="grow" style="min-width:0"><span class="between small"><b class="ell">${esc(r.title)}</b><span class="tn muted">${esc(pkgWhere(r, p))}</span></span><span class="bar ${p.done === p.of && p.of ? 'good' : ''}" style="margin-top:6px;display:block"><i style="width:${pc}%"></i></span>${p.paused ? '<span class="pill" style="margin-top:6px">Paused</span>' : p.behind ? `<span class="pill gold" style="margin-top:6px">${p.late} past their day, not done</span>` : ''}${refl ? `<span class="pill" style="margin-top:6px">${pkgPlural(refl, 'reflection')} sent</span>` : ''}</span></${sample ? 'div' : 'button'}>`;
          })
          .join('')
      : `<p class="small muted">Coaching laid out by day. Start one and each step shows on their Today and in their calendar on its day.</p>`
  }${sample ? '<p class="tiny muted">A sample phase on a sample client, so you can see how one looks. Nothing here is real or sent.</p>' : '<p class="tiny muted">You see which steps they marked done, and reflections only when they choose to send them.</p>'}</section>`;
}
/* a client's package steps on a day, for their Calendar section */
function cvPkgDay(c, k) {
  const out = [];
  for (const r of pkgRunsOf(c))
    for (const x of pkgOn([r], k, today(), pkgTitles(r))) {
      if (x.kind === 'habit') continue; // habits are under Habits, not on every day
      out.push({
        kind: 'pkg',
        done: x.done ? 1 : 0,
        icon: PK_ICON[x.kind],
        label: x.kind === 'message' ? 'Your message: ' + x.title.slice(0, 40) : x.title,
        sub:
          r.title +
          (r.sample ? ' · Sample' : '') +
          ' · ' +
          (x.kind === 'message'
            ? 'You send it'
            : x.done
              ? 'Done'
              : x.wait
                ? 'Waits for the lesson before'
                : !x.open
                  ? 'Not open yet'
                  : x.late
                    ? 'Not done yet'
                    : 'Today'),
        act: r.sample ? '' : `data-act="pkgClientMenu" data-id="${r.id}" data-c="${c.id}"`,
      });
    }
  return out;
}
/* for the To do list: a client who has fallen behind on a package, and the coach's messages due */
function pkgQueue(c) {
  if (!coachingOn() || c.kind !== 'live' || !c.link || c.paused) return [];
  const out = [],
    sent = CO.pkgSent || {},
    tk = today();
  for (const r of pkgRunsFor(c)) {
    const p = pkgProgress(r, tk);
    if (p.behind && !p.paused)
      out.push({
        id: 'pkg:' + c.id + ':' + r.id + ':' + ckWeek(),
        pri: 32,
        c,
        tone: 'gold',
        what: p.late + ' steps behind on ' + r.title,
        why: pkgDayWord(p.day) + ' of ' + p.len + ', ' + p.done + ' of ' + p.of + ' done',
        go: 'Message',
        act: `data-act="chat" data-id="${c.id}"`,
      });
    if (p.paused) continue;
    for (const x of pkgSteps(r, tk)) {
      // a message is due from its day for a week; after that it is left
      if (x.step.k !== 'message' || x.date > tk || x.date < addDays(tk, -7)) continue;
      if (sent[pkgMsgKey(c.link, r.id, x.step.id)]) continue;
      out.push({
        id: 'pkm:' + c.id + ':' + r.id + ':' + x.step.id,
        pri: 30,
        c,
        tone: '',
        what: 'Your ' + pkgDayWord(x.step.d).toLowerCase() + ' message, ' + r.title,
        why: x.step.t.slice(0, 90),
        go: 'Send',
        act: `data-act="pkgMsg" data-c="${c.id}" data-pkg="${r.id}" data-step="${x.step.id}"`,
      });
    }
  }
  return out;
}

/* ---------- the client: their packages ---------- */
/* the packages their coach started for them, as runs, with their own ticks */
function pkgMine() {
  if (!coached()) return [];
  libMine(); // asks the server again when what is held is stale
  const done = P.pkgDone || {};
  return (CG.lib || [])
    .filter(it => isPkg(it) && isDay(it.start))
    .map(it => {
      const run = {
        id: it.id,
        title: it.title,
        body: it.body,
        start: it.start,
        paused: it.paused || null,
        mods: it.mods || null,
      };
      return { ...run, done: pkgDoneWith(run, done[it.id] || {}, P.calResp || {}) };
    });
}
/* the calendar items a client's packages put on their days (calMine in 08vl-calitems.js adds them) */
const pkgCalMine = () => pkgCalItems(pkgMine(), today());
/* what the client sees of a step: never the coach's messages, which the coach sends; never the calendar's
   items here, which are on the calendar and To do today already */
const pkgSeen = x => x.kind !== 'message' && !PKG_CAL.includes(x.kind);
/* the lessons of a package that have not reached their day: kept out of the library until then */
function pkgHidden() {
  const hide = new Set(),
    shown = new Set();
  for (const r of pkgMine())
    for (const x of pkgSteps(r, today()))
      if (x.step.iid && (x.step.k === 'lesson' || x.step.k === 'menu')) (x.open ? shown : hide).add(x.step.iid);
  for (const id of shown) hide.delete(id);
  return hide;
}
const pkgDoneWord = k => (k === 'form' ? 'Answered' : k === 'note' ? 'Read' : 'Done');
/* a step's line for the client, in their package */
const pkgStepT = (r, s) => (s.k === 'note' ? 'A note from your coach' : pkgStepTitle(s, r.body, pkgTitleOf));
/* the Coach space: each package as a card that opens it */
function pkgSpaceHtml(bare, q) {
  const runs = pkgMine().filter(r => !q || (r.title || '').toLowerCase().includes(q));
  if (!runs.length) return '';
  pkgPhotosSoon();
  return `${bare ? '' : '<div class="grp">Your phases</div>'}${runs
    .map(r => {
      const p = pkgProgress(r, today());
      return `<button class="pk-mine" data-act="pkgJourney" data-pkg="${r.id}">${pkgCoverHtml(r.body, r.title, { cls: 'sm' })}<span class="pk-mine-b"><span class="small">${esc(p.started ? (p.ended ? 'All its days are open' : pkgDayWord(p.day) + ' of ' + p.len) : 'Starts ' + inDate(r.start))}${p.paused ? ' · paused by your coach' : ''}</span><span class="bar ${p.done === p.of && p.of ? 'good' : ''}" style="display:block;margin-top:6px"><i style="width:${p.of ? Math.round((p.done / p.of) * 100) : 0}%"></i></span><small class="muted">${p.done} of ${p.of} done${p.late ? ' · ' + p.late + ' to catch up on' : ''}</small></span>${ic('chev-r')}</button>`;
    })
    .join('')}`;
}
A.pkgAll = ({ pkg }) => {
  PKG.open[pkg] = !PKG.open[pkg];
  coachSpaceRedraw();
};
/* a lesson step that is a video, from what the client was sent */
const pkgIsVid = (r, stepId) => {
  const st = pkgClean(r.body).steps.find(x => x.id === stepId),
    it = st && st.iid && (CG.lib || []).find(y => y.id === st.iid);
  return !!(it && it.kind === 'video');
};
/* Today: the package's day, its main step, and anything to catch up on */
function pkgTodayCard() {
  const runs = pkgMine().filter(r => pkgProgress(r, today()).started);
  if (!runs.length) return '';
  pkgPhotosSoon();
  const k = today();
  return runs
    .map(r => {
      const p = pkgProgress(r, k),
        items = pkgOn([r], k, k, pkgTitleOf).filter(pkgSeen),
        late = pkgSteps(r, k).filter(x => x.late && pkgSeen({ kind: x.step.k })),
        first = items.find(x => !x.done) || items[0],
        rest = items.filter(x => x !== first);
      if (!items.length && !late.length && !p.ended) {
        // a day with nothing new: the card still says where they are, small
        return `<button class="card pk-today sm" id="pkToday" data-act="pkgJourney" data-pkg="${r.id}">${pkgRing(p.done, p.of, 44)}<span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(r.title)}</b><small class="muted">${esc(pkgDayWord(p.day))} of ${p.len}. Nothing new today${p.next ? ', next ' + inDate(p.next.date) : ''}.</small></span>${ic('chev-r')}</button>`;
      }
      if (!items.length && !late.length) return '';
      return `<section class="card pk-today stack" id="pkToday"><button class="pk-today-h" data-act="pkgJourney" data-pkg="${r.id}">${pkgCoverHtml(r.body, '', { cls: 'xs' })}<span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(r.title)}</b><small class="muted">${esc(pkgDayWord(p.day))} of ${p.len}${pkgStageOf(r.body, p.day) ? ' · ' + esc(pkgStageOf(r.body, p.day)) : ''}</small></span>${pkgRing(p.done, p.of, 44)}</button>${
        first
          ? `<button class="pk-hero ${first.done ? 'done' : ''}" data-act="pkgStep" data-pkg="${r.id}" data-step="${first.step}"><span class="cal-ic">${ic(first.done ? 'check' : PK_ICON[first.kind])}</span><span class="grow" style="min-width:0"><small class="muted">${first.done ? pkgDoneWord(first.kind) : 'Today'} · ${PK_NAME[first.kind]}</small><b style="display:block">${esc(first.kind === 'note' ? 'A note from your coach' : first.title)}</b></span><span class="btn sm ${first.done ? 'ghost' : 'ember'}" style="width:auto">${first.done ? 'Open' : first.kind === 'form' ? 'Answer' : pkgIsVid(r, first.step) ? 'Watch' : 'Start'}</span></button>`
          : ''
      }${rest
        .map(
          x =>
            `<div class="row" style="gap:10px;align-items:center"><button class="tick sm" data-act="pkgDone" data-pkg="${x.pkg}" data-step="${x.step}" aria-pressed="${x.done}" aria-label="${pkgDoneWord(x.kind)}">${ic('check')}</button><button class="grow ag-t" data-act="pkgStep" data-pkg="${x.pkg}" data-step="${x.step}" style="text-align:left;min-width:0"><b class="ell" style="display:block">${esc(x.kind === 'note' ? 'A note from your coach' : x.title)}</b><small class="muted">${PK_NAME[x.kind]}</small></button></div>`,
        )
        .join(
          '',
        )}${late.length ? `<button class="pk-catch" data-act="pkgCatch" data-pkg="${r.id}">${ic('undo')}<span class="grow">Catch up on ${pkgPlural(late.length, 'earlier step')}</span>${ic('chev-r')}</button>` : ''}</section>`;
    })
    .join('');
}
/* the steps past their day and not done, in one list */
A.pkgCatch = ({ pkg }) => {
  const r = pkgMine().find(x => x.id === pkg);
  if (!r) return;
  const late = pkgSteps(r, today()).filter(x => x.late && pkgSeen({ kind: x.step.k }));
  openSheet(
    `${sh('Catch up')}<div class="sheet-b"><p class="small muted">${esc(r.title)}. No rush and no marks against you: take them one at a time.</p><section class="card" style="padding:4px 14px">${late.map(x => pkgRowHtml(r, x)).join('') || '<p class="small muted" style="padding:10px 0">All caught up.</p>'}</section></div>`,
    true,
  );
  sheets[sheets.length - 1]._onClose = pkgRedraw;
};
/* one step as a row: tick, words, and Open */
function pkgRowHtml(r, x) {
  const s = x.step,
    tk = today();
  return `<div class="entry pk-step ${x.open ? '' : 'wait'}" style="cursor:default;grid-template-columns:auto 1fr auto;align-items:center;column-gap:10px"><button class="tick sm" data-act="pkgDone" data-pkg="${r.id}" data-step="${s.id}" aria-pressed="${x.done}" aria-label="${pkgDoneWord(s.k)}" ${x.open && !PKG_CAL.includes(s.k) ? '' : 'disabled'}>${ic(x.open || x.done ? 'check' : 'lock')}</button><span style="min-width:0"><b style="display:block">${esc(pkgStepT(r, s))}</b><small class="muted">${x.wait ? 'Opens once the lesson before is done' : x.date === tk ? 'Today' : x.open || x.done ? inDate(x.date).replace(/^./, m => m.toUpperCase()) : 'Opens ' + inDate(x.date)} · ${PK_NAME[s.k]}</small></span>${x.open ? `<button class="btn sm ghost" data-act="pkgStep" data-pkg="${r.id}" data-step="${s.id}">Open</button>` : '<span></span>'}</div>`;
}
/* the client's own page for a package: where they are, today, and the weeks laid out */
A.pkgJourney = ({ pkg }) => {
  PKG.jr = pkg;
  openSheet(`<div id="pkJr"></div>`, true);
  sheets[sheets.length - 1]._onClose = () => {
    PKG.jr = '';
    pkgRedraw();
  };
  pkgJourneyDraw();
};
function pkgJourneyDraw() {
  const box = $('#pkJr'),
    r = pkgMine().find(x => x.id === PKG.jr);
  if (!box) return;
  if (!r) {
    box.innerHTML = `${sh('Your phase')}<div class="sheet-b"><p class="empty">Your coach has taken this phase back.</p></div>`;
    return;
  }
  const b = pkgClean(r.body),
    tk = today(),
    p = pkgProgress(r, tk),
    all = pkgSteps(r, tk).filter(x => pkgSeen({ kind: x.step.k }) || PKG_CAL.includes(x.step.k)),
    weeks = [...new Set(all.map(x => Math.floor(x.step.d / 7)))].sort((a, b2) => a - b2),
    welcome = b.welcome && (CG.lib || []).find(x => x.id === b.welcome),
    stepsDone = pkgSteps(r, tk);
  const row = x => {
    if (!PKG_CAL.includes(x.step.k)) return pkgRowHtml(r, x);
    // a calendar item: it is on their calendar and To do today, and ticks itself off
    const s = x.step;
    return `<div class="entry pk-step ${x.open ? '' : 'wait'}" style="cursor:default;grid-template-columns:auto 1fr auto;align-items:center;column-gap:10px"><span class="tick sm" aria-pressed="${x.done}" aria-hidden="true">${ic(x.done ? 'check' : PK_ICON[s.k])}</span><span style="min-width:0"><b style="display:block">${esc(pkgStepTitle(s, b, pkgTitleOf))}</b><small class="muted">${x.date === tk ? 'Today' : x.open || x.done ? inDate(x.date).replace(/^./, m => m.toUpperCase()) : inDate(x.date).replace(/^./, m => m.toUpperCase())} · ${PK_NAME[s.k]}${x.done ? ' · done' : ''}</small></span>${x.open && !x.done ? `<button class="btn sm ghost" data-act="calGo" data-id="${pkgCalId(r.id, s.id)}">Open</button>` : '<span></span>'}</div>`;
  };
  const finished = p.ended && p.of && p.done === p.of;
  box.innerHTML = `${sh(r.title)}<div class="sheet-b stack">
    ${pkgCoverHtml(b, '', { cls: 'hero', inner: `<span class="pk-jr-h">${pkgRing(p.done, p.of, 64)}<span><b style="display:block">${esc(p.started ? (p.ended ? 'Every day is open' : pkgDayWord(p.day) + ' of ' + p.len) : 'Starts ' + inDate(r.start))}</b><small>${p.done} of ${p.of} done${pkgStageOf(b, Math.max(0, p.day)) ? ' · ' + esc(pkgStageOf(b, Math.max(0, p.day))) : ''}</small></span></span>` })}
    ${b.about ? `<p>${esc(b.about)}</p>` : ''}
    ${p.paused ? `<p class="small muted">Your coach has paused this for now. Nothing new arrives until they resume it.</p>` : ''}
    ${welcome ? `<button class="act" data-act="pkgWelcomeV" data-pkg="${r.id}">${ic('play')}<span>A welcome from ${esc(CG.coach.coach_name)}<small>${esc(welcome.title)}</small></span></button>` : ''}
    ${finished ? pkgFinishHtml(r, stepsDone) : ''}
    ${weeks
      .map(w => {
        const st = pkgStageOf(b, w * 7),
          prevSt = w ? pkgStageOf(b, w * 7 - 1) : '',
          xs = all.filter(x => Math.floor(x.step.d / 7) === w),
          counted = xs.filter(x => x.step.k !== 'habit'), // a habit is ticked day by day, not once
          dn = counted.filter(x => x.done).length;
        return `${st && st !== prevSt ? `<div class="pk-jr-st">${esc(st)}</div>` : ''}<div class="grp between"><span>Week ${w + 1}</span><span class="tn">${dn} of ${counted.length}</span></div><section class="card" style="padding:4px 14px">${xs.map(row).join('')}</section>`;
      })
      .join('')}
    <p class="tiny muted">${esc(CG.coach.coach_name)} sees which steps you mark done, and a reflection only when you choose to send it.</p></div>`;
  pkgPhotosSoon();
}
/* the end of a package: what they did */
function pkgFinishHtml(r, xs) {
  const n = k => xs.filter(x => x.done && x.step.k === k).length,
    nx = pkgClean(r.body).next && pkgMine().find(x => x.id === pkgClean(r.body).next);
  const parts = [
    n('lesson') ? pkgPlural(n('lesson'), 'lesson') : '',
    n('workout') ? pkgPlural(n('workout'), 'workout') : '',
    n('form') ? pkgPlural(n('form'), 'form') + ' answered' : '',
    n('stat') + n('photo')
      ? pkgPlural(n('stat') + n('photo'), 'check of your progress', 'checks of your progress')
      : '',
  ].filter(Boolean);
  return `<section class="card stack pk-fin"><h2>You finished it</h2><p class="small">${parts.length ? 'Done: ' + esc(parts.join(', ')) + '.' : 'Every step is done.'} ${esc(CG.coach.coach_name)} can see it.</p>${nx ? `<button class="btn sm ember" style="align-self:flex-start;width:auto" data-act="pkgJourney" data-pkg="${nx.id}">Next: ${esc(nx.title)}</button>` : ''}</section>`;
}
A.pkgWelcomeV = ({ pkg }) => {
  const r = pkgMine().find(x => x.id === pkg),
    it = r && (CG.lib || []).find(x => x.id === pkgClean(r.body).welcome);
  if (it) vidOpen(it);
};
/* the steps on a day, for the client's own calendar (planFor) */
function pkgPlanFor(k) {
  const runs = pkgMine();
  if (!runs.length) return [];
  return pkgOn(runs, k, today(), pkgTitleOf)
    .filter(x => x.kind !== 'habit' && pkgSeen(x))
    .map(x => ({
      type: 'pkg',
      done: x.done ? 1 : 0,
      t: x.kind === 'note' ? 'A note from your coach' : x.title,
      sub:
        PK_NAME[x.kind] +
        ' · ' +
        x.pkgName +
        (x.open ? '' : x.wait ? ', once the lesson before is done' : ', opens on the day'),
      pkg: x.pkg,
      step: x.step,
      open: x.open,
    }));
}
/* a package's habits are drawn with every other habit: allHabits() in 08wh-habits.js asks pkgHabits for them */

/* opening a step: the lesson itself, a note, a meal plan, or a form */
A.pkgStep = ({ pkg, step }) => {
  const r = pkgMine().find(x => x.id === pkg),
    x = r && pkgSteps(r, today()).find(y => y.step.id === step);
  if (!x) return toast('That is no longer in your phase.');
  if (x.wait) return toast('This opens once the lesson before it is done.');
  if (!x.open) return toast('This opens ' + inDate(x.date) + '.');
  const s = x.step;
  libMark(pkg); // the phase was opened
  if (PKG_CAL.includes(s.k)) return A.calGo({ id: pkgCalId(pkg, s.id) });
  if (s.k === 'habit') return toast('It is in your habits on Overview, to tick each day.');
  if (s.k === 'form') return pkgFormOpen(r, x);
  if (s.k === 'note')
    return pkgSheet(
      r,
      x,
      `<p style="white-space:pre-wrap">${esc(s.t)}</p><p class="tiny muted">From ${esc(CG.coach.coach_name)}, ${esc(r.title)}.</p>`,
      'A note from your coach',
    );
  const it = s.iid ? (CG.lib || []).find(y => y.id === s.iid) : null;
  if (s.iid && !it) return toast('Your coach has taken that back.');
  if (it) libMark(it.id);
  if (s.k === 'menu') {
    A.libOpen({ id: it.id });
    return pkgSheetFoot(pkg, step, x.done);
  }
  if (it && it.kind === 'file') {
    A.foodOpen({ id: it.id });
    return pkgSheetFoot(pkg, step, x.done);
  }
  pkgLessonSheet(r, x, it);
};
/* a lesson: the video or the coach's item, then the notes, the one thing to remember, and the question */
function pkgLessonSheet(r, x, it) {
  const s = x.step,
    refl = ((P.pkgRefl || {})[r.id] || {})[s.id] || {},
    vid = it && it.kind === 'video';
  const extra = `${s.nt ? `<div class="pk-notes"><p style="white-space:pre-wrap">${esc(s.nt)}</p></div>` : ''}${s.key ? `<div class="pk-key"><span class="tiny muted">The one thing to remember</span><b>${esc(s.key)}</b></div>` : ''}${
    s.q
      ? `<div class="card stack pk-q"><span class="tiny muted">To reflect on</span><b>${esc(s.q)}</b><textarea class="inp" id="pkRf" rows="3" maxlength="600" placeholder="Your answer, in a few words">${esc(refl.t || '')}</textarea><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" style="width:auto" data-act="pkgRefl" data-pkg="${r.id}" data-step="${s.id}">Keep it to myself</button><button class="btn sm" style="width:auto" data-act="pkgRefl" data-pkg="${r.id}" data-step="${s.id}" data-send="1">${refl.sent ? 'Send the change to ' : 'Send to '}${esc(CG.coach.coach_name)}</button></div><small class="muted">${refl.sent ? 'Sent on ' + esc(inDate(refl.d)) + '. ' : refl.t ? 'Kept on this phone. ' : ''}Your coach sees it only if you send it.</small></div>`
      : ''
  }`;
  const title = pkgStepTitle(s, r.body, pkgTitleOf);
  if (vid) {
    vidOpen(it, { pkg: r.id, step: s.id }, extra);
    return;
  }
  pkgSheet(
    r,
    x,
    `${it ? libItemBody(it, (P.libTicks || {})[it.id] || {}, true) : ''}${extra}<p class="tiny muted">From ${esc(CG.coach.coach_name)}, ${esc(r.title)}. General guidance, not medical advice.</p>`,
    title,
  );
}
/* an answer to a lesson's question: kept on the phone, and sent only when they say so */
A.pkgRefl = ({ pkg, step, send }) => {
  const t = ($('#pkRf').value || '').trim().slice(0, 600);
  if (!t) return toast('Write your answer first.');
  const all = { ...(P.pkgRefl || {}) },
    one = { ...(all[pkg] || {}) },
    was = one[step] || {};
  one[step] = { t, d: today(), sent: send ? 1 : was.sent && was.t === t ? 1 : 0 };
  all[pkg] = one;
  for (const k of Object.keys(all)) if (!(CG.lib || []).some(x => x.id === k)) delete all[k];
  P.pkgRefl = all;
  saveProfile();
  if (send) {
    lastPub = 0;
    cgPublish();
  }
  toast(send ? 'Sent to ' + CG.coach.coach_name + '.' : 'Kept on this phone. Only you see it.', 'good');
  const r = pkgMine().find(x => x.id === pkg),
    x = r && pkgSteps(r, today()).find(y => y.step.id === step);
  if (x && !x.done) {
    pkgMark(pkg, step, true);
    if ($('#pkFoot')) $('#pkFoot').innerHTML = pkgFootBtn(pkg, step, true);
  }
};
function pkgSheet(r, x, html, title) {
  openSheet(
    `${sh(title)}<div class="sheet-b" id="libOpenB">${html}</div><div class="sheet-f" id="pkFoot">${pkgFootBtn(r.id, x.step.id, x.done)}</div>`,
    true,
  );
  sheets[sheets.length - 1]._onClose = pkgRedraw;
}
const pkgFootBtn = (pkg, step, done) =>
  `<button class="btn ${done ? 'ghost' : 'ember'}" data-act="pkgDone" data-pkg="${pkg}" data-step="${step}" data-close="1">${done ? 'Done. Undo' : ic('check') + ' Mark it done'}</button>`;
/* a file opens in its own sheet; the done button is added to it once it is there */
function pkgSheetFoot(pkg, step, done) {
  const box = topSheet();
  if (!box) return;
  const f = document.createElement('div');
  f.className = 'sheet-f';
  f.id = 'pkFoot';
  f.innerHTML = pkgFootBtn(pkg, step, done);
  box.appendChild(f);
  sheets[sheets.length - 1]._onClose = pkgRedraw;
}
function pkgRedraw() {
  coachSpaceRedraw();
  if ($('#pkJr')) pkgJourneyDraw();
  else if (!isCoach() && !sheets.length) render();
}
/* marking a step done, or not: kept with their profile, and only the step's id goes to the coach */
function pkgMark(pkg, step, on) {
  const all = { ...(P.pkgDone || {}) },
    d = { ...(all[pkg] || {}) },
    r = pkgMine().find(x => x.id === pkg);
  if (on) d[step] = today();
  else delete d[step];
  all[pkg] = d;
  // only the packages still sent are remembered
  for (const k of Object.keys(all)) if (!(CG.lib || []).some(x => x.id === k)) delete all[k];
  P.pkgDone = all;
  saveProfile();
  if (r) {
    const s = pkgClean(r.body).steps.find(x => x.id === step);
    if (s && s.k === 'lesson' && s.iid) libMark(s.iid, !!on);
    const p = pkgProgress({ ...r, done: pkgDoneWith(r, d, P.calResp || {}) }, today()),
      it = (CG.lib || []).find(x => x.id === pkg);
    if (it && (p.of > 0 && p.done === p.of) !== !!it.done) libMark(pkg, p.of > 0 && p.done === p.of);
  }
  lastPub = 0;
  cgPublish(); // the coach sees which steps are done, and nothing else
}
A.pkgDone = ({ pkg, step, close }) => {
  const r = pkgMine().find(x => x.id === pkg),
    x = r && pkgSteps(r, today()).find(y => y.step.id === step);
  if (!x || !x.open) return;
  if (PKG_CAL.includes(x.step.k)) return A.calGo({ id: pkgCalId(pkg, step) });
  if (x.step.k === 'form' && !x.done) return pkgFormOpen(r, x);
  pkgMark(pkg, step, !x.done);
  if (close) closeSheet();
  else if ($('#pkFoot')) $('#pkFoot').innerHTML = pkgFootBtn(pkg, step, !x.done);
  pkgRedraw();
  if (!x.done) {
    const p = pkgProgress({ ...r, done: pkgDoneWith(r, (P.pkgDone || {})[pkg] || {}, P.calResp || {}) }, today());
    toast(
      p.of && p.done === p.of ? 'All of ' + r.title + ' done. Your coach can see it.' : pkgDoneWord(x.step.k) + '.',
      'good',
    );
  }
};

/* a form on its day: the same sheet as any form from the coach, answered as a form of the package */
function pkgFormOpen(r, x) {
  const s = x.step,
    form = { title: s.t || 'Form', qs: s.qs || [] };
  if (!form.qs.length) return toast('That form has no questions. Ask your coach about it.');
  FILL = { kind: 'pkg', form, note: '', week: x.date, pkg: r.id, step: s.id };
  openSheet(
    `${sh(form.title + ' for ' + CG.coach.coach_name)}<div class="sheet-b">${formFields(form.qs, 'ckA')}<p class="tiny muted">Part of ${esc(r.title)}. Your answers go to your coach and to nobody else.</p></div>
    <div class="sheet-f"><button class="btn ember" data-act="cgCheckinSend" id="ckGo">Send to ${esc(CG.coach.coach_name)}</button></div>`,
    true,
  );
  const kept = guided() && fmDraftGet(FILL); // answers given before it was closed or reloaded
  if (kept) fmFill(form.qs, 'ckA', kept.v);
}

/* ---------- videos: uploaded by the coach, played in the app ---------- */
// VID_TYPES (MP4, MOV, WebM) is the one in 08vk-training.js, where a coach's exercise videos are uploaded
const PKG_VID_MAX = 200 * 1024 * 1024; // a lesson can be longer than an exercise demonstration, which is held to 50 MB
const vidMins = secs => (secs ? Math.max(1, Math.round(secs / 60)) + ' min' : '');
/* how long a video runs, read from the file on the device */
function vidLength(file) {
  return new Promise(res => {
    const v = document.createElement('video'),
      url = URL.createObjectURL(file),
      done = n => {
        URL.revokeObjectURL(url);
        res(n);
      };
    v.preload = 'metadata';
    v.onloadedmetadata = () => done(isFinite(v.duration) ? Math.round(v.duration) : 0);
    v.onerror = () => done(0);
    setTimeout(() => done(0), 8000);
    v.src = url;
  });
}
A.vidUpload = async ({ pk } = {}) => {
  if (!libOn()) return toast('Sign in and invite a client first: videos are kept with your account.');
  const file = await pickFile(Object.keys(VID_TYPES).join(','));
  if (!file) return;
  if (!VID_TYPES[file.type]) return toast('That kind of video cannot be uploaded. Use MP4, MOV or WebM.');
  if (file.size > PKG_VID_MAX)
    return toast('That video is over 200 MB. Export it at 720p, or share it as a link in Guides and files.');
  if (pk) closeSheet(); // the list of lessons; the phase editor stays open beneath
  PKG.vid = { file, secs: await vidLength(file), pk: !!pk };
  openSheet(
    `${sh('Upload a video')}<div class="sheet-b"><div class="row" style="gap:12px;align-items:center"><span class="av sm">${ic('play')}</span><div style="min-width:0"><b class="ell" style="display:block">${esc(file.name)}</b><span class="small muted">${ktSize(file.size)}${PKG.vid.secs ? ' · ' + vidMins(PKG.vid.secs) : ''}</span></div></div>
    <label class="f">Title<input class="inp" id="viT" maxlength="80" autocomplete="off" value="${esc(
      file.name
        .replace(/\.[a-z0-9]+$/i, '')
        .replace(/[_-]+/g, ' ')
        .slice(0, 80),
    )}"></label>
    <label class="f">A line about it, optional<input class="inp" id="viN" maxlength="200" placeholder="Six minutes. Watch it before your first session."></label>
    <label class="f">Folder, optional<input class="inp" id="viF" maxlength="40" placeholder="Mindset"></label>
    <p class="tiny muted">${pk ? 'It goes into this phase and your guides and files. Clients on the phase get it on its day.' : 'It goes into your guides and files, sent to nobody yet. Put it in a phase, or send it from Guides and files.'} Only you and the clients it is sent to can play it, through a link that lasts a few hours. Upload only what you have the right to share.</p></div>
    <div class="sheet-f"><button class="btn" data-act="vidSave" id="viGo">Upload</button></div>`,
    true,
  );
};
A.vidSave = async () => {
  const v = PKG.vid,
    title = ($('#viT').value || '').trim().slice(0, 80);
  if (!v) return;
  if (!title) return toast('Give it a title.');
  const go = $('#viGo');
  go.disabled = true;
  go.textContent = 'Uploading…';
  let path = '';
  try {
    const api = await cgApi();
    path = await api.fileUp(v.file, VID_TYPES[v.file.type], v.file.type, 'coach-videos');
    const [it] = await api.itemsAdd([
      {
        kind: 'video',
        title,
        body: {
          path,
          name: v.file.name.slice(0, 120),
          size: v.file.size,
          type: v.file.type,
          secs: v.secs || 0,
          note: ($('#viN').value || '').trim().slice(0, 200),
        },
        folder: ($('#viF').value || '').trim().slice(0, 40),
        pos: (LIB.items || []).reduce((m, x) => Math.max(m, x.pos), 0) + 1,
        to_all: false,
        pinned: false,
      },
    ]);
    await libRefresh();
    PKG.vid = null;
    closeSheet();
    if (v.pk && PKG.ed && $('#pkB')) {
      PKG.ed.steps.push({ id: stepId(), d: pkgNextLessonDay(), k: 'lesson', iid: it.id });
      pkgDraw();
    } else render();
    toast('Uploaded.', 'good');
  } catch (e) {
    if (path) (await cgApi()).filesDel([path], 'coach-videos').catch(() => {}); // no video is left without its entry
    go.disabled = false;
    go.textContent = 'Upload';
    const m = (e && e.message) || '';
    toast(
      /exceed|too large|size|413/i.test(m)
        ? 'That video is larger than your storage allows. Export it at 720p and try again.'
        : /policy|security/i.test(m)
          ? 'You have reached the number of videos one coach can keep (100). Delete one you no longer use.'
          : cgWhy(e),
    );
  }
};
/* the coach: a video in the vault, to change its words or delete it with its file */
function vidEditor(it) {
  PKG.vEd = it;
  const b = it.body || {};
  openSheet(
    `${sh('The video')}<div class="sheet-b"><label class="f">Title<input class="inp" id="viT" maxlength="80" value="${esc(it.title)}"></label>
    <label class="f">A line about it, optional<input class="inp" id="viN" maxlength="200" value="${esc(b.note || '')}"></label>
    <label class="f">Folder, optional<input class="inp" id="viF" maxlength="40" value="${esc(it.folder || '')}"></label>
    <button class="btn sm ghost" data-act="vidPlay" data-id="${it.id}" style="align-self:flex-start">${ic('play')} Play it</button>
    <p class="tiny muted">${esc(b.name || '')}${b.size ? ' · ' + ktSize(b.size) : ''}${b.secs ? ' · ' + vidMins(b.secs) : ''}. In ${pkgList().filter(p => pkgClean(p.body).steps.some(s => s.iid === it.id)).length} phase(s). To send it on its own, open Guides and files.</p></div>
    <div class="sheet-f row" style="gap:8px"><button class="btn ghost" style="width:auto" data-act="vidDel" id="viDel">Delete</button><button class="btn" data-act="vidKeep">Save</button></div>`,
    true,
  );
}
A.vidKeep = async () => {
  const it = PKG.vEd,
    title = ($('#viT').value || '').trim().slice(0, 80);
  if (!title) return toast('Give it a title.');
  try {
    await (
      await cgApi()
    ).itemSet(it.id, {
      title,
      folder: ($('#viF').value || '').trim().slice(0, 40),
      body: { ...it.body, note: ($('#viN').value || '').trim().slice(0, 200) },
    });
    await libRefresh();
    closeSheet();
    render();
    toast('Saved.', 'good');
  } catch (e) {
    toast(cgWhy(e));
  }
};
A.vidDel = async () => {
  const it = PKG.vEd;
  if (!$('#viDel').dataset.sure) {
    $('#viDel').dataset.sure = '1';
    return toast('This removes the video for your clients too, and from any phase.', '', {
      label: 'Delete it',
      act: 'vidDel',
    });
  }
  try {
    const api = await cgApi();
    await api.itemsDel([it.id]);
    await api.filesDel([(it.body || {}).path], 'coach-videos').catch(() => {});
    await libRefresh();
    closeSheet();
    render();
    toast('Deleted.');
  } catch (e) {
    toast(cgWhy(e));
  }
};
A.vidPlay = ({ id }) => {
  const it = (LIB.items || []).find(x => x.id === id);
  if (it) vidOpen(it);
};
/* playing a video: a link made for this viewing, which lasts a few hours */
async function vidOpen(it, from, extra = '') {
  const coach = isCoach(),
    b = it.body || {};
  openSheet(
    `${sh(it.title)}<div class="sheet-b" id="viBody"><div class="busy"><div class="spinner"></div>Getting it ready</div></div>${from ? `<div class="sheet-f" id="pkFoot">${pkgFootBtn(from.pkg, from.step, !!((P.pkgDone || {})[from.pkg] || {})[from.step])}</div>` : ''}`,
    true,
  );
  if (!coach) sheets[sheets.length - 1]._onClose = pkgRedraw;
  let url = '';
  try {
    url = (await (await cgApi()).fileUrls([b.path], 'coach-videos'))[b.path] || '';
  } catch (e) {}
  const box = $('#viBody');
  if (!box) return;
  box.innerHTML = url
    ? `<video class="vid" controls playsinline preload="metadata" src="${esc(url)}"></video>${b.note ? `<p class="small">${esc(b.note)}</p>` : ''}<p class="tiny muted">${b.secs ? vidMins(b.secs) + '. ' : ''}${coach ? 'As your clients see it.' : 'From ' + esc(CG.coach.coach_name) + '. General guidance, not medical advice.'}</p>${extra}`
    : `<p class="empty">That video could not be played. ${coach ? 'Check your connection and try again.' : 'It may have been taken back. Ask ' + esc(CG.coach.coach_name) + '.'}</p>`;
  const v = /** @type {HTMLVideoElement} */ (box.querySelector('video'));
  if (v && !coach && !from) v.addEventListener('ended', () => libMark(it.id, true), { once: true }); // watched to the end: finished
}
