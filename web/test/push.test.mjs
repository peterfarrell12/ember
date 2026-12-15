// Push notifications in the app: the kinds and their choices, the bell's kinds, where a tap goes, Later's time,
// and what this device can do. The database's side is tested in supabase/tests/push.sql.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  PUSH_COACH,
  PUSH_CLIENT,
  PUSH_OWN,
  PUSH_ADMIN,
  levelsFor,
  pushLevel,
  bellKind,
  pushRoute,
  laterAt,
  laterWhat,
  quietWords,
  keyBytes,
  pushHow,
  ANDROID_PUSH,
} from '../src/app/push.js';
import * as pushMod from '../src/app/push.js';

// the kinds are the rows of push_kind_list: each migration adds its own with one line,
//   insert into public.push_kind_list (k, who) values ('sale_call', 'coach') on conflict do nothing;
const dir = new URL('../../supabase/migrations/', import.meta.url);
const files = fs
  .readdirSync(dir)
  .filter(f => f.endsWith('.sql'))
  .sort();
const read = f => fs.readFileSync(new URL(f, dir), 'utf8');
const listAt = files.findIndex(f => /create table public\.push_kind_list/.test(read(f)));

/** Every kind a migration puts in push_kind_list. */
function dbKinds() {
  const out = new Set();
  for (const f of files) {
    const sql = read(f).replace(/--[^\n]*/g, '');
    for (const m of sql.matchAll(/insert into public\.push_kind_list\s*\([^)]*\)\s*values([\s\S]*?);/g))
      for (const t of m[1].matchAll(/\(\s*'([a-z_]+)'/g)) out.add(t[1]);
  }
  return out;
}

test('every kind the app offers is one the database keeps, and the other way round', () => {
  assert.ok(listAt >= 0, 'push_kind_list is made by a migration');
  // every list of kinds push.js exports (PUSH_COACH, PUSH_CLIENT, PUSH_OWN, and any a later thread adds)
  const lists = Object.entries(pushMod).filter(
    ([n, v]) => /^PUSH_[A-Z]+$/.test(n) && n !== 'PUSH_LEVELS' && Array.isArray(v),
  );
  const app = new Set(lists.flatMap(([, v]) => v.map(k => k.k)));
  assert.deepEqual([...app].sort(), [...dbKinds()].sort());
});

test('no migration after the list writes push_kinds() out whole again', () => {
  for (const f of files.slice(listAt + 1))
    assert.doesNotMatch(
      read(f),
      /function public\.push_kinds\(\)/,
      `${f}: add a kind with one line, insert into public.push_kind_list (k, who) values ('kind', 'coach') on conflict do nothing;`,
    );
});

test('a kind in the bell can be Bell only; one worked out in Ember cannot be pushed', () => {
  const k = x => PUSH_COACH.find(y => y.k === x);
  assert.deepEqual(levelsFor(k('checkin')), ['push', 'bell', 'off']);
  assert.deepEqual(levelsFor(k('msg')), ['push', 'off']);
  assert.deepEqual(levelsFor(k('alert')), ['bell', 'off']);
  assert.equal(pushLevel(null, k('checkin')), 'push');
  assert.equal(pushLevel(null, k('alert')), 'bell');
  assert.equal(pushLevel({ kinds: { checkin: 'bell' } }, k('checkin')), 'bell');
  // a choice a kind does not offer falls back to its default
  assert.equal(pushLevel({ kinds: { msg: 'bell', alert: 'push' } }, k('msg')), 'push');
  assert.equal(pushLevel({ kinds: { alert: 'push' } }, k('alert')), 'bell');
});

test("the bell's items are named by the kinds a coach chooses for", () => {
  assert.equal(bellKind('ck:123'), 'checkin');
  assert.equal(bellKind('late:u:1:2026-12-07'), 'cklate');
  assert.equal(bellKind('al:u:1:idle:2026-12-07'), 'alert');
  assert.equal(bellKind('join:abc'), 'joined');
  assert.equal(bellKind('app:abc'), 'lead');
  assert.equal(bellKind('lead:abc:2026-12-08'), 'lead');
  assert.equal(bellKind('pay:abc:active'), 'pay');
  assert.equal(bellKind('ev:u:1:2026-12-07:Session'), '', 'context is never turned off');
});

