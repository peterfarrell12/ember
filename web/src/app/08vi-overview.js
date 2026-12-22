/* ================= a client's Overview: where they stand, and what needs the coach =================
   The first thing a coach sees on a client's page. It answers three questions in order: does anything need me,
   where do they stand in each area (food, training, weight, wellness, their check-in), and who are they. Each
   area is a card with a small chart that opens its section. Below come the cards the Overview already had:
   goals, engagement, week against week and the timeline.

   Everything is read from what the client shares (cvData). An area they do not share says so and shows
   nothing. With an account only: the device-only tests keep the Overview the prototype had. */
/* the days the Overview's charts cover: 7, 14 or 30, the coach's choice, kept on this computer. The device-only
   tests keep the prototype's seven. The person's own Insights use it too. */
const OV_DAYS = [7, 14, 30];
const ovDays = () => {
  const v = guided() ? +LS.get('ember:ovDays') : 0;
  return OV_DAYS.includes(v) ? v : 7;
};
const ovSpan = n => Array.from({ length: n }, (_, i) => addDays(today(), i - (n - 1)));
const ovBefore = n => (n === 7 ? 'the week before' : n === 14 ? 'the fortnight before' : 'the 30 days before');
const ovSeg = () =>
  segHtml(
    'ovDays',
    OV_DAYS.map(n => [String(n), n + ' days']),
    String(ovDays()),
  );
SEG.ovDays = v => {
  LS.set('ember:ovDays', +v);
  if (CC && $('#ccBody')) renderClient();
  else render();
};
const ovArea = (tab, title, pill, body, foot) =>
  `<button class="card ov-a" data-act="ccTab" data-t="${tab}" id="ov-${tab}"><span class="between"><b>${title}</b>${pill || ''}</span>${body}<span class="small muted ov-f">${foot}</span><span class="ov-go">${ic('chev-r')}</span></button>`;
const ovOff = (tab, title, why) =>
  ovArea(tab, title, '<span class="pill">Not shared</span>', '<span class="ov-big muted">–</span>', why);
