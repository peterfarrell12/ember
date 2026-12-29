/* ================= coaching between real accounts =================
   Signed in, a coach and a client are two accounts joined by a link the client accepts (coaching.js and
   supabase/migrations, coaching). This file is that link's screens and its plumbing. The coach screens
   themselves (08-coach.js, 08d-clients.js, 08e-chat.js) are unchanged: they read LIVE and call pushAssign,
   and here those are fed from the coaching tables instead of the prototype's shared documents.

   The rules that matter:
   - A coach sees only the copy the client's own app sends, cut to what the client shares (sharedCopy).
   - A coach never writes into a client's diary. A programme or new targets arrive as an offer the client
     accepts or declines.
   - "See their app" shows that copy through the app's own screens, read-only: nothing is read from or
     written to either person's account while it is open (LENS, in 01-core.js). */
const CG = {
  coach: null,
  shareN: 0, // how many times what is shared has been changed here (cgShareKept)
  clients: [],
  at: 0,
  busy: /** @type {Promise<void> | null} */ (null), // the read under way
  next: /** @type {Promise<void> | null} */ (null), // a forced one waiting for it
  recent: null,
  sent: '',
  page: null,
  inbox: [],
  cks: [],
  ck: {},
  copies: {}, // the last copy each client sent, by link
};
const coachingOn = () => FEATURES.coach && Store.durable && authConfigured();
const cgApi = async () => coachingApi(await supabaseClient(), Store.uid);
const hasCoach = () => coachingOn() && !!CG.coach;
/* A coach as their own client (owner's approval, 9 December 2026, decision 2 of "Fixes from Cillian's 9 Dec call:
   the plan"): the one link on which the coach and the client are the same account. Their own diary, the Me side,
   is then that client, so they see what a client sees. It is marked You wherever a coach's clients are listed and
   never counts toward their plan (the database's rule: supabase/migrations/20261227150500_coach_own_client.sql). */
const cgOwn = l => !!l && !!l.client_id && l.client_id === l.coach_id;
const ownClient = () => coachingOn() && cgOwn(CG.coach);
const CG_WHY = {
  not_found: 'That code is not right, or it has already been used. Ask your coach for a new one.',
  own_invite: 'That is your own invitation. Send it to your client.',
  get already_coached() {
    return 'You already have a coach on Ember. Ask them to end your coaching first: only a coach can end it.';
  },
  too_many_clients: 'You have reached the most clients one coach can have for now.',
  plan_limit: 'Your plan is full. Invitations not yet accepted count too: cancel one, or move to a bigger plan.',
  coach_full: 'Your coach cannot take on another client just now. Ask them to check their Ember plan.',
  plan_lapsed:
    'Your Ember plan needs paying before you can send anything new. You can still read everything and message clients.',
  too_large: 'That is too large to send.',
};
const cgWhy = e => CG_WHY[e && e.code] || 'That did not go through. Check your connection and try again.';
const cgAreas = share => SHARE_AREAS.filter(a => share && share[a]).map(a => SHARE_LABEL[a][0]);
const cgList = words =>
  words.length > 1 ? words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1] : words[0] || '';

/* The link with a coach is kept on the device too, and stands until the account answers. Without it a person who
   opened Ember with no signal had no coach as far as the app knew: what they wrote stayed on the phone, and nothing
   said so. Only the link itself is kept: who the coach is and what is shared. It is marked `kept` until the account
   has answered, and what is shared may have changed since (on another device, or a moment before Ember was closed), so
   nothing about the person is sent on the strength of it: cgSure() is the link as the account has it, or null. */
const cgLinkKey = () => 'ember:coach:' + Store.uid;
function cgLinkKnown() {
  if (coachingOn() && !DEMO && !CG.coach && !CG.at) {
    const l = LS.get(cgLinkKey());
    CG.coach = l ? { ...l, kept: 1 } : null;
  }
}
const cgSure = () => (CG.coach && !CG.coach.kept ? CG.coach : null);
/* the same, asking the account first when it has not answered yet; null, having said so, when it cannot be reached */
async function cgSureNow() {
  if (CG.coach && CG.coach.kept) await cgLoad(true);
  if (CG.coach && CG.coach.kept) toast(cgWhy({ code: 'unavailable' }));
  return cgSure();
}
/* What is shared was changed and the account has it. A read of the link already under way when it changed brings the
   old answer: it must not put the switch back where it was, nor have a copy sent that is cut to the old choice. */
function cgShareKept(l, share) {
  CG.shareN++;
  l.share = share;
  if (CG.coach && CG.coach.id === l.id) CG.coach.share = share; // the link may have been read again meanwhile
  cgLinkKeep(l);
  CG.sent = '';
  CG.wkSent = {}; // the weekly summaries were removed with the old choice: send them again, cut to the new one
}
function cgLinkKeep(coach) {
  if (coach && coach.status !== 'invited') LS.set(cgLinkKey(), coach);
  else LS.del(cgLinkKey());
}

/* ---------- loading: my links, what my clients have sent, what my coach has set ---------- */
async function cgLoad(force) {
  if (!coachingOn() || DEMO || (!force && (CG.busy || Date.now() - CG.at < 20000))) return;
  // a forced read follows a change just made (joining, an invitation withdrawn), which a read already under way
  // may have started too early to see: one more waits its turn, shared by everyone who asks meanwhile
  if (CG.busy)
    return (CG.next ||= CG.busy.then(() => {
      CG.next = null;
      return cgLoad(true);
    }));
  CG.busy = cgRead(force)
    .catch(() => {})
    .then(() => {
      CG.busy = null;
    });
  return CG.busy;
}
async function cgRead(force) {
  const shareN = CG.shareN;
  const mark = () =>
    JSON.stringify([
      CG.coach,
      CG.clients,
      Object.values(CG.copies).map(r => [r.link_id, r.updated_at]), // when each copy was sent, not the copies: they are large
      CG.inbox,
      CG.cks,
      CG.page,
      CG.inbox2,
      CG.team,
      P.co,
      CG.wk,
      PAY.reqs,
      PAY.acct,
      PAY.srv,
      P.coEnded,
    ]);
  const before = mark();
  let drew = false,
    paid = null;
  try {
    const api = await cgApi();
    /* What is read here hardly depends on each other, and one after another it was some fifteen trips to the server
       before a coach saw their clients on a phone. So each is asked for once, as early as it is known to be wanted,
       and waited for where it is used. Nothing below draws until all of it is in. */
    const wait = {},
      ask = (k, run) => {
        if (!wait[k]) {
          wait[k] = run();
          wait[k].catch(() => {}); // whoever waits for it hears about it
        }
        return wait[k];
      },
      reads = {
        links: () => api.links(),
        pay: () => payLoad(force), // what is being paid between coach and client
        apps: () => api.applications(),
        invites: () => api.invitesForMe(),
        former: () => api.former(),
        page: () => api.myPage(),
        team: () => tmLoad(force), // the team this coach owns or is in (08vw-team.js)
        copies: () => api.statuses(CG.copies),
        inbox: () => api.inbox(200), // every client's form answers, for the inbox and the overdue list
        daily: () => (api.dailies ? api.dailies(addDays(today(), -13)) : Promise.resolve([])), // a fortnight of daily ones
        rounds: () => api.rounds(), // when each check-in went out, was opened, was reminded
        weeks: () => api.weeksAll(addDays(ckWeek(), -84)),
        outbox: () => outboxLoad(), // messages written for later
      },
      get = k => ask(k, reads[k]);
    const lead = P.mode === 'coach';
    ['links', 'pay', 'apps', ...(lead ? ['former', 'page', 'team'] : [])].forEach(get);
    // whoever had clients at the last look, or has not looked yet, very likely has them now
    if (lead && (!CG.at || CG.clients.some(l => l.client_id)))
      ['copies', 'inbox', 'daily', 'rounds', 'weeks', 'outbox'].forEach(get);
    paid = get('pay'); // part of it is a server function, which can take seconds: it draws by itself when it is in
    if (!P.coHad && !LS.get('ember:coachcode')) get('invites');
    if (P.coHad) ask('set', () => api.assigned(P.coHad));
    const { clients, coach } = await get('links');
    CG.clients = clients;
    if (coach && CG.coach && CG.coach.id === coach.id && CG.shareN !== shareN) coach.share = CG.coach.share; // changed since this was asked for
    CG.coach = coach;
    cgLinkKeep(coach);
    // no coach any more: what the last one set (forms, phases, habits and the rest) goes with them
    // the profile remembers that there is a coach, so that the coaching ending is noticed even when nothing was set
    if (coach && coach.status !== 'invited' && P.coHad !== coach.id) {
      P.coHad = coach.id;
      delete P.coEnded;
      saveProfile();
    }
    if (!coach && (P.coHad || P.co || P.ckForm || P.coachBrand || P.exBy)) {
      // the coach ended it (or their account went): said once on Today. Not when the person ended it themselves
      const last = await api.lastEnded().catch(() => null);
      // nor when the coach was themselves, trying the client's side: they ended it and know
      if ((!last || last.ended_by !== 'client') && !(last && last.coach_id === Store.uid))
        P.coEnded = { n: (last && last.coach_name) || '', d: today() };
      delete P.coHad;
      for (const k of [
        'co',
        'coAsk',
        'ckForm',
        'coachBrand',
        'asg',
        'offer',
        'evSeen',
        'consultSent',
        'selfSent',
        'ckSent',
        'screenSent',
        'agreeSent',
        'exBy',
        'tBy',
        'coachMsg',
      ])
        delete P[k];
      P.exAdd = false; // exercise calories were the coach's choice, so they go with the coach
      saveProfile();
    }
    CG.at = Date.now();
    const said = cgMsgsRead(); // new messages on every link, laid into the conversations below
    said.catch(() => {});
    const linked = clients.filter(l => l.client_id);
    if (P.mode === 'coach') {
      fmrMark(linked); // a client's record remembers its link, for Former clients (08vq-ending.js)
      CG.former = await get('former').catch(() => CG.former || []);
      CG.page = await get('page').catch(() => CG.page);
    }
    if (P.mode === 'coach') cgKitSync(api); // what a new client gets the moment they accept, kept on the server
    if (linked.length && P.mode === 'coach') {
      const sent = (CG.copies = await get('copies'));
      const next = {};
      for (const l of linked) {
        const row = sent[l.id];
        next[l.client_id] = {
          ...(row ? row.data : { st: {}, ev: [] }),
          name: (row && row.data.name) || l.client_name || 'Client',
          share: l.share,
          _link: l.id,
          _status: l.status,
        };
      }
      LIVE = next;
      cgBroughtApply(linked, clients);
      await cgWelcome(api, linked);
      CG.inbox2 = await get('inbox');
      CG.daily = await get('daily').catch(() => CG.daily || []);
      CG.rounds = await get('rounds').catch(() => CG.rounds || []);
      const wk = Object.fromEntries(linked.map(l => [l.id, []]));
      for (const w of await get('weeks')) if (wk[w.link_id]) wk[w.link_id].push(w);
      CG.wk = wk; // weekly summaries, for engagement, the last weeks and the roadmap
      await get('outbox');
      // the coach's own rules: run on the server, and on the device for the clients only it can reach
      const ruled = auMark();
      auLoad(true).then(() => auMark() !== ruled && drawSoon());
      auLocalRun();
      castsSync().catch(() => {}); // broadcasts: the old record moved once, who each reaches kept up to date
    } else if (!linked.length) {
      LIVE = {};
      CG.copies = {};
    }
    if (coach && coach.status !== 'invited') {
      const team = ask('myteam', () => api.teamForMe()), // the team their coach works in, if any (kept below)
        set = await (P.coHad === coach.id ? ask('set', () => api.assigned(coach.id)) : api.assigned(coach.id));
      if (set) applyAssign(set, true);
      // the client's time zone, so a check-in the coach set for 09:00 comes at 09:00 where they are
      const tz = (() => {
        try {
          return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
        } catch (e) {
          return '';
        }
      })();
      if (tz && CG.tzSent !== tz && coach.status === 'active') {
        CG.tzSent = tz;
        api.tz(tz).catch(() => {});
      }
      if (P.ckForm || (P.co && (P.co.consult || P.co.self || P.co.screen))) CG.cks = await api.checkins(coach.id, 4);
      // the team their coach works in, if any, and whether they agreed to its owner seeing what they share
      CG.team = await team.catch(() => CG.team || null);
      // a move to another coach in that team, waiting on them or agreed for a day ahead (08vw-team.js)
      CG.move = CG.team ? await api.teamMoveForMe().catch(() => CG.move || null) : null;
      cgPublish();
      cgWeeksSend();
    }
    if (!coach || coach.status === 'invited') CG.team = CG.move = null;
    if (P.mode === 'coach') await get('team');
    drew = await cgMsgs(said);
    // an invitation a coach addressed to this person's email shows up without a code being passed along
    // (not while an invitation is open on the screen: that is most likely the same one)
    if (!coach && !LS.get('ember:coachcode') && !$('#cjBody')) {
      const mine = (await get('invites').catch(() => [])) || [],
        inv = mine.find(i => !(P.invSeen || []).includes(i.code));
      if (inv) {
        P.invSeen = (P.invSeen || []).concat([inv.code]).slice(-20);
        saveProfile();
        LS.set('ember:coachcode', inv.code);
        setTimeout(cgOfferInvite, 0);
      }
    }
    // applications: those waiting for this coach, and one of this person's own that a coach has accepted
    const apps = await get('apps');
    CG.inbox = apps.inbox;
    const taken = apps.mine.find(a => a.status === 'accepted' && a.code && !(P.appSeen || []).includes(a.id));
    if (taken && !coach) {
      P.appSeen = (P.appSeen || []).concat([taken.id]).slice(-20);
      saveProfile();
      LS.set('ember:coachcode', taken.code); // offered like an invite link: they choose what to share
      setTimeout(cgOfferInvite, 0);
    }
  } catch (e) {}
  const now = mark();
  if ((drew || now !== before) && !sheets.length && S.ready) render();
  if (paid) paid.then(() => mark() !== now && drawSoon()).catch(() => {});
}
/* A coach's starter for new clients (set on Your page): a welcome message, the consultation form and the
   check-in, sent once to each client when they first appear, along with what every client gets (the vault,
   recipes and the menu of the week). Nothing is sent to clients who were already linked when it was set. */
