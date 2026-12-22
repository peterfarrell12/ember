// The rules of calls and forms for a lead (salescalls.js): a call type inside its limits, hours made sound, the
// open times as the database works them out (hours, days off, what is taken with its gaps, notice, how far
// ahead, a clock change), times read in another time zone, the calls in groups, the links a lead is given, the
// words to paste, questions and forms made safe (never a health screening), answers kept only for what was
// asked, the answers as a CSV that a spreadsheet cannot run, and the calls of the workspace kept in memory.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CALL_TYPE_MAX,
  CALL_STARTER,
  WEEK_STARTER,
  LEAD_CONSENT,
  LEAD_WHY,
  FORM_STARTER,
  QUAL_STARTER,
  linkOk,
  callTypeClean,
  hoursClean,
  callsOf,
  callTypes,
  dayHours,
  hasHours,
  slTzOk,
  zoneParts,
  zoneTime,
  plusDay,
  callFree,
  openTimes,
  callWhen,
  tzWords,
  weekWords,
  callGroups,
  nextCall,
  freshBookings,
  bookLink,
  enquireLink,
  callLink,
  formLink,
  callWords,
  qClean,
  qualOf,
  formClean,
  formQs,
  answersClean,
  answersMissing,
  answersCsv,
  leadFormsOf,
} from '../src/app/salescalls.js';
import { salesLocal, eventWords } from '../src/app/sales.js';

const settings = (more = {}) => ({
  calls: { tz: 'Europe/Dublin', week: WEEK_STARTER(), off: [], types: [CALL_STARTER()], ...more },
});
// Monday 4 January 2027, 08:00 in Dublin (winter: the same as UTC)
const NOW = Date.parse('2027-01-04T08:00:00Z');

test('a call type is kept inside its limits whatever was typed', () => {
  const t = callTypeClean({ n: '  ', mins: 9999, before: -5, after: 'x', notice: 1e6, ahead: 0, link: 'javascript:1' });
  assert.ok(t.n, 'it has a name');
  assert.ok(t.mins >= 5 && t.mins <= 240);
  assert.ok(t.before >= 0 && t.after >= 0);
  assert.ok(t.ahead >= 1 && t.ahead <= 90);
  assert.equal(t.link, '', 'only an https link is kept');
  assert.equal(callTypeClean({ link: 'https://meet.example.test/abc' }).link, 'https://meet.example.test/abc');
  assert.equal(linkOk('http://meet.example.test/abc'), false);
  assert.equal(linkOk('https://a.test/<script>'), false);
  const many = callsOf({ calls: { types: Array.from({ length: 20 }, (_, i) => ({ id: 't' + i, n: 'Call ' + i })) } });
  assert.equal(many.types.length, CALL_TYPE_MAX);
});

test('hours are kept only where they make sense, in order, never overlapping', () => {
  assert.deepEqual(
    hoursClean([
      ['13:00', '17:00'],
      ['09:00', '12:00'],
      ['11:00', '14:00'],
      ['18:00', '17:00'],
      ['x', 'y'],
    ]),
    [
      ['09:00', '12:00'],
      ['13:00', '17:00'],
    ],
  );
  assert.equal(hasHours({}), false);
  assert.equal(hasHours(settings()), true);
  assert.equal(callsOf({ calls: { tz: 'Mars/Olympus' } }).tz, 'Europe/Dublin', 'an unknown zone falls back');
  assert.equal(slTzOk('America/New_York'), true);
  assert.equal(callTypes(settings({ types: [{ ...CALL_STARTER(), on: false }] })).length, 0);
});

