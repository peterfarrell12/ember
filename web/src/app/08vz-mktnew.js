/* Ember source, 08vz-mktnew.js: the simpler Marketing (approved by the owner 22 December 2026, "Build it as shown").
   Two tabs: Promote, which is this file, and My page (08vz-mktpage.js). A promotion is one thing the coach is
   filling, with its posts, its email and one link that counts who came; everything that goes out is a piece of the
   content plan (CO.content) that may name its promotion (CO.promos). The rules and words are promos.js. An email is
   one of Marketing's own campaigns, written and sent as it always was (08vn-campaigns.js).
   Ember posts by itself only where the server says so (coach_posts_mine: Instagram, once the coach has connected it
   for posting); everything else is copied, or the phone reminds the coach. Nothing goes out until they say so.
   On for everyone since 29 December 2026 (FEATURES.marketingNew). One device can go back to the older Marketing
   with ?try=off in the address and forward again with ?try=marketing (read in 08vz-salesnew.js).
   State: MQ, for the visit only. */
const MQ = {
  id: '', // the promotion that is open
  all: false, // every piece, not the next few
  posts: undefined, // coach_posts_mine's answer
  got: false, // whether it has truly answered: until then nobody is told a post is theirs to put up
  res: undefined, // mkt_sources' answer for as long as the promotions have run
  at: 0,
  loading: false,
  busy: '',
  ed: null, // the post in the sheet: { p, isNew, url, blob, stamp }
  nw: null, // a promotion being started
  mail: null, // the email in the sheet: { id, c, n }
  sample: null,
  linked: 0,
  gone: false, // what has gone out, unfolded
  tried: {}, // posts whose link was put right, so one that will not take is not tried again and again
  relinking: false,
};
const MQ_KEY = 'ember:marketingNew';
const mnOn = () => mhOn() && !!(LS.get(MQ_KEY) ?? FEATURES.marketingNew);
A.mqTurn = ({ on }) => {
  LS.set(MQ_KEY, on ? 1 : 0);
  Object.assign(MK, { v: '', ed: null, rep: null });
  Object.assign(MQ, { id: '', all: false, sample: null });
  closeAll();
  render();
  toast(on ? 'The new Marketing is on, on this device.' : 'Back to the older Marketing, on this device.');
};
/* the row an Ember admin has under Settings, Account, until the older Marketing is taken out */
const mqAdminRow = () =>
  mhOn() && slnAdminOn()
    ? stLink(
        'mqTurn',
        mnOn() ? 'Go back to the older Marketing' : 'Back to the new Marketing',
        'On this device only. Nothing you have saved changes',
        'Admin',
        mnOn() ? '' : 'data-on="1"',
      )
    : '';

/* the sheet that is open, drawn again in place */
const mqRedraw = html => {
  if (topSheet()) topSheet().innerHTML = html;
};

/* ---------- what it draws from ---------- */
const mqPromos = () => (MQ.sample ? MQ.sample.promos : promosClean(CO.promos));
/* the plan, with the emails set to go that were written among all the emails and not here */
const mqList = () => (MQ.sample ? MQ.sample.list : [...mcList(), ...plannedMails(mcList(), MK.camps || [])]);
const mqRes = () => (MQ.sample ? MQ.sample.res : MQ.res);
const mqLive = () => (MQ.sample ? ['ig'] : (MQ.posts && MQ.posts.live) || []);
const mqMailOk = () => !!(MH.live && MH.live.email === 'live');
const mqX = () => ({
  live: mqLive(),
  rows: Object.fromEntries((!MQ.sample && MQ.posts && MQ.posts.rows ? MQ.posts.rows : []).map(r => [r.id, r])),
  camps: MQ.sample ? [] : MK.camps || [],
});
const mqOnClock = p => onClock(p, mqX().rows[p.id]);
const mqPromo = id => mqPromos().find(p => p.id === id);
const mqNo = () => MQ.sample && (toast('This is a sample. Go back to your own to do that.'), true);
function mqSavePromo(p) {
  CO.promos = promosClean([p, ...promosClean(CO.promos).filter(x => x.id !== p.id)]);
  saveCO();
}
/** a piece changed: laid over the one it was. @param {any} p */
function mqPut(p) {
  const clean = contentPiece({ ...p, at: Date.now() });
  if (!clean) return null;
  mcSave([clean, ...mcList().filter(x => x.id !== clean.id)]);
  return clean;
}

async function mqLoad(force) {
  if (MQ.loading || !mnOn() || (!force && MQ.at && Date.now() - MQ.at < 20000)) return;
  MQ.loading = true;
  const from = promosClean(CO.promos)
      .map(p => p.on)
      .filter(Boolean)
      .sort()[0],
    oldest = dayOn(mcToday(), -700);
  try {
    const [posts, res] = await Promise.all([
      mkRpc('coach_posts_mine').catch(() => null),
      from
        ? mkRpc('mkt_sources', { p_from: from > oldest ? from : oldest, p_to: mcToday() }).catch(() => null)
        : Promise.resolve(null),
    ]);
    if (posts) Object.assign(MQ, { posts, got: true });
    MQ.posts = MQ.posts || { live: [], rows: [] };
    MQ.res = res || MQ.res || null;
    mqPosted();
  } finally {
    MQ.at = Date.now();
    MQ.loading = false;
  }
  if (['mkt', 'ccal', 'home'].includes(S.tab) && !sheets.length) render();
}
/* what the server says it posted is kept on the piece, so the plan still says so when the server's row has gone */
function mqPosted() {
  const done = new Map((MQ.posts.rows || []).filter(r => r.state === 'posted').map(r => [r.id, r]));
  const list = mcList();
  let n = 0;
  for (const p of list)
    if (p.st !== 'posted' && done.has(p.id)) {
      p.st = 'posted';
      p.done = Date.parse(done.get(p.id).at) || Date.now();
      n++;
    }
  if (n) mcSave(list);
}
/* an email moved, stopped or deleted among all the emails is the same on the plan */
function mqMails() {
  if (!MK.campsAt || MK.campsAt === MQ.mailsAt) return;
  MQ.mailsAt = MK.campsAt;
  const list = mailSync(mcList(), MK.camps || [], MK.campsAt);
  if (list) mcSave(list);
}
/* A post waiting on the server carries the link as it was when it was scheduled. Once the page goes live, or is taken
   down, each is put back with the link it should have. Only when everything a link depends on has been read: an
   answer still on its way must never take a good link off. */
const mqLinkSure = () =>
  CG.page !== undefined &&
  (WEB.pub !== undefined || !!MH.live) &&
  !!SLC.state &&
  !!WPD.items &&
  !!SLS.home &&
  !!(MQ.posts && MQ.posts.rows);
async function mqRelink() {
  if (MQ.relinking || MQ.busy || MQ.sample || sheets.length || !mqLinkSure()) return;
  const todo = relinkOf(mcList(), MQ.posts.rows, mqLive(), mqUrlOf).filter(p => MQ.tried[p.id] !== mqUrlOf(p) + '|');
  if (!todo.length) return;
  MQ.relinking = true;
  for (const p of todo) {
    const url = mqUrlOf(p);
    try {
      const row = postRow(p, { url, live: mqLive() }),
        r = await mkRpc('coach_post_put', { p: row });
      MQ.tried[p.id] = url + '|';
      if (r && r.ok) {
        const s = MQ.posts.rows.find(x => x.id === p.id);
        if (s) s.words = row.words;
      }
    } catch (e) {
      break; // not reached: the next look tries again
    }
  }
  MQ.relinking = false;
}
/* a promotion started before the coach had a page has its link made once there is one */
async function mqLinks() {
  if (!CG.page || !Array.isArray(WEB.links) || MQ.linked || !(Store.durable && Store.uid)) return;
  const have = WEB.links.map(l => l.code),
    want = promosClean(CO.promos).filter(p => p.link && !have.includes(p.link));
  if (!want.length) return;
  MQ.linked = 1;
  for (const p of want)
    try {
      const made = await (await cgApi()).pageLinkAdd({ code: p.link, label: p.n.slice(0, 40), ch: 'post' });
      WEB.links = [made, ...(WEB.links || [])];
    } catch (e) {}
  if (S.tab === 'mkt' && !sheets.length) render();
}

/* ---------- where a link leads: nothing is handed out until it opens ---------- */
const mqOffers = () => slOffersOf(SLS.settings).filter(o => o.page);
const mqGuides = () => ((WPD.items && WPD.items.magnets) || []).filter(x => itemState(x, today()).k === 'live');
const mqForms = () =>
  ((WPD.items && WPD.items.forms) || []).filter(x => itemState({ ...x, kind: 'form' }, today()).k === 'live');
