/* ================= a group's chat and its files =================
   Owner's approval, 2 December 2026: "proper groups with chat / vault upload". Each group is a conversation for
   everyone in it, the coach's and the members', with its files beside it. The rules:
   - A member is shown by the name they chose, never their real name. The coach also sees who each one is.
   - The coach can remove any message, pin one, stop a member writing for a while, or keep the group to themselves
     (talk 'coach'). Anyone can report a message: it is hidden from them at once and the coach decides.
   - A photo is made smaller and taken through a canvas on the device before it goes, which also leaves out where
     and on what it was taken. It sits in the private group-photos store, opened by links that last six hours.
   - Video is a link, never an upload, and a link's picture is never fetched.
   - Nothing in a group goes to Ember AI.
   The chat asks the server every two seconds while it is open (there is no live socket), as the one-to-one chat
   does, and once in a while asks for everything so a removed message goes for everyone. */
const GQ = {
  id: '',
  side: '', // 'coach' or 'me'
  tab: 'chat',
  d: {}, // by group: { msgs, rx, typing, last, talk, closed, silenced, files, at }
  urls: {},
  reply: null,
  photo: null, // { blob, url } waiting to go
  ref: null, // the coach's link with a title
  pin: false,
  later: '',
  draft: draftBox('g'), // what was being written, by group: kept through a reload (08ea-saved.js)
  menu: '',
  timer: 0,
  tick: 0,
  typed: 0,
  busy: false,
};
const GC_PHOTO_MAX = 10 * 1024 * 1024;
const GC_FILE_MAX = 25 * 1024 * 1024;
const GC_FILE_TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const gcD = id => (GQ.d[id] = GQ.d[id] || { msgs: [], rx: {}, typing: [], last: 0, talk: 'all', files: null });

/* a sample group's chat: its posts as the coach's, and two members' messages, all invented and marked Sample */
function gcSampleData(g) {
  const ms = (g.members || []).filter(m => m.state === 'joined'),
    posts = (g.one.posts || []).slice().sort((a, b) => a.at.localeCompare(b.at)),
    out = posts.map((p, i) => ({
      id: i + 1,
      coach: true,
      mine: true,
      name: '',
      body: p.body,
      ref: p.ref,
      photo: null,
      pinned: p.pinned,
      at: p.at,
      seen: 3,
    }));
  if (ms[0])
    out.push({
      id: 90,
      coach: false,
      mine: false,
      name: ms[0].name,
      l: ms[0].link_id,
      body: 'Logged everything yesterday, even the takeaway. Felt good to get it down.',
      at: addDays(today(), -1) + 'T19:12:00Z',
    });
  if (ms[1])
    out.push({
      id: 91,
      coach: false,
      mine: false,
      name: ms[1].name,
      l: ms[1].link_id,
      body: 'Same here. Train day today, so I am on the train on the map.',
      reply: { id: 90, body: 'Logged everything yesterday, even the takeaway.', name: ms[0] ? ms[0].name : '' },
      at: today() + 'T07:40:00Z',
    });
  // a question nobody has answered yet, so the Overview has one to show
  if (ms[2])
    out.push({
      id: 92,
      coach: false,
      mine: false,
      name: ms[2].name,
      l: ms[2].link_id,
      body: "Is it fine to swap Thursday's session to Saturday this week?",
      at: addDays(today(), -1) + 'T20:30:00Z',
    });
  // a poll and a live call from the coach, with invented answers, so a coach sees how both read
  out.push(
    {
      id: 80,
      coach: true,
      mine: true,
      name: '',
      body: 'Which morning suits for the group walk?',
      ref: { k: 'poll', o: ['Saturday', 'Sunday', 'Either is fine'] },
      at: addDays(today(), -8) + 'T09:00:00Z',
      sample: true,
    },
    {
      id: 81,
      coach: true,
      mine: true,
      name: '',
      body: '',
      ref: {
        k: 'call',
        t: 'Live Q and A: your first month',
        at: addDays(today(), 3) + 'T19:00:00Z',
        mins: 30,
        url: 'https://meet.example.com/sample',
      },
      at: addDays(today(), -8) + 'T09:05:00Z',
      sample: true,
    },
  );
  out.sort((a, b) => a.at.localeCompare(b.at));
  return {
    msgs: out,
    rx: { 1: { flame: 2, heart: 1 }, 90: { up: 1 } },
    mine: {},
    typing: [],
    talk: 'all',
    last: 92,
    tally: { 80: { n: [3, 2, 1], mine: null, shown: true }, 81: { n: [4, 1], mine: null, shown: true } },
  };
}

/* the data for a group, the sample's made up on the device */
const gcData = g => (g && g.sample ? (GQ.d.sample = GQ.d.sample || gcSampleData(g)) : gcD(g.id));

/* ---------- asking the server ---------- */
async function gcFetch(full) {
  const id = GQ.id;
  if (!id || id === 'sample') return;
  const d = gcD(id),
    sent = outSent(id);
  let v;
  try {
    v = await (await grApi()).chat(id, full ? 0 : d.last, Date.now() - GQ.typed < 3000);
  } catch (e) {
    if (e && e.code === 'not_found' && GQ.side === 'me') {
      gcStop();
      toast('You are no longer in that group.');
      closeAll();
    }
    return;
  }
  const gone = sent(); // what had gone before this was asked is among the messages by now
  if (GQ.id !== id) return;
  const was = JSON.stringify([d.msgs.length, d.last, d.rx, d.typing, d.talk, d.closed, d.silenced]);
  if (full) d.msgs = v.msgs || [];
  else {
    const have = new Set(d.msgs.map(m => m.id));
    for (const m of v.msgs || []) if (!have.has(m.id)) d.msgs.push(m);
  }
  d.msgs.sort((a, b) => a.at.localeCompare(b.at) || a.id - b.id);
  const rx = {},
    mine = {};
  for (const [pid, k, me] of v.rx || []) {
    (rx[pid] = rx[pid] || {})[k] = (rx[pid][k] || 0) + 1;
    if (me) mine[pid] = k;
  }
  Object.assign(d, {
    rx,
    mine,
    typing: v.typing || [],
    last: Math.max(d.last || 0, ...d.msgs.map(m => m.id), 0),
    talk: v.talk || 'all',
    closed: !!v.closed,
    silenced: v.silenced || null,
    at: Date.now(),
  });
  const changed = JSON.stringify([d.msgs.length, d.last, d.rx, d.typing, d.talk, d.closed, d.silenced]) !== was;
  if (changed || full || gone) {
    gcDraw();
    gcFootDraw();
  }
  if (changed || full || GQ.tick % 4 === 0) gcTallyLoad(id);
  gcPhotos();
}
function gcStop() {
  clearInterval(GQ.timer);
  GQ.timer = 0;
}
/* start asking every two seconds while the chat is on the screen; it stops by itself once it is gone */
function gcStart(id, side) {
  if (GQ.id !== id) {
    GQ.reply = null;
    GQ.photo = null;
    GQ.ref = null;
    GQ.pin = false;
    GQ.later = '';
    GQ.menu = '';
  }
  GQ.id = id;
  GQ.side = side;
  if (id === 'sample') return gcStop();
  if (GQ.timer) return;
  gcFetch(true);
  GQ.tick = 0;
  GQ.timer = setInterval(() => {
    if (!$('#gcBody') && !$('#gcFiles')) return gcStop();
    if (document.hidden) return;
    GQ.tick++;
    gcFetch(GQ.tick % 8 === 0);
  }, 2000);
}

