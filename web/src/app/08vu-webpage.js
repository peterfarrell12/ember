/* ================= a coach's page on the web, at embertrain.com/<address> =================
   Build thread 3 (Marketing M1 to M3, M7, M10 to M13, M15, M16, M20, M23 to M29; plan "Coach page on the web:
   the plan", approved by the owner 15 December 2026). The rules are in webpage.js; the page a visitor reads is
   drawn by the site's Worker (site/src/page.js). Here, inside Your page on the Business page (and Marketing,
   where that tab exists, since both draw bzPageCard):
   - "On the web": the page's state, its address, Preview, Publish, and the editor (A.webOpen): a headline, a line
     under it, a cover picture, the sections in the coach's order, the thank-you line, and what search engines show;
   - Links and sources: a tracked link for each place the coach shares the page, each with its QR code, and the
     visits and enquiries each brought (coach_page_figs). Referred by is ?by= on any link;
   - an admin's switch for public pages (Settings, Account), off until the owner approves the form's wording.
   The name, address, photo, colour, booking link and "taking enquiries" stay in the older editor (A.cgPage).
   Nothing here reads a client's data; nothing is sent to Ember AI. */
const WEB = { pub: undefined, admin: undefined, links: null, figs: null, days: 30, asked: false, cover: undefined };

async function wpLoad(force) {
  if (WEB.asked && !force) return;
  WEB.asked = true;
  try {
    const api = await cgApi();
    const from = new Date(Date.now() - WEB.days * 864e5).toISOString().slice(0, 10);
    const [pub, links, figs, admin] = await Promise.all([
      api.pagesPublic().catch(() => false),
      api.pageLinks().catch(() => []),
      api.pageFigs(from).catch(() => []),
      WEB.admin === undefined ? api.isAdmin().catch(() => false) : WEB.admin,
    ]);
    WEB.pub = !!pub;
    WEB.admin = !!admin;
    WEB.links = links || [];
    WEB.figs = figs || [];
    // the four links every page starts with, so what the older page counted (bio, story, post, QR) carries on
    if (CG.page && CG.page.slug && !WEB.links.length) {
      for (const [code, label, ch] of WP_STARTERS) {
        const made = await api.pageLinkAdd({ code, label, ch }).catch(() => null);
        if (made) WEB.links.push(made);
      }
    } else if (CG.page && CG.page.slug && !(CO.wpDm || WEB.links.some(l => l.code === 'dm' || l.ch === 'dm'))) {
      // a page made before the DMs link existed gets it once; retired or renamed, it is not made again
      const dm = WP_STARTERS.find(x => x[0] === 'dm');
      const made = await api.pageLinkAdd({ code: dm[0], label: dm[1], ch: dm[2] }).catch(() => null);
      if (made) WEB.links.push(made);
      CO.wpDm = 1;
      saveCO();
    }
  } catch (e) {
    WEB.links = WEB.links || [];
  }
  if (S.tab === 'biz' || S.tab === 'mkt') render();
}
const wpLive = () => !!(CG.page && CG.page.slug && WEB.pub && CG.page.state === 'published');

