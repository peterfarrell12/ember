// Sales, rebuilt: round 4, the Instagram inbox behind a switch (owner's approval, 17 December 2026, decision 2 of
// "Sales, rebuilt: the plan": https://claude.ai/artifact/Tz1icb82zw2t6CNXqP98Tp). The screens; the rules are the
// database's (supabase/migrations/20270503100000_sales_instagram.sql, and 20270507100000_sales_ig_comments.sql for
// comments) and the instagram function's. State SLG.
//
// Drawn only for the owner of a workspace the owner of Ember has offered it to (ig_inbox, ig_testers): a row on
// the Setup page to connect, a card on Today while anything is unread, and the inbox itself as a sheet. A reply goes
// only when the coach presses Send, inside Instagram's 24 hours since the lead last wrote. Comments on the coach's
// posts are the inbox's second view: answered under the post, or once as a private message within seven days of the
// comment, each only by Send. Nothing goes to Ember AI.

const SLG = {
  st: null, // ig_state(): { offered, connected, username, unread, comments, comments_new }
  busy: false,
  list: null, // the conversations
  one: null, // the conversation open: { id, username, name, lead, open_until, messages }
  draft: '',
  view: 'msgs', // or 'coms', the comments
  coms: null, // the comments
  com: null, // the comment open
  how: 'priv', // how it is answered: 'priv' to them alone, 'pub' under the post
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
  joined: 'They are already in Sales.',
  answered: 'You have already answered this one that way.',
  too_late: 'Instagram lets you message someone about a comment only within 7 days of it.',
  no_comments:
    'Instagram has not allowed Ember your comments. Connect again from Set up, and leave comments switched on.',
  no_name: 'Instagram did not say who this is.',
  unsure: 'Instagram did not answer, so this may or may not have gone. Check on Instagram before you try again.',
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
  return `<button class="sl-su-r ${s.connected ? 'did' : ''}" id="slIgRow" data-act="slgSetup"><span class="sl-su-t">${s.connected ? ic('check') : ''}</span><span class="sl-su-b"><b>Instagram messages</b><span class="small muted">${s.connected ? esc('Connected as @' + s.username) : 'Your Instagram messages and comments, inside Sales'}</span></span>${ic('chev-r')}</button>`;
}
A.slgSetup = () => {
  const s = SLG.st || {};
  openSheet(
    `${sh('Instagram')}<div class="sheet-b stack" id="slgSet">
      ${
        s.connected
          ? `<p class="small">Connected as <b>@${esc(s.username)}</b>. ${s.comments ? 'Messages people send it, and comments on its posts, come into Sales.' : 'Messages people send it come into Sales.'}</p>${s.comments ? '' : slgAgainHtml()}`
          : `<p class="small">Connect the Instagram account you coach from. Messages people send it, and comments on its posts, come into Sales, and you can answer them here.</p>`
      }
      <ul class="small slg-rules">
        <li>A reply goes only when you press Send. Ember sends nothing by itself.</li>
        <li>Instagram lets you reply within 24 hours of their last message. After that, answer them in Instagram.</li>
        <li>A comment can be answered under the post, or once as a private message within 7 days.</li>
        <li>Someone whose Instagram name is already a lead is joined to them. Anyone else is added to Sales only when you say.</li>
        <li>Disconnecting removes the conversations and comments from Ember. What went on a lead's page stays there.</li>
      </ul>
      <p class="tiny muted">It needs a professional (business or creator) Instagram account. Instagram asks you to allow three things: reading your profile, your messages and your comments. Comments come in only while the account is public.</p>
    </div><div class="sheet-f">${
      s.connected
        ? `<button class="btn ghost" data-act="slgOff" id="slgOff">Disconnect</button><button class="btn ember" data-act="close">Done</button>`
        : `<button class="btn ghost" data-act="close">Not now</button><button class="btn ember" data-act="slgConnect" id="slgConnect">Connect Instagram</button>`
    }</div>`,
  );
};
/* connected before comments came, or with comments left out on Instagram's own screen */
const slgAgainHtml = () =>
  `<div class="slg-again" id="slgAgain"><p class="small">Comments are not coming in yet. Connect again and leave comments switched on when Instagram asks.</p><button class="btn sm" data-act="slgConnect">Connect again</button></div>`;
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
    SLG.st = { ...SLG.st, connected: false, username: '', unread: 0, comments: false, comments_new: 0 };
    SLG.list = SLG.coms = null;
    closeAll();
    toast('Disconnected. The conversations and comments were removed from Ember.', 'good');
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
      connected: 'Instagram is connected. What is new will come into Sales.',
      declined: 'Instagram was not connected.',
      failed: 'Instagram could not be connected. Try again in a moment.',
      expired: 'That took too long. Try connecting again.',
    }[m[1]],
    m[1] === 'connected' ? 'good' : 'warn',
  );
}
slgBack();