/* ---------- drawing the chat ---------- */
const gcCoachName = () => (GQ.side === 'coach' ? 'You' : hasCoach() ? CG.coach.coach_name : 'Your coach');
function gcWho(m) {
  if (m.coach) return GQ.side === 'coach' ? 'You' : gcCoachName();
  const real = GQ.side === 'coach' && m.l ? (libClients().find(c => c.link === m.l) || {}).name || '' : '',
    name = m.name || 'A former member';
  return esc(name) + (real && real !== m.name ? ` <span class="muted">${esc(real)}</span>` : '');
}
/* words, with any https address made a link that opens on its own tab and tells the site nothing more */
function gcText(t) {
  return esc(t).replace(
    /https:\/\/[^\s<>"']+/g,
    u =>
      `<a href="${u.replace(/&amp;/g, '&').replace(/"/g, '%22')}" target="_blank" rel="noopener noreferrer">${u}</a>`,
  );
}
function gcBubble(m, prev, next, d) {
  const mine = m.mine,
    same = (a, b) => a && b && a.mine === b.mine && a.coach === b.coach && a.name === b.name && a.l === b.l,
    near = (a, b) => Math.abs(new Date(a.at).getTime() - new Date(b.at).getTime()) < CH_GAP,
    run = prev && same(prev, m) && near(prev, m) && dkey(new Date(prev.at)) === dkey(new Date(m.at)),
    tail = !next || !same(next, m) || !near(m, next),
    rx = (d.rx || {})[m.id] || {},
    my = (d.mine || {})[m.id],
    kinds = Object.keys(rx),
    later = new Date(m.at).getTime() > Date.now() + 30000,
    ref = m.ref ? cleanRef(m.ref) : null,
    ask = ref && (ref.k === 'call' || ref.k === 'poll');
  const who =
    !mine && !run
      ? `<small class="gc-who ${m.coach ? 'gc-coach' : ''}">${gcWho(m)}${m.coach ? ' <span class="pill">Coach</span>' : ''}</small>`
      : '';
  const quote = m.reply
    ? `<small class="bub-q">${esc(m.reply.coach ? (GQ.side === 'coach' ? 'You' : gcCoachName()) : m.reply.name || 'A former member')}: ${esc(m.reply.photo && !m.reply.body ? 'A photo' : m.reply.body || '')}</small>`
    : '';
  const photo = m.photo
    ? `<button class="gc-ph" data-act="gcPhoto" data-p="${esc(m.photo)}" aria-label="Open the photo"><img alt="A photo" data-ph="${esc(m.photo)}" ${GQ.urls[m.photo] ? `src="${GQ.urls[m.photo]}"` : ''}></button>`
    : '';
  const link = ask
    ? gcAskCard(m, ref, d)
    : ref
      ? `<a class="gr-ref gc-ref" href="${esc(ref.url)}" target="_blank" rel="noopener noreferrer">${ic(ref.k === 'video' ? 'play' : 'link')}<span class="grow"><b>${esc(ref.n || (ref.k === 'video' ? 'Watch the video' : 'Open the link'))}</b><small>${esc(new URL(ref.url).hostname.replace(/^www\./, ''))}</small></span></a>`
      : '';
  const flags = [
    m.pinned ? `${ic('flag')} Pinned` : '',
    m.ref && m.ref.k === 'auto' ? 'Weekly post' : '',
    later ? 'For ' + niceDate(dkey(new Date(m.at))) + ' ' + hm(new Date(m.at).getTime()) : '',
    GQ.side === 'coach' && m.reports
      ? `<b class="gc-rep">Reported${m.reports > 1 ? ' ' + m.reports + ' times' : ''}</b>`
      : '',
  ].filter(Boolean);
  return `${who}<div class="bub gc-m ${mine ? 'me' : ''}${run ? ' run' : ''}${tail ? ' tail' : ''}${kinds.length ? ' has-rx' : ''}${later ? ' later' : ''}" data-id="${m.id}" title="${hm(new Date(m.at).getTime())}">${quote}${photo}${m.body ? `<p>${gcText(m.body)}</p>` : ''}${link}${flags.length ? `<small class="gc-flag">${flags.join(' · ')}</small>` : ''}${m.out ? outSt(m.out) : ''}${kinds.length ? `<i class="rx gc-rx">${kinds.map(k => `<span class="${my === k ? 'on' : ''}">${rxIcon(k)}${rx[k] > 1 ? `<b>${rx[k]}</b>` : ''}</span>`).join('')}</i>` : ''}</div>`;
}
function gcDraw() {
  const b = $('#gcBody'),
    g = GQ.id === 'sample' ? grSample() : GQ.side === 'coach' ? grFind(GQ.id) : grcFind(GQ.id);
  if (!b || !g) return;
  const d = gcData(g),
    ms = (d.msgs || []).concat(
      // what was written here and has not arrived yet comes last, each saying so
      outFor(g.id, d.msgs).map(x => ({
        id: 'q' + x.cid,
        mine: true,
        coach: GQ.side === 'coach',
        body: x.t,
        ref: x.ref,
        photo: x.path || '',
        at: new Date(x.at).toISOString(),
        pinned: !!(x.opt && x.opt.pinned),
        out: x,
      })),
    ),
    near = !b.dataset.n || b.scrollHeight - b.scrollTop - b.clientHeight < 140;
  let day = '';
  const rows = ms.map((m, i) => {
    const dk = dkey(new Date(m.at)),
      prev = ms[i - 1],
      gap = !prev || dk !== day || new Date(m.at).getTime() - new Date(prev.at).getTime() > CH_GAP,
      sep = gap ? `<div class="ch-d">${dk !== day ? niceDate(dk) + ' ' : ''}${hm(new Date(m.at).getTime())}</div>` : '';
    day = dk;
    return sep + gcBubble(m, gap ? null : prev, ms[i + 1], d);
  });
  // under the coach's last message: how many members have seen it
  const lastMine = GQ.side === 'coach' ? ms.filter(m => m.mine).pop() : null,
    of = GQ.side === 'coach' ? grJoined(g).length : 0,
    seen =
      lastMine && lastMine === ms[ms.length - 1] && lastMine.seen != null && of
        ? `<div class="ch-st">Seen by ${lastMine.seen} of ${of}</div>`
        : '';
  const typing = (d.typing || []).length
    ? `<div class="gc-typing" role="status"><div class="typing" aria-hidden="true"><i></i><i></i><i></i></div><small>${esc(
        d.typing
          .map(n => (n === 'coach' ? gcCoachName() : n || 'Someone'))
          .slice(0, 2)
          .join(' and '),
      )} ${d.typing.length > 1 ? 'are' : 'is'} writing</small></div>`
    : '';
  b.innerHTML = ms.length
    ? rows.join('') + seen + typing
    : `<p class="empty" style="text-align:center;padding:40px 12px">${GQ.side === 'coach' ? 'Nothing here yet. Say hello: everyone who joined sees it in their app.' : 'Nothing here yet. Say hello to the group.'}</p>${typing}`;
  b.dataset.n = String(ms.length);
  if (near) b.scrollTop = b.scrollHeight;
  if (GQ.menu) {
    const el = b.querySelector('.bub[data-id="' + GQ.menu + '"]');
    if (el) gcMenuOpen(/** @type {HTMLElement} */ (el));
  }
  const pins = $('#gcPins');
  if (pins) pins.innerHTML = gcPinsHtml(ms);
  // a report can come in while the chat is open, or with the messages after it is drawn
  const reps = $('#gcReps');
  if (reps) reps.innerHTML = gcReportsBanner(g);
}
function gcPinsHtml(ms) {
  const p = ms.filter(m => m.pinned && new Date(m.at).getTime() <= Date.now()).pop();
  return p
    ? `<button class="gc-pin" data-act="gcGoTo" data-id="${p.id}">${ic('flag')}<span class="grow ell"><b>Pinned</b> ${esc(p.body || (p.photo ? 'A photo' : (p.ref && p.ref.n) || 'A link'))}</span></button>`
    : '';
}
A.gcGoTo = ({ id }) => {
  const el = $('#gcBody .bub[data-id="' + id + '"]');
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.classList.add('gc-hi');
  setTimeout(() => el.classList.remove('gc-hi'), 1600);
};
/* links for the photos on the screen, six hours each, asked for together */
async function gcPhotos() {
  const want = [...document.querySelectorAll('#gcBody img[data-ph]:not([src]), #gcFiles img[data-ph]:not([src])')]
    .map(i => i.getAttribute('data-ph'))
    .filter(p => p && !GQ.urls[p]);
  if (!want.length || GQ.id === 'sample') return;
  try {
    for (const x of outFor(GQ.id)) {
      // one still waiting to go, after a reload: shown from the copy on this device
      const blob = x.path && want.includes(x.path) && (await SENDING_FILES.get(x.cid));
      if (blob) GQ.urls[x.path] = URL.createObjectURL(blob);
    }
    const ask = [...new Set(want)].filter(p => !GQ.urls[p]);
    if (ask.length) Object.assign(GQ.urls, await (await grApi()).photoUrls(ask));
  } catch (e) {
    return;
  }
  document.querySelectorAll('img[data-ph]:not([src])').forEach(i => {
    const u = GQ.urls[i.getAttribute('data-ph') || ''];
    if (u) i.setAttribute('src', u);
  });
}
A.gcPhoto = ({ p }) => {
  const u = GQ.urls[p];
  if (!u) return;
  openSheet(
    `${sh('Photo')}<div class="sheet-b"><img class="gc-full" src="${u}" alt="A photo posted in the group"></div>`,
    true,
  );
};

/* ---------- the box to write in ---------- */
function gcFootHtml(g) {
  const d = gcData(g),
    coach = GQ.side === 'coach',
    who = hasCoach() ? CG.coach.coach_name : 'Your coach';
  // a sample can show how a reply starts (Welcome and Reply on Community's Overview), and still sends nothing
  if (g.sample)
    return GQ.draft.sample
      ? `<div class="chat-f gc-f"><p class="tiny muted">A sample group: this is how your reply starts, and nothing is sent from here.</p><div class="row" style="align-items:flex-end;gap:8px"><textarea class="inp" id="gcT" rows="1" maxlength="4000" data-on="gcT">${esc(GQ.draft.sample)}</textarea><button class="btn sm ember" data-act="gcSend" aria-label="Send">${ic('send')}</button></div></div>`
      : `<div class="chat-f gc-f"><p class="small muted">A sample group: nothing can be sent from here.</p></div>`;
  if (g.closed || d.closed)
    return `<div class="chat-f gc-f"><p class="small muted">${coach ? 'This group is closed. Open it again to write.' : esc(who) + ' has closed this group. You can still read it.'}</p></div>`;
  if (!coach && d.talk === 'coach')
    return `<div class="chat-f gc-f"><p class="small muted">Only ${esc(who)} writes here for now. You can react to anything.</p></div>`;
  if (!coach && d.silenced && new Date(d.silenced).getTime() > Date.now())
    return `<div class="chat-f gc-f"><p class="small muted">${esc(who)} has paused your messages in this group${d.silenced === 'infinity' || new Date(d.silenced).getFullYear() > 9000 ? '' : ' until ' + niceDate(dkey(new Date(d.silenced))) + ' ' + hm(new Date(d.silenced).getTime())}. You can still read and react.</p></div>`;
  const dr = GQ.draft[g.id] || '';
  return `<div class="chat-f gc-f">
    <div id="gcRp">${GQ.reply ? `<div class="ch-rp"><span class="grow ell"><b>Replying to</b> ${esc(GQ.reply.n)}</span><button class="icon-btn" data-act="gcReplyX" aria-label="Cancel the reply">${ic('x')}</button></div>` : ''}</div>
    <div id="gcPrev">${gcPrevHtml()}</div>
    ${coach ? `<div class="ch-x gc-opts"><button class="link" data-act="gcLink">${GQ.ref ? 'Change the link' : 'Add a video or link'}</button><button class="link" data-act="gcPinTog" aria-pressed="${GQ.pin}">${GQ.pin ? 'Will be pinned' : 'Pin it'}</button><button class="link" data-act="gcCall">Live call</button><button class="link" data-act="gcPoll">Poll</button><button class="link" data-act="gcLater">${GQ.later ? 'For ' + esc(niceDate(GQ.later.slice(0, 10)) + ' ' + GQ.later.slice(11, 16)) : 'Send later'}</button></div>` : ''}
    <div class="row" style="align-items:flex-end;gap:8px"><label class="icon-btn gc-up" aria-label="Add a photo">${ic('camera')}<input type="file" id="gqF" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" data-on="gcFile" hidden></label><textarea class="inp" id="gcT" rows="1" maxlength="${coach ? 4000 : 2000}" placeholder="Write to the group" autocapitalize="sentences" data-on="gcT">${esc(dr)}</textarea><button class="btn sm ember" data-act="gcSend" aria-label="Send">${ic('send')}</button></div></div>`;
}
function gcPrevHtml() {
  const bits = [];
  if (GQ.photo)
    bits.push(
      `<span class="gc-prev"><img src="${GQ.photo.url}" alt="The photo to send"><button class="icon-btn" data-act="gcPhotoX" aria-label="Take the photo off">${ic('x')}</button></span>`,
    );
  if (GQ.ref)
    bits.push(
      `<span class="ch-rp"><span class="grow ell">${ic(GQ.ref.k === 'video' ? 'play' : 'link')} ${esc(GQ.ref.n || GQ.ref.url)}</span><button class="icon-btn" data-act="gcLinkX" aria-label="Take the link off">${ic('x')}</button></span>`,
    );
  return bits.join('');
}
function gcFootDraw() {
  const f = $('#gcFoot'),
    g = GQ.id === 'sample' ? grSample() : GQ.side === 'coach' ? grFind(GQ.id) : grcFind(GQ.id);
  if (!f || !g) return;
  const t = /** @type {HTMLTextAreaElement} */ ($('#gcT')),
    focus = t && document.activeElement === t,
    at = t ? t.selectionStart : 0,
    html = gcFootHtml(g);
  if (f.dataset.h === html) return;
  f.dataset.h = html;
  f.innerHTML = html;
  const n = /** @type {HTMLTextAreaElement} */ ($('#gcT'));
  if (n && focus) {
    n.focus();
    n.setSelectionRange(at, at);
  }
}
I.gcT = el => {
  el.style.height = 'auto';
  el.style.height = Math.min(120, el.scrollHeight) + 'px';
  GQ.draft[GQ.id] = el.value;
  if (el.value.trim()) GQ.typed = Date.now();
};
document.addEventListener('keydown', e => {
  const t = /** @type {HTMLElement} */ (e.target);
  if (
    t &&
    t.id === 'gcT' &&
    e.key === 'Enter' &&
    !e.shiftKey &&
    !e.isComposing &&
    matchMedia('(pointer: fine)').matches
  ) {
    e.preventDefault();
    A.gcSend();
  }
});
/* a photo is drawn again through a canvas, at most 1600 pixels across, as a JPEG: smaller, and without the
   details a camera puts in the file (where it was taken, the phone) */
async function gcShrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)),
      cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * k));
    cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return await new Promise(res => cv.toBlob(b => res(b), 'image/jpeg', 0.85));
  } finally {
    URL.revokeObjectURL(url);
  }
}
I.gcFile = async el => {
  const f = el.files && el.files[0];
  el.value = '';
  if (!f) return;
  if (!/^image\//.test(f.type)) return toast('Choose a photo');
  let blob = null;
  try {
    blob = await gcShrink(f);
  } catch (e) {}
  if (!blob) return toast('That photo could not be read here. Try a JPEG or a PNG.');
  if (blob.size > GC_PHOTO_MAX) return toast('That photo is too large, even made smaller.');
  if (GQ.photo) URL.revokeObjectURL(GQ.photo.url);
  GQ.photo = { blob, url: URL.createObjectURL(blob) };
  $('#gcPrev').innerHTML = gcPrevHtml();
};
A.gcPhotoX = () => {
  if (GQ.photo) URL.revokeObjectURL(GQ.photo.url);
  GQ.photo = null;
  $('#gcPrev').innerHTML = gcPrevHtml();
};
A.gcLink = () =>
  openSheet(
    `${sh('A video or a link')}<div class="sheet-b stack"><label class="f">Address<input class="inp" id="gqU" type="url" inputmode="url" placeholder="https://youtu.be/…" value="${esc((GQ.ref && GQ.ref.url) || '')}"></label><label class="f">Its title, optional<input class="inp" id="gqN" maxlength="80" placeholder="Week two: why protein helps" value="${esc((GQ.ref && GQ.ref.n) || '')}"></label><p class="tiny muted">A video stays on its own site: Ember does not load its picture, so the site is not told who opened the group.</p></div><div class="sheet-f"><button class="btn ember" data-act="gcLinkSave">Add it</button></div>`,
  );
A.gcLinkSave = () => {
  const r = cleanRef({ url: $('#gqU').value.trim(), n: $('#gqN').value.trim() });
  if (!r) return toast('Use a full address that starts with https://');
  GQ.ref = r;
  closeSheet();
  gcFootDraw();
};
A.gcLinkX = () => {
  GQ.ref = null;
  gcFootDraw();
};
A.gcPinTog = () => {
  GQ.pin = !GQ.pin;
  gcFootDraw();
};
A.gcLater = () =>
  openSheet(
    `${sh('Send it later')}<div class="sheet-b stack"><label class="f">When<input class="inp" id="gqAt" type="datetime-local" min="${today()}T00:00" value="${esc(GQ.later || addDays(today(), 1) + 'T08:00')}"></label><p class="tiny muted">Members see it at that time. Until then only you see it, marked with its time.</p></div><div class="sheet-f">${GQ.later ? `<button class="btn ghost" data-act="gcLaterX">Send now instead</button>` : ''}<button class="btn ember" data-act="gcLaterSave">Set the time</button></div>`,
  );
A.gcLaterSave = () => {
  const v = $('#gqAt').value;
  if (!v || new Date(v).getTime() < Date.now() + 60000) return toast('Choose a time from now on');
  GQ.later = v;
  closeSheet();
  gcFootDraw();
};
A.gcLaterX = () => {
  GQ.later = '';
  closeSheet();
  gcFootDraw();
};
const GC_WHY = {
  slow: 'Slow down a little: try again in a minute.',
  silenced: 'Your messages are paused in this group for now.',
  coach_only: 'Only your coach writes here for now.',
  closed: 'This group is closed.',
  long: 'That is too long for one message.',
  photo: 'That photo did not go. Try it again.',
  not_found: 'You are no longer in that group.',
};
A.gcSend = async () => {
  if (GQ.id === 'sample') return toast('A sample group: nothing is sent.');
  if (GQ.busy || !GQ.id) return;
  const t = /** @type {HTMLTextAreaElement} */ ($('#gcT'));
  if (!t) return;
  const body = t.value.trim(),
    coach = GQ.side === 'coach';
  if (!body && !GQ.photo && !GQ.ref) return;
  GQ.busy = true;
  const id = GQ.id,
    was = { photo: GQ.photo, ref: GQ.ref, reply: GQ.reply, pin: GQ.pin, later: GQ.later },
    api = await grApi(),
    path = GQ.photo ? api.photoPath(Store.uid, id) : '',
    x = {
      k: 'g',
      to: id,
      t: body,
      ref: coach ? GQ.ref : null,
      ...(path ? { path } : {}),
      opt: {
        reply: GQ.reply ? GQ.reply.id : null,
        pinned: coach && GQ.pin,
        at: coach && GQ.later ? new Date(GQ.later).toISOString() : null,
      },
    };
  if (path) GQ.urls[path] = GQ.photo.url; // its own picture stands in the chat until the server's link does
  // the box empties at once and the message shows in the chat, saying how far it has got (08ea-saved.js)
  t.value = '';
  t.style.height = 'auto';
  delete GQ.draft[id];
  Object.assign(GQ, { photo: null, ref: null, reply: null, pin: false, later: '' });
  gcFootDraw();
  const going = outQ().add(x, was.photo ? was.photo.blob : null);
  GQ.busy = false;
  gcDraw();
  const b = $('#gcBody');
  if (b) b.scrollTop = b.scrollHeight;
  const r = await going;
  if (r.how === 'bad') {
    toast(unsentSay(x, r.why));
    if (!GQ.draft[id]) GQ.draft[id] = body;
    // refused: everything goes back as it was, unless something new has been started
    if (GQ.id === id && !GQ.photo && !GQ.ref) Object.assign(GQ, was);
    gcFootDraw();
    gcDraw();
  }
};

/* ---------- press and hold, or right-click, a message ---------- */
function gcMenuClose() {
  const m = $('.rx-menu.gc-menu');
  if (m) m.remove();
  GQ.menu = '';
}
function gcFindMsg(id) {
  const g = GQ.id === 'sample' ? grSample() : null,
    d = g ? gcData(g) : gcD(GQ.id);
  return (d.msgs || []).find(m => String(m.id) === String(id));
}
function gcMenuOpen(el) {
  const id = el.dataset.id || '',
    m = gcFindMsg(id);
  if (!m || GQ.id === 'sample') return;
  gcMenuClose();
  GQ.menu = id;
  const coach = GQ.side === 'coach',
    cur = (gcD(GQ.id).mine || {})[m.id],
    box = document.createElement('div'),
    top = el.getBoundingClientRect().top - $('#gcBody').getBoundingClientRect().top;
  box.className = 'rx-menu gc-menu' + (top < 96 ? ' below' : '');
  const acts = [
    `<button data-act="gcReply" data-id="${id}">Reply</button>`,
    m.body ? `<button data-act="gcCopy" data-id="${id}">Copy</button>` : '',
    coach ? `<button data-act="gcPinMsg" data-id="${id}">${m.pinned ? 'Unpin' : 'Pin'}</button>` : '',
    !coach && !m.mine && !m.coach ? `<button data-act="gcReport" data-id="${id}">Report</button>` : '',
    m.mine || coach ? `<button data-act="gcDel" data-id="${id}">${m.mine ? 'Delete' : 'Remove'}</button>` : '',
  ];
  box.innerHTML =
    Object.keys(RX)
      .map(
        k =>
          `<button data-act="gcReact" data-id="${id}" data-k="${k}" aria-pressed="${cur === k}" aria-label="${RX_LABEL[k]}">${rxIcon(k)}</button>`,
      )
      .join('') + `<div class="rx-acts">${acts.join('')}</div>`;
  el.appendChild(box);
}
let gcHold = 0,
  gcAt = null;
document.addEventListener('pointerdown', e => {
  const t = /** @type {HTMLElement} */ (e.target);
  if (!t || !t.closest) return;
  if (GQ.menu && !t.closest('.gc-menu')) gcMenuClose();
  const b = /** @type {HTMLElement} */ (t.closest('#gcBody .bub'));
  if (!b || e.button || t.closest('.rx-menu, button, a')) return;
  gcAt = [e.clientX, e.clientY];
  clearTimeout(gcHold);
  // the chat may have been drawn again under the finger (a message sent or arriving): the one held is found again
  const id = b.dataset.id;
  gcHold = setTimeout(() => {
    const now = b.isConnected ? b : $('#gcBody .bub[data-id="' + id + '"]');
    if (now) gcMenuOpen(now);
  }, 450);
});
for (const ev of ['pointerup', 'pointercancel', 'pointermove'])
  document.addEventListener(ev, e => {
    if (ev !== 'pointermove' || !gcAt || Math.hypot(e.clientX - gcAt[0], e.clientY - gcAt[1]) > 8) clearTimeout(gcHold);
  });
for (const ev of ['contextmenu', 'dblclick'])
  document.addEventListener(ev, e => {
    const t = /** @type {HTMLElement} */ (e.target),
      b = t && t.closest && /** @type {HTMLElement} */ (t.closest('#gcBody .bub'));
    if (!b || t.closest('.rx-menu')) return;
    e.preventDefault();
    clearTimeout(gcHold);
    gcMenuOpen(b);
  });
A.gcReact = async ({ id, k }) => {
  const d = gcD(GQ.id),
    cur = (d.mine || {})[id],
    next = cur === k ? '' : k,
    rx = (d.rx[id] = { ...(d.rx[id] || {}) });
  // shown at once, then asked of the server
  if (cur) rx[cur] = Math.max(0, (rx[cur] || 1) - 1) || undefined;
  if (next) rx[next] = (rx[next] || 0) + 1;
  for (const x of Object.keys(rx)) if (!rx[x]) delete rx[x];
  d.mine = { ...(d.mine || {}), [id]: next || undefined };
  gcMenuClose();
  gcDraw();
  try {
    await (await grApi()).react(+id, next);
  } catch (e) {
    toast('That did not save. Check your connection and try again.');
  }
};
A.gcReply = ({ id }) => {
  const m = gcFindMsg(id);
  if (!m) return;
  GQ.reply = { id: m.id, n: (m.body || (m.photo ? 'A photo' : 'A link')).slice(0, 80) };
  gcMenuClose();
  gcFootDraw();
  const t = /** @type {HTMLElement} */ ($('#gcT'));
  if (t) t.focus();
};
A.gcReplyX = () => {
  GQ.reply = null;
  gcFootDraw();
};
A.gcCopy = ({ id }) => {
  const m = gcFindMsg(id);
  gcMenuClose();
  if (m && navigator.clipboard)
    navigator.clipboard.writeText(m.body).then(
      () => toast('Copied'),
      () => {},
    );
};
A.gcPinMsg = async ({ id }) => {
  const m = gcFindMsg(id);
  gcMenuClose();
  if (!m) return;
  await (
    await grApi()
  )
    .pin(+id, !m.pinned)
    .catch(() => toast('That did not save. Check your connection and try again.'));
  await gcFetch(true);
};
A.gcDel = ({ id }) => {
  const m = gcFindMsg(id);
  gcMenuClose();
  if (!m) return;
  openSheet(
    `${sh(m.mine ? 'Delete your message?' : 'Remove this message?')}<div class="sheet-b"><p class="small">${m.mine ? 'It goes for everyone in the group.' : 'It goes for everyone in the group, with any photo in it. The member is not told.'}</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Keep it</button><button class="btn bad" data-act="gcDelGo" data-id="${id}">${m.mine ? 'Delete' : 'Remove'}</button></div>`,
  );
};
A.gcDelGo = async ({ id }) => {
  closeSheet();
  try {
    const api = await grApi(),
      photo = await api.unsay(+id);
    if (photo) await api.photosDel([photo]).catch(() => {});
    const d = gcD(GQ.id);
    d.msgs = d.msgs.filter(m => String(m.id) !== String(id));
    gcDraw();
    toast('Removed');
  } catch (e) {
    toast('That did not send. Try again.');
  }
};
A.gcReport = ({ id }) => {
  gcMenuClose();
  openSheet(
    `${sh('Report this message?')}<div class="sheet-b stack"><p class="small">It is hidden from you straight away, and ${esc(hasCoach() ? CG.coach.coach_name : 'your coach')} is told so they can decide what to do. The person who wrote it is not told who reported it.</p><label class="f">What is wrong, optional<input class="inp" id="gqWhy" maxlength="200" placeholder="Unkind, off topic, spam"></label><p class="tiny muted">If you or anyone is in danger, contact the emergency services on 112 or 999.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn bad" data-act="gcReportGo" data-id="${id}">Report</button></div>`,
  );
};
A.gcReportGo = async ({ id }) => {
  const why = (($('#gqWhy') || {}).value || '').trim();
  closeSheet();
  try {
    await (await grApi()).report(+id, why);
    const d = gcD(GQ.id);
    d.msgs = d.msgs.filter(m => String(m.id) !== String(id));
    gcDraw();
    toast('Reported. It is hidden from you.');
  } catch (e) {
    toast('That did not send. Try again.');
  }
};

/* ---------- the coach: what was reported ---------- */
function gcReportsBanner(g) {
  const n = (gcD(g.id).msgs || []).filter(m => m.reports).length;
  return n
    ? `<button class="banner gc-reps" data-act="gcReports" data-id="${g.id}">${ic('flag')}<span class="grow">${n === 1 ? 'A message was' : n + ' messages were'} reported. Look at ${n === 1 ? 'it' : 'them'}</span>${ic('chev-r')}</button>`
    : '';
}
A.gcReports = async ({ id }) => {
  const ms = (gcD(id).msgs || []).filter(m => m.reports);
  let reasons = [];
  try {
    reasons = await (await grApi()).reports(ms.map(m => m.id));
  } catch (e) {}
  openSheet(
    `${sh('Reported messages')}<div class="sheet-b stack">${
      ms.length
        ? ms
            .map(m => {
              const why = reasons
                .filter(r => r.post_id === m.id && r.reason)
                .map(r => esc(r.reason))
                .join('; ');
              return `<section class="card stack" style="margin:0"><small class="muted">${gcWho(m)} · ${niceDate(dkey(new Date(m.at)))} ${hm(new Date(m.at).getTime())}</small><p>${esc(m.body || (m.photo ? 'A photo' : 'A link'))}</p>${why ? `<p class="small">Said: ${why}</p>` : ''}<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm bad" data-act="gcRepRemove" data-id="${m.id}">Remove it</button><button class="btn sm ghost" data-act="gcRepKeep" data-id="${m.id}">Keep it</button>${m.l ? `<button class="btn sm ghost" data-act="grSilence" data-g="${id}" data-l="${m.l}">Pause their messages</button>` : ''}</div></section>`;
            })
            .join('')
        : '<p class="empty">Nothing reported.</p>'
    }<p class="tiny muted">The person who reported it does not see it again either way. Whoever wrote it is not told it was reported.</p></div>`,
    true,
  );
};
A.gcRepRemove = async ({ id }) => {
  closeSheet();
  await A.gcDelGo({ id });
};
A.gcRepKeep = async ({ id }) => {
  closeSheet();
  await (await grApi()).reportsClear(+id).catch(() => toast('That did not save. Check your connection and try again.'));
  await gcFetch(true);
  if (S.tab === 'groups') render();
};
/* pause a member's messages: a day, a week, or until the coach lets them write again */
A.grSilence = ({ g, l }) => {
  const m = GR.mem.find(x => x.group_id === g && x.link_id === l) || {},
    on = m.silenced_until && new Date(m.silenced_until).getTime() > Date.now();
  openSheet(
    `${sh('Pause their messages?')}<div class="sheet-b stack"><p class="small">${esc(m.name || 'They')} can still read the group and react, but cannot write in it. The group is not told.</p></div><div class="sheet-f" style="flex-wrap:wrap">${on ? `<button class="btn ghost" data-act="grSilenceGo" data-g="${g}" data-l="${l}" data-h="0">Let them write again</button>` : ''}<button class="btn ghost" data-act="grSilenceGo" data-g="${g}" data-l="${l}" data-h="24">For a day</button><button class="btn ghost" data-act="grSilenceGo" data-g="${g}" data-l="${l}" data-h="168">For a week</button><button class="btn bad" data-act="grSilenceGo" data-g="${g}" data-l="${l}" data-h="-1">Until I say</button></div>`,
  );
};
A.grSilenceGo = async ({ g, l, h }) => {
  const hours = +h,
    until = hours === 0 ? null : hours < 0 ? 'infinity' : new Date(Date.now() + hours * 3600e3).toISOString();
  closeAll();
  try {
    await (await grApi()).silence(g, l, until);
    await grLoad(true);
    toast(hours === 0 ? 'They can write again' : 'Their messages are paused', 'good');
  } catch (e) {
    toast('That did not save. Check your connection and try again.');
  }
};

/* ---------- the group's files ---------- */
async function gcFilesLoad(id, force) {
  const d = gcD(id);
  if (d.files && !force) return;
  try {
    d.files = (await (await grApi()).files(id)) || [];
  } catch (e) {
    d.files = d.files || [];
  }
  const el = $('#gcFiles');
  if (el && GQ.id === id) {
    const g = GQ.side === 'coach' ? grFind(id) : grcFind(id);
    if (g) el.outerHTML = gcFilesHtml(g);
    gcPhotos();
  }
}
const gcSize = n => (n >= 1048576 ? r1(n / 1048576) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const GC_KIND = {
  link: ['link', 'A link'],
  guide: ['book', 'A guide'],
  list: ['check', 'A checklist'],
  recipe: ['book', 'A recipe'],
  book: ['book', 'A recipe book'],
  menu: ['book', 'A menu'],
  file: ['label', 'A file'],
  video: ['play', 'A video'],
  package: ['flag', 'A phase'],
};
function gcFilesHtml(g) {
  const coach = GQ.side === 'coach';
  if (g.sample)
    return `<section class="card stack" id="gcFiles"><h2>Files</h2><p class="small muted">A real group keeps its files here: PDFs and pictures you upload, and anything from your Library. Members open them in their app.</p></section>`;
  const d = gcD(g.id);
  if (!d.files) gcFilesLoad(g.id);
  const fs = d.files || [],
    photos = (d.msgs || [])
      .filter(m => m.photo)
      .slice(-12)
      .reverse(),
    row = f => {
      const it = f.item,
        k = it
          ? GC_KIND[it.kind] || GC_KIND.link
          : f.mime === 'application/pdf'
            ? ['label', 'PDF']
            : ['camera', 'A picture'];
      return `<div class="crow gc-file"><span class="av">${ic(k[0])}</span><button class="grow link-row" data-act="gcFileOpen" data-id="${f.id}"><b class="ell" style="display:block">${esc(f.name)}</b><span class="small muted">${esc(k[1])}${f.size ? ' · ' + gcSize(f.size) : ''} · ${niceDate(dkey(new Date(f.at)))}</span></button>${coach ? `<button class="icon-btn" data-act="gcFileDel" data-id="${f.id}" aria-label="Take ${esc(f.name)} out of the group">${ic('x')}</button>` : ''}</div>`;
    };
  return `<section class="card stack" id="gcFiles"><div class="between" style="flex-wrap:wrap;gap:8px"><h2>Files</h2>${coach && !g.closed ? `<span class="row" style="gap:6px;flex-wrap:wrap"><label class="btn sm ghost">${ic('upload')} Upload<input type="file" id="gqUp" accept="application/pdf,image/jpeg,image/png,image/webp" data-on="gcUp" hidden></label><button class="btn sm ghost" data-act="gcFromLib" data-id="${g.id}">${ic('book')} From your Library</button></span>` : ''}</div>
    ${d.files === null ? '<p class="empty">Loading the files</p>' : fs.length ? fs.map(row).join('') : `<p class="empty">${coach ? 'Nothing here yet. Upload a PDF or a picture, or add a guide, a checklist or a recipe from your Library.' : 'Nothing here yet.'}</p>`}
    ${photos.length ? `<div class="grp">Photos from the chat</div><div class="gc-grid">${photos.map(m => `<button class="gc-ph" data-act="gcPhoto" data-p="${esc(m.photo)}" aria-label="Open the photo"><img alt="A photo from the chat" data-ph="${esc(m.photo)}" ${GQ.urls[m.photo] ? `src="${GQ.urls[m.photo]}"` : ''}></button>`).join('')}</div>` : ''}
    ${coach ? '<p class="tiny muted">Everyone in the group can open these while they are in it, through links that last six hours. Uploads count towards your 300 files.</p>' : ''}</section>`;
}
I.gcUp = async el => {
  const f = el.files && el.files[0];
  el.value = '';
  if (!f || !GQ.id) return;
  const ext = GC_FILE_TYPES[f.type];
  if (!ext) return toast('Upload a PDF, or a JPEG, PNG or WebP picture');
  if (f.size > GC_FILE_MAX) return toast('That file is over 25 MB');
  toast('Uploading ' + f.name);
  let path = '';
  try {
    path = await (await cgApi()).fileUp(f, ext, f.type);
    await (await grApi()).fileAdd({ group_id: GQ.id, path, name: f.name.slice(0, 120), mime: f.type, size: f.size });
    await gcFilesLoad(GQ.id, true);
    toast('Added to the group', 'good');
  } catch (e) {
    if (path) (await cgApi()).filesDel([path]).catch(() => {});
    toast('That did not upload. Check your connection and try again.');
  }
};
A.gcFromLib = async ({ id }) => {
  if (!LIB.items) await libLoad();
  const have = new Set((gcD(id).files || []).filter(f => f.item).map(f => f.item.id)),
    its = (LIB.items || []).filter(i => !have.has(i.id) && i.kind !== 'package');
  GR.libPick = new Set();
  openSheet(
    `${sh('Add from your Library')}<div class="sheet-b stack">${
      its.length
        ? `<div class="list">${its
            .map(
              i =>
                `<button class="chk" data-act="gcLibTog" data-id="${i.id}" aria-pressed="false"><span class="tb"></span><span class="grow"><b>${esc(i.title)}</b><small class="muted" style="display:block">${esc((GC_KIND[i.kind] || GC_KIND.link)[1])}</small></span></button>`,
            )
            .join('')}</div>`
        : '<p class="empty">Everything in your Library is in this group already, or there is nothing in it yet.</p>'
    }<p class="tiny muted">Members open it from the group's files. It is not sent to them one by one, and you see who opened it only where it was sent.</p></div><div class="sheet-f"><button class="btn ember" data-act="gcLibGo" data-id="${id}" ${its.length ? '' : 'disabled'}>Add them</button></div>`,
    true,
  );
};
A.gcLibTog = ({ id }, el) => {
  const on = el.getAttribute('aria-pressed') !== 'true';
  el.setAttribute('aria-pressed', String(on));
  if (on) GR.libPick.add(id);
  else GR.libPick.delete(id);
};
A.gcLibGo = async ({ id }, el) => {
  if (!GR.libPick.size) return toast('Pick something first');
  el.disabled = true;
  try {
    const api = await grApi();
    for (const iid of GR.libPick) {
      const it = (LIB.items || []).find(i => i.id === iid);
      if (it) await api.fileAdd({ group_id: id, item_id: iid, name: (it.title || 'From your Library').slice(0, 120) });
    }
    closeSheet();
    await gcFilesLoad(id, true);
    toast('Added to the group', 'good');
  } catch (e) {
    el.disabled = false;
    toast('That did not save. Check your connection and try again.');
  }
};
A.gcFileDel = async ({ id }) => {
  const d = gcD(GQ.id),
    f = (d.files || []).find(x => x.id === id);
  if (!f) return;
  try {
    await (await grApi()).fileDel(id);
    if (f.path) await (await cgApi()).filesDel([f.path]).catch(() => {});
    await gcFilesLoad(GQ.id, true);
    toast('Taken out of the group');
  } catch (e) {
    toast('That did not save. Check your connection and try again.');
  }
};
A.gcFileOpen = async ({ id }) => {
  const f = (gcD(GQ.id).files || []).find(x => x.id === id);
  if (!f) return;
  const it = f.item,
    b = (it && it.body) || {},
    path = f.path || b.path || '';
  if (path) {
    const w = window.open('', '_blank');
    try {
      const url = (await (await cgApi()).fileUrls([path], it && it.kind === 'video' ? 'coach-videos' : 'coach-files'))[
        path
      ];
      if (!url) throw new Error('no link');
      if (w) w.location.href = url;
      else window.open(url, '_blank', 'noopener');
    } catch (e) {
      if (w) w.close();
      toast('That file could not be opened. Try again.');
    }
    return;
  }
  if (!it) return;
  const url = safeUrl(b.url || '');
  if (it.kind === 'link' && url) return void window.open(url, '_blank', 'noopener');
  openSheet(
    `${sh(it.title)}<div class="sheet-b">${libItemBody(it, {}, false)}<p class="tiny muted">${GQ.side === 'coach' ? 'As members see it.' : 'From ' + esc(hasCoach() ? CG.coach.coach_name : 'your coach') + '. General guidance, not medical advice.'}</p></div>`,
    true,
  );
};

