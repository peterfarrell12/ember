/* ================= running a team (research and build of 18 December 2026) =================
   "Team: the research and the improved feature set": https://claude.ai/artifact/Epc6we9Qf2o2zhomFZBnpK. The
   Team page could list people; this is what lets an owner run the team. The rules and words are in
   teamrun.js (through team.js), the database's side in supabase/migrations/20270401100000_team_run.sql.

   - A sample team to look round before inviting anyone (TMS), marked Sample, in memory, never sent.
   - One state per person (memberState), their room (a warning, never a block) and a Manage sheet for each.
   - Away and cover: the owner marks a coach away, or a coach marks themselves; the owner covers the clients
     who agreed; a coach may have their own note sent to their clients on the first day.
   - Handing over a leaving coach's clients: the owner spreads the clients who agreed by room and asks the
     coach to hand over the rest; every move still waits for the new coach and the client.
   - Spot checks: five answered check-ins a week, of clients who agreed, Good reply or Worth a word, and the
     coach reads the owner's note. Activity: what happened in the team, never naming a client.
   - Coach Command: the same Needs you rows reach the coach's own queue (tmQueueRows). */

let TMS = null; // the sample team, while it is shown
TM_WHY.sample = 'This is the sample team. Start your own team to do this for real.';
TM_WHY.bad_cap = 'Room is a number of clients from 1 to ' + ROOM_MAX + '.';
TM_WHY.no_note = 'Write the note first.';
Object.assign(TM, { spot: null, spots: [], act: null, actDays: 28, qAt: 0, spAt: 0 });

/* ---------- the sample team: every read answers from it, every write is refused ---------- */
function tmSampleApi() {
  const no = async () => {
      throw { code: 'sample' };
    },
    s = TMS;
  return {
    teamMine: async () => s.mine,
    teamClients: async () => s.clients,
    teamMovesMine: async () => s.moves,
    teamFigures: async days => ({ ...s.figs, days }),
    teamSpotPick: async () => s.spot,
    teamSpots: async () => s.spots,
    teamActivity: async () => s.activity,
    teamClient: async link => {
      const c = s.clients.find(x => x.link === link);
      if (!c) throw { code: 'not_found' };
      return {
        link,
        coach: c.coach,
        uid: c.uid,
        share: c.share,
        since: c.since,
        at: c.at,
        data: { st: c.st, ev: [], view: null },
        weeks: [],
        checkins: [],
      };
    },
    teamMessages: async () => [],
    teamMake: no,
    teamSet: no,
    teamInvite: no,
    teamRole: no,
    teamRemove: no,
    teamDrop: no,
    teamMoveAsk: no,
    teamMoveTake: no,
    teamMoveCancel: no,
    teamInviteFor: no,
    teamSend: no,
    teamCap: no,
    teamAway: no,
    teamHandAsk: no,
    teamSpotPut: no,
  };
}
A.tmSample = async () => {
  TMS = sampleTeam();
  TM.sample = true;
  TM.mine = undefined;
  TM.tab = 'people';
  TM.at = 0;
  await tmLoad(true);
  render();
  scrollTo(0, 0);
  if ($('#main')) $('#main').scrollTop = 0;
};
A.tmSampleOff = async () => {
  TMS = null;
  TM.sample = false;
  Object.assign(TM, { mine: undefined, clients: [], moves: [], figs: null, spot: null, spots: [], act: null });
  TM.tab = 'people';
  TM.coach = '';
  TM.at = 0;
  await tmLoad(true);
  render();
  scrollTo(0, 0);
  if ($('#main')) $('#main').scrollTop = 0;
};
const tmSampleBar = () =>
  TM.sample
    ? `<div class="tm-sample" id="tmSample" role="note"><span class="pill gold">Sample</span><span class="grow small">An invented team to look round. Nothing here is real, saved or sent, and nothing can be changed.</span><button class="btn sm ghost" data-act="tmSampleOff">Put it away</button></div>`
    : '';