/* the form a new client gets: the one the coach chose on the Forms page, else their own first one, else Ember's */
async function cgNewForm(kind) {
  await formsLoad();
  const f = formsOf(kind).find(x => x.id === (CO.newForm || {})[kind]) || formsOf(kind)[0] || FORM_STARTERS[kind];
  return { title: f.title, qs: clone(f.qs), fid: f.id || '' };
}
/* The same starter, kept on the server (coach_starter), so a new client has it the moment they accept and not
   when the coach next opens Ember. It is built from what the coach has set, exactly as cgWelcome would send
   it, and saved again whenever that changes. Nothing about any client is in it. */
async function cgKitBuild() {
  const st = CO.starter || {},
    parts = {};
  if (st.msg) parts.msg = { t: st.msg };
  if (CO.hours) parts.hours = { t: CO.hours };
  if (st.consult) {
    const f = await cgNewForm('consult');
    parts.consult = { form: { title: f.title, qs: f.qs }, wd: 0, every: 1 };
  }
  if (st.ck) {
    const f = await cgNewForm('checkin');
    parts.checkin = { form: { title: f.title, qs: f.qs }, wd: ckNewDay(CO.ckSend), every: 1, ...ckSendOf(CO.ckSend) };
  }
  for (const k of ['vault', 'recipes', 'menu']) if (CO[k]) parts[k] = CO[k];
  const pg = CG.page;
  if (pg) parts.brand = { name: pg.name, colour: pg.brand, slug: pg.open ? pg.slug : '', photo: pg.photo || '' };
  const kit = { parts };
  if (st.pkg) {
    const pk = await cgPkgKit(st.pkg, st.pkgWhen);
    if (pk) kit.pkg = pk;
  }
  return kit;
}
/* a package as the server starts it for a new client: the package, any that follow it, and the lessons they name */
async function cgPkgKit(id, when) {
  if (!LIB.items) await libLoad();
  if (!pkgList().some(x => x.id === id)) return null;
  const chain = pkgChain(id, '2000-01-01', pkgBodyById),
    iids = new Set();
  for (const x of chain) {
    const b = pkgClean(pkgBodyById(x.id));
    for (const s of b.steps) if (s.iid) iids.add(s.iid);
    if (b.welcome) iids.add(b.welcome);
  }
  return {
    when: when === 'mon' ? 'mon' : 'now',
    chain: chain.map(x => ({
      id: x.id,
      off: Math.round((Date.parse(x.start) - Date.parse('2000-01-01')) / 864e5),
    })),
    iids: [...iids].slice(0, 200),
  };
}
async function cgKitSync(api) {
  if (!coachingOn() || DEMO || !P.coachSetup) return;
  try {
    const kit = await cgKitBuild(),
      sig = JSON.stringify(kit);
    if (sig === CG.kitSig) return;
    await api.starterSave(kit);
    CG.kitSig = sig;
  } catch (e) {}
}
async function cgWelcome(api, linked) {
  const st = CO.starter || {},
    kit = CO.vault || CO.recipes || CO.menu,
    own = CO.invStart || {};
  if (!(st.msg || st.ck || st.consult || st.pkg || kit || Object.keys(own).length)) return;
  CO.welcomed = CO.welcomed || {};
  let any = false;
  for (const l of linked) {
    if (l.status !== 'active' || CO.welcomed[l.id]) continue;
    // what the coach chose for this one person when adding them (08lb-addclient.js), over what everyone gets
    const mine = own[l.id] || {},
      wdOf = () => (Number.isInteger(mine.wd) ? mine.wd : ckNewDay(CO.ckSend));
    try {
      const rec = () => recOf('u:' + l.client_id), // looked up each time: records can be re-read between sends
        pick = cgNewForm;
      if (l.welcomed_at) {
        // the server handed the kit over when they accepted: only the coach's own record of it is left to keep
        if (st.consult) {
          const { fid, ...form } = await pick('consult');
          rec().consult = { ...form, fid, wd: 0, every: 1 };
        }
        if (st.ck) {
          const { fid, ...form } = await pick('checkin');
          rec().ck = { ...form, fid, wd: wdOf(), every: 1, ...ckSendOf(CO.ckSend) };
        }
        cgStartKept(rec(), mine);
        delete own[l.id];
        CO.welcomed[l.id] = 1;
        any = true;
        continue;
      }
      if (st.msg) await api.assign(l.id, 'msg', { d: today(), t: st.msg });
      if (CO.hours) await api.assign(l.id, 'hours', { t: CO.hours });
      if (st.consult) {
        const { fid, ...form } = await pick('consult');
        await api.assign(l.id, 'consult', { form, wd: 0, every: 1 });
        rec().consult = { ...form, fid, wd: 0, every: 1 };
      }
      if (st.ck) {
        const { fid, ...form } = await pick('checkin');
        const send = ckSendOf(CO.ckSend), // it sends itself, as the coach last chose
          wd = wdOf();
        await api.assign(l.id, 'checkin', { form, wd, every: 1, ...send });
        rec().ck = { ...form, fid, wd, every: 1, ...send };
      }
      await cgShareKit(api, l.id);
      const prog = mine.pid && (TEMPLATES.find(t => t.id === mine.pid) || S.progs[mine.pid]);
      if (prog) await api.assign(l.id, 'prog', { p: progForClient(prog) });
      if (mine.upd) await api.assign(l.id, 'upd', { what: mine.upd, why: mine.why || '', d: today() });
      if (mine.pkg === 'none') {
        // no package for this one
      } else if (mine.pkg) {
        if (!LIB.items) await libLoad();
        if (pkgList().some(x => x.id === mine.pkg))
          await pkgStartChain(
            api,
            mine.pkg,
            [l.id],
            mine.pkgWhen === 'mon' ? addDays(today(), (8 - pdate(today()).getDay()) % 7 || 7) : today(),
          );
      } else await pkgWelcome(api, l.id); // a package that starts for each new client
      cgStartKept(rec(), mine);
      delete own[l.id];
      CO.welcomed[l.id] = 1;
      any = true;
    } catch (e) {}
  }
  if (any) saveCO();
}
/* the coach's own record of what a new client was given when added: the programme, and the request for photos */
function cgStartKept(rec, mine) {
  if (mine.pid) rec.progId = mine.pid;
  if (mine.upd) rec.upd = { what: mine.upd, d: today() };
}
/* the last fortnight of the diary, read once, so the copy sent to a coach can show recent days */
async function cgRecentDays() {
  if (!CG.recent) {
    const from = addDays(today(), -14);
    CG.recent = {};
    for (const d of await Store.list('days')) if (d.date && d.date >= from) CG.recent[d.date] = d;
  }
  return { ...CG.recent, ...S.days };
}
/* the sets of my last twelve sessions, for my coach's review of them (shared with Training) */
async function cgSessSets() {
  try {
    const ids = new Set(TR.sess.slice(0, 12).map(s => s.id)),
      all = (await Store.list('sessions')).filter(s => s && ids.has(s.id));
    return all.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : a.id < b.id ? 1 : -1));
  } catch {
    return [];
  }
}
/* Send my coach the copy they may see. At most once a minute, and only when something has changed. */
async function cgPublish() {
  const l = cgSure();
  if (!coachingOn() || DEMO || !l || l.status !== 'active' || !P.onboarded) return;
  clearTimeout(CG.later);
  const wait = 60000 - (Date.now() - lastPub);
  if (wait > 0) return void (CG.later = setTimeout(cgPublish, wait + 500)); // the latest change still goes, a little later
  lastPub = Date.now();
  const shareN = CG.shareN;
  // what is shared changed while this copy was being made or sent: another goes at once, cut to the new choice
  const again = () => {
    if (shareN === CG.shareN) return false;
    CG.sent = '';
    lastPub = 0;
    cgPublish();
    return true;
  };
  try {
    const copy = sharedCopy(
      {
        name: P.coachName || l.client_name,
        goal: P.goalKg ? 'Reach ' + P.goalKg + ' kg' : '',
        st: myStatus(),
        ev: myEvents(),
        msgs: (P.thread || []).filter(m => m.f === 'u'),
        profile: { ...P, race: myRace() },
        days: await cgRecentDays(),
        train: { ...TR, sx: await cgSessSets() },
        progs: S.progs,
        cycle: cyMine(), // only at the level chosen for this coach; nothing when it is not shared
        today: today(),
      },
      l.share,
    );
    copy.resp = P.offerResp || {};
    copy.calr = calRespTrim(P.calResp || {}, [...(((P.co || {}).cal || {}).list || []), ...pkgCalMine()]); // ticks on what the coach put on a day, and a package's calendar steps
    copy.less = lessonCounts(); // how far through each of the coach's courses
    copy.pkg = pkgCopy(
      P.pkgDone || {},
      pkgMine().map(r => r.id),
    ); // which steps of each package are done, and nothing else
    copy.pkr = pkgReflCopy(
      P.pkgRefl || {},
      pkgMine().map(r => r.id),
    ); // only the reflections the client chose to send
    const ech = ecCoachCopy(); // Ember challenges, only those the client switched "let my coach see" on for
    if (ech.length) copy.ech = ech;
    const same = JSON.stringify({ ...copy, v: 0 });
    if (same === CG.sent) return;
    const api = await cgApi();
    if (again()) return;
    await api.publish(copy);
    if (again()) return;
    CG.sent = same;
  } catch (e) {}
}
/* Coach: set one part of what a client has been given. */
async function cgAssign(uid, part, val) {
  const l = CG.clients.find(x => x.client_id === uid && x.status !== 'invited');
  try {
    if (!l) throw { code: 'not_found' };
    await (await cgApi()).assign(l.id, part, val);
    return true;
  } catch (e) {
    toast(
      e && e.code === 'not_found'
        ? 'They are no longer linked to you, so that was not sent.'
        : 'That could not be sent to the client. Check your connection and try again.',
    );
    return false;
  }
}

