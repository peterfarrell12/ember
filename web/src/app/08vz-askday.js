/* The Ember AI page's agents (build of 18 December 2026, "Ember AI: the research and the improved feature set":
   https://claude.ai/artifact/CJ9cW9JFWXtZKD9eStSqq5). Three cards on the page, through its own hooks (AI_CARDS,
   AI_TRAY in 08vz-askai.js):
     Your day       the To do as a day's jobs, a draft for each on a press, "Draft the lot" with the count first,
                    and the drafts kept in the coach's own record until the job is done (14 days at most)
     Your numbers   last week's figures as Coach Command counts them, what moved by rules, Ember AI's read of
                    them (every number checked), and the month with a mentor: three changes, kept as a plan
                    whose steps join Your day
     Posts from a call   a pasted transcript, names taken out here, ideas about the topic kept in the content plan
   The rules are in aiday.js; the server's checks in supabase/functions/_shared/agents.js run here again.
   Nothing here sends anything: a draft opens where it belongs, in the box, unsent. */
/* eslint-disable no-undef -- slLead, slOneLoad, slAiVars, aiReplies, aiScrub, slAiMe, SLS, SLO, ckrOn, ckrSt,
   bkModel, mcList, mcSave, memLoad, MEMO and mkPageWords are declared by the files that hold them, where they exist */
const ADY = {
  busy: {},
  lot: false,
  since: null,
  read: null,
  rbusy: false,
  mon: null,
  mbusy: false,
  call: null,
  cbusy: false,
};
const adOn = () => askOn() && !askSeat() && !!(CO && typeof CO === 'object');
function adRec() {
  if (!CO.aiDay || typeof CO.aiDay !== 'object') CO.aiDay = {};
  const r = CO.aiDay;
  if (!Array.isArray(r.d)) r.d = [];
  if (!Array.isArray(r.reads)) r.reads = [];
  return r;
}
const adLeft = () => {
  const m = typeof AIL !== 'undefined' && ailOn() ? AIL.mine : null;
  return m && m.desk ? Math.max(0, m.desk.of - m.desk.used) : null;
};
// on a press: Ember AI's own first-use question comes from AI.sample itself, as it does for Ask
const adAiReady = () => !!AI.sample;

