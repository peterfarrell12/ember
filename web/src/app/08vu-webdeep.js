/* ================= the coach's page, deepened: offers, questions, results, downloads, forms, pictures =================
   Build thread 38 (Marketing M4 to M6, M14, M17, M19, M22; plan "Coach page, deepened: the plan", approved by the
   owner as recommended on 15 December 2026). The rules are in webpage.js, the database's side in
   supabase/migrations/20270121100000_coach_page_deeper.sql, and the page a visitor reads in site/src/page.js.
   - Offers (up to three) and questions (up to ten) are written in the page's editor (A.webOpen). An offer's
     "from" figure is the coach's own words, and inside the phone apps it is neither shown nor asked for.
   - Results (up to six): the coach writes one about a client of theirs on Ember, and it goes on the page only
     once that client agrees to exactly those words in their app (wrAskCard, on Today, in the coach's box). The
     client can take it back under Your coach, and ending the coaching takes it off. The coach never sees a no as
     a no: it reads "Waiting for their answer".
   - Downloads and forms of their own, each at embertrain.com/<address>/<code>; each send makes a lead in Sales.
     A download's file is a PDF in the private coach-files bucket, reached only through a key that lasts a week.
   - Pictures to share: square, a story and a poster card, drawn here on the device with the QR code of a link.
     Nothing is stored or sent.
   - A coach in a team: "Show me on the team's page", off until they switch it on.
   Nothing here reads a client's figures, and nothing is sent to Ember AI. */
const WPD = { asked: false, results: null, items: null, team: undefined };

