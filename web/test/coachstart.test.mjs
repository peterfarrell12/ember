// The rules of a coach's first run (coachstart.js) and the check on the set-up Ember AI drafts (coach-setup.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  coachFurthest,
  suggestTier,
  aboutClean,
  readAbout,
  inviteMessage,
  setupItems,
  firstFortnight,
  slotPattern,
  slugOk,
  slugFrom,
  leadSources,
  qrSvg,
} from '../src/app/coachstart.js';
import { coachSetupCheck } from '../src/app/coachsetup.js';

test('the furthest step only moves forward', () => {
  assert.equal(coachFurthest('', 'coach_about'), 'coach_about');
  assert.equal(coachFurthest('coach_week', 'coach_about'), 'coach_week');
  assert.equal(coachFurthest('coach_week', 'nonsense'), 'coach_week');
});

test('a plan is suggested from how many clients a coach has', () => {
  assert.equal(suggestTier('few'), 'starter');
  assert.equal(suggestTier('some'), 'pro');
  assert.equal(suggestTier('many'), 'unlimited');
  assert.equal(suggestTier('x'), '');
});

test('what a coach says about themselves is kept only where it fits', () => {
  assert.deepEqual(aboutClean({ desc: ' hi ', size: 'lots', from: 'kahunas', wd: 9, tm: '25:00' }), {
    desc: 'hi',
    from: 'kahunas',
  });
  assert.deepEqual(aboutClean({ desc: 'x', size: 'few', wd: 6, tm: '19:30' }), {
    desc: 'x',
    size: 'few',
    wd: 6,
    tm: '19:30',
  });
});

test('their own words are read only for what they say plainly', () => {
  assert.deepEqual(readAbout('About 12 clients on Trainerize, check-ins on Sunday evenings.'), {
    from: 'trainerize',
    size: 'some',
    wd: 6,
    tm: '18:00',
  });
  assert.deepEqual(readAbout('Friday check-ins at 7pm, 60 online clients, all in Google Sheets'), {
    from: 'sheet',
    size: 'many',
    wd: 4,
    tm: '19:00',
  });
  assert.deepEqual(readAbout('Just starting out'), { size: 'none' });
  assert.deepEqual(readAbout('I love Mondays'), {}, 'a day alone is not a check-in day');
});

test('the invitation message reads well with and without a name', () => {
  assert.equal(
    inviteMessage('Bee Kelly', 'Ann', 'https://x/#coach=AB'),
    'Hi Bee, here is your link to join me on Ember Train. It is free for you: sign up, choose what you share with me, and we are set. Ann\nhttps://x/#coach=AB',
  );
  assert.match(inviteMessage('', '', 'L'), /^Here is your link/);
});

test('Get set up: bringing clients over comes first for a coach moving apps, and the plan only where plans are on', () => {
  const a = setupItems({ samples: true, from: 'kahunas', plansOn: true });
  assert.deepEqual(
    a.map(x => x.k),
    ['tour', 'plan', 'bring', 'page', 'prog', 'app'],
  );
  // the tour leads the list, says how far it has got, and is done when every chapter is
  assert.equal(a[0].act, 'tuOpen');
  assert.equal(a[0].done, false);
  const part = setupItems({ tour: { done: 2, n: 4, all: false } })[0];
  assert.match(part.s, /^2 of 4 chapters done/);
  assert.equal(setupItems({ tour: { done: 4, n: 4, all: true } })[0].done, true);
  const b = setupItems({ samples: false, from: 'none', plansOn: false, invited: 1, page: { about: 'a', photo: 'p' } });
  assert.deepEqual(
    b.map(x => [x.k, x.done]),
    [
      ['tour', false],
      ['invite', true],
      ['page', true],
      ['prog', false],
      ['app', false],
    ],
  );
});

test('a new client’s first fortnight: the welcome on day one, the first check-in on its day after they join', () => {
  // joining on a Thursday (3), check-ins on Friday (4): the day after, as the check-in clock does it; joining on
  // the check-in day itself is a week later
  const f = firstFortnight({ joinWd: 3, msg: true, consult: true, ck: true, ckWd: 4, ckTm: '18:00' });
  assert.deepEqual(
    f.map(x => [x.d, x.k]),
    [
      [0, 'msg'],
      [0, 'form'],
      [1, 'ck'],
      [8, 'ck'],
    ],
  );
  assert.deepEqual(
    firstFortnight({ joinWd: 4, ck: true, ckWd: 4 }).map(x => x.d),
    [7],
  );
  const g = firstFortnight({ joinWd: 0, pkg: 'Start', pkgWhen: 'mon', ck: true, ckWd: 6, autoStart: true });
  assert.deepEqual(
    g.map(x => [x.d, x.k]),
    [
      [3, 'photo'],
      [6, 'ck'],
      [7, 'pkg'],
      [13, 'ck'],
    ],
  );
});