const tmSampleOffer = () =>
  `<section class="card stack" id="tmSampleCard"><h2>See a sample team first</h2><p class="small muted">Three invented coaches with clients: who is full, who is away, this week’s spot checks and what happened lately. Nothing in it is real or sent.</p><button class="btn ghost" data-act="tmSample" style="align-self:flex-start">${ic('users')} See a sample team</button></section>`;

/* ---------- the extra reads: spot checks for the owner, a coach's notes ---------- */
async function tmRunLoad(api) {
  if (!TM.mine) return;
  if (tmOwner()) {
    TM.spot = (await api.teamSpotPick().catch(() => TM.spot)) || null;
    if (TM.tab === 'spots') TM.spots = (await api.teamSpots().catch(() => TM.spots)) || [];
    if (TM.tab === 'activity') TM.act = (await api.teamActivity(TM.actDays).catch(() => TM.act)) || [];
  } else if (S.tab === 'team' && isTeamCoach(TM.mine)) {
    // reading them marks them seen on the server, so a coach's notes are read only on the Team page
    TM.spots = (await api.teamSpots().catch(() => TM.spots)) || [];
  }
}

/* ---------- Needs you: the rules of team.js and teamrun.js together ---------- */
const tmAllNeeds = () =>
  teamNeeds(TM.mine, TM.moves, TM.figs && TM.figs.coaches, tmMe()).concat(
    runNeeds(TM.mine, { today: today(), spot: tmOwner() ? TM.spot : null, spots: TM.spots }),
  );

/* Coach Command's Needs you: the same rows, each opening the Team page where it is dealt with. Asked of the
   server at most every five minutes from here; the Team page itself keeps it fresh while it is open. */
function tmQueueRows() {
  if (!teamOn() || TM.sample) return [];
  if ((TM.mine === undefined || Date.now() - TM.at > 3e5) && Date.now() - TM.qAt > 3e5) {
    TM.qAt = Date.now();
    const before = JSON.stringify([TM.mine, TM.moves, TM.spot]);
    tmLoad(true).then(() => {
      if (S.tab !== 'team' && isCoach() && !sheets.length && JSON.stringify([TM.mine, TM.moves, TM.spot]) !== before)
        render();
    });
  }
  if (!TM.mine) return [];
  return tmAllNeeds().map(r => ({
    id: 'tm:' + r.k + ':' + r.id,
    pri: r.k === 'spot' ? 18 : r.k === 'move' || r.k === 'hand' ? 44 : 38,
    name: TM.mine.name || 'Your team',
    tone: r.k === 'full' || r.k === 'late' ? 'bad' : 'gold',
    what: r.t,
    why: 'Team',
    go: 'Open',
    act: `data-act="tmGoQ" data-k="${esc(r.act)}" data-id="${esc(r.id)}"`,
  }));
}
A.tmGoQ = ({ k, id }) => {
  if (S.tab !== 'team') A.tab({ tab: 'team' });
  const f = A[k];
  if (typeof f === 'function') setTimeout(() => f({ id, t: id, code: id }), 0);
};

