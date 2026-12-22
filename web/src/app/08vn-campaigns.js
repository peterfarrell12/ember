/* ================= Email campaigns: a coach's contacts and the one email they send to a group =================
   Build thread 16 (owner's approval, 15 December 2026, of "Email campaigns: the plan":
   https://claude.ai/artifact/EUU7K5joVaEmuCADNQfPMJ, as recommended). On Marketing (tab `mkt`) a row of chips
   leads from Your page to Email, which holds Campaigns and Contacts.
   The words and rules are in campaigns.js; how an email is laid out is supabase/functions/_shared/campaign.js,
   the same file the `mail` server function uses, so the preview beside the editor is the email. Nothing here
   sends anything: the database decides who may be emailed (mkt_ functions, then email_add) and the `mail`
   function sends it. A client is a contact by name only: their address never reaches this file.
   Only with an account. */
const MK = {
  v: '',
  sub: 'camps',
  people: undefined,
  camps: undefined,
  fields: null,
  ready: '',
  at: 0,
  loading: false,
  q: '',
  f: { st: '', kind: '', tag: '' },
  ed: null, // the campaign open in the editor: { c, st: '' | 'saving' | 'saved' | 'err', ai, aud, audAt }
  rep: null, // the one whose report is open: { c, log, f }
  imp: null, // a list being brought in
  busy: '',
  pics: {}, // the stand-in's pictures, by path
};
/* The browser test stands in for the server with window.__campStand, honoured only in the device-only mode:
   never read it with an account */
const campStand = () => (!Store.durable && guided() && window.__campStand ? window.__campStand : null);
const campAcct = () => (!!(Store.durable && Store.uid) && !DEMO) || !!campStand();
/** whether Marketing has its Email pages: a coach with an account */
const mkMailOn = () => campAcct() && amCoach();
const mkView = () => (mkMailOn() ? mktView(MK.v || LS.get('ember:mkV') || 'home', true) : 'page');

/* ---------- the stand-in's answers: an in-memory list, just enough for the screens to be walked ---------- */
function campStandRpc(st, name, a) {
  st.people = st.people || [];
  st.camps = st.camps || [];
  const now = () => new Date().toISOString(),
    ver = c => JSON.stringify([c.subject, c.preview, c.fallback, c.blocks]),
    find = id => st.camps.find(c => c.id === id),
    rows = aud => {
      const x = audClean(aud);
      return st.people.filter(
        p =>
          (!x.ready || (p.rd || []).includes(x.ready)) &&
          (!x.only || x.only.includes(p.k)) &&
          (!x.who || p.kind === x.who) &&
          (!x.stages.length || x.stages.includes(p.stage)) &&
          (!x.src.length || x.src.includes(p.src)) &&
          (!x.tags.length || (p.tags || []).some(t => x.tags.includes(t))),
      );
    },
    shape = c => ({ ...c, tested: !!c.testedV && c.testedV === ver(c), testedV: undefined });
  // follow-up sets (08vn-sets.js)
  if (name.startsWith('mkt_set')) return setStandRpc(st, name, a, { find, shape });
  // addresses for other apps (08vz-mkcapture.js)
  if (name === 'mkt_contacts') return st.people.map(p => ({ ...p, consents: undefined, sent: undefined }));
  if (name === 'mkt_contact') {
    const p = st.people.find(x => x.k === a.p_k) || {};
    return {
      st: p.st || 'none',
      consents: p.consents || [],
      sent: p.sent || [],
      never: p.why ? { why: p.why, at: now() } : null,
    };
  }
  if (name === 'mkt_contact_save') {
    const p = a.p || {};
    let row = st.people.find(x => x.k === (p.k || 'e:' + String(p.email || '').toLowerCase()));
    if (!row) {
      row = {
        k: 'e:' + String(p.email).toLowerCase(),
        kind: 'own',
        own: true,
        first: p.first || '',
        last: p.last || '',
        email: String(p.email).toLowerCase(),
        tags: [],
        st: 'none',
        at: now(),
      };
      st.people.unshift(row);
    }
    if (p.tags) row.tags = p.tags;
    if (p.say && row.st === 'none' && row.kind !== 'client') {
      row.st = 'ok';
      row.consents = [{ what: 'marketing', agreed: true, how: 'coach', at: now(), said: { ...p.say, by: 'hand' } }];
    }
    return row.k;
  }
  if (name === 'mkt_contact_delete') {
    st.people = st.people.filter(p => p.k !== a.p_k);
    return null;
  }
  if (name === 'mkt_import') {
    const r = { added: 0, there: 0, stated: 0, never: 0, bad: 0 };
    for (const x of a.p.rows || []) {
      let row = st.people.find(p => p.email === x.email);
      if (row) r.there++;
      else {
        row = {
          k: 'e:' + x.email,
          kind: 'own',
          own: true,
          first: x.first,
          last: x.last,
          email: x.email,
          tags: x.tags || [],
          st: 'none',
          at: now(),
        };
        st.people.unshift(row);
        r.added++;
      }
      if (x.unsub || x.bounced) {
        row.st = x.unsub ? 'withdrawn' : 'suppressed';
        row.why = x.unsub ? 'unsub' : 'bounce';
        r.never++;
      } else if (a.p.say && row.st === 'none') {
        row.st = 'ok';
        row.consents = [
          { what: 'marketing', agreed: true, how: 'coach', at: now(), said: { ...a.p.say, by: 'import' } },
        ];
        r.stated++;
      }
    }
    return r;
  }
  if (name === 'mkt_audience') {
    const by = {};
    for (const p of rows(a.p_aud)) by[p.st] = (by[p.st] || 0) + 1;
    return { n: by.ok || 0, by, left: st.left ?? 200, cap: st.cap ?? 200, ready: st.ready || 'ok' };
  }
  // posts that go out by themselves (08vz-mktnew.js): the server's row a piece, as coach_post_put answers
  if (name === 'coach_posts_mine') return st.posts || { offered: false, connected: false, live: [], rows: [] };
  if (name === 'coach_post_put') {
    if (st.posts && st.posts.lost) throw new Error('Failed to fetch');
    const at = Date.parse(a.p.at || '');
    if (!st.posts) return { no: 'empty' };
    if (!(at > Date.now())) return { no: 'past' };
    st.posts.rows = st.posts.rows.filter(r => r.id !== a.p.id);
    st.posts.rows.push({ id: a.p.id, state: 'queued', at: a.p.at, words: a.p.words });
    st.posted = (st.posted || []).concat([a.p]);
    return { ok: true, auto: a.p.k === 'post' && (a.p.to || []).includes('ig') && !!a.p.pic };
  }
  if (name === 'coach_post_drop') {
    if (st.posts && st.posts.lost) throw new Error('Failed to fetch');
    if (st.posts) st.posts.rows = st.posts.rows.filter(r => r.id !== a.p_piece);
    return true;
  }
  // Marketing's home (08vz-mkhome.js): the report, the strip and the admin's list, as the seed gives them
  if (name === 'mkt_sources') {
    const src = st.sources || { rows: [], total: { visits: 0, leads: 0, booked: 0, showed: 0, won: 0 }, role: 'owner' };
    return { ...src, from: a.p_from, to: a.p_to };
  }
  if (name === 'mkt_live') return st.live || { page: 'none', form: 'none', booking: 'none', email: 'none', slug: '' };
  if (name === 'mkt_admin_state') {
    if (!st.admin) throw new Error('not_allowed');
    return st.admin;
  }
  if (name === 'mkt_campaigns') return st.camps.filter(c => !c.set_k).map(c => ({ ...shape(c), blocks: undefined }));
  if (name === 'mkt_campaign') return find(a.p_id) ? shape(find(a.p_id)) : null;
  if (name === 'mkt_campaign_save') {
    let c = find(a.p_id);
    if (!c) {
      c = {
        id: 'c' + (st.camps.length + 1) + Date.now().toString(36),
        name: '',
        subject: '',
        preview: '',
        blocks: [],
        fallback: 'there',
        aud: {},
        state: 'draft',
        created_at: now(),
        n: {},
        again_of: (a.p && a.p.again_of) || null,
      };
      st.camps.unshift(c);
    }
    if (!['draft', 'scheduled'].includes(c.state)) throw new Error('locked');
    if (c.set_k && ((st.sets || {})[c.set_k] || {}).on) throw new Error('locked');
    const was = ver(c);
    for (const k of ['name', 'subject', 'preview', 'blocks', 'fallback', 'aud']) if (a.p && k in a.p) c[k] = a.p[k];
    c.updated_at = now();
    if (c.state === 'scheduled' && ver(c) !== was) Object.assign(c, { state: 'draft', send_at: null });
    return shape(c);
  }
  if (name === 'mkt_campaign_delete') {
    st.camps = st.camps.filter(c => c.id !== a.p_id || !['draft', 'scheduled'].includes(c.state));
    return null;
  }
  if (name === 'mkt_campaign_test') {
    const c = find(a.p_id);
    if (!c.subject.trim() || !c.blocks.length) return { no: 'empty' };
    if (!st.reply) return { no: 'no_sender' };
    c.testedV = ver(c);
    st.tests = (st.tests || 0) + 1;
    return { id: st.tests, to: st.reply };
  }
  if (name === 'mkt_campaign_send') {
    const c = find(a.p_id);
    if (!c.subject.trim() || !c.blocks.length) return { no: 'empty' };
    if ((st.ready || 'ok') !== 'ok') return { no: st.ready };
    if (c.testedV !== ver(c)) return { no: 'no_test' };
    const all = rows(c.aud),
      ok = all.filter(p => p.st === 'ok');
    if (!ok.length) return { no: 'nobody' };
    if (a.p_at && +new Date(a.p_at) > Date.now() + 120000) {
      Object.assign(c, { state: 'scheduled', send_at: a.p_at });
      return { scheduled: a.p_at };
    }
    c.log = all.map(p => ({
      k: p.k,
      name: personName(p),
      email: p.kind === 'client' ? undefined : p.email,
      st: p.st === 'ok' ? 'delivered' : 'out',
      why: p.st === 'ok' ? undefined : p.st,
      at: now(),
    }));
    Object.assign(c, {
      state: 'sent',
      sent_at: now(),
      n: { to: ok.length, gone: ok.length, delivered: ok.length, out: all.length - ok.length },
    });
    return { to: ok.length, out: all.length - ok.length };
  }
  if (name === 'mkt_campaign_cancel') {
    const c = find(a.p_id);
    if (c.state === 'scheduled') Object.assign(c, { state: 'draft', send_at: null });
    return { stopped: 0 };
  }
  if (name === 'mkt_campaign_log') return (find(a.p_id) || {}).log || [];
  if (name === 'mkt_fields') return st.fields || { coach: 'Dara Coach', slug: 'dara', book: '' };
  return null;
}
async function mkRpc(name, args) {
  const st = campStand();
  if (st) return campStandRpc(st, name, args || {});
  const { data, error } = await (await supabaseClient()).rpc(name, args || {});
  if (error) throw error;
  return data;
}
const mkDraw = () => ['mkt', 'ccal'].includes(S.tab) && !sheets.length && render();
const mkErr = e => sendWhy(String((e && e.message) || '').match(/[a-z_]+$/)?.[0] || '');