test('the open times follow the hours, the notice, days off and what is taken', () => {
  const type = { ...CALL_STARTER(), id: 'intro', mins: 30, before: 0, after: 0, notice: 2, ahead: 7 },
    s = settings({ types: [type] });
  const mon = openTimes({ settings: s, type: 'intro', from: '2027-01-04', to: '2027-01-04', now: NOW });
  assert.equal(mon[0], '2027-01-04T10:00:00.000Z', 'two hours of notice from 08:00');
  assert.equal(mon[mon.length - 1], '2027-01-04T16:30:00.000Z', 'the last start still ends by five');
  assert.equal(openTimes({ settings: s, type: 'intro', from: '2027-01-09', to: '2027-01-10', now: NOW }).length, 0);
  const off = openTimes({
    settings: settings({ types: [type], off: ['2027-01-05'] }),
    type: 'intro',
    from: '2027-01-05',
    to: '2027-01-05',
    now: NOW,
  });
  assert.equal(off.length, 0, 'a day off offers nothing');
  const taken = [{ id: 'c1', at: '2027-01-05T10:00:00Z', mins: 30, before: 15, after: 15 }],
    tue = openTimes({ settings: s, type: 'intro', from: '2027-01-05', to: '2027-01-05', now: NOW, taken });
  for (const t of ['09:30', '10:00', '10:30'])
    assert.equal(tue.includes(`2027-01-05T${t}:00.000Z`), false, t + ' falls on the call or its gap');
  assert.ok(tue.includes('2027-01-05T09:00:00.000Z') && tue.includes('2027-01-05T11:00:00.000Z'));
  const moving = openTimes({
    settings: s,
    type: 'intro',
    from: '2027-01-05',
    to: '2027-01-05',
    now: NOW,
    taken,
    not: 'c1',
  });
  assert.ok(moving.includes('2027-01-05T10:00:00.000Z'), 'the call being moved does not block itself');
  assert.equal(
    openTimes({ settings: s, type: 'intro', from: '2027-01-20', to: '2027-01-20', now: NOW }).length,
    0,
    'no further ahead than the type allows',
  );
  assert.equal(openTimes({ settings: s, type: 'nope', from: '2027-01-05', to: '2027-01-05', now: NOW }).length, 0);
  assert.equal(callFree(taken, Date.parse('2027-01-05T10:40:00Z'), Date.parse('2027-01-05T11:10:00Z')), false);
  assert.equal(callFree(taken, Date.parse('2027-01-05T10:45:00Z'), Date.parse('2027-01-05T11:15:00Z')), true);
});

test('times are read in the owner’s zone, across a clock change', () => {
  // the last Sunday of March 2027 is the 28th: 01:30 does not exist in Dublin that night
  assert.equal(new Date(zoneTime('2027-03-29', '09:00', 'Europe/Dublin')).toISOString(), '2027-03-29T08:00:00.000Z');
  assert.equal(new Date(zoneTime('2027-01-04', '09:00', 'Europe/Dublin')).toISOString(), '2027-01-04T09:00:00.000Z');
  assert.equal(new Date(zoneTime('2027-01-04', '09:00', 'America/New_York')).toISOString(), '2027-01-04T14:00:00.000Z');
  assert.deepEqual(zoneParts('2027-01-04T23:30:00Z', 'Asia/Dubai'), { date: '2027-01-05', tm: '03:30', dow: 2 });
  assert.equal(plusDay('2027-02-28', 1), '2027-03-01');
  assert.equal(callWhen('2027-01-04T10:00:00Z', 'Europe/Dublin', NOW), 'Today, 10:00');
  assert.equal(callWhen('2027-01-05T14:30:00Z', 'Europe/Dublin', NOW), 'Tomorrow, 14:30');
  assert.equal(callWhen('2027-01-07T10:00:00Z', 'Europe/Dublin', NOW), 'Thu 7 Jan, 10:00');
  assert.equal(tzWords('America/New_York'), 'New York time');
  assert.match(weekWords(WEEK_STARTER()), /Mon to Fri, 09:00 to 17:00/);
});

