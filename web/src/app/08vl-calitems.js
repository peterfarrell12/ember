/* ================= what a coach puts on a client's days, and the client's side of it =================
   Feature 1 of the founders' call (December 2026): a calendar like Trainerize's on a client's page. The coach
   taps a day and adds a workout, cardio, a body stat, a photo request, a form or a lesson, once or repeated;
   on a computer they drag items between days. The client sees them on Today and in their own calendar, and each
   one ticks itself off when they log it.

   The rules (what an item is, repeats, moving, ticking off) are in calplan.js. The month and week are drawn by
   08vj-calendar.js; this file has the sheets, dragging, the sample month and the client's side.

   What holds: an item is a plan to follow, never a change to the diary; nothing is logged for the client. The
   list travels in the coach's assignment (part `cal`); what comes back is a tick, "can't do this today" and when,
   in the copy the client shares (`calr`). A sample client's items and ticks are kept on this device and sent to
   nobody. */

/* how an item stands, in words */
const CAL_ST = {
  done: r => (r && r.by === 'h' ? 'Ticked off' : 'Done'),
  no: r => 'Can’t do it' + (r && typeof r.no === 'string' && r.no ? ': ' + r.no : ''),
  missed: () => 'Missed',
  today: () => 'Today',
  later: () => '',
};
const CAL_HINT = {
  workout: 'A day of their programme, one of yours, or one you write out',
  cardio: 'A walk, run, ride, row or swim, with minutes and a target',
  stat: 'A weigh-in, measurements, or both',
  photo: 'Front, side or back; private to them unless they share each one',
  form: 'One of your forms, to answer that day',
  lesson: 'Something from your Library to read, watch or work through',
};

/* ---------- the coach's side ---------- */
/* can this coach put things on this client's days */
const calCan = (c, D) =>
  !D.me && ((c.kind === 'live' && !!c.link && !c.paused) || c.kind === 'sample' || c.kind === 'manual');
function calItemsOf(c, D) {
  if (D.me) return calMine();
  return calTrim(calSampleEnsure(c, D.rec).cal || [], today());
}
function calRespOf(c, D) {
  if (D.me) return P.calResp || {};
  if (c.kind === 'live') return c.calr || {};
  return { ...(c.kind === 'sample' ? calSampleResp(D.rec) : {}), ...(D.rec.calr || {}) };
}
/* the programme a client is on, as the calendar names its days */
function calProgOf(c, D) {
  return D.own
    ? D.rec.prog
    : c.view && c.view.profile && c.view.profile.prog && c.view.progs
      ? c.view.progs[c.view.profile.prog.id]
      : null;
}
/* keep and send the list; false when it could not be sent */
async function calPut(c, list) {
  const rec = recOf(c.id),
    next = calTrim(list, today());
  if (c.kind === 'live' && !(await pushAssign(c.uid, 'cal', { list: next }))) return false;
  recOf(c.id).cal = next; // looked up again: the coach's records may have been re-read while that was sending
  if (rec !== recOf(c.id)) rec.cal = next;
  saveCO();
  renderClient();
  return true;
}
const calItem = (c, id) => (recOf(c.id).cal || []).find(x => x.id === id);

