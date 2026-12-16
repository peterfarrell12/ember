/* ================= meal plans: a coach lays out weeks of eating, a client follows them =================
   Owner's request, December 2026 ("Can I create and assign meal plans?"). A meal plan is the library item
   that used to be called a menu (kind 'menu'), grown up: one to four weeks laid out on a grid, each day added
   up against a target, a swap or two the coach allows for a meal, a start date for each client, and a view of
   how it is being followed. The rules are in mealplan.js; this file holds the screens.

   The coach: the planner (mpEditor), who is on a plan and from when, and the Meal plan card in a client's
   Nutrition section. The client: the day's meals on Today, a Meal plan page with the week, a swap, logging a
   meal or the whole day, and a shopping list.

   The rules that hold: a plan is something to follow if it suits, never a change to the diary, and nothing is
   logged for the client. Figures are the recipe's own (worked out from Ember's food data, or the coach's as
   typed) or the coach's for a typed meal, and a day sized to the client's calories is marked Estimate. How a
   plan is followed is counted from the diary the client already shares (food), by the names of the meals:
   nothing new is sent. Nothing here goes to Ember AI except a coach's own request for a draft (mpDraft). */
const MP = {
  ed: null, // the plan in the planner
  wk: 0, // the week on screen there
  day: 0, // and, on a phone, the day
  q: '',
  slot: null, // where the meal being picked goes
  drag: null,
  pg: null, // the plan page that is open: { id, k: a date, or i: a day of the plan when there are no dates }
  forC: '', // the client a new plan is being built for
};
const MP_SW = 'ember:mpsw'; // the swaps a client chose, on their device
const MP_SHOP = 'ember:mpshop'; // and what they ticked off a shopping list
const mpWide = () => matchMedia('(min-width: 1000px)').matches;
const mpRecipe = rid => (ktItem(rid) || {}).body;
const mpDayWord = (b, i) => (planDated(b) && b.wk > 1 ? `Week ${Math.floor(i / 7) + 1}, ` : '') + b.days[i].n;
const mpFig = x =>
  `${fmt(x.k)} kcal · ${r0(x.p)} g protein${x.c != null && x.f != null ? ` · ${r0(x.c)} g carbs · ${r0(x.f)} g fat` : ''}`;

/* ---------- the coach: the list of plans ---------- */
function mpList(list) {
  return `<div class="list kt-rows" id="mpList">${list
    .map(it => {
      const b = it.body || {},
        on = libReach(it).length;
      return `<button class="kt-row" data-act="ktEdit" data-id="${it.id}"><span class="kt-pic th none">${ic('cal')}</span><span class="kt-rc"><b>${esc(it.title)}</b><span class="small muted">${esc(ktSub(it))}${b.tg ? ' · built to ' + fmt(b.tg.k) + ' kcal' : ''}</span><span class="row" style="gap:4px;flex-wrap:wrap">${planDated(b) ? `<span class="pill">${b.rep ? 'Goes round' : 'Ends after ' + ktPlural(b.wk, 'week')}</span>` : '<span class="pill">Goes round</span>'}${libOn() ? lbWho({ n: on, all: it.to_all }) : `<span class="pill ${it.to_all || on ? '' : 'gold'}">${it.to_all ? 'Everyone' : on ? ktPlural(on, 'client') + ' on it' : 'Nobody on it'}</span>`}</span></span>${ic('chev-r')}</button>`;
    })
    .join('')}</div>`;
}

