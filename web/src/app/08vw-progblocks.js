/* ================= programmes: folders, blocks, and the builder as a table =================
   Cillian's feedback of 8 December 2026 (piece C9 of "Cillian's first feedback: the plan",
   https://claude.ai/artifact/Mo1aiv6o4szHuJaBwMcu42; Peter approved the build the same day). With an account:

   - the Programmes shelf has folders (the coach's own: p.folder on a programme, CO.pfold for the ones made);
   - a programme can be a run of blocks, each some weeks long with days of its own (p.blocks); the builder shows
     one block at a time, and p.days / p.weeks are always the block that is open, so the exercise sheet, dragging
     and Ember AI beside the builder work on it as they always did (pbSync writes it back);
   - the builder's rows are a table: set type, sets, reps, tempo, reps in reserve and rest, with the cue and the
     allowed swaps under each exercise, and a video slot on every row;
   - an AMRAP or an EMOM is a set type with minutes on the clock; paired with the next rows it holds for the run.

   The rules are in progplan.js. Nothing here is sent anywhere new: a programme reaches a client as before
   (progForClient), now with its blocks; a folder never leaves the coach's own record. The device-only tests
   keep the prototype's rows. */
const pbOn = () => guided() && !!LB.ed && LB.ed.kind !== 'rehab';

/* ---------- blocks ---------- */
/* p.days and p.weeks are the open block: put them back into the list before anything reads the list */
function pbSync() {
  const p = LB.ed && LB.ed.p;
  if (!p || !Array.isArray(p.blocks)) return;
  const b = p.blocks[LB.eb] || p.blocks[(LB.eb = 0)];
  if (!b) return;
  b.days = p.days;
  b.weeks = cleanWeeks(p.weeks);
}
function pbShow(i) {
  const p = LB.ed.p;
  LB.eb = clamp(+i || 0, 0, p.blocks.length - 1);
  p.days = p.blocks[LB.eb].days;
  p.weeks = p.blocks[LB.eb].weeks;
  if (PE) PE.p = p;
  LB.fd = 0;
  // Ember AI's Undo puts back the days it changed: those belong to the block that was open
  if (LB.ed.talk) {
    LB.ed.talk.hist = [];
    LB.ed.talk.marks = new WeakSet();
  }
}
/* a programme opened in the builder: its first block in front */
function pbStart(ed) {
  LB.eb = 0;
  const p = ed.p;
  if (!guided() || ed.kind !== 'prog') return;
  if (hasBlocks(p)) {
    p.blocks = progBlocks(p).map(b => ({ n: b.n, weeks: b.weeks, days: b.days }));
    p.days = p.blocks[0].days;
    p.weeks = p.blocks[0].weeks;
  } else delete p.blocks;
}
A.pbBlock = ({ i }) => {
  if (!LB.ed || !LB.ed.p.blocks || +i === LB.eb) return;
  pbSync();
  pbShow(i);
  render();
};
A.pbAddBlock = () => {
  const p = LB.ed && LB.ed.p;
  if (!p) return;
  if (!Array.isArray(p.blocks)) p.blocks = [{ n: 'Block 1', weeks: cleanWeeks(p.weeks) || 4, days: p.days }];
  pbSync();
  if (p.blocks.length >= 12) return toast('A programme holds up to 12 blocks.');
  const from = p.blocks[LB.eb],
    n = 'Block ' + (p.blocks.length + 1);
  // a new block starts as a copy of the one in front, which is how a coach moves a plan on
  p.blocks.push({ n, weeks: from.weeks || 4, days: clone(from.days) });
  if (!from.weeks) from.weeks = 4; // only the last block can go on with no end
  pbShow(p.blocks.length - 1);
  render();
  toast(n + ' starts as a copy of ' + from.n + '. Change what moves on.');
};
A.pbBlockMenu = ({ i }, el, e) => {
  if (e) e.stopPropagation();
  const bs = LB.ed.p.blocks || [];
  openMenu(
    el,
    [
      { act: 'pbBlockName', icon: 'edit', label: 'Rename', data: { i } },
      { act: 'pbBlockCopy', icon: 'copy', label: 'Duplicate', data: { i } },
      +i > 0 ? { act: 'pbBlockMove', icon: 'chev-l', label: 'Move earlier', data: { i, by: -1 } } : null,
      +i < bs.length - 1 ? { act: 'pbBlockMove', icon: 'chev-r', label: 'Move later', data: { i, by: 1 } } : null,
      { act: 'pbBlockDel', icon: 'trash', label: 'Remove this block', data: { i } },
    ].filter(Boolean),
  );
};
A.pbBlockName = ({ i }) => {
  const b = LB.ed.p.blocks[+i];
  if (!b) return;
  openSheet(
    `${sh('Rename the block')}<div class="sheet-b"><label class="f">Name<input class="inp" id="pbBn" maxlength="40" value="${esc(b.n)}" autocomplete="off"></label><p class="tiny muted">Your client sees this name with the week they are on, and the day the next block starts.</p></div><div class="sheet-f"><button class="btn" data-act="pbBlockNameOk" data-i="${i}">Done</button></div>`,
  );
};
A.pbBlockNameOk = ({ i }) => {
  const b = LB.ed.p.blocks[+i],
    n = ($('#pbBn').value || '').trim().slice(0, 40);
  if (b && n) b.n = n;
  closeSheet();
  render();
};
A.pbBlockCopy = ({ i }) => {
  const p = LB.ed.p;
  pbSync();
  if (p.blocks.length >= 12) return toast('A programme holds up to 12 blocks.');
  const b = clone(p.blocks[+i]);
  b.n = 'Block ' + (p.blocks.length + 1);
  if (!b.weeks) b.weeks = 4;
  p.blocks.splice(+i + 1, 0, b);
  pbShow(+i + 1);
  render();
};
A.pbBlockMove = ({ i, by }) => {
  const p = LB.ed.p,
    a = +i,
    b = a + +by;
  pbSync();
  if (!p.blocks[b]) return;
  [p.blocks[a], p.blocks[b]] = [p.blocks[b], p.blocks[a]];
  pbShow(b);
  render();
};
A.pbBlockDel = ({ i }) => {
  const p = LB.ed.p;
  pbSync();
  const [gone] = p.blocks.splice(+i, 1);
  if (p.blocks.length <= 1) {
    const one = p.blocks[0] || gone;
    delete p.blocks;
    p.days = one.days;
    p.weeks = one.weeks;
    LB.eb = 0;
    LB.fd = 0;
    if (PE) PE.p = p;
  } else pbShow(Math.min(+i, p.blocks.length - 1));
  render();
  toast(gone.n + ' removed.');
};
/* the blocks of the programme in the builder, as tabs, and its days as chips that jump to the day (and take a
   dragged row) */
