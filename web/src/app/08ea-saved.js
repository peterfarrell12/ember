/* ===================== WHAT IS SAVED, AND WHAT IS STILL WAITING TO SEND =====================
   Everything a person enters is written down on their device first and sent after. Documents (food, sessions,
   programmes, a coach's notes) are docsync.js's to send; messages and files are outgoing.js's. This file joins the
   second to Ember's screens and says, in plain words, what is still on the device: a line at the top of the page
   while something waits or was refused, and a sheet with each thing in it. With an account only. */

/* ---------- typed and not sent: kept until it is sent ---------- */
/* a set of drafts that reads and writes like a plain object and is still there after a reload. They are the
   person's own words on their own device: never sent, and dropped at sign-out */
const DRAFTS = 'ember:draft:';
function draftBox(space) {
  const mem = {},
    key = () => (Store.durable && Store.uid ? DRAFTS + Store.uid + ':' + space : ''),
    all = () => (key() && LS.get(key())) || {};
  const put = (id, text) => {
    if (text) mem[id] = text;
    else delete mem[id];
    if (!key() || id === 'sample') return;
    const m = all();
    delete m[id];
    if (text) m[id] = text; // the newest last: only the last forty conversations' drafts are kept
    const ids = Object.keys(m);
    for (const old of ids.slice(0, Math.max(0, ids.length - 40))) delete m[old];
    if (Object.keys(m).length) LS.set(key(), m);
    else LS.del(key());
    return true;
  };
  return new Proxy(mem, {
    get: (_, id) => (typeof id !== 'string' ? undefined : (mem[id] ?? (id === 'sample' ? '' : all()[id]) ?? '')),
    set: (_, id, v) => (put(String(id), String(v || '')), true),
    deleteProperty: (_, id) => (put(String(id), ''), true),
  });
}

/* ---------- messages and files on their way ---------- */
let OUTQ = null;
const SENDING_FILES = fileKeep(); // photos, voice notes and videos on their way
const OUT_SEEN = new Map(); // gone, and not yet read back from the server: shown until it is
const UNSENT_WHY = {
  closed_link: 'That could not be sent. The coaching may have been paused or ended.',
  large: 'That file is too large to send.',
  full: 'Ember cannot take more files just now. Try again later.',
  lost: 'The file is no longer on this device, so it could not be sent. Add it again.',
};
const unsentSay = (x, why) =>
  (x.k === 'g' && GC_WHY[why]) || UNSENT_WHY[why] || 'That could not be sent. Try again, or copy it and send it later.';
/** the queue, once someone is signed in; null in the modes that keep everything on the device */
function outQ() {
  if (OUTQ || !Store.durable || !Store.uid || DEMO) return OUTQ;
  OUTQ = sendQueue({
    disk: LS,
    uid: Store.uid,
    files: SENDING_FILES,
    online: () => navigator.onLine !== false,
    async upload(x, blob) {
      if (x.k === 'g') await (await grApi()).photoUp(Store.uid, x.to, blob, x.path);
      else await (await cgApi()).mediaUp(x.to, blob, '', x.md.mime, x.bk, x.path);
    },
    async send(x) {
      if (x.k === 'g')
        await (await grApi()).say(x.to, { body: x.t, ref: x.ref || null, photo: x.path || null, ...x.opt, cid: x.cid });
      else await (await cgApi()).send(x.to, x.t, x.ref || null, x.md || null, x.side || '', x.cid);
    },
    drop(x) {
      const del =
        x.k === 'g' ? grApi().then(a => a.photosDel([x.path])) : cgApi().then(a => a.mediaDel([x.path], x.bk));
      del.catch(() => 0);
    },
    changed(x, how) {
      if (how === 'sent') {
        OUT_SEEN.set(x.cid, x);
        if (Store.offline) Store.wake(); // there is signal after all: the rest need not wait for its next try
        if (P && S.ready) x.k === 'g' ? outGroup(x.to) : cgMsgs();
      } else outDraw(x);
      savedDraw();
    },
  });
  window.addEventListener('online', () => OUTQ.flush());
  document.addEventListener('visibilitychange', () => document.hidden || OUTQ.flush());
  OUTQ.flush();
  return OUTQ;
}
const outGroup = id => GQ.id === id && gcFetch(false);
function outDraw(x) {
  if (x.k === 'g') {
    if (GQ.id === x.to) gcDraw();
  } else if ($('#chBody')) renderChat();
}
/** what this device has sent on a link or in a group and has not yet seen there, oldest first. A group's messages do
   not say what id they were sent under, so `there` is looked through for one whose answer was lost: the same words
   (or file) from this person, no older than when Send was pressed (two minutes are left for a clock that is wrong) */
