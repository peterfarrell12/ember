/* ================= one Business page (Plan 16 of the 7 December walkthrough) =================
   What used to be five sheets in the side bar is one page with three parts, in the order a coach grows:
   1. Your page: what a visitor sees, the link to hand out, a QR code for a gym wall or a story, and whether
      it is taking applications. Edit still opens the page's editor (A.cgPage in 08l-coaching.js).
   2. Enquiries: one board from Applied, to Talking, to Invited, to Became a client, with the days to get back
      to someone first and where each came from. The rules are in business.js (enquiryBoard).
   3. Money, on the web only and never inside the phone apps: who is paying, this month's income, failed
      payments, packs running low and agreements not yet signed, each opening the client.
   Nothing here sells anything or adds a price or a payment link: paying stays in 08o-pay.js, on the web. A
   lead is the coach's own note and is never sent to anyone; an application is what the person sent from the
   page. Moving someone to Invited makes the invitation exactly as before (cgInvite, coach_application_answer).
   Tab `biz`; on a phone it is a Home shortcut, on a computer one side bar entry. */
const BZ = { qr: '', qrFor: '', payAsked: false, lost: false };

// once the page is live on the web, its link is the web address; until then the in-app one
const bzLink = () => (CG.page && CG.page.slug ? (wpLive() ? webLink(CG.page.slug) : cgPageLink(CG.page.slug)) : '');
// the QR code's link is marked, so an application made from it says it came from the QR code
const bzQrLink = () => (!bzLink() ? '' : wpLive() ? webLink(CG.page.slug, 'qr') : bzLink() + '&from=qr');
const bzSrcWords = s => (LEAD_FROM.find(x => x[0] === s) || [])[1] || '';
const bzBoard = () =>
  enquiryBoard({
    leads: CO.leads || [],
    apps: coachingOn() ? CG.inbox || [] : [],
    links: coachingOn() ? CG.clients || [] : [],
    today: today(),
  });
/* for the side bar's count: new applications and leads whose day has come */
const bzWaiting = () =>
  typeof slOn === 'function' && slOn()
    ? slWaiting()
    : (coachingOn() ? (CG.inbox || []).filter(a => a.status === 'new').length : 0) + leadsDue().length;
const bzClientOfLink = id => id && clientList().find(c => c.link === id);
const bzClientOfCode = code => {
  const l = code && (CG.clients || []).find(x => x.code === code);
  return l ? bzClientOfLink(l.id) : null;
};

/* what the page, Marketing and Money ask for once a visit: Stripe's answer and the QR code */
function bzPrep() {
  // the money part needs Stripe's answer; ask once a visit, then draw again
  if (!BZ.payAsked && payHere() && !isNative() && !DEMO) {
    BZ.payAsked = true;
    payRefresh().then(() => ['biz', 'money'].includes(S.tab) && !sheets.length && render());
  }
  if (bzQrLink() && BZ.qrFor !== bzQrLink())
    setTimeout(async () => {
      const link = bzQrLink();
      try {
        BZ.qr = await qrSvg(link, 168);
        BZ.qrFor = link;
        const at = $('#bzQr');
        if (at) at.innerHTML = BZ.qr;
      } catch (e) {}
    }, 0);
}

function bzPage() {
  // with an account this tab is Sales (08vz-sales.js); the device-only tests keep the Business page
  if (typeof slOn === 'function' && slOn()) return slPage();
  const desk = coDesk();
  bzPrep();
  const head = desk
    ? cdHead(
        guided() ? 'Sales' : 'Business',
        guided()
          ? 'The people asking about coaching, from first contact to client'
          : 'Your page, the people asking about coaching, and money',
        `<button class="btn sm ember" data-act="leadEdit">${ic('plus')} Add someone</button>`,
      )
    : `<div class="between"><h2 class="sec-h pg-t">${guided() ? 'Sales' : 'Business'}</h2><button class="btn sm ghost" data-act="leadEdit">${ic('plus')} Add someone</button></div>`;
  // with an account Your page is under Marketing and Money is a page of its own (08vz-areas.js)
  if (guided()) return `<div class="bz ${desk ? 'bz-desk' : ''}">${head}${bzEnquiries()}</div>`;
  return `<div class="bz ${desk ? 'bz-desk' : ''}">${head}${bzPageCard()}${bzEnquiries()}${isNative() ? '' : bzMoney()}</div>`;
}

