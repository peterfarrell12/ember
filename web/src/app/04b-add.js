/* ---------- Add: one place to log food by search, sentence, photo or barcode, plus one-tap repeats ---------- */
let ADD = null,
  addTimer = 0;
function openAdd(ctx = {}) {
  ADD = {
    meal: ctx.meal || mealNow(),
    pick: ctx.pick || null,
    tab: 'recent',
    rows: [],
    depth: sheets.length,
    q: ctx.q || '',
    raw: !!ctx.raw,
    swap: ctx.swap || null,
    added: [],
    first: !!ctx.first,
    cut: '',
    cutG: 0,
  };
  loadDB('gen');
  loadDB('br');
  openSheet(
    `${sh(ctx.title || 'Add', ADD.pick || ctx.first ? '' : `<span class="pill" id="addLeft"></span>`)}<div class="sheet-b" id="addBody">
    ${ctx.first ? obAddIntro() : ''}${ADD.pick ? '' : segHtml('addMeal', Object.entries(MEALS), ADD.meal)}
    <div class="searchbar">${ic('search')}<input id="q" type="text" aria-label="Search foods" enterkeyhint="search" placeholder="${ADD.pick ? 'Search foods and brands' : 'Search a food, or type a whole meal'}" autocomplete="off" autocapitalize="off" spellcheck="false" data-on="q" value="${esc(ADD.q)}"><button class="icon-btn hide" id="qx" data-act="clearQ" aria-label="Clear search">${ic('x')}</button></div>
    ${
      ADD.pick
        ? ''
        : guided()
          ? addTilesNew(ctx)
          : `<div class="stack" id="addTiles">
      <button class="say" data-act="say"><span class="say-i">${ic('mic')}</span><span class="grow"><b>Say or type what you ate</b><small>"Two eggs on buttered toast and a flat white"</small></span>${ic('chev-r')}</button>
      <div class="tiles t3"><button class="tile" data-act="photo">${ic('camera')}Photo</button><button class="tile" data-act="barcode">${ic('barcode')}Barcode</button><button class="tile" data-act="quick">${ic('bolt')}Quick add</button></div>
      ${!ctx.first && recipeLinkOn() ? `<button class="say slim" id="addLink" data-act="addRecipeLink"><span class="say-i">${ic('link')}</span><span class="grow"><b>Recipe from a link</b><small>Paste a recipe page and Ember works out a serving</small></span>${ic('chev-r')}</button>` : ''}
      ${
        ctx.first
          ? '' // the first log asks one thing, what they have eaten: water, caffeine, exercise and weight wait on Today
          : `<div class="also"><button data-act="addOther" data-k="water" aria-label="Add 250 ml of water">${ic('drop')}Water</button><button data-act="addOther" data-k="caf">${ic('cup')}Caffeine</button><button data-act="addOther" data-k="ex">${ic('pulse')}Exercise</button><button data-act="addOther" data-k="wt">${ic('scale')}Weight</button></div>`
      }
    </div>`
    }
    <div id="addList"></div>${ctx.first ? obAddLinks() : ''}</div>
    <div class="sheet-f hide" id="addFoot"></div>`,
    true,
  );
  SEG.addTab = v => {
    ADD.tab = v;
    renderAddList();
  };
  SEG.addMeal = v => {
    ADD.meal = v;
    // opened from a meal, the sheet is named for it and follows the meal chosen (with an account)
    const h = ADD.named && $('#addBody') && $('#addBody').parentElement.querySelector('.sheet-h h3');
    if (h) h.textContent = 'Add to ' + MEALS[v].toLowerCase();
    renderAddList();
  };
  sheets[sheets.length - 1]._onClose = () => {
    ADD = null;
  };
  if (!ADD.pick) warmDay(addDays(S.date, -1));
  addLeft();
  renderAddList();
  if (ADD.q || ADD.pick) $('#q').focus();
}
A.add = ({ meal }) => {
  openAdd({ meal, ...(meal && navNew() ? { title: 'Add to ' + MEALS[meal].toLowerCase() } : {}) });
  if (meal && navNew() && ADD) ADD.named = true;
};
A.clearQ = () => {
  const q = $('#q');
  q.value = '';
  q.focus();
  I.q(q);
};
I.q = el => {
  ADD.q = el.value;
  ADD.more = false;
  clearTimeout(addTimer);
  addTimer = setTimeout(renderAddList, 130);
};
document.addEventListener('dbready', () => {
  if (!ADD || !$('#addList')) return;
  // with an account the first list has common foods in it, which are waiting for the same file
  if (ADD.q.trim() || ADD.cut || (guided() && !ADD.pick && ADD.tab === 'recent')) renderAddList();
  // the shortcuts are offered while the list is on its way; without the everyday foods they have nothing to show
  if (DB.st.gen === 'ready' && !DB.core.length && $('#addCuts')) $('#addCuts').remove();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'q' && ADD && !ADD.pick && mealLike(ADD.q) && !ADD.one) A.sayQ();
});
/* A query that reads like a meal rather than one food: amounts, lists, "and", "with". */
const mealLike = q => {
  q = q.trim();
  return q.length >= 6 && (/\d/.test(q) || /,|&|\b(and|with|plus)\b/i.test(q) || q.split(/\s+/).length >= 5);
};
A.sayQ = () => {
  openSay();
  A.sayGo();
};
function addLeft() {
  const el = $('#addLeft');
  if (!el) return;
  const l = leftNow();
  // with an account, protein left sits beside calories left: the two figures most people steer a meal by
  el.textContent =
    guided() && P.t && P.t.p > 0 ? fmt(l.k) + ' kcal · ' + fmt(l.p) + ' g protein left' : fmt(l.k) + ' kcal left';
}
/* "2 eggs", "200g chicken breast", "1.5 kg of potatoes": an amount typed in front of a food. A count is at most
   20; anything weighed is turned into grams or millilitres. Null when the words do not start with an amount. */
