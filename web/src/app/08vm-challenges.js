/* ================= Ember challenges: journeys anyone can join =================
   The owner's request of 9 December 2026 ("it can be something any regular user can take part of, i.e. Ember can
   set up challenges"), built overnight at his word without the usual approval step; plan:
   https://claude.ai/artifact/1hLwY9E9LqYmAJLyaKr1AD. Ember itself sets up a journey along a real route (the first:
   the Wild Atlantic Way, 28 days from Monday 4 January 2027) and anyone with an account can join it, with a coach
   or without. The rules are in challenges.js, the journey's own sums in groups.js, the database's side in
   supabase/migrations/20261228100000_ember_challenges.sql.

   The rules that hold:
   - Behaviours only, as every journey: never weight lost or calories under a target. Strava is never in the diary
     so it never counts; a workout only WHOOP recorded does not count as movement, and steps of a day WHOOP filled
     do not count unless typed by hand (ecKept), because other people see something worked out from them.
   - What is sent is which of the four counted things were kept each day, a number from 0 to 15. The database works
     out the kilometres. No food, weight or other figure is sent, and nothing goes to Ember AI.
   - Nothing is ticked for anyone. A person is shown to other travellers only if they switch it on, under a name
     they choose, and then only to those on the same stretch, in the order of their names. Nobody is ranked.
   - What everyone travelled together and how many are on each stretch show from three travellers up.
   - A coach is told only if their client switches that on, through the copy the client's own app sends (coachCopy):
     the challenge, how far, the stamps. Never the name they travel under.
   - Only an Ember admin (a row of ember_admins, added by the owner) sees the set-up screens; the database refuses
     everyone else whatever the app shows.
   - No price, no payment link, no push.
   The browser test stands in for the server with window.__echStand, honoured only in the device-only mode. */
const EC = { list: null, at: 0, busy: false, view: {}, admin: undefined, adm: null, ed: null, pubT: 0 };
const ecStand = () => !Store.durable && guided() && !!window.__echStand;
const ecOn = () => (ecStand() || (Store.durable && authConfigured())) && guided() && !DEMO && !LENS;
const ecApi = async () => (ecStand() ? window.__echStand : challengesApi(await supabaseClient()));
const ecFind = id => (EC.list || []).find(c => c.id === id);
const ecMine = () => (EC.list || []).filter(c => c.me);
/* joined and still worth showing: about to start, under way, or over in the last fortnight */
const ecShown = () => ecMine().filter(c => challengeEnd(c) >= addDays(today(), -14));
const ecLive = () => ecMine().filter(c => challengeState(c, today()) !== 'over' && c.state === 'open');
/* open to join today */
const ecCanJoin = c => !c.me && c.state === 'open' && challengeState(c, today()) !== 'over';
const ecWhen = c =>
  challengeState(c, today()) === 'soon'
    ? 'Starts ' + niceDate(c.start)
    : challengeState(c, today()) === 'over'
      ? 'Finished ' + inDate(challengeEnd(c))
      : grDayWord(c, today());
const ecSpan = c => `${niceDate(c.start)} to ${niceDate(challengeEnd(c))} · ${c.days} days`;

/* What a day counts in an Ember challenge: as a journey of one's own (every habit the person has counts as "a
   habit ticked"), with WHOOP's own steps left out of the target unless typed in by hand. */
function ecKept(k) {
  const h = P.hist[k] || {},
    d = S.days[k] || { date: k, e: [], w: h.w || 0 },
    typed = Array.isArray(h.ty) ? h.ty : [],
    steps = h.ws && !typed.includes('st') ? 0 : h.st || 0;
  let m = 0;
  if (h.n > 0 && !h.im) m |= 1;
  if (allHabits().some(x => habitDone(x, d))) m |= 2;
  if (steps >= (stepGoal() || 8000) || (P.t.w > 0 && (h.w || 0) >= P.t.w)) m |= 4;
  if ((h.ts || 0) > 0 || (h.xm || 0) - (h.wm || 0) >= 30) m |= 8;
  return m;
}
/* the last week of days inside a challenge, as the database takes them */
function ecDays(c) {
  const out = [];
  for (let i = 7; i >= 0; i--) {
    const k = addDays(today(), -i);
    if (k >= c.start && k <= challengeEnd(c)) out.push({ d: k, kept: ecKept(k) });
  }
  return out;
}
/* how far this person has come: the database's figure once it has answered, else this device's own sum */
function ecKm(c) {
  const v = EC.view[c.id];
  if (v && v.me) return Math.max(0, Number(v.me.km) || 0);
  return c.me ? c.me.km : 0;
}
const ecMyDays = c =>
  (((EC.view[c.id] || {}).me || {}).days || []).map(x => ({
    d: String(x.d),
    km: Number(x.km) || 0,
    kept: Number(x.kept) || 0,
  }));