/* the editor: one thing for a day, new or changed */
let CAL_ED = null;
A.calAdd = ({ date } = {}) => {
  const c = getClient(CC);
  if (!c || !calCan(c, cvData(c))) return;
  CAL_ED = { cid: c.id, d: /^\d{4}-\d\d-\d\d$/.test(date || '') && date >= today() ? date : today(), k: '', id: '' };
  calEdDraw();
};
A.calKind = ({ k }) => {
  if (!CAL_ED || !CAL_KINDS[k]) return;
  CAL_ED.k = k;
  calEdDraw();
};
A.calBack = () => {
  if (!CAL_ED) return;
  CAL_ED.k = '';
  calEdDraw();
};
A.calTog = (_, el) => el.setAttribute('aria-pressed', String(el.getAttribute('aria-pressed') !== 'true'));
async function calEdDraw() {
  const ed = CAL_ED,
    c = getClient(ed.cid);
  if (!c) return;
  const D = cvData(c),
    first = esc(D.first),
    when = longDate(ed.d);
  if (!ed.k) {
    const more = [
      D.live && c.link
        ? `<button class="cal-kind" data-act="coEv" data-date="${ed.d}"><span class="cal-ic">${ic('clock')}</span><span class="grow"><b>A call or event</b><small class="muted">Offered first; it goes in only if they accept</small></span></button>`
        : '',
      D.live && c.link
        ? `<button class="cal-kind" data-act="hbFromDay" data-date="${ed.d}"><span class="cal-ic">${ic('flame')}</span><span class="grow"><b>A habit, from this day</b><small class="muted">From your habits, on the days and times a week you choose</small></span></button>`
        : '',
      D.live && c.link && typeof A.pkgStartFor === 'function'
        ? `<button class="cal-kind" data-act="pkgStartFor" data-date="${ed.d}" data-c="${esc(c.link)}"><span class="cal-ic">${ic('star')}</span><span class="grow"><b>A package, from this day</b><small class="muted">Lessons, habits and forms on the days it sets</small></span></button>`
        : '',
    ].join('');
    const html = `${sh('Add to ' + when)}<div class="sheet-b"><p class="small muted">For ${first}. ${c.kind === 'sample' ? 'A sample client: kept on this device and sent to nobody.' : c.kind === 'live' ? 'It goes straight onto their calendar and their Today. They can say they can’t do it.' : 'Kept in your record of them.'}</p><div class="cal-kinds">${CAL_ORDER.map(k => `<button class="cal-kind" data-act="calKind" data-k="${k}"><span class="cal-ic">${ic(CAL_KINDS[k].ic)}</span><span class="grow"><b>${CAL_KINDS[k].n}</b><small class="muted">${CAL_HINT[k]}</small></span></button>`).join('')}${more}</div></div>`;
    return calSheet(html);
  }
  const k = ed.k,
    it = ed.id ? calItem(c, ed.id) || {} : {};
  let body = '';
  if (k === 'workout') {
    const p = calProgOf(c, D),
      opts = [];
    if (p && p.days && p.days.length)
      opts.push(
        `<optgroup label="Their programme: ${esc(p.n || 'programme')}">${p.days.map((d, i) => `<option value="c:${i}">${esc(d.n)}</option>`).join('')}</optgroup>`,
      );
    const mine = Object.values(S.progs || {}).filter(x => x && x.days && x.days.length);
    if (mine.length)
      opts.push(
        mine
          .slice(0, 20)
          .map(
            x =>
              `<optgroup label="Yours: ${esc(x.n)}">${x.days.map((d, i) => `<option value="p:${esc(x.id)}:${i}">${esc(d.n)}</option>`).join('')}</optgroup>`,
          )
          .join(''),
      );
    const wos = (CO.blocks || []).filter(b => b && b.items && b.items.length);
    if (wos.length)
      opts.push(
        `<optgroup label="Your workouts">${wos
          .slice(0, 40)
          .map(b => `<option value="b:${esc(b.id)}">${esc(b.n || 'Workout')}</option>`)
          .join('')}</optgroup>`,
      );
    opts.push(`<option value="w">Write one out</option>`);
    body = `<label class="f">Which workout<select class="inp" id="caW" data-on="calW">${opts.join('')}</select></label>
      <div id="caWw" class="stack" style="gap:10px;display:none"><label class="f">Exercises, one on each line<textarea class="inp" id="caEx" rows="5" placeholder="Goblet squat 3 x 10\nPress-up 3 x 12\nPlank 3 x 30s">${esc((it.ex || []).join('\n'))}</textarea></label></div>`;
  } else if (k === 'cardio') {
    body = `<div class="f">Kind<div class="opts">${Object.entries(CARDIO)
      .map(
        ([v, x]) =>
          `<button type="button" data-act="calOne" data-g="ty" data-v="${v}" aria-pressed="${(it.ty || 'walk') === v}">${x.n}</button>`,
      )
      .join(
        '',
      )}</div></div><div class="grid2"><label class="f">Minutes<input class="inp" id="caMin" inputmode="numeric" value="${it.min || 30}"></label><label class="f">Target, optional<input class="inp" id="caTg" maxlength="60" value="${esc(it.tg || '')}" placeholder="Easy pace, zone 2, 5 km"></label></div>`;
  } else if (k === 'stat') {
    const w = it.id ? !!it.w : true,
      m = it.m || [];
    body = `<div class="f">What to take<div class="opts"><button type="button" data-act="calTog" data-g="st" data-v="w" aria-pressed="${w}">Weight</button>${MEAS_KEYS.map(x => `<button type="button" data-act="calTog" data-g="st" data-v="${x}" aria-pressed="${m.includes(x)}">${x}</button>`).join('')}</div></div>`;
  } else if (k === 'photo') {
    const p = it.p || ['front', 'side', 'back'];
    body = `<div class="f">Poses<div class="opts">${POSE_KEYS.map(x => `<button type="button" data-act="calTog" data-g="ph" data-v="${x}" aria-pressed="${p.includes(x)}">${POSES[x]}</button>`).join('')}</div></div><p class="tiny muted">${ic('lock')} Their photos stay private to them. They choose, photo by photo, whether you see one.</p>`;
  } else if (k === 'form') {
    const forms = await formsLoad().catch(() => []),
      starters = Object.entries(FORM_STARTERS).filter(([fk]) => fk !== 'screen');
    body = `<label class="f">Which form<select class="inp" id="caF">${forms.map(f => `<option value="f:${esc(f.id)}" ${it.f && it.f.id === f.id ? 'selected' : ''}>${esc(f.title)}</option>`).join('')}${starters.map(([fk, f]) => `<option value="s:${fk}">Ember’s starter: ${esc(f.title)}</option>`).join('')}</select></label><p class="tiny muted">The questions go as they are now; changing the form later does not change what they answer. One form a day; the answers arrive with your check-ins.</p>`;
  } else if (k === 'lesson') {
    await libLoad();
    const items = (LIB.items || []).filter(x => !['book', 'menu'].includes(x.kind));
    body = items.length
      ? `<label class="f">From your Library<select class="inp" id="caL">${items.map(x => `<option value="${esc(x.id)}" ${it.iid === x.id ? 'selected' : ''}>${esc(x.title)}${x.folder ? ' (' + esc(x.folder) + ')' : ''}</option>`).join('')}</select></label><p class="tiny muted">If it has not been sent to ${first} yet, adding it here sends it to them too.</p>`
      : `<p class="empty">Your Library is empty. Add a guide, a link or a video there first, then put it on a day.</p><button class="btn sm ghost" data-act="tab" data-tab="vault" style="align-self:flex-start">Open the Library</button>`;
  }
  const rep = ed.id
    ? ''
    : `<div class="f">Repeat<div class="opts">${[
        ['once', 'Once'],
        ['week', 'Every week'],
        ['2d', 'Every second day'],
        ['day', 'Every day'],
      ]
        .map(
          ([v, l]) =>
            `<button type="button" data-act="calOne" data-g="rep" data-v="${v}" aria-pressed="${v === 'once'}">${l}</button>`,
        )
        .join(
          '',
        )}</div></div><label class="f" id="caNw" style="display:none">How many times in all<input class="inp" id="caN" inputmode="numeric" value="4"></label>`;
  const html = `${sh((ed.id ? 'Change: ' : '') + CAL_KINDS[k].n + ', ' + when)}<div class="sheet-b">${body}
    <label class="f">Title, optional<input class="inp" id="caT" maxlength="80" value="${esc(it.id ? it.t : '')}" placeholder="${k === 'workout' ? 'The workout’s name' : esc(calTitle({ k, ty: 'walk', w: 1, p: ['front'] }))}"></label>
    <label class="f">Date<input class="inp" type="date" id="caD" value="${ed.d}" min="${today()}"></label>
    ${rep}
    <label class="f">A note for ${first}, optional<textarea class="inp" id="caNote" rows="2" maxlength="400" placeholder="Keep it conversational; walk if you need to.">${esc(it.n || '')}</textarea></label></div>
    <div class="sheet-f">${ed.id ? '' : `<button class="btn ghost" style="width:auto" data-act="calBack">Back</button>`}<button class="btn" data-act="calSave" id="caGo">${ed.id ? 'Save the change' : 'Add to the calendar'}</button></div>`;
  calSheet(html);
  if (k === 'workout') {
    const sel = /** @type {HTMLSelectElement} */ ($('#caW'));
    if (it.id) sel.value = it.its && !it.pd && it.pd !== 0 ? 'w' : it.src || sel.value;
    I.calW(sel);
  }
}
/* one sheet for the editor: the next step replaces the one before */
function calSheet(html) {
  if (sheets.length && sheets[sheets.length - 1]._cal) {
    const box = sheets[sheets.length - 1].firstElementChild;
    box.innerHTML = html;
    return;
  }
  openSheet(html, true);
  sheets[sheets.length - 1]._cal = true;
}
I.calW = el => {
  const w = $('#caWw');
  if (w) w.style.display = el.value === 'w' ? '' : 'none';
};
/* a choice of one among buttons */
A.calOne = ({ g, v }, el) => {
  $$(`[data-g="${g}"]`, el.parentNode).forEach(b => b.setAttribute('aria-pressed', String(b === el)));
  if (g === 'rep') $('#caNw').style.display = v === 'once' ? 'none' : '';
};
const calPicked = g =>
  $$(`[data-g="${g}"]`)
    .filter(b => b.getAttribute('aria-pressed') === 'true')
    .map(b => b.dataset.v);
