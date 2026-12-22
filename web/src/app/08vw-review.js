/* ================= a check-in reviewed on one screen =================
   Cillian's feedback of 8 December 2026 ("Review a check-in without opening a second tab") and Peter's word the
   same day to go with it; it takes the place of the page by area built on 7 December. With an account only: the
   device-only tests keep the older sheet (rvOpen).

   The Check-in tab of a client's page is the whole review: the check-in with last time's answer beside each, the
   week day by day with misses shaded, weight over eight weeks, what stands out, and quick changes. The check-in
   panel folds to a bar that follows the coach round the client's page, so a reply can be written while looking at
   their food or their training.

   What has not changed: everything is read from what the client shares (cvData), and an area not shared says so;
   the answers are still sorted into areas by the words of the coach's own questions (ckareas.js) and the reply is
   still one text, the overall words and then a note under each area's name (ckJoinReply), so nothing about
   storing or sending it changed; Ember AI is asked only when the coach taps, is given the answers and the figures
   sent with the check-in and nothing else, and nothing it writes is sent by itself; what stands out is counted by
   rules (ckreview.js), never written by Ember AI; a sample's reply stays on this device.

   What is new: a quick change to calories, protein or steps is saved as it is made and reaches the client's app
   straight away (Peter's decision, 8 December 2026; the client can choose to be asked first, 08wn-feedback.js),
   and the changes made while a check-in is open go with its reply as lines made by rules (changeLines). The
   coach's traffic light for a client and a note for next week are the coach's own record and are never sent. */

const CKR = { id: '', keep: {}, min: false, float: false, box: '', said: null };
const ckrOn = () => guided();
/* what other features add to these screens where they are built: the roadmap's own card and its expected weight
   (08vr-roadmap.js), and a feedback video recorded in Ember (08vx-media.js). Each is used only if it is there. */
/* eslint-disable no-undef -- declared by those files where they exist */
const rvwRoad = (c, D) => (typeof cvRoadmap === 'function' ? cvRoadmap(c, D) : '');
const rvwExpect = (c, D, d) => (typeof rmExpectFor === 'function' ? rmExpectFor(c, D, d) : null);
const rvwVideo = (k, c) => (typeof vfSlot === 'function' ? vfSlot(k, c) : '');
const rvwRecBtn = c => (typeof vfRecBtn === 'function' ? vfRecBtn(c) : '');
/* eslint-enable no-undef */

/* ---------- the coach's light for a client: green, amber or red, with a note for next week ----------
   Kept in the coach's own record of the client and never sent. The board on the coach's home reads the same key. */
const TL = [
  ['g', 'Green', 'On track'],
  ['a', 'Amber', 'Check in'],
  ['r', 'Red', 'Book a call'],
];
const tlOf = c => {
  const t = c && (CO.clients[c.id] || {}).tl;
  return t && TL.some(x => x[0] === t.c) ? t : null;
};
function tlSet(id, { c, n }) {
  const r = recOf(id),
    cur = r.tl || {};
  const next = {
    c: c === undefined ? cur.c || '' : c,
    n: String(n === undefined ? cur.n || '' : n).slice(0, 200),
    at: Date.now(),
  };
  if (!next.c && !next.n) delete r.tl;
  else r.tl = next;
  saveCO();
}
/* the three buttons: in the header of a client's page and at the foot of a reply. Pressing the one that is set
   takes it off again. */
const tlBtns = c => {
  const cur = (tlOf(c) || {}).c;
  return `<span class="tl" role="group" aria-label="How ${esc(c.name.split(' ')[0])} is doing">${TL.map(([k, l, say]) => `<button class="tl-b ${k}" data-act="tlSet" data-c="${k}" aria-pressed="${cur === k}" title="${say}"><i></i>${l}</button>`).join('')}</span>`;
};
A.tlSet = ({ c }) => {
  const cl = getClient(CC);
  if (!cl) return;
  ckrKeepFocus(() => {
    tlSet(cl.id, { c: (tlOf(cl) || {}).c === c ? '' : c });
    renderClient();
  });
  if (S.tab === 'home' || S.tab === 'clients') render(); // the board and the table show it at once
};

/* ---------- which check-in, and the reply being written for it ---------- */
const ckrByDate = (a, b) => (a.created_at < b.created_at ? -1 : 1);
/* the one open; else the oldest waiting for an answer; else the newest weekly check-in; else the newest of any kind */
function rvwPick(c) {
  const list = ckList(c);
  return (
    list.find(x => x.id === CKR.id) ||
    list.filter(ckWaits).sort(ckrByDate)[0] ||
    list
      .filter(x => x.kind === 'checkin')
      .sort(ckrByDate)
      .pop() ||
    [...list].sort(ckrByDate).pop() ||
    null
  );
}
/* the reply as it stands for one check-in: kept while the coach moves round the page, and between check-ins */
function ckrSt(k) {
  if (!CKR.keep[k.id]) {
    const sp = ckSplitReply(String(k.feedback || '').replace(REC_LINE, ''));
    CKR.keep[k.id] = { parts: sp.parts, overall: sp.overall, ai: null, drew: {}, chg: {}, open: {}, sent: sp.changes };
    // a reply begun before the page was reloaded, with the changes made beside it, is picked up again
    const was = !k.feedback && (LS.get(CKR_DRAFT) || {})[k.id];
    if (was)
      Object.assign(CKR.keep[k.id], {
        parts: was.parts || {},
        overall: was.overall || '',
        chg: was.chg || {},
        open: was.open || {},
      });
  }
  return CKR.keep[k.id];
}
/* A reply in progress is kept on this device only (the words, the notes and the changes made with it), so a
   reload does not lose it or leave a change out of the reply. Dropped once sent, and at sign-out (08y-account.js). */
