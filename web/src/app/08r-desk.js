/* ================= the coach's desk: the queue, tags, the inbox, the command bar =================
   What turns a list of clients into a place to work from.
   - The queue: one ranked list of what needs the coach today, each row dealt with where it sits. It shows on
     the dashboard on a computer and at the top of Clients on a phone, from the same function.
   - Tags, archiving and a few things done to several clients at once.
   - One inbox for every conversation (a page on a computer; the Feed on a phone already lists threads).
   - A command bar and a few keys, on a computer.
   Nothing here reads anything new: it is all worked out from the coach's own record and what clients send. */

/* ---------- tags and archiving: the coach's own labels ---------- */
const coMeta = id => (id === 'me' ? {} : CO.clients[id] || {});
const coTagsOf = c => coMeta(c.id).tags || [];
const coArchived = c => !!coMeta(c.id).arch;
function coAllTags() {
  const seen = new Set(CO.tags || []);
  for (const r of Object.values(CO.clients)) for (const t of r.tags || []) seen.add(t);
  return [...seen].sort((a, b) => a.localeCompare(b));
}
const tagPills = c =>
  coTagsOf(c)
    .map(t => `<span class="pill tag">${esc(t)}</span>`)
    .join('');
let TGS = null; // the clients a tag sheet is for
function tagSheet(ids) {
  TGS = ids.filter(id => id !== 'me');
  if (!TGS.length) return toast('Tags are for your clients.');
  const all = coAllTags(),
    on = t => TGS.every(id => (coMeta(id).tags || []).includes(t)),
    who = TGS.length === 1 ? getClient(TGS[0]).name : TGS.length + ' clients';
  openSheet(
    `${sh('Tags for ' + who)}<div class="sheet-b"><div class="chips" id="tgList">${all.map(t => `<button class="chip-b" data-act="tagFlip" data-t="${esc(t)}" aria-pressed="${on(t)}">${esc(t)}</button>`).join('') || '<span class="small muted">No tags yet. Add your first below.</span>'}</div><label class="f">A new tag<span class="row" style="gap:8px"><input class="inp" id="tgNew" maxlength="24" placeholder="January intake" autocomplete="off"><button class="btn sm" data-act="tagAdd">Add</button></span></label><p class="tiny muted">Tags are yours: clients never see them. Use them to filter the list, and to message or set something for a group at once.</p></div><div class="sheet-f"><button class="btn" data-act="close">Done</button></div>`,
  );
}
A.coTag = () => tagSheet([CC]);
function tagSet(t, on) {
  for (const id of TGS) {
    const r = recOf(id);
    r.tags = (r.tags || [])
      .filter(x => x !== t)
      .concat(on ? [t] : [])
      .slice(0, 8);
  }
  CO.tags = [...new Set((CO.tags || []).concat([t]))].slice(0, 40);
  saveCO();
  castAudSoon(); // a waiting broadcast to a tag reaches whoever has it now
}
A.tagFlip = ({ t }, el) => {
  const on = el.getAttribute('aria-pressed') !== 'true';
  el.setAttribute('aria-pressed', on);
  tagSet(t, on);
  cdRefresh();
};
A.tagAdd = () => {
  const t = ($('#tgNew').value || '').trim().replace(/\s+/g, ' ').slice(0, 24);
  if (!t) return;
  tagSet(t, true);
  const ids = TGS;
  closeSheet();
  tagSheet(ids);
  cdRefresh();
};
/* whatever is showing a client's tags is drawn again */
function cdRefresh() {
  if ($('#ccBody')) renderClient();
  if ($('#cdBody') || $('#cdBoard')) cdRedrawRows();
}
let ARCH_LAST = '';
A.coArchiveUndo = () => ARCH_LAST && A.coArchive({ id: ARCH_LAST });
A.coArchive = ({ id } = {}) => {
  const cid = id || CC,
    c = getClient(cid);
  if (!c || c.kind === 'me') return;
  const r = recOf(cid),
    was = !!r.arch;
  r.arch = !was;
  saveCO();
  castAudSoon();
  closeAll();
  render();
  toast(
    was
      ? c.name + ' is back in your list.'
      : c.name + ' is archived: kept, with everything in their record, and out of your list and queue.',
    '',
    was ? null : { label: 'Undo', act: 'coArchiveUndo' },
  );
  ARCH_LAST = was ? '' : cid;
};