function pbTabsHtml(p, wo) {
  const bs = Array.isArray(p.blocks) ? p.blocks : null,
    dayChips =
      p.days.length > 1
        ? `<div class="pb-days" role="list" aria-label="Days">${p.days.map((d, i) => `<button class="pb-day ${LB.fd === i ? 'on' : ''}" role="listitem" data-act="pbDayGo" data-i="${i}" data-lbz="${i}">${esc(d.n || 'Day ' + (i + 1))}<small class="tn">${d.items.length}</small></button>`).join('')}</div>`
        : '';
  if (wo) return '';
  const blocks = bs
    ? `<div class="pb-blocks" role="tablist" aria-label="Blocks" id="pbBlocks">${bs
        .map(
          (b, i) =>
            `<span class="pb-bt ${i === LB.eb ? 'on' : ''}"><button role="tab" aria-selected="${i === LB.eb}" data-act="pbBlock" data-i="${i}">${esc(b.n)}<small class="tn">${(i === LB.eb ? cleanWeeks(p.weeks) : b.weeks) ? (i === LB.eb ? cleanWeeks(p.weeks) : b.weeks) + ' wk' : 'ongoing'}</small></button>${i === LB.eb ? `<button class="pb-bm" data-act="pbBlockMenu" data-i="${i}" aria-label="More for ${esc(b.n)}">${ic('more', 'fill')}</button>` : ''}</span>`,
        )
        .join('')}<button class="pb-add" data-act="pbAddBlock" id="pbAddBlock">${ic('plus')} Block</button></div>`
    : `<div class="pb-blocks one"><button class="pb-add" data-act="pbAddBlock" id="pbAddBlock">${ic('plus')} Add a block</button><span class="tiny muted">Blocks run one after another, each for its own weeks. Your client sees the block they are on and the day the next one starts.</span></div>`;
  return `<div class="pb-tabs" data-tour="lib.blocks">${blocks}${dayChips}</div>`;
}
A.pbDayGo = ({ i }) => {
  LB.fd = +i;
  $$('.lb-bday').forEach(x => x.classList.toggle('on', x.dataset.lbz === String(i)));
  $$('.pb-day').forEach(x => x.classList.toggle('on', x.dataset.i === String(i)));
  const x = $('.lb-panel');
  if (x) x.outerHTML = lbPanel();
  const d = $(`.lb-bday[data-lbz="${+i}"]`);
  if (d) d.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
};

/* ---------- the rows, as a table ---------- */
/* a video for this exercise, from anywhere a coach can put one: this row's link, their cue and demo on a built-in
   exercise, or their own exercise */