async function wpDeepLoad(force) {
  if (WPD.asked && !force) return;
  WPD.asked = true;
  try {
    const api = await cgApi();
    const [results, items, team] = await Promise.all([
      api.resultsMine().catch(() => []),
      api.pageItems().catch(() => null),
      api.teamListing().catch(() => null),
    ]);
    WPD.results = results || [];
    WPD.items = items && typeof items === 'object' ? items : { magnets: [], forms: [] };
    WPD.team = team || null;
  } catch (e) {
    WPD.results = WPD.results || [];
    WPD.items = WPD.items || { magnets: [], forms: [] };
    WPD.team = null;
  }
  if (S.tab === 'biz' || S.tab === 'mkt') render();
}
function wpDeepHtml() {
  if (!CG.page || !CG.page.slug) return '';
  if (!WPD.asked) setTimeout(() => wpDeepLoad(), 0);
  return wpResultsCard() + wpItemsCard() + wpTeamCard();
}
A.wpTog = (d, el) => el.setAttribute('aria-pressed', el.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
const wpOn = id => !!$(id) && $(id).getAttribute('aria-pressed') === 'true';
const wpVal = id => (($(id) && /** @type {HTMLInputElement} */ ($(id)).value) || '').trim();

/* ---------- offers and questions, inside the page's editor ---------- */
function wpPlansHtml() {
  const native = isNative();
  const rows = (WPE.plans || [])
    .map(
      (o, i) => `<div class="wp-plan card stack" data-i="${i}">
      <div class="between"><b class="small">Offer ${i + 1}</b><button class="icon-btn" data-act="wpPlanDrop" data-i="${i}" aria-label="Remove offer ${i + 1}">${ic('trash')}</button></div>
      <label class="f">Its name<input class="inp" data-pf="n" maxlength="40" value="${esc(o.n)}" placeholder="12 weeks online"></label>
      <label class="f">A line about it<input class="inp" data-pf="l" maxlength="120" value="${esc(o.l)}" placeholder="For anyone starting out or starting again"></label>
      <label class="f">What is in it<textarea class="inp" data-pf="pts" rows="3" placeholder="A programme built for you&#10;A check-in every week&#10;Messages any day">${esc((o.pts || []).join('\n'))}</textarea><small class="muted">A line each, six at most.</small></label>
      ${
        native
          ? ''
          : `<label class="f">From<input class="inp" data-pf="from" maxlength="30" value="${esc(o.from)}" placeholder="€149 a month"><small class="muted">Optional, in your own words. It shows on the web page only, never inside the Ember app.</small></label>`
      }
    </div>`,
    )
    .join('');
  return `<div class="stack wp-plans" id="wpPlans" style="gap:var(--s2)">${rows}${
    (WPE.plans || []).length < 3
      ? `<button class="btn sm ghost" data-act="wpPlanAdd" style="align-self:flex-start">${ic('plus')} Add an offer</button>`
      : ''
  }</div>`;
}
function wpPlansRead() {
  const box = $('#wpPlans');
  if (!box) return WPE.plans || [];
  return [...box.querySelectorAll('.wp-plan')].map((el, i) => {
    const v = k => {
      const f = el.querySelector(`[data-pf="${k}"]`);
      return f ? /** @type {HTMLInputElement} */ (f).value : null;
    };
    const was = (WPE.plans || [])[i] || {};
    return {
      n: v('n') || '',
      l: v('l') || '',
      pts: (v('pts') || '').split('\n'),
      from: v('from') === null ? was.from || '' : v('from'),
    };
  });
}
const wpPlansRedraw = () => {
  const box = $('#wpPlans');
  if (box) box.outerHTML = wpPlansHtml();
};
A.wpPlanAdd = () => {
  WPE.plans = wpPlansRead();
  if (WPE.plans.length >= 3) return;
  WPE.plans.push({ n: '', l: '', pts: [], from: '' });
  wpPlansRedraw();
};
A.wpPlanDrop = d => {
  WPE.plans = wpPlansRead();
  WPE.plans.splice(Number(d.i), 1);
  wpPlansRedraw();
};

/* the list sections: what each holds, said where it is placed */
function wpListBody(k) {
  if (k === 'faqs') return wpFaqsHtml();
  if (k === 'results') {
    const n = (WPD.results || []).filter(r => r.state === 'yes').length;
    return `<p class="tiny muted">${n ? `${n} result${n === 1 ? '' : 's'} your clients agreed to.` : 'Results show here once a client agrees to one.'} You ask from the Results card.</p>`;
  }
  return `<p class="tiny muted">The coaches in your team who chose to be on your page.</p>`;
}
function wpFaqsHtml() {
  const list = WPE.faqs || [];
  const rows = list
    .map(
      (f, i) =>
        `<div class="wp-faq stack" data-i="${i}"><div class="row" style="gap:var(--s2)"><input class="inp" data-ff="q" maxlength="120" value="${esc(f.q)}" placeholder="A question people ask" aria-label="Question ${i + 1}"><button class="icon-btn" data-act="wpFaqDrop" data-i="${i}" aria-label="Remove question ${i + 1}">${ic('trash')}</button></div><textarea class="inp" data-ff="a" rows="2" maxlength="600" placeholder="Your answer. A question with no answer is not shown." aria-label="Answer ${i + 1}">${esc(f.a)}</textarea></div>`,
    )
    .join('');
  const starters = FAQ_STARTERS.filter(q => !list.some(f => f.q === q));
  return `<div class="stack" id="wpFaqs" style="gap:var(--s2)">${rows}${
    list.length < 10
      ? `<div class="row wrap" style="gap:var(--s2)"><button class="btn sm ghost" data-act="wpFaqAdd">${ic('plus')} Add a question</button>${starters
          .map(q => `<button class="chip" data-act="wpFaqAdd" data-q="${esc(q)}">${esc(q)}</button>`)
          .join('')}</div>`
      : ''
  }</div>`;
}
function wpFaqsRead() {
  const box = $('#wpFaqs');
  if (!box) return WPE.faqs || [];
  return [...box.querySelectorAll('.wp-faq')].map(el => ({
    q: /** @type {HTMLInputElement} */ (el.querySelector('[data-ff="q"]')).value,
    a: /** @type {HTMLInputElement} */ (el.querySelector('[data-ff="a"]')).value,
  }));
}
const wpFaqsRedraw = () => {
  const box = $('#wpFaqs');
  if (box) box.outerHTML = wpFaqsHtml();
};
A.wpFaqAdd = d => {
  WPE.faqs = wpFaqsRead();
  if (WPE.faqs.length >= 10) return;
  WPE.faqs.push({ q: d.q || '', a: '' });
  wpFaqsRedraw();
  const last = [...document.querySelectorAll('#wpFaqs .wp-faq')].pop();
  const f = last && last.querySelector(d.q ? '[data-ff="a"]' : '[data-ff="q"]');
  if (f) /** @type {HTMLElement} */ (f).focus();
};
A.wpFaqDrop = d => {
  WPE.faqs = wpFaqsRead();
  WPE.faqs.splice(Number(d.i), 1);
  wpFaqsRedraw();
};

/* ---------- results: asked of a client, shown only with their yes ---------- */
function wpResultsCard() {
  const rs = WPD.results;
  const rows =
    rs === null
      ? `<p class="tiny muted">Reading your results…</p>`
      : rs.length
        ? rs
            .map(r => {
              const st = resultState(r.state);
              return `<div class="wp-r"><div class="wp-r-w"><span class="small">“${esc(r.words)}”</span><span class="tiny muted">${esc(r.who || r.client || '')}${r.fig ? ' · ' + esc(r.fig) : ''}${r.who && r.client && r.who !== r.client ? ' · asked of ' + esc(r.client) : ''}</span></div><span class="pill wp-rs wp-rs-${st.k}">${esc(st.w)}</span><span class="wp-l-a"><button class="icon-btn" data-act="wpResOpen" data-id="${r.id}" aria-label="Change this result">${ic('edit')}</button><button class="icon-btn" data-act="wpResDrop" data-id="${r.id}" aria-label="Remove this result">${ic('trash')}</button></span></div>`;
            })
            .join('')
        : `<p class="small muted">None yet. Write a result in a client’s own terms, and they are asked in their app whether it can go on your page.</p>`;
  return `<section class="card stack wp-res" id="wpRes">
    <div class="between"><h2>Results</h2>${rs && rs.length < 6 && wpResPeople().length ? `<button class="btn sm ghost" data-act="wpResOpen">${ic('plus')} Ask a client</button>` : ''}</div>
    <p class="tiny muted">A result goes on your page only once the client agrees to these exact words in their Ember app. They can take it back at any time, and it comes off when your coaching ends. Your page says each was shared by you and not checked by Ember.</p>
    ${rows}
  </section>`;
}
/* the clients a result can be asked of: an active link with an account, never the coach as their own client */
const wpResPeople = () => (CG.clients || []).filter(l => l.status === 'active' && l.client_id && !cgOwn(l));
A.wpResOpen = d => {
  const r = d && d.id ? (WPD.results || []).find(x => x.id === d.id) : null;
  const people = wpResPeople();
  if (!r && !people.length) return toast('Results are asked of a client with an Ember account. Add one first.');
  openSheet(
    `${sh(r ? 'Change this result' : 'Ask a client')}<div class="sheet-b stack" id="wrEd">
    ${
      r
        ? `<p class="small">Asked of <b>${esc(r.client || '')}</b>. Changing the words asks them again, and it is off your page until they agree.</p>`
        : `<label class="f">Which client<select class="inp" id="wrL">${people.map(l => `<option value="${l.id}"${d && d.link === l.id ? ' selected' : ''}>${esc(l.client_name || 'Client')}</option>`).join('')}</select></label>${d && d.what ? `<p class="tiny muted" id="wrFrom">From their win: ${esc(d.what)}. Write it as they would say it.</p>` : ''}`
    }
    <label class="f">The result, as it will read<textarea class="inp" id="wrW" rows="3" maxlength="200" placeholder="Down two dress sizes and running 5 km without stopping, after starting with no exercise at all.">${esc(r ? r.words : '')}</textarea><small class="muted">In plain words, and true. No link.</small></label>
    <label class="f">Shown as<input class="inp" id="wrWho" maxlength="40" value="${esc(r ? r.who : '')}" placeholder="Aoife, Galway"><small class="muted">Their name as they would like it shown. They see this before they agree.</small></label>
    <label class="f">A figure, if any<input class="inp" id="wrF" maxlength="30" value="${esc(r ? r.fig : '')}" placeholder="12 weeks"></label>
    <p class="tiny muted">Ember adds no photo, star or score. Nothing is shown until they say yes.</p>
    </div><div class="sheet-f"><button class="btn" id="wrGo" data-act="wpResSave" data-id="${r ? r.id : ''}">${r ? 'Save and ask again' : 'Ask them'}</button></div>`,
  );
};
A.wpResSave = async d => {
  const r = d.id ? (WPD.results || []).find(x => x.id === d.id) : null;
  const res = { words: wpVal('#wrW'), who: wpVal('#wrWho'), fig: wpVal('#wrF') };
  const why = resultWhy(res);
  if (why) return toast(why);
  const go = $('#wrGo');
  go.disabled = true;
  try {
    await (await cgApi()).resultPut(r ? r.id : null, r ? r.link_id : wpVal('#wrL'), res);
    closeSheet();
    await wpDeepLoad(true);
    toast('Asked. It goes on your page if they agree.', 'good');
  } catch (e) {
    go.disabled = false;
    toast(
      e && /too_many/.test(e.message || '')
        ? 'Six results is the most a page shows.'
        : e && /no_link|bad_link/.test(e.message || '')
          ? 'A result is only asked of a client of yours with an Ember account.'
          : cgWhy(e),
    );
  }
};
A.wpResDrop = async d => {
  try {
    await (await cgApi()).resultDrop(d.id);
    WPD.results = (WPD.results || []).filter(r => r.id !== d.id);
    render();
    toast('Removed. It is not on your page.');
  } catch (e) {
    toast(cgWhy(e));
  }
};

/* ---------- downloads and forms of their own ---------- */
const wpItemLink = code => (CG.page ? `${WEB_SITE}/${CG.page.slug}/${code}` : '');
const wpTaken = except =>
  [...((WPD.items && WPD.items.magnets) || []), ...((WPD.items && WPD.items.forms) || [])]
    .filter(x => x.id !== except)
    .map(x => x.code);
function wpItemsCard() {
  const it = WPD.items;
  const row = (x, kind) => {
    const st = itemState({ ...x, kind }, today());
    const figs =
      kind === 'magnet'
        ? `${x.sent || 0} asked · ${x.dl || 0} downloaded`
        : `${x.sent || 0} sent${x.cap ? ' of ' + x.cap : ''}${x.closes ? ' · closes ' + esc(x.closes) : ''}`;
    return `<div class="wp-i"><div class="wp-r-w"><b class="small ell">${esc(x.title)}</b><span class="tiny muted">${kind === 'magnet' ? 'Free download' : x.quiz ? 'Quiz' : 'Form'} · /${esc(x.code)} · ${figs}</span></div><span class="pill wp-rs wp-is-${st.k}">${esc(st.w)}</span><span class="wp-l-a">${x.live ? `<button class="icon-btn" data-act="wpItemCopy" data-code="${esc(x.code)}" aria-label="Copy the link to ${esc(x.title)}">${ic('copy')}</button>` : ''}<button class="icon-btn" data-act="${kind === 'magnet' ? 'wpMagOpen' : 'wpFormOpen'}" data-id="${x.id}" aria-label="Change ${esc(x.title)}">${ic('edit')}</button></span></div>`;
  };
  const mags = (it && it.magnets) || [],
    forms = (it && it.forms) || [];
  return `<section class="card stack wp-items" id="wpItems">
    <div class="between" style="flex-wrap:wrap;gap:var(--s2)"><h2>Downloads and forms</h2><span class="row" style="gap:var(--s2);flex-wrap:wrap">${mags.length < 10 ? `<button class="btn sm ghost" data-act="wpMagOpen">${ic('plus')} Free download</button>` : ''}${forms.length < 10 ? `<button class="btn sm ghost" data-act="wpFormOpen">${ic('plus')} Form</button><button class="btn sm ghost" data-act="wpFormOpen" data-starter="1">${ic('plus')} Quiz</button>` : ''}</span></div>
    <p class="tiny muted">A free guide people get by leaving their name and email, or a short form of its own, each at its own address and listed at the foot of your page. Every one sent makes a lead in Sales.</p>
    ${it === null ? `<p class="tiny muted">Reading…</p>` : mags.length + forms.length ? mags.map(x => row(x, 'magnet')).join('') + forms.map(x => row(x, 'form')).join('') : ''}
  </section>`;
}
A.wpItemCopy = d => wpShareOk() && copyText(wpItemLink(d.code), 'Link copied.');
const wpCodeField = (id, code) =>
  `<label class="f">Its address<span class="wp-addr"><span class="tiny muted ell">embertrain.com/${esc(CG.page.slug)}/</span><input class="inp" id="${id}" maxlength="40" value="${esc(code || '')}" placeholder="made from the title" autocapitalize="off" spellcheck="false"></span></label>`;
/* the code typed, else the one it has, else one made from the title */
function wpCodeOf(id, title, was, except) {
  const typed = wpVal(id).toLowerCase();
  if (typed) return itemCodeOk(typed) && !wpTaken(except).includes(typed) ? typed : null;
  return was || itemCode(title, wpTaken(except));
}
const wpItemErr = e =>
  e && e.code === 'taken'
    ? 'Another download or form has that address. Try another.'
    : e && e.code === 'too_many'
      ? 'Ten of each is the most a page has.'
      : e && e.code === 'no_file'
        ? 'Add the file before it goes live.'
        : cgWhy(e);

/* a download */
let WPM = { id: '', path: null, file_name: '', old: null, code: '' };
const wpMagFileHtml = () =>
  WPM.path
    ? `<span class="row" style="gap:var(--s3)"><span class="small ell">${ic('book')} ${esc(WPM.file_name || 'Your file')}</span><button class="link" data-act="wpMagPick">Change</button></span>`
    : `<button class="btn sm ghost" data-act="wpMagPick">${ic('upload')} Add a PDF</button>`;
A.wpMagOpen = d => {
  const m = d && d.id ? ((WPD.items && WPD.items.magnets) || []).find(x => x.id === d.id) : null;
  WPM = {
    id: m ? m.id : '',
    path: m ? m.path : null,
    file_name: m ? m.file_name : '',
    old: m ? m.path : null,
    code: m ? m.code : '',
  };
  openSheet(
    `${sh(m ? 'Your free download' : 'A free download')}<div class="sheet-b stack">
    <label class="f">Title<input class="inp" id="wmT" maxlength="80" value="${esc(m ? m.title : '')}" placeholder="Seven high-protein breakfasts"></label>
    <label class="f">A line about it<textarea class="inp" id="wmL" rows="2" maxlength="200" placeholder="Quick, cheap and under 400 kcal each.">${esc(m ? m.line : '')}</textarea></label>
    <div class="f"><span>The file</span><div id="wmF">${wpMagFileHtml()}</div><input type="file" id="wmFi" accept="application/pdf" class="hide"><small class="muted">A PDF of your own, up to 25 MB. People get a link to it by leaving their name and email; the link works for seven days.</small></div>
    ${wpCodeField('wmC', m ? m.code : '')}
    <label class="f">After they ask for it<input class="inp" id="wmX" maxlength="200" value="${esc(m ? m.thanks : '')}" placeholder="Your guide is ready below."></label>
    <button class="chk" id="wmLive" data-act="wpTog" aria-pressed="${m && m.live ? 'true' : 'false'}"><span class="tb"></span><span>Live on your page</span></button>
    </div><div class="sheet-f row" style="gap:var(--s2)">${m ? `<button class="btn ghost" style="width:auto" data-act="wpMagDrop" aria-label="Delete this download">${ic('trash')}</button>` : ''}<button class="btn" id="wmGo" data-act="wpMagSave">Save</button></div>`,
    true,
  );
  /** @type {HTMLInputElement} */ ($('#wmFi')).onchange = wpMagFile;
};
A.wpMagPick = () => /** @type {HTMLInputElement} */ ($('#wmFi')).click();
async function wpMagFile() {
  const f = /** @type {HTMLInputElement} */ ($('#wmFi'));
  const file = f.files && f.files[0];
  f.value = '';
  if (!file) return;
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) return toast('A download is a PDF.');
  if (file.size > 25e6) return toast('That file is over 25 MB.');
  $('#wmF').innerHTML = `<span class="tiny muted">Uploading…</span>`;
  try {
    const path = await (await cgApi()).fileUp(file, 'pdf', 'application/pdf');
    if (WPM.path && WPM.path !== WPM.old) (await cgApi()).filesDel([WPM.path]).catch(() => {});
    WPM.path = path;
    WPM.file_name = file.name.replace(/[^\w .()-]+/g, '').slice(0, 120) || 'download.pdf';
  } catch (e) {
    toast('That file could not be uploaded. Try again.');
  }
  if ($('#wmF')) $('#wmF').innerHTML = wpMagFileHtml();
}
A.wpMagSave = async () => {
  const title = wpVal('#wmT');
  if (!title) return toast('Give the download a title.');
  const code = wpCodeOf('#wmC', title, WPM.code, WPM.id);
  if (!code) return toast('An address is 2 to 40 letters, numbers or dashes, and not one you have used.');
  const live = wpOn('#wmLive');
  if (live && !WPM.path) return toast('Add the file before it goes live.');
  const go = $('#wmGo');
  go.disabled = true;
  try {
    const api = await cgApi();
    await api.magnetSave({
      id: WPM.id || undefined,
      code,
      title,
      line: wpVal('#wmL'),
      path: WPM.path,
      file_name: WPM.file_name,
      thanks: wpVal('#wmX'),
      live,
    });
    if (WPM.old && WPM.old !== WPM.path) api.filesDel([WPM.old]).catch(() => {});
    closeSheet();
    await wpDeepLoad(true);
    toast(live ? 'Saved. It is live on your page.' : 'Saved as a draft.', 'good');
  } catch (e) {
    go.disabled = false;
    toast(wpItemErr(e));
  }
};
A.wpMagDrop = async () => {
  if (!WPM.id) return;
  try {
    const api = await cgApi();
    await api.magnetDrop(WPM.id);
    const paths = [WPM.old, WPM.path].filter((p, i, a) => p && a.indexOf(p) === i);
    if (paths.length) api.filesDel(paths).catch(() => {});
    closeSheet();
    await wpDeepLoad(true);
    toast('Deleted. Its address now leads to your page.');
  } catch (e) {
    toast(cgWhy(e));
  }
};

