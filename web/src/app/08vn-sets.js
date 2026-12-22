/* Follow-ups under Marketing's Email (round 2, B2): three fixed sets of up to five emails each. The rules and
   words are sets.js; an email of a set is written in the campaign editor (08vn-campaigns.js, MK.ed.set) and
   everything is sent by the database's own clock, through email_add. Nothing here sends anything. */
const MS = { sets: undefined, at: 0, loading: false, busy: '' };

/* the stand-in's half, for the browser test (called from campStandRpc) */
function setStandRpc(st, name, a, { find, shape }) {
  st.sets = st.sets || {};
  const set = k => (st.sets[k] = st.sets[k] || { on: false, days: [0, 1, 2, 3, 4], tm: '09:00', tz: 'Europe/Dublin' }),
    emails = k => st.camps.filter(c => c.set_k === k).sort((x, y) => x.step - y.step);
  if (name === 'mkt_sets')
    return SETS.map(([k]) => ({
      k,
      ...set(k),
      emails: emails(k).map(c => ({
        ...shape(c),
        blocks: undefined,
        gap: c.gap,
        step: c.step,
        prompt: setPromptLeft(c),
      })),
      n: (st.setRuns && st.setRuns[k] ? st.setRuns[k] : []).reduce(
        (n, r) => ((n[r.st === 'on' ? 'on' : r.st] = (n[r.st === 'on' ? 'on' : r.st] || 0) + 1), n),
        { on: 0, done: 0, stopped: 0 },
      ),
    }));
  if (name === 'mkt_set_email_add') {
    if (set(a.p_k).on) throw new Error('locked');
    if (emails(a.p_k).length >= SET_MAX) throw new Error('too_many');
    const p = a.p || {},
      c = {
        id: 's' + (st.camps.length + 1) + Date.now().toString(36),
        name: p.name || '',
        subject: p.subject || '',
        preview: p.preview || '',
        blocks: p.blocks || [],
        fallback: 'there',
        aud: {},
        state: 'draft',
        created_at: new Date().toISOString(),
        n: {},
        set_k: a.p_k,
        step: emails(a.p_k).length + 1,
        gap: p.gap ?? 2,
      };
    st.camps.push(c);
    return { ...shape(c), gap: c.gap, step: c.step };
  }
  if (name === 'mkt_set_put') {
    const s = set(a.p_k),
      p = a.p || {};
    if (s.on) throw new Error('locked');
    if (Array.isArray(p.days)) {
      if (!p.days.length) throw new Error('no_days');
      s.days = p.days;
    }
    if (p.tm) s.tm = p.tm;
    if (p.tz) s.tz = p.tz;
    for (const [id, g] of Object.entries(p.gaps || {})) if (find(id)) find(id).gap = +g;
    return null;
  }
  if (name === 'mkt_set_on') {
    const s = set(a.p_k);
    if (!a.p_on) {
      s.on = false;
      const runs = (st.setRuns && st.setRuns[a.p_k]) || [];
      let n = 0;
      for (const r of runs) if (r.st === 'on') (Object.assign(r, { st: 'stopped', why: 'off' }), n++);
      return { on: false, stopped: n };
    }
    const list = emails(a.p_k);
    if (!list.length) return { no: 'empty', step: 0 };
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c.subject.trim() || !c.blocks.length) return { no: 'empty', step: i + 1 };
      if (setPromptLeft(c)) return { no: 'prompt', step: i + 1 };
      if (!shape(c).tested) return { no: 'no_test', step: i + 1 };
    }
    s.on = true;
    return { on: true };
  }
  if (name === 'mkt_set_log') return (st.setRuns && st.setRuns[a.p_k]) || [];
  if (name === 'mkt_set_of_lead') return (st.setLead && st.setLead[a.p_lead]) || null;
  if (name === 'mkt_set_stop') {
    for (const k of Object.keys(st.setLead || {})) if (st.setLead[k].run === a.p_run) delete st.setLead[k];
    return null;
  }
  return null;
}