/* a workout written out: "Goblet squat 3 x 10" becomes an exercise with sets and reps */
function calExLine(line) {
  const m = line.match(/^(.*?)(?:\s+(\d{1,2})\s*[x×]\s*([\w.-]+))?\s*$/i),
    name = (m ? m[1] : line).trim().slice(0, 60),
    hit = Object.values(EXS).find(e => e.n.toLowerCase() === name.toLowerCase());
  return name ? { ex: hit ? hit.id : name, name, sets: m && m[2] ? +m[2] : 3, reps: m && m[3] ? m[3] : '10' } : null;
}
A.calSave = async () => {
  const ed = CAL_ED,
    c = ed && getClient(ed.cid);
  if (!c) return;
  const D = cvData(c),
    k = ed.k,
    d = $('#caD').value;
  if (!/^\d{4}-\d\d-\d\d$/.test(d) || d < today()) return toast('Pick a date from today on.');
  const base = { k, t: ($('#caT').value || '').trim(), n: ($('#caNote').value || '').trim() };
  if (k === 'workout') {
    const v = /** @type {HTMLSelectElement} */ ($('#caW')).value;
    let day = null;
    if (v.startsWith('c:')) {
      const p = calProgOf(c, D);
      day = p && p.days[+v.slice(2)];
      if (day) base.pd = +v.slice(2);
    } else if (v.startsWith('p:')) {
      const [, pid, i] = v.split(':'),
        p = (S.progs || {})[pid];
      day = p && p.days[+i];
    } else if (v.startsWith('b:')) {
      const id = v.slice(2);
      day = (CO.blocks || []).find(b => b && String(b.id) === id && b.items) || null;
    }
    if (day) {
      base.its = day.items.map(x => ({ ...x, name: exn(x) }));
      base.ex = day.items.map(x => exn(x));
      base.t = base.t || day.n;
    } else {
      const its = ($('#caEx').value || '').split('\n').map(calExLine).filter(Boolean);
      if (!its.length) return toast('Write at least one exercise, or pick a workout.');
      base.its = its;
      base.ex = its.map(x => x.name);
      base.t = base.t || 'Workout';
    }
    base.src = v;
  } else if (k === 'cardio') {
    base.ty = calPicked('ty')[0] || 'walk';
    base.min = clamp(r0(num($('#caMin').value)), 0, 600);
    base.tg = ($('#caTg').value || '').trim();
  } else if (k === 'stat') {
    const p = calPicked('st');
    if (!p.length) return toast('Choose what to take.');
    base.w = p.includes('w') ? 1 : 0;
    base.m = p.filter(x => x !== 'w');
  } else if (k === 'photo') {
    base.p = calPicked('ph');
    if (!base.p.length) return toast('Choose at least one pose.');
  } else if (k === 'form') {
    const v = /** @type {HTMLSelectElement} */ ($('#caF')).value,
      f = v.startsWith('f:') ? (FORMS || []).find(x => x.id === v.slice(2)) : FORM_STARTERS[v.slice(2)];
    if (!f || !(f.qs || []).length) return toast('That form has no questions yet.');
    base.f = { id: v.startsWith('f:') ? f.id : v.slice(2), title: f.title, qs: f.qs.map(qNorm) };
  } else if (k === 'lesson') {
    const sel = /** @type {HTMLSelectElement} */ ($('#caL'));
    if (!sel) return toast('Add something to your Library first.');
    const li = (LIB.items || []).find(x => x.id === sel.value);
    if (!li) return;
    base.iid = li.id;
    base.t = base.t || li.title;
  }
  if (!base.t) delete base.t;
  if (!base.n) delete base.n;
  const rep = ed.id ? 'once' : calPicked('rep')[0] || 'once',
    dates = repeatDates(d, /** @type {any} */ (rep), num($('#caN') ? $('#caN').value : 1) || 1);
  let list = (recOf(c.id).cal || []).filter(x => x.id !== ed.id);
  if (k === 'form') {
    const clash = dates.find(x => list.some(y => y.k === 'form' && y.d === x));
    if (clash) return toast('There is already a form on ' + longDate(clash) + '. One form a day.');
  }
  const made = ed.id
    ? [calClean({ ...base, id: ed.id, d, g: (calItem(c, ed.id) || {}).g })]
    : calMake(base, dates, newId);
  if (!made.length || !made[0]) return toast('That could not be added.');
  list = list.concat(made);
  const go = $('#caGo');
  go.disabled = true;
  if (k === 'lesson' && c.kind === 'live') await calLessonReach(c, base.iid);
  if (!(await calPut(c, list))) return void (go.disabled = false);
  CAL_ED = null;
  closeSheet();
  toast(
    ed.id
      ? 'Changed.'
      : made.length > 1
        ? made.length +
          ' added, ' +
          niceDate(made[0].d).toLowerCase() +
          ' to ' +
          niceDate(made[made.length - 1].d).toLowerCase() +
          '.'
        : 'Added to ' + longDate(d) + '.',
  );
};
/* a lesson on a day must reach the client: send the library item to them if it has not gone yet */
async function calLessonReach(c, iid) {
  const it = (LIB.items || []).find(x => x.id === iid);
  if (!it || it.to_all || libSend(it, c)) return;
  try {
    const api = await cgApi();
    await api.itemSend(iid, [c.link]);
    LIB.sends = await api.itemSends();
  } catch (e) {}
}

