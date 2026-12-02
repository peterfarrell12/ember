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
const GR = { list: null, mem: [], open: '', go: '', one: {}, busy: false, when: 'now', at: '', pin: false, draft: {} };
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

/* ---------- the journey map ---------- */
/* a road that winds across the card; a point on it for a share of the way */
const MAP_W = 640,
  MAP_H = 190;
const mapPt = t => {
  const x = 30 + t * (MAP_W - 60),
    y = MAP_H / 2 + 34 * Math.sin(t * Math.PI * 2.4 + 0.4);
  return [x, y];
};
/**
 * The route, its landmarks and the members on it. `people` is [{ km, way, me, name }]: drawn as markers, those
 * close together nudged apart, with no names or figures beside anyone but the person looking.
 */
function grMap(ch, finish, people, opts = {}) {
  const road = Array.from({ length: 81 }, (_, i) => mapPt(i / 80)),
    d = road.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' '),
    marks = landmarks(ch, finish),
    lbl = (m, i) => {
      const [x, y] = mapPt(Math.min(1, m.km / finish)),
        up = i % 2 === 1,
        anchor = i === 0 ? 'start' : i === marks.length - 1 ? 'end' : 'middle';
      return `<g class="jm-mark"><path d="M${x} ${y} V${up ? y - 26 : y + 26}"/><circle cx="${x}" cy="${y}" r="4.5"/><text x="${x + (i === 0 ? -6 : i === marks.length - 1 ? 6 : 0)}" y="${up ? y - 32 : y + 40}" text-anchor="${anchor}">${esc(m.name)}</text></g>`;
    },
    shown = people
      .map(p => ({ ...p, t: Math.min(1, Math.max(0, p.km / finish)) }))
      .sort((a, b) => a.t - b.t || (a.me ? 1 : -1)),
    placed = [];
  const dots = shown
    .map(p => {
      let [x, y] = mapPt(p.t);
      // a marker too close to one already drawn sits a little above or below the road
      const near = placed.filter(q => Math.abs(q[0] - x) < 22).length;
      if (near) y += (near % 2 ? -1 : 1) * Math.ceil(near / 2) * 20;
      placed.push([x, y]);
      const w = p.way ? wayOf(p.way) : null;
      return `<g class="jm-p ${p.me ? 'me' : ''}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><title>${esc(p.name || '')}${w ? ', ' + esc(w.label.toLowerCase()) + ' this week' : ''}</title><circle r="13"/>${w ? `<g transform="translate(-8 -8) scale(.6667)">${WAY_SVG[w.key]}</g>` : '<circle r="3" class="dot"/>'}</g>`;
    })
    .join('');
  const me = people.find(p => p.me),
    tr = me ? Math.min(1, me.km / finish) : 0,
    done = me ? road.filter((p, i) => i / 80 <= tr) : [],
    dd = done.length > 1 ? done.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ') : '';
  return `<svg class="jmap ${opts.cls || ''}" viewBox="0 0 ${MAP_W} ${MAP_H}" role="img" aria-label="${esc(opts.label || 'The journey, ' + (ROUTES[ch.route] || ROUTES.waw).name)}"><path class="jm-road" d="${d}"/>${dd ? `<path class="jm-done" d="${dd}"/>` : ''}${marks.map(lbl).join('')}${dots}</svg>`;
}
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
const grLegend = counts =>
  `<div class="jm-legend">${HABITS.filter(h => counts & h.bit)
    .map(h => `<span>${wayIcon(h.way)}<b>${esc(h.wayLabel)}</b><small>${esc(h.label)}, ${h.km} km</small></span>`)
    .join(
      '',
    )}<span>${wayIcon('balloon')}<b>Hot air balloon</b><small>Every one of those in a day, ${ALL_KM} km more</small></span></div>`;
const grDayWord = (ch, k) => {
  const n = Math.round((pdate(k).getTime() - pdate(ch.start).getTime()) / 864e5) + 1;
  return n < 1 ? '' : n > ch.days ? 'Finished' : 'Day ' + n + ' of ' + ch.days;
};

/* ================= the coach ================= */
async function grLoad(force) {
  if (!grOn() || GR.busy || (GR.list && !force)) return;
  GR.busy = true;
  try {
    const api = await grApi();
    GR.list = await api.groups();
    GR.mem = await api.members();
  } catch (e) {
    GR.list = GR.list || [];
  }
  GR.busy = false;
  if (isCoach() && (S.tab === 'groups' || S.tab === 'settings') && !sheets.length) render();
}
/* one group's posts, who opened it and the reactions, and the challenge's days */
async function grLoadOne(g) {
  if (!g || g.sample) return;
  const api = await grApi(),
    posts = await api.posts(g.id),
    sr = await api.seenAndReacts(
      g.id,
      posts.map(p => p.id),
    ),
    ch = cleanChallenge(g.challenge),
    days = ch ? await api.days(g.id, ch.id) : [];
  GR.one[g.id] = { posts, ...sr, days, at: Date.now() };
  if (isCoach() && S.tab === 'groups' && GR.open === g.id && !sheets.length) render();
}
const grMembers = g =>
  g.sample
    ? g.members
    : GR.mem.filter(m => m.group_id === g.id).map(m => ({ ...m, c: libClients().find(c => c.link === m.link_id) }));
const grJoined = g => grMembers(g).filter(m => m.state === 'joined');
/* who a group for everyone has not reached yet: they are asked as soon as they open their Coach space */
const grWho = g =>
  g.to_all
    ? 'Everyone, and each new client'
    : (n => (n === 1 ? '1 client asked' : n + ' clients asked'))(grMembers(g).length);

