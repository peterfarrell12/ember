/* ---------- a recipe shared into Ember ----------
   A recipe page shared from another app (the iPhone and Android share sheets, the installed web app's share
   target, ?recipe= in the address) or pasted as a link ends on one screen: the page is read, every ingredient
   is matched to the food data with a weight, a serving is added up and set beside the figure the site itself
   gives, and the person saves it as a recipe, with a serving logged to a meal if they like. Words shared
   instead of a link are laid out as a recipe by Ember AI first.

   The rules (share.js has the sums):
   - every figure is from the food data, or marked Estimate where a food is not in it. The site's own figure is
     shown beside Ember's and never used in its place;
   - a line with nothing to count is listed as left out, never dropped silently;
   - the method is kept only in a person's own recipe book (FEATURES.recipeMethod), under the site's name with
     the link. It is never asked for when a coach saves a recipe for clients, because sending it on would be
     republishing the site's writing. No picture is ever taken from the site;
   - the method never goes to Ember AI. The ingredient lines do, to be turned into foods and weights. */
const RS_KEY = 'ember:share';
let RS = null,
  rsWaiting = false;

/* the server function that reads a page; the browser tests put a stand-in on window.__recipeRead */
const rsStandIn = () => /** @type {any} */ (window).__recipeRead;
const rsRead = (link, want) => (rsStandIn() ? rsStandIn()(link, want) : readRecipe(recipeAccess, link, want));
/* a coach can keep a shared recipe for themselves or put it in their Library */
const rsCoachSide = () => FEATURES.coach && (isCoach() || !!P.coachSetup);
const rsKeepMethod = () => FEATURES.recipeMethod !== false;

/* Something was shared: keep it until the app is ready for it (signed in, past the first run, nothing in the
   way), so that a share that opens the app cold, or arrives before sign-in, is not lost. */
function rsTake(got) {
  if (!got) return;
  LS.set(RS_KEY, { ...got, at: Date.now() });
  rsWaiting = true;
  rsDrain();
}
function rsDrain() {
  if (!rsWaiting) return;
  if (!S.ready || !P || !P.onboarded || !AI.ready || celeOpen || document.body.classList.contains('gate')) return;
  rsWaiting = false;
  const got = LS.get(RS_KEY);
  LS.del(RS_KEY);
  if (!got || Date.now() - (got.at || 0) > 864e5) return;
  // a person's profile or a chat, shared by a coach, goes to Sales (08vz-salesin.js)
  if (typeof slShareTake === 'function' && slShareTake(got)) return;
  if (!recipeLinkOn()) return toast('Sign in to bring a recipe into Ember.');
  closeAll();
  rsStart(got);
}
/* a share that came in the web app's address: read it once and take it out of the address */
(() => {
  const got = shareFromSearch(location.search);
  if (location.search && /[?&](recipe|share-url|share-text|share-title)=/.test(location.search))
    try {
      history.replaceState(null, '', location.pathname + searchWithoutShare(location.search) + location.hash);
    } catch (e) {}
  if (got) LS.set(RS_KEY, { ...got, at: Date.now() });
  rsWaiting = !!LS.get(RS_KEY);
})();
/* inside the phone app: ask the phone what was shared, when the app opens and each time it comes forward */
async function rsNative() {
  const got = shareIn(await sharedTake());
  if (got) rsTake(got);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) rsNative();
});
rsNative();
setInterval(rsDrain, 700);

/* ---------- where it goes, for a coach ---------- */
function rsStart(got, dest) {
  if (!dest && rsCoachSide()) {
    RS = { got };
    return openSheet(
      `${sh('Where should this recipe go?')}<div class="sheet-b stack" id="rsDest"><button class="say" data-act="rsDest" data-d="mine"><span class="say-i">${ic('book')}</span><span class="grow"><b>My own recipes</b><small>To cook and log yourself</small></span>${ic('chev-r')}</button><button class="say" data-act="rsDest" data-d="lib"><span class="say-i">${ic('send')}</span><span class="grow"><b>My Library, for clients</b><small>Opens in the recipe editor with the figures worked out, ready to send</small></span>${ic('chev-r')}</button></div>`,
    );
  }
  rsOpen(got, dest || 'mine');
}
A.rsDest = ({ d }) => {
  if (!RS || !RS.got) return;
  const got = RS.got;
  closeAll();
  if (d === 'lib' && !isCoach()) A.modeToggle();
  rsOpen(got, d === 'lib' ? 'lib' : 'mine');
};