/* ---------- Your day ---------- */
let AD_ROWS = {};
function adJobs() {
  const rec = adRec(),
    rows = coQueue(),
    plan = monthPlanClean(rec.plan),
    steps = monthPlanSteps(plan, today()).map(s => ({ ...s, act: `data-act="adPlan"` }));
  AD_ROWS = {};
  for (const r of rows.concat(steps)) AD_ROWS[r.id] = r;
  const jobs = dayJobs(rows, { drafts: rec.d, steps });
  // a draft goes once its job has (the check-in answered, the message read, the lead moved on). A job put aside
  // with Later keeps its draft, and Sales' drafts wait until Sales has loaded.
  const salesIn = typeof SLS === 'undefined' || SLS.home !== undefined,
    ids = rows
      .map(r => r.id)
      .concat(rec.d.filter(d => queueHidden(d.id) || (d.k === 'lead' && !salesIn)).map(d => d.id)),
    kept = keepDrafts(rec.d, ids, Date.now());
  if (kept.length !== rec.d.length) {
    rec.d = kept;
    saveCO();
  }
  return jobs;
}
function adSince(jobs) {
  if (ADY.since !== null) return ADY.since;
  const rec = adRec();
  ADY.since = sinceLine(rec.seen, jobs);
  rec.seen = jobs.map(j => j.id).slice(0, 200);
  saveCO();
  return ADY.since;
}
function adDayHtml() {
  if (!adOn()) return '';
  const jobs = adJobs(),
    since = adSince(jobs),
    left = adLeft(),
    plan = lotPlan(jobs, left),
    can = adAiReady(),
    row = j => {
      const r = AD_ROWS[j.id] || {},
        kind = JOB_KINDS[j.k],
        d = j.draft,
        busy = ADY.busy[j.id];
      return `<div class="ad-r${d ? ' has' : ''}" data-job="${esc(j.id)}"><div class="ad-h"><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(j.name || 'You')}</b><span class="small ell" style="display:block">${esc(j.what)}${j.why ? `<span class="muted"> · ${esc(j.why)}</span>` : ''}</span></span><span class="row ad-b">${
        kind.draft && !d && can
          ? `<button class="btn sm ghost" data-act="adDraft" data-id="${esc(j.id)}" ${busy || ADY.lot ? 'disabled' : ''}>${ic('spark')} ${busy ? 'Drafting' : 'Draft'}</button>`
          : ''
      }${r.act ? `<button class="btn sm${d ? ' ghost' : ''}" ${r.act}>${esc(r.go || kind.go)}</button>` : ''}</span></div>${
        d
          ? `<div class="ad-d"><p class="small ad-dt">${esc(d.t)}</p><div class="between" style="gap:var(--s2)"><span class="tiny muted">${esc(AI_DRAFTED)} · not sent</span><span class="row" style="gap:6px"><button class="btn sm" data-act="adUse" data-id="${esc(j.id)}">${d.k === 'lead' ? 'Copy and open' : 'Open with this'}</button><button class="icon-btn" data-act="adDrop" data-id="${esc(j.id)}" aria-label="Drop this draft" title="Drop">${ic('x')}</button></span></div></div>`
          : ''
      }</div>`;
    };
  return `<section class="card stack" id="aiDay" data-tour="ai.day"><div class="between"><h2>Your day</h2>${
    plan.n > 1 && can
      ? `<button class="btn sm ember" data-act="adLot" id="adLotBtn" ${ADY.lot ? 'disabled' : ''}>${ic('spark')} ${ADY.lot ? 'Drafting' : 'Draft the lot'}</button>`
      : ''
  }</div><p class="small" id="adLine">${esc(jobsLine(jobs))}</p>${since ? `<p class="tiny ad-since" id="adSince">${esc(since)}</p>` : ''}${
    jobs.length
      ? `<div class="ad-l" id="adList">${jobs.map(row).join('')}</div>`
      : `<p class="empty">Nothing is waiting for you. Check-ins to answer, messages, leads and the steps of your month plan show here.</p>`
  }<p class="tiny muted">${esc(AIDAY_WORDS.dayHow)}${can ? '' : ' Drafting is off while Ember AI is not available.'}</p></section>`;
}
function adDayDraw() {
  const el = $('#aiDay');
  if (!el || S.tab !== 'ai') return;
  el.outerHTML = adDayHtml();
  // Waiting for you counts the drafts too
  const tray = $('#aiTray'),
    h = askTrayHtml();
  if (tray) tray.outerHTML = h;
  else if (h) {
    const main = $('#aiPage .aip-m');
    if (main) main.insertAdjacentHTML('beforeend', h);
  }
}

