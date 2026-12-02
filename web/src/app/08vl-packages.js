/* ================= packages: a phase of coaching, laid out by day, started for a client from a date =================
   Owner's request, December 2026 (the founders' call: Cillian's mindset lessons bundled with habits and forms
   into a phase such as "Ignite phase", dropped into a client's calendar every second day).

   A package is a library item (coach_items, kind 'package'). Its body holds the steps; packages.js works out
   which falls on which day from a client's start date, for the client's app and for the coach alike. A coach
   starts a package for chosen clients from a day (coach_package_start), pauses it, moves it, or stops it.

   The rules that hold:
   - A step opens on its day, never before. One past and not done stays open to catch up, with no red marks.
   - What comes back to the coach is which steps a client marked done (in the shared copy, as step ids), and
     opened and finished on the library rows, as for anything else in the library. Nothing else.
   - The lessons a package uses are sent to the clients on it, so their files can be opened by them and by
     nobody else. A lesson is hidden from a client's library until its day comes.
   - A form in a package is answered as a form of its own kind ('pkg'), so it never replaces a check-in.
   - Nothing here is written to a client's diary, and nothing here goes to Ember AI.
   - Videos a coach uploads live in the private coach-videos bucket, opened by links that last six hours. */
const PKG = { ed: null, startFor: null, open: {} };
const isPkg = it => it.kind === 'package';
const pkgList = () => (LIB.items || []).filter(isPkg);
/* what can be a lesson: anything in the vault, and a file or a video */
const pkgCanLesson = it => !isPkg(it) && !isFood(it);
const PK_ICON = { lesson: 'book', habit: 'check', form: 'edit', note: 'chat' };
const PK_NAME = { lesson: 'Lesson', habit: 'Habit', form: 'Form', note: 'Note' };
const pkgEveryWords = n =>
  n === 1 ? 'every day' : n === 7 ? 'once a week' : 'every ' + (n === 2 ? 'second' : 'third') + ' day';
const PK_EVERY_SHORT = { 1: 'Daily', 2: 'Every 2nd day', 3: 'Every 3rd day', 7: 'Weekly' };
const pkgDayWord = d => 'Day ' + (d + 1);