/* ---------- the queue ---------- */
const QUEUE_KEEP = 60; // days a "later" or "done" is remembered
function queueHide(id, days) {
  CO.qs = CO.qs || {};
  CO.qs[id] = addDays(today(), days);
  for (const k of Object.keys(CO.qs)) if (CO.qs[k] < addDays(today(), -QUEUE_KEEP)) delete CO.qs[k];
  saveCO();
}
const queueHidden = id => !!(CO.qs && CO.qs[id] && CO.qs[id] > today());
/* the reasons a client needs a look that already have a row of their own in the queue */
const ATTN_OWN_ROW = ['ck_missed', 'ck_late', 'pay_missed', 'term_ends', 'lined'];
/** Everything that needs the coach, most pressing first. Each: who, what in words, and what to do about it. */
function coQueue(opts = {}) {
  const out = [],
    cs = clientsShown().filter(c => !coArchived(c)),
    byLink = Object.fromEntries(cs.filter(c => ckLink(c)).map(c => [ckLink(c), c])),
    // `all`: the rows put aside with Later too, for the calendar link to show when each comes back
    add = q => (opts.all || !queueHidden(q.id)) && out.push(q);
  if (coachingOn() || ckInbox().length) {
    // 1. check-ins waiting for an answer (a sample client's are sample check-ins): whoever has waited longest first,
    // and of one person's from the same day the newest leads, with the others under it
    const waits = ckInbox().filter(k => ckWaits(k) && byLink[k.link_id]),
      since = {};
    for (const k of waits) if (!since[k.link_id] || k.created_at < since[k.link_id]) since[k.link_id] = k.created_at;
    waits.sort((a, b) =>
      a.link_id === b.link_id ? (a.created_at < b.created_at ? 1 : -1) : since[a.link_id] < since[b.link_id] ? -1 : 1,
    );
    for (const k of waits) {
      const c = byLink[k.link_id],
        age = daysAgo(dkey(new Date(k.created_at))) || 0;
      const sample = ckSample(k); // a sample check-in never comes before anything real
      add({
        id: 'ck:' + k.id,
        pri: sample ? 5 : 100 + Math.min(age, 20),
        c,
        tone: sample ? '' : age >= 2 ? 'bad' : 'gold',
        what: ckLabel(k),
        why: sample
          ? 'A sample check-in, to try the review on'
          : age
            ? 'Waiting ' + age + ' day' + (age === 1 ? '' : 's') + ' for your reply'
            : 'Came in today',
        go: 'Review',
        act: `data-act="cgInboxOpen" data-link="${k.link_id}" data-id="${k.id}"`,
      });
    }
    // 2. a check-in that has not come in
    for (const c of cs.filter(c => c.kind === 'live' && c.link && !c.paused)) {
      const f = coMeta(c.id).ck;
      if (!f || !f.qs || !f.qs.length) continue;
      const last = (CG.inbox2 || [])
        .filter(k => k.link_id === c.link && k.kind === 'checkin')
        .map(k => k.week)
        .sort()
        .pop();
      if (ckLateNow(c, f, last))
        add({
          id: 'late:' + c.id + ':' + ckWeek(),
          pri: 60,
          c,
          tone: 'bad',
          what: 'Check-in not in',
          why: last ? 'The last one was for the week of ' + wkDate(last) : 'None has come in yet',
          go: 'Nudge',
          act: `data-act="cqNudge" data-id="${c.id}" data-k="late"`,
        });
    }
    // applications from the coach's page
    for (const a of (CG.inbox || []).filter(a => a.status === 'new'))
      add({
        id: 'app:' + a.id,
        pri: 70,
        name: a.name,
        tone: 'gold',
        what: 'Applied from your page',
        why: (a.note || '').slice(0, 90) || 'No note',
        go: 'Accept',
        act: `data-act="cgAppYes" data-id="${a.id}"`,
        alt: `<button class="btn sm ghost" data-act="cgAppNo" data-id="${a.id}">Decline</button>`,
        fixed: true,
      });
    // a payment that failed
    for (const r of PAY.reqs.filter(r => r.coach_id === Store.uid && r.status === 'late')) {
      const c = cs.find(x => x.uid === r.client_id);
      add({
        id: 'pay:' + r.id,
        pri: 65,
        c,
        name: c ? c.name : 'A client',
        tone: 'bad',
        what: 'A payment did not go through',
        why: r.name + ', ' + termsWords(r),
        go: 'Open',
        act: `data-act="payHome"`,
      });
    }
  }
  for (const c of cs) {
    if (c.kind === 'me') continue;
    // 3. messages not read
    const un = unreadFrom(c);
    if (un) {
      const m = msgTop(c);
      out.push({
        id: 'msg:' + c.id,
        pri: 90,
        c,
        tone: 'ice',
        what: un + ' unread message' + (un === 1 ? '' : 's'),
        why: m ? m.t.slice(0, 90) : '',
        go: 'Reply',
        act: `data-act="chat" data-id="${c.id}"`,
        fixed: true,
      });
    }
    // 4. needs the coach, by the one rule, with the reasons in words (a check-in has its own row above)
    const al = alertsFor(c.st, c),
      e = c.kind === 'live' && c.link && !c.paused && coachingOn() ? engOf(c) : null,
      at = guided() ? attnOf(c) : null,
      // what has a row of its own is not said a second time here
      why = at ? at.why.filter(r => !ATTN_OWN_ROW.includes(r.k)).map(r => r.words) : null;
    if (
      why ? why.length || at.level === 'unknown' : al.length || (e && (e.state === 'Slipping' || e.state === 'Behind'))
    )
      add({
        id: 'flag:' + c.id,
        pri: 40 + al.length * 3 + (e && e.state === 'Behind' ? 6 : 0),
        c,
        tone: 'bad',
        what: why ? why[0] || ATTN_NAME.unknown : al[0] || 'Engagement is ' + e.state.toLowerCase(),
        why: why
          ? why.slice(1).join(' · ')
          : al.slice(1).join(' · ') ||
            (e && e.score != null && al.length ? 'Engagement ' + e.score + ' out of 100' : ''),
        go: 'Open',
        act: `data-act="coClient" data-id="${c.id}"`,
        alt: `<button class="btn sm ghost opt" data-act="cqNudge" data-id="${c.id}" data-k="flag">Message</button>`,
      });
    // low intake or fast loss, from their weekly summaries
    const fl = cvIntakeFlags(c);
    if (fl.length)
      add({
        id: 'intake:' + c.id + ':' + ckWeek(),
        pri: 58,
        c,
        tone: 'bad',
        what: fl[0],
        why: fl.slice(1).join(' · '),
        go: 'Open',
        act: `data-act="coClientAt" data-id="${c.id}" data-t="food"`,
      });
    // a habit that has run its course, with nothing set after it: the coach chooses what comes next
    for (const { h, x, next } of hbNextDue(c))
      add({
        id: 'hbn:' + c.id + ':' + h.id,
        pri: 30,
        c,
        tone: 'good',
        what: x && x.bu ? 'A habit is built' : 'A habit has finished',
        why:
          h.n +
          (x && x.of ? ': ' + x.t + ' of ' + x.of + (x.w ? ' times' : ' practise days') : '') +
          (next ? '. Next could be: ' + next.n : '. Choose what comes next'),
        go: 'Choose',
        act: `data-act="coHabitNext" data-id="${c.id}" data-h="${esc(h.id)}"`,
      });
    // a habit the coach set, missed three practise days running
    const hs = c.kind === 'live' && c.link ? hbSlipping(c) : null;
    if (hs)
      add({
        id: 'hbm:' + c.id + ':' + hs.h.id + ':' + ckWeek(),
        pri: 35,
        c,
        tone: 'gold',
        what: 'A habit has slipped',
        why: hs.h.n + ': missed the last ' + hs.x.m + ' practise days',
        go: 'Open',
        act: `data-act="coClientAt" data-id="${c.id}" data-t="habits"`,
        alt: `<button class="btn sm ghost opt" data-act="cqNudge" data-id="${c.id}" data-k="flag">Message</button>`,
      });
    // a package they have fallen behind on
    for (const q of pkgQueue(c)) add(q);
    // a meal plan or package ending with nothing lined up after it (08va-lineup.js)
    if (typeof lineupQueueRows === 'function') for (const q of lineupQueueRows(c)) add(q);
    // a break the coach set, ending soon or just over (08va-break.js)
    if (typeof brkQueueRows === 'function') for (const q of brkQueueRows(c)) add(q);
    if (typeof raceQueueRows === 'function') for (const q of raceQueueRows(c)) add(q);
    // 5. a programme or a phase about to end
    const st = c.st || {};
    if (st.progN && st.progWeeks && st.progWk >= st.progWeeks && !progLinedFor(c))
      add({
        id: 'prog:' + c.id + ':' + st.progN,
        pri: 30,
        c,
        tone: 'gold',
        what: 'Programme is in its last week',
        why: st.progN + ', week ' + st.progWk + ' of ' + st.progWeeks,
        go: 'Plan next',
        act: `data-act="pgmFor" data-id="${c.id}"`,
      });
    const ph = coMeta(c.id).phases,
      now = ph && phaseNow(ph);
    if (now && now.to <= addDays(today(), 7))
      add({
        id: 'phase:' + c.id + ':' + now.to,
        pri: 28,
        c,
        tone: 'gold',
        what: 'Phase "' + now.n + '" ends ' + inDate(now.to),
        why: 'A good moment to review and agree what comes next',
        go: 'Open',
        act: `data-act="coClientAt" data-id="${c.id}" data-t="prog"`,
      });
    // an offer they turned down
    for (const [k, r] of Object.entries(c.resp || {}))
      if ((k === 'prog' || k === 't' || k === 'rehab') && r && r.yes === false && r.d >= addDays(today(), -7))
        add({
          id: 'no:' + c.id + ':' + k + ':' + r.v,
          pri: 35,
          c,
          tone: 'gold',
          what: 'Declined the ' + (k === 'prog' ? 'programme' : k === 'rehab' ? 'rehab plan' : 'targets') + ' you sent',
          why: niceDate(r.d),
          go: 'Message',
          act: `data-act="chat" data-id="${c.id}"`,
        });
  }
  // Sales: someone new to answer, a follow-up due, someone to come back to (08vz-sales.js)
  if (typeof slQueueRows === 'function') for (const q of slQueueRows()) add(q);
  // Clients: an invitation gone quiet, and someone who joined from sales (08va-firstdays.js, 08va-handover.js)
  if (typeof fdQueueRows === 'function') for (const q of fdQueueRows()) add(q);
  if (typeof hoQueueRows === 'function') for (const q of hoQueueRows()) add(q);
  // Team: a coach full or away, a move or hand-over waiting, this week's spot checks (08vw-teamrun.js)
  if (typeof tmQueueRows === 'function') for (const q of tmQueueRows()) add(q);
  // Money: a payment that looks missed, a term ending with nothing recorded (08vy-money.js); no amount
  for (const q of mnQueueRows()) add(q);
  for (const l of leadsDue())
    add({
      id: 'lead:' + l.id + ':' + l.follow,
      pri: 45,
      name: l.n,
      tone: 'gold',
      what: 'Get back to this lead',
      why: l.note.slice(0, 90) || l.contact,
      go: 'Open',
      act: `data-act="leadEdit" data-id="${l.id}"`,
    });
  // the weekly review, from the review day until the week is marked reviewed (08vr-cmweek.js)
  if (typeof cmRevQueue === 'function') for (const q of cmRevQueue()) add(q);
  // what the coach's own rules have prepared and are waiting to be told to send
  auLocalRun();
  out.push(...auQueue());
  return out.sort((a, b) => b.pri - a.pri);
}
/* what went well, so that getting in touch is not only about problems */
const STREAK_MARKS = [7, 14, 21, 30, 50, 75, 100, 150, 200, 365];
function coWins() {
  const out = [],
    wk = ckWeek();
  for (const c of clientList()) {
    if (c.kind === 'me' || coArchived(c)) continue;
    const st = c.st || {},
      first = c.name.split(' ')[0],
      add = (k, what, say) => {
        const id = 'win:' + c.id + ':' + k;
        if (!queueHidden(id) && !out.some(w => w.c.id === c.id)) out.push({ id, c, what, say }); // one a client: the best of them
      };
    const pr = (c.ev || []).find(e => e.k === 'trophy' && (daysAgo(e.d) || 0) <= 3);
    if (pr)
      add(
        'pr:' + pr.d,
        pr.s.replace(/^Finished /, ''),
        `Saw the record${/2|3|4/.test(pr.s) ? 's' : ''} in your session, ${first}. That is real progress.`,
      );
    // a run of days on a habit the coach set
    for (const { x, h } of c.kind === 'live' && c.link ? hbWins(c) : [])
      add(
        'hb:' + h.id + ':' + x.r,
        h.n + ': ' + runWords(x.r).toLowerCase(),
        `${runWords(x.r)} on ${h.n.charAt(0).toLowerCase() + h.n.slice(1)}, ${first}. That is how habits stick.`,
      );
    if (STREAK_MARKS.includes(st.streak))
      add(
        'st:' + st.streak,
        st.streak + '-day streak',
        `${st.streak} days in a row, ${first}. That consistency is what gets results.`,
      );
    if (st.plan7 >= 3 && st.sess7 >= st.plan7)
      add('ss:' + wk, 'Every planned session done this week', `Every session done this week, ${first}. Well done.`);
    if (st.logged7 === 7)
      add(
        'fd:' + wk,
        'Food logged every day this week',
        `Seven days out of seven logged, ${first}. That makes my job easy.`,
      );
    // a weigh-in today or yesterday, where they share weight: coaches ask to be told
    const D = cvData(c),
      w = D.shares('weight') ? D.wts[D.wts.length - 1] : null;
    if (w && w.d >= addDays(today(), -1))
      add(
        'wt:' + w.d,
        'Weighed in ' + inDate(w.d) + ': ' + w.kg + ' kg',
        `Saw your weigh-in, ${first}. Thanks for keeping it going.`,
      );
  }
  return out.slice(0, 6);
}
function coQueueCard(limit) {
  const all = coQueue(),
    q = limit && !QALL ? all.slice(0, limit) : all,
    wins = coWins().slice(0, limit ? 3 : 6);
  const row = x => {
    const name = x.c ? x.c.name : x.name || '';
    return `<div class="q-row" data-q="${esc(x.id)}"><button class="q-main" ${x.act}><span class="av sm">${esc(initials(name))}</span><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(name)}</b><span class="row small" style="gap:6px"><span class="q-dot ${x.tone || ''}"></span><span class="ell">${esc(x.what)}${x.why ? `<span class="muted"> · ${esc(x.why)}</span>` : ''}</span></span></span></button><span class="q-act">${x.alt || ''}<button class="btn sm" ${x.act}>${x.go}</button>${x.fixed ? '' : `<button class="icon-btn" data-act="cqLater" data-id="${esc(x.id)}" aria-label="Later: hide until tomorrow" title="Later">${ic('clock')}</button>`}</span></div>`;
  };
  return `<section class="card" id="coQueue"><div class="between"><h2>To do</h2><span class="muted small">${all.length ? all.length + ' waiting' : ''}</span></div>${
    q.length
      ? q.map(row).join('') +
        (all.length > q.length
          ? `<button class="link" data-act="cqAll" style="margin-top:8px">${all.length - q.length} more</button>`
          : '')
      : `<p class="empty">Nothing is waiting for you. Check-ins to answer, unread messages, clients who are slipping and plans about to end show here.</p>`
  }</section>${
    wins.length
      ? `<section class="card" id="coWins"><div class="between"><h2>Wins</h2><span class="muted small">Worth a word</span></div>${wins
          .map(
            w =>
              `<div class="q-row"><button class="q-main" data-act="cqCheer" data-id="${esc(w.id)}" data-cid="${w.c.id}" data-say="${esc(w.say)}"><span class="av sm">${ic('trophy')}</span><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(w.c.name)}</b><span class="small ell" style="display:block">${esc(w.what)}</span></span></button><span class="q-act"><button class="btn sm ghost opt" data-act="cqCheer" data-id="${esc(w.id)}" data-cid="${w.c.id}" data-say="${esc(w.say)}">Say well done</button><button class="icon-btn" data-act="cqLater" data-id="${esc(w.id)}" data-days="14" aria-label="Dismiss">${ic('x')}</button></span></div>`,
          )
          .join('')}</section>`
      : ''
  }`;
}
/* on a phone the queue shows its first few; "more" opens the rest in place */
let QALL = false;
A.cqAll = () => {
  QALL = true;
  render();
};
A.cqLater = ({ id, days }) => {
  queueHide(id, +days || 1);
  render();
};
/* open the conversation with a message written and ready to edit; nothing is sent until the coach sends it */
function chatWith(cid, text) {
  A.chat({ id: cid });
  setTimeout(() => {
    const t = $('#chT');
    if (t && !t.value) {
      t.value = text;
      t.focus();
    }
  }, 120);
}
A.cqNudge = ({ id, k }) => {
  const c = getClient(id);
  if (!c) return;
  const first = c.name.split(' ')[0];
  chatWith(
    id,
    k === 'late'
      ? `Hi ${first}, your check-in for this week has not come in yet. Send it over when you get a minute and I will go through it.`
      : `Hi ${first}, just checking in. How has the week been going?`,
  );
};
A.cqCheer = ({ id, cid, say }) => {
  queueHide(id, 14);
  chatWith(cid, say);
};
A.coClientAt = ({ id, t }) => {
  A.coClient({ id });
  A.ccTab({ t });
};
/* how quickly the coach answers: check-ins answered within a day, over the last four weeks */
function coService() {
  const from = Date.now() - 28 * 864e5,
    rows = (CG.inbox2 || []).filter(k => k.kind !== 'self' && k.kind !== 'agree' && Date.parse(k.created_at) >= from),
    done = rows.filter(k => k.feedback && k.feedback_at),
    fast = done.filter(k => Date.parse(k.feedback_at) - Date.parse(k.created_at) <= 864e5);
  return rows.length ? { of: rows.length, done: done.length, fast: fast.length } : null;
}