const mqLeadOk = () => !!(SLC.state && SLC.state.live && SLC.state.on);
/** @param {any} p a promotion, or none. @param {string} [code] a tracked link of the coach's */
function mqLink(p, code) {
  const slug = CG.page && CG.page.slug,
    page = mkpLiveOk();
  if (!slug) return '';
  if (!p) return page ? mcUrl(code) : '';
  if (p.k === 'guide') {
    const g = mqGuides().find(x => x.code === p.ref);
    if (g && page) return wpItemLink(g.code) + '?s=' + p.link;
  }
  if (p.k === 'package' && mqLeadOk() && mqOffers().some(o => o.id === p.ref))
    return offerLink(slcBase(), slug, p.ref) + '&from=' + encodeURIComponent(p.link);
  if (p.k === 'event') {
    const f = mqForms().find(x => x.code === p.ref);
    if (f && page) return wpItemLink(f.code) + '?s=' + p.link;
    if (mqLeadOk()) return enquireLink(slcBase(), slug, p.link);
  }
  if (p.k === 'places' && mqLeadOk()) return bookLink(slcBase(), slug, '', p.link);
  return page ? wpCodeLink(p.link) : '';
}
const mqLeads = p => {
  if (p.k === 'guide' && p.ref) return 'your free download';
  if (p.k === 'package' && p.ref) return 'your package';
  if (p.k === 'event') return 'a form to put their name down';
  return mqLeadOk() ? 'Book a free call' : 'your page';
};
const mqUrlOf = p => mqLink(p.pm ? mqPromo(p.pm) : null, p.link);

/* ---------- the page ---------- */
/* Email's own pages and the coach's links are reached from what they are part of, never from a tab */
const mqView = () =>
  ['mail', 'capture', 'page'].includes(mktView(MK.v || '', true)) ? mktView(MK.v, true) : 'promote';
function mqPage() {
  const v = mqView(),
    wide = v === 'mail' && (MK.ed || MK.rep);
  if (MH.live === undefined || Date.now() - MH.at > 20000) mhLoad();
  if (coachingOn() && !DEMO && !WEB.asked) setTimeout(() => wpLoad(), 0);
  if (!WPD.asked && typeof wpDeepLoad === 'function') setTimeout(() => wpDeepLoad(), 0);
  if (MK.people === undefined || Date.now() - MK.at > 20000) mkLoad();
  if (typeof slLoad === 'function' && SLS.home === undefined) slLoad();
  if (SLC.state === undefined || SLC.state === null) {
    if (!MQ.asked) {
      MQ.asked = 1;
      slcState().then(() => S.tab === 'mkt' && !sheets.length && render());
    }
  }
  mqLoad();
  mqLinks();
  mcCarry();
  mqMails();
  setTimeout(mqRelink, 0);
  if (v !== 'page' && typeof mqLeave === 'function') mqLeave();
  const promote = v === 'promote',
    right = `<button class="icon-btn mq-help" data-act="mqHelp" id="mqHelp" data-tour="area.how" aria-label="Help with Marketing"><span class="sn-q" aria-hidden="true">?</span></button>${
      promote && !MQ.sample
        ? `<button class="btn sm ghost" data-act="mqAdd" id="mqAdd">${ic('plus')} Post</button><button class="btn sm ember" data-act="mqNew" id="mqNew">${ic('plus')} Promotion</button>`
        : ''
    }`,
    tabs = `<div class="seg sn-tabs" id="mqTabs" role="tablist" aria-label="Marketing" data-tour="mkt.tabs">${[
      ['promote', 'Promote'],
      ['page', 'My page'],
    ]
      .map(
        ([k, w]) =>
          `<button type="button" role="tab" data-act="mqTab" data-v="${k}" aria-selected="${k === v}" aria-pressed="${k === v}">${w}</button>`,
      )
      .join('')}</div>`,
    back = `<button class="link mq-back" data-act="mqTab" data-v="promote">${ic('chev-l')} Marketing</button>`;
  const body = wide
    ? mkMail()
    : v === 'mail'
      ? back + mkMail()
      : v === 'capture'
        ? back + mhLinks()
        : v === 'page'
          ? mqMine()
          : MQ.id && mqPromo(MQ.id)
            ? mqOne(mqPromo(MQ.id))
            : mqPromote();
  return `<div class="bz mq ${coDesk() ? 'bz-desk' : ''} ${v === 'mail' ? 'mk' : 'mh'}" id="mkPage" data-v="${v}">${wide ? '' : areaHead('Marketing', '', `<span class="row mq-hd">${right}</span>`)}${wide || v === 'mail' || v === 'capture' ? '' : tabs}${body}</div>`;
}
A.mqTab = ({ v }) => {
  if (v !== 'page' && typeof mqLeave === 'function') mqLeave();
  MK.v = v === 'promote' ? 'home' : v;
  MK.ed = MK.rep = null;
  MQ.id = '';
  MQ.all = false;
  render();
  window.scrollTo(0, 0);
};
A.mqHelp = (d, el) =>
  openMenu(el, [
    ...(tuOn() ? [{ act: 'ahTour', data: { a: 'marketing' }, label: 'Show me round', icon: 'play' }] : []),
    ...(askOn() ? [{ act: 'askOpen', label: 'Ask how to do something', icon: 'spark' }] : []),
    MQ.sample
      ? { act: 'mqSample', label: 'Back to your own', icon: 'users' }
      : { act: 'mqSample', data: { on: 1 }, label: 'See it with a sample', icon: 'users' },
    { act: 'ahHow', data: { a: 'marketing' }, label: 'How Marketing works', icon: 'book' },
    ...(LS.get(MQ_KEY) ? [{ act: 'mqTurn', label: 'Go back to the older Marketing', icon: 'undo' }] : []),
  ]);
A.mqSample = ({ on }) => {
  MQ.sample = on ? samplePromos(mcToday()) : null;
  MQ.id = '';
  MK.v = 'home';
  render();
  window.scrollTo(0, 0);
};

/* ---------- one thing that goes out ---------- */
/** @param {any} p @param {any} x @param {boolean} [named] says which promotion it is for */
function mqRow(p, x, named) {
  const st = pieceState(p, x),
    k = pieceKind(p),
    pm = named && p.pm ? mqPromo(p.pm) : null,
    b = (act, w, cls = 'ghost', icon = '') =>
      `<button class="btn sm ${cls}" data-act="${act}" data-id="${esc(p.id)}">${icon ? ic(icon) + ' ' : ''}${w}</button>`;
  const right =
    st === 'done' || st === 'sent'
      ? `<span class="pill good">${st === 'sent' ? 'Sent' : 'Posted'}</span>`
      : k === 'email'
        ? b('mqRead', st === 'sched' ? 'Scheduled' : 'Read it')
        : st === 'copy'
          ? b('mqCopy', 'Copy to post', 'ghost', 'copy')
          : b(
              'mqOpen',
              {
                sched: 'Scheduled',
                remind: 'Reminder set',
                draft: p.cap || p.hook ? 'Check it' : 'Write it',
                fail: 'See why',
                missed: 'Move it',
              }[st],
            );
  return `<div class="card mq-row" data-id="${esc(p.id)}" data-st="${st}"><b class="mq-day">${esc(dayWord(p.d, mcToday()))}</b><button type="button" class="mq-what" data-act="${k === 'email' ? 'mqRead' : 'mqOpen'}" data-id="${esc(p.id)}"><b>${esc(p.title)}</b><span class="small muted">${esc(pieceWhere(p, st))}${pm ? ' · ' + esc(pm.n) : ''}</span></button>${right}</div>`;
}