test('calls are grouped by what they need: an outcome, today, tomorrow, this week, later, called off', () => {
  const c = (id, at, more = {}) => ({ id, lead: 'l-' + id, at, mins: 30, ...more });
  const g = callGroups(
    [
      c('over', '2027-01-04T06:00:00Z'),
      c('done', '2027-01-03T10:00:00Z', { outcome: 'showed' }),
      c('today', '2027-01-04T15:00:00Z'),
      c('tom', '2027-01-05T09:00:00Z'),
      c('week', '2027-01-08T09:00:00Z'),
      c('later', '2027-02-01T09:00:00Z'),
      c('off', '2027-01-06T09:00:00Z', { cancelledAt: '2027-01-04T07:00:00Z' }),
    ],
    { tz: 'Europe/Dublin', now: NOW },
  );
  assert.deepEqual(Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.map(x => x.id)])), {
    needs: ['over'],
    today: ['today'],
    tomorrow: ['tom'],
    week: ['week'],
    later: ['later'],
    off: ['off'],
  });
  assert.equal(
    nextCall([c('a', '2027-01-08T09:00:00Z'), c('a', '2027-01-06T09:00:00Z')], 'l-a', NOW).at,
    '2027-01-06T09:00:00Z',
  );
  assert.equal(nextCall([c('a', '2027-01-06T09:00:00Z', { cancelledAt: 'x' })], 'l-a', NOW), null);
});

test('a call a lead booked themselves this week is heard about, whatever stage they are in', () => {
  const NOW = Date.parse('2027-01-04T10:00:00Z'),
    b = (id, at, bookedAt, more = {}) => ({ id, lead: 'l-' + id, at, mins: 30, by: 'lead', bookedAt, ...more });
  const got = freshBookings(
    [
      b('old', '2027-01-08T09:00:00Z', '2026-12-20T09:00:00Z'),
      b('mine', '2027-01-08T09:00:00Z', '2027-01-03T09:00:00Z', { by: 'team' }),
      b('first', '2027-01-07T09:00:00Z', '2027-01-02T09:00:00Z'),
      b('newest', '2027-01-09T09:00:00Z', '2027-01-04T09:00:00Z'),
      b('off', '2027-01-09T09:00:00Z', '2027-01-04T09:00:00Z', { cancelledAt: '2027-01-04T09:30:00Z' }),
      b('been', '2027-01-04T09:00:00Z', '2027-01-03T09:00:00Z'),
    ],
    NOW,
  ).map(c => c.id);
  assert.deepEqual(got, ['newest', 'first']);
});

test('the links a lead is given, and the words to paste, carry only what they need', () => {
  const base = 'https://app.example.test/';
  assert.equal(bookLink(base, 'cillian', 'intro'), 'https://app.example.test/lead.html?b=cillian&t=intro');
  assert.match(bookLink(base, 'cillian', 'intro', 'instagram'), /&from=instagram$/);
  assert.equal(enquireLink(base, 'cillian'), 'https://app.example.test/lead.html?e=cillian');
  assert.equal(callLink(base, 'abc'), 'https://app.example.test/lead.html?c=abc');
  assert.equal(formLink(base, 'abc'), 'https://app.example.test/lead.html?f=abc');
  const call = { first: 'Aoife', n: 'Intro call', at: '2027-01-05T14:30:00Z', mins: 30, tz: 'Europe/Dublin' };
  const w = callWords('booked', { ...call, link: 'https://meet.example.test/x', own: callLink(base, 'k') });
  assert.match(w, /^Hi Aoife, your intro call is booked for Tue 5 Jan at 14:30 \(Dublin time\)/);
  assert.match(w, /Join here: https:\/\/meet\.example\.test\/x/);
  assert.match(w, /move or cancel it: https:\/\/app\.example\.test\/lead\.html\?c=k/);
  assert.match(callWords('moved', call), /has moved to Tue 5 Jan at 14:30/);
  assert.match(
    callWords('tomorrow', { ...call, now: '2027-01-04T10:00:00Z' }),
    /a reminder of your intro call tomorrow, Tue 5 Jan/,
  );
  assert.match(callWords('tomorrow', { ...call, now: '2027-01-05T08:00:00Z' }), /intro call today, Tue 5 Jan/);
  assert.match(
    callWords('tomorrow', { ...call, now: '2027-01-02T10:00:00Z' }),
    /intro call on Tue 5 Jan/,
    'two days off is not called tomorrow',
  );
  assert.match(callWords('off', call), /has been cancelled/);
  for (const k of ['booked', 'moved', 'tomorrow', 'off']) assert.doesNotMatch(callWords(k, call), /€|price|pay/i);
});