/* ---------- the parts, put together ---------- */
/* the chat, with its pinned message and the box to write in; drawn now, filled once it is on the screen */
function gcChatHtml(g, side) {
  setTimeout(() => {
    gcStart(g.id, side);
    gcDraw();
    gcFootDraw();
    gcPhotos();
  }, 0);
  const d = gcData(g);
  return `<section class="card gc ${side === 'coach' ? 'gc-coach' : ''}" id="gc">${side === 'coach' ? `<div id="gcReps">${gcReportsBanner(g)}</div>` : ''}<div id="gcPins">${gcPinsHtml(d.msgs || [])}</div><div class="gc-b chat" id="gcBody" role="log" aria-label="Messages in ${esc(g.name)}"></div><div id="gcFoot"></div></section>`;
}
/* the tabs on a phone, and the client's sheet */
function gcTabs(tabs, cur) {
  return `<div class="seg gc-tabs" role="tablist">${tabs.map(([k, l, n]) => `<button role="tab" data-act="gcTab" data-t="${k}" aria-selected="${cur === k}" aria-pressed="${cur === k}">${esc(l)}${n ? ` <b class="gc-n">${n}</b>` : ''}</button>`).join('')}</div>`;
}
A.gcTab = ({ t }) => {
  GQ.tab = t;
  gcMenuClose();
  if (GQ.side === 'me') {
    grcRedraw(GQ.id);
    if (t === 'journey') grcView(GQ.id); // the map as it is now, with anyone who joined since
    return;
  }
  render();
};