/* ---------- the coach: the planner ---------- */
function mpEditor(it, opts = {}) {
  const b = clone(it.body || {});
  MP.ed = {
    id: it.id,
    title: it.title || '',
    aud: ktAudOf(it),
    b: { about: '', fit: true, days: [], ...b },
    was: JSON.stringify(b),
    fresh: !it.id, // a plan this editor made: Done says to start a client on it
  };
  // with an account it saves as the coach works (08vw-autosave.js); a draft of the coach's own opens if there is one
  // a plan read from the coach's own file (08vl-mealread.js) is not saved until kept, and no older draft is laid over it
  if (opts.read) MP.ed.read = opts.read;
  if (asOn() && (MP.ed.read || !asDraftInto('menu', MP.ed))) asStart('menu');
  MP.wk = 0;
  MP.day = 0;
  MP.q = opts.q || '';
  MP.forC = opts.c || '';
  const ed = MP.ed,
    tg = ed.b.tg || {},
    dated = planDated(ed.b),
    tgIn = (k, l, ph) =>
      `<label class="f">${l}<input class="inp" id="mpT${k}" inputmode="numeric" value="${tg[k] || ''}" placeholder="${ph}" data-on="mpTg"></label>`;
  const box = openSheet(
    `${sh(it.id ? 'Change the meal plan' : dated ? 'A meal plan' : 'A day of eating')}<div class="sheet-b mp-ed">
      <div class="mp-top"><label class="f">Name<input class="inp" id="mpT" maxlength="80" value="${esc(ed.title)}" autocomplete="off" placeholder="${dated ? 'Four weeks at 2,000' : 'A day at 2,000'}"></label>
        <label class="f">A line about it, optional<input class="inp" id="mpAbout" maxlength="600" value="${esc(ed.b.about || '')}" placeholder="Swap any dinner for another. Eat out once and enjoy it."></label></div>
      <div class="card mp-tg"><div class="mp-tgh"><b>What a day is built to</b><span class="tiny muted">For building the plan: a client's own targets stay as they are.</span>${libClients().length ? `<button class="link" data-act="mpTgFrom">Use a client's targets</button>` : ''}</div><div class="mp-tgi">${tgIn('k', 'kcal', '2,000')}${tgIn('p', 'Protein, g', 'Optional')}${tgIn('c', 'Carbs, g', 'Optional')}${tgIn('f', 'Fat, g', 'Optional')}</div></div>
      <div class="row mp-bar" id="mpBar"></div>
      <div id="mpRead"></div>
      <div id="mpTalk"></div>
      <div class="mp-main"><div id="mpGrid"></div><aside class="mp-side" id="mpSide"><div class="searchbar">${ic('search')}<input id="mpQ" type="text" placeholder="Search your recipes" autocomplete="off" data-on="mpQ" value="${esc(MP.q)}"></div><div id="mpRecipes"></div><p class="tiny muted">Drag a recipe onto a meal, or use Add in a meal.</p></aside></div>
      <button class="chk" id="mpFit" data-act="mpFit" aria-pressed="${ed.b.fit ? 'true' : 'false'}"><span class="tb"></span><span>Size each day to the client's own calories<small class="muted" style="display:block;font-weight:400">A day of three meals or more, to the nearest quarter of a serving, never under half or over double, marked Estimate. Off: everyone sees the servings as you set them.</small></span></button>
      ${dated ? `<button class="chk" id="mpRep" data-act="mpRep" aria-pressed="${ed.b.rep ? 'true' : 'false'}"><span class="tb"></span><span>Start again after the last week<small class="muted" style="display:block;font-weight:400">Off: the plan ends for a client after its last week.</small></span></button>` : ''}
      <div id="mpWho"></div>
      <p class="tiny muted">Whoever is on the plan gets the recipes on it too. It is a plan to follow if it suits them, and nothing is logged for them.</p></div>
    <div class="sheet-f row" style="gap:8px">${
      asFor('menu')
        ? `${asStatusHtml('menu')}${it.id ? `<button class="btn ghost" style="width:auto" data-act="mpDel">Delete</button>` : ''}<button class="btn ghost" style="width:auto" data-act="asUpdate" id="asUpd" ${AV.st === 'draft' ? '' : 'hidden'}>Update for clients</button><button class="btn" data-act="mpDone" id="mpGo" style="width:auto">Done</button>`
        : `${it.id ? `<button class="btn ghost" style="width:auto" data-act="mpDel">Delete</button>` : ''}<button class="btn" data-act="mpSave" id="mpGo">${it.id ? 'Save' : 'Save the plan'}</button>`
    }</div>`,
    true,
  );
  box.parentElement.classList.add('mp-dlg');
  /** @type {any} */ (box.parentElement)._onClose = asBeforeClose;
  mpDraw();
}
/* what is in the boxes, read back into the plan */
function mpSync() {
  const ed = MP.ed,
    v = id => (($(id) || {}).value || '').trim();
  if (!ed || !$('#mpT')) return;
  ed.title = v('#mpT').slice(0, 80);
  ed.b.about = v('#mpAbout').slice(0, 600);
  const k = clamp(r0(num(v('#mpTk').replace(/,/g, ''))), 0, 8000);
  if (k)
    ed.b.tg = {
      k,
      p: clamp(r0(num(v('#mpTp'))), 0, 500),
      c: clamp(r0(num(v('#mpTc'))), 0, 1200),
      f: clamp(r0(num(v('#mpTf'))), 0, 500),
    };
  else delete ed.b.tg;
}
I.mpTg = () => {
  mpSync();
  mpGridDraw();
};
/* the days on screen: one week of a plan with weeks, or every day of an older menu */
function mpDays() {
  const b = MP.ed.b,
    dated = planDated(b),
    from = dated ? MP.wk * 7 : 0;
  return { dated, from, days: dated ? b.days.slice(from, from + 7) : b.days };
}
function mpDraw() {
  const ed = MP.ed,
    b = ed.b,
    dated = planDated(b);
  if (!$('#mpBar')) return;
  if (dated && MP.wk >= b.wk) MP.wk = b.wk - 1;
  $('#mpBar').innerHTML =
    (dated
      ? `<div class="seg" role="tablist" id="mpWeeks">${Array.from({ length: b.wk }, (_, i) => `<button role="tab" data-act="mpWeek" data-i="${i}" aria-selected="${MP.wk === i}">Week ${i + 1}</button>`).join('')}</div>${b.wk < PLAN_WEEKS_MAX ? `<button class="btn sm ghost" data-act="mpWeekAdd" id="mpWeekAdd">${ic('plus')} Add a week</button><button class="btn sm ghost" data-act="mpWeekCopy" id="mpWeekCopy">${ic('copy')} Copy this week</button>` : ''}${b.wk > 1 ? `<button class="btn sm ghost" data-act="mpWeekDel">${ic('trash')} Remove this week</button>` : ''}`
      : '') +
    `${ed.drafted === MP.wk ? `<span class="pill" id="mpDrafted">${ic('spark')} Drafted by Ember AI, not saved</span>` : ''}<span class="grow"></span>${AI.sample && dated && !laCanTalk() ? `<button class="btn sm ghost" data-act="mpDraft" id="mpDraftB">${ic('spark')} Draft with Ember AI</button>` : ''}<button class="btn sm ghost" data-act="mpShop" data-ed="1">${ic('book')} Shopping list</button><button class="btn sm ghost" data-act="mpPreview" id="mpPrevB">${ic('user')} What your client sees</button>`;
  mpGridDraw();
  mpSideDraw();
  mpWhoDraw();
  mrDraw(); // a plan read from the coach's own file says so, beside the original (08vl-mealread.js)
  mpTalkDraw(); // with an account, Ember AI lays the week out and changes it by talking (08vu-libask.js)
}
function mpTotHtml(d, tg) {
  const t = dayTotals(d),
    a = dayAgainst(d, tg),
    word = { under: 'Well under', low: 'Under', near: 'On target', over: 'Over' }[a.state];
  if (!t.n) return `<div class="mp-tot"><span class="muted small">Nothing yet</span></div>`;
  return `<div class="mp-tot"><b class="tn">${fmt(t.k)} kcal</b><span class="small muted tn">${r0(t.p)} g protein${t.cf === t.n ? ` · ${r0(t.c)} g carbs · ${r0(t.f)} g fat` : ''}</span>${a.state !== 'none' ? `<span class="mp-bar2"><i class="${a.state}" style="width:${clamp(Math.round(a.k * 100), 4, 100)}%"></i></span><span class="pill ${a.state === 'near' ? 'good' : a.state === 'low' ? '' : 'gold'}">${word}${a.state === 'near' ? '' : ' · ' + Math.round(a.k * 100) + '%'}</span>` : ''}${a.state === 'under' ? `<span class="tiny muted">Under three quarters of what the day is built to. Check it is what you mean.</span>` : ''}</div>`;
}
function mpGridDraw() {
  const box = $('#mpGrid');
  if (!box) return;
  const ed = MP.ed,
    b = ed.b,
    { dated, from, days } = mpDays();
  if (MP.day >= days.length) MP.day = Math.max(0, days.length - 1);
  const strip = `<div class="mp-strip" id="mpStrip">${days.map((d, i) => `<button data-act="mpDay" data-i="${i}" aria-pressed="${MP.day === i}"><b>${esc(dated ? WD[i] : d.n.slice(0, 3))}</b><small class="tn">${dayTotals(d).k ? fmt(dayTotals(d).k) : '·'}</small></button>`).join('')}</div>`;
  box.innerHTML = `${days.length > 1 ? strip : ''}<div class="mp-grid" style="--n:${days.length}">${days
    .map((d, i) => {
      const di = from + i;
      return `<div class="mp-col ${MP.day === i ? 'on' : ''}"><div class="mp-h">${dated ? `<b>${esc(d.n)}</b>` : `<input class="inp" value="${esc(d.n)}" maxlength="30" data-on="mpDayN" data-i="${di}" aria-label="Name of day ${di + 1}">`}<button class="icon-btn" data-act="mpDayMenu" data-i="${di}" aria-label="More for ${esc(d.n)}">${ic('more')}</button></div>${mpTotHtml(d, b.tg)}${Object.keys(
        MEALS,
      )
        .map(
          m =>
            `<div class="mp-cell" data-d="${di}" data-m="${m}"><span class="tiny muted">${MEALS[m]}</span>${d.meals
              .map((x, xi) => [x, xi])
              .filter(([x]) => x.m === m)
              .map(
                ([x, xi]) =>
                  `<button class="mp-slot ${mpMarked(x) ? 'pt-chg' : ''}" draggable="true" data-act="mpSlot" data-d="${di}" data-i="${xi}"><span class="n">${esc(x.n)}${mpMarked(x) ? ' <span class="pt-chgw">Changed</span>' : ''}</span><small class="tn">${mrSlotWord(x)}${(x.alt || []).length ? ` · ${ktPlural(x.alt.length, 'swap')}` : ''}</small></button>`,
              )
              .join(
                '',
              )}<button class="mp-add" data-act="mpAdd" data-d="${di}" data-m="${m}" aria-label="Add to ${esc(d.n)} ${MEALS[m].toLowerCase()}">${ic('plus')} Add</button></div>`,
        )
        .join('')}</div>`;
    })
    .join(
      '',
    )}</div>${!dated && days.length < 7 ? `<button class="addline" data-act="mpDayAdd">${ic('plus')} Add a day</button>` : ''}`;
}
function mpSideDraw() {
  const box = $('#mpRecipes');
  if (!box) return;
  const q = MP.q.trim().toLowerCase(),
    rs = LIB.items
      .filter(
        x =>
          x.kind === 'recipe' &&
          (!q || (x.title + ' ' + ((x.body || {}).tags || []).join(' ')).toLowerCase().includes(q)),
      )
      .slice(0, 60);
  box.innerHTML = rs.length
    ? rs
        .map(r => {
          const per = ktPer(r.body || {});
          return `<div class="mp-rec ${per ? '' : 'off'}" ${per ? 'draggable="true"' : ''} data-rid="${r.id}"><span class="n">${esc(r.title)}</span><small class="tn muted">${per ? `${fmt(per.k)} kcal · ${r0(per.p)} g protein` : 'No figures yet'}</small></div>`;
        })
        .join('')
    : `<p class="small muted">${q ? 'No recipe of yours matches that.' : 'You have no recipes yet. Type meals in with Add, or write recipes first.'}</p>`;
}
I.mpQ = el => {
  MP.q = el.value;
  mpSideDraw();
};
I.mpDayN = el => {
  MP.ed.b.days[+el.dataset.i].n = el.value.slice(0, 30);
};
A.mpDay = ({ i }) => {
  MP.day = +i;
  mpGridDraw();
};
A.mpWeek = ({ i }) => {
  MP.wk = +i;
  mpDraw();
};
A.mpWeekAdd = () => {
  const b = MP.ed.b;
  if (b.wk >= PLAN_WEEKS_MAX) return;
  b.days = b.days.concat(planBlank(1));
  b.wk++;
  MP.wk = b.wk - 1;
  mpDraw();
};
A.mpWeekCopy = () => {
  const b = MP.ed.b;
  if (b.wk >= PLAN_WEEKS_MAX) return;
  b.days = b.days.concat(clone(b.days.slice(MP.wk * 7, MP.wk * 7 + 7)));
  b.wk++;
  MP.wk = b.wk - 1;
  mpDraw();
  toast(`Week ${b.wk} is a copy of week ${MP.wk}. Change what differs.`, 'good');
};
A.mpWeekDel = () => {
  const b = MP.ed.b;
  if (b.wk <= 1) return;
  b.days.splice(MP.wk * 7, 7);
  b.wk--;
  MP.wk = Math.min(MP.wk, b.wk - 1);
  mpDraw();
};
A.mpDayAdd = () => {
  const days = MP.ed.b.days;
  if (days.length >= 7) return;
  days.push({ n: 'Day ' + (days.length + 1), meals: [] });
  MP.day = days.length - 1;
  mpGridDraw();
};
A.mpFit = (_, el) => {
  MP.ed.b.fit = !MP.ed.b.fit;
  el.setAttribute('aria-pressed', String(MP.ed.b.fit));
};
A.mpRep = (_, el) => {
  MP.ed.b.rep = !MP.ed.b.rep;
  el.setAttribute('aria-pressed', String(MP.ed.b.rep));
};
/* a day: copy its meals to other days, or empty it; an older menu's day can be removed */
A.mpDayMenu = ({ i }) => {
  const b = MP.ed.b,
    { dated, from, days } = mpDays(),
    d = b.days[+i];
  MP.slot = { d: +i };
  openSheet(
    `${sh(mpDayWord(b, +i))}<div class="sheet-b">${
      d.meals.length
        ? `<div class="f">Copy its meals to<div class="stack" style="gap:6px;margin-top:6px" id="mpCopyTo">${days
            .map((x, j) => [x, from + j])
            .filter(([, j]) => j !== +i)
            .map(
              ([x, j]) =>
                `<button class="chk" data-act="cgPageOpen" data-to="${j}" aria-pressed="false"><span class="tb"></span><span>${esc(x.n)}${x.meals.length ? `<small class="muted" style="display:block;font-weight:400">Replaces the ${ktPlural(x.meals.length, 'meal')} there</small>` : ''}</span></button>`,
            )
            .join('')}</div></div><button class="btn" data-act="mpDayCopyGo">Copy</button>`
        : '<p class="small muted">Nothing on this day yet.</p>'
    }
    ${d.meals.length ? `<button class="btn ghost" data-act="mpDayClear">Empty this day</button>` : ''}${!dated && b.days.length > 1 ? `<button class="btn ghost" data-act="mpDayDel">Remove this day</button>` : ''}</div>`,
  );
};
A.mpDayCopyGo = () => {
  const b = MP.ed.b,
    to = $$('#mpCopyTo [data-to][aria-pressed="true"]').map(x => +x.dataset.to);
  if (!to.length) return toast('Pick the days to copy to.');
  for (const j of to) b.days[j].meals = clone(b.days[MP.slot.d].meals);
  closeSheet();
  mpGridDraw();
};
A.mpDayClear = () => {
  MP.ed.b.days[MP.slot.d].meals = [];
  closeSheet();
  mpGridDraw();
};
A.mpDayDel = () => {
  MP.ed.b.days.splice(MP.slot.d, 1);
  closeSheet();
  mpGridDraw();
};

/* a meal for a day, or a swap for a meal: one of the coach's recipes, or a line typed in with its figures */
function mpPick(title) {
  MP.slot.q = '';
  openSheet(
    `${sh(title)}<div class="sheet-b"><div class="searchbar">${ic('search')}<input id="mpPkQ" type="text" placeholder="Search your recipes" autocomplete="off" data-on="mpPkQ"></div><div id="mpPkList"></div>
    <div class="card stack"><b>Or type it</b><input class="inp" id="mpPkN" maxlength="80" placeholder="Porridge with berries" autocomplete="off" aria-label="What it is"><div class="kt-hand"><label class="f">kcal<input class="inp" id="mpPkK" inputmode="numeric"></label><label class="f">Protein, g<input class="inp" id="mpPkP" inputmode="numeric"></label><label class="f">Carbs, g<input class="inp" id="mpPkC" inputmode="numeric" placeholder="Optional"></label><label class="f">Fat, g<input class="inp" id="mpPkF" inputmode="numeric" placeholder="Optional"></label></div><button class="btn sm ghost" data-act="mpPickType">Add it</button><p class="tiny muted">Shown to the client as your own figures, and logged by them as entered by hand.</p></div></div>`,
    true,
  );
  mpPickDraw();
}
function mpPickDraw() {
  const q = (MP.slot.q || '').trim().toLowerCase(),
    rs = LIB.items.filter(x => x.kind === 'recipe' && (!q || x.title.toLowerCase().includes(q))).slice(0, 30);
  $('#mpPkList').innerHTML = rs.length
    ? `<div class="list">${rs
        .map(r => {
          const per = ktPer(r.body || {});
          return `<button class="res" data-act="mpPickRecipe" data-id="${r.id}" ${per ? '' : 'disabled'}><span class="n">${esc(r.title)}</span><span class="k tn">${per ? fmt(per.k) : ''}<small>${per ? ' kcal' : ''}</small></span><span class="s">${per ? r0(per.p) + ' g protein a serving' : 'No figures yet: open the recipe and add them first'}</span></button>`;
        })
        .join('')}</div>`
    : `<p class="small muted">${q ? 'No recipe of yours matches that.' : 'You have no recipes yet. Type the meal below, or write recipes first.'}</p>`;
}
I.mpPkQ = el => {
  MP.slot.q = el.value;
  mpPickDraw();
};
/* a recipe as a meal on a plan: its name and what a serving comes to */
function mpOfRecipe(r) {
  const per = r && ktPer(r.body || {});
  return per ? { rid: r.id, n: r.title, k: per.k, p: r0(per.p), c: r0(per.c), f: r0(per.f) } : null;
}
function mpPut(x) {
  const s = MP.slot,
    day = MP.ed.b.days[s.d];
  if (s.alt != null) {
    const slot = day.meals[s.alt];
    if ((slot.alt || []).length >= PLAN_ALTS_MAX) return toast('Two swaps is as many as a meal holds.');
    slot.alt = (slot.alt || []).concat(x);
    closeSheet();
    mpGridDraw();
    return A.mpSlot({ d: s.d, i: s.alt }, null, true);
  }
  if (day.meals.length >= PLAN_MEALS_MAX) return toast('That is as many meals as one day holds.');
  day.meals.push({ m: s.m, ...x });
  if (sheets.length > 1) closeSheet();
  mpGridDraw();
}
A.mpAdd = ({ d, m }) => {
  MP.slot = { d: +d, m };
  mpPick(MEALS[m] + ', ' + mpDayWord(MP.ed.b, +d));
};
A.mpPickRecipe = ({ id }) => {
  const x = mpOfRecipe(LIB.items.find(r => r.id === id));
  if (x) mpPut(x);
};
A.mpPickType = () => {
  const v = id => ($(id).value || '').trim(),
    n = v('#mpPkN').slice(0, 80),
    k = clamp(r0(num(v('#mpPkK'))), 0, 5000);
  if (!n) return toast('Say what the meal is.');
  if (!k) return toast('Add its calories.');
  mpPut({
    n,
    k,
    p: clamp(r0(num(v('#mpPkP'))), 0, 400),
    ...(v('#mpPkC') !== '' && v('#mpPkF') !== ''
      ? { c: clamp(r0(num(v('#mpPkC'))), 0, 900), f: clamp(r0(num(v('#mpPkF'))), 0, 400) }
      : {}),
  });
};
/* one meal on the plan: what it is, the swaps the client may choose instead, and taking it off */
A.mpSlot = ({ d, i }, _el, again) => {
  const b = MP.ed.b,
    x = b.days[+d].meals[+i];
  if (!x) return;
  if (again && sheets.length > 1) closeSheet();
  MP.slot = { d: +d, i: +i };
  openSheet(
    `${sh(x.n)}<div class="sheet-b" id="mpSl"><p class="small muted">${MEALS[x.m]}, ${esc(mpDayWord(b, +d))} · ${x.k > 0 ? mpFig(x) : 'No figure yet'}${x.rid || !(x.k > 0) ? '' : x.e ? ' · ' + srcBadge('AI') : ' · your own figures'}</p>
      ${mrSlotHtml(x)}
      <div class="card stack" style="gap:6px"><b>Swaps the client may choose instead</b>${
        (x.alt || []).length
          ? x.alt
              .map(
                (a, ai) =>
                  `<div class="between small" style="padding:6px 0;border-top:1px solid var(--line)"><span style="min-width:0"><span class="ell" style="display:block">${esc(a.n)}</span><small class="muted tn">${mpFig(a)}</small></span><button class="icon-btn" data-act="mpAltDel" data-a="${ai}" aria-label="Remove ${esc(a.n)}">${ic('x')}</button></div>`,
              )
              .join('')
          : `<p class="small muted">None. Add one or two and the client can trade this meal for one you chose; it still counts as on plan.</p>`
      }${(x.alt || []).length < PLAN_ALTS_MAX ? `<button class="btn sm ghost" data-act="mpAltAdd" style="align-self:flex-start">${ic('swap')} Add a swap</button>` : ''}</div>
      <div class="f">Move it to<div class="chips">${Object.entries(MEALS)
        .filter(([m]) => m !== x.m)
        .map(([m, l]) => `<button class="chip-b" data-act="mpSlotMeal" data-m="${m}">${l}</button>`)
        .join('')}</div></div>
      <button class="btn ghost" data-act="mpSlotDel">${ic('trash')} Take it off the day</button></div>`,
  );
};
A.mpAltAdd = () => {
  const s = MP.slot,
    x = MP.ed.b.days[s.d].meals[s.i];
  MP.slot = { d: s.d, m: x.m, alt: s.i };
  mpPick('A swap for ' + x.n);
};
A.mpAltDel = ({ a }) => {
  const s = MP.slot,
    x = MP.ed.b.days[s.d].meals[s.i];
  x.alt.splice(+a, 1);
  if (!x.alt.length) delete x.alt;
  mpGridDraw();
  A.mpSlot({ d: s.d, i: s.i }, null, true);
};
A.mpSlotMeal = ({ m }) => {
  MP.ed.b.days[MP.slot.d].meals[MP.slot.i].m = m;
  closeSheet();
  mpGridDraw();
};
A.mpSlotDel = () => {
  MP.ed.b.days[MP.slot.d].meals.splice(MP.slot.i, 1);
  closeSheet();
  mpGridDraw();
};
/* dragging in the planner: a recipe from the side onto a meal adds it; a meal onto another cell moves it,
   or with Ctrl or Option held, copies it */
document.addEventListener('dragstart', e => {
  const t = /** @type {HTMLElement} */ (e.target),
    rec = t.closest && t.closest('.mp-rec[draggable]'),
    slot = t.closest && t.closest('.mp-slot');
  if (!MP.ed || (!rec && !slot)) return;
  MP.drag = rec ? { rid: rec.dataset.rid } : { d: +slot.dataset.d, i: +slot.dataset.i };
  e.dataTransfer.effectAllowed = 'copyMove';
  e.dataTransfer.setData('text/plain', rec ? rec.dataset.rid : 'meal');
});
const mpCellOf = e => {
  const t = /** @type {HTMLElement} */ (e.target);
  return MP.drag && t.closest ? /** @type {HTMLElement} */ (t.closest('.mp-cell')) : null;
};
document.addEventListener('dragover', e => {
  const cell = mpCellOf(e);
  if (!cell) return;
  e.preventDefault();
  $$('.mp-cell.over').forEach(x => x !== cell && x.classList.remove('over'));
  cell.classList.add('over');
});
document.addEventListener('dragend', () => {
  MP.drag = null;
  $$('.mp-cell.over').forEach(x => x.classList.remove('over'));
});
document.addEventListener('drop', e => {
  const cell = mpCellOf(e),
    g = MP.drag;
  if (!cell || !g || !MP.ed) return;
  e.preventDefault();
  MP.drag = null;
  const days = MP.ed.b.days,
    to = days[+cell.dataset.d],
    m = cell.dataset.m;
  if (g.rid) {
    const x = mpOfRecipe(LIB.items.find(r => r.id === g.rid));
    if (x && to.meals.length < PLAN_MEALS_MAX) to.meals.push({ m, ...x });
  } else {
    const from = days[g.d],
      x = from.meals[g.i];
    if (!x) return;
    if (e.ctrlKey || e.altKey) {
      if (to.meals.length < PLAN_MEALS_MAX) to.meals.push({ ...clone(x), m });
    } else {
      from.meals.splice(g.i, 1);
      to.meals.push({ ...x, m });
    }
  }
  mpGridDraw();
});

/* ---------- Ember AI drafts the week on screen from the coach's own recipes ---------- */
/* Only the coach's words, the day's target and the recipes' names and figures are sent, never a client's data.
   What comes back is which recipe goes where; every figure is the recipe's own. Nothing is saved until the
   coach saves, and the week says it was drafted until then. */
A.mpDraft = () => {
  mpSync();
  const rs = LIB.items.filter(x => x.kind === 'recipe' && ktPer(x.body || {}));
  if (rs.length < 3) return toast('Write at least three recipes with figures first: the draft is made from your own.');
  if (!(MP.ed.b.tg || {}).k) return toast('Say what a day is built to first: the calories at least.');
  const has = mpDays().days.some(d => d.meals.length);
  openSheet(
    `${sh('Draft week ' + (MP.wk + 1) + ' with Ember AI')}<div class="sheet-b"><label class="f">Anything to keep in mind, optional<textarea class="inp" id="mpDrAsk" rows="3" maxlength="400" placeholder="Fish twice. The same lunch Monday to Thursday. No cooking at breakfast."></textarea></label>
    <p class="small muted">Ember AI picks from your ${rs.length} recipes with figures to come near ${fmt(MP.ed.b.tg.k)} kcal a day. Every figure stays the recipe's own.${has ? ' It replaces what is in this week now.' : ''}</p>
    <p class="tiny muted">Sent to Ember AI: what you type here, the day's target, and your recipes' names, calories, protein and tags. Nothing about any client. Nothing is saved until you save the plan.</p></div>
    <div class="sheet-f"><button class="btn ember" data-act="mpDraftGo" id="mpDrGo">${ic('spark')} Draft the week</button></div>`,
  );
};
A.mpDraftGo = async () => {
  const ed = MP.ed,
    go = $('#mpDrGo'),
    rs = LIB.items.filter(x => x.kind === 'recipe' && ktPer(x.body || {})).slice(0, 120),
    tg = ed.b.tg,
    ask = ($('#mpDrAsk').value || '').trim().slice(0, 400);
  go.disabled = true;
  go.textContent = 'Drafting…';
  try {
    const r = await AI.sample.json(
      [
        'plan_draft',
        {
          ask: ask || 'A balanced week.',
          target: `${tg.k} kcal${tg.p ? ', ' + tg.p + ' g protein' : ''}`,
          recipes: JSON.stringify(
            rs.map((x, i) => {
              const per = ktPer(x.body);
              return [i + 1, x.title, per.k, r0(per.p), (x.body.tags || []).join(', ')];
            }),
          ),
        },
      ],
      { cache: false },
    );
    const days = Array.isArray(r && r.days) ? r.days.slice(0, 7) : [];
    // only numbers from the list count, and each becomes the recipe itself with its own figures
    const week = planBlank(1).map((d, i) => ({
      ...d,
      meals: Object.keys(MEALS).flatMap(m =>
        (Array.isArray((days[i] || {})[m]) ? days[i][m] : [])
          .map(n => mpOfRecipe(rs[n - 1]))
          .filter(Boolean)
          .slice(0, 3)
          .map(x => ({ m, ...x })),
      ),
    }));
    if (!week.some(d => d.meals.length)) throw { code: 'empty' };
    ed.b.days.splice(MP.wk * 7, 7, ...week);
    ed.drafted = MP.wk;
    closeSheet();
    mpDraw();
    toast('Drafted by Ember AI from your recipes. Check each day, then save.', 'good');
  } catch (e) {
    go.disabled = false;
    go.innerHTML = `${ic('spark')} Draft the week`;
    toast(
      e && e.code === 'empty' ? 'Ember AI could not make a week from your recipes. Lay it out by hand.' : aiError(e),
    );
  }
};

/* the targets of one client, as what the plan is built to */
A.mpTgFrom = () => {
  const cs = libClients()
    .map(c => [c, cvData(c).t])
    .filter(([, t]) => t && t.k);
  if (!cs.length) return toast('None of your clients shares their targets yet.');
  openSheet(
    `${sh("Use a client's targets")}<div class="sheet-b"><div class="list">${cs.map(([c, t]) => `<button class="res" data-act="mpTgUse" data-c="${esc(c.id)}"><span class="n">${esc(c.name)}</span><span class="k tn">${fmt(t.k)}<small> kcal</small></span><span class="s">${r0(t.p)} g protein · ${r0(t.c)} g carbs · ${r0(t.f)} g fat</span></button>`).join('')}</div></div>`,
  );
};
A.mpTgUse = ({ c }) => {
  const t = cvData(getClient(c)).t;
  if (!t) return;
  for (const k of ['k', 'p', 'c', 'f']) $('#mpT' + k).value = r0(t[k]) || '';
  closeSheet();
  mpSync();
  mpGridDraw();
};

/* ---------- the coach: who is on a plan, and from when ---------- */
const mpSendOf = (it, c) => LIB.sends.find(s => s.item_id === it.id && s.link_id === c.link);
/* a client's first day on a plan: the date the coach chose, else the day it reached them */
const mpStartOf = (it, c) => {
  const s = mpSendOf(it, c);
  return s ? s.start_on || (s.sent_at ? dkey(new Date(s.sent_at)) : null) : null;
};
/* where a client is on a plan, in words. to: the day a plan lined up after it cuts it short (planQueue) */
function mpWhere(b, start, to) {
  if (!planDated(b)) return 'A day that goes round';
  const at = planDayAt(b, start, today()),
    own = planEnd(b, start),
    end = to == null ? own : to,
    cut = !!end && end !== own;
  if (at.state === 'before') return 'Starts ' + inDate(start) + (cut ? ', until ' + shortDate(end) : '');
  if (at.state === 'ended' || (end && today() > end)) return 'Finished ' + inDate(end);
  return `Week ${at.week + 1} of ${at.of}${start ? ' · from ' + shortDate(start) : ''}${end ? ' until ' + shortDate(end) + (cut ? ', then the next plan' : '') : b.rep && start ? ', then round again' : ''}`;
}
/* the day a client's plan ends in their queue, when another lined up after it cuts it short */
const mpToOf = (it, c) => ((mpQueueOf(c) || []).find(m => m.id === it.id) || {}).to;
/* how a client followed a plan over the last seven days, from the diary they share; null when food is not shared */
function mpFollowed(c, b, start) {
  const D = cvData(c);
  if (!D.diary || !D.shares('food')) return null;
  return planFollowed(
    b,
    start,
    D.days,
    Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6)),
  );
}
function mpWhoDraw() {
  const box = $('#mpWho'),
    ed = MP.ed;
  if (!box || !ed) return;
  const it = ed.id ? LIB.items.find(x => x.id === ed.id) : null,
    reach = it ? libReach(it) : [];
  box.innerHTML = `<div class="card stack" style="gap:6px"><div class="between"><b>Who gets it</b><button class="link" data-act="mpAud">Change</button></div><p class="small" id="mpAud">${esc(audWords(ed.aud))}</p><p class="tiny muted">Sent this way, a client starts on the day it reaches them. To choose the day, start it for them below or from their own page.</p></div>
    ${
      it
        ? `<div class="card stack" style="gap:2px" id="mpOn"><div class="between"><b>Who is on it</b>${planDated(it.body) ? `<button class="link" data-act="mpStartFor" data-id="${it.id}">Start it for a client</button>` : ''}</div>${
            reach.length
              ? reach
                  .map(c => {
                    const start = mpStartOf(it, c),
                      f = planDated(it.body) ? mpFollowed(c, it.body, start) : null;
                    return `<div class="pk-who"><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(c.name)}</b><small class="muted">${esc(mpWhere(it.body, start, mpToOf(it, c)))}${f && f.of ? ` · ${f.done} of ${f.of} planned meals logged in the last week` : ''}</small></span>${mpSendOf(it, c) && mpSendOf(it, c).direct ? `<button class="link" data-act="mpClientMenu" data-id="${it.id}" data-c="${esc(c.id)}">Change</button>` : ''}</div>`;
                  })
                  .join('')
              : `<p class="small muted">Nobody yet.</p>`
          }</div>`
        : `<p class="tiny muted">Save the plan, then start a client on it from a date.</p>`
    }`;
}
A.mpAud = () =>
  audPick(MP.ed.aud, aud => {
    MP.ed.aud = aud;
    $('#mpAud').textContent = audWords(aud);
  });
/* every recipe a plan names, swaps too */
const mpRids = b =>
  (b.days || []).flatMap(d => (d.meals || []).flatMap(x => [x.rid, ...(x.alt || []).map(a => a.rid)])).filter(Boolean);
A.mpSave = async () => {
  mpSync();
  const ed = MP.ed,
    body = planClean(ed.b);
  if (!ed.title) return toast('Give the plan a name.');
  if (!body.days.some(d => d.meals.length)) return toast('Add at least one meal to a day.');
  // a meal read from a file with no figure: typed, or taken off, before anyone can be given the plan
  const bare = mrOpenMeals();
  if (bare)
    return toast(
      bare +
        ' meal' +
        (bare === 1 ? ' has' : 's have') +
        ' no calories yet. Tap ' +
        (bare === 1 ? 'it' : 'each') +
        ' to type them, or take it off.',
    );
  if (JSON.stringify(body).length > 110000) return toast('That is too large to save. Take a week off, or shorten it.');
  const go = $('#mpGo');
  go.disabled = true;
  try {
    const isNew = ed.fresh != null ? ed.fresh : !ed.id,
      id = await libPut(ed.id, { kind: 'menu', title: ed.title, body, folder: '', pinned: false }, ed.aud);
    asDraftDrop(asKey('menu', id)); // clients have it now: no draft of it is left
    mrKept(ed);
    await ktSpread(mpRids(body), ed.aud);
    KT.tab = 'menu';
    const forC = MP.forC;
    MP.forC = '';
    await libRefresh();
    closeSheet();
    render();
    if (isNew && planDated(body) && !ed.aud.all && !audLinks(ed.aud).length) {
      if (forC) return A.mpStartFor({ id, c: forC });
      MP.last = id;
      toast('Saved. Now start a client on it.', 'good', { label: 'Start it', act: 'mpStartLast' });
    } else toast(ktSentWords(ed.aud, 'the plan'), 'good');
  } catch (e) {
    go.disabled = false;
    toast(/too|check|row-level/i.test((e && e.message) || '') ? 'That is too large to save.' : cgWhy(e));
  }
};
/* Done, with an account. A plan nobody has yet goes to whoever was chosen under Who gets it, as Save did; one
   that clients have keeps the coach's changes as a draft until they press Update for clients */
A.mpDone = async () => {
  mpSync();
  const ed = MP.ed,
    r = await asDone();
  if (r.live || (!ed.id && AS_B.menu.empty(ed))) {
    closeSheet();
    render();
    if (r.live && r.draft)
      toast('Your changes are kept as a draft. Clients still have the last version until you update them.');
    return;
  }
  return A.mpSave();
};
A.mpDel = async () => {
  const ed = MP.ed;
  if (!ed || !ed.id) return;
  const go = $('#mpGo');
  if (!go.dataset.sure) {
    go.dataset.sure = '1';
    return toast('This takes the plan away from everyone on it. Their recipes stay.', '', {
      label: 'Delete it',
      act: 'mpDel',
    });
  }
  try {
    await (await cgApi()).itemsDel([ed.id]);
    if (CO.libAud) delete CO.libAud[ed.id];
    saveCO();
    await libRefresh();
    closeSheet();
    render();
    if ($('#ccBody')) renderClient();
    toast('Deleted.');
  } catch (e) {
    toast(cgWhy(e));
  }
};
/* start a plan for clients from a day. Someone on another plan with weeks moves to this one */
A.mpStartFor = ({ id, c } = {}) => {
  const plans = LIB.items.filter(x => x.kind === 'menu' && planDated(x.body)),
    it = plans.find(x => x.id === id),
    pre = c ? getClient(c) : null;
  if (!it) {
    // from a client's page: choose the plan first, or build one for them
    return openSheet(
      `${sh(pre ? 'A meal plan for ' + pre.name.split(' ')[0] : 'Start a meal plan')}<div class="sheet-b" id="mpChoose">${plans.map(p => `<button class="act" data-act="mpStartFor" data-id="${p.id}" data-c="${esc(c || '')}">${ic('cal')}<span>${esc(p.title)}<small>${esc(ktSub(p))}</small></span></button>`).join('') || '<p class="small muted">You have no meal plans yet.</p>'}
      <button class="act" data-act="mpNewFor" data-c="${esc(c || '')}">${ic('plus')}<span>Build a new plan${pre ? ' for ' + esc(pre.name.split(' ')[0]) : ''}<small>${pre && cvData(pre).t ? 'Starting from their own targets' : 'One to four weeks, day by day'}</small></span></button></div>`,
    );
  }
  if ($('#mpChoose')) closeSheet();
  const cs = libClients(),
    monday = addDays(weekStart(today()), 7);
  MP.start = { id, links: pre && pre.link ? [pre.link] : [], how: 'after' };
  openSheet(
    `${sh('Start ' + it.title)}<div class="sheet-b" id="mpSt"><div class="f">When<div class="seg" role="tablist" id="mpWhen" style="margin-top:6px"><button role="tab" data-act="mpStartHow" data-h="after" aria-selected="true">After what they are on</button><button role="tab" data-act="mpStartHow" data-h="date" aria-selected="false">From a date</button></div></div>
    <label class="f hide" id="mpDF">From<input class="inp" type="date" id="mpD" value="${monday}" min="${addDays(today(), -28)}" max="${addDays(today(), 365)}"></label>
    <p class="tiny muted" id="mpWhenNote">${MP_AFTER_NOTE}</p>
    <div class="f">For<div class="stack" style="gap:6px;margin-top:6px" id="mpStWho">${
      cs
        .map(x => {
          const on = mpSendOf(it, x) && mpSendOf(it, x).direct;
          return `<button class="chk" data-act="mpStartPick" data-l="${x.link}" aria-pressed="${MP.start.links.includes(x.link)}"><span class="tb"></span><span>${esc(x.name)}<small class="muted" style="display:block;font-weight:400">${on ? 'On it already: this moves their start' : esc(mpLineUpWords(x, id))}</small></span></button>`;
        })
        .join('') || '<p class="small muted">No clients with their own account yet.</p>'
    }</div></div>
    <p class="tiny muted">The plan takes over from its first day. What a client is on until then stays, and a plan of yours lined up for them from that day or later is replaced. It shows on their Today from the day it starts, and under Coming up before that.</p></div>
    <div class="sheet-f"><button class="btn ember" data-act="mpStartGo" id="mpSGo">Start it</button></div>`,
  );
};
const MP_AFTER_NOTE =
  'Each client starts the day after the plan they are on ends, or next Monday if they are on none. Weeks run Monday to Sunday.';
/* what a client is on now and when a plan lined up after it would start, for the start sheet */
function mpLineUpWords(c, id) {
  const q = (mpQueueOf(c) || []).filter(m => m.id !== id),
    last = q.filter(m => m.state !== 'past').pop(),
    from = shortDate(planNextStart(q, today()));
  if (!last) return 'On no plan · after: from ' + from;
  return `${last.title}${last.to ? ' until ' + shortDate(last.to) : ', which goes round'} · after: from ${from}`;
}
A.mpStartHow = ({ h }) => {
  MP.start.how = h;
  for (const b of document.querySelectorAll('#mpWhen [role=tab]'))
    b.setAttribute('aria-selected', String(/** @type {HTMLElement} */ (b).dataset.h === h));
  $('#mpDF').classList.toggle('hide', h !== 'date');
  $('#mpWhenNote').textContent =
    h === 'date' ? 'Weeks run Monday to Sunday. Start midweek and week 1 is the rest of that week.' : MP_AFTER_NOTE;
};
A.mpStartLast = () => A.mpStartFor({ id: MP.last });
A.mpStartPick = ({ l }, el) => {
  const ls = MP.start.links,
    i = ls.indexOf(l);
  if (i >= 0) ls.splice(i, 1);
  else ls.push(l);
  el.setAttribute('aria-pressed', String(i < 0));
};
A.mpStartGo = async () => {
  const { id, links, how } = MP.start,
    it = LIB.items.find(x => x.id === id),
    typed = $('#mpD') ? $('#mpD').value : '';
  if (how !== 'after' && !isDay(typed)) return toast('Pick the day it starts.');
  if (!links.length) return toast('Pick at least one client.');
  // each client's first day: the date chosen, or straight after what they are on (menus for the weeks ahead)
  const dateOf = l => {
    if (how !== 'after') return typed;
    const c = libClients().find(x => x.link === l);
    return planNextStart(
      ((c && mpQueueOf(c)) || []).filter(m => m.id !== id),
      today(),
    );
  };
  const go = $('#mpSGo');
  go.disabled = true;
  try {
    const api = await cgApi(),
      /** @type {Record<string, string>} */
      dates = {};
    for (const l of links) dates[l] = dateOf(l);
    await api.itemSend(id, links);
    for (const l of links) await api.pkgDates(id, l, { start_on: dates[l], paused_on: null });
    // a plan with weeks lined up for these clients from the same day or later is replaced by this one; what they
    // are on before it stays, and this one takes over from its first day (planQueue in mealplan.js)
    for (const other of LIB.items.filter(x => x.kind === 'menu' && x.id !== id && planDated(x.body))) {
      const off = LIB.sends
        .filter(
          s =>
            s.item_id === other.id &&
            s.direct &&
            links.includes(s.link_id) &&
            String(s.start_on || (s.sent_at ? dkey(new Date(s.sent_at)) : '')) >= dates[s.link_id],
        )
        .map(s => s.link_id);
      if (off.length) {
        await api.itemUnsend(other.id, off);
        const a = (CO.libAud || {})[other.id];
        if (a) a.ids = (a.ids || []).filter(l => !off.includes(l));
      }
    }
    await ktSpread(mpRids(it.body), { all: false, tags: [], ids: links });
    const a = (CO.libAud = { ...(CO.libAud || {}) });
    a[id] = { tags: (a[id] || {}).tags || [], ids: [...new Set(((a[id] || {}).ids || []).concat(links))] };
    saveCO();
    await libRefresh();
    closeSheet();
    if (MP.ed && MP.ed.id === id) {
      MP.ed.aud = ktAudOf(LIB.items.find(x => x.id === id));
      mpWhoDraw();
    }
    render();
    if ($('#ccBody')) renderClient();
    if ($('#nfPlan')) nfPlanDraw(); // the Targets and meal plan sheet underneath (08vn-nutriflow.js)
    const ds = [...new Set(Object.values(dates))];
    toast(
      `Started for ${ktPlural(links.length, 'client')} ${ds.length === 1 ? 'from ' + inDate(ds[0]) : 'after the plans they are on'}.`,
      'good',
    );
  } catch (e) {
    go.disabled = false;
    toast(cgWhy(e));
  }
};
A.mpNewFor = ({ c }) => {
  const pre = c ? getClient(c) : null,
    t = pre ? cvData(pre).t : null;
  closeSheet();
  mpEditor(
    {
      id: '',
      kind: 'menu',
      title: '',
      body: {
        about: '',
        fit: !t,
        wk: 1,
        rep: false,
        days: planBlank(1),
        ...(t && t.k ? { tg: { k: r0(t.k), p: r0(t.p), c: r0(t.c), f: r0(t.f) } } : {}),
      },
      to_all: false,
    },
    { c: c || '' },
  );
};
/* one client on a plan: move their start, or take them off it */
A.mpClientMenu = ({ id, c }) => {
  const it = LIB.items.find(x => x.id === id),
    cl = getClient(c);
  if (!it || !cl) return;
  MP.start = { id, links: [cl.link], c, how: 'date' };
  openSheet(
    `${sh(cl.name + ', ' + it.title)}<div class="sheet-b"><p class="small muted">${esc(mpWhere(it.body, mpStartOf(it, cl), mpToOf(it, cl)))}</p>
    ${planDated(it.body) ? `<label class="f">Their first day<input class="inp" type="date" id="mpD" value="${esc(mpStartOf(it, cl) || today())}" min="${addDays(today(), -180)}" max="${addDays(today(), 180)}"></label><button class="btn" data-act="mpStartGo" id="mpSGo">Move the start</button>` : ''}
    <button class="btn ghost" data-act="mpStop">Take ${esc(cl.name.split(' ')[0])} off this plan</button><p class="tiny muted">Taking them off removes the plan from their Today. What they logged stays theirs, and the recipes stay with them.</p></div>`,
  );
};
A.mpStop = async () => {
  const { id, links } = MP.start;
  try {
    await (await cgApi()).itemUnsend(id, links);
    const a = (CO.libAud || {})[id];
    if (a) a.ids = (a.ids || []).filter(l => !links.includes(l));
    saveCO();
    await libRefresh();
    closeSheet();
    if (MP.ed && MP.ed.id === id) {
      MP.ed.aud = ktAudOf(LIB.items.find(x => x.id === id));
      mpWhoDraw();
    }
    if ($('#ccBody')) renderClient();
    toast('Taken off the plan.');
  } catch (e) {
    toast(cgWhy(e));
  }
};

/* ---------- the coach: the Meal plan card in a client's Nutrition section ---------- */
/* the plan a client is on, as the coach's library knows it: { it, start } */
function mpOfClient(c) {
  const q = mpQueueOf(c);
  if (!q) return null;
  const cur = q.find(m => m.state === 'now') || q.find(m => m.state === 'next');
  if (cur) return cur;
  // an older menu that goes round, or one sent to everyone
  return planCurrent(
    LIB.items
      .filter(x => x.kind === 'menu' && (x.to_all || (mpSendOf(x, c) || {}).direct))
      .map(x => ({ id: x.id, body: x.body, start: mpStartOf(x, c), it: x })),
    today(),
  );
}
/* a lined-up plan's dates, in words: "From Mon 21 Dec until Sun 3 Jan · 2 weeks" */
function mpSpan(m) {
  return `From ${shortDate(m.from)}${m.to ? ' until ' + shortDate(m.to) : m.body.rep ? ', and round again' : ''} · ${ktPlural(m.body.wk, 'week')}${m.body.rep ? ' that go round' : ''}`;
}
/* the plan a client is on for a given day, coming or gone: from the queue, else the plan they are on */
function mpOnDay(c, k) {
  const q = mpQueueOf(c) || [],
    m = q.find(x => x.from <= k && (!x.to || k <= x.to));
  if (m) return m;
  const cur = mpOfClient(c);
  return cur && !q.some(x => x.id === cur.id) ? cur : null;
}
/* a client's plans with weeks in the order they run, as the coach's library knows them (planQueue), or null */
function mpQueueOf(c) {
  if (!cgLinked(c) || !LIB.items) return null;
  return planQueue(
    LIB.items
      .filter(x => x.kind === 'menu' && (mpSendOf(x, c) || {}).direct && planDated(x.body))
      .map(x => ({ id: x.id, title: x.title, body: x.body, start: mpStartOf(x, c), it: x })),
    today(),
  );
}
/* a week of a plan for one person, as seven small cells: what is planned, and what was logged of it */
function mpWeekCells(b, start, days, k0, to) {
  return `<div class="mp-wk">${Array.from({ length: 7 }, (_, i) => {
    const k = addDays(k0, i),
      at = to && k > to ? { state: 'ended', i: -1 } : planDayAt(b, start, k),
      d = at.state === 'on' ? b.days[at.i] : null,
      n = d ? d.meals.length : 0,
      got = d && days && k <= today() ? d.meals.filter(x => slotLogged(x, (days[k] || {}).e)).length : null;
    return `<div class="mp-wc ${k === today() ? 'now' : ''} ${n ? '' : 'off'}"><b>${WD[i].slice(0, 1)}<small>${pdate(k).getDate()}</small></b><span class="tn">${n ? fmt(dayTotals(d).k) : '·'}</span>${n && got != null ? `<i class="${got === n ? 'all' : got ? 'some' : 'none'}">${got}/${n}</i>` : '<i></i>'}</div>`;
  }).join('')}</div>`;
}
function mpClientCard(c) {
  const old = cgLinked(c)
    ? (CO.clients[c.id] || {}).mealplan
      ? cgMealCard(c)
      : `<p class="small muted" id="mpTyped">Only a few lines to give? <button class="link" data-act="coMeal">Type a short plan for ${esc(c.name.split(' ')[0])} alone</button></p>`
    : '';
  if (c.kind === 'sample') return mpSampleCard(c);
  if (!cgLinked(c)) return '';
  if (LIB.items === null) libLoad();
  const cur = mpOfClient(c),
    D = cvData(c),
    first = esc(D.first);
  if (!cur)
    return `<section class="card stack" id="mpCard"><div class="between"><h2>Meal plan</h2><button class="link" data-act="mpStartFor" data-c="${esc(c.id)}">Assign a plan</button></div><p class="small muted">${first} is not on a meal plan. Start them on one of yours from a date, or build one from their targets. They see each day's meals on Today and can log them in one tap.</p></section>${old}`;
  const { it, start } = cur,
    b = it.body,
    f = D.shares('food') ? mpFollowed(c, b, start) : null,
    direct = (mpSendOf(it, c) || {}).direct,
    ahead = (mpQueueOf(c) || []).filter(m => m.state === 'next' && m.id !== it.id);
  return `<section class="card stack" id="mpCard"><div class="between"><h2>Meal plan</h2><button class="link" data-act="mpStartFor" data-c="${esc(c.id)}">${planDated(b) ? 'Line up the next plan' : 'Change the plan'}</button></div>
    <div><b>${esc(it.title)}</b><p class="small muted">${esc(mpWhere(b, start, cur.to))}${it.to_all && !direct ? ' · goes to every client' : ''}</p></div>
    ${mpWeekCells(b, start, D.shares('food') ? D.days : null, weekStart(today()), cur.to)}
    ${ahead.length ? `<div class="stack" id="mpAhead" style="gap:2px"><b class="small">Coming up</b>${ahead.map(m => `<div class="pk-who"><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(m.title)}</b><small class="muted">${esc(mpSpan(m))}</small></span><button class="link" data-act="mpClientMenu" data-id="${m.id}" data-c="${esc(c.id)}">Change</button></div>`).join('')}</div>` : ''}
    <p class="small">${f ? (f.of ? `<b>${f.done} of ${f.of}</b> planned meals logged in the last seven days.` : 'Nothing was planned in the last seven days.') : `${first} does not share food with you, so Ember cannot say how the plan is followed.`}</p>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-act="ktEdit" data-id="${it.id}">${ic('edit')} Open the plan</button><button class="btn sm ghost" data-act="mpShop" data-id="${it.id}">${ic('book')} Shopping list</button>${direct ? `<button class="btn sm ghost" data-act="mpClientMenu" data-id="${it.id}" data-c="${esc(c.id)}">${ic('cal')} Move the start or stop</button>` : ''}</div>
    <p class="tiny muted">Each day shows the planned calories and how many of its meals were logged. A meal counts when ${first} logged it under the plan's name in the same meal, or a swap you allowed. Nothing else about the day is read.</p></section>${old}`;
}
/* a client's calendar, for the coach: the day's planned meals as one line, and how many were logged */
function mpCalDay(c, D, k) {
  const cur = c.kind === 'sample' ? mpSamplePlan(c) : mpOnDay(c, k);
  if (!cur || k < addDays(today(), -13) || k > addDays(today(), 42)) return [];
  const b = c.kind === 'sample' ? cur.body : cur.it.body,
    at = planDayAt(b, cur.start, k),
    d = at.state === 'on' ? b.days[at.i] : null;
  if (!d || !d.meals.length) return [];
  const seen = D.diary && D.shares('food') && k <= today(),
    got = seen ? d.meals.filter(x => slotLogged(x, (D.days[k] || {}).e)).length : 0;
  return [
    {
      kind: 'ev',
      done: seen && got === d.meals.length ? 1 : 0,
      icon: 'fork',
      label: 'Meal plan, ' + fmt(dayTotals(d).k) + ' kcal',
      sub:
        (planDated(b) && b.wk > 1 ? 'Week ' + (at.week + 1) + ' · ' : '') +
        (seen ? got + ' of ' + d.meals.length + ' meals logged' : ktPlural(d.meals.length, 'meal') + ' planned') +
        (c.kind === 'sample' ? ' · Sample' : ''),
      act: c.kind === 'sample' ? '' : `data-act="ktEdit" data-id="${cur.it.id}"`,
    },
  ];
}
/* a sample client has a sample plan: their sample diary's own meals laid out as a week, so the card is seen working */
function mpSamplePlan(c) {
  const sd = sampleDiary(c),
    days = planBlank(1);
  for (const k of Object.keys(sd.days).sort()) {
    const es = (sd.days[k].e || []).filter(e => e.n && e.k);
    if (es.length >= 3)
      days[wdOf(k)].meals = es.slice(0, 6).map(e => slotClean({ m: e.m, n: e.n, k: e.k, p: e.p, c: e.c, f: e.f }));
  }
  return {
    title: 'A week at ' + fmt(Math.round((sd.t.k || 2000) / 50) * 50),
    start: addDays(weekStart(today()), -7),
    body: { about: '', fit: false, wk: 1, rep: true, days, tg: { k: r0(sd.t.k), p: r0(sd.t.p) } },
  };
}
function mpSampleCard(c) {
  const p = mpSamplePlan(c),
    D = cvData(c),
    f = planFollowed(
      p.body,
      p.start,
      D.days,
      Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6)),
    );
  return `<section class="card stack" id="mpCard"><div class="between"><h2>Meal plan</h2><span class="pill">Sample</span></div>
    <div><b>${esc(p.title)}</b><p class="small muted">${esc(mpWhere(p.body, p.start))}</p></div>
    ${mpWeekCells(p.body, p.start, D.days, weekStart(today()))}
    <p class="small"><b>${f.done} of ${f.of}</b> planned meals logged in the last seven days.</p>
    <p class="tiny muted">A sample plan, made up from ${esc(D.first)}'s sample diary to show what you will see: each day's planned calories and how many of its meals were logged. With a client who has their own account, you start them on one of your meal plans from here.</p></section>`;
}

