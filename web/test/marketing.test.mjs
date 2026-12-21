// Marketing's home: the rules in src/app/marketing.js. The rows here are the ones supabase/tests/marketing.sql
// lands in the database (a lead through ?s=bio, one through utm words only, one from the plain address, two
// added by hand of whom one became a client with a typed payment), so both tests hold the same cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MKT_VIEWS,
  mktView,
  mktPeriod,
  mktRate,
  srcRowName,
  srcRowNote,
  srcRowOpen,
  mktSourcesLine,
  mktFigures,
  mkLive,
  mkNext,
  mktAdminChecks,
  mktAdminCounts,
  sampleMarketing,
  mktSourcesCsv,
  MKT_NOT_OPEN,
  MKT_GROW,
  mktChip,
  mktPageState,
  mktPath,
  mktPathLine,
  mktStart,
  mktToday,
  mktTip,
  mktWays,
  bookingFromText,
} from '../src/app/marketing.js';
import { pageDraftCheck, pageRewriteCheck } from '../src/app/pagedraft.js';

const name = k =>
  ({ ig: 'Instagram', tt: 'TikTok', ref: 'A referral', page: 'Your page', qr: 'Your QR code' })[k] || '';
// what mkt_sources answers for the owner after the database test's five people
const RES = {
  role: 'owner',
  rows: [
    { kind: 'hand', src: 'ref', leads: 2, booked: 0, showed: 0, won: 1, collected: 300 },
    {
      kind: 'link',
      code: 'bio',
      src: 'ig',
      label: 'Instagram bio',
      visits: 7,
      leads: 1,
      booked: 0,
      showed: 0,
      won: 0,
      collected: 0,
    },
    { kind: 'page', src: 'page', visits: 3, leads: 1, booked: 0, showed: 0, won: 0, collected: 0 },
    { kind: 'nolink', src: 'tt', leads: 1, booked: 0, showed: 0, won: 0, collected: 0 },
    {
      kind: 'link',
      code: 'story',
      src: 'story',
      label: 'A story',
      visits: 0,
      leads: 0,
      booked: 0,
      showed: 0,
      won: 0,
      collected: 0,
    },
  ],
  total: { visits: 10, leads: 5, booked: 0, showed: 0, won: 1, collected: 300 },
};

test('the chips, and where an older choice lands', () => {
  assert.deepEqual(
    MKT_VIEWS.map(v => v[1]),
    ['Home', 'Your page', 'Capture', 'Grow'],
  );
  assert.deepEqual(
    MKT_GROW.map(v => v[0]),
    ['content', 'mail'],
  );
  assert.equal(mktView('', true), 'home');
  assert.equal(mktView('page', true), 'page');
  assert.equal(mktView('mail', true), 'mail');
  // older ways in still land: Links and sources is inside Capture, Grow opens the content plan
  assert.equal(mktView('links', true), 'capture');
  assert.equal(mktView('grow', true), 'content');
  assert.equal(mktChip('mail'), 'grow');
  assert.equal(mktChip('content'), 'grow');
  assert.equal(mktChip('links'), 'capture');
  assert.equal(mktView('mail', false), 'home');
  assert.equal(mktView('anything', true), 'home');
});

test('a period is two dates, both counted', () => {
  assert.deepEqual(mktPeriod('7', '2026-12-16'), {
    k: '7',
    from: '2026-12-10',
    to: '2026-12-16',
    words: 'the last 7 days',
  });
  assert.equal(mktPeriod('30', '2026-12-16').from, '2026-11-17');
  assert.equal(mktPeriod('90', '2026-12-16').from, '2026-09-18');
  assert.deepEqual(mktPeriod('m', '2026-12-16'), { k: 'm', from: '2026-12-01', to: '2026-12-16', words: 'this month' });
  assert.deepEqual(mktPeriod('pm', '2027-01-03'), {
    k: 'pm',
    from: '2026-12-01',
    to: '2026-12-31',
    words: 'last month',
  });
  assert.equal(mktPeriod('nonsense', '2026-12-16').k, '30');
});

