/* ================= a client's page, after the coach walkthrough of 7 December 2026 =================
   What Plan 4 of that walkthrough added to a client's page, with an account (guided()):
     - a package as a slim strip under the header, in place of a Packages card low on the Overview (chPkgStrip);
     - on a computer, cards of uneven height packed into two columns by height, so nothing is pushed down
       below a gap (cvPack, run after each draw of the page);
     - on the Calendar, an item or a session opens in place, under its row: in the day beside the month on a
       computer and under the day on a phone (calInKey, calInHtml), not in a sheet over the page;
     - a Movement card on Training: steps by day and the workouts a watch or phone recorded (trMovement).
   Each reads only what the page already reads: the shared copy (cvData), the package runs, the coach's own
   calendar items. Nothing new is stored, sent or told to Ember AI. Strava is never in the diary, so never here. */

/* ---------- packages: a strip under the header ---------- */
function chPkgStrip(c) {
  if (!guided() || (c.kind !== 'live' && c.kind !== 'sample')) return '';
  if (c.kind === 'live' && (!coachingOn() || !c.link)) return '';
  if (c.kind === 'live' && LIB.items === null) libLoad();
  const runs = pkgRunsOf(c).filter(r => isDay(r.start)),
    sample = c.kind === 'sample';
  if (!runs.length) return '';
  return `<div class="pk-strip wide" id="chPkg" data-tour="client.pkg">${runs
    .slice(0, 2)
    .map(r => {
      const p = pkgProgress(r, today()),
        pc = p.of ? Math.round((p.done / p.of) * 100) : 0,
        next = p.next
          ? 'Next: ' +
            pkgStepTitle(p.next.step, r.body, pkgTitles(r)) +
            ', ' +
            (p.next.date === addDays(today(), 1) ? 'tomorrow' : niceDate(p.next.date))
          : p.ended
            ? 'Every step has opened'
            : '',
        tag = sample ? 'div' : 'button',
        act = sample ? '' : `data-act="pkgClientMenu" data-id="${esc(r.id)}" data-c="${c.id}"`;
      return `<${tag} class="pk-s" ${act}><span class="pk-s-h"><b class="ell">${esc(r.title)}</b>${p.paused ? '<span class="pill">Paused</span>' : p.behind ? `<span class="pill gold">${p.late} past their day</span>` : ''}${sample ? '<span class="pill">Sample</span>' : ''}</span><span class="bar ${p.done === p.of && p.of ? 'good' : ''}"><i style="width:${pc}%"></i></span><span class="pk-s-n small muted"><span class="ell">${esc([pkgWhere(r, p), next].filter(Boolean).join(' · '))}</span></span></${tag}>`;
    })
    .join(
      '',
    )}${runs.length > 2 ? `<span class="small muted">and ${runs.length - 2} more under Set up, Package</span>` : ''}</div>`;
}

/* ---------- on a computer: half-width cards packed into two columns by height ----------
   The page is a grid of two columns, where a card the width of one sits beside the next. Cards of uneven
   height left a gap under the shorter one and pushed the rest down. A run of two or more such cards is put in
   one box laid out in columns, which fills each column by height. Only on a computer, and only where the grid
   has two columns: beside the conversation on a laptop it has one, and the cards are left as they are. */
function cvPack(b) {
  if (!b || !guided() || !b.closest('.scrim.pg')) return;
  const cols = getComputedStyle(b).gridTemplateColumns.split(' ').filter(Boolean).length;
  if (cols < 2) return;
  const full = b.clientWidth * 0.7,
    kids = [...b.children],
    half = el =>
      (el.tagName === 'SECTION' || el.classList.contains('card')) &&
      !el.classList.contains('wide') &&
      el.getBoundingClientRect().width < full;
  // runs of half-width cards, in the page's order; a card on its own joins the next run, so it is not left
  // beside an empty column
  const runs = [];
  let run = [];
  for (const el of kids) {
    if (half(el)) run.push(el);
    else if (run.length) (runs.push(run), (run = []));
  }
  if (run.length) runs.push(run);
  for (let i = 0; i < runs.length - 1; i++)
    if (runs[i].length === 1) {
      runs[i + 1].unshift(runs[i][0]);
      runs[i] = [];
    }
  for (const r of runs)
    if (r.length >= 2) {
      const box = document.createElement('div');
      box.className = 'cv-pack wide';
      r[r.length - 1].after(box); // where the run ends, so a card moved forward sits with the run it joined
      r.forEach(el => box.appendChild(el));
    }
}

/* ---------- the calendar: an item opens in place ---------- */
/* which rows open in place, and the key of each: something the coach put on a day, or a session they shared */
function calInKey(it) {
  const a = it.act || '';
  let m = a.match(/data-act="calIt" data-id="([^"]+)"/);
  if (m) return 'co:' + m[1];
  m = a.match(/data-act="cvSess" data-i="(\d+)"/);
  if (m) return 's:' + m[1];
  return '';
}
A.calIn = ({ key }) => {
  CV.it = CV.it === key ? '' : key;
  renderClient();
};
/* the sheet over the page used to be closed by these actions: now the detail may be in the page itself, which
   must stay open */