function pbVidOf(it) {
  const cov = (TR.cov && TR.cov[it.ex]) || {},
    cx = TR.cx[it.ex] || {};
  return { vid: cx.vid || cov.vid || it.vid || '', url: it.url || cx.url || cov.url || '' };
}
const pbHasVid = it => {
  const v = pbVidOf(it);
  return !!(v.vid || (v.url && safeUrl(v.url)));
};
function pbHeadHtml() {
  return `<div class="lb-row lb-rh pb-row" aria-hidden="true"><span></span><span>Exercise</span><span class="pb-c-st">Set type</span><span class="pb-c-sets">Sets</span><span class="pb-c-reps">Reps</span><span class="pb-c-tempo">Tempo</span><span class="pb-c-rir">RIR</span><span class="pb-c-rest lb-rest">Rest, s</span><span></span></div>`;
}
function pbRowHtml(d, i, it, j, letters, rh) {
  const n = esc(exn(it)),
    k = stOf(d.items, j),
    own = cleanSt(it.st),
    timed = k === 'amrap' || k === 'emom',
    head = timed && isTimed(it), // the row that carries the clock
    grouped = k === 'ss' || k === 'circuit' || (timed && !head) || (timed && it.ss),
    marked = ptMarked(it),
    f = (cls, field, val, lab, ph, more = '') =>
      `<label class="lb-in ${cls}"><input class="inp" value="${esc(val)}" placeholder="${ph}" data-on="lbEdIt" data-i="${i}" data-j="${j}" data-f="${field}" aria-label="${lab} of ${n}" autocomplete="off" ${more}></label>`,
    dash = cls => `<span class="lb-in ${cls} pb-na" aria-hidden="true">—</span>`,
    name = `<span class="pb-l tn">${letters[j] || ''}</span><span class="ell">${n}</span>`;
  // the first choice says what the row is without a type of its own: straight, or what it is paired into
  const opts = ST_PICK.map(
    t =>
      `<option value="${t.k}" ${own === t.k ? 'selected' : ''}>${esc(t.k ? t.n : !own && k ? stLabel(d.items, j) : 'Straight')}</option>`,
  ).join('');
  return `<div class="lb-row pb-row ${grouped ? 'ss' : ''} ${marked ? 'pt-chg' : ''} ${k ? 'pb-typed' : ''}" draggable="true" data-lbd="${i}:${j}">
    <button class="lb-grip pb-grip" data-act="pbRowMenu" data-i="${i}" data-j="${j}" aria-label="Move or copy ${n}" title="Drag to move, or tap for more"></button>
    <span class="pb-ex"><button class="pb-vid ${pbHasVid(it) ? 'has' : ''}" data-act="pbVid" data-i="${i}" data-j="${j}" aria-label="${pbHasVid(it) ? 'Video of ' + n : 'Add a video of ' + n}" title="${pbHasVid(it) ? 'Your video' : 'Add a video'}">${ic(pbHasVid(it) ? 'play' : 'plus', pbHasVid(it) ? 'fill' : '')}</button><button class="lb-rn" data-act="peItem" data-i="${i}" data-j="${j}" title="Everything about this exercise">${marked ? `<span class="pt-nmw"><span class="pt-nml">${name}</span><span class="pt-chgw">Changed</span></span>` : name}</button></span>
    ${rh ? '' : `<label class="lb-in pb-c-st"><select class="inp pb-st ${k ? 'set' : ''}" data-on="pbSt" data-i="${i}" data-j="${j}" aria-label="Set type of ${n}">${opts}</select></label>`}
    ${head ? f('pb-c-sets pb-min', 'min', cleanMin(it.min), 'Minutes', 'min', 'inputmode="numeric" title="Minutes on the clock"') : timed ? dash('pb-c-sets') : f('pb-c-sets', 'sets', it.sets, 'Sets', '', 'inputmode="numeric"')}
    ${f('pb-c-reps', 'reps', it.reps, 'Reps', '')}
    ${rh ? '' : timed ? dash('pb-c-tempo') : f('pb-c-tempo', 'tempo', it.tempo || '', 'Tempo', '—', 'maxlength="16"')}
    ${rh ? '' : timed ? dash('pb-c-rir') : f('pb-c-rir', 'rir', it.rir || '', 'Reps in reserve', '—', 'maxlength="5"')}
    ${timed ? dash('pb-c-rest lb-rest') : f('pb-c-rest lb-rest', 'rest', it.rest || 0, 'Rest after', '', 'inputmode="numeric"')}
    <span class="lb-ra">${d.items[j + 1] && !rh ? `<button class="icon-btn lb-pair" data-act="lbPair" data-i="${i}" data-j="${j}" aria-pressed="${!!it.ss}" aria-label="${it.ss ? 'Undo the pairing with the next' : 'Pair with the next: a superset, or part of an EMOM or AMRAP'}" title="${it.ss ? 'Undo the pairing' : 'Pair with the next'}">${ic('link')}</button>` : ''}<button class="icon-btn" data-act="lbRm" data-i="${i}" data-j="${j}" aria-label="Remove ${n}">${ic('x')}</button></span>
    <div class="pb-sub"><label><span>Cue</span><input class="inp" value="${esc(it.note || '')}" placeholder="A cue for your client" data-on="lbEdIt" data-i="${i}" data-j="${j}" data-f="note" maxlength="90" aria-label="Cue for ${n}" autocomplete="off"></label>${rh ? '' : `<label><span>Swaps</span><input class="inp" value="${esc((it.alt || []).join(', '))}" placeholder="What they may swap it for" data-on="lbEdIt" data-i="${i}" data-j="${j}" data-f="alt" maxlength="120" aria-label="Allowed swaps for ${n}" autocomplete="off"></label>`}</div></div>`;
}
/* ---------- groups: rows done together, named above their first row ---------- */
/* the bar above a group: what it is, how it is done (a superset or circuit, or against one clock) and Ungroup */
function pbGroupHtml(d, i, j, letters, rh) {
  if (rh) return '';
  const g = groupOf(d.items, j);
  if (!g || g.from !== j) return '';
  const head = d.items[j],
    k = isTimed(head) ? head.st : '',
    n = g.to - g.from + 1,
    L = String(letters[j] || '').replace(/\d+$/, ''),
    plain = n >= 3 ? 'Circuit' : 'Superset';
  return `<div class="pb-gh" data-pbg="${i}:${j}"><span class="pb-gn"><b>${k ? esc(setType(k).n) : plain} ${esc(L)}</b><small>${n} exercises${k ? ', ' + cleanMin(head.min) + ' min on one clock' : ', no rest between them'}</small></span><label class="pb-gk"><select class="inp" data-on="pbGrp" data-i="${i}" data-j="${j}" aria-label="How group ${esc(L)} is done"><option value="" ${k ? '' : 'selected'}>${plain}</option><option value="amrap" ${k === 'amrap' ? 'selected' : ''}>AMRAP</option><option value="emom" ${k === 'emom' ? 'selected' : ''}>EMOM</option></select></label><button class="link small" data-act="pbUngroup" data-i="${i}" data-j="${j}">Ungroup</button></div>`;
}
I.pbGrp = el => {
  const d = LB.ed.p.days[+el.dataset.i];
  if (!d) return;
  groupSet(d.items, +el.dataset.j, el.value);
  render();
};
A.pbUngroup = ({ i, j }) => {
  const d = LB.ed.p.days[+i];
  if (!d) return;
  groupSplit(d.items, +j);
  render();
  toast('Ungrouped. Each exercise stands on its own again.');
};

