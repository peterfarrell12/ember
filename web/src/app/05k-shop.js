/* ================= the shopping list (owner's approval, 8 December 2026, piece P7 of "Cillian's first feedback:
   the plan for coach and client") =================
   One list of the person's own, kept as a document of its own (Store `meta` `shop`), never copied into the
   profile or a day, so it is not in what a coach is sent or what Ember AI is told. It fills from a recipe's page,
   from a week of a meal plan, from Ember AI's week plan, and by hand; the rules (aisles, adding up, the text to
   copy) are in cookbook.js. Anything that has ingredients to offer calls shopAdd(lines, from): lines are strings
   or { n, g?, u? } (a name, grams, or a measure as written), from a short label for where they came from. */

let SHOP = { list: [] };
async function shopLoad() {
  try {
    const s = await Store.get('meta', 'shop');
    SHOP = { list: s && Array.isArray(s.list) ? s.list : [] };
  } catch (e) {
    SHOP = { list: [] };
  }
}
const shopSave = () => Store.put('meta', 'shop', { v: 1, list: SHOP.list });
/* what is still to get */
const shopLeft = () => SHOP.list.filter(x => !x.t).length;

/** Add lines to the list. Returns how many were added or changed. */
function shopAdd(lines, from = '') {
  const r = shopMerge(SHOP.list, lines, from, newId);
  if (!r.n) {
    toast('There was nothing to add.');
    return 0;
  }
  SHOP.list = r.list;
  shopSave();
  if (S.tab === 'shop') render();
  toast(`Added ${r.n === 1 ? 'one item' : r.n + ' items'} to your shopping list.`, 'good', {
    act: 'shopOpen',
    label: 'Open',
  });
  return r.n;
}
/* a recipe's ingredients, for so many servings: grams scaled, a measure written out as it is */
function shopFromItems(items, scale = 1) {
  return (items || [])
    .filter(x => x && x.n)
    .map(x => (x.g ? { n: shopName(x.n), g: x.g * scale } : { n: shopName(x.n), u: x.u || '' }));
}
/* an ingredient's name as you would write it on a list: the food data's "Chicken, breast, grilled without skin,
   meat only" is shown as its first part and the cooking left off, where the name has those parts */
function shopName(n) {
  const s = String(n || '').trim();
  if (!s.includes(',')) return s;
  const [a, b] = s.split(',').map(x => x.trim());
  return /^(raw|grilled|boiled|fried|roasted|baked|steamed|cooked|fresh)\b/i.test(b || '') || !b ? a : a + ', ' + b;
}

A.shopOpen = () => {
  closeAll();
  A.tab({ tab: 'shop' });
  scrollTo(0, 0);
};

