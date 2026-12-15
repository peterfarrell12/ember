// The Ember Train website's Worker (embertrain.com, embertrain.ie). Every file in public/ is served exactly as
// before, by Cloudflare's static assets, without this code running. Anything else comes here:
//   /<address>           a coach's page (site/src/page.js), read through coach_page_web, counted as a visit
//   /<address>/enquire   the page's form, sent on to the `page` server function, then the thank-you page
//   /_c/<path>           a coach's cover picture, read from the page-covers bucket and served from here
//   /sitemap.xml         Ember's sitemap, with each listed coach's page
//   /robots.txt          where the sitemap is
// and everything else is the site's own 404 page.
//
// Nothing about a visitor is kept: no cookie is set, the visit count is coach, link, day and a number, and the
// network address is passed to the server function only for the limit on sends, which scrambles it at once.
import {
  pageHtml,
  thanksHtml,
  sendError,
  sitemapXml,
  isBot,
  formOf,
  slugOf,
  codeOf,
} from "./page.js";

const CSP = [
  "default-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "connect-src 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
].join("; ");

const html = (body, status = 200, extra = {}) =>
  new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache",
      "Content-Security-Policy": CSP,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "DENY",
      "Permissions-Policy":
        "camera=(), microphone=(), geolocation=(), interest-cohort=()",
      ...extra,
    },
  });

async function notFound(env, req) {
  try {
    const r = await env.ASSETS.fetch(new URL("/404.html", req.url));
    return new Response(r.body, { status: 404, headers: r.headers });
  } catch (e) {
    return new Response("Not found", { status: 404 });
  }
}

const rest = (env, path, body) =>
  fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: env.SUPABASE_KEY,
      Authorization: "Bearer " + env.SUPABASE_KEY,
    },
    body: JSON.stringify(body || {}),
  });

async function readPage(env, slug, key) {
  const r = await rest(
    env,
    "coach_page_web",
    key ? { p_slug: slug, p_key: key } : { p_slug: slug },
  );
  if (!r.ok) throw new Error("page " + r.status);
  return r.json();
}

export default {
  /**
   * @param {Request} req
   * @param {{ ASSETS: { fetch: (u: URL | Request) => Promise<Response> }, SUPABASE_URL: string, SUPABASE_KEY: string, PAGE_KEY?: string }} env
   * @param {{ waitUntil: (p: Promise<unknown>) => void }} ctx
   */
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const parts = url.pathname.split("/").filter(Boolean);

    if (url.pathname === "/robots.txt")
      return new Response(
        `User-agent: *\nAllow: /\nSitemap: https://embertrain.com/sitemap.xml\n`,
        {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
          },
        },
      );

    if (url.pathname === "/sitemap.xml") {
      let rows = [];
      try {
        const r = await rest(env, "coach_page_sitemap");
        if (r.ok) rows = await r.json();
      } catch (e) {}
      return new Response(sitemapXml(rows), {
        headers: {
          "Content-Type": "application/xml; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
        },
      });
    }

    if (parts[0] === "_c" && parts.length === 3) {
      const path = parts[1] + "/" + parts[2];
      if (!/^[0-9a-f-]{36}\/[a-z0-9]{8,40}\.(jpg|webp)$/.test(path))
        return notFound(env, req);
      const r = await fetch(
        `${env.SUPABASE_URL}/storage/v1/object/public/page-covers/${path}`,
      );
      if (!r.ok) return notFound(env, req);
      return new Response(r.body, {
        headers: {
          "Content-Type": path.endsWith(".webp") ? "image/webp" : "image/jpeg",
          "Cache-Control": "public, max-age=86400",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    if (parts.length < 1 || parts.length > 2) return notFound(env, req);
    const asked = decodeURIComponent(parts[0]);
    const slug = slugOf(asked);
    if (!slug) return notFound(env, req);
    // one address for each page: small letters, no trailing slash
    if (
      req.method === "GET" &&
      parts.length === 1 &&
      (asked !== slug || url.pathname.endsWith("/"))
    )
      return Response.redirect(`${url.origin}/${slug}${url.search}`, 301);

    const key = url.searchParams.get("preview") || "";
    let page;
    try {
      page = await readPage(env, slug, key.length > 8 ? key : "");
    } catch (e) {
      return html(
        "<!doctype html><title>Ember Train</title><p>This page could not be opened just now. Try again in a minute.</p>",
        503,
      );
    }
    if (!page) return notFound(env, req);
    if (page.moved) {
      const to = new URL(
        `/${page.moved}${parts[1] ? "/" + parts[1] : ""}`,
        url.origin,
      );
      to.search = url.search;
      return Response.redirect(to.toString(), 301);
    }

    const opts = {
      code: codeOf(url.searchParams.get("s")),
      by: url.searchParams.get("by") || "",
      utm: {
        source: url.searchParams.get("utm_source") || "",
        campaign: url.searchParams.get("utm_campaign") || "",
      },
      preview: !!page.preview,
      now: Date.now(),
    };

    if (parts.length === 2) {
      if (parts[1] !== "enquire") return notFound(env, req);
      if (req.method !== "POST")
        return Response.redirect(`${url.origin}/${slug}#enquire`, 303);
      const f = formOf(await req.formData());
      // a preview never sends; a form a robot filled in, or sent faster than a person can type, is thanked and dropped
      if (page.preview)
        return html(
          pageHtml(page, {
            ...opts,
            form: {
              values: f,
              error: "This is a preview, so the form does not send.",
            },
          }),
        );
      // a robot's hidden field is thanked and dropped; a send faster than a person types is shown back to check
      if (f.hp) return html(thanksHtml(page, f.first));
      if (f.t0 && Date.now() - f.t0 < 2500)
        return html(
          pageHtml(page, {
            ...opts,
            code: f.s,
            by: f.by,
            utm: f.utm,
            form: { values: f, error: sendError("too_fast") },
          }),
          422,
        );
      let out;
      try {
        const r = await fetch(`${env.SUPABASE_URL}/functions/v1/page`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: env.SUPABASE_KEY,
            Authorization: "Bearer " + env.SUPABASE_KEY,
            "X-Ember-Net": req.headers.get("CF-Connecting-IP") || "",
            // the key the function asks for: only the Worker holds it, so nobody can call it around the checks here
            "X-Ember-Page": env.PAGE_KEY || "",
          },
          body: JSON.stringify({
            slug,
            ...f,
            tz: (req.cf && req.cf.timezone) || "",
          }),
        });
        out = await r.json().catch(() => ({ error: "failed" }));
      } catch (e) {
        out = { error: "failed" };
      }
      if (out && out.ok) return html(thanksHtml(page, out.first || f.first));
      const back = { ...opts, code: f.s, by: f.by, utm: f.utm };
      return html(
        pageHtml(page, {
          ...back,
          form: { values: f, error: sendError(out && out.error) },
        }),
        422,
      );
    }

    if (req.method !== "GET" && req.method !== "HEAD")
      return new Response(null, { status: 405 });
    if (
      !page.preview &&
      req.method === "GET" &&
      !isBot(req.headers.get("User-Agent") || "")
    )
      ctx.waitUntil(
        rest(env, "coach_page_count", {
          p_slug: slug,
          p_code: opts.code,
        }).catch(() => {}),
      );
    return html(
      pageHtml(page, opts),
      200,
      page.preview ? { "X-Robots-Tag": "noindex" } : {},
    );
  },
};
