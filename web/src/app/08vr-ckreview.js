   Peter's walkthrough of 7 December 2026 ("a lot going on", "target certain areas") and Plan 5 of "Coach
   walkthrough, 7 Dec: the plans". With an account only: the device-only tests keep the older sheet (rvOpen) and
   page (coInboxDesk).

   A check-in opens on a page of its own. The client's answers are sorted into areas by the words of the coach's
   questions (ckareas.js): food, training, body, sleep and energy, mood, their own words. Each area is one card:
   what they shared that week beside what they said, with last week's answer under each, and a line for the coach's
   note on that area. The coach steps through the areas (or jumps to one on the rail), then reads the reply as the
   client will get it, each note under the answer it is about, and sends it. The reply travels as one text in the
   same column as before (ckJoinReply), so nothing about storing or sending it changed.

   What has not changed: the week is read only from what the client shares (cvData); Ember AI is asked only when
   the coach taps, it is given the answers and the figures sent with the check-in and nothing else, and nothing it
   writes is sent by itself; saved replies, the recording link and new targets work as they did; a sample's reply
   stays on this device. */

const CKR = { id: '', at: 0, steps: [], parts: {}, overall: '', ai: null, drew: {}, keep: {} };
const ckrOn = () => guided();
const CKR_REPLY = 'reply';

/* ---------- small pictures ---------- */
/* a row of bars, one a day, with an optional dashed line for a target; a bar past `hot` is drawn in ember */
function ckrBars(vals, labels, max, line, hot) {
  if (!vals.some(v => v)) return '';
  const top = max || Math.max(...vals) * 1.15 || 1;
  return `<div class="ckr-bars" aria-hidden="true">${line ? `<i class="ckr-line" style="bottom:${Math.min(100, (line / top) * 100).toFixed(1)}%"></i>` : ''}${vals
    .map(
      v =>
        `<span class="${hot && hot(v) ? 'hot' : v ? '' : 'none'}" style="height:${Math.max(v ? 3 : 0, Math.min(100, (v / top) * 100)).toFixed(1)}%"></span>`,
    )
    .join('')}</div><div class="ckr-bl">${labels.map(l => `<span>${esc(l)}</span>`).join('')}</div>`;
}
const ckrBig = (v, sub, delta, tone) =>
  `<div class="ckr-big"><b>${v}</b><span>${sub}</span></div>${delta ? `<p class="ckr-d ${tone || ''}">${delta}</p>` : ''}`;
const ckrRow = (l, v) => `<div class="ckr-row"><span>${l}</span><span>${v}</span></div>`;
const ckrNot = `<p class="small muted">Not shared.</p>`;

/* ---------- the check-in, by area ---------- */
/* each area: { id, name, said (the answers, with last time's and a line for a score), shared (what their week
   shows), flags (what stands out, in words), has } */