/* ---------- Today's card ---------- */
const slgNew = () => ({ m: (SLG.st && SLG.st.unread) || 0, c: (SLG.st && SLG.st.comments_new) || 0 });
function slgTodayCard() {
  if (!slgOn() || !SLG.st.connected) return '';
  const { m, c } = slgNew();
  if (!m && !c) return '';
  return `<section class="card sl-wkc" id="slIg"><div><h2>${m + c} new on Instagram</h2><p class="small muted">${esc(slgNewWords(m, c))}</p></div><button class="btn" data-act="slgOpen" id="slIgOpen">Open ${ic('chev-r')}</button></section>`;
}
const slgNewWords = (m, c) =>
  [m ? m + (m === 1 ? ' message' : ' messages') : '', c ? c + (c === 1 ? ' comment' : ' comments') : '']
    .filter(Boolean)
    .join(' and ') +
  ' to @' +
  SLG.st.username;
/* Today's card, under the sheet, follows what has been read at once */
function slgCardNow() {
  const card = $('#slIg'),
    { m, c } = slgNew();
  if (!card) return;
  if (!m && !c) return card.remove();
  card.querySelector('h2').textContent = m + c + ' new on Instagram';
  card.querySelector('p').textContent = slgNewWords(m, c);
}

/* ---------- the inbox ---------- */
A.slgOpen = async () => {
  SLG.one = SLG.com = null;
  // it opens on what is new: comments first only when no message is waiting
  const { m, c } = slgNew();
  SLG.view = !m && c ? 'coms' : 'msgs';
  openSheet(`${sh('Instagram')}<div class="sheet-b stack" id="slgBox"><p class="empty">Loading.</p></div>`);
  await slgFetch();
  slgDraw();
};
async function slgFetch() {
  try {
    if (SLG.view === 'coms') {
      SLG.coms = (await slgDb('ig_comments_list')) || [];
      if (SLG.st) SLG.st.comments_new = 0;
      slgCardNow();
    } else SLG.list = (await slgDb('ig_threads_list')) || [];
  } catch (e) {
    if (SLG.view === 'coms') SLG.coms = [];
    else SLG.list = [];
  }
}
A.slgV = async ({ v }) => {
  SLG.view = v === 'coms' ? 'coms' : 'msgs';
  SLG.one = SLG.com = null;
  slgDraw();
  await slgFetch();
  slgDraw();
};
function slgViews() {
  const { m, c } = slgNew(),
    b = (k, w, n) =>
      `<button role="tab" aria-selected="${SLG.view === k}" class="${SLG.view === k ? 'on' : ''}" data-act="slgV" data-v="${k}">${w}${n ? ` (${n})` : ''}</button>`;
  return `<div class="seg" role="tablist" aria-label="Instagram" id="slgViews">${b('msgs', 'Messages', m)}${b('coms', 'Comments', c)}</div>`;
}
const slgOpenNow = t => t.open_until && new Date(t.open_until).getTime() > Date.now();
function slgLeft(t) {
  if (!t.open_until) return 'They have not written back yet. Once they do, you can reply here for 24 hours';
  if (!slgOpenNow(t)) return 'Reply in Instagram: the 24 hours have passed';
  const h = Math.max(1, Math.round((new Date(t.open_until).getTime() - Date.now()) / 36e5));
  return `You can reply here for ${h} more ${h === 1 ? 'hour' : 'hours'}`;
}
function slgDraw() {
  const box = $('#slgBox');
  if (!box) return;
  if (SLG.one) return slgThreadDraw(box);
  if (SLG.com) return slgComDraw(box);
  if (SLG.view === 'coms') return slgComsDraw(box);
  const list = SLG.list || [];
  box.innerHTML =
    slgViews() +
    (list.length
      ? `<div class="slg-list">${list
          .map(
            t =>
              `<button class="slg-row ${t.unread ? 'new' : ''}" data-act="slgThread" data-id="${esc(t.id)}"><span class="slg-who"><b class="ell">${esc(t.name || (t.username ? '@' + t.username : 'Someone on Instagram'))}</b><span class="tiny muted ell">${t.last_dir === 'us' ? 'You: ' : ''}${esc(t.last_line)}</span></span><span class="tiny muted">${esc(slAgo(t.last_at))}${t.unread ? ` <i class="slg-dot" aria-label="${t.unread} new"></i>` : ''}</span></button>`,
          )
          .join('')}</div>`
      : `<p class="empty" id="slgNone">No messages yet. New ones to @${esc((SLG.st && SLG.st.username) || 'your account')} come in here.</p>`);
}
A.slgThread = async ({ id }) => {
  try {
    SLG.one = await slgDb('ig_thread_read', { p_thread: id });
    const t = (SLG.list || []).find(x => x.id === id);
    if (t) t.unread = 0;
    if (SLG.st) SLG.st.unread = (SLG.list || []).reduce((n, x) => n + (x.unread || 0), 0);
    slgCardNow();
    SLG.draft = '';
  } catch (e) {
    toast(slgWhy(e), 'warn');
  }
  slgDraw();
};
A.slgList = () => {
  SLG.one = SLG.com = null;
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
    SLS.at = 0;
    await slLoad(true);
    toast('Added to Sales, with the messages so far.', 'good');
  } catch (e) {
    toast(slgWhy(e), 'warn');
  }
  slgDraw();
};

