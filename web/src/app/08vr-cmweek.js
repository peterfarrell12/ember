/* ================= Coach Command: Today at a glance, This week, where the figures come from =================
   The research of 17 December 2026 ("Coach Command: research and the feature set",
   https://claude.ai/artifact/5zyRifzshwJLHa97DB81dg) found Command aimed at the right job and drawn in the wrong
   order, with no week. This file holds the parts it added; the rules are in cmweek.js and command.js (lightWhy),
   and the page is still put together in 08vq-dash.js.

   - Command is three views on one switch (cmHalf in 08vr-bizcmd.js): Today, This week and Numbers.
   - Today at a glance (cmGlance): five counts, each opening its list, each drawn only where something counts it.
   - This week (cmWeekView): the weekly review on one screen. Last week's one improvement and whether it was done,
     the coaching week and the business week against the week before, who moved, what is coming, one improvement to
     write and Mark the week reviewed. From the review day (Friday until the coach chooses) it waits in Needs you.
   - Who moved: each client's light by week (CO.cmSnap: ids and one letter, eight weeks), taken when Command is drawn.
   - Where the figures come from (cmSourcesCard): each area that feeds Command, whether it counts, and its one step.

   The rules that hold: the review and the light history are the coach's own record, never sent to a client, Ember
   AI, a widget or a notification; a sample client is marked Sample; no amount of money is drawn inside the phone
   apps; a figure Ember cannot count is not drawn, and the reason is said once. Only with an account. */

const CMW = { t: 0 };
const cmWk = () => cmWeekKey(today());
const cmRevs = () => revClean(CO.cmRev);
const cmRevDay = () => revDayClean(CO.cmRevDay);
function cmRevPut(wk, part) {
  const all = cmRevs(),
    was = all[wk] || { imp: '', did: '', at: 0 };
  CO.cmRev = revClean({ ...all, [wk]: { ...was, ...part } });
  saveCO();
}

/* ---------- who moved: the lights kept by week ---------- */
/* taken each time Command is drawn; written only when a light changed */
function cmSnapTake(infos) {
  if (DEMO) return;
  const lights = {};
  for (const x of infos) if (x.light && x.c.kind !== 'me') lights[x.c.id] = x.light;
  const got = snapPut(CO.cmSnap, cmWk(), lights);
  if (!got.changed) return;
  CO.cmSnap = got.snap;
  saveCO();
}
/* this week's moves, for clients still on the board */
const cmMoved = () => movedThisWeek(CO.cmSnap, cmWk()).filter(m => getClient(m.id));
const cmWasOf = id => {
  const m = cmMoved().find(x => x.id === id);
  return m ? m.from : '';
};
const cmLightName = k => (LIGHTS.find(l => l[0] === k) || ['', ''])[1];

/* ---------- where the figures come from ---------- */
function cmSourcesRows() {
  const real = dhClients().filter(c => c.kind !== 'sample' && c.kind !== 'me' && !c.self && !c.paused),
    ckSet = real.filter(c => {
      const f = coMeta(c.id).ck;
      return f && f.qs && f.qs.length;
    }).length,
    r = periodRange('tw', today()),
    got = BK.sf && BK.sf[r.from + '|' + r.to],
    asked = coachingOn() && !DEMO,
    state = has => (!asked ? '' : !got ? 'wait' : has ? 'on' : 'off'),
    // eslint-disable-next-line no-undef
    live = typeof MH === 'object' && MH.live ? MH.live.page || '' : '';
  // asked for here as well as on Numbers and Marketing, so the line under the glance is right on a fresh Today
  if (asked && !got) bkSalesAsk(r.from + '|' + r.to, r);
  // eslint-disable-next-line no-undef
  if (asked && typeof MH === 'object' && MH.live === undefined && !MH.loading && typeof mhLoad === 'function')
    // eslint-disable-next-line no-undef
    setTimeout(() => mhLoad().then(() => S.tab === 'home' && drawSoon(() => S.tab === 'home')), 0);
  return cmSources({
    clients: real.length,
    samples: dhClients().filter(c => c.kind === 'sample').length,
    ckSet,
    sales: state(got && got.row),
    // Money counts only once it has given a figure: an empty answer is nothing typed in yet
    money: state(got && Array.isArray(got.money) && got.money.some(m => m && m.value != null)),
    mkt: live,
    native: isNative(),
  });
}
A.cmSrcGo = ({ k }) => {
  if (k === 'clients') {
    if (!dhClients().some(c => c.kind !== 'sample' && c.kind !== 'me')) return A.coAdd();
    A.tab({ tab: 'inbox' });
    return A.ckqSched && A.ckqSched();
  }
  if (k === 'sales') return typeof A.slSetup === 'function' ? A.slSetup() : A.tab({ tab: 'biz' });
  if (k === 'money') return A.mnOpen();
  if (k === 'mkt') return typeof A.mkOpen === 'function' ? A.mkOpen({}) : A.tab({ tab: 'mkt' });
};
function cmSourcesCard() {
  const rows = cmSourcesRows();
  return `<section class="card cmw-src" id="cmSources"><div class="between"><h2>Where these figures come from</h2></div><p class="tiny muted">Command counts what Ember already holds. An area that is not set up is not counted, and its figures are left out rather than shown as nought.</p>${rows
    .map(
      r =>
        `<div class="cmw-sr" data-src="${r.k}"><i class="cmw-sd${r.on ? ' on' : ''}" aria-hidden="true"></i><span class="grow"><b>${esc(r.name)}</b><span class="small muted" style="display:block">${esc(r.line)}</span></span>${
          r.go
            ? `<button class="btn sm ghost" data-act="cmSrcGo" data-k="${r.k}">${esc(r.go)}</button>`
            : `<span class="pill good">Counted</span>`
        }</div>`,
    )
    .join('')}</section>`;
}

