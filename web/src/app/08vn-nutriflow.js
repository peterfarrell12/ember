/* ================= a client's nutrition in one flow, and supplement stacks: the coach =================
   Cillian's feedback, 8 December 2026 (C10 and C11; Peter approved the build). The rules are in nutriflow.js.

   Targets and meal plan (A.nfOpen), from a client's Nutrition section and their Set up menu: one sheet, three
   columns on a computer and one after another on a phone.
     1. The calculator: age, sex, height and weight from what the client shares (or the coach's own record of a
        client they track), activity, goal rate a week, protein for each kg and fat's share. It says BMR and daily
        burn, both marked Estimate, and the target, with protein, carbohydrate and fat. What the coach types is
        kept in their own record as they type (rec.calc) and goes to nobody; Send goes through setTargets, the one
        path targets take to a client, so it is what it always was (an offer, or whatever that path becomes).
     2. The meal plan: the plan they are on, the coach's own plans as templates with the nearest to the target
        first, each assigned as it is or copied into the planner as this client's own, built to the new target,
        where every day is added up against it; or a new plan from the target.
     3. Supplement stacks: the client's stacks, and the coach's templates to add.

   Supplement stacks (A.skLib, a shelf of the Library): templates kept in the coach's own record (CO.stacks).
   A client gets a copy of their own through the "supps" part (pushAssign), as the typed list always went, so
   their app needs no new way in. A sample client's stacks are kept on the device and sent to nobody. Nothing
   here goes to Ember AI. */
