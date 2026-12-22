/* ---------- videos, voice notes and photos in a conversation (Cillian's feedback, piece C7, Peter's approval of
   8 December 2026; the plan: https://claude.ai/artifact/YUuyF6uzPg2SsBZ8ZXwDSf) ----------
   A file is a message like any other, with `md` on it: { k: 'video' | 'voice' | 'photo', path, mime, s, w, h, b }.
   - Both sides send voice notes (up to 2 minutes) and photos; only the coach sends a video (up to 3 minutes),
     recorded with the camera or, on a computer, the screen with a camera bubble, or chosen as a file.
   - A video with a check-in reply is a message about that check-in ({ k: 'ck', id }), so it plays at the top of the
     client's reply (vfFor) and sits in the conversation too. The written reply and its "Recording:" link for a
     video made elsewhere are unchanged.
   - Files go only between two accounts, into private buckets (chat-media, chat-video) in the sender's own folder
     for the link; the other person opens one only while a message names it (the database's chat_media_ok).
     Links last six hours. A photo is drawn again on the device (gcShrink), which drops where it was taken.
   - A sample client can be recorded for, to see how it works; nothing is kept or sent.
   - Nothing here goes to Ember AI. */
const VF_MAX = 180, // seconds of video
  VN_MAX = 120, // seconds of a voice note
  VF_BYTES = 50 * 1024 * 1024, // the chat-video bucket's ceiling (the free plan's largest upload)
  MD_BYTES = 10 * 1024 * 1024; // chat-media's
const MD_WORD = { video: 'Video', voice: 'Voice note', photo: 'Photo' };
/* what a file is, in a word: what a list shows for a message that has no words of its own */
const mdWord = md => (md && MD_WORD[md.k]) || '';
const mdBucket = k => (k === 'video' ? 'chat-video' : 'chat-media');
const MD_EXT = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'audio/mp4': 'm4a',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/aac': 'aac',
  'image/jpeg': 'jpg',
};
/* MP4 first where the browser can record it, so an iPhone plays what a computer running Chrome recorded */
const MD_VTYPES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];
const MD_ATYPES = [
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
];
const mdType = list =>
  (typeof MediaRecorder !== 'undefined' &&
    list.find(t => {
      try {
        return MediaRecorder.isTypeSupported(t);
      } catch (e) {
        return false;
      }
    })) ||
  '';
const mdDur = s => {
  const n = Math.max(0, Math.round(+s || 0));
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
};
/* can this device record at all */
const mdRecOk = () =>
  !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof MediaRecorder !== 'undefined');
/* the screen as well as the camera: a computer's browser only */
const mdScreenOk = () =>
  !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) &&
  !isNative() &&
  matchMedia('(pointer: fine)').matches;

/* the link a file would go on: a coach's live client, or the person's own coach; '' where files cannot go */
function mdLink(coach, c) {
  if (!coachingOn() || DEMO) return '';
  if (coach) return (c && c.kind === 'live' && c.link) || '';
  return hasCoach() ? CG.coach.id : '';
}

/* ---------- in the conversation ---------- */
/* the button beside the box, which opens a short row above it: a photo and a voice note for both, a video for the
   coach. One button, so the box keeps its room on a narrow phone and in the panel beside a client's page */