/* ---------- a row's handle: move it without dragging (a phone, a keyboard), copy it, send it to another day ---------- */
A.pbRowMenu = ({ i, j }, el, e) => {
  if (e) e.stopPropagation();
  const ds = LB.ed.p.days,
    d = ds[+i];
  if (!d || !d.items[+j]) return;
  openMenu(
    el,
    [
      +j > 0 ? { act: 'pbRowMove', icon: 'chev-u', label: 'Move up', data: { i, j, by: -1 } } : null,
      +j < d.items.length - 1 ? { act: 'pbRowMove', icon: 'chev-d', label: 'Move down', data: { i, j, by: 1 } } : null,
      { act: 'pbRowCopy', icon: 'copy', label: 'Duplicate', data: { i, j } },
      ...ds
        .map((x, k) =>
          k === +i
            ? null
            : { act: 'pbRowTo', icon: 'chev-r', label: 'Move to ' + (x.n || 'Day ' + (k + 1)), data: { i, j, to: k } },
        )
        .filter(Boolean)
        .slice(0, 7),
    ].filter(Boolean),
  );
};
function pbMoved(days) {
  LB.ed.p.days = days;
  if (PE) PE.p = LB.ed.p;
  pbSync();
  render();
}
A.pbRowMove = ({ i, j, by }) => {
  const ds = LB.ed.p.days,
    a = +j,
    n = ds[+i].items.length,
    // moving down means landing after the next row, moving up before the one above
    at = +by > 0 ? a + 2 : a - 1;
  if (at < 0 || at > n) return;
  pbMoved(moveRow(ds, +i, a, +i, at));
};
A.pbRowTo = ({ i, j, to }) => {
  const ds = LB.ed.p.days;
  if (!ds[+to]) return;
  const name = exn(ds[+i].items[+j]);
  LB.fd = +to;
  pbMoved(moveRow(ds, +i, +j, +to, ds[+to].items.length));
  toast(name + ' moved to ' + (ds[+to].n || 'Day ' + (+to + 1)) + '.');
};
A.pbRowCopy = ({ i, j }) => {
  const d = LB.ed.p.days[+i],
    it = d.items[+j];
  if (!it) return;
  const g = groupOf(d.items, +j),
    copy = clone(it);
  // a copy of a row in a group goes after the group, on its own, so the group is not changed by it
  delete copy.ss;
  if (g && isTimed(d.items[g.from])) {
    delete copy.st;
    delete copy.min;
  }
  placeRow(d.items, g ? g.to + 1 : +j + 1, copy);
  render();
};