const NF = { c: '', f: null, own: false, t: 0 };
const nfC = () => getClient(NF.c);
const nfFirst = c => esc(c.name.split(' ')[0]);
/* what the calculator starts from: the coach's last figures for this client, else what the client shares */
function nfStart(c) {
  const D = cvData(c),
    rec = D.rec,
    saved = rec.calc,
    v = (c.kind === 'live' && c.view && c.view.profile) || {},
    pf = rec.pf || {},
    kg = D.wts.length ? D.wts[D.wts.length - 1].kg : v.kg || pf.kg || (c.st && c.st.kg) || '',
    goal = v.goal || pf.aim || '',
    rate = goal === 'lose' ? -(v.rate || 0.5) : goal === 'gain' ? v.rate || 0.25 : 0;
  if (saved) return { ...saved };
  const sex = v.sex || pf.sex || '',
    t = D.t || {};
  return {
    // what they have now stands in the target's boxes until the calculator has what it needs
    ...(t.k ? { k: r0(t.k), p: r0(t.p) || '', c: r0(t.c) || '', f2: r0(t.f) || '' } : {}),
    sex: sex === 'f' || sex === 'm' ? sex : '',
    age: v.age || pf.age || '',
    cm: v.cm || pf.cm || '',
    kg: kg ? r1(kg) : '',
    act: v.act || 1.375,
    rate: FLOW_RATES.includes(rate) ? rate : rate < 0 ? -0.5 : rate > 0 ? 0.25 : 0,
    ppk: rate < 0 ? 1.8 : 1.6,
    fat: 0.27,
  };
}
A.nfOpen = ({ c, at } = {}) => {
  const cl = getClient(c || CC);
  if (!cl || cl.kind === 'me') return A.coTargets();
  closeMenu();
  NF.c = cl.id;
  NF.f = nfStart(cl);
  NF.own = !!(NF.f.k && NF.f.own);
  const f = NF.f,
    first = nfFirst(cl),
    num2 = (id, l, v, ph) =>
      `<label class="f">${l}<input class="inp" id="${id}" inputmode="decimal" value="${esc(String(v || ''))}" placeholder="${ph}" data-on="nfIn" autocomplete="off"></label>`;
  const box = openSheet(
    `${sh('Targets and meal plan for ' + first)}<div class="sheet-b nf" id="nfBox">
    <div class="nf-cols">
      <section class="nf-col" id="nfCalc"><div class="nf-h"><span class="nf-n">1</span><h2>Calorie calculator</h2></div>
        ${segHtml(
          'nfSex',
          [
            ['f', 'Female'],
            ['m', 'Male'],
          ],
          f.sex,
        )}
        <div class="grid3 nf-g">${num2('nfAge', 'Age', f.age, '34')}${num2('nfCm', 'Height, cm', f.cm, '168')}${num2('nfKg', 'Weight, kg', f.kg, '69.5')}</div>
        <label class="f">Activity<select class="inp" id="nfAct" data-on="nfIn">${ACTS.map(a => `<option value="${a[0]}" ${Number(a[0]) === Number(f.act) ? 'selected' : ''}>${a[1]}</option>`).join('')}</select></label>
        <div class="f"><span class="tiny muted" style="font-weight:700">Goal rate a week</span>${segHtml(
          'nfRate',
          FLOW_RATES.map(r => [String(r), rateWords(r)]),
          String(f.rate),
        )}</div>
        <div class="grid2 nf-g">${num2('nfPpk', 'Protein, g per kg', f.ppk, '1.8')}<label class="f">Fat, share of calories<select class="inp" id="nfFat" data-on="nfIn">${[0.25, 0.27, 0.3, 0.35].map(x => `<option value="${x}" ${Number(f.fat) === x ? 'selected' : ''}>${Math.round(x * 100)}%</option>`).join('')}</select></label></div>
        <div id="nfOut"></div>
      </section>
      <section class="nf-col" id="nfPlan"></section>
      <section class="nf-col" id="nfSupp"></section>
    </div>
    <p class="tiny muted">BMR and daily burn are worked out with the Mifflin-St Jeor equation from the figures above, so they are estimates. The target is never under ${fmt(1200)} kcal for a woman or ${fmt(1500)} for a man. General guidance, not medical advice.</p></div>
    <div class="sheet-f row nf-f"><span class="tiny muted grow" id="nfSaved">${cl.kind === 'live' ? 'Your figures are kept for you as you type. ' + first + ' sees nothing until you send.' : 'Your figures are kept as you type.'}</span><button class="btn" data-act="nfSend" id="nfGo" style="width:auto">${cl.kind === 'live' ? 'Send targets to ' + first : 'Save targets'}</button></div>`,
    true,
  );
  box.parentElement.classList.add('nf-dlg');
  SEG.nfSex = v => {
    NF.f.sex = v;
    nfCalc(true);
  };
  SEG.nfRate = v => {
    NF.f.rate = Number(v);
    nfCalc(true);
  };
  nfCalc(false);
  nfPlanDraw();
  nfSuppDraw();
  if (at === 'supp') setTimeout(() => $('#nfSupp') && $('#nfSupp').scrollIntoView({ block: 'start' }), 60);
};
/* the figures typed, read back; then the target worked out again unless the coach typed their own */
I.nfIn = el => {
  const f = NF.f,
    v = id => ($('#' + id) || {}).value || '';
  if (!f) return;
  if (['nfK', 'nfP', 'nfC', 'nfF'].includes(el.id)) {
    NF.own = true;
    const k = r0(num(v('nfK'))),
      p = r0(num(v('nfP')));
    // a target typed by hand: fat keeps its share and carbohydrate is what is left, as the calculator does it
    if (el.id === 'nfK' && k >= 1000) {
      const fat = Math.round((k * (Number(f.fat) || 0.27)) / 9 / 5) * 5;
      $('#nfF').value = String(fat);
      $('#nfC').value = String(Math.max(50, Math.round((k - p * 4 - fat * 9) / 4 / 5) * 5));
    }
    return nfKeep();
  }
  f.age = r0(num(v('nfAge'))) || '';
  f.cm = r1(num(v('nfCm'))) || '';
  f.kg = r1(num(v('nfKg'))) || '';
  f.act = num(v('nfAct'), 1.375);
  f.ppk = r1(num(v('nfPpk'))) || '';
  f.fat = num(v('nfFat'), 0.27);
  nfCalc(true);
};
const nfOutFig = (id, l, v) =>
  `<label class="f nf-t"><span>${l}</span><input class="inp tn" id="${id}" inputmode="numeric" value="${v || ''}" data-on="nfIn"></label>`;
