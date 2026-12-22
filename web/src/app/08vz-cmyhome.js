/* ================= Community's home (tab `community`) =================
   Built overnight on 17 December 2026 at Peter's word, from "Community: the research and the improved feature set"
   (https://claude.ai/artifact/2BnRvF7MFvtoYgdRj1E41J). The rules are in cmyhome.js and the database's answer is
   community_home(). The page reads, in order: the area's bar (Overview, Group chats, Challenges, then How this works
   and Set up), the welcome card on a first visit, Needs you (what someone is waiting on the coach for), this week
   in four counts, and a line a group. The rules that hold:
   - nothing here sends anything: Welcome and Reply open the chat with the words started, and the coach presses Send
   - a member is named only by the name they chose in that group, only in a row asking the coach to do something
   - behaviours only (posts, reactions, days kept); nobody is ranked; nothing here goes to Ember AI
   - the sample groups are worked out on the device (homeFrom) and marked Sample; a coach with groups of their own
     sees only theirs, so no sample is ever counted with them */
const CMH = { home: /** @type {any} */ (undefined), busy: false, at: 0 };

/** whether the coach has groups of their own (then only theirs are counted) */
const cmhReal = () => grOn() && Array.isArray(GR.list) && GR.list.length > 0;
async function cmhLoad(force = false) {
  if (!grOn() || CMH.busy || (!force && CMH.home !== undefined && Date.now() - CMH.at < 20000)) return;
  CMH.busy = true;
  try {
    const api = await grApi(),
      [home, rhythms] = await Promise.all([api.home(), api.rhythms(null).catch(() => [])]);
    CMH.home = home ? { ...home, rhythms: rhythms || [] } : home;
  } catch (e) {
    CMH.home = CMH.home || null;
  }
  CMH.at = Date.now();
  CMH.busy = false;
  if (isCoach() && S.tab === 'community' && !sheets.length) render();
}

/* the sample groups laid out as the database would hold them, so the same rules count them */
function cmhSampleGroups() {
  /** @type {any[]} */
  const out = [];
  const s = grSample(),
    j = grSampleJ(),
    at = (/** @type {number} */ n, /** @type {string} */ hm) => addDays(today(), n) + 'T' + hm + ':00Z';
  if (s) {
    const d = gcSampleData(s);
    out.push({
      id: s.id,
      kind: 'chat',
      name: s.name,
      created: at(-30, '08:00'),
      members: s.members.map(m => ({
        link: m.link_id,
        state: m.state,
        name: m.name,
        joined_at: m.joined_at || at(-20, '09:00'),
      })),
      posts: d.msgs.map(m => ({
        id: m.id,
        link: m.coach ? null : m.l,
        body: m.body || '',
        at: m.at,
        pinned: !!m.pinned,
      })),
      reacts: Object.keys(d.rx || {}).flatMap((/** @type {string} */ id, i) =>
        s.members.slice(0, 2).map(m => ({ post: id, link: m.link_id, at: at(-1 - i, '12:00') })),
      ),
      reports: [],
    });
  }
  if (j && j.challenge)
    out.push({
      id: j.id,
      kind: 'journey',
      name: j.name,
      created: at(-20, '08:00'),
      start: j.challenge.start,
      days: j.challenge.days,
      members: j.members.map(m => ({ link: m.link_id, state: m.state, name: m.name })),
      kept: (j.one.days || []).map(x => ({ link: x.link_id, day: x.day })),
    });
  return out;
}
/** the home to draw: the coach's own, else the sample's, marked; null while loading or with nothing at all */
function cmhData() {
  if (grOn() && GR.list === null) grLoad();
  const touring = typeof TU === 'object' && !!TU.ch && TU.ch.id === 'co-community';
  if (cmhReal() && !(touring && grSample())) {
    cmhLoad();
    return CMH.home ? { ...CMH.home, sample: false } : null;
  }
  const gs = cmhSampleGroups();
  return gs.length ? { ...homeFrom(gs, Date.now(), today()), sample: true } : null;
}
/** what the side bar counts: things someone is waiting on the coach for, in their own groups only */
function cmhCount() {
  if (!cmhReal() || !CMH.home) return 0;
  return (CMH.home.needs || []).filter(n => ['report', 'question', 'welcome'].includes(n.k)).length;
}
/** the facts Set up reads: the coach's own groups only, so a sample never ticks a row */
const cmhFacts = () => communityFacts(cmhReal() ? CMH.home : null);

