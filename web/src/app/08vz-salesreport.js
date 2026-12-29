/* Sales, round 4: the report. One view of the Sales page (the fifth tab), for the owner and for someone in a
   seat, who is given only their own rows by the database. Every figure is a row of sales_figures, the one
   place a sales figure is defined: this file asks for the period, the one before it and a breakdown, and
   draws them with the rules in salesreport.js. A rate with fewer than five behind it is a count, never a
   percentage. Money is the coach's own typing (Typed in), what is expected is marked Expected, and neither
   is drawn inside the phone apps or for a seat the owner has not shown money to. The export names sources
   and the team, never a lead. Nothing here goes to Ember AI. */
const SLR = {
  row: /** @type {any} */ (null),
  rowBusy: '',
  p: '',
  by: 'src',
  data: {},
  busy: '',
  err: '',
};
const slrPeriod = () => SLR.p || LS.get('ember:slrP') || 'tm';
const slrCash = () => slMoney() && !isNative();
const slrBys = () =>
  /** @type {[string, string][]} */ ([
    ['src', 'Where they came from'],
    ...(slOwner() && slTeam()
      ? [
          ['setter', 'Who set it'],
          ['closer', 'Who closed it'],
        ]
      : []),
  ]);
const slrBy = () => (slrBys().some(([k]) => k === SLR.by) ? SLR.by : 'src');
const slrKey = () => [SLS.ws, slrPeriod(), slrBy(), today(), SLS.sample ? 's' : ''].join('|');

/* Targets are Coach Command's (set there, kept in the coach's own record): the report only reads them, for
   the owner, never for a seat or the sample. A figure with no target shows none; a running period is held
   against its target scaled by the working days gone, as Command grades it. */
const SLR_FIG = { leads: 'leads', booked: 'calls', show: 'show', close: 'close', contracted: 'contracted' };
const slrTgOn = () => slOwner() && !SLS.sample && typeof bkTargets === 'function' && (coachingOn() || slStand());
function slrGrade(k, val) {
  if (!slrTgOn()) return null;
  const f = figOf(SLR_FIG[k] || '');
  if (!f || (f.kind === 'money' && !slrCash())) return null;
  const { r } = srRanges(slrPeriod(), today()),
    set = bkSet(),
    tgt = targetFor(bkTargets(), f, r, set);
  if (tgt == null) return null;
  return { f, tgt, set, g: gradeOf(f, val, tgt, { share: paceShare(r, today(), set), set }) };
}
function slrGradeHtml(k, val) {
  const x = slrGrade(k, val);
  if (!x) return '';
  return `<span class="slr-tg" data-tg="${k}"><span class="tiny muted">Target ${esc(bzAmount(x.f, x.tgt, x.set.cur))}</span>${x.g ? `<span class="bk-g ${x.g}">${GRADE_WORD[x.g]}</span>` : ''}</span>`;
}
const slrRateVal = q => (q.of ? { v: q.n / q.of, n: q.n, of: q.of } : undefined);
function slrTargetsLine() {
  if (!slrTgOn()) return '';
  const tg = bkTargets(),
    any = Object.values(SLR_FIG).some(k => targetLatest(tg, k, 'w') || targetLatest(tg, k, 'm'));
  return `<p class="tiny muted" id="slrTgLine">${any ? 'Targets are the ones you set in Coach Command. A period still running is held against the working days gone.' : 'Set a target in Coach Command and it is shown here against each figure.'} <button class="link" data-act="bkTargets">${any ? 'Change targets' : 'Set targets'}</button></p>`;
}

async function slrLoad() {
  const key = slrKey();
  if (SLR.busy === key) return;
  SLR.busy = key;
  SLR.err = '';
  const { r, prev } = srRanges(slrPeriod(), today());
  try {
    const api = await slApi(),
      [now, was, parts, why] = await Promise.all([
        api.salesFigures(SLS.ws, r.from, r.to, ''),
        api.salesFigures(SLS.ws, prev.from, prev.to, ''),
        api.salesFigures(SLS.ws, r.from, r.to, slrBy()),
        // counted apart, and left out if it cannot be: the report stands without it
        typeof api.salesWhy === 'function' ? api.salesWhy(SLS.ws, r.from, r.to).catch(() => null) : null,
      ]);
    SLR.data = { [key]: { now: srTotal(now.rows), was: srTotal(was.rows), parts: parts.rows || [], why } };
  } catch (e) {
    SLR.err = slWhy(e);
  }
  SLR.busy = '';
  if (S.tab === 'biz' && slView() === 'report') render();
}
/** After anything in the pipeline changes, the report is asked for again when it is next opened. */
const slrStale = () => {
  SNP.key = ''; // by promotion counts the same people
  SLR.data = {};
  SLR.row = null;
  SLN.day = null;
};

