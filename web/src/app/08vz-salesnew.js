/* Ember source, 08vz-salesnew.js: the simpler Sales (approved by the owner 22 December 2026, "Build it as shown").
   Three tabs: Leads, as a table or a board (a list on a phone), with a person opening beside the list; Calls, with
   the booking link at the top; Results, one report. The rules are in salesnew.js; everything saved, asked or drawn
   for one person (the sale, forms, the call screen, Ember AI's drafts) is the piece that was already there.
   Behind a switch until the owner has tried it: FEATURES.salesNew, or this device's own choice (?try=sales in the
   address, ?try=off to go back, or the last line of the settings menu).
   State: SNW, for the visit only. */
const SNW = { chip: 'all', sort: { by: 'need', up: true }, sel: new Set(), det: '', more: false, y: 0, from: '' };
const SN_KEY = 'ember:salesNew';
try {
  const q = new URLSearchParams(location.search),
    t = q.get('try');
  if (t === 'sales' || t === 'off') {
    LS.set(SN_KEY, t === 'sales' ? 1 : 0);
    q.delete('try');
    history.replaceState(null, '', location.pathname + (String(q) ? '?' + q : '') + location.hash);
  }
} catch (e) {}
const snOn = () => slOn() && !!(LS.get(SN_KEY) ?? FEATURES.salesNew);
const snSwitch = on => {
  LS.set(SN_KEY, on ? 1 : 0);
  Object.assign(SLS, { view: '', open: '', f: {}, q: '' });
  SNW.sel.clear();
  slLoad(true).then(render);
  render();
};
A.snTurn = ({ on }) => {
  snSwitch(!!on);
  closeAll();
  toast(on ? 'The new Sales is on, on this device.' : 'Back to the older Sales, on this device.');
};
/* the row an Ember admin has under Settings, Account, until everyone has it */
const snAdminRow = () =>
  slOn() && slnAdminOn()
    ? stLink(
        'snTurn',
        snOn() ? 'Go back to the older Sales' : 'Try the new Sales',
        'On this device only. Nothing you have saved changes',
        'Admin',
        snOn() ? '' : 'data-on="1"',
      )
    : '';

/* ---------- who is on the list ---------- */
function snCtx() {
  const stuck = {};
  slaStuckRows().forEach(({ l, t }) => (stuck[l.id] = stuckWords(t.stuck, l.first || 'They', t.days).head));
  return {
    now: Date.now(),
    calls: SLS.calls || [],
    quietDays: slQuietDays(),
    wait: l => waitFacts(l.at, Date.now(), replySet(SLS.settings)).words.replace(/^\s*waiting\s*/i, ''),
    when: at => callWhen(at, slcMyTz()),
    stuck,
  };
}
/* a setter's own people: those nobody has taken are in the card above the table */
const snMine = () =>
  slTeam() && typeof slSetsLeads === 'function' && slSetsLeads()
    ? SLS.leads.filter(l => l.setter || l.closer || (l.next && l.next.who === slMe()))
    : SLS.leads;
const snNeeds = () => {
  const ctx = snCtx();
  return snMine().filter(l => joinedLately(l, ctx.now) && leadStands(l, ctx).need);
};
const snFiltered = () => Object.keys(SLS.f).some(k => SLS.f[k]) || !!SLS.q;
function snRows() {
  const ctx = snCtx(),
    at = l => leadStands(l, ctx),
    rows = snFiltered()
      ? slShown()
      : snMine().filter(l =>
          SNW.chip === 'need'
            ? joinedLately(l, ctx.now) && at(l).need
            : joinedLately(l, ctx.now) && (snGroupOf(l.kind) || at(l).need),
        );
  return sortLeads(rows, SNW.sort, { stages: SLS.stages, at });
}
const snBoardOn = () => slView() === 'board';

/* ---------- the page ---------- */
const snTab = v => (v === 'calls' || v === 'report' ? v : 'leads');
function snPage(view) {
  const tab = snTab(view),
    l = SLS.open && slLead(SLS.open),
    desk = slDesk(),
    right = `<button class="icon-btn" data-act="snHelp" id="snHelp" data-tour="area.how" aria-label="Help with Sales"><span class="sn-q" aria-hidden="true">?</span></button><button class="icon-btn" data-act="snSet" id="snSet" data-tour="area.setup" aria-label="Sales settings">${ic('sliders')}</button><button class="btn sm ember" data-act="slQuick" id="slAddBtn" data-tour="sales.add">${ic('plus')} Add a lead</button>`,
    tabs = `<div class="seg sn-tabs" id="snTabs" role="tablist" aria-label="Sales" data-tour="sales.views">${[
      ['leads', 'Leads'],
      ['calls', 'Calls'],
      ['report', 'Results'],
    ]
      .map(
        ([k, w]) =>
          `<button type="button" role="tab" data-act="snTab" data-v="${k}" aria-selected="${k === tab}" aria-pressed="${k === tab}">${w}</button>`,
      )
      .join('')}</div>`;
  if (l && tab === 'leads' && !desk) return `<div class="sn">${snLead(l)}</div>`;
  if (l && tab === 'leads') setTimeout(snKeepY, 0);
  return `<div class="sn">${slHead('Sales', '', right)}${slSampleNote()}${tabs}${
    tab === 'calls'
      ? snCalls()
      : tab === 'report'
        ? snResults()
        : l
          ? snSplit(l)
          : SLS.leads.length
            ? snLeads()
            : slEmpty()
  }</div>`;
}
A.snTab = ({ v }) => {
  SLS.open = '';
  SLS.view = v === 'leads' ? LS.get('ember:snView') || 'today' : v;
  render();
  window.scrollTo(0, 0);
};
A.snAs = ({ v }) => {
  LS.set('ember:snView', v);
  SLS.view = v;
  SNW.sel.clear();
  render();
};

