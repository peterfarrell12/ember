// @ts-check
// Groups and journey challenges on Supabase (supabase/migrations/…_coach_groups.sql), and the rules of a
// journey that the app and the database must agree on.
//
// A journey: each habit a member keeps that day earns a way to travel and some kilometres; every habit the
// challenge counts kept that day earns the balloon on top. The database works the kilometres out itself from
// the small number the app sends (which habits were kept), so the two tables below must match
// coach_group_km() there; web/test/groups.test.mjs checks the sums.

/** The habits a challenge can count, as bits of the number a day sends. */
export const HABITS = /** @type {const} */ ([
  { bit: 1, key: 'food', label: 'Food logged', km: 10, way: 'foot', wayLabel: 'On foot' },
  { bit: 2, key: 'habit', label: 'A habit from you ticked', km: 15, way: 'bike', wayLabel: 'Bicycle' },
  { bit: 4, key: 'target', label: 'Step or water target met', km: 15, way: 'horse', wayLabel: 'Horse' },
  { bit: 8, key: 'move', label: 'A session, or 30 minutes of movement', km: 25, way: 'train', wayLabel: 'Train' },
]);
/** Every counted habit kept that day. */
export const ALL_BIT = 16;
export const ALL_KM = 35;
/** The ways to travel, slowest first. A member travels the week as the best way they earned in it. */
export const WAYS = /** @type {const} */ ([
  { bit: 1, key: 'foot', label: 'On foot' },
  { bit: 2, key: 'bike', label: 'Bicycle' },
  { bit: 4, key: 'horse', label: 'Horse' },
  { bit: 8, key: 'train', label: 'Train' },
  { bit: 16, key: 'balloon', label: 'Hot air balloon' },
]);

/**
 * How far a day goes, given which habits were kept and which the challenge counts. Mirrors coach_group_km().
 * @param {number} kept
 * @param {number} counts
 */
export function dayKm(kept, counts) {
  const c = counts & 15,
    k = kept & c;
  let km = 0;
  for (const h of HABITS) if (k & h.bit) km += h.km;
  if (c && k === c) km += ALL_KM;
  return km;
}
/** The most a day can go in a challenge that counts these habits. */
export const dayMax = counts => dayKm(15, counts);
/** What a day sends: the counted habits kept, with the all-kept bit when every one was. */
export function dayKept(kept, counts) {
  const c = counts & 15,
    k = kept & c;
  return c && k === c ? k | ALL_BIT : k;
}
/**
 * The best way to travel in a set of days' `kept` numbers, or null when nothing was kept.
 * @param {number[]} keptList
 */
export function bestWay(keptList) {
  const any = keptList.reduce((a, b) => a | b, 0);
  for (let i = WAYS.length - 1; i >= 0; i--) if (any & WAYS[i].bit) return WAYS[i];
  return null;
}

/**
 * Routes a journey can follow. Five landmarks each, at a share of the way to the finish, the last being the
 * finish itself. The distances are the challenge's own: a route is a picture of progress, not a real map.
 */
export const ROUTES = {
  waw: {
    name: 'The Wild Atlantic Way',
    marks: ['Old Head of Kinsale', 'Slea Head', 'Cliffs of Moher', 'Croagh Patrick', 'Malin Head'],
  },
  shannon: {
    name: 'The Shannon',
    marks: ['Loop Head', 'Limerick', 'Lough Derg', 'Athlone', 'Shannon Pot'],
  },
  coast: {
    name: 'Dublin to Galway',
    marks: ['Dublin', 'Kildare', 'Tullamore', 'Ballinasloe', 'Galway'],
  },
  lejog: {
    name: "Land's End to John o' Groats",
    marks: ["Land's End", 'Bristol', 'the Lake District', 'Fort William', "John o' Groats"],
  },
  climb: {
    name: 'Carrauntoohil',
    marks: ['Cronin’s Yard', 'the Hag’s Glen', 'the Devil’s Ladder', 'the ridge', 'the summit'],
  },
};
/** Where the landmarks sit, as a share of the finish. */
export const MARKS_AT = [0, 0.25, 0.5, 0.75, 1];

/**
 * The January template: a 28-day journey on the Wild Atlantic Way from Monday 4 January 2027.
 * @param {string} [start] a Monday, as YYYY-MM-DD
 */
export function januaryTemplate(start = '2027-01-04') {
  return {
    name: 'The Wild Atlantic Way, 28 days',
    route: 'waw',
    start,
    days: 28,
    finish: 1800,
    counts: 15,
    mode: 'own',
  };
}

