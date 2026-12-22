/* ---------- food database ---------- */
const DB = {
  gen: null,
  core: [],
  CL: [],
  coreRows: new Map(),
  coreNames: null,
  br: null,
  more: null,
  L: {},
  off: {},
  st: { gen: 'idle', br: 'idle', more: 'idle' },
  codes: null,
  codesMore: null,
};
/* The three food lists. A build gives each a name that changes only when its contents do (build/food-data.js). */
const FILES = __FOOD_FILES__;
const norm = s =>
  ' ' +
  String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim();
const DBwait = {};
function loadDB(which) {
  if (DBwait[which]) return DBwait[which];
  if (which === 'br') sharedSync();
  DB.st[which] = 'loading';
  /* The everyday list is two lists joined: USDA, then the UK government's food tables (rashers, chips, a pint of
     stout, under the names and with the figures people here know). If the UK list fails to load, USDA alone still works. */
  const uk =
    which === 'gen'
      ? fetch(FILES.uk)
          .then(r => (r.ok ? r.json() : []))
          .catch(() => [])
      : Promise.resolve([]);
  /* The core ingredients (web/data/core-foods.txt): the foods people cook with, under plain names, each with its
     raw and cooked forms. Its figures are rows of the two lists above; without it search works as it did. */
  const core =
    which === 'gen' && FILES.core
      ? fetch(FILES.core)
          .then(r => (r.ok ? r.json() : []))
          .catch(() => [])
      : Promise.resolve([]);
  return (DBwait[which] = Promise.all([
    fetch(FILES[which]).then(r => {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    }),
    uk,
    core,
  ])
    .then(([list, extra, coreList]) => {
      const rows = list.concat(extra);
      if (which === 'gen') setCore(coreList);
      DB[which] = rows;
      DB.L[which] = which === 'gen' ? rows.map(r => norm(r[0])) : rows.map(r => norm(r[0] + ' ' + r[1]));
      if (which !== 'gen') DB.off[which] = new Set(rows.map((r, i) => (labelOff(r) ? i : -1)).filter(i => i >= 0));
      DB.st[which] = 'ready';
      document.dispatchEvent(new CustomEvent('dbready', { detail: which }));
    })
    .catch(e => {
      DB.st[which] = 'error';
      delete DBwait[which];
      console.warn('food data failed', which, e);
    }));
}
const SRC = {
  M: ['UK', 'v', "McCance and Widdowson's Composition of Foods, the UK government's food tables"],
  F: ['USDA', 'v', 'USDA food survey database'],
  N: ['USDA lab', 'v', 'USDA Foundation Foods, lab analysed'],
  S: ['USDA', 'v', 'USDA Standard Reference'],
  B: ['Label', 'l', 'Product label via Open Food Facts'],
  C: ['Yours', 'm', 'A food you saved'],
  R: ['Recipe', 'm', 'One of your recipes'],
  AI: ['Estimate', 'e', 'Estimated by Ember AI, not from a database'],
  AK: [
    'Recalled',
    'e',
    "The maker's figures as Ember AI remembers them. Not in the product database, so check the pack",
  ],
  LB: ['Label', 'l', 'Read from the packaging or ticket in your photo'],
  UB: ['Shared', 'e', 'Typed from the pack by another Ember user. Ember has not checked it: compare it with the pack'],
  WB: ['Web', 'e', "From the maker's or a shop's website, found by a web search. Check it against the pack"],
  DR: ['Standard', 'l', 'Worked out from standard values for milk and sugar'],
  Q: ['Quick add', '', 'Entered by hand'],
  HF: [
    'Other app',
    '',
    "Logged in another app and read from Apple Health or Health Connect, with the figures that app saved. Not checked against Ember's food data",
  ],
  IM: [
    'Imported',
    '',
    "Brought in from another app, with the figures that app recorded. Not checked against Ember's food data",
  ],
};
/* For figures found on the web: a link to the page they came from, named by its site. Only http(s) addresses. */
const webSource = food => {
  if (food.src !== 'WB' || !/^https?:\/\//i.test(food.url || '')) return '';
  let site = '';
  try {
    site = new URL(food.url).hostname.replace(/^www\./, '');
  } catch (e) {
    return '';
  }
  return ` · <a class="link" href="${esc(food.url)}" target="_blank" rel="noopener noreferrer">${esc(site)}</a>`;
};
const srcBadge = s => {
  const x = SRC[s] || SRC.Q;
  return `<span class="src ${x[1]}">${x[0]}</span>`;
};
function genFood(i) {
  const r = DB.gen[i];
  return {
    id: r[11] ? 'u' + r[11] : 'g' + i, // a UK food is known by its code in the UK tables, a USDA one by its place in the list
    n: r[0].replace(/, (NFS|NS as to [^,]+)(?=,|$)/g, ''), // USDA's "not further specified" notes mean nothing to a person logging lunch

    b: '',
    k: r[1],
    p: r[2],
    c: r[3],
    f: r[4],
    fi: r[5],
    su: r[6],
    sf: r[7],
    na: r[8],
    ports: r[9],
    src: r[10],
    ...(r[12] ? { mi: r[12] } : {}), // vitamins and minerals per 100 g, UK tables only (see MICROS)
  };
}
/* The vitamins and minerals carried for UK foods, in the order they are stored, with the daily reference
   values printed on UK and Irish labels (EU nutrient reference values). */
const MICROS = [
  ['Potassium', 'mg', 2000],
  ['Calcium', 'mg', 800],
  ['Magnesium', 'mg', 375],
  ['Iron', 'mg', 14],
  ['Zinc', 'mg', 10],
  ['Iodine', 'µg', 150],
  ['Selenium', 'µg', 55],
  ['Vitamin A', 'µg', 800],
  ['Vitamin D', 'µg', 5],
  ['Vitamin E', 'mg', 12],
  ['Vitamin B12', 'µg', 2.5],
  ['Folate', 'µg', 200],
  ['Vitamin C', 'mg', 80],
];
const scaleMicros = (mi, m) => mi.map(v => (v == null ? null : Math.round(v * m * 100) / 100));
/* A product label whose energy cannot be squared with its own protein, carbohydrate and fat: kJ typed as kcal,
   a decimal point lost. Such a product is left out of search results; scanning its barcode still finds it.
   Drinks with alcohol are exempt: alcohol carries energy the macros do not show. */
const BOOZE =
  /\b(beer|lager|stout|ale|cider|wine|prosecco|champagne|whisk(e)?y|vodka|gin|rum|liqueur|spirit|brandy|cognac|tequila|sherry|port|baileys|guinness|heineken|ipa|alcohol)\b/i;
function labelOff(r) {
  const kcal = r[2],
    made = r[3] * 4 + r[4] * 4 + r[5] * 9;
  if (!(kcal > 0)) return false;
  if (made > kcal * 2.5 + 80) return true;
  return kcal > made * 2.2 + 60 && !BOOZE.test(r[0] + ' ' + r[1]);
}
/* A name printed in capitals on the pack is shown in ordinary case: "SPICY CHICKEN PIZZA" reads as shouting. */
const calm = s => {
  s = String(s || '');
  if (s.length <= 3 || s !== s.toUpperCase() || !/[A-Z]{3}/.test(s)) return s;
  // words with a digit in them keep their case: 7UP, 0.0, B12
  const out = s.replace(/[^\s]+/g, w => (/\d/.test(w) ? w : w.toLowerCase()));
  return out[0].toUpperCase() + out.slice(1);
};
function brFood(set, i) {
  const r = DB[set][i];
  const ports = [];
  if (r[10]) ports.push(['1 serving', r[10]]);
  if (r[11] && r[11] !== r[10] && r[11] <= 1000) ports.push(['1 pack', r[11]]);
  return {
    id: (set === 'br' ? 'b' : 'm') + i,
    n: calm(r[0]),
    b: calm(r[1]),
    k: r[2],
    p: r[3],
    c: r[4],
    f: r[5],
    fi: r[6],
    su: r[7] < 0 ? null : r[7],
    sf: r[8] < 0 ? null : r[8],
    na: r[9] < 0 ? null : r0(r[9] * 400),
    ports,
    src: 'B',
    code: r[12],
  };
}
function customFood(c) {
  return {
    id: 'c' + c.id,
    n: c.n,
    b: c.b || '',
    k: c.k,
    p: c.p,
    c: c.c,
    f: c.f,
    fi: c.fi || 0,
    su: c.su ?? null,
    sf: c.sf ?? null,
    na: c.na ?? null,
    ports: c.ports || [],
    src: 'C',
    code: c.code || '',
    nog: !!c.nog,
    ...(c.liq != null ? { liq: !!c.liq } : {}),
  };
}
function recipeTotals(r) {
  const t = { g: 0, k: 0, p: 0, c: 0, f: 0, fi: 0, su: 0, sf: 0, na: 0 };
  // an optional ingredient (rice to serve) is weighed for one serving and is not part of the serving's figure
  for (const it of r.items) if (!it.opt) for (const k in t) t[k] += it[k] || 0;
  return t;
}
function recipeFood(r) {
  const t = recipeTotals(r);
  const g = t.g || 100 * (r.sv || 1);
  const m = 100 / g;
  return {
    id: 'r' + r.id,
    n: r.n,
    b: '',
    k: r0(t.k * m),
    p: r1(t.p * m),
    c: r1(t.c * m),
    f: r1(t.f * m),
    fi: r1(t.fi * m),
    su: r1(t.su * m),
    sf: r1(t.sf * m),
    na: r0(t.na * m),
    ports: [['1 serving', r1(g / (r.sv || 1))]],
    src: 'R',
    per: { k: t.k / (r.sv || 1) },
  };
}
/* Irish and UK words mapped to the terms the USDA data uses, so either finds the food. */
const SYN = {
  courgette: ['zucchini'],
  aubergine: ['eggplant'],
  crisps: ['potato chips', 'chips'],
  porridge: ['oatmeal', 'oats'],
  rocket: ['arugula'],
  coriander: ['cilantro'],
  mince: ['ground', 'minced'],
  minced: ['ground', 'mince'],
  rasher: ['bacon'],
  prawn: ['shrimp'],
  beetroot: ['beets', 'beet'],
  swede: ['rutabaga'],
  yoghurt: ['yogurt'],
  yogurt: ['yoghurt'],
  hummus: ['houmous'],
  houmous: ['hummus'],
  humus: ['houmous', 'hummus'],
  wholemeal: ['whole wheat', 'whole grain', 'wholegrain'],
  skimmed: ['skim', 'nonfat', 'fat free'],
  biscuit: ['cookie'],
  sweets: ['candy'],
  chips: ['french fries', 'fries'],
  scallion: ['spring onion', 'green onion'],
  sultana: ['raisin'],
  cornflour: ['cornstarch'],
  fizzy: ['soda', 'soft drink'],
  mangetout: ['snow pea'],
  chickpea: ['garbanzo'],
  spud: ['potato'],
  tinned: ['canned'],
  tin: ['canned'],
  gammon: ['ham'],
  chilli: ['chili'],
  pitta: ['pita'],
  soya: ['soy'],
  mash: ['mashed'],
  banger: ['sausage'],
  takeaway: ['restaurant'],
  lolly: ['popsicle', 'ice pop'],
  jam: ['jam', 'preserves'],
  squash: ['squash', 'cordial'],
  pudding: ['pudding', 'dessert'],
  flapjack: ['granola bar', 'oat bar'],
  wrap: ['tortilla', 'wrap'],
  mayo: ['mayonnaise'],
  veg: ['vegetable'],
  spag: ['spaghetti'],
  bolognese: ['meat sauce', 'bolognese'],
  toast: ['toasted', 'toast'],
};
const STOP = new Set(['of', 'a', 'an', 'the', 'with', 'and', 'in', 'some', 'my']);
function tokens(q) {
  return norm(q)
    .trim()
    .split(' ')
    .filter(t => t && !STOP.has(t))
    .map(t => {
      let base = t;
      if (t.length > 3 && /[^s]s$/.test(t))
        base = t.endsWith('oes')
          ? t.slice(0, -2)
          : t.endsWith('ies') && t.length >= 7 && !t.endsWith('kies')
            ? t.slice(0, -3)
            : t.slice(0, -1);
      const alts = new Set([base]);
      (SYN[t] || SYN[base] || []).forEach(a => alts.add(a));
      return [...alts].map(a => ' ' + a);
    });
}
function scoreName(hay, toks, raw) {
  let s = 100 - hay.length * 0.45;
  for (let i = 0; i < toks.length; i++) {
    let hit = -1,
      exact = false;
    for (const a of toks[i]) {
      const at = hay.indexOf(a);
      if (at >= 0) {
        hit = hit < 0 ? at : Math.min(hit, at);
        const end = hay[at + a.length];
        if (end === undefined || end === ' ' || end === 's') exact = true;
      }
    }
    if (hit < 0) return -1;
    if (hit === 0) s += i === 0 ? 34 : 14;
    if (exact) s += 12;
    s -= hit * 0.15;
  }
  if (hay.trim() === raw) s += 50;
  return s;
}
const GOOD = [
  [' cooked', 9],
  [' nfs', 9],
  [' raw', 6],
  [' plain', 5],
  [' whole', 3],
  [' boiled', 3],
  [' grilled', 3],
];
const POOR = [
  [' baby', 45],
  [' dried', 8],
  [' canned', 7],
  [' dehydrated', 10],
  [' candied', 10],
  [' powder', 8],
  [' frozen', 5],
  [' alaska native', 30],
  [' glutinous', 12],
  [' egg white', 10],
  [' restaurant', 6],
  [' fast food', 6],
];
/* Where a branded product is sold (the last figure of its row, from Open Food Facts' countries tags: 1 Ireland,
   2 the UK, 3 both, 0 elsewhere) lifts it in the results. The first users are in Ireland and the UK. */
const SOLD_LIFT = [0, 10, 7, 10];
const FOREIGN =
  /[äöüßàâçèéêëîïôùûñ]|\b(mit|und|ohne|avec|pour|sans|aux|con|para|sin|geschmack|fromage|beurre|käse|queso|leche|lait|zucker|sucre)\b/i;
const UK_COOKED =
  /^ (bacon|sausage|beef|pork|lamb|chicken|turkey|gammon|veal|duck|liver|kidney|cod|haddock|salmon|plaice|mackerel|trout|potato|rice|pasta|spaghetti|noodles|egg|lentils|black pudding|white pudding|burger|mince)/;
function searchSet(which, toks, raw, limit) {
  const L = DB.L[which];
  if (!L) return [];
  const out = [];
  const rows = DB[which];
  const first = toks[0];
  for (let i = 0; i < L.length; i++) {
    const hay = L[i];
    let ok = false;
    for (const a of first)
      if (hay.indexOf(a) >= 0) {
        ok = true;
        break;
      }
    if (!ok) continue;
    let s = scoreName(hay, toks, raw);
    if (s < 0) continue;
    if (which === 'gen') {
      const src = rows[i][10];
      s += src === 'M' ? 58 : src === 'F' ? 30 : src === 'N' ? 26 : 4;
      if (src === 'M') {
        // in the UK tables "potato chips" are chips, never crisps; and the cooked form of a food is the one people log
        if (raw.indexOf('crisp') >= 0 && hay.indexOf(' chips') >= 0 && hay.indexOf('crisp') < 0) continue;
        if (hay.indexOf(' raw') >= 0 && raw.indexOf('raw') < 0 && UK_COOKED.test(hay)) s -= 16;
      }
      const nm = rows[i][0].toLowerCase(),
        c1 = nm.indexOf(',');
      if (c1 > 0) {
        const head = ' ' + nm.slice(0, c1),
          second =
            ' ' +
            nm
              .slice(c1 + 1)
              .trim()
              .split(/[ ,]/)[0];
        for (const a of first) {
          if (head === a || head === a + 's') {
            s += 24;
            break;
          }
          if (second === a || second === a + 's') {
            s += 18;
            break;
          }
        }
      }
      for (const [w, v] of GOOD) if (hay.indexOf(w) >= 0) s += v;
      for (const [w, v] of POOR) if (hay.indexOf(w) >= 0 && raw.indexOf(w.trim()) < 0) s -= v;
    } else {
      if (DB.off[which] && DB.off[which].has(i)) continue;
      s += Math.min(34, Math.log2(1 + rows[i][13]) * 5) + (which === 'br' ? 6 : 0) - (rows[i][1] ? 0 : 6);
      s += SOLD_LIFT[rows[i][14] || 0]; // of products that fit the words equally: Ireland's, then the UK's, then the rest
      if (FOREIGN.test(rows[i][0])) s -= 25; // a product named in another language is rarely the one meant here
    }
    out.push([s, i]);
  }
  out.sort((a, b) => b[0] - a[0]);
  return out
    .slice(0, limit)
    .map(([s, i]) => (which === 'gen' ? { s, food: genFood(i), row: rows[i][0] } : { s, food: brFood(which, i) }));
}
/* ---------- core ingredients ---------- */
const CORE_GROUPS = [
  ['meat', 'Meat and poultry'],
  ['fish', 'Fish'],
  ['egg', 'Eggs and dairy'],
  ['veg', 'Vegetables and herbs'],
  ['potato', 'Potatoes'],
  ['grain', 'Rice and grains'],
  ['pasta', 'Pasta and noodles'],
  ['bread', 'Bread and flour'],
  ['pulse', 'Beans and pulses'],
  ['fruit', 'Fruit'],
  ['nut', 'Nuts and seeds'],
  ['oil', 'Oils and basics'],
  ['snack', 'Snacks and drinks'],
  ['out', 'Takeaway and deli'],
];
const coreSlug = name => norm(name).trim().replace(/ /g, '-');
function setCore(list) {
  DB.core = Array.isArray(list) ? list : [];
  // what each core food is found by: its name, the other words for it, and the labels of its forms
  DB.CL = DB.core.map(c => ({
    name: norm(c[0]),
    also: c[2].map(a => norm(a)),
    forms: c[3].map(f => norm(f[0])),
  }));
  DB.coreNames = null;
  DB.coreRows = new Map();
  DB.core.forEach((c, ci) => c[3].forEach(f => DB.coreRows.set(f[2], ci)));
  VOCAB = null;
}
const isRawForm = label => /^(raw|dry|dried)\b|, raw$/i.test(label);
/* The form a core food opens on: the one used last time on this device, else Raw where a recipe is being
   built (a recipe is weighed before cooking), else the one the list marks. */
function coreFormAt(ci, rawFirst) {
  const c = DB.core[ci],
    last = (LS.get('ember:coreForm') || {})[coreSlug(c[0])];
  let fi = last ? c[3].findIndex(f => f[0] === last) : -1;
  if (fi < 0 && rawFirst) fi = c[3].findIndex(f => isRawForm(f[0]));
  if (fi < 0) fi = c[3].findIndex(f => f[1]);
  return Math.max(0, fi);
}
function coreFood(ci, fi) {
  const c = DB.core[ci],
    f = c[3][fi];
  return {
    id: 'k' + coreSlug(c[0]) + '.' + fi,
    n: c[0] + (c[3].length > 1 && f[0] ? ', ' + f[0][0].toLowerCase() + f[0].slice(1) : ''),
    b: '',
    k: f[4],
    p: f[5],
    c: f[6],
    f: f[7],
    fi: f[8],
    su: f[9],
    sf: f[10],
    na: f[11],
    ports: f[12],
    src: f[3],
    ...(f[13] ? { mi: f[13] } : {}),
    core: ci,
    form: fi,
  };
}
/* Words that ask for a form and not a food: "basmati rice uncooked", "tinned chickpeas", "chicken breast cooked". */
const FORM_WORDS = {
  raw: ['raw', 'dry', 'dried'],
  uncooked: ['raw', 'dry', 'dried'],
  dry: ['dry', 'dried', 'raw'],
  dried: ['dried', 'dry', 'raw'],
  cooked: ['cooked', 'boiled', 'grilled', 'baked', 'roasted', 'stewed', 'browned', 'steamed', 'heated', 'braised'],
  tinned: ['tinned'],
  canned: ['tinned'],
  tin: ['tinned'],
  toast: ['toasted'],
  toasted: ['toasted'],
  mashed: ['mashed'],
  mash: ['mashed'],
  roast: ['roasted'],
  fried: ['fried', 'browned'],
  light: ['light', 'reduced fat', 'low fat', 'half fat'],
  lite: ['light', 'reduced fat', 'low fat', 'half fat'],
};
/* Core foods a search finds, best first. Every word typed has to be found in the food's name, in the other
   words for it, or in the label of one of its forms; a word found only in a form's label chooses that form.
   opts.rawFirst: a recipe is being built. opts.forms: return every form of each food found (for matching a
   described meal, where the calories said choose between raw and cooked). */
function searchCore(toks, raw, limit, opts = {}) {
  const out = [];
  // "guinness 0.0", "coke zero": a product of its own, not the everyday stout or cola
  if (/ (0( 0)?|zero)( |$)/.test(raw.trim())) return out;
  // an amount typed with the food ("2 eggs", "200g chicken breast") is not part of its name
  const NUMBER = /^\d+(\.\d+)?(g|kg|ml|l)?$/,
    AMOUNT = /^(\d+(\.\d+)?(g|kg|ml|l)?|g|kg|ml|grams?)$/;
  if (raw.split(' ').some(w => NUMBER.test(w))) {
    toks = toks.filter(t => !AMOUNT.test(t[0].trim()));
    raw = raw
      .split(' ')
      .filter(w => !AMOUNT.test(w))
      .join(' ');
    if (!toks.length) return out;
  }
  /* A word counts where it is a whole word of the name, or its plural (2). The first letters of a longer word
     count (1) only for the last word, while it is still being typed: "chick" finds chicken, but "peas" is not
     pearl barley, nor "crisps" crispbread. */
  const typed = ' ' + raw.trim() + ' ';
  const hit = (hay, w, last) => {
    let best = 0;
    for (let at = hay.indexOf(w); at >= 0 && best < 2; at = hay.indexOf(w, at + 1)) {
      if (/^(e?s|ies|y)?( |$)/.test(hay.slice(at + w.length))) best = 2;
      else if (last && typed.indexOf(w + ' ') >= 0) best = 1;
    }
    return best;
  };
  for (let ci = 0; ci < DB.CL.length; ci++) {
    const L = DB.CL[ci];
    let s = 0,
      want = -1,
      ok = true,
      inName = 0,
      found = 0;
    for (let i = 0; i < toks.length && ok; i++) {
      // only the word as typed (less its plural): the American words in SYN are for the USDA rows
      const w = toks[i][0],
        formWord = FORM_WORDS[w.trim()];
      let best = -1;
      const last = i === toks.length - 1,
        n = hit(L.name, w, last);
      if (n) {
        best = n === 2 ? (L.name.indexOf(w) === 0 ? (i === 0 ? 36 : 28) : 22) : 12; // the start of a longer word counts least
        inName++;
        found++;
      } else {
        const a = Math.max(0, ...L.also.map(x => hit(x, w, last)));
        if (a) {
          best = a === 2 ? 10 : 4;
          found++;
        }
      }
      // a form word: "uncooked", "boiled", "tinned"
      const fi = L.forms.findIndex(f => (formWord || [w.trim()]).some(x => f.indexOf(' ' + x) >= 0));
      if (fi >= 0 && (best < 0 || formWord)) {
        if (want < 0) want = fi;
        if (best < 0) best = 6;
      }
      if (best < 0) ok = false;
      s += best;
    }
    if (!ok || !found) continue; // a form word alone ("toasted") names no food
    const tier = L.name.trim() === raw ? 3 : L.also.some(x => x.trim() === raw) ? 2 : inName ? 1 : 0;
    // foods found by another word for them keep the order of the list, which puts the commonest first
    s = tier * 1000 + (tier === 2 ? -ci * 0.5 : s + (inName === toks.length ? 40 : 0) - ci * 0.02);
    out.push([s, ci, want, tier]);
  }
  out.sort((a, b) => b[0] - a[0]);
  // "eggs" should not bring aubergine (eggplant) along: a food found only by the start of another word for it
  // is left out when the search has found foods by name
  const named = out.some(x => x[3] > 0);
  const res = [];
  for (const [s, ci, want, tier] of out.slice(0, limit)) {
    if (named && tier === 0) continue;
    if (opts.forms && want < 0) DB.core[ci][3].forEach((_, fi) => res.push({ s, tier, food: coreFood(ci, fi) }));
    else res.push({ s, tier, asked: want >= 0, food: coreFood(ci, want >= 0 ? want : coreFormAt(ci, opts.rawFirst)) });
  }
  return res;
}
/* The same core food in another of its forms, for the Raw / Cooked switch on the food sheet. */
function coreForms(food) {
  const c = food && food.core != null ? DB.core[food.core] : null;
  return c && c[3].length > 1 ? c[3].map((f, fi) => ({ label: f[0], fi, on: fi === food.form })) : [];
}
/* A food remembered by its name ("Basmati rice, raw"): which core food and form it is, so it keeps its switch. */
function coreOf(name) {
  if (!DB.core.length) return {};
  if (!DB.coreNames) {
    DB.coreNames = new Map();
    DB.core.forEach((c, ci) => c[3].forEach((_, fi) => DB.coreNames.set(coreFood(ci, fi).n, { core: ci, form: fi })));
  }
  return DB.coreNames.get(name) || {};
}
function coreRemember(food) {
  if (!food || food.core == null || !DB.core[food.core]) return;
  const c = DB.core[food.core],
    m = LS.get('ember:coreForm') || {},
    keys = Object.keys(m);
  if (keys.length >= 200) delete m[keys[0]];
  m[coreSlug(c[0])] = c[3][food.form][0];
  LS.set('ember:coreForm', m);
}
/* Everyday words mapped to the entry most people mean, shown first in results. */
const STAPLE = {
  'rasher fried': 'bacon cooked',
  'rashers fried': 'bacon cooked',
  'rasher grilled': 'bacon cooked',
  'rashers grilled': 'bacon cooked',
  'back bacon grilled': 'bacon cooked',
  'back bacon fried': 'bacon cooked',
  'back bacon': 'bacon cooked',
  'streaky bacon': 'bacon cooked',
  'bacon rashers grilled': 'bacon cooked',
  'bacon rashers fried': 'bacon cooked',
  sausage: 'pork sausage',
  'sausage, fried': 'pork sausage',
  'sausage fried': 'pork sausage',
  'sausage, grilled': 'pork sausage',
  'sausage grilled': 'pork sausage',
  'sausage, cooked': 'pork sausage',
  'sausage cooked': 'pork sausage',
  sausages: 'pork sausage',
  'sausages, fried': 'pork sausage',
  'sausages fried': 'pork sausage',
  'sausages, grilled': 'pork sausage',
  'sausages grilled': 'pork sausage',
  'sausages, cooked': 'pork sausage',
  'sausages cooked': 'pork sausage',
  'pork sausage': 'pork sausage',
  'pork sausage, fried': 'pork sausage',
  'pork sausage fried': 'pork sausage',
  'pork sausage, grilled': 'pork sausage',
  'pork sausage grilled': 'pork sausage',
  'pork sausage, cooked': 'pork sausage',
  'pork sausage cooked': 'pork sausage',
  'pork sausages': 'pork sausage',
  'pork sausages, fried': 'pork sausage',
  'pork sausages fried': 'pork sausage',
  'pork sausages, grilled': 'pork sausage',
  'pork sausages grilled': 'pork sausage',
  'pork sausages, cooked': 'pork sausage',
  'pork sausages cooked': 'pork sausage',
  'fried sausage': 'pork sausage',
  'fried sausage, fried': 'pork sausage',
  'fried sausage fried': 'pork sausage',
  'fried sausage, grilled': 'pork sausage',
  'fried sausage grilled': 'pork sausage',
  'fried sausage, cooked': 'pork sausage',
  'fried sausage cooked': 'pork sausage',
  'fried sausages': 'pork sausage',
  'fried sausages, fried': 'pork sausage',
  'fried sausages fried': 'pork sausage',
  'fried sausages, grilled': 'pork sausage',
  'fried sausages grilled': 'pork sausage',
  'fried sausages, cooked': 'pork sausage',
  'fried sausages cooked': 'pork sausage',
  'grilled sausage': 'pork sausage',
  'grilled sausage, fried': 'pork sausage',
  'grilled sausage fried': 'pork sausage',
  'grilled sausage, grilled': 'pork sausage',
  'grilled sausage grilled': 'pork sausage',
  'grilled sausage, cooked': 'pork sausage',
  'grilled sausage cooked': 'pork sausage',
  'grilled sausages': 'pork sausage',
  'grilled sausages, fried': 'pork sausage',
  'grilled sausages fried': 'pork sausage',
  'grilled sausages, grilled': 'pork sausage',
  'grilled sausages grilled': 'pork sausage',
  'grilled sausages, cooked': 'pork sausage',
  'grilled sausages cooked': 'pork sausage',
  'black pudding': 'blood sausage',
  'black pudding, fried': 'blood sausage',
  'black pudding fried': 'blood sausage',
  'black pudding, grilled': 'blood sausage',
  'black pudding grilled': 'blood sausage',
  rasher: 'bacon cooked',
  rashers: 'bacon cooked',
  'bacon rasher': 'bacon cooked',
  'bacon rashers': 'bacon cooked',
  'rasher, fried': 'bacon cooked',
  'rashers, fried': 'bacon cooked',
  'rasher, grilled': 'bacon cooked',
  'rashers, grilled': 'bacon cooked',
  'back bacon, grilled': 'bacon cooked',
  'back bacon, fried': 'bacon cooked',
  'bacon, fried': 'bacon cooked',
  'bacon, grilled': 'bacon cooked',
  'bacon fried': 'bacon cooked',
  'bacon grilled': 'bacon cooked',
  'scrambled eggs': 'egg omelet scrambled egg',
  'scrambled egg': 'egg omelet scrambled egg',
  'fried egg': 'egg whole fried',
  'fried eggs': 'egg whole fried',
  'boiled egg': 'egg whole boiled',
  'boiled eggs': 'egg whole boiled',
  'poached egg': 'egg whole boiled poached',
  'poached eggs': 'egg whole boiled poached',
  'chicken breast': 'chicken breast grilled without sauce skin not eaten',
  'chicken thigh': 'chicken thigh grilled skin not eaten',
  tomato: 'tomatoes raw',
  tomatoes: 'tomatoes raw',
  rice: 'rice white cooked',
  pasta: 'pasta cooked',
  spaghetti: 'spaghetti cooked',
  noodles: 'noodles cooked',
  egg: 'egg whole boiled',
  eggs: 'egg whole boiled',
  chicken: 'chicken breast grilled',
  steak: 'beef steak',
  chips: 'french fries',
  fries: 'french fries',
  crisps: 'potato chips plain',
  mince: 'ground beef cooked',
  rasher: 'bacon',
  rashers: 'bacon',
  porridge: 'oatmeal regular',
  coffee: 'coffee brewed',
  tea: 'tea hot leaf black',
  salmon: 'fish salmon',
  tuna: 'fish tuna',
  cod: 'fish cod',
  bread: 'bread white',
  toast: 'bread white toasted',
  spuds: 'potato boiled',
  potatoes: 'potato boiled',
  potato: 'potato boiled',
  yoghurt: 'yogurt plain',
  yogurt: 'yogurt plain',
  cheese: 'cheese cheddar',
  ham: 'ham sliced',
  turkey: 'turkey breast',
  sausage: 'pork sausage',
  sausages: 'pork sausage',
  beans: 'baked beans',
  milk: 'milk whole',
  oats: 'oats raw',
  beef: 'beef roast',
  pork: 'pork chop',
  lamb: 'lamb chop',
  wine: 'wine table red',
  beer: 'beer',
  pint: 'beer',
  cereal: 'cereal corn flakes',
  sugar: 'sugar white granulated',
  oil: 'olive oil',
  juice: 'orange juice 100%',
  water: 'water tap',
};
/* The same everyday words, pointed at the UK tables where they hold the food people here mean: a back rasher,
   not American streaky bacon. Keyed by what was typed, or by the American entry the list above names. */
const STAPLE_UK = {
  'bacon cooked': 'bacon rashers back grilled',
  bacon: 'bacon rashers back grilled',
  rasher: 'bacon rashers back grilled',
  rashers: 'bacon rashers back grilled',
  'pork sausage': 'sausages pork chilled grilled',
  sausage: 'sausages pork chilled grilled',
  sausages: 'sausages pork chilled grilled',
  'flat white': 'coffee cappuccino latte',
  latte: 'coffee cappuccino latte',
  cappuccino: 'coffee cappuccino latte',
  beer: 'lager standard',
  lager: 'lager standard',
  stout: 'stout guinness',
  guinness: 'stout guinness',
  cider: 'cider dry',
  chips: 'potato chips homemade fried',
  'chipper chips': 'potato chips takeaway fish and chip shops',
  'oven chips': 'potato chips oven ready baked',
  crisps: 'potato crisps fried sunflower oil',
  porridge: 'porridge made',
  oats: 'porridge oats unfortified',
  'porridge oats': 'porridge oats unfortified',
  'black pudding': 'black pudding dry-fried',
  'white pudding': 'white pudding',
  toast: 'bread white toasted',
  'brown bread': 'bread brown average',
  'white bread': 'bread white sliced',
  'soda bread': 'bread soda',
  'fried egg': 'eggs chicken whole fried',
  'boiled egg': 'eggs chicken whole boiled',
  'poached egg': 'eggs chicken whole poached',
  'scrambled egg': 'eggs chicken scrambled',
  'scrambled eggs': 'eggs chicken scrambled',
  butter: 'butter salted',
  cheddar: 'cheese cheddar english',
  'baked beans': 'baked beans canned in tomato sauce',
  beans: 'baked beans canned in tomato sauce',
  banana: 'bananas flesh only',
  apple: 'apples eating raw',
  milk: 'milk semi-skimmed pasteurised average',
  tea: 'tea infusion average with',
  mash: 'potatoes old mashed with butter',
  'mashed potato': 'potatoes old mashed with butter',
  'roast potatoes': 'potatoes old roasted',
  spuds: 'potatoes old boiled',
  potatoes: 'potatoes old boiled',
  rice: 'rice white long grain boiled',
  'chicken breast': 'chicken breast grilled without skin',
  'chicken fillet': 'chicken breast grilled without skin',
};
const PHRASE = [
  [/semi[- ]skimmed/g, 'reduced fat'],
  [/full[- ]fat milk/g, 'whole milk'],
  [/spring onions?/g, 'green onion'],
  [/minced? beef/g, 'ground beef'],
  [/(streaky|back) bacon/g, 'bacon'],
  [/(natural|plain) yog(h)?urt/g, 'yogurt plain'],
  [/greek yog(h)?urt/g, 'yogurt greek'],
  [/(brown|wholemeal) bread/g, 'bread whole wheat'],
  [/white bread/g, 'bread white'],
  [/sweetcorn/g, 'corn sweet'],
  [/(mash|mashed) potato(es)?/g, 'potato mashed'],
  [/roast(ed)? potato(es)?/g, 'potato roasted'],
  [/chicken fillets?/g, 'chicken breast'],
  [/porridge oats/g, 'oats'],
  [/fizzy drink/g, 'soft drink'],
  [/flat white/g, 'coffee latte'],
  [/cappuccino/g, 'coffee cappuccino'],
  [/americano/g, 'coffee brewed'],
];
function searchMine(toks, raw) {
  const out = [];
  for (const c of Object.values(S.foods)) {
    const s = scoreName(norm(c.n + ' ' + (c.b || '')), toks, raw);
    if (s >= 0) out.push({ s: s + 80, food: customFood(c) });
  }
  for (const r of Object.values(S.recipes)) {
    const s = scoreName(norm(r.n), toks, raw);
    if (s >= 0) out.push({ s: s + 80, food: recipeFood(r) });
  }
  return out.sort((a, b) => b.s - a.s);
}
/* "m&s" is how people write Marks & Spencer, and its letters alone would match half the list */
const shopWords = q => String(q).replace(/\bm\s*(&|and|n)\s*s\b/gi, 'marks spencer');
function searchAll(q, n = 14, opts = {}) {
  q = shopWords(q);
  let toks = tokens(q);
  if (!toks.length) return { mine: [], gen: [], br: [] };
  let raw = norm(q).trim();
  const mine = searchMine(toks, raw).slice(0, 6);
  // a product this person saved themselves is listed once, as theirs
  const own = new Set(mine.map(x => stripCode(x.food.code)).filter(Boolean));
  const br = searchSet('br', toks, raw, n)
    .concat(searchSet('more', toks, raw, n))
    .concat(searchShared(toks, raw, n).filter(x => !own.has(x.food.code)))
    .sort((a, b) => b.s - a.s)
    .slice(0, n);
  let gen = searchGen(toks, raw, n, opts),
    meant = '';
  /* A slip of the thumb ("chiken breast", "brocoli") is forgiven whenever the everyday foods have nothing for
     the words as typed, whatever a product happens to be called. Branded results stay as typed. */
  if (!gen.length && !mine.length && !opts.exact) {
    const fix = respell(q);
    if (fix) {
      const g2 = searchGen(tokens(fix), fix, n, opts);
      if (g2.length) {
        gen = g2;
        meant = fix;
      }
    }
  }
  return { mine, gen, br, ...(meant ? { meant } : {}) };
}
/* The everyday foods for a search: core ingredients first, then the UK tables and USDA. */
function searchGen(toks, raw, n, opts) {
  let gq = raw;
  for (const [re, to] of PHRASE) gq = gq.replace(re, to);
  if (/\btoast\b/.test(gq) && !/french|melba/.test(gq)) gq = gq.replace(/\btoast\b/, 'bread toasted');
  let gen = searchSet('gen', gq === raw ? toks : tokens(gq), gq, n);
  if (gq !== raw) {
    const have = new Set(gen.map(x => x.food.id));
    gen = gen
      .concat(searchSet('gen', toks, raw, n).filter(x => !have.has(x.food.id)))
      .sort((a, b) => b.s - a.s)
      .slice(0, n);
  }
  // an everyday word leads with the UK food it means, then the USDA one: matching a described meal still has both to
  // choose from, so a figure Claude gave for American bacon is not forced onto a back rasher
  const uk = STAPLE_UK[raw] || STAPLE_UK[STAPLE[raw]],
    tops = [uk, STAPLE[raw]].filter((x, i, all) => x && all.indexOf(x) === i);
  if (tops.length) {
    const seen = new Set(),
      top = [];
    tops.forEach(st =>
      searchSet('gen', tokens(st), st, 3).forEach(x => {
        if (seen.has(x.food.id)) return;
        seen.add(x.food.id);
        top.push({ ...x, s: x.s + 200 + (x.food.src === 'M' ? 0 : 28) }); // level with the UK rows' head start; UK still listed first
      }),
    );
    gen = top.concat(gen.filter(x => !seen.has(x.food.id))).slice(0, n);
  }
  if (!DB.core.length) return gen;
  const core = searchCore(toks, raw, opts.forms ? 4 : Math.min(8, n), opts);
  if (!core.length) return gen;
  /* One row per food: a row of the UK tables or USDA that is a form of a core food shown above is folded
     into it. The rest follow, so nothing that was findable is lost. */
  const shown = new Set(core.map(x => x.food.core)),
    rest = gen.filter(x => !shown.has(DB.coreRows.get(x.row)));
  if (opts.forms) {
    // matching a described meal: the core forms stand level with the best everyday row, and the calories said decide
    const top = rest.length ? rest[0].s : 100;
    // a food found by its own name stands above one that only has the word in it (butter, not spreadable butter),
    // unless the words also named one of its forms ("scrambled eggs" is the egg, scrambled)
    return core.map(x => ({ ...x, s: top + 1 - (x.asked ? 0 : 30 * (core[0].tier - x.tier)) })).concat(rest);
  }
  const lead = (rest.length ? rest[0].s : 100) + 60;
  return core
    .map((x, i) => ({ ...x, s: lead + core.length - i }))
    .concat(rest)
    .slice(0, Math.max(n, core.length));
}
const stripCode = c =>
  String(c || '')
    .replace(/\D/g, '')
    .replace(/^0+/, '');
/* ---------- the shared product database, kept on the device ----------
   Products people scanned that the lists shipped with the app did not have: found on Open Food Facts by the
   server, or typed from the label by whoever scanned them first. The app keeps a copy (the newest 3,000) and
   searches it here, so what a person types never goes to the server. A row:
   [barcode, name, brand, kcal, protein, carbohydrate, fat, fibre, sugars, saturates, salt, serving g, pack g, typed by a person]. */
const SHARED = { rows: null, L: null, busy: false };
function sharedRows() {
  if (!SHARED.rows) {
    SHARED.rows = LS.get('ember:shared') || [];
    SHARED.L = SHARED.rows.map(r => norm(r[1] + ' ' + r[2]));
  }
  return SHARED.rows;
}
function sharedFood(r) {
  const ports = [];
  if (r[11] > 0) ports.push(['1 serving', r[11]]);
  if (r[12] > 0 && r[12] !== r[11] && r[12] <= 1000) ports.push(['1 pack', r[12]]);
  return {
    id: 'o' + r[0],
    n: calm(r[1]),
    b: calm(r[2]),
    k: r1(r[3]),
    p: r1(r[4]),
    c: r1(r[5]),
    f: r1(r[6]),
    fi: r[7] == null ? 0 : r1(r[7]),
    su: r[8] == null ? null : r1(r[8]),
    sf: r[9] == null ? null : r1(r[9]),
    na: r[10] == null ? null : r0(r[10] * 400),
    ports,
    src: r[13] ? 'UB' : 'B',
    code: r[0],
  };
}
const sharedRow = p => [
  stripCode(p.barcode),
  String(p.name || ''),
  String(p.brand || ''),
  p.kcal,
  p.p,
  p.c,
  p.f,
  p.fi ?? null,
  p.su ?? null,
  p.sf ?? null,
  p.salt ?? null,
  p.serving_g || 0,
  p.pack_g || 0,
  p.source === 'user' ? 1 : 0,
];
/* Forget a shared product on this device: its row in the copy, and the scan that was remembered. */
function sharedDrop(barcode, by) {
  const key = stripCode(barcode);
  if (!key) return;
  const seen = LS.get('ember:barcodes') || {};
  if (seen[key]) {
    delete seen[key];
    LS.set('ember:barcodes', seen);
  }
  if (by) return void by.delete(key);
  if (sharedRows().some(r => r[0] === key)) {
    SHARED.rows = SHARED.rows.filter(r => r[0] !== key);
    SHARED.L = SHARED.rows.map(r => norm(r[1] + ' ' + r[2]));
    LS.set('ember:shared', SHARED.rows);
  }
}
function sharedKeep(list) {
  const by = new Map(sharedRows().map(r => [r[0], r]));
  for (const p of list) {
    // one that three people reported as wrong was hidden on the server: it leaves this device too
    if (p.hidden) {
      sharedDrop(p.barcode, by);
      continue;
    }
    const r = sharedRow(p);
    if (!r[0] || !r[1] || !(r[3] >= 0)) continue;
    by.delete(r[0]);
    by.set(r[0], r); // the newest last
  }
  SHARED.rows = [...by.values()].slice(-3000);
  SHARED.L = SHARED.rows.map(r => norm(r[1] + ' ' + r[2]));
  LS.set('ember:shared', SHARED.rows);
}
/* Bring the copy up to date: at most twice a day, and only with an account. */
async function sharedSync(force) {
  if (!Store.durable || SHARED.busy) return;
  const at = LS.get('ember:sharedAt') || { asked: 0, since: '' };
  if (!force && Date.now() - at.asked < 12 * 3600e3) return;
  SHARED.busy = true;
  try {
    let since = at.since || '';
    for (let page = 0; page < 6; page++) {
      const out = await productsSince(productAccess, since);
      if (!out) break;
      if (out.products.length) {
        sharedKeep(out.products);
        since = out.products[out.products.length - 1].at || since;
      }
      LS.set('ember:sharedAt', { asked: Date.now(), since });
      if (!out.more) break;
    }
  } finally {
    SHARED.busy = false;
  }
}
function searchShared(toks, raw, limit) {
  const rows = sharedRows(),
    out = [];
  for (let i = 0; i < rows.length; i++) {
    const s = scoreName(SHARED.L[i], toks, raw);
    if (s >= 0) out.push({ s: s + (rows[i][2] ? 0 : -6) - (rows[i][13] ? 10 : 0), food: sharedFood(rows[i]) });
  }
  return out.sort((a, b) => b.s - a.s).slice(0, limit);
}
/* A product just saved from its label with a barcode: offered to the shared database, so the next person who
   scans it has it. Only the product goes (shareable() in product-server.js), never who added it. */
async function shareFood(rec) {
  const add = Store.durable && shareable(rec);
  // a product the app's own lists already have is not offered: a person's copy must never stand in for it
  if (!add || (await bundledCode(add.barcode).catch(() => null))) return;
  const done = await shareProduct(productAccess, rec);
  if (done === 'added') sharedKeep([{ ...shareable(rec), source: 'user' }]);
}
async function findBarcode(code) {
  const key = stripCode(code);
  if (!key) return null;
  for (const c of Object.values(S.foods)) if (c.code && stripCode(c.code) === key) return customFood(c);
  const seen = (LS.get('ember:barcodes') || {})[key]; // found online before, on this device: no need to ask again
  if (seen) return seen;
  return (await bundledCode(key)) || sharedCode(key);
}
/* A barcode in the lists shipped with the app. */
async function bundledCode(key) {
  await loadDB('br');
  if (DB.br && !DB.codes) {
    DB.codes = new Map();
    DB.br.forEach((r, i) => DB.codes.set(stripCode(r[12]), i));
  }
  if (DB.codes && DB.codes.has(key)) return brFood('br', DB.codes.get(key));
  await loadDB('more');
  if (DB.more && !DB.codesMore) {
    DB.codesMore = new Map();
    DB.more.forEach((r, i) => DB.codesMore.set(stripCode(r[12]), i));
  }
  if (DB.codesMore && DB.codesMore.has(key)) return brFood('more', DB.codesMore.get(key));
  return null;
}
/* A barcode in this device's copy of the shared products. */
function sharedCode(key) {
  const kept = sharedRows().find(r => r[0] === key);
  return kept ? sharedFood(kept) : null;
}

/* A barcode that is in none of the lists: ask the server, which checks the products it has saved and then
   Open Food Facts. Returns a food, null when nobody knows the barcode, or 'unreachable'. What is found is
   kept on this device, so the next scan of the same product is instant. */
async function findBarcodeOnline(code) {
  if (!Store.durable) return null;
  const key = stripCode(code);
  const r = await lookupBarcode(productAccess, key);
  if (!r || r === 'unreachable') return r;
  const ports = [];
  if (r.serving_g > 0) ports.push(['1 serving', r.serving_g]);
  if (r.pack_g > 0 && r.pack_g !== r.serving_g && r.pack_g <= 1000) ports.push(['1 pack', r.pack_g]);
  const food = {
    id: 'o' + key,
    n: r.name,
    b: r.brand || '',
    k: r1(r.kcal),
    p: r1(r.p),
    c: r1(r.c),
    f: r1(r.f),
    fi: r.fi == null ? 0 : r1(r.fi),
    su: r.su == null ? null : r1(r.su),
    sf: r.sf == null ? null : r1(r.sf),
    na: r.salt == null ? null : r0(r.salt * 400),
    ports,
    src: r.source === 'user' ? 'UB' : 'B',
    code: key,
  };
  const seen = LS.get('ember:barcodes') || {};
  const keys = Object.keys(seen);
  if (keys.length >= 300) delete seen[keys[0]]; // keep the list from growing without limit
  seen[key] = food;
  LS.set('ember:barcodes', seen);
  return food;
}

/* ---------- amounts ---------- */
/* Scale a per-100 g food to an amount; the result is what the diary stores. */
function portion(food, grams) {
  const m = grams / 100;
  return {
    n: food.n,
    b: food.b || '',
    g: r1(grams),
    k: r0(food.k * m),
    p: r1(food.p * m),
    c: r1(food.c * m),
    f: r1(food.f * m),
    fi: r1((food.fi || 0) * m),
    su: r1((food.su || 0) * m),
    sf: r1((food.sf || 0) * m),
    na: r0((food.na || 0) * m),
    src: food.src,
    ...(food.mi ? { mi: scaleMicros(food.mi, m) } : {}),
    ...(food.id && /^[cr]/.test(food.id) ? { fid: food.id } : {}),
    ...(food.ports && food.ports.length ? { ports: food.ports.slice(0, 6) } : {}),
    ...(food.nog ? { nog: true } : {}),
    ...(food.liq != null ? { liq: !!food.liq } : {}),
  };
}
/* What was logged around this time of day on earlier days, nearest in time and most recent first:
   [{ r, t }], r one of P.rec and t when it was logged. It reads the times kept on P.rec and, for days already
   in memory (yesterday always is), the entries themselves, at the time each was logged. An entry added
   afterwards to a past day (its time is not on that day) says nothing about when it was eaten, so is left out. */
function aroundNow(max, within = 90) {
  const now = new Date(),
    nowMin = now.getHours() * 60 + now.getMinutes(),
    tk = today(),
    keyOf = r => (r.n + '|' + (r.b || '')).toLowerCase(),
    best = {};
  const note = (r, t) => {
    const d = new Date(t),
      dk = dkey(d);
    if (!(t > 0) || dk >= tk) return;
    const ago = Math.round((pdate(tk).getTime() - pdate(dk).getTime()) / 864e5);
    if (ago > 14) return;
    let gap = Math.abs(d.getHours() * 60 + d.getMinutes() - nowMin);
    gap = Math.min(gap, 1440 - gap);
    if (gap > within) return;
    const score = gap + ago * 25,
      k = keyOf(r);
    if (!best[k] || score < best[k].score) best[k] = { r, t, score };
  };
  for (const r of P.rec) for (const t of r.ts || []) note(r, t);
  const byKey = new Map(P.rec.map(r => [keyOf(r), r]));
  for (const d of Object.values(S.days)) {
    if (!d || d.date >= tk) continue;
    for (const e of d.e) {
      const r = e.t && dkey(new Date(e.t)) === d.date ? byKey.get(keyOf(e)) : null;
      if (r) note(r, e.t);
    }
  }
  return Object.values(best)
    .sort((a, b) => a.score - b.score)
    .slice(0, max);
}
/* "Yesterday at 14:05", "Monday at 13:50", "Fri 20 Nov at 14:10" */
function whenWords(t) {
  const d = new Date(t),
    ago = Math.round((pdate(today()).getTime() - pdate(dkey(d)).getTime()) / 864e5),
    day =
      ago === 1
        ? 'Yesterday'
        : ago < 7
          ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()]
          : niceDate(dkey(d));
  return day + ' at ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function remember(food, qty, unit, meal, sv) {
  coreRemember(food);
  const key = (food.n + '|' + (food.b || '')).toLowerCase();
  const old = P.rec.find(r => (r.n + '|' + (r.b || '')).toLowerCase() === key),
    ms = { ...((old && old.ms) || {}) };
  if (meal) ms[meal] = (ms[meal] || 0) + 1;
  const snap = {
    n: food.n,
    b: food.b || '',
    k: food.k,
    p: food.p,
    c: food.c,
    f: food.f,
    fi: food.fi || 0,
    su: food.su ?? null,
    sf: food.sf ?? null,
    na: food.na ?? null,
    ports: (food.ports || []).slice(0, 6),
    src: food.src,
    lq: qty,
    lu: unit,
    ls: sv || 1,
    ct: ((old && old.ct) || 0) + (meal ? 1 : 0),
    ms,
    ...(food.code ? { code: food.code } : {}),
    ...(food.id && /^[cr]/.test(food.id) ? { id: food.id } : {}),
    ...(food.nog ? { nog: true } : {}),
    ...(food.mi ? { mi: food.mi } : {}),
    ...(old && old.fav ? { fav: 1 } : {}),
    // when it was last logged, the latest four times: lets the Add sheet offer what you had around this
    // time on earlier days. Only a log to today counts, so filling in a past day does not skew it.
    ...(meal && S.date === today()
      ? { ts: [Date.now()].concat((old && old.ts) || []).slice(0, 4) }
      : old && old.ts
        ? { ts: old.ts }
        : {}),
  };
  // the sixty most recent foods are kept; a favourite is never one of those dropped
  let room = 60;
  P.rec = [snap]
    .concat(P.rec.filter(r => (r.n + '|' + (r.b || '')).toLowerCase() !== key))
    .filter(r => r.fav || room-- > 0);
}
/* ---------- a search that forgives a slip: "bananna", "chiken", "yoghrt" ----------
   Only used when the words as typed find nothing. Each word that is not in the food lists is swapped for the
   commonest listed word one letter away from it (a letter added, dropped, changed or two swapped). */
