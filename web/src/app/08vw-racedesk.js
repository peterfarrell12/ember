/* A client's race, for their coach, with an account only: the race they are training for with its countdown, the
   whole races they have simulated, every split of a session, and race weights, splits and simulations in the
   builder. The client's side and the splits themselves are in 07g-race.js, the rules in race.js.
     - A race a coach sets travels as the part `race` of coach_assign and is a date to count down to, never a change
       to the diary. The client's own race wins, and the coach then sees that one.
     - What a client shares of it (their race, their splits) comes only where they share Training.
     - A sample client's race and splits are invented here, marked Sample and sent to nobody.
     - Nothing here goes to Ember AI. */

/* ---------- whose race ---------- */
/* a sample client who is training for a race: a Saturday about eleven weeks off, whenever you look */
const RACE_SAMPLE = { 'Aoife Brennan': { f: 'w1000', div: 'w', goal: 5100, in: 75 } };
function raceSampleOf(c) {
  const s = c.kind === 'sample' && RACE_SAMPLE[c.name];
  if (!s) return null;
  const d = addDays(today(), s.in);
  return cleanRace({ f: s.f, div: s.div, goal: s.goal, n: '', d: addDays(d, 5 - wdOf(d)), at: 1 });
}
/* the race a client is training for as their coach may know it, or null. A client's own app says which one it counts
   down to; one the coach set and the app has not picked up yet still stands. */
function raceOfClient(c) {
  if (!c) return null;
  const mine = (CO.clients[c.id] || {}).race;
  if (c.kind === 'sample') return mine === undefined ? raceSampleOf(c) : cleanRace(mine);
  return raceShown(c) || cleanRace(mine);
}
const raceShown = c =>
  c.kind === 'live' && (c.share || {}).training && c.view && c.view.profile ? cleanRace(c.view.profile.race) : null;
const raceCan = c => guided() && !!c && ['live', 'manual', 'sample'].includes(c.kind);
/* set, changed or (with null) taken away for the client who is open. Whether it reached them. */
async function raceToClient(r) {
  const c = getClient(CC);
  if (!raceCan(c)) return false;
  if (c.kind === 'live' && !(await pushAssign(c.uid, 'race', r || {}))) return false;
  recOf(c.id).race = r;
  saveCO();
  renderClient();
  const first = c.name.split(' ')[0];
  toast(
    r
      ? c.kind === 'live'
        ? first + ' now counts down to it in their app.'
        : raceIn(r.d, today()).words + '.'
      : 'Race removed.',
    'good',
  );
  return true;
}

/* ---------- a sample client's splits ---------- */
/* legs in seconds, with a little that differs from one to the next and never from one look to the next */
function raceSampleLegs(base, by, seed) {
  let n = seed;
  return base.map(s => ((n = (n * 16807) % 2147483647), Math.round(s * by * (0.98 + (0.04 * n) / 2147483647))));
}
const splOf = (rows, legs) => ({
  ex: rows.map(r => r.ex),
  q: rows.map(r => r.reps),
  w: rows.map(r => r.w || 0),
  s: legs,
  of: legs.length,
  ft: legs.reduce((a, b) => a + b, 0),
});
/* three whole races simulated, each a little quicker */
function raceSampleSims(r) {
  const rows = simRows(r.f, 'full').map(x => ({ ...x, w: (raceKg(r, x.ex) || { kg: 0 }).kg })),
    base = [318, 292, 330, 150, 338, 268, 342, 330, 345, 300, 347, 128, 352, 290, 366, 372];
  if (rows.length !== base.length) return [];
  return [
    [63, 1.17],
    [35, 1.11],
    [14, 1.065],
  ].map(([ago, by], i) => ({
    id: 'sim' + i,
    d: addDays(today(), -ago),
    n: 'Race simulation',
    kind: 'train',
    spl: [splOf(rows, raceSampleLegs(base, by, 97 + i * 31))],
  }));
}
/* the day of the sample programme that goes round four stations against the clock */
function raceSampleSess(s) {
  if (s.n !== 'Simulation') return s;
  const rows = [
      { ex: 'run', reps: '1000 m' },
      { ex: 'sandlunge', reps: '25 m', w: 10 },
      { ex: 'wallball', reps: '25', w: 4 },
      { ex: 'farmer', reps: '100 m', w: 16 },
    ],
    round = [322, 78, 82, 64],
    k = Number(String(s.id).replace(/\D/g, '')) || 0;
  return {
    ...s,
    spl: [
      splOf(
        rows,
        raceSampleLegs(
          [1, 1.03, 1.06, 1.08].flatMap(f => round.map(x => x * f)),
          1 + k * 0.006,
          41 + k * 13,
        ),
      ),
    ],
  };
}