const CKR_DRAFT = 'ember:ckrDraft';
function ckrStash(id) {
  const all = LS.get(CKR_DRAFT) || {},
    st = CKR.keep[id];
  if (st && (st.overall || Object.values(st.parts).some(Boolean) || Object.keys(st.chg).length))
    all[id] = { parts: st.parts, overall: st.overall, chg: st.chg, open: st.open, at: today() };
  else delete all[id];
  // only the newest twenty, so it cannot grow without end
  const ids = Object.keys(all);
  ids.slice(0, Math.max(0, ids.length - 20)).forEach(x => delete all[x]);
  LS.set(CKR_DRAFT, all);
}
/* the seven days a check-in looks back on: the seven before the day it came in. With none, the last seven. */
function rvwDays(k) {
  const end = addDays(k && k.kind === 'checkin' && k.created_at ? dkey(new Date(k.created_at)) : today(), -1);
  return Array.from({ length: 7 }, (_, i) => addDays(end, i - 6));
}
const rvwStepGoal = (c, D) =>
  (D.rec.steps || {}).goal ||
  (D.live && c.view && c.view.profile && (c.view.profile.co || {}).steps ? c.view.profile.co.steps.goal : 0) ||
  0;
const rvwTargets = (c, D) => (c.kind === 'sample' ? D.t : D.rec.t || D.t) || {};

/* ---------- the week at a glance ---------- */
function rvwWeekData(c, D, days) {
  const plan = calPlanDays(c, D),
    since = c.since || D.rec.since || '',
    joined = attnSince(c),
    t = rvwTargets(c, D);
  return {
    t: { k: t.k || 0, p: t.p || 0, st: rvwStepGoal(c, D) },
    shares: { food: D.shares('food'), training: D.shares('training'), recovery: D.shares('recovery') },
    days: days.map(d => {
      const h = D.hist[d] || {},
        sess = D.sess.filter(s => s.d === d && s.kind !== 'rehab');
      return {
        d,
        wd: wdOf(d),
        k: h.n ? h.k || 0 : null,
        p: h.n ? Math.round(h.p || 0) : null,
        st: h.st || null,
        sl: h.sl || null,
        planned: plan.includes(wdOf(d)) && (!since || d >= since),
        done: sess.length,
        name: sess.length ? sess[0].n || 'Session' : '',
        past: d < today(),
        // before they joined there was nothing to log: such a day is left out of what stands out
        before: !!joined && d < joined && !h.n && !sess.length,
      };
    }),
  };
}
const rvwShort = n => {
  const w = String(n || '')
    .replace(/\b(day|session|workout)\b/gi, '')
    .trim()
    .split(/\s+/)[0];
  return (w || 'Done').slice(0, 7);
};
function rvwWeek(c, D, days) {
  const W = rvwWeekData(c, D, days),
    off = `<span class="rvg-off">Not shared</span>`,
    row = (label, on, cells) =>
      `<div class="rvg-r" role="row"><span class="rvg-l" role="rowheader">${label}</span>${on ? cells.join('') : off}</div>`,
    cell = (st, txt, say) => `<span class="rvg-c ${st}" role="cell" title="${esc(say)}">${txt}</span>`,
    num = (kind, v, tg, unit, f = fmt) => {
      const st = rvCell(kind, v, tg);
      return cell(
        st,
        st === 'none' ? '<i aria-hidden="true">·</i>' : esc(f(v)),
        st === 'none' ? 'Nothing logged' : f(v) + unit + (tg && kind !== 'sl' ? ', target ' + fmt(tg) + unit : ''),
      );
    };
  return `<section class="card rvw-wk" id="rvwWeek" data-tour="ck.week"><div class="between"><h2>${ic('cal')} Week at a glance</h2><span class="small muted">${wkDate(days[0])} to ${wkDate(days[6])}${c.kind === 'sample' ? ' · <span class="pill">Sample</span>' : ''}</span></div>
  <div class="rvg" role="table" aria-label="The week day by day"><div class="rvg-r rvg-h" role="row"><span class="rvg-l"></span>${W.days.map(d => `<span role="columnheader"><b>${WD[d.wd]}</b><small>${pdate(d.d).getDate()}</small></span>`).join('')}</div>
  ${row(
    'Session',
    W.shares.training,
    W.days.map(d => {
      const st = rvSession(d.planned, d.done, d.past);
      return cell(
        st === 'done' ? 'ok' : st === 'missed' ? 'off' : 'rest',
        st === 'done' ? esc(rvwShort(d.name)) : st === 'missed' ? 'Missed' : st === 'ahead' ? 'Planned' : 'Rest',
        st === 'done'
          ? d.name
          : st === 'missed'
            ? 'A planned session, not done'
            : st === 'ahead'
              ? 'Planned'
              : 'Rest day',
      );
    }),
  )}
  ${row(
    'Calories',
    W.shares.food,
    W.days.map(d => num('k', d.k, W.t.k, ' kcal')),
  )}
  ${row(
    'Protein',
    W.shares.food,
    W.days.map(d => num('p', d.p, W.t.p, ' g')),
  )}
  ${row(
    'Steps',
    W.shares.recovery,
    W.days.map(d => num('st', d.st, W.t.st, ' steps')),
  )}
  ${row(
    'Sleep',
    W.shares.recovery,
    W.days.map(d => num('sl', d.sl, 0, '', v => sleepTxt(v).replace(' ', ''))),
  )}${rvwDailyRows(c, W, cell)}</div>
  <p class="tiny muted">Shaded where a day was off: calories more than 10% from target, protein or steps under it, a planned session missed, six and a half hours' sleep or less.</p></section>`;
}