let VOCAB = null;
function vocab() {
  if (VOCAB || !DB.L.gen) return VOCAB;
  VOCAB = new Map();
  for (const hay of DB.L.gen) for (const w of hay.split(' ')) if (w.length >= 4) VOCAB.set(w, (VOCAB.get(w) || 0) + 1);
  // the core ingredients' own words count heavily: they are what most people mean
  for (const L of DB.CL)
    for (const hay of [L.name].concat(L.also))
      for (const w of hay.split(' ')) if (w.length >= 4) VOCAB.set(w, (VOCAB.get(w) || 0) + 40);
  return VOCAB;
}
function oneAway(a, b) {
  const la = a.length,
    lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0;
  while (i < la && i < lb && a[i] === b[i]) i++;
  if (la === lb)
    return (
      a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
    );
  return la > lb ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
function respell(q) {
  const v = vocab();
  if (!v) return '';
  let changed = false;
  const out = norm(q)
    .trim()
    .split(' ')
    .map(w => {
      if (w.length < 4 || v.has(w) || v.has(w + 's') || (w.endsWith('s') && v.has(w.slice(0, -1)))) return w;
      let best = '',
        n = 0;
      for (const [c, k] of v)
        if (k > n && c[0] === w[0] && oneAway(w, c)) {
          best = c;
          n = k;
        }
      if (!best) return w;
      changed = true;
      return best;
    });
  return changed ? out.join(' ') : '';
}
function lastUse(food) {
  const key = (food.n + '|' + (food.b || '')).toLowerCase();
  return P.rec.find(r => (r.n + '|' + (r.b || '')).toLowerCase() === key);
}

/* ---------- Claude (sample) + dictation ---------- */
const AI = { sample: null, images: false, dict: null, ready: false };
/* Every Claude call names a task and gives its values: AI.sample(['parse_text', { text }], options).
   The prompts themselves live in one shared file (supabase/functions/_shared/ai-tasks.js). Here, where the
   page has its own Claude (the prototype's host, and the stand-in the browser tests use), the prompt is built
   on the spot and passed on as before. */
function withTasks(sample) {
  const prompt = input =>
    Array.isArray(input) && typeof input[0] === 'string' ? TASKS[input[0]].build(input[1] || {}) : input;
  const run = (input, o) => sample(prompt(input), o);
  run.json = (input, o) => sample.json(prompt(input), o);
  run.limits = () => sample.limits();
  return run;
}
async function initAI() {
  try {
    if (!(window.claude && window.claude.use)) {
      // signed in: Claude is reached through the server function, by task name
      if (Store.durable) {
        AI.sample = withAiConsent(
          serverSample({ ...aiAccess, side: () => (isCoach() ? 'coach' : 'me'), onLeft: aiLeftSeen }),
        );
        AI.images = true;
        // the phone app listens through the phone's own recogniser; a browser through its own, where it has one
        AI.dict = isNative() ? nativeDictation() : browserDictation(); // null hides the microphone
      }
      return;
    }
    const [s, d, m] = await Promise.all([
      window.claude.use('sample'),
      window.claude.use('dictation'),
      window.claude.use('mcp'),
    ]);
    AI.sample = s ? withAiConsent(withTasks(s)) : null;
    AI.dict = d || null;
    AI.mcp = m || null;
    if (s) {
      const lim = await s.limits().catch(() => null);
      AI.images = !!(lim && lim.images);
    }
  } catch (e) {
  } finally {
    AI.ready = true;
    document.dispatchEvent(new CustomEvent('aiready'));
  }
}
const AI_MSG = {
  rate_limited: 'Ember AI is busy or you have hit a usage limit. Try again in a bit.',
  daily_limit:
    'Ember AI has reached its limit for today. It starts again at midnight. You can still search and log by hand.',
  desk_limit:
    'You have used today’s Ember AI allowance for your clients. It starts again at midnight. Everything you typed is kept.',
  ai_paused: 'Ember AI is paused for now. Everything you typed is kept, and search and logging by hand still work.',
  personal_limit:
    'You have used today’s free Ember AI allowance for photos, voice and chat. It starts again at midnight. Searching, scanning and logging by hand are never limited.',
  session_expired: 'Sign in again, then retry.',
  not_your_seat: 'This is not available on your seat.',
  not_found: 'That person is no longer in your pipeline, or is not yours to see.',
  ai_declined: 'That needs Ember AI, so nothing was sent. Search, scanning and typing all still work.',
  get ai_off() {
    return 'Ember AI is switched off. Turn it on under ' + setAt('data') + '.';
  },
  refused: 'Ember AI could not work with that. Try rewording it.',
  image_rejected: 'That image could not be read. Try another photo.',
  file_rejected: 'That file could not be read. Try a PDF of the programme, or paste it as text.',
  invalid_json: 'The answer did not come back whole. Try again.',
  upstream_error: 'The connection dropped. Try again.',
};
function aiError(e) {
  const code = e && e.code;
  if (
    ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(code)
  ) {
    AI.sample = null;
    return 'Ember AI is not available in this view, so smart logging is off.';
  }
  if (code === 'images_unavailable') {
    AI.images = false;
    return 'Photos cannot be sent to Ember AI in this view.';
  }
  return AI_MSG[code] || 'That did not work. Try again.';
}
/* Phone photos are far bigger than Claude needs and the big ones get refused, so every image is resized first. */
async function prepImages(files) {
  return Promise.all(
    files.map(async f => {
      try {
        const r = await shrink(f, 1600, 0.85);
        return new File([r.blob], 'photo.jpg', { type: 'image/jpeg' });
      } catch (e) {
        return f;
      }
    }),
  );
}
const asItems = raw =>
  Array.isArray(raw)
    ? raw
    : raw && Array.isArray(raw.items)
      ? raw.items
      : raw && typeof raw === 'object' && raw.name
        ? [raw]
        : [];
async function aiParseText(text) {
  const po = pastOffer();
  return pastMark(
    await AI.sample.json(['parse_text', { text: text.slice(0, 2000), ...(po.text ? { past: po.text } : {}) }], {
      modelTier: 'default',
      cache: false,
    }),
    po.list,
  );
}
/* The person's own foods, offered to Ember AI by key so that "four eggs" is the egg they always log
   (voicelog.js). Only the food itself goes: its name, brand, figures, portions and usual amount. */
function pastOffer() {
  // and their saved meals and recipes, so "my protein oats" is the one they saved
  const list = pastFoods(P.rec).concat(savedFoods(S.recipes, recipeFood));
  return {
    list,
    text: pastLines(list, f => {
      try {
        const a = defAmount(f);
        return a.g > 0 ? a.label : '';
      } catch (e) {
        return '';
      }
    }),
  };
}
/* the items Ember AI said are one of the person's own foods carry that food, for matchItem */
function pastMark(raw, list) {
  const items = asItems(raw);
  for (const it of items) {
    const f = it && typeof it === 'object' ? pastPick(it, list) : null;
    if (f) it._past = f;
  }
  return items;
}
async function aiParsePhoto(files, note, scale) {
  const imgs = await prepImages(files);
  return asItems(
    await AI.sample.json(
      [
        'parse_photo',
        {
          intro:
            files.length > 1
              ? 'These photos show one meal or product from different angles'
              : 'This photo shows a meal or a food product',
          note:
            (note
              ? ' The person adds: "' + note.slice(0, 400) + '". Treat that as fact about amounts and ingredients.'
              : '') + (scale || ''),
        },
      ],
      { images: imgs, modelTier: 'default', cache: false },
    ),
  );
}
async function aiReadLabel(file) {
  const [img] = await prepImages([file]);
  return AI.sample.json(['read_label', {}], { images: [img], modelTier: 'default', cache: false });
}
async function aiReadBarcode(file) {
  const r = await AI.sample(['read_barcode', {}], {
    images: await prepImages([file]),
    modelTier: 'quick',
    cache: false,
  });
  const m = (r.text || '').replace(/\s/g, '').match(/\d{8,14}/);
  return m ? m[0] : null;
}
/* ---------- branded products: find the exact product by brand first, then by the words on the pack ---------- */
const B_GENERIC = new Set([
  'the',
  'and',
  'co',
  'company',
  'foods',
  'food',
  'farm',
  'farms',
  'ltd',
  'brand',
  'ireland',
  'irish',
]);
const P_DROP = new Set([
  'can',
  'bottle',
  'pint',
  'glass',
  'pack',
  'packet',
  'box',
  'tub',
  'carton',
  'pouch',
  'of',
  'a',
  'an',
  'the',
  'with',
  'and',
  'in',
  'flavour',
  'flavor',
  'flavoured',
  'flavored',
  'new',
  'product',
  'size',
  'serving',
  'less',
  'than',
  'alc',
  'vol',
  'abv',
]);
const VARIANT = new Set([
  'zero',
  'light',
  'lite',
  'diet',
  'max',
  'protein',
  'decaf',
  'skimmed',
  'skim',
  'low',
  'reduced',
  'free',
  'mini',
  'double',
  'extra',
  'thin',
  'thick',
  'wholemeal',
  'white',
  'dark',
  'milk',
  'salted',
  'unsalted',
  'smoked',
  'unsmoked',
]);
function canon(str) {
  let t = norm(str) + ' ';
  t = t
    .replace(/ \d+ ?(?:ml|cl|l|g|kg|oz|pk|pack|x)(?= )/g, '')
    .replace(/ (?:0 0|0)%?(?= )/g, ' zero')
    .replace(
      / (?:alcohol free|non alcoholic|no alcohol|zero alcohol|alkoholfrei|sans alcool|zero sugar|no sugar|sugar free|sugarfree)(?= )/g,
      ' zero',
    );
  const out = [];
  for (let w of t.trim().split(' ')) {
    if (!w || P_DROP.has(w) || /^\d+%?$/.test(w)) continue;
    if (w.length > 3 && /[^s]s$/.test(w)) w = w.slice(0, -1);
    if (!out.includes(w)) out.push(w);
  }
  return out;
}
const CRIT = new Set(['zero', 'light', 'lite', 'diet', 'decaf', 'skimmed', 'skim', 'low', 'reduced', 'free', 'max']);
const sameWord = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));
function brandFind(brand, name, est) {
  const bw = norm(brand)
    .trim()
    .split(' ')
    .filter(w => w.length >= 3 && !B_GENERIC.has(w));
  if (!bw.length) return null;
  const bset = canon(brand),
    q = canon(name).filter(w => !bset.some(b => sameWord(b, w)));
  const cands = [];
  for (const set of ['br', 'more']) {
    const L = DB.L[set],
      rows = DB[set];
    if (!L) continue;
    for (let i = 0; i < L.length; i++) {
      const hay = L[i] + ' ';
      if (hay.indexOf(' ' + bw[0]) < 0) continue;
      const r = rows[i];
      if (!(r[2] >= 0)) continue;
      cands.push({
        set,
        i,
        r,
        words: canon(r[0] + ' ' + r[1]).filter(w => !bset.some(b => sameWord(b, w))),
        own: norm(r[1]).indexOf(' ' + bw[0]) >= 0,
      });
    }
  }
  if (!cands.length) return null;
  const N = cands.length,
    wt = q.map(t => {
      const df = cands.reduce((n, c) => n + (c.words.some(w => sameWord(w, t)) ? 1 : 0), 0);
      return df ? clamp(0.5 + Math.log(1 + N / df), 0.6, 3) * (VARIANT.has(t) ? 1.5 : 1) : 0.35;
    });
  const total = wt.reduce((a, b) => a + b, 0),
    lost = q.reduce((a, t, k) => a + (wt[k] === 0.35 ? 0.35 : 0), 0);
  for (const c of cands) {
    let got = 0;
    const used = new Set();
    q.forEach((t, k) => {
      const at = c.words.findIndex(w => sameWord(w, t));
      if (at >= 0) {
        got += wt[k];
        used.add(at);
      }
    });
    c.cov = total ? got / total : 1;
    let vx = 0,
      ox = 0,
      crit = 0;
    c.words.forEach((w, k) => {
      if (used.has(k)) return;
      if (CRIT.has(w)) crit++;
      else VARIANT.has(w) ? vx++ : ox++;
    });
    c.off = est && est.k > 0 ? Math.min(1, Math.abs(c.r[2] - est.k) / Math.max(est.k, 40)) : 0;
    c.ex = vx + ox + crit;
    c.crit = crit;
    c.s =
      c.cov -
      0.7 * crit -
      0.3 * vx -
      Math.min(0.3, 0.06 * ox) +
      Math.min(0.12, Math.log2(1 + (c.r[13] || 0)) * 0.02) +
      (c.own ? 0.1 : 0) -
      0.3 * c.off;
  }
  cands.sort((a, b) => b.s - a.s);
  const top = cands[0],
    nx = cands[1],
    same = nx && Math.abs(nx.r[2] - top.r[2]) <= Math.max(3, 0.08 * top.r[2]);
  const exact = c => c && c.cov >= 0.99 && !c.ex;
  /* sure only when the words on the pack are all accounted for and nothing else in the brand is as good a fit */
  const conf =
    top.cov >= 0.8 &&
    top.s >= 0.6 &&
    !top.crit &&
    top.off <= 0.6 &&
    (exact(top) ? !exact(nx) || same : (!lost || !top.ex) && top.ex <= 2 && (!nx || top.s - nx.s >= 0.06 || same));
  return {
    food: brFood(top.set, top.i),
    cov: top.cov,
    conf,
    alts: cands
      .filter(c => c.s >= top.s - 0.5)
      .slice(0, 6)
      .map(c => brFood(c.set, c.i)),
  };
}
/* Turn a parsed item into a diary-ready candidate: the person's own foods, then the exact branded product, then a database food whose energy density agrees with the estimate. */
function matchItem(it) {
  const grams = clamp(num(it.grams, 100), 1, 5000);
  const est = { k: num(it.kcal100), p: num(it.p100), c: num(it.c100), f: num(it.f100) };
  const q = ((it.brand ? it.brand + ' ' : '') + (it.name || '')).trim();
  let pick = null,
    alts = null,
    unsure = false,
    generic = null;
  if (it.label && num(it.kcal) > 0) {
    const m = 100 / grams,
      v = (x, e) => (x == null || x === '' ? e : num(x) * m);
    pick = {
      id: '',
      n: String(it.name || 'Food').slice(0, 80),
      b: String(it.brand || '').slice(0, 40),
      k: r1(num(it.kcal) * m),
      p: r1(v(it.protein, est.p)),
      c: r1(v(it.carbs, est.c)),
      f: r1(v(it.fat, est.f)),
      fi: 0,
      su: null,
      sf: null,
      na: null,
      ports: [['1 pack', grams]],
      src: 'LB',
    };
  }
  // one of the person's own foods, when Ember AI named it by its key (voicelog.js)
  if (!pick && it._past) pick = it._past;
  if (!pick && q) {
    const r = searchAll(q, 24, { forms: true, exact: true });
    if (it.brand && r.mine.length) pick = r.mine[0].food;
    const bf = !pick && it.brand ? brandFind(it.brand, it.name || '', est) : null;
    const strict = cands => {
      if (!cands.length) return null;
      const top = Math.max(...cands.map(c => c.s)),
        near = cands.filter(c => c.s >= top - 28);
      if (!(est.k > 0)) return near.sort((a, b) => b.s - a.s)[0].food;
      const off = c => (/^[cr]/.test(c.food.id) ? 0 : Math.min(1, Math.abs(c.food.k - est.k) / Math.max(est.k, 40)));
      near.sort((a, b) => b.s - 80 * off(b) - (a.s - 80 * off(a)));
      return off(near[0]) <= 0.35 ? near[0].food : null;
    };
    if (bf) {
      /* the brand is in the product list: take the sure match, otherwise keep the closest and let Claude choose between the nearest few */
      if (bf.conf) pick = bf.food;
      else {
        alts = bf.alts;
        unsure = true;
        if (bf.cov >= 0.6) pick = bf.food;
      }
      if (!pick && !it.known) {
        const g = searchAll(it.name || '', 12, { forms: true, exact: true });
        generic = strict(g.mine.concat(g.gen));
      }
    } else if (!pick) {
      let cands = r.mine.concat(it.brand ? r.br.concat(r.gen) : r.gen.concat(r.br.map(x => ({ ...x, s: x.s - 25 }))));
      if (!cands.length && it.brand) {
        const r2 = searchAll(it.name, 8, { forms: true, exact: true });
        cands = r2.mine.concat(r2.gen, r2.br);
      }
      pick = strict(cands);
    }
  }
  const fallback = generic || {
    id: '',
    n: it.name || 'Food',
    b: it.brand || '',
    k: est.k,
    p: est.p,
    c: est.c,
    f: est.f,
    fi: 0,
    su: null,
    sf: null,
    na: null,
    ports: it.packaged ? [['1 pack', grams]] : [],
    src: it.known && it.brand && est.k >= 0 ? 'AK' : 'AI',
  };
  if (!pick) pick = fallback;
  return {
    food: pick,
    g: grams,
    amount: it.amount || '',
    meal: MEALS[it.meal] ? it.meal : '',
    said:
      it.brand && /^[bm]/.test(pick.id)
        ? ((pick.b || it.brand) + ' ' + pick.n).trim()
        : it.brand
          ? it.brand
          : it.name || '',
    alts,
    unsure,
    fallback,
    seen: q,
  };
}
/* Match a whole parsed list. Branded items search the full product list, and where the page cannot be sure which entry is the product, Claude picks from the shortlist in one quick call. */
async function matchAll(raw) {
  const list = asItems(raw);
  if (!list.length) return [];
  await loadDB('gen'); // the everyday foods, where they are still on their way
  if (list.some(it => it && it.brand)) await loadDB('more');
  const items = list.map(matchItem).filter(x => x && x.g > 0);
  const open = items.filter(x => x.unsure && x.alts && x.alts.length);
  if (open.length && AI.sample) {
    try {
      const ans = await AI.sample.json(
        [
          'pick_product',
          {
            products: open
              .map(
                (x, n) =>
                  `Product ${n + 1}: "${x.seen}"${x.fallback.k > 0 ? ', roughly ' + r0(x.fallback.k) + ' kcal per 100' : ''}\n${x.alts.map((f, k) => `  ${k}: ${f.n}${f.b ? ' (' + f.b + ')' : ''}, ${r0(f.k)} kcal per 100`).join('\n')}`,
              )
              .join('\n'),
            count: open.length,
            plural: open.length === 1 ? '' : 's',
          },
        ],
        { modelTier: 'quick', cache: false },
      );
      const arr = Array.isArray(ans) ? ans : ans && Array.isArray(ans.picks) ? ans.picks : [];
      open.forEach((x, n) => {
        const k = Number(arr[n]);
        if (Number.isInteger(k) && x.alts[k]) {
          x.food = x.alts[k];
          x.said = ((x.food.b || '') + ' ' + x.food.n).trim();
        } else if (k === -1) x.food = x.fallback;
        x.unsure = false;
      });
    } catch (e) {
      /* keep the closest match the page found */
    }
  }
  await lookupMissing(items);
  return items;
}
/* A branded product that is in none of the lists would otherwise go in with Claude's own figures (Estimate or
   Recalled). Where the server can look things up, ask it for the maker's or a shop's published figures instead.
   At most three per meal, side by side, and never for long: if nothing comes back the estimate stays. */
