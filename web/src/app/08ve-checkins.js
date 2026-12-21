/* ================= check-ins in action: a status for every client, and sample check-ins for sample clients =================
   A coach could only see the check-in screens working once a real client had answered a form. Sample clients
   now come with sample check-ins: a consultation and a run of weekly check-ins, some answered, one waiting,
   one late. They are invented on the device, marked Sample wherever they show, and a reply to one is kept on
   the device and sent nowhere. Everything that reads check-ins goes through four helpers so a sample client
   and a real one are drawn by the same code:

     ckLink(c)    what a client's check-ins are filed under: their link, or a made-up one for a sample
     ckList(c)    their check-ins and forms
     ckInbox()    everyone's, for the queue
     ckWeeks(c)   their weekly summaries

   Also here: where each client stands with their check-in (to answer, answered, late, due, not set), for the
   clients table, the list on a phone and the client's own page. */
const ckLink = c => (c ? c.link || (c.kind === 'sample' ? 'sample:' + c.id : '') : '');
const ckClient = link => clientList().find(c => ckLink(c) === link) || null;
const ckSample = k => String((k && (k.link_id || k.id)) || '').startsWith('sample:');

/* ---------- sample check-ins ---------- */
const SAMPLE_CK = {};
const SAMPLE_CK_QS = [
  'How did the week go, 1 to 5?',
  'Energy, 1 to 5',
  'Sleep, 1 to 5',
  'What went well?',
  'What was hard?',
  'Anything you want changed for next week?',
];
// three weeks of answers for each kind of sample client: one doing well, one coming back from an injury, one
// finding it hard, one steady
const SAMPLE_CK_SAID = {
  well: [
    [
      '4',
      '4',
      '3',
      'Hit every session. Sled pushes felt lighter.',
      'Friday dinner out, went well over.',
      'No, happy with it.',
    ],
    [
      '4',
      '3',
      '3',
      'Protein up most days. Long run done.',
      'Slept badly midweek, work was busy.',
      'Could Thursday move to Friday?',
    ],
    [
      '5',
      '4',
      '4',
      'Two records. Food felt easy this week.',
      'Nothing much. Legs heavy on Saturday.',
      'Ready for more load on the sleds.',
    ],
  ],
  rehab: [
    [
      '3',
      '3',
      '4',
      'Did the rehab every day.',
      'Still careful sprinting. Pain about 3 out of 10.',
      'When can I train with the team?',
    ],
    [
      '3',
      '4',
      '4',
      'Pain down. Bridges feel strong.',
      'Missed the gym session, match on Sunday.',
      'Can I add some running?',
    ],
    [
      '4',
      '4',
      '3',
      'First jog with no pain during it.',
      'Tight the morning after, 5 out of 10.',
      'Tell me if that tightness is normal.',
    ],
  ],
  hard: [
    ['2', '2', '2', 'Got one session in.', 'Work was mad. Did not log much.', 'Shorter sessions maybe.'],
    ['3', '2', '3', 'Logged food four days.', 'Skipped the weekend sessions.', 'Help with lunches at work.'],
    ['2', '2', '2', 'Walked most days.', 'Not much else. Feeling behind.', 'Not sure. A chat would help.'],
  ],
  steady: [
    ['4', '3', '4', 'All sessions done.', 'Hungry in the evenings.', 'More food on training days?'],
    ['4', '4', '4', 'Weight moving the right way.', 'Travel on Thursday threw things off.', 'No.'],
    ['4', '4', '3', 'Added a set to the rows as you said.', 'Squats felt heavy.', 'Maybe a lighter week soon.'],
  ],
};
const SAMPLE_CK_REPLY = [
  'Good week. Keep the sessions where they are and get to bed half an hour earlier on work nights. One meal out is part of the plan, not a slip.',
  'Solid. I have moved Thursday as you asked. Protein first at lunch is the one thing to work on.',
];
const sampleMood = c => {
  const st = c.st || {};
  return st.rehabN || (c.goal || '').toLowerCase().includes('back playing')
    ? 'rehab'
    : (st.updAgo || 0) >= 4 || (st.logged7 != null && st.logged7 <= 3)
      ? 'hard'
      : (st.streak || 0) >= 14
        ? 'well'
        : 'steady';
};
function sampleCheckins(c) {
  if (!c || c.kind !== 'sample') return [];
  const key = c.id + '|' + ckWeek();
  if (!SAMPLE_CK[key]) {
    const st = c.st || {},
      link = ckLink(c),
      mood = sampleMood(c),
      said = SAMPLE_CK_SAID[mood],
      quiet = (st.updAgo || 0) >= 4, // gone quiet: last week's never came in
      first = c.name.split(' ')[0],
      open = (+String(c.id).replace(/\D/g, '') || 0) % 4 < 2, // whether last week's still waits for a reply
      at = (week, plus) => new Date(pdate(addDays(week, plus)).getTime() + 6.5 * 3600000).toISOString(),
      rows = [];
    for (let n = 3; n >= 1; n--) {
      if (n === 1 && quiet) continue;
      const week = addDays(ckWeek(), -7 * n),
        a = said[3 - n],
        kg = st.kg != null ? r1(st.kg - ((st.kg30 || 0) / 4) * (n - 1)) : null;
      rows.push({
        id: `sample:${c.id}:${week}`,
        link_id: link,
        week,
        kind: 'checkin',
        title: 'Weekly check-in',
        answers: SAMPLE_CK_QS.map((q, i) => ({ q, a: a[i] })),
        figures: {
          'Days of food logged': (st.logged7 != null ? Math.min(7, st.logged7 + (n === 1 ? 0 : 1)) : 6) + ' of 7',
          ...(st.kcalAvg ? { 'Calories a day': fmt(st.kcalAvg + (n - 2) * 40) + ' kcal' } : {}),
          ...(st.protAvg ? { 'Protein a day': st.protAvg - (n - 1) * 3 + ' g' } : {}),
          ...(st.plan7
            ? { Sessions: Math.min(st.plan7, (st.sess7 || 0) + (n === 1 ? 0 : 1)) + ' of ' + st.plan7 }
            : {}),
          ...(kg ? { 'Weight, weekly average': kg + ' kg' } : {}),
        },
        // the two older ones were answered; last week's is waiting for the coach, for about half of them
        feedback:
          n === 1 && open
            ? null
            : 'Sample reply. ' + first + ', ' + SAMPLE_CK_REPLY[(3 - n) % 2].replace(/^./, x => x.toLowerCase()),
        created_at: at(week, 6),
        feedback_at: n === 1 && open ? null : at(week, 7),
      });
    }
    rows.push({
      id: `sample:${c.id}:consult`,
      link_id: link,
      week: addDays(ckWeek(), -28),
      kind: 'consult',
      title: 'Consultation',
      answers: [
        { q: 'What do you want to achieve, and by when?', a: c.goal || 'Feel fitter and stronger.', f: 'goal' },
        {
          q: 'What has got in the way before?',
          a: mood === 'hard' ? 'Time. Work takes over and I stop.' : 'Doing too much too soon, then stopping.',
        },
        { q: 'How many days a week can you train?', a: String(st.plan7 || 3), f: 'days' },
        {
          q: 'Any injuries or anything a coach should know?',
          a: mood === 'rehab' ? 'A hamstring strain, seen by a physio.' : 'Nothing at the moment.',
        },
      ],
      figures: {},
      feedback: 'Sample reply. Thanks ' + first + ', that gives me what I need to build your first block.',
      created_at: at(addDays(ckWeek(), -28), 1),
      feedback_at: at(addDays(ckWeek(), -28), 2),
    });
    SAMPLE_CK[key] = rows.sort((a, b) => (a.week < b.week ? 1 : -1));
  }
  // a reply the coach wrote to a sample is kept on this device, with the sample
  const mine = (CO.clients[c.id] || {}).ckr || {};
  return SAMPLE_CK[key].map(k => (mine[k.id] ? { ...k, feedback: mine[k.id].t, feedback_at: mine[k.id].at } : k));
}
/* a sample client's weeks, from their sample diary and their other sample figures: what a real client's app sends */
function sampleWeeks(c) {
  if (!c || c.kind !== 'sample') return [];
  const D = cvData(c),
    st = c.st || {};
  return Array.from({ length: 6 }, (_, i) => addDays(ckWeek(), -7 * (5 - i))).map((week, i) => {
    const lines = Array.from({ length: 7 }, (_, d) => D.hist[addDays(week, d)]).filter(h => h && h.n > 0),
      avg = f => (lines.length ? Math.round(lines.reduce((n, h) => n + (h[f] || 0), 0) / lines.length) : 0);
    return {
      link_id: ckLink(c),
      week,
      data: {
        days: lines.length,
        kcal: avg('k'),
        prot: avg('p'),
        ...(st.kg != null ? { kg: r1(st.kg - ((st.kg30 || 0) / 4) * (5 - i) * 0.9), weighs: 3 } : {}),
        ...(st.plan7
          ? { sess: Math.max(0, Math.min(st.plan7, (st.sess7 || 0) + ((i * 7) % 3) - 1)), plan: st.plan7 }
          : {}),
      },
    };
  });
}