/* one item, for the coach: what it is, how it stands, and what can be done with it */
/* what one item on a day holds: its pills and detail, and the coach's buttons. In a sheet (A.calIt), or in
   place under its row on the Calendar section (inl, calInHtml in 08vq-clientplus.js) */
function calItParts(c, id, inl) {
  const D = cvData(c),
    it = calItemsOf(c, D).find(x => x.id === id);
  if (!it) return null;
  const r = calRespOf(c, D)[id],
    st = calState(it, r, today()),
    can = calCan(c, D),
    own = c.kind !== 'live',
    sub = calSub(it),
    li = it.k === 'lesson' ? (LIB.items || []).find(x => x.id === it.iid) : null;
  const detail =
    it.k === 'workout' && (it.its || []).length
      ? `<div class="list">${it.its.map(x => `<div class="res" style="cursor:default"><span class="n">${esc(x.name || exn(x))}</span><span class="k"></span><span class="s">${x.sets} × ${esc(x.reps)}</span></div>`).join('')}</div>`
      : it.k === 'form'
        ? `<div class="card" style="padding:6px 14px">${it.f.qs
            .slice(0, 8)
            .map(q => `<p class="small" style="padding:4px 0">${esc(q.t)}</p>`)
            .join('')}${it.f.qs.length > 8 ? `<p class="tiny muted">and ${it.f.qs.length - 8} more</p>` : ''}</div>`
        : sub
          ? `<p class="small">${esc(sub)}</p>`
          : '';
  const phMove = calPhone() && (inl || $('#cvCal.cal-ph'));
  return {
    title: it.t,
    body: `<div class="row" style="flex-wrap:wrap;gap:6px"><span class="pill">${CAL_KINDS[it.k].n}</span>${inl ? '' : `<span class="pill gold">${longDate(it.d)}</span>`}${st !== 'later' ? `<span class="pill ${st === 'done' ? 'good' : st === 'missed' || st === 'no' ? 'bad' : ''}">${esc(CAL_ST[st](r))}</span>` : ''}${it.g ? '<span class="pill">Repeats</span>' : ''}</div>
    ${detail}${li ? `<p class="small muted">From your Library: ${esc(li.title)}</p>` : it.k === 'lesson' && c.kind === 'sample' ? '<p class="small muted">A sample lesson.</p>' : ''}${it.n ? `<p class="small"><span class="muted">Your note:</span> ${esc(it.n)}</p>` : ''}
    ${r && r.done ? `<p class="tiny muted">${r.by === 'h' ? 'They ticked it off' : 'It ticked itself off from what they logged'}${r.done > 1 ? ', ' + niceDate(dkey(new Date(r.done))).toLowerCase() : ''}.</p>` : ''}
    ${can && it.d >= today() && phMove ? `<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-act="calPhMove" data-id="${esc(id)}">${ic('swap')} Move</button><button class="btn sm ghost" data-act="calPhMove" data-id="${esc(id)}" data-copy="1">${ic('copy')} Copy to another day</button></div>` : can && it.d >= today() ? `<div class="f">Move to<div class="row" style="gap:8px"><input class="inp" type="date" id="caMv" value="${it.d}" min="${today()}" style="flex:1"><button class="btn sm ghost" data-act="calMv" data-id="${esc(id)}">Move</button><button class="btn sm ghost" data-act="calMv" data-id="${esc(id)}" data-copy="1">Copy</button></div></div>` : ''}`,
    foot: can
      ? `${own ? `<button class="btn ${inl ? 'sm ' : ''}ghost" style="width:auto" data-act="calOwnTick" data-id="${esc(id)}">${st === 'done' ? 'Not done' : 'Mark as done'}</button>` : ''}${it.g ? `<button class="btn ${inl ? 'sm ' : ''}ghost" style="width:auto" data-act="calDel" data-id="${esc(id)}" data-all="1">Remove the rest</button>` : ''}<button class="btn ${inl ? 'sm ' : ''}ghost" style="width:auto;color:var(--bad)" data-act="calDel" data-id="${esc(id)}">Remove</button>${it.d >= today() && st !== 'done' ? `<button class="btn ${inl ? 'sm' : ''}" style="width:auto" data-act="calChange" data-id="${esc(id)}">Change</button>` : ''}`
      : '',
  };
}
A.calIt = ({ id }) => {
  const c = getClient(CC),
    p = c && calItParts(c, id, false);
  if (!p) return;
  openSheet(
    `${sh(p.title)}<div class="sheet-b">${p.body}
    </div>${p.foot ? `<div class="sheet-f">${p.foot}</div>` : ''}`,
    true,
  );
};
A.calChange = ({ id }) => {
  const c = getClient(CC),
    it = c && calItem(c, id);
  if (!it) return;
  calShut();
  CAL_ED = { cid: c.id, d: it.d < today() ? today() : it.d, k: it.k, id };
  calEdDraw();
};
A.calDel = async ({ id, all }) => {
  const c = getClient(CC),
    it = c && calItem(c, id);
  if (!it) return;
  const list = recOf(c.id).cal || [],
    gone = all ? list.filter(x => x.id === id || (x.g && x.g === it.g && x.d >= it.d)) : [it];
  if (
    !(await calPut(
      c,
      list.filter(x => !gone.includes(x)),
    ))
  )
    return;
  calShut();
  toast(gone.length > 1 ? gone.length + ' removed.' : 'Removed.');
};
A.calMv = async ({ id, copy }) => {
  const to = $('#caMv') && $('#caMv').value;
  if (!(await calMoveTo(id, to, !!copy))) return;
  calShut();
};
async function calMoveTo(id, to, copy) {
  const c = getClient(CC);
  if (!c || !calCan(c, cvData(c))) return false;
  const it = calItem(c, id);
  if (!it || !/^\d{4}-\d\d-\d\d$/.test(to || '')) return false;
  if (to < today()) return (toast('Move it to today or a day after.'), false);
  if (to === it.d && !copy) return true;
  const list = recOf(c.id).cal || [];
  if (it.k === 'form' && list.some(y => y.k === 'form' && y.d === to && y.id !== id))
    return (toast('There is already a form on ' + longDate(to) + '.'), false);
  if (!(await calPut(c, calMove(list, id, to, { copy, mkId: newId })))) return false;
  toast((copy ? 'Copied to ' : 'Moved to ') + longDate(to) + '.');
  return true;
}
/* for a client tracked by hand or a sample: the coach ticks it */
A.calOwnTick = ({ id }) => {
  const c = getClient(CC);
  if (!c || c.kind === 'live') return;
  const rec = recOf(c.id),
    D = cvData(c),
    done = calState(calItem(c, id), calRespOf(c, D)[id], today()) === 'done';
  rec.calr = { ...(rec.calr || {}), [id]: done ? { no: 0, done: 0 } : { done: Date.now(), by: 'h' } };
  saveCO();
  calShut();
  renderClient();
};
A.calCopyWk = ({ w }) => {
  const c = getClient(CC);
  if (!c) return;
  openSheet(
    `${sh('Copy the week of ' + wkDate(w))}<div class="sheet-b"><p class="small">Everything you set for ${esc(cvData(c).first)} that week, copied to the weeks after it. Their own plan and what they logged stay as they are.</p><label class="f">How many weeks after<input class="inp" id="caWk" inputmode="numeric" value="1"></label></div><div class="sheet-f"><button class="btn" data-act="calCopyGo" data-w="${w}">Copy</button></div>`,
  );
};
A.calCopyGo = async ({ w }) => {
  const c = getClient(CC);
  if (!c) return;
  const n = clamp(r0(num($('#caWk').value)), 1, 12),
    before = (recOf(c.id).cal || []).length,
    // only the copies, and of those only days still to come: days gone by in the list must not shift the count
    added = calCopyWeek(recOf(c.id).cal || [], w, n, newId)
      .slice(before)
      .filter(x => x.d >= today());
  if (!(await calPut(c, (recOf(c.id).cal || []).concat(added)))) return;
  closeSheet();
  toast('Copied to the next ' + (n === 1 ? 'week.' : n + ' weeks.'));
};

