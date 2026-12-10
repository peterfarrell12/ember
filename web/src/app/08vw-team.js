/* ================= a coaching team (Cillian's feedback of 8 December 2026, piece C1) =================
   A coaching business can be several coaches under one owner. Each client still belongs to one coach. This
   file is the team's screens; its rules are in team.js and the database's side in
   supabase/migrations/20261226100000_coach_teams.sql.

   - The owner makes a team and invites coaches with a link, as a client is invited. Tab `team`: one side bar
     entry on a computer, a Home shortcut on a phone.
   - A client's say comes first. Someone whose coach is in a team is asked once, in the coach's box on Today,
     and can switch it on or off under Your coach. It is off until they switch it on.
   - The owner then has every such client in one list with an "All coaches" filter, and opens one to see where
     they stand, their check-ins with the coach's replies, their app as they see it (the read-only lens) and
     the conversation, which the owner can write into as themselves.

   The rules that hold: everything the owner reads comes through the coach_team_* functions, which give the
   copy the client's own app sends and never a client's rows; never a cycle, never a progress photo; a client
   who has not agreed is counted and never named; the owner sets nothing for a coach's client, so a team
   client is never in clientList() (the owner's own desk, queue, rules, broadcasts and widgets stay their own
   clients only); a coach in a team does not see another coach's clients; nothing here goes to Ember AI.
   The browser test stands in for the server with window.__teamStand, honoured only in the device-only mode. */
const TM = {
  mine: undefined, // undefined: not asked yet; null: no team
  clients: [],
  at: 0,
  busy: false,
  coach: '', // the coach the list is filtered to, '' for all coaches
  q: '',
  open: '', // the link of the client that is open
  one: {}, // link id -> what coach_team_client gave
  th: {}, // link id -> the conversation, as the chat draws it
  timer: 0,
};
const tmStand = () => !Store.durable && guided() && !!window.__teamStand;
const teamOn = () => (coachingOn() || tmStand()) && !DEMO;
const tmApi = async () => (tmStand() ? window.__teamStand : await cgApi());
const tmOwner = () => !!TM.mine && TM.mine.role === 'owner';
const tmLink = code => siteBase() + TEAM_HASH + code;
const TM_WHY = {
  not_found: 'That code is not right, or it has already been used. Ask the team’s owner for a new one.',
  own_invite: 'That is your own invitation. Send it to the coach you are inviting.',
  in_team: 'You are already in a team. Leave it first, from Team.',
  has_team: 'You already run a team of your own, so you cannot join another.',
  too_many: 'A team can have up to ' + TEAM_MAX + ' coaches for now.',
};
const tmWhy = e => TM_WHY[e && e.code] || 'That did not go through. Check your connection and try again.';
const tmRedraw = () => S.tab === 'team' && isCoach() && !sheets.length && render();

/* ---------- loading: the team I own or am in, and for an owner the clients who agreed ---------- */
async function tmLoad(force) {
  if (!teamOn() || TM.busy || (!force && Date.now() - TM.at < 5000)) return;
  TM.busy = true;
  const before = TM.mine === undefined ? '' : JSON.stringify([TM.mine, TM.clients]); // the first answer always draws
  try {
    const api = await tmApi();
    TM.mine = (await api.teamMine()) || null;
    TM.clients = tmOwner() ? (await api.teamClients()) || [] : [];
    TM.at = Date.now();
    if (TM.open && !TM.clients.some(c => c.link === TM.open)) tmShut(); // they switched it off, or their coach left
  } catch (e) {
    if (TM.mine === undefined) TM.mine = null;
  }
  TM.busy = false;
  if (JSON.stringify([TM.mine, TM.clients]) !== before) tmRedraw();
}
/* a team client in the shape the coach's cards read: the copy their app sends, and nothing of the owner's own */
function tmClient(link) {
  const r = TM.clients.find(c => c.link === link);
  if (!r) return null;
  const one = TM.one[link],
    d = (one && one.data) || {};
  return {
    id: 't:' + r.uid,
    kind: 'live',
    uid: r.uid,
    link: r.link,
    name: r.name,
    goal: r.goal || '',
    st: d.st || r.st || {},
    ev: d.ev || r.ev || [],
    share: r.share || {},
    view: d.view || null,
    tm: { coach: r.coach, coachName: coachName(TM.mine.members, r.coach), since: r.since, at: r.at },
    msgs: [],
    notes: [],
  };
}
async function tmOpenLoad(link) {
  try {
    const api = await tmApi();
    TM.one[link] = await api.teamClient(link);
    TM.th[link] = teamThread(await api.teamMessages(link, 0));
  } catch (e) {
    if (e && e.code === 'not_found') {
      // no longer theirs to see
      tmShut();
      await tmLoad(true);
      return render();
    }
  }
  if (TM.open === link) tmRedraw();
}
/* while a client is open, the conversation is looked at again every few seconds */
async function tmTick() {
  const link = TM.open;
  if (!link || S.tab !== 'team' || !isCoach()) return tmShut(true);
  try {
    const th = teamThread(await (await tmApi()).teamMessages(link, 0));
    if (JSON.stringify(th) === JSON.stringify(TM.th[link] || [])) return;
    TM.th[link] = th;
    tmChatDraw(true);
  } catch (e) {}
}
function tmShut(keep) {
  clearInterval(TM.timer);
  TM.timer = 0;
  if (!keep) TM.open = '';
}