async function msLoad(force) {
  if (MS.loading || !campAcct()) return;
  if (!force && MS.sets !== undefined && Date.now() - MS.at < 20000) return;
  MS.loading = true;
  try {
    const r = await mkRpc('mkt_sets');
    MS.sets = Array.isArray(r) ? r : [];
  } catch (e) {
    if (MS.sets === undefined) MS.sets = null;
  }
  MS.at = Date.now();
  MS.loading = false;
  if (MK.sub === 'sets') mkDraw();
}
const msSet = k => (MS.sets || []).find(s => s.k === k);
const msTz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Dublin';
  } catch (e) {
    return 'Europe/Dublin';
  }
};

/* the Follow-ups view of Email */
function mkSetsHtml() {
  if (MS.sets === undefined || Date.now() - MS.at > 20000) msLoad();
  if (MS.sets === undefined) return `<section class="card"><p class="empty">Opening your follow-ups</p></section>`;
  if (MS.sets === null)
    return `<section class="card stack"><p class="empty">Your follow-ups could not be opened. Check your connection and try again.</p><button class="btn ghost" data-act="msRetry" style="align-self:center">Try again</button></section>`;
  return `<section class="card stack" id="msHead"><h2>${esc(SET_WORDS.head)}</h2><p class="small">${esc(SET_WORDS.lead)}</p><p class="tiny muted">${esc(SET_WORDS.rule)}</p></section>${SETS.map(([k, name, when, who]) => msCard(msSet(k) || { k, emails: [], n: {} }, name, when, who)).join('')}`;
}
function msCard(s, name, when, who) {
  const emails = s.emails || [],
    on = !!s.on,
    days = s.days || [0, 1, 2, 3, 4],
    at = setDays(emails);
  const rows = emails
    .map((e, i) => {
      const st = setEmailState(e);
      return `<div class="ms-e" data-id="${esc(e.id)}"><button class="ms-e-b" data-act="msEmail" data-k="${s.k}" data-id="${esc(e.id)}"><span class="ms-e-n tn">${i + 1}</span><span class="ms-e-t"><b class="ell">${esc(e.subject || e.name || 'Not written yet')}</b><span class="tiny muted">Day ${at[i]} · ${esc(setGapWords(e.gap, i))}</span></span>${mkPill(st)}</button>${
        on
          ? ''
          : `<label class="ms-gap"><select class="inp" data-on="msGap" data-k="${s.k}" data-id="${esc(e.id)}" aria-label="Days before email ${i + 1}">${SET_GAPS.filter(
              g => i === 0 || g > 0,
            )
              .concat(SET_GAPS.includes(+e.gap) ? [] : [+e.gap])
              .sort((x, y) => x - y)
              .map(
                g =>
                  `<option value="${g}" ${+e.gap === g ? 'selected' : ''}>${g === 0 ? 'At once' : g + (g === 1 ? ' day' : ' days')}</option>`,
              )
              .join('')}</select></label>`
      }</div>`;
    })
    .join('');
  const when_ = on
    ? `<p class="small" id="msWhen-${s.k}">${esc(setWhenWords(s))}</p>`
    : `<div class="ms-when"><div class="mk-chips" role="group" aria-label="The days it may send">${SET_DAYS.map((d, i) => `<button type="button" class="mk-chip" data-act="msDay" data-k="${s.k}" data-i="${i}" aria-pressed="${days.includes(i)}">${d}</button>`).join('')}</div><label class="ms-tm"><span class="tiny muted">At</span><input class="inp" type="time" value="${esc(s.tm || '09:00')}" data-on="msTm" data-k="${s.k}" aria-label="The time it sends"></label></div>`;
  return `<section class="card stack ms-card" id="ms-${s.k}" data-on="${on}">
    <div class="between ms-h"><div><h2>${esc(name)}</h2><p class="small muted">${esc(setLine(s))}</p></div>${stSwitch('msOn', on, 'Switch ' + name + (on ? ' off' : ' on'), `data-k="${s.k}" id="msOn-${s.k}"`)}</div>
    <p class="small">${esc(when)} ${esc(who)}</p>
    ${!on && emails.length && (CO.setAi || {})[s.k] ? `<p class="banner mk-ai" id="msAi-${s.k}">${ic('spark')}<span><b>Drafted by Ember AI.</b> Read each email, make it yours and send yourself a test of each before you switch the set on.</span></p>` : ''}
    ${rows ? `<div class="ms-list">${rows}</div>` : ''}
    ${!on && !emails.length && AI.sample ? `<button class="btn sm ember" data-act="msDraft" data-k="${s.k}" id="msDraft-${s.k}" style="align-self:flex-start">${ic('spark')} Write them with Ember AI</button><p class="tiny muted">Ember AI is given the words on your page, the words you never use and what this set is for. Nothing about a lead or a client. One request of your allowance.</p>` : ''}
    ${on ? '' : emails.length >= SET_MAX ? `<p class="tiny muted">${esc(SET_WORDS.full)}</p>` : `<button class="btn sm ghost" data-act="msAdd" data-k="${s.k}" style="align-self:flex-start">${ic('plus')} ${esc(SET_WORDS.add)}</button>`}
    ${emails.length ? `<div class="grp">When it sends</div>${when_}` : ''}
    <div class="between ms-f"><button class="link" data-act="msLog" data-k="${s.k}">${esc(SET_WORDS.who)}</button>${on ? `<span class="tiny muted">${esc(SET_WORDS.offSay)}</span>` : ''}</div>
  </section>`;
}
/* the whole set drafted by Ember AI, only on a press: saved as the set's emails, each still to be read and tested */
A.msDraft = async ({ k, about }, el) => {
  const s = msSet(k);
  if (!s || s.on || (s.emails || []).length || MS.busy) return;
  MS.busy = k;
  const b = el || $('#msDraft-' + k);
  if (b) ((b.disabled = true), (b.textContent = 'Writing…'));
  let got = null,
    err = null;
  try {
    if (typeof memLoad === 'function') await memLoad().catch(() => {});
    got = setDraftCheck(
      await AI.sample.json(
        [
          'set_draft',
          {
            set: setName(k) + ', ' + setDraftAbout(k),
            about: String(about || '').slice(0, 120) || 'none',
            page: mkPageWords(),
            avoid: typeof mcAvoid === 'function' ? mcAvoid() : 'none',
            n: '3',
            tone: coTone() || '',
          },
        ],
        { cache: false },
      ),
    );
    if (!got) throw Object.assign(new Error('nothing usable'), { code: 'invalid_json' });
    for (const e of got.emails)
      await mkRpc('mkt_set_email_add', {
        p_k: k,
        p: { name: e.subject, subject: e.subject, preview: e.preview, gap: e.gap, blocks: e.blocks },
      });
    CO.setAi = { ...(CO.setAi || {}), [k]: 1 };
    saveCO();
  } catch (e) {
    err = e;
  }
  MS.busy = '';
  await msLoad(true);
  if (err) return toast(/locked|too_many/.test(String(err && err.message)) ? SET_WORDS.locked : aiError(err));
  toast(
    `${got.emails.length} emails written${got.dropped.length ? ', with a promise or a claim left out' : ''}. Read each and send yourself a test before you switch it on.`,
    'good',
  );
};
A.msRetry = () => {
  MS.sets = undefined;
  render();
};

