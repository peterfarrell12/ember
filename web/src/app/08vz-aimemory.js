/* ================= What Ember AI knows about a coach (build thread 41, December 2026) =================
   Owner's approval, 15 December 2026, of "Ask Ember AI and the Ember AI page: the plan"
   (https://claude.ai/artifact/44mfLFLrfsiUPZNYV8bHGk), decision 4. The rules are in aimemory.js; the table is
   coach_ai_memory, which nobody reads through the API (ai_memory_list, _save, _delete, _forget).

   A form the coach fills in, reads and wipes: how they write (CO.tone, as before), a few facts about their
   business under fixed headings, and words they never use. Nothing is learned by itself: a line is saved only
   when the coach types it here or presses "Remember this" and then Save. A line that names a client or a lead
   is refused, because Ember AI keeps nothing about a person. Every line has its date and a way to delete it,
   and Forget everything removes all of it, the style line included. The server gives the lines to Ember AI
   only with a task that says it uses them (a question about a lead today; drafts in the content work). */
const MEMO = { rows: null, at: 0, busy: false, failed: false };
/* the browser test stands in for the database with window.__askStand, honoured only in the device-only mode */
const memStand = () => !Store.durable && guided() && !!window.__askStand;
const memOn = () => (memStand() || (Store.durable && authConfigured())) && guided() && !DEMO && !LENS && isCoach();
const memRpc = async (name, args) => {
  if (memStand()) return window.__askStand.rpc(name, args);
  const { data, error } = await (await supabaseClient()).rpc(name, args);
  if (error) throw error;
  return data;
};
async function memLoad(force) {
  if (!memOn() || MEMO.busy || (!force && MEMO.rows && Date.now() - MEMO.at < 60000)) return;
  if (!force && MEMO.failed && Date.now() - MEMO.at < 60000) return;
  MEMO.busy = true;
  try {
    const rows = await memRpc('ai_memory_list');
    MEMO.rows = (Array.isArray(rows) ? rows : []).map(r => ({
      id: String(r.id),
      kind: r.kind === 'avoid' ? 'avoid' : 'fact',
      head: String(r.head || ''),
      t: String(r.t || ''),
      at: String(r.at || '').slice(0, 10),
    }));
    MEMO.failed = false;
  } catch (e) {
    MEMO.failed = true;
  }
  MEMO.at = Date.now();
  MEMO.busy = false;
  if ($('#memBody')) memDraw();
  else if (S.tab === 'ai' || (S.tab === 'settings' && $('#memRow'))) render();
}
/* every name a line may not carry: the coach's clients and, where Sales is on, their leads */
const memPeople = () =>
  clientList()
    .filter(c => c.kind !== 'me')
    .map(c => c.name)
    .concat(typeof slOn === 'function' && slOn() ? SLS.leads.map(l => leadName(l)) : []);

/* ---------- the row in Settings, Ember AI and automations ---------- */
function aiMemoryGroup() {
  if (!memOn()) return '';
  memLoad();
  const s = memSummary(MEMO.rows || [], !!CO.tone);
  return stGroup(
    'What Ember AI knows about you',
    [
      `<span id="memRow"></span>` +
        stLink(
          'memOpen',
          'Your business and your words',
          'Facts Ember AI may use in a draft, and words you never use. You can read and delete every line',
          MEMO.rows ? (s ? esc(s) : 'Nothing saved') : MEMO.failed ? 'Could not be read' : '…',
        ),
    ],
    'Only what you save yourself. Nothing about a client or a lead is kept.',
  );
}