/* ---------- the page ---------- */
function tmPage() {
  if (TM.mine === undefined || Date.now() - TM.at > 5000) tmLoad();
  const desk = coDesk(),
    wrap = inner => `<div class="tm ${desk ? 'tm-desk' : ''}" id="tmPage" data-tour="team.page">${inner}</div>`;
  if (TM.mine === undefined)
    return wrap(`${tmHead('Team', '')}<section class="card"><p class="empty">Looking for your team.</p></section>`);
  if (!TM.mine) return wrap(tmNone());
  if (!tmOwner()) return wrap(tmMember());
  if (TM.open && tmClient(TM.open)) return wrap(tmOne());
  return wrap(tmOwnerPage());
}
const tmHead = (title, sub, right = '') =>
  coDesk()
    ? cdHead(title, sub, right)
    : `<div class="between tm-h"><h2 class="sec-h" style="font-size:22px">${title}</h2><div class="row" style="gap:8px">${right}</div></div>${sub ? `<p class="small muted">${sub}</p>` : ''}`;

/* nobody's team yet: make one, or join one with a code */
function tmNone() {
  const me = (CG.page && CG.page.name) || P.coachName || '';
  return `${tmHead('Team', 'For a coaching business with more than one coach')}
  <section class="card stack" id="tmMake"><h2>Start a team</h2>
    <p class="small">You invite your coaches, and each keeps their own clients. A client who switches it on can also be seen by you: where they stand, their check-ins and the conversation with their coach, which you can write in. Nothing is shared until a client says yes.</p>
    <label class="f">The team’s name<input class="inp" id="tmName" maxlength="40" placeholder="Your business" autocomplete="organization"></label>
    <label class="f">Your name, as coaches and clients will read it<input class="inp" id="tmMe" maxlength="40" value="${esc(me)}" autocomplete="name"></label>
    <button class="btn ember" data-act="tmMake" style="align-self:flex-start">${ic('users')} Start the team</button></section>
  <section class="card stack" id="tmJoinCard"><h2>Join a team</h2><p class="small muted">Has the owner of a team sent you a link or a code? Your clients stay yours.</p><button class="btn ghost" data-act="tmJoin" style="align-self:flex-start">${ic('link')} Enter a code</button></section>`;
}
A.tmMake = async (d, el) => {
  const name = ($('#tmName').value || '').trim(),
    me = ($('#tmMe').value || '').trim();
  if (!name) return toast('Give the team a name.');
  if (!me) return toast('Add your name, as coaches and clients will read it.');
  if (el) el.disabled = true;
  try {
    await (await tmApi()).teamMake(name, me);
    await tmLoad(true);
    render();
    toast('Your team is ready. Invite your first coach.', 'good');
  } catch (e) {
    if (el) el.disabled = false;
    toast(tmWhy(e));
  }
};

/* a coach in someone's team: what it means, and the way out */
function tmMember() {
  const t = TM.mine,
    n = t.clients || 0,
    a = t.agreed || 0;
  return `${tmHead(esc(t.name), 'Run by ' + esc(t.owner_name))}
  <section class="card stack" id="tmMine"><div class="between"><h2>You are in this team</h2><span class="pill good">Joined</span></div>
    <p class="small" id="tmMineN">${n ? `${a} of your ${n} ${n === 1 ? 'client' : 'clients'} ${a === 1 ? 'has' : 'have'} switched on sharing with ${esc(t.owner_name)}.` : `None of your clients is asked anything until you have one.`} Each of them chooses, and can change their mind at any time.</p>
    <ul class="tm-pts small">${teamJoinWords({ team: t.name, owner: t.owner_name })
      .map(w => `<li>${esc(w)}</li>`)
      .join('')}</ul>
    <button class="btn ghost" data-act="tmLeaveAsk" style="align-self:flex-start">Leave the team</button></section>`;
}
A.tmLeaveAsk = () => {
  const t = TM.mine;
  if (!t || tmOwner()) return;
  openSheet(
    `${sh('Leave ' + t.name + '?')}<div class="sheet-b"><p>${esc(t.owner_name)} stops seeing your clients at once, and can no longer write to them. Your clients, and everything you set for them, stay exactly as they are.</p><p class="small muted">To join again you will need a new invitation, and your clients would be asked again.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="tmLeave">Leave the team</button></div>`,
  );
};
A.tmLeave = async (d, el) => {
  if (el) el.disabled = true;
  try {
    await (await tmApi()).teamLeave();
    closeAll();
    await tmLoad(true);
    render();
    toast('You have left the team.');
  } catch (e) {
    if (el) el.disabled = false;
    toast(tmWhy(e));
  }
};

