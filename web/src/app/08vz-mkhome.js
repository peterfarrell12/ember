/* ================= Marketing's home: the Overview, and Links and sources as one report =================
   From "Marketing: the research and the improved feature set" (16 December 2026), Wave A, built at the owner's
   word without the usual approval step. The rules and every sentence are in marketing.js; the database's side
   is supabase/migrations/20270213100000_marketing_home.sql.
   - Marketing opens on Overview (mhHome): what is live in four words (mkt_live), the period in up to four
     figures, what brought people, the page, email, and next steps made by rules.
   - Links and sources (mhLinks) is one table from mkt_sources: a link followed from visit to enquiry, call and
     client. Every lead count in it is Sales' own (sales_figures split by link), and a row opens Sales showing
     those people.
   - An Ember admin has "Marketing: what keeps it off" under Settings, Account (mkt_admin_state).
   Nothing here reads a lead, a client or an address; nothing is sent to Ember AI; no usage count.
   Only with an account. */
const MH = {
  per: '30',
  live: undefined, // mkt_live's answer; null when it could not be read
  res: undefined, // mkt_sources' answer for the period
  key: '', // the period res was read for
  at: 0,
  loading: false,
  sample: false,
  adm: null,
};
const mhOn = () => typeof mkMailOn === 'function' && mkMailOn();
const mhToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const mhPer = () => mktPeriod(MH.per, mhToday());
const mhSrcName = k => (typeof srcWords === 'function' && srcWords(k)) || wpChWords(k) || k;
/** typed money is drawn on the web only, and only where the database gave it */
const mhCash = () => !isNative();

async function mhLoad(force) {
  if (MH.loading || !mhOn()) return;
  const p = mhPer(),
    key = p.from + ':' + p.to;
  if (!force && MH.res !== undefined && MH.key === key && Date.now() - MH.at < 20000) return;
  MH.loading = true;
  try {
    const [live, res] = await Promise.all([
      mkRpc('mkt_live').catch(() => null),
      mkRpc('mkt_sources', { p_from: p.from, p_to: p.to }).catch(() => null),
    ]);
    MH.live = live || null;
    MH.res = res && Array.isArray(res.rows) ? res : null;
  } catch (e) {
    MH.res = MH.res === undefined ? null : MH.res;
  }
  MH.key = key;
  MH.at = Date.now();
  MH.loading = false;
  if (S.tab === 'mkt' && !sheets.length) render();
}
/** what the screens draw from: the coach's own figures, or the sample while they asked for it */
const mhData = () => (MH.sample ? sampleMarketing(mhToday()) : MH.res);
const mhLiveNow = () => (MH.sample ? sampleMarketing(mhToday()).live : MH.live);

A.mhGo = d => {
  closeAll();
  if (!mhOn()) return A.tab({ tab: 'mkt' });
  MK.v = mktView(d.v, true);
  LS.set('ember:mkV', MK.v);
  MK.ed = MK.rep = null;
  if (d.sub) MK.sub = d.sub;
  if (S.tab !== 'mkt') return A.tab({ tab: 'mkt' });
  render();
};
A.mhSources = () => A.mhGo({ v: 'links' });
A.mhPer = d => {
  MH.per = MKT_PERIODS.some(x => x[0] === d.v) ? d.v : '30';
  MH.res = undefined;
  render();
};
A.mhSample = d => {
  MH.sample = !!d.on;
  render();
};
const mhSampleBar = () =>
  MH.sample
    ? `<div class="banner" id="mhSample">${ic('users')}<span><b>Sample.</b> These figures are invented to show what this page looks like once people start finding you. Nothing here is saved or counted. <button class="link" data-act="mhSample">Back to your own</button></span></div>`
    : '';
const mhPill = () => (MH.sample ? '<span class="pill gold">Sample</span>' : '');