/* ---------- asking a client to share more: they decide ---------- */
A.coAskShare = () => {
  const c = getClient(CC);
  if (!c || !c.link) return;
  const off = SHARE_AREAS.filter(a => !(c.share && c.share[a])),
    cyc = !cyOf(c); // the cycle can always be asked about: a coach cannot tell not tracked from not shared
  if (!off.length && !cyc) return toast(c.name.split(' ')[0] + ' already shares everything.');
  openSheet(
    `${sh('Ask ' + c.name.split(' ')[0] + ' to share more')}<div class="sheet-b"><p class="small">Choose what you would like to see. They are asked in their app and can say no; nothing changes unless they agree.</p>${off.map(a => `<button class="chk" data-act="cgPageOpen" data-area="${a}" aria-pressed="false"><span class="tb"></span><span><b>${SHARE_LABEL[a][0]}</b><small class="muted" style="display:block;font-weight:400">${SHARE_LABEL[a][1]}</small></span></button>`).join('')}${cyc ? `<button class="chk" data-act="cgPageOpen" data-area="cycle" aria-pressed="false"><span class="tb"></span><span><b>Cycle</b><small class="muted" style="display:block;font-weight:400">Where they are in their cycle and their period days, if they track it in Ember. They are asked quietly: you are not told what they answer or whether they track it, and you see it only if they share it</small></span></button>` : ''}<label class="f">Why, in a line<input class="inp" id="asWhy" maxlength="120" placeholder="So I can set your calories properly" autocomplete="off"></label></div><div class="sheet-f"><button class="btn" data-act="coAskShareGo">Ask</button></div>`,
    true,
  );
};
A.coAskShareGo = async () => {
  const c = getClient(CC),
    areas = [...document.querySelectorAll('.sheet .chk[data-area][aria-pressed="true"]')].map(el => el.dataset.area);
  if (!areas.length) return toast('Choose at least one.');
  const why = ($('#asWhy').value || '').trim().slice(0, 120),
    four = areas.filter(a => SHARE_AREAS.includes(a));
  // the cycle is asked about on its own: it has its own consent, and no answer comes back
  if (areas.includes('cycle') && !(await pushAssign(c.uid, 'cyask', { why }))) return;
  if (four.length && !(await pushAssign(c.uid, 'ask', { areas: four, why }))) return;
  cvLog(c.id, 'Asked to see ' + cgList(areas.map(a => (a === 'cycle' ? 'cycle' : SHARE_LABEL[a][0].toLowerCase()))));
  closeSheet();
  renderClient();
  toast('Asked. You will see it here if they agree.');
};
/* the client's side: the question, on Today with the other things from their coach */
function cgAskCard() {
  const a = P.offer && P.offer.ask;
  if (!hasCoach() || !a) return '';
  const areas = (a.areas || []).filter(x => SHARE_AREAS.includes(x) && !(CG.coach.share && CG.coach.share[x]));
  if (!areas.length) return '';
  return `<section class="card stack" style="border-color:var(--ember)" id="cgAsk"><div><div class="tiny muted">From your coach, ${esc(CG.coach.coach_name)}</div><h2>Share ${esc(cgList(areas.map(x => SHARE_LABEL[x][0].toLowerCase())))} too?</h2></div><p class="small">${a.why ? '"' + esc(a.why) + '" ' : ''}${areas
    .map(x => SHARE_LABEL[x][0] + ': ' + SHARE_LABEL[x][1].charAt(0).toLowerCase() + SHARE_LABEL[x][1].slice(1))
    .map(esc)
    .join(
      ' ',
    )} You can switch it off again at any time under ${setAt('coach')}.</p><div class="two"><button class="btn sm ember" data-act="cgAskYes">Share</button><button class="btn sm ghost" data-act="cgAskNo">Not now</button></div></section>`;
}
async function cgAskAnswer(yes) {
  const a = P.offer && P.offer.ask,
    l = CG.coach;
  if (!a || !l) return;
  if (yes) {
    const share = { ...l.share };
    for (const x of a.areas || []) if (SHARE_AREAS.includes(x)) share[x] = true;
    try {
      await (await cgApi()).setShare(l.id, share);
      l.share = share;
      CG.sent = '';
      CG.wkSent = {};
    } catch (e) {
      return toast(cgWhy(e));
    }
  }
  delete P.offer.ask;
  P.offerResp = { ...(P.offerResp || {}), ask: { v: a.v, yes: !!yes, d: today() } };
  saveProfile();
  lastPub = 0;
  cgPublish();
  render();
  toast(yes ? 'Shared with your coach.' : 'Left as it was. Your coach will see that.');
}
A.cgAskYes = () => cgAskAnswer(true);
A.cgAskNo = () => cgAskAnswer(false);