/* the sample: sample clients on a sample journey, invented on this device, never stored or sent */
function grSample() {
  const cs = clientList().filter(c => c.kind === 'sample');
  if (!cs.length) return null;
  const start = addDays(weekStart(today()), -14),
    ch = cleanChallenge(
      Object.assign(januaryTemplate(start), { id: 'sample', name: 'January reset, 28 days (Sample)' }),
    ),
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
    id: 'sample',
    sample: true,
    name: 'January reset (Sample)',
    about: 'An invented group of your sample clients, so you can see a journey under way.',
    colour: 'gold',
    to_all: false,
    closed: false,
    challenge: ch,
    members: cs.map((c, i) => ({
      group_id: 'sample',
      link_id: c.id,
      state: 'joined',
      name: c.name.split(' ')[0],
      private: i === 4,
      c,
    })),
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
      days,
    },
  };
}
const grAll = () => {
  const s = grSample();
  return (GR.list || []).concat(s ? [s] : []);
};
const grFind = id => grAll().find(g => g.id === id);
const grOne = g => (g.sample ? g.one : GR.one[g.id]);

/* the coach's page: every group, or one */
function grPage() {
  if (!grOn() && !grSample())
    return `${libHead('Groups', '', '')}<p class="empty">Groups work between real accounts: sign in, and invite a client.</p>`;
  if (grOn() && GR.list === null) grLoad();
  const g = GR.open && grFind(GR.open);
  return g ? grGroupPage(g) : grListPage();
}
function grListPage() {
  const all = grAll(),
    card = g => {
      const ch = cleanChallenge(g.challenge),
        j = grJoined(g).length,
        asked = grMembers(g).filter(m => m.state === 'asked').length;
      return `<button class="card gr-card c-${grCol(g)}" data-act="grOpen" data-id="${g.id}"><span class="grow"><span class="row" style="gap:6px"><b>${esc(g.name)}</b>${g.sample ? '<span class="pill gold">Sample</span>' : ''}${g.closed ? '<span class="pill">Closed</span>' : ''}</span><span class="small muted" style="display:block">${j} joined${asked ? ' · ' + asked + ' not answered yet' : ''}${g.to_all ? ' · for everyone' : ''}</span>${ch ? `<span class="small" style="display:flex;gap:6px;align-items:center;margin-top:6px">${wayIcon('train')}${esc(ch.name)} · ${esc(challengeState(ch, today()) === 'soon' ? 'starts ' + inDate(ch.start) : challengeState(ch, today()) === 'over' ? 'finished' : grDayWord(ch, today()))}</span>` : ''}</span>${ic('chev-r')}</button>`;
    };
  return `${libHead('Groups', 'Groups of your clients, with a feed you post to and journeys to travel together', grOn() ? `<button class="btn sm ember" data-act="grNew">${ic('plus')} New group</button>` : '')}
  ${all.length ? `<div class="gr-list">${all.map(card).join('')}</div>` : grOn() && GR.list === null ? `<p class="empty">Loading your groups.</p>` : ''}
  ${
    !(GR.list || []).length && grOn()
      ? `<section class="card stack"><h2>Start your first group</h2><p class="small muted">A group is a set of your clients who join by choice. You post to it, they react, and it can carry a journey: each habit they keep takes them further along a route, to a finish everyone can reach. Nobody is ranked.</p><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn ember" data-act="grNew" data-jan="1">${ic('flag')} A January journey</button><button class="btn ghost" data-act="grNew">${ic('plus')} An empty group</button></div></section>`
      : ''
  }
  <p class="tiny muted">Clients join under a name they choose and see each other only by that name, their marker on the map and how they travel this week. Their food, weight and photos never reach a group, and nothing in a group goes to Ember AI.</p>`;
}

/* one group: the feed on the left, the journey and the members on the right */
function grGroupPage(g) {
  const one = grOne(g);
  if (!one && !g.sample) grLoadOne(g).catch(() => {});
  const ch = cleanChallenge(g.challenge),
    back = `<button class="link" data-act="grBack" style="align-self:flex-start">${ic('chev-l')} Groups</button>`,
    acts = g.sample
      ? ''
      : `<button class="btn sm ghost" data-act="grEdit" data-id="${g.id}">${ic('edit')} Edit</button><button class="btn sm ghost" data-act="grAsk" data-id="${g.id}">${ic('users')} Ask clients</button>`;
  const head = coDesk()
    ? `${back}${cdHead(esc(g.name) + (g.sample ? ' <span class="pill gold">Sample</span>' : ''), esc(g.about || grWho(g)), acts)}`
    : `${back}<div class="between"><h2 class="sec-h" style="font-size:22px">${esc(g.name)}</h2>${g.sample ? '<span class="pill gold">Sample</span>' : ''}</div>${g.about ? `<p class="small muted" style="margin-top:-8px">${esc(g.about)}</p>` : ''}<div class="row" style="gap:8px;flex-wrap:wrap">${acts}</div>`;
  const left = `${g.sample ? `<div class="banner">${ic('users')}<span>A sample group of your sample clients, with invented posts and an invented journey. Nothing here is stored or sent.</span></div>` : ''}${g.closed ? `<div class="banner">${ic('lock')}<span>This group is closed: members can read it, nothing new is posted and no day is counted. <button class="link" data-act="grClose" data-id="${g.id}">Open it again</button></span></div>` : ''}${g.sample || g.closed ? '' : grComposer(g)}${grFeedCoach(g, one)}`;
  const right = `${ch ? grJourneyCoach(g, ch, one) : g.sample ? '' : `<section class="card stack"><h2>A journey</h2><p class="small muted">Give the group a route to travel: each habit a member keeps takes them further, and everyone can reach the finish.</p><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ember" data-act="grCh" data-id="${g.id}" data-jan="1">${ic('flag')} The January journey</button><button class="btn sm ghost" data-act="grCh" data-id="${g.id}">Your own</button></div></section>`}${grMembersCard(g, ch, one)}`;
  return `<div class="gr-pg">${head}${coDesk() ? `<div class="dash"><div class="stack">${left}</div><div class="stack">${right}</div></div>` : left + right}</div>`;
}
A.grOpen = ({ id }) => {
  if (!isCoach()) return A.grClient({ id });
  GR.go = id;
  A.tab({ tab: 'groups' });
  const g = grFind(id);
  if (g && !g.sample) grLoadOne(g).catch(() => {});
};
A.grBack = () => {
  GR.open = '';
  render();
};

/* ---------- posting ---------- */
function grComposer(g) {
  const n = grJoined(g).length,
    dr = GR.draft[g.id] || {};
  return `<section class="card stack" id="grNew"><label class="f">Post to the group<textarea class="inp" id="gpT" rows="3" maxlength="4000" autocapitalize="sentences" data-on="grKeep" placeholder="Morning all. Week two starts today: same habits, a little further.">${esc(dr.t || '')}</textarea></label>
  <div class="grid2 gr-link"><label class="f">A video or a page, optional<input class="inp" id="gpU" type="url" inputmode="url" data-on="grKeep" placeholder="https://youtu.be/…" value="${esc(dr.u || '')}"></label><label class="f">Its title<input class="inp" id="gpN" maxlength="80" data-on="grKeep" placeholder="Week two: why protein helps" value="${esc(dr.n || '')}"></label></div>
  <div class="f">When${segHtml(
    'grWhen',
    [
      ['now', 'Now'],
      ['later', 'Later'],
    ],
    GR.when,
  )}</div>
  ${GR.when === 'later' ? `<label class="f">Post at<input class="inp" type="datetime-local" id="gpAt" data-on="grKeep" value="${esc(GR.at || castSoon())}"></label>` : ''}
  <button class="chk" data-act="grPinNew" aria-pressed="${GR.pin ? 'true' : 'false'}"><span class="tb"></span><span>Pin it to the top</span></button>
  <button class="btn ember" data-act="grPost" data-id="${g.id}">${ic('send')} ${GR.when === 'now' ? 'Post to ' + (n === 1 ? '1 member' : n + ' members') : 'Post later'}</button>
  <p class="tiny muted">Members see it in their Coach space and can react to it. A video stays on its own site: Ember does not load its picture.</p></section>`;
}
function grKeep() {
  const g = GR.open;
  if (!g || !$('#gpT')) return;
  GR.draft[g] = { t: $('#gpT').value, u: $('#gpU').value, n: $('#gpN').value };
  if ($('#gpAt')) GR.at = $('#gpAt').value;
}
I.grKeep = () => grKeep();
SEG.grWhen = v => {
  grKeep();
  GR.when = v;
  render();
};
A.grPinNew = (_, el) => {
  GR.pin = !GR.pin;
  el.setAttribute('aria-pressed', GR.pin ? 'true' : 'false');
};
A.grPost = async ({ id }, el) => {
  grKeep();
  const g = grFind(id),
    dr = GR.draft[id] || {},
    body = (dr.t || '').trim(),
    url = (dr.u || '').trim(),
    ref = url ? cleanRef({ url, n: dr.n }) : null;
  if (!g || g.sample) return;
  if (url && !ref) return toast('A link must start with https://');
  if (!body && !ref) return toast('Write something, or add a link');
  const at = GR.when === 'later' && GR.at ? new Date(GR.at) : null;
  if (at && !(at.getTime() > Date.now())) return toast('Pick a time that has not passed yet');
  el.disabled = true;
  try {
    await (await grApi()).post({ group_id: id, body, ref, pinned: GR.pin, ...(at ? { at: at.toISOString() } : {}) });
    GR.draft[id] = {};
    GR.pin = false;
    GR.when = 'now';
    await grLoadOne(g);
    toast(at ? 'Lined up for ' + niceDate(isoDay(at)) : 'Posted', 'good');
  } catch (e) {
    el.disabled = false;
    toast('That did not post. Check your connection and try again.');
  }
  render();
};
const isoDay = d =>
  d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
/* a post as members see it; `who` says whether it is the coach's own view */
function grPostHtml(p, o) {
  const ref = p.ref && cleanRef(p.ref),
    when = new Date(p.at),
    later = when.getTime() > Date.now(),
    time = `${niceDate(isoDay(when))}, ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`,
    rx = o.rx || {},
    rxHtml = o.coach
      ? Object.entries(rx)
          .filter(([, n]) => n)
          .map(([k, n]) => `<span class="gr-rx" title="${RX_LABEL[k] || k}">${rxIcon(k)}<b class="tn">${n}</b></span>`)
          .join('')
      : REACTS.map(
          k =>
            `<button class="gr-rx ${o.mine === k ? 'on' : ''}" data-act="grReact" data-id="${p.id}" data-k="${k}" aria-pressed="${o.mine === k}" aria-label="${RX_LABEL[k]}">${rxIcon(k)}${rx[k] ? `<b class="tn">${rx[k]}</b>` : ''}</button>`,
        ).join('');
  return `<article class="card gr-post ${p.pinned ? 'pin' : ''}"><div class="between tiny muted"><span>${p.pinned ? ic('flag') + ' Pinned · ' : ''}${later ? 'For ' : ''}${esc(time)}</span>${o.coach && !o.sample ? `<span class="row" style="gap:10px"><button class="link" data-act="grPinPost" data-id="${p.id}">${p.pinned ? 'Unpin' : 'Pin'}</button><button class="link" data-act="grDelPost" data-id="${p.id}">Remove</button></span>` : ''}</div>${p.body ? `<p class="gr-body">${esc(p.body)}</p>` : ''}${ref ? `<a class="gr-ref" href="${esc(ref.url)}" target="_blank" rel="noopener noreferrer" ${o.coach ? '' : `data-act="grSeenRef"`}>${ic(ref.k === 'video' ? 'play' : 'link')}<span class="grow"><b>${esc(ref.n || (ref.k === 'video' ? 'Watch the video' : 'Open the link'))}</b><small>${esc(new URL(ref.url).hostname.replace(/^www\./, ''))}</small></span>${ic('chev-r')}</a>` : ''}<div class="gr-rxs">${rxHtml}${o.seen != null ? `<span class="tiny muted" style="margin-left:auto">${later ? 'Not out yet' : 'Seen by ' + o.seen + ' of ' + o.of}</span>` : ''}</div></article>`;
}
function grFeedCoach(g, one) {
  if (!one) return `<p class="empty">Loading the feed.</p>`;
  const joined = grJoined(g),
    seenAt = Object.fromEntries((one.seen || []).map(s => [s.link_id, Date.parse(s.seen_at)])),
    posts = one.posts.slice().sort((a, b) => b.pinned - a.pinned || (a.at < b.at ? 1 : -1));
  if (!posts.length)
    return `<p class="empty">Nothing posted yet. Your first post is the first thing members see when they join.</p>`;
  return `<div class="grp">The feed</div>${posts
    .map(p => {
      const rx = {};
      for (const r of one.rx || []) if (r.post_id === p.id) rx[r.kind] = (rx[r.kind] || 0) + 1;
      return grPostHtml(p, {
        coach: true,
        sample: g.sample,
        rx,
        seen: joined.filter(m => (seenAt[m.link_id] || 0) >= Date.parse(p.at)).length,
        of: joined.length,
      });
    })
    .join('')}`;
}
A.grPinPost = async ({ id }) => {
  const g = grFind(GR.open),
    one = g && grOne(g),
    p = one && one.posts.find(x => String(x.id) === String(id));
  if (!p) return;
  await (await grApi()).postSet(p.id, { pinned: !p.pinned }).catch(() => toast('That did not save'));
  await grLoadOne(g);
};
A.grDelPost = ({ id }) =>
  openSheet(
    `${sh('Remove this post?')}<div class="sheet-b"><p class="small">It goes from every member's feed, with its reactions.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Keep it</button><button class="btn bad" data-act="grDelPostGo" data-id="${id}">Remove</button></div>`,
  );
