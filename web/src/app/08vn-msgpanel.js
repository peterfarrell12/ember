/* ================= messages in a client's area =================
   Peter's ask (December 2026): "a quick way to message / view messages to / from a client in client area".
   - On a computer a client's page has the conversation down its right side, beside whichever section is open.
     It starts open (the owner's choice) unless the conversation is empty, folds to a narrow bar with the unread count, and the way the coach
     left it is kept on that computer. Below 1280 wide it starts folded, so the sections keep their room.
   - On a phone the client's Overview has the last few messages and a line to reply in place (ovMsgCard).
   - From the clients table, the command bar and the M key (all through A.chat), the conversation is one step away.
   It is the same conversation as everywhere else (chatInner, renderChat, msgSend): an Ember AI draft only fills
   the box and is never sent without the coach pressing Send, and a sample or hand-added client sends nothing. */

const CP = { fast: 0, calOpen: false };
/* open, unless the coach folded it on this computer; on a narrower window it starts folded, and so does an empty
   conversation (QA P2-1, approved 7 December 2026), because an empty column is what squeezes the page */
const cpOpen = () => {
  const v = LS.get('ember:cpOpen');
  if (v != null) return !!v;
  const c = getClient(CC);
  return innerWidth >= 1280 && !!(c && threadOf(c).length);
};
/* the Calendar section needs the full width: there the panel folds to its bar, and comes back on the next section
   (QA P1-6). Nothing is kept: the coach's own choice still stands everywhere else. */
// the Calendar and the one-screen check-in review (08vw-review.js) take the page's whole width
const cpWide = () => CT === 'cal' || (CT === 'over' && ckrOn());
/* the panel is there: on a computer, on a client's page, for anyone but yourself */
const cpHere = () => {
  const box = $('#ccPn'),
    c = getClient(CC);
  return !!(box && c && c.kind !== 'me' && coDesk());
};
function cpStop() {
  clearInterval(CP.fast);
  CP.fast = 0;
  if (CH && CH.panel) CH = null;
}
/* drawn after the client's page is; the conversation is built once a client and kept while the sections change,
   so what is being typed and where the coach has scrolled to stay as they are */
function cpMount() {
  const box = $('#ccPn'),
    c = getClient(CC);
  if (!box) return;
  const row = box.parentElement;
  if (!c || c.kind === 'me' || !coDesk()) {
    box.innerHTML = '';
    box.dataset.cid = '';
    row.classList.remove('cp-on', 'cp-fold');
    if (CH && CH.panel) cpStop();
    return;
  }
  const open = cpWide() ? !!CP.calOpen : cpOpen();
  row.classList.toggle('cp-on', open);
  row.classList.toggle('cp-fold', !open);
  if (!open) {
    if (CH && CH.panel) cpStop();
    const n = unreadFrom(c);
    box.dataset.cid = '';
    box.innerHTML = `<button class="cp-bar" data-act="cpFlip" aria-label="Show messages with ${esc(c.name)}${n ? ', ' + n + ' unread' : ''}">${ic('chat')}${n ? `<b class="tab-n" style="position:static">${n}</b>` : ''}<span>Messages</span></button>`;
    return;
  }
  if (box.dataset.cid === c.id && CH && CH.panel && CH.cid === c.id && box.querySelector('#chT')) return;
  if (CH && !CH.panel) return; // a conversation is open over the page; the panel comes back when it closes
  CH = { side: 'coach', cid: c.id, as: 'c', pane: true, panel: true };
  box.dataset.cid = c.id;
  box.innerHTML = chatInner(true, c, 'cp');
  SEG.chatAs = v => {
    CH.as = v;
    $('#chT').placeholder = v === 'u' ? 'Type what they said' : 'Write a message';
  };
  const t = /** @type {HTMLTextAreaElement} */ (box.querySelector('#chT'));
  t.value = MX.draft[c.id] || '';
  t.placeholder = 'Message ' + c.name.split(' ')[0];
  t.addEventListener('input', () => (MX.draft[c.id] = t.value));
  if (!CP.fast && coachingOn()) CP.fast = setInterval(() => CH && CH.panel && chTick(), 2000);
  chatSeen();
  renderChat(true);
}
/* a conversation opening over the page has the box to itself; the panel is drawn again when it closes */
function cpPark() {
  const box = $('#ccPn');
  if (!box || !box.dataset.cid) return;
  cpStop();
  box.innerHTML = '';
  box.dataset.cid = '';
}
A.cpFlip = () => {
  // on Calendar, opening the bar opens it for this visit to the section only
  if (cpWide()) CP.calOpen = !CP.calOpen;
  else LS.set('ember:cpOpen', cpOpen() ? 0 : 1);
  cpMount();
  cvPack($('#ccBody')); // the page may have gone from one column to two (08vq-clientplus.js)
  if ($('#ccPn #chT')) cpFocus();
};
/* put the cursor in the panel's box, unfolding it if need be */
function cpFocus() {
  if (cpWide() ? !CP.calOpen : !cpOpen()) {
    if (cpWide()) CP.calOpen = true;
    else LS.set('ember:cpOpen', 1);
    cpMount();
  }
  const t = /** @type {HTMLTextAreaElement} */ ($('#ccPn #chT'));
  if (t) t.focus();
}
/* the M key on a client's page (08r-desk.js) goes through A.chat, and so here */
/* from the clients table: the client's page, with the cursor in the box */
A.cpMsg = ({ id }) => A.chat({ id });