function typedAmount(q) {
  const m = q.trim().match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)?\s+(?:of\s+)?(\S.+)$/i);
  if (!m) return null;
  const n = Number(m[1].replace(',', '.')),
    unit = (m[2] || '').toLowerCase();
  if (!(n > 0) || (unit ? n > 5000 : n > 20)) return null;
  return { n: unit === 'kg' || unit === 'l' ? n * 1000 : n, weighed: !!unit, rest: m[3].trim() };
}
/* A food set to open at the amount typed: grams as typed, or that many of its everyday portion ("2" of "1 egg").
   A food with no portion to count is left at its usual amount. */
const WHOLE_PACK =
  /^1 (pack|packet|box|bag|tub|jar|tin|loaf|carton|multipack|punnet|tray|tbsp|tsp|tablespoon|teaspoon|cup)s?\b/i;
function withAmount(food, amt) {
  const units = unitsFor(food);
  if (amt.weighed) {
    const b = units.find(u => u.base);
    return b ? { ...food, lu: b.short, lq: amt.n, ls: 1 } : food;
  }
  let d = units[defUnit(units).ui];
  // "2" of "2 slices" would be four: count in a portion of one, or leave the food as it is. Nobody typing
  // "2 eggs" means two boxes of them or two spoonfuls, so a whole pack or a kitchen measure is never counted
  const one = u => u && !u.base && !u.alt && /^1 /.test(u.short) && !WHOLE_PACK.test(u.short);
  if (!one(d)) d = units.find(one);
  return d ? { ...food, lu: d.short, lq: 1, ls: amt.n } : food;
}
/* Foods this person has logged before that match the words typed, the ones had most often first. */
function searchHistory(q, max = 4) {
  const toks = tokens(q),
    raw = norm(q).trim();
  if (!toks.length) return [];
  return P.rec
    .map(r => ({ r, s: scoreName(norm(r.n + ' ' + (r.b || '')), toks, raw) }))
    .filter(x => x.s >= 0 && (x.r.ct || 0) > 0)
    .map(x => ({ r: x.r, s: x.s + Math.min(x.r.ct, 20) * 3 }))
    .sort((a, b) => b.s - a.s)
    .slice(0, max)
    .map(x => x.r);
}
function foodRow(food, note) {
  if (ADD.amt) food = withAmount(food, ADD.amt);
  const i = ADD.rows.push(food) - 1,
    a = defAmount(food),
    pt = portion(food, a.g),
    k = pt.k,
    // protein under the calories, so two foods can be weighed up without opening either (with an account)
    pr = guided() ? `<small class="kp">${fmt(r0(pt.p))} g protein</small>` : '';
  return `<div class="frow"><button class="res" data-act="pickFood" data-i="${i}"><span class="n">${esc(food.n)}</span><span class="k tn${pr ? ' kpro' : ''}">${fmt(k)}<small> kcal</small>${pr}</span><span class="s">${srcBadge(food.src)}<span class="ell">${esc([food.b, a.label, note].filter(Boolean).join(' · '))}</span></span></button>${ADD.pick ? '' : `<button class="qadd" data-act="quickPick" data-i="${i}" aria-label="Add ${esc(food.n)}, ${esc(a.label)}">${ic('plus')}</button>`}</div>`;
}
/* A meal typed as a list of foods, each found in this person's own foods or the everyday ones, at the amount
   written or its usual one. Null unless every part is found and every amount written can be kept. */