/* ---------- the owner's page: the team in figures, the clients who agreed, the coaches ---------- */
/* where a client stands, from the short summary their app sends: the same words the owner's own desk uses */
function tmState(r) {
  const al = alertsFor(r.st);
  return {
    al,
    k: clientState({ alerts: al, since: r.since ? dkey(new Date(r.since)) : '', today: today() }),
  };
}
const TM_TONE = { look: 'bad', quiet: 'gold', new: 'ice', ok: 'good' };
function tmCk(r) {
  const ck = r.ck;
  if (!ck) return '<span class="muted">–</span>';
  return ck.answered
    ? `<span class="pill good">Answered</span><span class="tiny muted" style="display:block">Week of ${shortDate(ck.week)}</span>`
    : `<span class="pill gold">With their coach</span><span class="tiny muted" style="display:block">Sent ${niceDate(dkey(new Date(ck.at))).toLowerCase()}</span>`;
}
function tmOwnerPage() {
  const t = TM.mine,
    n = teamCounts(t.members),
    on = t.members.filter(m => m.status === 'active'),
    rows = teamFilter(TM.clients, { coach: TM.coach, q: TM.q }),
    pill = (id, label, count) =>
      `<button class="tm-p" data-act="tmCoach" data-id="${esc(id)}" aria-pressed="${TM.coach === id}">${esc(label)}<b>${count}</b></button>`;
  const figs = `<div class="tm-figs" id="tmFigs">${[
    [n.coaches, n.coaches === 1 ? 'Coach' : 'Coaches', n.invited ? n.invited + ' invited' : ''],
    [n.clients, n.clients === 1 ? 'Client in the team' : 'Clients in the team', 'With their own coach'],
    [n.agreed, 'You can see', n.clients - n.agreed > 0 ? n.clients - n.agreed + ' have not switched it on' : ''],
  ]
    .map(
      ([v, l, s]) =>
        `<div class="tm-fig"><b class="tn">${v}</b><span>${l}</span>${s ? `<small class="muted">${s}</small>` : ''}</div>`,
    )
    .join('')}</div>`;
  const list = !TM.clients.length
    ? `<section class="card stack" id="tmEmpty"><h2>Clients</h2><p class="empty">${on.length ? 'No client has switched this on yet. Each client of a coach in your team is asked once in their app, on Today, and can switch it on under Your coach.' : 'Invite a coach to begin. Their clients are then asked, one by one, whether you may see what they share.'}</p></section>`
    : `<section class="card stack tm-list" id="tmList"><div class="between"><h2>Clients</h2><label class="tm-q">${ic('search')}<input class="inp" id="tmQ" type="search" placeholder="Find a client" value="${esc(TM.q)}" data-on="tmQ" aria-label="Find a client"></label></div>
      <div class="tm-ps" role="group" aria-label="Filter by coach" data-tour="team.filter">${pill('', 'All coaches', TM.clients.length)}${on.map(m => pill(m.coach, m.name || 'A coach', TM.clients.filter(c => c.coach === m.coach).length)).join('')}</div>
      <div id="tmRows">${tmRows(rows)}</div>
      <p class="tiny muted">Only clients who switched this on are here. You see what each shares with their own coach; what their coach set for them stays the coach’s to change.</p></section>`;
  return `${tmHead(esc(t.name), 'Your coaches and the clients who chose to share with you', `<button class="btn sm ghost" data-act="tmEdit">${ic('edit')} Edit</button><button class="btn sm ember" data-act="tmInvite">${ic('plus')} Invite a coach</button>`)}${figs}${list}${tmCoachesCard()}`;
}
function tmRows(rows) {
  if (!rows.length) return `<p class="empty">No client matches that.</p>`;
  const who = r => coachName(TM.mine.members, r.coach);
  if (!coDesk())
    return rows
      .map(r => {
        const s = tmState(r);
        return `<button class="crow" data-act="tmOpen" data-id="${esc(r.link)}"><span class="av">${esc(initials(r.name))}</span><span class="grow"><b class="ell" style="display:block">${esc(r.name)}</b><span class="small muted ell" style="display:block">With ${esc(who(r))}${s.al[0] ? ' · ' + esc(s.al[0]) : ''}</span></span><span class="cr"><span class="pill ${TM_TONE[s.k] || ''}">${esc(dhStateName(s.k))}</span></span></button>`;
      })
      .join('');
  return `<div class="ctab-w"><table class="ctab tm-tab"><thead><tr><th>Client</th><th>Coach</th><th>Where they stand</th><th>Check-in</th><th>Food logged</th><th>Sessions, 7 days</th><th>Last active</th></tr></thead><tbody>${rows
    .map(r => {
      const s = tmState(r),
        st = r.st || {},
        c = { kind: 'live' };
      return `<tr data-act="tmOpen" data-id="${esc(r.link)}" role="button" tabindex="0" aria-label="Open ${esc(r.name)}">
        <td><span class="row" style="gap:10px"><span class="av sm">${esc(initials(r.name))}</span><b class="ell">${esc(r.name)}</b></span></td>
        <td><span class="small">${esc(who(r))}</span></td>
        <td><span class="pill ${TM_TONE[s.k] || ''}">${esc(dhStateName(s.k))}</span>${s.al[0] ? `<span class="tiny muted" style="display:block">${esc(s.al[0])}</span>` : ''}</td>
        <td>${tmCk(r)}</td><td>${CD_COLS.food[2](c, st)}</td><td>${CD_COLS.sess[2](c, st)}</td><td>${CD_COLS.last[2](c, st)}</td></tr>`;
    })
    .join('')}</tbody></table></div>`;
}
A.tmCoach = ({ id }) => {
  TM.coach = id || '';
  render();
};
I.tmQ = el => {
  TM.q = el.value;
  const at = $('#tmRows');
  if (at) at.innerHTML = tmRows(teamFilter(TM.clients, { coach: TM.coach, q: TM.q }));
};
function tmCoachesCard() {
  const ms = TM.mine.members;
  return `<section class="card stack" id="tmCoaches" data-tour="team.coaches"><div class="between"><h2>Coaches</h2><button class="link" data-act="tmInvite">Invite a coach</button></div>${
    ms.length
      ? ms
          .map(m =>
            m.status === 'active'
              ? `<div class="tm-m"><span class="av sm">${esc(initials(m.name || 'Coach'))}</span><span class="grow"><b class="ell" style="display:block">${esc(m.name || 'A coach')}</b><span class="small muted">${m.clients || 0} ${m.clients === 1 ? 'client' : 'clients'}${notAgreedWords(m) ? ' · ' + notAgreedWords(m) : m.clients ? ' · all switched on' : ''}</span></span><button class="btn sm ghost" data-act="tmRemoveAsk" data-id="${esc(m.id)}">Remove</button></div>`
              : `<div class="tm-m"><span class="av sm">${ic('link')}</span><span class="grow"><b class="ell" style="display:block">${esc(m.name || 'A coach')}</b><span class="small muted">Invited. Code <span class="tn" style="letter-spacing:.08em">${esc(m.code || '')}</span></span></span><button class="btn sm ghost" data-act="tmCopy" data-code="${esc(m.code || '')}">${ic('copy')} Copy link</button><button class="icon-btn" data-act="tmRemoveAsk" data-id="${esc(m.id)}" aria-label="Take this invitation back">${ic('x')}</button></div>`,
          )
          .join('')
      : `<p class="empty">Nobody yet. Invite a coach with a link; they keep their own clients.</p>`
  }<p class="tiny muted">A coach sees only their own clients. You are told how many clients each has; a client is named to you only after they switch it on.</p></section>`;
}
A.tmInvite = () => {
  if (!tmOwner()) return;
  openSheet(
    `${sh('Invite a coach')}<div class="sheet-b"><p class="small">They get a link to join ${esc(TM.mine.name)}. Their clients stay theirs, and each client then chooses whether you may see what they share.</p><label class="f">Their name<input class="inp" id="tmInvN" maxlength="40" autocomplete="off"></label></div><div class="sheet-f"><button class="btn ember" data-act="tmInviteGo">Make the link</button></div>`,
  );
};
A.tmInviteGo = async (d, el) => {
  const name = ($('#tmInvN').value || '').trim();
  if (!name) return toast('Add their name.');
  if (el) el.disabled = true;
  try {
    const out = await (await tmApi()).teamInvite(name);
    closeAll();
    await tmLoad(true);
    render();
    tmShare(out.code, name);
  } catch (e) {
    if (el) el.disabled = false;
    toast(tmWhy(e));
  }
};
const tmInviteText = code =>
  `Join ${TM.mine.name} on Ember: ${tmLink(code)}\nOr open Team in your coach view and enter the code ${code}. Your clients stay yours.`;