/* ---------- loading ---------- */
async function ecLoad(force) {
  if (!ecOn() || EC.busy || (!force && Date.now() - EC.at < 60000)) return;
  EC.busy = true;
  const before = JSON.stringify([EC.list, EC.view, EC.admin]);
  try {
    const api = await ecApi();
    if (EC.admin === undefined) EC.admin = !!(await api.isAdmin().catch(() => false));
    EC.list = ((await api.list()) || []).map(cleanOpen).filter(Boolean);
    for (const c of EC.list.filter(x => x.me)) {
      if (c.state === 'open' && challengeState(c, today()) === 'on') await api.publish(c.id, ecDays(c)).catch(() => {});
      const v = await api.view(c.id).catch(() => null);
      if (v && v.me) {
        EC.view[c.id] = v;
        c.me.km = Math.max(0, Math.round(Number(v.me.km) || 0));
        c.me.fin = v.me.fin ? String(v.me.fin) : '';
      }
    }
    EC.at = Date.now();
  } catch (e) {
    if (EC.list === null) EC.list = [];
    EC.at = Date.now() - 45000; // asked again in a quarter of a minute
  }
  EC.busy = false;
  if (JSON.stringify([EC.list, EC.view, EC.admin]) !== before) {
    ecRedraw();
    if (typeof cgPublish === 'function' && ecMine().some(c => c.me.coach)) cgPublish(); // the coach's copy follows
  }
}
/* asked for from a screen that draws challenges: never inside the draw itself */
const ecKick = () => {
  if (ecOn() && !EC.busy && Date.now() - EC.at >= 60000) setTimeout(ecLoad, 0);
};
function ecRedraw() {
  const b = $('#ecBody');
  if (b) {
    const c = ecFind(b.dataset.id),
      at = b.scrollTop;
    if (c) {
      b.innerHTML = ecPageHtml(c);
      b.scrollTop = at;
    }
  } else if ($('#ecAdmB')) $('#ecAdmB').innerHTML = ecAdmHtml();
  else if (!sheets.length) render();
}
/* a change in the diary reaches the challenge a few seconds later, as it reaches a coach's journey */
function ecPublishSoon(wait = 8000) {
  if (!ecOn() || !ecLive().length) return;
  clearTimeout(EC.pubT);
  EC.pubT = setTimeout(() => ecLoad(true), wait);
}

/* ---------- Hub, To do today, Overview ---------- */
function ecTiles(tile) {
  if (!ecOn()) return [];
  ecKick();
  const out = ecShown().map(c => {
    const st = challengeState(c, today()),
      km = ecKm(c),
      nx = nextMark(c, km, c.finish);
    return tile(
      'ecOpen',
      `data-id="${esc(c.id)}" data-ec="in"`,
      'flag',
      esc(c.name),
      st === 'soon'
        ? 'You are in · starts ' + esc(inDate(c.start))
        : km >= c.finish
          ? 'Finished · ' + fmt(km) + ' km'
          : st === 'over' || !nx
            ? fmt(km) + ' km travelled'
            : fmt(nx.km - km) + ' km to ' + esc(nx.name),
      st === 'on' ? { bar: Math.min(1, km / c.finish) } : {},
    );
  });
  for (const c of (EC.list || []).filter(ecCanJoin))
    out.push(
      tile(
        'ecOpen',
        `data-id="${esc(c.id)}" data-ec="join" data-tour="hub.challenge"`,
        'flag',
        esc(c.name),
        'An Ember challenge · ' +
          esc(ecWhen(c).replace(/^Starts/, 'starts')) +
          (c.n >= OPEN_MIN ? ' · ' + fmt(c.n) + ' in' : ''),
      ),
    );
  return out;
}
function ecTodo(k) {
  if (!ecOn() || k !== today()) return [];
  ecKick();
  return ecLive()
    .filter(c => challengeState(c, today()) === 'on')
    .map(c => {
      const km = ecKm(c),
        nx = nextMark(c, km, c.finish),
        kept = dayKept(ecKept(today()), c.counts),
        bits = HABITS.filter(h => c.counts & h.bit),
        share = bits.length ? bits.filter(h => kept & h.bit).length / bits.length : 0,
        w = wayOf(kept);
      return {
        kind: 'journey',
        title: c.name + ': ' + (nx ? fmt(nx.km - km) + ' km to ' + nx.name : 'at the finish'),
        sub: fmt(km) + ' km so far' + (w ? ' · ' + w.label.toLowerCase() + ' today' : ' · nothing counted yet today'),
        done: share >= 1,
        ring: share,
        act: 'ecOpen',
        data: { id: c.id },
        go: true,
      };
    });
}
queueMicrotask(() => todoFrom('challenge', ecTodo));
/* a strip on Overview while there is a challenge to join and the person has not put it aside: something to read,
   so a strip and never a card */
function ecStrip() {
  if (!ecOn()) return '';
  ecKick();
  const c = (EC.list || []).filter(ecCanJoin).find(x => LS.get('ember:ecNo') !== x.id);
  if (!c || ecLive().length >= OPEN_MAX) return '';
  return `<div class="pstrip ec-strip" id="ecStrip"><button class="ec-strip-b" data-act="ecOpen" data-id="${esc(c.id)}">${ic('flag')}<span><b>${esc(c.name)}</b><small>An Ember challenge anyone can join · ${esc(ecWhen(c).replace(/^Starts/, 'starts'))}</small></span></button><button class="icon-btn" data-act="ecStripNo" data-id="${esc(c.id)}" aria-label="Not now">${ic('x')}</button></div>`;
}
A.ecStripNo = ({ id }) => {
  LS.set('ember:ecNo', id);
  render();
};