/* ---------- Promote ---------- */
function mqPromote() {
  const x = mqX(),
    today_ = mcToday(),
    list = mqList(),
    promos = mqPromos(),
    res = mqRes(),
    out = goingOut(list, today_, x),
    loose = looseOf(list, today_, x),
    t = topFigs(promos, res, out.length),
    some = promos.length > 0;
  const strip = some
    ? `<div class="mq-fn" id="mqFigs" data-tour="mkt.live"><div><b>${t.out}</b><span>planned for the next nine days</span></div><button type="button" data-act="mqLeadsOf" data-all="1"><b>${t.leads}</b><span>${t.leads === 1 ? 'lead' : 'leads'} came from them</span></button><button type="button" data-act="${t.to ? 'mqPromo' : 'mqLeadsOf'}" data-id="${esc(t.to)}"><b>${t.goal ? `${t.won} of ${t.goal}` : t.won}</b><span>${t.goal ? 'places filled' : 'joined'}</span></button></div>`
    : '';
  const next = `<section class="mq-sec" id="mqNext" data-tour="mkt.next"><h2>Going out next</h2>${
    out.length
      ? `<div class="mq-rows">${(MQ.all ? out : out.slice(0, 4)).map(p => mqRow(p, x, true)).join('')}</div>`
      : `<p class="muted">${esc(PROMO_WORDS.empty)}</p>`
  }${out.length > 4 && !MQ.all && MQ.sample ? `<button class="link" data-act="mqAll" id="mqAll">See all ${out.length}</button>` : out.length && !MQ.sample ? '<button class="link" data-act="cclGo" data-f="m" id="mqCal">See it all on the calendar</button>' : ''}</section>`;
  const card = p => {
    const f = promoFigs(p, res),
      st = promoState(p, f, today_),
      n = piecesOf(list, p.id).find(q => q.d >= today_ && !['done', 'sent'].includes(pieceState(q, x)));
    return `<button type="button" class="card mq-pm" data-act="mqPromo" data-id="${esc(p.id)}"><span class="between"><b class="mq-pm-n">${esc(p.n)}</b><span class="pill ${st.k === 'run' ? 'good' : st.k === 'full' ? 'gold' : ''}">${st.w}</span></span><span>${esc(promoLine(p, f))}</span><span class="small muted">${n ? `Next: ${esc(dayWord(n.d, today_))}, ${esc(n.title)}` : 'Everything has gone out'}</span></button>`;
  };
  const what = some
    ? `<section class="mq-sec" id="mqWhat" data-tour="mkt.what"><h2>What you are promoting</h2><div class="mq-rows">${promos.map(card).join('')}</div></section>`
    : `<section class="card mq-start" id="mqStart"><h2>What do you want to fill?</h2><p class="muted">Pick one thing. Ember AI drafts about a week of posts with one link, and you see who came from it.</p><div class="mq-kinds">${mqKinds()
        .map(
          k =>
            `<button type="button" class="mq-kind" data-act="mqNew" data-k="${k[0]}"><b>${k[1]}</b><span class="small muted">${k[2]}</span></button>`,
        )
        .join('')}</div><button class="link" data-act="mqSample" data-on="1">See it with a sample</button></section>`;
  const rest = loose.length
    ? `<details class="mq-loose" id="mqLoose"><summary>${ic('chev-d')} ${loose.length} more with no day, or whose day went by</summary><div class="mq-rows">${loose.map(p => mqRow(p, x, true)).join('')}</div></details>`
    : '';
  const went = goneOf(list, today_, x),
    gone = went.length
      ? `<details class="mq-loose" id="mqGone"><summary>${ic('chev-d')} ${went.length} gone out</summary><div class="mq-rows">${went.map(p => mqRow(p, x, true)).join('')}</div></details>`
      : '',
    more = MQ.sample
      ? []
      : [
          ...((MK.camps || []).length
            ? ['<button class="link" data-act="mkOpen" data-sub="camps" id="mqMails">All your emails</button>']
            : []),
          ...((WEB.links || []).length
            ? [
                '<button class="link" data-act="mqTab" data-v="capture" id="mqAllLinks">All your links and what they brought</button>',
              ]
            : []),
        ],
    foot = more.length ? `<div class="row wrap mq-foot">${more.join('')}</div>` : '';
  return `${mqSampleBar()}${mqPostLine()}${strip}${some ? next + what : what + (out.length ? next : '')}${rest}${gone}${foot}`;
}
const mqSampleBar = () =>
  MQ.sample
    ? `<div class="banner" id="mqSampleBar">${ic('users')}<span><b>Sample.</b> Invented, to show what this looks like once people start finding you. Nothing here is saved or posted. <button class="link" data-act="mqSample">Back to your own</button></span></div>`
    : '';
/* offered only to a coach Ember can post for once they say yes on Instagram's own page */
const mqPostLine = () =>
  !MQ.sample && MQ.posts && MQ.posts.offered && !mqLive().length
    ? `<div class="banner" id="mqIg">${ic('cal')}<span>${MQ.posts.connected ? 'Ember can post to your Instagram for you. Connect it again to say yes to posting.' : 'Connect your Instagram and your posts go out by themselves.'} <button class="link" data-act="slgSetup" id="mqIgGo">Connect Instagram</button></span></div>`
    : '';
A.mqAll = () => {
  MQ.all = true;
  render();
};
A.mqPromo = ({ id }) => {
  MQ.id = id;
  MK.v = 'home';
  if (S.tab !== 'mkt') A.tab({ tab: 'mkt' });
  else render();
  window.scrollTo(0, 0);
};
/* the people a promotion brought are Sales' own list, filtered by its link */
A.mqLeadsOf = ({ id }) => {
  if (MQ.sample) return void mqNo();
  const p = id && mqPromo(id),
    all = mqPromos().filter(x => x.link);
  if (p) return A.slOpen({ link: p.link, linkName: p.n });
  A.slOpen(all.length ? { link: all.map(x => x.link), linkName: 'any of your promotions' } : {});
};

/* ---------- one promotion ---------- */
function mqOne(p) {
  const x = mqX(),
    f = promoFigs(p, mqRes()),
    st = promoState(p, f, mcToday()),
    rows = piecesOf(mqList(), p.id),
    todo = mqTodo(p.id),
    live = mqLive().length > 0,
    url = MQ.sample ? '' : mqLink(p),
    line = `${p.end ? 'Finished' : p.till ? (p.till < mcToday() ? 'It ran till ' : 'Till ') + mcDay(p.till) : 'Running'}. ${MQ.sample || url ? `Every link leads to ${esc(mqLeads(p))}.` : 'Its link joins once your page is live.'}`;
  return `${mqSampleBar()}<div class="between mq-crumb"><button class="link mq-back" data-act="mqTab" data-v="promote" id="mqBack">${ic('chev-l')} All promotions</button><button class="icon-btn" data-act="mqMenu" data-id="${esc(p.id)}" id="mqMenu" aria-label="More for ${esc(p.n)}">${ic('more')}</button></div>
  <div class="mq-top" id="mqOne"><div><h2>${esc(p.n)}${st.k === 'run' ? '' : ` <span class="pill ${st.k === 'full' ? 'gold' : ''}">${st.w}</span>`}</h2><p class="small muted">${line}</p></div>${f.leads ? `<button class="btn" data-act="mqLeadsOf" data-id="${esc(p.id)}" id="mqSee">See the ${f.leads} ${f.leads === 1 ? 'lead' : 'leads'} in Sales</button>` : ''}</div>
  <div class="mq-figs"><div class="card"><b>${f.leads}</b><span class="small muted">${f.leads === 1 ? 'lead' : 'leads'}</span></div><div class="card"><b>${f.calls}</b><span class="small muted">had or booked a call</span></div><div class="card"><b>${p.goal ? `${f.won} of ${p.goal}` : f.won}</b><span class="small muted">${p.goal ? 'places filled' : 'joined'}</span></div></div>
  <section class="mq-sec"><div class="between mq-sh"><h2>What goes out</h2>${todo.length && !MQ.sample ? `<button class="btn sm ember" data-act="mqAllGo" data-id="${esc(p.id)}" id="mqAllGo">${live ? 'Schedule' : 'Remind me of'} ${todo.length === 1 ? 'the one left' : 'all ' + todo.length}</button>` : ''}</div><div class="mq-rows">${rows.map(q => mqRow(q, x)).join('') || '<p class="muted">Nothing yet.</p>'}</div>${MQ.sample || p.end ? '' : `<button class="btn ghost mq-more" data-act="mqMore" data-id="${esc(p.id)}" id="mqMore">${ic('plus')} Add another</button>`}</section>`;
}
/* what "all" would put on the clock: written, still to come, and not on it yet */
const mqTodo = id => {
  const x = mqX();
  return piecesOf(mqList(), id).filter(
    p =>
      !p.sch &&
      ['draft', 'copy'].includes(pieceState(p, x)) &&
      pieceAt(p) > Date.now() + 6e4 &&
      (pieceKind(p) === 'email' || p.cap || p.hook),
  );
};
A.mqMenu = ({ id }, el) => {
  const p = mqPromo(id);
  if (!p || mqNo()) return;
  openMenu(el, [
    { act: 'mqEdit', data: { id }, label: 'Change its name, places or last day', icon: 'pen' },
    ...(mqLink(p) ? [{ act: 'mqLinkCopy', data: { id }, label: 'Copy its link', icon: 'link' }] : []),
    ...(mqLink(p) && mkpLiveOk() ? [{ act: 'wpQr', data: { code: p.link }, label: 'QR code', icon: 'grid' }] : []),
    { act: 'mqEnd', data: { id }, label: p.end ? 'Start it again' : 'Finish it', icon: p.end ? 'play' : 'check' },
    { act: 'mqDrop', data: { id }, label: 'Delete it', icon: 'trash' },
  ]);
};
A.mqLinkCopy = ({ id }) => copyText(mqLink(mqPromo(id)), 'Link copied.');
A.mqEnd = async ({ id }) => {
  const p = mqPromo(id);
  if (!p) return;
  // what waits is stopped first: a promotion is never called finished while something of it is still set to go
  if (!p.end) {
    const left = await mqStopAll(id);
    if (left) {
      render();
      return toast(mqLeft(left, 'finish'));
    }
  }
  mqSavePromo({ ...p, end: p.end ? 0 : 1, till: p.end && p.till && p.till < mcToday() ? '' : p.till });
  render();
  toast(p.end ? 'Running again.' : 'Finished. Anything still waiting to go out is stopped.');
};
const mqLeft = (n, what) =>
  `${n === 1 ? 'One thing' : n + ' things'} could not be stopped and ${n === 1 ? 'is' : 'are'} still set to go out. Check your connection, then ${what} it again.`;
