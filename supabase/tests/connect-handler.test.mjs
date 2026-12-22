import test from 'node:test';
import assert from 'node:assert/strict';
import { readSend, fromAnswers, igName, plain } from '../functions/connect/read.js';
import { createHandler, sendBody } from '../functions/connect/handler.js';
import { pull } from '../functions/connect/tools.js';

const KEY = 'ab'.repeat(18),
  NOW = Date.parse('2026-12-22T09:00:00Z');

test('Calendly: a booking, one that was moved, and one called off', () => {
  const payload = {
    uri: 'https://api.calendly.com/scheduled_events/E1/invitees/I1',
    email: 'aoife@mail.ie',
    name: 'Aoife Byrne Kelly',
    timezone: 'Europe/Dublin',
    old_invitee: null,
    questions_and_answers: [
      { question: 'Phone number', answer: '+353 87 123 4567' },
      { question: 'What is your goal?', answer: 'Get stronger' },
    ],
    scheduled_event: {
      name: 'Discovery call',
      start_time: '2027-01-05T10:00:00.000000Z',
      end_time: '2027-01-05T10:45:00.000000Z',
      location: { type: 'zoom', join_url: 'https://zoom.us/j/1' },
    },
  };
  const b = readSend({ event: 'invitee.created', payload });
  assert.equal(b.k, 'booking');
  assert.deepEqual([b.first, b.last, b.phone, b.mins, b.link, b.name], ['Aoife', 'Byrne Kelly', '+353 87 123 4567', 45, 'https://zoom.us/j/1', 'Discovery call']);
  assert.deepEqual(b.answers, [{ q: 'What is your goal?', a: 'Get stronger' }]);
  assert.equal(readSend({ event: 'invitee.canceled', payload: { ...payload, rescheduled: true } }).k, 'skip');
  assert.equal(readSend({ event: 'invitee.canceled', payload: { ...payload, cancellation: { reason: 'Sick' } } }).why, 'Sick');
  assert.equal(readSend({ event: 'invitee_no_show.created', payload }).k, 'skip');
});

test('Cal.com: booked, moved, called off, and its ping', () => {
  const p = {
    uid: 'u2',
    rescheduleUid: 'u1',
    title: '30 min between A and B',
    eventTitle: 'Intro',
    startTime: '2027-01-05T10:00:00Z',
    endTime: '2027-01-05T10:30:00Z',
    attendees: [{ name: 'Conor Walsh', email: 'conor@mail.ie', timeZone: 'Europe/Dublin' }],
    responses: {
      name: { label: 'your_name', value: 'Conor' },
      email: { label: 'email_address', value: 'conor@mail.ie' },
      goal: { label: 'Your goal', value: 'Run 5k' },
    },
    metadata: { videoCallUrl: 'https://app.cal.com/video/x' },
  };
  const b = readSend({ triggerEvent: 'BOOKING_RESCHEDULED', payload: p });
  assert.deepEqual([b.ext, b.was, b.first, b.mins, b.name, b.link], ['cal:u2', 'cal:u1', 'Conor', 30, 'Intro', 'https://app.cal.com/video/x']);
  assert.deepEqual(b.answers, [{ q: 'Your goal', a: 'Run 5k' }]);
  assert.equal(readSend({ triggerEvent: 'BOOKING_CANCELLED', payload: p }).ext, 'cal:u2');
  assert.equal(readSend({ triggerEvent: 'PING' }).k, 'test');
  assert.equal(readSend({ triggerEvent: 'MEETING_ENDED', payload: p }).k, 'skip');
});

