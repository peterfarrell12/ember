// @ts-check
// Ember Call: the rules, so they can be tested on their own. The engine and the screen are in callui.js, the
// app's buttons and the end of a call in 08vz-callroom.js, the page a lead opens in src/call-page.js, the
// database's side in supabase/migrations/20270505100000_ember_calls.sql and the server function in
// supabase/functions/call. docs/EMBER_CALL.md says why it is built this way.
//
// The rules that must hold: the picture and sound go straight between the two browsers and are never kept;
// the words are written down only while both sides have said yes in the current words (CALL_REC_V), each on
// their own screen, and either can take it back; only the coach's browser records, the sound is written down
// once and not kept; the words go to Ember AI only on the coach's press, and are kept only if the coach ticks
// Keep. The words here are drafts for the owner to check: change the consent words, change the version (and
// ember_call_rec_v() in the database with it).

export const CALL_REC_V = 'call-rec-1';

/** Every sentence on the call's screens. */
export const CALL_WORDS = {
  recAsk: 'Write down the words of this call?',
  recWhat:
    'Only if you both agree. The sound is written down by a service in the EU and then deleted. Your coach reads the words and keeps them only if they choose to. The picture is never recorded. Either of you can stop it at any time.',
  recWhatHost:
    'Only if you both agree. The sound is written down by a service in the EU and then deleted. You read the words after the call and keep them only if you tick Keep. The picture is never recorded. Either of you can stop it at any time.',
  recYes: 'I agree',
  recNo: 'Stop',
  recOn: 'The words of this call are being written down',
  recOff: 'Not being written down',
  recWait: 'Waiting for the other side to agree',
  recClosed: 'Writing down the words of a call is not open yet.',
  noCam:
    'Ember could not use your camera or microphone. Check that this browser is allowed to use them, then try again.',
  waiting: name => `Waiting for ${name} to join`,
  joined: name => `${name} is here`,
  lost: name => `Lost ${name}. Trying again`,
  left: name => `${name} left the call`,
  ended: 'The call has ended',
  thanks: 'Thank you. You can close this page.',
  privacy:
    'The call goes straight between your device and theirs. Ember never records the picture, and the sound only if you both agree to the words being written down.',
};

/** Why a call could not open, in words. */
export const CALL_WHY = {
  too_early: 'The call opens half an hour before it starts.',
  over: 'This call is over.',
  cancelled: 'This call was cancelled.',
  not_active: 'This call is not open: the coaching is paused or ended.',
  off: 'This page is not open at the moment.',
  not_found: 'This link does not open a call.',
  ended: 'The call has ended.',
};
export const callWhy = code => {
  const k = Object.keys(CALL_WHY).find(x => x === code || String(code || '').includes(x));
  return k ? CALL_WHY[k] : 'The call could not be reached. Check your connection and try again.';
};

/**
 * Where a call stands for its join button: 'early' (more than half an hour before), 'open', or 'over' (an hour
 * after it was due to end). The database holds to the same window.
 * @param {string} at when it starts
 * @param {number} mins
 * @param {number} [now]
 */
export function callOpenAt(at, mins, now = Date.now()) {
  const s = Date.parse(at);
  if (!isFinite(s)) return 'over';
  if (now < s - 30 * 60000) return 'early';
  if (now > s + ((+mins || 30) + 60) * 60000) return 'over';
  return 'open';
}

/** A join button is shown from an hour before the call until it is over. */
export const callShowJoin = (at, mins, now = Date.now()) =>
  callOpenAt(at, mins, now) === 'open' || (callOpenAt(at, mins, now) === 'early' && Date.parse(at) - now < 3600e3);

/**
 * The network addresses a browser may be given, cleaned: stun:, turn: and turns: only.
 * @param {any} list
 * @returns {{ urls: string[], username?: string, credential?: string }[]}
 */
export function iceClean(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map(s => {
      const urls = (Array.isArray(s && s.urls) ? s.urls : [s && s.urls])
        .filter(u => typeof u === 'string' && /^(stun|turns?):[\w.\-:?=&]{3,120}$/.test(u))
        .slice(0, 8);
      if (!urls.length) return null;
      const o = /** @type {{ urls: string[], username?: string, credential?: string }} */ ({ urls });
      if (typeof s.username === 'string' && s.username.length <= 200) o.username = s.username;
      if (typeof s.credential === 'string' && s.credential.length <= 200) o.credential = s.credential;
      return o;
    })
    .filter(Boolean)
    .slice(0, 4);
}
/** Cloudflare's own STUN, which needs no key: enough for most calls, though not behind every network. */
export const ICE_FREE = [{ urls: ['stun:stun.cloudflare.com:3478'] }];

/**
 * The words of a call as one conversation. Each piece of recording is one side's sound (`a` the coach's own
 * microphone, `b` the other side's), with the moment it started (ms) and what the writing-down service heard
 * in it (seconds from that piece's start). Runs by the same speaker are joined.
 * @param {{ who: 'a' | 'b', at: number, u: { start: number, end?: number, transcript: string }[] }[]} segs
 * @param {{ a: string, b: string }} names
 * @returns {{ who: string, s: number, t: string }[]}
 */
export function callLines(segs, names) {
  const list = (Array.isArray(segs) ? segs : []).filter(g => g && (g.who === 'a' || g.who === 'b'));
  if (!list.length) return [];
  const t0 = Math.min(...list.map(g => +g.at || 0));
  const all = list
    .flatMap(g =>
      (Array.isArray(g.u) ? g.u : [])
        .filter(u => u && typeof u.transcript === 'string' && u.transcript.trim())
        .map(u => ({
          who: names[g.who] || (g.who === 'a' ? 'You' : 'Them'),
          s: Math.max(0, (+u.start || 0) + ((+g.at || 0) - t0) / 1000),
          t: u.transcript.trim().slice(0, 4000),
        })),
    )
    .sort((x, y) => x.s - y.s);
  const out = [];
  for (const l of all) {
    const last = out[out.length - 1];
    if (last && last.who === l.who && l.s - last.s < 90) last.t = (last.t + ' ' + l.t).slice(0, 4000);
    else out.push({ ...l });
  }
  return out;
}

const clock = s => {
  const m = Math.floor(s / 60),
    x = Math.floor(s % 60);
  return m + ':' + String(x).padStart(2, '0');
};
/** The conversation as plain text, a line a turn, with where it was in the call. */
export const callText = lines => lines.map(l => `[${clock(l.s)}] ${l.who}: ${l.t}`).join('\n');

/** How long a call has run, as the screen shows it. */
export const callClock = ms => clock(Math.max(0, ms) / 1000);

/**
 * What the screen says about the words, from the two yeses and whether writing down is open at all.
 * @param {{ h?: boolean, g?: boolean }} rec
 * @param {'h' | 'g'} side
 * @param {boolean} open
 */
export function recState(rec, side, open) {
  if (!open) return { k: 'closed', words: CALL_WORDS.recClosed };
  const mine = !!(rec && rec[side]),
    theirs = !!(rec && rec[side === 'h' ? 'g' : 'h']);
  if (mine && theirs) return { k: 'on', words: CALL_WORDS.recOn };
  if (mine) return { k: 'mine', words: CALL_WORDS.recWait };
  if (theirs) return { k: 'theirs', words: 'They agreed. The words are written down only if you agree too.' };
  return { k: 'off', words: CALL_WORDS.recOff };
}

/** The longest a recording is kept going: an hour and a half, after which it stops and says so. */
export const REC_MAX_MS = 90 * 60000;