function tmShare(code, name) {
  openSheet(
    `${sh('Send this to ' + (name || 'your coach'))}<div class="sheet-b"><p class="small">The link works once. They need a coach account on Ember first.</p><textarea class="inp" id="tmInvText" readonly style="min-height:110px">${esc(tmInviteText(code))}</textarea></div><div class="sheet-f"><button class="btn ember" data-act="tmCopy" data-code="${esc(code)}">${ic('copy')} Copy</button></div>`,
  );
}
A.tmCopy = ({ code }) => copyText(tmInviteText(code), 'Copied. Send it to your coach.');
A.tmRemoveAsk = ({ id }) => {
  const m = tmOwner() && TM.mine.members.find(x => x.id === id);
  if (!m) return;
  const on = m.status === 'active',
    n = esc(m.name || 'this coach');
  openSheet(
    `${sh(on ? 'Remove ' + (m.name || 'this coach') + '?' : 'Take the invitation back?')}<div class="sheet-b"><p>${on ? `You stop seeing ${n}’s clients at once and can no longer write to them. ${n} keeps every client and everything set for them; nothing changes for the clients.` : `The link you sent ${n} stops working.`}</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="tmRemove" data-id="${esc(m.id)}">${on ? 'Remove from the team' : 'Take it back'}</button></div>`,
  );
};
A.tmRemove = async ({ id }, el) => {
  if (el) el.disabled = true;
  try {
    await (await tmApi()).teamRemove(id);
    closeAll();
    await tmLoad(true);
    render();
    toast('Done.');
  } catch (e) {
    if (el) el.disabled = false;
    toast(tmWhy(e));
  }
};
A.tmEdit = () => {
  if (!tmOwner()) return;
  const t = TM.mine;
  openSheet(
    `${sh('Your team')}<div class="sheet-b"><label class="f">The team’s name<input class="inp" id="tmName" maxlength="40" value="${esc(t.name)}"></label><label class="f">Your name, as coaches and clients read it<input class="inp" id="tmMe" maxlength="40" value="${esc(t.owner_name)}"></label><button class="link" data-act="tmDropAsk" style="align-self:flex-start;color:var(--bad)">Close the team</button></div><div class="sheet-f"><button class="btn ember" data-act="tmSave">Save</button></div>`,
  );
};
A.tmSave = async (d, el) => {
  const name = ($('#tmName').value || '').trim(),
    me = ($('#tmMe').value || '').trim();
  if (!name || !me) return toast('Both names are needed.');
  if (el) el.disabled = true;
  try {
    await (await tmApi()).teamSet(name, me);
    closeAll();
    await tmLoad(true);
    render();
    toast('Saved.', 'good');
  } catch (e) {
    if (el) el.disabled = false;
    toast(tmWhy(e));
  }
};
A.tmDropAsk = () => {
  closeAll();
  openSheet(
    `${sh('Close ' + TM.mine.name + '?')}<div class="sheet-b"><p>Every coach is out of the team and you stop seeing their clients at once. Each coach keeps their clients and everything set for them. Your own clients are not touched.</p><p class="small muted">This cannot be undone: a new team would invite the coaches again, and their clients would be asked again.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="tmDrop">Close the team</button></div>`,
  );
};
A.tmDrop = async (d, el) => {
  if (el) el.disabled = true;
  try {
    await (await tmApi()).teamDrop();
    closeAll();
    tmShut();
    await tmLoad(true);
    render();
    toast('The team is closed.');
  } catch (e) {
    if (el) el.disabled = false;
    toast(tmWhy(e));
  }
};

