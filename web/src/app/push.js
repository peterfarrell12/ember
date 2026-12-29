// @ts-check
// Push notifications (owner's approval, 7 December 2026, plan 3 of "Coach walkthrough, 7 Dec: the plans"):
// which kinds there are, what each person can choose for them, where a tap goes, and how this device is
// registered. The screens are in 08vn-push.js; what is sent, to whom and when is decided in the database
// (supabase/migrations/20261222100000_push.sql) and sent by the `push` server function.
//
// What a notification says is a first name and the kind of thing, never a figure, a food, a weight or a
// message's words unless the person turns previews on. Nothing about a cycle, ever.

/**
 * A kind: `k` as the database names it, `t` the row's words, `bell` when it is also in the coach's bell (so it
 * can be Bell only), `push` false when it cannot be pushed yet (worked out on the coach's own device).
 * @typedef {{ k: string, t: string, sub?: string, bell?: boolean, push?: boolean }} PushKind
 */

// A group chat's notification says the group's name and "New message", never who wrote it or the words (even
// with previews on: they are another member's), and comes once a group until it is opened.
const GROUP_SUB = 'The group\'s name and "New message", once until you open it';

/** @type {PushKind[]} */
export const PUSH_COACH = [
  { k: 'msg', t: 'A client messages you' },
  { k: 'checkin', t: 'A check-in or form comes in', bell: true },
  { k: 'cklate', t: 'A check-in is late', sub: 'Two days after its day, with nothing in', bell: true },
  { k: 'later', t: 'A row you put aside comes back', sub: 'At 9:00 on the day you chose with Later' },
  { k: 'call', t: 'A client books a call' },
  { k: 'callsoon', t: 'A call starts within the hour' },
  { k: 'lead', t: 'Someone applies to be coached', bell: true },
  {
    k: 'joined',
    t: 'A client joins or leaves',
    sub: 'An invitation accepted, a client who stops sharing, a deleted account',
    bell: true,
  },
  { k: 'pay', t: 'A payment starts, fails or stops', sub: 'Never with the amount', bell: true },
  {
    k: 'money',
    t: 'A payment looks missed or a term is ending',
    sub: 'Once a day, from what you typed in. Never with the amount',
    bell: true,
  },
  { k: 'post', t: 'A post is ready for you to post', sub: 'In Marketing, at the time you chose. Never its words' },
  {
    k: 'sale_lead',
    t: 'Someone new asks about coaching',
    sub: 'In Sales. A first name only',
  },
  {
    k: 'sale_call',
    t: 'A sales call',
    sub: 'One booked, one starting in 15 minutes, and ten minutes in with nothing said about it',
  },
  { k: 'group', t: 'A message in one of your group chats', sub: GROUP_SUB },
  {
    k: 'team',
    t: 'Your coaching team',
    sub: 'A client move, a role changed, someone joining or leaving. A first name and the kind of thing only',
    bell: true,
  },
  {
    k: 'plan',
    t: 'Your Ember plan',
    sub: 'A payment for your own plan that did not go through. Never with the amount',
    bell: true,
  },
  {
    k: 'alert',
    t: 'A client needs a look',
    sub: 'No activity, behind on sessions, pain. Worked out in Ember, so in the bell only for now',
    bell: true,
    push: false,
  },
];
/** @type {PushKind[]} */
export const PUSH_CLIENT = [
  { k: 'msg', t: 'Your coach messages you' },
  { k: 'ckdue', t: 'Your check-in is ready', sub: 'On the day your coach set' },
  { k: 'callsoon', t: 'A call with your coach starts within the hour' },
  { k: 'group', t: 'A message in a group chat you are in', sub: GROUP_SUB },
];

/**
 * What Ember itself tells a person about, coach or no coach: an Ember challenge they joined and switched it on
 * for (the evening before it starts, and a stop reached). Never a figure.
 * @type {PushKind[]}
 */
export const PUSH_OWN = [
  { k: 'challenge', t: 'An Ember challenge you are in', sub: 'The evening before it starts, and a stop reached' },
];

/**
 * What Ember tells its own admins (a row of ember_admins): Ember AI past 80% of a side's daily limit, once a day
 * a side, and a problem someone reported. Never a person, their words or a figure of anyone's.
 * @type {PushKind[]}
 */
export const PUSH_ADMIN = [
  { k: 'aiwarn', t: 'Ember AI near its daily limit', sub: 'For Ember admins only' },
  { k: 'report', t: 'Someone reported a problem', sub: 'For Ember admins only' },
];

