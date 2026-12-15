/* ================= bring what you already use =================
   Coach onboarding round 2 (owner's approval, 3 December 2026: "allow them to upload forms / links / google
   sheets ... Ember AI should read it all and create forms / vault items from this"). The rules are in
   context.js; what Ember AI may send back is checked in supabase/functions/_shared/context-read.js.

   A coach drops in the material they already coach with: files (PDF, Word, Excel, CSV, text, photos or
   scans of pages), links that are open to anyone (a Google Sheet, Doc or Form, a Typeform, their website),
   or pasted text. Each source is read on this device first. Ember AI is then given the words of one source
   at a time (task context_read) and says what is in it, copying the coach's own words: a consultation form,
   a check-in, other forms, a welcome, words for their page, guides, checklists, links and habits. Everything
   found is listed for the coach to tick and look at beside the original before anything is saved, and what
   is saved is the coach's own, marked "Read by Ember AI" until they change it.

   What it never does: send a list of people (a sheet of clients' names and emails goes to Moving to Ember,
   read on the device); bring in a health screening (it is said to be there, for the coach to add in their
   own words); lay out a programme or recipes itself (their own readers do, exactly as written); ask for a
   password or sign in anywhere; send anything to a client. Originals stay on the coach's computer.

   Two places use it. In the first run there is no sheet: files, links and a long paste are added in the one
   box where a coach describes their coaching (08xb-coachstart.js), read by ctxReadAll, and checked on the
   set-up screen itself, each part beside its original; what is kept is saved with the rest of the set-up
   (ctxSavePieces). From the desk afterwards (Settings, New clients; Get set up; the command bar) it is this
   sheet, where everything ticked is saved at once. */
const CX = {
  step: 'add', // add | read | found | done
  srcs: /** @type {any[]} */ ([]),
  pieces: /** @type {any[]} */ ([]),
  keep: /** @type {Set<string>} */ (new Set()),
  open: '', // the piece being looked at
  missed: /** @type {string[]} */ ([]),
  busy: '',
  err: '',
  saved: /** @type {string[]} */ ([]),
  box: /** @type {any} */ (null),
  seq: 0,
  changed: /** @type {null | (() => void)} */ (null), // the first run draws its own list of what was added
};
/* start again with nothing added */
function ctxFresh() {
  Object.assign(CX, { srcs: [], pieces: [], keep: new Set(), missed: [], step: 'add', err: '', open: '', saved: [] });
}
A.ctxOpen = ({ lib } = {}) => {
  if (!AI.sample) return toast('Reading your material needs Ember AI, which is not available here.');
  if (CX.step === 'done' || CX.changed || !!lib !== !!CX.lib) ctxFresh();
  // from the Library's box (08vu-libask.js): the same reader, said as bringing something into the Library
  Object.assign(CX, { changed: null, err: '', open: '', saved: [], lib: !!lib });
  if (CX.step === 'read' && !CX.busy) CX.step = CX.pieces.length ? 'found' : 'add';
  CX.box = openSheet(ctxHtml(), true);
  sheets[sheets.length - 1]._onClose = () => (CX.box = null);
  ctxWire();
};
const ctxDraw = () => {
  if (CX.changed) return CX.changed();
  if (CX.box && CX.box.isConnected) {
    CX.box.innerHTML = ctxHtml();
    ctxWire();
  }
};
/* files can be dropped anywhere on the sheet */
function ctxWire() {
  const z = CX.box && CX.box.isConnected ? CX.box : null;
  if (!z || z._ctx) return;
  z._ctx = 1;
  z.addEventListener('dragover', e => {
    if (CX.step !== 'add') return;
    e.preventDefault();
    const d = $('#cxDrop');
    if (d) d.classList.add('over');
  });
  z.addEventListener('dragleave', () => {
    const d = $('#cxDrop');
    if (d) d.classList.remove('over');
  });
  z.addEventListener('drop', e => {
    if (CX.step !== 'add') return;
    e.preventDefault();
    ctxAddFiles([...((e.dataTransfer && e.dataTransfer.files) || [])]);
  });
}
const ctxSrcIcon = s =>
  s.type === 'image' ? 'camera' : s.type === 'link' ? 'link' : s.type === 'paste' ? 'edit' : 'label';