/* ---------- what is live: four words, each opening its place ---------- */
function mhStrip() {
  const st = mhLiveNow();
  if (st === undefined) return '';
  const rows = mkLive(st);
  const waits = rows.some(r => r.st === 'waiting');
  return `<section class="mh-live" id="mkLive" aria-label="What is live" data-tour="mkt.live">${rows
    .map(
      r =>
        `<button type="button" class="mh-live-i" data-act="mhLiveGo" data-k="${r.k}" data-st="${r.st}"><span class="tiny muted">${esc(r.t)}</span><b class="small mh-t-${r.tone}">${esc(r.w)}</b></button>`,
    )
    .join('')}</section>${waits ? `<p class="tiny muted mh-live-n" id="mkLiveNote">${esc(MKT_NOT_OPEN)}</p>` : ''}`;
}
A.mhLiveGo = d => {
  if (MH.sample) return;
  if (d.k === 'page') return A.mhGo({ v: 'page' });
  if (d.k === 'form') return CG.page && CG.page.slug ? A.mhGo({ v: 'page' }) : A.cgPage();
  if (d.k === 'booking') return typeof A.slOpen === 'function' ? A.slOpen({ view: 'calls' }) : A.tab({ tab: 'biz' });
  if (d.k === 'email') return d.st === 'none' ? mhSender() : A.mhGo({ v: 'mail' });
};
const mhSender = () => (typeof A.mkSender === 'function' ? A.mkSender() : A.mhGo({ v: 'mail' }));

/* ---------- the Overview ---------- */
function mhHome() {
  if (MH.res === undefined || Date.now() - MH.at > 20000 || MH.key !== mhPer().from + ':' + mhPer().to) mhLoad();
  if (typeof mkLoad === 'function' && (MK.people === undefined || Date.now() - MK.at > 20000)) mkLoad();
  const res = mhData(),
    p = mhPer(),
    figs = mktFigures(res),
    top = ((res && res.rows) || []).filter(r => r.kind !== 'gone' && (r.leads > 0 || r.won > 0)).slice(0, 3),
    line = res ? mktSourcesLine(res, mhSrcName) : '';
  const figsHtml = figs.length
    ? `<section class="card stack" id="mhFigs"><div class="between"><h2>${esc(p.words.replace(/^./, c => c.toUpperCase()))}</h2>${mhPill()}${mhPerSeg()}</div><div class="mh-figs">${figs
        .map(
          f =>
            `<div data-k="${f.k}"><b class="tn">${f.n.toLocaleString('en-IE')}</b><span class="tiny muted">${esc(f.w)}</span></div>`,
        )
        .join(
          '',
        )}</div>${figs.some(f => f.k === 'visits') ? `<p class="tiny muted">Visits are counted, not people: the same person coming back counts again.</p>` : ''}</section>`
    : '';
  const topHtml = top.length
    ? `<section class="card stack" id="mhTop"><div class="between"><h2>What brought them</h2><button class="btn sm ghost" data-act="mhGo" data-v="links">See every source</button></div>${line ? `<p class="small" id="mhTopLine">${esc(line)}</p>` : ''}<div class="mh-top">${top
        .map(
          r =>
            `<div class="mh-top-r"><span class="mh-n"><b class="small ell">${esc(srcRowName(r, mhSrcName))}</b><span class="tiny muted ell">${esc(srcRowNote(r, mhSrcName))}</span></span><span class="small tn">${r.leads} ${r.leads === 1 ? 'enquiry' : 'enquiries'}</span><span class="small tn">${r.won} ${r.won === 1 ? 'client' : 'clients'}</span></div>`,
        )
        .join('')}</div></section>`
    : '';
  const next = MH.sample
    ? []
    : mkNext({
        live: MH.live,
        rows: MH.res ? MH.res.rows : [],
        waiting: salesWaiting(),
        contacts: Array.isArray(MK.people) ? MK.people.length : null,
        mail: true,
      });
  const nextHtml = next.length
    ? `<section class="card stack" id="mhNext"><h2>Next steps</h2>${next
        .map(
          n =>
            `<button type="button" class="mh-next" data-act="mhNextGo" data-to="${n.act}" data-k="${n.k}"><span><b class="small">${esc(n.t)}</b><span class="tiny muted">${esc(n.line)}</span></span>${ic('chev-r')}</button>`,
        )
        .join('')}</section>`
    : '';
  const ask =
    !MH.sample && MH.res !== undefined && !figs.length
      ? `<p class="small muted mh-ask" id="mhAsk">Nothing to count yet. <button class="link" data-act="mhSample" data-on="1">See a sample of this page</button></p>`
      : '';
  return `${mhSampleBar()}${mhStrip()}${figsHtml}${topHtml}${MH.sample ? '' : mhPageCard() + mhMailCard()}${nextHtml}${ask}`;
}
const mhPerSeg = () =>
  `<label class="mh-per"><select class="inp sm" id="mhPer" data-on="mhPer" aria-label="The period this covers">${MKT_PERIODS.map(
    ([k, w]) => `<option value="${k}"${MH.per === k ? ' selected' : ''}>${w}</option>`,
  ).join('')}</select></label>`;