/** The words for each level. 'bell' is "in Ember only". */
export const PUSH_LEVELS = { push: 'Push', bell: 'Bell only', off: 'Off' };

/**
 * The choices a kind offers: a bell kind can be Bell only; one that cannot be pushed yet, only Bell or Off.
 * @param {PushKind} kind
 * @returns {string[]}
 */
export const levelsFor = kind =>
  kind.push === false ? ['bell', 'off'] : kind.bell ? ['push', 'bell', 'off'] : ['push', 'off'];

/**
 * What a person chose for a kind, or its default (push, or bell for one that cannot be pushed).
 * @param {{ kinds?: Record<string, string> } | null | undefined} prefs
 * @param {PushKind} kind
 */
export function pushLevel(prefs, kind) {
  const v = prefs && prefs.kinds ? prefs.kinds[kind.k] : '';
  const ok = levelsFor(kind);
  return v && ok.includes(v) ? v : ok[0];
}

/** The settings a person starts with: everything on, quiet from 22:00 to 07:00, no previews. */
export const PREFS_DEFAULT = Object.freeze({ kinds: {}, quiet: true, quiet_from: 22, quiet_to: 7, previews: false });

/**
 * The bell's kind for one of its items, from the item's key (08vm-bell.js), or '' for one that is only shown
 * for context and is never counted (a session, a record, a weigh-in).
 * @param {string} key
 */
export function bellKind(key) {
  const p = String(key || '').split(':')[0];
  return (
    {
      ck: 'checkin',
      late: 'cklate',
      al: 'alert',
      join: 'joined',
      left: 'joined',
      gone: 'joined',
      app: 'lead',
      lead: 'lead',
      sl: 'lead',
      pay: 'pay',
      aiw: 'aiwarn',
      rep: 'report',
      plan: 'plan',
    }[p] || ''
  );
}

/**
 * Where a tap on a notification goes, from the `url` the database gave it.
 * @param {string} url
 * @returns {{ go: string, id: string }}
 */
export function pushRoute(url) {
  const s = String(url || ''),
    i = s.indexOf(':'),
    go = i < 0 ? s : s.slice(0, i),
    id = i < 0 ? '' : s.slice(i + 1);
  const known = [
    'msg',
    'ck',
    'ckdue',
    'c',
    'calls',
    'leads',
    'pay',
    'former',
    'ech',
    'aiw',
    'rep',
    'gc',
    'gm',
    'plan',
    'team',
    'sl',
    'slc',
    'money',
    'post',
  ];
  return known.includes(go) ? { go, id } : { go: '', id: '' };
}

/**
 * The moment a row put aside with Later comes back as a notification: 09:00 on that day, on this device's clock.
 * @param {string} todayKey yyyy-mm-dd
 * @param {number} days
 */
export function laterAt(todayKey, days) {
  const [y, m, d] = todayKey.split('-').map(Number);
  return new Date(y, m - 1, d + days, 9, 0, 0);
}

/**
 * What a Later notification says beside the name: the kind of row, never what is in it.
 * @param {string} queueKind the dashboard's kind (dash.js queueKind)
 */
export function laterWhat(queueKind) {
  return (
    {
      ck: 'Check-in to look at',
      msg: 'Messages waiting',
      plan: 'Something to plan',
      biz: 'Business to see to',
    }[queueKind] || 'Needs a look'
  );
}

/** Hours of the day, as the quiet-hours choice shows them. @param {number} h */
export const hourWords = h => String(h).padStart(2, '0') + ':00';

/**
 * How quiet hours read: "22:00 to 07:00", or "Off".
 * @param {{ quiet?: boolean, quiet_from?: number, quiet_to?: number }} p
 */
export const quietWords = p =>
  p.quiet && p.quiet_from !== p.quiet_to ? hourWords(p.quiet_from ?? 22) + ' to ' + hourWords(p.quiet_to ?? 7) : 'Off';