/* The figures row at the top of Today: this month so far in four numbers, each counted by sales_figures like
   the report under it. Nothing is drawn until there is something to count, and money only where the report
   would show it. */
async function slFigLoad(key) {
  if (SLR.rowBusy === key) return;
  SLR.rowBusy = key;
  const { r } = srRanges('tm', today());
  try {
    const got = await (await slApi()).salesFigures(SLS.ws, r.from, r.to, '');
    SLR.row = { key, x: srTotal(got.rows) };
  } catch (e) {
    SLR.row = { key, x: null }; // not counted: the row is left out, and the report says why when opened
  }
  SLR.rowBusy = '';
  if (S.tab === 'biz' && slView() === 'today') render();
}
function slFigRow() {
  if (SLS.sample || !SLS.leads.length) return '';
  const key = [SLS.ws, today()].join('|');
  if (!SLR.row || SLR.row.key !== key) {
    slFigLoad(key);
    return '';
  }
  const x = SLR.row.x;
  if (!x || !(x.leads || x.showed || x.won || x.collected)) return '';
  const cell = (k, n, label) =>
    `<div class="slf-c" data-k="${k}"><b class="tn">${n}</b><span class="tiny muted">${label}</span></div>`;
  return `<button class="card slf" id="slFigs" data-act="slView" data-v="report" aria-label="This month so far. Open the report">
    <span class="tiny muted slf-t">This month so far</span>
    <span class="slf-row">${cell('leads', x.leads, x.leads === 1 ? 'new lead' : 'new leads')}${cell('showed', x.showed, x.showed === 1 ? 'call held' : 'calls held')}${cell('won', x.won, 'said yes')}${slrCash() && x.collected != null ? cell('cash', esc(moneyWords(x.collected, slCur())), 'collected <i class="slf-m">Typed in</i>') : ''}</span>
    <span class="slf-go">${ic('chev-r')}</span></button>`;
}

/* rest: the simpler Sales has its own top and table (08vz-salesnew.js), and folds everything else of it away */
function slReport(rest) {
  const p = slrPeriod(),
    { r, prev } = srRanges(p, today()),
    d = SLR.data[slrKey()],
    head = `<div class="slr-top" id="slrTop" data-tour="sales.report"><label class="slr-per"><span class="tiny muted">Period</span><select class="inp" id="slrP" data-on="slrP" aria-label="The period the report covers">${SR_PERIODS.map(
      ([k, w]) => `<option value="${k}" ${k === p ? 'selected' : ''}>${esc(w)}</option>`,
    ).join(
      '',
    )}</select></label><span class="small muted slr-dates">${esc(inDate(r.from))} to ${esc(inDate(r.to))}</span>${d ? `<button class="btn sm ghost" data-act="slrCsv" id="slrCsv">Export</button>` : ''}</div>`;
  if (SLR.err)
    return `${head}<section class="card stack" id="slrErr"><p class="small">${esc(SLR.err)}</p><button class="btn sm" data-act="slrAgain" style="align-self:flex-start">Try again</button></section>`;
  if (!d) {
    slrLoad();
    return `${head}<section class="card"><p class="empty">Counting.</p></section>`;
  }
  const x = d.now,
    cash = slrCash() && 'contracted' in x,
    funnel = srFunnel(x),
    rates = srRates(x),
    mine = !slOwner();
  const top = rest
    ? ''
    : `${head}
    <section class="card stack" id="slrFunnel"><div class="between"><h2>${mine ? 'Your leads' : 'The pipeline'}, ${esc(lowerFirst(r.label))}</h2></div>
      <p class="small" id="slrLine">${esc(srLine(x, d.was, r.label))}</p>
      <div class="slr-fun">${funnel
        .map(s => {
          const moved = srMoved(s.n, d.was[s.k]);
          return `<div class="slr-step" data-k="${s.k}"><span class="slr-step-n">${esc(s.label)}</span><span class="slr-bar"><i style="width:${s.n ? Math.max(3, s.w) : 0}%"></i></span><b class="tn">${s.n}</b><span class="tiny muted slr-step-m">${esc(moved)}</span>${slrGradeHtml(s.k, { v: s.n })}</div>`;
        })
        .join('')}</div>
      <p class="tiny muted">Before means ${esc(lowerFirst(prev.label))}. ${x.noout ? `${x.noout} ${x.noout === 1 ? 'call that is over has' : 'calls that are over have'} no answer yet, so ${x.noout === 1 ? 'it is' : 'they are'} left out of who showed.` : ''}</p>
      ${slrTargetsLine()}
    </section>`;
  return `${top}
    <section class="card stack" id="slrRates"><h2>How it is going</h2><div class="slr-rates">${rates
      .map(
        q =>
          `<div class="slr-rate" data-k="${q.k}"><span class="tiny muted">${esc(q.label)}</span><b class="${q.pct == null ? 'slr-count' : 'tn'}">${esc(q.words)}</b><span class="tiny muted">${q.pct == null ? (q.of ? 'Too few to call a rate' : '') : `${q.n} of ${q.of}`}</span>${slrGradeHtml(q.k, slrRateVal(q))}<span class="tiny muted slr-how">${esc(q.how)}</span></div>`,
      )
      .join('')}${slrReplyHtml(x)}</div></section>
    ${
      cash
        ? `<section class="card stack" id="slrMoney"><div class="between"><h2>Money</h2><span class="pill slx-typed">Typed in</span></div><div class="slr-rates">${[
            ['Agreed', x.contracted, 'What the sales made in this period were worth.', d.was.contracted, 'contracted'],
            ['Collected', x.collected, 'Payments dated in this period, refunds taken off.', d.was.collected],
            ...(x.refunds ? [['Refunds', x.refunds, 'The refunds alone.', null]] : []),
          ]
            .map(
              ([k, v, how, was, fig]) =>
                `<div class="slr-rate"><span class="tiny muted">${k}</span><b class="tn">${esc(moneyWords(v, slCur()))}</b><span class="tiny muted">${was == null ? '' : 'Before: ' + esc(moneyWords(was, slCur()))}</span>${fig ? slrGradeHtml(fig, { v: Number(v) || 0 }) : ''}<span class="tiny muted slr-how">${how}</span></div>`,
            )
            .join(
              '',
            )}<div class="slr-rate"><span class="tiny muted">Standing in the pipeline <span class="pill">Expected</span></span><b class="tn">${esc(moneyWords(x.pipeline, slCur()))}</b><span class="tiny muted slr-how">What the people booked, shown and offered are expected to be worth, as of now.</span></div></div><p class="tiny muted">Your own record. Ember takes no payment here.</p></section>`
        : ''
    }
    ${slrWhy(d, r)}
    ${slrParts(d, r, cash)}
    ${slbStayCard()}`;
}
/* What stood in the way: the objections ticked on calls and the reasons given for a lost lead, counted, most
   common first. The words to write from are counts and the fixed words only, and go nowhere but the
   clipboard or, on a press, Marketing's own draft box. */
