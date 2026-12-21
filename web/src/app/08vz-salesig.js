// Sales, rebuilt: round 4, the Instagram inbox behind a switch (owner's approval, 17 December 2026, decision 2 of
// "Sales, rebuilt: the plan": https://claude.ai/artifact/Tz1icb82zw2t6CNXqP98Tp). The screens; the rules are the
// database's (supabase/migrations/20270503100000_sales_instagram.sql) and the instagram function's. State SLG.
//
// Drawn only for the owner of a workspace the owner of Ember has offered it to (ig_inbox, ig_testers): a row on
// the Setup page to connect, a card on Today while anything is unread, and the inbox itself as a sheet. A reply goes
// only when the coach presses Send, inside Instagram's 24 hours since the lead last wrote. Nothing goes to Ember AI.

const SLG = {
  st: null, // ig_state(): { offered, connected, username, unread }
  busy: false,
  list: null, // the conversations
  one: null, // the conversation open: { id, username, name, lead, open_until, messages }
  draft: '',
  sending: false,
};
const igAccess = { ...aiAccess, url: aiAccess.url.replace(/\/ai$/, '/instagram') };
/* the browser test answers for the database and the function with window.__igStand */
const slgStand = () => (slStand() || SLS.sample ? window.__igStand || null : null);
async function slgDb(name, args) {
  const st = slgStand();
  if (st) return st(name, args || {});
  if (slStand() || SLS.sample) return null;
  const api = await cgApi();
  return api.igCall(name, args || {});
}
const slgFn = (action, extra) => {
  const st = slgStand();
  return st ? st('fn:' + action, extra || {}) : whoopCall(igAccess, action, extra);
};
const SLG_WHY = {
  window_shut: 'Instagram lets you reply only within 24 hours of their last message. Answer them in Instagram itself.',
  reconnect: 'Instagram needs you to connect again. Open Set up, then Instagram messages.',
  not_connected: 'Connect your Instagram first, from Set up.',
  ig_off: 'Instagram messages are not switched on yet.',
  not_offered: 'Instagram messages are not open to you yet.',
  empty: 'Write something first.',
  joined: 'That conversation is already joined to someone.',
};
const slgWhy = e => SLG_WHY[e && e.code] || 'That did not go through. Check your connection and try again.';

async function slgLoad() {
  if (SLG.busy) return;
  SLG.busy = true;
  try {
    SLG.st = (await slgDb('ig_state')) || { offered: false };
  } catch (e) {
    SLG.st = { offered: false };
  }
  SLG.busy = false;
  if (S.tab === 'biz') slRedraw();
}
const slgOn = () => {
  if (!slOwner() || (SLS.sample && !slgStand())) return false;
  if (SLG.st == null) {
    slgLoad();
    return false;
  }
  return !!SLG.st.offered;
};