I.mhPer = el => A.mhPer({ v: el.value });

A.mhNextGo = d => {
  const to = d.to;
  if (to === 'page') return CG.page && CG.page.slug ? A.mhGo({ v: 'page' }) : A.cgPage();
  if (to === 'sales') return typeof A.slOpen === 'function' ? A.slOpen({ view: 'today' }) : A.tab({ tab: 'biz' });
  if (to === 'links') return A.mhGo({ v: 'links' });
  if (to === 'calls') return typeof A.slOpen === 'function' ? A.slOpen({ view: 'calls' }) : A.tab({ tab: 'biz' });
  if (to === 'sender') return mhSender();
  if (to === 'contacts') return A.mkOpen({ sub: 'people' });
};

/* Your page, on the Overview: its state, its address, Copy and Edit. The page itself is one chip away. */
function mhPageCard() {
  const p = CG.page;
  if (!coachingOn() || !p || !p.slug) return '';
  const st = mkLive(MH.live).find(r => r.k === 'page'),
    link = webLink(p.slug);
  return `<section class="card stack" id="mhPage"><div class="between"><h2>Your page</h2><span class="pill ${st.tone === 'good' ? 'good' : ''}">${esc(st.w)}</span></div>
    <div class="bz-link"><span class="ell small">${esc(link.replace(/^https:\/\//, ''))}</span><button class="btn sm ghost" data-act="wpCopy">${ic('copy')} Copy</button><button class="btn sm ghost" data-act="wpPreview">${ic('screen')} Preview</button></div>
    ${wpShut() ? `<p class="tiny muted" id="mhShut">${esc(wpShut())}</p>` : ''}
    <div class="row wrap" style="gap:var(--s2)"><button class="btn sm ghost" data-act="webOpen">${ic('edit')} ${p.headline ? 'Edit the page' : 'Build the page'}</button><button class="btn sm ghost" data-act="mhGo" data-v="page">Open Your page</button></div></section>`;
}
/* Under "On the web": where the page's "Book a first call" goes now, and why. Ember's own booking once it is open
   (mkt_live says so), else the coach's outside link, else there is no button. */
function wpBookLine() {
  if (!mhOn()) return '';
  if (MH.live === undefined && !MH.loading) setTimeout(() => mhLoad(), 0);
  const st = MH.live && MH.live.booking,
    out = /^https:\/\//.test((CG.page && CG.page.book) || '');
  if (!st) return '';
  const say =
    st === 'live'
      ? 'goes to your booking page in Ember, and the call keeps the link the visitor came through.'
      : st === 'waiting'
        ? `${out ? 'goes to your own booking link for now' : 'is not shown yet'}. Your booking page in Ember is ready and takes over once it opens.`
        : out
          ? `goes to your own booking link. ${st === 'closed' ? 'Your booking page in Ember is switched off.' : 'Set up a kind of call in Sales and it can book in Ember instead.'}`
          : `is not shown: there is no booking link, and ${st === 'closed' ? 'your booking page in Ember is switched off' : 'no kind of call is set up in Sales'}.`;
  return `<p class="tiny muted" id="wpBookLine" data-st="${st}"><b>“Book a first call”</b> ${say} <button class="link" data-act="mhLiveGo" data-k="booking">Calls in Sales</button></p>`;
}
/* Email, on the Overview: who can be emailed today, what goes next and what went last. Drawn from what the
   Email pages already hold; nothing is drawn until there is a contact or a campaign. */