function typedMeal(q) {
  if (!guided() || ADD.pick || !DB.core.length) return null;
  const parts = splitMeal(q);
  if (!parts) return null;
  // the whole phrase is a food ("fish and chips", "sweet and sour chicken"): that is what they mean
  const whole = searchAll(q, 4, { exact: true });
  if (whole.mine.length || (whole.gen[0] && whole.gen[0].food.core != null)) return null;
  const out = [];
  for (const p of parts) {
    const name = norm(p.q).trim(),
      own = P.rec.find(r => (r.ct || 0) > 0 && norm(r.n).trim() === name),
      r = own ? null : searchAll(p.q, 4, { exact: true }),
      saved = r && r.mine.find(x => norm(x.food.n).trim() === name),
      core = r && r.gen[0] && r.gen[0].food.core != null ? r.gen[0].food : null;
    let food = own ? resolveRecent(own) : saved ? saved.food : core;
    if (!food) return null;
    // had before under the name the lists give it: at the amount they had last time
    const had = core && P.rec.find(x => x.n === core.n && !x.b);
    if (had) food = resolveRecent(had);
    if (p.said) {
      const set = withAmount(food, p);
      if (set === food && !(p.n === 1 && !p.weighed)) return null;
      food = set;
    }
    if (!(defAmount(food).g > 0)) return null;
    out.push(food);
  }
  return out;
}
function typedMealCard(foods) {
  ADD.typed = foods;
  const k = foods.reduce((s, f) => s + portion(f, defAmount(f).g).k, 0);
  return `<section class="tymeal" id="addTyped"><div class="list">${foods.map(f => foodRow(f)).join('')}</div><button class="btn ember" data-act="addTyped">Add all ${foods.length} to ${MEALS[ADD.meal].toLowerCase()}, ${fmt(k)} kcal</button></section>`;
}
A.addTyped = () => {
  const foods = ADD && ADD.typed,
    meal = ADD && ADD.meal;
  if (!foods) return;
  logEntries(
    foods.map(f => {
      const a = defAmount(f);
      remember(f, a.qty, a.u.short, meal, a.sv);
      return { ...portion(f, a.g), m: meal, u: a.label, q: a.qty, us: a.u.short, sv: a.sv };
    }),
  );
};
/* Common foods for the meal, while this person has few of their own there and few altogether: in the first week or
   so. After that the list is theirs alone. */
const COMMON_UNTIL = 8,
  COMMON_ALL = 20;
