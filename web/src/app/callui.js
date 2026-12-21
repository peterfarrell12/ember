// Ember Call: the engine and the screen, used by the app (08vz-callroom.js, as a full-screen layer) and by
// the page a lead opens (src/call-page.js). The rules are in callroom.js.
//
// The call goes straight between the two browsers (WebRTC). The database is only where the two leave each
// other the messages a browser needs to find the other, read once a second through `api.take`. The guest says
// hello when they join and whenever the coach comes back; the coach answers each hello with a fresh offer. Old
// messages from before a side joined are passed over.
//
// The words: only the coach's browser records, and only while both sides' yes stands and writing down is
// open. Its own microphone and the other side's sound are recorded apart, so the words know who said what. A
// yes taken back stops it and throws away what was recorded.
import { CALL_WORDS, CALL_REC_V, ICE_FREE, iceClean, callClock, recState, callWhy, REC_MAX_MS } from './callroom.js';

/**
 * An element, made without ever reading markup from what someone typed.
 * @returns {any}
 */
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
    else if (k === 'html')
      e.innerHTML = v; // only ever one of the fixed icons below
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids) if (c) e.append(c);
  return e;
}

const svg = d =>
  `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const CALL_ICONS = {
  mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
  micOff: svg(
    '<path d="M9 9V6a3 3 0 0 1 5.6-1.5M15 11v0a3 3 0 0 1-4.2 2.7M5 11a7 7 0 0 0 11.3 5.5M19 11a7 7 0 0 1-.6 2.8M12 18v3M3 3l18 18"/>',
  ),
  cam: svg('<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/>'),
  camOff: svg(
    '<path d="M16 16v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h2M10 6h5a1 1 0 0 1 1 1v3l5-3v10M3 3l18 18"/>',
  ),
  words: svg('<path d="M5 4h14v12H9l-4 4z"/><path d="M9 9h6M9 12h4"/>'),
  end: svg(
    '<path d="M3 15c5-4.5 13-4.5 18 0l-2.2 2.4a1 1 0 0 1-1.3.1l-2.4-1.8a1 1 0 0 1-.4-.9l.2-1.6a12 12 0 0 0-5.8 0l.2 1.6a1 1 0 0 1-.4.9l-2.4 1.8a1 1 0 0 1-1.3-.1z"/>',
  ),
};

const mimeFor = () => {
  const MR = /** @type {any} */ (window).MediaRecorder;
  if (!MR) return null;
  for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'])
    if (MR.isTypeSupported && MR.isTypeSupported(m)) return m;
  return '';
};

/**
 * Mount a call in `root`.
 * @param {HTMLElement} root
 * @param {{
 *   api: { open: () => Promise<any>, take: (after: number) => Promise<any>, send: (k: string, b: any) => Promise<any>,
 *          consent: (yes: boolean, v: string) => Promise<any>, leave: () => Promise<any> },
 *   ice?: () => Promise<any>,
 *   words?: boolean,
 *   onEnd?: (out: { info: any, segs: { who: 'a' | 'b', at: number, blob: Blob }[] }) => void,
 *   onClose?: () => void,
 *   poll?: number,
 * }} opts
 */
export function mountCall(root, opts) {
  const st = {
    phase: 'load', // load, pre, in, left, ended, error
    info: /** @type {any} */ (null),
    err: '',
    local: /** @type {MediaStream | null} */ (null),
    remote: /** @type {MediaStream | null} */ (null),
    pc: /** @type {RTCPeerConnection | null} */ (null),
    q: /** @type {any[]} */ ([]),
    after: 0,
    timer: 0,
    tick: 0,
    up: 0, // when the two were joined
    state: 'waiting', // waiting, joining, on, lost, left
    mic: true,
    cam: true,
    recOpen: false,
    busy: false,
    recs: /** @type {{ who: 'a' | 'b', at: number, mr: any, chunks: Blob[] }[]} */ ([]),
    kept: /** @type {{ who: 'a' | 'b', at: number, blob: Blob }[]} */ ([]),
    recAt: 0,
    ice: /** @type {any[]} */ (ICE_FREE),
    hadH: false,
    gen: 0, // the number of the offer in play
    dead: false,
  };
  const words = !!opts.words;
  const other = () => (st.info && st.info.other) || 'them';
  const host = () => st.info && st.info.side === 'h';

  /* ---------- the screen ---------- */
  root.classList.add('call-root');
  root.id = root.id || 'callRoom';
  const remoteV = h('video', { id: 'callRemote', autoplay: true, playsInline: true });
  const localV = h('video', { id: 'callLocal', autoplay: true, playsInline: true, muted: true });
  remoteV.setAttribute('playsinline', '');
  localV.setAttribute('playsinline', '');
  localV.muted = true;

  function draw() {
    if (st.dead) return;
    root.textContent = '';
    if (st.phase === 'load') return root.append(h('div', { class: 'call-card' }, h('p', null, 'Opening the call')));
    if (st.phase === 'error')
      return root.append(
        h(
          'div',
          { class: 'call-card', id: 'callErr' },
          h('h2', null, 'The call could not open'),
          h('p', null, st.err),
          opts.onClose ? h('button', { class: 'call-btn', on: { click: close } }, 'Close') : null,
        ),
      );
    if (st.phase === 'ended' || st.phase === 'left')
      return root.append(
        h(
          'div',
          { class: 'call-card', id: 'callEnd' },
          h('h2', null, st.phase === 'left' ? 'You left the call' : CALL_WORDS.ended),
          host() ? null : h('p', null, CALL_WORDS.thanks),
          st.phase === 'left' && !st.info.ended
            ? h('button', { class: 'call-btn', id: 'callBack', on: { click: rejoin } }, 'Join again')
            : null,
          opts.onClose ? h('button', { class: 'call-btn quiet', on: { click: close } }, 'Close') : null,
        ),
      );
    const when = st.info ? new Date(st.info.at) : null;
    if (st.phase === 'pre') {
      queueMicrotask(attach);
      return root.append(
        h(
          'div',
          { class: 'call-pre', id: 'callPre' },
          h('div', { class: 'call-prev' }, localV, st.local ? null : h('p', { class: 'call-nocam' }, 'Camera off')),
          h(
            'div',
            { class: 'call-card' },
            h('h2', null, (host() ? 'Your call with ' : 'Your call with ') + other()),
            when
              ? h(
                  'p',
                  { class: 'call-small' },
                  when.toLocaleString(undefined, { weekday: 'long', hour: '2-digit', minute: '2-digit' }) +
                    ' · ' +
                    st.info.mins +
                    ' minutes',
                )
              : null,
            st.err ? h('p', { class: 'call-err', role: 'alert' }, st.err) : null,
            h(
              'div',
              { class: 'call-row' },
              toggle('callMic', st.mic ? CALL_ICONS.mic : CALL_ICONS.micOff, st.mic ? 'Mute' : 'Unmute', !st.mic, mic),
              toggle(
                'callCam',
                st.cam ? CALL_ICONS.cam : CALL_ICONS.camOff,
                st.cam ? 'Turn camera off' : 'Turn camera on',
                !st.cam,
                cam,
              ),
            ),
            h('button', { class: 'call-btn go', id: 'callJoin', on: { click: join } }, 'Join the call'),
            h('p', { class: 'call-small' }, CALL_WORDS.privacy),
            opts.onClose ? h('button', { class: 'call-btn quiet', on: { click: close } }, 'Not now') : null,
          ),
        ),
      );
    }
    // in the call
    const rs = recState(st.info.rec, st.info.side, words);
    const recOn = rs.k === 'on';
    const status =
      st.state === 'on'
        ? other() + ' · ' + callClock(Date.now() - st.up)
        : st.state === 'lost'
          ? CALL_WORDS.lost(other())
          : st.state === 'left'
            ? CALL_WORDS.left(other())
            : CALL_WORDS.waiting(other());
    root.append(
      h(
        'div',
        { class: 'call-stage' + (st.state === 'on' ? ' on' : ''), id: 'callStage' },
        remoteV,
        st.state === 'on' ? null : h('div', { class: 'call-wait' }, h('p', null, status)),
        h('div', { class: 'call-self' + (st.cam ? '' : ' off') }, localV),
        h(
          'div',
          { class: 'call-top' },
          h('span', { id: 'callStatus', role: 'status' }, status),
          recOn ? h('span', { class: 'call-recpill', id: 'callRecPill' }, h('i'), 'Words') : null,
        ),
        st.recOpen ? recPanel(rs) : null,
        h(
          'div',
          { class: 'call-bar' },
          toggle('callMic', st.mic ? CALL_ICONS.mic : CALL_ICONS.micOff, st.mic ? 'Mute' : 'Unmute', !st.mic, mic),
          toggle(
            'callCam',
            st.cam ? CALL_ICONS.cam : CALL_ICONS.camOff,
            st.cam ? 'Turn camera off' : 'Turn camera on',
            !st.cam,
            cam,
          ),
          toggle('callWords', CALL_ICONS.words, 'Writing down the words', recOn, () => {
            st.recOpen = !st.recOpen;
            draw();
          }),
          h('button', {
            class: 'call-i end',
            id: 'callLeave',
            'aria-label': host() ? 'End the call' : 'Leave the call',
            title: host() ? 'End the call' : 'Leave the call',
            on: { click: leave },
            html: CALL_ICONS.end,
          }),
        ),
      ),
    );
    attach();
  }
  function toggle(id, icon, label, offish, fn) {
    return h('button', {
      class: 'call-i' + (offish ? ' off' : ''),
      id,
      'aria-label': label,
      title: label,
      'aria-pressed': offish ? 'true' : 'false',
      on: { click: fn },
      html: icon,
    });
  }
  function recPanel(rs) {
    const mine = !!(st.info.rec && st.info.rec[st.info.side]);
    return h(
      'div',
      { class: 'call-recp', id: 'callRecPanel' },
      h('b', null, CALL_WORDS.recAsk),
      h('p', null, host() ? CALL_WORDS.recWhatHost : CALL_WORDS.recWhat),
      h('p', { class: 'call-recline k-' + rs.k, id: 'callRecLine' }, rs.words),
      rs.k === 'closed'
        ? null
        : h(
            'div',
            { class: 'call-row' },
            mine
              ? h(
                  'button',
                  { class: 'call-btn quiet', id: 'callRecNo', on: { click: () => consent(false) } },
                  CALL_WORDS.recNo,
                )
              : h(
                  'button',
                  { class: 'call-btn go', id: 'callRecYes', on: { click: () => consent(true) } },
                  CALL_WORDS.recYes,
                ),
            h(
              'button',
              {
                class: 'call-btn quiet',
                on: {
                  click: () => {
                    st.recOpen = false;
                    draw();
                  },
                },
              },
              'Close',
            ),
          ),
    );
  }
  function attach() {
    if (st.local && localV.srcObject !== st.local) localV.srcObject = st.local;
    if (st.remote && remoteV.srcObject !== st.remote) remoteV.srcObject = st.remote;
    // a video taken out of the page and put back can stop: start it again (a refusal is only autoplay's rule)
    for (const v of [localV, remoteV]) if (v.srcObject && v.paused) v.play().catch(() => {});
  }

  /* ---------- the camera and microphone ---------- */
  async function media() {
    const md = navigator.mediaDevices;
    if (!md || !md.getUserMedia) throw new Error('nocam');
    try {
      return await md.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      });
    } catch (e) {
      // no camera, or the camera refused: the call still goes on sound alone
      const s = await md.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      st.cam = false;
      return s;
    }
  }
  function mic() {
    st.mic = !st.mic;
    if (st.local) st.local.getAudioTracks().forEach(t => (t.enabled = st.mic));
    draw();
  }
  function cam() {
    if (st.local && !st.local.getVideoTracks().length) return;
    st.cam = !st.cam;
    if (st.local) st.local.getVideoTracks().forEach(t => (t.enabled = st.cam));
    draw();
  }

  /* ---------- the connection ---------- */
  const send = (k, b) => opts.api.send(k, b).catch(() => {});
  function closePc() {
    if (st.pc) {
      try {
        st.pc.close();
      } catch (e) {
        /* already closed */
      }
    }
    st.pc = null;
    st.q = [];
  }
  function makePc() {
    closePc();
    const pc = new RTCPeerConnection({ iceServers: st.ice });
    st.pc = pc;
    if (st.local) st.local.getTracks().forEach(t => pc.addTrack(t, /** @type {MediaStream} */ (st.local)));
    pc.onicecandidate = e => {
      if (e.candidate && st.pc === pc) send('ice', { c: e.candidate.toJSON(), n: st.gen });
    };
    pc.ontrack = e => {
      if (st.pc !== pc) return;
      const s = e.streams && e.streams[0] ? e.streams[0] : new MediaStream([e.track]);
      if (st.remote !== s) {
        st.remote = s;
        remoteV.srcObject = s;
        // a new sound from them while the words are being written down: a new piece of recording
        if (st.recs.length) recRestartB();
      }
    };
    pc.onconnectionstatechange = () => {
      if (st.pc !== pc) return;
      const s = pc.connectionState;
      if (s === 'connected') {
        if (st.state !== 'on') st.up = Date.now();
        st.state = 'on';
        recCheck();
      } else if (s === 'failed') {
        st.state = 'lost';
        if (host()) offer();
        else send('hello', {});
      } else if (s === 'disconnected') st.state = 'lost';
      draw();
    };
    return pc;
  }
  // each offer has a number, and an answer or an address carries the number of the offer it belongs to, so one
  // from an older offer (two hellos crossing, a reconnect) is passed over instead of breaking the new one
  async function offer() {
    st.gen = Date.now();
    const pc = makePc();
    const o = await pc.createOffer();
    await pc.setLocalDescription(o);
    st.state = st.state === 'on' ? 'on' : 'joining';
    send('offer', { sdp: pc.localDescription && pc.localDescription.sdp, n: st.gen });
  }
  async function flush() {
    const pc = st.pc;
    if (!pc) return;
    const q = st.q;
    st.q = [];
    for (const c of q) await pc.addIceCandidate(c).catch(() => {});
  }
  async function onSig(g) {
    const b = g.body || {};
    if (g.kind === 'hello' && host()) return offer();
    if (g.kind === 'offer' && !host() && typeof b.sdp === 'string') {
      st.gen = +b.n || 0;
      const pc = makePc();
      await pc.setRemoteDescription({ type: 'offer', sdp: b.sdp });
      await flush();
      const a = await pc.createAnswer();
      await pc.setLocalDescription(a);
      st.state = st.state === 'on' ? 'on' : 'joining';
      return send('answer', { sdp: pc.localDescription && pc.localDescription.sdp, n: st.gen });
    }
    if (g.kind === 'answer' && host() && st.pc && typeof b.sdp === 'string') {
      if (st.pc.signalingState !== 'have-local-offer' || (+b.n || 0) !== st.gen) return;
      await st.pc.setRemoteDescription({ type: 'answer', sdp: b.sdp });
      return flush();
    }
    if (g.kind === 'ice' && b.c) {
      if ((+b.n || 0) !== st.gen) return;
      if (st.pc && st.pc.remoteDescription) return st.pc.addIceCandidate(b.c).catch(() => {});
      st.q.push(b.c);
      return;
    }
    if (g.kind === 'bye') {
      closePc();
      st.remote = null;
      remoteV.srcObject = null;
      st.state = 'left';
      recStop(true);
      draw();
    }
  }
  async function poll() {
    if (st.dead || st.phase !== 'in') return;
    let r;
    try {
      r = await opts.api.take(st.after);
    } catch (e) {
      r = null;
    }
    if (st.dead || st.phase !== 'in') return;
    if (r) {
      const was = st.info;
      st.info = Object.assign({}, st.info, r, { sig: undefined });
      const sig = Array.isArray(r.sig) ? r.sig : [];
      if (sig.length) st.after = Math.max(st.after, ...sig.map(g => +g.id || 0));
      for (const g of sig) await onSig(g).catch(() => {});
      if (!host()) {
        if (r.ended) return finish('ended');
        const hereH = !!(r.here && r.here.h);
        if (hereH && !st.hadH) send('hello', {});
        st.hadH = hereH;
      }
      if (was && JSON.stringify(was.rec) !== JSON.stringify(r.rec)) recCheck();
      // drawn again only when something on the screen changed, so the videos and an open panel are left alone
      const seen = (/** @type {any} */ x) => JSON.stringify([x && x.rec, x && x.here, x && x.ended, x && x.other]);
      if (!was || seen(was) !== seen(st.info)) draw();
    }
    st.timer = window.setTimeout(poll, opts.poll || 1000);
  }

  /* ---------- the words ---------- */
  async function consent(yes) {
    if (st.busy) return;
    st.busy = true;
    try {
      const r = await opts.api.consent(yes, CALL_REC_V);
      if (r) st.info = Object.assign({}, st.info, r);
    } catch (e) {
      /* the next poll says where it stands */
    }
    st.busy = false;
    recCheck();
    draw();
  }
  const recBoth = () => !!(st.info && st.info.rec && st.info.rec.h && st.info.rec.g);
  function recCheck() {
    if (!host() || !words) return;
    if (recBoth() && st.state === 'on' && !st.recs.length && !st.kept.length) recStart();
    else if (!recBoth() && (st.recs.length || st.kept.length)) recDrop();
  }
  function recOne(who, tracks) {
    const mime = mimeFor();
    if (mime === null || !tracks.length) return null;
    const MR = /** @type {any} */ (window).MediaRecorder;
    const mr = new MR(new MediaStream(tracks), mime ? { mimeType: mime, audioBitsPerSecond: 24000 } : undefined);
    const r = { who, at: Date.now(), mr, chunks: /** @type {Blob[]} */ ([]) };
    mr.ondataavailable = e => {
      if (e.data && e.data.size) r.chunks.push(e.data);
    };
    mr.start(5000);
    return r;
  }
  function recStart() {
    st.recAt = Date.now();
    const a = recOne('a', st.local ? st.local.getAudioTracks() : []);
    const b = recOne('b', st.remote ? st.remote.getAudioTracks() : []);
    st.recs = [a, b].filter(Boolean);
  }
  function recRestartB() {
    const old = st.recs.find(r => r.who === 'b');
    if (old) stopOne(old);
    st.recs = st.recs.filter(r => r !== old);
    const b = recOne('b', st.remote ? st.remote.getAudioTracks() : []);
    if (b) st.recs.push(b);
  }
  function stopOne(r) {
    return new Promise(res => {
      if (!r.mr || r.mr.state === 'inactive') return res(null);
      r.mr.onstop = () => {
        if (r.chunks.length)
          st.kept.push({ who: r.who, at: r.at, blob: new Blob(r.chunks, { type: r.chunks[0].type }) });
        res(null);
      };
      try {
        r.mr.stop();
      } catch (e) {
        res(null);
      }
    });
  }
  /** Stop recording; with `keep` what was recorded so far is kept for the end of the call. */
  async function recStop(keep) {
    const list = st.recs;
    st.recs = [];
    await Promise.all(list.map(stopOne));
    if (!keep) st.kept = [];
  }
  function recDrop() {
    recStop(false);
  }

  /* ---------- joining and leaving ---------- */
  async function join() {
    st.phase = 'in';
    st.state = 'waiting';
    st.gen = 0;
    draw();
    // what was said before this side joined is passed over: read to the end once, then say hello
    for (let i = 0; i < 50; i++) {
      const r = await opts.api.take(st.after).catch(() => null);
      if (st.dead || st.phase !== 'in') return;
      const sig = r && Array.isArray(r.sig) ? r.sig : [];
      if (r) st.info = Object.assign({}, st.info, r, { sig: undefined });
      if (sig.length) st.after = Math.max(st.after, ...sig.map(g => +g.id || 0));
      if (sig.length < 200) break;
    }
    st.hadH = !!(st.info && st.info.here && st.info.here.h);
    if (!host()) send('hello', {});
    poll();
    st.tick = window.setInterval(() => {
      if (st.state === 'on') {
        const el = root.querySelector('#callStatus');
        if (el) el.textContent = other() + ' · ' + callClock(Date.now() - st.up);
      }
      if (st.recs.length && Date.now() - st.recAt > REC_MAX_MS) recStop(true);
    }, 1000);
  }
  async function rejoin() {
    st.phase = 'pre';
    draw();
  }
  async function leave() {
    window.clearTimeout(st.timer);
    window.clearInterval(st.tick);
    await recStop(true);
    closePc();
    await opts.api.leave().catch(() => {});
    finish(host() ? 'ended' : 'left');
  }
  function finish(how) {
    window.clearTimeout(st.timer);
    window.clearInterval(st.tick);
    closePc();
    if (how === 'ended' && host()) {
      const segs = st.kept;
      st.kept = [];
      stopMedia();
      st.phase = 'ended';
      draw();
      if (opts.onEnd) opts.onEnd({ info: st.info, segs: recBoth() || segs.length ? segs : [] });
      return;
    }
    if (how === 'ended') stopMedia();
    st.phase = how;
    if (how === 'ended') st.info.ended = true;
    draw();
  }
  function stopMedia() {
    if (st.local) st.local.getTracks().forEach(t => t.stop());
    st.local = null;
  }
  function close() {
    destroy();
    if (opts.onClose) opts.onClose();
  }
  function destroy() {
    st.dead = true;
    window.clearTimeout(st.timer);
    window.clearInterval(st.tick);
    recStop(false);
    closePc();
    stopMedia();
    root.textContent = '';
  }

  /* ---------- opening ---------- */
  (async () => {
    draw();
    try {
      st.info = await opts.api.open();
    } catch (e) {
      st.phase = 'error';
      st.err = callWhy(e && (e.code || e.message));
      return draw();
    }
    if (opts.ice)
      opts
        .ice()
        .then(list => {
          const c = iceClean(list);
          if (c.length) st.ice = c;
        })
        .catch(() => {});
    try {
      st.local = await media();
    } catch (e) {
      st.err = CALL_WORDS.noCam;
    }
    st.phase = 'pre';
    draw();
  })();

  return {
    destroy,
    /** for the browser test: where things stand */
    state: () => ({ phase: st.phase, state: st.state, rec: st.recs.length, kept: st.kept.length, info: st.info }),
  };
}