/* the calculator's answer; a figure the coach changed by hand stays until a figure above it changes */
function nfCalc(changed) {
  const box = $('#nfOut'),
    f = NF.f;
  if (!box || !f) return;
  const r = flowTargets(f);
  if (changed) NF.own = false;
  if (r && !NF.own) Object.assign(f, { k: r.k, p: r.p, c: r.c, f2: r.f });
  if (!r) {
    box.innerHTML = `<p class="small muted nf-wait">Fill in sex, age, height and weight, and Ember works out the burn and a target. Or type the target yourself.</p>${nfFigs(f)}`;
  } else
    box.innerHTML = `<div class="nf-burn"><div><span>BMR</span><b class="tn">${fmt(r.bmr)}</b><span class="src e">Estimate</span></div><div><span>Daily burn</span><b class="tn">${fmt(r.burn)}</b><span class="src e">Estimate</span></div></div>${nfFigs(f)}${r.floored ? `<p class="tiny muted">The rate asked for would take the target under ${fmt(kcalFloorOf(f.sex))} kcal, so it stops there.</p>` : ''}`;
  nfSum();
  if (changed) nfKeep();
  nfPlanDraw();
}
const nfFigs = f =>
  `<div class="nf-tg">${nfOutFig('nfK', 'Target, kcal', f.k)}<div class="grid3 nf-g">${nfOutFig('nfP', 'Protein, g', f.p)}${nfOutFig('nfC', 'Carbs, g', f.c)}${nfOutFig('nfF', 'Fat, g', f.f2)}</div><p class="tiny muted" id="nfSum"></p></div>`;
function nfSum() {
  const el = $('#nfSum'),
    f = NF.f;
  if (!el || !f || !f.k) return;
  const made = (f.p || 0) * 4 + (f.c || 0) * 4 + (f.f2 || 0) * 9;
  el.textContent = `Protein, carbs and fat come to ${fmt(made)} kcal${Math.abs(made - f.k) <= f.k * 0.05 ? ', which matches the target' : made > f.k ? ', ' + fmt(made - f.k) + ' over the target' : ', ' + fmt(f.k - made) + ' under the target'}.${f.kg && f.p ? ' Protein is ' + r1(f.p / f.kg) + ' g for each kg.' : ''}`;
}
/* kept in the coach's own record as they type: never sent */
function nfKeep() {
  const c = nfC(),
    f = NF.f,
    v = id => r0(num(($('#' + id) || {}).value));
  if (!c || !f) return;
  if ($('#nfK')) Object.assign(f, { k: v('nfK'), p: v('nfP'), c: v('nfC'), f2: v('nfF') });
  nfSum();
  clearTimeout(NF.t);
  NF.t = setTimeout(() => {
    recOf(c.id).calc = { ...f, own: NF.own };
    saveCO();
    const s = $('#nfSaved');
    if (s) s.textContent = 'Saved for you. ' + (c.kind === 'live' ? nfFirst(c) + ' sees nothing until you send.' : '');
    nfPlanDraw();
  }, 500);
}
/* the target the flow is working to: the one worked out, else what the client has */
const nfTarget = () => {
  const f = NF.f || {},
    c = nfC(),
    t = (c && cvData(c).t) || {};
  return f.k ? { k: f.k, p: f.p || 0, c: f.c || 0, f: f.f2 || 0 } : t.k ? { k: t.k, p: t.p, c: t.c, f: t.f } : null;
};
A.nfSend = async () => {
  const c = nfC(),
    tg = nfTarget(),
    f = NF.f;
  if (!c || !f) return;
  if (!(tg && tg.k >= 1000 && tg.k <= 6000)) return toast('Set a target between 1,000 and 6,000 kcal first.');
  if (tg.p * 4 + tg.c * 4 + tg.f * 9 > tg.k * 1.1)
    return toast('Those grams add up to more than the calories. Check the figures.');
  const was = c.kind === 'sample' ? cvData(c).t || {} : recOf(c.id).t || {},
    t = { ...was, k: tg.k };
  for (const k of ['p', 'c', 'f']) if (tg[k]) t[k] = tg[k];
  const go = $('#nfGo');
  if (go) go.disabled = true;
  try {
    if (!(await setTargets(c, t))) return;
    recOf(c.id).calc = { ...f, own: NF.own };
    saveCO();
    renderClient();
    toast(c.kind === 'live' ? 'Targets sent to ' + c.name.split(' ')[0] + '.' : 'Targets saved.', 'good');
  } finally {
    if (go) go.disabled = false;
  }
};