/* ---------- paste a link ---------- */
function rsLinkSheet(dest) {
  if (!recipeLinkOn())
    return toast(
      dest === 'lib'
        ? 'Reading a recipe from a link needs you signed in, with Ember AI on.'
        : 'Sign in to bring a recipe in from a link.',
    );
  closeAll();
  RS = { dest };
  const canPaste = !!(navigator.clipboard && navigator.clipboard.readText);
  openSheet(
    `${sh('Recipe from a link')}<div class="sheet-b"><label class="f">Link to the recipe<div class="row" style="gap:8px"><input class="inp grow" id="rsUrl" type="url" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="Paste the web address">${canPaste ? `<button class="btn sm ghost" style="width:auto" data-act="rsPaste" type="button">Paste</button>` : ''}</div></label>
    <p class="small muted">Ember reads the ingredients from the page, matches each one to its food data and works out a serving for you to check.${dest === 'lib' ? ' The method stays on the site, with a link back to it, because it is theirs.' : rsKeepMethod() ? ' The method is kept with the recipe for you alone, with a link back to the site.' : ' The method stays on the site, with a link back to it.'}</p>${isNative() ? `<p class="small muted">You can also share a recipe page straight to Ember: tap Share in your browser and pick Ember.</p>` : ''}<p class="tiny muted">Counts as two of today's ${aiDaily()} AI requests: one for reading the page, one for matching the foods.</p></div>
    <div class="sheet-f"><button class="btn ember" data-act="rsLinkGo">${ic('link')} Read the recipe</button></div>`,
    true,
  );
  setTimeout(() => $('#rsUrl') && $('#rsUrl').focus(), 60);
}
A.rsPaste = async () => {
  try {
    const t = await navigator.clipboard.readText();
    if ($('#rsUrl') && t) $('#rsUrl').value = sharedLink(t) || t.trim().slice(0, 600);
  } catch (e) {
    toast('Nothing could be pasted. Hold the box and choose Paste.');
  }
};
A.rsLinkGo = () => {
  const typed = ($('#rsUrl').value || '').trim();
  if (typed.length < 4) return toast('Paste the link first.');
  const got = shareIn({ url: /^https?:\/\//i.test(typed) ? typed : 'https://' + typed });
  if (!got) return toast('That does not look like a web address. Paste the link to the recipe page.');
  const dest = (RS && RS.dest) || 'mine',
    meal = RS && RS.meal;
  closeAll();
  rsOpen(got, dest);
  if (meal && RS) RS.meal = meal;
};
A.newRecipeLink = () => rsLinkSheet('mine');
/* from the Add sheet: the same link sheet, with a serving going to the meal that was being added to */
A.addRecipeLink = () => {
  const meal = ADD && ADD.meal;
  rsLinkSheet('mine');
  if (RS && meal) RS.meal = meal;
};

/* ---------- read and match ---------- */
function rsOpen(got, dest) {
  const link = got.kind === 'link' ? got.link : '';
  RS = {
    got,
    dest,
    link,
    site: link ? siteOf(link) : '',
    name: '',
    sv: 2,
    svSaid: false,
    mins: 0,
    lines: [],
    items: [],
    skipped: [],
    said: null,
    steps: [],
    how: true,
    by: 'data',
    meal: mealNow(),
  };
  openSheet(
    `${sh(RS.site ? 'Recipe from ' + RS.site : 'Recipe you shared')}<div class="sheet-b" id="rsBody"></div><div class="sheet-f stack hide" id="rsFoot" style="gap:8px"></div>`,
    true,
  );
  SEG.rsMeal = v => RS && (RS.meal = v);
  rsRun();
}
const rsBusy = msg => {
  const b = $('#rsBody');
  if (b) b.innerHTML = `<div class="busy"><div class="spinner"></div>${esc(msg)}</div>`;
};
const rsFail = (msg, retry) => {
  const b = $('#rsBody');
  if (!b) return;
  $('#rsFoot').classList.add('hide');
  b.innerHTML = `<div class="banner">${ic('label')}<span>${esc(msg)}</span></div><div class="stack" style="gap:8px">${retry ? `<button class="btn" data-act="rsAgain">Try again</button>` : ''}<button class="btn ghost" data-act="rsBySay">${ic('mic')} Describe the ingredients instead</button></div>`;
};
A.rsAgain = () => RS && RS.got && rsRun();
A.rsBySay = () => {
  const dest = RS && RS.dest;
  closeAll();
  if (dest === 'lib') return A.ktNew({ kind: 'recipe' });
  A.newRecipe();
  reDescribe('');
};
async function rsRun() {
  const me = RS,
    here = () => RS === me && !!$('#rsBody');
  const wantSteps = me.dest === 'mine' && rsKeepMethod();
  let r = null;
  rsBusy(me.link ? 'Reading the recipe on ' + me.site : 'Reading what you shared');
  try {
    if (me.link) {
      // an iPhone sharing from Safari hands over the page's own recipe data: nothing to fetch
      const local = me.got.ld ? recipeFromShared(me.got.ld, { steps: wantSteps }) : null;
      r = local ? { found: true, ...local, site: me.site } : await rsRead(me.link, { steps: wantSteps, text: true });
    } else r = { found: false, text: me.got.text };
    if (!here()) return;
    if (!r.found && r.text) {
      // no recipe data on the page: Ember AI finds the recipe in its words
      rsBusy('Finding the recipe in the words');
      const a = await AI.sample.json(
        ['recipe_from_page', { text: ((r.title ? r.title + '\n' : '') + r.text).slice(0, 12000) }],
        { modelTier: 'default', cache: false },
      );
      if (!here()) return;
      const ing = (a && a.found !== false && Array.isArray(a.ingredients) ? a.ingredients : [])
        .map(x => String(x || '').trim())
        .filter(Boolean)
        .slice(0, 60);
      r =
        ing.length >= 2
          ? {
              found: true,
              name: String(a.name || r.title || '').slice(0, 80),
              servings: num(a.servings) >= 1 && num(a.servings) <= 100 ? Math.round(num(a.servings)) : null,
              mins: num(a.minutes) >= 1 && num(a.minutes) <= 2880 ? Math.round(num(a.minutes)) : 0,
              ingredients: ing,
              steps: wantSteps && Array.isArray(a.steps) ? a.steps : [],
              site: me.site,
            }
          : { found: false };
      me.by = 'ai';
    }
  } catch (e) {
    if (!here()) return;
    const code = e && e.code;
    return rsFail(
      RL_WHY[code] ||
        (AI_MSG[code] ? aiError(e) : 'Could not reach Ember just now. Check your connection and try again.'),
      code !== 'not_a_link' && code !== 'page_refused',
    );
  }
  if (!r.found)
    return rsFail(
      me.link
        ? 'No recipe was found on that page. Some sites keep theirs behind a sign-in, or in a video. You can still describe the ingredients.'
        : 'No recipe was found in what you shared. You can still describe the ingredients.',
      false,
    );
  me.name = String(r.name || '').slice(0, 60);
  me.svSaid = !!r.servings;
  me.sv = r.servings || 2;
  me.mins = r.mins || 0;
  me.lines = r.ingredients.map(x => String(x).slice(0, 200));
  me.said = r.nutrition || null;
  me.steps = wantSteps ? (Array.isArray(r.steps) ? r.steps : []) : [];
  if (r.site) me.site = r.site;
  await rsMatch(me);
}
/* every line to a food and a weight (Ember AI), then each food looked up in the food data as a typed meal is */
async function rsMatch(me) {
  const here = () => RS === me && !!$('#rsBody');
  rsBusy(`Matching ${me.lines.length} ingredients to Ember's food data`);
  try {
    await ensureDB();
    const raw = await AI.sample.json(
      [
        'recipe_items',
        {
          lines: numberedLines(me.lines),
          serves: me.svSaid ? 'serves ' + me.sv : 'does not say how many it serves',
        },
      ],
      { modelTier: 'default', cache: false },
    );
    const list = asItems(raw).filter(x => x && typeof x === 'object' && x.name);
    const lineOf = x => {
      const n = Math.round(num(x && x.line));
      return n >= 1 && n <= me.lines.length ? n - 1 : -1;
    };
    // an optional line ("basmati rice, to serve") is kept, weighed for one serving. With no amount it is matched
    // at a stand-in weight and then given the food's own portion, never a weight made up for it
    const opts = list.map(x => {
      const opt = x.optional === true || x.optional === 'true';
      const said = x.grams == null || x.grams === '' || !(num(x.grams) > 0) ? null : num(x.grams);
      x.meal = '';
      if (opt && said == null) x.grams = 100;
      return opt ? { said } : null;
    });
    const items = list.length ? await matchAll(list) : [];
    if (!here()) return;
    // matchAll keeps the order and drops nothing with a weight, so each match is beside the line it came from
    const aligned = items.length === list.length;
    items.forEach((it, i) => {
      it.line = aligned ? lineOf(list[i]) : -1;
      const o = aligned && opts[i];
      if (o) {
        it.opt = true;
        it.g = optGrams(o.said, me.sv, it.food);
      }
    });
    const used = new Set(items.map(it => it.line));
    const skipped = (raw && Array.isArray(raw.skipped) ? raw.skipped : [])
      .map(s => ({ line: lineOf(s), why: String((s && s.why) || '').slice(0, 60) }))
      .filter(s => s.line >= 0 && !used.has(s.line));
    const told = new Set(skipped.map(s => s.line));
    me.lines.forEach((_, i) => {
      if (!used.has(i) && !told.has(i)) skipped.push({ line: i, why: 'not matched to a food' });
    });
    if (!items.length) throw { code: 'none' };
    me.items = items;
    me.skipped = skipped.sort((a, b) => a.line - b.line);
  } catch (e) {
    if (!here()) return;
    return rsFail(
      e && e.code === 'none' ? 'None of the ingredients could be matched. Describe them instead.' : aiError(e),
      !(e && e.code === 'none'),
    );
  }
  rsDraw();
}

/* ---------- check ---------- */
const rsSaved = () => RS.items.filter(it => it.g > 0).map(it => ingSaved(it));
const rsTotals = () => recipeTotals({ items: rsSaved() });
function rsPerHtml() {
  const t = rsTotals(),
    sv = RS.sv || 1,
    k = t.k / sv,
    gap = siteGap(k, RS.said);
  let note = '';
  if (gap) {
    const said = [
      fmt(gap.site) + ' kcal',
      RS.said.p != null ? r0(RS.said.p) + ' g protein' : '',
      RS.said.c != null ? r0(RS.said.c) + ' g carbs' : '',
      RS.said.f != null ? r0(RS.said.f) + ' g fat' : '',
    ]
      .filter(Boolean)
      .join(', ');
    if (gap.far) {
      const look = suspects(
        RS.items.map(it => {
          const p = portion(it.food, it.g);
          return { k: p.k, f: p.f, g: p.g, est: it.food.src === 'AI' };
        }),
      ).map(i => RS.items[i].food.n);
      note = `<div class="banner" id="rsGap">${ic('label')}<span>${esc(RS.site || 'The site')} says a serving is ${esc(said)}. Ember's figure is ${fmt(Math.abs(gap.diff))} kcal ${gap.diff > 0 ? 'higher' : 'lower'}. Check how many it serves${look.length ? ' and the amount of ' + esc(look.join(' and ')) : ''}.</span></div>`;
    } else
      note = `<p class="small muted" id="rsGap" style="margin-top:8px">${esc(RS.site || 'The site')} says ${esc(said)} a serving. Ember's figure, from its own food data, is within ${Math.max(gap.pct, 1)}% of that.</p>`;
  }
  const plus = withWords(k, rsSaved());
  return `<h2>A serving</h2><div class="row" style="align-items:baseline;gap:8px;margin-top:8px"><span class="num bigk" id="rsK">${fmt(k)}</span><span class="muted">kcal${plus ? `, <span id="rsWith">${esc(plus)}</span>` : ''}</span></div><div class="grid3 small" style="margin-top:8px"><span><b>${r1(t.p / sv)} g</b> protein</span><span><b>${r1(t.c / sv)} g</b> carbs</span><span><b>${r1(t.f / sv)} g</b> fat</span></div>${note}${RS.by === 'fridge' ? airFitHtml(k, t.p / sv) : RS.svSaid ? '' : `<p class="small muted" style="margin-top:8px">${RS.link ? 'The page does' : 'What you shared does'} not say how many it serves. Set it above.</p>`}`;
}
function rsDraw() {
  const b = $('#rsBody');
  if (!b || !RS) return;
  const anyEst = RS.items.some(i => i.food.src === 'AI'),
    lib = RS.dest === 'lib',
    steps = RS.steps.length;
  b.innerHTML = `${RS.by === 'fridge' ? airBanner() : ''}${RS.by === 'draft' ? `<div class="banner" id="rsByDraft">${ic('spark')}<span>Written by Ember AI from what you asked for, and each ingredient matched to Ember's food data. Check the amounts; the method opens in the recipe editor.</span></div>` : ''}${RS.by === 'ai' ? `<div class="banner" id="rsByAi">${ic('spark')}<span>This page does not publish its recipe in a form Ember can read directly, so Ember AI read it from the page's words. Check it against the ${RS.link ? 'page' : 'original'}.</span></div>` : ''}
    <label class="f">Name<input class="inp" id="rsName" maxlength="60" value="${esc(RS.name)}" autocomplete="off" data-on="rsName" placeholder="Chicken curry"></label>
    <div class="grid2"><label class="f">Servings it makes<input class="inp" id="rsSv" inputmode="decimal" value="${RS.sv}" data-on="rsSv"></label><label class="f">Minutes to make<input class="inp" id="rsMin" inputmode="numeric" value="${RS.mins || ''}" placeholder="Optional" data-on="rsMin"></label></div>
    <section class="card" id="rsPer">${rsPerHtml()}</section>
    <div class="card" style="padding:4px 14px" id="rsItems">${
      RS.items.length
        ? ingGroups(
            RS.items,
            (it, i) =>
              `<div class="rev${it.opt ? ' opt' : ''}"><div style="min-width:0"><div class="ell" style="font-weight:600">${esc(it.food.n)}</div>${it.food.b ? `<div class="small muted ell">${esc(it.food.b)}</div>` : ''}<div class="small muted row" style="gap:6px">${srcBadge(it.food.src)}<span class="tn" id="rsK${i}">${it.g > 0 ? fmt((it.food.k * it.g) / 100) + ' kcal' : 'Set an amount'}</span></div>${it.line >= 0 ? `<div class="tiny muted rs-line">${RS.by === 'fridge' ? airTag(it) : ''}${esc(RS.lines[it.line])}</div>` : ''}<div class="row" style="gap:14px;margin-top:3px;flex-wrap:wrap"><button class="link" style="font-size:13px" data-act="rsAmt" data-i="${i}">Amount and unit</button><button class="link" style="font-size:13px" data-act="rsSwap" data-i="${i}">Swap food</button><button class="link" style="font-size:13px" data-act="rsOpt" data-i="${i}">${it.opt ? 'Put in the recipe' : 'Make optional'}</button></div></div>
      <label class="f" style="font-size:10px">${isLiquid(it.food) ? 'ml' : 'grams'}${it.opt ? ' a serving' : ''}<input class="inp" inputmode="decimal" value="${it.g || ''}" data-on="rsG" data-i="${i}" aria-label="Amount of ${esc(it.food.n)}${it.opt ? ' for one serving' : ''}"></label><button class="icon-btn" data-act="rsDel" data-i="${i}" aria-label="Remove ${esc(it.food.n)}">${ic('x')}</button></div>`,
          )
        : '<p class="empty" style="padding:12px 0">No ingredients left.</p>'
    }<button class="addline" data-act="rsAdd">${ic('plus')} Add an ingredient</button></div>
    ${RS.by === 'fridge' ? airNeedHtml() : ''}
    ${RS.items.some(it => it.opt) ? `<p class="small muted" id="rsOptNote">Optional parts are weighed for one serving${RS.items.some(it => it.opt && it.food.id && it.food.ports && it.food.ports.length) ? ", at a standard portion from Ember's food data where the recipe gives no amount" : ''}. They are not in a serving's own figure: ${lib ? 'your client ticks them in' : 'you tick them in'} when logging.</p>` : ''}
    ${anyEst ? `<div class="banner">${ic('spark')}<span>Items marked Estimate were not found in the food data, so their figures are Ember AI's estimate. Tap Swap food to pick a measured one instead.</span></div>` : ''}
    ${
      RS.skipped.length
        ? `<div class="card" id="rsSkip"><h2>Left out</h2><p class="small muted">Nothing was counted for these lines.</p>${RS.skipped.map((s, i) => `<div class="entry" style="grid-template-columns:1fr auto;align-items:center;cursor:default"><span class="n" style="font-weight:500">${esc(RS.lines[s.line])}</span><button class="btn sm ghost" style="width:auto" data-act="rsAdd" data-s="${i}">Add</button><span class="s">${esc(s.why)}</span></div>`).join('')}</div>`
        : ''
    }
    ${
      steps
        ? `<div class="card" id="rsHow"><div class="between"><h2>Method</h2><button class="link" data-act="rsHow">${RS.how ? 'Do not keep it' : 'Keep it'}</button></div>${RS.how ? `<ol class="rs-steps">${RS.steps.map(s => `<li>${esc(String(s).replace(/^(step\s*)?\d+[.):]\s*/i, ''))}</li>`).join('')}</ol><p class="tiny muted">${RS.by === 'fridge' ? 'Written by Ember AI. ' : RS.site ? 'Written by ' + esc(RS.site) + '. ' : ''}Kept with this recipe for you alone: it is not shared with a coach or anyone else.</p>` : `<p class="small muted">The method will stay on the site, with a link back to it.</p>`}</div>`
        : ''
    }
    <p class="tiny muted" id="rsFrom">${RS.by === 'fridge' ? 'Drafted by Ember AI, not saved. Saved, it goes in your own recipes and nowhere else.' : RS.by === 'draft' ? 'Drafted by Ember AI, not saved. Nothing reaches a client until you assign it.' : RS.link ? `Ingredients read from <a class="link" href="${esc(RS.link)}" target="_blank" rel="noopener noreferrer">${esc(RS.site)}</a> and matched to Ember's food data.${lib ? ' The method stays on the site because it is theirs: write your own under Method if you want one.' : !steps ? ' The method is on the site.' : ''} No picture is copied.` : "Ingredients read from what you shared and matched to Ember's food data."}</p>`;
  const f = $('#rsFoot');
  f.classList.remove('hide');
  f.innerHTML = lib
    ? `<button class="btn ember" data-act="rsLib" id="rsLib">Open in the recipe editor</button>`
    : `${segHtml('rsMeal', Object.entries(MEALS), RS.meal)}${rsWithHtml()}<div class="row" style="gap:8px"><button class="btn ember" data-act="rsSave" data-log="1" id="rsLog">Save and log a serving</button><button class="btn ghost" style="width:auto" data-act="rsSave" id="rsSave">Save recipe</button></div>`;
}
const rsPerDraw = () => $('#rsPer') && ($('#rsPer').innerHTML = rsPerHtml());
/* logging a serving: each optional part is ticked in, or left out */
function rsWithHtml() {
  const os = RS.items.map((it, i) => [it, i]).filter(([it]) => it.opt && it.g > 0);
  if (!os.length) return '';
  RS.with = RS.with || {};
  return `<div class="chips" id="rsWithPick">${os.map(([it, i]) => `<button class="chip-b" data-act="rsWith" data-i="${i}" aria-pressed="${!!RS.with[i]}">With ${esc(optName(it.food.n))}</button>`).join('')}</div>`;
}
A.rsWith = ({ i }, el) => {
  RS.with = RS.with || {};
  RS.with[i] = !RS.with[i];
  el.setAttribute('aria-pressed', String(RS.with[i]));
};
A.rsOpt = ({ i }) => {
  const it = RS.items[+i];
  it.opt = !it.opt;
  if (it.g > 0) it.g = optMove(it.g, RS.sv, it.opt);
  else if (it.opt) it.g = optPortion(it.food);
  if (RS.with) delete RS.with[i];
  rsDraw();
};
I.rsName = el => (RS.name = el.value);
I.rsMin = el => (RS.mins = clamp(Math.round(num(el.value)), 0, 2880));
I.rsSv = el => {
  RS.sv = Math.max(0.25, num(el.value, 1));
  RS.svSaid = true;
  rsPerDraw();
};
I.rsG = el => {
  const it = RS.items[+el.dataset.i];
  it.g = Math.max(0, num(el.value));
  $('#rsK' + el.dataset.i).textContent = it.g > 0 ? fmt((it.food.k * it.g) / 100) + ' kcal' : 'Set an amount';
  rsPerDraw();
};
A.rsDel = ({ i }) => {
  RS.items.splice(+i, 1);
  RS.with = {};
  rsDraw();
};
A.rsAmt = ({ i }) => {
  const it = RS.items[+i];
  openFood(it.food, {
    grams: it.g,
    depth: sheets.length,
    pick: (food, g) => {
      it.g = g;
      rsDraw();
    },
  });
};
A.rsSwap = ({ i }) => {
  const it = RS.items[+i];
  openAdd({
    title: 'Swap food',
    q: it.said || it.food.n,
    pick: (food, g) => {
      it.food = food;
      it.g = g;
      rsDraw();
    },
  });
};
/* add an ingredient: from nothing, or for a line that was left out */
A.rsAdd = ({ s }) => {
  const sk = s != null ? RS.skipped[+s] : null;
  openAdd({
    title: 'Add an ingredient',
    q: sk
      ? RS.lines[sk.line]
          .replace(/\([^)]*\)/g, ' ')
          .replace(/^[\d\s./½¼¾-]+(g|kg|ml|l|tsp|tbsp|cups?|oz|lb)?\b/i, '')
          .split(',')[0]
          .trim()
          .slice(0, 40)
      : '',
    pick: (food, g) => {
      RS.items.push({ food, g, line: sk ? sk.line : -1, amount: '', said: food.n });
      if (sk) RS.skipped = RS.skipped.filter(x => x !== sk);
      rsDraw();
    },
  });
};
A.rsHow = () => {
  RS.how = !RS.how;
  rsDraw();
};

/* ---------- save ---------- */
A.rsSave = async ({ log }) => {
  const name = RS.name.trim(),
    items = RS.items.filter(it => it.g > 0);
  if (!name) return (toast('Give the recipe a name.'), $('#rsName') && $('#rsName').focus());
  if (!items.length) return toast('Add at least one ingredient.');
  const how = RS.how && RS.steps.length && rsKeepMethod() ? methodText(RS.steps) : '';
  const r = {
    id: newId(),
    n: name,
    sv: Math.max(0.25, num(RS.sv, 1)),
    items: items.map(it => ingSaved(it)),
    ...(RS.site ? { from: RS.site } : {}),
    ...(RS.link ? { url: RS.link } : {}),
    ...(RS.mins ? { mins: RS.mins } : {}),
    ...(how ? { how, howBy: RS.by === 'fridge' ? 'Ember AI' : RS.site || 'what you shared' } : {}),
  };
  const meal = RS.meal,
    withs = RS.items.filter((it, i) => it.opt && it.g > 0 && RS.with && RS.with[i]);
  if (!items.some(it => !it.opt)) return toast('Add at least one ingredient that is not optional.');
  S.recipes[r.id] = clone(r);
  Store.put('recipes', r.id, r);
  RS = null;
  closeAll();
  checkAch();
  if (log) {
    const food = recipeFood(r),
      g = food.ports[0][1];
    // an optional part ticked in is its own line, at its portion
    await logEntries([
      { ...portion(food, g), m: meal, u: '1 serving' },
      ...withs.map(it => ({ ...portion(it.food, it.g), m: meal, u: '' })),
    ]);
    remember(food, 1, 'serving', meal);
    toast('Recipe saved, and a serving logged to ' + String(MEALS[meal]).toLowerCase() + '.', 'good');
  } else grant(15, 0, null, 'Recipe saved');
  saveProfile();
  render();
  flushCele();
};
/* a coach: into the Library's recipe editor with the figures in place. The method is never brought. */
A.rsLib = () => {
  const name = RS.name.trim(),
    items = RS.items.filter(it => it.g > 0);
  if (!items.length) return toast('Add at least one ingredient.');
  const it = {
    id: '',
    kind: 'recipe',
    title: name.slice(0, 80),
    body: {
      sv: Math.max(0.25, num(RS.sv, 1)),
      ...(RS.mins ? { mins: RS.mins } : {}),
      items: items.map(x => ktIng(ingSaved(x))),
      // a site's method stays on the site; one Ember AI wrote for the coach (08vu-libask.js) is theirs to change
      steps: RS.by === 'draft' ? (RS.dsteps || []).slice() : [],
      tags: [],
      ...(RS.site ? { from: RS.site } : {}),
      ...(RS.link ? { url: RS.link } : {}),
    },
    to_all: false,
  };
  RS = null;
  closeAll();
  ktRecipeEditor(it);
  toast('Check it over, then save. It is sent to nobody until you choose who gets it.', 'good');
};
