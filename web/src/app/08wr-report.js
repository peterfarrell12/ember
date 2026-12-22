/* ================= something is wrong: reporting it, and an admin's list of what broke =================
   For the pilot (22 December 2026). A person can say something is wrong from any page: the side bar on a computer,
   a quiet line at the foot of a page on a phone, Settings, the command bar, More, and a button on the note that
   appears when something they pressed failed. The rules are in report.js; the tables, who may read them and the
   admin's functions are in supabase/migrations/20270514100000_problem_reports.sql.

   What goes with a report is listed on the sheet itself before it is sent, and is about the app only: the screen,
   the names of the last buttons, the size of the screen, the browser, and any error. A picture goes only when the
   person adds one. An Ember admin reads and answers reports under Settings, Account. Nothing here goes to Ember AI,
   to a coach or a client, or to an outside service. */
const RPT = {
  trail: trailOf(),
  errs: [],
  report: null,
  act: '',
  said: { n: 0, at: 0, keys: new Set() },
  mine: null,
  adm: null,
  wait: null,
  waitAt: 0,
};
const FB = { kind: 'problem', contact: false, busy: false, body: '', where: '', pic: null, fault: null };

/* the browser test stands in for the server with window.__rpStand, honoured only in the device-only mode */
const rpStand = () => (!Store.durable && guided() && window.__rpStand) || null;
const feedbackOn = () => (!!rpStand() || (Store.durable && authConfigured())) && !DEMO;
const rpAdmin = () => feedbackOn() && (rpStand() ? !!rpStand().admin : !!EC.admin);
async function rpRpc(name, args) {
  if (rpStand()) return rpStand().rpc(name, args);
  const { data, error } = await (await supabaseClient()).rpc(name, args);
  if (error) throw error;
  return data;
}

/* ---------- where the person was, and what the app hit ---------- */
function rpTap(act) {
  RPT.trail.tap(act, S.tab);
}
/* once a visit: errors nobody expected go to the project's own database, stripped of anything that could be diary
   content (errors.js) */
function rpWire() {
  if (RPT.report || !(Store.durable || rpStand())) return;
  RPT.report = reportErrors({
    version: __APP_VERSION__,
    screen: () => S.tab,
    act: () => RPT.act || RPT.trail.lately(),
    onFault: rpNote,
    send: async row => {
      if (rpStand()) return rpStand().fault(row);
      const { error } = await (await supabaseClient()).from('client_errors').insert(row);
      if (error) throw error;
    },
  });
}
function rpSeen(err) {
  if (RPT.report) RPT.report(err);
}
/* a button's own work failed and nothing caught it. The person is told, in place of nothing happening */
function rpFailed(act, err) {
  console.warn('action failed', act, err);
  if (isOffline(err) && RPT.trail.pressed(30000))
    return toast('That did not go through. Check your connection and try again.');
  RPT.act = safeAct(act);
  try {
    rpSeen(err);
  } finally {
    // the row is made a moment later, in reportErrors
    setTimeout(() => (RPT.act = ''), 0);
  }
}
/* every fault is remembered for a report; the person hears of one only when they had just pressed something, once
   for the same fault and three times a visit at most */
function rpNote(d) {
  const f = { n: d.name, m: d.message, s: d.stack };
  RPT.errs = [...RPT.errs, f].slice(-3);
  const key = d.name + d.message;
  if (!feedbackOn() || !(RPT.act || RPT.trail.pressed()) || RPT.said.keys.has(key)) return;
  if (RPT.said.n >= 3 || Date.now() - RPT.said.at < 20000 || $('#fbBody')) return;
  RPT.said.keys.add(key);
  RPT.said.n++;
  RPT.said.at = Date.now();
  RPT.fault = f;
  toast('Something went wrong there.', '', { act: 'rpFault', label: 'Tell us' });
}
A.rpFault = () => A.feedback({ fault: 1 });

/* ---------- the ways in ---------- */
const rpAnswered = () => (RPT.mine || []).some(r => r.replyNew);
/* a phone has no side bar, so the way in is the last line of the page; More and Settings have a row of their own */
function rpFoot() {
  if (!feedbackOn() || !guided() || coDesk() || meDesk() || ['you', 'more', 'settings', 'pbuild'].includes(S.tab))
    return '';
  return `<p class="rp-foot">${
    rpAnswered()
      ? `<button class="link" data-act="feedback">Ember answered your report</button>`
      : `Something not right? <button class="link" data-act="feedback">Tell us</button>`
  }</p>`;
}
function rpSide() {
  return feedbackOn()
    ? `<button class="sb-i" data-act="feedback" data-tour="nav.feedback">${ic('flag')}<span>Report a problem</span>${rpAnswered() ? '<b class="sb-n hot">1</b>' : ''}</button>`
    : '';
}

