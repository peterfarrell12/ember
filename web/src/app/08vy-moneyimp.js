/* ---------- Money B5: past payments brought in from a file ----------
   A bank statement or Stripe's payments export, saved as CSV, read on this device (payimport.js). Each row is
   matched to a client by an email you hold for them or their exact full name, never by part of a name; a row
   with no match is said and left unticked, with a list to choose the client by hand. Only what is ticked is sent:
   the day, the amount, the currency, the client and the row's key, never the file's names, emails or words.
   The same file brought in twice adds nothing (the key; money_pays_import). Web only, never a sample. */
const MNI = { res: null, pick: {}, tick: {}, busy: false, file: '' };

function mniPeople() {
  return clientList()
    .filter(c => (c.kind === 'live' || c.kind === 'manual') && !c.self)
    .map(c => {
      const l = c.kind === 'live' ? (CG.links || []).find(x => x.id === c.link) : null;
      return { ref: trmRef(c), name: c.name, email: (l && l.email) || c.email || '' };
    })
    .filter(p => p.ref);
}
const mniHad = () => new Set((TRN.pays || []).map(p => p.ref).filter(r => /^imp:/.test(r || '')));

A.mnImport = () => {
  if (!trmCash() || !trmServer()) return;
  MNI.res = null;
  MNI.pick = {};
  MNI.tick = {};
  MNI.file = '';
  openSheet(
    `${sh('Bring in past payments')}<div class="sheet-b stack" id="mniB">${mniHtml()}</div><div class="sheet-f" id="mniF">${mniFoot()}</div>`,
    true,
  );
};
function mniDraw() {
  if ($('#mniB')) $('#mniB').innerHTML = mniHtml();
  if ($('#mniF')) $('#mniF').innerHTML = mniFoot();
}
function mniHtml() {
  const r = MNI.res;
  if (!r)
    return `<p class="small">A statement from your bank or the payments export from Stripe, saved as a CSV file. Ember reads it on this device and shows you each payment that came in before anything is kept.</p><p class="small muted">A payment is matched to a client by an email you have for them or their full name exactly as you have it. Anything else waits for you to choose. Money going out, refunds and failed payments are left out.</p><button class="btn" data-act="mnImpPick" id="mniPick">${ic('plus')} Choose a CSV file</button><p class="tiny muted">Only the day, the amount and the client are kept. Bringing in the same file again adds nothing.</p>`;
  if (!r.ok)
    return `<p class="small">${esc(r.err)}</p><button class="btn sm ghost" data-act="mnImpPick">Choose another file</button>`;
  const had = mniHad(),
    ppl = mniPeople(),
    rows = r.rows
      .map(x => {
        const was = had.has(x.key),
          sel = MNI.pick[x.line] || '';
        return `<div class="mn-r" data-line="${x.line}"><label class="row grow" style="gap:var(--s2)"><input type="checkbox" data-on="mnImpTick" data-line="${x.line}" ${was ? 'disabled' : MNI.tick[x.line] ? 'checked' : ''} aria-label="Bring in the payment on line ${x.line}"><span class="grow"><b class="tn">${esc(amountWords(x.amount, x.currency))}</b> <span class="small muted">${esc(trmFmt(x.paid_on))}</span><span class="tiny muted" style="display:block">${esc([x.name, x.email, x.desc].filter(Boolean).join(' · ').slice(0, 90) || 'Line ' + x.line)}</span></span></label>${
          was
            ? '<span class="pill">Already in</span>'
            : `<select class="inp sm" data-on="mnImpWho" data-line="${x.line}" aria-label="Whose payment"><option value="">Not brought in</option>${ppl
                .map(p => `<option value="${esc(p.ref)}" ${p.ref === sel ? 'selected' : ''}>${esc(p.name)}</option>`)
                .join('')}</select>`
        }</div>`;
      })
      .join(''),
    n = r.rows.length,
    m = r.rows.filter(x => MNI.pick[x.line]).length;
  return `<p class="small"><b>${n}</b> ${n === 1 ? 'payment' : 'payments'} came in${MNI.file ? ' in ' + esc(MNI.file) : ''}; ${m} matched to a client.${r.unsure ? ' Ember read the dates with the day first, as Irish and UK files have them.' : ''}</p>${
    n ? `<div class="mn-list" id="mniRows">${rows}</div>` : ''
  }${
    r.out.length
      ? `<details id="mniOut"><summary class="small">${r.out.length} ${r.out.length === 1 ? 'row' : 'rows'} left out</summary><ul class="tiny muted">${r.out
          .slice(0, 40)
          .map(o => `<li>Line ${o.line}: ${esc(o.why)}</li>`)
          .join('')}</ul></details>`
      : ''
  }<p class="tiny muted">Each is kept as a fee, typed in, on the client’s term for that day where they have one.</p>`;
}
function mniFoot() {
  const n = mniChosen().length;
  return MNI.res && MNI.res.ok
    ? `<button class="btn" data-act="mnImpGo" id="mniGo" ${n && !MNI.busy ? '' : 'disabled'}>${n ? 'Bring in ' + n : 'Tick what to bring in'}</button>`
    : '';
}
const mniChosen = () =>
  MNI.res && MNI.res.ok ? MNI.res.rows.filter(x => MNI.tick[x.line] && MNI.pick[x.line] && !mniHad().has(x.key)) : [];