/* ---------- the client: a programme or new targets from the coach arrive as an offer ---------- */
function cgOffers(a, seen) {
  let changed = false;
  P.offer = P.offer || {};
  for (const k of ['prog', 't', 'rehab']) {
    if (!a[k] || a[k].v <= (seen[k] || 0)) continue;
    if (k === 'prog' && !a.prog.p) continue;
    if (k === 'rehab' && !a.rehab.plan) continue;
    // a quick change from the coach (calories, protein) applies straight away and is said on Today, unless the
    // person chose to be asked first (08wn-feedback.js)
    if (k === 't' && planQuick(a.t)) {
      seen.t = a.t.v;
      changed = true;
      continue;
    }
    P.offer[k] = a[k];
    seen[k] = a[k].v;
    changed = true;
  }
  // the days of the week the coach suggests training on: an offer like the others
  if (a.days && a.days.v > (seen.days || 0)) {
    const days = [...new Set((a.days.days || []).map(Number).filter(n => n >= 0 && n <= 6))].sort();
    if (days.length) P.offer.days = { days, v: a.days.v };
    seen.days = a.days.v;
    changed = true;
  }
  // the coach asks to see more: a question to answer, never a change (08r-desk.js)
  if (a.ask && a.ask.v > (seen.ask || 0)) {
    P.offer.ask = { areas: (a.ask.areas || []).slice(0, 4), why: String(a.ask.why || '').slice(0, 120), v: a.ask.v };
    seen.ask = a.ask.v;
    changed = true;
  }
  // the same question about the cycle, kept apart: it has a consent of its own and no answer goes back (08wl-cycle.js)
  if (a.cyask && a.cyask.v > (seen.cyask || 0)) {
    P.offer.cyask = { why: String(a.cyask.why || '').slice(0, 120), v: a.cyask.v };
    seen.cyask = a.cyask.v;
    changed = true;
  }
  return changed;
}
/* a set of targets in words: 2,200 kcal a day, 150 g protein, 60 g fat… */
const tgWords = t =>
  [
    fmt(t.k) + ' kcal a day',
    t.kT ? fmt(t.kT) + ' kcal on training days' : '',
    t.ex ? "exercise you log added to that day's budget" : '',
    t.p ? t.p + ' g protein' : '',
    t.c ? t.c + ' g carbohydrate' : '',
    t.f ? t.f + ' g fat' : '',
    t.fi ? t.fi + ' g fibre' : '',
    t.w ? fmt(t.w) + ' ml water' : '',
    t.su ? 'at most ' + t.su + ' g sugars' : '',
    t.sf ? 'at most ' + t.sf + ' g saturates' : '',
    t.sa ? 'at most ' + t.sa + ' g salt' : '',
    t.caf ? 'at most ' + t.caf + ' mg caffeine' : '',
  ]
    .filter(Boolean)
    .join(', ');
/* the lowest daily calorie target Ember sets by itself (the same floor the retune uses) */
/* The coach's welcome, at the top of Today until it is read: who it is from, their words, and the first thing
   they ask for. It is there from the moment the invitation is accepted (coach_starter_apply). */
// eslint-disable-next-line no-unused-vars -- drawn on Today (03b-home.js)
function fromCoachCard() {
  if (!hasCoach() || !P.coachMsg || !P.coachMsg.t || S.date !== today()) return '';
  const who = CG.coach.coach_name || 'Your coach',
    first = formsDue().find(f => f.kind === 'consult'),
    face = photoOk(P.coachPhoto)
      ? `<img class="av ph" src="${P.coachPhoto}" alt="">`
      : `<span class="av">${esc(initials(who))}</span>`;
  return `<section class="card stack fc" id="fromCoach"><div class="row" style="gap:10px">${face}<div class="grow" style="min-width:0"><div class="tiny muted">From your coach</div><h2 class="ell">${esc(who)}</h2></div></div><p class="small fc-t">${esc(P.coachMsg.t)}</p>${
    first
      ? `<button class="btn sm ember" data-act="cgCheckin" data-kind="consult">Fill in your consultation</button>`
      : ''
  }<div class="two"><button class="btn sm ${first ? 'ghost' : 'ember'}" data-act="chat">Reply</button><button class="btn sm ghost" data-act="coachMsgOk">Got it</button></div></section>`;
}
/* Targets a person set for themselves before their coach has sent any: said once under the day's figures, for
   the first fortnight with a coach. The coach's own arrive as an offer, as always. */
