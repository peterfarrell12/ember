/* ================= groups and journey challenges =================
   The owner's plan "Plan: coach groups and challenges", approved 2 December 2026. A coach makes as many groups
   of their own clients as they like; each has a feed only the coach posts to (words, a video or a page by
   link, pinned or for later) and can carry one challenge: a journey along a route, where each habit a member
   keeps that day earns a way to travel and some kilometres, to a finish everyone can reach. There is no
   ranking and no list in order.

   The rules that hold:
   - A client joins by choice, under a name they choose; nothing is ticked for them, and their real name is
     never suggested. Others in the group see that name, their marker on the map and how they travel this
     week, never their days, food, weight or photos. Travelling privately takes them off the others' map.
   - What a day sends is which counted habits were kept (worked out here, on the device); the database works
     out the kilometres itself. Strava never counts; a workout only WHOOP recorded does not count as movement,
     because the group would see something worked out from WHOOP.
   - Nothing from a group goes to Ember AI. A video's picture is never fetched from the other site.
   - Members react with Ember's five icons; they do not write to each other (replies wait on the owner).
   The database rules: supabase/migrations/…_coach_groups.sql. The calls and the sums: groups.js. */
const GR = { list: null, mem: [], unread: {}, open: '', go: '', one: {}, busy: false, libPick: new Set() };
const grOn = () => libOn();
const grApi = async () => groupsApi(await supabaseClient());
const GR_COLOURS = [
  ['ember', 'Ember'],
  ['gold', 'Gold'],
  ['good', 'Green'],
  ['ice', 'Blue'],
  ['primary', 'Forest'],
];
const grCol = g => (GR_COLOURS.some(c => c[0] === g.colour) ? g.colour : 'ember');

/* ---------- the ways to travel, drawn in Ember's own line style ---------- */
const WAY_SVG = {
  foot: '<path d="M8.5 3.5c1.6 0 2.4 1.9 2.4 4.2s-1 4.3-2.4 4.3-2.4-2-2.4-4.3.8-4.2 2.4-4.2z"/><path d="M6.8 14.6h3.4"/><path d="M15.5 8.5c1.6 0 2.4 1.9 2.4 4.2s-1 4.3-2.4 4.3-2.4-2-2.4-4.3.8-4.2 2.4-4.2z"/><path d="M13.8 19.6h3.4"/>',
  bike: '<circle cx="6" cy="16" r="3.6"/><circle cx="18" cy="16" r="3.6"/><path d="M6 16l3.6-7h5.6L18 16"/><path d="M9.6 9l3.4 7H6"/><path d="M12.6 6h2.6"/>',
  horse:
    '<path d="M7 20.5v-8.2a5 5 0 0 1 10 0v8.2"/><path d="M4.8 20.5h4.4M14.8 20.5h4.4"/><path d="M8.6 10.6h.01M15.4 10.6h.01M8 14.6h.01M16 14.6h.01"/>',
  train:
    '<rect x="6" y="3" width="12" height="14" rx="3"/><path d="M6 10.5h12"/><path d="M9.5 13.8h.01M14.5 13.8h.01"/><path d="M9 21l2-4M15 21l-2-4"/>',
  balloon:
    '<path d="M12 2.8a6.6 6.6 0 0 0-6.6 6.6c0 3.7 3.6 6.6 5.1 8.1h3c1.5-1.5 5.1-4.4 5.1-8.1A6.6 6.6 0 0 0 12 2.8z"/><path d="M12 2.8c-1.8 2.2-2.6 4.6-2.6 6.6s.9 5 2.6 8.1M12 2.8c1.8 2.2 2.6 4.6 2.6 6.6s-.9 5-2.6 8.1"/><path d="M10.6 17.5v3.2h2.8v-3.2"/>',
};
const wayIcon = (key, cls = '') =>
  `<svg class="way ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${WAY_SVG[key] || WAY_SVG.foot}</svg>`;
const wayOf = kept => bestWay([kept || 0]);

/* ---------- the journey map: Ember's own drawing of the route ---------- */
/* The route is drawn through where its stops really are (groups.js, ROUTES), flattened onto the card, so the Wild
   Atlantic Way runs up the west coast and Hadrian's Wall runs across. A route with no positions keeps a shape of its
   own (a road that winds, or a climb). It is a picture: the stops sit at their share of the journey's own finish. */
const MAP_W = 640,
  MAP_H = 190;
