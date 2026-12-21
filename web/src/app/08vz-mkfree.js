/* Marketing rethink, round 2 (21 December 2026): a freebie made from the coach's own Library, and a recipe card.
   The rules are in freebie.js and the PDF is written by pdfdoc.js; this file is the screens.
   - A freebie is something the coach already made (a recipe book, some recipes, a meal plan, a programme, a
     guide), laid out as a PDF with their name and colour and saved as one of their page's downloads, as a draft
     until they put it live. Nothing about a client or a lead goes in, and nothing goes to Ember AI.
   - A sample of the first pages is shown before anything is saved.
   - A recipe card is a picture drawn on this device (square or story) with a serving's figures and, once the page
     is live, a tracked link and its QR code. It is never stored or sent: Ember posts nothing.
   Every sentence here was drafted for the owner and Cillian to check. */
let MF = { kind: '', ids: /** @type {string[]} */ ([]), busy: false };

const mfRecipes = () => (LIB.items || []).filter(x => x.kind === 'recipe');
const mfOf = kind =>
  kind === 'book' || kind === 'menu' || kind === 'guide'
    ? (LIB.items || []).filter(x => x.kind === kind)
    : kind === 'recipes'
      ? mfRecipes()
      : kind === 'prog'
        ? Object.values(S.progs || {}).filter(p => p && p.days && (p.days || []).some(d => (d.items || []).length))
        : [];
const mfTitleOf = x => String((x && (x.title || x.n)) || '');