function mhMailCard() {
  const all = MK.all,
    camps = Array.isArray(MK.camps) ? MK.camps : [];
  if (!all && !camps.length) return '';
  const can = all ? Number(all.n) || 0 : 0,
    people = Array.isArray(MK.people) ? MK.people.length : 0;
  if (!people && !camps.length) return '';
  const next = camps
      .filter(c => c.state === 'scheduled' && c.send_at)
      .sort((a, b) => String(a.send_at).localeCompare(String(b.send_at)))[0],
    last = camps
      .filter(c => c.state === 'sent' || c.state === 'sending')
      .sort((a, b) => String(b.sent_at || b.send_at || '').localeCompare(String(a.sent_at || a.send_at || '')))[0];
  const row = (c, k) => {
    const s = campLine(c);
    return `<button type="button" class="mh-next" data-act="mkCamp" data-id="${esc(c.id)}"><span><b class="small ell">${esc(c.name || c.subject || 'A campaign')}</b><span class="tiny muted">${esc(k)} · ${esc(s.line || s.w)}</span></span>${ic('chev-r')}</button>`;
  };
  return `<section class="card stack" id="mhMail"><div class="between"><h2>Email</h2><button class="btn sm ghost" data-act="mhGo" data-v="mail">Open Email</button></div>
    ${people ? `<p class="small"><b class="tn">${can}</b> of your ${people} ${people === 1 ? 'contact' : 'contacts'} can be emailed today.${MK.ready && MK.ready !== 'ok' ? ` <span class="muted">${esc(readyLine(MK.ready))}</span>` : ''}</p>` : ''}
    ${next ? row(next, 'Next') : ''}${last ? row(last, 'Last') : ''}</section>`;
}