/* ---------- the sheet ---------- */
const FB_MIN = 3;
A.feedback = ({ fault } = {}) => {
  if (!feedbackOn()) return toast('Sign in to send feedback.');
  FB.fault = fault ? RPT.fault : null;
  if (FB.fault) FB.kind = 'problem';
  RPT.trail.on(S.tab);
  const at = RPT.trail.screens();
  FB.where = at.length ? at[0].t : '';
  const who = isCoach()
    ? 'Not shown to your clients.'
    : hasCoach()
      ? 'Not shown to your coach.'
      : 'Not shown to anyone else.';
  openSheet(
    `${sh(FB.fault ? 'Something went wrong' : 'Tell us')}<div class="sheet-b stack" id="fbSheet">
    <div id="fbMineTop">${fbNewHtml()}</div>
    ${FB.fault ? '<p class="small" id="fbFaultNote">Sorry about that. The error Ember hit goes with this report, so a few words are enough, or none.</p>' : ''}
    ${FB.fault ? '' : `<div class="f">What is it about?${segHtml('fbKind', FEEDBACK_KINDS, FB.kind)}</div>`}
    <label class="f">What happened?<textarea class="inp" id="fbBody" rows="4" maxlength="1000" autocapitalize="sentences" data-on="fbBody" placeholder="What you were doing, and what went wrong or would be better">${esc(FB.body)}</textarea></label>
    <div class="f">Where was it?<div class="chips" id="fbWhere">${fbWhereHtml(at)}</div></div>
    <div id="fbPic">${fbPicHtml()}</div>
    <button class="chk" data-act="fbContact" aria-pressed="${FB.contact}"><span class="tb"></span><span>You can email me about this</span></button>
    <details class="rp-what"><summary>What goes with it</summary><ul class="small muted">${fbWhatHtml()}</ul></details>
    <p class="tiny muted">Read by the people who build Ember. ${who} Please leave out health details.</p>
    <div id="fbMine">${fbMineHtml()}</div></div>
    <div class="sheet-f"><button class="btn ember" data-act="feedbackGo" id="fbGo">${ic('send')} Send</button></div>`,
    true,
  );
  rpMineRead();
};
const fbWhereHtml = at =>
  [...at.map(x => [x.t, x.name]), ['', 'Somewhere else']]
    .map(
      ([t, name]) =>
        `<button class="chipb" data-act="fbWhere" data-t="${esc(t)}" aria-pressed="${FB.where === t}">${esc(name)}</button>`,
    )
    .join('');