/* a form of its own: up to five questions, never about health. A quiz is the same form with results
   (capture.js): each choice of a one-choice question points at a result, and the visitor is shown the one their
   answers chose most */
let WPF = { id: '', code: '', qs: [], quiz: null };
/* the choices of one question as typed, each with the result it points at */
function wpQrHtml(q) {
  if (!WPF.quiz) return '';
  const opts = (q.opts || []).map(o => String(o || '').trim()).filter(Boolean);
  if (!opts.length) return `<div class="wp-qr"></div>`;
  const res = WPF.quiz.results || [];
  const was = new Map((q.optsWas || q.opts || []).map((o, i) => [String(o || '').trim(), (q.r || [])[i]]));
  return `<div class="wp-qr stack" style="gap:var(--s1)"><span class="tiny muted">Each choice points to a result</span>${opts
    .map((o, i) => {
      const v = was.has(o) ? was.get(o) : -1;
      return `<label class="row wp-qr-r" style="gap:var(--s2)"><span class="small ell" style="flex:1">${esc(o)}</span><select class="inp" data-qr="${esc(o)}" aria-label="Which result ${esc(o)} points to" style="width:auto;max-width:55%"><option value="-1"${v >= 0 ? '' : ' selected'}>Choose a result</option>${res
        .map(
          (r, k) =>
            `<option value="${k}"${v === k ? ' selected' : ''}>${esc(`Result ${k + 1}${r.t ? ': ' + r.t : ''}`)}</option>`,
        )
        .join('')}</select></label>`;
    })
    .join('')}</div>`;
}
function wpQsHtml() {
  const rows = WPF.qs
    .map(
      (q, i) => `<div class="wp-q card stack" data-i="${i}">
      <div class="row" style="gap:var(--s2)"><input class="inp" data-qf="q" maxlength="120" value="${esc(q.q)}" placeholder="What would you most like help with?" aria-label="Question ${i + 1}"><button class="icon-btn" data-act="wpQDrop" data-i="${i}" aria-label="Remove question ${i + 1}">${ic('trash')}</button></div>
      <select class="inp" data-qf="k" data-on="wpQKind" aria-label="How question ${i + 1} is answered">${ITEM_Q_KINDS.map(([k, w]) => `<option value="${k}"${q.k === k ? ' selected' : ''}>${esc(w)}</option>`).join('')}</select>
      ${q.k === 'one' ? `<textarea class="inp" data-qf="opts" data-on="wpQOpts" rows="3" placeholder="Lose weight&#10;Get stronger&#10;Feel better" aria-label="The choices for question ${i + 1}">${esc((q.opts || []).join('\n'))}</textarea><small class="muted">A choice a line, two to six.</small>${wpQrHtml(q)}` : ''}
    </div>`,
    )
    .join('');
  return `<div class="stack" id="wfQs" style="gap:var(--s2)">${rows}${WPF.qs.length < 5 ? `<button class="btn sm ghost" data-act="wpQAdd" style="align-self:flex-start">${ic('plus')} Add a question</button>` : ''}</div>`;
}
function wpQsRead() {
  const box = $('#wfQs');
  if (!box) return WPF.qs;
  return [...box.querySelectorAll('.wp-q')].map(el => {
    const v = k => {
      const f = el.querySelector(`[data-qf="${k}"]`);
      return f ? /** @type {HTMLInputElement} */ (f).value : '';
    };
    const out = { q: v('q'), k: v('k') || 'text', opts: v('opts').split('\n') };
    const sel = [...el.querySelectorAll('[data-qr]')];
    if (sel.length) {
      const by = new Map(sel.map(x => [x.getAttribute('data-qr'), Number(/** @type {HTMLSelectElement} */ (x).value)]));
      out.r = out.opts.map(o => (by.has(String(o).trim()) ? by.get(String(o).trim()) : -1));
    }
    return out;
  });
}
const wpQsRedraw = () => {
  const box = $('#wfQs');
  if (box) box.outerHTML = wpQsHtml();
};
/* the choices changed: only the pointers under them are drawn again, so typing is not interrupted */
I.wpQOpts = el => {
  if (!WPF.quiz) return;
  const card = el.closest('.wp-q'),
    qr = card && card.querySelector('.wp-qr');
  if (!qr) return;
  const i = Number(card.getAttribute('data-i'));
  const now = wpQsRead()[i] || { opts: [] };
  qr.outerHTML = wpQrHtml(now);
};
/* the results of a quiz: two to four, each a title and a few words */
function wpQzHtml() {
  if (!WPF.quiz)
    return `<div class="f" id="wfRes"><span>A quiz</span><p class="tiny muted">Give it two to four results and point each choice at one, and people see the result their answers chose most as soon as they send it.</p><button class="btn sm ghost" data-act="wpQuizOn" style="align-self:flex-start">${ic('plus')} Make it a quiz</button></div>`;
  const res = WPF.quiz.results;
  return `<div class="f" id="wfRes"><span>Results</span><p class="tiny muted">Shown straight away: the one most of their choices point to, the first of any tied. They get no score. Keep away from promises of a result and from anything about health.</p>${res
    .map(
      (r, k) =>
        `<div class="card stack wp-res" data-k="${k}"><div class="row" style="gap:var(--s2)"><input class="inp" data-rf="t" maxlength="60" value="${esc(r.t)}" placeholder="Start with your food" aria-label="Result ${k + 1}"><button class="icon-btn" data-act="wpQzDrop" data-k="${k}" aria-label="Remove result ${k + 1}"${res.length <= 2 ? ' disabled' : ''}>${ic('trash')}</button></div><textarea class="inp" data-rf="x" rows="2" maxlength="400" placeholder="A few words on what this means for them" aria-label="What result ${k + 1} says">${esc(r.x)}</textarea></div>`,
    )
    .join(
      '',
    )}<div class="row" style="gap:var(--s2);flex-wrap:wrap">${res.length < QUIZ_MAX ? `<button class="btn sm ghost" data-act="wpQzAdd">${ic('plus')} Add a result</button>` : ''}<button class="btn sm ghost" data-act="wpQuizOff">Not a quiz</button></div></div>`;
}
function wpQzRead() {
  const box = $('#wfRes');
  if (!box || !WPF.quiz) return WPF.quiz;
  return {
    results: [...box.querySelectorAll('.wp-res')].map(el => ({
      t: /** @type {HTMLInputElement} */ (el.querySelector('[data-rf="t"]')).value,
      x: /** @type {HTMLTextAreaElement} */ (el.querySelector('[data-rf="x"]')).value,
    })),
  };
}
const wpQuizRedraw = () => {
  WPF.qs = wpQsRead();
  if (WPF.quiz) WPF.quiz = wpQzRead();
};
const wpQuizDraw = () => {
  const r = $('#wfRes');
  if (r) r.outerHTML = wpQzHtml();
  wpQsRedraw();
};
A.wpQuizOn = () => {
  wpQuizRedraw();
  WPF.quiz = {
    results: [
      { t: '', x: '' },
      { t: '', x: '' },
    ],
  };
  wpQuizDraw();
};
A.wpQuizOff = () => {
  wpQuizRedraw();
  WPF.quiz = null;
  WPF.qs = WPF.qs.map(q => ({ ...q, r: undefined }));
  wpQuizDraw();
};
A.wpQzAdd = () => {
  wpQuizRedraw();
  if (WPF.quiz && WPF.quiz.results.length < QUIZ_MAX) WPF.quiz.results.push({ t: '', x: '' });
  wpQuizDraw();
};
A.wpQzDrop = d => {
  wpQuizRedraw();
  if (!WPF.quiz || WPF.quiz.results.length <= QUIZ_MIN) return;
  const k = Number(d.k);
  WPF.quiz.results.splice(k, 1);
  // a choice that pointed at the removed result points nowhere; later ones move up one
  WPF.qs = WPF.qs.map(q => (Array.isArray(q.r) ? { ...q, r: q.r.map(v => (v === k ? -1 : v > k ? v - 1 : v)) } : q));
  wpQuizDraw();
};
A.wpQAdd = () => {
  wpQuizRedraw();
  if (WPF.qs.length >= 5) return;
  WPF.qs.push({ q: '', k: 'text', opts: [] });
  wpQsRedraw();
};
A.wpQDrop = d => {
  wpQuizRedraw();
  WPF.qs.splice(Number(d.i), 1);
  wpQsRedraw();
};
I.wpQKind = () => {
  wpQuizRedraw();
  wpQsRedraw();
};
A.wpFormOpen = d => {
  // a quiz from Ember's starter opens unsaved, with every word the coach's to change
  const starter = d && d.starter ? JSON.parse(JSON.stringify(QUIZ_STARTER)) : null;
  const f = starter
    ? { ...starter, id: '', code: wpTaken('').includes(starter.code) ? '' : starter.code, live: false }
    : d && d.id
      ? ((WPD.items && WPD.items.forms) || []).find(x => x.id === d.id)
      : null;
  WPF = {
    id: f ? f.id : '',
    code: f && !starter ? f.code : '',
    qs: f ? (f.qs || []).map(q => ({ ...q, opts: q.opts || [] })) : [],
    quiz: f && f.quiz ? JSON.parse(JSON.stringify(f.quiz)) : null,
  };
  openSheet(
    `${sh(starter ? 'A quiz' : f ? (f.quiz ? 'Your quiz' : 'Your form') : 'A form of its own')}<div class="sheet-b stack">
    <label class="f">Title<input class="inp" id="wfT" maxlength="80" value="${esc(f ? f.title : '')}" placeholder="January group: register your interest"></label>
    <label class="f">A line about it<textarea class="inp" id="wfL" rows="2" maxlength="200" placeholder="Eight weeks from 11 January. Twelve places.">${esc(f ? f.line : '')}</textarea></label>
    <div class="f"><span>Questions</span><p class="tiny muted">Everyone gives their name and email first. Up to five questions of your own after that. A form here never asks about health: once someone is your client, your consultation form does that.</p>${wpQsHtml()}</div>
    ${wpQzHtml()}
    ${wpCodeField('wfC', f ? f.code : '')}
    <label class="f">After they send it<input class="inp" id="wfX" maxlength="200" value="${esc(f ? f.thanks : '')}" placeholder="Thanks, I will be in touch this week."></label>
    <div class="row wrap" style="gap:var(--s3)"><label class="f" style="flex:1 1 140px">Closes after<input class="inp" type="date" id="wfD" value="${esc(f && f.closes ? f.closes : '')}"></label><label class="f" style="flex:1 1 140px">At most<input class="inp" type="number" id="wfN" min="1" max="10000" inputmode="numeric" value="${f && f.cap ? f.cap : ''}" placeholder="No limit"></label></div>
    <button class="chk" id="wfLive" data-act="wpTog" aria-pressed="${f && f.live ? 'true' : 'false'}"><span class="tb"></span><span>Live on your page</span></button>
    </div><div class="sheet-f row" style="gap:var(--s2)">${f ? `<button class="btn ghost" style="width:auto" data-act="wpFormDrop" aria-label="Delete this form">${ic('trash')}</button>` : ''}<button class="btn" id="wfGo" data-act="wpFormSave">Save</button></div>`,
    true,
  );
};
A.wpFormSave = async () => {
  const title = wpVal('#wfT');
  if (!title) return toast('Give the form a title.');
  const typed = wpQsRead().filter(q => String(q.q || '').trim());
  const resTyped = WPF.quiz ? wpQzRead() : null;
  const resWords = resTyped ? resTyped.results.map(r => r.t + ' ' + r.x).join(' ') : '';
  if (typed.some(q => HEALTH_RE.test(q.q + ' ' + (q.opts || []).join(' '))) || HEALTH_RE.test(resWords))
    return toast('A form here cannot ask about health. Your consultation form does that once they are a client.');
  const plain = cleanQs(typed);
  if (plain.length < typed.length) return toast('A question with one choice needs two to six choices.');
  const quiz = resTyped ? quizResultsClean(resTyped) : null;
  const qs = resTyped ? quizQs(typed, plain, quiz ? quiz.results.length : 0) : plain;
  if (resTyped) {
    const why = quizWhy(qs, quiz, resTyped.results);
    if (why) return toast(why);
  }
  const code = wpCodeOf('#wfC', title, WPF.code, WPF.id);
  if (!code) return toast('An address is 2 to 40 letters, numbers or dashes, and not one you have used.');
  const cap = Math.round(Number(wpVal('#wfN'))) || null;
  const go = $('#wfGo');
  go.disabled = true;
  try {
    await (
      await cgApi()
    ).formSave({
      id: WPF.id || undefined,
      code,
      title,
      line: wpVal('#wfL'),
      qs,
      thanks: wpVal('#wfX'),
      closes: wpVal('#wfD') || null,
      cap: cap && cap > 0 ? Math.min(cap, 10000) : null,
      live: wpOn('#wfLive'),
      quiz,
    });
    closeSheet();
    await wpDeepLoad(true);
    toast(wpOn('#wfLive') ? 'Saved. It is live on your page.' : 'Saved as a draft.', 'good');
  } catch (e) {
    go.disabled = false;
    toast(wpItemErr(e));
  }
};
A.wpFormDrop = async () => {
  if (!WPF.id) return;
  try {
    await (await cgApi()).formDrop(WPF.id);
    closeSheet();
    await wpDeepLoad(true);
    toast('Deleted. Its address now leads to your page.');
  } catch (e) {
    toast(cgWhy(e));
  }
};