/* ---------- a plan as its reader sees it: the client, or the coach looking at what the client sees ---------- */
/* the client's menus, with the day each started for them */
const mpMenus = () => foodMine().filter(x => x.kind === 'menu');
const mpCur = k => planCurrent(mpMenus(), k);
const mpSw = () => LS.get(MP_SW) || {};
/* the meals of one day as they are shown: each either as planned or as the swap chosen for that date */
function mpShown(it, i, k) {
  const b = it.body,
    d = b.days[i],
    sw = k ? mpSw() : {};
  return (d.meals || []).map((x, xi) => {
    const a = +sw[it.id + '|' + k + '|' + xi] || 0,
      y = a && (x.alt || [])[a - 1] ? { ...x.alt[a - 1], m: x.m } : x;
    return { x, y, xi, a };
  });
}
/* how many servings the client's day is shown at: sized from the meals as they chose them, so a swap for a
   bigger or smaller meal still comes to about their own target */
const mpSv = (it, i, k) => dayServings(it.body, { meals: mpShown(it, i, k).map(r => r.y) }, P.t.k);
/* one day of a plan. live: the client, on date k, who can log and swap; else the coach's look at it */
function mpDayHtml(it, i, k, live) {
  const b = it.body,
    d = b.days[i],
    target = live ? P.t.k : (b.tg || {}).k || 0,
    sv = live ? mpSv(it, i, k) : 1,
    es = live ? (S.days[k] || {}).e || [] : [],
    can = live && k === S.date && !LENS,
    rows = mpShown(it, i, live ? k : ''),
    left = rows.filter(r => !slotLogged(r.x, es)),
    t = dayTotals({ meals: rows.map(r => r.y) });
  if (!rows.length) return `<p class="empty">Nothing is planned for this day.</p>`;
  return `<section class="card mp-day" id="mpDayCard"><div class="between"><h2>${esc(k ? niceDate(k) : mpDayWord(b, i))}</h2><span class="muted small tn">${fmt(t.k * sv)} kcal · ${r0(t.p * sv)} g protein</span></div>${Object.keys(
    MEALS,
  )
    .map(m =>
      rows
        .filter(r => r.y.m === m)
        .map(({ x, y, xi }) => {
          const done = live && slotLogged(x, es),
            r = y.rid && live && ktItem(y.rid);
          return `<div class="entry mp-e" style="cursor:default"><span class="n">${r ? `<button class="link" data-act="foodOpen" data-id="${y.rid}" style="text-align:left">${esc(y.n)}</button>` : esc(y.n)}</span><span class="k">${fmt(y.k * sv)}</span>${done ? '<span class="pill good">Logged</span>' : can ? `<button class="btn sm ghost" data-act="mpLog" data-id="${it.id}" data-i="${i}" data-x="${xi}">Log</button>` : '<span></span>'}<span class="s">${MEALS[m]} · ${sv === 1 ? '1 serving' : sv + ' servings'} · ${r0((y.p || 0) * sv)} g protein${sv !== 1 || y.e ? ' ' + srcBadge('AI') : ''}${(x.alt || []).length ? (live && !done && k >= today() ? ` · <button class="link" data-act="mpSwap" data-id="${it.id}" data-i="${i}" data-x="${xi}" data-k="${k}">Swap</button>` : live ? '' : ` · ${ktPlural(x.alt.length, 'swap')} allowed`) : ''}</span></div>`;
        })
        .join(''),
    )
    .join(
      '',
    )}${can && left.length > 1 ? `<button class="btn sm ghost" data-act="mpLogDay" data-id="${it.id}" data-i="${i}" id="mpLogDay" style="margin:8px 0 6px">Log the ${left.length === rows.length ? 'whole day' : 'rest of the day'}</button>` : ''}</section>
    <p class="tiny muted">${sv !== 1 ? `Sized to your own target of ${fmt(target)} kcal a day, to the nearest quarter of a serving. That is an estimate of how much to eat, never under half a serving or over double. ` : b.fit && !live ? 'Each client sees a day of three meals or more sized to their own calorie target, marked Estimate. ' : ''}${live && !can && k !== S.date ? 'Open this day in your diary to log from it. ' : ''}${live ? 'A plan to follow if it suits the day, not a rule. What you log is what counts.' : ''}</p>`;
}
/* ---------- the client: the weeks ahead (Cillian's feedback, P6) ----------
   A coach can line plans up one after another (planQueue). The client sees the week they are in on the plan
   page and, under it, what comes next with its dates; each opens at its first day. Nothing new is stored or
   sent: it is the plans the coach already sent, with the start the coach chose for each. */
