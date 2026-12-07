/* ---------- one ingredient of a recipe, opened ----------
   The same sheet wherever a recipe is put together: the "Check and save" screen after a link, a coach's
   Library recipe, and a person's own recipe book. Tapping an ingredient opens it: change how much (in grams or
   in the food's own portions), swap it for another food from the food list, move it in or out of Optional, or
   remove it. The figures are the food's own and follow the amount, so a figure from the food tables stays one.

   An ingredient is handed in as { food, g, opt } with the food's figures per 100 g, and `done` is given the
   same shape back, or null when it was removed. A line a coach typed that carries no figures has no food: it
   can be renamed, made optional or removed, and is worked out with the rest of the typed lines. */
let ING = null;

/* a saved ingredient (figures for its own weight) as a food with figures per 100 g, so it can be weighed again */
function ingFood(x) {
  if (!x || x.k == null || !(x.g > 0)) return null;
  const m = 100 / x.g,
    v = k => (x[k] == null ? 0 : x[k] * m);
  return {
    id: x.fid || '',
    n: x.n,
    b: x.b || '',
    k: r1(v('k')),
    p: r1(v('p')),
    c: r1(v('c')),
    f: r1(v('f')),
    fi: r1(v('fi')),
    su: r1(v('su')),
    sf: r1(v('sf')),
    na: r0(v('na')),
    src: x.src || 'Q',
    ports: Array.isArray(x.ports) ? x.ports : [],
    ...(x.mi ? { mi: scaleMicros(x.mi, m) } : {}),
    ...(x.nog ? { nog: true } : {}),
    ...(x.liq != null ? { liq: !!x.liq } : {}),
  };
}
/* and back: the food weighed at g, marked optional where it is */
const ingSaved = ({ food, g, opt }) => ({ ...portion(food, g), ...(opt ? { opt: 1 } : {}) });

/**
 * Open one ingredient.
 * @param {{ food: any, g: number, opt?: boolean, n?: string }} ing
 * @param {(next: { food: any, g: number, opt: boolean, n?: string } | null) => void} done
 * @param {{ sv?: number, who?: string }} [o] servings the recipe makes; `who` names whoever chooses an optional part
 */