/* dragging on a computer (an item onto another day moves it; with Ctrl or Option held it is copied) goes through
   the calendar's one set of drag listeners in 08vj-calendar.js, which call calMoveTo for an item */
/* a day drawn as a tile is not a button element (so what is on it can be dragged): Enter and Space open it */
document.addEventListener('keydown', e => {
  const el = /** @type {HTMLElement} */ (e.target);
  if (
    (e.key === 'Enter' || e.key === ' ') &&
    el.getAttribute &&
    el.getAttribute('role') === 'button' &&
    el.dataset.act
  ) {
    e.preventDefault();
    el.click();
  }
});

/* ---------- a sample client's month: invented on this device, sent to nobody ---------- */
function calSampleEnsure(c, rec) {
  if (c.kind !== 'sample' || rec.calS) return rec;
  const tk = today(),
    w0 = weekStart(tk),
    out = [];
  for (let i = -14; i < 28; i++) {
    const d = addDays(w0, i),
      wd = wdOf(d);
    if (wd === 1 || wd === 3) out.push({ k: 'cardio', ty: 'walk', min: 30, tg: 'Brisk, after dinner', d });
    if (wd === 0) out.push({ k: 'stat', w: 1, ...(i % 14 === 0 ? { m: ['Waist', 'Hips'] } : {}), d });
    if (wd === 6 && i % 14 === 6) out.push({ k: 'photo', p: ['front', 'side', 'back'], d });
    if (wd === 2 && i >= -7 && i < 21)
      out.push({
        k: 'lesson',
        iid: 'sample',
        t: ['Protein at every meal', 'Sleep and hunger', 'Eating out without the guilt', 'Steps over the weekend'][
          ((i + 7) / 7) | 0
        ],
        d,
      });
  }
  rec.cal = calTrim(
    out.map(x => ({ ...x, id: newId() })),
    tk,
  );
  rec.calS = 1;
  saveCO();
  return rec;
}
/* a sample client did most of what was set: three in four, the same each time the page is drawn */
function calSampleResp(rec) {
  const tk = today(),
    out = {};
  for (const x of rec.cal || []) {
    if (x.d >= tk) continue;
    const h = [...x.id].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
    if (h % 4)
      out[x.id] = { done: pdate(x.d).getTime() + 18 * 36e5, by: x.k === 'lesson' || x.k === 'photo' ? 'h' : 'a' };
    else if (h % 8 === 4) out[x.id] = { no: 'Away with work' };
  }
  return out;
}