/* ---------- several clients at once ---------- */
function bulkBar() {
  const n = CD.sel.size;
  return n
    ? `<div class="bulk" id="cdBulk"><b>${n} selected</b><button class="btn sm ghost" data-act="bulkMsg">${ic('chat')} Message</button><button class="btn sm ghost" data-act="bulkTag">${ic('flag')} Tag</button><button class="btn sm ghost" data-act="bulkProg">${ic('dumbbell')} Programme</button>${trmCash() ? `<button class="btn sm ghost" data-act="bulkTerm">${ic('cal')} Term</button>` : ''}<button class="btn sm ghost" data-act="bulkArch">${ic('db')} Archive</button><button class="link" data-act="bulkClear">Clear</button></div>`
    : '';
}
const bulkIds = () => [...CD.sel].filter(id => getClient(id) && id !== 'me');
A.cdPick = ({ id }) => {
  if (CD.sel.has(id)) CD.sel.delete(id);
  else CD.sel.add(id);
  const b = $('#cdBulkAt');
  if (b) b.innerHTML = bulkBar();
};
A.cdPickAll = (_, el) => {
  const rows = cdRows().map(x => x.c.id);
  CD.sel = new Set(el.checked ? rows.filter(id => id !== 'me') : []);
  cdRedrawRows();
};
A.bulkClear = () => {
  CD.sel.clear();
  cdRedrawRows();
};
A.bulkTag = () => tagSheet(bulkIds());
A.bulkArch = () => {
  const ids = bulkIds();
  for (const id of ids) recOf(id).arch = true;
  saveCO();
  castAudSoon();
  CD.sel.clear();
  render();
  toast(ids.length + ' archived. They are kept, and out of your list and queue.');
};
A.bulkMsg = () => {
  const ids = bulkIds();
  if (!ids.length) return;
  openSheet(
    `${sh('Message ' + ids.length + ' client' + (ids.length === 1 ? '' : 's'))}<div class="sheet-b"><label class="f">Your message<textarea class="inp" id="bmT" rows="5" maxlength="2000" autocapitalize="sentences" placeholder="Hi {name}, a reminder that check-ins move to Sunday from this week."></textarea></label><p class="tiny muted">Each gets it in their own conversation with you; nobody sees who else received it. Write {name} and each client sees their own first name.</p></div><div class="sheet-f"><button class="btn ember" data-act="bulkMsgGo" id="bmGo">Send to ${ids.length}</button></div>`,
    true,
  );
};
A.bulkMsgGo = async () => {
  const text = ($('#bmT').value || '').trim();
  if (text.length < 2) return toast('Write the message first.');
  $('#bmGo').disabled = true;
  let sent = 0;
  const api = coachingOn() ? await cgApi() : null;
  for (const id of bulkIds()) {
    const c = getClient(id),
      body = text.replace(/\{name\}/gi, c.name.split(' ')[0]);
    try {
      if (c.kind === 'live' && c.link && api) await api.send(c.link, body);
      else {
        const r = recOf(id);
        r.thread = (r.thread || (c.kind === 'sample' ? threadOf(c) : legacyMsgs(r.msgs)))
          .concat([mkMsg('c', body)])
          .slice(-CHAT_MAX);
        r.seen = Date.now();
      }
      sent++;
    } catch (e) {}
  }
  saveCO();
  if (api) await cgMsgs();
  CD.sel.clear();
  closeSheet();
  render();
  toast(
    sent
      ? `Sent to ${sent} client${sent === 1 ? '' : 's'}.`
      : 'That did not send. Check your connection and try again.',
  );
};
A.bulkProg = () => {
  const ids = bulkIds();
  if (!ids.length) return;
  openSheet(
    `${sh('A programme for ' + ids.length + ' client' + (ids.length === 1 ? '' : 's'))}<div class="sheet-b"><div class="list">${Object.values(
      S.progs,
    )
      .concat(TEMPLATES)
      .map(
        p =>
          `<button class="res" data-act="bulkProgGo" data-id="${p.id}"><span class="n">${esc(p.n)}</span><span class="k muted small">${p.days.length} days</span><span class="s" style="white-space:normal">${esc(p.about || '')}</span></button>`,
      )
      .join(
        '',
      )}</div><p class="tiny muted">A client with their own account is asked before it replaces the programme they are on.</p></div>`,
    true,
  );
};
A.bulkProgGo = async ({ id }) => {
  const ids = bulkIds();
  closeSheet();
  for (const cid of ids) await assignItem(cid, 'prog', id);
  CD.sel.clear();
  render();
  toast('Sent to ' + ids.length + ' client' + (ids.length === 1 ? '' : 's') + '.');
};
/* add several clients from a list: a name a line, with an email if there is one */
A.cdMany = () =>
  openSheet(
    `${sh('Add several clients')}<div class="sheet-b"><label class="f">One client a line: a name, then an email if you have it<textarea class="inp" id="cmyT" rows="8" placeholder="Aoife Brennan, aoife@example.com\nConor Walsh"></textarea></label><p class="tiny muted">Paste from a spreadsheet: a comma or a tab between the name and the email works. ${coachingOn() ? 'With an email, an invitation is waiting for that person when they sign in to Ember with that address, and they choose what to share. Ember does not email them for you yet, so tell them to sign up. Without an email' : 'Each'} is added as a client you track yourself.</p></div><div class="sheet-f"><button class="btn" data-act="cdManyGo" id="cmyGo">Add them</button></div>`,
    true,
  );