A.grDelPostGo = async ({ id }) => {
  closeSheet();
  await (await grApi()).postDel(Number(id)).catch(() => toast('That did not remove'));
  await grLoadOne(grFind(GR.open));
};

/* ---------- the journey, as the coach sees it: everyone, private travellers too ---------- */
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
function grJourneyCoach(g, ch, one) {
  const joined = grJoined(g),
    by = grTally(g, ch, one),
    st = challengeState(ch, today()),
    finish = finishFor(ch, joined.length),
    people = joined.map(m => ({
      name: m.name,
      km: (by[m.link_id] || {}).km || 0,
      way: (by[m.link_id] || {}).week || 0,
    })),
    total = people.reduce((n, p) => n + p.km, 0),
    done = people.filter(p => p.km >= ch.finish).length,
    so = Math.max(0, Math.min(ch.days, Math.round((pdate(today()).getTime() - pdate(ch.start).getTime()) / 864e5) + 1));
  return `<section class="card stack" id="grJourney"><div class="between"><h2>${esc(ch.name)}</h2>${g.sample ? '' : `<button class="link" data-act="grCh" data-id="${g.id}">Change</button>`}</div>
  <p class="small muted" style="margin-top:-6px">${esc((ROUTES[ch.route] || ROUTES.waw).name)} · ${st === 'soon' ? 'starts ' + inDate(ch.start) : st === 'over' ? 'finished ' + inDate(challengeEnd(ch)) : grDayWord(ch, today())} · finish at ${fmt(finish)} km${ch.mode === 'together' ? ', travelled together' : ''}</p>
  ${grMap(ch, finish, ch.mode === 'together' ? [{ name: 'The group', km: total, way: 0, me: true }] : people, { label: 'Where each member is on the route' })}
  <div class="dash-stats gr-stats"><div class="stat"><div class="num">${joined.length}</div><span>Travelling</span></div><div class="stat"><div class="num">${ch.mode === 'together' ? fmt(total) + ' km' : done}</div><span>${ch.mode === 'together' ? 'Together so far' : 'Reached the finish'}</span></div><div class="stat"><div class="num">${so}</div><span>Days in</span></div></div>
  ${st === 'over' ? grSummary(g, ch, joined, by, finish) : ''}
  ${grLegend(ch.counts)}
  <p class="tiny muted">Members see the map with each other's chosen names and how they travel this week, never each other's figures. Those who travel privately are on your map only.</p></section>`;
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
  return `<div class="gr-sum stack" id="grSum"><div class="grp">How it went</div>${row(ch.mode === 'together' ? 'Joined' : 'Reached the finish', ch.mode === 'together' ? joined : done)}${row('Stopped more than three days before the end', early)}${row('Joined but never set off', never)}${said ? `<div class="between small"><span class="muted">Said no when asked</span><b>${said}</b></div>` : ''}<p class="tiny muted">For you alone: members are never shown who finished. A word to someone who stopped goes to them on their own.</p></div>`;
}

