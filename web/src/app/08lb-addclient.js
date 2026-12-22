/* ---------- Adding a client in one screen (Cillian's feedback, 8 December 2026, piece C8) ----------
   The coach fills in a few fields on the call (a name, an email, the check-in day, and a programme, a package
   and start photos if they know them) and sees beside them what Ember will do from there, read from what they
   have really set: the starter kit every new client gets and their own rules (nextSteps in addclient.js).

   What is chosen for this one person is kept with the invitation (coach_invite_start, which only the coach
   reads) and handed over by the server with the starter kit the moment they accept, so nothing arrives twice
   or not at all; a copy of the choices stays in the coach's own record (CO.invStart) so the coach's app can
   do the same if the server could not (cgWelcome). A programme still reaches them as an offer they accept,
   and start photos stay private until the client chooses to share one. Nothing is sent before they accept. */
let CI = null;
A.cgInvite = () => {
  if (!coachingOn()) return toast('Sign in to invite a client.');
  if (!canAddClient(PAY.plan)) return A.payPlanFull();
  const st = CO.starter || {};
  // coming back from Your automations or What every new client gets: what was typed is still there
  if (CI && CI.held && !CI.made) {
    CI.held = false;
    const box = openSheet(ciHtml(), true);
    box.parentElement.classList.add('ci-dlg');
    return ciLoad();
  }
  CI = {
    first: '',
    last: '',
    wd: ckNewDay(CO.ckSend),
    pid: '',
    pkg: st.pkg || '',
    photos: st.startPhotos !== false,
    why: st.startWhy || START_WHY,
    ck: '',
    consult: '',
    made: 0,
  };
  const box = openSheet(ciHtml(), true);
  box.parentElement.classList.add('ci-dlg');
  ciLoad();
};
/* the forms' titles, the packages and the rules, then the right-hand side again */
async function ciLoad() {
  const st = CO.starter || {};
  try {
    if (st.ck) CI.ck = (await cgNewForm('checkin')).title;
    if (st.consult) CI.consult = (await cgNewForm('consult')).title;
  } catch (e) {}
  if (libOn()) await libLoad().catch(() => {});
  await auLoad().catch(() => {});
  if (!CI || !$('#ciNext')) return;
  const pk = $('#ciPkgF');
  if (pk) pk.outerHTML = ciPkgHtml();
  ciDraw();
}
const ciProgs = () =>
  Object.values(S.progs)
    .map(p => [p.id, p.n, 'Yours'])
    .concat(TEMPLATES.map(t => [t.id, t.n, "Ember's"]));
