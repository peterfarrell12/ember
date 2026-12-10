/* ================= your own check-ins (plan "Check-ins for everyone", part C, Peter's approval of
   10 December 2026: https://claude.ai/artifact/XaTWjeRubpNq1RdKFJ1azK) =================
   Questions a person asks themselves on a schedule of their own: a page under More (tab `myck`), a row in To do
   today when one is due, a Check-ins view under Progress, and in the phone app a reminder at the chosen time that
   says only that it is ready. The rules are in myck.js and the schedules in cksched.js.
   What must hold: the check-ins and their answers are a document of their own (Store `meta` `myck`), never copied
   into the profile or a day, so they are not in what a coach is sent, the widgets, a squad, a group or the usage
   counts. They stay private with a coach too (Peter's decision 2). Ember AI is asked only on a tap ("Describe it"
   drafts one; "Read my last month" reads the person's own answers) and is told only the person's words and
   answers, never a figure pulled in from the diary or a watch (decision 3). With an account only. */

let MCK = { v: 1, list: [], ans: [] };
async function mckLoad() {
  try {
    MCK = mckDoc(await Store.get('meta', 'myck'));
  } catch (e) {
    MCK = mckDoc(null);
  }
}
const mckSave = () => Store.put('meta', 'myck', MCK);
const mckOn = () => guided() && navNew();
const mckGet = id => MCK.list.find(c => c.id === id);
const MCK_PRIVATE =
  'Your check-ins stay with you. They are not sent to your coach, and Ember AI reads them only when you ask it to.';
const MCK_V = { id: '', cmp: [] }; // the check-in open on its page, and two dates chosen to compare

/* where one stands, in a few words */
function mckWhen(c) {
  const st = mckState(c, MCK.ans, today(), nowHm()),
    day = d =>
      d === today()
        ? 'today'
        : d === addDays(today(), 1)
          ? 'tomorrow'
          : CK_DAYS[wdOf(d)] + ' ' + inDate(d).replace(/^\w+ /, '');
  if (st.k === 'due') return { k: 'due', t: st.d === today() ? 'Ready now' : 'Waiting since ' + inDate(st.d), d: st.d };
  if (st.k === 'done')
    return { k: 'done', t: st.d === today() ? 'Done today' : 'Done', sub: st.next ? 'Next ' + day(st.next) : '' };
  return { k: 'next', t: st.d ? 'Next ' + day(st.d) : 'Not scheduled' };
}
/* the figures it pulls in from the person's own diary, for the stretch the check-in covers */
function mckFigures(c) {
  if (!c.pull.length) return [];
  const span = c.s.k === 'day' ? 1 : c.s.k === 'month' ? 30 : 7 * (c.s.every || 1),
    days = Array.from({ length: span }, (_, i) => addDays(today(), i - span)),
    x = pulledIn(
      days.map(d => P.hist[d] || {}),
      TR.sess.filter(s => s.d >= days[0] && s.d <= days[days.length - 1] && s.kind !== 'rehab').length,
      0,
    ),
    w = (() => {
      const ws = (P.wts || []).filter(r => r.d >= addDays(today(), -7));
      return ws.length ? Math.round((ws.reduce((a, r) => a + r.kg, 0) / ws.length) * 10) / 10 : null;
    })(),
    out = [];
  const lab = span === 1 ? ' yesterday' : '';
  for (const k of c.pull) {
    if (k === 'w' && w != null) out.push(['Weight, 7-day average', w + ' kg']);
    if (k === 'k' && x.kcal != null) out.push(['Calories' + (lab || ' a day'), fmt(x.kcal) + ' kcal']);
    if (k === 'st' && x.steps != null) out.push(['Steps' + (lab || ' a day'), fmt(x.steps)]);
    if (k === 'sl' && x.sleep != null) out.push(['Sleep' + (lab ? ' last night' : ' a night'), sleepTxt(x.sleep)]);
    if (k === 'tr') out.push(['Sessions done', String(x.sess)]);
  }
  return out;
}

