/* ================= journeys: a page of their own =================
   Plan 15 of the coach walkthrough (owner's approval, 7 December 2026, of "Coach walkthrough, part two", and of
   the mock "Group chats and Journeys", built as shown). A journey is a coach_groups row of kind 'journey'
   (supabase/migrations/20261220100000_group_chats_journeys.sql): its own members, who join by choice under a
   chosen name, and a challenge that always exists. It can be for a group chat's members (chat_id), a tag, chosen
   clients or everyone. The rules of the old group journeys hold: no ranking, behaviours only (never weight or
   calories), Strava never counts, a member can travel privately, and the database works out the distance. */

const JR_SUB =
  'A route to travel together. Each habit kept takes a client further; everyone can reach the finish and nobody is ranked.';
const jrNewBtn = () =>
  grOn() ? `<button class="btn sm ember" data-act="jrNew" data-tour="jr.new">${ic('plus')} New challenge</button>` : '';

/* where a journey is, in a line */
function jrWhen(j) {
  const ch = cleanChallenge(j.challenge);
  if (!ch) return '';
  const st = challengeState(ch, today());
  return `${routeOf(ch.route).name} · ${st === 'soon' ? 'starts ' + inDate(ch.start) : st === 'over' ? 'finished ' + inDate(challengeEnd(ch)) : grDayWord(ch, today())}`;
}
/* who it is for, in words */
function jrFor(j) {
  const chat = j.chat_id && grFind(j.chat_id);
  if (chat) return 'the members of ' + chat.name;
  if (j.to_all) return 'everyone';
  const n = grMembers(j).length;
  return n + ' client' + (n === 1 ? '' : 's');
}
/* added up: who travels, who has gone quiet, who has reached the finish */
function jrState(j) {
  const ch = cleanChallenge(j.challenge),
    joined = grJoined(j),
    by = grTally(j, ch, grOne(j)),
    finish = finishFor(ch, joined.length),
    on = challengeState(ch, today()) === 'on',
    t = m => by[m.link_id] || { km: 0, days: 0, last: '', week: 0 },
    quiet = joined.filter(
      m => on && ch.start <= addDays(today(), -3) && (!t(m).last || t(m).last < addDays(today(), -2)),
    ),
    total = joined.reduce((n, m) => n + t(m).km, 0),
    done = ch.mode === 'together' ? (total >= finish ? joined : []) : joined.filter(m => t(m).km >= finish),
    asked = grMembers(j).filter(m => m.state === 'asked'),
    so = Math.max(0, Math.min(ch.days, Math.round((pdate(today()).getTime() - pdate(ch.start).getTime()) / 864e5) + 1));
  return { ch, joined, by, finish, quiet, total, done, asked, so, t, st: challengeState(ch, today()) };
}

function jrPage() {
  if (!grOn() && !grSampleJ())
    return `${libHead('Challenges', '', '')}<p class="empty">Challenges work between real accounts: sign in, and invite a client.</p>`;
  if (grOn() && GR.list === null) grLoad();
  const j = GR.jopen && grFind(GR.jopen);
  if (j && grIsJ(j)) return jrOne(j);
  GR.jopen = '';
  return jrList();
}

