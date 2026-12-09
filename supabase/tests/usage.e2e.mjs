// End-to-end check of usage counts and feedback, in a real browser against the LOCAL Supabase:
// a new account finishes the first run; on the next visit it is asked once whether to share usage counts;
// saying yes counts a food logged, with nothing of the food; feedback goes from You; switching off deletes the counts.
//   cd supabase && npm run start && npm run test:usage
// SHOTS=<folder> saves the new sheets at 320 and 390 px wide, light and dark.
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
  ["vite", "build", "--outDir", "dist-local", "--logLevel", "error"],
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
const server = spawn("python3", ["-m", "http.server", "8765"], {
  cwd: web + "/dist-local",
  stdio: "ignore",
});
const APP = "http://127.0.0.1:8765/index.html";
await new Promise((r) => setTimeout(r, 1000));

const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const email = `usage-${Date.now()}@example.test`;
const { data: made, error: madeErr } = await admin.auth.admin.createUser({
  email,
  email_confirm: true,
});
if (madeErr) throw madeErr;
const uid = made.user.id;
const link = async () => {
  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
    options: { redirectTo: APP },
  });
  if (error) throw error;
  return data.properties.action_link;
};
const counts = async () =>
  Object.fromEntries(
    (
      (await admin.from("usage_daily").select("name, n").eq("user_id", uid))
        .data || []
    ).map((r) => [r.name, r.n]),
  );
const until = async (what, test, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (await test()) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("timed out waiting for: " + what);
};
const ready = async (pg) => {
  await pg.waitForSelector("nav.tabs .tab");
  await pg.waitForFunction(
    () =>
      !document.querySelector("#main .boot") &&
      document.querySelector("#main").children.length > 0,
  );
};
const closeSheets = async (pg) => {
  for (let i = 0; i < 6; i++) {
    if (await pg.locator('[data-act="celeNext"]').count())
      await pg.click('[data-act="celeNext"]');
    else if (await pg.locator(".sheet").count())
      await pg.keyboard.press("Escape");
    else break;
    await pg.waitForTimeout(300);
  }
};
const logFood = async (pg, q) => {
  await closeSheets(pg);
  await pg.click('.fab[data-act="add"], #chipAdd:not(.hide), .sb-log');
  await pg.click('#quickAdd .qa-t[data-to="add"]', { timeout: 1500 }).catch(() => {});
  await pg.fill("#q", q);
  await pg.click("#addList .res >> nth=0");
  await pg.click("#fdGo");
  await pg.waitForTimeout(600);
  await closeSheets(pg);
};
// counts wait up to 30 seconds on the device; leaving the page sends them at once
const sendNow = (pg) =>
  pg.evaluate(() => window.dispatchEvent(new Event("pagehide")));