const mpMineQ = () => planQueue(mpMenus(), today());
/* the last day of one of the person's plans, where a plan lined up after it cuts it short, else its own end */
const mpToMine = (id, start, b) => {
  const m = mpMineQ().find(x => x.id === id);
  return m ? m.to : planEnd(b, start);
};
function mpAheadHtml(id) {
  const q = mpMineQ(),
    cur = q.find(m => m.id === id),
    rest = cur && planDated(cur.body) ? planDayAt(cur.body, cur.from, today()) : null,
    ahead = q.filter(m => m.state === 'next' && m.id !== id);
  const weeksLeft =
    cur && cur.state === 'now' && rest && rest.state === 'on' && cur.to
      ? Math.round((pdate(cur.to).getTime() - pdate(weekStart(today())).getTime()) / 864e5 / 7)
      : 0;
  if (!ahead.length && weeksLeft < 2) return '';
  return `<section class="card stack" id="mpAheadMe" style="gap:2px"><h2>Coming up</h2>${
    weeksLeft >= 2
      ? `<p class="small muted">${esc(cur.title)}: ${ktPlural(weeksLeft - 1, 'more week')} after this one, until ${shortDate(cur.to)}.</p>`
      : ''
  }${ahead
    .map(
      m =>
        `<button class="act" data-act="mpOpen" data-id="${m.id}" data-k="${m.from}">${ic('cal')}<span>${esc(m.title)}<small>${esc(mpSpan(m))}</small></span></button>`,
    )
    .join('')}</section>`;
}
/* the person's own meal plan, from the Nutrition tab: the one they are on, else the next one coming */
A.mpMine = () => {
  const q = mpMineQ(),
    cur = mpCur(today()) || q.find(m => m.state === 'next');
  if (!cur)
    return toast(hasCoach() ? 'Your coach has not given you a meal plan yet.' : 'Meal plans come from a coach.');
  A.mpOpen({ id: cur.id, k: cur.state === 'next' ? cur.from : today() });
};
/* the Meal plan page: the week across the top, one day under it */
A.mpOpen = ({ id, k } = {}) => {
  const coach = isCoach(),
    it = coach && MP.ed && id === 'ed' ? { id: 'ed', title: MP.ed.title || 'Meal plan', body: MP.ed.b } : ktItem(id);
  if (!it) return toast('That is no longer here.');
  if (!coach) libMark(it.id);
  const live = !coach,
    start = live ? it.start : null;
  MP.pg = { id: it.id, live, it, start, to: live ? mpToMine(it.id, start, it.body) : '' };
  if (live && planDated(it.body)) {
    const end = MP.pg.to,
      day = isDay(k) ? k : S.date;
    MP.pg.k = start && day < start ? start : end && day > end ? end : day;
  } else if (live) MP.pg.k = isDay(k) ? k : S.date;
  else MP.pg.i = planDated(it.body) ? MP.wk * 7 + Math.min(MP.day, 6) : Math.min(MP.day, it.body.days.length - 1);
  openSheet(
    `${sh(it.title)}<div class="sheet-b" id="mpPg"></div>${live && hasCoach() ? `<div class="sheet-f row" style="gap:8px"><button class="btn ghost" data-act="mpShop" data-id="${it.id}">${ic('book')} Shopping list</button><button class="btn ghost" data-act="mpAsk" id="mpAsk">${ic('chat')} Ask ${esc(CG.coach.coach_name.split(' ')[0])}</button></div>` : ''}`,
    true,
  );
  if (live) sheets[sheets.length - 1]._onClose = foodRedraw;
  mpPgDraw();
};
A.mpPreview = () => {
  mpSync();
  if (!MP.ed.b.days.some(d => d.meals.length)) return toast('Add a meal first.');
  A.mpOpen({ id: 'ed' });
};
function mpPgDraw() {
  const box = $('#mpPg'),
    pg = MP.pg;
  if (!box || !pg) return;
  const it = pg.it,
    b = it.body,
    dated = planDated(b);
  let strip = '',
    head = '',
    i = -1;
  if (pg.live) {
    const at = planDayAt(b, pg.start, pg.k),
      k0 = weekStart(pg.k),
      end = pg.to,
      after = end ? mpMineQ().find(m => m.from === addDays(end, 1)) : null;
    i = at.i;
    head = dated
      ? `<div class="between"><button class="icon-btn" data-act="mpPgWeek" data-by="-1" aria-label="The week before" ${pg.start && addDays(k0, -1) < pg.start ? 'disabled' : ''}>${ic('chev-l')}</button><span class="small"><b>${at.state === 'on' ? `Week ${at.week + 1} of ${at.of}` : at.state === 'before' ? 'Not started yet' : 'Finished'}</b>${end ? ' · until ' + shortDate(end) : ''}</span>${end && addDays(k0, 7) > end && after ? `<button class="icon-btn" data-act="mpOpen" data-id="${after.id}" data-k="${after.from}" aria-label="The next plan, ${esc(after.title)}">${ic('chev-r')}</button>` : `<button class="icon-btn" data-act="mpPgWeek" data-by="1" aria-label="The week after" ${end && addDays(k0, 7) > end ? 'disabled' : ''}>${ic('chev-r')}</button>`}</div>`
      : '';
    strip = `<div class="mp-strip" id="mpPgStrip">${Array.from({ length: 7 }, (_, j) => {
      const k = addDays(k0, j),
        a = planDayAt(b, pg.start, k),
        d = a.state === 'on' ? b.days[a.i] : null,
        all = d && d.meals.length && d.meals.every(x => slotLogged(x, (S.days[k] || {}).e));
      return `<button data-act="mpPgDay" data-k="${k}" aria-pressed="${k === pg.k}" class="${k === today() ? 'now' : ''}" ${d ? '' : 'disabled'}><b>${WD[j].slice(0, 1)}</b><small class="tn">${pdate(k).getDate()}</small>${all ? '<i></i>' : ''}</button>`;
    }).join('')}</div>`;
  } else {
    i = pg.i;
    const w = dated ? Math.floor(i / 7) : 0,
      from = dated ? w * 7 : 0,
      days = dated ? b.days.slice(from, from + 7) : b.days;
    head =
      dated && b.wk > 1
        ? `<div class="seg" role="tablist">${Array.from({ length: b.wk }, (_, j) => `<button role="tab" data-act="mpPgI" data-i="${j * 7 + (i % 7)}" aria-selected="${w === j}">Week ${j + 1}</button>`).join('')}</div>`
        : '';
    strip =
      days.length > 1
        ? `<div class="mp-strip" id="mpPgStrip">${days.map((d, j) => `<button data-act="mpPgI" data-i="${from + j}" aria-pressed="${from + j === i}" ${d.meals.length ? '' : 'disabled'}><b>${esc(dated ? WD[j].slice(0, 1) : d.n.slice(0, 3))}</b><small class="tn">${d.meals.length ? fmt(dayTotals(d).k) : '·'}</small></button>`).join('')}</div>`
        : '';
  }
  box.innerHTML = `${b.about ? `<p class="small" style="white-space:pre-wrap">${esc(b.about)}</p>` : ''}${head}${strip}${
    i >= 0 && b.days[i]
      ? mpDayHtml(it, i, pg.live ? pg.k : '', pg.live)
      : `<p class="empty">${pg.live && pg.start && pg.k < pg.start ? 'This plan starts ' + inDate(pg.start) + '.' : 'Nothing is planned for this day.'}</p>`
  }${pg.live ? mpAheadHtml(it.id) : ''}${pg.live ? `<p class="tiny muted">From ${esc(CG.coach.coach_name)}. General guidance, not medical advice.</p>` : `<p class="tiny muted">What a client sees. They can log a meal or the whole day, and take a swap you allowed.</p>`}`;
}
A.mpPgDay = ({ k }) => {
  MP.pg.k = k;
  mpPgDraw();
};
A.mpPgI = ({ i }) => {
  MP.pg.i = +i;
  mpPgDraw();
};
A.mpPgWeek = ({ by }) => {
  const pg = MP.pg,
    end = pg.to;
  let k = addDays(pg.k, +by * 7);
  if (pg.start && k < pg.start) k = pg.start;
  if (end && k > end) k = end;
  pg.k = k;
  mpPgDraw();
};
const mpRedraw = () => {
  mpPgDraw();
  render();
};
/* a meal into the diary: with the recipe's own figures where Ember worked them out, and marked as entered by
   hand where they are the coach's */
