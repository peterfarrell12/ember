/* ================= Marketing, rethought: Home, Your page, Capture and Grow =================
   Round 1 of "Marketing, rethought: the plan" (https://claude.ai/artifact/LebR4RnFTfK2BJyNeNRCT3), approved by the
   owner 17 December 2026, "Build as written, three rounds". The rules and every sentence that is not drawn here
   are in marketing.js; the page a visitor reads is site/src/page.js; the database's side is
   supabase/migrations/20270218100000_marketing_page_win.sql.
   - Four tabs (MKT_VIEWS): Home, Your page, Capture, Grow (Content plan and Email, behind a switch of their own).
   - Home (mkpHome): what is live, the path from a visit to a client, today's jobs and what is working; a coach
     with nothing counted yet gets three steps to start.
   - Your page (mkpPage): one unmistakable state (Not built yet, Draft, Published and not open yet, Live) and one
     Publish step. **No web link, QR code or picture to share is handed out until the page is live**
     (mktPageState().share; the owner's word on 17 December: "as a user I would think its already published").
   - The page built from where the coach is online (A.mkpBuild): screenshots, a Linktree or website link (read by
     the `context` function, only what anyone can read; Instagram itself is never scraped or signed in to) and a
     few lines. Ember AI drafts it (task page_from_profile, checked by pageDraftCheck here and on the server) and
     it opens in the editor unsaved, each part saying where it came from.
   - A first call in one step (mkpBookCard): length and hours, through Sales' sales_call_type_quick when it
     exists, else Sales' own calls set-up. Marketing never writes the whole Sales settings.
   - Capture (mkpCapture): every way in as a card (mktWays) and the sources table (mhLinks) under it.
   Nothing here reads a lead's or a client's details; only the coach's own material goes to Ember AI. */
const MPG = {
  files: [],
  link: '',
  words: '',
  busy: '',
  err: '',
  len: 20,
  days: [1, 2, 3, 4, 5],
  from: '09:00',
  to: '17:00',
};

const mkpToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
/** the page's state, from the page the app holds and, once read, whether public pages are open */
function mkpState() {
  const p = CG.page;
  if (!p || !p.slug) return mktPageState({ page: 'none' });
  if (p.state !== 'published') return mktPageState({ page: 'draft' });
  const open = WEB.pub !== undefined ? WEB.pub : MH.live ? MH.live.page === 'live' : false;
  return mktPageState({ page: open ? 'live' : 'waiting' });
}
const mkpLiveOk = () => mkpState().share;

/* ---------- the four tabs, and Grow's own switch ---------- */
function mkpChips(v) {
  const lit = mktChip(v);
  const chip = (k, l) => `<button type="button" data-act="mkV" data-v="${k}" aria-pressed="${lit === k}">${l}</button>`;
  const grow =
    lit === 'grow'
      ? `<div class="seg sm mk-grow" role="group" aria-label="Grow" id="mkGrow">${MKT_GROW.map(
          ([k, l]) => `<button type="button" data-act="mkV" data-v="${k}" aria-pressed="${v === k}">${l}</button>`,
        ).join('')}</div>`
      : '';
  return `<div class="seg mk-seg" role="group" aria-label="Marketing" id="mkSeg" data-tour="mkt.tabs">${MKT_VIEWS.map(([k, l]) => chip(k, l)).join('')}</div>${grow}`;
}