/* ---------- Leads ---------- */
function snLeads() {
  const rows = snRows(),
    board = snBoardOn(),
    ctx = snCtx(),
    need = snNeeds().length,
    f = SLS.f,
    other = filterWords({ ...f, stage: '' }, { stages: SLS.stages, names: { ...slNames(), [slMe()]: 'Yours' } }),
    on = snFiltered(),
    chip = (k, w) =>
      `<button class="sn-chip" data-act="snChip" data-k="${k}" aria-pressed="${!on && SNW.chip === k}">${w}</button>`;
  const bar = `<div class="sn-bar" id="snBar">
      <div class="sn-chips" data-tour="sales.work">${chip('need', `Needs you${need ? ` <b class="tn">${need}</b>` : ''}`)}${chip('all', 'All')}</div>
      <select class="inp sn-by" id="snStageF" data-on="snStageF" aria-label="By stage"><option value="">By stage</option>${SLS.stages.map(s => `<option value="${esc(s.k)}" ${f.stage === s.k ? 'selected' : ''}>${esc(s.n)}</option>`).join('')}</select>
      <input class="inp sn-find" id="slQ" type="search" data-on="snQ" placeholder="Find someone" aria-label="Find someone" value="${esc(SLS.q)}">
      <button class="icon-btn" data-act="snFilters" id="snFilters" aria-label="More filters">${ic('menu')}</button>
      <div class="seg sn-as" role="group" aria-label="Show as">${[
        ['today', slDesk() ? 'Table' : 'List'],
        ['board', 'Board'],
      ]
        .map(
          ([k, w]) =>
            `<button type="button" data-act="snAs" data-v="${k}" aria-pressed="${(k === 'board') === board}">${w}</button>`,
        )
        .join('')}</div></div>${
        other.length
          ? `<p class="small sn-only" id="snOnly">${other.map(esc).join(' · ')} <button class="link" data-act="snClear">Show everyone</button></p>`
          : ''
      }`;
  const none = `<section class="card"><p class="empty" id="snNone">${
    on
      ? 'Nobody matches that. <button class="link" data-act="snClear">Show everyone</button>'
      : SNW.chip === 'need'
        ? 'Nobody is waiting on you. <button class="link" data-act="snChip" data-k="all">See everyone</button>'
        : 'Nobody is being talked to just now.'
  }</p></section>`;
  return `${slNineNote()}${slPoolCard()}${slgTodayCard()}${bar}${
    !rows.length ? none : board ? snBoard(rows, ctx) : slDesk() ? snTable(rows, ctx) : snList(rows, ctx)
  }${on || SNW.chip !== 'need' ? '' : slbWinCard()}${dupNote()}`;
}
const dupNote = () => {
  const n = sltOn() ? dupGroups(SLS.leads).length : 0;
  return n
    ? `<p class="small sl-dupn" id="slDupNote">${ic('users')}<span>${n === 1 ? 'One person looks' : n + ' people look'} to be here twice. <button class="link" data-act="slDups">Look at ${n === 1 ? 'them' : 'each'}</button></span></p>`
    : '';
};
A.snChip = ({ k }) => {
  SNW.chip = k;
  A.snClear();
};
A.snClear = () => {
  SLS.f = {};
  SLS.q = '';
  render();
};
I.snStageF = el => {
  SLS.f = { ...SLS.f, stage: el.value };
  if (!el.value) delete SLS.f.stage;
  render();
};
I.snQ = el => {
  SLS.q = el.value;
  clearTimeout(SNW.t);
  SNW.t = setTimeout(() => {
    render();
    const q = /** @type {HTMLInputElement} */ ($('#slQ'));
    if (q) {
      q.focus();
      q.setSelectionRange(q.value.length, q.value.length);
    }
  }, 200);
};
/* the rarer ways to narrow the list, and the views someone saved */
A.snFilters = (d, el) => {
  const srcs = [...new Set(SLS.leads.map(l => l.src).filter(Boolean))],
    views = sltViews(),
    who = slTeam() && slOwner() ? SLS.people.filter(p => p.id) : [],
    pick = (k, v, label) => ({
      act: 'snPick',
      data: { k, v },
      label,
      on: String(SLS.f[k] || '') === String(v),
    });
  openMenu(el, [
    ...(srcs.length ? [{ head: 'Came from' }, ...srcs.map(s => pick('src', s, srcWords(s) || s))] : []),
    ...(who.length ? [{ head: 'Looked after by' }, ...who.map(p => pick('who', p.id, slWho(p.id)))] : []),
    { head: 'Saved views' },
    ...views.map(v => ({ act: 'slViewUse', data: { id: v.id }, label: v.n, on: viewIs(v, SLS.f, SLS.q) })),
    ...(snFiltered()
      ? [{ act: 'slViewSave', label: 'Save this view' }]
      : views.length
        ? []
        : [{ note: 'Narrow the list, then save it here' }]),
    ...(typeof mkMailOn === 'function' && mkMailOn() && filterAud(SLS.f)
      ? [{ act: 'slMailGroup', label: 'Email this group' }]
      : []),
  ]);
};
A.snPick = ({ k, v }) => {
  SLS.f = { ...SLS.f, [k]: String(SLS.f[k] || '') === v ? '' : v };
  if (!SLS.f[k]) delete SLS.f[k];
  render();
};
A.snNop = () => {};

const snStageSel = l =>
  `<select class="sn-st k-${esc(l.kind)}" data-act="snNop" data-on="snStage" data-id="${esc(l.id)}" aria-label="Stage of ${esc(leadName(l))}">${SLS.stages
    .filter(s => s.k === l.stage || !(s.kind === 'won' && SLS.role === 'setter'))
    .map(s => `<option value="${esc(s.k)}" ${s.k === l.stage ? 'selected' : ''}>${esc(s.n)}</option>`)
    .join('')}</select>`;
I.snStage = el => {
  const { id } = el.dataset,
    to = el.value,
    l = slLead(id);
  // the move may ask something first, so the stage shown stays what it is until it has really changed
  if (l) el.value = l.stage;
  slMoveTo(id, to);
};
const snWorth = l => (slMoney() && l.value != null ? esc(moneyWords(l.value, slCur())) : '');
const snAgo = l => agoShort(l.lastAt || l.at, Date.now()) + (l.lastDir === 'them' ? ', from them' : '');

