/* ================= Sales, rebuilt: round 1 =================
   Owner's approval, 17 December 2026, "Approve as recommended", of "Sales, rebuilt: the plan":
   https://claude.ai/artifact/Tz1icb82zw2t6CNXqP98Tp. The rules are in salesone.js, the styles at the end of
   web/src/sales.css.

   What is here:
   - Quick add: one line, split by rules into the fields a lead has, each part shown before anyone is added.
   - A lead's page leads with the journey (where they are, and how long each stage took) and one next move,
     worked out by rules with the buttons to do it; the timeline reads as one conversation down to the box
     where what was said is written down; At a glance has the ways to reach them; J and K (and the arrows by
     the name) go to the next and last person; on a phone a bar at the foot has Reply, Call, Log and Move.
   - Call prep: one sheet with what someone told you, before a call.
   - Work my list: Today's people one after another, each on their own page.
   - One Setup page, in place of the links at the foot of Sales.

   The rules that hold: nothing here moves, sends or sets anything without a press, nothing goes to Ember AI,
   and every screen draws only what the page already holds. */
const SLW = { ids: [], i: 0, on: false }; // Work my list
const SLQ = { t: '' }; // quick add

/* ---------- quick add ---------- */
A.slQuick = () => {
  if (!slOn()) return;
  if (S.tab !== 'biz') {
    A.tab({ tab: 'biz' });
    setTimeout(() => A.slQuick(), 60);
    return;
  }
  SLQ.t = '';
  openSheet(
    `${sh('Add a lead')}<div class="sheet-b stack" id="slQaForm">
    ${SLS.sample ? `<p class="banner">${ic('users')}<span>You are in the sample pipeline, so this person will not be saved.</span></p>` : ''}
    <label class="f">Who, and anything you know, in one line<textarea class="inp sl-qa-in" id="slQa" rows="2" maxlength="600" data-on="slQa" placeholder="Sarah Byrne @sarah.fit 087 123 4567 wants to lose 10kg, saw my story"></textarea></label>
    ${typeof slContactBtn === 'function' ? slContactBtn() : ''}
    <div id="slQaChips" class="sl-qa-chips" aria-live="polite"></div>
    <p class="tiny muted">Read by rules on this device, not by Ember AI: an @ is Instagram, a number is a phone, an address is email, a word such as story, gym or referral is where they came from, #words are tags, and the rest is your first note. Enter adds them.</p></div>
    <div class="sheet-f"><button class="btn ghost" data-act="slQaFull" id="slQaFull">The full form</button><button class="btn ember" data-act="slQaGo" id="slQaGo" disabled>Add them</button></div>`,
  );
  setTimeout(() => $('#slQa') && $('#slQa').focus(), 50);
};
function slQaDraw() {
  const p = quickParse(SLQ.t),
    box = $('#slQaChips'),
    go = $('#slQaGo');
  if (!box) return;
  const val = k =>
    k === 'src'
      ? srcWords(p.src)
      : k === 'ig' && p.ig
        ? '@' + p.ig
        : k === 'tags'
          ? p.tags.join(', ')
          : k === 'value' && p.value
            ? moneyWords(p.value, slCur())
            : p[k];
  box.innerHTML = QA_PARTS.filter(([k]) => val(k) && (k !== 'value' || slMoney()))
    .map(
      ([k, w]) =>
        `<button type="button" class="sl-qa-c" data-act="slQaFull" data-k="${k}"><i>${w}</i>${esc(val(k))}</button>`,
    )
    .join('');
  if (go) {
    go.disabled = !p.first;
    go.textContent = p.first ? 'Add ' + p.first : 'Add them';
  }
}
I.slQa = el => {
  SLQ.t = el.value;
  slQaDraw();
};
document.addEventListener('keydown', e => {
  const t = /** @type {HTMLElement} */ (e.target);
  if (t && t.id === 'slQa' && e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if ($('#slQaGo') && !$('#slQaGo').disabled) A.slQaGo({}, $('#slQaGo'));
  }
});
/* the full form, with whatever the line said already in it; a chip opens it at that field */
A.slQaFull = ({ k } = {}) => {
  const p = quickParse(SLQ.t || '');
  // one sheet at a time: the line is put away and the form opens with what it said already in it
  closeAll();
  A.slAdd();
  const put = (id, v) => $('#' + id) && v && ($('#' + id).value = v);
  put('slFirst', p.first);
  put('slLast', p.last);
  put('slIg', p.ig ? '@' + p.ig : '');
  put('slPhone', p.phone);
  put('slEmail', p.email);
  if (p.src && $('#slSrc') && [...$('#slSrc').options].some(o => o.value === p.src)) $('#slSrc').value = p.src;
  put('slVal', p.value);
  put('slNote', [p.note, p.tags.length ? 'Tags: ' + p.tags.join(', ') : ''].filter(Boolean).join('\n'));
  if (!k) return;
  const at =
    { first: 'slFirst', last: 'slLast', ig: 'slIg', phone: 'slPhone', email: 'slEmail', src: 'slSrc', value: 'slVal' }[
      k
    ] || 'slNote';
  setTimeout(() => $('#' + at) && $('#' + at).focus(), 80);
};
A.slQaGo = async (d, el) => {
  const p = quickParse(SLQ.t || ''),
    { lead, why } = leadClean({ ...p, tags: p.tags, value: slMoney() ? p.value : '' });
  if (why) return toast(why);
  if (el) el.disabled = true;
  try {
    const r = await (await slApi()).salesLeadSave(SLS.ws, null, lead);
    closeAll();
    SLQ.t = '';
    await slLoad(true);
    SLS.open = r.id;
    delete SLS.one[r.id];
    render();
    window.scrollTo(0, 0);
    const twin = r.dup ? null : slTwin(r.id);
    if (twin)
      toast(`There is another ${leadName(twin)} in your pipeline. They may be the same person.`, '', {
        act: 'slLeadOpen',
        label: 'Open theirs',
        data: { id: twin.id },
      });
    else
      toast(
        r.dup
          ? 'They were already here, so this was added to their page instead of making a second one.'
          : lead.first + ' is in your pipeline.',
        r.dup ? '' : 'good',
      );
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
};

/* ---------- the journey ---------- */
function slJourney(l, one) {
  const steps = stageJourney(SLS.stages, l, one ? one.events : []),
    can = !l.sample || true;
  return `<nav class="sl-jr" id="slJourney" aria-label="Where ${esc(l.first || 'they')} are" data-tour="sales.journey">${steps
    .map(s => {
      const d = stageDays(s.days),
        label = `${s.n}${s.state === 'now' ? ', now' : ''}${d ? ', ' + d : ''}`;
      // a stage ahead is a way to move them there (Won still asks what it was worth, and so on)
      const tag = s.state === 'ahead' && can && !(s.kind === 'won' && SLS.role === 'setter') ? 'button' : 'span';
      return `<${tag} class="sl-jr-s ${s.state} k-${esc(s.kind)}" ${tag === 'button' ? `type="button" data-act="slMove" data-id="${esc(l.id)}" data-to="${esc(s.k)}"` : ''} aria-label="${esc(label)}"${s.state === 'now' ? ' aria-current="step"' : ''}><i></i><b>${esc(s.n)}</b><span class="tiny">${s.state === 'ahead' ? '' : esc(d || (s.state === 'done' ? 'done' : ''))}</span></${tag}>`;
    })
    .join('')}</nav>`;
}

/* ---------- the next move ---------- */
function slMoveCtx(l, one) {
  return {
    tasks: one ? one.tasks : undefined,
    calls: SLS.calls,
    quietDays: slQuietDays(),
    sold: !!(typeof SLX !== 'undefined' && SLX.sale && SLX.sale[l.id]),
  };
}
/* the buttons a next move has, the main one first: the page's card and the simpler Sales' strip draw the same ones */
function slMoveActs(l, m) {
  const ways = openChat(l),
    chat = (w, main) =>
      w
        ? `<a class="btn sm ${main ? 'ember' : 'ghost'}" href="${esc(w.href)}" target="_blank" rel="noopener noreferrer" data-act="slChatWent" data-id="${esc(l.id)}" data-ch="${w.ch}">${w.ch === 'phone' ? 'Call' : 'Open ' + esc(w.label)}</a>`
        : '',
    btn = (act, label, data = {}, main) =>
      `<button class="btn sm ${main ? 'ember' : 'ghost'}" data-act="${act}" ${Object.entries(data)
        .map(([k, v]) => `data-${k}="${esc(String(v))}"`)
        .join(' ')}>${label}</button>`,
    stage = kind => stageForKind(SLS.stages, kind),
    id = l.id;
  const acts = [];
  const reach = () => {
    if (ways.length) acts.push(chat(ways[0], true));
    acts.push(btn('slScripts', 'Use a script', { id }));
    acts.push(btn('slFocusLog', 'Write down what was said'));
    if (!ways.length) acts.push(btn('slFocusDetails', 'Add a way to reach them'));
  };
  switch (m.k) {
    case 'reply':
    case 'answer':
    case 'quiet':
    case 'back':
      reach();
      if (m.k === 'quiet' && stage('nurture')) acts.push(btn('slMove', 'Not now', { id, to: stage('nurture').k }));
      break;
    case 'outcome':
      acts.push(btn('slnShowed', 'They showed', { id: m.call.id }, true));
      acts.push(btn('slnNoShow', 'No show', { id: m.call.id }));
      acts.push(btn('slCallOpen', 'Open the call screen', { id: m.call.id }));
      break;
    case 'prep':
    case 'call':
      acts.push(btn('slPrep', 'Call prep', { id: m.call.id }, m.k === 'prep'));
      acts.push(btn('slCallOpen', 'Open the call screen', { id: m.call.id }));
      acts.push(btn('slcMenu', 'More', { id: m.call.id }));
      break;
    case 'task':
    case 'wait':
      if (m.k === 'task') {
        acts.push(btn('slTaskTick', `${ic('check')} Done`, { id: m.task.id, lead: id }, true));
        if (ways.length) acts.push(chat(ways[0]));
      }
      acts.push(btn('slTask', m.k === 'task' ? 'Move the day' : 'Change it', { lead: id, id: m.task.id }));
      break;
    case 'book':
      acts.push(btn('slBook', `${ic('cal')} Book the call`, { lead: id }, true));
      if (ways.length) acts.push(chat(ways[0]));
      break;
    case 'close':
      if (stage('won') && SLS.role !== 'setter')
        acts.push(btn('slMove', 'They said yes', { id, to: stage('won').k }, true));
      if (stage('offer')) acts.push(btn('slMove', 'Offer made', { id, to: stage('offer').k }));
      else acts.push(btn('slTask', 'Set a follow-up', { lead: id }));
      if (stage('lost')) acts.push(btn('slMove', 'Not going ahead', { id, to: stage('lost').k }));
      break;
    case 'chase':
      if (ways.length) acts.push(chat(ways[0], true));
      acts.push(btn('slTask', 'Set a follow-up', { lead: id }));
      if (stage('won') && SLS.role !== 'setter') acts.push(btn('slMove', 'They said yes', { id, to: stage('won').k }));
      break;
    case 'invite':
      if (typeof slxSaleCard === 'function' && slMoney() && !l.sample)
        acts.push(btn('slSaleOpen', 'The sale', { lead: id }));
      if (!l.sample && coachingOn() && SLS.ws === Store.uid)
        acts.push(btn('slInvite', `${ic('send')} Invite them to Ember`, { id }, true));
      break;
    case 'invited':
      if (l.code) acts.push(btn('cgInviteCopy', 'Copy their link', { code: l.code }, true));
      break;
    case 'plan':
      acts.push(btn('slTask', `${ic('plus')} Set a follow-up`, { lead: id }, true));
      if (ways.length) acts.push(chat(ways[0]));
      break;
    default:
  }
  return acts;
}
function slMoveCard(l, one) {
  const m = nextMove(l, slMoveCtx(l, one)),
    acts = slMoveActs(l, m);
  return `<section class="card sl-mv k-${m.k}" id="slMove" data-k="${m.k}" data-tour="sales.move"><p class="tiny sl-mv-l">Next move</p><h2 id="slMoveHead">${esc(m.head)}</h2><p class="small muted">${esc(m.why)}</p>${acts.length ? `<div class="sl-mv-a">${acts.join('')}</div>` : ''}</section>`;
}
A.slFocusLog = () => {
  SLO.tab = 'talk';
  if ($('#slComp [data-k="talk"]') && SLO.tab !== 'talk') render();
  const t = $('#slText');
  if (t) {
    t.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(() => t.focus(), 200);
  }
};
A.slFocusDetails = () => {
  const d = $('#slDetails');
  if (d) {
    if (d.tagName === 'DETAILS') d.open = true;
    d.scrollIntoView({ block: 'start', behavior: 'smooth' });
    setTimeout(() => $('#slDetails [data-slf="ig"]') && $('#slDetails [data-slf="ig"]').focus(), 250);
  }
};

/* ---------- At a glance ---------- */
function slGlance(l, one) {
  const ways = openChat(l),
    w = SLS.settings,
    facts = [];
  if (slMoney() && l.value != null)
    facts.push([
      moneyMark(l.kind) === 'Typed in' ? 'Worth' : 'Might be worth',
      moneyWords(l.value, slCur()) + (l.kind === 'won' ? ', typed in' : ', expected'),
    ]);
  const qs = typeof qualOf === 'function' ? qualOf(w) : [],
    goal = qs.find(q => l.qual && l.qual[q.id] != null && String(l.qual[q.id]).trim());
  if (goal) facts.push([goal.q, String(l.qual[goal.id])]);
  if (l.kind === 'new' && !l.firstTouch) {
    const wt = waitFacts(l.at, Date.now(), replySet(w));
    facts.push(['Waiting for your first reply', wt.words]);
  } else if (l.lastAt) facts.push([l.lastDir === 'them' ? 'They wrote' : 'Last touch', slSince(l.lastAt, true)]);
  if (l.src) facts.push(['Came from', (srcWords(l.src) || l.src) + (l.tag ? ' (' + l.tag + ')' : '')]);
  if (l.tags && l.tags.length) facts.push(['Tags', l.tags.join(', ')]);
  if (slTeam() && (l.setter || l.closer))
    facts.push([
      'Looked after by',
      [l.setter && slWho(l.setter), l.closer && l.closer !== l.setter && slWho(l.closer)].filter(Boolean).join(' and '),
    ]);
  const fit = typeof slcFitMark === 'function' && qs.length ? slcFitMark(l, qs) : '';
  return `<section class="card stack sl-gl" id="slReach" data-tour="sales.reach"><h2>At a glance</h2>
    ${ways.length ? `<div class="sl-ways">${ways.map(x => `<a class="btn sm ${x === ways[0] ? '' : 'ghost'}" href="${esc(x.href)}" target="_blank" rel="noopener noreferrer" data-act="slChatWent" data-id="${esc(l.id)}" data-ch="${x.ch}">${esc(x.label)}</a>`).join('')}</div>` : `<p class="small muted">No way to reach them yet. <button class="link" data-act="slFocusDetails">Add their Instagram, phone or email</button></p>`}
    ${fit && !/hidden/.test(fit) ? fit : ''}
    ${slbReadHtml(l, one)}
    ${facts.length ? `<dl class="sl-gl-f">${facts.map(([k, v]) => `<div><dt class="tiny muted">${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
    <p class="tiny muted">Each button opens the other app. Ember sends nothing.</p>
    <div class="row" style="gap:12px;flex-wrap:wrap"><button class="link" data-act="slScripts" data-id="${esc(l.id)}">${ic('pen')} Use a script</button>${slAiReachBtn(l)}</div></section>`;
}

/* ---------- call prep ---------- */
A.slPrep = ({ id }) => {
  const c = (SLS.calls || []).find(x => x.id === id);
  if (!c) return;
  const l = slLead(c.lead);
  if (!l) return;
  const one = SLS.one[l.id],
    evs = one ? one.events : [],
    said = convoOrder(evs.filter(e => BUBBLE_KINDS.includes(e.kind) && e.body && e.body.t)).slice(-4),
    notes = evs.filter(e => e.kind === 'note' && e.body && e.body.t).slice(0, 3),
    qs = qualOf(SLS.settings),
    ans = qs.filter(q => l.qual && l.qual[q.id] != null && String(l.qual[q.id]).trim());
  openSheet(
    `${sh('Call prep: ' + leadName(l))}<div class="sheet-b stack" id="slPrep">
    <p class="small"><b>${esc(c.n || 'Call')}</b>, ${esc(callWhen(c.at, slcMyTz()))}${l.tz ? ` <span class="muted">(${esc(callWhen(c.at, l.tz))} where they are)</span>` : ''}</p>
    ${l.pin ? `<p class="banner">${ic('flag')}<span>${esc(l.pin)}</span></p>` : ''}
    <div class="grp">What they told you</div>
    ${ans.length ? `<dl class="sl-gl-f">${ans.map(q => `<div><dt class="tiny muted">${esc(q.q)}</dt><dd>${esc(String(l.qual[q.id]))}</dd></div>`).join('')}</dl>` : '<p class="small muted">No answers to your questions yet.</p>'}
    ${said.length ? `<div class="grp">The last things said</div><div class="sl-prep-said">${said.map(e => `<p class="sl-bub ${e.kind === 'applied' || (e.body && e.body.dir === 'them') ? 'them' : 'us'}">${esc(String(e.body.t).slice(0, 300))}</p>`).join('')}</div>` : ''}
    ${notes.length ? `<div class="grp">Your notes</div>${notes.map(e => `<p class="small">${esc(String(e.body.t).slice(0, 300))}</p>`).join('')}` : ''}
    <div class="grp">If something gets in the way</div>
    <ul class="sl-prep-obj">${SL_OBJ.filter(o => o[2])
      .slice(0, 6)
      .map(o => `<li><b>${esc(o[1])}</b><span class="small muted">${esc(o[2])}</span></li>`)
      .join('')}</ul>
    <p class="tiny muted">Questions to ask back are examples to make your own. Nothing here is sent.</p></div>
    <div class="sheet-f"><button class="btn ghost" data-act="close">Close</button><button class="btn ember" data-act="slCallOpen" data-id="${esc(c.id)}">Open the call screen</button></div>`,
  );
};

/* ---------- next and last person: J and K, and Work my list ---------- */
function slOrder() {
  if (SLW.on && SLW.ids.length) return SLW.ids.filter(id => slLead(id));
  if (snOn()) return snRows().map(l => l.id);
  const v = slView();
  if (v === 'list' || v === 'board') return slShown().map(l => l.id);
  return workList(
    todayGroups(SLS.leads, { me: slMe(), mine: slTeam() && !slOwner(), quietDays: slQuietDays() }),
  ).concat(
    slShown()
      .map(l => l.id)
      .filter(Boolean),
  );
}
function slStep(by) {
  const order = [...new Set(slOrder())],
    i = order.indexOf(SLS.open);
  if (i < 0 && !order.length) return;
  const j = i < 0 ? 0 : i + by;
  if (j < 0 || j >= order.length) {
    if (SLW.on && j >= order.length) return slWorkDone();
    return toast(by > 0 ? 'That is the last one.' : 'That is the first one.');
  }
  if (SLW.on) SLW.i = SLW.ids.indexOf(order[j]);
  A.slLeadOpen({ id: order[j] });
}
A.slNextOne = () => slStep(1);
A.slLastOne = () => slStep(-1);
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || sheets.length || S.tab !== 'biz' || !SLS.open) return;
  const t = /** @type {HTMLElement} */ (e.target);
  if (t && t.closest && t.closest('input, textarea, select, [contenteditable="true"]')) return;
  if (e.key === 'j' || e.key === 'J') {
    e.preventDefault();
    slStep(1);
  } else if (e.key === 'k' || e.key === 'K') {
    e.preventDefault();
    slStep(-1);
  }
});
function slStepBtns(l) {
  const order = [...new Set(slOrder())];
  if (order.length < 2) return '';
  const i = order.indexOf(l.id);
  return `<div class="sl-step" id="slStep"><button class="icon-btn" data-act="slLastOne" aria-label="The last person (K)" ${i <= 0 ? 'disabled' : ''}>${ic('chev-l')}</button><button class="icon-btn" data-act="slNextOne" aria-label="The next person (J)" ${i >= order.length - 1 && !SLW.on ? 'disabled' : ''}>${ic('chev-r')}</button></div>`;
}