/* ---------- a daily check-in on two in three of the Sample clients ----------
   A week of short answers, invented on the device, marked Sample and sent to nobody, so the Daily view on the
   Check-ins page can be seen before a real client answers one. */
const sampleSeed = c => +String(c.id).replace(/\D/g, '') || 0;
const sampleDailyOn = c => !!(c && c.kind === 'sample' && sampleSeed(c) % 3 !== 2);
const sampleDailyForm = c =>
  sampleDailyOn(c) ? { title: 'Daily check-in', qs: FORM_STARTERS.daily.qs, days: ALL_DAYS, tm: '07:00' } : null;
const SAMPLE_DAILY = {};
function sampleDailies(c) {
  if (!sampleDailyOn(c)) return [];
  const key = c.id + '|' + today();
  if (!SAMPLE_DAILY[key]) {
    const mood = sampleMood(c),
      seed = sampleSeed(c),
      base = mood === 'hard' ? 3 : mood === 'well' ? 4 : 3,
      qs = FORM_STARTERS.daily.qs.map(q => q.t),
      rows = [];
    for (let i = 6; i >= 0; i--) {
      const d = addDays(today(), -i);
      if ((i === 0 && seed % 2) || (i === 3 && mood === 'hard')) continue; // not in yet today; a day missed
      const wob = ((i + seed) % 3) - 1,
        drop = i === 0 && mood === 'hard', // today's answers fell, so the view has something to point out
        feel = drop ? 1 : clamp(base + wob, 1, 5),
        sleep = drop ? 2 : clamp(base + (((i + 2 * seed) % 3) - 1), 1, 5),
        hunger = clamp(3 + ((i + seed) % 2), 1, 5),
        at = Math.min(Date.now(), pdate(d).getTime() - (4.6 - (seed % 5) * 0.3) * 3600000); // about 7:30 in the morning (pdate is noon)
      rows.push({
        id: `sample:${c.id}:daily:${d}`,
        link_id: ckLink(c),
        week: d,
        kind: 'daily',
        title: 'Daily check-in',
        answers: [
          { q: qs[0], a: String(feel) },
          { q: qs[1], a: String(sleep) },
          { q: qs[2], a: String(hunger) },
          { q: qs[3], a: drop ? 'Slept badly, long day ahead.' : '' },
        ],
        figures: {},
        feedback: null,
        created_at: new Date(at).toISOString(),
      });
    }
    SAMPLE_DAILY[key] = rows.reverse(); // newest first
  }
  return SAMPLE_DAILY[key];
}