/* ---------- the sheet ---------- */
function memBodyHtml() {
  if (!MEMO.rows)
    return MEMO.failed
      ? `<p class="empty">What is saved could not be read. Check your connection and try again.</p><button class="btn ghost" data-act="memRetry" style="align-self:center">Try again</button>`
      : `<div class="busy"><div class="spinner"></div>Reading what is saved</div>`;
  const facts = MEMO.rows.filter(r => r.kind === 'fact'),
    avoid = MEMO.rows.filter(r => r.kind === 'avoid'),
    by = h => facts.find(r => r.head === h),
    free = facts.filter(r => !FACT_HEADS.some(h => h[0] === r.head && h[0] !== 'free')),
    del = r =>
      `<button class="icon-btn" data-act="memDel" data-id="${esc(r.id)}" aria-label="Delete: ${esc(r.t.slice(0, 40))}">${ic('x')}</button>`,
    when = r => (r.at ? `<span class="tiny muted">Saved ${esc(niceDate(r.at))}</span>` : '');
  return `<section class="stack" id="memStyle"><h3 class="st-gh">How you write</h3>
      <p class="small ${CO.tone ? '' : 'muted'}" style="white-space:pre-wrap">${CO.tone ? esc(CO.tone) : 'Not described yet.'}</p>
      <button class="link" data-act="coToneEdit" style="align-self:flex-start">${CO.tone ? 'Change it' : 'Describe your style'}</button></section>
    <section class="stack" id="memFacts"><h3 class="st-gh">Your business</h3>
      ${FACT_HEADS.filter(h => h[0] !== 'free')
        .map(([k, label]) => {
          const r = by(k);
          return `<label class="f mem-f">${esc(label)}<span class="mem-in"><input class="inp" maxlength="${MEM_MAX.fact}" value="${esc(r ? r.t : '')}" data-head="${k}" data-was="${esc(r ? r.t : '')}" data-id="${r ? esc(r.id) : ''}" autocomplete="off">${r ? del(r) : ''}</span>${r ? when(r) : ''}</label>`;
        })
        .join('')}
      <div class="stack" id="memFree"><span class="small"><b>Anything else worth knowing</b></span>
        ${free.map(r => `<div class="mem-l"><span class="grow"><span class="small" style="white-space:pre-wrap">${esc(r.t)}</span>${when(r)}</span>${del(r)}</div>`).join('')}
        <div class="row mem-add"><input class="inp grow" id="memFreeT" maxlength="${MEM_MAX.fact}" placeholder="I only take clients who can train three days a week" autocomplete="off" aria-label="Another fact about your business"><button class="btn sm" data-act="memAdd" data-kind="fact">Save</button></div></div></section>
    <section class="stack" id="memAvoid"><h3 class="st-gh">Words you never use</h3>
      ${avoid.length ? `<div class="mem-w">${avoid.map(r => `<span class="chip">${esc(r.t)}${del(r)}</span>`).join('')}</div>` : ''}
      <div class="row mem-add"><input class="inp grow" id="memAvoidT" maxlength="${MEM_MAX.word}" placeholder="journey" autocomplete="off" aria-label="A word or phrase you never use"><button class="btn sm" data-act="memAdd" data-kind="avoid">Save</button></div></section>
    <p class="tiny muted">Ember AI is given these lines only where a draft or an answer needs them, with the request, and they are never used for anything else. A line that names a client or a lead is not saved.</p>
    <button class="btn ghost danger" data-act="memForgetAsk" id="memForget" style="align-self:flex-start">Forget everything</button>`;
}
function memDraw() {
  const b = $('#memBody');
  if (b) b.innerHTML = memBodyHtml();
}
A.memOpen = () => {
  if (!memOn()) return A.coToneEdit();
  openSheet(
    `${sh('What Ember AI knows about you')}<div class="sheet-b stack mem" id="memBody">${memBodyHtml()}</div>`,
    true,
  );
  memLoad(true);
};
A.memRetry = () => {
  MEMO.failed = false;
  memDraw();
  memLoad(true);
};
const MEM_WHY = {
  full: 'That is the most that can be saved. Delete a line first.',
  empty: 'There is nothing to save.',
};
async function memSave(line) {
  const ok = memCheck(line, { rows: MEMO.rows || [], names: memPeople() });
  if (!ok.ok) {
    toast(ok.why);
    return false;
  }
  try {
    await memRpc('ai_memory_save', { p: ok.line });
    await memLoad(true);
    toast('Saved. You can delete it here at any time.', 'good');
    return true;
  } catch (e) {
    const m = String((e && e.message) || '');
    toast(MEM_WHY[Object.keys(MEM_WHY).find(k => m.includes(k)) || ''] || 'That did not save. Try again.');
    return false;
  }
}
A.memAdd = async ({ kind }) => {
  const el = /** @type {HTMLInputElement} */ ($(kind === 'avoid' ? '#memAvoidT' : '#memFreeT')),
    t = ((el && el.value) || '').trim();
  if (!t) return void (el && el.focus());
  await memSave({ kind: kind === 'avoid' ? 'avoid' : 'fact', head: kind === 'avoid' ? '' : 'free', t });
};
/* a fact under a fixed heading saves when its field is left, and is deleted when it is emptied */
document.addEventListener('focusout', e => {
  const el = /** @type {HTMLInputElement} */ (e.target);
  if (!el || !el.dataset || !el.dataset.head || !el.closest('#memFacts')) return;
  const t = el.value.trim();
  if (t === (el.dataset.was || '')) return;
  if (!t) return void (el.dataset.id && A.memDel({ id: el.dataset.id }));
  memSave({ kind: 'fact', head: el.dataset.head, t, replace: el.dataset.id || '' }).then(ok => {
    if (!ok && $('#memBody')) memDraw();
  });
});
document.addEventListener('keydown', e => {
  const el = /** @type {HTMLInputElement} */ (e.target);
  if (e.key !== 'Enter' || !el || !el.closest || !el.closest('#memBody, #memOffer')) return;
  if (el.id === 'memFreeT') A.memAdd({ kind: 'fact' });
  else if (el.id === 'memAvoidT') A.memAdd({ kind: 'avoid' });
  else if (el.dataset && el.dataset.head) el.blur();
});
A.memDel = async ({ id }) => {
  try {
    await memRpc('ai_memory_delete', { p_id: id });
    await memLoad(true);
    toast('Deleted.');
  } catch (e) {
    toast('That could not be deleted. Try again.');
  }
};
A.memForgetAsk = () => {
  const words = forgetWords(MEMO.rows || [], !!CO.tone),
    any = (MEMO.rows || []).length || CO.tone;
  openSheet(
    `${sh('Forget everything')}<div class="sheet-b"><p id="memForgetWords">${esc(words)}</p></div><div class="sheet-f stack">${any ? `<button class="btn danger" data-act="memForgetGo" id="memForgetGo">Forget everything</button>` : ''}<button class="btn ghost" data-act="close">${any ? 'Keep it' : 'Close'}</button></div>`,
  );
};
A.memForgetGo = async (d, el) => {
  if (el) el.disabled = true;
  try {
    await memRpc('ai_memory_forget');
    CO.tone = '';
    saveCO();
    closeSheet();
    await memLoad(true);
    toast('Forgotten. Ember AI is told nothing about how you write or your business.');
  } catch (e) {
    if (el) el.disabled = false;
    toast('That could not be done. Nothing was removed. Try again.');
  }
};

