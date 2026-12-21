/* ================= Ask Ember AI, and the Ember AI page (build thread 41, December 2026) =================
   Owner's approval, 15 December 2026, of "Ask Ember AI and the Ember AI page: the plan"
   (https://claude.ai/artifact/44mfLFLrfsiUPZNYV8bHGk), all five recommendations. The rules are in ask.js,
   aitrust.js and aimemory.js; the server's half in supabase/functions/_shared/ask.js and the `ai` function.

   One box, wherever a coach is: the words are sent to one place, worked out by rules with no request
   (askRoute), and one Enter is one request. A question about the client list or the pipeline is answered by
   a filter the app applies to what it already holds; a question about the client or lead who is open reads
   what their page reads; "how do I" is answered from Ember's own notes. Every answer says what it was worked
   from, in a line the app writes itself, and what can follow it is a fixed set of buttons: nothing is sent,
   saved or remembered until the coach presses one. The last five answers are kept while the app is open and
   never stored. The page (tab `ai`) is the box, the day's allowance, what waits for the coach, where Ember AI
   works and what it knows about them.

   For the agent threads: AI_CARDS takes a function that returns a card's HTML for the page (none are drawn
   until one is added), AI_TRAY one that returns rows for "Waiting for you" ({ icon, t, s, act, d }), and
   AI_ROUTES.figures one that answers a question about the business figures (given the entry, it fills
   x.a and x.src, or throws). */
const ASKA = { list: [], n: 0, at: null };
/** @type {Array<() => string>} */
const AI_CARDS = [];
/** @type {Array<() => Array<{ icon: string, t: string, s?: string, act: string, d?: Record<string, any> }>>} */
const AI_TRAY = [];
/** @type {Record<string, (x: any) => Promise<void>>} */
const AI_ROUTES = {};

const askOn = () => guided() && isCoach() && !DEMO && !LENS;
const askSales = () => typeof slOn === 'function' && slOn();
/* someone who only holds a seat in another coach's Sales: leads and help, never a client's task. The server
   decides this for itself (ai_seat_of); here it only keeps what cannot be used off the screen. */
const askSeat = () =>
  askSales() && !!SLS.role && SLS.role !== 'owner' && !clientList().some(c => c.kind !== 'me' && c.kind !== 'sample');
const askLeadNow = () => (askSales() && S.tab === 'biz' && SLS.open ? slLead(SLS.open) : null);
function askClientNow() {
  const id = $('#ccBody') && CC ? CC : S.tab === 'msgs' && coDesk() && MX.cid ? MX.cid : null,
    c = id ? getClient(id) : null;
  return c && c.kind !== 'me' ? c : null;
}
/* who is open, taken when the box is opened: the sheet covers the page, and the page must not move under it */
function askCtx() {
  const l = askLeadNow(),
    c = l ? null : askClientNow();
  return { cid: c ? c.id : '', lid: l ? l.id : '' };
}
const askWho = at => ({
  c: at && at.cid ? getClient(at.cid) : null,
  l: at && at.lid && askSales() ? slLead(at.lid) : null,
});

/* ---------- the suggestions under the box: made from counts the app already has ---------- */
function askCounts(at) {
  const { c, l } = askWho(at),
    seat = askSeat(),
    out = { seat, client: c ? c.name.split(' ')[0] : '', lead: l ? l.first : '' };
  if (!seat) {
    const rows = findRows().map(r => r.vals);
    out.notLogged = rows.filter(v => v.logged7 === 0).length;
    out.late = rows.filter(v => v.late).length;
    out.waiting = rows.filter(v => v.waiting).length;
    out.unread = rows.filter(v => v.unread).length;
  }
  if (askSales()) {
    if (SLS.home === undefined) slLoad();
    const now = Date.now(),
      f = SLS.leads.map(x => leadFacts(x, askLeadOpts(now)));
    out.dueLeads = f.filter(x => x.due).length;
    out.quietLeads = f.filter(x => x.quiet).length;
  }
  return out;
}
const askLeadOpts = now => ({ now, me: slMe(), today: today(), quiet: (l, n) => isQuiet(l, n, slQuietDays()) });

