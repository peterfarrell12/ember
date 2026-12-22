/* ================= Ember AI for the coach, and automations (upgrade plan, phase 4) =================
   One rule runs through this file: Ember AI prepares, the coach decides. Nothing it writes reaches a client
   until the coach sends it, and nothing it suggests is applied by itself.

   What is sent to Ember AI: figures a client shares with this coach that Ember itself recorded (food, weight,
   Ember sessions, habits, check-in answers) and the coach's own notes. Never steps, sleep or recovery from a
   watch, which may be WHOOP's and may not be sent on. "Ask" sends only the coach's question: the app applies
   the filter that comes back to what it already holds.

   Automations are the coach's own rules, run on Ember's server every fifteen minutes (see below). By default a
   rule prepares what it does and puts it in the queue to approve; Ember AI's drafts always wait there. */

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
        `<p class="tiny muted">${esc(sourceLine('brief', { clients: b.n || 0 }))} It can be wrong: the queue beside it is the record. <button class="link" data-act="coBriefGo">Write it again</button></p>`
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
    CO.brief = { d: today(), lines, n: Math.min(40, cs.length) };
    saveCO();
  } catch (e) {
    toast(aiError(e));
  }
  render();
};

/* ---------- what Ask Ember AI about one client sends: what Brief me sends, by the week ---------- */
function clientAiVars(c) {
  const D = cvData(c),
    weeks = (cvWeeksRows(c, D) || []).slice(-6),
    ck = D.cks.find(k => k.kind === 'checkin');
  return {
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
  };
}

/* a brief on one client, before a call or a check-in: Brief me (08vq-brief.js) */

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
          late: f && f.qs && f.qs.length ? (ckLateNow(c, f, last) ? 1 : 0) : null,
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
        ? `<section class="card" style="padding:4px 14px">${cs.map(c => `<button class="crow" data-act="coClient" data-id="${c.id}"><span class="av sm">${esc(initials(c.name))}</span><span class="grow"><b>${esc(c.name)}</b><span class="small muted" style="display:block">${esc(alertsFor(c.st, c)[0] || c.st.progN || '')}</span></span>${ic('chev-r')}</button>`).join('')}</section><button class="btn ghost" data-act="coAskMsg">${ic('chat')} Message ${cs.length === 1 ? 'them' : 'these ' + cs.length}</button>`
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
let DICT_TO = '',
  DICT_KEEP = 0,
  DICT_HEARD = 0;
A.coDictate = ({ to, keep }, el) => {
  if (!AI.dict) return toast('Dictation is not available here. Use the microphone key on your keyboard.');
  wireDictation();
  if (DICT_TO) {
    DICT_KEEP = 0; // tapped to finish
    AI.dict.stop().catch(() => {});
    return;
  }
  DICT_TO = to;
  // a box that is talked to at length (describing a programme) listens through pauses until the button is tapped again
  DICT_KEEP = keep ? 1 : 0;
  DICT_HEARD = 0;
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
    const t = /** @type {HTMLInputElement} */ ($(DICT_TO));
    if (t) {
      t.value = (t.value ? t.value.replace(/\s+$/, '') + ' ' : '') + text;
      t.dispatchEvent(new Event('input', { bubbles: true })); // whatever keeps what is typed in the box hears it too
    } else DICT_KEEP = 0;
    DICT_HEARD = 1;
  }
  if (kind === 'state' && text !== 'listening') {
    // the browser or phone stopped by itself at a pause: carry on, up to a point, until the person taps to finish
    if (DICT_KEEP && DICT_HEARD && DICT_KEEP < 7) {
      DICT_KEEP++;
      AI.dict.start().catch(() => {
        DICT_KEEP = 0;
        coDictHeard('state', 'idle');
      });
      return;
    }
    DICT_KEEP = 0;
    DICT_TO = '';
    $$('.dict-b.on').forEach(b => b.classList.remove('on'));
  }
}
const dictBtn = to =>
  AI.dict
    ? `<button class="icon-btn solid dict-b" data-act="coDictate" data-to="${to}" aria-label="Dictate">${ic('mic')}</button>`
    : '';

/* ---------- automations: the coach's own rules ----------
   Signed in, a coach's rules live on Ember's server (coach_rules) and run there every fifteen minutes, whether
   or not Ember is open (supabase/functions/automations); this screen keeps them, shows what they prepared and
   did, and sends what waits for the coach. Clients the server cannot reach (sample clients, and clients the
   coach tracks by hand) are worked out here on the device with the same logic (AUTO_*, from
   supabase/functions/_shared/automations.js), and what a rule does for them stays on the device.

   The rules that hold (owner's decision, 2 December 2026): a rule in the coach's own words may send by itself
   when the coach turns "Ask me first" off; anything Ember AI writes always waits for the coach. A rule is
   marked done before it acts, so it cannot act twice. What a rule sets reaches the client as something to see
   or an offer, never as a change to their diary. */
