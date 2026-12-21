/* ================= the Library: what a coach keeps for all their clients (round 1) =================
   The plan is "Ember for coaches: the five shared tools". This round: the vault as a real library, kept once
   on the server (coach_items) instead of copied into every client's record; one way to say who gets an item
   (everyone and each new client, a tag, or chosen clients); what came back (opened, finished); and broadcasts
   in place of "Message everyone".

   The rules that hold: a client's app is given only the items sent to them or to everyone, and never reads the
   coach's tables. What comes back is opened and finished, nothing else. Tags are the coach's own and stay in
   the coach's documents (CO.libAud): the server only ever sees which clients an item went to. */
const LIB = { items: null, sends: [], busy: false, ed: null, q: '', f: '' }; // f: the kind Guides and files is narrowed to
const LIB_KINDS = {
  link: ['link', 'A link', 'A page, a video or a file that lives somewhere else'],
  guide: ['book', 'A guide', 'Written here, with headings and lists'],
  list: ['check', 'A checklist', 'Lines for the client to tick off'],
  file: ['upload', 'A file', 'A PDF or a picture you upload, up to 25 MB'],
  video: ['play', 'A video', 'One you upload, up to 200 MB'],
  package: ['cal', 'A phase', ''], // under Packages (08vl-packages.js)
  // these three live under Recipes and menus (08vd-recipes.js); they are here so anything can draw their icon
  recipe: ['fork', 'A recipe', ''],
  book: ['book', 'A recipe book', ''],
  menu: ['cal', 'A menu', ''],
};
/* (The browser tests, which run without an account, put a stand-in for the coach's items on window.__libStand,
   { items, sends }, so the Library's shelves can be drawn full; it is read only on a device with no account.) */
const libStand = () => (!Store.durable && /** @type {any} */ (window).__libStand) || null;
const libOn = () => !!libStand() || (coachingOn() && Store.durable && !DEMO);
/* the clients a coach can send to: people with their own account who accepted */
const libClients = () => clientList().filter(c => c.kind === 'live' && c.link && !coArchived(c));
async function libLoad(force) {
  if (libStand()) {
    LIB.items = LIB.items || libStand().items || [];
    LIB.sends = libStand().sends || [];
    // clients with an account, for the broadcasts test (castStand), which has no server to read them from
    if (libStand().live && !Object.keys(LIVE).length) LIVE = clone(libStand().live);
    return;
  }
  if (!libOn() || LIB.busy || (LIB.items && !force)) return;
  LIB.busy = true;
  try {
    const api = await cgApi();
    let items = await api.items();
    // the first time: the vault that was typed as a list becomes items, each still for everyone
    const old = (CO.vault && CO.vault.list) || [];
    if (!items.length && old.length && !CO.vaultMoved) {
      items = await api.itemsAdd(
        old.map((v, i) => ({
          kind: 'link',
          title: v.t,
          body: { url: v.url || '', note: v.note || '' },
          folder: v.f || '',
          pos: i,
          to_all: true,
        })),
      );
      CO.vaultMoved = 1;
      saveCO();
    }
    LIB.items = items;
    LIB.sends = await api.itemSends();
    await libTagSync(api);
  } catch (e) {
    LIB.items = LIB.items || [];
  }
  LIB.busy = false;
  if (
    isCoach() &&
    ['vault', 'casts', 'recipes', 'pkgs', 'library', 'learn', 'ltrain'].includes(S.tab) &&
    !sheets.length
  )
    render();
  else if (isCoach() && $('#ccBody')) renderClient(); // a client's page shows their packages once the library is in
}
/* who an item reaches: everyone who is a client now, or the ones it was sent to by name */
const libReach = it =>
  it.to_all
    ? libClients()
    : libClients().filter(c => LIB.sends.some(s => s.item_id === it.id && s.link_id === c.link && s.direct));
const libSend = (it, c) => LIB.sends.find(s => s.item_id === it.id && s.link_id === c.link);
/* an item sent to a tag also goes to anyone given that tag since */
async function libTagSync(api) {
  for (const it of LIB.items) {
    const aud = (CO.libAud || {})[it.id];
    if (it.to_all || !aud || !(aud.tags || []).length) continue;
    const missing = audLinks(aud).filter(l => !LIB.sends.some(s => s.item_id === it.id && s.link_id === l && s.direct));
    if (missing.length) {
      await api.itemSend(it.id, missing).catch(() => {});
      LIB.sends = await api.itemSends();
    }
  }
}
/* the links only, as the older list: kept in step so an app that has not been updated still shows them */
function libLegacy() {
  return (LIB.items || [])
    .filter(it => it.kind === 'link' && it.to_all)
    .map(it => ({
      id: 'v' + hashStr(it.title + ((it.body || {}).url || '')),
      t: it.title,
      url: safeUrl((it.body || {}).url || ''),
      note: ((it.body || {}).note || '').slice(0, 160),
      ...(it.folder ? { f: it.folder } : {}),
    }));
}
async function libLegacySync() {
  const list = libLegacy();
  if (JSON.stringify(list) === JSON.stringify((CO.vault || {}).list || [])) return;
  CO.vault = { list };
  CO.vaultMoved = 1;
  saveCO();
  await cgSendAll('vault', CO.vault);
}

/* ---------- who gets it: one control, used by the vault and by broadcasts ---------- */
const audLinks = aud => {
  if (!aud) return [];
  const cs = libClients();
  if (aud.all) return cs.map(c => c.link);
  return cs
    .filter(c => (aud.ids || []).includes(c.link) || coTagsOf(c).some(t => (aud.tags || []).includes(t)))
    .map(c => c.link);
};
const audWords = aud => {
  if (!aud) return 'Nobody yet';
  if (aud.all) return 'Everyone, and each new client';
  const n = audLinks(aud).length,
    tags = aud.tags || [];
  return n
    ? (tags.length ? cgList(tags.map(t => '"' + t + '"')) + ': ' : '') + n + ' client' + (n === 1 ? '' : 's')
    : 'Nobody yet';
};
let AUD = null;
function audPick(cur, onDone, opts = {}) {
  AUD = { aud: clone(cur || { all: true, tags: [], ids: [] }), onDone, opts };
  openSheet(
    `${sh(opts.title || 'Who gets it')}<div class="sheet-b">${opts.sub ? `<p class="small"><b>${esc(opts.sub)}</b></p>` : ''}<div class="stack" id="audBody"></div></div><div class="sheet-f"><button class="btn" data-act="audDone" id="audGo">${opts.title || 'Done'}</button></div>`,
  );
  audDraw();
}
function audDraw() {
  const a = AUD.aud,
    tags = coAllTags(),
    cs = libClients();
  $('#audBody').innerHTML =
    `<button class="chk" data-act="audAll" data-v="1" aria-pressed="${a.all ? 'true' : 'false'}"><span class="tb"></span><span>${AUD.opts.once ? 'Everyone' : 'Everyone, and each new client'}<small class="muted" style="display:block;font-weight:400">${cs.length} client${cs.length === 1 ? '' : 's'} now</small></span></button>
    <button class="chk" data-act="audAll" data-v="" aria-pressed="${a.all ? 'false' : 'true'}"><span class="tb"></span><span>Only some</span></button>
    ${
      a.all
        ? ''
        : `${tags.length ? `<div class="f">By tag<div class="chips">${tags.map(t => `<button class="chip-b" data-act="audTag" data-t="${esc(t)}" aria-pressed="${(a.tags || []).includes(t)}">${esc(t)}</button>`).join('')}</div></div>` : ''}
      <div class="f">By name<div class="stack" style="gap:6px;margin-top:6px">${cs.map(c => `<button class="chk" data-act="audOne" data-l="${c.link}" aria-pressed="${(a.ids || []).includes(c.link) ? 'true' : 'false'}"><span class="tb"></span><span>${esc(c.name)}</span></button>`).join('') || '<p class="small muted">No clients with their own account yet.</p>'}</div></div>
      <p class="small muted" id="audN">${audWords(a)}</p>`
    }
    <p class="tiny muted">Tags are yours: a client never sees them. ${AUD.opts.once ? '' : 'Someone given a tag later gets what was sent to that tag.'}</p>`;
}
A.audAll = ({ v }) => {
  AUD.aud.all = !!v;
  audDraw();
};
A.audTag = ({ t }) => {
  const a = AUD.aud;
  a.tags = (a.tags || []).includes(t) ? a.tags.filter(x => x !== t) : (a.tags || []).concat([t]);
  audDraw();
};
A.audOne = ({ l }) => {
  const a = AUD.aud;
  a.ids = (a.ids || []).includes(l) ? a.ids.filter(x => x !== l) : (a.ids || []).concat([l]);
  audDraw();
};
A.audDone = () => {
  const { aud, onDone } = AUD;
  closeSheet();
  onDone(aud);
};

