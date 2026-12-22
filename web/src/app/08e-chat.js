/* ---------- messaging: one thread per client. Live for people in your Claude organisation; a kept record with copy-out for everyone else ---------- */
const CHAT_MAX = 80;
const mkMsg = (f, t) => ({ id: newId(), f, t: String(t).slice(0, 800), ts: Date.now() });
const legacyMsgs = list =>
  (list || []).map((m, i) => ({ id: 'l' + m.d + i, f: 'c', t: m.t, ts: pdate(m.d).getTime() + i * 60000 }));
const SAMPLE_REPLIES = [
  'Thanks, that helps. Will do.',
  'Got it. I will let you know how it goes.',
  'Sounds good, talk next week.',
  'Legs were sore after Monday but I got through it.',
  'Can we move Thursday to Friday this week?',
  'Weighed in this morning, down a bit.',
  'Struggled at the weekend, back on it today.',
];
/* each sample client starts at a different reply, so the inbox does not read as one line over and over (QA P3-2) */
const sampleReplyAt = (c, i) =>
  SAMPLE_REPLIES[([...String(c.id)].reduce((n, ch) => n + ch.charCodeAt(0), 0) + i) % SAMPLE_REPLIES.length];
/* Coach side: the whole thread with one client, oldest first. */
function threadOf(c) {
  if (!c) return [];
  let th;
  if (c.kind === 'me') th = P.thread || legacyMsgs(P.cmsgs);
  else {
    const r = CO.clients[c.id] || {};
    th = r.thread || legacyMsgs(r.msgs);
    if (c.kind === 'sample' && !r.thread)
      th = th.flatMap((m, i) => [m, { id: m.id + 'r', f: 'u', t: sampleReplyAt(c, i), ts: m.ts + 3 * 3600e3 }]);
    if (c.kind === 'live') {
      const inn = (LIVE[c.uid] || {}).msgs || [];
      th = th.concat(inn.filter(m => !th.some(x => x.id === m.id)));
    }
  }
  return th.slice().sort((a, b) => a.ts - b.ts);
}
const myThread = () => (P.thread || legacyMsgs(P.cmsgs)).slice().sort((a, b) => a.ts - b.ts);
const coachSeen = c =>
  c.kind === 'me'
    ? P.seenU || 0
    : c.kind === 'sample' && !(CO.clients[c.id] || {}).seen
      ? Infinity
      : (CO.clients[c.id] || {}).seen || 0;
/* the message a list shows for a conversation: the newest one still to be read, else the newest of all */
const msgTop = (c, th = threadOf(c), n = unreadFrom(c)) =>
  (n && th.filter(m => m.f === 'u').pop()) || th[th.length - 1];
const unreadFrom = c => threadOf(c).filter(m => m.f === 'u' && m.ts > coachSeen(c)).length;
const myUnread = () => (!FEATURES.coach ? 0 : myThread().filter(m => m.f === 'c' && m.ts > (P.seenC || 0)).length);
const CHAT_QUICK = {
  c: ['Great work this week.', 'How did the session feel?', 'Send me a check-in when you can.'],
  u: ['Done for today.', 'Can we move my next session?', 'Feeling good after that one.'],
};

let CH = null,
  chTimer = 0;
/* two messages more than this apart get the time between them, and start a new run of bubbles */
const CH_GAP = 15 * 60000;
/* the reactions: our own small icons, not emoji */
const RX = { heart: 'heart', up: 'thumb', flame: 'flame', tick: 'check', q: '' };
const RX_LABEL = { heart: 'Heart', up: 'Thumbs up', flame: 'Fire', tick: 'Tick', q: 'Question' };
const rxIcon = k => (RX[k] ? ic(RX[k]) : '<b>?</b>');
/* the link an open conversation runs on, when it is between two accounts; '' for a kept record */
function chLink() {
  if (!CH || !coachingOn() || DEMO) return '';
  if (CH.side === 'me') return hasCoach() ? CG.coach.id : '';
  const c = getClient(CH.cid);
  return (c && c.kind === 'live' && c.link) || '';
}
const chThread = () => (!CH ? [] : CH.side === 'coach' ? threadOf(getClient(CH.cid)) : myThread());
/* the conversation: who it is with, the messages, and the box to write in. In a sheet, or in the middle pane
   of the inbox on a computer (pane). */