A.mnImpPick = async () => {
  const f = await pickFile('.csv,text/csv,.txt,text/plain');
  if (!f) return;
  if (/\.(xlsx?|numbers)$/i.test(f.name)) {
    MNI.res = { ok: false, err: 'Save the spreadsheet as CSV first, then choose that file.', rows: [], out: [] };
    return mniDraw();
  }
  if (f.size > 5 * 1048576) {
    MNI.res = { ok: false, err: 'That file is too big. Choose a shorter stretch of dates.', rows: [], out: [] };
    return mniDraw();
  }
  let text = '';
  try {
    text = await f.text();
  } catch (e) {
    MNI.res = { ok: false, err: 'That file could not be read.', rows: [], out: [] };
    return mniDraw();
  }
  mniRead(text, f.name);
};
function mniRead(text, name) {
  MNI.file = String(name || '').slice(0, 60);
  MNI.res = readPays(text, CO.trmCur || 'EUR');
  MNI.pick = {};
  MNI.tick = {};
  if (MNI.res.ok) {
    const m = matchPays(MNI.res.rows, mniPeople()),
      had = mniHad();
    MNI.res.rows.forEach((x, i) => {
      if (m[i].ref) MNI.pick[x.line] = m[i].ref;
      if (m[i].ref && !had.has(x.key)) MNI.tick[x.line] = true;
    });
  }
  mniDraw();
}
I.mnImpTick = el => {
  MNI.tick[el.dataset.line] = el.checked;
  if ($('#mniF')) $('#mniF').innerHTML = mniFoot();
};
I.mnImpWho = el => {
  MNI.pick[el.dataset.line] = el.value;
  MNI.tick[el.dataset.line] = !!el.value;
  const box = $(`#mniRows input[data-line="${el.dataset.line}"]`);
  if (box) box.checked = !!el.value;
  if ($('#mniF')) $('#mniF').innerHTML = mniFoot();
};
A.mnImpGo = async () => {
  const rows = mniChosen();
  if (!rows.length || MNI.busy) return;
  MNI.busy = true;
  mniDraw();
  try {
    const r =
      (await trmRpc('money_pays_import', {
        p_rows: rows.map(x => ({
          key: x.key,
          paid_on: x.paid_on,
          amount: x.amount,
          currency: x.currency,
          client_ref: MNI.pick[x.line],
        })),
      })) || {};
    MNI.busy = false;
    closeSheet();
    toast(
      'Brought in ' +
        (r.added || 0) +
        (r.had ? '. ' + r.had + ' were already in' : '') +
        (r.bad ? '. ' + r.bad + ' could not be kept' : ''),
    );
    await trmLoad(true);
    trmRedraw();
  } catch (e) {
    MNI.busy = false;
    mniDraw();
    toast('That did not save. Check your connection and try again.');
  }
};