/* ---------- what a client sees of an item: used for the preview and for the real thing ---------- */
/* a guide is plain writing: a line starting "# " is a heading, "- " a list item, an empty line ends a
   paragraph, **words** are bold, and a web address becomes a link */
function guideHtml(text) {
  const inline = t =>
      esc(t)
        .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
        .replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, u =>
          safeUrl(u.replace(/&amp;/g, '&'))
            ? `<a class="link" href="${u}" target="_blank" rel="noopener noreferrer">${u.replace(/^https?:\/\//, '')}</a>`
            : u,
        ),
    out = [];
  let para = [],
    list = [];
  const flush = () => {
    if (para.length) out.push(`<p>${para.join('<br>')}</p>`);
    if (list.length) out.push(`<ul>${list.map(l => `<li>${l}</li>`).join('')}</ul>`);
    para = [];
    list = [];
  };
  for (const raw of String(text || '').split('\n')) {
    const l = raw.trim();
    if (!l) flush();
    else if (/^#{1,3}\s+/.test(l)) {
      flush();
      out.push(`<h3>${inline(l.replace(/^#{1,3}\s+/, ''))}</h3>`);
    } else if (/^[-*]\s+/.test(l)) {
      if (para.length) flush();
      list.push(inline(l.replace(/^[-*]\s+/, '')));
    } else {
      if (list.length) flush();
      para.push(inline(l));
    }
  }
  flush();
  return `<div class="guide">${out.join('') || '<p class="muted">Nothing written yet.</p>'}</div>`;
}
const libLines = it => (((it.body || {}).lines || []).length ? it.body.lines : []);
function libItemBody(it, ticks, live) {
  const b = it.body || {};
  if (it.kind === 'guide') return guideHtml(b.text);
  if (it.kind === 'list')
    return `<div class="stack" style="gap:6px">${
      libLines(it)
        .map(
          (l, i) =>
            `<button class="chk" ${live ? `data-act="libTick" data-id="${it.id}" data-i="${i}"` : 'disabled'} aria-pressed="${ticks && ticks[i] ? 'true' : 'false'}"><span class="tb"></span><span>${esc(l)}</span></button>`,
        )
        .join('') || '<p class="muted small">No lines yet.</p>'
    }</div>`;
  const url = safeUrl(b.url || '');
  return `${b.note ? `<p class="small" style="white-space:pre-wrap">${esc(b.note)}</p>` : ''}${url ? `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${ic('link')} Open it</a><p class="tiny muted">Opens ${esc(url.replace(/^https?:\/\//, '').split('/')[0])}, outside Ember.</p>` : ''}`;
}
const libSub = it =>
  it.kind === 'video'
    ? ['Video', vidMins((it.body || {}).secs)].filter(Boolean).join(' · ')
    : it.kind === 'package'
      ? 'Phase'
      : it.kind === 'file' || isFood(it)
        ? ktSub(it)
        : it.kind === 'guide'
          ? 'Guide'
          : it.kind === 'list'
            ? 'Checklist · ' + libLines(it).length + ' line' + (libLines(it).length === 1 ? '' : 's')
            : (it.body || {}).note || ((it.body || {}).url || '').replace(/^https?:\/\//, '').split('/')[0] || 'A note';

/* ---------- the coach: the vault page ---------- */
/* the heading of a shelf kept with the account: the same as every other shelf's (lbHead in 08vn-library.js) */
const libHead = (title, sub, right) => lbHead(title, sub, right);
/* Guides and files: everything a coach keeps for clients that is not a recipe, a meal plan or a package. A file
   uploaded from Recipes is here too. One line of chips narrows it to a kind. */
const LIB_F = [
  ['', 'All'],
  ['guide', 'Guides'],
  ['link', 'Links'],
  ['list', 'Checklists'],
  ['file', 'Files'],
  ['video', 'Videos'],
];
function libVaultPage() {
  const title = 'Guides and files';
  if (!libOn())
    return `${libHead(title, '', '')}<p class="empty">Guides, links, checklists and files are kept with your account and go to clients who have their own. Sign in and invite a client, and this is where you keep them.</p>`;
  if (LIB.items === null) {
    libLoad();
    return `${libHead(title, '', '')}<div class="busy"><div class="spinner"></div>Opening your guides and files</div>`;
  }
  const q = LIB.q.trim().toLowerCase(),
    vault = LIB.items.filter(lbIsDoc), // recipes, books, meal plans and packages have shelves of their own, and a video of an exercise sits with its exercise
    kinds = LIB_F.filter(([k]) => !k || vault.some(it => it.kind === k));
  if (!kinds.some(([k]) => k === LIB.f)) LIB.f = '';
  const items = vault.filter(
      it =>
        (!LIB.f || it.kind === LIB.f) &&
        (!q || (it.title + ' ' + it.folder + ' ' + libSub(it)).toLowerCase().includes(q)),
    ),
    folders = [];
  for (const it of items) {
    let g = folders.find(x => x.f === it.folder);
    if (!g) folders.push((g = { f: it.folder, list: [] }));
    g.list.push(it);
  }
  const card = it => {
    const reach = libReach(it),
      opened = reach.filter(c => (libSend(it, c) || {}).opened_at).length;
    return `<div class="lib-i lbx-li">${lbmTick({ key: 'i:' + it.id, n: it.title })}<button class="lbx-lb" ${lbmOn() ? `data-act="lbmPick" data-id="i:${it.id}"` : `data-act="libEdit" data-id="${it.id}"`}><span class="av sm">${ic(LIB_KINDS[it.kind][0])}</span><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(it.title)}</b><span class="small muted ell" style="display:block">${esc(libSub(it))}</span></span><span class="lib-m">${it.pinned ? '<span class="pill gold">Start here</span>' : ''}${lbWho({ n: reach.length, all: it.to_all })}${reach.length ? `<span class="tiny muted tn">Opened by ${opened} of ${reach.length}</span>` : ''}</span></button>${coDesk() && !lbmOn() ? `<button class="btn sm ghost lbx-as" data-act="lbAssign" data-id="i:${it.id}">Assign</button>` : ''}</div>`;
  };
  return `${libHead(
    title,
    vault.length
      ? vault.length + ' item' + (vault.length === 1 ? '' : 's') + ' for your clients'
      : 'Guides, links, checklists, files and videos for your clients',
    `${vault.length > 6 ? `<input class="inp lb-q" id="libQ" type="search" placeholder="Search guides and files" autocomplete="off" data-on="libQ" value="${esc(LIB.q)}" aria-label="Search guides and files">` : ''}<button class="btn sm ember" data-act="libNew">${ic('plus')} New</button>`,
  )}${ptOn() && !q ? ptAskHtml('guide') : ''}
    ${kinds.length > 2 ? `<div class="chips lbx-chips" id="libF">${kinds.map(([k, l]) => `<button class="chip-b" data-act="libF" data-k="${k}" aria-pressed="${LIB.f === k}">${l}</button>`).join('')}</div>` : ''}
    ${lbmLine(items.map(it => ({ key: 'i:' + it.id })))}<div id="libList">${
      folders.length
        ? folders
            .map(
              g =>
                `${g.f || folders.length > 1 ? `<div class="grp">${esc(g.f || 'No folder')}${COURSE_RE.test(g.f) ? ` <span class="pill">Course: done in order</span> <button class="link" data-act="pkgFromCourse" data-f="${esc(g.f)}">Turn into a phase</button>` : ''}</div>` : ''}<section class="card lib-l">${g.list.map(card).join('')}</section>`,
            )
            .join('')
        : `<p class="empty">${q || LIB.f ? 'Nothing matches that.' : 'Nothing here yet. Add a link to something you already have, write a guide here, or upload a file.'}</p>`
    }</div>
    <p class="tiny muted">A client sees only what was assigned to them or to everyone. You are told whether each one opened it, and nothing else about what they did. <button class="link" data-act="coVault">Edit links as a list</button></p>`;
}
A.libF = ({ k }) => {
  LIB.f = k || '';
  render();
};
I.libQ = el => {
  LIB.q = el.value;
  const at = el.selectionStart;
  render();
  const again = /** @type {HTMLInputElement} */ ($('#libQ'));
  if (again) {
    again.focus();
    again.setSelectionRange(at, at);
  }
};
A.libNew = ({ kind } = {}) => {
  if (!kind)
    return openSheet(
      `${sh('Add a guide, a link or a file')}<div class="sheet-b">${Object.entries(LIB_KINDS)
        .filter(([, v]) => v[2])
        .map(
          ([k, [icon, name, sub]]) =>
            `<button class="act" data-act="libNew" data-kind="${k}">${ic(icon)}<span>${name}<small>${sub}</small></span></button>`,
        )
        .join('')}</div>`,
    );
  closeSheet();
  if (kind === 'file') return A.ktUploadVault();
  if (kind === 'video') return A.vidUpload();
  libEditor({ id: '', kind, title: '', body: {}, folder: '', to_all: true, pinned: false });
};
A.libEdit = ({ id }) => {
  const it = (LIB.items || []).find(x => x.id === id);
  if (it && it.kind === 'video') return vidEditor(it);
  if (it && isPkg(it)) return A.pkgEdit({ id });
  if (it && (it.kind === 'file' || isFood(it))) return A.ktEdit({ id });
  if (it) libEditor(it);
};
function libEditor(it) {
  const aud = it.id
    ? it.to_all
      ? { all: true, tags: [], ids: [] }
      : { all: false, tags: [], ids: [], ...((CO.libAud || {})[it.id] || {}) }
    : { all: true, tags: [], ids: [] };
  if (it.id && !it.to_all)
    aud.ids = [
      ...new Set((aud.ids || []).concat(LIB.sends.filter(s => s.item_id === it.id && s.direct).map(s => s.link_id))),
    ];
  LIB.ed = { id: it.id, kind: it.kind, aud, pinned: !!it.pinned };
  const b = it.body || {},
    folders = [...new Set(LIB.items.map(x => x.folder).filter(Boolean))],
    reach = it.id ? libReach(it) : [];
  const box = openSheet(
    `${sh(it.id ? 'Change it' : LIB_KINDS[it.kind][1])}<div class="sheet-b lib-ed"><div class="stack">
      <label class="f">Title<input class="inp" id="liT" maxlength="80" value="${esc(it.title)}" autocomplete="off" data-on="libPrev" placeholder="${it.kind === 'guide' ? 'Eating out without losing the week' : it.kind === 'list' ? 'Before your first session' : 'Managing a night out'}"></label>
      ${
        it.kind === 'guide'
          ? `<label class="f">The guide<textarea class="inp" id="liB" rows="12" maxlength="12000" data-on="libPrev" placeholder="# The short version&#10;Pick the protein first.&#10;&#10;- One starter or one dessert, not both&#10;- Water between drinks">${esc(b.text || '')}</textarea><small class="muted">A line starting # is a heading, a line starting - is a point, **two stars** make words bold, and a web address becomes a link.</small></label>${AI.sample ? `<button class="btn sm ghost" data-act="libDraft" style="align-self:flex-start">${ic('spark')} Draft it with Ember AI</button>` : ''}`
          : it.kind === 'list'
            ? `<label class="f">One thing to tick on each line<textarea class="inp" id="liL" rows="8" maxlength="2000" data-on="libPrev" placeholder="Fill in the consultation form&#10;Weigh in on Monday morning&#10;Book your first call">${esc(libLines(it).join('\n'))}</textarea></label>`
            : `<label class="f">Link<input class="inp" id="liU" type="url" maxlength="300" value="${esc(b.url || '')}" autocapitalize="off" spellcheck="false" data-on="libPrev" placeholder="https://"></label><label class="f">A line about it, optional<input class="inp" id="liN" maxlength="160" value="${esc(b.note || '')}" data-on="libPrev" placeholder="Ten minutes, watch before the weekend"></label>`
      }
      <label class="f">Folder, optional<input class="inp" id="liF" maxlength="40" value="${esc(it.folder)}" list="liFs" autocomplete="off" placeholder="Start here"><datalist id="liFs">${folders.map(f => `<option value="${esc(f)}">`).join('')}</datalist><small class="muted">A folder named "Course: ..." is done in order, one lesson after another.</small></label>
      <button class="chk" id="liPin" data-act="cgPageOpen" aria-pressed="${it.pinned ? 'true' : 'false'}"><span class="tb"></span><span>Start here<small class="muted" style="display:block;font-weight:400">Shown first, at the top of their library</small></span></button>
      <div class="card stack" style="gap:6px"><div class="between"><b>Who gets it</b><button class="link" data-act="libAud">Change</button></div><p class="small" id="liAud">${esc(audWords(aud))}</p></div>
      ${
        it.id
          ? `<div class="card stack" style="gap:2px" id="liWho"><b>Who has it</b>${
              reach.length
                ? reach
                    .map(c => {
                      const s = libSend(it, c) || {};
                      return `<div class="between small" style="padding:7px 0;border-top:1px solid var(--line)"><span>${esc(c.name)}</span><span class="row" style="gap:8px"><span class="pill ${s.done_at ? 'good' : s.opened_at ? '' : 'gold'}">${s.done_at ? 'Finished' : s.opened_at ? 'Opened' : 'Not opened yet'}</span>${s.opened_at ? '' : `<button class="link" data-act="libNudge" data-id="${it.id}" data-c="${c.id}">Nudge</button>`}</span></div>`;
                    })
                    .join('')
                : `<p class="small muted">It has not been assigned to anyone yet.</p>`
            }</div>`
          : ''
      }</div>
      <div class="lib-pv"><div class="tiny muted" style="margin-bottom:6px">What your client sees</div><div class="phone" id="liPrev"></div></div></div>
    <div class="sheet-f row" style="gap:8px">${it.id ? `<button class="btn ghost" style="width:auto" data-act="libDel">Delete</button>` : ''}<button class="btn" data-act="libSave" id="liGo">${it.id ? 'Save' : 'Save and send'}</button></div>`,
    true,
  );
  box.parentElement.classList.add('lib-dlg');
  I.libPrev();
}
/* what is in the editor now, as an item */
function libRead() {
  const kind = LIB.ed.kind,
    v = id => (($(id) || {}).value || '').trim();
  return {
    kind,
    title: v('#liT').slice(0, 80),
    body:
      kind === 'guide'
        ? { text: v('#liB').slice(0, 12000) }
        : kind === 'list'
          ? {
              lines: v('#liL')
                .split('\n')
                .map(l => l.trim().slice(0, 120))
                .filter(Boolean)
                .slice(0, 30),
            }
          : { url: safeUrl(v('#liU')) || '', note: v('#liN').slice(0, 160) },
    folder: v('#liF').slice(0, 40),
    pinned: $('#liPin').getAttribute('aria-pressed') === 'true',
  };
}
I.libPrev = () => {
  const p = $('#liPrev');
  if (!p || !LIB.ed) return;
  const it = libRead();
  p.innerHTML = `<div class="ph-h">${esc(it.title || 'Title')}</div><div class="ph-b">${libItemBody({ ...it, id: '' }, null, false)}</div>`;
};
A.libAud = () =>
  audPick(LIB.ed.aud, aud => {
    LIB.ed.aud = aud;
    $('#liAud').textContent = audWords(aud);
  });
A.libDraft = async () => {
  if (!AI.sample) return;
  const box = /** @type {HTMLTextAreaElement} */ ($('#liB')),
    title = ($('#liT').value || '').trim(),
    was = box.value;
  if (title.length < 3) return toast('Give it a title first, so Ember AI knows what it is about.');
  box.value = 'Drafting…';
  try {
    const r = await AI.sample.json(
      ['guide_draft', { title: title.slice(0, 80), outline: was.slice(0, 1500) || 'none given', tone: coTone() || '' }],
      {
        cache: false,
      },
    );
    if ($('#liB')) $('#liB').value = String((r && r.text) || '').slice(0, 12000) || was;
  } catch (e) {
    if ($('#liB')) $('#liB').value = was;
    toast(aiError(e));
  }
  I.libPrev();
};
A.libSave = async () => {
  const ed = LIB.ed,
    it = libRead();
  if (!it.title) return toast('Give it a title.');
  if (it.kind === 'link' && !it.body.url && !it.body.note) return toast('Add the link. It should start with https://');
  if (it.kind === 'list' && !it.body.lines.length) return toast('Add at least one line to tick.');
  const go = $('#liGo');
  go.disabled = true;
  try {
    const api = await cgApi(),
      row = { ...it, to_all: !!ed.aud.all };
    let id = ed.id;
    if (id) await api.itemSet(id, row);
    else id = (await api.itemsAdd([{ ...row, pos: LIB.items.reduce((m, x) => Math.max(m, x.pos), 0) + 1 }]))[0].id;
    // who it goes to by name: add the ones missing, take back the ones removed
    const want = ed.aud.all ? [] : audLinks(ed.aud),
      have = LIB.sends.filter(s => s.item_id === id && s.direct).map(s => s.link_id),
      add = want.filter(l => !have.includes(l)),
      drop = have.filter(l => !want.includes(l));
    if (add.length) await api.itemSend(id, add);
    if (drop.length) await api.itemUnsend(id, drop);
    CO.libAud = { ...(CO.libAud || {}) };
    if (ed.aud.all) delete CO.libAud[id];
    else CO.libAud[id] = { tags: ed.aud.tags || [], ids: ed.aud.ids || [] };
    saveCO();
    LIB.items = await api.items();
    LIB.sends = await api.itemSends();
    await libLegacySync();
    closeSheet();
    render();
    const n = ed.aud.all ? libClients().length : want.length;
    toast(
      n
        ? `Saved. ${n} client${n === 1 ? ' has' : 's have'} it in their library.`
        : 'Saved. It has not been assigned to anyone yet.',
      'good',
    );
  } catch (e) {
    go.disabled = false;
    toast(cgWhy(e));
  }
};
A.libDel = async () => {
  const id = LIB.ed && LIB.ed.id;
  if (!id) return;
  if (!$('#liGo').dataset.sure) {
    $('#liGo').dataset.sure = '1';
    return toast('This removes it for your clients too.', '', { label: 'Delete it', act: 'libDel' });
  }
  try {
    const api = await cgApi();
    await api.itemsDel([id]);
    LIB.items = LIB.items.filter(x => x.id !== id);
    LIB.sends = LIB.sends.filter(s => s.item_id !== id);
    if (CO.libAud) delete CO.libAud[id];
    await libLegacySync();
    closeSheet();
    render();
    toast('Deleted.');
  } catch (e) {
    toast(cgWhy(e));
  }
};
A.libNudge = ({ id, c }) => {
  const it = (LIB.items || []).find(x => x.id === id),
    cl = getClient(c);
  if (!it || !cl) return;
  closeSheet();
  chatWith(cl.id, `Hi ${cl.name.split(' ')[0]}, have a look at "${it.title}" in your library when you get a minute.`);
};

/* ---------- the links as a list: the older way in, kept for adding or reordering many at once ---------- */
async function libFromText(text) {
  const api = await cgApi(),
    want = [];
  let folder = '';
  for (const line of String(text || '').split('\n')) {
    const head = /^\s*#+\s*(.*)$/.exec(line);
    if (head) {
      folder = head[1].trim().slice(0, 40);
      if (/^everything else$/i.test(folder)) folder = '';
      continue;
    }
    const v = vaultItem(line);
    if (v && want.length < 80) want.push({ title: v.t, body: { url: v.url || '', note: v.note || '' }, folder });
  }
  // the list is the links that go to everyone: what is on it is kept in its order, what is not on it goes
  const have = (LIB.items || []).filter(it => it.kind === 'link' && it.to_all),
    key = x => x.folder + '|' + x.title,
    drop = have.filter(h => !want.some(w => key(w) === key(h))).map(h => h.id),
    add = [];
  let pos = 0;
  for (const w of want) {
    pos++;
    const h = have.find(x => key(x) === key(w));
    if (!h) add.push({ kind: 'link', ...w, pos, to_all: true });
    else if (h.pos !== pos || JSON.stringify(h.body) !== JSON.stringify(w.body))
      await api.itemSet(h.id, { body: w.body, pos });
  }
  if (drop.length) await api.itemsDel(drop);
  if (add.length) await api.itemsAdd(add);
  LIB.items = await api.items();
  LIB.sends = await api.itemSends();
  await libLegacySync();
}

/* ---------- the client: their library, in the Coach space ---------- */
async function cgLibLoad() {
  if (CG.libBusy || !hasCoach() || !Store.durable || DEMO) return;
  CG.libBusy = true;
  const menus = () => JSON.stringify((CG.lib || []).filter(x => x.kind === 'menu').map(x => [x.id, x.body])),
    was = menus();
  try {
    CG.lib = (await (await cgApi()).libraryFor(CG.coach.id)) || [];
  } catch (e) {
    CG.lib = CG.lib || [];
  }
  CG.libBusy = false;
  CG.libAt = Date.now();
  coachSpaceRedraw();
  // a menu that has arrived or changed shows on Today straight away
  if (menus() !== was && S.tab === 'today' && !isCoach() && !sheets.length) render();
}
/* what the coach has given them: from the server when there is anything there, else the older list */
function libMine() {
  if (hasCoach() && Store.durable && (!CG.lib || Date.now() - (CG.libAt || 0) > 60000)) cgLibLoad();
  if (CG.lib && CG.lib.length) return CG.lib.filter(it => !isFood(it) && !isExVideo(it) && !isPkg(it)); // recipes, menus and packages are drawn in their own places, a video with its exercise
  return (((P.co || {}).vault || {}).list || []).map(v => ({
    id: '',
    kind: 'link',
    title: v.t,
    body: { url: v.url || '', note: v.note || '' },
    folder: v.f || '',
  }));
}
/* an item in the shape a course's lessons are drawn from */
const libAsLesson = it => ({
  t: it.title,
  url: it.kind === 'link' ? safeUrl((it.body || {}).url || '') : '',
  note: it.kind === 'link' ? (it.body || {}).note || '' : libSub(it),
  f: it.folder,
  iid: it.id,
  kind: it.kind,
});
function libClientHtml(co) {
  const mine = (co.extras && co.extras.list) || [],
    hidden = pkgHidden(), // a package's lessons wait for their day
    all = libMine().filter(it => !hidden.has(it.id)),
    q = (CG.libQ || '').trim().toLowerCase(),
    shown = all.filter(it => !q || (it.title + ' ' + it.folder).toLowerCase().includes(q));
  if (!mine.length && !all.length) return '';
  const row = it => {
      const url = it.kind === 'link' ? safeUrl((it.body || {}).url || '') : '',
        inner = `<span class="n">${esc(it.title)}${it.id && !it.opened ? ' <span class="pill gold">New</span>' : ''}${it.done ? ' <span class="pill good">Done</span>' : ''}</span><span class="k">${ic('chev-r')}</span><span class="s" style="white-space:normal">${esc(libSub(it))}</span>`;
      return it.kind === 'link' && url
        ? `<a class="entry" href="${esc(url)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;color:inherit" ${it.id ? `data-act="libSeen" data-id="${it.id}"` : ''}>${inner}</a>`
        : it.kind === 'link'
          ? `<div class="entry" style="cursor:default">${inner.replace(ic('chev-r'), '')}</div>`
          : `<button class="entry" data-act="libOpen" data-id="${it.id}">${inner}</button>`;
    },
    box = list => `<section class="card" style="padding:4px 14px">${list.map(row).join('')}</section>`,
    legacyRow = v =>
      row({ id: '', kind: 'link', title: v.t, body: { url: v.url || '', note: v.note || '' }, folder: '' }),
    pinned = shown.filter(it => it.pinned),
    folders = [];
  for (const it of shown.filter(x => !x.pinned)) {
    let g = folders.find(x => x.f === it.folder);
    if (!g) folders.push((g = { f: it.folder, list: [] }));
    g.list.push(it);
  }
  return (
    `<div id="cgLib">` +
    (all.length > 8
      ? `<div class="searchbar" style="margin-top:14px">${ic('search')}<input id="cgLibQ" type="text" placeholder="Search your library" autocomplete="off" data-on="cgLibQ" value="${esc(CG.libQ || '')}"></div>`
      : '') +
    (mine.length && !q
      ? `<div class="grp">Just for you</div><section class="card" style="padding:4px 14px">${mine.map(legacyRow).join('')}</section>`
      : '') +
    (pinned.length ? `<div class="grp">Start here</div>${box(pinned)}` : '') +
    folders
      .map((g, i) =>
        COURSE_RE.test(g.f)
          ? courseHtml({ f: g.f, list: g.list.map(libAsLesson) })
          : `<div class="grp">${esc(g.f || (i || mine.length || pinned.length ? (folders.length > 1 ? 'More in your library' : 'Library') : 'Library'))}</div>${box(g.list)}`,
      )
      .join('') +
    (q && !shown.length ? `<p class="empty">Nothing matches that.</p>` : '') +
    `</div>`
  );
}
I.cgLibQ = el => {
  CG.libQ = el.value;
  const at = el.selectionStart;
  coachSpaceRedraw();
  const again = /** @type {HTMLInputElement} */ ($('#cgLibQ'));
  if (again) {
    again.focus();
    again.setSelectionRange(at, at);
  }
};
/* tell the coach it was opened, or finished: that and nothing more */
function libMark(id, done) {
  const it = (CG.lib || []).find(x => x.id === id);
  if (!it || !hasCoach() || LENS) return;
  if (it.opened && done === undefined) return;
  it.opened = true;
  if (done !== undefined) it.done = !!done;
  cgApi()
    .then(api => api.itemMark(id, CG.coach.id, done === undefined ? null : !!done))
    .catch(() => {});
}
A.libSeen = ({ id }) => {
  libMark(id);
  setTimeout(coachSpaceRedraw, 400);
};
A.libOpen = ({ id }) => {
  const it = (CG.lib || []).find(x => x.id === id);
  if (!it) return;
  if (it.kind === 'file' || isFood(it)) return A.foodOpen({ id });
  if (it.kind === 'video') {
    libMark(id);
    return vidOpen(it);
  }
  libMark(id);
  openSheet(
    `${sh(it.title)}<div class="sheet-b" id="libOpenB">${libItemBody(it, (P.libTicks || {})[id] || {}, true)}<p class="tiny muted">From ${esc(CG.coach.coach_name)}. General guidance, not medical advice.</p></div>`,
    true,
  );
  sheets[sheets.length - 1]._onClose = coachSpaceRedraw;
};
A.libTick = ({ id, i }) => {
  const it = (CG.lib || []).find(x => x.id === id);
  if (!it) return;
  const all = { ...(P.libTicks || {}) },
    t = { ...(all[id] || {}) };
  if (t[i]) delete t[i];
  else t[i] = 1;
  all[id] = t;
  // only the lists still in the library are remembered
  for (const k of Object.keys(all)) if (!(CG.lib || []).some(x => x.id === k)) delete all[k];
  P.libTicks = all;
  saveProfile();
  const done = libLines(it).every((_, n) => t[n]);
  if (done !== !!it.done) libMark(id, done);
  $('#libOpenB').innerHTML =
    `${libItemBody(it, t, true)}<p class="tiny muted">From ${esc(CG.coach.coach_name)}. General guidance, not medical advice.</p>`;
  if (done) toast('All done. Your coach can see you finished it.', 'good');
};

/* ---------- broadcasts: one message to a chosen group, now, later or every week, with a record ----------
   Each client gets it in their own conversation and nobody sees who else did. It is marked as sent to
   several clients, so nothing is passed off as written to one person when it was not.
   Since 15 December 2026 broadcasts are rows in the database and the server sends them on its own clock
   (coach_cast_tick, supabase/migrations/20270118100000_broadcasts.sql), so a weekly one goes whether or not
   the coach opens Ember. Who each is for stays the coach's business: the app works it out from the coach's
   tags and archive (castResolve in casts.js) and hands the server only link ids and first names. */
const CAST = {
  aud: { all: true, tags: [], ids: [] },
  item: '',
  when: 'now',
  at: '',
  wd: 0,
  tm: '07:00',
  open: '',
  email: false,
  edit: '',
};
const CSB = { list: null, sends: [], loading: false, mail: null, at: 0 };
const castText = (text, c) => text.replace(/\{name\}/gi, c.name.split(' ')[0]);
/* every client with an account, as castResolve takes them */
const castClients = () =>
  clientList()
    .filter(c => c.kind === 'live' && c.link)
    .map(c => ({ link: c.link, name: c.name, tags: coTagsOf(c), arch: coArchived(c) }));

/* the stand-in for the browser tests, honoured only in the device-only mode (libStand) */
function castStand() {
  const st = libStand();
  st.casts = st.casts || [];
  st.castSends = st.castSends || [];
  const targets = x =>
    castClients()
      .filter(c => !c.arch)
      .map(c => c.link)
      .filter(l => (x.everyone ? !x.links.includes(l) : x.links.includes(l)));
  return {
    casts: async () => st.casts.slice().sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
    castSends: async ids => st.castSends.filter(s => ids.includes(s.cast_id)),
    castSave: async p => {
      const now = new Date().toISOString();
      if (p.id) {
        Object.assign(
          st.casts.find(x => x.id === p.id),
          {
            body: p.body,
            aud: p.aud,
            everyone: !!p.everyone,
            links: p.links,
            names: p.names,
            wd: p.wd,
            tm: p.tm,
            email: !!p.email,
          },
        );
        return { id: p.id };
      }
      const x = {
        id: 'c' + Math.random().toString(36).slice(2, 10),
        body: p.body,
        aud: p.aud,
        everyone: !!p.everyone,
        links: p.links || [],
        names: p.names || {},
        item_id: p.item || null,
        item_n: null,
        mode: p.mode === 'week' ? 'week' : 'once',
        send_at: p.mode === 'later' ? p.send_at : p.mode === 'now' ? now : null,
        wd: p.mode === 'week' ? p.wd : null,
        tm: p.mode === 'week' ? p.tm : null,
        email: !!p.email,
        state: p.mode === 'now' ? 'done' : 'live',
        skip_on: null,
        legacy: null,
        created_at: now,
      };
      st.casts.push(x);
      if (p.mode !== 'now') return { id: x.id };
      const to = targets(x),
        news = Object.fromEntries((st.news || []).map(n => [n.link_id, n.news]));
      for (const l of to)
        st.castSends.push({
          cast_id: x.id,
          occ: 'once',
          link_id: l,
          email: p.email ? (news[l] ? 'q' : 'no_consent') : null,
          at: now,
        });
      return { id: x.id, sent: to.length, emailed: to.filter(l => p.email && news[l]).length };
    },
    castState: async (id, s) => {
      const x = st.casts.find(c => c.id === id);
      if (
        x.mode === 'week'
          ? x.state === 'stopped'
            ? s === 'live'
            : ['live', 'paused', 'stopped'].includes(s)
          : s === 'cancelled' && x.state === 'live'
      )
        x.state = s;
      return x.state;
    },
    castSkip: async (id, on) => {
      st.casts.find(c => c.id === id).skip_on = on || null;
    },
    castAuds: async list => list.length,
    castDelete: async id => {
      st.casts = st.casts.filter(c => c.id !== id);
    },
    castImport: async () => 0,
    newsClients: async () => st.news || [],
  };
}
const castApi = async () => (libStand() ? castStand() : await cgApi());

/* the list, who each went to, and whether a copy by email can go */
async function castLoad(force) {
  if (CSB.loading || (!force && CSB.list && Date.now() - CSB.at < 60000)) return;
  CSB.loading = true;
  try {
    const api = await castApi(),
      list = await api.casts();
    CSB.sends = await api.castSends(list.map(x => x.id));
    CSB.list = list;
    CSB.at = Date.now();
    CSB.mail = await castMailState(api);
  } catch (e) {
    CSB.list = CSB.list || [];
  }
  CSB.loading = false;
  if (S.tab === 'casts' && !sheets.length) render();
}
/* email: on only when the service, the owner's switch and the coach's own sender are all ready */
async function castMailState(api) {
  let s = null;
  try {
    s = libStand() ? libStand().mail || null : await mailRpc('email_sender_get');
  } catch (e) {}
  const news = await api.newsClients().catch(() => []);
  return {
    on: !!(s && s.on && s.marketing),
    ready: !!(
      s &&
      s.on &&
      s.marketing &&
      s.reply_ok &&
      (s.from_name || '').trim() &&
      (s.biz || '').trim() &&
      (s.addr || '').trim()
    ),
    news: Object.fromEntries((news || []).map(n => [n.link_id, !!n.news])),
  };
}

/* once on the coach's next open: what the coach's own record kept moves to the server, then who each waiting
   broadcast reaches is brought up to date */
async function castsSync() {
  if (!libOn() || libStand()) return;
  const api = await cgApi();
  if ((CO.casts || []).length || (CO.castRepeat || []).length) {
    const list = castLegacy(CO.casts || [], CO.castRepeat || [], aud => castResolve(aud, castClients()));
    await api.castImport(list);
    delete CO.casts;
    delete CO.castRepeat;
    saveCO();
  }
  await castLoad(true);
  await castAudSync();
}
/* the server holds link ids; the coach's tags and archive decide them. Sent only when something differs. */
async function castAudSync() {
  if (!CSB.list || !libOn()) return;
  const cl = castClients(),
    out = [];
  for (const x of CSB.list)
    if (['live', 'paused'].includes(x.state) && x.aud && Object.keys(x.aud).length) {
      const r = castResolve(x.aud, cl);
      if (!castSame(x, r)) {
        out.push({ id: x.id, ...r });
        Object.assign(x, r);
      }
    }
  if (out.length) await (await castApi()).castAuds(out).catch(() => {});
}
let castAudT = 0;
/* saveCO calls this: a tag or an archive changed may change who a waiting broadcast reaches */
const castAudSoon = () => {
  clearTimeout(castAudT);
  castAudT = setTimeout(() => castAudSync().catch(() => {}), 1500);
};

function libCastsPage() {
  if (!libOn())
    return `${libHead('Broadcasts', '', '')}<p class="empty">Broadcasts work between real accounts: sign in, and invite a client.</p>`;
  if (LIB.items === null) libLoad();
  if (!CAST.reads) {
    CAST.reads = 1;
    if (!libStand())
      cgApi()
        .then(api => api.reads())
        .then(r => {
          CG.reads = r;
          if (S.tab === 'casts' && !sheets.length) render();
        })
        .catch(() => {});
  }
  castLoad();
  const cs = libClients(),
    to = audLinks(CAST.aud),
    first = cs.find(c => to.includes(c.link)),
    items = (LIB.items || []).filter(it => libReachAll(it, to)),
    list = CSB.list || [],
    weekly = list.filter(x => x.mode === 'week' && ['live', 'paused'].includes(x.state)),
    log = list.filter(x => x.mode === 'once' && x.state !== 'cancelled'),
    ed = CAST.edit && weekly.find(x => x.id === CAST.edit),
    mail = CSB.mail || { on: false, ready: false, news: {} },
    agreed = to.filter(l => mail.news[l]).length;
  return `${libHead('Broadcasts', 'One message to a group of clients, each in their own conversation', '')}
    ${typeof mkMailOn === 'function' && mkMailOn() ? `<p class="tiny muted" id="castElse">Broadcasts go to your clients, inside Ember. For people who are not clients yet, use <button class="link" data-act="mkOpen">Email under Marketing</button>.</p>` : ''}
    <section class="card stack" id="castNew">
      ${ed ? `<div class="between"><b class="small">Changing your weekly broadcast</b><button class="link" data-act="castEditOff">Cancel</button></div>` : ''}
      <label class="f"><span class="between"><span>Your message</span><button class="link" type="button" data-act="castTpl">Templates</button></span><textarea class="inp" id="caT" rows="5" maxlength="2000" autocapitalize="sentences" data-on="castPrev" placeholder="Morning {name}. No sessions on the bank holiday Monday, back as normal on Tuesday.">${esc(CAST.text || '')}</textarea><small class="muted">{name} becomes each client's first name.</small></label>
      ${AI.sample ? `<button class="btn sm ghost" data-act="castDraft" style="align-self:flex-start">${ic('spark')} Draft it with Ember AI</button>` : ''}
      <div class="between"><span><b class="small">Who gets it</b><span class="small muted" style="display:block" id="castAud">${esc(audWords(CAST.aud))}</span></span><button class="link" data-act="castAud">Change</button></div>
      ${items.length ? `<label class="f">Send something from your vault with it, optional<select class="inp" id="caI" data-on="castKeep"><option value="">Nothing</option>${items.map(it => `<option value="${it.id}" ${CAST.item === it.id ? 'selected' : ''}>${esc(it.title)}</option>`).join('')}</select></label>` : ''}
      ${
        ed
          ? ''
          : `<div class="f">When${segHtml(
              'castWhen',
              [
                ['now', 'Now'],
                ['later', 'Later'],
                ['week', 'Every week'],
              ],
              CAST.when,
            )}</div>`
      }
      ${
        CAST.when === 'later'
          ? `<label class="f">Send at<input class="inp" type="datetime-local" id="caAt" data-on="castKeep" value="${esc(CAST.at || castSoon())}"></label>`
          : CAST.when === 'week'
            ? `<div class="grid2"><label class="f">Every<select class="inp" id="caWd" data-on="castKeep">${CK_DAYS.map((d, i) => `<option value="${i}" ${i === CAST.wd ? 'selected' : ''}>${d}</option>`).join('')}</select></label><label class="f">At<input class="inp" type="time" id="caTm" data-on="castKeep" value="${esc(CAST.tm)}"></label></div><p class="tiny muted">${esc(CAST_WORDS.week)}</p>`
            : ''
      }
      <div class="cast-mail" id="castMail">${
        mail.ready
          ? `<label class="row" style="gap:var(--s2);align-items:flex-start"><input type="checkbox" id="caMail" data-on="castKeep" ${CAST.email ? 'checked' : ''}><span><span class="small">${esc(CAST_WORDS.mailLine)}</span><span class="tiny muted" style="display:block">${agreed} of ${to.length} ${to.length === 1 ? 'has' : 'have'} agreed to email from you</span></span></label>`
          : `<p class="tiny muted">${esc(mail.on ? CAST_WORDS.mailSetup : CAST_WORDS.mailOff)}</p>`
      }</div>
      ${first ? `<div class="cast-pv"><div class="tiny muted">As ${esc(first.name.split(' ')[0])} will see it</div><div class="bub" id="castPrev"><p>${esc((CAST.text || '').trim() ? castText(CAST.text.trim(), first) : 'Your message')}</p></div>${to.length > 1 ? `<div class="ch-st" style="align-self:flex-start">Sent to several clients</div>` : ''}</div>` : ''}
      <div class="row" style="gap:var(--s3);flex-wrap:wrap;align-items:center">
        <button class="btn ember" data-act="coAllGo" id="caGo" ${to.length ? '' : 'disabled'}>${ic('send')} ${ed ? 'Save changes' : CAST.when === 'now' ? 'Send to ' + to.length : CAST.when === 'later' ? 'Send later to ' + to.length : 'Start sending weekly to ' + to.length}</button>
        <button class="link" data-act="castTplSave">Save as a template</button>
      </div>
    </section>
    ${
      weekly.length
        ? `<div class="grp">Every week</div><section class="card" style="padding:4px 14px" id="castWeek">${weekly.map(castWeekRow).join('')}</section>`
        : ''
    }
    <div class="grp">What you have sent</div>
    ${
      CSB.list === null
        ? `<p class="empty">Loading…</p>`
        : log.length
          ? `<section class="card" style="padding:4px 14px" id="castLog">${log
              .slice(0, CAST.more ? 200 : 30)
              .map(b => castLogRow(b, cs))
              .join(
                '',
              )}</section>${log.length > 30 && !CAST.more ? `<button class="link" data-act="castMore">Show older</button>` : ''}`
          : `<p class="empty">Nothing yet. What you send is kept here, with who has seen it.</p>`
    }
    <p class="tiny muted">${esc(CAST_WORDS.foot)}</p>`;
}
const castSeen = (l, at) => ((CG.reads || {})[l] || {}).theirs >= at;
/* one weekly broadcast: when, who, the last time it went and how many have seen that, and its buttons */
function castWeekRow(r) {
  const sends = CSB.sends.filter(s => s.cast_id === r.id),
    lastOcc = sends.reduce((m, s) => (s.occ > m ? s.occ : m), ''),
    last = sends.filter(s => s.occ === lastOcc),
    seen = last.filter(s => castSeen(s.link_id, Date.parse(s.at))).length,
    next = castNextDate(r.wd, r.tm),
    skipped = r.skip_on === next,
    paused = r.state === 'paused';
  return `<div class="entry cast-wk" style="cursor:default;grid-template-columns:1fr auto;align-items:center" data-cast="${r.id}"><span class="n">${CK_DAYS[r.wd]}s at ${esc(r.tm)}${paused ? ' <span class="pill">Paused</span>' : ''}</span><span class="k"><button class="link" data-act="castEdit" data-id="${r.id}">Change</button></span><span class="s" style="white-space:normal">${esc(r.body.slice(0, 140))} · ${esc(audWords(r.aud && Object.keys(r.aud).length ? r.aud : { all: !!r.everyone }))}${r.email ? ' · with an email copy' : ''}</span>
    <span class="s" style="white-space:normal;grid-column:1/-1">${paused ? 'Nothing goes until you start it again.' : `Next: ${esc(inDate(next))}${skipped ? ', skipped' : ''}.`}${last.length ? ` Last went ${esc(inDate(lastOcc))}, seen by ${seen} of ${last.length}.` : ''}</span>
    <span class="row" style="gap:var(--s3);grid-column:1/-1;flex-wrap:wrap;padding-bottom:var(--s2)">${
      paused
        ? `<button class="link" data-act="castState" data-id="${r.id}" data-s="live">Start again</button>`
        : `<button class="link" data-act="castState" data-id="${r.id}" data-s="paused">Pause</button><button class="link" data-act="castSkip" data-id="${r.id}" data-d="${skipped ? '' : next}">${skipped ? 'Send it next time after all' : 'Skip the next one'}</button>`
    }<button class="link" data-act="castState" data-id="${r.id}" data-s="stopped">Stop</button></span></div>`;
}
/* one broadcast sent or waiting: who has seen it, the email copy, and what can still be done */
function castLogRow(b, cs) {
  const at = Date.parse(b.send_at || b.created_at),
    due = (b.state === 'live' || b.legacy) && at > Date.now(),
    sends = CSB.sends.filter(s => s.cast_id === b.id),
    tos = sends.map(s => s.link_id),
    seen = tos.filter(l => castSeen(l, at)).length,
    open = CAST.open === b.id,
    mailSum = castMailSum(sends.map(s => (b.email ? s.email : null))),
    n = due && !tos.length ? castResolve(b.aud || { all: b.everyone }, castClients()).links.length : tos.length;
  return `<button class="entry" data-act="castOpen" data-id="${b.id}" style="grid-template-columns:1fr auto"><span class="n" style="white-space:normal">${esc(b.body.slice(0, 110))}</span><span class="k"><span class="pill ${due ? 'gold' : ''}">${due ? 'Goes ' + esc(whenWordsAt(new Date(at).toISOString())) : 'Seen by ' + seen + ' of ' + tos.length}</span></span><span class="s">${due ? 'Waiting' : inDate(dkey(new Date(at))) + ' at ' + hm(at)}${due ? '' : ` · ${n} client${n === 1 ? '' : 's'}`}${b.item_n ? ' · with ' + esc(b.item_n) : ''}${mailSum ? ' · ' + esc(mailSum) : ''}</span></button>${
    open
      ? `<div class="cast-who">${tos
          .map(l => {
            const c = cs.find(x => x.link === l);
            return c
              ? `<div class="between small"><span>${esc(c.name)}</span><span class="row" style="gap:8px"><span class="muted">${castSeen(l, at) ? 'Seen' : 'Not seen yet'}</span><button class="link" data-act="chat" data-id="${c.id}">Open</button></span></div>`
              : '';
          })
          .join('')}<span class="row" style="gap:var(--s3);flex-wrap:wrap">${
          due
            ? `<button class="link" data-act="castCancel" data-id="${b.id}">Take it back</button>`
            : `${seen < tos.length ? `<button class="link" data-act="castAgain" data-id="${b.id}">Write again to the ${tos.length - seen} who ${tos.length - seen === 1 ? 'has' : 'have'} not seen it</button>` : ''}<button class="link" data-act="castTplSave" data-id="${b.id}">Save as a template</button><button class="link" data-act="castRemove" data-id="${b.id}">Remove from this list</button>`
        }</span></div>`
      : ''
  }`;
}
/* something from the vault can ride along only if everyone getting the message can open it */
const libReachAll = (it, links) =>
  it.to_all || links.every(l => LIB.sends.some(s => s.item_id === it.id && s.link_id === l && s.direct));
const castSoon = () => {
  const d = new Date(Date.now() + 86400000);
  return dkey(d) + 'T07:00';
};
function castKeep() {
  CAST.text = ($('#caT') || {}).value || '';
  if ($('#caI')) CAST.item = $('#caI').value;
  if ($('#caAt')) CAST.at = $('#caAt').value;
  if ($('#caWd')) CAST.wd = +$('#caWd').value;
  if ($('#caTm')) CAST.tm = $('#caTm').value || '07:00';
  if ($('#caMail')) CAST.email = !!(/** @type {HTMLInputElement} */ ($('#caMail')).checked);
}
/* what is being written is kept as it is typed: the page can be drawn again under it at any moment, when a
   message arrives for instance, and must come back as it was */
I.castKeep = () => castKeep();
I.castPrev = () => {
  castKeep();
  const p = $('#castPrev');
  if (!p) return;
  const first = libClients().find(c => audLinks(CAST.aud).includes(c.link)),
    text = ($('#caT').value || '').trim();
  p.innerHTML = `<p>${esc(first && text ? castText(text, first) : 'Your message')}</p>`;
};
SEG.castWhen = v => {
  castKeep();
  CAST.when = v;
  render();
  I.castPrev();
};
A.castAud = () => {
  castKeep();
  audPick(
    CAST.aud,
    aud => {
      CAST.aud = aud;
      render();
      I.castPrev();
    },
    { once: true },
  );
};
A.castDraft = async () => {
  if (!AI.sample) return;
  const box = /** @type {HTMLTextAreaElement} */ ($('#caT')),
    was = box.value.trim();
  if (was.length < 4) return toast('Say in a few words what it is about, and Ember AI will write it up.');
  box.value = 'Drafting…';
  try {
    const r = await AI.sample.json(['cast_draft', { about: was.slice(0, 600), tone: coTone() || '' }], {
      cache: false,
    });
    if ($('#caT')) $('#caT').value = String((r && r.text) || '').slice(0, 2000) || was;
  } catch (e) {
    if ($('#caT')) $('#caT').value = was;
    toast(aiError(e));
  }
  I.castPrev();
};
/* "Message everyone" opens the page; the old name is kept for the places that still call it */
A.coAll = () => {
  closeAll();
  A.tab({ tab: 'casts' });
};
const castClear = () => Object.assign(CAST, { text: '', item: '', when: 'now', at: '', email: false, edit: '' });
A.coAllGo = async () => {
  castKeep();
  const text = (CAST.text || '').trim();
  if (text.length < 2) return toast('Write the message first.');
  const to = audLinks(CAST.aud);
  if (!to.length) return toast('Choose who gets it.');
  const p = {
    body: text,
    aud: clone(CAST.aud),
    ...castResolve(CAST.aud, castClients()),
    item: CAST.item || '',
    mode: CAST.edit ? 'week' : CAST.when,
    email: !!(CAST.email && CSB.mail && CSB.mail.ready),
    ...(CAST.edit ? { id: CAST.edit } : {}),
  };
  if (p.mode === 'week') {
    if (!/^\d\d:\d\d$/.test(CAST.tm)) return toast('Pick a time.');
    Object.assign(p, { wd: CAST.wd, tm: CAST.tm });
  }
  if (p.mode === 'later') {
    const at = Date.parse(CAST.at || '');
    if (!(at > Date.now() + 60000 && at < Date.now() + 90 * 86400000))
      return toast('Pick a time from a few minutes from now, within three months.');
    p.send_at = new Date(at).toISOString();
  }
  const go = $('#caGo'),
    was = CAST.edit,
    mode = p.mode;
  if (go) go.disabled = true;
  try {
    const r = await (await castApi()).castSave(p);
    castClear();
    await castLoad(true);
    if (mode === 'now' && !libStand()) await cgMsgs().catch(() => {});
    render();
    toast(
      was
        ? 'Changed. The next one goes with your changes.'
        : mode === 'week'
          ? 'Started. It goes every week on Ember\u2019s own clock.'
          : mode === 'later'
            ? `Lined up for ${to.length} client${to.length === 1 ? '' : 's'}.`
            : `Sent to ${(r && r.sent) || 0} client${r && r.sent === 1 ? '' : 's'}${r && r.emailed ? `, and emailed ${r.emailed}` : ''}.`,
      'good',
    );
  } catch (e) {
    if (go) go.disabled = false;
    toast(
      /too_many/.test(String(e && e.message))
        ? 'That is the most broadcasts for now. Stop one you no longer need first.'
        : cgWhy(e),
    );
  }
};
A.castMore = () => {
  castKeep();
  CAST.more = 1;
  render();
};
A.castOpen = ({ id }) => {
  castKeep();
  CAST.open = CAST.open === id ? '' : id;
  render();
};
A.castAgain = ({ id }) => {
  const b = (CSB.list || []).find(x => x.id === id);
  if (!b) return;
  const at = Date.parse(b.send_at || b.created_at);
  CAST.aud = {
    all: false,
    tags: [],
    ids: CSB.sends.filter(s => s.cast_id === id && !castSeen(s.link_id, at)).map(s => s.link_id),
  };
  CAST.text = b.body;
  CAST.when = 'now';
  CAST.open = '';
  CAST.edit = '';
  render();
  I.castPrev();
  $('#main').scrollTop = 0;
};
A.castCancel = async ({ id }) => {
  const b = (CSB.list || []).find(x => x.id === id);
  if (!b) return;
  try {
    const api = await castApi();
    if (b.legacy) {
      // one lined up before broadcasts moved to the server: its messages wait in the outbox
      const iso = new Date(b.send_at).toISOString().slice(0, 16);
      for (const o of await api.outbox())
        if ((b.links || []).includes(o.link_id) && String(o.send_at).slice(0, 16) === iso) await api.outboxCancel(o.id);
      await api.castDelete(id);
      await outboxLoad();
    } else if ((await api.castState(id, 'cancelled')) !== 'cancelled') {
      await castLoad(true);
      render();
      return toast('It has already gone.');
    }
    await castLoad(true);
    render();
    toast('Taken back. Nobody was sent it.');
  } catch (e) {
    toast(cgWhy(e));
  }
};
A.castRemove = async ({ id }) => {
  try {
    await (await castApi()).castDelete(id);
    CAST.open = '';
    await castLoad(true);
    render();
    toast('Taken off this list. The messages stay in each conversation.');
  } catch (e) {
    toast(cgWhy(e));
  }
};
A.castState = async ({ id, s }) => {
  try {
    const now = await (await castApi()).castState(id, s);
    if (CAST.edit === id && now === 'stopped') castClear();
    await castLoad(true);
    render();
    toast(
      now === 'paused'
        ? 'Paused. Nothing goes until you start it again.'
        : now === 'live'
          ? 'Started again. The next one goes on its day.'
          : 'Stopped. Nothing more will go.',
      now === 'stopped' ? 'good' : '',
      now === 'stopped' ? { label: 'Undo', act: 'castState', data: { id, s: 'live' } } : null,
    );
  } catch (e) {
    toast(cgWhy(e));
  }
};
A.castSkip = async ({ id, d: on }) => {
  try {
    await (await castApi()).castSkip(id, on || null);
    await castLoad(true);
    render();
    toast(on ? `Skipped. Nothing goes on ${inDate(on)}.` : 'It goes next time after all.');
  } catch (e) {
    toast(cgWhy(e));
  }
};
A.castEdit = ({ id }) => {
  const r = (CSB.list || []).find(x => x.id === id);
  if (!r) return;
  Object.assign(CAST, {
    edit: id,
    text: r.body,
    aud:
      r.aud && Object.keys(r.aud).length
        ? clone(r.aud)
        : { all: !!r.everyone, tags: [], ids: r.everyone ? [] : r.links || [] },
    item: r.item_id || '',
    when: 'week',
    wd: r.wd,
    tm: r.tm,
    email: !!r.email,
    open: '',
  });
  render();
  I.castPrev();
  $('#main').scrollTop = 0;
};
A.castEditOff = () => {
  castClear();
  render();
};

/* templates: the coach's own, kept in their record, and Ember's starters */
A.castTpl = () => {
  castKeep();
  const mine = CO.castTpl || [];
  openSheet(
    `${sh('Templates')}<div class="sheet-b stack" id="castTplB">${
      mine.length
        ? `<div class="grp">Yours</div><section class="card" style="padding:4px 14px">${mine
            .map(
              t =>
                `<div class="entry" style="grid-template-columns:1fr auto;align-items:center"><button class="link" style="text-align:left" data-act="castTplUse" data-id="${esc(t.id)}"><span class="n">${esc(t.n)}</span><span class="s" style="display:block;white-space:normal">${esc(t.text.slice(0, 120))}</span></button><button class="link" data-act="castTplDel" data-id="${esc(t.id)}" aria-label="Delete ${esc(t.n)}">Delete</button></div>`,
            )
            .join('')}</section>`
        : `<p class="small muted">Write a message and press Save as a template to keep it here.</p>`
    }<div class="grp">From Ember, to make your own</div><section class="card" style="padding:4px 14px">${CAST_STARTERS.map(
      t =>
        `<button class="entry" data-act="castTplUse" data-id="${t.id}" style="grid-template-columns:1fr"><span class="n">${esc(t.n)}</span><span class="s" style="white-space:normal">${esc(t.text)}</span></button>`,
    ).join('')}</section></div>`,
  );
};
A.castTplUse = ({ id }) => {
  const t = (CO.castTpl || []).find(x => x.id === id) || CAST_STARTERS.find(x => x.id === id);
  if (!t) return;
  CAST.text = t.text;
  if (t.item && (LIB.items || []).some(x => x.id === t.item)) CAST.item = t.item;
  if (t.email) CAST.email = true;
  closeSheet();
  render();
  I.castPrev();
};
A.castTplSave = ({ id } = {}) => {
  if (!id) castKeep();
  const b = id && (CSB.list || []).find(x => x.id === id),
    text = b ? b.body : (CAST.text || '').trim();
  if (text.length < 2) return toast('Write the message first.');
  const mine = CO.castTpl || [];
  if (mine.some(t => t.text === text)) return toast('That one is already in your templates.');
  CO.castTpl = [castTpl(text, b ? b.item_id || '' : CAST.item, b ? b.email : CAST.email)]
    .concat(mine)
    .slice(0, TPL_MAX);
  saveCO();
  toast('Saved to your templates.', 'good');
};
A.castTplDel = ({ id }) => {
  CO.castTpl = (CO.castTpl || []).filter(t => t.id !== id);
  saveCO();
  closeSheet();
  A.castTpl();
};

/* the card in a message: opens what it carries, for the client; the coach is taken to it in the vault */
A.libOpenRef = async ({ id }) => {
  if (isCoach()) {
    const mine = (LIB.items || []).find(x => x.id === id);
    closeAll();
    A.tab({ tab: mine && isFood(mine) ? 'recipes' : 'vault' });
    return setTimeout(() => A.libEdit({ id }), 60);
  }
  if (!(CG.lib || []).some(x => x.id === id)) await cgLibLoad();
  const it = (CG.lib || []).find(x => x.id === id);
  if (!it) return toast('That is no longer in your library.');
  if (it.kind === 'file' || isFood(it)) return A.foodOpen({ id });
  if (it.kind !== 'link') return A.libOpen({ id });
  const url = safeUrl((it.body || {}).url || '');
  libMark(id);
  if (url) window.open(url, '_blank', 'noopener');
  else toast(((it.body || {}).note || it.title).slice(0, 120));
};