/* ---------- Links and sources: one table, a card a row on a phone ---------- */
function mhRows() {
  const res = mhData();
  if (!res) return [];
  const rows = res.rows.map(r => ({ ...r }));
  if (MH.sample) return rows;
  // what the page's own list knows since the report was read: a link just made, retired or brought back
  for (const l of WEB.links || []) {
    const r = rows.find(x => x.kind === 'link' && x.code === l.code);
    if (r) {
      r.gone = !!l.gone;
      r.label = l.label || r.label;
    } else if (!l.gone && res.role === 'owner')
      rows.push({
        kind: 'link',
        code: l.code,
        src: l.ch,
        label: l.label,
        visits: 0,
        leads: 0,
        booked: 0,
        showed: 0,
        won: 0,
        ...(res.total && 'collected' in res.total ? { collected: 0 } : {}),
      });
  }
  return rows.filter(r => !(r.kind === 'link' && r.gone && !srcRowAny(r)));
}
function mhLinks() {
  if (MH.res === undefined || Date.now() - MH.at > 20000 || MH.key !== mhPer().from + ':' + mhPer().to) mhLoad();
  if (coachingOn() && !DEMO && !WEB.asked) setTimeout(() => wpLoad(), 0);
  const res = mhData(),
    p = mhPer(),
    rows = mhRows(),
    cash = mhCash() && !!res && !!res.total && 'collected' in res.total,
    own = !res || res.role === 'owner',
    canLink = own && !MH.sample && coachingOn() && CG.page && CG.page.slug;
  const head = `<div class="between mh-bar"><div><h2>Links and sources</h2><p class="tiny muted">From ${esc(inDate(MH.sample ? res.from : p.from))} to ${esc(inDate(MH.sample ? res.to : p.to))} ${mhPill()}</p></div><div class="row" style="gap:var(--s2)">${MH.sample ? '' : mhPerSeg()}${canLink ? `<button class="btn sm ghost" data-act="wpLinkNew">${ic('plus')} New link</button>` : ''}</div></div>${canLink && wpShut() ? `<p class="tiny muted" id="mhLinksShut">${esc(wpShut())}</p>` : ''}`;
  if (res === undefined)
    return `<section class="card stack" id="mhLinks">${head}<p class="empty">Counting.</p></section>`;
  if (res === null)
    return `<section class="card stack" id="mhLinks">${head}<p class="empty">This could not be read just now. Check your connection.</p><button class="btn ghost" data-act="mhRetry" style="align-self:center">Try again</button></section>`;
  const line = mktSourcesLine({ rows, total: res.total }, mhSrcName);
  const any = rows.some(srcRowAny);
  const num = (n, w) =>
    `<span class="mh-c tn" data-w="${w}"><span class="mh-cw tiny muted">${w}</span>${typeof n === 'number' ? n.toLocaleString('en-IE') : '<span class="muted" aria-label="Not counted">–</span>'}</span>`;
  const body = rows
    .map((r, i) => {
      const open = MH.sample ? null : srcRowOpen(r, p),
        rate = r.kind === 'gone' ? null : mktRate(r.leads, r.visits),
        name = esc(srcRowName(r, mhSrcName)),
        live = r.kind === 'link' && !r.gone && !MH.sample && (WEB.links || []).some(l => l.code === r.code);
      return `<div class="mh-r${r.gone ? ' gone' : ''}" data-kind="${r.kind}" data-code="${esc(r.code || '')}" data-src="${esc(r.src)}">
        <span class="mh-n">${open ? `<button type="button" class="link small mh-open ell" data-act="mhRow" data-i="${i}" aria-label="Open ${name} in Sales">${name}</button>` : `<b class="small ell">${name}</b>`}<span class="tiny muted ell">${esc(srcRowNote(r, mhSrcName))}${rate === null ? '' : ` · ${rate}% of visits enquired`}</span></span>
        ${num(r.visits, 'Visits')}${num(r.leads, 'Enquiries')}${num(r.booked, 'Calls booked')}${num(r.showed, 'Showed')}${num(r.won, 'Clients')}${cash ? `<span class="mh-c tn" data-w="Collected"><span class="mh-cw tiny muted">Collected</span>${typeof r.collected === 'number' && r.collected ? esc(mhMoney(r.collected)) : '<span class="muted">–</span>'}</span>` : ''}
        <span class="mh-a">${
          live
            ? `<button class="icon-btn" data-act="wpLinkCopy" data-code="${esc(r.code)}" aria-label="Copy the link for ${name}">${ic('copy')}</button><button class="icon-btn" data-act="wpLinkMsg" data-code="${esc(r.code)}" aria-label="Copy ${name} for a message" title="Copy for a message">${ic('chat')}</button><button class="icon-btn" data-act="wpQr" data-code="${esc(r.code)}" aria-label="QR code for ${name}">${ic('grid')}</button><button class="icon-btn" data-act="wpLinkGone" data-code="${esc(r.code)}" aria-label="Retire ${name}">${ic('x')}</button>`
            : ''
        }</span></div>`;
    })
    .join('');
  const t = res.total || {};
  const foot = any
    ? `<div class="mh-r mh-tot"><span class="mh-n"><b class="small">Everything</b></span>${num(t.visits, 'Visits')}${num(t.leads, 'Enquiries')}${num(t.booked, 'Calls booked')}${num(t.showed, 'Showed')}${num(t.won, 'Clients')}${cash ? `<span class="mh-c tn" data-w="Collected"><span class="mh-cw tiny muted">Collected</span>${t.collected ? esc(mhMoney(t.collected)) : '<span class="muted">–</span>'}</span>` : ''}<span class="mh-a"></span></div>`
    : '';
  return `${mhSampleBar()}<section class="card stack mh-src${cash ? ' cash' : ''}" id="mhLinks" data-tour="mkt.sources">${head}
    ${line ? `<p class="small" id="mhLine">${esc(line)}</p>` : ''}
    ${
      rows.length
        ? `<div class="mh-tbl" id="mhTbl" role="group" aria-label="Sources"><div class="mh-r mh-h tiny muted" aria-hidden="true"><span class="mh-n">Source</span><span class="mh-c">Visits</span><span class="mh-c">Enquiries</span><span class="mh-c">Booked</span><span class="mh-c">Showed</span><span class="mh-c">Clients</span>${cash ? '<span class="mh-c">Collected</span>' : ''}<span class="mh-a"></span></div>${body}${foot}</div>`
        : `<p class="empty">Nobody has come in during ${esc(p.words)}.</p>`
    }
    <p class="tiny muted">A visit is counted only for a link or your page’s plain address, so only those rows have one. Visits are counted, not people. Enquiries, calls and clients are the same ones Sales counts${cash ? '; what was collected is what you typed in there' : ''}. A source’s name opens those people in Sales.</p>
    ${canLink ? `<p class="tiny muted">A link for each place you share your page shows which one brings people. To credit someone who sent a person your way, add <b>?by=</b> and their name to any link.</p>` : ''}
    <div class="row wrap" style="gap:var(--s3)">${any && !MH.sample ? `<button class="link" data-act="mhCsv">Export as a spreadsheet</button>` : ''}${!MH.sample && !any ? `<button class="link" data-act="mhSample" data-on="1" id="mhAskS">See a sample</button>` : ''}</div>
  </section>`;
}
const mhMoney = n => moneyWords(n, typeof slCur === 'function' ? slCur() : 'EUR');
A.mhRetry = () => {
  MH.res = undefined;
  MH.at = 0;
  render();
};
A.mhRow = d => {
  const r = mhRows()[Number(d.i)],
    to = r && srcRowOpen(r, mhPer());
  if (!to || typeof A.slOpen !== 'function') return;
  A.slOpen({ ...to, linkName: r.kind === 'link' ? r.label || r.code : '' });
};
A.mhCsv = () => {
  const res = mhData();
  if (!res) return;
  const p = mhPer(),
    csv = mktSourcesCsv({ rows: mhRows() }, mhSrcName, mhCash() && !!res.total && 'collected' in res.total);
  saveFile(`ember-sources-${p.from}-to-${p.to}.csv`, csv, 'text/csv');
};