/* ---------- the list: a card a journey, under way first ---------- */
function jrList() {
  const js = grJourneys(),
    order = { on: 0, soon: 1, over: 2 },
    sorted = js
      .map(j => ({ j, s: challengeState(cleanChallenge(j.challenge), today()) }))
      .sort((a, b) => order[a.s] - order[b.s]);
  const head = coDesk() ? cdHead('Challenges', JR_SUB, jrNewBtn()) : libHead('Challenges', JR_SUB, jrNewBtn());
  if (!js.length)
    return `${head}${
      grOn() && GR.list === null
        ? '<p class="empty">Loading your challenges</p>'
        : `<section class="card stack"><h2>Start your first challenge</h2><p class="small muted">Pick a route, the dates and which habits count, then who it is for: chosen clients, a tag, everyone or a group chat's members. Each client says yes first and chooses the name others see.</p>${grOn() ? `<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn ember" data-act="jrNew">${ic('flag')} New challenge</button></div>` : ''}</section>`
    }${echCoachCard()}${jrFoot}`;
  return `${head}<div class="jr-list" data-tour="jr.list">${sorted.map(({ j }) => jrCard(j)).join('')}</div>${echCoachCard()}${jrFoot}`;
}
const jrFoot = `<p class="tiny muted">A challenge counts behaviours only: never weight lost or calories under a target. Strava never counts, and a workout only WHOOP recorded does not count as movement. Nobody is ranked.</p>`;
function jrCard(j) {
  if (!j.sample && !GR.one[j.id]) grLoadOne(j).catch(() => {});
  const s = jrState(j),
    pct =
      s.ch.mode === 'together'
        ? Math.min(1, s.total / s.finish)
        : s.joined.length
          ? s.joined.reduce((n, m) => n + Math.min(1, s.t(m).km / s.finish), 0) / s.joined.length
          : 0;
  return `<button class="card jr-card" data-act="jrOpen" data-id="${j.id}"><span class="row" style="gap:6px;flex-wrap:wrap"><b class="ell">${esc(j.name)}</b>${j.sample ? '<span class="pill gold">Sample</span>' : ''}${s.st === 'on' ? '<span class="pill good">Under way</span>' : s.st === 'soon' ? '<span class="pill">Starts ' + esc(inDate(s.ch.start)) + '</span>' : '<span class="pill">Finished</span>'}${j.closed ? '<span class="pill">Closed</span>' : ''}</span>
  <span class="small muted ell" style="display:block">${esc(jrWhen(j))} · for ${esc(jrFor(j))}</span>
  <span class="jr-bar" aria-hidden="true"><i style="width:${Math.round(pct * 100)}%"></i></span>
  <span class="row small" style="gap:12px;flex-wrap:wrap"><span><b>${s.joined.length}</b> travelling</span>${s.st === 'on' ? `<span class="${s.quiet.length ? 'jr-q' : 'muted'}"><b>${s.quiet.length}</b> gone quiet</span>` : ''}${s.asked.length ? `<span class="muted"><b>${s.asked.length}</b> not answered</span>` : ''}<span class="muted">finish at ${fmt(s.finish)} km</span></span></button>`;
}

/* ---------- one journey: the map, who travels, who has gone quiet ---------- */
function jrOne(j) {
  if (!j.sample && !GR.one[j.id]) grLoadOne(j).catch(() => {});
  const s = jrState(j),
    chat = j.chat_id && grFind(j.chat_id),
    people = s.joined.map(m => ({ name: m.name, km: s.t(m).km, way: s.t(m).week })),
    real = m => (m.c ? m.c.name : 'A former client'),
    btns = `${chat ? `<button class="btn sm ghost" data-act="grOpen" data-id="${chat.id}">${ic('chat')} Open the group chat</button>` : ''}${
      j.sample
        ? ''
        : `<button class="btn sm ghost" data-act="grCh" data-id="${j.id}">${ic('edit')} Change</button><button class="btn sm ghost" data-act="grAsk" data-id="${j.id}">${ic('users')} Ask clients</button><button class="btn sm ghost" data-act="grClose" data-id="${j.id}">${j.closed ? 'Open again' : 'Close'}</button><button class="icon-btn" data-act="grDel" data-id="${j.id}" aria-label="Delete the challenge">${ic('trash')}</button>`
    }`,
    back = `<button class="link jr-back" data-act="jrBack">${ic('chev-l')} Challenges</button>`,
    head = `<div class="jr-h">${back}<div class="between" style="gap:10px;flex-wrap:wrap;align-items:flex-start"><span style="min-width:0"><span class="row" style="gap:6px;flex-wrap:wrap"><h1 class="jr-n">${esc(j.name)}</h1>${j.sample ? '<span class="pill gold">Sample</span>' : ''}</span><span class="small muted" style="display:block">${esc(jrWhen(j))} · finish at ${fmt(s.finish)} km${s.ch.mode === 'together' ? ', travelled together' : ''} · for ${esc(jrFor(j))}</span></span><span class="row jr-btns" style="gap:6px;flex-wrap:wrap">${btns}</span></div></div>`,
    banners = `${j.sample ? `<div class="banner">${ic('flag')}<span>A sample challenge of your sample clients, with invented days. Nothing here is stored or sent.</span></div>` : ''}${j.closed ? `<div class="banner">${ic('lock')}<span>This challenge is closed: members can still see it and no day is counted.</span></div>` : ''}`,
    stats = `<div class="dash-stats gr-stats jr-stats" data-tour="jr.stats"><div class="stat"><div class="num">${s.joined.length}</div><span>Travelling</span></div><div class="stat"><div class="num">${s.quiet.length}</div><span>Gone quiet</span></div><div class="stat"><div class="num">${s.ch.mode === 'together' ? fmt(s.total) + ' km' : s.done.length}</div><span>${s.ch.mode === 'together' ? 'Together so far' : 'Reached the finish'}</span></div><div class="stat"><div class="num">${s.so}</div><span>Days in, of ${s.ch.days}</span></div></div>`,
    map = `<section class="card stack" data-tour="jr.map"><h2>The map</h2>${grMap(s.ch, s.finish, s.ch.mode === 'together' ? [{ name: 'Everyone', km: s.total, way: 0, me: true }] : people, { label: 'Where each member is on the route' })}${grLegend(s.ch.counts)}${s.ch.mode === 'together' ? '' : `<div class="jr-team"><span class="small muted">Team total</span><b>${fmt(s.total)} km</b><small class="muted">Everyone on the challenge, added up. Members see it too once three or more are on the map, leaving out anyone who travels privately.</small></div>`}<p class="tiny muted">Members see the map with each other's chosen names and how they travel this week, never each other's figures. Those who travel privately are on your map only.</p></section>`,
    quiet =
      s.st === 'on'
        ? `<section class="card stack" data-tour="jr.quiet"><h2>Gone quiet</h2>${
            s.quiet.length
              ? s.quiet
                  .map(
                    m =>
                      `<div class="crow" style="cursor:default"><span class="av">${esc(initials(real(m)))}</span><span class="grow"><b>${esc(real(m))}</b><small class="muted" style="display:block">${s.t(m).last ? 'Last counted ' + esc(inDate(s.t(m).last)) : 'Nothing counted yet'}</small></span>${m.c ? `<button class="btn sm ghost" data-act="chat" data-id="${m.c.id}">${ic('chat')} Message</button>` : ''}</div>`,
                  )
                  .join('')
              : '<p class="small muted">Everyone has counted something in the last three days.</p>'
          }<p class="tiny muted">Nothing counted for three days. A message goes to them on their own, never to the challenge.</p></section>`
        : '',
    asked = s.asked.length
      ? `<section class="card stack"><h2>Asked, no answer yet</h2><p class="small">${s.asked.map(m => esc(real(m))).join(', ')}</p><p class="tiny muted">They see the invitation in their Coach space until they answer.</p></section>`
      : '',
    rows = s.joined
      .slice()
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      .map(m => {
        const t = s.t(m);
        return `<tr><td><b>${esc(m.name)}</b>${m.private ? ' <span class="pill">Privately</span>' : ''}</td><td class="muted">${esc(real(m))}</td><td>${fmt(t.km)} km</td><td>${stampsOf(s.ch, s.finish, t.km, [], s.st !== 'soon').filter(x => x.got).length} of ${routeOf(s.ch.route).marks.length}</td><td>${t.week ? wayIcon(wayOf(t.week).key) : '-'}</td><td>${t.days}</td><td class="muted">${t.last ? esc(inDate(t.last)) : '-'}</td><td>${!j.sample ? `<button class="icon-btn" data-act="grRemove" data-g="${j.id}" data-l="${m.link_id}" aria-label="Take ${esc(real(m))} off the challenge">${ic('x')}</button>` : ''}</td></tr>`;
      })
      .join(''),
    table = `<section class="card stack jr-who"><h2>Everyone on it</h2>${
      s.joined.length
        ? `<div class="jr-tw tscroll"><table class="tbl"><thead><tr><th>Chosen name</th><th>Client</th><th>Distance</th><th>Stamps</th><th>This week</th><th>Days counted</th><th>Last</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<p class="empty">Nobody has joined yet.${j.to_all ? ' Everyone is asked the next time they open the app.' : ''}</p>`
    }<p class="tiny muted">Only you see real names and distances side by side. Members are never shown who is ahead.</p></section>`;
  return `<div class="jr-pg">${head}${banners}${stats}${s.st === 'over' ? grSummary(j, s.ch, s.joined, s.by, s.finish) : ''}<div class="jr-cols"><div class="stack">${map}${table}</div><div class="stack">${quiet}${asked}</div></div></div>`;
}

A.jrOpen = ({ id }) => {
  closeAll();
  GR.jgo = id;
  A.tab({ tab: 'journeys' });
};
A.jrBack = () => {
  GR.jopen = '';
  render();
};

/* ---------- a new journey in four steps: route, dates, what counts, who ---------- */
A.jrNew = ({ chat } = {}) => {
  if (!grOn()) return;
  const start = grNextMonday(),
    ch = cleanChallenge(januaryTemplate(start));
  GR.jr = {
    step: 1,
    name: '',
    route: ch.route,
    start: ch.start,
    days: ch.days,
    finish: ch.finish,
    counts: ch.counts,
    mode: 'own',
    who: chat ? 'chat' : 'some',
    chat: chat || '',
    pick: new Set(),
    all: false,
    colour: 'gold',
  };
  GR.ed = GR.jr; // the client picker (grPickHtml, grPickOne, grTag) ticks into GR.ed
  openSheet(jrStepHtml(), true);
};
const JR_STEPS = ['Route', 'Dates', 'What counts', 'Who'];
function jrStepHtml() {
  const w = GR.jr,
    rail = `<ol class="jr-rail">${JR_STEPS.map((n, i) => `<li aria-current="${i + 1 === w.step}" class="${i + 1 < w.step ? 'done' : ''}"><span>${i + 1}</span>${n}</li>`).join('')}</ol>`;
  let body = '';
  if (w.step === 1)
    body = `<div class="stack jr-routes">${routePick(w.route, 'jrRoute')}</div><label class="f">Name<input class="inp" id="jrN" maxlength="40" value="${esc(w.name)}" placeholder="${esc(routeOf(w.route).name)}"></label><p class="tiny muted">Members see the name, so keep health conditions out of it.</p>`;
  else if (w.step === 2)
    body = `<div class="grid2"><label class="f">Starts<input class="inp" type="date" id="jrS" value="${esc(w.start)}"></label><label class="f">Days<input class="inp" id="jrD" inputmode="numeric" value="${w.days}" data-on="jrMax"></label></div>
    <label class="f">Finish, in km<input class="inp" id="jrF" inputmode="numeric" value="${w.finish}"><small class="muted" id="jrMax"></small></label>
    <div class="f">How they travel${segHtml(
      'jrMode',
      [
        ['own', 'Each to their own finish'],
        ['together', 'Together, one finish'],
      ],
      w.mode,
    )}<small class="muted">Together adds everyone's distance up towards one finish, as far again for each member.</small></div>`;
  else if (w.step === 3)
    body = `<div class="f">What counts, once a day each<div class="stack">${HABITS.map(h => `<button class="chk" data-act="jrCount" data-b="${h.bit}" aria-pressed="${!!(w.counts & h.bit)}"><span class="tb"></span><span>${wayIcon(h.way)} ${esc(h.label)}<small class="muted" style="display:block;font-weight:400">${esc(h.wayLabel)}, ${h.km} km</small></span></button>`).join('')}</div></div><p class="tiny muted">Behaviours only: weight lost or calories under a target never count. Strava never counts, and a workout only WHOOP recorded does not count as movement.</p>`;
  else {
    const chats = grChats().filter(g => !g.sample);
    body = `<div class="f">Who it is for${segHtml(
      'jrWho',
      [
        ['some', 'Clients I choose'],
        ['all', 'Everyone'],
      ].concat(chats.length ? [['chat', 'A group chat']] : []),
      w.who,
    )}</div><div id="grPick">${jrPickHtml()}</div><p class="tiny muted">Each client is asked first and joins under a name they choose. They can travel privately, on your map only.</p>`;
  }
  const last = w.step === JR_STEPS.length;
  return `${sh('New challenge')}<div class="sheet-b stack" id="jrB">${rail}${body}</div><div class="sheet-f">${w.step > 1 ? `<button class="btn ghost" data-act="jrStep" data-d="-1">Back</button>` : ''}<button class="btn ember" data-act="${last ? 'jrSave' : 'jrStep'}" data-d="1">${last ? 'Start the challenge' : 'Next'}</button></div>`;
}
function jrPickHtml() {
  const w = GR.jr;
  if (w.who === 'all') return `<p class="small muted">Every client you have now, and each new one, is asked.</p>`;
  if (w.who === 'chat') {
    const chats = grChats().filter(g => !g.sample);
    return `<div class="stack">${chats.map(g => `<button class="chk" data-act="jrChat" data-id="${g.id}" aria-pressed="${w.chat === g.id}"><span class="tb"></span><span>${esc(g.name)}<small class="muted" style="display:block;font-weight:400">${grJoined(g).length} joined</small></span></button>`).join('')}</div><p class="tiny muted">Its members are asked; anyone who joins the chat later can be asked from the challenge.</p>`;
  }
  return grPickHtml(libClients(), new Set(), w);
}
const jrRedraw = () => {
  const b = topSheet();
  if (b) b.innerHTML = jrStepHtml();
  if (GR.jr.step === 2) I.jrMax();
};
/* what is typed on a step is kept before moving on */
function jrKeep() {
  const w = GR.jr,
    v = id => ($(id) ? $(id).value : null);
  if (w.step === 1 && v('#jrN') !== null) w.name = v('#jrN').trim();
  if (w.step === 2) {
    if (v('#jrS')) w.start = v('#jrS');
    w.days = Math.max(7, Math.min(90, Number(v('#jrD')) || w.days));
    w.finish = Math.max(1, Number(v('#jrF')) || w.finish);
  }
}
A.jrStep = ({ d }) => {
  const w = GR.jr;
  jrKeep();
  if (Number(d) > 0) {
    if (w.step === 2 && !w.start) return toast('Pick a start date');
    if (w.step === 3 && !(w.counts & 15)) return toast('Pick at least one habit to count');
  }
  w.step = Math.max(1, Math.min(JR_STEPS.length, w.step + Number(d)));
  jrRedraw();
};
A.jrRoute = ({ r }) => {
  jrKeep();
  GR.jr.route = r;
  jrRedraw();
};
A.jrCount = ({ b }, el) => {
  GR.jr.counts ^= Number(b);
  el.setAttribute('aria-pressed', String(!!(GR.jr.counts & Number(b))));
};
A.jrChat = ({ id }) => {
  GR.jr.chat = id;
  $('#grPick').innerHTML = jrPickHtml();
};
I.jrMax = () => {
  const el = $('#jrMax');
  if (!el) return;
  const days = Math.max(7, Math.min(90, Number($('#jrD').value) || 28));
  el.textContent = `Every day kept would reach ${fmt(days * dayMax(GR.jr.counts))} km. Around two thirds of that lets someone miss days and still finish.`;
};
SEG.jrMode = v => {
  GR.jr.mode = v;
};
SEG.jrWho = v => {
  const w = GR.jr;
  w.who = v;
  w.all = v === 'all';
  if (v === 'chat' && !w.chat) w.chat = (grChats().find(g => !g.sample) || {}).id || '';
  $('#grPick').innerHTML = jrPickHtml();
};
A.jrSave = async (_, el) => {
  const w = GR.jr;
  jrKeep();
  const name = (w.name || routeOf(w.route).name).slice(0, 40),
    ch = cleanChallenge({
      name,
      route: w.route,
      start: w.start,
      days: w.days,
      finish: w.finish,
      counts: w.counts,
      mode: w.mode,
    }),
    chat = w.who === 'chat' ? grFind(w.chat) : null,
    ask = w.who === 'chat' ? (chat ? grJoined(chat).map(m => m.link_id) : []) : w.who === 'some' ? [...w.pick] : [];
  if (!ch) return toast('Pick a start date');
  if (w.who === 'chat' && !chat) return toast('Pick a group chat');
  if (w.who === 'some' && !ask.length) return toast('Pick someone first');
  el.disabled = true;
  try {
    const api = await grApi(),
      j = await api.groupAdd({
        name,
        about: '',
        colour: w.colour,
        to_all: w.who === 'all',
        kind: 'journey',
        chat_id: chat ? chat.id : null,
        challenge: ch,
      });
    if (ask.length) await api.ask(j.id, ask);
    closeSheet();
    await grLoad(true);
    A.jrOpen({ id: j.id });
    grLoadOne(grFind(j.id)).catch(() => {});
    toast('Challenge started, and your clients asked', 'good');
  } catch (e) {
    el.disabled = false;
    toast('That did not save. Check your connection and try again.');
  }
};
