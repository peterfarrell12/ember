/* ================= Ember AI for the coach, and automations (upgrade plan, phase 4) =================
   One rule runs through this file: Ember AI prepares, the coach decides. Nothing it writes reaches a client
   until the coach sends it, and nothing it suggests is applied by itself.

   What is sent to Ember AI: figures a client shares with this coach that Ember itself recorded (food, weight,
   Ember sessions, habits, check-in answers) and the coach's own notes. Never steps, sleep or recovery from a
   watch, which may be WHOOP's and may not be sent on. "Ask" sends only the coach's question: the app applies
   the filter that comes back to what it already holds.

   Automations are the coach's own rules. They are checked whenever the coach has Ember open, from what the
   coach's app already holds; by default a rule prepares its message and puts it in the queue to approve. */

/* ---------- what Ember AI is told about a client: Ember's own figures only ---------- */
const aiWeek = w =>
  [
    'week of ' + w.week,
    w.days != null ? 'food logged ' + w.days + ' of 7 days' : '',
    w.days ? fmt(w.kcal) + ' kcal and ' + w.prot + ' g protein a day' : '',
    w.weighs ? 'average weight ' + w.kg + ' kg' : '',
    w.sess != null ? w.sess + (w.plan ? ' of ' + w.plan : '') + ' sessions' : '',
    w.hab ? 'habits ' + w.hab.done + ' of ' + w.hab.of : '',
  ]
    .filter(Boolean)
    .join(', ');
/* a client in one line, for the morning brief */
function aiClientLine(c) {
  const st = c.st || {},
    al = alertsFor(st).filter(a => !/recovery/i.test(a)), // a recovery score may come from a watch: not sent on
    waiting = (CG.inbox2 || []).filter(k => k.link_id === c.link && ckWaits(k)).length,
    un = unreadFrom(c),
    pr = (c.ev || []).find(e => e.k === 'trophy' && (daysAgo(e.d) || 0) <= 3);
  return (
    c.name.split(' ')[0] +
    ': ' +
    [
      waiting ? waiting + ' check-in waiting for a reply' : '',
      un ? un + ' unread message' + (un === 1 ? '' : 's') : '',
      st.logged7 != null ? 'food logged ' + st.logged7 + ' of 7 days' : '',
      st.kcalAvg && st.kcalT ? fmt(st.kcalAvg) + ' kcal a day against ' + fmt(st.kcalT) : '',
      st.plan7 ? st.sess7 + ' of ' + st.plan7 + ' sessions' : '',
      st.kg30 != null ? 'weight ' + (st.kg30 > 0 ? '+' : '') + st.kg30 + ' kg in a month' : '',
      st.streak ? st.streak + '-day streak' : '',
      pr ? 'a personal record ' + inDate(pr.d) : '',
      al.length ? 'flags: ' + al.join('; ') : '',
    ]
      .filter(Boolean)
      .join(', ')
  );
}
const coTone = () => (CO.tone ? "\nWrite in the coach's own style, which they describe like this: " + CO.tone : '');