A.msAdd = ({ k }) => {
  const have = (msSet(k) || { emails: [] }).emails.map(e => e.name),
    list = SET_STARTERS[k] || [];
  openSheet(
    `${sh('Add an email to ' + setName(k))}<div class="sheet-b stack" id="msAddList"><button class="mk-pick" data-act="msAddGo" data-k="${k}" data-i="-1"><b>Blank</b><span class="small muted">Start from an empty page</span></button><div class="grp">Starters</div>${list.map((s, i) => `<button class="mk-pick" data-act="msAddGo" data-k="${k}" data-i="${i}"><b>${esc(s.n)}</b><span class="small muted">${have.includes(s.n) ? 'Already in this set' : esc(setGapWords(s.gap, 1))}</span></button>`).join('')}<p class="tiny muted">A starter is a shape with prompts in square brackets for you to write over. A set cannot be switched on while a prompt is left.</p></div>`,
  );
};
A.msAddGo = async ({ k, i }) => {
  const s = (SET_STARTERS[k] || [])[+i],
    first = !(msSet(k) || { emails: [] }).emails.length;
  closeAll();
  try {
    const c = await mkRpc('mkt_set_email_add', {
      p_k: k,
      p: s
        ? {
            name: s.n,
            subject: s.subject,
            gap: first ? 0 : Math.max(1, s.gap),
            blocks: JSON.parse(JSON.stringify(s.blocks)),
          }
        : { gap: first ? 0 : 2, blocks: [{ t: 'p', x: 'Hi {first_name},\n\n' }] },
    });
    await msLoad(true);
    mkEdOpen(c, { set: k });
  } catch (e) {
    toast(
      /too_many/.test(String(e && e.message))
        ? SET_WORDS.full
        : /locked/.test(String(e && e.message))
          ? SET_WORDS.locked
          : mkErr(e),
    );
  }
};
A.msEmail = async ({ k, id }) => {
  if ((msSet(k) || {}).on) return toast(SET_WORDS.locked);
  let c = null;
  try {
    c = await mkRpc('mkt_campaign', { p_id: id });
  } catch (e) {}
  if (!c) return toast('That email could not be opened.');
  mkEdOpen(c, { set: k });
};
async function msPut(k, p) {
  try {
    await mkRpc('mkt_set_put', { p_k: k, p: { tz: msTz(), ...p } });
    return true;
  } catch (e) {
    toast(
      /locked/.test(String(e && e.message))
        ? SET_WORDS.locked
        : /no_days/.test(String(e && e.message))
          ? 'Keep at least one day.'
          : 'That did not save. Check your connection and try again.',
    );
    msLoad(true);
    return false;
  }
}
I.msGap = async el => {
  const s = msSet(el.dataset.k),
    e = s && s.emails.find(x => x.id === el.dataset.id);
  if (!e) return;
  e.gap = +el.value;
  if (await msPut(s.k, { gaps: { [e.id]: e.gap } })) mkDraw();
};
A.msDay = async ({ k, i }) => {
  const s = msSet(k);
  if (!s) return;
  const days = (s.days || []).includes(+i)
    ? s.days.filter(d => d !== +i)
    : [...(s.days || []), +i].sort((a, b) => a - b);
  if (!days.length) return toast('Keep at least one day.');
  s.days = days;
  mkDraw();
  await msPut(k, { days });
};
I.msTm = async el => {
  const s = msSet(el.dataset.k);
  if (!s || !/^\d\d:\d\d$/.test(el.value)) return;
  s.tm = el.value;
  await msPut(s.k, { tm: s.tm });
};
A.msOn = async ({ k }) => {
  const s = msSet(k);
  if (!s || MS.busy) return;
  if (s.on) {
    const n = +((s.n || {}).on || 0);
    return openSheet(
      `${sh('Switch ' + setName(k) + ' off?')}<div class="sheet-b stack"><p>${n ? `${n} ${n === 1 ? 'person is' : 'people are'} part-way through it. They stop for good: nothing more is sent to them from this set.` : 'Nobody is part-way through it.'} Nobody new starts until you switch it on again.</p><div class="row" style="gap:var(--s2)"><button class="btn ghost" data-act="close">Keep it on</button><button class="btn ember" data-act="msOffGo" data-k="${k}" id="msOffGo">Switch it off</button></div></div>`,
    );
  }
  MS.busy = k;
  let r = null;
  try {
    // the time zone the times are read in is this device's, said once as the set goes on
    await mkRpc('mkt_set_put', { p_k: k, p: { tz: msTz() } });
    r = await mkRpc('mkt_set_on', { p_k: k, p_on: true });
  } catch (e) {}
  MS.busy = '';
  if (r && r.on) {
    if ((CO.setAi || {})[k]) {
      delete CO.setAi[k];
      saveCO();
    }
    const why = readyLine(MK.ready);
    toast(why ? setName(k) + ' is on. ' + why : setName(k) + ' is on.', 'good');
  } else toast(setOnWhy(r));
  await msLoad(true);
};
A.msOffGo = async ({ k }) => {
  closeAll();
  try {
    await mkRpc('mkt_set_on', { p_k: k, p_on: false });
    toast(setName(k) + ' is off.');
  } catch (e) {
    toast('It could not be switched off. Check your connection and try again.');
  }
  await msLoad(true);
};
A.msLog = async ({ k }) => {
  openSheet(
    `${sh(SET_WORDS.who + ': ' + setName(k))}<div class="sheet-b stack" id="msLog"><p class="empty">Opening</p></div>`,
  );
  let rows = null;
  try {
    rows = await mkRpc('mkt_set_log', { p_k: k });
  } catch (e) {}
  const box = $('#msLog');
  if (!box) return;
  const of = ((msSet(k) || {}).emails || []).length || 1;
  box.innerHTML = !Array.isArray(rows)
    ? '<p class="empty">It could not be opened. Check your connection and try again.</p>'
    : !rows.length
      ? `<p class="empty">${esc(SET_WORDS.none)}</p>`
      : `<div class="mk-rows">${rows
          .map(r => {
            const l = runLine(r, of);
            return `<div class="mk-row"><span class="mk-row-t"><b class="ell">${esc(r.name || r.email || 'Someone')}</b>${mkPill(l)}</span><span class="small muted">${esc(l.line)}${r.email && r.name ? ' · ' + esc(r.email) : ''}</span></div>`;
          })
          .join('')}</div><p class="tiny muted">${esc(NO_TRACK)}</p>`;
};

