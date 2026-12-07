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
  package: ['cal', 'A package', ''], // under Packages (08vl-packages.js)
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
      ? 'Package'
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
    return `<div class="lib-i lbx-li"><button class="lbx-lb" data-act="libEdit" data-id="${it.id}"><span class="av sm">${ic(LIB_KINDS[it.kind][0])}</span><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(it.title)}</b><span class="small muted ell" style="display:block">${esc(libSub(it))}</span></span><span class="lib-m">${it.pinned ? '<span class="pill gold">Start here</span>' : ''}${lbWho({ n: reach.length, all: it.to_all })}${reach.length ? `<span class="tiny muted tn">Opened by ${opened} of ${reach.length}</span>` : ''}</span></button>${coDesk() ? `<button class="btn sm ghost lbx-as" data-act="lbAssign" data-id="i:${it.id}">Assign</button>` : ''}</div>`;
  };
  return `${libHead(
    title,
    vault.length
      ? vault.length + ' item' + (vault.length === 1 ? '' : 's') + ' for your clients'
      : 'Guides, links, checklists, files and videos for your clients',
    `${vault.length > 6 ? `<input class="inp lb-q" id="libQ" type="search" placeholder="Search guides and files" autocomplete="off" data-on="libQ" value="${esc(LIB.q)}" aria-label="Search guides and files">` : ''}<button class="btn sm ember" data-act="libNew">${ic('plus')} New</button>`,
  )}${ptOn() && !q ? ptAskHtml('guide') : ''}
    ${kinds.length > 2 ? `<div class="chips lbx-chips" id="libF">${kinds.map(([k, l]) => `<button class="chip-b" data-act="libF" data-k="${k}" aria-pressed="${LIB.f === k}">${l}</button>`).join('')}</div>` : ''}
    <div id="libList">${
      folders.length
        ? folders
            .map(
              g =>
                `${g.f || folders.length > 1 ? `<div class="grp">${esc(g.f || 'No folder')}${COURSE_RE.test(g.f) ? ` <span class="pill">Course: done in order</span> <button class="link" data-act="pkgFromCourse" data-f="${esc(g.f)}">Turn into a package</button>` : ''}</div>` : ''}<section class="card lib-l">${g.list.map(card).join('')}</section>`,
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
   several clients, so nothing is passed off as written to one person when it was not. */
const CAST = { aud: { all: true, tags: [], ids: [] }, item: '', when: 'now', at: '', wd: 0, tm: '07:00', open: '' };
const castText = (text, c) => text.replace(/\{name\}/gi, c.name.split(' ')[0]);
/* what a broadcast says about itself: what it carries, and that it went to several clients, which is only
   said when it did */
const castRef = (item, n) => {
  const it = item && (LIB.items || []).find(x => x.id === item),
    g = n > 1 ? { g: 1 } : {};
  return it ? { k: 'item', id: it.id, n: it.title, ...g } : n > 1 ? { k: 'cast', g: 1 } : null;
};
function libCastsPage() {
  if (!libOn())
    return `${libHead('Broadcasts', '', '')}<p class="empty">Broadcasts work between real accounts: sign in, and invite a client.</p>`;
  if (LIB.items === null) libLoad();
  if (!CAST.reads) {
    CAST.reads = 1;
    cgApi()
      .then(api => api.reads())
      .then(r => {
        CG.reads = r;
        if (S.tab === 'casts' && !sheets.length) render();
      })
      .catch(() => {});
  }
  const cs = libClients(),
    to = audLinks(CAST.aud),
    first = cs.find(c => to.includes(c.link)),
    items = (LIB.items || []).filter(it => libReachAll(it, to)),
    log = CO.casts || [],
    rep = CO.castRepeat || [];
  return `${libHead('Broadcasts', 'One message to a group of clients, each in their own conversation', '')}
    <section class="card stack" id="castNew">
      <label class="f">Your message<textarea class="inp" id="caT" rows="5" maxlength="2000" autocapitalize="sentences" data-on="castPrev" placeholder="Morning {name}. No sessions on the bank holiday Monday, back as normal on Tuesday.">${esc(CAST.text || '')}</textarea><small class="muted">{name} becomes each client's first name.</small></label>
      ${AI.sample ? `<button class="btn sm ghost" data-act="castDraft" style="align-self:flex-start">${ic('spark')} Draft it with Ember AI</button>` : ''}
      <div class="between"><span><b class="small">Who gets it</b><span class="small muted" style="display:block" id="castAud">${esc(audWords(CAST.aud).replace(', and each new client', ''))}</span></span><button class="link" data-act="castAud">Change</button></div>
      ${items.length ? `<label class="f">Send something from your vault with it, optional<select class="inp" id="caI" data-on="castKeep"><option value="">Nothing</option>${items.map(it => `<option value="${it.id}" ${CAST.item === it.id ? 'selected' : ''}>${esc(it.title)}</option>`).join('')}</select></label>` : ''}
      <div class="f">When${segHtml(
        'castWhen',
        [
          ['now', 'Now'],
          ['later', 'Later'],
          ['week', 'Every week'],
        ],
        CAST.when,
      )}</div>
      ${
        CAST.when === 'later'
          ? `<label class="f">Send at<input class="inp" type="datetime-local" id="caAt" data-on="castKeep" value="${esc(CAST.at || castSoon())}"></label>`
          : CAST.when === 'week'
            ? `<div class="grid2"><label class="f">Every<select class="inp" id="caWd" data-on="castKeep">${CK_DAYS.map((d, i) => `<option value="${i}" ${i === CAST.wd ? 'selected' : ''}>${d}</option>`).join('')}</select></label><label class="f">At<input class="inp" type="time" id="caTm" data-on="castKeep" value="${esc(CAST.tm)}"></label></div><p class="tiny muted">Each week's message is lined up the next time you open Ember, so open it at least once a week.</p>`
            : ''
      }
      ${first ? `<div class="cast-pv"><div class="tiny muted">As ${esc(first.name.split(' ')[0])} will see it</div><div class="bub" id="castPrev"><p>${esc((CAST.text || '').trim() ? castText(CAST.text.trim(), first) : 'Your message')}</p></div>${to.length > 1 ? `<div class="ch-st" style="align-self:flex-start">Sent to several clients</div>` : ''}</div>` : ''}
      <button class="btn ember" data-act="coAllGo" id="caGo" ${to.length ? '' : 'disabled'}>${ic('send')} ${CAST.when === 'now' ? 'Send to ' + to.length : CAST.when === 'later' ? 'Send later to ' + to.length : 'Start sending weekly to ' + to.length}</button>
    </section>
    ${
      rep.length
        ? `<div class="grp">Every week</div><section class="card" style="padding:4px 14px">${rep.map(r => `<div class="entry" style="cursor:default;grid-template-columns:1fr auto;align-items:center"><span class="n">${CK_DAYS[r.wd]} at ${esc(r.tm)}</span><button class="link" data-act="castStop" data-id="${r.id}">Stop</button><span class="s" style="white-space:normal">${esc(r.text.slice(0, 140))} · ${esc(audWords(r.aud).replace(', and each new client', ''))}</span></div>`).join('')}</section>`
        : ''
    }
    <div class="grp">What you have sent</div>
    ${
      log.length
        ? `<section class="card" style="padding:4px 14px" id="castLog">${log
            .slice(0, 30)
            .map(b => {
              const due = b.at > Date.now(),
                seen = b.to.filter(l => ((CG.reads || {})[l] || {}).theirs >= b.at).length,
                open = CAST.open === b.id;
              return `<button class="entry" data-act="castOpen" data-id="${b.id}" style="grid-template-columns:1fr auto"><span class="n" style="white-space:normal">${esc(b.text.slice(0, 110))}</span><span class="k"><span class="pill ${due ? 'gold' : ''}">${due ? 'Goes ' + esc(whenWordsAt(new Date(b.at).toISOString())) : 'Seen by ' + seen + ' of ' + b.to.length}</span></span><span class="s">${due ? 'Waiting' : inDate(dkey(new Date(b.at))) + ' at ' + hm(b.at)} · ${b.to.length} client${b.to.length === 1 ? '' : 's'}${b.n ? ' · with ' + esc(b.n) : ''}</span></button>${
                open
                  ? `<div class="cast-who">${b.to
                      .map(l => {
                        const c = cs.find(x => x.link === l);
                        return c
                          ? `<div class="between small"><span>${esc(c.name)}</span><span class="row" style="gap:8px"><span class="muted">${due ? 'Waiting' : ((CG.reads || {})[l] || {}).theirs >= b.at ? 'Seen' : 'Not seen yet'}</span><button class="link" data-act="chat" data-id="${c.id}">Open</button></span></div>`
                          : '';
                      })
                      .join('')}${
                      due
                        ? `<button class="link" data-act="castCancel" data-id="${b.id}">Take it back</button>`
                        : seen < b.to.length
                          ? `<button class="link" data-act="castAgain" data-id="${b.id}">Write again to the ${b.to.length - seen} who ${b.to.length - seen === 1 ? 'has' : 'have'} not seen it</button>`
                          : ''
                    }</div>`
                  : ''
              }`;
            })
            .join('')}</section>`
        : `<p class="empty">Nothing yet. What you send is kept here, with who has seen it.</p>`
    }
    <p class="tiny muted">Each client sees it in their own conversation with you. When it goes to more than one, it says "Sent to several clients". Nobody sees who else received it.</p>`;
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
A.coAllGo = async () => {
  castKeep();
  const text = (CAST.text || '').trim();
  if (text.length < 2) return toast('Write the message first.');
  const cs = libClients().filter(c => audLinks(CAST.aud).includes(c.link));
  if (!cs.length) return toast('Choose who gets it.');
  const go = $('#caGo'),
    api = await cgApi(),
    ref = castRef(CAST.item, cs.length),
    it = (LIB.items || []).find(x => x.id === CAST.item);
  if (CAST.when === 'week') {
    if (!/^\d\d:\d\d$/.test(CAST.tm)) return toast('Pick a time.');
    CO.castRepeat = (CO.castRepeat || [])
      .concat([{ id: newId(), text, aud: clone(CAST.aud), wd: CAST.wd, tm: CAST.tm, item: CAST.item || '', q: '' }])
      .slice(-6);
    saveCO();
    Object.assign(CAST, { text: '', item: '', when: 'now' });
    await castsRun();
    render();
    return toast('Started. The first one is lined up.', 'good');
  }
  let at = Date.now();
  if (CAST.when === 'later') {
    at = Date.parse(CAST.at || '');
    if (!(at > Date.now() + 60000 && at < Date.now() + 90 * 86400000))
      return toast('Pick a time from a few minutes from now, within three months.');
  }
  go.disabled = true;
  const to = [];
  for (const c of cs)
    try {
      if (CAST.when === 'later') await api.sendLater(c.link, castText(text, c), new Date(at).toISOString(), ref);
      else await api.send(c.link, castText(text, c), ref);
      to.push(c.link);
    } catch (e) {}
  if (!to.length) {
    go.disabled = false;
    return toast('That did not send. Check your connection and try again.');
  }
  CO.casts = [{ id: newId(), at, text, to, ...(it ? { n: it.title } : {}) }].concat(CO.casts || []).slice(0, 60);
  saveCO();
  Object.assign(CAST, { text: '', item: '', when: 'now', at: '' });
  await cgMsgs();
  await outboxLoad();
  render();
  toast(
    CAST.when === 'later' || at > Date.now()
      ? `Lined up for ${to.length} client${to.length === 1 ? '' : 's'}.`
      : `Sent to ${to.length} client${to.length === 1 ? '' : 's'}.`,
    'good',
  );
};
A.castOpen = ({ id }) => {
  castKeep();
  CAST.open = CAST.open === id ? '' : id;
  render();
};
A.castAgain = ({ id }) => {
  const b = (CO.casts || []).find(x => x.id === id);
  if (!b) return;
  CAST.aud = { all: false, tags: [], ids: b.to.filter(l => !(((CG.reads || {})[l] || {}).theirs >= b.at)) };
  CAST.text = b.text;
  CAST.when = 'now';
  CAST.open = '';
  render();
  I.castPrev();
  $('#main').scrollTop = 0;
};
A.castCancel = async ({ id }) => {
  const b = (CO.casts || []).find(x => x.id === id);
  if (!b) return;
  try {
    const api = await cgApi(),
      iso = new Date(b.at).toISOString().slice(0, 16);
    for (const o of await api.outbox())
      if (b.to.includes(o.link_id) && String(o.send_at).slice(0, 16) === iso.slice(0, 16)) await api.outboxCancel(o.id);
    CO.casts = CO.casts.filter(x => x.id !== id);
    saveCO();
    await outboxLoad();
    render();
    toast('Taken back. Nobody was sent it.');
  } catch (e) {
    toast(cgWhy(e));
  }
};
A.castStop = ({ id }) => {
  CO.castRepeat = (CO.castRepeat || []).filter(r => r.id !== id);
  saveCO();
  render();
  toast('Stopped. One already lined up still goes; take it back below if you would rather it did not.');
};
/* line up the next of each weekly broadcast: run when the coach opens Ember, and when one is started */
async function castsRun() {
  if (!libOn() || !(CO.castRepeat || []).length) return;
  let changed = false;
  const api = await cgApi();
  for (const r of CO.castRepeat) {
    const [h, m] = r.tm.split(':').map(Number),
      d = new Date();
    d.setHours(h, m, 0, 0);
    while (wdOf(dkey(d)) !== r.wd || d.getTime() < Date.now() + 120000) d.setDate(d.getDate() + 1);
    const iso = d.toISOString();
    if (r.q === iso) continue;
    const cs = libClients().filter(c => audLinks(r.aud).includes(c.link)),
      to = [];
    for (const c of cs)
      try {
        await api.sendLater(c.link, castText(r.text, c), iso, castRef(r.item, cs.length));
        to.push(c.link);
      } catch (e) {}
    r.q = iso; // marked as lined up before anything else, so a second look does not line it up twice
    if (to.length)
      CO.casts = [{ id: newId(), at: d.getTime(), text: r.text, to, rep: 1 }].concat(CO.casts || []).slice(0, 60);
    changed = true;
  }
  if (changed) saveCO();
}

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