async function mkLoad(force) {
  if (MK.loading || !campAcct()) return;
  if (!force && MK.people !== undefined && Date.now() - MK.at < 20000) return;
  MK.loading = true;
  const asked = Date.now();
  try {
    const [people, camps, fields, aud] = await Promise.all([
      mkRpc('mkt_contacts'),
      mkRpc('mkt_campaigns'),
      mkRpc('mkt_fields'),
      mkRpc('mkt_audience', { p_aud: {} }),
    ]);
    MK.people = Array.isArray(people) ? people : [];
    MK.camps = Array.isArray(camps) ? camps : [];
    MK.campsAt = Array.isArray(camps) ? asked : 0;
    MK.fields = fields || {};
    MK.ready = (aud && aud.ready) || '';
    MK.all = aud || null;
  } catch (e) {
    if (MK.people === undefined) MK.people = null;
  }
  MK.at = Date.now();
  MK.loading = false;
  mkDraw();
}
/* the Sales area's names for its stages, where it is there */
// eslint-disable-next-line no-undef
const mkStages = () => (typeof SLS !== 'undefined' && Array.isArray(SLS.stages) ? SLS.stages : []);
const mkStageName = k =>
  (mkStages().find(s => s.k === k) || { n: String(k || '').replace(/^./, c => c.toUpperCase()) }).n;
const mkSrcName = k => (typeof srcWords === 'function' && srcWords(k)) || k;

/* ---------- the chips on Marketing, and the Email page ---------- */
A.mkV = ({ v }) => {
  // Grow opens on whichever of its two pages was open last
  if (v === 'grow') v = LS.get('ember:mkGrow') === 'mail' && mkMailOn() ? 'mail' : 'content';
  if (v === 'content' || v === 'mail') LS.set('ember:mkGrow', v);
  MK.v = v;
  LS.set('ember:mkV', v);
  MK.ed = MK.rep = null;
  render();
};
A.mkSub = ({ v }) => {
  MK.sub = v;
  render();
};
A.mkRetry = () => {
  MK.people = undefined;
  MK.at = 0;
  render();
};
A.mkSender = () => A.stOpen({ sec: 'mail' });
/**
 * Email, opened from elsewhere: A.mkOpen({ sub: 'people' | 'camps', tag }), or with { aud } (a group's
 * choices, as Sales' "Email this group" hands over) to start a campaign for that group.
 */
A.mkOpen = (d = {}) => {
  closeAll();
  // Capture, and the tracked links on it, are a tab of their own
  if (d.sub === 'links' || d.sub === 'capture') {
    A.tab({ tab: 'mkt' });
    return A.mkV({ v: 'capture' });
  }
  MK.v = 'mail';
  MK.sub = d.sub === 'people' || d.sub === 'sets' ? d.sub : 'camps';
  MK.ed = MK.rep = null;
  if (d.tag) MK.f = { st: '', kind: '', tag: d.tag };
  MK.nextAud = d.aud && mkMailOn() ? audClean(d.aud) : null;
  if (S.tab !== 'mkt') A.tab({ tab: 'mkt' });
  else render();
  if (MK.nextAud) setTimeout(() => MK.nextAud && A.mkNew(), 60);
};
const mkPill = s => `<span class="mk-st t-${s.tone}">${esc(s.w)}</span>`;

function mkMail() {
  if (MK.people === undefined || Date.now() - MK.at > 20000) mkLoad();
  // eslint-disable-next-line no-undef
  if (typeof slLoad === 'function' && typeof SLS !== 'undefined' && SLS.home === undefined) slLoad();
  if (MK.people === undefined) return `<section class="card"><p class="empty">Opening your contacts</p></section>`;
  if (MK.people === null)
    return `<section class="card stack"><p class="empty">Your contacts could not be opened. Check your connection and try again.</p><button class="btn ghost" data-act="mkRetry" style="align-self:center">Try again</button></section>`;
  if (MK.ed) return mkEditor();
  if (MK.rep) return mkReport();
  const sub = (v, l, n) =>
    `<button type="button" role="tab" data-act="mkSub" data-v="${v}" aria-selected="${MK.sub === v}" aria-pressed="${MK.sub === v}">${l}${n ? ` <span class="tn mk-n">${n}</span>` : ''}</button>`;
  const why = readyLine(MK.ready);
  return `${
    why
      ? `<div class="banner mk-why" id="mkWhy">${ic('alert')}<span>${esc(why)} ${MK.ready === 'no_sender' || MK.ready === 'paused' ? `<button class="link" data-act="mkSender">Open your Email sender</button>` : ''}</span></div>`
      : ''
  }<div class="mk-bar"><div class="seg mk-subs" role="tablist" aria-label="Email">${sub('camps', 'Campaigns', MK.camps.length)}${sub('sets', 'Follow-ups', 0)}${sub('people', 'Contacts', MK.people.length)}</div><button class="link mk-snd" data-act="mkSender">${ic('sliders')} Email sender</button></div>${MK.sub === 'people' ? mkPeople() : MK.sub === 'sets' ? mkSetsHtml() : mkCamps()}`;
}