test('questions and forms are made safe, and a health screening is never a form for a lead', () => {
  assert.equal(qClean({ q: '   ' }), null);
  const pick = qClean({ id: 'when', q: 'When?', k: 'pick', o: ['Now', 'Now', '', 'Later'], r: true });
  assert.deepEqual(pick.o, ['Now', 'Later']);
  assert.equal(pick.r, true);
  assert.equal(qClean({ q: 'Why?', k: 'nonsense' }).k, 'text');
  assert.equal(qualOf({ qual: QUAL_STARTER() }).length, 4);
  assert.equal(formClean({ kind: 'screen', secs: [{ qs: [{ q: 'Any heart condition?' }] }] }), null);
  assert.equal(formClean({ secs: [{ qs: [] }] }), null, 'nothing to ask is no form');
  const big = formClean({
    title: 'T',
    secs: [{ t: 'A', qs: Array.from({ length: 30 }, (_, i) => ({ id: 'q' + i, q: 'Question ' + i })) }],
  });
  assert.equal(formQs(big).length, 20);
  const starter = formClean(FORM_STARTER());
  assert.equal(starter.title, 'Application');
  for (const q of formQs(starter)) assert.doesNotMatch(q.q, /injur|medical|medication|health|condition|pregnan/i);
  for (const q of QUAL_STARTER()) assert.doesNotMatch(q.q, /injur|medical|medication|health|condition|pregnan/i);
  assert.equal(leadFormsOf({ forms: [FORM_STARTER(), { kind: 'screen', secs: [{ qs: [{ q: 'x?' }] }] }] }).length, 1);
});

test('answers are kept only for what was asked, and a needed one is missed', () => {
  const qs = formQs(formClean(FORM_STARTER()));
  const a = answersClean(qs, { goal: ' A 10k ', days: '4', place: 'On the moon', coach: 'yes', other: 'dropped' });
  assert.equal(a.goal, 'A 10k');
  assert.equal(a.coach, 'yes');
  assert.equal('place' in a, false, 'a choice not on the list is not kept');
  assert.equal('other' in a, false);
  assert.deepEqual(
    answersMissing(qs, {}).map(q => q.id),
    ['goal'],
  );
  assert.equal(answersMissing(qs, a).length, 0);
});

test('answers as a CSV: a row a lead, and nothing a spreadsheet would run', () => {
  const form = formClean(FORM_STARTER());
  const csv = answersCsv(
    [
      {
        name: 'Aoife Brennan',
        answeredAt: '2027-01-05T10:00:00Z',
        form,
        answers: { goal: '=HYPERLINK("x")', coach: 'yes' },
      },
      { name: 'Tom, G', answeredAt: '2027-01-06T10:00:00Z', form, answers: { goal: 'Run "far"' } },
      { name: 'Not yet', answeredAt: null, form, answers: {} },
      { name: 'Other form', answeredAt: '2027-01-06T10:00:00Z', form: { ...form, title: 'Another' }, answers: {} },
    ],
    'Application',
  ).split('\r\n');
  assert.equal(csv.length, 3, 'the heading and the two who answered this form');
  assert.match(csv[0], /^Name,Answered,/);
  assert.match(csv[1], /^Aoife Brennan,2027-01-05,"'=HYPERLINK\(""x""\)"/);
  assert.match(csv[1], /,Yes$/);
  assert.match(csv[2], /^"Tom, G",2027-01-06,"Run ""far"""/);
});

test('the words a lead agrees to have a version of at most 16 characters, and every refusal has words', () => {
  assert.match(LEAD_CONSENT.v, /^[a-z0-9-]{1,16}$/);
  assert.doesNotMatch(LEAD_CONSENT.v, /draft/);
  for (const k of ['book', 'enquire', 'form']) assert.match(LEAD_CONSENT[k]('Cillian'), /^I agree to Cillian keeping/);
  assert.match(LEAD_CONSENT.foot, /deleted at any time/);
  for (const k of ['off', 'not_found', 'no_consent', 'no_name', 'no_email', 'answers', 'taken', 'has_call'])
    assert.ok(LEAD_WHY[k], k);
});