function slrWhyRows(d) {
  const why = (d && d.why) || {};
  return { obj: whyRows(why.obj, slObjWords), lost: whyRows(why.lost, lostWords) };
}
function slrWhy(d, r) {
  const { obj, lost } = slrWhyRows(d);
  if (!obj.length && !lost.length) return '';
  const list = (rows, id, h) =>
      rows.length
        ? `<div class="slr-why-c" id="${id}"><div class="grp">${h}</div><ul class="slr-why-l">${rows.map(x => `<li><span>${esc(x.w)}</span><b class="tn">${x.n}</b></li>`).join('')}</ul></div>`
        : '',
    mail = slOwner() && !SLS.sample && typeof A.mkOpen === 'function' && areaOn('mkt');
  return `<section class="card stack" id="slrWhy"><h2>What stood in the way, ${esc(lowerFirst(r.label))}</h2>
    <div class="slr-why">${list(obj, 'slrWhyObj', 'Raised on calls')}${list(lost, 'slrWhyLost', 'Why people did not go ahead')}</div>
    <p class="tiny muted">Counted from what was ticked on calls and chosen when a lead was lost. What comes up most is worth answering in what you post.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-act="slrWhyCopy" id="slrWhyCopy">${ic('copy')} Copy as notes for a post</button>${mail ? `<button class="btn sm ghost" data-act="slrWhyMail" id="slrWhyMail">Draft an email about it</button>` : ''}</div></section>`;
}
function slrWhyWords() {
  const d = SLR.data[slrKey()],
    { r } = srRanges(slrPeriod(), today()),
    { obj, lost } = slrWhyRows(d);
  return whyBrief(obj, lost, lowerFirst(r.label));
}
A.slrWhyCopy = () => {
  const t = slrWhyWords();
  if (t) copyText(t, 'Copied. It holds counts only, nobody’s name or words.');
};
/* Marketing's own box, with the notes in it for the coach to read and change: nothing is asked of Ember AI
   until they press Draft it there */