A.mfOpen = async () => {
  if (!CG.page || !CG.page.slug) return toast('Build your page first: a freebie sits behind a download on it.');
  MF = { kind: '', ids: [], busy: false };
  await libLoad();
  openSheet(`${sh('Make a freebie')}<div class="sheet-b stack" id="mfB">${mfKindsHtml()}</div>`, true);
};
function mfKindsHtml() {
  return `<p class="small muted">${esc(FREEBIE_WORDS.lead)}</p>
    <div class="stack" style="gap:var(--s2)" id="mfKinds">${FREEBIE_KINDS.map(([k, t, line]) => {
      const n = mfOf(k).length;
      return `<button class="chk mf-k" data-act="mfKind" data-k="${k}" ${n ? '' : 'disabled'}><span><b>${esc(t)}</b><small class="muted" style="display:block;font-weight:400">${esc(n ? line : FREEBIE_WORDS.none)}</small></span></button>`;
    }).join('')}</div>
    <p class="tiny muted">${esc(FREEBIE_WORDS.noClient)}</p>`;
}
A.mfKind = d => {
  MF.kind = d.k;
  MF.ids = [];
  const list = mfOf(d.k),
    many = d.k === 'recipes';
  $('#mfB').innerHTML =
    `<button class="link" data-act="mfBack" style="align-self:flex-start">${ic('chev-l')} Back</button>
    <b>${esc(many ? 'Pick up to twelve recipes' : 'Pick one')}</b>
    <div class="stack mf-list" style="gap:6px" id="mfList">${list
      .map(
        x =>
          `<button class="chk" data-act="mfPick" data-id="${esc(x.id)}" aria-pressed="false"><span class="tb"></span><span>${esc(mfTitleOf(x) || 'Untitled')}</span></button>`,
      )
      .join('')}</div>
    <div id="mfName"></div>`;
};
A.mfBack = () => {
  MF.kind = '';
  $('#mfB').innerHTML = mfKindsHtml();
};
A.mfPick = d => {
  const many = MF.kind === 'recipes';
  if (many) {
    if (MF.ids.includes(d.id)) MF.ids = MF.ids.filter(x => x !== d.id);
    else if (MF.ids.length >= FREEBIE_MAX_RECIPES) return toast('Twelve is the most a freebie holds.');
    else MF.ids = MF.ids.concat(d.id);
  } else MF.ids = [d.id];
  for (const b of document.querySelectorAll('#mfList [data-id]'))
    b.setAttribute('aria-pressed', String(MF.ids.includes(/** @type {HTMLElement} */ (b).dataset.id)));
  mfNameShow();
};
/* the doc as freebie.js lays it out, from what is picked */
function mfDoc(title, line) {
  const pick = mfOf(MF.kind).filter(x => MF.ids.includes(x.id));
  let sections = [],
    n = 0;
  if (MF.kind === 'book' && pick[0]) {
    const rs = ((pick[0].body || {}).ids || []).map(ktItem).filter(Boolean).slice(0, 40);
    sections = rs.map(r => recipeSection(r, ktPer(r.body || {})));
    n = rs.length;
  } else if (MF.kind === 'recipes') {
    sections = pick.map(r => recipeSection(r, ktPer(r.body || {})));
    n = pick.length;
  } else if (MF.kind === 'menu' && pick[0]) {
    sections = menuSections(pick[0]);
    n = sections.length;
  } else if (MF.kind === 'prog' && pick[0]) {
    sections = progSections(pick[0], it => exn(it));
    n = sections.length;
  } else if (MF.kind === 'guide' && pick[0]) {
    sections = [guideSection(pick[0])];
    n = 1;
  }
  const p = CG.page || {};
  return {
    n,
    doc: {
      title: title || mfTitleOf(pick[0]) || 'Free guide',
      line: line || freebieLine(MF.kind, n),
      by: p.name || 'Your coach',
      brand: p.brand,
      link: p.slug ? `embertrain.com/${p.slug}` : '',
      sections,
    },
  };
}
function mfNameShow() {
  const box = $('#mfName');
  if (!box) return;
  if (!MF.ids.length) return (box.innerHTML = '');
  const first = mfOf(MF.kind).find(x => x.id === MF.ids[0]);
  const { n, doc } = mfDoc('', '');
  const title = MF.kind === 'recipes' && MF.ids.length > 1 ? 'My favourite recipes' : mfTitleOf(first);
  box.innerHTML = `<div class="stack" style="gap:var(--s2);margin-top:var(--s3)">
    <label class="f">Title<input class="inp" id="mfT" maxlength="80" value="${esc(title)}" data-on="mfRe"></label>
    <label class="f">A line about it<input class="inp" id="mfL" maxlength="200" value="${esc(freebieLine(MF.kind, n))}" data-on="mfRe"></label>
    <div class="f"><span>A look at it</span><div class="mf-pv" id="mfPv">${mfSampleHtml(doc)}</div><small class="muted">${esc(FREEBIE_WORDS.sample)}</small></div>
    ${n ? '' : `<p class="small" style="color:var(--bad)">There is nothing in it to lay out yet.</p>`}
    <button class="btn" id="mfGo" data-act="mfSave" ${n ? '' : 'disabled'}>Save it as a download</button>
    <p class="tiny muted">It is saved as a draft on your page. You put it live from Your page when you are ready.</p></div>`;
}
I.mfRe = () => {
  const pv = $('#mfPv');
  if (pv) pv.innerHTML = mfSampleHtml(mfDoc(wpVal('#mfT'), wpVal('#mfL')).doc);
};
/* the cover and the first section, drawn as the PDF will lay them out */
function mfSampleHtml(doc) {
  const bg = /^#[0-9a-f]{6}$/i.test(doc.brand || '') ? doc.brand : '#1d3b2f',
    ink = inkOn(bg),
    sec = (doc.sections || [])[0];
  const blk = b =>
    b.k === 'h'
      ? `<b class="mf-h">${esc(b.x)}</b>`
      : b.k === 'p'
        ? `<p>${esc(b.x)}</p>`
        : b.k === 'li'
          ? `<p>· ${esc(b.x)}</p>`
          : b.k === 'row'
            ? `<div class="between"><span>${esc(b.l)}</span><span>${esc(b.r || '')}</span></div>`
            : b.k === 'figs'
              ? `<div class="mf-figs">${b.items.map(([l, v]) => `<span><b>${esc(v)}</b> ${esc(l)}</span>`).join('')}</div><p class="muted">${esc(b.note || '')}</p>`
              : `<p class="muted">${esc(b.x || '')}</p>`;
  return `<div class="mf-pg mf-cover" style="background:${bg};color:${ink}"><b>${esc(doc.title)}</b><span>${esc(doc.line || '')}</span><small>${esc(doc.by)}</small></div>${
    sec
      ? `<div class="mf-pg"><b class="mf-t">${esc(sec.title)}</b>${(sec.blocks || []).slice(0, 10).map(blk).join('')}<small class="muted mf-foot">${esc(sec.guide ? FREEBIE_GUIDE : doc.by)}</small></div>`
      : ''
  }`;
}
/* the coach's photo as a JPEG for the cover, where they have one */
async function mfPhoto() {
  const p = CG.page || {};
  if (!p.photo || !photoOk(p.photo)) return null;
  try {
    const im = await wpImg(p.photo);
    const cv = document.createElement('canvas');
    cv.width = im.naturalWidth || im.width;
    cv.height = im.naturalHeight || im.height;
    cv.getContext('2d').drawImage(im, 0, 0);
    const b64 = cv.toDataURL('image/jpeg', 0.9).split(',')[1] || '';
    const bin = atob(b64),
      jpeg = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) jpeg[i] = bin.charCodeAt(i);
    return { jpeg, w: cv.width, h: cv.height };
  } catch (e) {
    return null;
  }
}
A.mfSave = async () => {
  if (MF.busy) return;
  const title = wpVal('#mfT');
  if (!title) return toast('Give it a title.');
  const { n, doc } = mfDoc(title, wpVal('#mfL'));
  if (!n) return;
  const go = $('#mfGo');
  MF.busy = true;
  if (go) ((go.disabled = true), (go.textContent = 'Making it…'));
  try {
    const ph = await mfPhoto();
    if (ph) doc.photo = { w: ph.w, h: ph.h };
    const bytes = pdfBytes(freebiePages(doc), { title, author: doc.by, images: ph ? [ph] : [] });
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const api = await cgApi();
    const path = await api.fileUp(blob, 'pdf', 'application/pdf');
    const name =
      (title
        .replace(/[^\w .()-]+/g, '')
        .trim()
        .slice(0, 100) || 'download') + '.pdf';
    await api.magnetSave({
      code: itemCode(title, wpTaken()),
      title,
      line: doc.line,
      path,
      file_name: name,
      thanks: 'Your download is ready below.',
      live: false,
    });
    await wpDeepLoad(true);
    MF.busy = false;
    $('#mfB').innerHTML = `<div class="stack" style="gap:var(--s3)" id="mfDone">
      <p><b>Saved as a draft download.</b> Put it live from Your page when you are ready.</p>
      <p class="small muted">People who download it land in Sales tagged Download. Ember AI can write the emails that follow a download, for you to check: nothing goes until you switch the set on.</p>
      ${AI.sample ? `<button class="btn" data-act="mfFollow" data-t="${esc(title)}">Write the follow-up emails</button>` : ''}
      <button class="btn ghost" data-act="mfToPage">See it on Your page</button></div>`;
    if (typeof render === 'function') render();
  } catch (e) {
    MF.busy = false;
    if (go) ((go.disabled = false), (go.textContent = 'Save it as a download'));
    toast(wpItemErr(e));
  }
};
A.mfToPage = () => {
  closeAll();
  A.mkV({ v: 'page' });
};
A.mfFollow = async d => {
  closeAll();
  MK.sub = 'sets';
  A.mkV({ v: 'mail' });
  await msLoad(true);
  render();
  const s = msSet('download');
  if (s && (s.on || (s.emails || []).length))
    return toast('Your “After a download” set already has emails. Change them there.');
  await A.msDraft({ k: 'download', about: d.t });
};