/* ---------- 2. the meal plan ---------- */
function nfPlanDraw() {
  const box = $('#nfPlan'),
    c = nfC();
  if (!box || !c) return;
  const tg = nfTarget(),
    first = nfFirst(c),
    head = `<div class="nf-h"><span class="nf-n">2</span><h2>Meal plan</h2></div>`;
  if (!libOn() || !cgLinked(c)) {
    box.innerHTML = `${head}<p class="small muted">${c.kind === 'sample' ? first + ' is a sample client. With a client who has their own Ember account, you start them on a meal plan here, built to the target beside it.' : 'A meal plan goes to a client with their own Ember account. Invite ' + first + ' and you can start them on one here.'}</p>${c.kind === 'sample' ? mpSampleCard(c) : ''}`;
    return;
  }
  if (LIB.items === null) {
    libLoad().then(() => $('#nfPlan') && nfPlanDraw());
    box.innerHTML = `${head}<p class="small muted">Loading your meal plans</p>`;
    return;
  }
  const cur = mpOfClient(c),
    plans = plansNear(
      LIB.items.filter(x => x.kind === 'menu' && planDated(x.body)).map(x => ({ id: x.id, it: x, tg: x.body.tg })),
      tg ? tg.k : 0,
    ),
    near = (b, k) => {
      const at = b.tg && b.tg.k;
      if (!at || !k) return '';
      return insideTarget(at, k)
        ? `<span class="pill good">Inside target</span>`
        : `<span class="pill">${at > k ? fmt(at - k) + ' over' : fmt(k - at) + ' under'}</span>`;
    };
  box.innerHTML = `${head}
    ${
      cur
        ? `<div class="nf-cur" id="nfCur"><b>${esc(cur.it.title)}</b><span class="small muted">${esc(mpWhere(cur.it.body, cur.start))}${cur.it.body.tg ? ' · built to ' + fmt(cur.it.body.tg.k) + ' kcal' : ''}</span>${tg ? near(cur.it.body, tg.k) : ''}<div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn sm ghost" data-act="ktEdit" data-id="${cur.it.id}">${ic('edit')} Open</button><button class="btn sm ghost" data-act="nfCopy" data-id="${cur.it.id}">${ic('copy')} Copy for ${first}</button></div></div>`
        : `<p class="small muted">${first} is not on a meal plan yet.</p>`
    }
    ${tg ? `<button class="act" data-act="nfNewPlan" id="nfNew">${ic('plus')}<span>Build a plan to ${fmt(tg.k)} kcal<small>One to four weeks, each day added up against the target</small></span></button>` : ''}
    <div class="grp" style="margin:4px 0 0">Your plans${tg ? ', nearest the target first' : ''}</div>
    <div class="nf-list" id="nfPlans">${
      plans
        .map(({ it }) => {
          const b = it.body;
          return `<div class="nf-row"><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(it.title)}</b><small class="muted">${esc(ktSub(it))}${b.tg ? ' · ' + fmt(b.tg.k) + ' kcal' : ''}${b.fit ? ' · sized to each client' : ''}</small></span>${tg ? near(b, tg.k) : ''}<span class="row nf-ra"><button class="link" data-act="nfCopy" data-id="${it.id}">Copy</button><button class="link" data-act="mpStartFor" data-id="${it.id}" data-c="${esc(c.id)}">Assign</button></span></div>`;
        })
        .join('') ||
      `<p class="small muted">You have no meal plans with weeks yet. Build one from the target above.</p>`
    }</div>
    <p class="tiny muted">Assign starts ${first} on a plan as it is${tg ? ', and a plan sized to each client fits their own calories' : ''}. Copy opens it in the planner as ${first}'s own, built to this target, to change before you start them on it.</p>`;
}
/* a plan copied as this client's own, built to the target in the calculator */
A.nfCopy = ({ id }) => {
  const it = (LIB.items || []).find(x => x.id === id),
    c = nfC(),
    tg = nfTarget();
  if (!it || !c) return;
  const b = clone(it.body || {});
  if (tg) b.tg = { k: r0(tg.k), p: r0(tg.p), c: r0(tg.c), f: r0(tg.f) };
  b.fit = false; // a plan for one person is laid out at the servings the coach sets
  mpEditor(
    { id: '', kind: 'menu', title: (it.title + ' for ' + c.name.split(' ')[0]).slice(0, 80), body: b, to_all: false },
    { c: c.id },
  );
};
A.nfNewPlan = () => {
  const c = nfC(),
    tg = nfTarget();
  if (!c || !tg) return;
  mpEditor(
    {
      id: '',
      kind: 'menu',
      title: '',
      body: {
        about: '',
        fit: false,
        wk: 1,
        rep: false,
        days: planBlank(1),
        tg: { k: r0(tg.k), p: r0(tg.p), c: r0(tg.c), f: r0(tg.f) },
      },
      to_all: false,
    },
    { c: c.id },
  );
};