function snTable(rows, ctx) {
  const s = SNW.sort,
    cols = SN_COLS.filter(([k]) => k !== 'worth' || slMoney()),
    all = rows.length && rows.every(l => SNW.sel.has(l.id));
  return `${snTicked()}<div class="sn-tw tscroll"><table class="sn-t" id="snTable"><thead><tr><th class="sn-ck"><input type="checkbox" data-on="snAll" aria-label="Choose everyone shown" ${all ? 'checked' : ''}></th>${cols
    .map(
      ([k, w]) =>
        `<th scope="col" class="c-${k}" aria-sort="${s.by === k ? (s.up ? 'ascending' : 'descending') : 'none'}"><button data-act="snSort" data-k="${k}">${w}${s.by === k ? ic(s.up ? 'chev-d' : 'chev-u') : ''}</button></th>`,
    )
    .join('')}</tr></thead><tbody>${rows
    .map(l => {
      const at = leadStands(l, ctx);
      return `<tr data-act="slLeadOpen" data-id="${esc(l.id)}" class="${at.need ? 'need' : ''}${SNW.sel.has(l.id) ? ' on' : ''}"><td class="sn-ck"><input type="checkbox" data-act="snNop" data-on="snTick" data-id="${esc(l.id)}" aria-label="Choose ${esc(leadName(l))}" ${SNW.sel.has(l.id) ? 'checked' : ''}></td>
      <td class="c-name"><i class="sn-dot" ${at.need ? 'title="Needs you"' : ''}></i><button class="sn-nm" data-act="slLeadOpen" data-id="${esc(l.id)}">${esc(leadName(l))}</button>${slPill(l)}</td><td class="c-stage">${snStageSel(l)}</td><td class="c-need">${esc(at.why)}</td><td class="c-ago">${esc(snAgo(l))}</td><td class="c-from">${esc(srcWords(l.src) || l.src || '')}</td>${slMoney() ? `<td class="c-worth tn">${snWorth(l)}</td>` : ''}</tr>`;
    })
    .join('')}</tbody></table></div>`;
}
A.snSort = ({ k }) => {
  SNW.sort = { by: k, up: SNW.sort.by === k ? !SNW.sort.up : true };
  render();
};
I.snTick = el => {
  SNW.sel[el.checked ? 'add' : 'delete'](el.dataset.id);
  render();
};
I.snAll = el => {
  SNW.sel = new Set(el.checked ? snRows().map(l => l.id) : []);
  render();
};
/* what can be done to several at once: the same changes, checks and refusals as before (08vz-salestidy.js) */
function snTicked() {
  const n = SNW.sel.size;
  if (!n) return '';
  const b = (k, w) => `<button class="btn sm ghost" data-act="snMany" data-k="${k}">${w}</button>`;
  return `<div class="sn-many" id="snMany"><b>${n} chosen</b>${sltOn() ? b('stage', 'Move to') + b('follow', 'Follow up') + b('tag', 'Tag') + (slTeam() ? b('assign', 'Give to someone') : '') + b('delete', 'Delete') : b('follow', 'Follow up')}${sltOn() ? b('csv', 'Export') : ''}<button class="link" data-act="snNone">Clear</button></div>`;
}
A.snNone = () => {
  SNW.sel.clear();
  render();
};
A.snMany = ({ k }) => {
  const ids = [...SNW.sel].filter(id => slLead(id));
  if (!ids.length) return;
  if (k === 'follow') return snFollow(ids);
  if (k === 'csv') {
    sltCsv(ids.map(slLead));
    return toast('Exported. The file holds their details: keep it somewhere safe.');
  }
  A.slBulk();
  if (!SLT.bulk) return;
  SLT.bulk.ids = ids;
  SLT.bulk.sel = new Set(ids);
  A.slBkDo({ k });
};
function snFollow(ids) {
  SNW.ids = ids;
  openSheet(
    `${sh('Follow up with ' + (ids.length === 1 ? leadName(slLead(ids[0])) : ids.length + ' people'))}<div class="sheet-b stack"><label class="f">What to do<input class="inp" id="snFlW" maxlength="80" value="Follow up"></label><div class="sl-picks">${followSet(
      SLS.settings,
    )
      .days.map(n => `<button class="sl-pick" data-act="snFlD" data-d="${slDayIn(n)}">${esc(nextWords(n))}</button>`)
      .join(
        '',
      )}</div><label class="f">Day<input class="inp" type="date" id="snFlOn" min="${today()}" value="${slDayIn(1)}"></label></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn" data-act="snFlGo" id="snFlGo">Save</button></div>`,
  );
}
A.snFlD = ({ d }) => {
  $('#snFlOn').value = d;
};
A.snFlGo = async (d, el) => {
  const what = ($('#snFlW').value || '').trim(),
    due = $('#snFlOn').value;
  if (!what || due < today()) return toast('Say what to do and choose a day.');
  el.disabled = true;
  let n = 0,
    why = '';
  const api = await slApi();
  for (const id of SNW.ids)
    try {
      await api.salesTaskSave(id, null, { what, due, who: slMe() });
      delete SLS.one[id];
      n++;
    } catch (e) {
      why = slWhy(e);
    }
  if (!n) {
    el.disabled = false;
    return toast(why);
  }
  SNW.sel.clear();
  await slLoad(true);
  closeAll();
  render();
  toast(
    `${n === 1 ? 'Follow-up' : n + ' follow-ups'} set for ${inDate(due)}.${why ? ' The rest did not save: ' + why : ''}`,
  );
};

