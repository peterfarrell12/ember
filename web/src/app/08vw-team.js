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
  tab: 'people', // the owner's tab: people, clients, figures, moves
  figs: null, // what coach_team_figures gave
  figDays: 28,
  figAt: 0,
  moves: [], // what coach_team_moves_mine gave
  mv: null, // the move being asked
};
const tmStand = () => !Store.durable && guided() && !!window.__teamStand;
const teamOn = () => (coachingOn() || tmStand()) && !DEMO;
const tmApi = async () => (TM.sample ? tmSampleApi() : tmStand() ? window.__teamStand : await cgApi());
/* who is looking: the signed-in coach, or the stand-in's owner in the browser test */
const tmMe = () => (TM.sample && 'sx-owner') || (tmStand() && window.__teamStand.me) || Store.uid || '';
const tmOwner = () => !!TM.mine && TM.mine.role === 'owner';
const tmLink = code => siteBase() + TEAM_HASH + code;
const TM_WHY = {
  not_found: 'That code is not right, or it has already been used. Ask the team’s owner for a new one.',
  own_invite: 'That is your own invitation. Send it to the coach you are inviting.',
  in_team: 'You are already in a team. Leave it first, from Team.',
  has_team: 'You already run a team of your own, so you cannot join another.',
  too_many: 'A team can have up to ' + TEAM_MAX + ' coaches for now.',
  too_many_out: 'You have ' + TEAM_MAX + ' invitations out already. Take one back first.',
  expired: 'That invitation has run out. Ask the team’s owner for a new one.',
  has_clients: 'They still have clients, so they stay a coach. Move their clients first, from Moves.',
  not_in_team: 'They are no longer a coach in the team.',
  move_open: 'A move for that client is already under way.',
  bad_day: 'Choose today or a day ahead.',
  plan_limit: 'That coach’s plan is full, so they cannot take on another client.',
  not_allowed: 'That is not something you can do here.',
};
const tmWhy = e => TM_WHY[e && e.code] || 'That did not go through. Check your connection and try again.';
const tmRedraw = () => S.tab === 'team' && isCoach() && !sheets.length && render();