/* ---------- 1. your page ---------- */
function bzPreview(p) {
  const part = (h, t) =>
    t
      ? `<div class="bz-pv-s"><b>${h}</b><p>${esc(t.length > 220 ? t.slice(0, 217).trimEnd() + '...' : t)}</p></div>`
      : '';
  return `<div class="bz-pv" aria-label="Your page as a visitor sees it"><div class="bz-pv-top">${photoOk(p.photo) ? `<img class="av ph lg" src="${p.photo}" alt="">` : `<span class="av lg">${esc(initials(p.name || 'You'))}</span>`}<b class="bz-pv-n">${esc(p.name)}</b></div>${part('About', p.about)}${part('What they offer', p.offers)}${part('How it works', p.how)}${p.book ? `<span class="bz-pv-b">${ic('clock')} Book a first call</span>` : ''}${p.open === false ? `<span class="bz-pv-shut">${ic('lock')} Not taking applications at the moment</span>` : `<span class="btn sm ember bz-pv-go" aria-hidden="true">Apply</span>`}</div>`;
}
function bzPageCard() {
  if (!coachingOn())
    return `<section class="card stack" id="bzPage" data-tour="biz.page"><h2>Your page</h2><p class="small muted">A page people can apply from comes with a coach account. Until then, keep the people asking about coaching ${guided() ? 'under Sales' : 'below'}.</p></section>`;
  const p = CG.page;
  if (!p || !p.slug)
    return `<section class="card stack" id="bzPage" data-tour="biz.page"><h2>Your page</h2><p class="small">A short page people reach from a link in your bio, a story or a QR code on the gym wall. They read it and apply, and you choose who to take on.</p><button class="btn ember" data-act="cgPage" style="align-self:flex-start">${ic('flag')} Set up your page</button></section>`;
  const n30 = appsSince(CG.inbox || [], Date.now(), 30);
  return `<section class="card bz-page" id="bzPage" data-tour="biz.page">
    <div class="bz-pv-w">${bzPreview(p)}<p class="tiny muted">As a visitor sees it, shortened.</p></div>
    <div class="stack bz-page-r">
      <div class="between"><h2>Your page</h2><button class="btn sm ghost" data-act="cgPage">${ic('edit')} Edit</button></div>
      <div class="bz-link"><span class="ell small" id="bzLink">${esc(bzLink().replace(/^https?:\/\//, ''))}</span><button class="btn sm ghost" data-act="cgPageCopy">${ic('copy')} Copy</button>${navigator.share ? `<button class="btn sm ghost" data-act="csShareGo">${ic('send')} Share</button>` : ''}</div>
      <button class="chk" id="bzOpen" data-act="bzOpen" aria-pressed="${p.open !== false ? 'true' : 'false'}"><span class="tb"></span><span>Taking applications</span></button>
      <div class="bz-figs"><div><b class="tn">${n30}</b><span class="tiny muted">Applied in the last 30 days</span></div><div><b class="tn">${(CG.inbox || []).filter(a => a.status === 'new').length}</b><span class="tiny muted">Waiting for your answer</span></div></div>
      <div class="bz-qr-row"><div class="bz-qr" id="bzQr">${BZ.qrFor === bzQrLink() ? BZ.qr : ''}</div><div class="stack" style="gap:6px"><b class="small">A QR code</b><span class="tiny muted">For a poster, a card or a screen at the gym. Applications from it say they came from the QR code.</span><button class="link" data-act="bzQrSave" style="align-self:flex-start">Save it as a picture</button><button class="link" data-act="csShare" style="align-self:flex-start">Captions to post with it</button></div></div>
    </div></section>${wpCard()}`;
}
A.bzOpen = async (d, el) => {
  const p = CG.page;
  if (!p) return;
  const open = el.getAttribute('aria-pressed') !== 'true';
  el.setAttribute('aria-pressed', open ? 'true' : 'false');
  el.disabled = true;
  try {
    const api = await cgApi();
    await api.savePage({ ...((await api.myPage()) || p), open });
    CG.page = await api.myPage();
    // the page's address travels with the coach's name to each client only while it takes applications
    for (const l of CG.clients.filter(x => x.client_id && x.status !== 'invited'))
      await api
        .assign(l.id, 'brand', { name: p.name, colour: p.brand, slug: open ? p.slug : '', photo: p.photo || '' })
        .catch(() => {});
    toast(open ? 'Your page is taking applications.' : 'Your page is closed to applications. It still opens.');
  } catch (e) {
    el.setAttribute('aria-pressed', open ? 'false' : 'true');
    toast(cgWhy(e));
  }
  render();
};
A.bzQrSave = async () => {
  if (!bzQrLink()) return;
  const svg = await qrSvg(bzQrLink(), 1024).catch(() => '');
  if (!svg) return toast('The QR code could not be made.');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  a.download = 'ember-train-' + CG.page.slug + '-qr.svg';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

/* ---------- 2. enquiries: one board ---------- */
function bzCardHtml(x) {
  const due = x.follow && x.follow <= today(),
    src = bzSrcWords(x.src),
    btn = (act, label, extra = '', cls = 'ghost') =>
      `<button class="btn sm ${cls}" data-act="${act}" data-id="${esc(x.id)}" ${extra}>${label}</button>`,
    acts = [];
  if (x.stage === 'applied') {
    if (x.kind === 'app') acts.push(btn('bzTalk', 'Talking'), btn('cgAppYes', 'Invite', '', ''));
    else acts.push(btn('bzStage', 'Talking', 'data-to="talk"'), btn('bzInvite', 'Invite', '', ''));
  } else if (x.stage === 'talk') acts.push(btn('bzInvite', 'Invite', '', ''));
  else if (x.stage === 'invited') {
    if (x.code)
      acts.push(`<button class="btn sm ghost" data-act="cgInviteCopy" data-code="${esc(x.code)}">Copy link</button>`);
    if (x.kind === 'lead' && !x.code) acts.push(btn('bzStage', 'Became a client', 'data-to="won"'));
  } else if (x.stage === 'won' && bzClientOfCode(x.code))
    acts.push(
      `<button class="btn sm ghost" data-act="coClient" data-id="${esc(bzClientOfCode(x.code).id)}">Open</button>`,
    );
  return `<div class="bz-c ${due ? 'due' : ''}"><button class="bz-c-m" data-act="bzCard" data-kind="${x.kind}" data-id="${esc(x.id)}"><span class="row" style="gap:6px;min-width:0"><b class="ell">${esc(x.n)}</b></span>${x.sub ? `<span class="small muted bz-c-s">${esc(x.sub)}</span>` : ''}<span class="tiny muted">${[src ? 'From ' + src : '', x.follow ? (due ? '' : 'Get back ' + inDate(x.follow)) : '', !x.follow && x.at ? inDate(x.at) : ''].filter(Boolean).join(' · ')}${due ? `<b class="bz-due">${x.follow === today() ? 'Get back to them today' : 'Get back to them: it was ' + inDate(x.follow)}</b>` : ''}</span></button>${acts.length ? `<div class="bz-c-a">${acts.join('')}</div>` : ''}</div>`;
}
function bzEnquiries() {
  const b = bzBoard(),
    all = ENQ_STAGES.flatMap(([k]) => b[k]).concat(b.lost),
    srcs = leadSources(all),
    none = ENQ_STAGES.every(([k]) => !b[k].length),
    blurb = {
      applied: 'Applications from your page, and people you added',
      talk: 'In conversation with you',
      invited: 'Sent an invitation, not in yet',
      won: 'Now clients',
    };
  return `<section class="card stack" id="bzEnq" data-tour="biz.enq"><div class="between"><div><h2>Enquiries</h2><p class="small muted">From someone asking to someone you coach. Your notes on each are yours alone.</p></div></div>
    ${srcs ? `<p class="small" id="bzEnqSrc"><b>Where they came from:</b> ${esc(srcs)}.</p>` : ''}
    ${none ? `<p class="empty">Nobody yet. ${coachingOn() ? 'Share your page above, or add' : 'Add'} someone who has asked about working with you.</p>` : ''}
    <div class="bz-board" id="bzBoard">${ENQ_STAGES.map(
      ([k, l]) =>
        `<div class="bz-col ${b[k].length ? '' : 'empty'}" data-stage="${k}"><div class="bz-col-h"><b>${l}</b><span class="tn muted">${b[k].length}</span></div><span class="tiny muted bz-col-s">${blurb[k]}</span>${b[k].map(bzCardHtml).join('') || '<span class="bz-col-e tiny muted">No one here</span>'}</div>`,
    ).join('')}</div>
    ${b.lost.length ? `<button class="link" data-act="bzLost" style="align-self:flex-start">${BZ.lost ? 'Hide' : 'Show'} not now (${b.lost.length})</button>${BZ.lost ? `<div class="bz-lost">${b.lost.map(bzCardHtml).join('')}</div>` : ''}` : ''}
  </section>`;
}
A.bzLost = () => {
  BZ.lost = !BZ.lost;
  render();
};
const bzLead = id => (CO.leads || []).find(l => l.id === id);
const bzPutLead = l => {
  CO.leads = (CO.leads || [])
    .filter(x => x.id !== l.id)
    .concat([l])
    .slice(-200);
  saveCO();
};
A.bzStage = ({ id, to }) => {
  const l = bzLead(id);
  if (!l || !LEAD_STAGES.some(s => s[0] === to)) return;
  bzPutLead({ ...l, stage: to });
  render();
};
/* an application the coach wants to talk to first: a lead of their own that carries the application */
A.bzTalk = ({ id }) => {
  const a = (CG.inbox || []).find(x => x.id === id);
  if (!a) return;
  bzPutLead({
    id: newId(),
    n: a.name,
    contact: '',
    note: '',
    stage: 'talk',
    follow: '',
    at: today(),
    src: srcOk(a.src),
    app: a.id,
  });
  closeAll();
  render();
  toast('Moved to Talking. Your notes on them stay with you.');
};
/* Invited: an application is accepted, which makes its invitation; anyone else is invited as from Clients */
A.bzInvite = async ({ id }) => {
  const l = bzLead(id);
  if (!l) return;
  const a = l.app && (CG.inbox || []).find(x => x.id === l.app && x.status === 'new');
  if (a) {
    await A.cgAppYes({ id: a.id });
    bzPutLead({ ...bzLead(id), stage: 'invited' });
    return render();
  }
  if (!coachingOn()) {
    bzPutLead({ ...l, stage: 'invited' });
    return render();
  }
  bzPutLead({ ...l, stage: 'invited' });
  closeAll();
  render();
  A.cgInvite();
  setTimeout(() => ciPrefill(l.n, l.contact), 60);
};
A.bzCard = ({ kind, id }) => {
  if (kind === 'lead') return A.leadEdit({ id });
  if (kind === 'inv') return A.dhInvites();
  const a = (CG.inbox || []).find(x => x.id === id);
  if (!a) return;
  const src = bzSrcWords(a.src);
  openSheet(
    `${sh(a.name)}<div class="sheet-b"><p class="small muted">Applied from your page ${inDate(a.created_at.slice(0, 10))}${src ? ', from ' + esc(src) : ''}.</p><div class="card"><p class="small" style="white-space:pre-wrap">${a.note ? esc(a.note) : 'No note.'}</p></div><p class="tiny muted">This is everything they sent. If you invite them, they choose what to share with you.</p></div>${a.status === 'new' ? `<div class="sheet-f"><button class="btn ghost" data-act="bzNo" data-id="${a.id}">Not now</button><button class="btn ghost" data-act="bzTalk" data-id="${a.id}">Talking</button><button class="btn" data-act="bzYes" data-id="${a.id}">Invite</button></div>` : ''}`,
  );
};
A.bzYes = async ({ id }) => {
  closeAll();
  await A.cgAppYes({ id });
};
A.bzNo = async ({ id }) => {
  closeAll();
  await A.cgAppNo({ id });
};

/* ---------- 3. money: on the web only ---------- */
function bzMoney() {
  const s = PAY.srv,
    mine = PAY.reqs.filter(r => r.coach_id === Store.uid),
    paying = mine.filter(stillPaying),
    late = mine.filter(r => r.status === 'late'),
    takes = !!(s && s.set_up && s.connect !== false && s.connected),
    cs = clientList().filter(c => c.kind !== 'me' && !coArchived(c)),
    packs = cs.filter(c => packLow((CO.clients[c.id] || {}).pack)),
    agree = cs.filter(c => {
      const rec = CO.clients[c.id] || {};
      if (!rec.agree || c.kind !== 'live' || !c.link) return false;
      return !((CG.ck || {})[c.link] || []).some(
        k => k.kind === 'agree' && dkey(new Date(k.created_at)) >= rec.agree.d,
      );
    }),
    who = r => bzClientOfLink(r.link_id),
    row = (c, label, sub, tone = '') =>
      `<button class="crow" ${c ? `data-act="coClient" data-id="${c.id}"` : 'disabled'}><span class="av sm">${esc(initials(c ? c.name : label))}</span><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(c ? c.name : label)}</b><span class="small muted ell" style="display:block">${esc(sub)}</span></span>${tone ? `<span class="pill ${tone}">${tone === 'bad' ? 'Failed' : 'Low'}</span>` : ''}${c ? ic('chev-r') : ''}</button>`,
    block = (h, body, empty) =>
      `<div class="bz-m"><div class="grp">${h}</div>${body || `<p class="small muted">${empty}</p>`}</div>`;
  let pay = '';
  if (!s && payHere()) pay = `<div class="busy"><div class="spinner"></div>Checking with Stripe</div>`;
  else if (!takes)
    pay = `<p class="small" id="bzPayLater">Taking payment from your clients inside Ember is coming later. For now, bill them the way you do today; packs and agreements below still count for you.</p>`;
  else {
    const inc = income(PAY.receipts, Date.now());
    pay = `<div class="bz-figs"><div><b class="tn">${esc(incomeWords(inc.now))}</b><span class="tiny muted">Paid to you this month</span></div><div><b class="tn">${esc(incomeWords(inc.last))}</b><span class="tiny muted">Last month</span></div><div><b class="tn">${paying.length}</b><span class="tiny muted">Paying by subscription</span></div></div><button class="link" data-act="payIncome" style="align-self:flex-start">Month by month, and a file for your accountant</button>
    ${block('Who is paying', paying.map(r => row(who(r), payClientName(r), r.name + ' · ' + termsWords(r))).join(''), 'Nobody is paying by subscription yet.')}
    ${late.length ? block('Failed payments', late.map(r => row(who(r), payClientName(r), r.name + ': the last payment did not go through', 'bad')).join(''), '') : ''}`;
  }
  return `<section class="card stack" id="bzMoney" data-tour="biz.money"><div class="between"><h2>Money</h2>${payHere() ? `<button class="link" data-act="payHome">Payments and your plan</button>` : ''}</div>${pay}
    ${block('Packs running low', packs.map(c => (pk => row(c, '', Math.max(0, pk.of - pk.used) + ' of ' + pk.of + ' sessions left', 'gold'))(CO.clients[c.id].pack)).join(''), 'No sessions pack has one or none left.')}
    ${block('Agreements not signed yet', agree.map(c => row(c, '', 'Sent ' + inDate(CO.clients[c.id].agree.d))).join(''), 'None waiting to be signed.')}
    <p class="tiny muted">Shown on the web only. Figures are payments made through Ember, less refunds, before Stripe's fees; your Stripe dashboard is the full record.</p></section>`;
}