/* ---------- a coach joins: from a link (…#team=CODE) or a code typed on the Team page ---------- */
let TJ = null;
function tmNoteInvite() {
  const code = teamCode(location.hash);
  if (!code) return;
  LS.set('ember:teamcode', code);
  history.replaceState(null, '', location.pathname + location.search);
}
tmNoteInvite();
window.addEventListener('hashchange', () => {
  tmNoteInvite();
  tmOfferInvite();
});
/* offered once the app is open on someone who coaches; anyone else is told what it is for */
function tmOfferInvite() {
  const code = LS.get('ember:teamcode');
  if (!code || !coachingOn() || !S.ready || !P.onboarded || sheets.length || celeOpen || DEMO) return;
  LS.del('ember:teamcode');
  if (!amCoach() && !isCoach())
    return toast('That link invites a coach to a team. Set up as a coach first, then open it again.');
  A.tmJoin({ code });
}
A.tmJoin = ({ code } = {}) => {
  if (!teamOn()) return;
  TJ = { code: code || '', from: null, err: '' };
  openSheet(
    `${sh('Join a team')}<div class="sheet-b" id="tjBody"></div><div class="sheet-f"><button class="btn ember" data-act="tmJoinGo" id="tjGo">Join the team</button></div>`,
    true,
  );
  tjDraw();
  if (TJ.code) tjLook();
};
async function tjLook() {
  try {
    const info = await (await tmApi()).teamPeek(TJ.code);
    if (!TJ) return;
    TJ.from = info.own ? null : info;
    TJ.err = info.own ? tmWhy({ code: 'own_invite' }) : '';
  } catch (e) {
    if (!TJ) return;
    TJ.from = null;
    TJ.err = tmWhy(e);
  }
  tjDraw();
}
function tjDraw() {
  const b = $('#tjBody');
  if (!b || !TJ) return;
  const name = $('#tjName') ? $('#tjName').value : (CG.page && CG.page.name) || P.coachName || '';
  b.innerHTML = `${TJ.from ? `<div class="banner">${ic('users')}<span><b>${esc(TJ.from.owner)}</b> has invited you to join <b>${esc(TJ.from.team)}</b>.</span></div>` : ''}${TJ.err ? `<div class="banner">${ic('label')}<span>${esc(TJ.err)}</span></div>` : ''}
    <label class="f">Code from the team’s owner<input class="inp" id="tjCode" value="${esc(TJ.code)}" maxlength="8" autocapitalize="characters" autocomplete="off" spellcheck="false" style="letter-spacing:.12em;text-transform:uppercase" data-on="tjCode"></label>
    <label class="f">Your name, as the owner will see it<input class="inp" id="tjName" maxlength="40" value="${esc(name)}" autocomplete="name"></label>
    ${
      TJ.from
        ? `<ul class="tm-pts small" id="tjPts">${teamJoinWords(TJ.from)
            .map(w => `<li>${esc(w)}</li>`)
            .join('')}</ul>`
        : ''
    }`;
}
I.tjCode = el => {
  TJ.code = el.value.trim().toUpperCase();
  if (TJ.code.length === 8) tjLook();
};
A.tmJoinGo = async () => {
  const code = ($('#tjCode').value || '').trim().toUpperCase(),
    name = ($('#tjName').value || '').trim();
  if (code.length !== 8) return toast('Enter the eight-character code from the team’s owner.');
  if (!name) return toast('Add the name the owner will see.');
  const go = $('#tjGo');
  go.disabled = true;
  try {
    await (await tmApi()).teamJoin(code, name);
    TJ = null;
    closeAll();
    await tmLoad(true);
    if (isCoach()) A.tab({ tab: 'team' });
    else render();
    toast('You are in ' + (TM.mine ? TM.mine.name : 'the team') + '.', 'good');
  } catch (e) {
    go.disabled = false;
    TJ.err = tmWhy(e);
    tjDraw();
  }
};

