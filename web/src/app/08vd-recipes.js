/* ================= recipes, recipe books, menus and files: the coach's kitchen, and the client's side of it =================
   Until now a coach could only share recipes they had first made in their own personal recipe book, and the
   menu was one day. This is the area in full: a coach writes recipes here (typed, from the food list with the
   nutrition worked out, from a link, or brought in from their own book), groups them into books, lays out
   menus of up to a week, and uploads files such as a recipe book as a PDF. Each is a library item
   (coach_items), so it is sent the same way as a guide: to everyone, a tag or chosen clients, and the coach
   sees who opened it. For a recipe, "finished" means the client logged a serving.

   The rules that hold: a client's app is given only what was sent to them. A file is opened through a link
   that lasts a few hours and that only the coach and those clients can make. Figures worked out from Ember's
   food data are shown as such; figures a coach typed are shown as the coach's own, and what a client logs
   from them is marked as entered by hand. Allergen notes are the coach's own words and say so. A menu sized
   to a client's calories is marked Estimate. A recipe read from a link keeps its method on the site. */
const KT = {
  tab: 'recipe',
  q: '',
  tag: '',
  ed: null,
  meal: '',
  moving: false,
  ctab: 'recipe',
  cq: '',
  ctag: '',
  open: '', // the recipe whose page is open
  s: 'name', // the recipes table: sorted by
  up: true,
  fk: '', // and narrowed by calories
  fp: '', // and by protein
};
const KT_TABS = [
  ['recipe', 'Recipes'],
  ['book', 'Books'],
  ['menu', 'Meal plans'],
  ['file', 'Files'],
];
const KT_TAGS = [
  'High protein',
  'Vegetarian',
  'Vegan',
  'Quick',
  'Batch cook',
  'Breakfast',
  'Lunch',
  'Dinner',
  'Snack',
  'Lower calorie',
  'No cooking',
  'Family',
  // the cookbook's diets and cuisines (cookbook.js), so a client can filter a coach's recipes by them
  'Keto',
  'Low carb',
  ...COOK_CUISINES,
];
const KT_ICON = { recipe: 'fork', book: 'book', menu: 'cal', file: 'upload' };
const KT_FILE_TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const KT_FILE_MAX = 25 * 1024 * 1024;
/* what belongs to this area rather than the vault: a file uploaded here is marked as food */
const isFood = it =>
  it.kind === 'recipe' ||
  it.kind === 'book' ||
  it.kind === 'menu' ||
  (it.kind === 'file' && (it.body || {}).area === 'food');
/* an item by its id, from the coach's library or, for a client, from what they were sent */
const ktItem = id => ((isCoach() ? LIB.items : CG.lib) || []).find(x => x.id === id);
const ktPlural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
const ktSize = n => (n >= 1048576 ? r1(n / 1048576) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const ktFileWords = b =>
  [b.type === 'application/pdf' ? 'PDF' : 'Picture', b.size ? ktSize(b.size) : ''].filter(Boolean).join(' · ');

/* ---------- files and pictures: shown through links that last a few hours ---------- */
const FU = { urls: {}, tried: {}, want: new Set(), t: 0, at: Date.now() };
function fileWant(path) {
  if (!path || FU.urls[path] || FU.tried[path]) return;
  FU.want.add(path);
  clearTimeout(FU.t);
  FU.t = setTimeout(fileLoad, 40);
}
async function fileLoad() {
  const paths = [...FU.want];
  FU.want.clear();
  for (const p of paths) FU.tried[p] = 1;
  try {
    Object.assign(FU.urls, await (await cgApi()).fileUrls(paths));
  } catch (e) {}
  fileFill();
}
/* every picture on the screen that has a link by now is shown; the rest are asked for */
function fileFill() {
  if (Date.now() - FU.at > 5 * 3600000) {
    FU.urls = {};
    FU.tried = {};
    FU.at = Date.now();
  }
  $$('[data-fp]').forEach(el => {
    const u = FU.urls[el.dataset.fp];
    if (u) {
      el.style.backgroundImage = `url("${u}")`;
      el.classList.add('on');
    } else fileWant(el.dataset.fp);
  });
}
/* a picture kept in the coach's files, or a plain tile with an icon where there is none */
const picHtml = (path, icon, cls = '') => {
  if (path) setTimeout(fileFill, 0);
  return `<span class="kt-pic ${cls}" ${path ? `data-fp="${esc(path)}"` : ''}>${ic(icon)}</span>`;
};
/* a photo cut down before it is stored: at most 1280 pixels on its longer side, as a JPEG */
function fitPhoto(file, max = 1280) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file),
      im = new Image();
    im.onload = () => {
      const f = Math.min(1, max / Math.max(im.width, im.height)),
        c = document.createElement('canvas');
      c.width = Math.round(im.width * f);
      c.height = Math.round(im.height * f);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => (b ? res(b) : rej(new Error('read'))), 'image/jpeg', 0.84);
    };
    im.onerror = () => {
      URL.revokeObjectURL(url);
      rej(new Error('read'));
    };
    im.src = url;
  });
}
/* ask for a file from the device: the chooser opens, and the file comes back or nothing does */
function pickFile(accept) {
  return new Promise(res => {
    const f = document.createElement('input');
    f.type = 'file';
    f.accept = accept;
    f.id = 'ktFile';
    f.style.display = 'none';
    f.onchange = () => {
      const file = f.files && f.files[0];
      f.remove();
      res(file || null);
    };
    $$('#ktFile').forEach(x => x.remove());
    document.body.appendChild(f);
    f.click();
  });
}

/* ---------- what a recipe comes to ---------- */
const ktIng = e => ({
  n: String(e.n || '').slice(0, 80),
  ...(e.g ? { g: r1(e.g) } : {}),
  ...(e.u && !e.g ? { u: String(e.u).slice(0, 30) } : {}),
  ...(e.opt ? { opt: 1 } : {}),
  ...(e.fid ? { fid: String(e.fid).slice(0, 40) } : {}),
  ...(e.k != null
    ? {
        k: r0(e.k),
        p: r1(e.p),
        c: r1(e.c),
        f: r1(e.f),
        fi: r1(e.fi),
        su: r1(e.su),
        sf: r1(e.sf),
        na: r0(e.na),
        src: e.src || 'Q',
      }
    : {}),
});
/* a serving: the coach's own figures where they typed them, else the ingredients that carry figures added up */
function ktPer(b) {
  if (b.hand && b.per && b.per.k) return { k: r0(b.per.k), p: r1(b.per.p), c: r1(b.per.c), f: r1(b.per.f), hand: true };
  // an optional part is weighed for one serving and is not in the serving's own figure (see optAdds)
  const all = (b.items || []).filter(x => !x.opt),
    its = all.filter(x => x.k != null),
    sv = b.sv || 1;
  if (!its.length) return null;
  const t = recipeTotals({ items: its });
  return {
    k: r0(t.k / sv),
    p: r1(t.p / sv),
    c: r1(t.c / sv),
    f: r1(t.f / sv),
    fi: r1(t.fi / sv),
    su: r1(t.su / sv),
    sf: r1(t.sf / sv),
    na: r0(t.na / sv),
    g: r0(t.g / sv),
    n: its.length,
    of: all.length,
  };
}
function ktSub(it) {
  const b = it.body || {};
  if (it.kind === 'recipe') {
    const per = ktPer(b);
    return (
      [per ? fmt(per.k) + ' kcal' : '', per ? r0(per.p) + ' g protein' : '', b.mins ? b.mins + ' min' : '']
        .filter(Boolean)
        .join(' · ') || 'No figures yet'
    );
  }
  if (it.kind === 'book') return ktPlural((b.ids || []).length, 'recipe');
  if (it.kind === 'menu') {
    const days = b.days || [],
      full = days.filter(d => (d.meals || []).length),
      k = full.length ? Math.round(full.reduce((n, d) => n + dayTotals(d).k, 0) / full.length / 10) * 10 : 0;
    return (
      (planDated(b) ? ktPlural(b.wk, 'week') : ktPlural(days.length, 'day')) +
      (k ? ' · about ' + fmt(k) + ' kcal a day' : '')
    );
  }
  return ktFileWords(b);
}