async function mpLogOne(it, i, xi) {
  const d = it.body.days[i],
    row = mpShown(it, i, S.date).find(r => r.xi === xi);
  if (!d || !row) return;
  const y = row.y,
    sv = mpSv(it, i, S.date),
    r = y.rid && ktItem(y.rid),
    per = r && ktPer(r.body || {});
  if (per && !per.hand) await foodLogEntry(y.n, per, y.m, sv, false);
  else await foodLogEntry(y.n, { k: y.k, p: y.p || 0, c: y.c || 0, f: y.f || 0 }, y.m, sv, true);
  if (r) libMark(r.id, true); // the coach is told a serving of the recipe was logged: that and nothing more
}
A.mpLog = async ({ id, i, x }, el) => {
  const it = ktItem(id);
  if (!it || LENS) return;
  el.disabled = true;
  await mpLogOne(it, +i, +x);
  mpPgDraw();
};
A.mpLogDay = async ({ id, i }, el) => {
  const it = ktItem(id);
  if (!it || LENS) return;
  el.disabled = true;
  const es = () => (S.days[S.date] || {}).e || [];
  for (const r of mpShown(it, +i, S.date)) if (!slotLogged(r.x, es())) await mpLogOne(it, +i, r.xi);
  mpPgDraw();
};
/* trade a meal for one the coach allowed, for that day */
A.mpSwap = ({ id, i, x, k }) => {
  const it = ktItem(id),
    slot = it && it.body.days[+i] && it.body.days[+i].meals[+x];
  if (!slot) return;
  const key = id + '|' + k + '|' + x,
    cur = +mpSw()[key] || 0,
    sv = dayServings(it.body, it.body.days[+i], P.t.k);
  openSheet(
    `${sh('Swap ' + MEALS[slot.m].toLowerCase())}<div class="sheet-b"><p class="small muted">Your coach chose these as swaps for this meal. Whichever you pick counts as on plan.</p><div class="list" id="mpSwList">${[
      slot,
    ]
      .concat(slot.alt || [])
      .map(
        (y, a) =>
          `<button class="res" data-act="mpSwapGo" data-key="${esc(key)}" data-a="${a}" aria-pressed="${cur === a}"><span class="n">${esc(y.n)}</span><span class="k tn">${fmt(y.k * sv)}<small> kcal</small></span><span class="s">${r0((y.p || 0) * sv)} g protein${a === 0 ? ' · as planned' : ''}${cur === a ? ' · chosen' : ''}</span></button>`,
      )
      .join('')}</div></div>`,
  );
};
A.mpSwapGo = ({ key, a }) => {
  const sw = mpSw(),
    old = addDays(today(), -14);
  for (const k of Object.keys(sw)) if ((k.split('|')[1] || '') < old) delete sw[k]; // old days are forgotten
  if (+a) sw[key] = +a;
  else delete sw[key];
  LS.set(MP_SW, sw);
  closeSheet();
  mpRedraw();
};
/* a question about the plan goes to the coach in their conversation */
A.mpAsk = () => {
  const pg = MP.pg,
    at = pg && planDayAt(pg.it.body, pg.start, pg.k);
  closeSheet();
  A.chat();
  const box = /** @type {HTMLTextAreaElement} */ ($('#chT'));
  if (box && !box.value)
    box.value = `About ${pg.it.title}${at && at.state === 'on' ? ', ' + niceDate(pg.k).toLowerCase() : ''}: `;
  if (box) box.focus();
};

