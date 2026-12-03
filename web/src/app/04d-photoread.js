/* ---------- a meal photo, ingredient by ingredient ----------
   The rules are in photoread.js. Here: matching what Ember AI saw to the food lists, and what the "Check and log"
   sheet shows for a photo on top of what it always shows: the picture with each ingredient numbered, how each
   amount was reached, the second guess where Ember AI was unsure, raw or cooked for foods the UK tables hold
   both ways, and a way to add what a photo cannot show. An item carries all of it in `ph`; an item without `ph`
   (voice, text, a recipe) is drawn exactly as before. */

/* Match a photo's items. Each goes through matchAll like any other; the second guess is matched to the food
   lists too, and kept only when it is a real food there, so the choice is always between two measured foods
   or between a measured one and Ember AI's estimate, never between two estimates. */
async function photoMatch(raw) {
  const list = asItems(raw).filter(x => x && typeof x === 'object');
  const items = await matchAll(list);
  if (items.length !== list.length) return items; // nothing to line up against: log them as they are
  items.forEach((it, i) => {
    const ph = photoInfo(list[i]);
    if (it.food.src === 'LB') ph.how = 'pack';
    if (ph.alt) {
      const m = matchItem({ name: ph.alt, brand: '', grams: it.g, amount: it.amount });
      ph.other = m.food.id && m.food.id !== it.food.id ? { food: m.food, said: ph.alt } : null;
    }
    ph.first = { food: it.food, said: it.said };
    it.ph = ph;
  });
  return items;
}

/* The raw or boiled counterpart of a UK food, where the tables hold both (see otherState). */
let ukNames = null;
function stateOther(food) {
  if (!food || !/^u/.test(food.id || '') || !DB.gen) return null;
  const o = otherState(food.n);
  if (!o) return null;
  if (!ukNames || ukNames.n !== DB.gen.length) {
    ukNames = { n: DB.gen.length, m: new Map() };
    DB.gen.forEach((r, i) => {
      if (r[11]) ukNames.m.set(r[0].toLowerCase(), i);
    });
  }
  for (const n of o.names) {
    const i = ukNames.m.get(n.toLowerCase());
    if (i != null) return { to: o.to, food: genFood(i) };
  }
  return null;
}

/* The picture, with a numbered marker on each ingredient. Drawn only when Ember AI placed at least one. */
function revPhotoTop() {
  if (!REV.photo || !REV.items.some(it => it.ph && it.ph.box)) return '';
  const ar = REV.photo.ar || 1.33;
  return `<div class="rev-ph" style="aspect-ratio:${ar};width:min(100%,${Math.round(170 * ar)}px)"><img alt="Your photo, with each ingredient numbered" src="${REV.photo.url}">${REV.items
    .map((it, i) => {
      const b = it.ph && it.ph.box;
      return b
        ? `<span class="rev-pin" style="left:${r1(((b[0] + b[2]) / 2) * 100)}%;top:${r1(((b[1] + b[3]) / 2) * 100)}%">${i + 1}</span>`
        : '';
    })
    .join('')}</div>`;
}
const revPhotoNum = (it, i) =>
  REV.photo && it.ph && it.ph.box ? `<span class="rev-n" aria-hidden="true">${i + 1}</span>` : '';

/* The lines under one photo item. */
function revPhotoRow(it, i) {
  const ph = it.ph;
  if (!ph) return '';
  const edited = it.g !== it.g0;
  const how = edited ? 'Your figure' : howLine(ph);
  const st = stateOther(it.food),
    eq = st ? sameEnergyGrams(it.g, it.food.k, st.food.k) : null;
  return `<div class="rev-x">
    <div class="small muted" id="revHow${i}">${esc(how)}</div>
    ${
      ph.other
        ? `<div class="rev-alt"><span class="small muted">Not sure which</span><div class="seg" role="group" aria-label="Which food is it">${[
            ph.first,
            ph.other,
          ]
            .map(
              (o, k) =>
                `<button data-act="revAlt" data-i="${i}" data-k="${k}" aria-pressed="${it.food === o.food}">${esc(short(o.food.n))}</button>`,
            )
            .join('')}</div></div>`
        : ''
    }
    ${
      st && eq
        ? `<div class="small muted rev-st"><span>About ${eq} g ${st.to === 'raw' ? 'uncooked' : 'cooked'}</span><button class="link" style="font-size:13px" data-act="revState" data-i="${i}">Log as ${st.to === 'raw' ? 'uncooked' : 'cooked'}</button></div>`
        : ''
    }
  </div>`;
}
/* A food's name cut to what fits a button: the tables' names run "Mushrooms, white, raw". */
const short = n => {
  const s = String(n || '');
  return s.length > 26 ? s.slice(0, 25).trimEnd() + '…' : s;
};

A.revAlt = ({ i, k }) => {
  const it = REV.items[+i];
  if (!it || !it.ph || !it.ph.other) return;
  const o = +k ? it.ph.other : it.ph.first;
  it.food = o.food;
  it.said = o.said;
  renderReview();
};
/* Raw to cooked or back: the food changes and the grams with it, so the calories stay where they were. The
   person then types what they weighed, if they weighed it. */
A.revState = ({ i }) => {
  const it = REV.items[+i],
    st = it && stateOther(it.food);
  if (!st) return;
  const g = sameEnergyGrams(it.g, it.food.k, st.food.k);
  if (!g) return;
  it.food = st.food;
  it.said = st.food.n;
  it.g = g;
  it.g0 = g;
  it.amount = '';
  it.us = null;
  if (it.ph) {
    it.ph.other = null;
    it.ph.state = st.to;
  }
  renderReview();
};
/* What a photo cannot show: the oil in the pan, butter, a sauce underneath. */
A.revMore = () => {
  openAdd({
    title: 'Add something missed',
    pick: (food, g) => {
      REV.items.push({ food, g, g0: g, amount: '', meal: '', said: food.n, ph: { how: 'yours' } });
      renderReview();
    },
  });
};
/* The width over the height of a picture, for laying the markers over it. */
function photoShape(file) {
  return new Promise(res => {
    const url = URL.createObjectURL(file),
      im = new Image();
    im.onload = () => res({ url, ar: Math.round((im.naturalWidth / Math.max(1, im.naturalHeight)) * 100) / 100 });
    im.onerror = () => res(null);
    im.src = url;
  });
}