test('a tap goes where the database said, and nowhere it did not', () => {
  assert.deepEqual(pushRoute('msg:40000000-0000-0000-0000-000000000001'), {
    go: 'msg',
    id: '40000000-0000-0000-0000-000000000001',
  });
  assert.deepEqual(pushRoute('msg'), { go: 'msg', id: '' });
  assert.deepEqual(pushRoute('ck:abc'), { go: 'ck', id: 'abc' });
  assert.deepEqual(pushRoute('ckdue'), { go: 'ckdue', id: '' });
  assert.deepEqual(pushRoute('ech:abc-1'), { go: 'ech', id: 'abc-1' }, 'an Ember challenge opens its page');
  assert.deepEqual(pushRoute('javascript:alert(1)'), { go: '', id: '' });
  assert.deepEqual(pushRoute(''), { go: '', id: '' });
  // every url the database writes is one the app knows
  for (const m of read('20261222100000_push.sql').matchAll(/'(msg|ck|ckdue|c|calls|leads|pay)(:'|')/g))
    assert.ok(pushRoute(m[1]).go, m[1]);
  // a group chat's message: the coach's side and a member's
  assert.deepEqual(pushRoute('gc:42000000-0000-0000-0000-000000000001').go, 'gc');
  assert.deepEqual(pushRoute('gm:42000000-0000-0000-0000-000000000001').go, 'gm');
  const groups = read(files[listAt]);
  for (const m of groups.matchAll(/'(g[cm]):' \|\|/g)) assert.equal(pushRoute(m[1] + ':x').go, m[1]);
  assert.match(groups, /'New message'/);
});

test('Later comes back at 9:00 on its day, and says only what kind of row it was', () => {
  const at = laterAt('2026-12-07', 3);
  assert.equal(at.getDate(), 10);
  assert.equal(at.getHours(), 9);
  assert.equal(laterAt('2026-12-30', 3).getMonth(), 0, 'into the new year');
  assert.equal(laterWhat('ck'), 'Check-in to look at');
  assert.equal(laterWhat('look'), 'Needs a look');
  assert.equal(laterWhat('anything'), 'Needs a look');
});

test('quiet hours in words', () => {
  assert.equal(quietWords({ quiet: true, quiet_from: 22, quiet_to: 7 }), '22:00 to 07:00');
  assert.equal(quietWords({ quiet: false, quiet_from: 22, quiet_to: 7 }), 'Off');
});

test("Ember's key turns back into the bytes a browser subscribes with", () => {
  const pub = 'BP4qBXT-hghoVOYKV2qsZ9ZhZDd5K7a3ZljL3OqB1TGsABF0if6YvMmjWarybwkX4iuJVEsu8GXQRuSnf-UlI-M';
  const b = keyBytes(pub);
  assert.equal(b.length, 65);
  assert.equal(b[0], 4);
  assert.equal(Buffer.from(b).toString('base64url'), pub);
});

test('what this device can do', () => {
  assert.equal(pushHow('ios').how, 'ios');
  assert.equal(pushHow('android').how, ANDROID_PUSH ? 'android' : '');
  const browser = {
    navigator: { serviceWorker: {}, userAgent: 'Mozilla/5.0 (Macintosh)' },
    PushManager: function () {},
    Notification: function () {},
  };
  assert.equal(pushHow('web', browser).how, 'web');
  // Safari on an iPhone, not added to the Home Screen, has no push
  const iphone = { navigator: { serviceWorker: {}, userAgent: 'Mozilla/5.0 (iPhone)' } };
  assert.deepEqual(pushHow('web', iphone), { how: '', why: 'On an iPhone, notifications come through the Ember app.' });
});

test('Android takes push only with Firebase’s file in the build, which the build looks for itself', () => {
  // outside a build the flag is not defined, so it is off
  assert.equal(ANDROID_PUSH, false);
  const vite = fs.readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8');
  assert.match(vite, /existsSync\(here\('\.\/android\/app\/google-services\.json'\)\)/);
  assert.match(vite, /__EMBER_FCM__: JSON\.stringify\(fcm\)/);
  const gradle = fs.readFileSync(new URL('../android/app/build.gradle', import.meta.url), 'utf8');
  assert.match(gradle, /file\('google-services\.json'\)/, 'the Android build applies Google’s plugin by the same file');
});