/* ---------- a finisher: stations done together, against a clock or for rounds ---------- */
let PBF = null;
function pbFinHtml() {
  const f = PBF,
    timed = f.kind !== 'circuit',
    seg = (k, l) =>
      `<button class="chip-b" data-act="pbFinKind" data-k="${k}" aria-pressed="${f.kind === k}">${l}</button>`;
  return `<div class="sheet-b" id="pbFin"><p class="small muted">A block of stations done one after another, added to the end of <b>${esc(LB.ed.p.days[f.i].n || 'this day')}</b>. Change any of it in the table afterwards.</p>
    <div class="chips" role="group" aria-label="How it is done">${seg('amrap', 'AMRAP')}${seg('emom', 'EMOM')}${seg('circuit', 'Rounds')}</div>
    <label class="f pb-fn">${timed ? 'Minutes on the clock' : 'Rounds'}<input class="inp" id="pbFinN" inputmode="numeric" maxlength="2" value="${timed ? f.min : f.rounds}" data-on="pbFinN" aria-label="${timed ? 'Minutes on the clock' : 'Rounds'}"></label>
    <p class="tiny muted">${esc(setType(timed ? f.kind : 'circuit').how)}</p>
    <div class="grp">Stations, in the order you tick them</div>
    <div class="pb-fl">${FINISHER_PICKS.map(x => {
      const at = f.ex.indexOf(x.id);
      return `<button class="pb-fx" data-act="pbFinEx" data-id="${x.id}" aria-pressed="${at >= 0}"><i class="tn">${at >= 0 ? at + 1 : ''}</i><span class="ell">${esc(exn(x.id))}</span><small class="tn">${esc(x.reps)}</small></button>`;
    }).join('')}</div>
    <p class="tiny muted">Any other exercise can be dragged into the group once it is in the day.</p></div>
    <div class="sheet-f"><button class="btn" data-act="pbFinOk" ${f.ex.length >= 2 ? '' : 'disabled'}>${f.ex.length >= 2 ? 'Add ' + f.ex.length + ' stations' : 'Tick at least two'}</button></div>`;
}
function pbFinDraw() {
  const b = $('#pbFin');
  if (!b) return;
  const sheet = b.closest('.sheet');
  b.outerHTML = '<i id="pbFinTmp"></i>';
  const foot = sheet && sheet.querySelector('.sheet-f');
  if (foot) foot.remove();
  $('#pbFinTmp').outerHTML = pbFinHtml();
}
A.pbFin = ({ i }) => {
  if (!LB.ed || !LB.ed.p.days[+i]) return;
  PBF = { i: +i, kind: 'amrap', min: 20, rounds: 4, ex: [] };
  LB.fd = +i;
  openSheet(sh('Add a finisher') + pbFinHtml());
};
A.pbFinKind = ({ k }) => {
  if (!PBF) return;
  PBF.kind = k;
  pbFinDraw();
};
I.pbFinN = el => {
  if (!PBF) return;
  const n = r0(num(el.value));
  if (PBF.kind === 'circuit') PBF.rounds = clamp(n || 4, 1, 12);
  else PBF.min = cleanMin(n);
};
A.pbFinEx = ({ id }) => {
  if (!PBF) return;
  const at = PBF.ex.indexOf(id);
  if (at >= 0) PBF.ex.splice(at, 1);
  else if (PBF.ex.length >= 8) return toast('A finisher holds up to eight stations.');
  else PBF.ex.push(id);
  pbFinDraw();
};
A.pbFinOk = () => {
  const f = PBF,
    d = f && LB.ed && LB.ed.p.days[f.i];
  if (!d || f.ex.length < 2) return;
  const rows = finisherRows({
    kind: f.kind,
    min: f.min,
    rounds: f.rounds,
    ex: f.ex.map(id => FINISHER_PICKS.find(x => x.id === id)),
  });
  // the day's last row does not run into the finisher
  if (d.items.length) delete d.items[d.items.length - 1].ss;
  d.items.push(...rows);
  PBF = null;
  closeSheet();
  render();
  const last = $(`.lb-bday[data-lbz="${f.i}"] .pb-gh:last-of-type`);
  if (last) last.scrollIntoView({ block: 'center', behavior: 'smooth' });
  toast('Finisher added to ' + (d.n || 'the day') + '.', 'good');
};