function chatInner(coach, c, pane) {
  const own = c && (c.kind === 'manual' || c.kind === 'sample');
  const sub = !coach
    ? (coachingOn() ? !hasCoach() : Store.owner !== false)
      ? 'This thread is with yourself in coach view. Switch views to answer as the coach.'
      : (P.co && P.co.hours && P.co.hours.t) || 'Your coach sees replies the next time they open Ember.'
    : c.kind === 'live'
      ? 'Uses Ember. Messages arrive in their app.' + (CO.hours ? ' They see: "' + CO.hours + '"' : '')
      : c.kind === 'me'
        ? 'You, as your own client. Switch to My view to see it arrive.'
        : c.kind === 'sample'
          ? 'Sample client. Nothing is sent anywhere.'
          : 'Not on Ember. Sending keeps a record and copies the message for WhatsApp or a text.';
  const who = coach ? c.name : hasCoach() ? CG.coach.coach_name : 'Your coach';
  // beside a client's page the name is already the page's title: the panel is just Messages
  if (pane === 'cp')
    return `<div class="sheet-h ch-h"><div class="grow" style="min-width:0"><h3>Messages</h3><div class="tiny muted" style="line-height:1.3">${esc(sub)}</div></div>${notifyCan() ? `<button class="icon-btn ch-bell" data-act="chNotify" aria-pressed="${notifyOn()}" aria-label="Notifications on this computer when a message arrives">${ic('bell')}</button>` : ''}<button class="icon-btn" data-act="cpFlip" aria-label="Fold the conversation away">${ic('chev-r')}</button></div>${chatBody(coach, c, own)}`;
  return `<div class="sheet-h ch-h">${pane ? '' : `<button class="icon-btn" data-act="close" aria-label="Back">${ic('chev-l')}</button>`}${!coach && coached() && photoOk(P.coachPhoto) ? `<img class="av sm ph" src="${P.coachPhoto}" alt="">` : `<span class="av sm">${esc(initials(who))}</span>`}<div class="grow" style="min-width:0"><h3 class="ell">${esc(who)}</h3><div class="tiny muted" style="line-height:1.3">${esc(sub)}</div></div>${notifyCan() ? `<button class="icon-btn ch-bell" data-act="chNotify" aria-pressed="${notifyOn()}" aria-label="Notifications on this computer when a message arrives">${ic('bell')}</button>` : ''}</div>
${chatBody(coach, c, own)}`;
}
/* the messages and the box to write in */
function chatBody(coach, c, own) {
  return `<div class="sheet-b chat" id="chBody"></div>
    <div class="chat-f"><div class="also ch-q">${CHAT_QUICK[coach ? 'c' : 'u'].map(q => `<button data-act="chatQuick">${esc(q)}</button>`).join('')}</div>
      ${
        own
          ? segHtml(
              'chatAs',
              [
                ['c', 'From you'],
                ['u', 'Log their reply'],
              ],
              'c',
            )
          : ''
      }
      ${coach && c.kind !== 'me' ? `<div class="ch-x"><button class="link" data-act="snips">Saved replies</button>${c.kind === 'live' && c.link && coachingOn() ? `<button class="link" data-act="chatLater">Send later</button>` : ''}</div>` : ''}
      <div id="chReply"></div>
      <div class="row" style="align-items:flex-end;gap:8px">${mdTools(coach, c)}<textarea class="inp" id="chT" aria-label="Message" rows="1" placeholder="Write a message" autocapitalize="sentences" data-on="chT"></textarea>${coach && c.kind !== 'me' ? `<button class="icon-btn solid" data-act="chatDraft" aria-label="Draft a message with Ember AI">${ic('spark')}</button>` : ''}<button class="btn sm ember" data-act="chatGo" aria-label="Send">${ic('send')}</button></div></div>`;
}
A.chat = ({ id } = {}) => {
  const coach = isCoach() && !!id,
    c = coach ? getClient(id) : null;
  if (coach && !c) return;
  // on a computer, a client's page has the conversation beside it: go there rather than over it (08vn-msgpanel.js).
  // From a dialog it still opens over, as before, and the panel underneath steps aside until it closes.
  if (
    coach &&
    c.kind !== 'me' &&
    coDesk() &&
    S.tab !== 'msgs' &&
    (!sheets.length || (cpHere() && sheets.length === 1))
  ) {
    if (!cpHere() || CC !== id) A.coClient({ id });
    if (cpHere()) return void setTimeout(cpFocus, 0);
  }
  cpPark();
  // on the inbox page of the workspace a conversation opens in the page, not over it
  if (coach && coDesk() && S.tab === 'msgs' && !$('#ccBody')) {
    MX.cid = id;
    return render();
  }
  CH = { side: coach ? 'coach' : 'me', cid: id || '', as: 'c' };
  openSheet(chatInner(coach, c), true);
  sheets[sheets.length - 1].classList.add('chat-pg'); // a page of its own on a phone, not a sheet
  SEG.chatAs = v => {
    CH.as = v;
    $('#chT').placeholder = v === 'u' ? 'Type what they said' : 'Write a message';
  };
  const fast = coachingOn() ? setInterval(chTick, 2000) : 0; // between two accounts, new messages show within seconds
  chTick();
  sheets[sheets.length - 1]._onClose = () => {
    CH = null;
    clearInterval(chTimer);
    clearInterval(fast);
    render();
    if ($('#ccBody')) renderClient();
  };
  $('#chT').value = MX.draft[coach ? id : 'me'] || ''; // what was being written when it was last open
  chatSeen();
  renderChat();
  if (Store.mode === 'cloud' && (!coach || c.kind === 'live'))
    chTimer = setInterval(async () => {
      if (!CH) return;
      if (CH.side === 'coach') await loadLive();
      else await pullAssign();
      if (CH) {
        chatSeen();
        renderChat();
      }
    }, 20000);
};
function chatSeen() {
  if (!CH) return;
  // the other person can see that the conversation was read: said once for each new message that arrives
  const from = CH.side === 'coach' ? 'u' : 'c',
    got = chThread()
      .filter(m => m.f === from)
      .pop();
  cgMarkRead(chLink(), got ? got.ts : 1);
  if (CH.side === 'me') {
    if (myUnread() || P.coachMsg) {
      P.seenC = Date.now();
      P.coachMsg = null;
      saveProfile();
    }
    return;
  }
  const c = getClient(CH.cid);
  if (!c || !unreadFrom(c)) return;
  if (c.kind === 'me') {
    P.seenU = Date.now();
    saveProfile();
  } else {
    recOf(c.id).seen = Date.now();
    saveCO();
  }
}
/* ---------- drawing a conversation: shared by a client's conversation and a group's chat ----------
   th: the messages, oldest first, each { id, f, t, ts }. o.mine: the f that is "me" (drawn on the right).
   o.rx: reactions by message id ({ theirs, mine }). o.who(m): a name over the first of someone else's run, for a
   chat with more than two people. o.head(m) and o.foot(m): what goes above and below the words. Messages from the
   same person within CH_GAP of each other make a run; a gap, or a new day, puts the time between them. */