/* ---------- the client's side ---------- */
/* what the coach has put on my days */
function calMine() {
  if (typeof coached !== 'function' || !coached()) return [];
  const pk = typeof pkgCalMine === 'function' ? pkgCalMine() : []; // a package's workouts, cardio, stats and photos
  return calTrim([...(((P.co || {}).cal || {}).list || []), ...pk], today());
}
/* what I logged on a day, as calAuto reads it */
function calFactsOn(k, it) {
  const sess = TR.sess.filter(s => s.d === k && s.kind !== 'rehab'),
    m = (P.meas || []).find(x => x.d === k),
    r = (P.calResp || {})[it.id];
  return {
    sess: sess.map(s => s.n),
    // activities in the diary that day, leaving out sessions trained in Ember (a weights session is not cardio)
    acts: (P.xlog || []).filter(x => x.d === k && !sess.some(s => s.n === x.n)),
    kg: (P.wts || []).some(w => w.d === k),
    meas: m ? Object.keys(m.v || {}) : [],
    photo: (PHO.list || []).some(p => p.d === k),
    form: !!(r && r.sent),
    lesson: !!(it.k === 'lesson' && r && r.opened),
  };
}
/* tick off what was logged, over the last week; true when anything changed */
function calSweep() {
  const tk = today(),
    from = addDays(tk, -7),
    resp = P.calResp || {};
  let ch = false;
  for (const it of calMine()) {
    if (it.d < from || it.d > tk) continue;
    const r = resp[it.id];
    if (r && (r.done || r.no)) continue;
    if (calAuto(it, calFactsOn(it.d, it))) {
      resp[it.id] = { ...(r || {}), done: Date.now(), by: 'a' };
      ch = true;
    }
  }
  if (ch) {
    P.calResp = calRespKeep(resp);
    saveProfile();
    lastPub = 0;
    setTimeout(cgPublish, 0);
  }
  return ch;
}
/* the answers kept on the device: for items still on the list, plus what the app needs to know (sent, opened) */
function calRespKeep(resp) {
  const ids = new Set(calMine().map(x => x.id));
  return Object.fromEntries(Object.entries(resp).filter(([id]) => ids.has(id)));
}
function calSetResp(id, r) {
  P.calResp = calRespKeep({ ...(P.calResp || {}), [id]: { ...((P.calResp || {})[id] || {}), ...r } });
  saveProfile();
  lastPub = 0;
  cgPublish();
}
/* the day's items as rows of a list: for the "To do today" list where there is one, or the card below */
function calTodayRows(k) {
  const tk = today();
  return calOn(calMine(), k).map(it => {
    const r = (P.calResp || {})[it.id],
      st = calState(it, r, tk);
    return {
      kind: 'calendar',
      ck: it.k,
      icon: CAL_KINDS[it.k].ic,
      title: it.t,
      sub: st === 'no' ? CAL_ST.no(r) : calSub(it) || CAL_KINDS[it.k].n,
      done: st === 'done',
      st,
      act: 'calGo',
      data: { id: it.id },
      go: true, // the row opens the item
      self: true, // and it ticks itself off from what is logged
    };
  });
}
let calTodoOn = false;
/* "From your coach today" on Today: drawn here until the shared to-do list takes the rows */
function calTodayCard() {
  if (!calMine().length) return '';
  calSweep();
  try {
    // the shared "To do today" list (the habits work) takes the rows once it is there
    // eslint-disable-next-line no-undef
    if (typeof todoFrom === 'function') {
      // eslint-disable-next-line no-undef
      if (!calTodoOn) todoFrom('calendar', calTodayRows);
      calTodoOn = true;
      return '';
    }
  } catch (e) {}
  if (S.date > today()) return '';
  const rows = calTodayRows(S.date);
  if (!rows.length) return '';
  if (rows.some(r => r.ck === 'photo') && !PHO.list && !PHO.busy) loadPhotos();
  const left = rows.filter(r => !r.done && r.st !== 'no').length;
  return `<section class="card stack" id="calToday" style="gap:4px"><div class="between"><div><div class="tiny muted">From your coach, ${esc(CG.coach.coach_name)}</div><h2>${S.date === today() ? 'Today' : longDate(S.date)}</h2></div><span class="pill ${left ? '' : 'good'}">${left ? left + ' to do' : 'All done'}</span></div>${rows
    .map(
      r =>
        `<button class="cal-it co ${r.st} ${r.done ? 'done' : ''}" data-act="calGo" data-id="${esc(r.data.id)}"><span class="cal-ic">${ic(r.done ? 'check' : r.icon)}</span><span class="grow" style="min-width:0"><b style="display:block">${esc(r.title)}</b><small class="muted">${esc(r.sub)}</small></span>${ic('chev-r')}</button>`,
    )
    .join('')}</section>`;
}
/* the day's items in my own calendar, beside my plan */
function calMineOn(k) {
  const tk = today();
  return calOn(calMine(), k).map(it => {
    const r = (P.calResp || {})[it.id],
      st = calState(it, r, tk);
    return {
      type: 'coach',
      ck: it.k,
      cid: it.id,
      t: it.t,
      sub: [st === 'done' || st === 'no' || st === 'missed' ? CAL_ST[st](r) : 'From your coach', calSub(it)]
        .filter(Boolean)
        .join('. '),
      done: st === 'done' ? 1 : 0,
      missed: st === 'missed' ? 1 : 0,
      no: st === 'no' ? 1 : 0,
    };
  });
}