/* the fields the table added to a row, as they are typed */
function pbEdit(it, f, v) {
  if (f === 'tempo') v ? (it.tempo = v.slice(0, 16)) : delete it.tempo;
  else if (f === 'rir') {
    const r = cleanRir(v);
    r ? (it.rir = r) : delete it.rir;
  } else if (f === 'min') {
    it.min = cleanMin(v);
    // the rows that share this clock say its minutes too
    document.querySelectorAll('#lbBuild select.pb-st').forEach(n => {
      const el = /** @type {HTMLSelectElement} */ (n),
        d = LB.ed.p.days[+el.dataset.i],
        j = +el.dataset.j,
        o = el.options[el.selectedIndex];
      if (d && o && !o.value && stOf(d.items, j)) o.textContent = stLabel(d.items, j);
    });
  } else if (f === 'note') v ? (it.note = v.slice(0, 90)) : delete it.note;
  else if (f === 'alt') {
    const a = v
      .split(',')
      .map(x => x.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 4);
    a.length ? (it.alt = a) : delete it.alt;
  } else return false;
  return true;
}
I.pbSt = el => {
  const it = LB.ed.p.days[+el.dataset.i].items[+el.dataset.j];
  if (!it) return;
  const st = cleanSt(el.value);
  st ? (it.st = st) : delete it.st;
  if (isTimed(it)) {
    it.min = cleanMin(it.min);
    it.sets = 1;
    it.rest = 0;
  } else delete it.min;
  render();
};
/* a programme's rows made safe as it is saved: a type, minutes and reps in reserve that make sense, or none */
function pbCleanDays(days) {
  for (const d of days || [])
    for (const it of d.items || []) {
      const x = rowExtras(it);
      delete it.st;
      delete it.min;
      delete it.rir;
      Object.assign(it, x);
    }
  return days;
}
/* saving: the blocks with something in them; one block left is a programme without blocks */
function pbSaveBlocks(p) {
  if (!Array.isArray(p.blocks)) return pbCleanDays(p.days);
  pbSync();
  const bs = p.blocks
    .map(b => ({
      n: (b.n || '').trim().slice(0, 40) || 'Block',
      weeks: cleanWeeks(b.weeks),
      days: pbCleanDays(b.days.filter(d => d.items.length).map(d => ({ ...d, n: (d.n || '').trim() || 'Day' }))),
    }))
    .filter(b => b.days.length);
  // every block but the last needs a length, or the next would never start
  bs.forEach((b, i) => {
    if (!b.weeks && i < bs.length - 1) b.weeks = 4;
  });
  if (bs.length > 1) {
    p.blocks = bs;
    p.bi = 0;
    p.days = bs[0].days;
    p.weeks = bs[0].weeks;
  } else {
    delete p.blocks;
    delete p.bi;
    if (bs[0]) {
      p.days = bs[0].days;
      p.weeks = bs[0].weeks;
    }
  }
  LB.eb = 0;
  return p.days;
}

/* ---------- a video on a row ---------- */
let PBV = null;
A.pbVid = ({ i, j }) => {
  const it = LB.ed && LB.ed.p.days[+i] && LB.ed.p.days[+i].items[+j];
  if (!it) return;
  PBV = { i: +i, j: +j };
  const v = pbVidOf(it),
    own = !!TR.cx[it.ex],
    emb = v.url && videoEmbed(v.url);
  openSheet(
    `${sh('Video')}<div class="sheet-b"><p class="small muted">For <b>${esc(exn(it))}</b>. Your client has it on this exercise in their workout, one tap to play.</p>
    ${v.vid ? `<button class="btn sm ghost" data-act="vidOpen" data-path="${esc(v.vid)}" data-n="${esc(exn(it))}" style="width:auto;align-self:flex-start">${ic('play', 'fill')} Watch your uploaded video</button>` : ''}
    <label class="f">A link to your video<input class="inp" id="pbVu" type="url" maxlength="300" value="${esc(v.url || '')}" placeholder="https://youtube.com/..." autocapitalize="off" spellcheck="false" autocomplete="off"><small class="muted" id="pbVnote">${emb ? 'Plays inside Ember.' : 'A YouTube or Vimeo link plays inside Ember. Any other link opens outside it.'}</small></label>
    <label class="row small" style="gap:8px"><input type="checkbox" id="pbVall" checked> Use it wherever ${own ? 'this exercise of yours' : 'this exercise'} is in a programme</label>
    ${libOn() ? `<button class="link" data-act="pbVidUp" style="align-self:flex-start">${ic('upload')} Upload a video file instead</button>` : ''}
    <p class="tiny muted">With no video, your client sees Ember's own steps and diagram for the exercise.</p></div>
    <div class="sheet-f"><button class="btn" data-act="pbVidOk">Save</button></div>`,
  );
};
A.pbVidOk = () => {
  const it = PBV && LB.ed && LB.ed.p.days[PBV.i] && LB.ed.p.days[PBV.i].items[PBV.j];
  if (!it) return closeSheet();
  const raw = ($('#pbVu').value || '').trim(),
    url = raw ? safeUrl(raw) : '';
  if (raw && (/\s/.test(raw) || !url || !/^https:\/\/[^/]+\.[^/]+/.test(url)))
    return toast('That does not look like a link. It should start with https://');
  const all = $('#pbVall').checked;
  if (all) {
    // on the exercise itself, so every programme that has it carries the video
    if (TR.cx[it.ex]) url ? (TR.cx[it.ex].url = url) : delete TR.cx[it.ex].url;
    else if (EXS[it.ex]) {
      TR.cov = TR.cov || {};
      const c = TR.cov[it.ex] || {};
      url ? (c.url = url) : delete c.url;
      Object.keys(c).length ? (TR.cov[it.ex] = c) : delete TR.cov[it.ex];
    }
    delete it.url;
    saveTR();
  } else url ? (it.url = url) : delete it.url;
  closeSheet();
  render();
  toast(url ? 'Video added.' : 'Link removed.', url ? 'good' : '');
};
/* uploading is the exercise's own sheet: your cue and demo on one of Ember's, or your own exercise */
A.pbVidUp = () => {
  const it = PBV && LB.ed && LB.ed.p.days[PBV.i] && LB.ed.p.days[PBV.i].items[PBV.j];
  if (!it) return;
  closeSheet();
  if (TR.cx[it.ex]) A.cxEdit({ id: it.ex });
  else if (EXS[it.ex]) A.covEdit({ id: it.ex });
};