/* ================= contacts ================= */
function mkPeople() {
  const all = MK.people,
    list = peopleFilter(all, { q: MK.q, ...MK.f }),
    tags = tagsOf(all),
    can = all.filter(p => p.st === 'ok').length,
    desk = coDesk(),
    acts = `<div class="row mk-acts"><button class="btn sm ghost" data-act="mkImport" id="mkImportBtn">${ic('upload')} Bring in a list</button><button class="btn sm ember" data-act="mkAdd" id="mkAddBtn">${ic('plus')} Add a contact</button></div>`;
  if (!all.length)
    return `<section class="card stack mk-empty" id="mkPeople"><h2>Contacts</h2><p class="small">Everyone you hold an email for, in one list: your leads from Sales, your clients, and people you bring in from a list of your own. Each person shows whether they have agreed to your email, and how.</p><p class="small muted">Nobody is here yet. A lead appears when someone enquires, and a client when they join. You can also bring in a list you already have.</p>${acts}</section>`;
  const fchip = ([v, l]) =>
    `<button type="button" class="mk-chip" data-act="mkF" data-k="st" data-v="${v}" aria-pressed="${MK.f.st === v}">${l}</button>`;
  const kinds = ['lead', 'client', 'own'].filter(k => all.some(p => p.kind === k));
  const head = `<div class="between mk-ph"><div><h2>Contacts</h2><p class="small muted" id="mkCan">${all.length} ${all.length === 1 ? 'person' : 'people'}. ${can} can be emailed.</p></div>${acts}</div>
    <div class="mk-find"><label class="sl-q mk-q">${ic('search')}<input type="search" id="mkQ" data-on="mkQ" placeholder="Search by name, email or tag" value="${esc(MK.q)}" aria-label="Search your contacts" autocomplete="off"></label>
    ${kinds.length > 1 ? `<select class="inp mk-sel" data-on="mkFKind" aria-label="Which kind of contact"><option value="">Leads, clients and your list</option>${kinds.map(k => `<option value="${k}" ${MK.f.kind === k ? 'selected' : ''}>${k === 'own' ? 'Your list' : KIND_WORDS[k] + 's'}</option>`).join('')}</select>` : ''}
    ${tags.length ? `<select class="inp mk-sel" data-on="mkFTag" aria-label="Tag"><option value="">Any tag</option>${tags.map(t => `<option ${MK.f.tag === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` : ''}</div>
    <div class="mk-chips" role="group" aria-label="Whether they can be emailed">${PEOPLE_F.map(fchip).join('')}</div>`;
  return `<section class="card mk-people" id="mkPeople">${head}<div id="mkRows">${mkPeopleRows(list, desk)}</div></section>`;
}
const mkKindCell = p =>
  `${KIND_WORDS[p.kind] || ''}${p.stage ? ` · ${esc(mkStageName(p.stage))}` : ''}${p.src ? ` · ${esc(mkSrcName(p.src))}` : ''}`;
const mkMailCell = p =>
  p.kind === 'client' ? `<span class="muted">Their account’s address, kept private</span>` : esc(p.email || '');
function mkPeopleRows(list, desk) {
  if (!list.length)
    return `<p class="empty">Nobody matches. <button class="link" data-act="mkFClear">Show everyone</button></p>`;
  const shown = list.slice(0, 300),
    more =
      list.length > shown.length
        ? `<p class="tiny muted mk-more">The first 300 of ${list.length}. Search or filter to find the rest.</p>`
        : '',
    tags = p =>
      (p.tags || [])
        .slice(0, 4)
        .map(t => `<span class="mk-tag">${esc(t)}</span>`)
        .join('') + ((p.tags || []).length > 4 ? `<span class="mk-tag">+${p.tags.length - 4}</span>` : '');
  if (desk)
    return `<div class="mk-tblw"><table class="mk-tbl"><thead><tr><th>Name</th><th>Email</th><th>Who they are</th><th>Tags</th><th>Your email</th></tr></thead><tbody>${shown
      .map(
        p =>
          `<tr data-act="mkPerson" data-k="${esc(p.k)}" tabindex="0"><td><b class="ell">${esc(personName(p))}</b></td><td class="ell">${mkMailCell(p)}</td><td>${mkKindCell(p)}</td><td>${tags(p)}</td><td>${mkPill(standing(p))}</td></tr>`,
      )
      .join('')}</tbody></table></div>${more}`;
  return `<div class="mk-rows">${shown
    .map(
      p =>
        `<button class="mk-row" data-act="mkPerson" data-k="${esc(p.k)}"><span class="mk-row-t"><b class="ell">${esc(personName(p))}</b>${mkPill(standing(p))}</span><span class="small muted ell">${p.kind === 'client' ? 'Client' : esc(p.email || '')}${p.kind !== 'client' ? ' · ' + mkKindCell(p) : p.stage ? ' · ' + esc(mkStageName(p.stage)) : ''}</span>${(p.tags || []).length ? `<span class="mk-row-g">${tags(p)}</span>` : ''}</button>`,
    )
    .join('')}</div>${more}`;
}
function mkRowsPaint() {
  const box = $('#mkRows');
  if (box) box.innerHTML = mkPeopleRows(peopleFilter(MK.people, { q: MK.q, ...MK.f }), coDesk());
}
I.mkQ = el => {
  MK.q = el.value;
  mkRowsPaint();
};
I.mkFKind = el => {
  MK.f.kind = el.value;
  mkRowsPaint();
};
I.mkFTag = el => {
  MK.f.tag = el.value;
  mkRowsPaint();
};
A.mkF = ({ k, v }) => {
  MK.f[k] = v;
  render();
};
A.mkFClear = () => {
  MK.q = '';
  MK.f = { st: '', kind: '', tag: '' };
  render();
};
document.addEventListener('keydown', e => {
  const tr = /** @type {HTMLElement} */ (e.target);
  if (e.key === 'Enter' && tr.matches && tr.matches('.mk-tbl tr[data-act]')) A[tr.dataset.act](tr.dataset, tr);
});

/* the statement a coach makes about how people agreed: the same fields for one person and for a list */
function mkSayHtml(many) {
  return `<div class="mk-say" id="mkSay"><div class="grp">How ${many ? 'these people' : 'they'} agreed to your email</div>
    <label class="f">How<select class="inp" id="mkSayHow"><option value="">Choose</option>${SAY_HOW.map(([k, w]) => `<option value="${k}">${esc(w)}</option>`).join('')}</select></label>
    <label class="f">When<input class="inp" id="mkSayWhen" maxlength="40" placeholder="Such as “2025 to 2026” or “at the March workshop”" autocomplete="off"></label>
    <label class="f">Anything that would help you show it later (optional)<input class="inp" id="mkSayNote" maxlength="200" placeholder="Such as the name of the form or the list it came from" autocomplete="off"></label>
    <button class="chk" id="mkSayYes" data-act="mkSayYes" aria-pressed="false"><span class="tb"></span><span>${esc(many ? IMPORT_SAY : IMPORT_SAY.replace('each of these people', 'this person'))}</span></button>
    <p class="tiny muted">${esc(IMPORT_NOTE)}</p></div>`;
}
A.mkSayYes = (d, el) => el.setAttribute('aria-pressed', el.getAttribute('aria-pressed') !== 'true');
const mkSayRead = () =>
  sayClean({
    how: ($('#mkSayHow') || {}).value,
    when: ($('#mkSayWhen') || {}).value,
    note: ($('#mkSayNote') || {}).value,
    yes: !!$('#mkSayYes') && $('#mkSayYes').getAttribute('aria-pressed') === 'true',
  });

/* ---------- one person ---------- */
A.mkPerson = async ({ k }) => {
  const p = (MK.people || []).find(x => x.k === k);
  if (!p) return;
  openSheet(`${sh(personName(p))}<div class="sheet-b stack" id="mkOne"><p class="empty">Opening</p></div>`);
  let one = null;
  try {
    one = await mkRpc('mkt_contact', { p_k: k });
  } catch (e) {}
  const box = $('#mkOne');
  if (!box) return;
  if (!one)
    return void (box.innerHTML = `<p class="empty">This could not be opened. Check your connection and try again.</p>`);
  const s = standing({ st: one.st, why: one.never && one.never.why }),
    client = p.kind === 'client',
    can = !client && ['none', 'wait'].includes(one.st);
  MK.one = { k, tags: [...(p.tags || [])] };
  box.innerHTML = `<div class="mk-one-h">${mkPill(s)}<span class="small muted">${mkKindCell(p)}</span></div>
    ${client ? `<p class="small muted">A client is on your list by name. Their email address is their account’s and is not shown to you. They choose whether to get your email with a switch in their own app, under Settings, Your coach.</p>` : `<p class="small">${esc(p.email || '')}</p>`}
    ${one.st === 'wait' ? `<p class="small muted">They ticked the box on your form and were sent an email with one button. They are added once they press it.</p>` : ''}
    <div class="grp">Tags</div>
    <div class="mk-tags-ed" id="mkTagsEd">${mkTagsEd()}</div>
    <div class="grp">Consent, in date order</div>
    ${
      (one.consents || []).length
        ? `<ul class="mk-hist">${one.consents.map(c => `<li class="${c.agreed ? '' : 'off'}">${esc(consentLine(c))}</li>`).join('')}</ul>`
        : `<p class="small muted">Nothing recorded. ${client ? 'They have not switched your email on.' : 'They cannot be emailed until they agree: by a form on your page, or by you recording how they agreed.'}</p>`
    }
    ${can ? `<button class="link" data-act="mkSayOpen" id="mkSayOpen" style="align-self:flex-start">Record how they agreed</button><div id="mkSayAt"></div>` : ''}
    <div class="grp">Emails you sent them</div>
    ${
      (one.sent || []).length
        ? `<ul class="mk-hist">${one.sent.map(x => `<li>${esc(x.name || 'An email')} · ${esc(mkWhenWords(x.at))}${x.bounced ? ' · bounced' : x.delivered ? ' · delivered' : ''}</li>`).join('')}</ul>`
        : `<p class="small muted">None yet.</p>`
    }
    ${p.own ? `<button class="link mk-del" data-act="mkPersonDel" data-k="${esc(k)}" style="align-self:flex-start">Take them off your list</button>` : ''}`;
};
function mkTagsEd() {
  const t = MK.one.tags;
  return `${t.map((x, i) => `<span class="mk-tag">${esc(x)}<button data-act="mkTagDrop" data-i="${i}" aria-label="Remove the tag ${esc(x)}">${ic('x')}</button></span>`).join('')}<span class="mk-tag-add"><input class="inp" id="mkTagIn" maxlength="30" placeholder="Add a tag" aria-label="Add a tag" autocomplete="off"><button class="btn sm ghost" data-act="mkTagAdd">Add</button></span>`;
}
async function mkTagsSave() {
  const { k, tags } = MK.one,
    p = MK.people.find(x => x.k === k);
  $('#mkTagsEd').innerHTML = mkTagsEd();
  try {
    await mkRpc('mkt_contact_save', { p: { k, tags } });
    if (p) p.tags = [...tags];
  } catch (e) {
    toast(mkErr(e));
  }
}
A.mkTagAdd = () => {
  const t = tagClean(($('#mkTagIn') || {}).value);
  if (!t) return;
  if (!MK.one.tags.includes(t)) MK.one.tags.push(t);
  mkTagsSave();
};
A.mkTagDrop = ({ i }) => {
  MK.one.tags.splice(+i, 1);
  mkTagsSave();
};
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && /** @type {HTMLElement} */ (e.target).id === 'mkTagIn') A.mkTagAdd();
});
A.mkSayOpen = (d, el) => {
  el.hidden = true;
  $('#mkSayAt').innerHTML =
    `${mkSayHtml(false)}<button class="btn ember" data-act="mkSayGo" style="align-self:flex-start;margin-top:12px">Record it</button>`;
};
A.mkSayGo = async () => {
  const { say, why } = mkSayRead();
  if (why) return toast(why);
  try {
    await mkRpc('mkt_contact_save', { p: { k: MK.one.k, tags: MK.one.tags, say } });
    closeAll();
    toast('Recorded. They can be emailed.', 'good');
    await mkLoad(true);
  } catch (e) {
    toast(mkErr(e));
  }
};
A.mkPersonDel = async ({ k }) => {
  try {
    await mkRpc('mkt_contact_delete', { p_k: k });
    closeAll();
    toast('Taken off your list. Their consent history is kept, so an unsubscribe still stands.');
    await mkLoad(true);
  } catch (e) {
    toast(mkErr(e));
  }
};

/* ---------- add one by hand ---------- */
A.mkAdd = () => {
  openSheet(
    `${sh('Add a contact')}<div class="sheet-b stack">
    <div class="sl-two"><label class="f">First name<input class="inp" id="mkFirst" maxlength="40" autocomplete="off"></label><label class="f">Last name<input class="inp" id="mkLast" maxlength="40" autocomplete="off"></label></div>
    <label class="f">Email<input class="inp" id="mkEmail" type="email" maxlength="254" autocomplete="off" autocapitalize="none"></label>
    <label class="f">Tags, with commas between (optional)<input class="inp" id="mkTags" maxlength="200" placeholder="Such as gym, spring workshop" autocomplete="off"></label>
    <button class="chk" id="mkHas" data-act="mkHas" aria-pressed="false"><span class="tb"></span><span>They asked to get my email</span></button>
    <div id="mkHasAt"></div>
    <p class="tiny muted" id="mkHasNo">Without that they are kept on your list and cannot be emailed until they agree.</p></div>
    <div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="mkAddGo" id="mkAddGo">Add them</button></div>`,
  );
  setTimeout(() => $('#mkFirst') && $('#mkFirst').focus(), 50);
};
A.mkHas = (d, el) => {
  const on = el.getAttribute('aria-pressed') !== 'true';
  el.setAttribute('aria-pressed', on);
  $('#mkHasAt').innerHTML = on ? mkSayHtml(false) : '';
  $('#mkHasNo').hidden = on;
};
A.mkAddGo = async (d, el) => {
  const email = ($('#mkEmail').value || '').trim().toLowerCase();
  if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]{2,}$/.test(email))
    return toast('That does not look like an email address.');
  const p = {
    first: $('#mkFirst').value.trim(),
    last: $('#mkLast').value.trim(),
    email,
    tags: mkTagsClean($('#mkTags').value),
  };
  if ($('#mkHas').getAttribute('aria-pressed') === 'true') {
    const { say, why } = mkSayRead();
    if (why) return toast(why);
    p.say = say;
  }
  el.disabled = true;
  try {
    await mkRpc('mkt_contact_save', { p });
    closeAll();
    toast((p.first || 'They') + (p.first ? ' is' : ' are') + ' on your list.', 'good');
    await mkLoad(true);
  } catch (e) {
    el.disabled = false;
    toast(mkErr(e));
  }
};

/* ---------- bring a list in ---------- */
A.mkImport = () => {
  MK.imp = { step: 'pick', err: '' };
  openSheet(
    `${sh('Bring in a list')}<div class="sheet-b stack" id="mkImp"></div><div class="sheet-f" id="mkImpF"></div>`,
    true,
  );
  mkImpDraw();
};
function mkImpDraw() {
  const box = $('#mkImp'),
    foot = $('#mkImpF'),
    m = MK.imp;
  if (!box || !m) return;
  if (m.step === 'pick') {
    box.innerHTML = `<p class="small">Bring the people you already email into Ember. Export them from where they are now as a CSV file (Mailchimp, MailerLite, Kit and most others have an Export button), or paste a list.</p>
      <p class="small muted">Ember reads columns headed email, first name, last name, tags and status. Anyone the file marks as unsubscribed or bounced is kept as never to email.</p>
      ${m.err ? `<p class="banner" id="mkImpErr">${ic('alert')}<span>${esc(m.err)}</span></p>` : ''}
      <button class="btn ember" data-act="mkImpPick" id="mkImpPick" style="align-self:flex-start">${ic('upload')} Choose a CSV file</button>
      <label class="f">Or paste a list, one person a line<textarea class="inp" id="mkImpT" rows="6" placeholder="Aoife Byrne, aoife@example.ie&#10;Cian Daly, cian@example.ie"></textarea></label>
      <button class="link small" data-act="cnOpen" style="align-self:flex-start">Straight from Mailchimp, Kit or MailerLite</button>`;
    foot.innerHTML = `<button class="btn ghost" data-act="close">Cancel</button><button class="btn" data-act="mkImpPaste" id="mkImpPaste">Read what I pasted</button>`;
  } else if (m.step === 'check') {
    const r = m.read,
      can = r.rows.length - r.marked;
    box.innerHTML = `<div class="mk-imp-n" id="mkImpN"><div><b class="tn">${r.rows.length}</b><span class="tiny muted">${r.rows.length === 1 ? 'person' : 'people'} found${m.file ? ' in ' + esc(m.file) : ''}</span></div>${r.marked ? `<div><b class="tn">${r.marked}</b><span class="tiny muted">marked unsubscribed or bounced: kept as never to email</span></div>` : ''}${r.bad ? `<div><b class="tn">${r.bad}</b><span class="tiny muted">${r.bad === 1 ? 'row' : 'rows'} with no usable address, left out</span></div>` : ''}${r.twice ? `<div><b class="tn">${r.twice}</b><span class="tiny muted">listed twice, kept once</span></div>` : ''}${r.unsure ? `<div id="mkImpUnsure"><b class="tn">${r.unsure}</b><span class="tiny muted">never confirmed they wanted email, left out</span></div>` : ''}</div>
      <ul class="mk-hist mk-imp-l">${r.rows
        .slice(0, 5)
        .map(
          x =>
            `<li>${esc([x.first, x.last].filter(Boolean).join(' ') || 'No name')} · ${esc(x.email)}${x.tags.length ? ' · ' + esc(x.tags.join(', ')) : ''}${x.unsub ? ' · unsubscribed' : x.bounced ? ' · bounced' : ''}</li>`,
        )
        .join('')}${r.rows.length > 5 ? `<li class="muted">and ${r.rows.length - 5} more</li>` : ''}</ul>
      <label class="f">A tag for everyone in this list (optional)<input class="inp" id="mkImpTag" maxlength="30" placeholder="Such as newsletter 2026" autocomplete="off"></label>
      <div class="grp">Can they be emailed?</div>
      <div class="mk-imp-c" role="radiogroup" aria-label="Can they be emailed?">
        <button class="chk" role="radio" data-act="mkImpMode" data-v="say" aria-checked="${m.mode === 'say'}" aria-pressed="${m.mode === 'say'}" id="mkImpSay"><span class="tb"></span><span>Yes: the ${can} who are not marked asked to get my email, and I can say how</span></button>
        <button class="chk" role="radio" data-act="mkImpMode" data-v="none" aria-checked="${m.mode === 'none'}" aria-pressed="${m.mode === 'none'}" id="mkImpNone"><span class="tb"></span><span>Not yet: keep them on my list, and nobody is emailed until they agree</span></button>
      </div>
      <div id="mkImpSayAt">${m.mode === 'say' ? mkSayHtml(true) : ''}</div>`;
    foot.innerHTML = `<button class="btn ghost" data-act="mkImpBack">Back</button><button class="btn ember" data-act="mkImpGo" id="mkImpGo" ${m.mode ? '' : 'disabled'}>Bring ${r.rows.length} in</button>`;
  } else {
    box.innerHTML = `<div class="mk-done" id="mkImpDone">${ic('check')}<h3>Brought in</h3><p class="small">${esc(importWords(m.res))}</p></div>`;
    foot.innerHTML = `<button class="btn ember" data-act="close">Done</button>`;
  }
}
function mkImpRead(rows, file) {
  const r = readContacts(rows);
  if (!r.rows.length) {
    MK.imp.err = 'No email addresses were found. The list needs an email on each line, or a column headed email.';
    return mkImpDraw();
  }
  if (r.rows.length > 5000) {
    MK.imp.err = 'That is more than 5,000 people. Split the file and bring it in in parts.';
    return mkImpDraw();
  }
  Object.assign(MK.imp, { step: 'check', read: r, file, mode: '', err: '' });
  mkImpDraw();
}
A.mkImpPick = async () => {
  const f = await pickFile('.csv,text/csv,.txt,text/plain');
  if (!f) return;
  const fail = msg => {
    MK.imp.err = msg;
    mkImpDraw();
  };
  if (/\.(xlsx?|numbers)$/i.test(f.name)) return fail('Save the spreadsheet as CSV first, then choose that file.');
  if (f.size > 5 * 1048576) return fail('That file is too big. Split it and bring it in in parts.');
  let text = '';
  try {
    text = await f.text();
  } catch (e) {
    return fail('That file could not be read.');
  }
  mkImpRead(parseCsv(text), f.name);
};
A.mkImpPaste = () => {
  const t = ($('#mkImpT') || {}).value || '';
  if (!t.trim()) return toast('Paste your list first.');
  mkImpRead(pastedRows(t), '');
};
A.mkImpBack = () => {
  MK.imp = { step: 'pick', err: '' };
  mkImpDraw();
};
A.mkImpMode = ({ v }) => {
  const tag = ($('#mkImpTag') || {}).value || '';
  MK.imp.mode = v;
  mkImpDraw();
  if ($('#mkImpTag')) $('#mkImpTag').value = tag;
};
A.mkImpGo = async (d, el) => {
  const m = MK.imp;
  let say = null;
  if (m.mode === 'say') {
    const r = mkSayRead();
    if (r.why) return toast(r.why);
    say = r.say;
  }
  const tag = tagClean(($('#mkImpTag') || {}).value),
    rows = m.read.rows.map(x => (tag ? { ...x, tags: [...new Set([...x.tags, tag])] } : x)),
    res = { added: 0, there: 0, stated: 0, never: 0, bad: m.read.bad };
  el.disabled = true;
  el.textContent = 'Bringing them in…';
  try {
    for (let i = 0; i < rows.length; i += 1000) {
      const r = await mkRpc('mkt_import', { p: { rows: rows.slice(i, i + 1000), ...(say ? { say } : {}) } });
      for (const k of ['added', 'there', 'stated', 'never']) res[k] += +r[k] || 0;
    }
  } catch (e) {
    el.disabled = false;
    el.textContent = `Bring ${rows.length} in`;
    return toast(
      /too_many/.test(String(e && e.message)) ? 'Your list is full at 10,000 people of your own.' : mkErr(e),
    );
  }
  Object.assign(m, { step: 'done', res });
  mkImpDraw();
  mkLoad(true);
};

/* ================= campaigns ================= */
function mkCamps() {
  const list = MK.camps,
    tpl = (CO.mailTpl || []).length;
  const ask = ptOn()
    ? `<section class="card mk-ask" id="mkAsk"><label class="mk-ask-l" for="mkAskT">${ic('spark')} <b>Start one with Ember AI</b></label><div class="mk-ask-r"><textarea class="inp" id="mkAskT" rows="2" maxlength="400" placeholder="Say what this email is for. “Tell my leads I have three places from January, and ask them to book a call.”"></textarea><button class="btn ember" data-act="mkAskGo" id="mkAskGo">Draft it</button></div>${mkMomentsHtml()}<p class="tiny muted">${esc(AI_NOTE)}</p></section>`
    : '';
  // the other way round is said on Broadcasts
  const mkElse = `<p class="tiny muted" id="mkElse">Campaigns are emails to leads and contacts who agreed. For a message to your clients inside Ember, use <button class="link" data-act="tab" data-tab="casts">Broadcasts</button>.</p>`;
  const right = `<button class="btn sm ember" data-act="mkNew" id="mkNewBtn">${ic('plus')} New campaign</button>`;
  if (!list.length)
    return `${ask}<section class="card stack mk-empty" id="mkCamps"><div class="between"><h2>Campaigns</h2>${right}</div><p class="small">One email to a group you choose: all your leads, people with a tag, your clients who take your news. You write it, send yourself a test, see exactly who it goes to and who is left out, then send it or pick a time.</p><p class="small muted">Every email carries your business name, your contact address and an unsubscribe link, added by Ember. It only goes to people who agreed to your email.</p></section>${mkElse}`;
  return `${ask}<section class="card mk-camps" id="mkCamps"><div class="between"><div><h2>Campaigns</h2><p class="small muted">${list.length} so far${tpl ? `, and ${tpl} ${tpl === 1 ? 'template' : 'templates'} of your own` : ''}</p></div>${right}</div><div class="mk-rows">${list
    .map(c => {
      const l = campLine(c);
      return `<button class="mk-row mk-camp" data-act="mkCamp" data-id="${esc(c.id)}"><span class="mk-row-t"><b class="ell">${esc(c.name || c.subject || 'No name yet')}</b>${mkPill(l)}</span><span class="small muted">${esc(l.line)}</span></button>`;
    })
    .join('')}</div></section>${mkElse}`;
}
/* a campaign can start from a moment: a few words put in the box for the coach to change, nothing asked yet */
function mkMoments() {
  const free = ((typeof WPD !== 'undefined' && WPD.items && WPD.items.magnets) || []).find(m => m.live),
    rec = ((typeof LIB !== 'undefined' && LIB.items) || []).find(x => x.kind === 'recipe'),
    mo = new Date(Date.now() + 20 * 864e5).toLocaleDateString('en-IE', { month: 'long' });
  return [
    free && [
      'free',
      'Tell your list about your new freebie',
      `Tell my list about my free download, “${String(free.title).slice(0, 60)}”, what is in it, and ask them to get it from my page.`,
    ],
    [
      'spots',
      `Fill your ${mo} spots`,
      `Tell my leads I am taking on new clients for ${mo}, and ask them to book a first call.`,
    ],
    rec && [
      'recipe',
      'Share this week’s recipe',
      `Share my recipe “${String(rec.title).slice(0, 60)}” with my list: why I like it, and a line inviting them to reply.`,
    ],
  ].filter(Boolean);
}
const mkMomentsHtml = () =>
  `<div class="chips mk-moments" id="mkMoments">${mkMoments()
    .map(([k, t]) => `<button class="chip-b" data-act="mkMoment" data-k="${k}">${esc(t)}</button>`)
    .join('')}</div>`;
A.mkMoment = ({ k }) => {
  const m = mkMoments().find(x => x[0] === k),
    t = /** @type {HTMLTextAreaElement} */ ($('#mkAskT'));
  if (!m || !t) return;
  t.value = m[2];
  t.focus();
};
A.mkNew = (d, el) => {
  openSheet(
    `${sh('New campaign')}<div class="sheet-b stack" id="mkNewList">${MK.nextAud ? `<p class="small" id="mkNewFor"><b>For:</b> ${esc(mkAudWords(MK.nextAud, { stages: mkStages(), srcWords: mkSrcName }))}. You can change who it goes to before anything is sent.</p>` : ''}<button class="mk-pick" data-act="mkNewGo" data-from="blank"><b>Blank</b><span class="small muted">Start from an empty page</span></button>
    <div class="grp">Starters</div>${CAMP_STARTERS.map(s => `<button class="mk-pick" data-act="mkNewGo" data-from="s:${s.id}"><b>${esc(s.n)}</b><span class="small muted">${esc(s.d)}</span></button>`).join('')}
    <p class="tiny muted">A starter is a shape with prompts in square brackets for you to write over. It cannot be sent until every prompt is replaced.</p>
    ${(CO.mailTpl || []).length ? `<div class="grp">Your templates</div>${CO.mailTpl.map(t => `<div class="mk-pick-w"><button class="mk-pick" data-act="mkNewGo" data-from="t:${esc(t.id)}"><b>${esc(t.n)}</b><span class="small muted ell">${esc(t.subject || 'No subject')}</span></button><button class="icon-btn" data-act="mkTplDrop" data-id="${esc(t.id)}" aria-label="Remove the template ${esc(t.n)}">${ic('trash')}</button></div>`).join('')}` : ''}</div>`,
  );
};
A.mkTplDrop = ({ id }) => {
  CO.mailTpl = (CO.mailTpl || []).filter(t => t.id !== id);
  saveCO();
  closeSheet();
  A.mkNew();
};
A.mkNewGo = async ({ from }) => {
  const src = from.startsWith('s:')
    ? CAMP_STARTERS.find(s => 's:' + s.id === from)
    : from.startsWith('t:')
      ? (CO.mailTpl || []).find(t => 't:' + t.id === from)
      : null;
  const aud = MK.nextAud;
  MK.nextAud = null;
  closeAll();
  await mkCreate({
    ...(src
      ? { name: src.n, subject: src.subject, preview: src.preview, blocks: JSON.parse(JSON.stringify(src.blocks)) }
      : { blocks: [{ t: 'p', x: 'Hi {first_name},\n\n' }] }),
    ...(aud ? { aud } : {}),
  });
};
async function mkCreate(p, extra) {
  try {
    const c = await mkRpc('mkt_campaign_save', { p_id: null, p });
    (MK.camps = MK.camps || []).unshift({ ...c, blocks: undefined });
    mkEdOpen(c, extra);
  } catch (e) {
    toast(
      /too_many/.test(String(e && e.message))
        ? 'That is 500 campaigns. Delete a draft you do not need first.'
        : mkErr(e),
    );
  }
}
A.mkCamp = async ({ id }) => {
  let c = null;
  try {
    c = await mkRpc('mkt_campaign', { p_id: id });
  } catch (e) {}
  if (!c) return toast('That campaign could not be opened.');
  if (c.state === 'draft') return mkEdOpen(c);
  MK.rep = { c, log: null, f: '' };
  render();
  window.scrollTo(0, 0);
  mkLogLoad();
};

/* ---------- Ember AI: a draft from the coach's own words ---------- */
const mkPageWords = () => {
  const p = CG.page || {};
  return (
    ['headline', 'tag', 'tagline', 'bio', 'about', 'who', 'how', 'offer']
      .map(k => (typeof p[k] === 'string' ? p[k].trim() : ''))
      .filter(Boolean)
      .join('\n')
      .slice(0, 1500) || 'none'
  );
};
async function mkAiDraft(ask, cur, aud) {
  const got = campaignDraftCheck(
    await AI.sample.json(
      [
        'campaign_draft',
        {
          ask: ask.slice(0, 400),
          page: mkPageWords(),
          group: groupWords(aud),
          current: cur
            ? JSON.stringify({
                subject: cur.subject,
                preview: cur.preview,
                blocks: campBlocks(cur.blocks).filter(b => b.t !== 'img'),
              }).slice(0, 6000)
            : 'none',
          tone: coTone() || '',
        },
      ],
      { cache: false },
    ),
  );
  if (!got) throw Object.assign(new Error('nothing usable'), { code: 'invalid_json' });
  return got;
}
A.mkAskGo = async (d, el) => {
  const ask = ($('#mkAskT').value || '').trim();
  if (ask.length < 8) return toast('Say in a sentence what the email is for.');
  el.disabled = true;
  el.textContent = 'Drafting…';
  let got = null;
  try {
    got = await mkAiDraft(ask, null, {});
  } catch (e) {
    el.disabled = false;
    el.textContent = 'Draft it';
    return toast(aiError(e));
  }
  await mkCreate(
    { name: got.subject, subject: got.subject, preview: got.preview, blocks: got.blocks },
    { ai: 1, dropped: got.dropped },
  );
};
A.mkAiChange = () => {
  openSheet(
    `${sh('Change it with Ember AI')}<div class="sheet-b stack"><label class="f">What should change?<textarea class="inp" id="mkAiT" rows="3" maxlength="400" placeholder="“Shorter, and end by asking them to reply.”"></textarea></label><p class="tiny muted">${esc(AI_NOTE)} Pictures stay where they are.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="mkAiChangeGo" id="mkAiGo">Change it</button></div>`,
  );
};
A.mkAiChangeGo = async (d, el) => {
  const ask = ($('#mkAiT').value || '').trim(),
    c = MK.ed && MK.ed.c;
  if (!c || ask.length < 4) return toast('Say what should change.');
  el.disabled = true;
  el.textContent = 'Changing…';
  let got = null;
  try {
    got = await mkAiDraft(ask, c, c.aud);
  } catch (e) {
    el.disabled = false;
    el.textContent = 'Change it';
    return toast(aiError(e));
  }
  closeAll();
  MK.ed.undo = { subject: c.subject, preview: c.preview, blocks: c.blocks };
  const pics = campBlocks(c.blocks).filter(b => b.t === 'img');
  Object.assign(c, { subject: got.subject || c.subject, preview: got.preview, blocks: [...got.blocks, ...pics] });
  Object.assign(MK.ed, { ai: 1, dropped: got.dropped });
  mkEdSave(['subject', 'preview', 'blocks']);
  render();
  toast('Changed. Read it through before you send it.', '', { label: 'Undo', act: 'mkAiUndo' });
};
A.mkAiUndo = () => {
  if (!MK.ed || !MK.ed.undo) return;
  Object.assign(MK.ed.c, MK.ed.undo);
  MK.ed.undo = null;
  mkEdSave(['subject', 'preview', 'blocks']);
  render();
};

/* ---------- the editor ---------- */
function mkEdOpen(c, extra) {
  MK.v = 'mail';
  MK.rep = null;
  MK.ed = { c: { ...c, blocks: campBlocks(c.blocks), aud: audClean(c.aud) }, st: '', aud: null, ...(extra || {}) };
  if (S.tab !== 'mkt') A.tab({ tab: 'mkt' });
  else render();
  window.scrollTo(0, 0);
  mkAudLoad();
}
let mkSaveT = 0,
  mkSaveKeys = new Set(),
  mkSaving = null;
/* saved as the coach works: what changed goes a moment after the last key */
function mkEdSave(keys, now) {
  if (!MK.ed) return;
  for (const k of keys) mkSaveKeys.add(k);
  MK.ed.st = 'saving';
  mkStPaint();
  clearTimeout(mkSaveT);
  mkSaveT = setTimeout(mkEdFlush, now ? 0 : 700);
}
async function mkEdFlush() {
  clearTimeout(mkSaveT);
  if (mkSaving) await mkSaving.catch(() => {});
  const ed = MK.ed;
  if (!ed || !mkSaveKeys.size) return;
  const p = {};
  for (const k of mkSaveKeys) p[k] = ed.c[k];
  mkSaveKeys = new Set();
  mkSaving = (async () => {
    try {
      const c = await mkRpc('mkt_campaign_save', { p_id: ed.c.id, p });
      Object.assign(ed.c, { tested: c.tested, state: c.state, updated_at: c.updated_at });
      const row = (MK.camps || []).find(x => x.id === c.id);
      if (row) Object.assign(row, { ...c, blocks: undefined });
      if (!mkSaveKeys.size) ed.st = 'saved';
    } catch (e) {
      ed.st = 'err';
    }
    mkSaving = null;
    mkStPaint();
    mkSendPaint();
  })();
  return mkSaving;
}
const mkStWords = () =>
  ({ saving: 'Saving…', saved: 'Saved', err: 'That did not save. Check your connection and try again.' })[MK.ed.st] ||
  '';
function mkStPaint() {
  const el = $('#mkSt');
  if (el && MK.ed) {
    el.textContent = mkStWords();
    el.dataset.st = MK.ed.st;
  }
}
const mkHave = () => ({ slug: (MK.fields || {}).slug, book: (MK.fields || {}).book });
const mkFieldsNow = first => campFieldsFor({ ...(MK.fields || {}), fallback: MK.ed.c.fallback }, first, CAMP_SITE);
/* the email as it will arrive, for someone whose first name is known and for someone whose is not */
function mkPvHtml() {
  const c = MK.ed.c,
    f = mkFieldsNow(MK.ed.pvNo ? '' : 'Aoife'),
    card = campHtml(c.blocks, f, CAMP_PIC_BASE).replace(/src="([^"]+)"/g, (m, u) => {
      // the stand-in's pictures were never uploaded: show the copy held in memory
      const k = Object.keys(MK.pics).find(p => u.endsWith('/' + p));
      return k ? `src="${MK.pics[k]}"` : m;
    }),
    subject = campFill(c.subject, f).trim();
  return `<div class="mk-pv-m"><div class="mk-pv-from"><b>${esc((MK.fields || {}).coach || 'Your from name')}</b><span class="tiny muted">to ${MK.ed.pvNo ? 'someone with no first name on record' : 'Aoife (an example name)'}</span></div><div class="mk-pv-s">${esc(subject || 'No subject yet')}</div>${c.preview ? `<div class="mk-pv-p small muted">${esc(campFill(c.preview, f))}</div>` : ''}</div>
    <div class="mk-pv-b">${card || '<p class="small muted">Nothing in it yet.</p>'}</div>
    <div class="mk-pv-f tiny">You are getting this because you asked for email from [your business name].<br>[Your business name and contact address]<br><u>Unsubscribe</u><br>Sent with Ember Train</div>`;
}
function mkChecksHtml() {
  const list = campaignChecks(MK.ed.c, mkHave()),
    stop = list.filter(x => x.level === 'stop'),
    warn = list.filter(x => x.level === 'warn');
  if (!stop.length && !warn.length) return `<p class="small mk-ok">${ic('check')} Nothing to fix.</p>`;
  return `<ul class="mk-checks">${stop.map(x => `<li class="stop">${ic('alert')}<span>${esc(x.say)}</span></li>`).join('')}${warn.map(x => `<li class="warn">${ic('alert')}<span>${esc(x.say)}</span></li>`).join('')}</ul>`;
}
const mkStops = () => campaignChecks(MK.ed.c, mkHave()).filter(x => x.level === 'stop');
function mkPaint() {
  const pv = $('#mkPv'),
    ck = $('#mkChecks');
  if (pv) pv.innerHTML = mkPvHtml();
  if (ck) ck.innerHTML = mkChecksHtml();
  mkSendPaint();
}
/* the two buttons at the foot follow the checks, the test and the count */
function mkSendPaint() {
  const box = $('#mkSendBox');
  if (box && MK.ed) box.innerHTML = mkSendHtml();
}
function mkSendHtml() {
  const ed = MK.ed,
    c = ed.c,
    stops = mkStops().length,
    n = audCount(ed.aud),
    ready = (ed.aud && ed.aud.ready) || MK.ready || 'ok',
    why = stops
      ? 'Fix what the checks list first.'
      : !c.tested
        ? 'Send yourself a test of this version, then you can send it.'
        : ready !== 'ok'
          ? readyLine(ready)
          : !n.n
            ? 'Nobody in this group can be emailed yet.'
            : '';
  // an email of a follow-up set is only ever tested from here: its set's own clock sends it
  if (ed.set)
    return `<div class="mk-send-r"><button class="btn ember" data-act="mkTest" id="mkTestBtn" ${stops || MK.busy ? 'disabled' : ''}>${ic('send')} ${c.tested ? 'Send another test' : 'Send myself a test'}</button></div>${c.tested && !stops ? `<p class="tiny mk-ok" id="mkTested">${ic('check')} A test of this version went to you.</p>` : ''}<p class="tiny muted" id="mkSendWhy">${esc(stops ? 'Fix what the checks list first.' : SET_WORDS.testNote)}</p>`;
  return `<div class="mk-send-r"><button class="btn ghost" data-act="mkTest" id="mkTestBtn" ${stops || MK.busy ? 'disabled' : ''}>${ic('send')} ${c.tested ? 'Send another test' : 'Send myself a test'}</button><button class="btn ember" data-act="mkSendAsk" id="mkSendBtn" ${why || MK.busy ? 'disabled' : ''}>Send or schedule</button></div>${
    c.tested && !stops
      ? `<p class="tiny mk-ok" id="mkTested">${ic('check')} A test of this version went to you.</p>`
      : ''
  }${why ? `<p class="tiny muted" id="mkSendWhy">${esc(why)}</p>` : ''}`;
}
function mkBlockHtml(b, i, n) {
  const up = `<button class="icon-btn" data-act="mkBUp" data-i="${i}" ${i ? '' : 'disabled'} aria-label="Move up">${ic('chev-u')}</button><button class="icon-btn" data-act="mkBDown" data-i="${i}" ${i < n - 1 ? '' : 'disabled'} aria-label="Move down">${ic('chev-d')}</button><button class="icon-btn" data-act="mkBDrop" data-i="${i}" aria-label="Remove this ${BLOCK_WORDS[b.t].toLowerCase()}">${ic('trash')}</button>`,
    head = `<div class="mk-bh"><span class="tiny muted">${BLOCK_WORDS[b.t]}</span><span class="mk-b-a">${up}</span></div>`;
  let body = '';
  if (b.t === 'h')
    body = `<input class="inp" data-on="mkB" data-i="${i}" data-k="x" maxlength="${CAMP_MAX.h}" value="${esc(b.x)}" placeholder="A heading" aria-label="Heading">`;
  else if (b.t === 'p')
    body = `<textarea class="inp" data-on="mkB" data-i="${i}" data-k="x" rows="${Math.min(12, Math.max(3, String(b.x || '').split('\n').length + 1))}" maxlength="${CAMP_MAX.p}" placeholder="Write here. A blank line starts a new paragraph." aria-label="Text">${esc(b.x)}</textarea>`;
  else if (b.t === 'btn') {
    const u = b.u || '',
      own = !/^\{(page_link|booking_link)\}$/.test(u);
    body = `<div class="mk-b-2"><label class="f">Words on the button<input class="inp" data-on="mkB" data-i="${i}" data-k="x" maxlength="${CAMP_MAX.btn}" value="${esc(b.x)}" placeholder="Book a call"></label><label class="f">Where it goes<select class="inp" data-on="mkBTo" data-i="${i}"><option value="{page_link}" ${u === '{page_link}' ? 'selected' : ''}>Your page</option><option value="{booking_link}" ${u === '{booking_link}' ? 'selected' : ''}>Your booking link</option><option value="" ${own ? 'selected' : ''}>Another address</option></select></label></div>${own ? `<label class="f">The address<input class="inp" data-on="mkB" data-i="${i}" data-k="u" maxlength="${CAMP_MAX.u}" value="${esc(u)}" placeholder="https://" inputmode="url" autocapitalize="none"></label>` : ''}`;
  } else if (b.t === 'img')
    body = b.p
      ? `<label class="f">What the picture shows, for people who cannot see it<input class="inp" data-on="mkB" data-i="${i}" data-k="alt" maxlength="${CAMP_MAX.alt}" value="${esc(b.alt)}" placeholder="Such as “The studio on a Saturday morning”"></label><p class="tiny muted">Anyone who has the email can open the picture. Use one you are happy to be public, and never a client’s photo without their say-so.</p>`
      : `<button class="btn sm ghost" data-act="mkBPic" data-i="${i}">${ic('image')} Choose a picture</button><p class="tiny muted">A JPEG or PNG. Ember makes it smaller before it is kept.</p>`;
  else body = `<hr class="mk-hr">`;
  return `<div class="mk-b mk-b-${b.t}" data-b="${i}">${head}${body}</div>`;
}
function mkAudHtml() {
  const ed = MK.ed,
    a = ed.c.aud,
    all = MK.people || [],
    // a choice the group already holds is always shown, even when nobody on the list has it today
    stages = [...new Set([...all.map(p => p.stage), ...a.stages].filter(Boolean))],
    srcs = [...new Set([...all.map(p => p.src), ...a.src].filter(Boolean))],
    tags = [...new Set([...tagsOf(all), ...a.tags])],
    lists = CO.mailLists || [],
    chip = (k, v, l) =>
      `<button type="button" class="mk-chip" data-act="mkAudT" data-k="${k}" data-v="${esc(v)}" aria-pressed="${a[k].includes(v)}">${esc(l)}</button>`;
  if (a.only)
    return `<p class="small" id="mkOnly"><b>${esc(mkAudWords(a))}.</b> <button class="link" data-act="mkAudOnlyOff">Choose a group instead</button></p><div class="mk-count" id="mkCount">${mkCountHtml()}</div>`;
  return `<div class="seg mk-who" role="group" aria-label="Who">${AUD_WHO.map(([v, l]) => `<button type="button" data-act="mkAudWho" data-v="${v}" aria-pressed="${!a.ready && a.who === v}">${l}</button>`).join('')}</div>
    <div class="mk-aud-g" id="mkReady"><span class="tiny muted">Or a ready-made group from Sales</span><div class="mk-chips">${AUD_READY.map(([k, l, d]) => `<button type="button" class="mk-chip" data-act="mkAudReady" data-v="${k}" aria-pressed="${a.ready === k}" title="${esc(d)}">${esc(l)}</button>`).join('')}</div></div>
    ${stages.length && a.who !== 'own' ? `<div class="mk-aud-g"><span class="tiny muted">At the stage</span><div class="mk-chips">${stages.map(k => chip('stages', k, mkStageName(k))).join('')}</div></div>` : ''}
    ${srcs.length && a.who !== 'own' ? `<div class="mk-aud-g"><span class="tiny muted">Who came from</span><div class="mk-chips">${srcs.map(k => chip('src', k, mkSrcName(k))).join('')}</div></div>` : ''}
    ${
      tags.length
        ? `<div class="mk-aud-g"><span class="tiny muted">Tagged (any of)</span><div class="mk-chips">${tags
            .slice(0, 40)
            .map(t => chip('tags', t, t))
            .join('')}</div></div>`
        : ''
    }
    <div class="mk-aud-g mk-aud-d"><label class="f">Added<select class="inp" data-on="mkAudDays">${AUD_DAYS.map(([v, l]) => `<option value="${v}" ${a.days === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <div class="row mk-lists">${lists.length ? `<button class="btn sm ghost" data-act="mkListMenu">${ic('users')} A saved group</button>` : ''}<button class="link" data-act="mkListSave">Save this group</button></div></div>
    <div class="mk-count" id="mkCount">${mkCountHtml()}</div>`;
}
function mkCountHtml() {
  const ed = MK.ed;
  if (!ed.aud) return `<p class="small muted">Counting.</p>`;
  const n = audCount(ed.aud);
  return `<p class="mk-count-n"><b class="tn">${n.n}</b> <span>${esc(n.n === 1 ? 'person gets it' : 'people get it')}</span></p><p class="small muted">${esc(mkAudWords(ed.c.aud, { stages: mkStages(), srcWords: mkSrcName }))}, who agreed to your email.${ed.c.again_of ? ' As a second send, it skips everyone who got the first.' : ''}</p>
    ${n.out.length ? `<ul class="mk-out">${n.out.map(o => `<li><b class="tn">${o.n}</b> left out: ${esc(o.w.toLowerCase())}</li>`).join('')}</ul>` : ''}${n.wait ? `<p class="small">${esc(n.wait)}</p>` : ''}`;
}
let mkAudT = 0;
function mkAudLoad() {
  const ed = MK.ed;
  if (!ed) return;
  clearTimeout(mkAudT);
  mkAudT = setTimeout(async () => {
    try {
      const r = await mkRpc('mkt_audience', { p_aud: ed.c.aud });
      if (MK.ed !== ed) return;
      ed.aud = r;
      MK.ready = (r && r.ready) || MK.ready;
    } catch (e) {
      return;
    }
    const el = $('#mkCount');
    if (el) el.innerHTML = mkCountHtml();
    mkSendPaint();
  }, 250);
}
function mkAudChanged() {
  MK.ed.aud = null;
  mkEdSave(['aud']);
  const box = $('#mkAud');
  if (box) box.innerHTML = mkAudHtml();
  mkAudLoad();
}
A.mkAudOnlyOff = () => {
  MK.ed.c.aud = audClean({});
  mkAudChanged();
};
A.mkAudWho = ({ v }) => {
  const a = MK.ed.c.aud;
  a.who = v;
  delete a.ready;
  if (v === 'own') a.stages = a.src = [];
  mkAudChanged();
};
A.mkAudReady = ({ v }) => {
  const a = MK.ed.c.aud;
  // one ready-made group at a time; pressing it again goes back to everyone
  MK.ed.c.aud = audClean(a.ready === v ? { tags: a.tags } : { ready: v, tags: a.tags });
  mkAudChanged();
};
A.mkAudT = ({ k, v }) => {
  const a = MK.ed.c.aud;
  a[k] = a[k].includes(v) ? a[k].filter(x => x !== v) : [...a[k], v];
  mkAudChanged();
};
I.mkAudDays = el => {
  MK.ed.c.aud.days = +el.value || 0;
  mkAudChanged();
};
A.mkListSave = () => {
  openSheet(
    `${sh('Save this group')}<div class="sheet-b stack"><p class="small muted">${esc(mkAudWords(MK.ed.c.aud, { stages: mkStages(), srcWords: mkSrcName }))}. A saved group is the choices, not the people: it is counted again each time you use it.</p><label class="f">A name for it<input class="inp" id="mkListN" maxlength="40" autocomplete="off"></label></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn" data-act="mkListSaveGo">Save</button></div>`,
  );
  setTimeout(() => $('#mkListN') && $('#mkListN').focus(), 50);
};
A.mkListSaveGo = () => {
  const n = ($('#mkListN').value || '').trim().slice(0, 40);
  if (!n) return toast('Give it a name.');
  CO.mailLists = [
    { id: 'ml' + Date.now().toString(36), n, aud: audClean(MK.ed.c.aud) },
    ...(CO.mailLists || []).filter(l => l.n !== n),
  ].slice(0, 30);
  saveCO();
  closeAll();
  mkAudChanged();
  toast('Saved.', 'good');
};
A.mkListMenu = (d, el) =>
  openMenu(el, [
    ...(CO.mailLists || []).map(l => ({ act: 'mkListUse', data: { id: l.id }, label: l.n })),
    { note: 'To remove one, choose it, then Save this group under the same name with other choices.' },
  ]);
A.mkListUse = ({ id }) => {
  const l = (CO.mailLists || []).find(x => x.id === id);
  if (!l) return;
  MK.ed.c.aud = audClean(l.aud);
  mkAudChanged();
};

function mkEditor() {
  const ed = MK.ed,
    c = ed.c,
    desk = coDesk();
  const left = `<section class="card stack mk-ed-w" id="mkEdCard">
      ${ed.ai ? `<p class="banner mk-ai" id="mkAiNote">${ic('spark')}<span><b>Drafted by Ember AI.</b> Read every line: it is yours once you send it.${(ed.dropped || []).length ? ` It left out ${ed.dropped.length === 1 ? 'a sentence' : 'some sentences'} that read as a promise or a claim (“${esc(ed.dropped[0])}”).` : ''}</span></p>` : ''}
      ${c.again_of ? `<p class="banner" id="mkAgainNote">${ic('undo')}<span><b>A second send.</b> It goes only to people the first one did not reach: a bounce that may clear, or anyone who joined the group since.</span></p>` : ''}
      <label class="f">${ed.set ? 'Name, for your own list' : 'Name, for your own list of campaigns'}<input class="inp" data-on="mkC" data-k="name" maxlength="80" value="${esc(c.name)}" id="mkName" autocomplete="off"></label>
      <label class="f">Subject<input class="inp" data-on="mkC" data-k="subject" maxlength="${CAMP_MAX.subject}" value="${esc(c.subject)}" id="mkSubject" autocomplete="off"></label>
      <label class="f">The line shown beside the subject (optional)<input class="inp" data-on="mkC" data-k="preview" maxlength="${CAMP_MAX.preview}" value="${esc(c.preview)}" id="mkPreview" autocomplete="off"></label>
      <div class="grp">The email</div>
      <div class="mk-fields" id="mkFields"><span class="tiny muted">Put in:</span>${CAMP_FIELDS.map(f => `<button type="button" class="mk-chip" data-act="mkField" data-f="${f}">${esc(CAMP_FIELD_NAMES[f])}</button>`).join('')}</div>
      <div class="mk-blocks" id="mkBlocks">${c.blocks.map((b, i) => mkBlockHtml(b, i, c.blocks.length)).join('')}</div>
      <div class="row mk-add">${['p', 'h', 'btn', 'img', 'hr'].map(t => `<button class="btn sm ghost" data-act="mkBAdd" data-t="${t}" ${c.blocks.length >= CAMP_MAX_BLOCKS ? 'disabled' : ''}>${ic('plus')} ${BLOCK_WORDS[t]}</button>`).join('')}${ptOn() ? `<button class="btn sm ghost" data-act="mkAiChange">${ic('spark')} Change it with Ember AI</button>` : ''}</div>
      <label class="f mk-fb">If someone’s first name is not known, write<input class="inp" data-on="mkC" data-k="fallback" maxlength="${CAMP_MAX.fallback}" value="${esc(c.fallback)}" style="max-width:200px" autocomplete="off"></label>
    </section>
    ${ed.set ? `<section class="card stack" id="mkSetCard"><h2>Part of ${esc(setName(ed.set))}</h2><p class="small">${esc((SETS.find(x => x[0] === ed.set) || [])[2] || '')} ${esc((SETS.find(x => x[0] === ed.set) || [])[3] || '')}</p></section>` : `<section class="card stack" id="mkAudCard"><h2>Who it goes to</h2><div id="mkAud" class="stack">${mkAudHtml()}</div></section>`}`;
  const right = `<section class="card stack mk-pv-card"><div class="between"><h2>As it will arrive</h2><button class="link" data-act="mkPvWho" id="mkPvWho">${ed.pvNo ? 'Show with a first name' : 'Show with no first name'}</button></div><div class="mk-pv" id="mkPv">${mkPvHtml()}</div><p class="tiny muted">The foot is added by Ember to every email, with your own business name and address from your Email sender.</p></section>
    <section class="card stack" id="mkCheckCard"><h2>Checks</h2><div id="mkChecks">${mkChecksHtml()}</div><div id="mkSendBox">${mkSendHtml()}</div><p class="tiny muted">${esc(NO_TRACK)}</p></section>`;
  return `<div class="mk-ed ${desk ? 'mk-ed-desk' : ''}" id="mkEd"><div class="between mk-ed-h"><button class="link sl-back" data-act="mkEdBack">${ic('chev-l')} ${ed.set ? 'Follow-ups' : 'Campaigns'}</button><span class="row" style="gap:12px"><span class="as-st" id="mkSt" role="status" aria-live="polite" data-st="${ed.st}">${esc(mkStWords())}</span><button class="icon-btn" data-act="mkEdMenu" aria-label="More">${ic('more')}</button></span></div><div class="mk-ed-g"><div class="mk-ed-l">${left}</div><div class="mk-ed-r">${right}</div></div></div>`;
}
let mkFocus = null;
document.addEventListener('focusin', e => {
  const el = /** @type {HTMLInputElement} */ (e.target);
  if (
    el.closest &&
    el.closest('#mkEdCard') &&
    (el.dataset.on === 'mkB' || el.dataset.on === 'mkC') &&
    el.dataset.k !== 'u' &&
    el.dataset.k !== 'name'
  )
    mkFocus = el;
});
/* a field goes in where the cursor was, in the box last typed in */
A.mkField = ({ f }) => {
  const el = mkFocus && mkFocus.isConnected ? mkFocus : $('#mkBlocks textarea');
  if (!el) return toast('Add some text first, then put the field where you want it.');
  const at = el.selectionStart ?? el.value.length,
    word = '{' + f + '}';
  el.value = (el.value.slice(0, at) + word + el.value.slice(el.selectionEnd ?? at)).slice(
    0,
    +el.maxLength > 0 ? +el.maxLength : 9999,
  );
  el.focus();
  el.setSelectionRange(at + word.length, at + word.length);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
I.mkC = el => {
  const k = el.dataset.k;
  MK.ed.c[k] = el.value;
  mkEdSave([k]);
  if (k !== 'name') {
    MK.ed.c.tested = false;
    mkPaint();
  }
};
I.mkB = el => {
  const b = MK.ed.c.blocks[+el.dataset.i];
  if (!b) return;
  b[el.dataset.k] = el.value;
  MK.ed.c.tested = false;
  mkEdSave(['blocks']);
  mkPaint();
};
I.mkBTo = el => {
  MK.ed.c.blocks[+el.dataset.i].u = el.value;
  mkBlocksChanged();
};
function mkBlocksChanged() {
  MK.ed.c.tested = false;
  mkEdSave(['blocks']);
  const box = $('#mkBlocks'),
    c = MK.ed.c;
  if (box) box.innerHTML = c.blocks.map((b, i) => mkBlockHtml(b, i, c.blocks.length)).join('');
  mkPaint();
}
A.mkBAdd = ({ t }) => {
  if (MK.ed.c.blocks.length >= CAMP_MAX_BLOCKS) return;
  MK.ed.c.blocks.push(blockNew(t));
  mkBlocksChanged();
  const last = $('#mkBlocks .mk-b:last-child .inp');
  if (last) last.focus();
};
const mkBMove = (i, by) => {
  const b = MK.ed.c.blocks,
    j = i + by;
  if (j < 0 || j >= b.length) return;
  [b[i], b[j]] = [b[j], b[i]];
  mkBlocksChanged();
};
A.mkBUp = ({ i }) => mkBMove(+i, -1);
A.mkBDown = ({ i }) => mkBMove(+i, 1);
A.mkBDrop = ({ i }) => {
  const b = MK.ed.c.blocks,
    was = b.splice(+i, 1)[0];
  mkBlocksChanged();
  if (was && (was.x || was.p)) toast('Removed.', '', { label: 'Undo', act: 'mkBUndo' });
  MK.ed.dropB = { i: +i, b: was };
};
A.mkBUndo = () => {
  const d = MK.ed && MK.ed.dropB;
  if (!d) return;
  MK.ed.c.blocks.splice(d.i, 0, d.b);
  MK.ed.dropB = null;
  mkBlocksChanged();
};
A.mkPvWho = () => {
  MK.ed.pvNo = !MK.ed.pvNo;
  $('#mkPvWho').textContent = MK.ed.pvNo ? 'Show with a first name' : 'Show with no first name';
  mkPaint();
};
/* a picture: made smaller on the device, where it was taken dropped, then kept in the coach's own folder of
   the bucket for emails */
async function mkShrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight)),
      cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * k));
    cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = cv.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(img, 0, 0, cv.width, cv.height);
    return await new Promise(res => cv.toBlob(b => res(b), 'image/jpeg', 0.82));
  } finally {
    URL.revokeObjectURL(url);
  }
}
A.mkBPic = async ({ i }) => {
  const f = await pickFile('image/jpeg,image/png');
  if (!f) return;
  let blob = null;
  try {
    blob = await mkShrink(f);
  } catch (e) {}
  if (!blob) return toast('That picture could not be read here. Try a JPEG or a PNG.');
  if (blob.size > CAMP_PIC_MAX) return toast('That picture is too large, even made smaller.');
  const st = campStand(),
    path = (st ? '00000000-0000-4000-8000-000000000000' : Store.uid) + '/' + picName();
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
  } catch (e) {
    return toast('The picture could not be kept. You can have 300 for your emails; check your connection.');
  }
  const b = MK.ed && MK.ed.c.blocks[+i];
  if (!b) return;
  b.p = path;
  mkBlocksChanged();
};
A.mkEdBack = async () => {
  await mkEdFlush();
  const set = MK.ed && MK.ed.set;
  MK.ed = null;
  if (set) {
    MK.sub = 'sets';
    MS.at = 0;
  }
  render();
  mkLoad(true);
};
A.mkEdMenu = (d, el) =>
  openMenu(el, [
    { act: 'mkTplSave', label: 'Save as a template', icon: 'copy' },
    { act: 'mkDupe', label: 'Make a copy', icon: 'plus' },
    { act: 'mkDelAsk', label: 'Delete this draft', icon: 'trash' },
  ]);