/* ---------- the page ---------- */
A.ecOpen = ({ id }) => {
  const c = ecFind(id);
  if (!c) return;
  openSheet(
    `${sh(c.me ? 'Your challenge' : 'An Ember challenge')}<div class="sheet-b stack gc-page ec-page" id="ecBody" data-id="${esc(c.id)}">${ecPageHtml(c)}</div>`,
    true,
  );
  ecLoad(true);
};
const ecPageHtml = c => (c.me ? ecInHtml(c) : ecIntroHtml(c));
const ecRules = `<p class="tiny muted">Behaviours only: weight lost or calories under a target never count. Strava never counts, and a workout or steps only WHOOP recorded do not count here. Nobody is ranked.</p>`;
/* before joining: what it is, the route, what counts, and one button */
function ecIntroHtml(c) {
  const st = challengeState(c, today()),
    r = routeOf(c.route),
    full = ecLive().length >= OPEN_MAX;
  return `<section class="card stack gr-j ec-hero"><div class="row" style="gap:6px;flex-wrap:wrap"><span class="pill ember">Ember challenge</span>${c.state === 'closed' || st === 'over' ? '<span class="pill">Closed</span>' : st === 'on' ? '<span class="pill good">Under way</span>' : ''}</div>
    <h2 class="ec-name">${esc(c.name)}</h2>${c.about ? `<p class="small">${esc(c.about)}</p>` : ''}
    <div class="ec-facts"><span><b>${fmt(c.finish)} km</b><small>to the finish</small></span><span><b>${r.marks.length}</b><small>stamps</small></span><span><b>${c.days}</b><small>days</small></span>${c.n >= OPEN_MIN ? `<span><b>${fmt(c.n)}</b><small>joined</small></span>` : ''}</div>
    <p class="small muted">${esc(ecSpan(c))}</p>
    ${grMap(c, c.finish, [], { label: 'The route, ' + r.name })}
    <p class="small">${esc(r.marks[0])} to ${esc(r.marks[r.marks.length - 1])}. Every stop on the way earns a stamp, and the last one is the finish.</p></section>
  <section class="card stack"><h2>How you travel</h2><p class="small muted">Once a day each. The finish is about two thirds of what doing all of them every day would reach, so you can miss days and still finish.</p>${grLegend(c.counts, true)}${ecRules}</section>
  ${
    ecCanJoin(c)
      ? full
        ? `<div class="banner">${ic('flag')}<span>You are in ${OPEN_MAX} Ember challenges, the most at once. Finish or leave one to join this.</span></div>`
        : `<button class="btn ember" data-act="ecJoin" data-id="${esc(c.id)}" id="ecJoinB">${st === 'on' ? 'Join in' : 'Join the challenge'}</button><p class="tiny muted" style="text-align:center">Free. Leave at any time.</p>`
      : `<p class="small muted">This challenge is no longer open to join.</p>`
  }`;
}
/* joined: the journey, the stamps, everyone on the road, and how the person is in it */
function ecInHtml(c) {
  const st = challengeState(c, today()),
    v = EC.view[c.id] || null,
    km = ecKm(c),
    nx = nextMark(c, km, c.finish),
    there = km >= c.finish,
    days = ecMyDays(c),
    run = journeyOf(
      days.map(x => ({ d: x.d, kept: x.kept })),
      c.counts,
      today(),
    ),
    kept = dayKept(ecKept(today()), c.counts),
    earned = WAYS.filter(w => kept & w.bit),
    near = ((v && v.near) || []).slice(0, NEAR_MAX),
    last = landmarks(c).pop().name;
  const next = there
    ? ''
    : st === 'over'
      ? `<p class="small">The challenge has ended, ${fmt(c.finish - km)} km short of ${esc(last)}. Every stamp you collected is kept.</p>`
      : st === 'soon'
        ? `<p class="small">You are in. It starts on ${esc(niceDate(c.start))} at ${esc(landmarks(c)[0].name)}; there is nothing to do until then.</p>`
        : nx
          ? `<p class="small">Next: <b>${esc(nx.name)}</b>, ${fmt(nx.km - km)} km on.</p>`
          : '';
  const todayLine =
    st === 'on' && !there
      ? `<div class="jm-today">${earned.length ? `<span class="small">Today so far</span>${earned.map(w => `<span class="jm-n">${wayIcon(w.key)}${esc(w.label)}</span>`).join('')}` : `<span class="small muted">Nothing counted yet today. Log something to set off.</span>`}</div>`
      : '';
  const fin = there
    ? `<section class="card stack ec-fin" id="ecFin"><div class="ec-fin-h">${ic('flag')}<div><b>You reached ${esc(last)}</b><small>${esc(c.name)}${c.me.fin ? ' · finished ' + esc(inDate(c.me.fin)) : ''}</small></div></div><div class="ec-facts"><span><b>${fmt(km)} km</b><small>travelled</small></span><span><b>${days.filter(x => x.km > 0).length}</b><small>days on the road</small></span><span><b>${routeOf(c.route).marks.length}</b><small>stamps</small></span></div><button class="btn ember sm" data-act="ecShare" data-id="${esc(c.id)}" style="align-self:flex-start">Share my finish</button></section>`
    : '';
  return `${fin}<section class="card stack gr-j"><div class="between"><h2>${esc(c.name)}</h2><span class="muted small">${esc(st === 'soon' ? 'starts ' + inDate(c.start) : st === 'over' ? 'finished' : grDayWord(c, today()))}</span></div>
    <div class="row" style="align-items:baseline;gap:8px"><span class="num" style="font-size:34px;line-height:1">${fmt(km)}</span><span class="muted">km of ${fmt(c.finish)}</span></div>
    ${bar(Math.min(km, c.finish), c.finish, there ? 'good' : 'ember')}${next}${todayLine}
    ${grMap(c, c.finish, [{ name: c.me.name || 'You', km, way: kept, me: true }, ...near.map(p => ({ name: String(p.name || ''), km: Number(p.km) || 0, way: Number(p.way) || 0 }))])}
    ${st === 'soon' ? '' : `<div class="between small"><span class="muted">Your days in a row</span><b>${run.streak}${run.rest ? ' · ' + run.rest + ' rest day' + (run.rest === 1 ? '' : 's') + ' banked' : ''}</b></div>`}
    ${km > 0 && !there ? `<button class="btn sm ghost" data-act="ecShare" data-id="${esc(c.id)}" style="align-self:flex-start">Share where I am</button>` : ''}
    <details class="gr-how"><summary class="small">What counts</summary>${grLegend(c.counts, true)}<p class="tiny muted">Seven days in a row banks a rest day, two at most; a missed day uses one and your run carries on. Only the last seven days can still be counted, so open Ember at least once a week.</p>${ecRules}</details></section>
    ${st === 'soon' ? '' : jrStampsHtml(c, c.finish, km, days, 'ec:' + c.id)}
    ${ecCrowdHtml(c, v, km)}
    <section class="card stack" id="ecYou"><h2>You in this challenge</h2>
      <div class="between small"><span class="muted">Other travellers see</span><b>${c.me.seen && c.me.name ? esc(c.me.name) : 'Nothing: you travel unseen'}</b></div>
      ${c.me.hidden ? `<div class="banner">${ic('lock')}<span>Your name was reported and is hidden for now. Choose another, or wait while Ember looks at it.</span></div>` : ''}
      ${hasCoach() ? `<div class="between small"><span class="muted">${esc(fvCoachFirst())} sees how you are getting on</span><b>${c.me.coach ? 'Yes' : 'No'}</b></div>` : ''}
      <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-act="ecJoin" data-id="${esc(c.id)}">${ic('edit')} Change</button><button class="btn sm ghost" data-act="ecLeave" data-id="${esc(c.id)}">Leave</button></div></section>
    <p class="tiny muted">Ember is sent which of the four things you did each day, to work out your kilometres. Never what you ate, your weight or any other figure, and nothing goes to Ember AI.</p>`;
}
/* everyone on the road: counts only, and the names of those on the same stretch who chose to be seen */
function ecCrowdHtml(c, v, km) {
  if (!v) return '';
  const n = Number(v.n) || 0,
    s = stretches(c, v.legs),
    mine = stretchOf(c, km),
    near = (v.near || []).slice(0, NEAR_MAX),
    big = s ? Math.max(1, ...s.rows.map(r => r.n), s.done) : 1,
    row = (label, k, me) =>
      `<div class="ec-leg ${me ? 'me' : ''}"><span class="ec-leg-l">${label}${me ? '<em>You are here</em>' : ''}</span><span class="ec-leg-b"><i style="width:${Math.round((k / big) * 100)}%"></i></span><b>${fmt(k)}</b></div>`;
  if (n < OPEN_MIN)
    return `<section class="card stack" id="ecCrowd"><h2>Travellers</h2><p class="small muted">${n === 1 ? 'You are the first on the road.' : n + ' on the road so far.'} How many are on each stretch, and what everyone has travelled together, show once three people are in.</p></section>`;
  return `<section class="card stack" id="ecCrowd" data-tour="ec.crowd"><div class="between"><h2>Travellers</h2><span class="small muted">${fmt(n)} on the road</span></div>
    <div class="ec-facts"><span><b>${fmt(Number(v.total) || 0)} km</b><small>travelled together</small></span><span><b>${fmt(Number(v.week) || 0)}</b><small>out this week</small></span><span><b>${fmt(Number(v.fin) || 0)}</b><small>at the finish</small></span></div>
    ${togetherWords(v.total, c.finish) ? `<p class="small">${esc(togetherWords(v.total, c.finish))}</p>` : ''}
    ${
      s
        ? `<div class="ec-legs" id="ecLegs">${s.done ? row('Finished at ' + esc(landmarks(c).pop().name), s.done, mine === -1) : ''}${s.rows
            .slice()
            .reverse()
            .filter(r => r.n || r.i === mine)
            .map(r => row(esc(r.from) + ' to ' + esc(r.to), r.n, r.i === mine))
            .join('')}</div>`
        : ''
    }
    ${
      near.length
        ? `<div class="f" id="ecNear">On your stretch<div class="jm-names">${near.map(p => `<button class="jm-n ec-nm" data-act="ecName" data-id="${esc(c.id)}" data-n="${esc(String(p.name || ''))}">${Number(p.way) ? wayIcon(wayOf(Number(p.way)).key) : ''}${esc(String(p.name || ''))}</button>`).join('')}</div></div><p class="tiny muted">People who chose to be seen, in the order of their names, with how they travelled this week. Tap a name to report it.</p>`
        : `<p class="tiny muted">Nobody who chose to be seen is on your stretch just now.</p>`
    }</section>`;
}