/* ---------- a coach in a team: on the owner's page or not ---------- */
function wpTeamCard() {
  const t = WPD.team;
  if (!t) return '';
  return `<section class="card stack" id="wpTeam">
    <h2>On ${esc(t.team || 'your team')}’s page</h2>
    <button class="chk" id="wtOn" data-act="wpTeamFlip" aria-pressed="${t.listed ? 'true' : 'false'}"><span class="tb"></span><span>Show me on the team’s page</span></button>
    <label class="f">A line about you<input class="inp" id="wtLine" maxlength="120" value="${esc(t.line || '')}" placeholder="Strength and conditioning, mornings" data-on="wpTeamLine"></label>
    <p class="tiny muted">${t.slug ? `${esc(t.owner || 'The owner')}’s page shows your name, your photo and this line, and enquiries from it go to them.` : `${esc(t.owner || 'The owner')} has no page on the web yet. Your choice is kept for when they do.`} Off until you switch it on.</p>
  </section>`;
}
async function wpTeamPut(want, said) {
  if (!WPD.team) return;
  const line = wpVal('#wtLine');
  try {
    await (await cgApi()).teamListMe(want, line);
    WPD.team = { ...WPD.team, listed: want, line };
    if (said) toast(want ? 'You are on the team’s page.' : 'You are off the team’s page.');
  } catch (e) {
    toast(cgWhy(e));
  }
}
A.wpTeamFlip = (d, el) => {
  const want = el.getAttribute('aria-pressed') !== 'true';
  el.setAttribute('aria-pressed', want ? 'true' : 'false');
  wpTeamPut(want, true);
};
let wpTeamT = 0;
I.wpTeamLine = () => {
  clearTimeout(wpTeamT);
  wpTeamT = setTimeout(() => wpTeamPut(wpOn('#wtOn'), false), 800);
};