const ctxSrcState = s =>
  s.state === 'people'
    ? 'A list of people: not read here'
    : s.state === 'bad'
      ? s.note
      : s.state === 'read'
        ? s.n
          ? s.n + ' thing' + (s.n === 1 ? '' : 's') + ' found' + (s.more ? ', first part only' : '')
          : 'Nothing Ember can use'
        : s.state === 'fail'
          ? s.note || 'Could not be read'
          : s.scan
            ? 'A scan: read as pictures of its pages'
            : s.type === 'link'
              ? 'A link, read by Ember’s server'
              : 'Ready to read';
function ctxHtml() {
  const head = sh(CX.lib ? 'Bring it into your Library' : 'Set up from what you already use');
  if (CX.step === 'read')
    return `${head}<div class="sheet-b"><div class="busy"><div class="spinner"></div>${esc(CX.busy || 'Reading')}</div>
      <div class="stack cx-list">${CX.srcs
        .filter(s => s.state !== 'bad' && s.state !== 'people')
        .map(
          s =>
            `<div class="cx-src ${s.state === 'read' ? 'done' : ''}">${ic(s.state === 'read' ? 'check' : ctxSrcIcon(s))}<span class="grow"><b class="ell">${esc(s.name)}</b><small>${esc(s.state === 'read' || s.state === 'fail' ? ctxSrcState(s) : s.state === 'now' ? 'Reading now' : 'Waiting')}</small></span></div>`,
        )
        .join('')}</div>
      <p class="tiny muted">You can close this and carry on: Ember keeps reading, and what it finds is here when you come back.</p></div>`;
  if (CX.step === 'found') return head + ctxFoundHtml();
  if (CX.step === 'done')
    return `${head}<div class="sheet-b"><div class="banner good">${ic('check')}<span>Saved as your own: ${esc(CX.saved.join(', '))}.</span></div>
      <p class="small">Forms are on the Forms page, guides, checklists and links in your Library under Learning, and habits under Habits, Your habits. Nothing has been sent to a client: what you chose for new clients reaches each one when they accept your invitation.</p>
      ${ctxHandOff()}</div><div class="sheet-f"><button class="btn" data-act="close">Done</button></div>`;
  const ready = CX.srcs.filter(s => s.state === 'new' || s.state === 'fail'),
    reqs = ready.reduce((n, s) => n + (s.parts ? s.parts.length : 1), 0);
  return `${head}<div class="sheet-b">
    <p class="small">${CX.lib ? 'Give Ember a file and Ember AI says what is in it. A programme and recipes go to their own readers, exactly as written; guides, checklists, links, forms and habits are kept as your own. You check every piece beside your original before anything is saved.' : 'Give Ember the things you already coach with, and it sets you up from them in your own words: your consultation and check-in forms, your welcome, guides, checklists, links and habits. You check every piece beside your original before anything is saved.'}</p>
    <button class="cx-drop" id="cxDrop" data-act="ctxPick">${ic('upload')}<b>Drop files here, or choose them</b><small>PDF, Word, Excel, CSV, text, or photos of pages. Up to ${CTX_MAX_SOURCES} at once.</small></button>
    ${Store.durable && authConfigured() ? `<label class="f">Links that anyone can open<textarea class="inp" id="cxLinks" rows="2" placeholder="A Google Sheet, Doc or Form shared as “Anyone with the link”, a Typeform, or your website" autocapitalize="off" spellcheck="false"></textarea></label><button class="btn sm ghost" data-act="ctxLinkAdd" style="align-self:flex-start;width:auto">Add the links</button>` : ''}
    <label class="f">Or paste text<textarea class="inp" id="cxPaste" rows="3" placeholder="Paste a form’s questions, your welcome message, a guide"></textarea></label><button class="btn sm ghost" data-act="ctxPasteAdd" style="align-self:flex-start;width:auto">Add the text</button>
    ${CX.err ? `<div class="banner">${ic('label')}<span>${esc(CX.err)}</span></div>` : ''}
    ${
      CX.srcs.length
        ? `<div class="grp">What you have added</div><div class="stack cx-list" id="cxSrcs">${CX.srcs
            .map(
              s =>
                `<div class="cx-src ${s.state === 'bad' || s.state === 'people' ? 'off' : ''}">${ic(ctxSrcIcon(s))}<span class="grow"><b class="ell">${esc(s.name)}</b><small>${esc(ctxSrcState(s))}</small>${s.state === 'people' ? `<button class="link" data-act="ctxPeople" style="align-self:flex-start">Bring your clients in with Moving to Ember</button>` : ''}</span><button class="icon-btn" data-act="ctxDrop" data-id="${s.id}" aria-label="Remove ${esc(s.name)}">${ic('x')}</button></div>`,
            )
            .join('')}</div>`
        : ''
    }
    <p class="tiny muted">Bring your own templates, not a client’s filled-in copy. A list of clients is never sent to Ember AI: it is read on this device by Moving to Ember. Ember never asks for a password to another app. When you tap Read, the words of each source go to Ember AI, an outside AI service in the United States; your files stay on this computer.</p></div>
    <div class="sheet-f stack"><button class="btn ember" data-act="ctxRead" id="cxGo" ${ready.length ? '' : 'disabled'}>${ic('spark')} Read ${ready.length ? (ready.length === 1 ? 'it' : 'all ' + ready.length) : 'it'}</button>${ready.length ? `<p class="tiny muted" style="text-align:center">Takes ${reqs} of today’s ${aiDaily()} Ember AI requests.</p>` : ''}${CX.pieces.length ? `<button class="link" data-act="ctxToFound" style="align-self:center">Back to what was found</button>` : ''}</div>`;
}

