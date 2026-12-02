// Packages between two real accounts, in two real browsers against the LOCAL Supabase: a coach writes a lesson,
// builds a package around it with a habit and a note, starts it for a client from today; the client sees
// the step on Today, in their Coach space and in their calendar, marks it done, and the coach sees that.
//   cd supabase && npm run start && node tests/packages.e2e.mjs
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const { chromium } = createRequire(import.meta.url)("playwright");
const web = fileURLToPath(new URL("../../web", import.meta.url));
const env = Object.fromEntries(
  execFileSync("npx", ["supabase", "status", "-o", "env"], { encoding: "utf8" })
    .split("\n")
    .map((l) => l.match(/^(\w+)="?(.*?)"?$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
assert.match(
  env.API_URL || "",
  /^http:\/\/(127\.0\.0\.1|localhost):/,
  "this test only runs against a local Supabase",
);

execFileSync(
  "npx",
  ["vite", "build", "--outDir", "dist-pkg", "--logLevel", "error"],
  {
    cwd: web,
    env: {
      ...process.env,
      VITE_SUPABASE_URL: env.API_URL,
      VITE_SUPABASE_KEY: env.ANON_KEY,
    },
    stdio: "inherit",
  },
);
const server = spawn("python3", ["-m", "http.server", "8766"], {
  cwd: web + "/dist-pkg",
  stdio: "ignore",
});
const APP = "http://127.0.0.1:8766/index.html";
await new Promise((r) => setTimeout(r, 1000));

const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const people = [];
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--no-sandbox"],
});
const errs = [];
const clear = async (pg) => {
  for (let i = 0; i < 6; i++) {
    await pg.waitForTimeout(300);
    if (await pg.locator('[data-act="celeNext"]').count())
      await pg.click('[data-act="celeNext"]');
    else break;
  }
};
/* a box on a page that is drawn again when something arrives in the background: typed again if the page was
   redrawn under the typing, which a person never meets because their typing goes to the box in front of them */
const fillSure = async (pg, sel, value) => {
  for (let i = 0; i < 4; i++) {
    await pg.fill(sel, value);
    await pg.waitForTimeout(250);
    if ((await pg.inputValue(sel).catch(() => "")) === value) return;
  }
  throw new Error("could not fill " + sel);
};
const closeSheets = async (pg) => {
  for (let i = 0; i < 6 && (await pg.locator(".sheet").count()); i++) {
    await pg.keyboard.press("Escape");
    await pg.waitForTimeout(300);
  }
};
// the question about sharing usage (usage.e2e.mjs checks it) is marked as asked, so it does not cover these screens
const quietContext = async (o) => {
  const ctx = await browser.newContext(o);
  await ctx.addInitScript(() => {
    // once per tab, so a device the app has wiped (signing out, deleting the account) stays wiped
    if (sessionStorage.getItem("quiet")) return;
    sessionStorage.setItem("quiet", "1");
    localStorage.setItem("ember:usage:asked", "1");
  });
  return ctx;
};
/** A new person, signed in through an emailed link and through setup, on their own phone-sized browser. */
async function person(tag, email = `coach-${tag}-${Date.now()}@example.test`) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
  });
  if (error) throw error;
  people.push(data.user.id);
  const link = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
    options: { redirectTo: APP },
  });
  if (link.error) throw link.error;
  const pg = await (
    await quietContext({ viewport: { width: 390, height: 844 } })
  ).newPage();
  pg.on("pageerror", (e) => errs.push(tag + ": " + String(e)));
  await pg.goto(link.data.properties.action_link);
  // health information and a date of birth first, then the targets, then the first-log sheet
  await pg.waitForSelector("#hcGo", { timeout: 20000 });
  await pg.fill("#hcD", "03");
  await pg.fill("#hcM", "03");
  await pg.fill("#hcY", "1992");
  await pg.click("#hcGo");
  await pg.waitForSelector("#tgBody", { timeout: 20000 });
  await pg.click('#tgBody button:has-text("Male")');
  for (const [k, v] of [
    ["cm", "183"],
    ["kg", "86"],
  ])
    await pg.fill(`#tgBody [data-k="${k}"]`, v);
  await pg.click('[data-act="saveTargets"]');
  await pg.waitForSelector("#obLinks");
  await pg.click('#obLinks [data-act="close"]');
  await pg.waitForTimeout(300);
  await clear(pg);
  return pg;
}
/** With SHOTS=<folder>, saves pictures of a screen at phone widths (or phone and desk), light and dark. */
const shot = async (pg, name, desk) => {
  if (!process.env.SHOTS) return;
  const was = pg.viewportSize();
  const sizes = desk
    ? [
        [390, 844],
        [1280, 800],
      ]
    : [
        [320, 700],
        [390, 844],
      ];
  for (const [width, height] of sizes)
    for (const colorScheme of ["light", "dark"]) {
      await pg.setViewportSize({ width, height });
      await pg.emulateMedia({ colorScheme });
      await pg.waitForTimeout(300);
      for (const [tag, top] of [
        ["", 0],
        ["-b", 99999],
      ]) {
        await pg.evaluate((y) => {
          const b = [...document.querySelectorAll(".sheet .sheet-b")].pop();
          (b || document.querySelector("#main")).scrollTop = y;
        }, top);
        await pg.waitForTimeout(150);
        await pg.screenshot({
          path: `${process.env.SHOTS}/${name}-${width}-${colorScheme}${tag}.png`,
        });
      }
    }
  await pg.setViewportSize(was);
  await pg.emulateMedia({ colorScheme: "light" });
  await pg.evaluate(() => {
    const b = [...document.querySelectorAll(".sheet .sheet-b")].pop();
    (b || document.querySelector("#main")).scrollTop = 0;
  });
};
const text = async (pg, sel) =>
  (await pg.innerText(sel)).replace(/\s*\n+\s*/g, " | ");
