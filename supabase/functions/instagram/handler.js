// The `instagram` function: a coach's Instagram messages and comments in Sales (round 4 of "Sales, rebuilt: the plan",
// https://claude.ai/artifact/Tz1icb82zw2t6CNXqP98Tp, decision 2: behind a switch, with Cillian as tester). The
// database's half is supabase/migrations/20270503100000_sales_instagram.sql, and 20270507100000_sales_ig_comments.sql
// for comments; this file only talks to Instagram.
//
// Five ways in:
//   GET  ?hub.mode=subscribe&hub.verify_token=..&hub.challenge=..   Meta checking the webhook address
//   POST with X-Hub-Signature-256                                    Meta's notice of a message or a comment (signed with the app secret)
//   GET  ?code=..&state=..                                           the coach's browser back from Instagram's sign-in
//   POST { ask } with the coach's sign-in                            ready, start (the sign-in address), send, comment
//   POST { do: 'posts' } with x-ember-cron                           the database's clock: post what is due (coach_post_tick)
//
// The rules: nothing works until the Meta app's id and secret and the verify token are secrets of the project
// (IG_APP_ID, IG_APP_SECRET, IG_VERIFY_TOKEN); a notice whose signature does not match is dropped; a reply goes only
// when the coach presses Send, inside Instagram's 24 hours (the database decides, ig_send_claim); a comment is answered
// the same way, on the post or once as a private message within seven days of it (ig_comment_claim); a post goes only at the time its coach
// chose, claimed by the database first so it is never sent twice (coach_post_claim); the token never
// leaves the server; Ember AI is never told any of it.

export const IG_VERSION = 'v26.0';
const COMMENTS_SCOPE = 'instagram_business_manage_comments';
/** asked for only where posting by itself is offered to this coach (coach_post_offered) */
export const POST_SCOPE = 'instagram_business_content_publish';
export const IG_SCOPES = ['instagram_business_basic', 'instagram_business_manage_messages', COMMENTS_SCOPE];
const AUTH_URL = 'https://www.instagram.com/oauth/authorize';
const TOKEN_URL = 'https://api.instagram.com/oauth/access_token';
const GRAPH = 'https://graph.instagram.com';
/** Instagram's own limit for a text message is 1,000 bytes. */
export const IG_MAX_BYTES = 1000;