/* ---------- a person's state, room and Manage sheet (the owner's) ---------- */
const tmStateOf = m => memberState(m, { today: today() });
const tmStatePill = m => {
  const s = tmStateOf(m);
  // plain coaching needs no word of its own beside the Coach role
  return s.word && s.k !== 'active' ? `<span class="pill ${s.tone} tm-st" data-st="${s.k}">${esc(s.word)}</span>` : '';
};
/* the line under a coach's name: their room, and an away coming up */
function tmRoomLine(m) {
  if (!isTeamCoach(m)) return '';
  const a = awayOf(m, today()),
    r = roomOf(m.clients || 0, m.cap),
    room =
      r.k === 'none'
        ? ''
        : 'Room for ' +
          r.cap +
          ' · ' +
          (r.k === 'full'
            ? 'full'
            : r.k === 'over'
              ? -(r.left || 0) + ' over'
              : r.left + (r.left === 1 ? ' place left' : ' places left')),
    away = a.k === 'none' ? '' : 'Away ' + tmDay(a.from) + ' to ' + tmDay(a.to);
  const line = [room, away].filter(Boolean).join(' · ');
  return line ? `<span class="small muted tm-room" style="display:block">${esc(line)}</span>` : '';
}
/* a short room tag for the lists of coaches to choose from */
const tmRoomTag = c => {
  const r = roomOf(c.clients || 0, c.cap);
  return (
    (r.k === 'none' ? '' : ' · ' + r.n + ' of ' + r.cap + (r.k === 'full' || r.k === 'over' ? ', full' : '')) +
    (c.away ? ' · away' : '')
  );
};
const tmMember1 = id => tmOwner() && TM.mine.members.find(x => x.id === id);
A.tmMan = ({ id }) => {
  const m = tmMember1(id);
  if (!m || m.status !== 'active') return;
  const s = tmStateOf(m),
    a = awayOf(m, today()),
    coach = isTeamCoach(m),
    n = esc(m.name || 'them'),
    row = (t, sub, btns) =>
      `<div class="tm-man"><span class="grow"><b style="display:block">${t}</b><span class="small muted">${sub}</span></span><span class="row" style="gap:6px">${btns}</span></div>`;
  openSheet(
    `${sh(m.name || 'Someone in the team')}<div class="sheet-b stack" id="tmManB">
      <div class="row" style="gap:8px;flex-wrap:wrap"><span class="tm-rs">${tmRolePills(m)}</span>${tmStatePill(m)}</div>
      ${s.next ? `<p class="small">${esc(s.next)}.</p>` : ''}
      ${coach ? row('Room', esc(roomWords(m.clients || 0, m.cap)), `<button class="btn sm ghost" data-act="tmManGo" data-k="tmRoom" data-id="${esc(m.id)}">Set room</button>`) : ''}
      ${row('Away', a.k === 'none' ? 'Not away' : esc(tmDay(a.from) + ' to ' + tmDay(a.to)) + (m.away_tell ? ' · their clients are told' : ''), `<button class="btn sm ghost" data-act="tmManGo" data-k="tmAway" data-id="${esc(m.id)}">${a.k === 'none' ? 'Mark away' : 'Change'}</button>`)}
      ${coach && (m.clients || 0) > 0 ? row('Hand over their clients', m.hand_asked_at ? 'Asked ' + esc(niceDate(dkey(new Date(m.hand_asked_at))).toLowerCase()) : 'For someone leaving, or on a long break', `<button class="btn sm ghost" data-act="tmManGo" data-k="tmHand" data-id="${esc(m.id)}">Hand over</button>`) : ''}
      ${row('Role', 'What ' + n + ' does in the team', `<button class="btn sm ghost" data-act="tmManGo" data-k="tmRoleAsk" data-id="${esc(m.id)}">Change role</button>`)}
      ${row('Remove from the team', 'They keep their clients', `<button class="btn sm ghost" data-act="tmManGo" data-k="tmRemoveAsk" data-id="${esc(m.id)}">Remove</button>`)}
    </div>`,
  );
};

/* each button of Manage puts the sheet away first, so only one sheet is ever open */
A.tmManGo = ({ k, id }) => {
  closeAll();
  if (typeof A[k] === 'function') A[k]({ id });
};

/* room: how many clients a coach has room for. A warning on their row, in Needs you and wherever a coach is
   chosen; it never stops a client being added or moved to them. */