/* one item, for the client: what it is, and doing it */
A.calGo = ({ id }) => {
  const it = calMine().find(x => x.id === id);
  if (!it) return toast('Your coach has taken that one off your calendar.');
  const tk = today(),
    r = (P.calResp || {})[id],
    st = calState(it, r, tk),
    who = esc(CG.coach.coach_name),
    on = it.d === tk;
  const go = {
    workout: [it.its && it.its.length ? 'Start the workout' : '', 'calStartW'],
    cardio: ['Log it', 'calLogX'],
    stat: [it.w ? 'Weigh in' : 'Take measurements', 'calStat'],
    photo: ['Take the photos', 'calPhoto'],
    form: ['Fill it in', 'calForm'],
    lesson: ['Open', 'calLesson'],
  }[it.k];
  const detail =
    it.k === 'workout' && (it.its || []).length
      ? `<div class="list">${it.its.map(x => `<div class="res" style="cursor:default"><span class="n">${esc(x.name || exn(x))}</span><span class="k"></span><span class="s">${x.sets} × ${esc(x.reps)}${x.rest ? ', rest ' + x.rest + ' s' : ''}</span></div>`).join('')}</div>`
      : calSub(it)
        ? `<p class="small">${esc(calSub(it))}</p>`
        : '';
  openSheet(
    `${sh(it.t)}<div class="sheet-b"><div class="row" style="flex-wrap:wrap;gap:6px"><span class="pill">${CAL_KINDS[it.k].n}</span><span class="pill gold">${on ? 'Today' : longDate(it.d)}</span>${st === 'done' || st === 'no' || st === 'missed' ? `<span class="pill ${st === 'done' ? 'good' : 'bad'}">${esc(CAL_ST[st](r))}</span>` : ''}</div>
    ${detail}${it.n ? `<div class="card" style="padding:10px 14px"><div class="tiny muted">From ${who}</div><p class="small">${esc(it.n)}</p></div>` : ''}
    ${it.k === 'photo' ? `<p class="tiny muted">${ic('lock')} Your photos stay private. You choose whether ${who} sees each one.</p>` : ''}
    <p class="tiny muted">${st === 'done' ? '' : it.k === 'form' || it.k === 'lesson' ? 'It ticks itself off when you finish it.' : 'It ticks itself off when you log it, or tick it yourself.'} ${who} sees whether it is done.</p></div>
    <div class="sheet-f">${st !== 'done' ? `<button class="btn ghost" style="width:auto" data-act="calNo" data-id="${esc(id)}">${st === 'no' ? 'I can do it after all' : 'Can’t do it'}</button>` : ''}${it.k !== 'form' ? `<button class="btn ghost" style="width:auto" data-act="calTickMe" data-id="${esc(id)}">${st === 'done' ? 'Not done' : 'Done'}</button>` : ''}${go[0] && st !== 'done' && it.d <= tk ? `<button class="btn ember" style="width:auto" data-act="${go[1]}" data-id="${esc(id)}">${go[0]}</button>` : ''}</div>`,
    true,
  );
};
const calMineItem = id => calMine().find(x => x.id === id);
A.calTickMe = ({ id }) => {
  const r = (P.calResp || {})[id],
    done = !!(r && r.done);
  calSetResp(id, done ? { done: 0, no: 0, by: '' } : { done: Date.now(), by: 'h', no: 0 });
  closeSheet();
  render();
  if (!done) toast('Ticked off. Your coach will see it.', 'good');
};
A.calNo = ({ id }) => {
  const r = (P.calResp || {})[id];
  if (r && r.no) {
    calSetResp(id, { no: 0 });
    closeSheet();
    return render();
  }
  openSheet(
    `${sh('Can’t do it')}<div class="sheet-b"><p class="small">Your coach sees that you can’t, and why if you say. Nothing else changes.</p><label class="f">Why, optional<input class="inp" id="caWhy" maxlength="120" placeholder="Away with work"></label></div><div class="sheet-f"><button class="btn" data-act="calNoGo" data-id="${esc(id)}">Tell my coach</button></div>`,
  );
};
A.calNoGo = ({ id }) => {
  calSetResp(id, { no: ($('#caWhy').value || '').trim().slice(0, 120) || 1, done: 0 });
  closeAll();
  render();
  toast('Your coach will see it.');
};
A.calStartW = ({ id }) => {
  const it = calMineItem(id);
  if (!it || !(it.its || []).length) return;
  closeAll();
  startSession(
    it.t,
    clone(it.its).map(x => ({ ...x, ex: EXS[x.ex] || (TR.cx || {})[x.ex] ? x.ex : x.name || x.ex })),
  );
};
A.calLogX = async ({ id }) => {
  const it = calMineItem(id);
  if (!it) return;
  closeAll();
  await goDate(it.d);
  A.addExercise();
  const c = CARDIO[it.ty] || CARDIO.other,
    n = $('#exName'),
    sel = $('#exAct');
  if (n) n.value = c.n + (it.min ? ', ' + it.min + ' minutes' : '');
  // the sheet opens on the person's usual activity: set it to what the coach asked for, and for how long
  if (sel) {
    const hit = it.ty && it.ty !== 'other' ? SPORTS.find(s => c.re.test(s[0])) : null;
    sel.value = hit ? hit[0] : '__other';
    if (!hit && $('#exOther')) $('#exOther').value = it.t || c.n;
    if (it.min && $('#exMin')) $('#exMin').value = it.min;
    exUpdate();
  }
};
A.calStat = ({ id }) => {
  const it = calMineItem(id);
  if (!it) return;
  closeAll();
  if (it.w) A.addWeight();
  else A.measSheet();
};
A.calPhoto = ({ id }) => {
  const it = calMineItem(id);
  if (!it) return;
  closeAll();
  A.phAdd({});
  PHO.pend.pose = it.p[0];
};
A.calLesson = ({ id }) => {
  const it = calMineItem(id);
  if (!it) return;
  if (!(CG.lib || []).some(x => x.id === it.iid))
    return toast('That lesson has not reached this device yet. Try again in a moment.');
  closeAll();
  calSetResp(id, { opened: 1 });
  calSweep();
  A.libOpen({ id: it.iid });
};
/* a form on a day: answered here, sent like any other form */
let CAL_FILL = null;
const calDraftOf = it => ({ kind: 'cal', form: it.f, week: it.id }); // its answers are kept as a check-in's are
A.calForm = ({ id }) => {
  const it = calMineItem(id);
  if (!it) return;
  CAL_FILL = it;
  closeAll();
  openSheet(
    `${sh(it.f.title + ' for ' + CG.coach.coach_name)}<div class="sheet-b">${formFields(it.f.qs, 'caA')}<p class="tiny muted">Your answers go to your coach and to nobody else.</p></div><div class="sheet-f"><button class="btn ember" data-act="calFormSend" id="caFGo">Send to ${esc(CG.coach.coach_name)}</button></div>`,
    true,
  );
  const kept = guided() && fmDraftGet(calDraftOf(it));
  if (kept) fmFill(it.f.qs, 'caA', kept.v);
};
A.calFormSend = async () => {
  const it = CAL_FILL;
  if (!it) return;
  const { answers, missing } = formRead(it.f.qs, 'caA');
  if (missing) return toast('Please answer: ' + missing);
  if (!answers.some(x => x.a)) return toast('Answer at least one question first.');
  const go = $('#caFGo');
  go.disabled = true;
  try {
    await (await cgApi()).checkinSend(it.d, answers, {}, 'form', it.f.title);
    const cm = answers.filter(a => a.cm);
    if (cm.length) measAdd(Object.fromEntries(cm.map(a => [a.q.slice(0, 24), a.cm])));
    calSetResp(it.id, { sent: 1, done: Date.now(), by: 'a' });
    clearTimeout(fmKeepT);
    fmDraftDrop(calDraftOf(it));
    CAL_FILL = null;
    closeAll();
    render();
    toast('Sent to your coach.', 'good');
  } catch (e) {
    go.disabled = false;
    toast(e && e.code === 'already_answered' ? 'Your coach has already replied to this one.' : cgWhy(e));
  }
};
