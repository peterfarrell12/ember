/* ---------- the assistant: talk or type; it asks what it needs, shows what it will save, then the app does it ---------- */
let AS = null,
  TTS;
const AS_LOG = [];
async function ttsGet() {
  if (TTS === undefined) {
    try {
      TTS = (window.claude && (await window.claude.use('tts'))) || null;
    } catch (e) {
      TTS = null;
    }
  }
  return TTS;
}
const synthOk = () => {
  try {
    return 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function';
  } catch (e) {
    return false;
  }
};
const asVoiceOut = () => !!TTS || synthOk();
async function asSpeak(text) {
  if (!AS || P.asMute || !text) return false;
  const t = await ttsGet();
  const done = () => {
    if (AS) {
      AS.speaking = false;
      asMic();
    }
  };
  if (t) {
    try {
      AS.speaking = true;
      asMic();
      await t.speak(String(text).slice(0, 1900));
      return true;
    } catch (e) {
      if (e && e.code === 'not_granted') TTS = null;
      return false;
    } finally {
      done();
    }
  }
  if (!synthOk()) return false;
  return new Promise(res => {
    try {
      const u = new SpeechSynthesisUtterance(String(text));
      u.lang = 'en-IE';
      u.rate = 1.05;
      u.onend = () => {
        done();
        res(true);
      };
      u.onerror = () => {
        done();
        res(false);
      };
      AS.speaking = true;
      asMic();
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
      setTimeout(() => {
        done();
        res(false);
      }, 25000);
    } catch (e) {
      done();
      res(false);
    }
  });
}
function asHush() {
  try {
    if (TTS) TTS.stop();
    else if (synthOk()) speechSynthesis.cancel();
  } catch (e) {}
  if (AS) AS.speaking = false;
}

const asNew = ov => ({
  pend: null,
  busy: false,
  listening: false,
  speaking: false,
  buf: '',
  timer: 0,
  chips: [],
  voice: false,
  after: null,
  ov,
  vo: null,
  bye: 0,
  xp0: null,
});
A.assistant = async () => {
  if (AS) return;
  if (!AI.sample)
    return toast(
      AI.ready
        ? 'The assistant needs Ember AI, which is not available in this view.'
        : 'Still connecting. Try again in a moment.',
    );
  AS = asNew(false);
  if (S.date !== today()) {
    try {
      await loadDay(today());
      S.date = today();
      render();
    } catch (e) {
      AS = null;
      return;
    }
  }
  openSheet(
    `<div class="sheet-h"><div class="grow"><h3>Ember AI</h3><div class="tiny muted" id="asSub">Say what you ate, ask how the day is going, or have it move a session.</div></div><button class="icon-btn hide" id="asSpk" data-act="asMute" aria-label="Spoken replies"></button><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
    <div class="sheet-b chat" id="asBody"></div>
    <div class="chat-f"><div class="also ch-q" id="asChips"></div><div class="as-live hide" id="asLive"></div>
      <div class="row" style="align-items:flex-end;gap:8px">${AI.dict ? `<button class="mic as-mic" id="asMic" data-act="asMic" aria-label="Talk">${ic('mic')}</button>` : ''}<textarea class="inp" id="asT" aria-label="Message to Ember AI" rows="1" placeholder="${AI.dict ? 'Or type it' : 'Type, or use the microphone key on your keyboard'}" autocapitalize="sentences"></textarea><button class="btn sm ember" data-act="asGo" aria-label="Send">${ic('send')}</button></div></div>`,
    true,
  );
  sheets[sheets.length - 1]._onClose = () => {
    const a = AS;
    AS = null;
    clearTimeout(a.timer);
    clearTimeout(a.ring);
    if (a.listening && AI.dict) {
      a.stopping = true;
      AI.dict.stop().catch(() => {});
    }
    try {
      if (TTS) TTS.stop();
      else if (synthOk()) speechSynthesis.cancel();
    } catch (e) {}
    render();
  };
  if (!AS_LOG.length) {
    AS_LOG.push({
      r: 'a',
      t: 'What can I do for you? Tell me what you ate and I will work it out, asking if I need more.',
    });
    AS.chips = ['I had a fry this morning', 'How am I doing today?', 'What is my next session?'];
  }
  renderAs();
  ttsGet().then(asSpkBtn);
  loadDB('gen');
  loadDB('br');
  loadGym();
};
function asSpkBtn() {
  const b = $('#asSpk');
  if (!b || !AS) return;
  b.classList.toggle('hide', !asVoiceOut());
  b.innerHTML = ic(P.asMute ? 'x' : 'pulse');
  b.title = P.asMute ? 'Spoken replies are off' : 'Spoken replies are on';
  b.classList.toggle('solid', !P.asMute);
  const s = $('#asSub');
  if (s && !asVoiceOut()) s.textContent = 'Replies show as text here. Spoken replies are not available in this view.';
}
A.asMute = () => {
  P.asMute = !P.asMute;
  saveProfile();
  if (P.asMute) asHush();
  asSpkBtn();
  toast(P.asMute ? 'Spoken replies off' : 'Spoken replies on');
};
function asMic() {
  const b = $('#asMic');
  if (!b || !AS) return;
  b.classList.toggle('on', AS.listening);
  b.innerHTML = ic(AS.speaking ? 'x' : 'mic');
  b.setAttribute('aria-label', AS.speaking ? 'Stop talking' : AS.listening ? 'Stop listening' : 'Talk');
  const l = $('#asLive');
  if (l) {
    l.classList.toggle('hide', !AS.listening);
    if (AS.listening && !l.textContent) {
      l.textContent = !AS.ov
        ? 'Listening…'
        : AS.pend
          ? 'Say yes or no.'
          : AS.vo && AS.vo.say
            ? (AS.chips || []).length
              ? 'Pick one, or say it.'
              : 'Go ahead.'
            : 'Say what you had, or ask a question.';
      l.classList.add('ph');
    }
  }
  if (AS.ov) voStatus();
}
A.asMic = () => {
  if (AS && AS.skipTap) {
    AS.skipTap = false; // the press already started listening: this click is the end of that press
    return;
  }
  asListen(false);
};
/* Hold to talk: press the microphone, talk, and let go to send it. A quick tap starts listening as before and a
   second tap finishes. */
document.addEventListener('pointerdown', e => {
  const b = e.target && e.target.closest ? e.target.closest('#asMic') : null;
  if (!b || !AS || !AI.dict || AS.listening || AS.busy || AS.speaking) return;
  AS.press = Date.now();
  AS.skipTap = true;
  asListen(false);
});
const asLetGo = () => {
  if (!AS || !AS.press) return;
  const held = Date.now() - AS.press;
  AS.press = 0;
  if (held >= 450 && AS.listening) {
    AS.byHand = true;
    asStopListening();
  }
};
document.addEventListener('pointerup', asLetGo);
document.addEventListener('pointercancel', asLetGo);
/* auto: the app is opening the microphone itself, to hear the answer to a question it has just asked.
   Phones only allow that straight after a tap, so when it is refused nothing is made of it: the question
   and its answers stay on screen and the microphone waits to be tapped. */