/* ---------- Home ---------- */
function mkpHome() {
  if (MH.res === undefined || Date.now() - MH.at > 20000 || MH.key !== mhPer().from + ':' + mhPer().to) mhLoad();
  if (coachingOn() && !DEMO && !WEB.asked) setTimeout(() => wpLoad(), 0);
  if (typeof mkLoad === 'function' && (MK.people === undefined || Date.now() - MK.at > 20000)) mkLoad();
  const res = mhData(),
    st = mkpState(),
    path = mktPath(res),
    counted = path.some(s => typeof s.n === 'number' && s.n > 0);
  // a coach with nothing counted yet: three steps, the first not done first
  const start = mktStart(MH.sample ? { page: 'live', form: 'live', booking: 'live' } : MH.live || { page: st.k }, {
    shared: counted,
  });
  const startHtml =
    !MH.sample && !counted && start.some(s => !s.done)
      ? `<section class="card stack" id="mkpStart"><h2>Get your first enquiry</h2><ol class="mp-steps">${start
          .map(
            (s, i) =>
              `<li class="mp-step${s.done ? ' done' : ''}" data-k="${s.k}"><span class="mp-num" aria-hidden="true">${s.done ? ic('check') : i + 1}</span><span class="stack" style="gap:2px"><b class="small">${esc(s.t)}</b><span class="tiny muted">${esc(s.k === 'share' && !st.share ? 'Your link appears once your page is live.' : s.line)}</span></span>${
                s.done
                  ? '<span class="tiny muted">Done</span>'
                  : s.k === 'share' && !st.share
                    ? ''
                    : `<button class="btn sm ${start.find(x => !x.done) === s ? '' : 'ghost'}" data-act="mkpGo" data-to="${s.act}">${s.k === 'page' ? (CG.page && CG.page.slug ? 'Open' : 'Build it') : s.k === 'capture' ? 'Set it up' : 'Share'}</button>`
              }</li>`,
          )
          .join('')}</ol></section>`
      : '';
  const pathHtml =
    counted || MH.sample
      ? `<section class="card stack" id="mkpPath"><div class="between"><h2>From a visit to a client</h2>${mhPill()}${MH.sample ? '' : mhPerSeg()}</div><div class="mp-path">${path
          .map(
            (s, i) =>
              `<button type="button" class="mp-p" data-act="mkpGo" data-to="${s.to}" data-k="${s.k}">${i ? `<span class="mp-arr" aria-hidden="true">${ic('chev-r')}</span>` : ''}<b class="tn">${typeof s.n === 'number' ? s.n.toLocaleString('en-IE') : '–'}</b><span class="tiny muted">${esc(s.w)}</span></button>`,
          )
          .join(
            '',
          )}</div>${mktPathLine(path) ? `<p class="small" id="mkpPathLine">${esc(mktPathLine(path))}</p>` : ''}<p class="tiny muted">${typeof path[0].n === 'number' ? 'Visits are counted, not people. ' : ''}Enquiries, calls and clients are the ones Sales counts.</p></section>`
      : '';
  const today = MH.sample
    ? []
    : mktToday({
        waiting: salesWaiting(),
        posts: contentClean(CO.content || []).filter(p => p.d === mkpToday() && p.st !== 'posted').length,
        page: st.k,
      });
  const todayHtml = `<section class="card stack" id="mkpToday"><h2>Today</h2>${
    today.length
      ? today
          .map(
            n =>
              `<button type="button" class="mh-next" data-act="mkpGo" data-to="${n.act}" data-k="${n.k}"><span><b class="small">${esc(n.t)}</b><span class="tiny muted">${esc(n.line)}</span></span>${ic('chev-r')}</button>`,
          )
          .join('')
      : `<p class="small muted">Nothing waiting on you here today.</p>`
  }</section>`;
  const rows = (res && res.rows) || [],
    top = rows.filter(r => r.kind !== 'gone' && (r.leads > 0 || r.won > 0)).slice(0, 3),
    tip = res
      ? mktTip(rows, r => srcRowName(r, mhSrcName), { freebie: !!(WPD.items && (WPD.items.magnets || []).length) })
      : null;
  const workHtml =
    top.length || tip
      ? `<section class="card stack" id="mhTop"><div class="between"><h2>What is working</h2><button class="btn sm ghost" data-act="mkV" data-v="capture">Every source</button></div>${res && mktSourcesLine(res, mhSrcName) ? `<p class="small" id="mhTopLine">${esc(mktSourcesLine(res, mhSrcName))}</p>` : ''}${top
          .map(
            r =>
              `<div class="mh-top-r"><span class="mh-n"><b class="small ell">${esc(srcRowName(r, mhSrcName))}</b><span class="tiny muted ell">${esc(srcRowNote(r, mhSrcName))}</span></span><span class="small tn">${r.leads} ${r.leads === 1 ? 'enquiry' : 'enquiries'}</span><span class="small tn">${r.won} ${r.won === 1 ? 'client' : 'clients'}</span></div>`,
          )
          .join('')}${tip ? `<p class="small mp-tip" id="mkpTip">${ic('spark')} ${esc(tip.line)}</p>` : ''}</section>`
      : '';
  const ask =
    !MH.sample && MH.res !== undefined && !counted
      ? `<p class="small muted mh-ask" id="mhAsk">Nothing to count yet. <button class="link" data-act="mhSample" data-on="1">See a sample of this page</button></p>`
      : '';
  return `${mhSampleBar()}${mhStrip()}${startHtml}${MH.sample ? '' : todayHtml}${pathHtml}${workHtml}${MH.sample ? '' : mkpPageMini() + mhMailCard()}${ask}`;
}
A.mkpGo = d => {
  const to = d.to;
  if (MH.sample) return;
  if (to === 'build') return CG.page && CG.page.slug ? A.mkV({ v: 'page' }) : A.mkpBuild();
  if (to === 'capture' || to === 'links' || to === 'form' || to === 'freebie') return A.mkV({ v: 'capture' });
  if (to === 'share') return A.mkpShare();
  if (to === 'content') return A.mkV({ v: 'content' });
  if (to === 'booking' || to === 'calls')
    return typeof A.slOpen === 'function' ? A.slOpen({ view: 'calls' }) : A.tab({ tab: 'biz' });
  if (to === 'sales' || to === 'won' || to === 'hand')
    return typeof A.slOpen === 'function' ? A.slOpen({ view: 'today' }) : A.tab({ tab: 'biz' });
  if (to === 'refer') return A.mkV({ v: 'capture' });
};

