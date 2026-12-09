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
  window.__teamStand = {
    state: S,
    async teamMine() {
      if (!S.team) return null;
      if (S.team.role === 'coach') return S.team;
      return {
        role: 'owner',
        id: 't1',
        name: S.team.name,
        owner_name: S.team.owner_name,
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
    async teamInvite(name) {
      const m = { id: 'm' + ++seq, coach: null, name, status: 'invited', code: 'TEAM' + String(seq).padStart(4, '2') };
      S.members.push(m);
      return { id: m.id, code: m.code };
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
      return { team: 'McCahey Coaching', owner: 'Cillian', own: false };
    },
    async teamJoin(code) {
      if (code !== 'JOINTEAM') fail('not_found');
      S.team = { role: 'coach', id: 't9', name: 'McCahey Coaching', owner_name: 'Cillian', clients: 4, agreed: 1 };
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
    async teamSend(link, body) {
      (S.msgs[link] = S.msgs[link] || []).push({ id: ++seq, body, created_at: iso(0), by: 'me' });
      return seq;
    },
  };
})();