/* everything of a promotion that has not gone out comes off the clock; answers how many could not be stopped */
async function mqStopAll(id) {
  let left = 0,
    mail = 0;
  for (const p of piecesOf(mcList(), id)) {
    const st = pieceState(p, mqX());
    if (['done', 'sent'].includes(st)) continue;
    if (pieceKind(p) === 'email') {
      if (st !== 'sched') continue;
      mail++;
      await mkRpc('mkt_campaign_cancel', { p_id: p.mail }).catch(() => left++);
    } else if (mqOnClock(p) && (await mqTakeOff(p)) === 'net') left++;
  }
  if (mail) await mkLoad(true);
  return left;
}
A.mqDrop = ({ id }) => {
  const p = mqPromo(id),
    n = piecesOf(mcList(), id).length;
  openSheet(
    `${sh('Delete this promotion?')}<div class="sheet-b stack"><p>${esc(p.n)} and ${n === 1 ? 'the one thing' : `the ${n} things`} planned for it go, and nothing more of it goes out. The people it brought stay in Sales.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Keep it</button><button class="btn danger" data-act="mqDropGo" data-id="${esc(id)}" id="mqDropGo">Delete it</button></div>`,
  );
};
A.mqDropGo = async ({ id }, el) => {
  el.disabled = true;
  const left = await mqStopAll(id);
  if (left) {
    el.disabled = false;
    return toast(mqLeft(left, 'delete'));
  }
  CO.promos = promosClean(CO.promos).filter(p => p.id !== id);
  mcSave(mcList().filter(p => p.pm !== id));
  MQ.id = '';
  closeAll();
  render();
  toast('Deleted.');
};
A.mqEdit = ({ id }) => {
  const p = mqPromo(id);
  openSheet(
    `${sh('This promotion')}<div class="sheet-b stack"><label class="f">Name<input class="inp" id="mqEn" maxlength="60" value="${esc(p.n)}" autocomplete="off"></label><label class="f">How many places<input class="inp" id="mqEg" type="number" inputmode="numeric" min="0" max="500" value="${p.goal || ''}" placeholder="No limit"></label><label class="f">Last day<input class="inp" id="mqEt" type="date" value="${esc(p.till)}"></label></div><div class="sheet-f"><button class="btn" data-act="mqEditGo" data-id="${esc(id)}" id="mqEditGo">Save</button></div>`,
  );
};
A.mqEditGo = ({ id }) => {
  const n = $('#mqEn').value.trim();
  if (!n) return toast('Give it a name first.');
  const was = mqPromo(id);
  mqSavePromo({ ...was, n, goal: +$('#mqEg').value || 0, till: $('#mqEt').value });
  closeAll();
  render();
  // its link is listed under the promotion's name wherever links are
  const l = was.n !== n && (WEB.links || []).find(x => x.code === was.link);
  if (l && Store.durable && Store.uid)
    cgApi()
      .then(api => api.pageLinkSet(l.id, { label: n.slice(0, 40) }))
      .then(() => {
        l.label = n.slice(0, 40);
      })
      .catch(() => {});
};

/* ---------- a new promotion ---------- */
const mqKinds = () =>
  PROMO_KINDS.filter(
    k =>
      (k[0] !== 'guide' || (mqGuides().length && mkpLiveOk())) &&
      (k[0] !== 'package' || (mqOffers().length && mqLeadOk())),
  );