/* ---------- the week's daily check-in answers, a row a question (Clients, B1) ----------
   Only for a client who has a daily check-in: what they answered each day of the review's week, a score as its
   number and words cut short with the whole answer on hover. Read from what the app already holds (ckqDailies:
   CG.daily, a fortnight, or a sample's); nothing here goes to Ember AI. A day not answered is a dot. */
function rvwDailyRows(c, W, cell) {
  const f = typeof ckqDailyForm === 'function' ? ckqDailyForm(c) : null;
  if (!f || !f.qs || !f.qs.length) return '';
  const by = new Map(ckqDailies(c).map(k => [k.week, k.answers || []])),
    qs = f.qs.slice(0, DAILY_MAX);
  return (
    `<div class="rvg-r rvg-sub" role="row"><span class="rvg-l" role="rowheader">${esc(f.title || 'Daily check-in')}</span></div>` +
    qs
      .map(q => {
        const t = String(q.t || q.q || ''),
          cells = W.days.map(d => {
            const a = (by.get(d.d) || []).find(x => x && x.q === t),
              v = a && a.a != null ? String(a.a).trim() : '';
            if (!v) return cell('none', '<i aria-hidden="true">·</i>', by.has(d.d) ? 'Not answered' : 'Nothing in');
            const short = /^\d{1,2}$/.test(v) ? v : v.length > 7 ? v.slice(0, 6) + '…' : v;
            return cell('ans', esc(short), t + ': ' + v);
          });
        return `<div class="rvg-r" role="row"><span class="rvg-l rvg-q" role="rowheader" title="${esc(t)}">${esc(qShort(t))}</span>${cells.join('')}</div>`;
      })
      .join('')
  );
}

/* ---------- weight over eight weeks, as a 7-day average ---------- */
function rvwWeight(c, D) {
  const head = `<h2>${ic('scale')} Weight, 8 weeks</h2>`;
  if (!D.shares('weight'))
    return `<section class="card rvw-wt" id="rvwWeight">${head}<p class="small muted">${esc(D.first)} does not share weight with you.</p></section>`;
  const days = Array.from({ length: 56 }, (_, i) => addDays(today(), i - 55)),
    vals = rollAvg(D.wts, days, addDays),
    got = vals.filter(v => v != null),
    last = got[got.length - 1],
    first = got[0],
    // the expected line comes from the client's roadmap, where there is one (08vr-roadmap.js)
    exp = days.map(d => rvwExpect(c, D, d)),
    expNow = exp[exp.length - 1],
    moved = got.length > 1 ? r1(last - first) : 0;
  return `<section class="card rvw-wt" id="rvwWeight"><div class="between">${head}<span class="small muted">${got.length ? `7-day average <b>${last} kg</b>${expNow ? ' · expected ' + r1(expNow) : ''}` : ''}</span></div>${
    got.length > 1
      ? chLine(vals, {
          h: 96,
          tone: 'good',
          alt: exp.some(v => v != null) ? exp : undefined,
          say: `Weight as a 7-day average over eight weeks, from ${first} to ${last} kg`,
          labels: [wkDate(days[0]), wkDate(days[27]), 'Today'],
        }) +
        `<p class="tiny muted">${moved ? (moved > 0 ? 'Up ' : 'Down ') + Math.abs(moved) + ' kg' : 'Level'} across the weeks drawn.${c.kind === 'sample' ? ' Sample figures.' : ''}</p>`
      : `<p class="small muted">${got.length ? 'One weigh-in so far: a line needs two.' : 'No weigh-ins in the last eight weeks.'}</p>`
  }</section>`;
}

