/* Ember Call in the app: the buttons that start or join a call, the layer the call is held in, and the end of
   a call for the coach (the words written down, Ember AI's notes on a press, and Keep). The rules are in
   callroom.js, the engine and the call's own screen in callui.js, the lead's page in src/call-page.js, the
   database in supabase/migrations/20270505100000_ember_calls.sql and the server function in
   supabase/functions/call. docs/EMBER_CALL.md says why.

   The rules this file keeps: a call is always a Sales call or a time a client booked, never one of its own; the
   words are written down only while both yeses stand (the database and the server function check again); they
   are shown to the coach once, go to Ember AI only on the coach's press, and are kept only if the coach ticks
   Keep, otherwise they are gone when the layer closes; nothing is ever sent to the client or the lead by
   itself. The browser test stands in for the database and the server function with window.__callStand,
   honoured only in the device-only mode. */
const CALL = { ui: null, layer: null, state: null, room: null, kind: '', ref: '', end: null, busy: '' };
const callStand = () => (!Store.durable && window.__callStand) || null;
const callCan = () => Store.durable || !!callStand();
const CALL_CODES = [
  'too_early',
  'over',
  'cancelled',
  'not_active',
  'not_found',
  'off',
  'ended',
  'no_consent',
  'words_off',
  'empty',
];
async function callRpc(name, args) {
  const s = callStand();
  if (s) return s.rpc(name, args);
  const sb = await supabaseClient();
  const { data, error } = await sb.rpc(name, args);
  if (error) {
    const m = String(error.message || '');
    throw { code: CALL_CODES.find(c => m.includes(c)) || 'failed', message: m };
  }
  return data;
}
async function callFn(body) {
  const s = callStand();
  if (s) return s.fn(body);
  const sb = await supabaseClient();
  const r = await sb.functions.invoke('call', { body });
  if (r.error) {
    let code = 'failed';
    try {
      const j = await r.error.context.json();
      code = (j && j.error && j.error.code) || code;
    } catch (e) {
      /* no body */
    }
    throw { code };
  }
  return r.data;
}
/** Which paid parts are switched on: asked once a visit. */
async function callStateLoad() {
  if (CALL.state) return CALL.state;
  try {
    CALL.state = (await callFn({ ask: 'state' })) || { words: false, turn: false };
  } catch (e) {
    CALL.state = { words: false, turn: false };
  }
  return CALL.state;
}

/* ---------- the buttons ---------- */
/** Start or join, for a call at `at` lasting `mins`: shown from an hour before until it is over. */
function callBtn(kind, ref, at, mins, words, cls = 'btn sm ember') {
  if (!callCan() || !ref || !callShowJoin(at, mins)) return '';
  return `<button class="${cls}" data-act="callStart" data-k="${kind}" data-id="${esc(ref)}" data-tour="call.start">${ic('video')} ${esc(words)}</button>`;
}
const callSalesBtn = c =>
  c && !c.cancelledAt && !c.outcome && !SLS.sample && !bookedElsewhere(c.type)
    ? callBtn('sales', c.id, c.at, c.mins, 'Start the call in Ember')
    : '';