/* ---------- joining, and changing how one is in it ---------- */
A.ecJoin = ({ id }) => {
  const c = ecFind(id);
  if (!c) return;
  const me = c.me || { name: '', seen: false, coach: false },
    co = hasCoach() ? esc(fvCoachFirst()) : '';
  openSheet(
    `${sh(c.me ? 'You in this challenge' : 'Join ' + c.name)}<div class="sheet-b stack" id="ecJoinS">
    <label class="f">The name other travellers see<input class="inp" id="ecN" maxlength="24" value="${esc(me.name)}" placeholder="Not your real name, if you would rather" autocomplete="off"></label>
    <button class="chk" data-act="ecTog" id="ecSeen" aria-pressed="${!!me.seen}"><span class="tb"></span><span>Show me to other travellers<small class="muted" style="display:block;font-weight:400">That name and your marker, to people on the same stretch of the route. Never your real name, your food or your weight.</small></span></button>
    ${co ? `<button class="chk" data-act="ecTog" id="ecCo" aria-pressed="${!!me.coach}"><span class="tb"></span><span>Let ${co} see how I am getting on<small class="muted" style="display:block;font-weight:400">The challenge, how far you are and your stamps. Not the name you travel under.</small></span></button>` : ''}
    <p class="small muted">Both are off until you switch them on, and you can change them at any time. With both off you travel unseen and are only counted among the travellers.</p>
    ${c.me ? '' : `<p class="tiny muted">By joining you agree that Ember is sent which of these you did each day, to work out your kilometres: food logged, a habit ticked, a step or water target met, a session or 30 minutes of movement. Never what you ate, your weight or any other figure. Leave at any time and your days are removed.</p>`}
    </div><div class="sheet-f"><button class="btn ember" data-act="ecJoinGo" data-id="${esc(c.id)}" id="ecJoinGo">${c.me ? 'Save' : 'Join'}</button></div>`,
  );
};
A.ecTog = (_, el) => el.setAttribute('aria-pressed', String(el.getAttribute('aria-pressed') !== 'true'));
A.ecJoinGo = async ({ id }, el) => {
  const c = ecFind(id);
  if (!c) return;
  const on = s => !!$(s) && $(s).getAttribute('aria-pressed') === 'true',
    name = openName($('#ecN').value),
    seen = on('#ecSeen'),
    was = !!c.me;
  if (name === null) return toast('Choose a shorter, plainer name: no links, emails or phone numbers');
  if (seen && name.length < 2) return toast('To be seen, choose the name others will see');
  el.disabled = true;
  try {
    await (await ecApi()).join(id, name, seen, on('#ecCo'));
    closeSheet();
    await ecLoad(true);
    ecRedraw();
    toast(
      was
        ? 'Saved'
        : challengeState(c, today()) === 'soon'
          ? 'You are in. It starts ' + inDate(c.start) + '.'
          : 'You are in. Off you go.',
      'good',
    );
  } catch (e) {
    el.disabled = false;
    toast(
      e && e.code === 'name'
        ? 'That name cannot be used. Try another.'
        : e && e.code === 'closed'
          ? 'This challenge is no longer open to join.'
          : 'That did not go through. Check your connection and try again.',
    );
  }
};
A.ecLeave = ({ id }) =>
  openSheet(
    `${sh('Leave the challenge?')}<div class="sheet-b"><p class="small">Your days in it and the name you chose are removed, and your stamps go with them. Your diary is not touched, and you can join again while it is open.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Stay</button><button class="btn bad" data-act="ecLeaveGo" data-id="${esc(id)}">Leave</button></div>`,
  );