test('times for calls from a weekly pattern', () => {
  // 2026-12-03 is a Thursday; Tuesdays and Thursdays, an hour of 30-minute calls, for one week
  const s = slotPattern({ days: [1, 3], from: '18:00', to: '19:00', mins: 30, weeks: 1 }, '2026-12-03');
  assert.deepEqual(
    s.map(x => x.date + ' ' + x.time),
    ['2026-12-08 18:00', '2026-12-08 18:30', '2026-12-10 18:00', '2026-12-10 18:30'],
  );
  assert.deepEqual(slotPattern({ days: [1], from: '18:00', to: '18:10', mins: 30 }, '2026-12-03'), []);
  assert.deepEqual(slotPattern({ days: [], from: '18:00', to: '20:00', mins: 30 }, '2026-12-03'), []);
});

test('a page address', () => {
  assert.equal(slugFrom('Seán Ó Briain'), 'sean-o-briain');
  assert.equal(slugOk('sean-o-briain'), true);
  assert.equal(slugOk('app'), false, 'reserved');
  assert.equal(slugOk('ab'), false, 'too short');
});

test('where leads came from', () => {
  assert.equal(
    leadSources([{ src: 'story' }, { src: 'story' }, { src: 'qr' }, { src: 'spam' }, {}]),
    '2 from your story, 1 from the QR code',
  );
});

test('a QR code is drawn on the device', async () => {
  const svg = await qrSvg('https://embertrain.com/ann', 100);
  assert.match(svg, /^<svg class="qr"[^>]*width="100"/);
  assert.match(svg, /<path d="M\d/);
});

test('the set-up check keeps what fits and drops promises, file questions and bad times', () => {
  const got = coachSetupCheck({
    page: { about: 'I coach parents.\u0007', offers: 'Online', how: '' },
    welcome: 'Welcome aboard.',
    hours: 'Weekdays\nonly',
    ck: { wd: 6, tm: '7pm' },
    consult: { title: 'Start', qs: [{ t: 'Your goal?', k: 'long' }] },
    checkin: { title: 'Week', qs: [{ t: 'Upload', k: 'file' }] },
    pkg: {
      title: 'First month',
      lessons: [
        {
          t: 'Protein',
          nt: 'Protein keeps you full and protects muscle. Start each meal with it.',
          key: 'Protein first',
        },
        { t: 'Detox', nt: 'This detox is guaranteed to work for everyone who follows it every day.', key: '' },
      ],
      habits: ['Drink water', 'Drink water', 'x'],
    },
    captions: ['Short', 'I coach on Ember Train now and spaces are open.', 'Lose 5 kg in a week, guaranteed!'],
    size: 'some',
    from: 'myspace',
  });
  assert.equal(got.page.about, 'I coach parents.');
  assert.equal(got.hours, 'Weekdays only');
  assert.equal(got.ck, null);
  assert.ok(got.consult && got.consult.qs.length === 1);
  assert.equal(got.checkin, null);
  assert.deepEqual(
    got.pkg.lessons.map(l => l.t),
    ['Protein'],
  );
  assert.deepEqual(got.pkg.habits, ['Drink water']);
  assert.deepEqual(got.captions, ['I coach on Ember Train now and spaces are open.']);
  assert.equal(got.size, 'some');
  assert.equal(got.from, '');
  assert.equal(coachSetupCheck({}), null);
  assert.equal(coachSetupCheck('x'), null);
});

test('a coach who coaches food and not training is asked for a recipe, not a programme', async () => {
  const { nutritionOnly } = await import('../src/app/coachstart.js');
  assert.equal(nutritionOnly('I am a nutrition coach for busy mums. Meal plans and macros.'), true);
  assert.equal(nutritionOnly('Online strength and nutrition coach, 3 gym sessions a week'), false);
  assert.equal(nutritionOnly('I coach runners'), false);
  assert.deepEqual(
    setupItems({ samples: false, from: 'none', nutOnly: true, recipes: 1 }).map(x => [x.k, x.done]),
    [
      ['tour', false],
      ['invite', false],
      ['page', false],
      ['food', true],
      ['app', false],
    ],
  );
});

test('the way to a first yes is on the list once Sales is there, and a term once there is a client', () => {
  const keys = s => setupItems({ from: 'none', plansOn: false, ...s }).map(x => x.k);
  assert.ok(!keys({}).includes('calls'));
  const k = keys({ sales: { calls: false, leads: 0 }, terms: 0 });
  assert.ok(k.includes('calls') && k.includes('lead'));
  assert.ok(!k.includes('term'), 'nobody to have one yet');
  const all = setupItems({ from: 'none', sales: { calls: true, leads: 2 }, terms: 0, clients: 1 });
  assert.deepEqual(
    all.filter(x => ['calls', 'lead', 'term'].includes(x.k)).map(x => x.done),
    [true, true, false],
  );
  const page = p => setupItems({ page: { about: 'a', photo: 'p', ...p } }).find(x => x.k === 'page').done;
  assert.deepEqual([page({}), page({ state: 'draft' }), page({ state: 'published' })], [true, false, true]);
});

test('when they reply is read from their own words', () => {
  assert.equal(
    readAbout('8 clients, check-ins on Sunday, I reply within a day on weekdays.').hours,
    'I reply within a day on weekdays.',
  );
  assert.equal(readAbout('I coach busy parents.').hours, undefined);
});
