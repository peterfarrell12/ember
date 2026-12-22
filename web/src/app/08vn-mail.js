/* ================= Email sending: a coach's Email sender, and the client's switch =================
   Build thread 4 (owner's approval, 15 December 2026, of "Email sending: the plan":
   https://claude.ai/artifact/NEkATYV9KazwWiGZ9bm6YK). A coach sets how their email is signed (a from name, a
   reply address they confirm by a link, their business name and contact address), chooses Ember's shared
   address or a domain of their own, and sees today's limit, where they stand on what Gmail and Yahoo ask of
   senders, and their never-email list. A client has one switch, off until they turn it on.
   The words and rules are in mailsender.js. Nothing here sends an email: the database decides what may go
   (email_add) and the `mail` server function sends it, and until the owner has put the service's key in
   nothing goes at all, which the screen says. Only with an account. */
const ML = { s: null, loading: false, busy: '', news: null, newsBusy: false, clients: null, never: null, dom: '' };
/* The browser test stands in for the server with window.__mailStand (the sender, the client's switch, the
   lists), honoured only in the device-only mode: never read it with an account */
const mailStand = () => (!Store.durable && guided() && window.__mailStand ? window.__mailStand : null);
const mailAcct = () => (!!(Store.durable && Store.uid) && !DEMO) || !!mailStand();
const ML_RECS = [
  {
    what: 'DKIM',
    type: 'TXT',
    name: 'resend._domainkey.mail',
    value: 'p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC7sample',
    ok: false,
  },
  {
    what: 'SPF',
    type: 'MX',
    name: 'send.mail',
    value: 'feedback-smtp.eu-west-1.amazonses.com',
    priority: 10,
    ok: false,
  },
  { what: 'SPF', type: 'TXT', name: 'send.mail', value: 'v=spf1 include:amazonses.com ~all', ok: false },
];
/* the stand-in's answers: just enough for the screens to be walked */
function mailStandRpc(st, name, a) {
  const s = (st.sender = st.sender || {});
  if (name === 'email_sender_save') {
    const p = a.p || {};
    if ('reply_to' in p && p.reply_to !== s.reply_to) Object.assign(s, { reply_ok: false });
    Object.assign(s, p);
    return { ...s, asked: 'reply_to' in p ? (s.on ? 'sent' : 'email_off') : null };
  }
  if (name === 'email_reply_resend') return s.on ? 'sent' : 'email_off';
  if (name === 'email_test') return s.on ? { id: 1 } : { no: 'email_off' };
  if (name === 'coach_news_get') return !!st.news;
  if (name === 'coach_news_set') return (st.news = !!a.p_on);
  if (name === 'coach_news_clients') return st.clients || [];
  return s;
}
function mailStandCall(st, body) {
  const s = (st.sender = st.sender || {});
  if (body.do === 'domain_add')
    Object.assign(s, { mode: 'own', domain: body.domain, domain_state: 'waiting', records: ML_RECS });
  else if (body.do === 'domain_check')
    Object.assign(s, { domain_state: 'ok', records: (s.records || []).map(r => ({ ...r, ok: true })) });
  else Object.assign(s, { mode: 'shared', domain: null, domain_state: 'none', records: [] });
  return { ok: true, data: { domain: s.domain, state: s.domain_state, records: s.records } };
}
async function mailRpc(name, args) {
  const st = mailStand();
  if (st) return mailStandRpc(st, name, args || {});
  const { data, error } = await (await supabaseClient()).rpc(name, args || {});
  if (error) throw error;
  return data;
}
const mailDraw = () => S.tab === 'settings' && render();

async function mailLoad() {
  if (ML.loading || !mailAcct()) return;
  ML.loading = true;
  try {
    const [s, c] = await Promise.all([mailRpc('email_sender_get'), mailRpc('coach_news_clients').catch(() => [])]);
    ML.s = s || {};
    ML.clients = Array.isArray(c) ? c : [];
  } catch (e) {
    ML.s = ML.s || { err: 1 };
  }
  ML.loading = false;
  // something for the bell is drawn wherever the coach is
  if (senderBell(ML.s).length) render();
  else mailDraw();
}
/* how it stands, on the row that leads to it */
function mailLine() {
  if (!mailAcct()) return '';
  if (ML.s === null) {
    mailLoad();
    return '';
  }
  return ML.s.err ? '' : senderState(ML.s).line;
}
/* the coach's bell: their sender paused, or its complaints near the line (mailsender.js). Only for a coach who
   has set a sender up, and never an address */