// eslint-disable-next-line no-unused-vars -- drawn on Today (03b-home.js)
function ownTargetsNote() {
  if (!coached() || P.tBy === 'coach' || (P.offer && P.offer.t) || S.date !== today()) return '';
  const at = CG.coach.accepted_at ? new Date(CG.coach.accepted_at).getTime() : 0;
  if (!at || Date.now() - at > 14 * 864e5) return '';
  return `<p class="tiny muted" id="ownTg" style="margin:-4px 2px 0">These are the targets you set yourself, until ${esc(CG.coach.coach_name || 'your coach')} sends you theirs. You choose whether to use them.</p>`;
}
function cgOfferCard() {
  if (!hasCoach() || !P.offer) return '';
  const who = esc(CG.coach.coach_name),
    out = [];
  // a programme can be read before it is answered
  const card = (k, title, detail, yes, no) =>
    `<section class="card stack" style="border-color:var(--ember)"><div><div class="tiny muted">From your coach, ${who}</div><h2>${title}</h2></div><p class="small">${detail}</p>${k === 'prog' && guided() ? `<button class="link" data-act="cgOfferSee" style="align-self:flex-start">See what is in it</button>` : ''}<div class="two"><button class="btn sm ember" data-act="cgOfferYes" data-k="${k}">${yes}</button><button class="btn sm ghost" data-act="cgOfferNo" data-k="${k}">${no}</button></div></section>`;
  // a programme the coach set to start on a later day reaches the person on that day (08vr-schedule.js)
  const p = P.offer.prog && !(P.offer.prog.on > today()) && P.offer.prog.p;
  if (p && progSame(P.offer.prog))
    out.push(
      card(
        'prog',
        'Changes to your programme: ' + esc(p.n),
        'Your coach has changed the programme you are on. Taking the changes keeps your place in it; your past sessions stay.',
        'Take the changes',
        'Not now',
      ),
    );
  else if (p)
    out.push(
      card(
        'prog',
        'A programme for you: ' + esc(p.n),
        `${p.days.length} day${p.days.length === 1 ? '' : 's'} a week${p.weeks ? ' for ' + p.weeks + ' weeks' : ''}. ${activeProg() ? 'Using it replaces the programme you are on now; your past sessions stay.' : 'Have a look, then start when you are ready.'}`,
        'Use this programme',
        'Not now',
      ),
    );
  // a rehab plan is offered like a programme: it replaces the plan they are on only if they say so
  const rh = P.offer.rehab && P.offer.rehab.plan;
  if (rh)
    out.push(
      card(
        'rehab',
        'A rehab plan for you: ' + esc(rh.n),
        `${rh.phases.length} phase${rh.phases.length === 1 ? '' : 's'}.${TR.rehab ? ' Using it replaces the rehab plan you are on now; what you logged stays.' : ''} ${REHAB_COACH}`,
        'Use this plan',
        'Not now',
      ),
    );
  const t = P.offer.t;
  if (t)
    out.push(
      card(
        't',
        'New targets',
        `${tgWords(t)}. Yours now: ${fmt(P.t.k)} kcal${t.p ? ' and ' + P.t.p + ' g of protein' : ''}.${P.exAdd && !t.ex ? ' Exercise you log would no longer be added to your budget.' : ''}${t.k < kcalFloor(P.sex) ? ` This is below ${fmt(kcalFloor(P.sex))} kcal, the lowest daily target Ember sets by itself. Talk it through with your coach before using it, and with a doctor if you have a health condition.` : ''}`,
        'Use these targets',
        'Keep mine',
      ),
    );
  for (const e of P.offer.ev || [])
    out.push(
      `<section class="card stack" style="border-color:var(--ember)"><div><div class="tiny muted">From your coach, ${who}</div><h2>${esc(e.t)}</h2></div><p class="small">${longDate(e.d)}${e.tm ? ' at ' + e.tm : ''}${e.min ? ', ' + e.min + ' minutes' : ''}. Add it to your calendar?</p><div class="two"><button class="btn sm ember" data-act="cgEvYes" data-id="${e.id}">Add to my calendar</button><button class="btn sm ghost" data-act="cgEvNo" data-id="${e.id}">Not for me</button></div></section>`,
    );
  const dy = P.offer.days;
  if (dy)
    out.push(
      card(
        'days',
        'Training days',
        `Your coach suggests training on ${esc(cgList(dy.days.map(n => CK_DAYS[n])))}. Using them sets the days your programme is planned on in your calendar; you can still move or skip any session.`,
        'Use these days',
        'Keep mine',
      ),
    );
  out.push(cgAskCard());
  out.push(cyAskCard());
  out.push(pgUpdCard());
  return out.join('');
}
/* a call or an event the coach suggests: added to the calendar only if the client says so */
function cgEvAnswer(id, yes) {
  const list = (P.offer && P.offer.ev) || [],
    e = list.find(x => x.id === id);
  if (!e) return;
  if (yes) {
    const pl = plan();
    pl.ev = pl.ev
      .filter(x => x.id !== 'co' + e.id)
      .concat([{ id: 'co' + e.id, k: 'appt', t: e.t, tm: e.tm, min: e.min, wd: null, d: e.d }]);
  }
  P.offer.ev = list.filter(x => x.id !== id);
  const resp = { ...(P.offerResp || {}), ['ev' + id]: { v: Date.now(), yes: !!yes, d: today() } },
    evs = Object.keys(resp).filter(k => k.startsWith('ev'));
  for (const k of evs.slice(0, Math.max(0, evs.length - 12))) delete resp[k]; // the last dozen answers are enough
  P.offerResp = resp;
  saveProfile();
  lastPub = 0;
  cgPublish();
  render();
  toast(yes ? 'Added to your calendar.' : 'Left out. Your coach will see that.');
}
A.cgEvYes = ({ id }) => cgEvAnswer(id, true);
A.cgEvNo = ({ id }) => cgEvAnswer(id, false);
/* the coach's targets taken into the person's own: on accepting an offer, or straight away for a quick change */
function tgTake(o) {
  P.t.k = o.k;
  if (o.p) P.t.p = o.p;
  if (o.f) P.t.f = o.f;
  // carbohydrate is what is left after protein and fat, unless the coach set it
  P.t.c = o.c || Math.max(50, Math.round((o.k - P.t.p * 4 - P.t.f * 9) / 4 / 5) * 5);
  if (o.w) P.t.w = o.w;
  if (o.fi) P.t.fi = o.fi;
  else delete P.t.fi;
  if (o.kT) P.t.kT = o.kT;
  else delete P.t.kT;
  // exercise calories are added back only when the coach says so in the targets they send
  P.exAdd = !!o.ex;
  P.tBy = 'coach'; // these are the coach's figures now (ownTargetsNote)
  if (o.ex) P.exBy = 'coach';
  else delete P.exBy;
  // limits the coach set, or back to the reference figures
  for (const key of ['su', 'sf', 'sa', 'caf']) {
    if (o[key]) P.t[key] = o[key];
    else delete P.t[key];
  }
}
/* an offered programme that is the coach's programme the person is already on, sent again (by its name) */
function progSame(o) {
  const cur = P.prog && P.prog.id === 'coach' && S.progs && S.progs.coach;
  return !!(cur && o && o.p && o.p.n && cur.n === o.p.n);
}
function cgAnswer(k, yes) {
  const o = P.offer && P.offer[k];
  if (!o) return;
  // the programme they are on, sent again with changes (a switch for tempo, an edit): their place in it is kept
  const same = k === 'prog' && progSame(o);
  if (yes && k === 'prog') {
    saveProg({ ...o.p, id: 'coach', src: 'coach' });
    if (!same) P.prog = { id: 'coach', at: 0, n: 0, started: progStart(S.progs.coach, today()) };
  }
  if (yes && k === 'rehab') {
    TR.rplans.coach = { ...o.plan, id: 'coach', custom: true };
    TR.rehab = { id: 'coach', phase: 0, started: today() };
    addTask('rehab');
    saveTR();
  }
  if (yes && k === 't') tgTake(o);
  if (yes && k === 'days') {
    const pl = plan();
    pl.days = o.days.slice();
    if (!pl.since) pl.since = today();
  }
  delete P.offer[k];
  P.offerResp = { ...(P.offerResp || {}), [k]: { v: o.v, yes: !!yes, d: today() } };
  saveProfile();
  lastPub = 0;
  cgPublish(); // the coach sees the answer
  render();
  // a programme from the coach starts: which days it is trained on is asked, unless the coach suggested them
  if (yes && k === 'prog' && !same && guided() && !(P.offer && P.offer.days) && fitDaysAsk(S.progs.coach)) return;
  toast(
    yes
      ? k === 'prog'
        ? same
          ? 'Programme updated. You are where you were in it.'
          : 'Programme set. It is under Fitness.'
        : k === 'rehab'
          ? 'Rehab plan set. It is under Fitness.'
          : k === 'days'
            ? 'Training days set. They are in your calendar.'
            : 'Targets updated.'
      : 'Left as it was. Your coach will see that.',
  );
}
A.cgOfferYes = ({ k }) => cgAnswer(k, true);
/* the programme offered, day by day, with the same two answers at its foot */
A.cgOfferSee = () => {
  const o = P.offer && P.offer.prog,
    p = o && !(o.on > today()) && o.p;
  if (!p) return;
  const same = progSame(o);
  openSheet(
    `${sh(p.n)}<div class="sheet-b" id="cgSee"><p class="small muted">From ${esc(CG.coach.coach_name)}. Nothing changes until you use it.</p>${p.about ? `<p class="muted">${esc(p.about)}</p>` : ''}${ruleLine(p)}${fitBlocksLine(p, false)}${daysHtml(p, false)}</div><div class="sheet-f"><button class="btn ghost" style="width:auto" data-act="close">Not yet</button><button class="btn ember" data-act="cgSeeYes">${same ? 'Take the changes' : 'Use this programme'}</button></div>`,
    true,
  );
};
A.cgSeeYes = () => {
  closeAll();
  cgAnswer('prog', true);
};
A.cgOfferNo = ({ k }) => cgAnswer(k, false);

/* ---------- the client: joining a coach, and what the coach may see ---------- */
/* an invite link: …#coach=ABCD2345. Kept through sign-in and setup, then offered once the app is open. */
function cgNoteInvite() {
  const m = /^#coach=([A-Za-z0-9]{8})$/.exec(location.hash);
  if (!m) return;
  LS.set('ember:coachcode', m[1].toUpperCase());
  history.replaceState(null, '', location.pathname + location.search + '#today');
}
cgNoteInvite();
window.addEventListener('hashchange', () => {
  cgNoteInvite();
  cgOfferInvite();
});
function cgOfferInvite() {
  const code = LS.get('ember:coachcode');
  // someone already set up who said "With my coach" when signing in: ask for the code once
  if (
    !code &&
    LS.get('ember:askcoach') &&
    coachingOn() &&
    S.ready &&
    P.onboarded &&
    !sheets.length &&
    !celeOpen &&
    !DEMO
  ) {
    LS.del('ember:askcoach');
    if (!hasCoach() && !isCoach()) return void A.cgJoin({});
  }
  if (!code || !coachingOn() || !S.ready || !P.onboarded || DEMO || isCoach()) return;
  // something else is open (the first run's last sheet, a celebration): offered once it has been put away, without
  // waiting for something to draw the page again
  if (sheets.length || celeOpen) {
    clearTimeout(cgOfferInvite.t);
    cgOfferInvite.t = setTimeout(cgOfferInvite, 800);
    return;
  }
  LS.del('ember:coachcode');
  A.cgJoin({ code });
}
cgOfferInvite.t = 0;
const cgToggles = share =>
  SHARE_AREAS.map(
    a =>
      `<button class="chk" data-act="cgShare" data-area="${a}" aria-pressed="${share[a] ? 'true' : 'false'}"><span class="tb"></span><span><b>${SHARE_LABEL[a][0]}</b><small class="muted" style="display:block;font-weight:400">${SHARE_LABEL[a][1]}</small></span></button>`,
  ).join('');
const CG_PROMISE = `<p class="tiny muted">Your coach sees a copy your app sends, holding only what is switched on here. They never see anything else, they cannot change your diary, and progress photos are not included: you choose those one photo at a time, if you want to. You can change this or stop sharing at any time, and they stop seeing it at once. A change your coach makes to your calorie, protein or steps target applies straight away and you are told on Today; you can ask to be asked first.</p>`;
let CJ = null;
A.cgJoin = async ({ code, first } = {}) => {
  if (!coachingOn()) return toast('Sign in to join a coach.');
  if (hasCoach()) return A.myCoach();
  CJ = { code: code || '', share: {}, from: '', first: !!first, link: !!code };
  const w = openSheet(
    `${sh('Join your coach')}<div class="sheet-b" id="cjBody"></div><div class="sheet-f stack"><button class="btn" data-act="cgJoinGo" id="cjGo">Join</button>${first ? `<button class="link" data-act="close" style="align-self:center">Not now</button>` : ''}</div>`,
    true,
  );
  // on the first run this comes before the set-up, which follows whether they join or not (08x-onboard.js)
  if (first) /** @type {any} */ (w.parentNode)._onClose = obAfterJoin;
  cjDraw();
  if (CJ.code) cjLook();
};
/* Join waits for the look-up, so nobody agrees before they have read who is asking (and their team's question),
   and the button does not move under a finger when that arrives. A look-up that fails gives the button back. */