const AU = {
  rules: null,
  auto: { paused: false, off_links: [], moved: false },
  runs: [],
  busy: false,
  drafting: false,
};
const auServer = () => coachingOn() && Store.durable && !DEMO && !LENS;
/* the rules kept on the device: device-only, and before they were moved to the server */
function auLocalRules() {
  if (!CO.autoRules && CO.rules && CO.rules.length) {
    // the first version's rules: the coach's message on six occasions
    CO.autoRules = CO.rules.map((r, i) => ({
      id: r.id || newId(),
      kind: r.when,
      n: r.n || 0,
      act: 'msg',
      body: r.text || '',
      arg: {},
      enabled: r.on !== false,
      ask: r.ask !== false,
      pos: i,
    }));
    saveCO();
  }
  return CO.autoRules || [];
}
const auRules = () => (auServer() ? AU.rules || [] : auLocalRules());
const auPaused = () => (auServer() ? !!AU.auto.paused : !!CO.autoPaused);
/* every run, the server's and the device's, newest first */
const auRuns = () =>
  (auServer() ? AU.runs : []).concat(CO.autoRuns || []).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
const auFind = id => auRuns().find(r => String(r.id) === String(id));
/* a run's client: by their link on the server, by their own id on the device */
const auKey = c => c.link || c.id;
const auClient = key => clientList().find(c => c.kind !== 'me' && auKey(c) === key);
/* the clients worked out on the device: everyone the server cannot reach */
const auLocalClients = () =>
  clientList().filter(
    c =>
      c.kind !== 'me' &&
      !coArchived(c) &&
      !c.paused &&
      // with an account a rule never runs on a Sample client: it would fill the coach's own To do and use their Ember AI
      ((c.kind === 'sample' && !coachingOn()) || c.kind === 'manual' || (c.kind === 'live' && !auServer())),
  );

/* what the device knows of one client for the rules: the same things the server reads, from the shared copy */
function auCtx(c) {
  const rec = coMeta(c.id),
    k = rec.ck,
    l = c.link ? CG.clients.find(x => x.id === c.link) : null,
    since = (l && l.accepted_at) || rec.since || '',
    cks = c.kind === 'live' && c.link ? (CG.inbox2 || []).filter(x => x.link_id === c.link) : ckList(c),
    view = c.view || {};
  return {
    link: {
      id: auKey(c),
      status: 'active',
      accepted_at: since,
      share: c.share || { food: true, training: true, weight: true, recovery: true },
    },
    name: c.name,
    st: c.st || {},
    wts: (view.profile && view.profile.wts) || [],
    assign: {
      checkin: k && k.qs && k.qs.length ? { form: { qs: k.qs }, wd: k.wd || 0, every: k.every || 1 } : null,
      phases: rec.phases || null,
    },
    cks: cks.map(x => ({
      id: x.id,
      kind: x.kind,
      week: x.week,
      created_at: x.created_at,
      feedback_at: x.feedback_at || (x.feedback ? x.created_at : null),
    })),
    lastPhoto: '',
    dob: auDob(cks),
    today: today(),
  };
}
/* the date of birth a client gave in their consultation, to a question linked to it: the birthday rule's only source */
function auDob(cks) {
  for (const k of cks
    .filter(x => x.kind === 'consult')
    .sort((a, b) => (String(a.created_at || a.week) < String(b.created_at || b.week) ? 1 : -1)))
    for (const a of k.answers || [])
      if (a && a.f === 'dob' && /^\d{4}-\d\d-\d\d$/.test(String(a.a || ''))) return String(a.a);
  return '';
}
/* who a rule would apply to today: for the rule's card, before and after it is switched on */
const auWho = r =>
  clientList()
    .filter(c => c.kind !== 'me' && !coArchived(c) && !c.paused && (c.kind !== 'live' || c.link || !auServer()))
    .filter(c => autoOccasion(r, auCtx(c)));

/* ----- signed in: the server's rules and runs ----- */
/* what the rules hold now, to tell whether a look at the server changed anything worth drawing; the minute is in it
   because rows on the desk come and go with the time of day */
const auMark = () => JSON.stringify([AU.auto, AU.rules, AU.runs, Math.floor(Date.now() / 60000)]);
async function auLoad(force) {
  if (!auServer() || AU.busy || (AU.rules && !force)) return;
  AU.busy = true;
  try {
    const api = await cgApi();
    let auto = await api.auto();
    if (!auto.moved) {
      // the rules this coach kept on the device move to the server, once
      const old = auLocalRules();
      if (old.length)
        await api.rulesAdd(
          old.slice(0, 30).map((r, i) => ({
            kind: r.kind,
            n: r.n || 0,
            act: r.act,
            body: r.body || '',
            arg: r.arg || {},
            enabled: !!r.enabled,
            ask: r.act === 'draft' ? true : !!r.ask,
            pos: i,
          })),
        );
      await api.autoSet({ moved: true, paused: auto.paused, off_links: auto.off_links });
      auto = { ...auto, moved: true };
    }
    AU.auto = auto;
    AU.rules = await api.rules();
    // the server runs the rules every fifteen minutes; opening Ember asks it to look now as well
    if (AU.rules.some(r => r.enabled) && !auto.paused) await api.rulesRunNow().catch(() => {});
    AU.runs = await api.runs();
    auMerge();
  } catch (e) {}
  AU.busy = false;
  auDraftAll();
}
/* a form or habit a rule gave a live client is written into the coach's own record of them, as if set by hand */
function auSet(c, rule) {
  const rec = recOf(c.id),
    a = rule.arg || {};
  if (rule.act === 'habit' && a.h && a.h.id) {
    rec.habits = rec.habits || [];
    if (!rec.habits.some(h => h.id === a.h.id)) rec.habits = rec.habits.concat([a.h]).slice(0, 20);
  }
  if (rule.act === 'form' && a.form && a.fk)
    rec[a.fk === 'checkin' ? 'ck' : a.fk] = { ...a.form, wd: a.wd || 0, every: a.every || 1 };
}
function auMerge() {
  const seen = new Set(CO.autoMerged || []);
  let ch = false;
  for (const r of AU.runs) {
    if (r.state !== 'sent' || (r.act !== 'habit' && r.act !== 'form') || seen.has(r.id)) continue;
    seen.add(r.id);
    ch = true;
    const c = auClient(r.link_id),
      rule = (AU.rules || []).find(x => x.id === r.rule_id);
    if (c && rule) auSet(c, rule);
  }
  if (ch) {
    CO.autoMerged = [...seen].slice(-300);
    saveCO();
  }
}