/* ---------- the page ---------- */
function viewMyCk() {
  const c = MCK_V.id && mckGet(MCK_V.id);
  if (c) return mckPage(c);
  MCK_V.id = '';
  const rows = MCK.list
    .map(c => {
      const w = mckWhen(c),
        run = mckRun(c, MCK.ans, today());
      return `<div class="mck-r"><button class="mck-o" data-act="mckOpen" data-id="${c.id}"><span class="grow" style="min-width:0"><b>${esc(c.title)}</b><small class="muted">${esc(schedWords(c.s))} · ${fmPlural(c.qs.length, 'question')}</small>${run > 1 ? `<small class="mck-run">${run} ${c.s.k === 'day' ? 'days' : c.s.k === 'month' ? 'months' : 'times'} in a row</small>` : ''}</span><span class="pill ${w.k === 'due' ? 'gold' : w.k === 'done' ? 'good' : ''}">${esc(w.t)}</span></button>${w.k === 'due' ? `<button class="btn sm ember" data-act="mckAnswer" data-id="${c.id}">Answer</button>` : ''}</div>`;
    })
    .join('');
  const starter = s =>
    `<button class="navrow" data-act="mckNew" data-k="${s.key}"><span class="ni">${ic('edit')}</span><span class="grow"><b>${esc(s.title)}</b><small>${esc(schedWords(s.s))} · about ${s.mins} min</small></span>${ic('plus')}</button>`;
  return `${nvBackHead('Your check-ins', 'you', 'mckHead')}
  <p class="small muted mck-span" style="margin:0 2px 12px">Questions you ask yourself, when you choose. Answers build up here, so you can see how things move.</p>
  ${MCK.list.length ? `<section class="card mck-list" id="mckList">${rows}</section>` : ''}
  <div class="mgrp" id="mckStart"><h3>${MCK.list.length ? 'Start another' : 'Start one'}</h3><div class="card mlist">${MCK_STARTERS.filter(
    x => !MCK.list.some(c => c.title === x.title),
  )
    .map(starter)
    .join('')}
    <button class="navrow" data-act="mckNew" data-k=""><span class="ni">${ic('plus')}</span><span class="grow"><b>From a blank page</b><small>Your own questions and schedule</small></span>${ic('chev-r')}</button>
    ${AI.sample ? `<button class="navrow" data-act="mckAsk"><span class="ni">${ic('spark')}</span><span class="grow"><b>Describe it</b><small>Ember AI drafts the questions for you to change</small></span>${ic('chev-r')}</button>` : ''}</div></div>
  <p class="tiny muted mck-span" style="margin:12px 2px">${MCK_PRIVATE}</p>`;
}
A.mckOpen = ({ id }) => {
  MCK_V.id = id || '';
  MCK_V.cmp = [];
  if (S.tab !== 'myck') return A.tab({ tab: 'myck' });
  render();
  window.scrollTo(0, 0);
};
A.mckList = () => A.mckOpen({ id: '' });