/* Work my list: Today's people, one after another */
A.slWork = () => {
  const g = todayGroups(SLS.leads, { me: slMe(), mine: slTeam() && !slOwner(), quietDays: slQuietDays() }),
    // the simpler Sales goes down its own list, in the order it is showing
    ids = snOn() ? snRows().map(l => l.id) : workList(g);
  if (!ids.length) return toast('Nobody is waiting on you.');
  Object.assign(SLW, { ids, i: 0, on: true });
  A.slLeadOpen({ id: ids[0] });
};
A.slWorkStop = () => {
  SLW.on = false;
  A.slHome();
};
function slWorkDone() {
  SLW.on = false;
  SLS.open = '';
  render();
  toast(`That is your list done: ${SLW.ids.length} ${SLW.ids.length === 1 ? 'person' : 'people'}.`, 'good');
}
function slWorkBar(l) {
  if (!SLW.on) return '';
  const i = SLW.ids.indexOf(l.id);
  if (i < 0) return '';
  return `<div class="sl-wk" id="slWorkBar" role="status"><span><b>Working your list</b> · ${i + 1} of ${SLW.ids.length}</span><span class="row" style="gap:8px"><button class="btn sm ember" data-act="slNextOne" id="slWorkNext">${i + 1 < SLW.ids.length ? 'Next person' : 'Finish'} ${ic('chev-r')}</button><button class="btn sm ghost" data-act="slWorkStop">Stop</button></span></div>`;
}
function slWorkCard(g) {
  const n = workList(g).length;
  if (!n) return '';
  return `<section class="card sl-wkc" id="slWork" data-tour="sales.work"><div><h2>${n} ${n === 1 ? 'person needs' : 'people need'} you</h2><p class="small muted">${esc(todayLine(g))}</p></div><button class="btn ember" data-act="slWork" id="slWorkGo">Work my list ${ic('chev-r')}</button></section>`;
}