test('Tally, Typeform and Jotform: who they are, and the rest as answers', () => {
  const t = readSend({
    eventId: 'e',
    eventType: 'FORM_RESPONSE',
    data: {
      responseId: 'r1',
      formName: 'Apply',
      fields: [
        { label: 'First name', type: 'INPUT_TEXT', value: 'Niamh' },
        { label: 'Where can I reach you?', type: 'INPUT_EMAIL', value: 'niamh@mail.ie' },
        { label: 'Goal', type: 'MULTIPLE_CHOICE', value: ['b'], options: [{ id: 'a', text: 'Lose fat' }, { id: 'b', text: 'Get strong' }] },
        { label: 'Days (Monday)', type: 'CHECKBOXES', value: true },
        { label: 'Empty', type: 'INPUT_TEXT', value: null },
      ],
    },
  });
  assert.deepEqual([t.first, t.email, t.id, t.note], ['Niamh', 'niamh@mail.ie', 'r1', 'Apply']);
  assert.deepEqual(t.answers, [{ q: 'Goal', a: 'Get strong' }]);
  const f = readSend({
    event_type: 'form_response',
    form_response: {
      token: 'tok',
      hidden: { instagram: '@sean.fit' },
      definition: { title: 'Coaching', fields: [{ id: '1', title: 'What is your name?' }, { id: '2', title: 'Ready to start?' }, { id: '3', title: 'Days' }] },
      answers: [
        { type: 'text', text: 'Seán Óg Daly', field: { id: '1' } },
        { type: 'boolean', boolean: true, field: { id: '2' } },
        { type: 'choices', choices: { labels: ['Mon', 'Wed'] }, field: { id: '3' } },
        { type: 'email', email: 'sean@mail.ie', field: { id: '9' } },
        { type: 'phone_number', phone_number: '+353871234567', field: { id: '8' } },
      ],
    },
  });
  assert.deepEqual([f.first, f.last, f.email, f.phone, f.ig], ['Seán', 'Óg Daly', 'sean@mail.ie', '+353871234567', 'sean.fit']);
  assert.deepEqual(f.answers, [{ q: 'Ready to start?', a: 'Yes' }, { q: 'Days', a: 'Mon, Wed' }]);
  const j = readSend({
    submissionID: '77',
    formTitle: 'Apply',
    rawRequest: JSON.stringify({ slug: 'x', q3_fullName: { first: 'Ciara', last: 'Moran' }, q4_email: 'ciara@mail.ie', q5_phoneNumber: { full: '(087) 123-4567' }, q6_yourGoal: 'Stronger' }),
  });
  assert.deepEqual([j.first, j.last, j.email, j.phone, j.id], ['Ciara', 'Moran', 'ciara@mail.ie', '(087) 123-4567', '77']);
  assert.deepEqual(j.answers, [{ q: 'Your Goal', a: 'Stronger' }]);
});

test('HighLevel, ManyChat, a Google Form and anything plain', () => {
  const g = readSend({ first_name: 'Una', full_name: 'Una Roche', email: 'una@mail.ie', phone: '+353871234567', tags: 'warm,insta', contact_id: 'c', location: { name: 'My gym', email: 'gym@mail.ie' }, workflow: { name: 'W' }, customData: { goal: 'Tone up' } });
  assert.deepEqual([g.first, g.last, g.email, g.tags], ['Una', 'Roche', 'una@mail.ie', ['warm', 'insta']]);
  assert.deepEqual(g.answers, [{ q: 'Goal', a: 'Tone up' }]);
  const m = readSend({ first_name: 'Eoin', ig_username: 'eoin.lifts', goal: 'Bulk' });
  assert.deepEqual([m.ig, m.src], ['eoin.lifts', 'ig']);
  const s = readSend({ ember: 'google-form', form: 'Sign up', email: 'x@mail.ie', answers: [{ q: 'Name', a: 'Tom Hayes' }, { q: "Partner's name", a: 'Jo' }] });
  assert.deepEqual([s.first, s.last, s.email, s.answers.length], ['Tom', 'Hayes', 'x@mail.ie', 1]);
  assert.equal(readSend({ ember: 'test' }).k, 'test');
  assert.equal(readSend({ first_name: 'T', email: 'test@example.com' }).k, 'test');
  for (const x of [null, 'x', 4, [], {}, [1, 2]]) assert.equal(readSend(x), null);
  assert.deepEqual(plain({ 'answers[0][q]': 'x', utm_source: 'y', url: 'https://a.b' }).answers, []);
});

test('an Instagram name is a name and never a sentence', () => {
  assert.equal(igName('https://www.instagram.com/una.fit/?hl=en'), 'una.fit');
  assert.equal(igName('found you there'), '');
  assert.equal(fromAnswers([{ q: 'Did you find me on Instagram?', a: 'Yes' }]).ig, '');
});

test('bodies: JSON, a form, a form with parts, too long, and nonsense', async () => {
  const post = (body, type) => new Request('http://x/', { method: 'POST', body, headers: type ? { 'Content-Type': type } : {} });
  assert.deepEqual(await sendBody(post('{"a":1}', 'application/json')), { a: 1 });
  assert.deepEqual(await sendBody(post('a=1&b=two', 'application/x-www-form-urlencoded')), { a: '1', b: 'two' });
  const f = new FormData();
  f.append('rawRequest', '{}');
  assert.deepEqual(await sendBody(new Request('http://x/', { method: 'POST', body: f })), { rawRequest: '{}' });
  assert.equal(await sendBody(post('{', 'application/json')), null);
  assert.equal(await sendBody(post('"' + 'a'.repeat(270000) + '"', 'application/json')), null);
});

const make = (over = {}) => {
  const calls = [];
  const h = createHandler({
    base: 'https://p.co/functions/v1/connect/in/',
    now: () => NOW,
    whoIs: async t => (t === 'good' ? { id: 'coach' } : null),
    fetch: async () => {
      throw new Error('no network');
    },
    rpc: async (n, a) => {
      calls.push([n, a]);
      return n === 'connect_may' ? true : { ok: true, how: 'lead' };
    },
    ...over,
  });
  return { h, calls };
};