function msgRuns(th, o = {}) {
  const rx = o.rx || {};
  let day = '';
  return th.map((m, i) => {
    const dk = dkey(new Date(m.ts)),
      prev = th[i - 1],
      next = th[i + 1],
      gap = !prev || dk !== day || m.ts - prev.ts > CH_GAP,
      run = !gap && prev.f === m.f && !prev.tm === !m.tm,
      tail = !next || next.f !== m.f || !next.tm !== !m.tm || next.ts - m.ts > CH_GAP || dkey(new Date(next.ts)) !== dk,
      r = rx[m.id],
      me = m.f === o.mine && !m.tm, // a message from the owner of the coach's team is nobody's own here
      who = !me && !run && o.who ? o.who(m) : '',
      sep = gap ? `<div class="ch-d">${dk !== day ? niceDate(dk) + ' ' : ''}${hm(m.ts)}</div>` : '';
    day = dk;
    return (
      sep +
      (who ? `<small class="bub-who">${esc(who)}</small>` : '') +
      `<div class="bub ${me ? 'me' : ''}${m.md ? ' md-' + m.md.k : ''}${run ? ' run' : ''}${tail ? ' tail' : ''}${r ? ' has-rx' : ''}" data-id="${esc(m.id)}" title="${hm(m.ts)}">${o.head ? o.head(m) : ''}${m.md ? mdBubble(m.md) : ''}${m.t && !(m.md && m.t === mdWord(m.md)) ? `<p>${esc(m.t)}</p>` : ''}${o.foot ? o.foot(m) : ''}${r ? `<i class="rx">${[r.theirs, r.mine].filter(Boolean).map(rxIcon).join('')}</i>` : ''}</div>`
    );
  });
}
function renderChat(stick) {
  const b = $('#chBody');
  if (!b || !CH) return;
  const cl = CH.side === 'coach' ? getClient(CH.cid) : null,
    th = cl ? threadOf(cl) : myThread(),
    mine = CH.side === 'coach' ? 'c' : 'u',
    link = chLink(),
    rx = (link && (CG.rx || {})[link]) || {},
    // new messages keep the end in view, unless the person has scrolled back to read
    near = stick || !b.dataset.n || b.scrollHeight - b.scrollTop - b.clientHeight < 140,
    // what was written here and has not arrived yet comes last, each saying so
    out = link
      ? outFor(link)
          .filter(x => !cgOwn(CG.coach) || CG.coach.id !== link || (x.side === 'client') === (mine === 'u'))
          .map(x => ({ id: 'q' + x.cid, f: mine, t: x.t, ts: x.at, ref: x.ref, md: x.md, out: x }))
      : [],
    all = th.concat(out),
    last = all[all.length - 1];
  const rows = msgRuns(all, {
    mine,
    rx,
    who: tmMsgWho,
    head: m =>
      m.ref
        ? m.ref.k === 'msg'
          ? `<small class="bub-q">${esc(m.ref.n || 'A message')}</small>`
          : m.ref.k === 'item' || m.ref.k === 'cast' || m.ref.k === 'auto' || ckAuto(m.ref)
            ? ''
            : refChip(m.ref, CH.side === 'me')
        : '',
    foot: m =>
      `${m.ref && m.ref.k === 'item' ? `<button class="bub-card" data-act="libOpenRef" data-id="${esc(m.ref.id)}">${ic('book')}<span class="grow ell">${esc(m.ref.n || 'From your library')}</span>${ic('chev-r')}</button>` : ''}${m.ref && ckAuto(m.ref) ? ckBubble(m.ref) : ''}${m.ref && m.ref.g ? `<small class="bub-g">${CH.side === 'me' ? 'Sent to several clients' : 'A broadcast'}</small>` : ''}${(m.ref && m.ref.a) || m.a ? `<small class="bub-g">${CH.side === 'me' ? 'Scheduled' : 'Sent by your rule'}</small>` : ''}${m.out ? outSt(m.out) : ''}`,
  });
  // under the last message, when it is yours and it went between two accounts: sent, then seen
  const status =
    link && last && last.f === mine && !last.tm && /^m\d+$/.test(last.id)
      ? ((CG.reads || {})[link] || {}).theirs >= last.ts
        ? `<div class="ch-st ch-seen">Seen</div>`
        : `<div class="ch-st">Sent</div>`
      : '';
  const kept = mdKeep(b); // a video or voice note playing goes on playing through a redraw
  b.innerHTML = all.length
    ? rows.join('') +
      status +
      (cl ? chatTail(cl, th) : '') +
      (link && (CG.typing || {})[link]
        ? `<div class="typing" role="status" aria-label="Typing"><i></i><i></i><i></i></div>`
        : '') +
      (link && !P.chTip && th.some(m => /^m\d+$/.test(m.id))
        ? `<div class="ch-tip">${matchMedia('(pointer: coarse)').matches ? 'Press and hold' : 'Right-click'} a message to react or reply.</div>`
        : '')
    : `<p class="empty" style="text-align:center;padding:40px 12px">${CH.side === 'coach' ? 'No messages yet. A short note after a session goes a long way.' : 'No messages yet. Ask your coach anything about your plan.'}</p>`;
  mdRestore(b, kept);
  b.dataset.n = String(all.length);
  if (near) b.scrollTop = b.scrollHeight;
  if (CH.menu) {
    const el = b.querySelector('.bub[data-id="' + CH.menu + '"]');
    if (el) chMenuOpen(/** @type {HTMLElement} */ (el));
  }
}
/* an open conversation between two accounts, every couple of seconds: is the other person typing, have they
   read it, what have they reacted to, and is there anything new */
