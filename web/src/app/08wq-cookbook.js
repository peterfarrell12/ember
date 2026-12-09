/* ================= the cookbook (owner's approval, 8 December 2026, piece P4 of "Cillian's first feedback: the
   plan for coach and client") =================
   One page of recipes the person can cook from: their own (S.recipes) and the ones their coach sent them, side by
   side, by meal, with one search across names and ingredients and filters for what a serving comes to, the time
   it takes, diet, cuisine and what it is made with. Each opens a page with its figures, a servings control that
   rescales the ingredients, the method, Log to a meal and Add to list. The rules are in cookbook.js.

   What it keeps: a recipe of the person's own gains a meal, a time and tags (`ml`, `mins`, `tags` on the recipe),
   written in the recipe editor; a coach's recipe already carries `mins` and `tags`. Nothing here is sent to a coach
   or to Ember AI. No picture is taken from a site: a card shows the coach's own photo, or a plain tile. */

let CB = { q: '', m: '', f: [] };
let CBR = null; // the recipe page that is open: { key, sv, meal, with }

/* the recipes as one shape (cookbook.js's Card) */
function cbCards() {
  const own = Object.values(S.recipes).map(r => {
    const t = recipeTotals(r),
      sv = r.sv || 1,
      rec = P.rec.find(x => x.id === 'r' + r.id),
      at =
        rec && rec.ms
          ? Object.entries(rec.ms)
              .sort((a, b) => b[1] - a[1])
              .map(([m]) => m)
          : [];
    return {
      key: 'r:' + r.id,
      own: true,
      n: r.n,
      ml: recipeMeals(r, at),
      mins: r.mins || 0,
      tags: r.tags || [],
      per: t.k ? { k: r0(t.k / sv), p: r1(t.p / sv), c: r1(t.c / sv), f: r1(t.f / sv) } : null,
      ings: (r.items || []).map(x => x.n),
      pic: '',
    };
  });
  const coach =
    hasCoach() && typeof foodMine === 'function'
      ? foodMine()
          .filter(it => it.kind === 'recipe')
          .map(it => {
            const b = it.body || {},
              per = ktPer(b);
            return {
              key: 'c:' + it.id,
              own: false,
              n: it.title,
              ml: recipeMeals(b),
              mins: b.mins || 0,
              tags: b.tags || [],
              per: per ? { k: per.k, p: per.p, c: per.c, f: per.f } : null,
              ings: (b.items || []).map(x => x.n),
              pic: b.photo || '',
              fresh: !it.opened,
            };
          })
      : [];
  // a coach's recipe the person saved to their own book is shown once, as their own
  const kept = new Set(own.map(c => c.key.slice(2)));
  return coach
    .filter(c => !kept.has('co' + c.key.slice(2)))
    .concat(own)
    .sort((a, b) => a.n.localeCompare(b.n));
}

A.cbOpen = () => {
  closeAll();
  A.tab({ tab: 'cookbook' });
  scrollTo(0, 0);
};

