/* Marketing's Content chip (round 2, B4): a light plan of what to post, by week. The rules and words are
   content.js. The pieces are the coach's own record (CO.content, 200 at most): nothing here is stored
   anywhere else, sent to a client, or posted by Ember. Ember AI is asked for ideas only on a press, with the
   coach's own words, the words on their page and the words they never use: never a lead or a client. */
const MC = { ed: null, ideas: null, busy: false };

const mcList = () => contentClean(CO.content);
function mcSave(list) {
  CO.content = contentClean(list);
  saveCO();
}
const mcToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const mcLinks = () =>
  typeof WEB !== 'undefined' && Array.isArray(WEB.links) ? WEB.links.filter(l => l.code && !l.gone) : [];
const mcUrl = code =>
  CG.page && CG.page.slug ? webLink(CG.page.slug, code && mcLinks().some(l => l.code === code) ? code : undefined) : '';
const mcDay = d =>
  d
    ? new Date(d + 'T12:00:00').toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short' })
    : 'No day yet';

/* the first run's three captions join the plan as Ideas, once */
function mcCarry() {
  if (CO.contentCaps || !(CO.captions || []).length) return;
  const add = contentFromCaptions(CO.captions, CO.content);
  CO.contentCaps = 1;
  if (add.length) mcSave([...mcList(), ...add]);
  else saveCO();
}

function mkContent() {
  mcCarry();
  // the links a piece can carry are the coach's tracked ones
  if (typeof WEB !== 'undefined' && !WEB.asked && typeof wpLoad === 'function') setTimeout(() => wpLoad(), 0);
  const list = mcList(),
    weeks = contentWeeks(list, mcToday());
  const ask = ptOn()
    ? `<section class="card mk-ask" id="mcAsk"><label class="mk-ask-l" for="mcAskT">${ic('spark')} <b>Ideas from Ember AI</b></label><div class="mk-ask-r"><textarea class="inp" id="mcAskT" rows="2" maxlength="400" placeholder="Say what you want to post about. “Three posts for busy parents about eating enough protein.”"></textarea><button class="btn ember" data-act="mcIdeas" id="mcIdeasGo">Give me ideas</button></div><div class="between" style="gap:var(--s2);flex-wrap:wrap"><p class="tiny muted" style="flex:1 1 220px">${esc(CONTENT_WORDS.aiNote)}</p><button class="btn sm ghost" data-act="mcWeek" id="mcWeek">${ic('cal')} Plan my week</button></div><p class="tiny muted" id="mcWeekNote">${esc(CONTENT_WORDS.weekNote)}</p></section>`
    : '';
  const head = `<section class="card stack" id="mcHead"><div class="between"><h2>Content</h2><button class="btn sm ember" data-act="mcNew" id="mcNew">${ic('plus')} New piece</button></div><p class="small">${esc(CONTENT_WORDS.lead)}</p></section>`;
  const rows = weeks
    .map(
      w =>
        `<section class="card mc-week" data-k="${w.k}"><div class="grp">${esc(w.name)}</div><div class="mk-rows">${w.rows
          .map(
            p =>
              `<button class="mk-row mc-row" data-act="mcOpen" data-id="${esc(p.id)}"><span class="mk-row-t"><b class="ell">${esc(p.title)}</b><span class="mk-st t-${p.st === 'posted' ? 'good' : p.st === 'draft' ? 'wait' : 'none'}">${esc(contentSt(p.st))}</span></span><span class="small muted">${esc([contentPf(p.pf), mcDay(p.d)].filter(Boolean).join(' · '))}</span></button>`,
          )
          .join('')}</div></section>`,
    )
    .join('');
  return `${head}${ask}${rows || `<section class="card" id="mcEmpty"><p class="small muted">Nothing planned yet. Add a piece, or start from an idea.</p></section>`}`;
}