A.tmRoom = ({ id }) => {
  const m = tmMember1(id);
  if (!m) return;
  openSheet(
    `${sh('Room for ' + (m.name || 'this coach'))}<div class="sheet-b stack" id="tmRoomB"><p class="small">${esc(m.name || 'They')} ${m.clients === 1 ? 'has 1 client' : 'have ' + (m.clients || 0) + ' clients'} now.</p>
      <label class="f">Clients they have room for<input class="inp" id="tmRoomN" type="number" inputmode="numeric" min="1" max="${ROOM_MAX}" value="${m.cap || ''}" placeholder="No room set"></label>
      <p class="tiny muted">A warning, never a block. You see when they are nearly full or full, here, in Needs you and on Coach Command, and their room shows when you add a client for a coach or move one. ${esc(m.name || 'They')} can see it too.</p></div>
      <div class="sheet-f">${m.cap ? `<button class="btn ghost" data-act="tmRoomGo" data-id="${esc(m.id)}" data-clear="1">No room set</button>` : ''}<button class="btn ember" data-act="tmRoomGo" data-id="${esc(m.id)}">Save</button></div>`,
  );
};
A.tmRoomGo = async ({ id, clear }, el) => {
  const v = clear ? null : roomClean($('#tmRoomN').value);
  if (Number.isNaN(v)) return toast(TM_WHY.bad_cap);
  await tmDo(el, api => api.teamCap(id, v), v ? 'Room set.' : 'No room set.');
};
/* every change here: disable the button, ask, load again, say it */
async function tmDo(el, fn, done) {
  if (el) el.disabled = true;
  try {
    await fn(await tmApi());
    closeAll();
    await tmLoad(true);
    render();
    if (done) toast(done, 'good');
    return true;
  } catch (e) {
    if (el) el.disabled = false;
    toast(tmWhy(e));
    return false;
  }
}

/* ---------- away: the owner for a coach, a coach for themselves ---------- */
let TMA = { tell: false };
A.tmAway = ({ id } = {}) => {
  const m = id ? tmMember1(id) : TM.mine,
    self = !id;
  if (!m || (!self && m.status !== 'active')) return;
  const a = awayOf(m, today()),
    from = a.from || today(),
    to = a.to || addDays(today(), 7);
  TMA = { tell: self && !!m.away_tell };
  const note = (self && m.away_note) || awayStarter(to, TM.mine.owner_name);
  openSheet(
    `${sh(self ? 'Away' : (m.name || 'They') + ' away')}<div class="sheet-b stack" id="tmAwayB">
      <div class="two"><label class="f">First day away<input class="inp" type="date" id="tmAwF" value="${from}" min="${today()}"></label><label class="f">Last day away<input class="inp" type="date" id="tmAwT" value="${to}" min="${today()}"></label></div>
      <p class="small">${self ? `${esc(TM.mine.owner_name)} looks after your clients who agreed to the team while you are away, and is told. Clients who did not agree are not seen by anyone else.` : `You look after ${esc(m.name || 'their')}’s ${m.agreed === 1 ? 'client' : 'clients'} who agreed to the team (${m.agreed || 0} of ${m.clients || 0}) while they are away; Needs you takes you to them. Clients who did not agree are not seen by anyone else.`}</p>
      ${
        self
          ? `<button class="chk" id="tmAwTell" data-act="tmAwTell" aria-pressed="${TMA.tell}"><span class="tb"></span><span><b>Send my clients this note on the first day</b><small class="muted" style="display:block;font-weight:400">In your conversation with each of them, in your name. Off unless you tick it.</small></span></button>
      <label class="f">Your note<textarea class="inp" id="tmAwN" rows="4" maxlength="600">${esc(note)}</textarea></label>`
          : `<p class="tiny muted">Only ${esc(m.name || 'they')} can send their clients a note about it, from their own Team page.</p>`
      }</div>
      <div class="sheet-f">${a.k !== 'none' ? `<button class="btn ghost" data-act="tmAwayGo" data-id="${esc(id || '')}" data-clear="1">No longer away</button>` : ''}<button class="btn ember" data-act="tmAwayGo" data-id="${esc(id || '')}">Save</button></div>`,
  );
};
A.tmAwTell = (d, el) => {
  TMA.tell = el.getAttribute('aria-pressed') !== 'true';
  el.setAttribute('aria-pressed', TMA.tell ? 'true' : 'false');
};
A.tmAwayGo = async ({ id, clear }, el) => {
  if (clear) return tmDo(el, api => api.teamAway(id || null, null, null, '', false), 'No longer away.');
  const nt = $('#tmAwN'),
    w = { from: $('#tmAwF').value, to: $('#tmAwT').value, note: nt ? nt.value.trim() : '', tell: !id && TMA.tell },
    bad = awayCheck(w, today());
  if (bad) return toast(bad);
  await tmDo(
    el,
    api => api.teamAway(id || null, w.from, w.to, w.note, w.tell),
    w.tell ? 'Saved. Your clients get your note on ' + tmDay(w.from) + '.' : 'Saved.',
  );
};
/* covering: the owner's Clients tab, filtered to the coach who is away */
A.tmCover = ({ id }) => {
  TM.tab = 'clients';
  TM.coach = id || '';
  render();
};
/* the client's side: a line in the coach's box while their coach is away, once the coach chose to tell them */
function tmAwayLine() {
  if (!hasCoach() || !CG.team || !CG.team.away_to || LENS) return '';
  return `<div class="tm-awayc small" id="tmAwayC">${ic('calendar')} ${esc(CG.coach.coach_name)} is away until ${esc(tmDay(CG.team.away_to))}${CG.team.ok ? `. ${esc(CG.team.owner_name)} is looking after things meanwhile.` : '.'}</div>`;
}

