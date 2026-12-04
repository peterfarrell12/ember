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
/* The name a food has in the tables it came from: a core food ("Basmati rice, boiled") stands for a row of the
   UK tables ("Rice, white, basmati, boiled in unsalted water"), and the rules here go by the row's name. */
const tableName = food =>
  food && food.core != null && DB.core[food.core] && DB.core[food.core][3][food.form]
    ? DB.core[food.core][3][food.form][2]
    : food
      ? food.n
      : '';
function stateOther(food) {
  if (!food || !DB.gen) return null;
  const isCore = food.core != null;
  if (!isCore && !/^u/.test(food.id || '')) return null;
  const o = otherState(tableName(food));
  if (!o) return null;
  if (!ukNames || ukNames.n !== DB.gen.length) {
    ukNames = { n: DB.gen.length, m: new Map() };
    DB.gen.forEach((r, i) => {
      if (r[11]) ukNames.m.set(r[0].toLowerCase(), i);
    });
  }
  if (isCore && !ukNames.m.has(tableName(food).toLowerCase())) return null;
  for (const n of o.names) {
    const i = ukNames.m.get(n.toLowerCase());
    if (i == null) continue;
    /* a core food keeps its plain name: its own other form, where that form is this row */
    if (isCore) {
      const fi = DB.core[food.core][3].findIndex(f => f[2].toLowerCase() === n.toLowerCase());
      if (fi >= 0) return { to: o.to, food: coreFood(food.core, fi) };
    }
    return { to: o.to, food: genFood(i) };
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
  const how = edited ? 'Your figure' : howLineFull(ph);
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

/* ---------- measuring with the phone's depth sensor (an iPhone with LiDAR) ----------
   The camera is depthcam.js and the sums are depthmeasure.js. Here: asking the phone once whether it can, the
   measuring camera's button on the Meal photo sheet, and putting what was measured onto the items. The depth
   map is used here on the phone and is not kept or sent. */
depthCamReady();

A.photoDepth = async () => {
  const r = await depthCamTake();
  if (!PH || !$('#phThumbs')) return;
  if (r.status === 'ok') {
    PH.files = [r.file].concat(PH.files.filter(f => f !== PH.depthFile)).slice(0, 3);
    PH.depthFile = r.file;
    PH.depth = r.depth;
    onPhotos([]);
  } else if (r.status === 'ordinary') $('#filePhoto').click();
  else if (r.status === 'denied')
    toast('Ember is not allowed to use the camera. Allow it in Settings, or choose a photo instead.');
  else if (r.status !== 'cancelled') toast('The camera could not measure this time. Take an ordinary photo instead.');
};

/* Put the measured amounts onto a photo's items. Returns 'measured' when at least one amount was measured,
   the reason in words when the picture could not be measured at all, or '' when there was nothing to measure. */
function photoMeasure(items, sent) {
  const blank = { how: '', box: null, on: '', gml: null };
  /* a published weight for a cupful of the food where there is one, else Ember AI's own estimate. The amount by
     eye is turned into a volume with the same figure, so the two are compared like with like. */
  const found = items.map(it => densityFor(tableName(it.food)));
  const dens = items.map((it, i) => (found[i] ? found[i].gml : it.ph ? it.ph.gml : null));
  const groups = depthRegions(items.map((it, i) => (it.ph ? { ...it.ph, gml: dens[i] } : blank)));
  if (!groups.length) return '';
  const r = measure(
    depthUnpack(sent),
    groups.map(g => g.map(i => items[i].ph.box)),
    groups.map(g => g.some(i => items[i].ph.on === 'plate')),
  );
  if (!r.ok) return depthWhy(r.why);
  const { got, odd } = depthGrams(
    items.map((it, i) => ({ grams: it.g, gml: dens[i] })),
    groups,
    r.items,
  );
  got.forEach((v, i) => {
    const it = items[i];
    it.ph.eye = it.g; // what it looked like, kept beside what was measured
    it.g = v.grams;
    it.g0 = v.grams;
    it.amount = '';
    it.us = null;
    it.ph.how = 'depth';
    it.ph.ml = v.ml;
    it.ph.gfrom = found[i] ? found[i].from : '';
  });
  odd.forEach(i => (items[i].ph.odd = true));
  if (got.size) return odd.length ? 'measured-some' : 'measured';
  return odd.length
    ? 'The depth sensor and the photo disagreed about how much is there, so amounts are by eye. Check them.'
    : '';
}