/* ---------- one piece ---------- */
function mcSheet() {
  const p = MC.ed.p,
    links = mcLinks(),
    wins = typeof WPD !== 'undefined' && Array.isArray(WPD.results) ? WPD.results.filter(r => r.state === 'yes') : [];
  return `${sh(MC.ed.isNew ? 'New piece' : 'A piece')}<div class="sheet-b stack" id="mcEd">
    ${MC.ed.ai ? `<p class="banner mk-ai" id="mcAiNote">${ic('spark')}<span><b>${esc(CONTENT_WORDS.ai)}.</b> Read every line: it is yours once you post it.</span></p>` : ''}
    <label class="f">Title, for your own list<input class="inp" id="mcTitle" maxlength="${CONTENT_MAX.title}" value="${esc(p.title)}" autocomplete="off"></label>
    <div class="sl-two"><label class="f">Where<select class="inp" id="mcPf">${CONTENT_PLATFORMS.map(([k, w]) => `<option value="${k}" ${p.pf === k ? 'selected' : ''}>${esc(w)}</option>`).join('')}</select></label><label class="f">Day<input class="inp" type="date" id="mcD" value="${esc(p.d)}"></label></div>
    <div class="seg" role="group" aria-label="Where it stands" id="mcSt">${CONTENT_STATUS.map(([k, w]) => `<button type="button" data-act="mcSt" data-v="${k}" aria-pressed="${p.st === k}">${w}</button>`).join('')}</div>
    <label class="f">First line<input class="inp" id="mcHook" maxlength="${CONTENT_MAX.hook}" value="${esc(p.hook)}" autocomplete="off"></label>
    <label class="f">Caption<textarea class="inp" id="mcCap" rows="7" maxlength="${CONTENT_MAX.caption}">${esc(p.cap)}</textarea></label>
    ${MC.ed.isNew && wins.length ? `<button class="link" data-act="mcWin" id="mcWin" style="align-self:flex-start">Start from a client’s own words</button><p class="tiny muted">${esc(CONTENT_WORDS.win)}</p>` : ''}
    ${
      CG.page && CG.page.slug
        ? `<label class="f">The link that goes with it<select class="inp" id="mcLink"><option value="">Your page, the plain address</option>${links.map(l => `<option value="${esc(l.code)}" ${p.link === l.code ? 'selected' : ''}>${esc(l.label)}</option>`).join('')}</select></label><p class="tiny muted">A link of its own tells you, under Links and sources, which piece brought people.</p>`
        : ''
    }
    <p class="tiny muted">Ember posts nothing. Copy it, post it yourself, then mark it posted.</p></div>
    <div class="sheet-f">${MC.ed.isNew ? '' : `<button class="icon-btn" data-act="mcDel" aria-label="Delete this piece">${ic('trash')}</button>`}${!MC.ed.isNew && typeof mkMailOn === 'function' && mkMailOn() ? `<button class="btn ghost" data-act="mcEmail" id="mcEmail">${ic('send')} Make it an email</button>` : ''}<button class="btn ghost" data-act="mcCopy" id="mcCopy">${ic('copy')} Copy</button>${navigator.share ? `<button class="btn ghost" data-act="mcShare" id="mcShare">${ic('out')} Share</button>` : ''}<button class="btn ember" data-act="mcKeep" id="mcKeep">${MC.ed.isNew ? 'Save' : 'Done'}</button></div>`;
}
function mcRead() {
  const p = MC.ed.p,
    v = id => ($('#' + id) ? $('#' + id).value : undefined);
  Object.assign(p, {
    title: v('mcTitle') ?? p.title,
    pf: v('mcPf') ?? p.pf,
    d: v('mcD') ?? p.d,
    hook: v('mcHook') ?? p.hook,
    cap: v('mcCap') ?? p.cap,
    link: v('mcLink') ?? p.link,
  });
  return p;
}
function mcOpenWith(p, more) {
  MC.ed = { p: { title: '', pf: 'ig', st: 'idea', d: '', hook: '', cap: '', link: '', ...p }, ...(more || {}) };
  openSheet(mcSheet());
}
A.mcPlan = () => A.mhGo({ v: 'content' });
A.mcNew = () => {
  if (mcList().length >= CONTENT_KEEP) return toast(CONTENT_WORDS.full);
  mcOpenWith({}, { isNew: true });
};
A.mcOpen = ({ id }) => {
  const p = mcList().find(x => x.id === id);
  if (p) mcOpenWith(p);
};
A.mcSt = ({ v }) => {
  mcRead().st = v;
  for (const b of document.querySelectorAll('#mcSt button')) b.setAttribute('aria-pressed', String(b.dataset.v === v));
};
A.mcWin = () => {
  const wins = WPD.results.filter(r => r.state === 'yes'),
    p = contentFromWin(wins[0]);
  if (!p) return;
  mcRead();
  Object.assign(MC.ed.p, { title: MC.ed.p.title || p.title, cap: p.cap });
  if ($('#mcTitle')) $('#mcTitle').value = MC.ed.p.title;
  if ($('#mcCap')) $('#mcCap').value = MC.ed.p.cap;
};
/* kept: the piece joins the plan, or takes the place of the one it was */
function mcPut() {
  const p = contentPiece(mcRead());
  if (!p) {
    toast('Give it a title, for your own list.');
    return null;
  }
  const list = mcList().filter(x => x.id !== p.id);
  if (list.length >= CONTENT_KEEP) {
    toast(CONTENT_WORDS.full);
    return null;
  }
  // changed today: it leads its week
  mcSave([{ ...p, at: Date.now() }, ...list]);
  MC.ed.p = p;
  MC.ed.isNew = false;
  MC.ed.ai = 0;
  return p;
}
A.mcKeep = () => {
  if (!mcPut()) return;
  closeAll();
  MC.ed = null;
  render();
};
A.mcCopy = () => {
  const p = mcRead(),
    text = contentCopy(p, mcUrl(p.link));
  if (!text) return toast('There is nothing to copy yet.');
  copyText(text, mcUrl(p.link) ? 'Copied, with your link.' : 'Copied.');
};
A.mcShare = async () => {
  const p = mcRead(),
    url = mcUrl(p.link);
  try {
    await navigator.share({ text: contentCopy(p), ...(url ? { url } : {}) });
  } catch (e) {}
};
A.mcDel = () => {
  const id = MC.ed.p.id;
  mcSave(mcList().filter(x => x.id !== id));
  closeAll();
  MC.ed = null;
  render();
  toast('Deleted.');
};

