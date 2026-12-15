// The rules of a coach's Email sender screen and the client's switch (src/app/mailsender.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NEWS_WORDING,
  newsWords,
  senderMissing,
  senderState,
  senderWarn,
  senderBell,
  ownInUse,
  fromLine,
  limitWords,
  senderChecks,
  recordRows,
  domainTyped,
  mailWhy,
  mailCall,
} from '../src/app/mailsender.js';

const LIMITS = { shared_first: 200, shared_days: 14, shared_after: 1000, own: 500, warn: 0.001, pause: 0.003 };
const READY = {
  on: true,
  marketing: true,
  shared: 'c0b7c1f0e11@coach.embertrain.ie',
  from_name: 'Dara Coach',
  reply_to: 'dara@studio.test',
  reply_ok: true,
  biz: 'Dara Coaching',
  addr: '1 Main Street',
  mode: 'shared',
  domain: null,
  domain_state: 'none',
  left: 200,
  sent_today: 0,
  limits: LIMITS,
  delivered: 0,
  complaints: 0,
};

test('the client’s switch says what on and off mean, and its wording has a version', () => {
  assert.equal(NEWS_WORDING, 'client-news-1');
  const off = newsWords('Dara', false),
    on = newsWords('Dara', true);
  assert.equal(off.title, 'Email me news from Dara');
  assert.match(off.sub, /^Off\. Dara may email you news and offers only if you turn this on\./);
  assert.match(off.sub, /Emails about your own coaching, such as a booking, do not depend on it/);
  assert.match(on.sub, /Turn it off here, or from the link in any of those emails/);
  assert.equal(newsWords('', false).title, 'Email me news from my coach');
});

test('where a sender stands: what is missing first, then Ember’s two switches, and a pause over everything', () => {
  assert.equal(senderState(null).k, 'load');
  assert.deepEqual(senderMissing({}), ['your from name', 'a reply address', 'your business name', 'a contact address']);
  assert.deepEqual(senderMissing({ ...READY, reply_ok: false }), ['your reply address confirmed']);
  const setup = senderState({ ...READY, on: false, biz: ' ' });
  assert.equal(setup.k, 'setup');
  assert.match(
    setup.say,
    /Still needed: your business name\. You can set it up now; nothing is sent until Ember switches email on\./,
  );
  assert.ok(!/nothing is sent/.test(senderState({ ...READY, biz: '' }).say));
  assert.equal(senderState({ ...READY, on: false }).k, 'off');
  assert.match(senderState({ ...READY, on: false }).say, /nothing is sent until it is/);
  const hold = senderState({ ...READY, marketing: false });
  assert.equal(hold.k, 'hold');
  assert.match(hold.say, /not switched on yet; a test to yourself works/);
  assert.equal(senderState(READY).k, 'ready');
  for (const why of ['complaints', 'bounces', 'dns', 'ember', 'something new']) {
    const p = senderState({ ...READY, biz: '', paused_at: '2026-12-14', paused_why: why });
    assert.equal(p.k, 'paused');
    assert.match(p.say, /^Paused/);
  }
});

test('complaints at the warning line change what the page opens with, and the bell says so', () => {
  const warm = { ...READY, limits: LIMITS, delivered: 1000, complaints: 2 };
  assert.equal(senderWarn({ ...warm, complaints: 0 }), false);
  assert.equal(senderWarn({ ...READY, limits: LIMITS, delivered: 0, complaints: 0 }), false);
  assert.equal(senderWarn(warm), true);
  const st = senderState(warm);
  assert.equal(st.k, 'warn');
  assert.equal(st.line, 'Ready, with a warning');
  assert.match(st.say, /0\.2% of your last 1,000 emails were marked as spam\. Ember pauses a sender at 0\.3%/);
  assert.deepEqual(senderBell(READY), []);
  assert.deepEqual(senderBell({ err: 1 }), []);
  const w = senderBell(warm);
  assert.equal(w.length, 1);
  assert.equal(w[0].key, 'mlw:2');
  // a sender not switched on has nothing to warn about yet
  assert.deepEqual(senderBell({ ...warm, on: false }), []);
  const p = senderBell({ ...warm, paused_at: '2026-12-14T10:00:00Z', paused_why: 'complaints' });
  assert.deepEqual(
    p.map(r => [r.key, r.s]),
    [['mlp:2026-12-14', 'Paused: too many spam complaints']],
  );
  assert.equal(senderBell({ ...READY, paused_at: '2026-12-14T10:00:00Z', paused_why: 'new' })[0].s, 'Paused by Ember');
  for (const r of [...w, ...p]) assert.ok(!/@/.test(r.s), 'never an address');
});