function mlBellRows() {
  if (!mailAcct()) return [];
  if (ML.s === null) {
    mailLoad();
    return [];
  }
  return senderBell(ML.s).map(r => ({ ...r, hot: true, icon: 'flag', who: 'Your email sender', go: 'mail' }));
}
const mailWhyOf = e => mailWhy(String((e && e.message) || '').match(/[a-z_]+$/)?.[0] || '');
async function mailSave(change, rowId) {
  try {
    const s = await mailRpc('email_sender_save', { p: change });
    ML.s = s || ML.s;
    if (s && s.asked === 'sent') toast('Ember sent a link to ' + s.reply_to + '. Open it to confirm the address.');
    stOk(rowId);
  } catch (e) {
    toast(mailWhyOf(e));
    mailDraw();
  }
}
const mlField = (id, key, row, max) => {
  STV[id] = el => {
    const v = (el.value || '').trim().slice(0, max);
    stDone(id);
    if (v === ((ML.s && ML.s[key]) || '')) return;
    mailSave({ [key]: v }, row);
  };
};
mlField('mlFrom', 'from_name', 'stMlFrom', 60);
mlField('mlReply', 'reply_to', 'stMlReply', 254);
mlField('mlBiz', 'biz', 'stMlBiz', 80);
mlField('mlAddr', 'addr', 'stMlAddr', 200);
I.mlDom = el => {
  ML.dom = el.value;
};

A.mlResend = async () => {
  try {
    const r = await mailRpc('email_reply_resend');
    toast(r === 'sent' ? 'Sent. Open the link in that email to confirm the address.' : mailWhy(r));
  } catch (e) {
    toast(mailWhy(''));
  }
};
A.mlTest = async () => {
  if (ML.busy) return;
  ML.busy = 'test';
  mailDraw();
  try {
    const r = await mailRpc('email_test');
    toast(r && r.id ? 'On its way to ' + ML.s.reply_to + '. It can take a minute.' : mailWhy(r && r.no));
  } catch (e) {
    toast(mailWhy(''));
  }
  ML.busy = '';
  mailDraw();
};
A.mlMode = ({ v }) => {
  if (!ML.s || (ML.s.mode || 'shared') === v) return;
  ML.s = { ...ML.s, mode: v };
  mailSave({ mode: v }, 'stMlMode');
};
async function mailDomain(body, busy, okMsg) {
  if (ML.busy) return;
  ML.busy = busy;
  mailDraw();
  const st = mailStand(),
    r = st ? mailStandCall(st, body) : await mailCall(mailAccess, body);
  ML.busy = '';
  if (r.ok) {
    ML.dom = '';
    ML.s = null;
    ML.loading = false;
    await mailLoad();
    const state = r.data && r.data.state;
    toast(typeof okMsg === 'function' ? okMsg(state) : okMsg);
  } else toast(mailWhy(r.why));
  mailDraw();
}
A.mlDomAdd = () => {
  const d = domainTyped(ML.dom || ($('#mlDom') && $('#mlDom').value));
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) return toast(mailWhy('bad_domain'));
  mailDomain({ do: 'domain_add', domain: d }, 'dom', 'Added. Now add the records below where your domain is managed.');
};
A.mlDomCheck = () =>
  mailDomain({ do: 'domain_check' }, 'check', s =>
    s === 'ok'
      ? 'Checked. Your email now goes from your own domain.'
      : 'Not all there yet. A new record can take up to a day to show.',
  );
A.mlDomDrop = () => mailDomain({ do: 'domain_remove' }, 'drop', 'Removed. Your email goes from the shared address.');
A.mlCopy = ({ t }) => copyText(t, 'Copied.');