/* ---------- the layer ---------- */
A.callStart = async ({ k, id }) => {
  if (!callCan()) return toast('Calls in Ember work between real accounts, signed in.');
  if (CALL.layer) return;
  const kind = k === 'client' ? 'client' : 'sales';
  CALL.kind = kind;
  CALL.ref = id;
  CALL.room = null;
  CALL.end = null;
  const st = await callStateLoad();
  const layer = document.createElement('div');
  layer.className = 'call-layer';
  layer.id = 'callLayer';
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-label', 'Call');
  document.body.appendChild(layer);
  document.body.classList.add('in-call');
  CALL.layer = layer;
  const api = {
    open: async () => {
      const r = await callRpc('ember_call_open', { p_kind: kind, p_ref: id, p_key: null });
      CALL.room = r;
      return r;
    },
    take: after => callRpc('ember_call_take', { p_id: CALL.room.id, p_key: null, p_after: after }),
    send: (kk, body) => callRpc('ember_call_send', { p_id: CALL.room.id, p_key: null, p_kind: kk, p_body: body }),
    consent: (yes, v) => callRpc('ember_call_consent', { p_id: CALL.room.id, p_key: null, p_yes: yes, p_v: v }),
    leave: () => callRpc('ember_call_leave', { p_id: CALL.room.id, p_key: null }),
  };
  CALL.ui = mountCall(layer, {
    api,
    words: !!st.words,
    ice: async () => (await callFn({ ask: 'ice', id: CALL.room && CALL.room.id })).ice,
    onEnd: out => callEnded(out),
    onClose: callClose,
  });
};
function callClose() {
  if (CALL.ui) CALL.ui.destroy();
  CALL.ui = null;
  if (CALL.layer) CALL.layer.remove();
  CALL.layer = null;
  CALL.end = null; // the words go with the layer unless they were kept
  document.body.classList.remove('in-call');
  if (CALL.kind === 'sales' && typeof slxCallDraw === 'function' && SLX.call) slxCallDraw();
  if (S.tab === 'biz' || sheets.length) render();
}