function snList(rows, ctx) {
  return `<div class="card sn-list" id="snList">${rows.map(l => snRow(l, ctx)).join('')}</div>`;
}
function snRow(l, ctx) {
  const at = leadStands(l, ctx);
  return `<button class="sn-r ${l.id === SLS.open ? 'on' : ''}" data-act="slLeadOpen" data-id="${esc(l.id)}" ${l.id === SLS.open ? 'aria-current="true"' : ''}><i class="sn-dot ${at.need ? 'need' : ''}"></i><span class="sn-r-b"><span class="between"><b class="ell">${esc(leadName(l))}</b><span class="tiny muted">${esc(slStageOf(l).n)}</span></span><span class="small ${at.need ? '' : 'muted'}">${esc(at.why)}</span></span></button>`;
}

/* the board: what was said last and the one thing to do, on the card */
function snBoard(rows, ctx) {
  return `<div class="sn-board" id="snBoard" data-tour="sales.board">${fiveCols(SLS.stages, rows)
    .map(
      c =>
        `<section class="sl-col sn-col" data-k="${c.k}" ${c.drop ? `data-sl-drop="${esc(c.drop)}"` : ''}><header><b>${esc(c.n)}</b><span class="tn muted">${c.rows.length}</span>${slMoney() && c.worth ? `<span class="tiny muted sn-sum">${esc(moneyWords(c.worth, slCur()))}</span>` : ''}</header>${
          c.rows.map(l => snCard(l, c, ctx)).join('') || '<p class="small muted sn-emp">Nobody</p>'
        }</section>`,
    )
    .join('')}</div>`;
}
function snCard(l, c, ctx) {
  const at = leadStands(l, ctx),
    foot = [srcWords(l.src) || l.src, snWorth(l) && snWorth(l) + (l.kind === 'won' ? '' : ' expected')].filter(Boolean),
    btn = snCardBtn(l, at);
  return `<article class="sl-c sn-c ${at.need ? 'need' : ''}" draggable="true" data-sl-drag="${esc(l.id)}" data-act="slLeadOpen" data-id="${esc(l.id)}"><div class="between"><button class="sn-nm" data-act="slLeadOpen" data-id="${esc(l.id)}">${at.need ? '<i class="sn-dot"></i>' : ''}${esc(leadName(l))}</button><span class="tiny muted">${esc(agoShort(l.lastAt || l.at, Date.now()))}</span></div>${slPill(l)}${c.many ? `<span class="tiny muted">${esc(slStageOf(l).n)}</span>` : ''}<b class="small">${esc(at.why)}</b>${l.lastLine ? `<p class="small muted sn-said">${l.lastDir === 'us' ? 'You: ' : l.lastDir === 'them' ? '' : 'Note: '}${esc(l.lastLine)}</p>` : ''}${foot.length ? `<p class="tiny muted">${foot.join(' · ')}</p>` : ''}<div class="sn-c-a">${btn}<button class="icon-btn" data-act="slMoveMenu" data-id="${esc(l.id)}" aria-label="Move ${esc(leadName(l))}">${ic('swap')}</button></div></article>`;
}
function snCardBtn(l, at) {
  const b = (act, w, data) => `<button class="btn sm ghost" data-act="${act}" ${data}>${w}</button>`,
    id = `data-id="${esc(l.id)}"`;
  switch (at.act) {
    case 'draft':
    case 'nudge':
      return slAiOn()
        ? b('slAiReplies', at.act === 'draft' ? 'Draft a reply' : 'Draft a nudge', id)
        : b('slLeadOpen', 'Reply', id);
    case 'call':
      return b('slCallOpen', 'Open the call', `data-id="${esc(at.move.call.id)}"`);
    case 'end':
      return b('slnShowed', 'They showed', `data-id="${esc(at.move.call.id)}"`);
    case 'book':
      return b('slBook', 'Book the call', `data-lead="${esc(l.id)}"`);
    case 'invite':
      return l.sample ? '' : b('slInvite', 'Invite them', id);
    case 'link':
      return b('cgInviteCopy', 'Copy their link', `data-code="${esc(l.code)}"`);
    default:
      return b('slLeadOpen', 'Open', id);
  }
}

