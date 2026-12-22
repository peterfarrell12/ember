/* Ember source, 08vv-calbiz.js: Sales and Marketing on the coach's one calendar (round 3 of the plan the owner
   approved on 22 December 2026, "Build it as shown"). The calendar across every client (08vv-calall.js) gains the
   follow-ups due, the posts and the emails that go out, and says when people can book a call. Each is read from
   where it is kept: a follow-up from its lead (slAgendaRows), a post from the content plan (mqList), an email from
   its campaign. A row opens that lead or that post, where it is changed. Nothing is kept here and nothing is sent.
   It is there while the simpler Sales or the simpler Marketing is on (jnOn), and draws only what each of them has. */
const jnOn = () => snOn() || mnOn();
/* the three parts of a coach's week. A client's call is the client's; a lead's is Sales'. */
const CCL_AREAS = [
  ['all', 'Everything'],
  ['c', 'Clients'],
  ['s', 'Sales'],
  ['m', 'Marketing'],
];
const cclArea = g => (g === 'sales' || g === 'follow' ? 's' : g === 'out' ? 'm' : 'c');
const cclFilters = () => (jnOn() ? CCL_AREAS.filter(([k]) => (k === 's' ? slOn() : k === 'm' ? mnOn() : true)) : CCL_F);
/** whether something in this group is drawn under the filter that is on. @param {string} g @param {string} f */
function cclKeeps(g, f) {
  if (f === 'all') return true;
  if (!jnOn()) return f === g || (f === 'call' && g === 'sales');
  return f === cclArea(g) && (f !== 'c' || CCL.only === 'all' || CCL.only === g);
}
/* the filter as it stands: one kept from before the calendar was joined up reads as Everything */
const cclNow = () => (cclFilters().some(([k]) => k === CCL.f) ? CCL.f : 'all');

/* ---------- what each area puts on a day ---------- */
function cclFollows(k) {
  if (!jnOn() || !slOn()) return [];
  const tk = today();
  return slAgendaRows(k, k)
    .filter(r => r.k === 'lead')
    .map(r => {
      const l = slLead(r.lead),
        open = !!(l && l.next && l.next.due === k && SL_OPEN.includes(l.kind));
      return {
        c: { id: '', name: r.n || 'A lead', kind: 'lead' },
        lead: r.lead,
        g: 'follow',
        it: {
          kind: 'ev',
          icon: 'users',
          label: open ? l.next.what || 'Follow up' : 'Come back to them',
          sub: [r.tm, k < tk ? 'Overdue' : ''].filter(Boolean).join(', '),
          tm: r.tm,
        },
      };
    });
}
/* the plan is read once a drawing, whatever the number of days on the screen */
let CCL_OUT = null;
function cclOut(k) {
  if (!mnOn() || MQ.sample) return [];
  if (!CCL_OUT) {
    const x = mqX();
    CCL_OUT = new Map();
    // what went and is on no plan is here too, so a day gone by still says what was sent
    const gone = plannedMails(mcList(), MK.camps || [], ['sending', 'sent']);
    for (const p of [...mqList(), ...gone])
      if (p.d) CCL_OUT.set(p.d, [...(CCL_OUT.get(p.d) || []), { p, st: pieceState(p, x) }]);
    setTimeout(() => (CCL_OUT = null));
  }
  return (CCL_OUT.get(k) || []).map(({ p, st }) => ({
    c: { id: '', name: p.title || (pieceKind(p) === 'email' ? 'An email' : 'A post'), kind: 'out' },
    out: p.id,
    camp: st === 'sent' ? p.mail : '',
    mail: pieceKind(p) === 'email',
    g: 'out',
    it: {
      kind: st === 'fail' || st === 'missed' ? 'miss' : 'ev',
      icon: { email: 'send', story: 'camera', post: 'pen' }[pieceKind(p)],
      done: st === 'done' || st === 'sent' ? 1 : 0,
      label: pieceWhere(p, st),
      // whose job a post is waits for the server's answer
      sub:
        MQ.got || pieceKind(p) === 'email'
          ? {
              draft: 'Not scheduled yet',
              done: 'Posted',
              sent: 'Sent',
              copy: k > today() ? 'You post this one' : 'For you to post',
            }[st] || ''
          : '',
      tm: pieceTime(p),
    },
  }));
}
/** the hours a lead can book on this day, in words, while their booking link is on; '' otherwise */
function cclBook(k, short = false) {
  if (!cclKeeps('sales', cclNow()) || !jnOn() || !slOn() || SLS.sample || k < today()) return '';
  if (!(SLC.state && SLC.state.live && SLC.state.on)) return '';
  const w = dayHours(SLS.settings, k);
  if (!w) return '';
  const tz = callsOf(SLS.settings).tz;
  if (short) return `Open to book ${w}`;
  return `People can book ${w}${tz === slcMyTz() ? '' : ` (${tz.split('/').pop().replace(/_/g, ' ')} time)`}, around what is already on.`;
}
/* read what the two areas have not read yet; the page is drawn again as each arrives */
function cclAreasLoad() {
  if (!jnOn()) return;
  if (slOn() && SLS.home === undefined) slLoad();
  else if (slOn() && !SLC.state && !CCL.asked && !SLS.sample) {
    CCL.asked = 1;
    slcState().then(() => S.tab === 'ccal' && !sheets.length && drawSoon());
  }
  if (mnOn()) {
    if (MK.people === undefined || Date.now() - MK.at > 20000) mkLoad();
    mqLoad();
    mqMails();
  }
}