function mdTools(coach, c) {
  if (!mdLink(coach, c)) return '';
  return `<button class="icon-btn md-add" data-act="mdTray" aria-label="Send a photo${mdRecOk() ? ', a voice note' + (coach ? ' or a video' : '') : ''}" aria-expanded="false" aria-controls="mdTray">${ic('plus')}</button>`;
}
function mdTrayHtml(coach) {
  const rec = mdRecOk();
  return `<label class="btn sm ghost">${ic('image')} Photo<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" data-on="mdPhoto" hidden></label>${rec ? `<button class="btn sm ghost" data-act="mdRec" data-k="voice">${ic('mic')} Voice note</button>` : ''}${coach && rec ? `<button class="btn sm ghost" data-act="mdRec" data-k="video">${ic('video')} Video</button>` : ''}`;
}
A.mdTray = (_, el) => {
  const foot = el.closest('.chat-f');
  if (!foot) return;
  let t = foot.querySelector('#mdTray');
  const open = !t;
  if (t) t.remove();
  else {
    const html = `<div class="md-tray" id="mdTray">${mdTrayHtml(!!CH && CH.side === 'coach')}</div>`,
      at = foot.querySelector('#chReply');
    if (at) at.insertAdjacentHTML('afterend', html);
    else foot.insertAdjacentHTML('afterbegin', html);
    t = foot.querySelector('#mdTray');
  }
  el.setAttribute('aria-expanded', String(open));
};
const mdTrayShut = () => {
  const t = $('#mdTray');
  if (t) t.remove();
  const b = $('.md-add');
  if (b) b.setAttribute('aria-expanded', 'false');
};
/* a file in a bubble. The address is filled in once a signed link is fetched (mdHydrate) */
function mdBubble(md) {
  const p = esc(md.path || ''),
    bk = mdBucket(md.k),
    ar = md.w && md.h ? `aspect-ratio:${md.w}/${md.h}` : '';
  if (md.k === 'photo')
    return `<button class="md-ph" data-act="mdOpen" data-p="${p}" aria-label="Open the photo"><img data-md="${p}" data-bk="${bk}" alt="Photo" style="${ar}"></button>`;
  if (md.k === 'video')
    return `<video class="md-v" data-md="${p}" data-mk="${p}" data-bk="${bk}" controls playsinline preload="metadata" style="${ar}"></video><small class="md-l">${ic('video')} Video${md.s ? ' · ' + mdDur(md.s) : ''}</small>`;
  return `<div class="md-a" data-mk="${p}"><button class="icon-btn" data-act="mdPlay" aria-label="Play the voice note">${ic('play')}</button><b class="md-bar"><i></i></b><small class="md-t">${mdDur(md.s)}</small><audio data-md="${p}" data-bk="${bk}" preload="none"></audio></div>`;
}
/* a redraw of the conversation keeps a video or voice note as it was, so one that is playing goes on playing */
function mdKeep(root) {
  const kept = {};
  if (root) for (const el of root.querySelectorAll('[data-mk]')) kept[el.getAttribute('data-mk')] = el;
  return kept;
}
function mdRestore(root, kept) {
  if (!root) return;
  for (const el of root.querySelectorAll('[data-mk]')) {
    const old = kept[el.getAttribute('data-mk')];
    if (old && old !== el) el.replaceWith(old);
  }
}
/* signed links, fetched for whatever file on the screen still needs one; kept for five hours */
const MDU = {};
let mdBusy = false,
  mdAgain = false;
async function mdHydrate() {
  if (mdBusy) return void (mdAgain = true);
  const els = [...document.querySelectorAll('[data-md]:not([data-ok])')];
  if (!els.length) return;
  mdBusy = true;
  try {
    const want = {};
    for (const el of els) {
      const p = el.getAttribute('data-md'),
        hit = MDU[p];
      if (hit && Date.now() - hit.at < 5 * 3600e3) continue;
      (want[el.getAttribute('data-bk') || 'chat-media'] ||= new Set()).add(p);
    }
    for (const [bk, set] of Object.entries(want)) {
      const paths = [...set];
      let got = {};
      for (const p of paths) {
        // one still waiting to go, after a reload: shown from the copy on this device
        const x = OUTQ && OUTQ.list().find(y => y.path === p),
          blob = x && (await SENDING_FILES.get(x.cid));
        if (blob) MDU[p] = { u: URL.createObjectURL(blob), at: Date.now() };
      }
      const ask = paths.filter(p => !MDU[p] || !MDU[p].u.startsWith('blob:'));
      if (!ask.length) continue;
      try {
        got = await (await cgApi()).mediaUrls(ask, bk);
      } catch (e) {
        continue; // offline: tried again on the next draw
      }
      for (const p of ask) MDU[p] = { u: got[p] || '', at: Date.now() };
    }
    for (const el of els) {
      const hit = MDU[el.getAttribute('data-md')];
      if (!hit || !el.isConnected) continue;
      el.setAttribute('data-ok', '1');
      if (hit.u) /** @type {HTMLImageElement} */ (el).src = hit.u;
      else {
        const box = el.closest('.md-a') || el;
        box.insertAdjacentHTML('afterend', `<small class="md-l">No longer available</small>`);
        box.remove();
      }
    }
  } finally {
    mdBusy = false;
    if (mdAgain) {
      mdAgain = false;
      setTimeout(mdHydrate, 0);
    }
  }
}
/* anything drawn anywhere (a conversation, a reply card, a page another file draws) gets its file */
new MutationObserver(() => {
  if (document.querySelector('[data-md]:not([data-ok])')) setTimeout(mdHydrate, 30);
  const slot = document.getElementById('ckrVideo');
  if (slot && !slot.dataset.vf && typeof CKO !== 'undefined' && CKO && CKO.id) vfSlotDraw();
  const hd = document.getElementById('chRecord');
  if (hd && !hd.dataset.vf && typeof CC !== 'undefined' && CC) {
    hd.dataset.vf = '1';
    hd.innerHTML = vfRecBtn(getClient(CC));
  }
}).observe(document.documentElement, { childList: true, subtree: true });

