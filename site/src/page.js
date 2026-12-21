// A coach's page on embertrain.com, drawn as plain HTML (build thread 3, Marketing M1 to M3, M7, M11 to M13,
// M15, M16, M20, M24 to M29; build thread 38 added offers, results, FAQs, a team's coaches, lead magnets and
// forms on their own, M4 to M6, M17, M19, M22). Pure functions with no Cloudflare in them, so Node's tests can run them
// (site/test/page.test.mjs). Every word a coach or a visitor wrote goes through esc() before it is drawn.
//
// The page carries no script but Ember's own (/_p/page.js, which only keeps the first tracked link of the visit
// in sessionStorage), no cookie, and no font or picture from another host. The form works with no script.

export const SITE = "https://embertrain.com";
export const APP = "https://app.embertrain.com";
/** the version of the form's words; the database records it with every consent (coach_page_form_v) */
export const FORM_V = "enquiry-1";
/** the version of a lead magnet's words (coach_page_take_v); a form on its own uses FORM_V */
export const TAKE_V = "download-1";

/** How did you hear about me: the same five answers as the app's application (HEARD in web/src/app/business.js). */
export const HEARD = [
  ["social", "Social media"],
  ["friend", "A friend or client"],
  ["gym", "At the gym"],
  ["search", "A search online"],
  ["other", "Somewhere else"],
];