/* one check-in's page: done so many of so many, each number as a line, what changed, the words by date */
function mckPage(c) {
  const st = mckStats(c, MCK.ans, today(), 90),
    w = mckWhen(c),
    mine = mckOf(MCK.ans, c.id),
    run = mckRun(c, MCK.ans, today());
  const lines = st.lines
    .filter(l => l.pts.length)
    .map(
      l =>
        `<section class="card mck-line"><div class="between"><h3>${esc(l.q)}</h3><span class="tiny muted">${l.pts.length} answer${l.pts.length === 1 ? '' : 's'}</span></div>
      <div class="mck-figs"><span>Latest <b class="tn">${l.latest}${l.u ? ' ' + esc(l.u) : ''}</b></span><span>Average <b class="tn">${l.avg}</b></span><span>Best <b class="tn">${l.best}</b></span></div>
      ${miniLine(
        l.pts.map(p => ({ d: p.d, v: p.v })),
        '',
      )}</section>`,
    )
    .join('');
  const changed = st.changed.length
    ? `<section class="card" id="mckChanged"><h3>Since the time before</h3>${st.changed
        .map(
          x =>
            `<div class="mck-ch"><span class="grow">${esc(x.q)}</span><b class="tn">${esc(x.now)}</b><span class="muted small">was ${esc(x.was)}</span></div>`,
        )
        .join('')}</section>`
    : '';
  const words = st.words
    .map(
      w =>
        `<section class="card mck-words"><h3>${esc(w.q)}</h3>${w.list.map(x => `<div class="mck-w"><span class="tiny muted">${esc(inDate(x.d))}</span><p>${esc(x.a)}</p></div>`).join('')}</section>`,
    )
    .join('');
  const pick = mine
    .slice(0, 30)
    .map(
      a =>
        `<button class="chip-b" data-act="mckPick" data-d="${a.d}" aria-pressed="${MCK_V.cmp.includes(a.d)}">${esc(inDate(a.d))}</button>`,
    )
    .join('');
  return `${nvBackHead(esc(c.title), 'myck', 'mckHead', `<button class="icon-btn" data-act="mckEdit" data-id="${c.id}" aria-label="Change this check-in">${ic('edit')}</button>`).replace('data-act="tab" data-tab="myck"', 'data-act="mckList"')}
  <div class="mck-top card" id="mckTop"><div class="grow" style="min-width:0"><b>${esc(schedWords(c.s))}</b><small class="muted" style="display:block">${fmPlural(c.qs.length, 'question')}${c.rem ? ' · reminder on' : ''}${run > 1 ? ' · ' + run + ' in a row' : ''}</small></div>${w.k === 'due' ? `<button class="btn sm ember" data-act="mckAnswer" data-id="${c.id}">Answer now</button>` : `<span class="pill ${w.k === 'done' ? 'good' : ''}">${esc(w.t)}</span>`}</div>
  ${
    st.count
      ? `<div class="mck-sum" id="mckSum"><div><b class="tn">${st.of ? st.done + ' of ' + st.of : st.count}</b><small>${st.of ? 'done, last 90 days' : 'answered'}</small></div><div><b class="tn">${run}</b><small>in a row</small></div>${AI.sample ? `<button class="btn sm ghost" data-act="mckRead" data-id="${c.id}">${ic('spark')} Read my last month</button>` : ''}</div>
  ${changed}${lines}${words}
  ${mine.length > 1 ? `<section class="card" id="mckCmp"><h3>Compare two</h3><p class="tiny muted">Choose two dates.</p><div class="chips">${pick}</div>${MCK_V.cmp.length === 2 ? mckCmpHtml(c) : ''}</section>` : ''}`
      : `<p class="empty mck-span">Nothing answered yet. ${w.k === 'due' ? 'It is ready now.' : esc(w.t) + '.'}</p>`
  }
  <p class="tiny muted mck-span" style="margin:12px 2px">Counted on this device from your own answers. ${MCK_PRIVATE}</p>`;
}
function mckCmpHtml(c) {
  const [d1, d2] = [...MCK_V.cmp].sort(),
    a = mckOf(MCK.ans, c.id).find(x => x.d === d1),
    b = mckOf(MCK.ans, c.id).find(x => x.d === d2);
  return `<div class="mck-cmp"><div class="mck-cr head"><span></span><b>${esc(inDate(d1))}</b><b>${esc(inDate(d2))}</b></div>${mckCompare(
    c,
    a,
    b,
  )
    .map(
      r =>
        `<div class="mck-cr"><span class="muted small">${esc(r.q)}</span><span>${esc(r.a) || '<span class="muted">None</span>'}</span><span>${esc(r.b) || '<span class="muted">None</span>'}</span></div>`,
    )
    .join('')}</div>`;
}
A.mckPick = ({ d }) => {
  const at = MCK_V.cmp.indexOf(d);
  if (at >= 0) MCK_V.cmp.splice(at, 1);
  else MCK_V.cmp = [...MCK_V.cmp, d].slice(-2);
  render();
};