/* ---------- supplement stacks: a client's own ---------- */
const skOfClient = c => {
  const r = CO.clients[c.id] || {};
  return stacksOf({ list: r.supps || [], stacks: r.suppSt || [] });
};
/* a client's stacks saved, and sent where there is an app to send them to */
async function skPut(c, stacks) {
  const part = partOf(stacks);
  if (c.kind === 'live') {
    if (!c.uid || !(await pushAssign(c.uid, 'supps', part))) return false;
  }
  const r = recOf(c.id);
  r.supps = part.list;
  r.suppSt = part.stacks;
  saveCO();
  return true;
}
const skCan = c => !!c && (cgLinked(c) || c.kind === 'sample');
function skStacksHtml(c, stacks, opts = {}) {
  return stacks
    .map(
      s =>
        `<div class="sk-st"><div class="between"><b class="sk-n">${esc(s.n)}${s.when ? `<small class="muted"> · ${esc(s.when)}</small>` : ''}</b>${opts.edit ? `<button class="link" data-act="skEdit" data-c="${esc(c.id)}" data-sid="${esc(s.sid)}">Change</button>` : ''}</div>${s.items.map(it => `<div class="sk-it"><span class="ell">${esc(it.n)}</span><span class="muted tn">${esc(it.amt || 'No dose set')}</span></div>`).join('')}</div>`,
    )
    .join('');
}
function nfSuppDraw() {
  const box = $('#nfSupp'),
    c = nfC();
  if (!box || !c) return;
  const head = `<div class="nf-h"><span class="nf-n">3</span><h2>Supplement stack</h2></div>`;
  if (!skCan(c)) {
    box.innerHTML = `${head}<p class="small muted">Stacks go to a client with their own Ember account, who sees each dose, when to take it and your note.</p>`;
    return;
  }
  const mine = skOfClient(c),
    tpls = CO.stacks || [];
  box.innerHTML = `${head}${c.kind === 'sample' ? `<p class="tiny muted">${nfFirst(c)} is a sample client: what you add is kept on this device and sent to nobody.</p>` : ''}
    <div class="stack" style="gap:8px" id="nfStacks">${skStacksHtml(c, mine, { edit: true }) || `<p class="small muted">No supplements set.</p>`}</div>
    <div class="grp" style="margin:4px 0 0">Add from your templates</div>
    <div class="nf-list" id="nfTpls">${
      tpls
        .map(t => {
          const has = mine.some(m => m.from === t.sid);
          return `<div class="nf-row"><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(t.n)}</b><small class="muted">${esc(t.items.map(x => x.n).join(', '))}</small></span><button class="link" data-act="skGive" data-sid="${esc(t.sid)}">${has ? 'Send again' : 'Add'}</button></div>`;
        })
        .join('') ||
      `<p class="small muted">No templates yet. Make one once, such as a morning stack, and add it to anyone.</p>`
    }</div>
    <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn sm ghost" data-act="skEdit" data-c="${esc(c.id)}">${ic('plus')} Write one for ${nfFirst(c)}</button><button class="btn sm ghost" data-act="skLib">${ic('book')} Your templates</button></div>
    <p class="tiny muted">${nfFirst(c)} sees each dose, when to take it, the brand, your link and code, and your note. They are told it is general guidance and to check with a doctor or pharmacist first.</p>`;
}
A.skGive = async ({ sid }) => {
  const c = nfC(),
    t = (CO.stacks || []).find(x => x.sid === sid);
  if (!c || !t) return;
  const next = giveStack(skOfClient(c), t);
  if (next.length > STACK_MAX) return toast(`A client can have up to ${STACK_MAX} stacks.`);
  if (!(await skPut(c, next))) return;
  nfSuppDraw();
  renderClient();
  toast(c.kind === 'live' ? t.n + ' sent to ' + c.name.split(' ')[0] + '.' : t.n + ' added.', 'good');
};
/* the client's card in their Nutrition section, in place of the typed list */
function skClientCard(c) {
  if (!skCan(c)) return '';
  const mine = skOfClient(c);
  return `<section class="card stack" id="skCard"><div class="between"><h2>Supplements</h2><button class="link" data-act="nfOpen" data-c="${esc(c.id)}" data-at="supp">${mine.length ? 'Change' : 'Set'}</button></div>${mine.length ? skStacksHtml(c, mine, { edit: true }) : `<p class="small muted">Stacks they can check each day, with the dose, when to take it, the brand, a link and your code. General guidance only: they are told to check with a doctor or pharmacist first.</p>`}</section>`;
}

