/* Keeping a pipeline tidy (Sales round 4 of "Sales area: the build plan", approved by the owner 15 December
   2026): bringing people in from a file or a paste, the same person twice, several leads changed at once, the
   list taken away as a CSV, and saved views. The first four are the owner's only, here and in the database
   (20270125100000_sales_tidy.sql); a saved view is anyone's own and is kept on the device, since it holds
   choices and never people. The rules are in salestidy.js.
   - A file is read on the device. Nothing in it is guessed: a row with no name or a bad email says so, and
     someone already in the pipeline is never added twice. The source is the one word chosen for the file.
   - Joining two leads keeps everything both held; what the kept one already says always stands.
   - Ember still sends nothing to anyone: bringing a list in emails nobody, and says so. */
const SLT = { imp: null, dup: null, bulk: null };
const sltOn = () => slOwner() && !SLS.sample;
const sltKey = () => 'ember:slViews:' + ((Store && Store.uid) || 'me');
const sltViews = () => viewsClean(LS.get(sltKey()) || []);

/* ---------- the row of tools over the list ---------- */
function slToolsRow() {
  const views = sltViews(),
    on = Object.keys(SLS.f).some(k => SLS.f[k]) || SLS.q,
    cur = views.find(v => viewIs(v, SLS.f, SLS.q)),
    dups = sltOn() ? dupGroups(SLS.leads).length : 0,
    chips = views
      .map(
        v =>
          `<button class="sl-vw ${cur && cur.id === v.id ? 'on' : ''}" data-act="slViewUse" data-id="${esc(v.id)}" aria-pressed="${!!(cur && cur.id === v.id)}">${esc(v.n)}</button>`,
      )
      .join(''),
    save =
      on && !cur && views.length < SL_VIEWS_MAX
        ? `<button class="link" data-act="slViewSave" id="slViewSave">${ic('star')} Save this view</button>`
        : '',
    drop = cur
      ? `<button class="link" data-act="slViewDrop" data-id="${esc(cur.id)}" id="slViewDrop">Remove this view</button>`
      : '',
    tools = sltOn()
      ? `<div class="sl-tools-r"><button class="btn sm ghost" data-act="slBulk" id="slBulkBtn">${ic('check')} Change several</button><button class="btn sm ghost" data-act="slImport" id="slImportBtn">${ic('upload')} Bring in a list</button><button class="btn sm ghost" data-act="slExport" id="slExportBtn">${ic('out')} Export</button>${typeof mkMailOn === 'function' && mkMailOn() && filterAud(SLS.f) ? `<button class="btn sm ghost" data-act="slMailGroup" id="slMailGroup">${ic('send')} Email this group</button>` : ''}</div>`
      : '';
  if (!chips && !save && !tools && !dups) return '';
  return `<div class="sl-tools" id="slTools">${chips || save || drop ? `<div class="sl-vws" id="slViews" aria-label="Saved views">${chips}${save}${drop}</div>` : ''}${tools}${
    dups
      ? `<p class="small sl-dupn" id="slDupNote">${ic('users')}<span>${dups === 1 ? 'One person looks' : dups + ' people look'} to be here twice. <button class="link" data-act="slDups">Look at ${dups === 1 ? 'them' : 'each'}</button></span></p>`
      : ''
  }</div>`;
}
A.slViewSave = () => {
  openSheet(
    `${sh('Save this view')}<div class="sheet-b stack"><label class="f">A name for it<input class="inp" id="slViewN" maxlength="30" placeholder="Such as: Instagram, going quiet"></label><p class="tiny muted">It keeps the filters and the search, never the people, on this device.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn" data-act="slViewSaveGo" id="slViewSaveGo">Save</button></div>`,
  );
  setTimeout(() => $('#slViewN') && $('#slViewN').focus(), 50);
};
A.slViewSaveGo = () => {
  const v = viewClean({ n: ($('#slViewN') || {}).value, f: SLS.f, q: SLS.q });
  if (!v) return toast('Give the view a name.');
  LS.set(sltKey(), viewsClean([...sltViews().filter(x => x.id !== v.id), v]));
  closeSheet();
  render();
};
A.slViewUse = ({ id }) => {
  const v = sltViews().find(x => x.id === id);
  if (!v) return;
  const same = viewIs(v, SLS.f, SLS.q);
  SLS.f = same ? {} : { ...v.f };
  SLS.q = same ? '' : v.q;
  if (slView() === 'today') SLS.view = 'list';
  render();
};
A.slViewDrop = ({ id }) => {
  LS.set(
    sltKey(),
    sltViews().filter(x => x.id !== id),
  );
  render();
};