/* ---------- the area's bar: the three pages, then How this works and Set up ---------- */
/** @param {'community'|'groups'|'journeys'} at */
function cmyChips(at) {
  const chip = (tab, label, tour) =>
    `<button data-act="cmyGo" data-to="${tab}" aria-pressed="${at === tab}" data-tour="${tour}">${label}</button>`;
  return `<div class="cmy-bar"><div class="seg cmy-seg" role="group" aria-label="Community">${chip('community', 'Overview', 'cmy.home')}${chip('groups', 'Group chats', 'cmy.chats')}${chip('journeys', 'Challenges', 'cmy.journeys')}</div><div class="cmy-ah">${ahButtons('community')}</div></div>`;
}

/* ---------- the page ---------- */
function cmhHome() {
  const h = cmhData(),
    now = Date.now(),
    td = today(),
    sub = 'Who is waiting on you in your group chats and challenges, and how each one is going';
  const head = `${areaHead('Community', sub, grOn() ? `<button class="btn sm ember" data-act="grNew" id="cmhNew">${ic('plus')} New group chat</button>` : '')}${cmyChips('community')}${ahWelcome('community')}`;
  if (!h) {
    if (grOn() && (GR.list === null || (cmhReal() && CMH.home === undefined)))
      return `<div class="cmy cmh" id="cmhPage">${head}<p class="empty">Loading your groups</p></div>`;
    return `<div class="cmy cmh" id="cmhPage">${head}${cmhStart()}</div>`;
  }
  const rows = needRows(h, now),
    w = h.week || {},
    lines = (h.groups || []).filter(l => !l.closed).concat((h.groups || []).filter(l => l.closed));
  const sample = h.sample
    ? `<div class="banner" id="cmhSample">${ic('users')}<span>Your sample clients in a sample chat and challenge, with invented messages. Nothing here is stored or sent, and it is never counted with your own.${grOn() ? ' Your own groups take its place once you start one.' : ''}</span></div>`
    : '';
  const needs = `<section class="card stack cmh-needs" id="cmhNeeds" data-tour="cmy.needs"><div class="between"><h2>Needs you</h2>${rows.length ? `<span class="pill ${rows.some(r => ['report', 'question', 'welcome'].includes(r.k)) ? 'ember' : ''}">${rows.length}</span>` : ''}</div>${
    rows.length
      ? `<div class="cmh-rows">${rows
          .map(
            r =>
              `<div class="cmh-r" data-k="${r.k}"><span class="cmh-ic">${ic(CMH_IC[r.k] || 'chat')}</span><span class="grow" style="min-width:0"><b class="small">${esc(r.t)}</b><span class="tiny muted cmh-s">${esc(r.s)}</span></span><button class="btn sm ${['question', 'welcome', 'report'].includes(r.k) ? 'ember' : 'ghost'}" data-act="${r.act}"${Object.entries(
                r.data,
              )
                .map(([k, v]) => ` data-${k}="${esc(String(v))}"`)
                .join('')}>${esc(r.go)}</button></div>`,
          )
          .join('')}</div>`
      : `<p class="small muted" id="cmhClear">Nothing is waiting on you. Every question has an answer and everyone new has been welcomed.</p>`
  }</section>`;
  const fig = (k, n, words) =>
    `<div data-k="${k}"><b class="tn">${n}</b><span class="tiny muted">${esc(words)}</span></div>`;
  const week = `<section class="card stack" id="cmhWeek" data-tour="cmy.week"><h2>This week</h2><div class="mh-figs cmh-figs">${fig('members', w.members || 0, 'in your chats')}${fig('active', w.active || 0, 'wrote or reacted')}${fig('posts', w.posts || 0, (w.posts || 0) === 1 ? 'post from you' : 'posts from you')}${fig('travellers', w.travellers || 0, 'on a challenge now')}</div><p class="tiny muted">Counted from who wrote, reacted or kept a habit, never from what they ate, weighed or shared with you alone. Nobody is ranked.</p></section>`;
  const groups = `<section class="card stack" id="cmhGroups" data-tour="cmy.groups"><div class="between"><h2>Your groups</h2>${grOn() ? `<button class="btn sm ghost" data-act="jrNew" id="cmhJr">${ic('flag')} New challenge</button>` : ''}</div>${
    lines.length
      ? `<div class="cmh-gs">${lines
          .map(
            l =>
              `<button class="cmh-g" data-act="${l.kind === 'journey' ? 'jrOpen' : 'grOpen'}" data-id="${esc(String(l.id))}"><span class="cmh-ic">${l.kind === 'journey' ? wayIcon('train') : ic('chat')}</span><span class="grow" style="min-width:0"><span class="row" style="gap:6px"><b class="small ell">${esc(l.name)}</b>${l.kind === 'journey' ? '<span class="pill">Challenge</span>' : ''}${l.to_all && l.kind === 'chat' ? '<span class="pill">Everyone</span>' : ''}</span><span class="tiny muted" style="display:block">${esc(groupLine(l, now, td))}${(
                h.rhythms || []
              )
                .filter(r => r.on && r.group === l.id && !l.closed)
                .map(r => ` Weekly post ${rhythmWhen(r)}.`)
                .join('')}</span></span>${ic('chev-r')}</button>`,
          )
          .join('')}</div>`
      : cmhStart(true)
  }</section>`;
  return `<div class="cmy cmh" id="cmhPage">${head}${sample}<div class="cmh-grid">${needs}<div class="stack">${week}${groups}</div></div>${grFoot}</div>`;
}
const CMH_IC = { report: 'alert', question: 'chat', welcome: 'hand', travel: 'flag', quiet: 'clock', asked: 'send' };
function cmhStart(inner = false) {
  const body = `<p class="small muted">A group chat is a conversation for a set of your clients who join by choice, under a name they pick. A challenge takes them along a route as they keep their habits, to a finish everyone can reach.</p>${grOn() ? `<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn ember" data-act="grNew">${ic('plus')} New group chat</button><button class="btn ghost" data-act="jrNew">${ic('flag')} New challenge</button></div>` : '<p class="small muted">Group chats work between real accounts: sign in, and invite a client.</p>'}`;
  return inner ? body : `<section class="card stack" id="cmhStart"><h2>Start your first group</h2>${body}</section>`;
}