/* ----- on the device: sample clients, clients tracked by hand, and everyone when not signed in ----- */
let AU_AT = 0;
function auLocalRun() {
  if (Date.now() - AU_AT < 30000) return false;
  AU_AT = Date.now();
  if (!isCoach() || DEMO || LENS || auPaused()) return false;
  const rules = auRules().filter(r => r.enabled);
  if (!rules.length) return false;
  const runs = (CO.autoRuns = CO.autoRuns || []),
    done = new Set(runs.map(r => r.rule_id + ':' + r.link_id + ':' + r.occ)),
    made = autoPlan({ rules, clients: auLocalClients().map(auCtx), done, off: auOffAll() });
  if (!made.length) return false;
  const quiet = autoIsQuiet(new Date().getHours());
  for (const m of made) {
    const r = { ...m, id: 'l' + newId(), local: 1, auto: false, created_at: new Date().toISOString(), done_at: null };
    runs.unshift(r);
    if (r.state === 'queued' && !quiet) auLocalDo(r, null, true);
  }
  // anything held for quiet hours goes the next time the app looks outside them
  if (!quiet) for (const r of runs) if (r.state === 'queued') auLocalDo(r, null, true);
  CO.autoRuns = runs.slice(0, 150);
  saveCO();
  auDraftAll();
  return true;
}
/* what a rule does for a client on the device: kept on the device, and for a sample client sent to nobody */
function auLocalDo(r, body, auto) {
  const c = auClient(r.link_id),
    rule = auRules().find(x => x.id === r.rule_id) || {},
    words = String(body != null ? body : r.body || '').trim();
  r.done_at = new Date().toISOString();
  if (!c) {
    r.state = 'gone';
    saveCO();
    return 'gone';
  }
  // marked first: a tab closed in the middle must not do it twice
  r.state = 'sent';
  r.body = words;
  r.auto = !!auto;
  saveCO();
  if (r.act === 'coach') return 'sent'; // a note for the coach: done, and nothing goes to the client
  auSet(c, rule);
  if (words) {
    const rec = recOf(c.id),
      base = c.kind === 'sample' ? threadOf(c) : rec.thread || legacyMsgs(rec.msgs);
    rec.thread = base.concat([{ ...mkMsg('c', words), ...(auto ? { a: 1 } : {}) }]).slice(-CHAT_MAX);
    rec.seen = Date.now();
  }
  saveCO();
  return 'sent';
}