test('a rate needs five behind it, and a row with no visits never has one', () => {
  assert.equal(mktRate(1, 4), null);
  assert.equal(mktRate(1, 5), 20);
  assert.equal(mktRate(1, 7), 14);
  assert.equal(mktRate(3, undefined), null);
  assert.equal(mktRate(3, 0), null);
});

test('each row is named for how its people got there', () => {
  const [hand, bio, page, tt] = RES.rows;
  assert.equal(srcRowName(bio, name), 'Instagram bio');
  assert.equal(srcRowNote(bio, name), 'Instagram · ?s=bio');
  assert.equal(srcRowName(page, name), 'Your page, the plain address');
  assert.equal(srcRowName(tt, name), 'TikTok');
  assert.equal(srcRowNote(tt, name), 'No link: the source came with them');
  assert.equal(srcRowName(hand, name), 'A referral');
  assert.equal(srcRowNote(hand, name), 'Added by hand');
  assert.equal(
    srcRowName({ kind: 'hand', src: 'other', leads: 1, booked: 0, showed: 0, won: 0 }, name),
    'No source given',
  );
  assert.equal(
    srcRowName({ kind: 'gone', code: 'old', src: 'other', leads: 0, booked: 0, showed: 0, won: 0 }, name),
    '?s=old',
  );
  assert.match(srcRowNote({ ...bio, gone: true }, name), /Retired$/);
  assert.equal(
    srcRowName({ kind: 'page', src: 'book', leads: 1, booked: 1, showed: 0, won: 0 }, name),
    'Your booking page',
  );
});

test('a row opens Sales on the same people for the same dates; a row with nobody opens nothing', () => {
  const p = { from: '2026-12-10', to: '2026-12-16' };
  const [hand, bio, , tt, story] = RES.rows;
  assert.deepEqual(srcRowOpen(bio, p), { link: 'bio', ...p });
  assert.deepEqual(srcRowOpen(tt, p), { src: 'tt', ...p });
  assert.deepEqual(srcRowOpen(hand, p), { src: 'ref', ...p });
  assert.equal(srcRowOpen(story, p), null);
  assert.equal(srcRowOpen({ kind: 'gone', code: 'x', src: 'other', leads: 0, booked: 0, showed: 0, won: 0 }, p), null);
});

test('the line in words is made by counting, and says nothing about nothing', () => {
  assert.equal(
    mktSourcesLine(RES, name),
    'Most enquiries came through a referral (added by hand): 2 of 5. Your new client came through a referral (added by hand).',
  );
  assert.equal(mktSourcesLine({ rows: [RES.rows[4]], total: {} }, name), '');
  assert.equal(
    mktSourcesLine({ rows: [RES.rows[1]], total: {} }, name),
    'Your one enquiry came through your link “Instagram bio”.',
  );
  const tie = [
    { ...RES.rows[1], leads: 2 },
    { ...RES.rows[3], leads: 2 },
  ];
  assert.match(
    mktSourcesLine({ rows: tie, total: {} }, name),
    /^4 enquiries, with no one source ahead: your link “Instagram bio” and TikTok brought two each\.$/,
  );
  const two = [
    { ...RES.rows[1], leads: 3, won: 2 },
    { ...RES.rows[0], leads: 1, won: 1 },
  ];
  assert.match(
    mktSourcesLine({ rows: two, total: {} }, name),
    /Your three new clients came through your link “Instagram bio” \(2\), a referral \(added by hand\) \(1\)\.$/,
  );
});

test('the four figures: only what was counted, and never four noughts', () => {
  assert.deepEqual(
    mktFigures(RES).map(f => [f.k, f.n]),
    [
      ['visits', 10],
      ['leads', 5],
      ['booked', 0],
      ['won', 1],
    ],
  );
  // a setter is given no visits, so none is drawn
  assert.deepEqual(
    mktFigures({ total: { leads: 2, booked: 1, showed: 0, won: 0 } }).map(f => f.k),
    ['leads', 'booked', 'won'],
  );
  assert.deepEqual(mktFigures({ total: { visits: 0, leads: 0, booked: 0, showed: 0, won: 0 } }), []);
  assert.deepEqual(mktFigures(null), []);
});

