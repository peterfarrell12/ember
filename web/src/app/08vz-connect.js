// @ts-check
// Connections, the page (Settings, Connections; the rules and words are in connect.js). One row a tool with how it
// stands, and one sheet a tool with both ways in: new ones as they happen, and what is there already. State CN.
//
// A key a coach makes in another tool is read from its field when they press the button, goes to the `connect` function and
// is not kept here either. People read from a tool go to the check screens a file goes to (Sales' and Email's "Bring in
// a list"), so nobody is added before the coach has seen the list.

const CN = {
  list: /** @type {any[] | null} */ (null),
  at: 0,
  busy: false,
  k: '', // the tool whose sheet is open
  made: /** @type {any} */ (null), // an address just made, with its key
  sure: '', // the connection being removed
  work: '', // what is being done, in words
  err: '',
  t: 0,
};
const cnUrl = key => aiAccess.url.replace(/\/ai$/, '/connect/in/') + key;
/* The browser test stands in for the server with window.__connStand, honoured only in the device-only mode */
const cnStand = () => (!Store.durable && guided() && /** @type {any} */ (window).__connStand) || null;
const cnOn = () => (coachingOn() || !!cnStand()) && !DEMO;
async function cnRpc(name, args) {
  const st = cnStand();
  if (st) return st(name, args || {});
  const { data, error } = await (await supabaseClient()).rpc(name, args || {});
  if (error) throw error;
  return data;
}
const cnAccess = { ...aiAccess, url: aiAccess.url.replace(/\/ai$/, '/connect') };
const cnFn = (action, extra) => {
  const st = cnStand();
  return st ? st('fn:' + action, extra) : whoopCall(cnAccess, action, extra);
};
const cnRows = k => (CN.list || []).filter(r => (r.tool || 'other') === k);
const cnWhen = iso => {
  const d = new Date(iso),
    m = Math.round((Date.now() - +d) / 60000);
  return m < 2 ? 'just now' : m < 60 ? `${m} minutes ago` : `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
};
/** How many connections the coach has, for Marketing's card: 0 until read. */
function cnCount() {
  if (CN.list === null && !CN.busy && cnOn()) setTimeout(() => cnLoad(), 0);
  return (CN.list || []).length;
}
async function cnLoad(force) {
  if (CN.busy || !cnOn() || (!force && Date.now() - CN.at < 20000)) return;
  CN.busy = true;
  const was = JSON.stringify(CN.list);
  try {
    CN.list = (await cnRpc('connect_list')) || [];
  } catch (e) {
    CN.list = CN.list || [];
  }
  CN.at = Date.now();
  CN.busy = false;
  if (JSON.stringify(CN.list) === was) return;
  cnStateDraw();
  if (!sheets.length && (S.tab === 'settings' || S.tab === 'mkt')) drawSoon();
}

/* ---------- the page: a section of Settings ---------- */
function cnLine() {
  if (CN.list === null) return 'Calendly, forms, email lists and more';
  const n = CN.list.length,
    bad = CN.list.some(r => r.err);
  return n ? `${n} connected${bad ? ', one needs a look' : ''}` : 'Nothing connected yet';
}
function cnPill(k) {
  const s = connState(connWorst(cnRows(k)), cnWhen);
  return s.k === 'off' ? '' : `<span class="pill ${{ on: 'good', test: 'good', err: 'bad' }[s.k] || ''}">${s.w}</span>`;
}
const cnRow = (act, data, name, sub, right) =>
  `<button class="st-r st-a cn-r" data-act="${act}" ${data}><span class="cn-l" aria-hidden="true">${esc(name[0])}</span><span class="st-k"><b>${esc(name)}</b><small>${esc(sub)}</small></span>${right || ''}${ic('chev-r')}</button>`;
const CN_HOW = t =>
  [
    (t.live || t.k === 'calendly') && 'New ones arrive by themselves',
    t.key && 'brings over your list',
    t.file && 'brings over your list from a file',
  ]
    .filter(Boolean)
    .join(', and ')
    .replace(/^b/, 'B');
function coSetConn() {
  cnLoad();
  const groups = CONN_GROUPS.map(([g, h]) =>
    stGroup(
      h,
      CONN_TOOLS.filter(t => t.g === g).map(t =>
        cnRow('cnTool', `data-k="${t.k}" id="cn-${t.k}"`, t.n, CN_HOW(t), cnPill(t.k)),
      ),
    ),
  ).join('');
  const over = stGroup('Moving everything over', [
    cnRow('mvOpen', '', 'Clients and programmes', 'From Trainerize, Kahunas, 1Fit and other coaching apps'),
    cnRow('cnList', 'data-to="sales"', 'Leads from a spreadsheet', 'Any CSV, or a pasted list'),
    mkMailOn() && cnRow('cnList', 'data-to="mail"', 'An email list from a spreadsheet', 'Any CSV, or a pasted list'),
    trmCash() && cnRow('cnPays', '', 'Past payments', 'A bank statement or Stripe’s export, as CSV'),
  ]);
  if (SLG.st == null) slgLoad().then(() => S.tab === 'settings' && !sheets.length && drawSoon());
  const ig = SLG.st && SLG.st.connected,
    soon = stGroup(
      'Not open yet',
      [
        SLG.st && SLG.st.offered
          ? stRowHtml(
              'Instagram messages',
              ig ? 'Connected, in Sales' : 'Connect it from Set up in Sales',
              stBtn('cnSales', 'Open'),
            )
          : stRowHtml(
              'Instagram messages',
              'Needs Meta’s approval of Ember. For now ManyChat above can send people in',
              '',
            ),
        ...CONN_SOON.map(([n, w]) => stRowHtml(n, w, '')),
        trmCash() && !cardsLive(PAY.srv)
          ? stRowHtml(
              'Card payments through Stripe',
              'Waiting on Ember’s own Stripe set-up. Past payments come in from its export',
              '',
            )
          : '',
      ],
      'Nothing here works until it leaves this list.',
    );
  return `<div id="cnPage"><p class="st-n cn-lead">${CONN_WORDS.lead}</p>${groups}${over}${soon}</div>`;
}
A.cnOpen = (d = /** @type {any} */ ({})) => {
  closeAll();
  A.stOpen({ sec: 'conn' });
  if (d.k) A.cnTool({ k: d.k });
};
A.cnSales = () => A.slOpen({ view: 'setup' });
A.cnPays = () => {
  A.mnOpen();
  A.mnImport();
};

/* ---------- one tool ---------- */
const cnBox = (text, id) => `<pre class="cn-ex" id="${id}" tabindex="0">${esc(text)}</pre>`;
const cnSteps = w => `<ol class="cn-steps">${w.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>`;
const cnFrom = (t, w) =>
  `<p class="tiny muted">${w.note ? esc(w.note) + ' ' : ''}<a class="link" href="${esc(w.from)}" target="_blank" rel="noopener noreferrer">${esc(t.k === 'other' ? 'Zapier' : t.n)}’s own help page</a></p>`;
function cnStateHtml() {
  const t = connTool(CN.k);
  if (!t) return '';
  return cnRows(t.k)
    .map(r => {
      const s = connState(r, cnWhen);
      return `<div class="cn-st" data-st="${s.k}"><div class="cn-st-t"><b class="small">${t.k === 'other' ? esc(r.label) + ': ' : ''}${esc(s.w)}</b><span class="tiny muted">${esc(s.line)}</span></div>${
        CN.sure === r.id
          ? `<span class="cn-sure"><button class="btn sm ghost" data-act="cnKeep">Keep</button><button class="btn sm danger" data-act="cnDrop" data-id="${esc(r.id)}">Disconnect</button></span>`
          : `<button class="btn sm ghost" data-act="cnSure" data-id="${esc(r.id)}">Disconnect</button>`
      }</div>`;
    })
    .join('');
}
function cnStateDraw() {
  const box = $('#cnState');
  if (box) box.innerHTML = cnStateHtml();
}
const cnBusy = (w, id, act, label, data = '') =>
  `<button class="btn ember" id="${id}" data-act="${act}" ${data} ${CN.work ? 'disabled' : ''}>${CN.work === w ? esc(CN.say || 'One moment') : label}</button>`;
const cnErr = w =>
  CN.err && CN.errAt === w ? `<p class="banner" role="alert">${ic('alert')}<span>${esc(CN.err)}</span></p>` : '';
const cnKeyField = (t, id) =>
  `<label class="f">${esc(t.key.name)}<input class="inp" id="${id}" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="2000" data-1p-ignore data-lpignore="true"></label>`;

function cnLiveHtml(t) {
  const have = cnRows(t.k)[0],
    made = CN.made && CN.made.tool === t.k ? CN.made : null,
    url = made ? cnUrl(made.key) : '';
  if (t.k === 'calendly')
    return `<section class="card stack cn-c" id="cnLive"><h3>New bookings, as they happen</h3><p class="small muted">${CONN_WORDS.book}</p>
      <div id="cnState" class="stack">${cnStateHtml()}</div>
      ${have ? `<p class="tiny muted">Calls already booked came in when you connected. Connect again only if it has stopped.</p>` : ''}
      ${cnSteps(t.key)}${cnKeyField(t, 'cnKey')}${cnErr('live')}
      ${cnBusy('live', 'cnCal', 'cnCal', have ? 'Connect again' : 'Connect Calendly')}
      <p class="tiny muted">${CONN_WORDS.calKey}</p>${cnFrom(t, t.key)}</section>`;
  if (!t.live) return '';
  const body =
    t.k === 'gforms'
      ? formScript(url || 'YOUR ADDRESS')
      : t.k === 'manychat'
        ? CHAT_BODY
        : t.k === 'other'
          ? ANY_BODY
          : '';
  return `<section class="card stack cn-c" id="cnLive"><h3>New ones, as they happen</h3><p class="small muted">${t.g === 'book' ? CONN_WORDS.book : CONN_WORDS.told}</p>
    <div id="cnState" class="stack">${cnStateHtml()}</div>
    ${
      made
        ? `<div class="cn-once" id="cnOnce" role="status"><b class="small">${t.k === 'gforms' ? 'Your script, with your address in it' : 'Your address'}</b>${cnBox(t.k === 'gforms' ? body : url, 'cnUrl')}<button class="btn ember" data-act="cnCopy" data-w="${t.k === 'gforms' ? 'body' : 'url'}">${ic('copy')} ${t.k === 'gforms' ? 'Copy the script' : 'Copy the address'}</button><p class="tiny muted">${CONN_WORDS.once}</p></div>
          ${cnSteps(t.live)}${body && t.k !== 'gforms' ? `${cnBox(body, 'cnBody')}<button class="btn sm ghost" data-act="cnCopy" data-w="body" style="align-self:flex-start">${ic('copy')} Copy this</button>` : ''}`
        : `${t.k === 'other' && cnRows('other').length < 5 ? `<label class="f">Name it after the app<input class="inp" id="cnLabel" maxlength="40" placeholder="Such as: Zapier" autocomplete="off"></label>` : ''}
          ${cnErr('live')}${
            t.k === 'other' && cnRows('other').length >= 5
              ? `<p class="tiny muted">${esc(connWhy('too_many', ''))}</p>`
              : cnBusy(
                  'live',
                  'cnMake',
                  'cnMake',
                  have && t.k !== 'other'
                    ? 'Make a new address'
                    : t.k === 'gforms'
                      ? 'Make my script'
                      : 'Make my address',
                )
          }
          ${have && t.k !== 'other' ? `<p class="tiny muted">A new address stops the old one, so paste it into ${esc(t.n)} again.</p>` : `<p class="tiny muted">The steps come next.</p>`}`
    }
    <p class="tiny muted">${CONN_WORDS.health}</p>${cnFrom(t, t.live)}</section>`;
}
function cnOverHtml(t) {
  if (t.to === 'mail' && !mkMailOn()) return '';
  if (t.file)
    return `<section class="card stack cn-c" id="cnOver"><h3>Bring over who is there now</h3>${cnSteps(t.file)}<button class="btn ember" id="cnFile" data-act="cnList" data-to="${t.to}" data-pick="1">${ic('upload')} Choose the file</button><p class="tiny muted">You see everyone and choose before anyone is added.</p>${cnFrom(t, t.file)}</section>`;
  if (!t.key) return '';
  const cal = t.k === 'calendly';
  return `<section class="card stack cn-c" id="cnOver"><h3>${cal ? 'Bring over who booked before' : 'Bring over who is there now'}</h3>
    ${cal ? `<p class="small muted">Everyone who booked a call in the last year. It uses the same token as above.</p>` : cnSteps(t.key)}
    ${cnKeyField(t, 'cnPullKey')}${t.key.loc ? `<label class="f">${esc(t.key.loc)}<input class="inp" id="cnLoc" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="60"></label>` : ''}
    ${cnErr('pull')}${cnBusy('pull', 'cnPull', 'cnPull', 'Read my list')}
    <p class="tiny muted">${CONN_WORDS.key} You see everyone and choose before anyone is added.</p>${cal ? '' : cnFrom(t, t.key)}</section>`;
}
function cnDraw() {
  const box = $('#cnTool'),
    t = connTool(CN.k);
  if (!box || !t) return;
  // what is typed stays through a redraw
  const kept = [...box.querySelectorAll('input')].map(i => [i.id, i.value]);
  box.innerHTML = `<p class="small">${esc(t.brings)}</p>${cnLiveHtml(t)}${cnOverHtml(t)}`;
  for (const [id, v] of kept) if ($('#' + id)) $('#' + id).value = v;
}
A.cnTool = ({ k }) => {
  const t = connTool(k);
  if (!t || !cnOn()) return;
  Object.assign(CN, { k, made: null, sure: '', work: '', err: '' });
  openSheet(`${sh(t.n)}<div class="sheet-b stack cn-tool" id="cnTool"></div>`, true);
  cnDraw();
  cnLoad(true);
  cnWatch();
};
/* while the sheet is open, what has arrived is looked at again: a test sent from the other tool shows here */
function cnWatch() {
  clearTimeout(CN.t);
  const from = Date.now();
  const again = () => {
    if (!$('#cnTool') || Date.now() - from > 15 * 60000) return;
    if (!document.hidden && !CN.work && !CN.sure) cnLoad(true);
    CN.t = setTimeout(again, 6000);
  };
  CN.t = setTimeout(again, 6000);
}
async function cnDo(at, say, fn) {
  if (CN.work) return;
  Object.assign(CN, { work: at, say, err: '', errAt: at });
  cnDraw();
  try {
    await fn();
  } catch (e) {
    const code =
      (e && e.code && /^[a-z_]+$/.test(e.code) && e.code) ||
      (/[a-z]+_[a-z_]+$/.exec(String((e && e.message) || '')) || [''])[0];
    CN.err = connWhy(code, (connTool(CN.k) || { n: 'It' }).n);
  }
  CN.work = '';
  cnDraw();
}
A.cnMake = () => {
  const t = connTool(CN.k),
    label = CN.k === 'other' ? ($('#cnLabel').value || '').trim() : t.n;
  if (!label) return toast('Give it a name, such as the app it is for.');
  return cnDo('live', 'Making it', async () => {
    CN.made = await cnRpc('connect_make', { p_tool: CN.k, p_label: label });
    CN.at = 0;
    await cnLoad(true);
  });
};
A.cnCal = () => {
  const key = $('#cnKey').value.trim();
  if (!key) return toast('Paste your Calendly token first.');
  return cnDo('live', 'Connecting', async () => {
    const r = await cnFn('calendly', { tool: 'calendly', key });
    if ($('#cnKey')) $('#cnKey').value = '';
    await cnLoad(true);
    if (slOn()) slLoad(true);
    toast(
      r.ahead > 0
        ? `Connected. ${r.ahead} ${r.ahead === 1 ? 'call' : 'calls'} already booked ${r.ahead === 1 ? 'is' : 'are'} in Sales.`
        : r.ahead < 0
          ? 'Connected for new bookings. Some calls already booked could not be read.'
          : 'Connected. New bookings arrive in Sales.',
      'good',
    );
  });
};
A.cnCopy = ({ w }) => {
  const el = $(w === 'body' && $('#cnBody') ? '#cnBody' : '#cnUrl');
  if (el) copyText(el.textContent, 'Copied.');
};
A.cnSure = ({ id }) => {
  CN.sure = id;
  cnStateDraw();
};
A.cnKeep = () => {
  CN.sure = '';
  cnStateDraw();
};
A.cnDrop = async ({ id }) => {
  const t = connTool(CN.k);
  try {
    await cnRpc('mkt_hook_drop', { p_id: id });
    CN.list = (CN.list || []).filter(r => r.id !== id);
    if (CN.made && CN.made.id === id) CN.made = null;
    CN.sure = '';
    cnDraw();
    toast(
      `Disconnected. Anything ${t.k === 'other' ? 'sent to it' : t.n + ' sends'} now is turned away. Who came in stays.`,
    );
  } catch (e) {
    toast(cgWhy(e));
  }
};

/* ---------- what is there already ---------- */
const CN_MOST = 5000;
A.cnPull = () => {
  const t = connTool(CN.k),
    key = $('#cnPullKey').value.trim(),
    location = $('#cnLoc') ? $('#cnLoc').value.trim() : '';
  if (!key) return toast('Paste the key first.');
  return cnDo('pull', 'Reading', async () => {
    const people = [];
    let cursor = '',
      more = false;
    do {
      const r = await cnFn('pull', { tool: t.k, key, cursor, extra: { location } });
      people.push(...(r.people || []));
      // a tool that answers with the same place twice would never end
      if (r.next && r.next === cursor) break;
      cursor = r.next || '';
      if (!$('#cnTool') || CN.k !== t.k) return;
      if ($('#cnPull')) $('#cnPull').textContent = `Read ${people.length} so far`;
      more = !!cursor && people.length >= CN_MOST;
    } while (cursor && !more);
    if (!people.length) {
      toast(`${t.n} has nobody to bring over.`);
      return;
    }
    await cnHand(t.to, t.to === 'mail' ? mailRows(people.slice(0, CN_MOST)) : salesRows(people.slice(0, CN_MOST)), t.n);
    if (more) toast(`The first ${CN_MOST.toLocaleString('en-IE')} are here. Bring the rest in from ${t.n}’s export.`);
  });
};
/* the check screen a file goes to: Sales' or Email's */
async function cnHand(to, rows, from) {
  if (to === 'mail') {
    closeAll();
    A.mkImport();
    if (rows) mkImpRead(rows, from);
    return;
  }
  // Sales may be being read already: wait for that, then read once if it still is not here
  for (let i = 0; i < 50 && SLS.busy; i++) await new Promise(r => setTimeout(r, 100));
  if (slOn()) await slLoad(true);
  if (!slOwner()) return toast('Only the owner of the pipeline can bring people in.');
  closeAll();
  // the sample pipeline is put away: real people never go beside invented ones
  if (SLS.sample) await A.slSampleOff();
  A.slImport();
  if (rows) sltImpRead(rows, from);
}
A.cnList = async ({ to, pick }) => {
  await cnHand(to, null, '');
  if (pick) (to === 'mail' ? A.mkImpPick : A.slImpPick)();
};