/* ---------- the actions: each opens the chat with the words started; the coach sends ---------- */
/** open a chat with a draft, the composer ready; nothing is sent */
function cmhOpenWith(/** @type {string} */ id, /** @type {string} */ words, pin = false) {
  const g = grFind(id);
  if (!g) return;
  closeAll();
  if (words && !(GQ.draft[id] || '').trim()) GQ.draft[id] = words;
  GQ.id = id; // the chat keeps the draft and the pin as it opens (gcStart clears them only for another chat)
  if (pin) GQ.pin = true;
  A.grOpen({ id });
  if (g.sample) toast('In the sample nothing is sent. Your own chats work the same way.');
  setTimeout(() => {
    const t = /** @type {HTMLTextAreaElement | null} */ ($('#gcT'));
    if (t) {
      t.focus();
      t.setSelectionRange(t.value.length, t.value.length);
    }
  }, 60);
}
A.cmhWelcome = ({ id, name }) => cmhOpenWith(id, welcomeWords(name));
A.cmhReply = ({ id, name }) => cmhOpenWith(id, name && name !== 'A member' ? name + ', ' : '');
/** Set up's "Clients asked in": the first chat of their own that does not already ask everyone, else a new chat */
A.cmhAsk = () => {
  const g = (GR.list || []).find(x => !grIsJ(x) && !x.closed && !x.to_all);
  closeAll();
  return g ? A.grAsk({ id: g.id }) : A.grNew();
};
/** Set up's "A pinned welcome": the first chat of their own, with Pin it on */
A.cmhPin = () => {
  const g = (GR.list || []).find(x => !grIsJ(x) && !x.closed);
  if (!g) return A.grNew();
  cmhOpenWith(g.id, '', true);
  toast('Write what the chat is for. It is pinned when you send it.');
};