/** A base64url string as bytes, as the browser's subscribe wants Ember's key. @param {string} s */
export function keyBytes(s) {
  const t = String(s || '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const bin = atob(t + '==='.slice((t.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** @param {Uint8Array} a @param {Uint8Array} b */
const sameBytes = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/* ================= this device ================= */

/**
 * The Android app can take push only once Firebase's file (google-services.json) is in the build: without it
 * asking the phone for a token stops the app. The build looks for the file (`__EMBER_FCM__` in vite.config.js,
 * the same file android/app/build.gradle looks for), so adding it is the only step.
 */
export const ANDROID_PUSH = typeof __EMBER_FCM__ !== 'undefined' && __EMBER_FCM__ === true;

/** The one channel Android files Ember's notifications under; the server names it (push/send.js). */
export const ANDROID_CHANNEL = {
  id: 'ember',
  name: 'Ember',
  description: 'Messages, check-ins and reminders',
  importance: 4,
};

/**
 * How this device can be reached: 'web', 'ios', 'android', or '' with the reason.
 * @param {string} platform 'ios', 'android' or 'web' (nativePlatform)
 * @param {any} [g] the window, for the tests
 * @returns {{ how: string, why: string }}
 */
export function pushHow(platform, g = globalThis) {
  if (platform === 'ios') return { how: 'ios', why: '' };
  if (platform === 'android')
    return ANDROID_PUSH ? { how: 'android', why: '' } : { how: '', why: 'Coming to the Android app soon.' };
  const nav = g.navigator || {};
  if (!('serviceWorker' in nav) || typeof g.PushManager !== 'function' || typeof g.Notification !== 'function') {
    const iphone = /iPhone|iPad/.test(String(nav.userAgent || ''));
    return {
      how: '',
      why: iphone
        ? 'On an iPhone, notifications come through the Ember app.'
        : 'This browser cannot show notifications when Ember is closed.',
    };
  }
  return { how: 'web', why: '' };
}

/**
 * This browser's subscription, made with Ember's key. Asks the person first if they have not been asked.
 * @param {string} key Ember's public key (push_web_key)
 * @returns {Promise<{ token: string, p256dh: string, auth: string } | { error: string }>}
 */
export async function webSubscribe(key) {
  const N = /** @type {any} */ (globalThis).Notification;
  const perm = N.permission === 'granted' ? 'granted' : await N.requestPermission();
  if (perm !== 'granted') return { error: perm === 'denied' ? 'denied' : 'dismissed' };
  const sw = navigator.serviceWorker;
  let reg = await sw.getRegistration();
  if (!reg) reg = await sw.register('./sw.js');
  await sw.ready;
  let sub = await reg.pushManager.getSubscription();
  // a subscription made with another key cannot be used: start again
  const k = sub && sub.options && sub.options.applicationServerKey;
  if (sub && k && !sameBytes(new Uint8Array(k), keyBytes(key))) {
    await sub.unsubscribe();
    sub = null;
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  const j = sub.toJSON();
  return {
    token: String(j.endpoint),
    p256dh: String((j.keys || {}).p256dh || ''),
    auth: String((j.keys || {}).auth || ''),
  };
}

/** This browser stops taking Ember's notifications. */
export async function webUnsubscribe() {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && (await reg.pushManager.getSubscription());
    if (sub) await sub.unsubscribe();
  } catch (e) {}
}

// The plugin is kept in an object: a Capacitor plugin returned straight from an async function is asked for
// `then` by the promise and the call never finishes.
let held = null;
const plugin = async () => {
  if (!held) held = { p: (await import('@capacitor/push-notifications')).PushNotifications };
  return /** @type {any} */ (held.p);
};

/**
 * The phone's token for Apple's or Google's service. Asks the person first if they have not been asked.
 * @param {boolean} [android] make Ember's channel first
 * @returns {Promise<{ token: string } | { error: string }>}
 */
export async function nativeRegister(android = false) {
  const p = await plugin();
  // Android files every notification under a channel, which the phone's own settings name
  if (android) await p.createChannel(ANDROID_CHANNEL).catch(() => {});
  let perm = await p.checkPermissions();
  if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') perm = await p.requestPermissions();
  if (perm.receive !== 'granted') return { error: 'denied' };
  return new Promise(resolve => {
    /** @type {any[]} */
    const hs = [];
    const done = v => {
      clearTimeout(t);
      for (const h of hs) h.then(x => x.remove()).catch(() => {});
      resolve(v);
    };
    const t = setTimeout(() => done({ error: 'timeout' }), 15000);
    hs.push(p.addListener('registration', r => done({ token: String(r.value || '') })));
    hs.push(p.addListener('registrationError', () => done({ error: 'failed' })));
    p.register().catch(() => done({ error: 'failed' }));
  });
}

/** The phone stops taking Ember's notifications. */
export async function nativeUnregister() {
  try {
    await (await plugin()).unregister();
  } catch (e) {}
}

/**
 * Calls `go` with a notification's `url` whenever one is tapped in the phone app.
 * @param {(url: string) => void} go
 */
export async function nativeTaps(go) {
  try {
    const p = await plugin();
    await p.addListener('pushNotificationActionPerformed', a => {
      const d = (a && a.notification && a.notification.data) || {};
      go(String(d.url || ''));
    });
  } catch (e) {}
}