/* ---------- handing a coach's clients over ---------- */
function tmHandTargets(from) {
  const t = TM.mine;
  return roomOrder(
    t.members
      .filter(m => m.status === 'active' && isTeamCoach(m) && m.coach && m.coach !== from)
      .map(m => ({
        coach: m.coach,
        name: m.name || 'A coach',
        cap: m.cap,
        clients: m.clients,
        away: awayOf(m, today()).k === 'now',
      })),
  ).concat([{ coach: tmMe(), name: t.owner_name + ' (you)', cap: null, clients: 0, away: false }]);
}
A.tmHand = ({ id }) => {
  const m = tmMember1(id);
  if (!m) return;
  const list = TM.clients.filter(c => c.coach === m.coach && !TM.moves.some(v => moveOpen(v) && v.link === c.link)),
    targets = tmHandTargets(m.coach),
    others = targets.filter(x => x.coach !== tmMe()),
    spread = handSpread(
      list.map(c => c.link),
      others.length ? others : targets,
    ),
    hidden = Math.max(0, (m.clients || 0) - (m.agreed || 0)),
    n = esc(m.name || 'They');
  openSheet(
    `${sh('Hand over ' + (m.name || 'their') + '’s clients')}<div class="sheet-b stack" id="tmHandB">
      ${
        list.length
          ? `<p class="small">The ${list.length === 1 ? 'client' : list.length + ' clients'} who agreed to the team, spread by the room each coach has. Change any of them.</p>
      ${list.map(c => `<label class="f tm-hrow">${esc(c.name)}<select class="inp" id="tmHd-${esc(c.link)}" data-link="${esc(c.link)}">${targets.map(x => `<option value="${esc(x.coach)}" ${spread[c.link] === x.coach ? 'selected' : ''}>${esc(x.name + tmRoomTag(x))}</option>`).join('')}</select></label>`).join('')}
      <div class="two"><label class="f">From<input class="inp" type="date" id="tmHdDay" value="${today()}" min="${today()}"></label></div>
      <label class="f">A note for the new coaches <span class="muted">Optional. Each client reads it too</span><textarea class="inp" id="tmHdNote" rows="3" maxlength="2000" placeholder="Why they are moving, and anything to know"></textarea></label>
      <p class="tiny muted">Each new coach takes their client on, then each client agrees in their app. Nothing changes for a client who does not.</p>`
          : `<p class="small">No client of ${n}’s who agreed to the team is left to hand over${TM.moves.some(v => moveOpen(v) && v.from === m.coach) ? '; the moves under way are under Moves' : ''}.</p>`
      }
      ${hidden ? `<div class="tm-hide small" id="tmHandAsk"><p>${hidden} ${hidden === 1 ? 'client has' : 'clients have'} not agreed to the team, so you cannot see or move ${hidden === 1 ? 'them' : 'them'}. ${n} moves ${hidden === 1 ? 'that client' : 'those'} from their own Team page.</p>${m.hand_asked_at ? `<p class="muted">You asked ${esc(niceDate(dkey(new Date(m.hand_asked_at))).toLowerCase())}.</p>` : `<button class="btn sm ghost" data-act="tmHandAsk" data-id="${esc(m.id)}">Ask ${n} to hand them over</button>`}</div>` : ''}
    </div>${list.length ? `<div class="sheet-f"><button class="btn ember" data-act="tmHandGo" data-id="${esc(m.id)}">Ask to move ${list.length === 1 ? 'them' : 'all ' + list.length}</button></div>` : ''}`,
  );
};
A.tmHandGo = async ({ id }, el) => {
  const day = $('#tmHdDay').value || today(),
    note = ($('#tmHdNote').value || '').trim(),
    picks = [...document.querySelectorAll('#tmHandB select[data-link]')].map(s => [s.dataset.link, s.value]);
  if (day < today()) return toast(TM_WHY.bad_day);
  if (el) el.disabled = true;
  let ok = 0,
    last = null;
  const api = await tmApi();
  for (const [link, to] of picks)
    try {
      await api.teamMoveAsk(link, to, day, 'leaving', note);
      ok++;
    } catch (e) {
      last = e;
    }
  if (!ok) {
    if (el) el.disabled = false;
    return toast(tmWhy(last));
  }
  closeAll();
  TM.tab = 'moves';
  await tmLoad(true);
  render();
  toast(
    'Asked for ' +
      ok +
      (ok === 1 ? ' client' : ' clients') +
      (ok < picks.length ? ', ' + (picks.length - ok) + ' could not be' : '') +
      '. Each new coach takes them on, then each client agrees.',
    'good',
  );
};
A.tmHandAsk = ({ id }, el) =>
  tmDo(el, api => api.teamHandAsk(id), 'Asked. They are told, and it shows on their Team page.');