function commonHtml(shown) {
  const own = P.rec.filter(r => (r.ms || {})[ADD.meal]).length;
  if (ADD.pick || own >= COMMON_UNTIL || P.rec.length >= COMMON_ALL) return '';
  const foods = COMMON[ADD.meal]
    .map(x => {
      const [name, port] = x.split('#'),
        food = cutFood(name);
      return food && port ? { ...food, lu: port, lq: 1 } : food;
    })
    .filter(f => f && !shown.has(f.n.toLowerCase() + '|'))
    .slice(0, 12 - own);
  if (!foods.length) return '';
  return `<div class="grp" id="addCommon">Common at ${ADD.meal === 's' ? 'snack time' : MEALS[ADD.meal].toLowerCase()}</div><div class="list">${foods.map(f => foodRow(f)).join('')}</div><p class="tiny muted">Typical portions. Open a food to change the amount.</p>`;
}
function resolveRecent(r) {
  if (r.id && r.id[0] === 'r') {
    const x = S.recipes[r.id.slice(1)];
    if (x) return { ...recipeFood(x), lq: r.lq, lu: r.lu, ...(r.ls != null ? { ls: r.ls } : {}) };
  }
  if (r.id && r.id[0] === 'c') {
    const x = S.foods[r.id.slice(1)];
    if (x) return { ...customFood(x), lq: r.lq, lu: r.lu, ...(r.ls != null ? { ls: r.ls } : {}) };
  }
  return { ...r, id: '', ...coreOf(r.n) };
}
function renderAddList() {
  const box = $('#addList');
  if (!box || !ADD) return;
  const q = ADD.q.trim();
  ADD.rows = [];
  ADD.amt = null;
  ADD.one = false;
  $('#qx').classList.toggle('hide', !q);
  const tiles = $('#addTiles');
  if (tiles) tiles.classList.toggle('hide', !!q || !!ADD.cut);
  if (q.length >= 2) {
    // an ingredient for a recipe is weighed before cooking, so its raw form leads there
    const so = { rawFirst: !!ADD.raw };
    /* An amount in front ("2 eggs", "200g chicken breast") is taken off the words and set on each row, so the plus
       logs that much. Only when what is left is one of the person's own foods or an everyday ingredient: "7 up"
       and "3 bean salad" are searched as typed. */
    const amt = typedAmount(q);
    let r = null,
      words = q;
    if (amt && amt.rest.length >= 2) {
      const r2 = searchAll(amt.rest, ADD.more ? 40 : 14, so);
      if (r2.mine.length || (r2.gen[0] && r2.gen[0].food.core != null)) {
        r = r2;
        words = amt.rest;
        ADD.amt = amt;
      }
    }
    if (!r) r = searchAll(q, ADD.more ? 40 : 14, so);
    // "a pint of guinness", "mug of tea", "2 slices of toast": when the words as typed find nothing, look for the food itself
    if (!r.mine.length && !r.gen.length && !r.br.length) {
      const bare = q
        .toLowerCase()
        .replace(
          /^(a|an|one|two|three|four|half an?|some|\d+)?\s*((small|large|big|medium|half)\s+)?(pints?|glass(es)?|mugs?|cups?|bowls?|slices?|bottles?|cans?|tins?|bags?|packets?|pieces?|portions?|plates?|handfuls?|spoons?|spoonfuls?)\s+of\s+/,
          '',
        )
        .replace(/^(a|an|one|two|three|four|some|\d+)\s+/, '')
        .trim();
      if (bare.length >= 2 && bare !== q.toLowerCase()) r = searchAll(bare, ADD.more ? 40 : 14, so);
    }
    // a slip of the thumb ("brocoli"): the search looked for the nearest words the food lists do have, and says so
    const meant = r.meant || '';
    let h = meant ? `<p class="small muted" id="addMeant">Showing results for <b>${esc(meant)}</b>.</p>` : '';
    // "2 eggs" or "200g chicken breast" is plainly one food with its amount: nothing to work out as a meal
    ADD.one = !!(guided() && ADD.amt && !/,|&|\b(and|with|plus)\b/i.test(q));
    // a plain list of foods is worked out here and now; Ember AI stays one tap away, under it
    const typed = ADD.one ? null : typedMeal(q),
      card = typed ? typedMealCard(typed) : '';
    ADD.typed = typed;
    const ask =
      !ADD.pick && mealLike(q) && !ADD.one
        ? `<button class="say slim" data-act="sayQ"><span class="say-i">${ic('spark')}</span><span class="grow"><b>${typed ? 'Not quite right?' : 'Work this out as a meal'}</b><small>${typed ? 'Ember AI can work it out from your words' : `Splits "${esc(q.length > 44 ? q.slice(0, 42) + '…' : q)}" into foods and amounts`}</small></span>${ic('chev-r')}</button>`
        : '';
    if (typed) {
      box.innerHTML = card + ask;
      return;
    }
    // what they have logged before comes first, at the amount they had last time, and is not listed again below
    const had = (guided() && !ADD.raw ? searchHistory(words) : []).filter(
      x => !ADD.hp || highProtein(resolveRecent(x)),
    );
    if (had.length) {
      const k = f => (f.n + '|' + (f.b || '')).toLowerCase(),
        seen = new Set(had.map(k));
      for (const g of ['mine', 'gen', 'br']) r[g] = r[g].filter(x => !seen.has(k(x.food)));
      h += `<div class="grp" id="addHad">Had before</div><div class="list">${had.map(x => foodRow(resolveRecent(x), x.ct > 1 ? x.ct + ' times' : '')).join('')}</div>`;
    }
    // a saved meal or recipe is also found by what is in it: "eggs" brings up the usual breakfast they saved
    const inside = (guided() ? searchInside(words, new Set(r.mine.concat(had).map(x => (x.food || x).n))) : []).filter(
      x => !ADD.hp || highProtein(recipeFood(x.r)),
    );
    if (ADD.hp) {
      for (const g of ['mine', 'gen', 'br']) r[g] = r[g].filter(x => highProtein(x.food));
    }
    if (inside.length)
      h += `<div class="grp" id="addInside">In your saved meals</div><div class="list">${inside.map(x => foodRow(recipeFood(x.r), x.has)).join('')}</div>`;
    if (r.mine.length)
      h += `<div class="grp">Yours</div><div class="list">${r.mine.map(x => foodRow(x.food)).join('')}</div>`;
    if (r.gen.length)
      h += `<div class="grp">Everyday foods</div><div class="list">${r.gen.map(x => foodRow(x.food)).join('')}</div>`;
    if (r.br.length)
      h += `<div class="grp">Branded products</div><div class="list">${r.br.map(x => foodRow(x.food)).join('')}</div>`;
    const loading = DB.st.gen === 'loading' || DB.st.br === 'loading' || DB.st.more === 'loading';
    const found = !!(had.length || inside.length || r.mine.length || r.gen.length || r.br.length);
    if (!found) h = '';
    // the filter stays on the screen while it is on, so a search it empties can be widened again
    const hp = guided() && (found || ADD.hp) ? hpChip() : '';
    if (!found && ADD.hp && !loading) {
      box.innerHTML =
        hp +
        `<p class="small muted">Nothing high in protein matches "${esc(q)}". Turn the filter off to see everything.</p>`;
      return;
    }
    if (!h && loading) h = `<div class="busy"><div class="spinner"></div>Loading the food database</div>`;
    else if (!h && ask)
      h = `<p class="small muted">No single food matches that. Work it out as a meal, or search for one food at a time.</p>`;
    else if (!h)
      h = `<div class="card stack"><b>Nothing matched "${esc(q)}"</b><span class="small muted">Try a simpler name, describe it instead, or add it from its label.</span><div class="row">${ADD.pick ? '' : `<button class="btn sm ghost" data-act="say">${ic('mic')} Describe it</button>`}<button class="btn sm ghost" data-act="newFood">${ic('plus')} New food</button></div></div>`;
    else if (loading) h += `<p class="small muted" style="margin-top:10px">Still loading more products…</p>`;
    if (DB.st.gen === 'error' || DB.st.br === 'error')
      h += `<p class="small muted" style="margin-top:10px">Part of the food database did not load. <button class="link" data-act="retryDB">Retry</button></p>`;
    if (found && !loading)
      h += `<div class="row" style="margin-top:2px;flex-wrap:wrap">${!ADD.more ? `<button class="btn sm ghost" data-act="moreRes">Show more results</button>` : ''}${DB.st.more === 'idle' ? `<button class="btn sm ghost" data-act="loadMore">Search 72,000 more products</button>` : ''}</div>`;
    else if (!found && !loading && DB.st.more === 'idle' && !ask)
      h += `<button class="btn sm ghost" data-act="loadMore" style="align-self:flex-start">Search 72,000 more products</button>`;
    box.innerHTML = ask + (found ? hp : '') + h;
    return;
  }
  if (ADD.cut && !ADD.pick) {
    box.innerHTML = cutHtml();
    return;
  }
  let top = '';
  const keyOf = r => (r.n + '|' + (r.b || '')).toLowerCase(),
    shown = new Set(),
    // with an account the four opening lists are one: each row says why it is there instead of sitting under a heading
    one = guided(),
    lead = [];
  if (!ADD.pick) {
    const name = MEALS[ADD.meal].toLowerCase(),
      last = lastHad(ADD.meal, S.date),
      ys = last ? last.es : [];
    if (ys.length && !day().e.some(e => e.m === ADD.meal))
      top += `<div class="yrow"><div class="grow"><b>Same as ${esc(last.day)} ${name}</b><small class="ell">${esc(
        ys
          .slice(0, 3)
          .map(e => e.n)
          .join(', '),
      )}${ys.length > 3 ? ' and ' + (ys.length - 3) + ' more' : ''}</small></div><span class="tn">${fmt(ys.reduce((s, e) => s + e.k, 0))}<small> kcal</small></span><button class="btn sm ember" data-act="${guided() ? 'copyLast' : 'copyYesterday'}" data-meal="${ADD.meal}">Add all</button></div>`;
    // what you had around this time on earlier days, with when: only while adding to today
    const near = ADD.tab === 'recent' && S.date === today() ? aroundNow(4) : [];
    if (near.length) {
      near.forEach(x => shown.add(keyOf(x.r)));
      if (one) lead.push(...near.map(x => [x.r, whenWords(x.t)]));
      else
        top += `<div class="grp" id="addNear">Around this time</div><div class="list">${near.map(x => foodRow(resolveRecent(x.r), whenWords(x.t))).join('')}</div>`;
    }
    const us = ADD.tab === 'recent' ? usuals(ADD.meal, 5, 2).filter(r => !shown.has(keyOf(r))) : [];
    if (us.length) {
      us.forEach(r => shown.add(keyOf(r)));
      if (one) lead.push(...us.map(r => [r, 'Usual ' + name]));
      else
        top += `<div class="grp">Your usual ${name}</div><div class="list">${us.map(r => foodRow(resolveRecent(r), r.ms[ADD.meal] + ' times')).join('')}</div>`;
    }
  }
  const tabs = segHtml(
    'addTab',
    [
      ['recent', 'Recent'],
      ['foods', 'My foods'],
      ['recipes', 'Recipes'],
      ...(DB.core.length ? [['browse', 'Browse']] : []),
    ],
    ADD.tab,
  );
  let list;
  if (ADD.tab === 'recent') {
    const favs = P.rec.filter(r => r.fav && !shown.has(keyOf(r)));
    favs.forEach(r => shown.add(keyOf(r)));
    const rs = P.rec.filter(r => !shown.has(keyOf(r)));
    if (one) {
      const all = [...lead, ...favs.map(r => [r, 'Favourite']), ...rs.map(r => [r, ''])];
      list = all.length
        ? `<div class="list" id="addOne">${all.map(([r, why]) => foodRow(resolveRecent(r), why)).join('')}</div>`
        : '';
      const seen = new Set([...shown, ...rs.map(keyOf)]);
      list +=
        commonHtml(seen) ||
        (all.length ? '' : `<p class="empty">Foods you log are listed here, ready to add again in one tap.</p>`);
    } else
      list = favs.length
        ? `<div class="grp">Favourites</div><div class="list">${favs.map(r => foodRow(resolveRecent(r))).join('')}</div>${rs.length ? `<div class="grp">Recent</div>` : ''}`
        : '';
    if (!one)
      list += rs.length
        ? `<div class="list">${rs.map(r => foodRow(resolveRecent(r))).join('')}</div>`
        : favs.length
          ? ''
          : `<p class="empty">${shown.size ? 'Everything else you log will be listed here.' : 'Foods you log are listed here, ready to add again in one tap.'}</p>`;
  } else if (ADD.tab === 'browse') {
    list = browseHtml();
  } else if (ADD.tab === 'foods') {
    const fs = Object.values(S.foods);
    list = `<button class="btn sm ghost" data-act="newFood" style="align-self:flex-start">${ic('plus')} New food from a label</button>${fs.length ? `<div class="list">${fs.map(c => foodRow(customFood(c))).join('')}</div>` : `<p class="empty">Save a food from its label once and it is here every time.</p>`}`;
  } else {
    const rs = Object.values(S.recipes);
    list = `<button class="btn sm ghost" data-act="newRecipe" style="align-self:flex-start">${ic('plus')} New recipe</button>${rs.length ? `<div class="list">${rs.map(r => foodRow(recipeFood(r), 'makes ' + r.sv)).join('')}</div>` : `<p class="empty">Build a recipe once and add a serving in one tap.</p>`}`;
  }
  box.innerHTML = top + tabs + list + (guided() && !ADD.pick && !ADD.first ? addElseHtml() : '');
}
/* High protein, as the EU's nutrition claim has it: at least a fifth of the food's calories come from protein. */
const highProtein = f => f.k > 0 && (f.p * 4) / f.k >= 0.2;
const hpChip = () =>
  `<div class="chips" id="addHp"><button class="chipb" data-act="addHp" aria-pressed="${!!ADD.hp}">High protein</button>${ADD.hp ? `<span class="tiny muted" style="align-self:center">At least a fifth of the calories from protein</span>` : ''}</div>`;