/** Inside Your page: the page on the web. */
function wpCard() {
  if (!coachingOn() || DEMO) return '';
  const p = CG.page;
  if (!p || !p.slug) return '';
  if (!WEB.asked) setTimeout(() => wpLoad(), 0);
  const st = wpState(p, WEB.pub);
  const link = webLink(p.slug);
  const f = figsByLink(WEB.links || [], WEB.figs || []);
  const missing = wpMissing(p);
  const pub = p.state === 'published';
  return `<section class="card stack wp" id="wpCard" data-tour="biz.web">
    <div class="between"><h2>On the web</h2><span class="pill wp-st wp-${st.k}">${esc(st.w)}</span></div>
    <div class="bz-link"><span class="ell small">${esc(link.replace(/^https:\/\//, ''))}</span><button class="btn sm ghost" data-act="wpCopy">${ic('copy')} Copy</button><button class="btn sm ghost" data-act="wpPreview">${ic('screen')} Preview</button></div>
    ${
      WEB.pub === false
        ? `<p class="tiny muted">Public pages are not open yet. Build and preview yours now; it goes live once Ember opens them.</p>`
        : ''
    }
    <div class="row wrap" style="gap:var(--s2)"><button class="btn sm ${pub ? 'ghost' : 'ember'}" data-act="webOpen">${ic('edit')} ${p.headline ? 'Edit the page' : 'Build the page'}</button>${
      pub
        ? `<button class="btn sm ghost" data-act="wpPublish" data-to="draft">Back to draft</button>`
        : `<button class="btn sm ${missing.length ? 'ghost' : ''}" data-act="wpPublish" data-to="published">Publish</button>`
    }<button class="btn sm ghost" data-act="wpPics">${ic('image')} Pictures to share</button></div>
    ${!pub && missing.length ? `<p class="tiny muted">To publish, add ${esc(missing.join(', '))}.</p>` : ''}
    ${typeof wpBookLine === 'function' ? wpBookLine() : ''}
    <div class="bz-figs"><div><b class="tn">${f.total.v}</b><span class="tiny muted">Visits in ${WEB.days} days</span></div><div><b class="tn">${f.total.l}</b><span class="tiny muted">Enquiries from the page</span></div></div>
    <p class="tiny muted">Visits are counted, not people: the same person coming back counts again.</p>
    ${typeof mhOn === 'function' && mhOn() ? `<button class="link" data-act="mhGo" data-v="links" id="wpToLinks" style="align-self:flex-start">Links and sources: which place brings people</button>` : wpLinksHtml(f)}
  </section>${wpDeepHtml()}`;
}