/* ---------- one way in for everything that reads check-ins ---------- */
const ckList = c => (c && c.kind === 'sample' ? sampleCheckins(c) : (c && (CG.ck || {})[c.link]) || []);
const ckInbox = () =>
  (CG.inbox2 || []).concat(
    clientList()
      .filter(c => c.kind === 'sample' && !coArchived(c))
      .flatMap(sampleCheckins),
  );
const ckWeeks = c => (c && c.kind === 'sample' ? sampleWeeks(c) : (c && (CG.wk || {})[c.link]) || []);
/* a reply to a sample check-in: kept with the sample on this device, and said to be so */
function sampleCkReply(c, id, text) {
  const r = recOf(c.id);
  r.ckr = { ...(r.ckr || {}), [id]: { t: text, at: new Date().toISOString() } };
  saveCO();
}

/* ---------- where a client stands with their check-in ---------- */
/* { k, label, tone, sort, sub }: to answer, late, answered, due, or none set. For a real client it is read from
   the form the coach set for them and what has come in; for a sample, from the sample check-ins. */
/* the day has passed with nothing in: read by To do, the check-ins card and a question about the client list */
const ckLateNow = (c, f, last) =>
  !firstCkAhead(f, attnSince(c), today(), last) &&
  weeksSince(last) >= (f.every || 1) &&
  wdOf(today()) > (f.wd || 0) + 1;
