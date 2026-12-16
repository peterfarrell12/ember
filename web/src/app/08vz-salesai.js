/* Ember AI in Sales (round 4 of "Sales area: the build plan", approved by the owner 15 December 2026). Three
   things, each only on a press, each prepared for the person and never sent:
   - reply drafts on a lead's page (Reach them): three to copy or open a chat with, as a script is;
   - a long timeline summed up in a few lines, shown once and not kept;
   - notes from a pasted transcript on the call screen, after a tick that the lead agreed to the recording.
     The transcript is read once and never stored. On since 16 December 2026 (FEATURES.salesTranscript); the
     tick about the recording (SL_AI_WORDS.rec) is kept on the call.
   What is sent is built in salesai.js: a first name, the stage, a few facts and the timeline with every
   email, number, account name and link taken out; never an amount, never anything of a client's. Each task
   is marked business in ai-tasks.js, so the person is asked once before the first (aiBizConsent). The sample
   pipeline is never sent. */
const SLA = { busy: '', re: null, sum: null, tr: null };

/* offered where Ember AI can be reached, on a real pipeline */
const slAiOn = () => !!(AI && AI.sample) && !SLS.sample;
const slAiTrOn = () => slAiOn() && FEATURES.salesTranscript === true;
const slAiMe = () => String((CG.page && CG.page.name) || P.coachName || P.name || '').split(' ')[0] || 'the coach';
function slAiVars(l) {
  const one = SLS.one[l.id] || { events: [] },
    qs = qualOf(SLS.settings),
    a = l.qual || {};
  return {
    first: (l.first || 'them').slice(0, 40),
    facts:
      aiFacts(l, {
        stage: slStageOf(l).n,
        answers: qs.map(q => ({ q: q.q, a: a[q.id] == null ? '' : String(a[q.id]) })),
      }) || 'Nothing else is known.',
    timeline: aiTimeline(one.events, l, { stages: SLS.stages, me: slMe() }) || 'Nothing yet.',
  };
}
/* how many lines of a timeline say something: a summary is offered from six */
const slAiLines = one =>
  one ? one.events.filter(e => ['note', 'talk', 'applied', 'call_went', 'enquiry'].includes(e.kind)).length : 0;

/* ---------- reply drafts ---------- */
const slAiReachBtn = l =>
  slAiOn()
    ? `<button class="link" data-act="slAiReplies" data-id="${esc(l.id)}" id="slAiBtn" style="align-self:flex-start">${ic('spark')} Draft a reply with Ember AI</button>`
    : '';
