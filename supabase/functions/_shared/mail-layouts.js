// What each kind of email says. A new kind is a row in email_kind_list in the database and a layout here.
//
// Two rules hold for every layout:
//   - an `account` kind is fixed words that take names, a link and a time only. Never a weight, a food, a
//     training figure, a check-in answer or anything about health or a cycle, whatever `vars` holds
//   - a `coach` kind is the coach's own words, and the server adds the footer: who it is from, their
//     business name and contact address, why the person is getting it, and the unsubscribe link. A layout
//     cannot leave the footer out, because `render` adds it
//
// The sentences here were drafted for the owner and a solicitor to check.

import { campaignMail } from "./campaign.js";

export const esc = (s) =>
  String(s == null ? "" : s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
/** one line, no markup, not too long: a name or a subject */
export const line = (s, max = 80) =>
  String(s == null ? "" : s)
    .replace(/[\u0000-\u001f\u007f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

const P = 'style="margin:0 0 12px;font-size:15px;line-height:1.5"';
const SMALL = 'style="margin:0;font-size:12px;line-height:1.5;color:#55635b"';
const button = (href, label) =>
  `<p style="margin:8px 0 20px"><a href="${esc(href)}" style="display:inline-block;background:#c2410c;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:12px">${esc(label)}</a></p>`;
/** the page every email sits in: a heading, a white card, a quiet foot */
function frame(head, card, foot) {
  return `<!doctype html><html><body style="margin:0;background:#f4f1ea;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#17231d"><div style="max-width:480px;margin:0 auto;padding:32px 20px"><div style="font-weight:700;font-size:18px;margin-bottom:24px">${esc(head)}</div><div style="background:#ffffff;border-radius:16px;padding:24px">${card}</div><div style="margin:20px 4px 0">${foot}</div></div></body></html>`;
}
const EMBER_FOOT = "Ember Train · hello@embertrain.com";

/** a coach's words as paragraphs: escaped, a blank line starts a new one, an https address becomes a link */
export function bodyHtml(text) {
  return String(text || "")
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 60)
    .map(
      (p) =>
        `<p ${P}>${esc(p)
          .replace(/\n/g, "<br>")
          .replace(
            /https:\/\/[^\s<]+[^\s<.,;:!?)]/g,
            (u) => `<a href="${u}" style="color:#c2410c">${u}</a>`,
          )}</p>`,
    )
    .join("");
}

/** the foot of every coach-stream email */
export function coachFoot(c) {
  const biz = line(c.sender.biz || c.sender.from_name, 80),
    where = line(c.sender.addr, 200),
    why = c.test
      ? "This is a test you sent to yourself from Ember Train."
      : `You are getting this because you asked for email from ${biz}.`,
    out = c.unsubUrl ? "Unsubscribe" : "";
  return {
    text: [
      why,
      [biz, where].filter(Boolean).join(", "),
      out ? `${out}: ${c.unsubUrl}` : "",
      "Sent with Ember Train",
    ]
      .filter(Boolean)
      .join("\n"),
    html: `<p ${SMALL}>${esc(why)}<br>${esc([biz, where].filter(Boolean).join(", "))}${out ? `<br><a href="${esc(c.unsubUrl)}" style="color:#55635b">${out}</a>` : ""}<br>Sent with Ember Train</p>`,
  };
}

function coachWords(v, c) {
  const subject =
    line(v.subject, 120) || `News from ${line(c.sender.from_name, 60)}`;
  const body = String(v.body || "").slice(0, 20000),
    // a broadcast's copy (coach_cast_deliver) says where the conversation is: the app, never a page of the coach's
    app = v.app && c.appUrl ? `${c.appUrl}/` : "";
  return {
    subject,
    head: line(c.sender.biz || c.sender.from_name, 80),
    text: body.trim() + (app ? `\n\nReply in Ember: ${app}` : ""),
    card: bodyHtml(body) + (app ? button(app, "Open Ember") : ""),
  };
}

/**
 * A campaign: its words are not in the queue's row (that names the campaign and the person's first name
 * only); the mail function reads them once a run and hands them over as `c.body`. Without them there is
 * nothing to send.
 */
function campaign(v, c) {
  if (!v.c) return coachWords(v, c);
  if (!c.body) return null;
  return campaignMail(c.body, line(v.first, 40), { siteUrl: c.siteUrl, picBase: c.picBase, head: line(c.sender.biz || c.sender.from_name, 80) });
}

/** who a Sales email greets and who it is from */
function salesHello(v) {
  const first = line(v.first, 40).split(" ")[0],
    coach = line(v.coach, 60) || "your coach";
  return { coach, hello: first ? `Hi ${first},` : "Hello," };
}
/**
 * An email to a coach's client about their own coaching. It says who it is from and what is waiting, and gives one
 * link into the app. It never holds a figure, an answer or a word of a message: nothing else in `vars` is read.
 */
function clientNote(v, c, o) {
  const m = salesHello(v),
    link = c.appUrl ? `${c.appUrl}/` : "",
    what = o.what(m),
    after = `You are getting this because ${m.coach} coaches you on Ember. To stop these emails, open Ember, then Settings, Your coach.`;
  return {
    subject: o.subject(m),
    text: [m.hello, what, link, after, EMBER_FOOT].filter(Boolean).join("\n\n"),
    html: frame(m.coach, `<p ${P}>${esc(m.hello)}</p><p ${P}>${esc(what)}</p>${link ? button(link, o.go) : ""}<p ${SMALL}>${esc(after)}</p>`, `<p ${SMALL}>Sent for ${esc(m.coach)} by ${EMBER_FOOT}</p>`),
  };
}
/**
 * An email about one sales call. It says the call's name, when it is in the person's own time zone, how long,
 * where, and gives the one link that moves or cancels it. Nothing else in `vars` is read.
 */
function salesCall(v, c, o) {
  const key = String(v.key || "");
  if (!/^[0-9a-f]{36}$/.test(key) || !line(v.when, 60)) return null;
  const h = salesHello(v),
    tz = line(v.tz, 40),
    mins = Math.round(Number(v.mins)) || 0,
    m = { ...h, n: line(v.n, 60) || "call", when: line(v.when, 60) + (tz ? ` (${tz} time)` : "") },
    join = /^https:\/\/[^\s<>"']{4,300}$/.test(String(v.join || "")) ? String(v.join) : "",
    where = line(v.where, 120),
    link = `${c.appUrl}/lead.html?c=${key}`,
    facts = o.off
      ? []
      : [mins ? `It takes about ${mins} minutes.` : "", where ? `Where: ${where}` : "", join ? `Join here: ${join}` : ""].filter(Boolean),
    what = o.what(m),
    change = o.off ? "" : "If the time no longer suits, you can move or cancel the call with the button below.",
    after = `You are getting this because a call was booked for you with ${m.coach}. If that was not you, ignore this email.`;
  return {
    subject: o.subject(m),
    text: [m.hello, what, ...facts, change, o.off ? "" : link, after, EMBER_FOOT].filter(Boolean).join("\n\n"),
    html: frame(
      m.coach,
      `<p ${P}>${esc(m.hello)}</p><p ${P}>${esc(what)}</p>${facts.map((f) => `<p ${P}>${esc(f)}</p>`).join("")}${o.off ? "" : `<p ${P}>${esc(change)}</p>${button(link, "Move or cancel")}`}<p ${SMALL}>${esc(after)}</p>`,
      `<p ${SMALL}>Sent for ${esc(m.coach)} by ${EMBER_FOOT}</p>`,
    ),
  };
}

export const LAYOUTS = {
  // ---- account: fixed words ----
  reply_confirm(v, c) {
    const link = `${c.appUrl}/email.html?c=${encodeURIComponent(String(v.code || ""))}`,
      name = line(v.name, 60),
      hello = name ? `Hi ${name.split(" ")[0]},` : "Hello,",
      what =
        "Confirm that replies to the emails you send from Ember Train should come to this address.",
      after =
        "The link works for one day. If you did not ask for this, ignore this email and nothing changes.";
    return {
      subject: "Confirm your reply address",
      text: [hello, what, link, after, EMBER_FOOT].join("\n\n"),
      html: frame(
        "Ember Train",
        `<p ${P}>${esc(hello)}</p><p ${P}>${esc(what)}</p>${button(link, "Confirm this address")}<p ${SMALL}>${esc(after)}</p>`,
        `<p ${SMALL}>${EMBER_FOOT}</p>`,
      ),
    };
  },
  // a free download asked for on a coach's page (build thread 38): the link to it, which lasts seven days
  magnet(v) {
    const link = String(v.link || ""),
      ok = /^https:\/\/embertrain\.com\/_d\/[0-9a-f]{36}$/.test(link),
      first = line(v.first, 40),
      coach = line(v.coach, 60) || "your coach",
      title = line(v.title, 80) || "your download",
      hello = first ? `Hi ${first.split(" ")[0]},` : "Hello,",
      what = `Here is ${title}, from ${coach}.`,
      after = `The link works for seven days. You asked for it on ${coach}'s page at embertrain.com; if you did not, ignore this email.`;
    if (!ok) return null;
    return {
      subject: title,
      text: [hello, what, link, after, EMBER_FOOT].join("\n\n"),
      html: frame(coach, `<p ${P}>${esc(hello)}</p><p ${P}>${esc(what)}</p>${button(link, "Download it")}<p ${SMALL}>${esc(after)}</p>`, `<p ${SMALL}>${EMBER_FOOT}</p>`),
    };
  },
  // a marketing box ticked on a form: nothing counts until this one button is pressed
  news_confirm(v, c) {
    const link = `${c.appUrl}/email.html?n=${encodeURIComponent(String(v.n || ""))}`,
      coach = line(v.coach, 80) || "your coach",
      first = line(v.first, 40),
      hello = first ? `Hi ${first},` : "Hello,",
      what = `You ticked the box to get news and offers by email from ${coach}. Press the button to confirm, and they can email you.`,
      after = "If you did not ask for this, ignore this email: you will not be added and you will hear nothing more. You can unsubscribe at any time from the foot of any email they send.";
    return {
      subject: `Confirm you want email from ${coach}`,
      text: [hello, what, link, after, EMBER_FOOT].join("\n\n"),
      html: frame(coach, `<p ${P}>${esc(hello)}</p><p ${P}>${esc(what)}</p>${button(link, "Yes, email me")}<p ${SMALL}>${esc(after)}</p>`, `<p ${SMALL}>Sent for ${esc(coach)} by ${EMBER_FOOT}</p>`),
    };
  },
  // ---- Sales: a lead's own enquiry and booking (fixed words; a name, a time, where, and one link) ----
  enquiry(v) {
    const m = salesHello(v),
      link = String(v.link || ""),
      ok = /^https:\/\/embertrain\.com\/[a-z0-9-]{1,60}$/.test(link),
      what = `Thanks for getting in touch. ${m.coach} has your message and will come back to you.`,
      after = `You are getting this because you asked ${m.coach} about coaching. If that was not you, ignore this email.`;
    return {
      subject: `${m.coach} has your message`,
      text: [m.hello, what, ok ? link : "", after, EMBER_FOOT].filter(Boolean).join("\n\n"),
      html: frame(m.coach, `<p ${P}>${esc(m.hello)}</p><p ${P}>${esc(what)}</p>${ok ? button(link, `See ${m.coach}'s page`) : ""}<p ${SMALL}>${esc(after)}</p>`, `<p ${SMALL}>Sent for ${esc(m.coach)} by ${EMBER_FOOT}</p>`),
    };
  },
  call_booked(v, c) {
    return salesCall(v, c, {
      subject: (m) => `Your call with ${m.coach} is booked`,
      what: (m) => `Your ${m.n} with ${m.coach} is booked for ${m.when}.`,
    });
  },
  call_reminder(v, c) {
    const soon = v.lead === "hour";
    return salesCall(v, c, {
      subject: (m) => (soon ? `Your call with ${m.coach} is in an hour` : `Your call with ${m.coach} is tomorrow`),
      what: (m) => `A reminder that your ${m.n} with ${m.coach} is on ${m.when}.`,
    });
  },
  call_moved(v, c) {
    return salesCall(v, c, {
      subject: (m) => `Your call with ${m.coach} has moved`,
      what: (m) => `Your ${m.n} with ${m.coach} has moved. It is now on ${m.when}.`,
    });
  },
  call_cancelled(v, c) {
    return salesCall(v, c, {
      off: true,
      subject: (m) => `Your call with ${m.coach} is cancelled`,
      what: (m) => `Your ${m.n} with ${m.coach} on ${m.when} has been cancelled. Nothing more is needed from you.`,
    });
  },
  // ---- Clients: a client's own coaching (fixed words; two names and a way into the app, nothing else) ----
  checkin_ready(v, c) {
    return clientNote(v, c, {
      subject: (m) => `Your check-in for ${m.coach} is ready`,
      what: (m) => `Your check-in for ${m.coach} is ready to fill in. It takes a few minutes.`,
      go: "Open your check-in",
    });
  },
  coach_replied(v, c) {
    return clientNote(v, c, {
      subject: (m) => `${m.coach} replied to your check-in`,
      what: (m) => `${m.coach} has replied to your check-in. The reply is waiting for you in Ember.`,
      go: "Read the reply",
    });
  },
  msg_waiting(v, c) {
    return clientNote(v, c, {
      subject: (m) => `A message from ${m.coach} is waiting`,
      what: (m) => `${m.coach} sent you a message in Ember and it has not been read yet.`,
      go: "Open your messages",
    });
  },
  // ---- coach: the coach's words, the server's footer ----
  sender_test(v, c) {
    // a test of one campaign: that campaign, as a person with no first name would get it
    if (v.c) {
      const m = campaign(v, c);
      return m ? { ...m, subject: "Test: " + m.subject } : null;
    }
    const says = [
      "This is your test email from Ember Train.",
      "It was sent the way your emails to clients and leads will be: from the name and address above, with replies coming to the address you confirmed, and with your business name and contact address at the foot.",
      "An email to anyone else also carries an unsubscribe link, which a test to yourself does not need.",
    ];
    return {
      subject: "Your test email from Ember Train",
      head: line(c.sender.biz || c.sender.from_name, 80),
      text: says.join("\n\n"),
      card: says.map((s) => `<p ${P}>${esc(s)}</p>`).join(""),
    };
  },
  coach_news: coachWords,
  campaign,
  // an email of a follow-up set is a campaign by another clock: the same words, laid out the same way
  sequence: campaign,
};

/**
 * One email, ready to send.
 * @param {string} kind
 * @param {string} stream 'account' or 'coach'
 * @param {Record<string, unknown>} vars
 * @param {{ appUrl: string, sender: any, unsubUrl?: string, body?: any, siteUrl?: string, picBase?: string }} ctx
 * @returns {{ subject: string, text: string, html: string, fromName?: string } | null} null for a kind with no layout
 */
export function render(kind, stream, vars, ctx) {
  const make = Object.prototype.hasOwnProperty.call(LAYOUTS, kind)
    ? LAYOUTS[kind]
    : null;
  if (!make) return null;
  const c = { ...ctx, sender: ctx.sender || {} },
    m = make(vars && typeof vars === "object" ? vars : {}, c);
  if (!m || !m.subject) return null;
  if (stream !== "coach")
    return {
      subject: line(m.subject, 150),
      text: m.text,
      html: m.html,
      fromName: m.fromName,
    };
  const foot = coachFoot({ ...c, test: kind === "sender_test" });
  return {
    subject: line(m.subject, 150),
    text: [m.text, "--", foot.text].join("\n\n"),
    html: frame(m.head || "", m.card || "", foot.html),
  };
}