A.addHp = () => {
  ADD.hp = !ADD.hp;
  renderAddList();
};
/* Saved meals and recipes that hold a food matching every word typed, with the matching foods named. */
function searchInside(words, skip) {
  const toks = tokens(words),
    raw = norm(words).trim();
  if (!toks.length) return [];
  const out = [];
  for (const r of Object.values(S.recipes)) {
    if (skip.has(r.n)) continue;
    const hit = (r.items || []).filter(it => scoreName(norm(it.n || ''), toks, raw) >= 0);
    if (hit.length)
      out.push({
        r,
        has:
          'with ' +
          hit
            .slice(0, 2)
            .map(it => it.n)
            .join(', '),
      });
  }
  return out.slice(0, 4);
}
/* Browse: the core ingredients by group, for looking through the library instead of searching it. */
function browseHtml() {
  const g = ADD.grp || CORE_GROUPS[0][0],
    chips = CORE_GROUPS.map(
      ([k, l]) => `<button class="chipb" data-act="addGrp" data-k="${k}" aria-pressed="${k === g}">${l}</button>`,
    ).join(''),
    rows = DB.core
      .map((c, ci) => {
        if (c[1] !== g) return '';
        const f = coreFood(ci, coreFormAt(ci, !!ADD.raw));
        return ADD.hp && !highProtein(f) ? '' : foodRow(f);
      })
      .join('');
  return `<div class="chips" id="addGrps">${chips}</div>${guided() ? hpChip() : ''}${rows ? '' : `<p class="small muted">Nothing in this group is high in protein.</p>`}<div class="list" id="addBrowse">${rows}</div><p class="tiny muted">Figures from the UK food tables and USDA. Portions are typical weights; grams always work.</p>`;
}
A.addGrp = ({ k }) => {
  ADD.grp = k;
  renderAddList();
};
A.moreRes = () => {
  ADD.more = true;
  renderAddList();
};
A.loadMore = () => {
  loadDB('more');
  renderAddList();
};
A.retryDB = () => {
  ['gen', 'br'].forEach(k => {
    if (DB.st[k] === 'error') loadDB(k);
  });
  renderAddList();
};
A.pickFood = ({ i }) => (ADD.swap ? swapDo(ADD.rows[+i]) : openFood(ADD.rows[+i]));
/* The plus on a row: log it at its usual amount and stay here for the next one. */
A.quickPick = async ({ i }, el) => {
  const food = ADD.rows[+i];
  if (!food || el.classList.contains('ok')) return;
  el.classList.add('ok');
  el.innerHTML = ic('check');
  const meal = ADD.meal,
    got = await quickLog(food, meal, { keep: true, silent: true });
  setTimeout(() => {
    if (el.isConnected) {
      el.classList.remove('ok');
      el.innerHTML = ic('plus');
    }
  }, 1100);
  if (!ADD || !got) return;
  ADD.added.push({ ...got, meal });
  addFoot();
  addLeft();
};
function addFoot() {
  const f = $('#addFoot');
  if (!f || !ADD) return;
  const n = ADD.added.length;
  f.classList.toggle('hide', !n);
  if (!n) return;
  const last = ADD.added[n - 1];
  f.innerHTML = `<div class="grow" style="min-width:0"><b>${n} added, ${fmt(ADD.added.reduce((s, x) => s + x.k, 0))} kcal</b><div class="small muted ell">Last: ${esc(last.n)} to ${MEALS[last.meal].toLowerCase()}</div></div><button class="btn sm ghost" data-act="editEntry" data-id="${last.id}">Amount</button><button class="btn sm ghost" data-act="addUndo" aria-label="Undo the last one">${ic('undo')}</button><button class="btn sm" data-act="close">Done</button>`;
}
A.addUndo = async () => {
  const x = ADD && ADD.added.pop();
  if (!x) return;
  await removeEntries(S.date, [x.id]);
  if (ADD) {
    addFoot();
    addLeft();
  }
  toast(x.n + ' removed');
};
/* ---------- the new Add sheet (with an account): four ways to log, six shortcuts ---------- */
/* One row of ways to log and one block of shortcuts, each with an icon of its own, so the list of foods starts
   higher. The shortcuts and the seasons calendar are in shortcuts.js. The first log shows the ways only. */