/* ---------- comments on the coach's posts ---------- */
const slgComWho = c => (c.username ? '@' + c.username : 'Someone on Instagram');
const slgComDone = c =>
  [c.pub ? 'Answered under the post' : '', c.priv ? 'Messaged them' : ''].filter(Boolean).join(' · ');
function slgComsDraw(box) {
  const list = SLG.coms || [],
    on = SLG.st && SLG.st.comments;
  box.innerHTML = `${slgViews()}${on ? '' : slgAgainHtml()}${
    list.length
      ? `<div class="slg-list" id="slgComs">${list
          .map(
            c =>
              `<button class="slg-row ${c.new ? 'new' : ''}" data-act="slgCom" data-id="${esc(c.id)}"><span class="slg-who"><b class="ell">${esc(slgComWho(c))}</b><span class="tiny muted ell">${esc(c.t)}</span>${slgComDone(c) ? `<span class="tiny muted">${esc(slgComDone(c))}</span>` : ''}</span><span class="tiny muted">${esc(slAgo(c.at))}${c.new ? ' <i class="slg-dot" aria-label="new"></i>' : ''}</span></button>`,
          )
          .join('')}</div>`
      : on
        ? `<p class="empty" id="slgNone">No comments yet. New ones on your posts come in here.</p>`
        : ''
  }`;
}
/* the ways a comment can still be answered here: each once, the private one within Instagram's seven days */
const slgWays = c =>
  [!c.priv && new Date(c.dm_until).getTime() > Date.now() ? 'priv' : '', !c.pub ? 'pub' : ''].filter(Boolean);