/* ---------- one client of a coach in the team, as the owner sees them ---------- */
A.tmOpen = ({ id }) => {
  if (!tmOwner() || !TM.clients.some(c => c.link === id)) return;
  TM.open = id;
  clearInterval(TM.timer);
  TM.timer = setInterval(tmTick, 4000);
  tmOpenLoad(id);
  render();
  const m = $('#main');
  if (m) m.scrollTop = 0;
};
// Settings and anywhere else that says Team go to the page
A.tmGo = () => {
  closeAll();
  tmShut();
  A.tab({ tab: 'team' });
};
A.tmBack = () => {
  tmShut();
  render();
};
/* the coach's own area cards, drawn from the same shared copy, as something to read and not a way into a section */
const tmArea = html =>
  html
    .replace(/^<button class="card ov-a" data-act="ccTab" data-t="[a-z]+"/, '<div class="card ov-a tm-a"')
    .replace(/<span class="ov-go">.*?<\/span><\/button>$/, '</div>')
    .replace(/ for you\./g, ' for their coach.');
function tmChecks(c, one) {
  const cks = ((one && one.checkins) || []).slice(0, 4);
  if (!one) return '';
  return `<section class="card stack wide" id="tmCks"><h2>Check-ins</h2>${
    cks.length
      ? cks
          .map(k => {
            const ans = (Array.isArray(k.answers) ? k.answers : []).filter(a => a && a.q && a.a != null && !a.skip);
            return `<details class="tm-ck"><summary><b>${esc(k.title || (k.kind === 'consult' ? 'Consultation' : 'Check-in'))}</b><span class="small muted">Week of ${shortDate(k.week)}</span>${k.feedback ? '<span class="pill good">Answered</span>' : '<span class="pill gold">With their coach</span>'}</summary><div class="stack" style="gap:8px;padding-top:8px">${
              ans
                .map(
                  a =>
                    `<p class="small"><span class="muted">${esc(a.q)}</span><br>${esc(Array.isArray(a.a) ? a.a.join(', ') : String(a.a))}</p>`,
                )
                .join('') || '<p class="small muted">No answers in it.</p>'
            }${k.feedback ? `<div class="tm-fb"><b class="tiny muted">${esc(c.tm.coachName)} replied</b><p class="small" style="white-space:pre-wrap">${esc(k.feedback)}</p></div>` : ''}</div></details>`;
          })
          .join('')
      : `<p class="empty">No check-in sent yet.</p>`
  }<p class="tiny muted">Replying to a check-in is ${esc(c.tm.coachName)}’s to do.</p></section>`;
}
function tmOne() {
  const c = tmClient(TM.open),
    one = TM.one[TM.open],
    first = esc(c.name.split(' ')[0]),
    coach = esc(c.tm.coachName),
    on = cgAreas(c.share),
    D = cvData(c),
    since = c.tm.since ? dkey(new Date(c.tm.since)) : '';
  const head = `<div class="tm-oh"><button class="icon-btn" data-act="tmBack" aria-label="Back to the team">${ic('chev-l')}</button><span class="av">${esc(initials(c.name))}</span><div class="grow" style="min-width:0"><h1 class="ell">${esc(c.name)}</h1><p class="small muted">Coached by ${coach}${since ? ' since ' + niceDate(since).replace(/^(Today|Yesterday)$/, w => w.toLowerCase()) : ''}${c.goal ? ' · ' + esc(c.goal) : ''}</p></div>${c.view ? `<button class="btn sm ghost" data-act="tmLens">${ic('search')} See their app</button>` : ''}</div>`;
  const note = `<div class="banner" id="tmNote">${ic('users')}<span>You are seeing what ${first} shares with ${coach}: ${on.length ? cgList(on).toLowerCase() : 'nothing yet'}. ${first} switched this on and can switch it off. You can read and write in the conversation; anything set for ${first} is ${coach}’s to change.</span></div>`;
  const cards = !one
    ? `<section class="card wide"><p class="empty">Fetching what ${first} shares.</p></section>`
    : `<div class="tm-seg">${ovSeg()}</div>${[ovFood, ovTrain, ovWeight, ovWell].map(f => tmArea(f(c, D))).join('')}${tmChecks(c, one)}`;
  return `${head}${note}<div class="tm-one"><div class="tm-cards">${cards}</div>${tmChat(c)}</div>`;
}
/* the read-only lens: their app as they see it, from the same copy (08l-coaching.js) */
A.tmLens = () => {
  const c = tmClient(TM.open);
  if (!c || !c.view) return toast('They have not shared anything to show yet.');
  cgLens(c, { team: c.link });
};