/* ---------- the client's messages: their coach, then each group they joined ---------- */
const grcJoined = () => (grcOn() ? grcList().filter(g => g.state === 'joined' && !grcIsJ(g)) : []);
/* group chats a person is asked to and has not answered: they wait in Messages, not the Coach space */
const grcAsked = () => (grcOn() ? grcList().filter(g => g.state === 'asked' && !grcIsJ(g)) : []);
const grcUnread = () => grcJoined().reduce((n, g) => n + (g.muted ? 0 : +g.new || 0), 0);
A.msgHub = () => {
  const gs = grcJoined(),
    asked = grcAsked(),
    n = myUnread(),
    who = hasCoach() ? CG.coach.coach_name : 'Your coach';
  openSheet(
    `${sh('Messages')}<div class="sheet-b stack"><button class="pstrip ${n ? 'hot' : ''}" data-act="msgHubGo" data-id="">${ic('chat')}<span class="grow"><b>${esc(who)}${n ? ' · ' + n + ' new' : ''}</b><small style="display:block">Just the two of you</small></span>${ic('chev-r')}</button>${asked.map(g => `<button class="pstrip hot" data-act="grInvite" data-id="${g.id}">${ic('users')}<span class="grow"><b>You are invited: ${esc(g.name)}</b><small style="display:block">A group chat. Join under a name you choose</small></span>${ic('chev-r')}</button>`).join('')}${gs.length ? '<div class="grp">Group chats</div>' : ''}${gs
      .map(
        g =>
          `<button class="pstrip ${g.new && !g.muted ? 'hot' : ''}" data-act="msgHubGo" data-id="${g.id}">${ic('users')}<span class="grow"><b>${esc(g.name)}${g.new && !g.muted ? ' · ' + g.new + ' new' : ''}</b><small style="display:block">${g.members} ${g.members === 1 ? 'member' : 'members'}${g.muted ? ' · muted' : ''}${g.closed ? ' · closed' : ''}</small></span>${ic('chev-r')}</button>`,
      )
      .join('')}</div>`,
  );
};
A.msgHubGo = ({ id }) => {
  closeSheet();
  if (id) A.grClient({ id });
  else A.chat();
};
