// What each tool sends, read into one plain account of it (the shape coach_connect_take asks for). Pure: no network,
// no database. Every shape here was read in the maker's own pages on 22 December 2026; the address is beside each. A field
// a tool did not send is left empty and never filled in.
//   Calendly   https://calendly.com/help/webhooks-overview
//   Cal.com    https://cal.com/help/webhooks.md
//   Tally      https://tally.so/help/webhooks
//   Typeform   https://help.typeform.com/hc/en-us/articles/360029573471-Webhooks
//   Jotform    https://www.jotform.com/help/245-how-to-setup-a-webhook-with-jotform
//   HighLevel  https://help.gohighlevel.com/support/solutions/articles/155000003299-workflow-action-webhook
//   ManyChat   https://help.manychat.com/en/articles/17742126-dev-tools-external-request
//   Google Forms has none of its own: Ember gives the coach a short script that sends { ember: "google-form" }

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v, n = 400) =>
  (typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? String(v) : "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n);
const EMAIL = /^[^@\s<>",;:()\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
const key = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** "Aoife Byrne" as a first and a last name. */
export function splitName(name) {
  const p = str(name, 90).split(" ").filter(Boolean);
  return { first: (p[0] || "").slice(0, 40), last: p.slice(1).join(" ").slice(0, 40) };
}
/** An Instagram name from "@name", "name" or a link to the profile; '' for a sentence. */
export function igName(v) {
  const s = str(v, 120)
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
    .replace(/[/?].*$/, "")
    .replace(/^@/, "");
  return /^[A-Za-z0-9_.]{2,30}$/.test(s) ? s : "";
}

// what a question asks for, by its words: only the plain ones, so "What is your partner's name?" stays an answer
const Q_FIRST = /^(your |what('?s| is) your )?(first|given)[ _-]*name\??\*?$/i;
const Q_LAST = /^(your |what('?s| is) your )?(last|family|sur)[ _-]*name\??\*?$/i;
const Q_NAME = /^(your |what('?s| is) your )?(full[ _-]*)?name\??\*?$/i;
const Q_PHONE = /\b(phone|mobile|whats ?app|telephone|contact number|cell)\b/i;
const Q_IG = /\b(instagram|insta|ig)\b/i;
const Q_EMAIL = /\be-?mail\b/i;

/**
 * A person from a form's questions and answers: a name, an email, a phone and an Instagram name are taken by what the
 * question asks; everything else stays a question with its answer.
 * @param {Array<{ q: string, a: string, t?: string }>} list t: 'email' or 'phone' where the tool says so itself
 */
export function fromAnswers(list) {
  const out = { first: "", last: "", email: "", phone: "", ig: "", answers: [] };
  for (const x of Array.isArray(list) ? list : []) {
    const q = str(x && x.q, 600),
      a = str(x && x.a);
    if (!a) continue;
    const t = x.t || "";
    if (!out.email && EMAIL.test(a) && (t === "email" || Q_EMAIL.test(q) || !q)) out.email = a;
    else if (!out.phone && /\d{6,}/.test(a.replace(/\D/g, "")) && a.length < 26 && (t === "phone" || Q_PHONE.test(q)))
      out.phone = a;
    else if (!out.first && Q_FIRST.test(q)) out.first = a.slice(0, 40);
    else if (!out.last && Q_LAST.test(q)) out.last = a.slice(0, 40);
    else if (!out.first && Q_NAME.test(q)) {
      const n = splitName(a);
      out.first = n.first;
      out.last = out.last || n.last;
    } else if (!out.ig && Q_IG.test(q) && igName(a) && !/hear|find|found/i.test(q)) out.ig = igName(a);
    else if (q) out.answers.push({ q, a, ...(x.h ? { h: str(x.h, 2000) } : {}) });
  }
  return out;
}

const minsOf = (a, b) => {
  const m = Math.round((Date.parse(b) - Date.parse(a)) / 60000);
  return Number.isFinite(m) && m > 0 ? m : 30;
};
const https = (v) => (/^https:\/\/[^\s<>"]{4,250}$/.test(str(v, 260)) ? str(v, 260) : "");

/** An invitee of Calendly's, with its event, as a booking (also used for the bookings read with a token). */
export function calendlyBooking(inv, ev = inv && inv.scheduled_event) {
  const n = splitName(inv.name),
    // the invitee's own answers, each { question, answer }
    qa = (Array.isArray(inv.questions_and_answers) ? inv.questions_and_answers : []).map((x) => ({
      q: x && x.question,
      a: x && x.answer,
    })),
    got = fromAnswers(qa),
    loc = isObj(ev && ev.location) ? ev.location : {};
  return {
    k: "booking",
    first: str(inv.first_name, 40) || n.first,
    last: str(inv.last_name, 40) || (inv.first_name ? "" : n.last),
    email: str(inv.email, 120),
    phone: got.phone || str(inv.text_reminder_number, 24),
    ig: got.ig,
    tz: str(inv.timezone, 40),
    answers: got.answers,
    ext: str(inv.uri, 200),
    was: str(inv.old_invitee, 200),
    at: str(ev && ev.start_time, 40),
    tool: "calendly",
    mins: minsOf(ev && ev.start_time, ev && ev.end_time),
    name: str(ev && ev.name, 60),
    link: https(loc.join_url),
  };
}
function calendly(b) {
  const p = b.payload;
  if (b.event === "invitee.canceled") {
    // moved, not called off: the new booking that follows says where to
    if (p.rescheduled === true) return { k: "skip" };
    return { k: "cancel", ext: str(p.uri, 200), why: str(p.cancellation && p.cancellation.reason, 120) };
  }
  return b.event === "invitee.created" ? calendlyBooking(p) : { k: "skip" };
}

function calcom(b) {
  const p = isObj(b.payload) ? b.payload : {},
    uid = str(p.uid, 180);
  if (b.triggerEvent === "PING") return { k: "test" };
  if (b.triggerEvent === "BOOKING_CANCELLED")
    return { k: "cancel", ext: uid && "cal:" + uid, why: str(p.cancellationReason, 120) };
  if (b.triggerEvent !== "BOOKING_CREATED" && b.triggerEvent !== "BOOKING_RESCHEDULED") return { k: "skip" };
  const who = (Array.isArray(p.attendees) ? p.attendees : [])[0] || {},
    n = splitName(isObj(who.name) ? [who.name.firstName, who.name.lastName].filter(Boolean).join(" ") : who.name),
    res = isObj(p.responses) ? p.responses : {},
    // a response is { label, value }, or the value itself; the ones that are Cal.com's own are not answers
    got = fromAnswers(
      Object.entries(res)
        .filter(([k]) => !["name", "email", "guests", "location", "rescheduleReason", "title"].includes(k))
        .map(([k, v]) => ({
          q: isObj(v) && v.label ? v.label : k,
          a: isObj(v) ? (Array.isArray(v.value) ? v.value.join(", ") : v.value) : v,
        })),
    );
  return {
    k: "booking",
    first: n.first,
    last: n.last,
    email: str(who.email, 120),
    phone: got.phone || str(who.phoneNumber, 24),
    ig: got.ig,
    tz: str(who.timeZone, 40),
    answers: got.answers,
    ext: uid && "cal:" + uid,
    was: p.rescheduleUid ? "cal:" + str(p.rescheduleUid, 180) : "",
    at: str(p.startTime, 40),
    tool: "calcom",
    mins: minsOf(p.startTime, p.endTime),
    name: str(p.eventTitle || p.type || p.title, 60),
    link: https(isObj(p.metadata) ? p.metadata.videoCallUrl : "") || https(p.location),
  };
}

function tally(b) {
  const d = isObj(b.data) ? b.data : {};
  const list = (Array.isArray(d.fields) ? d.fields : []).filter(isObj).map((f) => {
    let v = f && f.value;
    const opts = Array.isArray(f && f.options) ? f.options : [];
    if (opts.length && v != null) {
      // a choice comes as its id, or a list of them, with the words beside it
      v = (Array.isArray(v) ? v : [v])
        .map((id) => (opts.find((o) => o && o.id === id) || {}).text || "")
        .filter(Boolean)
        .join(", ");
    }
    // "Goals (Lose fat)": Tally repeats each tick of a list as a true or false of its own
    if (typeof v === "boolean" && /^CHECKBOXES$/.test(f.type)) v = "";
    return {
      q: f && f.label,
      a: Array.isArray(v) ? v.filter((y) => typeof y !== "object").join(", ") : v,
      t: f.type === "INPUT_EMAIL" ? "email" : f.type === "INPUT_PHONE_NUMBER" ? "phone" : "",
    };
  });
  return { k: "lead", ...fromAnswers(list), id: str(d.responseId || b.eventId, 120), note: str(d.formName, 120) };
}

function typeform(b) {
  const r = b.form_response,
    titles = new Map(
      ((isObj(r.definition) && Array.isArray(r.definition.fields) && r.definition.fields) || []).filter(isObj).map((f) => [f.id, f.title]),
    );
  const list = (Array.isArray(r.answers) ? r.answers : []).filter(isObj).map((a) => {
    const v = a[a.type];
    return {
      q: titles.get(a.field && a.field.id) || "",
      a:
        a.type === "choice"
          ? (v && (v.label || v.other)) || ""
          : a.type === "choices"
            ? [...((v && v.labels) || []), v && v.other].filter(Boolean).join(", ")
            : a.type === "boolean"
              ? v
                ? "Yes"
                : "No"
              : isObj(v)
                ? ""
                : v,
      t: a.type === "email" ? "email" : a.type === "phone_number" ? "phone" : "",
    };
  });
  // hidden fields are the coach's own, passed in the form's link
  const h = isObj(r.hidden) ? r.hidden : {},
    got = fromAnswers(list),
    flat = plain(h);
  return {
    k: "lead",
    ...got,
    first: got.first || flat.first,
    last: got.last || flat.last,
    email: got.email || flat.email,
    phone: got.phone || flat.phone,
    ig: got.ig || flat.ig,
    id: str(r.token || b.event_id, 120),
    note: str(r.definition && r.definition.title, 120),
  };
}

function jotform(b) {
  let raw = b.rawRequest;
  try {
    raw = typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    raw = null;
  }
  const id = str(b.submissionID, 120),
    note = str(b.formTitle, 120);
  if (!isObj(raw)) return { k: "lead", ...fromAnswers([]), id, note };
  const list = [],
    // "Name:Aoife Byrne, Any injuries?:None": the same answers in order, with each question as the form words it. A
    // question's name in rawRequest is a short one Jotform made, which may not say what was asked.
    pretty = str(b.pretty, 20000);
  let first = "",
    last = "",
    at = 0,
    missed = false;
  /** the form's own words for the question this answers: { q } when they are clear, else { h } to check them by */
  const words = (q, a) => {
    const said = str(a, 20000);
    if (!pretty || !said) return { q };
    const m = [":" + said, ": " + said].map((x) => [pretty.indexOf(x, at), x.length]).filter((x) => x[0] >= 0);
    if (!m.length) {
      missed = true;
      return { q, h: pretty.slice(at) };
    }
    const [i, n] = m.sort((x, y) => x[0] - y[0])[0],
      label = pretty.slice(at, i).replace(/^[\s,]+/, "");
    at = i + n;
    // after one that could not be found, these words may be two questions run together
    const run = missed;
    missed = false;
    return run || !label ? { q, h: label } : { q: label };
  };
  for (const [k, v] of Object.entries(raw)) {
    // q3_fullName, q4_email: the number, then the question's own short name
    const m = /^q\d+_(.+)$/.exec(k);
    if (!m) continue;
    const q = m[1].replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ");
    if (isObj(v) && (v.first || v.last)) {
      if (!first) [first, last] = [str(v.first, 40), str(v.last, 40)];
      words("", [v.first, v.last].filter(Boolean).join(" "));
      continue;
    }
    const a = isObj(v)
      ? v.full || [v.area, v.phone].filter(Boolean).join(" ") || Object.values(v).filter((y) => typeof y !== "object").join(" ")
      : Array.isArray(v)
        ? v.join(", ")
        : v;
    list.push({ ...words(q.charAt(0).toUpperCase() + q.slice(1), a), a, t: EMAIL.test(str(a)) ? "email" : "" });
  }
  const got = fromAnswers(list);
  return { k: "lead", ...got, first: first || got.first, last: last || got.last, id, note };
}

/** Names of fields as most tools write them. */
const FIELD = {
  first: ["firstname", "first", "fname", "givenname", "forename"],
  last: ["lastname", "last", "lname", "surname", "familyname"],
  name: ["fullname", "name", "contactname", "leadname", "displayname"],
  email: ["email", "emailaddress", "mail"],
  phone: ["phone", "phonenumber", "mobile", "mobilenumber", "whatsapp", "whatsappphone", "telephone", "tel", "cell"],
  ig: ["ig", "instagram", "instagramhandle", "instagramusername", "igusername", "igname", "insta"],
  tz: ["timezone", "tz"],
  note: ["note", "notes", "message", "comment", "comments"],
  id: ["submissionid", "responseid", "eventid"],
};
const NOT_ANSWERS = /^(id|contactid|userid|locationid|createdat|datecreated|status|key|tags|country|contactsource|contacttype|address1|city|state|postalcode|fulladdress|customdata|subscribed|liveChatUrl|profilepic|locale|gender|ember)$/i;
/** A flat list of fields, as Zapier, Make, ManyChat, HighLevel and most others send. */
export function plain(b) {
  const out = { first: "", last: "", email: "", phone: "", ig: "", tz: "", note: "", id: "", answers: [], tags: [] },
    left = [];
  // one level down is opened too: { contact: { ... } }, { customData: { ... } }
  const flat = [];
  for (const [k, v] of Object.entries(isObj(b) ? b : {})) {
    if (isObj(v)) {
      if (!/^(location|workflow|trigger|user|triggerdata|attributionsource|contact_?attribution.*)$/i.test(k))
        for (const [k2, v2] of Object.entries(v)) if (!isObj(v2) && !Array.isArray(v2)) flat.push([k2, v2]);
    } else flat.push([k, v]);
  }
  let name = "";
  for (const [k, v] of flat) {
    const w = key(k),
      a = Array.isArray(v) ? "" : str(v, 800);
    if (w === "tags") {
      out.tags = (Array.isArray(v) ? v : String(v ?? "").split(",")).map((t) => str(t, 24)).filter(Boolean).slice(0, 8);
      continue;
    }
    if (w === "answers" && Array.isArray(v)) {
      out.answers.push(...v.filter(isObj).map((x) => ({ q: str(x.q ?? x.question, 600), a: str(x.a ?? x.answer) })));
      continue;
    }
    if (!a) continue;
    const f = Object.keys(FIELD).find((x) => FIELD[x].includes(w));
    if (f === "name") name = name || a;
    else if (f === "ig") out.ig = out.ig || igName(a);
    else if (f && !out[f]) out[f] = a;
    else if (!f && !NOT_ANSWERS.test(w) && !/^https?:/i.test(a)) left.push({ q: k, a });
  }
  if (name) {
    const n = splitName(name);
    // a whole name beside a first name gives the rest of it, when it is the same person's
    if (!out.last && (!out.first || out.first.toLowerCase() === n.first.toLowerCase())) out.last = n.last;
    out.first = out.first || n.first;
  }
  // "utm_source", "answers[0][q]" and the like are a tool's own, not something anyone was asked
  for (const x of left)
    if (!/^(utm_|_|x-)|\[|(^|_)(id|url|token|ip)$/i.test(x.q))
      out.answers.push({ q: (x.q.charAt(0).toUpperCase() + x.q.slice(1)).replace(/_/g, " "), a: str(x.a) });
  out.answers = out.answers.filter((x) => x.q && x.a).slice(0, 40);
  return out;
}

/**
 * One send, whatever tool it is from: told by its shape, so an address works even if the coach pasted it into another
 * tool than the one it was made for. null when nothing could be read.
 * @param {any} b @returns {any}
 */
export function readSend(b) {
  if (Array.isArray(b)) b = b.length === 1 ? b[0] : null;
  if (!isObj(b)) return null;
  let out;
  if (typeof b.event === "string" && /^invitee/.test(b.event) && isObj(b.payload)) out = calendly(b);
  else if (typeof b.triggerEvent === "string") out = calcom(b);
  else if (b.eventType === "FORM_RESPONSE") out = tally(b);
  else if (isObj(b.form_response)) out = typeform(b);
  else if (b.rawRequest !== undefined || b.submissionID !== undefined) out = jotform(b);
  else if (b.ember === "test") out = { k: "test" };
  else if (b.ember === "google-form") {
    const got = fromAnswers(b.answers);
    out = { k: "lead", ...got, email: got.email || str(b.email, 120), id: str(b.id, 120), note: str(b.form, 120) };
  } else {
    if (!Object.keys(b).length) return null;
    const p = plain(b);
    out = { k: "lead", ...p, src: str(b.ig_username, 60) ? "ig" : "" };
  }
  // a tool's own "send a test" is about nobody: its made-up person has an address at example.com, which can belong
  // to no one (RFC 2606)
  if (out.k !== "skip" && out.email && /@(.+\.)?example\.(com|org|net)$/i.test(out.email)) return { k: "test" };
  return out;
}