function viewCookbook() {
  const all = cbCards(),
    fs = cookFilters(all),
    lbl = id => (fs.find(x => x.id === id) || { l: id }).l;
  CB.f = CB.f.filter(id => fs.some(x => x.id === id)); // a filter nothing has any more goes
  const list = all.filter(c => cookMatch(c, CB)),
    meals = [['', 'All'], ...Object.entries(MEALS)];
  return `${nvBackHead('Recipes', 'nutrition', 'cbHead', `<button class="btn sm ghost" style="width:auto" data-act="newRecipe">${ic('plus')} New</button>`)}
  <div class="cb-top"><div class="searchbar grow">${ic('search')}<input id="cbQ" type="search" placeholder="Search recipes" autocomplete="off" data-on="cbQ" value="${esc(CB.q)}" aria-label="Search recipes"></div><button class="icon-btn solid cb-fbtn${CB.f.length ? ' on' : ''}" data-act="cbFilters" aria-label="Filters${CB.f.length ? ', ' + CB.f.length + ' on' : ''}" ${fs.length ? '' : 'disabled'}>${ic('sliders')}${CB.f.length ? `<b class="tn">${CB.f.length}</b>` : ''}</button></div>
  ${segHtml('cbMeal', meals, CB.m)}
  ${CB.f.length ? `<div class="chips" id="cbOn">${CB.f.map(id => `<button class="chip-b on" data-act="cbOff" data-id="${esc(id)}" aria-label="Remove ${esc(lbl(id))}">${esc(lbl(id))} ${ic('x')}</button>`).join('')}</div>` : ''}
  <div id="cbList">${cbListHtml(all, list)}</div>
  <p class="tiny muted" style="margin:12px 2px">${all.some(c => !c.own) ? 'Recipes from your coach and your own, together. ' : ''}High protein, high carb and under 500 kcal are worked out from a serving’s figures. Diet and cuisine are tags whoever wrote the recipe chose.</p>`;
}
function cbListHtml(all, list) {
  if (!all.length)
    return `<div class="empty-st"><p class="empty">No recipes yet. Build one once and log it in a tap, or bring one in from a link.</p><div class="row" style="gap:8px;justify-content:center;flex-wrap:wrap"><button class="btn sm" style="width:auto" data-act="newRecipe">${ic('plus')} New recipe</button>${recipeLinkOn() ? `<button class="btn sm ghost" style="width:auto" data-act="newRecipeLink">${ic('link')} From a link</button>` : ''}</div></div>`;
  if (!list.length)
    return `<p class="empty">Nothing matches that.${CB.f.length || CB.m ? ` <button class="link" data-act="cbClear">Show every recipe</button>` : ''}</p>`;
  return `<div class="kt-grid cb-grid">${list.map(cbCard).join('')}</div>`;
}
function cbCard(c) {
  const sub = [c.per ? fmt(c.per.k) + ' kcal' : 'No figures yet', c.per ? r0(c.per.p) + ' g protein' : '']
    .filter(Boolean)
    .join(' · ');
  return `<button class="kt-card cb-card" data-act="cbRecipe" data-key="${esc(c.key)}">${c.pic ? picHtml(c.pic, 'fork') : `<span class="kt-pic cb-ph">${ic('fork')}</span>`}<span class="kt-c"><b>${esc(c.n)}</b><span class="small muted tn">${sub}</span><span class="row" style="gap:4px;flex-wrap:wrap">${c.mins ? `<span class="pill">${c.mins} min</span>` : ''}${!c.own ? `<span class="pill">From your coach</span>` : ''}${c.fresh ? '<span class="pill gold">New</span>' : ''}</span></span></button>`;
}
/* the list again without drawing the page, so the search keeps its place */
function cbRedraw() {
  const box = $('#cbList');
  if (!box) return;
  const all = cbCards();
  box.innerHTML = cbListHtml(
    all,
    all.filter(c => cookMatch(c, CB)),
  );
}
I.cbQ = el => {
  CB.q = el.value;
  cbRedraw();
};
SEG.cbMeal = v => {
  CB.m = v;
  cbRedraw();
};
A.cbOff = ({ id }) => {
  CB.f = CB.f.filter(x => x !== id);
  render();
};
A.cbClear = () => {
  CB = { q: CB.q, m: '', f: [] };
  render();
};
A.cbFilters = () => {
  const fs = cookFilters(cbCards()),
    groups = [...new Set(fs.map(x => x.g))];
  openSheet(
    `${sh('Filter recipes')}<div class="sheet-b" id="cbFs">${groups
      .map(
        g =>
          `<div class="grp">${g}</div><div class="chips">${fs
            .filter(x => x.g === g)
            .map(
              x =>
                `<button class="chip-b" data-act="cbF" data-id="${esc(x.id)}" aria-pressed="${CB.f.includes(x.id)}">${esc(x.l)}</button>`,
            )
            .join('')}</div>`,
      )
      .join(
        '',
      )}<p class="tiny muted" style="margin-top:12px">Only what your recipes have is offered. Every filter you choose must hold.</p></div><div class="sheet-f row" style="gap:8px"><button class="btn ghost" style="width:auto" data-act="cbFNone">Clear</button><button class="btn" data-act="cbFDone" id="cbFDone">Show ${cbCount()}</button></div>`,
  );
};
const cbCount = () => {
  const n = cbCards().filter(c => cookMatch(c, CB)).length;
  return n === 1 ? 'one recipe' : n + ' recipes';
};
A.cbF = ({ id }, el) => {
  CB.f = CB.f.includes(id) ? CB.f.filter(x => x !== id) : CB.f.concat(id);
  el.setAttribute('aria-pressed', String(CB.f.includes(id)));
  $('#cbFDone').textContent = 'Show ' + cbCount();
};
A.cbFNone = () => {
  CB.f = [];
  $$('#cbFs [data-act="cbF"]').forEach(b => b.setAttribute('aria-pressed', 'false'));
  $('#cbFDone').textContent = 'Show ' + cbCount();
};
A.cbFDone = () => {
  closeSheet();
  render();
};