/**
 * A challenge as the coach saved it, checked: anything odd becomes something sensible. Returns null when
 * there is nothing usable.
 * @param {any} ch
 */
export function cleanChallenge(ch) {
  if (!ch || typeof ch !== 'object') return null;
  const start = /^\d{4}-\d\d-\d\d$/.test(String(ch.start || '')) ? String(ch.start) : '';
  if (!start) return null;
  const days = Math.max(7, Math.min(90, Math.round(Number(ch.days) || 28))),
    counts = (Number(ch.counts) || 0) & 15 || 15,
    finish = Math.max(
      10,
      Math.min(days * dayMax(counts), Math.round(Number(ch.finish) || 0) || Math.round(days * dayMax(counts) * 0.65)),
    );
  return {
    id: String(ch.id || '').slice(0, 40) || 'c' + start.replace(/-/g, ''),
    name:
      String(ch.name || '')
        .trim()
        .slice(0, 60) || 'Journey',
    route: Object.prototype.hasOwnProperty.call(ROUTES, ch.route) ? ch.route : 'waw',
    start,
    days,
    finish,
    counts,
    mode: ch.mode === 'together' ? 'together' : 'own',
  };
}
/** The last day of a challenge, as YYYY-MM-DD. */
export function challengeEnd(ch) {
  const d = new Date(ch.start + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + ch.days - 1);
  return d.toISOString().slice(0, 10);
}
/** Where a challenge stands on a day: 'soon', 'on' or 'over'. */
export function challengeState(ch, day) {
  return day < ch.start ? 'soon' : day > challengeEnd(ch) ? 'over' : 'on';
}
/** The finish for a journey travelled together: the one finish, times the members. */
export const finishFor = (ch, members) => (ch.mode === 'together' ? ch.finish * Math.max(1, members) : ch.finish);
/**
 * The landmarks of a challenge with the kilometre each sits at.
 * @returns {{ name: string, km: number }[]}
 */
export function landmarks(ch, finish = ch.finish) {
  const r = ROUTES[ch.route] || ROUTES.waw;
  return r.marks.map((name, i) => ({ name, km: Math.round(finish * MARKS_AT[i]) }));
}
/** The next landmark after a distance, or null past the finish. */
export const nextMark = (ch, km, finish = ch.finish) => landmarks(ch, finish).find(m => m.km > km) || null;
/** The last landmark reached. */
export const lastMark = (ch, km, finish = ch.finish) =>
  landmarks(ch, finish)
    .filter(m => m.km <= km)
    .pop();

/**
 * A member's own days in a challenge, with the streak, the rest days banked and spent, and the total.
 * Seven days in a row bank a rest day, two at most; a missed day uses one, and keeps the streak going.
 * @param {{ d: string, kept: number }[]} days the member's days so far, any order
 * @param {string} today
 */
export function journeyOf(days, counts, today) {
  const by = new Map(days.map(x => [x.d, x.kept]));
  let km = 0;
  for (const k of by.values()) km += dayKm(k, counts);
  // the streak, walked from the start: today only counts once something was kept
  const sorted = [...by.keys()].sort();
  let streak = 0,
    rest = 0,
    run = 0;
  if (sorted.length) {
    const d = new Date(sorted[0] + 'T12:00:00Z');
    for (;;) {
      const iso = d.toISOString().slice(0, 10);
      if (iso > today) break;
      const ok = (by.get(iso) || 0) > 0;
      if (ok) {
        streak++;
        run++;
        if (run % 7 === 0 && rest < 2) rest++;
      } else if (iso !== today) {
        if (rest > 0) rest--;
        else streak = 0;
        run = 0;
      }
      d.setUTCDate(d.getUTCDate() + 1);
    }
  }
  return { km, streak, rest };
}

/** The reactions a member can leave on a post: Ember's own five, the same as in a conversation. */
export const REACTS = ['heart', 'up', 'flame', 'tick', 'q'];

/**
 * A post's link, checked: an https address and a short name. Anything else is dropped.
 * @param {any} ref
 */
export function cleanRef(ref) {
  if (!ref || typeof ref !== 'object') return null;
  let url = '';
  try {
    const u = new URL(String(ref.url || ''));
    if (u.protocol === 'https:') url = u.href;
  } catch {
    url = '';
  }
  if (!url) return null;
  const video = /(^|\.)(youtube\.com|youtu\.be|vimeo\.com|loom\.com|wistia\.com)$/i.test(new URL(url).hostname);
  return {
    k: ref.k === 'video' || video ? 'video' : 'link',
    url,
    n: String(ref.n || '')
      .trim()
      .slice(0, 80),
  };
}

