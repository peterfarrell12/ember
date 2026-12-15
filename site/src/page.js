// A coach's page on embertrain.com, drawn as plain HTML (build thread 3, Marketing M1 to M3, M7, M11 to M13,
// M15, M16, M20, M24 to M29). Pure functions with no Cloudflare in them, so Node's tests can run them
// (site/test/page.test.mjs). Every word a coach or a visitor wrote goes through esc() before it is drawn.
//
// The page carries no script but Ember's own (/_p/page.js, which only keeps the first tracked link of the visit
// in sessionStorage), no cookie, and no font or picture from another host. The form works with no script.

export const SITE = "https://embertrain.com";
export const APP = "https://app.embertrain.com";
/** the version of the form's words; the database records it with every consent (coach_page_form_v) */
export const FORM_V = "enquiry-1";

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
};

/** The sections with words in them, in the coach's order. */
export function sectionsOf(p) {
  const ord =
    Array.isArray(p.ord) && p.ord.length
      ? p.ord
      : ["about", "who", "offers", "how"];
  const seen = new Set();
  return ord
    .filter((k) => SECTION_TITLES[k] && !seen.has(k) && seen.add(k))
    .filter((k) => String(p[k] || "").trim())
    .map((k) => ({ k, h: SECTION_TITLES[k], t: p[k] }));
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
  const secs = sectionsOf(p);
  const v = (opts.form && opts.form.values) || {};
  const err = opts.form && opts.form.error;
  const coach = firstWord(p.name) || p.name;
  const avatar = photoOk(p.photo)
    ? `<img class="av" src="${p.photo}" alt="" width="88" height="88">`
    : `<span class="av" aria-hidden="true">${esc(initials(p.name))}</span>`;
  const book = /^https:\/\/[^\s<>"']{4,290}$/.test(p.book || "") ? p.book : "";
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
  const form = p.open
    ? `<section class="card form" id="enquire" aria-labelledby="fh">
  <h2 id="fh">Get in touch</h2>
  <p class="muted">Tell ${esc(coach)} a little about what you would like help with.</p>
  ${err ? `<p class="err" role="alert">${esc(err)}</p>` : ""}
  <form method="post" action="/${esc(slug)}/enquire${preview ? "?preview=1" : ""}" novalidate>
    ${hidden}
    <div class="two">
      <label>First name<input name="first" required maxlength="40" autocomplete="given-name" value="${esc(v.first)}"></label>
      <label>Last name<input name="last" maxlength="40" autocomplete="family-name" value="${esc(v.last)}"></label>
    </div>
    <label>Email<input name="email" type="email" required maxlength="120" autocomplete="email" value="${esc(v.email)}"></label>
    <label>Phone <span class="opt">optional</span><input name="phone" type="tel" maxlength="24" autocomplete="tel" value="${esc(v.phone)}"></label>
    <label>What would you like help with?<textarea name="note" rows="4" maxlength="800">${esc(v.note)}</textarea></label>
    <label>How did you hear about me? <span class="opt">optional</span><select name="heard"><option value="">Choose one</option>${heard}</select></label>
    <label class="hp" aria-hidden="true">Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label>
    <label class="tick"><input type="checkbox" name="news" value="1"${v.news ? " checked" : ""}><span>Email me news and offers from ${esc(p.name)}. I can stop these at any time.</span></label>
    <button class="go" type="submit"${preview ? " disabled" : ""}>Send</button>
    <p class="fine">By sending this you agree that ${esc(p.name)} may reply to you about your enquiry. Ember Train keeps what you send for ${esc(coach)}, in the EU. <a href="${APP}/privacy.html#enquiries">Privacy notice</a></p>
    ${preview ? '<p class="fine">This is a preview, so the form does not send.</p>' : ""}
  </form>
</section>`
    : `<section class="card shut"><p>${esc(p.name)} is not taking on new clients at the moment.</p></section>`;
  return `${head({ title, desc, canonical: preview ? "" : url, index, brand, image })}
<body>
${preview ? `<div class="pv" role="status">${p.state === "published" ? "Preview" : "Draft"}: only you can see this page.</div>` : ""}
<header class="top${cover ? " has-cover" : ""}">
  ${cover ? `<img class="cover" src="${cover}" alt="">` : ""}
  <div class="who">
    ${avatar}
    <div>
      <h1>${esc(p.name)}</h1>
      ${p.headline ? `<p class="hl">${esc(p.headline)}</p>` : ""}
    </div>
  </div>
  ${p.sub ? `<p class="sub">${esc(p.sub)}</p>` : ""}
  <div class="cta">${p.open ? `<a class="go" href="#enquire">Get in touch</a>` : ""}${book ? `<a class="ghost" href="${esc(book)}" rel="noopener nofollow">Book a first call</a>` : ""}</div>
</header>
<main>
${secs.map((s) => `<section class="card" id="${s.k}"><h2>${esc(s.h)}</h2>${paras(s.t)}</section>`).join("\n")}
${form}
</main>
<footer><p>Coaching by ${esc(p.name)}. Page hosted by <a href="${SITE}/">Ember Train</a>.</p><p><a href="${APP}/privacy.html#enquiries">Privacy notice</a></p></footer>
${preview ? "" : schemaOf(p, url)}
<script src="/_p/page.js" defer></script>
</body>
</html>`;
}

/** After a send: the coach's own line, and booking where they have it. */
export function thanksHtml(p, first) {
  const brand = brandOf(p.brand);
  const book = /^https:\/\/[^\s<>"']{4,290}$/.test(p.book || "") ? p.book : "";
  const line =
    String(p.thanks || "").trim() ||
    `${esc(firstWord(p.name) || p.name)} has your message and will be in touch.`;
  return `${head({ title: `Thank you · ${p.name}`, desc: "", canonical: "", index: false, brand, image: "" })}
<body class="done">
<main>
<section class="card thanks" role="status">
  <h1>Thank you${first ? ", " + esc(first) : ""}.</h1>
  <p>${String(p.thanks || "").trim() ? esc(line) : line}</p>
  ${book ? `<a class="go" href="${esc(book)}" rel="noopener nofollow">Book a first call</a>` : ""}
  <p><a href="/${esc(slugOf(p.slug))}">Back to ${esc(p.name)}'s page</a></p>
</section>
</main>
<footer><p>Coaching by ${esc(p.name)}. Page hosted by <a href="${SITE}/">Ember Train</a>.</p></footer>
</body>
</html>`;
}

/** The words a visitor sees when a send was refused, by the server's reason. */
export const sendError = (why) =>
  ({
    no_name: "Add your first name.",
    bad_name: "A name cannot have a link in it.",
    no_email: "That email does not look right. Check it and send again.",
    too_many:
      "Too many messages have been sent from here just now. Try again in an hour.",
    closed: "This coach is not taking on new clients at the moment.",
    too_fast: "That was quick. Check your details and press Send again.",
  })[why] || "Your message could not be sent just now. Try again in a minute.";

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
    news: g("news") === "1",
    s: codeOf(g("s")),
    by: g("by").slice(0, 40),
    utm: { source: g("us").slice(0, 40), campaign: g("uc").slice(0, 40) },
    hp: g("website"),
    t0: Number(g("t0")) || 0,
  };
}