A.mdPlay = (_, el) => {
  const box = el.closest('.md-a'),
    au = /** @type {HTMLAudioElement} */ (box && box.querySelector('audio'));
  if (!au) return;
  if (!au.dataset.on) {
    au.dataset.on = '1';
    const bar = /** @type {HTMLElement} */ (box.querySelector('.md-bar i')),
      t = box.querySelector('.md-t'),
      len = t.textContent;
    au.addEventListener('timeupdate', () => {
      const d = isFinite(au.duration) && au.duration > 0 ? au.duration : 0;
      bar.style.width = d ? (au.currentTime / d) * 100 + '%' : '0';
      t.textContent = mdDur(au.currentTime);
    });
    const stop = () => {
      el.innerHTML = ic('play');
      el.setAttribute('aria-label', 'Play the voice note');
    };
    au.addEventListener('pause', stop);
    au.addEventListener('ended', () => {
      stop();
      bar.style.width = '0';
      t.textContent = len;
    });
    au.addEventListener('play', () => {
      el.innerHTML = ic('pause');
      el.setAttribute('aria-label', 'Pause the voice note');
    });
  }
  if (!au.src) return toast('Still fetching the voice note. Try again in a moment.');
  if (au.paused) {
    document.querySelectorAll('audio, video').forEach(x => x !== au && /** @type {HTMLMediaElement} */ (x).pause());
    au.play().catch(() => toast('That voice note could not be played here.'));
  } else au.pause();
};
A.mdOpen = ({ p }) => {
  const hit = MDU[p];
  if (!hit || !hit.u) return;
  openSheet(
    `${sh('Photo')}<div class="sheet-b md-full"><img src="${esc(hit.u)}" alt="Photo in the conversation"></div>`,
    true,
  );
};