/* ---------- supplement stacks: the editor, for a template or one client's copy ---------- */
const SK = { ed: null, c: '', sid: '' };
A.skEdit = ({ sid, c } = {}) => {
  const cl = c ? getClient(c) : null,
    src = cl ? skOfClient(cl).find(x => x.sid === sid) : (CO.stacks || []).find(x => x.sid === sid);
  SK.c = cl ? cl.id : '';
  SK.sid = src ? src.sid : '';
  SK.ed = src
    ? clone({ n: src.n, when: src.when, from: src.from || '', items: src.items })
    : { n: '', when: 'Morning', items: [{ n: '', amt: '' }] };
  if (!SK.ed.items.length) SK.ed.items.push({ n: '' });
  const first = cl ? nfFirst(cl) : '';
  openSheet(
    `${sh(src ? (cl ? first + "'s " + src.n.toLowerCase() : 'Change the stack') : cl ? 'A stack for ' + first : 'A supplement stack')}<div class="sheet-b sk-ed">
      <div class="grid2"><label class="f">Name<input class="inp" id="skN" maxlength="40" value="${esc(SK.ed.n)}" placeholder="Morning stack" data-on="skHead" autocomplete="off"></label>
      <label class="f">When, for the whole stack<input class="inp" id="skW" maxlength="40" list="skTimes" value="${esc(SK.ed.when || '')}" placeholder="Morning" data-on="skHead" autocomplete="off"></label></div>
      <datalist id="skTimes">${SUPP_TIMES.map(t => `<option value="${t}">`).join('')}</datalist>
      <div id="skItems" class="stack" style="gap:10px"></div>
      <button class="btn sm ghost" data-act="skAddItem" style="align-self:flex-start">${ic('plus')} Add a supplement</button>
      <p class="tiny muted">${cl ? `Saved, this goes to ${first} as you wrote it, beside the general guidance line they always see.` : 'A template is kept with you. Each client you add it to gets a copy of their own, which you can change for them.'} A discount code and a link are yours: Ember does not check them, and takes nothing from a sale.</p></div>
    <div class="sheet-f row" style="gap:8px">${src ? `<button class="btn ghost" style="width:auto" data-act="skDel" id="skDel">${cl ? 'Remove from ' + first : 'Delete'}</button>` : ''}${!cl && src ? `<button class="btn ghost" style="width:auto" data-act="skAssign" data-sid="${esc(src.sid)}">Assign</button>` : ''}<button class="btn" data-act="skSave" id="skGo">${cl ? (cl.kind === 'live' ? 'Save and send' : 'Save') : 'Save the template'}</button></div>`,
    true,
  );
  skItemsDraw();
};
function skItemsDraw() {
  const box = $('#skItems');
  if (!box) return;
  const f = (i, k, l, ph, max, full) =>
    `<label class="f${full ? ' sk-full' : ''}">${l}<input class="inp" data-on="skIn" data-i="${i}" data-k="${k}" maxlength="${max}" value="${esc(String((SK.ed.items[i] || {})[k] || ''))}" placeholder="${ph}" autocomplete="off"${k === 'url' ? ' inputmode="url"' : ''}></label>`;
  box.innerHTML = SK.ed.items
    .map(
      (
        it,
        i,
      ) => `<div class="card sk-row"><div class="between"><b class="small">Supplement ${i + 1}</b>${SK.ed.items.length > 1 ? `<button class="link" data-act="skDelItem" data-i="${i}">Remove</button>` : ''}</div>
      <div class="sk-g">${f(i, 'n', 'Name', 'Vitamin D3', 60)}${f(i, 'amt', 'Dose', '2,000 IU', 40)}${f(i, 'when', 'When, if not the stack’s', 'With food', 60)}${f(i, 'brand', 'Brand', 'Optional', 60)}${f(i, 'url', 'Buy link', 'https://', 300)}${f(i, 'code', 'Discount code', 'Optional', 30)}${f(i, 'tags', 'Tags, with commas', 'Bones, immunity', 120)}${f(i, 'note', 'Your note', 'Why you suggest it, and anything to watch', 400, true)}</div></div>`,
    )
    .join('');
}
I.skHead = () => {
  SK.ed.n = ($('#skN').value || '').trim();
  SK.ed.when = ($('#skW').value || '').trim();
};
I.skIn = el => {
  const it = SK.ed.items[Number(el.dataset.i)];
  if (it) it[el.dataset.k] = el.value;
};
A.skAddItem = () => {
  if (SK.ed.items.length >= SUPP_MAX) return toast(`Up to ${SUPP_MAX} in a stack.`);
  SK.ed.items.push({ n: '' });
  skItemsDraw();
  const ins = $$('#skItems input[data-k="n"]');
  if (ins.length) ins[ins.length - 1].focus();
};
A.skDelItem = ({ i }) => {
  SK.ed.items.splice(Number(i), 1);
  skItemsDraw();
};
A.skSave = async () => {
  I.skHead();
  const st = cleanStack({ ...SK.ed, sid: SK.sid || '' });
  if (!SK.ed.n) return toast('Give the stack a name.');
  if (!st) return toast('Add at least one supplement with a name.');
  if (SK.ed.items.some(x => String(x.url || '').trim() && !suppUrl(x.url)))
    return toast('One of the links is not a web address.');
  const cl = SK.c ? getClient(SK.c) : null;
  if (cl) {
    const cur = skOfClient(cl),
      i = cur.findIndex(x => x.sid === SK.sid),
      next = cur.slice();
    if (i >= 0) next[i] = st;
    else next.push(st);
    if (next.length > STACK_MAX) return toast(`A client can have up to ${STACK_MAX} stacks.`);
    if (!(await skPut(cl, next))) return;
    closeSheet();
    nfSuppDraw();
    if ($('#ccBody')) renderClient();
    return toast(cl.kind === 'live' ? 'Sent to ' + cl.name.split(' ')[0] + '.' : 'Saved.', 'good');
  }
  const list = (CO.stacks = (CO.stacks || []).slice()),
    i = list.findIndex(x => x.sid === st.sid);
  st.ed = Date.now();
  if (i >= 0) list[i] = st;
  else {
    if (list.length >= 40) return toast('You have 40 templates. Delete one first.');
    list.unshift(st);
  }
  saveCO();
  closeSheet();
  skLibDraw();
  nfSuppDraw();
  if (lbIsTab(S.tab)) render();
  const holders = skHolders(st.sid);
  toast(
    i >= 0 && holders.length ? 'Saved. Clients keep their own copy until you send it again.' : 'Template saved.',
    'good',
    i < 0 ? { label: 'Assign it', act: 'skAssign', data: { sid: st.sid } } : undefined,
  );
};
A.skDel = async () => {
  const b = $('#skDel'),
    cl = SK.c ? getClient(SK.c) : null;
  if (b && !b.dataset.sure) {
    b.dataset.sure = '1';
    b.textContent = cl ? 'Remove it' : 'Delete it';
    return;
  }
  if (cl) {
    if (
      !(await skPut(
        cl,
        skOfClient(cl).filter(x => x.sid !== SK.sid),
      ))
    )
      return;
    closeSheet();
    nfSuppDraw();
    if ($('#ccBody')) renderClient();
    return toast('Removed.');
  }
  CO.stacks = (CO.stacks || []).filter(x => x.sid !== SK.sid);
  saveCO();
  closeSheet();
  skLibDraw();
  nfSuppDraw();
  if (lbIsTab(S.tab)) render();
  toast('Deleted. Clients keep the copy they have.');
};