A.mqNew = ({ k } = {}) => {
  if (mqNo()) return;
  MQ.nw = { k: k || 'places', goal: 3, ref: '', n: '', about: '', till: dayOn(mcToday(), PROMO_DAYS), busy: false };
  openSheet(mqNewHtml());
};
function mqNewHtml() {
  const w = MQ.nw,
    list =
      w.k === 'guide'
        ? mqGuides().map(g => [g.code, g.title])
        : w.k === 'package'
          ? mqOffers().map(o => [o.id, o.n])
          : w.k === 'event'
            ? mqForms().map(f => [f.code, f.title])
            : [];
  if (w.k !== 'event' && list.length && !list.some(x => x[0] === w.ref)) w.ref = list[0][0];
  return `${sh('New promotion')}<div class="sheet-b stack" id="mqNewB"><div class="mq-kinds" role="group" aria-label="What are you promoting?">${mqKinds()
    .map(
      k =>
        `<button type="button" class="mq-kind" data-act="mqKind" data-k="${k[0]}" aria-pressed="${w.k === k[0]}"><b>${k[1]}</b><span class="small muted">${k[2]}</span></button>`,
    )
    .join('')}</div>
  ${w.k === 'event' ? `<label class="f">What is it called?<input class="inp" id="mqNn" maxlength="60" value="${esc(w.n)}" placeholder="Six week January challenge" autocomplete="off"></label>` : ''}
  ${list.length && (w.k !== 'event' || list.length) ? `<label class="f">${{ guide: 'Which one?', package: 'Which package?', event: 'Where people put their name down' }[w.k]}<select class="inp" id="mqNr">${w.k === 'event' ? '<option value="">Ask about coaching, on your page</option>' : ''}${list.map(([id, n]) => `<option value="${esc(id)}" ${w.ref === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
  ${w.k === 'guide' ? '' : `<label class="f">How many places?<input class="inp" id="mqNg" type="number" inputmode="numeric" min="0" max="500" value="${w.goal || ''}" placeholder="No limit"></label>`}
  <label class="f">Last day<input class="inp" id="mqNt" type="date" min="${mcToday()}" value="${esc(w.till)}"></label>
  <label class="f"><span>Anything it should say <span class="muted">(if you like)</span></span><textarea class="inp" id="mqNa" rows="2" maxlength="400" placeholder="Twelve weeks, training and food, for people who sit at a desk">${esc(w.about)}</textarea></label>
  <p class="small muted">${AI.sample ? `Ember AI drafts the posts${mqMailOk() ? ', the email' : ''} and the link, and puts them on your calendar. ${PROMO_WORDS.plan}` : `Ember puts three posts to write on your calendar, with one link. ${PROMO_WORDS.plan}`}</p>${AI.sample ? `<p class="tiny muted" id="mqNewAi">${esc(CONTENT_WORDS.aiNote)}</p>` : ''}</div>
  <div class="sheet-f"><button class="btn ember" data-act="mqGo" id="mqGo">${AI.sample ? ic('spark') + ' Plan it for me' : 'Start it'}</button></div>`;
}
function mqNewRead() {
  const w = MQ.nw,
    v = id => ($('#' + id) ? $('#' + id).value : undefined);
  w.n = v('mqNn') ?? w.n;
  w.ref = v('mqNr') ?? w.ref;
  if ($('#mqNg')) w.goal = Math.max(0, Math.min(500, Math.round(+v('mqNg') || 0)));
  w.about = v('mqNa') ?? w.about;
  w.till = v('mqNt') ?? w.till;
  return w;
}
A.mqKind = ({ k }) => {
  mqNewRead().k = k;
  MQ.nw.ref = '';
  mqRedraw(mqNewHtml());
};
/* a second one of the same name says so */
const mqNameOf = n => {
  const have = promosClean(CO.promos).map(p => p.n.toLowerCase());
  let out = n;
  for (let i = 2; n && have.includes(out.toLowerCase()); i++) out = `${n.slice(0, 56)} ${i}`;
  return out;
};
const mqMonth = () =>
  new Date(mcToday() + 'T12:00:00').getDate() > 20
    ? new Date(+new Date(mcToday().slice(0, 8) + '15T12:00:00') + 30 * 864e5).toLocaleDateString('en-IE', {
        month: 'long',
      })
    : new Date(mcToday() + 'T12:00:00').toLocaleDateString('en-IE', { month: 'long' });
A.mqGo = async (d, el) => {
  if (MQ.busy) return;
  const w = mqNewRead(),
    g = w.k === 'guide' && mqGuides().find(x => x.code === w.ref),
    o = w.k === 'package' && mqOffers().find(x => x.id === w.ref),
    n = mqNameOf(w.k === 'event' ? w.n.trim() : g ? g.title : o ? o.n : `${mqMonth()} places`);
  if (w.till && w.till < mcToday()) return toast('Pick a last day still to come, or leave it empty.');
  if (!n) return toast('Give it a name first.');
  if (mcList().length > CONTENT_KEEP - 5) return toast(CONTENT_WORDS.full);
  if (promosClean(CO.promos).length >= PROMO_KEEP) return toast('Delete a promotion that is finished first.');
  MQ.busy = 'plan';
  el.disabled = true;
  el.textContent = AI.sample ? 'Ember AI is planning it…' : 'Starting…';
  const mail = mqMailOk();
  let plan = null,
    err = null;
  if (AI.sample)
    try {
      if (typeof memLoad === 'function') await memLoad().catch(() => {});
      plan = promoPlanCheck(
        await AI.sample.json(
          [
            'promo_plan',
            {
              kind: promoKind(w.k)[1],
              about: [n, w.about.trim()].filter(Boolean).join('. '),
              places: w.k !== 'guide' && w.goal ? String(w.goal) : 'none',
              leads: promoKind(w.k)[3],
              email: mail ? 'yes' : 'no',
              page: mkPageWords(),
              avoid: mcAvoid(),
              tone: coTone() || '',
            },
          ],
          { cache: false },
        ),
      );
    } catch (e) {
      err = e;
    }
  MQ.busy = '';
  const own = !plan || !plan.posts.length;
  const td = mcToday(),
    promo = promoOf({
      id: 'm' + Date.now().toString(36),
      n,
      k: w.k,
      goal: w.k === 'guide' ? 0 : w.goal,
      ref: w.ref,
      link: promoCode(n, [...(WEB.links || []).map(l => l.code), ...promosClean(CO.promos).map(p => p.link)]),
      on: td,
      till: w.till,
      at: Date.now(),
    }),
    mk = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    pieces = planPieces(own ? plainPlan(n) : plan, promo, td, mk);
  if (!own && mail && plan.email) {
    const c = await mqMailMake(promo, plan.email);
    if (c)
      pieces.push({
        id: mk(),
        title: plan.email.subject,
        k: 'email',
        pf: 'email',
        st: 'draft',
        d: planDays(td).email[0],
        pm: promo.id,
        mail: c.id,
        cap: '',
        at: Date.now(),
      });
  }
  mqSavePromo(promo);
  mcSave([...pieces, ...mcList()]);
  Object.assign(MQ, { id: promo.id, nw: null, linked: 0, at: 0 });
  MK.v = 'home';
  closeAll();
  render();
  window.scrollTo(0, 0);
  toast(
    own
      ? err
        ? aiError(err) + ' The days are laid out for you to write yourself.'
        : 'The days are laid out. Write each one when you are ready.'
      : `Drafted. Check them, then ${mqLive().length ? 'schedule all' : 'copy each one on its day'}.${plan.dropped.length ? ' A line that promised a result was left out.' : ''}`,
    own ? '' : 'good',
  );
};
/* the email of a promotion is a campaign like any other, for people who asked before */
async function mqMailMake(promo, e) {
  try {
    const c = await mkRpc('mkt_campaign_save', {
      p_id: null,
      p: {
        name: promo.n,
        subject: e.subject,
        preview: e.preview,
        blocks: [
          { t: 'p', x: e.words },
          promo.k === 'places' && mkHave().book
            ? { t: 'btn', x: 'Book a free call', u: '{booking_link}' }
            : { t: 'btn', x: 'See my page', u: '{page_link}' },
        ],
      },
    });
    (MK.camps = MK.camps || []).unshift({ ...c, blocks: undefined });
    return c;
  } catch (x) {
    return null;
  }
}
/* one more for a promotion */
A.mqMore = async ({ id }, el) => {
  const p = mqPromo(id);
  if (!p || MQ.busy) return;
  const rows = piecesOf(mcList(), id),
    last =
      rows
        .map(r => r.d)
        .filter(Boolean)
        .sort()
        .pop() || '',
    day = dayOn(last > mcToday() ? last : mcToday(), 2),
    blank = { id: '', title: '', cap: '', k: 'post', pf: 'ig', st: 'draft', d: day, pm: id, link: p.link };
  if (!ptOn()) return mqSheet(blank, { isNew: true });
  MQ.busy = 'more';
  el.disabled = true;
  el.textContent = 'Ember AI is writing one…';
  let got = null,
    err = null;
  try {
    got = contentDraftCheck(
      await AI.sample.json(
        [
          'content_draft',
          {
            ask: `One more post for "${p.n}" (${promoKind(p.k)[1].toLowerCase()}), different from these: ${
              rows
                .filter(r => !r.win)
                .map(r => r.title)
                .join('; ') || 'none yet'
            }`.slice(0, 400),
            page: mkPageWords(),
            avoid: mcAvoid(),
            n: '1',
            tone: coTone() || '',
          },
        ],
        { cache: false },
      ),
    );
  } catch (e) {
    err = e;
  }
  MQ.busy = '';
  render();
  const i = got && got.ideas[0] && contentFromIdea(got.ideas[0]);
  if (!i) toast(err ? aiError(err) : 'Nothing usable came back, so here is an empty one to write.');
  mqSheet(i ? { ...blank, title: i.title, cap: contentCopy(i) } : blank, { isNew: true, ai: i ? 1 : 0 });
};

/* ---------- the Post button: one post, a story, an email, ideas for the week ---------- */
A.mqAdd = (d, el) =>
  openMenu(el, [
    { act: 'mqOne1', data: { k: 'post' }, label: 'A post', icon: 'pen' },
    { act: 'mqOne1', data: { k: 'story' }, label: 'A story', icon: 'camera' },
    ...(mqMailOk() ? [{ act: 'mkNew', label: 'An email', icon: 'send' }] : []),
    ...(ptOn() ? [{ act: 'mqWeek', label: 'Ideas for this week', icon: 'spark' }] : []),
    ...((WPD.results || []).some(r => r.state === 'yes')
      ? [{ act: 'mqOne1', data: { k: 'post', win: 1 }, label: 'From a client’s own words', icon: 'heart' }]
      : []),
  ]);
A.mqOne1 = ({ k, win }) => {
  if (mcList().length >= CONTENT_KEEP) return toast(CONTENT_WORDS.full);
  const w = win && contentFromWin((WPD.results || []).find(r => r.state === 'yes'));
  mqSheet(
    {
      id: '',
      title: w ? w.title : '',
      cap: w ? contentCopy(w) : '',
      k,
      pf: 'ig',
      st: 'draft',
      d: dayOn(mcToday(), k === 'story' ? 1 : 2),
      link: '',
      ...(w ? { win: 1 } : {}),
    },
    { isNew: true },
  );
};
/* what Ember AI is told is said before it is asked */
A.mqWeek = () =>
  openSheet(
    `${sh('Ideas for this week')}<div class="sheet-b stack"><p>Ember AI writes five ideas for your week. You keep the ones you like, and each goes on a day of its own.</p><p class="small muted" id="mqWeekNote">It is told four counts from your week (check-ins answered, new personal bests, new clients, clients coached), the names of your newest recipes and free download, and the words on your page. Never a name, or anything a client wrote.</p></div><div class="sheet-f"><button class="btn ember" data-act="mqWeekGo" id="mqWeekGo">${ic('spark')} Give me five ideas</button></div>`,
  );
A.mqWeekGo = async (d, el) => {
  await A.mcWeek({ over: 1 }, el);
  if (document.contains(el)) el.innerHTML = `${ic('spark')} Give me five ideas`;
};

/* ---------- one post ---------- */
/** opened from a reminder or a notification. @param {{ id: string }} d */
A.mqOpenPiece = ({ id }) => {
  if (!mnOn()) return A.mkOpen ? A.mhGo({ v: 'content' }) : undefined;
  MK.v = 'home';
  MQ.id = '';
  if (S.tab !== 'mkt') A.tab({ tab: 'mkt' });
  A.mqOpen({ id });
};
A.mqOpen = ({ id }) => {
  const p = mqList().find(x => x.id === id);
  if (!p) return toast('That one is no longer on your plan.');
  if (pieceKind(p) === 'email') return A.mqRead({ id });
  mqSheet(p);
};
function mqSheet(p, more) {
  MQ.ed = {
    p: { ...p, cap: [p.hook, p.cap].filter(Boolean).join('\n\n'), hook: '', tm: pieceTime(p) },
    url: '',
    blob: null,
    n: 0,
    ...(more || {}),
  };
  openSheet(mqSheetHtml());
  mqPic();
}
/** what this post is, now: whether Ember posts it, and whether that is on */
const mqAuto = p => pieceKind(p) === 'post' && pieceTo(p, mqLive()).length > 0;
function mqSheetHtml() {
  const { p, isNew } = MQ.ed,
    story = pieceKind(p) === 'story',
    live = mqLive().length > 0,
    auto = mqAuto(p),
    st = isNew ? 'draft' : pieceState(p, mqX()),
    row = mqX().rows[p.id],
    on = !isNew && onClock(p, row),
    done = st === 'done',
    links = !p.pm && CG.page && CG.page.slug ? mcLinks() : [],
    pm = p.pm && mqPromo(p.pm);
  return `${sh(isNew ? (story ? 'New story' : 'New post') : done ? 'Posted' : 'Check and schedule')}<div class="sheet-b stack" id="mqEd">
    ${MQ.ed.ai ? `<p class="banner">${ic('spark')}<span><b>Drafted by Ember AI.</b> Read every line: it is yours once it goes out.</span></p>` : ''}
    ${st === 'fail' ? `<p class="banner" id="mqWhy">${ic('alert')}<span>It did not go out. ${esc(POST_WHY[row && row.why] || POST_WHY.other)}</span></p>` : ''}
    <div class="mq-pic"><div class="mq-pic-i ${story ? 'story' : ''}" id="mqPicI"></div>${done ? '' : `<div class="stack mq-pic-b"><button class="btn sm ghost" data-act="mqPicPick" id="mqPicPick">${ic('image')} Change picture</button>${p.pic && !/\/zz/.test(p.pic) ? `<button class="link" data-act="mqPicOff" id="mqPicOff">Use words on your colour</button>` : ''}${ptOn() && !p.win ? `<button class="btn sm ghost" data-act="mqReword" id="mqReword">${ic('spark')} Reword</button>` : ''}</div>`}</div>
    <label class="f">Headline, on the picture<input class="inp" id="mqT" data-on="mqT" maxlength="${CONTENT_MAX.title}" value="${esc(p.title)}" placeholder="Why I never skip a warm-up" autocomplete="off"></label>
    <label class="f">Words<textarea class="inp" id="mqW" rows="6" maxlength="${CONTENT_MAX.caption}" placeholder="What do you want to say?">${esc(p.cap)}</textarea></label>
    ${
      story
        ? ''
        : `<label class="f">Post it to<select class="inp" id="mqTo" data-on="mqTo">${CONTENT_PLATFORMS.filter(
            x => x[0] !== 'email',
          )
            .map(([k, w]) => `<option value="${k}" ${p.pf === k ? 'selected' : ''}>${esc(w)}</option>`)
            .join('')}</select></label>`
    }
    <div class="mq-two"><label class="f">Day<input class="inp" type="date" id="mqD" value="${esc(p.d)}"></label><label class="f">Time<input class="inp" type="time" id="mqTm" value="${esc(p.tm)}"></label></div>
    ${links.length ? `<label class="f">The link that goes with it<select class="inp" id="mqL"><option value="">Your page</option>${links.map(l => `<option value="${esc(l.code)}" ${p.link === l.code ? 'selected' : ''}>${esc(l.label)}</option>`).join('')}</select></label>` : ''}
    <p class="small muted" id="mqNote">${esc(mqNote(p, live, auto, pm))}</p></div>
    <div class="sheet-f">${isNew ? '' : `<button class="icon-btn" data-act="mqDel" id="mqDel" aria-label="Delete this">${ic('trash')}</button>`}${
      done
        ? `<button class="btn ghost" data-act="mqUnpost" data-id="${esc(p.id)}" id="mqUn">It was not posted</button><button class="btn ghost" data-act="mqCopy" data-id="${esc(p.id)}">${ic('copy')} Copy it again</button><button class="btn" data-act="mqKeep">Done</button>`
        : `${isNew ? '' : `<button class="btn ghost" data-act="mqCopy" data-id="${esc(p.id)}" id="mqCp">${ic('copy')} Copy to post</button>`}${on && ['sched', 'remind', 'copy'].includes(st) ? `<button class="btn ghost" data-act="mqStopGo" id="mqStop">Stop it</button><button class="btn" data-act="mqKeep" id="mqKeep">Save</button>` : `<button class="btn ghost" data-act="mqKeep" id="mqKeep">Save</button><button class="btn ember" data-act="mqSch" id="mqSch">${auto ? 'Schedule it' : 'Remind me then'}</button>`}`
    }</div>`;
}
const mqNote = (p, live, auto, pm) => {
  const link = MQ.sample || mqUrlOf(p) ? '' : ' Your link joins once your page is live.';
  if (pieceKind(p) === 'story') return PROMO_WORDS.story + link;
  if (auto) return `It goes out by itself on the day${pm ? ', with your link at the end' : ''}.${link}`;
  return (live ? 'Ember posts to Instagram only. ' : '') + PROMO_WORDS.hand + link;
};
function mqEdRead() {
  const p = MQ.ed.p,
    v = id => ($('#' + id) ? $('#' + id).value : undefined);
  p.title = (v('mqT') ?? p.title).trim();
  p.cap = (v('mqW') ?? p.cap).trim();
  p.d = v('mqD') ?? p.d;
  p.tm = v('mqTm') || p.tm;
  p.link = v('mqL') ?? p.link;
  if (v('mqTo') && v('mqTo') !== p.pf) {
    p.pf = v('mqTo');
    delete p.to;
  }
  if (!p.title && p.cap) p.title = p.cap.split(/[.!?\n]/)[0].slice(0, CONTENT_MAX.title);
  return p;
}
/** put away without a word of it kept: nothing to say, said. @param {any} p */
const mqEmpty = p => !p.cap && !p.title && (toast('Write a few words first.'), true);
/** kept on the plan; null with the reason said when it cannot be */
function mqKeepIt() {
  const p = mqEdRead();
  if (mqEmpty(p)) return null;
  const kept = mqPut(p.id ? p : { ...p, id: 'p' + Date.now().toString(36) });
  if (kept) {
    MQ.ed.p = { ...kept, tm: pieceTime(kept) };
    MQ.ed.isNew = false;
  }
  return kept;
}
I.mqTo = () => {
  mqEdRead();
  mqRedraw(mqSheetHtml());
  mqPic();
};
let mqPicT = 0;
I.mqT = el => {
  MQ.ed.p.title = el.value;
  clearTimeout(mqPicT);
  mqPicT = setTimeout(mqPic, 400);
};
A.mqKeep = async () => {
  if (MQ.sample) return closeAll();
  if (MQ.busy) return;
  const isNew = MQ.ed.isNew,
    was = !isNew && mqOnClock(MQ.ed.p) && mqList().find(x => x.id === MQ.ed.p.id).st !== 'posted',
    p = mqEdRead();
  if (mqEmpty(p)) return;
  let off = false;
  // on the clock, the server is changed first: what the plan says is always what goes out
  if (was) {
    const goes = p.d && pieceAt(p) > Date.now() + 6e4 && p.cap;
    MQ.busy = 'keep';
    const failed = (mqX().rows[p.id] || {}).state === 'failed',
      on = goes && (await mqClock(p)),
      // one that failed can still be moved where it cannot be scheduled again (no notifications on this device)
      ok = on || ((!goes || failed) && (await mqStop(p, true)));
    MQ.busy = '';
    if (!ok) return;
    off = !on;
    if (off) p.sch = 0;
  }
  if (!was || off) if (!mqKeepIt()) return;
  closeAll();
  render();
  if (off)
    return toast(
      p.cap && pieceAt(p) > Date.now()
        ? 'Saved, but not scheduled. Open it to schedule it, or post it yourself on the day.'
        : 'Saved, and taken off the clock. Give it words and a time still to come to put it back on.',
    );
  toast(isNew ? `On your calendar${p.d ? ' for ' + mcDay(p.d) : ''}.` : 'Saved.');
};
A.mqDel = async () => {
  if (mqNo()) return;
  const p = MQ.ed.p,
    was = mcList().find(x => x.id === p.id);
  if (was && was.st !== 'posted' && mqOnClock(was) && !(await mqStop(was, true))) return;
  mcSave(mcList().filter(x => x.id !== p.id));
  closeAll();
  render();
  toast('Deleted.', '', { label: 'Undo', act: 'mqBack1', data: { id: p.id } });
  MQ.gone = was ? { ...was, sch: 0 } : null;
};
A.mqBack1 = () => {
  if (MQ.gone) mqPut(MQ.gone);
  MQ.gone = null;
  render();
};
A.mqReword = async (d, el) => {
  if (MQ.busy || mqNo()) return;
  const p = mqEdRead();
  // a client said yes to their words being shared, not to Ember AI reading them
  if (p.win) return toast('These are a client’s own words, so Ember AI is not given them.');
  if (mqEmpty(p)) return;
  MQ.busy = 'word';
  el.disabled = true;
  el.textContent = 'Rewording…';
  let got = null,
    err = null;
  try {
    got = contentDraftCheck(
      await AI.sample.json(
        [
          'content_draft',
          {
            ask: `Say this another way, with the same meaning and nothing added: ${p.cap || p.title}`.slice(0, 1200),
            page: mkPageWords(),
            avoid: mcAvoid(),
            n: '1',
            tone: coTone() || '',
          },
        ],
        { cache: false },
      ),
    );
  } catch (e) {
    err = e;
  }
  MQ.busy = '';
  if (!MQ.ed || MQ.ed.p !== p) return;
  const i = got && got.ideas[0] && contentFromIdea(got.ideas[0]);
  if (i) {
    p.cap = contentCopy(i);
    MQ.ed.ai = 1;
  } else toast(err ? aiError(err) : 'Nothing usable came back. Try again.');
  mqRedraw(mqSheetHtml());
  mqPic();
};

/* ---------- its picture: the coach's own, or the headline on their colour, drawn on this device ---------- */
const MQ_SIZE = { post: [1080, 1350], story: [1080, 1920] };
const mqJpeg = async cv => {
  for (const q of [0.88, 0.75, 0.6]) {
    const b = await new Promise(res => cv.toBlob(x => res(x), 'image/jpeg', q));
    if (b && b.size <= CAMP_PIC_MAX) return b;
  }
  return null;
};
async function mqDraw(p) {
  const [W, H] = MQ_SIZE[pieceKind(p) === 'story' ? 'story' : 'post'],
    pg = CG.page || {},
    bg = /^#[0-9a-f]{6}$/i.test(pg.brand || '') ? pg.brand : '#1d3b2f',
    ink = wpInk(bg),
    cv = document.createElement('canvas'),
    m = 90,
    font = (w, px) => `${w} ${px}px "Bricolage Grotesque", Figtree, system-ui, sans-serif`;
  cv.width = W;
  cv.height = H;
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const c = cv.getContext('2d');
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  // a story keeps its foot clear: that is where the link goes in Instagram
  const foot = H - (H > 1400 ? 420 : m),
    r = 60;
  c.fillStyle = ink;
  c.textBaseline = 'alphabetic';
  const size = (p.title || '').length > 60 ? 84 : 104,
    lines = wrapWords(p.title || '', Math.floor((W - 2 * m) / (size * 0.52)), 7);
  c.font = font(700, size);
  let y = (H > 1400 ? 420 : 300) + size * 0.8;
  for (const l of lines) {
    c.fillText(l, m, y, W - 2 * m);
    y += size * 1.14;
  }
  const im = pg.photo && photoOk(pg.photo) ? await wpImg(pg.photo).catch(() => null) : null;
  if (im) {
    c.save();
    c.beginPath();
    c.arc(m + r, foot - r, r, 0, Math.PI * 2);
    c.clip();
    const s = Math.max((2 * r) / im.width, (2 * r) / im.height);
    c.drawImage(im, m + r - (im.width * s) / 2, foot - r - (im.height * s) / 2, im.width * s, im.height * s);
    c.restore();
  }
  c.font = font(600, 44);
  c.fillText(pg.name || '', m + (im ? 2 * r + 28 : 0), foot - r + 15, W - 2 * m - (im ? 2 * r + 28 : 0));
  return mqJpeg(cv);
}
/* a photo of theirs, cut to the shape it goes out in, with where it was taken dropped */
async function mqCrop(file, story) {
  const [W, H] = MQ_SIZE[story ? 'story' : 'post'],
    url = URL.createObjectURL(file);
  try {
    const im = await wpImg(url),
      s = Math.max(W / im.naturalWidth, H / im.naturalHeight),
      cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    cv.getContext('2d').drawImage(
      im,
      (W - im.naturalWidth * s) / 2,
      (H - im.naturalHeight * s) / 2,
      im.naturalWidth * s,
      im.naturalHeight * s,
    );
    return await mqJpeg(cv);
  } finally {
    URL.revokeObjectURL(url);
  }
}
const mqPicUrl = path => MK.pics[path] || CAMP_PIC_BASE + '/' + path;
const mqOwnPic = p => !!p.pic && !/\/zz/.test(p.pic);
/** its picture as a file. @param {any} p */
async function mqBlob(p) {
  if (!mqOwnPic(p)) return mqDraw(p);
  try {
    const r = await fetch(mqPicUrl(p.pic));
    return r.ok ? await r.blob() : await mqDraw(p);
  } catch (e) {
    return mqDraw(p);
  }
}
async function mqPic() {
  const ed = MQ.ed;
  if (!ed) return;
  const n = ++ed.n,
    show = url => {
      const box = $('#mqPicI');
      if (box && MQ.ed === ed) box.innerHTML = `<img src="${esc(url)}" alt="The picture that goes with it">`;
    };
  if (mqOwnPic(ed.p)) return show(mqPicUrl(ed.p.pic));
  const b = await mqDraw(ed.p).catch(() => null);
  if (!b || n !== ed.n || MQ.ed !== ed) return;
  if (ed.url) URL.revokeObjectURL(ed.url);
  ed.url = URL.createObjectURL(b);
  show(ed.url);
}
/** kept where Instagram can read it, in the coach's own folder; '' when it could not be */
async function mqUpload(blob, drawn) {
  const st = campStand(),
    path = (st ? '00000000-0000-4000-8000-000000000000' : Store.uid) + '/' + (drawn ? 'zz' : '') + picName();
  try {
    if (st) MK.pics[path] = URL.createObjectURL(blob);
    else {
      const { error } = await (
        await supabaseClient()
      ).storage
        .from('mail-pictures')
        .upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (error) throw error;
    }
    return path;
  } catch (e) {
    return '';
  }
}
A.mqPicPick = async () => {
  if (mqNo()) return;
  const f = await pickFile('image/jpeg,image/png,image/webp');
  if (!f || !MQ.ed) return;
  const p = mqEdRead(),
    b = await mqCrop(f, pieceKind(p) === 'story').catch(() => null);
  if (!b) return toast('That picture could not be read here. Try a JPEG or a PNG.');
  const path = await mqUpload(b, false);
  if (!path) return toast('The picture could not be kept. Check your connection and try again.');
  p.pic = path;
  mqRedraw(mqSheetHtml());
  mqPic();
};
A.mqPicOff = () => {
  mqEdRead().pic = '';
  mqRedraw(mqSheetHtml());
  mqPic();
};

/* ---------- on the clock: Ember posts it, or the phone reminds the coach ---------- */
const POST_NO = {
  empty: 'Write a few words first.',
  past: 'That time has gone. Pick one still to come.',
  far: 'Pick a day in the next six months.',
  sending: 'It is going out right now.',
  posted: 'It has already gone out.',
  too_many: 'You have 100 waiting to go out. Let some go first.',
};
const POST_WHY = {
  reconnect: 'Instagram asks you to connect it again.',
  not_allowed: 'Your Instagram has not said yes to posting. Connect it again.',
  limit: 'You have reached Instagram’s limit of posts for a day.',
  picture: 'Instagram did not take the picture.',
  unsure: 'Instagram did not say whether it went up. Look at your Instagram before you post it again.',
  late: 'Its time went by before it could be posted.',
  other: 'Instagram did not take it. Copy it and post it yourself, or pick another time.',
};
/** a reminder has somewhere to arrive: this device's notifications, asked for where they are off */
const mqCanRemind = async () =>
  pushAcct() && ((typeof pushStand === 'function' && !!pushStand()) || pushHere() || (await pushOnHere()));
/** put on the server's clock. Answers true, or false with the reason said. @param {any} p @param {boolean} [quiet] */
async function mqClock(p, quiet, asked) {
  const say = w => (quiet || toast(w), false);
  if (!p.d) return say('Pick a day first.');
  if (pieceAt(p) < Date.now() + 6e4) return say(POST_NO.past);
  if (!p.cap && !p.hook) return say(POST_NO.empty);
  const auto = mqAuto(p);
  if (!auto && !pushAcct()) return say('Reminders need you signed in.');
  // a reminder with nowhere to arrive is not a reminder
  if (!auto && !asked && !(await mqCanRemind())) return false;
  let pic = p.pic || '';
  if (auto && !mqOwnPic(p)) {
    const b = await mqDraw(p).catch(() => null);
    pic = b ? await mqUpload(b, true) : '';
    if (!pic) return say('The picture could not be made. Check your connection and try again.');
  }
  let r = null,
    sent = null;
  try {
    r = await mkRpc('coach_post_put', { p: (sent = postRow({ ...p, pic }, { url: mqUrlOf(p), live: mqLive() })) });
  } catch (e) {}
  if (!r || r.no) return say(POST_NO[r && r.no] || 'That did not save. Check your connection and try again.');
  mqPut({ ...p, pic, sch: 1 });
  MQ.posts = MQ.posts || { live: [], rows: [] };
  MQ.posts.rows = [
    { id: p.id, state: 'queued', at: sent.at, words: sent.words },
    ...(MQ.posts.rows || []).filter(x => x.id !== p.id),
  ];
  return true;
}
/** taken off it: 'ok', 'out' (it has gone, or is going now) or 'net' (Ember could not be reached). @param {any} p */
async function mqTakeOff(p) {
  let ok = false;
  try {
    ok = (await mkRpc('coach_post_drop', { p_piece: p.id })) !== false;
  } catch (e) {
    return 'net';
  }
  if (!ok) {
    mqLoad(true);
    return 'out';
  }
  const was = mcList().find(x => x.id === p.id);
  if (was) mqPut({ ...was, sch: 0 });
  if (MQ.posts) MQ.posts.rows = (MQ.posts.rows || []).filter(x => x.id !== p.id);
  return 'ok';
}
/** the same, answering true or false with the reason said. @param {any} p @param {boolean} [say] */
async function mqStop(p, say) {
  const r = await mqTakeOff(p);
  if (r !== 'ok' && say)
    toast(
      r === 'out'
        ? POST_NO.posted
        : 'Ember could not be reached, so nothing changed. Check your connection and try again.',
    );
  return r === 'ok';
}
A.mqSch = async (d, el) => {
  if (mqNo() || MQ.busy) return;
  const p = mqOnClock(mqEdRead()) ? (mqEmpty(MQ.ed.p) ? null : MQ.ed.p) : mqKeepIt();
  if (!p) return;
  MQ.busy = 'sch';
  el.disabled = true;
  const ok = await mqClock(p);
  MQ.busy = '';
  if (!ok) {
    if (MQ.ed) {
      mqRedraw(mqSheetHtml());
      mqPic();
    }
    return;
  }
  closeAll();
  render();
  toast(`${mqAuto(p) ? 'Goes out by itself' : 'Ember reminds you'} ${mcDay(p.d)}, ${pieceTime(p)}.`, 'good');
};
A.mqStopGo = async () => {
  if (mqNo()) return;
  const p = mqEdRead();
  if (MQ.busy || !(await mqStop(p, true)) || !MQ.ed) return;
  p.sch = 0;
  if (p.cap || p.title) mqKeepIt();
  closeAll();
  render();
  toast('Stopped. It stays on your plan.');
};
A.mqAllGo = async ({ id }, el) => {
  if (MQ.busy) return;
  const todo = mqTodo(id),
    posts = todo.filter(mqAuto),
    mine = todo.filter(p => pieceKind(p) !== 'email' && !mqAuto(p)),
    mails = todo.filter(p => pieceKind(p) === 'email');
  MQ.busy = 'all';
  el.disabled = true;
  el.textContent = 'One moment…';
  let ok = 0,
    test = 0,
    no = 0,
    mute = 0;
  // asked once, straight after the press, and never in the way of what goes out by itself
  const may = !mine.length || (await mqCanRemind());
  // the first says what is wrong, if anything is: the rest would only repeat it
  for (const p of posts) {
    if (await mqClock(p, ok > 0)) ok++;
    else {
      no++;
      if (!ok) break;
    }
  }
  if (!may) mute = mine.length;
  else
    for (const p of mine) {
      if (await mqClock(p, ok > 0 || no > 0, true)) ok++;
      else if (++no && !ok) break;
    }
  if (ok || !(posts.length + (may ? mine.length : 0)))
    for (const p of mails) {
      const r = await mkRpc('mkt_campaign_send', { p_id: p.mail, p_at: new Date(pieceAt(p)).toISOString() }).catch(
        () => null,
      );
      if (r && r.scheduled) ok++;
      else test++;
    }
  if (mails.length) await mkLoad(true);
  MQ.busy = '';
  render();
  const quiet = mute
    ? ` ${mute === 1 ? 'One is a reminder and needs' : `${mute} are reminders and need`} notifications on this device: turn them on, then set ${mute === 1 ? 'it' : 'them'}.`
    : '';
  if (ok)
    toast(
      `${no || test || mute ? `${ok} ${ok === 1 ? 'is' : 'are'} on the clock.` : `All ${mqLive().length ? 'scheduled' : 'set'}. Move or stop any of them from here.`}${test ? ' The email needs a test first: open it to send yourself one.' : ''}${quiet}`,
      'good',
    );
  else if (test) toast('Send yourself a test of the email first.' + quiet);
  else if (mute) toast(quiet.trim());
};

/* ---------- copied, for the coach to post ---------- */
function mqSaveFile(f) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
A.mqCopy = async ({ id }) => {
  if (mqNo()) return;
  const open = MQ.ed && sheets.length > 0,
    p = open ? mqEdRead() : mcList().find(x => x.id === id);
  if (!p) return;
  const text = contentCopy(p, mqUrlOf(p));
  if (!text) return toast(POST_NO.empty);
  // the words first: a browser only lets a copy happen straight after the press
  try {
    await navigator.clipboard.writeText(text);
  } catch (e) {
    return copyText(text, 'Copied.');
  }
  // off the clock before anything else, or it could go out twice
  let off = false;
  if (p.id && p.st !== 'posted' && mqOnClock(p)) {
    const r = await mqTakeOff(p);
    if (r !== 'ok')
      return toast(
        r === 'out'
          ? POST_NO.posted
          : 'The words are copied, but Ember could not be reached, so this is still set to go out. Do not post it until you have stopped it.',
      );
    p.sch = 0;
    off = true;
  }
  const kept = open ? mqKeepIt() : p;
  if (!kept) return;
  const b = await mqBlob(p).catch(() => null);
  let shared = false;
  if (b) {
    const f = new File([b], 'ember-post.jpg', { type: 'image/jpeg' });
    if (!coDesk() && navigator.canShare && navigator.canShare({ files: [f] }))
      try {
        await navigator.share({ files: [f] });
        shared = true;
      } catch (e) {
        // put away without choosing: nothing was posted
        if (e && e.name === 'AbortError')
          return toast(
            `The words are copied. Nothing is marked as posted${off ? ', and Ember will not send it by itself now' : ''}.`,
          );
      }
    if (!shared) mqSaveFile(f);
  }
  if (p.st === 'posted') return;
  mqPut({ ...mcList().find(x => x.id === kept.id), st: 'posted', sch: 0, done: Date.now() });
  closeAll();
  render();
  toast(
    `Words${mqUrlOf(p) ? ' and link' : ''} copied${b && !shared ? ', and the picture is saved' : ''}. Marked as posted.`,
    'good',
    {
      label: 'Not yet',
      act: 'mqUnpost',
      data: { id: kept.id },
    },
  );
};
A.mqUnpost = ({ id }) => {
  const p = mcList().find(x => x.id === id);
  if (p) mqPut({ ...p, st: 'draft', done: 0, sch: 0 });
  if (sheets.length) closeAll();
  render();
};

/* ---------- its email: read, tested, put on the clock ---------- */
A.mqRead = async ({ id }) => {
  const p = mqList().find(x => x.id === id);
  if (!p || mqNo()) return;
  if (!p.mail) return A.mcOpen({ id });
  let c = null,
    aud = null;
  try {
    c = await mkRpc('mkt_campaign', { p_id: p.mail });
    if (c) aud = await mkRpc('mkt_audience', { p_aud: c.aud || {} });
  } catch (e) {}
  if (!c) return toast('That email could not be opened. Check your connection and try again.');
  if (!['draft', 'scheduled'].includes(c.state)) return (A.mkOpen({ sub: 'camps' }), A.mkCamp({ id: c.id }));
  MQ.mail = { id, c, n: (aud && aud.n) || 0 };
  openSheet(mqMailHtml());
};
function mqMailHtml() {
  const { id, c, n } = MQ.mail,
    p = mcList().find(x => x.id === id) || {},
    on = c.state === 'scheduled',
    words = (c.blocks || []).filter(b => b.t === 'p' || b.t === 'h').map(b => b.x);
  return `${sh('Read it')}<div class="sheet-b stack" id="mqMail"><p class="small muted">${n ? `To ${n} ${n === 1 ? 'person' : 'people'} who agreed to your emails.` : 'Nobody has agreed to your emails yet, so nobody would get it.'}</p>
  <div class="card stack mq-letter"><b>${esc(c.subject || 'No subject yet')}</b>${words.map(w => `<p>${esc(w).replace(/\n/g, '<br>')}</p>`).join('')}${(
    c.blocks || []
  )
    .filter(b => b.t === 'btn')
    .map(b => `<span class="btn sm mq-lb">${esc(b.x)}</span>`)
    .join('')}</div>
  ${on ? `<p class="banner">${ic('cal')}<span>Goes out ${esc(mkWhenWords(c.send_at))}.</span></p>` : `<div class="mq-two"><label class="f">Day<input class="inp" type="date" id="mqMd" value="${esc(p.d || dayOn(mcToday(), 1))}"></label><label class="f">Time<input class="inp" type="time" id="mqMt" value="${esc(pieceTime({ ...p, k: 'email' }))}"></label></div>${c.tested ? '' : '<p class="small muted">Send yourself a test first and look at it in your own inbox. Then you can schedule it.</p>'}`}</div>
  <div class="sheet-f">${on ? `<button class="btn ghost" data-act="mqMailStop" id="mqMailStop">Stop it</button>` : `<button class="icon-btn" data-act="mqMailDel" id="mqMailDel" aria-label="Take it off this promotion">${ic('trash')}</button>`}<button class="btn ghost" data-act="mqMailEd" id="mqMailEd">Change it</button>${on ? '' : c.tested ? `<button class="btn ghost" data-act="mqMailTest">Test again</button><button class="btn ember" data-act="mqMailGo" id="mqMailGo">Schedule it</button>` : `<button class="btn ember" data-act="mqMailTest" id="mqMailTest">Send me a test</button>`}</div>`;
}
function mqMailWhen() {
  const p = mcList().find(x => x.id === MQ.mail.id);
  if (p && $('#mqMd')) return mqPut({ ...p, d: $('#mqMd').value, tm: $('#mqMt').value || pieceTime(p) });
  return p;
}
A.mqMailTest = async (d, el) => {
  el.disabled = true;
  mqMailWhen();
  const r = await mkRpc('mkt_campaign_test', { p_id: MQ.mail.c.id }).catch(() => null);
  if (r && r.id) {
    MQ.mail.c.tested = true;
    toast('A test is on its way to ' + r.to + '. It can take a minute.', 'good');
  } else toast(sendWhy(r && r.no));
  if (MQ.mail && sheets.length) mqRedraw(mqMailHtml());
};
A.mqMailGo = async (d, el) => {
  const p = mqMailWhen();
  if (!p || !p.d || pieceAt(p) < Date.now() + 18e4) return toast('Pick a time a few minutes from now or later.');
  el.disabled = true;
  const r = await mkRpc('mkt_campaign_send', { p_id: MQ.mail.c.id, p_at: new Date(pieceAt(p)).toISOString() }).catch(
    () => null,
  );
  if (!r || r.no) {
    el.disabled = false;
    return toast(sendWhy(r && r.no));
  }
  await mkLoad(true);
  closeAll();
  render();
  toast(`Goes out by itself ${mcDay(p.d)}, ${pieceTime(p)}.`, 'good');
};
A.mqMailStop = async (d, el) => {
  el.disabled = true;
  try {
    await mkRpc('mkt_campaign_cancel', { p_id: MQ.mail.c.id });
  } catch (e) {
    el.disabled = false;
    return toast(mkErr(e));
  }
  await mkLoad(true);
  closeAll();
  render();
  toast('Stopped. It is a draft again.');
};
A.mqMailEd = () => {
  const id = MQ.mail.c.id;
  if (MQ.mail.c.state === 'draft') mqMailWhen();
  A.mkOpen({ sub: 'camps' });
  A.mkCamp({ id });
};
A.mqMailDel = async (d, el) => {
  el.disabled = true;
  try {
    await mkRpc('mkt_campaign_delete', { p_id: MQ.mail.c.id });
  } catch (e) {
    el.disabled = false;
    return toast(mkErr(e));
  }
  mcSave(mcList().filter(x => x.id !== MQ.mail.id));
  await mkLoad(true);
  closeAll();
  render();
  toast('Deleted.');
};