A.ecLeaveGo = async ({ id }, el) => {
  el.disabled = true;
  try {
    await (await ecApi()).leave(id);
    delete EC.view[id];
    LS.del && LS.del('ember:jrStamp:ec:' + id);
    closeAll();
    await ecLoad(true);
    render();
    toast('You have left the challenge');
  } catch (e) {
    el.disabled = false;
    toast('That did not go through. Try again.');
  }
};
/* a name on the stretch: the one thing to do with it is report it */
A.ecName = ({ id, n }) =>
  openSheet(
    `${sh('Report this name?')}<div class="sheet-b"><p class="small"><b>${esc(n)}</b></p><p class="small muted">If a name is offensive or is not right for Ember, report it. You stop seeing it at once, Ember looks at it, and whoever chose it is not told who reported it.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn bad" data-act="ecReport" data-id="${esc(id)}" data-n="${esc(n)}">Report</button></div>`,
  );
A.ecReport = async ({ id, n }, el) => {
  el.disabled = true;
  try {
    await (await ecApi()).report(id, n);
    closeSheet();
    await ecLoad(true);
    ecRedraw();
    toast('Reported. Thank you.');
  } catch (e) {
    el.disabled = false;
    toast('That did not go through. Try again.');
  }
};
/* a picture of their own journey: their distance and how they travelled, nothing about anyone else */
A.ecShare = ({ id }) => {
  const c = ecFind(id);
  if (!c || !c.me) return;
  const km = ecKm(c),
    days = ecMyDays(c),
    there = km >= c.finish,
    run = journeyOf(
      days.map(x => ({ d: x.d, kept: x.kept })),
      c.counts,
      today(),
    ),
    ways = {};
  for (const x of days) for (const w of WAYS) if (x.kept & w.bit) ways[w.key] = (ways[w.key] || 0) + 1;
  shareCard(
    {
      big: fmt(km) + ' km',
      label: there ? 'to the finish' : 'travelled',
      lines: [
        routeOf(c.route).name + (there ? ', all the way to ' + landmarks(c).pop().name + '.' : ''),
        stampsOf(c, c.finish, km, [], true).filter(s => s.got).length +
          ' of ' +
          routeOf(c.route).marks.length +
          ' stamps',
        WAYS.filter(w => ways[w.key])
          .map(w => w.label + ' ' + ways[w.key] + (ways[w.key] === 1 ? ' day' : ' days'))
          .join(' · '),
        run.streak > 1 && !there ? run.streak + ' days in a row' : '',
      ].filter(Boolean),
      foot: c.name,
    },
    there ? 'ember-challenge-finish' : 'ember-challenge',
  );
};

/* ---------- what a coach is told, and where a coach sees it ---------- */
/* the part of the copy a client's app sends: only the challenges they switched "let my coach see" on for */
const ecFirst = n => String(n || 'Client').split(' ')[0];
const ecCoachCopy = () => (ecOn() ? coachCopy(EC.list || []) : []);
/* a sample client's challenge, invented on the device and marked Sample where it is drawn */
function ecSampleFor(c) {
  const n = [...String(c.name || '')].reduce((s, ch) => s + ch.charCodeAt(0), 0);
  if (n % 3) return [];
  const ch = (EC.list || [])[0] || {
      id: 'sample',
      name: 'The Wild Atlantic Way in January',
      route: 'waw',
      start: '2027-01-04',
      days: 28,
      finish: 1800,
    },
    soon = today() < ch.start,
    km = soon ? 0 : Math.min(ch.finish, 120 + (n % 9) * 95);
  return [
    {
      id: ch.id,
      n: ch.name,
      r: ch.route,
      km,
      of: ch.finish,
      st: landmarks({ ...ch, route: ch.route }, ch.finish).filter(m => m.km <= km).length,
      sn: routeOf(ch.route).marks.length,
      s: ch.start,
      d: ch.days,
      fin: '',
    },
  ];
}
/** The Ember challenges a client said their coach may see. Everything a coach's screen reads goes through here. */
function echOf(c) {
  if (!c || !guided()) return [];
  if (c.kind === 'live') return c.paused ? [] : cleanCoachCopy(c.ech);
  return c.kind === 'sample' ? ecSampleFor(c) : [];
}
const echLine = x =>
  x.fin || x.km >= x.of
    ? 'Finished · ' + fmt(x.km) + ' km'
    : today() < x.s
      ? 'Joined · starts ' + midDate(x.s)
      : fmt(x.km) + ' of ' + fmt(x.of) + ' km · ' + x.st + ' of ' + x.sn + ' stamps';