A.cdManyGo = async () => {
  const list = readClients(pastedRows($('#cmyT').value)).clients.slice(0, 100);
  if (!list.length) return toast('Add at least one name.');
  $('#cmyGo').disabled = true;
  const r = await addClients(list);
  closeSheet();
  render();
  toast(addedWords(r));
};
/* bring clients in: with an email (and an account) an invitation waits for them; without, a client the coach
   tracks themselves. Used by "Add several clients" and by Moving to Ember. */
async function addClients(list, from = '') {
  let invited = 0,
    added = 0,
    failed = 0;
  const api = coachingOn() ? await cgApi() : null,
    me = P.coachName || 'Your coach';
  for (const p of list) {
    const name = String(p.name || '').slice(0, 40),
      mail = String(p.email || '').toLowerCase(),
      more = broughtMore(p, from);
    if (!name) continue;
    if (api && mail) {
      try {
        const inv = await api.invite(me, name, mail);
        // their phone, note and status wait with the invitation in the coach's own record, and move onto the
        // client when they accept (cgBroughtApply): none of it is sent to the client or the server
        if (inv && inv.id && Object.keys(more).length) CO.invMore = { ...(CO.invMore || {}), [inv.id]: more };
        invited++;
      } catch (e) {
        failed++;
      }
      continue;
    }
    const id = 'm' + newId();
    CO.clients[id] = {
      id,
      kind: 'manual',
      name,
      goal: '',
      since: today(),
      pf: {},
      prog: null,
      progAt: 0,
      rehab: null,
      tasks: ['train', 'protein'],
      t: null,
      notes: [],
      msgs: [],
      wts: [],
      sess: [],
      checks: [],
      lifts: {},
      st: { upd: today(), logged7: null },
      ev: [{ d: today(), k: 'user', s: from ? 'Brought over from ' + from : 'Joined' }],
      ...(from ? { from } : {}),
      ...(mail ? { email: mail } : {}),
    };
    broughtPut(CO.clients[id], more);
    // someone the other app had as paused or no longer a client comes in archived: kept, and out of the desk
    if (p.old) CO.clients[id].arch = true;
    added++;
  }
  saveCO();
  if (invited) await cgLoad(true);
  return { invited, added, failed };
}
/* what else a row of a client list held: a phone number, the coach's note, the status as the other app wrote it */
function broughtMore(p, from) {
  const ph = String(p.phone || '').slice(0, 30),
    note = String(p.notes || '').slice(0, 1000),
    was = String(p.status || '').slice(0, 30);
  return {
    ...(ph ? { ph } : {}),
    ...(note ? { note } : {}),
    ...(was ? { was } : {}),
    ...((ph || note || was) && from ? { from } : {}),
  };
}
/* laid into the coach's own record of that client; a phone number the coach already typed is left alone */
function broughtPut(rec, more) {
  if (!rec || !more) return;
  if (more.ph && !rec.ph) rec.ph = more.ph;
  if (more.was) {
    rec.was = more.was;
    rec.wasIn = more.from || '';
  }
  if (more.note) {
    rec.notes = rec.notes || [];
    rec.notes.unshift({ t: 'Brought over' + (more.from ? ' from ' + more.from : '') + ': ' + more.note, d: today() });
  }
  // the change record of a client tracked by hand; a client with an account has none of the coach's own
  if (more.was && Array.isArray(rec.ev)) {
    rec.ev.push({ d: today(), k: 'user', s: (more.from ? 'In ' + more.from : 'In the file') + ': ' + more.was });
  }
}
/* an invitation accepted: what was brought over with it moves onto the client, once */
function cgBroughtApply(linked, all) {
  const own = CO.invMore;
  if (!own || !Object.keys(own).length) return;
  let any = false;
  const live = new Set((all || linked).map(l => l.id));
  for (const l of linked) {
    if (!own[l.id] || !l.client_id || l.status === 'invited') continue;
    broughtPut(recOf('u:' + l.client_id), own[l.id]);
    delete own[l.id];
    any = true;
  }
  // an invitation taken back leaves nothing behind
  for (const id of Object.keys(own))
    if (!live.has(id)) {
      delete own[id];
      any = true;
    }
  if (any) saveCO();
}
const addedWords = r =>
  [
    r.invited ? r.invited + ' invited' : '',
    r.added ? r.added + ' added' : '',
    r.failed ? r.failed + ' could not be invited' : '',
  ]
    .filter(Boolean)
    .join(', ') || 'Nothing was added.';

/* ---------- one inbox: every conversation, on a computer ---------- */
const MX = { cid: '', draft: {}, live: false, fast: 0 };
function mxThreads() {
  return clientList()
    .filter(c => c.kind !== 'me' && !coArchived(c))
    .map(c => ({ c, th: threadOf(c), n: unreadFrom(c) }))
    .sort(
      (a, b) =>
        (b.n > 0) - (a.n > 0) ||
        (b.th.length ? b.th[b.th.length - 1].ts : 0) - (a.th.length ? a.th[a.th.length - 1].ts : 0),
    );
}
function mxStop() {
  if (!MX.live) return;
  clearInterval(MX.fast);
  MX.live = false;
  if (CH && CH.pane && !CH.panel) CH = null;
}
function coMessagesDesk() {
  const rows = mxThreads(),
    cur = rows.find(x => x.c.id === MX.cid) || rows[0],
    c = cur && cur.c;
  if (c) MX.cid = c.id;
  setTimeout(mxMount, 0);
  const list = rows
    .map(({ c: x, th, n }) => {
      const m = msgTop(x, th, n);
      return `<button class="mx-t" data-act="mxOpen" data-id="${x.id}" aria-current="${c && x.id === c.id}"><span class="av sm">${esc(initials(x.name))}</span><span class="grow" style="min-width:0"><span class="row" style="gap:6px"><b class="ell">${esc(x.name)}</b>${m ? `<span class="tiny muted" style="margin-left:auto;white-space:nowrap">${niceDate(dkey(new Date(m.ts)))}</span>` : ''}</span><span class="small ${n ? '' : 'muted'} ell" style="display:block">${m ? esc((m.f === 'c' ? 'You: ' : '') + m.t) : 'No messages yet'}</span></span>${n ? `<span class="pill bad">${n}</span>` : ''}</button>`;
    })
    .join('');
  const open = mxDetOpen();
  return `${cdHead('Messages', rows.filter(x => x.n).length + ' unread', mxCog())}
  <div class="mx${c && !open ? ' fold' : ''}">${rows.length ? `<div class="mx-l card" data-tour="msgs.list">${list}</div><div class="mx-c card" id="mxConv" data-tour="msgs.reply"></div>${c ? (open ? mxSide(c) : mxBar(c)) : ''}` : `<section class="card"><p class="empty">Conversations with your clients show here once you have a client.</p>${smpOffer()}</section>`}</div>`;
}
/* one cog for how messages work: notifications, when you reply, saved replies */
const mxCog = () =>
  `<button class="btn sm ghost" data-act="mxSet" data-tour="msgs.set" aria-label="Message settings">${ic('sliders')} Settings</button>`;
