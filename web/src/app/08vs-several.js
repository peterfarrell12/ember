/* Choosing several things in the Library and assigning them together (rules in several.js).

   "Choose several" is above every list of the Library that has an Assign button. While it is on, a row is ticked
   instead of opened, and what is ticked stays ticked from shelf to shelf and through a search, so a new client's
   programme, first phase, recipe book and habits can be picked out and given in one go: one list of clients, one first day.

   Nothing about what is sent changed. Each thing goes by the flow its kind always had: a programme and a rehab plan
   are offered, a phase and a meal plan with weeks start on the day, a habit or a stack is a copy of the client's
   own, and anything else is sent to the clients chosen. A client who cannot be given one of them is told apart in
   the list, never left out silently. */
const LBM = { on: false, ids: [], sel: new Set(), tag: '', going: false };
const lbmOn = () => guided() && LBM.on;
const lbmKind = key => {
  if (key[0] !== 'i') return severalKind(key);
  const it = lbItemOf(key);
  return it ? severalKind(key, { pkg: isPkg(it), dated: it.kind === 'menu' && planDated(it.body || {}) }) : null;
};
/* the thing behind a key, by the name it has in the Library */
const lbmRow = key =>
  lbMine().find(r => r.key === key) ||
  lbEmbers().find(r => r.key === key) || { key, n: 'Something no longer in your Library', gone: true };

/* the line above a list: a way in, and while choosing how many and the one Assign */
function lbmLine(rows) {
  if (!guided()) return '';
  if (!LBM.on)
    return rows.filter(r => lbmKind(r.key)).length > 1
      ? `<div class="lbm-l"><button class="link" data-act="lbmStart">Choose several</button></div>`
      : '';
  return `<div class="lbm-l on" id="lbmBar">${lbmLineIn()}</div>`;
}
const lbmLineIn = () => {
  const n = LBM.ids.length;
  return `<span class="small" role="status">${n ? `<b class="tn">${n}</b> chosen` : 'Tick what you want to assign'}</span><span class="row" style="gap:8px"><button class="btn sm ghost" data-act="lbmStop">Cancel</button><button class="btn sm ember" data-act="lbmAssign" id="lbmGo" ${n ? '' : 'disabled'}>Assign${n ? ' ' + n : ''}</button></span>`;
};
/* the tick at the start of a row */
const lbmTick = r =>
  !lbmOn()
    ? ''
    : lbmKind(r.key)
      ? `<button class="chk lbm-t" data-act="lbmPick" data-id="${esc(r.key)}" aria-pressed="${LBM.ids.includes(r.key)}" aria-label="Choose ${esc(r.n)}"><span class="tb"></span></button>`
      : '<span class="lbm-t none"></span>';
A.lbmStart = () => {
  Object.assign(LBM, { on: true, ids: [], sel: new Set(), tag: '' });
  render();
};
A.lbmStop = () => {
  LBM.on = false;
  LBM.ids = [];
  render();
};
A.lbmPick = ({ id }) => {
  const kind = lbmKind(id);
  if (!kind) return toast('This one is not assigned from here.');
  if (LBM.ids.includes(id)) LBM.ids = LBM.ids.filter(x => x !== id);
  else {
    const no = severalClash(LBM.ids.map(lbmKind), kind);
    if (no) return toast(no);
    LBM.ids = LBM.ids.concat([id]);
  }
  for (const b of document.querySelectorAll('button.lbm-t'))
    b.setAttribute('aria-pressed', String(LBM.ids.includes(/** @type {HTMLElement} */ (b).dataset.id)));
  if ($('#lbmBar')) $('#lbmBar').innerHTML = lbmLineIn();
};