/* ---------- what the client sees: a recipe, a book, a menu ---------- */
function ktRecipeHtml(it, live) {
  const b = it.body || {},
    per = ktPer(b),
    steps = b.steps || [],
    site = b.url ? safeUrl(b.url) : '',
    meta = [b.sv ? 'Serves ' + b.sv : '', b.mins ? b.mins + ' minutes' : ''].filter(Boolean).join(' · ');
  const pic =
      b.photo || it._pic
        ? `<span class="kt-pic big ${it._pic ? 'on' : ''}" ${it._pic ? `style="background-image:url('${it._pic}')"` : `data-fp="${esc(b.photo)}"`}>${ic('fork')}</span>`
        : '',
    figures = per
      ? `<div class="card kt-per"><div class="tiny muted">A serving${!per.hand && withWords(per.k, b.items) ? ` · <span class="kt-with">${esc(withWords(per.k, b.items))}</span>` : ''}</div><div class="grid4"><span><b class="tn">${fmt(per.k)}</b>kcal</span><span><b class="tn">${r0(per.p)} g</b>protein</span><span><b class="tn">${r0(per.c)} g</b>carbs</span><span><b class="tn">${r0(per.f)} g</b>fat</span></div><p class="tiny muted">${per.hand ? `${live ? 'Your coach’s' : 'Your'} own figures, as typed. Ember has not worked them out.` : `${srcBadge('R')} Worked out from the ingredients in Ember’s food data${per.n < per.of ? `, from ${per.n} of the ${per.of}: the rest carry no figures` : ''}.`}</p></div>`
      : '',
    left = `${pic}${meta ? `<p class="small muted">${meta}</p>` : ''}${(b.tags || []).length ? `<div class="row" style="gap:6px;flex-wrap:wrap">${b.tags.map(t => `<span class="pill">${esc(t)}</span>`).join('')}</div>` : ''}${figures}
    ${b.al ? `<div class="banner">${ic('alert')}<span><b>${live ? 'From your coach' : 'Your note'}:</b> ${esc(b.al)}${live ? ' This is your coach’s own note. Ember has not checked it, so read the labels on what you buy.' : ''}</span></div>` : ''}
    ${(b.items || []).length ? `<div><div class="grp" style="margin-top:0">Ingredients</div>${ingGroups(b.items, x => `<div class="between small kt-ing"><span>${esc(x.n)}</span><span class="muted tn">${x.g ? fmt(x.g) + ' g' : esc(x.u || '')}${x.opt && x.k != null && x.g ? ' · ' + fmt(x.k) + ' kcal' : ''}</span></div>`)}</div>` : ''}`,
    right = `${steps.length ? `<div><div class="grp" style="margin-top:0">Method</div><ol class="kt-steps">${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>` : ''}
    ${site ? `<p class="small">${steps.length ? 'From' : 'The method is on'} <a class="link" href="${esc(site)}" target="_blank" rel="noopener noreferrer">${esc(b.from || site.replace(/^https?:\/\//, '').split('/')[0])}</a>, which opens outside Ember.</p>` : ''}
    ${b.note ? `<p class="small" style="white-space:pre-wrap">${esc(b.note)}</p>` : ''}`;
  // side by side where there is room for it (a computer), one under the other on a phone
  return `<div class="kt-two${right.trim() ? '' : ' one'}"><div class="stack">${left}</div>${right.trim() ? `<div class="stack">${right}</div>` : ''}</div>`;
}
function ktBookHtml(it, live) {
  const b = it.body || {},
    rs = (b.ids || []).map(ktItem).filter(Boolean);
  return `${b.photo || it._pic ? `<span class="kt-pic big ${it._pic ? 'on' : ''}" ${it._pic ? `style="background-image:url('${it._pic}')"` : `data-fp="${esc(b.photo)}"`}>${ic('book')}</span>` : ''}${b.about ? `<p class="small" style="white-space:pre-wrap">${esc(b.about)}</p>` : ''}
    ${rs.length ? `<div class="kt-grid">${rs.map(r => ktCard(r, live ? 'foodOpen' : '', live)).join('')}</div>` : '<p class="muted small">No recipes in it yet.</p>'}`;
}
/* one card for anything in this area */
function ktCard(it, act, live) {
  const b = it.body || {},
    pic = it.kind === 'file' ? (b.type !== 'application/pdf' ? b.path : '') : b.photo,
    tags = it.kind === 'recipe' ? (b.tags || []).slice(0, 2) : [],
    pills = live
      ? `${!it.opened ? '<span class="pill gold">New</span>' : ''}${it.done ? `<span class="pill good">${it.kind === 'recipe' ? 'Logged' : 'Done'}</span>` : ''}`
      : ktReach(it);
  return `<${act ? `button data-act="${act}" data-id="${it.id}"` : 'div'} class="kt-card">${pic ? picHtml(pic, KT_ICON[it.kind]) : `<span class="kt-ico">${ic(KT_ICON[it.kind])}</span>`}<span class="kt-c"><b>${esc(it.title)}</b><span class="small muted">${esc(ktSub(it))}</span><span class="row" style="gap:4px;flex-wrap:wrap">${tags.map(t => `<span class="pill">${esc(t)}</span>`).join('')}${pills}</span></span></${act ? 'button' : 'div'}>`;
}
function ktReach(it) {
  const reach = libReach(it),
    done = reach.filter(c => (libSend(it, c) || {}).done_at).length;
  return `${lbWho({ n: reach.length, all: it.to_all })}${done && it.kind === 'recipe' ? `<span class="pill good">${done} logged it</span>` : ''}`;
}

/* ---------- the coach: the page ---------- */
/* one shelf of the Library at a time: Recipes, Meal plans or Recipe books (KT.tab). A file uploaded from here is
   listed under Guides and files with the rest. */
const KT_SHELF = {
  recipe: ['Recipes', 'recipe', 'What a serving comes to, and who has each one'],
  menu: ['Meal plans', 'meal plan', 'One to four weeks of meals, started for a client from a date'],
  book: ['Recipe books', 'book', 'A named set of your recipes: whoever gets the book gets what is in it'],
};
function ktPage() {
  if (!KT_SHELF[KT.tab]) KT.tab = 'recipe';
  const [title, one, about] = KT_SHELF[KT.tab],
    head = (sub, right) => libHead(title, sub, right);
  if (!libOn())
    return `${head('', '')}<p class="empty">Recipes, books and meal plans are kept with your account and go to clients who have their own. Sign in and invite a client, and this is where you build them.</p>`;
  if (LIB.items === null) {
    libLoad();
    return `${head('', '')}<div class="busy"><div class="spinner"></div>Opening your ${title.toLowerCase()}</div>`;
  }
  ktMoveOld();
  const open = KT.open && LIB.items.find(x => x.id === KT.open && x.kind === 'recipe');
  if (open) return ktRecipePage(open);
  KT.open = '';
  const all = LIB.items.filter(isFood),
    of = k => all.filter(it => it.kind === k),
    q = KT.q.trim().toLowerCase(),
    mine = of(KT.tab),
    tags = KT.tab === 'recipe' ? [...new Set(mine.flatMap(it => (it.body || {}).tags || []))].sort() : [],
    list = mine.filter(
      it =>
        (!q || (it.title + ' ' + ((it.body || {}).tags || []).join(' ') + ' ' + ktSub(it)).toLowerCase().includes(q)) &&
        (!KT.tag || ((it.body || {}).tags || []).includes(KT.tag)) &&
        (KT.tab !== 'recipe' || ktFigOk(it)),
    ),
    start = (act, icon, t, s, data = '') =>
      `<button class="act" data-act="${act}" ${data}>${ic(icon)}<span>${t}<small>${s}</small></span></button>`,
    empty = {
      recipe: `<div class="two">${start('ktNew', 'edit', 'Write a recipe', 'Ingredients, method, what a serving comes to', 'data-kind="recipe"')}${start('ktLink', 'link', 'From a link', 'Ember reads the ingredients from the page')}</div><div class="two">${start('ktMine', 'book', 'From your own recipe book', ktPlural(Object.keys(S.recipes).length, 'recipe') + ' under My view')}${start('ktUpload', 'upload', 'Upload a recipe book', 'A PDF or a picture, up to 25 MB')}</div>`,
      book: `<p class="empty">A book is a set of your recipes with a name: "High-protein breakfasts", "Lunches for work". Assign the book and the recipes in it go with it.</p><button class="btn" data-act="ktNew" data-kind="book">${ic('plus')} Start a book</button>`,
      menu: `<p class="empty">A meal plan is one to four weeks of meals, built from your recipes or typed in, with each day added up against a target. Start a client on it from a date, and see how they get on.</p><div class="two">${start('ktNew', 'cal', 'A meal plan', 'One to four weeks, day by day', 'data-kind="menu" data-days="7"')}${start('ktNew', 'cal', 'A day of eating', 'One day that goes round', 'data-kind="menu" data-days="1"')}</div>`,
    },
    make =
      KT.tab === 'recipe'
        ? `<button class="btn sm ghost" data-act="ktUpload" data-area="food">${ic('upload')} Upload</button><button class="btn sm ember" data-act="ktNew">${ic('plus')} New recipe</button>`
        : KT.tab === 'menu'
          ? `<button class="btn sm ember" data-act="ktNew" data-kind="menu" data-days="7">${ic('plus')} New meal plan</button>`
          : `<button class="btn sm ember" data-act="ktNew" data-kind="book">${ic('plus')} New book</button>`;
  // with an account the shelf opens with the box to describe one to Ember AI (08vu-libask.js); not on Recipe books
  const ask = ptOn() && !KT.q && KT.tab !== 'book' ? ptAskHtml(KT.tab) : '';
  return `${head(
    mine.length ? ktPlural(mine.length, one) : about,
    `${mine.length > 6 ? `<input class="inp lb-q" id="ktQ" type="search" placeholder="Search ${title.toLowerCase()}" autocomplete="off" data-on="ktQ" value="${esc(KT.q)}" aria-label="Search ${title.toLowerCase()}">` : ''}${make}`,
  )}
${ask}
    ${tags.length ? `<div class="chips lbx-chips">${tags.map(t => `<button class="chip-b" data-act="ktTagF" data-t="${esc(t)}" aria-pressed="${KT.tag === t}">${esc(t)}</button>`).join('')}</div>` : ''}
    ${KT.tab === 'recipe' && mine.length > 3 ? ktFilters() : ''}
    <div id="ktList">${mine.length ? (list.length ? (KT.tab === 'recipe' ? ktRecipeList(list) : KT.tab === 'menu' ? mpList(list) : lbRowsHtml(list.map(lbRowItem), { kind: false, id: 'ktBooks' })) : '<p class="empty">Nothing matches that.</p>') : empty[KT.tab]}</div>
    <p class="tiny muted">A client sees only what was assigned to them or to everyone. You are told whether each one opened it, and for a recipe whether they logged a serving, and nothing else about what they did.</p>`;
}
/* ---------- the coach: recipes as a list to work from, and a recipe as a page ---------- */
const KT_FK = [
  ['', 'Any calories'],
  ['u300', 'Under 300 kcal'],
  ['300', '300 to 500 kcal'],
  ['o500', 'Over 500 kcal'],
];
const KT_FP = [
  ['', 'Any protein'],
  ['20', '20 g protein or more'],
  ['30', '30 g or more'],
  ['40', '40 g or more'],
];
/* whether a recipe passes the calorie and protein filters: one without figures passes only when none is set */
function ktFigOk(it) {
  if (!KT.fk && !KT.fp) return true;
  const per = ktPer(it.body || {});
  if (!per) return false;
  if (KT.fk === 'u300' && per.k >= 300) return false;
  if (KT.fk === '300' && (per.k < 300 || per.k > 500)) return false;
  if (KT.fk === 'o500' && per.k <= 500) return false;
  return !KT.fp || per.p >= +KT.fp;
}
const ktFilters = () =>
  `<div class="row kt-filt"><select class="inp" data-on="ktFk" aria-label="Calories a serving">${KT_FK.map(([v, l]) => `<option value="${v}" ${KT.fk === v ? 'selected' : ''}>${l}</option>`).join('')}</select><select class="inp" data-on="ktFp" aria-label="Protein a serving">${KT_FP.map(([v, l]) => `<option value="${v}" ${KT.fp === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
I.ktFk = el => {
  KT.fk = el.value;
  render();
};
I.ktFp = el => {
  KT.fp = el.value;
  render();
};
/* how many clients have a recipe, and how many of them logged a serving */
function ktCounts(it) {
  const reach = libReach(it);
  return { all: it.to_all, n: reach.length, done: reach.filter(c => (libSend(it, c) || {}).done_at).length };
}
const KT_COLS = [
  ['name', 'Recipe'],
  ['k', 'kcal'],
  ['p', 'Protein'],
  ['c', 'Carbs'],
  ['f', 'Fat'],
  ['mins', 'Minutes'],
  ['sent', 'Who has it'],
  ['done', 'Logged it'],
];
function ktSorted(list) {
  const val = it => {
    const per = ktPer(it.body || {}) || {},
      n = ktCounts(it);
    return KT.s === 'name'
      ? it.title.toLowerCase()
      : KT.s === 'mins'
        ? (it.body || {}).mins || 0
        : KT.s === 'sent'
          ? n.all
            ? 1e6
            : n.n
          : KT.s === 'done'
            ? n.done
            : per[KT.s] || 0;
  };
  return list
    .map(it => [val(it), it])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1].title.localeCompare(b[1].title)) * (KT.up ? 1 : -1))
    .map(x => x[1]);
}
A.ktSort = ({ k }) => {
  if (KT.s === k) KT.up = !KT.up;
  else Object.assign(KT, { s: k, up: k === 'name' });
  render();
};
/* a table on a computer, where a coach compares one recipe with another; rows on a phone */
function ktRecipeList(list) {
  const rows = ktSorted(list),
    thumb = it =>
      (it.body || {}).photo
        ? picHtml(it.body.photo, 'fork', 'th')
        : `<span class="kt-pic th none">${ic('fork')}</span>`,
    tags = it =>
      ((it.body || {}).tags || [])
        .slice(0, 3)
        .map(t => `<span class="pill">${esc(t)}</span>`)
        .join('');
  if (!coDesk())
    return `<div class="list kt-rows" id="ktRows">${rows
      .map(it => {
        const n = ktCounts(it);
        return `<button class="kt-row" data-act="ktOpen" data-id="${it.id}">${thumb(it)}<span class="kt-rc"><b>${esc(it.title)}</b><span class="small muted">${esc(ktSub(it))}</span><span class="row" style="gap:4px;flex-wrap:wrap">${tags(it)}${lbWho(n)}${n.done ? `<span class="pill good">${n.done} logged it</span>` : ''}</span></span>${ic('chev-r')}</button>`;
      })
      .join('')}</div>`;
  const th = ([k, l]) =>
    `<th class="${k === 'name' ? '' : 'num'}" aria-sort="${KT.s === k ? (KT.up ? 'ascending' : 'descending') : 'none'}"><button class="th-b" data-act="ktSort" data-k="${k}">${l}${KT.s === k ? `<span aria-hidden="true">${KT.up ? ' ↑' : ' ↓'}</span>` : ''}</button></th>`;
  return `<section class="card ctab-w"><table class="ctab kt-tab" id="ktTable"><thead><tr>${KT_COLS.map(th).join('')}<th><span class="sr">Assign</span></th></tr></thead><tbody>${rows
    .map(it => {
      const per = ktPer(it.body || {}),
        n = ktCounts(it),
        g = v => (per ? r0(v) + ' g' : '');
      return `<tr data-act="ktOpen" data-id="${it.id}" tabindex="0"><td><span class="row" style="gap:10px;align-items:center">${thumb(it)}<span style="min-width:0"><b class="ell" style="display:block">${esc(it.title)}</b><span class="row" style="gap:4px;flex-wrap:wrap">${tags(it)}</span></span></span></td><td class="num tn">${per ? fmt(per.k) : '<span class="muted">No figures</span>'}</td><td class="num tn">${g(per && per.p)}</td><td class="num tn">${g(per && per.c)}</td><td class="num tn">${g(per && per.f)}</td><td class="num tn">${(it.body || {}).mins || ''}</td><td class="num">${lbWho(n)}</td><td class="num tn">${n.done || ''}</td><td class="num"><button class="btn sm ghost lbx-as" data-act="lbAssign" data-id="i:${it.id}">Assign</button></td></tr>`;
    })
    .join('')}</tbody></table></section>`;
}
A.ktOpen = ({ id }) => {
  KT.open = id;
  LB.pv = 'in';
  render();
  const m = $('#main');
  if (m) m.scrollTop = 0;
  window.scrollTo(0, 0);
};
A.ktBack = () => {
  KT.open = '';
  render();
};
/* a recipe as a page: what a serving comes to and the ingredients on one side, the method on the other,
   and under them who has it */
function ktRecipePage(it) {
  const reach = libReach(it),
    n = ktCounts(it),
    who = LB.pv === 'who',
    acts = `<button class="btn sm ghost" data-act="ktDup" data-id="${it.id}">${ic('copy')} Duplicate</button><button class="btn sm ghost" data-act="ktToPlan" data-id="${it.id}">${ic('cal')} Add to a meal plan</button><button class="btn sm ghost" data-act="mfCard" data-id="${it.id}">${ic('image')} Recipe card</button><button class="btn sm ghost" data-act="ktEdit" data-id="${it.id}">${ic('edit')} Edit</button><button class="btn sm ember" data-act="ktSendIt" data-id="${it.id}">${ic('users')} Assign</button>`;
  return `<button class="link" data-act="ktBack" style="align-self:flex-start" id="ktBack">${ic('chev-l')} Library / Recipes</button>
    ${coDesk() ? cdHead(esc(it.title), esc(ktSub(it)), acts) : `<h2 class="sec-h" style="font-size:22px">${esc(it.title)}</h2><div class="row" style="gap:8px;flex-wrap:wrap">${acts}</div>`}
    ${lbViews(who ? 'who' : 'in', reach.length)}
    ${who ? '' : `<div id="ktPg">${ktRecipeHtml(it, false)}</div>`}
    ${
      who
        ? `<section class="card stack" style="gap:2px" id="ktWho"><div class="between"><b>Who has it</b>${lbWho(n)}</div>${
            reach.length
              ? reach
                  .map(c => {
                    const s = libSend(it, c) || {};
                    return `<div class="between small" style="padding:7px 0;border-top:1px solid var(--line)"><span>${esc(c.name)}</span><span class="row" style="gap:8px"><span class="pill ${s.done_at ? 'good' : s.opened_at ? '' : 'gold'}">${s.done_at ? 'Logged it' : s.opened_at ? 'Opened' : 'Not opened yet'}</span>${s.opened_at ? '' : `<button class="link" data-act="libNudge" data-id="${it.id}" data-c="${c.id}">Nudge</button>`}</span></div>`;
                  })
                  .join('')
              : `<p class="small muted">Nobody has it yet. Assign it on its own, or put it in a book or a meal plan and it goes with that.</p>`
          }</section>
    <p class="tiny muted">You are told whether each client opened it and whether they logged a serving, and nothing else about what they did.</p>`
        : ''
    }`;
}
/* send a recipe from its page: who gets it, saved at once */
A.ktSendIt = ({ id }) => {
  const it = LIB.items.find(x => x.id === id);
  if (!it) return;
  A.lbAssign({ id: 'i:' + it.id });
};
A.ktDup = async ({ id }) => {
  const it = LIB.items.find(x => x.id === id);
  if (!it) return;
  try {
    const body = clone(it.body || {});
    delete body.photo; // the photo is one file: a copy that shared it would lose it when the other is deleted
    const made = await (
      await cgApi()
    ).itemsAdd([
      {
        kind: it.kind,
        title: ('Copy of ' + it.title).slice(0, 80),
        body,
        folder: '',
        pos: LIB.items.reduce((m, x) => Math.max(m, x.pos), 0) + 1,
        to_all: false,
      },
    ]);
    await libRefresh();
    if (it.kind === 'recipe') KT.open = made[0].id;
    render();
    toast('Copied. The copy has not been assigned to anyone.', 'good');
  } catch (e) {
    toast(cgWhy(e));
  }
};
I.ktQ = el => {
  KT.q = el.value;
  render();
};
A.ktTagF = ({ t }) => {
  KT.tag = KT.tag === t ? '' : t;
  render();
};
/* recipes shared the older way, from the coach's personal book, become recipes here once */
async function ktMoveOld() {
  if (CO.recipesMoved || KT.moving) return;
  const old = ((CO.recipes && CO.recipes.list) || []).slice(0, 20),
    menu = CO.menu && CO.menu.meals && CO.menu.meals.length ? CO.menu : null;
  if (!old.length) {
    CO.recipesMoved = 1;
    return saveCO();
  }
  KT.moving = true;
  try {
    const api = await cgApi(),
      pos = LIB.items.reduce((m, x) => Math.max(m, x.pos), 0) + 1,
      made = await api.itemsAdd(
        old.map((r, i) => ({
          kind: 'recipe',
          title: String(r.n || 'Recipe').slice(0, 80),
          body: {
            sv: r.sv || 1,
            items: (r.items || []).map(ktIng),
            tags: [],
            steps: [],
            ...(r.from ? { from: r.from, url: r.url } : {}),
          },
          folder: '',
          pos: pos + i,
          to_all: true,
        })),
      );
    if (menu)
      await api.itemsAdd([
        {
          kind: 'menu',
          title: String(menu.title || 'Menu of the week').slice(0, 80),
          body: {
            about: '',
            fit: true,
            days: [
              {
                n: 'A day of eating',
                meals: menu.meals.map(x => {
                  const at = old.findIndex(r => r.id === x.rid);
                  return { m: x.m, n: x.n, k: x.k, p: r0(x.p), ...(at >= 0 && made[at] ? { rid: made[at].id } : {}) };
                }),
              },
            ],
          },
          folder: '',
          pos: pos + old.length,
          to_all: true,
        },
      ]);
    // an app that has not been updated still shows the older list; one that has reads the library instead
    CO.recipes = { list: old, lib: 1 };
    if (menu) CO.menu = { ...menu, lib: 1 };
    CO.recipesMoved = 1;
    saveCO();
    await cgSendAll('recipes', CO.recipes);
    if (menu) await cgSendAll('menu', CO.menu);
    await libRefresh();
  } catch (e) {}
  KT.moving = false;
  if (S.tab === 'recipes' && !sheets.length) render();
}
async function libRefresh() {
  const api = await cgApi();
  LIB.items = await api.items();
  LIB.sends = await api.itemSends();
  asDraftsLoad(); // the coach's own drafts of meal plans and packages clients have (08vw-autosave.js)
}
/* save an item and who it goes to. Returns its id */
async function libPut(id, row, aud) {
  const api = await cgApi(),
    full = { ...row, to_all: !!aud.all };
  if (id) await api.itemSet(id, full);
  else id = (await api.itemsAdd([{ ...full, pos: LIB.items.reduce((m, x) => Math.max(m, x.pos), 0) + 1 }]))[0].id;
  const want = aud.all ? [] : audLinks(aud),
    have = LIB.sends.filter(s => s.item_id === id && s.direct).map(s => s.link_id),
    add = want.filter(l => !have.includes(l)),
    drop = have.filter(l => !want.includes(l));
  if (add.length) await api.itemSend(id, add);
  if (drop.length) await api.itemUnsend(id, drop);
  CO.libAud = { ...(CO.libAud || {}) };
  if (aud.all) delete CO.libAud[id];
  else CO.libAud[id] = { tags: aud.tags || [], ids: aud.ids || [] };
  saveCO();
  return id;
}
/* a book or a menu takes its recipes with it: whoever gets it gets them too. Nothing is taken back here */
async function ktSpread(ids, aud) {
  const api = await cgApi(),
    links = aud.all ? [] : audLinks(aud);
  for (const rid of [...new Set(ids)]) {
    const r = LIB.items.find(x => x.id === rid);
    if (!r || r.to_all) continue;
    if (aud.all) {
      await api.itemSet(rid, { to_all: true });
      if (CO.libAud) delete CO.libAud[rid];
    } else if (links.length) {
      await api.itemSend(rid, links);
      const was = (CO.libAud || {})[rid] || { tags: [], ids: [] };
      CO.libAud = {
        ...(CO.libAud || {}),
        [rid]: {
          tags: [...new Set((was.tags || []).concat(aud.tags || []))],
          ids: [...new Set((was.ids || []).concat(aud.ids || []))],
        },
      };
    }
  }
  saveCO();
}
const ktAudOf = it => {
  const aud = it.id
    ? it.to_all
      ? { all: true, tags: [], ids: [] }
      : { all: false, tags: [], ids: [], ...((CO.libAud || {})[it.id] || {}) }
    : { all: false, tags: [], ids: [] };
  if (it.id && !it.to_all)
    aud.ids = [
      ...new Set((aud.ids || []).concat(LIB.sends.filter(s => s.item_id === it.id && s.direct).map(s => s.link_id))),
    ];
  return aud;
};
/* who it goes to, and who has it: the same two cards in every editor here */
function ktSendCards(it, doneWord) {
  const reach = it.id ? libReach(it) : [];
  return `<div class="card stack" style="gap:6px"><div class="between"><b>Who gets it</b><button class="link" data-act="ktAud">Change</button></div><p class="small" id="ktAud">${esc(audWords(KT.ed.aud))}</p></div>
    ${
      it.id
        ? `<div class="card stack" style="gap:2px" id="ktWho"><b>Who has it</b>${
            reach.length
              ? reach
                  .map(c => {
                    const s = libSend(it, c) || {};
                    return `<div class="between small" style="padding:7px 0;border-top:1px solid var(--line)"><span>${esc(c.name)}</span><span class="row" style="gap:8px"><span class="pill ${s.done_at ? 'good' : s.opened_at ? '' : 'gold'}">${s.done_at ? doneWord : s.opened_at ? 'Opened' : 'Not opened yet'}</span>${s.opened_at ? '' : `<button class="link" data-act="libNudge" data-id="${it.id}" data-c="${c.id}">Nudge</button>`}</span></div>`;
                  })
                  .join('')
              : `<p class="small muted">It has not been assigned to anyone yet.</p>`
          }</div>`
        : ''
    }`;
}
A.ktAud = () =>
  audPick(KT.ed.aud, aud => {
    KT.ed.aud = aud;
    $('#ktAud').textContent = audWords(aud);
  });

/* ---------- the coach: new, and the ways in ---------- */
A.ktNew = ({ kind, days } = {}) => {
  if (!libOn()) return toast('Sign in and invite a client first: recipes are kept with your account.');
  if (!kind) {
    const b = (act, icon, t, s, data = '') =>
      `<button class="act" data-act="${act}" ${data}>${ic(icon)}<span>${t}<small>${s}</small></span></button>`;
    return openSheet(
      `${sh('New recipe')}<div class="sheet-b">${b('ktNew', 'edit', 'Write a recipe', 'Ingredients, a method, what a serving comes to', 'data-kind="recipe"')}${b('ktLink', 'link', 'From a link', 'Ember reads the ingredients from the page')}${b('ktMine', 'book', 'From your own recipe book', 'Recipes you made under My view')}${AI.sample ? b('ktPdf', 'spark', 'From a PDF', 'Ember AI lays out the recipes it finds in a document of yours') : ''}
      ${b('ktUpload', 'upload', 'Upload a recipe book', 'A PDF or a picture; it is kept under Guides and files')}</div>`,
    );
  }
  closeAll();
  if (kind === 'recipe')
    return ktRecipeEditor({ id: '', kind, title: '', body: { sv: 2, items: [], steps: [], tags: [] }, to_all: false });
  if (kind === 'book') return ktBookEditor({ id: '', kind, title: '', body: { about: '', ids: [] }, to_all: false });
  mpEditor({
    id: '',
    kind: 'menu',
    title: '',
    body:
      +days === 1
        ? { about: '', fit: true, days: [{ n: 'A day of eating', meals: [] }] }
        : { about: '', fit: true, wk: 1, rep: false, days: planBlank(1) },
    to_all: false,
  });
};
A.ktEdit = ({ id }) => {
  const it = (LIB.items || []).find(x => x.id === id);
  if (!it) return;
  if (it.kind === 'recipe') ktRecipeEditor(it);
  else if (it.kind === 'book') ktBookEditor(it);
  else if (it.kind === 'menu') mpEditor(it);
  else ktFileEditor(it, null);
};
/* a recipe on a web page: read, matched and worked out on the same screen a shared recipe opens on
   (04d-share.js), then opened here in the editor. The method stays on the site. */
A.ktLink = () => rsLinkSheet('lib');
/* recipes the coach already made for themselves: brought in as they are, not yet sent to anyone */
A.ktMine = () => {
  const mine = Object.values(S.recipes);
  if (!mine.length)
    return toast('Your own recipe book is empty. Write the recipe here instead.', '', {
      label: 'Write it',
      act: 'ktNewRecipe',
    });
  closeAll();
  openSheet(
    `${sh('From your own recipe book')}<div class="sheet-b"><p class="small muted">Pick the ones to bring in. Each becomes a recipe here that you can add a method, a photo and tags to, and send.</p><div class="stack" style="gap:6px">${mine.map(r => `<button class="chk" data-act="cgPageOpen" data-rid="${r.id}" aria-pressed="false"><span class="tb"></span><span>${esc(r.n)}<small class="muted" style="display:block;font-weight:400">${fmt(recipeTotals(r).k / (r.sv || 1))} kcal a serving · ${ktPlural(r.items.length, 'ingredient')}</small></span></button>`).join('')}</div></div>
    <div class="sheet-f"><button class="btn" data-act="ktMineGo" id="ktMineGo">Bring them in</button></div>`,
    true,
  );
};
A.ktNewRecipe = () => A.ktNew({ kind: 'recipe' });
A.ktMineGo = async () => {
  const picked = $$('.sheet [data-rid][aria-pressed="true"]')
    .map(b => S.recipes[b.dataset.rid])
    .filter(Boolean);
  if (!picked.length) return toast('Pick at least one.');
  const go = $('#ktMineGo');
  go.disabled = true;
  try {
    const api = await cgApi(),
      pos = LIB.items.reduce((m, x) => Math.max(m, x.pos), 0) + 1;
    await api.itemsAdd(
      picked.map((r, i) => ({
        kind: 'recipe',
        title: r.n.slice(0, 80),
        body: {
          sv: r.sv || 1,
          items: r.items.slice(0, 40).map(ktIng),
          steps: [],
          tags: [],
          ...(r.from ? { from: r.from, url: r.url } : {}),
        },
        folder: '',
        pos: pos + i,
        to_all: false,
      })),
    );
    await libRefresh();
    closeAll();
    KT.tab = 'recipe';
    render();
    toast(`${ktPlural(picked.length, 'recipe')} brought in. Open one to add to it and send it.`, 'good');
  } catch (e) {
    go.disabled = false;
    toast(cgWhy(e));
  }
};

/* ---------- the coach: a recipe ---------- */
function ktRecipeEditor(it) {
  const b = clone(it.body || {});
  KT.ed = {
    id: it.id,
    kind: 'recipe',
    aud: ktAudOf(it),
    b: { sv: 2, items: [], steps: [], tags: [], ...b },
    was: b.photo || '',
    pic: null,
    picUrl: '',
  };
  const box = openSheet(
    `${sh(it.id ? 'Change the recipe' : 'New recipe')}<div class="sheet-b lib-ed"><div class="stack">
      <label class="f">Name<input class="inp" id="ktT" maxlength="80" value="${esc(it.title)}" autocomplete="off" data-on="ktIn" placeholder="Chicken, rice and greens"></label>
      <div class="row" style="gap:12px;align-items:center"><span id="ktPicBox"></span><div class="stack" style="gap:6px"><button class="btn sm ghost" data-act="ktPic">${ic('camera')} <span id="ktPicL"></span></button><button class="link hide" data-act="ktPicX" id="ktPicX" style="align-self:flex-start">Remove the photo</button></div></div>
      <div class="grid2"><label class="f">Serves<input class="inp" id="ktSv" inputmode="decimal" value="${KT.ed.b.sv || ''}" data-on="ktIn"></label><label class="f">Minutes to make<input class="inp" id="ktMin" inputmode="numeric" value="${KT.ed.b.mins || ''}" placeholder="Optional" data-on="ktIn"></label></div>
      <div class="f">Tags<div class="chips" id="ktTags"></div><div class="row" style="gap:8px;margin-top:8px"><input class="inp" id="ktTagNew" maxlength="24" placeholder="A tag of your own" autocomplete="off"><button class="btn sm ghost" style="width:auto" data-act="ktTagAdd">Add</button></div></div>
      <div class="card stack"><div class="between"><h2>Ingredients</h2><span class="muted small" id="ktIngN"></span></div><div id="ktIng"></div>
        <div class="row" style="gap:8px"><input class="inp" id="ktLn" maxlength="80" placeholder="200 g chicken breast" autocomplete="off"><button class="btn sm ghost" style="width:auto" data-act="ktLine">Add</button></div>
        <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" style="width:auto" data-act="ktFood">${ic('search')} From the food list</button><button class="btn sm ghost" style="width:auto" data-act="ktSay">${ic('mic')} Describe them</button><button class="btn sm ghost hide" style="width:auto" data-act="ktMatch" id="ktMatch">${ic('spark')} Work out the nutrition</button></div>
        <p class="tiny muted">An ingredient from the food list carries its figures. A line you type does not until you ask for it to be worked out, and you check every match before it is kept.</p></div>
      <div class="card stack" id="ktPerBox"></div>
      <label class="f">Method, one step on each line<textarea class="inp" id="ktSteps" rows="7" maxlength="6000" data-on="ktIn" placeholder="Cook the rice.&#10;Fry the chicken until golden.&#10;Stir the greens through and serve.">${esc((KT.ed.b.steps || []).join('\n'))}</textarea></label>
      <label class="f">Allergens and anything to watch for, optional<input class="inp" id="ktAl" maxlength="200" value="${esc(KT.ed.b.al || '')}" data-on="ktIn" placeholder="Contains nuts and milk"><small class="muted">Shown to the client as your own note. Ember does not check it.</small></label>
      <label class="f">A note from you, optional<textarea class="inp" id="ktNote" rows="2" maxlength="400" data-on="ktIn" placeholder="Doubles well. Keeps three days in the fridge.">${esc(KT.ed.b.note || '')}</textarea></label>
      <label class="f">Where it is from, optional<input class="inp" id="ktUrl" type="url" maxlength="300" value="${esc(KT.ed.b.url || '')}" autocapitalize="off" spellcheck="false" data-on="ktIn" placeholder="https://"></label>
      ${ktSendCards(it, 'Logged it')}</div>
      <div class="lib-pv"><div class="tiny muted" style="margin-bottom:6px">What your client sees</div><div class="phone" id="ktPrev"></div></div></div>
    <div class="sheet-f row" style="gap:8px">${it.id ? `<button class="btn ghost" style="width:auto" data-act="ktDel">Delete</button>` : ''}<button class="btn" data-act="ktSave" id="ktGo">${it.id ? 'Save' : 'Save recipe'}</button></div>`,
    true,
  );
  box.parentElement.classList.add('lib-dlg');
  const ln = /** @type {HTMLInputElement} */ ($('#ktLn'));
  ln.onkeydown = e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      A.ktLine();
    }
  };
  ktRecipeDraw();
}
/* the parts of the recipe editor that change as it is filled in */
function ktRecipeDraw() {
  const ed = KT.ed,
    b = ed.b,
    typed = b.items.filter(x => x.k == null).length;
  $('#ktTags').innerHTML = [...new Set(KT_TAGS.concat(b.tags || []))]
    .map(
      t =>
        `<button class="chip-b" data-act="ktTag" data-t="${esc(t)}" aria-pressed="${(b.tags || []).includes(t)}">${esc(t)}</button>`,
    )
    .join('');
  $('#ktIngN').textContent = b.items.length ? ktPlural(b.items.length, 'ingredient') : '';
  // each ingredient opens to change how much, swap the food, make it optional or remove it
  $('#ktIng').innerHTML = b.items.length
    ? ingGroups(
        b.items,
        (x, i) =>
          `<div class="kt-ingr"><button class="kt-ingb grow" data-act="ktIngOpen" data-i="${i}" aria-label="Change ${esc(x.n)}"><span class="ell" style="display:block">${esc(x.n)}</span><small class="muted">${x.k != null ? `${x.g ? fmt(x.g) + ' g' + (x.opt ? ' a serving' : '') + ' · ' : ''}${fmt(x.k)} kcal · ${r0(x.p)} g protein` : 'No figures'}</small></button>${x.k != null ? srcBadge(x.src) : ''}<button class="icon-btn" data-act="ktIngDel" data-i="${i}" aria-label="Remove ${esc(x.n)}">${ic('x')}</button></div>`,
      )
    : '<p class="small muted">None yet.</p>';
  $('#ktMatch').classList.toggle('hide', !typed);
  const pic = b.photo || ed.picUrl;
  $('#ktPicBox').innerHTML = ed.picUrl
    ? `<span class="kt-pic sq on" style="background-image:url('${ed.picUrl}')"></span>`
    : picHtml(b.photo, 'camera', 'sq');
  $('#ktPicL').textContent = pic ? 'Change the photo' : 'Add a photo';
  $('#ktPicX').classList.toggle('hide', !pic);
  ktPerDraw();
  ktPrevDraw();
}
function ktPerDraw() {
  const b = KT.ed.b,
    per = ktPer({ ...b, hand: false }),
    box = $('#ktPerBox');
  if (!box) return;
  box.innerHTML = `<div class="between"><h2>A serving</h2><button class="link" data-act="ktHand">${b.hand ? 'Work it out from the ingredients' : 'Type the figures yourself'}</button></div>${
    b.hand
      ? `<div class="grid4 kt-hand">${[
          ['k', 'kcal'],
          ['p', 'Protein, g'],
          ['c', 'Carbs, g'],
          ['f', 'Fat, g'],
        ]
          .map(
            ([k, l]) =>
              `<label class="f">${l}<input class="inp" id="ktP${k}" inputmode="decimal" value="${(b.per || {})[k] || ''}" data-on="ktIn"></label>`,
          )
          .join(
            '',
          )}</div><p class="tiny muted">Shown to the client as your own figures. A serving they log from this recipe is marked as entered by hand.</p>`
      : per
        ? `<div class="grid4 kt-fig"><span><b class="tn">${fmt(per.k)}</b>kcal</span><span><b class="tn">${r0(per.p)} g</b>protein</span><span><b class="tn">${r0(per.c)} g</b>carbs</span><span><b class="tn">${r0(per.f)} g</b>fat</span></div>${withWords(per.k, b.items) ? `<p class="small" id="ktWith">A serving comes to ${esc(withWords(per.k, b.items))}.</p>` : ''}<p class="tiny muted">Added up from ${per.n === per.of ? 'the ingredients' : per.n + ' of the ' + per.of + ' ingredients: the rest carry no figures'} and shared between ${b.sv || 1}.</p>`
        : `<p class="small muted">No figures yet. Add ingredients from the food list, have typed lines worked out, or type the figures yourself.</p>`
  }`;
}
/* the boxes, read back into the recipe being edited */
function ktSync() {
  const ed = KT.ed,
    v = id => (($(id) || {}).value || '').trim();
  if (!ed || ed.kind !== 'recipe' || !$('#ktT')) return;
  const b = ed.b;
  b.sv = clamp(Math.round(num(v('#ktSv'), 1) * 4) / 4, 0.25, 100) || 1;
  b.mins = clamp(r0(num(v('#ktMin'))), 0, 1440) || 0;
  b.steps = v('#ktSteps')
    .split('\n')
    .map(s =>
      s
        .trim()
        .replace(/^\d+[.)]\s*/, '')
        .slice(0, 400),
    )
    .filter(Boolean)
    .slice(0, 40);
  b.al = v('#ktAl').slice(0, 200);
  b.note = v('#ktNote').slice(0, 400);
  b.url = safeUrl(v('#ktUrl')) || '';
  if (b.hand)
    b.per = {
      k: clamp(r0(num(v('#ktPk'))), 0, 5000),
      p: clamp(r1(num(v('#ktPp'))), 0, 400),
      c: clamp(r1(num(v('#ktPc'))), 0, 900),
      f: clamp(r1(num(v('#ktPf'))), 0, 400),
    };
}
function ktPrevDraw() {
  const p = $('#ktPrev'),
    ed = KT.ed;
  if (!p || !ed) return;
  const title = (($('#ktT') || {}).value || '').trim() || 'Name';
  const it = { id: '', kind: ed.kind, title, body: ed.b, _pic: ed.picUrl };
  p.innerHTML = `<div class="ph-h">${esc(title)}</div><div class="ph-b">${ed.kind === 'recipe' ? ktRecipeHtml(it, false) : ktBookHtml(it, false)}</div>`;
}
I.ktIn = () => {
  ktSync();
  if (KT.ed.kind === 'recipe' && !KT.ed.b.hand) ktPerDraw();
  ktPrevDraw();
};
A.ktTag = ({ t }) => {
  const b = KT.ed.b;
  b.tags = (b.tags || []).includes(t) ? b.tags.filter(x => x !== t) : (b.tags || []).concat(t).slice(0, 6);
  ktRecipeDraw();
};
A.ktTagAdd = () => {
  const el = /** @type {HTMLInputElement} */ ($('#ktTagNew')),
    t = el.value.trim().slice(0, 24);
  if (!t) return;
  el.value = '';
  if (!(KT.ed.b.tags || []).includes(t)) KT.ed.b.tags = (KT.ed.b.tags || []).concat(t).slice(0, 6);
  ktRecipeDraw();
};
A.ktLine = () => {
  const el = /** @type {HTMLInputElement} */ ($('#ktLn')),
    n = el.value.trim().slice(0, 80);
  if (!n) return;
  if (KT.ed.b.items.length >= 40) return toast('That is as many ingredients as one recipe holds.');
  el.value = '';
  KT.ed.b.items.push({ n });
  ktRecipeDraw();
  el.focus();
};
A.ktIngDel = ({ i }) => {
  KT.ed.b.items.splice(+i, 1);
  ktRecipeDraw();
};
A.ktIngOpen = ({ i }) => {
  ktSync();
  const b = KT.ed.b,
    x = b.items[+i];
  if (!x) return;
  ingOpen(
    { food: ingFood(x), g: x.g || 0, opt: !!x.opt, n: x.n },
    next => {
      if (!KT.ed || KT.ed.b !== b) return;
      if (!next) b.items.splice(+i, 1);
      else if (next.food && next.g > 0) b.items[+i] = ktIng(ingSaved(next));
      else if (next.food) b.items[+i] = { n: next.food.n, ...(next.opt ? { opt: 1 } : {}) };
      else {
        const y = { ...x, n: next.n || x.n };
        if (next.opt) y.opt = 1;
        else delete y.opt;
        b.items[+i] = y;
      }
      ktRecipeDraw();
    },
    { sv: b.sv || 1, who: 'your client' },
  );
};
A.ktFood = () =>
  openAdd({
    title: 'Add an ingredient',
    raw: true,
    pick: (food, g) => {
      KT.ed.b.items.push(ktIng(portion(food, g)));
      ktRecipeDraw();
    },
  });
A.ktSay = () =>
  openSay({
    title: 'Describe the ingredients',
    onDone: es => {
      es.forEach(e => KT.ed.b.items.push(ktIng(e)));
      ktRecipeDraw();
    },
  });
/* typed lines go through the same describe-and-check step as a meal: the coach sees each match first */
A.ktMatch = () => {
  const typed = KT.ed.b.items.filter(x => x.k == null);
  if (!typed.length) return;
  openSay({
    title: 'Check the ingredients',
    seed: typed.map(x => x.n).join('\n'),
    onDone: es => {
      KT.ed.b.items = KT.ed.b.items.filter(x => x.k != null).concat(es.map(ktIng));
      ktRecipeDraw();
    },
  });
  A.sayGo();
};
A.ktHand = () => {
  ktSync();
  const b = KT.ed.b,
    per = ktPer({ ...b, hand: false });
  b.hand = !b.hand;
  if (b.hand && !(b.per && b.per.k) && per) b.per = { k: per.k, p: per.p, c: per.c, f: per.f };
  ktPerDraw();
  ktPrevDraw();
};
A.ktPic = async () => {
  const file = await pickFile('image/jpeg,image/png,image/webp');
  if (!file || !KT.ed) return;
  try {
    const blob = await fitPhoto(file);
    if (KT.ed.picUrl) URL.revokeObjectURL(KT.ed.picUrl);
    KT.ed.pic = blob;
    KT.ed.picUrl = URL.createObjectURL(blob);
    if (KT.ed.kind === 'recipe') ktRecipeDraw();
    else ktPicDraw();
  } catch (e) {
    toast('That picture could not be read. Try a JPEG or a PNG.');
  }
};
A.ktPicX = () => {
  const ed = KT.ed;
  if (ed.picUrl) URL.revokeObjectURL(ed.picUrl);
  ed.pic = null;
  ed.picUrl = '';
  delete ed.b.photo;
  if (ed.kind === 'recipe') ktRecipeDraw();
  else ktPicDraw();
};
/* the photo row of a book */
function ktPicDraw() {
  const ed = KT.ed,
    pic = ed.b.photo || ed.picUrl;
  if (!$('#ktPicBox')) return;
  $('#ktPicBox').innerHTML = ed.picUrl
    ? `<span class="kt-pic sq on" style="background-image:url('${ed.picUrl}')"></span>`
    : picHtml(ed.b.photo, 'camera', 'sq');
  $('#ktPicL').textContent = pic ? 'Change the cover' : 'Add a cover';
  $('#ktPicX').classList.toggle('hide', !pic);
  ktPrevDraw();
}
/* a new photo is stored, and the one it replaces is removed */
async function ktPicSave(api) {
  const ed = KT.ed;
  if (ed.pic) ed.b.photo = await api.fileUp(ed.pic, 'jpg', 'image/jpeg');
  if (ed.was && ed.was !== ed.b.photo) await api.filesDel([ed.was]).catch(() => {});
}
async function ktDone(msg) {
  await libRefresh();
  if (KT.ed && KT.ed.picUrl) URL.revokeObjectURL(KT.ed.picUrl);
  closeSheet();
  render();
  toast(msg, 'good');
}
const ktSentWords = (aud, what) => {
  const n = aud.all ? libClients().length : audLinks(aud).length;
  return aud.all
    ? `Saved. Every client has ${what}, and each new one will.`
    : n
      ? `Saved. ${ktPlural(n, 'client')} ${n === 1 ? 'has' : 'have'} ${what}.`
      : `Saved. It has not been assigned to anyone yet: Assign gives it to clients.`;
};
A.ktSave = async () => {
  const ed = KT.ed;
  if (ed.kind === 'book') return ktBookSave();
  if (ed.kind === 'file') return ktFileSave();
  ktSync();
  const title = ($('#ktT').value || '').trim().slice(0, 80),
    b = ed.b;
  if (!title) return toast('Give the recipe a name.');
  if (!b.items.length && !b.steps.length) return toast('Add the ingredients or the method.');
  if (b.items.length && b.items.every(x => x.opt)) return toast('Add at least one ingredient that is not optional.');
  if (b.hand && !(b.per && b.per.k))
    return toast('Type the calories for a serving, or work them out from the ingredients.');
  const go = $('#ktGo');
  go.disabled = true;
  try {
    const api = await cgApi();
    await ktPicSave(api);
    const body = {
      sv: b.sv || 1,
      ...(b.mins ? { mins: b.mins } : {}),
      tags: (b.tags || []).slice(0, 6),
      items: b.items.slice(0, 40).map(ktIng),
      steps: b.steps,
      ...(b.hand ? { hand: 1, per: b.per } : {}),
      ...(b.al ? { al: b.al } : {}),
      ...(b.note ? { note: b.note } : {}),
      ...(b.url ? { url: b.url, from: b.from && b.url.includes(b.from) ? b.from : '' } : {}),
      ...(b.photo ? { photo: b.photo } : {}),
    };
    await libPut(ed.id, { kind: 'recipe', title, body, folder: '', pinned: false }, ed.aud);
    await ktDone(ktSentWords(ed.aud, 'it'));
  } catch (e) {
    go.disabled = false;
    toast(e && e.code === 'failed' && /row-level|too/i.test(e.message || '') ? 'That is too large to save.' : cgWhy(e));
  }
};
A.ktDel = async () => {
  const ed = KT.ed;
  if (!ed || !ed.id) return;
  const go = $('#ktGo');
  if (!go.dataset.sure) {
    go.dataset.sure = '1';
    return toast('This removes it for your clients too.', '', { label: 'Delete it', act: 'ktDel' });
  }
  try {
    const api = await cgApi(),
      it = LIB.items.find(x => x.id === ed.id),
      b = (it && it.body) || {};
    await api.itemsDel([ed.id]);
    await api.filesDel([b.path, b.photo].filter(Boolean)).catch(() => {});
    if (CO.libAud) delete CO.libAud[ed.id];
    saveCO();
    await libRefresh();
    closeSheet();
    render();
    toast('Deleted.');
  } catch (e) {
    toast(cgWhy(e));
  }
};

/* ---------- the coach: a book ---------- */
function ktBookEditor(it) {
  const b = clone(it.body || {});
  KT.ed = {
    id: it.id,
    kind: 'book',
    aud: ktAudOf(it),
    b: { about: '', ids: [], ...b },
    was: b.photo || '',
    pic: null,
    picUrl: '',
  };
  const recipes = LIB.items.filter(x => x.kind === 'recipe');
  const box = openSheet(
    `${sh(it.id ? 'Change the book' : 'A recipe book')}<div class="sheet-b lib-ed"><div class="stack">
      <label class="f">Name<input class="inp" id="ktT" maxlength="80" value="${esc(it.title)}" autocomplete="off" data-on="ktBkIn" placeholder="High-protein breakfasts"></label>
      <div class="row" style="gap:12px;align-items:center"><span id="ktPicBox"></span><div class="stack" style="gap:6px"><button class="btn sm ghost" data-act="ktPic">${ic('camera')} <span id="ktPicL"></span></button><button class="link hide" data-act="ktPicX" id="ktPicX" style="align-self:flex-start">Remove the cover</button></div></div>
      <label class="f">What it is, optional<textarea class="inp" id="ktAbout" rows="3" maxlength="600" data-on="ktBkIn" placeholder="Ten breakfasts over 30 g of protein, none over ten minutes.">${esc(KT.ed.b.about || '')}</textarea></label>
      <div class="f">The recipes in it${
        recipes.length
          ? `<div class="stack" style="gap:6px;margin-top:6px">${recipes.map(r => `<button class="chk" data-act="ktBkPick" data-id="${r.id}" aria-pressed="${KT.ed.b.ids.includes(r.id) ? 'true' : 'false'}"><span class="tb"></span><span>${esc(r.title)}<small class="muted" style="display:block;font-weight:400">${esc(ktSub(r))}</small></span></button>`).join('')}</div>`
          : `<p class="small muted" style="margin-top:6px">You have no recipes yet. Save the book, add recipes, and come back to put them in it.</p>`
      }</div>
      ${ktSendCards(it, 'Finished')}<p class="tiny muted">Whoever gets the book gets the recipes in it too.</p></div>
      <div class="lib-pv"><div class="tiny muted" style="margin-bottom:6px">What your client sees</div><div class="phone" id="ktPrev"></div></div></div>
    <div class="sheet-f row" style="gap:8px">${it.id ? `<button class="btn ghost" style="width:auto" data-act="ktDel">Delete</button>` : ''}<button class="btn" data-act="ktSave" id="ktGo">${it.id ? 'Save' : 'Save book'}</button></div>`,
    true,
  );
  box.parentElement.classList.add('lib-dlg');
  ktPicDraw();
}
I.ktBkIn = () => {
  KT.ed.b.about = ($('#ktAbout').value || '').trim().slice(0, 600);
  ktPrevDraw();
};
A.ktBkPick = ({ id }, el) => {
  const b = KT.ed.b,
    on = !b.ids.includes(id);
  b.ids = on ? b.ids.concat(id).slice(0, 60) : b.ids.filter(x => x !== id);
  el.setAttribute('aria-pressed', String(b.ids.includes(id)));
  ktPrevDraw();
};
async function ktBookSave() {
  const ed = KT.ed,
    title = ($('#ktT').value || '').trim().slice(0, 80);
  if (!title) return toast('Give the book a name.');
  const go = $('#ktGo');
  go.disabled = true;
  try {
    const api = await cgApi();
    await ktPicSave(api);
    const ids = ed.b.ids.filter(id => LIB.items.some(x => x.id === id && x.kind === 'recipe'));
    await libPut(
      ed.id,
      {
        kind: 'book',
        title,
        body: {
          about: ($('#ktAbout').value || '').trim().slice(0, 600),
          ids,
          ...(ed.b.photo ? { photo: ed.b.photo } : {}),
        },
        folder: '',
        pinned: false,
      },
      ed.aud,
    );
    await ktSpread(ids, ed.aud);
    await ktDone(ktSentWords(ed.aud, 'the book and its recipes'));
  } catch (e) {
    go.disabled = false;
    toast(cgWhy(e));
  }
}

/* ---------- the coach: a file ---------- */
A.ktUpload = async ({ area } = {}) => {
  if (!libOn()) return toast('Sign in and invite a client first: files are kept with your account.');
  const file = await pickFile(Object.keys(KT_FILE_TYPES).join(','));
  if (!file) return;
  if (!KT_FILE_TYPES[file.type])
    return toast('That kind of file cannot be uploaded. Use a PDF, a JPEG, a PNG or a WebP.');
  if (file.size > KT_FILE_MAX)
    return toast('That file is over 25 MB. Make it smaller, or share it as a link in the vault.');
  closeAll();
  ktFileEditor(
    {
      id: '',
      kind: 'file',
      title: file.name
        .replace(/\.[a-z0-9]+$/i, '')
        .replace(/[_-]+/g, ' ')
        .slice(0, 80),
      body: {
        name: file.name.slice(0, 120),
        size: file.size,
        type: file.type,
        note: '',
        ...(area === undefined ? { area: 'food' } : area ? { area } : {}),
      },
      to_all: false,
    },
    file,
  );
};
A.ktUploadVault = () => A.ktUpload({ area: '' });
function ktFileEditor(it, file) {
  const b = it.body || {};
  KT.ed = { id: it.id, kind: 'file', aud: ktAudOf(it), b: clone(b), file };
  openSheet(
    `${sh(it.id ? 'Change the file' : 'Upload a file')}<div class="sheet-b"><div class="row" style="gap:12px;align-items:center">${picHtml(b.type !== 'application/pdf' ? b.path : '', 'upload', 'sq')}<div style="min-width:0"><b class="ell" style="display:block">${esc(b.name || '')}</b><span class="small muted">${esc(ktFileWords(b))}</span></div></div>
      <label class="f">Title<input class="inp" id="ktT" maxlength="80" value="${esc(it.title)}" autocomplete="off" placeholder="Winter recipe book"></label>
      <label class="f">A line about it, optional<input class="inp" id="ktFN" maxlength="200" value="${esc(b.note || '')}" placeholder="Forty recipes, each under 500 kcal"></label>
      ${it.id ? `<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-act="foodOpen" data-id="${it.id}" style="width:auto">${ic('link')} Open the file</button>${b.type === 'application/pdf' && AI.sample ? `<button class="btn sm ghost" data-act="ktPdf" data-id="${it.id}" style="width:auto" id="ktPdfFrom">${ic('spark')} Pull the recipes out of it</button>` : ''}</div>` : ''}
      ${ktSendCards(it, 'Finished')}
      <p class="tiny muted">Only you and the clients you send it to can open it, through a link that lasts a few hours. Upload only what you have the right to share.</p></div>
    <div class="sheet-f row" style="gap:8px">${it.id ? `<button class="btn ghost" style="width:auto" data-act="ktDel">Delete</button>` : ''}<button class="btn" data-act="ktSave" id="ktGo">${it.id ? 'Save' : 'Upload'}</button></div>`,
    true,
  );
}
async function ktFileSave() {
  const ed = KT.ed,
    title = ($('#ktT').value || '').trim().slice(0, 80);
  if (!title) return toast('Give it a title.');
  const go = $('#ktGo');
  go.disabled = true;
  if (ed.file) go.textContent = 'Uploading…';
  try {
    const api = await cgApi(),
      body = { ...ed.b, note: ($('#ktFN').value || '').trim().slice(0, 200) };
    if (ed.file) body.path = await api.fileUp(ed.file, KT_FILE_TYPES[ed.file.type], ed.file.type);
    try {
      await libPut(ed.id, { kind: 'file', title, body, folder: '', pinned: false }, ed.aud);
    } catch (e) {
      if (ed.file) await api.filesDel([body.path]).catch(() => {}); // no file is left behind without its entry
      throw e;
    }
    await ktDone(ed.file ? ktSentWords(ed.aud, 'it').replace('Saved.', 'Uploaded.') : ktSentWords(ed.aud, 'it'));
    // a new file is listed with the other files, wherever it was uploaded from
    if (ed.file && S.tab !== 'vault' && lbIsTab(S.tab)) A.lbShelf({ s: 'vault' });
  } catch (e) {
    go.disabled = false;
    go.textContent = ed.id ? 'Save' : 'Upload';
    toast(
      /exceed|too large|size/i.test((e && e.message) || '')
        ? 'That file is too large.'
        : /policy|security/i.test((e && e.message) || '')
          ? 'You have reached the number of files one coach can keep. Delete one you no longer use.'
          : cgWhy(e),
    );
  }
}

/* ---------- the client: what their coach sent, in the Coach space and on a page of its own ---------- */
const foodMine = () => {
  libMine(); // asks the server again when what is held is stale
  return (CG.lib || []).filter(isFood);
};
function foodSpaceHtml(who) {
  const all = foodMine();
  if (!all.length) return '';
  const n = k => all.filter(x => x.kind === k).length,
    fresh = all.filter(x => !x.opened).length,
    words = [
      n('recipe') ? ktPlural(n('recipe'), 'recipe') : '',
      n('book') ? ktPlural(n('book'), 'book') : '',
      n('menu') ? ktPlural(n('menu'), 'meal plan') : '',
      n('file') ? ktPlural(n('file'), 'file') : '',
    ]
      .filter(Boolean)
      .join(', '),
    top = all
      .filter(x => x.kind !== 'recipe' || !all.some(m => m.kind === 'menu'))
      .concat(all.filter(x => x.kind === 'recipe' && all.some(m => m.kind === 'menu')))
      .slice(0, 3);
  return `<div class="grp">Recipes and meal plans from ${who}</div><div class="kt-grid" id="cgFoodTop">${top.map(it => ktCard(it, 'foodOpen', true)).join('')}</div><button class="btn ghost" data-act="cgFood" id="cgFoodAll">${ic('fork')} See all: ${words}${fresh ? ` · ${fresh} new` : ''}</button>`;
}
A.cgFood = ({ tab } = {}) => {
  if (tab) KT.ctab = tab;
  openSheet(`${sh('From ' + CG.coach.coach_name)}<div class="sheet-b" id="cfBody"></div>`, true);
  sheets[sheets.length - 1]._onClose = coachSpaceRedraw;
  cgFoodDraw();
};
SEG.cgFoodTab = v => {
  KT.ctab = v;
  KT.ctag = '';
  cgFoodDraw();
};
function cgFoodDraw() {
  const box = $('#cfBody');
  if (!box) return;
  const all = foodMine(),
    kinds = KT_TABS.filter(([k]) => all.some(x => x.kind === k));
  if (!kinds.some(([k]) => k === KT.ctab)) KT.ctab = (kinds[0] || ['recipe'])[0];
  const mine = all.filter(x => x.kind === KT.ctab),
    q = KT.cq.trim().toLowerCase(),
    tags = KT.ctab === 'recipe' ? [...new Set(mine.flatMap(it => (it.body || {}).tags || []))].sort() : [],
    list = mine.filter(
      it =>
        (!q || (it.title + ' ' + ((it.body || {}).tags || []).join(' ')).toLowerCase().includes(q)) &&
        (!KT.ctag || ((it.body || {}).tags || []).includes(KT.ctag)),
    );
  box.innerHTML = `${
    kinds.length > 1
      ? segHtml(
          'cgFoodTab',
          kinds.map(([k, l]) => [k, l + ' · ' + all.filter(x => x.kind === k).length]),
          KT.ctab,
        )
      : ''
  }
    ${mine.length > 8 ? `<div class="searchbar">${ic('search')}<input id="cfQ" type="text" placeholder="Search" autocomplete="off" data-on="cfQ" value="${esc(KT.cq)}"></div>` : ''}
    ${tags.length ? `<div class="chips">${tags.map(t => `<button class="chip-b" data-act="cgFoodTag" data-t="${esc(t)}" aria-pressed="${KT.ctag === t}">${esc(t)}</button>`).join('')}</div>` : ''}
    ${list.length ? `<div class="kt-grid">${list.map(it => ktCard(it, 'foodOpen', true)).join('')}</div>` : `<p class="empty">${all.length ? 'Nothing matches that.' : 'Nothing here yet.'}</p>`}
    <p class="tiny muted">From ${esc(CG.coach.coach_name)}. Your coach is told when you open one of these, and when you log a serving of a recipe. General guidance, not medical advice.</p>`;
}
I.cfQ = el => {
  KT.cq = el.value;
  const at = el.selectionStart;
  cgFoodDraw();
  const again = /** @type {HTMLInputElement} */ ($('#cfQ'));
  if (again) {
    again.focus();
    again.setSelectionRange(at, at);
  }
};
A.cgFoodTag = ({ t }) => {
  KT.ctag = KT.ctag === t ? '' : t;
  cgFoodDraw();
};
const foodRedraw = () => {
  cgFoodDraw();
  coachSpaceRedraw();
};
/* open one: a recipe to cook and log, a book, a menu, or a file */
A.foodOpen = async ({ id }) => {
  const it = ktItem(id);
  if (!it) return toast('That is no longer here.');
  const coach = isCoach(),
    who = coach ? '' : esc(CG.coach.coach_name);
  if (!coach) libMark(id);
  if (it.kind === 'file') {
    openSheet(
      `${sh(it.title)}<div class="sheet-b" id="foBody"><div class="busy"><div class="spinner"></div>Getting it ready</div></div>`,
    );
    if (!coach) sheets[sheets.length - 1]._onClose = foodRedraw;
    const b = it.body || {};
    let url = '';
    try {
      url = (await (await cgApi()).fileUrls([b.path]))[b.path] || '';
    } catch (e) {}
    if (!$('#foBody')) return;
    $('#foBody').innerHTML = url
      ? `${b.type !== 'application/pdf' ? `<span class="kt-pic big on" style="background-image:url('${url}')"></span>` : ''}${b.note ? `<p class="small">${esc(b.note)}</p>` : ''}<a class="btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer" id="foOpen">${ic('link')} Open ${b.type === 'application/pdf' ? 'the PDF' : 'it full size'}</a><p class="tiny muted">${esc(b.name || '')}${b.size ? ' · ' + ktSize(b.size) : ''}. It opens in a new tab.${coach ? '' : ' From ' + who + '.'}</p>`
      : `<p class="empty">That file could not be opened. ${coach ? 'Check your connection and try again.' : 'It may have been taken back. Ask ' + who + '.'}</p>`;
    return;
  }
  if (it.kind === 'menu') {
    return A.mpOpen({ id });
  }
  const body = it.kind === 'recipe' ? ktRecipeHtml(it, !coach) : ktBookHtml(it, !coach);
  let foot = '';
  if (it.kind === 'recipe' && !coach) {
    const per = ktPer(it.body || {}),
      b = it.body || {},
      canKeep = per && !per.hand && per.n === per.of && b.items.every(x => x.g);
    KT.meal = KT.meal || mealNow();
    const os =
      !per || per.hand ? [] : (b.items || []).map((x, i) => [x, i]).filter(([x]) => x.opt && x.g > 0 && x.k != null);
    KT.with = {};
    foot = per
      ? `<div class="sheet-f stack" style="gap:8px">${segHtml('foodMeal', Object.entries(MEALS), KT.meal)}${os.length ? `<div class="chips" id="foWith">${os.map(([x, i]) => `<button class="chip-b" data-act="foodWith" data-i="${i}" aria-pressed="false">With ${esc(optName(x.n))}</button>`).join('')}</div>` : ''}<div class="row kt-acts"><button class="btn ember" data-act="foodLog" data-id="${it.id}" id="foLog">Log a serving</button>${canKeep ? `<button class="btn ghost" data-act="foodKeep" data-id="${it.id}" id="foKeep" style="width:auto" ${S.recipes['co' + it.id] ? 'disabled' : ''}>${S.recipes['co' + it.id] ? 'Saved' : 'Save to my recipes'}</button>` : ''}</div></div>`
      : '';
  }
  const box = openSheet(
    `${sh(it.title)}<div class="sheet-b" id="foBody">${body}${coach ? '' : `<p class="tiny muted">From ${who}. General guidance, not medical advice.</p>`}</div>${foot}`,
    true,
  );
  if (it.kind === 'recipe') box.parentElement.classList.add('kt-dlg'); // room for the method beside the ingredients
  if (!coach) sheets[sheets.length - 1]._onClose = foodRedraw;
};
SEG.foodMeal = v => {
  KT.meal = v;
};
A.foodWith = ({ i }, el) => {
  KT.with = KT.with || {};
  KT.with[i] = !KT.with[i];
  el.setAttribute('aria-pressed', String(KT.with[i]));
};
/* a serving into the diary: with the recipe's own figures where Ember worked them out, and marked as entered
   by hand where they are the coach's */
async function foodLogEntry(name, per, m, sv, hand) {
  const x = k => (per[k] || 0) * sv;
  await logEntries(
    [
      {
        n: name,
        b: '',
        g: hand ? 0 : r0(x('g')),
        k: r0(x('k')),
        p: r1(x('p')),
        c: r1(x('c')),
        f: r1(x('f')),
        fi: r1(x('fi')),
        su: r1(x('su')),
        sf: r1(x('sf')),
        na: r0(x('na')),
        src: hand ? 'Q' : 'R',
        m,
        u: sv === 1 ? '1 serving' : sv + ' servings',
      },
    ],
    undefined,
    { keep: true, quiet: true },
  );
  render();
  toast(`Logged to ${MEALS[m].toLowerCase()}${S.date === today() ? '' : ' on ' + niceDate(S.date)}.`, 'good');
}
A.foodLog = async ({ id }, el) => {
  const it = ktItem(id),
    per = it && ktPer(it.body || {});
  if (!per || LENS) return;
  el.disabled = true;
  const m = KT.meal || mealNow(),
    withs = ((it.body || {}).items || []).filter((x, i) => x.opt && x.g > 0 && x.k != null && KT.with && KT.with[i]);
  await foodLogEntry(it.title, per, m, 1, !!per.hand);
  // an optional part ticked in goes in as its own line, at the portion the recipe gives it
  if (withs.length)
    await logEntries(
      withs.map(x => {
        const e = { ...x, b: x.b || '', m, u: '' };
        delete e.opt;
        return e;
      }),
      undefined,
      { keep: true, quiet: true },
    );
  libMark(id, true); // the coach is told a serving was logged: that and nothing more
  el.disabled = false;
};
A.foodKeep = ({ id }, el) => {
  const it = ktItem(id);
  if (!it) return;
  const b = it.body || {},
    mine = {
      id: 'co' + it.id,
      n: it.title,
      sv: b.sv || 1,
      items: b.items.map(x => ({ ...x, b: '' })),
      ...(b.url ? { from: b.from || 'your coach', url: b.url } : {}),
    };
  S.recipes[mine.id] = mine;
  Store.put('recipes', mine.id, mine);
  el.disabled = true;
  el.textContent = 'Saved';
  toast('Saved to your recipes. Log a serving from the Add sheet any time.', 'good');
};

/* ---------- recipes read out of a PDF: the text is taken from it on the device, and Ember AI lays the recipes out ---------- */
const PDF_PART = 12000; // the most text sent in one request
const PDF_PARTS = 6; // and the most requests one document may take
/* the words on each page of a PDF, read in the browser. A scanned book is pictures of pages and gives none. */
async function pdfText(buf) {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjs.GlobalWorkerOptions.workerSrc)
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  const doc = await pdfjs.getDocument({ data: buf }).promise,
    pages = [];
  for (let n = 1; n <= Math.min(doc.numPages, 200); n++) {
    const page = await doc.getPage(n),
      tc = await page.getTextContent();
    pages.push(
      tc.items
        .map(i => (i.str || '') + (i.hasEOL ? '\n' : ' '))
        .join('')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/[ \t]{2,}/g, ' ')
        .trim(),
    );
  }
  return { pages, total: doc.numPages };
}
/* pages gathered into parts no longer than one request takes, never splitting a page unless it alone is too long */
function pdfParts(pages) {
  const parts = [];
  let cur = '';
  for (const p of pages.filter(Boolean)) {
    for (let at = 0; at < p.length; at += PDF_PART) {
      const piece = p.slice(at, at + PDF_PART);
      if (cur && cur.length + piece.length + 2 > PDF_PART) {
        parts.push(cur);
        cur = '';
      }
      cur += (cur ? '\n\n' : '') + piece;
    }
  }
  if (cur) parts.push(cur);
  return parts;
}
let PDFR = null;
A.ktPdf = async ({ id } = {}) => {
  if (!libOn()) return toast('Sign in and invite a client first: recipes are kept with your account.');
  if (!AI.sample) return toast('Reading recipes out of a document needs Ember AI, which is not available here.');
  let buf = null,
    name = '';
  try {
    if (id) {
      const it = LIB.items.find(x => x.id === id),
        b = (it && it.body) || {};
      if (!it || b.type !== 'application/pdf') return;
      name = it.title;
      toast('Opening the document');
      const url = (await (await cgApi()).fileUrls([b.path]))[b.path];
      if (!url) throw new Error('gone');
      buf = await (await fetch(url)).arrayBuffer();
    } else {
      const file = await pickFile('application/pdf');
      if (!file) return;
      if (file.type !== 'application/pdf') return toast('Choose a PDF.');
      if (file.size > KT_FILE_MAX) return toast('That file is over 25 MB.');
      name = file.name.replace(/\.pdf$/i, '');
      buf = await file.arrayBuffer();
    }
  } catch (e) {
    return toast('That document could not be opened. Check your connection and try again.');
  }
  closeAll();
  openSheet(
    `${sh('Recipes from a PDF')}<div class="sheet-b" id="pdfBody"><div class="busy"><div class="spinner"></div>Reading the pages</div></div>`,
    true,
  );
  let read;
  try {
    read = await pdfText(buf);
  } catch (e) {
    if ($('#pdfBody'))
      $('#pdfBody').innerHTML =
        `<p class="empty">That PDF could not be read. If it is protected with a password, save a copy without one and try again.</p>`;
    return;
  }
  if (!$('#pdfBody')) return;
  const parts = pdfParts(read.pages),
    chars = read.pages.join('').length;
  if (chars < 200) {
    $('#pdfBody').innerHTML =
      `<p class="empty">No words could be read from that PDF. A scanned book is pictures of its pages, which cannot be read this way. You can still upload it as a file for your clients, and write the recipes you want in Ember.</p>`;
    return;
  }
  PDFR = { name, parts: parts.slice(0, PDF_PARTS), all: parts.length, pages: read.total, found: [] };
  $('#pdfBody').innerHTML =
    `<p>${esc(name)}: ${read.total} page${read.total === 1 ? '' : 's'} with words on ${read.pages.filter(Boolean).length}.</p>
    <p class="small">Ember AI reads the text and lays out each recipe it finds: its name, servings, ingredients and method, as the document has them. It adds no calories or nutrition; you work those out afterwards, recipe by recipe. Nothing is sent to a client.</p>
    <p class="small muted">This takes ${PDFR.parts.length} of today's ${aiDaily()} requests${parts.length > PDF_PARTS ? `, and reads the first ${PDF_PARTS} parts of ${parts.length}: a long book is read in more than one go` : ''}. The text of the document is sent to Ember AI to be read. Read a document only if it is yours to use.</p>
    <button class="btn ember" data-act="ktPdfGo" id="pdfGo">${ic('spark')} Read the recipes</button>`;
};
/* the same reader for words that came from somewhere else: a coach's own material (08xc-context.js) */
function ktReadWords(name, text) {
  if (!AI.sample) return toast('Reading recipes needs Ember AI, which is not available here.');
  const parts = pdfParts([String(text || '')]);
  if (!parts.length) return;
  closeAll();
  PDFR = { name, parts: parts.slice(0, PDF_PARTS), all: parts.length, pages: 0, found: [] };
  openSheet(
    `${sh('Recipes from ' + name)}<div class="sheet-b" id="pdfBody"><p class="small">Ember AI reads the text and lays out each recipe it finds: its name, servings, ingredients and method, as written. It adds no calories or nutrition; you work those out afterwards, recipe by recipe. Nothing is sent to a client.</p>
    <p class="small muted">This takes ${PDFR.parts.length} of today's ${aiDaily()} requests${parts.length > PDF_PARTS ? `, and reads the first ${PDF_PARTS} parts of ${parts.length}` : ''}.</p>
    <button class="btn ember" data-act="ktPdfGo" id="pdfGo">${ic('spark')} Read the recipes</button></div>`,
    true,
  );
}
A.ktPdfGo = async () => {
  const body = $('#pdfBody');
  if (!body || !PDFR) return;
  const seen = new Set();
  for (let i = 0; i < PDFR.parts.length; i++) {
    if (!$('#pdfBody')) return; // closed part-way: what was read is dropped
    body.innerHTML = `<div class="busy"><div class="spinner"></div>Reading part ${i + 1} of ${PDFR.parts.length}</div>${PDFR.found.length ? `<p class="small muted" style="text-align:center">${ktPlural(PDFR.found.length, 'recipe')} so far</p>` : ''}`;
    try {
      const r = await AI.sample.json(['recipes_from_text', { text: PDFR.parts[i] }], { cache: false });
      for (const x of (r && Array.isArray(r.recipes) ? r.recipes : []).slice(0, 12)) {
        const n = String((x && x.name) || '')
            .trim()
            .slice(0, 80),
          items = (Array.isArray(x.ingredients) ? x.ingredients : [])
            .map(s =>
              String(s || '')
                .trim()
                .slice(0, 80),
            )
            .filter(Boolean)
            .slice(0, 40),
          steps = (Array.isArray(x.steps) ? x.steps : [])
            .map(s =>
              String(s || '')
                .trim()
                .slice(0, 400),
            )
            .filter(Boolean)
            .slice(0, 40);
        if (!n || (!items.length && !steps.length) || seen.has(n.toLowerCase())) continue;
        seen.add(n.toLowerCase());
        PDFR.found.push({
          n,
          items,
          steps,
          sv: clamp(num(x.servings, 0), 0, 100) || 0,
          mins: clamp(r0(num(x.minutes, 0)), 0, 1440) || 0,
          on: true,
        });
      }
    } catch (e) {
      if (!PDFR.found.length) {
        if ($('#pdfBody')) body.innerHTML = `<p class="empty">${esc(aiError(e))}</p>`;
        return;
      }
      toast(aiError(e));
      break;
    }
  }
  pdfFoundDraw();
};
function pdfFoundDraw() {
  const body = $('#pdfBody');
  if (!body) return;
  const f = PDFR.found;
  body.innerHTML = f.length
    ? `<div class="banner">${ic('spark')}<span>Ember AI read these from <b>${esc(PDFR.name)}</b>. Check each against the document before you send it to anyone: a recipe can be read wrongly or cut short.</span></div>
      <div class="stack" style="gap:6px" id="pdfList">${f.map((x, i) => `<button class="chk" data-act="ktPdfPick" data-i="${i}" aria-pressed="${x.on ? 'true' : 'false'}"><span class="tb"></span><span>${esc(x.n)}<small class="muted" style="display:block;font-weight:400">${ktPlural(x.items.length, 'ingredient')} · ${ktPlural(x.steps.length, 'step')}${x.sv ? ' · serves ' + x.sv : ''}</small></span></button>`).join('')}</div>
      <button class="btn" data-act="ktPdfSave" id="pdfSave">Save the ticked recipes</button>
      <p class="tiny muted">They are saved to your recipes with no calories yet and sent to nobody. Open one to have its nutrition worked out, add a photo and tags, and choose who gets it.</p>`
    : `<p class="empty">No complete recipe was found in the words of that document. If it is laid out in pictures or tables, write the recipes you want in Ember instead.</p>`;
}
A.ktPdfPick = ({ i }, el) => {
  PDFR.found[+i].on = !PDFR.found[+i].on;
  el.setAttribute('aria-pressed', String(PDFR.found[+i].on));
};
A.ktPdfSave = async () => {
  const picked = PDFR.found.filter(x => x.on);
  if (!picked.length) return toast('Tick at least one.');
  const go = $('#pdfSave');
  go.disabled = true;
  try {
    const api = await cgApi(),
      pos = LIB.items.reduce((m, x) => Math.max(m, x.pos), 0) + 1;
    await api.itemsAdd(
      picked.map((x, i) => ({
        kind: 'recipe',
        title: x.n,
        body: {
          sv: x.sv || 1,
          ...(x.mins ? { mins: x.mins } : {}),
          items: x.items.map(n => ({ n })),
          steps: x.steps,
          tags: [],
          note: 'From ' + PDFR.name.slice(0, 80),
        },
        folder: '',
        pos: pos + i,
        to_all: false,
      })),
    );
    await libRefresh();
    closeAll();
    KT.tab = 'recipe';
    render();
    toast(
      `${ktPlural(picked.length, 'recipe')} saved, with no figures yet. Open one to work out its nutrition and send it.`,
      'good',
    );
  } catch (e) {
    go.disabled = false;
    toast(cgWhy(e));
  }
};
