// Sales, rebuilt: round 4, beyond the other tools (owner's approval, 17 December 2026, "Approve as recommended", of
// "Sales, rebuilt: the plan": https://claude.ai/artifact/Tz1icb82zw2t6CNXqP98Tp). The screens; the rules are in
// salesbeyond.js. State SLB.
//
// - How a lead reads (slbReadHtml, inside At a glance): lines in words, each from something counted.
// - Clients who stay (slbStayCard, on Numbers): sales_stay, by source, setter or closer.
// - Win-back (slbWinCard, on Today): Not now leads whose day has come and former clients, with words to copy.
// - A setter's morning (slbMorning, on Today for a seat): their own list and their own reply time, never money.
// Nothing here is sent to anyone, and nothing goes to Ember AI.

const SLB = {
  stay: {}, // slrKey() + by -> { rows } | { err }
  stayBusy: '',
  stayBy: 'src',
  former: null, // the coach's former clients, read once a visit
  formerBusy: false,
  morn: null, // { key, x }
  mornBusy: '',
  winOpen: false,
};

/* ---------- how a lead reads ---------- */
function slbReadHtml(l, one) {
  if (!l || l.sample) return '';
  const qs = typeof qualOf === 'function' ? qualOf(SLS.settings) : [];
  const fit = qs.length ? fitMark(l.qual, fitOf(SLS.settings, qs), qs) : null;
  const r = slLeadRead(l, one ? one.events : [], fit);
  if (r.k === 'none') return '';
  return `<div class="slb-read" id="slRead" data-k="${r.k}"><div class="between"><b class="small">How they read</b><span class="pill slb-k" data-k="${r.k}">${esc(READ_WORDS[r.k])}</span></div>
    <ul class="slb-lines">${r.lines.map(x => `<li class="small" data-tone="${x.tone}"><i aria-hidden="true"></i>${esc(x.t)}</li>`).join('')}</ul>
    <p class="tiny muted">Counted from what is on this page. Never a score, and never Ember AI.</p></div>`;
}

/* ---------- clients who stay ---------- */
const slbStayKey = () => slrKey() + '|' + SLB.stayBy;
async function slbStayLoad(key) {
  if (SLB.stayBusy === key) return;
  SLB.stayBusy = key;
  const { r } = srRanges(slrPeriod(), today());
  try {
    const api = await slApi();
    if (typeof api.salesStay !== 'function') throw { code: 'none' };
    // three months back as well, so a period just gone still has people who could have reached three months
    SLB.stay[key] = await api.salesStay(SLS.ws, r.from, r.to, SLB.stayBy);
  } catch (e) {
    SLB.stay[key] = { err: e && e.code === 'none' ? '' : slWhy(e) };
  }
  SLB.stayBusy = '';
  if (S.tab === 'biz' && slView() === 'report') render();
}
function slbStayName(k) {
  if (SLB.stayBy === 'src') return k ? srcWords(k) || k.charAt(0).toUpperCase() + k.slice(1) : 'Not set';
  return k ? slWho(k) : 'Nobody';
}
function slbStayCard() {
  if (SLS.sample) return '';
  const key = slbStayKey(),
    d = SLB.stay[key];
  if (!d) {
    slbStayLoad(key);
    return '';
  }
  if (d.err != null && !d.rows)
    return d.err ? `<section class="card" id="slStay"><p class="small muted">${esc(d.err)}</p></section>` : '';
  const rows = stayRows(d.rows || [], slbStayName),
    line = stayLine(rows),
    bys = [['src', 'Source']].concat(
      slTeam()
        ? [
            ['setter', 'Setter'],
            ['closer', 'Closer'],
          ]
        : [],
    );
  const seg =
    bys.length > 1
      ? `<div class="seg" role="tablist" aria-label="Count clients who stay by">${bys.map(([k, w]) => `<button role="tab" aria-selected="${SLB.stayBy === k}" class="${SLB.stayBy === k ? 'on' : ''}" data-act="slbStayBy" data-by="${k}">${w}</button>`).join('')}</div>`
      : '';
  return `<section class="card stack" id="slStay"><div class="between slr-ph"><h2>Clients who stay</h2>${seg}</div>
    <p class="small muted">Of the people who became clients in this period, how many were still coaching three months after they started.</p>
    ${
      rows.length
        ? `${line ? `<p class="small" id="slStayLine">${esc(line)}</p>` : ''}<div class="slb-stay">${rows
            .map(
              x =>
                `<div class="slb-sr" data-k="${esc(x.k)}"><b class="small">${esc(x.n)}</b><span class="tiny muted">${x.joined} became ${x.joined === 1 ? 'a client' : 'clients'}</span><span class="small">${esc(x.words)}</span></div>`,
            )
            .join('')}</div>`
        : `<p class="small muted" id="slStayNone">Nobody became a client from Sales in this period.</p>`
    }
    <p class="tiny muted">Counted from the date each person accepted.${slTeam() ? ' Someone moved to another coach in your team still counts as staying.' : ''} A rate is said once five people have reached three months.</p></section>`;
}
A.slbStayBy = ({ by }) => {
  SLB.stayBy = ['src', 'setter', 'closer'].includes(by) ? by : 'src';
  render();
};