/* ---------- on a lead's page in Sales: the set they are on, with Stop (the owner only) ---------- */
const MS_LEAD = {};
function mkSetLeadRow(l) {
  if (!l || !l.id || l.sample || !mkMailOn() || (typeof slOwner === 'function' && !slOwner())) return '';
  const c = MS_LEAD[l.id],
    x = c && Date.now() - c.at < 30000 ? c.x : undefined;
  if (x === undefined) {
    MS_LEAD[l.id] = { at: Date.now(), x: null };
    mkRpc('mkt_set_of_lead', { p_lead: l.id })
      .then(r => {
        MS_LEAD[l.id] = { at: Date.now(), x: r || null };
        const el = $('#msLeadRow');
        if (el && r) el.outerHTML = mkSetLeadRow(l);
      })
      .catch(() => {});
    return '<span id="msLeadRow" hidden></span>';
  }
  if (!x) return '<span id="msLeadRow" hidden></span>';
  return `<p class="small" id="msLeadRow">${ic('send')} ${esc(setLeadLine(x))}. <button class="link" data-act="msLeadStop" data-id="${esc(l.id)}" data-run="${esc(x.run)}">Stop</button></p>`;
}
A.msLeadStop = async ({ id, run }) => {
  try {
    await mkRpc('mkt_set_stop', { p_run: run });
    MS_LEAD[id] = { at: Date.now(), x: null };
    const el = $('#msLeadRow');
    if (el) el.outerHTML = '<span id="msLeadRow" hidden></span>';
    toast('Stopped. Nothing more from that set goes to them.');
  } catch (e) {
    toast('It could not be stopped. Check your connection and try again.');
  }
};