/* ---------- the end of a call, for the coach ---------- */
async function callEnded(out) {
  const info = out.info || {};
  if (!out.segs || !out.segs.length) return; // nothing was written down: the call's own end screen stands
  CALL.end = { info, lines: null, text: '', err: '', keep: false, ai: null };
  callEndDraw();
  try {
    const fd = new FormData();
    fd.append('id', info.id);
    fd.append('meta', JSON.stringify(out.segs.map(g => ({ who: g.who, at: g.at }))));
    out.segs.forEach((g, i) => fd.append('s' + i, g.blob, 'part' + i));
    const r = await callFn(fd);
    if (!CALL.end) return;
    const lines = callLines(r.segs || [], { a: 'You', b: info.other || 'Them' });
    CALL.end.lines = lines;
    CALL.end.text = callText(lines);
    if (!lines.length) CALL.end.err = 'Nothing was heard clearly enough to write down.';
  } catch (e) {
    if (!CALL.end) return;
    CALL.end.lines = [];
    CALL.end.err =
      e && e.code === 'words_off'
        ? 'Writing down the words of a call is not open yet.'
        : e && e.code === 'no_consent'
          ? 'One of you took back the yes, so nothing was written down.'
          : 'The words could not be written down just now.';
  }
  callEndDraw();
}
function callEndDraw() {
  const e = CALL.end,
    layer = CALL.layer;
  if (!e || !layer) return;
  const first = e.info.other || 'them',
    sales = CALL.kind === 'sales';
  layer.innerHTML = `<div class="call-card call-words" id="callWordsEnd">
    <h2>The words of your call with ${esc(first)}</h2>
    ${
      e.lines === null
        ? `<div class="busy"><div class="spinner"></div>Writing down the words</div><p class="call-small">This takes about a minute for a half-hour call. The sound is deleted once it is written down.</p>`
        : e.err
          ? `<p id="callWordsErr">${esc(e.err)}</p>`
          : `<div class="call-lines" id="callWordsText">${e.lines.map(l => `<p><span class="call-t tn">${esc(callText([l]).slice(1, callText([l]).indexOf(']')))}</span><b>${esc(l.who)}</b> ${esc(l.t)}</p>`).join('')}</div>
             <p class="call-small">Written down by a machine, so some words may be wrong.</p>
             ${callAiHtml(e, sales, first)}
             <label class="call-keep"><input type="checkbox" id="callKeep" ${e.keep ? 'checked' : ''}><span>Keep the words with ${esc(first)}'s ${sales ? 'page' : 'notes'}. ${sales ? (slTeam() ? 'Your sales team can read them.' : 'Only you can read them.') : `${esc(first)} can see that they were kept, and remove them.`}</span></label>`
    }
    <div class="call-row"><button class="call-btn go" data-act="callDone" id="callDone">${e.lines && e.lines.length ? 'Done' : 'Close'}</button></div>
    ${e.lines && e.lines.length ? `<p class="call-small">Unless you tick Keep, the words are gone when you press Done.</p>` : ''}
  </div>`;
  const k = layer.querySelector('#callKeep');
  if (k) k.addEventListener('change', () => (e.keep = k.checked));
}
function callAiHtml(e, sales, first) {
  if (!AI.sample) return '';
  if (sales)
    return SLX.call && SLX.call.id === CALL.ref
      ? `<button class="call-btn quiet" data-act="callAiSales" id="callAi">${ic('spark')} Notes for the call with Ember AI</button>`
      : '';
  const a = e.ai;
  if (!a)
    return `<button class="call-btn quiet" data-act="callAi" id="callAi" ${CALL.busy ? 'disabled' : ''}>${ic('spark')} ${CALL.busy ? 'Reading' : 'Notes and a message with Ember AI'}</button>`;
  const list = (h, xs) => (xs.length ? `<b>${h}</b><ul>${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
  return `<div class="call-ai" id="callAiOut"><p class="call-small">Drafted by Ember AI · not sent</p>
    ${list('Notes', a.notes)}${list('You said you would', a.coach)}${list(esc(first) + ' agreed to', a.client)}
    ${a.message ? `<b>A message to send</b><p id="callAiMsg">${esc(a.message)}</p>` : ''}
    <div class="call-row"><button class="call-btn quiet" data-act="callAiNote" id="callAiNote">Add the notes to your notes on ${esc(first)}</button>${a.message ? `<button class="call-btn quiet" data-act="callAiMsg" id="callAiWrite">Put the message in your chat</button>` : ''}</div></div>`;
}
/** what the client's coach record is, for a client's booked call */
function callClientRec() {
  const slot = (SL.list || []).find(x => x.id === CALL.ref),
    c = slot ? clientList().find(x => x.link === slot.link_id) : null;
  return c || (callStand() ? clientList().find(x => x.kind !== 'me') : null);
}
const callCut = t => String(t || '').slice(-60000);
A.callAi = async () => {
  const e = CALL.end;
  if (!e || !e.text || CALL.busy || !AI.sample) return;
  CALL.busy = 'ai';
  callEndDraw();
  try {
    const r = await AI.sample.json(
      ['call_recap', { first: String(e.info.other || 'them').slice(0, 40), transcript: callCut(e.text) }],
      { cache: false },
    );
    const arr = (x, n) =>
      (Array.isArray(x) ? x : [])
        .filter(s => typeof s === 'string' && s.trim())
        .map(s => s.trim().slice(0, 300))
        .slice(0, n);
    if (!r || typeof r !== 'object') throw { code: 'bad_reply' };
    e.ai = {
      notes: arr(r.notes, 8),
      coach: arr(r.coach, 5),
      client: arr(r.client, 3),
      message: typeof r.message === 'string' ? r.message.trim().slice(0, 900) : '',
    };
  } catch (err) {
    if (!err || err.code !== 'ai_declined') toast(aiError(err));
  }
  CALL.busy = '';
  callEndDraw();
};
A.callAiNote = () => {
  const e = CALL.end,
    c = callClientRec();
  if (!e || !e.ai || !c) return toast('Open the client to add notes.');
  const rec = (CO.clients[c.id] = CO.clients[c.id] || {});
  rec.notes = rec.notes || [];
  rec.notes.unshift({
    t: 'From our call: ' + e.ai.notes.concat(e.ai.coach.map(x => 'I will ' + x)).join('\n'),
    d: today(),
  });
  saveCO();
  toast('Added to your notes on ' + (e.info.other || 'them') + '.', 'good');
};
A.callAiMsg = () => {
  const e = CALL.end,
    c = callClientRec();
  if (!e || !e.ai || !e.ai.message || !c) return;
  const words = e.ai.message;
  A.callDone();
  A.chat({ id: c.id });
  setTimeout(() => {
    const t = $('#chT');
    if (t) {
      t.value = words;
      t.focus();
    }
  }, 60);
};
/* a Sales call: the call screen's own "Notes from a transcript", with the words in it and the yes already given */
A.callAiSales = () => {
  const e = CALL.end;
  if (!e || !e.text || !SLX.call) return;
  const words = callCut(e.text);
  A.callDone();
  A.slAiTr();
  if (SLA.tr) {
    SLA.tr.text = words;
    SLA.tr.ok = true;
    slAiTrDraw();
  }
};
A.callDone = async () => {
  const e = CALL.end;
  if (e && e.keep && e.text) {
    try {
      await callRpc('ember_call_keep', {
        p_id: e.info.id,
        p_words: e.text,
        p_title: (CALL.kind === 'sales' ? 'Sales call' : 'Call') + ' with ' + (e.info.other || ''),
      });
      CALL.words = null;
      toast('The words are kept.', 'good');
    } catch (err) {
      return toast(
        err && err.code === 'no_consent'
          ? 'One of you took back the yes, so they cannot be kept.'
          : 'They could not be kept. Try again.',
      );
    }
  }
  callClose();
};

