// @ts-check
// Automations: a coach's own rules, worked out on the server so they run on time whether or not the coach
// has Ember open. This file is the logic and nothing else, so the server function, the app and the tests
// all use the same words and the same answers:
//
//   KINDS     the occasions a rule can wait for, each worked out only from what a coach may already see
//             (the copy the client's app shares, the check-ins and photos they sent, what the coach set)
//   ACTS      what a rule does when its occasion comes
//   SETS      ready-made sets of rules a coach switches on in one go and then edits
//   occasion  does a rule apply to one client now, and to which occasion (so it happens once for each)
//   plan      every rule against every client: what is new to do, and what may go now
//
// The rules that hold (owner's decision, 2 December 2026): a rule in the coach's own words may send by itself
// when the coach turns "Ask me first" off; anything Ember AI writes always waits for the coach to send. A
// rule never changes a client's diary: what it sets reaches them as something to see or an offer, exactly as
// if the coach had sent it by hand.

/** @typedef {'joined'|'quiet'|'due'|'late'|'answered'|'streak'|'progend'|'phaseend'|'nophoto'|'noweigh'|'logdrop'|'birthday'|'firstmeal'|'pb'} Kind */
/** @typedef {'msg'|'remind'|'photos'|'form'|'habit'|'item'|'draft'|'coach'} Act */

const two = (n) => String(n).padStart(2, "0");
const utc = (key) =>
  Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10));
const keyOf = (t) => {
  const d = new Date(t);
  return (
    d.getUTCFullYear() +
    "-" +
    two(d.getUTCMonth() + 1) +
    "-" +
    two(d.getUTCDate())
  );
};
/** a calendar day moved by some days */
export const plusDays = (key, n) => keyOf(utc(key) + n * 864e5);
/** whole days from one calendar day to another */
export const daysFrom = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
/** 0 for Monday to 6 for Sunday, as the app counts the days of a check-in */
export const wdOf = (key) => (new Date(utc(key)).getUTCDay() + 6) % 7;
/** the Monday of a day's week */
export const weekOf = (key) => plusDays(key, -wdOf(key));
const isDay = (v) => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v);
const dayOfTime = (v) =>
  typeof v === "string" && isDay(v.slice(0, 10)) ? v.slice(0, 10) : "";

/**
 * The calendar day and the hour where a person is. Ember's first users are in Ireland and the UK, so a time
 * zone that cannot be read falls back to Dublin's.
 * @param {number} now  milliseconds
 * @param {string | null} [tz]  empty until the client's app has saved one
 */
export function localNow(now, tz) {
  let parts;
  try {
    parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz || "Europe/Dublin",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(now));
  } catch (e) {
    return localNow(now, "Europe/Dublin");
  }
  const get = (t) => (parts.find((p) => p.type === t) || { value: "0" }).value;
  return {
    day: get("year") + "-" + get("month") + "-" + get("day"),
    hour: +get("hour") % 24,
  };
}

/**
 * Inside quiet hours: from `from` o'clock in the evening to `to` o'clock in the morning. Nothing automatic
 * goes out then; it waits until the morning.
 */
export function isQuiet(hour, from = 21, to = 8) {
  if (from === to) return false;
  return from > to ? hour >= from || hour < to : hour >= from && hour < to;
}

/** The streaks worth a word: the same marks the app's wins use, up to a hundred days. */
export const STREAK_MARKS = [7, 14, 30, 50, 100];

/**
 * The occasions. `n` says what the number in a rule means, if anything; `area` is the area a client must
 * share for the occasion to be seen at all (none: it rests on what every client sends, or on what the coach
 * set themselves).
 * @type {Record<Kind, { name: string, when: (n: number) => string, n: number, nIs?: string, area?: string }>}
 */