/* the conversation the client has with their coach; the owner writes into it as themselves */
function tmChat(c) {
  const first = esc(c.name.split(' ')[0]);
  return `<section class="card tm-chat" id="tmChat"><div class="between"><h2>Conversation</h2><span class="tiny muted">${first} and ${esc(c.tm.coachName)}</span></div><div class="chat tm-chat-b" id="tmBody" aria-live="polite">${tmChatRows(c)}</div><div class="tm-chat-f"><textarea class="inp" id="tmT" rows="2" maxlength="4000" placeholder="Write to ${first}" aria-label="Write to ${first}"></textarea><button class="btn ember" data-act="tmSend" aria-label="Send">${ic('send')}</button></div><p class="tiny muted">Goes into this one conversation, under your name. ${first} and ${esc(c.tm.coachName)} both read it.</p></section>`;
}
function tmChatRows(c) {
  const th = TM.th[c.link];
  if (!th) return `<p class="empty">Fetching the conversation.</p>`;
  if (!th.length) return `<p class="empty">Nothing said yet.</p>`;
  return msgRuns(th.slice(-80), {
    mine: 'o',
    who: m => (m.f === 'c' ? c.tm.coachName : c.name.split(' ')[0]),
  }).join('');
}
function tmChatDraw(stick) {
  const b = $('#tmBody'),
    c = TM.open && tmClient(TM.open);
  if (!b || !c) return;
  const near = stick && b.scrollHeight - b.scrollTop - b.clientHeight < 140;
  b.innerHTML = tmChatRows(c);
  if (near || !stick) b.scrollTop = b.scrollHeight;
}
A.tmSend = async (d, el) => {
  const box = $('#tmT'),
    text = ((box && box.value) || '').trim(),
    link = TM.open;
  if (!text || !link) return;
  if (el) el.disabled = true;
  try {
    const api = await tmApi();
    await api.teamSend(link, text);
    box.value = '';
    TM.th[link] = teamThread(await api.teamMessages(link, 0));
    tmChatDraw();
  } catch (e) {
    toast(e && e.code === 'not_found' ? 'They are no longer sharing with you.' : tmWhy(e));
  }
  if (el) el.disabled = false;
};