/* ---------- one person ---------- */
function snSplit(l) {
  const ctx = snCtx(),
    rows = snRows();
  if (!rows.some(x => x.id === l.id)) rows.unshift(l);
  return `<div class="sn-split"><aside class="card sn-side"><button class="link sn-back" data-act="slHome">${ic('chev-l')} Back to the ${snBoardOn() ? 'board' : 'table'}</button><div class="sn-list" id="snSide">${rows.map(x => snRow(x, ctx)).join('')}</div></aside>${snLead(l)}</div>`;
}
/* the list beside a person stays where it was scrolled to: the page is drawn again at every change */
function snKeepY() {
  const box = $('#snSide');
  if (!box) return;
  box.scrollTop = SNW.y;
  const cur = /** @type {HTMLElement} */ ($('#snSide .on'));
  if (cur && (cur.offsetTop < box.scrollTop || cur.offsetTop + cur.offsetHeight > box.scrollTop + box.clientHeight))
    box.scrollTop = cur.offsetTop - box.offsetTop;
  SNW.y = box.scrollTop;
  box.onscroll = () => (SNW.y = box.scrollTop);
}
/* the next move's own buttons; where there is something to write, Ember AI's draft leads and the box is below */
function snStrip(l, one) {
  const m = nextMove(l, slMoveCtx(l, one)),
    write = ['reply', 'answer', 'quiet', 'back', 'chase'].includes(m.k),
    acts = slMoveActs(l, m).filter(x => !/slFocusLog|slFocusDetails|slScripts|slChatWent/.test(x));
  if (write && slAiOn())
    acts.unshift(
      `<button class="btn sm" data-act="slAiReplies" data-id="${esc(l.id)}" id="snDraft">Draft it for me</button>`,
    );
  if (['lost', 'later', 'client'].includes(m.k) && !acts.length)
    return `<p class="small muted sn-quiet" id="slMove" data-k="${m.k}" data-tour="sales.move">${esc(m.head)}. ${esc(m.why)}</p>`;
  return `<section class="sn-next" id="slMove" data-k="${m.k}" data-tour="sales.move"><div><h2 id="slMoveHead">${esc(m.head)}</h2><p class="small">${esc(m.why)}</p></div>${acts.length ? `<div class="sn-next-a">${acts.slice(0, 3).join('')}</div>` : ''}</section>`;
}
function snLead(l) {
  const one = SLS.one[l.id];
  if (!one) slOneLoad(l.id);
  const ways = openChat(l),
    way = ways.find(w => w.ch !== 'phone' && w.ch !== 'call') || null,
    won = l.kind === 'won',
    open = SL_OPEN.includes(l.kind),
    det = SNW.det === l.id,
    yes = open && SLS.role !== 'setter' ? stageForKind(SLS.stages, 'won') : null,
    b = (act, w, data, id = '') =>
      `<button class="btn sm ghost" data-act="${act}" ${data} ${id ? `id="${id}"` : ''}>${w}</button>`;
  const head = `<div class="sn-h" id="slOneHead">${slDesk() ? '' : `<button class="icon-btn" data-act="slHome" aria-label="Back to Leads">${ic('chev-l')}</button>`}<div class="sn-h-n"><h1 id="slOneName">${esc(leadName(l))}</h1><p class="small muted">${[srcWords(l.src) || l.src, l.ig ? '@' + String(l.ig).replace(/^@/, '') : l.phone || l.email].filter(Boolean).map(esc).join(' · ')}</p></div>${slPill(l)}${snStageSel(l).replace('<select ', '<select id="slOneStage" ')}<button class="icon-btn" data-act="snMore" data-id="${esc(l.id)}" id="snMore" aria-label="More for ${esc(leadName(l))}">${ic('more')}</button></div>`;
  const talk = `<section class="card stack sn-write" id="slComp"><textarea class="inp" id="slText" rows="3" maxlength="4000" data-on="slText" aria-label="Write to ${esc(l.first || 'them')}, or note what was said" placeholder="Write to ${esc(l.first || 'them')}, or note what was said">${esc(SLO.words)}</textarea><div id="slSplitBox">${slnSplitHtml(l)}</div><div class="sn-write-a">${way ? `<a class="btn sm ember" id="snGo" href="${esc(way.href)}" target="_blank" rel="noopener noreferrer" data-act="snGo" data-ch="${way.ch}">Copy and open ${esc(way.label)}</a>` : `<button class="btn sm ember" id="snGo" data-act="snGo" data-ch="other">Copy it</button>`}<button class="btn sm ghost" data-act="snSay" data-as="them" id="snThem">They said this</button><button class="btn sm ghost" data-act="snSay" data-as="note" id="snNote">Save as a note</button></div></section>`;
  const quick = open
    ? `<div class="sn-quick" id="snQuick">${b('slBook', `${ic('cal')} Book a call`, `data-lead="${esc(l.id)}"`)}${b('slTask', `${ic('clock')} Follow up`, `data-lead="${esc(l.id)}"`)}${yes ? b('slMove', `${ic('check')} Said yes`, `data-id="${esc(l.id)}" data-to="${esc(yes.k)}"`, 'snYes') : ''}</div>`
    : '';
  const planned = one && one.tasks.some(t => !t.doneAt) ? slNextCard(l, one) : '',
    details = `<button class="sn-det" id="snDet" data-act="snDet" data-id="${esc(l.id)}" aria-expanded="${det}">Details and answers${ic(det ? 'chev-u' : 'chev-d')}</button>${
      det
        ? `<div class="sn-more stack" id="snDetails">${slJourney(l, one)}${slGlance(l, one)}${slcLeadCard(l)}${SLS.sample ? '' : callWordsCard('lead', l.id)}${slcQualCard(l)}${slcFormsCard(l)}${slDetails(l).replace('<details', '<details open')}${slPeople(l)}${slEnd(l)}</div>`
        : ''
    }`;
  return `<div class="sn-lead stack" id="slOne" data-id="${esc(l.id)}">${head}${slDesk() ? '' : slSampleNote()}${snStrip(l, one)}${won ? slaTrackCard(l) + slxSaleCard(l) : ''}${slTimeline(l, one)}${slnLadder(l)}${talk}${slnNextStrip(l)}${quick}${planned}${details}</div>`;
}
A.snDet = ({ id }) => {
  SNW.det = SNW.det === id ? '' : id;
  render();
};
/* The words are copied, the other app opens at them, and what was written is kept in the conversation as said.
   A press with nothing written only opens the app. */