/* ---------- pictures to share (M14): drawn here, never stored or sent ---------- */
const WPP = { size: 'square', code: '', n: 0, url: '' };
A.wpPics = () => {
  if (!CG.page || !CG.page.slug || !wpShareOk()) return;
  const links = (WEB.links || []).filter(l => l.code && !l.gone);
  if (!WPP.code && links.some(l => l.code === 'qr')) WPP.code = 'qr';
  openSheet(
    `${sh('Pictures to share')}<div class="sheet-b stack" id="wppB">
    <div class="seg" role="group" aria-label="Size">${SHARE_SIZES.map(([k, w]) => `<button type="button" data-act="wpPicSize" data-k="${k}" aria-pressed="${WPP.size === k}">${esc(w)}</button>`).join('')}</div>
    <label class="f">Its QR code opens<select class="inp" id="wppL" data-on="wpPicLink"><option value="">Your page’s plain address</option>${links.map(l => `<option value="${esc(l.code)}"${WPP.code === l.code ? ' selected' : ''}>${esc(l.label)}</option>`).join('')}</select><small class="muted">Visits and enquiries from it are counted under that link.</small></label>
    <div class="wpp-pv" id="wppPv"><span class="tiny muted">Drawing…</span></div>
    <p class="tiny muted">Made from your page’s name, photo, colour and headline. It is made on this device and not kept anywhere.</p>
    </div><div class="sheet-f"><button class="btn" data-act="wpPicSave">Save the picture</button></div>`,
  );
  wpPicShow();
};
A.wpPicSize = d => {
  WPP.size = d.k;
  for (const b of document.querySelectorAll('#wppB .seg button')) {
    b.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (b).dataset.k === d.k));
  }
  wpPicShow();
};
I.wpPicLink = () => {
  WPP.code = wpVal('#wppL');
  wpPicShow();
};
async function wpPicShow() {
  const box = $('#wppPv');
  if (!box) return;
  const n = ++WPP.n; // a later choice wins over a drawing still under way
  try {
    const blob = await wpPicBlob();
    if (!$('#wppPv') || n !== WPP.n) return;
    if (WPP.url) URL.revokeObjectURL(WPP.url);
    const url = (WPP.url = URL.createObjectURL(blob));
    $('#wppPv').innerHTML = `<img src="${url}" alt="The picture as it will be saved">`;
  } catch (e) {
    if (n === WPP.n && $('#wppPv'))
      $('#wppPv').innerHTML = `<span class="tiny muted">The picture could not be drawn here.</span>`;
  }
}
const wpImg = src =>
  new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = src;
  });