/* ---------- who they go to, and from when ---------- */
const lbmWho = c => ({ kind: c.kind, linked: !!(c.link && cgLinked(c)) });
A.lbmAssign = () => {
  LBM.ids = LBM.ids.filter(k => lbmKind(k) && !lbmRow(k).gone);
  if (!LBM.ids.length) return toast('Tick what you want to assign first.');
  if (!lbClients().length) return toast('Add a client first, then assign it to them.');
  LBM.sel = new Set();
  LBM.tag = '';
  const kinds = LBM.ids.map(lbmKind),
    rows = LBM.ids.map(lbmRow),
    says = [
      kinds.includes('prog') ? 'The programme is offered and starts when they accept.' : '',
      kinds.includes('rehab') ? 'The rehab plan is offered in place of the one they have.' : '',
      kinds.includes('menu')
        ? 'The meal plan takes over on its first day, in place of any plan of yours lined up from then.'
        : '',
      kinds.includes('pkg') ? 'Someone already on the phase keeps their place in it.' : '',
    ].filter(Boolean);
  openSheet(
    `${sh('Assign ' + lbPl(rows.length, 'thing'))}<div class="sheet-b"><div class="card lbm-what" id="lbmWhat">${rows.map(r => `<div class="between small"><b class="ell">${esc(r.n)}</b><span class="muted">${esc(r.kind)}</span></div>`).join('')}</div>
      ${severalDated(kinds) ? `<label class="f">First day<input class="inp" type="date" id="lbmD" value="${today()}" min="${today()}" max="${addDays(today(), 365)}"></label><p class="tiny muted">For what starts on a day. The rest they have straight away.</p>` : ''}
      ${says.length ? `<p class="small muted">${says.join(' ')}</p>` : ''}
      <div id="lbmWho"></div></div>
    <div class="sheet-f"><button class="btn" data-act="lbmGo" id="lbmSend">Assign</button></div>`,
    true,
  );
  lbmDraw();
};
const lbmCan = c => LBM.ids.filter(k => severalCan(lbmWho(c), lbmKind(k)));
const lbmShown = () => lbClients().filter(c => !LBM.tag || coTagsOf(c).includes(LBM.tag));
function lbmDraw() {
  const box = $('#lbmWho');
  if (!box) return;
  const cs = lbmShown(),
    ok = cs.filter(c => lbmCan(c).length),
    tags = coAllTags();
  box.innerHTML = `${
    tags.length
      ? `<div class="chips">${[['', 'Everyone']]
          .concat(tags.map(t => [t, t]))
          .map(
            ([v, l]) =>
              `<button class="chip-b" data-act="lbmTag" data-t="${esc(v)}" aria-pressed="${LBM.tag === v}">${esc(l)}</button>`,
          )
          .join('')}</div>`
      : ''
  }<div class="between"><span class="small muted">${LBM.sel.size ? LBM.sel.size + ' chosen' : 'Choose who'}</span>${ok.length ? `<button class="link" data-act="lbmAll">${ok.every(c => LBM.sel.has(c.id)) ? 'Choose none' : 'Choose all ' + ok.length}</button>` : ''}</div>
    <div class="list">${cs
      .map(c => {
        const can = lbmCan(c).length,
          note = severalNote(can, LBM.ids.length);
        return `<button class="chk lb-gc" data-act="lbmOne" data-id="${c.id}" aria-pressed="${LBM.sel.has(c.id)}" ${can ? '' : 'disabled'}><span class="tb"></span><span class="grow"><b>${esc(c.name)}</b> ${kindPill(c)}${note ? `<span class="small muted" style="display:block">${note}</span>` : ''}</span></button>`;
      })
      .join('')}</div>`;
  const go = $('#lbmSend');
  if (go) go.textContent = LBM.sel.size ? 'Assign to ' + lbPl(LBM.sel.size, 'client') : 'Assign';
}
A.lbmTag = ({ t }) => {
  LBM.tag = t;
  lbmDraw();
};
A.lbmOne = ({ id }) => {
  if (LBM.sel.has(id)) LBM.sel.delete(id);
  else LBM.sel.add(id);
  lbmDraw();
};
A.lbmAll = () => {
  const ok = lbmShown().filter(c => lbmCan(c).length),
    all = ok.every(c => LBM.sel.has(c.id));
  for (const c of ok) all ? LBM.sel.delete(c.id) : LBM.sel.add(c.id);
  lbmDraw();
};