A.snGo = async ({ ch }) => {
  const t = (SLO.words || '').trim();
  if (!t) {
    if (ch === 'other') toast('Write something first.');
    return;
  }
  copyText(t, ch === 'other' ? 'Copied and saved.' : `Copied and saved. Paste it into ${chWords(ch) || 'the app'}.`);
  await snKeep(t, 'us', ch);
};
A.snSay = async ({ as }, el) => {
  const t = (SLO.words || '').trim();
  if (!t) return toast('Write it in the box first.');
  if (el) el.disabled = true;
  const l = slLead(SLS.open);
  await snKeep(t, as, (openChat(l)[0] || { ch: 'other' }).ch);
  if (el) el.disabled = false;
};
async function snKeep(t, as, ch) {
  const id = SLS.open,
    need = snNeeds().map(l => l.id);
  try {
    await (
      await slApi()
    ).salesLog(
      id,
      as === 'note' ? 'note' : 'talk',
      as === 'note' ? { t: t.slice(0, 2000) } : { t, ch, dir: as, paste: t.includes('\n') },
    );
    if ((SLO.words || '').trim() === t) SLO.words = '';
    SLS.went = null;
    if (as === 'us') {
      slnAfter(id, 'talk');
      // answered from the list of people waiting: the next one is a press away
      const next = need.find(x => x !== id && need.indexOf(x) > need.indexOf(id)) || need.find(x => x !== id);
      SNW.next = need.includes(id) && next ? { id, next } : null;
    }
    await slOneFresh(id);
    if (as === 'note') toast('Note saved.', 'good');
    if (as === 'them') toast('Saved. It is your turn to answer.', 'good');
    const nx = SNW.next && SNW.next.id === id && slLead(SNW.next.next);
    if (nx && as === 'us')
      toast('Saved.', 'good', { act: 'slLeadOpen', label: 'Next: ' + (nx.first || leadName(nx)), data: { id: nx.id } });
  } catch (e) {
    toast(slWhy(e));
  }
}
A.snMore = ({ id }, el) => {
  const l = slLead(id),
    one = SLS.one[id];
  if (!l) return;
  openMenu(el, [
    { act: 'slScripts', data: { id }, label: 'Saved replies', icon: 'pen' },
    ...(leadFormsOf(SLS.settings).length ? [{ act: 'snForms', data: { id }, label: 'Send a form', icon: 'copy' }] : []),
    ...(slAiOn() && one && one.events.length > 2
      ? [{ act: 'slAiSum', data: { id }, label: 'Sum up with Ember AI', icon: 'spark' }]
      : []),
    ...(slTeam() || (slOwner() && sltOn())
      ? [
          {
            act: 'snOne',
            data: { id, k: slTeam() ? 'assign' : 'tag' },
            label: slTeam() ? 'Give to someone in my team' : 'Tag',
            icon: 'users',
          },
        ]
      : []),
    ...(sltOn() ? [{ act: 'slDups', label: 'Same person twice?', icon: 'users' }] : []),
    { act: 'snEdit', data: { id }, label: 'Edit details', icon: 'edit' },
    ...(slOwner() && !l.sample ? [{ act: 'slDelAsk', data: { id }, label: 'Delete', icon: 'trash' }] : []),
  ]);
};
A.snOne = ({ id, k }) => {
  SNW.sel = new Set([id]);
  A.snMany({ k });
  SNW.sel.clear();
};
const snShow = (id, sel) => {
  SNW.det = id;
  render();
  const e = $(sel);
  if (e) e.scrollIntoView({ block: 'start' });
};
A.snForms = ({ id }) => snShow(id, '#slcForms');
A.snEdit = ({ id }) => snShow(id, '#slDetails');

/* ---------- Calls ---------- */
function snCalls() {
  if (!SLC.state && !SNW.asked && !SLS.sample) {
    SNW.asked = 1;
    slcState().then(() => S.tab === 'biz' && drawSoon());
  }
  const st = SLC.state,
    types = callTypes(SLS.settings).filter(t => t.on !== false && t.pub !== false),
    url = st && st.slug && types.length ? bookLink(slcBase(), st.slug, types.length === 1 ? types[0].id : '') : '',
    live = !!(st && st.live && st.on && url),
    can = slOwner() && !SLS.sample;
  const link =
    !callTypes(SLS.settings).length || SLS.sample
      ? ''
      : live
        ? `<section class="card stack sn-book" id="snBook"><h2>Your booking link</h2><p class="small sn-url">${esc(url.replace(/^https?:\/\//, ''))}</p><div class="sn-write-a"><button class="btn sm ember" data-act="slcLinkCopy" data-u="${esc(url)}" id="snBookCopy">${ic('copy')} Copy link</button>${can ? `<button class="btn sm ghost" data-act="slCallsEd" data-tab="hours">Hours</button>` : ''}<button class="btn sm ghost" data-act="tab" data-tab="ccal">See my calendar</button></div></section>`
        : can && st
          ? `<section class="card stack sn-book" id="snBook"><h2>Your booking link</h2><p class="small muted">Not on yet, so nobody can book a call by themselves.</p><div class="sn-write-a"><button class="btn sm" data-act="slCallsEd" data-tab="pages">Turn it on</button><button class="btn sm ghost" data-act="slCallsEd" data-tab="hours">Hours</button></div></section>`
          : '';
  return `<div class="stack sn-calls">${link}${slnEndCard()}${slCalls()}</div>`;
}

/* ---------- Results ---------- */
function snResults() {
  const p = slrPeriod(),
    { r } = srRanges(p, today()),
    d = SLR.data[slrKey()];
  if (!d || SLR.err) return slReport();
  const x = d.now,
    cash = slrCash() && 'contracted' in x,
    max = Math.max(1, x.leads || 0, x.showed || 0, x.won || 0),
    bar = (k, w, n) =>
      `<div class="sn-bar3" data-k="${k}"><span>${w}</span><span class="slr-bar"><i style="width:${n ? Math.max(3, Math.round((100 * n) / max)) : 0}%"></i></span><b class="tn">${n || 0}</b></div>`;
  return `<div class="stack" id="snResults"><div class="slr-top" id="slrTop" data-tour="sales.report"><label class="slr-per"><span class="tiny muted">Period</span><select class="inp" id="slrP" data-on="slrP" aria-label="The period">${SR_PERIODS.map(([k, w]) => `<option value="${k}" ${k === p ? 'selected' : ''}>${esc(w)}</option>`).join('')}</select></label><button class="btn sm ghost" data-act="slrCsv" id="slrCsv">Export</button></div>
    <section class="card stack" id="snHead"><h2 id="snLine">${esc(resultsLine(x, cash && x.contracted ? moneyWords(x.contracted, slCur()) + ' agreed' : ''))}</h2>${bar('leads', 'Leads', x.leads)}${bar('showed', 'Had a call', x.showed)}${bar('won', 'Joined', x.won)}</section>
    ${snFrom(d, r, cash)}${slnDayCard()}
    <button class="sn-det" id="snRest" data-act="snRest" aria-expanded="${SNW.more}">Everything else: rates, reply time, why people said no, money${ic(SNW.more ? 'chev-u' : 'chev-d')}</button>${
      SNW.more ? `<div class="stack sn-rest" id="snRestB">${slReport(true)}</div>` : ''
    }</div>`;
}
/* where they came from, or who brought them, in the four figures that answer "what is working"; the whole table is
   under Everything else */