async function chTick() {
  if (document.hidden) return;
  const link = chLink();
  if (link) {
    try {
      const p = await (await cgApi()).peek(link, Date.now() - (CH.typed || 0) < 3000);
      if (!CH || chLink() !== link) return;
      const map = {};
      for (const [id, me, k] of p.rx || []) (map['m' + id] = map['m' + id] || {})[me ? 'mine' : 'theirs'] = k;
      const was = JSON.stringify([
        (CG.rx || {})[link] || {},
        !!(CG.typing || {})[link],
        ((CG.reads || {})[link] || {}).theirs || 0,
      ]);
      CG.rx = { ...(CG.rx || {}), [link]: map };
      CG.typing = { ...(CG.typing || {}), [link]: !!p.typing };
      CG.reads = { ...(CG.reads || {}), [link]: { mine: 0, ...((CG.reads || {})[link] || {}), theirs: +p.read || 0 } };
      if (JSON.stringify([map, !!p.typing, +p.read || 0]) !== was) renderChat();
    } catch (e) {}
  }
  await cgMsgs();
  if (CH) chatSeen();
}
/* the box grows with what is typed, and the other person is told someone is typing */
I.chT = el => {
  el.style.height = 'auto';
  el.style.height = Math.min(120, el.scrollHeight) + 'px';
  if (CH) MX.draft[CH.side === 'coach' ? CH.cid : 'me'] = el.value; // kept until it is sent, through a reload too
  if (CH && el.value.trim()) CH.typed = Date.now();
};
/* on a computer Enter sends and Shift+Enter starts a new line; on a phone Enter is a new line */
document.addEventListener('keydown', e => {
  const t = /** @type {HTMLElement} */ (e.target);
  if (
    t &&
    t.id === 'chT' &&
    e.key === 'Enter' &&
    !e.shiftKey &&
    !e.isComposing &&
    matchMedia('(pointer: fine)').matches
  ) {
    e.preventDefault();
    A.chatGo();
  }
});