/* ---------- win-back ---------- */
function slbPut() {
  if (slStand() || SLS.sample) return (SLB.put = SLB.put || {});
  if (isCoach()) return (CO.slWin = CO.slWin || {});
  return (SLB.put = SLB.put || {});
}
async function slbFormerLoad() {
  if (SLB.formerBusy) return;
  SLB.formerBusy = true;
  try {
    const api = await slApi();
    SLB.former = typeof api.former === 'function' ? (await api.former()) || [] : [];
  } catch (e) {
    SLB.former = [];
  }
  SLB.formerBusy = false;
  if (S.tab === 'biz' && ['today', 'board'].includes(slView())) render();
}
function slbWin() {
  if (SLS.sample) return null;
  if (slOwner() && SLB.former == null) {
    slbFormerLoad();
    return null;
  }
  return winBack(
    SLS.leads.filter(l => !l.sample),
    slOwner() ? SLB.former || [] : [],
    today(),
    slbPut(),
  );
}
const slbCoachName = () => String(P.coachName || P.name || '').split(/\s+/)[0];
/** @param {boolean} [gone] only former clients: the new list already has those who said not now until today */
function slbWinCard(gone = false) {
  const w = slbWin();
  if (w && gone) w.back = [];
  if (!w || !(w.back.length + w.gone.length)) return '';
  const rows = [
    ...w.back.map(l => ({
      key: 'l:' + l.id,
      kind: 'back',
      first: l.first,
      name: leadName(l),
      sub: 'Said not now until ' + inDate(l.backOn),
      id: l.id,
    })),
    ...w.gone.map(f => ({
      key: 'f:' + f.id,
      kind: 'former',
      first: String(f.name || '').split(/\s+/)[0],
      name: f.name || 'A former client',
      sub: `Left ${Math.round(f.days / 30)} months ago`,
    })),
  ];
  const shown = SLB.winOpen ? rows : rows.slice(0, 4);
  return `<section class="card stack" id="slWin"><div class="between"><h2>Worth getting back in touch</h2><span class="tiny muted">${rows.length}</span></div>
    <p class="small muted">${gone ? 'Clients' : 'People who said not now, on the day they asked for, and clients'} who left between two months and a year ago. The words are a start: change them before you send them yourself.</p>
    <div class="slb-win">${shown
      .map(
        x =>
          `<div class="slb-wr" data-key="${esc(x.key)}"><div><b class="small">${x.id ? `<button class="link" data-act="slOpen" data-lead="${esc(x.id)}">${esc(x.name)}</button>` : esc(x.name)}</b><span class="tiny muted">${esc(x.sub)}</span></div><span class="row" style="gap:6px"><button class="btn sm ghost" data-act="slbWinCopy" data-key="${esc(x.key)}">${ic('copy')} Copy words</button><button class="btn sm ghost" data-act="slbWinPut" data-key="${esc(x.key)}" aria-label="Put ${esc(x.name)} away">Put away</button></span></div>`,
      )
      .join(
        '',
      )}</div>${rows.length > shown.length ? `<button class="link" data-act="slbWinMore">Show all ${rows.length}</button>` : ''}
    <p class="tiny muted">Ember sends nothing. Former clients are your own record of who you coached, by name only.</p></section>`;
}
function slbWinRow(key) {
  const w = slbWin();
  if (!w) return null;
  if (key.startsWith('l:')) {
    const l = w.back.find(x => 'l:' + x.id === key);
    return l ? { kind: 'back', first: l.first } : null;
  }
  const f = w.gone.find(x => 'f:' + x.id === key);
  return f ? { kind: 'former', first: String(f.name || '').split(/\s+/)[0] } : null;
}
A.slbWinCopy = async ({ key }) => {
  const r = slbWinRow(key);
  if (!r) return;
  const t = winWords(r.kind, r.first, slbCoachName());
  try {
    await navigator.clipboard.writeText(t);
    toast('Copied. Change them before you send.', 'good');
  } catch (e) {
    toast('Could not copy here.', 'warn');
  }
};
A.slbWinPut = ({ key }) => {
  const put = slbPut();
  put[key] = today();
  if (isCoach() && !slStand() && put === CO.slWin) saveCO();
  render();
  toast('Put away.', 'good', { label: 'Undo', act: 'slbWinBack', data: { key } });
};
A.slbWinBack = ({ key }) => {
  delete slbPut()[key];
  if (isCoach() && !slStand()) saveCO();
  render();
};
A.slbWinMore = () => {
  SLB.winOpen = true;
  render();
};

/* ---------- a setter's morning ---------- */
async function slbMornLoad(key) {
  if (SLB.mornBusy === key) return;
  SLB.mornBusy = key;
  const { r } = srRanges('tw', today());
  try {
    const got = await (await slApi()).salesFigures(SLS.ws, r.from, r.to, '');
    SLB.morn = { key, x: srTotal(got.rows) };
  } catch (e) {
    SLB.morn = { key, x: null };
  }
  SLB.mornBusy = '';
  if (S.tab === 'biz' && ['today', 'board'].includes(slView())) render();
}
function slbMorning(g) {
  if (slOwner() || SLS.sample) return '';
  const key = [SLS.ws, today()].join('|');
  if (!SLB.morn || SLB.morn.key !== key) slbMornLoad(key);
  const x = SLB.morn && SLB.morn.key === key ? SLB.morn.x : null,
    list = snOn() ? snNeeds() : workList(g),
    lines = morningLines({ list }, x && { replyMed: x.replyMed, replied: x.replied });
  const hr = new Date().getHours(),
    hi = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  return `<section class="card stack slb-morn" id="slMorning"><h2>${hi}</h2>${lines.map(t => `<p class="small">${esc(t)}</p>`).join('')}</section>`;
}