A.fbWhere = ({ t }) => {
  FB.where = t || '';
  $$('#fbWhere button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.t || '') === FB.where)));
};
SEG.fbKind = v => (FB.kind = v);
I.fbBody = el => (FB.body = el.value); // kept should the sheet be closed before it is sent
A.fbContact = (_, el) => {
  FB.contact = !FB.contact;
  el.setAttribute('aria-pressed', String(FB.contact));
};
const rpFacts = () =>
  reportFacts({
    acts: RPT.trail.acts(),
    errs: FB.fault ? [FB.fault] : RPT.errs,
    w: innerWidth,
    h: innerHeight,
    dark: document.documentElement.dataset.theme
      ? document.documentElement.dataset.theme === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches,
    online: navigator.onLine,
    agent: navigator.userAgent,
  });
function fbWhatHtml() {
  const f = rpFacts();
  return [
    'The page you choose above, and whether you are in the coach view',
    `Your device: ${esc(deviceName(f.agent))}, a screen ${f.w} by ${f.h}, and which version of Ember this is`,
    f.acts.length
      ? `The names of the last buttons you pressed: ${esc(f.acts.join(', '))}. Never what was on them`
      : 'The names of the last buttons you pressed. Never what was on them',
    f.errs.length ? 'The last errors Ember hit, with names and numbers taken out' : 'Any error Ember hit: none so far',
    'A picture, only if you add one',
  ]
    .map(x => `<li>${x}</li>`)
    .join('');
}

/* ---------- a picture: made smaller on the device, which also drops where it was taken ---------- */
const fbPicHtml = () =>
  FB.pic
    ? `<div class="rp-pic"><img src="${FB.pic.url}" alt="The picture you added"><button class="btn sm ghost" data-act="rpPicX">Remove picture</button></div>`
    : `<label class="btn sm ghost rp-add">${ic('image')} Add a picture<input type="file" accept="image/*" data-on="rpFile" hidden></label><p class="tiny muted">A screenshot helps most. Crop out anything private first.${meDesk() || coDesk() ? ' You can paste one here too.' : ''}</p>`;
function fbPicDraw() {
  const b = $('#fbPic');
  if (b) b.innerHTML = fbPicHtml();
}
async function rpPicTake(file) {
  if (!file || !/^image\//.test(file.type)) return toast('Choose a picture');
  let blob = null;
  try {
    blob = await gcShrink(file);
  } catch (e) {}
  if (!blob) return toast('That picture could not be read here. Try a JPEG or a PNG.');
  if (blob.size > 5242880) return toast('That picture is too large, even made smaller.');
  A.rpPicX();
  FB.pic = { blob, url: URL.createObjectURL(blob) };
  fbPicDraw();
}
I.rpFile = el => {
  const f = el.files && el.files[0];
  el.value = '';
  if (f) return rpPicTake(f);
};
A.rpPicX = () => {
  if (FB.pic) URL.revokeObjectURL(FB.pic.url);
  FB.pic = null;
  fbPicDraw();
};
document.addEventListener('paste', e => {
  const box = $('#fbSheet'),
    f = box && e.clipboardData && [...e.clipboardData.files].find(x => /^image\//.test(x.type));
  if (!f || !topSheet().contains(box)) return;
  e.preventDefault();
  rpPicTake(f);
});
/* where it is kept, or '' when it would not go: the words are sent either way */
async function rpPicUp() {
  if (!FB.pic) return '';
  try {
    if (rpStand()) return await rpStand().up(FB.pic.blob);
    const path = `${Store.uid}/${crypto.randomUUID()}.jpg`;
    const { error } = await (
      await supabaseClient()
    ).storage
      .from('report-pictures')
      .upload(path, FB.pic.blob, { contentType: 'image/jpeg' });
    return error ? '' : path;
  } catch (e) {
    return '';
  }
}
/* their pictures go when their account does */
async function rpPicsRemoveAll(client) {
  for (;;) {
    const box = client.storage.from('report-pictures'),
      r = await box.list(Store.uid, { limit: 100 });
    if (r.error || !r.data || !r.data.length) return;
    const gone = await box.remove(r.data.map(f => Store.uid + '/' + f.name));
    if (gone.error) return;
  }
}

A.feedbackGo = async () => {
  const el = $('#fbBody');
  let body = el ? el.value.trim() : '';
  if (!body && FB.fault) body = 'No words, only the error.';
  if (body.length < FB_MIN) {
    if (el) el.focus();
    return toast('Write a few words first.');
  }
  if (FB.busy) return;
  FB.busy = true;
  const go = $('#fbGo');
  if (go) go.disabled = true;
  try {
    const had = !!FB.pic,
      photo = await rpPicUp();
    await rpRpc('report_send', {
      p: {
        kind: FB.kind,
        body,
        role: usageRole(),
        screen: FB.where,
        platform: nativePlatform(),
        version: __APP_VERSION__,
        contact: FB.contact,
        photo,
        detail: rpFacts(),
      },
    });
    usageCount('feedback_sent');
    A.rpPicX();
    Object.assign(FB, { body: '', kind: 'problem', fault: null });
    RPT.mine = null;
    if ($('#fbSheet')) closeSheet();
    toast(had && !photo ? 'Sent, but the picture did not go.' : 'Sent. Thank you.', 'good');
  } catch (e) {
    toast(
      /too_much_feedback/.test(String(e && e.message))
        ? 'Twenty notes a day is the limit. Send more tomorrow.'
        : 'That did not send. Your words are still here. Check your connection and try again.',
    );
  } finally {
    FB.busy = false;
    if (go) go.disabled = false;
  }
};

/* ---------- what they sent before, and Ember's answer ---------- */
const rpDay = at => niceDate(dkey(new Date(at)));
const fbRow = r =>
  `<div class="rp-m"><div class="between"><b class="small">${esc(r.kindName)}, ${esc(rpDay(r.at))}</b><span class="pill">${esc(r.reply ? 'Answered' : stateFor(r.state, true))}</span></div><p class="small muted">${esc(r.body)}</p>${r.reply ? `<p class="small rp-re"><b>Ember</b> ${esc(r.reply)}</p>` : ''}</div>`;
const fbNewHtml = () => {
  const l = (RPT.mine || []).filter(r => r.replyNew);
  return l.length
    ? `<section class="card stack" id="fbNew"><b>An answer from Ember</b>${l.map(fbRow).join('')}</section>`
    : '';
};
const fbMineHtml = () => {
  const l = (RPT.mine || []).filter(r => !r.replyNew);
  return l.length
    ? `<details class="rp-what" id="fbSent"><summary>What you sent before</summary>${l.map(fbRow).join('')}</details>`
    : '';
};
async function rpMineRead() {
  try {
    RPT.mine = ((await rpRpc('report_mine')) || []).map(cleanReport);
  } catch (e) {
    return;
  }
  const top = $('#fbMineTop'),
    all = $('#fbMine');
  if (!top || !all) return;
  top.innerHTML = fbNewHtml();
  all.innerHTML = fbMineHtml();
  if (!rpAnswered()) return;
  // on the screen now, so read: the sheet keeps it on top until it is closed
  rpRpc('report_seen')
    .then(() => {
      RPT.mine = RPT.mine.map(r => ({ ...r, replyNew: false }));
      render();
    })
    .catch(() => {});
}
/* a little after opening: whether Ember has answered something they reported */
function rpMineLoad() {
  if (!feedbackOn() || !guided()) return;
  setTimeout(async () => {
    try {
      RPT.mine = ((await rpRpc('report_mine')) || []).map(cleanReport);
    } catch (e) {
      return;
    }
    if (!rpAnswered()) return;
    render();
    toast('Ember answered your report.', '', { act: 'feedback', label: 'Read' });
  }, 5000);
}

/* ---------- an Ember admin: what was reported, and what broke ---------- */
const rpAdminRow = () =>
  rpAdmin()
    ? stLink('rpAdmin', 'Problems and feedback', 'What people reported, and the errors Ember hit', 'Admin')
    : '';
function rpBellRows() {
  if (!rpAdmin()) return [];
  if (Date.now() - RPT.waitAt > 300000) {
    RPT.waitAt = Date.now();
    rpRpc('report_admin_waiting')
      .then(w => {
        RPT.wait = { n: Number(w && w.reports) || 0, last: String((w && w.last) || '') };
        if (RPT.wait.n) render();
      })
      .catch(() => {});
  }
  const w = RPT.wait;
  return w && w.n
    ? [
        {
          key: 'rep:' + w.last,
          at: w.last,
          hot: true,
          icon: 'flag',
          who: 'Reports',
          s: w.n + (w.n === 1 ? ' report' : ' reports') + ' to read',
          go: 'rpadm',
        },
      ]
    : [];
}
const RA = { v: 'rep', all: false, reps: null, errs: null, open: '', bad: false };
A.rpAdmin = () => {
  if (!rpAdmin()) return;
  openSheet(`${sh('Problems and feedback')}<div class="sheet-b stack" id="rpAdmB">${rpAdmHtml()}</div>`, true);
  rpAdmLoad();
};
async function rpAdmLoad() {
  RA.bad = false;
  try {
    const [r, e] = await Promise.all([rpRpc('report_admin_list'), rpRpc('error_admin_list')]);
    RA.reps = (r || []).map(cleanReport);
    RA.errs = sortFaults((e || []).map(cleanFault));
  } catch (e) {
    RA.bad = true;
  }
  rpAdmDraw();
}
function rpAdmDraw() {
  const b = $('#rpAdmB');
  if (b) b.innerHTML = rpAdmHtml();
}
const rpOpenRep = r => r.state === 'new' || r.state === 'seen',
  rpOpenErr = e => e.state !== 'fixed';
function rpAdmHtml() {
  if (RA.bad)
    return '<p class="empty">The reports could not be read. Check your connection and try again.</p><button class="btn sm" data-act="rpAgain">Try again</button>';
  if (!RA.reps || !RA.errs) return '<p class="empty">Loading</p>';
  const rep = RA.v === 'rep',
    all = rep ? RA.reps : RA.errs,
    open = rep ? RA.reps.filter(rpOpenRep) : RA.errs.filter(rpOpenErr),
    list = RA.all ? all : open,
    n = (label, k) => label + (k ? ' (' + k + ')' : '');
  return `${segHtml(
    'rpV',
    [
      ['rep', n('Reported', RA.reps.filter(rpOpenRep).length)],
      ['err', n('What broke', RA.errs.filter(rpOpenErr).length)],
    ],
    RA.v,
  )}
  <div class="between"><p class="small muted">${rep ? 'What people wrote, the newest first.' : 'Errors in the last 30 days. The same one from many people is one row.'}</p>${all.length > open.length ? `<button class="link small" data-act="rpAll">${RA.all ? 'Open only' : 'Show all'}</button>` : ''}</div>
  <div class="stack" id="rpList">${list.length ? list.map(rep ? rpRepHtml : rpErrHtml).join('') : `<p class="empty">${rep ? (all.length ? 'Nothing open.' : 'Nobody has reported anything yet.') : all.length ? 'Nothing open.' : 'Nothing has broken in the last 30 days.'}</p>`}</div>`;
}
SEG.rpV = v => {
  RA.v = v;
  RA.open = '';
  rpAdmDraw();
};
A.rpAgain = () => rpAdmLoad();
A.rpAll = () => {
  RA.all = !RA.all;
  rpAdmDraw();
};
const rpTime = at => {
  const d = new Date(at);
  return isNaN(d.getTime()) ? '' : rpDay(at) + ', ' + d.toTimeString().slice(0, 5);
};
function rpRepHtml(r) {
  const on = RA.open === r.id,
    f = r.facts;
  return `<section class="card rp-c" data-id="${esc(r.id)}"><button class="rp-h" data-act="rpOpen" data-id="${esc(r.id)}" aria-expanded="${on}"><span class="between"><b>${esc(r.kindName)}${r.screen ? ', ' + esc(screenName(r.screen) || r.screen) : ''}</b><span class="pill ${r.state === 'new' ? 'gold' : r.state === 'fixed' ? 'good' : ''}">${esc(stateFor(r.state))}</span></span><span class="rp-b${on ? '' : ' cut'}">${esc(r.body)}</span><small class="muted">${esc(roleName(r.role))} ${esc(r.email || r.who)} · ${esc(rpTime(r.at))}${r.photo ? ' · Picture' : ''}</small></button>${
    on
      ? `<div class="stack rp-d">
      ${r.photo ? `<div class="rp-shot" id="rpShot"><span class="small muted">Loading the picture</span></div>` : ''}
      <dl class="rp-dl small"><dt>Device</dt><dd>${r.known ? `${esc(deviceName(f.agent))}, ${f.w} by ${f.h}, ${f.dark ? 'dark' : 'light'}${f.online ? '' : ', offline'}` : 'Not sent'}</dd><dt>Version</dt><dd>${esc(r.version || 'Not sent')} (${r.platform === 'ios' ? 'iPhone app' : r.platform === 'android' ? 'Android app' : 'web'})</dd>${f.acts.length ? `<dt>Pressed</dt><dd>${esc(f.acts.join(', '))}</dd>` : ''}${f.errs.length ? `<dt>Errors</dt><dd>${f.errs.map(e => esc(e.n + ': ' + e.m)).join('<br>')}</dd>` : ''}</dl>
      <div class="f">Where it stands<div class="chips">${REPORT_STATES.map(([k, w]) => `<button class="chipb" data-act="rpState" data-id="${esc(r.id)}" data-k="${k}" aria-pressed="${r.state === k}">${esc(w)}</button>`).join('')}</div></div>
      <label class="f">Your answer, shown to them in Ember<textarea class="inp" id="rpReply" rows="3" maxlength="600" autocapitalize="sentences" placeholder="Fixed this morning. Close Ember and open it again.">${esc(r.reply)}</textarea></label>
      <div class="row rp-bt"><button class="btn sm ember" data-act="rpReplyGo" data-id="${esc(r.id)}">Send answer</button><button class="btn sm ghost" data-act="rpCopy" data-id="${esc(r.id)}">${ic('copy')} Copy for a fix</button>${r.email ? `<a class="btn sm ghost" href="mailto:${esc(encodeURIComponent(r.email).replace('%40', '@'))}">Email them</a>` : ''}</div></div>`
      : ''
  }</section>`;
}
function rpErrHtml(e) {
  const on = RA.open === e.key;
  return `<section class="card rp-c" data-id="${esc(e.key)}"><button class="rp-h" data-act="rpOpen" data-id="${esc(e.key)}" aria-expanded="${on}"><span class="between"><b>${fmt(e.people)} ${e.people === 1 ? 'person' : 'people'}, ${fmt(e.n)} ${e.n === 1 ? 'time' : 'times'}</b><span class="pill ${e.state === 'fixed' ? 'good' : e.state === 'back' ? 'bad' : 'gold'}">${e.state === 'fixed' ? 'Fixed' : e.state === 'back' ? 'Came back' : 'Open'}</span></span><span class="rp-b${on ? '' : ' cut'}">${esc(e.name + ': ' + e.message)}</span><small class="muted">Last ${esc(rpTime(e.last))}${e.act ? ' · after ' + esc(e.act) : ''}</small></button>${
    on
      ? `<div class="stack rp-d"><dl class="rp-dl small"><dt>On</dt><dd>${esc([...new Set(e.screens.map(s => screenName(s) || s))].join(', ') || 'Not sent')}</dd><dt>Devices</dt><dd>${esc(e.agents.join('; ') || 'Not sent')}</dd><dt>First seen</dt><dd>${esc(rpTime(e.first))}</dd><dt>Version</dt><dd>${esc(e.version || 'Not sent')}</dd></dl>
      <div class="row rp-bt"><button class="btn sm ember" data-act="rpFixed" data-id="${esc(e.key)}">${e.state === 'fixed' ? 'Open it again' : 'Mark fixed'}</button><button class="btn sm ghost" data-act="rpCopy" data-id="${esc(e.key)}">${ic('copy')} Copy for a fix</button></div>
      <p class="tiny muted">Once marked fixed, it comes back here only if a newer version of Ember hits it.</p></div>`
      : ''
  }</section>`;
}
A.rpOpen = async ({ id }) => {
  RA.open = RA.open === id ? '' : id;
  rpAdmDraw();
  const r = RA.v === 'rep' && RA.open && RA.reps.find(x => x.id === RA.open);
  if (!r || !r.photo) return;
  let url = '';
  try {
    if (rpStand()) url = rpStand().pic(r.photo);
    else {
      const { data } = await (await supabaseClient()).storage.from('report-pictures').createSignedUrl(r.photo, 3600);
      url = (data && data.signedUrl) || '';
    }
  } catch (e) {}
  const b = RA.open === r.id && $('#rpShot');
  if (!b) return;
  b.innerHTML = url
    ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer"><img src="${esc(url)}" alt="The picture they added"></a>`
    : '<span class="small muted">The picture could not be opened. It goes when the person deletes their account.</span>';
};
async function rpSet(r, state, reply) {
  try {
    await rpRpc('report_admin_set', { p_id: r.id, p_state: state, p_reply: reply });
  } catch (e) {
    toast('That did not save. Try again in a moment.', 'bad');
    return false;
  }
  r.state = state;
  if (reply !== null) r.reply = reply;
  RPT.waitAt = 0; // the bell counts again
  return true;
}
A.rpState = async ({ id, k }) => {
  const r = RA.reps.find(x => x.id === id);
  if (!r || r.state === k) return;
  const typed = $('#rpReply') && $('#rpReply').value;
  if (!(await rpSet(r, k, null))) return;
  if (!rpOpenRep(r) && !RA.all) RA.open = '';
  rpAdmDraw();
  if ($('#rpReply') && typed != null) $('#rpReply').value = typed; // an answer being written stays
  toast('Saved');
};
A.rpReplyGo = async ({ id }) => {
  const r = RA.reps.find(x => x.id === id),
    t = $('#rpReply') ? $('#rpReply').value.trim() : '';
  if (!r) return;
  if (!t) return toast('Write an answer first.');
  if (!(await rpSet(r, r.state === 'new' ? 'seen' : r.state, t))) return;
  rpAdmDraw();
  toast('Sent. They see it next time they open Ember.', 'good');
};
A.rpFixed = async ({ id }) => {
  const e = RA.errs.find(x => x.key === id);
  if (!e) return;
  const fixed = e.state !== 'fixed';
  try {
    await rpRpc('error_admin_mark', { p_key: id, p_fixed: fixed });
  } catch (err) {
    return toast('That did not save. Try again in a moment.', 'bad');
  }
  e.state = fixed ? 'fixed' : 'open';
  if (fixed) RA.open = '';
  RA.errs = sortFaults(RA.errs);
  rpAdmDraw();
  toast(fixed ? 'Marked fixed' : 'Open again');
};
A.rpCopy = ({ id }) => {
  const r = RA.v === 'rep' ? RA.reps.find(x => x.id === id) : RA.errs.find(x => x.key === id);
  if (r) copyText(RA.v === 'rep' ? reportText(r) : faultText(r), 'Copied');
};