/* ---------- the client: the day's meals from their plan, on Today ---------- */
function foodTodayCard() {
  if (!hasCoach() || LENS || isCoach() || S.date > addDays(today(), 1)) return '';
  const it = mpCur(S.date);
  if (!it) return '';
  const b = it.body,
    at = planDayAt(b, it.start, S.date);
  if (at.state !== 'on' || !b.days[at.i].meals.length) return '';
  const d = b.days[at.i],
    sv = mpSv(it, at.i, S.date),
    es = day().e,
    rows = mpShown(it, at.i, S.date),
    left = rows.filter(r => !slotLogged(r.x, es));
  return `<section class="card" id="menuToday" style="padding:10px 14px 6px"><div class="between"><div><div class="tiny muted">From your coach, ${esc(CG.coach.coach_name)}${planDated(b) && b.wk > 1 ? ` · week ${at.week + 1} of ${at.of}` : ''}</div><h2>${esc(d.n)}</h2></div><button class="link" data-act="mpOpen" data-id="${it.id}" id="mpOpenB">${esc(it.title)}</button></div>${Object.keys(
    MEALS,
  )
    .map(m =>
      rows
        .filter(r => r.y.m === m)
        .map(
          ({ x, y, xi }) =>
            `<div class="entry" style="cursor:default;grid-template-columns:1fr auto auto;align-items:center"><span class="n">${esc(y.n)}</span><span class="k">${fmt(y.k * sv)}</span>${slotLogged(x, es) ? '<span class="pill good">Logged</span>' : `<button class="btn sm ghost" data-act="mpLogT" data-id="${it.id}" data-i="${at.i}" data-x="${xi}">Log</button>`}<span class="s">${MEALS[m]} · ${sv === 1 ? '1 serving' : sv + ' servings'} · ${r0((y.p || 0) * sv)} g protein${sv !== 1 ? ' ' + srcBadge('AI') : ''}${(x.alt || []).length && !slotLogged(x, es) ? ` · <button class="link" data-act="mpSwap" data-id="${it.id}" data-i="${at.i}" data-x="${xi}" data-k="${S.date}">Swap</button>` : ''}</span></div>`,
        )
        .join(''),
    )
    .join(
      '',
    )}${left.length > 1 ? `<button class="btn sm ghost" data-act="mpLogDayT" data-id="${it.id}" data-i="${at.i}" style="margin:8px 0 2px">Log the ${left.length === rows.length ? 'whole day' : 'rest of the day'}</button>` : ''}<p class="tiny muted" style="padding:6px 0 4px">${sv !== 1 ? `Sized to your ${fmt(P.t.k)} kcal target, to the nearest quarter of a serving: an estimate of how much to eat. ` : ''}A plan to follow if it suits the day, not a rule. What you log is what counts.</p></section>`;
}
A.mpLogT = async ({ id, i, x }, el) => {
  const it = ktItem(id);
  if (!it || LENS) return;
  el.disabled = true;
  await mpLogOne(it, +i, +x);
};
A.mpLogDayT = async ({ id, i }, el) => {
  const it = ktItem(id);
  if (!it || LENS) return;
  el.disabled = true;
  for (const r of mpShown(it, +i, S.date)) if (!slotLogged(r.x, day().e)) await mpLogOne(it, +i, r.xi);
};