test('the coach’s strip: a word each, "Not open yet" for what waits on Ember, and never a setting’s name', () => {
  const off = mkLive({ page: 'waiting', form: 'waiting', booking: 'waiting', email: 'waiting' });
  assert.deepEqual(
    off.map(r => r.t),
    ['Your page', 'Enquiry form', 'Booking', 'Email'],
  );
  assert.ok(off.every(r => /Not open yet$/.test(r.w) && r.tone === 'wait'));
  const on = mkLive({ page: 'live', form: 'waiting', booking: 'waiting', email: 'waiting' });
  assert.equal(on.filter(r => !/Not open yet/.test(r.w)).length, 1);
  assert.equal(on[0].w, 'Live');
  assert.deepEqual(
    mkLive(null).map(r => r.w),
    ['Not set up', 'Not set up', 'Not set up', 'Not set up'],
  );
  assert.equal(
    mkLive({ page: 'draft', form: 'draft', booking: 'closed', email: 'paused' })[2].w,
    'Set up · Switched off',
  );
  assert.equal(mkLive({ page: 'made-up' })[0].st, 'none');
  const said = JSON.stringify([off, on, MKT_NOT_OPEN]);
  for (const word of [
    'pages_public',
    'sales_public',
    'email_marketing',
    'PAGE_KEY',
    'admin',
    'Peter',
    'Cillian',
    'solicitor',
  ])
    assert.ok(!said.includes(word), word);
});

test('next steps: three at most, the first thing first', () => {
  assert.deepEqual(
    mkNext({ live: null, rows: [], mail: true, contacts: 0 }).map(n => n.k),
    ['page', 'contact'],
  );
  assert.deepEqual(
    mkNext({
      live: { page: 'draft', booking: 'none', email: 'none' },
      rows: [],
      waiting: 4,
      mail: true,
      contacts: 0,
    }).map(n => n.k),
    ['publish', 'answer', 'booking'],
  );
  const links = [
    { kind: 'link', code: 'bio', src: 'ig', label: 'Bio', visits: 0, leads: 0, booked: 0, showed: 0, won: 0 },
  ];
  assert.deepEqual(
    mkNext({ live: { page: 'live', booking: 'live', email: 'live' }, rows: links, mail: true, contacts: 3 }).map(
      n => n.k,
    ),
    ['share'],
  );
  assert.deepEqual(
    mkNext({
      live: { page: 'live', booking: 'live', email: 'live' },
      rows: RES.rows,
      waiting: 2,
      mail: true,
      contacts: 3,
    }),
    [],
  );
  assert.ok(!JSON.stringify(mkNext({ live: null, rows: [], mail: true, contacts: 0 })).match(/€|plan|upgrade/i));
});

