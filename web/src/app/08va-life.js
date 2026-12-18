/* Where each client is in their time with the coach (clientlife.js): one state, said the same in the Clients
   list, a client's header and the phone's list, as a row of tabs with their counts, and invitations as rows
   of the list. With an account only (guided()); the device-only tests keep the older list. */

/* a client's state on this device: the link's acceptance, their own pause, the coach's archive and break */
const lifeFor = c =>
  c
    ? lifeOf(
        {
          kind: c.kind,
          since: attnSince(c),
          stopped: !!c.paused,
          archived: coArchived(c),
          brk: coMeta(c.id).brk || null,
        },
        today(),
      )
    : null;
/* an invitation's row: the link that waits */
const lifeInv = l => lifeOf({ kind: 'invite', sent: l.created_at }, today());
const lifeInvites = () =>
  coachingOn()
    ? (CG.clients || []).filter(l => l.status === 'invited').sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    : [];
const LIFE_TONE = { invited: '', joining: 'ice', active: '', break: 'gold', stopped: '', archived: '' };
/* the pill: Active, being what most clients are, is left unsaid; `all` says it too (a client's header) */
function lifePill(l, all) {
  if (!l || (l.k === 'active' && !all && !l.from)) return '';
  const t =
    l.k === 'active' && l.from
      ? 'Break from ' + lifeDay(l.from)
      : l.k === 'joining' && l.n
        ? 'Joining, day ' + l.n
        : l.name;
  return `<span class="pill lf-p ${LIFE_TONE[l.k] || ''}" data-life="${l.k}" title="${esc(l.words)}">${esc(t)}</span>`;
}

/* ---------- the tabs over the clients table ---------- */
const lifeFilter = () => (CD.f === 'arch' ? 'archived' : CD.f.startsWith('life:') ? CD.f.slice(5) : '');
function cdLifeTabs() {
  if (!guided()) return '';
  const cs = clientsShown().filter(c => c.kind !== 'me'),
    n = lifeCounts(cs.map(lifeFor).concat(lifeInvites().map(lifeInv))),
    cur = lifeFilter() || (CD.f === 'all' ? 'all' : ''),
    tab = (k, label) =>
      `<button class="lf-t" role="tab" data-act="cdLife" data-k="${k}" aria-selected="${cur === k}"${k !== 'all' && !n[k] && cur !== k ? ' hidden' : ''}>${esc(label)}<span class="tn">${n[k] || 0}</span></button>`;
  return `<div class="lf-tabs" id="cdLife" role="tablist" aria-label="Where each client is">${tab('all', 'Everyone')}${LIFE_KEYS.map(k => tab(k, LIFE_NAME[k])).join('')}</div>${cur && cur !== 'all' ? `<p class="tiny muted lf-about" id="cdLifeAbout">${esc(LIFE_ABOUT[cur])}</p>` : ''}`;
}
A.cdLife = ({ k }) => {
  CD.f = k === 'all' ? 'all' : k === 'archived' ? 'arch' : 'life:' + k;
  CD.view = '';
  cdRedrawRows();
};
/* does a client pass the tab chosen? (Everyone and the Status menu's choices pass everyone not archived) */
const cdLifeOk = c => {
  const k = lifeFilter();
  if (!k || k === 'archived') return true;
  if (k === 'invited') return false;
  const l = lifeFor(c);
  return !!l && l.k === k;
};