export const KINDS = {
  joined: {
    name: "A new client",
    when: (n) =>
      n
        ? n + " day" + (n === 1 ? "" : "s") + " after they join"
        : "The day they join",
    n: 0,
    nIs: "Days after they join",
  },
  quiet: {
    name: "Gone quiet",
    when: (n) => "Nothing from them for " + n + " days",
    n: 3,
    nIs: "Days with nothing from them",
  },
  due: {
    name: "Check-in tomorrow",
    when: () => "The day before their check-in is ready",
    n: 0,
  },
  late: {
    name: "Check-in not in",
    when: () => "Their check-in is two days late",
    n: 0,
  },
  answered: {
    name: "Check-in answered",
    when: () => "They send their check-in",
    n: 0,
  },
  streak: {
    name: "A streak",
    when: () => "They reach a streak of " + STREAK_MARKS.join(", ") + " days",
    n: 0,
  },
  progend: {
    name: "Programme ending",
    when: () => "Their programme is in its last week",
    n: 0,
    area: "training",
  },
  phaseend: {
    name: "Phase ending",
    when: () => "Their phase ends within a week",
    n: 0,
  },
  nophoto: {
    name: "No progress photos",
    when: (n) =>
      "No progress photo shared for " + n + " week" + (n === 1 ? "" : "s"),
    n: 4,
    nIs: "Weeks without a photo",
  },
  noweigh: {
    name: "No weigh-in",
    when: (n) => "No weigh-in for " + n + " days",
    n: 7,
    nIs: "Days without a weigh-in",
    area: "weight",
  },
  logdrop: {
    name: "Logging dropped",
    when: (n) => "Food logged on fewer than " + n + " of the last 7 days",
    n: 4,
    nIs: "Fewest days of the 7",
    area: "food",
  },
  // Cillian's feedback, 8 December 2026 (C13): the moments Trainerize marks, each from what the coach already sees
  birthday: {
    name: "Their birthday",
    when: () =>
      "On their birthday, from the date of birth in their consultation",
    n: 0,
  },
  firstmeal: {
    name: "First meal logged",
    when: () => "The first time they log food, in their first fortnight",
    n: 0,
    area: "food",
  },
  pb: {
    name: "A personal best",
    when: () => "They set a personal best in a session",
    n: 0,
    area: "training",
  },
};

/**
 * What a rule can do. `own` is true where the rule sends the coach's own words; Ember AI's drafts are never
 * the coach's own words, so they always wait for the coach (`ask` is forced on).
 * @type {Record<Act, { name: string, does: string, own: boolean, alwaysAsk?: boolean }>}
 */
export const ACTS = {
  msg: {
    name: "Send my message",
    does: "Sends your message in your conversation with them.",
    own: true,
  },
  remind: {
    name: "Remind them",
    does: "Puts your reminder at the top of their Today screen and in your conversation.",
    own: true,
  },
  photos: {
    name: "Ask for progress photos",
    does: "Asks them for progress photos. Nothing is shared until they choose a photo to share.",
    own: true,
  },
  form: {
    name: "Assign a form",
    does: "Gives them one of your forms to fill in.",
    own: true,
  },
  habit: {
    name: "Add a habit",
    does: "Adds a habit to the ones they tick off on Today.",
    own: true,
  },
  item: {
    name: "Send from your library",
    does: "Sends them a lesson, guide or anything else from your library.",
    own: true,
  },
  draft: {
    name: "Prepare a reply with Ember AI",
    does: "Ember AI writes a draft in your style. It waits for you: nothing Ember AI writes is sent by itself.",
    own: false,
    alwaysAsk: true,
  },
  coach: {
    name: "Remind me",
    does: "Puts your note in your own To do. Nothing goes to them.",
    own: true,
    alwaysAsk: true,
  },
};

/** The words a rule starts with, for each occasion; the coach changes them before saving. */
export const START_TEXT = {
  joined:
    "Welcome aboard, {name}. Have a look around today and log one thing. I will check in with you at the end of the week.",
  quiet:
    "Hi {name}, I have not seen anything from you for a few days. Everything all right? One meal logged today is enough to get going again.",
  due: "Your check-in is ready tomorrow, {name}. Have a think about how the week went and send it over when it opens.",
  late: "Hi {name}, your check-in has not come in yet this week. Send it over when you get a minute and I will go through it.",
  answered:
    "Thanks for your check-in, {name}. I will go through it properly and come back to you.",
  streak:
    "That is some streak, {name}. The consistency is what gets results. Keep it going.",
  progend:
    "You are in the last week of your programme, {name}. Tell me how it has felt and I will get the next one ready.",
  phaseend:
    "This phase finishes within the week, {name}. Let us look back at it together and agree what comes next.",
  nophoto:
    "Time for a fresh set of progress photos, {name}. Same spot, same light, first thing in the morning. They stay private until you choose to share them.",
  noweigh:
    "Hi {name}, could you jump on the scales in the morning? A weigh-in or two a week keeps the trend honest.",
  logdrop:
    "Hi {name}, logging has dipped a bit this week. Even a rough log of each meal helps us see what is working.",
  birthday:
    "Happy birthday, {name}. Enjoy the day, and enjoy the cake. We will pick it back up tomorrow.",
  firstmeal:
    "First meal logged, {name}. That is the habit that makes the rest work. Keep it going today.",
  pb: "A personal best, {name}. That is the work paying off. Well done.",
};