/* a client's plan card: a row for each challenge, drawn only when there is one */
function echPlanRows(c, row) {
  return echOf(c).map(x =>
    row(
      'Ember challenge',
      `<b>${esc(x.n)}</b> · ${esc(echLine(x))}${c.kind === 'sample' ? ' <span class="pill gold">Sample</span>' : ''}`,
      `data-act="echSee" data-c="${esc(c.id)}" data-id="${esc(x.id)}"`,
    ),
  );
}
A.echSee = ({ c, id }) => {
  const cl = clientList().find(x => x.id === c),
    x = cl && echOf(cl).find(e => e.id === id);
  if (!x) return;
  const ch = cleanChallenge({
    id: 'x',
    name: x.n,
    route: x.r,
    start: x.s,
    days: x.d,
    finish: x.of,
    counts: 15,
    mode: 'own',
  });
  openSheet(
    `${sh(ecFirst(cl.name) + ' in an Ember challenge')}<div class="sheet-b stack gc-page">${cl.kind === 'sample' ? `<div class="banner">${ic('flag')}<span>Sample: invented on this device to show what you would see.</span></div>` : ''}
    <section class="card stack gr-j"><div class="between"><h2>${esc(x.n)}</h2><span class="muted small">${esc(today() < x.s ? 'starts ' + midDate(x.s) : x.fin ? 'finished' : grDayWord(ch, today()))}</span></div>
    <div class="row" style="align-items:baseline;gap:8px"><span class="num" style="font-size:34px;line-height:1">${fmt(x.km)}</span><span class="muted">km of ${fmt(x.of)}</span></div>${bar(Math.min(x.km, x.of), x.of, x.km >= x.of ? 'good' : 'ember')}
    ${grMap(ch, x.of, [{ name: ecFirst(cl.name), km: x.km, way: 0, me: true }])}<p class="small">${x.st} of ${x.sn} stamps.</p></section>
    <p class="tiny muted">An Ember challenge is one Ember runs for everyone. ${esc(ecFirst(cl.name))} chose to let you see this: how far they are and their stamps, counted from food logged, habits, targets and movement. You do not see the name they travel under, and you set nothing here.</p></div>`,
    true,
  );
};
/* on the coach's Journeys page: Ember's own challenges, and which clients said they are in */
function echCoachCard() {
  if (!ecOn() && !clientList().some(c => c.kind === 'sample')) return '';
  ecKick();
  const open = (EC.list || []).filter(c => c.state === 'open' && challengeEnd(c) >= today());
  const inIt = {};
  for (const cl of clientList()) for (const x of echOf(cl)) (inIt[x.id] = inIt[x.id] || []).push(cl);
  if (!open.length && !Object.keys(inIt).length) return '';
  const rows = open.length
    ? open
    : Object.keys(inIt).map(id => {
        const x = echOf(inIt[id][0]).find(e => e.id === id);
        return {
          id,
          name: x.n,
          start: x.s,
          days: x.d,
          n: 0,
          finish: x.of,
          route: x.r,
          me: null,
          state: 'open',
          counts: 15,
          mode: 'own',
        };
      });
  return `<section class="card stack ec-co" id="echCard"><div class="between"><h2>Ember challenges</h2><span class="small muted">Run by Ember, open to everyone</span></div>${rows
    .map(c => {
      const cls = inIt[c.id] || [];
      return `<div class="ec-co-r"><div class="grow" style="min-width:0"><b>${esc(c.name)}</b><small class="muted" style="display:block">${esc(ecSpan(c))}${c.n >= OPEN_MIN ? ' · ' + fmt(c.n) + ' joined' : ''}</small><small style="display:block">${
        cls.length
          ? 'Your clients in it: ' +
            cls
              .map(
                cl =>
                  `<button class="link" data-act="echSee" data-c="${esc(cl.id)}" data-id="${esc(c.id)}">${esc(ecFirst(cl.name))}</button>${cl.kind === 'sample' ? ' <span class="pill gold">Sample</span>' : ''}`,
              )
              .join(', ')
          : '<span class="muted">None of your clients has said they are in.</span>'
      }</small></div><button class="btn sm ghost" data-act="echTell" data-id="${esc(c.id)}">Copy an invitation</button></div>`;
    })
    .join(
      '',
    )}<p class="tiny muted">You see a client here only if they chose to tell you. Clients find a challenge in Hub and join under a name of their own; you set nothing and are sent nothing else.</p></section>`;
}
A.echTell = async ({ id }) => {
  const c = ecFind(id);
  if (!c) return;
  const text = `Ember is running "${c.name}": ${c.days} days from ${niceDate(c.start)}, travelled by logging your food, keeping your habits, hitting your targets and moving. Anyone can join. You will find it in Hub. If you would like me to see how you get on, switch that on when you join.`;
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied. Paste it into a message or a broadcast.', 'good');
  } catch (e) {
    openSheet(
      `${sh('An invitation')}<div class="sheet-b"><textarea class="inp" rows="6" readonly>${esc(text)}</textarea></div>`,
    );
  }
};

