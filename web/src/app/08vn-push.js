/* ================= push notifications: the settings, this device, and a tap =================
   Owner's approval, 7 December 2026, of plan 3 of "Coach walkthrough, 7 Dec: the plans"
   (https://claude.ai/artifact/Fgbv7ruqV8HSWc8LCPmT8e): push for coaches and clients, on iPhone, Android and the
   computer even with Ember closed, and one place to choose what each person is told and when.
   The kinds and the rules are in push.js; what is sent, to whom and when is decided in the database, which also
   leaves out what a person turned off and holds what falls in their quiet hours. This file draws Settings,
   Notifications (a section of its own for a coach, a group under Reminders for a client), turns this device on
   and off, asks for a Later notification, and opens the right screen when a notification is tapped.
   Only with an account: the device-only mode has nothing to push. */
const PU = { prefs: null, key: null, phones: null, busy: false, loading: false, started: false };
/* The browser test stands in for the server with window.__pushStand, honoured only in the device-only mode
   (as __libStand is): never read it with an account */
const pushStand = () => !Store.durable && guided() && !!window.__pushStand;
const pushAcct = () => (!!(Store.durable && Store.uid) && !DEMO) || pushStand();
const pushHere = () => {
  const h = LS.get('ember:push');
  return h && h.uid === (Store.uid || '') ? h : null;
};
/* one call to the database, or nothing at all in the browser test */
async function pushRpc(name, args) {
  if (pushStand()) return { data: null, error: null };
  return (await supabaseClient()).rpc(name, args);
}
/* true when this device takes Ember's push notifications: the old in-tab notice for messages then stands down */
const pushHereOn = () => !!(pushAcct() && pushHere());
const pushHowHere = () => pushHow(nativePlatform());
/* false only once the server has said this phone's service has no key yet; unknown counts as ready */
const pushPhoneReady = () => {
  const how = pushHowHere().how;
  if (!PU.phones || (how !== 'ios' && how !== 'android')) return true;
  return how === 'ios' ? PU.phones.apns : PU.phones.fcm;
};
const pushKinds = () => (isCoach() ? PUSH_COACH : [...(coached() ? PUSH_CLIENT : []), ...PUSH_OWN]);
const pushPrefs = () => Object.assign({}, PREFS_DEFAULT, PU.prefs || {});
const pushTz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch (e) {
    return '';
  }
};

/* the person's settings and Ember's web key, once a visit */
async function pushLoad() {
  if (PU.loading || !pushAcct()) return;
  PU.loading = true;
  if (pushStand()) {
    PU.prefs = PU.prefs || Object.assign({}, PREFS_DEFAULT);
    PU.key = 'stand';
    return;
  }
  try {
    const sb = await supabaseClient();
    const [p, k] = await Promise.all([
      sb.from('push_prefs').select('kinds, quiet, quiet_from, quiet_to, previews').maybeSingle(),
      sb.rpc('push_web_key'),
    ]);
    PU.prefs = (p && p.data) || Object.assign({}, PREFS_DEFAULT);
    PU.key = (k && k.data) || null;
    // in the phone app: has Ember been given the key for Apple's or Google's service yet? Until it has, a
    // device switched on would never be told anything, so the switch is not offered
    const how = pushHowHere().how;
    if (how === 'ios' || how === 'android') {
      const r = await sb.functions.invoke('push', { body: { ask: 'phones' } });
      if (r && r.data && !r.error) PU.phones = { apns: !!r.data.apns, fcm: !!r.data.fcm };
    }
  } catch (e) {
    PU.prefs = PU.prefs || Object.assign({}, PREFS_DEFAULT);
  }
  if (S.tab === 'settings') render();
}

/* register this device with the server: its token, and where it is in the world for quiet hours */
async function pushSave(kind, r) {
  const label =
    kind === 'web'
      ? (/Mac|Windows|Linux|CrOS/.exec(navigator.userAgent) || ['A browser'])[0]
      : kind === 'apns'
        ? 'iPhone'
        : 'Android';
  const { error } = await pushRpc('push_sub_save', {
    p_kind: kind,
    p_token: r.token,
    p_p256dh: r.p256dh || null,
    p_auth: r.auth || null,
    p_label: label,
    p_tz: pushTz() || null,
  });
  if (error) throw error;
  LS.set('ember:push', { uid: Store.uid || '', kind, token: r.token });
}
/* ask the device for its token: in a browser, a subscription; in the phone app, Apple's or Google's */
async function pushAsk() {
  const how = pushHowHere().how;
  if (pushStand()) return { kind: 'web', r: { token: 'https://push.example.test/stand', p256dh: 'k', auth: 'a' } };
  if (how === 'web') {
    if (!PU.key) await pushLoad();
    if (!PU.key) return { error: 'nokey' };
    return { kind: 'web', r: await webSubscribe(PU.key) };
  }
  if (how === 'ios' || how === 'android')
    return { kind: how === 'ios' ? 'apns' : 'fcm', r: await nativeRegister(how === 'android') };
  return { error: 'none' };
}