async function cjLook() {
  const code = CJ.code,
    ready = on => $('#cjGo') && ($('#cjGo').disabled = !on);
  ready(false);
  try {
    const info = await withTimeout((await cgApi()).inviteInfo(code));
    if (!CJ || CJ.code !== code) return; // closed, or another code typed since
    // their own invitation: a coach may accept it, to see what a client sees (cgOwn)
    CJ.from = info.coach_name;
    CJ.own = !!info.own;
    CJ.err = '';
    CJ.team = info.own ? null : await withTimeout(tmJoinPeek(code)).catch(() => null); // their coach's team, if any: asked here, unticked
  } catch (e) {
    if (!CJ || CJ.code !== code) return;
    CJ.from = '';
    CJ.err = cgWhy(e);
  }
  cjDraw();
  ready(true);
}
function cjDraw() {
  const b = $('#cjBody');
  if (!b || !CJ) return;
  const name = $('#cjName') ? $('#cjName').value : P.coachName || '';
  // drawn again when the invitation has been read: whoever is typing keeps their place, and the phone its keyboard
  const at = /** @type {HTMLInputElement} */ (document.activeElement),
    typing = at && (at.id === 'cjName' || at.id === 'cjCode') ? [at.id, at.selectionStart, at.selectionEnd] : null;
  b.innerHTML = `${CJ.first ? `<p class="small">Before anything else, choose what your coach can see. Nothing is switched on until you switch it on, and you can change it at any time.</p>` : ''}${CJ.own ? `<div class="banner" id="cjOwn">${ic('users')}<span>${OWN_JOIN}</span></div>` : CJ.from ? `<div class="banner">${ic('users')}<span><b>${esc(CJ.from)}</b> has invited you to work with them on Ember.</span></div>` : ''}${CJ.err ? `<div class="banner">${ic('label')}<span>${esc(CJ.err)}</span></div>` : ''}
    <label class="f"${CJ.link && CJ.from && !CJ.err ? ' hidden' : ''}>Code from your coach<input class="inp" id="cjCode" value="${esc(CJ.code)}" maxlength="8" autocapitalize="characters" autocomplete="off" spellcheck="false" style="letter-spacing:.12em;text-transform:uppercase" data-on="cjCode"></label>
    <label class="f">Your name, as your coach will see it<input class="inp" id="cjName" maxlength="40" value="${esc(name)}" autocomplete="name"></label>
    <div class="f"><span class="between">What your coach can see<button class="link" data-act="cgShareAll">Share all four</button></span><div class="stack" id="cjShare" style="gap:8px;margin-top:6px">${cgToggles(CJ.share)}${tmJoinAsk(CJ, CJ.from)}</div></div>${CG_PROMISE}`;
  const box = typing && /** @type {HTMLInputElement} */ ($('#' + typing[0]));
  if (box && box.offsetParent) {
    box.focus({ preventScroll: true });
    box.setSelectionRange(typing[1], typing[2]);
  }
}
I.cjCode = el => {
  CJ.code = el.value.trim().toUpperCase();
  if (CJ.code.length === 8) cjLook();
  else if ($('#cjGo')) $('#cjGo').disabled = false; // pressed too soon, it says what is missing
};
A.cgJoinTeam = (d, el) => {
  const on = el.getAttribute('aria-pressed') !== 'true';
  el.setAttribute('aria-pressed', on ? 'true' : 'false');
  if (CJ) CJ.teamOk = on;
};
A.cgShare = async ({ area }, el) => {
  // on the join sheet this only changes the choice; under Your coach it is saved at once
  const on = el.getAttribute('aria-pressed') !== 'true';
  el.setAttribute('aria-pressed', on ? 'true' : 'false');
  if (CJ && $('#cjBody')) return void (CJ.share[area] = on);
  const l = await cgSureNow();
  if (!l) return void el.setAttribute('aria-pressed', on ? 'false' : 'true');
  const share = { ...l.share, [area]: on };
  try {
    await (await cgApi()).setShare(l.id, share);
    cgShareKept(l, share);
    lastPub = 0;
    cgPublish();
    toast(
      on ? SHARE_LABEL[area][0] + ' is now shared with your coach.' : SHARE_LABEL[area][0] + ' is no longer shared.',
    );
  } catch (e) {
    el.setAttribute('aria-pressed', on ? 'false' : 'true');
    toast(cgWhy(e));
  }
};
/* every area at once, by a press of the person's own: nothing is on until they choose it */
A.cgShareAll = () => {
  if (!CJ) return;
  for (const a of SHARE_AREAS) CJ.share[a] = true;
  $$('#cjShare [data-act="cgShare"]').forEach(b => b.setAttribute('aria-pressed', 'true'));
};
/* joining with nothing switched on is allowed, and said first: a coach who can see nothing cannot coach, and
   the person would have no way to know it */
A.cgJoinNone = () => {
  closeSheet();
  A.cgJoinGo({ sure: '1' });
};
A.cgJoinGo = async ({ sure } = {}) => {
  const code = ($('#cjCode').value || '').trim().toUpperCase(),
    name = ($('#cjName').value || '').trim();
  if (code.length !== 8) return toast('Enter the eight-character code from your coach.');
  if (!name) return toast('Add the name your coach will see.');
  if (sure !== '1' && !CJ.own && !SHARE_AREAS.some(a => CJ.share[a])) {
    const who = esc(CJ.from || 'Your coach');
    return void openSheet(
      `${sh('Share nothing for now?')}<div class="sheet-b" id="cjNone"><p>${who} would see none of your food, training, weight or recovery, so there is little for them to go on. You can still message each other and answer their forms.</p><p class="small muted">You can change this at any time. Progress photos are never part of it: you choose those one at a time.</p></div><div class="sheet-f stack"><button class="btn ember" data-act="close">Choose what to share</button><button class="btn ghost" data-act="cgJoinNone">Join and share nothing</button></div>`,
    );
  }
  const go = $('#cjGo');
  go.disabled = true;
  try {
    const api = await cgApi(),
      teamOk = !!(CJ.team && CJ.teamOk),
      teamAsked = !!CJ.team;
    await api.accept(code, name, CJ.share);
    // the team's question, answered yes on this screen: switched on once they are linked
    if (teamOk) await api.teamAgree(true).catch(() => {});
    if (!P.coachName) P.coachName = name;
    P.invSeen = (P.invSeen || [])
      .filter(c => c !== code)
      .concat([code])
      .slice(-20); // never offered again
    saveProfile();
    CJ = null;
    closeAll();
    await cgLoad(true);
    if (teamAsked && CG.team) {
      P.tmSeen = CG.team.id; // asked on this screen: Today does not ask again
      saveProfile();
    }
    lastPub = 0;
    cgPublish();
    render();
    toast(
      ownClient() ? OWN_DONE : 'You are linked with ' + (CG.coach ? CG.coach.coach_name : 'your coach') + '.',
      'good',
    );
  } catch (e) {
    go.disabled = false;
    CJ.err = cgWhy(e);
    cjDraw();
  }
};
/* ---------- a coach as their own client ---------- */
const OWN_JOIN =
  'This is your own invitation. Accept it to become your own client and see what your clients see. It will not count toward your plan.';
const OWN_DONE = 'You are now your own client. Switch to Me to see what a client sees.';
/* the line at the foot of Add a client (08lb-addclient.js): offered until they have a coach, themselves or another */
const cgSelfLine = () =>
  !coachingOn()
    ? ''
    : ownClient()
      ? `<p class="tiny muted ci-else" id="ciSelf">You are your own client, marked You in your lists. Switch to Me to see what a client sees.</p>`
      : hasCoach()
        ? ''
        : `<p class="tiny muted ci-else" id="ciSelf">Want to see what your clients see? <button class="link" data-act="cgSelf">Add yourself as a client</button>. It never counts toward your plan.</p>`;
A.cgSelf = () => {
  if (!coachingOn()) return toast('Sign in to add yourself as a client.');
  if (ownClient()) return toast('You are already your own client. Switch to Me to see it.');
  if (hasCoach()) return toast(cgWhy({ code: 'already_coached' }));
  closeAll();
  openSheet(
    `${sh('Be your own client')}<div class="sheet-b stack" id="csfBody">
      <p>See Ember as your clients do. Your own diary, the Me side, becomes a client of yours: you get what every new client gets, and anything you set for yourself arrives in your own app as it would in theirs.</p>
      <p class="small">You are marked <span class="pill gold">You</span> in your lists and you never count toward your plan.</p>
      <label class="f">Your name, as your clients see it<input class="inp" id="csfName" maxlength="40" value="${esc(P.coachName || '')}" autocomplete="name"></label>
      <p class="tiny muted">Food, training, weight and recovery are shared to begin with, so you see a full client. Change that under Me, Your coach. End it whenever you like from Set up on your own page.</p>
    </div><div class="sheet-f"><button class="btn" data-act="cgSelfGo" id="csfGo">Add myself</button></div>`,
    true,
  );
};
A.cgSelfGo = async (_, el) => {
  const name = ($('#csfName').value || '').trim();
  if (!name) return toast('Add your name.');
  if (el) el.disabled = true;
  try {
    await (await cgApi()).selfAdd(name, name, Object.fromEntries(SHARE_AREAS.map(a => [a, true])));
    if (!P.coachName) P.coachName = name;
    saveProfile();
    closeAll();
    await cgLoad(true);
    lastPub = 0;
    cgPublish();
    render();
    toast(OWN_DONE, 'good');
  } catch (e) {
    if (el) el.disabled = false;
    toast(cgWhy(e));
  }
};
/* the row on the You page */
const cgYouRow = row =>
  hasCoach()
    ? row(
        'myCoach',
        'users',
        'Your coach: ' + esc(CG.coach.coach_name),
        CG.coach.status === 'paused'
          ? 'Not sharing. They see nothing'
          : cgAreas(CG.coach.share).length
            ? 'Sees your ' + cgList(cgAreas(CG.coach.share)).toLowerCase()
            : 'Sees nothing yet. Choose what to share',
      )
    : row('cgJoin', 'users', 'Join a coach', 'Have a code from your coach? Enter it here');