/* ---------- adding sources ---------- */
A.ctxPick = async () => {
  const files = await mvPickMany(
    'application/pdf,.pdf,.docx,.xlsx,.csv,.tsv,.txt,.md,text/plain,image/jpeg,image/png,image/webp',
  );
  if (files.length) ctxAddFiles(files);
};
const ctxBytes = () => CX.srcs.reduce((n, s) => n + (s.size || 0), 0);
async function ctxAddFiles(/** @type {File[]} */ files) {
  CX.err = '';
  const pics = [];
  for (const f of files) {
    if (CX.srcs.length >= CTX_MAX_SOURCES) {
      CX.err = `That is the most Ember reads in one go (${CTX_MAX_SOURCES}). Read these, then bring the rest.`;
      break;
    }
    if (ctxBytes() + f.size > CTX_MAX_BYTES) {
      CX.err = 'Together those are over 25 MB. Read these first, then bring the rest.';
      break;
    }
    const type = ctxType(f.name, f.type),
      src = { id: 's' + ++CX.seq, name: f.name, type, size: f.size, state: 'new', file: f };
    if (CX.srcs.some(s => s.name === f.name && s.size === f.size)) continue;
    if (type === 'image') {
      pics.push(f);
      continue;
    }
    try {
      if (!type)
        Object.assign(src, {
          state: 'bad',
          note: 'Ember cannot read this kind of file. Save it as a PDF and add that.',
        });
      else if (type === 'pdf') {
        const read = await pdfText(await f.arrayBuffer()),
          text = read.pages.filter(Boolean).join('\n\n');
        if (text.length >= 200) ctxWords(src, text);
        else if (f.size <= CTX_SCAN_MAX) src.scan = true;
        else
          Object.assign(src, {
            state: 'bad',
            note: 'A scan over 6 MB is too big to read. Add photos of the pages you want instead.',
          });
      } else {
        const text =
          type === 'docx'
            ? await docxText(await f.arrayBuffer())
            : type === 'xlsx'
              ? await xlsxText(await f.arrayBuffer())
              : await f.text();
        if (text.trim().length < 20)
          Object.assign(src, { state: 'bad', note: 'No words could be read from this file.' });
        else ctxWords(src, text);
      }
    } catch (e) {
      Object.assign(src, {
        state: 'bad',
        note: 'This file could not be opened. If it has a password, save a copy without one.',
      });
    }
    CX.srcs.push(src);
    ctxDraw();
  }
  // photos of pages are read four at a time, in the order they were chosen
  for (let i = 0; i < pics.length && CX.srcs.length < CTX_MAX_SOURCES; i += 4) {
    const set = pics.slice(i, i + 4);
    CX.srcs.push({
      id: 's' + ++CX.seq,
      name: set.length === 1 ? set[0].name : set.length + ' photos',
      type: 'image',
      size: set.reduce((n, f) => n + f.size, 0),
      state: 'new',
      files: set,
    });
  }
  ctxDraw();
}
/* a source's words, kept ready to read; a list of people is set aside and never sent */
function ctxWords(src, text) {
  if (peopleLike(text)) return Object.assign(src, { state: 'people' });
  const { parts, more } = ctxParts(text);
  Object.assign(src, { text, parts, more, chars: text.length });
}
A.ctxPasteAdd = () => ctxAddText((($('#cxPaste') || {}).value || '').trim());
function ctxAddText(/** @type {string} */ t) {
  if (t.length < 20) return toast('Paste the text first.');
  if (CX.srcs.length >= CTX_MAX_SOURCES) return toast('Read what you have added first.');
  const src = {
    id: 's' + ++CX.seq,
    name: 'Pasted text: ' + t.slice(0, 40).replace(/\s+/g, ' '),
    type: 'paste',
    state: 'new',
  };
  ctxWords(src, t.slice(0, CTX_PART * CTX_PARTS_MAX));
  CX.srcs.push(src);
  ctxDraw();
}
A.ctxLinkAdd = () => {
  const links = ctxLinks(($('#cxLinks') || {}).value || '');
  if (!links.length) return toast('Add a link that starts with https://');
  ctxAddLinks(links);
};
function ctxAddLinks(/** @type {string[]} */ links) {
  for (const url of links) {
    if (CX.srcs.length >= CTX_MAX_SOURCES || CX.srcs.some(s => s.url === url)) continue;
    CX.srcs.push({
      id: 's' + ++CX.seq,
      name: url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 70),
      type: 'link',
      url,
      state: 'new',
    });
  }
  ctxDraw();
}
A.ctxDrop = ({ id }) => {
  CX.srcs = CX.srcs.filter(s => s.id !== id);
  CX.pieces = CX.pieces.filter(p => p.src !== id);
  ctxDraw();
};
A.ctxPeople = () => {
  closeSheet();
  A.mvOpen();
};
A.ctxToFound = () => {
  CX.step = 'found';
  ctxDraw();
};