test('a send: the status each outcome gives', async () => {
  const { h, calls } = make();
  assert.equal((await h.take(KEY, { email: 'a@b.ie', first_name: 'A' })).status, 200);
  assert.equal(calls[0][1].p.email, 'a@b.ie');
  assert.equal((await h.take('short', {})).status, 404);
  assert.equal((await h.take(KEY, { event: 'invitee.canceled', payload: { rescheduled: true } })).body.how, 'skip');
  // something unreadable is still handed over, so the coach is told
  await h.take(KEY, null);
  assert.deepEqual(calls.at(-1)[1].p, { k: 'cancel' });
  const fail = m => make({ rpc: async () => { throw new Error(m); } }).h;
  assert.equal((await fail('gone').take(KEY, { a: 1 })).status, 404);
  assert.equal((await make({ rpc: async () => ({ error: 'too_many' }) }).h.take(KEY, { a: 1 })).status, 429);
  assert.deepEqual((await make({ rpc: async () => ({ error: 'no_contact' }) }).h.take(KEY, { a: 1 })), { status: 200, body: { ok: false, why: 'no_contact' } });
});

const reply = (j, status = 200) => ({ status, ok: status < 300, json: async () => j });

test('reading people: signed in, a coach, a real key, and only the tools Ember knows', async () => {
  const { h } = make();
  const key = 'k'.repeat(20);
  assert.equal((await h.signedIn('bad', { action: 'pull', tool: 'kit', key })).status, 401);
  assert.equal((await h.signedIn('good', { action: 'pull', tool: 'evil', key })).status, 400);
  assert.equal((await h.signedIn('good', { action: 'pull', tool: 'constructor', key })).status, 400);
  assert.equal((await h.signedIn('good', { action: 'pull', tool: 'kit', key: 'a\nb: c' + key })).body.error.code, 'bad_key');
  assert.equal((await make({ rpc: async () => false }).h.signedIn('good', { action: 'pull', tool: 'kit', key })).status, 429);
  assert.equal((await h.signedIn('good', { action: 'pull', tool: 'kit', key })).body.error.code, 'no_answer');
  const said = async status => (await make({ fetch: async () => reply({}, status) }).h.signedIn('good', { action: 'pull', tool: 'kit', key })).body.error.code;
  assert.deepEqual([await said(401), await said(403), await said(429), await said(302)], ['bad_key', 'no_access', 'busy', 'no_answer']);
});

test('each tool: its own address, its key in the right place, and who must never be emailed kept as that', async () => {
  const seen = [];
  const f = j => async (url, init) => {
    seen.push([url, init]);
    return reply(typeof j === 'function' ? j(url) : j);
  };
  let r = await pull(f({ subscribers: [{ first_name: 'A', email_address: 'a@b.ie', state: 'cancelled', tags: [{ name: 'vip' }] }, { email_address: 'c@b.ie', state: 'active' }], pagination: { has_next_page: true, end_cursor: 'X' } }), 'kit', 'key', {}, '', NOW);
  assert.deepEqual([r.people[0].status, r.people[1].status, r.people[0].tags, r.next], ['unsubscribed', '', ['vip'], 'X']);
  assert.equal(seen.at(-1)[1].headers['X-Kit-Api-Key'], 'key');
  assert.equal(seen.at(-1)[1].redirect, 'manual');

  const mc = url => (url.includes('/members') ? { members: [{ email_address: 'a@b.ie', status: 'cleaned', merge_fields: { FNAME: 'A', LNAME: 'B' }, tags: [] }] } : { lists: [{ id: 'l1' }, { id: 'l2' }] });
  r = await pull(f(mc), 'mailchimp', 'abcdef0123456789-us21', {}, '', NOW);
  assert.deepEqual([r.people[0].status, r.next], ['bounced', '1:0']);
  assert.ok(seen.at(-1)[0].startsWith('https://us21.api.mailchimp.com/3.0/lists/l1/'));
  // the end of the key can name no other host
  await assert.rejects(pull(f(mc), 'mailchimp', 'abcdef0123456789-us1.evil.co/', {}, '', NOW), { code: 'bad_key' });

  r = await pull(f({ data: [{ email: 'a@b.ie', status: 'junk', fields: { name: 'A' } }], meta: { next_cursor: null } }), 'mailerlite', 'key', {}, '', NOW);
  assert.deepEqual([r.people[0].status, r.next], ['unsubscribed', '']);
  r = await pull(f({ results: [{ properties: { firstname: 'A', email: 'a@b.ie', createdate: '2026-03-01T00:00:00Z' } }], paging: { next: { after: '100' } } }), 'hubspot', 'key', {}, '', NOW);
  assert.deepEqual([r.people[0].at, r.next], ['2026-03-01', '100']);
  r = await pull(f({ contacts: Array.from({ length: 200 }, (_, i) => ({ firstName: 'A' + i, tags: ['x'], searchAfter: [i, 'z'] })) }), 'ghl', 'key', { location: 'abcdefghij12345' }, '', NOW);
  assert.equal(r.next, '[199,"z"]');
  await assert.rejects(pull(f({}), 'ghl', 'key', {}, '', NOW), { code: 'no_location' });
});