/* ---------- on a phone: the conversation on a client's Overview ---------- */
function ovMsgCard(c) {
  if (coDesk() || c.kind === 'me' || !guided()) return ''; // the device-only tests keep the prototype's Overview
  const th = threadOf(c),
    n = unreadFrom(c),
    first = c.name.split(' ')[0],
    // with what was written here and has not arrived yet, each saying so
    last = th
      .concat(
        (c.link ? outFor(c.link) : []).map(x => ({ id: 'q' + x.cid, f: 'c', t: x.t, ts: x.at, md: x.md, out: x })),
      )
      .slice(-3);
  return `<section class="card stack wide ov-msg" id="ovMsg" data-tour="client.msgs"><div class="between"><h2>Messages${n ? ` <span class="pill bad">${n} new</span>` : ''}</h2><button class="link" data-act="chat" data-id="${c.id}">${th.length ? 'See all' : 'Open'}</button></div>
    ${
      last.length
        ? `<div class="ov-msg-th" data-act="chat" data-id="${c.id}" role="button" tabindex="0" aria-label="Open the conversation with ${esc(c.name)}">${msgRuns(last, { mine: 'c', foot: m => (m.out ? outSt(m.out) : ''), head: m => (m.ref && m.ref.d ? `<small class="bub-ref">${esc(refWords(m.ref, false))}</small>` : '') }).join('')}</div>`
        : `<p class="small muted">No messages yet. A short note after a session goes a long way.</p>`
    }
    <div class="row" style="gap:8px;align-items:flex-end"><textarea class="inp" id="ovMsgT" aria-label="Message" rows="1" placeholder="${esc((n ? 'Reply to ' : 'Message ') + first)}" autocapitalize="sentences" data-on="chT">${esc(MX.draft[c.id] || '')}</textarea><button class="btn sm ember" data-act="ovMsgGo" aria-label="Send">${ic('send')}</button></div>
    ${c.kind === 'manual' ? `<p class="tiny muted">${esc(first)} is not on Ember. Sending keeps a record and copies the message for WhatsApp or a text.</p>` : c.kind === 'sample' ? `<p class="tiny muted">Sample client. Nothing is sent anywhere.</p>` : ''}</section>`;
}
A.ovMsgGo = async () => {
  const box = /** @type {HTMLTextAreaElement} */ ($('#ovMsgT')),
    c = getClient(CC),
    text = ((box && box.value) || '').trim();
  if (!text || !c) return;
  box.value = ''; // a second tap has nothing to send again
  delete MX.draft[c.id];
  const copy = await msgSend(c, text, null, 'c');
  if (copy === false) {
    MX.draft[c.id] = text;
    if (box.isConnected && !box.value) box.value = text;
    return;
  }
  recOf(c.id).seen = Date.now();
  saveCO();
  renderClient();
  render();
  if (copy) copyText(copy, 'Saved and copied. Paste it into a message to them.');
  else toast(sentSay(msgSend.how, 'Sent.'));
};
/* what is typed on the Overview is kept for the client, as in the conversation itself */
document.addEventListener('input', e => {
  const t = /** @type {HTMLTextAreaElement} */ (e.target);
  if (t && t.id === 'ovMsgT' && CC) MX.draft[CC] = t.value;
});
/* Enter sends on a computer, as in the conversation */
document.addEventListener('keydown', e => {
  const t = /** @type {HTMLElement} */ (e.target);
  if (
    t &&
    t.id === 'ovMsgT' &&
    e.key === 'Enter' &&
    !e.shiftKey &&
    !e.isComposing &&
    matchMedia('(pointer: fine)').matches
  ) {
    e.preventDefault();
    A.ovMsgGo();
  }
});