/** The words a "Remind me" rule starts with: a note to the coach, never sent to the client. */
export const COACH_TEXT = "Check in with {name} about how it is going.";

/**
 * Ready-made sets (step 4 of the plan). Every message is a starter for the coach to rewrite; the coach
 * switches a set on, then changes or removes any rule in it.
 * @type {Record<string, { name: string, about: string, rules: { kind: Kind, n?: number, act: Act, ask?: boolean, text?: string }[] }>}
 */
export const SETS = {
  start: {
    name: "First fortnight",
    about:
      "A welcome on day one, a nudge to send photos in the first week, and a word after their first check-in.",
    rules: [
      { kind: "joined", n: 0, act: "msg" },
      {
        kind: "joined",
        n: 3,
        act: "photos",
        text: "A first set of progress photos, {name}, so we have something to look back on. They stay private until you share them.",
      },
      { kind: "answered", act: "draft" },
    ],
  },
  week: {
    name: "Weekly rhythm",
    about:
      "A reminder the day before each check-in, a nudge when it is late, a reply prepared when it comes in, and photos every four weeks.",
    rules: [
      { kind: "due", act: "remind" },
      { kind: "late", act: "msg" },
      { kind: "answered", act: "draft" },
      { kind: "nophoto", n: 4, act: "photos" },
    ],
  },
  keep: {
    name: "Keep them going",
    about:
      "A word when they go quiet or logging dips, a well done at each streak, and a heads-up as a programme or phase ends.",
    rules: [
      { kind: "quiet", n: 3, act: "msg" },
      { kind: "logdrop", n: 4, act: "msg" },
      { kind: "streak", act: "msg" },
      { kind: "progend", act: "msg" },
      { kind: "phaseend", act: "msg" },
    ],
  },
  moments: {
    name: "Milestones",
    about:
      "A word on their birthday, after their first meal logged and at a personal best; a reminder to you to book a review call on day 28; and a review ask in week 8.",
    rules: [
      { kind: "birthday", act: "msg" },
      { kind: "firstmeal", act: "msg" },
      { kind: "pb", act: "msg" },
      {
        kind: "joined",
        n: 28,
        act: "coach",
        text: "Book {name}'s 28-day review call.",
      },
      {
        kind: "joined",
        n: 56,
        act: "msg",
        ask: true,
        text: "Eight weeks in, {name}. If you have been enjoying the coaching, a short Google review would mean a lot to me. Reply here and I will send you the link.",
      },
    ],
  },
};

/** The client's first name where the rule says {name}. */
export const fill = (text, name) =>
  String(text || "").replace(
    /\{name\}/gi,
    String(name || "")
      .trim()
      .split(/\s+/)[0] || "there",
  );

/** The phases a coach set, with their dates (the same sums as the app's phaseDates). */
function phaseDates(ph, fallbackStart) {
  let at = isDay(ph && ph.start) ? ph.start : fallbackStart;
  return ((ph && ph.list) || []).map((p) => {
    const from = at,
      to = plusDays(at, 7 * (Number(p.w) || 1) - 1);
    at = plusDays(to, 1);
    return { from, to };
  });
}

/**
 * What the server knows about one client, all of it something their coach may already see: st is the summary
 * the client's app shares (coach_status.data.st); wts their weigh-ins, only when they share weight; assign what
 * the coach set (coach_assign.data); cks the forms they sent; lastPhoto the day of the last photo they shared;
 * dob the date of birth they gave in their consultation (a question linked to it), else empty; today the
 * calendar day where they are.
 * @typedef {{
 *   link: { id: string, accepted_at?: string | null, status?: string, share?: any },
 *   st?: any,
 *   wts?: { d: string }[],
 *   assign?: any,
 *   cks?: { id: string, kind: string, week: string, created_at: string, feedback_at?: string | null }[],
 *   lastPhoto?: string,
 *   dob?: string,
 *   today: string
 * }} Ctx
 */