/* ---------- Ember's own side: only an admin is shown this, and the database refuses anyone else ---------- */
const ecAdminRow = () =>
  ecOn() && EC.admin
    ? stLink('ecAdmin', 'Ember challenges', 'Set up and run the challenges everyone can join', 'Admin')
    : (ecKick(), '');
async function ecAdmLoad() {
  try {
    EC.adm = ((await (await ecApi()).adminList()) || [])
      .map(r => ({ ...cleanOpen({ ...r, me: null }), raw: r }))
      .filter(x => x.id);
  } catch (e) {
    EC.adm = EC.adm || [];
    toast('The challenges could not be read.');
  }
  if ($('#ecAdmB')) $('#ecAdmB').innerHTML = ecAdmHtml();
}
A.ecAdmin = () => {
  if (!EC.admin) return;
  openSheet(`${sh('Ember challenges')}<div class="sheet-b stack gc-page" id="ecAdmB">${ecAdmHtml()}</div>`, true);
  ecAdmLoad();
};
function ecAdmHtml() {
  if (!EC.adm) return '<p class="empty">Loading the challenges.</p>';
  const card = c => {
    const r = c.raw || {},
      st = challengeState(c, today()),
      rep = Array.isArray(r.reported) ? r.reported : [];
    return `<section class="card stack ec-adm" data-id="${esc(c.id)}"><div class="row" style="gap:6px;flex-wrap:wrap"><b class="grow ell">${esc(c.name)}</b>${c.state === 'draft' ? '<span class="pill gold">Draft</span>' : c.state === 'closed' ? '<span class="pill">Closed</span>' : st === 'on' ? '<span class="pill good">Under way</span>' : st === 'soon' ? '<span class="pill ember">Open to join</span>' : '<span class="pill">Finished</span>'}</div>
      <p class="small muted">${esc(routeOf(c.route).name)} · ${esc(ecSpan(c))} · ${fmt(c.finish)} km</p>
      <div class="ec-facts"><span><b>${fmt(c.n)}</b><small>joined</small></span><span><b>${fmt(Number(r.week) || 0)}</b><small>out this week</small></span><span><b>${fmt(Number(r.fin) || 0)}</b><small>finished</small></span><span><b>${fmt(Number(r.total) || 0)}</b><small>km together</small></span><span><b>${fmt(Number(r.named) || 0)}</b><small>chose to be seen</small></span></div>
      ${rep.length ? `<div class="f">Reported names<div class="stack">${rep.map(x => `<div class="crow" style="cursor:default"><span class="grow"><b>${esc(String(x.name || ''))}</b><small class="muted" style="display:block">${Number(x.n) || 0} ${Number(x.n) === 1 ? 'report' : 'reports'}${x.hidden ? ' · hidden' : ''}</small></span><button class="btn sm ghost" data-act="ecAdmName" data-id="${esc(c.id)}" data-n="${esc(String(x.name || ''))}" data-keep="1">Keep</button><button class="btn sm bad" data-act="ecAdmName" data-id="${esc(c.id)}" data-n="${esc(String(x.name || ''))}">Take off</button></div>`).join('')}</div></div>` : ''}
      <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-act="ecAdmEdit" data-id="${esc(c.id)}">${ic('edit')} Change</button>${c.state === 'draft' ? `<button class="btn sm ember" data-act="ecAdmState" data-id="${esc(c.id)}" data-s="open">Open it to everyone</button>` : c.state === 'open' ? `<button class="btn sm ghost" data-act="ecAdmState" data-id="${esc(c.id)}" data-s="closed">Close</button>` : `<button class="btn sm ghost" data-act="ecAdmState" data-id="${esc(c.id)}" data-s="open">Open again</button>`}${c.n ? '' : `<button class="btn sm ghost" data-act="ecAdmDel" data-id="${esc(c.id)}">${ic('trash')} Delete</button>`}</div></section>`;
  };
  return `<p class="small muted">Challenges Ember runs for everyone. A draft is seen by nobody; an open one is in every person's Hub until a month after its last day. Once someone has joined, only the name, the line about it and whether it is open can change.</p>
  <button class="btn ember" data-act="ecAdmEdit" id="ecAdmNew" style="align-self:flex-start">${ic('plus')} New challenge</button>
  ${EC.adm.length ? EC.adm.map(card).join('') : '<p class="empty">No challenges yet.</p>'}`;
}
A.ecAdmEdit = ({ id } = {}) => {
  const c = id && (EC.adm || []).find(x => x.id === id);
  EC.ed = c
    ? {
        id: c.id,
        name: c.name,
        about: c.about,
        route: c.route,
        start: c.start,
        days: c.days,
        counts: c.counts,
        finish: c.finish,
        state: c.state,
        lock: c.n > 0,
        auto: false,
      }
    : {
        id: '',
        name: '',
        about: '',
        route: 'waw',
        start: grNextMonday(),
        days: 28,
        counts: 15,
        finish: suggestFinish(28, 15),
        state: 'draft',
        lock: false,
        auto: true,
      };
  openSheet(
    `${sh(c ? 'Change the challenge' : 'New challenge')}<div class="sheet-b stack" id="ecEdB">${ecEdHtml()}</div><div class="sheet-f"><button class="btn ember" data-act="ecAdmSave" id="ecAdmSave">Save</button></div>`,
    true,
  );
};
function ecEdHtml() {
  const e = EC.ed,
    dis = e.lock ? 'disabled' : '';
  return `<label class="f">Name<input class="inp" id="ecEdN" maxlength="60" value="${esc(e.name)}" placeholder="${esc(routeOf(e.route).name)} in ${esc(pdate(e.start).toLocaleDateString('en-IE', { month: 'long' }))}"></label>
  <label class="f">A line about it<textarea class="inp" id="ecEdA" maxlength="280" rows="3">${esc(e.about)}</textarea></label>
  ${e.lock ? `<div class="banner">${ic('lock')}<span>People have joined, so the route, the dates, what counts and the finish stay as they joined them.</span></div>` : ''}
  <label class="f">Route<select class="inp" id="ecEdR" ${dis}>${routeOptions(e.route)}</select></label>
  <div class="row" style="gap:10px;flex-wrap:wrap"><label class="f grow">First day<input class="inp" type="date" id="ecEdS" value="${esc(e.start)}" ${dis}></label><label class="f" style="width:110px">Days<input class="inp" type="number" inputmode="numeric" id="ecEdD" min="7" max="90" value="${e.days}" ${dis}></label></div>
  <div class="f">What counts, once a day each<div class="stack">${HABITS.map(h => `<button class="chk" data-act="ecEdCount" data-b="${h.bit}" aria-pressed="${!!(e.counts & h.bit)}" ${dis}><span class="tb"></span><span>${wayIcon(h.way)} ${esc(ownLabel(h))}<small class="muted" style="display:block;font-weight:400">${esc(h.wayLabel)}, ${h.km} km</small></span></button>`).join('')}</div></div>
  <label class="f">The finish, in km<input class="inp" type="number" inputmode="numeric" id="ecEdF" min="10" value="${e.finish}" ${dis}><small class="muted">Suggested: ${fmt(suggestFinish(e.days, e.counts))} km, two thirds of doing everything every day, so days can be missed. The most this length could reach is ${fmt(e.days * dayMax(e.counts))} km.</small></label>
  ${e.lock ? '' : `<button class="link" data-act="ecEdSuggest" style="align-self:flex-start">Use the suggested finish for these days</button>`}
  <div class="f">Who can see it${segHtml(
    'ecEdState',
    [
      ['draft', 'Draft'],
      ['open', 'Open'],
      ['closed', 'Closed'],
    ],
    e.state,
  )}<small class="muted">A draft is seen by nobody. Open puts it in everyone's Hub.</small></div>`;
}
const ecEdRead = () => {
  const e = EC.ed;
  if (!e) return;
  e.name = $('#ecEdN').value;
  e.about = $('#ecEdA').value;
  if (e.lock) return;
  const days = Math.max(7, Math.min(90, Math.round(Number($('#ecEdD').value) || 28))),
    typed = Math.round(Number($('#ecEdF').value) || 0);
  if (typed !== e.finish) e.auto = false;
  e.route = $('#ecEdR').value;
  e.start = $('#ecEdS').value || e.start;
  if (e.auto && days !== e.days) e.finish = suggestFinish(days, e.counts);
  else e.finish = typed || e.finish;
  e.days = days;
};
A.ecEdSuggest = () => {
  ecEdRead();
  if (EC.ed.lock) return;
  EC.ed.finish = suggestFinish(EC.ed.days, EC.ed.counts);
  EC.ed.auto = true;
  $('#ecEdB').innerHTML = ecEdHtml();
};
A.ecEdCount = ({ b }) => {
  ecEdRead();
  const e = EC.ed,
    next = e.counts ^ Number(b);
  if (e.lock) return;
  if (!(next & 15)) return toast('Keep at least one thing that counts');
  e.counts = next;
  if (e.auto) e.finish = suggestFinish(e.days, e.counts);
  $('#ecEdB').innerHTML = ecEdHtml();
};
SEG.ecEdState = v => {
  if (EC.ed) EC.ed.state = v;
};
A.ecAdmSave = async (_, el) => {
  ecEdRead();
  const e = EC.ed,
    d = adminDraft({ ...e, name: e.name.trim() || '' });
  if (!d) return toast(e.name.trim() ? 'Choose a first day' : 'Give the challenge a name');
  el.disabled = true;
  try {
    await (await ecApi()).adminSave(d);
    closeSheet();
    await ecAdmLoad();
    ecLoad(true);
    toast(d.state === 'open' ? 'Saved. It is open to everyone.' : 'Saved', 'good');
  } catch (err) {
    el.disabled = false;
    toast(
      err && err.code === 'not_admin'
        ? 'Only an Ember admin can do that.'
        : 'That did not save. Check the dates and the finish.',
    );
  }
};
A.ecAdmState = async ({ id, s }, el) => {
  const c = (EC.adm || []).find(x => x.id === id);
  if (!c) return;
  el.disabled = true;
  try {
    await (await ecApi()).adminSave(adminDraft({ ...c, state: s }));
    await ecAdmLoad();
    ecLoad(true);
    toast(s === 'open' ? 'Open to everyone' : 'Closed: nobody new can join, and days stop counting', 'good');
  } catch (e) {
    el.disabled = false;
    toast('That did not save.');
  }
};
A.ecAdmDel = async ({ id }, el) => {
  el.disabled = true;
  try {
    await (await ecApi()).adminDel(id);
    await ecAdmLoad();
    ecLoad(true);
    toast('Deleted');
  } catch (e) {
    el.disabled = false;
    toast(e && e.code === 'has_members' ? 'People have joined it. Close it instead.' : 'That did not go through.');
  }
};
A.ecAdmName = async ({ id, n, keep }, el) => {
  el.disabled = true;
  try {
    await (await ecApi()).adminName(id, n, !!keep);
    await ecAdmLoad();
    toast(keep ? 'Kept, and shown again' : 'Taken off. They travel on unseen until they choose another.');
  } catch (e) {
    el.disabled = false;
    toast('That did not go through.');
  }
};