/* ---------- the list as a file ---------- */
function sltCsv(leads) {
  saveFile(
    'ember-leads-' + today() + '.csv',
    leadsCsv(leads, {
      stages: SLS.stages,
      names: { ...slNames(), [slMe()]: 'You' },
      money: slMoney() && slxCash(),
      team: slTeam(),
    }),
    'text/csv',
  );
}
A.slExport = () => {
  if (!sltOn()) return;
  const rows = slShown();
  if (!rows.length) return toast('Nobody matches, so there is nothing to export.');
  sltCsv(rows);
  toast(
    `${rows.length} ${rows.length === 1 ? 'person' : 'people'} exported. The file holds their details: keep it somewhere safe.`,
  );
};

/* ---------- bringing people in ---------- */
A.slImport = () => {
  if (!sltOn()) return;
  SLT.imp = {
    step: 'pick',
    err: '',
    read: null,
    picked: new Set(),
    src: '',
    tag: '',
    file: '',
    done: null,
    busy: false,
  };
  openSheet(`${sh('Bring in a list')}<div class="sheet-b stack" id="slImp"></div>`);
  sltImpDraw();
};
const lowerSrc = k => (srcWords(k) || k).replace(/^(A|An|The|Your) /, m => m.toLowerCase());
const SLT_SHOW = 600;
function sltImpDraw() {
  const box = $('#slImp'),
    im = SLT.imp;
  if (!box || !im) return;
  if (im.done) {
    const d = im.done;
    box.innerHTML = `<div class="stack" id="slImpDone"><h3>${d.added} ${d.added === 1 ? 'person' : 'people'} brought in</h3>
      ${d.same ? `<p class="small">${d.same} already in your pipeline, so not added again.</p>` : ''}${d.bad ? `<p class="small">${d.bad} left out: no name, or an email that does not look right.</p>` : ''}
      <p class="small muted">They are in your first stage, marked as brought in. Nobody was emailed or told.</p>
      <button class="btn ember" data-act="slImpShow" id="slImpShow">${d.src ? 'Show everyone from ' + esc(lowerSrc(d.src)) : 'Open the list, newest first'}</button></div>`;
    return;
  }
  if (im.step === 'pick') {
    box.innerHTML = `<p class="small muted">A CSV from a spreadsheet, a form tool or another app, with a heading row (name, email, phone, Instagram, notes, date). Or paste a list, a person a line.</p>
      ${im.err ? `<p class="banner" id="slImpErr">${ic('alert')}<span>${esc(im.err)}</span></p>` : ''}
      <button class="btn" data-act="slImpPick" id="slImpPick">${ic('upload')} Choose a file</button>
      <label class="f">Or paste it here<textarea class="inp" id="slImpT" rows="5" placeholder="Aoife Byrne, aoife@example.com, 087 123 4567"></textarea></label>
      <button class="btn ghost" data-act="slImpPaste" id="slImpPaste">Read what I pasted</button>
      <button class="link small" data-act="cnOpen" style="align-self:flex-start">Straight from HubSpot, GoHighLevel, Calendly and others</button>
      <p class="tiny muted">Only bring in people who got in touch with you about coaching. The file is read on this device, and nobody in it is emailed or told. Leave out anything about their health.</p>`;
    return;
  }
  const ppl = im.read.people,
    good = ppl.filter(p => p.ok && !p.same),
    n = good.filter(p => im.picked.has(p.row)).length;
  box.innerHTML = `<p class="small" id="slImpSum"><b>${good.length}</b> to bring in${im.file ? ' from ' + esc(im.file) : ''}${ppl.length - good.length ? `, <b>${ppl.length - good.length}</b> left out` : ''}.${im.read.headed ? '' : ' No heading row was found, so each line was read as a name and how to reach them.'}</p>
    <div class="sl-two"><label class="f">Where these people came from<select class="inp" id="slImpSrc" data-on="slImpSrc"><option value="">Choose</option>${SL_SRC_PICK.map(([k, w]) => `<option value="${k}" ${im.src === k ? 'selected' : ''}>${esc(w)}</option>`).join('')}</select></label><label class="f">A tag for the file <span class="muted">Optional</span><input class="inp" id="slImpTag" data-on="slImpTag" maxlength="40" value="${esc(im.tag)}" placeholder="Such as: January expo"></label></div>
    <div class="sl-imp-l" id="slImpList">${ppl
      .slice(0, SLT_SHOW)
      .map(p => {
        const why = p.issues.join('. ') || p.same;
        return `<label class="sl-imp-r ${why ? 'off' : ''}"><input type="checkbox" data-on="slImpTick" data-row="${p.row}" ${why ? 'disabled' : im.picked.has(p.row) ? 'checked' : ''} aria-label="Bring in ${esc(p.first || 'row ' + p.row)}"><span class="sl-imp-b"><b>${esc([p.first, p.last].filter(Boolean).join(' ') || 'Row ' + p.row)}</b><span class="tiny muted">${esc([p.email, p.phone, p.ig ? '@' + p.ig : '', p.at ? 'came in ' + p.at : ''].filter(Boolean).join(' · ') || 'No way to reach them given')}</span>${why ? `<span class="tiny sl-imp-w">${esc(why)}</span>` : ''}</span></label>`;
      })
      .join(
        '',
      )}${ppl.length > SLT_SHOW ? `<p class="small muted">and ${ppl.length - SLT_SHOW} more, brought in with these</p>` : ''}</div>
    <div class="sheet-f"><button class="btn ghost" data-act="slImpBack">Back</button><button class="btn ember" data-act="slImpGo" id="slImpGo" ${n && !im.busy ? '' : 'disabled'}>${im.busy ? 'Bringing them in' : `Bring in ${n}`}</button></div>`;
}
function sltImpRead(rows, file) {
  const im = SLT.imp;
  if (!im) return;
  const read = importRead(rows);
  if (!read.people.length) {
    im.err = 'No people were found in that. It needs a name on each line.';
    return sltImpDraw();
  }
  if (read.people.length > 5000) {
    im.err = 'That is more than 5,000 people. Split the file and bring it in in parts.';
    return sltImpDraw();
  }
  importCheck(read.people, SLS.leads);
  Object.assign(im, {
    step: 'check',
    read,
    file,
    err: '',
    picked: new Set(read.people.filter(p => p.ok && !p.same).map(p => p.row)),
  });
  sltImpDraw();
}
A.slImpPick = async () => {
  const im = SLT.imp,
    f = await pickFile('.csv,text/csv,.txt,text/plain');
  if (!f || !im) return;
  const fail = msg => {
    im.err = msg;
    sltImpDraw();
  };
  if (/\.(xlsx?|numbers)$/i.test(f.name)) return fail('Save the spreadsheet as CSV first, then choose that file.');
  if (f.size > 5 * 1048576) return fail('That file is too big. Split it and bring it in in parts.');
  let text = '';
  try {
    text = await f.text();
  } catch (e) {
    return fail('That file could not be read.');
  }
  sltImpRead(parseCsv(text), f.name);
};
A.slImpPaste = () => {
  const t = ($('#slImpT') || {}).value || '';
  if (!t.trim()) return toast('Paste your list first.');
  sltImpRead(parseCsv(t), '');
};
A.slImpBack = () => {
  if (SLT.imp) Object.assign(SLT.imp, { step: 'pick', read: null });
  sltImpDraw();
};
I.slImpSrc = el => {
  if (SLT.imp) SLT.imp.src = el.value;
};
I.slImpTag = el => {
  if (SLT.imp) SLT.imp.tag = el.value;
};
I.slImpTick = el => {
  const im = SLT.imp;
  if (!im) return;
  im.picked[el.checked ? 'add' : 'delete'](Number(el.dataset.row));
  const n = im.read.people.filter(p => p.ok && !p.same && im.picked.has(p.row)).length,
    go = $('#slImpGo');
  if (go) {
    go.disabled = !n;
    go.textContent = `Bring in ${n}`;
  }
};
A.slImpGo = async () => {
  const im = SLT.imp;
  if (!im || im.busy || !sltOn()) return;
  const rows = importRows(im.read.people, im.picked, { src: im.src, tag: im.tag });
  if (!rows.length) return;
  im.busy = true;
  sltImpDraw();
  // a long list goes 500 at a time; if it stops part-way, reading it again finds who is already in
  const sum = { added: 0, same: 0, bad: 0, tag: im.tag, src: im.src };
  try {
    for (const part of importParts(rows)) {
      const r = await (await slApi()).salesImport(SLS.ws, part);
      sum.added += r.added || 0;
      sum.same += (r.same || []).length;
      sum.bad += (r.bad || []).length;
    }
    im.done = sum;
    await slLoad(true);
  } catch (e) {
    if (sum.added) {
      await slLoad(true);
      importCheck(im.read.people, SLS.leads);
      toast(`${sum.added} are in, then it stopped. Press Bring in again for the rest.`);
    } else toast(slWhy(e));
  }
  im.busy = false;
  sltImpDraw();
};
A.slImpShow = () => {
  const d = SLT.imp && SLT.imp.done;
  closeAll();
  SLS.f = d && d.src ? { src: d.src } : {};
  SLS.q = '';
  SLS.sort = 'at';
  SLS.view = 'list';
  SLT.imp = null;
  render();
};

