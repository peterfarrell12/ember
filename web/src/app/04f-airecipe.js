/* ---------- recipes from what you have (Cillian's feedback P5, December 2026) ----------
   A person says what is in the fridge and the cupboard, picks the meal and how many it is for, and Ember AI writes
   one recipe sized to a fair share of what is left today, built around what they have, with anything to buy
   marked. The lines then go through the same reading a recipe from a link does (recipe_items and matchAll, the
   check screen in 04d-share.js with RS.by = 'fridge'), so every figure is from Ember's food data or marked
   Estimate. The person checks it, saves it to their own recipes (with Ember AI's method, kept for them alone)
   and can log a serving; what they would need goes to their shopping list where there is one, else is copied.

   The rules (airecipe.js has the sums): only the person's own words, the foods they do not eat, the meal, the
   servings and two figures (calories and protein for a serving) go to Ember AI; never anything a watch sent, and
   nothing else from the diary. It is two of the day's requests: one to write it, one to match the foods.
   Nothing is saved or logged until the person says so. */
const AIR_KEY = 'ember:airHave'; // what they said they have, on this device, so the next time starts from it
let AIR = null;

A.airOpen = () => {
  if (!AI.sample) return toast('This needs Ember AI, which is not available in this view.');
  const l = leftNow();
  AIR = { meal: mealNow(), sv: 1, shop: 'yes', seen: [] };
  openSheet(
    `${sh('Cook from what you have')}<div class="sheet-b" id="airSheet"><div class="card"><div class="two"><div><div class="num" style="font-size:30px">${fmt(l.k)}</div><span class="muted small">kcal left today</span></div><div><div class="num" style="font-size:30px">${l.p} g</div><span class="muted small">protein to go</span></div></div></div>
    <label class="f" for="airHave">What have you got?</label><div class="pt-box big"><textarea class="inp" id="airHave" rows="3" placeholder="Chicken thighs, half a bag of spinach, eggs, a tin of chickpeas, feta" aria-label="What have you got?" autocomplete="off" maxlength="${AIR_HAVE_MAX}">${esc(LS.get(AIR_KEY) || '')}</textarea>${ptMic('#airHave')}</div>
    <div><div class="tiny muted" style="font-weight:700;margin-bottom:6px">For</div>${segHtml('airMeal', Object.entries(MEALS), AIR.meal)}</div>
    <div class="grid2"><div><div class="tiny muted" style="font-weight:700;margin-bottom:6px">Servings</div>${segHtml(
      'airSv',
      AIR_SERVINGS.map(n => [n, String(n)]),
      AIR.sv,
    )}</div><div><div class="tiny muted" style="font-weight:700;margin-bottom:6px">Shopping</div>${segHtml(
      'airShop',
      [
        ['yes', 'A few things'],
        ['no', 'None'],
      ],
      AIR.shop,
    )}</div></div>
    <p class="small muted" id="airBud"></p>
    <label class="f">Fancy anything?<input class="inp" id="airWant" placeholder="Something spicy, ready in 20 minutes" autocomplete="off" maxlength="${AIR_WANT_MAX}"></label>
    <label class="f">Leave out<input class="inp" id="airAvoid" value="${esc(P.avoid || '')}" placeholder="Mushrooms, coriander" autocomplete="off" data-on="idAvoid"></label>
    <p class="tiny muted">Counts as two of today's ${aiDaily()} Ember AI requests: one to write it, one to match the foods. Ember AI is told what you have, the meal and the size of a serving, and nothing else from your diary.</p></div>
    <div class="sheet-f"><button class="btn ember" data-act="airGo" id="airGo">${ic('spark')} Cook me something</button></div>`,
    true,
  );
  SEG.airMeal = v => {
    AIR.meal = v;
    airBudLine();
  };
  SEG.airSv = v => (AIR.sv = +v || 1);
  SEG.airShop = v => (AIR.shop = v === 'no' ? 'no' : 'yes');
  airBudLine();
};
const airBud = meal => airBudget(leftNow(), P.t.k, meal);
function airBudLine() {
  const el = $('#airBud');
  if (!el || !AIR) return;
  const b = airBud(AIR.meal);
  el.innerHTML = b.none
    ? `You have used today's calories, so a serving will be as light as it can be: about <b class="tn">${fmt(b.k)} kcal</b>.`
    : `A serving: about <b class="tn">${fmt(b.k)} kcal</b> with <b class="tn">${b.p} g</b> protein${b.capped ? ', which is what you have left' : `, a fair share of today for ${esc(String(MEALS[AIR.meal]).toLowerCase())}`}.`;
}
A.airGo = () => {
  const have = String(($('#airHave') || {}).value || '')
    .trim()
    .slice(0, AIR_HAVE_MAX);
  if (have.length < 3) return (toast('Say what you have first.'), $('#airHave') && $('#airHave').focus());
  LS.set(AIR_KEY, have);
  AIR.have = have;
  AIR.want = String(($('#airWant') || {}).value || '')
    .trim()
    .slice(0, AIR_WANT_MAX);
  AIR.bud = airBud(AIR.meal);
  airStart();
};
/* the check screen a recipe from a link opens on (04d-share.js), with Ember AI writing the recipe first */
function airStart() {
  closeAll();
  RS = {
    got: { kind: 'fridge' },
    dest: 'mine',
    link: '',
    site: '',
    name: '',
    sv: AIR.sv,
    svSaid: true,
    mins: 0,
    lines: [],
    have: [],
    items: [],
    skipped: [],
    said: null,
    steps: [],
    dsteps: [],
    how: true,
    by: 'fridge',
    meal: AIR.meal,
    why: '',
  };
  openSheet(
    `${sh('From what you have')}<div class="sheet-b" id="rsBody"></div><div class="sheet-f stack hide" id="rsFoot" style="gap:8px"></div>`,
    true,
  );
  SEG.rsMeal = v => RS && (RS.meal = v);
  airRun();
}
async function airRun() {
  const me = RS,
    here = () => RS === me && !!$('#rsBody');
  rsBusy('Ember AI is working out what to cook');
  let r = null;
  try {
    const raw = await AI.sample.json(
      [
        'fridge_recipe',
        {
          have: AIR.have,
          meal: String(MEALS[AIR.meal] || 'a meal').toLowerCase(),
          kcal: String(AIR.bud.k),
          protein: String(AIR.bud.p),
          servings: String(AIR.sv),
          shop: AIR.shop,
          want: AIR.want || '',
          avoid: String(P.avoid || '').slice(0, 200),
          seen: AIR.seen.slice(-6).join('; '),
        },
      ],
      { modelTier: 'default', cache: false },
    );
    r = fridgeIn(raw);
  } catch (e) {
    if (here()) rsFail(aiError(e), true);
    return;
  }
  if (!here()) return;
  if (!r.found)
    return rsFail(
      r.why ||
        'Ember AI could not make a recipe from that. Name a few foods you have, for example “eggs, spinach, feta”.',
      false,
    );
  if (r.name) AIR.seen.push(r.name);
  me.name = r.name;
  me.why = r.why;
  me.sv = r.servings || AIR.sv;
  me.mins = r.mins;
  me.lines = r.lines;
  me.have = r.have;
  me.steps = rsKeepMethod() ? r.steps : [];
  me.dsteps = r.steps;
  me.how = !!me.steps.length;
  await rsMatch(me);
}
{
  const again = A.rsAgain;
  A.rsAgain = d => (RS && RS.got && RS.got.kind === 'fridge' ? airRun() : again(d));
}
/* something else from the same fridge: what was suggested is told to Ember AI so it makes something different */
A.airAgain = () => {
  if (!AIR || !RS || RS.by !== 'fridge') return;
  RS.items = [];
  RS.skipped = [];
  $('#rsFoot').classList.add('hide');
  airRun();
};
/* back to the first sheet with what was said, to change it */
A.airChange = () => {
  const keep = AIR;
  closeAll();
  A.airOpen();
  if (!keep) return;
  if ($('#airWant')) /** @type {HTMLInputElement} */ ($('#airWant')).value = keep.want || '';
};