/* once a visit: a device that is on gives its token again (they change), so the server keeps the right one;
   and in the phone app, a tap on a notification is listened for */
function pushStart() {
  if (PU.started || !pushAcct()) return;
  PU.started = true;
  pushLoad();
  const how = pushHowHere().how;
  if (how === 'ios' || how === 'android') nativeTaps(pushGo);
  else if (isNative()) return;
  else if ('serviceWorker' in navigator)
    navigator.serviceWorker.addEventListener('message', e => {
      if (e.data && typeof e.data.emberPush === 'string') pushGo(e.data.emberPush);
    });
  const q = new URLSearchParams(location.search).get('push');
  if (q != null) {
    history.replaceState(null, '', location.pathname + location.hash);
    setTimeout(() => pushGo(q), 400);
  }
  if (!pushHere()) return;
  setTimeout(async () => {
    try {
      if (!isNative() && typeof Notification === 'function' && Notification.permission !== 'granted') {
        // the browser's permission was taken away: this device is off
        return void LS.del('ember:push');
      }
      const a = await pushAsk();
      if (a.r && 'token' in a.r) await pushSave(a.kind, a.r);
    } catch (e) {}
  }, 3000);
}

/* signing out: this device stops taking the person's notifications before anyone else signs in on it */
async function pushDropHere() {
  const h = pushHere();
  if (!h) return;
  LS.del('ember:push');
  try {
    await pushRpc('push_sub_drop', { p_token: h.token });
  } catch (e) {}
  if (pushStand()) return;
  if (isNative()) await nativeUnregister();
  else await webUnsubscribe();
}

/* turn this device on: asks the device, says why when it will not, and answers whether it is on now */
async function pushOnHere() {
  const a = await pushAsk();
  if (a.error || !a.r || 'error' in a.r) {
    const why = a.error || (a.r && 'error' in a.r ? a.r.error : '');
    toast(
      why === 'denied'
        ? isNative()
          ? 'Notifications are turned off for Ember in your phone’s settings. Turn them on there, then try again.'
          : 'Notifications are blocked for Ember in this browser. Allow them in the browser’s site settings, then try again.'
        : why === 'nokey'
          ? 'Notifications are still being set up. Try again in a minute.'
          : 'Not switched on: the device did not allow it.',
    );
    return false;
  }
  await pushSave(a.kind, a.r);
  return true;
}
A.pushHere = async () => {
  if (PU.busy || !pushAcct()) return;
  if (!pushHere() && !pushPhoneReady()) return;
  PU.busy = true;
  try {
    if (pushHere()) {
      await pushDropHere();
      toast('Notifications are off on this device.');
    } else if (await pushOnHere()) toast('On for this device. You can choose below what you are told about.', 'good');
  } catch (e) {
    toast('That did not change. Check your connection and try again.');
  }
  PU.busy = false;
  stOk('stPushHere');
};

/* the settings are saved whole, as one statement, each time one is changed */
async function pushPrefsSave(change, rowId) {
  const before = PU.prefs;
  PU.prefs = { ...pushPrefs(), ...change };
  stOk(rowId);
  try {
    const p = pushPrefs();
    const { error } = await pushRpc('push_prefs_save', {
      p_kinds: p.kinds || {},
      p_quiet: !!p.quiet,
      p_from: +p.quiet_from,
      p_to: +p.quiet_to,
      p_previews: !!p.previews,
      p_tz: pushTz() || null,
    });
    if (error) throw error;
  } catch (e) {
    PU.prefs = before;
    toast('That did not save. Check your connection and try again.');
    render();
  }
  if (isCoach()) bellChip(); // a kind set to Off leaves the bell's count
}
A.pushLvl = ({ k, v }) => {
  const kind = pushKinds().find(x => x.k === k);
  if (!kind || !levelsFor(kind).includes(v)) return;
  pushPrefsSave({ kinds: { ...(pushPrefs().kinds || {}), [k]: v } }, 'stPush-' + k);
};
/* a kind that is only Push or Off is a switch */
A.pushFlip = ({ k }) => {
  const kind = pushKinds().find(x => x.k === k);
  if (kind) A.pushLvl({ k, v: pushLevel(pushPrefs(), kind) === 'off' ? levelsFor(kind)[0] : 'off' });
};
A.pushQuiet = () => pushPrefsSave({ quiet: !pushPrefs().quiet }, 'stPushQuiet');
A.pushPrev = () => pushPrefsSave({ previews: !pushPrefs().previews }, 'stPushPrev');
STV.pushHour = el => {
  const h = Math.max(0, Math.min(23, +el.value || 0));
  pushPrefsSave({ [el.dataset.k === 'to' ? 'quiet_to' : 'quiet_from']: h }, 'stPushQuiet');
};