A.mxSet = () => {
  const on = coachingOn(),
    body = stGroup('', [
      pushAcct()
        ? stLink('mxSetNotif', 'Notifications', 'When a client messages you, and everything else', pushLine())
        : on &&
          (notifyCan()
            ? stRowHtml(
                'Notifications on this computer',
                'While Ember is open in a tab, a new message shows who wrote and the first line',
                stSwitch('mxNotify', notifyOn(), 'Notifications on this computer'),
              )
            : stRowHtml('Notifications', 'Not available in this browser', '')),
      stLink(
        'coHours',
        'When you reply',
        'Shown to clients at the top of your conversation',
        esc(CO.hours ? 'Set' : 'Not set'),
      ),
      stLink(
        'snips',
        'Saved replies',
        'Lines you send often, a tap away when you reply',
        String((CO.snips || []).length),
      ),
    ]);
  openSheet(
    `${sh('Message settings')}<div class="sheet-b stack" id="mxSetB">${body}<button class="link" data-act="mxSetAll" style="align-self:flex-start">All of Messages and calls in Settings</button></div>`,
  );
};
A.mxNotify = async () => {
  await A.chNotify(null, null);
  closeSheet();
  A.mxSet();
};
A.mxSetNotif = () => {
  closeSheet();
  A.stOpen({ sec: 'notif' });
};
A.mxSetAll = () => {
  closeSheet();
  A.stOpen({ sec: 'msg' });
};

/* ---------- the client beside the conversation: folded to a bar until asked for, remembered on this computer ---------- */
const mxDetOpen = () => !!LS.get('ember:mxDet');
A.mxDet = ({ ask } = {}) => {
  LS.set('ember:mxDet', mxDetOpen() ? 0 : 1);
  render();
  if (ask && mxDetOpen()) setTimeout(() => $('#mxQ') && $('#mxQ').focus(), 0);
};
const mxBar = c =>
  `<div class="mx-bar card" data-tour="msgs.details"><button class="icon-btn" data-act="mxDet" aria-label="Open details on ${esc(c.name)}" title="Details">${ic('chev-l')}</button>${AI.sample ? `<button class="icon-btn" data-act="mxDet" data-ask="1" aria-label="Ask Ember AI about ${esc(c.name)}" title="Ask Ember AI">${ic('spark')}</button>` : ''}<button class="mx-bar-t" data-act="mxDet">Details</button></div>`;
function mxSide(c) {
  const al = alertsFor(c.st, c),
    pin = coMeta(c.id).pin;
  return `<div class="mx-s stack" data-tour="msgs.details"><section class="card stack"><div class="between"><h2 class="ell">${esc(c.name)}</h2><span class="row" style="gap:4px;flex:none"><button class="link" data-act="coClient" data-id="${c.id}">Open</button><button class="icon-btn" data-act="mxDet" aria-label="Fold details away" title="Fold away">${ic('chev-r')}</button></span></div><div class="row" style="flex-wrap:wrap;gap:6px">${kindPill(c)}${engPill(c)}${tagPills(c)}</div>${al.length ? `<p class="small" style="color:var(--bad)">${esc(al.join(' · '))}</p>` : ''}${pin ? `<p class="small" style="white-space:pre-wrap">${esc(pin)}</p>` : ''}</section>${mxAskCard(c)}${cvWeekTiles(c, cvData(c))}</div>`;
}

/* ---------- Ask Ember AI about this client: told what Brief me is told, and the coach's question ---------- */
const MXA = {}; // answers this visit, by client; never stored
function mxAskCard(c) {
  if (!AI.sample) return '';
  const first = c.name.split(' ')[0],
    qa = MXA[c.id] || [];
  return `<section class="card stack mx-ask" data-tour="msgs.ask"><h2>Ask Ember AI</h2><div class="row" style="gap:6px"><input class="inp grow" id="mxQ" maxlength="300" placeholder="Ask anything about ${esc(first)}" autocomplete="off" aria-label="Your question about ${esc(first)}"><button class="btn sm" data-act="mxAsk" id="mxAskGo">Ask</button></div>${
    qa.length
      ? qa
          .slice()
          .reverse()
          .map(
            (x, i) =>
              `<div class="mx-qa"><p class="small muted">${esc(x.q)}</p>${x.busy ? `<div class="busy"><div class="spinner"></div>Reading the last weeks</div>` : x.err ? `<p class="small" style="color:var(--bad)">${esc(x.err)}</p>` : `<p class="small">${esc(x.a)}</p>${x.r ? `<button class="link" data-act="mxAskUse" data-i="${qa.length - 1 - i}" style="align-self:flex-start">Put a reply in the box</button>` : ''}`}</div>`,
          )
          .join('')
      : `<p class="tiny muted">Ember AI reads what Brief me reads: the figures ${esc(first)} shares that Ember itself recorded, your notes and their last check-in. Never steps, sleep or recovery from a watch.</p>`
  }${qa.length ? `<p class="tiny muted">It can be wrong: a prompt for your own reading. A reply goes into the box for you to change and send.</p>` : ''}</section>`;
}
A.mxAsk = async () => {
  const c = getClient(MX.cid),
    inp = $('#mxQ'),
    question = String((inp && inp.value) || '')
      .trim()
      .slice(0, 300);
  if (!c || !question) return;
  if (!AI.sample) return toast('Asking needs Ember AI, which is not available in this view.');
  const qa = (MXA[c.id] = (MXA[c.id] || []).slice(-5)),
    x = { q: question, busy: true };
  qa.push(x);
  if (inp) inp.value = '';
  mxAskDraw(c);
  try {
    const r = await AI.sample.json(['client_ask', { ...clientAiVars(c), question, tone: coTone() }], { cache: false });
    x.a = String((r && r.answer) || '').slice(0, 900);
    x.r = String((r && r.reply) || '').slice(0, 900);
    if (!x.a) throw { code: 'bad_reply' };
  } catch (e) {
    x.err = aiError(e);
  }
  x.busy = false;
  mxAskDraw(c);
};
/* only the card is drawn again, so the conversation and anything being typed beside it stay as they are */
function mxAskDraw(c) {
  const el = $('.mx-ask');
  if (!el || S.tab !== 'msgs' || MX.cid !== c.id) return;
  el.outerHTML = mxAskCard(c);
  mxAskKeys();
}
function mxAskKeys() {
  const q = $('#mxQ');
  if (q)
    q.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        A.mxAsk();
      }
    });
}
A.mxAskUse = ({ i }) => {
  const x = (MXA[MX.cid] || [])[+i],
    box = $('#chT');
  if (!x || !x.r || !box) return;
  box.value = box.value.trim() ? box.value.replace(/\s*$/, '\n\n') + x.r : x.r;
  MX.draft[MX.cid] = box.value;
  box.dispatchEvent(new Event('input'));
  box.focus();
};
/* every conversation on a phone: who wrote last and what, unread first; a tap opens it */
function coMessagesPhone() {
  const rows = mxThreads(),
    un = rows.filter(x => x.n).length;
  return `<div class="between"><h2 class="sec-h" style="font-size:22px">Messages</h2><span class="muted small">${un ? un + ' unread' : 'All read'}</span></div>
    <div class="row" style="gap:18px;flex-wrap:wrap">${coachingOn() ? `<button class="link" data-act="coAll">Message everyone</button>` : ''}<button class="link" data-act="mxSet" data-tour="msgs.set">${ic('sliders')} Settings</button></div>
    ${
      rows.length
        ? `<section class="card" style="padding:4px 14px" id="mxPhone" data-tour="msgs.list">${rows
            .map(({ c, th, n }) => {
              const m = msgTop(c, th, n);
              return `<button class="crow" data-act="chat" data-id="${c.id}"><span class="av">${esc(initials(c.name))}</span><span class="grow" style="min-width:0"><span class="row" style="gap:6px"><b class="ell">${esc(c.name)}</b>${c.kind === 'sample' || c.self ? kindPill(c) : ''}<span class="tiny muted" style="margin-left:auto;flex:none">${m ? (dkey(new Date(m.ts)) === today() ? hm(m.ts) : shortDate(dkey(new Date(m.ts)))) : ''}</span></span><span class="row" style="gap:6px"><span class="small ${n ? '' : 'muted'} ell grow" style="${n ? 'font-weight:600' : ''}">${m ? esc((m.f === 'c' ? 'You: ' : '') + m.t) : 'No messages yet'}</span>${n ? `<b class="tab-n" style="position:static">${n}</b>` : ''}</span></span></button>`;
            })
            .join('')}</section>`
        : `<p class="empty">No clients yet. Invite one from the Clients tab and your conversation with them starts here.</p>${smpOffer()}`
    }`;
}
/* the conversation is drawn into the middle pane after the page is; what was being typed is kept */
function mxMount() {
  const box = $('#mxConv'),
    c = getClient(MX.cid);
  if (!box || !c || S.tab !== 'msgs') return;
  CH = { side: 'coach', cid: c.id, as: 'c', pane: true };
  box.innerHTML = chatInner(true, c, true);
  SEG.chatAs = v => {
    CH.as = v;
    $('#chT').placeholder = v === 'u' ? 'Type what they said' : 'Write a message';
  };
  const t = $('#chT');
  t.value = MX.draft[c.id] || '';
  t.addEventListener('input', () => (MX.draft[c.id] = t.value));
  if (!MX.live) {
    MX.live = true;
    MX.fast = coachingOn() ? setInterval(chTick, 2000) : 0;
  }
  mxAskKeys();
  chatSeen();
  renderChat();
}
A.mxOpen = ({ id }) => {
  MX.cid = id;
  render();
};