/* ---------- members ---------- */
function grMembersCard(g, ch, one) {
  const ms = grMembers(g),
    by = ch ? grTally(g, ch, one) : {},
    quiet = m =>
      ch &&
      challengeState(ch, today()) === 'on' &&
      (!(by[m.link_id] || {}).last || (by[m.link_id] || {}).last < addDays(today(), -2)),
    row = m => {
      const t = by[m.link_id] || { km: 0, days: 0, last: '' },
        real = m.c ? m.c.name : 'A former client';
      return `<div class="crow gr-m" style="cursor:default"><span class="av">${esc(initials(m.name || real))}</span><span class="grow"><span class="row" style="gap:4px 6px;flex-wrap:wrap"><b class="ell">${esc(m.state === 'joined' ? m.name : real)}</b>${m.state === 'joined' && m.name !== real ? `<span class="small muted ell">${esc(real)}</span>` : ''}${m.private ? '<span class="pill">Travels privately</span>' : ''}${m.state === 'asked' ? '<span class="pill">Not answered</span>' : m.state === 'declined' ? '<span class="pill">Said no</span>' : ''}${m.state === 'joined' && quiet(m) ? '<span class="pill gold">Quiet</span>' : ''}</span>${ch && m.state === 'joined' ? `<span class="small muted" style="display:block">${fmt(t.km)} km · ${t.days} day${t.days === 1 ? '' : 's'} counted${t.last ? ' · last ' + inDate(t.last) : ''}</span>` : ''}</span><span class="row" style="gap:6px">${m.c && m.state === 'joined' && quiet(m) ? `<button class="btn sm ghost" data-act="chat" data-id="${m.c.id}" aria-label="Message ${esc(real)}">${ic('chat')}</button>` : ''}${!g.sample ? `<button class="icon-btn" data-act="grRemove" data-g="${g.id}" data-l="${m.link_id}" aria-label="Take ${esc(real)} out of the group">${ic('x')}</button>` : ''}</span></div>`;
    };
  const order = { joined: 0, asked: 1, declined: 2 };
  return `<section class="card" style="padding:12px 14px 4px"><div class="between"><h2>Members</h2><span class="muted small">${grJoined(g).length} joined</span></div>${
    ms.length
      ? ms
          .slice()
          .sort((a, b) => order[a.state] - order[b.state] || (a.name || '').localeCompare(b.name || ''))
          .map(row)
          .join('')
      : `<p class="empty">Nobody asked yet.${g.to_all ? ' Everyone is asked the next time they open their Coach space.' : ''}</p>`
  }${ch ? `<p class="tiny muted" style="margin:8px 0">Quiet means nothing counted for three days. A message goes to them on their own, never to the group.</p>` : ''}</section>`;
}
A.grRemove = ({ g, l }) =>
  openSheet(
    `${sh('Take them out of the group?')}<div class="sheet-b"><p class="small">They stop seeing the group, and their distance leaves the journey. You can ask them again later.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Keep them</button><button class="btn bad" data-act="grRemoveGo" data-g="${g}" data-l="${l}">Take them out</button></div>`,
  );