/* ---------- press and hold a message: react to it, reply to it, copy it ---------- */
function chMenuClose() {
  const m = $('.rx-menu');
  if (m) m.remove();
  if (CH) CH.menu = '';
}
function chMenuOpen(el) {
  const id = el.dataset.id || '',
    link = chLink();
  if (!link || !/^m\d+$/.test(id)) return;
  chMenuClose();
  CH.menu = id;
  const cur = (((CG.rx || {})[link] || {})[id] || {}).mine,
    m = document.createElement('div'),
    top = el.getBoundingClientRect().top - $('#chBody').getBoundingClientRect().top;
  m.className = 'rx-menu' + (top < 96 ? ' below' : '');
  m.innerHTML =
    Object.keys(RX)
      .map(
        k =>
          `<button data-act="chReact" data-id="${id}" data-k="${k}" aria-pressed="${cur === k}" aria-label="${RX_LABEL[k]}">${rxIcon(k)}</button>`,
      )
      .join('') +
    `<div class="rx-acts"><button data-act="chReply" data-id="${id}">Reply</button><button data-act="chCopy" data-id="${id}">Copy</button></div>`;
  el.appendChild(m);
  if (!P.chTip) {
    P.chTip = 1; // the line that says how is not needed again
    saveProfile();
  }
}
let chHold = 0,
  chAt = null;
document.addEventListener('pointerdown', e => {
  const t = /** @type {HTMLElement} */ (e.target);
  if (!t || !t.closest) return;
  if (CH && CH.menu && !t.closest('.rx-menu')) chMenuClose();
  const b = /** @type {HTMLElement} */ (t.closest('#chBody .bub'));
  if (!b || e.button || t.closest('.rx-menu, button, a')) return;
  chAt = [e.clientX, e.clientY];
  clearTimeout(chHold);
  // the conversation may have been drawn again under the finger (a message sent or arriving): the one held is found again
  const id = b.dataset.id;
  chHold = setTimeout(() => {
    const now = b.isConnected ? b : $('#chBody .bub[data-id="' + id + '"]');
    if (now) chMenuOpen(now);
  }, 450);
});
for (const ev of ['pointerup', 'pointercancel', 'pointermove'])
  document.addEventListener(ev, e => {
    if (ev !== 'pointermove' || !chAt || Math.hypot(e.clientX - chAt[0], e.clientY - chAt[1]) > 8) clearTimeout(chHold);
  });
for (const ev of ['contextmenu', 'dblclick'])
  document.addEventListener(ev, e => {
    const t = /** @type {HTMLElement} */ (e.target),
      b = t && t.closest && /** @type {HTMLElement} */ (t.closest('#chBody .bub'));
    if (!b || !chLink() || !/^m\d+$/.test(b.dataset.id || '') || t.closest('.rx-menu')) return;
    e.preventDefault();
    clearTimeout(chHold);
    chMenuOpen(b);
  });