/* ---------- links and sources ---------- */
function wpLinksHtml(f) {
  if (WEB.links === null) return `<p class="tiny muted">Reading your links…</p>`;
  const rows = f.rows
    .map(
      r =>
        `<div class="wp-l${r.gone ? ' gone' : ''}"><span class="wp-l-n"><b class="small ell">${esc(r.label)}</b><span class="tiny muted">${r.code ? esc(wpChWords(r.ch)) + ' · ?s=' + esc(r.code) : 'The plain address'}${r.gone ? ' · Retired' : ''}</span></span><span class="tn small wp-l-f wp-v" title="Visits">${r.v}</span><span class="tn small wp-l-f wp-e" title="Enquiries">${r.l}</span><span class="tiny muted wp-l-f wp-r">${r.rate === null ? '' : r.rate + '%'}</span><span class="wp-l-a">${
          r.code && !r.gone
            ? `<button class="icon-btn" data-act="wpLinkCopy" data-code="${esc(r.code)}" aria-label="Copy the link for ${esc(r.label)}">${ic('copy')}</button><button class="icon-btn" data-act="wpLinkMsg" data-code="${esc(r.code)}" aria-label="Copy ${esc(r.label)} for a message" title="Copy for a message">${ic('chat')}</button><button class="icon-btn" data-act="wpQr" data-code="${esc(r.code)}" aria-label="QR code for ${esc(r.label)}">${ic('grid')}</button><button class="icon-btn" data-act="wpLinkGone" data-code="${esc(r.code)}" aria-label="Retire ${esc(r.label)}">${ic('x')}</button>`
            : ''
        }</span></div>`,
    )
    .join('');
  return `<div class="stack wp-links" id="wpLinks" style="gap:var(--s2)">
    <div class="between"><h3 class="small">Links and sources</h3><button class="btn sm ghost" data-act="wpLinkNew">${ic('plus')} New link</button></div>
    <p class="tiny muted">A link for each place you share your page, so you can see which one brings people. An enquiry keeps the first link it came through. To credit someone who sent a person your way, add <b>?by=</b> and their name to any link.</p>
    <div class="wp-l wp-l-h tiny muted" aria-hidden="true"><span>Link</span><span class="wp-l-f wp-v">Visits</span><span class="wp-l-f wp-e">Enquiries</span><span class="wp-l-f wp-r">Rate</span><span class="wp-l-a"></span></div>
    ${rows}
  </div>`;
}
const wpCodeLink = code => (CG.page ? webLink(CG.page.slug, code) : '');
A.wpCopy = () => CG.page && copyText(webLink(CG.page.slug), 'Link copied.');
A.wpLinkCopy = d => copyText(wpCodeLink(d.code), 'Link copied.');
/** the address alone, for pasting into a direct message */
A.wpLinkMsg = d => CG.page && copyText(msgLink(CG.page.slug, d.code), 'Copied, ready to paste into a message.');
A.wpLinkNew = () => {
  openSheet(
    `${sh('A new link')}<div class="sheet-b">
    <label class="f">Name it<input class="inp" id="wpLn" maxlength="40" placeholder="Reel, 2 December"><small class="muted">Only you see this.</small></label>
    <label class="f">Where you will share it<select class="inp" id="wpLc">${WP_CH.map(([k, w]) => `<option value="${k}">${esc(w)}</option>`).join('')}</select></label>
    </div><div class="sheet-f"><button class="btn" data-act="wpLinkMake" id="wpLgo">Make the link</button></div>`,
  );
};
A.wpLinkMake = async () => {
  const label = ($('#wpLn').value || '').trim().slice(0, 40);
  const ch = $('#wpLc').value;
  if (!label) return toast('Give the link a name.');
  const go = $('#wpLgo');
  go.disabled = true;
  try {
    const api = await cgApi();
    const made = await api.pageLinkAdd({
      code: linkCode(
        label,
        (WEB.links || []).map(l => l.code),
      ),
      label,
      ch,
    });
    WEB.links = [made, ...(WEB.links || [])];
    closeSheet();
    render();
    copyText(wpCodeLink(made.code), 'Link made and copied.');
  } catch (e) {
    go.disabled = false;
    toast(e && e.code === 'taken' ? 'You have a link by that name. Try another.' : cgWhy(e));
  }
};
A.wpLinkGone = async d => {
  const l = (WEB.links || []).find(x => x.code === d.code);
  if (!l) return;
  try {
    await (await cgApi()).pageLinkSet(l.id, { gone: true });
    l.gone = true;
    render();
    toast('Link retired. Anyone using it still reaches your page.', '', {
      label: 'Undo',
      act: 'wpLinkBack',
      data: { code: l.code },
    });
  } catch (e) {
    toast(cgWhy(e));
  }
};
A.wpLinkBack = async d => {
  const l = (WEB.links || []).find(x => x.code === d.code);
  if (!l) return;
  await (await cgApi()).pageLinkSet(l.id, { gone: false }).catch(() => {});
  l.gone = false;
  render();
};
A.wpQr = async d => {
  const l = (WEB.links || []).find(x => x.code === d.code);
  const link = wpCodeLink(d.code);
  if (!l || !link) return;
  const svg = await qrSvg(link, 220).catch(() => '');
  openSheet(
    `${sh('QR code')}<div class="sheet-b stack" style="align-items:center;text-align:center"><div class="bz-qr wp-qr">${svg}</div><b>${esc(l.label)}</b><span class="tiny muted ell">${esc(link.replace(/^https:\/\//, ''))}</span><p class="tiny muted">For a poster, a flyer or a screen. Visits and enquiries from it are counted under this link.</p></div>
    <div class="sheet-f"><button class="btn" data-act="wpQrSave" data-code="${esc(d.code)}">Save it as a picture</button></div>`,
  );
};
A.wpQrSave = async d => {
  const link = wpCodeLink(d.code);
  const svg = link && (await qrSvg(link, 1024).catch(() => ''));
  if (!svg) return toast('The QR code could not be made.');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  a.download = `ember-train-${CG.page.slug}-${d.code}-qr.svg`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

/* ---------- preview and publish ---------- */
A.wpPreview = async () => {
  if (!CG.page) return;
  // the window is opened in the tap itself, so a browser does not block it, then sent to the page with its key
  const w = isNative() ? null : window.open('about:blank', '_blank');
  try {
    const key = await (await cgApi()).pagePreviewKey();
    const url = `${WEB_SITE}/${CG.page.slug}?preview=${encodeURIComponent(key)}`;
    if (w) w.location.href = url;
    else window.open(url, '_blank');
  } catch (e) {
    if (w) w.close();
    toast(cgWhy(e));
  }
};
async function wpSave(patch, said) {
  const api = await cgApi();
  await api.savePage({ ...CG.page, ...patch });
  CG.page = await api.myPage();
  render();
  if (said) toast(said, 'good');
}
A.wpPublish = async d => {
  const p = CG.page;
  if (!p) return;
  if (d.to === 'published') {
    const missing = wpMissing(p);
    if (missing.length) return toast('To publish, add ' + missing.join(', ') + '.');
  }
  try {
    await wpSave(
      { state: d.to },
      d.to === 'published'
        ? WEB.pub
          ? 'Published. Your page is live.'
          : 'Published. It goes live once Ember opens public pages.'
        : 'Back to draft. Visitors no longer see it.',
    );
  } catch (e) {
    toast(cgWhy(e));
  }
};

/* ---------- the editor ---------- */
let WPE = { ord: [], plans: [], faqs: [] };
A.webOpen = () => {
  const p = CG.page;
  if (!p) return A.cgPage();
  WPE = { ord: wpOrder(p.ord), plans: cleanPlans(p.plans), faqs: cleanFaqs(p.faqs) };
  WEB.cover = undefined;
  const box = openSheet(
    `${sh('Your page on the web')}<div class="sheet-b wp-edb" id="wpEdB"><div id="wpEd" class="wp-edl">
    <p class="small muted">What visitors read at ${esc(webLink(p.slug).replace(/^https:\/\//, ''))}. Your name, photo, colour and booking link come from <button class="link" data-act="cgPage">Your page</button>.</p>
    <label class="f">Headline<input class="inp" id="wpH" maxlength="80" value="${esc(p.headline || '')}" placeholder="Strength coaching for busy parents"></label>
    <label class="f">A line under it<input class="inp" id="wpSub" maxlength="160" value="${esc(p.sub || '')}" placeholder="Online, from Galway. Twelve weeks at a time."></label>
    <div class="f"><span>Cover picture</span><div class="wp-cov" id="wpCov">${wpCoverHtml(p.cover)}</div><input type="file" id="wpCovF" accept="image/jpeg,image/png,image/webp" class="hide"><small class="muted">A wide picture across the top. Use one you took or have the rights to.</small></div>
    <div class="stack" id="wpSecs" style="gap:var(--s3)">${wpSecsHtml(p)}</div>
    <label class="f">After someone sends the form<input class="inp" id="wpThx" maxlength="200" value="${esc(p.thanks || '')}" placeholder="${esc((p.name || '').split(' ')[0] || 'I')} has your message and will be in touch."></label>
    ${FEATURES.referLink ? `<label class="f">A thank-you line for clients who pass your page on<input class="inp" id="wpRefer" maxlength="140" value="${esc(p.refer_line || '')}" placeholder="Thank you for passing my name on."><small class="muted">${esc(REFER_WORDS.lineHint)}</small></label>` : ''}
    <div class="card stack"><h3 class="small">In search results</h3>
      <button class="chk" id="wpList" data-act="cgPageOpen" aria-pressed="${p.listed !== false ? 'true' : 'false'}"><span class="tb"></span><span>Let search engines show my page</span></button>
      <label class="f">Title<input class="inp" id="wpSt" maxlength="70" value="${esc(p.seo_title || '')}" placeholder="${esc(wpSeo(p).title)}"></label>
      <label class="f">Description<textarea class="inp" id="wpSd" rows="2" maxlength="160" placeholder="${esc(wpSeo(p).desc)}">${esc(p.seo_desc || '')}</textarea><small class="muted">Left empty, they are made from your headline and the line under it.</small></label>
    </div>
    </div>${wpPvPane()}</div><div class="sheet-f row" style="gap:var(--s2)"><button class="btn ghost wp-pvt" data-act="wpPvFlip" id="wpPvT" aria-pressed="false">See the page</button><button class="btn ghost" data-act="wpEdSave" data-then="preview">Save and preview</button><button class="btn" data-act="wpEdSave" id="wpGo">Save</button></div>`,
    true,
  );
  box.parentElement.classList.add('wp-edw');
  // the picture follows every word typed, every move and every offer or question added
  box.addEventListener('input', wpPvSoon);
  box.addEventListener('click', e => {
    if (!(/** @type {HTMLElement} */ (e.target).closest('#wpPvBox'))) wpPvSoon();
  });
  wpPvSoon();
};
/* ---------- the page beside the editor (review of 15 Dec, P1): drawn here from the Worker's own drawing, so
   the coach sees it before the site is reached, and it changes as they type. Beside the editor on a computer, a
   press away on a phone; a phone's width or a computer's, scaled to fit. Nothing in it is sent or saved. */
const WPV = { w: 390, t: 0 };
const wpPvPane = () =>
  `<div class="wp-pv" id="wpPvBox"><div class="between" style="gap:var(--s2)"><b class="small">How it looks to a visitor</b><div class="seg" role="group" aria-label="Width">${[
    [390, 'Phone'],
    [1280, 'Computer'],
  ]
    .map(([w, n]) => `<button type="button" data-act="wpPvW" data-w="${w}" aria-pressed="${WPV.w === w}">${n}</button>`)
    .join(
      '',
    )}</div></div><div class="wp-pvf" id="wpPvF"><iframe id="wpPv" title="Your page as a visitor will see it" sandbox="allow-same-origin" tabindex="-1"></iframe></div><p class="tiny muted">As you type. Nobody sees it until you press Save and the page is published.</p></div>`;
/** the page as the editor holds it now: what is saved, with every typed change laid over it */
function wpPvPage() {
  const p = CG.page || {};
  const now = wpEdRead();
  const val = id => {
    const el = /** @type {HTMLInputElement} */ ($(id));
    return el ? el.value.trim() : '';
  };
  const items = (typeof WPD !== 'undefined' && WPD.items) || { magnets: [], forms: [] };
  const today = new Date().toISOString().slice(0, 10);
  return {
    ...p,
    ...now,
    headline: val('#wpH'),
    sub: val('#wpSub'),
    thanks: val('#wpThx'),
    ord: WPE.ord,
    plans: cleanPlans(WPE.plans),
    faqs: cleanFaqs(WPE.faqs),
    cover: WEB.cover !== undefined ? WEB.cover : p.cover,
    results: ((typeof WPD !== 'undefined' && WPD.results) || []).filter(r => r.state === 'yes'),
    magnets: (items.magnets || []).filter(m => m.live),
    forms: (items.forms || []).filter(f => f.live && !(f.closes && f.closes < today)),
  };
}
function wpPvSoon() {
  clearTimeout(WPV.t);
  WPV.t = setTimeout(wpPvDraw, 250);
}
function wpPvDraw() {
  const fr = /** @type {HTMLIFrameElement} */ ($('#wpPv'));
  if (!fr || !$('#wpEd')) return;
  wpPvFit();
  fr.srcdoc = pagePreview(wpPvPage(), isNative());
}
/** a phone's width or a computer's, made smaller to fit the space it has */
function wpPvFit() {
  const fr = /** @type {HTMLIFrameElement} */ ($('#wpPv')),
    box = $('#wpPvF');
  if (!fr || !box || !box.clientWidth) return;
  const k = Math.min(1, box.clientWidth / WPV.w);
  fr.style.width = WPV.w + 'px';
  fr.style.height = Math.round(box.clientHeight / k) + 'px';
  fr.style.transform = `scale(${k})`;
  fr.style.marginLeft = k < 1 ? '0' : Math.round((box.clientWidth - WPV.w) / 2) + 'px';
}
addEventListener('resize', () => $('#wpPv') && wpPvFit());
A.wpPvW = d => {
  WPV.w = Number(d.w) === 1280 ? 1280 : 390;
  for (const b of document.querySelectorAll('#wpPvBox [data-act="wpPvW"]'))
    b.setAttribute('aria-pressed', String(Number(/** @type {HTMLElement} */ (b).dataset.w) === WPV.w));
  wpPvFit();
};
/* on a phone the editor and the picture take turns */
A.wpPvFlip = () => {
  const on = !$('#wpEdB').classList.contains('pv');
  $('#wpEdB').classList.toggle('pv', on);
  $('#wpPvT').setAttribute('aria-pressed', String(on));
  $('#wpPvT').textContent = on ? 'Back to editing' : 'See the page';
  if (on) wpPvDraw();
};
/* the sections a coach can place: the written ones, and the lists (results, questions, and a team's coaches
   for a team's owner only). A list is placed here and filled elsewhere: results from the card, questions below */
const wpShown = () => WPE.ord.filter(k => k !== 'team' || (typeof tmOwner === 'function' && tmOwner()));
function wpSecsHtml(p) {
  const shown = wpShown();
  return shown
    .map((k, i) => {
      const moves = h =>
        `<span class="row" style="gap:2px"><button class="icon-btn" data-act="wpSecMove" data-k="${k}" data-d="-1" aria-label="Move ${esc(h)} up" ${i ? '' : 'disabled'}>${ic('chev-u')}</button><button class="icon-btn" data-act="wpSecMove" data-k="${k}" data-d="1" aria-label="Move ${esc(h)} down" ${i < shown.length - 1 ? '' : 'disabled'}>${ic('chev-d')}</button></span>`;
      const sec = WP_SECS.find(s => s[0] === k);
      if (!sec) {
        const [, h] = WP_LISTS.find(s => s[0] === k);
        return `<div class="wp-sec wp-list" data-k="${k}"><div class="between"><b class="small">${esc(h)}</b>${moves(h)}</div>${wpListBody(k)}</div>`;
      }
      const [, h, ph, max] = sec;
      return `<div class="wp-sec" data-k="${k}"><div class="between"><b class="small">${esc(h)}</b>${moves(h)}</div><textarea class="inp" id="wpS-${k}" rows="3" maxlength="${max}" placeholder="${esc(ph)}" aria-label="${esc(h)}">${esc(p[k] || '')}</textarea>${k === 'offers' ? wpPlansHtml() : ''}</div>`;
    })
    .join('');
}
/* what the editor holds as typed, so moving a section or adding an offer redraws without losing a word */
function wpEdRead() {
  const now = {};
  for (const [k] of WP_SECS) {
    const el = $('#wpS-' + k);
    if (el) now[k] = el.value;
  }
  WPE.plans = wpPlansRead();
  WPE.faqs = wpFaqsRead();
  return now;
}
A.wpSecMove = d => {
  const now = wpEdRead();
  const shown = wpShown(),
    moved = wpMove(shown, d.k, Number(d.d)).filter(k => shown.includes(k));
  WPE.ord = [...moved, ...WPE.ord.filter(k => !shown.includes(k))];
  $('#wpSecs').innerHTML = wpSecsHtml(now);
};
const wpCoverHtml = path =>
  path
    ? `<img src="${esc(coverSrc(path))}" alt="" loading="lazy"><span class="row" style="gap:var(--s3)"><button class="link" data-act="wpCovPick">Change</button><button class="link" data-act="wpCovX">Remove</button></span>`
    : `<button class="btn sm ghost" data-act="wpCovPick">${ic('image')} Add a cover picture</button>`;
/* a cover is made smaller here (1600 wide at most, a JPEG), and what is uploaded carries none of the photo's
   place or camera details, since only the drawn pixels are kept */
function wpCoverBlob(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file),
      im = new Image();
    im.onload = () => {
      const w = Math.min(1600, im.width),
        h = Math.round((im.height * w) / im.width),
        c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d').drawImage(im, 0, 0, w, h);
      URL.revokeObjectURL(url);
      c.toBlob(b => (b ? res(b) : rej(new Error('read'))), 'image/jpeg', 0.84);
    };
    im.onerror = () => {
      URL.revokeObjectURL(url);
      rej(new Error('read'));
    };
    im.src = url;
  });
}
A.wpCovPick = () => {
  const f = /** @type {HTMLInputElement} */ ($('#wpCovF'));
  f.onchange = async () => {
    const file = f.files && f.files[0];
    f.value = '';
    if (!file) return;
    try {
      const blob = await wpCoverBlob(file);
      if (blob.size > 2e6) throw new Error('size');
      const path = await (await cgApi()).pageCover(blob);
      WEB.cover = path;
      $('#wpCov').innerHTML = wpCoverHtml(path);
      wpPvSoon();
    } catch (e) {
      toast('That picture could not be used. Try a JPEG or a PNG under 10 MB.');
    }
  };
  f.click();
};
A.wpCovX = () => {
  WEB.cover = '';
  $('#wpCov').innerHTML = wpCoverHtml('');
};
A.wpEdSave = async d => {
  const p = CG.page;
  const patch = {
    headline: $('#wpH').value.trim(),
    sub: $('#wpSub').value.trim(),
    thanks: $('#wpThx').value.trim(),
    seo_title: $('#wpSt').value.trim(),
    seo_desc: $('#wpSd').value.trim(),
    listed: $('#wpList').getAttribute('aria-pressed') === 'true',
    ord: WPE.ord,
  };
  if ($('#wpRefer')) patch.refer_line = $('#wpRefer').value.trim();
  for (const [k] of WP_SECS) patch[k] = $('#wpS-' + k).value.trim();
  wpEdRead();
  patch.plans = cleanPlans(WPE.plans).map((o, i) =>
    // inside the phone apps the "from" figure is neither shown nor asked for, so the saved one is kept
    isNative() ? { ...o, from: cleanPlans(p.plans)[i] ? cleanPlans(p.plans)[i].from : '' } : o,
  );
  patch.faqs = cleanFaqs(WPE.faqs);
  const old = p.cover || '';
  if (WEB.cover !== undefined) patch.cover = WEB.cover;
  const go = $('#wpGo');
  go.disabled = true;
  try {
    await wpSave(patch);
    if (WEB.cover !== undefined && old && old !== WEB.cover) (await cgApi()).pageCoverDrop(old);
    closeSheet();
    toast('Saved.', 'good');
    if (d.then === 'preview') A.wpPreview();
  } catch (e) {
    go.disabled = false;
    toast(cgWhy(e));
  }
};