function asListen(auto) {
  if (!AS || !AI.dict) return;
  if (AS.speaking) return (asHush(), asMic());
  if (AS.listening) {
    AS.byHand = true; // stopped by the person: say nothing about not hearing anything
    return void asStopListening();
  }
  if (AS.busy) return;
  AS.buf = AS.part = '';
  AS.byHand = false;
  AS.stopping = false;
  AS.restarts = 0;
  const l = $('#asLive');
  if (l) l.textContent = '';
  if (AS.ov) {
    clearTimeout(AS.bye);
    if (AS.vo && (AS.vo.ok.length || AS.vo.hint)) AS.vo = null;
    renderVo();
  }
  // listening carries on through pauses until the person taps to finish or lets go (voicelog.js); only a long
  // quiet ends it by itself
  AI.dict.start().catch(e => {
    if (auto) return; // see above
    if (e && e.code === 'not_granted') {
      AI.dict = null;
      const b = $('#asMic');
      if (b) b.remove();
      const ov = AS && AS.ov;
      voEnd();
      toast('Dictation is off for this page. Type, or use the microphone key on your keyboard.');
      if (ov) A.assistant();
    } else if (AS && AS.ov) {
      AS.vo = {
        ok: [],
        bad: [],
        say: 'The microphone did not start. Tap it to try again, or open the chat to type.',
        hint: true,
      };
      renderVo();
    } else toast('Dictation did not start. Try again.');
  });
}
/* called from the shared dictation listeners */
function asDict(kind, v) {
  if (!AS) return;
  const l = $('#asLive');
  if (kind === 'state') {
    const on = v === 'listening';
    if (!on && AS.listening && !AS.stopping && asHeard() && (AS.restarts || 0) < 6) {
      // the browser or phone stopped by itself at a pause, mid-thought: carry on listening, keeping what was heard
      AS.restarts = (AS.restarts || 0) + 1;
      AS.buf = asHeard();
      AS.part = '';
      AI.dict.start().catch(() => {
        if (!AS) return;
        AS.stopping = true;
        asDict('state', 'idle');
      });
      return;
    }
    AS.listening = on;
    asMic();
    if (!AS.listening) {
      clearTimeout(AS.timer);
      clearTimeout(AS.ring);
      // some browsers never mark the words as final: what was heard last still counts
      const t = asHeard();
      AS.buf = AS.part = '';
      if (t) {
        AS.voice = true;
        asSend(t);
      } else if (AS.ov && !AS.busy && !AS.pend && (!AS.vo || AS.vo.hint)) {
        AS.vo = {
          ok: [],
          bad: [],
          say: AS.byHand
            ? 'Tap the microphone when you are ready to talk.'
            : 'Nothing heard. Tap the microphone and try again.',
          hint: true,
        };
        renderVo();
        AS.bye = setTimeout(voEnd, 12000);
      } else if (AS.ov) renderVo();
    }
    return;
  }
  if (!AS.listening) return;
  if (l && v) l.classList.remove('ph');
  // only a long quiet after the last thing heard ends the listening by itself, longer when the words so far stop
  // mid-sentence (voicelog.js); a ring closes in on the microphone for the last moment before it does
  const quiet = () => {
    clearTimeout(AS.timer);
    clearTimeout(AS.ring);
    const ms = quietFor(asHeard()),
      b = $('#asMic');
    if (b) b.classList.remove('ending');
    AS.ring = setTimeout(() => {
      const m = $('#asMic');
      if (m && AS && AS.listening) m.classList.add('ending');
    }, ms - 1500);
    AS.timer = setTimeout(() => {
      if (AS && AS.listening) asStopListening();
    }, ms);
  };
  if (kind === 'partial') {
    AS.part = v || '';
    if (l) l.textContent = (AS.buf + ' ' + (v || '')).trim() || 'Listening…';
    if (v) quiet();
    return;
  }
  if (v) {
    AS.buf = (AS.buf + ' ' + v).trim();
    AS.part = '';
    if (l) l.textContent = AS.buf;
    quiet();
  }
}
/* everything heard so far: the finished phrases and the one still being heard. Some browsers never mark the
   words as final, so what was heard last still counts */
function asHeard() {
  return (AS.buf + (AS.part && !AS.buf.endsWith(AS.part) ? ' ' + AS.part : '')).trim();
}
/* listening ends because the person or the long quiet said so, not because the engine paused */
function asStopListening() {
  if (!AS || !AI.dict) return;
  AS.stopping = true;
  clearTimeout(AS.timer);
  clearTimeout(AS.ring);
  AI.dict.stop().catch(() => {});
}
A.asGo = () => {
  const b = $('#asT'),
    t = (b.value || '').trim();
  if (!t) return;
  b.value = '';
  AS.voice = false;
  asSend(t);
};
A.asChip = (_, el) => {
  if (AS.listening && AI.dict) {
    AS.byHand = true;
    asStopListening();
  }
  AS.voice = false;
  asSend(el.textContent);
};
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && e.target.id === 'asT') {
    e.preventDefault();
    A.asGo();
  }
});