/* ---------- the Setup page's row ---------- */
function slgSetupRow() {
  if (!slgOn()) return '';
  const s = SLG.st;
  return `<button class="sl-su-r ${s.connected ? 'did' : ''}" id="slIgRow" data-act="slgSetup"><span class="sl-su-t">${s.connected ? ic('check') : ''}</span><span class="sl-su-b"><b>Instagram messages</b><span class="small muted">${s.connected ? esc('Connected as @' + s.username) : 'Your Instagram messages, inside Sales'}</span></span>${ic('chev-r')}</button>`;
}
A.slgSetup = () => {
  const s = SLG.st || {};
  openSheet(
    `${sh('Instagram messages')}<div class="sheet-b stack" id="slgSet">
      ${
        s.connected
          ? `<p class="small">Connected as <b>@${esc(s.username)}</b>. Messages people send it come into Sales.</p>`
          : `<p class="small">Connect the Instagram account you coach from. Messages people send it come into Sales, and you can answer them here.</p>`
      }
      <ul class="small slg-rules">
        <li>A reply goes only when you press Send. Ember sends nothing by itself.</li>
        <li>Instagram lets you reply within 24 hours of their last message. After that, answer them in Instagram.</li>
        <li>Someone whose Instagram name is already a lead is joined to them. Anyone else is added to Sales only when you say.</li>
        <li>Disconnecting removes the conversations from Ember. What went on a lead's page stays there.</li>
      </ul>
      <p class="tiny muted">It needs a professional (business or creator) Instagram account. Instagram asks you to allow two things: reading your profile, and your messages.</p>
    </div><div class="sheet-f">${
      s.connected
        ? `<button class="btn ghost" data-act="slgOff" id="slgOff">Disconnect</button><button class="btn ember" data-act="close">Done</button>`
        : `<button class="btn ghost" data-act="close">Not now</button><button class="btn ember" data-act="slgConnect" id="slgConnect">Connect Instagram</button>`
    }</div>`,
  );
};
A.slgConnect = async (d, el) => {
  if (el) el.disabled = true;
  try {
    const r = await slgFn('start', { back: location.origin + location.pathname });
    if (r && r.url) {
      if (slgStand()) return (window.__igWent = r.url);
      location.href = r.url;
      return;
    }
    throw { code: '' };
  } catch (e) {
    if (el) el.disabled = false;
    toast(slgWhy(e), 'warn');
  }
};
A.slgOff = async () => {
  try {
    await slgDb('ig_disconnect');
    SLG.st = { ...SLG.st, connected: false, username: '', unread: 0 };
    SLG.list = null;
    closeAll();
    toast('Disconnected. The conversations were removed from Ember.', 'good');
    slRedraw();
  } catch (e) {
    toast(slgWhy(e), 'warn');
  }
};
/* coming back from Instagram's sign-in: #ig=connected and the rest */
function slgBack() {
  const m = /#ig=(connected|declined|failed|expired)\b/.exec(location.hash);
  if (!m) return;
  history.replaceState(null, '', location.pathname + location.search);
  SLG.st = null;
  toast(
    {
      connected: 'Instagram is connected. New messages will come into Sales.',
      declined: 'Instagram was not connected.',
      failed: 'Instagram could not be connected. Try again in a moment.',
      expired: 'That took too long. Try connecting again.',
    }[m[1]],
    m[1] === 'connected' ? 'good' : 'warn',
  );
}
slgBack();

/* ---------- Today's card ---------- */
function slgTodayCard() {
  if (!slgOn() || !SLG.st.connected || !SLG.st.unread) return '';
  const n = SLG.st.unread;
  return `<section class="card sl-wkc" id="slIg"><div><h2>${n} new on Instagram</h2><p class="small muted">Messages to @${esc(SLG.st.username)}</p></div><button class="btn" data-act="slgOpen" id="slIgOpen">Open messages ${ic('chev-r')}</button></section>`;
}