/* ---------- the same person twice ---------- */
A.slDups = () => {
  if (!sltOn()) return;
  SLT.dup = { keep: {}, busy: false };
  openSheet(`${sh('Here twice')}<div class="sheet-b stack" id="slDup"></div>`);
  // the page behind is drawn again once the sheet goes, since whoever was joined is no longer on it
  sheets[sheets.length - 1]._onClose = () => setTimeout(render, 0);
  sltDupDraw();
};
function sltDupDraw() {
  const box = $('#slDup'),
    st = SLT.dup;
  if (!box || !st) return;
  const groups = dupGroups(SLS.leads);
  if (!groups.length) {
    box.innerHTML = `<p class="empty" id="slDupNone">Nobody is here twice.</p>`;
    return;
  }
  box.innerHTML = `<p class="small muted">Each pair has the same email, phone or Instagram name. Joining keeps one entry with everything both held: the timeline, follow-ups, calls and a sale. It cannot be undone.</p>${groups
    .map((g, gi) => {
      const keep = st.keep[gi] && g.some(l => l.id === st.keep[gi]) ? st.keep[gi] : g[0].id;
      return `<div class="sl-dup" data-g="${gi}"><p class="tiny muted">${esc(dupWhy(g[0], g[1]) || 'The same way to reach them')}</p>${g
        .map(
          l =>
            `<label class="sl-dup-r"><input type="radio" name="slDup${gi}" data-on="slDupKeep" data-g="${gi}" value="${esc(l.id)}" ${l.id === keep ? 'checked' : ''}><span class="sl-imp-b"><b>${esc(leadName(l))}</b><span class="tiny muted">${esc([slStageOf(l).n, 'came in ' + inDate(leadDay(l.at)), l.email, l.phone].filter(Boolean).join(' · '))}</span></span></label>`,
        )
        .join(
          '',
        )}<div class="between"><span class="tiny muted">The one ticked is kept.</span><button class="btn sm ember" data-act="slDupJoin" data-g="${gi}" ${st.busy ? 'disabled' : ''}>Join them</button></div></div>`;
    })
    .join('')}`;
}
I.slDupKeep = el => {
  if (SLT.dup) SLT.dup.keep[el.dataset.g] = el.value;
};
A.slDupJoin = async ({ g }) => {
  const st = SLT.dup,
    grp = dupGroups(SLS.leads)[+g];
  if (!st || !grp || st.busy || !sltOn()) return;
  const keep = st.keep[g] && grp.some(l => l.id === st.keep[g]) ? st.keep[g] : grp[0].id;
  st.busy = true;
  sltDupDraw();
  try {
    const api = await slApi();
    for (const l of grp) if (l.id !== keep) await api.salesMerge(keep, l.id);
    delete SLS.one[keep];
    st.keep = {};
    toast('Joined into one.');
  } catch (e) {
    toast(slWhy(e));
  }
  await slLoad(true);
  st.busy = false;
  sltDupDraw();
};