/* a photo: made smaller on the device, looked at, then sent with a few words if wanted */
let MDP = null;
I.mdPhoto = async el => {
  const f = el.files && el.files[0];
  el.value = '';
  if (!f || !CH) return;
  mdTrayShut();
  if (!/^image\//.test(f.type)) return toast('Choose a photo');
  let blob = null,
    w = 0,
    h = 0;
  try {
    blob = await gcShrink(f);
    const bm = await createImageBitmap(blob);
    w = bm.width;
    h = bm.height;
    bm.close();
  } catch (e) {}
  if (!blob) return toast('That photo could not be read here. Try a JPEG or a PNG.');
  if (blob.size > MD_BYTES) return toast('That photo is too large, even made smaller.');
  MDP = {
    k: 'photo',
    blob,
    mime: 'image/jpeg',
    w,
    h,
    url: URL.createObjectURL(blob),
    cid: CH.side === 'coach' ? CH.cid : '',
  };
  openSheet(
    `${sh('Send a photo')}<div class="sheet-b stack"><img class="md-prev" src="${MDP.url}" alt="The photo to send"><label class="f">A few words, if you like<input class="inp" id="mdCap" maxlength="2000" autocapitalize="sentences"></label><p class="tiny muted">Only you and ${esc(mdOther())} can see it. It is made smaller first, which also takes out where it was taken.</p></div><div class="sheet-f"><button class="btn ember" data-act="mdPhotoGo" id="mdGo">${ic('send')} Send</button></div>`,
  );
  sheets[sheets.length - 1]._onClose = () => {
    if (MDP) URL.revokeObjectURL(MDP.url);
    MDP = null;
  };
};
A.mdPhotoGo = async () => {
  if (!MDP) return;
  const go = $('#mdGo');
  go.disabled = true;
  const ok = await mdDeliver(MDP.cid ? getClient(MDP.cid) : null, MDP, ($('#mdCap').value || '').trim(), chAbout());
  if (!ok) return void (go.disabled = false);
  closeSheet();
  renderChat(true);
};
/* who is at the other end, for a sentence */
function mdOther() {
  if (CH && CH.side === 'coach') {
    const c = getClient(CH.cid);
    return c ? c.name.split(' ')[0] : 'your client';
  }
  return hasCoach() ? CG.coach.coach_name || 'your coach' : 'your coach';
}
/* what the open conversation's next message is about, if anything */
const chAbout = () => (CH && CH.about) || null;

/* A file and the message naming it are kept on the device until both have gone (outgoing.js). True when they have,
   or are kept and will; mdDeliver.how says which. A file is taken back only when the server refused its message. */
async function mdDeliver(c, rec, words, about) {
  const link = c ? c.link : hasCoach() ? CG.coach.id : '';
  if (!link) return false;
  const mime = String(rec.mime || '').split(';')[0],
    bk = mdBucket(rec.k),
    path = (await cgApi()).mediaPath(link, MD_EXT[mime] || 'bin');
  MDU[path] = { u: URL.createObjectURL(rec.blob), at: Date.now() }; // it plays from here until it has gone
  const sent = await msgSend(
    c,
    words.slice(0, 4000),
    about,
    undefined,
    { k: rec.k, path, mime, s: rec.s, w: rec.w, h: rec.h, b: rec.blob.size },
    { blob: rec.blob, path, bk },
  );
  if (sent === false) return false;
  mdDeliver.how = msgSend.how;
  usageCount('message_sent'); // a file is a message: counted as one, never what it was
  return true;
}

/* ---------- the recorder: a video or a voice note ---------- */
let RC = null;
/* k: 'video' or 'voice'. ck: the check-in a video is for (kept until the reply goes). cid: the client, for a coach */
A.mdRec = ({ k, ck, cid }) => {
  if (!mdRecOk()) return toast('Recording is not available in this browser. Choose a file instead.');
  const to = cid || (CH && CH.side === 'coach' ? CH.cid : '');
  if (k === 'video' && !to) return;
  mdTrayShut();
  RC = {
    k: k === 'video' ? 'video' : 'voice',
    ck: ck || '',
    cid: to,
    mode: 'cam',
    st: 'ready',
    max: k === 'video' ? VF_MAX : VN_MAX,
    streams: [],
    chunks: [],
    sheet: true,
  };
  openSheet(rcHtml(), RC.k === 'video');
  sheets[sheets.length - 1]._onClose = rcClose;
  sheets[sheets.length - 1]._locked = true; // a tap beside the sheet does not throw a recording away
  if (RC.k === 'video') rcCamera();
};
function rcWho() {
  const c = RC && RC.cid ? getClient(RC.cid) : null;
  return c ? c.name.split(' ')[0] : hasCoach() ? CG.coach.coach_name || 'your coach' : 'your coach';
}
function rcHtml() {
  const vid = RC.k === 'video',
    title = vid ? 'Record a video' : 'Record a voice note';
  return `${sh(title)}<div class="sheet-b stack rc" id="rcBody">${rcBody()}</div><div class="sheet-f" id="rcFoot">${rcFoot()}</div>`;
}
function rcBody() {
  const vid = RC.k === 'video',
    sample = RC.cid && (getClient(RC.cid) || {}).kind === 'sample';
  const stage =
    RC.st === 'done'
      ? vid
        ? `<video class="rc-v" id="rcPlay" src="${RC.url}" controls playsinline></video>`
        : `<audio id="rcPlay" src="${RC.url}" controls></audio>`
      : vid
        ? `<div class="rc-stage${RC.mode === 'cam' ? ' mirror' : ''}" style="${RC.ar ? 'aspect-ratio:' + RC.ar : ''}"><video id="rcLive" autoplay muted playsinline></video>${RC.st === 'rec' ? '<span class="rc-dot" aria-hidden="true"></span>' : ''}</div>`
        : `<div class="rc-mic${RC.st === 'rec' ? ' on' : ''}">${ic('mic')}</div>`;
  return `${stage}
    <div class="rc-time" id="rcTime" role="timer">${mdDur(RC.s || 0)} / ${mdDur(RC.max)}</div>
    ${
      vid && RC.st === 'ready' && mdScreenOk()
        ? segHtml(
            'rcMode',
            [
              ['cam', 'Camera'],
              ['screen', 'Screen and camera'],
            ],
            RC.mode,
          )
        : ''
    }
    ${vid && RC.st === 'ready' && RC.mode === 'screen' ? `<p class="tiny muted">When you start, choose this tab or a window to share. You appear in a circle in the corner, and what you say is recorded with it.</p>` : ''}
    ${RC.st === 'done' && !RC.ck ? `<label class="f">A few words, if you like<input class="inp" id="mdCap" maxlength="2000" autocapitalize="sentences"></label>` : ''}
    <p class="tiny muted">${
      sample
        ? 'A sample client: try it out. Nothing is kept or sent.'
        : vid
          ? `Up to 3 minutes. Only you and ${esc(rcWho())} can watch it${RC.ck ? ', at the top of your reply to their check-in' : ''}.`
          : `Up to 2 minutes. Only you and ${esc(rcWho())} can hear it.`
    }</p>
    ${vid && RC.st === 'ready' ? `<label class="link small" style="align-self:flex-start">Or choose a video file<input type="file" accept="video/mp4,video/webm,video/quicktime" data-on="rcFile" hidden></label>` : ''}`;
}
function rcFoot() {
  if (RC.st === 'rec') return `<button class="btn ember" data-act="rcStop" id="rcGo">${ic('stop')} Stop</button>`;
  if (RC.st === 'done')
    return `<button class="btn ghost" data-act="rcAgain">Record again</button><button class="btn ember" data-act="rcUse" id="rcGo">${RC.ck ? 'Use this video' : ic('send') + ' Send'}</button>`;
  return `<button class="btn ember" data-act="rcStart" id="rcGo">${ic(RC.k === 'video' ? 'video' : 'mic')} Start recording</button>`;
}
function rcDraw() {
  if (!RC || !$('#rcBody')) return;
  $('#rcBody').innerHTML = rcBody();
  $('#rcFoot').innerHTML = rcFoot();
  const live = /** @type {HTMLVideoElement} */ ($('#rcLive'));
  if (live && RC.cam) live.srcObject = RC.cam;
}
SEG.rcMode = v => {
  if (!RC) return;
  RC.mode = v === 'screen' ? 'screen' : 'cam';
  rcDraw();
};
function rcDeny(e) {
  const n = e && e.name;
  if (n === 'NotAllowedError' || n === 'SecurityError')
    return toast(
      isNative()
        ? 'Ember needs the camera and microphone for this. Allow them in Settings, then Ember.'
        : 'Ember needs the camera and microphone for this. Allow them for this site in your browser.',
    );
  if (n === 'NotFoundError') return toast('No camera or microphone was found.');
  toast('The recording could not start here.');
}
async function rcCamera() {
  if (RC.cam) return true;
  try {
    RC.cam = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user', frameRate: { ideal: 24, max: 30 } },
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    RC.streams.push(RC.cam);
    if (!RC) return false;
    const st = RC.cam.getVideoTracks()[0].getSettings();
    if (st.width && st.height) RC.ar = st.width + '/' + st.height;
    rcDraw();
    return true;
  } catch (e) {
    rcDeny(e);
    return false;
  }
}
A.rcStart = async () => {
  if (!RC || RC.st !== 'ready') return;
  let stream;
  if (RC.k === 'voice') {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      RC.streams.push(stream);
    } catch (e) {
      return rcDeny(e);
    }
  } else if (RC.mode === 'screen') {
    // the screen, with the camera in a circle in the corner, drawn together and recorded as one picture
    let scr;
    try {
      scr = await navigator.mediaDevices.getDisplayMedia(
        /** @type {any} */ ({
          video: { frameRate: 24 },
          audio: false,
          preferCurrentTab: true,
          selfBrowserSurface: 'include',
        }),
      );
    } catch (e) {
      return; // the person closed the picker: nothing to say
    }
    RC.streams.push(scr);
    if (!(await rcCamera())) return;
    stream = rcCompose(scr, RC.cam);
    scr.getVideoTracks()[0].addEventListener('ended', () => RC && RC.st === 'rec' && A.rcStop());
  } else {
    if (!(await rcCamera())) return;
    stream = RC.cam;
    const s = RC.cam.getVideoTracks()[0].getSettings();
    RC.w = s.width || 0;
    RC.h = s.height || 0;
  }
  const mime = mdType(RC.k === 'video' ? MD_VTYPES : MD_ATYPES);
  let rec;
  try {
    rec = new MediaRecorder(stream, {
      ...(mime ? { mimeType: mime } : {}),
      ...(RC.k === 'video' ? { videoBitsPerSecond: 800000, audioBitsPerSecond: 64000 } : { audioBitsPerSecond: 48000 }),
    });
  } catch (e) {
    return toast('The recording could not start here.');
  }
  RC.chunks = [];
  RC.rec = rec;
  RC.mime = rec.mimeType || mime || (RC.k === 'video' ? 'video/webm' : 'audio/webm');
  rec.ondataavailable = e => e.data && e.data.size && RC && RC.chunks.push(e.data);
  rec.onstop = rcDone;
  rec.start(1000);
  RC.t0 = Date.now();
  RC.s = 0;
  RC.st = 'rec';
  rcDraw();
  RC.tick = setInterval(() => {
    if (!RC) return;
    RC.s = (Date.now() - RC.t0) / 1000;
    const t = $('#rcTime');
    if (t) t.textContent = mdDur(RC.s) + ' / ' + mdDur(RC.max);
    if (RC.s >= RC.max) A.rcStop();
  }, 250);
};
function rcCompose(scr, cam) {
  const cv = document.createElement('canvas');
  cv.width = 1280;
  cv.height = 720;
  const g = cv.getContext('2d'),
    sv = document.createElement('video'),
    cv2 = document.createElement('video');
  sv.muted = cv2.muted = true;
  sv.playsInline = cv2.playsInline = true;
  sv.srcObject = scr;
  cv2.srcObject = cam;
  sv.play().catch(() => 0);
  cv2.play().catch(() => 0);
  const draw = () => {
    g.fillStyle = '#111';
    g.fillRect(0, 0, 1280, 720);
    if (sv.videoWidth) {
      const k = Math.min(1280 / sv.videoWidth, 720 / sv.videoHeight),
        w = sv.videoWidth * k,
        h = sv.videoHeight * k;
      g.drawImage(sv, (1280 - w) / 2, (720 - h) / 2, w, h);
    }
    if (cv2.videoWidth) {
      const r = 96,
        x = 28 + r,
        y = 720 - 28 - r,
        side = Math.min(cv2.videoWidth, cv2.videoHeight);
      g.save();
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.clip();
      g.translate(x + r, y - r);
      g.scale(-1, 1); // a mirror, as people expect to see themselves
      g.drawImage(cv2, (cv2.videoWidth - side) / 2, (cv2.videoHeight - side) / 2, side, side, 0, 0, r * 2, r * 2);
      g.restore();
    }
  };
  RC.draw = setInterval(draw, 1000 / 24);
  RC.w = 1280;
  RC.h = 720;
  return new MediaStream([...cv.captureStream(24).getVideoTracks(), ...cam.getAudioTracks()]);
}
A.rcStop = () => {
  if (!RC || RC.st !== 'rec' || !RC.rec) return;
  clearInterval(RC.tick);
  RC.s = Math.min(RC.max, (Date.now() - RC.t0) / 1000);
  try {
    RC.rec.stop();
  } catch (e) {}
};
function rcDone() {
  if (!RC) return;
  clearInterval(RC.draw);
  rcTracksOff();
  const blob = new Blob(RC.chunks, { type: String(RC.mime).split(';')[0] });
  if (blob.size > (RC.k === 'video' ? VF_BYTES : MD_BYTES)) {
    RC.st = 'ready';
    rcDraw();
    return toast('That recording came out too large to send. Try a shorter one.');
  }
  RC.blob = blob;
  RC.url = URL.createObjectURL(blob);
  RC.st = 'done';
  rcDraw();
}
function rcTracksOff() {
  for (const s of RC.streams) s.getTracks().forEach(t => t.stop());
  RC.streams = [];
  RC.cam = null;
}
A.rcAgain = () => {
  if (!RC) return;
  if (RC.url && !RC.kept) URL.revokeObjectURL(RC.url);
  Object.assign(RC, { st: 'ready', blob: null, url: '', s: 0, chunks: [] });
  rcDraw();
  if (RC.k === 'video' && RC.mode === 'cam') rcCamera();
};
/* a video file instead: one the coach made with their phone's camera or another app, up to three minutes */
I.rcFile = async el => {
  const f = el.files && el.files[0];
  el.value = '';
  if (!f || !RC) return;
  const mime = f.type || (/\.mov$/i.test(f.name) ? 'video/quicktime' : '');
  if (!/^video\/(mp4|webm|quicktime)$/.test(mime)) return toast('Choose an MP4, MOV or WebM video.');
  if (f.size > VF_BYTES) return toast('That video is larger than 50 MB. Choose a shorter one.');
  const url = URL.createObjectURL(f),
    meta = await new Promise(res => {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.onloadedmetadata = () => res({ s: v.duration, w: v.videoWidth, h: v.videoHeight });
      v.onerror = () => res(null);
      v.src = url;
    });
  if (!RC) return URL.revokeObjectURL(url);
  if (!meta) {
    URL.revokeObjectURL(url);
    return toast('That video could not be read here.');
  }
  if (isFinite(meta.s) && meta.s > VF_MAX + 5) {
    URL.revokeObjectURL(url);
    return toast('Choose a video of 3 minutes or less.');
  }
  rcTracksOff();
  Object.assign(RC, { blob: f, mime, url, s: isFinite(meta.s) ? meta.s : 0, w: meta.w, h: meta.h, st: 'done' });
  rcDraw();
};
A.rcUse = async () => {
  if (!RC || !RC.blob) return;
  const c = RC.cid ? getClient(RC.cid) : null;
  if (RC.ck) {
    // with a check-in reply: kept until the reply is sent (vfSend)
    const was = VF.ck[RC.ck];
    if (was && was.url !== RC.url) URL.revokeObjectURL(was.url);
    VF.ck[RC.ck] = { k: 'video', blob: RC.blob, mime: RC.mime, s: RC.s, w: RC.w, h: RC.h, url: RC.url };
    RC.kept = true;
    if (RC.sheet) closeSheet();
    return vfSlotDraw();
  }
  if (c && c.kind === 'sample') {
    closeSheet();
    return toast('A sample client: nothing was kept or sent.');
  }
  const go = $('#rcGo');
  go.disabled = true;
  const ok = await mdDeliver(c, RC, (($('#mdCap') || {}).value || '').trim(), chAbout());
  if (!ok) return void (go.disabled = false);
  closeSheet();
  if ($('#chBody')) renderChat(true);
  else toast(sentSay(mdDeliver.how, RC && RC.k === 'video' ? 'Video sent.' : 'Voice note sent.'), 'good');
};
function rcClose() {
  if (!RC) return;
  clearInterval(RC.tick);
  clearInterval(RC.draw);
  if (RC.rec && RC.rec.state !== 'inactive') {
    RC.rec.onstop = null;
    try {
      RC.rec.stop();
    } catch (e) {}
  }
  rcTracksOff();
  if (RC.url && !RC.kept) URL.revokeObjectURL(RC.url);
  RC = null;
}