test('the admin’s list: every lock off reads off, one switch flips one row, and no key is ever in it', () => {
  const v = { form: 'enquiry-1', take: 'download-1', ask: 'result-ask-1', news: 'client-news-1', lead: 'draft-1' };
  const off = mktAdminChecks(
    { pages: false, email: false, marketing: false, confirm: true, sales: false },
    { worker: false, project: false, match: false },
    v,
  );
  const by = k => off.find(c => c.k === k);
  for (const k of ['pages', 'key', 'email', 'marketing', 'sales']) assert.equal(by(k).ok, false, k);
  assert.equal(by('confirm').ok, true);
  assert.equal(by('w-lead').ok, false);
  assert.equal(by('w-form').ok, null);
  assert.match(by('w-form').line, /^Version enquiry-1\./);
  assert.ok(off.every(c => c.stops && c.who));
  const on = mktAdminChecks(
    { pages: true, email: false, marketing: false, confirm: true, sales: false },
    { worker: false, project: false, match: false },
    v,
  );
  assert.deepEqual(
    on.filter((c, i) => c.ok !== off[i].ok).map(c => c.k),
    ['pages'],
  );
  // the key: both halves and that they match, as yes or no; unknown when the site could not be asked
  const k = keys => mktAdminChecks({}, keys, v).find(c => c.k === 'key');
  assert.equal(k({ worker: true, project: true, match: true }).ok, true);
  assert.equal(k({ worker: true, project: false, match: false }).ok, false);
  assert.match(k({ worker: true, project: true, match: false }).line, /not the same/);
  assert.equal(k({ worker: null, project: null, match: null }).ok, null);
  assert.equal(k(null).ok, null);
  assert.equal(
    mktAdminCounts({ published: 1, booking: 0, senders: 2 }),
    '1 coach has published a page, 0 have opened booking and 2 have a confirmed email sender.',
  );
});

test('the sample adds up and says it is one', () => {
  const s = sampleMarketing('2026-12-16');
  assert.equal(s.sample, true);
  for (const k of ['visits', 'leads', 'booked', 'showed', 'won', 'collected'])
    assert.equal(
      s.total[k],
      s.rows.reduce((n, r) => n + (r[k] || 0), 0),
      k,
    );
  assert.ok(s.rows.every(r => r.booked <= r.leads && r.won <= r.leads));
});