/* ---------- reading ---------- */
const ctxLinkWhy = {
  private:
    'This link is not open to everyone. In Google, choose Share, then “Anyone with the link”, and add it again. Or download the file and add that.',
  page_refused: 'That site does not let Ember read it. Copy the text from the page and paste it instead.',
  page_unreachable: 'That page could not be reached. Check the link, or paste the text instead.',
  not_a_link: 'That is not a web address Ember can read.',
  not_text: 'That link is not a page of words. Download the file and add it instead.',
  empty: 'No words could be read from that link. Paste the text instead.',
  personal_limit: 'You have used today’s Ember AI allowance. The rest can be read tomorrow.',
  unreachable: 'Could not reach Ember. Check your connection and try again.',
};
/* one link's words, fetched by Ember's server (the `context` function): only what is open to anyone */
async function ctxFetch(src) {
  const res = await readContextLink(contextAccess, src.url);
  if (res.title) src.name = String(res.title).slice(0, 70);
  if (res.more) src.cut = true;
  return res.text;
}
A.ctxRead = async () => {
  if (CX.busy) return;
  CX.step = 'read';
  if (!(await ctxReadAll())) CX.step = CX.pieces.length ? 'found' : 'add';
  else CX.step = CX.pieces.length ? 'found' : 'add';
  if (CX.box && CX.box.isConnected) ctxDraw();
  else if (CX.pieces.length) toast('Ember AI has read your material.', 'good', { label: 'Look', act: 'ctxOpen' });
};
/* read every source not yet read, one at a time. True when there was something to read. */
async function ctxReadAll() {
  for (const s of CX.srcs) if (s.state === 'fail' || s.state === 'now') s.state = 'new';
  const todo = CX.srcs.filter(s => s.state === 'new');
  if (!todo.length) return false;
  CX.err = '';
  const habits = HABIT_LIB.map(h => h.n).join(' | ');
  let failed = 0,
    lastErr = '';
  for (let i = 0; i < todo.length; i++) {
    const s = todo[i];
    if (!CX.srcs.includes(s)) continue;
    CX.busy = `Reading ${todo.length > 1 ? i + 1 + ' of ' + todo.length + ': ' : ''}${s.name}`;
    s.state = 'now';
    ctxDraw();
    try {
      if (s.type === 'link' && !s.parts) {
        const text = await ctxFetch(s);
        ctxWords(s, text);
        if (s.state === 'people') continue;
      }
      const got = [];
      const ask = async (intro, text, opts) => {
        const raw = await AI.sample.json(['context_read', { intro, name: String(s.name).slice(0, 80), habits, text }], {
          cache: false,
          ...opts,
        });
        const ok = contextReadCheck(raw);
        if (!ok) throw { code: 'nothing' };
        got.push(...ok.pieces);
        for (const m of ok.missed) if (!CX.missed.includes(m) && CX.missed.length < 12) CX.missed.push(m);
      };
      if (s.type === 'image') await ask('The photos show', '', { images: await prepImages(s.files) });
      else if (s.scan) await ask('The document is', '', { docs: [s.file] });
      else for (const part of s.parts || []) await ask('Below are the words of', part, {});
      s.pieces = got;
      s.n = got.filter(p => !['people', 'screening'].includes(p.kind)).length;
      s.state = 'read';
    } catch (e) {
      failed++;
      s.state = 'fail';
      s.note =
        s.type === 'link' && e && ctxLinkWhy[e.code]
          ? ctxLinkWhy[e.code]
          : e && e.code === 'nothing'
            ? 'Nothing could be read from it.'
            : aiError(e);
      lastErr = s.note;
      // declined, switched off or out of today's allowance: the rest wait, still added
      if (e && ['ai_declined', 'ai_off', 'personal_limit', 'session_expired'].includes(e.code)) break;
    }
  }
  CX.busy = '';
  CX.pieces = ctxMerge(CX.srcs.filter(s => s.state === 'read').map(s => ({ src: s.id, pieces: s.pieces || [] })));
  // everything found is ticked to keep, except what is only pointed out
  CX.keep = new Set(
    CX.pieces.filter(p => !['screening', 'people', 'programme', 'recipes'].includes(p.kind)).map(p => p.id),
  );
  CX.err = failed ? (failed > 1 ? failed + ' could not be read. ' : '') + lastErr : '';
  if (!CX.pieces.length && !CX.err)
    CX.err = 'Nothing Ember can use was found in that. Try the form or guide itself, as a PDF or pasted text.';
  return true;
}

