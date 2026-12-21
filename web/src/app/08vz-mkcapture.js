// @ts-check
// Other apps sending a lead to an address of the coach's (the Marketing rethink's round 3; the rules and words are
// in capture.js). The key is answered once, by mkt_hook_make, and shown once here; only its hash is kept, so the
// list (mkt_hooks) has a name, when it was made, when last used and how many came, never the key. Nothing is sent
// from here: the other app posts to embertrain.com/_in/<key>, the site's Worker hands it to the `page` function
// with the key only it holds, and coach_hook_take makes the lead through sales_lead_inbound.

const MHK = {
  list: /** @type {any[]|null} */ (null),
  at: 0,
  loading: false,
  made: /** @type {any} */ (null),
  sure: '',
};
const mhkRedraw = () => {
  const box = $('#mhkBody');
  if (box) box.innerHTML = mhkBodyHtml();
};
/* removing an address cannot be undone (the key is gone for good), so the row asks once */
A.mhkSure = d => {
  MHK.sure = d.id;
  mhkRedraw();
};
A.mhkKeep = () => {
  MHK.sure = '';
  mhkRedraw();
};

/** How many addresses the coach has, for Capture's card: 0 until read. */
function mhkCount() {
  if (MHK.list === null && !MHK.loading && campAcct()) setTimeout(() => mhkLoad(), 0);
  return (MHK.list || []).length;
}
async function mhkLoad() {
  if (MHK.loading) return;
  MHK.loading = true;
  try {
    MHK.list = (await mkRpc('mkt_hooks')) || [];
    MHK.at = Date.now();
  } catch (e) {
    MHK.list = MHK.list || [];
  }
  MHK.loading = false;
  const box = $('#mhkBody');
  if (box) box.innerHTML = mhkBodyHtml();
  else if (S.tab === 'mkt' && !sheets.length) render();
}

