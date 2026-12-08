/* ================= stamps, the team total, and journeys of one's own =================
   Cillian's feedback, piece 16 (owner's approval of "Cillian's first feedback: the plan", 8 December 2026). Every
   stop on a route earns a stamp; a journey each travels to their own finish shows the team's total; and anyone,
   with a coach or without, can travel a journey of their own. The rules of journeys hold here too: behaviours
   only (never weight lost or calories under a target), Strava never counts, a workout only WHOOP recorded does not
   count as movement, and nobody is ranked. A journey of one's own is kept in the person's profile (`P.jr`, cleaned
   by `cleanOwn` in groups.js), worked out on the device, and never sent to a coach, a group or Ember AI: the copy a
   coach is sent picks its fields from the profile and `jr` is not one of them. Stamps are worked out from the
   distance wherever they are drawn; only how many were last seen is kept, on this device, to mark a new one once. */

const myJrOn = () => guided() && !DEMO && !LENS;
const myJrs = () => cleanOwn(P.jr);
const myJrFind = id => myJrs().find(j => j.id === id);
/* under way or about to start, not stopped */
const myJrLive = () => myJrs().filter(j => !j.stop && challengeState(j, today()) !== 'over');
/* still shown in Hub: under way, about to start, or finished in the last week */
const myJrShown = () => myJrs().filter(j => !j.stop && challengeEnd(j) >= addDays(today(), -7));

/* What a day counts in a journey of one's own: the same as in a coach's journey (grKept), with every habit the
   person has, their own included, standing for "a habit ticked". */
function ownKept(k) {
  const h = P.hist[k] || {},
    d = S.days[k] || { date: k, e: [], w: h.w || 0 };
  let m = 0;
  if (h.n > 0 && !h.im) m |= 1;
  if (allHabits().some(x => habitDone(x, d))) m |= 2;
  if ((h.st || 0) >= (stepGoal() || 8000) || (P.t.w > 0 && (h.w || 0) >= P.t.w)) m |= 4;
  if ((h.ts || 0) > 0 || (h.xm || 0) - (h.wm || 0) >= 30) m |= 8;
  return m;
}
/* a traveller's own days in a journey, as [{ d, km }], from this device's diary */
function jrDays(ch, kept = grKept) {
  const out = [];
  for (let k = ch.start; k <= today() && k <= challengeEnd(ch); k = addDays(k, 1)) {
    const km = dayKm(kept(k), ch.counts);
    if (km) out.push({ d: k, km });
  }
  return out;
}
const ownRun = ch =>
  journeyOf(
    jrDays(ch, ownKept).map(x => ({ d: x.d, kept: ownKept(x.d) })),
    ch.counts,
    today(),
  );

/* ---------- stamps ---------- */
/* one stamp: a ring with the stop's number, Ember's own drawing; reached in ember, the next dashed, the rest faint */
function stampHtml(s, state, fresh) {
  const n = s.i + 1;
  return `<li class="jst jst-${state} ${fresh ? 'jst-new' : ''}" style="--tilt:${((s.i * 37) % 9) - 4}deg"><svg viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="25"/><circle cx="28" cy="28" r="20" class="in"/><text x="28" y="34" text-anchor="middle">${n}</text></svg><b>${esc(s.name)}</b><small>${state === 'got' ? (s.d ? esc(inDate(s.d)) : 'Reached') : state === 'next' ? 'Next' : '&nbsp;'}</small></li>`;
}
/* the stamp card: every stop on the route, with a quiet mark the first time a new stamp is seen on this device */
function jrStampsHtml(ch, finish, gone, days, key) {
  const state = challengeState(ch, today()),
    st = stampsOf(ch, finish, gone, days, state !== 'soon'),
    got = st.filter(s => s.got).length,
    lk = 'ember:jrStamp:' + key,
    seen = Number(LS.get(lk)) || 0,
    fresh = got > seen ? got : 0;
  if (got !== seen) {
    LS.set(lk, got);
    const s = st.filter(x => x.got).pop();
    if (fresh && seen && s) setTimeout(() => toast('Stamp collected: ' + s.name, 'good'), 300);
  }
  const nx = state === 'over' ? null : st.find(s => !s.got);
  return `<section class="card stack jst-card" data-tour="jr.stamps"><div class="between"><h2>Stamps</h2><span class="small muted">${got} of ${st.length}</span></div><ol class="jst-g">${st
    .map(s => stampHtml(s, s.got ? 'got' : nx && s.i === nx.i ? 'next' : 'to', fresh && s.got && s.i === got - 1))
    .join(
      '',
    )}</ol><p class="tiny muted">Each stop on ${esc(routeIn(routeOf(ch.route)))} earns a stamp. The stops sit where they are on the route, spread over this journey's ${fmt(finish)} km.</p></section>`;
}
/* the team total, for a journey each travels to their own finish */
function jrTeamHtml(ch, v) {
  if (ch.mode === 'together') return '';
  const t = teamTotal(v);
  if (!t || t.n + t.left < 2) return '';
  return `<div class="jr-team"><span class="small muted">Team total</span><b>${fmt(t.km)} km</b><small class="muted">${t.left ? `Everyone on the map, added up. ${t.left} travelling privately ${t.left === 1 ? 'is' : 'are'} not in it.` : `Everyone on the journey, added up.`}</small></div>`;
}