A.mlNever = async () => {
  openSheet(`${sh('Never email again')}<div class="sheet-b" id="mlNeverB"><p class="muted">Loading</p></div>`, true);
  const st = mailStand();
  try {
    if (st) ML.never = st.never || [];
    else {
      const { data, error } = await (
        await supabaseClient()
      )
        .from('email_suppress')
        .select('email, why, at')
        .order('at', { ascending: false })
        .limit(500);
      if (error) throw error;
      ML.never = data || [];
    }
  } catch (e) {
    ML.never = null;
  }
  const b = $('#mlNeverB');
  if (!b) return;
  const rows = ML.never;
  b.innerHTML =
    `<p class="small muted">People who unsubscribed, marked an email as spam, or whose address failed. Ember never sends your news or offers to these addresses again, even if they are added to a list. Only the person can change that, by switching your email back on themselves.</p>` +
    (rows === null
      ? '<p class="muted">That did not load. Check your connection and try again.</p>'
      : rows.length
        ? `<div class="st-l ml-never">${rows.map(r => `<div class="st-r"><div class="st-k"><b>${esc(r.email)}</b><small>${esc(NEVER_WHY[r.why] || 'Removed')} · ${esc(new Date(r.at).toLocaleDateString('en-IE', { day: 'numeric', month: 'short', year: 'numeric' }))}</small></div></div>`).join('')}</div>`
        : '<p class="muted">Nobody yet.</p>');
};

const mlInput = (id, val, label, extra = '') =>
  `<input class="inp" id="${id}" value="${esc(stVal(id, val))}" autocomplete="off" data-on="stDraft" data-save="${id}" aria-label="${esc(label)}" ${extra}>`;
const mlCopyBtn = (t, label) =>
  `<button class="btn sm ghost ml-cp" data-act="mlCopy" data-t="${esc(t)}" aria-label="Copy the ${esc(label)}">${ic('copy')} Copy</button>`;
function mlRecords(s) {
  const rows = recordRows(s.records);
  if (!rows.length) return '';
  return `<div class="ml-recs" id="mlRecs">${rows
    .map(
      r =>
        `<div class="ml-rec${r.ok ? ' ok' : ''}"><div class="ml-rh"><b>${esc(r.type)}</b><span>${esc(r.what)}${r.priority ? ' · priority ' + esc(r.priority) : ''}</span><em>${r.ok ? ic('check') + ' Found' : 'Not found yet'}</em></div><div class="ml-rv"><small>Name</small><code>${esc(r.name)}</code>${mlCopyBtn(r.name, 'name')}</div><div class="ml-rv"><small>Value</small><code>${esc(r.value)}</code>${mlCopyBtn(r.value, 'value')}</div></div>`,
    )
    .join('')}</div>`;
}
const ML_DOM = { ok: 'Checked', waiting: 'Waiting for DNS', failed: 'A record is missing', none: '' };

