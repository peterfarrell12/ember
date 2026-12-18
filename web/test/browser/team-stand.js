// A stand-in for the server's part of a coaching team (the coach_team_* functions), for the browser test and
// the QA agent's pictures: window.__teamStand, honoured only in the device-only mode (08vw-team.js). It keeps a
// made-up team in the page's memory, with invented clients, and answers as the server would.
(() => {
  const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10),
    iso = n => new Date(Date.now() - n * 864e5).toISOString(),
    fail = code => {
      throw { code, message: code };
    };
  let seq = 100;
  const hist = () =>
      Object.fromEntries(
        Array.from({ length: 30 }, (_, i) => [
          day(i),
          i % 6 === 5 ? { n: 0, k: 0 } : { n: 4, k: 1750 + ((i * 53) % 260), p: 118 + (i % 9), sl: 7.1, st: 8200 },
        ]),
      ),
    copy = (name, kg) => ({
      name,
      st: { upd: day(0), logged7: 6, kcalAvg: 1840, kcalT: 1900, sess7: 3, plan7: 4, lastSess: day(1), kg },
      ev: [],
      view: {
        profile: {
          coachName: name,
          onboarded: true,
          t: { k: 1900, p: 130, c: 190, f: 60 },
          hist: hist(),
          kg,
          goalKg: kg - 4,
          wts: Array.from({ length: 8 }, (_, i) => ({ d: day(28 - i * 4), kg: +(kg + 1.6 - i * 0.2).toFixed(1) })),
          plan: null,
        },
        days: {},
        train: { sess: [{ d: day(1), name: 'Lower body', kind: 'gym', mins: 52 }], lifts: {} },
        progs: {},
      },
    }),
    S = {
      team: null,
      members: [],
      moves: [],
      invitedFor: [],
      spots: [],
      events: [],
      clients: [
        {
          link: 'l1',
          coach: 'u-johnny',
          uid: 'c1',
          name: 'Aoife Byrne',
          share: { food: true, training: true, weight: true },
          since: iso(40),
          kg: 68.4,
        },
        { link: 'l2', coach: 'u-johnny', uid: 'c2', name: 'Brian Kelly', share: { food: true }, since: iso(9), kg: 84 },
        {
          link: 'l3',
          coach: 'u-liam',
          uid: 'c3',
          name: 'Ciara Walsh',
          share: { food: true, training: true, recovery: true },
          since: iso(70),
          kg: 61,
        },
      ],
      msgs: {
        l1: [
          { id: 1, body: 'Morning Aoife, how did the long run go?', created_at: iso(0.2), by: 'coach' },
          { id: 2, body: 'Good, legs are tired today.', created_at: iso(0.15), by: 'client' },
        ],
      },
    },
    row = c => {
      const d = copy(c.name, c.kg);
      if (c.link === 'l2') Object.assign(d.st, { upd: day(5), logged7: 1, sess7: 0, plan7: 3 });
      return {
        link: c.link,
        coach: c.coach,
        uid: c.uid,
        name: c.name,
        share: c.share,
        since: c.since,
        at: iso(0),
        goal: 'Reach ' + (c.kg - 4) + ' kg',
        st: d.st,
        ev: [],
        ck:
          c.link === 'l1'
            ? { week: day(6), at: iso(1), answered: true }
            : c.link === 'l3'
              ? { week: day(6), at: iso(1), answered: false }
              : null,
      };
    },
    seen = () => S.clients.filter(c => S.members.some(m => m.coach === c.coach && m.status === 'active'));
  const ME = 'u-owner';
  window.__teamStand = {
    state: S,
    me: ME,
    async teamMine() {
      if (!S.team) return null;
      if (S.team.role === 'coach') return S.team;
      return {
        role: 'owner',
        id: 't1',
        name: S.team.name,
        owner_name: S.team.owner_name,
        max: 20,
        members: S.members.map(m => ({
          ...m,
          code: m.status === 'invited' ? m.code : null,
          clients: m.status === 'active' ? (m.coach === 'u-johnny' ? 5 : 3) : 0,
          agreed: m.status === 'active' ? S.clients.filter(c => c.coach === m.coach).length : 0,
        })),
      };
    },
    async teamMake(name, owner) {
      S.team = { role: 'owner', name, owner_name: owner };
      return 't1';
    },
    async teamSet(name, owner) {
      Object.assign(S.team, { name, owner_name: owner });
    },
    async teamInvite(name, roles = ['coach']) {
      const m = {
        id: 'm' + ++seq,
        coach: null,
        name,
        roles,
        status: 'invited',
        code: 'TEAM' + String(seq).padStart(4, '2'),
        created_at: iso(0),
        expires_at: iso(-14),
      };
      S.members.push(m);
      return { id: m.id, code: m.code, roles };
    },
    async teamRole(id, roles) {
      const m = S.members.find(x => x.id === id);
      if (!m) fail('not_found');
      if (!roles.includes('coach') && (m.roles || ['coach']).includes('coach') && m.coach === 'u-johnny')
        fail('has_clients');
      m.roles = roles;
      return roles;
    },
    async teamFigures(days) {
      const f = (coach, name, clients, extra = {}) => ({
        coach,
        name,
        status: 'active',
        owner: coach === ME,
        clients,
        new: 1,
        moved_in: 0,
        moved_out: 0,
        ended: 0,
        ck_due: clients >= 5 ? 8 : 2,
        ck_on_time: clients >= 5 ? 7 : null,
        ck_late: 0,
        reply_n: 4,
        reply_mins: clients >= 5 ? 95 : null,
        small: clients < 5,
        ...extra,
      });
      return {
        days,
        owner: S.team && S.team.role !== 'coach',
        coaches: (S.team && S.team.role === 'coach' ? [] : [f(ME, S.team ? S.team.owner_name : 'You', 6)]).concat(
          S.team && S.team.role === 'coach' ? [f('u-me', S.team.my_name || 'You', 4)] : [],
          S.members
            .filter(
              m =>
                S.team && S.team.role !== 'coach' && m.status === 'active' && (m.roles || ['coach']).includes('coach'),
            )
            .map(m => f(m.coach, m.name, m.coach === 'u-johnny' ? 5 : 3, m.coach === 'u-liam' ? { ck_late: 1 } : {})),
        ),
      };
    },
    async teamMovesMine() {
      return S.moves.map(v => ({ ...v }));
    },
    async teamMoveAsk(link, to, day, reason, note) {
      if (S.moves.some(v => v.link === link && ['asked', 'taken', 'agreed'].includes(v.state))) fail('move_open');
      const c = S.clients.find(x => x.link === link),
        nm = id => (id === ME ? S.team.owner_name : (S.members.find(m => m.coach === id) || {}).name || 'A coach');
      S.moves.push({
        id: 'v' + ++seq,
        link,
        state: to === ME ? 'taken' : 'asked',
        day,
        reason,
        note,
        from: c ? c.coach : ME,
        to,
        asked_by: ME,
        from_name: nm(c ? c.coach : ME),
        to_name: nm(to),
        client: c ? c.name : 'Your client',
        created_at: iso(0),
        updated_at: iso(0),
      });
      return 'v' + seq;
    },
    async teamMoveTake(id, yes) {
      const v = S.moves.find(x => x.id === id);
      v.state = yes ? 'taken' : 'declined';
      if (!yes) v.declined_by = 'coach';
      return v.state;
    },
    async teamMoveCancel(id) {
      S.moves.find(x => x.id === id).state = 'cancelled';
    },
    async teamInviteFor(coach, name, email) {
      if (!S.members.some(m => m.coach === coach && m.status === 'active')) fail('not_in_team');
      S.invitedFor.push({ coach, name, email });
      return [{ id: 'i' + ++seq, code: 'FORCOACH' }];
    },
    // a team already under way, for the QA agent's pictures: two coaches in, their three clients agreed
    async ready() {
      await this.teamMake('McCahey Coaching', 'Cillian');
      for (const [n, u] of [
        ['Johnny', 'u-johnny'],
        ['Liam', 'u-liam'],
      ])
        this.accept((await this.teamInvite(n)).id, u);
    },
    // the test plays the invited coach accepting, which happens on another account
    accept(id, coach) {
      const m = S.members.find(x => x.id === id);
      Object.assign(m, { coach, status: 'active', joined_at: iso(0) });
    },
    async teamRemove(id) {
      S.members = S.members.filter(m => m.id !== id);
    },
    async teamDrop() {
      S.team = null;
      S.members = [];
    },
    async teamPeek(code) {
      if (code !== 'JOINTEAM') fail('not_found');
      return { team: 'McCahey Coaching', owner: 'Cillian', own: false, roles: ['coach'] };
    },
    async teamJoin(code) {
      if (code !== 'JOINTEAM') fail('not_found');
      S.team = {
        role: 'coach',
        id: 't9',
        name: 'McCahey Coaching',
        owner_name: 'Cillian',
        roles: ['coach'],
        clients: 4,
        agreed: 1,
        coaches: [
          { coach: 'u-liam', name: 'Liam' },
          { coach: ME, name: 'Cillian' },
        ],
      };
      return 't9';
    },
    async teamLeave() {
      S.team = null;
    },
    async teamClients() {
      return seen().map(row);
    },
    async teamClient(link) {
      const c = seen().find(x => x.link === link);
      if (!c) fail('not_found');
      return {
        link,
        coach: c.coach,
        uid: c.uid,
        share: c.share,
        since: c.since,
        at: iso(0),
        data: copy(c.name, c.kg),
        weeks: [],
        checkins:
          link === 'l1'
            ? [
                {
                  id: 'k1',
                  week: day(6),
                  kind: 'checkin',
                  title: 'Weekly check-in',
                  answers: [
                    { q: 'How was the week?', a: 'Busy at work but I got every session in.' },
                    { q: 'Anything you want to change?', a: 'More protein at breakfast.' },
                  ],
                  figures: {},
                  feedback: 'Great week. Eggs or yoghurt at breakfast will cover it.',
                  created_at: iso(1),
                  feedback_at: iso(0.5),
                },
              ]
            : [],
      };
    },
    async teamMessages(link) {
      if (!seen().some(x => x.link === link)) fail('not_found');
      return S.msgs[link] || [];
    },
    // running the team (08vw-teamrun.js): room, away, the hand-over ask, spot checks, activity
    async teamCap(id, cap) {
      const m = S.members.find(x => x.id === id);
      if (!m) fail('not_found');
      if (cap != null && !(cap >= 1 && cap <= 300)) fail('bad_cap');
      m.cap = cap;
      S.events.unshift({ id: ++seq, at: iso(0), kind: 'cap', who: 'You', about: m.name, detail: { cap } });
    },
    async teamAway(id, from, to, note, tell) {
      const m = id ? S.members.find(x => x.id === id) : S.team;
      if (!m) fail('not_found');
      if (from && (to < from || from < day(0))) fail('bad_day');
      if (tell && !note) fail('no_note');
      Object.assign(
        m,
        from
          ? { away_from: from, away_to: to, away_note: note, away_tell: !!tell }
          : { away_from: null, away_to: null, away_tell: false },
      );
      S.events.unshift({
        id: ++seq,
        at: iso(0),
        kind: from ? 'away' : 'back',
        who: 'You',
        about: m.name || m.my_name,
        detail: from ? { from, until: to, tell } : {},
      });
    },
    async teamHandAsk(id) {
      const m = S.members.find(x => x.id === id);
      if (!m) fail('not_found');
      m.hand_asked_at = iso(0);
    },
    async teamHandDone() {
      if (S.team) S.team.hand_asked_at = null;
    },
    async teamSpotPick() {
      const rows = seen()
        .filter(c => c.link === 'l1' && !S.spots.some(x => x.checkin === 'k1'))
        .map(c => ({
          id: 'k1',
          link: c.link,
          client: c.name,
          coach: c.coach,
          coach_name: 'Johnny',
          week: day(6),
          title: 'Weekly check-in',
          answers: [
            { q: 'How was the week?', a: 'Busy at work but I got every session in.' },
            { q: 'Anything you want to change?', a: 'More protein at breakfast.' },
          ],
          feedback: 'Great week. Eggs or yoghurt at breakfast will cover it.',
          created_at: iso(1),
          feedback_at: iso(0.5),
        }));
      return { week: day(0), done: S.spots.length, goal: 5, pool: rows.length + S.spots.length, rows };
    },
    async teamSpotPut(id, verdict, note) {
      if (verdict === 'word' && !note) fail('no_note');
      S.spots.unshift({
        id: 'sp' + ++seq,
        checkin: id,
        coach: 'u-johnny',
        coach_name: 'Johnny',
        client: 'Aoife Byrne',
        week: day(6),
        verdict,
        note,
        at: iso(0),
        seen: false,
      });
      S.events.unshift({ id: ++seq, at: iso(0), kind: 'spot', who: 'You', about: 'Johnny', detail: { verdict } });
      return 'sp' + seq;
    },
    async teamSpots() {
      return S.spots.map(x => ({ ...x }));
    },
    async teamActivity() {
      return S.events.map(x => ({ ...x }));
    },
    async teamSend(link, body) {
      (S.msgs[link] = S.msgs[link] || []).push({ id: ++seq, body, created_at: iso(0), by: 'me' });
      return seq;
    },
  };
})();
