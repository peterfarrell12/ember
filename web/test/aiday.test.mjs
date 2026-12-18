// The Ember AI page's agents, the rules: the day's jobs and their order, the drafts kept and dropped, "Draft the
// lot" said before it runs, "Since you were last here", the week's figures and what moved, the numbers a read
// may use, the month plan, and a transcript made ready to send.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  jobKind,
  dayJobs,
  keepDrafts,
  lotPlan,
  sinceLine,
  jobsLine,
  figRows,
  readNums,
  allNought,
  figsLine,
  movedMost,
  monthPlanClean,
  monthPlanSteps,
  monthPlanLast,
  callReady,
  scrubNames,
  numbersReadCheck,
  DRAFT_MAX,
  LOT_MAX,
  AIDAY_WORDS,
} from '../src/app/aiday.js';
import { BIZ_FIGS } from '../src/app/bizkpi.js';

const rows = [
  { id: 'flag:c1', what: 'Engagement is slipping', c: { name: 'Aoife Byrne' } },
  { id: 'msg:c2', what: '2 unread messages', c: { name: 'Brian Kelly' } },
  { id: 'sl:l1:N:2026-12-18', what: 'New lead to answer', name: 'Ciara D.' },
  { id: 'ck:k1', what: 'Weekly check-in', c: { name: 'Dara Walsh' } },
  { id: 'sl:l2:owed:Eve', what: 'A payment is late', name: 'Eve' },
  { id: 'ck:k1', what: 'twice', c: { name: 'Dara Walsh' } },
];

test('a job is known by its To do row', () => {
  assert.equal(jobKind('ck:123'), 'ck');
  assert.equal(jobKind('msg:abc'), 'msg');
  assert.equal(jobKind('sl:l1:N:2026-12-18'), 'lead');
  assert.equal(jobKind('sl:l1:F:2026-12-18'), 'lead');
  assert.equal(jobKind('sl:l1:owed:Eve'), 'other', 'money owed is a job with nothing to draft');
  assert.equal(jobKind('step:2026-12:0'), 'step');
  assert.equal(jobKind('late:c1:2026-12-14'), 'other');
});

test('the day is worked check-ins first, then messages, then leads; each job once', () => {
  const jobs = dayJobs(rows, {
    drafts: [{ id: 'msg:c2', t: 'Hi', at: 1 }],
    steps: [{ id: 'step:2026-12:0', what: 'Block 15 minutes at 6pm' }],
  });
  assert.deepEqual(
    jobs.map(j => j.k),
    ['ck', 'msg', 'lead', 'step', 'other', 'other'],
  );
  assert.equal(jobs.filter(j => j.id === 'ck:k1').length, 1);
  assert.equal(jobs[0].name, 'Dara Walsh');
  assert.ok(jobs[1].draft, 'a draft rides on its job');
  assert.equal(jobs[3].name, 'You');
  assert.equal(
    jobsLine(jobs),
    '1 check-in to answer, 1 message to answer, 1 lead to get back to, 1 step from your month plan and 2 other things.',
  );
  assert.equal(jobsLine([]), 'Nothing is waiting for you.');
});

test('a draft goes when its job has, after 14 days, and past the newest 30', () => {
  const now = Date.UTC(2026, 11, 18);
  const ds = [
    { id: 'ck:k1', at: now - 864e5 },
    { id: 'ck:gone', at: now - 864e5 },
    { id: 'msg:c2', at: now - 15 * 864e5 },
  ];
  assert.deepEqual(
    keepDrafts(ds, ['ck:k1', 'msg:c2'], now).map(d => d.id),
    ['ck:k1'],
  );
  assert.equal(keepDrafts(ds, null, now).length, 2, 'null keeps every job, still not past 14 days');
  const many = Array.from({ length: 40 }, (_, i) => ({ id: 'msg:' + i, at: now - i }));
  const kept = keepDrafts(many, null, now);
  assert.equal(kept.length, DRAFT_MAX);
  assert.equal(kept[0].id, 'msg:0', 'the newest first');
});

test('Draft the lot says how many and what it uses before it runs', () => {
  const jobs = dayJobs(rows);
  const p = lotPlan(jobs, 42);
  assert.equal(p.n, 3);
  assert.match(p.words, /3 drafts/);
  assert.match(p.words, /3 of the 42 left today/);
  assert.match(p.words, /Nothing is sent/);
  assert.equal(lotPlan(jobs, 1).n, 1);
  assert.match(lotPlan(jobs, 1).words, /2 more can be drafted one at a time/);
  assert.equal(lotPlan(jobs, 0).n, 0);
  assert.match(lotPlan(jobs, 0).words, /Nothing is left/);
  const lots = dayJobs(Array.from({ length: 20 }, (_, i) => ({ id: 'msg:' + i, what: 'x' })));
  assert.equal(lotPlan(lots, 100).n, LOT_MAX, 'never more than ten at one press');
  assert.equal(lotPlan(lots, null).n, LOT_MAX);
  assert.equal(lotPlan(dayJobs([{ id: 'flag:c', what: 'x' }]), 10).n, 0);
});