A.mkTplSave = () => {
  const c = MK.ed.c;
  if ((CO.mailTpl || []).length >= CAMP_TPL_MAX)
    return toast('That is 30 templates. Remove one from New campaign first.');
  CO.mailTpl = [tplOf(c, c.name || c.subject), ...(CO.mailTpl || [])];
  saveCO();
  toast('Saved as a template. It is under New campaign.', 'good');
};
A.mkDupe = async () => {
  const c = MK.ed.c;
  await mkEdFlush();
  await mkCreate({
    name: ((c.name || c.subject || 'Campaign') + ' (copy)').slice(0, 80),
    subject: c.subject,
    preview: c.preview,
    blocks: c.blocks,
    fallback: c.fallback,
    aud: c.aud,
  });
};
A.mkDelAsk = () =>
  openSheet(
    `${sh('Delete this draft?')}<div class="sheet-b"><p class="small">It has not been sent to anyone, and it cannot be brought back.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Keep it</button><button class="btn" data-act="mkDelGo" id="mkDelGo">Delete</button></div>`,
  );
A.mkDelGo = async () => {
  const id = (MK.ed || MK.rep).c.id;
  clearTimeout(mkSaveT);
  mkSaveKeys = new Set();
  try {
    await mkRpc('mkt_campaign_delete', { p_id: id });
  } catch (e) {
    return toast(mkErr(e));
  }
  closeAll();
  if (MK.ed && MK.ed.set) {
    MK.sub = 'sets';
    MS.at = 0;
  }
  MK.ed = MK.rep = null;
  MK.camps = (MK.camps || []).filter(c => c.id !== id);
  render();
};