/* ---------- a shopping list for a week of a plan: the ingredients of its recipes, added up ---------- */
A.mpShop = ({ id, ed }) => {
  if (ed) mpSync();
  const it = ed ? { id: 'ed', title: MP.ed.title || 'the plan', body: MP.ed.b } : ktItem(id);
  if (!it) return;
  const b = it.body,
    live = !isCoach(),
    dated = planDated(b),
    pg = MP.pg && MP.pg.id === it.id ? MP.pg : null,
    w = !dated
      ? 0
      : live
        ? Math.max(0, planDayAt(b, it.start, pg && pg.k ? pg.k : S.date).week) % b.wk
        : ed
          ? MP.wk
          : (c => (c ? Math.max(0, planDayAt(b, mpStartOf(it, c), today()).week) % b.wk : 0))(getClient(CC)),
    days = dated ? b.days.slice(w * 7, w * 7 + 7) : b.days,
    { lines, typed } = planShopping(days, mpRecipe, live ? d => dayServings(b, d, P.t.k) : undefined),
    amt = x =>
      x.g
        ? fmt(Math.max(5, Math.round(x.g / 5) * 5)) + ' g'
        : x.u.length
          ? x.u.join(' + ')
          : x.x > 1
            ? x.x + ' times'
            : '',
    key = it.id + '|' + w,
    got = live ? (LS.get(MP_SHOP) || {})[key] || [] : [];
  MP.shop = {
    key,
    add: lines.map(x => (x.g ? { n: x.n, g: x.g } : { n: x.n, u: x.u.join(' + ') })),
    from: (dated && b.wk > 1 ? 'Week ' + (w + 1) + ' of ' : '') + it.title,
    text: lines
      .map(x => x.n + (amt(x) ? ', ' + amt(x) : ''))
      .concat(typed)
      .join('\n'),
  };
  openSheet(
    `${sh('Shopping list')}<div class="sheet-b"><p class="small muted">${dated && b.wk > 1 ? `Week ${w + 1} of ` : 'Everything in '}${esc(it.title)}: one serving of each meal${live ? ', sized as your plan is' : ', as the recipes are written'}. Check it against how many you are cooking for.</p>
    ${lines.length ? `<div class="stack" style="gap:6px" id="mpShopList">${lines.map(x => (live ? `<button class="chk" data-act="mpShopTick" data-n="${esc(x.n)}" aria-pressed="${got.includes(x.n)}"><span class="tb"></span><span>${esc(x.n)}${amt(x) ? `<small class="muted tn" style="display:block;font-weight:400">${esc(amt(x))}</small>` : ''}</span></button>` : `<div class="between small kt-ing"><span>${esc(x.n)}</span><span class="muted tn">${esc(amt(x))}</span></div>`)).join('')}</div>` : '<p class="small muted">None of the meals this week is a recipe with ingredients.</p>'}
    ${typed.length ? `<div class="grp">Also on the plan</div><div class="list">${typed.map(n => `<div class="res" style="cursor:default"><span class="n" style="white-space:normal">${esc(n)}</span></div>`).join('')}</div><p class="tiny muted">These were typed in as meals, so their ingredients are not listed.</p>` : ''}</div>
    <div class="sheet-f row" style="gap:8px">${live && guided() && lines.length ? `<button class="btn" data-act="mpShopAdd">${ic('plus')} Add this week to my list</button>` : ''}<button class="btn ghost" ${live && guided() && lines.length ? 'style="width:auto"' : ''} data-act="mpShopCopy">${ic('copy')} Copy${live && guided() && lines.length ? '' : ' the list'}</button></div>`,
    true,
  );
};
A.mpShopTick = ({ n }, el) => {
  const all = LS.get(MP_SHOP) || {},
    got = all[MP.shop.key] || [],
    on = !got.includes(n);
  all[MP.shop.key] = on ? got.concat(n) : got.filter(x => x !== n);
  for (const k of Object.keys(all).slice(0, -8)) delete all[k]; // only the last few lists are remembered
  LS.set(MP_SHOP, all);
  el.setAttribute('aria-pressed', String(on));
};
/* the week's shopping onto the person's own list (05k-shop.js) */
A.mpShopAdd = () => {
  if (!MP.shop || !MP.shop.add) return;
  closeSheet();
  shopAdd(MP.shop.add, MP.shop.from);
};
A.mpShopCopy = () => copyText(MP.shop.text || '', 'Shopping list copied.');