/* light text on a dark colour, dark on a light one */
function wpInk(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return '#ffffff';
  const n = parseInt(m[1], 16),
    l = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return l > 0.6 ? '#14201a' : '#ffffff';
}
async function wpPicBlob() {
  const p = CG.page;
  const [, , W, H] = SHARE_SIZES.find(s => s[0] === WPP.size) || SHARE_SIZES[0];
  const link = webLink(p.slug, WPP.code || '');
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
    wide = H / W < 1.3;
  let y = m;
  // the coach's photo, round, where they have one
  const ph = Math.round(W * (wide ? 0.14 : 0.2));
  if (p.photo && photoOk(p.photo)) {
    const im = await wpImg(p.photo).catch(() => null);
    if (im) {
      c.save();
      c.beginPath();
      c.arc(m + ph / 2, y + ph / 2, ph / 2, 0, Math.PI * 2);
      c.clip();
      const s = Math.max(ph / im.width, ph / im.height);
      c.drawImage(im, m + (ph - im.width * s) / 2, y + (ph - im.height * s) / 2, im.width * s, im.height * s);
      c.restore();
      y += ph + Math.round(W * 0.04);
    }
  }
  c.fillStyle = ink;
  c.textBaseline = 'top';
  c.font = font(700, W * 0.05);
  c.fillText(p.name || '', m, y, W - 2 * m);
  y += Math.round(W * 0.075);
  const hs = W * (wide ? 0.068 : 0.085);
  c.font = font(700, hs);
  for (const line of wrapWords(p.headline || p.about || '', wide ? 26 : 20, wide ? 3 : 4)) {
    c.fillText(line, m, y, W - 2 * m);
    y += Math.round(hs * 1.18);
  }
  if (p.sub && !wide) {
    y += Math.round(W * 0.02);
    const ss = W * 0.04;
    c.font = font(400, ss);
    c.globalAlpha = 0.85;
    for (const line of wrapWords(p.sub, 40, 3)) {
      c.fillText(line, m, y, W - 2 * m);
      y += Math.round(ss * 1.3);
    }
    c.globalAlpha = 1;
  }
  // the QR code on white, at the foot: to the right on a square, across the middle on the tall ones
  const qs = Math.round(wide ? W * 0.34 : W * 0.46),
    qx = wide ? W - m - qs : Math.round((W - qs) / 2),
    qy = H - m - qs - (wide ? 0 : Math.round(W * 0.08));
  const pad = Math.round(qs * 0.06);
  c.fillStyle = '#ffffff';
  c.fillRect(qx - pad, qy - pad, qs + 2 * pad, qs + 2 * pad);
  // as a picture of its own an SVG needs its namespace, which the inline one leaves out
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
  c.font = font(600, W * (wide ? 0.034 : 0.04));
  const addr = `embertrain.com/${p.slug}`;
  if (wide) {
    c.textBaseline = 'bottom';
    c.fillText(addr, m, H - m, qx - pad - 2 * m);
  } else {
    c.textAlign = 'center';
    c.fillText(addr, W / 2, qy + qs + pad + Math.round(W * 0.03), W - 2 * m);
  }
  return new Promise((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('draw'))), 'image/png'));
}
A.wpPicSave = () => shareCard({ blob: wpPicBlob }, `ember-train-${CG.page.slug}-${WPP.size}`);