/* ---------- making and changing one ---------- */
let MCE = null; // the check-in being written
const MCK_OFTEN = [
  ['day', 'Every day'],
  ['days', 'Days I choose'],
  ['1', 'Every week'],
  ['2', 'Every two weeks'],
  ['4', 'Every four weeks'],
  ['mo', 'Every month'],
];
const mckOftenOf = s =>
  s.k === 'day' ? (s.days.length === 7 ? 'day' : 'days') : s.k === 'month' ? 'mo' : String(s.every || 1);
A.mckNew = ({ k } = {}) => {
  if (MCK.list.length >= MCK_MAX) return toast(`You can keep ${MCK_MAX} check-ins. Remove one to start another.`);
  const s = MCK_STARTERS.find(x => x.key === k);
  MCE = mckClean(
    s
      ? { title: s.title, qs: s.qs, s: s.s, pull: s.pull, rem: false }
      : { title: '', qs: [{ t: '', k: 'scale5' }], s: { k: 'week', every: 1, wd: 6, tm: '19:00' } },
  );
  if (!s) MCE.qs = [{ t: '', k: 'scale5' }];
  MCE.isNew = 1;
  mckEditOpen();
};
A.mckEdit = ({ id }) => {
  const c = mckGet(id);
  if (!c) return;
  MCE = clone(c);
  mckEditOpen();
};
function mckEditOpen() {
  openSheet(
    `${sh(MCE.isNew ? 'New check-in' : 'Change ' + esc(MCE.title))}<div class="sheet-b" id="mckEd">${MCE.ai ? `<div class="banner" id="mckAi">${ic('spark')}<span>Drafted by Ember AI · not saved. Change anything before you save.</span></div>` : ''}<div id="mckEdB">${mckEditBody()}</div></div>
    <div class="sheet-f">${MCE.isNew ? '' : `<button class="btn ghost" data-act="mckDel" style="width:auto">Remove</button>`}<button class="btn ember" data-act="mckEdSave" id="mckGo">Save</button></div>`,
    true,
  );
}
function mckEditBody() {
  const s = MCE.s,
    often = mckOftenOf(s),
    num = MCE.qs.map((q, i) => ({ q, i })).filter(({ q }) => /^(num|scale|scale5)$/.test(q.k));
  return `<label class="f">Name<input class="inp" id="mkTitle" maxlength="60" value="${esc(MCE.title)}" placeholder="Weekly review"></label>
  <div class="stack mck-qs" style="gap:8px"><span class="small b">Questions</span>${MCE.qs
    .map(
      (q, i) =>
        `<div class="mck-q"><input class="inp" id="mkQ${i}" maxlength="140" value="${esc(q.t)}" placeholder="Your question" aria-label="Question ${i + 1}"><select class="inp" id="mkK${i}" data-on="mckKind" aria-label="Kind of answer">${Object.entries(
          MCK_KINDS,
        )
          .map(([k, l]) => `<option value="${k}" ${k === q.k ? 'selected' : ''}>${l}</option>`)
          .join(
            '',
          )}</select><button class="icon-btn" data-act="mckQDel" data-i="${i}" aria-label="Remove question ${i + 1}">${ic('x')}</button></div>`,
    )
    .join('')}
  ${MCE.qs.length < MCK_MAX_Q ? `<button class="link" data-act="mckQAdd" style="align-self:flex-start">${ic('plus')} Add a question</button>` : ''}</div>
  <div class="two"><label class="f">How often<select class="inp" id="mkOften" data-on="mckOften">${MCK_OFTEN.map(([k, l]) => `<option value="${k}" ${k === often ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  ${
    often === 'mo'
      ? `<label class="f">On the<select class="inp" id="mkMd">${Array.from({ length: 28 }, (_, i) => i + 1)
          .map(n => `<option value="${n}" ${n === s.md ? 'selected' : ''}>${nth(n)}</option>`)
          .join('')}<option value="0" ${!s.md ? 'selected' : ''}>Last day of the month</option></select></label>`
      : often === 'day' || often === 'days'
        ? `<label class="f">At<input class="inp" type="time" id="mkTm" value="${s.tm || '07:30'}"></label>`
        : `<label class="f">On<select class="inp" id="mkWd">${CK_DAYS.map((d, i) => `<option value="${i}" ${i === s.wd ? 'selected' : ''}>${d}</option>`).join('')}</select></label>`
  }</div>
  ${often === 'days' ? `<div class="chips mck-days" role="group" aria-label="Which days">${CK_DAYS.map((d, i) => `<button class="chip-b" data-act="ckDay" data-i="${i}" aria-pressed="${(s.days || []).includes(i)}">${d.slice(0, 3)}</button>`).join('')}</div>` : ''}
  ${often === 'day' || often === 'days' ? '' : `<label class="f">At<input class="inp" type="time" id="mkTm" value="${s.tm || '19:00'}"></label>`}
  <button class="chk" id="mkRem" data-act="cgPageOpen" aria-pressed="${MCE.rem}"><span class="tb"></span><span>Remind me</span></button>
  <p class="tiny muted" style="margin-top:-6px">${isNative() ? 'A notification at that time that says only that it is ready, never your answers.' : 'In the phone app, a notification at that time that says only that it is ready. Here, it waits in To do today.'}</p>
  <div class="stack" style="gap:8px"><span class="small b">Pulled in for you</span><div class="chips" id="mkPull">${Object.entries(
    MCK_PULL,
  )
    .map(
      ([k, l]) =>
        `<button class="chip-b" data-act="ckDay" data-k="${k}" aria-pressed="${MCE.pull.includes(k)}">${l}</button>`,
    )
    .join(
      '',
    )}</div><p class="tiny muted">From your own diary, shown at the start and kept with your answers, so you never type what Ember already knows.</p></div>
  ${num.length ? `<label class="f">Lead its page with<select class="inp" id="mkStar"><option value="-1">The first number</option>${num.map(({ q, i }) => `<option value="${i}" ${i === MCE.star ? 'selected' : ''}>${esc(q.t || 'Question ' + (i + 1))}</option>`).join('')}</select></label>` : ''}`;
}
/* what is in the sheet, read back into MCE */
function mckEdKeep() {
  if (!$('#mkTitle')) return;
  MCE.title = $('#mkTitle').value;
  MCE.qs = MCE.qs.map((q, i) => ({
    ...q,
    t: ($('#mkQ' + i) || {}).value ?? q.t,
    k: ($('#mkK' + i) || {}).value || q.k,
  }));
  const often = $('#mkOften').value,
    tm = ($('#mkTm') || {}).value || '';
  if (often === 'day') MCE.s = { k: 'day', days: ALL_DAYS, tm };
  else if (often === 'days')
    MCE.s = {
      k: 'day',
      days: $$('.mck-days .chip-b')
        .filter(b => b.getAttribute('aria-pressed') === 'true')
        .map(b => +b.dataset.i),
      tm,
    };
  else if (often === 'mo') MCE.s = { k: 'month', md: +(($('#mkMd') || {}).value || 0), tm };
  else MCE.s = { k: 'week', every: +often, wd: +(($('#mkWd') || {}).value || 0), tm, from: today() };
  MCE.rem = $('#mkRem').getAttribute('aria-pressed') === 'true';
  MCE.pull = $$('#mkPull .chip-b')
    .filter(b => b.getAttribute('aria-pressed') === 'true')
    .map(b => b.dataset.k);
  MCE.star = $('#mkStar') ? +$('#mkStar').value : -1;
}
const mckEdDraw = () => {
  $('#mckEdB').innerHTML = mckEditBody();
};
I.mckOften = () => {
  const was = mckOftenOf(MCE.s);
  mckEdKeep();
  const now = $('#mkOften').value;
  // a change between "every day" and "days I choose" starts from the days there are
  if (now === 'days' && was !== 'days') MCE.s = { k: 'day', days: [0, 1, 2, 3, 4], tm: MCE.s.tm || '07:30' };
  if (now === 'day') MCE.s = { k: 'day', days: ALL_DAYS, tm: MCE.s.tm || '07:30' };
  if (now === 'mo' && MCE.s.k !== 'month') MCE.s = { k: 'month', md: 0, tm: MCE.s.tm || '19:00' };
  if (/^[124]$/.test(now) && MCE.s.k !== 'week') MCE.s = { k: 'week', every: +now, wd: 6, tm: MCE.s.tm || '19:00' };
  mckEdDraw();
};
I.mckKind = () => {
  mckEdKeep();
  mckEdDraw();
};
A.mckQAdd = () => {
  mckEdKeep();
  if (MCE.qs.length >= MCK_MAX_Q) return;
  MCE.qs.push({ t: '', k: 'scale5' });
  mckEdDraw();
  const f = $('#mkQ' + (MCE.qs.length - 1));
  if (f) f.focus();
};
A.mckQDel = ({ i }) => {
  mckEdKeep();
  MCE.qs.splice(+i, 1);
  if (MCE.star === +i) MCE.star = -1;
  else if (MCE.star > +i) MCE.star--;
  mckEdDraw();
};
A.mckEdSave = () => {
  mckEdKeep();
  if (!MCE.title.trim()) return toast('Give it a name.');
  const c = mckClean({ ...MCE, at: MCE.at || new Date().toISOString(), on: MCE.on || today() });
  if (!c.qs.length) return toast('Add at least one question.');
  if (c.qs.length < MCE.qs.filter(q => q.t.trim()).length) return toast('Each question needs some words.');
  if (MCE.s.k === 'day' && !(MCE.s.days || []).length) return toast('Choose at least one day.');
  const at = MCK.list.findIndex(x => x.id === c.id);
  if (at >= 0) MCK.list[at] = c;
  else MCK.list.push(c);
  mckSave();
  closeSheet();
  if (typeof remSync === 'function') remSync();
  MCK_V.id = c.id;
  if (S.tab !== 'myck') A.tab({ tab: 'myck' });
  else render();
  toast(MCE.isNew ? `${c.title} set. ${schedWords(c.s)}.` : 'Saved.', 'good');
  MCE = null;
};
A.mckDel = (_, el) => {
  const c = mckGet(MCE && MCE.id);
  if (!c) return closeSheet();
  if (el && el.dataset.sure !== '1') {
    el.dataset.sure = '1';
    el.textContent = 'Tap again to remove';
    toast('Its answers go with it.');
    return;
  }
  MCK.list = MCK.list.filter(x => x.id !== c.id);
  MCK.ans = MCK.ans.filter(a => a.ck !== c.id);
  mckSave();
  closeSheet();
  MCK_V.id = '';
  if (typeof remSync === 'function') remSync();
  render();
  toast(c.title + ' removed, with its answers.');
};

/* ---------- Describe it: Ember AI drafts the questions, on a tap ---------- */
A.mckAsk = () => {
  if (!AI.sample) return;
  openSheet(
    `${sh('Describe your check-in')}<div class="sheet-b"><label class="f">What it is for<textarea class="inp" id="mkAsk" rows="4" maxlength="400" placeholder="A quick evening check on how training and food went, and whether I stuck to my bedtime."></textarea></label><p class="tiny muted">Ember AI drafts the questions from your words alone. Nothing from your diary is sent, and it counts as one of your requests for the day. You choose the schedule after.</p></div>
    <div class="sheet-f"><button class="btn ember" data-act="mckAskGo" id="mkAskGo">Draft it</button></div>`,
  );
};
A.mckAskGo = async () => {
  const ask = ($('#mkAsk').value || '').trim();
  if (ask.length < 8) return toast('Say a little more about what it is for.');
  const go = $('#mkAskGo');
  go.disabled = true;
  go.textContent = 'Drafting...';
  let got;
  try {
    got = formDraftCheck(await AI.sample.json(['myck_draft', { ask: ask.slice(0, 400) }], { cache: false }), MCK_MAX_Q);
    if (!got) throw Object.assign(new Error('nothing usable'), { code: 'invalid_json' });
  } catch (e) {
    if ($('#mkAskGo')) {
      go.disabled = false;
      go.textContent = 'Draft it';
    }
    return toast(aiError(e));
  }
  closeSheet();
  const qs = got.qs.map(q => ({ ...q, k: MCK_KINDS[q.k] ? q.k : q.k === 'one' || q.k === 'many' ? 'text' : 'long' }));
  MCE = mckClean({
    title: got.title,
    qs,
    s: /\b(day|daily|morning|evening|night)\b/i.test(ask)
      ? { k: 'day', days: ALL_DAYS, tm: '20:00' }
      : { k: 'week', every: 1, wd: 6, tm: '19:00' },
  });
  MCE.isNew = 1;
  MCE.ai = 1;
  mckEditOpen();
};

/* ---------- Read my last month: Ember AI reads the person's own answers, on a tap ---------- */
A.mckRead = async ({ id }) => {
  const c = mckGet(id);
  if (!c || !AI.sample) return;
  const lines = mckReadLines(c, MCK.ans, today(), 31);
  if (!lines) return toast('Nothing answered in the last month yet.');
  openSheet(
    `${sh('Your last month')}<div class="sheet-b" id="mckReadB"><p class="small muted">Ember AI is reading your answers to ${esc(c.title)}...</p></div>`,
  );
  try {
    const r = await AI.sample.json(['myck_read', { title: c.title.slice(0, 60), answers: lines }], { cache: false }),
      read = String((r && r.read) || '').slice(0, 900),
      notice = (Array.isArray(r && r.notice) ? r.notice : []).map(x => String(x).slice(0, 200)).slice(0, 3);
    if (!read) throw Object.assign(new Error('nothing usable'), { code: 'invalid_json' });
    if ($('#mckReadB'))
      $('#mckReadB').innerHTML =
        `<p>${esc(read)}</p>${notice.length ? `<ul class="mck-notice">${notice.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}<p class="tiny muted">Written by Ember AI from your answers only, not from your diary. It is general, not advice about your health, and it is not kept.</p>`;
  } catch (e) {
    if ($('#mckReadB')) $('#mckReadB').innerHTML = `<p class="small">${esc(aiError(e))}</p>`;
  }
};

/* ---------- answering: one question a screen, as a coach's form is answered ---------- */
A.mckAnswer = ({ id }) => {
  const c = mckGet(id);
  if (!c) return;
  const st = mckState(c, MCK.ans, today(), nowHm()),
    d = st.k === 'due' ? st.d : today(),
    figs = mckFigures(c),
    qs = c.qs.map(q => ({ ...q, r: 0 }));
  FILL = { kind: 'mine', id: c.id, week: d, form: { title: c.title, qs }, figs };
  const draft = fmDraftGet(FILL),
    step = stepForm(qs.length, fmPhone());
  openSheet(
    `${sh(esc(c.title))}<div class="sheet-b">${draft ? `<div class="banner" id="fmPicked">${ic('edit')}<span>Picking up where you left off. <button class="link" data-act="fmRestart">Start again</button></span></div>` : ''}${step ? `<div class="fm-prog" id="fmProg"><span class="tiny muted" id="fmStepN"></span><span class="bar"><i id="fmStepBar"></i></span></div>` : ''}${figs.length ? `<div class="card" id="fmFig" style="padding:6px 14px"><div class="tiny muted" style="padding-top:6px">Pulled in for you, from your own diary</div>${ckFigureRows(figs)}</div>` : ''}
    ${formFields(qs, 'ckA', step)}
    <p class="tiny muted">${d === today() ? '' : 'For ' + esc(inDate(d)) + '. '}${MCK_PRIVATE}</p></div>
    <div class="sheet-f">${step ? `<button class="btn ghost" data-act="fmPrev" id="fmBack" style="width:auto">${ic('chev-l')} Back</button><button class="btn ghost" data-act="fmLater" id="fmLater">Finish later</button><button class="btn ember" data-act="fmNext" id="ckGo">Next</button>` : `<button class="btn ghost" data-act="fmLater" id="fmLater">Save and finish later</button><button class="btn ember" data-act="mckSend" id="ckGo">Save</button>`}</div>`,
    true,
  );
  FST = step ? { i: 0, qs, pre: 'ckA', end: 'Save', send: 'mckSend' } : null;
  if (draft) fmFill(qs, 'ckA', draft.v);
  if (step) fmStep(draft ? Math.min(draft.i || 0, qs.length - 1) : 0);
};
A.mckSend = () => {
  const d = FILL;
  if (!d || d.kind !== 'mine') return;
  const { answers } = formRead(d.form.qs, 'ckA');
  if (!answers.some(x => x.a)) return toast('Answer at least one question first.');
  MCK.ans = mckKeep([
    {
      ck: d.id,
      d: d.week,
      at: new Date().toISOString(),
      a: answers.filter(x => !x.skip).map(x => ({ q: x.q, a: x.a })),
      f: Object.fromEntries(d.figs || []),
    },
    ...MCK.ans,
  ]);
  mckSave();
  fmDraftDrop(d);
  FILL = null;
  closeAll();
  if (typeof remSync === 'function') remSync();
  render();
  const c = mckGet(d.id),
    run = c ? mckRun(c, MCK.ans, today()) : 0;
  toast(run > 1 ? `Saved. ${run} in a row.` : 'Saved.', 'good', {
    act: 'mckOpen',
    label: 'See it',
    data: { id: d.id },
  });
};

/* ---------- To do today: a check-in of one's own that is ready, and one done today ---------- */
todoFrom('myck', k => {
  if (!mckOn() || k !== today()) return [];
  return MCK.list
    .map(c => {
      const st = mckState(c, MCK.ans, k, nowHm());
      if (st.k === 'due')
        return {
          kind: 'form',
          title: c.title,
          sub: 'Your own check-in · ' + fmPlural(c.qs.length, 'question'),
          done: false,
          act: 'mckAnswer',
          data: { id: c.id },
          go: true,
        };
      if (st.k === 'done' && st.d === k)
        return { kind: 'form', title: c.title, sub: 'Done', done: true, act: 'mckOpen', data: { id: c.id } };
      return null;
    })
    .filter(Boolean);
});

/* ---------- the phone's reminders: "Your weekly review is ready", never an answer ---------- */
function mckReminders() {
  if (!mckOn()) return [];
  const out = [];
  for (const c of MCK.list.filter(x => x.rem)) {
    const done = mckOf(MCK.ans, c.id)[0];
    for (let i = 0; i < 14 && out.length < 24; i++) {
      const k = addDays(today(), i);
      if (!dueOn(c.s, k) || (done && done.d >= k)) continue;
      out.push({
        date: k,
        time: c.s.tm || '19:00',
        title: c.title + ' is ready',
        body: 'Open Ember when you have a minute.',
      });
    }
  }
  return out;
}

/* ---------- under Progress: the check-ins in one list ---------- */
function viewMyCkProgress() {
  if (!MCK.list.length)
    return `<section class="card stack"><h2>Your check-ins</h2><p class="small muted">Questions you ask yourself on a schedule: a morning check-in, a weekly review, a monthly look back.</p><button class="btn sm" data-act="mckList" style="align-self:flex-start">Set one up</button></section>`;
  return `<section class="card mck-list" id="mckProg"><div class="between"><h2>Your check-ins</h2><button class="link" data-act="mckList">All</button></div>${MCK.list
    .map(c => {
      const st = mckStats(c, MCK.ans, today(), 30),
        lead = st.lines.find(l => l.pts.length);
      return `<button class="entry" data-act="mckOpen" data-id="${c.id}"><span class="n">${esc(c.title)}</span><span class="k">${st.of ? st.done + ' of ' + st.of : ''}</span><span class="s">${esc(schedWords(c.s))}${lead ? ' · ' + esc(qShort(lead.q)) + ' latest ' + lead.latest + ', average ' + lead.avg : ''}</span></button>`;
    })
    .join('')}<p class="tiny muted">The last 30 days. ${MCK_PRIVATE}</p></section>`;
}