const shots = process.env.SHOTS;
const shoot = async (pg, name) => {
  if (!shots) return;
  for (const w of [320, 390])
    for (const scheme of ["light", "dark"]) {
      await pg.setViewportSize({ width: w, height: 760 });
      await pg.emulateMedia({ colorScheme: scheme });
      await pg.waitForTimeout(250);
      await pg.screenshot({ path: `${shots}/${name}-${w}-${scheme}.png` });
    }
  await pg.setViewportSize({ width: 390, height: 844 });
  await pg.emulateMedia({ colorScheme: "light" });
};

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--no-sandbox"],
});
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
          .slice(0, 6)
          .join(" | "),
    ]);
  }
};
/* what a person sets is under Settings, reached from the You page */
const toSettings = async (pg, sec) => {
  await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
  await pg.click('[data-act="stOpen"]');
  await pg.click(`[data-act="stGo"][data-sec="${sec}"]`);
};
try {
  const pg = await (
    await browser.newContext({ viewport: { width: 390, height: 844 } })
  ).newPage();
  const errs = [];
  pg.on("pageerror", (e) => errs.push(String(e)));

  await step(
    "the first run does not ask about usage, and nothing is counted",
    async () => {
      await pg.goto(await link());
      await pg.waitForSelector("#hcGo");
      await pg.fill("#hcD", "03");
      await pg.fill("#hcM", "03");
      await pg.fill("#hcY", "1992");
      await pg.click("#hcGo");
      await pg.waitForSelector("#tgBody");
      await pg.click('#tgBody button:has-text("Male")');
      await pg.fill('[data-k="cm"]', "183");
      await pg.fill('[data-k="kg"]', "86");
      await pg.click('[data-act="saveTargets"]');
      await pg.waitForSelector("#obLinks");
      await closeSheets(pg);
      await logFood(pg, "banana");
      await pg.waitForTimeout(2000);
      assert.equal(
        await pg.locator('[data-act="useYes"]').count(),
        0,
        "not asked during the first run",
      );
      await sendNow(pg);
      await pg.waitForTimeout(800);
      assert.deepEqual(await counts(), {});
    },
  );

  await step("the next visit asks once, with No thanks beside it", async () => {
    await pg.reload();
    await ready(pg);
    await pg.waitForSelector('[data-act="useYes"]', { timeout: 6000 });
    const text = await pg.innerText(".sheet:last-of-type");
    assert.match(
      text,
      /Help shape Ember[\s\S]*Only counts, never what you log[\s\S]*Share counts[\s\S]*No thanks/,
    );
    await shoot(pg, "usage-ask");
    await pg.click('[data-act="useYes"]');
    await pg.reload();
    await ready(pg);
    await pg.waitForTimeout(2500);
    assert.equal(
      await pg.locator('[data-act="useYes"]').count(),
      0,
      "asked once, not on every visit",
    );
  });

  await step(
    "a food logged is counted as a count, with nothing of the food",
    async () => {
      await logFood(pg, "porridge");
      await sendNow(pg);
      await until(
        "counts on the server",
        async () => (await counts()).food_logged >= 1,
      );
      const c = await counts();
      assert.equal(c.food_logged, 1);
      assert.equal(c.app_open, 1, "one opening a day, however many reloads");
      const raw = JSON.stringify(
        (await admin.from("usage_daily").select("*").eq("user_id", uid)).data,
      );
      assert.ok(
        // the version is the commit the build came from, which can hold "86" or "183" by chance
        !/porridge|banana|86|183/.test(
          raw.replace(/"(user_id|version)":"[^"]*"/g, ""),
        ),
        "no food, weight or height in the rows",
      );
    },
  );

  await step("feedback is sent from You and kept for the owner", async () => {
    await closeSheets(pg);
    await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
    await pg.click('[data-act="feedback"]');
    await pg.waitForSelector("#fbBody");
    await shoot(pg, "feedback");
    await pg.click('[data-act="seg"][data-name="fbKind"][data-val="idea"]');
    await pg.fill("#fbBody", "A shortcut to log my usual breakfast");
    await pg.click('[data-act="fbContact"]');
    await pg.click("#fbGo");
    await until("the feedback row", async () => {
      const { data } = await admin
        .from("feedback")
        .select("kind, body, role, screen, contact")
        .eq("user_id", uid);
      return data && data.length === 1;
    });
    const { data } = await admin
      .from("feedback")
      .select("kind, body, role, screen, contact")
      .eq("user_id", uid);
    assert.deepEqual(data[0], {
      kind: "idea",
      body: "A shortcut to log my usual breakfast",
      role: "self",
      screen: "you",
      contact: true,
    });
  });

  await step(
    "switching off under Settings, Privacy and data deletes what was counted",
    async () => {
      await closeSheets(pg);
      await toSettings(pg, "priv");
      const sw = '#st-priv [data-act="stConsent"][data-k="useToggle"]';
      await pg.waitForSelector(sw);
      await shoot(pg, "your-data");
      assert.equal(await pg.getAttribute(sw, "aria-checked"), "true");
      await pg.click(sw);
      await until(
        "the counts gone",
        async () => Object.keys(await counts()).length === 0,
      );
      await closeSheets(pg);
      await logFood(pg, "apple");
      await sendNow(pg);
      await pg.waitForTimeout(1000);
      assert.deepEqual(await counts(), {}, "nothing more is counted");
    },
  );

  await step("a coach can send feedback from the Library", async () => {
    await closeSheets(pg);
    await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
    await pg.click('[data-act="modeGo"][data-m="coach"]');
    // the coach's first run opens the first time; this coach leaves it for later
    await pg.waitForSelector('[data-act="coachSetupLater"]');
    await pg.click('[data-act="coachSetupLater"]');
    await pg.waitForTimeout(400);
    await closeSheets(pg);
    await toLibrary(pg);
    await pg.waitForSelector('#main [data-act="feedback"]');
    await pg.click('#main [data-act="feedback"]');
    await pg.waitForSelector("#fbBody");
    assert.match(
      await pg.innerText(".sheet:last-of-type"),
      /Not shown to your clients/,
    );
  });

  await step("no page errors", async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
  await admin.auth.admin.deleteUser(uid).catch(() => {});
}
for (const [s, n] of results) console.log(s, n);
const failed = results.filter((r) => r[0] === "FAIL").length;
console.log(
  failed
    ? `${failed} of ${results.length} steps failed`
    : `all ${results.length} steps passed`,
);
process.exit(failed ? 1 : 0);