/* ---------- its controls ---------- */
const cclCanHours = () => jnOn() && slOn() && slOwner() && !!SLS.home && !SLS.sample;
const cclHoursBtn = () =>
  cclCanHours()
    ? `<button class="btn sm ghost" data-act="slCallsEd" data-tab="hours" id="cclHours">${ic('clock')} When people can book</button>`
    : '';
/* under Clients, one kind at a time, as the calendar has always offered */
const cclOnly = () =>
  jnOn() && cclNow() === 'c'
    ? `<select class="inp ccl-only" id="cclOnly" data-on="cclOnly" aria-label="What to show for your clients">${CCL_F.map(
        ([k, w]) => `<option value="${k}" ${k === CCL.only ? 'selected' : ''}>${w}</option>`,
      ).join('')}</select>`
    : '';
/* a sample left on would leave the coach's own out of the calendar without a word */
const cclSamples = () =>
  !jnOn()
    ? ''
    : [
        slOn() && SLS.sample ? ['Your own leads and calls', 'slSampleOff'] : null,
        mnOn() && MQ.sample ? ['Your own posts and emails', 'mqSample'] : null,
      ]
        .filter(Boolean)
        .map(
          ([w, act]) =>
            `<div class="banner ccl-smp">${ic('users')}<span>${w} are not here while the sample is on. <button class="link" data-act="${act}">Show mine</button></span></div>`,
        )
        .join('');
/* a day of the week view in a few rows: more than three clients' sessions, or things set, are said as one */
function cclBrief(list, k) {
  if (!jnOn() || cclNow() !== 'all') return list.map(x => cclRow(x, k, true)).join('');
  const many = { ck: 'check-ins', train: 'sessions', set: 'things you set' };
  let out = '';
  for (const x of list) {
    const of = many[x.g] ? list.filter(y => y.g === x.g) : [];
    if (of.length <= 3) out += cclRow(x, k, true);
    else if (of[0] === x) {
      const done = of.filter(y => y.it.done).length;
      out += `<button class="cal-it ccl-it a-c" data-act="cclSel" data-d="${k}" data-to="m"><span class="grow"><b>${of.length} ${many[x.g]}</b><small class="muted" style="display:block">${done ? `${done === of.length ? 'All' : done} done` : 'See them'}</small></span></button>`;
    }
  }
  return out;
}
/* an email that has gone opens on its own page, with who got it */
A.cclMail = ({ id }) => {
  A.mkOpen({ sub: 'camps' });
  A.mkCamp({ id });
};
I.cclOnly = el => {
  CCL.only = CCL_F.some(([k]) => k === el.value) ? el.value : 'all';
  render();
};
/* Marketing's own way here: what goes out, on the calendar */
A.cclGo = ({ f }) => {
  CCL.f = cclFilters().some(([k]) => k === f) ? f : 'all';
  CCL.sel = today();
  CCL.mon = CCL.sel.slice(0, 7);
  A.tab({ tab: 'ccal' });
};