/* ---------- a recipe card: a picture with a serving's figures, drawn here, never kept ---------- */
const MFC = { id: '', size: 'square', code: '', n: 0, url: '' };
const mfCardSizes = () => SHARE_SIZES.filter(s => s[0] !== 'card');
A.mfCard = d => {
  const it = ktItem(d.id);
  if (!it) return;
  MFC.id = it.id;
  const linkOk = !!(CG.page && CG.page.slug && wpShareOk());
  const links = linkOk ? (WEB.links || []).filter(l => l.code && !l.gone) : [];
  if (!MFC.code && links.some(l => l.code === 'post')) MFC.code = 'post';
  openSheet(
    `${sh('A recipe card')}<div class="sheet-b stack" id="mfcB">
    <div class="seg" role="group" aria-label="Size">${mfCardSizes()
      .map(
        ([k, w]) =>
          `<button type="button" data-act="mfcSize" data-k="${k}" aria-pressed="${MFC.size === k}">${esc(w)}</button>`,
      )
      .join('')}</div>
    ${
      linkOk
        ? `<label class="f">Its QR code opens<select class="inp" id="mfcL" data-on="mfcLink"><option value="">Your page’s plain address</option>${links.map(l => `<option value="${esc(l.code)}"${MFC.code === l.code ? ' selected' : ''}>${esc(l.label)}</option>`).join('')}</select><small class="muted">Visits and enquiries from it are counted under that link.</small></label>`
        : `<p class="tiny muted">A link and QR code are added once your page is live.</p>`
    }
    <div class="wpp-pv" id="mfcPv"><span class="tiny muted">Drawing…</span></div>
    <p class="tiny muted">Drawn on this device from the recipe and your page. It is not kept anywhere, and Ember posts nothing.</p>
    </div><div class="sheet-f"><button class="btn" data-act="mfcSave">Save the picture</button></div>`,
  );
  mfcShow();
};
A.mfcSize = d => {
  MFC.size = d.k;
  for (const b of document.querySelectorAll('#mfcB .seg button'))
    b.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (b).dataset.k === d.k));
  mfcShow();
};
I.mfcLink = () => {
  MFC.code = wpVal('#mfcL');
  mfcShow();
};
async function mfcShow() {
  if (!$('#mfcPv')) return;
  const n = ++MFC.n;
  try {
    const blob = await mfcBlob();
    if (!$('#mfcPv') || n !== MFC.n) return;
    if (MFC.url) URL.revokeObjectURL(MFC.url);
    MFC.url = URL.createObjectURL(blob);
    $('#mfcPv').innerHTML = `<img src="${MFC.url}" alt="The recipe card as it will be saved">`;
  } catch (e) {
    if (n === MFC.n && $('#mfcPv'))
      $('#mfcPv').innerHTML = `<span class="tiny muted">The picture could not be drawn here.</span>`;
  }
}
A.mfcSave = async () => {
  const it = ktItem(MFC.id);
  if (!it) return;
  await shareCard(
    { blob: mfcBlob },
    (it.title || 'recipe')
      .replace(/[^\w -]+/g, '')
      .trim()
      .slice(0, 60) || 'recipe',
  );
};
async function mfcBlob() {
  const it = ktItem(MFC.id),
    b = (it && it.body) || {},
    per = ktPer(b),
    p = CG.page || {};
  const [, , W, H] = mfCardSizes().find(s => s[0] === MFC.size) || SHARE_SIZES[0];
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d');
  const bg = /^#[0-9a-f]{6}$/i.test(p.brand || '') ? p.brand : '#1d3b2f',
    ink = wpInk(bg),
    font = (w, px) => `${w} ${Math.round(px)}px Figtree, system-ui, sans-serif`;
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  const m = Math.round(W * 0.08),
    tall = H / W > 1.3;
  let y = m + (tall ? Math.round(H * 0.06) : 0);
  c.textBaseline = 'top';
  c.fillStyle = ink;
  c.font = font(600, W * 0.038);
  c.globalAlpha = 0.85;
  c.fillText(p.name || '', m, y, W - 2 * m);
  c.globalAlpha = 1;
  y += Math.round(W * 0.07);
  const ts = W * (tall ? 0.085 : 0.075);
  c.font = font(700, ts);
  for (const line of wrapWords(it ? it.title : '', tall ? 20 : 24, 3)) {
    c.fillText(line, m, y, W - 2 * m);
    y += Math.round(ts * 1.15);
  }
  const meta = [b.sv ? 'Serves ' + b.sv : '', b.mins ? b.mins + ' min' : ''].filter(Boolean).join(' · ');
  if (meta) {
    c.font = font(500, W * 0.036);
    c.fillText(meta, m, y + Math.round(W * 0.01), W - 2 * m);
    y += Math.round(W * 0.06);
  }
  // the figures, on white, a serving's: worked out from Ember's food data, or the coach's own
  y += Math.round(W * 0.04);
  const bh = Math.round(W * 0.3);
  c.fillStyle = '#ffffff';
  c.fillRect(m, y, W - 2 * m, bh);
  const figs = per
    ? [
        [String(Math.round(per.k)), 'kcal'],
        [Math.round(per.p) + ' g', 'protein'],
        [Math.round(per.c) + ' g', 'carbs'],
        [Math.round(per.f) + ' g', 'fat'],
      ]
    : [];
  const cw = (W - 2 * m) / 4;
  figs.forEach(([v, l], i) => {
    c.fillStyle = '#14201a';
    c.textAlign = 'center';
    c.font = font(700, W * 0.06);
    c.fillText(v, m + cw * i + cw / 2, y + bh * 0.2, cw - 10);
    c.fillStyle = '#5b6a62';
    c.font = font(500, W * 0.032);
    c.fillText(l, m + cw * i + cw / 2, y + bh * 0.52, cw - 10);
  });
  c.textAlign = 'left';
  c.fillStyle = '#5b6a62';
  c.font = font(400, W * 0.024);
  c.fillText(
    per
      ? per.hand
        ? 'A serving. The coach’s own figures.'
        : 'A serving. Worked out from Ember’s food data.'
      : 'No figures yet.',
    m + Math.round(W * 0.03),
    y + bh * 0.8,
    W - 2 * m - Math.round(W * 0.06),
  );
  y += bh;
  // a link and its QR code once the page is live
  if (p.slug && wpShareOk()) {
    const link = webLink(p.slug, MFC.code || '');
    const qs = Math.round(W * (tall ? 0.36 : 0.24)),
      qx = W - m - qs,
      qy = H - m - qs;
    const pad = Math.round(qs * 0.06);
    c.fillStyle = '#ffffff';
    c.fillRect(qx - pad, qy - pad, qs + 2 * pad, qs + 2 * pad);
    const svg = (await qrSvg(link, qs)).replace(/^<svg(?![^>]*xmlns=)/, '<svg xmlns="http://www.w3.org/2000/svg"');
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
      const q = await wpImg(url);
      c.imageSmoothingEnabled = false;
      c.drawImage(q, qx, qy, qs, qs);
    } finally {
      URL.revokeObjectURL(url);
    }
    c.fillStyle = ink;
    c.font = font(600, W * 0.034);
    c.fillText('The full recipe and more:', m, H - m - Math.round(W * 0.1), qx - m - pad * 2);
    c.fillText(`embertrain.com/${p.slug}`, m, H - m - Math.round(W * 0.05), qx - m - pad * 2);
  }
  return new Promise(res => cv.toBlob(bl => res(bl), 'image/png'));
}