/* ---------- a video with a check-in reply ---------- */
const VF = { ck: {} };
/* the latest video on a check-in, in a conversation (the person's own, or a client's for the coach) */
const vfMsg = (ckId, th) =>
  (th || []).filter(m => m.md && m.md.k === 'video' && m.ref && m.ref.k === 'ck' && m.ref.id === ckId).pop();
/* the coach's part of the reply: record a video, look at it, take it away. Drawn into #ckrVideo */
function vfSlot(k, c) {
  if (!k || !c) return '';
  const sample = c.kind === 'sample';
  if (!sample && !mdLink(true, c)) return '';
  const got = VF.ck[k.id],
    sent = !got && vfMsg(k.id, threadOf(c)),
    first = esc(c.name.split(' ')[0]),
    rec = mdRecOk();
  const add = `${rec ? `<button class="btn sm ghost" data-act="mdRec" data-k="video" data-ck="${esc(k.id)}" data-cid="${esc(c.id)}">${ic('video')} ${sent ? 'Record another' : 'Record a video'}</button>` : ''}<label class="link small">${sent ? 'Or choose another file' : 'Or choose a file'}<input type="file" accept="video/mp4,video/webm,video/quicktime" data-on="vfFile" data-ck="${esc(k.id)}" data-cid="${esc(c.id)}" hidden></label>`;
  return `<div class="vf-slot"><b class="small">A video with your reply</b>${
    got
      ? `<video class="md-v" src="${got.url}" controls playsinline style="${got.w && got.h ? `aspect-ratio:${got.w}/${got.h}` : ''}"></video><div class="row" style="gap:14px;flex-wrap:wrap"><span class="tiny muted">${mdDur(got.s)}${sample ? '' : ' · It goes when you send the reply'}</span><button class="link small" data-act="mdRec" data-k="video" data-ck="${esc(k.id)}" data-cid="${esc(c.id)}">Record again</button><button class="link small" data-act="vfDrop" data-ck="${esc(k.id)}">Remove</button></div>${sample ? '<p class="tiny muted">A sample client: the video is not kept or sent.</p>' : ''}`
      : `${sent ? `<p class="tiny muted">You sent a video with this check-in (${mdDur(sent.md.s)}).</p>` : ''}<div class="row" style="gap:14px;flex-wrap:wrap;align-items:center">${add}</div><p class="tiny muted">Up to 3 minutes. It plays at the top of ${first}'s reply.</p>`
  }</div>`;
}
function vfSlotDraw() {
  const el = document.getElementById('ckrVideo');
  if (!el || typeof CKO === 'undefined' || !CKO) return;
  el.dataset.vf = '1';
  const k = (ckInbox() || []).find(x => x.id === CKO.id) || { id: CKO.id };
  el.innerHTML = vfSlot(k, getClient(CKO.c));
}
A.vfDrop = ({ ck }) => {
  const got = VF.ck[ck];
  if (got) URL.revokeObjectURL(got.url);
  delete VF.ck[ck];
  vfSlotDraw();
};
I.vfFile = async el => {
  const { ck, cid } = el.dataset;
  RC = { k: 'video', ck, cid, mode: 'cam', st: 'ready', max: VF_MAX, streams: [], chunks: [] };
  await I.rcFile(el);
  if (RC && RC.st === 'done') await A.rcUse();
  RC = null;
};
/* sends the video kept for a check-in, before the written reply goes. True when there is nothing to send, or it went */
async function vfSend(c, id) {
  const got = VF.ck[id];
  if (!got) return true;
  if (!c || c.kind !== 'live') {
    URL.revokeObjectURL(got.url);
    delete VF.ck[id];
    return true;
  }
  const k = (ckInbox() || []).find(x => x.id === id) || {};
  const ok = await mdDeliver(c, got, '', { k: 'ck', id, d: k.week || '' });
  if (ok) {
    URL.revokeObjectURL(got.url);
    delete VF.ck[id];
  }
  return ok;
}
/* the client's part: the coach's video at the top of the reply, or '' when there is none */
function vfFor(ckId, th) {
  const m = vfMsg(ckId, th || myThread());
  if (!m) return '';
  const md = m.md;
  return `<div class="vf-top"><video class="md-v" data-md="${esc(md.path)}" data-bk="chat-video" controls playsinline preload="metadata" style="${md.w && md.h ? `aspect-ratio:${md.w}/${md.h}` : ''}"></video><small class="tiny muted">${th ? 'Your video' : 'A video from your coach'}${md.s ? ' · ' + mdDur(md.s) : ''}</small></div>`;
}
/* the button in a client's header: a video to them at any time */
function vfRecBtn(c) {
  if (!c || !mdRecOk() || !(c.kind === 'sample' || mdLink(true, c))) return '';
  return `<button class="btn sm ghost" data-act="mdRec" data-k="video" data-cid="${esc(c.id)}" title="Record a video">${ic('video')} <span class="ch-rl">Record a video</span></button>`;
}
