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
/* the Library with everything in it: from Programmes in the side bar on a computer, from More on a phone
   (the device-only frame still has a Library tab) */
const toLibrary = async (pg) => {
  if (await pg.locator('nav.tabs [data-tab="library"]').count())
    return pg.click('nav.tabs [data-tab="library"]');
  if (await pg.locator('nav.tabs [data-tab="more"]').count()) {
    await pg.click('nav.tabs [data-tab="more"]');
    return pg.click('#dhShort [data-tab="library"]');
  }
  await pg.click('nav.tabs [data-tour="nav.ltrain"]');
  await pg.click('#lbRail [data-act="lbShelf"][data-s=""]');
};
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
  for (const end = Date.now() + ms; Date.now() < end;) {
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
  return (
    d.getFullYear() +
    "-" +
    String(d.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getDate()).padStart(2, "0")
  );
};

try {
  const a = await person("ann"); // the coach
  const b = await person("bee"); // the client
  let code = "";
  await step(
    "a coach invites a client, who accepts and shares food",
    async () => {
      await a.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
      await a.click('[data-act="modeGo"][data-m="coach"]');
      await a.waitForSelector('[data-act="coachSetupLater"]');
      await a.click('[data-act="coachSetupLater"]');
      await a.waitForFunction(() => !document.querySelector(".sheet"));
      await a.click('[data-act="cgInvite"]');
      await a.fill("#ciMe", "Coach Ann");
      await a.fill("#ciFirst", "Bee");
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
    },
  );
  await step(
    "the coach writes a lesson in the vault, sent to nobody yet",
    async () => {
      await a.reload();
      await a.waitForSelector('nav.tabs [data-tab="clients"]', {
        timeout: 20000,
      });
      await toLibrary(a);
      await a.click('[data-act="lbShelf"][data-s="vault"]');
      await a.waitForSelector('[data-act="libNew"]');
      await a.click('[data-act="libNew"]');
      await a.click('.sheet [data-act="libNew"][data-kind="guide"]');
      await a.fill("#liT", "Why motivation fades");
      await a.fill(
        "#liB",
        "# The short version\nMotivation comes and goes. Habits stay.",
      );
      await a.click('[data-act="libAud"]');
      await a.click('[data-act="audAll"][data-v=""]');
      await a.click('[data-act="audDone"]');
      await a.click("#liGo");
      await a.waitForFunction(() => !document.querySelector(".sheet"), null, {
        timeout: 15000,
      });
      assert.match(
        await text(a, "#main"),
        /Why motivation fades[\s\S]*Nobody yet/,
      );
    },
  );
  await step(
    "the coach builds a package on the board: the lesson with a question, a weigh-in, a habit and a note",
    async () => {
      await toLibrary(a);
      await a.click('[data-act="lbShelf"][data-s="pkgs"]');
      await a.waitForSelector(
        '#pkgList [data-act="pkgNew"], [data-act="pkgNew"]',
      );
      await shot(a, "pkg-empty", true);
      await a.click('[data-act="pkgNew"]');
      await a.fill("#pkT", "Ignite phase");
      await a.fill(
        "#pkA",
        "Four weeks to build the habits that make the rest easy.",
      );
      await a.click('[data-act="pkgCover"][data-c="sea"]');
      // a lesson from the vault, picked; then given a question to reflect on
      await a.click('[data-act="pkgAdd"][data-k="lesson"]');
      await a.click('[data-act="pkgPick"]:has-text("Why motivation fades")');
      await a.click('[data-act="pkgPickDone"]');
      await a.click(".pk-chip.k-lesson");
      await a.fill("#plQ", "What made you start?");
      await a.fill("#pkSD", "1");
      await a.click('[data-act="pkgStepSave"]');
      // a weigh-in on day 1: a calendar step, on their calendar and To do today
      await a.click('[data-act="pkgAdd"][data-k="stat"]');
      await a.fill("#pkSD", "1");
      await a.click('[data-act="pkgStepSave"]');
      await a.click('[data-act="pkgAdd"][data-k="habit"]');
      await a.fill("#phT", "Protein at breakfast");
      await a.fill("#pkSD", "1");
      await a.click('[data-act="pkgStepSave"]');
      await a.click('[data-act="pkgAdd"][data-k="note"]');
      await a.fill("#pnT", "Two days in. Proud of you.");
      await a.fill("#pkSD", "3");
      await a.click('[data-act="pkgStepSave"]');
      assert.equal(await a.locator(".pk-board .pk-chip").count(), 4);
      assert.match(
        await text(a, ".pk-ed-main"),
        /2 weeks · 1 lesson · 1 habit · 1 body stat/,
      );
      await shot(a, "pkg-editor", true);
      await a.click("#pkGo");
      await a.waitForSelector(".pk-view", { timeout: 15000 });
      assert.match(
        await text(a, ".pk-view"),
        /Ignite phase[\s\S]*Who is on it/,
      );
    },
  );
  await step("the coach starts it for the client from today", async () => {
    await a.click('.pk-view [data-act="pkgStartFor"]');
    await a.fill("#pkD", today());
    await a.click('[data-act="pkgStartPick"]');
    await a.click("#pkSGo");
    await a.waitForFunction(
      () => /Bee/.test(document.querySelector(".pk-view")?.textContent || ""),
      null,
      { timeout: 15000 },
    );
    assert.match(
      await text(a, ".pk-view"),
      /Bee[\s\S]*Day 1 of 14 · 0 of 3 done/,
    );
    const sends = (
      await admin.from("coach_item_sends").select("start_on, direct")
    ).data;
    assert.ok(
      sends.some((s) => s.start_on === today()),
      "the start is on the send",
    );
    assert.equal(sends.length, 2, "the package, and its lesson sent with it");
  });
  await step(
    "the client sees today's lesson on Today, answers its question and sends it; the step is done",
    async () => {
      await b.reload();
      await b.waitForSelector("#pkToday", { timeout: 20000 });
      assert.match(
        await text(b, "#pkToday"),
        /Ignite phase[\s\S]*Why motivation fades/,
      );
      // the package's habit and its weigh-in are in the one list for today
      assert.match(
        await text(b, "#main"),
        /To do today[\s\S]*Protein at breakfast/,
      );
      await shot(b, "pkg-today");
      await b.click("#pkToday .pk-hero");
      await b.waitForSelector("#libOpenB .pk-q");
      assert.match(
        await text(b, "#libOpenB"),
        /Motivation comes and goes[\s\S]*What made you start\?/,
      );
      await b.fill("#pkRf", "My daughter's wedding in June.");
      await shot(b, "pkg-lesson");
      await b.click('[data-act="pkgRefl"][data-send="1"]');
      await b.waitForSelector('#pkFoot :text("Done. Undo")');
      await closeSheets(b);
      // the lesson is done; the next thing of the day takes the top of the card
      await b.waitForSelector(
        '#pkToday .pk-hero.done, #pkToday [data-act="pkgDone"][aria-pressed="true"]',
      );
    },
  );
  await step(
    "the weigh-in ticked itself off: the client weighed in today",
    async () => {
      assert.equal(
        await b.getAttribute(
          '[data-act="calGo"]:has-text("Weigh-in")',
          "aria-pressed",
        ),
        "true",
      );
    },
  );
  await step(
    "the journey lays the package out: done, and the note still to come",
    async () => {
      await b.click("#pkToday .pk-today-h");
      await b.waitForSelector("#pkJr .pk-cv");
      const jr = await text(b, "#pkJr");
      assert.match(
        jr,
        /Ignite phase[\s\S]*Day 1 of 14[\s\S]*2 of 3 done[\s\S]*Week 1[\s\S]*Why motivation fades[\s\S]*Weigh-in[\s\S]*A note from your coach/i,
      );
      await shot(b, "pkg-journey");
      await closeSheets(b);
    },
  );
  await step(
    "the coach sees both steps done and the reflection the client sent",
    async () => {
      await until(
        "the client's copy with two steps done and the reflection",
        async () => {
          const { data } = await admin.from("coach_status").select("data");
          return (
            data.length === 1 &&
            Object.keys(data[0].data.pkr || {}).length === 1 &&
            Object.keys(data[0].data.calr || {}).length === 1
          );
        },
      );
      await openClient(a);
      await a.waitForFunction(
        () =>
          /Ignite phase/.test(
            document.querySelector("#chPkg")?.textContent || "",
          ),
        null,
        { timeout: 15000 },
      );
      // a package is a slim strip under the client's header
      assert.match(
        await text(a, "#chPkg"),
        /Ignite phase[\s\S]*Day 1 of 14 · 2 of 3 done/,
      );
      await shot(a, "pkg-client", true);
      const sent = (await admin.from("coach_status").select("data")).data[0]
          .data,
        pkgId = (
          await admin.from("coach_items").select("id").eq("kind", "package")
        ).data[0].id;
      assert.deepEqual(Object.keys(sent.pkg), [pkgId]);
      assert.match(JSON.stringify(sent.pkr), /wedding in June/);
      await closeSheets(a);
      await toLibrary(a);
      await a.click('[data-act="lbShelf"][data-s="pkgs"]');
      await a.click('#pkgList [data-act="lbGo"]:has-text("Ignite phase")');
      await a.waitForSelector(".pk-refl");
      assert.match(
        await text(a, ".pk-view"),
        /Bee[\s\S]*What made you start\?[\s\S]*wedding in June/,
      );
      await shot(a, "pkg-page", true);
      await openClient(a);
      await a.waitForSelector("#chPkg");
    },
  );
  await step("pausing stops it, stopping takes it away", async () => {
    await a.click('#chPkg [data-act="pkgClientMenu"]');
    await a.click('[data-act="pkgPause"]');
    await a.waitForFunction(
      () => /Paused/.test(document.querySelector("#chPkg")?.textContent || ""),
      null,
      { timeout: 15000 },
    );
    assert.match(await text(a, "#chPkg"), /Paused/);
    await a.click('#chPkg [data-act="pkgClientMenu"]');
    await a.click("#pkStop");
    await a.click('.toast [data-act="pkgStop"]');
    await until("the package taken back", async () => {
      const { data } = await admin
        .from("coach_item_sends")
        .select("item_id, direct");
      return data.length === 1;
    });
  });
  await step("no page errors", async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
  for (const id of people)
    await admin.auth.admin.deleteUser(id).catch(() => {});
}
for (const [s, n] of results) console.log(s, n);
const failed = results.filter((r) => r[0] === "FAIL").length;
console.log(
  failed
    ? `${failed} of ${results.length} steps failed`
    : `all ${results.length} steps passed`,
);
process.exit(failed ? 1 : 0);