function ingOpen(ing, done, o = {}) {
  ING = {
    food: ing.food,
    g: ing.g || 0,
    opt: !!ing.opt,
    n: ing.n || (ing.food && ing.food.n) || '',
    done,
    sv: o.sv || 1,
    who: o.who || 'you',
  };
  openSheet(
    `${sh(ING.food ? ING.food.n : ING.n || 'Ingredient')}<div class="sheet-b stack" id="ingBody"></div><div class="sheet-f row" style="gap:8px"><button class="btn ghost" style="width:auto" data-act="ingDel" id="ingDel">${ic('trash')} Remove</button><button class="btn" data-act="ingDone" id="ingDone">Done</button></div>`,
  );
  ingDraw();
}
function ingDraw() {
  const b = $('#ingBody');
  if (!b || !ING) return;
  const f = ING.food,
    unit = f && isLiquid(f) ? 'ml' : 'g',
    k = f ? (f.k * ING.g) / 100 : 0,
    p = f ? (f.p * ING.g) / 100 : 0;
  const amount = f
    ? `<div class="card stack" style="gap:8px" id="ingAmt"><div class="between"><span class="row small muted" style="gap:6px">${srcBadge(f.src)}<span>${esc([f.b, (SRC[f.src] || SRC.Q)[2]].filter(Boolean).join(' · '))}</span></span></div>
        <div class="between" style="align-items:flex-end;gap:12px"><label class="f grow" style="margin:0">${ING.opt ? 'For one serving' : 'For the whole recipe'}, ${unit}<input class="inp" id="ingG" inputmode="decimal" value="${ING.g || ''}" data-on="ingG" placeholder="${ING.opt ? 'How much with a serving' : 'How much'}"></label><button class="btn sm ghost" style="width:auto" data-act="ingAmt">In portions</button></div>
        <p class="small tn" id="ingK">${ING.g > 0 ? `${fmt(k)} kcal · ${r1(p)} g protein` : 'Set an amount: nothing is counted until it has one.'}</p>
        ${
          (f.ports || []).length
            ? `<div class="chips">${f.ports
                .slice(0, 4)
                .map(
                  ([l, g]) =>
                    `<button class="chip-b" data-act="ingPort" data-g="${g}" aria-pressed="${Math.abs(g - ING.g) < 0.5}">${esc(l)} · ${fmt(g)} ${unit}</button>`,
                )
                .join('')}</div>`
            : ''
        }</div>`
    : `<label class="f">Ingredient<input class="inp" id="ingN" maxlength="80" value="${esc(ING.n)}" data-on="ingN"></label><p class="small muted">This line has no figures yet. Use "Work out the nutrition" under the ingredients, or swap it for a food from the list.</p>`;
  b.innerHTML = `${amount}
    <button class="say" data-act="ingSwap" id="ingSwap"><span class="say-i">${ic('search')}</span><span class="grow"><b>${f ? 'Swap for another food' : 'Pick it from the food list'}</b><small>From Ember's food data, at the same amount</small></span>${ic('chev-r')}</button>
    <button class="chk" data-act="ingOpt" id="ingOpt" aria-pressed="${ING.opt}"><span class="tb"></span><span>Optional<small class="muted" style="display:block;font-weight:400">Kept out of a serving's own figure, weighed for one serving, and ${ING.who === 'you' ? 'you tick it in' : esc(ING.who) + ' tick it in'} when logging</small></span></button>`;
}
I.ingG = el => {
  ING.g = Math.max(0, num(el.value));
  const f = ING.food;
  $('#ingK').textContent =
    ING.g > 0
      ? `${fmt((f.k * ING.g) / 100)} kcal · ${r1((f.p * ING.g) / 100)} g protein`
      : 'Set an amount: nothing is counted until it has one.';
};
I.ingN = el => (ING.n = el.value.slice(0, 80));
A.ingPort = ({ g }) => {
  ING.g = num(g);
  ingDraw();
};
/* the food's own sheet, with its units and portions, giving back a weight */
A.ingAmt = () =>
  openFood(ING.food, {
    grams: ING.g || undefined,
    depth: sheets.length,
    pick: (food, g) => {
      ING.food = food;
      ING.g = g;
      ingDraw();
    },
  });
A.ingSwap = () =>
  openAdd({
    title: 'Swap food',
    raw: true,
    q: ((ING.food && ING.food.n) || ING.n || '').split(',')[0].slice(0, 40),
    pick: (food, g) => {
      // the same amount where there was one, so a swap changes the food and not how much of it
      ING.g = ING.g > 0 ? ING.g : g;
      ING.food = food;
      const h = $('#ingBody') && $('#ingBody').parentElement.querySelector('.sheet-h h3');
      if (h) h.textContent = food.n;
      ingDraw();
    },
  });
A.ingOpt = () => {
  ING.opt = !ING.opt;
  if (ING.g > 0) ING.g = optMove(ING.g, ING.sv, ING.opt);
  else if (ING.opt && ING.food) ING.g = optPortion(ING.food);
  ingDraw();
};
A.ingDel = () => {
  const done = ING.done;
  ING = null;
  closeSheet();
  done(null);
};
A.ingDone = () => {
  const { food, g, opt, n, done } = ING;
  if (!food && !String(n).trim()) return toast('Give the ingredient a name, or remove it.');
  ING = null;
  closeSheet();
  done({ food, g, opt, n: String(n).trim() });
};

/* the rows of a recipe's ingredients: those in it, then Optional with what each adds to a serving */
function ingGroups(items, row) {
  const main = [],
    opt = [];
  items.forEach((x, i) => (x.opt ? opt : main).push(row(x, i)));
  return `${main.join('') || '<p class="small muted">None yet.</p>'}${opt.length ? `<div class="grp ing-opt">Optional, for one serving</div>${opt.join('')}` : ''}`;
}