function addTilesNew(ctx) {
  const way = (act, icon, label, lead) =>
      `<button class="tile${lead ? ' lead' : ''}" data-act="${act}">${ic(icon)}${label}</button>`,
    cut = (k, icon, label, now) =>
      `<button${now ? ' class="now"' : ''} data-act="addCut" data-k="${k}">${ic(icon)}<span class="ell">${esc(label)}</span></button>`,
    s = seasonAt(S.date);
  return `<div class="stack" id="addTiles">
      <div class="tiles ways">${way('say', 'mic', 'Say it', 1)}${way('photo', 'camera', 'Photo')}${way('barcode', 'barcode', 'Barcode')}${way('quick', 'bolt', 'Quick add')}</div>
      ${
        ctx.first || !(DB.core.length || DB.st.gen === 'loading')
          ? ''
          : `<div class="cuts" id="addCuts">${cut('season', s.icon, s.name, 1)}${SHORTCUTS.map(c => cut(c.k, c.icon, c.name)).join('')}<button data-act="addOther" data-k="water" aria-label="Add 250 ml of water">${ic('drop')}<span class="ell">Water</span></button></div>`
      }
    </div>`;
}
/* What is not a food to search for sits on one quiet line under the list. */
function addElseHtml() {
  const b = (attrs, label) => `<button class="link" ${attrs}>${label}</button>`;
  return `<p class="add-else" id="addElse">Also: ${[
    recipeLinkOn() ? b('id="addLink" data-act="addRecipeLink"', 'Recipe from a link') : '',
    b('data-act="addOther" data-k="ex"', 'Exercise'),
    b('data-act="addOther" data-k="wt"', 'Weight'),
  ]
    .filter(Boolean)
    .join(' · ')}</p>`;
}
/* The shortcut that is open: the seasonal one for the day being logged, or one of the four that do not change. */
const cutOf = k => (k === 'season' ? seasonAt(S.date) : SHORTCUTS.find(c => c.k === k));
/* A shortcut's entry ("Lager/Premium") as a food, in the form asked for or the one this person used last.
   Null when the core list does not have it, so it is simply not shown. */