function snFrom(d, r, cash) {
  const by = slrBy(),
    bys = slrBys(),
    rows = srBreak(d.parts, /** @type {any} */ (by), k => (by === 'src' ? srcWords(k) || k : slWho(k)));
  return `<section class="card stack" id="snFrom"><div class="between slr-ph"><h2>${by === 'src' ? 'Where they came from' : 'By person'}</h2>${
    bys.length > 1
      ? `<div class="seg slr-seg" role="group" aria-label="Break it down by">${bys.map(([k, w]) => `<button type="button" data-act="slrBy" data-k="${k}" aria-pressed="${k === by}">${w}</button>`).join('')}</div>`
      : ''
  }</div>${
    rows.length
      ? `<table class="sn-from"><thead><tr><th scope="col">${by === 'src' ? 'Source' : 'Person'}</th><th scope="col">Leads</th><th scope="col">Joined</th>${cash ? '<th scope="col">Agreed</th>' : ''}</tr></thead><tbody>${rows
          .map(
            x =>
              `<tr><th scope="row">${x.k ? `<button class="link" data-act="slrRow" data-k="${esc(x.k)}">${esc(x.label)}</button>` : esc(x.label)}</th><td class="tn">${x.leads || 0}</td><td class="tn">${x.won || 0}</td>${cash ? `<td class="tn">${esc(moneyWords(x.contracted || 0, slCur()))}</td>` : ''}</tr>`,
          )
          .join('')}</tbody></table><p class="tiny muted">Tap a name to see those people.</p>`
      : `<p class="empty">Nobody new in ${esc(lowerFirst(r.label))}.</p>`
  }</section>`;
}
A.snRest = () => {
  SNW.more = !SNW.more;
  render();
};

/* ---------- settings and help: one button each ---------- */
A.snSet = (d, el) => {
  const can = slOwner() && !SLS.sample,
    go = (k, label, icon) => ({ act: 'slSetupGo', data: { k }, label, icon });
  openMenu(el, [
    ...(can
      ? [
          go('calls', 'Calls and booking', 'cal'),
          go('offers', 'Packages', 'card'),
          go('scripts', 'Saved replies', 'pen'),
          go('qual', 'Questions and forms', 'copy'),
          go('stages', 'Stages and follow-ups', 'sliders'),
          ...(typeof mkMailOn === 'function' && mkMailOn()
            ? [{ act: 'mkOpen', data: { sub: 'sets' }, label: 'Emails that follow up for you', icon: 'send' }]
            : []),
          ...(cnOn() ? [{ act: 'cnOpen', label: 'Connected tools', icon: 'link' }] : []),
          { act: 'slSetup', label: 'All Sales settings', icon: 'menu' },
        ]
      : [{ act: 'slScripts', label: 'Saved replies', icon: 'pen' }]),
    ...(LS.get(SN_KEY) ? [{ act: 'snTurn', label: 'Go back to the older Sales', icon: 'undo' }] : []),
  ]);
};
A.snHelp = (d, el) =>
  openMenu(el, [
    ...(tuOn() ? [{ act: 'ahTour', data: { a: 'sales' }, label: 'Show me round', icon: 'play' }] : []),
    ...(askOn() ? [{ act: 'askOpen', label: 'Ask how to do something', icon: 'spark' }] : []),
    SLS.sample
      ? { act: 'slSampleOff', label: 'Back to your own people', icon: 'users' }
      : { act: 'slSampleOn', label: 'See it with sample people', icon: 'users' },
    { act: 'ahHow', data: { a: 'sales' }, label: 'How Sales works', icon: 'book' },
  ]);

/* ---------- Said yes: the sale, Money and the invitation in one ---------- */
let SY = null;
function snYes(l, s) {
  const offers = slOffersOf(SLS.settings),
    was = offers.find(o => o.n === l.offer) || offers[0];
  SLS.mv = { id: l.id, to: s.k, from: l.stage, shut: slOpenTasks(l).map(t => t.id) };
  SY = {
    id: l.id,
    to: s.k,
    oid: was ? was.id : '',
    name: '',
    me: '',
    amt: was ? '' : l.value != null ? String(l.value) : '',
    every: '',
    how: 'bank',
    paid: false,
    busy: false,
  };
  openSheet(
    `${sh(leadName(l) + ' said yes')}<div class="sheet-b stack" id="syB"></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="syGo" id="syGo">${syInvites(l) ? 'Save and make their invite' : 'Save'}</button></div>`,
  );
  syDraw();
}
const syInvites = l => !l.sample && !SLS.sample && !l.link && !l.code && coachingOn() && SLS.ws === Store.uid;
/* what was chosen as an offer: a package of theirs, or something else with the figure they typed */
const syOffer = () =>
  slOffersOf(SLS.settings).find(o => o.id === SY.oid) ||
  (SY.every === 'month' ? { n: SY.name, fee: SY.amt, every: 'month' } : { n: SY.name });