A.myCoach = () => {
  const l = CG.coach;
  if (!l) return A.cgJoin();
  CJ = null;
  const paused = l.status === 'paused';
  openSheet(
    `${sh('Your coach')}<div class="sheet-b"><div class="card stack" data-tour="coach.share"><div class="between"><h2>${esc(l.coach_name)}</h2>${paused ? '<span class="pill">Not sharing</span>' : '<span class="pill good">Linked</span>'}</div>
      ${paused ? `<p class="small">You have stopped sharing. ${esc(l.coach_name)} sees nothing until you share again. What they set for you is still in your app.</p><button class="btn" data-act="cgResume">Share again</button>` : `<div class="stack" style="gap:8px">${cgToggles(l.share)}${cyShareRow()}${tmShareRow()}${wrShareRow()}</div>`}
      ${CG_PROMISE}${guided() && !cgOwn(l) ? `<p class="tiny muted" id="cgAiLine">${esc(AIDAY_WORDS.clientLine)}</p>` : ''}</div>
    ${paused || !guided() ? '' : tgAskRow()}
    <button class="btn ghost" data-act="cgSees" data-tour="coach.sees">${ic('search')} See exactly what your coach sees</button>
    ${paused ? '' : `<button class="btn ghost" data-act="cgStop">Stop sharing with this coach</button>`}
    ${
      cgOwn(l)
        ? `<p class="tiny muted" id="cgEndNote" style="text-align:center">This coach is you, trying Ember as your own client. To end it, switch to the Coach view, open yourself in Clients and choose Set up, then End coaching.</p>`
        : `<p class="tiny muted" id="cgEndNote" style="text-align:center">Only ${esc(l.coach_name)} can end the coaching itself. To end it, <button class="link" data-act="cgAskEnd">message them</button>.</p>`
    }</div>`,
    true,
  );
};
const cgSet = (what, done) => async () => {
  const l = CG.coach;
  if (!l) return;
  try {
    await (await cgApi())[what](l.id);
    closeAll();
    CG.sent = '';
    await cgLoad(true);
    lastPub = 0;
    cgPublish();
    render();
    toast(done);
  } catch (e) {
    toast(cgWhy(e));
  }
};
A.cgPause = cgSet('pause', 'Stopped. Your coach sees nothing until you share again.');
A.cgResume = cgSet('resume', 'Sharing again.');
/* A client does not end the coaching: their coach does (owner's decision, 8 December 2026: what is paid for is
   arranged with the coach, outside Ember). What a client can always do is stop sharing, at once and with nobody's
   leave, and delete their account. This sheet says which is which before anything stops. */
A.cgStop = () => {
  const l = CG.coach;
  if (!l) return;
  const who = esc(l.coach_name),
    paying = payMine().some(r => r.link_id === l.id && stillPaying(r));
  openSheet(
    `${sh('Stop sharing with this coach?')}<div class="sheet-b" id="cgStopBody"><p>${who} will see nothing of yours from now on, until you choose to share again. They are told that you stopped sharing.</p><p>What they set for you (your programme, habits, forms and meal plan) stays in your app, and you can still message each other.</p><p>This does not end the coaching. Only ${who} can end it, so if that is what you want, tell them.${paying ? ' It does not stop a payment either: you can stop paying them through Ember from your Coach space.' : ''}</p><p class="small muted">You can delete your Ember account at any time, under Settings, Account.</p><button class="btn ghost" data-act="cgAskEnd">${ic('chat')} Message ${who}</button></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="cgPause">Stop sharing</button></div>`,
  );
};
/* to end the coaching, a client writes to their coach: the conversation opens with a line to start from, unsent */
A.cgAskEnd = () => {
  closeAll();
  A.chat({});
  setTimeout(() => {
    const t = /** @type {HTMLTextAreaElement | null} */ ($('#chT'));
    if (t && !t.value) {
      t.value = 'I would like to end my coaching with you.';
      t.dispatchEvent(new Event('input', { bubbles: true }));
      t.focus();
    }
  }, 250);
};
/* the coach ended the coaching: said once on Today (nextUp in 03b-home.js) */
A.coEndedOk = () => {
  delete P.coEnded;
  saveProfile();
  render();
};
/* the copy itself, in words, so a client can check it */
A.cgSees = async () => {
  const l = CG.coach;
  if (!l) return;
  const copy = sharedCopy(
    {
      name: P.coachName || l.client_name,
      goal: P.goalKg ? 'Reach ' + P.goalKg + ' kg' : '',
      st: myStatus(),
      ev: myEvents(),
      profile: { ...P, race: myRace() },
      days: await cgRecentDays(),
      train: { ...TR, sx: await cgSessSets() },
      progs: S.progs,
      cycle: cyMine(),
      today: today(),
    },
    l.status === 'paused' ? {} : l.share,
  );
  const st = copy.st,
    on = copy.share,
    line = (label, value) =>
      `<div class="between small" style="padding:7px 0;border-bottom:1px solid var(--line)"><span class="muted">${label}</span><b style="text-align:right">${value}</b></div>`;
  const rows = [line('Your name', esc(copy.name)), line('Streak', st.streak + ' days')];
  if (on.food)
    rows.push(
      line(
        'Food, last 7 days',
        st.logged7 + ' days logged, ' + fmt(st.kcalAvg) + ' kcal a day against ' + fmt(st.kcalT),
      ),
      line('Protein', st.protAvg + ' g against ' + st.protT + ' g'),
      line(
        'Your diary',
        Object.values(copy.view.days).filter(d => (d.e || []).length).length + ' recent days, every entry',
      ),
    );
  if (on.training)
    rows.push(
      line('Sessions, last 7 days', st.sess7 + (st.plan7 ? ' of ' + st.plan7 : '')),
      line('Programme', esc(st.progN || 'None')),
      line('Recent sessions', copy.view.train.sess.length + ' with sets and weights'),
      ...(copy.view.profile.race ? [line('Race day', esc(niceDate(copy.view.profile.race.d)))] : []),
    );
  if (on.weight)
    rows.push(
      line('Weight', st.kg == null ? 'No weigh-ins' : st.kg + ' kg'),
      line('Goal', esc(copy.goal || 'None set')),
    );
  if (on.recovery) rows.push(line('Recovery today', st.ready == null ? 'No check-in' : esc(readyWords(st))));
  if (on.weight && (copy.view.profile.meas || []).length)
    rows.push(
      line(
        'Measurements',
        copy.view.profile.meas.length + ' entr' + (copy.view.profile.meas.length === 1 ? 'y' : 'ies'),
      ),
    );
  for (const [label, value] of cySeesRows(copy.cy)) rows.push(line(label, value));
  for (const x of ecCoachCopy())
    rows.push(line('Ember challenge', esc(x.n) + ', ' + fmt(x.km) + ' km and ' + x.st + ' stamps'));
  if (l.status === 'active') {
    const hs = ((P.co && P.co.habits && P.co.habits.list) || []).length;
    rows.push(
      line(
        'Each week',
        'A summary of the week for what you share' +
          (hs ? ', and for each habit your coach set, which days you did it and how many in a row' : ''),
      ),
    );
    let shared = 0;
    try {
      shared = (await (await cgApi()).photos(l.id)).length;
    } catch (e) {}
    rows.push(line('Progress photos', shared ? shared + ' you chose to share' : 'None shared'));
  }
  const off = SHARE_AREAS.filter(a => !on[a]).map(a => SHARE_LABEL[a][0]);
  openSheet(
    `${sh('What your coach sees')}<div class="sheet-b">${l.status === 'paused' ? `<div class="banner">${ic('lock')}<span>You have stopped sharing, so your coach sees nothing at the moment.</span></div>` : ''}<div class="card" style="padding:6px 14px">${rows.join('')}</div>
    <p class="small muted">${off.length ? 'Not shared: ' + cgList(off).toLowerCase() + '. ' : ''}Your messages to your coach and the forms you fill in for them are always sent. A progress photo is sent only if you choose to share that photo. Notes, meal plans and anything not listed here are never sent.</p>
    <div class="grp">Automatic messages</div><div id="cgAutoBox">${cgAutoBox(l)}</div></div>`,
    true,
  );
};
/* the client's say over what their coach's rules send by themselves */
const HOURS = Array.from({ length: 24 }, (x, h) => [
  h,
  h === 0 ? 'Midnight' : h === 12 ? 'Noon' : (h % 12) + (h < 12 ? ' am' : ' pm'),
]);
function cgAutoBox(l) {
  const sel = (id, v) =>
    `<select class="inp" id="${id}" data-on="cgQuiet">${HOURS.map(([h, t]) => `<option value="${h}" ${h === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  return `<p class="small muted">Your coach can set messages and reminders to go out by themselves, such as a reminder the day before your check-in. Those are marked Scheduled. Messages your coach writes and sends are not affected.</p>
    <button class="chk" data-act="cgAutoMute" aria-pressed="${!!l.auto_mute}"><span class="tb">${l.auto_mute ? ic('check') : ''}</span><span>Mute automatic messages</span></button>
    <div class="two"><label class="f">Quiet from${sel('cgQf', l.quiet_from ?? 21)}</label><label class="f">Until${sel('cgQt', l.quiet_to ?? 8)}</label></div>
    <p class="tiny muted">Nothing automatic arrives in your quiet hours; it waits until they end.</p>`;
}
async function cgAutoSave(patch) {
  const l = CG.coach;
  if (!l) return;
  const next = { mute: !!l.auto_mute, from: l.quiet_from ?? 21, to: l.quiet_to ?? 8, ...patch };
  let tz = 'Europe/Dublin';
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz;
  } catch (e) {}
  try {
    await (await cgApi()).autoPrefs({ ...next, tz });
    Object.assign(l, { auto_mute: next.mute, quiet_from: next.from, quiet_to: next.to, tz });
  } catch (e) {
    toast('That did not save. Check your connection and try again.');
  }
  const b = $('#cgAutoBox');
  if (b) b.innerHTML = cgAutoBox(l);
}
A.cgAutoMute = async () => {
  await cgAutoSave({ mute: !(CG.coach && CG.coach.auto_mute) });
  toast(CG.coach && CG.coach.auto_mute ? 'Automatic messages are muted.' : 'Automatic messages are on.');
};
I.cgQuiet = () =>
  cgAutoSave({ from: clamp(r0(num($('#cgQf').value)), 0, 23), to: clamp(r0(num($('#cgQt').value)), 0, 23) });

/* ---------- the coach: invitations ---------- */
// the website's address even inside the phone app, where location.origin is the app's own
const cgInviteLink = code => siteBase() + '#coach=' + code;
/* making an invitation: the one-screen sheet in 08lb-addclient.js (A.cgInvite) */
A.cgInviteCopy = ({ code }) => copyText(cgInviteLink(code), 'Link copied. Send it to your client.');
A.cgInviteName = () => {
  $('#ciMeF').classList.remove('hide');
  $('#ciFrom').classList.add('hide');
  $('#ciMe').focus();
};
/* the ready message, through the phone's own share sheet (WhatsApp, a text, an email), or copied on a computer */
A.cgInviteShare = async ({ code, name }) => {
  const text = inviteMessage(name, P.coachName, cgInviteLink(code));
  try {
    await navigator.share({ text });
  } catch (e) {
    if (e && e.name !== 'AbortError') copyText(text, 'Message copied. Paste it to your client.');
  }
};
A.cgInviteCopyMsg = ({ code, name }) =>
  copyText(inviteMessage(name, P.coachName, cgInviteLink(code)), 'Message copied. Paste it to your client.');