/* one job's draft: the same request the place it belongs to would make */
async function adDraftOne(id) {
  const k = jobKind(id),
    rec = adRec();
  let d = null;
  if (k === 'ck') {
    const ckid = id.slice(3),
      ck = ckInbox().find(x => String(x.id) === ckid),
      c = ck && ckClient(ck.link_id);
    if (!ck || !c) throw { code: 'gone' };
    const list = ckList(c),
      prev = list.find(x => x.week < ck.week && x.feedback),
      r = await AI.sample.json(
        [
          'checkin_read',
          {
            name: c.name,
            figures:
              Object.entries(ck.figures || {})
                .map(([l, v]) => l + ': ' + v)
                .join('; ') || 'none shared',
            answers: (ck.answers || []).map(x => x.q + '\n' + (x.a || '(no answer)')).join('\n\n'),
            last: (prev ? prev.feedback.slice(0, 600) : '') + coTone(),
          },
        ],
        { cache: false },
      );
    const t = String((r && r.reply) || '').trim();
    if (t) d = { id, k, t, cid: c.id, link: ck.link_id, ck: ck.id };
  } else if (k === 'msg') {
    const c = getClient(id.slice(4));
    if (!c) throw { code: 'gone' };
    const st = c.st || {},
      r = await AI.sample.json(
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
            p9: 'not given', // a recovery score may be a watch's: never sent
            p10:
              alertsFor(st)
                .filter(x => !/recovery|sleep|steps/i.test(x))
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
    const t = String((r && r.text) || '').trim();
    if (t) d = { id, k, t, cid: c.id };
  } else if (k === 'lead') {
    const lid = id.split(':')[1],
      l = typeof slLead === 'function' ? slLead(lid) : null;
    if (!l) throw { code: 'gone' };
    if (!SLS.one[l.id]) await slOneLoad(l.id);
    const r = await AI.sample.json(
        [
          'lead_replies',
          {
            ...slAiVars(l),
            ask: id.split(':')[2] === 'N' ? 'answer their enquiry' : 'get back in touch, as their follow-up is due',
            coach: slAiMe(),
            tone: coTone() || '',
          },
        ],
        { cache: false },
      ),
      list = aiReplies(r);
    if (list.length) d = { id, k, t: list[0].t, lid: l.id };
  }
  if (!d) throw { code: 'bad_reply' };
  rec.d = keepDrafts(
    [{ ...d, t: d.t.slice(0, 4000), at: Date.now() }].concat(rec.d.filter(x => x.id !== id)),
    null,
    Date.now(),
  );
  saveCO();
}
A.adDraft = async ({ id }) => {
  if (!adAiReady() || ADY.busy[id] || ADY.lot) return;
  ADY.busy[id] = true;
  adDayDraw();
  try {
    await adDraftOne(id);
  } catch (e) {
    toast(e && e.code === 'gone' ? 'That job has gone from your list.' : aiError(e));
  }
  delete ADY.busy[id];
  adDayDraw();
  askMeterDraw();
};
/* the count first, then one press for all of it */
A.adLot = () => {
  if (!adAiReady() || ADY.lot) return;
  const jobs = adJobs(),
    p = lotPlan(jobs, adLeft());
  openSheet(
    `${sh('Draft the lot')}<div class="sheet-b stack" id="adLot"><p class="small">${esc(p.words)}</p>${
      p.n
        ? `<button class="btn ember" data-act="adLotGo" id="adLotGo">${ic('spark')} Write ${p.n === 1 ? 'the draft' : p.n + ' drafts'}</button>`
        : ''
    }<button class="btn ghost" data-act="close">Not now</button></div>`,
  );
};
A.adLotGo = async () => {
  if (ADY.lot) return;
  const jobs = adJobs(),
    p = lotPlan(jobs, adLeft()),
    todo = jobs.filter(j => JOB_KINDS[j.k].draft && !j.draft).slice(0, p.n);
  closeSheet();
  if (!todo.length) return;
  ADY.lot = true;
  let done = 0,
    stop = '';
  adDayDraw();
  for (const j of todo) {
    ADY.busy[j.id] = true;
    adDayDraw();
    try {
      await adDraftOne(j.id);
      done++;
    } catch (e) {
      // the allowance gone or Ember AI off stops the rest: the next would only say the same
      if (e && ['desk_limit', 'daily_limit', 'ai_paused', 'ai_off', 'ai_declined'].includes(e.code)) {
        stop = aiError(e);
        delete ADY.busy[j.id];
        break;
      }
    }
    delete ADY.busy[j.id];
  }
  ADY.lot = false;
  adDayDraw();
  askMeterDraw();
  toast(
    (done === 1 ? '1 draft waits for you.' : done + ' drafts wait for you.') +
      (stop ? ' ' + stop : ' Nothing was sent.'),
    done ? 'good' : '',
  );
};
A.adDrop = ({ id }) => {
  const rec = adRec();
  rec.d = rec.d.filter(d => d.id !== id);
  saveCO();
  adDayDraw();
};
/* a draft opens where it belongs, in the box, unsent */
A.adUse = ({ id }) => {
  const d = adRec().d.find(x => x.id === id);
  if (!d) return;
  if (d.k === 'ck') {
    const ck = ckInbox().find(x => String(x.id) === String(d.ck));
    if (!ck) return toast('That check-in has gone from your list.');
    if (typeof ckrOn === 'function' && ckrOn()) {
      const st = ckrSt(ck);
      if (!String(st.overall || '').trim()) st.overall = d.t;
    }
    A.cgInboxOpen({ link: ck.link_id, id: ck.id });
    setTimeout(() => {
      const box = /** @type {HTMLTextAreaElement} */ ($('#ckReply'));
      if (box && !box.value.trim()) {
        box.value = d.t;
        box.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }, 400);
    return toast('In the reply box, not sent. Change it and send it yourself.');
  }
  if (d.k === 'msg') {
    chatWith(d.cid, d.t);
    return toast('In the box, not sent. Change it and send it yourself.');
  }
  if (d.k === 'lead') {
    copyText(d.t, 'Copied. Paste it where you talk to them, then add it to their timeline.');
    SLO.words = d.t;
    SLO.tab = 'talk';
    SLO.dir = 'us';
    A.slOpen({ lead: d.lid });
  }
};
AI_CARDS.push(adDayHtml);
AI_TRAY.push(() => {
  if (!adOn()) return [];
  const n = adRec().d.length;
  return n
    ? [
        {
          icon: 'spark',
          t: n === 1 ? '1 draft from Your day waits for you' : n + ' drafts from Your day wait for you',
          s: 'Each opens where it belongs, in the box, unsent',
          act: 'adShow',
        },
      ]
    : [];
});
A.adShow = () => {
  const el = $('#aiDay');
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

/* ---------- Your numbers ---------- */
const adNumOn = () => adOn() && typeof bkModel === 'function' && isCoach();
function adModel(p) {
  try {
    return bkModel(p);
  } catch (e) {
    return null;
  }
}
function adNumsHtml() {
  if (!adNumOn()) return '';
  const m = adModel('lw');
  if (!m) return '';
  const rows = figRows(m).slice(0, 8),
    moved = movedMost(m),
    rec = adRec(),
    plan = monthPlanClean(rec.plan),
    rd = ADY.read,
    can = adAiReady(),
    quiet = !rows.length || allNought(m);
  return `<section class="card stack" id="aiNums" data-tour="ai.numbers"><div class="between"><h2>Your numbers</h2><span class="tiny muted">${esc(m.r.label || 'Last week')}${m.sample ? ' · <span class="pill">Sample</span>' : ''}</span></div>${
    rows.length
      ? `<div class="ad-figs">${rows
          .map(
            r =>
              `<div class="ad-f"><span class="tiny muted">${esc(r.n)}</span><b class="tn">${esc(r.now)}</b><span class="tiny muted">${esc([r.few ? 'Too few for a rate' : '', r.was ? 'from ' + r.was : '', r.grade].filter(Boolean).join(' · '))}</span></div>`,
          )
          .join('')}</div>${
          moved.length
            ? `<div class="stack" style="gap:4px" id="adMoved"><b class="small">What moved most</b>${moved.map(x => `<span class="small">${ic(x.up ? 'chev-u' : 'chev-d')} ${esc(x.words)}</span>`).join('')}</div>`
            : ''
        }`
      : ''
  }${
    quiet
      ? `<p class="small muted" id="adQuiet">${rows.length ? 'Every figure for last week is nought so far, so there is nothing for Ember AI to read yet.' : 'Nothing is counted for last week yet.'} Your figures fill in from Sales, Finance and your clients as you use them. <button class="link" data-act="cmHalf" data-h="b">Open Business on Coach Command</button></p>`
      : ''
  }${
    rd
      ? `<div class="ad-read" id="adRead"><b class="small">Ember AI’s read</b><ul>${rd.reasons.map(x => `<li class="small">${esc(x)}</li>`).join('')}</ul>${rd.ask ? `<p class="small"><b>A question for you:</b> ${esc(rd.ask)}</p>` : ''}<p class="tiny muted">${esc(AIDAY_WORDS.readGuess)}${rd.left ? ` ${rd.left === 1 ? 'One line was' : rd.left + ' lines were'} taken out for a number Ember did not count or a promise.` : ''}${rd.sample ? ' ' + esc(AIDAY_WORDS.sample) : ''}</p></div>`
      : ''
  }${
    plan
      ? `<div class="ad-plan" id="adPlanCard"><div class="between"><b class="small">Your plan for ${esc(adMonthName(plan.month))}</b><button class="link" data-act="adPlan">Open</button></div>${plan.items.map((x, i) => `<label class="row small ad-st"><input type="checkbox" data-act="adStepDone" data-i="${i}" ${x.done ? 'checked' : ''}> <span>${esc(x.step || x.change)}</span></label>`).join('')}</div>`
      : ''
  }<div class="row" style="gap:var(--s2);flex-wrap:wrap">${
    !quiet && can
      ? `<button class="btn sm ember" data-act="adRead" id="adReadBtn" ${ADY.rbusy ? 'disabled' : ''}>${ic('spark')} ${ADY.rbusy ? 'Reading' : rd ? 'Read it again' : 'Read my week'}</button>`
      : ''
  }${can && !quiet ? `<button class="btn sm ghost" data-act="adMonth" id="adMonthBtn">${ic('target')} Review the month</button>` : ''}${
    rec.reads.length
      ? `<button class="btn sm ghost" data-act="adReads">Earlier reads (${rec.reads.length})</button>`
      : ''
  }</div><p class="tiny muted">${esc(AIDAY_WORDS.numbersHow)}</p></section>`;
}
const adMonthName = k => {
  const [y, mo] = String(k).split('-').map(Number);
  return new Date(Date.UTC(y, (mo || 1) - 1, 1)).toLocaleDateString('en-IE', { month: 'long', timeZone: 'UTC' });
};
function adNumsDraw() {
  const el = $('#aiNums');
  if (el && S.tab === 'ai') el.outerHTML = adNumsHtml();
}
const adTargetsLine = rows =>
  rows
    .filter(r => r.tgt)
    .map(r => r.n + ' ' + r.tgt)
    .join('; ');
A.adRead = async () => {
  if (ADY.rbusy || !adAiReady()) return;
  const m = adModel('lw');
  if (!m) return;
  const rows = figRows(m),
    nums = readNums(m);
  ADY.rbusy = true;
  adNumsDraw();
  try {
    const r = await AI.sample.json(
        [
          'numbers_read',
          {
            period: 'last week (' + (m.r.label || '') + ')',
            figs: figsLine(rows),
            moved:
              movedMost(m)
                .map(x => x.words)
                .join('; ') || 'nothing moved',
            nums: nums.join(','),
            targets: adTargetsLine(rows),
            tone: coTone() || '',
          },
        ],
        { cache: false },
      ),
      got = numbersReadCheck(r, nums);
    if (!got || (!got.reasons.length && !got.ask)) throw { code: 'bad_reply' };
    ADY.read = { ...got, sample: !!m.sample };
    // kept with its figures, so a read is never shown apart from what it read; a sample's never is
    if (!m.sample) {
      const rec = adRec();
      rec.reads = [{ at: Date.now(), p: m.r.label || '', figs: figsLine(rows), reasons: got.reasons, ask: got.ask }]
        .concat(rec.reads)
        .slice(0, READS_MAX);
      saveCO();
    }
  } catch (e) {
    toast(
      e && e.code === 'bad_reply'
        ? 'The read came back with figures Ember did not count, so none is shown. Try again.'
        : aiError(e),
    );
  }
  ADY.rbusy = false;
  adNumsDraw();
  askMeterDraw();
};
A.adReads = () => {
  const list = adRec().reads;
  openSheet(
    `${sh('Earlier reads')}<div class="sheet-b stack" id="adReads">${list
      .map(
        x =>
          `<div class="card stack"><div class="between"><b class="small">${esc(x.p || 'A week')}</b><span class="tiny muted">${esc(new Date(x.at).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' }))}</span></div><p class="tiny muted">${esc(x.figs)}</p><ul>${x.reasons.map(t => `<li class="small">${esc(t)}</li>`).join('')}</ul>${x.ask ? `<p class="small"><b>A question:</b> ${esc(x.ask)}</p>` : ''}</div>`,
      )
      .join(
        '',
      )}<p class="tiny muted">The last ${READS_MAX} are kept in your own record, each with the figures it read.</p></div>`,
  );
};

/* the month with a mentor: three changes, each kept, changed or left, then kept as a plan */
A.adMonth = async () => {
  if (!adAiReady()) return;
  const m = adModel('lm');
  if (!m) return;
  const rows = figRows(m);
  ADY.mon = { busy: true, label: m.r.label || 'Last month', sample: !!m.sample, said: '', items: [], left: 0 };
  adMonthSheet();
  if (!rows.length || allNought(m)) {
    ADY.mon.busy = false;
    ADY.mon.none = true;
    return adMonthDraw();
  }
  const nums = readNums(m),
    rec = adRec();
  try {
    if (typeof memLoad === 'function') await memLoad().catch(() => {});
    const facts = (typeof MEMO !== 'undefined' && Array.isArray(MEMO.rows) ? MEMO.rows : [])
        .filter(r => r.kind === 'fact')
        .map(r => r.t)
        .join('; ')
        .slice(0, 1200),
      r = await AI.sample.json(
        [
          'month_review',
          {
            period: m.r.label || 'last month',
            figs: figsLine(rows),
            moved:
              movedMost(m)
                .map(x => x.words)
                .join('; ') || 'nothing moved',
            nums: nums.join(','),
            targets: adTargetsLine(rows),
            last: monthPlanLast(monthPlanClean(rec.plan)),
            facts,
            tone: coTone() || '',
          },
        ],
        { cache: false },
      ),
      got = monthReviewCheck(r, nums);
    if (!got || !got.items.length) throw { code: 'bad_reply' };
    Object.assign(ADY.mon, got, { items: got.items.map(x => ({ ...x, keep: true })) });
  } catch (e) {
    ADY.mon.err =
      e && e.code === 'bad_reply'
        ? 'The review came back with figures Ember did not count, so none is shown. Try again.'
        : aiError(e);
  }
  ADY.mon.busy = false;
  adMonthDraw();
  askMeterDraw();
};
function adMonthBody() {
  const x = ADY.mon;
  if (!x) return '';
  if (x.busy) return `<div class="busy"><div class="spinner"></div>Reading ${esc(x.label)}</div>`;
  if (x.none)
    return `<p class="small muted">Nothing is counted for ${esc(x.label)} yet, so there is nothing to review.</p>`;
  if (x.err)
    return `<div class="banner">${ic('spark')}<span>${esc(x.err)}</span></div><button class="btn ghost" data-act="adMonth">Try again</button>`;
  return `${x.said ? `<p class="small" id="adSaid">${esc(x.said)}</p>` : ''}${x.items
    .map(
      (it, i) =>
        `<div class="card stack ad-it${it.keep ? '' : ' off'}" data-i="${i}"><div class="between"><b class="small">${i + 1}. Change</b><span class="row" style="gap:6px"><button class="chip" data-act="adItKeep" data-i="${i}" aria-pressed="${!!it.keep}">${it.keep ? 'Kept' : 'Left out'}</button></span></div><textarea class="inp" rows="2" maxlength="200" data-on="adItEd" data-i="${i}" data-f="change" aria-label="What to change">${esc(it.change)}</textarea>${it.figure ? `<p class="tiny muted">Why: ${esc(it.figure)}</p>` : ''}<label class="f tiny">First step this week<textarea class="inp" rows="2" maxlength="200" data-on="adItEd" data-i="${i}" data-f="step">${esc(it.step)}</textarea></label>${it.measure ? `<p class="tiny muted">How you will know: ${esc(it.measure)}</p>` : ''}</div>`,
    )
    .join(
      '',
    )}<p class="tiny muted">${esc(AIDAY_WORDS.monthHow)}${x.left ? ` ${x.left === 1 ? 'One part was' : x.left + ' parts were'} taken out for a number Ember did not count or a promise.` : ''}${x.sample ? ' ' + esc(AIDAY_WORDS.sample) : ''}</p>${
    x.sample
      ? ''
      : `<button class="btn ember" data-act="adPlanSave" id="adPlanSave" ${x.items.some(i => i.keep) ? '' : 'disabled'}>Keep as my plan for ${esc(adMonthName(today().slice(0, 7)))}</button>`
  }`;
}
function adMonthSheet() {
  openSheet(`${sh('Review the month')}<div class="sheet-b stack" id="adMonth">${adMonthBody()}</div>`);
}
function adMonthDraw() {
  const el = $('#adMonth');
  if (el) el.innerHTML = adMonthBody();
}
A.adItKeep = ({ i }) => {
  const it = ADY.mon && ADY.mon.items[+i];
  if (!it) return;
  it.keep = !it.keep;
  adMonthDraw();
};
I.adItEd = el => {
  const it = ADY.mon && ADY.mon.items[+el.dataset.i],
    f = el.dataset.f;
  if (it && (f === 'change' || f === 'step')) it[f] = el.value;
};
A.adPlanSave = () => {
  const x = ADY.mon;
  if (!x || x.sample) return;
  const plan = monthPlanClean({ month: today().slice(0, 7), at: Date.now(), items: x.items.filter(i => i.keep) });
  if (!plan) return toast('Keep at least one change, with words in it.');
  adRec().plan = plan;
  saveCO();
  closeSheet();
  toast('Kept as your plan. Its first steps are on Your day.', 'good');
  if (S.tab === 'ai') render();
};
A.adPlan = () => {
  const plan = monthPlanClean(adRec().plan);
  if (!plan) return;
  openSheet(
    `${sh('Your plan for ' + esc(adMonthName(plan.month)))}<div class="sheet-b stack" id="adPlanSheet">${plan.items
      .map(
        (x, i) =>
          `<div class="card stack"><b class="small">${esc(x.change)}</b><label class="row small ad-st"><input type="checkbox" data-act="adStepDone" data-i="${i}" ${x.done ? 'checked' : ''}> <span>${esc(x.step)}</span></label>${x.measure ? `<p class="tiny muted">How you will know: ${esc(x.measure)}</p>` : ''}</div>`,
      )
      .join(
        '',
      )}<p class="tiny muted">Kept in your own record. Next month’s review is told which first steps were done.</p><button class="btn ghost" data-act="adPlanDrop">Put this plan away</button></div>`,
  );
};
A.adStepDone = ({ i }, el) => {
  const rec = adRec(),
    plan = monthPlanClean(rec.plan);
  if (!plan || !plan.items[+i]) return;
  plan.items[+i].done = !!(/** @type {HTMLInputElement} */ (el).checked);
  rec.plan = plan;
  saveCO();
  if (S.tab === 'ai') adDayDraw();
};
A.adPlanDrop = () => {
  delete adRec().plan;
  saveCO();
  closeSheet();
  if (S.tab === 'ai') render();
};
AI_CARDS.push(adNumsHtml);

/* ---------- posts from a sales call ---------- */
function adCallHtml() {
  if (!adOn() || !adAiReady()) return '';
  return `<section class="card stack" id="aiCall" data-tour="ai.call"><div class="between"><h2>Posts from a call</h2><span class="src e">Ember AI</span></div><p class="small">Paste the words of a sales call and get ideas for posts about what people ask, kept in your content plan. Never about the person.</p><button class="btn sm ghost" data-act="adCall" id="adCallBtn" style="align-self:flex-start">${ic('edit')} Paste a call</button></section>`;
}
A.adCall = () => {
  ADY.call = { t: '', names: '', ok: false, got: null };
  openSheet(`${sh('Posts from a call')}<div class="sheet-b stack" id="adCall">${adCallBody()}</div>`);
  sheets[sheets.length - 1]._onClose = () => (ADY.call = null); // the words are never kept
};
function adCallBody() {
  const x = ADY.call;
  if (!x) return '';
  if (x.got)
    return `<p class="banner mk-ai">${ic('spark')}<span><b>${esc(AI_DRAFTED)}.</b> Keep the ones you want and make them yours.${x.got.dropped.length ? ` It left out ${x.got.dropped.length === 1 ? 'a part' : 'some parts'} that named someone or read as a promise or a claim.` : ''}</span></p>${x.got.ideas
      .map(
        (it, i) =>
          `<div class="card stack ad-idea" data-i="${i}"><div class="between"><b>${esc(it.title)}</b><span class="tiny muted">${esc(typeof contentPf === 'function' ? contentPf(it.platform) : it.platform)}</span></div>${it.hook ? `<p class="small"><b>${esc(it.hook)}</b></p>` : ''}<p class="small" style="white-space:pre-wrap">${esc(it.caption)}</p>${it.from ? `<p class="tiny muted">From: ${esc(it.from)}</p>` : ''}${it.kept ? `<p class="tiny mk-ok">${ic('check')} In your content plan as an Idea.</p>` : `<div class="row" style="gap:6px"><button class="btn sm ghost" data-act="adIdeaKeep" data-i="${i}">Keep as an idea</button><button class="btn sm ghost" data-act="adIdeaCopy" data-i="${i}">${ic('copy')} Copy</button></div>`}</div>`,
      )
      .join('')}<p class="tiny muted">The call’s words were not kept.</p>`;
  return `<p class="small">${esc(AIDAY_WORDS.callHow)}</p><label class="f">The call’s words<textarea class="inp" id="adCallT" rows="8" maxlength="${CALL_TR_MAX}" data-on="adCallT" placeholder="Paste the transcript here">${esc(x.t)}</textarea></label><label class="f">${esc(AIDAY_WORDS.callNames)}<input class="inp" id="adCallN" maxlength="200" data-on="adCallN" value="${esc(x.names)}" placeholder="Such as: Aoife, Brian"></label><label class="row small" style="gap:var(--s2);align-items:flex-start"><input type="checkbox" id="adCallOk" data-act="adCallOk" ${x.ok ? 'checked' : ''}> <span>${esc(AIDAY_WORDS.callTick)}</span></label><button class="btn ember" data-act="adCallGo" id="adCallGo" ${x.ok && !ADY.cbusy ? '' : 'disabled'}>${ic('spark')} ${ADY.cbusy ? 'Reading' : 'Give me ideas'}</button>`;
}
function adCallDraw() {
  const el = $('#adCall');
  if (el) el.innerHTML = adCallBody();
}
I.adCallT = el => ADY.call && (ADY.call.t = el.value);
I.adCallN = el => ADY.call && (ADY.call.names = el.value);
A.adCallOk = (_, el) => {
  if (!ADY.call) return;
  ADY.call.ok = !!(/** @type {HTMLInputElement} */ (el).checked);
  const b = /** @type {HTMLButtonElement} */ ($('#adCallGo'));
  if (b) b.disabled = !ADY.call.ok;
};
A.adCallGo = async () => {
  const x = ADY.call;
  if (!x || !x.ok || ADY.cbusy || !adAiReady()) return;
  const ready = callReady(x.t, x.names, scrubNames);
  if (ready.short) return toast('Paste more of the call: there is too little to find anything in.');
  ADY.cbusy = true;
  adCallDraw();
  try {
    if (typeof memLoad === 'function') await memLoad().catch(() => {});
    const avoid = (typeof MEMO !== 'undefined' && Array.isArray(MEMO.rows) ? MEMO.rows : [])
        .filter(r => r.kind === 'avoid')
        .map(r => r.t)
        .join(', '),
      r = await AI.sample.json(
        [
          'call_content',
          {
            transcript: ready.t,
            page: typeof mkPageWords === 'function' ? mkPageWords() : '',
            avoid,
            tone: coTone() || '',
          },
        ],
        { cache: false },
      ),
      // the names never left this device, so the check that drops an idea naming someone runs here
      got = callContentCheck(r, ready.names);
    if (!got || !got.ideas.length) throw { code: got && got.dropped.length ? 'all_dropped' : 'bad_reply' };
    if (ADY.call === x) {
      x.got = got;
      x.t = ''; // the words go as soon as they are read
    }
  } catch (e) {
    toast(
      e && e.code === 'all_dropped'
        ? 'Every idea named someone or read as a promise or a claim, so none is shown. Try again.'
        : e && e.code === 'bad_reply'
          ? 'Nothing usable came back. Try again.'
          : aiError(e),
    );
  }
  ADY.cbusy = false;
  adCallDraw();
  askMeterDraw();
};
A.adIdeaKeep = ({ i }) => {
  const it = ADY.call && ADY.call.got && ADY.call.got.ideas[+i],
    p = it && contentFromIdea(it);
  if (!p || typeof mcSave !== 'function') return;
  if (mcList().length >= CONTENT_KEEP) return toast(CONTENT_WORDS.full);
  mcSave([p, ...mcList()]);
  it.kept = 1;
  adCallDraw();
};
A.adIdeaCopy = ({ i }) => {
  const it = ADY.call && ADY.call.got && ADY.call.got.ideas[+i];
  if (it) copyText([it.hook, it.caption].filter(Boolean).join('\n\n'), 'Copied.');
};
AI_CARDS.push(adCallHtml);