function viewShop() {
  const left = SHOP.list.filter(x => !x.t),
    got = SHOP.list.filter(x => x.t),
    row = x =>
      `<div class="shop-r${x.t ? ' got' : ''}"><button class="chk" data-act="shopTick" data-id="${x.id}" aria-pressed="${!!x.t}"><span class="tb"></span><span class="grow" style="min-width:0"><span class="ell" style="display:block">${esc(x.n)}</span>${x.from && x.from.length ? `<small class="muted ell" style="display:block;font-weight:400">${esc(x.from.join(', '))}</small>` : ''}</span></button><button class="shop-q tn" data-act="shopEdit" data-id="${x.id}" aria-label="Change ${esc(x.n)}">${esc(shopAmount(x)) || 'Amount'}</button></div>`;
  const aisles = AISLES.map(([a, l]) => {
    const xs = left.filter(x => (x.a || 'other') === a);
    return xs.length
      ? `<div class="nv-g out">${l}</div><section class="nv-card shop-a">${xs.map(row).join('')}</section>`
      : '';
  }).join('');
  return `${nvBackHead('Shopping list', 'nutrition', 'shopHead', SHOP.list.length ? `<button class="icon-btn" data-act="shopMenu" aria-label="List options">${ic('more', 'fill')}</button>` : '')}
  <p class="small muted" style="margin:0 2px 10px">${SHOP.list.length ? 'From the recipes and meal plans you added, and what you typed. Tap an amount to change it, and tick things off as you shop.' : 'Add a recipe’s ingredients from its page, a week from your meal plan, or type an item here.'}</p>
  <div class="shop-in"><input class="inp" id="shopIn" maxlength="80" placeholder="Add an item, like 6 eggs" autocomplete="off" aria-label="Add an item"><button class="btn sm" style="width:auto" data-act="shopType">Add</button></div>
  ${shopSources()}
  <div id="shopList">${aisles || (got.length ? '<p class="empty">Everything is ticked off.</p>' : '<p class="empty">Nothing on your list yet.</p>')}
  ${got.length ? `<div class="nv-g out between"><span>In the basket · ${got.length}</span><button class="link" data-act="shopClearGot">Clear these</button></div><section class="nv-card shop-a">${got.map(row).join('')}</section>` : ''}</div>
  <p class="tiny muted" style="margin:12px 2px">Your list stays with you. It is not sent to your coach or to Ember AI.</p>`;
}
/* the ways to fill it that the person has: their coach's meal plan this week, Ember AI's week plan */
function shopSources() {
  const bs = [];
  const mp = typeof mpMineNow === 'function' ? mpMineNow() : null;
  if (mp)
    bs.push(
      `<button class="chip-b" data-act="mpShop" data-id="${mp.id}">${ic('cal')} This week of ${esc(mp.title)}</button>`,
    );
  if (P.mp && P.mp.shop && P.mp.shop.length)
    bs.push(`<button class="chip-b" data-act="shopFromMyPlan">${ic('spark')} Your week’s meal plan</button>`);
  if (
    Object.keys(S.recipes).length ||
    (typeof foodMine === 'function' && hasCoach() && foodMine().some(x => x.kind === 'recipe'))
  )
    bs.push(`<button class="chip-b" data-act="cbOpen">${ic('book')} From a recipe</button>`);
  return bs.length ? `<div class="chips" id="shopFrom" style="margin:10px 0 4px">${bs.join('')}</div>` : '';
}
/* the coach's meal plan the person is on now, if there is one: the item, for its shopping list */
function mpMineNow() {
  if (!hasCoach() || typeof foodMine !== 'function') return null;
  return foodMine().find(x => x.kind === 'menu' && x.start) || foodMine().find(x => x.kind === 'menu') || null;
}