/* ---------- on the client's Training section ---------- */
/* every whole race of this kind they have simulated, a sample's invented ones included */
const raceSims = (c, D, r) => (c.kind === 'sample' ? raceSampleSims(r) : D.sess);
function raceDeskCard(c, D) {
  if (!raceCan(c)) return '';
  const first = esc(D.first),
    r = raceOfClient(c),
    sample = c.kind === 'sample';
  if (!r)
    return `<section class="card stack wide" id="raceDesk"><div class="between"><h2>Race</h2><button class="link" data-act="raceEd" data-who="c">Set one</button></div><p class="small muted">Training for a hybrid race? Set the day and the division${c.kind === 'live' ? `: ${first} gets the countdown,` : ' for'} the weight of every station and race simulations.</p></section>`;
  const x = raceIn(r.d, today()),
    sims = simTrend(raceSims(c, D, r), r),
    last = sims[sims.length - 1],
    mine = cleanRace(D.rec.race),
    shown = raceShown(c),
    note =
      c.kind !== 'live' || !mine
        ? ''
        : !shown
          ? `${first}'s app has not shown it back to you yet.`
          : sameRace(mine, shown)
            ? ''
            : `This is the race ${first} chose. You set ${esc(niceDate(mine.d))}.`,
    prog =
      x.days >= 0
        ? progToRace(raceDeskEnd(c, D), r.d).replace(
            /\byour programme/gi,
            m => (m[0] === 'Y' ? 'Their' : 'their') + ' programme',
          )
        : '',
    fig = (v, l, sub) => `<div><b class="tn">${v}</b><span>${l}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`,
    figs = [
      r.res ? fig(raceTime(r.res), 'Their time', toGoal(r.res, r.goal)) : '',
      r.goal ? fig(raceTime(r.goal), 'Goal') : '',
      last ? fig(raceTime(last.ft), 'Last full simulation', toGoal(last.ft, r.goal) || inDate(last.d)) : '',
    ].join('');
  return `<section class="card stack wide rx-card" id="raceDesk"><div class="between"><h2>${esc(raceTitle(r))}</h2><span class="row" style="gap:10px">${sample ? '<span class="pill">Sample</span>' : ''}<button class="link" data-act="raceEd" data-who="c">${x.state === 'past' ? 'Next race' : 'Change'}</button></span></div>
    <div class="rx-top">${raceBig(r)}<div class="rx-sub"><b>${esc(longDate(r.d))}</b><span>${esc(raceDiv(r.div).n)}</span>${r.n ? `<span>${esc(raceFormat(r.f).n)}</span>` : ''}</div></div>
    ${figs ? `<div class="rx-figs">${figs}</div>` : ''}${prog ? `<p class="small muted">${esc(prog)}</p>` : ''}${note ? `<p class="small muted">${note}</p>` : ''}
    ${x.state === 'past' || x.state === 'today' ? '' : racePaceLine(r, 'c') + raceProgLine(r, S.progs[D.rec.progId], 'c')}
    ${raceTrendHtml(sims, r.goal, 'c')}
    <div class="rx-bt"><button class="btn sm ghost" data-act="raceKgs" data-who="c">Stations and weights</button></div></section>`;
}
/* the last day of the programme a client is on, where their app says which week they are in */
function raceDeskEnd(c, D) {
  const st = c.st || {};
  if (D.rec.progOn > today() || !st.progWk || !st.progWeeks || st.progWk > st.progWeeks) return '';
  return addDays(weekStart(today()), (st.progWeeks - st.progWk + 1) * 7 - 1);
}
/* the row in everything set for them */
const racePlanRow = (c, row) => {
  const r = raceCan(c) && raceOfClient(c);
  return r && r.d >= today()
    ? [
        row(
          'Race',
          `<b>${esc(raceIn(r.d, today()).words)}</b> · ${esc(raceDiv(r.div).n)}, ${esc(niceDate(r.d))}`,
          'data-act="raceEd" data-who="c"',
        ),
      ]
    : [];
};
/* on the coach's calendar of them */
const raceCalDay = (c, k) => {
  const r = guided() && raceOfClient(c);
  return r && r.d === k
    ? [
        {
          kind: 'ev',
          icon: 'flag',
          label: r.n ? 'Race day: ' + r.n : 'Race day',
          sub: raceDiv(r.div).n + ', ' + raceFormat(r.f).short,
        },
      ]
    : [];
};
/* in To do: the week of the race, a word before it, and the day after, a word about it */
function raceQueueRows(c) {
  const r = guided() && raceOfClient(c);
  if (!r) return [];
  const x = raceIn(r.d, today()),
    after = x.days < 0 && x.days >= -3;
  if (!after && !(x.days >= 0 && x.days <= 6)) return [];
  return [
    {
      id: 'race:' + c.id + ':' + r.d + (after ? ':after' : ''),
      pri: 33,
      c,
      tone: 'gold',
      what: after ? 'Raced ' + inDate(r.d) : x.days ? 'Race day is ' + inDate(r.d) : 'Race day is today',
      why: after ? (r.res ? 'Finished in ' + raceTime(r.res) : 'Ask how it went') : 'A word before they race',
      go: 'Message',
      act: `data-act="chat" data-id="${esc(c.id)}"`,
    },
  ];
}
/* one simulation's splits, from its bar */
A.raceSpl = ({ id, who }) => {
  const c = who === 'c' ? getClient(CC) : null,
    r = c ? raceOfClient(c) : myRace(),
    list = c ? raceSims(c, cvData(c), r) : TR.sess,
    s = r && list.find(x => x.id === id);
  if (!s) return;
  openSheet(
    `${sh(s.n || 'Race simulation')}<div class="sheet-b"><span class="pill" style="align-self:flex-start">${esc(niceDate(s.d))}</span>${rcSplitsHtml(s, list, !!c && c.kind === 'sample')}</div>`,
    true,
  );
};

