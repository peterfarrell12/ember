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
    ${
      wpLive()
        ? `<div class="bz-link"><span class="ell small">${esc(link.replace(/^https:\/\//, ''))}</span><button class="btn sm ghost" data-act="wpCopy">${ic('copy')} Copy</button><button class="btn sm ghost" data-act="wpPreview">${ic('screen')} Preview</button></div>`
        : `<p class="small muted" id="wpShut">${esc(wpShut())}</p><button class="btn sm ghost" data-act="wpPreview" style="align-self:flex-start">${ic('screen')} Preview</button>`
    }
    <div class="row wrap" style="gap:var(--s2)"><button class="btn sm ${pub ? 'ghost' : 'ember'}" data-act="webOpen">${ic('edit')} ${p.headline ? 'Edit the page' : 'Build the page'}</button>${
      pub
        ? `<button class="btn sm ghost" data-act="wpPublish" data-to="draft">Back to draft</button>`
        : `<button class="btn sm ${missing.length ? 'ghost' : ''}" data-act="wpPublish" data-to="published">Publish</button>`
    }${wpLive() ? `<button class="btn sm ghost" data-act="wpPics">${ic('image')} Pictures to share</button>` : ''}</div>
    ${!pub && missing.length ? `<p class="tiny muted">To publish, add ${esc(missing.join(', '))}.</p>` : ''}
    ${typeof wpBookLine === 'function' ? wpBookLine() : ''}
    <div class="bz-figs"><div><b class="tn">${f.total.v}</b><span class="tiny muted">Visits in ${WEB.days} days</span></div><div><b class="tn">${f.total.l}</b><span class="tiny muted">Enquiries from the page</span></div></div>
    <p class="tiny muted">Visits are counted, not people: the same person coming back counts again.</p>
    ${typeof mhOn === 'function' && mhOn() ? `<button class="link" data-act="mhGo" data-v="links" id="wpToLinks" style="align-self:flex-start">Links and sources: which place brings people</button>` : wpLinksHtml(f)}
  </section>${wpDeepHtml()}`;
}

/* ---------- links and sources ---------- */
function wpLinksHtml(f) {
  if (WEB.links === null) return `<p class="tiny muted">Reading your links</p>`;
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
/**
 * Why the page's address on the web does not open yet, or '' once it does. Until then no web link, QR code or
 * picture with one is handed out at all (the owner, 17 December 2026: "as a user I would think its already
 * published"), so a coach never shares an address that says "not found".
 */
const wpShut = () =>
  !CG.page || wpLive()
    ? ''
    : CG.page.state !== 'published'
      ? 'Your page is still a draft, so it has no link to share yet. Publish it first; Preview shows it now.'
      : WEB.pub === undefined
        ? 'Checking whether your page is open yet.'
        : 'Your page is published and not open yet, so its link would say “not found”. It appears the moment your page opens.';
/** true when the link can go; otherwise says why and hands nothing out */
const wpShareOk = () => {
  const why = wpShut();
  if (why) toast(why);
  return !why;
};
A.wpCopy = () => CG.page && wpShareOk() && copyText(webLink(CG.page.slug), 'Link copied.');
A.wpLinkCopy = d => wpShareOk() && copyText(wpCodeLink(d.code), 'Link copied.');
/** the address alone, for pasting into a direct message */
A.wpLinkMsg = d =>
  CG.page && wpShareOk() && copyText(msgLink(CG.page.slug, d.code), 'Copied, ready to paste into a message.');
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
  if (!wpShareOk()) return;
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
  if (!wpShareOk()) return;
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
  await api.savePage({ ...((await api.myPage()) || CG.page), ...patch });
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

/* ---------- the editor ----------
   A page of cards (Marketing round 2, B6: `wpEdCards`): the headline and cover, then each section in the page's
   own order, then the thank-you line and the search words. A card is one line saying what it holds until it is
   opened, in place. It saves as the coach types (the engine in 08vw-autosave.js, builder `page`): a page still a
   draft is written as they work; a published page is kept as a draft in the coach's own account and reaches
   visitors only on Publish changes. The device-only tests keep one Save button. */
let WPE = { id: 'page', on: false, ord: [], plans: [], faqs: [], v: {}, open: {} };
const WP_FIELDS = [
  ['headline', '#wpH'],
  ['sub', '#wpSub'],
  ['thanks', '#wpThx'],
  ['seo_title', '#wpSt'],
  ['seo_desc', '#wpSd'],
  ['refer_line', '#wpRefer'],
];
const wpEdLive = () => !!CG.page && CG.page.state === 'published';
/* the screen into what the editor holds */
function wpKeep() {
  if (!$('#wpEd')) return;
  for (const [k, id] of WP_FIELDS) if ($(id)) WPE.v[k] = /** @type {HTMLInputElement} */ ($(id)).value;
  if ($('#wpList')) WPE.v.listed = $('#wpList').getAttribute('aria-pressed') === 'true';
  Object.assign(WPE.v, wpEdRead());
  if (WEB.cover !== undefined) WPE.v.cover = WEB.cover;
  // on My page (08vz-mktpage.js) the name, colour and booking link are blocks of the same editor
  if (WPE.inl)
    for (const [k, id] of [
      ['name', '#pgName'],
      ['brand', '#pgBrand'],
      ['book', '#mqBook'],
    ])
      if ($(id)) WPE.v[k] = /** @type {HTMLInputElement} */ ($(id)).value;
  if (WPE.inl && $('#mqLook')) WPE.look = /** @type {HTMLDetailsElement} */ ($('#mqLook')).open;
}
/* what the editor holds, as it is saved */
function wpPatch() {
  const p = CG.page || {},
    v = WPE.v,
    t = k => String(v[k] || '').trim();
  const out = {
    headline: t('headline'),
    sub: t('sub'),
    thanks: t('thanks'),
    seo_title: t('seo_title'),
    seo_desc: t('seo_desc'),
    listed: v.listed !== false,
    ord: WPE.ord,
  };
  if (FEATURES.referLink) out.refer_line = t('refer_line');
  for (const [k] of WP_SECS) out[k] = t(k);
  out.plans = cleanPlans(WPE.plans).map((o, i) =>
    // inside the phone apps the "from" figure is neither shown nor asked for, so the saved one is kept
    isNative() ? { ...o, from: cleanPlans(p.plans)[i] ? cleanPlans(p.plans)[i].from : '' } : o,
  );
  out.faqs = cleanFaqs(WPE.faqs);
  out.cover = v.cover || '';
  out.look = WP_LOOKS.some(l => l[0] === v.look) ? v.look : 'clean';
  out.peek = v.peek !== false;
  if (WPE.inl) {
    out.name = t('name') || p.name || '';
    out.photo = photoOk(v.photo) ? v.photo : '';
    out.brand = v.brand || p.brand || '';
    out.book = bookUrl(v.book) ?? (p.book || '');
    out.hid = v.hid || [];
  }
  return out;
}
/** a booking link as it was meant: `calendly.com/ann` has https:// put before it; null when it is no web address.
 *  @param {unknown} x */
function bookUrl(x) {
  const t = String(x || '').trim(),
    u = !t || /^https:\/\//i.test(t) ? t : 'https://' + t.replace(/^http:\/\//i, '');
  return !u || /^https:\/\/[^\s<>"'/]+\.[^\s<>"']{2,280}$/i.test(u) ? u : null;
}
/* What was changed, and nothing else. `WPE.base` is the page as the editor opened on it, so a save never puts back
   what another device, or another screen, has changed since. */
const wpDiff = (now, base) =>
  Object.fromEntries(
    Object.entries(now).filter(([k, v]) => k !== '_b' && (!base || JSON.stringify(v) !== JSON.stringify(base[k]))),
  );
const wpDirty = () => Object.keys(wpDiff(wpPatch(), WPE.base)).length > 0;
/* a draft of a published page's changes, laid over the page as it is now: only what the coach had changed */
function wpRebase() {
  const key = asKey('page', 'me'),
    d = AS_DRAFTS && AS_DRAFTS[key];
  if (!d) return;
  try {
    const was = JSON.parse(d.snap),
      ch = wpDiff(was, was._b);
    if (Object.keys(wpDiff({ ...WPE.base, ...ch }, WPE.base)).length)
      d.snap = JSON.stringify({ ...WPE.base, ...ch, _b: WPE.base });
    else asDraftDrop(key);
  } catch (e) {
    asDraftDrop(key);
  }
}
/* a draft kept in the coach's account, laid back into the editor */
function wpTake(d) {
  for (const k of Object.keys(d)) if (!['ord', 'plans', 'faqs', '_b'].includes(k)) WPE.v[k] = d[k];
  if (Array.isArray(d.ord)) WPE.ord = wpOrder(d.ord);
  if (Array.isArray(d.plans)) WPE.plans = cleanPlans(d.plans);
  if (Array.isArray(d.faqs)) WPE.faqs = cleanFaqs(d.faqs);
  if ((d.cover || '') !== ((CG.page || {}).cover || '')) WEB.cover = d.cover || '';
}
/* the page's record written as the coach works: no toast, and the page behind the sheet is drawn on closing */
async function wpWrite(patch) {
  const ed = WPE,
    ch = wpDiff(patch, ed.base);
  if (!Object.keys(ch).length) return;
  const api = await cgApi(),
    was = (await api.myPage()) || CG.page || {},
    old = was.cover || '';
  await api.savePage({ ...was, ...ch });
  CG.page = { ...was, ...ch };
  CG.page.cover = CG.page.cover || null;
  ed.base = { ...ed.base, ...ch };
  if (old && old !== (CG.page.cover || '')) api.pageCoverDrop(old);
  if (['name', 'photo', 'brand'].some(k => ch[k] !== undefined && (was[k] || '') !== (ch[k] || '')))
    mqTellClients(CG.page);
}
/* one line under a card's name: what it holds now */
function wpCardSum(k) {
  const v = WPE.v,
    cut = t => {
      const x = String(t || '')
        .replace(/\s+/g, ' ')
        .trim();
      return x.length > 70 ? x.slice(0, 69).trimEnd() + '…' : x;
    },
    n = (c, one, many) => `${c} ${c === 1 ? one : many}`;
  const own = WPE.inl ? mqSum(k) : undefined;
  if (own !== undefined) return cut(own);
  if (k === 'head') return cut(v.headline) || 'No headline yet';
  if (k === 'thanks') return cut(v.thanks) || 'Ember’s own line';
  if (k === 'look')
    return `${(WP_LOOKS.find(l => l[0] === v.look) || WP_LOOKS[0])[1]}${v.peek === false ? '' : ' · shows the app'}`;
  if (k === 'seo')
    return v.listed === false ? 'Hidden from search engines' : cut(v.seo_title) || 'Made from your headline';
  if (k === 'faqs') {
    const c = cleanFaqs(WPE.faqs).filter(f => f.a).length;
    return c ? n(c, 'question answered', 'questions answered') : 'No questions yet';
  }
  if (k === 'results') {
    const c = ((typeof WPD !== 'undefined' && WPD.results) || []).filter(r => r.state === 'yes').length;
    return c ? n(c, 'result', 'results') : 'None yet';
  }
  if (k === 'team') return 'The coaches who chose to be on your page';
  const offers = k === 'offers' ? cleanPlans(WPE.plans).length : 0;
  return (
    [cut(v[k]), offers ? n(offers, 'offer', 'offers') : ''].filter(Boolean).join(' · ') || 'Empty, so not on your page'
  );
}
function wpSums() {
  wpKeep();
  for (const el of document.querySelectorAll('#wpEd .wp-card')) {
    const k = /** @type {HTMLElement} */ (el).dataset.c,
      to = el.querySelector('.wp-card-s');
    if (to) to.textContent = wpCardSum(k);
  }
}
/** one card: its name and what it holds, opened in place. @param {string} k @param {string} h @param {string} body
 *  @param {string} [extra] buttons beside the name @param {string} [cls] */
function wpCardHtml(k, h, body, extra, cls) {
  const open = !!WPE.open[k],
    from = WPE.from && WPE.from[k === 'head' ? 'headline' : k];
  const fromW = from ? (PAGE_FROM.find(f => f[0] === from) || ['', ''])[1] : '';
  return `<div class="wp-card ${cls || ''}" data-c="${k}" ${cls ? `data-k="${k}"` : ''} data-open="${open ? 1 : 0}"><div class="wp-card-h" ${cls ? 'draggable="true"' : ''}><button class="wp-card-t" type="button" data-act="wpCard" data-c="${k}" aria-expanded="${open}" aria-controls="wpC-${k}"><b>${esc(h)}${fromW ? ` <span class="pill sm wp-from" data-from="${esc(from)}">${esc(fromW)}</span>` : ''}</b><span class="tiny muted wp-card-s">${esc(wpCardSum(k))}</span></button>${extra || ''}<span class="wp-card-ch" aria-hidden="true">${ic('chev-d')}</span></div><div class="wp-card-b stack" id="wpC-${k}" ${open ? '' : 'hidden'}>${body}</div></div>`;
}
A.wpCard = d => {
  const el = document.querySelector(`#wpEd .wp-card[data-c="${d.c}"]`);
  if (!el) return;
  const open = !WPE.open[d.c];
  WPE.open[d.c] = open;
  /** @type {HTMLElement} */ (el).dataset.open = open ? '1' : '0';
  el.querySelector('.wp-card-t').setAttribute('aria-expanded', String(open));
  /** @type {HTMLElement} */ (el.querySelector('.wp-card-b')).hidden = !open;
  if (open) {
    const f = el.querySelector('.wp-card-b input, .wp-card-b textarea');
    if (f && coDesk()) /** @type {HTMLElement} */ (f).focus();
  } else wpSums();
};
function wpEdCards() {
  const p = CG.page,
    v = WPE.v,
    live = wpEdLive();
  return `<div id="wpEd" class="wp-edl">
    <div class="between wp-ed-top"><p class="small muted">What visitors read at ${esc(webLink(p.slug).replace(/^https:\/\//, ''))}. Your name, photo, colour and booking link come from <button class="link" data-act="cgPage">Your page</button>.</p>${asStatusHtml('page')}</div>
    ${WPE.ai ? `<div class="banner" id="wpEdAi">${ic('spark')}<span><b>Drafted by Ember AI · not saved.</b> Each part says where it came from. Read it through, change anything that is not how you would say it, then Save.${WPE.dropped && WPE.dropped.length ? ` Left out: ${esc(WPE.dropped.join(', '))}.` : ''}${WPE.missed && WPE.missed.length ? ` Still to add: ${esc(WPE.missed.join('; '))}.` : ''}</span></div>` : ''}
    ${asFor('page') && live ? `<p class="tiny muted" id="wpEdLive">Your page is published. What you change here is kept as a draft, and visitors see it when you press Publish changes.</p>` : ''}
    ${wpCardHtml(
      'head',
      'Headline and cover',
      `<label class="f">Headline<input class="inp" id="wpH" maxlength="80" value="${esc(v.headline || '')}" placeholder="Strength coaching for busy parents"></label>
    <label class="f">A line under it<input class="inp" id="wpSub" maxlength="160" value="${esc(v.sub || '')}" placeholder="Online, from Galway. Twelve weeks at a time."></label>
    <div class="f"><span>Cover picture</span><div class="wp-cov" id="wpCov">${wpCoverHtml(v.cover)}</div><input type="file" id="wpCovF" accept="image/jpeg,image/png,image/webp" class="hide"><small class="muted">A wide picture across the top. Use one you took or have the rights to.</small></div>`,
    )}
    ${wpCardHtml('look', 'How it looks', wpLookBody(v))}
    <div class="stack" id="wpSecs" style="gap:var(--s2)">${wpSecsHtml(v)}</div>
    ${wpCardHtml(
      'thanks',
      'After someone sends the form',
      `<label class="f">What they read<input class="inp" id="wpThx" maxlength="200" value="${esc(v.thanks || '')}" placeholder="${esc((p.name || '').split(' ')[0] || 'I')} has your message and will be in touch."></label>
    ${FEATURES.referLink ? `<label class="f">A thank-you line for clients who pass your page on<input class="inp" id="wpRefer" maxlength="140" value="${esc(v.refer_line || '')}" placeholder="Thank you for passing my name on."><small class="muted">${esc(REFER_WORDS.lineHint)}</small></label>` : ''}`,
    )}
    ${wpCardHtml(
      'seo',
      'In search results',
      `<button class="chk" id="wpList" data-act="cgPageOpen" aria-pressed="${v.listed !== false ? 'true' : 'false'}"><span class="tb"></span><span>Let search engines show my page</span></button>
      <label class="f">Title<input class="inp" id="wpSt" maxlength="70" value="${esc(v.seo_title || '')}" placeholder="${esc(wpSeo(p).title)}"></label>
      <label class="f">Description<textarea class="inp" id="wpSd" rows="2" maxlength="160" placeholder="${esc(wpSeo(p).desc)}">${esc(v.seo_desc || '')}</textarea><small class="muted">Left empty, they are made from your headline and the line under it.</small></label>`,
    )}
    </div>`;
}
function wpEdFoot() {
  const auto = asFor('page'),
    live = wpEdLive(),
    draft = auto && live && AV.st === 'draft';
  return `<button class="btn ghost wp-pvt" data-act="wpPvFlip" id="wpPvT" aria-pressed="false">See the page</button>${
    !auto
      ? `<button class="btn ghost" data-act="wpEdSave" data-then="preview">Save and preview</button><button class="btn" data-act="wpEdSave" id="wpGo">Save</button>`
      : live
        ? `<button class="btn ghost" data-act="wpEdDiscard" id="asUpd" ${draft ? '' : 'hidden'}>Discard changes</button><button class="btn" data-act="wpEdSave" id="wpGo">Publish changes</button>`
        : `<button class="btn ghost" data-act="wpEdSave" data-then="preview">Preview</button><button class="btn" data-act="wpEdSave" id="wpGo">Done</button>`
  }`;
}
/* the editor opens on the page as it is saved, with any draft of the coach's own, or Ember AI's, laid over it */
function wpEdStart(draft) {
  const p = CG.page;
  WEB.cover = undefined;
  WPE = {
    id: 'page',
    on: true,
    ord: wpOrder(p.ord),
    plans: cleanPlans(p.plans),
    faqs: cleanFaqs(p.faqs),
    v: { ...p },
    open: { head: 1 },
    inl: mnOn(), // on My page, or in a sheet of its own
  };
  WPE.base = wpPatch();
  if (asOn() && wpEdLive()) wpRebase();
  // a published page with changes waiting: the coach's own draft is what opens
  if (asOn() && wpEdLive()) asDraftInto('page', WPE);
  else if (asOn()) asDraftDrop(asKey('page', 'me'));
  // a page Ember AI drafted from where the coach is online (08vz-mkpage.js): laid in unsaved, each part marked
  if (draft && draft.page) {
    const g = draft.page;
    for (const k of ['headline', 'sub', 'about', 'who', 'offers', 'how']) if (g[k]) WPE.v[k] = g[k];
    if (Array.isArray(g.plans) && g.plans.length) WPE.plans = cleanPlans(g.plans);
    if (Array.isArray(g.faqs) && g.faqs.length) WPE.faqs = cleanFaqs(g.faqs);
    WPE.ai = true;
    WPE.from = draft.from || {};
    WPE.dropped = draft.dropped || [];
    WPE.missed = draft.missed || [];
    WPE.open = { head: 1 };
  }
}
/* the editor's own listeners, on its sheet, or once on the document for My page */
function wpEdHear(at, when = () => true) {
  // the picture follows every word typed, every move and every offer or question added
  at.addEventListener('input', () => when() && wpPvSoon());
  at.addEventListener('click', e => {
    if (when() && !(/** @type {HTMLElement} */ (e.target).closest('#wpPvBox'))) wpPvSoon();
  });
  // on a computer a section is dragged by its heading; on a phone its arrows move it
  at.addEventListener('dragstart', e => {
    if (!when()) return;
    const h = /** @type {HTMLElement} */ (e.target).closest('.wp-card-h'),
      card = h && h.closest('.wp-card[data-k]');
    if (!card) return;
    WPE.drag = /** @type {HTMLElement} */ (card).dataset.k;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', WPE.drag);
  });
  at.addEventListener('dragover', e => {
    if (WPE.drag && /** @type {HTMLElement} */ (e.target).closest('#wpSecs .wp-card[data-k]')) e.preventDefault();
  });
  at.addEventListener('dragend', () => (WPE.drag = ''));
  at.addEventListener('drop', e => {
    if (!when() || !WPE.drag) return;
    const card = /** @type {HTMLElement} */ (/** @type {HTMLElement} */ (e.target).closest('#wpSecs .wp-card[data-k]')),
      k = WPE.drag;
    WPE.drag = '';
    if (!card || !k || card.dataset.k === k) return;
    e.preventDefault();
    const r = card.getBoundingClientRect();
    wpSecPlace(k, card.dataset.k, e.clientY > r.top + r.height / 2);
  });
}
A.webOpen = async (d = {}) => {
  if (!CG.page) return A.cgPage();
  if (mnOn()) return mqPgEdit(d);
  if (asOn()) await asDraftsLoad();
  wpEdStart(d && d.draft);
  const box = openSheet(
    `${sh('Your page on the web')}<div class="sheet-b wp-edb" id="wpEdB">${wpEdCards()}${wpPvPane()}</div><div class="sheet-f row" style="gap:var(--s2)" id="wpEdF">${wpEdFoot()}</div>`,
    true,
  );
  box.parentElement.classList.add('wp-edw');
  /** @type {any} */ (box.parentElement)._onClose = () => {
    // what was typed in the last moment is saved too, then the page behind is drawn as it now stands
    if (WPE.on) wpKeep();
    const done = asOn() ? asFlush() : Promise.resolve();
    done.then(() => {
      WPE.on = false;
      render();
    });
  };
  wpEdHear(box);
  wpPvSoon();
};
/* the changes waiting on a published page are put away, and the editor opens on the page as visitors see it */
A.wpEdDiscard = () => {
  asDraftDrop(asKey('page', 'me'));
  AV.n = '';
  AV.obj = null;
  const inl = WPE.inl;
  WPE.on = WPE.inl = false;
  toast('Changes put away. Your page is as it was.');
  if (inl) return render();
  closeSheet();
  A.webOpen();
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
    )}</div></div><div class="wp-pvf" id="wpPvF"><iframe id="wpPv" title="Your page as a visitor will see it" sandbox="allow-same-origin" tabindex="-1"></iframe></div><p class="tiny muted">${wpEdLive() && asFor('page') ? 'As you type. Visitors see the changes when you press Publish changes.' : 'As you type. Nobody sees it until the page is saved and published.'}</p></div>`;
/** the page as the editor holds it now: what is saved, with every typed change laid over it */
function wpPvPage() {
  const p = CG.page || {};
  wpKeep();
  const now = wpPatch();
  const items = (typeof WPD !== 'undefined' && WPD.items) || { magnets: [], forms: [] };
  const today = new Date().toISOString().slice(0, 10);
  return {
    ...p,
    ...now,
    plans: cleanPlans(WPE.plans),
    results: ((typeof WPD !== 'undefined' && WPD.results) || []).filter(r => r.state === 'yes'),
    magnets: (items.magnets || []).filter(m => m.live),
    forms: (items.forms || []).filter(f => f.live && !(f.closes && f.closes < today)),
    ...(WPE.inl ? pageHidden(WPE.v.hid) : {}),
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
  if (WPE.inl) return mqSecsHtml(p);
  const shown = wpShown();
  return shown
    .map((k, i) => {
      const moves = h =>
        `<span class="row wp-mv" style="gap:2px"><button class="icon-btn" data-act="wpSecMove" data-k="${k}" data-d="-1" aria-label="Move ${esc(h)} up" ${i ? '' : 'disabled'}>${ic('chev-u')}</button><button class="icon-btn" data-act="wpSecMove" data-k="${k}" data-d="1" aria-label="Move ${esc(h)} down" ${i < shown.length - 1 ? '' : 'disabled'}>${ic('chev-d')}</button></span>`;
      const sec = WP_SECS.find(s => s[0] === k);
      if (!sec) {
        const [, h] = WP_LISTS.find(s => s[0] === k);
        return wpCardHtml(k, h, wpListBody(k), moves(h), 'wp-sec wp-list');
      }
      const [, h, ph, max] = sec;
      return wpCardHtml(
        k,
        h,
        `<textarea class="inp" id="wpS-${k}" rows="3" maxlength="${max}" placeholder="${esc(ph)}" aria-label="${esc(h)}">${esc(p[k] || '')}</textarea>${wpRwHtml(k)}${k === 'offers' ? wpPlansHtml() : ''}`,
        moves(h),
        'wp-sec',
      );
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
function wpSecsPut(moved) {
  const shown = wpShown();
  WPE.ord = [...moved.filter(k => shown.includes(k)), ...WPE.ord.filter(k => !shown.includes(k))];
  $('#wpSecs').innerHTML = wpSecsHtml(WPE.v);
}
A.wpSecMove = d => {
  wpKeep();
  wpSecsPut(wpMove(wpShown(), d.k, Number(d.d)));
};
/* a section dropped on another: it lands before or after it */
function wpSecPlace(k, at, after) {
  wpKeep();
  const rest = wpShown().filter(x => x !== k),
    i = rest.indexOf(at);
  if (i < 0) return;
  rest.splice(i + (after ? 1 : 0), 0, k);
  wpSecsPut(rest);
  wpPvSoon();
}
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
/* Done on a draft, Publish changes on a published page, Save without an account: the page's record is written
   with what the editor holds, and any draft of it in the coach's account is put away */
A.wpEdSave = async d => {
  wpKeep();
  const patch = wpPatch(),
    live = wpEdLive(),
    auto = asFor('page');
  const go = $('#wpGo');
  go.disabled = true;
  try {
    if (auto) {
      clearTimeout(AV.t);
      for (let i = 0; i < 20 && AV.busy; i++) await new Promise(r => setTimeout(r, 100));
    }
    await wpWrite(patch);
    CG.page = await (await cgApi()).myPage();
    WPE.ai = false;
    WPE.from = null;
    if (auto) {
      asDraftDrop(asKey('page', 'me'));
      AV.last = JSON.stringify(patch);
      AV.st = 'saved';
    }
    if (WPE.inl) render();
    else closeSheet();
    toast(auto && live ? 'Published. Visitors see the changes.' : 'Saved.', 'good');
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

/* ---------- the look, the app's example screens, and Ember AI rewriting one section (the Marketing rethink) ---------- */
const WP_LOOKS = [
  ['clean', 'Clean', 'Your colour as a line along the top'],
  ['bold', 'Bold', 'Your colour across the whole top'],
  ['photo', 'Photo-led', 'Your cover picture, full width, with your words over it'],
];
function wpLookBody(v) {
  const look = WP_LOOKS.some(l => l[0] === v.look) ? v.look : 'clean';
  return `<div class="wp-looks" role="radiogroup" aria-label="How your page looks">${WP_LOOKS.map(
    ([k, n, line]) =>
      `<button type="button" class="wp-look" role="radio" data-act="wpLook" data-k="${k}" aria-checked="${look === k}"><span class="wp-look-i wp-look-${k}" aria-hidden="true"><i></i><b></b><b></b></span><b class="small">${n}</b><span class="tiny muted">${esc(line)}</span></button>`,
  ).join(
    '',
  )}</div>${look === 'photo' && !(WEB.cover !== undefined ? WEB.cover : v.cover) ? '<p class="tiny muted">Photo-led needs a cover picture: add one under Headline and cover. Until then it looks Clean.</p>' : ''}
  <button class="chk" id="wpPeek" data-act="wpPeek" aria-pressed="${v.peek === false ? 'false' : 'true'}"><span class="tb"></span><span>Show the app clients would use</span></button>
  <p class="tiny muted">Three example screens of Ember (a session, a check-in, a message), each marked Example. No real client is in them.</p>`;
}
A.wpLook = d => {
  wpKeep();
  WPE.v.look = d.k;
  const b = $('#wpC-look');
  if (b) b.innerHTML = wpLookBody(WPE.v);
  wpSums();
  wpPvSoon();
  asPoke();
};
A.wpPeek = (d, el) => {
  wpKeep();
  WPE.v.peek = el.getAttribute('aria-pressed') !== 'true';
  el.setAttribute('aria-pressed', String(WPE.v.peek));
  wpSums();
  wpPvSoon();
  asPoke();
};
/** Under a written section: Ember AI rewrites it, on a press, shown before it replaces anything */
const wpRwHtml = k =>
  !DEMO && guided()
    ? `<div class="row wrap wp-rw" id="wpRw-${k}" style="gap:var(--s1)"><span class="tiny muted">${ic('spark')} Ember AI:</span>${REWRITE_HOW.map(
        ([h, w]) =>
          `<button type="button" class="btn xs ghost" data-act="wpRw" data-k="${k}" data-how="${h}">${w}</button>`,
      ).join('')}</div>`
    : '';
A.wpRw = async d => {
  wpKeep();
  const el = /** @type {HTMLTextAreaElement} */ ($('#wpS-' + d.k)),
    box = $('#wpRw-' + d.k);
  const text = String(WPE.v[d.k] || '').trim();
  if (!el || !box) return;
  if (text.length < 20) return toast('Write a line or two first, then Ember AI can rework it.');
  const sec = WP_SECS.find(s => s[0] === d.k),
    max = sec ? sec[3] : 800;
  box.innerHTML = `<span class="tiny muted">${ic('spark')} Rewriting…</span>`;
  try {
    const raw = await AI.sample.json(
      [
        'page_rewrite',
        {
          how: d.how,
          part: sec ? sec[1] : d.k,
          max: String(max),
          avoid: typeof mcAvoid === 'function' ? mcAvoid() : 'none',
          text,
        },
      ],
      { cache: false },
    );
    const ok = pageRewriteCheck(raw, max);
    if (!ok || !ok.text) throw { code: 'nothing' };
    box.outerHTML = `<div class="wp-rw-new stack" id="wpRw-${d.k}" style="gap:var(--s2)"><span class="tiny muted">${ic('spark')} Drafted by Ember AI · not used yet</span><p class="small wp-rw-t">${esc(ok.text)}</p>${ok.dropped.length ? `<p class="tiny muted">Left out: ${esc(ok.dropped.join(', '))}.</p>` : ''}<div class="row" style="gap:var(--s2)"><button type="button" class="btn sm" data-act="wpRwKeep" data-k="${d.k}">Use this</button><button type="button" class="btn sm ghost" data-act="wpRwNo" data-k="${d.k}">Keep mine</button></div></div>`;
    WPE.rw = { ...(WPE.rw || {}), [d.k]: ok.text };
  } catch (e) {
    box.outerHTML = wpRwHtml(d.k);
    toast(e && e.code === 'nothing' ? 'Ember AI could not rework that. Try another way.' : aiError(e));
  }
};
A.wpRwKeep = d => {
  const t = WPE.rw && WPE.rw[d.k],
    el = /** @type {HTMLTextAreaElement} */ ($('#wpS-' + d.k));
  if (!t || !el) return;
  el.value = t;
  WPE.v[d.k] = t;
  const box = $('#wpRw-' + d.k);
  if (box) box.outerHTML = wpRwHtml(d.k);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  wpSums();
};
A.wpRwNo = d => {
  const box = $('#wpRw-' + d.k);
  if (box) box.outerHTML = wpRwHtml(d.k);
};