A.chReact = async ({ id, k }) => {
  const link = chLink();
  if (!link || !RX_LABEL[k]) return;
  const all = (CG.rx = CG.rx || {}),
    map = (all[link] = all[link] || {}),
    cur = (map[id] = map[id] || {}),
    next = cur.mine === k ? '' : k; // the same one again takes it back
  if (next) cur.mine = next;
  else delete cur.mine;
  if (!cur.mine && !cur.theirs) delete map[id];
  chMenuClose();
  renderChat();
  try {
    await (await cgApi()).react(+id.slice(1), next);
  } catch (e) {
    toast(cgWhy(e));
  }
};
function chReplyDraw() {
  const el = $('#chReply');
  if (el)
    el.innerHTML =
      CH && CH.about
        ? `<div class="ch-rp"><span class="grow ell"><b>About</b> ${esc(refWords(CH.about, CH.side === 'me').replace(/^On /, ''))}</span><button class="icon-btn" data-act="chReplyX" aria-label="Not about this">${ic('x')}</button></div>`
        : CH && CH.reply
          ? `<div class="ch-rp"><span class="grow ell"><b>Replying to</b> ${esc(CH.reply.n)}</span><button class="icon-btn" data-act="chReplyX" aria-label="Cancel the reply">${ic('x')}</button></div>`
          : '';
}
A.chReply = ({ id }) => {
  const m = chThread().find(x => x.id === id);
  if (!m) return;
  CH.reply = { id, n: m.t.replace(/\s+/g, ' ').slice(0, 80) };
  chMenuClose();
  chReplyDraw();
  $('#chT').focus();
};
A.chReplyX = () => {
  if (CH) CH.reply = CH.about = null;
  chReplyDraw();
};
A.chCopy = ({ id }) => {
  const m = chThread().find(x => x.id === id);
  chMenuClose();
  if (m) copyText(m.t, 'Copied.');
};
/* Until 8 December 2026 someone with a coach had a chat button above the microphone. With the five tabs
   messages are in Hub, and what is unread is a count on its tab (hubDot in 08wo-frame.js). Everything that
   used to refresh the button still calls this when a message arrives or is read. */
function msgFab() {
  hubDot();
  msgTitle();
}

/* ---------- noticed when Ember is not in front: the web, while a tab with Ember is open ----------
   The count of unread messages goes in the tab's title, and, if the person switches it on for this computer,
   a new message shows as a notification. Both are made in the browser: nothing is sent to a push service.
   A phone with the app closed is not reached by this; that needs push notifications. */
function msgUnreadAll() {
  if (!guided() || !coachingOn() || DEMO) return 0;
  try {
    return (
      (coached() ? myUnread() : 0) +
      clientList()
        .filter(c => c.kind === 'live')
        .reduce((n, c) => n + unreadFrom(c), 0)
    );
  } catch (e) {
    return 0;
  }
}
function msgTitle() {
  if (!guided()) return;
  const n = msgUnreadAll(),
    t = (n ? '(' + (n > 99 ? '99+' : n) + ') ' : '') + 'Ember';
  if (document.title !== t) document.title = t;
}
// with push on for this device (08vn-push.js) the server's notification says it already, so this one stands down
const notifyCan = () => guided() && coachingOn() && !isNative() && typeof Notification === 'function' && !pushHereOn();
const notifyOn = () => notifyCan() && !!LS.get('ember:notify') && Notification.permission === 'granted';
A.chNotify = async (_, el) => {
  if (!notifyCan()) return;
  if (notifyOn()) {
    LS.set('ember:notify', 0);
    toast('Notifications are off on this computer.');
  } else {
    if (Notification.permission === 'denied')
      return toast(
        "Notifications are blocked for Ember in this browser. Allow them in the browser's site settings, then try again.",
      );
    const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (p !== 'granted') return toast('Not switched on: the browser did not allow it.');
    LS.set('ember:notify', 1);
    toast(
      'On for this computer. While Ember is open in a tab, a new message shows who wrote and the first line.',
      'good',
    );
  }
  if (el) el.setAttribute('aria-pressed', String(notifyOn()));
};
/* called when messages arrive from the server: `fresh` is the ones from the other person, newest last */
function msgNotice(fresh) {
  msgTitle();
  if (!fresh.length || !notifyOn() || !(document.hidden || !document.hasFocus())) return;
  const m = fresh[fresh.length - 1];
  try {
    const n = new Notification(m.who || 'Ember', {
      body: (fresh.length > 1 ? fresh.length + ' new messages. ' : '') + String(m.t).slice(0, 140),
      tag: 'ember-msg-' + m.link, // one notification a conversation, replaced by the next
    });
    n.onclick = () => {
      window.focus();
      n.close();
      // a client's message opens their conversation in the coach view; a coach's opens "your coach" in your own
      if (!CH && (m.cid ? isCoach() : !isCoach())) A.chat(m.cid ? { id: m.cid } : {});
    };
  } catch (e) {}
}
/* a check-in message the server sent on the coach's schedule, in the coach's own words (ref.auto: 1 ready, 2 the
   reminder; a coach's own message about a check-in has no auto and keeps its usual label): marked Scheduled, and
   for the client the "ready" one opens the check-in */