test('the export names sources, never a person, shows money only where asked, and keeps a formula as text', () => {
  const csv = mktSourcesCsv(RES, name, false);
  assert.equal(csv.split('\n')[0], 'Source,How,Visits,Enquiries,Calls booked,Calls showed,New clients');
  assert.equal(csv.split('\n')[1], 'A referral,Added by hand,,2,0,0,1');
  assert.ok(!csv.includes('300'));
  assert.match(mktSourcesCsv(RES, name, true).split('\n')[1], /,300$/);
  const bad = {
    rows: [
      {
        kind: 'link',
        code: 'x',
        src: 'ig',
        label: '=HYPERLINK("http://x")',
        visits: 1,
        leads: 0,
        booked: 0,
        showed: 0,
        won: 0,
      },
    ],
  };
  assert.match(mktSourcesCsv(bad, name, false).split('\n')[1], /^"'=HYPERLINK/);
});

test('a ready-made group is a choice kept with the group, and an unknown word is dropped', async () => {
  const { audClean, mkAudWords, groupWords, AUD_READY } = await import('../src/app/campaigns.js');
  assert.deepEqual(
    AUD_READY.map(r => r[0]),
    ['notnow', 'nobook', 'quiet', 'past'],
  );
  assert.equal(audClean({ ready: 'notnow' }).ready, 'notnow');
  assert.equal('ready' in audClean({ ready: 'everyone-please' }), false);
  assert.equal('ready' in audClean({ who: 'lead' }), false);
  assert.match(mkAudWords({ ready: 'quiet' }), /^Went quiet/);
  assert.match(mkAudWords({ ready: 'past', tags: ['vip'] }), /^Past clients.*tagged vip/);
  assert.equal(groupWords({ ready: 'nobook' }), 'people who enquired but never booked a call');
});

test('a Sales filter becomes a group only from what a group can hold', async () => {
  const { filterAud } = await import('../src/app/sales.js');
  assert.equal(filterAud({}), null);
  assert.equal(filterAud({ who: 'u1', from: '2026-12-01', link: 'bio' }), null);
  assert.equal(filterAud({ src: 'none' }), null);
  assert.deepEqual(filterAud({ stage: 'nurture', src: 'ig', tag: 'vip' }), {
    who: 'lead',
    stages: ['nurture'],
    src: ['ig'],
    tags: ['vip'],
  });
});

test('a referral link carries a token and never a name; the count is words, and nought is nothing', async () => {
  const { referLink, referCount, referState, REFER_WORDS } = await import('../src/app/refer.js');
  const t = 'r0123456789abcdef0123';
  assert.equal(referLink('dara', t), 'https://embertrain.com/dara?by=' + t);
  assert.equal(referLink('dara', 'Ciara'), '');
  assert.equal(referLink('', t), '');
  assert.equal(referCount(0), '');
  assert.equal(referCount(1), '1 person has got in touch through your link');
  assert.equal(referCount(3), '3 people have got in touch through your link');
  assert.equal(referState(null), null);
  assert.equal(referState({ coach: 'Mara' }), null);
  assert.deepEqual(referState({ slug: 'dara', coach: 'Mara', line: 'Thanks', on: true, token: t, n: 2 }), {
    slug: 'dara',
    coach: 'Mara',
    line: 'Thanks',
    on: true,
    token: t,
    n: 2,
  });
  // a token that is not one is no link, whatever "on" says
  assert.equal(referState({ slug: 'dara', on: true, token: 'x' }).on, false);
  // the words promise nothing and name no reward of Ember's
  const all = Object.values(REFER_WORDS)
    .map(w => (typeof w === 'function' ? w('Mara') : w))
    .join(' ');
  assert.doesNotMatch(all, /\b(earn|free month|discount|commission|€|\$)\b/i);
});

test('the referral link is built switched off', async () => {
  const { FEATURES } = await import('../src/app/features.js');
  assert.equal(FEATURES.referLink, false);
});

// ---------- follow-up sets (round 2, B2) ----------
test('a follow-up set: three of them, starters that cannot be sent as they are, and why one will not switch on', async () => {
  const {
    SETS,
    SET_STARTERS,
    SET_MAX,
    setPromptLeft,
    setOnWhy,
    setEmailState,
    setGapWords,
    setWhenWords,
    setLine,
    runLine,
    setLeadLine,
  } = await import('../src/app/sets.js');
  const { campaignChecks } = await import('../../supabase/functions/_shared/campaign.js');
  assert.deepEqual(
    SETS.map(s => s[0]),
    ['download', 'enquiry', 'notnow'],
  );
  for (const [k] of SETS) {
    const list = SET_STARTERS[k];
    assert.ok(list.length >= 2 && list.length <= SET_MAX, k);
    for (const s of list) {
      // every starter holds a prompt, so none can go out as Ember wrote it
      assert.ok(setPromptLeft(s), s.n + ' has no prompt');
      assert.ok(
        campaignChecks({ ...s, preview: '', fallback: 'there' }, { slug: 'dara', book: 'x' }).some(
          c => c.level === 'stop',
        ),
        s.n,
      );
      // and none promises a result or names a price
      assert.doesNotMatch(JSON.stringify(s), /guarantee|lose \d|€|\bkg\b|in \d+ weeks/i, s.n);
    }
  }
  assert.equal(setPromptLeft({ subject: 'Thanks', blocks: [{ t: 'p', x: 'Hi {first_name}' }] }), false);
  assert.equal(setPromptLeft({ subject: 'Thanks', blocks: [{ t: 'p', x: 'Hi [name them]' }] }), true);
  assert.match(setOnWhy({ no: 'empty', step: 0 }), /Add an email/);
  assert.match(setOnWhy({ no: 'prompt', step: 2 }), /^Email 2 still has a prompt/);
  assert.match(setOnWhy({ no: 'no_test', step: 1 }), /^Email 1 has not been tested/);
  assert.equal(setEmailState({ subject: '' }).w, 'Not written');
  assert.equal(setEmailState({ subject: 'x', prompt: true }).w, 'Prompts left');
  assert.equal(setEmailState({ subject: 'x', tested: false }).w, 'Needs a test');
  assert.equal(setEmailState({ subject: 'x', tested: true }).w, 'Ready');
  assert.equal(setGapWords(0, 0), 'The next sending time after they start');
  assert.equal(setGapWords(1, 0), '1 day after they start');
  // after the first, a gap is a day at least
  assert.equal(setGapWords(0, 1), '1 day after the one before');
  assert.equal(setWhenWords({ days: [0, 1, 2, 3, 4], tm: '09:00' }), 'Monday to Friday, at 09:00');
  assert.equal(setWhenWords({ days: [5, 1], tm: '18:30' }), 'Tue, Sat, at 18:30');
  assert.equal(setLine({ emails: [] }), 'No emails yet');
  assert.equal(
    setLine({ on: true, emails: [1, 2], n: { on: 1, done: 3 } }),
    '2 emails · 1 person on it now, 3 finished',
  );
  assert.equal(runLine({ st: 'stopped', why: 'booked', sent: 1 }, 3).line, 'Booked a call · 1 of 3 sent');
  assert.equal(runLine({ st: 'on', sent: 3 }, 3).line, 'Email 3 of 3 is next');
  assert.equal(setLeadLine({ k: 'enquiry', sent: 1, of: 4 }), 'On: After an enquiry, email 2 of 4 is next');
  assert.equal(setLeadLine(null), '');
});

// ---------- the content plan (round 2, B4) ----------
test('the content plan: a piece, the weeks, what Copy copies, and what Ember AI may say', async () => {
  const {
    contentPiece,
    contentClean,
    contentWeeks,
    contentMonday,
    contentCopy,
    contentFromCaptions,
    contentFromWin,
    contentFromIdea,
    contentDraftCheck,
    CONTENT_KEEP,
  } = await import('../src/app/content.js');
  // a piece needs a title, and holds nothing it was not given a place for
  assert.equal(contentPiece({ cap: 'words' }), null);
  const p = contentPiece({ title: ' Protein at breakfast ', pf: 'x', st: 'viral', d: '2027-13-40', reach: 900 });
  assert.equal(p.title, 'Protein at breakfast');
  assert.equal(p.pf, 'other');
  assert.equal(p.st, 'idea');
  assert.equal(p.d, '');
  assert.ok(!('reach' in p));
  // the newest 200, each id once
  const many = Array.from({ length: 230 }, (_, i) => ({ id: 'a' + i, title: 'T' + i, at: i }));
  assert.equal(contentClean([...many, many[0]]).length, CONTENT_KEEP);
  assert.equal(contentClean(many)[0].id, 'a229');
  // by week: this week, the weeks ahead, no day, then the weeks gone by
  assert.equal(contentMonday('2027-01-13'), '2027-01-11');
  assert.equal(contentMonday('2027-01-17'), '2027-01-11');
  const weeks = contentWeeks(
    [
      { id: 'a', title: 'Gone', d: '2027-01-05' },
      { id: 'b', title: 'Now', d: '2027-01-14' },
      { id: 'c', title: 'Next', d: '2027-01-18' },
      { id: 'd', title: 'Some day' },
      { id: 'e', title: 'Later', d: '2027-02-03' },
      { id: 'f', title: 'Now, earlier', d: '2027-01-12' },
    ],
    '2027-01-13',
  );
  assert.deepEqual(
    weeks.map(w => w.name),
    ['This week', 'Next week', 'Week of 1 Feb', 'No day yet', 'Last week'],
  );
  assert.deepEqual(
    weeks[0].rows.map(r => r.id),
    ['f', 'b'],
  );
  assert.deepEqual(contentWeeks([], '2027-01-13'), []);
  // Copy: the first line, the caption, the link on its own line; nothing for nothing
  assert.equal(
    contentCopy({ hook: 'Eat first.', cap: 'Then train.' }, 'https://embertrain.com/dara?s=post'),
    'Eat first.\n\nThen train.\n\nhttps://embertrain.com/dara?s=post',
  );
  assert.equal(contentCopy({ hook: '', cap: '' }, ''), '');
  // the first run's captions join once
  const caps = contentFromCaptions(['Start small. It adds up.', '', 'Second one'], []);
  assert.deepEqual(
    caps.map(c => [c.id, c.title, c.st]),
    [
      ['cap1', 'Start small', 'idea'],
      ['cap3', 'Second one', 'idea'],
    ],
  );
  assert.equal(contentFromCaptions(['Start small. It adds up.'], caps).length, 0);
  // a client's words only where their yes stands, and never their name
  assert.equal(contentFromWin({ state: 'ask', words: 'I feel great' }), null);
  assert.equal(contentFromWin({ state: 'yes', words: ' ' }), null);
  const win = contentFromWin({ state: 'yes', words: 'I feel great', name: 'Aoife Byrne' });
  assert.equal(win.cap, '“I feel great”');
  assert.ok(!JSON.stringify(win).includes('Aoife'));
  // Ember AI's ideas: five at most, a promise or a claim dropped and said, a made-up platform filed as other
  const got = contentDraftCheck({
    ideas: [
      {
        title: 'Protein first',
        platform: 'ig',
        hook: 'Breakfast is where most people fall short.',
        caption: 'Start the day with eggs or yoghurt. You will lose 10 kg in 4 weeks. Tell me what you had today.',
      },
      {
        title: 'Walks',
        platform: 'threads',
        hook: 'A walk counts.',
        caption: 'Ten minutes after dinner is a fine start.',
      },
      ...Array.from({ length: 6 }, (_, i) => ({
        title: 'More ' + i,
        platform: 'fb',
        hook: 'h',
        caption: 'Plain words.',
      })),
    ],
  });
  assert.equal(got.ideas.length, 5);
  assert.ok(!/10 kg/.test(got.ideas[0].caption));
  assert.match(got.ideas[0].caption, /eggs or yoghurt/);
  assert.ok(got.dropped.some(d => /10 kg/.test(d)));
  assert.equal(got.ideas[1].platform, 'other');
  assert.equal(contentDraftCheck('nonsense'), null);
  const kept = contentFromIdea(got.ideas[0]);
  assert.equal(kept.st, 'idea');
  assert.equal(kept.pf, 'ig');
});

test('the page says where it is, and a link to share exists only once it is live', () => {
  assert.equal(mktPageState({ page: 'none' }).w, 'Not built yet');
  assert.equal(mktPageState({ page: 'draft' }).w, 'Draft');
  assert.equal(mktPageState({ page: 'waiting' }).w, 'Published, not open yet');
  assert.equal(mktPageState({ page: 'live' }).w, 'Live');
  for (const k of ['none', 'draft', 'waiting']) assert.equal(mktPageState({ page: k }).share, false, k);
  assert.equal(mktPageState({ page: 'live' }).share, true);
  assert.equal(mktPageState(null).k, 'none');
});

test('the path from a visit to a client: a step Ember cannot count is no figure, never nought', () => {
  const p = mktPath({ total: { leads: 8, booked: 3, showed: 2, won: 1 } });
  assert.deepEqual(
    p.map(s => [s.k, s.n]),
    [
      ['visits', null],
      ['leads', 8],
      ['booked', 3],
      ['won', 1],
    ],
  );
  assert.equal(mktPathLine(p), '8 enquired, 3 booked a call, 1 became a client.');
  assert.equal(mktPathLine(mktPath(null)), '');
  assert.equal(mktPathLine(mktPath({ total: { visits: 0, leads: 0, booked: 0, won: 0 } })), '');
});

test('three steps to start, done as they are', () => {
  assert.deepEqual(
    mktStart({ page: 'none' }).map(s => s.done),
    [false, false, false],
  );
  const s = mktStart({ page: 'waiting', form: 'waiting', booking: 'live' }, { shared: true });
  assert.deepEqual(
    s.map(x => x.done),
    [true, true, true],
  );
  assert.equal(mktStart({ page: 'draft' })[0].done, false);
});

test("today's jobs: the most pressing first, four at most, none when nothing waits", () => {
  assert.deepEqual(mktToday({}), []);
  const t = mktToday({
    waiting: 2,
    posts: 1,
    page: 'draft',
    mags: [
      { title: 'A', n: 0 },
      { title: 'B', n: 0 },
    ],
  });
  assert.deepEqual(
    t.map(x => x.k),
    ['reply', 'post', 'publish', 'mag'],
  );
  assert.match(t[0].t, /2 people are waiting/);
});

test('a tip is made by counting, and names the place', () => {
  const nm = r => r.label || r.src;
  assert.equal(mktTip([], nm), null);
  const q = mktTip([{ kind: 'link', label: 'Instagram bio', visits: 40, leads: 0, booked: 0 }], nm);
  assert.equal(q.k, 'quiet');
  assert.match(q.line, /Instagram bio brought 40 visits and no enquiries/);
  const st = mktTip([{ kind: 'hand', src: 'dm', leads: 6, booked: 0 }], nm);
  assert.equal(st.k, 'stuck');
});

test('every way in: a count only where Ember counts it exactly, and a way not built is not listed', () => {
  const w = mktWays({ live: { form: 'waiting', booking: 'none' }, rows: RES.rows, links: 2, mags: 0 });
  assert.deepEqual(
    w.map(x => x.k),
    ['form', 'booking', 'freebie', 'links', 'quiz', 'apps', 'hand'],
  );
  assert.equal(w.find(x => x.k === 'form').n, null);
  assert.equal(w.find(x => x.k === 'form').st.w, 'On, not open yet');
  assert.equal(w.find(x => x.k === 'booking').st.on, false);
  assert.equal(w.find(x => x.k === 'hand').n, 2);
  assert.ok(mktWays({ refer: true }).some(x => x.k === 'refer'));
  // Instagram's keyword reply waits on Meta's review, so it is not listed
  assert.ok(!w.some(x => /keyword|instagram/i.test(x.t)));
});

test('an outside booking page: its name and length, and nothing it does not say', () => {
  const g = bookingFromText(
    'Free intro call | Calendly',
    'Free intro call\n20 min\nA short chat to see whether coaching with me suits you.',
  );
  assert.equal(g.name, 'Free intro call');
  assert.equal(g.mins, 20);
  assert.match(g.desc, /short chat/);
  assert.deepEqual(bookingFromText('', 'Nothing here'), { name: '', mins: 0, desc: '' });
  assert.equal(bookingFromText('x', 'a 500 minutes thing').mins, 0);
});

test("Ember AI's draft of a page: no price, no claim, each part says where it came from", () => {
  const ok = pageDraftCheck({
    page: {
      headline: 'Strength coaching for busy parents',
      about: 'I coach parents. You will lose 10 kg in 8 weeks. I keep it simple.',
      offers: 'Twelve weeks of coaching for €120 a month.',
      plans: [{ n: 'Online coaching', l: 'Two check-ins per week', pts: ['A plan', 'Messages'], from: '€99' }],
      faqs: [{ q: 'Do I need a gym?', a: 'No.' }],
    },
    from: { headline: 'bio', about: 'post', offers: 'made-up', plans: 'words' },
    missed: ['your prices'],
  });
  assert.equal(ok.page.headline, 'Strength coaching for busy parents');
  assert.doesNotMatch(ok.page.about, /kg/);
  assert.match(ok.page.about, /I keep it simple/);
  assert.equal(ok.page.offers || '', '');
  assert.equal(ok.page.plans[0].from, '');
  assert.equal(ok.page.plans[0].l, 'Two check-ins per week');
  assert.equal(ok.from.headline, 'bio');
  assert.equal(ok.from.about, 'post');
  assert.ok(ok.dropped.includes('a price'));
  assert.deepEqual(ok.missed, ['your prices']);
  assert.equal(pageDraftCheck('not json'), null);
  assert.equal(pageDraftCheck({ page: {} }), null);
  const rw = pageRewriteCheck('{"text":"Shorter words. Guaranteed results in 30 days."}', 200);
  assert.equal(rw.text, 'Shorter words.');
  assert.equal(pageRewriteCheck({}), null);
});