function ckStatus(c) {
  if (!c || c.kind === 'me') return null;
  const sample = c.kind === 'sample';
  if (c.kind !== 'live' && !sample) return null;
  if (c.kind === 'live' && (!c.link || c.paused))
    return { k: 'off', label: c.paused ? 'Paused' : 'Not joined', tone: '', sort: 5, sub: '' };
  const rows = (sample ? sampleCheckins(c) : (CG.inbox2 || []).filter(k => k.link_id === c.link)).filter(
      k => k.kind === 'checkin',
    ),
    form = sample ? { qs: SAMPLE_CK_QS, every: 1, wd: 6 } : (CO.clients[c.id] || {}).ck,
    set = !!(form && form.qs && form.qs.length),
    last = rows.slice().sort((a, b) => (a.week < b.week ? 1 : -1))[0],
    wait = rows.filter(ckWaits).sort((a, b) => (a.created_at < b.created_at ? -1 : 1))[0],
    when = k => inDate(dkey(new Date(k.created_at)));
  if (wait) return { k: 'wait', label: 'To answer', tone: 'gold', sort: 0, sub: 'Sent ' + when(wait), id: wait.id };
  if (!set) return { k: 'none', label: 'Not set', tone: '', sort: 4, sub: last ? 'Last ' + when(last) : '' };
  // a week the coach excused counts as one that came in, so it is never late or missed (Clients, B2)
  const exc = (CO.clients[c.id] || {}).exc,
    wk = ckWeek(),
    xl = excLast(exc, wk);
  if (xl === wk && !(last && last.week >= wk)) {
    const why = ((exc || []).find(x => x && x.p === wk) || {}).why;
    return { k: 'exc', label: 'Excused', tone: '', sort: 3, sub: why ? 'This week: ' + why : 'This week' };
  }
  const every = form.every || 1,
    wd = form.wd || 0,
    since = weeksSince(xl && !(last && last.week >= xl) ? xl : last && last.week),
    // late: a whole period with nothing in it, or this period's day has passed with nothing in. A new client's
    // first check-in is not late before its day has come round
    late =
      !firstCkAhead(form, xl || sample ? '' : attnSince(c), today(), last && last.week) &&
      (since > every || (since === every && wdOf(today()) > wd + 1));
  // the round the server opened on schedule, if this check-in sends itself and it is not answered yet
  const r = !sample && ckSendOn(form) ? (CG.rounds || []).find(x => x.link_id === c.link && !x.answered_at) : null,
    out = r && !(last && last.week >= r.week) ? r : null,
    at = ts => inDate(dkey(new Date(ts))) + ' at ' + hm(new Date(ts).getTime());
  if (late)
    return {
      k: 'late',
      label: 'Late',
      tone: 'bad',
      sort: 1,
      sub: out && out.reminded_at ? 'Reminded ' + at(out.reminded_at) : last ? 'Last ' + when(last) : 'None yet',
    };
  if (out && out.sent_at)
    return {
      k: 'sent',
      label: out.opened_at ? 'Opened' : 'Sent',
      tone: '',
      sort: 2,
      sub: out.opened_at ? 'Opened ' + at(out.opened_at) : 'Sent ' + at(out.sent_at),
    };
  if (last)
    return {
      k: 'done',
      label: 'Answered',
      tone: 'good',
      sort: 3,
      sub:
        (last.feedback_at ? 'You replied ' + inDate(dkey(new Date(last.feedback_at))) : 'Came in ' + when(last)) +
        ', next ' +
        CK_DAYS[wd],
    };
  return { k: 'due', label: 'Due ' + CK_DAYS[wd], tone: '', sort: 2, sub: 'First one' };
}
const ckPill = c => {
  const s = ckStatus(c);
  return s ? `<span class="pill ${s.tone}">${s.label}</span>` : '';
};