A.slgCom = ({ id }) => {
  SLG.com = (SLG.coms || []).find(c => c.id === id) || null;
  if (SLG.com) SLG.com.new = false;
  SLG.draft = '';
  SLG.how = 'priv';
  slgDraw();
};
A.slgHow = ({ k }) => {
  SLG.how = k === 'pub' ? 'pub' : 'priv';
  slgDraw();
};
function slgComDraw(box) {
  const c = SLG.com,
    l = c.lead ? slLead(c.lead) : null,
    ways = SLG.st && SLG.st.comments ? slgWays(c) : [];
  if (ways.length && !ways.includes(SLG.how)) SLG.how = ways[0];
  const pub = SLG.how === 'pub',
    seg = (k, w) =>
      `<button role="tab" aria-selected="${SLG.how === k}" class="${SLG.how === k ? 'on' : ''}" data-act="slgHow" data-k="${k}">${w}</button>`;
  box.innerHTML = `<button class="link sl-back" data-act="slgList">${ic('chev-l')} All comments</button>
    <div class="between"><b class="ell">${esc(slgComWho(c))}</b>
    ${l ? `<button class="btn sm ghost" data-act="slgLeadGo" data-id="${esc(l.id)}">Open their page</button>` : c.lead || !c.username ? '' : `<button class="btn sm" data-act="slgComAdd" id="slgComAdd">${ic('plus')} Add to Sales</button>`}</div>
    ${c.post || c.link ? `<p class="tiny muted" id="slgPost">On your post${c.post ? `: ${esc(c.post)}` : ''}${/^https:\/\/www\.instagram\.com\//.test(c.link) ? ` <a class="link" href="${esc(c.link)}" target="_blank" rel="noopener noreferrer">See it on Instagram</a>` : ''}</p>` : ''}
    <div class="slg-msgs" id="slgMsgs"><div class="slg-m them"><span>${esc(c.t)}</span><i class="tiny muted">${esc(slAgo(c.at))}</i></div>${[
      ['pub', 'Under the post, for everyone'],
      ['priv', 'Privately, to them alone'],
    ]
      .filter(([k]) => c[k])
      .map(
        ([k, w]) => `<div class="slg-m us" data-k="${k}"><span>${esc(c[k])}</span><i class="tiny muted">${w}</i></div>`,
      )
      .join('')}</div>
    ${
      ways.length
        ? `${ways.length > 1 ? `<div class="seg" role="tablist" aria-label="How to answer" id="slgHow">${seg('priv', 'Message them')}${seg('pub', 'Under the post')}</div>` : ''}
      <textarea class="inp" id="slgText" data-on="slgType" rows="3" maxlength="1000" placeholder="${pub ? 'Write your answer' : 'Write your message'}">${esc(SLG.draft)}</textarea>
      <p class="tiny muted" id="slgHowSay">${pub ? 'Everyone who sees the post can read this.' : 'Only they see this. Instagram lets you do it once for each comment, and you can write again once they answer.'}</p>
      <div class="row" style="gap:8px;justify-content:flex-end"><button class="btn ember" data-act="slgComSend" id="slgSend" ${SLG.sending ? 'disabled' : ''}>${pub ? 'Send for everyone' : 'Send to them'}</button></div>`
        : SLG.st && SLG.st.comments
          ? `<p class="tiny muted" id="slgHowSay">${c.priv ? 'Their answer comes into Messages.' : 'Anything more is on Instagram itself: the 7 days for a private message have passed.'}</p>`
          : slgAgainHtml()
    }`;
}
A.slgComSend = async () => {
  const c = SLG.com,
    how = SLG.how,
    text = String(SLG.draft || '').trim();
  if (!c || SLG.sending) return;
  if (!text) return toast(SLG_WHY.empty);
  SLG.sending = true;
  slgDraw();
  try {
    const r = await slgFn('comment', { comment: c.id, how, text });
    c[how] = (r && r.text) || text;
    SLG.draft = '';
    if (c.lead) SLS.at = 0;
  } catch (e) {
    toast(slgWhy(e), 'warn');
  }
  SLG.sending = false;
  slgDraw();
};
A.slgComAdd = async () => {
  const c = SLG.com;
  if (!c) return;
  try {
    const id = await slgDb('ig_comment_lead', { p_comment: c.id });
    // everything the same person commented is joined with it
    for (const x of SLG.coms || []) if (x.username === c.username && !x.lead) x.lead = id;
    SLS.at = 0;
    await slLoad(true);
    toast('Added to Sales, with what they commented.', 'good');
  } catch (e) {
    toast(slgWhy(e), 'warn');
  }
  slgDraw();
};
A.slgLeadGo = ({ id }) => {
  closeAll();
  A.slLeadOpen({ id });
};