/* ---------- the inbox ---------- */
A.slgOpen = async () => {
  SLG.one = null;
  openSheet(`${sh('Instagram messages')}<div class="sheet-b stack" id="slgBox"><p class="empty">Loading.</p></div>`);
  try {
    SLG.list = (await slgDb('ig_threads_list')) || [];
  } catch (e) {
    SLG.list = [];
  }
  slgDraw();
};
const slgOpenNow = t => t.open_until && new Date(t.open_until).getTime() > Date.now();
function slgLeft(t) {
  if (!slgOpenNow(t)) return 'Reply in Instagram: the 24 hours have passed';
  const h = Math.max(1, Math.round((new Date(t.open_until).getTime() - Date.now()) / 36e5));
  return `You can reply here for ${h} more ${h === 1 ? 'hour' : 'hours'}`;
}
function slgDraw() {
  const box = $('#slgBox');
  if (!box) return;
  if (SLG.one) return slgThreadDraw(box);
  const list = SLG.list || [];
  box.innerHTML = list.length
    ? `<div class="slg-list">${list
        .map(
          t =>
            `<button class="slg-row ${t.unread ? 'new' : ''}" data-act="slgThread" data-id="${esc(t.id)}"><span class="slg-who"><b class="ell">${esc(t.name || (t.username ? '@' + t.username : 'Someone on Instagram'))}</b><span class="tiny muted ell">${t.last_dir === 'us' ? 'You: ' : ''}${esc(t.last_line)}</span></span><span class="tiny muted">${esc(slAgo(t.last_at))}${t.unread ? ` <i class="slg-dot" aria-label="${t.unread} new"></i>` : ''}</span></button>`,
        )
        .join('')}</div>`
    : `<p class="empty" id="slgNone">No messages yet. New ones to @${esc((SLG.st && SLG.st.username) || 'your account')} come in here.</p>`;
}
A.slgThread = async ({ id }) => {
  try {
    SLG.one = await slgDb('ig_thread_read', { p_thread: id });
    const t = (SLG.list || []).find(x => x.id === id);
    if (t) t.unread = 0;
    if (SLG.st) SLG.st.unread = (SLG.list || []).reduce((n, x) => n + (x.unread || 0), 0);
    // Today's card under the sheet follows at once
    const card = $('#slIg');
    if (card && SLG.st && !SLG.st.unread) card.remove();
    else if (card) card.querySelector('h2').textContent = SLG.st.unread + ' new on Instagram';
    SLG.draft = '';
  } catch (e) {
    toast(slgWhy(e), 'warn');
  }
  slgDraw();
};
A.slgList = () => {
  SLG.one = null;
  slgDraw();
};
function slgThreadDraw(box) {
  const t = SLG.one,
    l = t.lead ? slLead(t.lead) : null,
    open = slgOpenNow(t);
  box.innerHTML = `<button class="link sl-back" data-act="slgList">${ic('chev-l')} All messages</button>
    <div class="between"><div><b>${esc(t.name || '@' + t.username)}</b>${t.username ? `<span class="tiny muted"> @${esc(t.username)}</span>` : ''}</div>
    ${l ? `<button class="btn sm ghost" data-act="slgLeadGo" data-id="${esc(l.id)}">Open their page</button>` : `<button class="btn sm" data-act="slgAdd" id="slgAdd">${ic('plus')} Add to Sales</button>`}</div>
    <div class="slg-msgs" id="slgMsgs">${(t.messages || [])
      .map(
        m => `<div class="slg-m ${m.dir}"><span>${esc(m.t)}</span><i class="tiny muted">${esc(slAgo(m.at))}</i></div>`,
      )
      .join('')}</div>
    <p class="tiny muted" id="slgLeft">${esc(slgLeft(t))}</p>
    ${
      open
        ? `<textarea class="inp" id="slgText" data-on="slgType" rows="3" maxlength="1000" placeholder="Write your reply">${esc(SLG.draft)}</textarea>
      <div class="row" style="gap:8px;justify-content:flex-end"><button class="btn ember" data-act="slgSend" id="slgSend" ${SLG.sending ? 'disabled' : ''}>Send</button></div>`
        : t.username
          ? `<a class="btn ghost" href="https://ig.me/m/${encodeURIComponent(t.username)}" target="_blank" rel="noopener noreferrer">Open in Instagram</a>`
          : ''
    }
    ${open ? '<p class="tiny muted">Sent from your Instagram account when you press Send. Ember sends nothing by itself.</p>' : ''}`;
  const m = $('#slgMsgs');
  if (m) m.scrollTop = m.scrollHeight;
}
I.slgType = el => (SLG.draft = el.value);
A.slgSend = async () => {
  const t = SLG.one,
    text = String(SLG.draft || '').trim();
  if (!t || SLG.sending) return;
  if (!text) return toast(SLG_WHY.empty);
  SLG.sending = true;
  slgDraw();
  try {
    const r = await slgFn('send', { thread: t.id, text });
    t.messages = [...(t.messages || []), { dir: 'us', t: (r && r.text) || text, at: new Date().toISOString() }];
    SLG.draft = '';
    const row = (SLG.list || []).find(x => x.id === t.id);
    if (row) Object.assign(row, { last_line: text.slice(0, 140), last_dir: 'us', last_at: new Date().toISOString() });
    if (t.lead) SLS.at = 0;
  } catch (e) {
    toast(slgWhy(e), 'warn');
  }
  SLG.sending = false;
  slgDraw();
};
A.slgAdd = async () => {
  const t = SLG.one;
  if (!t) return;
  try {
    const id = await slgDb('ig_thread_lead', { p_thread: t.id, p_lead: null, p_first: '', p_last: '' });
    t.lead = id;
    const row = (SLG.list || []).find(x => x.id === t.id);
    if (row) row.lead = id;
    await slLoad(true);
    toast('Added to Sales, with the messages so far.', 'good');
  } catch (e) {
    toast(slgWhy(e), 'warn');
  }
  slgDraw();
};
A.slgLeadGo = ({ id }) => {
  closeAll();
  A.slLeadOpen({ id });
};