/* ---------- ideas from Ember AI, only on a press ---------- */
const mcAvoid = () =>
  (typeof MEMO !== 'undefined' && Array.isArray(MEMO.rows) ? MEMO.rows : [])
    .filter(r => r.kind === 'avoid')
    .map(r => r.t)
    .join(', ')
    .slice(0, 400) || 'none';
A.mcIdeas = async (d, el) => {
  const ask = ($('#mcAskT').value || '').trim();
  if (ask.length < 8) return toast('Say in a sentence what you want to post about.');
  if (MC.busy) return;
  MC.busy = true;
  el.disabled = true;
  el.textContent = 'Thinking…';
  let got = null,
    err = null;
  try {
    if (typeof memLoad === 'function') await memLoad().catch(() => {});
    got = contentDraftCheck(
      await AI.sample.json(
        [
          'content_draft',
          { ask: ask.slice(0, 400), page: mkPageWords(), avoid: mcAvoid(), n: '3', tone: coTone() || '' },
        ],
        { cache: false },
      ),
    );
  } catch (e) {
    err = e;
  }
  MC.busy = false;
  el.disabled = false;
  el.textContent = 'Give me ideas';
  if (err) return toast(aiError(err));
  if (!got || !got.ideas.length)
    return toast(
      got && got.dropped.length
        ? 'Every idea read as a promise or a health claim, so none is shown. Try other words.'
        : 'Nothing usable came back. Try again.',
    );
  MC.ideas = got;
  mcIdeasSheet();
};
function mcIdeasSheet() {
  const g = MC.ideas;
  openSheet(
    `${sh(g.days ? 'Your week' : 'Ideas')}<div class="sheet-b stack" id="mcIdeas">${g.days && g.days.length > 1 ? `<button class="btn sm ghost" data-act="mcWeekAll" style="align-self:flex-start">Keep all ${g.ideas.length}</button>` : ''}<p class="banner mk-ai">${ic('spark')}<span><b>${esc(CONTENT_WORDS.ai)}.</b> Keep the ones you want and make them yours.${g.dropped.length ? ` It left out ${g.dropped.length === 1 ? 'a sentence' : 'some sentences'} that read as a promise or a claim (“${esc(g.dropped[0])}”).` : ''}</span></p>${g.ideas
      .map(
        (x, i) =>
          `<div class="card stack mc-idea" data-i="${i}"><div class="between"><b>${esc(x.title)}</b><span class="tiny muted">${esc([g.days && g.days[i] ? mcDay(g.days[i]) : '', contentPf(x.platform)].filter(Boolean).join(' · '))}</span></div>${x.hook ? `<p class="small"><b>${esc(x.hook)}</b></p>` : ''}<p class="small" style="white-space:pre-wrap">${esc(x.caption)}</p>${x.kept ? `<p class="tiny mk-ok">${ic('check')} In your plan as an Idea.</p>` : `<button class="btn sm ghost" data-act="mcIdeaKeep" data-i="${i}" style="align-self:flex-start">Keep as an idea</button>`}</div>`,
      )
      .join('')}</div>`,
  );
}
A.mcIdeaKeep = ({ i }) => {
  const x = MC.ideas && MC.ideas.ideas[+i],
    p = x && contentFromIdea(x);
  if (!p) return;
  // a week planned: each idea goes on its own day
  if (MC.ideas.days && MC.ideas.days[+i]) p.d = MC.ideas.days[+i];
  if (mcList().length >= CONTENT_KEEP) return toast(CONTENT_WORDS.full);
  mcSave([p, ...mcList()]);
  x.kept = 1;
  // said in place: the sheet stays as it is
  const b = document.querySelector(`#mcIdeas .mc-idea[data-i="${+i}"] [data-act="mcIdeaKeep"]`);
  if (b) b.outerHTML = `<p class="tiny mk-ok">${ic('check')} In your plan as an Idea.</p>`;
  render();
};