/* ---------- supplement stacks: the coach's templates, a shelf of the Library ---------- */
const skHolders = sid =>
  clientList().filter(c => c.kind !== 'me' && ((CO.clients[c.id] || {}).suppSt || []).some(m => m.from === sid));
const skWhoWords = n => (n ? ktPlural(n, 'client') : 'Nobody yet');
A.skLib = () => {
  openSheet(
    `${sh('Supplement stacks')}<div class="sheet-b" id="skLib"></div><div class="sheet-f row" style="gap:8px"><button class="btn" data-act="skEdit">${ic('plus')} New stack</button></div>`,
    true,
  );
  skLibDraw();
};
function skLibDraw() {
  const box = $('#skLib');
  if (!box) return;
  const list = CO.stacks || [];
  box.innerHTML = `<p class="small muted">A stack is a set of supplements for a time of day, with the dose, the brand, a link, your discount code and a note. Make it once, then add it to a client from their Targets and meal plan, or assign it here. Each client gets a copy you can change for them.</p>
    <div class="list" id="skRows">${list
      .map(
        t =>
          `<div class="nf-row sk-lr"><button class="grow sk-open" data-act="skEdit" data-sid="${esc(t.sid)}" style="min-width:0"><b class="ell" style="display:block">${esc(t.n)}</b><small class="muted">${esc([t.when, t.items.map(x => x.n + (x.amt ? ' ' + x.amt : '')).join(', ')].filter(Boolean).join(' · '))}</small></button><span class="pill">${skWhoWords(skHolders(t.sid).length)}</span><button class="link" data-act="skAssign" data-sid="${esc(t.sid)}">Assign</button></div>`,
      )
      .join('')}</div>
    ${list.length ? '' : `<div class="card stack" id="skEmpty"><p class="small">No stacks yet.</p><button class="btn sm ghost" data-act="skExamples" style="align-self:flex-start">Start from an example</button><p class="tiny muted">A morning and an evening stack with the names of common supplements and no doses: you set every dose yourself.</p></div>`}`;
}
A.skExamples = () => {
  CO.stacks = STACK_EXAMPLES.map((x, i) => {
    const s = cleanStack({ ...x, sid: 'k' + stackHash(x.n + newId()) });
    s.ed = Date.now() - i;
    return s;
  });
  saveCO();
  skLibDraw();
  nfSuppDraw();
  if (lbIsTab(S.tab)) render();
  toast('Two stacks added. Open each to set the doses.');
};
/* a template to several clients at once: each gets a copy of their own */
A.skAssign = ({ sid }) => {
  const t = (CO.stacks || []).find(x => x.sid === sid);
  if (!t) return;
  const cs = clientList().filter(skCan);
  if (!cs.length) return toast('Invite a client first: a stack goes to clients with their own Ember account.');
  SK.pick = cs.filter(c => skHolders(sid).some(h => h.id === c.id)).map(c => c.id);
  openSheet(
    `${sh('Assign ' + t.n)}<div class="sheet-b"><div class="stack" style="gap:6px" id="skWho">${cs.map(c => `<button class="chk" data-act="skPick" data-c="${esc(c.id)}" aria-pressed="${SK.pick.includes(c.id)}"><span class="tb"></span><span>${esc(c.name)}${c.kind === 'sample' ? ' <span class="pill">Sample</span>' : ''}</span></button>`).join('')}</div>
    <p class="tiny muted">Each gets this stack as it is now. Someone who has it already gets it again with your changes, in place of their copy.</p></div>
    <div class="sheet-f"><button class="btn" data-act="skAssignGo" data-sid="${esc(sid)}" id="skAGo">Assign</button></div>`,
  );
};
A.skPick = ({ c }, el) => {
  const i = SK.pick.indexOf(c);
  if (i >= 0) SK.pick.splice(i, 1);
  else SK.pick.push(c);
  el.setAttribute('aria-pressed', String(i < 0));
};
A.skAssignGo = async ({ sid }) => {
  const t = (CO.stacks || []).find(x => x.sid === sid);
  if (!t) return;
  if (!SK.pick.length) return toast('Choose at least one client.');
  const go = $('#skAGo');
  go.disabled = true;
  let n = 0;
  for (const id of SK.pick) {
    const c = getClient(id);
    if (!c) continue;
    const next = giveStack(skOfClient(c), t);
    if (next.length <= STACK_MAX && (await skPut(c, next))) n++;
  }
  closeSheet();
  skLibDraw();
  nfSuppDraw();
  if (lbIsTab(S.tab)) render();
  if ($('#ccBody')) renderClient();
  toast(
    n ? `${t.n} assigned to ${ktPlural(n, 'client')}.` : 'Nothing was sent. Check your connection and try again.',
    n ? 'good' : '',
  );
};
/* a stack as a row of the Library */
const lbRowStack = t => ({
  key: 'k:' + t.sid,
  kind: 'Supplement stack',
  shelf: 'stacks',
  n: t.n,
  s: [t.when, ktPlural(t.items.length, 'supplement')].filter(Boolean).join(' · '),
  who: { n: skHolders(t.sid).length },
  ed: t.ed || 0,
  find: t.items.map(x => [x.n, x.brand, (x.tags || []).join(' ')].join(' ')).join(' '),
});