/* ---------- one thing done to several ---------- */
/** @param {string[]} [chosen] already ticked in the list (08vz-salesnew.js); a button's own data is not a list */
A.slBulk = chosen => {
  if (!sltOn()) return;
  const given = Array.isArray(chosen) ? chosen.slice(0, SL_BULK_MAX) : null,
    ids =
      given ||
      slShown()
        .slice()
        .sort((SL_SORT[SLS.sort] || SL_SORT.last)[1])
        .slice(0, SL_BULK_MAX)
        .map(l => l.id);
  if (!ids.length) return toast('Nobody matches.');
  SLT.bulk = { ids, given: !!given, sel: new Set(given || []), step: '', busy: false, p: {} };
  openSheet(`${sh('Change several')}<div class="sheet-b stack" id="slBk"></div>`);
  sltBulkDraw();
};
const sltBulkStages = () => SLS.stages.filter(s => !['won', 'booked', 'showed'].includes(s.kind));
function sltBulkDraw() {
  const box = $('#slBk'),
    b = SLT.bulk;
  if (!box || !b) return;
  const n = b.sel.size,
    people = n === 1 ? '1 person' : n + ' people';
  if (b.step) {
    const st = b.step === 'stage' ? SLS.stages.find(s => s.k === b.p.to) : null,
      won = b.step === 'stage' ? SLS.leads.filter(l => b.sel.has(l.id) && l.kind === 'won').length : 0,
      form =
        b.step === 'assign'
          ? `<label class="f">Who sets them<select class="inp" id="slBkWho"><option value="">Nobody yet</option>${slSetters()
              .map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
              .join('')}</select></label>`
          : b.step === 'tag' || b.step === 'untag'
            ? `<label class="f">${b.step === 'tag' ? 'The tag to add' : 'The tag to take off'}<input class="inp" id="slBkTag" maxlength="24" autocomplete="off"></label>`
            : b.step === 'stage'
              ? `<label class="f">Move them to<select class="inp" id="slBkTo" data-on="slBkTo">${sltBulkStages()
                  .map(s => `<option value="${esc(s.k)}" ${b.p.to === s.k ? 'selected' : ''}>${esc(s.n)}</option>`)
                  .join(
                    '',
                  )}</select></label>${st && st.kind === 'lost' ? `<label class="f">Why they are not going ahead<select class="inp" id="slBkWhy">${SL_LOST.map(([k, w]) => `<option value="${k}">${esc(w)}</option>`).join('')}</select></label>` : ''}${st && st.kind === 'nurture' ? `<label class="f">Come back to them on<input class="inp" type="date" id="slBkBack" min="${today()}"></label>` : ''}${won ? `<p class="small muted" id="slBkWon">${won === 1 ? '1 of them said yes and stays' : won + ' of them said yes and stay'} where they are. Move someone who said yes from their own page.</p>` : ''}`
              : `<p class="banner" id="slBkWarn">${ic('alert')}<span>This deletes ${people} and everything kept about them: their timeline, follow-ups, calls and any sale. It cannot be undone.</span></p>`;
    box.innerHTML = `<p class="small"><b>${people}</b> chosen.</p>${form}<div class="sheet-f"><button class="btn ghost" data-act="slBkBack">Back</button><button class="btn ember" data-act="slBkGo" id="slBkGo" ${b.busy ? 'disabled' : ''}>${b.step === 'delete' ? 'Delete ' + people : 'Do it'}</button></div>`;
    return;
  }
  const all = n === b.ids.length;
  box.innerHTML = `<div class="between"><p class="small muted">The people your list is showing${slShown().length > b.ids.length ? `, the first ${b.ids.length}` : ''}. Tick who to change.</p><button class="link" data-act="slBkAll" id="slBkAll">${all ? 'Untick all' : 'Tick all'}</button></div>
    <div class="sl-imp-l" id="slBkList">${b.ids
      .map(id => slLead(id))
      .filter(Boolean)
      .map(
        l =>
          `<label class="sl-imp-r"><input type="checkbox" data-on="slBkTick" data-id="${esc(l.id)}" ${b.sel.has(l.id) ? 'checked' : ''}><span class="sl-imp-b"><b>${esc(leadName(l))}</b><span class="tiny muted">${esc([slStageOf(l).n, slTeam() && l.setter ? slWho(l.setter) : '', (l.tags || []).join(', ')].filter(Boolean).join(' · '))}</span></span></label>`,
      )
      .join('')}</div>
    <div class="sl-bk-a" id="slBkActs">${[
      slTeam() ? ['assign', 'Hand to', 'user'] : null,
      ['tag', 'Add a tag', 'plus'],
      ['untag', 'Take off a tag', 'x'],
      ['stage', 'Move', 'swap'],
      ['csv', 'Export', 'out'],
      ['delete', 'Delete', 'trash'],
    ]
      .filter(Boolean)
      .map(
        ([k, w, i]) =>
          `<button class="btn sm ghost" data-act="slBkDo" data-k="${k}" ${n ? '' : 'disabled'}>${ic(i)} ${w}</button>`,
      )
      .join('')}</div><p class="tiny muted" id="slBkN">${n ? people + ' chosen.' : 'Nobody chosen yet.'}</p>`;
}
const slSetters = () => [
  { id: SLS.ws, name: 'You' },
  ...SLS.people.filter(p => p.setter && p.id && p.id !== SLS.ws && (p.status || 'active') === 'active'),
];
I.slBkTick = el => {
  const b = SLT.bulk;
  if (!b) return;
  b.sel[el.checked ? 'add' : 'delete'](el.dataset.id);
  sltBulkDraw();
};
A.slBkAll = () => {
  const b = SLT.bulk;
  if (!b) return;
  b.sel = b.sel.size === b.ids.length ? new Set() : new Set(b.ids);
  sltBulkDraw();
};
A.slBkDo = ({ k }) => {
  const b = SLT.bulk;
  if (!b || !b.sel.size) return;
  if (k === 'csv') {
    sltCsv(
      b.ids
        .filter(id => b.sel.has(id))
        .map(slLead)
        .filter(Boolean),
    );
    return toast('Exported. The file holds their details: keep it somewhere safe.');
  }
  b.step = k;
  b.p = k === 'stage' ? { to: (sltBulkStages()[0] || {}).k } : {};
  sltBulkDraw();
};
I.slBkTo = el => {
  if (!SLT.bulk) return;
  SLT.bulk.p.to = el.value;
  sltBulkDraw();
};
A.slBkBack = () => {
  if (SLT.bulk && SLT.bulk.given) return closeAll();
  if (SLT.bulk) SLT.bulk.step = '';
  sltBulkDraw();
};
A.slBkGo = async () => {
  const b = SLT.bulk;
  if (!b || b.busy || !sltOn()) return;
  const v = id => (($('#' + id) || {}).value || '').trim(),
    what =
      b.step === 'assign'
        ? { do: 'assign', setter: v('slBkWho') }
        : b.step === 'tag' || b.step === 'untag'
          ? { do: b.step, tag: v('slBkTag') }
          : b.step === 'stage'
            ? { do: 'stage', to: b.p.to, why: v('slBkWhy'), back: v('slBkBack') }
            : { do: 'delete' };
  if ((what.do === 'tag' || what.do === 'untag') && !what.tag) return toast('Type the tag.');
  const st = what.do === 'stage' ? SLS.stages.find(s => s.k === what.to) : null;
  if (st && st.kind === 'nurture' && !what.back) return toast('Choose the day.');
  b.busy = true;
  sltBulkDraw();
  try {
    const n = await (await slApi()).salesBulk(SLS.ws, [...b.sel], what),
      left = b.sel.size - n;
    SLS.one = {};
    await slLoad(true);
    closeAll();
    SLT.bulk = null;
    SNW.sel.clear();
    render();
    toast(
      `${n} ${n === 1 ? 'person' : 'people'} ${what.do === 'delete' ? 'deleted' : 'changed'}.${left ? ` ${left} left as ${left === 1 ? 'it was' : 'they were'}.` : ''}`,
    );
  } catch (e) {
    b.busy = false;
    sltBulkDraw();
    toast(slWhy(e));
  }
};

/** the list as filtered, handed to Marketing as a group: nothing is sent, a campaign is started for it */
A.slMailGroup = () => {
  const aud = filterAud(SLS.f);
  if (aud) A.mkOpen({ aud });
};