function renderAs() {
  if (AS && AS.ov) return renderVo();
  const b = $('#asBody');
  if (!b || !AS) return;
  const p = AS.pend;
  let card = '';
  if (p && p.kind === 'food') {
    const k = p.items.reduce((s, it) => s + (it.food.k * it.g) / 100, 0),
      pr = p.items.reduce((s, it) => s + (it.food.p * it.g) / 100, 0);
    card = `<div class="as-card"><div class="between"><b>Log to ${asMealWords(p)}?</b><span class="tn"><b>${fmt(k)}</b> kcal, ${r0(pr)} g protein</span></div>${p.items.map(it => `<div class="as-it"><span class="grow"><span class="ell" style="display:block;font-weight:600">${esc(it.food.n)}</span><span class="tiny muted row" style="gap:6px">${srcBadge(it.food.src)}${r0(it.g)} g${p.multi ? ' · ' + MEALS[asMealOf(it, p)] : ''}</span></span><b class="tn">${fmt((it.food.k * it.g) / 100)}</b></div>`).join('')}
      ${
        p.multi
          ? ''
          : `<div class="opts" style="margin-top:8px">${Object.entries(MEALS)
              .map(([m, n]) => `<button data-act="asMeal" data-v="${m}" aria-pressed="${p.meal === m}">${n}</button>`)
              .join('')}</div>`
      }
      <div class="row" style="margin-top:10px"><button class="btn sm ghost" data-act="asEdit">Change amounts</button><button class="btn sm ghost" data-act="asNo">Cancel</button><button class="btn sm ember" style="flex:1" data-act="asYes">Log it</button></div></div>`;
  } else if (p) {
    const q =
      p.kind === 'remove'
        ? 'Remove ' + p.names + ' (' + fmt(p.k) + ' kcal) from today?'
        : p.kind === 'msg'
          ? 'Send this to your coach?'
          : 'Change your daily targets to ' + fmt(p.k) + ' kcal' + (p.p ? ' and ' + p.p + ' g protein' : '') + '?';
    card = `<div class="as-card"><b>${esc(q)}</b>${p.kind === 'msg' ? `<p class="small" style="margin-top:6px">${esc(p.text)}</p>` : ''}<div class="row" style="margin-top:10px"><button class="btn sm ghost" data-act="asNo">Cancel</button><button class="btn sm ember" style="flex:1" data-act="asYes">${p.kind === 'remove' ? 'Remove' : p.kind === 'msg' ? 'Send' : 'Change'}</button></div></div>`;
  }
  b.innerHTML =
    AS_LOG.slice(-40)
      .map(m =>
        m.r === 'app'
          ? `<div class="as-note">${ic('check')}<span>${esc(m.t)}</span></div>`
          : `<div class="bub ${m.r === 'u' ? 'me' : ''}"><p>${esc(m.t)}</p></div>`,
      )
      .join('') +
    card +
    (AS.busy ? `<div class="bub as-dots" aria-label="Thinking"><i></i><i></i><i></i></div>` : '');
  $('#asChips').innerHTML = (p ? ['Yes, log it', 'No, cancel'] : AS.chips || [])
    .slice(0, 3)
    .map(c => `<button data-act="asChip">${esc(c)}</button>`)
    .join('');
  b.scrollTop = b.scrollHeight;
  asMic();
}
A.asYes = () => asConfirm(true);
A.asNo = () => asConfirm(false);
A.asMeal = ({ v }) => {
  if (AS.pend && AS.pend.kind === 'food') {
    AS.pend.meal = v;
    renderAs();
  }
};
A.asEdit = () => {
  const p = AS.pend;
  if (!p || p.kind !== 'food') return;
  openReview(p.items, {
    meal: p.meal,
    onDone: () => {
      p.items = REV.items.filter(it => it.g > 0);
      if (!p.items.length) AS.pend = null;
      renderAs();
    },
  });
};