A.slAiReplies = ({ id }) => {
  const l = slLead(id);
  if (!l || !slAiOn()) return;
  SLA.re = { id, ask: '', list: [], dropped: false };
  openSheet(`${sh('A reply to ' + esc(l.first || 'them'))}<div class="sheet-b stack" id="slAi"></div>`);
  slAiReDraw();
};
function slAiReDraw() {
  const box = $('#slAi'),
    re = SLA.re;
  if (!box || !re) return;
  const l = slLead(re.id);
  if (!l) return;
  const busy = SLA.busy === 're';
  box.innerHTML = `<label class="f">What should this message do? <span class="muted">Optional</span><input class="inp" id="slAiAsk" maxlength="200" value="${esc(re.ask)}" placeholder="Such as: get them back after a week of quiet"></label>
    <button class="btn ember" data-act="slAiReGo" id="slAiGo" ${busy ? 'disabled' : ''}>${ic('spark')} ${busy ? 'Drafting' : re.list.length ? 'Three more' : 'Draft three replies'}</button>
    <p class="tiny muted">${esc(SL_AI_WORDS.told)}</p>
    ${
      re.list.length
        ? `<div class="stack" id="slAiList">${re.list
            .map((x, i) => {
              const ways = openChat(l, x.t).filter(w => ['ig', 'wa', 'sms', 'email'].includes(w.ch));
              return `<div class="sl-sc sl-ai"><b>${esc(x.l)}</b><p class="sl-sc-t">${esc(x.t)}</p><div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn sm ghost" data-act="slAiCopy" data-i="${i}">${ic('copy')} Copy</button>${ways
                .map(
                  w =>
                    `<a class="btn sm ghost" href="${esc(w.href)}" target="_blank" rel="noopener noreferrer" data-act="slAiSend" data-i="${i}" data-ch="${w.ch}">${esc(w.label)}</a>`,
                )
                .join('')}</div></div>`;
            })
            .join(
              '',
            )}</div><p class="tiny muted">${esc(SL_AI_WORDS.replies)}${re.dropped ? ' ' + esc(SL_AI_WORDS.dropped) : ''}</p>`
        : ''
    }`;
}
A.slAiReGo = async () => {
  const re = SLA.re,
    l = re && slLead(re.id);
  if (!l || !slAiOn() || SLA.busy) return;
  re.ask = (($('#slAiAsk') || {}).value || '').trim();
  if (!SLS.one[l.id]) await slOneLoad(l.id);
  SLA.busy = 're';
  slAiReDraw();
  try {
    const res = await AI.sample.json(
        [
          'lead_replies',
          {
            ...slAiVars(l),
            ask: aiScrub(re.ask, l).slice(0, 200) || 'not said',
            coach: slAiMe(),
            tone: slOwner() ? coTone() || '' : '',
          },
        ],
        { cache: false },
      ),
      raw = res && Array.isArray(res.replies) ? res.replies.length : 0,
      list = aiReplies(res);
    if (!list.length) throw { code: 'bad_reply' };
    if (SLA.re === re) Object.assign(re, { list, dropped: list.length < Math.min(3, raw) });
  } catch (e) {
    if (!e || e.code !== 'ai_declined') toast(aiError(e));
  }
  SLA.busy = '';
  slAiReDraw();
};
const slAiWords = i => ((SLA.re && SLA.re.list[+i]) || { t: '' }).t;
A.slAiCopy = ({ i }) => copyText(slAiWords(i), 'Copied. Paste it into the chat.');
/* opening a chat with a draft: as with a script, and the words wait in the box to be written down as said */
A.slAiSend = ({ i, ch }) => {
  const re = SLA.re;
  if (!re) return;
  if (ch === 'ig') copyText(slAiWords(i), 'Copied. Paste it into Instagram.');
  SLS.went = { id: re.id, ch, at: Date.now() };
  SLO.ch = ch;
  SLO.dir = 'us';
  SLO.tab = 'talk';
  SLO.words = slAiWords(i);
  closeAll();
  render();
};

/* ---------- a long timeline, summed up ---------- */
const slAiSumBtn = (l, one) =>
  slAiOn() && slAiLines(one) >= 6
    ? `<button class="btn sm ghost" data-act="slAiSum" data-id="${esc(l.id)}" id="slAiSumBtn" ${SLA.busy === 'sum' ? 'disabled' : ''}>${ic('spark')} ${SLA.busy === 'sum' ? 'Reading' : 'Sum it up'}</button>`
    : '';
function slAiSumHtml(l) {
  const s = SLA.sum;
  if (!s || s.id !== l.id) return '';
  return `<div class="sl-ai-sum" id="slAiSum"><div class="between"><b>Where things stand</b><button class="icon-btn" data-act="slAiSumX" aria-label="Put the summary away">${ic('x')}</button></div><ul>${s.lines.map(x => `<li>${esc(x)}</li>`).join('')}</ul>${s.next ? `<p class="small"><b>Next:</b> ${esc(s.next)}</p>` : ''}<p class="tiny muted">${esc(SL_AI_WORDS.summary)}</p></div>`;
}
A.slAiSum = async ({ id }) => {
  const l = slLead(id);
  if (!l || !slAiOn() || SLA.busy) return;
  SLA.busy = 'sum';
  render();
  try {
    const s = aiSummary(await AI.sample.json(['lead_summary', slAiVars(l)], { cache: false }));
    if (!s) throw { code: 'bad_reply' };
    SLA.sum = { id, ...s };
  } catch (e) {
    if (!e || e.code !== 'ai_declined') toast(aiError(e));
  }
  SLA.busy = '';
  render();
};
A.slAiSumX = () => {
  SLA.sum = null;
  render();
};

/* ---------- notes from a pasted transcript, on the call screen ---------- */
const slAiTrBtn = c =>
  slAiTrOn() && c && !c.cancelledAt
    ? `<button class="link" data-act="slAiTr" id="slAiTrBtn" style="align-self:flex-start">${ic('spark')} Notes from a transcript</button>`
    : '';