/* ---------- the coach: who is on a package, as runs the schedule understands ---------- */
const pkgSendStart = s => s.start_on || (s.sent_at || '').slice(0, 10);
/* a client's runs of the coach's packages, with what their shared copy says they did */
function pkgRunsFor(c) {
  if (!c || c.kind !== 'live' || !c.link || !LIB.items) return [];
  const doneIds = c.pkg || {};
  return pkgList()
    .map(it => {
      const s = LIB.sends.find(x => x.item_id === it.id && x.link_id === c.link && x.direct);
      if (!s) return null;
      return {
        id: it.id,
        title: it.title,
        body: it.body,
        start: pkgSendStart(s),
        paused: s.paused_on || null,
        done: Object.fromEntries((doneIds[it.id] || []).map(k => [k, '1'])),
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
  const seed = parseInt(hashStr(c.id || 'x'), 36);
  return {
    id: 'sample',
    title: 'Ignite phase',
    sample: true,
    body: { about: 'A sample package', every: 2, steps },
    start: addDays(today(), -(7 + (seed % 4))),
    paused: null,
    done: seed % 2 ? { s0: '1', s1: '1', h0: '1' } : { s0: '1', s1: '1', s2: '1', n0: '1' },
    titles: Object.fromEntries(PK_SAMPLE_LESSONS.map((t, i) => ['sample' + i, 'Sample lesson: ' + t])),
  };
}
const pkgRunsOf = c => (c && c.kind === 'sample' && guided() ? [pkgSampleRun(c)] : coachingOn() ? pkgRunsFor(c) : []);
const pkgTitles = run => iid => (run.titles && run.titles[iid]) || pkgTitleOf(iid);

/* ---------- the coach: the Packages page ---------- */
function pkgPage() {
  if (!libOn())
    return `${libHead('Packages', '', '')}<p class="empty">Packages work between real accounts: sign in, and invite a client.</p>`;
  if (LIB.items === null) {
    libLoad();
    return `${libHead('Packages', '', '')}<div class="busy"><div class="spinner"></div>Opening your packages</div>`;
  }
  const list = pkgList(),
    cs = libClients();
  const card = it => {
    const b = pkgClean(it.body),
      on = cs.filter(c => LIB.sends.some(s => s.item_id === it.id && s.link_id === c.link && s.direct)),
      behind = on.filter(c => {
        const r = pkgRunsFor(c).find(x => x.id === it.id);
        return r && pkgProgress(r, today()).behind;
      }).length,
      len = pkgLength(b);
    return `<button class="lib-i" data-act="pkgEdit" data-id="${it.id}"><span class="av sm">${ic('cal')}</span><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(it.title)}</b><span class="small muted ell" style="display:block">${b.steps.length} step${b.steps.length === 1 ? '' : 's'} over ${len} day${len === 1 ? '' : 's'} · lessons ${pkgEveryWords(b.every)}</span></span><span class="lib-m"><span class="pill ${on.length ? '' : 'bad'}">${on.length ? on.length + ' on it' : 'Nobody on it'}</span>${behind ? `<span class="pill gold">${behind} behind</span>` : ''}</span></button>`;
  };
  const courses = [...new Set((LIB.items || []).filter(it => COURSE_RE.test(it.folder || '')).map(it => it.folder))];
  return `${libHead(
    'Packages',
    list.length
      ? list.length + ' package' + (list.length === 1 ? '' : 's') + ': lessons, habits and forms laid out by day'
      : 'Lessons, habits and forms laid out by day, started for a client from a date',
    `<button class="btn sm ghost" data-act="vidUpload">${ic('upload')} Upload a video</button><button class="btn sm ember" data-act="pkgNew">${ic('plus')} New package</button>`,
  )}
    <div id="pkgList">${
      list.length
        ? `<section class="card lib-l">${list.map(card).join('')}</section>`
        : `<section class="card stack"><h2>Build a phase once, give it to anyone</h2><p class="small muted">Put lessons, habits, forms and short notes on the days you want them, such as a lesson every second day for four weeks. Start it for a client from a date of your choosing: each step shows on their Today and in their calendar on its day, and you see who is keeping up.</p><button class="btn sm ember" data-act="pkgNew" style="align-self:flex-start">${ic('plus')} New package</button></section>`
    }</div>
    ${
      courses.length
        ? `<div class="grp">Courses in your vault</div><section class="card stack">${courses.map(f => `<div class="between small"><span>${esc(courseName(f))}</span><button class="link" data-act="pkgFromCourse" data-f="${esc(f)}">Turn into a package</button></div>`).join('')}<p class="tiny muted">A package keeps the lessons' order and pace, and adds a start date, the calendar and Today. The course keeps working as it is until you remove it.</p></section>`
        : ''
    }
    <p class="tiny muted">A client sees a step on its day, not before. You see which steps they marked done, and nothing else about what they did.</p>`;
}

/* ---------- the coach: building a package ---------- */
A.pkgNew = () => {
  if (!libOn()) return toast('Sign in and invite a client first: packages are kept with your account.');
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
  PKG.ed = { id: it.id, title: it.title, ...pkgClean(it.body) };
  // a form step keeps the questions it was saved with; the coach's own form, when it is there, is used again
  PKG.ed.steps = PKG.ed.steps.map(s => ({ ...s }));
  formsLoad().catch(() => {});
  const box = openSheet(
    `${sh(it.id ? 'Change the package' : 'New package')}<div class="sheet-b" id="pkB"></div>
    <div class="sheet-f row" style="gap:8px">${it.id ? `<button class="btn ghost" style="width:auto" data-act="pkgDel">Delete</button>` : ''}<button class="btn" data-act="pkgSave" id="pkGo">${it.id ? 'Save' : 'Save the package'}</button></div>`,
    true,
  );
  box.parentElement.classList.add('lib-dlg');
  pkgDraw();
}
/* keep what was typed before the editor is drawn again */
function pkgKeep() {
  const ed = PKG.ed;
  if (!ed || !$('#pkT')) return;
  ed.title = ($('#pkT').value || '').trim().slice(0, 80);
  ed.about = ($('#pkA').value || '').trim().slice(0, 300);
}
function pkgDraw() {
  const ed = PKG.ed,
    b = $('#pkB');
  if (!ed || !b) return;
  const at = b.scrollTop,
    steps = ed.steps.slice().sort((x, y) => x.d - y.d),
    len = Math.max(pkgLength({ steps, every: ed.every }), 7),
    weeks = Math.ceil(len / 7),
    title = s =>
      s.k === 'lesson' ? pkgTitleOf(s.iid) || 'A lesson no longer in your library' : s.k === 'form' ? s.t : s.t,
    sub = s =>
      s.k === 'habit'
        ? 'Habit for ' + s.len + ' day' + (s.len === 1 ? '' : 's') + (s.why ? ' · ' + s.why : '')
        : s.k === 'form'
          ? 'Form · ' + ((s.qs || []).length || 'its') + ' questions'
          : s.k === 'note'
            ? 'A note from you'
            : (() => {
                const li = (LIB.items || []).find(x => x.id === s.iid);
                return li ? libSub(li) : 'Removed';
              })(),
    cells = Array.from({ length: weeks * 7 }, (_, d) => {
      const on = steps.filter(s => s.d === d),
        hab = steps.some(s => s.k === 'habit' && s.d <= d && d < s.d + s.len);
      return `<span class="pk-d ${d >= len ? 'out' : ''} ${hab ? 'hab' : ''}" title="${pkgDayWord(d)}"><b class="tn">${d + 1}</b>${on.map(s => `<i class="${s.k}"></i>`).join('')}</span>`;
    }).join('');
  const lessons = steps.filter(s => s.k === 'lesson').length;
  b.innerHTML = `<div class="stack">
    <label class="f">Name<input class="inp" id="pkT" maxlength="80" value="${esc(ed.title)}" autocomplete="off" placeholder="Ignite phase"></label>
    <label class="f">What it is, for your clients, optional<textarea class="inp" id="pkA" rows="2" maxlength="300" placeholder="Four weeks to build the habits that make the rest easy.">${esc(ed.about)}</textarea></label>
    <div class="f">Lessons come${segHtml(
      'pkgEvery',
      PKG_EVERY.map(n => [n, PK_EVERY_SHORT[n]]),
      ed.every,
    )}${lessons > 1 ? `<button class="link" data-act="pkgSpace" style="align-self:flex-start;margin-top:6px">Space the lessons ${pkgEveryWords(ed.every)} again</button>` : ''}</div>
    <div class="f">The days<div class="pk-tl" aria-label="Each day of the package">${Array.from(
      { length: weeks },
      (_, w) =>
        `<div class="pk-wk"><span class="tiny muted">Week ${w + 1}</span><div class="pk-row">${cells
          .split('</span>')
          .slice(w * 7, w * 7 + 7)
          .join('</span>')}</span></div></div>`,
    ).join('')}</div>
      <div class="row tiny muted pk-lg"><span><i class="lesson"></i>Lesson</span><span><i class="form"></i>Form</span><span><i class="note"></i>Note</span><span><u></u>Habit running</span></div></div>
    <div class="grp" style="margin-top:4px">Steps</div>
    ${
      steps.length
        ? `<section class="card" style="padding:2px 14px" id="pkSteps">${steps
            .map(
              s =>
                `<div class="pk-s"><label class="pk-day"><span class="tiny muted">Day</span><input class="inp tn" type="number" inputmode="numeric" min="1" max="${PKG_MAX_DAY + 1}" value="${s.d + 1}" data-on="pkgDay" data-id="${s.id}" aria-label="Day of ${esc(title(s) || PK_NAME[s.k])}"></label><span class="av sm">${ic(PK_ICON[s.k])}</span><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(title(s) || PK_NAME[s.k])}</b><small class="muted ell" style="display:block">${esc(sub(s))}</small></span><button class="icon-btn" data-act="pkgStepDel" data-id="${s.id}" aria-label="Remove ${esc(title(s) || PK_NAME[s.k])}">${ic('x')}</button></div>`,
            )
            .join('')}</section>`
        : `<p class="empty" style="padding:8px 0">Nothing in it yet. Start with your lessons: they are laid out ${pkgEveryWords(ed.every)} for you.</p>`
    }
    <div class="pk-add"><button class="act" data-act="pkgAddLessons">${ic('book')}<span>Lessons<small>From your vault, or a video</small></span></button><button class="act" data-act="pkgAddHabit">${ic('check')}<span>A habit<small>For a run of days</small></span></button><button class="act" data-act="pkgAddForm">${ic('edit')}<span>A form<small>One of yours, on a day</small></span></button><button class="act" data-act="pkgAddNote">${ic('chat')}<span>A note<small>A few words on a day</small></span></button></div>
    ${ed.id ? pkgWhoCard(ed.id) : ''}
    <p class="tiny muted">A client sees each step on its day and can catch up on any they missed. Changes reach everyone on the package from now on; what they already did stays done.</p>
  </div>`;
  b.scrollTop = at;
}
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
A.pkgSpace = () => A.pkgEvery({ n: PKG.ed.every });
I.pkgDay = el => {
  const s = PKG.ed.steps.find(x => x.id === el.dataset.id),
    v = Math.round(num(el.value));
  if (!s || !(v >= 1)) return;
  s.d = clamp(v - 1, 0, PKG_MAX_DAY);
  clearTimeout(PKG.redraw);
  PKG.redraw = setTimeout(() => {
    pkgKeep();
    pkgDraw();
  }, 700); // drawn again once the typing stops, so the field keeps its focus while a number is typed
};
A.pkgStepDel = ({ id }) => {
  pkgKeep();
  PKG.ed.steps = PKG.ed.steps.filter(s => s.id !== id);
  pkgDraw();
};
const pkgNextLessonDay = () => {
  const ls = PKG.ed.steps.filter(s => s.k === 'lesson');
  return ls.length ? Math.min(PKG_MAX_DAY, Math.max(...ls.map(s => s.d)) + PKG.ed.every) : 0;
};
function pkgAddStep(s) {
  if (PKG.ed.steps.length >= PKG_MAX_STEPS) return toast('A package holds up to ' + PKG_MAX_STEPS + ' steps.');
  PKG.ed.steps.push({ id: stepId(), ...s });
  pkgDraw();
}
/* lessons: tick the ones to add, in the order they should come */
A.pkgAddLessons = () => {
  pkgKeep();
  const have = new Set(PKG.ed.steps.filter(s => s.k === 'lesson').map(s => s.iid)),
    its = (LIB.items || []).filter(pkgCanLesson);
  PKG.pick = [];
  openSheet(
    `${sh('Add lessons')}<div class="sheet-b"><p class="small muted">Tick them in the order they should come. Each is laid out ${pkgEveryWords(PKG.ed.every)} after the last lesson.</p>
    <button class="act" data-act="vidUpload" data-pk="1">${ic('upload')}<span>Upload a video<small>MP4 or MOV, up to 200 MB</small></span></button>
    ${
      its.length
        ? `<div class="stack" style="gap:6px">${its
            .map(
              it =>
                `<button class="chk" data-act="pkgPick" data-id="${it.id}" aria-pressed="false" ${have.has(it.id) ? 'disabled' : ''}><span class="tb"></span><span style="min-width:0"><span class="ell" style="display:block">${esc(it.title)}</span><small class="muted ell" style="display:block;font-weight:400">${have.has(it.id) ? 'In this package already' : esc(libSub(it))}</small></span><span class="pill tn" id="pkN${it.id}" hidden></span></button>`,
            )
            .join('')}</div>`
        : `<p class="empty">Your vault is empty. Upload a video, or add a link or a guide in the vault first.</p>`
    }</div><div class="sheet-f"><button class="btn" data-act="pkgPickDone">Add them</button></div>`,
    true,
  );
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
A.pkgAddHabit = () => {
  pkgKeep();
  openSheet(
    `${sh('A habit')}<div class="sheet-b"><label class="f">The habit<input class="inp" id="phT" maxlength="80" placeholder="30 g of protein at breakfast" autocomplete="off"></label>
    <label class="f">Why, optional<input class="inp" id="phW" maxlength="140" placeholder="Keeps you full until lunch"></label>
    <div class="two"><label class="f">From day<input class="inp tn" id="phD" type="number" inputmode="numeric" min="1" value="1"></label><label class="f">For how many days<input class="inp tn" id="phL" type="number" inputmode="numeric" min="1" max="${PKG_HABIT_MAX}" value="14"></label></div>
    <p class="tiny muted">It joins their habits on Today for those days, to tick each day.</p></div>
    <div class="sheet-f"><button class="btn" data-act="pkgHabitAdd">Add it</button></div>`,
  );
};
A.pkgHabitAdd = () => {
  const t = ($('#phT').value || '').trim();
  if (!t) return toast('Say what the habit is.');
  const s = {
    d: clamp(Math.round(num($('#phD').value)) - 1, 0, PKG_MAX_DAY),
    k: 'habit',
    t: t.slice(0, 80),
    why: ($('#phW').value || '').trim().slice(0, 140),
    len: clamp(Math.round(num($('#phL').value)) || 7, 1, PKG_HABIT_MAX),
  };
  closeSheet();
  pkgAddStep(s);
};
A.pkgAddForm = async () => {
  pkgKeep();
  const forms = await formsLoad().catch(() => []),
    starters = Object.entries(FORM_STARTERS);
  openSheet(
    `${sh('A form')}<div class="sheet-b"><label class="f">Which form<select class="inp" id="pfF">${forms.map(f => `<option value="${f.id}">${esc(f.title)}</option>`).join('')}${starters.map(([k, f]) => `<option value="starter:${k}">Ember's starter: ${esc(f.title)}</option>`).join('')}</select></label>
    <label class="f">On day<input class="inp tn" id="pfD" type="number" inputmode="numeric" min="1" value="${Math.max(1, pkgLength({ steps: PKG.ed.steps }))}"></label>
    <p class="tiny muted">The questions go with the package as they are now. Answers come to you like a check-in, and never take the place of one. Make your own forms under Forms.</p></div>
    <div class="sheet-f"><button class="btn" data-act="pkgFormAdd">Add it</button></div>`,
  );
};
A.pkgFormAdd = () => {
  const v = $('#pfF').value,
    f = v.startsWith('starter:') ? FORM_STARTERS[v.slice(8)] : (FORMS || []).find(x => x.id === v);
  if (!f) return toast('Pick a form.');
  if (PKG.ed.steps.filter(s => s.k === 'form').length >= 4) return toast('A package holds up to four forms.');
  closeSheet();
  pkgAddStep({
    d: clamp(Math.round(num($('#pfD') ? $('#pfD').value : 1)) - 1 || 0, 0, PKG_MAX_DAY),
    k: 'form',
    fid: v.slice(0, 40),
    t: (f.title || 'Form').slice(0, 80),
    qs: clone((f.qs || []).slice(0, 30)),
  });
};
A.pkgAddNote = () => {
  pkgKeep();
  openSheet(
    `${sh('A note')}<div class="sheet-b"><label class="f">What it says<textarea class="inp" id="pnT" rows="4" maxlength="400" placeholder="Halfway there. Look how far you have come."></textarea></label>
    <label class="f">On day<input class="inp tn" id="pnD" type="number" inputmode="numeric" min="1" value="${Math.max(1, Math.ceil(pkgLength({ steps: PKG.ed.steps }) / 2))}"></label></div>
    <div class="sheet-f"><button class="btn" data-act="pkgNoteAdd">Add it</button></div>`,
  );
};
A.pkgNoteAdd = () => {
  const t = ($('#pnT').value || '').trim();
  if (!t) return toast('Write the note first.');
  const d = clamp(Math.round(num($('#pnD').value)) - 1 || 0, 0, PKG_MAX_DAY);
  closeSheet();
  pkgAddStep({ d, k: 'note', t: t.slice(0, 400) });
};
/* the body as kept: the schedule's shape, with each form's questions */
function pkgBodyOf(ed) {
  const b = pkgClean({ about: ed.about, every: ed.every, steps: ed.steps });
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
  if (!ed.title) return toast('Give the package a name.');
  if (!ed.steps.length) return toast('Add at least one step.');
  const body = pkgBodyOf(ed);
  if (JSON.stringify(body).length > 28000) return toast('That is too much for one package. Split it in two.');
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
    await libRefresh();
    closeSheet();
    render();
    if (!ed.id) {
      toast('Saved. Now start it for a client.', 'good', { label: 'Start it', act: 'pkgStartFor' });
      PKG.last = id;
    } else toast(links.length ? 'Saved. Everyone on it sees the change from now on.' : 'Saved.', 'good');
  } catch (e) {
    go.disabled = false;
    toast(cgWhy(e));
  }
};
A.pkgDel = async () => {
  const id = PKG.ed && PKG.ed.id;
  if (!id) return;
  if (!$('#pkGo').dataset.sure) {
    $('#pkGo').dataset.sure = '1';
    return toast('This stops it for everyone on it. Lessons stay in your vault.', '', {
      label: 'Delete it',
      act: 'pkgDel',
    });
  }
  try {
    await (await cgApi()).itemsDel([id]);
    await libRefresh();
    closeSheet();
    render();
    toast('Deleted.');
  } catch (e) {
    toast(cgWhy(e));
  }
};
/* the lessons in a package go to the clients on it, so they can open them on the day */
async function pkgSendLessons(body, links) {
  const iids = [
    ...new Set(
      pkgClean(body)
        .steps.filter(s => s.k === 'lesson')
        .map(s => s.iid),
    ),
  ];
  await ktSpread(iids, { all: false, tags: [], ids: links });
}

/* ---------- the coach: who is on it, and starting it for someone ---------- */
function pkgWhoCard(id) {
  const it = pkgList().find(x => x.id === id);
  if (!it) return '';
  const rows = libClients()
    .map(c => ({ c, r: pkgRunsFor(c).find(x => x.id === id) }))
    .filter(x => x.r);
  return `<div class="card stack" style="gap:2px" id="pkWho"><div class="between"><b>Who is on it</b><button class="link" data-act="pkgStartFor" data-id="${id}">Start it for someone</button></div>${
    rows.length
      ? rows
          .map(({ c, r }) => {
            const p = pkgProgress(r, today());
            return `<div class="pk-who"><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(c.name)}</b><small class="muted">${pkgWhere(r, p)}</small></span><span class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-end">${p.paused ? '<span class="pill">Paused</span>' : p.behind ? `<span class="pill gold">${p.late} behind</span>` : ''}<button class="link" data-act="pkgClientMenu" data-id="${id}" data-c="${c.id}">Change</button></span></div>`;
          })
          .join('')
      : `<p class="small muted">Nobody yet.</p>`
  }</div>`;
}
/* where a client is on a package, in words */
function pkgWhere(r, p) {
  if (!p.started) return 'Starts ' + inDate(r.start);
  if (p.ended) return 'Finished its days · ' + p.done + ' of ' + p.of + ' done';
  return pkgDayWord(p.day) + ' of ' + p.len + ' · ' + p.done + ' of ' + p.of + ' done' + (p.paused ? ' · paused' : '');
}
A.pkgStartFor = ({ id, c, date } = {}) => {
  id = id || (PKG.ed && PKG.ed.id) || PKG.last;
  const it = pkgList().find(x => x.id === id);
  if (!it) {
    // from a client's page or a calendar day: choose the package first
    const list = pkgList();
    if (!list.length)
      return toast('Make a package first, under Library, Packages.', '', {
        label: 'Packages',
        act: 'tab',
        data: { tab: 'pkgs' },
      });
    return openSheet(
      `${sh('Start a package')}<div class="sheet-b">${list.map(p => `<button class="act" data-act="pkgStartFor" data-id="${p.id}" data-c="${esc(c || '')}" data-date="${esc(date || '')}">${ic('cal')}<span>${esc(p.title)}<small>${pkgClean(p.body).steps.length} steps over ${pkgLength(p.body)} days</small></span></button>`).join('')}</div>`,
    );
  }
  const cs = libClients(),
    on = new Set(LIB.sends.filter(s => s.item_id === id && s.direct).map(s => s.link_id)),
    pre = c ? getClient(c) : null;
  PKG.startFor = { id, links: pre && pre.link && !on.has(pre.link) ? [pre.link] : [] };
  if (sheets.length && $('#pkSt')) closeSheet();
  openSheet(
    `${sh('Start ' + it.title)}<div class="sheet-b" id="pkSt"><label class="f">From<input class="inp" type="date" id="pkD" value="${esc(isDay(date) && date >= today() ? date : addDays(today(), 1))}" min="${addDays(today(), -30)}"></label>
    <div class="f">For<div class="stack" style="gap:6px;margin-top:6px">${
      cs
        .map(
          x =>
            `<button class="chk" data-act="pkgStartPick" data-l="${x.link}" aria-pressed="${PKG.startFor.links.includes(x.link)}" ${on.has(x.link) ? 'disabled' : ''}><span class="tb"></span><span>${esc(x.name)}${on.has(x.link) ? '<small class="muted" style="display:block;font-weight:400">On it already</small>' : ''}</span></button>`,
        )
        .join('') || '<p class="small muted">No clients with their own account yet.</p>'
    }</div></div>
    <p class="tiny muted">Day 1 is the day you pick. Each client gets the package from their own start, and its lessons arrive in their library on their day.</p></div>
    <div class="sheet-f"><button class="btn ember" data-act="pkgStartGo" id="pkSGo">Start it</button></div>`,
  );
};
A.pkgStartPick = ({ l }, el) => {
  const ls = PKG.startFor.links,
    i = ls.indexOf(l);
  if (i >= 0) ls.splice(i, 1);
  else ls.push(l);
  el.setAttribute('aria-pressed', String(i < 0));
};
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
    const api = await cgApi(),
      n = await api.pkgStart(it.id, st.links, start);
    await pkgSendLessons(it.body, st.links);
    await libRefresh();
    closeSheet();
    if ($('#pkB')) pkgDraw();
    else if ($('#ccBody')) renderClient();
    else render();
    toast(`Started for ${n} client${n === 1 ? '' : 's'} from ${start === today() ? 'today' : inDate(start)}.`, 'good');
  } catch (e) {
    go.disabled = false;
    toast(cgWhy(e));
  }
};
/* one client on a package: pause, resume, move the start, or stop */
A.pkgClientMenu = ({ id, c }) => {
  const cl = getClient(c),
    r = cl && pkgRunsFor(cl).find(x => x.id === id);
  if (!r) return;
  PKG.cm = { id, c };
  const p = pkgProgress(r, today());
  openSheet(
    `${sh(cl.name + ': ' + r.title)}<div class="sheet-b"><p class="small">${esc(pkgWhere(r, p))}${p.late ? '. ' + p.late + ' past their day and not marked done.' : '.'}</p>
    <label class="f">Day 1 is<input class="inp" type="date" id="pkMv" value="${esc(r.start)}"></label>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-act="pkgMove">Move the start</button>${p.paused ? `<button class="btn sm ghost" data-act="pkgPause" data-on="">Resume</button>` : p.started && !p.ended ? `<button class="btn sm ghost" data-act="pkgPause" data-on="1">Pause</button>` : ''}<button class="btn sm ghost" data-act="pkgNudgeIt">Message them</button></div>
    <p class="tiny muted">Pausing stops new steps from arriving; resuming picks up on the day they were on. Stopping takes the package away; lessons they already have stay in their library.</p></div>
    <div class="sheet-f"><button class="btn ghost" data-act="pkgStop" id="pkStop">Stop it for ${esc(cl.name.split(' ')[0])}</button></div>`,
  );
};
async function pkgDates(patch, msg) {
  const { id, c } = PKG.cm,
    cl = getClient(c);
  try {
    await (await cgApi()).pkgDates(id, cl.link, patch);
    await libRefresh();
    closeSheet();
    if ($('#pkB')) pkgDraw();
    else if ($('#ccBody')) renderClient();
    else render();
    toast(msg, 'good');
  } catch (e) {
    toast(cgWhy(e));
  }
}
A.pkgMove = () => {
  const v = ($('#pkMv').value || '').trim();
  if (!isDay(v)) return toast('Pick a day.');
  pkgDates({ start_on: v }, 'Day 1 is now ' + inDate(v) + '.');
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
  );
};
A.pkgStop = async () => {
  const { id, c } = PKG.cm,
    cl = getClient(c);
  if (!$('#pkStop').dataset.sure) {
    $('#pkStop').dataset.sure = '1';
    return toast('This takes the package away from ' + cl.name.split(' ')[0] + '.', '', {
      label: 'Stop it',
      act: 'pkgStop',
    });
  }
  try {
    await (await cgApi()).itemUnsend(id, [cl.link]);
    await libRefresh();
    closeSheet();
    if ($('#pkB')) pkgDraw();
    else if ($('#ccBody')) renderClient();
    else render();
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
    `Hi ${cl.name.split(' ')[0]}, how are you finding ${it ? it.title : 'the package'}? Your next steps are waiting on Today.`,
  );
};

/* ---------- the coach: a client's packages, on their page ---------- */
function cvPackages(c) {
  if (!guided() || (c.kind !== 'live' && c.kind !== 'sample')) return '';
  if (c.kind === 'live' && (!coachingOn() || !c.link)) return '';
  if (c.kind === 'live' && LIB.items === null) libLoad();
  const runs = pkgRunsOf(c),
    sample = c.kind === 'sample';
  if (!runs.length && sample) return '';
  return `<section class="card stack" id="cvPkgs"><div class="between"><h2>Packages</h2>${sample ? '<span class="pill">Sample</span>' : `<button class="link" data-act="pkgStartFor" data-c="${c.id}">Start one</button>`}</div>${
    runs.length
      ? runs
          .map(r => {
            const p = pkgProgress(r, today()),
              pc = p.of ? Math.round((p.done / p.of) * 100) : 0;
            return `<${sample ? 'div' : 'button'} class="pk-run" ${sample ? '' : `data-act="pkgClientMenu" data-id="${r.id}" data-c="${c.id}"`}><div class="between small"><b>${esc(r.title)}</b><span class="tn muted">${esc(pkgWhere(r, p))}</span></div><div class="bar ${p.done === p.of && p.of ? 'good' : ''}" style="margin-top:6px"><i style="width:${pc}%"></i></div>${p.paused ? '<span class="pill" style="margin-top:6px">Paused</span>' : p.behind ? `<span class="pill gold" style="margin-top:6px">${p.late} past their day, not done</span>` : ''}</${sample ? 'div' : 'button'}>`;
          })
          .join('')
      : `<p class="small muted">Lessons, habits and forms laid out by day. Start one and each step shows on their Today and in their calendar on its day.</p>`
  }${sample ? '<p class="tiny muted">A sample package on a sample client, so you can see how one looks. Nothing here is real or sent.</p>' : '<p class="tiny muted">You see which steps they marked done, and nothing else about what they opened.</p>'}</section>`;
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
        label: x.title,
        sub:
          r.title +
          (r.sample ? ' · Sample' : '') +
          ' · ' +
          (x.done ? 'Done' : !x.open ? 'Not open yet' : x.late ? 'Not done yet' : 'Today'),
        act: r.sample ? '' : `data-act="pkgClientMenu" data-id="${r.id}" data-c="${c.id}"`,
      });
    }
  return out;
}
/* for the To do list: a client who has fallen behind on a package */
function pkgQueue(c) {
  if (!coachingOn() || c.kind !== 'live' || !c.link || c.paused) return [];
  return pkgRunsFor(c)
    .map(r => ({ r, p: pkgProgress(r, today()) }))
    .filter(x => x.p.behind && !x.p.paused)
    .map(({ r, p }) => ({
      id: 'pkg:' + c.id + ':' + r.id + ':' + ckWeek(),
      pri: 32,
      c,
      tone: 'gold',
      what: p.late + ' steps behind on ' + r.title,
      why: pkgDayWord(p.day) + ' of ' + p.len + ', ' + p.done + ' of ' + p.of + ' done',
      go: 'Message',
      act: `data-act="chat" data-id="${c.id}"`,
    }));
}

/* ---------- the client: their packages ---------- */
/* the packages their coach started for them, as runs, with their own ticks */
function pkgMine() {
  if (!coached()) return [];
  libMine(); // asks the server again when what is held is stale
  const done = P.pkgDone || {};
  return (CG.lib || [])
    .filter(it => isPkg(it) && isDay(it.start))
    .map(it => ({
      id: it.id,
      title: it.title,
      body: it.body,
      start: it.start,
      paused: it.paused || null,
      done: done[it.id] || {},
    }));
}
/* the lessons of a package that have not reached their day: kept out of the library until then */
function pkgHidden() {
  const hide = new Set(),
    shown = new Set();
  for (const r of pkgMine())
    for (const x of pkgSteps(r, today())) if (x.step.k === 'lesson') (x.open ? shown : hide).add(x.step.iid);
  for (const id of shown) hide.delete(id);
  return hide;
}
const pkgDoneWord = k => (k === 'form' ? 'Answered' : k === 'note' ? 'Read' : 'Done');
/* the Coach space: each package as days, done, today and coming up */
function pkgSpaceHtml() {
  const runs = pkgMine();
  if (!runs.length) return '';
  return runs
    .map(r => {
      const p = pkgProgress(r, today()),
        all = pkgSteps(r, today()).filter(x => x.step.k !== 'habit'),
        full = PKG.open[r.id],
        todayK = today(),
        // what is shown when folded: what is open and not done, the last two done, and the next two to come
        keep = full
          ? all
          : all.filter(
              (x, i) =>
                (x.open && !x.done) ||
                (x.done && all.slice(i + 1).filter(y => y.done).length < 2) ||
                (!x.open && all.slice(0, i).filter(y => !y.open).length < 2),
            ),
        row = x => {
          const s = x.step,
            t =
              s.k === 'lesson'
                ? pkgTitleOf(s.iid) || 'Lesson'
                : s.k === 'form'
                  ? s.t || 'A form'
                  : s.k === 'note'
                    ? 'A note from your coach'
                    : s.t;
          return `<div class="entry pk-step ${x.open ? '' : 'wait'}" style="cursor:default;grid-template-columns:auto 1fr auto;align-items:center;column-gap:10px"><button class="tick sm" data-act="pkgDone" data-pkg="${r.id}" data-step="${s.id}" aria-pressed="${x.done}" aria-label="${pkgDoneWord(s.k)}" ${x.open ? '' : 'disabled'}>${ic('check')}</button><span style="min-width:0"><b style="display:block">${esc(t)}</b><small class="muted">${x.date === todayK ? 'Today' : x.open ? inDate(x.date).replace(/^./, m => m.toUpperCase()) : 'Opens ' + inDate(x.date)} · ${PK_NAME[s.k]}</small></span>${x.open ? `<button class="btn sm ghost" data-act="pkgStep" data-pkg="${r.id}" data-step="${s.id}">Open</button>` : '<span></span>'}</div>`;
        };
      return `<div class="grp between"><span>${esc(r.title)}</span><span class="tn">${esc(p.started ? (p.ended ? 'All days open' : pkgDayWord(p.day) + ' of ' + p.len) : 'Starts ' + inDate(r.start))}</span></div>${
        pkgClean(r.body).about ? `<p class="small muted">${esc(pkgClean(r.body).about)}</p>` : ''
      }${p.paused ? `<p class="small muted">Your coach has paused this for now. Nothing new arrives until they resume it.</p>` : ''}<section class="card" style="padding:4px 14px">${keep.map(row).join('') || '<p class="small muted" style="padding:10px 0">Nothing yet.</p>'}${all.length > keep.length || full ? `<button class="link" data-act="pkgAll" data-pkg="${r.id}" style="padding:10px 0">${full ? 'Show less' : 'Show all ' + all.length}</button>` : ''}</section>`;
    })
    .join('');
}
A.pkgAll = ({ pkg }) => {
  PKG.open[pkg] = !PKG.open[pkg];
  coachSpaceRedraw();
};
/* Today: what the coach's packages hold for today, and anything to catch up on */
function pkgTodayCard() {
  const runs = pkgMine();
  if (!runs.length) return '';
  const k = today(),
    items = pkgOn(runs, k, k, pkgTitleOf).filter(x => x.kind !== 'habit'),
    late = runs.reduce((n, r) => n + pkgProgress(r, k).late, 0);
  if (!items.length && !late) return '';
  return `<section class="card stack" id="pkToday"><div class="between"><h2>From your coach</h2><span class="muted small">${esc(runs.length === 1 ? runs[0].title : 'Your packages')}</span></div>${items
    .map(
      x =>
        `<div class="row" style="gap:10px;align-items:center"><button class="tick sm" data-act="pkgDone" data-pkg="${x.pkg}" data-step="${x.step}" aria-pressed="${x.done}" aria-label="${pkgDoneWord(x.kind)}">${ic('check')}</button><button class="grow ag-t" data-act="pkgStep" data-pkg="${x.pkg}" data-step="${x.step}" style="text-align:left;min-width:0"><b class="ell" style="display:block">${esc(x.kind === 'note' ? 'A note from your coach' : x.title)}</b><small class="muted">${PK_NAME[x.kind]}${runs.length > 1 ? ' · ' + esc(x.pkgName) : ''}</small></button></div>`,
    )
    .join(
      '',
    )}${late ? `<button class="link" data-act="coachSpace" style="align-self:flex-start">${late} earlier ${late === 1 ? 'one' : 'ones'} to catch up on</button>` : ''}</section>`;
}
/* the steps on a day, for the client's own calendar (planFor) */
function pkgPlanFor(k) {
  const runs = pkgMine();
  if (!runs.length) return [];
  return pkgOn(runs, k, today(), pkgTitleOf)
    .filter(x => x.kind !== 'habit')
    .map(x => ({
      type: 'pkg',
      done: x.done ? 1 : 0,
      t: x.kind === 'note' ? 'A note from your coach' : x.title,
      sub: PK_NAME[x.kind] + ' · ' + x.pkgName + (x.open ? '' : ', opens on the day'),
      pkg: x.pkg,
      step: x.step,
      open: x.open,
    }));
}
/* a package's habits are drawn with every other habit: allHabits() in 08wh-habits.js asks pkgHabits for them */

/* opening a step: the lesson itself, a note, or a form */
A.pkgStep = ({ pkg, step }) => {
  const r = pkgMine().find(x => x.id === pkg),
    x = r && pkgSteps(r, today()).find(y => y.step.id === step);
  if (!x) return toast('That is no longer in your package.');
  if (!x.open) return toast('This opens ' + inDate(x.date) + '.');
  const s = x.step;
  libMark(pkg); // the package was opened
  if (s.k === 'habit') return toast('It is in your habits on Today, to tick each day.');
  if (s.k === 'form') return pkgFormOpen(r, x);
  if (s.k === 'note')
    return pkgSheet(
      r,
      x,
      `<p style="white-space:pre-wrap">${esc(s.t)}</p><p class="tiny muted">From ${esc(CG.coach.coach_name)}, ${esc(r.title)}.</p>`,
      'A note from your coach',
    );
  const it = (CG.lib || []).find(y => y.id === s.iid);
  if (!it) return toast('Your coach has taken that lesson back.');
  libMark(it.id);
  if (it.kind === 'video') return vidOpen(it, { pkg, step });
  if (it.kind === 'file') {
    A.foodOpen({ id: it.id });
    return pkgSheetFoot(pkg, step, x.done);
  }
  pkgSheet(
    r,
    x,
    `${libItemBody(it, (P.libTicks || {})[it.id] || {}, true)}<p class="tiny muted">From ${esc(CG.coach.coach_name)}, ${esc(r.title)}. General guidance, not medical advice.</p>`,
    it.title,
  );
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
  if (!isCoach() && !sheets.length) render();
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
    const p = pkgProgress({ ...r, done: d }, today()),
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
  if (x.step.k === 'form' && !x.done) return pkgFormOpen(r, x);
  pkgMark(pkg, step, !x.done);
  if (close) closeSheet();
  else if ($('#pkFoot')) $('#pkFoot').innerHTML = pkgFootBtn(pkg, step, !x.done);
  pkgRedraw();
  if (!x.done) {
    const p = pkgProgress({ ...r, done: (P.pkgDone || {})[pkg] || {} }, today());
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
    return toast('That video is over 200 MB. Export it at 720p, or share it as a link in the vault.');
  if (pk) closeSheet(); // the list of lessons; the package editor stays open beneath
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
    <p class="tiny muted">${pk ? 'It goes into this package and your vault. Clients on the package get it on its day.' : 'It goes into your vault, sent to nobody yet. Put it in a package, or send it from the vault.'} Only you and the clients it is sent to can play it, through a link that lasts a few hours. Upload only what you have the right to share.</p></div>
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
    <p class="tiny muted">${esc(b.name || '')}${b.size ? ' · ' + ktSize(b.size) : ''}${b.secs ? ' · ' + vidMins(b.secs) : ''}. In ${pkgList().filter(p => pkgClean(p.body).steps.some(s => s.iid === it.id)).length} package(s). To send it on its own, use the vault.</p></div>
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
    return toast('This removes the video for your clients too, and from any package.', '', {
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
async function vidOpen(it, from) {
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
    ? `<video class="vid" controls playsinline preload="metadata" src="${esc(url)}"></video>${b.note ? `<p class="small">${esc(b.note)}</p>` : ''}<p class="tiny muted">${b.secs ? vidMins(b.secs) + '. ' : ''}${coach ? 'As your clients see it.' : 'From ' + esc(CG.coach.coach_name) + '. General guidance, not medical advice.'}</p>`
    : `<p class="empty">That video could not be played. ${coach ? 'Check your connection and try again.' : 'It may have been taken back. Ask ' + esc(CG.coach.coach_name) + '.'}</p>`;
  const v = /** @type {HTMLVideoElement} */ (box.querySelector('video'));
  if (v && !coach && !from) v.addEventListener('ended', () => libMark(it.id, true), { once: true }); // watched to the end: finished
}