/* ---------- the box ---------- */
function askBoxHtml(at) {
  const { c, l } = askWho(at),
    who = l ? l.first : c ? c.name.split(' ')[0] : '',
    ph = who
      ? `Ask about ${who}, your ${askSeat() ? 'leads' : 'clients'}, or how to do something`
      : askSeat()
        ? 'Ask about your leads, or how to do something in Ember'
        : 'Ask about your clients' + (askSales() ? ', your pipeline' : '') + ', or how to do something',
    sug = askSuggest(askCounts(at));
  return `<div class="ask-box"><div class="ask-in"><input class="inp" id="askQ" maxlength="300" placeholder="${esc(ph)}" autocomplete="off" aria-label="Ask Ember AI" value="${esc(ASKA.t || '')}" data-on="askIn">${dictBtn('#askQ')}<button class="btn ember" data-act="askGo" id="askGoBtn">Ask</button></div>
    <div class="ask-sug" id="askSug">${sug.map(s => `<button class="chip" data-act="askGo" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>`;
}
I.askIn = el => (ASKA.t = el.value);

const askMark = k =>
  `<span class="src ${k === 'counted' ? 'v' : 'e'}" title="${esc(AI_MARKS[k][1])}">${AI_MARKS[k][0]}</span>`;
function askRowHtml(r) {
  const d = Object.entries(r.d || {})
    .map(([k, v]) => ` data-${k}="${esc(String(v))}"`)
    .join('');
  return `<button class="crow" data-act="${r.act}"${d}><span class="av sm">${esc(initials(r.t))}</span><span class="grow"><b>${esc(r.t)}</b>${r.sample ? ' <span class="pill">Sample</span>' : ''}<span class="small muted" style="display:block">${esc(r.s || '')}</span></span>${ic('chev-r')}</button>`;
}
function askCardHtml(x) {
  const head = `<p class="ask-q">${esc(x.q)}</p>`;
  if (x.busy)
    return `<article class="ask-a" data-id="${x.id}">${head}<div class="busy"><div class="spinner"></div>${esc(x.busy)}</div></article>`;
  if (x.err)
    return `<article class="ask-a err" data-id="${x.id}">${head}<p class="small ask-err">${esc(x.err)}</p>${x.again ? `<button class="link" data-act="askAgain" data-id="${x.id}">Try again</button>` : ''}</article>`;
  const follow = askFollow(x.kind, { reply: !!x.reply, matches: (x.rows || []).length })
    .filter(k => k !== 'open' || x.kind === 'clients' || x.open)
    .map(
      k =>
        `<button class="btn sm ghost" data-act="askDo" data-k="${k}" data-id="${x.id}">${k === 'open' && x.kind === 'clients' ? 'Message ' + (x.rows.length === 1 ? 'them' : 'these ' + x.rows.length) : ASK_FOLLOW[k]}</button>`,
    )
    .join('');
  return `<article class="ask-a" data-id="${x.id}">${head}
    ${x.words ? `<div class="between ask-w"><b>${esc(x.words)}</b>${askMark('counted')}</div>` : ''}
    ${x.a ? `<p class="ask-t">${esc(x.a)}</p>` : ''}
    ${x.reply ? `<div class="ask-r"><div class="between"><span class="tiny muted">${AI_DRAFTED} · not sent</span></div><p class="small" style="white-space:pre-wrap">${esc(x.reply)}</p></div>` : ''}
    ${x.cut ? `<p class="tiny muted">${esc(aiFailWords('cut', { part: 'the suggested message' }))}</p>` : ''}
    ${x.rows ? (x.rows.length ? `<div class="ask-rows">${x.rows.slice(0, 8).map(askRowHtml).join('')}${x.rows.length > 8 ? `<p class="tiny muted">And ${x.rows.length - 8} more.</p>` : ''}</div>` : `<p class="empty">Nobody matches.</p>`) : ''}
    ${x.mail ? `<a class="link small" href="mailto:hello@embertrain.com">Write to hello@embertrain.com</a>` : ''}
    ${follow ? `<div class="ask-f">${follow}</div>` : ''}
    ${x.src ? `<p class="tiny muted ask-src">${esc(x.src)}${x.ai ? ' ' + AI_CAN_BE_WRONG : ''}</p>` : ''}</article>`;
}
const askListHtml = () =>
  ASKA.list.length
    ? `<div class="ask-l" id="askList" aria-live="polite">${ASKA.list.slice().reverse().map(askCardHtml).join('')}<p class="tiny muted">The last five answers are kept while Ember is open. None is stored.</p></div>`
    : `<div class="ask-l" id="askList" aria-live="polite"></div>`;
function askDraw() {
  const el = $('#askList');
  if (el) el.outerHTML = askListHtml();
}

/* ---------- the sheet: Ask from anywhere (the command bar, the phone's button, a button on Command) ---------- */
A.askOpen = ({ q } = {}) => {
  if (!askOn()) return;
  if (!AI.sample) return toast('Asking needs Ember AI, which is not available in this view.');
  if (S.tab === 'ai' && !sheets.length) {
    const box = $('#askQ');
    if (q) return A.askGo({ q });
    return void (box && box.focus());
  }
  ASKA.at = askCtx();
  if (q) ASKA.t = '';
  const { c, l } = askWho(ASKA.at);
  openSheet(
    `${sh('Ask Ember AI')}<div class="sheet-b ask-sheet" id="askSheet">${l || c ? `<p class="tiny muted" id="askAbout">${esc(l ? leadName(l) : c.name)} is open, so a question about them reads their page.</p>` : ''}${askBoxHtml(ASKA.at)}${askListHtml()}<p class="tiny muted">Ember AI prepares and you send: nothing it writes goes anywhere by itself.${S.tab !== 'ai' && areaOn('ai') ? ` <button class="link" data-act="tab" data-tab="ai">Open the Ember AI page</button>` : ''}</p></div>`,
    true,
  );
  sheets[sheets.length - 1]._onClose = () => (ASKA.at = null);
  if (q) return A.askGo({ q });
  setTimeout(() => $('#askQ') && $('#askQ').focus(), 50);
};
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && /** @type {HTMLElement} */ (e.target).id === 'askQ') {
    e.preventDefault();
    A.askGo({});
  }
});

/* ---------- one Enter, one request ---------- */
A.askGo = async ({ q } = {}) => {
  const box = /** @type {HTMLInputElement} */ ($('#askQ')),
    text = String(q || (box && box.value) || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 300);
  if (text.length < 4) return void (box && box.focus());
  if (!AI.sample) return toast('Asking needs Ember AI, which is not available in this view.');
  if (!$('#askList')) return A.askOpen({ q: text });
  if (ASKA.list.some(x => x.busy)) return toast('One question at a time: the last one is still being answered.');
  if (AI.dict) AI.dict.stop().catch(() => {});
  const at = ASKA.at || (S.tab === 'ai' ? { cid: '', lid: '' } : askCtx()),
    { c, l } = askWho(at),
    route = askRoute(text, {
      client: c ? c.name : '',
      lead: l ? l.first : '',
      sales: askSales(),
      seat: askSeat(),
    }),
    x = { id: ++ASKA.n, q: text, kind: route.to, cid: c ? c.id : '', lid: l ? l.id : '' };
  ASKA.list = ASKA.list.slice(-4).concat([x]);
  ASKA.t = '';
  if (box) box.value = '';
  await askRun(x);
};
A.askAgain = ({ id }) => {
  const x = ASKA.list.find(y => y.id === +id);
  if (!x || ASKA.list.some(y => y.busy)) return;
  delete x.err;
  delete x.again;
  askRun(x);
};
const ASK_BUSY = {
  help: 'Looking in Ember’s notes',
  client: 'Reading what they share',
  lead: 'Reading their page',
  clients: 'Working out what to look for',
  leads: 'Working out what to look for',
  figures: 'Reading your figures',
};
async function askRun(x) {
  const c = x.cid ? getClient(x.cid) : null,
    l = x.lid && askSales() ? slLead(x.lid) : null;
  // answered here, with no request
  if (x.kind === 'none' || x.kind === 'open' || (x.kind === 'figures' && !AI_ROUTES.figures)) {
    x.a =
      x.kind === 'open'
        ? ASK_OPEN_FIRST
        : x.kind === 'figures'
          ? ASK_NO_FIGURES
          : askSeat()
            ? 'That is not something Ember AI can answer on your seat. You can ask about your leads, the lead who is open, or how to do something in Ember.'
            : 'Ember AI did not know where to take that. Ask about your clients, your pipeline, the person who is open, or how to do something in Ember.';
    return askDraw();
  }
  if (x.kind === 'build') {
    // a programme, a meal plan, a recipe, a guide, a habit or a form is made in its own builder, with its own checks
    ASKA.list = ASKA.list.filter(y => y !== x);
    closeAll();
    if (/\b(forms?|check-?ins?|consultations?|questionnaires?)\b/i.test(x.q) && A.cfForms) {
      A.cfForms();
      return toast('Forms are drafted on the Forms page: choose New form, then describe it.');
    }
    PTA.t = x.q;
    return A.ptAsk({});
  }
  x.busy = ASK_BUSY[x.kind] || 'Thinking';
  askDraw();
  try {
    if (x.kind === 'help') {
      const r = await AI.sample.json(['coach_help', { question: x.q }], { cache: false });
      x.a = String((r && r.answer) || '')
        .replace(/[<>]/g, '')
        .slice(0, 600);
      if (!x.a) throw { code: 'bad_reply' };
      x.mail = r.found === false;
      x.src = sourceLine('help');
      x.ai = true;
    } else if (x.kind === 'client') {
      if (!c) throw { code: 'not_found' };
      const D = cvData(c),
        r = await AI.sample.json(['client_ask', { ...clientAiVars(c), question: x.q, tone: coTone() }], {
          cache: false,
        });
      x.a = String((r && r.answer) || '').slice(0, 900);
      x.reply = String((r && r.reply) || '').slice(0, 900);
      if (!x.a) throw { code: 'bad_reply' };
      x.src = sourceLine('client', {
        name: c.name,
        weeks: Math.min(6, (cvWeeksRows(c, D) || []).length),
        notes: Math.min(6, (c.notes || []).length),
        checkin: D.cks.some(k => k.kind === 'checkin'),
      });
      x.ai = true;
    } else if (x.kind === 'lead') {
      if (!l) throw { code: 'not_found' };
      const sample = /^sample/.test(l.id),
        one = SLS.one[l.id] || { events: [] },
        r = await AI.sample.json(
          [
            'lead_ask',
            {
              lead: l.id,
              question: x.q,
              tone: coTone(),
              ...(sample ? { sample: JSON.stringify(askSampleLead(l, one)) } : {}),
              // with no server (the device-only tests), the app lays the lead out by the server's own rule
              ...(Store.durable
                ? {}
                : Object.assign({}, leadForAsk(askSampleLead(l, one)), memoryLines(MEMO.rows || []))),
            },
          ],
          { cache: false },
        ),
        ok = leadAskCheck(r);
      if (!ok) throw { code: 'bad_reply' };
      x.a = ok.answer;
      x.reply = ok.reply;
      x.cut = ok.cut;
      x.sample = sample;
      x.src = sourceLine('lead', {
        name: l.first,
        wrote: one.events.some(
          e => e.kind === 'applied' || e.kind === 'enquiry' || (e.kind === 'talk' && e.body && e.body.dir === 'them'),
        ),
        notes: Math.min(LEAD_ASK.notes, one.events.filter(e => e.kind === 'note').length),
        facts: (typeof MEMO === 'object' && MEMO.rows ? MEMO.rows : []).filter(m => m.kind === 'fact').length,
      });
      x.ai = true;
    } else if (x.kind === 'clients') {
      const r = await AI.sample.json(['coach_find', { question: x.q.slice(0, 200) }], { cache: false }),
        f = findFilter(r);
      if (!f) {
        x.a =
          String((r && r.words) || 'That is not something Ember can look for yet.') +
          ' You can ask about food logged, calories and protein against target, sessions, weight over a month, days since they were last active, unread messages, check-ins waiting or late, a weight that has held, and streaks.';
      } else {
        const cs = findMatch(f, findRows()).map(getClient).filter(Boolean);
        x.words = f.words || 'Clients who match';
        x.ids = cs.map(k => k.id);
        x.rows = cs.map(k => ({
          t: k.name,
          s: alertsFor(k.st, k)[0] || k.st.progN || '',
          act: 'coClient',
          d: { id: k.id },
          sample: k.kind === 'sample',
        }));
      }
      x.src = sourceLine('question') + ' A client who does not share the figure is left out.';
    } else if (x.kind === 'leads') {
      const r = await AI.sample.json(
          ['lead_find', { question: x.q.slice(0, 200), stages: SLS.stages.map(s => s.n).join(', ') }],
          { cache: false },
        ),
        f = leadFindCheck(r);
      if (!f) throw { code: 'bad_reply' };
      if (f.field === 'none')
        x.a =
          f.words +
          ' You can ask about where a lead stands, where they came from, a tag, whose they are, a follow-up due, a call booked, who is going quiet, and days since anything was said.';
      else {
        const now = Date.now(),
          ls = SLS.leads.filter(k => leadMatch(f, leadFacts(k, askLeadOpts(now))));
        x.words = f.words;
        x.rows = ls.map(k => ({
          t: leadName(k),
          s: [slStageOf(k).n, k.lastLine || ''].filter(Boolean).join(' · '),
          act: 'slOpen',
          d: { lead: k.id },
          sample: /^sample/.test(k.id),
        }));
        // where the pipeline's own filters can show the same people, the answer opens them there
        x.open =
          f.field === 'quiet' && f.value
            ? { quiet: 1 }
            : f.field === 'src'
              ? { src: f.value }
              : f.field === 'tag'
                ? { tag: f.value }
                : f.field === 'mine' && f.value
                  ? { who: slMe() }
                  : null;
      }
      x.src = sourceLine('question', { leads: true });
    } else if (x.kind === 'figures') await AI_ROUTES.figures(x);
  } catch (e) {
    const code = e && e.code;
    x.err = aiFailWords(code) || (code === 'bad_reply' ? 'The answer came back garbled. Try again.' : aiError(e));
    x.again = !['not_your_seat', 'not_found', 'ai_declined', 'desk_limit', 'daily_limit', 'ai_paused'].includes(code);
  }
  delete x.busy;
  askDraw();
  if (S.tab === 'ai') askMeterDraw();
}
/* a Sample lead is not in the database, so the app sends the invented details the server would have read */
function askSampleLead(l, one) {
  const ev = one.events || [],
    day = d => String(d || '').slice(0, 10);
  return {
    first: l.first,
    stage: slStageOf(l).n,
    src: l.src,
    days: leadFacts(l, { now: Date.now() }).stage,
    wrote: ev
      .filter(
        e => e.kind === 'applied' || e.kind === 'enquiry' || (e.kind === 'talk' && e.body && e.body.dir === 'them'),
      )
      .map(e => (e.body && e.body.t) || '')
      .reverse()
      .join('\n')
      .slice(0, LEAD_ASK.wrote),
    notes: ev
      .filter(e => e.kind === 'note')
      .slice(0, LEAD_ASK.notes)
      .reverse()
      .map(e => ({ at: day(e.at), t: (e.body && e.body.t) || '' })),
    calls: [],
  };
}

/* ---------- what can follow an answer: fixed buttons, each one press ---------- */
A.askDo = async ({ k, id }, el) => {
  const x = ASKA.list.find(y => y.id === +id);
  if (!x) return;
  if (k === 'copy') return copyText([x.words, x.a].filter(Boolean).join('\n'), 'Copied.');
  if (k === 'copyReply') return copyText(x.reply, 'Copied. Paste it where you talk to them.');
  if (k === 'remember') return A.memOffer({ t: x.q });
  if (k === 'open') {
    if (x.kind === 'clients') {
      if (!x.ids || !x.ids.length) return;
      CD.sel = new Set(x.ids);
      closeAll();
      return A.bulkMsg();
    }
    return x.open ? A.slOpen(x.open) : undefined;
  }
  if (k === 'note') {
    const c = getClient(x.cid);
    if (!c) return;
    const r = recOf(c.id);
    r.notes = [{ d: today(), t: ('Ember AI, asked "' + x.q + '": ' + x.a).slice(0, 600) }]
      .concat(r.notes || [])
      .slice(0, 20);
    saveCO();
    if (el) el.disabled = true;
    return toast(
      c.kind === 'sample'
        ? 'Saved to the Sample’s notes, on this device only.'
        : 'Saved to your notes on ' + c.name.split(' ')[0] + '. Only you see them.',
    );
  }
  if (k === 'leadNote') {
    if (!x.lid) return;
    if (el) el.disabled = true;
    try {
      await (await slApi()).salesLog(x.lid, 'note', { t: ('Ember AI, asked "' + x.q + '": ' + x.a).slice(0, 2000) });
      if (SLS.open === x.lid) slOneFresh(x.lid);
      toast(x.sample ? aiFailWords('sample') : 'Saved as a note on their page.', 'good');
    } catch (e) {
      if (el) el.disabled = false;
      toast('The note could not be saved. Try again.');
    }
    return;
  }
  if (k === 'reply') {
    // into the reply box, for the coach to change and send: nothing goes by itself
    const c = getClient(x.cid);
    if (!c) return;
    closeAll();
    A.chat({ id: c.id });
    setTimeout(() => {
      const box = /** @type {HTMLTextAreaElement} */ ($('#chT'));
      if (!box) return;
      box.value = box.value.trim() ? box.value.replace(/\s*$/, '\n\n') + x.reply : x.reply;
      box.dispatchEvent(new Event('input'));
      box.focus();
      toast('In the box, not sent. Change it and send it yourself.');
    }, 250);
  }
};

/* ---------- the page ---------- */
function askMeterHtml() {
  if (!ailOn()) return '';
  aiMineLoad();
  const m = AIL.mine;
  if (!m)
    return `<div class="ai-meter" id="aiMeter" data-tour="ai.meter"><span class="tiny muted">Today’s allowance…</span></div>`;
  const b = m.desk,
    left = Math.max(0, b.of - b.used),
    pct = b.of ? Math.min(100, Math.round((b.used / b.of) * 100)) : 0;
  return `<div class="ai-meter" id="aiMeter" data-tour="ai.meter" role="img" aria-label="${fmt(left)} of ${fmt(b.of)} Ember AI requests left today"><div class="between"><b>${fmt(left)} left today</b><span class="tiny muted">of ${fmt(b.of)}${askSeat() ? '' : ' for your clients'}</span></div><div class="ai-bar"><i class="${pct >= 80 ? 'hot' : ''}" style="width:${pct}%"></i></div><span class="tiny muted">It starts again at midnight. <button class="link" data-act="stOpen" data-sec="ai">This month by kind</button></span></div>`;
}
function askMeterDraw() {
  const el = $('#aiMeter');
  if (el) el.outerHTML = askMeterHtml();
}
function askStateHtml() {
  if (!AI.sample)
    return `<div class="banner" id="aiState">${ic('spark')}<span>${CONSENT && CONSENT.ai === false ? esc(AI_MSG.ai_off) : 'Ember AI is not available in this view.'} Everything else on this page still opens.</span></div>`;
  const m = ailOn() && AIL.mine;
  if (m && m.off.coach)
    return `<div class="banner" id="aiState">${ic('spark')}<span>${esc(AI_MSG.ai_paused)}</span></div>`;
  if (m && m.desk.used >= m.desk.of)
    return `<div class="banner" id="aiState">${ic('spark')}<span>${esc(AI_MSG.desk_limit)}</span></div>`;
  return '';
}
/* what waits for the coach: drafts Ember AI wrote that nobody has been sent */
AI_TRAY.push(() => {
  const n = auRuns().filter(r => r.state === 'pending' || r.state === 'drafting').length;
  return n
    ? [
        {
          icon: 'bolt',
          t: n === 1 ? '1 message from your rules waits for you' : n + ' messages from your rules wait for you',
          s: 'Read each one, change it, then send or skip',
          act: 'coRules',
        },
      ]
    : [];
});
function askTrayHtml() {
  const rows = AI_TRAY.flatMap(f => {
    try {
      return f() || [];
    } catch (e) {
      return [];
    }
  });
  if (!rows.length) return '';
  return `<section class="card stack" id="aiTray"><h2>Waiting for you</h2><div class="st-l">${rows
    .map(
      r =>
        `<button class="st-r st-a" data-act="${r.act}"${Object.entries(r.d || {})
          .map(([k, v]) => ` data-${k}="${esc(String(v))}"`)
          .join(
            '',
          )}><span class="st-k"><b>${ic(r.icon)} ${esc(r.t)}</b>${r.s ? `<small>${esc(r.s)}</small>` : ''}</span>${ic('chev-r')}</button>`,
    )
    .join('')}</div><p class="tiny muted">Nothing here goes out until you send it.</p></section>`;
}
/* where Ember AI already works: a row each, opening the place itself */
function askWhereHtml() {
  const seat = askSeat(),
    co = coachingOn(),
    row = (show, icon, t, s, act, data = '') =>
      show
        ? `<button class="st-r st-a" data-act="${act}" ${data}><span class="st-k"><b>${ic(icon)} ${t}</b><small>${s}</small></span>${ic('chev-r')}</button>`
        : '',
    rows = [
      row(
        !seat,
        'home',
        'The day in brief',
        'A longer read of who needs you, on Coach Command',
        'tab',
        'data-tab="home"',
      ),
      row(
        !seat,
        'users',
        'One client',
        'Brief me, and Ask about them, on their page and beside their messages',
        'tab',
        'data-tab="clients"',
      ),
      row(
        !seat && co,
        'edit',
        'Check-ins',
        'A read of the week and a reply for you to change and send',
        'tab',
        'data-tab="inbox"',
      ),
      row(
        !seat,
        'chat',
        'Replies',
        'Ideas under a row on Command, and a draft in a conversation',
        'tab',
        'data-tab="msgs"',
      ),
      row(
        !seat && ptOn(),
        'dumbbell',
        'Your Library',
        'Programmes, workouts, meal plans, recipes and guides by describing them',
        'tab',
        'data-tab="library"',
      ),
      row(
        !seat && co,
        'pen',
        'Forms and habits',
        'A form or a set of habits drafted from your words',
        'tab',
        'data-tab="forms"',
      ),
      row(
        askSales(),
        'flag',
        'Sales',
        'Questions about your pipeline, and about the lead who is open',
        'tab',
        'data-tab="biz"',
      ),
      row(true, 'search', 'How do I', 'Answers from Ember’s own notes on how it works', 'askOpen', 'data-q=""'),
    ].join('');
  return `<section class="card stack" id="aiWhere" data-tour="ai.where"><h2>Where Ember AI works</h2><div class="st-l">${rows}</div></section>`;
}
function askKnowsHtml() {
  const on = typeof memOn === 'function' && memOn();
  if (on) memLoad();
  const s = memSummary(on && MEMO.rows ? MEMO.rows : [], !!CO.tone);
  return `<section class="card stack" id="aiKnows" data-tour="ai.knows"><h2>What Ember AI knows about you</h2><p class="small ${s ? '' : 'muted'}">${s ? esc(s) + '.' : 'Nothing yet. Tell it how you write and a few facts about your business, and its drafts will sound like you and get your offer right.'}</p><p class="tiny muted">Only what you type in yourself, or save with Remember this. Nothing about a client or a lead is kept, and you can read and delete every line.</p><button class="btn sm ghost" data-act="${on ? 'memOpen' : 'coToneEdit'}" id="aiKnowsGo" style="align-self:flex-start">${s ? 'See and change it' : 'Set it up'}</button></section>`;
}
function viewEmberAi() {
  const desk = coDesk(),
    cards = AI_CARDS.map(f => {
      try {
        return f() || '';
      } catch (e) {
        return '';
      }
    }).join('');
  return `<div class="aip ${desk ? 'aip-desk' : ''}" id="aiPage" data-tour="ai.page">${areaHead('Ember AI', 'Ask it anything about your coaching. It prepares, and you send.', `<span class="row ah-bar">${ahButtons('ai')}</span>`)}${ahWelcome('ai')}
    ${askStateHtml()}
    <div class="aip-g"><div class="aip-m stack">
      <section class="card stack" id="aiAsk" data-tour="ai.ask"><div class="between"><h2>Ask</h2><span class="src e">Ember AI</span></div>${AI.sample ? askBoxHtml({ cid: '', lid: '' }) + askListHtml() : `<p class="small muted">Asking is off while Ember AI is not available.</p>`}</section>
      ${cards}${askTrayHtml()}
    </div><div class="aip-s stack">
      ${askMeterHtml() ? `<section class="card stack" id="aiToday"><h2>Today</h2>${askMeterHtml()}</section>` : ''}
      ${askKnowsHtml()}${askWhereHtml()}
    </div></div>
    <p class="tiny muted aip-foot">Ember AI prepares and you send: nothing it writes reaches a client or a lead by itself. It is never told steps, sleep or recovery from a watch, and what you ask is not kept.</p></div>`;
}

/* the phone's way in: a button in the header of the coach view (a computer has the command bar and the side bar) */
function askChip() {
  const b = $('#chipAsk');
  if (b) b.classList.toggle('hide', !(askOn() && !coDesk() && !!AI.sample));
}