/* ---------- a journey of one's own ---------- */
function myJrHtml(j) {
  const st = challengeState(j, today()),
    days = jrDays(j, ownKept),
    run = ownRun(j),
    km = days.reduce((n, x) => n + x.km, 0),
    nx = nextMark(j, km, j.finish),
    kept = dayKept(ownKept(today()), j.counts),
    earned = WAYS.filter(w => kept & w.bit);
  const next =
    km >= j.finish
      ? `<p class="small"><b>You have reached ${esc(landmarks(j).pop().name)}.</b> That is the finish.</p>`
      : st === 'over'
        ? `<p class="small">The journey has ended, ${fmt(j.finish - km)} km short of the finish. Every stamp you collected is kept.</p>`
        : nx
          ? `<p class="small">Next: <b>${esc(nx.name)}</b>, ${fmt(nx.km - km)} km on.</p>`
          : '';
  const todayLine =
    st === 'on'
      ? `<div class="jm-today">${earned.length ? `<span class="small">Today so far</span>${earned.map(w => `<span class="jm-n">${wayIcon(w.key)}${esc(w.label)}</span>`).join('')}` : `<span class="small muted">Nothing counted yet today. Log something to set off.</span>`}</div>`
      : '';
  return `<section class="card stack gr-j"><div class="between"><h2>${esc(routeOf(j.route).name)}</h2><span class="muted small">${esc(st === 'soon' ? 'starts ' + inDate(j.start) : st === 'over' ? 'finished' : grDayWord(j, today()))}</span></div>
    <div class="row" style="align-items:baseline;gap:8px"><span class="num" style="font-size:34px;line-height:1">${fmt(km)}</span><span class="muted">km of ${fmt(j.finish)}</span></div>
    ${bar(Math.min(km, j.finish), j.finish, km >= j.finish ? 'good' : 'ember')}${next}${todayLine}
    ${grMap(j, j.finish, [{ name: 'You', km, way: kept, me: true }])}
    <div class="between small"><span class="muted">Your days in a row</span><b>${run.streak}${run.rest ? ' · ' + run.rest + ' rest day' + (run.rest === 1 ? '' : 's') + ' banked' : ''}</b></div>
    ${km > 0 ? `<button class="btn sm ghost" data-act="myJrShare" data-id="${esc(j.id)}" style="align-self:flex-start">${st === 'over' || km >= j.finish ? 'Share my journey' : 'Share where I am'}</button>` : ''}
    <details class="gr-how"><summary class="small">What counts</summary>${grLegend(j.counts, true)}<p class="tiny muted">Seven days in a row banks a rest day, two at most; a missed day uses one and your run carries on. Strava activities never count, and a workout only WHOOP recorded does not count as movement here.</p></details></section>
    ${jrStampsHtml(j, j.finish, km, days, j.id)}
    <p class="tiny muted">Your own journey, worked out on this phone from your diary. Nobody else sees it, your coach included.</p>
    ${st !== 'over' ? `<button class="link" data-act="myJrStop" data-id="${esc(j.id)}" style="align-self:flex-start">Stop this journey</button>` : ''}`;
}
A.myJrOpen = ({ id }) => {
  const j = myJrFind(id);
  if (!j) return;
  openSheet(`${sh('Your journey')}<div class="sheet-b stack gc-page" id="myJrB">${myJrHtml(j)}</div>`, true);
};
A.myJrShare = ({ id }) => {
  const j = myJrFind(id);
  if (!j) return;
  const km = jrDays(j, ownKept).reduce((n, x) => n + x.km, 0),
    run = ownRun(j),
    there = km >= j.finish,
    got = stampsOf(j, j.finish, km, [], true).filter(s => s.got).length,
    ways = {};
  for (const x of jrDays(j, ownKept)) {
    const k = dayKept(ownKept(x.d), j.counts);
    for (const w of WAYS) if (k & w.bit) ways[w.key] = (ways[w.key] || 0) + 1;
  }
  shareCard(
    {
      big: fmt(km) + ' km',
      label: there ? 'to the finish' : 'travelled',
      lines: [
        routeOf(j.route).name + (there ? ', all the way to ' + landmarks(j).pop().name + '.' : ''),
        got + ' of ' + routeOf(j.route).marks.length + ' stamps',
        WAYS.filter(w => ways[w.key])
          .map(w => w.label + ' ' + ways[w.key] + (ways[w.key] === 1 ? ' day' : ' days'))
          .join(' · '),
        run.streak > 1 ? run.streak + ' days in a row' : '',
      ].filter(Boolean),
      foot: routeOf(j.route).name,
    },
    'ember-journey',
  );
};
A.myJrStop = ({ id }) =>
  openSheet(
    `${sh('Stop this journey?')}<div class="sheet-b"><p class="small">It is taken off Hub and To do today. Your diary is not touched, and you can start another at any time.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Keep going</button><button class="btn bad" data-act="myJrStopGo" data-id="${esc(id)}">Stop</button></div>`,
  );