function ckrAreas(c, k, list) {
  const D = cvData(c),
    from = k.week,
    to = addDays(from, 6),
    days = Array.from({ length: 7 }, (_, i) => addDays(from, i)),
    dayL = days.map(d => WD[wdOf(d)].slice(0, 1)),
    wkRows = ckWeeks(c)
      .filter(w => w.week <= from)
      .slice(-5),
    now = (wkRows.find(w => w.week === from) || {}).data || {},
    was = (wkRows.filter(w => w.week < from).pop() || {}).data || {},
    tg = (D.t || {}).k,
    weekly = k.kind === 'checkin',
    same = list.filter(x => x.kind === k.kind && x.week <= k.week).sort((a, b) => (a.week < b.week ? -1 : 1)),
    prev = [...same].reverse().find(x => x.week < k.week),
    num = v => (/^\d{1,2}$/.test(String(v || '').trim()) ? +v : null),
    dl = (a, b, dp, unit, fewer, more) => {
      if (!a || !b) return ['', ''];
      const d = Math.round((a - b) * 10 ** dp) / 10 ** dp;
      if (!d) return ['Same as the week before', ''];
      return [
        `${dp ? Math.abs(d).toFixed(dp) : fmt(Math.abs(d))}${unit} ${d > 0 ? more : fewer} than the week before`,
        '',
      ];
    };
  const flags = {},
    flag = (id, t) => (flags[id] = flags[id] || []).push(t);
  // the answers, sorted into areas
  const said = ckByArea(k.answers.filter(a => !a.skip)).map(g => ({
    ...g,
    rows: g.answers.map(a => {
      const w = prev && (prev.answers.find(p => p.q === a.q) || {}).a,
        sc = num(a.a),
        hist = sc != null ? same.slice(-8).map(x => num((x.answers.find(p => p.q === a.q) || {}).a)) : [],
        moved = sc != null && num(w) != null ? sc - /** @type {number} */ (num(w)) : 0;
      if (moved <= -2) flag(g.id, `${a.q.replace(/[?,].*$/, '')}: down ${-moved}, to ${sc}`);
      return { q: a.q, a: a.a, was: w, sc, hist, moved };
    }),
  }));
  const shared = {};
  if (weekly) {
    // food: days logged, calories against target, protein, a bar a day
    if (!D.shares('food')) shared.food = ckrNot;
    else if (now.days != null) {
      const kc = days.map(d => (D.hist[d] && D.hist[d].n ? D.hist[d].k : 0)),
        over = tg ? kc.map((v, i) => [v, i]).filter(([v]) => v > tg * 1.15) : [];
      over.forEach(([v, i]) =>
        flag('food', `${WD[wdOf(days[i])]}: ${fmt(v)} kcal, ${Math.round((v / tg - 1) * 100)}% over target`),
      );
      if (now.days <= 4) flag('food', `${now.days} of 7 days logged`);
      shared.food =
        (now.days
          ? ckrBig(
              fmt(now.kcal) + ' kcal',
              'a day' + (tg ? ', target ' + fmt(tg) : ''),
              ...dl(now.kcal, was.kcal, 0, ' kcal', 'fewer', 'more'),
            )
          : '') +
        ckrBars(kc, dayL, tg ? tg * 1.3 : 0, tg, v => tg && v > tg * 1.15) +
        (tg ? `<p class="tiny muted">Calories each day. The dashed line is their target.</p>` : '') +
        ckrRow('Days logged', `${now.days} of 7`) +
        (now.days ? ckrRow('Protein', `${now.prot} g a day${D.t && D.t.p ? ', target ' + D.t.p + ' g' : ''}`) : '');
    }
    // training: sessions against the plan, minutes a day, each session
    if (!D.shares('training')) shared.train = ckrNot;
    else {
      const sess = D.sess.filter(s => s.d >= from && s.d <= to);
      if (sess.length || now.plan) {
        if (now.plan && sess.length < now.plan) flag('train', `${sess.length} of ${now.plan} planned sessions done`);
        const mins = days.map(d => sess.filter(s => s.d === d).reduce((n, s) => n + (s.dur || 0), 0));
        shared.train =
          ckrBig(
            sess.length + (now.plan ? ' of ' + now.plan : ''),
            now.plan ? 'planned sessions done' : sess.length === 1 ? 'session' : 'sessions',
            ...dl(now.sess, was.sess, 0, '', 'fewer', 'more'),
          ) +
          ckrBars(mins, dayL, 0, 0) +
          `<p class="tiny muted">Minutes trained each day.</p>` +
          sess
            .map(s =>
              ckrRow(
                esc(s.n),
                `${shortDate(s.d)} · ${s.dur} min${s.prs ? ' · ' + s.prs + ' record' + (s.prs === 1 ? '' : 's') : ''}`,
              ),
            )
            .join('');
      }
    }
    // body: the weekly average weight, five weeks of it, measurements and photos. Photos are shared one at a time,
    // so the ones shared that week show even where weight is not shared
    const photos = c.link ? photoSet(c.id).filter(p => p.d >= addDays(from, -1) && p.d <= addDays(to, 3)) : [],
      phHtml = photos.length ? `<div class="phg">${photos.map(p => photoTile(p, c.id)).join('')}</div>` : '';
    if (!D.shares('weight'))
      shared.body = phHtml ? ckrNot.replace('Not shared.', 'Weight not shared.') + phHtml : ckrNot;
    else {
      const wts = wkRows.filter(w => w.data && w.data.kg),
        v = c.view && c.view.profile,
        meas = (v && v.meas) || [];
      if (now.kg && was.kg && Math.abs(now.kg - was.kg) >= 1)
        flag('body', `Weekly average ${now.kg > was.kg ? 'up' : 'down'} ${r1(Math.abs(now.kg - was.kg))} kg`);
      const lo = Math.min(...wts.map(w => w.data.kg)) - 0.6;
      shared.body =
        (now.weighs
          ? ckrBig(
              now.kg + ' kg',
              `weekly average, ${now.weighs} weigh-in${now.weighs === 1 ? '' : 's'}`,
              ...dl(now.kg, was.kg, 1, ' kg', 'less', 'more'),
            )
          : '') +
        (wts.length > 1
          ? ckrBars(
              wts.map(w => r1(w.data.kg - lo)),
              wts.map(w => wkDate(w.week)),
              0,
              0,
            ) + `<p class="tiny muted">Weekly average weight, the last ${wts.length} weeks.</p>`
          : '') +
        (meas.length ? measTable(meas.slice(-3)) : '') +
        phHtml;
      if (!shared.body) delete shared.body;
    }
    // sleep and energy: hours asleep a night, steps
    if (!D.shares('recovery')) shared.sleep = ckrNot;
    else {
      const sl = days.map(d => (D.hist[d] || {}).sl || 0),
        st = days.map(d => (D.hist[d] || {}).st || 0).filter(Boolean),
        got = sl.filter(Boolean);
      sl.forEach((h, i) => h && h < 6 && flag('sleep', `${WD[wdOf(days[i])]}: ${sleepTxt(h)} asleep`));
      if (got.length || st.length)
        shared.sleep =
          (got.length
            ? ckrBig(sleepTxt(got.reduce((a, b) => a + b, 0) / got.length), 'asleep a night') +
              ckrBars(sl, dayL, 10, 0, h => h > 0 && h < 6) +
              `<p class="tiny muted">Hours asleep each night.</p>`
            : '') + (st.length ? ckrRow('Steps', fmt(r0(st.reduce((a, b) => a + b, 0) / st.length)) + ' a day') : '');
    }
    // mood: the daily pulse, and habits ticked
    const pulse = PULSE.map(([key, l]) => [key, l, days.map(d => (D.hist[d] || {})['p' + key] || 0)]).filter(x =>
      x[2].some(Boolean),
    );
    const mood = pulse.find(x => x[0] === 'm');
    if (mood || now.hab)
      shared.mood =
        (mood
          ? ckrBars(mood[2], dayL, 5, 0) +
            `<p class="tiny muted">Mood each day, 1 to 5, from their daily pulse.</p>` +
            pulse
              .map(([, l, vs]) => {
                const g = vs.filter(Boolean);
                return ckrRow(l, (g.reduce((a, b) => a + b, 0) / g.length).toFixed(1) + ' of 5');
              })
              .join('')
          : '') +
        (now.hab
          ? ckrRow('Habits ticked', `${now.hab.done} of ${now.hab.of}`) +
            `<div class="ckr-hb">${hbReviewLines(c, now.hab)}</div>`
          : '');
  }
  return said
    .map(g => ({
      id: g.id,
      name: g.name,
      rows: g.rows,
      shared: shared[g.id] || '',
      flags: flags[g.id] || [],
    }))
    .filter(g => g.rows.length || (g.shared && g.shared !== ckrNot));
}

