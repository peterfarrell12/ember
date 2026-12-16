// The website in a real browser, with a stand-in for Ember's database: a tagged link kept through to the sign-up,
// the site's own counts, the 30-Client Playbook offered only once its file is there, and the link maker; at 320,
// 390 and 1280 wide, light and dark. The database's side is supabase/tests/site-sources.sql.
//   node site/test/site.e2e.mjs      SHOTS=dir keeps pictures of each screen
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require("playwright");
} catch {
  playwright = createRequire(path.join(here, "../../web/"))("playwright");
}
const { chromium } = playwright;

const PORT = 8791;
const server = spawn("python3", ["-m", "http.server", String(PORT)], {
  cwd: path.join(here, "../public"),
  stdio: "ignore",
});
await new Promise((r) => setTimeout(r, 800));
const SITE = `http://127.0.0.1:${PORT}/`;
const SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
const step = async (name, run) => {
  try {
    await run();
    results.push(["ok  ", name]);
  } catch (e) {
    results.push([
      "FAIL",
      name +
        "\n      " +
        String(e && e.message)
          .split("\n")
          .slice(0, 9)
          .join(" | "),
    ]);
  }
};

let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--no-sandbox"],
  });
} catch {
  browser = await chromium.launch({ args: ["--no-sandbox"] });
}
const errs = [];

/**
 * A visitor's tab. `calls` fills with what the page asked of the database; `o.file` puts the real Playbook on the
 * site; `o.old` plays a database from before sources; `o.count` false leaves the counts off, as for a script.
 */
const visitor = async (o = {}) => {
  const ctx = await browser.newContext({
    viewport: { width: o.width || 390, height: o.height || 800 },
    colorScheme: o.dark ? "dark" : "light",
    acceptDownloads: true,
  });
  const page = await ctx.newPage();
  const calls = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  if (o.count !== false)
    await page.addInitScript(() => (window.__emberCount = true));
  await page.route("https://*.supabase.co/**", async (route) => {
    const req = route.request();
    const name = req.url().split("/rpc/")[1] || "";
    const body = JSON.parse(req.postData() || "{}");
    calls.push({ name, body });
    if (o.old && name === "waitlist_join" && "p_src" in body)
      return route.fulfill({ status: 404, body: "{}" });
    if (o.old && name === "site_count")
      return route.fulfill({ status: 404, body: "{}" });
    return route.fulfill({ status: 204, body: "" });
  });
  if (o.file)
    await page.route("**/playbook/30-client-playbook.pdf", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/pdf",
        body: "%PDF-1.4\n%%EOF\n",
      }),
    );
  return { ctx, page, calls };
};
const join = async (page, email, kind = "coach") => {
  await page.locator("#join").scrollIntoViewIfNeeded();
  await page.check(`#wl input[name="kind"][value="${kind}"]`, { force: true });
  await page.fill("#wlEmail", email);
  await page.check("#wlOk");
  await page.click("#wlGo");
  await page.waitForSelector("#wlDone:not([hidden])");
};
const joined = (calls) => calls.filter((c) => c.name === "waitlist_join");
const counted = (calls, kind) =>
  calls.filter((c) => c.name === "site_count" && c.body.p_kind === kind);
