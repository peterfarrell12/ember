// A stand-in for the server's part of Ember challenges (the ember_challenge_* and ember_admin_* functions), for
// the browser test and the QA agent's pictures: window.__echStand, honoured only in the device-only mode
// (08vm-challenges.js). It keeps two made-up challenges in the page's memory, one under way with invented
// travellers and one about to start, and answers as the database would: the kilometres are its own sum, totals
// show from three travellers up, and only names on the caller's stretch come back.
(() => {
  const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10),
    fail = code => {
      throw { code, message: code };
    },
    kmOf = (kept, counts) => {
      const k = kept & counts & 15;
      return (k & 1 ? 10 : 0) + (k & 2 ? 15 : 0) + (k & 4 ? 15 : 0) + (k & 8 ? 25 : 0) + (k === (counts & 15) ? 35 : 0);
    },
    WAW = [0, 224, 348, 508, 662, 802, 905, 1074, 1168, 1405, 1509, 1800],
    NAMES = [
      'Mossy',
      'Runner Anne',
      'Big Tom',
      'Sile',
      'Westport Joe',
      'Niamh K',
      'The Walker',
      'Orla',
      'Paddy 2 Pints',
      'Caoimhe',
    ];
  const FIN = ['Early Bird', 'Deirdre', 'Tom from Sligo', 'Aoife M'];
  let seq = 1;
  // invented travellers: a spread along the first third of the route, some who chose to be seen
  const others = () =>
    Array.from({ length: 46 }, (_, i) => ({
      id: 'o' + i,
      name: i < NAMES.length ? NAMES[i] : i >= 42 ? FIN[i - 42] : '',
      seen: i < NAMES.length || i >= 42,
      km: i < 6 ? 60 + i * 25 : i < 40 ? 20 + ((i * 37) % 620) : 1800,
      way: [1, 3, 9, 15 | 16, 2, 8][i % 6],
      last: day(-(i % 9)),
      fin: i >= 40,
      reports: 0,
    }));
  const S = {
    admin: localStorage.getItem('ember:echAdmin') === '1',
    list: [
      {
        id: 'ec-now-000001',
        name: 'The Wild Atlantic Way in December',
        about: 'Twenty-eight days up the west coast, from the Old Head of Kinsale to Malin Head.',
        route: 'waw',
        start: day(-5),
        days: 28,
        counts: 15,
        finish: 1800,
        stops: WAW,
        state: 'open',
        others: others(),
        me: null,
      },
      {
        id: 'ec-jan-000002',
        name: 'The Ring of Kerry in January',
        about: 'Two weeks round the Ring, out of Killarney and back.',
        route: 'kerry',
        start: day(9),
        days: 14,
        counts: 15,
        finish: 900,
        stops: [0, 121, 188, 320, 395, 482, 536, 628, 760, 900],
        state: 'open',
        others: [],
        me: null,
      },
    ],
  };
  const find = id => S.list.find(c => c.id === id) || fail('not_found'),
    leg = (c, km) => c.stops.filter(s => s <= km).length,
    json = c => ({
      id: c.id,
      name: c.name,
      about: c.about,
      route: c.route,
      start: c.start,
      days: c.days,
      counts: c.counts,
      finish: c.finish,
      stops: c.stops,
      state: c.state,
    }),
    meOut = m =>
      m
        ? {
            name: m.name,
            seen: m.seen,
            coach: m.coach,
            km: m.km,
            fin: m.fin || null,
            hidden: !!m.hidden,
            notify: !!m.notify,
          }
        : null,
    end = c => new Date(new Date(c.start + 'T12:00:00Z').getTime() + (c.days - 1) * 864e5).toISOString().slice(0, 10),
    nameOk = n => {
      const t = String(n || '')
        .replace(/\s+/g, ' ')
        .trim();
      if (t.length > 24 || /[@<>/\\]/.test(t) || /(https?:|www\.)/i.test(t) || /\d{6,}/.test(t)) fail('name');
      return t;
    },
    admin = () => S.admin || fail('not_admin');
  window.__echStand = {
    state: S,
    isAdmin: async () => S.admin,
    list: async () =>
      S.list
        .filter(c => c.state !== 'draft')
        .map(c => ({ ...json(c), n: c.others.length + (c.me ? 1 : 0), me: meOut(c.me) })),
    join: async (id, name, seen, coach) => {
      const c = find(id),
        n = nameOk(name);
      if (seen && n.length < 2) fail('name');
      if (!c.me) {
        if (c.state !== 'open' || day(0) > end(c)) fail('closed');
        c.me = { name: n, seen: !!seen, coach: !!coach, km: 0, days: {}, fin: '' };
      } else Object.assign(c.me, { name: n, seen: !!seen, coach: !!coach, hidden: false });
    },
    leave: async id => {
      find(id).me = null;
    },
    publish: async (id, days) => {
      const c = find(id);
      if (!c.me) fail('not_found');
      if (c.state !== 'open') return 0;
      let n = 0;
      for (const x of days || []) {
        if (x.d < c.start || x.d > end(c) || x.d < day(-7) || x.d > day(1)) continue;
        let k = x.kept & c.counts;
        if (k === c.counts) k |= 16;
        if (k) c.me.days[x.d] = { kept: k, km: kmOf(k, c.counts) };
        else delete c.me.days[x.d];
        n++;
      }
      c.me.km = Object.values(c.me.days).reduce((s, d) => s + d.km, 0) + (c.me.head || 0);
      c.me.fin = c.me.km >= c.finish ? c.me.fin || day(0) : '';
      return n;
    },
    view: async id => {
      const c = find(id);
      if (!c.me) fail('not_found');
      const all = [...c.others, c.me],
        n = all.length,
        mine = leg(c, c.me.km),
        out = {
          me: {
            ...meOut(c.me),
            days: Object.entries(c.me.days)
              .sort()
              .map(([d, v]) => ({ d, kept: v.kept, km: v.km })),
          },
          n,
          fin: all.filter(m => m.fin).length,
          week: c.others.filter(m => m.last >= day(-6)).length + 1,
        };
      if (n >= 3) {
        out.total = all.reduce((s, m) => s + m.km, 0);
        out.legs = c.stops.map((_, i) => all.filter(m => leg(c, m.km) === i + 1).length);
      }
      out.near = c.others
        .filter(m => m.seen && m.name && !m.hidden && !m.mine && leg(c, m.km) === mine)
        .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
        .slice(0, 24)
        .map(m => ({ name: m.name, km: m.km, way: m.way }));
      // the finishers who chose to be seen, in the order they joined (here: the order they were made up in)
      out.wall = [
        ...c.others
          .filter(m => m.fin && m.seen && m.name && !m.hidden && !m.mine)
          .map(m => ({ name: m.name, me: false })),
        ...(c.me.fin && c.me.seen && c.me.name ? [{ name: c.me.name, me: true }] : []),
      ];
      return out;
    },
    notify: async (id, on) => {
      const c = find(id);
      if (!c.me) fail('not_found');
      c.me.notify = !!on;
    },
    adminWaiting: async () => (S.admin ? S.list.reduce((n, c) => n + c.others.filter(m => m.reports).length, 0) : 0),
    report: async (id, name) => {
      for (const m of find(id).others.filter(
        m => m.seen && m.name.toLowerCase() === String(name).trim().toLowerCase(),
      )) {
        m.mine = true;
        m.reports++;
        if (m.reports >= 3) m.hidden = true;
      }
    },
    adminList: async () => {
      admin();
      return S.list.map(c => ({
        ...json(c),
        n: c.others.length + (c.me ? 1 : 0),
        week: c.others.filter(m => m.last >= day(-6)).length,
        named: c.others.filter(m => m.seen && m.name).length,
        fin: c.others.filter(m => m.fin).length,
        total: c.others.reduce((s, m) => s + m.km, 0) + (c.me ? c.me.km : 0),
        reported: c.others.filter(m => m.reports).map(m => ({ name: m.name, n: m.reports, hidden: !!m.hidden })),
      }));
    },
    adminSave: async p => {
      admin();
      const c = p.id && S.list.find(x => x.id === p.id);
      if (c && c.others.length + (c.me ? 1 : 0))
        return (Object.assign(c, { name: p.name, about: p.about || '', state: p.state || 'draft' }), c.id);
      if (!Array.isArray(p.stops) || p.stops[0] !== 0 || p.stops[p.stops.length - 1] !== p.finish) fail('stops');
      if (c) return (Object.assign(c, p), c.id);
      const id = 'ec-new-' + String(seq++).padStart(6, '0');
      S.list.push({ ...p, id, about: p.about || '', state: p.state || 'draft', others: [], me: null });
      return id;
    },
    adminDel: async id => {
      admin();
      const c = find(id);
      if (c.others.length + (c.me ? 1 : 0)) fail('has_members');
      S.list = S.list.filter(x => x.id !== id);
    },
    adminName: async (id, name, keep) => {
      admin();
      for (const m of find(id).others.filter(m => m.name.toLowerCase() === String(name).toLowerCase())) {
        m.reports = 0;
        m.hidden = false;
        if (!keep) Object.assign(m, { name: '', seen: false });
      }
    },
  };
})();