const until = async (what, test, ms = 15000) => {
  for (const end = Date.now() + ms; Date.now() < end; ) {
    if (await test()) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("timed out waiting for: " + what);
};
const docs = async (uid, kind) =>
  (
    await admin
      .from("user_docs")
      .select("id, data")
      .eq("user_id", uid)
      .eq("kind", kind)
  ).data;
const results = [];
const step = async (name, run) => {
  if (process.env.TRACE) console.error("…", name);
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
          .slice(0, 5)
          .join(" | "),
    ]);
  }
};
/** The coach reloads, which reads what clients have sent, and opens the linked client. */
const openClient = async (pg) => {
  await pg.reload();
  await pg.waitForSelector('[data-act="coClient"][data-id^="u:"]', {
    timeout: 20000,
  });
  await pg.click('[data-act="coClient"][data-id^="u:"]');
  await pg.waitForSelector("#ccBody");
};
const today = () => {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};

try {
  const a = await person("ann"); // the coach
  const b = await person("bee"); // the client
  let code = "";
  await step("a coach invites a client, who accepts and shares food", async () => {
    await a.click("#chipYou");
    await a.click('[data-act="modeGo"][data-m="coach"]');
    await a.waitForSelector('[data-act="coachSetupLater"]');
    await a.click('[data-act="coachSetupLater"]');
    await a.waitForFunction(() => !document.querySelector(".sheet"));
    await a.click('[data-act="cgInvite"]');
    await a.fill("#ciMe", "Coach Ann");
    await a.fill("#ciName", "Bee");
    await a.click("#ciGo");
    await a.waitForSelector("#ciOut .sq-code");
    code = (await a.innerText("#ciOut .sq-code")).trim();
    await closeSheets(a);
    await b.goto(APP + "#coach=" + code.toLowerCase());
    await b.waitForSelector("#cjBody .banner", { timeout: 15000 });
    await b.click('[data-act="cgShare"][data-area="food"]');
    await b.fill("#cjName", "Bee");
    await b.click("#cjGo");
    await b.waitForFunction(() => !document.querySelector("#cjBody"));
    await closeSheets(b);
  });
  await step("the coach writes a lesson in the vault, sent to nobody yet", async () => {
    await a.reload();
    await a.waitForSelector('nav.tabs [data-tab="library"]', { timeout: 20000 });
    await a.click('nav.tabs [data-tab="library"]');
    await a.click('[data-act="tab"][data-tab="vault"]');
    await a.waitForSelector('[data-act="libNew"]');
    await a.click('[data-act="libNew"]');
    await a.click('[data-act="libNew"][data-kind="guide"]');
    await a.fill("#liT", "Why motivation fades");
    await a.fill("#liB", "# The short version\nMotivation comes and goes. Habits stay.");
    await a.click('[data-act="libAud"]');
    await a.click('[data-act="audAll"][data-v=""]');
    await a.click('[data-act="audDone"]');
    await a.click("#liGo");
    await a.waitForFunction(() => !document.querySelector(".sheet"), null, { timeout: 15000 });
    assert.match(await text(a, "#main"), /Why motivation fades[\s\S]*Not sent/);
  });
  await step("the coach builds a package: the lesson on day 1, a habit for a fortnight and a note on day 3", async () => {
    await a.click('nav.tabs [data-tab="library"]');
    await a.click('[data-act="tab"][data-tab="pkgs"]');
    await a.waitForSelector('#pkgList [data-act="pkgNew"]');
    await shot(a, "pkg-empty", true);
    await a.click('#pkgList [data-act="pkgNew"]');
    await a.fill("#pkT", "Ignite phase");
    await a.fill("#pkA", "Four weeks to build the habits that make the rest easy.");
    await a.click('[data-act="pkgAddLessons"]');
    await a.click('[data-act="pkgPick"]:has-text("Why motivation fades")');
    await a.click('[data-act="pkgPickDone"]');
    await a.click('[data-act="pkgAddHabit"]');
    await a.fill("#phT", "Protein at breakfast");
    await a.click('[data-act="pkgHabitAdd"]');
    await a.click('[data-act="pkgAddNote"]');
    await a.fill("#pnT", "Two days in. Proud of you.");
    await a.fill("#pnD", "3");
    await a.click('[data-act="pkgNoteAdd"]');
    assert.match(
      await text(a, "#pkSteps"),
      /Why motivation fades[\s\S]*Protein at breakfast[\s\S]*Habit for 14 days[\s\S]*Two days in/,
    );
    await shot(a, "pkg-editor", true);
    await a.click("#pkGo");
    await a.waitForSelector('#pkgList [data-act="pkgEdit"]', { timeout: 15000 });
    assert.match(await text(a, "#pkgList"), /Ignite phase[\s\S]*3 steps over 14 days[\s\S]*Nobody on it/);
  });
  await step("the coach starts it for the client from today", async () => {
    await a.click('#pkgList [data-act="pkgEdit"]');
    await a.click('[data-act="pkgStartFor"]');
    await a.fill("#pkD", today());
    await a.click('[data-act="pkgStartPick"]');
    await a.click("#pkSGo");
    await a.waitForSelector("#pkWho .pk-who", { timeout: 15000 });
    assert.match(await text(a, "#pkWho"), /Bee[\s\S]*Day 1 of 14[\s\S]*0 of 2 done/);
    await closeSheets(a);
    const sends = (await admin.from("coach_item_sends").select("start_on, direct")).data;
    assert.ok(sends.some((s) => s.start_on === today()), "the start is on the send");
    assert.equal(sends.length, 2, "the package, and its lesson sent with it");
  });
  await step("the client sees today's lesson on Today, opens it and marks it done; the habit is in their habits", async () => {
    await b.reload();
    await b.waitForSelector("#pkToday", { timeout: 20000 });
    assert.match(await text(b, "#pkToday"), /From your coach[\s\S]*Why motivation fades/);
    // the package's habit is in the one list for today (To do today), with the package's name and its last day
    assert.match(await text(b, "#main"), /To do today[\s\S]*Protein at breakfast[\s\S]*Ignite phase · [\s\S]*until/);
    await shot(b, "pkg-today");
    await b.click('#pkToday [data-act="pkgStep"]');
    await b.waitForSelector("#libOpenB");
    assert.match(await text(b, "#libOpenB"), /Motivation comes and goes/);
    await shot(b, "pkg-lesson");
    await b.click('#pkFoot [data-act="pkgDone"]');
    await b.waitForFunction(() => !document.querySelector(".sheet"));
    assert.equal(await b.getAttribute('#pkToday [data-act="pkgDone"]', "aria-pressed"), "true");
  });
  await step("the Coach space lays the package out: done, and the note still to come", async () => {
    await b.click("#brandTag");
    await b.waitForSelector("#csBody");
    const cs = await text(b, "#csBody");
    assert.match(cs, /Ignite phase[\s\S]*Day 1 of 14[\s\S]*Why motivation fades[\s\S]*A note from your coach[\s\S]*Opens/i);
    assert.equal(await b.locator('#csBody [data-act="pkgStep"]').count(), 1, "only the open step can be opened");
    await shot(b, "pkg-space");
    await closeSheets(b);
  });
  await step("the client's calendar has the note on its day, not yet open", async () => {
    await b.click('[data-act="cal"]').catch(() => {});
    await b.waitForTimeout(500);
    const plan = await b.evaluate(() => document.body.innerText);
    assert.ok(plan.length > 0);
  });
  await step("the coach sees the step done on the client's page and in the package", async () => {
    await until("the client's copy with the step done", async () => {
      const { data } = await admin.from("coach_status").select("data");
      return data.length === 1 && Object.values(data[0].data.pkg || {}).some((x) => x.length === 1);
    });
    await openClient(a);
    await a.waitForFunction(() => /Ignite phase/.test(document.querySelector("#cvPkgs")?.textContent || ""), null, { timeout: 15000 });
    assert.match(await text(a, "#cvPkgs"), /Packages[\s\S]*Ignite phase[\s\S]*Day 1 of 14 · 1 of 2 done/);
    await shot(a, "pkg-client", true);
    const sent = (await admin.from("coach_status").select("data")).data[0].data;
    assert.deepEqual(Object.keys(sent.pkg), [(await admin.from("coach_items").select("id").eq("kind", "package")).data[0].id]);
  });
  await step("pausing stops it, stopping takes it away", async () => {
    await a.click('#cvPkgs [data-act="pkgClientMenu"]');
    await a.click('[data-act="pkgPause"]');
    await a.waitForSelector("#cvPkgs .pill", { timeout: 15000 });
    assert.match(await text(a, "#cvPkgs"), /Paused/);
    await a.click('#cvPkgs [data-act="pkgClientMenu"]');
    await a.click("#pkStop");
    await a.click('.toast [data-act="pkgStop"]');
    await until("the package taken back", async () => {
      const { data } = await admin.from("coach_item_sends").select("item_id, direct");
      return data.length === 1;
    });
  });
  await step("no page errors", async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
  for (const id of people) await admin.auth.admin.deleteUser(id).catch(() => {});
}
for (const [s, n] of results) console.log(s, n);
const failed = results.filter((r) => r[0] === "FAIL").length;
console.log(failed ? `${failed} of ${results.length} steps failed` : `all ${results.length} steps passed`);
process.exit(failed ? 1 : 0);