const wide = (page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
const shot = async (page, name) =>
  SHOTS && (await page.screenshot({ path: path.join(SHOTS, name + ".png") }));

await step(
  "a tagged link is counted once and kept through to the sign-up; no Playbook without its file",
  async () => {
    const { ctx, page, calls } = await visitor();
    await page.goto(SITE + "?s=ig&t=Bio%20Link");
    await page.waitForFunction(() => window.EmberTags);
    await page.waitForTimeout(300);
    assert.deepEqual(
      counted(calls, "visit").map((c) => [c.body.p_src, c.body.p_tag]),
      [["ig", "bio-link"]],
    );
    assert.equal(
      await page.locator("#pbOffer").isHidden(),
      true,
      "the offer shows with no file",
    );
    // the same tab, another link: the first tag stands and the visit is not counted again
    await page.goto(SITE + "?s=tt&t=later");
    await page.waitForTimeout(300);
    assert.equal(counted(calls, "visit").length, 1);
    assert.equal(await page.textContent("#wlGo"), "Join the pilot");
    await join(page, "ann@example.ie");
    const j = joined(calls);
    assert.equal(j.length, 1);
    assert.equal(j[0].body.p_src, "ig");
    assert.equal(j[0].body.p_tag, "bio-link");
    assert.equal(j[0].body.p_playbook, false);
    assert.equal(await page.locator("#pbGet").isHidden(), true);
    assert.match(
      await page.textContent("#wl .consent"),
      /We also note\s+which link brought you here\./,
    );
    await ctx.close();
  },
);

await step(
  'a word outside the list is "other"; utm tags are read when there is no s; no tag is no source',
  async () => {
    for (const [q, s, t] of [
      ["?s=%3Cscript%3E&t=x", "other", "x"],
      ["?utm_source=Instagram&utm_campaign=Jan%20Intake", "ig", "jan-intake"],
      ["?utm_source=some-blog", "other", "some-blog"],
      ["?s=qr&utm_source=instagram", "qr", ""],
      ["", "", ""],
      ["?t=label-alone", "", ""],
    ]) {
      const { ctx, page, calls } = await visitor();
      await page.goto(SITE + q);
      await page.waitForFunction(() => window.EmberTags);
      await join(page, "bea@example.ie", "self");
      const b = joined(calls)[0].body;
      assert.deepEqual([b.p_src, b.p_tag], [s, t], q);
      assert.deepEqual(
        counted(calls, "visit").map((c) => [c.body.p_src, c.body.p_tag]),
        [[s, t]],
        q,
      );
      await ctx.close();
    }
  },
);

await step(
  "a browser driven by a script, off the real site, is not counted",
  async () => {
    const { ctx, page, calls } = await visitor({ count: false });
    await page.goto(SITE + "?s=ig");
    await page.waitForFunction(() => window.EmberTags);
    await page.waitForTimeout(300);
    assert.equal(calls.filter((c) => c.name === "site_count").length, 0);
    await ctx.close();
  },
);

await step(
  "with the Playbook on the site: offered, given with the sign-up, the download counted",
  async () => {
    const { ctx, page, calls } = await visitor({ file: true });
    await page.goto(SITE + "?s=yt&t=video-1");
    await page.waitForSelector("#pbOffer:not([hidden])");
    assert.equal(
      await page.locator("#pbTest").isHidden(),
      true,
      "the real file is marked as a test",
    );
    await page.click("#pbAsk");
    assert.equal(await page.isChecked('#wl input[value="coach"]'), true);
    assert.equal(await page.textContent("#wlGo"), "Join and get the Playbook");
    assert.equal(await page.locator("#pbLine").isVisible(), true);
    // someone training for themselves is not offered it
    await page.check('#wl input[value="self"]', { force: true });
    assert.equal(await page.locator("#pbLine").isHidden(), true);
    assert.equal(
      await page.textContent("#wlGo"),
      "Tell me when the apps are out",
    );
    await join(page, "cat@example.ie", "coach");
    assert.equal(joined(calls)[0].body.p_playbook, true);
    assert.equal(await page.locator("#pbGet").isVisible(), true);
    assert.equal(
      await page.getAttribute("#pbFile", "href"),
      "/playbook/30-client-playbook.pdf",
    );
    await page.evaluate(() =>
      document
        .getElementById("pbFile")
        .addEventListener("click", (e) => e.preventDefault()),
    );
    await page.click("#pbFile");
    await page.waitForTimeout(300);
    assert.deepEqual(
      counted(calls, "download").map((c) => [c.body.p_src, c.body.p_tag]),
      [["yt", "video-1"]],
    );
    await shot(page, "done-playbook-390");
    await ctx.close();
  },
);

await step(
  "someone training for themselves joins with the Playbook on the site and is not given it",
  async () => {
    const { ctx, page, calls } = await visitor({ file: true });
    await page.goto(SITE);
    await page.waitForSelector("#pbOffer:not([hidden])");
    await join(page, "dan@example.ie", "self");
    assert.equal(joined(calls)[0].body.p_playbook, false);
    assert.equal(await page.locator("#pbGet").isHidden(), true);
    await ctx.close();
  },
);

await step(
  "?playbook=test shows the flow with the placeholder, marked as a test file, and the placeholder is a PDF",
  async () => {
    const { ctx, page, calls } = await visitor();
    await page.goto(SITE + "?playbook=test");
    await page.waitForSelector("#pbOffer:not([hidden])");
    assert.equal(await page.locator("#pbTest").isVisible(), true);
    await join(page, "eve@example.ie");
    assert.equal(joined(calls)[0].body.p_playbook, true);
    assert.equal(
      await page.getAttribute("#pbFile", "href"),
      "/playbook/PLACEHOLDER.pdf",
    );
    const r = await page.request.get(SITE + "playbook/PLACEHOLDER.pdf");
    assert.equal(r.status(), 200);
    assert.match(r.headers()["content-type"], /pdf/);
    const body = (await r.body()).toString("latin1");
    assert.ok(
      body.startsWith("%PDF-") && body.includes("Placeholder"),
      "the placeholder does not say it is one",
    );
    await ctx.close();
  },
);

await step("a database from before sources still takes the join", async () => {
  const { ctx, page, calls } = await visitor({ old: true });
  await page.goto(SITE + "?s=ig");
  await page.waitForFunction(() => window.EmberTags);
  await join(page, "fay@example.ie");
  const j = joined(calls);
  assert.equal(j.length, 2);
  assert.equal("p_src" in j[1].body, false);
  assert.equal(j[1].body.p_email, "fay@example.ie");
  await ctx.close();
});

for (const [width, dark] of [
  [320, false],
  [320, true],
  [390, false],
  [390, true],
  [1280, false],
  [1280, true],
]) {
  await step(
    `the Playbook offer and the form fit at ${width}${dark ? " dark" : ""}`,
    async () => {
      const { ctx, page } = await visitor({
        file: true,
        width,
        dark,
        height: width > 1000 ? 900 : 800,
      });
      await page.goto(SITE);
      await page.waitForSelector("#pbOffer:not([hidden])");
      assert.ok((await wide(page)) <= 0, "the page scrolls sideways");
      const box = await page.locator("#pbOffer").boundingBox();
      assert.ok(
        box.x >= 0 && box.x + box.width <= width + 0.5,
        "the offer runs off the side",
      );
      const btn = await page.locator("#pbAsk").boundingBox();
      assert.ok(btn.height >= 44, "the button is short for a thumb");
      await page.locator("#pbOffer").scrollIntoViewIfNeeded();
      await shot(page, `offer-${width}${dark ? "-dark" : ""}`);
      await page.click("#pbAsk");
      await page.waitForTimeout(400);
      await page.locator("#wl").scrollIntoViewIfNeeded();
      assert.ok((await wide(page)) <= 0, "the form scrolls sideways");
      await shot(page, `form-${width}${dark ? "-dark" : ""}`);
      await join(page, "gil@example.ie");
      const b = await page.locator("#pbFile").boundingBox();
      assert.ok(
        b.x >= 0 && b.x + b.width <= width + 0.5,
        "the download button runs off the side",
      );
      await page.locator("#wlDone").scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      await shot(page, `done-${width}${dark ? "-dark" : ""}`);
      await ctx.close();
    },
  );
}

await step(
  "the link maker makes a tagged link and is kept out of search engines",
  async () => {
    for (const [width, dark] of [
      [320, true],
      [390, false],
      [1280, false],
    ]) {
      const { ctx, page } = await visitor({ width, dark });
      await page.goto(SITE + "links.html");
      assert.equal(
        await page.getAttribute('meta[name="robots"]', "content"),
        "noindex, nofollow",
      );
      assert.equal(
        await page.textContent("#out"),
        "https://embertrain.com/?s=ig",
      );
      await page.selectOption("#src", "tt");
      await page.fill("#tag", "Reel, 2 Dec: protein!");
      assert.equal(
        await page.textContent("#out"),
        "https://embertrain.com/?s=tt&t=reel-2-dec-protein",
      );
      assert.equal(await page.locator("#usual li").count(), 8);
      assert.ok(
        (await wide(page)) <= 0,
        "the link maker scrolls sideways at " + width,
      );
      await shot(page, `links-${width}${dark ? "-dark" : ""}`);
      await ctx.close();
    }
  },
);

await step(
  "the page and the database have the same list of sources",
  async () => {
    // the list as the newest migration that writes site_src leaves it (a later one may widen it)
    const dir = path.join(here, "../../supabase/migrations");
    const sql = fs
      .readdirSync(dir)
      .sort()
      .map((f) => fs.readFileSync(path.join(dir, f), "utf8"))
      .filter((t) => /function public\.site_src\(/.test(t))
      .pop();
    const inSql = /lower\(btrim\(p\)\) in \(([^)]+)\)/
      .exec(sql)[1]
      .match(/'([a-z]+)'/g)
      .map((x) => x.slice(1, -1));
    const { ctx, page } = await visitor();
    await page.goto(SITE + "links.html");
    const inPage = await page.evaluate(() =>
      window.EmberTags.SRC.map((x) => x[0]),
    );
    assert.deepEqual([...inPage].sort(), [...inSql].sort());
    await ctx.close();
  },
);

await browser.close();
server.kill();
for (const [s, n] of results) console.log(s, n);
if (errs.length) console.log("page errors:\n  " + errs.join("\n  "));
const bad =
  results.filter((r) => r[0] === "FAIL").length + (errs.length ? 1 : 0);
console.log(bad ? `${bad} failed` : `all ${results.length} passed`);
process.exit(bad ? 1 : 0);