/* ---------- the owner's switch (Settings, Account; admins only) ---------- */
const wpAdminRow = () =>
  coachingOn() && WEB.admin
    ? stLink('wpPublic', 'Public coach pages', 'Coaches’ pages at embertrain.com', WEB.pub ? 'On' : 'Off', '')
    : (coachingOn() && !WEB.asked && setTimeout(() => wpLoad(), 0), '');
A.wpPublic = () => {
  if (!WEB.admin) return;
  openSheet(
    `${sh('Public coach pages')}<div class="sheet-b stack"><p class="small">${
      WEB.pub
        ? 'On. Every published coach page can be read at embertrain.com, and its form makes a lead in the coach’s Sales.'
        : 'Off. Coaches can build and preview their pages, but nobody else sees them and no form sends.'
    }</p><p class="tiny muted">Turn this on once the form’s wording and the privacy notice’s paragraph on enquiries are approved.</p></div>
    <div class="sheet-f"><button class="btn ${WEB.pub ? 'ghost' : ''}" data-act="wpPublicSet" data-on="${WEB.pub ? '' : '1'}">${WEB.pub ? 'Turn off' : 'Turn on'}</button></div>`,
  );
};
A.wpPublicSet = async d => {
  try {
    WEB.pub = !!(await (await cgApi()).pagesPublicSet(!!d.on));
    closeSheet();
    render();
    toast(WEB.pub ? 'Public coach pages are on.' : 'Public coach pages are off.');
  } catch (e) {
    toast(cgWhy(e));
  }
};