function outFor(to, there = []) {
  const q = outQ();
  if (!q) return [];
  const arrived = x =>
    x.tried &&
    !x.bad &&
    there.some(m =>
      x.path ? m.photo === x.path : m.mine && (m.body || '') === x.t && new Date(m.at).getTime() > x.at - 120000,
    );
  return [...OUT_SEEN.values()].filter(x => x.to === to).concat(q.list(to).filter(x => !arrived(x)));
}
/** call before asking for messages, and what it gives once they are here: whatever had gone by then is among them */
function outSent(to = '') {
  const gone = [...OUT_SEEN.values()].filter(x => (to ? x.to === to : x.k === 'm')).map(x => x.cid);
  return () => gone.filter(cid => OUT_SEEN.delete(cid)).length > 0;
}
/** these came back from the server: a message by the id it was sent under, or by its words where it has none */
function outArrived(rows) {
  const q = outQ();
  if (!q) return;
  q.arrived(rows.map(m => m.cid));
  for (const m of rows)
    for (const [cid, x] of OUT_SEEN)
      if (m.cid ? m.cid === cid : m.mine && x.t === (m.body || '')) {
        OUT_SEEN.delete(cid);
        break;
      }
}
/** the line under a message that has not arrived yet */
const outSt = x =>
  x.bad
    ? `<small class="bub-w bad">Not sent. <button data-act="outAgain" data-id="${esc(x.cid)}">Try again</button> <button data-act="outDrop" data-id="${esc(x.cid)}">Remove</button></small>`
    : OUT_SEEN.has(x.cid)
      ? ''
      : `<small class="bub-w">${navigator.onLine === false ? 'Waiting for signal' : Date.now() - x.at > 9000 ? 'Waiting to send' : 'Sending'}</small>`;
A.outAgain = ({ id }) => outQ() && outQ().again(id);
A.outDrop = ({ id }) => {
  const q = outQ(),
    x = q && q.list().find(y => y.cid === id);
  if (!x) return;
  q.drop(id);
  outDraw(x);
  savedDraw();
  if ($('#svdList')) A.savedOpen();
  // the words are not lost with it: they go back where they were written, if nothing else is there now
  if (x.t && !x.md) {
    if (x.k === 'g') GQ.draft[x.to] = GQ.draft[x.to] || x.t;
    else {
      const k = outWho(x).key;
      if (k) MX.draft[k] = MX.draft[k] || x.t;
      const t = /** @type {HTMLTextAreaElement} */ ($('#chT'));
      if (t && !t.value && CH && (CH.side === 'coach' ? CH.cid : 'me') === k) t.value = x.t;
    }
  }
};
/* whose conversation it is in: a name for the sheet, and the key its draft is kept under */
function outWho(x) {
  if (x.k === 'g') return { name: 'a group chat', key: x.to };
  const l = (CG.clients || []).find(c => c.id === x.to);
  if (x.side !== 'client' && l) return { name: l.client_name || 'a client', key: 'u:' + l.client_id };
  return { name: CG.coach ? CG.coach.coach_name || 'your coach' : 'your coach', key: 'me' };
}
/** what to say once something has been handed over: the usual words when it went, the truth when it waits */
const sentSay = (how, said) =>
  how === 'wait' ? 'Kept on this device. It sends by itself once there is signal.' : said;

/* ---------- the line at the top, and the sheet behind it ---------- */
const DOC_WORDS = {
  profile: 'Your profile and targets',
  days: 'Your diary',
  sessions: 'A training session',
  programs: 'A programme',
  recipes: 'A recipe',
  foods: 'One of your foods',
  photos: 'A photo',
  clphotos: 'A photo',
  cl: 'What you keep about a client',
  forms: 'A form',
  drafts: 'A draft',
};
const META_WORDS = {
  train: 'Your training record',
  coach: 'Your coaching set-up and Library',
  shop: 'Your shopping list',
  cycle: 'Your cycle record',
  myck: 'Your own check-ins',
};
function docWords({ kind, id }) {
  if (kind === 'days' && /^\d{4}-\d\d-\d\d$/.test(id)) return 'Your diary, ' + inDate(id);
  if (kind === 'cl') {
    const c = clientList().find(x => x.id === id);
    if (c) return 'Your notes on ' + c.name;
  }
  return (kind === 'meta' ? META_WORDS[id] : DOC_WORDS[kind]) || 'A change you made';
}
/** everything that is on this device and not yet in the account: { bad, w, x? } */
function savedList() {
  const q = outQ();
  return (Store.docs ? Store.docs.notes() : [])
    .map(n => ({ bad: n.bad, w: docWords(n) }))
    .concat((q ? q.list() : []).map(x => ({ bad: !!x.bad, w: outWords(x), x })));
}
function outWords(x) {
  const what = x.md ? mdWord(x.md) : x.path ? 'A photo' : 'A message';
  return `${what} to ${outWho(x).name}`;
}
const SVD = { since: 0, shown: '', timer: 0, html: '' };
/* called whenever anything about saving changes. A save on a good connection takes a moment and says nothing: the
   line is for what has waited more than a few seconds, or was refused */