/* the coach's section */
function coSetMail() {
  if (!mailAcct()) return stGroup('', [stRowHtml('Email sender', 'It comes with an account.', '')]);
  if (ML.s === null) {
    mailLoad();
    return stGroup('', [stRowHtml('Email sender', 'Loading', '')]);
  }
  const s = ML.s;
  if (s.err)
    return stGroup('', [
      stRowHtml(
        'Email sender',
        'That did not load. Check your connection and try again.',
        stBtn('mlAgain', 'Try again'),
      ),
    ]);
  const st = senderState(s),
    own = (s.mode || 'shared') === 'own',
    from = fromLine(s),
    clients = ML.clients || [],
    taking = clients.filter(c => c.news).length;
  return (
    `<div class="ml-say ml-${st.k}" id="mlSay" role="status"><b>${esc(st.line)}</b><p>${esc(st.say)}</p></div>` +
    stGroup(
      'Who it is from',
      [
        stRowHtml(
          'From name',
          'The name people see in their inbox',
          mlInput('mlFrom', s.from_name, 'From name', 'maxlength="60"'),
          'stMlFrom',
        ),
        stRowHtml(
          'Reply address',
          !s.reply_to
            ? 'Replies to your emails come here. Ember sends a link to confirm it is yours.'
            : s.reply_ok
              ? 'Confirmed. Replies to your emails come here.'
              : 'Not confirmed yet. Open the link Ember sent to this address.',
          mlInput('mlReply', s.reply_to, 'Reply address', 'type="email" inputmode="email" maxlength="254"') +
            (s.reply_to && !s.reply_ok ? stBtn('mlResend', 'Send the link again') : ''),
          'stMlReply',
        ),
        stRowHtml(
          'Business name',
          'At the foot of every email',
          mlInput('mlBiz', s.biz, 'Business name', 'maxlength="80"'),
          'stMlBiz',
        ),
        stRowHtml(
          'Contact address',
          'A postal address your business can be reached at. It goes at the foot of every email, so people know who is writing to them.',
          mlInput('mlAddr', s.addr, 'Contact address', 'maxlength="200"'),
          'stMlAddr',
        ),
      ],
      from ? 'Your emails will read as from ' + esc(from) + '.' : '',
    ) +
    stGroup(
      'Sent from',
      [
        stRowHtml(
          'Address',
          own ? 'A domain you own, so email comes from your own name' : 'Ember’s shared address. Nothing to set up.',
          `<div class="seg st-seg" role="group" aria-label="Sent from"><button type="button" data-act="mlMode" data-v="shared" aria-pressed="${!own}">Shared</button><button type="button" data-act="mlMode" data-v="own" aria-pressed="${own}">Your own domain</button></div>`,
          'stMlMode',
        ),
        !own &&
          stRowHtml(
            'Shared address',
            esc(s.shared || 'Yours is given once Ember switches email on.'),
            '',
            'stMlShared',
          ),
        own &&
          !s.domain &&
          (s.own_room
            ? stRowHtml(
                'Your domain',
                'One you own, best a part of it kept for email, such as mail.yourname.ie',
                `<input class="inp" id="mlDom" value="${esc(ML.dom)}" placeholder="mail.yourname.ie" autocomplete="off" autocapitalize="off" spellcheck="false" data-on="mlDom" aria-label="Your domain">${stBtn('mlDomAdd', ML.busy === 'dom' ? 'Adding' : 'Add')}`,
                'stMlDom',
              )
            : stRowHtml('Your domain', esc(mailWhy('no_room')), '', 'stMlDom')),
        own &&
          s.domain &&
          stRowHtml(
            esc(s.domain),
            esc(ML_DOM[s.domain_state] || '') +
              (s.domain_state === 'ok' ? '' : '. Until it is checked, your email goes from the shared address.'),
            stBtn('mlDomCheck', ML.busy === 'check' ? 'Checking' : 'Check again') + stBtn('mlDomDrop', 'Remove'),
            'stMlDom',
          ),
      ],
      own && s.domain
        ? 'Add each record below where your domain is managed (your registrar or DNS host), exactly as written, then press Check again. A new record can take up to a day to show.'
        : '',
    ) +
    (own && s.domain ? mlRecords(s) : '') +
    stGroup('Today', [stRowHtml('Sending limit', esc(limitWords(s)), '', 'stMlLimit')]) +
    stGroup(
      'What Gmail and Yahoo ask of senders',
      senderChecks(s).map(
        (c, i) =>
          `<div class="st-r ml-ck ${c.ok === true ? 'ok' : c.ok === false ? 'no' : 'na'}" id="mlCk${i}"><span class="ml-tick" aria-hidden="true">${c.ok === true ? ic('check') : ''}</span><div class="st-k"><b>${esc(c.t)}</b><small>${esc(c.sub)}</small></div><span class="ml-ckw">${c.ok === true ? 'Met' : c.ok === false ? 'Not yet' : 'Not known yet'}</span></div>`,
      ),
    ) +
    stGroup('Your list', [
      clients.length
        ? stRowHtml(
            'Clients who take your email',
            'Each client has a switch in their own app, off until they turn it on',
            `<span class="st-v">${taking} of ${clients.length}</span>`,
            'stMlClients',
          )
        : '',
      stLink(
        'mlNever',
        'Never email again',
        'People who unsubscribed, complained or whose address failed',
        String(Number(s.never) || 0),
      ),
    ]) +
    stGroup(
      'Try it',
      [
        stRowHtml(
          'Send yourself a test',
          s.reply_ok ? 'To ' + esc(s.reply_to) + ', the way your emails will go' : 'Confirm your reply address first',
          `<button class="btn sm ghost" data-act="mlTest" id="mlTest" ${s.reply_ok && !senderMissing(s).length && !ML.busy ? '' : 'disabled'}>${ML.busy === 'test' ? 'Sending' : 'Send a test'}</button>`,
          'stMlTest',
        ),
      ],
      'Never put a client’s weight, food, health or check-in details in an email. Ember does not track who opens an email or what they click.',
    )
  );
}
A.mlAgain = () => {
  ML.s = null;
  ML.loading = false;
  mailLoad();
  mailDraw();
};