/* ---------- Plan my week: five ideas from what happened this week, counted here; only counts go to Ember AI ---------- */
function mcWeekFacts() {
  const since = Date.now() - 7 * 864e5,
    sinceD = dkey(new Date(since));
  const real = (typeof clientList === 'function' ? clientList() : []).filter(
    c => c && c.kind !== 'sample' && c.kind !== 'me' && !c.self && !coArchived(c),
  );
  let ck = 0,
    pb = 0,
    fresh = 0;
  for (const c of real) {
    ck += ckList(c).filter(k => k && k.created_at && Date.parse(k.created_at) >= since).length;
    if (c.st && c.st.prD && c.st.prD >= sinceD) pb++;
    const l = typeof lifeFor === 'function' ? lifeFor(c) : null;
    if (l && l.k === 'joining') fresh++;
  }
  const recipes = ((typeof LIB !== 'undefined' && LIB.items) || [])
    .filter(x => x.kind === 'recipe')
    .slice(0, 3)
    .map(x => x.title);
  const free = ((typeof WPD !== 'undefined' && WPD.items && WPD.items.magnets) || [])
    .filter(m => m.live)
    .map(m => m.title);
  return { ck, pb, fresh, clients: real.length, recipes, free };
}
A.mcWeek = async (d, el) => {
  if (MC.busy) return;
  if (mcList().length + 5 > CONTENT_KEEP) return toast(CONTENT_WORDS.full);
  MC.busy = true;
  el.disabled = true;
  el.textContent = 'Planning…';
  let got = null,
    err = null;
  try {
    if (typeof memLoad === 'function') await memLoad().catch(() => {});
    got = contentDraftCheck(
      await AI.sample.json(
        [
          'content_draft',
          { ask: weekAsk(mcWeekFacts()), page: mkPageWords(), avoid: mcAvoid(), n: '5', tone: coTone() || '' },
        ],
        { cache: false },
      ),
    );
  } catch (e) {
    err = e;
  }
  MC.busy = false;
  el.disabled = false;
  el.innerHTML = `${ic('cal')} Plan my week`;
  if (err) return toast(aiError(err));
  if (!got || !got.ideas.length) return toast('Nothing usable came back. Try again.');
  got.days = weekDays(mcToday(), got.ideas.length);
  MC.ideas = got;
  if (d && d.over) closeSheet(); // asked from a sheet of its own, which the ideas take the place of
  mcIdeasSheet();
};
A.mcWeekAll = () => {
  (MC.ideas ? MC.ideas.ideas : []).forEach((x, i) => {
    if (!x.kept) A.mcIdeaKeep({ i });
  });
};
/* a piece becomes a campaign email in one press: the words go into a new campaign, which is still checked and tested */
A.mcEmail = async () => {
  const p = mcPut();
  if (!p) return;
  const e = pieceEmail(p);
  closeAll();
  MC.ed = null;
  A.mkV({ v: 'mail' });
  await mkCreate({ name: e.name, subject: e.subject, preview: e.preview, blocks: e.blocks });
};