/* ---------- the phone's bar at the foot of a lead's page ---------- */
function slActBar(l) {
  if (slDesk()) return '';
  const ways = openChat(l),
    msg = ways.find(w => w.ch !== 'phone'),
    call = ways.find(w => w.ch === 'phone');
  const a = (w, label, icn) =>
    w
      ? `<a href="${esc(w.href)}" target="_blank" rel="noopener noreferrer" data-act="slChatWent" data-id="${esc(l.id)}" data-ch="${w.ch}">${ic(icn)}<span>${label}</span></a>`
      : `<button type="button" disabled>${ic(icn)}<span>${label}</span></button>`;
  return `<nav class="sl-ab" id="slActBar" aria-label="Actions for ${esc(leadName(l))}">${a(msg, 'Reply', 'chat')}${a(call, 'Call', 'phone')}<button type="button" data-act="slFocusLog">${ic('pen')}<span>Log</span></button><button type="button" data-act="slMoveMenu" data-id="${esc(l.id)}">${ic('swap')}<span>Move</span></button></nav>`;
}

/* ---------- one Setup page ---------- */
function slSetupFacts() {
  const s = SLS.settings || {};
  return {
    types: typeof callTypes === 'function' ? callTypes(s).length : 0,
    offers: Array.isArray(s.offers) ? s.offers.length : 0,
    scripts: Array.isArray(s.scripts),
    qual: typeof qualOf === 'function' ? qualOf(s).length : 0,
    forms: typeof leadFormsOf === 'function' ? leadFormsOf(s).length : 0,
    cadence: !!(s.follow && Array.isArray(s.follow.days)),
    reply: !!(s.reply && s.reply.from),
    fit: typeof fitOf === 'function' && typeof qualOf === 'function' ? fitOf(s, qualOf(s)).length : 0,
    stages: Array.isArray(s.stages) && s.stages.length > 0,
  };
}
const SL_SETUP_GO = {
  calls: () => A.slCallsEd({ tab: 'types' }),
  offers: () => A.slOffers(),
  stages: () => A.slStages(),
  scripts: () => A.slScripts(),
  qual: () => A.slCallsEd({ tab: 'qs' }),
  forms: () => A.slCallsEd({ tab: 'forms' }),
  follow: () => A.slStages(),
  fit: () => A.slCallsEd({ tab: 'qs' }),
};
A.slSetup = () => {
  SLS.open = '';
  SLS.view = 'setup';
  render();
  window.scrollTo(0, 0);
};
A.slSetupGo = ({ k }) => SL_SETUP_GO[k] && SL_SETUP_GO[k]();
function slSetupPage() {
  const rows = setupRows(SLS.settings, slSetupFacts()),
    done = rows.filter(r => r.did).length,
    can = slOwner() && !SLS.sample;
  const row = r =>
    `<button class="sl-su-r ${r.did ? 'did' : ''}" id="${{ stages: 'slStagesBtn', offers: 'slOffersBtn', calls: 'slCallsEdBtn' }[r.k] || 'slSu-' + r.k}" data-act="slSetupGo" data-k="${r.k}" ${can || r.k === 'scripts' ? '' : 'disabled'}><span class="sl-su-t">${r.did ? ic('check') : ''}</span><span class="sl-su-b"><b>${esc(r.n)}</b><span class="small muted">${esc(r.say)}</span></span>${ic('chev-r')}</button>`;
  return `${slBack('Sales')}${slHead('Set up Sales', `${done} of ${rows.length} done. Each opens where it is changed; nothing here saves by itself.`)}
    <div class="sl-su" id="slSetup">${SETUP_GROUPS.map(
      ([g, h]) =>
        `<section class="card stack"><h2>${h}</h2><div class="sl-su-rows">${rows
          .filter(r => r.grp === g)
          .map(row)
          .join('')}</div></section>`,
    ).join('')}
    <section class="card stack"><h2>Connected to</h2><div class="sl-su-rows">
      ${can ? `<button class="sl-su-r" data-act="slCallsEd" data-tab="pages"><span class="sl-su-t"></span><span class="sl-su-b"><b>Your lead's pages</b><span class="small muted">Booking and asking about coaching from a link</span></span>${ic('chev-r')}</button>` : ''}
      ${typeof A.mkOpen === 'function' ? `<button class="sl-su-r" data-act="mkOpen" data-sub="links"><span class="sl-su-t"></span><span class="sl-su-b"><b>Where leads come from</b><span class="small muted">Your page, tracked links and forms, in Marketing</span></span>${ic('chev-r')}</button>` : ''}
      ${slgSetupRow()}
      ${cnOn() && slOwner() ? `<button class="sl-su-r" data-act="cnOpen"><span class="sl-su-t"></span><span class="sl-su-b"><b>The tools you already use</b><span class="small muted">Calendly, forms, HubSpot, GoHighLevel and more</span></span>${ic('chev-r')}</button>` : ''}
      ${!SLS.sample && slOwner() ? `<button class="sl-su-r" data-act="slSampleOn"><span class="sl-su-t"></span><span class="sl-su-b"><b>Try it with sample people</b><span class="small muted">Invented, marked Sample, never saved</span></span>${ic('chev-r')}</button>` : ''}
    </div></section></div>`;
}