/* ---------- Results: by promotion ---------- */
/* what each promotion brought in the period Results is showing, counted by the server under its link */
const SNP = { key: '', res: null, busy: '' };
async function snPromoLoad(r) {
  const key = r.from + ':' + r.to;
  if (SNP.busy === key || SNP.key === key) return;
  SNP.busy = key;
  const res = await mkRpc('mkt_sources', { p_from: r.from, p_to: r.to }).catch(() => null);
  if (SNP.busy !== key) return; // another period was chosen meanwhile
  Object.assign(SNP, { key, res: res && Array.isArray(res.rows) ? res : null, busy: '' });
  if (S.tab === 'biz' && !sheets.length) render();
}
function snByPromo(r) {
  if (!mnOn() || !slOwner() || SLS.sample) return '';
  const list = promosClean(CO.promos).filter(p => p.link);
  if (!list.length) return '';
  snPromoLoad(r);
  if (SNP.key !== r.from + ':' + r.to || !SNP.res) return '';
  // every promotion that ran in the period, one that brought nobody too
  const rows = list
    .map(p => ({ p, f: promoFigs(p, SNP.res) }))
    .filter(
      ({ p, f }) => f.leads || f.won || f.calls || (!p.end && (!p.on || p.on <= r.to) && (!p.till || p.till >= r.from)),
    );
  return `<section class="card stack" id="snPromos"><h2>By promotion</h2>${
    rows.length
      ? `<table class="sn-from"><thead><tr><th scope="col">Promotion</th><th scope="col">Leads</th><th scope="col">Calls</th><th scope="col">Joined</th></tr></thead><tbody>${rows
          .map(
            ({ p, f }) =>
              `<tr><th scope="row"><button class="link" data-act="mqPromo" data-id="${esc(p.id)}">${esc(p.n)}</button></th><td class="tn">${f.leads ? `<button class="link" data-act="slOpen" data-link="${esc(p.link)}" data-link-name="${esc(p.n)}" data-from="${esc(r.from)}" data-to="${esc(r.to)}" aria-label="${f.leads} from ${esc(p.n)}, see them">${f.leads}</button>` : 0}</td><td class="tn">${f.calls}</td><td class="tn">${f.won}</td></tr>`,
          )
          .join(
            '',
          )}</tbody></table><p class="tiny muted">Tap a promotion to open it, or its leads to see those people.</p>`
      : `<p class="empty">Nobody has come from a promotion in ${esc(lowerFirst(r.label))}.</p>`
  }</section>`;
}

/* ---------- Coach Command: a post that needs the coach today ---------- */
/* one that did not go out, or whose time has come and is the coach's to post; everything else looks after itself */
function mqQueueRows() {
  if (!mnOn() || MQ.sample) return [];
  const list = mcList().filter(p => p.d);
  if (!list.length) return [];
  // no row until the server has said what went: a post that is already up must never be asked for again
  if (!MQ.got) return (mqLoad(), []);
  const x = mqX(),
    now = Date.now();
  return list
    .map(p => ({ p, st: pieceState(p, x), at: pieceAt(p) }))
    .filter(q => (q.st === 'fail' && q.at > now - 7 * 864e5) || (q.st === 'copy' && q.at <= now && q.at > now - 864e5))
    .map(({ p, st }) => ({
      id: `mk:${p.id}:${st}:${p.d}`,
      pri: st === 'fail' ? 45 : 43,
      name: p.title,
      tone: st === 'fail' ? 'bad' : 'gold',
      what: st === 'fail' ? 'A post did not go out' : 'Ready for you to post',
      why: pieceWhere(p, st),
      go: 'Open',
      act: `data-act="mqOpen" data-id="${esc(p.id)}"`,
    }));
}