A.grRemoveGo = async ({ g, l }) => {
  closeSheet();
  await (await grApi()).remove(g, l).catch(() => toast('That did not save'));
  await grLoad(true);
  await grLoadOne(grFind(g));
};

/* ---------- making and changing a group ---------- */
function grEditor(g, jan) {
  const cs = libClients(),
    on = new Set(g ? grMembers(g).map(m => m.link_id) : []),
    ed = (GR.ed = {
      id: g ? g.id : '',
      colour: g ? grCol(g) : jan ? 'gold' : 'ember',
      all: g ? g.to_all : false,
      pick: new Set(),
      jan: !!jan,
    });
  openSheet(
    `${sh(g ? 'Edit the group' : 'A new group')}<div class="sheet-b stack">
    <label class="f">Name<input class="inp" id="grN" maxlength="40" value="${esc(g ? g.name : jan ? 'January reset' : '')}" placeholder="January reset"></label>
    <label class="f">What it is for, optional<textarea class="inp" id="grA" rows="2" maxlength="300" placeholder="Four weeks of small habits, together">${esc(g ? g.about : jan ? 'Four weeks of small habits, together. Every habit you keep takes you further along the Wild Atlantic Way.' : '')}</textarea></label>
    <div class="f">Colour<div class="row gr-cols">${GR_COLOURS.map(([k, l]) => `<button class="gr-col c-${k}" data-act="grColour" data-k="${k}" aria-pressed="${ed.colour === k}" aria-label="${l}"></button>`).join('')}</div></div>
    <div class="f">Who is asked${segHtml(
      'grWho',
      [
        ['some', 'Clients I choose'],
        ['all', 'Everyone'],
      ],
      ed.all ? 'all' : 'some',
    )}</div>
    <div id="grPick">${grPickHtml(cs, on)}</div>
    <p class="tiny muted">Each client is asked in their Coach space and chooses whether to join, and under what name. A group name says something about the people in it, so keep health conditions out of it.</p>
    </div><div class="sheet-f"><button class="btn ember" data-act="grSave">${g ? 'Save' : jan ? 'Make the group, then set the journey' : 'Make the group'}</button></div>`,
    true,
  );
}
function grPickHtml(cs, on) {
  const ed = GR.ed;
  if (ed.all) return `<p class="small muted">Every client you have now, and each new one, is asked.</p>`;
  if (!cs.length)
    return `<p class="small muted">Nobody to ask yet: invite a client first. Sample clients cannot join a real group.</p>`;
  return `<div class="stack gr-pick">${cs
    .map(c =>
      on.has(c.link)
        ? `<div class="chk" aria-disabled="true"><span class="tb">${ic('check')}</span><span>${esc(c.name)}<small class="muted" style="display:block;font-weight:400">Asked already</small></span></div>`
        : `<button class="chk" data-act="grPickOne" data-l="${c.link}" aria-pressed="${ed.pick.has(c.link)}"><span class="tb"></span><span>${esc(c.name)}${tagPills(c)}</span></button>`,
    )
    .join('')}</div>`;
}
A.grNew = ({ jan } = {}) => grEditor(null, !!jan);
A.grEdit = ({ id }) => grEditor(grFind(id), false);
A.grColour = ({ k }) => {
  GR.ed.colour = k;
  $$('.gr-col').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === k)));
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
A.grSave = async (_, el) => {
  const ed = GR.ed,
    name = $('#grN').value.trim(),
    about = $('#grA').value.trim();
  if (name.length < 2) return toast('Give the group a name');
  el.disabled = true;
  try {
    const api = await grApi();
    let id = ed.id;
    if (id) await api.groupSet(id, { name, about, colour: ed.colour, to_all: ed.all });
    else id = (await api.groupAdd({ name, about, colour: ed.colour, to_all: ed.all })).id;
    if (!ed.all && ed.pick.size) await api.ask(id, [...ed.pick]);
    await grLoad(true);
    closeSheet();
    GR.go = id;
    A.tab({ tab: 'groups' });
    grLoadOne(grFind(id)).catch(() => {});
    toast(ed.id ? 'Saved' : ed.pick.size || ed.all ? 'Group made, and your clients asked' : 'Group made', 'good');
    if (ed.jan) setTimeout(() => A.grCh({ id, jan: 1 }), 300);
  } catch (e) {
    el.disabled = false;
    toast('That did not save. Check your connection and try again.');
  }
};
A.grAsk = ({ id }) => {
  const g = grFind(id);
  if (!g) return;
  GR.ed = { id, colour: grCol(g), all: false, pick: new Set(), jan: false, askOnly: true };
  openSheet(
    `${sh('Ask clients to ' + g.name)}<div class="sheet-b stack">${g.to_all ? `<p class="small muted">Everyone is asked already. Turn that off under Edit to choose clients instead.</p>` : grPickHtml(libClients(), new Set(grMembers(g).map(m => m.link_id)))}</div><div class="sheet-f"><button class="btn ember" data-act="grAskGo" ${g.to_all ? 'disabled' : ''}>Ask them</button></div>`,
    true,
  );
};
A.grAskGo = async (_, el) => {
  const ed = GR.ed;
  if (!ed.pick.size) return toast('Pick someone first');
  el.disabled = true;
  await (await grApi()).ask(ed.id, [...ed.pick]).catch(() => toast('That did not save'));
  closeSheet();
  await grLoad(true);
  toast('Asked', 'good');
};
A.grClose = async ({ id }) => {
  const g = grFind(id);
  if (!g || g.sample) return;
  await (await grApi()).groupSet(id, { closed: !g.closed }).catch(() => toast('That did not save'));
  closeAll();
  await grLoad(true);
  toast(g.closed ? 'Open again' : 'Closed. Members can still read it.');
};
A.grDel = ({ id }) =>
  openSheet(
    `${sh('Delete the group?')}<div class="sheet-b"><p class="small">Its posts, reactions and journey go for everyone, and it cannot be brought back. To keep it readable instead, close it.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Keep it</button><button class="btn bad" data-act="grDelGo" data-id="${id}">Delete</button></div>`,
  );