/* ---------- a test, then Send ---------- */
A.mkTest = async () => {
  if (MK.busy) return;
  MK.busy = 'test';
  mkSendPaint();
  let r = null;
  try {
    await mkEdFlush();
    r = await mkRpc('mkt_campaign_test', { p_id: MK.ed.c.id });
  } catch (e) {}
  MK.busy = '';
  if (r && r.id) {
    MK.ed.c.tested = true;
    toast('A test is on its way to ' + r.to + '. It can take a minute.', 'good');
  } else toast(sendWhy(r && r.no));
  mkSendPaint();
};
A.mkSendAsk = async () => {
  await mkEdFlush();
  const ed = MK.ed,
    n = audCount(ed.aud),
    now = new Date(),
    late = !goodHour(now),
    at = nextGoodTime(late ? now : new Date(+now + 3600000));
  ed.when = late ? 'later' : 'now';
  openSheet(
    `${sh('Send “' + (ed.c.subject || '').slice(0, 40) + '”')}<div class="sheet-b stack" id="mkSendSheet">
    <p class="mk-count-n"><b class="tn">${n.n}</b> <span>${n.n === 1 ? 'person gets it' : 'people get it'}</span></p>
    ${n.out.length ? `<ul class="mk-out">${n.out.map(o => `<li><b class="tn">${o.n}</b> left out: ${esc(o.w.toLowerCase())}</li>`).join('')}</ul>` : ''}
    ${n.wait ? `<p class="small">${esc(n.wait)}</p>` : ''}
    <div class="grp">When</div>
    <div class="mk-imp-c" role="radiogroup" aria-label="When"><button class="chk" role="radio" data-act="mkWhen" data-v="now" aria-checked="${!late}" aria-pressed="${!late}" id="mkWhenNow"><span class="tb"></span><span>Now</span></button><button class="chk" role="radio" data-act="mkWhen" data-v="later" aria-checked="${late}" aria-pressed="${late}" id="mkWhenLater"><span class="tb"></span><span>At a time I pick</span></button></div>
    <label class="f" id="mkAtW" ${late ? '' : 'hidden'}>Day and time, where you are<input class="inp" type="datetime-local" id="mkAt" value="${localValue(at)}" min="${localValue(now)}" style="max-width:260px"></label>
    ${late ? `<p class="small muted" id="mkLate">It is ${now.toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit', hour12: false })} where you are. Most people read email between 8 in the morning and 8 at night, so the next morning is suggested. You can still choose Now.</p>` : ''}
    <p class="tiny muted">Once it has gone it cannot be taken back or changed. The group is counted again at the moment it goes, so someone who unsubscribes before then is left out.</p></div>
    <div class="sheet-f"><button class="btn ghost" data-act="close">Not yet</button><button class="btn ember" data-act="mkSendGo" id="mkSendGo">${late ? 'Schedule it' : `Send to ${n.n}`}</button></div>`,
  );
};
A.mkWhen = ({ v }) => {
  MK.ed.when = v;
  for (const [id, on] of [
    ['mkWhenNow', v === 'now'],
    ['mkWhenLater', v === 'later'],
  ]) {
    $('#' + id).setAttribute('aria-pressed', on);
    $('#' + id).setAttribute('aria-checked', on);
  }
  $('#mkAtW').hidden = v !== 'later';
  $('#mkSendGo').textContent = v === 'later' ? 'Schedule it' : `Send to ${audCount(MK.ed.aud).n}`;
};
A.mkSendGo = async (d, el) => {
  const ed = MK.ed;
  let at = null;
  if (ed.when === 'later') {
    const t = new Date($('#mkAt').value);
    if (isNaN(+t) || +t < Date.now() + 180000) return toast('Pick a time a few minutes from now or later.');
    at = t.toISOString();
  }
  el.disabled = true;
  let r = null;
  try {
    r = await mkRpc('mkt_campaign_send', { p_id: ed.c.id, p_at: at });
  } catch (e) {}
  if (!r || r.no) {
    el.disabled = false;
    return toast(sendWhy(r && r.no));
  }
  closeAll();
  MK.ed = null;
  toast(
    r.scheduled
      ? 'Scheduled for ' + mkWhenWords(r.scheduled) + '.'
      : `On its way to ${r.to} ${r.to === 1 ? 'person' : 'people'}.`,
    'good',
  );
  await mkLoad(true);
  A.mkCamp({ id: ed.c.id });
};

/* ---------- a campaign that is scheduled, going or gone: what happened ---------- */
async function mkLogLoad() {
  const rep = MK.rep;
  if (!rep) return;
  try {
    rep.log = (await mkRpc('mkt_campaign_log', { p_id: rep.c.id })) || [];
  } catch (e) {
    rep.log = [];
  }
  if (MK.rep === rep) mkDraw();
}
function mkReport() {
  const rep = MK.rep,
    c = rep.c,
    n = c.n || {},
    l = campLine(c),
    fig = (v, w) => `<div><b class="tn">${v || 0}</b><span class="tiny muted">${w}</span></div>`,
    log = rep.log,
    rows = (log || []).filter(
      x => !rep.f || (rep.f === 'delivered' ? ['delivered', 'sent', 'gone'].includes(x.st) : x.st === rep.f),
    );
  const acts =
    c.state === 'scheduled'
      ? `<button class="btn sm ghost" data-act="mkUnsched" id="mkUnsched">Take it off the clock and edit</button>`
      : c.state === 'sending'
        ? `<button class="btn sm ghost" data-act="mkStopAsk" id="mkStop">${ic('stop')} Stop what has not gone</button>`
        : `<button class="btn sm ghost" data-act="mkAgain" id="mkAgain">${ic('undo')} Send again to those it missed</button>`;
  return `<div class="mk-rep" id="mkRep"><div class="between mk-ed-h"><button class="link sl-back" data-act="mkRepBack">${ic('chev-l')} Campaigns</button>${acts}</div>
    <section class="card stack"><div class="mk-row-t"><h2 class="ell">${esc(c.name || c.subject)}</h2>${mkPill(l)}</div><p class="small muted">${esc(l.line)}</p><p class="small">Subject: ${esc(c.subject)}</p>
    ${c.state === 'scheduled' ? `<p class="small muted">Who gets it is counted at the moment it goes.</p>` : `<div class="mk-figs" id="mkFigs">${fig(n.gone, 'sent')}${fig(n.delivered, 'delivered')}${fig(n.bounced, 'bounced')}${fig(n.unsub, 'unsubscribed after it')}${fig(n.out, 'left out')}${n.waiting ? fig(n.waiting, 'waiting to go') : ''}${n.complained ? fig(n.complained, 'marked it as spam') : ''}</div><p class="tiny muted">${esc(NO_TRACK)}</p>`}</section>
    ${
      c.state === 'scheduled'
        ? ''
        : `<section class="card stack" id="mkLog"><div class="between"><h2>Who got it</h2></div><div class="mk-chips" role="group" aria-label="Show">${LOG_F.map(([v, w]) => `<button type="button" class="mk-chip" data-act="mkLogF" data-v="${v}" aria-pressed="${rep.f === v}">${w}</button>`).join('')}</div>${
            log === null
              ? `<p class="empty">Opening</p>`
              : !rows.length
                ? `<p class="empty">Nobody here.</p>`
                : `<ul class="mk-log">${rows
                    .slice(0, 500)
                    .map(
                      x =>
                        `<li><span class="ell"><b>${esc(x.name || x.email || 'No name')}</b>${x.email ? ` <span class="muted">${esc(x.email)}</span>` : ' <span class="muted">Client</span>'}</span><span class="mk-st t-${['bounced', 'complained', 'failed', 'unsub'].includes(x.st) ? 'stop' : x.st === 'out' ? 'none' : x.st === 'waiting' ? 'wait' : 'good'}">${esc(x.st === 'out' ? outWhy(x.why) : LOG_WORDS[x.st] || x.st)}</span></li>`,
                    )
                    .join(
                      '',
                    )}</ul>${rows.length > 500 ? `<p class="tiny muted">The first 500 of ${rows.length}.</p>` : ''}`
          }</section>`
    }</div>`;
}
A.mkRepBack = () => {
  MK.rep = null;
  render();
  mkLoad(true);
};
A.mkLogF = ({ v }) => {
  MK.rep.f = v;
  render();
};
A.mkUnsched = async () => {
  const id = MK.rep.c.id;
  try {
    await mkRpc('mkt_campaign_cancel', { p_id: id });
    const c = await mkRpc('mkt_campaign', { p_id: id });
    toast('Off the clock. It is a draft again.');
    mkEdOpen(c);
    mkLoad(true);
  } catch (e) {
    toast(mkErr(e));
  }
};
A.mkStopAsk = () =>
  openSheet(
    `${sh('Stop this campaign?')}<div class="sheet-b"><p class="small">What has not gone yet will not go. What has already gone cannot be taken back.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Let it finish</button><button class="btn ember" data-act="mkStopGo">Stop it</button></div>`,
  );
A.mkStopGo = async () => {
  const id = MK.rep.c.id;
  try {
    const r = await mkRpc('mkt_campaign_cancel', { p_id: id });
    closeAll();
    toast(`Stopped. ${r.stopped} had not gone and will not.`);
    await mkLoad(true);
    A.mkCamp({ id });
  } catch (e) {
    toast(mkErr(e));
  }
};
/* a second send: a new draft with the same words and group, which the database sends only to people the
   first one did not reach */
A.mkAgain = async () => {
  let c = null;
  try {
    c = await mkRpc('mkt_campaign', { p_id: MK.rep.c.id });
  } catch (e) {}
  if (!c) return toast(mkErr());
  await mkCreate({
    again_of: c.id,
    name: ((c.name || c.subject) + ', again').slice(0, 80),
    subject: c.subject,
    preview: c.preview,
    blocks: c.blocks,
    fallback: c.fallback,
    aud: c.aud,
  });
};