const mhkWhen = iso => {
  const d = new Date(iso);
  return isNaN(+d) ? '' : `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
};

function mhkBodyHtml() {
  const list = MHK.list;
  const made = MHK.made;
  const once = made
    ? `<div class="card stack mhk-once" id="mhkOnce" role="status"><b class="small">${esc(made.label)}: your address</b>
      <code class="mhk-url" id="mhkUrl">${esc(hookUrl(WEB_SITE, made.key))}</code>
      <button class="btn sm" data-act="mhkCopy" style="align-self:flex-start">${ic('copy')} Copy the address</button>
      <p class="tiny muted">${esc(HOOK_WORDS.once)}</p></div>`
    : '';
  const rows =
    list === null
      ? `<p class="tiny muted">Reading…</p>`
      : list.length
        ? list
            .map(
              h =>
                `<div class="wp-i mhk-r"><div class="wp-r-w"><b class="small ell">${esc(h.label)}</b><span class="tiny muted">Made ${esc(mhkWhen(h.made_at))} · ${esc(hookLine(h, mhkWhen))}</span></div>${
                  MHK.sure === h.id
                    ? `<span class="row" style="gap:var(--s1)"><button class="btn sm ghost" data-act="mhkKeep" style="width:auto">Keep</button><button class="btn sm danger" data-act="mhkDrop" data-id="${esc(h.id)}" style="width:auto">Remove</button></span>`
                    : `<button class="icon-btn" data-act="mhkSure" data-id="${esc(h.id)}" aria-label="Remove ${esc(h.label)}">${ic('trash')}</button>`
                }</div>`,
            )
            .join('')
        : `<p class="tiny muted">No addresses yet.</p>`;
  const can = list !== null && list.length < HOOK_MAX;
  return `${once}<div class="stack" style="gap:var(--s1)">${rows}</div>
    ${
      can
        ? `<div class="row" style="gap:var(--s2);align-items:flex-end"><label class="f" style="flex:1">Name it after the app<input class="inp" id="mhkLabel" maxlength="40" placeholder="Zapier"></label><button class="btn sm" id="mhkGo" data-act="mhkMake" style="width:auto">Make an address</button></div>`
        : list
          ? `<p class="tiny muted">Five addresses is the most. Remove one to make another.</p>`
          : ''
    }
    <details class="mhk-how"><summary class="small">What the other app sends</summary>
      <p class="tiny muted">A POST to the address, as JSON or as a form. A name and an email are needed; a phone, an Instagram name and up to five questions with their answers are kept if sent.</p>
      <pre class="mhk-ex">${esc(HOOK_EXAMPLE)}</pre></details>`;
}

A.mhkOpen = () => {
  MHK.made = null;
  MHK.sure = '';
  if (MHK.list === null || Date.now() - MHK.at > 20000) mhkLoad();
  openSheet(
    `${sh('Other apps')}<div class="sheet-b stack">
    <p class="small">${esc(HOOK_WORDS.intro)}</p>
    <p class="tiny muted">${esc(HOOK_WORDS.mail)} ${esc(HOOK_WORDS.health)} ${esc(HOOK_WORDS.limit)}${mhkWaiting() ? ' ' + esc(HOOK_WORDS.off) : ''}</p>
    <div class="stack" id="mhkBody" style="gap:var(--s3)">${mhkBodyHtml()}</div></div>`,
    true,
  );
};
/* Ember's own switch for public pages is still off (mkt_live says a published page is waiting on Ember), or
   Ember cannot tell from here: coach_hook_take answers not_open until that switch is on */
const mhkWaiting = () => !(MH.live && MH.live.page === 'live');

A.mhkMake = async () => {
  const label = wpVal('#mhkLabel');
  if (!label) return toast('Give it a name, such as the app it is for.');
  const go = $('#mhkGo');
  if (go) go.disabled = true;
  try {
    const out = await mkRpc('mkt_hook_make', { p_label: label });
    MHK.made = out;
    MHK.list = [...(MHK.list || []), { id: out.id, label: out.label, made_at: out.made_at, last_at: null, n: 0 }];
    const box = $('#mhkBody');
    if (box) box.innerHTML = mhkBodyHtml();
  } catch (e) {
    if (go) go.disabled = false;
    toast(/too_many/.test(String((e && e.message) || '')) ? 'Five addresses is the most.' : cgWhy(e));
  }
};
A.mhkCopy = () => MHK.made && copyText(hookUrl(WEB_SITE, MHK.made.key), 'Address copied.');
A.mhkDrop = async d => {
  try {
    await mkRpc('mkt_hook_drop', { p_id: d.id });
    MHK.list = (MHK.list || []).filter(h => h.id !== d.id);
    if (MHK.made && MHK.made.id === d.id) MHK.made = null;
    MHK.sure = '';
    const box = $('#mhkBody');
    if (box) box.innerHTML = mhkBodyHtml();
    toast('Removed. Anything sent to it now is turned away, and the other app needs a new address.');
  } catch (e) {
    toast(cgWhy(e));
  }
};

/* the browser test's stand-in for the three functions (only in the device-only mode, through campStand) */
function hookStandRpc(st, name, a) {
  st.hooks = st.hooks || [];
  if (name === 'mkt_hooks') return st.hooks.map(h => ({ ...h, key: undefined }));
  if (name === 'mkt_hook_make') {
    if (st.hooks.length >= HOOK_MAX) throw new Error('too_many');
    const key = Array.from({ length: 36 }, (_, i) => '0123456789abcdef'[(i * 7 + st.hooks.length) % 16]).join('');
    const h = {
      id: 'h' + (st.hooks.length + 1),
      label: String(a.p_label).slice(0, 40),
      made_at: new Date().toISOString(),
      last_at: null,
      n: 0,
    };
    st.hooks.push({ ...h, key });
    return { ...h, key };
  }
  if (name === 'mkt_hook_drop') {
    st.hooks = st.hooks.filter(h => h.id !== a.p_id);
    return null;
  }
  return null;
}