async function lookupMissing(items) {
  if (!(AI.sample && AI.sample.lookup)) return;
  const missing = items.filter(x => x.food && x.food.b && (x.food.src === 'AI' || x.food.src === 'AK')).slice(0, 3);
  await Promise.all(
    missing.map(async x => {
      const r = await withTimeout(AI.sample.lookup(x.food.b, x.food.n), 25000).catch(() => null);
      if (!r) return;
      x.food = {
        id: '',
        n: r.name || x.food.n,
        b: r.brand || x.food.b,
        k: r1(r.kcal),
        p: r1(r.p),
        c: r1(r.c),
        f: r1(r.f),
        fi: r.fi == null ? 0 : r1(r.fi),
        su: r.su == null ? null : r1(r.su),
        sf: r.sf == null ? null : r1(r.sf),
        na: r.salt == null ? null : r0(r.salt * 400),
        ports: r.serving_g > 0 ? [['1 serving', r.serving_g]] : x.food.ports,
        src: 'WB',
        url: r.url,
      };
    }),
  );
}
/* Keyword fallback used when Claude is not available. */
const WORDNUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5, couple: 2 };
function localParse(text) {
  const parts = text
    .toLowerCase()
    .split(/,|;|\band\b|\+|\bwith\b|\n/)
    .map(s => s.trim())
    .filter(Boolean);
  const out = [];
  for (const part of parts) {
    const m = part.match(
      /^(\d+(?:[.,]\d+)?|a|an|one|two|three|four|five|six|half|couple)?\s*(kg|g|grams?|ml|l|cups?|tbsp|tablespoons?|tsp|teaspoons?|slices?|pieces?|bowls?|glass(?:es)?|handful)?\s*(?:of\s+)?(.+)$/,
    );
    if (!m) continue;
    const qty = m[1] ? (WORDNUM[m[1]] ?? num(m[1], 1)) : 1;
    const unit = (m[2] || '').replace(/s$/, '');
    const name = m[3].trim();
    const r = searchAll(name, 5);
    const hit = r.mine[0] || r.gen[0] || r.br[0];
    if (!hit) continue;
    const food = hit.food;
    let g;
    if (/^(g|gram|ml)$/.test(unit)) g = qty;
    else if (unit === 'kg' || unit === 'l') g = qty * 1000;
    else {
      const pt = (unit && food.ports.find(p => p[0].toLowerCase().includes(unit))) || food.ports[0];
      g = pt ? qty * pt[1] : qty * 100;
    }
    out.push({ food, g: r1(g), amount: part, meal: '', said: name });
  }
  return out;
}
/* A photo drawn onto a canvas, no larger than `max` on its long side. For reading barcodes on the device.
   (The photo code has its own `shrink`, which returns a JPEG; the two used to share a name, and this one lost.) */