/* ---------- words kept: on a lead's page, a client's Notes, and the client's own Coach space ---------- */
const CALLW = {};
function callWordsLoad(key, args) {
  if (CALLW[key] && (CALLW[key].busy || Date.now() - CALLW[key].at < 60000)) return;
  CALLW[key] = Object.assign(CALLW[key] || { list: null }, { busy: true, at: Date.now() });
  callRpc('ember_call_words_list', args)
    .then(r => (CALLW[key].list = Array.isArray(r) ? r : []))
    .catch(() => (CALLW[key].list = CALLW[key].list || []))
    .finally(() => {
      CALLW[key].busy = false;
      const box = document.getElementById('callW-' + key.replace(/[^\w-]/g, ''));
      if (box) box.outerHTML = callWordsHtml(key, box.dataset.who || '');
    });
}
/** the card itself; nothing is drawn while there is nothing kept */
function callWordsHtml(key, who) {
  const w = CALLW[key],
    id = 'callW-' + key.replace(/[^\w-]/g, '');
  if (!w || !w.list || !w.list.length) return `<div id="${id}" data-who="${esc(who)}" hidden></div>`;
  return `<section class="card stack" id="${id}" data-who="${esc(who)}"><h2>${who === 'me' ? 'Calls your coach kept the words of' : 'Calls written down'}</h2>${w.list
    .map(
      x =>
        `<details class="call-kept"><summary><b>${esc(x.title || 'Call')}</b> <span class="tiny muted">${esc(longDate(String(x.at).slice(0, 10)))}</span></summary><div class="call-lines">${String(
          x.words,
        )
          .split('\n')
          .map(l => `<p>${esc(l)}</p>`)
          .join(
            '',
          )}</div><button class="link small" data-act="callWordsDrop" data-id="${esc(x.id)}" data-key="${esc(key)}">Remove these words</button></details>`,
    )
    .join(
      '',
    )}<p class="tiny muted">${who === 'me' ? 'Written down only because you both agreed on the call. Removing them removes them for your coach too.' : 'Written down only because you both agreed on the call.'}</p></section>`;
}
function callWordsCard(kind, ref) {
  if (!Store.durable || !ref) return '';
  const key = kind + ':' + ref;
  callWordsLoad(
    key,
    kind === 'lead'
      ? { p_lead: ref, p_client: null }
      : kind === 'client'
        ? { p_lead: null, p_client: ref }
        : { p_lead: null, p_client: null },
  );
  return callWordsHtml(key, kind === 'me' ? 'me' : '');
}
A.callWordsDrop = ({ id, key }) =>
  openSheet(
    `${sh('Remove these words?')}<div class="sheet-b"><p>The words of this call are removed for you and for the other side. This cannot be undone.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="callWordsDropGo" data-id="${esc(id)}" data-key="${esc(key)}" id="callWordsDropGo">Remove</button></div>`,
  );
A.callWordsDropGo = async ({ id, key }) => {
  closeSheet();
  try {
    await callRpc('ember_call_words_drop', { p_id: id });
  } catch (e) {
    return toast('They could not be removed. Try again.');
  }
  if (CALLW[key]) CALLW[key].list = (CALLW[key].list || []).filter(x => x.id !== id);
  const box = document.getElementById('callW-' + key.replace(/[^\w-]/g, ''));
  if (box) box.outerHTML = callWordsHtml(key, box.dataset.who || '');
  toast('Removed.');
};