test('Since you were last here counts only what is new, and nothing on a first visit', () => {
  const jobs = dayJobs(rows);
  assert.equal(sinceLine(undefined, jobs), '');
  assert.equal(
    sinceLine(
      jobs.map(j => j.id),
      jobs,
    ),
    '',
  );
  assert.equal(
    sinceLine(['flag:c1', 'sl:l2:owed:Eve'], jobs),
    'Since you were last here: 1 check-in came in, 1 client wrote and 1 lead needs you.',
  );
});

/* a model as Command's bkModel gives it */
const fig = k => BIZ_FIGS.find(f => f.k === k);
const model = (o = {}) => ({
  figs: ['leads', 'show', 'calls'].map(fig).filter(Boolean),
  v: { leads: { v: 15 }, show: { v: 0.75, n: 3, of: 4 }, calls: { v: 6 } },
  was: { leads: { v: 12 }, show: { v: 0.5, n: 1, of: 2 }, calls: { v: 6 } },
  tgt: { leads: 20 },
  g: { leads: 'low' },
  set: { cur: 'EUR' },
  ...o,
});

test('the week as figures, the numbers a read may use, and what moved', () => {
  const m = model(),
    rows = figRows(m);
  const leads = rows.find(r => r.k === 'leads');
  assert.equal(leads.now, '15');
  assert.equal(leads.was, '12');
  assert.equal(leads.tgt, '20');
  assert.equal(leads.grade, 'Behind');
  const show = rows.find(r => r.k === 'show');
  assert.ok(show.few, 'a rate with fewer than five behind it is too few');
  assert.equal(show.now, '3 of 4');
  const line = figsLine(rows);
  assert.match(line, /Leads in: 15, the period before 12, target 20 \(Behind\)/);
  assert.match(line, /too few for a rate/);
  const nums = readNums(m);
  for (const n of [15, 12, 20, 75, 3, 4, 6]) assert.ok(nums.includes(n), 'may use ' + n);
  const mv = movedMost(m);
  assert.deepEqual(
    mv.map(x => x.k),
    ['leads'],
    'a rate with too few is not compared, and nothing that held still',
  );
  assert.equal(mv[0].words, 'Leads in up, 12 to 15');
  // a read checked against those numbers: an invented figure goes
  const got = numbersReadCheck(
    { reasons: ['Leads rose by 3 to 15.', 'You likely had 97 visits.'], ask: 'What changed?' },
    nums,
  );
  assert.equal(got.reasons.length, 1);
  assert.equal(got.left, 1);
});

test('a week of noughts, targets or not, has nothing for Ember AI to read', () => {
  assert.equal(allNought(model()), false);
  const z = { leads: { v: 0 }, show: { v: 0, n: 0, of: 0 }, calls: { v: 0 } };
  assert.equal(allNought(model({ v: z, was: z })), true, 'a brand-new coach: every figure nought, a target set');
  assert.equal(allNought(model({ v: z, was: { leads: { v: 2 } } })), false, 'last time counted something');
  assert.equal(allNought(model({ v: {}, was: {} })), true);
});

test('a month plan keeps three changes, and its open steps join the day for that month and the next', () => {
  assert.equal(monthPlanClean(null), null);
  assert.equal(monthPlanClean({ month: 'December', items: [{ change: 'x' }] }), null);
  const plan = monthPlanClean({
    month: '2026-12',
    at: 1,
    items: [
      { change: 'Answer the same day', step: 'Block 15 minutes at 6pm', done: true },
      { change: 'Book more calls', step: 'Booking link in bio' },
      { change: '', step: 'empty change is dropped' },
      { change: 'Follow up', step: 'Message three people' },
      { change: 'A fourth', step: 'never kept' },
    ],
  });
  assert.equal(plan.items.length, 3);
  assert.deepEqual(
    monthPlanSteps(plan, '2026-12-18').map(s => s.id),
    ['step:2026-12:1', 'step:2026-12:2'],
  );
  assert.equal(monthPlanSteps(plan, '2027-01-04').length, 2, 'a plan made late in a month runs into the next');
  assert.equal(monthPlanSteps(plan, '2027-02-01').length, 0);
  assert.match(monthPlanLast(plan), /Answer the same day \(first step done\)/);
  assert.match(monthPlanLast(plan), /Book more calls \(first step not done\)/);
});

test('a call is made ready on the device: names, emails and numbers out, too little said', () => {
  const text =
    'Coach: Hi Aoife, thanks for booking. Aoife: My email is aoife.b@mail.ie and my number is 087 123 4567. '.repeat(3);
  const r = callReady(text, 'Aoife, Brian;x', scrubNames);
  assert.deepEqual(r.names, ['Aoife', 'Brian']);
  assert.doesNotMatch(r.t, /Aoife|aoife|087/);
  assert.match(r.t, /\[name\]/);
  assert.match(r.t, /\[email\]/);
  assert.match(r.t, /\[number\]/);
  assert.equal(r.short, false);
  assert.equal(callReady('Hello there', '', scrubNames).short, true);
});

test('every sentence a client reads about it says the coach sends every word', () => {
  assert.match(AIDAY_WORDS.clientLine, /never steps, sleep or recovery from a watch/);
  assert.match(AIDAY_WORDS.clientLine, /reads and sends every word themselves/);
  for (const w of Object.values(AIDAY_WORDS)) assert.doesNotMatch(w, /Claude|Anthropic/);
});