/* ---------- in the builder ---------- */
/* "Use race weight" on a row that is a race's station */
const pbRaceItem = (it, i, j) =>
  raceStation(it.ex)
    ? { act: 'pbRace', icon: 'flag', label: it.rw ? 'Stop using race weight' : 'Use race weight', data: { i, j } }
    : null;
A.pbRace = ({ i, j }) => {
  const d = pbDay(i),
    it = d && d.items[+j];
  if (!it) return;
  it.rw ? delete it.rw : (it.rw = 1);
  render();
  if (it.rw)
    toast(
      lbMe()
        ? 'The weight comes from your race and division.'
        : 'Each client gets the weight of their own race and division.',
    );
};
const pbRaceTag = it => (it.rw ? '<span class="rx-tag">Race weight</span>' : '');
/* a split at every station of a block done for time */
const pbSplitsHtml = (d, i, g) =>
  `<label class="pb-gm rx-spw"><input type="checkbox" data-on="pbSplits" data-i="${i}" data-j="${g.from}" ${d.items[g.from].sp ? 'checked' : ''} aria-label="Time every station of block ${esc(g.letter)}"><i>splits</i></label>`;
I.pbSplits = el => {
  const d = pbDay(el.dataset.i),
    it = d && d.items[+el.dataset.j];
  if (!it) return;
  /** @type {HTMLInputElement} */ (el).checked ? (it.sp = 1) : delete it.sp;
  render();
};
let PBS = null;
A.pbSim = ({ i }) => {
  if (!LB.ed || !LB.ed.p.days[+i]) return;
  const r = lbMe() ? myRace() : null;
  PBS = { i: +i, f: r ? r.f : RACE_FORMATS[0].k };
  openSheet(`${sh('Add a race simulation')}<div class="sheet-b" id="pbSim"></div>`);
  pbSimDraw();
};
function pbSimDraw() {
  const b = $('#pbSim');
  if (!b || !PBS) return;
  b.innerHTML = `<div class="grp">Which race</div><div class="chips" role="group" aria-label="Which race">${RACE_FORMATS.map(f => `<button class="chip-b" data-act="pbSimF" data-k="${f.k}" aria-pressed="${PBS.f === f.k}">${esc(f.n)}</button>`).join('')}</div>
    <div class="grp">How much of it</div><div class="rx-fm">${SIM_KINDS.map(k => `<button class="rx-f" data-act="pbSimOk" data-k="${k.k}"><b>${esc(k.n)}</b><small>${esc(k.about)}</small></button>`).join('')}</div>
    <p class="tiny muted">It goes in as one block for time, with a split at every run and station. ${lbMe() ? 'The weights come from your race and division' : 'Each client gets the weights of their own race and division'}, and you can change any row. ${esc(raceSource(PBS.f))}</p>`;
}
A.pbSimF = ({ k }) => {
  if (!PBS) return;
  PBS.f = k;
  pbSimDraw();
};
A.pbSimOk = ({ k }) => {
  const s = PBS,
    d = s && LB.ed && LB.ed.p.days[s.i];
  if (!d) return;
  if (d.items.length) delete d.items[d.items.length - 1].ss;
  d.items.push(...simRows(s.f, k));
  PBS = null;
  closeSheet();
  render();
  const all = $$(`.lb-bday[data-lbz="${s.i}"] .pb-g`),
    last = all[all.length - 1];
  if (last) last.scrollIntoView({ block: 'start', behavior: 'smooth' });
  toast('Race simulation added to ' + (d.n || 'the day') + '.', 'good');
};