/* the coach's side: the owner asked them to hand their clients over */
A.tmHandMine = () => A.tmMoveNew();
A.tmHandDone = (d, el) => tmDo(el, api => api.teamHandDone(), 'Put away.');
/* removing a coach who still has clients: hand them over first, if the owner wants to */
const tmRemoveHand = m =>
  isTeamCoach(m) && (m.clients || 0) > 0
    ? `<div class="tm-hide small" id="tmRmHand"><p>${esc(m.name || 'They')} still ${m.clients === 1 ? 'has 1 client' : 'has ' + m.clients + ' clients'}. Hand them over first if they are leaving the business.</p><button class="btn sm ghost" data-act="tmManGo" data-k="tmHand" data-id="${esc(m.id)}">Hand over their clients</button></div>`
    : '';

/* ---------- a member's own page: their room, away, the owner's ask and notes ---------- */
function tmMemberRun() {
  const t = TM.mine;
  if (!isTeamCoach(t)) return '';
  // the team may have been loaded from Coach Command, where a coach's notes are not read: read them now
  if (!TM.spAt) {
    TM.spAt = Date.now();
    tmApi()
      .then(api => api.teamSpots())
      .then(r => {
        TM.spots = r || [];
        if (TM.spots.length) tmRedraw();
      })
      .catch(() => {});
  }
  const a = awayOf(t, today()),
    hand = t.hand_asked_at
      ? `<section class="card stack tm-needs" id="tmHandMine"><h2>${esc(t.owner_name)} asked you to hand your clients over</h2><p class="small">Move each client to another coach in the team. The new coach takes them on, then each client agrees in their app.</p><div class="row" style="gap:8px"><button class="btn sm ember" data-act="tmMoveNew">Move a client</button><button class="btn sm ghost" data-act="tmHandDone">Done, or talked it over</button></div></section>`
      : '';
  const away = `<section class="card stack" id="tmAwayMine"><div class="between"><h2>Away</h2><button class="btn sm ghost" data-act="tmAway">${a.k === 'none' ? 'Mark away' : 'Change'}</button></div><p class="small">${a.k === 'none' ? `Going on holiday or off sick? Say when. ${esc(t.owner_name)} looks after your clients who agreed to the team meanwhile.` : `${a.k === 'now' ? 'Away now' : 'Away'} ${esc(tmDay(a.from))} to ${esc(tmDay(a.to))}.${t.away_tell ? ' Your clients get your note on the first day.' : ''}`}</p>${t.cap ? `<p class="small muted" id="tmRoomMine">Room: ${esc(roomWords(t.clients || 0, t.cap))}</p>` : ''}</section>`;
  const sp = TM.spots || [],
    notes = sp.length
      ? `<section class="card stack" id="tmNotes"><h2>Notes on your replies</h2>${sp
          .slice(0, 8)
          .map(s => {
            const v = SPOT_VERDICTS.find(x => x.k === s.verdict) || SPOT_VERDICTS[0];
            return `<div class="tm-spn"><span class="pill ${v.tone}">${esc(v.n)}</span>${s.seen ? '' : '<span class="pill ice">New</span>'}<span class="grow small"><b>${esc(s.client || 'A client')}</b> · week of ${esc(shortDate(s.week))}${s.note ? `<span style="display:block">“${esc(s.note)}”</span>` : ''}</span></div>`;
          })
          .join(
            '',
          )}<p class="tiny muted">${esc(t.owner_name)} looks at a few answered check-ins a week, of clients who agreed to the team.</p></section>`
      : '';
  return hand + away + notes;
}
A.tmNotes = () => {
  const n = document.getElementById('tmNotes');
  if (n) n.scrollIntoView({ block: 'start', behavior: 'smooth' });
};