/* ---------- on the check screen (called from 04d-share.js when RS.by is 'fridge') ---------- */
function airBanner() {
  return `<div class="banner" id="rsByFridge">${ic('spark')}<span>${RS.why ? esc(RS.why) + ' ' : ''}Written by Ember AI from what you have, and each ingredient matched to Ember's food data. Check the amounts before you cook. <button class="link" data-act="airAgain">Something else</button> · <button class="link" data-act="airChange">Change what I have</button></span></div>`;
}
const airHas = it => !(it.line >= 0 && RS.have && RS.have[it.line] === false);
function airTag(it) {
  return airHas(it) ? '' : '<b class="air-buy" data-buy="1">To buy</b> · ';
}
/* a serving against what it was aimed at and what is left today */
function airFitHtml(k, p) {
  if (!AIR || !AIR.bud) return '';
  const left = leftNow(),
    f = airFit(k, AIR.bud, left.k);
  return `<p class="small fit ${f.state === 'fits' ? 'ok' : 'no'}" id="airFit" style="margin-top:8px">${ic(f.state === 'fits' ? 'check' : 'alert')}<span>${
    f.state === 'fits'
      ? `Fits. Leaves ${fmt(f.after)} kcal for today.`
      : f.state === 'over_day'
        ? `Over what you have left today by ${fmt(f.by)} kcal. Make more servings of it, or use less of the richest ingredient.`
        : `About ${fmt(f.by)} kcal over the ${fmt(AIR.bud.k)} it was aimed at, with ${fmt(Math.max(0, f.after))} kcal left for today after it.`
  }</span></p>${p < AIR.bud.p * 0.7 ? `<p class="small muted" id="airPro">Protein is ${r0(p)} g a serving, under the ${AIR.bud.p} g it aimed at.</p>` : ''}`;
}
// eslint-disable-next-line no-undef
const airShopOn = () => typeof shopAdd === 'function';
const airNeedNow = () => airNeed(RS.items, RS.have || [], RS.lines);
function airNeedHtml() {
  const need = airNeedNow();
  if (!need.length) return `<p class="small muted" id="airNeed">Everything in it is something you said you have.</p>`;
  return `<section class="card stack" id="airNeed" style="gap:6px"><h2>What you need</h2><p class="small">${need.map(x => esc(x.n) + (x.g ? ` <span class="muted tn">${fmt(x.g)} g</span>` : '')).join(', ')}</p><div class="row" style="gap:8px;flex-wrap:wrap">${airShopOn() ? `<button class="btn sm ghost" data-act="airShopAdd">${ic('plus')} Add to my shopping list</button>` : ''}<button class="btn sm ghost" data-act="airShopCopy">${ic('book')} Copy the list</button></div></section>`;
}
A.airShopAdd = () => {
  const need = airNeedNow();
  // the shopping list is the Nutrition tab's (P7); it is called only where it is part of this build
  // eslint-disable-next-line no-undef
  if (need.length && airShopOn()) shopAdd(need, RS.name || 'From what you have');
};
A.airShopCopy = () =>
  copyText(
    airNeedNow()
      .map(x => x.n + (x.g ? ', ' + fmt(x.g) + ' g' : ''))
      .join('\n'),
    'Copied what you need.',
  );