/* ---------- folders ---------- */
const pfMade = () => (Array.isArray(CO.pfold) ? CO.pfold : []);
const pfAll = () =>
  folderList(
    lbProgs().map(r => S.progs[r.id]),
    pfMade(),
  );
const pfIn = (p, n) => cleanFolder(p && p.folder).toLowerCase() === String(n).toLowerCase();
/* the folders beside the list of programmes: a column on a computer, a line of chips on a phone */
function pfRail(total) {
  const fs = pfAll(),
    loose = lbProgs().filter(r => !cleanFolder(S.progs[r.id].folder)).length,
    row = (v, l, n, more = '') =>
      `<span class="pf-r ${LB.fold === v ? 'on' : ''}"><button class="pf-f" data-act="pfGo" data-n="${esc(v)}" aria-pressed="${LB.fold === v}">${ic('book')}<span class="ell">${esc(l)}</span><small class="tn">${n}</small></button>${more}</span>`;
  return `<nav class="pf-rail" id="pfRail" aria-label="Folders" data-tour="lib.folders"><div class="pf-h"><b>Folders</b><button class="link" data-act="pfNew" id="pfNew">${ic('plus')} New</button></div>${row('', 'All programmes', total)}${fs
    .map(f =>
      row(
        f.n,
        f.n,
        f.count,
        LB.fold === f.n
          ? `<button class="pf-m" data-act="pfMenu" data-n="${esc(f.n)}" aria-label="More for ${esc(f.n)}">${ic('more', 'fill')}</button>`
          : '',
      ),
    )
    .join('')}${fs.length && loose ? row('-', 'Not in a folder', loose) : ''}${
    fs.length
      ? ''
      : `<p class="tiny muted pf-none">Group programmes by split or by who they are for: 3-day full body, Runners, Home and travel.</p>`
  }</nav>`;
}
A.pfGo = ({ n }) => {
  LB.fold = n || '';
  render();
};
function pfSheet(was) {
  openSheet(
    `${sh(was ? 'Rename the folder' : 'New folder')}<div class="sheet-b"><label class="f">Name<input class="inp" id="pfN" maxlength="40" value="${esc(was || '')}" placeholder="3-day full body" autocomplete="off"></label><p class="tiny muted">Folders are yours, to keep your programmes in order. A client never sees them.</p></div><div class="sheet-f"><button class="btn" data-act="pfSave" data-was="${esc(was || '')}">${was ? 'Rename' : 'Make the folder'}</button></div>`,
  );
  const n = /** @type {HTMLInputElement} */ ($('#pfN'));
  if (n) n.focus();
}
A.pfNew = () => {
  PF_FOR = '';
  pfSheet('');
};
A.pfMenu = ({ n }, el, e) => {
  if (e) e.stopPropagation();
  openMenu(el, [
    { act: 'pfRename', icon: 'edit', label: 'Rename', data: { n } },
    { act: 'pfDel', icon: 'trash', label: 'Remove the folder', data: { n } },
    { note: 'Removing a folder keeps its programmes.' },
  ]);
};
A.pfRename = ({ n }) => {
  PF_FOR = '';
  pfSheet(n);
};
function pfSaveDo(was) {
  const n = cleanFolder($('#pfN').value);
  if (!n) return toast('Give the folder a name.');
  const taken = pfAll().some(
    f => f.n.toLowerCase() === n.toLowerCase() && f.n.toLowerCase() !== (was || '').toLowerCase(),
  );
  if (taken) return toast('You already have a folder with that name.');
  const made = pfMade().slice();
  if (was) {
    const k = made.findIndex(x => x.toLowerCase() === was.toLowerCase());
    k >= 0 ? (made[k] = n) : made.push(n);
    for (const p of Object.values(S.progs))
      if (pfIn(p, was)) {
        p.folder = n;
        Store.put('programs', p.id, p); // filing is not a change to the programme, so its date stays
      }
  } else made.push(n);
  CO.pfold = made.slice(0, 40);
  saveCO();
  LB.fold = n;
  closeSheet();
  render();
  toast(was ? 'Folder renamed.' : 'Folder made. Move programmes into it from their page.', 'good');
}
A.pfDel = ({ n }) => {
  CO.pfold = pfMade().filter(x => x.toLowerCase() !== String(n).toLowerCase());
  for (const p of Object.values(S.progs))
    if (pfIn(p, n)) {
      delete p.folder;
      Store.put('programs', p.id, p);
    }
  saveCO();
  LB.fold = '';
  render();
  toast('Folder removed. Its programmes are still in All programmes.');
};
/* file one programme: from its page, or from the builder */
A.pfMove = ({ id }, el, e) => {
  if (e) e.stopPropagation();
  const p = S.progs[id];
  if (!p) return;
  const cur = cleanFolder(p.folder);
  openMenu(
    el,
    pfAll()
      .map(f => ({ act: 'pfPut', label: f.n, on: f.n === cur, data: { id, n: f.n } }))
      .concat(cur ? [{ act: 'pfPut', label: 'Take it out of the folder', data: { id, n: '' } }] : [])
      .concat([{ act: 'pfNewFor', icon: 'plus', label: 'New folder', data: { id } }]),
  );
};
A.pfPut = ({ id, n }) => {
  const p = S.progs[id];
  if (!p) return;
  n ? (p.folder = cleanFolder(n)) : delete p.folder;
  Store.put('programs', p.id, p);
  render();
  toast(n ? 'Moved to ' + n + '.' : 'Taken out of its folder.');
};
let PF_FOR = '';
A.pfNewFor = ({ id }) => {
  PF_FOR = id;
  pfSheet('');
};
/* a folder made from a programme's menu takes that programme with it */
A.pfSave = ({ was }) => {
  const id = PF_FOR,
    n = cleanFolder(($('#pfN') || {}).value);
  pfSaveDo(was);
  if ($('#pfN')) return; // refused: the sheet is still open, and so is who it was for
  PF_FOR = '';
  if (id && n && S.progs[id] && pfAll().some(f => f.n === n)) {
    S.progs[id].folder = n;
    Store.put('programs', id, S.progs[id]);
    render();
  }
};
/* the programmes shown: those of the folder picked */
const pfShown = rows =>
  !guided() || !LB.fold
    ? rows
    : rows.filter(r => (LB.fold === '-' ? !cleanFolder(S.progs[r.id].folder) : pfIn(S.progs[r.id], LB.fold)));