/* ================= the client's side: their say ================= */
/* CG.team is the team their coach works in, with whether they agreed (cgLoad asks coach_team_for_me) */
const tmWords = () =>
  teamConsent({ coach: CG.coach ? CG.coach.coach_name : '', team: CG.team.name, owner: CG.team.owner_name });
/* asked once, in the coach's box on Today, until they answer either way (P.tmSeen remembers which team) */
function tmAskCard() {
  if (!hasCoach() || !CG.team || CG.team.ok || P.tmSeen === CG.team.id || CG.coach.status !== 'active' || LENS)
    return '';
  if (cgOwn(CG.coach)) return ''; // a coach trying the client's side is not asked about their own team
  const w = tmWords();
  return `<section class="card stack" id="tmAsk"><div><div class="tiny muted">About your coaching</div><h2>${esc(w.title)}</h2></div><p class="small">${esc(w.lead)}</p><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="tmConsent">Read and choose</button><button class="btn sm ghost" data-act="tmNotNow">Not now</button></div></section>`;
}
A.tmNotNow = () => {
  if (!CG.team) return;
  P.tmSeen = CG.team.id;
  saveProfile();
  render();
  toast('Left off. You can switch it on at any time under Your coach.');
};
/* the screen it is agreed on: nothing is switched on until they press the switch */
A.tmConsent = () => {
  if (!hasCoach() || !CG.team) return;
  const w = tmWords();
  openSheet(
    `${sh(w.title)}<div class="sheet-b" id="tmConsent"><p>${esc(w.lead)}</p><button class="chk" id="tmOkRow" data-act="tmAgree" aria-pressed="${CG.team.ok ? 'true' : 'false'}"><span class="tb"></span><span><b>${esc(w.label)}</b><small class="muted" style="display:block;font-weight:400">${CG.team.ok ? 'On' : 'Off'}</small></span></button><p class="small">${esc(w.sees)}</p><p class="small">${esc(w.off)}</p><p class="tiny muted">${esc(w.never)}</p></div><div class="sheet-f"><button class="btn" data-act="tmConsentDone">Done</button></div>`,
    true,
  );
};
A.tmConsentDone = () => {
  if (CG.team) {
    P.tmSeen = CG.team.id; // answered, either way: Today does not ask again
    saveProfile();
  }
  closeAll();
  render();
};
A.tmAgree = async (d, el) => {
  if (!CG.team) return;
  const on = el.getAttribute('aria-pressed') !== 'true';
  el.setAttribute('aria-pressed', on ? 'true' : 'false');
  try {
    await (await cgApi()).teamAgree(on);
    CG.team.ok = on;
    P.tmSeen = CG.team.id;
    saveProfile();
    const s = el.querySelector('small');
    if (s) s.textContent = on ? 'On' : 'Off';
    toast(
      on
        ? CG.team.owner_name + ' can now see what you share with ' + CG.coach.coach_name + '.'
        : CG.team.owner_name + ' no longer sees anything of yours.',
    );
  } catch (e) {
    el.setAttribute('aria-pressed', on ? 'false' : 'true');
    toast(cgWhy(e));
  }
};
/* the row under Your coach, beside what is shared */
function tmShareRow() {
  if (!CG.team || LENS) return '';
  return `<button class="chk" id="tmShareRow" data-act="tmConsent" aria-pressed="${CG.team.ok ? 'true' : 'false'}"><span class="tb"></span><span><b>${esc(CG.team.owner_name)}, who runs ${esc(CG.team.name)}</b><small class="muted" style="display:block;font-weight:400">${CG.team.ok ? 'Also sees what you share here. Tap to change' : 'Does not see anything of yours. Separate from the rest: tap to choose'}</small></span></button>`;
}
/* the name over a message the team's owner wrote, in the client's and the coach's conversation */
const tmMsgWho = m =>
  m && m.tm
    ? ((CG.team && CG.team.owner_name) || (TM.mine && TM.mine.owner_name) || 'The team’s owner') + ' · runs the team'
    : '';