/* Your page, small, on Home: its state in words, and the one thing to do about it */
function mkpPageMini() {
  const p = CG.page;
  if (!coachingOn() || !p || !p.slug) return '';
  const st = mkpState();
  return `<section class="card stack" id="mhPage"><div class="between"><h2>Your page</h2><span class="pill mp-st t-${st.tone}" id="mkpStMini">${esc(st.w)}</span></div><p class="small muted">${esc(st.line)}</p>
    <div class="mp-acts">${st.share ? `<button class="btn sm" data-act="mkpShare">${ic('send')} Share your link</button>` : `<button class="btn sm ghost" data-act="wpPreview">${ic('screen')} Preview</button>`}<button class="btn sm ghost" data-act="mkV" data-v="page">Open Your page</button></div></section>`;
}

/* ---------- Your page ---------- */
function mkpPage() {
  if (!coachingOn())
    return `<section class="card stack" id="bzPage"><h2>Your page</h2><p class="small muted">A page people can find you on comes with a coach account.</p></section>`;
  if (!DEMO && !WEB.asked) setTimeout(() => wpLoad(), 0);
  if (MH.live === undefined && !MH.loading) setTimeout(() => mhLoad(), 0);
  const p = CG.page,
    st = mkpState();
  const track = ['Build', 'Publish', 'Live']
    .map((w, i) => {
      const at = st.k === 'none' ? 0 : st.k === 'draft' ? 1 : 2,
        done = i < at || (i === 2 && st.k === 'live'),
        now = i === at && !done;
      return `<li class="${done ? 'done' : now ? 'now' : ''}"><span aria-hidden="true">${done ? ic('check') : i + 1}</span>${w}${i === 2 && st.k === 'waiting' ? ' <span class="tiny muted">(not open yet)</span>' : ''}</li>`;
    })
    .join('');
  const missing = p && p.slug ? wpMissing(p) : [];
  let acts = '';
  if (st.k === 'none')
    acts = `<button class="btn ember" data-act="mkpBuild">${ic('spark')} Build my page with Ember AI</button><button class="btn ghost" data-act="cgPage">Start from a blank page</button>`;
  else if (st.k === 'draft')
    acts = `${missing.length ? `<p class="small" id="mkpReady">${ic('flag')} Before you publish, add ${esc(missing.join(', '))}.</p>` : `<p class="small" id="mkpReady">${ic('check')} It is ready to publish.</p>`}
      <div class="mp-acts"><button class="btn ${missing.length ? 'ember' : 'ghost'}" data-act="webOpen">${ic('edit')} ${p.headline ? 'Edit the page' : 'Write the page'}</button><button class="btn ghost" data-act="wpPreview">${ic('screen')} Preview</button><button class="btn ${missing.length ? 'ghost' : 'ember'}" data-act="mkpPublish" id="mkpPub" ${missing.length ? 'aria-disabled="true"' : ''}>Publish</button></div>
      ${p.headline ? '' : `<button class="link" data-act="mkpBuild" style="align-self:flex-start">${ic('spark')} Or let Ember AI write it from your Instagram or website</button>`}`;
  else if (st.k === 'waiting')
    acts = `<div class="banner" id="mkpWait">${ic('lock')}<span>Your link and QR code appear here the moment your page opens. Sharing it now would show people “not found”.</span></div>
      <div class="mp-acts"><button class="btn ghost" data-act="wpPreview">${ic('screen')} Preview</button><button class="btn ghost" data-act="webOpen">${ic('edit')} Edit the page</button><button class="link" data-act="wpPublish" data-to="draft">Back to draft</button></div>`;
  else
    acts = `<div class="bz-link" id="mkpLink"><span class="ell small">${esc(webLink(p.slug).replace(/^https:\/\//, ''))}</span><button class="btn sm ghost" data-act="wpCopy">${ic('copy')} Copy</button></div>
      <div class="mp-acts"><button class="btn ember" data-act="mkpShare">${ic('send')} Share your link</button><button class="btn ghost" data-act="wpPics">${ic('image')} Pictures to share</button><button class="btn ghost" data-act="webOpen">${ic('edit')} Edit the page</button><button class="link" data-act="wpPublish" data-to="draft">Back to draft</button></div>`;
  const stateHtml = `<section class="card stack mp-state t-${st.tone}" id="mkpState" data-st="${st.k}" data-tour="biz.web">
    <div class="between"><h2>Your page</h2>${p && p.slug && st.k !== 'none' ? `<button class="btn sm ghost" data-act="cgPage">${ic('edit')} Name, photo, colour</button>` : ''}</div>
    <p class="mp-big" id="mkpStW">${esc(st.w)}</p><p class="small muted" id="mkpStL">${esc(st.line)}</p>
    <ol class="mp-track" aria-label="Where your page is">${track}</ol>${acts}</section>`;
  if (!p || !p.slug) return stateHtml + mkpBookCard();
  const f = figsByLink(WEB.links || [], WEB.figs || []);
  const figs =
    st.k === 'live'
      ? `<section class="card stack"><h2>Last ${WEB.days} days</h2><div class="bz-figs"><div><b class="tn">${f.total.v}</b><span class="tiny muted">Visits</span></div><div><b class="tn">${f.total.l}</b><span class="tiny muted">Enquiries from the page</span></div></div><button class="link" data-act="mkV" data-v="capture" style="align-self:flex-start">Which place brings people</button></section>`
      : '';
  const open = `<section class="card stack" id="mkpOpen"><button class="chk" id="bzOpen" data-act="bzOpen" aria-pressed="${p.open !== false ? 'true' : 'false'}"><span class="tb"></span><span>Taking enquiries</span></button><p class="tiny muted">Off, your page still opens and says you are not taking on new clients.</p>${
    st.k !== 'live'
      ? `<p class="tiny muted" id="mkpNow">Need a link today? People can already apply through Ember with <button class="link" data-act="cgPageCopy">your Ember link</button>. It opens in the Ember app, not on the web.</p>`
      : ''
  }</section>`;
  return `${stateHtml}${figs}${mkpBookCard()}${open}${wpDeepHtml()}`;
}
A.mkpPublish = async () => {
  const p = CG.page;
  if (!p) return;
  const missing = wpMissing(p);
  if (missing.length) return toast('Before you publish, add ' + missing.join(', ') + '.');
  const open = WEB.pub !== undefined ? WEB.pub : MH.live && MH.live.page === 'live';
  openSheet(
    `${sh('Publish your page?')}<div class="sheet-b stack"><p class="small">${
      open
        ? 'It goes live straight away: anyone with your link can open it, and its form sends enquiries to Sales.'
        : 'Your part is then done. Ember opens coach pages for everyone together; until that moment only you can see yours, with Preview, and there is no link to share yet.'
    }</p><p class="tiny muted">You can take it back to a draft at any time.</p></div><div class="sheet-f row" style="gap:var(--s2)"><button class="btn ghost" data-act="close">Not yet</button><button class="btn" data-act="mkpPublishGo" id="mkpPubGo">Publish</button></div>`,
  );
};
A.mkpPublishGo = async () => {
  const open = WEB.pub !== undefined ? WEB.pub : !!(MH.live && MH.live.page === 'live');
  const b = $('#mkpPubGo');
  if (b) b.disabled = true;
  closeSheet();
  await A.wpPublish({ to: 'published' });
  MH.live = undefined;
  mhLoad(true);
  // published while Ember's public pages are not open: what already works is said, with the way to share it
  const slug = CG.page && CG.page.slug;
  if (mnOn() && CG.page && CG.page.state === 'published' && !open && mqLeadOk())
    openSheet(
      `${sh('Your page is ready')}<div class="sheet-b stack" id="mqReady"><p>It opens to everyone once Ember switches public pages on. There is nothing more for you to do.</p><p>Your booking link works now, so people can pick a time for a free call today. Each one lands in Sales.</p><div class="bz-link"><span class="ell small">${esc(bookLink(slcBase(), slug, '').replace(/^https?:\/\//, ''))}</span></div></div><div class="sheet-f"><button class="btn" data-act="slcLinkCopy" data-u="${esc(bookLink(slcBase(), slug, ''))}" id="mqBkCopy">${ic('copy')} Copy booking link</button></div>`,
    );
};