/* ---------- a programme's page: its blocks ---------- */
function pbPageTabs(s) {
  if (!guided() || !hasBlocks(s)) return '';
  const bs = progBlocks(s),
    at = clamp(LB.bk || 0, 0, bs.length - 1);
  return `<div class="pb-blocks" role="tablist" aria-label="Blocks" id="pbPageBlocks">${bs.map((b, i) => `<span class="pb-bt ${i === at ? 'on' : ''}"><button role="tab" aria-selected="${i === at}" data-act="pbPageBlock" data-i="${i}">${esc(b.n)}<small class="tn">${b.weeks ? b.weeks + ' wk' : 'ongoing'}</small></button></span>`).join('')}</div>`;
}
A.pbPageBlock = ({ i }) => {
  LB.bk = +i;
  LB.wk = 0;
  render();
};
/* the programme as its page shows it: the block picked in front */
function pbPageSrc(s) {
  if (!guided() || !hasBlocks(s)) return s;
  const bs = progBlocks(s),
    b = bs[clamp(LB.bk || 0, 0, bs.length - 1)];
  return { ...s, days: b.days, weeks: b.weeks };
}
/* what the table added, said on a day's card of a programme's page and wherever a row is read */
function pbRowWords(items, j) {
  const it = items[j],
    k = stOf(items, j);
  // a superset or a circuit is named with its letter ("Superset A"), as a programme's page always said it
  const g = k === 'ss' || k === 'circuit' ? ' ' + String(rowLetters(items)[j] || '').replace(/\d+$/, '') : '';
  return [k ? stLabel(items, j) + g : '', it.rir ? 'RIR ' + it.rir : ''].filter(Boolean);
}