/* ---------- what stands out, and Ember AI on a tap ---------- */
function rvwSummary(c, k, D, days) {
  const W = rvwWeekData(c, D, days),
    st = k ? ckrSt(k) : null,
    says = weekSays(W.days, W.t, W.shares),
    // an answer that dropped two or more since last time is worth a line too
    drops = k
      ? ckrRows(c, k).flatMap(g =>
          g.rows.filter(r => r.moved <= -2).map(r => `${r.q.replace(/[?,].*$/, '')}: down ${-r.moved}, to ${r.sc}.`),
        )
      : [];
  return `<section class="card rvw-sum" id="rvwSum" data-tour="ck.areas"><div class="between"><h2>What stands out</h2>${c.kind === 'sample' ? '<span class="pill">Sample</span>' : ''}</div>
  ${
    says.concat(drops).length
      ? `<ul class="rvw-ul">${says
          .concat(drops)
          .map(s => `<li>${esc(s)}</li>`)
          .join('')}</ul>`
      : `<p class="small muted">Nothing to count yet for these seven days.</p>`
  }
  <p class="tiny muted">Counted by Ember from what ${esc(D.first)} shares.</p>
  <div id="ckSum">${st && st.ai && st.ai.summary ? rvwAi(st.ai.summary) : ''}</div>
  ${k && AI.sample ? `<button class="btn sm ghost" data-act="ckrDraft" data-tour="ck.draft" style="align-self:flex-start">${ic('spark')} ${st && st.ai ? 'Ask Ember AI again' : 'Ask Ember AI to read it'}</button>` : ''}</section>`;
}
const rvwAi = t =>
  `<div class="rvw-ai"><span class="src e">Ember AI</span><p class="small">${esc(String(t))}</p><p class="tiny muted">Ember AI read the answers and the figures sent with the check-in. Nothing it writes is sent by itself.</p></div>`;

/* ---------- quick changes: saved as they are made ---------- */
function rvwQuick(c, D) {
  const t = rvwTargets(c, D),
    steps = (D.rec.steps || {}).goal || '',
    first = esc(D.first),
    f = (key, label, v, unit, ph) =>
      `<label class="rvq-r"><span>${label}</span><span class="rvq-f"><input class="inp" data-qc="${key}" inputmode="numeric" value="${v || ''}" placeholder="${ph}" aria-label="${label}${unit ? ', ' + unit : ''}">${unit ? `<small>${unit}</small>` : ''}</span></label>`;
  return `<section class="card rvw-qc" id="rvwQuick" data-tour="ck.targets"><div class="between"><h2>Quick changes</h2><button class="link small" data-act="coTargets">All targets</button></div>
  <div class="rvq">${f('k', 'Calories', t.k, 'kcal', 'Not set')}${f('p', 'Protein', t.p, 'g', 'Not set')}${f('st', 'Steps', steps, 'a day', 'Not set')}</div>
  <p class="small rvq-s" id="rvqSaid" role="status">${CKR.said && CKR.said.c === c.id ? ic('check') + ' ' + esc(CKR.said.t) : ''}</p>
  <p class="tiny muted">${c.kind === 'live' ? `Saved as you change them. ${first}'s app updates straight away, unless they have chosen to be asked first.` : c.kind === 'sample' ? `Saved as you change them. ${first} is a sample client, so nothing is sent.` : 'Saved as you change them, with your record of ' + first + '.'} General guidance, not medical advice.</p></section>`;
}
const QC_WORD = { k: 'Calories', p: 'Protein', st: 'Steps' };
let QC_Q = Promise.resolve();
async function qcSave(key, raw, el) {
  const c = getClient(CC);
  if (!c || c.kind === 'me') return;
  const D = cvData(c),
    rec = recOf(c.id),
    cur = { ...rvwTargets(c, D) },
    v = r0(num(raw)),
    live = c.kind === 'live',
    back = was => el && (el.value = was ? String(was) : '');
  let was;
  if (key === 'st') {
    was = (rec.steps || {}).goal || 0;
    if (v === was) return;
    if (v && (v < 1000 || v > 60000)) return (toast('Steps should be between 1,000 and 60,000.'), back(was));
    const st = { goal: v, cardio: (rec.steps || {}).cardio || '' };
    if (live && !(await pushAssign(c.uid, 'steps', st))) return back(was);
    rec.steps = st.goal || st.cardio ? st : null;
    // a steps to-do the coach linked for them (Daily targets) follows the same figure
    const hs = rec.habits || [];
    if (v && hs.some(h => h.auto === 'steps' && h.v !== v)) {
      const list = hs.map(h => (h.auto === 'steps' ? { ...h, v } : h));
      if (!live || c.kind === 'sample' || (await pushAssign(c.uid, 'habits', { list }))) rec.habits = list;
    }
  } else {
    was = cur[key] || 0;
    if (v === was) return;
    const [lo, hi] = key === 'k' ? [1000, 6000] : [20, 400];
    if (v < lo || v > hi) return (toast(`${QC_WORD[key]} should be between ${fmt(lo)} and ${fmt(hi)}.`), back(was));
    const t = { ...cur, [key]: v };
    if (!t.k) return (toast('Set calories first.'), back(was));
    if ((t.p || 0) * 4 + (t.c || 0) * 4 + (t.f || 0) * 9 > t.k * 1.1)
      return (
        toast('Those grams add up to more than the calories. Open All targets to change them together.'),
        back(was)
      );
    if (live) {
      // straight away: the client's app applies it without asking, unless they chose to be asked (08wn-feedback.js)
      if (!(await pushAssign(c.uid, 't', { ...t, now: 1, was: { k: cur.k || 0, p: cur.p || 0 } }))) return back(was);
      rec.t = t;
    } else if (!(await setTargets(c, t))) return back(was);
  }
  saveCO();
  cvLog(c.id, `${QC_WORD[key]} ${was ? 'from ' + fmt(was) + ' ' : ''}to ${v ? fmt(v) : 'not set'}`);
  // a change made while a check-in is open goes with its reply, in words
  const k = rvwPick(c);
  if (k && (ckWaits(k) || CKR.id === k.id)) {
    const st = ckrSt(k);
    st.chg = changeAdd(st.chg, key, was, v);
    ckrStash(k.id);
  }
  CKR.said = { c: c.id, t: 'Saved automatically, ' + hm(Date.now()) };
  const said = $('#rvqSaid');
  if (said) said.innerHTML = ic('check') + ' ' + esc(CKR.said.t);
  const box = $('#ckrChg');
  if (box && k) box.outerHTML = ckrChgHtml(c, k);
  const wk = $('#rvwWeek');
  if (wk) wk.outerHTML = rvwWeek(c, cvData(c), rvwDays(k)); // the shading follows the new target
}
document.addEventListener('change', e => {
  const el = /** @type {HTMLInputElement} */ (e.target);
  // one after another: a coach who tabs from calories to protein before the first has been saved would
  // otherwise send the second with the old calories and lose the first
  if (el && el.dataset && el.dataset.qc && el.closest('#rvwQuick')) {
    const key = el.dataset.qc,
      val = el.value;
    QC_Q = QC_Q.then(() => qcSave(key, val, el)).catch(() => {});
  }
});
document.addEventListener('keydown', e => {
  const el = /** @type {HTMLInputElement} */ (e.target);
  if (e.key === 'Enter' && el && el.dataset && el.dataset.qc) el.blur();
});
/* the changes that will go with the reply, as the client will read them */
const ckrChanges = (c, k) => {
  const t = rvwTargets(c, cvData(c));
  // a reply opened again keeps the changes it was sent with, until the coach changes something more
  const st = ckrSt(k),
    lines = changeLines(st.chg, { k: t.k, p: t.p });
  return lines.length ? lines : st.sent || [];
};
const ckrChgHtml = (c, k) => {
  const lines = ckrChanges(c, k);
  return `<div class="ckr-chg" id="ckrChg">${lines.length ? `<b class="tiny muted">Going with this reply, as changes for this week</b>${lines.map(l => `<p class="small">${esc(l)}</p>`).join('')}` : ''}</div>`;
};