/* typed by hand: "6 eggs", "500 g chicken", "milk" */
A.shopType = () => {
  const el = /** @type {HTMLInputElement} */ ($('#shopIn'));
  const t = el ? el.value.trim() : '';
  if (!t) return el && el.focus();
  const m = t.match(/^(\d+(?:[.,]\d+)?)\s*(kg|g)\s+(.+)$/i) || t.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(kg|g)$/i);
  let line;
  if (m && /^\d/.test(m[1])) line = { n: m[3], g: num(m[1].replace(',', '.')) * (/kg/i.test(m[2]) ? 1000 : 1) };
  else if (m) line = { n: m[1], g: num(m[2].replace(',', '.')) * (/kg/i.test(m[3]) ? 1000 : 1) };
  else {
    const c = t.match(/^(\d+)\s+(.+)$/);
    line = c ? { n: c[2], u: c[1] } : { n: t };
  }
  line.n = line.n.charAt(0).toUpperCase() + line.n.slice(1);
  const r = shopMerge(SHOP.list, [line], '', newId);
  SHOP.list = r.list;
  shopSave();
  render();
  const again = /** @type {HTMLInputElement} */ ($('#shopIn'));
  if (again) again.focus();
};
document.addEventListener('keydown', e => {
  const t = /** @type {HTMLElement} */ (e.target);
  if (e.key === 'Enter' && t && t.id === 'shopIn') {
    e.preventDefault();
    A.shopType();
  }
});
A.shopTick = ({ id }) => {
  const x = SHOP.list.find(y => y.id === id);
  if (!x) return;
  x.t = !x.t;
  shopSave();
  render();
};
A.shopClearGot = () => {
  const was = SHOP.list.slice();
  SHOP.list = SHOP.list.filter(x => !x.t);
  shopSave();
  render();
  SHOP.undo = was;
  toast('Cleared what was in the basket.', '', { act: 'shopUndo', label: 'Undo' });
};
A.shopUndo = () => {
  if (!SHOP.undo) return;
  SHOP.list = SHOP.undo;
  SHOP.undo = null;
  shopSave();
  render();
};
/* one item: how much, which aisle, or take it off */
let SHE = null;
A.shopEdit = ({ id }) => {
  const x = SHOP.list.find(y => y.id === id);
  if (!x) return;
  SHE = { id, a: x.a || 'other' };
  openSheet(
    `${sh(x.n)}<div class="sheet-b stack">
      <label class="f">How much<input class="inp" id="shopQ" maxlength="40" value="${esc(shopAmount(x))}" placeholder="750 g, 2 packs, 6" autocomplete="off"><small class="muted">Grams add up when the same food comes from two recipes. Anything else is kept as you write it.</small></label>
      <div class="f">Aisle<div class="chips" id="shopAisle">${AISLES.map(([a, l]) => `<button class="chip-b" data-act="shopAisle" data-a="${a}" aria-pressed="${SHE.a === a}">${l}</button>`).join('')}</div></div>
    </div><div class="sheet-f row" style="gap:8px"><button class="btn ghost" style="width:auto" data-act="shopDel" aria-label="Take it off the list">${ic('trash')}</button><button class="btn" data-act="shopEditSave">Save</button></div>`,
  );
};
A.shopAisle = ({ a }, el) => {
  SHE.a = a;
  $$('#shopAisle button').forEach(b => b.setAttribute('aria-pressed', String(b === el)));
};
A.shopEditSave = () => {
  const x = SHE && SHOP.list.find(y => y.id === SHE.id);
  if (!x) return closeSheet();
  const q = /** @type {HTMLInputElement} */ ($('#shopQ')).value.trim(),
    g = q.match(/^(\d+(?:[.,]\d+)?)\s*(kg|g)$/i);
  if (g) {
    x.g = Math.round(num(g[1].replace(',', '.')) * (/kg/i.test(g[2]) ? 1000 : 1));
    x.u = [];
  } else {
    x.g = 0;
    x.u = q ? [q.slice(0, 30)] : [];
  }
  x.a = SHE.a;
  shopSave();
  closeSheet();
  render();
};
A.shopDel = () => {
  const was = SHOP.list.slice();
  SHOP.list = SHOP.list.filter(y => y.id !== SHE.id);
  shopSave();
  closeSheet();
  render();
  SHOP.undo = was;
  toast('Taken off the list.', '', { act: 'shopUndo', label: 'Undo' });
};
A.shopMenu = () =>
  openSheet(
    `${sh('Shopping list')}<div class="sheet-b"><button class="act" data-act="shopCopy">${ic('copy')}<span>Copy the list<small>By aisle, to paste into a message or a note</small></span></button><button class="act" data-act="shopClearAll">${ic('trash')}<span>Start a new list<small>Takes everything off, with Undo</small></span></button></div>`,
  );
A.shopCopy = () => {
  closeSheet();
  copyText(shopText(SHOP.list) || 'Nothing to get.', 'Shopping list copied.');
};
A.shopClearAll = () => {
  closeSheet();
  SHOP.undo = SHOP.list.slice();
  SHOP.list = [];
  shopSave();
  render();
  toast('The list is empty.', '', { act: 'shopUndo', label: 'Undo' });
};
/* Ember AI's week plan (05e-extras.js) comes with its own list for the week, as words */
A.shopFromMyPlan = () => {
  const xs = (P.mp && P.mp.shop) || [];
  if (!xs.length) return toast('That plan has no shopping list. Open it from Menus.');
  shopAdd(xs, 'Your week’s meal plan');
};