A.grDelGo = async ({ id }) => {
  await (await grApi()).groupDel(id).catch(() => toast('That did not delete'));
  closeAll();
  GR.open = '';
  await grLoad(true);
  render();
  toast('Group deleted');
};

/* ---------- setting the journey ---------- */
const grNextMonday = () => {
  const ws = weekStart(today());
  return ws === today() ? ws : addDays(ws, 7);
};
A.grCh = ({ id, jan }) => {
  const g = grFind(id);
  if (!g || g.sample) return;
  const had = cleanChallenge(g.challenge),
    start = today() < '2027-01-04' ? '2027-01-04' : grNextMonday(),
    ch = had && !jan ? had : cleanChallenge(Object.assign(januaryTemplate(start), jan ? {} : { name: 'Our journey' }));
  GR.ch = { id, counts: ch.counts, mode: ch.mode, keep: had ? had.id : '' };
  openSheet(
    `${sh(had ? 'Change the journey' : 'Set a journey')}<div class="sheet-b stack" id="grChB">
    <label class="f">Name<input class="inp" id="gcN" maxlength="60" value="${esc(ch.name)}"></label>
    <label class="f">Route<select class="inp" id="gcR" data-on="grChMax">${Object.entries(ROUTES)
      .map(([k, r]) => `<option value="${k}" ${ch.route === k ? 'selected' : ''}>${esc(r.name)}</option>`)
      .join('')}</select></label>
    <div class="grid2"><label class="f">Starts<input class="inp" type="date" id="gcS" value="${esc(ch.start)}"></label><label class="f">Days<input class="inp" id="gcD" inputmode="numeric" value="${ch.days}" data-on="grChMax"></label></div>
    <div class="f">What counts, once a day each<div class="stack">${HABITS.map(h => `<button class="chk" data-act="grChCount" data-b="${h.bit}" aria-pressed="${!!(ch.counts & h.bit)}"><span class="tb"></span><span>${wayIcon(h.way)} ${esc(h.label)}<small class="muted" style="display:block;font-weight:400">${esc(h.wayLabel)}, ${h.km} km${h.bit === 2 ? '. Any habit you set them' : h.bit === 4 ? '. Their step target or water target' : h.bit === 8 ? '. A session in Ember or one from Apple Health' : ''}</small></span></button>`).join('')}</div><p class="tiny muted">Keeping every one of these in a day adds the balloon, ${ALL_KM} km more. Weight lost and calories under target are never counted.</p></div>
    <label class="f">Finish, in km<input class="inp" id="gcF" inputmode="numeric" value="${ch.finish}"><small class="muted" id="gcMax"></small></label>
    <div class="f">How they travel${segHtml(
      'grChMode',
      [
        ['own', 'Each on their own road'],
        ['together', 'One road together'],
      ],
      ch.mode,
    )}</div>
    <p class="tiny muted">On their own road, everyone who reaches the finish has made it. Together, the group's kilometres add up towards one finish, as many times longer as there are members.</p>
    </div><div class="sheet-f">${had ? `<button class="btn ghost" data-act="grChOff" data-id="${id}">End it</button>` : ''}<button class="btn ember" data-act="grChSave">${had ? 'Save' : 'Start the journey'}</button></div>`,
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
  const c = GR.ch;
  if (!(c.counts & 15)) return toast('Pick at least one habit to count');
  const ch = cleanChallenge({
    id: c.keep || 'c' + Date.now().toString(36),
    name: $('#gcN').value,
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
    await (await grApi()).groupSet(c.id, { challenge: ch });
    closeSheet();
    await grLoad(true);
    await grLoadOne(grFind(c.id));
    toast(c.keep ? 'Journey saved' : 'Journey set. Members see it in their Coach space.', 'good');
  } catch (e) {
    el.disabled = false;
    toast('That did not save');
  }
};
A.grChOff = ({ id }) =>
  openSheet(
    `${sh('End the journey?')}<div class="sheet-b"><p class="small">The map and everyone's distance go from the group. The feed stays.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Keep it</button><button class="btn bad" data-act="grChOffGo" data-id="${id}">End it</button></div>`,
  );
A.grChOffGo = async ({ id }) => {
  await (await grApi()).groupSet(id, { challenge: null }).catch(() => toast('That did not save'));
  closeAll();
  await grLoad(true);
  await grLoadOne(grFind(id));
};

/* the settings card for groups, on the coach's Settings page */
function grSettingsCard() {
  if (!coachingOn()) return '';
  const n = (GR.list || []).length,
    on = (GR.list || []).filter(
      g => cleanChallenge(g.challenge) && challengeState(cleanChallenge(g.challenge), today()) === 'on',
    ).length;
  if (GR.list === null) grLoad();
  return setCard(
    'setGroups',
    'Groups and journeys',
    setRow('Groups', n ? String(n) : 'None yet') + setRow('Journeys under way', String(on)),
    setBtn('tab', 'Open groups', 'users', 'data-tab="groups"'),
    'Clients join by choice and see each other only by the name they choose.',
  );
}

/* ================= the client ================= */
const grcOn = () => hasCoach() && Store.durable && !DEMO && !LENS;
async function grcLoad(force) {
  if (!grcOn() || CG.grBusy || (CG.groups && !force && Date.now() - (CG.grAt || 0) < 60000)) return;
  CG.grBusy = true;
  try {
    CG.groups = (await (await grApi()).groupsFor(CG.coach.id)) || [];
  } catch (e) {
    CG.groups = CG.groups || [];
  }
  CG.grBusy = false;
  CG.grAt = Date.now();
  coachSpaceRedraw();
  grPublishSoon();
}
const grcList = () => {
  if (grcOn() && (!CG.groups || Date.now() - (CG.grAt || 0) > 60000)) grcLoad();
  return CG.groups || [];
};
/* in the Coach space: groups to answer first, then the ones joined */
function grClientBlock() {
  const gs = grcList().filter(g => g.state !== 'declined');
  if (!gs.length) return '';
  return (
    `<div class="grp">Groups</div>` +
    gs
      .map(g =>
        g.state === 'asked'
          ? `<button class="pstrip hot" data-act="grInvite" data-id="${g.id}">${ic('users')}<span class="grow"><b>You are invited: ${esc(g.name)}</b><small style="display:block">${g.members ? g.members + ' joined so far. ' : ''}Join under a name you choose</small></span>${ic('chev-r')}</button>`
          : `<button class="pstrip ${g.new && !g.muted ? 'hot' : ''}" data-act="grClient" data-id="${g.id}">${ic('users')}<span class="grow"><b>${esc(g.name)}${g.new && !g.muted ? ' · ' + g.new + ' new' : ''}</b><small style="display:block">${(ch => (ch ? esc(ch.name) + ' · ' + (challengeState(ch, today()) === 'soon' ? 'starts ' + inDate(ch.start) : challengeState(ch, today()) === 'over' ? 'finished' : grDayWord(ch, today())) : g.members + ' members'))(cleanChallenge(g.challenge))}${g.closed ? ' · closed' : ''}</small></span>${ic('chev-r')}</button>`,
      )
      .join('')
  );
}
const grcFind = id => (CG.groups || []).find(g => g.id === id);
/* what joining shares, said before anyone joins */
const grShares = (g, ch) =>
  `<ul class="small gr-shares"><li>Others in the group see the name you choose${ch ? ', your marker on the map and how you travel this week' : ''}. Nothing else about you: not your real name, food, weight or photos.</li>${ch ? `<li>${esc(CG.coach.coach_name)} also sees how far you go each day and which of the habits counted.</li><li>You can travel privately: you see your own journey and the group's, and you are on ${esc(CG.coach.coach_name)}'s map only.</li>` : ''}<li>You can leave at any time. Your reactions and your days in the journey go with you.</li></ul>`;
A.grInvite = ({ id }) => {
  const g = grcFind(id);
  if (!g) return;
  const ch = cleanChallenge(g.challenge);
  openSheet(
    `${sh(g.name)}<div class="sheet-b stack">${g.about ? `<p>${esc(g.about)}</p>` : ''}<p class="small muted">From ${esc(CG.coach.coach_name)}${g.members ? ' · ' + g.members + ' joined so far' : ''}.</p>
    ${ch ? `<section class="card stack" style="margin:0"><b>${esc(ch.name)}</b><span class="small muted">${esc((ROUTES[ch.route] || ROUTES.waw).name)}, ${ch.days} days from ${inDate(ch.start)}. Each habit you keep takes you further, and everyone can reach the finish.</span>${grLegend(ch.counts)}</section>` : ''}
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
    toast(e && e.code === 'name' ? 'Choose a name of up to 24 letters' : 'That did not work. Check your connection.');
  }
};
A.grNo = async ({ id }) => {
  await (await grApi()).answer(id, false).catch(() => {});
  closeAll();
  await grcLoad(true);
  A.coachSpace();
  toast('You have said no thanks. Your coach can see that.');
};

/* one group, as a member sees it */
A.grClient = ({ id }) => {
  const g = grcFind(id);
  if (!g) return;
  if (g.state !== 'joined') return A.grInvite({ id });
  openSheet(`${sh(g.name)}<div class="sheet-b stack" id="grBody">${grClientHtml(g)}</div>`, true);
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
  grcRedraw(id);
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
    out = [];
  if (g.about) out.push(`<p class="small muted">${esc(g.about)}</p>`);
  if (g.closed)
    out.push(
      `<div class="banner">${ic('lock')}<span>${esc(CG.coach.coach_name)} has closed this group. You can still read it.</span></div>`,
    );
  if (ch) out.push(grJourneyClient(g, ch, v));
  out.push(`<div class="grp">From ${esc(CG.coach.coach_name)}</div>`);
  if (!v) out.push(`<p class="empty">Loading the feed.</p>`);
  else if (!v.posts.length) out.push(`<p class="empty">Nothing posted yet.</p>`);
  else out.push(v.posts.map(p => grPostHtml(p, { rx: p.rx, mine: p.mine })).join(''));
  out.push(
    `<div class="grp">You in this group</div><section class="card stack"><div class="between small"><span class="muted">Your name here</span><b>${esc(g.me)}</b></div>${ch ? `<div class="between small"><span class="muted">On the others' map</span><b>${g.private ? 'No, travelling privately' : 'Yes'}</b></div>` : ''}<div class="between small"><span class="muted">New posts marked</span><b>${g.muted ? 'No, muted' : 'Yes'}</b></div><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-act="grMe" data-id="${g.id}">${ic('edit')} Change</button><button class="btn sm ghost" data-act="grLeave" data-id="${g.id}">Leave</button></div></section>`,
  );
  return out.join('');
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
    ${streaks}
    ${km > 0 ? `<button class="btn sm ghost" data-act="grShare" data-id="${g.id}" style="align-self:flex-start">${st === 'over' || km >= finish ? 'Share my journey' : 'Share where I am'}</button>` : ''}
    <details class="gr-how"><summary class="small">What counts</summary>${grLegend(ch.counts)}<p class="tiny muted">Seven days in a row banks a rest day, two at most; a missed day uses one and your run carries on. Strava activities never count, and a workout only WHOOP recorded does not count as movement here.</p></details></section>`;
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
    route = (ROUTES[ch.route] || ROUTES.waw).name,
    there = ch.mode !== 'together' && km >= finish;
  shareCard(
    {
      big: fmt(km) + ' km',
      label: there ? 'to the finish' : 'travelled',
      lines: [
        route + (there ? ', all the way to ' + landmarks(ch, finish).pop().name + '.' : ''),
        grWays(ch).join(' · '),
        mine.streak > 1 ? mine.streak + ' days in a row' : '',
      ].filter(Boolean),
      foot: ch.name,
    },
    'ember-journey',
  );
};
A.grReact = async ({ id, k }) => {
  const gid = Object.keys(CG.grView || {}).find(x => (CG.grView[x].posts || []).some(p => String(p.id) === String(id)));
  if (!gid) return;
  const p = CG.grView[gid].posts.find(x => String(x.id) === String(id)),
    next = p.mine === k ? '' : k;
  // shown at once, then asked of the server
  p.rx = { ...(p.rx || {}) };
  if (p.mine) p.rx[p.mine] = Math.max(0, (p.rx[p.mine] || 1) - 1);
  if (next) p.rx[next] = (p.rx[next] || 0) + 1;
  p.mine = next || null;
  grcRedraw(gid);
  await (await grApi()).react(Number(id), next).catch(() => toast('That did not save'));
};
A.grSeenRef = () => {};
A.grMe = ({ id }) => {
  const g = grcFind(id);
  if (!g) return;
  const ch = cleanChallenge(g.challenge);
  openSheet(
    `${sh('You in ' + g.name)}<div class="sheet-b stack"><label class="f">The name others see<input class="inp" id="gmN" maxlength="24" value="${esc(g.me)}"></label>${ch ? `<button class="chk" data-act="grPrivTog" id="gmP" aria-pressed="${g.private}"><span class="tb"></span><span>Travel privately<small class="muted" style="display:block;font-weight:400">Leave me off the others' map</small></span></button>` : ''}<button class="chk" data-act="grPrivTog" id="gmM" aria-pressed="${g.muted}"><span class="tb"></span><span>Mute<small class="muted" style="display:block;font-weight:400">New posts are not marked for me</small></span></button></div><div class="sheet-f"><button class="btn ember" data-act="grMeSave" data-id="${id}">Save</button></div>`,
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
    toast('Saved', 'good');
  } catch (e) {
    el.disabled = false;
    toast('That did not save');
  }
};
A.grLeave = ({ id }) =>
  openSheet(
    `${sh('Leave the group?')}<div class="sheet-b"><p class="small">You stop seeing it, and your reactions and your days in the journey are taken out. Your diary is not touched.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Stay</button><button class="btn bad" data-act="grNo" data-id="${id}">Leave</button></div>`,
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

/* on Today: the journey in one line, and a tap opens the group */
function grTodayCard() {
  if (!grcOn() || S.date !== today()) return '';
  const g = grcList().find(
    x =>
      x.state === 'joined' &&
      cleanChallenge(x.challenge) &&
      challengeState(cleanChallenge(x.challenge), today()) === 'on',
  );
  if (!g) return '';
  const ch = cleanChallenge(g.challenge),
    v = (CG.grView || {})[g.id],
    me = v && v.map.find(p => p.me),
    km = me ? me.km : grMine(ch).km,
    finish = ch.mode === 'together' ? finishFor(ch, ((v && v.map.length) || 1) + ((v && v.private) || 0)) : ch.finish,
    gone = ch.mode === 'together' && v ? v.total : km,
    nx = nextMark(ch, gone, finish),
    w = wayOf(dayKept(grKept(today()), ch.counts));
  return `<button class="pstrip gr-today" data-act="grClient" data-id="${g.id}">${w ? wayIcon(w.key) : ic('flag')}<span class="grow"><b>${esc(ch.name)}</b><small style="display:block">${fmt(gone)} km${nx ? ' · ' + esc(nx.name) + ' in ' + fmt(nx.km - gone) + ' km' : ' · finished'}${w ? ' · ' + esc(w.label.toLowerCase()) + ' today' : ''}</small></span>${ic('chev-r')}</button>`;
}