A.myJrStopGo = ({ id }) => {
  P.jr = myJrs().map(j => (j.id === id ? { ...j, stop: 1 } : j));
  saveProfile();
  closeAll();
  render();
  toast('Journey stopped');
};
A.myJrDrop = ({ id }) => {
  P.jr = myJrs().filter(j => j.id !== id);
  saveProfile();
  $('#myJrNewB') && ($('#myJrNewB').innerHTML = myJrNewBody());
  render();
};

/* ---------- starting one: a route, a length, what counts, when ---------- */
const MJ = { route: 'waw', days: 28, counts: 15, when: 'today' };
A.myJrNew = () => {
  if (!myJrOn()) return;
  Object.assign(MJ, { route: 'waw', days: 28, counts: 15, when: 'today' });
  openSheet(
    `${sh('A journey of your own')}<div class="sheet-b stack" id="myJrNewB">${myJrNewBody()}</div><div class="sheet-f"><button class="btn ember" data-act="myJrGo" id="myJrGoB">${myJrGoWord()}</button></div>`,
    true,
  );
};
const myJrGoWord = () => (MJ.when === 'today' ? 'Set off today' : 'Start on Monday');
function myJrNewBody() {
  const live = myJrLive().length,
    past = myJrs()
      .filter(j => j.stop || challengeState(j, today()) === 'over')
      .reverse();
  const full =
    live >= OWN_MAX
      ? `<div class="banner">${ic('flag')}<span>You have ${OWN_MAX} journeys under way, the most at once. Stop one, or finish one, to start another.</span></div>`
      : '';
  const finish = Math.max(10, Math.round((MJ.days * dayMax(MJ.counts) * 0.65) / 10) * 10);
  return `<p class="small muted">Pick a route and travel it by keeping your habits. Every stop earns a stamp. Nobody else sees it.</p>${full}
  <div class="f">Route<div class="stack jr-routes">${routePick(MJ.route, 'myJrRoute')}</div></div>
  <div class="f">How long${segHtml(
    'myJrDays',
    OWN_LENGTHS.map(n => [String(n), n / 7 + ' weeks']),
    String(MJ.days),
  )}</div>
  <div class="f">What counts, once a day each<div class="stack">${HABITS.map(h => `<button class="chk" data-act="myJrCount" data-b="${h.bit}" aria-pressed="${!!(MJ.counts & h.bit)}"><span class="tb"></span><span>${wayIcon(h.way)} ${esc(ownLabel(h))}<small class="muted" style="display:block;font-weight:400">${esc(h.wayLabel)}, ${h.km} km</small></span></button>`).join('')}</div></div>
  <div class="f">Starting${segHtml(
    'myJrWhen',
    [
      ['today', 'Today'],
      ['mon', 'Next Monday'],
    ],
    MJ.when,
  )}</div>
  <p class="small" id="myJrFin">The finish is ${fmt(finish)} km: about two thirds of what keeping every one of those every day would reach, so you can miss days and still finish.</p>
  <p class="tiny muted">Behaviours only: weight lost or calories under a target never count. Strava never counts, and a workout only WHOOP recorded does not count as movement.</p>
  ${
    past.length
      ? `<div class="f">Your journeys before<div class="stack">${past
          .map(j => {
            const km = jrDays(j, ownKept).reduce((n, x) => n + x.km, 0),
              got = stampsOf(j, j.finish, km, [], challengeState(j, today()) !== 'soon').filter(s => s.got).length;
            return `<div class="crow" style="cursor:default"><button class="grow link" style="text-align:left" data-act="myJrOpen" data-id="${esc(j.id)}"><b>${esc(routeOf(j.route).name)}</b><small class="muted" style="display:block">${esc(inDate(j.start))} · ${fmt(km)} km · ${got} of ${routeOf(j.route).marks.length} stamps${j.stop ? ' · stopped' : ''}</small></button><button class="icon-btn" data-act="myJrDrop" data-id="${esc(j.id)}" aria-label="Remove this journey">${ic('trash')}</button></div>`;
          })
          .join('')}</div></div>`
      : ''
  }`;
}
const ownLabel = h => (h.key === 'habit' ? 'A habit ticked' : h.label);
const myJrRedraw = () => {
  const b = $('#myJrNewB');
  if (b) b.innerHTML = myJrNewBody();
  const g = $('#myJrGoB');
  if (g) g.textContent = myJrGoWord();
};
A.myJrRoute = ({ r }) => {
  MJ.route = r;
  myJrRedraw();
};
A.myJrCount = ({ b }) => {
  const next = MJ.counts ^ Number(b);
  if (!(next & 15)) return toast('Keep at least one thing that counts');
  MJ.counts = next;
  myJrRedraw();
};
SEG.myJrDays = v => {
  MJ.days = Number(v) || 28;
  myJrRedraw();
};
SEG.myJrWhen = v => {
  MJ.when = v === 'mon' ? 'mon' : 'today';
  const g = $('#myJrGoB');
  if (g) g.textContent = myJrGoWord();
};
A.myJrGo = () => {
  if (myJrLive().length >= OWN_MAX) return toast('Stop one of your journeys first');
  const id = 'o' + Date.now().toString(36),
    j = ownJourney(MJ.route, MJ.days, MJ.counts, MJ.when === 'today' ? today() : grNextMonday(), id);
  if (!j) return toast('That did not start. Try again.');
  P.jr = [...myJrs(), j];
  saveProfile();
  closeAll();
  render();
  if (MJ.when === 'today') A.myJrOpen({ id });
  toast(
    MJ.when === 'today' ? 'You have set off from ' + routeOf(j.route).marks[0] : 'Your journey starts on Monday',
    'good',
  );
};

