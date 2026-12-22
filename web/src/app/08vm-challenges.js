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
const EC = { list: null, at: 0, busy: false, view: {}, admin: undefined, adm: null, ed: null, pubT: 0, wait: 0 };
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
  const before = JSON.stringify([EC.list, EC.view, EC.admin, EC.wait]);
  try {
    const api = await ecApi();
    if (EC.admin === undefined) EC.admin = !!(await api.isAdmin().catch(() => false));
    if (EC.admin && api.adminWaiting) EC.wait = Number(await api.adminWaiting().catch(() => 0)) || 0;
    EC.list = ((await api.list()) || []).map(cleanOpen).filter(Boolean);
    for (const c of EC.list.filter(x => x.me)) {
      if (c.state === 'open' && challengeState(c, today()) === 'on') await api.publish(c.id, ecDays(c)).catch(() => {});
      const v = await api.view(c.id).catch(() => null);
      if (v && v.me) {
        EC.view[c.id] = v;
        c.me.km = Math.max(0, Math.round(Number(v.me.km) || 0));
        c.me.fin = v.me.fin ? String(v.me.fin) : '';
        c.me.notify = !!v.me.notify;
      }
    }
    EC.at = Date.now();
  } catch (e) {
    if (EC.list === null) EC.list = [];
    EC.at = Date.now() - 45000; // asked again in a quarter of a minute
  }
  EC.busy = false;
  if (JSON.stringify([EC.list, EC.view, EC.admin, EC.wait]) !== before) {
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
      const f = $('#ecFoot');
      if (f) {
        f.innerHTML = ecFootHtml(c);
        f.hidden = !f.innerHTML;
      }
    }
  } else if ($('#ecAdmB')) $('#ecAdmB').innerHTML = ecAdmHtml();
  else if (!sheets.length) drawSoon();
}
/* a change in the diary reaches the challenge a few seconds later, as it reaches a coach's journey */
function ecPublishSoon(wait = 8000) {
  if (!ecOn() || !ecLive().length) return;
  clearTimeout(EC.pubT);
  EC.pubT = setTimeout(() => ecLoad(true), wait);
}