/* ----- Ember AI's drafts: written here, with the coach's own allowance, and always waiting for the coach ----- */
async function auDraft(r) {
  const c = auClient(r.link_id);
  let text = '';
  // only once the coach has said yes to Ember AI: a rule never asks them that question by itself
  const aiOk = AI.sample && (consentOf(CONSENT).ai === true || !guided());
  if (c && aiOk && !(c.kind === 'sample' && coachingOn()))
    try {
      if (r.kind === 'answered') {
        if (c.kind === 'live') await cgCkLoad(c);
        const list = ckList(c),
          k = list.find(x => 'a' + x.id === r.occ),
          prev = k && list.find(x => x.week < k.week && x.feedback);
        if (k) {
          const a = await AI.sample.json([
            'checkin_read',
            {
              name: c.name,
              figures:
                Object.entries(k.figures || {})
                  .map(([l, v]) => l + ': ' + v)
                  .join('; ') || 'none shared',
              answers: k.answers.map(x => x.q + '\n' + (x.a || '(no answer)')).join('\n\n'),
              last: (prev ? prev.feedback.slice(0, 600) : '') + coTone(),
            },
          ]);
          text = String((a && a.reply) || '');
        }
      } else {
        const st = c.st || {},
          rule = auRules().find(x => x.id === r.rule_id) || {},
          why = AUTO_KINDS[r.kind] ? AUTO_KINDS[r.kind].when(rule.n || AUTO_KINDS[r.kind].n) : '';
        const a = await AI.sample.json(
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
              p9: 'not given', // a recovery score may be a watch's: not sent on
              p10:
                [why]
                  .concat(alertsFor(st).filter(x => !/recovery/i.test(x)))
                  .filter(Boolean)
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
        text = String((a && a.text) || '');
      }
    } catch (e) {}
  text = text.trim().slice(0, 4000);
  if (r.local) {
    r.state = 'pending';
    r.body = text;
    saveCO();
  } else
    try {
      await (await cgApi()).runDrafted(r.id, text);
      r.state = 'pending';
      r.body = text;
    } catch (e) {}
}
/* a few at a time, so one opening of Ember never spends much of the coach's allowance */
async function auDraftAll() {
  if (AU.drafting) return;
  const todo = auRuns()
    .filter(r => r.state === 'drafting')
    .slice(0, 5);
  if (!todo.length) return;
  AU.drafting = true;
  try {
    for (const r of todo) await auDraft(r);
  } catch (e) {}
  AU.drafting = false;
  if (!sheets.length) render();
  else auRedraw();
}

/* ----- the queue: what the rules prepared and wait for the coach to send ----- */
function auQueue() {
  const out = [];
  for (const r of auRuns()) {
    if (r.state !== 'pending' && r.state !== 'drafting') continue;
    const c = auClient(r.link_id);
    if (!c || coArchived(c)) continue;
    if (r.act === 'coach') {
      out.push(auNoteRow(r, c));
      continue;
    }
    const k = AUTO_KINDS[r.kind] || { name: 'A rule' },
      ai = r.act === 'draft',
      key = esc(String(r.id)),
      empty = !String(r.body || '').trim() && (ai || r.act === 'msg' || r.act === 'remind');
    out.push({
      id: 'rule:' + r.id,
      pri: c.kind === 'sample' ? 8 : 50,
      c,
      tone: 'gold',
      what:
        k.name +
        ': ' +
        (r.state === 'drafting'
          ? 'Ember AI is writing a reply'
          : ai
            ? empty
              ? 'a reply to write'
              : "Ember AI's draft is ready"
            : AUTO_ACTS[r.act].name.toLowerCase() + ', ready to go'),
      why:
        r.state === 'drafting'
          ? 'It will wait here for you.'
          : String(r.body || '').slice(0, 90) ||
            (ai ? 'Ember AI is off, or could not write it this time.' : 'Write it in your own words.'),
      go: r.state === 'drafting' || empty ? 'Write it' : r.kind === 'answered' && ai ? 'Review' : 'Send',
      act:
        r.state === 'drafting' || empty || (r.kind === 'answered' && ai)
          ? `data-act="runEdit" data-id="${key}"`
          : `data-act="runSend" data-id="${key}"`,
      alt: `${r.state === 'drafting' || empty || (r.kind === 'answered' && ai) ? '' : `<button class="btn sm ghost opt" data-act="runEdit" data-id="${key}">Change</button>`}<button class="btn sm ghost" data-act="runSkip" data-id="${key}">Skip</button>`,
      fixed: true,
    });
  }
  return out;
}
/* a "Remind me" rule's note: in the coach's To do on the day, marked done by the coach, never sent to anyone */
function auNoteRow(r, c) {
  const k = AUTO_KINDS[r.kind] || { name: 'A rule' },
    key = esc(String(r.id));
  return {
    id: 'rule:' + r.id,
    pri: c.kind === 'sample' ? 8 : 50,
    c,
    tone: 'gold',
    what: 'A reminder for you',
    why: String(r.body || '').slice(0, 120) || k.name,
    go: 'Done',
    act: `data-act="runDone" data-id="${key}"`,
    alt: `<button class="btn sm ghost" data-act="runSkip" data-id="${key}">Skip</button>`,
    fixed: true,
  };
}
A.runDone = async ({ id }) => {
  const r = auFind(id);
  if (!r || r.act !== 'coach' || r.state !== 'pending') return;
  if (r.local) auLocalDo(r, null, false);
  else
    try {
      r.state = await (await cgApi()).runSend(r.id);
    } catch (e) {
      return toast('That could not be changed. Check your connection and try again.');
    }
  toast('Marked done.');
  auRedraw();
};
A.runSend = async ({ id }) => {
  const r = auFind(id);
  if (!r || (r.state !== 'pending' && r.state !== 'queued')) return;
  const c = auClient(r.link_id),
    first = c ? c.name.split(' ')[0] : 'them';
  let state;
  if (r.local) state = auLocalDo(r, null, false);
  else
    try {
      state = await (await cgApi()).runSend(r.id);
      r.state = state;
      if (state === 'sent' && c && (r.act === 'habit' || r.act === 'form')) {
        const rule = (AU.rules || []).find(x => x.id === r.rule_id);
        if (rule) auSet(c, rule);
        CO.autoMerged = (CO.autoMerged || []).concat([r.id]).slice(-300);
        saveCO();
      }
      if (c && c.link) cgMsgs().catch(() => {});
    } catch (e) {
      return toast('That did not send. Check your connection and try again.');
    }
  toast(
    state === 'sent'
      ? c && c.kind === 'sample'
        ? first + ' is a sample client, so it was kept on this device and sent to nobody.'
        : 'Sent to ' + first + '.'
      : state === 'gone'
        ? first + ' is no longer linked to you, so it was not sent.'
        : 'Not sent.',
  );
  auRedraw();
};
A.runSkip = async ({ id }) => {
  const r = auFind(id);
  if (!r) return;
  if (r.local) {
    r.state = 'skipped';
    r.done_at = new Date().toISOString();
    saveCO();
  } else
    try {
      await (await cgApi()).runMark(r.id, 'skipped');
      r.state = 'skipped';
    } catch (e) {
      return toast('That could not be changed. Check your connection and try again.');
    }
  auRedraw();
};
/* take it to change in the coach's own words: a check-in reply opens the check-in, anything else the conversation */
A.runEdit = async ({ id }) => {
  const r = auFind(id),
    c = r && auClient(r.link_id);
  if (!r || !c) return;
  if (r.local) {
    r.state = 'edited';
    r.done_at = new Date().toISOString();
    saveCO();
  } else
    try {
      await (await cgApi()).runMark(r.id, 'edited');
      r.state = 'edited';
    } catch (e) {
      return toast('That could not be opened. Check your connection and try again.');
    }
  const text = String(r.body || ''),
    ckId = r.kind === 'answered' && /^a/.test(r.occ) ? r.occ.slice(1) : '';
  if (ckId) {
    closeAll();
    await rvTo({ id: ckId, link_id: ckLink(c) });
    const box = $('#ckReply');
    if (box && text && !box.value.trim()) {
      box.value = text;
      const sum = $('#ckSum');
      if (sum)
        sum.innerHTML = `<p class="tiny muted">A draft reply is in the box below. It is Ember AI's wording: read it, change it, and send it only when it says what you mean.</p>`;
    }
    return;
  }
  closeAll();
  chatWith(c.id, text);
};

/* ----- the Automations screen ----- */
const auArgWords = r => {
  const a = r.arg || {};
  if (r.act === 'form') return a.form ? 'Form: ' + (a.form.title || FORM_KINDS[a.fk] || 'a form') : '';
  if (r.act === 'habit') return a.h ? 'Habit: ' + a.h.n : '';
  if (r.act === 'item') return a.title ? 'From your library: ' + a.title : '';
  return '';
};
const auChk = (act, attrs, on, label, sub = '', off = false) =>
  `<button class="chk" data-act="${act}" ${attrs} aria-pressed="${!!on}" ${off ? 'disabled' : ''}><span class="tb">${on ? ic('check') : ''}</span><span>${label}${sub ? `<small class="muted" style="display:block;font-weight:400">${sub}</small>` : ''}</span></button>`;
function auRuleCard(r) {
  const k = AUTO_KINDS[r.kind],
    a = AUTO_ACTS[r.act];
  if (!k || !a) return '';
  const who = r.enabled && !auPaused() ? auWho(r) : [],
    ai = r.act === 'draft';
  return `<div class="card stack au-rule" style="gap:8px"><div class="between"><span><b>${esc(k.name)}</b><span class="muted"> · ${esc(a.name)}</span></span><button class="icon-btn" data-act="auDel" data-id="${esc(r.id)}" aria-label="Remove this rule">${ic('x')}</button></div>
    <p class="tiny muted">${esc(k.when(r.n))}</p>
    ${ai ? `<p class="small">${esc(a.does)}</p>` : r.body ? `<p class="small" style="white-space:pre-wrap">${esc(r.body)}</p>` : ''}
    ${auArgWords(r) ? `<p class="small">${esc(auArgWords(r))}</p>` : ''}
    ${r.enabled && !auPaused() ? `<p class="tiny muted">${who.length ? 'Applies today to ' + esc((names => (who.length > 4 ? names.join(', ') + ' and ' + (who.length - 4) + ' more' : cgList(names)))(who.slice(0, 4).map(c => c.name.split(' ')[0] + (c.kind === 'sample' ? ' (Sample)' : '')))) : 'Applies to nobody today.'}</p>` : ''}
    <div class="two">${auChk('auFlip', `data-id="${esc(r.id)}" data-k="enabled"`, r.enabled, 'On')}${r.act === 'coach' ? '<span class="tiny muted" style="align-self:center">For your eyes only</span>' : auChk('auFlip', `data-id="${esc(r.id)}" data-k="ask"`, ai || r.ask, 'Ask me first', ai ? 'Always, for Ember AI' : '', ai)}</div>
    <button class="link" data-act="auEdit" data-id="${esc(r.id)}" style="align-self:flex-start">Change</button></div>`;
}
function auBody() {
  const rules = auRules(),
    runs = auRuns(),
    srv = auServer(),
    log = runs.filter(r => r.state !== 'pending' && r.state !== 'drafting').slice(0, 15),
    off = new Set(auOffAll()),
    people = clientList().filter(c => c.kind !== 'me' && !coArchived(c) && (c.kind !== 'live' || c.link || !srv));
  return `<p class="small">${srv ? 'Your rules run on Ember every fifteen minutes, whether or not you have Ember open.' : 'Your rules are checked whenever you have Ember open.'} With "Ask me first" on, what a rule prepares waits under Needs you list for you to send, change or skip. Ember AI's drafts always wait for you.</p>
    ${auChk('auPause', '', auPaused(), 'Pause every rule', 'Nothing new is prepared or sent until you turn this off')}
    ${rules.length ? `<div class="grp">Your rules</div>${rules.map(auRuleCard).join('')}` : ''}
    <button class="btn" data-act="auEdit">${ic('plus')} Add a rule</button>
    <div class="grp">Ready-made sets</div>
    <p class="tiny muted">Each set adds its rules with "Ask me first" on and starter words to rewrite as your own.</p>
    <div class="list">${Object.entries(AUTO_SETS)
      .map(
        ([id, s]) =>
          `<button class="res" data-act="auSet" data-id="${id}"><span class="n">${esc(s.name)}</span><span class="k">${ic('plus')}</span><span class="s" style="white-space:normal">${esc(s.about)}</span></button>`,
      )
      .join('')}</div>
    ${
      people.length
        ? `<div class="grp">Who your rules leave alone</div><div class="card" style="padding:4px 14px">${people
            .map(c =>
              auChk(
                'auOffFlip',
                `data-key="${esc(auKey(c))}"`,
                off.has(auKey(c)),
                esc(c.name) + (c.kind === 'sample' ? ' <span class="pill">Sample</span>' : ''),
              ),
            )
            .join('')}</div>`
        : ''
    }
    ${
      log.length
        ? `<div class="grp">What your rules did</div><section class="card" style="padding:4px 14px">${log
            .map(r => {
              const c = auClient(r.link_id),
                k = AUTO_KINDS[r.kind];
              return `<div class="entry" style="cursor:default"><span class="n" style="font-weight:500">${esc((k ? k.name : 'A rule') + ': ' + (c ? c.name : 'a client who left'))}</span><span class="k"></span><span class="s">${niceDate(dkey(new Date(r.done_at || r.created_at)))} · ${esc(r.act === 'coach' && r.state === 'sent' ? 'Done' : AUTO_RUN_WORDS[r.state] || r.state)}${r.state === 'sent' && r.act !== 'coach' ? (r.auto ? ', by itself' : ', by you') : ''}${c && c.kind === 'sample' ? ' · Sample, sent to nobody' : ''}</span></div>`;
            })
            .join('')}</section>`
        : ''
    }
    ${srv ? '<p class="tiny muted">Clients can mute what your rules send by themselves, and nothing automatic reaches them in their quiet hours (9 pm to 8 am unless they change it). A message a rule sent by itself is marked Scheduled for them.</p>' : ''}`;
}
A.coRules = () => {
  openSheet(`${sh('Automations')}<div class="sheet-b" id="rulesBody" data-tour="rules.body">${auBody()}</div>`, true);
  if (auServer()) auLoad(true).then(auRedraw);
};
function auRedraw() {
  AU_AT = 0; // the rules changed: the device looks again at once
  const b = $('#rulesBody');
  if (b) b.innerHTML = auBody();
  render();
}
/* ----- changing the rules ----- */
let AU_SOON = 0;
async function auSave(rule) {
  if (auServer()) {
    const api = await cgApi(),
      row = {
        kind: rule.kind,
        n: rule.n,
        act: rule.act,
        body: rule.body,
        arg: rule.arg || {},
        enabled: rule.enabled,
        ask: rule.act === 'draft' ? true : rule.ask,
      };
    if (rule.id && (AU.rules || []).some(r => r.id === rule.id)) await api.ruleSet(rule.id, row);
    else await api.rulesAdd([{ ...row, pos: (AU.rules || []).length }]);
    AU.rules = await api.rules();
    // the server looks at a new or changed rule at once, so what it prepares is in the To do list now
    clearTimeout(AU_SOON);
    AU_SOON = setTimeout(() => auLoad(true).then(auRedraw), 400);
  } else {
    const list = auLocalRules();
    const at = list.findIndex(r => r.id === rule.id);
    const row = {
      ...rule,
      id: rule.id || newId(),
      ask: rule.act === 'draft' ? true : rule.ask,
      pos: at >= 0 ? at : list.length,
    };
    if (at >= 0) list[at] = row;
    else list.push(row);
    CO.autoRules = list.slice(0, 40);
    saveCO();
  }
}
A.auFlip = async ({ id, k }) => {
  const r = auRules().find(x => String(x.id) === id);
  if (!r || (k === 'ask' && (r.act === 'draft' || r.act === 'coach'))) return;
  try {
    await auSave({ ...r, [k]: !r[k] });
  } catch (e) {
    return toast('That did not save. Check your connection and try again.');
  }
  auRedraw();
  if (k === 'ask' && r.ask)
    toast(
      auServer()
        ? 'This rule now sends by itself, outside quiet hours.'
        : 'This rule now sends by itself while you have Ember open.',
    );
};
A.auDel = async ({ id }) => {
  try {
    if (auServer()) {
      await (await cgApi()).ruleDel(id);
      AU.rules = (AU.rules || []).filter(r => r.id !== id);
      AU.runs = AU.runs.filter(r => r.rule_id !== id);
    } else {
      CO.autoRules = auLocalRules().filter(r => r.id !== id);
      saveCO();
    }
  } catch (e) {
    return toast('That could not be removed. Check your connection and try again.');
  }
  auRedraw();
};
A.auPause = async () => {
  const on = !auPaused();
  try {
    if (auServer()) {
      await (await cgApi()).autoSet({ paused: on, off_links: AU.auto.off_links || [], moved: true });
      AU.auto.paused = on;
    } else {
      CO.autoPaused = on;
      saveCO();
    }
  } catch (e) {
    return toast('That did not save. Check your connection and try again.');
  }
  auRedraw();
  toast(on ? 'Every rule is paused.' : 'Your rules are running again.');
};
A.auOffFlip = async ({ key }) => {
  const off = new Set(auOffAll());
  if (off.has(key)) off.delete(key);
  else off.add(key);
  try {
    if (auServer()) {
      // the server knows only clients with an account; the others are kept on the device
      const live = [...off].filter(x => CG.clients.some(l => l.id === x));
      await (await cgApi()).autoSet({ paused: !!AU.auto.paused, off_links: live, moved: true });
      AU.auto.off_links = live;
      CO.autoOff = [...off].filter(x => !live.includes(x));
    } else CO.autoOff = [...off];
    saveCO();
  } catch (e) {
    return toast('That did not save. Check your connection and try again.');
  }
  auRedraw();
};
const auOffAll = () => (auServer() ? (AU.auto.off_links || []).concat(CO.autoOff || []) : CO.autoOff || []);
A.auSet = async ({ id, noWelcome }) => {
  const s = AUTO_SETS[id];
  if (!s) return;
  const have = auRules(),
    add = s.rules.filter(
      x =>
        // a coach whose starter already welcomes each new client is not given a second welcome by a rule
        !(noWelcome && x.kind === 'joined' && x.n === 0 && x.act === 'msg') &&
        !have.some(r => r.kind === x.kind && r.act === x.act && (r.n || 0) === (x.n ?? AUTO_KINDS[x.kind].n)),
    );
  if (!add.length) return toast('Every rule in that set is already in your list.');
  try {
    for (const x of add)
      await auSave({
        kind: x.kind,
        n: x.n ?? AUTO_KINDS[x.kind].n,
        act: x.act,
        body: x.act === 'draft' ? '' : x.text || (x.act === 'coach' ? AUTO_COACH : AUTO_START[x.kind]),
        arg: {},
        enabled: true,
        ask: true,
      });
  } catch (e) {
    return toast('That did not save. Check your connection and try again.');
  }
  auRedraw();
  toast(add.length + ' rule' + (add.length === 1 ? '' : 's') + ' added, each asking you first.');
};
/* the editor: when, do, and the words */
let AUE = null;
A.auEdit = async ({ id } = {}) => {
  const r = id ? auRules().find(x => String(x.id) === id) : null;
  AUE = r
    ? { ...r, arg: { ...(r.arg || {}) } }
    : { kind: 'quiet', n: AUTO_KINDS.quiet.n, act: 'msg', body: AUTO_START.quiet, arg: {}, enabled: true, ask: true };
  if (AUE.act === 'form') await formsLoad().catch(() => {});
  if (AUE.act === 'item' && libOn()) await libLoad().catch(() => {});
  openSheet(
    `${sh(r ? 'Change the rule' : 'A new rule')}<div class="sheet-b" id="aueBody">${auEditBody()}</div><div class="sheet-f"><button class="btn" data-act="auEditSave">${r ? 'Save' : 'Add the rule'}</button></div>`,
    true,
  );
};
function auEditBody() {
  const e = AUE,
    k = AUTO_KINDS[e.kind],
    ai = e.act === 'draft',
    forms = ['checkin', 'consult', 'self'].flatMap(fk =>
      formsOf(fk)
        .map(f => [fk + ':' + f.id, FORM_KINDS[fk] + ': ' + f.title])
        .concat([[fk + ':starter', FORM_KINDS[fk] + ": Ember's starter"]]),
    ),
    items = (LIB.items || []).filter(i => !['book', 'menu'].includes(i.kind));
  const pickForm = e.arg.fk ? e.arg.fk + ':' + (e.arg.id || 'starter') : '';
  return `<label class="f">When<select class="inp" id="aueKind" data-on="aueKind">${Object.entries(AUTO_KINDS)
    .map(([id, x]) => `<option value="${id}" ${id === e.kind ? 'selected' : ''}>${esc(x.name)}</option>`)
    .join('')}</select></label>
    ${k.nIs ? `<label class="f">${esc(k.nIs)}<input class="inp" id="aueN" inputmode="numeric" value="${e.n}" style="max-width:120px"></label>` : ''}
    <p class="tiny muted">${esc(k.when(e.n))}${k.area ? '. Only for clients who share ' + esc(SHARE_LABEL[k.area][0].toLowerCase()) + '.' : '.'}</p>
    <label class="f">Do<select class="inp" id="aueAct" data-on="aueAct">${Object.entries(AUTO_ACTS)
      .map(([id, x]) => `<option value="${id}" ${id === e.act ? 'selected' : ''}>${esc(x.name)}</option>`)
      .join('')}</select></label>
    <p class="tiny muted">${esc(AUTO_ACTS[e.act].does)}</p>
    ${
      e.act === 'form'
        ? `<label class="f">Which form<select class="inp" id="aueForm">${forms.map(([v, l]) => `<option value="${esc(v)}" ${v === pickForm ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`
        : ''
    }
    ${e.act === 'habit' ? `<label class="f">The habit<input class="inp" id="aueHabit" maxlength="200" placeholder="Walk after dinner | Helps you wind down" value="${esc(e.arg.h ? e.arg.h.n + (e.arg.h.why ? ' | ' + e.arg.h.why : '') : '')}"></label>` : ''}
    ${
      e.act === 'item'
        ? items.length
          ? `<label class="f">What to send<select class="inp" id="aueItem">${items.map(i => `<option value="${esc(i.id)}" ${i.id === e.arg.item ? 'selected' : ''}>${esc(i.title)}</option>`).join('')}</select></label>`
          : `<p class="small muted">${libOn() ? 'Your library is empty. Add a lesson or guide to it first.' : 'Sending from your library needs your clients to have their own accounts.'}</p>`
        : ''
    }
    ${
      ai
        ? `<p class="small">Ember AI writes a draft in the style you describe under How you write, from what this client shares. It waits under Needs you: nothing Ember AI writes is sent by itself.</p>`
        : `<label class="f">${e.act === 'coach' ? 'Your note to yourself' : e.act === 'msg' || e.act === 'remind' ? 'Your message' : 'A line to go with it (optional)'}<span class="row" style="gap:8px;align-items:flex-end"><textarea class="inp" id="aueT" rows="4" maxlength="1200">${esc(e.body || '')}</textarea>${dictBtn('#aueT')}</span></label>
      <p class="tiny muted">${e.act === 'coach' ? "Write {name} where the client's first name goes. It shows under Needs you on the day, and they never see it." : "Write {name} where the client's first name goes. These are your words: Ember sends them as you wrote them and adds nothing."}</p>`
    }
    ${e.act === 'coach' ? '' : auChk('aueAsk', '', ai || e.ask, 'Ask me first', ai ? 'Always, for Ember AI' : 'It waits under Needs you until you send it', ai)}`;
}
/* keep what was typed when the editor is drawn again */
function auEditKeep() {
  const e = AUE;
  if ($('#aueN')) e.n = clamp(r0(num($('#aueN').value)), 0, 90);
  if ($('#aueT')) e.body = ($('#aueT').value || '').slice(0, 1200);
  if ($('#aueForm')) {
    const [fk, fid] = $('#aueForm').value.split(':');
    e.arg = { ...e.arg, fk, id: fid };
  }
  if ($('#aueHabit')) e.arg = { ...e.arg, htext: $('#aueHabit').value };
  if ($('#aueItem')) e.arg = { ...e.arg, item: $('#aueItem').value };
}
I.aueKind = el => {
  auEditKeep();
  const was = AUE.kind;
  AUE.kind = el.value;
  AUE.n = AUTO_KINDS[AUE.kind].n;
  // starter words follow the occasion until the coach has written their own
  if (AUE.act !== 'coach' && (!AUE.body || AUE.body === AUTO_START[was])) AUE.body = AUTO_START[AUE.kind];
  $('#aueBody').innerHTML = auEditBody();
};
I.aueAct = async el => {
  auEditKeep();
  const was = AUE.act;
  AUE.act = el.value;
  // a note to the coach and a message to the client start from different words
  if (AUE.act === 'coach' && (!AUE.body || AUE.body === AUTO_START[AUE.kind])) AUE.body = AUTO_COACH;
  else if (was === 'coach' && AUE.act !== 'coach' && (!AUE.body || AUE.body === AUTO_COACH))
    AUE.body = AUTO_START[AUE.kind];
  if (AUE.act === 'form') await formsLoad().catch(() => {});
  if (AUE.act === 'item' && libOn()) await libLoad().catch(() => {});
  $('#aueBody').innerHTML = auEditBody();
};
A.aueAsk = (_, el) => {
  if (AUE.act === 'draft' || AUE.act === 'coach') return;
  AUE.ask = !AUE.ask;
  el.setAttribute('aria-pressed', AUE.ask);
  el.querySelector('.tb').innerHTML = AUE.ask ? ic('check') : '';
};
A.auEditSave = async () => {
  auEditKeep();
  const e = AUE,
    arg = {};
  if (e.act === 'form') {
    const fk = e.arg.fk || 'checkin',
      src = e.arg.id === 'starter' || !e.arg.id ? FORM_STARTERS[fk] : (FORMS || []).find(f => f.id === e.arg.id);
    if (!src) return toast('Choose a form.');
    Object.assign(arg, {
      fk,
      id: e.arg.id || 'starter',
      form: { title: src.title, qs: clone(src.qs) },
      wd: 0,
      every: 1,
    });
  }
  if (e.act === 'habit') {
    const h = LISTS.habits.parse(String(e.arg.htext != null ? e.arg.htext : e.arg.h ? e.arg.h.n : '').trim());
    if (!h) return toast('Write the habit.');
    arg.h = h;
  }
  if (e.act === 'item') {
    const it = (LIB.items || []).find(i => i.id === e.arg.item);
    if (!it) return toast('Choose something from your library.');
    Object.assign(arg, { item: it.id, title: it.title });
  }
  const body = e.act === 'draft' ? '' : String(e.body || '').trim();
  if ((e.act === 'msg' || e.act === 'remind') && body.length < 5) return toast('Write the message the rule sends.');
  if (e.act === 'coach' && body.length < 3) return toast('Write the note for yourself.');
  try {
    await auSave({ ...e, body, arg, ask: e.act === 'coach' ? true : e.ask });
  } catch (x) {
    return toast('That did not save. Check your connection and try again.');
  }
  closeSheet();
  auRedraw();
};