function cutFood(item) {
  const { name, form } = shortcutRef(item),
    ci = DB.core.findIndex(c => c[0] === name);
  if (ci < 0) return null;
  const fi = form ? DB.core[ci][3].findIndex(f => f[0] === form) : coreFormAt(ci, false);
  return fi < 0 ? null : coreFood(ci, fi);
}
const CUT_NOTES = {
  alc: "Averages from the UK food tables, not any one brand. A pint is 568 ml. Scan the bottle or can for a brand's own figure.",
  season: 'Averages from the UK food tables. Portions are typical; open a food to weigh it.',
};
/* A shortcut drawn in place of the opening lists: a way back, its groups as chips, and its foods, each with the
   plus that logs it at its usual measure. What this person has logged before leads its group. */
function cutHtml() {
  const c = cutOf(ADD.cut);
  if (!c) return '';
  const gi = Math.min(ADD.cutG || 0, c.groups.length - 1),
    [gname, list] = c.groups[gi],
    had = f => {
      const r = P.rec.find(x => x.n === f.n && !x.b);
      return r ? r.ct || 1 : 0;
    },
    foods = list
      .map(cutFood)
      .filter(Boolean)
      .map((f, i) => ({ f, i, h: had(f) }))
      .sort((a, b) => b.h - a.h || a.i - b.i),
    chips =
      c.groups.length > 1
        ? `<div class="chips" id="cutGrps">${c.groups.map(([g], i) => `<button class="chipb" data-act="addCutG" data-i="${i}" aria-pressed="${i === gi}">${esc(g)}</button>`).join('')}</div>`
        : '',
    note =
      gname === 'In season'
        ? "What is in season is from Stop Food Waste's seasonal food calendar. Figures are from the UK food tables."
        : CUT_NOTES[c.k] ||
          'Averages from the UK food tables, not any one shop or brand. Portions are typical; open a food to weigh it.';
  return `<div class="cut-h" id="cutHead"><button class="icon-btn" data-act="addCut" data-k="" aria-label="Back to Add">${ic('chev-l')}</button><h3>${esc(c.name)}</h3><span class="small muted">${esc(c.until || 'One tap adds it')}</span></div>${chips}<div class="list" id="cutList">${foods.map(x => foodRow(x.f, x.h ? 'Had before' : '')).join('') || (DB.st.gen === 'loading' ? '<div class="busy"><div class="spinner"></div>Loading the food database</div>' : '')}</div>${c.k === 'hot' ? `<button class="btn sm ghost" data-act="addOther" data-k="caf" style="align-self:flex-start">${ic('cup')} Count caffeine instead</button>` : ''}<p class="tiny muted">${note}</p>`;
}
A.addCut = ({ k }) => {
  if (!ADD) return;
  ADD.cut = k && cutOf(k) ? k : '';
  ADD.cutG = 0;
  const q = $('#q');
  if (q && q.value) {
    q.value = '';
    ADD.q = '';
  }
  renderAddList();
  const body = $('#addBody');
  if (body) body.scrollTop = 0;
};
A.addCutG = ({ i }) => {
  if (!ADD) return;
  ADD.cutG = +i || 0;
  renderAddList();
};
A.addOther = async ({ k }) => {
  if (k === 'water') {
    await A.water({ n: 250 });
    return toast('250 ml of water added');
  }
  closeAll();
  (k === 'caf' ? A.caf : k === 'ex' ? A.addExercise : A.addWeight)();
};
A.undoLog = async () => {
  const l = lastLog;
  if (!l) return;
  lastLog = null;
  if (await removeEntries(l.date, l.ids)) {
    if (ADD) {
      ADD.added = ADD.added.filter(x => !l.ids.includes(x.id));
      addFoot();
    }
    toast('Removed');
  }
};
A.again = async ({ i }, el) => {
  const f = HOME.rows[+i];
  if (!f) return;
  el.disabled = true;
  await quickLog(f, mealNow());
};
/* One-off: count how often each remembered food was logged at each meal, from the diary so far. */
async function backfillUsage() {
  if (P.recV) return;
  try {
    const ds = await Store.list('days'),
      cnt = {};
    for (const d of ds)
      for (const e of d.e || []) {
        const k = (e.n + '|' + (e.b || '')).toLowerCase();
        (cnt[k] = cnt[k] || {})[e.m] = (cnt[k][e.m] || 0) + 1;
      }
    P.rec.forEach(r => {
      const c = cnt[(r.n + '|' + (r.b || '')).toLowerCase()];
      if (c) {
        r.ms = c;
        r.ct = Object.values(c).reduce((a, b) => a + b, 0);
      }
    });
    P.recV = 1;
    saveProfile();
    if (S.tab === 'today' && !isCoach() && !sheets.length) render();
  } catch (e) {}
}