function ovFood(c, D) {
  const st = c.st || {},
    tg = D.t || {};
  if (!D.shares('food')) return ovOff('food', 'Nutrition', 'They have not switched food on for you.');
  if (!D.diary) {
    return ovArea(
      'food',
      'Nutrition',
      '',
      `<span class="ov-big">${st.kcalAvg ? fmt(st.kcalAvg) : '–'}<small>${st.kcalAvg ? ' kcal a day' : ''}</small></span>`,
      tg.k ? 'Target ' + fmt(tg.k) + ' kcal' + (tg.p ? ' · ' + tg.p + ' g protein' : '') : 'No targets set yet',
    );
  }
  // the days chosen, today among them; the average leaves today out once there is a finished day to go on
  const N = ovDays(),
    days = ovSpan(N),
    lines = days.map(k => D.hist[k]).map(h => (h && h.n > 0 ? h : null)),
    done = lines.slice(0, N - 1).filter(Boolean),
    got = done.length ? done : lines.filter(Boolean),
    k = got.length ? got.reduce((n, h) => n + h.k, 0) / got.length : 0,
    p = got.length ? got.reduce((n, h) => n + (h.p || 0), 0) / got.length : 0,
    near = tg.k && got.length ? cvNear(k, tg.k) : '',
    // as many days before those, for the change on the time before
    was = Array.from({ length: N }, (_, i) => D.hist[addDays(days[0], i - N)]).filter(h => h && h.n > 0),
    kWas = was.length >= 3 ? was.reduce((n, h) => n + h.k, 0) / was.length : 0,
    dk = kWas && got.length ? Math.round((k - kWas) / 10) * 10 : 0;
  return ovArea(
    'food',
    'Nutrition',
    got.length
      ? `<span class="pill ${near === 'in' ? 'good' : near === 'over' ? 'gold' : ''}">${near === 'in' ? 'On target' : near === 'over' ? 'Over' : near === 'under' ? 'Under' : 'Logging'}</span>`
      : '<span class="pill gold">Nothing logged</span>',
    `<span class="ov-big">${got.length ? fmt(Math.round(k / 10) * 10) : '–'}<small>${got.length ? ' kcal a day' + (tg.k ? ' of ' + fmt(tg.k) : '') : ''}</small></span>${chBox(
      chBars(
        days.map((d, i) => ({
          v: lines[i] ? lines[i].k : null,
          tone: lines[i] ? { in: 'good', under: 'ice', over: 'gold' }[cvNear(lines[i].k, tg.k)] : '',
          tip: shortDate(d) + ': ' + (lines[i] ? fmt(lines[i].k) + ' kcal' : 'nothing logged'),
        })),
        { guide: tg.k || 0, h: 70, say: 'Calories each day for the last ' + N + ' days' },
      ),
      'ov-ch',
    )}`,
    `${lines.filter(Boolean).length} of ${N} days logged${got.length ? ' · ' + r0(p) + ' g protein' + (tg.p ? ' of ' + tg.p : '') : ''}${guided() && Math.abs(dk) >= 50 ? ' · ' + (dk > 0 ? '+' : '−') + fmt(Math.abs(dk)) + ' kcal on ' + ovBefore(N) : ''}`,
  );
}
function ovTrain(c, D) {
  const st = c.st || {};
  if (!D.shares('training')) return ovOff('train', 'Training', 'They have not switched training on for you.');
  const wk0 = weekStart(today()),
    weeks = Array.from({ length: 6 }, (_, i) => addDays(wk0, -7 * (5 - i))),
    count = w => D.sess.filter(s => s.d >= w && s.d <= addDays(w, 6) && s.kind !== 'rehab').length,
    per = weeks.map(count),
    a = adher(st),
    last = D.sess.filter(s => s.kind !== 'rehab').sort((x, y) => (x.d < y.d ? 1 : -1))[0];
  // 14 or 30 days: a bar a day, and the count against what the programme plans over that long
  const N = ovDays();
  if (N !== 7) {
    const days = ovSpan(N),
      on = k => D.sess.filter(s => s.d === k && s.kind !== 'rehab'),
      cnt = days.reduce((n, k) => n + on(k).length, 0),
      prev = D.sess.filter(s => s.kind !== 'rehab' && s.d < days[0] && s.d >= addDays(days[0], -N)).length,
      plan = st.plan7 ? Math.round((st.plan7 * N) / 7) : 0,
      pct = plan ? Math.min(100, Math.round((cnt / plan) * 100)) : null;
    return ovArea(
      'train',
      'Training',
      pct != null ? `<span class="pill ${pct >= 75 ? 'good' : pct >= 50 ? 'gold' : 'bad'}">${pct}% done</span>` : '',
      `<span class="ov-big">${cnt}<small>${plan ? ' of ' + plan : ''} sessions in ${N} days</small></span>${chBox(
        chBars(
          days.map(k => ({
            v: on(k).length || null,
            tone: 'good',
            tip:
              shortDate(k) +
              ': ' +
              (on(k)
                .map(s => s.n)
                .join(', ') || 'no session'),
          })),
          { h: 70, max: 1, say: 'Sessions each day for the last ' + N + ' days' },
        ),
        'ov-ch',
      )}`,
      [
        st.progN ? esc(st.progN) : 'No programme',
        last ? 'last trained ' + inDate(last.d) : '',
        prev ? prev + ' in ' + ovBefore(N) : '',
      ]
        .filter(Boolean)
        .join(' · '),
    );
  }
  return ovArea(
    'train',
    'Training',
    a != null ? `<span class="pill ${a >= 75 ? 'good' : a >= 50 ? 'gold' : 'bad'}">${a}% done</span>` : '',
    `<span class="ov-big">${st.plan7 ? (st.sess7 || 0) + '<small> of ' + st.plan7 + ' sessions in 7 days</small>' : (st.sess7 || per[5]) + '<small> sessions in 7 days</small>'}</span>${chBox(
      chBars(
        weeks.map((w, i) => ({
          v: per[i] || null,
          tone: st.plan7 && per[i] >= st.plan7 ? 'good' : '',
          tip: 'Week of ' + wkDate(w) + ': ' + per[i] + ' sessions',
        })),
        { guide: st.plan7 || 0, h: 70, say: 'Sessions each week for six weeks' },
      ),
      'ov-ch',
    )}`,
    [
      st.progN ? esc(st.progN) : 'No programme',
      last ? 'last trained ' + inDate(last.d) : '',
      guided() && (per[4] || per[5]) ? per[5] + ' this week, ' + per[4] + ' last week' : '',
    ]
      .filter(Boolean)
      .join(' · '),
  );
}
function ovWeight(c, D) {
  const st = c.st || {};
  if (!D.shares('weight')) return ovOff('prog', 'Weight', 'They have not switched weight on for you.');
  // the weigh-ins in the days chosen; where those are too few to draw, the shortest longer stretch that has two
  const N = ovDays(),
    inLast = n => D.wts.filter(w => w.d >= addDays(today(), 1 - n)),
    shown = guided() ? [N, 14, 30, 60].filter(n => n >= N).find(n => inLast(n).length >= 2) || 0 : 0,
    wts = shown ? inLast(shown) : D.wts.slice(-40),
    dKg = shown ? r1(wts[wts.length - 1].kg - wts[0].kg) : null,
    last = D.wts[D.wts.length - 1],
    kg = last ? last.kg : st.kg,
    // against the last weigh-in at least a week before the newest one
    base = last ? D.wts.filter(w => w.d <= addDays(last.d, -6)).slice(-1)[0] : null,
    wk7 = base && daysAgo(base.d) <= 21 ? r1(last.kg - base.kg) : null;
  return ovArea(
    'prog',
    'Weight',
    !guided()
      ? st.kg30 != null
        ? `<span class="pill">${st.kg30 > 0 ? '+' : ''}${st.kg30} kg in a month</span>`
        : ''
      : dKg != null
        ? `<span class="pill">${dKg > 0 ? '+' : ''}${dKg} kg in ${shown} days</span>`
        : '',
    `<span class="ov-big">${kg != null ? kg : '–'}<small>${kg != null ? ' kg' : ''}</small></span>${
      wts.length >= 2
        ? chBox(
            chLine(
              wts.map(w => w.kg),
              {
                h: 70,
                say: shown
                  ? 'Weight over the last ' + shown + ' days, ' + wts.length + ' weigh-ins'
                  : 'Weight over their last ' + wts.length + ' weigh-ins',
              },
            ),
            'ov-ch',
          ) +
          (shown && shown !== N
            ? `<span class="tiny muted ov-cap">Shown over ${shown} days: too few weigh-ins in ${N}</span>`
            : '')
        : '<span class="ov-ch small muted">Two weigh-ins draw a line.</span>'
    }`,
    last
      ? 'Weighed in ' +
          inDate(last.d) +
          (wk7 != null && guided()
            ? ' · ' + (wk7 > 0 ? '+' : wk7 < 0 ? '−' : '') + Math.abs(wk7) + ' kg in a week'
            : '') +
          (c.goal ? ' · ' + esc(c.goal) : '')
      : 'No weigh-ins yet',
  );
}
function ovWell(c, D) {
  if (!D.shares('recovery')) return ovOff('well', 'Wellness', 'They have not switched recovery on for you.');
  // device-only keeps a fortnight of bars with the last week's averages; with an account it is the days chosen
  const N = ovDays(),
    wk = guided() ? N : 7,
    days = ovSpan(guided() ? N : 14),
    ser = f => days.map(k => ((D.hist[k] || {})[f] > 0 ? D.hist[k][f] : null)),
    sl = wlAvg(ser('sl').slice(-wk)),
    rd = wlAvg(ser('rd').slice(-wk)),
    md = wlAvg(ser('pm').slice(-wk)),
    st = c.st || {},
    ready = rd != null ? r0(rd) : st.ready;
  if (sl == null && ready == null && md == null)
    return ovArea(
      'well',
      'Wellness',
      '',
      '<span class="ov-big muted">–</span>',
      'Sleep, steps and recovery arrive from their watch or phone.',
    );
  return ovArea(
    'well',
    'Wellness',
    ready != null
      ? `<span class="pill ${ready >= 67 ? 'good' : ready >= 45 ? '' : 'bad'}">Recovery ${ready}</span>`
      : '',
    `<span class="ov-big">${sl != null ? sleepTxt(sl) : '–'}<small>${sl != null ? ' sleep a night' : ''}</small></span>${
      ser('sl').some(v => v != null)
        ? chBox(
            chBars(
              days.map((k, i) => ({
                v: ser('sl')[i],
                tone: ser('sl')[i] == null ? '' : ser('sl')[i] < 6 ? 'gold' : ser('sl')[i] >= 7 ? 'good' : 'ice',
                tip: shortDate(k) + ': ' + (ser('sl')[i] ? sleepTxt(ser('sl')[i]) : 'nothing recorded'),
              })),
              { guide: 7, h: 70, say: 'Sleep each night for the last ' + days.length + ' days' },
            ),
            'ov-ch',
          )
        : ''
    }`,
    [
      wlAvg(ser('st').slice(-wk)) ? fmt(Math.round(wlAvg(ser('st').slice(-wk)) / 50) * 50) + ' steps a day' : '',
      md != null ? 'mood ' + md.toFixed(1) + ' of 5' : '',
      (was => {
        if (!guided() || sl == null || was == null) return '';
        const m = Math.round(((sl - was) * 60) / 5) * 5;
        return Math.abs(m) >= 10 ? (m > 0 ? '+' : '−') + Math.abs(m) + ' min sleep on ' + ovBefore(N) : '';
      })(
        wlAvg(
          Array.from({ length: N }, (_, i) =>
            (D.hist[addDays(days[0], i - N)] || {}).sl > 0 ? D.hist[addDays(days[0], i - N)].sl : null,
          ),
        ),
      ),
    ]
      .filter(Boolean)
      .join(' · ') || 'From their watch or phone',
  );
}
function ovCheckin(c) {
  const s = ckStatus(c);
  if (!s) return '';
  const list = ckList(c).filter(k => k.kind === 'checkin'),
    scores = list
      .slice(0, 6)
      .reverse()
      .map(k => (v => (/^\d{1,2}$/.test(v || '') ? +v : null))((k.answers[0] || {}).a));
  return ovArea(
    'ck',
    'Check-in',
    `<span class="pill ${s.tone}">${s.label}</span>`,
    `<span class="ov-big">${list.length}<small> so far</small></span>${scores.filter(v => v != null).length >= 2 ? chBox(chLine(scores, { h: 70, min: 1, max: 5, dots: 1, say: 'How their week went, 1 to 5, over their last check-ins' }), 'ov-ch') : '<span class="ov-ch small muted">Their answers draw a line here.</span>'}`,
    s.sub || 'Set a check-in for them under Check-ins',
  );
}
/* what needs the coach on this client, most pressing first. (The area cards below carry the class stat4 as
   well as their own: the tests shared with the prototype find a client's figures by it.) */