const enc = new TextEncoder();
/** Constant-time comparison of two hex strings. */
function sameHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
/** HMAC-SHA256 of the raw body with the app secret, as hex. */
export async function signBody(secret, raw) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(raw)));
  return Array.from(sig, b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The messages in one of Meta's notices, as the database takes them: the coach's account, the other person,
 * the message id, which way it went (an echo is the coach's own, sent from Instagram), the words and when.
 * A reaction, a read receipt or a deleted message is left out.
 */
export function noticeMessages(body) {
  const out = [];
  if (!body || body.object !== 'instagram' || !Array.isArray(body.entry)) return out;
  for (const e of body.entry) {
    for (const m of (e && e.messaging) || []) {
      const msg = m && m.message;
      if (!msg || !msg.mid || msg.is_deleted) continue;
      const echo = !!msg.is_echo;
      const me = String(e.id || ''),
        other = String(echo ? m.recipient && m.recipient.id : m.sender && m.sender.id);
      if (!/^\d{3,30}$/.test(me) || !/^\d{3,30}$/.test(other)) continue;
      const kinds = (msg.attachments || []).map(a => a && a.type).filter(Boolean);
      const t =
        typeof msg.text === 'string' && msg.text.trim()
          ? msg.text
          : kinds.length
            ? `(Sent ${kinds[0] === 'image' ? 'a photo' : kinds[0] === 'audio' ? 'a voice note' : kinds[0] === 'video' ? 'a video' : 'something'}: open Instagram to see it)`
            : '';
      out.push({
        ig: me,
        other,
        mid: String(msg.mid).slice(0, 300),
        dir: echo ? 'us' : 'them',
        t: t.slice(0, 2000),
        at: new Date(Number(m.timestamp) || Date.now()).toISOString(),
      });
    }
  }
  return out;
}

/**
 * The comments in one of Meta's notices. With Instagram Login the field and its value sit in the entry itself; with
 * Facebook Login they are in entry.changes. Both are read, so a change of Meta's between the two costs nothing.
 */
export function noticeComments(body) {
  const out = [];
  if (!body || body.object !== 'instagram' || !Array.isArray(body.entry)) return out;
  for (const e of body.entry) {
    const changes = e && Array.isArray(e.changes) ? e.changes : [e];
    for (const c of changes) {
      const v = c && c.field === 'comments' && c.value;
      if (!v) continue;
      const cid = String(v.id || v.comment_id || ''),
        me = String(e.id || '');
      if (!/^\d{3,30}$/.test(me) || !/^[\d_]{3,60}$/.test(cid)) continue;
      const secs = Number(e.time) || 0;
      out.push({
        ig: me,
        cid,
        other: String((v.from && v.from.id) || ''),
        username: String((v.from && v.from.username) || ''),
        t: String(v.text || '').slice(0, 2200),
        media: String((v.media && v.media.id) || ''),
        // Meta sends the entry's time in seconds; one in milliseconds is read as such
        at: new Date(secs ? (secs > 1e11 ? secs : secs * 1000) : Date.now()).toISOString(),
      });
    }
  }
  return out;
}

/** A reply as Instagram takes it: trimmed, and cut at a word to stay within 1,000 bytes. */
export function replyText(t) {
  let s = String(t || '').trim();
  if (!s) return '';
  while (enc.encode(s).length > IG_MAX_BYTES) {
    const cut = s.lastIndexOf(' ', s.length - 2);
    s = (cut > 0 ? s.slice(0, cut) : s.slice(0, -1)).trimEnd();
  }
  return s;
}

/**
 * @param {{
 *   fetch: typeof fetch,
 *   appId: string, appSecret: string, verifyToken: string, redirectUri: string, appUrls: string[],
 *   whoIs: (token: string) => Promise<{ id: string } | null>,
 *   rpc: (name: string, args: any) => Promise<any>,
 *   states: { put: (state: string, ws: string, back: string) => Promise<void>, take: (state: string) => Promise<{ ws: string, back: string, at: number } | null> },
 *   cronOk?: (secret: string) => Promise<boolean>, picUrl?: (path: string) => string, wait?: (ms: number) => Promise<void>,
 *   now?: () => number, random?: () => string,
 * }} deps
 */
export function createHandler(deps) {
  const now = deps.now || (() => Date.now());
  const ready = () => !!(deps.appId && deps.appSecret && deps.verifyToken && deps.redirectUri);
  const newState =
    deps.random ||
    (() => {
      const a = new Uint8Array(24);
      crypto.getRandomValues(a);
      return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
    });
  const backTo = (back, result) => (deps.appUrls.includes(back) ? back : deps.appUrls[0]) + '#ig=' + result;
  const getJson = async (url, init) => {
    const res = await deps.fetch(url, init);
    const out = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, out };
  };

  /** Meta checking the address: the challenge back, only with the right token. */
  function verify(q) {
    if (ready() && q.mode === 'subscribe' && q.token && sameHex(q.token, deps.verifyToken))
      return { status: 200, text: String(q.challenge || '') };
    return { status: 403, text: '' };
  }

  /** The sender's name, asked of Instagram the first time a conversation is seen. */
  async function nameThread(thread, other, token) {
    try {
      const r = await getJson(
        `${GRAPH}/${IG_VERSION}/${other}?fields=username,name&access_token=${encodeURIComponent(token)}`,
      );
      if (r.ok && r.out && r.out.username)
        await deps.rpc('ig_thread_name', { p_thread: thread, p_username: r.out.username, p_name: r.out.name || '' });
    } catch (e) {
      /* the conversation stays unnamed until the next message; nothing else waits on it */
    }
  }

  /** Which post a comment is on, asked once a post: its caption and address, never its picture. */
  async function namePost(ws, media) {
    try {
      const l = await deps.rpc('ig_link_token', { p_ws: ws });
      if (!l || !l.token || !/^\d{3,60}$/.test(media)) return;
      const r = await getJson(
        `${GRAPH}/${IG_VERSION}/${media}?fields=caption,permalink&access_token=${encodeURIComponent(l.token)}`,
      );
      if (r.ok && r.out && r.out.permalink)
        await deps.rpc('ig_comment_post', {
          p_ws: ws,
          p_media: media,
          p_post: r.out.caption || '',
          p_link: r.out.permalink,
        });
    } catch (e) {
      /* the comment is shown without its post */
    }
  }

  /** Meta's notice: checked, then each message kept. Always answers 200 once checked, as Meta asks. */
  async function notice(raw, sigHeader) {
    if (!ready()) return { status: 200, body: { skip: 'ig_off' } };
    const want = String(sigHeader || '').replace(/^sha256=/, '');
    if (!want || !sameHex(want, await signBody(deps.appSecret, raw))) return { status: 401, body: { error: 'bad_signature' } };
    let body;
    try {
      body = JSON.parse(raw);
    } catch (e) {
      return { status: 200, body: { skip: 'bad_json' } };
    }
    let kept = 0;
    for (const m of noticeMessages(body)) {
      const r = await deps.rpc('ig_message_in', {
        p_ig_id: m.ig,
        p_other: m.other,
        p_mid: m.mid,
        p_dir: m.dir,
        p_t: m.t,
        p_at: m.at,
      });
      if (!r || r.skip) continue;
      kept++;
      if (r.fresh || !r.named) {
        const c = await deps.rpc('ig_link_token', { p_ws: r.ws });
        if (c && c.token) await nameThread(r.thread, m.other, c.token);
      }
    }
    for (const c of noticeComments(body)) {
      const r = await deps.rpc('ig_comment_in', {
        p_ig_id: c.ig,
        p_cid: c.cid,
        p_other: c.other,
        p_username: c.username,
        p_t: c.t,
        p_media: c.media,
        p_at: c.at,
      });
      if (!r || r.skip) continue;
      kept++;
      if (r.ask_post) await namePost(r.ws, c.media);
    }
    return { status: 200, body: { kept } };
  }

  /** The coach's browser back from Instagram: the code made into a long-lived token, kept, and notices asked for. */
  async function callback(q) {
    const st = q.state ? await deps.states.take(q.state) : null;
    if (!st || now() - st.at > 3600e3) return { location: backTo('', 'expired') };
    if (q.error || !q.code || !ready()) return { location: backTo(st.back, q.error ? 'declined' : 'failed') };
    try {
      const short = await getJson(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: deps.appId,
          client_secret: deps.appSecret,
          grant_type: 'authorization_code',
          redirect_uri: deps.redirectUri,
          code: q.code,
        }).toString(),
      });
      const s = short.out && (short.out.data ? short.out.data[0] : short.out);
      if (!short.ok || !s || !s.access_token) return { location: backTo(st.back, 'failed') };
      const long = await getJson(
        `${GRAPH}/access_token?grant_type=ig_exchange_token&client_secret=${encodeURIComponent(deps.appSecret)}&access_token=${encodeURIComponent(s.access_token)}`,
      );
      if (!long.ok || !long.out || !long.out.access_token) return { location: backTo(st.back, 'failed') };
      const token = long.out.access_token;
      const me = await getJson(`${GRAPH}/${IG_VERSION}/me?fields=user_id,username&access_token=${encodeURIComponent(token)}`);
      const igId = String((me.out && (me.out.user_id || me.out.id)) || s.user_id || '');
      if (!/^\d{3,30}$/.test(igId)) return { location: backTo(st.back, 'failed') };
      await deps.rpc('ig_link_put', {
        p_ws: st.ws,
        p_ig_id: igId,
        p_username: (me.out && me.out.username) || '',
        p_token: token,
        p_expires: new Date(now() + (Number(long.out.expires_in) || 60 * 864e2) * 1000).toISOString(),
      });
      // Instagram lets someone untick a permission: comments are asked for only where they were allowed
      const given = s.permissions,
        list = Array.isArray(given) ? given : typeof given === 'string' && given ? given.split(',') : null,
        subscribe = fields =>
          getJson(
            `${GRAPH}/${IG_VERSION}/me/subscribed_apps?subscribed_fields=${fields}&access_token=${encodeURIComponent(token)}`,
            { method: 'POST' },
          );
      let comments = !list || list.map(x => String(x).trim()).includes(COMMENTS_SCOPE);
      if (comments) comments = (await subscribe('messages,comments')).ok;
      if (!comments) await subscribe('messages');
      await deps.rpc('ig_comments_allowed', { p_ws: st.ws, p_on: comments });
      // posting is only ever on where Instagram said so by name
      await deps.rpc('ig_posts_allowed', {
        p_ws: st.ws,
        p_on: !!list && list.map(x => String(x).trim()).includes(POST_SCOPE),
      });
      return { location: backTo(st.back, 'connected') };
    } catch (e) {
      return { location: backTo(st.back, 'failed') };
    }
  }

  /** The coach's own asks. */
  async function handle({ token, body }) {
    const who = token ? await deps.whoIs(token) : null;
    if (!who) return { status: 401, body: { error: { code: 'not_signed_in' } } };
    const ask = body && (body.ask || body.action);
    if (ask === 'ready') return { status: 200, body: { on: ready() } };
    if (!ready()) return { status: 200, body: { error: { code: 'ig_off' } } };
    const state = await deps.rpc('ig_state_for', { p_ws: who.id });
    if (!state || !state.offered) return { status: 403, body: { error: { code: 'not_offered' } } };
    if (ask === 'start') {
      const s = newState(),
        posts = await deps.rpc('coach_post_offered', { p_user: who.id });
      await deps.states.put(s, who.id, String((body && body.back) || '').slice(0, 200));
      const url =
        AUTH_URL +
        '?' +
        new URLSearchParams({
          client_id: deps.appId,
          redirect_uri: deps.redirectUri,
          response_type: 'code',
          scope: [...IG_SCOPES, ...(posts === true ? [POST_SCOPE] : [])].join(','),
          state: s,
        }).toString();
      return { status: 200, body: { url } };
    }
    if (ask === 'send') {
      const t = replyText(body.text);
      if (!t) return { status: 400, body: { error: { code: 'empty' } } };
      const c = await deps.rpc('ig_send_claim', { p_ws: who.id, p_thread: String(body.thread || '') });
      if (!c || c.error) return { status: 409, body: { error: { code: (c && c.error) || 'not_found' } } };
      if (!(await keepToken(who.id, c))) return { status: 409, body: { error: { code: 'reconnect' } } };
      const r = await getJson(`${GRAPH}/${IG_VERSION}/me/messages`, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipient: { id: c.other }, message: { text: t } }),
      });
      if (!r.ok || !r.out || !r.out.message_id) {
        const code = r.out && r.out.error && Number(r.out.error.code);
        return {
          status: 502,
          body: { error: { code: code === 190 ? 'reconnect' : code === 10 || code === 551 ? 'window_shut' : 'ig_failed' } },
        };
      }
      await deps.rpc('ig_sent', { p_ws: who.id, p_thread: body.thread, p_mid: r.out.message_id, p_t: t, p_by: who.id });
      return { status: 200, body: { ok: true, text: t } };
    }
    if (ask === 'comment') return answerComment(who, body);
    return { status: 400, body: { error: { code: 'bad_request' } } };
  }

  /** An answer to a comment: under it for everyone (how 'pub'), or to the person alone (how 'priv'), once each. */
  async function answerComment(who, body) {
    const t = replyText(body.text),
      how = body.how;
    if (how !== 'pub' && how !== 'priv') return { status: 400, body: { error: { code: 'bad_request' } } };
    if (!t) return { status: 400, body: { error: { code: 'empty' } } };
    const id = String(body.comment || ''),
      c = await deps.rpc('ig_comment_claim', { p_ws: who.id, p_comment: id, p_how: how });
    if (!c || c.error) return { status: 409, body: { error: { code: (c && c.error) || 'not_found' } } };
    const giveBack = () => deps.rpc('ig_comment_release', { p_ws: who.id, p_comment: id, p_how: how });
    if (!(await keepToken(who.id, c))) {
      await giveBack();
      return { status: 409, body: { error: { code: 'reconnect' } } };
    }
    const r = await getJson(`${GRAPH}/${IG_VERSION}/${how === 'pub' ? c.cid + '/replies' : 'me/messages'}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json' },
      body: JSON.stringify(how === 'pub' ? { message: t } : { recipient: { comment_id: c.cid }, message: { text: t } }),
    }).catch(() => null);
    // no answer at all: it may have gone, so the claim is left to run out rather than offering to send it twice
    if (!r) return { status: 502, body: { error: { code: 'unsure' } } };
    const sent = r.ok && r.out && (how === 'pub' ? r.out.id : r.out.message_id);
    if (!sent) {
      await giveBack();
      const code = r.out && r.out.error && Number(r.out.error.code);
      return {
        status: 502,
        body: { error: { code: code === 190 ? 'reconnect' : code === 10 || code === 200 ? 'no_comments' : 'ig_failed' } },
      };
    }
    await deps.rpc('ig_comment_sent', {
      p_ws: who.id,
      p_comment: id,
      p_how: how,
      p_t: t,
      p_other: String(r.out.recipient_id || ''),
      p_mid: String(r.out.message_id || '').slice(0, 300),
      p_by: who.id,
    });
    return { status: 200, body: { ok: true, text: t } };
  }

  /**
   * What is due, posted: a container with the picture and the words, then the post itself, as Instagram asks. A post
   * Instagram may have taken is never tried again: it is said to be unsure and the coach looks.
   */
  async function posts(secret) {
    if (!deps.cronOk || !(await deps.cronOk(secret))) return { status: 401, body: { error: { code: 'not_allowed' } } };
    if (!ready()) return { status: 200, body: { error: { code: 'ig_off' } } };
    const due = (await deps.rpc('coach_post_claim', { p_n: 5 })) || [];
    let sent = 0;
    for (const p of due) {
      const why = await postOne(p).catch(() => 'failed');
      if (!why) sent++;
      await deps.rpc('coach_post_done', { p_ws: p.ws, p_piece: p.piece, p_ok: !why, p_why: why });
    }
    return { status: 200, body: { sent, failed: due.length - sent } };
  }
  /** One post; answers why it did not go, or nothing. */
  async function postOne(p) {
    if (!(await keepToken(p.ws, p))) return 'reconnect';
    const ask = (path, body) =>
        getJson(`${GRAPH}/${IG_VERSION}/${path}`, {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + p.token, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      whyOf = r => {
        const code = r.out && r.out.error && Number(r.out.error.code);
        return code === 190 ? 'reconnect' : code === 10 || code === 200 ? 'not_allowed' : code === 9 ? 'limit' : 'failed';
      };
    const box = await ask(`${p.ig_id}/media`, { image_url: deps.picUrl(p.pic), caption: p.words });
    if (!box.ok || !box.out || !box.out.id) return whyOf(box);
    let state = '';
    for (let i = 0; i < 6 && state !== 'FINISHED'; i++) {
      if (i) await (deps.wait || (ms => new Promise(r => setTimeout(r, ms))))(3000);
      const s = await getJson(`${GRAPH}/${IG_VERSION}/${box.out.id}?fields=status_code`, {
        headers: { Authorization: 'Bearer ' + p.token },
      });
      state = (s.out && s.out.status_code) || '';
      if (state === 'ERROR' || state === 'EXPIRED') return 'picture';
    }
    if (state !== 'FINISHED') return 'picture';
    const out = await ask(`${p.ig_id}/media_publish`, { creation_id: box.out.id }).catch(() => null);
    if (out && out.ok && out.out && out.out.id) return '';
    // only a plain refusal says it did not go up. Anything else (no answer, one that is not theirs, a fault of
    // Instagram's own) may have posted it, and saying it failed would have the coach post it twice
    const err = out && out.out && out.out.error,
      code = err ? Number(err.code) : 0;
    if (!out || out.ok || !(out.status >= 400 && out.status < 500) || !code || code === 1 || code === 2) return 'unsure';
    return whyOf(out);
  }

  /** The token still good for a send: one with ten or fewer of its 60 days left is refreshed as it is used. */
  async function keepToken(ws, c) {
    if (Date.parse(c.expires_at) < now()) return false;
    if (Date.parse(c.expires_at) - now() < 10 * 864e5) {
      const fresh = await refresh({ ws, ig_id: c.ig_id, username: c.username, token: c.token }).catch(() => null);
      if (fresh) c.token = fresh;
    }
    return true;
  }

  /** A long-lived token refreshed before its 60 days run out; answers the new token, or false. */
  async function refresh(link) {
    const r = await getJson(
      `${GRAPH}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(link.token)}`,
    );
    if (!r.ok || !r.out || !r.out.access_token) return false;
    await deps.rpc('ig_link_put', {
      p_ws: link.ws,
      p_ig_id: link.ig_id,
      p_username: link.username,
      p_token: r.out.access_token,
      p_expires: new Date(now() + (Number(r.out.expires_in) || 60 * 864e2) * 1000).toISOString(),
    });
    return r.out.access_token;
  }

  return { verify, notice, callback, handle, posts, refresh, ready };
}