/* ---------- Ember's own list of what keeps Marketing off (Settings, Account; admins only) ---------- */
const mhAdminOn = () => coachingOn() && !!WEB.admin;
const mhAdminRow = () =>
  mhAdminOn()
    ? stLink('mhAdmin', 'Marketing: what keeps it off', 'Pages, forms, booking and email, lock by lock', 'Admin')
    : '';
async function mhSiteKeys() {
  try {
    const r = await fetch('https://embertrain.com/_k', { cache: 'no-store', credentials: 'omit' });
    const j = await r.json();
    return {
      worker: j.worker === true,
      project: typeof j.project === 'boolean' ? j.project : null,
      match: typeof j.match === 'boolean' ? j.match : null,
    };
  } catch (e) {
    return { worker: null, project: null, match: null };
  }
}
A.mhAdmin = async () => {
  if (!mhAdminOn() && !campStand()) return;
  MH.adm = null;
  openSheet(`${sh('Marketing: what keeps it off')}<div class="sheet-b stack" id="mhAdm">${mhAdmHtml()}</div>`, true);
  try {
    const [st, keys] = await Promise.all([
      mkRpc('mkt_admin_state'),
      campStand() ? Promise.resolve(campStand().keys || {}) : mhSiteKeys(),
    ]);
    MH.adm = { st: st || {}, keys };
  } catch (e) {
    MH.adm = { failed: true };
  }
  if ($('#mhAdm')) $('#mhAdm').innerHTML = mhAdmHtml();
};
function mhAdmHtml() {
  const a = MH.adm;
  if (!a) return `<p class="small muted">Looking…</p>`;
  if (a.failed) return `<p class="small">That could not be read just now. Try again in a moment.</p>`;
  const v = {
    form: 'enquiry-1',
    take: 'download-1',
    ask: 'result-ask-1',
    news: NEWS_WORDING,
    lead: LEAD_CONSENT.v,
  };
  return `<p class="small muted">Everything a visitor can open or be sent stays off until each of these is in place. This page only reads: nothing here switches anything on, and no key is ever shown.</p>
    <div class="sln-adm" id="mhAdmRows">${mktAdminChecks(a.st, a.keys, v)
      .map(
        c =>
          `<div class="sln-adm-r" data-k="${c.k}" data-ok="${c.ok === null ? 'unknown' : c.ok ? 'yes' : 'no'}"><span class="pill ${c.ok ? 'good' : c.ok === null ? '' : 'gold'}">${c.ok ? 'On' : c.ok === null ? 'To check' : 'Off'}</span><div><b>${esc(c.t)}</b><p class="small">${esc(c.line)}</p><p class="tiny muted">Stops: ${esc(c.stops)}</p><p class="tiny muted">${esc(c.who)}</p></div></div>`,
      )
      .join('')}</div>
    <p class="tiny muted" id="mhAdmCounts">${esc(mktAdminCounts(a.st))}</p>`;
}