/* ---------- loading: the team I own or am in, and for an owner the clients who agreed ---------- */
async function tmLoad(force) {
  if (!teamOn() || TM.busy || (!force && Date.now() - TM.at < 5000)) return;
  TM.busy = true;
  const before =
    TM.mine === undefined ? '' : JSON.stringify([TM.mine, TM.clients, TM.moves, TM.spot, TM.spots, TM.act]); // the first answer always draws
  try {
    const api = await tmApi();
    TM.mine = (await api.teamMine()) || null;
    TM.clients = tmOwner() ? (await api.teamClients()) || [] : [];
    TM.moves = TM.mine ? (await api.teamMovesMine().catch(() => TM.moves)) || [] : [];
    await tmRunLoad(api); // room, away, spot checks and notes (08vw-teamrun.js)
    TM.at = Date.now();
    if (TM.mine && (tmOwner() || isTeamCoach(TM.mine))) tmFigLoad(force); // Needs you reads late check-ins
    if (TM.open && !TM.clients.some(c => c.link === TM.open)) tmShut(); // they switched it off, or their coach left
  } catch (e) {
    if (TM.mine === undefined) TM.mine = null;
  }
  TM.busy = false;
  if (JSON.stringify([TM.mine, TM.clients, TM.moves, TM.spot, TM.spots, TM.act]) !== before) tmRedraw();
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
// How this works and Set up lead the header on every Team page; the welcome card follows it on a first visit
const tmHead = (title, sub, right = '') => {
  const r = `<span class="row ah-bar">${ahButtons('team')}${right}</span>`;
  return (
    (coDesk()
      ? cdHead(title, sub, r)
      : `<div class="between tm-h"><h2 class="sec-h" style="font-size:22px">${title}</h2><div class="row" style="gap:8px">${r}</div></div>${sub ? `<p class="small muted">${sub}</p>` : ''}`) +
    ahWelcome('team')
  );
};

/* nobody's team yet: make one, or join one with a code */
function tmNone() {
  const me = (CG.page && CG.page.name) || P.coachName || '';
  return `${tmHead('Team', 'For a coaching business with more than one coach')}
  <section class="card stack" id="tmMake" data-tour="team.start"><h2>Start a team</h2>
    <p class="small">You invite your coaches, and each keeps their own clients. A client who switches it on can also be seen by you: where they stand, their check-ins and the conversation with their coach, which you can write in. Nothing is shared until a client says yes.</p>
    <label class="f">The team’s name<input class="inp" id="tmName" maxlength="40" placeholder="Your business" autocomplete="organization"></label>
    <label class="f">Your name, as coaches and clients will read it<input class="inp" id="tmMe" maxlength="40" value="${esc(me)}" autocomplete="name"></label>
    <button class="btn ember" data-act="tmMake" style="align-self:flex-start">${ic('users')} Start the team</button></section>
  <section class="card stack" id="tmJoinCard"><h2>Join a team</h2><p class="small muted">Has the owner of a team sent you a link or a code? Your clients stay yours.</p><button class="btn ghost" data-act="tmJoin" style="align-self:flex-start">${ic('link')} Enter a code</button></section>${tmSampleOffer()}`;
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

/* ---------- the owner's page: four tabs (owner's approval, 15 December 2026, of "Team, deepened: the plan") ----------
   People: who is in the team and what they do. Clients: the clients who agreed, by coach. Figures: each coach's
   clients and check-ins, counted on the server. Moves: clients moving between coaches. Needs you sits above
   the tabs and is made by rules (teamNeeds in team.js). */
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
const TM_TABS = [
  ['people', 'People'],
  ['clients', 'Clients'],
  ['figures', 'Figures'],
  ['moves', 'Moves'],
  ['spots', 'Spot checks'],
  ['activity', 'Activity'],
];
function tmTabs() {
  const open = TM.moves.filter(moveOpen).length;
  return `<div class="tm-tabs" role="tablist" aria-label="Team" data-tour="team.tabs">${TM_TABS.map(
    ([k, n]) =>
      `<button role="tab" class="tm-tb" data-act="tmTab" data-t="${k}" aria-selected="${TM.tab === k}">${n}${k === 'moves' && open ? `<b class="tm-n">${open}</b>` : ''}</button>`,
  ).join('')}</div>`;
}
A.tmTab = ({ t }) => {
  TM.tab = t || 'people';
  if (TM.tab === 'figures') tmFigLoad(true);
  if (TM.tab === 'spots' || TM.tab === 'activity') tmTabLoad(TM.tab);
  render();
};
/* Needs you: a short list, each row going where it is dealt with */
function tmNeedsCard() {
  const rows = tmAllNeeds();
  if (!rows.length) return '';
  return `<section class="card stack tm-needs" id="tmNeeds"><h2>Needs you</h2>${rows
    .map(
      r =>
        `<button class="tm-need" data-act="${r.act}" data-id="${esc(r.id)}" data-code="${esc(r.id)}"><span class="tm-dot tm-${r.k}"></span><span class="grow small">${esc(r.t)}</span>${ic('chev-r')}</button>`,
    )
    .join('')}</section>`;
}
function tmOwnerPage() {
  const t = TM.mine,
    n = teamCounts(t.members);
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
  const body =
    TM.tab === 'clients'
      ? tmClientsCard()
      : TM.tab === 'figures'
        ? tmFigCard()
        : TM.tab === 'moves'
          ? tmMovesCard()
          : TM.tab === 'spots'
            ? tmSpotCard()
            : TM.tab === 'activity'
              ? tmActCard()
              : tmCoachesCard();
  return `${tmSampleBar()}${tmHead(esc(t.name), 'Your coaches, what each does, and the clients who chose to share with you', `<button class="btn sm ghost" data-act="tmEdit">${ic('edit')} Edit</button><button class="btn sm ember" data-act="tmInvite">${ic('plus')} Invite someone</button>`)}${figs}${tmNeedsCard()}${tmTabs()}<div id="tmTabBody">${body}</div>`;
}
function tmClientsCard() {
  const on = TM.mine.members.filter(m => m.status === 'active' && isTeamCoach(m)),
    rows = teamFilter(TM.clients, { coach: TM.coach, q: TM.q }),
    pill = (id, label, count) =>
      `<button class="tm-p" data-act="tmCoach" data-id="${esc(id)}" aria-pressed="${TM.coach === id}">${esc(label)}<b>${count}</b></button>`;
  if (!TM.clients.length)
    return `<section class="card stack" id="tmEmpty"><h2>Clients</h2><p class="empty">${on.length ? 'No client has switched this on yet. Each client of a coach in your team is asked once in their app, on Today, and can switch it on under Your coach.' : 'Invite a coach to begin. Their clients are then asked, one by one, whether you may see what they share.'}</p></section>`;
  return `<section class="card stack tm-list" id="tmList"><div class="between"><h2>Clients</h2><label class="tm-q">${ic('search')}<input class="inp" id="tmQ" type="search" placeholder="Find a client" value="${esc(TM.q)}" data-on="tmQ" aria-label="Find a client"></label></div>
      <div class="tm-ps" role="group" aria-label="Filter by coach" data-tour="team.filter">${pill('', 'All coaches', TM.clients.length)}${on.map(m => pill(m.coach, (m.name || 'A coach') + (awayOf(m, today()).k === 'now' ? ' · away' : ''), TM.clients.filter(c => c.coach === m.coach).length)).join('')}</div>
      <div id="tmRows">${tmRows(rows)}</div>
      <p class="tiny muted">Only clients who switched this on are here. You see what each shares with their own coach; what their coach set for them stays the coach’s to change.</p></section>`;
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
/* People: who is in the team, what each does, invitations still out, and who left (kept with the date) */
const tmRolePills = m =>
  rolesOf(m)
    .map(r => `<span class="pill tm-role">${esc((TEAM_ROLES.find(x => x.k === r) || { n: r }).n)}</span>`)
    .join('');
function tmCoachesCard() {
  const ms = TM.mine.members,
    on = ms.filter(m => m.status === 'active'),
    out = ms.filter(m => m.status === 'invited'),
    gone = ms.filter(m => m.status === 'removed'),
    n = teamCounts(ms);
  const row = m => {
    const sub = isTeamCoach(m)
      ? `${m.clients || 0} ${m.clients === 1 ? 'client' : 'clients'}${notAgreedWords(m) ? ' · ' + notAgreedWords(m) : m.clients ? ' · all switched on' : ''}`
      : 'Works in Sales, has no clients';
    const fr = isTeamCoach(m) && TM.figs && (TM.figs.coaches || []).find(f => f.coach === m.coach),
      fw = fr && figWords(fr),
      figs = fw
        ? `<span class="small muted" style="display:block">${fr.small ? `Rates left out under 5 clients` : `On time ${esc(fw.ontime)} · reply ${esc(fw.reply)}`} · last ${TM.figs.days} days</span>`
        : '';
    return `<div class="tm-m" data-id="${esc(m.id)}"><span class="av sm">${esc(initials(m.name || 'Coach'))}</span><span class="grow"><b class="ell" style="display:block">${esc(m.name || 'Someone')}</b><span class="tm-rs">${tmRolePills(m)}${tmStatePill(m)}</span><span class="small muted" style="display:block">${sub}</span>${tmRoomLine(m)}${figs}</span><button class="btn sm ghost" data-act="tmMan" data-id="${esc(m.id)}" aria-label="Manage ${esc(m.name || 'them')}">Manage</button></div>`;
  };
  const inv = m => {
    const gone = inviteGone(m);
    return `<div class="tm-m tm-inv${gone ? ' tm-gone' : ''}"><span class="av sm">${ic('link')}</span><span class="grow"><b class="ell" style="display:block">${esc(m.name || 'Someone')}</b><span class="tm-rs">${tmRolePills(m)}</span><span class="small muted" style="display:block">Invited · ${esc(inviteLeft(m))}${gone ? '' : ` · code <span class="tn" style="letter-spacing:.08em">${esc(m.code || '')}</span>`}</span></span>${gone ? `<button class="btn sm ghost" data-act="tmReinvite" data-id="${esc(m.id)}">Invite again</button>` : `<button class="btn sm ghost" data-act="tmCopy" data-code="${esc(m.code || '')}">${ic('copy')} Copy link</button>`}<button class="icon-btn" data-act="tmRemoveAsk" data-id="${esc(m.id)}" aria-label="${gone ? 'Clear this invitation' : 'Take this invitation back'}">${ic('x')}</button></div>`;
  };
  return `<section class="card stack" id="tmCoaches" data-tour="team.coaches"><div class="between"><h2>People</h2><span class="row" style="gap:12px"><button class="link" data-act="tmRoles">What each role does</button><button class="link" data-act="tmInvite">Invite someone</button></span></div>
    <p class="small muted" id="tmCount">${n.coaches} of ${TM.mine.max || TEAM_MAX} coaches${n.sales ? ` · ${n.sales} in Sales only, who do not count` : ''}</p>
    ${on.length ? on.map(row).join('') : `<p class="empty">Nobody yet. Invite a coach with a link; they keep their own clients.</p>`}
    ${out.length ? `<h3 class="tm-sub">Invitations</h3>${out.map(inv).join('')}` : ''}
    ${gone.length ? `<details class="tm-left"><summary class="small">Left the team (${gone.length})</summary>${gone.map(m => `<div class="tm-m tm-gone"><span class="av sm">${esc(initials(m.name || 'Coach'))}</span><span class="grow"><b class="ell" style="display:block">${esc(m.name || 'Someone')}</b><span class="small muted">${m.gone_by === 'self' ? 'Left' : 'Removed'} ${m.removed_at ? niceDate(dkey(new Date(m.removed_at))).toLowerCase() : ''}</span></span></div>`).join('')}</details>` : ''}
    <p class="tiny muted">A coach sees only their own clients. You are told how many clients each has; a client is named to you only after they switch it on.</p></section>`;
}
/* what each role does, on its own screen */
A.tmRoles = () =>
  openSheet(
    `${sh('What each role does')}<div class="sheet-b stack" id="tmRolesB">${TEAM_ROLES.map(r => `<div class="tm-rl"><h3>${esc(r.n)}</h3><p class="small">${esc(r.what)}</p><ul class="tm-pts small">${r.can.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}<p class="tiny muted">Someone can hold more than one role. You hold all three, as the team’s owner. A team can have up to ${TEAM_MAX} coaches; setters and closers who are not coaches do not count toward that or toward a plan.</p></div>`,
  );
/* the three roles as switches, for the invite and change-role sheets */
const tmRoleChecks = sel =>
  `<div class="f" id="tmRoleF">What they will do<div class="stack" style="gap:8px;margin-top:6px">${TEAM_ROLES.map(
    r =>
      `<button class="chk" data-act="tmRolePick" data-k="${r.k}" aria-pressed="${sel.includes(r.k)}"><span class="tb"></span><span><b>${esc(r.n)}</b><small class="muted" style="display:block;font-weight:400">${esc(r.what)}</small></span></button>`,
  ).join('')}</div></div>`;
A.tmRolePick = (d, el) =>
  el.setAttribute('aria-pressed', el.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
A.tmTick = A.tmRolePick;
const tmRolesPicked = () =>
  rolesClean(
    $$('#tmRoleF [data-k]')
      .filter(b => b.getAttribute('aria-pressed') === 'true')
      .map(b => b.dataset.k),
  );
A.tmInvite = ({ id } = {}) => {
  if (!tmOwner()) return;
  const was = id && TM.mine.members.find(x => x.id === id);
  openSheet(
    `${sh('Invite someone')}<div class="sheet-b"><p class="small">They get a link to join ${esc(TM.mine.name)}. A coach’s clients stay theirs, and each client then chooses whether you may see what they share. The link works once, for ${INVITE_DAYS} days.</p><label class="f">Their name<input class="inp" id="tmInvN" maxlength="40" autocomplete="off" value="${esc(was ? was.name || '' : '')}"></label>${tmRoleChecks(was ? rolesOf(was) : ['coach'])}</div><div class="sheet-f"><button class="btn ember" data-act="tmInviteGo" data-id="${esc(was ? was.id : '')}">Make the link</button></div>`,
  );
};
A.tmReinvite = ({ id }) => A.tmInvite({ id });
A.tmInviteGo = async ({ id }, el) => {
  const name = ($('#tmInvN').value || '').trim(),
    roles = tmRolesPicked();
  if (!name) return toast('Add their name.');
  if (!roles.length) return toast('Choose at least one thing they will do.');
  if (el) el.disabled = true;
  try {
    const api = await tmApi();
    if (id) await api.teamRemove(id).catch(() => {}); // the old invitation that ran out goes
    const out = await api.teamInvite(name, roles);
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
  `Join ${TM.mine.name} on Ember: ${tmLink(code)}\nOr open Team in Ember and enter the code ${code}. It works once, for ${INVITE_DAYS} days.`;
function tmShare(code, name) {
  openSheet(
    `${sh('Send this to ' + (name || 'them'))}<div class="sheet-b"><p class="small">The link works once, for ${INVITE_DAYS} days. They need an Ember account first.</p><textarea class="inp" id="tmInvText" readonly style="min-height:110px">${esc(tmInviteText(code))}</textarea></div><div class="sheet-f"><button class="btn ember" data-act="tmCopy" data-code="${esc(code)}">${ic('copy')} Copy</button></div>`,
  );
}
A.tmCopy = ({ code }) => (code ? copyText(tmInviteText(code), 'Copied. Send it to them.') : null);
A.tmRoleAsk = ({ id }) => {
  const m = tmOwner() && TM.mine.members.find(x => x.id === id && x.status === 'active');
  if (!m) return;
  openSheet(
    `${sh('What ' + (m.name || 'they') + ' does')}<div class="sheet-b">${tmRoleChecks(rolesOf(m))}<p class="tiny muted">Someone who still has clients stays a coach: move their clients first, from Moves.</p></div><div class="sheet-f"><button class="btn ember" data-act="tmRoleGo" data-id="${esc(m.id)}">Save</button></div>`,
  );
};
A.tmRoleGo = async ({ id }, el) => {
  const roles = tmRolesPicked();
  if (!roles.length) return toast('Choose at least one. To take them out of the team, use Remove.');
  if (el) el.disabled = true;
  try {
    await (await tmApi()).teamRole(id, roles);
    closeAll();
    await tmLoad(true);
    render();
    toast('Saved. They are told.', 'good');
  } catch (e) {
    if (el) el.disabled = false;
    toast(tmWhy(e));
  }
};
A.tmRemoveAsk = ({ id }) => {
  const m = tmOwner() && TM.mine.members.find(x => x.id === id);
  if (!m) return;
  const on = m.status === 'active',
    n = esc(m.name || 'them');
  openSheet(
    `${sh(on ? 'Remove ' + (m.name || 'them') + '?' : 'Take the invitation back?')}<div class="sheet-b"><p>${on ? (isTeamCoach(m) ? `You stop seeing ${n}’s clients at once and can no longer write to them. ${n} keeps every client and everything set for them; nothing changes for the clients. Any move under way for them is taken back.` : `${n} stops working in the team’s Sales at once.`) : `The link you sent ${n} stops working.`}</p>${on ? '<p class="small muted">They stay under People, marked Removed with the date, so the figures for the time they were in the team still add up.</p>' + tmRemoveHand(m) : ''}</div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="tmRemove" data-id="${esc(m.id)}">${on ? 'Remove from the team' : 'Take it back'}</button></div>`,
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

/* Figures: each coach's clients and check-ins over 7, 28 or 90 days, counted on the server (coach_team_figures) */
async function tmFigLoad(force) {
  if (!teamOn() || !TM.mine || (!force && TM.figs && TM.figs.days === TM.figDays && Date.now() - TM.figAt < 60000))
    return;
  try {
    TM.figs = await (await tmApi()).teamFigures(TM.figDays);
    TM.figAt = Date.now();
  } catch (e) {
    TM.figs = TM.figs || null;
  }
  tmRedraw();
}
A.tmFigs = () => A.tmTab({ t: 'figures' });
A.tmFigDays = ({ d }) => {
  TM.figDays = num(d) || 28;
  tmFigLoad(true);
  render();
};
function tmFigRows(rows) {
  if (!coDesk())
    return rows
      .map(f => {
        const w = figWords(f);
        return `<div class="tm-fr"><div class="between"><b>${esc(f.name)}${f.owner ? ' <span class="pill">You</span>' : ''}${f.status === 'removed' ? ' <span class="pill">Removed</span>' : ''}</b><span class="small">${w.clients} ${f.clients === 1 ? 'client' : 'clients'}</span></div><dl class="tm-dl small"><dt>Came</dt><dd>${esc(w.came)}</dd><dt>Went</dt><dd>${esc(w.went)}</dd><dt>On time</dt><dd>${esc(w.ontime)}</dd><dt>Waiting over 48 h</dt><dd>${esc(w.late)}</dd><dt>Reply time</dt><dd>${esc(w.reply)}</dd></dl></div>`;
      })
      .join('');
  const hd = (t, k) =>
      k ? `<th><button class="link" data-act="tmFigHelp" data-k="${k}">${t}</button></th>` : `<th>${t}</th>`,
    sum = k => rows.reduce((a, f) => a + (num(f[k]) || 0), 0),
    total =
      tmOwner() && rows.length > 1
        ? `<tfoot><tr><td><b>Team</b></td><td class="tn">${sum('clients')}</td><td>${esc(figWords({ new: sum('new'), moved_in: sum('moved_in') }).came)}</td><td>${esc(figWords({ ended: sum('ended'), moved_out: sum('moved_out') }).went)}</td><td></td><td class="tn">${sum('ck_late')}</td><td></td></tr></tfoot>`
        : '';
  return `<div class="ctab-w"><table class="ctab tm-ftab"><thead><tr>${hd('Coach')}${hd('Clients')}${hd('Came', 'came')}${hd('Went', 'went')}${hd('Check-ins on time', 'ontime')}${hd('Waiting over 48 h', 'late')}${hd('Reply time', 'reply')}</tr></thead><tbody>${rows
    .map(f => {
      const w = figWords(f);
      return `<tr><td><b>${esc(f.name)}</b>${f.owner ? ' <span class="pill">You</span>' : ''}${f.status === 'removed' ? ' <span class="pill">Removed</span>' : ''}</td><td class="tn">${w.clients}</td><td>${esc(w.came)}</td><td>${esc(w.went)}</td><td>${esc(w.ontime)}</td><td class="tn">${esc(w.late)}</td><td>${esc(w.reply)}</td></tr>`;
    })
    .join('')}</tbody>${total}</table></div>`;
}
A.tmFigHelp = ({ k }) => {
  const w = FIG_HELP[k];
  if (w) openSheet(`${sh(w[0])}<div class="sheet-b stack"><p class="small">${esc(w[1])}</p></div>`);
};
function tmFigCard() {
  if (!TM.figs || TM.figs.days !== TM.figDays) tmFigLoad();
  const seg = `<div class="seg tm-seg2" role="group" aria-label="Period">${FIG_DAYS.map(d => `<button data-act="tmFigDays" data-d="${d}" aria-pressed="${TM.figDays === d}">${d} days</button>`).join('')}</div>`,
    rows = TM.figs ? TM.figs.coaches || [] : null;
  return `<section class="card stack" id="tmFigCard" data-tour="team.figures"><div class="between"><h2>${tmOwner() ? 'Figures by coach' : 'Your figures'}</h2>${seg}</div>${
    !rows ? '<p class="empty">Counting.</p>' : !rows.length ? '<p class="empty">No coach yet.</p>' : tmFigRows(rows)
  }<ul class="tiny muted tm-notes">${FIG_NOTES.map(x => `<li>${esc(x)}</li>`).join('')}${tmOwner() ? '<li>Counted from dates alone: no client is opened or named for these figures.</li>' : '<li>Only you and the team’s owner see your figures. You do not see other coaches’.</li>'}</ul></section>`;
}

/* Moves: clients moving from one coach to another (a coach or the owner asks, the new coach takes them on, the
   client agrees, and on the day a new link carries what was set; the old conversation and notes stay) */
function tmMoveRow(v) {
  const me = tmMe(),
    who = v.client || 'A client who has not agreed to the team',
    sub = `${esc(v.from === me ? 'You' : v.from_name || 'A coach')} to ${esc(v.to === me ? 'you' : v.to_name || 'a coach')} · ${esc(moveReason(v.reason))}${v.day ? ' · from ' + esc(shortDate(v.day)) : ''}`,
    btns =
      v.state === 'asked' && v.to === me
        ? `<button class="btn sm ember" data-act="tmMoveTake" data-id="${esc(v.id)}">Take them on</button><button class="btn sm ghost" data-act="tmMoveNo" data-id="${esc(v.id)}">Cannot</button>`
        : moveOpen(v) && (v.asked_by === me || v.from === me || tmOwner())
          ? `<button class="btn sm ghost" data-act="tmMoveCancel" data-id="${esc(v.id)}">Take back</button>`
          : '';
  return `<div class="tm-mv${moveOpen(v) ? '' : ' tm-gone'}" data-id="${esc(v.id)}"><span class="grow"><b class="ell" style="display:block">${esc(who)}</b><span class="small muted" style="display:block">${sub}</span><span class="small" style="display:block">${esc(moveState(v, me))}</span>${v.note ? `<span class="small muted tm-note" style="display:block">“${esc(v.note)}”</span>` : ''}</span><span class="row" style="gap:6px">${btns}</span></div>`;
}
function tmMovesCard() {
  const open = TM.moves.filter(moveOpen),
    past = TM.moves.filter(v => !moveOpen(v));
  return `<section class="card stack" id="tmMoves" data-tour="team.moves"><div class="between"><h2>Moves</h2><button class="btn sm ember" data-act="tmMoveNew">${ic('users')} Move a client</button></div>
    ${open.length ? open.map(tmMoveRow).join('') : '<p class="empty">No move under way.</p>'}
    ${past.length ? `<details class="tm-left"><summary class="small">Earlier (${past.length})</summary>${past.map(tmMoveRow).join('')}</details>` : ''}
    <p class="tiny muted">A move needs the new coach to take the client on and the client to agree in their app. The client reads the note before agreeing. On the day, their programme, targets and habits come with them (not Library items, and never a cycle they share); their conversation and notes with the old coach stay where they are, and their past check-ins come only if they tick it.</p></section>`;
}
/* who a client can be moved to: another coach in the team, or the owner */
function tmMoveTargets(from) {
  const t = TM.mine;
  if (tmOwner())
    return [{ coach: tmMe(), name: t.owner_name + ' (you)' }]
      .concat(
        t.members
          .filter(m => m.status === 'active' && isTeamCoach(m) && m.coach && m.coach !== from)
          .map(m => ({
            coach: m.coach,
            name: (m.name || 'A coach') + tmRoomTag({ ...m, away: awayOf(m, today()).k === 'now' }),
          })),
      )
      .filter(x => x.coach !== from);
  return (t.coaches || []).filter(x => x.coach !== from).map(x => ({ ...x, name: x.name + tmRoomTag(x) }));
}
/* the clients that can be moved: an owner's, those who agreed (and their own); a coach's, their own */
function tmMovable() {
  const own = clientList()
    .filter(c => c.kind === 'live' && c.link && !c.self && !c.paused)
    .map(c => ({ link: c.link, name: c.name, coach: tmMe() }));
  if (!tmOwner()) return own;
  return own.concat(TM.clients.map(c => ({ link: c.link, name: c.name, coach: c.coach })));
}
A.tmMoveNew = ({ link } = {}) => {
  if (!TM.mine) return;
  const list = tmMovable().filter(c => !TM.moves.some(v => moveOpen(v) && v.link === c.link));
  if (!list.length)
    return toast(
      tmOwner() ? 'No client to move: yours, or one who agreed to the team.' : 'You have no client to move.',
    );
  const pick = list.find(c => c.link === link) || list[0];
  TM.mv = { link: pick.link };
  openSheet(
    `${sh('Move a client')}<div class="sheet-b" id="tmMvB">
      <label class="f">Client<select class="inp" id="tmMvC" data-on="tmMvC">${list.map(c => `<option value="${esc(c.link)}" ${c.link === pick.link ? 'selected' : ''}>${esc(c.name)}${tmOwner() ? ' · ' + esc(c.coach === tmMe() ? 'yours' : coachName(TM.mine.members, c.coach)) : ''}</option>`).join('')}</select></label>
      <label class="f">To<select class="inp" id="tmMvTo">${tmMoveTargets(pick.coach)
        .map(x => `<option value="${esc(x.coach)}">${esc(x.name)}</option>`)
        .join('')}</select></label>
      <div class="two"><label class="f">From<input class="inp" type="date" id="tmMvDay" value="${today()}" min="${today()}"></label><label class="f">Why<select class="inp" id="tmMvWhy">${MOVE_REASONS.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}</select></label></div>
      <label class="f">A note for the new coach <span class="muted">Optional. The client reads it too</span><textarea class="inp" id="tmMvNote" rows="3" maxlength="2000" placeholder="What they should know"></textarea></label>
      <p class="tiny muted">The new coach reads the note once the client agrees. The client is asked in their app and nothing changes unless they agree.</p></div>
      <div class="sheet-f"><button class="btn ember" data-act="tmMoveGo">Ask</button></div>`,
  );
};
I.tmMvC = el => {
  const c = tmMovable().find(x => x.link === el.value),
    to = $('#tmMvTo');
  if (c && to)
    to.innerHTML = tmMoveTargets(c.coach)
      .map(x => `<option value="${esc(x.coach)}">${esc(x.name)}</option>`)
      .join('');
};
A.tmMoveGo = async (d, el) => {
  const link = $('#tmMvC').value,
    to = $('#tmMvTo').value,
    day = $('#tmMvDay').value || today();
  if (!link || !to) return toast('Choose the client and who they go to.');
  if (day < today()) return toast('Choose today or a day ahead.');
  if (el) el.disabled = true;
  try {
    await (await tmApi()).teamMoveAsk(link, to, day, $('#tmMvWhy').value, ($('#tmMvNote').value || '').trim());
    closeAll();
    TM.tab = 'moves';
    await tmLoad(true);
    if (S.tab !== 'team') A.tab({ tab: 'team' });
    else render();
    toast(to === tmMe() ? 'Asked. The client is asked in their app.' : 'Asked. The new coach is told.', 'good');
  } catch (e) {
    if (el) el.disabled = false;
    toast(tmWhy(e));
  }
};
const tmMoveAct =
  (fn, done) =>
  async ({ id }, el) => {
    if (el) el.disabled = true;
    try {
      await fn(await tmApi(), id);
      await tmLoad(true);
      render();
      if (done) toast(done);
    } catch (e) {
      if (el) el.disabled = false;
      toast(tmWhy(e));
    }
  };
A.tmMoveTake = tmMoveAct((api, id) => api.teamMoveTake(id, true), 'Taken on. The client is asked in their app.');
A.tmMoveNo = tmMoveAct((api, id) => api.teamMoveTake(id, false), 'Said no. Whoever asked is told.');
A.tmMoveCancel = tmMoveAct((api, id) => api.teamMoveCancel(id), 'Taken back.');

/* a member: what they do in the team, their own figures, moves they are part of, and the way out */
function tmMember() {
  const t = TM.mine,
    n = t.clients || 0,
    a = t.agreed || 0,
    coach = isTeamCoach(t);
  const moves = TM.moves.length
    ? `<section class="card stack" id="tmMoves"><div class="between"><h2>Moves</h2>${coach ? `<button class="btn sm ghost" data-act="tmMoveNew">Move a client</button>` : ''}</div>${TM.moves.map(tmMoveRow).join('')}</section>`
    : coach
      ? `<section class="card stack" id="tmMoves"><div class="between"><h2>Moves</h2><button class="btn sm ghost" data-act="tmMoveNew">Move a client</button></div><p class="small muted">To hand a client to another coach in the team. They are asked in their app, and nothing changes unless they agree.</p></section>`
      : '';
  return `${tmHead(esc(t.name), 'Run by ' + esc(t.owner_name))}${tmNeedsCard()}
  <section class="card stack" id="tmMine"><div class="between"><h2>You are in this team</h2><span class="tm-rs">${tmRolePills(t)}</span></div>
    ${coach ? `<p class="small" id="tmMineN">${n ? `${a} of your ${n} ${n === 1 ? 'client' : 'clients'} ${a === 1 ? 'has' : 'have'} switched on sharing with ${esc(t.owner_name)}.` : `None of your clients is asked anything until you have one.`} Each of them chooses, and can change their mind at any time.</p>` : `<p class="small" id="tmMineN">You work in the team’s Sales. You do not see its clients.</p>`}
    <ul class="tm-pts small">${teamJoinWords({ team: t.name, owner: t.owner_name, roles: rolesOf(t) })
      .map(w => `<li>${esc(w)}</li>`)
      .join('')}</ul>
    <div class="row" style="gap:12px"><button class="link" data-act="tmRoles">What each role does</button><button class="btn ghost" data-act="tmLeaveAsk">Leave the team</button></div></section>
  ${tmMemberRun()}${coach ? tmFigCard() : ''}${moves}`;
}
A.tmLeaveAsk = () => {
  const t = TM.mine;
  if (!t || tmOwner()) return;
  openSheet(
    `${sh('Leave ' + t.name + '?')}<div class="sheet-b"><p>${isTeamCoach(t) ? `${esc(t.owner_name)} stops seeing your clients at once, and can no longer write to them. Your clients, and everything you set for them, stay exactly as they are. Any move under way is taken back.` : `You stop working in ${esc(t.name)}’s Sales at once.`}</p><p class="small muted">To join again you will need a new invitation${isTeamCoach(t) ? ', and your clients would be asked again' : ''}.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="tmLeave">Leave the team</button></div>`,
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
  A.tmJoin({ code }); // a coach's invitation to someone who is not set up as one says so on the sheet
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
  const roles = (TJ.from && TJ.from.roles) || ['coach'],
    needCoach = TJ.from && roles.includes('coach') && !amCoach() && !isCoach();
  b.innerHTML = `${
    TJ.from
      ? `<div class="banner">${ic('users')}<span><b>${esc(TJ.from.owner)}</b> has invited you to join <b>${esc(TJ.from.team)}</b> as ${esc(
          roleWords(roles)
            .toLowerCase()
            .replace(/^(coach|setter|closer)/, w => (w === 'coach' ? 'a coach' : 'a ' + w)),
        )}.</span></div>`
      : ''
  }${needCoach ? `<div class="banner" id="tjNeedCoach">${ic('label')}<span>Set up as a coach first, from Settings, then open the link again.</span></div>` : ''}${TJ.err ? `<div class="banner">${ic('label')}<span>${esc(TJ.err)}</span></div>` : ''}
    <label class="f">Code from the team’s owner<input class="inp" id="tjCode" value="${esc(TJ.code)}" maxlength="8" autocapitalize="characters" autocomplete="off" spellcheck="false" style="letter-spacing:.12em;text-transform:uppercase" data-on="tjCode"></label>
    <label class="f">Your name, as the owner will see it<input class="inp" id="tjName" maxlength="40" value="${esc(name)}" autocomplete="name"></label>
    ${
      TJ.from
        ? `<ul class="tm-pts small" id="tjPts">${teamJoinWords({ ...TJ.from, roles })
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
    if (TJ.from && (TJ.from.roles || ['coach']).includes('coach') && !amCoach() && !isCoach())
      return void ((go.disabled = false), toast('Set up as a coach first, then open the link again.'));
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

/* ---------- the client's side of a move: asked in the coach's box on Today ----------
   The new coach has taken them on; nothing changes unless they agree. Past check-ins go with them only if they
   tick it, which is off. Once agreed it is a line until the day comes. */
function tmMoveCard() {
  const v = CG.move;
  if (!v || !hasCoach() || LENS || cgOwn(CG.coach)) return '';
  const w = moveWords({
    from: v.from,
    to: v.to,
    team: v.team,
    owner: v.owner,
    day: niceDate(v.day).replace(/^(Today|Tomorrow)$/, x => x.toLowerCase()),
    by_owner: v.by_owner,
  });
  if (v.state === 'agreed')
    return `<section class="card stack" id="tmMoveCard"><div class="tiny muted">About your coaching</div><p class="small">You agreed to move to <b>${esc(v.to)}</b>. ${esc(v.from)} stays your coach until ${esc(niceDate(v.day).toLowerCase())}.</p><div class="row"><button class="btn sm ghost" data-act="tmMoveNotNow">Take back my yes</button></div></section>`;
  const note = v.note
    ? `<div class="tm-mvnote"><div class="tiny muted">${esc(w.note)}</div><p class="small">“${esc(v.note)}”</p></div>`
    : '';
  return `<section class="card stack" id="tmMoveCard"><div><div class="tiny muted">About your coaching</div><h2>${esc(w.title)}</h2></div><p class="small">${esc(w.lead)}</p>${note}<p class="small">${esc(w.keeps)}</p><button class="chk" id="tmMvCk" data-act="tmTick" aria-pressed="false"><span class="tb"></span><span><b>${esc(w.ck)}</b><small class="muted" style="display:block;font-weight:400">${esc(w.ckSub)}</small></span></button><p class="tiny muted">${esc(w.no)}</p><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="tmMoveYes">Agree</button><button class="btn sm ghost" data-act="tmMoveNotNow">Not now</button></div></section>`;
}
const tmMoveAnswer = yes => async (d, el) => {
  const v = CG.move;
  if (!v) return;
  const ck = !!yes && $('#tmMvCk') && $('#tmMvCk').getAttribute('aria-pressed') === 'true';
  if (el) el.disabled = true;
  try {
    const out = await (await cgApi()).teamMoveAnswer(v.id, yes, ck);
    CG.move = out === 'agreed' ? { ...v, state: 'agreed' } : null;
    if (out === 'done') await cgLoad(true);
    render();
    toast(
      out === 'done'
        ? v.to + ' is now your coach.'
        : out === 'agreed'
          ? 'Agreed. ' + v.to + ' becomes your coach on ' + niceDate(v.day).toLowerCase() + '.'
          : 'Left as it is. ' + v.from + ' stays your coach.',
      yes ? 'good' : undefined,
    );
  } catch (e) {
    if (el) el.disabled = false;
    toast(cgWhy(e));
  }
};
A.tmMoveYes = tmMoveAnswer(true);
A.tmMoveNotNow = tmMoveAnswer(false);

/* ---------- the accept screen: the team's question, asked there once, unticked (decision 7 of the plan) ---------- */
/* cjLook asks who the invitation is from and, through coach_invite_peek, the team that coach works in */
async function tmJoinPeek(code) {
  try {
    const info = await (await cgApi()).invitePeek(code);
    return info && info.team ? { team: info.team, owner: info.team_owner } : null;
  } catch (e) {
    return null;
  }
}
const tmJoinAsk = (cj, coach) =>
  cj && cj.team && !cj.own
    ? (w =>
        `<button class="chk" id="cjTeam" data-act="cgJoinTeam" aria-pressed="${cj.teamOk ? 'true' : 'false'}"><span class="tb"></span><span><b>${esc(w.label)}</b><small class="muted" style="display:block;font-weight:400">${esc(w.sub)}</small></span></button>`)(
        teamAcceptAsk({ coach, team: cj.team.team, owner: cj.team.owner }),
      )
    : '';

/* ---------- Add a client, for a team's owner: whose client they will be (owner's approval of the plan, part 4) ----------
   Another coach chosen: the invitation is made in that coach's name and counts toward them, their own starter
   kit applies when the client accepts, and they are told. What the owner chose for the client here (programme,
   package, photos) is the owner's own set-up, so it is not offered for another coach's client. */
function tmCoachField() {
  if (!tmOwner()) return '';
  const cs = TM.mine.members.filter(m => m.status === 'active' && isTeamCoach(m) && m.coach);
  if (!cs.length) return '';
  const sel = (CI && CI.coach) || '';
  return `<label class="f" id="ciCoachF">Coach<select class="inp" id="ciCoach" data-on="ciCoach"><option value="">You</option>${cs.map(m => `<option value="${esc(m.coach)}" ${m.coach === sel ? 'selected' : ''}>${esc((m.name || 'A coach') + tmRoomTag({ ...m, away: awayOf(m, today()).k === 'now' }))}</option>`).join('')}</select></label><p class="tiny muted ${sel ? '' : 'hide'}" id="ciCoachNote">The invitation is in their name and counts toward them. What they give every new client applies; they are told you added someone.</p>`;
}
I.ciCoach = el => {
  if (!CI) return;
  CI.coach = el.value || '';
  const note = $('#ciCoachNote');
  if (note) note.classList.toggle('hide', !CI.coach);
  for (const id of ['ciProg', 'ciPkg', 'ciPh', 'ciWhyF', 'ciNext']) {
    const n = $('#' + id),
      box = n && (n.closest('label.f') || n);
    if (box) box.classList.toggle('hide', !!CI.coach || (id === 'ciWhyF' && !CI.photos));
  }
};
async function tmInviteForGo(ci, name, mail, go) {
  const m = TM.mine.members.find(x => x.coach === ci.coach),
    who = (m && m.name) || 'their coach';
  try {
    const out = await (await tmApi()).teamInviteFor(ci.coach, name, mail || null),
      inv = Array.isArray(out) ? out[0] : out;
    ci.made = 1;
    const first = (ci.first || '').trim();
    $('#ciOut').innerHTML =
      `<div class="card stack ci-done" style="margin-top:10px" id="ciForOut"><h3>${esc(first)} is added for ${esc(who)}</h3><p class="small">${esc(who)} is told. ${esc(first)} joins ${esc(who)} with this code, and is asked then whether you may see what they share.</p><div class="tiny muted">${esc(first)}'s code</div><div class="sq-code">${esc(inv.code)}</div><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn ghost" data-act="cgInviteCopy" data-code="${esc(inv.code)}">${ic('link')} Copy the link</button></div><p class="tiny muted">Send it however you like. It works once.</p></div>`;
    $('#ciB').classList.add('ci-made');
    $('#ciB').scrollTop = 0;
    go.textContent = 'Add another client';
    go.classList.add('ghost');
    go.dataset.act = 'ciAgain';
    go.disabled = false;
    tmLoad(true);
  } catch (e) {
    go.disabled = false;
    toast(tmWhy(e));
  }
}

/* ---------- the bell: a move waiting on this coach, how one they asked went, who joined or left ---------- */
function tmBellRows() {
  if (!TM.mine) return [];
  const me = tmMe(),
    week = Date.now() - 7 * 864e5,
    out = [];
  for (const v of TM.moves || []) {
    if (v.state === 'asked' && v.to === me)
      out.push({
        key: 'team:mv:' + v.id,
        at: v.created_at,
        hot: true,
        icon: 'users',
        who: v.client || 'A client',
        s: 'Asked to move to you',
        go: 'team',
      });
    else if (v.asked_by === me && ['done', 'declined'].includes(v.state) && Date.parse(v.updated_at) > week)
      out.push({
        key: 'team:mvd:' + v.id + ':' + v.state,
        at: v.updated_at,
        hot: true,
        icon: 'users',
        who: v.client || 'A client',
        s: moveState(v, me),
        go: 'team',
      });
  }
  if (tmOwner())
    for (const m of TM.mine.members || []) {
      if (m.status === 'active' && m.joined_at && Date.parse(m.joined_at) > week)
        out.push({
          key: 'team:join:' + m.id,
          at: m.joined_at,
          hot: true,
          icon: 'users',
          who: m.name || 'Someone',
          s: 'Joined the team',
          go: 'team',
        });
      if (m.status === 'removed' && m.gone_by === 'self' && m.removed_at && Date.parse(m.removed_at) > week)
        out.push({
          key: 'team:left:' + m.id,
          at: m.removed_at,
          hot: true,
          icon: 'users',
          who: m.name || 'Someone',
          s: 'Left the team',
          go: 'team',
        });
    }
  return out;
}