A.slAiTr = () => {
  if (!SLX.call || !slAiTrOn()) return;
  SLA.tr = { ok: false, text: '', out: null, cut: false };
  openSheet(`${sh('Notes from a transcript')}<div class="sheet-b stack" id="slAiTr"></div>`);
  slAiTrDraw();
};
function slAiTrDraw() {
  const box = $('#slAiTr'),
    tr = SLA.tr;
  if (!box || !tr) return;
  const busy = SLA.busy === 'tr';
  if (tr.out) {
    box.innerHTML = `<p class="small muted">${esc(SL_AI_WORDS.notes)}${tr.cut ? ' ' + esc(SL_AI_WORDS.cut) : ''}</p>
      <textarea class="inp" id="slAiTrOut" rows="9" maxlength="3600" aria-label="The drafted notes">${esc(tr.out.notes)}</textarea>
      ${tr.out.obj.length ? `<p class="small">In the way: ${tr.out.obj.map(k => esc(slObjWords(k))).join(', ')}</p>` : ''}
      <button class="btn ember" data-act="slAiTrKeep" id="slAiTrKeep">Add to your notes</button><button class="btn ghost" data-act="close">Leave them</button>
      <p class="tiny muted">The transcript was not kept.</p>`;
    return;
  }
  box.innerHTML = `<p class="small muted">${esc(SL_AI_WORDS.paste)}</p>
    <textarea class="inp" id="slAiTrT" rows="9" aria-label="The transcript" data-on="slAiTrT" placeholder="Paste it here" ${busy ? 'disabled' : ''}>${esc(tr.text)}</textarea>
    <label class="row small" style="gap:8px;align-items:flex-start"><input type="checkbox" id="slAiTrOk" data-on="slAiTrOk" ${tr.ok ? 'checked' : ''} ${busy ? 'disabled' : ''}><span>${esc(SL_AI_WORDS.rec)}</span></label>
    <button class="btn ember" data-act="slAiTrGo" id="slAiTrGo" ${busy ? 'disabled' : ''}>${ic('spark')} ${busy ? 'Reading' : 'Draft the notes'}</button>
    <p class="tiny muted">Keep health details out of sales notes: Ember AI is told to leave them out too.</p>`;
}
I.slAiTrT = el => {
  if (SLA.tr) SLA.tr.text = el.value;
};
I.slAiTrOk = el => {
  if (SLA.tr) SLA.tr.ok = !!el.checked;
};
A.slAiTrGo = async () => {
  const tr = SLA.tr,
    c = SLX.call;
  if (!tr || !c || !slAiTrOn() || SLA.busy) return;
  const cut = transcriptCut(tr.text),
    l = slLead(c.lead) || {};
  if (!tr.ok) return toast('Tick that they agreed to the recording first.');
  if (!cut.ok) return toast('Paste the transcript of the call first.');
  SLA.busy = 'tr';
  slAiTrDraw();
  try {
    const out = aiCallNotes(
      await AI.sample.json(
        [
          'call_notes',
          {
            first: (l.first || 'them').slice(0, 40),
            objections: SL_OBJ.filter(x => x[0] !== 'other')
              .map(x => x[0] + ' (' + x[1].toLowerCase() + ')')
              .join(', '),
            transcript: cut.t,
          },
        ],
        { cache: false },
      ),
      l,
    );
    if (!out) throw { code: 'bad_reply' };
    // the transcript goes from memory the moment there are notes
    if (SLA.tr === tr) Object.assign(tr, { out, cut: cut.cut, text: '' });
  } catch (e) {
    if (!e || e.code !== 'ai_declined') toast(aiError(e));
  }
  SLA.busy = '';
  slAiTrDraw();
};
A.slAiTrKeep = () => {
  const tr = SLA.tr,
    c = SLX.call;
  if (!tr || !tr.out || !c) return;
  const words = (($('#slAiTrOut') || {}).value || tr.out.notes).trim();
  c.notes = ((c.notes ? c.notes.replace(/\s*$/, '\n\n') : '') + words).slice(0, 6000);
  c.obj = [...new Set([...(c.obj || []), ...tr.out.obj])].slice(0, 8);
  // the tick about the recording is kept on the call, with its wording's version
  c.recok = SL_AI_WORDS.recV;
  SLA.tr = null;
  closeSheet();
  slxCallDraw();
  slxNoteSoon();
};