function ovNeeds(c, D) {
  const out = [],
    first = esc(D.first),
    s = ckStatus(c),
    un = unreadFrom(c),
    row = (tone, text, btn) =>
      `<div class="ov-n"><i class="ov-dot ${tone}"></i><span class="grow small">${text}</span>${btn}</div>`;
  // the review itself is on this page when it is open (08vw-review.js), so it is not asked for again under it
  if (s && s.k === 'wait' && !(ckrOn() && !CKR.min && (rvwPick(c) || {}).id === s.id))
    out.push(
      row(
        'gold',
        `${first}'s check-in is waiting for your reply.`,
        `<button class="btn sm" data-act="cgCkOpen" data-id="${esc(s.id)}">Review</button>`,
      ),
    );
  if (un)
    out.push(
      row(
        'gold',
        `${un} unread message${un === 1 ? '' : 's'} from ${first}.`,
        `<button class="btn sm ghost" data-act="chat" data-id="${c.id}">Open</button>`,
      ),
    );
  // on a break the coach set, what the client logs is not a reason (08va-break.js)
  for (const a of brkOnFor(c) ? [] : alertsFor(c.st, c))
    out.push(
      row('bad', esc(a) + '.', `<button class="btn sm ghost" data-act="chat" data-id="${c.id}">Message</button>`),
    );
  if (s && s.k === 'late')
    out.push(
      row(
        'bad',
        `Their check-in is late. ${s.sub}.`,
        `<button class="btn sm ghost" data-act="chat" data-id="${c.id}">Message</button>`,
      ),
    );
  if (!(D.t && D.t.k))
    out.push(
      row(
        '',
        'No nutrition targets are set.',
        `<button class="btn sm ghost" data-act="coTargets">Set targets</button>`,
      ),
    );
  // one given to start on a later day is on its way: nothing to choose
  if (!(c.st || {}).progN && !(D.rec.progOn > today()))
    out.push(
      row(
        '',
        'They have no programme.',
        `<button class="btn sm ghost" data-act="coPick" data-what="prog">Choose one</button>`,
      ),
    );
  return `<section class="card stack wide" id="ovNeeds" data-tour="client.needs"><div class="between"><h2>Needs you</h2><span class="muted small">${out.length ? out.length + ' thing' + (out.length === 1 ? '' : 's') : 'All clear'}</span></div>${out.length ? `<div>${out.join('')}</div>` : `<p class="small muted">Nothing needs you for ${first} right now.</p>`}</section>`;
}
/* who they are: the few facts a coach wants before a call */
function ovAbout(c, D) {
  const st = c.st || {},
    weeks = c.since ? Math.max(0, Math.floor((pdate(today()) - pdate(c.since)) / 6048e5)) : null,
    ph = c.kind === 'me' ? null : cdPhase(c),
    call = (D.rec.calls || []).filter(e => e.d >= today()).sort((a, b) => (a.d < b.d ? -1 : 1))[0],
    row = (l, v) =>
      v ? `<div class="between small set-r"><span class="muted">${l}</span><span class="set-v">${v}</span></div>` : '';
  return `<section class="card stack" id="ovAbout"><div class="between"><h2>About ${esc(D.first)}</h2>${kindPill(c)}</div><div>
    ${row('Working towards', c.goal ? '<b>' + esc(c.goal) + '</b>' : '<span class="muted">No goal written yet</span>')}
    ${row('With you', weeks != null ? `<b>${weeks < 1 ? 'Since this week' : weeks + ' week' + (weeks === 1 ? '' : 's')}</b>` : '')}
    ${row('Programme', st.progN ? `<b>${esc(st.progN)}</b>${st.progWk ? ', week ' + st.progWk + (st.progWeeks ? ' of ' + st.progWeeks : '') : ''}` : '<span class="muted">None</span>')}
    ${row('Phase', ph ? `<b>${esc(ph.n)}</b>, to ${wkDate(ph.to)}` : '')}
    ${row('Rehab', st.rehabN ? `<b>${esc(st.rehabN)}</b>` : '')}
    ${row('Streak', st.streak ? `<b>${st.streak} day${st.streak === 1 ? '' : 's'}</b>` : '')}
    ${row('Next call', call ? `<b>${shortDate(call.d)}${call.tm ? ' at ' + call.tm : ''}</b>` : '')}
    ${row('Tags', tagPills(c) || '<span class="muted">None</span>')}
    ${
      D.live
        ? row(
            'Shares with you',
            `<b>${esc(
              ['food', 'training', 'weight', 'recovery']
                .filter(a => D.shares(a))
                .concat(cyOf(c) ? ['cycle'] : [])
                .join(', ') || 'nothing yet',
            )}</b>`,
          )
        : ''
    }</div></section>`;
}
function ovPage(c, D) {
  const pin = D.rec.pin;
  // with an account: what changed since the coach last looked, the fortnight day by day, everything set for
  // them in one card, wins and a note line (08vq-clienthub.js). The device-only tests keep the page below.
  // their check-ins and consultation are read when the page opens, so "From their consultation" and the
  // check-in card are there without the Check-ins section having been opened first
  if (c.kind === 'live' && c.link && (CG.ck || {})[c.link] === undefined) cgCkLoad(c);
  // with an account this is the Check-in tab: the check-in, the week, weight, what stands out and quick changes
  // on one screen (08vw-review.js), then what changed since the coach last looked, what needs them, wins and
  // their notes. Everything set for the client moved to the Roadmap tab.
  // what they share leads only when they have stopped: it is not what a coach came to the page for
  if (guided())
    return `${c.paused ? cgClientNote(c) : ''}${pin ? `<div class="banner cv-pin wide">${ic('flag')}<span style="white-space:pre-wrap">${esc(pin)} <button class="link" data-act="cvUnpin">Unpin</button></span></div>` : ''}
    ${cyOvLine(c)}${c.paused ? '' : rvwHtml(c, D)}${chSince(c, D)}${ovNeeds(c, D)}${ovMsgCard(c)}
    ${chNotes(c, D)}${chWins(c)}${cvFlagsCard(c)}${cvStall(c, D)}${cvWeeks(c, D)}${c.paused ? '' : cgClientNote(c)}${cvTimeline(c, D)}`;
  return `${cgClientNote(c)}${pin ? `<div class="banner cv-pin wide">${ic('flag')}<span style="white-space:pre-wrap">${esc(pin)} <button class="link" data-act="cvUnpin">Unpin</button></span></div>` : ''}
    ${ovNeeds(c, D)}${ovMsgCard(c)}
    ${c.paused ? '' : `<div class="ov-grid stat4 wide" id="ovAreas" data-tour="client.areas">${ovFood(c, D)}${ovTrain(c, D)}${ovWeight(c, D)}${ovWell(c, D)}${ovCheckin(c)}</div>`}
    ${ovAbout(c, D)}${cvPackages(c)}${cvGoals(c, D)}${cgClientEngage(c)}${cvFlagsCard(c)}${cvStall(c, D)}${cvWeeks(c, D)}${cvTimeline(c, D)}`;
}