A.slrWhyMail = () => {
  const t = slrWhyWords();
  if (!t) return;
  A.mkOpen({ sub: 'camps' });
  let tries = 0;
  const put = () => {
    const box = /** @type {any} */ ($('#mkAskT'));
    if (box) {
      box.value = t.slice(0, 400);
      box.focus();
    } else if (++tries < 20) setTimeout(put, 150);
  };
  setTimeout(put, 150);
};
const lowerFirst = s => srLower(s);
/* Time to first reply, beside the rates: working time only, by the owner's replying hours */
function slrReplyHtml(x) {
  const q = srReply(x);
  if (!q) return '';
  const set = replySet(SLS.settings);
  return `<div class="slr-rate" data-k="reply" id="slrReply"><span class="tiny muted">Time to first reply</span><b class="${q.med == null ? 'slr-count' : 'tn'}">${esc(q.words)}</b><span class="tiny muted">${esc(q.sub)}</span><span class="tiny muted slr-how">From someone coming in to the first message logged or call booked, counting only ${esc(set.from)} to ${esc(set.to)} on your working days. You aim for ${esc(minsWords(set.mins))}.</span></div>`;
}

function slrParts(d, r, cash) {
  const by = slrBy(),
    bys = slrBys(),
    rows = srBreak(d.parts, /** @type {any} */ (by), k => (by === 'src' ? srcWords(k) || k : slWho(k))),
    seg =
      bys.length > 1
        ? `<div class="seg slr-seg" role="tablist" aria-label="Break it down by">${bys.map(([k, w]) => `<button type="button" role="tab" data-act="slrBy" data-k="${k}" aria-selected="${k === by}" aria-pressed="${k === by}">${w}</button>`).join('')}</div>`
        : '';
  return `<section class="card stack" id="slrParts"><div class="between slr-ph"><h2>${bys.length > 1 ? 'Broken down' : 'Where they came from'}</h2>${seg}</div>${
    rows.length
      ? `<div class="slr-tw tscroll"><table class="slr-t"><thead><tr><th scope="col">${by === 'src' ? 'Source' : 'Person'}</th><th scope="col">Came in</th><th scope="col">Calls</th><th scope="col">Showed</th><th scope="col">Said yes</th><th scope="col">Close</th><th scope="col">First reply</th>${cash ? '<th scope="col">Agreed</th><th scope="col">Collected</th>' : ''}</tr></thead><tbody>${rows
          .map(
            x =>
              `<tr data-k="${esc(x.k)}"><th scope="row">${x.k ? `<button class="link" data-act="slrRow" data-k="${esc(x.k)}">${esc(x.label)}</button>` : esc(x.label)}</th><td class="tn">${x.leads || 0}</td><td class="tn">${x.booked || 0}</td><td class="tn">${x.showed || 0}</td><td class="tn">${x.won || 0}</td><td>${esc(x.rates[2].of ? x.rates[2].words : '')}</td><td>${esc((srReply(x) || { words: '' }).words)}</td>${cash ? `<td class="tn">${esc(moneyWords(x.contracted, slCur()))}</td><td class="tn">${esc(moneyWords(x.collected, slCur()))}</td>` : ''}</tr>`,
          )
          .join(
            '',
          )}</tbody></table></div><p class="tiny muted">A name opens the list showing those people for ${esc(lowerFirst(r.label))}.</p>`
      : `<p class="empty">Nothing to break down in ${esc(lowerFirst(r.label))}.</p>`
  }</section>`;
}

I.slrP = el => {
  SLR.p = el.value;
  LS.set('ember:slrP', el.value);
  render();
};
A.slrBy = ({ k }) => {
  SLR.by = k;
  render();
};
A.slrAgain = () => {
  SLR.err = '';
  slrStale();
  render();
};
A.slrRow = ({ k }) => {
  const { r } = srRanges(slrPeriod(), today()),
    by = slrBy();
  A.slOpen(by === 'src' ? { src: k, from: r.from, to: r.to } : { who: k, from: r.from, to: r.to });
};
A.slrCsv = () => {
  const d = SLR.data[slrKey()];
  if (!d) return;
  const { r } = srRanges(slrPeriod(), today()),
    by = slrBy(),
    rows = srBreak(d.parts, /** @type {any} */ (by), k => (by === 'src' ? srcWords(k) || k : slWho(k))),
    strip = x => {
      if (slrCash()) return x;
      const { contracted, collected, refunds, pipeline, ...rest } = x;
      return rest;
    };
  saveFile(
    `ember-sales-${r.from}-to-${r.to}.csv`,
    srCsv(r, strip(d.now), rows.map(strip), by === 'src' ? 'Source' : 'Person'),
    'text/csv',
  );
  toast(
    slTeam()
      ? 'Saved as a file. It names sources and your team, never a lead.'
      : 'Saved as a file. It names sources, never a lead.',
  );
};