/* ---------- the client's switch, under Settings, Your coach ---------- */
async function newsLoad() {
  if (ML.newsBusy || !mailAcct()) return;
  ML.newsBusy = true;
  try {
    ML.news = !!(await mailRpc('coach_news_get'));
  } catch (e) {
    ML.news = false;
  }
  ML.newsBusy = false;
  mailDraw();
}
function newsRow() {
  if (!mailAcct() || !hasCoach() || cgOwn(CG.coach)) return '';
  if (ML.news === null) newsLoad();
  const w = newsWords(CG.coach.coach_name, !!ML.news);
  return stRowHtml(esc(w.title), esc(w.sub), stSwitch('newsFlip', !!ML.news, w.title), 'stNews');
}
A.newsFlip = async () => {
  if (ML.newsBusy) return;
  ML.newsBusy = true;
  const want = !ML.news;
  try {
    ML.news = !!(await mailRpc('coach_news_set', { p_on: want, p_wording: NEWS_WORDING }));
    ML.newsBusy = false;
    stOk('stNews');
  } catch (e) {
    ML.newsBusy = false;
    toast(mailWhy(''));
  }
};
/* Emails about their own coaching (a check-in ready, a reply, a message waiting): the client's own switch, under
   Settings, Your coach. Drawn only once Ember sends them at all (ember_settings client_mail, the owner's switch,
   off until he turns it on); on by default from then, since each is about the person's own coaching and says
   nothing of what is in it (supabase/migrations/20270223100000_client_mail.sql). */
const CLM = { s: undefined, busy: false };
function clientMailRow() {
  if (!guided() || !hasCoach() || cgOwn(CG.coach)) return '';
  if (CLM.s === undefined) {
    CLM.s = null;
    mailRpc('coach_client_mail_get', {})
      .then(r => {
        CLM.s = r || null;
        if (CLM.s && CLM.s.on && S.tab === 'settings') render();
      })
      .catch(() => {});
  }
  if (!CLM.s || !CLM.s.on) return '';
  const t = 'Email me about my check-ins and messages';
  return stRowHtml(
    esc(t),
    esc(
      `When a check-in is ready, ${CG.coach.coach_name || 'your coach'} replies, or a message waits unread. The email never says what is in them.`,
    ),
    stSwitch('cmFlip', !!CLM.s.mine, t),
    'stCMail',
  );
}
A.cmFlip = async () => {
  if (CLM.busy || !CLM.s) return;
  CLM.busy = true;
  const want = !CLM.s.mine;
  try {
    await mailRpc('coach_client_mail_set', { p_on: want });
    CLM.s.mine = want;
    stOk('stCMail');
  } catch (e) {
    toast(mailWhy(''));
  }
  CLM.busy = false;
};
/* signing out forgets what was read */
function mailForget() {
  CLM.s = undefined;
  Object.assign(ML, {
    s: null,
    loading: false,
    busy: '',
    news: null,
    newsBusy: false,
    clients: null,
    never: null,
    dom: '',
  });
}