/* ---------- a recipe's page ---------- */
/* what the page needs from either kind: name, servings it makes, ingredients, method, figures a serving */
function cbSource(key) {
  const [k, id] = [key.slice(0, 1), key.slice(2)];
  if (k === 'r') {
    const r = S.recipes[id];
    if (!r) return null;
    const t = recipeTotals(r),
      sv = r.sv || 1;
    return {
      key,
      own: true,
      id,
      n: r.n,
      sv,
      items: r.items || [],
      steps: r.how ? String(r.how).split(/\n+/).filter(Boolean) : [],
      site: r.url ? { url: r.url, from: r.from } : null,
      mins: r.mins || 0,
      tags: r.tags || [],
      per: t.k
        ? {
            k: t.k / sv,
            p: t.p / sv,
            c: t.c / sv,
            f: t.f / sv,
            fi: t.fi / sv,
            su: t.su / sv,
            sf: t.sf / sv,
            na: t.na / sv,
            g: t.g / sv,
          }
        : null,
      hand: false,
      pic: '',
    };
  }
  const it = typeof ktItem === 'function' ? ktItem(id) : null;
  if (!it || it.kind !== 'recipe') return null;
  const b = it.body || {},
    per = ktPer(b);
  return {
    key,
    own: false,
    id,
    n: it.title,
    sv: b.sv || 1,
    items: b.items || [],
    steps: b.steps || [],
    site: b.url ? { url: b.url, from: b.from } : null,
    mins: b.mins || 0,
    tags: b.tags || [],
    per,
    hand: !!(per && per.hand),
    pic: b.photo || '',
    al: b.al || '',
    note: b.note || '',
  };
}
A.cbRecipe = ({ key }) => {
  const s = cbSource(key);
  if (!s) return toast('That recipe is no longer here.');
  if (!s.own) libMark(s.id); // the coach is told it was opened, as from the Coach space
  // it opens on the meal it is for when that is not the meal of the hour
  const ml = (cbCards().find(c => c.key === key) || { ml: [] }).ml,
    now = mealNow();
  CBR = { key, sv: 1, meal: !ml.length || ml.includes(now) ? now : ml[0], with: {} };
  const box = openSheet(
    `${sh(s.n, s.own ? `<button class="btn sm ghost" style="width:auto" data-act="cbEdit" data-id="${esc(s.id)}">Edit</button>` : '')}<div class="sheet-b cb-page" id="cbBody"></div>
    <div class="sheet-f stack" style="gap:8px" id="cbFoot"></div>`,
    true,
  );
  box.parentElement.classList.add('kt-dlg');
  if (!s.own) sheets[sheets.length - 1]._onClose = () => S.tab === 'cookbook' && cbRedraw();
  cbDraw();
};
function cbDraw() {
  const s = CBR && cbSource(CBR.key),
    body = $('#cbBody'),
    foot = $('#cbFoot');
  if (!s || !body) return;
  const n = CBR.sv,
    scale = n / s.sv,
    per = s.per,
    chip = (v, hero) => `<span class="pill${hero ? ' hero' : ''} tn">${v}</span>`,
    // an optional part is weighed for one serving; the rest for the whole recipe, so both scale to n servings
    amt = x => {
      if (!x.g) return esc(x.u || '');
      const v = x.opt ? x.g * n : x.g * scale;
      return fmt(v < 20 ? r1(v) : Math.round(v / 5) * 5) + ' g';
    },
    figs = per
      ? `<div class="row cb-chips" style="gap:6px;flex-wrap:wrap">${chip(fmt(r0(per.k * n)) + ' kcal', true)}${chip('P ' + r0(per.p * n) + ' g')}${chip('C ' + r0(per.c * n) + ' g')}${chip('F ' + r0(per.f * n) + ' g')}${s.mins ? chip(s.mins + ' min') : ''}</div>
        <p class="tiny muted">${n === 1 ? 'A serving' : n + ' servings'}. ${s.hand ? 'Your coach’s own figures, as typed. Ember has not worked them out.' : `${srcBadge('R')} Worked out from the ingredients in Ember’s food data.`}${withWords(per.k, s.items) ? ' ' + esc(withWords(per.k, s.items)) + '.' : ''}</p>`
      : `<p class="small muted">No figures yet: ${s.own ? 'add the ingredients from the food list to work them out.' : 'your coach has not added them.'}</p>`;
  body.innerHTML = `${s.pic ? picHtml(s.pic, 'fork', 'big') : ''}${figs}
    ${s.tags.length ? `<div class="row" style="gap:6px;flex-wrap:wrap">${s.tags.map(t => `<span class="pill">${esc(t)}</span>`).join('')}</div>` : ''}
    ${s.al ? `<div class="banner">${ic('alert')}<span><b>From your coach:</b> ${esc(s.al)} This is your coach’s own note. Ember has not checked it, so read the labels on what you buy.</span></div>` : ''}
    <div class="kt-two${s.steps.length || s.site || s.note ? '' : ' one'}"><div class="stack">
      <div class="between"><div class="grp" style="margin:0">Ingredients</div><div class="cb-sv" role="group" aria-label="Servings"><button class="icon-btn" data-act="cbSv" data-n="-1" aria-label="One serving fewer" ${n <= 1 ? 'disabled' : ''}>${ic('minus')}</button><b class="tn" id="cbSvN">${n === 1 ? '1 serving' : n + ' servings'}</b><button class="icon-btn" data-act="cbSv" data-n="1" aria-label="One serving more" ${n >= 12 ? 'disabled' : ''}>${ic('plus')}</button></div></div>
      ${s.items.length ? `<div>${ingGroups(s.items, x => `<div class="between small kt-ing"><span>${esc(x.n)}</span><span class="muted tn">${amt(x)}</span></div>`)}</div>` : '<p class="small muted">No ingredients listed.</p>'}
    </div>${
      s.steps.length || s.site || s.note
        ? `<div class="stack">${s.steps.length ? `<div><div class="grp" style="margin-top:0">Method</div><ol class="kt-steps">${s.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>` : ''}${
            s.site && safeUrl(s.site.url)
              ? `<p class="small">${s.steps.length ? 'From' : 'The method is on'} <a class="link" href="${esc(safeUrl(s.site.url))}" target="_blank" rel="noopener noreferrer">${esc(
                  s.site.from ||
                    safeUrl(s.site.url)
                      .replace(/^https?:\/\//, '')
                      .split('/')[0],
                )}</a>, which opens outside Ember.</p>`
              : ''
          }${s.note ? `<p class="small" style="white-space:pre-wrap">${esc(s.note)}</p>` : ''}</div>`
        : ''
    }</div>
    ${s.own ? '' : '<p class="tiny muted">From your coach. General guidance, not medical advice.</p>'}`;
  const os = cbWithItems(s);
  foot.innerHTML = `${per ? segHtml('cbMeal2', Object.entries(MEALS), CBR.meal) : ''}${os.length ? `<div class="chips" id="cbWith">${os.map((x, i) => `<button class="chip-b" data-act="cbWith" data-i="${i}" aria-pressed="${!!CBR.with[i]}">With ${esc(optName(x.n))}</button>`).join('')}</div>` : ''}
    <div class="row kt-acts">${per ? `<button class="btn ember" data-act="cbLog" id="cbLog">Log to ${MEALS[CBR.meal].toLowerCase()}</button>` : ''}${s.items.length ? `<button class="btn ghost" data-act="cbShop" id="cbShop" ${per ? 'style="width:auto"' : ''}>${ic('plus')} Add to list</button>` : ''}</div>`;
}
const cbWithItems = s => (s.hand ? [] : optItems(s.items).filter(x => x.g > 0 && x.k != null));
SEG.cbMeal2 = v => {
  CBR.meal = v;
  const b = $('#cbLog');
  if (b) b.textContent = 'Log to ' + MEALS[v].toLowerCase();
};
A.cbSv = ({ n }) => {
  CBR.sv = clamp(CBR.sv + +n, 1, 12);
  cbDraw();
};
A.cbWith = ({ i }, el) => {
  CBR.with[i] = !CBR.with[i];
  el.setAttribute('aria-pressed', String(CBR.with[i]));
};
A.cbEdit = ({ id }) => {
  closeAll();
  A.editRecipe({ id });
};
/* a serving (or as many as chosen) into the diary, to the meal chosen, on the day on the screen */
A.cbLog = async (_, el) => {
  const s = CBR && cbSource(CBR.key);
  if (!s || !s.per || LENS) return;
  el.disabled = true;
  const n = CBR.sv,
    m = CBR.meal,
    withs = cbWithItems(s).filter((x, i) => CBR.with[i]);
  if (s.own) {
    const r = S.recipes[s.id],
      food = recipeFood(r),
      g = (s.per.g || 0) * n;
    // the figures the page showed, so the diary and the page agree to the calorie
    const ex = { k: r0(s.per.k * n), p: r1(s.per.p * n), c: r1(s.per.c * n), f: r1(s.per.f * n) };
    await logEntries(
      [{ ...portion(food, g || 100 * n), ...ex, m, u: n === 1 ? '1 serving' : n + ' servings' }],
      undefined,
      {
        keep: true,
        quiet: true,
      },
    );
    remember(food, r1(g || 100 * n), 'g', m);
    saveProfile();
  } else {
    await foodLogEntry(s.n, s.per, m, n, s.hand);
    libMark(s.id, true); // the coach is told a serving was logged: that and nothing more
  }
  if (withs.length)
    await logEntries(
      withs.map(x => {
        const e = { ...x, b: x.b || '', m, u: '' };
        delete e.opt;
        if (n > 1) for (const k of ['g', 'k', 'p', 'c', 'f', 'fi', 'su', 'sf', 'na']) if (e[k]) e[k] = r1(e[k] * n);
        return e;
      }),
      undefined,
      { keep: true, quiet: true },
    );
  closeAll();
  render();
  if (s.own)
    toast(`Logged to ${MEALS[m].toLowerCase()}${S.date === today() ? '' : ' on ' + niceDate(S.date)}.`, 'good');
};
A.cbShop = () => {
  const s = CBR && cbSource(CBR.key);
  if (!s) return;
  const main = s.items.filter(x => !x.opt),
    opt = cbWithItems(s).filter((x, i) => CBR.with[i]);
  shopAdd(shopFromItems(main, CBR.sv / s.sv).concat(shopFromItems(opt, CBR.sv)), s.n);
};