export const esc = (s) =>
  String(s == null ? "" : s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

/** an address as the database allows it, or '' */
export const slugOf = (s) => {
  const v = String(s || "")
    .trim()
    .toLowerCase();
  return /^[a-z0-9][a-z0-9-]{2,29}$/.test(v) ? v : "";
};
/** a tracked link's code as the database allows it, or '' */
export const codeOf = (s) => {
  const v = String(s || "")
    .trim()
    .toLowerCase();
  return /^[a-z0-9][a-z0-9-]{0,23}$/.test(v) ? v : "";
};

/** a lead magnet's or a form's code (coach_page_code_ok), or '' */
export const itemCodeOf = (s) => {
  const v = String(s || "")
    .trim()
    .toLowerCase();
  return /^[a-z0-9][a-z0-9-]{1,39}$/.test(v) &&
    !["enquire", "thanks", "download"].includes(v)
    ? v
    : "";
};

// paragraphs from the coach's words: a blank line starts a new one, a single line break stays a break
const paras = (t) =>
  String(t || "")
    .trim()
    .split(/\n\s*\n/)
    .map((p) => `<p>${esc(p.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("");

const brandOf = (b) =>
  /^#[0-9a-f]{6}$/i.test(b || "") ? b.toLowerCase() : "#0f3d2e";
/** white or near-black words on the coach's colour, whichever reads better */
export const inkOn = (hex) => {
  const n = parseInt(brandOf(hex).slice(1), 16),
    lin = (c) => {
      c /= 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    },
    L =
      0.2126 * lin((n >> 16) & 255) +
      0.7152 * lin((n >> 8) & 255) +
      0.0722 * lin(n & 255);
  return 1.05 / (L + 0.05) >= (L + 0.05) / 0.05 ? "#ffffff" : "#0f1f1a";
};
const initials = (n) =>
  String(n || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || "")
    .join("")
    .toUpperCase() || "E";
const photoOk = (p) =>
  typeof p === "string" &&
  /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(p);
const coverUrl = (c) =>
  /^[0-9a-f-]{36}\/[a-z0-9]{8,40}\.(jpg|webp)$/.test(c || "") ? "/_c/" + c : "";
const firstWord = (n) =>
  String(n || "")
    .trim()
    .split(/\s+/)[0] || "";

const SECTION_TITLES = {
  about: "About",
  who: "Who it is for",
  offers: "What I offer",
  how: "How it works",
  results: "Results",
  faqs: "Questions",
  team: "Coaches",
};
const LIST_SECS = { results: "results", faqs: "faqs", team: "team" };
const arr = (v) => (Array.isArray(v) ? v : []);
/** offers with a name, as the database keeps them: {n, l, pts, from} */
export const plansOf = (p) =>
  arr(p.plans).filter((o) => o && String(o.n || "").trim());

/** The sections with something in them, in the coach's order. */
export function sectionsOf(p) {
  const ord =
    Array.isArray(p.ord) && p.ord.length
      ? p.ord
      : ["about", "who", "offers", "how"];
  const seen = new Set();
  const has = (k) =>
    LIST_SECS[k]
      ? arr(p[LIST_SECS[k]]).length > 0
      : k === "offers"
        ? plansOf(p).length > 0 || String(p.offers || "").trim()
        : String(p[k] || "").trim();
  // results, FAQs and coaches the coach has but did not place go at the end, so nothing agreed is lost
  const all = [
    ...ord,
    ...["results", "faqs", "team"].filter((k) => !ord.includes(k)),
  ];
  return all
    .filter((k) => SECTION_TITLES[k] && !seen.has(k) && seen.add(k))
    .filter(has)
    .map((k) => ({ k, h: SECTION_TITLES[k], t: p[k] }));
}

/** a section's inside: words, offer cards, results, folded questions or the team's coaches */
function secBody(p, s) {
  if (s.k === "offers" && plansOf(p).length) {
    const cards = plansOf(p)
      .map(
        (o) => `<div class="offer">
  <h3>${esc(o.n)}</h3>
  ${o.l ? `<p class="muted">${esc(o.l)}</p>` : ""}
  ${
    arr(o.pts).filter(Boolean).length
      ? `<ul>${arr(o.pts)
          .filter(Boolean)
          .map((x) => `<li>${esc(x)}</li>`)
          .join("")}</ul>`
      : ""
  }
  ${o.from ? `<p class="from">${esc(o.from)}</p>` : ""}
  ${p.open ? `<a class="ghost" href="#enquire">Ask about this</a>` : ""}
</div>`,
      )
      .join("");
    return `${String(p.offers || "").trim() ? paras(p.offers) : ""}<div class="offers">${cards}</div>`;
  }
  if (s.k === "results")
    return `<p class="note">Shared by ${esc(p.name)}. Not checked by Ember.</p><ul class="results">${arr(
      p.results,
    )
      .map(
        (r) =>
          `<li>${r.fig ? `<b class="fig">${esc(r.fig)}</b>` : ""}<p>${esc(r.words)}</p><span class="muted">${esc(r.who || "A client")}</span></li>`,
      )
      .join("")}</ul>`;
  if (s.k === "faqs")
    return arr(p.faqs)
      .map(
        (f) =>
          `<details class="faq"><summary>${esc(f.q)}</summary>${paras(f.a)}</details>`,
      )
      .join("");
  if (s.k === "team")
    return `<ul class="team">${arr(p.team)
      .map(
        (c) =>
          `<li>${photoOk(c.photo) ? `<img class="av sm" src="${c.photo}" alt="" width="56" height="56">` : `<span class="av sm" aria-hidden="true">${esc(initials(c.name))}</span>`}<div><b>${esc(c.name)}</b>${c.line ? `<p class="muted">${esc(c.line)}</p>` : ""}</div></li>`,
      )
      .join("")}</ul>`;
  return paras(s.t);
}

/** the coach's free downloads and forms, as links from the page */
function extrasHtml(p, slug, preview) {
  const q = preview ? "?preview=" + encodeURIComponent(preview) : "";
  const rows = [
    ...arr(p.magnets).map(
      (m) =>
        `<li><a href="/${esc(slug)}/${esc(m.code)}${q}"><b>${esc(m.title)}</b>${m.line ? `<span class="muted">${esc(m.line)}</span>` : ""}</a><span class="tag">Free download</span></li>`,
    ),
    ...arr(p.forms).map(
      (f) =>
        `<li><a href="/${esc(slug)}/${esc(f.code)}${q}"><b>${esc(f.title)}</b></a></li>`,
    ),
  ];
  return rows.length
    ? `<section class="card" id="more"><h2>Also from ${esc(firstWord(p.name) || p.name)}</h2><ul class="extras">${rows.join("")}</ul></section>`
    : "";
}

/** The title and description for search engines and shares: the coach's own, else made from the page. */
export function seoOf(p) {
  const title =
    String(p.seo_title || "").trim() ||
    `${p.name}${p.headline ? " · " + p.headline : ""}`;
  const raw =
    String(p.seo_desc || "").trim() || String(p.sub || p.about || "").trim();
  const desc =
    raw.length > 160 ? raw.slice(0, 157).replace(/\s+\S*$/, "") + "..." : raw;
  return { title: title.slice(0, 90), desc };
}

const head = ({
  title,
  desc,
  canonical,
  index,
  brand,
  image,
}) => `<!doctype html>
<html lang="en-IE">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
${desc ? `<meta name="description" content="${esc(desc)}">` : ""}
<meta name="robots" content="${index ? "index, follow" : "noindex, nofollow"}">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ""}
<meta name="theme-color" content="${esc(brand)}">
<meta property="og:title" content="${esc(title)}">
${desc ? `<meta property="og:description" content="${esc(desc)}">` : ""}
${canonical ? `<meta property="og:url" content="${esc(canonical)}">` : ""}
<meta property="og:type" content="profile">
${image ? `<meta property="og:image" content="${esc(image)}"><meta name="twitter:card" content="summary_large_image">` : ""}
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/figtree-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/_p/page.css">
<style>:root{--brand:${esc(brand)};--on-brand:${inkOn(brand)}}</style>
</head>`;

/** The schema.org markup for a person offering a service: only what the coach wrote. */
function schemaOf(p, url) {
  const j = {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    name: p.name,
    url,
    description: seoOf(p).desc || undefined,
    founder: { "@type": "Person", name: p.name },
  };
  return `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, "\\u003c")}</script>`;
}

/**
 * Where "Book a first call" goes. Ember's own booking page when the coach's is open (`booking`, one yes or no
 * from coach_page_web), carrying the link this visit came through so the call keeps its source; else the coach's
 * own outside link; else nowhere, and no button is drawn.
 * @returns {{ href: string, own: boolean }}
 */
export function bookOf(p, code) {
  const slug = slugOf(p && p.slug);
  if (p && p.booking === true && slug) {
    const c = codeOf(code);
    return { href: `${APP}/lead.html?b=${encodeURIComponent(slug)}${c ? "&from=" + encodeURIComponent(c) : ""}`, own: true };
  }
  const out = /^https:\/\/[^\s<>"']{4,290}$/.test((p && p.book) || "") ? p.book : "";
  return { href: out, own: false };
}

/** The page's look: one of three, in the coach's own colour. */
export const LOOKS = ["clean", "bold", "photo"];
const lookOf = (l) => (LOOKS.includes(l) ? l : "clean");

/**
 * "How it works" as steps, when the coach wrote it a step a line (two to four of them); else null and it stays a
 * section of words. A step's leading number or dash is the page's to draw.
 */
export function stepsOf(how) {
  const lines = String(how || "")
    .split("\n")
    .map((l) => l.replace(/^\s*(?:\d+[.)]|[-–•*])\s*/, "").trim())
    .filter(Boolean);
  return lines.length >= 2 && lines.length <= 4 && lines.every((l) => l.length <= 160) ? lines : null;
}

/** A time zone in words a visitor reads: Irish time, UK time, else the city. */
export const zoneWords = (tz) =>
  tz === "Europe/Dublin"
    ? "Irish time"
    : tz === "Europe/London"
      ? "UK time"
      : String(tz || "").split("/").pop().replace(/_/g, " ") + " time";

/** an open time as a visitor reads it, in the coach's zone: "Tue 6 Jan · 09:30" */
export function timeWords(iso, tz) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  try {
    const f = (o) => new Intl.DateTimeFormat("en-IE", { timeZone: tz || "Europe/Dublin", ...o }).format(d);
    return `${f({ weekday: "short" })} ${f({ day: "numeric" })} ${f({ month: "short" })} · ${f({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}`;
  } catch (_e) {
    return d.toISOString().slice(0, 16).replace("T", " ");
  }
}

/** The next open times of a first call, on the page itself: one tap books it on Ember's booking page. */
export function timesHtml(p, code) {
  const book = bookOf(p, code);
  const t = p && p.booking === true ? p.times : null;
  const slug = slugOf(p && p.slug);
  const c = codeOf(code);
  const at = t && Array.isArray(t.at) ? t.at.filter((x) => !isNaN(new Date(x).getTime())).slice(0, 6) : [];
  if (t && at.length && slug) {
    const href = (x) =>
      `${APP}/lead.html?b=${encodeURIComponent(slug)}&t=${encodeURIComponent(t.type || "")}&at=${encodeURIComponent(x)}${c ? "&from=" + encodeURIComponent(c) : ""}`;
    return `<section class="card book" id="book" aria-labelledby="bh">
  <h2 id="bh">Book a free call</h2>
  <p class="muted">${esc(t.n || "A first call")}, ${Number(t.mins) || 30} minutes. Pick a time and add your details on the next page.</p>
  <ul class="times">${at
    .map(
      (x) =>
        `<li><a class="time" data-book href="${esc(href(x))}"><time datetime="${esc(x)}">${esc(timeWords(x, t.tz))}</time></a></li>`,
    )
    .join("")}</ul>
  <p class="fine"><span data-zone>Times in ${esc(zoneWords(t.tz))}.</span> <a data-book href="${esc(book.href || href(at[0]).replace(/&at=[^&]*/, ""))}">See every open time</a></p>
</section>`;
  }
  if (book.href)
    return `<section class="card book" id="book"><h2>Book a free call</h2><p class="muted">Pick a time that suits you.</p><a class="go" href="${esc(book.href)}"${book.own ? " data-book" : ' rel="noopener nofollow"'}>See open times</a></section>`;
  return "";
}

/** The coach's first free download, given room of its own: the easiest yes on the page. */
function freebieHtml(p, slug, preview) {
  const m = arr(p.magnets)[0];
  if (!m) return "";
  const q = preview ? "?preview=" + encodeURIComponent(preview) : "";
  return `<section class="card free" id="free">
  <p class="tag">Free download</p>
  <h2>${esc(m.title)}</h2>
  ${m.line ? `<p class="muted">${esc(m.line)}</p>` : ""}
  <a class="go" href="/${esc(slug)}/${esc(m.code)}${q}">Get it free</a>
</section>`;
}

/**
 * "See the app you'd use": three example screens of Ember, each marked Example. Nothing in them is anyone's
 * real data. The coach can take it off their page (peek).
 */
function peekHtml(p) {
  if (p.peek === false) return "";
  const coach = esc(firstWord(p.name) || p.name);
  const ex = '<span class="ex">Example</span>';
  return `<section class="card peek" id="app" aria-labelledby="ah">
  <h2 id="ah">The app you would use</h2>
  <p class="muted">Your plan, your check-ins and ${coach} are all in one app on your phone.</p>
  <div class="screens">
    <figure class="scr">${ex}<b>Today’s session</b><ul><li><span>Goblet squat</span><span>3 × 10</span></li><li><span>Romanian deadlift</span><span>3 × 8</span></li><li><span>Push-up</span><span>3 × 12</span></li></ul><span class="btn">Begin</span><figcaption>Your training, set by ${coach}</figcaption></figure>
    <figure class="scr">${ex}<b>Weekly check-in</b><ul><li><span>Energy this week</span><span>4 of 5</span></li><li><span>Sessions done</span><span>3 of 3</span></li><li><span>Average steps</span><span>8,200</span></li></ul><span class="btn">Send</span><figcaption>A few minutes each week</figcaption></figure>
    <figure class="scr">${ex}<b>${coach}</b><p class="bub them">Great week. Let’s add a set to your squats.</p><p class="bub me">Sounds good, thanks!</p><figcaption>Messages with your coach</figcaption></figure>
  </div>
</section>`;
}

/**
 * The page. opts: { code, by, utm: {source, campaign}, preview, form: {values, error}, now }
 * A preview is a draft seen by its coach: never indexed, never counted, and its form does not send.
 */
export function pageHtml(p, opts = {}) {
  const slug = slugOf(p.slug);
  const url = `${SITE}/${slug}`;
  const brand = brandOf(p.brand);
  const { title, desc } = seoOf(p);
  const preview = !!opts.preview;
  const index = !preview && p.listed !== false;
  const cover = coverUrl(p.cover);
  const image = cover ? SITE + cover : "";
  const steps = stepsOf(p.how);
  const secs = sectionsOf(p).filter((x) => !(steps && x.k === "how"));
  const look = lookOf(p.look);
  const v = (opts.form && opts.form.values) || {};
  const err = opts.form && opts.form.error;
  const coach = firstWord(p.name) || p.name;
  const avatar = photoOk(p.photo)
    ? `<img class="av" src="${p.photo}" alt="" width="88" height="88">`
    : `<span class="av" aria-hidden="true">${esc(initials(p.name))}</span>`;
  const book = bookOf(p, opts.code);
  const hidden = [
    ["s", codeOf(opts.code)],
    ["by", String(opts.by || "").slice(0, 40)],
    ["us", String((opts.utm && opts.utm.source) || "").slice(0, 40)],
    ["uc", String((opts.utm && opts.utm.campaign) || "").slice(0, 40)],
    ["t0", String(opts.now || Date.now())],
  ]
    .map(([n, x]) => `<input type="hidden" name="${n}" value="${esc(x)}">`)
    .join("");
  const heard = HEARD.map(
    ([k, w]) =>
      `<option value="${k}"${v.heard === k ? " selected" : ""}>${esc(w)}</option>`,
  ).join("");
  // a team's page: which of its listed coaches they would like, if they have a mind to
  const team = arr(p.team).filter((t) => t && t.name);
  const which = team.length
    ? `<label>Which coach? <span class="opt">optional</span><select name="which"><option value="">Any of us</option>${team
        .map(
          (t) =>
            `<option${v.which === t.name ? " selected" : ""}>${esc(String(t.name).slice(0, 40))}</option>`,
        )
        .join("")}</select></label>`
    : "";
  // a short question box: three things, and the rest only if they want to say more
  const more = v.last || v.phone || v.heard || v.which;
  const form = p.open
    ? `<section class="card form" id="enquire" aria-labelledby="fh">
  <h2 id="fh">Ask ${esc(coach)} a question</h2>
  <p class="muted">Not ready to book? Say what you would like help with and ${esc(coach)} will reply.</p>
  ${err ? `<p class="err" role="alert">${esc(err)}</p>` : ""}
  <form method="post" action="/${esc(slug)}/enquire${preview ? "?preview=1" : ""}" novalidate>
    ${hidden}
    <div class="two">
      <label>First name<input name="first" required maxlength="40" autocomplete="given-name" value="${esc(v.first)}"></label>
      <label>Email<input name="email" type="email" required maxlength="120" autocomplete="email" value="${esc(v.email)}"></label>
    </div>
    <label>What would you like help with?<textarea name="note" rows="3" maxlength="800">${esc(v.note)}</textarea></label>
    <details class="more"${more ? " open" : ""}><summary>More about you <span class="opt">optional</span></summary>
      <div class="two">
        <label>Last name<input name="last" maxlength="40" autocomplete="family-name" value="${esc(v.last)}"></label>
        <label>Phone<input name="phone" type="tel" maxlength="24" autocomplete="tel" value="${esc(v.phone)}"></label>
      </div>
      ${which}<label>How did you hear about me?<select name="heard"><option value="">Choose one</option>${heard}</select></label>
    </details>
    <label class="hp" aria-hidden="true">Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label>
    <label class="tick"><input type="checkbox" name="news" value="1"${v.news ? " checked" : ""}><span>Email me news and offers from ${esc(p.name)}. I can stop these at any time.</span></label>
    <button class="go" type="submit"${preview ? " disabled" : ""}>Send</button>
    <p class="fine">By sending this you agree that ${esc(p.name)} may reply to you about your enquiry. Ember Train keeps what you send for ${esc(coach)}, in the EU. <a href="${APP}/privacy.html#enquiries">Privacy notice</a></p>
    ${preview ? '<p class="fine">This is a preview, so the form does not send.</p>' : ""}
  </form>
</section>`
    : `<section class="card shut"><p>${esc(p.name)} is not taking on new clients at the moment.</p></section>`;
  const times = p.open !== false ? timesHtml(p, opts.code) : "";
  const stepsHtml = steps
    ? `<section class="card steps" id="how" aria-labelledby="hh"><h2 id="hh">How it works</h2><ol>${steps.map((x) => `<li>${esc(x)}</li>`).join("")}</ol></section>`
    : "";
  const bookTo = times ? "#book" : "";
  // a bar that stays at the foot on a phone: the two things a visitor can do
  const bar =
    p.open
      ? `<nav class="bar" aria-label="Get in touch">${bookTo ? `<a class="go" href="${bookTo}">Book a free call</a>` : ""}<a class="${bookTo ? "ghost" : "go"}" href="#enquire">Ask a question</a></nav>`
      : "";
  return `${head({ title, desc, canonical: preview ? "" : url, index, brand, image })}
<body class="look-${look}${cover ? " has-cover" : ""}">
${preview ? `<div class="pv" role="status">${p.state === "published" ? "Preview" : "Draft"}: only you can see this page.</div>` : ""}
<header class="top${cover ? " has-cover" : ""}">
  ${cover ? `<img class="cover" src="${cover}" alt="">` : ""}
  <div class="hero">
  <div class="who">
    ${avatar}
    <div>
      <h1>${esc(p.name)}</h1>
      ${p.headline ? `<p class="hl">${esc(p.headline)}</p>` : ""}
    </div>
  </div>
  ${p.sub ? `<p class="sub">${esc(p.sub)}</p>` : ""}
  <div class="cta">${bookTo ? `<a class="go" href="${bookTo}">Book a free call</a>` : ""}${p.open ? `<a class="${bookTo ? "ghost" : "go"}" href="#enquire">Ask a question</a>` : ""}</div>
  </div>
</header>
<main>
${stepsHtml}
${times}
${freebieHtml(p, slug, preview ? opts.previewKey || "" : "")}
${secs.map((s) => `<section class="card" id="${s.k}"><h2>${esc(s.h)}</h2>${secBody(p, s)}</section>`).join("\n")}
${peekHtml(p)}
${extrasHtml({ ...p, magnets: arr(p.magnets).slice(1) }, slug, preview ? opts.previewKey || "" : "")}
${form}
</main>
${bar}
<footer><p>Coaching by ${esc(p.name)}. Page hosted by <a href="${SITE}/">Ember Train</a>.</p><p><a href="${APP}/privacy.html#enquiries">Privacy notice</a></p></footer>
${preview ? "" : schemaOf(p, url)}
<script src="/_p/page.js" defer></script>
</body>
</html>`;
}

/** After a send: the coach's own line, and booking where they have it. */
export function thanksHtml(p, first, code) {
  const brand = brandOf(p.brand);
  const book = bookOf(p, code);
  const line =
    String(p.thanks || "").trim() ||
    `${esc(firstWord(p.name) || p.name)} has your message and will be in touch.`;
  return `${head({ title: `Thank you · ${p.name}`, desc: "", canonical: "", index: false, brand, image: "" })}
<body class="done">
<main>
<section class="card thanks" role="status">
  <h1>Thank you${first ? ", " + esc(first) : ""}.</h1>
  <p>${String(p.thanks || "").trim() ? esc(line) : line}</p>
  ${book.href ? `<a class="go" href="${esc(book.href)}"${book.own ? " data-book" : ' rel="noopener nofollow"'}>Book a first call</a>` : ""}
  <p><a href="/${esc(slugOf(p.slug))}">Back to ${esc(p.name)}'s page</a></p>
</section>
</main>
<footer><p>Coaching by ${esc(p.name)}. Page hosted by <a href="${SITE}/">Ember Train</a>.</p></footer>
</body>
</html>`;
}

/**
 * A lead magnet's or a form's own page (embertrain.com/<address>/<code>). item is coach_page_item's answer:
 * {kind, page {slug, name, brand, photo, open, preview}, code, title, line, qs, closed, full}.
 * opts as pageHtml's. Never indexed: it is reached from the coach's page and their links.
 */
export function itemHtml(it, opts = {}) {
  const pg = it.page || {};
  const slug = slugOf(pg.slug);
  const brand = brandOf(pg.brand);
  const preview = !!pg.preview;
  const v = (opts.form && opts.form.values) || {};
  const err = opts.form && opts.form.error;
  const magnet = it.kind === "magnet";
  const shut = !magnet && (it.closed || it.full);
  const avatar = photoOk(pg.photo)
    ? `<img class="av sm" src="${pg.photo}" alt="" width="56" height="56">`
    : `<span class="av sm" aria-hidden="true">${esc(initials(pg.name))}</span>`;
  const hidden = [
    ["s", codeOf(opts.code)],
    ["t0", String(opts.now || Date.now())],
  ]
    .map(([n, x]) => `<input type="hidden" name="${n}" value="${esc(x)}">`)
    .join("");
  const qs = magnet
    ? ""
    : arr(it.qs)
        .map((q, i) => {
          const name = "a" + i,
            val = arr(v.answers)[i] || "";
          if (q.k === "yn")
            return `<fieldset><legend>${esc(q.q)}</legend><label class="tick"><input type="radio" name="${name}" value="Yes"${val === "Yes" ? " checked" : ""}><span>Yes</span></label><label class="tick"><input type="radio" name="${name}" value="No"${val === "No" ? " checked" : ""}><span>No</span></label></fieldset>`;
          if (q.k === "one")
            return `<label>${esc(q.q)}<select name="${name}"><option value="">Choose one</option>${arr(
              q.opts,
            )
              .map(
                (o) =>
                  `<option value="${esc(o)}"${val === o ? " selected" : ""}>${esc(o)}</option>`,
              )
              .join("")}</select></label>`;
          return `<label>${esc(q.q)}<textarea name="${name}" rows="3" maxlength="400">${esc(val)}</textarea></label>`;
        })
        .join("");
  const q = preview
    ? "?preview=" + encodeURIComponent(opts.previewKey || "")
    : "";
  const body = shut
    ? `<p>${it.full ? "This is full." : "This has closed."} <a href="/${esc(slug)}${q}">See ${esc(pg.name)}'s page</a>.</p>`
    : `${err ? `<p class="err" role="alert">${esc(err)}</p>` : ""}
  <form method="post" action="/${esc(slug)}/${esc(it.code)}${preview ? "?preview=1" : ""}" novalidate>
    ${hidden}
    <div class="two">
      <label>First name<input name="first" required maxlength="40" autocomplete="given-name" value="${esc(v.first)}"></label>
      <label>Last name <span class="opt">optional</span><input name="last" maxlength="40" autocomplete="family-name" value="${esc(v.last)}"></label>
    </div>
    <label>Email<input name="email" type="email" required maxlength="120" autocomplete="email" value="${esc(v.email)}"></label>
    ${qs}
    <label class="hp" aria-hidden="true">Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label>
    <label class="tick"><input type="checkbox" name="news" value="1"${v.news ? " checked" : ""}><span>Email me news and tips from ${esc(pg.name)}. I can stop these at any time.</span></label>
    <button class="go" type="submit"${preview ? " disabled" : ""}>${magnet ? "Get the download" : "Send"}</button>
    <p class="fine">${
      magnet
        ? `By sending this you agree that ${esc(pg.name)} may send you this download and reply to you about it.`
        : `By sending this you agree that ${esc(pg.name)} may reply to you about it.`
    } Ember Train keeps what you send for ${esc(firstWord(pg.name) || pg.name)}, in the EU. <a href="${APP}/privacy.html#enquiries">Privacy notice</a></p>
    ${preview ? '<p class="fine">This is a preview, so the form does not send.</p>' : ""}
  </form>`;
  return `${head({ title: `${it.title} · ${pg.name}`, desc: it.line || "", canonical: "", index: false, brand, image: "" })}
<body class="item">
${preview ? `<div class="pv" role="status">Preview: only you can see this page.</div>` : ""}
<main>
<section class="card form">
  <p class="by"><a href="/${esc(slug)}${q}">${avatar}<span>${esc(pg.name)}</span></a></p>
  ${magnet ? '<p class="tag">Free download</p>' : ""}
  <h1>${esc(it.title)}</h1>
  ${it.line ? `<p class="muted">${esc(it.line)}</p>` : ""}
  ${body}
</section>
</main>
<footer><p>From ${esc(pg.name)}. Page hosted by <a href="${SITE}/">Ember Train</a>.</p><p><a href="${APP}/privacy.html#enquiries">Privacy notice</a></p></footer>
</body>
</html>`;
}

/** After a magnet's or a form's send: the download, which lasts seven days, or the coach's own line. */
export function itemThanksHtml(it, out) {
  const pg = it.page || {};
  const brand = brandOf(pg.brand);
  const key = /^[0-9a-f]{36}$/.test((out && out.key) || "") ? out.key : "";
  const first = (out && out.first) || "";
  const line = String(it.thanks || "").trim();
  // a quiz's result: the one the answers chose most, counted by the database by the coach's own rules
  const res = out && out.result && out.result.t ? out.result : null;
  if (res)
    return `${head({ title: `Your result · ${pg.name}`, desc: "", canonical: "", index: false, brand, image: "" })}
<body class="done">
<main>
<section class="card thanks" role="status">
  <p class="fine">${first ? esc(first) + ", your" : "Your"} result</p>
  <h1>${esc(String(res.t).slice(0, 60))}</h1>
  ${res.x ? `<p>${esc(String(res.x).slice(0, 400))}</p>` : ""}
  ${line ? `<p>${esc(line)}</p>` : `<p>${esc(firstWord(pg.name) || pg.name)} has your answers and will be in touch.</p>`}
  <p><a href="/${esc(slugOf(pg.slug))}">See ${esc(pg.name)}'s page</a></p>
</section>
</main>
<footer><p>From ${esc(pg.name)}. Page hosted by <a href="${SITE}/">Ember Train</a>.</p></footer>
</body>
</html>`;
  return `${head({ title: `Thank you · ${pg.name}`, desc: "", canonical: "", index: false, brand, image: "" })}
<body class="done">
<main>
<section class="card thanks" role="status">
  <h1>Thank you${first ? ", " + esc(first) : ""}.</h1>
  ${line ? `<p>${esc(line)}</p>` : ""}
  ${
    key
      ? `<a class="go" href="/_d/${key}">Download ${esc(it.title)}</a><p class="fine">This link works for seven days.</p>`
      : line
        ? ""
        : `<p>${esc(firstWord(pg.name) || pg.name)} has your answers and will be in touch.</p>`
  }
  <p><a href="/${esc(slugOf(pg.slug))}">See ${esc(pg.name)}'s page</a></p>
</section>
</main>
<footer><p>From ${esc(pg.name)}. Page hosted by <a href="${SITE}/">Ember Train</a>.</p></footer>
</body>
</html>`;
}

/** A download link that no longer holds. */
export function goneHtml() {
  return `${head({ title: "This link has expired · Ember Train", desc: "", canonical: "", index: false, brand: "#0f3d2e", image: "" })}
<body class="done">
<main>
<section class="card thanks" role="status">
  <h1>This link has expired.</h1>
  <p>A download link works for seven days. Go back to the coach's page and ask for it again.</p>
</section>
</main>
</body>
</html>`;
}

/** The words a visitor sees when a send was refused, by the server's reason. */
export const sendError = (why, item) =>
  (item && why === "closed"
    ? "This has closed, so it cannot take any more."
    : "") ||
  {
    no_name: "Add your first name.",
    bad_name: "A name cannot have a link in it.",
    no_email: "That email does not look right. Check it and send again.",
    too_many:
      "Too many messages have been sent from here just now. Try again in an hour.",
    closed: "This coach is not taking on new clients at the moment.",
    too_fast: "That was quick. Check your details and press Send again.",
  }[why] ||
  "Your message could not be sent just now. Try again in a minute.";

/** Ember's sitemap: the site's front page and each listed coach's page. */
export function sitemapXml(rows) {
  const u = (loc, mod) =>
    `<url><loc>${esc(loc)}</loc>${mod ? `<lastmod>${esc(String(mod).slice(0, 10))}</lastmod>` : ""}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${u(SITE + "/")}${(
    rows || []
  )
    .filter((r) => slugOf(r.slug))
    .map((r) => u(`${SITE}/${slugOf(r.slug)}`, r.updated))
    .join("")}</urlset>`;
}

/** Robots that fetch a page are not counted as visits (M26). */
export const isBot = (ua) =>
  !ua ||
  /bot|crawl|spider|slurp|facebookexternalhit|embedly|preview|whatsapp|telegram|discord|curl|wget|python|httpclient|headless|lighthouse|monitor|uptime|scan/i.test(
    ua,
  );

/** The fields of a sent form, cut to size, as the server function takes them. */
export function formOf(fd) {
  const g = (k) => String(fd.get(k) || "").trim();
  return {
    first: g("first").slice(0, 40),
    last: g("last").slice(0, 40),
    email: g("email").slice(0, 120),
    phone: g("phone").slice(0, 24),
    note: g("note").slice(0, 800),
    heard: HEARD.some((h) => h[0] === g("heard")) ? g("heard") : "",
    which: g("which").slice(0, 40),
    news: g("news") === "1",
    s: codeOf(g("s")),
    by: g("by").slice(0, 40),
    utm: { source: g("us").slice(0, 40), campaign: g("uc").slice(0, 40) },
    answers: [0, 1, 2, 3, 4].map((i) => g("a" + i).slice(0, 400)),
    hp: g("website"),
    t0: Number(g("t0")) || 0,
  };
}