/* ---------- Today at a glance ---------- */
/* the Sample clients are on the board: a count that includes them says so */
const cmHasSample = () => dhClients().some(c => c.kind === 'sample' && !c.paused);
/* a call on the day, with a client (their booked time) or with a lead (Sales) */
const cmIsCall = x => x.icon === 'clock' || x.k === 'call';
function cmGlanceItems() {
  const tk = today(),
    on = coachingOn() || ckInbox().length,
    out = [];
  if (on) out.push({ k: 'ck', n: cdToAnswer(), l: 'Check-ins to answer', icon: 'edit', sample: cmHasSample() });
  if (coachingOn()) out.push({ k: 'msg', n: cdUnread(), l: 'Unread messages', icon: 'chat' });
  if (typeof slOn === 'function' && slOn())
    out.push({ k: 'lead', n: salesWaiting(), l: 'Leads waiting', icon: 'card' });
  const calls = coAgenda(0).filter(x => x.d === tk && cmIsCall(x)).length;
  if (coachingOn()) out.push({ k: 'call', n: calls, l: 'Calls today', icon: 'clock' });
  const pay = cmPayDue();
  if (pay != null)
    out.push({
      k: 'pay',
      n: PAY.reqs.filter(r => r.coach_id === Store.uid && r.status === 'late').length,
      l: 'Payments late',
      icon: 'card',
    });
  return out;
}
function cmGlance(phone) {
  const items = cmGlanceItems();
  if (!items.length) return '';
  // while Get set up is on the page it already says what is next: a second list of what is missing is noise
  const off = !CO.setupHide && csSetupLeft() ? '' : notCountedLine(cmSourcesRows());
  return `<div class="cmw-gl${phone ? ' ph' : ''}" id="cmGlance" aria-label="Today at a glance">${items
    .map(
      x =>
        `<button class="cmw-g${x.n ? '' : ' nil'}" data-act="cmGlanceGo" data-k="${x.k}"><b class="tn">${x.n}</b><span>${esc(x.l)}${x.sample ? ' <span class="pill">Sample</span>' : ''}</span></button>`,
    )
    .join('')}</div>${
    off
      ? `<p class="tiny muted cmw-off" id="cmOff">${esc(off)}. <button class="link" data-act="cmHalf" data-h="b">See where figures come from</button></p>`
      : ''
  }`;
}
A.cmGlanceGo = ({ k }) => {
  if (k === 'ck') return A.tab({ tab: 'inbox' });
  if (k === 'msg') return A.tab({ tab: 'msgs' });
  if (k === 'lead') return typeof A.slOpen === 'function' ? A.slOpen({ view: 'today' }) : A.tab({ tab: 'biz' });
  if (k === 'call') return A.tab({ tab: 'ccal' });
  if (k === 'pay') return A.payHome();
};