const ckAuto = ref => ref.k === 'ck' && (ref.auto === 1 || ref.auto === 2);
const ckBubble = ref =>
  `${CH.side === 'me' && ref.auto === 1 ? `<button class="bub-card" data-act="cgCheckin" data-kind="checkin">${ic('edit')}<span class="grow ell">${esc(ref.n || 'Your check-in')}</span>${ic('chev-r')}</button>` : ''}<small class="bub-g">${CH.side === 'coach' ? (ref.auto === 2 ? 'Reminder sent by your schedule' : 'Sent by your schedule') : 'Scheduled'}</small>`;
/* a tab in the background stops its usual refresh; this keeps looking for messages, and only for messages */
setInterval(() => {
  if (S.ready && document.hidden && guided() && coachingOn() && !DEMO && (hasCoach() || (CG.clients || []).length))
    cgMsgs();
}, 20000);
A.chatQuick = (_, el) => {
  const t = $('#chT');
  t.value = el.textContent;
  t.focus();
};
/* send one message, from either side. coach: the client it goes to (null for the person writing to their coach).
   about: what it is about or replies to (a ref). as: 'u' to log a reply from a client who is not on Ember.
   Returns false when it did not go; otherwise what to copy for a client who is not on Ember ('' when nothing).
   With no signal it is kept and goes by itself, which counts as gone: msgSend.how is then 'wait', for what is said
   to the person (sentSay in 08ea-saved.js). */