/* ---------- sharing: only once the page is live ---------- */
A.mkpShare = () => {
  if (!mkpLiveOk()) return toast(mkpState().line);
  const links = (WEB.links || []).filter(l => !l.gone);
  openSheet(
    `${sh('Share your link')}<div class="sheet-b stack"><p class="small muted">A link for each place, so Capture can show which one brings people.</p>${links
      .map(
        l =>
          `<div class="mp-sh"><span class="stack" style="gap:2px;min-width:0"><b class="small ell">${esc(l.label)}</b><span class="tiny muted ell">${esc(wpCodeLink(l.code).replace(/^https:\/\//, ''))}</span></span><span class="row" style="gap:2px"><button class="icon-btn" data-act="wpLinkCopy" data-code="${esc(l.code)}" aria-label="Copy the link for ${esc(l.label)}">${ic('copy')}</button><button class="icon-btn" data-act="wpLinkMsg" data-code="${esc(l.code)}" aria-label="Copy ${esc(l.label)} for a message">${ic('chat')}</button><button class="icon-btn" data-act="wpQr" data-code="${esc(l.code)}" aria-label="QR code for ${esc(l.label)}">${ic('grid')}</button></span></div>`,
      )
      .join(
        '',
      )}${navigator.share ? `<button class="btn ghost" data-act="mkpShareNow">${ic('send')} Share from this device</button>` : ''}</div>`,
  );
};
A.mkpShareNow = () => {
  if (!mkpLiveOk() || !navigator.share) return;
  navigator.share({ title: CG.page.name, url: webLink(CG.page.slug) }).catch(() => {});
};

/* ---------- a first call, set up beside the page ---------- */
function mkpBookCard() {
  if (!coachingOn() || DEMO) return '';
  const st = MH.live ? MH.live.booking : undefined;
  if (st === undefined) return '';
  if (st !== 'none')
    return `<section class="card stack" id="mkpBook" data-st="${st}"><div class="between"><h2>A free first call</h2><span class="pill mp-st t-${st === 'live' ? 'good' : st === 'waiting' ? 'wait' : 'none'}">${esc(st === 'live' ? 'Bookable on your page' : st === 'waiting' ? 'Ready, not open yet' : 'Switched off')}</span></div><p class="small muted">${
      st === 'closed'
        ? 'Your call is set up in Sales but your booking page is switched off, so your page shows no times.'
        : 'Your page shows your next open times, and a tap books one in Ember. It lands in Sales at Call booked.'
    }</p><button class="btn sm ghost" data-act="mkpGo" data-to="calls" style="align-self:flex-start">Change it in Sales</button></section>`;
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return `<section class="card stack" id="mkpBook" data-st="none"><h2>Let people book a free first call</h2><p class="small muted">Your next open times go on your page, and the call is booked in Ember, not in another app.</p>
    <div class="f"><span>How long</span><div class="seg" role="group" aria-label="How long">${[15, 20, 30, 45]
      .map(
        n => `<button type="button" data-act="mkpLen" data-n="${n}" aria-pressed="${MPG.len === n}">${n} min</button>`,
      )
      .join('')}</div></div>
    <div class="f"><span>Which days</span><div class="mp-days">${days
      .map(
        (w, i) =>
          `<button type="button" class="chip" data-act="mkpDay" data-d="${i + 1}" aria-pressed="${MPG.days.includes(i + 1)}">${w}</button>`,
      )
      .join('')}</div></div>
    <div class="row" style="gap:var(--s3)"><label class="f">From<input class="inp" type="time" id="mkpFrom" data-on="mkpFrom" value="${MPG.from}"></label><label class="f">To<input class="inp" type="time" id="mkpTo" data-on="mkpTo" value="${MPG.to}"></label></div>
    <div class="mp-acts"><button class="btn" data-act="mkpBookGo" id="mkpBookGo">Set up my free call</button><button class="link" data-act="mkpBookRead">I use Calendly or another booking app</button></div></section>`;
}
A.mkpLen = d => {
  MPG.len = Number(d.n) || 20;
  render();
};
A.mkpDay = d => {
  const n = Number(d.d);
  MPG.days = MPG.days.includes(n) ? MPG.days.filter(x => x !== n) : [...MPG.days, n].sort();
  render();
};
I.mkpFrom = el => (MPG.from = el.value);
I.mkpTo = el => (MPG.to = el.value);
A.mkpBookGo = async () => {
  MPG.from = ($('#mkpFrom') || {}).value || MPG.from;
  MPG.to = ($('#mkpTo') || {}).value || MPG.to;
  if (!MPG.days.length) return toast('Choose at least one day.');
  if (!(MPG.from < MPG.to)) return toast('The end of your hours should be after the start.');
  const b = $('#mkpBookGo');
  if (b) b.disabled = true;
  // the week as Sales keeps it: hours by Postgres weekday, '0' is Sunday (the chips count Monday as 1, Sunday as 7)
  const week = {};
  for (const d of MPG.days) week[String(d % 7)] = [[MPG.from, MPG.to]];
  let tz = '';
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    tz = '';
  }
  try {
    const r = await mkRpc('sales_call_type_quick', {
      p_len: MPG.len,
      p_week: week,
      p_name: MPG.name || 'Free first call',
      p_desc: MPG.desc || '',
      p_tz: tz || null,
    });
    // Sales keeps hours already set: say so when what was chosen here did not replace them
    const kept = r && r.hours && JSON.stringify(r.hours) !== JSON.stringify({ ...r.hours, ...week });
    toast(
      kept
        ? 'Your free call is set up. It uses the hours you already have in Sales; change them there.'
        : 'Your free call is set up. Your page shows its next times.',
      'good',
    );
    MH.live = undefined;
    mhLoad(true);
  } catch (e) {
    if (b) b.disabled = false;
    // Sales' one-step set-up is not in place yet: its own calls set-up does the same, with every choice
    if (
      /sales_call_type_quick|PGRST202|does not exist|Could not find/i.test(String((e && (e.message || e.code)) || ''))
    ) {
      toast('Set your call up in Sales: it opens there with the same choices.');
      if (typeof A.slCallsEd === 'function') A.slCallsEd({});
      else A.mkpGo({ to: 'calls' });
    } else if (/too_many/.test(String((e && e.message) || '')))
      toast('You already have eight kinds of call. Remove one in Sales, then try again.');
    else toast(cgWhy(e));
  }
};
/* an outside booking page: its name, length and description are read so the call is made the same in Ember.
   Only what anyone can read is read; free times are never copied. */
A.mkpBookRead = () => {
  openSheet(
    `${sh('Bring your call into Ember')}<div class="sheet-b stack"><p class="small">Paste the link to your call on Calendly, Cal.com, TidyCal or similar. Ember reads its name, length and description and sets up the same call here, with your own hours.</p><label class="f">The link<input class="inp" id="mkpBookUrl" inputmode="url" placeholder="https://calendly.com/you/intro" autocapitalize="off"></label><p class="tiny muted" id="mkpBookNote"></p></div><div class="sheet-f"><button class="btn" data-act="mkpBookReadGo" id="mkpBookReadGo">Read it</button></div>`,
  );
};
A.mkpBookReadGo = async () => {
  const url = (($('#mkpBookUrl') || {}).value || '').trim(),
    note = $('#mkpBookNote'),
    b = $('#mkpBookReadGo');
  if (!/^https:\/\/\S{6,}$/.test(url)) return toast('That should be a link starting with https://');
  b.disabled = true;
  if (note) note.textContent = 'Reading';
  try {
    const res = await readContextLink(contextAccess, url);
    const got = bookingFromText(String(res.title || ''), String(res.text || ''));
    if (got.mins)
      MPG.len = [15, 20, 30, 45].reduce((a, n) => (Math.abs(n - got.mins) < Math.abs(a - got.mins) ? n : a), 20);
    MPG.name = got.name;
    MPG.desc = got.desc;
    closeSheet();
    render();
    toast(
      got.mins || got.name
        ? `Read: ${[got.name, got.mins ? got.mins + ' minutes' : ''].filter(Boolean).join(', ')}. Choose your days and hours, then Set up.`
        : 'Nothing about the call could be read there. Choose its length and hours here instead.',
    );
  } catch (e) {
    b.disabled = false;
    if (note)
      note.textContent =
        (e && ctxLinkWhy[e.code]) || 'That page could not be read. Choose the length and hours here instead.';
  }
};

/* ---------- build the page from where the coach is online ---------- */
A.mkpBuild = () => {
  MPG.err = '';
  MPG.busy = '';
  const p = CG.page;
  const name = (p && p.name) || P.coachName || '';
  openSheet(
    `${sh('Build your page with Ember AI')}<div class="sheet-b stack" id="mkpB">
      <p class="small">Show Ember AI where you are online and it writes your page in your own words. Nothing is published: it opens for you to read and change.</p>
      ${
        p && p.slug
          ? ''
          : `<div class="two"><label class="f">Your name<input class="inp" id="mkpName" maxlength="40" value="${esc(name)}"></label><label class="f">Your page’s address<input class="inp" id="mkpSlug" maxlength="30" value="${esc(mkpSlugOf(name))}" autocapitalize="off" spellcheck="false"><small class="muted">embertrain.com/ and this</small></label></div>`
      }
      <div class="f"><span>Screenshots of your Instagram</span><small class="muted">Your profile and two or three posts that sound like you. Up to four.</small><div class="mp-days" id="mkpShots">${mkpShotsHtml()}</div><input type="file" id="mkpShotF" accept="image/*" multiple class="hide"></div>
      <label class="f">A link to your Linktree, Stan, Beacons or website <span class="muted">optional</span><input class="inp" id="mkpUrl" inputmode="url" placeholder="https://linktr.ee/you" value="${esc(MPG.link)}" autocapitalize="off"><small class="muted">Ember reads what anyone can read there. It cannot read Instagram itself, which is why it asks for screenshots.</small></label>
      <label class="f">Anything else, in a few lines <span class="muted">optional</span><textarea class="inp" id="mkpWords" rows="3" maxlength="1200" placeholder="Who you coach, what you offer, how it works">${esc(MPG.words)}</textarea></label>
      <p class="tiny muted">Only what you add here goes to Ember AI. It never makes up a price, a result or a client, and each part of the draft says where it came from. One request of your Ember AI allowance.</p>
      <p class="small" id="mkpBErr" role="alert">${esc(MPG.err)}</p>
    </div><div class="sheet-f"><button class="btn" data-act="mkpBuildGo" id="mkpBuildGo">Write my page</button></div>`,
  );
};
const mkpSlugOf = name =>
  String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);
const mkpShotsHtml = () =>
  `${MPG.files
    .map(
      (f, i) =>
        `<span class="mp-shot"><span class="tiny ell">${esc(f.name)}</span><button class="icon-btn" data-act="mkpShotX" data-i="${i}" aria-label="Remove ${esc(f.name)}">${ic('x')}</button></span>`,
    )
    .join(
      '',
    )}${MPG.files.length < 4 ? `<button type="button" class="btn sm ghost" data-act="mkpShotAdd">${ic('image')} Add screenshots</button>` : ''}`;
A.mkpShotAdd = () => {
  const f = /** @type {HTMLInputElement} */ ($('#mkpShotF'));
  if (!f) return;
  f.onchange = () => {
    MPG.files = [...MPG.files, ...Array.from(f.files || []).filter(x => /^image\//.test(x.type))].slice(0, 4);
    f.value = '';
    const box = $('#mkpShots');
    if (box) box.innerHTML = mkpShotsHtml();
  };
  f.click();
};
A.mkpShotX = d => {
  MPG.files.splice(Number(d.i), 1);
  const box = $('#mkpShots');
  if (box) box.innerHTML = mkpShotsHtml();
};
A.mkpBuildGo = async () => {
  const say = w => {
    MPG.err = w;
    const e = $('#mkpBErr');
    if (e) e.textContent = w;
  };
  MPG.link = (($('#mkpUrl') || {}).value || '').trim();
  MPG.words = (($('#mkpWords') || {}).value || '').trim();
  if (!MPG.files.length && !MPG.link && MPG.words.length < 20)
    return say('Add a screenshot, a link, or a few lines about your coaching.');
  if (MPG.link && !/^https:\/\/\S{4,}$/.test(MPG.link)) return say('The link should start with https://');
  if (/instagram\.com/i.test(MPG.link))
    return say('Ember cannot read Instagram from a link. Add screenshots of your profile and posts instead.');
  const go = $('#mkpBuildGo');
  go.disabled = true;
  try {
    // no page yet: it is made first, as a draft, so the editor has somewhere to open
    if (!CG.page || !CG.page.slug) {
      const name = (($('#mkpName') || {}).value || '').trim(),
        slug = (($('#mkpSlug') || {}).value || '').trim().toLowerCase();
      if (!name) throw { say: 'Add your name.' };
      if (!/^[a-z0-9][a-z0-9-]{2,29}$/.test(slug))
        throw { say: 'The address needs 3 to 30 small letters, numbers or hyphens.' };
      go.textContent = 'Making your page…';
      const api = await cgApi();
      await api.savePage({ name, slug, open: true, state: 'draft' });
      CG.page = await api.myPage();
    }
    let text = MPG.words ? 'What the coach typed:\n' + MPG.words : '';
    if (MPG.link) {
      go.textContent = 'Reading your link';
      const res = await readContextLink(contextAccess, MPG.link);
      text += `\n\nThe words of their page at ${MPG.link}:\n` + String(res.text || '').slice(0, 6000);
    }
    go.textContent = 'Writing your page…';
    if (typeof memLoad === 'function') await memLoad().catch(() => {});
    const raw = await AI.sample.json(
      [
        'page_from_profile',
        { name: CG.page.name, avoid: typeof mcAvoid === 'function' ? mcAvoid() : 'none', text: text.trim() || 'none' },
      ],
      { cache: false, images: MPG.files.length ? await prepImages(MPG.files) : undefined },
    );
    const ok = pageDraftCheck(raw);
    if (!ok || !Object.keys(ok.page).length) throw { code: 'nothing' };
    closeSheet();
    MPG.files = [];
    MPG.link = MPG.words = '';
    await A.webOpen({ draft: ok });
  } catch (e) {
    go.disabled = false;
    go.textContent = 'Write my page';
    say(
      e && e.say
        ? e.say
        : e && e.code === 'taken'
          ? 'Someone else has that address. Try another.'
          : e && e.code === 'nothing'
            ? 'Ember AI could not find enough to write from. Add a screenshot of your profile or a few lines.'
            : e && ctxLinkWhy[e.code]
              ? ctxLinkWhy[e.code]
              : aiError(e),
    );
  }
};

/* ---------- Capture: every way in, then every source ---------- */
function mkpCapture() {
  if (MH.res === undefined || Date.now() - MH.at > 20000) mhLoad();
  if (coachingOn() && !DEMO && !WEB.asked) setTimeout(() => wpLoad(), 0);
  const res = mhData();
  const ways = mktWays({
    live: mhLiveNow(),
    rows: res ? res.rows : [],
    links: (WEB.links || []).filter(l => !l.gone).length,
    mags: typeof WPD !== 'undefined' && WPD.items ? (WPD.items.magnets || []).length : 0,
    refer: !!FEATURES.referLink,
    email: !!(MH.live && MH.live.email === 'live'),
    quizzes: typeof WPD !== 'undefined' && WPD.items ? (WPD.items.forms || []).filter(f => f.quiz && f.live).length : 0,
    hooks: cnCount(),
  });
  const cards = ways
    .map(
      w => `<div class="card stack mp-way" data-k="${w.k}" data-on="${w.st.on ? 1 : 0}"><div class="between"><b>${esc(w.t)}</b><span class="pill mp-st t-${w.st.tone}">${esc(w.st.w)}</span></div>
      ${typeof w.n === 'number' && w.n > 0 ? `<p class="small"><b class="tn">${w.n}</b> came in this way ${esc(mhPer().words)}</p>` : ''}
      <dl class="mp-dl"><dt class="tiny muted">Lands</dt><dd class="small">${esc(w.lands)}</dd><dt class="tiny muted">Then</dt><dd class="small">${esc(w.next)}</dd></dl>
      ${mkpWayAct(w)}</div>`,
    )
    .join('');
  return `<section class="stack" id="mkpWays" style="gap:var(--s2)"><div class="between"><h2>Every way people come in</h2></div><div class="mp-ways">${cards}</div></section>${mhLinks()}`;
}
function mkpWayAct(w) {
  if (MH.sample) return '';
  const b = (act, t, x = '') =>
    `<button class="btn sm ghost" data-act="${act}" ${x} style="align-self:flex-start">${t}</button>`;
  if (w.k === 'form')
    return CG.page && CG.page.slug ? b('mkV', 'Your page', 'data-v="page"') : b('mkpBuild', 'Build your page');
  if (w.k === 'booking')
    return b('mkpGo', w.st.on ? 'Calls in Sales' : 'Set it up', `data-to="${w.st.on ? 'calls' : 'build'}"`);
  if (w.k === 'freebie')
    return CG.page && CG.page.slug
      ? `<div class="row" style="gap:var(--s2);flex-wrap:wrap">${b('mfOpen', 'Make one from your Library')}${
          w.st.on ? b('mkV', 'Your downloads', 'data-v="page"') : b('wpMagOpen', 'Upload a PDF')
        }</div>`
      : '';
  if (w.k === 'links')
    return mkpLiveOk()
      ? b('mkpShare', 'Share a link')
      : `<p class="tiny muted">Your links appear once your page is live.</p>`;
  if (w.k === 'quiz')
    return CG.page && CG.page.slug
      ? b('wpFormOpen', w.st.on ? 'Make another' : 'Start from “What should I focus on?”', 'data-starter="1"')
      : b('mkpBuild', 'Build your page first');
  if (w.k === 'apps') return b('cnOpen', w.st.on ? 'Your connections' : 'Connect one');
  if (w.k === 'hand') return b('mkpGo', 'Add someone in Sales', 'data-to="sales"');
  return '';
}