/* ---------- Hub, To do today, Overview ---------- */
function ecTiles() {
  if (!ecOn()) return [];
  ecKick();
  const card = (c, kind, attr, line, body) =>
    `<button class="hub-t ec-tile" data-act="ecOpen" data-id="${esc(c.id)}" data-ec="${kind}" ${attr}><span class="ec-tile-m">${routeThumb(c.route)}</span><span class="ec-kick">${ic('flag')}Ember challenge</span><b>${esc(c.name)}</b><small>${line}</small>${body}</button>`;
  const out = ecShown().map(c => {
    const st = challengeState(c, today()),
      km = ecKm(c),
      nx = nextMark(c, km, c.finish);
    return card(
      c,
      'in',
      '',
      st === 'soon'
        ? 'You are in · ' + esc(ecChip(c).toLowerCase())
        : km >= c.finish
          ? 'Finished · ' + fmt(km) + ' km'
          : st === 'over' || !nx
            ? fmt(km) + ' km travelled'
            : '<b>' + fmt(nx.km - km) + ' km</b> to ' + esc(nx.name) + ' · ' + esc(grDayWord(c, today()).toLowerCase()),
      st === 'soon' ? '' : ecTrack(c, km),
    );
  });
  for (const c of (EC.list || []).filter(ecCanJoin))
    out.push(
      card(
        c,
        'join',
        'data-tour="hub.challenge"',
        esc(ecChip(c)) + ' · ' + c.days + ' days' + (c.n >= OPEN_MIN ? ' · ' + fmt(c.n) + ' in' : ''),
        '<span class="ec-tile-go">See the route' + ic('chev-r') + '</span>',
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
  const foot = ecFootHtml(c);
  openSheet(
    `${sh('Ember challenge')}<div class="sheet-b ec-page" id="ecBody" data-id="${esc(c.id)}">${ecPageHtml(c)}</div><div class="sheet-f ec-foot" id="ecFoot" ${foot ? '' : 'hidden'}>${foot}</div>`,
    true,
  );
  sheets[sheets.length - 1].classList.add('ec-dlg'); // on a computer: two columns in a wide dialog
  ecLoad(true);
};
/* from a notification: the challenge's page, once the list has been read */
async function ecGo(id) {
  if (!ecOn()) return;
  if (!ecFind(id)) await ecLoad(true);
  if (ecFind(id)) {
    closeAll();
    A.ecOpen({ id });
  }
}
const ecPageHtml = c => (c.me ? ecInHtml(c) : ecIntroHtml(c));
/* the one button of someone not yet in: kept in the sheet's foot so it never scrolls away */
function ecFootHtml(c) {
  if (c.me || !ecCanJoin(c) || ecLive().length >= OPEN_MAX) return '';
  return `<button class="btn ember" data-act="ecJoin" data-id="${esc(c.id)}" id="ecJoinB">${challengeState(c, today()) === 'on' ? 'Join in' : 'Join the challenge'}</button><span class="tiny muted ec-foot-n">Free. Leave at any time.</span>`;
}
const ecRules = `<p class="tiny muted">Behaviours only: weight lost or calories under a target never count. Strava never counts, and a workout or steps only WHOOP recorded do not count here. Nobody is ranked.</p>`;
const ecDaysTo = k => Math.round((pdate(k).getTime() - pdate(today()).getTime()) / 864e5);
/* the chip in the hero: where the challenge stands today */
function ecChip(c) {
  const st = challengeState(c, today());
  if (st === 'soon') {
    const n = ecDaysTo(c.start);
    return n === 1 ? 'Starts tomorrow' : 'Starts in ' + n + ' days';
  }
  if (st === 'over') return 'Finished ' + inDate(challengeEnd(c));
  const left = ecDaysTo(challengeEnd(c));
  return grDayWord(c, today()) + (left <= 3 ? (left ? ' · ' + left + ' to go' : ' · last day') : '');
}
/* the route as a track: one piece a stretch, as long as the stretch, filled as far as the person has come */
function ecTrack(c, km) {
  const m = landmarks(c);
  return `<div class="ec-track" aria-hidden="true">${m
    .slice(1)
    .map((b, i) => {
      const a = m[i],
        len = Math.max(1, b.km - a.km),
        f = Math.max(0, Math.min(1, (km - a.km) / len));
      return `<span style="flex:${len}" class="${f >= 1 ? 'full' : f > 0 ? 'part' : ''}"><i style="width:${Math.round(f * 100)}%"></i></span>`;
    })
    .join('')}</div>`;
}
/* the head of the page, in the app's dark green: the name, the map, and how far */
function ecHero(c, o = {}) {
  const st = challengeState(c, today()),
    r = routeOf(c.route),
    m = landmarks(c),
    km = o.km || 0,
    there = km >= c.finish,
    nx = nextMark(c, km, c.finish),
    people = o.me
      ? [
          { name: c.me.name || 'You', km, way: o.kept || 0, me: true },
          ...(o.near || []).slice(0, 8).map(p => ({
            name: String(p.name || ''),
            km: Number(p.km) || 0,
            way: Number(p.way) || 0,
          })),
        ]
      : [];
  const dist = o.me
    ? `<div class="ec-dist"><span class="ec-km num">${fmt(km)}</span><span class="ec-of">km of ${fmt(c.finish)}</span>${km > 0 ? `<span class="ec-pct">${Math.min(100, Math.floor((km / c.finish) * 100))}%</span>` : ''}</div>
      ${ecTrack(c, km)}<div class="ec-ends"><span>${esc(m[0].name)}</span><span>${esc(m[m.length - 1].name)}</span></div>
      <p class="ec-next ${!there && st === 'on' && nx ? 'go' : ''}">${
        there
          ? `You reached <b>${esc(m[m.length - 1].name)}</b>.`
          : st === 'over'
            ? `It ended ${fmt(c.finish - km)} km short of ${esc(m[m.length - 1].name)}. Every stamp you collected is kept.`
            : st === 'soon'
              ? `You are in. It sets off from <b>${esc(m[0].name)}</b> on ${esc(niceDate(c.start))}.`
              : nx
                ? `Next stop <b>${esc(nx.name)}</b><span>${fmt(nx.km - km)} km on</span>`
                : ''
      }</p>`
    : `${c.about ? `<p class="ec-about">${esc(c.about)}</p>` : ''}
      <div class="ec-hfacts"><span><b>${fmt(c.finish)}</b><small>km</small></span><span><b>${r.marks.length}</b><small>stamps</small></span><span><b>${c.days}</b><small>days</small></span>${c.n >= OPEN_MIN ? `<span><b>${fmt(c.n)}</b><small>joined</small></span>` : ''}</div>`;
  return `<section class="ec-hero ${o.me ? 'in' : ''}" id="ecHero"><div class="ec-hero-t"><span class="ec-kick">${ic('flag')}Ember challenge</span><span class="ec-chip">${esc(c.state === 'closed' && st !== 'over' ? 'Closed' : ecChip(c))}</span></div>
    <h2 class="ec-name">${esc(c.name)}</h2><p class="ec-span">${esc(ecSpan(c))}</p>
    <div class="ec-map">${grMap(c, c.finish, people, { label: 'The route, ' + r.name })}</div>${dist}</section>`;
}
/* the four things that count, as tiles: before the start what each is worth, under way which are done today */
function ecWaysHtml(c, kept) {
  const live = kept != null,
    hs = HABITS.filter(h => c.counts & h.bit),
    all = live && hs.every(h => kept & h.bit);
  return `<div class="ec-ways">${hs
    .map(h => {
      const on = live && !!(kept & h.bit);
      return `<div class="ec-way ${on ? 'on' : ''}"><span class="ec-way-i">${wayIcon(h.way)}</span><b>${esc(ownLabel(h))}</b><small>${esc(h.wayLabel)} · ${h.km} km</small>${live ? `<span class="ec-way-s">${on ? ic('check') + '<span class="sr">Done today</span>' : '<span class="sr">Not yet today</span>'}</span>` : ''}</div>`;
    })
    .join(
      '',
    )}</div><div class="ec-all ${all ? 'on' : ''}"><span class="ec-way-i">${wayIcon('balloon')}</span><span><b>${hs.length === 4 ? 'All four in a day' : 'All of them in a day'}</b><small>The hot air balloon: ${ALL_KM} km more${all ? ', and yours today' : ''}</small></span></div>`;
}
/* before joining: what it is, the route, what counts; the button is in the foot */
function ecIntroHtml(c) {
  const st = challengeState(c, today()),
    r = routeOf(c.route),
    full = ecLive().length >= OPEN_MAX,
    m = landmarks(c);
  return `<div class="ec-col">${ecHero(c)}
  ${
    ecCanJoin(c)
      ? full
        ? `<div class="banner">${ic('flag')}<span>You are in ${OPEN_MAX} Ember challenges, the most at once. Finish or leave one to join this.</span></div>`
        : ''
      : `<div class="banner">${ic('lock')}<span>This challenge is no longer open to join.</span></div>`
  }
  <section class="card stack" id="ecHow"><div class="between"><h2>How you travel</h2><span class="small muted">Once a day each</span></div>${ecWaysHtml(c, null)}
    <p class="small muted">The finish is about two thirds of what doing all of them every day would reach, so you can miss days and still get there${st === 'on' ? ', and you can still join now' : ''}.</p></section></div>
  <div class="ec-col"><section class="card stack ecs" id="ecStamps"><div><h2>${r.marks.length} stamps to collect</h2><p class="small muted" style="margin:2px 0 0">${esc(routeSpan(r))}. Every stop earns one, and the last is the finish.</p></div>
    <ol class="ec-stops">${m.map(s => `<li><span class="ec-stops-n">${s.i + 1}</span><b>${esc(s.name)}</b><small>${s.i ? fmt(s.km) + ' km' : 'Start'}</small></li>`).join('')}</ol></section>
  <section class="card stack" id="ecFair"><h2>How it is kept fair</h2>
    <ul class="ec-list"><li>${ic('check')}<span>Nobody is ranked. You travel to your own finish, and everyone can reach it.</span></li><li>${ic('check')}<span>You are counted among the travellers and seen by nobody, unless you choose a name and switch that on.</span></li><li>${ic('check')}<span>Ember is sent which of the four things you did each day. Never what you ate, your weight or any other figure.</span></li></ul>${ecRules}</section></div>`;
}
/* the stamps, each one a button: its own sheet says when it was reached and makes a picture of it to share */
function ecStampsHtml(c, km, days) {
  const state = challengeState(c, today()),
    st = stampsOf(c, c.finish, km, days, state !== 'soon'),
    got = st.filter(s => s.got).length,
    lk = 'ember:jrStamp:ec:' + c.id,
    seen = Number(LS.get(lk)) || 0,
    fresh = got > seen ? got : 0;
  if (got !== seen) {
    LS.set(lk, got);
    // a stamp reached since this device last looked: shown once, on the page it belongs to
    if (fresh && seen)
      setTimeout(() => {
        const b = $('#ecBody');
        if (b && b.dataset.id === c.id && sheets[sheets.length - 1] === b.closest('.scrim'))
          A.ecStamp({ id: c.id, i: String(got - 1), fresh: '1' });
      }, 450);
  }
  const nx = state === 'over' ? null : st.find(s => !s.got);
  return `<section class="card stack jst-card ecs" id="ecStamps"><div class="between"><h2>Stamps</h2><span class="small muted"><b>${got}</b> of ${st.length}</span></div><ol class="jst-g">${st
    .map(s => {
      const k = s.got ? 'got' : nx && s.i === nx.i ? 'next' : 'to';
      return `<li class="jst jst-${k} ${fresh && s.got && s.i === got - 1 ? 'jst-new' : ''}" style="--tilt:${((s.i * 37) % 9) - 4}deg"><button class="ecs-b" data-act="ecStamp" data-id="${esc(c.id)}" data-i="${s.i}">${ecStampSvg(s.i + 1)}<b>${esc(s.name)}</b><small>${k === 'got' ? (s.d ? esc(inDate(s.d)) : 'Reached') : k === 'next' ? fmt(s.km - km) + ' km on' : fmt(s.km) + ' km'}</small></button></li>`;
    })
    .join('')}</ol></section>`;
}
const ecStampSvg = n =>
  `<svg viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="25" class="out"/><circle cx="28" cy="28" r="20" class="in"/><text x="28" y="34" text-anchor="middle">${n}</text></svg>`;
/* one stamp: when it was reached (or how far off it is), how many have been there, and its picture */
A.ecStamp = ({ id, i, fresh }) => {
  const c = ecFind(id);
  if (!c || !c.me) return;
  const km = ecKm(c),
    st = stampsOf(c, c.finish, km, ecMyDays(c), challengeState(c, today()) !== 'soon'),
    s = st[Number(i)],
    v = EC.view[c.id] || {};
  if (!s) return;
  const by = reachedBy(c, v.legs),
    n = by && s.i ? by[s.i].n : 0,
    last = s.i === st.length - 1;
  openSheet(
    `${sh(fresh ? (last ? 'You made it' : 'Stamp collected') : 'Stamp ' + (s.i + 1) + ' of ' + st.length)}<div class="sheet-b ecs-sheet" id="ecStampS"><div class="ecs-big ${s.got ? 'got' : ''} ${fresh ? 'new' : ''}">${ecStampSvg(s.i + 1)}</div>
    <h2 class="ec-name">${esc(s.name)}</h2><p class="small muted">${fresh ? 'Stamp ' + (s.i + 1) + ' of ' + st.length + ' · ' : ''}${esc(routeOf(c.route).name)}</p>
    <p class="small">${
      s.got
        ? !s.i
          ? 'Where it sets off. Yours from the first day.'
          : (s.d ? 'Reached ' + esc(inDate(s.d)) : 'Reached') +
            ', ' +
            fmt(s.km) +
            ' km in.' +
            (last ? ' That is the whole route.' : '')
        : 'At ' + fmt(s.km) + ' km: ' + fmt(Math.max(0, s.km - km)) + ' km on from where you are.'
    }</p>
    ${n >= OPEN_MIN ? `<p class="small muted" id="ecStampN"><b>${fmt(n)}</b> ${last ? 'travellers have finished here' : 'travellers have been through here'}.</p>` : ''}</div>
    ${s.got ? `<div class="sheet-f"><button class="btn ember" data-act="ecStampShare" data-id="${esc(c.id)}" data-i="${s.i}" id="ecStampShare">${ic('send')} Share this stamp</button></div>` : ''}`,
  );
};
/* a picture of one stamp: the stop, its number, the day, the route. The person's own, with nobody else in it */
async function ecStampBlob(c, s, of) {
  try {
    if (document.fonts && document.fonts.load)
      await Promise.all([
        document.fonts.load('700 200px "Bricolage Grotesque"'),
        document.fonts.load('600 40px Figtree'),
      ]);
  } catch (e) {}
  const cv = document.createElement('canvas'),
    x = cv.getContext('2d'),
    { w, h } = CARD,
    m = 96,
    k = 96 / 24;
  cv.width = w;
  cv.height = h;
  x.fillStyle = CARD.green;
  x.fillRect(0, 0, w, h);
  // Ember's mark and name, top left, as every sharing card has them
  x.save();
  x.translate(m, m);
  x.scale(k, k);
  x.lineWidth = 3.4;
  x.lineCap = 'round';
  x.strokeStyle = CARD.paper;
  x.stroke(new Path2D('M12 4.2a7.8 7.8 0 1 0 7.8 7.8'));
  x.fillStyle = CARD.ember;
  x.beginPath();
  x.arc(18.1, 5.9, 2.5, 0, Math.PI * 2);
  x.fill();
  x.restore();
  x.fillStyle = CARD.paper;
  x.font = '700 60px "Bricolage Grotesque", system-ui, sans-serif';
  x.textBaseline = 'middle';
  x.fillText('Ember', m + 96 + 24, m + 50);
  // the stamp: two rings and its number, a little off straight, as a stamp lands
  x.save();
  x.translate(w / 2, 560);
  x.rotate((((s.i * 37) % 9) - 4) * (Math.PI / 180));
  x.strokeStyle = CARD.ember;
  x.lineWidth = 14;
  x.beginPath();
  x.arc(0, 0, 250, 0, Math.PI * 2);
  x.stroke();
  x.lineWidth = 5;
  x.beginPath();
  x.arc(0, 0, 204, 0, Math.PI * 2);
  x.stroke();
  x.fillStyle = CARD.ember;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = '800 230px "Bricolage Grotesque", system-ui, sans-serif';
  x.fillText(String(s.i + 1), 0, 14);
  x.restore();
  // the stop, sized to fit, then what it is
  x.textAlign = 'left';
  x.textBaseline = 'alphabetic';
  x.fillStyle = CARD.paper;
  let size = 112;
  do {
    x.font = `800 ${size}px "Bricolage Grotesque", system-ui, sans-serif`;
    size -= 6;
  } while (x.measureText(s.name).width > w - m * 2 && size > 52);
  x.fillText(s.name, m, 980);
  x.font = '700 52px "Bricolage Grotesque", system-ui, sans-serif';
  x.fillStyle = CARD.ember;
  x.fillText(s.i === of - 1 ? 'The finish' : 'Stamp ' + (s.i + 1) + ' of ' + of, m, 1060);
  x.font = '600 42px Figtree, system-ui, sans-serif';
  x.fillStyle = CARD.paper;
  x.fillText(routeOf(c.route).name + (s.d && s.i ? ' · ' + inDate(s.d) : ''), m, 1132);
  x.fillStyle = CARD.soft;
  x.font = '600 36px Figtree, system-ui, sans-serif';
  x.fillText(c.name, m, h - m);
  return new Promise(res => cv.toBlob(b => res(b), 'image/png'));
}
A.ecStampShare = ({ id, i }) => {
  const c = ecFind(id);
  if (!c || !c.me) return;
  const st = stampsOf(c, c.finish, ecKm(c), ecMyDays(c), challengeState(c, today()) !== 'soon'),
    s = st[Number(i)];
  if (!s || !s.got) return;
  shareCard({ blob: () => ecStampBlob(c, s, st.length) }, 'ember-stamp-' + (s.i + 1));
};
/* the person's own bests, counted here from their own days and compared with nobody */
function ecBestHtml(c, days, run) {
  const b = bestsOf(days, c.counts);
  if (!b.out) return '';
  return `<section class="card stack" id="ecBest"><div class="between"><h2>Your bests</h2><span class="small muted">Against nobody but you</span></div>
    <div class="ec-facts"><span><b>${b.run}</b><small>${b.run === 1 ? 'day' : 'days'} in a row, your longest</small></span><span><b>${b.full}</b><small>${b.full === 1 ? 'day' : 'days'} with everything done</small></span><span><b>${fmt(b.best)} km</b><small>your furthest day${b.bestOn ? ', ' + esc(inDate(b.bestOn)) : ''}</small></span><span><b>${b.out}</b><small>${b.out === 1 ? 'day' : 'days'} on the road</small></span></div>
    ${challengeState(c, today()) === 'on' ? `<p class="small ec-run">${ic('flame')}<span><b>${run.streak}</b> ${run.streak === 1 ? 'day' : 'days'} in a row now${run.rest ? ' · ' + run.rest + ' rest day' + (run.rest === 1 ? '' : 's') + ' banked' : ''}</span></p>` : ''}</section>`;
}
/* joined: the journey, today, the stamps, the person's own bests, everyone on the road, and how they are in it */
function ecInHtml(c) {
  const st = challengeState(c, today()),
    v = EC.view[c.id] || null,
    km = ecKm(c),
    there = km >= c.finish,
    days = ecMyDays(c),
    run = journeyOf(
      days.map(x => ({ d: x.d, kept: x.kept })),
      c.counts,
      today(),
    ),
    raw = ecKept(today()),
    kept = dayKept(raw, c.counts),
    near = ((v && v.near) || []).slice(0, NEAR_MAX),
    last = landmarks(c).pop().name,
    can = !!(pushHowHere().how || pushHere() || ecStand());
  const fin = there
    ? `<section class="card stack ec-fin" id="ecFin"><div class="ec-fin-h">${ic('flag')}<div><b>You reached ${esc(last)}</b><small>${esc(c.name)}${c.me.fin ? ' · finished ' + esc(inDate(c.me.fin)) : ''}</small></div></div><div class="ec-facts"><span><b>${fmt(km)} km</b><small>travelled</small></span><span><b>${days.filter(x => x.km > 0).length}</b><small>days on the road</small></span><span><b>${routeOf(c.route).marks.length}</b><small>stamps</small></span></div><button class="btn ember sm" data-act="ecShare" data-id="${esc(c.id)}" style="align-self:flex-start">${ic('send')} Share my finish</button></section>`
    : '';
  const todayCard =
    st === 'on' && !there
      ? `<section class="card stack" id="ecToday"><div class="between"><h2>Today</h2><span class="small ${kept ? '' : 'muted'}">${kept ? '<b>' + dayKm(raw, c.counts) + ' km</b> so far' : 'Nothing counted yet'}</span></div>${ecWaysHtml(c, kept)}
        <details class="gr-how"><summary class="small">How the days count</summary><p class="tiny muted">Each of these counts once a day. Seven days in a row banks a rest day, two at most; a missed day uses one and your run carries on. Only the last seven days can still be counted, so open Ember at least once a week.</p>${ecRules}</details></section>`
      : st === 'soon'
        ? `<section class="card stack" id="ecHow"><div class="between"><h2>How you travel</h2><span class="small muted">Once a day each</span></div>${ecWaysHtml(c, null)}${ecRules}</section>`
        : '';
  return `<div class="ec-col">${fin}${ecHero(c, { me: true, km, kept, near })}
    ${km > 0 && !there ? `<button class="btn sm ghost ec-share" data-act="ecShare" data-id="${esc(c.id)}">${ic('send')} Share where I am</button>` : ''}
    ${todayCard}${st === 'soon' ? '' : ecStampsHtml(c, km, days)}${ecBestHtml(c, days, run)}</div>
    <div class="ec-col">${ecCrowdHtml(c, v, km)}${ecWallHtml(c, v)}
    <section class="card stack" id="ecYou"><h2>You in this challenge</h2>
      <div class="ec-set"><span>Other travellers see</span><b>${c.me.seen && c.me.name ? esc(c.me.name) : 'Nothing: you travel unseen'}</b></div>
      ${c.me.hidden ? `<div class="banner">${ic('lock')}<span>Your name was reported and is hidden for now. Choose another, or wait while Ember looks at it.</span></div>` : ''}
      ${hasCoach() ? `<div class="ec-set"><span>${esc(fvCoachFirst())} is told how far you have got</span><b>${c.me.coach ? 'Yes' : 'No'}</b></div>` : ''}
      ${
        can && st !== 'over'
          ? `<button class="chk" data-act="ecNotify" data-id="${esc(c.id)}" id="ecNotify" aria-pressed="${!!c.me.notify}"><span class="tb"></span><span>${st === 'soon' ? 'Remind me the evening before, and tell me when I reach a stop' : 'Tell me when I reach a stop'}<small class="muted" style="display:block;font-weight:400">A notification from Ember. It names the challenge and never a figure.</small></span></button>`
          : ''
      }
      <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-act="ecJoin" data-id="${esc(c.id)}">${ic('edit')} Change</button><button class="btn sm ghost" data-act="ecLeave" data-id="${esc(c.id)}">Leave</button></div></section>
    <p class="tiny muted">Ember is sent which of the four things you did each day, to work out your kilometres. Never what you ate, your weight or any other figure, and nothing goes to Ember AI.</p></div>`;
}
/* everyone on the road, drawn as the road itself: each stop with how many have been through it, each stretch with
   how many are on it now, and on the person's own stretch the names of those who chose to be seen. Counts and
   names only: no distances, and no order but the route's own and the alphabet's. */
function ecCrowdHtml(c, v, km) {
  if (!v) return '';
  const n = Number(v.n) || 0,
    s = stretches(c, v.legs),
    by = reachedBy(c, v.legs),
    mine = stretchOf(c, km),
    near = (v.near || []).slice(0, NEAR_MAX),
    big = s ? Math.max(1, ...s.rows.map(r => r.n)) : 1;
  if (n < OPEN_MIN || !s || !by)
    return `<section class="card stack" id="ecCrowd"><h2>On the road</h2><p class="small muted">${n === 1 ? 'You are the first on the road.' : n + ' on the road so far.'} How many are on each stretch, and what everyone has travelled together, show once three people are in.</p></section>`;
  const names = near.length
    ? `<div class="ec-near" id="ecNear"><div class="jm-names">${near.map(p => `<button class="jm-n ec-nm" data-act="ecName" data-id="${esc(c.id)}" data-n="${esc(String(p.name || ''))}">${Number(p.way) ? wayIcon(wayOf(Number(p.way)).key) : ''}${esc(String(p.name || ''))}</button>`).join('')}</div><p class="tiny muted">On your stretch, people who chose to be seen, in the order of their names. Tap a name to report it.</p></div>`
    : `<p class="tiny muted ec-near">Nobody who chose to be seen is on your stretch just now.</p>`;
  const road = by
    .map((m, i) => {
      const lastStop = i === by.length - 1,
        got = km >= m.km,
        leg = s.rows[i],
        me = !lastStop && leg.i === mine;
      return `<li class="ec-stop ${got ? 'got' : ''} ${lastStop ? 'end' : ''} ${lastStop && mine === -1 ? 'me' : ''}"><span class="ec-node">${lastStop ? ic('flag') : ''}</span><b>${esc(m.name)}</b><small>${!i ? 'Start' : m.n ? fmt(m.n) + (lastStop ? ' finished' : ' have been here') : lastStop ? 'The finish' : 'Nobody yet'}</small>${lastStop && mine === -1 ? '<em>You are here</em>' : ''}</li>${
        !lastStop && (leg.n || me)
          ? `<li class="ec-leg ${me ? 'me' : ''}"><span class="ec-leg-b"><i style="width:${Math.max(4, Math.round((leg.n / big) * 100))}%"></i></span><span class="ec-leg-n"><b>${fmt(leg.n)}</b> on this stretch</span>${me ? `<em>You are here</em>${names}` : ''}</li>`
          : ''
      }`;
    })
    .join('');
  return `<section class="card stack" id="ecCrowd" data-tour="ec.crowd"><div class="between"><h2>On the road</h2><span class="small muted">${fmt(n)} travellers</span></div>
    <div class="ec-facts"><span><b>${fmt(Number(v.total) || 0)} km</b><small>travelled together</small></span><span><b>${fmt(Number(v.week) || 0)}</b><small>out this week</small></span><span><b>${fmt(Number(v.fin) || 0)}</b><small>at the finish</small></span></div>
    ${togetherWords(v.total, c.finish) ? `<p class="small">${esc(togetherWords(v.total, c.finish))}</p>` : ''}
    <ol class="ec-road" id="ecLegs">${road}</ol>${mine === -1 ? names : ''}</section>`;
}
/* the finishers wall: those who reached the finish and chose to be seen, in the order they joined */
function ecWallHtml(c, v) {
  const fin = v ? Number(v.fin) || 0 : 0,
    wall = cleanWall(v && v.wall);
  if (!fin || (Number(v.n) || 0) < OPEN_MIN) return '';
  const unseen = Math.max(0, fin - wall.length);
  return `<section class="card stack" id="ecWall"><div class="between"><h2>At the finish</h2><span class="small muted">${fmt(fin)} so far</span></div>
    ${wall.length ? `<ul class="ec-wall">${wall.map(p => `<li class="${p.me ? 'me' : ''}">${esc(p.name)}${p.me ? '<em>You</em>' : ''}</li>`).join('')}</ul>` : ''}
    <p class="tiny muted">${wall.length ? 'Those who chose to be seen, in the order they joined' + (unseen ? ', and ' + fmt(unseen) + ' more who travel unseen' : '') + '.' : fmt(unseen) + (unseen === 1 ? ' traveller has' : ' travellers have') + ' finished, unseen.'} Nobody is ranked: everyone here reached ${esc(landmarks(c).pop().name)}.</p></section>`;
}

/* ---------- joining, and changing how one is in it ---------- */
A.ecJoin = ({ id }) => {
  const c = ecFind(id);
  if (!c) return;
  const me = c.me || { name: '', seen: false, coach: false, notify: false },
    co = hasCoach() ? esc(fvCoachFirst()) : '',
    tell = !c.me && !!(pushHowHere().how || pushHere() || ecStand());
  openSheet(
    `${sh(c.me ? 'You in this challenge' : 'Join ' + c.name)}<div class="sheet-b stack" id="ecJoinS">
    <label class="f">The name other travellers see<input class="inp" id="ecN" maxlength="24" value="${esc(me.name)}" placeholder="Not your real name, if you would rather" autocomplete="off"></label>
    <button class="chk" data-act="ecTog" id="ecSeen" aria-pressed="${!!me.seen}"><span class="tb"></span><span>Show me to other travellers<small class="muted" style="display:block;font-weight:400">That name and your marker, to people on the same stretch of the route, and that name on the finishers wall if you finish. Never your real name, your food or your weight.</small></span></button>
    ${co ? `<button class="chk" data-act="ecTog" id="ecCo" aria-pressed="${!!me.coach}"><span class="tb"></span><span>Tell ${co} how far I have got<small class="muted" style="display:block;font-weight:400">They see the distance and stamps, nothing else.</small></span></button>` : ''}
    ${tell ? `<button class="chk" data-act="ecTog" id="ecTell" aria-pressed="false"><span class="tb"></span><span>${challengeState(c, today()) === 'soon' ? 'Remind me the evening before, and tell me when I reach a stop' : 'Tell me when I reach a stop'}<small class="muted" style="display:block;font-weight:400">A notification from Ember. It names the challenge and never a figure.</small></span></button>` : ''}
    <p class="small muted">Each is off until you switch it on, and you can change them at any time. With them off you travel unseen and are only counted among the travellers.</p>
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
    tell = on('#ecTell'),
    was = !!c.me;
  if (name === null) return toast('Choose a shorter, plainer name: no links, emails or phone numbers');
  if (seen && name.length < 2) return toast('To be seen, choose the name others will see');
  el.disabled = true;
  try {
    await (await ecApi()).join(id, name, seen, on('#ecCo'));
    closeSheet();
    await ecLoad(true);
    ecRedraw();
    if (tell && (await ecTellOn(id))) (await ecLoad(true), ecRedraw());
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
/* The two notifications (the evening before, a stop reached) are the person's own switch, off until they turn
   it on. Turning it on also turns notifications on for this device where they are not yet, since without a
   device nothing could arrive. Returns true when the switch was saved. */
async function ecTellOn(id) {
  if (!ecStand() && !pushHere()) {
    if (!pushHowHere().how) return (toast('Notifications cannot be switched on here. ' + pushHowHere().why), false);
    if (!(await pushOnHere())) return false;
  }
  // the kind itself, where the person had turned it off in Settings: asking here turns it back on
  if (!ecStand() && (pushPrefs().kinds || {}).challenge === 'off')
    await pushPrefsSave({ kinds: { ...pushPrefs().kinds, challenge: 'push' } }, '');
  try {
    await (await ecApi()).notify(id, true);
    return true;
  } catch (e) {
    toast('The reminder could not be switched on. Try again from the challenge.');
    return false;
  }
}
A.ecNotify = async ({ id }, el) => {
  const c = ecFind(id);
  if (!c || !c.me || el.disabled) return;
  el.disabled = true;
  if (c.me.notify) {
    try {
      await (await ecApi()).notify(id, false);
      c.me.notify = false;
      toast('Off. Nothing more is sent about this challenge.');
    } catch (e) {
      toast('That did not go through. Try again.');
    }
  } else if (await ecTellOn(id)) {
    c.me.notify = true;
    toast('On. Ember will tell you, and never with a figure.', 'good');
  }
  ecRedraw();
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
/* the admin's row in the bell: how many reported names wait, never the names themselves. Its key carries the
   count, so it comes up again when another name is reported, and goes when the admin has dealt with them */
function ecBellRows() {
  if (!ecOn()) return [];
  ecKick();
  if (!EC.admin || !EC.wait) return [];
  return [
    {
      key: 'ecn:' + EC.wait,
      at: new Date(EC.at || Date.now()).toISOString(),
      hot: true,
      icon: 'flag',
      who: 'Ember challenges',
      s: EC.wait === 1 ? 'A reported name is waiting for you' : EC.wait + ' reported names are waiting for you',
      go: 'ecadm',
    },
  ];
}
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
  if (!EC.adm) return '<p class="empty">Loading the challenges</p>';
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
    `${sh(c ? 'Change the challenge' : 'New challenge')}<div class="sheet-b stack" id="ecEdB">${ecEdHtml()}</div><div class="sheet-f"><button class="btn" data-act="ecAdmSave" id="ecAdmSave">Save</button></div>`,
    true,
  );
};
function ecEdHtml() {
  const e = EC.ed,
    dis = e.lock ? 'disabled' : '';
  return `<label class="f">Name<input class="inp" id="ecEdN" maxlength="60" value="${esc(e.name)}" placeholder="${esc(routeOf(e.route).name)} in ${esc(pdate(e.start).toLocaleDateString('en-IE', { month: 'long' }))}"></label>
  <label class="f">A line about it<textarea class="inp" id="ecEdA" maxlength="280" rows="3">${esc(e.about)}</textarea></label>
  ${e.lock ? `<div class="banner">${ic('lock')}<span>People have joined, so the route, the dates, what counts and the finish stay as they joined them.</span></div>` : ''}
  <label class="f">Route<select class="inp" id="ecEdR" ${dis}>${routeOptions(e.route, true)}</select></label>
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
    toast(
      e && e.code === 'has_members'
        ? 'People have joined it. Close it instead.'
        : 'That did not go through. Try again.',
    );
  }
};
A.ecAdmName = async ({ id, n, keep }, el) => {
  el.disabled = true;
  try {
    await (await ecApi()).adminName(id, n, !!keep);
    await ecAdmLoad();
    ecLoad(true);
    toast(keep ? 'Kept, and shown again' : 'Taken off. They travel on unseen until they choose another.');
  } catch (e) {
    el.disabled = false;
    toast('That did not go through. Try again.');
  }
};