/* ---------- what the section shows ---------- */
function pushLine() {
  if (!pushAcct()) return 'With an account';
  return (pushHere() ? 'On' : 'Off') + ' on this device';
}
function pushHereRow() {
  const h = pushHowHere(),
    on = !!pushHere(),
    where = isNative() ? 'this phone' : stWide() ? 'this computer' : 'this device';
  if (!h.how)
    return notifyCan()
      ? stRowHtml(
          'While Ember is open in a tab',
          'A new message shows who wrote and the first line. ' + h.why,
          stSwitch('setNotify', notifyOn(), 'Notifications while Ember is open'),
          'stNotify',
        )
      : stRowHtml('Notifications on ' + where, h.why, '');
  if (!on && !pushPhoneReady())
    return stRowHtml(
      'Notifications on ' + where,
      'Not ready on phones yet. Until they are, you are told in the bell and in the app.',
      '',
      'stPushHere',
    );
  return stRowHtml(
    'Notifications on ' + where,
    on ? 'On. They reach you even with Ember closed' : 'Off. Turn on to be told even with Ember closed',
    stSwitch('pushHere', on, 'Notifications on ' + where),
    'stPushHere',
  );
}
function pushKindRow(kind) {
  const lv = pushLevel(pushPrefs(), kind),
    ls = levelsFor(kind),
    id = 'stPush-' + kind.k;
  const ctl =
    ls.length === 2 && ls[0] === 'push'
      ? stSwitch('pushFlip', lv !== 'off', kind.t, `data-k="${kind.k}"`)
      : `<div class="seg st-seg" role="group" aria-label="${esc(kind.t)}">${ls
          .map(
            v =>
              `<button type="button" data-act="pushLvl" data-k="${kind.k}" data-v="${v}" aria-pressed="${v === lv}">${PUSH_LEVELS[v]}</button>`,
          )
          .join('')}</div>`;
  return stRowHtml(esc(kind.t), kind.sub ? esc(kind.sub) : '', ctl, id);
}
function pushQuietRows() {
  const p = pushPrefs(),
    hours = (k, v) =>
      `<select class="inp st-sel st-hr" data-save="pushHour" data-k="${k}" aria-label="${k === 'to' ? 'Quiet until' : 'Quiet from'}">${Array.from(
        { length: 24 },
        (x, h) => `<option value="${h}" ${h === +v ? 'selected' : ''}>${hourWords(h)}</option>`,
      ).join('')}</select>`;
  return [
    stRowHtml(
      'Quiet hours',
      p.quiet ? 'Anything in these hours waits until they end' : 'Off: notifications come at any hour',
      stSwitch('pushQuiet', p.quiet, 'Quiet hours'),
      'stPushQuiet',
    ),
    p.quiet &&
      stRowHtml(
        'From',
        '',
        `${hours('from', p.quiet_from)}<span class="small muted"> to </span>${hours('to', p.quiet_to)}`,
      ),
    stRowHtml(
      'Show what a message says',
      p.previews
        ? 'The first words show, on a locked screen too'
        : 'Off: a notification says who wrote, never what they wrote',
      stSwitch('pushPrev', p.previews, 'Show what a message says'),
      'stPushPrev',
    ),
  ];
}
const PUSH_NOTE =
  'A notification says who and what kind of thing, never a figure, a food or a weight. Nothing is sent to anyone else, and turning a device off stops it at once.';