/* ---------- This week: the weekly review ---------- */
function cmWeekView(phone) {
  const wk = cmWk(),
    lw = cmWeekBefore(wk),
    revs = cmRevs(),
    mine = revs[wk] || { imp: '', did: '', at: 0 },
    last = revs[lw],
    infos = cmInfos(),
    snap = snapClean(CO.cmSnap),
    nowN = lightCounts(snap[wk] || {}),
    wasN = snap[lw] ? lightCounts(snap[lw]) : null,
    moved = cmMoved(),
    t = ckTally(infos.map(x => x.stand)),
    con = cmContact(infos),
    day = cmRevDay(),
    head = `<div class="cmw-hd"><div><h2>Week of ${esc(niceDate(wk))}</h2><p class="small muted">${
      mine.at
        ? 'Reviewed ' + esc(niceDate(dkey(new Date(mine.at))))
        : 'Fifteen minutes, once a week: how it went, who moved, and one thing to do better.'
    }</p></div><label class="cmw-day small"><span class="muted">Review on</span><select class="inp sm" id="cmRevDay" aria-label="Review day">${CK_DAYS.map((d, i) => `<option value="${i}" ${i === day ? 'selected' : ''}>${d}</option>`).join('')}</select></label></div>`;
  const lastCard =
    last && last.imp
      ? `<section class="card cmw-last" id="cmLast"><h3>Last week you planned</h3><p>${esc(last.imp)}</p><div class="row cmw-did" role="radiogroup" aria-label="Did you do it?"><span class="small muted">Did you do it?</span>${REV_DID.map(
          ([k, l]) =>
            `<button class="chip-b" role="radio" data-act="cmRevDid" data-v="${k}" aria-checked="${last.did === k}" aria-pressed="${last.did === k}">${l}</button>`,
        ).join('')}</div></section>`
      : '';
  const lightRow = k => {
    const n = nowN[k],
      cmp = wasN ? weekCompare(n, wasN[k]) : '';
    return `<div class="cmw-l"><i class="cm-dot ${k}"></i><span class="grow">${cmLightName(k)}</span><b class="tn">${n}</b>${cmp ? `<span class="tiny muted">${esc(cmp)}</span>` : ''}</div>`;
  };
  const coaching = `<section class="card cmw-co" id="cmWkCoach"><div class="between"><h3>Coaching this week</h3>${infos.some(x => x.c.kind === 'sample') ? '<span class="pill">Sample</span>' : ''}</div>${
    infos.length
      ? `<div class="cmw-kv"><span>Check-ins answered</span><b class="tn">${t.done} of ${t.due}</b></div>${t.in ? `<div class="cmw-kv"><span>In and waiting for you</span><b class="tn">${t.in}</b></div>` : ''}${t.missed ? `<div class="cmw-kv"><span>Missed altogether</span><b class="tn">${t.missed}</b></div>` : ''}<div class="cmw-kv" id="cmContact"><span>Clients you messaged</span><b class="tn">${con.reached.length} of ${con.of}</b></div><div class="cmw-ls">${['g', 'a', 'r'].map(lightRow).join('')}</div>${
          wasN
            ? ''
            : `<p class="tiny muted">Who moved shows from next week: Ember starts keeping your lights this week.</p>`
        }`
      : `<p class="small muted">No clients on the board yet.</p>`
  }</section>`;
  const movedCard = moved.length
    ? `<section class="card cmw-mv" id="cmMoved"><h3>Moved this week</h3>${moved
        .slice(0, 8)
        .map(m => {
          const c = getClient(m.id);
          return `<button class="cmw-m" data-act="coClient" data-id="${m.id}"><span class="av sm">${esc(initials(c.name))}</span><span class="grow"><b>${esc(c.name)}</b>${c.kind === 'sample' ? ' <span class="pill">Sample</span>' : ''}<span class="small muted" style="display:block">${cmLightName(m.from)} to ${cmLightName(m.to)}${(lightOf(c) || {}).c ? '' : ", Ember's suggestion"}</span></span><i class="cm-dot ${m.to}"></i></button>`;
        })
        .join('')}${moved.length > 8 ? `<p class="tiny muted">and ${moved.length - 8} more</p>` : ''}</section>`
    : '';
  const biz = cmWeekBiz(),
    quiet = cmQuietCard(con),
    renew = cmRenewCard(infos),
    drop = cmDropCard(infos);
  const ahead = coAgenda(13).filter(x => x.d > addDays(wk, 6) && x.d <= addDays(wk, 13)),
    aheadCk = ahead.filter(x => x.icon === 'edit').length,
    aheadCalls = ahead.filter(cmIsCall).length,
    coming = `<section class="card cmw-up" id="cmComing"><h3>Coming up next week</h3>${
      aheadCk || aheadCalls
        ? `${aheadCk ? `<div class="cmw-kv"><span>Check-ins due</span><b class="tn">${aheadCk}</b></div>` : ''}${aheadCalls ? `<div class="cmw-kv"><span>Calls</span><b class="tn">${aheadCalls}</b></div>` : ''}<button class="link" data-act="tab" data-tab="ccal">Open the calendar</button>`
        : `<p class="small muted">Nothing on the calendar yet.</p>`
    }</section>`;
  const imp = `<section class="card cmw-imp" id="cmImpCard"><h3>One improvement for next week</h3><p class="tiny muted">One thing, small enough to do. Next week's review asks whether you did it. Only you see this.</p><textarea class="inp" id="cmImp" rows="2" maxlength="${REV_MAX}" placeholder="Reply to every check-in within a day">${esc(mine.imp)}</textarea><div class="cmw-act">${
    mine.at
      ? `<span class="pill good">${ic('check')} Reviewed</span><button class="link" data-act="cmRevUndo">Not done yet</button>`
      : `<button class="btn ember" data-act="cmRevDone" id="cmRevDone">${ic('check')} Mark the week reviewed</button>`
  }</div></section>`;
  return `<div class="cmw${phone ? ' ph' : ''}" id="cmWeek" data-tour="dash.week">${head}${lastCard}<div class="cmw-grid">${coaching}${biz}${movedCard}${quiet}${renew}${drop}${coming}</div>${imp}${cmSourcesCard()}</div>`;
}
/* the business this week against the week before, from Coach Command's own figures: only what is counted */
function cmWeekBiz() {
  if (!bkOn()) return '';
  const m = bkModel('tw'),
    keys = ['leads', 'calls', 'show', 'close', 'newc', 'cash'],
    figs = m.figs.filter(f => keys.includes(f.k));
  return `<section class="card cmw-bz" id="cmWkBiz"><div class="between"><h3>Business this week</h3>${m.sample ? '<span class="pill">Sample</span>' : ''}</div>${
    figs.length
      ? figs
          .map(f => {
            const vs = vsText(f, m.v[f.k], m.was[f.k], m.set.cur);
            return `<div class="cmw-kv"><span>${esc(f.n)}</span><b class="tn">${esc(figText(f, m.v[f.k], m.set.cur))}</b>${vs ? `<span class="tiny muted">${esc(vs)}</span>` : ''}</div>`;
          })
          .join('') + `<button class="link" data-act="cmHalf" data-h="b">All the numbers</button>`
      : `<p class="small muted">Nothing is counted for this week yet. See below where the figures come from.</p>`
  }</section>`;
}
A.cmRevDid = ({ v }) => {
  cmRevPut(cmWeekBefore(cmWk()), { did: v });
  render();
};
function cmImpKeep() {
  const el = /** @type {HTMLTextAreaElement | null} */ ($('#cmImp'));
  if (el) cmRevPut(cmWk(), { imp: el.value });
}
A.cmRevDone = () => {
  cmImpKeep();
  cmRevPut(cmWk(), { at: Date.now() });
  render();
  toast('Week reviewed. Next week starts with your one improvement.', 'good');
};
A.cmRevUndo = () => {
  cmRevPut(cmWk(), { at: 0 });
  render();
};
document.addEventListener('input', e => {
  const el = /** @type {HTMLElement} */ (e.target);
  if (!el || el.id !== 'cmImp') return;
  clearTimeout(CMW.t);
  CMW.t = setTimeout(cmImpKeep, 500);
});
document.addEventListener('change', e => {
  const el = /** @type {HTMLSelectElement} */ (e.target);
  if (!el || el.id !== 'cmRevDay') return;
  CO.cmRevDay = revDayClean(+el.value);
  saveCO();
  render();
});