/* for a client standing in front of the coach: they scan it with their phone's camera */
A.cgInviteQr = async ({ code }) => {
  const box = $('#ciQr');
  if (!box) return;
  box.innerHTML = `<div class="qr-box">${await qrSvg(cgInviteLink(code))}<p class="tiny muted">They point their phone's camera at it.</p></div>`;
};
A.cgInviteCancel = async ({ id }) => {
  try {
    await (await cgApi()).end(id);
    await cgLoad(true);
    render();
    toast('Invitation withdrawn.');
  } catch (e) {
    toast(cgWhy(e));
  }
};
function cgInvitesCard() {
  if (!coachingOn()) return '';
  const waiting = CG.clients.filter(l => l.status === 'invited');
  if (!waiting.length) return '';
  return `<section class="card"><h2>Invitations waiting</h2>${waiting
    .map(
      l =>
        `<div class="entry" style="cursor:default;grid-template-columns:1fr auto auto;align-items:center"><span class="n">${esc(l.client_name || 'No name')}</span><button class="link" data-act="cgInviteCopy" data-code="${esc(l.code)}">Copy link</button><button class="icon-btn" data-act="cgInviteCancel" data-id="${l.id}" aria-label="Withdraw the invitation for ${esc(l.client_name || 'this client')}">${ic('x')}</button><span class="s">Code ${esc(l.code)} · sent ${niceDate(l.created_at.slice(0, 10))}</span></div>`,
    )
    .join('')}</section>`;
}
/* in a client's workspace: what they share, and the way into their app */
function cgClientNote(c) {
  if (c.kind !== 'live' || !c.link) return '';
  if (c.paused)
    return `<div class="banner" id="cgPausedNote">${ic('lock')}<span>${esc(c.name.split(' ')[0])} has stopped sharing with you. You will see their figures again if they share again. They are still your client, and count toward your plan, until you end the coaching. <button class="link" data-act="coEndAsk">End coaching</button></span></div>`;
  const on = cgAreas(c.share).concat(cyOf(c) ? ['Cycle'] : []),
    off = SHARE_AREAS.filter(a => !(c.share && c.share[a])).map(a => SHARE_LABEL[a][0]);
  const said = Object.entries(c.resp || {})
    .filter(([k]) => k === 'prog' || k === 't' || k === 'rehab')
    .map(
      ([k, r]) =>
        `${k === 'prog' ? 'The programme you sent' : k === 'rehab' ? 'The rehab plan you sent' : 'The targets you sent'}: ${r.yes ? 'accepted' : 'declined'} ${midDate(r.d)}.`,
    )
    .join(' ');
  return `<div class="card stack" style="gap:8px"><p class="small">${on.length ? 'Shares ' + cgList(on).toLowerCase() + '.' : 'Shares nothing yet.'}${off.length && on.length ? ' Not shared: ' + cgList(off).toLowerCase() + '.' : ''}${said ? ' ' + said : ''}${(r => (r ? ` They ${r.yes ? 'agreed to share more' : 'chose not to share more'} ${midDate(r.d)}.` : ''))((c.resp || {}).ask)}</p><div class="row" style="gap:8px;flex-wrap:wrap">${c.view ? `<button class="btn sm ghost" data-act="coViewAs">${ic('search')} See their app</button>` : ''}${off.length || !cyOf(c) ? `<button class="btn sm ghost" data-act="coAskShare">${ic('lock')} Ask to see more</button>` : ''}</div></div>`;
}

/* ---------- see their app: the client's own screens, from the copy they share, read-only ---------- */
A.coViewAs = () => {
  const c = getClient(CC);
  if (!c || !c.view) return toast('They have not shared anything to show yet.');
  cgLens(c);
};
/* `more` is kept with what is put back afterwards: a team's owner comes back to the Team page (08vw-team.js) */
function cgLens(c, more = {}) {
  const v = c.view;
  closeAll();
  DEMO = {
    P,
    days: S.days,
    TR,
    date: S.date,
    tab: S.tab,
    progs: S.progs,
    recipes: S.recipes,
    foods: S.foods,
    as: c.name,
    back: c.id,
    ...more,
  };
  LENS = true;
  P = fixProfile({ ...clone(v.profile), mode: 'me', onboarded: true });
  S.days = {};
  for (const [k, d] of Object.entries(clone(v.days))) S.days[k] = { ...newDay(k), ...d };
  S.date = today();
  if (!S.days[S.date]) S.days[S.date] = newDay(S.date);
  TR = { ...defaultTR(), ...clone(v.train) };
  S.progs = clone(v.progs || {});
  S.recipes = {};
  S.foods = {};
  S.tab = 'today';
  render();
  $('#main').scrollTop = 0;
}
/* called by previewOff when the preview was a client's app */
function cgLeaveLens(o) {
  LENS = false;
  S.progs = o.progs;
  S.recipes = o.recipes;
  S.foods = o.foods;
  if (o.team) {
    // a team's owner was looking at a coach's client: back to that client on the Team page
    S.tab = 'team';
    return render();
  }
  S.tab = 'clients';
  render();
  A.coClient({ id: o.back });
}

/* ================= a coach's page, and applying to a coach =================
   A coach publishes a short page under an address they choose. Someone with the link signs in, reads it and
   applies with a note. If the coach accepts, the applicant gets the invitation in their app and chooses what
   to share, exactly as with a code. The page's colour also marks the coach's name in their clients' apps. */
const cgPageLink = slug => siteBase() + '#c=' + slug;
A.cgPage = () => {
  // My page holds every part of it (08vz-mktpage.js), so there is one place to change it
  if (mnOn() && guided()) {
    closeAll();
    if (CG.page && CG.page.slug) return mqPgEdit();
    MK.v = 'page';
    return A.tab({ tab: 'mkt' });
  }
  const p = CG.page || {
    slug: '',
    name: P.coachName || '',
    about: '',
    offers: '',
    how: '',
    book: '',
    open: true,
    brand: '',
  };
  PG_PHOTO = undefined;
  openSheet(
    `${sh('Your page')}<div class="sheet-b"><p class="small">A short page people reach from a link, in your bio for example. They sign in to Ember, read it and apply; you choose who to take on.</p>
    <div class="pg-ph"><span id="pgPhAt">${pgPhotoHtml(p.photo, p.name)}</span><span class="stack" style="gap:6px;align-items:flex-start"><b class="small">Your photo</b><span class="row" style="gap:14px"><button class="link" data-act="pgPhotoPick">${p.photo ? 'Change' : 'Add a photo'}</button><button class="link ${p.photo ? '' : 'hide'}" id="pgPhX" data-act="pgPhotoX">Remove</button></span><small class="muted">Shown on your page, and to your clients in Hub and at the top of your conversation.</small></span></div>
    <input type="file" id="pgPhFile" accept="image/jpeg,image/png,image/webp" class="hide">
    <label class="f">Your name<input class="inp" id="pgName" maxlength="40" value="${esc(p.name)}"></label>
    <label class="f">Address<input class="inp" id="pgSlug" maxlength="30" value="${esc(p.slug)}" autocapitalize="off" spellcheck="false" placeholder="your-name"><small class="muted">Small letters, numbers and hyphens. On the web your page is embertrain.com/ and this; if you change it, the old address still leads here for 90 days.</small></label>
    <label class="f">About you<textarea class="inp" id="pgAbout" rows="3" maxlength="600" placeholder="Who you coach and how">${esc(p.about)}</textarea></label>
    <label class="f">What you offer<textarea class="inp" id="pgOffers" rows="3" maxlength="600" placeholder="Online coaching, programmes, in person">${esc(p.offers)}</textarea></label>
    <label class="f">How it works<textarea class="inp" id="pgHow" rows="3" maxlength="800" placeholder="A first call, a plan within the week, a check-in every Sunday and messages answered on working days">${esc(p.how || '')}</textarea></label>
    <label class="f">A link to book a first call, if you have one<input class="inp" id="pgBook" type="url" maxlength="300" value="${esc(p.book || '')}" placeholder="https://" autocapitalize="off" spellcheck="false"><small class="muted">Your own booking page. It opens outside Ember.</small></label>
    <label class="f">Your colour<input class="inp" id="pgBrand" type="color" value="${esc(p.brand || '#0f3d2e')}" style="height:48px;padding:6px"><small class="muted">Shown beside your name in your clients' apps.</small></label>
    <button class="chk" id="pgOpen" data-act="cgPageOpen" aria-pressed="${p.open ? 'true' : 'false'}"><span class="tb"></span><span>Taking applications</span></button>
    <div class="card stack"><h2>For each new client</h2><label class="f">A welcome message<textarea class="inp" id="pgHello" rows="3" maxlength="600" placeholder="Welcome. Here is how we will work together.">${esc((CO.starter || {}).msg || '')}</textarea></label>
    <button class="chk" id="pgCk" data-act="cgPageOpen" aria-pressed="${(CO.starter || {}).ck ? 'true' : 'false'}"><span class="tb"></span><span>Start them on the weekly check-in</span></button>
    <button class="chk" id="pgCs" data-act="cgPageOpen" aria-pressed="${(CO.starter || {}).consult ? 'true' : 'false'}"><span class="tb"></span><span>Send them your consultation form</span></button><p class="tiny muted">Sent once, when someone first becomes your client. Clients you already have are not sent it.</p></div>
    ${CG.page ? `<button class="btn ghost" data-act="cgPageCopy">${ic('copy')} Copy your link</button>` : ''}</div>
    <div class="sheet-f"><button class="btn" data-act="cgPageSave" id="pgGo">Save</button></div>`,
    true,
  );
};
/* the photo on "Your page": chosen from the device, cut square and made small here, so what is kept is a few
   kilobytes and nothing larger ever leaves the device */
let PG_PHOTO; // undefined: untouched; '': removed; otherwise the new picture
const pgPhotoHtml = (photo, name) =>
  photoOk(photo)
    ? `<img class="av ph lg" src="${photo}" alt="">`
    : `<span class="av lg">${esc(initials(name || 'You'))}</span>`;