/* ---------- each thing, the way its kind goes ---------- */
/* one thing to these clients: true when it reached every one of them */
async function lbmSendOne(key, cs, start) {
  const kind = lbmKind(key),
    id = key.slice(2),
    links = cs.map(c => c.link).filter(Boolean);
  if (kind === 'prog' || kind === 'rehab') {
    let all = true;
    for (const c of cs) all = !!(await assignItem(c.id, kind, id, start, true)) && all;
    return all;
  }
  if (kind === 'habit') {
    const sv = hlGet(id);
    if (!sv) return false;
    let all = true;
    for (const c of cs) {
      const now = getClient(c.id),
        list = recOf(c.id).habits || [];
      if (list.some(h => h.lib === sv.lid && (!h.to || h.to >= start))) continue; // they have it already
      const next = list.concat([
        {
          id: 'h' + hashStr(sv.lid + ':' + c.id + ':' + Date.now()),
          ...hbBare(sv),
          lib: sv.lid,
          from: start,
          to: sv.len ? endOf(start, sv.len) : '',
        },
      ]);
      all = !!now && (await hbSendTo(now, next)) && all;
    }
    saveCO();
    return all;
  }
  if (kind === 'stack') {
    const t = (CO.stacks || []).find(x => x.sid === id);
    if (!t) return false;
    let all = true;
    for (const c of cs) {
      const next = giveStack(skOfClient(c), t);
      all = next.length <= STACK_MAX && (await skPut(c, next)) && all;
    }
    return all;
  }
  const it = lbItemOf(key);
  if (!it || !links.length) return false;
  const api = await cgApi();
  if (kind === 'pkg') {
    const on = new Set(pkgPeople(id).map(x => x.c.link)),
      fresh = links.filter(l => !on.has(l));
    if (fresh.length) await pkgStartChain(api, id, fresh, start);
    return true;
  }
  if (kind === 'menu') {
    await mpStartWith(api, it, links, Object.fromEntries(links.map(l => [l, start])));
    return true;
  }
  const b = it.body || {};
  // whoever gets a book or a menu gets the recipes in it
  await ktSpread([id].concat(it.kind === 'book' ? b.ids || [] : it.kind === 'menu' ? mpRids(b) : []), {
    all: false,
    tags: [],
    ids: links,
  });
  return true;
}
A.lbmGo = async () => {
  if (LBM.going) return;
  if (!LBM.sel.size) return toast('Choose at least one client.');
  const start = $('#lbmD') ? $('#lbmD').value : today();
  if (!isDay(start) || start < today()) return toast('Pick a first day, today or later.');
  const cs = lbClients().filter(c => LBM.sel.has(c.id)),
    keys = LBM.ids.slice(),
    // a client's own plan of what they get is read before anything goes, so a list redrawn meanwhile changes nothing
    plan = keys.map(k => ({ k, n: lbmRow(k).n, cs: cs.filter(c => severalCan(lbmWho(c), lbmKind(k))) })),
    go = $('#lbmSend');
  LBM.going = true;
  go.disabled = true;
  go.textContent = 'Assigning…';
  const missed = [];
  let lapsed = false;
  for (const p of plan) {
    if (!p.cs.length) continue;
    try {
      if (!(await lbmSendOne(p.k, p.cs, start))) missed.push(p);
    } catch (e) {
      if (e && /plan_lapsed/.test(e.message || '')) lapsed = true;
      missed.push(p);
    }
  }
  try {
    if (libOn() && keys.some(k => k[0] === 'i')) {
      await libRefresh();
      if (keys.some(k => k[0] === 'i' && (lbItemOf(k) || {}).kind === 'link')) await libLegacySync();
    }
  } catch (e) {
    /* what went has gone: the list catches up the next time it is read */
  }
  LBM.going = false;
  closeSheet();
  // what did not go stays ticked, so trying again is one press
  LBM.ids = missed.map(p => p.k);
  LBM.on = !!LBM.ids.length;
  render();
  toast(
    lapsed
      ? 'Your plan has lapsed: renew it to start something new.'
      : severalDone(
          plan.filter(p => p.cs.length).length,
          cs.length,
          missed.map(p => p.n),
        ),
    missed.length ? '' : 'good',
  );
};