/* ---------- the review in Needs you, from the review day until it is done ---------- */
function cmRevQueue() {
  if (DEMO || !bkOn() || !revDue(CO.cmRev, today(), CO.cmRevDay)) return [];
  return [
    {
      id: 'rev:' + cmWk(),
      pri: 22,
      name: 'Your week',
      tone: 'gold',
      what: 'Your weekly review',
      why: 'Fifteen minutes: how the week went, who moved, one thing to improve',
      go: 'Start',
      act: `data-act="cmHalf" data-h="w"`,
    },
  ];
}

/* ---------- round 2: contact this week, the renewal radar, months 3 to 6, the review reminder ---------- */
/* who the coach wrote to this week, from the conversations the app already holds: a count, never a target */
function cmContact(infos) {
  return contactWeek(
    infos.map(x => ({ id: x.c.id, th: threadOf(x.c) })),
    Date.parse(cmWk() + 'T00:00:00'),
  );
}
function cmQuietCard(con) {
  if (!con.quiet.length) return '';
  const rows = con.quiet.slice(0, 5).map(q => {
    const c = getClient(q.id);
    if (!c) return '';
    const when = q.last ? 'You last wrote ' + niceDate(dkey(new Date(q.last))) : 'Nothing from you yet';
    return `<div class="cmw-r"><span class="av sm">${esc(initials(c.name))}</span><span class="grow"><b>${esc(c.name)}</b>${c.kind === 'sample' ? ' <span class="pill">Sample</span>' : ''}<span class="small muted" style="display:block">${esc(when)}</span></span><button class="btn sm ghost" data-act="chat" data-id="${c.id}">Message</button></div>`;
  });
  return `<section class="card cmw-q" id="cmQuiet"><h3>Not written to this week</h3><p class="tiny muted">Counted from the messages you sent in Ember. How many to write to is up to you.</p>${rows.join('')}${
    con.quiet.length > 5 ? `<p class="tiny muted">and ${con.quiet.length - 5} more</p>` : ''
  }</section>`;
}
/* the terms ending in the next 30 days, from the terms typed in Money (08vx-terms.js); no amount, anywhere */
function cmRenewRows(infos) {
  if (typeof termOf !== 'function') return [];
  return renewRadar(
    infos.map(x => ({ id: x.c.id, t: termOf(x.c) })),
    today(),
  );
}
function cmRenewCard(infos) {
  const rows = cmRenewRows(infos);
  if (!rows.length) return '';
  return `<section class="card cmw-rn" id="cmRenew"><h3>Renewals coming up</h3><p class="tiny muted">Terms ending in the next 30 days, from the terms you typed in.</p>${rows
    .slice(0, 6)
    .map(r => {
      const c = getClient(r.id),
        line = r.band === 'over' ? 'Ended ' + niceDate(r.on) + ', nothing recorded yet' : 'Ends ' + niceDate(r.on);
      return `<button class="cmw-m" data-act="coClient" data-id="${c.id}"><span class="av sm">${esc(initials(c.name))}</span><span class="grow"><b>${esc(c.name)}</b>${c.kind === 'sample' ? ' <span class="pill">Sample</span>' : ''}<span class="small ${r.band === 'over' || r.band === '7' ? '' : 'muted'}" style="display:block">${esc(line)}</span></span>${ic('chev-r')}</button>`;
    })
    .join('')}<button class="link" data-act="cmRenewAll">All renewals in Clients</button></section>`;
}
A.cmRenewAll = () => {
  CD.f = 'renew';
  A.tab({ tab: 'clients' });
};
/* months 3 to 6: the month a client is in, where it is one of those, else 0 */
function cmDropMonth(c) {
  if (c.self) return 0;
  const m = monthOf(chSince0(c), today());
  return inDropWindow(m) ? m : 0;
}
function cmDropCard(infos) {
  const rank = { r: 0, a: 1, g: 2 },
    rows = infos
      .map(x => ({ x, m: cmDropMonth(x.c) }))
      .filter(r => r.m)
      .sort((a, b) => rank[a.x.light] - rank[b.x.light] || b.m - a.m);
  if (!rows.length) return '';
  return `<section class="card cmw-dp" id="cmDrop"><h3>In months 3 to 6</h3><p class="tiny muted">The months coaching most often stops. Worth a closer look, whatever their light.</p>${rows
    .slice(0, 6)
    .map(
      ({ x, m }) =>
        `<button class="cmw-m" data-act="coClient" data-id="${x.c.id}"><span class="av sm">${esc(initials(x.c.name))}</span><span class="grow"><b>${esc(x.c.name)}</b>${x.c.kind === 'sample' ? ' <span class="pill">Sample</span>' : ''}<span class="small muted" style="display:block">Month ${m}, ${esc(cmLightName(x.light).toLowerCase())}</span></span><i class="cm-dot ${x.light}"></i></button>`,
    )
    .join('')}${rows.length > 6 ? `<p class="tiny muted">and ${rows.length - 6} more</p>` : ''}</section>`;
}
/* the phone's reminder on the review day, with the other reminders (remInput in 05e-extras.js); off until the
   owner switches FEATURES.cmRevPush on. It says only that the review is ready. */
// eslint-disable-next-line no-unused-vars -- called from remInput
function cmRevReminders() {
  if (!FEATURES.cmRevPush || typeof amCoach !== 'function' || !amCoach()) return [];
  return revReminders(cmRevs(), today(), cmRevDay());
}