function savedDraw() {
  const bar = $('#saveBar');
  if (!bar || !Store.durable) return;
  const n = Store.unsent + (OUTQ ? OUTQ.waiting() : 0),
    bad = Store.failed || (OUTQ ? OUTQ.list().some(x => x.bad) : false),
    off = navigator.onLine === false,
    show = t => {
      bar.classList.toggle('hide', !t);
      if (bar.dataset.k !== t) bar.dataset.k = t;
    };
  clearTimeout(SVD.timer);
  if (!n && !off) {
    SVD.since = 0;
    if (SVD.shown) {
      // said once that it has all gone, since the person was told it had not
      SVD.shown = SVD.html = '';
      bar.innerHTML = `${ic('check')}<span class="grow">Everything is saved to your account.</span>`;
      show('ok');
      SVD.timer = setTimeout(() => show(''), 3500);
    } else if (bar.dataset.k !== 'ok') show('');
    else SVD.timer = setTimeout(() => show(''), 3500);
    if ($('#svdList')) A.savedOpen();
    return;
  }
  SVD.since ||= Date.now();
  const left = 5000 - (Date.now() - SVD.since);
  if (!bad && !off && left > 0) return void (SVD.timer = setTimeout(savedDraw, left + 50));
  const k = bad ? 'bad' : 'wait',
    words = bad
      ? 'Some of this has not saved to your account yet. It is kept on this device.'
      : off
        ? n
          ? 'No signal. What you add is kept on this device and sends by itself.'
          : 'No signal. You can carry on: what you add is kept on this device.'
        : 'Still saving. It is kept on this device until it has gone.',
    html = `${ic(bad ? 'alert' : 'clock')}<span class="grow">${words}</span>${n ? `<b>See what</b>` : ''}`;
  SVD.shown = k;
  if (SVD.html !== html) bar.innerHTML = SVD.html = html;
  show(k);
  if ($('#svdList')) A.savedOpen();
}
/* what is waiting, by name. It redraws itself in place while it is open */
A.savedOpen = () => {
  if (!Store.durable) return;
  const all = savedList(),
    rows = all.length
      ? all
          .map(
            r =>
              `<div class="svd-r"><span class="grow"><b>${esc(r.w)}</b>${r.x && r.x.t && !r.x.md ? `<small class="ell">${esc(r.x.t)}</small>` : ''}<small class="${r.bad ? 'bad' : 'muted'}">${r.bad ? (r.x ? esc(unsentSay(r.x, r.x.bad)) : 'Your account did not take it. It is tried again with your next change.') : 'Waiting to send'}</small></span>${r.x && r.x.bad ? `<button class="btn sm ghost" data-act="outAgain" data-id="${esc(r.x.cid)}">Try again</button><button class="btn sm ghost" data-act="outDrop" data-id="${esc(r.x.cid)}">Remove</button>` : ''}</div>`,
          )
          .join('')
      : `<p class="empty">Nothing is waiting. Everything you have entered here is in your account.</p>`,
    body = `<p class="small muted">${
      all.length
        ? 'These are safe on this device and have not reached your account yet. They go by themselves once there is signal, even if you close Ember and open it later. Until then your other devices do not have them.'
        : 'When there is no signal, what you add is kept on this device and sent by itself later.'
    }</p>${rows}`,
    foot = `<button class="btn ${all.length ? '' : 'ghost'}" data-act="${all.length ? 'savedTry' : 'close'}">${all.length ? 'Try now' : 'Close'}</button>`,
    el = $('#svdList');
  if (el) {
    if (el.innerHTML !== body) el.innerHTML = body;
    const f = $('#svdFoot');
    if (f && f.innerHTML !== foot) f.innerHTML = foot;
    return;
  }
  openSheet(
    `${sh('Saved and waiting')}<div class="sheet-b stack" id="svdList">${body}</div><div class="sheet-f" id="svdFoot">${foot}</div>`,
  );
};
A.savedTry = () => {
  if (navigator.onLine === false) return toast('There is no signal just now. It is all kept, and goes once there is.');
  Store.wake();
  if (OUTQ) OUTQ.flush();
};