/* ---------- the morning brief ---------- */
function coBriefCard() {
  if (!AI.sample) return '';
  const b = CO.brief && CO.brief.d === today() ? CO.brief : null;
  return `<section class="card stack" id="coBrief"><div class="between"><h2>Today, in brief</h2>${b ? `<span class="src e">Ember AI</span>` : ''}</div>${
    b
      ? b.lines.map(l => `<p class="small">${esc(l)}</p>`).join('') +
        `<p class="tiny muted">Ember AI's reading of what your clients share. It can be wrong: the queue beside it is the record. <button class="link" data-act="coBriefGo">Write it again</button></p>`
      : `<p class="small muted">A few lines on who needs you today and who has earned a word, written from what your clients share.</p><button class="btn sm ghost" data-act="coBriefGo" id="coBriefGo" style="align-self:flex-start">${ic('spark')} Write today's brief</button>`
  }</section>`;
}
A.coBriefGo = async () => {
  const cs = clientList().filter(c => c.kind !== 'me' && c.kind !== 'sample' && !coArchived(c));
  if (!cs.length) return toast('The brief is written from your clients. Add or invite one first.');
  const go = $('#coBriefGo');
  if (go) go.disabled = true;
  try {
    const r = await AI.sample.json(
        ['coach_brief', { day: longDate(today()), clients: cs.slice(0, 40).map(aiClientLine).join('\n') }],
        { cache: false },
      ),
      lines = (Array.isArray(r && r.lines) ? r.lines : [])
        .map(x => String(x).slice(0, 300))
        .filter(Boolean)
        .slice(0, 6);
    if (!lines.length) throw { code: 'bad_reply' };
    CO.brief = { d: today(), lines };
    saveCO();
  } catch (e) {
    toast(aiError(e));
  }
  render();
};

/* ---------- a brief on one client, before a call or a check-in ---------- */
A.coClientBrief = async () => {
  const c = getClient(CC);
  if (!c || !AI.sample) return toast('This needs Ember AI, which is not available in this view.');
  const D = cvData(c),
    weeks = (cvWeeksRows(c, D) || []).slice(-6),
    ck = D.cks.find(k => k.kind === 'checkin');
  const box = openSheet(
    `${sh('Before you talk to ' + c.name.split(' ')[0])}<div class="sheet-b" id="cbBody"><div class="busy"><div class="spinner"></div>Reading the last weeks</div></div>`,
    true,
  );
  try {
    const r = await AI.sample.json(
      [
        'client_brief',
        {
          name: c.name.split(' ')[0],
          goal: c.goal || 'not stated',
          weeks: weeks.map(aiWeek).join('\n') || 'none shared yet',
          notes:
            (c.notes || [])
              .slice(0, 6)
              .map(n => n.d + ': ' + n.t)
              .join('\n') || 'none',
          last: ck
            ? ck.answers
                .filter(a => a.a)
                .map(a => a.q + '\n' + a.a)
                .join('\n\n')
                .slice(0, 2500)
            : 'none yet',
        },
      ],
      { cache: false },
    );
    const b = box.querySelector('#cbBody');
    if (!b) return;
    const list = (title, xs) =>
      Array.isArray(xs) && xs.length
        ? `<div><b class="small">${title}</b>${xs
            .slice(0, 3)
            .map(x => `<p class="small">${esc(String(x))}</p>`)
            .join('')}</div>`
        : '';
    b.innerHTML = `<span class="src e" style="align-self:flex-start">Ember AI</span><p class="small">${esc(String((r && r.summary) || ''))}</p>${list('Went well', r && r.wins)}${list('Not moving', r && r.stuck)}${list('Worth asking', r && r.ask)}<p class="tiny muted">Written from the figures ${esc(c.name.split(' ')[0])} shares that Ember itself recorded, your notes and their last check-in. It can be wrong: it is a prompt for your own reading, not a replacement for it.</p>`;
  } catch (e) {
    const b = box.querySelector('#cbBody');
    if (b) b.innerHTML = `<div class="banner">${ic('spark')}<span>${esc(aiError(e))}</span></div>`;
  }
};

/* ---------- ask: a question about the client list becomes a filter the app applies ---------- */
/* each client's figures for the fields a question can be about; null where there is nothing to go on */
function findRows() {
  return clientList()
    .filter(c => c.kind !== 'me' && !coArchived(c))
    .map(c => {
      const st = c.st || {},
        f = coMeta(c.id).ck,
        last = cdLastCk(c),
        weeks = cvWeeksOf(c);
      return {
        id: c.id,
        vals: {
          logged7: st.logged7 ?? null,
          kcalPct: st.kcalAvg && st.kcalT ? Math.round((st.kcalAvg / st.kcalT) * 100) : null,
          protPct: st.protAvg && st.protT ? Math.round((st.protAvg / st.protT) * 100) : null,
          sess7: st.plan7 || st.sess7 ? st.sess7 || 0 : null,
          adher: adher(st),
          kg30: st.kg30 ?? null,
          idle: st.upd ? daysAgo(st.upd) : null,
          unread: unreadFrom(c),
          waiting: (CG.inbox2 || []).filter(k => k.link_id === c.link && ckWaits(k)).length,
          late:
            f && f.qs && f.qs.length
              ? weeksSince(last) >= (f.every || 1) && wdOf(today()) > (f.wd || 0) + 1
                ? 1
                : 0
              : null,
          stalled: weeks ? (stall({ weeks, thisWeek: ckWeek() }) ? 1 : 0) : null,
          streak: st.streak ?? null,
        },
      };
    });
}
let ASK = null;
A.coAsk = async ({ q }) => {
  const question = String(q || '')
    .trim()
    .slice(0, 200);
  if (!question) return;
  if (!AI.sample) return toast('Asking needs Ember AI, which is not available in this view.');
  const box = openSheet(
    `${sh('Ask about your clients')}<div class="sheet-b" id="askBody"><p class="small muted">${esc(question)}</p><div class="busy"><div class="spinner"></div>Working out what to look for</div></div>`,
    true,
  );
  try {
    const r = await AI.sample.json(['coach_find', { question }], { cache: false }),
      f = findFilter(r),
      b = box.querySelector('#askBody');
    if (!b) return;
    if (!f) {
      b.innerHTML = `<p class="small muted">${esc(question)}</p><div class="banner">${ic('search')}<span>${esc(String((r && r.words) || 'That is not something Ember can look for yet.'))} You can ask about food logged, calories and protein against target, sessions, weight over a month, days since they were last active, unread messages, check-ins waiting or late, a weight that has held, and streaks.</span></div>`;
      return;
    }
    const ids = findMatch(f, findRows()),
      cs = ids.map(getClient).filter(Boolean);
    ASK = { ids };
    b.innerHTML = `<p class="small muted">${esc(question)}</p><div><b>${esc(f.words || 'Clients who match')}</b><p class="tiny muted">${cs.length} of your clients. Ember AI read only your question; the list is worked out here from what your clients share, and a client who does not share the figure is left out.</p></div>${
      cs.length
        ? `<section class="card" style="padding:4px 14px">${cs.map(c => `<button class="crow" data-act="coClient" data-id="${c.id}"><span class="av sm">${esc(initials(c.name))}</span><span class="grow"><b>${esc(c.name)}</b><span class="small muted" style="display:block">${esc(alertsFor(c.st)[0] || c.st.progN || '')}</span></span>${ic('chev-r')}</button>`).join('')}</section><button class="btn ghost" data-act="coAskMsg">${ic('chat')} Message ${cs.length === 1 ? 'them' : 'these ' + cs.length}</button>`
        : `<p class="empty">Nobody matches.</p>`
    }`;
  } catch (e) {
    const b = box.querySelector('#askBody');
    if (b) b.innerHTML = `<div class="banner">${ic('spark')}<span>${esc(aiError(e))}</span></div>`;
  }
};
A.coAskMsg = () => {
  if (!ASK || !ASK.ids.length) return;
  CD.sel = new Set(ASK.ids);
  closeSheet();
  A.bulkMsg();
};

/* ---------- the coach's own tone ---------- */
A.coToneEdit = () =>
  openSheet(
    `${sh('How you write')}<div class="sheet-b"><label class="f">Describe your style in a few lines<textarea class="inp" id="toneT" rows="5" maxlength="400" placeholder="Short and direct. First names. I never use exclamation marks. I always end with one thing to focus on.">${esc(CO.tone || '')}</textarea></label><p class="tiny muted">Ember AI follows this when it drafts a reply or a message for you. It is still a draft: you read it, change it and send it.</p></div><div class="sheet-f"><button class="btn" data-act="coToneSave">Save</button></div>`,
  );
A.coToneSave = () => {
  CO.tone = ($('#toneT').value || '').trim().slice(0, 400);
  saveCO();
  closeSheet();
  toast(CO.tone ? 'Saved. Drafts will follow it.' : 'Removed.');
};

/* ---------- speaking instead of typing, for a coach's notes and replies ---------- */
let DICT_TO = '';
A.coDictate = ({ to }, el) => {
  if (!AI.dict) return toast('Dictation is not available here. Use the microphone key on your keyboard.');
  wireDictation();
  if (DICT_TO) {
    AI.dict.stop().catch(() => {});
    return;
  }
  DICT_TO = to;
  if (el) el.classList.add('on');
  AI.dict.start().catch(() => {
    DICT_TO = '';
    if (el) el.classList.remove('on');
    toast('Dictation did not start. Try again.');
  });
};
/* called by the dictation wiring: words go to whichever box the coach is dictating into */
function coDictHeard(kind, text) {
  if (!DICT_TO) return;
  if (kind === 'final' && text) {
    const t = $(DICT_TO);
    if (t) t.value = (t.value ? t.value.replace(/\s+$/, '') + ' ' : '') + text;
  }
  if (kind === 'state' && text !== 'listening') {
    DICT_TO = '';
    $$('.dict-b.on').forEach(b => b.classList.remove('on'));
  }
}
const dictBtn = to =>
  AI.dict
    ? `<button class="icon-btn solid dict-b" data-act="coDictate" data-to="${to}" aria-label="Dictate">${ic('mic')}</button>`
    : '';

/* ---------- automations: the coach's own rules ---------- */
const RULE_KINDS = {
  joined: {
    n: 'A new client',
    when: n => (n ? n + ' day' + (n === 1 ? '' : 's') + ' after they join' : 'The day they join'),
    d: 1,
  },
  quiet: { n: 'Gone quiet', when: n => 'Nothing from them for ' + n + ' days', d: 3 },
  late: { n: 'Check-in not in', when: () => 'Their check-in is late', d: 0 },
  streak: { n: 'A streak', when: () => 'They reach a streak of 7, 14, 30, 50 or 100 days', d: 0 },
  progend: { n: 'Programme ending', when: () => 'Their programme is in its last week', d: 0 },
  phaseend: { n: 'Phase ending', when: () => 'Their phase ends within a week', d: 0 },
};
const RULE_START = [
  {
    when: 'joined',
    n: 1,
    text: 'Welcome aboard, {name}. Have a look around today and log one thing. I will check in with you at the end of the week.',
  },
  {
    when: 'quiet',
    n: 3,
    text: 'Hi {name}, I have not seen anything from you for a few days. Everything all right? One meal logged today is enough to get going again.',
  },
  {
    when: 'late',
    n: 0,
    text: 'Hi {name}, your check-in has not come in yet this week. Send it over when you get a minute and I will go through it.',
  },
  { when: 'streak', n: 0, text: 'That is some streak, {name}. The consistency is what gets results. Keep it going.' },
  {
    when: 'progend',
    n: 0,
    text: 'You are in the last week of your programme, {name}. Tell me how it has felt and I will get the next one ready.',
  },
  {
    when: 'phaseend',
    n: 0,
    text: 'This phase finishes within the week, {name}. Let us look back at it together and agree what comes next.',
  },
];
/* does a rule apply to a client now, and for which occasion (so it fires once for each) */
function ruleHit(r, c) {
  const st = c.st || {};
  if (r.when === 'joined') {
    const l = c.link ? CG.clients.find(x => x.id === c.link) : null,
      since = l && l.accepted_at ? dkey(new Date(l.accepted_at)) : coMeta(c.id).since || '',
      age = since ? daysAgo(since) : null;
    return age != null && age >= (r.n || 0) && age < (r.n || 0) + 5 ? 'once' : '';
  }
  if (r.when === 'quiet') return st.upd && daysAgo(st.upd) >= (r.n || 3) ? 'q' + st.upd : '';
  if (r.when === 'late') {
    const f = coMeta(c.id).ck;
    // a check-in that sends itself carries its own reminder, sent by the server: this rule stands down for it
    if (c.kind === 'live' && f && f.late && f.late.on && ckSendOn(f)) return '';
    return f && f.qs && f.qs.length && weeksSince(cdLastCk(c)) >= (f.every || 1) && wdOf(today()) > (f.wd || 0) + 1
      ? 'w' + ckWeek()
      : '';
  }
  if (r.when === 'streak') return [7, 14, 30, 50, 100].includes(st.streak) ? 's' + st.streak : '';
  if (r.when === 'progend') return st.progN && st.progWeeks && st.progWk >= st.progWeeks ? 'p' + hashStr(st.progN) : '';
  if (r.when === 'phaseend') {
    const p = cdPhase(c);
    return p && p.to <= addDays(today(), 7) ? 'e' + p.to : '';
  }
  return '';
}
/* what the rules have ready: one entry for each rule, client and occasion not yet dealt with */
function rulesPending() {
  const out = [],
    done = CO.ruleDone || {};
  for (const r of CO.rules || []) {
    if (!r.on) continue;
    for (const c of clientList()) {
      if (c.kind === 'me' || c.kind === 'sample' || coArchived(c) || c.paused) continue;
      const occ = ruleHit(r, c);
      if (!occ) continue;
      const key = r.id + ':' + c.id + ':' + occ;
      if (!done[key]) out.push({ key, r, c, text: r.text.replace(/\{name\}/gi, c.name.split(' ')[0]) });
    }
  }
  return out;
}
function ruleMark(key, did, p) {
  CO.ruleDone = CO.ruleDone || {};
  CO.ruleDone[key] = today();
  for (const k of Object.keys(CO.ruleDone)) if (CO.ruleDone[k] < addDays(today(), -120)) delete CO.ruleDone[k];
  CO.ruleLog = [{ ts: Date.now(), n: RULE_KINDS[p.r.when].n, c: p.c.name, did }].concat(CO.ruleLog || []).slice(0, 40);
  saveCO();
}
/* true from the moment the page starts to close or reload: a request cut off then has an unknown outcome */
let LEAVING = false;
addEventListener('beforeunload', () => (LEAVING = true));
addEventListener('pagehide', () => (LEAVING = true));
addEventListener('pageshow', () => (LEAVING = false));
/* send what a rule prepared: the coach's own words, in the client's own conversation */
async function ruleSend(p) {
  const c = p.c;
  // marked as done before it goes: a tab closed in the middle of sending must not send it a second time
  ruleMark(p.key, 'sent', p);
  if (c.kind === 'live' && c.link && coachingOn()) {
    if (!(await cgSendMsg(c.link, p.text))) {
      // the page was closed or reloaded with the message on its way: it may well have arrived, so the occasion
      // stays done. Opening it again here could send the same message twice.
      if (LEAVING) return false;
      // it did not go: the occasion is open again, and the record does not claim otherwise
      delete CO.ruleDone[p.key];
      CO.ruleLog = (CO.ruleLog || []).slice(1);
      saveCO();
      return false;
    }
  } else {
    const r = recOf(c.id);
    r.thread = (r.thread || legacyMsgs(r.msgs)).concat([mkMsg('c', p.text)]).slice(-CHAT_MAX);
  }
  recOf(c.id).seen = Date.now();
  saveCO();
  return true;
}
A.ruleDo = async ({ key }) => {
  const p = rulesPending().find(x => x.key === key);
  if (!p) return;
  if (await ruleSend(p)) toast('Sent to ' + p.c.name.split(' ')[0] + '.');
  render();
};
A.ruleEdit = ({ key }) => {
  const p = rulesPending().find(x => x.key === key);
  if (!p) return;
  ruleMark(p.key, 'opened to edit', p);
  chatWith(p.c.id, p.text);
};
A.ruleSkip = ({ key }) => {
  const p = rulesPending().find(x => x.key === key);
  if (p) ruleMark(p.key, 'skipped', p);
  render();
};
/* rules that do not ask first send as soon as the coach's app sees the occasion */
let rulesBusy = false;
async function rulesRun() {
  if (rulesBusy || !isCoach() || DEMO || LENS) return;
  rulesBusy = true;
  let any = false;
  try {
    for (const p of rulesPending()) if (!p.r.ask && (await ruleSend(p))) any = true;
  } catch (e) {}
  rulesBusy = false;
  if (any && !sheets.length) render();
}
function rulesSheetBody() {
  const rules = CO.rules || [],
    log = CO.ruleLog || [];
  return `<p class="small">A rule is your own message, sent when something happens. Rules are checked whenever you have Ember open. With "Ask me first" on, the message waits in your queue for you to send, change or skip.</p>
    ${rules
      .map(
        r =>
          `<div class="card stack" style="gap:8px"><div class="between"><b>${RULE_KINDS[r.when].n}</b><button class="icon-btn" data-act="ruleDel" data-id="${r.id}" aria-label="Remove this rule">${ic('x')}</button></div><p class="tiny muted">${esc(RULE_KINDS[r.when].when(r.n))}</p><p class="small" style="white-space:pre-wrap">${esc(r.text)}</p><div class="two"><button class="chk" data-act="ruleFlip" data-id="${r.id}" data-k="on" aria-pressed="${!!r.on}"><span class="tb">${r.on ? ic('check') : ''}</span><span>On</span></button><button class="chk" data-act="ruleFlip" data-id="${r.id}" data-k="ask" aria-pressed="${!!r.ask}"><span class="tb">${r.ask ? ic('check') : ''}</span><span>Ask me first</span></button></div></div>`,
      )
      .join('')}
    <div class="grp">Add a rule</div><div class="list">${
      RULE_START.filter(s => !rules.some(r => r.when === s.when))
        .map(
          s =>
            `<button class="res" data-act="ruleAdd" data-when="${s.when}"><span class="n">${RULE_KINDS[s.when].n}</span><span class="k">${ic('plus')}</span><span class="s" style="white-space:normal">${esc(RULE_KINDS[s.when].when(s.n))}</span></button>`,
        )
        .join('') || '<p class="small muted">Every kind of rule is in your list.</p>'
    }</div>
    ${
      log.length
        ? `<div class="grp">What your rules did</div><section class="card" style="padding:4px 14px">${log
            .slice(0, 12)
            .map(
              l =>
                `<div class="entry" style="cursor:default"><span class="n" style="font-weight:500">${esc(l.n)}: ${esc(l.c)}</span><span class="k"></span><span class="s">${niceDate(dkey(new Date(l.ts)))} · ${esc(l.did)}</span></div>`,
            )
            .join('')}</section>`
        : ''
    }`;
}
A.coRules = () => openSheet(`${sh('Automations')}<div class="sheet-b" id="rulesBody">${rulesSheetBody()}</div>`, true);
const rulesRedraw = () => {
  const b = $('#rulesBody');
  if (b) b.innerHTML = rulesSheetBody();
  render();
};
let RULE_NEW = null;
A.ruleAdd = ({ when }) => {
  const s = RULE_START.find(x => x.when === when);
  if (!s) return;
  RULE_NEW = { ...s };
  openSheet(
    `${sh(RULE_KINDS[when].n)}<div class="sheet-b"><p class="small muted">${esc(RULE_KINDS[when].when(s.n))}</p>${when === 'joined' || when === 'quiet' ? `<label class="f">${when === 'joined' ? 'Days after they join' : 'Days with nothing from them'}<input class="inp" id="rlN" inputmode="numeric" value="${s.n}" style="max-width:120px"></label>` : ''}<label class="f">Your message<span class="row" style="gap:8px;align-items:flex-end"><textarea class="inp" id="rlT" rows="4" maxlength="1200">${esc(s.text)}</textarea>${dictBtn('#rlT')}</span></label><p class="tiny muted">Write {name} where the client's first name goes. These are your words: Ember sends them as you wrote them and adds nothing.</p></div><div class="sheet-f"><button class="btn" data-act="ruleSave">Add the rule</button></div>`,
    true,
  );
};
A.ruleSave = () => {
  const text = ($('#rlT').value || '').trim().slice(0, 1200);
  if (text.length < 5) return toast('Write the message the rule sends.');
  const n = $('#rlN') ? clamp(r0(num($('#rlN').value)), 0, 60) : RULE_NEW.n;
  CO.rules = (CO.rules || []).concat([{ id: newId(), when: RULE_NEW.when, n, text, on: true, ask: true }]).slice(0, 12);
  saveCO();
  closeSheet();
  rulesRedraw();
};
A.ruleFlip = ({ id, k }) => {
  const r = (CO.rules || []).find(x => x.id === id);
  if (!r) return;
  r[k] = !r[k];
  saveCO();
  rulesRedraw();
  if (k === 'ask' && !r.ask)
    toast('This rule now sends by itself, the next time you have Ember open after it applies.');
};
A.ruleDel = ({ id }) => {
  CO.rules = (CO.rules || []).filter(x => x.id !== id);
  saveCO();
  rulesRedraw();
};