function ciPkgHtml() {
  const list = libOn() && LIB.items ? pkgList() : [],
    st = CO.starter || {};
  if (!list.length) return '<span id="ciPkgF"></span>';
  return `<label class="f" id="ciPkgF">Phase<select class="inp" id="ciPkg" data-on="ciChange"><option value="">None</option>${list
    .map(
      x =>
        `<option value="${esc(x.id)}" ${x.id === CI.pkg ? 'selected' : ''}>${esc(x.title)}${x.id === st.pkg ? ' (every new client gets this)' : ''}</option>`,
    )
    .join('')}</select></label>`;
}
function ciHtml() {
  const st = CO.starter || {};
  return `${sh('Add a client')}<div class="sheet-b" id="ciB"><div class="ci-one">
    <div class="ci-l stack" data-tour="add.form">
      <p class="small muted">Fill this in on the call. Everything under What happens next is done for you once they accept.</p>
      ${
        P.coachName
          ? `<p class="small muted" id="ciFrom">From <b>${esc(P.coachName)}</b>. <button class="link" data-act="cgInviteName">Change</button></p><label class="f hide" id="ciMeF">Your name, as they will see it<input class="inp" id="ciMe" maxlength="40" value="${esc(P.coachName)}" autocomplete="name"></label>`
          : `<label class="f">Your name, as they will see it<input class="inp" id="ciMe" maxlength="40" value="${esc(CI.me || '')}" autocomplete="name"></label>`
      }
      ${tmCoachField()}
      <div class="two"><label class="f">First name<input class="inp" id="ciFirst" maxlength="30" autocomplete="off" data-on="ciChange" value="${esc(CI.first)}"></label><label class="f">Last name<input class="inp" id="ciLast" maxlength="30" autocomplete="off" data-on="ciChange" value="${esc(CI.last)}"></label></div>
      <label class="f">Email<input class="inp" id="ciMail" type="email" maxlength="120" placeholder="Optional" autocomplete="off" autocapitalize="none" data-on="ciChange" value="${esc(CI.mail || '')}"></label>
      ${st.ck ? `<label class="f">Check-in day<select class="inp" id="ciWd" data-on="ciChange">${CK_DAYS.map((d, i) => `<option value="${i}" ${i === CI.wd ? 'selected' : ''}>${d}</option>`).join('')}</select></label>` : ''}
      <label class="f">Programme<select class="inp" id="ciProg" data-on="ciChange"><option value="">Decide later</option>${ciProgs()
        .map(([id, n, k]) => `<option value="${esc(id)}" ${id === CI.pid ? 'selected' : ''}>${esc(n)} · ${k}</option>`)
        .join('')}</select></label>
      ${ciPkgHtml()}
      <button class="chk" id="ciPh" data-act="ciPhotos" aria-pressed="${CI.photos}"><span class="tb">${CI.photos ? ic('check') : ''}</span><span>Ask for start photos and measurements<small class="muted" style="display:block;font-weight:400">On their Today once they accept. Photos stay private until they choose to share one.</small></span></button>
      <label class="f ${CI.photos ? '' : 'hide'}" id="ciWhyF">Your line with it<input class="inp" id="ciWhy" maxlength="120" value="${esc(CI.why)}" data-on="ciChange"></label>
      ${ciTermHtml()}
    </div>
    <aside class="ci-r" id="ciNext" data-tour="add.next" aria-live="polite">${ciNextHtml()}</aside>
  </div>
  <div id="ciOut"></div>
  <p class="tiny muted ci-else" data-tour="add.pick">Several at once? <button class="link" data-act="coAddVia" data-to="mvOpen">Bring them over</button> from a spreadsheet or another coaching app. Someone who will not use the app? <button class="link" data-act="coAddVia" data-to="coAdd">Keep a record by hand</button>.</p>
  ${cgSelfLine()}
  </div>
  <div class="sheet-f"><button class="btn" data-act="cgInviteGo" id="ciGo">Make the invitation</button></div>`;
}
/* "What happens next, automatically", from what is really set */
function ciNextHtml() {
  const st = CO.starter || {},
    prog = CI.pid && ciProgs().find(x => x[0] === CI.pid),
    pk = CI.pkg && libOn() && LIB.items ? pkgList().find(x => x.id === CI.pkg) : null,
    steps = nextSteps({
      name: fullName(CI.first, CI.last),
      email: !!CI.mail,
      consult: st.consult ? CI.consult || 'your consultation' : '',
      msg: st.msg || '',
      photos: CI.photos,
      ck: st.ck ? { title: CI.ck || 'your check-in', day: CK_DAYS[CI.wd] } : null,
      prog: prog ? prog[1] : '',
      pkg: pk ? { name: pk.title, mon: st.pkgWhen === 'mon' } : null,
      rules: auPaused() ? [] : auRules(),
      acts: AUTO_ACTS,
    });
  // laid on one timeline through the first fortnight (Clients C1): the package's own first steps and the day the
  // first check-in falls due join the list, each on its day, counted as if they accept today
  const t0 = pdate(today()),
    toMon = (8 - t0.getDay()) % 7 || 7,
    pkBody = pk && pk.body ? pkgClean(pk.body) : null,
    days = firstTimeline(steps, {
      pkgStart: pk && st.pkgWhen === 'mon' ? toMon : 0,
      pkgSteps: pkBody
        ? pkBody.steps.map(x => ({
            d: x.d,
            k: x.k,
            t: pkgStepTitle(x, pkBody, iid => ((LIB.items || []).find(i => i.id === iid) || {}).title || ''),
          }))
        : [],
      ckFirst: st.ck ? (((CI.wd + 1) % 7) - t0.getDay() + 7) % 7 || 7 : null,
      names: PKG_KIND_NAME,
    });
  return `<h3 class="ci-h">What happens next, automatically</h3>
    <ol class="ci-steps ci-days" id="ciDays">${days
      .map(g =>
        g.items
          .map(
            (s, i) =>
              `<li data-k="${esc(s.k)}" data-d="${g.d}"${i ? '' : ' class="ci-d1"'}><span class="ci-when">${i ? '' : esc(g.when)}</span><span class="ci-t">${esc(s.t)}</span></li>`,
          )
          .join(''),
      )
      .join('')}</ol>
    ${auPaused() ? '<p class="tiny muted">Your automations are paused, so none of them is listed.</p>' : ''}
    <p class="tiny muted">Read from what you have set, so this is what will happen, day by day through their first fortnight as if they accept today. <button class="link" data-act="ciEveryone">What every new client gets</button> · <button class="link" data-act="ciRules">Your automations</button></p>`;
}
function ciKeep() {
  if (!CI) return;
  const v = id => ($('#' + id) ? $('#' + id).value : null);
  CI.first = v('ciFirst') ?? CI.first;
  CI.last = v('ciLast') ?? CI.last;
  CI.mail = (v('ciMail') ?? CI.mail ?? '').trim();
  if ($('#ciWd')) CI.wd = clamp(r0(num(v('ciWd'))), 0, 6);
  CI.pid = v('ciProg') ?? CI.pid;
  if ($('#ciPkg')) CI.pkg = v('ciPkg');
  CI.why = (v('ciWhy') ?? CI.why).slice(0, 120);
  if ($('#ciMe') && !P.coachName) CI.me = v('ciMe');
  if ($('#ciCoach')) CI.coach = v('ciCoach') || '';
}
function ciDraw() {
  const b = $('#ciNext');
  if (b && CI) b.innerHTML = ciNextHtml();
}
I.ciChange = () => {
  ciKeep();
  ciDraw();
};
A.ciPhotos = (_, el) => {
  CI.photos = !CI.photos;
  el.setAttribute('aria-pressed', String(CI.photos));
  el.querySelector('.tb').innerHTML = CI.photos ? ic('check') : '';
  $('#ciWhyF').classList.toggle('hide', !CI.photos);
  ciDraw();
};
/* the two links under What happens next. Your automations opens over the form and, when it is put away, the
   form is there as it was, with the list read again (a rule may have changed). What every new client gets is a
   page of Settings, so the form is put away with what was typed kept, and comes back from the toast or the next
   Add client (Cillian's call, 9 Dec: the page was lost) */