async function msgSend(c, text, about, as, media, file) {
  msgSend.how = '';
  if (!c && hasCoach()) {
    // two real accounts: the message goes on the conversation both of them read
    // a coach who is their own client says which side this was written from (08l-coaching.js)
    const how = await cgSendMsg(CG.coach.id, text, about, media, cgOwn(CG.coach) ? 'client' : '', file);
    if (!how) return false;
    msgSend.how = how === 'wait' ? 'wait' : 'sent';
    P.seenC = Date.now();
    saveProfile();
    return '';
  }
  // there is a coach, and this device does not know them yet: the words stay in the box rather than go nowhere
  if (!c && coachingOn() && P.coHad && !DEMO) return false;
  const m = mkMsg(c && as === 'u' && c.kind !== 'me' && c.kind !== 'live' ? 'u' : c ? 'c' : 'u', text);
  if (about && about.k !== 'msg') m.ref = about;
  if (!c) {
    if (media) return false;
    P.thread = myThread().concat([m]).slice(-CHAT_MAX);
    P.seenC = Date.now();
    saveProfile();
    lastPub = 0;
    publishStatus();
    return '';
  }
  if (c.kind === 'live' && c.link && coachingOn()) {
    const how = await cgSendMsg(c.link, text, about, media, '', file);
    if (!how) return false;
    msgSend.how = how === 'wait' ? 'wait' : 'sent';
    recOf(c.id).seen = Date.now();
    saveCO();
    return '';
  }
  if (media) return false; // a file goes only between two accounts (08vx-media.js offers it only there)
  if (c.kind === 'me') {
    P.thread = threadOf(c).concat([m]).slice(-CHAT_MAX);
    P.seenU = Date.now();
    saveProfile();
    return '';
  }
  const r = recOf(c.id),
    th = (r.thread || (c.kind === 'sample' ? threadOf(c) : legacyMsgs(r.msgs))).concat([m]).slice(-CHAT_MAX);
  if (c.kind === 'live' && !(await pushAssign(c.uid, 'chat', { list: th.filter(x => x.f === 'c').slice(-30) })))
    return false;
  r.thread = th;
  r.seen = Date.now();
  saveCO();
  return m.f === 'c' && c.kind === 'manual' ? m.t : '';
}
A.chatGo = async () => {
  const box = $('#chT'),
    text = (box.value || '').trim();
  if (!text || !CH) return;
  const about = CH.about || (CH.reply && chLink() ? { k: 'msg', id: CH.reply.id, n: CH.reply.n } : null),
    c = CH.side === 'coach' ? getClient(CH.cid) : null;
  if (CH.side === 'coach' && !c) return;
  // the box empties at once, so a second tap has nothing to send again; the message shows in the conversation and
  // says how far it has got. Refused, everything goes back as it was
  const was = { reply: CH.reply, about: CH.about },
    dk = c ? c.id : 'me';
  box.value = '';
  box.style.height = '';
  delete MX.draft[dk];
  Object.assign(CH, { reply: null, about: null, typed: 0 });
  chReplyDraw();
  const going = msgSend(c, text, about, CH.as);
  renderChat(true);
  const copy = await going;
  if (copy === false) {
    if (!MX.draft[dk]) MX.draft[dk] = text;
    const now = /** @type {HTMLTextAreaElement} */ ($('#chT'));
    if (now && CH && (CH.side === 'coach' ? CH.cid : 'me') === dk) {
      if (!now.value) now.value = text;
      Object.assign(CH, was);
      chReplyDraw();
      renderChat();
    }
    return;
  }
  renderChat(true);
  if (copy) copyText(copy, 'Saved and copied. Paste it into a message to them.');
};
A.chatDraft = async () => {
  if (!AI.sample) return toast('Drafting needs Ember AI, which is not available in this view.');
  const c = getClient(CH.cid),
    st = c.st || {},
    box = $('#chT'),
    was = box.value;
  box.value = 'Drafting…';
  try {
    const r = await AI.sample.json(
      [
        'chat_draft',
        {
          name: c.name,
          p1: c.goal || 'not stated',
          p2: st.sess7 ?? 'unknown',
          p3: st.plan7 || 'none',
          p4: st.progN || 'no program',
          p5: st.logged7 ?? 'unknown',
          p6: st.kcalAvg || 'unknown',
          p7: st.kcalT || 'no target',
          p8: st.kg ?? 'unknown',
          p9: st.readyWs ? 'not given' : (readyWords(st) ?? 'not checked in'),
          p10:
            alertsFor(st)
              .filter(a => !st.readyWs || !/recovery/i.test(a))
              .join('; ') || 'none',
          p11:
            (threadOf(c)
              .slice(-6)
              .map(m => (m.f === 'c' ? 'Coach: ' : 'Client: ') + m.t)
              .join('\n') || 'none') + coTone(),
        },
      ],
      { cache: false },
    );
    if (CH && $('#chT')) $('#chT').value = String((r && r.text) || '').slice(0, 800) || was;
  } catch (e) {
    if ($('#chT')) $('#chT').value = was;
    toast(aiError(e));
  }
};
/* A one-line way into the thread, for Today and Train. */
function msgStrip() {
  if (!FEATURES.coach) return '';
  const th = myThread();
  if (!th.length && Store.owner !== false) return '';
  const n = myUnread(),
    last = th[th.length - 1];
  return `<button class="pstrip ${n ? 'hot' : ''}" data-act="chat">${ic('chat')}<span class="grow"><b>${n ? (n === 1 ? 'New message from your coach' : n + ' new messages from your coach') : 'Messages with your coach'}</b><small class="ell">${last ? esc((last.f === 'u' ? 'You: ' : '') + last.t) : 'Ask anything about your plan.'}</small></span>${n ? `<span class="pill bad">${n}</span>` : ic('chev-r')}</button>`;
}
/* Coach view: every thread with something in it, unread first. */
function inboxCard() {
  const rows = clientList()
    .map(c => ({ c, th: threadOf(c), n: unreadFrom(c) }))
    .filter(x => x.th.length)
    .sort((a, b) => (b.n > 0) - (a.n > 0) || b.th[b.th.length - 1].ts - a.th[a.th.length - 1].ts);
  return `<section class="card" style="padding:4px 14px 6px"><div class="between" style="padding:10px 0 2px"><h2>Messages</h2><span class="muted small">${rows.filter(x => x.n).length} unread</span></div>${
    rows.length
      ? rows
          .slice(0, 12)
          .map(({ c, th, n }) => {
            const m = msgTop(c, th, n);
            return `<button class="crow" data-act="chat" data-id="${c.id}"><span class="av">${esc(initials(c.name))}</span><span class="grow" style="min-width:0"><span class="row" style="gap:6px"><b class="ell">${esc(c.name)}</b>${kindPill(c)}<span class="tiny muted" style="margin-left:auto;white-space:nowrap">${niceDate(dkey(new Date(m.ts)))}</span></span><span class="small ${n ? '' : 'muted'} ell" style="display:block">${esc((m.f === 'c' ? 'You: ' : '') + m.t)}</span></span>${n ? `<span class="pill bad">${n}</span>` : ''}</button>`;
          })
          .join('')
      : `<p class="empty" style="padding-bottom:10px">Open a client and tap Message to start a thread.</p>`
  }</section>`;
}