async function asSend(text) {
  if (!AS || AS.busy || !text) return;
  AS.xp0 = P.xp;
  asHush();
  AS_LOG.push({ r: 'u', t: String(text).slice(0, 600) });
  if (
    AS.pend &&
    /^(yes|yeah|yep|yup|ok|okay|sure|go on|go ahead|log it|do it|save it|send it|correct|that'?s right|right|perfect|grand|spot on)\b/i.test(
      text,
    )
  )
    return asConfirm(true);
  if (AS.pend && (/^(no|nope|cancel|scrap|forget it|never ?mind|stop)\b/i.test(text) || undoAsked(text)))
    return asConfirm(false);
  // "scratch that" takes back what this conversation just logged, at once, with no call to Ember AI
  if (undoAsked(text)) return asUndoSaid();
  // "a pint of water" and nothing else is logged at once, with no call to Ember AI
  const ml = !AS.pend && waterAsked(text);
  if (ml) {
    AS.chips = [];
    return asHandle({ say: '', actions: [{ do: 'water', ml }] });
  }
  const at = AS_LOG.length - 1;
  AS.retry = null;
  AS.busy = true;
  AS.chips = [];
  renderAs();
  try {
    let r;
    try {
      r = await AI.sample.json(asPrompt(), { cache: false });
    } catch (e) {
      if (!e || e.code !== 'invalid_json') throw e;
      // not the expected shape. Plain words are taken as the reply; anything else is asked for once more.
      const words = String(e.text || '').trim();
      if (words && !/[{}[\]]/.test(words)) r = { say: words.slice(0, 400), actions: [], chips: [] };
      else {
        if (!AS) return;
        r = await AI.sample.json(asPrompt(), { cache: false });
      }
    }
    if (!AS) return;
    AS.busy = false;
    await asHandle(r || {});
  } catch (e) {
    if (!AS) return;
    AS.busy = false;
    AS_LOG.push({ r: 'a', t: aiError(e) });
    // what was said is kept, so it can be sent again with a tap rather than said again
    AS.retry = { text, at };
    if (AS.ov) AS.vo = { ok: [], bad: [aiError(e)], say: '', retry: true };
    else if (String(text).length <= 90) AS.chips = [text];
    renderAs();
  }
}
async function asUndoSaid() {
  const back = await asTakeBack();
  if (!AS) return;
  const note = back
    ? 'Taken back off today.'
    : 'There is nothing logged in this conversation to take back. You can remove a food from your diary.';
  AS_LOG.push({ r: 'app', t: note });
  AS.chips = [];
  if (AS.ov) {
    clearTimeout(AS.bye);
    AS.vo = { ok: [], bad: [], say: note, hint: true };
    renderVo();
    if (back) AS.bye = setTimeout(voEnd, 3500);
    return;
  }
  renderAs();
  await asSpeak(note);
}
/* Ember AI could not be reached: the same words again, with what failed left out of the conversation */
A.voRetry = () => {
  const r = AS && AS.retry;
  if (!r || AS.busy) return;
  AS.retry = null;
  AS_LOG.length = Math.max(0, r.at);
  AS.vo = null;
  asSend(r.text);
};
async function asHandle(r) {
  AS.turn = (AS.turn || 0) + 1;
  const say = String(r.say || '').slice(0, 700),
    acts = Array.isArray(r.actions) ? r.actions.slice(0, 5) : [];
  AS.chips = Array.isArray(r.chips) ? r.chips.map(c => String(c).slice(0, 90)) : [];
  if (acts.some(a => a && ['food', 'copy_meal', 'remove_food', 'message_coach', 'set_target'].includes(a.do)))
    AS.pend = null;
  if (say) AS_LOG.push({ r: 'a', t: say });
  // a correction of what was just logged ("no, three eggs"): the earlier log comes off before the right one goes on
  AS.fixed = false;
  if (acts.some(a => a && a.do === 'food' && a.replace)) AS.fixed = await asTakeBack();
  if (!AS) return;
  const notes = [],
    snap = AS.ov ? await voSnap(acts) : null;
  if (!AS) return;
  for (const a of acts) {
    try {
      const n = await asDo(a || {});
      if (n) notes.push(n);
    } catch (e) {
      notes.push('That did not work: ' + (a && a.do));
    }
    if (!AS) return;
  }
  if (AS.ov && AS.pend && AS.pend.kind === 'food') {
    notes.push(await asCommit(true));
    if (!AS) return;
    if (AS.last) AS.last.snap = snap;
  }
  notes.forEach(n => AS_LOG.push({ r: 'app', t: n }));
  if (AS.ov) return voAfter(say, notes, snap);
  renderAs();
  await asSpeak([say].concat(notes).join(' '));
  if (!AS) return;
  if (AS.after) {
    const fn = AS.after;
    AS.after = null;
    closeAll();
    return fn();
  }
  // the microphone opens again by itself only when Ember AI asked a question it needs answered; a card has its own buttons
  if (AS.voice && AI.dict && !AS.listening && !AS.busy && !AS.pend && /\?\s*$/.test(say)) asListen(true);
}
async function asConfirm(yes) {
  if (!AS.pend) return;
  if (AS.xp0 == null) AS.xp0 = P.xp;
  const note = await asCommit(yes);
  if (!AS) return;
  AS_LOG.push({ r: 'app', t: note });
  AS.chips = [];
  if (AS.ov) return voAfter('', [note], null);
  renderAs();
  await asSpeak(note);
}
/* the meal a food on a card goes to: its own when several meals were said at once, else the card's */
/* "Estimate", "Recalled" or "Web" for a figure that is not from a database or a label; empty otherwise */
const asEst = src => {
  const x = SRC[src];
  return x && x[1] === 'e' ? x[0] : '';
};
const asMealOf = (it, p) => (p.multi && MEALS[it.m] ? it.m : p.meal);
/* "breakfast", or "breakfast and lunch" */
function asMealWords(p) {
  const ms = Object.keys(MEALS).filter(m => p.items.some(it => asMealOf(it, p) === m));
  return (
    (p.date && p.date !== today() ? "yesterday's " : '') +
    (ms.length ? ms : [p.meal]).map(m => MEALS[m].toLowerCase()).join(' and ')
  );
}
/* does what the waiting card offered, or drops it; returns the line that says what happened */
async function asCommit(yes) {
  const p = AS.pend;
  AS.pend = null;
  let note = 'Cancelled. Nothing was saved.';
  if (yes && p.kind === 'food') {
    const es = p.items.map(it => ({ ...portion(it.food, it.g), m: asMealOf(it, p), u: r0(it.g) + ' g' }));
    p.items.forEach(it => {
      if (it.food.src !== 'AI') remember(it.food, it.g, 'g', asMealOf(it, p));
    });
    // yesterday's food goes on yesterday: logEntries writes to the day on screen, so that is yesterday for a moment
    const date = p.date || today(),
      back = date !== today();
    if (back) {
      await loadDay(date);
      S.date = date;
    }
    let ids;
    try {
      ids = await logEntries(es, 'say', { keep: true, quiet: true, at: p.at });
    } finally {
      if (back) {
        S.date = today();
        render();
      }
    }
    // each food with its amount, as said where Ember AI gave one ("4 eggs"), so it can be checked at a glance
    // and a figure Ember AI estimated or recalled says so, as it does everywhere else
    // and each opens the food on its day, to change the amount
    AS.names = p.items.map((it, i) => ({
      t: it.food.n + ' (' + (it.amount ? String(it.amount).slice(0, 30) : r0(it.g) + ' g') + ')',
      e: asEst(it.food.src),
      id: Array.isArray(ids) ? ids[i] || '' : '',
      d: date,
    }));
    // what this conversation logged last, so "actually, three eggs" can take it back and log the right thing
    AS.last = {
      date,
      ids: Array.isArray(ids) ? ids : [],
      what: (back ? '(yesterday) ' : '') + p.items.map(it => it.food.n + ' ' + r0(it.g) + ' g').join('; '),
      snap: null,
    };
    const l = leftNow();
    note =
      'Logged ' +
      es.length +
      (es.length === 1 ? ' item' : ' items') +
      (p.fix ? ' instead, ' : ', ') +
      fmt(es.reduce((s, e) => s + e.k, 0)) +
      ' kcal, to ' +
      asMealWords(p) +
      (back ? '.' : '. You have ' + fmt(l.k) + ' kcal and ' + l.p + ' g of protein left today.');
  } else if (yes && p.kind === 'remove') {
    const d = await loadDay(today());
    dropEntries(d, p.ids);
    commitDay(d);
    note = 'Removed ' + p.names + '.';
  } else if (yes && p.kind === 'msg') {
    P.thread = myThread()
      .concat([mkMsg('u', p.text)])
      .slice(-CHAT_MAX);
    P.seenC = Date.now();
    saveProfile();
    lastPub = 0;
    publishStatus();
    note = 'Sent to your coach.';
  } else if (yes && p.kind === 'target') {
    P.t.k = p.k;
    if (p.p) P.t.p = p.p;
    P.t.c = Math.max(50, Math.round((P.t.k - P.t.p * 4 - P.t.f * 9) / 4 / 5) * 5);
    saveProfile();
    render();
    note = 'Targets changed to ' + fmt(P.t.k) + ' kcal and ' + P.t.p + ' g protein.';
  }
  return note;
}
const asDate = v => (/^\d{4}-\d\d-\d\d$/.test(String(v || '')) ? v : '');
/* the day a food action goes on: today, or yesterday when it says so ("last night I had a curry") */
const asDay = a => (a && a.day === 'yesterday' ? addDays(today(), -1) : today());
/* foods to log, as one card; more than one meal said at once ("porridge for breakfast and a wrap for lunch")
   joins the card already waiting from this turn, each food to its own meal */
function asFoodCard(items, meal, a) {
  const was = AS.pend,
    date = asDay(a);
  items.forEach(it => (it.m = meal));
  if (was && was.kind === 'food' && was.turn === AS.turn) {
    if (was.date !== date) return 'Say what you had today and what you had yesterday one at a time.';
    was.items = was.items.concat(items);
    if (meal !== was.meal) was.multi = true;
    return '';
  }
  AS.pend = {
    kind: 'food',
    items,
    meal,
    date,
    at: date === today() ? asAt(a.time) : null,
    turn: AS.turn,
    ...(a.replace && AS.fixed ? { fix: true } : {}),
  };
  return '';
}
/* one requested action; returns a line telling Claude and the person what happened */
/* A time the assistant passes on ("10:00") as a moment today; null if it is not a time or has not happened
   yet, in which case now is used. Only today is ever logged to this way. */