/* ================= the client's side: may their coach share this? ================= */
const WR = { asked: false, list: [] };
async function wrLoad() {
  WR.asked = true;
  try {
    WR.list = (await (await cgApi()).resultsAboutMe()) || [];
  } catch (e) {
    WR.list = [];
  }
  if (WR.list.length) render();
}
/* the newest one still waiting, in the coach's box on Today */
function wrAskCard() {
  if (!hasCoach() || LENS || !CG.coach || CG.coach.status !== 'active' || cgOwn(CG.coach)) return '';
  if (!WR.asked) {
    setTimeout(() => wrLoad(), 0);
    return '';
  }
  const r = WR.list.find(x => x.state === 'asked');
  if (!r) return '';
  const coach = r.coach || CG.coach.coach_name || 'Your coach';
  return `<section class="card stack" id="wrAsk"><div><div class="tiny muted">About your coaching</div><h2>May ${esc(coach)} share this on their page?</h2></div>
    <blockquote class="wr-q"><p class="small">“${esc(r.words)}”</p><span class="tiny muted">${esc(r.who || '')}${r.fig ? ' · ' + esc(r.fig) : ''}</span></blockquote>
    <p class="tiny muted">${esc(wrAskLine(coach))}</p>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="wrSay" data-id="${r.id}" data-say="yes">Yes, share it</button><button class="btn sm ghost" data-act="wrSay" data-id="${r.id}" data-say="no">No</button></div></section>`;
}
/* the words they agree to (version result-ask-1 in the database), drafted for the owner to check */
const wrAskLine = coach =>
  `If you say yes, these words go on ${coach}’s page at embertrain.com, exactly as written, under the name shown. Nothing else about you is shared. You can take it back at any time under Your coach. If you say no, ${coach} is not told, and it is not shown.`;