/* ---------- what was found ---------- */
const CTX_KIND_T = {
  consult: 'Consultation form',
  checkin: 'Weekly check-in',
  form: 'Form',
  welcome: 'Welcome message',
  about: 'Words for your page',
  guide: 'Guide',
  list: 'Checklist',
  link: 'Link',
  habit: 'Habit',
  screening: 'Health screening',
  programme: 'Training programme',
  recipes: 'Recipes',
  people: 'A list of people',
};
const ctxSrcOf = p => CX.srcs.find(s => s.id === p.src) || { name: '' };
function ctxPieceSub(p) {
  const k = p.kind;
  if (k === 'consult')
    return `${p.qs.length} question${p.qs.length === 1 ? '' : 's'}. Becomes the consultation each new client gets.`;
  if (k === 'checkin')
    return `${p.qs.length} question${p.qs.length === 1 ? '' : 's'}. Becomes the weekly check-in each new client gets.`;
  if (k === 'form') return `${p.qs.length} question${p.qs.length === 1 ? '' : 's'}. Kept on your Forms page.`;
  if (k === 'welcome') return 'Becomes the message each new client gets when they accept.';
  if (k === 'about') return 'About you, what you offer and how you work, for your page.';
  if (k === 'guide') return Math.max(1, Math.round(p.text.split(/\s+/).length / 10) * 10) + ' words, for your Library.';
  if (k === 'list') return p.lines.length + ' lines to tick, for your Library.';
  if (k === 'link') return p.url.replace(/^https?:\/\//, '').slice(0, 60);
  if (k === 'habit')
    return HABIT_LIB.some(h => h.n === p.name)
      ? 'In Ember’s habit library.'
      : 'In your own words, kept under Your habits.';
  if (k === 'screening')
    return 'Not brought in. A health screening’s wording is yours to check with your insurer: add it yourself under Forms, Health screening.';
  if (k === 'programme') return 'Laid out by the programme reader, exactly as written, for you to check.';
  if (k === 'recipes') return 'Laid out by the recipe reader, as written, with no figures added.';
  return 'Not sent to Ember AI and not kept. Bring clients in with Moving to Ember.';
}
function ctxPieceBody(p) {
  const k = p.kind;
  if (k === 'consult' || k === 'checkin' || k === 'form')
    return `<ol class="cs-qs cx-qs">${p.qs.map(q => `<li>${esc(q.t)} <span class="tiny muted">${esc(Q_KINDS[q.k] || q.k)}${q.o ? ': ' + esc(q.o.join(', ')) : ''}${q.r ? ' · required' : ''}</span></li>`).join('')}</ol>${p.left ? `<p class="tiny muted">${p.left} more question${p.left === 1 ? '' : 's'} did not fit: a form holds thirty. Add them as a second form.</p>` : ''}`;
  if (k === 'welcome') return `<p class="small" style="white-space:pre-wrap">${esc(p.text)}</p>`;
  if (k === 'about')
    return [
      ['About you', p.about],
      ['What you offer', p.offers],
      ['How we work together', p.how],
    ]
      .filter(x => x[1])
      .map(([t, v]) => `<p class="small"><b>${t}</b><br><span style="white-space:pre-wrap">${esc(v)}</span></p>`)
      .join('');
  if (k === 'guide') return `<p class="small" style="white-space:pre-wrap">${esc(p.text)}</p>`;
  if (k === 'list') return `<ul class="cx-lines">${p.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>`;
  if (k === 'link')
    return `<p class="small ell">${esc(p.url)}</p>${p.note ? `<p class="small muted">${esc(p.note)}</p>` : ''}`;
  return '';
}
/* the original, beside the piece: a source's own words, or its pictures */
function ctxOrigHtml(p) {
  const s = ctxSrcOf(p);
  if (s.text)
    return `<div class="cx-orig"><div class="tiny muted">Your original: ${esc(s.name)}</div><pre>${esc(s.text.slice(0, 20000))}</pre></div>`;
  const files = s.files || (s.file ? [s.file] : []);
  if (!files.length) return '';
  s.urls = s.urls || files.map(f => URL.createObjectURL(f));
  return `<div class="cx-orig"><div class="tiny muted">Your original: ${esc(s.name)}</div>${
    s.type === 'image'
      ? s.urls.map(u => `<img src="${u}" alt="A page of your original">`).join('')
      : `<a class="link" href="${s.urls[0]}" target="_blank" rel="noopener">Open ${esc(s.name)}</a>`
  }</div>`;
}
function ctxFoundHtml() {
  const sum = ctxSummary(CX.pieces),
    kept = CX.pieces.filter(p => CX.keep.has(p.id)).length;
  const row = p => {
    const can = !['screening', 'people', 'programme', 'recipes'].includes(p.kind),
      open = CX.open === p.id,
      body = can ? ctxPieceBody(p) : '';
    return `<div class="cx-piece ${can && !CX.keep.has(p.id) ? 'off' : ''}" id="cx-${p.id}"><div class="cx-ph">${
      can
        ? `<button class="chk" data-act="ctxKeep" data-id="${p.id}" aria-pressed="${CX.keep.has(p.id)}" aria-label="Keep ${esc(p.title || p.name || CTX_KIND_T[p.kind])}"><span class="tb"></span></button>`
        : `<span class="cx-na">${ic('label')}</span>`
    }<span class="grow"><b>${esc(p.kind === 'habit' ? p.name : p.title || CTX_KIND_T[p.kind])}</b> <span class="pill">${CTX_KIND_T[p.kind]}</span><small>${esc(ctxPieceSub(p))}</small><small class="muted">From ${esc(ctxSrcOf(p).name)}</small></span>${
      body
        ? `<button class="link" data-act="ctxLook" data-id="${p.id}" aria-expanded="${open}">${open ? 'Close' : 'Look'}</button>`
        : ''
    }</div>${open && body ? `<div class="cx-look"><div class="cx-mine"><div class="tiny muted">What Ember AI read</div>${body}</div>${ctxOrigHtml(p)}</div>` : ''}</div>`;
  };
  return `<div class="sheet-b"><div class="banner">${ic('spark')}<span>Ember AI found ${esc(sum || 'nothing it can keep')}. Each is in your own words: look at it beside your original, and untick anything you do not want.</span></div>
    ${CX.err ? `<div class="banner">${ic('label')}<span>${esc(CX.err)}</span></div>` : ''}
    ${CTX_GROUPS.map(g => {
      const ps = CX.pieces.filter(p => g.kinds.includes(p.kind));
      return ps.length ? `<div class="grp">${g.t}</div><div class="stack cx-list">${ps.map(row).join('')}</div>` : '';
    }).join('')}
    ${CX.missed.length ? `<p class="tiny muted">Also in your material, and left out because it fits nothing above: ${esc(CX.missed.join('; '))}.</p>` : ''}
    <button class="link" data-act="ctxMore" style="align-self:flex-start">${ic('plus')} Add more material</button></div>
    <div class="sheet-f stack"><button class="btn ember" data-act="ctxSave" id="cxSave" ${kept ? '' : 'disabled'}>Save the ${kept} ticked as my own</button><p class="tiny muted" style="text-align:center">Nothing reaches a client: what you keep is what each new client gets once they accept.</p></div>`;
}
A.ctxKeep = ({ id }) => {
  if (CX.keep.has(id)) CX.keep.delete(id);
  else CX.keep.add(id);
  ctxDraw();
};
A.ctxLook = ({ id }) => {
  CX.open = CX.open === id ? '' : id;
  ctxDraw();
  const el = $('#cx-' + id);
  if (el && CX.open) el.scrollIntoView({ block: 'nearest' });
};
A.ctxMore = () => {
  CX.step = 'add';
  ctxDraw();
};

/* ---------- saving ---------- */
const ctxFormKind = k => (k === 'consult' || k === 'checkin' ? k : 'self');
A.ctxSave = async () => {
  const kept = CX.pieces.filter(p => CX.keep.has(p.id));
  if (!kept.length) return;
  const go = $('#cxSave');
  if (go) go.disabled = true;
  let saved;
  try {
    saved = await ctxSavePieces(kept, true);
  } catch (e) {
    if (go) go.disabled = false;
    return toast(cgWhy(e));
  }
  CX.saved = saved.length ? saved : ['nothing new'];
  CX.step = 'done';
  ctxDraw();
  render();
};
/* Keep these pieces as the coach's own. With `core`, the consultation, the check-in, the welcome and the
   page's words are saved here too; the first run leaves those to its own set-up screen. Returns what was
   saved, in words. */
async function ctxSavePieces(/** @type {any[]} */ kept, /** @type {boolean} */ core) {
  const of = k => kept.filter(p => p.kind === k),
    saved = [],
    say = (n, one, many = one + 's') => n && saved.push(n + ' ' + (n === 1 ? one : many));
  await formsLoad().catch(() => {});
  const mine = core ? [...of('consult'), ...of('checkin'), ...of('form')] : of('form');
  for (const p of mine) {
    const kind = ctxFormKind(p.kind),
      form = { id: newId(), kind, title: p.title, qs: p.qs, at: today(), rd: 1 };
    Store.put('forms', form.id, form);
    if (Array.isArray(FORMS)) FORMS.push(form);
    if (kind !== 'self') {
      CO.newForm = { ...(CO.newForm || {}), [kind]: form.id };
      CO.starter = { ...(CO.starter || {}), [kind === 'consult' ? 'consult' : 'ck']: true };
    }
  }
  say(mine.length, 'form');
  if (core && of('welcome')[0]) {
    CO.starter = { ...(CO.starter || {}), msg: of('welcome')[0].text.slice(0, 600) };
    saved.push('your welcome');
  }
  // habits: Ember's own where the name is one, else the coach's own words
  const hs = of('habit');
  if (hs.length) {
    const list = (CO.hlib || []).slice();
    for (const h of hs) {
      if (list.some(x => x.n.toLowerCase() === h.name.toLowerCase())) continue;
      const lib = HABIT_LIB.find(x => x.n === h.name);
      list.unshift({
        n: h.name,
        why: lib ? lib.why || '' : '',
        lid: 'L' + hashStr(h.name + ':' + Date.now()),
        area: (lib && lib.area) || '',
        len: 0,
      });
    }
    CO.hlib = list.slice(0, 60);
    say(hs.length, 'habit');
  }
  saveCO();
  // the Library and the page are kept with the account
  const lib = [...of('guide'), ...of('list'), ...of('link')],
    about = core && of('about')[0];
  if ((lib.length || about) && coachingOn() && Store.account) {
    const api = await cgApi();
    if (lib.length) {
      if (!LIB.items) await libLoad().catch(() => {});
      let pos = (LIB.items || []).reduce((m, x) => Math.max(m, x.pos), 0);
      await api.itemsAdd(
        lib.map(p => ({
          kind: p.kind,
          title: p.title,
          body:
            p.kind === 'guide'
              ? { text: p.text }
              : p.kind === 'list'
                ? { lines: p.lines }
                : { url: p.url, note: p.note || '' },
          folder: '',
          pinned: false,
          to_all: false,
          pos: ++pos,
        })),
      );
      await libLoad(true).catch(() => {});
      say(of('guide').length, 'guide');
      say(of('list').length, 'checklist');
      say(of('link').length, 'link');
    }
    if (about && (await csSavePage(api, P.coachName || CS.name, about))) saved.push('your page');
    cgKitSync(api);
  } else if (lib.length || about)
    CX.err = 'Guides, links and your page are kept with your account: sign in, then add them again.';
  return saved;
}
/* programmes and recipes found: handed to their own readers, which lay them out exactly as written */
const ctxHandOffList = () => CX.pieces.filter(p => p.kind === 'programme' || p.kind === 'recipes');
function ctxHandOff() {
  const ps = ctxHandOffList();
  if (!ps.length) return '';
  return `<div class="grp">${CX.changed ? 'Ready to read' : 'Also found'}</div><div class="stack cx-list">${ps
    .map(
      p =>
        `<div class="cx-src">${ic(p.kind === 'programme' ? 'dumbbell' : 'label')}<span class="grow"><b>${esc(p.title || CTX_KIND_T[p.kind])}</b><small>${esc(ctxPieceSub(p))}</small></span><button class="btn sm ghost" data-act="ctxHand" data-id="${p.id}" style="width:auto">Read it</button></div>`,
    )
    .join('')}</div>`;
}
/* after the first run: the programmes and recipes that were in the coach's material, each to its own reader */
A.ctxRest = () => {
  if (!ctxHandOffList().length) return;
  openSheet(
    `${sh('Also in your material')}<div class="sheet-b"><p class="small">Ember reads a programme and recipes with their own readers, exactly as written, and you check each one beside your original before it is saved.</p>${ctxHandOff()}</div>`,
    true,
  );
};
A.ctxHand = ({ id }) => {
  const p = CX.pieces.find(x => x.id === id),
    s = p && CX.srcs.find(x => x.id === p.src);
  if (!p || !s) return;
  if (p.kind === 'recipes') {
    if (!s.text) return toast('Recipes are read from words. Add the recipes as a PDF with text, or paste them.');
    if (!libOn()) return toast('Recipes are kept with your account: sign in first.');
    return ktReadWords(s.name, s.text);
  }
  closeAll();
  A.mvOpen();
  mvQueueAdd(
    [
      s.type === 'image'
        ? { kind: 'img', name: s.name, files: s.files }
        : s.scan || (s.type === 'pdf' && s.file && s.file.size <= 6 * 1048576)
          ? { kind: 'pdf', name: s.name, files: [s.file] }
          : { kind: 'text', name: s.name, text: (s.text || '').slice(0, 12000) },
    ],
    '',
  );
};