/* ---------- the command bar: find a client, go somewhere, do something ---------- */
const CK = { open: false, i: 0, items: [] };
const CK_GO = [
  ['home', 'Dashboard', 'home'],
  ['clients', 'Clients', 'users'],
  ['inbox', 'Check-ins', 'edit'],
  ['msgs', 'Messages', 'chat'],
  ['ccal', 'Calendar: every client’s days', 'cal'],
  ['library', 'Library', 'book'],
  ['forms', 'Forms', 'pen'],
  ['ltrain', 'Training: programmes, workouts, exercises', 'dumbbell'],
  ['learn', 'Learning: phases and the vault', 'book'],
  ['vault', 'Vault', 'db'],
  ['casts', 'Broadcasts', 'send'],
  ['pkgs', 'Phases', 'cal'],
  ['community', 'Community overview: who is waiting on you in your groups', 'grid'],
  ['groups', 'Group chats', 'users'],
  ['journeys', 'Journeys', 'flag'],
  ['hbs', 'Habits', 'check'],
  ['biz', 'Sales: leads, pipeline, follow-ups', 'flag'],
  ['mkt', 'Marketing: your page, links and sources, email campaigns, contacts', 'flag'],
  ['money', 'Money: who is paying, income', 'chart'],
  ['team', 'Team: your coaches and their clients', 'users'],
  ['recipes', 'Recipes and menus', 'fork'],
  ['feed', 'Activity', 'pulse'],
  ['ai', 'Ember AI: ask, today’s allowance, what it knows about you', 'spark'],
  ['settings', 'Settings', 'sliders'],
];
/* the names the side bar of the eight areas gives (08vz-areas.js); the older words above still find them */
const CK_AREA = {
  home: 'Coach Command',
  community: 'Community: overview, needs you, set up',
  journeys: 'Community: challenges',
  groups: 'Community: group chats',
  biz: 'Sales: enquiries, leads, your business',
};
const CK_DO = [
  ['coAdd', 'Add a client', 'plus'],
  ['mhSources', 'Links and sources: which place brings people', 'chart'],
  ['mcPlan', 'Content plan: what to post this week', 'edit'],
  ['cdMany', 'Add several clients', 'plus'],
  ['mvOpen', 'Move clients from another app', 'swap'],
  ['ctxOpen', 'Set up from what you already use (your forms, guides, links)', 'upload'],
  ['mvProgs', 'Bring programmes from another app', 'swap'],
  ['lbNewProg', 'Write a programme', 'dumbbell'],
  ['lbNewWo', 'Write a workout', 'dumbbell'],
  ['cgInvite', 'Invite a client', 'link'],
  ['cfNew', 'Write a new form', 'pen'],
  ['coVault', 'Vault', 'db'],
  ['ktNewRecipe', 'Write a recipe', 'fork'],
  ['ktUpload', 'Upload a file', 'upload'],
  ['pkgNew', 'Build a package', 'cal'],
  ['vidUpload', 'Upload a video', 'upload'],
  ['cgPage', 'Your page', 'flag'],
  ['pbOpen', 'Build a programme by body part', 'bolt'],
  ['exLibrary', 'Exercise library', 'search'],
  ['progNew', 'Write a programme', 'edit'],
  ['progAI', 'Build a programme with Ember AI', 'spark'],
  ['bell', 'Notifications', 'bell'],
  ['coLeads', 'Enquiries and leads', 'users'],
  ['coSlots', 'Times you are free for calls', 'clock'],
  ['coExport', 'Export your work', 'book'],
  ['coRules', 'Automations', 'bolt'],
  ['grNew', 'New group chat', 'users'],
  ['jrNew', 'New journey', 'flag'],
  ['snips', 'Saved replies', 'book'],
  ['coHours', 'When you reply', 'clock'],
  ['coToneEdit', 'How you write', 'pen'],
  ['askOpen', 'Ask Ember AI', 'spark'],
  ['feedback', 'Report a problem or an idea to Ember', 'flag'],
  ['memOpen', 'What Ember AI knows about you', 'spark'],
  ['ckKeys', 'Keyboard shortcuts', 'bolt'],
  ['tuOpen', 'Take the tour', 'flag'],
  ['csShow', 'Show Get set up on Coach Command', 'check'],
];
function ckFind(q) {
  if (!isCoach()) return ckFindMe(q);
  const s = q.trim().toLowerCase(),
    out = [],
    cs = clientList().filter(c => c.kind !== 'me'),
    ask = guided() && askOn(),
    // with an account, the words are sent to one place by rules (askRoute in ask.js); a name typed is a search
    to = ask && AI.sample ? ckAskTo(q) : '',
    asks =
      !ask &&
      AI.sample &&
      s.length > 8 &&
      (/^(who|whose|which|show|find|list|anyone|clients)\b/.test(s) || /\?$/.test(s)),
    verb = /^(message|msg|text|write to|chat with)\s+/.exec(s),
    name = verb ? s.slice(verb[0].length) : s;
  // a question about the whole list goes to Ember AI, which answers with a filter the app applies itself
  if (asks)
    out.push({ icon: 'spark', t: 'Ask: ' + q.trim().slice(0, 70), s: 'Ember AI', act: 'coAsk', d: { q: q.trim() } });
  if (to) out.push({ icon: 'spark', t: 'Ask: ' + q.trim().slice(0, 70), s: to, act: 'askOpen', d: { q: q.trim() } });
  for (const c of cs) {
    if (name && !c.name.toLowerCase().includes(name) && !coTagsOf(c).some(t => t.toLowerCase().includes(name)))
      continue;
    if (verb) out.push({ icon: 'chat', t: 'Message ' + c.name, s: '', act: 'chat', d: { id: c.id } });
    else {
      out.push({
        icon: 'user',
        t: c.name,
        s: coArchived(c) ? 'Archived' : c.st.progN || 'Client',
        act: 'coClient',
        d: { id: c.id },
      });
      if (s.length > 1) out.push({ icon: 'chat', t: 'Message ' + c.name, s: '', act: 'chat', d: { id: c.id } });
    }
  }
  if (!verb) {
    for (const [tab, l, icon] of CK_GO)
      if (
        !(tab === 'feed' && guided()) &&
        !(tab === 'ccal' && !guided()) &&
        (tab !== 'team' || teamOn()) &&
        (tab !== 'community' || (guided() && areaOn('community'))) &&
        (tab !== 'ai' || (guided() && areaOn('ai'))) &&
        (!['mkt', 'money'].includes(tab) || (guided() && areaOn(tab))) &&
        (!s || l.toLowerCase().includes(s) || (guided() && (CK_AREA[tab] || '').toLowerCase().includes(s))) &&
        (coachingOn() || !['inbox', 'vault', 'casts', 'recipes', 'pkgs', 'learn'].includes(tab))
      )
        out.push({
          icon,
          t: (guided() && CK_AREA[tab]) || l,
          s: 'Go to',
          act: 'tab',
          d: { tab },
        });
    for (const [act, l, icon] of CK_DO)
      if (
        (act !== 'bell' || guided()) &&
        (act !== 'askOpen' || (guided() && askOn() && AI.sample)) &&
        (act !== 'feedback' || feedbackOn()) &&
        (act !== 'memOpen' || (guided() && memOn())) &&
        (act !== 'csShow' || (CO.setupHide && csSetupLeft())) &&
        (!s || l.toLowerCase().includes(s)) &&
        (coachingOn() ||
          !/^(cgInvite|coAll|cfNew|coVault|coMenu|ktNewRecipe|ktUpload|cgPage|coSlots|pkgNew|vidUpload|grNew)$/.test(
            act,
          ))
      )
        out.push({ icon, t: l, s: 'Do', act, d: {} });
    // what the coach wrote: notes, and what was said in a conversation
    if (s.length > 2)
      for (const c of cs) {
        const n = (c.notes || []).find(x => x.t.toLowerCase().includes(s));
        if (n)
          out.push({
            icon: 'pen',
            t: n.t.slice(0, 70),
            s: 'Note on ' + c.name,
            act: 'coClientAt',
            d: { id: c.id, t: 'notes' },
          });
        const m = threadOf(c)
          .reverse()
          .find(x => x.t.toLowerCase().includes(s));
        if (m)
          out.push({
            icon: 'chat',
            t: m.t.slice(0, 70),
            s: (m.f === 'c' ? 'You to ' : 'From ') + c.name,
            act: 'chat',
            d: { id: c.id },
          });
      }
  }
  // nothing typed yet: where to go first, then a few clients, then what can be done
  if (!s)
    return out
      .filter(x => x.act === 'tab')
      .concat(
        out.filter(x => x.act === 'coClient').slice(0, 5),
        out.filter(x => x.s === 'Do'),
      )
      .slice(0, 16);
  return out.slice(0, 12);
}
/* what the command bar says a question will do, before Enter sends it: '' when the words are a search */
function ckAskTo(q) {
  const at = askCtx(),
    { c, l } = askWho(at),
    r = askRoute(q, { client: c ? c.name : '', lead: l ? l.first : '', sales: askSales(), seat: askSeat() }).to;
  return r === 'none' || r === 'open'
    ? ''
    : {
        help: 'Ember AI, from Ember’s notes',
        build: 'Ember AI, in the builder',
        client: 'Ember AI, about ' + (c ? c.name.split(' ')[0] : 'them'),
        lead: 'Ember AI, about ' + (l ? l.first : 'them'),
        clients: 'Ember AI, across your clients',
        leads: 'Ember AI, across your pipeline',
        figures: 'Ember AI',
      }[r] || '';
}
function ckDraw() {
  const box = $('#ckList');
  if (!box) return;
  CK.items = ckFind($('#ckQ').value);
  CK.i = clamp(CK.i, 0, Math.max(0, CK.items.length - 1));
  box.innerHTML = CK.items.length
    ? CK.items
        .map(
          (x, i) =>
            `<button class="ck-i" data-act="ckRun" data-i="${i}" aria-selected="${i === CK.i}">${ic(x.icon)}<span class="grow ell">${esc(x.t)}</span><span class="tiny muted">${esc(x.s)}</span></button>`,
        )
        .join('')
    : `<p class="empty">Nothing matches that.</p>`;
}
function ckClose() {
  const el = $('#cmdk');
  if (el) el.remove();
  CK.open = false;
}
A.cmdk = () => {
  if (CK.open) return ckClose();
  if (!isCoach() && !meDesk()) return;
  CK.open = true;
  CK.i = 0;
  const el = document.createElement('div');
  el.id = 'cmdk';
  el.className = 'cmdk';
  el.innerHTML = `<div class="cmdk-b" role="dialog" aria-label="Search and commands"><div class="cmdk-q">${ic('search')}<input id="ckQ" class="inp" placeholder="${isCoach() ? (guided() ? 'Find a client, go somewhere, or ask Ember AI anything' : 'Find a client, go somewhere, or ask: who has missed protein this week?') : 'Find a food, go somewhere, or do something'}" autocomplete="off" aria-label="Search"></div><div id="ckList" class="cmdk-l"></div><div class="cmdk-f tiny muted"><span><kbd>↑</kbd><kbd>↓</kbd> to move</span><span><kbd>Enter</kbd> to open</span><span><kbd>Esc</kbd> to close</span></div></div>`;
  document.body.appendChild(el);
  el.addEventListener('mousedown', e => e.target === el && ckClose());
  const q = $('#ckQ');
  q.addEventListener('input', () => {
    CK.i = 0;
    ckDraw();
  });
  q.focus();
  ckDraw();
};
A.ckRun = ({ i }) => {
  const x = CK.items[+i];
  ckClose();
  if (x && A[x.act]) A[x.act](x.d);
};
A.ckKeys = () =>
  openSheet(
    `${sh('Keyboard shortcuts')}<div class="sheet-b"><table class="mini keys">${[
      ['Ctrl K, or /', 'Search and commands'],
      ['G then D', 'Coach Command'],
      ['G then C', 'Clients'],
      ['G then I', 'Check-ins'],
      ['G then M', 'Messages'],
      ['G then L', 'Library'],
      ['T, W and N', 'Today, This week and Numbers, on Coach Command'],
      ['J and K', 'Next and previous client, with a client open'],
      ['M', 'Message the client who is open'],
      ['Esc', 'Close what is open'],
      ['?', 'This list'],
    ]
      .map(([k, l]) => `<tr><td><kbd>${k}</kbd></td><td>${l}</td></tr>`)
      .join('')}</table><p class="tiny muted">On a Mac, Cmd K works as well as Ctrl K.</p></div>`,
  );