/* ---------- opening one ---------- */
function ckrOpen(id) {
  const c = getClient(CC),
    list = ckList(c),
    k = list.find(x => x.id === id);
  if (!k) return;
  const keep = CKR.keep[id],
    sp = ckSplitReply(String(k.feedback || '').replace(REC_LINE, ''));
  CKO = { id, c: c.id, link: ckLink(c) };
  RVW.q = rvQueue();
  RVW.targets = false;
  Object.assign(CKR, {
    id,
    at: 0,
    steps: ckrAreas(c, k, list),
    parts: keep ? { ...keep.parts } : sp.parts,
    overall: keep ? keep.overall : sp.overall,
    ai: keep ? keep.ai : null,
    drew: keep ? { ...keep.drew } : {},
  });
  if (!CKR.steps.length) CKR.at = CKR_REPLY;
  const box = openSheet(`<div class="ckr" id="ckrPage">${ckrHead(c, k)}<div id="ckrBody"></div></div>`, true);
  box.parentElement.classList.add('ckrw');
  ckrDraw();
}
function ckrHead(c, k) {
  const q = RVW.q,
    at = q.findIndex(x => x.id === k.id),
    first = c.name.split(' ')[0],
    came = k.created_at ? inDate(dkey(new Date(k.created_at))) + ' at ' + hm(new Date(k.created_at).getTime()) : '';
  return `<div class="ckr-h"><button class="icon-btn solid" data-act="close" aria-label="Back">${ic('chev-l')}</button><div class="ckr-t"><h2>${esc(first + ': ' + (k.kind === 'checkin' ? k.title || 'Weekly check-in' : ckLabel(k)))}</h2><p class="small muted">${k.kind === 'checkin' ? `Week of ${wkDate(k.week)} to ${wkDate(addDays(k.week, 6))} · ` : ''}${came ? 'In ' + came : ''}${c.kind === 'sample' ? ' · <span class="pill">Sample</span>' : ''}</p>${cyCkLine(c, k)}</div>${
    at >= 0 && q.length > 1
      ? `<span class="rv-nav"><span class="small muted">${at + 1} of ${q.length} to answer</span><button class="icon-btn solid" data-act="rvGo" data-n="-1" aria-label="The one before (K)" ${at ? '' : 'disabled'}>${ic('chev-l')}</button><button class="icon-btn solid" data-act="rvGo" data-n="1" aria-label="The next one (J)" ${at < q.length - 1 ? '' : 'disabled'}>${ic('chev-r')}</button></span>`
      : ''
  }</div>`;
}
/* the rail of areas, then the reply */
function ckrRail() {
  const st = CKR.steps.map((g, i) => ({ i, name: g.name, flag: g.flags.length, id: g.id }));
  return `<ol class="ckr-rail" data-tour="ck.areas">${st
    .concat([{ i: CKR_REPLY, name: 'Your reply', flag: 0, id: '' }])
    .map(s => {
      const cur = s.i === CKR.at,
        note = s.id && (CKR.parts[s.id] || '').trim(),
        past = typeof CKR.at !== 'number' || (typeof s.i === 'number' && s.i < CKR.at);
      return `<li><button data-act="ckrGo" data-n="${s.i}" ${cur ? 'aria-current="step"' : ''} class="${note ? 'done' : ''}"><small>${cur ? 'Now' : s.i === CKR_REPLY ? 'Last' : note ? 'Note written' : past ? 'Nothing to say' : 'To look at'}</small><b>${esc(s.name)}${s.flag ? '<i class="dot" aria-label="Something stands out"></i>' : ''}</b></button></li>`;
    })
    .join('')}</ol>`;
}
function ckrDraw() {
  const body = $('#ckrBody'),
    c = getClient(CKO && CKO.c),
    k = c && ckList(c).find(x => x.id === CKR.id);
  if (!body || !k) return;
  body.innerHTML = ckrRail() + (CKR.at === CKR_REPLY ? ckrReplyHtml(c, k) : ckrAreaHtml(c, k, CKR.steps[CKR.at]));
  const t = $('#ckrPart') || $('#ckReply');
  if (t && matchMedia('(min-width: 720px)').matches) t.focus({ preventScroll: true });
  const cur = $('.ckr-rail [aria-current]');
  if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const page = $('#ckrPage');
  if (page && page.parentElement) page.parentElement.scrollTop = 0;
}
function ckrAreaHtml(c, k, g) {
  const n = CKR.steps.length,
    i = /** @type {number} */ (CKR.at),
    first = c.name.split(' ')[0],
    next = i < n - 1 ? 'Next: ' + CKR.steps[i + 1].name : 'On to your reply';
  return `<article class="card ckr-a">
  <div class="ckr-ah"><h3>${esc(g.name)}</h3>${g.flags.length ? `<span class="small muted">${g.flags.length} thing${g.flags.length === 1 ? '' : 's'} stand${g.flags.length === 1 ? 's' : ''} out</span>` : ''}</div>
  <div class="ckr-cols">
    <div class="ckr-sh" data-tour="ck.week"><div class="ckr-lab">What ${esc(first)} shared</div>${g.shared || `<p class="small muted">${k.kind === 'checkin' ? 'Nothing for this area this week.' : 'Figures come with weekly check-ins.'}</p>`}${g.flags.map(f => `<p class="ckr-flag">${esc(f)}</p>`).join('')}</div>
    <div class="ckr-said ${g.rows.length ? '' : 'none'}" data-tour="ck.answers"><div class="ckr-lab">What ${esc(first)} said</div>${
      g.rows.length
        ? g.rows
            .map(
              r =>
                `<div class="ckr-q"><b class="small">${esc(r.q)}</b><p>${r.a ? esc(r.a) : '<span class="muted">No answer</span>'}${r.sc != null && r.hist.filter(v => v != null).length > 1 ? `<span class="rv-tr ${Math.abs(r.moved) >= 2 ? 'big' : ''}">${spark(r.hist)}${r.moved ? (r.moved > 0 ? 'up ' : 'down ') + Math.abs(r.moved) : 'same'}</span>` : ''}</p>${r.was != null && r.was !== '' ? `<p class="tiny muted">Last time: ${esc(String(r.was).slice(0, 200))}</p>` : ''}</div>`,
            )
            .join('')
        : `<p class="small muted">Your form has no question on this.</p>`
    }</div>
  </div>
  <div class="ckr-note"><div class="between"><label for="ckrPart"><b>Your note on ${esc(g.name.toLowerCase())}</b></label><span class="row" style="gap:14px;flex-wrap:wrap">${AI.sample ? `<button class="link" data-act="ckrDraft" data-tour="ck.draft">${ic('spark')} Draft it with Ember AI</button>` : ''}<button class="link" data-act="snips" data-tour="ck.saved">Saved replies</button>${dictBtn('#ckrPart')}</span></div>
  <textarea class="inp ${CKR.drew[g.id] ? 'drew' : ''}" id="ckrPart" data-tour="ck.reply" rows="3" maxlength="1200" autocapitalize="sentences" placeholder="Leave it empty to say nothing on this">${esc(CKR.parts[g.id] || '')}</textarea>
  ${CKR.drew[g.id] ? `<p class="tiny" style="color:var(--ember-ink)">Drafted by Ember AI. Change it as you like: nothing goes until you press Send.</p>` : ''}
  <div class="ckr-f"><button class="btn ghost" data-act="ckrGo" data-n="${i - 1}" ${i ? '' : 'disabled'}>Back</button><span class="tiny muted">${first} sees this under ${g.rows.length ? 'their answer' : 'the heading ' + esc(g.name)}.</span><button class="btn" data-act="ckrGo" data-n="${i < n - 1 ? i + 1 : CKR_REPLY}">${esc(next)}</button></div></div>
</article>`;
}
function ckrReplyHtml(c, k) {
  const first = c.name.split(' ')[0],
    rec = CO.clients[c.id] || {},
    tg = rec.t || cvData(c).t || {},
    q = RVW.q,
    at = q.findIndex(x => x.id === k.id),
    notes = CKR.steps.filter(g => (CKR.parts[g.id] || '').trim()),
    screenYes = k.kind === 'screen' ? k.answers.filter(a => a.a === 'Yes').length : 0;
  return `<article class="card ckr-a ckr-r">
  <div class="ckr-cols">
    <div class="ckr-pv"><h3>Your reply</h3><p class="small muted">As ${esc(first)} will get it: what you say overall, then each of your notes under the answer it is about.</p>
    ${screenYes ? `<div class="banner" style="background:var(--ember-soft)">${ic('alert')}<span>Answered yes to ${screenYes} question${screenYes === 1 ? '' : 's'}. Talk ${screenYes === 1 ? 'it' : 'these'} through before training starts, and ask for a GP's go-ahead where it is called for. This is general guidance, not a medical assessment.</span></div>` : ''}
    <label class="f"><b>Overall, and the plan for next week</b><textarea class="inp" id="ckReply" data-tour="ck.overall" rows="4" maxlength="2000" autocapitalize="sentences" placeholder="One thing that went well, one thing to work on, and the plan for next week.">${esc(CKR.overall)}</textarea></label>
    ${
      notes.length
        ? notes
            .map(
              g =>
                `<div class="fb-part"><button class="link small" data-act="ckrGo" data-n="${CKR.steps.indexOf(g)}"><b>${esc(g.name)}</b> ${ic('pen')}</button>${g.rows
                  .slice(0, 2)
                  .map(
                    r => `<p class="tiny muted fb-said">${esc(r.q)} <span>${esc(cutWords(r.a || '', 140))}</span></p>`,
                  )
                  .join('')}<p class="small" style="white-space:pre-wrap">${esc(CKR.parts[g.id])}</p></div>`,
            )
            .join('')
        : CKR.steps.length
          ? `<p class="small muted">No notes on the areas yet. <button class="link" data-act="ckrGo" data-n="0">Go through them</button>, or write it all above.</p>`
          : ''
    }
    </div>
    <div class="ckr-tools">
      <div class="row" style="gap:14px;flex-wrap:wrap">${AI.sample ? `<button class="link" data-act="ckrDraft">${ic('spark')} Draft the opening</button>` : ''}<button class="link" data-act="snips" data-tour="ck.saved">Saved replies</button>${dictBtn('#ckReply')}</div>
      <div id="ckSum">${CKR.ai && CKR.ai.summary ? ckrSum(CKR.ai.summary) : ''}</div>
      <div id="ckrVideo" data-vf="1">${vfSlot(k, c)}</div>
      <label class="f">Or a link to a recording made elsewhere<input class="inp" id="ckRec" type="url" maxlength="300" placeholder="https://" value="${esc((REC_LINE.exec(k.feedback || '') || [])[1] || '')}" autocomplete="off"></label>
      ${
        k.kind === 'checkin'
          ? `<button class="chk" data-act="rvTargets" aria-pressed="false" id="rvTgOn" data-tour="ck.targets"><span class="tb"></span><span><b>Send new targets with this reply</b><small class="muted" style="display:block;font-weight:400">${esc(first)} is asked before anything changes</small></span></button><div class="grid2" id="rvTg" hidden><label class="f">Calories a day<input class="inp" id="rvK" inputmode="numeric" value="${tg.k || ''}"></label><label class="f">Protein, g<input class="inp" id="rvP" inputmode="numeric" value="${tg.p || ''}"></label></div>`
          : ''
      }
      <button class="btn ember" data-act="cgCkReply" id="ckSend" data-tour="ck.send">${k.feedback ? 'Send the changed reply' : at >= 0 && at < q.length - 1 ? 'Send, and open the next' : 'Send reply'}</button>
      <p class="tiny muted">Ctrl and Enter sends. J and K move between check-ins.</p>
    </div>
  </div>
</article>`;
}
const ckrSum = t =>
  `<div class="card stack" style="gap:4px"><span class="src e" style="align-self:flex-start">Ember AI's summary</span><p class="small">${esc(String(t))}</p></div>`;

/* keep what was typed as it is typed, so moving between areas loses nothing */
function ckrKeep() {
  const p = $('#ckrPart'),
    o = $('#ckReply');
  if (p && typeof CKR.at === 'number' && CKR.steps[CKR.at]) CKR.parts[CKR.steps[CKR.at].id] = p.value;
  if (o && $('#ckrBody')) CKR.overall = o.value;
  if (CKR.id) CKR.keep[CKR.id] = { parts: { ...CKR.parts }, overall: CKR.overall, ai: CKR.ai, drew: { ...CKR.drew } };
}
document.addEventListener('input', e => {
  const id = /** @type {HTMLElement} */ (e.target).id;
  if ((id === 'ckrPart' || id === 'ckReply') && $('#ckrBody')) ckrKeep();
});
A.ckrGo = ({ n }) => {
  ckrKeep();
  CKR.at = n === CKR_REPLY ? CKR_REPLY : Math.max(0, Math.min(CKR.steps.length - 1, +n));
  ckrDraw();
};
/* the text that goes: overall, then each area's note under its name */
const ckrText = () => {
  ckrKeep();
  const ids = new Set(CKR.steps.map(g => g.id)),
    parts = Object.fromEntries(Object.entries(CKR.parts).filter(([id]) => ids.has(id)));
  return ckJoinReply(CKR.overall, parts);
};

/* Ember AI: asked once for a check-in, only when the coach taps; it drafts the opening and a short note for each
   area at once, and a tap fills only the box that is open */
A.ckrDraft = async () => {
  const c = getClient(CKO.c),
    list = ckList(c),
    k = list.find(x => x.id === CKO.id),
    id = k && k.id;
  if (!k) return;
  const fill = () => {
    if (CKR.id !== id || !CKR.ai) return;
    const g = typeof CKR.at === 'number' ? CKR.steps[CKR.at] : null,
      want = g ? CKR.ai.parts[g.id] : CKR.ai.reply,
      box = g ? $('#ckrPart') : $('#ckReply');
    if (!box) return;
    if (!want) return toast(g ? 'Ember AI had nothing to add on this area.' : 'Ember AI had no opening to offer.');
    if (box.value.trim() && box.value.trim() !== want) box.value = box.value.replace(/\s*$/, '\n\n') + want;
    else box.value = want;
    if (g) CKR.drew[g.id] = true;
    ckrKeep();
    ckrDraw();
  };
  if (CKR.ai) return fill();
  const out = $('#ckSum') || $('.ckr-note');
  const busy = document.createElement('div');
  busy.className = 'busy';
  busy.innerHTML = `<div class="spinner"></div>Reading it`;
  if (out) out.prepend(busy);
  const prev = list.find(x => x.week < k.week && x.feedback);
  try {
    const r = await AI.sample.json([
      'checkin_read',
      {
        name: c.name,
        figures:
          Object.entries(k.figures || {})
            .map(([l, v]) => l + ': ' + v)
            .join('; ') || 'none shared',
        answers: k.answers.map(a => a.q + '\n' + (a.a || '(no answer)')).join('\n\n'),
        last: (prev ? prev.feedback.slice(0, 600) : '') + coTone(),
        areas: CKR.steps.map(g => g.name).join(', '),
      },
    ]);
    const parts = {};
    for (const [name, t] of Object.entries((r && r.parts) || {})) {
      const g = CKR.steps.find(x => x.name.toLowerCase() === String(name).toLowerCase());
      if (g && t) parts[g.id] = String(t).slice(0, 1200);
    }
    if (CKR.id !== id) return;
    CKR.ai = { summary: String((r && r.summary) || ''), reply: String((r && r.reply) || ''), parts };
    fill();
  } catch (e) {
    busy.remove();
    toast(aiError(e));
  }
};

/* the keys: J and K for the next and the one before, Ctrl and Enter for the next area */
document.addEventListener('keydown', e => {
  if (!$('#ckrBody')) return;
  const t = /** @type {HTMLElement} */ (e.target),
    typing = t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable);
  if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'j' || e.key === 'k')) {
    if (RVW.q.some(x => x.id === CKR.id)) {
      e.preventDefault();
      A.rvGo({ n: e.key === 'j' ? 1 : -1 });
    }
  } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && $('#ckrPart')) {
    e.preventDefault();
    A.ckrGo({ n: /** @type {number} */ (CKR.at) < CKR.steps.length - 1 ? +CKR.at + 1 : CKR_REPLY });
  }
});
=======
/* ================= the Check-ins page as a queue =================
   Peter's walkthrough of 7 December 2026 and Plan 5 of "Coach walkthrough, 7 Dec: the plans". With an account
   only: the device-only tests keep the older page (coInboxDesk). To answer, Late, Due this week and Answered,
   filtered by form and by the coach's tags. A check-in opens on its client's page, in the Check-in tab
   (08vw-review.js), which took the place of the page by area on 8 December 2026. */