/* ---------- the check-in panel ---------- */
/* the answers sorted into areas, each with last time's answer and how a score moved */
function ckrRows(c, k) {
  const list = ckList(c),
    same = list.filter(x => x.kind === k.kind && x.week <= k.week).sort((a, b) => (a.week < b.week ? -1 : 1)),
    prev = [...same].reverse().find(x => x.week < k.week),
    sc = v => (/^\d{1,2}$/.test(String(v || '').trim()) ? +v : null);
  return ckByArea(k.answers.filter(a => !a.skip))
    .map(g => ({
      id: g.id,
      name: g.name,
      rows: g.answers.map(a => {
        const w = prev && (prev.answers.find(p => p.q === a.q) || {}).a,
          n = sc(a.a);
        return {
          q: a.q,
          a: a.a,
          was: w,
          sc: n,
          hist: n != null ? same.slice(-8).map(x => sc((x.answers.find(p => p.q === a.q) || {}).a)) : [],
          moved: n != null && sc(w) != null ? n - /** @type {number} */ (sc(w)) : 0,
        };
      }),
    }))
    .filter(g => g.rows.length);
}
const ckrTitle = k =>
  (k.kind === 'checkin' ? 'Check-in' : ckLabel(k).replace(/,.*/, '')) +
  (k.created_at ? ', ' + wkDate(dkey(new Date(k.created_at))) : '');
/* mid: what a phone shows between the answers and the reply (the week, what stands out, quick changes), so the
   reply is written after them and not above them; on a computer they stand beside the panel */