/* ---------- invitations as rows of the table ---------- */
function cdInvRows(cols) {
  if (!guided() || !(CD.f === 'all' || CD.f === 'life:invited') || CD.tags.length) return '';
  const q = CD.q.trim().toLowerCase(),
    ls = lifeInvites().filter(
      l =>
        !q ||
        String(l.client_name || '')
          .toLowerCase()
          .includes(q),
    );
  if (!ls.length) return '';
  const span = cols.length + 3;
  return `${CD.f === 'all' ? `<tr class="lf-grp"><td colspan="${span}"><b class="small">Invited, not joined yet</b></td></tr>` : ''}${ls
    .map(l => {
      const life = lifeInv(l),
        late = typeof fdInvLate === 'function' && fdInvLate(l),
        name = l.client_name || 'No name';
      return `<tr class="lf-inv" id="lfInv-${l.id}"><td class="pick"></td><td><span class="row" style="gap:10px"><span class="av sm lf-av">${ic('send')}</span><span style="min-width:0"><b class="ell" style="display:block">${esc(name)}</b><span class="row" style="gap:6px;flex-wrap:wrap">${lifePill(life)}<span class="tiny ${late ? 'fd-stall' : 'muted'}">${esc(life.words)}${late ? ', not accepted yet' : ''}</span></span></span></span></td><td colspan="${cols.length + 1}"><span class="row lf-acts">${lifeInvActs(l, name)}</span></td></tr>`;
    })
    .join('')}`;
}
const lifeInvActs = (l, name) =>
  `<button class="btn sm ghost" data-act="cgInviteCopy" data-code="${esc(l.code)}">${ic('link')} Copy link</button><button class="btn sm ghost" data-act="fdNudge" data-code="${esc(l.code)}" data-name="${esc(name)}">${ic('copy')} Copy a reminder</button><button class="btn sm ghost" data-act="lfEmail" data-id="${l.id}">${ic('send')} Email it again</button><button class="icon-btn" data-act="lfWithdraw" data-id="${l.id}" aria-label="Withdraw the invitation for ${esc(name)}" title="Withdraw">${ic('x')}</button>`;
/* withdrawing asks once, in the row itself: the code stops working and cannot be brought back */
A.lfWithdraw = ({ id }, el) => {
  const box = el && el.parentElement;
  if (!box) return;
  box.dataset.was = box.innerHTML;
  box.innerHTML = `<span class="small">Withdraw it? The link stops working.</span><button class="btn sm ghost" style="color:var(--bad)" data-act="cgInviteCancel" data-id="${esc(id)}">Withdraw</button><button class="btn sm ghost" data-act="lfKeep">Keep it</button>`;
};
A.lfKeep = (_d, el) => {
  const box = el && el.parentElement;
  if (box && box.dataset.was != null) box.innerHTML = box.dataset.was;
};
/* email an invitation again: the server knows the address the coach gave, and refuses a fourth send or one
   within twelve hours; until the owner has set up an email sender it says so */
A.lfEmail = async ({ id }, el) => {
  if (el) el.disabled = true;
  const r = await emailInvite(inviteAccess, id);
  if (el) el.disabled = false;
  toast(
    r.sent
      ? 'Emailed again.'
      : r.why === 'email_off'
        ? 'Ember is not sending emails yet. Copy the link or a reminder and send it yourself.'
        : r.why === 'no_email'
          ? 'There is no email with this invitation. Copy the link and send it yourself.'
          : r.why === 'too_soon'
            ? 'It was emailed in the last twelve hours. Copy a reminder and send it yourself instead.'
            : r.why === 'too_many'
              ? 'It has been emailed three times, which is the most Ember sends. Copy the link instead.'
              : 'It could not be emailed just now. Copy the link instead.',
  );
};

/* ---------- the phone's list ---------- */
function cmInvitesPhone() {
  const ls = guided() ? lifeInvites() : [];
  if (!ls.length) return '';
  return `<div class="grp" id="cmInvH">Invited, not joined yet</div><section class="card" style="padding:4px 14px" id="cmInv">${ls
    .map(l => {
      const life = lifeInv(l),
        late = typeof fdInvLate === 'function' && fdInvLate(l),
        name = l.client_name || 'No name';
      return `<div class="crow lf-prow"><span class="av lf-av">${ic('send')}</span><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(name)}</b><span class="small ${late ? 'fd-stall' : 'muted'}">${esc(life.words)}</span><span class="row lf-acts">${lifeInvActs(l, name)}</span></span></div>`;
    })
    .join('')}</section>`;
}

/* a light or a reason means nothing for a record put away or a client on a break the coach set */
const lifeQuiet = c => (l => !!l && (l.k === 'archived' || l.k === 'break'))(lifeFor(c));