/* ---------- the Check-ins page: a queue ---------- */
const CKQ = { f: 'wait', form: '', tag: '' };
const CKQ_TABS = [
  ['wait', 'To answer'],
  ['late', 'Late'],
  ['due', 'Due this week'],
  ['done', 'Answered'],
];
function ckqRows() {
  const ago = ts => {
      const h = (Date.now() - Date.parse(ts)) / 36e5;
      return h < 1
        ? 'under an hour'
        : h < 36
          ? Math.round(h) + ' hour' + (Math.round(h) === 1 ? '' : 's')
          : Math.round(h / 24) + ' days';
    },
    inbox = ckInbox(),
    clients = clientList().filter(c => c.kind !== 'me' && !coArchived(c)),
    st = new Map(clients.map(c => [c.id, ckStatus(c)]));
  const wait = rvQueue().map(k => ({ k, c: ckClient(k.link_id), sub: 'Waiting ' + ago(k.created_at) })),
    late = clients
      .filter(c => (st.get(c.id) || {}).k === 'late')
      .map(c => ({ k: null, c, sub: (st.get(c.id) || {}).sub || '' })),
    due = clients
      .filter(c => ['due', 'sent'].includes((st.get(c.id) || {}).k))
      .map(c => ({ k: null, c, sub: (st.get(c.id) || {}).sub || (st.get(c.id) || {}).label })),
    done = inbox
      .filter(
        k => k.feedback && k.feedback_at && ckClient(k.link_id) && Date.now() - Date.parse(k.feedback_at) < 28 * 864e5,
      )
      .sort((a, b) => (a.feedback_at < b.feedback_at ? 1 : -1))
      .slice(0, 40)
      .map(k => ({ k, c: ckClient(k.link_id), sub: 'You replied ' + inDate(dkey(new Date(k.feedback_at))) }));
  return { wait, late, due, done };
}
function coInboxQueue() {
  const all = ckqRows(),
    tags = [...new Set(clientList().flatMap(c => (c.kind === 'me' ? [] : coTagsOf(c))))].sort(),
    kinds = [...new Set(ckInbox().map(k => k.kind))].filter(x => x !== 'self' && x !== 'agree'),
    keep = r => (!CKQ.tag || coTagsOf(r.c).includes(CKQ.tag)) && (!CKQ.form || (r.k && r.k.kind === CKQ.form)),
    rows = (all[CKQ.f] || []).filter(keep),
    rh = ckReplyHours(ckInbox().filter(k => k.feedback_at && !ckSample(k))),
    first = all.wait.filter(keep)[0];
  if (CKQ.tag && !tags.includes(CKQ.tag)) CKQ.tag = '';
  const kindName = kd =>
    kd === 'checkin'
      ? 'Weekly check-in'
      : ckLabel({ kind: kd, created_at: new Date().toISOString() }).replace(/,.*/, '');
  return `${cdHead(
    'Check-ins',
    all.wait.length
      ? `${all.wait.length} to answer${rh != null ? ' · you usually reply ' + (ckHoursWords(rh) === 'within the hour' ? 'within the hour' : 'in ' + ckHoursWords(rh)) : ''}`
      : 'Nothing waiting for an answer',
    first
      ? `<button class="btn ember" data-act="cgInboxOpen" data-link="${esc(first.k.link_id)}" data-id="${esc(first.k.id)}">Review the oldest first</button>`
      : '',
  )}
  <div class="ckq" data-tour="ck.page">
  <div class="ckq-bar"><div class="seg" role="tablist">${CKQ_TABS.map(([k, l]) => `<button role="tab" data-act="ckqTab" data-k="${k}" aria-pressed="${CKQ.f === k}">${l} <span class="tn">${all[k].length}</span></button>`).join('')}</div>
  ${
    kinds.length > 1 && (CKQ.f === 'wait' || CKQ.f === 'done')
      ? `<label class="ckq-sel"><span class="sr">Form</span><select class="inp" data-on="ckqForm"><option value="">Every form</option>${kinds.map(kd => `<option value="${esc(kd)}" ${CKQ.form === kd ? 'selected' : ''}>${esc(kindName(kd))}</option>`).join('')}</select></label>`
      : ''
  }
  ${tags.length ? `<div class="chips">${tags.map(t => `<button class="chip-b" data-act="ckqTag" data-t="${esc(t)}" aria-pressed="${CKQ.tag === t}">${esc(t)}</button>`).join('')}</div>` : ''}</div>
  <section class="card ckq-list">${
    rows.length
      ? rows
          .map(
            r =>
              `<button class="entry" data-act="${r.k ? 'cgInboxOpen' : 'coClient'}" ${r.k ? `data-link="${esc(r.k.link_id)}" data-id="${esc(r.k.id)}"` : `data-id="${esc(r.c.id)}"`}><span class="n">${esc(r.c.name)}${r.c.kind === 'sample' ? ' <span class="pill">Sample</span>' : ''}${tagPills(r.c)}</span><span class="k">${r.k ? '' : ckPill(r.c)}${r.k && CKQ.f === 'wait' ? '<span class="pill gold">To answer</span>' : ''}</span><span class="s">${r.k ? esc(ckLabel(r.k)) + ' · ' : ''}${esc(r.sub)}</span></button>`,
          )
          .join('')
      : `<p class="empty">${CKQ.f === 'wait' ? 'Nothing waiting for an answer.' : CKQ.f === 'late' ? 'Nobody is late.' : CKQ.f === 'due' ? 'Nothing due this week.' : 'No replies in the last four weeks.'}${CKQ.tag || CKQ.form ? ' <button class="link" data-act="ckqClear">Show everyone</button>' : ''}</p>`
  }</section>
  <p class="tiny muted">Each client's form, its day and time are under Forms. ${CKQ.f === 'wait' ? 'Finishing one opens the next.' : ''} <button class="link" data-act="cfForms">Your forms</button></p>
  </div>`;
}
A.ckqTab = ({ k }) => {
  CKQ.f = k;
  render();
};
A.ckqTag = ({ t }) => {
  CKQ.tag = CKQ.tag === t ? '' : t;
  render();
};
I.ckqForm = el => {
  CKQ.form = el.value;
  render();
};
A.ckqClear = () => {
  CKQ.tag = CKQ.form = '';
  render();
};