/* ---------- spot checks: the owner's tab ---------- */
let TSP = { word: '' }; // the check-in a note is being written for
function tmSpotCard() {
  const p = TM.spot;
  if (!p) return `<section class="card" id="tmSpots"><p class="empty">Looking for this week’s check-ins.</p></section>`;
  const rows = (p.rows || [])
    .map(r => {
      const open = TSP.word === r.id;
      return `<article class="tm-spk" data-id="${esc(r.id)}"><div class="between"><div><b>${esc(r.client || 'A client')}</b><span class="small muted" style="display:block">With ${esc(r.coach_name || 'a coach')} · week of ${esc(shortDate(r.week))} · answered ${esc(niceDate(dkey(new Date(r.feedback_at))).toLowerCase())}</span></div>${TM.sample ? '<span class="pill gold">Sample</span>' : ''}</div>
        <dl class="tm-qa">${(r.answers || [])
          .slice(0, 8)
          .map(
            x =>
              `<dt class="small muted">${esc(x.q || '')}</dt><dd class="small">${esc(String(x.a == null ? '' : x.a))}</dd>`,
          )
          .join('')}</dl>
        <div class="tm-reply small"><span class="tiny muted" style="display:block">${esc(r.coach_name || 'Their coach')}’s reply</span>${esc(r.feedback || '')}</div>
        ${open ? `<label class="f">What is worth a word <span class="muted">${esc(r.coach_name || 'The coach')} reads this</span><textarea class="inp" id="tmSpN" rows="3" maxlength="1000"></textarea></label><div class="row" style="gap:8px"><button class="btn sm ember" data-act="tmSpotGo" data-id="${esc(r.id)}" data-v="word">Send the note</button><button class="btn sm ghost" data-act="tmSpotWord" data-id="">Cancel</button></div>` : `<div class="row" style="gap:8px"><button class="btn sm ghost" data-act="tmSpotGo" data-id="${esc(r.id)}" data-v="good">${ic('check')} Good reply</button><button class="btn sm ghost" data-act="tmSpotWord" data-id="${esc(r.id)}">Worth a word</button></div>`}
      </article>`;
    })
    .join('');
  const past = (TM.spots || [])
    .map(s => {
      const v = SPOT_VERDICTS.find(x => x.k === s.verdict) || SPOT_VERDICTS[0];
      return `<div class="tm-spn"><span class="pill ${v.tone}">${esc(v.n)}</span><span class="grow small"><b>${esc(s.coach_name || 'A coach')}</b> · ${esc(s.client || 'a client who has since switched it off')} · week of ${esc(shortDate(s.week))}${s.note ? `<span class="muted" style="display:block">“${esc(s.note)}”</span>` : ''}</span><span class="tiny muted">${s.seen ? 'Read' : 'Not read yet'}</span></div>`;
    })
    .join('');
  return `<section class="card stack" id="tmSpots"><div><h2>Spot checks</h2><p class="small muted" id="tmSpotLine">${esc(spotLine(p))}</p></div>${rows}
    ${past ? `<details class="tm-left"${(p.rows || []).length ? '' : ' open'}><summary class="small">Looked at, last 90 days (${(TM.spots || []).length})</summary>${past}</details>` : ''}
    <p class="tiny muted">Only check-ins of clients who agreed to the team, already answered by their coach. A coach sees your note under Team, and is sent a notification. Your own clients are never in it.</p></section>`;
}
A.tmSpotWord = ({ id }) => {
  TSP.word = id || '';
  const at = $('#tmTabBody');
  if (at) at.innerHTML = tmSpotCard();
  const n = $('#tmSpN');
  if (n) n.focus();
};
A.tmSpotGo = async ({ id, v }, el) => {
  const nt = $('#tmSpN'),
    note = v === 'word' && nt ? nt.value.trim() : '',
    bad = spotCheck(v, note);
  if (bad) return toast(bad);
  TSP.word = '';
  const ok = await tmDo(
    el,
    api => api.teamSpotPut(id, v, note),
    v === 'good' ? 'Marked a good reply. They are told.' : 'Sent. They read it under Team.',
  );
  if (ok) {
    TM.spots = (await (await tmApi()).teamSpots().catch(() => TM.spots)) || TM.spots;
    render();
  }
};