function asAt(time) {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(time == null ? '' : time).trim());
  if (!m) return null;
  const d = new Date();
  d.setHours(+m[1], +m[2], 0, 0);
  return d.getTime() <= Date.now() ? d.getTime() : null;
}
async function asDo(a) {
  const tk = today(),
    d = await loadDay(tk);
  switch (a.do) {
    case 'food': {
      await ensureDB();
      const items = await matchAll(
        pastMark((Array.isArray(a.items) ? a.items : []).slice(0, 15), AS.past && AS.past.list),
      );
      if (!items.length) return 'No foods could be worked out from that.';
      return asFoodCard(items, MEALS[a.meal] ? a.meal : mealNow(), a);
    }
    case 'copy_meal': {
      // "same breakfast as yesterday": that day's foods for that meal, as they were logged, nothing guessed
      const from = copyFrom(asDate(a.from), tk),
        m = MEALS[a.meal] ? a.meal : '';
      if (!from) return 'Only a meal from the last 14 days can be logged again.';
      if (!m) return 'It was not clear which meal to log again.';
      const was = await loadDay(from),
        es = was.e.filter(e => e.m === m && e.g > 0 && !e.nog);
      if (!es.length) return 'Nothing was logged for ' + MEALS[m].toLowerCase() + ' on ' + niceDate(from) + '.';
      const items = es.slice(0, 15).map(e => ({ food: entryFood(e), g: e.g, amount: e.u || '' }));
      return asFoodCard(items, MEALS[a.to] ? a.to : m, a);
    }
    case 'save_meal': {
      // what was just logged, or today's foods in the meal named, or failing both the meal it is time for
      let es = MEALS[a.meal] ? d.e.filter(e => e.m === a.meal && e.g > 0) : await lastMultiEntries();
      if (!es.length) es = d.e.filter(e => e.m === mealNow() && e.g > 0);
      if (!es.length) return 'There is nothing logged to make a meal from yet.';
      const name =
          String(a.name || '')
            .trim()
            .slice(0, 60) || mealNameFor(es[0].m),
        r = { id: newId(), n: name, sv: 1, items: es.map(mealItemOf) };
      S.recipes[r.id] = clone(r);
      Store.put('recipes', r.id, r);
      checkAch();
      saveProfile();
      return (
        'Saved "' +
        name +
        '" as a meal with ' +
        es.length +
        (es.length === 1 ? ' food' : ' foods') +
        '. It is under Recipes when you add food.'
      );
    }
    case 'remove_food': {
      const q = String(a.match || '')
          .toLowerCase()
          .trim(),
        hits = d.e.filter(e => q && e.n.toLowerCase().includes(q) && (!MEALS[a.meal] || e.m === a.meal));
      if (!hits.length) return 'Nothing in today\'s diary matches "' + String(a.match || '') + '".';
      AS.pend = {
        kind: 'remove',
        ids: hits.map(e => e.id),
        names: hits.map(e => e.n).join(', '),
        k: hits.reduce((s, e) => s + e.k, 0),
      };
      return '';
    }
    case 'water': {
      const ml = clamp(r0(num(a.ml)), -3000, 3000);
      if (!ml) return '';
      await A.water({ n: ml });
      return (
        (ml > 0 ? 'Added ' : 'Took off ') +
        Math.abs(ml) +
        ' ml of water. ' +
        fmt(day().w) +
        ' of ' +
        fmt(P.t.w) +
        ' ml today.'
      );
    }
    case 'caffeine': {
      const dr = DRINK[a.drink] || DRINK.filter,
        s = drinkAsks(dr)
          ? {
              ...drinkDefault(dr),
              ...(MILKS[a.milk] ? { milk: a.milk } : {}),
              ...(a.ml != null ? { ml: clamp(r0(num(a.ml)), 0, 600) } : {}),
              su: clamp(r0(num(a.sugar)), 0, 4),
              zero: a.sugar_free ? 1 : 0,
              cal: a.with_calories !== false,
            }
          : null;
      if (s && s.milk !== 'none' && !(s.ml > 0)) s.ml = dr.ml || 30;
      const k = s ? drinkNut(dr, s).k : 0,
        at = asAt(a.time);
      await cafLog(dr, s, undefined, at);
      return (
        'Logged ' +
        dr.n +
        (at ? ' at ' + hm(at) : '') +
        ': ' +
        dr.mg +
        ' mg of caffeine' +
        (s && s.cal && k >= 5 ? ' and ' + k + ' kcal' : '') +
        '.'
      );
    }
    case 'weight': {
      const kg = r1(num(a.kg));
      if (kg < 25 || kg > 400) return 'That weight did not look right, so it was not saved.';
      const had = P.wts.some(w => w.d === tk);
      P.wts = P.wts
        .filter(w => w.d !== tk)
        .concat([{ d: tk, kg }])
        .sort((x, y) => (x.d < y.d ? -1 : 1));
      P.kg = P.wts[P.wts.length - 1].kg;
      if (!had) {
        P.st.weigh++;
        grant(10, 0, d, 'Weigh-in');
      }
      commitDay(d);
      return 'Weigh-in saved: ' + kg + ' kg.';
    }
    case 'exercise': {
      const nm = String(a.name || 'Exercise').slice(0, 40),
        lo = nm.toLowerCase(),
        sp =
          SPORTS.find(s => s[0].toLowerCase() === lo) ||
          SPORTS.find(s => lo.includes(s[0].split(',')[0].toLowerCase())),
        min = clamp(r0(num(a.minutes, 30)), 1, 600);
      const k =
          num(a.kcal) > 0
            ? r0(num(a.kcal))
            : xk(sp ? sp[1] : 5, a.effort === 'easy' ? 0.85 : a.effort === 'hard' ? 1.2 : 1, min),
        at = asAt(a.time),
        x = { id: newId(), n: sp ? sp[0] : nm, k, min, src: 'm', ...(at ? { at: hm(at) } : {}) };
      d.x.push(x);
      xlogAdd(d.date, x);
      commitDay(d);
      return 'Logged ' + x.n + (at ? ' at ' + hm(at) : '') + ': ' + min + ' minutes, about ' + k + ' kcal.';
    }
    case 'checkin': {
      const v = {
          h: clamp(num(a.sleep_hours, 7.5), 3, 10),
          q: clamp(r0(num(a.sleep_quality, 3)), 1, 5),
          so: clamp(r0(num(a.soreness, 2)), 1, 5),
          en: clamp(r0(num(a.energy, 3)), 1, 5),
          st: clamp(r0(num(a.stress, 2)), 1, 5),
        },
        first = !TR.ready[tk];
      const rec = (TR.ready[tk] = readyRec(v, {}, tk)),
        score = rec.score;
      saveTR();
      if (first) {
        P.st.ready = (P.st.ready || 0) + 1;
        grant(5, 0, d, 'Check-in');
      }
      commitDay(d);
      // a score moved by WHOOP's heart figures is not told to Ember AI (WHOOP's terms)
      if (rec.ws) return 'Recovery check-in saved. The score is under Fitness.';
      return 'Recovery check-in saved. Score ' + score + ': ' + readyBand(score)[0].toLowerCase() + '.';
    }
    case 'event': {
      const dt = asDate(a.date) || tk,
        e = {
          id: newId(),
          k: PLAN_KINDS[a.kind] && a.kind !== 'raceday' ? a.kind : 'other',
          t: String(a.title || '').slice(0, 60) || 'Event',
          tm: /^\d\d:\d\d$/.test(a.time || '') ? a.time : '',
          min: clamp(r0(num(a.minutes)), 0, 600),
        };
      if (a.weekly) {
        e.wd = wdOf(dt);
        e.from = dt;
        e.d = '';
      } else {
        e.wd = null;
        e.d = dt;
      }
      plan().ev.push(e);
      planSave();
      return (
        'Added ' +
        e.t +
        ' to your calendar, ' +
        (a.weekly ? 'every ' + WDL[e.wd] : shortDate(dt)) +
        (e.tm ? ' at ' + e.tm : '') +
        '.'
      );
    }
    case 'move_session': {
      const f = asDate(a.from),
        to = asDate(a.to);
      if (!f || !to || to < tk) return 'Those dates did not make sense, so nothing moved.';
      if (!trainPlanned(f)) return 'No session is planned on ' + shortDate(f) + '.';
      plan().moved[moveOrigin(f)] = to;
      planSave();
      return 'Moved the session from ' + shortDate(f) + ' to ' + shortDate(to) + '.';
    }
    case 'skip_session': {
      const f = asDate(a.date);
      if (!f || !trainPlanned(f)) return 'No session is planned on that day.';
      const pl = plan(),
        o = moveOrigin(f);
      delete pl.moved[o];
      pl.skip[o] = 1;
      planSave();
      return 'Skipped the session on ' + shortDate(f) + '. The ones after it move up.';
    }
    case 'start_session':
      if (!activeProg()) return 'There is no programme set, so there is no session to start.';
      AS.after = () => A.trainStart();
      return '';
    case 'message_coach': {
      if (!FEATURES.coach) return '';
      const t = String(a.text || '')
        .trim()
        .slice(0, 800);
      if (!t) return '';
      AS.pend = { kind: 'msg', text: t };
      return '';
    }
    case 'set_target': {
      const k = r0(num(a.kcal)),
        p = r0(num(a.protein));
      if (k < 1000 || k > 6000) return 'That calorie target did not look right.';
      AS.pend = { kind: 'target', k, p: p >= 30 && p <= 400 ? p : 0 };
      return '';
    }
    case 'book_class':
    case 'cancel_class': {
      if (!FEATURES.gym) return '';
      await loadGym();
      const dt = asDate(a.date) || tk,
        q = String(a.class || '').toLowerCase(),
        c = classesOn(dt)
          .filter(x => x.n.toLowerCase().includes(q) || q.includes(x.n.toLowerCase()))
          .sort((x, y) => (x.tm === a.time ? -1 : 0) - (y.tm === a.time ? -1 : 0))[0];
      if (!c) return 'There is no ' + (a.class || 'such') + ' class on ' + shortDate(dt) + '.';
      if (a.do === 'cancel_class') {
        const r = gCancel(dt, c, 'me');
        render();
        return r === 'none'
          ? 'You were not booked into ' + c.n + ' on ' + shortDate(dt) + '.'
          : 'Cancelled ' +
              c.n +
              ' on ' +
              shortDate(dt) +
              (r === 'late' ? '. It was a late cancellation, so it still comes off your pass.' : '.');
      }
      const r = gBook(dt, c, 'me');
      render();
      return r === 'in'
        ? 'Booked ' + c.n + ' on ' + shortDate(dt) + ' at ' + c.tm + '.'
        : r === 'wait'
          ? c.n + ' on ' + shortDate(dt) + ' is full. You are on the waitlist.'
          : r === 'nopass'
            ? 'Your class pass has run out, so it was not booked.'
            : 'You were already booked into ' + c.n + '.';
    }
    case 'open': {
      const s = a.screen,
        go =
          {
            calendar: () => A.cal({}),
            photos: () => A.photos(),
            caffeine: () => A.caf(),
            messages: () => (FEATURES.coach ? A.chat({}) : null),
          }[s] || (['today', 'train', 'nutrition', 'progress', 'quests'].includes(s) ? () => A.tab({ tab: s }) : null);
      if (go) AS.after = go;
      return '';
    }
  }
  return '';
}
function asPrompt() {
  AS.past = pastOffer(); // the person's own foods, by key; asDo reads the same list back
  const tk = today(),
    d = S.days[tk] || newDay(tk),
    t = totals(d),
    z = zone(d),
    now = new Date();
  const diary = Object.keys(MEALS)
    .map(
      m =>
        MEALS[m] +
        ': ' +
        (d.e
          .filter(e => e.m === m)
          .map(e => e.n + ' (' + (e.u || e.g + ' g') + ', ' + e.k + ' kcal, ' + r0(e.p) + ' g protein)')
          .join('; ') || 'nothing'),
    )
    .join('\n');
  const planL = Array.from({ length: 8 }, (_, i) => addDays(tk, i))
    .map(
      k =>
        k +
        ' ' +
        WD[wdOf(k)] +
        ': ' +
        (planFor(k)
          .filter(x => !x.skipped && x.type !== 'pkg' && x.id !== 'race') // a coach's package and a race are not sent to Ember AI
          .map(x => (x.tm ? x.tm + ' ' : '') + x.t + (x.done ? ' (done)' : ''))
          .join('; ') || 'nothing planned'),
    )
    .join('\n');
  const p = AS.pend,
    pend = !p
      ? 'none'
      : p.kind === 'food'
        ? 'a card offering to log to ' +
          MEALS[p.meal] +
          ': ' +
          p.items.map(it => it.food.n + ' ' + r0(it.g) + ' g').join('; ')
        : p.kind === 'remove'
          ? 'a card offering to remove ' + p.names
          : p.kind === 'msg'
            ? 'a card offering to send a message to the coach'
            : 'a card offering to change targets';
  return [
    'assistant_turn',
    {
      ...(AS.past.text ? { past: AS.past.text } : {}),
      ...(AS.last && AS.last.date === tk ? { last: AS.last.what } : {}),
      p0: FEATURES.gym
        ? `- {"do":"book_class","class": class name,"date":"YYYY-MM-DD","time":"HH:MM" optional} | {"do":"cancel_class","class","date"}: classes at their gym, from the timetable below.\n`
        : '',
      p1: FEATURES.coach
        ? `- {"do":"message_coach","text"} | {"do":"set_target","kcal","protein"}: each shows a card to confirm first.`
        : `- {"do":"set_target","kcal","protein"}: shows a card to confirm first.`,
      p2: FEATURES.coach ? '|"messages"' : '',
      tk,
      p4: WD[wdOf(tk)],
      p5: pad(now.getHours()),
      p6: pad(now.getMinutes()),
      p7: MEALS[mealNow()],
      p8: t.k,
      p9: z.b,
      lo: z.lo,
      hi: z.hi,
      p12: r0(z.b - t.k),
      p13: r0(t.p),
      p14: P.t.p,
      p15: r0(t.c),
      p16: P.t.c,
      p17: r0(t.f),
      p18: P.t.f,
      p19: d.w,
      p20: P.t.w,
      p21: cafOf(d).reduce((s, c) => s + c.mg, 0),
      p22: d.done ? 'closed' : 'open',
      diary,
      planL,
      p25:
        FEATURES.gym && G
          ? 'Gym timetable (' +
            G.name +
            '):\n' +
            Array.from({ length: 4 }, (_, i) => addDays(tk, i))
              .map(
                k =>
                  k +
                  ' ' +
                  WD[wdOf(k)] +
                  ': ' +
                  (classesOn(k)
                    .map(c => c.tm + ' ' + c.n + ' (' + Math.max(0, c.cap - gSess(k, c).in.length) + ' places left)')
                    .join('; ') || 'no classes'),
              )
              .join('\n') +
            '\n'
          : '',
      p26: myUnread() ? 'Unread messages from their coach: ' + myUnread() + '.\n' : '',
      p27: FEATURES.coach ? coachContext() : '',
      pend,
      p29: AS_LOG.slice(Math.max(AS.from || 0, AS_LOG.length - 16))
        .map(m => (m.r === 'u' ? 'Person: ' : m.r === 'a' ? 'You: ' : '[app] ') + m.t)
        .join('\n'),
    },
  ];
}
/* ---------- voice: the talk button opens a small panel over the screen you are on ----------
   It listens straight away and shows the words as they are heard. Something simple ("I just had an americano",
   "add 500 ml of water", "two eggs on toast") is logged at once and answered with a tick and an Undo. A question
   gets its answer in the panel. Anything longer can be carried into the chat, which keeps the conversation. */