/* a coach's section */
function coSetPush() {
  if (!pushAcct()) return stGroup('', [stRowHtml('Notifications', 'They come with an account.', '')]);
  if (PU.prefs === null) pushLoad();
  return (
    stGroup('This device', [pushHereRow()]) +
    stGroup(
      'Tell me when',
      PUSH_COACH.map(pushKindRow),
      'Push reaches every device you have turned on. Bell only keeps it in the bell at the top of Ember. Off leaves it out of both.',
    ) +
    stGroup('When', pushQuietRows(), PUSH_NOTE)
  );
}
/* a client's group, under Reminders */
function meSetPush() {
  const own = typeof ecMine === 'function' && ecMine().length > 0; // in an Ember challenge, with a coach or without
  if (!pushAcct() || !(coached() || own)) return '';
  if (PU.prefs === null) pushLoad();
  return (
    stGroup('Notifications', [pushHereRow()]) +
    (coached() ? stGroup('From your coach', PUSH_CLIENT.map(pushKindRow)) : '') +
    (own ? stGroup('From Ember', PUSH_OWN.map(pushKindRow), 'Each challenge has its own switch, on its page.') : '') +
    stGroup('When', pushQuietRows(), PUSH_NOTE)
  );
}

/* ---------- Later: the row comes back as a notification ---------- */
async function pushLater(row, days) {
  if (!pushAcct() || !pushHere() || !row) return;
  const c = row.items[0] && row.items[0].c;
  if (c && c.kind === 'sample') return;
  try {
    await pushRpc('push_later', {
      p_key: String(row.key).slice(0, 80),
      p_at: laterAt(today(), days).toISOString(),
      p_title: (c ? dhFirst(c) : row.items[0].name || 'Later').slice(0, 60),
      p_body: laterWhat(row.kinds[0] || ''),
      p_url: c && ckLink(c) ? 'c:' + ckLink(c) : '',
    });
  } catch (e) {}
}
async function pushLaterDrop(key) {
  if (!pushAcct() || !key) return;
  try {
    await pushRpc('push_later_drop', { p_key: String(key).slice(0, 80) });
  } catch (e) {}
}

/* ---------- a tap on a notification ---------- */
// a member's group chat, once the list of their groups is in
async function pushGroup(id) {
  if (!grcFind(id)) await grcLoad(true).catch(() => {});
  if (grcFind(id)) A.grClient({ id });
  else A.msgHub();
}

function pushGo(url) {
  if (!S.ready) return void setTimeout(() => pushGo(url), 300);
  const { go, id } = pushRoute(url),
    byLink = l => clientList().find(c => ckLink(c) === l);
  // something for the coach opens the coach view; something from their own coach, their own
  const coachSide =
    (go === 'msg' && !!id) ||
    (go !== 'msg' && go !== 'ckdue' && go !== 'ech' && go !== 'gm' && go !== 'aiw' && go !== 'rep');
  if (amCoach() && coachSide !== isCoach()) A.modeToggle();
  if (go === 'msg') {
    if (id && isCoach()) {
      const c = byLink(id);
      return void (c ? A.chat({ id: c.id }) : A.tab({ tab: 'msgs' }));
    }
    return void A.chat({});
  }
  if (go === 'ck') {
    const k = ckInbox().find(x => x.id === id);
    if (k) return void rvTo(k);
  }
  if (go === 'ckdue') return void A.coachSpace();
  if (go === 'ech') return void ecGo(id);
  if (go === 'aiw') return void A.aiAdmin();
  if (go === 'rep') return void A.rpAdmin();
  // a group chat: the coach's own group, or one they are a member of
  if (go === 'gc' && id) return void A.grOpen({ id });
  if (go === 'gm' && id) return void pushGroup(id);
  if (go === 'former') return void A.fmOpen();
  if (go === 'team' && A.tmGo) return void A.tmGo();
  if (go === 'c') {
    const c = byLink(id);
    if (c) return void A.coClient({ id: c.id });
  }
  if (go === 'calls' && isCoach()) return void A.coSlots();
  if (go === 'leads') return void A.coLeads();
  // Sales: one person's page, or the Calls view
  if (go === 'sl' && A.slOpen) return void A.slOpen(id ? { lead: id } : {});
  if (go === 'slc' && A.slOpen) return void A.slOpen({ view: 'calls' });
  if (go === 'pay') return void A.payHome();
  if (go === 'money' && A.mnOpen) return void A.mnOpen();
  if (go === 'post' && A.mqOpenPiece) return void A.mqOpenPiece({ id });
  if (go === 'plan') return void A.payPlan();
  if (isCoach() && bellOn()) A.bell();
}