const REASONS = [
  'not_found',
  'name',
  'silenced',
  'coach_only',
  'slow',
  'photo',
  'empty',
  'long',
  'closed',
  'ref',
  'kind',
];
const fail = error => {
  const text = String((error && error.message) || '');
  throw { code: REASONS.find(r => text.includes(r)) || 'failed', message: text };
};

/**
 * @param {any} client a signed-in Supabase client
 */
export function groupsApi(client) {
  const rpc = async (name, args) => {
    const { data, error } = await client.rpc(name, args);
    if (error) fail(error);
    return data;
  };
  const rows = async q => {
    const { data, error } = await q;
    if (error) fail(error);
    return data;
  };
  return {
    /* ----- the coach ----- */
    /** Their groups, oldest first. */
    groups: () =>
      rows(
        client
          .from('coach_groups')
          .select('id, name, about, colour, to_all, closed, challenge, talk, kind, chat_id, created_at')
          .order('created_at')
          .limit(200),
      ),
    async groupAdd(row) {
      const { data, error } = await client
        .from('coach_groups')
        .insert(row)
        .select('id, name, about, colour, to_all, closed, challenge, talk, kind, chat_id, created_at')
        .single();
      if (error) fail(error);
      return data;
    },
    async groupSet(id, patch) {
      const { error } = await client
        .from('coach_groups')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', id);
      if (error) fail(error);
    },
    async groupDel(id) {
      const { error } = await client.from('coach_groups').delete().eq('id', id);
      if (error) fail(error);
    },
    /** Everyone asked to any of their groups, and how they answered. */
    members: () =>
      rows(
        client
          .from('coach_group_members')
          .select('group_id, link_id, state, name, private, muted, asked_at, joined_at, silenced_until')
          .limit(5000),
      ),
    /** Ask some of their clients to a group. Someone already asked, or who said no, is left as they are. */
    async ask(groupId, linkIds) {
      if (!linkIds.length) return;
      const { error } = await client.from('coach_group_members').upsert(
        linkIds.map(l => ({ group_id: groupId, link_id: l })),
        { onConflict: 'group_id,link_id', ignoreDuplicates: true },
      );
      if (error) fail(error);
    },
    async remove(groupId, linkId) {
      const { error } = await client.from('coach_group_members').delete().eq('group_id', groupId).eq('link_id', linkId);
      if (error) fail(error);
    },
    /** A group's posts, those for later included, newest first. */
    posts: groupId =>
      rows(
        client
          .from('coach_group_posts')
          .select('id, group_id, body, ref, pinned, at')
          .eq('group_id', groupId)
          .order('at', { ascending: false })
          .limit(300),
      ),
    async post(row) {
      const { data, error } = await client
        .from('coach_group_posts')
        .insert({ ...row, ...(row.ref ? { ref: cleanRef(row.ref) } : {}) })
        .select('id, group_id, body, ref, pinned, at')
        .single();
      if (error) fail(error);
      return data;
    },
    async postSet(id, patch) {
      const { error } = await client.from('coach_group_posts').update(patch).eq('id', id);
      if (error) fail(error);
    },
    async postDel(id) {
      const { error } = await client.from('coach_group_posts').delete().eq('id', id);
      if (error) fail(error);
    },
    /** The reactions on a group's posts, and when each member last opened the group. */
    async seenAndReacts(groupId, postIds) {
      const [seen, rx] = await Promise.all([
        rows(client.from('coach_group_seen').select('link_id, seen_at').eq('group_id', groupId)),
        postIds.length
          ? rows(client.from('coach_group_reacts').select('post_id, link_id, kind').in('post_id', postIds))
          : [],
      ]);
      return { seen, rx };
    },
    /** A challenge's days: [{ link_id, day, kept, km }]. */
    days: (groupId, cid) =>
      rows(
        client
          .from('coach_group_days')
          .select('link_id, day, kept, km')
          .eq('group_id', groupId)
          .eq('cid', cid)
          .limit(10000),
      ),
    /* ----- the chat, for the coach and members alike ----- */
    /**
     * An open group's chat: { talk, closed, silenced, msgs: [{ id, coach, mine, name, l, body, ref, photo, pinned,
     * at, reply, seen, reports }], rx: [[id, kind, mine]], typing: [name], last }. `after` asks only for newer
     * messages; `typing` says the caller is writing now. Opening it marks the group read.
     */
    chat: (groupId, after = 0, typing = false) =>
      rpc('coach_group_chat', { p_group: groupId, p_after: after, p_typing: typing }),
    /** Write in a group. Pinning and a time for later are the coach's. Returns the message's id. */
    say: (groupId, { body = '', ref = null, photo = null, reply = null, pinned = false, at = null } = {}) =>
      rpc('coach_group_say', {
        p_group: groupId,
        p_body: body,
        p_ref: ref ? cleanRef(ref) : null,
        p_photo: photo,
        p_reply: reply,
        p_pinned: pinned,
        p_at: at,
      }),
    /** Take a message away (its writer, or the coach). Returns the photo it carried, if any, to remove. */
    unsay: postId => rpc('coach_group_unsay', { p_post: postId }),
    pin: (postId, on) => rpc('coach_group_pin', { p_post: postId, p_on: on }),
    report: (postId, reason = '') => rpc('coach_group_report', { p_post: postId, p_reason: reason }),
    /** Coach: stop a member writing until a time; null lets them write again. */
    silence: (groupId, linkId, until) =>
      rpc('coach_group_silence', { p_group: groupId, p_link: linkId, p_until: until }),
    /** Coach: what members reported in a group: [{ id, post_id, reason, at }]. */
    reports: postIds =>
      postIds.length
        ? rows(client.from('coach_group_reports').select('id, post_id, reason, at').in('post_id', postIds))
        : Promise.resolve([]),
    async reportsClear(postId) {
      const { error } = await client.from('coach_group_reports').delete().eq('post_id', postId);
      if (error) fail(error);
    },
    /** Coach: for each of their groups, { new, reports, last }. */
    unread: () => rpc('coach_groups_unread', {}),
    /** A group's files, uploads and Library items: [{ id, name, mime, size, path, at, item }]. */
    files: groupId => rpc('coach_group_files_for', { p_group: groupId }),
    async fileAdd(row) {
      const { error } = await client.from('coach_group_files').insert(row);
      if (error) fail(error);
    },
    async fileDel(id) {
      const { error } = await client.from('coach_group_files').delete().eq('id', id);
      if (error) fail(error);
    },
    /** Put a photo for a chat in the private group-photos store, under the person's own folder. Returns its path. */
    async photoUp(userId, groupId, blob) {
      const path = userId + '/' + groupId + '/' + crypto.randomUUID() + '.jpg';
      const { error } = await client.storage
        .from('group-photos')
        .upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (error) fail(error);
      return path;
    },
    /** Links to photos, as { path: link }, lasting six hours; one the caller may not open is left out. */
    async photoUrls(paths) {
      if (!paths.length) return {};
      const { data, error } = await client.storage.from('group-photos').createSignedUrls(paths, 6 * 3600);
      if (error) fail(error);
      return Object.fromEntries((data || []).filter(r => r.signedUrl).map(r => [r.path, r.signedUrl]));
    },
    async photosDel(paths) {
      if (!paths.length) return;
      const { error } = await client.storage.from('group-photos').remove(paths);
      if (error) fail(error);
    },
    /** Every photo the person posted in any group, removed: used before their account is deleted. */
    async photosRemoveAll(userId) {
      const { data, error } = await client.storage.from('group-photos').list(userId, { limit: 1000 });
      if (error) fail(error);
      for (const d of data || []) {
        for (;;) {
          const r = await client.storage.from('group-photos').list(userId + '/' + d.name, { limit: 100 });
          if (r.error) fail(r.error);
          if (!r.data || !r.data.length) break;
          const gone = await client.storage
            .from('group-photos')
            .remove(r.data.map(f => userId + '/' + d.name + '/' + f.name));
          if (gone.error) fail(gone.error);
        }
      }
    },
    /* ----- the client ----- */
    /** The groups they were asked to or joined: [{ id, name, about, colour, closed, challenge, state, me, private, muted, members, new }]. */
    groupsFor: linkId => rpc('coach_groups_for', { p_link: linkId }),
    /** Join under a name, or change how they are in it; join false turns it down or leaves. */
    answer: (groupId, join, name = '', priv = false, muted = false) =>
      rpc('coach_group_answer', { p_group: groupId, p_join: join, p_name: name, p_private: priv, p_muted: muted }),
    /** What a joined group shows: { posts, map, private, total, streak }. */
    view: groupId => rpc('coach_group_view', { p_group: groupId }),
    react: (postId, kind) => rpc('coach_group_react', { p_post: postId, p_kind: kind || '' }),
    /** Send their own days: [{ d, kept }]. Returns how many were taken. */
    publish: (groupId, days) => rpc('coach_group_publish', { p_group: groupId, p_days: days }),
  };
}