const VO_OK =
  /^(Logged|Added|Took off|Weigh-in saved|Recovery check-in saved|Moved|Skipped|Booked|Cancelled (?!\.)|Removed|Targets changed|Sent)\b/;
A.voice = async o => {
  // say: words already said somewhere else (to Siri, kept by a widget), to be worked out as if just heard
  const say = o && typeof o.say === 'string' ? o.say.trim() : '';
  if (AS) return;
  if (!AI.sample || !AI.dict) {
    await A.assistant();
    if (say && AS) asSend(say);
    return;
  }
  AS = asNew(true);
  AS.from = AS_LOG.length; // what was said before the panel opened is not this conversation
  if (S.date !== today()) {
    try {
      await loadDay(today());
      S.date = today();
    } catch (e) {
      AS = null;
      return;
    }
  }
  const el = document.createElement('div');
  el.className = 'vo';
  el.id = 'vo';
  el.setAttribute('role', 'region');
  el.setAttribute('aria-label', 'Voice');
  el.innerHTML = `<div class="vo-main"><div class="vo-st" id="voSt"></div><div id="voOut" aria-live="polite"></div><div class="as-live vo-live hide" id="asLive" aria-live="polite"></div><div class="vo-acts" id="voActs"></div></div>
    <div class="vo-side"><button class="icon-btn" data-act="voClose" aria-label="Close voice">${ic('x')}</button><button class="mic as-mic" id="asMic" data-act="asMic" aria-label="Talk">${ic('mic')}</button></div>`;
  $('#app').appendChild(el);
  render();
  ttsGet();
  loadDB('gen');
  loadDB('br');
  loadGym();
  if (say) {
    AS.voice = true;
    asSend(say);
  } else A.asMic();
};
function voEnd() {
  const a = AS,
    el = $('#vo');
  if (el) el.remove();
  if (!a || !a.ov) return;
  AS = null;
  clearTimeout(a.timer);
  clearTimeout(a.ring);
  clearTimeout(a.bye);
  if (a.listening && AI.dict) {
    a.stopping = true;
    AI.dict.stop().catch(() => {});
  }
  try {
    if (TTS) TTS.stop();
    else if (synthOk()) speechSynthesis.cancel();
  } catch (e) {}
  asFab();
  flushCele();
}
A.voClose = () => voEnd();
/* carry on in the chat: the conversation so far, and any card that was waiting, come along */
A.voChat = async () => {
  const pend = AS && AS.ov ? AS.pend : null;
  voEnd();
  await A.assistant();
  if (AS && pend) {
    AS.pend = pend;
    renderAs();
  }
};
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && AS && AS.ov && !sheets.length) voEnd();
});
/* what today looked like before a spoken request, so a log made by voice can be undone in one tap */
async function voSnap(acts) {
  if (!acts.length || !acts.every(a => a && ['food', 'copy_meal', 'water', 'caffeine'].includes(a.do))) return null;
  // Undo puts back the one day it changed: yesterday only when every action was food for yesterday
  const days = new Set(acts.map(a => (a.do === 'food' ? asDay(a) : today())));
  if (days.size > 1) return null;
  const d = await loadDay([...days][0]);
  return {
    d: clone(d),
    xp: P.xp,
    gems: P.gems,
    lg: P.lg.xp,
    st: { logs: P.st.logs, say: P.st.say, quests: P.st.quests },
    cele: celeQ.length,
  };
}
/* today as it was before a spoken log, XP and all */
function voRestore(sn) {
  P.xp = sn.xp;
  P.gems = sn.gems;
  P.lg.xp = sn.lg;
  Object.assign(P.st, sn.st);
  celeQ.length = Math.min(celeQ.length, sn.cele);
  commitDay(sn.d);
}
/* takes what this conversation logged last back off today; true when it did */
async function asTakeBack() {
  const l = AS && AS.last;
  if (!l || (l.date !== today() && l.date !== addDays(today(), -1))) return false;
  AS.last = null;
  if (l.snap) voRestore(l.snap);
  else {
    const d = await loadDay(l.date);
    if (!dropEntries(d, l.ids)) return false;
    commitDay(d);
  }
  return true;
}
A.voUndo = async () => {
  const sn = AS && AS.vo && AS.vo.undo;
  if (!sn) return;
  clearTimeout(AS.bye);
  voRestore(sn);
  if (!AS) return;
  AS.last = null;
  AS_LOG.push({ r: 'app', t: 'Undone. That was taken back off today.' });
  AS.vo = { ok: [], bad: [], say: 'Undone. Nothing was added.', hint: true };
  renderVo();
  AS.bye = setTimeout(voEnd, 3500);
};
/* a food in what was logged opens on its day, to change the amount or the meal */
A.voItem = async ({ id, d }) => {
  if (!AS || !id) return;
  voEnd();
  const day = /^\d{4}-\d\d-\d\d$/.test(d || '') ? d : today();
  if (S.date !== day) {
    await loadDay(day);
    S.date = day;
    render();
  }
  A.editEntry({ id });
};
/* Misheard? Tap what was heard, put it right and do it again: what that log added comes off first. */
A.voFix = () => {
  if (!AS || !AS.ov || AS.busy) return;
  const said = AS_LOG.slice(AS.from || 0)
    .filter(m => m.r === 'u')
    .pop();
  if (!said) return;
  clearTimeout(AS.bye);
  if (AS.listening) {
    AS.byHand = true;
    asStopListening();
  }
  AS.fixing = true;
  $('#voOut').innerHTML =
    `<label class="small muted" for="voFixT">What you said</label><textarea class="inp vo-fixt" id="voFixT" rows="2" autocapitalize="sentences">${esc(said.t)}</textarea>`;
  $('#voActs').innerHTML =
    `<button class="btn sm ghost" data-act="voFixNo">Cancel</button><button class="btn sm ember" data-act="voRedo">${ic('spark')} Do it again</button>`;
  const t = $('#voFixT');
  if (t) {
    t.focus();
    t.setSelectionRange(t.value.length, t.value.length);
  }
};
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && e.target && e.target.id === 'voFixT') {
    e.preventDefault();
    A.voRedo();
  }
});
A.voFixNo = () => {
  if (!AS) return;
  AS.fixing = false;
  renderVo();
};
A.voRedo = async () => {
  const t = $('#voFixT'),
    text = ((t && t.value) || '').trim();
  if (!AS || !text) return;
  AS.fixing = false;
  // what the misheard words logged comes off today, then the corrected words go to Ember AI afresh
  const back = await asTakeBack();
  if (!AS) return;
  AS.vo = null;
  AS.voice = true;
  if (back) AS_LOG.push({ r: 'app', t: 'Taken back off today: it was misheard.' });
  asSend(text);
};
/* after a turn: a tick for what was done, the reply for a question, a card for what needs a yes */
async function voAfter(say, notes, snap) {
  if (AS.after) {
    const fn = AS.after;
    voEnd();
    return fn();
  }
  const ok = notes.filter(n => VO_OK.test(n)),
    bad = notes.filter(n => !VO_OK.test(n)),
    quick = ok.length > 0 && !bad.length && !AS.pend;
  AS.vo = {
    ok,
    bad,
    say: quick ? '' : say,
    undo: quick ? snap : null,
    xp: Math.max(0, P.xp - (AS.xp0 == null ? P.xp : AS.xp0)),
    names: quick && AS.names && AS.names.length ? AS.names : null,
  };
  AS.xp0 = AS.names = null;
  renderVo();
  if (quick) {
    try {
      if (navigator.vibrate) navigator.vibrate(12);
    } catch (e) {}
    AS.bye = setTimeout(voEnd, snap ? 7000 : 5000);
    return;
  }
  await asSpeak([say].concat(bad).join(' '));
  if (!AS) return;
  // the microphone opens again by itself only when Ember AI asked a question it needs answered; a card has its own buttons
  if (AS.voice && AI.dict && !AS.listening && !AS.busy && !AS.pend && /\?\s*$/.test(say)) asListen(true);
}
function renderVo() {
  const out = $('#voOut');
  if (!out || !AS || AS.fixing) return;
  const p = AS.pend,
    v = AS.vo || { ok: [], bad: [], say: '' };
  let h = '',
    acts = '';
  if (AS.busy) {
    const said = AS_LOG.filter(m => m.r === 'u').pop();
    h = `<p class="vo-heard">${esc(said ? said.t : '')}</p><div class="as-dots" aria-label="Thinking"><i></i><i></i><i></i></div>`;
  } else if (p) {
    const q =
      p.kind === 'remove'
        ? 'Remove ' + p.names + ' (' + fmt(p.k) + ' kcal) from today?'
        : p.kind === 'msg'
          ? 'Send this to your coach?'
          : 'Change your daily targets to ' + fmt(p.k) + ' kcal' + (p.p ? ' and ' + p.p + ' g protein' : '') + '?';
    h = `<p class="vo-say"><b>${esc(q)}</b></p>${p.kind === 'msg' ? `<p class="small">${esc(p.text)}</p>` : ''}`;
    acts = `<button class="btn sm ghost" data-act="asNo">Cancel</button><button class="btn sm ember" data-act="asYes">${p.kind === 'remove' ? 'Remove' : p.kind === 'msg' ? 'Send' : 'Change'}</button>`;
  } else if (v.ok.length) {
    const all = v.ok.join(' '),
      cut = all.search(/[.:] /),
      head = cut > 0 ? all.slice(0, cut) : all.replace(/\.$/, ''),
      rest = cut > 0 ? all.slice(cut + 2) : '';
    h = `<div class="vo-ok"><span class="vo-tick">${ic('check')}</span><span class="grow"><b>${esc(head)}</b>${v.names ? `<span class="small vo-names">${v.names.map(n => (n.id ? `<button class="vo-item" data-act="voItem" data-id="${esc(n.id)}" data-d="${esc(n.d)}" aria-label="Change ${esc(n.t)}">` : '<span>') + `${esc(n.t)}${n.e ? ` <span class="src e">${esc(n.e)}</span>` : ''}` + (n.id ? '</button>' : '</span>')).join('')}</span>` : ''}${rest ? `<span class="small muted">${esc(rest)}</span>` : ''}</span></div>`;
    acts =
      (v.undo ? `<button class="btn sm ghost" data-act="voUndo">${ic('undo')} Undo</button>` : '') +
      (v.names && v.names.length >= 2 && lastMulti
        ? `<button class="btn sm ghost" data-act="mealFromLast">${ic('book')} Save as a meal</button>`
        : '') +
      (v.xp ? `<span class="pill gold">${ic('bolt', 'fill')}+${v.xp} XP</span>` : '');
  } else if (v.say || v.bad.length) {
    // a question comes with its likely answers as choices: tap one, or say it
    const opts = v.hint ? [] : (AS.chips || []).slice(0, 4);
    h =
      `<p class="vo-say${v.hint ? ' muted' : ''}">${esc([v.say].concat(v.bad).filter(Boolean).join(' '))}</p>` +
      (opts.length
        ? `<div class="vo-opts">${opts.map(c => `<button class="vo-chip" data-act="asChip">${esc(c)}</button>`).join('')}</div>`
        : '');
    if (v.retry && AS.retry) acts = `<button class="btn sm ember" data-act="voRetry">${ic('spark')} Try again</button>`;
  }
  // what was heard stays in view above the answer, so a mishearing is plain to see
  if (!AS.busy && !v.hint && (v.ok.length || v.say || v.bad.length || p)) {
    const said = AS_LOG.slice(AS.from || 0)
      .filter(m => m.r === 'u')
      .pop();
    if (said && AS.voice)
      h =
        `<button class="vo-heard small" data-act="voFix" aria-label="Change what was heard">Heard: ${esc(said.t)}<span class="vo-fix">${ic('edit')} Fix</span></button>` +
        h;
  }
  out.innerHTML = h;
  $('#voActs').innerHTML = acts + `<button class="link vo-chat" data-act="voChat">Open chat</button>`;
  asMic();
}
/* the small line at the top of the panel: what it is doing right now */
function voStatus() {
  const st = $('#voSt');
  if (!st) return;
  const now = AS.listening ? 'Listening' : AS.busy ? 'Working it out' : AS.speaking ? 'Speaking' : '';
  if (st.dataset.now === now) return;
  st.dataset.now = now;
  st.innerHTML =
    (AS.listening ? `<span class="vo-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>` : '') +
    now +
    (AS.listening ? `<span class="vo-done">Tap to finish</span>` : '');
}
/* the talk button that sits above the tab bar */
function asFab() {
  const b = $('#asFab');
  if (b)
    b.classList.toggle(
      'hide',
      !(S.ready && P && P.onboarded && !isCoach() && !isGym() && AI.sample) || !!(AS && AS.ov),
    );
  msgFab(); // the chat button sits above this one, and gives way to the voice panel with it
}
document.addEventListener('aiready', asFab);