/* ---------- Remember this: offered on a tap, saved on a second ---------- */
A.memOffer = ({ t }) => {
  if (!memOn()) return toast('Saving what Ember AI knows needs an account.');
  const o = rememberOffer(t) || { kind: 'fact', head: 'free', t: '' };
  openSheet(
    `${sh('Remember this')}<div class="sheet-b stack" id="memOffer"><p class="small muted">Ember AI remembers only what you save here. Write it as a fact about your business or how you write, not about a person.</p>
      <div class="seg" role="group" aria-label="What it is"><button data-act="memOfferKind" data-kind="fact" aria-pressed="${o.kind === 'fact'}">A fact about my business</button><button data-act="memOfferKind" data-kind="avoid" aria-pressed="${o.kind === 'avoid'}">A word I never use</button></div>
      <label class="f">What to remember<textarea class="inp" id="memOfferT" rows="3" maxlength="${MEM_MAX.fact}">${esc(o.t)}</textarea></label></div>
    <div class="sheet-f stack"><button class="btn" data-act="memOfferGo" id="memOfferGo">Save</button><button class="btn ghost" data-act="close">Not now</button></div>`,
  );
};
A.memOfferKind = ({ kind }) =>
  $$('#memOffer .seg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.kind === kind)));
A.memOfferGo = async (d, el) => {
  const kind =
      ($('#memOffer .seg [aria-pressed="true"]') || { dataset: {} }).dataset.kind === 'avoid' ? 'avoid' : 'fact',
    t = ($('#memOfferT').value || '').trim();
  if (el) el.disabled = true;
  if (!MEMO.rows) await memLoad(true);
  const ok = await memSave({ kind, head: kind === 'fact' ? 'free' : '', t });
  if (ok) closeSheet();
  else if (el) el.disabled = false;
};