A.ciRules = () => {
  ciKeep();
  A.coRules();
  const top = sheets[sheets.length - 1];
  if (top)
    top._onClose = () =>
      setTimeout(() => {
        if (!CI || CI.made) return;
        if ($('#ciNext'))
          return auLoad()
            .catch(() => {})
            .then(ciDraw);
        CI.held = true;
        A.cgInvite();
      }, 0);
};
A.ciEveryone = () => {
  ciKeep();
  if (CI) Object.assign(CI, { held: true, tab: S.tab });
  closeAll();
  A.stOpen({ sec: 'new' });
  if (CI && (CI.first || CI.last || CI.mail))
    toast('What you typed for ' + (CI.first || 'them') + ' is kept.', '', { act: 'ciBack', label: 'Back to it' });
};
A.ciBack = () => {
  closeAll();
  // back to the page the coach was on when they left the form, then the form
  if (CI && CI.tab && S.tab !== CI.tab) A.tab({ tab: CI.tab });
  A.cgInvite();
};
/* a lead or an application being invited: their name and email go into the form (Business, Leads) */
function ciPrefill(n, contact) {
  const parts = String(n || '')
      .trim()
      .split(/\s+/),
    first = parts.shift() || '',
    last = parts.join(' '),
    mail = (String(contact || '').match(/[^\s@]+@[^\s@]+\.[^\s@]+/) || [])[0] || '';
  const set = (id, v) => {
    if ($('#' + id) && v) $('#' + id).value = v;
  };
  set('ciFirst', first.slice(0, 30));
  set('ciLast', last.slice(0, 30));
  set('ciMail', mail);
  ciKeep();
  ciDraw();
}
/* what this one person brings with them, for the server, and the coach's own copy of it */
async function ciStart() {
  const st = CO.starter || {},
    start = {},
    mine = {};
  if (st.ck) start.wd = mine.wd = CI.wd;
  const prog = CI.pid && (TEMPLATES.find(t => t.id === CI.pid) || S.progs[CI.pid]);
  if (prog) {
    start.prog = { p: progForClient(prog) };
    mine.pid = CI.pid;
  }
  if (CI.pkg !== (st.pkg || '')) {
    const pk = CI.pkg ? await cgPkgKit(CI.pkg, st.pkgWhen) : null;
    start.pkg = pk || 'none';
    mine.pkg = pk ? CI.pkg : 'none';
    mine.pkgWhen = st.pkgWhen === 'mon' ? 'mon' : 'now';
  }
  if (CI.photos) {
    const why = CI.why.trim().slice(0, 120);
    start.upd = { what: START_WHAT, why };
    mine.upd = START_WHAT;
    mine.why = why;
  }
  return { start, mine };
}
A.cgInviteGo = async () => {
  ciKeep();
  const me = ($('#ciMe').value || '').trim(),
    name = fullName(CI.first, CI.last),
    mail = (CI.mail || '').toLowerCase();
  if (!me) return toast('Add your name first.');
  if (!CI.first.trim()) return toast('Add their first name.');
  if (mail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return toast('That email does not look right.');
  const go = $('#ciGo');
  go.disabled = true;
  // a team's owner adding a client for one of their coaches: the invitation is that coach's (08vw-team.js)
  if (CI.coach) return tmInviteForGo(CI, name, mail, go);
  try {
    const api = await cgApi(),
      inv = await api.invite(me, name, mail || null);
    if (!P.coachName) {
      P.coachName = me;
      saveProfile();
    }
    // what was chosen for them: kept with the invitation, and in the coach's own record
    let kept = true;
    try {
      const { start, mine } = await ciStart();
      if (Object.keys(start).length) await api.inviteStart(inv.id, start);
      CO.invStart = { ...(CO.invStart || {}), [inv.id]: mine };
      saveCO();
    } catch (e) {
      kept = false;
    }
    // a fee and term typed with them (08vx-terms.js), starting today
    if (!(await ciTermPut(inv.id, name))) kept = false;
    // remembered for the next client: the start photos and the coach's line with them
    CO.starter = { ...(CO.starter || {}), startPhotos: CI.photos, startWhy: CI.why === START_WHY ? '' : CI.why };
    if (!CO.starter.startWhy) delete CO.starter.startWhy;
    saveCO();
    await cgLoad(true);
    // made for someone in the Sales pipeline: the lead keeps the code, so it joins the client when they accept
    if (CI.lead) await slInviteMade(CI.lead, inv.code);
    render(); // the invitation shows on the Clients screen behind this sheet
    const msg = inviteMessage(name, me, cgInviteLink(inv.code));
    // with an email, Ember sends the invitation itself once the owner has set up an email sender
    const sent = mail ? await emailInvite(inviteAccess, inv.id) : { sent: false },
      mailed = mail ? inviteEmailWords(sent, mail) : '';
    const first = CI.first.trim();
    CI.made = 1;
    const known = !!ciWaTo(),
      // with their number known, WhatsApp opens at them with the words ready, so it leads
      wa = kind =>
        `<a class="btn ${kind}" href="https://wa.me/${esc(ciWaTo())}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener noreferrer" id="ciWa">${known ? 'Open WhatsApp' : 'WhatsApp'}</a>`,
      main = known ? 'ghost' : 'ember';
    $('#ciOut').innerHTML =
      `<div class="card stack ci-done"><h3>${esc(first)} is added${sent.sent ? '' : '. Now send the invitation'}</h3>${mailed ? '' : `<p class="small">Nothing has gone to ${esc(first)} yet. Send this from your own phone or computer, and they are a client once they accept.</p>`}${kept ? '' : `<p class="small" id="ciNotKept">The invitation is made, but what you chose for ${esc(first)} could not be saved. Set it from their page once they accept.</p>`}${mailed ? `<p class="small" id="ciMailed">${esc(mailed)}</p>` : ''}<div class="tiny muted">${esc(first)}'s code</div><div class="sq-code">${esc(inv.code)}</div>
      <p class="small ci-msg" id="ciMsg">${esc(msg)}</p>
      <div class="row" style="gap:8px;flex-wrap:wrap">${known ? wa('ember') : ''}${navigator.share ? `<button class="btn ${main}" data-act="cgInviteShare" data-code="${esc(inv.code)}" data-name="${esc(name)}">${ic('send')} Send the message</button>` : `<button class="btn ${main}" data-act="cgInviteCopyMsg" data-code="${esc(inv.code)}" data-name="${esc(name)}">${ic('copy')} Copy the message</button>`}${known ? '' : wa('ghost')}<button class="btn ghost" data-act="cgInviteCopy" data-code="${esc(inv.code)}">${ic('link')} Copy the link</button><button class="btn ghost" data-act="cgInviteQr" data-code="${esc(inv.code)}">Show a QR code</button></div>
      <div id="ciQr"></div><p class="tiny muted">Send it however you like: WhatsApp, a text or an email. It works once.</p></div>`;
    // the form is put away, so the one thing left to do is the one thing on the screen
    $('#ciB').classList.add('ci-made');
    $('#ciB').scrollTop = 0;
    go.textContent = 'Add another client';
    go.classList.add('ghost');
    go.dataset.act = 'ciAgain';
    go.disabled = false;
  } catch (e) {
    go.disabled = false;
    toast(cgWhy(e));
  }
};
/* the lead's own number where the invitation came from one, so WhatsApp opens at them; else WhatsApp asks who */
const ciWaTo = () => phoneKey(((CI.lead && slLead(CI.lead)) || {}).phone);
/* a clean sheet for the next person, keeping the coach's own choices of day, package and photos */
A.ciAgain = () => {
  for (const id of ['ciFirst', 'ciLast', 'ciMail']) $('#' + id).value = '';
  $('#ciProg').value = '';
  Object.assign(CI, { first: '', last: '', mail: '', pid: '', made: 0, lead: '' });
  $('#ciOut').innerHTML = '';
  const go = $('#ciGo');
  go.textContent = 'Make the invitation';
  go.classList.remove('ghost');
  $('#ciB').classList.remove('ci-made');
  go.dataset.act = 'cgInviteGo';
  ciDraw();
  $('#ciFirst').focus();
};