const mapPt = t => {
  const x = 30 + t * (MAP_W - 60),
    y = MAP_H / 2 + 34 * Math.sin(t * Math.PI * 2.4 + 0.4);
  return [x, y];
};
const GEOM = {};
/* a route's stops as points in a box: { W, H, pts, road } */
function routeGeom(key) {
  if (GEOM[key]) return GEOM[key];
  const r = routeOf(key);
  if (r.shape === 'wave')
    return (GEOM[key] = {
      W: MAP_W,
      H: MAP_H,
      wave: true,
      pts: r.at.map(mapPt),
      road: Array.from({ length: 81 }, (_, i) => mapPt(i / 80)),
    });
  let raw;
  if (r.ll) {
    const lat0 = r.ll.reduce((n, p) => n + p[0], 0) / r.ll.length,
      k = Math.cos((lat0 * Math.PI) / 180);
    raw = r.ll.map(p => [p[1] * k, -p[0]]);
  } else raw = r.at.map((t, i) => [t, -Math.pow(t, 0.9) - (i % 2 ? 0.08 : 0)]); // a climb: up, with switchbacks
  const xs = raw.map(p => p[0]),
    ys = raw.map(p => p[1]),
    x0 = Math.min(...xs),
    y0 = Math.min(...ys),
    sx = Math.max(1e-6, Math.max(...xs) - x0),
    sy = Math.max(1e-6, Math.max(...ys) - y0),
    tall = sy / sx > 1.1,
    W = tall ? 420 : 520,
    padX = 26,
    padY = 30,
    inW = W - padX * 2,
    inH = Math.max(110, Math.min(tall ? 470 : 300, inW * (sy / sx))),
    sc = Math.min(inW / sx, inH / sy),
    ox = padX + (inW - sx * sc) / 2,
    oy = padY + (inH - sy * sc) / 2,
    pts = raw.map(p => [ox + (p[0] - x0) * sc, oy + (p[1] - y0) * sc]);
  return (GEOM[key] = { W, H: inH + padY * 2, pts, road: pts });
}
/* the point a share of the way along the route */
function routeAt(key, t) {
  const r = routeOf(key),
    g = routeGeom(key);
  if (g.wave) return mapPt(t);
  t = Math.max(0, Math.min(1, t));
  let i = 0;
  while (i < r.at.length - 2 && t > r.at[i + 1]) i++;
  const span = r.at[i + 1] - r.at[i] || 1,
    f = Math.max(0, Math.min(1, (t - r.at[i]) / span)),
    a = g.pts[i],
    b = g.pts[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}
const pathOf = pts => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
/**
 * The route, its stops and the members on it. `people` is [{ km, way, me, name }]: drawn as markers, those close
 * together nudged apart, with no names or figures beside anyone but the person looking. The start, the finish and,
 * for the person looking, the last stop reached and the next are named on the map; every stop is named on hover and
 * in the stamps.
 */
function grMap(ch, finish, people, opts = {}) {
  const key = routeOf(ch.route) === ROUTES[ch.route] ? ch.route : 'waw',
    g = routeGeom(key),
    marks = landmarks(ch, finish),
    me = people.find(p => p.me),
    tr = me ? Math.min(1, Math.max(0, me.km / finish)) : 0,
    last = marks.length - 1,
    named = new Set([0, last]);
  if (me) {
    const past = marks.filter(m => m.km <= me.km).pop(),
      nx = marks.find(m => m.km > me.km);
    if (past) named.add(past.i);
    if (nx) named.add(nx.i);
  }
  const placed = [],
    lbl = m => {
      const [x, y] = g.pts[m.i],
        got = me && me.km >= m.km;
      let text = '';
      if (named.has(m.i)) {
        if (g.wave) {
          const up = m.i % 2 === 1,
            anchor = m.i === 0 ? 'start' : m.i === last ? 'end' : 'middle';
          text = `<path d="M${x} ${y} V${up ? y - 26 : y + 26}"/><text x="${x + (m.i === 0 ? -6 : m.i === last ? 6 : 0)}" y="${up ? y - 32 : y + 40}" text-anchor="${anchor}">${esc(m.name)}</text>`;
        } else {
          // the name goes on the side away from the road out of (or into) the stop, where there is room for it
          const nb = g.pts[m.i < last ? m.i + 1 : m.i - 1] || [x, y],
            room = 9 * m.name.length,
            away = nb[0] > x ? 'left' : 'right',
            right = away === 'right' ? x + room < g.W + 10 : x - room < -10,
            off = me && Math.abs(me.km - m.km) < finish * 0.02 ? 20 : 12,
            ty = y + 4;
          // a name too close to one already written is left to the stamps, the start and the finish first
          if (!placed.some(q => Math.abs(q[1] - ty) < 26 && Math.abs(q[0] - x) < 170)) {
            placed.push([x, ty]);
            text = `<text x="${right ? x + off : x - off}" y="${ty}" text-anchor="${right ? 'start' : 'end'}">${esc(m.name)}</text>`;
          }
        }
      }
      return `<g class="jm-mark ${got ? 'got' : ''} ${named.has(m.i) ? '' : 'sm'}"><title>${esc(m.name)}</title><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${named.has(m.i) ? 4.5 : 3}"/>${text}</g>`;
    },
    order = [0, last, ...[...named].filter(i => i !== 0 && i !== last), ...marks.map(m => m.i)],
    drawn = new Set(),
    labels = order
      .filter(i => !drawn.has(i) && drawn.add(i))
      .map(i => lbl(marks[i]))
      .join(''),
    shown = people
      .map(p => ({ ...p, t: Math.min(1, Math.max(0, p.km / finish)) }))
      .sort((a, b) => a.t - b.t || (a.me ? 1 : -1)),
    near = [];
  const dots = shown
    .map(p => {
      let [x, y] = routeAt(key, p.t);
      // a marker too close to one already drawn sits a little to one side of the road
      const n = near.filter(q => Math.abs(q[0] - x) < 22 && Math.abs(q[1] - y) < 22).length;
      if (n) y += (n % 2 ? -1 : 1) * Math.ceil(n / 2) * 20;
      near.push([x, y]);
      const w = p.way ? wayOf(p.way) : null;
      return `<g class="jm-p ${p.me ? 'me' : ''}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><title>${esc(p.name || '')}${w ? ', ' + esc(w.label.toLowerCase()) + ' this week' : ''}</title><circle r="13"/>${w ? `<g transform="translate(-8 -8) scale(.6667)">${WAY_SVG[w.key]}</g>` : '<circle r="3" class="dot"/>'}</g>`;
    })
    .join('');
  let dd = '';
  if (me && tr > 0) {
    if (g.wave) {
      const done = g.road.filter((p, i) => i / 80 <= tr);
      dd = done.length > 1 ? pathOf(done) : '';
    } else {
      const r = routeOf(key),
        upto = g.pts.filter((p, i) => r.at[i] <= tr);
      dd = pathOf([...upto, routeAt(key, tr)]);
    }
  }
  return `<svg class="jmap ${g.wave ? '' : 'geo'} ${g.H > g.W ? 'tall' : ''} ${opts.cls || ''}" viewBox="0 0 ${g.W} ${Math.round(g.H)}" role="img" aria-label="${esc(opts.label || 'The journey, ' + routeOf(key).name)}"><path class="jm-road" d="${pathOf(g.road)}"/>${dd ? `<path class="jm-done" d="${dd}"/>` : ''}${labels}${dots}</svg>`;
}
/* a small drawing of a route, for the pickers: its road alone */
function routeThumb(key) {
  const g = routeGeom(key),
    s = 40 / Math.max(g.W, g.H),
    ox = (44 - g.W * s) / 2,
    oy = (44 - g.H * s) / 2;
  return `<svg class="jm-thumb" viewBox="0 0 44 44" aria-hidden="true"><path d="${pathOf(g.road.map(p => [ox + p[0] * s, oy + p[1] * s]))}"/></svg>`;
}
/* a route from end to end in words; a loop says so */
const routeSpan = r => {
  const a = r.marks[0],
    b = r.marks[r.marks.length - 1];
  return /^Back in /.test(b) ? 'A loop from ' + a : a + ' to ' + b;
};
/* the route's name inside a sentence */
const routeIn = r => r.name.replace(/^The /, 'the ');
/* the routes as a choice, under Ireland and Britain: options for a select, or a list of buttons with drawings.
   A route further afield (the Camino) is for Ember's own challenges, so only an admin's form asks for `all` */
const routeAreas = all => ROUTE_AREAS.filter(([a]) => all || a !== 'eu');
const routeOptions = (sel, all = false) =>
  routeAreas(all)
    .map(
      ([a, label]) =>
        `<optgroup label="${label}">${Object.entries(ROUTES)
          .filter(([, r]) => r.area === a)
          .map(([k, r]) => `<option value="${k}" ${sel === k ? 'selected' : ''}>${esc(r.name)}</option>`)
          .join('')}</optgroup>`,
    )
    .join('');
const routePick = (sel, act) =>
  routeAreas(false)
    .map(
      ([a, label]) =>
        `<div class="jr-area"><h3 class="small muted">${label}</h3>${Object.entries(ROUTES)
          .filter(([, r]) => r.area === a)
          .map(
            ([k, r]) =>
              `<button class="chk jr-route" data-act="${act}" data-r="${k}" aria-pressed="${sel === k}">${routeThumb(k)}<span><b>${esc(r.name)}</b><small class="muted" style="display:block;font-weight:400">${routeSpan(r) === r.name ? '' : esc(routeSpan(r)) + ', '}${r.marks.length} stamps</small></span><span class="tb"></span></button>`,
          )
          .join('')}</div>`,
    )
    .join('');
/* who is on which stretch, by the names they chose: the map in words, with no figures and no order within */
function grStretches(ch, finish, people) {
  const marks = landmarks(ch, finish),
    rows = [];
  for (let i = 0; i < marks.length; i++) {
    const lo = marks[i].km,
      hi = i + 1 < marks.length ? marks[i + 1].km : Infinity,
      here = people.filter(p => (i === marks.length - 1 ? p.km >= lo : p.km >= lo && p.km < hi));
    if (!here.length) continue;
    const where =
      i === marks.length - 1
        ? 'Finished at ' + marks[i].name
        : 'Past ' + marks[i].name + ', on to ' + marks[i + 1].name;
    rows.push(
      `<div class="jm-row"><span class="tiny muted">${esc(where)}</span><span class="jm-names">${here
        .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
        .map(
          p =>
            `<span class="jm-n ${p.me ? 'me' : ''}">${p.way ? wayIcon(wayOf(p.way).key) : ''}${esc(p.me ? (p.name || 'You') + ' (you)' : p.name || 'Member')}</span>`,
        )
        .join('')}</span></div>`,
    );
  }
  return rows.reverse().join('');
}
/* the legend: what each habit earns */
const grLegend = (counts, own = false) =>
  `<div class="jm-legend">${HABITS.filter(h => counts & h.bit)
    .map(
      h =>
        `<span>${wayIcon(h.way)}<b>${esc(h.wayLabel)}</b><small>${esc(own ? ownLabel(h) : h.label)}, ${h.km} km</small></span>`,
    )
    .join(
      '',
    )}<span>${wayIcon('balloon')}<b>Hot air balloon</b><small>Every one of those in a day, ${ALL_KM} km more</small></span></div>`;
const grDayWord = (ch, k) => {
  const n = Math.round((pdate(k).getTime() - pdate(ch.start).getTime()) / 864e5) + 1;
  return n < 1 ? '' : n > ch.days ? 'Finished' : 'Day ' + n + ' of ' + ch.days;
};

/* ================= the coach ================= */
/* Since 7 December 2026 (plan 15 of the coach walkthrough, part two) a group is a chat, and a journey is a row
   of its own (kind 'journey', drawn by 08vl-journeys.js) that may name the chat it was started for (chat_id). */
const grIsJ = g => !!g && g.kind === 'journey';
async function grLoad(force) {
  if (!grOn() || GR.busy || (GR.list && !force)) return;
  GR.busy = true;
  try {
    const api = await grApi();
    GR.list = await api.groups();
    GR.mem = await api.members();
    GR.unread = await api.unread().catch(() => GR.unread || {});
  } catch (e) {
    GR.list = GR.list || [];
  }
  GR.busy = false;
  if (isCoach() && ['groups', 'journeys', 'settings'].includes(S.tab) && !sheets.length) render();
}
/* a chat's posts, who opened it and the reactions; a journey's days */
async function grLoadOne(g) {
  if (!g || g.sample) return;
  const api = await grApi(),
    at = Date.now();
  if (grIsJ(g)) {
    const ch = cleanChallenge(g.challenge);
    GR.one[g.id] = { posts: [], rx: [], seen: [], days: ch ? await api.days(g.id, ch.id) : [], at };
  } else {
    const posts = await api.posts(g.id),
      sr = await api.seenAndReacts(
        g.id,
        posts.map(p => p.id),
      );
    GR.one[g.id] = { posts, ...sr, days: [], at };
  }
  if (
    isCoach() &&
    ((S.tab === 'groups' && GR.open === g.id) || (S.tab === 'journeys' && GR.jopen === g.id)) &&
    !sheets.length
  )
    render();
}
const grMembers = g =>
  g.sample
    ? g.members
    : GR.mem.filter(m => m.group_id === g.id).map(m => ({ ...m, c: libClients().find(c => c.link === m.link_id) }));
const grJoined = g => grMembers(g).filter(m => m.state === 'joined');

/* the samples: sample clients in a sample chat and on a sample journey, invented on this device, never stored or
   sent */
function grSampleMembers(id, cs) {
  return cs.map((c, i) => ({
    group_id: id,
    link_id: c.id,
    state: 'joined',
    name: c.name.split(' ')[0],
    private: id === 'samplej' && i === 4,
    // the fourth sample joined the chat yesterday, so the Overview has someone to welcome
    joined_at: addDays(today(), i === 3 && id === 'sample' ? -1 : -20) + 'T12:00:00Z',
    c,
  }));
}
function grSample() {
  const cs = clientList().filter(c => c.kind === 'sample');
  if (!cs.length) return null;
  const start = addDays(weekStart(today()), -14);
  return {
    id: 'sample',
    sample: true,
    kind: 'chat',
    name: 'January group (Sample)',
    about: 'An invented group chat of your sample clients.',
    colour: 'gold',
    to_all: false,
    closed: false,
    talk: 'all',
    challenge: null,
    members: grSampleMembers('sample', cs),
    one: {
      posts: [
        {
          id: 's2',
          body: 'Halfway week. Whatever got you this far will get you to the Cliffs of Moher. Keep logging, even the messy days.',
          ref: null,
          pinned: false,
          at: addDays(today(), -1) + 'T08:00:00Z',
        },
        {
          id: 's1',
          body: 'Welcome to the January reset. Every habit you keep moves you along the Wild Atlantic Way. Nobody is racing anybody.',
          ref: { k: 'video', url: 'https://www.youtube.com/', n: 'Week one: how the journey works' },
          pinned: true,
          at: start + 'T08:00:00Z',
        },
      ],
      rx: [
        { post_id: 's1', link_id: cs[0].id, kind: 'flame' },
        { post_id: 's1', link_id: (cs[1] || cs[0]).id, kind: 'heart' },
        { post_id: 's2', link_id: cs[0].id, kind: 'up' },
      ],
      seen: cs.slice(0, 3).map(c => ({ link_id: c.id, seen_at: new Date().toISOString() })),
      days: [],
    },
  };
}
function grSampleJ() {
  const cs = clientList().filter(c => c.kind === 'sample');
  if (!cs.length) return null;
  const start = addDays(weekStart(today()), -14),
    ch = cleanChallenge(Object.assign(januaryTemplate(start), { id: 'sample', name: 'January reset (Sample)' })),
    days = [];
  cs.forEach((c, i) => {
    const keen = [0.92, 0.7, 0.45, 0.85, 0.3][i % 5];
    for (let k = start; k <= today(); k = addDays(k, 1)) {
      const r = n => (parseInt(hashStr(c.id + k + n), 36) % 100) / 100;
      // the third sample went quiet four days ago
      if (i === 2 && k > addDays(today(), -4)) continue;
      if (k === today() && r(9) > 0.5) continue;
      let kept = 0;
      if (r(1) < keen + 0.1) kept |= 1;
      if (r(2) < keen) kept |= 2;
      if (r(3) < keen - 0.1) kept |= 4;
      if (r(4) < keen - 0.15) kept |= 8;
      if (kept) days.push({ link_id: c.id, day: k, kept: dayKept(kept, 15), km: dayKm(kept, 15) });
    }
  });
  return {
    id: 'samplej',
    sample: true,
    kind: 'journey',
    chat_id: 'sample',
    name: 'January reset (Sample)',
    about: '',
    colour: 'gold',
    to_all: false,
    closed: false,
    challenge: ch,
    members: grSampleMembers('samplej', cs),
    one: { posts: [], rx: [], seen: [], days },
  };
}
const grAll = () => {
  const s = grSample(),
    j = grSampleJ();
  return (GR.list || []).concat(s ? [s] : [], j ? [j] : []);
};
const grChats = () => grAll().filter(g => !grIsJ(g));
const grJourneys = () => grAll().filter(grIsJ);
const grFind = id => grAll().find(g => g.id === id);
const grOne = g => (g.sample ? g.one : GR.one[g.id]);
/* the journeys started for a chat's members */
const grJourneysOf = g => grJourneys().filter(j => j.chat_id === g.id);

/* ---------- the Group chats page: like Messages, the chats on the left, one open, details folded ---------- */
const GR_SUB =
  'Conversations with several clients at once. Each client says yes first and chooses the name others see.';
const grNewBtn = () =>
  grOn()
    ? `<button class="btn sm ember" data-act="grNew" data-tour="gr.new">${ic('plus')} New group chat</button>`
    : '';
const grFoot = `<p class="tiny muted">Clients join under a name they choose and see each other only by that name. Their food, weight and photos never reach a group chat, and nothing in one goes to Ember AI.</p>`;
const gxDet = () => {
  try {
    return localStorage.getItem('ember:gcDet') === '1';
  } catch (e) {
    return false;
  }
};
A.gxDet = () => {
  try {
    localStorage.setItem('ember:gcDet', gxDet() ? '0' : '1');
  } catch (e) {}
  render();
};
function grPage() {
  if (!grOn() && !grSample())
    return `${libHead('Group chats', '', '')}<p class="empty">Group chats work between real accounts: sign in, and invite a client.</p>`;
  if (grOn() && GR.list === null) grLoad();
  const g = GR.open && grFind(GR.open),
    open = g && !grIsJ(g) ? g : null;
  if (coDesk()) return grChatsDesk(open || grChats()[0]);
  return open ? grChatPhone(open) : grChatsList();
}
function grEmpty() {
  if (grOn() && GR.list === null) return `<p class="empty">Loading your group chats</p>`;
  return `<section class="card stack"><h2>Start your first group chat</h2><p class="small muted">A group chat is a conversation for a set of your clients who join by choice, with files you share. Everyone writes and reacts, or only you write and they react. You can remove anything. A challenge is started on its own, from Challenges, and can be for a chat's members.</p>${grOn() ? `<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn ember" data-act="grNew">${ic('plus')} New group chat</button></div>` : ''}</section>`;
}
/* one row in the list of chats: its name, the last message the device has, what is new */
function grRow(g, cur) {
  const u = GR.unread[g.id] || {},
    d = g.sample ? gcData(g) : GQ.d[g.id] || { msgs: [] },
    last = (d.msgs || []).slice(-1)[0],
    said = last
      ? (last.mine ? 'You: ' : last.name ? last.name + ': ' : '') + (last.body || (last.photo ? 'A photo' : 'A link'))
      : grJoined(g).length + ' joined' + (g.to_all ? ' · for everyone' : '');
  return `<button class="mx-t gx-t" data-act="grOpen" data-id="${g.id}" aria-current="${!!cur}"><span class="av sm gx-av c-${grCol(g)}">${esc(initials(g.name.replace(/\(Sample\)/, '')))}</span><span class="grow" style="min-width:0"><span class="row" style="gap:6px"><b class="ell">${esc(g.name)}</b>${g.closed ? '<span class="pill">Closed</span>' : ''}</span><span class="small muted ell" style="display:block">${esc(said)}</span></span>${u.reports ? '<span class="pill bad">Reported</span>' : ''}${u.new ? `<span class="pill ember">${u.new}</span>` : ''}</button>`;
}
function grChatHead(g) {
  const j = grJourneysOf(g)[0],
    det = coDesk() ? gxDet() : GQ.tab === 'details';
  return `<div class="gx-h"><span class="grow" style="min-width:0"><span class="row" style="gap:6px"><b class="gx-n ell">${esc(g.name)}</b>${g.sample ? '<span class="pill gold">Sample</span>' : ''}</span><span class="small muted" style="display:block">${grJoined(g).length} joined · ${g.talk === 'coach' ? 'only you write' : 'everyone writes'}</span></span>${j ? `<button class="pill gx-j" data-act="jrOpen" data-id="${j.id}">${wayIcon('train')}<span class="ell">${esc(j.name)}</span></button>` : ''}${
    coDesk()
      ? `<button class="btn sm ghost" data-act="gxDet" aria-pressed="${det}" data-tour="gr.details">${ic('users')} Details</button>`
      : `<button class="btn sm ghost" data-act="gcTab" data-t="${det ? 'chat' : 'details'}" aria-pressed="${det}">${det ? ic('chat') + ' Chat' : ic('users') + ' Details'}</button>`
  }</div>`;
}
const grBanners = g =>
  `${g.sample ? `<div class="banner">${ic('users')}<span>A sample group chat of your sample clients, with invented messages. Nothing here is stored or sent.</span></div>` : ''}${g.closed ? `<div class="banner">${ic('lock')}<span>This chat is closed: members can read it and nothing new is written. <button class="link" data-act="grClose" data-id="${g.id}">Open it again</button></span></div>` : ''}`;
function grChatsDesk(g) {
  const cs = grChats();
  if (!g || !cs.length) return `${cdHead('Group chats', GR_SUB, grNewBtn())}${grEmpty()}${grFoot}`;
  GR.open = g.id;
  GQ.side = 'coach';
  if (!grOne(g) && !g.sample) grLoadOne(g).catch(() => {});
  const det = gxDet();
  return `${cdHead('Group chats', GR_SUB, grNewBtn())}<div class="gx ${det ? 'det' : ''}"><div class="mx-l card gx-l" data-tour="gr.list">${cs.map(x => grRow(x, x.id === g.id)).join('')}</div><div class="gx-c">${grChatHead(g)}${grBanners(g)}${gcChatHtml(g, 'coach')}</div>${det ? `<div class="gx-s stack">${grDetails(g)}</div>` : ''}</div>`;
}
function grChatsList() {
  const cs = grChats();
  return `${libHead('Group chats', GR_SUB, grNewBtn())}${cs.length ? `<div class="card gx-pl" data-tour="gr.list">${cs.map(g => grRow(g, false)).join('')}</div>` : grEmpty()}${grFoot}`;
}
function grChatPhone(g) {
  GQ.side = 'coach';
  if (!grOne(g) && !g.sample) grLoadOne(g).catch(() => {});
  const t = GQ.tab === 'details' ? 'details' : 'chat';
  return `<div class="gr-pg"><button class="link" data-act="grBack" style="align-self:flex-start">${ic('chev-l')} Group chats</button>${grChatHead(g)}${grBanners(g)}${t === 'chat' ? gcChatHtml(g, 'coach') : `<div class="stack">${grDetails(g)}</div>`}</div>`;
}
/* the details beside a chat: members, who writes, files, the journeys for these members, and the chat itself */
function grDetails(g) {
  const js = grJourneysOf(g);
  return `${grMembersCard(g)}
  <section class="card stack"><h2>Who writes</h2>${
    g.sample
      ? '<p class="small muted">Everyone, in the sample.</p>'
      : segHtml(
          'grTalkNow',
          [
            ['all', 'Everyone'],
            ['coach', 'Only you'],
          ],
          g.talk === 'coach' ? 'coach' : 'all',
        )
  }<small class="muted">With Only you, members read and react.</small></section>
  ${gcRhythmHtml(g)}
  ${gcFilesHtml(g)}
  <section class="card stack"><h2>Challenge</h2>${js.length ? js.map(j => `<button class="crow gx-jr" data-act="jrOpen" data-id="${j.id}">${wayIcon('train')}<span class="grow"><b>${esc(j.name)}</b><small class="muted" style="display:block">${esc(jrWhen(j))}</small></span>${ic('chev-r')}</button>`).join('') : '<p class="small muted">No challenge for these members yet.</p>'}${g.sample ? '' : `<button class="btn sm ghost" data-act="jrNew" data-chat="${g.id}" style="align-self:flex-start">${ic('flag')} Start a challenge for them</button>`}</section>
  ${g.sample ? '' : `<section class="card stack"><h2>The chat</h2><p class="small muted">Members who joined see new messages in their Messages, and each can mute the chat.</p><div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn sm ghost" data-act="grEdit" data-id="${g.id}">${ic('edit')} Rename</button><button class="btn sm ghost" data-act="grClose" data-id="${g.id}">${ic('lock')} ${g.closed ? 'Open it again' : 'Close it'}</button><button class="btn sm ghost" data-act="grDel" data-id="${g.id}">${ic('trash')} Delete</button></div></section>`}`;
}
SEG.grTalkNow = async v => {
  const g = grFind(GR.open);
  if (!g || g.sample) return;
  try {
    await (await grApi()).groupSet(g.id, { talk: v });
    await grLoad(true);
    toast(v === 'coach' ? 'Only you write now; members react' : 'Everyone can write now', 'good');
  } catch (e) {
    toast('That did not save. Check your connection and try again.');
  }
};
A.grOpen = ({ id }) => {
  if (!isCoach()) return A.grClient({ id });
  const g = grFind(id);
  if (grIsJ(g)) return A.jrOpen({ id });
  GR.go = id;
  GQ.tab = 'chat';
  A.tab({ tab: 'groups' });
  if (g && !g.sample) grLoadOne(g).catch(() => {});
};
A.grBack = () => {
  GR.open = '';
  GQ.tab = 'chat';
  render();
};

/* ---------- a journey's days, added up for the coach: everyone, private travellers too ---------- */
function grTally(g, ch, one) {
  const by = {};
  for (const r of (one && one.days) || []) {
    const t = (by[r.link_id] = by[r.link_id] || { km: 0, days: 0, last: '', week: 0 });
    t.km += r.km;
    if (r.km > 0) t.days++;
    if (r.day > t.last && r.km > 0) t.last = r.day;
    if (r.day >= weekStart(today())) t.week |= r.kept;
  }
  return by;
}
/* when a journey is over: who finished, who stopped early and who never set off, for the coach alone */
function grSummary(g, ch, joined, by, finish) {
  const end = challengeEnd(ch),
    t = m => by[m.link_id] || { km: 0, days: 0, last: '' },
    done = joined.filter(m => t(m).km >= finish),
    never = joined.filter(m => !t(m).days),
    early = joined.filter(m => t(m).days && t(m).km < finish && t(m).last < addDays(end, -3)),
    said = grMembers(g).filter(m => m.state === 'declined').length,
    names = list => list.map(m => esc(m.name)).join(', '),
    row = (label, list) =>
      `<div class="between small"><span class="muted">${label}</span><b>${list.length}</b></div>${list.length ? `<p class="tiny muted" style="margin-top:-6px">${names(list)}</p>` : ''}`;
  return `<section class="card stack gr-sum" id="grSum"><h2>How it went</h2>${row(ch.mode === 'together' ? 'Joined' : 'Reached the finish', ch.mode === 'together' ? joined : done)}${row('Stopped more than three days before the end', early)}${row('Joined but never set off', never)}${said ? `<div class="between small"><span class="muted">Said no when asked</span><b>${said}</b></div>` : ''}<p class="tiny muted">For you alone: members are never shown who finished. A word to someone who stopped goes to them on their own.</p></section>`;
}

/* ---------- members of a chat ---------- */
function grMembersCard(g) {
  const ms = grMembers(g),
    row = m => {
      const real = m.c ? m.c.name : 'A former client';
      return `<div class="crow gr-m" style="cursor:default"><span class="av">${esc(initials(m.name || real))}</span><span class="grow"><span class="row" style="gap:4px 6px;flex-wrap:wrap"><b class="ell">${esc(m.state === 'joined' ? m.name : real)}</b>${m.state === 'joined' && m.name !== real ? `<span class="small muted ell">${esc(real)}</span>` : ''}${m.state === 'asked' ? '<span class="pill">Not answered</span>' : m.state === 'declined' ? '<span class="pill">Said no</span>' : ''}${m.state === 'joined' && m.silenced_until && new Date(m.silenced_until).getTime() > Date.now() ? '<span class="pill bad">Paused</span>' : ''}</span></span><span class="row" style="gap:6px">${!g.sample && m.state === 'joined' ? `<button class="icon-btn" data-act="grSilence" data-g="${g.id}" data-l="${m.link_id}" aria-label="Pause ${esc(real)}'s messages">${ic('lock')}</button>` : ''}${!g.sample ? `<button class="icon-btn" data-act="grRemove" data-g="${g.id}" data-l="${m.link_id}" aria-label="Take ${esc(real)} out">${ic('x')}</button>` : ''}</span></div>`;
    };
  const order = { joined: 0, asked: 1, declined: 2 };
  return `<section class="card" style="padding:12px 14px 4px"><div class="between"><h2>Members</h2><span class="row" style="gap:8px"><span class="muted small">${grJoined(g).length} joined</span>${g.sample ? '' : `<button class="link" data-act="grAsk" data-id="${g.id}">Ask more</button>`}</span></div>${
    ms.length
      ? ms
          .slice()
          .sort((a, b) => order[a.state] - order[b.state] || (a.name || '').localeCompare(b.name || ''))
          .map(row)
          .join('')
      : `<p class="empty">Nobody asked yet.${g.to_all ? ' Everyone is asked the next time they open the app.' : ''}</p>`
  }<p class="tiny muted" style="margin:8px 0">Only you see real names. Members see each other's chosen names.</p></section>`;
}
A.grRemove = ({ g, l }) =>
  openSheet(
    `${sh('Take them out?')}<div class="sheet-b"><p class="small">${grIsJ(grFind(g)) ? 'They stop seeing the challenge, and their distance leaves it.' : 'They stop seeing the chat. What they wrote stays, shown as from a former member.'} You can ask them again later.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Keep them</button><button class="btn bad" data-act="grRemoveGo" data-g="${g}" data-l="${l}">Take them out</button></div>`,
  );
A.grRemoveGo = async ({ g, l }) => {
  closeSheet();
  await (await grApi()).remove(g, l).catch(() => toast('That did not save. Check your connection and try again.'));
  await grLoad(true);
  await grLoadOne(grFind(g));
};

/* ---------- making and changing a chat: one step ---------- */
function grEditor(g) {
  const cs = libClients(),
    on = new Set(g ? grMembers(g).map(m => m.link_id) : []);
  GR.ed = {
    id: g ? g.id : '',
    colour: g ? grCol(g) : 'ember',
    all: g ? g.to_all : false,
    pick: new Set(),
    talk: g && g.talk === 'coach' ? 'coach' : 'all',
  };
  openSheet(
    g
      ? `${sh('Rename the chat')}<div class="sheet-b stack">
    <label class="f">Name<input class="inp" id="grN" maxlength="40" value="${esc(g.name)}"></label>
    <label class="f">What it is for, optional<textarea class="inp" id="grA" rows="2" maxlength="300">${esc(g.about || '')}</textarea></label>
    <p class="tiny muted">A chat's name says something about the people in it, so keep health conditions out of it.</p>
    </div><div class="sheet-f"><button class="btn" data-act="grSave">Save</button></div>`
      : `${sh('New group chat')}<div class="sheet-b stack">
    <label class="f">Name<input class="inp" id="grN" maxlength="40" placeholder="Strength club"></label>
    <div class="f">Who is in it${segHtml(
      'grWho',
      [
        ['some', 'Clients I choose'],
        ['all', 'Everyone'],
      ],
      'some',
    )}</div>
    <div id="grPick">${grPickHtml(cs, on)}</div>
    <div class="f">Who writes${segHtml(
      'grTalk',
      [
        ['all', 'Everyone'],
        ['coach', 'Only you'],
      ],
      'all',
    )}<small class="muted">With Only you it is for announcements: members read and react. You can change it at any time.</small></div>
    <p class="tiny muted">Each client is asked first and joins under a name they choose; nobody is put in a chat without saying yes. Keep health conditions out of the name. A challenge is started on its own, from Challenges.</p>
    </div><div class="sheet-f"><button class="btn ember" data-act="grSave">Make the chat</button></div>`,
    true,
  );
}
/* the clients to tick, with a tag to tick everyone who has it */
function grPickHtml(cs, on, ed = GR.ed) {
  if (ed.all) return `<p class="small muted">Every client you have now, and each new one, is asked.</p>`;
  if (!cs.length)
    return `<p class="small muted">Nobody to ask yet: invite a client first. Sample clients cannot join a real group chat or challenge.</p>`;
  const tags = coAllTags().filter(t => cs.some(c => coTagsOf(c).includes(t)));
  return `${tags.length ? `<div class="row gx-tags" style="gap:6px;flex-wrap:wrap"><span class="small muted">Tick a tag:</span>${tags.map(t => `<button class="pill tag" data-act="grTag" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}<div class="stack gr-pick">${cs
    .map(c =>
      on.has(c.link)
        ? `<div class="chk" aria-disabled="true"><span class="tb">${ic('check')}</span><span>${esc(c.name)}<small class="muted" style="display:block;font-weight:400">Asked already</small></span></div>`
        : `<button class="chk" data-act="grPickOne" data-l="${c.link}" aria-pressed="${ed.pick.has(c.link)}"><span class="tb"></span><span>${esc(c.name)}${tagPills(c)}</span></button>`,
    )
    .join('')}</div>`;
}
A.grNew = () => grEditor(null);
A.grEdit = ({ id }) => grEditor(grFind(id));
SEG.grTalk = v => {
  GR.ed.talk = v;
};
SEG.grWho = v => {
  GR.ed.all = v === 'all';
  const g = GR.ed.id && grFind(GR.ed.id);
  $('#grPick').innerHTML = grPickHtml(libClients(), new Set(g ? grMembers(g).map(m => m.link_id) : []));
};
A.grPickOne = ({ l }, el) => {
  const p = GR.ed.pick;
  if (p.has(l)) p.delete(l);
  else p.add(l);
  el.setAttribute('aria-pressed', String(p.has(l)));
};
A.grTag = ({ t }) => {
  const ed = GR.ed;
  for (const c of libClients()) if (coTagsOf(c).includes(t)) ed.pick.add(c.link);
  $$('#grPick [data-act="grPickOne"]').forEach(b => b.setAttribute('aria-pressed', String(ed.pick.has(b.dataset.l))));
};
A.grSave = async (_, el) => {
  const ed = GR.ed,
    name = $('#grN').value.trim(),
    about = $('#grA') ? $('#grA').value.trim() : '';
  if (name.length < 2) return toast('Give the chat a name');
  el.disabled = true;
  try {
    const api = await grApi();
    let id = ed.id;
    if (id) await api.groupSet(id, { name, about });
    else id = (await api.groupAdd({ name, about, colour: ed.colour, to_all: ed.all, talk: ed.talk })).id;
    if (!ed.id && !ed.all && ed.pick.size) await api.ask(id, [...ed.pick]);
    await grLoad(true);
    closeSheet();
    GR.go = id;
    A.tab({ tab: 'groups' });
    grLoadOne(grFind(id)).catch(() => {});
    toast(ed.id ? 'Saved' : ed.pick.size || ed.all ? 'Chat made, and your clients asked' : 'Chat made', 'good');
  } catch (e) {
    el.disabled = false;
    toast('That did not save. Check your connection and try again.');
  }
};
A.grAsk = ({ id }) => {
  const g = grFind(id);
  if (!g) return;
  GR.ed = { id, colour: grCol(g), all: false, pick: new Set(), askOnly: true };
  openSheet(
    `${sh('Ask clients to ' + g.name)}<div class="sheet-b stack">${g.to_all ? `<p class="small muted">Everyone is asked already.</p>` : grPickHtml(libClients(), new Set(grMembers(g).map(m => m.link_id)))}</div><div class="sheet-f"><button class="btn ember" data-act="grAskGo" ${g.to_all ? 'disabled' : ''}>Ask them</button></div>`,
    true,
  );
};
A.grAskGo = async (_, el) => {
  const ed = GR.ed;
  if (!ed.pick.size) return toast('Pick someone first');
  el.disabled = true;
  await (
    await grApi()
  )
    .ask(ed.id, [...ed.pick])
    .catch(() => toast('That did not save. Check your connection and try again.'));
  closeSheet();
  await grLoad(true);
  toast('Asked', 'good');
};
A.grClose = async ({ id }) => {
  const g = grFind(id);
  if (!g || g.sample) return;
  await (
    await grApi()
  )
    .groupSet(id, { closed: !g.closed })
    .catch(() => toast('That did not save. Check your connection and try again.'));
  closeAll();
  await grLoad(true);
  toast(
    g.closed
      ? 'Open again'
      : grIsJ(g)
        ? 'Closed. Members can still see it; no day is counted.'
        : 'Closed. Members can still read it.',
  );
};
A.grDel = ({ id }) =>
  openSheet(
    `${sh(grIsJ(grFind(id)) ? 'Delete the challenge?' : 'Delete the chat?')}<div class="sheet-b"><p class="small">${grIsJ(grFind(id)) ? "The map and everyone's distance go for everyone, and it cannot be brought back. To keep it for them to look back on, close it instead." : 'Its messages, photos, files list and reactions go for everyone, and it cannot be brought back. A challenge started for its members stays. To keep it readable instead, close it.'}</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Keep it</button><button class="btn bad" data-act="grDelGo" data-id="${id}">Delete</button></div>`,
  );
A.grDelGo = async ({ id }) => {
  const api = await grApi(),
    j = grIsJ(grFind(id));
  // the photos posted in a chat go first, so none is left in the store without its chat
  const ph = j
    ? []
    : await api
        .chat(id)
        .then(v => (v.msgs || []).map(m => m.photo).filter(Boolean))
        .catch(() => []);
  await api.photosDel(ph).catch(() => {});
  await api.groupDel(id).catch(() => toast('That did not delete. Check your connection and try again.'));
  closeAll();
  if (j) GR.jopen = '';
  else GR.open = '';
  await grLoad(true);
  render();
  toast(j ? 'Challenge deleted' : 'Chat deleted');
};

/* ---------- changing a journey's route, dates and what counts ---------- */
const grNextMonday = () => {
  const ws = weekStart(today());
  return ws === today() ? ws : addDays(ws, 7);
};
A.grCh = ({ id }) => {
  const g = grFind(id);
  if (!g || g.sample || !grIsJ(g)) return;
  const ch = cleanChallenge(g.challenge);
  if (!ch) return;
  GR.ch = { id, counts: ch.counts, mode: ch.mode, keep: ch.id };
  openSheet(
    `${sh('Change the challenge')}<div class="sheet-b stack" id="grChB">
    <label class="f">Name<input class="inp" id="gcN" maxlength="40" value="${esc(g.name)}"></label>
    <label class="f">Route<select class="inp" id="gcR" data-on="grChMax">${routeOptions(ch.route)}</select></label>
    <div class="grid2"><label class="f">Starts<input class="inp" type="date" id="gcS" value="${esc(ch.start)}"></label><label class="f">Days<input class="inp" id="gcD" inputmode="numeric" value="${ch.days}" data-on="grChMax"></label></div>
    <div class="f">What counts, once a day each<div class="stack">${HABITS.map(h => `<button class="chk" data-act="grChCount" data-b="${h.bit}" aria-pressed="${!!(ch.counts & h.bit)}"><span class="tb"></span><span>${wayIcon(h.way)} ${esc(h.label)}<small class="muted" style="display:block;font-weight:400">${esc(h.wayLabel)}, ${h.km} km</small></span></button>`).join('')}</div></div>
    <label class="f">Finish, in km<input class="inp" id="gcF" inputmode="numeric" value="${ch.finish}"><small class="muted" id="gcMax"></small></label>
    <div class="f">How they travel${segHtml(
      'grChMode',
      [
        ['own', 'Each to their own finish'],
        ['together', 'Together, one finish'],
      ],
      ch.mode,
    )}</div>
    <p class="tiny muted">Days already counted stay, worked out again by the database for what counts now.</p>
    </div><div class="sheet-f"><button class="btn" data-act="grChSave">Save</button></div>`,
    true,
  );
  I.grChMax();
};
I.grChMax = () => {
  const days = Math.max(7, Math.min(90, Number($('#gcD').value) || 28)),
    max = days * dayMax(GR.ch.counts);
  $('#gcMax').textContent =
    `Every day kept would reach ${fmt(max)} km. Around two thirds of that lets someone miss days and still finish.`;
};
A.grChCount = ({ b }, el) => {
  GR.ch.counts ^= Number(b);
  el.setAttribute('aria-pressed', String(!!(GR.ch.counts & Number(b))));
  I.grChMax();
};
SEG.grChMode = v => {
  GR.ch.mode = v;
};
A.grChSave = async (_, el) => {
  const c = GR.ch,
    name = $('#gcN').value.trim();
  if (!(c.counts & 15)) return toast('Pick at least one habit to count');
  if (name.length < 2) return toast('Give the challenge a name');
  const ch = cleanChallenge({
    id: c.keep,
    name,
    route: $('#gcR').value,
    start: $('#gcS').value,
    days: $('#gcD').value,
    finish: $('#gcF').value,
    counts: c.counts,
    mode: c.mode,
  });
  if (!ch) return toast('Pick a start date');
  el.disabled = true;
  try {
    await (await grApi()).groupSet(c.id, { name, challenge: ch });
    closeSheet();
    await grLoad(true);
    await grLoadOne(grFind(c.id));
    toast('Challenge saved', 'good');
  } catch (e) {
    el.disabled = false;
    toast('That did not save. Check your connection and try again.');
  }
};

/* ================= the client ================= */
const grcOn = () => hasCoach() && Store.durable && !DEMO && !LENS;
async function grcLoad(force) {
  if (!grcOn() || CG.grBusy || (CG.groups && !force && Date.now() - (CG.grAt || 0) < 60000)) return;
  CG.grBusy = true;
  const was = grcKey();
  try {
    const api = await grApi();
    CG.groups = (await api.groupsFor(CG.coach.id)) || [];
    // the calls to come and polls not yet answered, for Hub's Community card (08vn-gcplus.js)
    CG.grAsks = CG.groups.some(g => g.state === 'joined' && !grcIsJ(g))
      ? (await api.asksMine().catch(() => [])) || []
      : [];
  } catch (e) {
    CG.groups = CG.groups || [];
  }
  CG.grBusy = false;
  CG.grAt = Date.now();
  coachSpaceRedraw();
  grPublishSoon();
  /* Today and the chat button are drawn before the list comes back: draw them again when it changes */
  if (grcKey() !== was) {
    if ((S.tab === 'today' || S.tab === 'hub') && !isCoach() && !sheets.length) render();
    else msgFab();
  }
}
const grcKey = () =>
  (CG.groups || [])
    .map(g => [g.id, g.state, g.closed ? 1 : 0, +g.new || 0, g.challenge ? g.challenge.start : ''].join(':'))
    .join('|') +
  '#' +
  (CG.grAsks || []).map(a => a.post + ':' + a.mine).join(',');
const grcList = () => {
  if (grcOn() && (!CG.groups || Date.now() - (CG.grAt || 0) > 60000)) grcLoad();
  return CG.groups || [];
};
/* a group chat or a journey (plan 15): a journey always carries a challenge, a chat never */
const grcIsJ = g => !!g && (g.kind === 'journey' || (!g.kind && !!g.challenge));
/* in the Coach space: journeys to answer first, then the ones joined; group chats are in Messages */
function grClientBlock() {
  const gs = grcList().filter(g => g.state !== 'declined' && grcIsJ(g));
  if (!gs.length) return '';
  return (
    `<div class="grp">Journeys</div>` +
    gs
      .map(g =>
        g.state === 'asked'
          ? `<button class="pstrip hot" data-act="grInvite" data-id="${g.id}">${ic('flag')}<span class="grow"><b>You are invited: ${esc(g.name)}</b><small style="display:block">${g.members ? g.members + ' joined so far. ' : ''}Join under a name you choose</small></span>${ic('chev-r')}</button>`
          : `<button class="pstrip" data-act="grClient" data-id="${g.id}">${ic('flag')}<span class="grow"><b>${esc(g.name)}</b><small style="display:block">${(ch => (ch ? esc(ch.name) + ' · ' + (challengeState(ch, today()) === 'soon' ? 'starts ' + inDate(ch.start) : challengeState(ch, today()) === 'over' ? 'finished' : grDayWord(ch, today())) : g.members + ' members'))(cleanChallenge(g.challenge))}${g.closed ? ' · closed' : ''}</small></span>${ic('chev-r')}</button>`,
      )
      .join('')
  );
}
const grcFind = id => (CG.groups || []).find(g => g.id === id);
/* what joining shares, said before anyone joins */
const grShares = (g, ch) =>
  grcIsJ(g)
    ? `<ul class="small gr-shares"><li>Everyone on the journey sees the name you choose, your marker on the map and how you travel this week. Nothing else about you: not your real name, or the food, weight or photos in your diary.</li><li>${esc(CG.coach.coach_name)} also sees how far you go each day and which of the habits counted.</li><li>You can travel privately: you see your own journey and everyone's, and you are on ${esc(CG.coach.coach_name)}'s map only.</li><li>Only habits count, never weight or calories. You can leave at any time, and your days in the journey go with you.</li></ul>`
    : `<ul class="small gr-shares"><li>${g.talk === 'coach' ? `For now only ${esc(CG.coach.coach_name)} writes here and members react. ` : 'It is a chat: '}everyone in the group sees what you write and the photos you post there, under the name you choose${ch ? ', with your marker on the map and how you travel this week' : ''}. Nothing else about you: not your real name, or the food, weight or photos in your diary.</li>${ch ? `<li>${esc(CG.coach.coach_name)} also sees how far you go each day and which of the habits counted.</li><li>You can travel privately: you see your own journey and the group's, and you are on ${esc(CG.coach.coach_name)}'s map only.</li>` : ''}<li>Be kind. ${esc(CG.coach.coach_name)} can remove any message, and you can report one by pressing and holding it. <a href="terms.html#groups" target="_blank" rel="noopener">The rules for groups</a></li><li>You can leave at any time. Your reactions and your days in the journey go with you; what you wrote stays unless you delete it first.</li></ul>`;
A.grInvite = ({ id }) => {
  const g = grcFind(id);
  if (!g) return;
  const ch = cleanChallenge(g.challenge);
  openSheet(
    `${sh(g.name)}<div class="sheet-b stack">${g.about ? `<p>${esc(g.about)}</p>` : ''}<p class="small muted">From ${esc(CG.coach.coach_name)}${g.members ? ' · ' + g.members + ' joined so far' : ''}.</p>
    ${ch ? `<section class="card stack" style="margin:0"><b>${esc(ch.name)}</b><span class="small muted">${esc(routeOf(ch.route).name)}, ${ch.days} days from ${inDate(ch.start)}. Each habit you keep takes you further, and everyone can reach the finish.</span>${grLegend(ch.counts)}</section>` : ''}
    <div class="grp" style="margin-top:4px">If you join</div>${grShares(g, ch)}
    <label class="f">The name others see<input class="inp" id="gjN" maxlength="24" autocomplete="off" placeholder="A first name or a nickname"></label>
    ${ch ? `<button class="chk" data-act="grPrivTog" aria-pressed="false" id="gjP"><span class="tb"></span><span>Travel privately<small class="muted" style="display:block;font-weight:400">Leave me off the others' map</small></span></button>` : ''}
    </div><div class="sheet-f"><button class="btn ghost" data-act="grNo" data-id="${id}">No thanks</button><button class="btn ember" data-act="grJoin" data-id="${id}">Join</button></div>`,
    true,
  );
};
A.grPrivTog = (_, el) => el.setAttribute('aria-pressed', String(el.getAttribute('aria-pressed') !== 'true'));
A.grJoin = async ({ id }, el) => {
  const name = $('#gjN').value.trim(),
    priv = !!$('#gjP') && $('#gjP').getAttribute('aria-pressed') === 'true';
  if (!name) return toast('Choose the name others will see');
  el.disabled = true;
  try {
    await (await grApi()).answer(id, true, name, priv, false);
    closeSheet();
    await grcLoad(true);
    A.grClient({ id });
    grPublishSoon(0);
  } catch (e) {
    el.disabled = false;
    toast(
      e && e.code === 'name'
        ? 'Choose a name of up to 24 letters'
        : 'That did not work. Check your connection and try again.',
    );
  }
};
A.grNo = async ({ id }) => {
  await (await grApi()).answer(id, false).catch(() => {});
  closeAll();
  await grcLoad(true);
  A.coachSpace();
  toast('You have said no thanks. Your coach can see that.');
};

/* one group, as a member sees it: a page of its own with the chat, the files, the journey and themselves */
A.grClient = ({ id, t }) => {
  const g = grcFind(id);
  if (!g) return;
  if (g.state !== 'joined') return A.grInvite({ id });
  GQ.side = 'me';
  GQ.id = id; // the tabs redraw this one: a journey has no chat to set it
  GQ.tab = t || (grcIsJ(g) ? 'journey' : 'chat');
  openSheet(`${sh(g.name)}<div class="sheet-b stack gc-page" id="grBody">${grClientHtml(g)}</div>`, true);
  const sheet = sheets[sheets.length - 1];
  sheet.classList.add('chat-pg', 'gc-client'); // a page of its own on a phone, like the chat with the coach
  sheet._onClose = () => {
    gcStop();
    GQ.id = '';
    grcLoad(true);
  };
  grcView(id);
};
async function grcView(id) {
  try {
    CG.grView = { ...(CG.grView || {}), [id]: await (await grApi()).view(id) };
    const g = grcFind(id);
    if (g) g.new = 0;
  } catch (e) {
    return;
  }
  if (GQ.tab !== 'chat') grcRedraw(id);
}
function grcRedraw(id) {
  const b = $('#grBody'),
    g = grcFind(id);
  if (!b || !g) return;
  const at = b.scrollTop;
  b.innerHTML = grClientHtml(g);
  b.scrollTop = at;
}
/* this person's own journey in a group's challenge, worked out on the device */
function grMine(ch) {
  const out = [];
  for (let k = ch.start; k <= today() && k <= challengeEnd(ch); k = addDays(k, 1)) {
    const kept = grKept(k);
    if (kept) out.push({ d: k, kept });
  }
  return journeyOf(out, ch.counts, today());
}
function grClientHtml(g) {
  const v = (CG.grView || {})[g.id],
    ch = cleanChallenge(g.challenge),
    j = grcIsJ(g),
    tabs =
      j && ch
        ? [
            ['journey', 'Journey'],
            ['you', 'You'],
          ]
        : [
            ['chat', 'Chat'],
            ['files', 'Files'],
            ['you', 'You'],
          ],
    t = tabs.some(x => x[0] === GQ.tab) ? GQ.tab : tabs[0][0];
  let body = '';
  if (t === 'chat') body = gcChatHtml(g, 'me');
  else if (t === 'files') {
    GQ.id = g.id;
    body = gcFilesHtml(g);
  } else if (t === 'journey') body = grJourneyClient(g, ch, v);
  else
    body = `${g.about ? `<p class="small muted">${esc(g.about)}</p>` : ''}<section class="card stack"><div class="between small"><span class="muted">Your name here</span><b>${esc(g.me)}</b></div>${ch ? `<div class="between small"><span class="muted">On the others' map</span><b>${g.private ? 'No, travelling privately' : 'Yes'}</b></div>` : ''}${j ? '' : `<div class="between small"><span class="muted">New messages marked</span><b>${g.muted ? 'No, muted' : 'Yes'}</b></div>`}<div class="between small"><span class="muted">${j ? 'On the journey' : 'In the chat'}</span><b>${g.members} ${g.members === 1 ? 'member' : 'members'}, and ${esc(CG.coach.coach_name)}</b></div><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-act="grMe" data-id="${g.id}">${ic('edit')} Change</button><button class="btn sm ghost" data-act="grLeave" data-id="${g.id}">Leave</button></div></section><p class="tiny muted">${j ? `Others on the journey see the name you chose, your marker and how you travel this week, never your real name, food, weight or photos from your diary.` : `Others in the chat see the name you chose and what you write here, never your real name, food, weight or photos from your diary. ${esc(CG.coach.coach_name)} can remove any message. Report anything that is not right: press and hold a message.`}</p>`;
  return gcTabs(tabs, t) + body;
}
function grJourneyClient(g, ch, v) {
  const st = challengeState(ch, today()),
    map = (v && v.map) || [],
    members = map.length + ((v && v.private) || 0),
    finish = finishFor(ch, members || 1),
    me = map.find(p => p.me),
    mine = grMine(ch),
    km = me ? me.km : mine.km,
    together = ch.mode === 'together',
    gone = together ? (v ? v.total : km) : km,
    nx = nextMark(ch, gone, finish),
    todayKept = dayKept(grKept(today()), ch.counts),
    earned = WAYS.filter(w => todayKept & w.bit);
  const head = `<div class="between"><h2>${esc(ch.name)}</h2><span class="muted small">${esc(st === 'soon' ? 'starts ' + inDate(ch.start) : st === 'over' ? 'finished' : grDayWord(ch, today()))}</span></div>`;
  const big = together
    ? `<div class="row" style="align-items:baseline;gap:8px"><span class="num" style="font-size:34px;line-height:1">${fmt(gone)}</span><span class="muted">km together, of ${fmt(finish)}</span></div><p class="small">You have added ${fmt(km)} km.</p>`
    : `<div class="row" style="align-items:baseline;gap:8px"><span class="num" style="font-size:34px;line-height:1">${fmt(km)}</span><span class="muted">km of ${fmt(finish)}</span></div>`;
  const next =
    gone >= finish
      ? `<p class="small"><b>${together ? 'The group has' : 'You have'} reached ${esc(landmarks(ch, finish).pop().name)}.</b> That is the finish.</p>`
      : nx
        ? `<p class="small">Next: <b>${esc(nx.name)}</b>, ${fmt(nx.km - gone)} km on.</p>`
        : '';
  const todayLine =
    st === 'on'
      ? `<div class="jm-today">${earned.length ? `<span class="small">Today so far</span>${earned.map(w => `<span class="jm-n">${wayIcon(w.key)}${esc(w.label)}</span>`).join('')}` : `<span class="small muted">Nothing counted yet today. Log something to set off.</span>`}</div>`
      : '';
  const streaks = `<div class="between small"><span class="muted">Your days in a row</span><b>${mine.streak}${mine.rest ? ' · ' + mine.rest + ' rest day' + (mine.rest === 1 ? '' : 's') + ' banked' : ''}</b></div>${v && v.streak > 1 ? `<div class="between small"><span class="muted">Days in a row everyone kept a habit</span><b>${v.streak}</b></div>` : ''}`;
  return `<section class="card stack gr-j">${head}${big}${bar(Math.min(gone, finish), finish, gone >= finish ? 'good' : 'ember')}${next}${todayLine}
    ${grMap(ch, finish, together ? [{ name: 'The group', km: gone, way: 0, me: true }] : map.length ? map : [{ name: g.me, km, way: 0, me: true }])}
    ${together ? '' : `<div class="jm-rows">${grStretches(ch, finish, map)}</div>`}${v && v.private ? `<p class="tiny muted">${v.private} more travelling privately.</p>` : ''}
    ${jrTeamHtml(ch, v)}${streaks}
    ${km > 0 ? `<button class="btn sm ghost" data-act="grShare" data-id="${g.id}" style="align-self:flex-start">${st === 'over' || km >= finish ? 'Share my journey' : 'Share where I am'}</button>` : ''}
    <details class="gr-how"><summary class="small">What counts</summary>${grLegend(ch.counts)}<p class="tiny muted">Seven days in a row banks a rest day, two at most; a missed day uses one and your run carries on. Strava activities never count, and a workout only WHOOP recorded does not count as movement here.</p></details></section>
    ${jrStampsHtml(ch, finish, gone, together ? [] : jrDays(ch), g.id)}`;
}
/* how many days each way to travel was earned, from this person's own diary */
function grWays(ch) {
  const n = {};
  for (let k = ch.start; k <= today() && k <= challengeEnd(ch); k = addDays(k, 1)) {
    const kept = dayKept(grKept(k), ch.counts);
    for (const w of WAYS) if (kept & w.bit) n[w.key] = (n[w.key] || 0) + 1;
  }
  return WAYS.filter(w => n[w.key]).map(w => w.label + ' ' + n[w.key] + (n[w.key] === 1 ? ' day' : ' days'));
}
/* a picture of their own journey: their distance and how they travelled, nothing about anyone else */
A.grShare = ({ id }) => {
  const g = grcFind(id),
    ch = g && cleanChallenge(g.challenge);
  if (!ch) return;
  const v = (CG.grView || {})[id],
    me = ((v && v.map) || []).find(p => p.me),
    mine = grMine(ch),
    km = me ? me.km : mine.km,
    finish = finishFor(ch, ((v && v.map) || []).length + ((v && v.private) || 0) || 1),
    route = routeOf(ch.route).name,
    there = ch.mode !== 'together' && km >= finish;
  shareCard(
    {
      big: fmt(km) + ' km',
      label: there ? 'to the finish' : 'travelled',
      lines: [
        route + (there ? ', all the way to ' + landmarks(ch, finish).pop().name + '.' : ''),
        stampsOf(ch, finish, ch.mode === 'together' && v ? v.total : km).filter(x => x.got).length +
          ' of ' +
          routeOf(ch.route).marks.length +
          ' stamps',
        grWays(ch).join(' · '),
        mine.streak > 1 ? mine.streak + ' days in a row' : '',
      ].filter(Boolean),
      foot: ch.name,
    },
    'ember-journey',
  );
};
A.grMe = ({ id }) => {
  const g = grcFind(id);
  if (!g) return;
  const ch = cleanChallenge(g.challenge);
  openSheet(
    `${sh('You in ' + g.name)}<div class="sheet-b stack"><label class="f">The name others see<input class="inp" id="gmN" maxlength="24" value="${esc(g.me)}"></label>${ch ? `<button class="chk" data-act="grPrivTog" id="gmP" aria-pressed="${g.private}"><span class="tb"></span><span>Travel privately<small class="muted" style="display:block;font-weight:400">Leave me off the others' map</small></span></button>` : ''}<button class="chk" data-act="grPrivTog" id="gmM" aria-pressed="${g.muted}"><span class="tb"></span><span>Mute<small class="muted" style="display:block;font-weight:400">New messages are not marked for me</small></span></button></div><div class="sheet-f"><button class="btn" data-act="grMeSave" data-id="${id}">Save</button></div>`,
  );
};
A.grMeSave = async ({ id }, el) => {
  const name = $('#gmN').value.trim(),
    pressed = s => !!$(s) && $(s).getAttribute('aria-pressed') === 'true';
  if (!name) return toast('Choose the name others will see');
  el.disabled = true;
  try {
    await (await grApi()).answer(id, true, name, pressed('#gmP'), pressed('#gmM'));
    closeSheet();
    await grcLoad(true);
    await grcView(id);
    grcRedraw(id);
    toast('Saved', 'good');
  } catch (e) {
    el.disabled = false;
    toast('That did not save. Check your connection and try again.');
  }
};
A.grLeave = ({ id }) =>
  openSheet(
    `${sh(grcIsJ(grcFind(id)) ? 'Leave the journey?' : 'Leave the chat?')}<div class="sheet-b"><p class="small">${grcIsJ(grcFind(id)) ? 'You stop seeing it, and your days in the journey are taken out.' : 'You stop seeing it, and your reactions are taken out. What you wrote stays, shown as from a former member, unless you delete it first.'} Your diary is not touched.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Stay</button><button class="btn bad" data-act="grNo" data-id="${id}">Leave</button></div>`,
  );

/* ---------- what a day sends: which counted habits were kept ---------- */
function grKept(k) {
  const h = P.hist[k] || {},
    d = S.days[k] || { date: k, e: [], w: h.w || 0 },
    hs = (((P.co || {}).habits || {}).list || []).filter(Boolean);
  let m = 0;
  if (h.n > 0 && !h.im) m |= 1; // food logged, and not only brought in from another app
  if (hs.some(x => habitDone(x, d))) m |= 2;
  if ((h.st || 0) >= (stepGoal() || 8000) || (P.t.w > 0 && (h.w || 0) >= P.t.w)) m |= 4;
  // a session in Ember, or half an hour of exercise, leaving out what only WHOOP recorded; Strava is never in the diary
  if ((h.ts || 0) > 0 || (h.xm || 0) - (h.wm || 0) >= 30) m |= 8;
  return m;
}
let grPubT = 0;
function grPublishSoon(wait = 8000) {
  clearTimeout(grPubT);
  grPubT = setTimeout(grPublish, wait);
}
async function grPublish() {
  if (!grcOn() || !CG.groups) return;
  const live = CG.groups.filter(g => g.state === 'joined' && !g.closed && cleanChallenge(g.challenge));
  if (!live.length) return;
  const api = await grApi();
  for (const g of live) {
    const ch = cleanChallenge(g.challenge),
      days = [];
    for (let i = 7; i >= 0; i--) {
      const k = addDays(today(), -i);
      if (k < ch.start || k > challengeEnd(ch)) continue;
      days.push({ d: k, kept: grKept(k) });
    }
    if (days.length) await api.publish(g.id, days).catch(() => {});
  }
}

/* in To do today: a row for each journey under way ("Wild Atlantic Way: 42 km to Galway"), a ring for the
   share of the counted habits kept today; a tap opens the map. No card of its own on Today. */
function grTodoRows(k) {
  if (!grcOn() || k !== today()) return [];
  return grcList()
    .filter(x => x.state === 'joined' && !x.closed && grcIsJ(x) && cleanChallenge(x.challenge))
    .filter(x => challengeState(cleanChallenge(x.challenge), today()) === 'on')
    .map(g => {
      const ch = cleanChallenge(g.challenge),
        v = (CG.grView || {})[g.id],
        me = v && (v.map || []).find(p => p.me),
        km = me ? me.km : grMine(ch).km,
        finish =
          ch.mode === 'together'
            ? finishFor(ch, ((v && (v.map || []).length) || 1) + ((v && v.private) || 0))
            : ch.finish,
        gone = ch.mode === 'together' && v ? v.total : km,
        nx = nextMark(ch, gone, finish),
        kept = dayKept(grKept(today()), ch.counts),
        bits = HABITS.filter(h => ch.counts & h.bit),
        share = bits.length ? bits.filter(h => kept & h.bit).length / bits.length : 0,
        w = wayOf(kept);
      return {
        kind: 'journey',
        title: g.name + ': ' + (nx ? fmt(nx.km - gone) + ' km to ' + nx.name : 'at the finish'),
        sub: fmt(gone) + ' km so far' + (w ? ' · ' + w.label.toLowerCase() + ' today' : ' · nothing counted yet today'),
        done: share >= 1,
        ring: share,
        act: 'grClient',
        data: { id: g.id, t: 'journey' },
        go: true,
      };
    });
}
// To do today's list is defined further on (08wh-habits.js): register once the whole app has loaded
queueMicrotask(() => todoFrom('journey', grTodoRows));