test('the workspace kept in memory books, moves, cancels and marks a call as the database does', async () => {
  let now = NOW;
  const ws = salesLocal({
    me: 'me',
    now: () => now,
    settings: settings(),
    leads: [{ id: 'l1', first: 'Aoife', last: 'Brennan', stage: 'new', kind: 'new' }],
  });
  const home = (await ws.salesHome())[0],
    times = await ws.salesTimes(home.ws, 'intro', '2027-01-05', '2027-01-06');
  assert.ok(times.length > 10);
  const id = await ws.salesCallBook('l1', { type: 'intro', at: times[0] });
  assert.equal((await ws.salesLeads(home.ws))[0].kind, 'booked', 'booking moves them to the booked stage');
  await assert.rejects(ws.salesCallBook('l1', { type: 'intro', at: times[0] }), e => e.code === 'taken');
  assert.equal((await ws.salesTimes(home.ws, 'intro', '2027-01-05', '2027-01-06')).includes(times[0]), false);
  await ws.salesCallMove(id, times[4]);
  let calls = await ws.salesCalls(home.ws, '2027-01-01T00:00:00Z', '2027-02-01T00:00:00Z');
  assert.equal(calls.length, 1);
  assert.equal(new Date(calls[0].at).getTime(), new Date(times[4]).getTime());
  await assert.rejects(ws.salesCallOutcome(id, 'showed'), e => e.code === 'too_soon');
  now = new Date(times[4]).getTime() + 40 * 6e4;
  await ws.salesCallOutcome(id, 'no_show');
  const l = (await ws.salesLeads(home.ws))[0];
  assert.equal(l.kind, 'working', 'a no show goes back to being worked');
  assert.match(l.next.what, /missed the call/i);
  // a mis-tap taken back: booked again, unmarked, and the task to book another gone
  await ws.salesCallOutcome(id, '');
  let back = (await ws.salesLeads(home.ws))[0];
  assert.equal(back.kind, 'booked', 'taken back, they are booked again');
  assert.equal(!!back.noshow, false);
  assert.doesNotMatch((back.next && back.next.what) || '', /missed the call/i);
  await ws.salesCallOutcome(id, 'showed');
  assert.equal((await ws.salesLeads(home.ws))[0].kind, 'showed');
  await ws.salesCallOutcome(id, null);
  back = (await ws.salesLeads(home.ws))[0];
  assert.equal(back.kind, 'booked', 'and showed can be taken back too');
  await ws.salesCallOutcome(id, 'no_show');
  const one = await ws.salesLead('l1'),
    kinds = one.events.map(e => e.kind);
  for (const k of ['call', 'call_moved', 'call_went']) assert.ok(kinds.includes(k), k);
  for (const e of one.events.filter(x => x.kind.startsWith('call')))
    assert.ok(
      eventWords(e, { stages: home.stages, names: {}, me: 'me', tz: 'Europe/Dublin' }).head,
      e.kind + ' has words',
    );
  const id2 = await ws.salesCallBook('l1', { type: 'intro', at: '2027-01-08T10:00:00.000Z' });
  await ws.salesCallCancel(id2, 'They asked');
  calls = await ws.salesCalls(home.ws, '2027-01-01T00:00:00Z', '2027-02-01T00:00:00Z');
  assert.ok(calls.find(c => c.id === id2).cancelledAt);
  const sent = await ws.salesFormSend('l1', FORM_STARTER());
  assert.match(sent.key, /^sample/, 'the stand-in gives a key that opens nothing');
  assert.equal((await ws.salesForms(home.ws, 'l1')).length, 1);
  await assert.rejects(ws.salesFormSend('l1', { kind: 'screen', secs: [{ qs: [{ q: 'x?' }] }] }), e =>
    ['no_screening', 'bad_form'].includes(e.code),
  );
});

test('the hours of one day in words, and none on a day off or a weekday with no hours', () => {
  const set = {
    calls: {
      week: {
        2: [
          ['09:00', '12:00'],
          ['18:00', '21:00'],
        ],
      },
      off: ['2026-12-29'],
    },
  };
  assert.equal(dayHours(set, '2026-12-22'), '09:00 to 12:00 and 18:00 to 21:00');
  assert.equal(dayHours(set, '2026-12-23'), '');
  assert.equal(dayHours(set, '2026-12-29'), '');
  assert.equal(dayHours({}, '2026-12-22'), '');
});