function squarePhoto(file, size = 160) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file),
      im = new Image();
    im.onload = () => {
      const side = Math.min(im.width, im.height),
        c = document.createElement('canvas');
      c.width = c.height = size;
      c.getContext('2d').drawImage(im, (im.width - side) / 2, (im.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', 0.82));
    };
    im.onerror = () => {
      URL.revokeObjectURL(url);
      rej(new Error('read'));
    };
    im.src = url;
  });
}
A.pgPhotoPick = () => {
  const f = /** @type {HTMLInputElement} */ ($('#pgPhFile'));
  f.onchange = async () => {
    const file = f.files && f.files[0];
    f.value = '';
    if (!file) return;
    try {
      const got = await squarePhoto(file);
      if (!photoOk(got)) throw new Error('size');
      PG_PHOTO = got;
      $('#pgPhAt').innerHTML = pgPhotoHtml(got, '');
      $('#pgPhX').classList.remove('hide');
      mqPhoto(got);
    } catch (e) {
      toast('That picture could not be read. Try a JPEG or a PNG.');
    }
  };
  f.click();
};
A.pgPhotoX = () => {
  PG_PHOTO = '';
  $('#pgPhAt').innerHTML = pgPhotoHtml('', $('#pgName').value);
  $('#pgPhX').classList.add('hide');
  mqPhoto('');
};
A.cgPageOpen = (d, el) =>
  el.setAttribute('aria-pressed', el.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
A.cgPageSave = async () => {
  const page = {
    name: ($('#pgName').value || '').trim(),
    slug: ($('#pgSlug').value || '').trim().toLowerCase(),
    about: ($('#pgAbout').value || '').trim(),
    offers: ($('#pgOffers').value || '').trim(),
    how: ($('#pgHow').value || '').trim(),
    book: ($('#pgBook').value || '').trim(),
    brand: $('#pgBrand').value,
    open: $('#pgOpen').getAttribute('aria-pressed') === 'true',
    photo: PG_PHOTO === undefined ? (CG.page || {}).photo || '' : PG_PHOTO,
  };
  if (!page.name) return toast('Add your name.');
  if (!/^[a-z0-9][a-z0-9-]{2,29}$/.test(page.slug))
    return toast('The address needs 3 to 30 small letters, numbers or hyphens.');
  if (page.book && !/^https:\/\/[^\s<>"']{4,290}$/.test(page.book))
    return toast('The booking link should start with https://');
  const go = $('#pgGo');
  go.disabled = true;
  try {
    const api = await cgApi();
    await api.savePage(page);
    CG.page = await api.myPage();
    const hello = ($('#pgHello').value || '').trim().slice(0, 600),
      ck = $('#pgCk').getAttribute('aria-pressed') === 'true',
      consult = $('#pgCs').getAttribute('aria-pressed') === 'true';
    if (!CO.starter) {
      // first time: the clients already here are not new
      CO.welcomed = CO.welcomed || {};
      for (const l of CG.clients) if (l.client_id) CO.welcomed[l.id] = 1;
    }
    CO.starter = { ...(CO.starter || {}), msg: hello, ck, consult };
    saveCO();
    // the colour and name travel to every client with what the coach sets
    for (const l of CG.clients.filter(x => x.client_id && x.status !== 'invited'))
      await api
        .assign(l.id, 'brand', {
          name: page.name,
          colour: page.brand,
          slug: page.open ? page.slug : '',
          photo: page.photo || '',
        })
        .catch(() => {});
    closeSheet();
    render();
    toast(
      typeof wpLive === 'function' && !wpLive() ? 'Saved. Your page is a draft until you publish it.' : 'Saved.',
      'good',
    );
  } catch (e) {
    go.disabled = false;
    toast(
      e && e.code === 'taken'
        ? 'Someone else has that address. Try another.'
        : e && e.code === 'bad_page' && /reserved/.test(e.message || '')
          ? 'That address is kept for Ember Train itself. Try another.'
          : cgWhy(e),
    );
  }
};
A.cgPageCopy = () => CG.page && copyText(bzLink() || cgPageLink(CG.page.slug), 'Link copied.');
function cgApplicationsCard() {
  if (!coachingOn()) return '';
  const fresh = (CG.inbox || []).filter(a => a.status === 'new');
  if (!fresh.length) return '';
  return `<section class="card"><h2>Applications</h2>${fresh
    .map(
      a =>
        `<div class="entry" style="cursor:default;grid-template-columns:1fr auto auto;align-items:center"><span class="n">${esc(a.name)}</span><button class="btn sm" data-act="cgAppYes" data-id="${a.id}">Accept</button><button class="btn sm ghost" data-act="cgAppNo" data-id="${a.id}">Decline</button><span class="s" style="white-space:normal">${a.note ? esc(a.note) : 'No note'} · ${niceDate(a.created_at.slice(0, 10))}</span></div>`,
    )
    .join('')}</section>`;
}
const cgAppAnswer =
  accept =>
  async ({ id }) => {
    try {
      await (await cgApi()).answerApplication(id, accept);
      await cgLoad(true);
      render();
      toast(accept ? 'Accepted. They will be asked what to share with you.' : 'Declined.');
    } catch (e) {
      toast(cgWhy(e));
    }
  };
A.cgAppYes = cgAppAnswer(true);
A.cgAppNo = cgAppAnswer(false);
/* a link to a coach's page: …#c=their-address. Kept through sign-in and setup, then shown once the app is open. */
function cgNotePage() {
  const m = pageHash(location.hash);
  if (!m) return;
  LS.set('ember:coachpage', m.slug);
  if (m.by) LS.set('ember:coachby', m.by);
  else LS.del('ember:coachby');
  // the QR code on the coach's Business page marks its link, so an application says it came from there
  if (m.from) LS.set('ember:coachfrom', m.from);
  else LS.del('ember:coachfrom');
  history.replaceState(null, '', location.pathname + location.search + '#today');
}
cgNotePage();
window.addEventListener('hashchange', () => {
  cgNotePage();
  cgOfferPage();
});
function cgOfferPage() {
  const slug = LS.get('ember:coachpage');
  if (!slug || !coachingOn() || !S.ready || !P.onboarded || sheets.length || celeOpen || DEMO) return;
  LS.del('ember:coachpage');
  A.cgApply({ slug });
}
A.cgApply = async ({ slug }) => {
  openSheet(
    `${sh('Coach')}<div class="sheet-b" id="apBody"><div class="busy"><div class="spinner"></div>Loading</div></div><div class="sheet-f" id="apFoot"></div>`,
    true,
  );
  let page = null;
  try {
    page = await (await cgApi()).page(slug);
  } catch (e) {}
  const b = $('#apBody');
  if (!b) return;
  if (!page) return void (b.innerHTML = `<p class="empty">There is no coach page at that address.</p>`);
  topSheet().querySelector('.sheet-h h3').textContent = page.name;
  const face = photoOk(page.photo) ? `<img class="av ph xl" src="${page.photo}" alt="" style="align-self:center">` : '';
  const said =
    page.applied === 'accepted'
      ? 'They have accepted. Check Today for their invitation.'
      : page.applied === 'declined'
        ? 'They are not able to take you on at the moment.'
        : page.applied === 'new'
          ? 'You have applied. They will answer in the app.'
          : '';
  b.innerHTML = `${face}${page.about ? `<div class="card stack" style="gap:4px"><h2>About</h2><p class="small" style="white-space:pre-wrap">${esc(page.about)}</p></div>` : ''}${page.offers ? `<div class="card stack" style="gap:4px"><h2>What they offer</h2><p class="small" style="white-space:pre-wrap">${esc(page.offers)}</p></div>` : ''}${page.how ? `<div class="card stack" style="gap:4px"><h2>How it works</h2><p class="small" style="white-space:pre-wrap">${esc(page.how)}</p></div>` : ''}${page.book ? `<a class="btn ghost" href="${esc(page.book)}" target="_blank" rel="noopener noreferrer" id="apBook">${ic('clock')} Book a first call</a><p class="tiny muted">Opens ${esc(page.book.replace(/^https:\/\/(www\.)?/, '').split('/')[0])}, outside Ember.</p>` : ''}
    <p class="tiny muted">This page is written by the coach. Ember has not checked their qualifications.</p>
    ${page.own ? `<div class="banner">${ic('flag')}<span>This is your own page, as others see it.</span></div>` : said ? `<div class="banner">${ic('check')}<span>${said}</span></div>` : ''}
    ${page.own || page.applied === 'accepted' || page.applied === 'declined' ? '' : !page.open ? `<div class="banner">${ic('lock')}<span>${esc(page.name)} is not taking applications at the moment.</span></div>` : hasCoach() ? `<div class="banner">${ic('users')}<span>You already have a coach on Ember. End that first, under You, Your coach.</span></div>` : `<label class="f">Your name<input class="inp" id="apName" maxlength="40" value="${esc(P.coachName || '')}" autocomplete="name"></label><label class="f">A note for ${esc(page.name)}<textarea class="inp" id="apNote" rows="3" maxlength="800" placeholder="What you want help with">${(by => (by ? 'Recommended by ' + esc(by) + '. ' : ''))(LS.get('ember:coachby'))}</textarea></label><label class="f">How did you hear about ${esc(page.name)}? <span class="muted">Optional</span><select class="inp" id="apSrc"><option value="">Choose one</option>${HEARD.map(h => `<option value="${h[0]}">${h[1]}</option>`).join('')}</select></label><p class="tiny muted">They see your name, this note and your answer above, nothing else. If they accept, you choose what to share.</p>`}`;
  $('#apFoot').innerHTML = $('#apName')
    ? `<button class="btn ember" data-act="cgApplyGo" data-slug="${esc(page.slug)}" id="apGo">${page.applied === 'new' ? 'Send again' : 'Apply'}</button>`
    : `<button class="btn ghost" data-act="close">Close</button>`;
};
A.cgApplyGo = async ({ slug }) => {
  const name = ($('#apName').value || '').trim();
  if (!name) return toast('Add your name.');
  const go = $('#apGo');
  go.disabled = true;
  try {
    const src = srcOk($('#apSrc') ? $('#apSrc').value : '') || srcOk(LS.get('ember:coachfrom') || '');
    await (await cgApi()).apply(slug, name, ($('#apNote').value || '').trim(), src);
    LS.del('ember:coachfrom');
    if (!P.coachName) {
      P.coachName = name;
      saveProfile();
    }
    closeAll();
    toast('Sent. They will answer in the app.', 'good');
  } catch (e) {
    go.disabled = false;
    toast(
      e && e.code === 'closed'
        ? 'They are not taking applications at the moment.'
        : e && e.code === 'too_many'
          ? 'That is enough applications for one day. Try again tomorrow.'
          : cgWhy(e),
    );
  }
};
/* the coach's name, in their colour, in a client's header */
function cgBrandTag() {
  const t = $('#brandTag');
  if (!t || isCoach() || (typeof isGym === 'function' && isGym())) return;
  const on = hasCoach() && CG.coach.status !== 'invited' && !DEMO;
  t.classList.toggle('hide', !on);
  if (!on) return;
  t.textContent = CG.coach.coach_name;
  // the coach's name opens the Coach space: everything they have set, in one place
  t.dataset.act = 'coachSpace';
  t.setAttribute('role', 'button');
  t.setAttribute('tabindex', '0');
  t.setAttribute('aria-label', 'Your coach, ' + CG.coach.coach_name + ': open what they have set for you');
  t.style.borderColor = /^#[0-9a-f]{6}$/i.test(P.coachBrand || '') ? P.coachBrand : '';
}