const syMoney = () => yesMoney(syOffer(), SY.amt);
function syDraw() {
  const b = $('#syB');
  if (!b || !SY) return;
  const l = slLead(SY.id),
    offers = slOffersOf(SLS.settings),
    cash = slxCash() && slMoney(),
    o = offers.find(x => x.id === SY.oid),
    fee = o && Number(o.fee) > 0,
    price = x =>
      !cash
        ? ''
        : Number(x.fee) > 0
          ? moneyWords(x.fee, slCur()) + ' ' + ((TERM_EVERY.find(e => e[0] === (x.every || 'month')) || [])[2] || '')
          : x.value != null
            ? moneyWords(x.value, slCur())
            : '',
    pick = (id, n, p) =>
      `<button class="sy-o" data-act="syPick" data-id="${esc(id)}" aria-pressed="${SY.oid === id}"><b>${esc(n)}</b><span class="small muted">${esc(p)}</span></button>`,
    m = syMoney();
  b.innerHTML = `<div class="f"><span>What did they buy?</span><div class="sy-os">${offers.map(x => pick(x.id, x.n, price(x))).join('')}${offers.length ? pick('', 'Something else', '') : ''}</div></div>
    ${o ? '' : `<label class="f">In a few words<input class="inp" id="syName" data-on="syF" data-k="name" maxlength="60" value="${esc(SY.name)}" placeholder="Such as: 12 weeks of coaching"></label>`}
    ${
      cash
        ? `<div class="sl-two"><label class="f">${fee || SY.every === 'month' ? 'Each payment' : 'In total'}, in ${esc(slCur())}<input class="inp" id="syAmt" data-on="syF" data-k="amt" inputmode="decimal" maxlength="10" value="${esc(SY.amt)}" placeholder="${o ? esc(String(o.fee || o.value || '')) : 'Such as 540'}"></label>${
            o
              ? ''
              : `<label class="f">How often<select class="inp" data-on="syF" data-k="every"><option value="">Once</option><option value="month" ${SY.every ? 'selected' : ''}>Every month</option></select></label>`
          }</div>
      <div class="f"><span>How do they pay?</span><div class="sl-picks">${[
        ['bank', 'Bank transfer'],
        ['cash', 'Cash'],
        ['link', 'Payment link'],
        ['other', 'Another way'],
      ]
        .map(
          ([k, w]) =>
            `<button class="sl-pick" data-act="syHow" data-k="${k}" aria-pressed="${SY.how === k}">${w}</button>`,
        )
        .join('')}</div></div>
      <button class="chk" id="syPaid" data-act="syPaid" aria-pressed="${SY.paid}"><span class="tb"></span><span id="syPaidW">${m.first ? `The first payment, ${esc(moneyWords(m.first, slCur()))}, is already in` : 'The first payment is already in'}</span></button>`
        : ''
    }
    ${syInvites(l) && !P.coachName ? `<label class="f">Your name, as they will see it on the invitation<input class="inp" id="syMe" data-on="syF" data-k="me" maxlength="40" value="${esc(SY.me)}" autocomplete="name"></label>` : ''}
    <p class="small muted">${syInvites(l) ? (cash ? 'This puts them in Money and opens an invitation to send them. ' : 'This opens an invitation to send them. ') + (o && (o.pkg || o.prog) ? 'What the package starts is ready for the day they join.' : '') : cash ? 'This puts them in Money.' : 'This marks them as joined.'}</p>`;
}
A.syPick = ({ id }) => {
  SY.oid = id || '';
  SY.amt = '';
  syDraw();
};
A.syHow = ({ k }) => {
  SY.how = k;
  syDraw();
};
A.syPaid = () => {
  SY.paid = !SY.paid;
  syDraw();
};
I.syF = el => {
  SY[el.dataset.k] = el.value;
  if (el.tagName === 'SELECT') return syDraw();
  const m = syMoney(),
    w = $('#syPaidW');
  if (w)
    w.textContent = m.first
      ? `The first payment, ${moneyWords(m.first, slCur())}, is already in`
      : 'The first payment is already in';
};
A.syGo = async (d, el) => {
  const y = SY,
    l = y && slLead(y.id);
  if (!l || y.busy) return;
  const amt = y.amt.trim().replace(',', '.'),
    o = slOffersOf(SLS.settings).find(x => x.id === y.oid),
    n = (o ? o.n : y.name).trim();
  if (amt && !/^\d+(\.\d{1,2})?$/.test(amt)) return toast('Write the amount as a number, such as 540.');
  if (!n) return toast('Say what they bought.');
  if ($('#syMe') && !y.me.trim()) return toast('Add your name, as they will see it on the invitation.');
  y.amt = amt;
  const m = syMoney(),
    cash = slxCash() && slMoney();
  if (y.paid && !m.first) return toast('Write how much they paid.');
  y.busy = true;
  el.disabled = true;
  const plan = m.gen ? slPlanMake({ ...m.gen, first: today(), every: 'month' }) : null,
    first =
      plan &&
      (plan.dep
        ? { ref: 'dep', amount: plan.dep.amount }
        : plan.inst[0] && { ref: plan.inst[0].id, amount: plan.inst[0].amount });
  let moved = false,
    left = '';
  try {
    const api = await slApi();
    await api.salesMove(y.id, y.to, { ...(m.value != null ? { value: m.value } : {}), offer: n });
    moved = true;
    for (const t of SLS.mv.shut || []) await api.salesTaskDone(t, true).catch(() => {});
    const s = await slxSaleLoad(y.id, true);
    if (s && plan) {
      SLX.sale[y.id] = await api.salesSaleSave(y.id, {
        offer: n,
        note: s.note || '',
        value: m.value == null ? '' : String(m.value),
        plan,
      });
      if (y.paid && cash && first) {
        const got = await api.salesPayPut(s.id, {
          amount: first.amount,
          on: today(),
          how: y.how,
          ref: first.ref,
          note: '',
        });
        if (got) SLX.sale[y.id] = got;
      }
    }
  } catch (e) {
    left = slWhy(e);
  }
  if (!moved) {
    y.busy = false;
    el.disabled = false;
    return toast(left);
  }
  TRN.at = 0; // Money reads the sale again the next time it is asked for
  delete SLS.one[y.id];
  const goInvite = syInvites(l) && !left;
  await slLoad(true);
  if (!goInvite) {
    closeAll();
    render();
    return toast(
      left ? `${leadName(l)} is marked as joined, but the payment was not saved: ${left}` : `${leadName(l)} joined.`,
      left ? '' : 'good',
    );
  }
  render();
  const s = SLX.sale[y.id];
  SLX.ed = {
    lead: y.id,
    id: s && s.id,
    offer: n,
    oid: y.oid,
    value: m.value == null ? '' : String(m.value),
    note: (s && s.note) || '',
    plan: (s && s.plan) || plan,
    gen: {},
    pay: null,
    dirty: false,
    fee: (o && Number(o.fee) > 0) || y.every === 'month' ? String(amt || (o && o.fee) || '') : '',
    go: true,
    me: y.me.trim(),
  };
  A.slxInvite();
};