/* ---------- a recipe of the person's own: its meal, time and tags, in the recipe editor ---------- */
function reCookHtml(r) {
  const ml = r.ml || [],
    tags = r.tags || [],
    chip = (act, v, on, l) =>
      `<button class="chip-b" data-act="${act}" data-v="${esc(v)}" aria-pressed="${on}">${esc(l || v)}</button>`;
  return `<div class="card stack" id="reCook"><h2>In your cookbook</h2>
    <div class="f">Which meals<div class="chips">${Object.entries(MEALS)
      .map(([k, l]) => chip('reMl', k, ml.includes(k), l))
      .join('')}</div><small class="muted">Left empty, it shows under the meals you log it at.</small></div>
    <label class="f">Minutes to make<input class="inp" id="reMins" inputmode="numeric" maxlength="3" value="${r.mins || ''}" placeholder="Optional" data-on="reMins"></label>
    <div class="f">Diet<div class="chips">${COOK_DIETS.map(t => chip('reTag', t, tags.includes(t))).join('')}</div></div>
    <div class="f">Cuisine<div class="chips">${COOK_CUISINES.map(t => chip('reTag', t, tags.includes(t))).join('')}</div></div>
    ${r.url ? '' : `<label class="f">Method, one step on each line<textarea class="inp" id="reHow" rows="5" maxlength="6000" data-on="reHow" placeholder="Mix the oats, whey and milk in a jar.&#10;Leave in the fridge overnight.">${esc(r.how || '')}</textarea></label>`}
    <p class="tiny muted">High protein and under 500 kcal are worked out from the figures, so they need no tag.</p></div>`;
}
A.reMl = ({ v }, el) => {
  RE.ml = (RE.ml || []).includes(v) ? RE.ml.filter(x => x !== v) : (RE.ml || []).concat(v);
  el.setAttribute('aria-pressed', String(RE.ml.includes(v)));
};
A.reTag = ({ v }, el) => {
  RE.tags = (RE.tags || []).includes(v) ? RE.tags.filter(x => x !== v) : (RE.tags || []).concat(v);
  el.setAttribute('aria-pressed', String(RE.tags.includes(v)));
};
I.reHow = el => {
  RE.how = el.value.slice(0, 6000);
};
I.reMins = el => {
  const n = Math.round(num(el.value, 0));
  RE.mins = n > 0 ? Math.min(n, 999) : 0;
};