test('the address email comes from: the coach’s own domain only once it is checked', () => {
  assert.equal(fromLine(READY), 'Dara Coach <c0b7c1f0e11@coach.embertrain.ie>');
  const waiting = { ...READY, mode: 'own', domain: 'mail.studio.ie', domain_state: 'waiting' };
  assert.equal(ownInUse(waiting), false);
  assert.equal(fromLine(waiting), 'Dara Coach <c0b7c1f0e11@coach.embertrain.ie>');
  assert.equal(fromLine({ ...waiting, domain_state: 'ok' }), 'Dara Coach <hello@mail.studio.ie>');
  assert.equal(fromLine({ ...READY, shared: null }), '');
});

test('today’s limit: the slow start, the shared address after it, a domain of their own, a pause', () => {
  assert.match(limitWords(READY), /^200 left today\. A new sender starts at 200 a day for 14 days, then 1,000/);
  const old = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  assert.equal(
    limitWords({ ...READY, first_sent_on: old, left: 990, sent_today: 10 }),
    '990 left today, 10 sent. The limit on the shared address is 1,000 a day.',
  );
  assert.match(
    limitWords({ ...READY, mode: 'own', domain: 'm.x.ie', domain_state: 'ok', left: 500 }),
    /On your own domain the limit is 500 a day/,
  );
  assert.equal(limitWords({ ...READY, paused_at: 'x' }), 'Nothing can be sent while your sender is paused.');
});

test('what Gmail and Yahoo ask: nothing is called met that is not, and a rate is not known until something is delivered', () => {
  const c = senderChecks(READY);
  assert.equal(c.length, 5);
  assert.deepEqual(
    c.map(x => x.ok),
    [true, true, true, null, true],
  );
  assert.equal(senderChecks({ ...READY, on: false })[0].ok, null, 'signing is not claimed before email is on');
  assert.equal(senderChecks({ ...READY, reply_ok: false })[2].ok, false);
  const fine = senderChecks({ ...READY, delivered: 2000, complaints: 1 })[3];
  assert.equal(fine.ok, true);
  assert.match(
    fine.sub,
    /^0\.05% of your last 2,000 delivered\. Ember warns at 0\.1% and pauses your sending at 0\.3%\.$/,
  );
  assert.equal(senderChecks({ ...READY, delivered: 1000, complaints: 2 })[3].ok, false);
  const own = senderChecks({ ...READY, mode: 'own', domain: 'm.x.ie', domain_state: 'waiting' })[0];
  assert.match(own.sub, /not checked yet, so email goes from the shared address/);
});

test('DNS records are shown as given, and a typed domain loses what is not the domain', () => {
  assert.deepEqual(
    recordRows([
      { what: 'DKIM', type: 'txt', name: 'a._domainkey', value: 'p=1', ok: true },
      { type: 'MX', value: '' },
      null,
    ]),
    [{ what: 'DKIM', type: 'TXT', name: 'a._domainkey', value: 'p=1', priority: '', ok: true }],
  );
  assert.deepEqual(recordRows(null), []);
  assert.equal(domainTyped(' https://Mail.Studio.ie/path?x '), 'mail.studio.ie');
  assert.equal(domainTyped('dara@studio.ie'), 'studio.ie');
  assert.equal(mailWhy('nothing anyone wrote'), mailWhy('unreachable'));
});

test('a call to the mail function carries the coach’s session, and a refusal comes back as its reason', async () => {
  const seen = [];
  const access = (status, body) => ({
    url: 'https://x.test/functions/v1/mail',
    key: 'anon',
    token: async () => 'tok',
    fetch: async (u, i) => (seen.push([u, i]), { ok: status === 200, json: async () => body }),
  });
  assert.deepEqual(await mailCall(access(200, { state: 'ok' }), { do: 'domain_check' }), {
    ok: true,
    data: { state: 'ok' },
  });
  assert.equal(seen[0][1].headers.Authorization, 'Bearer tok');
  assert.equal(seen[0][1].body, '{"do":"domain_check"}');
  assert.deepEqual(await mailCall(access(409, { error: { code: 'no_room' } }), {}), { ok: false, why: 'no_room' });
  assert.deepEqual(await mailCall({ ...access(200, {}), token: async () => null }, {}), {
    ok: false,
    why: 'unreachable',
  });
});