async function shrinkToCanvas(file, max = 1600) {
  const bmp = await createImageBitmap(file);
  const sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = r0(bmp.width * sc);
  cv.height = r0(bmp.height * sc);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  return cv;
}
async function decodeBarcode(file) {
  let cv = null;
  try {
    cv = await shrinkToCanvas(file);
  } catch (e) {}
  if (cv && 'BarcodeDetector' in window) {
    try {
      const det = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
      const r = await det.detect(cv);
      if (r[0]) return r[0].rawValue;
    } catch (e) {}
  }
  if (cv) {
    try {
      if (!window.ZXing) window.ZXing = await import('@zxing/library');
      const Z = window.ZXing;
      const hints = new Map();
      hints.set(Z.DecodeHintType.TRY_HARDER, true);
      hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [
        Z.BarcodeFormat.EAN_13,
        Z.BarcodeFormat.EAN_8,
        Z.BarcodeFormat.UPC_A,
        Z.BarcodeFormat.UPC_E,
      ]);
      const img = new Image();
      img.src = cv.toDataURL('image/png');
      await img.decode();
      const res = await new Z.BrowserMultiFormatReader(hints).decodeFromImageElement(img);
      if (res) return res.getText();
    } catch (e) {}
  }
  if (AI.sample && AI.images) {
    try {
      return await aiReadBarcode(file);
    } catch (e) {}
  }
  return null;
}