test('Calendly: told to send, older addresses of Ember taken off, and what is booked brought in; refused, nothing is left', async () => {
  const me = { resource: { uri: 'https://api.calendly.com/users/U', current_organization: 'https://api.calendly.com/organizations/O' } };
  const log = [];
  const cal = plan => async (url, init = {}) => {
    log.push([init.method || 'GET', url]);
    if (url.endsWith('/users/me')) return reply(me);
    if (url.includes('/webhook_subscriptions')) {
      if (init.method === 'POST') return plan ? reply({}, 201) : reply({}, 403);
      if (init.method === 'DELETE') return reply(null, 204);
      return reply({ collection: [
        { uri: 'https://api.calendly.com/webhook_subscriptions/OLD', callback_url: 'https://p.co/functions/v1/connect/in/old' },
        { uri: 'https://api.calendly.com/webhook_subscriptions/THEIRS', callback_url: 'https://hooks.zapier.com/x' },
      ] });
    }
    if (url.includes('/invitees')) return reply({ collection: [{ uri: 'https://api.calendly.com/scheduled_events/E/invitees/I', status: 'active', name: 'Aoife B', email: 'a@b.ie' }] });
    return reply({ collection: [{ uri: 'https://api.calendly.com/scheduled_events/E', name: 'Call', start_time: '2027-01-05T10:00:00Z', end_time: '2027-01-05T10:30:00Z' }], pagination: {} });
  };
  const rpc = calls => async (n, a) => {
    calls.push([n, a]);
    return n === 'connect_may' ? true : n === 'connect_make_for' ? { id: 'h1', key: KEY, tool: 'calendly' } : { ok: true };
  };
  const calls = [];
  const out = await make({ fetch: cal(true), rpc: rpc(calls) }).h.signedIn('good', { action: 'calendly', key: 'k'.repeat(40) });
  assert.deepEqual(out.body, { ok: true, row: { id: 'h1', tool: 'calendly' }, ahead: 1 });
  assert.deepEqual(log.filter(x => x[0] === 'DELETE').map(x => x[1]), ['https://api.calendly.com/webhook_subscriptions/OLD']);
  assert.ok(!JSON.stringify(calls).includes('kkkk'), 'the coach’s key goes nowhere but Calendly');
  const no = [];
  const bad = await make({ fetch: cal(false), rpc: rpc(no) }).h.signedIn('good', { action: 'calendly', key: 'k'.repeat(40) });
  assert.equal(bad.body.error.code, 'no_access');
  assert.ok(!no.some(x => x[0] === 'connect_make_for'), 'turned away: the address that works is left alone');
  assert.match(calls.find(x => x[0] === 'connect_make_for')[1].p_key, /^[0-9a-f]{36}$/);
});

test('Jotform: the question is the one the form asked, and a part it cannot place is still checked', () => {
  const rawRequest = JSON.stringify({ q3_name: { first: 'Aoife', last: 'Byrne' }, q4_email: 'a@b.ie', q5_doYou: 'Bad knee, asthma', q6_goal: 'Get strong' });
  const ask = 'Do you have any injuries, or anything else we should know?';
  const send = said => readSend({ submissionID: '1', rawRequest, pretty: `Name:Aoife Byrne, Email:a@b.ie, ${ask}:${said}, Main goal:Get strong` });
  const a = send('Bad knee, asthma');
  assert.deepEqual(a.answers, [{ q: ask, a: 'Bad knee, asthma' }, { q: 'Main goal', a: 'Get strong' }]);
  assert.equal(a.email, 'a@b.ie');
  const b = send('Bad knee; asthma');
  assert.deepEqual(b.answers.map(x => x.q), ['Do You', 'Goal']);
  assert.ok(b.answers.every(x => x.h.includes('injuries')), JSON.stringify(b.answers));
});

test('a send with holes in it is read as far as it goes', () => {
  assert.equal(readSend({ eventType: 'FORM_RESPONSE', data: { fields: [null, { label: 'Email', value: 'a@b.ie', type: 'INPUT_EMAIL' }] } }).email, 'a@b.ie');
  assert.equal(readSend({ form_response: { answers: [null] } }).k, 'lead');
});