let ckG = 0;
document.addEventListener(
  'keydown',
  e => {
    if (!S.ready || isNative() || !(isCoach() || meDesk())) return;
    const k = e.key,
      el = /** @type {HTMLElement} */ (e.target),
      typing = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable;
    if ((e.metaKey || e.ctrlKey) && k.toLowerCase() === 'k') {
      e.preventDefault();
      return A.cmdk();
    }
    if (CK.open) {
      if (k === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        return ckClose();
      }
      if (k === 'ArrowDown' || k === 'ArrowUp') {
        e.preventDefault();
        CK.i = clamp(CK.i + (k === 'ArrowDown' ? 1 : -1), 0, Math.max(0, CK.items.length - 1));
        ckDraw();
        const on = $('#ckList [aria-selected="true"]');
        if (on) on.scrollIntoView({ block: 'nearest' });
        return;
      }
      if (k === 'Enter') {
        e.preventDefault();
        return A.ckRun({ i: CK.i });
      }
      return;
    }
    if (!isCoach()) {
      // an everyday user on a computer: the search, and nothing else on the keyboard
      if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && k === '/' && !sheets.length) {
        e.preventDefault();
        A.cmdk();
      }
      return;
    }
    if (typing || e.metaKey || e.ctrlKey || e.altKey || !coDesk()) return;
    if (k === '/') {
      e.preventDefault();
      return A.cmdk();
    }
    if (k === '?') return void (!sheets.some(s => s.querySelector('.keys')) && A.ckKeys());
    const open = !!$('#ccBody');
    if (Date.now() - ckG < 1200) {
      ckG = 0;
      const tab = { d: 'home', c: 'clients', i: 'inbox', m: 'msgs', l: 'library', a: 'feed' }[k.toLowerCase()];
      if (tab === 'feed' && guided()) return void A.bell();
      if (tab && (tab !== 'inbox' || coachingOn())) {
        closeAll();
        A.tab({ tab });
      }
      return;
    }
    if (k.toLowerCase() === 'g' && !sheets.some(s => !s.classList.contains('pg'))) return void (ckG = Date.now());
    if (open && sheets.length === 1 && (k === 'j' || k === 'k')) {
      if (ckrKeysOn()) return; // a check-in is open in the panel: J and K move between check-ins (08vw-review.js)
      const ids = cdRows().map(x => x.c.id),
        at = ids.indexOf(CC),
        next = ids[at + (k === 'j' ? 1 : -1)];
      if (next) guided() ? swGo(next) : A.coClient({ id: next }); // the section open stays open (08vq-clienthub.js)
      return;
    }
    if (open && sheets.length === 1 && k === 'm') {
      e.preventDefault();
      A.chat({ id: CC });
    }
  },
  true,
);