function calShut() {
  const t = topSheet();
  if (t && !t.querySelector('#ccBody')) closeSheet();
}
function calInHtml(c, D, key) {
  if (key.startsWith('co:')) {
    const p = calItParts(c, key.slice(3), true);
    return p
      ? `<div class="cal-in" id="calIn">${p.body}${p.foot ? `<div class="row cal-in-f">${p.foot}</div>` : ''}</div>`
      : '';
  }
  const s = D.sess[+key.slice(2)];
  if (!s) return '';
  return `<div class="cal-in" id="calIn"><div class="row" style="flex-wrap:wrap;gap:6px">${s.dur ? `<span class="pill">${s.dur} min</span>` : ''}${s.vol ? `<span class="pill">${fmt(s.vol)} kg lifted</span>` : ''}${s.rpe && s.kind === 'train' ? `<span class="pill">Effort ${s.rpe}/10</span>` : ''}${s.prs ? `<span class="pill gold">${s.prs} record${s.prs === 1 ? '' : 's'}</span>` : ''}${c.kind === 'sample' ? '<span class="pill">Sample</span>' : ''}</div>${s.cn ? `<p class="small"><span class="muted">Their note:</span> ${esc(s.cn)}</p>` : ''}${s.hurt ? '<p class="small">They said something hurt in this session.</p>' : ''}${
    (s.items || []).length
      ? `<div class="list">${s.items.map(it => `<div class="res" style="cursor:default"><span class="n">${esc(it.n)}</span><span class="k"></span><span class="s" style="white-space:normal">${esc(it.sets.map(x => (x[0] ? x[0] + ' kg × ' : '') + x[1]).join(', '))}</span></div>`).join('')}</div>`
      : `<p class="small muted">Only the summary was shared for this one.</p>`
  }${c.link && s.id ? `${cmtMine(c, 'sess', s.id)}<div class="row cal-in-f"><button class="btn sm ghost" data-act="cmtOn" data-k="sess" data-d="${s.d}" data-id="${esc(s.id)}" data-n="${esc(s.n)}">${ic('chat')} Comment on this session</button></div>` : ''}</div>`;
}

/* ---------- Training: movement from a watch or phone ---------- */
const MV_SRC = { ah: 'Apple Health', hc: 'Health Connect', wh: 'WHOOP', ad: 'A device', csv: 'A file' };
function trMovement(c, D) {
  if (!D.shares('recovery') || !(D.diary || D.me)) return '';
  const tk = today(),
    days = Array.from({ length: 14 }, (_, i) => addDays(tk, i - 13)),
    steps = days.map(k => ((D.hist[k] || {}).st > 0 ? D.hist[k].st : null)),
    got = steps.filter(v => v != null),
    avg = got.length ? Math.round(got.reduce((a, b) => a + b, 0) / got.length / 50) * 50 : 0,
    goal = ((D.rec && D.rec.steps) || {}).goal || 0,
    sample = c.kind === 'sample',
    first = esc(D.first);
  // workouts a watch or phone recorded, from the days they share; a session done in Ember is under Sessions
  let ws = [];
  if (D.shares('training'))
    for (const k of days.slice().reverse())
      for (const x of ((D.days || {})[k] || {}).x || []) if (x.src && x.src !== 'm' && !x.tr) ws.push({ d: k, ...x });
  if (sample && !ws.length)
    // a sample client's watch: two invented sessions, marked Sample
    ws = [
      { d: addDays(tk, -1), n: 'Outdoor run', min: 34, km: 5.6, src: 'ah', s: 1 },
      { d: addDays(tk, -4), n: 'Indoor cycle', min: 40, src: 'wh', s: 1 },
    ];
  ws = ws.slice(0, 6);
  if (!got.length && !ws.length) return '';
  return `<section class="card stack" id="trsMove"><div class="between"><h2>Movement</h2>${sample ? '<span class="pill">Sample</span>' : '<span class="small muted">From their watch or phone</span>'}</div>
    ${
      got.length
        ? `<div><b class="tn" style="font-size:22px">${fmt(avg)}</b> <span class="small muted">steps a day, 14 days${goal ? ' · goal ' + fmt(goal) : ''}</span></div>${chBox(
            chBars(
              days.map((k, i) => ({
                v: steps[i],
                tone: goal && steps[i] >= goal ? 'good' : '',
                tip: shortDate(k) + ': ' + (steps[i] == null ? 'no steps sent' : fmt(steps[i]) + ' steps'),
              })),
              { guide: goal, h: 80, labels: chDayLabels(days), say: 'Steps each day for 14 days' },
            ),
            'ov-ch',
          )}`
        : `<p class="small muted">No steps have come from ${first}'s watch or phone in the last 14 days.</p>`
    }
    ${
      ws.length
        ? `<div class="list">${ws
            .map(
              x =>
                `<div class="res" style="cursor:default"><span class="n">${esc(x.n || 'Workout')}</span><span class="k">${esc(niceDate(x.d))}</span><span class="s">${[x.min ? x.min + ' min' : '', x.km ? x.km + ' km' : '', x.via ? esc(x.via) : MV_SRC[x.src] || ''].filter(Boolean).join(' · ')}</span></div>`,
            )
            .join('')}</div>`
        : D.shares('training')
          ? `<p class="small muted">No workouts from a watch in the last 14 days.</p>`
          : ''
    }
    <p class="tiny muted">Shown because ${first} shares recovery with you. Workouts a watch recorded are listed here and not counted as sessions. Strava is never shown to a coach.</p></section>`;
}