/* ---------- in Hub and To do today ---------- */
/* Hub's tiles for one's own journeys, and the tile to start one; `tile` is Hub's own tile maker */
function myJrTiles(tile) {
  if (!myJrOn()) return [];
  const out = myJrShown().map(j => {
    const st = challengeState(j, today()),
      km = jrDays(j, ownKept).reduce((n, x) => n + x.km, 0),
      nx = nextMark(j, km, j.finish);
    return tile(
      'myJrOpen',
      `data-id="${esc(j.id)}"`,
      'flag',
      esc(routeOf(j.route).name),
      st === 'soon'
        ? 'Starts ' + esc(inDate(j.start))
        : st === 'over' || !nx
          ? fmt(km) +
            ' km · ' +
            stampsOf(j, j.finish, km, [], challengeState(j, today()) !== 'soon').filter(s => s.got).length +
            ' stamps'
          : fmt(nx.km - km) + ' km to ' + esc(nx.name),
      st === 'on' ? { bar: Math.min(1, km / j.finish) } : {},
    );
  });
  if (myJrLive().length < OWN_MAX)
    out.push(
      tile(
        'myJrNew',
        'id="hubJrNew" data-tour="hub.journey"',
        'flag',
        'Start a journey',
        'Travel an Irish or UK route by keeping your habits',
      ),
    );
  return out;
}
/* a row in To do today for each journey of one's own under way, as a coach's journey has */
function myJrTodo(k) {
  if (!myJrOn() || k !== today()) return [];
  return myJrLive()
    .filter(j => challengeState(j, today()) === 'on')
    .map(j => {
      const km = jrDays(j, ownKept).reduce((n, x) => n + x.km, 0),
        nx = nextMark(j, km, j.finish),
        kept = dayKept(ownKept(today()), j.counts),
        bits = HABITS.filter(h => j.counts & h.bit),
        share = bits.length ? bits.filter(h => kept & h.bit).length / bits.length : 0,
        w = wayOf(kept);
      return {
        kind: 'journey',
        title: routeOf(j.route).name + ': ' + (nx ? fmt(nx.km - km) + ' km to ' + nx.name : 'at the finish'),
        sub: fmt(km) + ' km so far' + (w ? ' · ' + w.label.toLowerCase() + ' today' : ' · nothing counted yet today'),
        done: share >= 1,
        ring: share,
        act: 'myJrOpen',
        data: { id: j.id },
        go: true,
      };
    });
}
queueMicrotask(() => todoFrom('myjourney', myJrTodo));