/* ---------- activity: the owner's tab ---------- */
function tmActCard() {
  const rows = TM.act;
  return `<section class="card stack" id="tmAct"><div class="between"><h2>Activity</h2><div class="tm-ps" role="group" aria-label="Period">${ACTIVITY_DAYS.map(d => `<button class="tm-p" data-act="tmActDays" data-d="${d}" aria-pressed="${TM.actDays === d}">${d} days</button>`).join('')}</div></div>
    ${!rows ? '<p class="empty">Looking.</p>' : rows.length ? `<ol class="tm-acts">${rows.map(e => `<li><span class="tiny muted tn">${esc(niceDate(dkey(new Date(e.at))))}</span><span class="small">${esc(activityWords(e))}</span></li>`).join('')}</ol>` : '<p class="empty">Nothing yet in this period.</p>'}
    <p class="tiny muted">Who joined and left, roles, room, away, moves and spot checks. A client is never named here.</p></section>`;
}
A.tmActDays = async ({ d }) => {
  TM.actDays = +d || 28;
  TM.act = null;
  render();
  TM.act = (await (await tmApi()).teamActivity(TM.actDays).catch(() => [])) || [];
  render();
};
/* the two new tabs load what they need when opened */
async function tmTabLoad(t) {
  const api = await tmApi();
  if (t === 'spots') {
    TM.spot = (await api.teamSpotPick().catch(() => TM.spot)) || null;
    TM.spots = (await api.teamSpots().catch(() => TM.spots)) || [];
  }
  if (t === 'activity') TM.act = (await api.teamActivity(TM.actDays).catch(() => [])) || [];
  if (S.tab === 'team' && TM.tab === t) render();
}