A.wrSay = async d => {
  try {
    await (await cgApi()).resultAnswer(d.id, d.say);
    const r = WR.list.find(x => x.id === d.id);
    if (r) r.state = d.say;
    render();
    toast(
      d.say === 'yes'
        ? 'Shared. You can take it back under Your coach.'
        : d.say === 'back'
          ? 'Taken back. It is off their page.'
          : 'Not shared.',
    );
    if (d.say === 'back' && $('#wrMine')) $('#wrMine').outerHTML = wrShareRow();
  } catch (e) {
    toast(cgWhy(e));
  }
};
/* under Your coach: what is on the coach's page with their yes, each with Take back */
function wrShareRow() {
  const yes = (WR.list || []).filter(x => x.state === 'yes');
  if (!yes.length || LENS) return WR.asked || !hasCoach() ? '' : (setTimeout(() => wrLoad(), 0), '');
  return `<div class="stack" id="wrMine" style="gap:6px"><b class="small">On ${esc(yes[0].coach || 'your coach')}’s page, with your yes</b>${yes
    .map(
      r =>
        `<div class="between" style="gap:var(--s2)"><span class="small">“${esc(r.words)}”</span><button class="btn sm ghost" data-act="wrSay" data-id="${r.id}" data-say="back">Take back</button></div>`,
    )
    .join('')}</div>`;
}