/**
 * Does a rule apply to one client today, and if so which occasion is it? The answer names the occasion, so
 * that each one is acted on once however often the server looks: '' when it does not apply.
 * @param {{ kind: Kind, n?: number, act?: string }} r
 * @param {Ctx} c
 */
export function occasion(r, c) {
  const st = c.st || {},
    a = c.assign || {},
    share = (c.link && c.link.share) || {},
    today = c.today,
    n = Number.isFinite(Number(r.n))
      ? Number(r.n)
      : KINDS[r.kind]
        ? KINDS[r.kind].n
        : 0;
  // on a break the coach set (coach_assign part brk, its first and last day), no rule acts on them; the coach's
  // own "Remind me" still comes, since it reaches only the coach (Clients round two, 08va-break.js)
  if (
    a.brk &&
    typeof a.brk.from === "string" &&
    typeof a.brk.to === "string" &&
    a.brk.from &&
    today >= a.brk.from &&
    today <= a.brk.to &&
    r.act !== "coach"
  )
    return "";
  const need = KINDS[r.kind] && KINDS[r.kind].area;
  if (need && !share[need]) return "";
  const since = dayOfTime(c.link && c.link.accepted_at);
  const checkins = (c.cks || []).filter((k) => k.kind === "checkin");
  const lastCk =
    checkins
      .map((k) => k.week)
      .sort()
      .pop() || "";
  const ck =
    a.checkin && a.checkin.form && (a.checkin.form.qs || []).length
      ? a.checkin
      : null;
  switch (r.kind) {
    case "joined": {
      if (!since) return "";
      const age = daysFrom(since, today);
      // a window of five days, so a rule that was down for a day or two still catches it, once
      return age >= n && age < n + 5 ? "j" + n : "";
    }
    case "quiet": {
      if (!isDay(st.upd) || !since) return "";
      if (daysFrom(st.upd, today) < (n || 3)) return "";
      // not before they have been a client for as long as the rule waits
      if (daysFrom(since, today) < (n || 3)) return "";
      return "q" + st.upd;
    }
    case "due": {
      if (!ck) return "";
      const tomorrow = plusDays(today, 1);
      if (wdOf(tomorrow) !== (Number(ck.wd) || 0)) return "";
      const wk = weekOf(tomorrow);
      if (lastCk && daysFrom(lastCk, wk) / 7 < (Number(ck.every) || 1))
        return "";
      return "d" + wk;
    }
    case "late": {
      if (!ck) return "";
      // a check-in that sends itself carries its own reminder, sent by the database's clock (coach_ck_tick):
      // this rule stands down for it, so the client is not reminded twice
      if (ck.auto && ck.auto.on && ck.late && ck.late.on) return "";
      const wk = weekOf(today);
      if (lastCk && daysFrom(lastCk, wk) / 7 < (Number(ck.every) || 1))
        return "";
      if (since && daysFrom(since, today) < 7) return ""; // their first check-in is not late in their first week
      return wdOf(today) > (Number(ck.wd) || 0) + 1 ? "w" + wk : "";
    }
    case "answered": {
      // a check-in sent in the last three days that the coach has not replied to yet
      const k = checkins
        .filter(
          (x) =>
            !x.feedback_at &&
            dayOfTime(x.created_at) &&
            daysFrom(dayOfTime(x.created_at), today) <= 3,
        )
        .sort((x, y) => (x.created_at < y.created_at ? 1 : -1))[0];
      return k ? "a" + k.id : "";
    }
    case "streak":
      return STREAK_MARKS.includes(Number(st.streak))
        ? "s" + st.streak + ":" + plusDays(today, -Number(st.streak))
        : "";
    case "progend":
      return st.progN && st.progWeeks && st.progWk >= st.progWeeks
        ? "p" + String(st.progN).slice(0, 40)
        : "";
    case "phaseend": {
      const ph = a.phases;
      if (!ph || !(ph.list || []).length) return "";
      const now = phaseDates(ph, weekOf(today)).find(
        (p) => today >= p.from && today <= p.to,
      );
      return now && now.to <= plusDays(today, 7) ? "e" + now.to : "";
    }
    case "nophoto": {
      const weeks = n || 4,
        from = isDay(c.lastPhoto) ? c.lastPhoto : since;
      if (!from) return "";
      const gap = daysFrom(from, today);
      if (gap < weeks * 7) return "";
      // asked again every so many weeks while none comes, never more often
      return "f" + from + ":" + Math.floor((gap - weeks * 7) / (weeks * 7));
    }
    case "noweigh": {
      const last = (c.wts || [])
        .map((w) => w && w.d)
        .filter(isDay)
        .sort()
        .pop();
      const from = last || since;
      if (!from) return "";
      const gap = daysFrom(from, today),
        days = n || 7;
      return gap >= days
        ? "k" + from + ":" + Math.floor((gap - days) / days)
        : "";
    }
    case "logdrop": {
      if (st.logged7 == null || !since || daysFrom(since, today) < 7) return "";
      return Number(st.logged7) < (n || 4) ? "l" + weekOf(today) : "";
    }
    case "birthday": {
      if (!isDay(c.dob)) return "";
      const md = c.dob.slice(5),
        y = +today.slice(0, 4),
        leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
      // a 29 February birthday is kept on the 28th in other years
      const on = md === "02-29" && !leap ? "02-28" : md;
      return today.slice(5) === on ? "b" + y : "";
    }
    case "firstmeal": {
      // once: food logged within their first fortnight with the coach (the summary counts the last 7 days)
      if (!since || !(Number(st.logged7) > 0)) return "";
      const age = daysFrom(since, today);
      return age >= 0 && age < 14 ? "m1" : "";
    }
    case "pb": {
      // a session with a personal best in the last two days, once for each such day
      if (!isDay(st.prD) || !(Number(st.prN) > 0)) return "";
      const ago = daysFrom(st.prD, today);
      if (since && st.prD < since) return "";
      return ago >= 0 && ago <= 2 ? "r" + st.prD : "";
    }
  }
  return "";
}