function ckrPanel(c, k, mid = '') {
  const first = esc(c.name.split(' ')[0]);
  if (!k) {
    const s = ckStatus(c);
    return `<section class="card rvw-ck none" id="ckrBody"><h2>${ic('edit')} Check-in</h2><p class="small muted">Nothing in from ${first} yet.${s && s.sub ? ' ' + esc(s.sub) + '.' : ''}</p>${cgLinked(c) ? `<button class="btn sm ghost" data-act="cgCkForm" data-kind="ck" style="align-self:flex-start">Check-in schedule</button>` : c.kind === 'manual' ? `<button class="btn sm ghost" data-act="coCheckin" style="align-self:flex-start">Add a check-in</button>` : ''}</section>`;
  }
  CKO = { id: k.id, c: c.id, link: ckLink(c) };
  const st = ckrSt(k),
    list = ckList(c),
    q = (RVW.q = rvQueue()),
    at = q.findIndex(x => x.id === k.id),
    groups = ckrRows(c, k),
    came = k.created_at ? inDate(dkey(new Date(k.created_at))) + ' at ' + hm(new Date(k.created_at).getTime()) : '',
    days = rvwDays(k),
    photos =
      c.link || c.kind === 'sample' ? photoSet(c.id).filter(p => p.d >= days[0] && p.d <= addDays(days[6], 4)) : [],
    screenYes = k.kind === 'screen' ? k.answers.filter(a => a.a === 'Yes').length : 0,
    short = r => String(r.a || '').length <= 28 && !/\n/.test(String(r.a || '')),
    others = list.length > 1;
  return `<section class="card rvw-ck" id="ckrBody">
  <div class="ckr-hd"><h2>${ic('edit')} ${
    others
      ? `<label class="ckr-pick"><span class="sr">Which check-in</span><select data-on="ckrPick">${[...list]
          .sort((a, b) => -ckrByDate(a, b))
          .map(x => `<option value="${esc(x.id)}" ${x.id === k.id ? 'selected' : ''}>${esc(ckrTitle(x))}</option>`)
          .join('')}</select></label>`
      : esc(ckrTitle(k))
  }</h2><button class="btn sm ghost ckr-min" data-act="ckrMin" aria-label="Minimise the check-in">${ic('chev-d')} Minimise</button></div>
  <p class="small muted ckr-sub">${k.kind === 'checkin' ? 'Compared with last time' : esc(k.title || ckLabel(k))}${came ? ' · in ' + came : ''} ${ckWaits(k) ? '<span class="pill gold">To answer</span>' : k.feedback ? '<span class="pill">Answered</span>' : ''}${c.kind === 'sample' ? ' <span class="pill">Sample</span>' : ''}</p>${cyCkLine(c, k)}
  ${at >= 0 && q.length > 1 ? `<div class="rv-nav ckr-nav"><span class="small muted">${at + 1} of ${q.length} to answer</span><button class="icon-btn solid" data-act="rvGo" data-n="-1" aria-label="The one before (K)" ${at ? '' : 'disabled'}>${ic('chev-l')}</button><button class="icon-btn solid" data-act="rvGo" data-n="1" aria-label="The next one (J)" ${at < q.length - 1 ? '' : 'disabled'}>${ic('chev-r')}</button></div>` : ''}
  ${screenYes ? `<div class="banner" style="background:var(--ember-soft)">${ic('alert')}<span>Answered yes to ${screenYes} question${screenYes === 1 ? '' : 's'}. Talk ${screenYes === 1 ? 'it' : 'these'} through before training starts, and ask for a GP's go-ahead where it is called for. This is general guidance, not a medical assessment.</span></div>` : ''}
  <div class="ckr-as" data-tour="ck.answers">${
    groups.length
      ? groups
          .map(g => {
            const note = st.parts[g.id] || '',
              open = st.open[g.id] || note.trim();
            return `<div class="ckr-g" data-g="${g.id}"><div class="ckr-gh"><b>${esc(g.name)}</b>${open ? '' : `<button class="link small" data-act="ckrNote" data-id="${g.id}">${ic('pen')} Note</button>`}</div>${g.rows
              .map(
                r =>
                  `<div class="ckr-q ${short(r) ? 'one' : ''}"><span class="ckr-qq">${esc(r.q)}</span><span class="ckr-qa"><b>${r.a ? esc(r.a) : '<span class="muted">No answer</span>'}</b>${r.was != null && r.was !== '' && short({ a: r.was }) ? `<small class="${Math.abs(r.moved) >= 2 ? 'big' : ''}">was ${esc(String(r.was))}</small>` : ''}</span>${r.was != null && r.was !== '' && !short({ a: r.was }) ? `<p class="tiny muted">Last time: ${esc(cutWords(r.was, 200))}</p>` : ''}</div>`,
              )
              .join('')}${
              open
                ? `<div class="ckr-nb"><textarea class="inp ${st.drew[g.id] ? 'drew' : ''}" id="ckrPart-${g.id}" data-ckr="${g.id}" rows="2" maxlength="1200" autocapitalize="sentences" aria-label="Your note on ${esc(g.name.toLowerCase())}" placeholder="Your note on ${esc(g.name.toLowerCase())}. ${first} sees it under these answers.">${esc(note)}</textarea>${st.ai && st.ai.parts[g.id] && !note.trim() ? `<button class="link small" data-act="ckrAiPart" data-id="${g.id}">${ic('spark')} Use Ember AI's note</button>` : ''}${st.drew[g.id] ? `<p class="tiny" style="color:var(--ember-ink)">Drafted by Ember AI. Change it as you like.</p>` : ''}</div>`
                : ''
            }</div>`;
          })
          .join('')
      : `<p class="small muted">No answers in this one.</p>`
  }</div>
  ${photos.length ? `<div class="phg ckr-ph">${photos.map(p => photoTile(p, c.id)).join('')}</div>` : ''}
  ${mid ? `<div class="ckr-mid">${mid}</div>` : ''}
  <div class="ckr-rp">
    <div class="between"><label for="ckReply"><b>Your reply</b></label><span class="row" style="gap:12px;flex-wrap:wrap"><button class="link small" data-act="snips" data-tour="ck.saved">Saved replies</button>${dictBtn('#ckReply')}</span></div>
    <textarea class="inp" id="ckReply" data-tour="ck.reply" rows="4" maxlength="2000" autocapitalize="sentences" placeholder="One thing that went well, one thing to work on, and the plan for next week.">${esc(st.overall)}</textarea>
    ${st.drewAll ? `<p class="tiny" style="color:var(--ember-ink)">Drafted by Ember AI. Read it, change it, and send it only when it says what you mean.</p>` : ''}
    ${ckrChgHtml(c, k)}
    <div id="ckrVideo">${rvwVideo(k, c)}</div>
    <label class="f small">A link to a recording, if you made one<input class="inp" id="ckRec" type="url" maxlength="300" placeholder="https://" value="${esc((REC_LINE.exec(k.feedback || '') || [])[1] || '')}" autocomplete="off"></label>
    <div class="ckr-tl" data-tour="ck.overall"><div class="between"><b class="small">How is ${first} doing?</b>${tlBtns(c)}</div><input class="inp" id="tlNote" maxlength="200" value="${esc((tlOf(c) || {}).n || '')}" placeholder="A note to yourself for next week" aria-label="A note to yourself for next week" autocomplete="off"><p class="tiny muted">The colour and the note are yours. ${first} never sees them.</p></div>
    <button class="btn ember" data-act="cgCkReply" id="ckSend" data-tour="ck.send">${k.feedback ? 'Send the changed reply' : rvNext(k.id, q) ? 'Send, and open the next' : 'Send reply'}</button>
    <p class="tiny muted">${first} gets your words, then each note under the answers it is about. ${coDesk() ? 'Ctrl and Enter sends.' : ''}</p>
  </div></section>`;
}

/* ---------- the tab ---------- */
/* the review as the Check-in tab draws it: the panel (unless it is folded), the week, weight, what stands out,
   quick changes */
function rvwHtml(c, D) {
  const k = rvwPick(c),
    days = rvwDays(k),
    inline = !CKR.min;
  if (inline && k && !coDesk())
    return `<div class="rvw wide ph" id="rvw" data-tour="client.areas">${ckrPanel(c, k, rvwSummary(c, k, D, days) + rvwWeek(c, D, days) + rvwQuick(c, D))}${rvwWeight(c, D)}</div>`;
  return `<div class="rvw wide ${inline ? '' : 'min'}" id="rvw" data-tour="client.areas">${inline ? ckrPanel(c, k) : ''}<div class="rvw-mid">${rvwWeek(c, D, days)}${rvwWeight(c, D)}</div><div class="rvw-side">${rvwSummary(c, k, D, days)}${rvwQuick(c, D)}</div></div>`;
}
/* the bar the panel folds to, at the foot of the client's page whatever section is open; from another section it
   opens over the page, so the reply can be written beside their food or their training */
function rvwDock(c) {
  const old = $('#ckrDock');
  if (old) old.remove();
  const b = $('#ccBody');
  if (!b || !ckrOn() || !c || c.kind === 'me') return;
  const k = rvwPick(c);
  if (!k) return;
  const here = CT === 'over',
    st = CKR.keep[k.id],
    begun = !!st && !!(st.overall.trim() || Object.values(st.parts).some(t => String(t).trim()));
  if (here && !CKR.min) return; // it is on the page
  if (!here && !CKR.float && !ckWaits(k) && !begun) return; // nothing waiting, nothing half written
  const dock = document.createElement('div');
  dock.id = 'ckrDock';
  dock.className = 'ckr-dock wide' + (CKR.float && !here ? ' open' : '');
  dock.innerHTML =
    CKR.float && !here
      ? ckrPanel(c, k)
      : `<button class="ckr-bar" data-act="ckrMax" aria-label="Open the check-in">${ic('edit')}<span class="grow"><b>${esc(ckrTitle(k))}</b><small>${begun ? 'Reply started' : ckWaits(k) ? 'To answer' : 'Answered'}</small></span><span class="btn sm">${ic('chev-u')} Open</span></button>`;
  b.appendChild(dock);
}
A.ckrMin = () => {
  if (CT === 'over') CKR.min = true;
  CKR.float = false;
  renderClient();
};
A.ckrMax = () => {
  if (CT === 'over') CKR.min = false;
  else CKR.float = true;
  renderClient();
  const t = $('#ckReply');
  if (t && coDesk()) t.focus({ preventScroll: true });
};
I.ckrPick = el => {
  CKR.id = el.value;
  renderClient();
};
A.ckrNote = ({ id }) => {
  const c = getClient(CC),
    k = c && rvwPick(c);
  if (!k) return;
  ckrSt(k).open[id] = true;
  renderClient();
  const t = $('#ckrPart-' + id);
  if (t) t.focus({ preventScroll: true });
};
/* opening one: from the queue, the list of all check-ins, a row on the dashboard */
function ckrOpen(id) {
  const c = getClient(CC);
  if (!c || !ckList(c).some(x => x.id === id)) return;
  Object.assign(CKR, { id, min: false, float: false });
  // from anywhere that is not this client's page (the Forms page's answers, a dialog), the page opens first
  if (!$('#ccBody')) A.coClient({ id: c.id });
  CT = 'over';
  renderClient();
  const b = $('#ccBody');
  if (b) b.scrollTop = 0;
}
/* the tour's last step of a check-in: the reply, in sight */
A.ckrGo = () => {
  const t = $('#ckReply');
  if (t) t.scrollIntoView({ block: 'center' });
};

/* ---------- keeping what is typed ---------- */
/* what is typed is kept as it is typed, so moving round the page, folding the panel or a redraw loses nothing */
document.addEventListener('input', e => {
  const el = /** @type {HTMLTextAreaElement} */ (e.target);
  if (!el || !el.closest || !el.closest('#ckrBody')) return;
  const c = getClient(CKO && CKO.c),
    k = c && ckList(c).find(x => x.id === CKO.id);
  if (!k) return;
  const st = ckrSt(k);
  if (el.id === 'ckReply') st.overall = el.value;
  else if (el.dataset.ckr) st.parts[el.dataset.ckr] = el.value;
  else if (el.id === 'tlNote') tlSet(c.id, { n: el.value });
  if (el.id === 'ckReply' || el.dataset.ckr) ckrStash(k.id);
});
document.addEventListener('focusin', e => {
  const el = /** @type {HTMLElement} */ (e.target);
  if (el && el.closest && el.closest('#ckrBody') && (el.id === 'ckReply' || (el.dataset && el.dataset.ckr)))
    CKR.box = el.id;
});
/* a redraw while the coach is typing puts the caret back where it was */
function ckrKeepFocus(run) {
  const a = /** @type {HTMLTextAreaElement} */ (document.activeElement),
    id = a && a.id && a.closest && a.closest('#ckrBody, #rvwQuick') ? a.id : '',
    at = id && a.selectionStart != null ? [a.selectionStart, a.selectionEnd] : null;
  run();
  const el = /** @type {HTMLTextAreaElement | null} */ (id ? document.getElementById(id) : null);
  if (el) {
    el.focus({ preventScroll: true });
    if (at)
      try {
        el.setSelectionRange(at[0], at[1]);
      } catch {}
  }
}
/* the text that goes: overall, then each area's note under its name, then the changes made with it */
function ckrText() {
  const c = getClient(CKO && CKO.c),
    k = c && ckList(c).find(x => x.id === CKO.id);
  if (!k) return '';
  const st = ckrSt(k),
    ids = new Set(ckrRows(c, k).map(g => g.id)),
    parts = Object.fromEntries(Object.entries(st.parts).filter(([id]) => ids.has(id)));
  return ckJoinReply(st.overall, parts, ckrChanges(c, k));
}
/* after a reply has gone: the panel shows it answered, and what was being written is forgotten */
function ckrSent(id) {
  delete CKR.keep[id];
  ckrStash(id);
  if (CKR.id === id) CKR.id = '';
  CKR.float = false;
  CKR.said = null;
}

/* ---------- Ember AI: asked once for a check-in, only when the coach taps ----------
   It is given the answers and the figures sent with the check-in. Its summary shows under What stands out; its
   opening goes into the reply box only when that is empty; its note for an area waits behind a link in that area. */
A.ckrDraft = async () => {
  const c = getClient(CKO && CKO.c),
    list = c ? ckList(c) : [],
    k = list.find(x => x.id === CKO.id);
  if (!k) return;
  const st = ckrSt(k),
    groups = ckrRows(c, k),
    out = $('#ckSum');
  if (out) out.innerHTML = `<div class="busy"><div class="spinner"></div>Reading it</div>`;
  const prev = list.find(x => x.week < k.week && x.feedback);
  try {
    const r = await AI.sample.json([
      'checkin_read',
      {
        name: c.name,
        figures:
          Object.entries(k.figures || {})
            .map(([l, v]) => l + ': ' + v)
            .join('; ') || 'none shared',
        answers: k.answers.map(a => a.q + '\n' + (a.a || '(no answer)')).join('\n\n'),
        last: (prev ? prev.feedback.slice(0, 600) : '') + coTone(),
        areas: groups.map(g => g.name).join(', '),
      },
    ]);
    const parts = {};
    for (const [name, t] of Object.entries((r && r.parts) || {})) {
      const g = groups.find(x => x.name.toLowerCase() === String(name).toLowerCase());
      if (g && t) parts[g.id] = String(t).slice(0, 1200);
    }
    st.ai = { summary: String((r && r.summary) || ''), reply: String((r && r.reply) || ''), parts };
    if (st.ai.reply && !st.overall.trim()) {
      st.overall = st.ai.reply;
      st.drewAll = true;
    }
    for (const id of Object.keys(parts)) st.open[id] = true;
    if (CC === c.id && $('#ccBody')) ckrKeepFocus(renderClient);
  } catch (e) {
    if ($('#ckSum')) $('#ckSum').innerHTML = `<div class="banner">${ic('spark')}<span>${esc(aiError(e))}</span></div>`;
  }
};
A.ckrAiPart = ({ id }) => {
  const c = getClient(CKO && CKO.c),
    k = c && ckList(c).find(x => x.id === CKO.id);
  if (!k) return;
  const st = ckrSt(k);
  if (!st.ai || !st.ai.parts[id]) return;
  st.parts[id] = st.ai.parts[id];
  st.drew[id] = true;
  renderClient();
};

/* the keys: J and K for the next check-in to answer and the one before */
/* true while J and K belong to the check-in open in the panel; the desk's own J and K (the client before and
   after, 08r-desk.js) stand down then, or one press would move a client and then a check-in */
function ckrKeysOn() {
  return !!$('#ckrBody') && ckrOn() && sheets.length <= 1 && RVW.q.some(x => CKO && x.id === CKO.id);
}
document.addEventListener('keydown', e => {
  const t = /** @type {HTMLElement} */ (e.target),
    typing = t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.isContentEditable);
  if (typing || e.ctrlKey || e.metaKey || e.altKey || (e.key !== 'j' && e.key !== 'k')) return;
  if (!ckrKeysOn()) return;
  e.preventDefault();
  A.rvGo({ n: e.key === 'j' ? 1 : -1 });
});