/* a recipe's page: put it on a plan */
A.ktToPlan = ({ id }) => {
  const r = LIB.items.find(x => x.id === id),
    plans = LIB.items.filter(x => x.kind === 'menu');
  if (!r) return;
  if (!ktPer(r.body || {})) return toast('Add its figures first: a plan adds each day up.');
  openSheet(
    `${sh('Add to a meal plan')}<div class="sheet-b">${plans.map(p => `<button class="act" data-act="mpEditWith" data-id="${p.id}" data-q="${esc(r.title)}">${ic('cal')}<span>${esc(p.title)}<small>${esc(ktSub(p))}</small></span></button>`).join('')}<button class="act" data-act="mpEditWith" data-id="" data-q="${esc(r.title)}">${ic('plus')}<span>A new meal plan<small>One to four weeks, day by day</small></span></button></div>`,
  );
};
A.mpEditWith = ({ id, q }) => {
  closeSheet();
  const it = id
    ? LIB.items.find(x => x.id === id)
    : {
        id: '',
        kind: 'menu',
        title: '',
        body: { about: '', fit: true, wk: 1, rep: false, days: planBlank(1) },
        to_all: false,
      };
  if (!it) return;
  mpEditor(it, { q });
  toast(mpWide() ? 'Drag it onto a meal, or use Add in a meal.' : 'Use Add in a meal to put it on a day.');
};