/**
 * Every rule of one coach against every one of their clients. done holds "rule:link:occasion" for what was
 * already acted on or waits; paused is the coach pausing every rule; off the links rules are turned off for.
 * @param {{
 *   rules: { id: string, kind: Kind, n?: number, act: Act, body?: string, arg?: any, enabled: boolean, ask: boolean }[],
 *   clients: (Ctx & { name: string })[],
 *   done: Set<string>,
 *   paused?: boolean,
 *   off?: string[]
 * }} p
 * @returns {{ rule_id: string, link_id: string, occ: string, act: Act, kind: Kind, body: string, state: 'pending' | 'queued' | 'drafting' }[]}
 */
export function plan(p) {
  if (p.paused) return [];
  const off = new Set(p.off || []),
    out = [];
  for (const r of p.rules) {
    if (!r.enabled || !KINDS[r.kind] || !ACTS[r.act]) continue;
    for (const c of p.clients) {
      if (!c.link || off.has(c.link.id) || c.link.status !== "active") continue;
      const occ = occasion(r, c);
      if (!occ || p.done.has(r.id + ":" + c.link.id + ":" + occ)) continue;
      const ai = r.act === "draft";
      out.push({
        rule_id: r.id,
        link_id: c.link.id,
        occ,
        act: r.act,
        kind: r.kind,
        body: ai
          ? ""
          : fill(
              r.body || (r.act === "coach" ? COACH_TEXT : START_TEXT[r.kind]),
              c.name,
            ).slice(0, 1200),
        // Ember AI's words always wait for the coach; the coach's own may go by themselves if they said so
        state: ai
          ? "drafting"
          : r.ask || ACTS[r.act].alwaysAsk
            ? "pending"
            : "queued",
      });
    }
  }
  return out;
}

/** What the record of a rule says it did, in the coach's words. */
export const RUN_WORDS = {
  pending: "Waiting for you",
  drafting: "Ember AI is writing",
  queued: "Going out after quiet hours",
  sent: "Sent",
  skipped: "Skipped",
  edited: "Opened to change",
  muted: "Not sent: they muted automatic messages",
  failed: "Could not be sent",
  gone: "No longer applied",
};
