// Groups and journeys between real accounts, in real browsers against the LOCAL Supabase: a coach makes a
// group and sets the January journey, posts a video, two clients are asked, one joins under a name of her
// choosing and one travels privately, a food logged moves the first along the route, the coach sees who
// opened the post, the reactions and the distance, and the client leaves.
//   cd supabase && npm run start && npm run test:groups:e2e      (SHOTS=<folder> saves pictures)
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
async function person(tag) {
  const email = `groups-${tag}-${Date.now()}@example.test`;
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
  await pg.waitForSelector("#hcGo", { timeout: 20000 });
  await pg.fill("#hcD", "03");
  await pg.fill("#hcM", "03");
  await pg.fill("#hcY", "1992");
  await pg.click("#hcGo");
  await pg.waitForSelector("#tgBody", { timeout: 20000 });
  await pg.click('#tgBody button:has-text("Female")');
  await pg.fill('#tgBody [data-k="cm"]', "168");
  await pg.fill('#tgBody [data-k="kg"]', "68");
  await pg.click('[data-act="saveTargets"]');
  await pg.waitForSelector("#obLinks");
  await pg.click('#obLinks [data-act="close"]');
  await pg.waitForTimeout(300);
  await clear(pg);
  return pg;
}
const shot = async (pg, name, desk) => {
  if (!process.env.SHOTS) return;
  const was = pg.viewportSize();
  const sizes = desk
    ? [
        [390, 844],
        [1280, 800],
        [1440, 900],
      ]
    : [
        [320, 700],
        [390, 844],
      ];
  for (const [width, height] of sizes)
    for (const colorScheme of ["light", "dark"]) {
      await pg.setViewportSize({ width, height });
      await pg.emulateMedia({ colorScheme });
      await pg.waitForTimeout(400);
      for (const [tag, top] of [
        ["", 0],
        ["-b", 99999],
      ]) {
        await pg.evaluate((y) => {
          const b = [...document.querySelectorAll(".sheet .sheet-b")].pop();
          (b || document.querySelector("#main")).scrollTop = y;
          document
            .querySelectorAll(".cd-main, main")
            .forEach((m) => (m.scrollTop = y));
        }, top);
        await pg.waitForTimeout(150);
        await pg.screenshot({
          path: `${process.env.SHOTS}/${name}-${width}-${colorScheme}${tag}.png`,
        });
      }
    }
  await pg.setViewportSize(was);
  await pg.emulateMedia({ colorScheme: "light" });
};
const text = async (pg, sel) =>
  (await pg.innerText(sel)).replace(/\s*\n+\s*/g, " | ");
const until = async (what, test, ms = 20000) => {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (await test()) return;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("timed out waiting for: " + what);
};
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
const iso = (d) =>
  d.getFullYear() +
  "-" +
  String(d.getMonth() + 1).padStart(2, "0") +
  "-" +
  String(d.getDate()).padStart(2, "0");
const daysAgo = (n) => iso(new Date(Date.now() - n * 864e5));
/* the coach makes an invitation; the client opens it, shares food and accepts */
async function link(coach, client, name) {
  await coach.click('[data-act="tab"][data-tab="clients"]').catch(() => {});
  await coach.click('[data-act="cgInvite"]');
  await coach.fill("#ciMe", "Coach Ann");
  await coach.fill("#ciName", name);
  await coach.click("#ciGo");
  await coach.waitForSelector("#ciOut .sq-code");
  const code = (await coach.innerText("#ciOut .sq-code")).trim();
  await closeSheets(coach);
  await client.goto(APP + "#coach=" + code.toLowerCase());
  await client.waitForSelector("#cjBody .banner", { timeout: 15000 });
  await client.click('[data-act="cgShare"][data-area="food"]');
  await client.fill("#cjName", name + " Real-Surname");
  await client.click("#cjGo");
  await client.waitForFunction(() => !document.querySelector("#cjBody"));
  await closeSheets(client);
}

try {
  const a = await person("ann"); // the coach
  const b = await person("bee");
  const d = await person("dee");
  await step("a coach links two clients", async () => {
    await a.click("#chipYou");
    await a.click('[data-act="modeGo"][data-m="coach"]');
    await a.waitForSelector('[data-act="coachSetupLater"]');
    await a.click('[data-act="coachSetupLater"]');
    await a.waitForFunction(() => !document.querySelector(".sheet"));
    await link(a, b, "Bee");
    await link(a, d, "Dee");
    await a.reload();
    await a.waitForSelector('[data-act="coClient"][data-id^="u:"] >> nth=1', {
      timeout: 20000,
    });
  });

  await step(
    "the Library leads to Groups, which starts with a January journey; nobody is ranked",
    async () => {
      await a.click('[data-act="tab"][data-tab="library"]');
      await a.click('[data-act="tab"][data-tab="groups"]');
      await a.waitForSelector('[data-act="grNew"][data-jan="1"]');
      assert.match(
        await text(a, "#main"),
        /Start your first group[\s\S]*Nobody is ranked/,
      );
      await shot(a, "gr-coach-empty", true);
      await a.click('[data-act="grNew"][data-jan="1"]');
      assert.equal(await a.inputValue("#grN"), "January reset");
      assert.match(
        await text(a, ".sheet >> nth=-1"),
        /keep health conditions out of it/,
      );
      await a.click('[data-act="grPickOne"] >> nth=0');
      await a.click('[data-act="grPickOne"] >> nth=1');
      await a.click('[data-act="grSave"]');
      // the journey sheet follows, set to the January template
      await a.waitForSelector("#gcN");
      assert.equal(
        await a.inputValue("#gcN"),
        "The Wild Atlantic Way, 28 days",
      );
      assert.equal(await a.inputValue("#gcF"), "1800");
      assert.equal(
        await a.locator('[data-act="grChCount"][aria-pressed="true"]').count(),
        4,
      );
      assert.match(
        await text(a, ".sheet >> nth=-1"),
        /Weight lost and calories under target are never counted/,
      );
      await shot(a, "gr-coach-journey-sheet");
      await a.fill("#gcS", daysAgo(3)); // started three days ago, so today counts
      await a.click('[data-act="grChSave"]');
      await a.waitForSelector("#grJourney");
      assert.match(
        await text(a, "#grJourney"),
        /The Wild Atlantic Way[\s\S]*Day 4 of 28[\s\S]*finish at 1,800 km/,
      );
      const { data } = await admin.from("coach_groups").select("challenge");
      assert.equal(data[0].challenge.counts, 15);
    },
  );

  await step(
    "the coach posts a video by link; the feed says who has seen it",
    async () => {
      await a.fill(
        "#gpT",
        "Welcome, everyone. Every habit you keep moves you along the coast.",
      );
      await a.fill("#gpU", "https://youtu.be/abc123");
      await a.fill("#gpN", "Week one: how the journey works");
      await a.click('[data-act="grPost"]');
      await a.waitForSelector(".gr-post");
      assert.match(
        await text(a, ".gr-post"),
        /Welcome, everyone[\s\S]*Week one: how the journey works[\s\S]*youtu\.be[\s\S]*Seen by 0 of 0/,
      );
      assert.match(await text(a, "#main"), /Members[\s\S]*Not answered/);
    },
  );

  await step(
    "the client is asked in her Coach space, is told what others see, and joins under her own name",
    async () => {
      await b.reload();
      await b.waitForSelector("#brandTag[data-act='coachSpace']", {
        timeout: 20000,
      });
      await b.click("#brandTag");
      await b.waitForSelector('[data-act="grInvite"]', { timeout: 20000 });
      assert.match(
        await text(b, '[data-act="grInvite"]'),
        /You are invited: January reset/,
      );
      await b.click('[data-act="grInvite"]');
      const s = await text(b, ".sheet >> nth=-1");
      assert.match(
        s,
        /Others in the group see the name you choose, your marker on the map and how you travel this week\. Nothing else about you: not your real name, food, weight or photos/,
      );
      assert.match(s, /Coach Ann also sees how far you go each day/);
      assert.equal(
        await b.inputValue("#gjN"),
        "",
        "her name is not filled in for her",
      );
      assert.equal(
        await b.getAttribute("#gjP", "aria-pressed"),
        "false",
        "nothing ticked",
      );
      await shot(b, "gr-client-invite");
      await b.fill("#gjN", "Bee");
      await b.click('[data-act="grJoin"]');
      await b.waitForSelector("#grBody .gr-post", { timeout: 20000 });
      assert.match(
        await text(b, "#grBody"),
        /The Wild Atlantic Way, 28 days[\s\S]*km of 1,800[\s\S]*Welcome, everyone/,
      );
      await b.click('#grBody [data-act="grReact"][data-k="flame"]');
      await b.waitForSelector(
        '#grBody [data-act="grReact"][data-k="flame"].on',
      );
    },
  );

  await step(
    "the second client joins and travels privately; the first never sees her",
    async () => {
      await d.reload();
      await d.waitForSelector("#brandTag[data-act='coachSpace']", {
        timeout: 20000,
      });
      await d.click("#brandTag");
      await d.waitForSelector('[data-act="grInvite"]', { timeout: 20000 });
      await d.click('[data-act="grInvite"]');
      await d.fill("#gjN", "D");
      await d.click("#gjP");
      await d.click('[data-act="grJoin"]');
      await d.waitForSelector("#grBody .gr-post", { timeout: 20000 });
      await closeSheets(b);
      await b.click('[data-act="grClient"]');
      await b.waitForSelector("#grBody .jmap");
      await until("the private member counted", async () =>
        /1 more travelling privately/.test(await text(b, "#grBody")),
      );
      const seen = await text(b, "#grBody");
      assert.match(seen, /1 more travelling privately/);
      assert.doesNotMatch(seen, /Real-Surname|Dee/);
    },
  );

  await step(
    "a food logged moves her along: the database counts 10 km, and Today shows the journey",
    async () => {
      await closeSheets(b);
      await b.click(".fab");
      await b.fill("#q", "banana");
      await b.click("#addList .res >> nth=0");
      await b.click("#fdGo");
      await clear(b);
      await closeSheets(b);
      await until("the day on the server", async () => {
        const { data } = await admin
          .from("coach_group_days")
          .select("km, kept, day");
        return data.some(
          (r) => r.day === daysAgo(0) && r.km === 10 && r.kept === 1,
        );
      });
      await b.reload();
      await b.waitForSelector(".gr-today", { timeout: 20000 });
      assert.match(
        await text(b, ".gr-today"),
        /The Wild Atlantic Way, 28 days \| 10 km · Slea Head in 440 km · on foot today/,
      );
      await b.click(".gr-today");
      await b.waitForSelector("#grBody .jm-today");
      assert.match(
        await text(b, "#grBody"),
        /10 \| km of 1,800[\s\S]*Next: Slea Head, 440 km on[\s\S]*Today so far \| On foot/,
      );
      await shot(b, "gr-client-group");
      // her own journey as a picture: her distance and how she travelled, nothing of anyone else's
      const [dl] = await Promise.all([
        b.waitForEvent("download"),
        b.click('#grBody [data-act="grShare"]'),
      ]);
      assert.equal(dl.suggestedFilename(), "ember-journey.png");
    },
  );

  await step(
    "the coach sees who opened it, the reaction, each member's distance, and who travels privately",
    async () => {
      await a.reload();
      await a.waitForSelector('[data-act="tab"][data-tab="library"]', {
        timeout: 20000,
      });
      await a.click('[data-act="tab"][data-tab="library"]');
      await a.click('[data-act="tab"][data-tab="groups"]');
      await a.waitForSelector('[data-act="grOpen"]', { timeout: 20000 });
      await a.click('[data-act="grOpen"]');
      await a.waitForSelector(".gr-post");
      await until("seen by both", async () =>
        /Seen by 2 of 2/.test(await text(a, ".gr-post")),
      );
      const page = await text(a, "#main");
      assert.match(
        page,
        /Bee[\s\S]*Bee Real-Surname[\s\S]*10 km · 1 day counted/,
      );
      assert.match(page, /Travels privately/);
      assert.equal(
        await a.locator('.gr-post span.gr-rx[title="Fire"]').count(),
        1,
      );
      await shot(a, "gr-coach-group", true);
    },
  );

  await step("the coach's Settings page has a card for groups", async () => {
    await a.click('[data-act="tab"][data-tab="clients"]');
    await a.click('[data-act="tab"][data-tab="settings"]');
    await a.waitForSelector("#setGroups");
    assert.match(
      await text(a, "#setGroups"),
      /Groups and journeys \| Groups \| 1 \| Journeys under way \| 1/,
    );
  });

  await step("leaving takes her days and her reaction with her", async () => {
    await b.click('#grBody [data-act="grLeave"]');
    await b.click('.sheet [data-act="grNo"]');
    await until(
      "her days gone",
      async () =>
        !(await admin.from("coach_group_days").select("km")).data.length,
    );
    assert.deepEqual(
      (await admin.from("coach_group_reacts").select("kind")).data,
      [],
    );
  });

  await step(
    "when the journey is over the coach alone sees how it went",
    async () => {
      const { data } = await admin.from("coach_groups").select("id, challenge");
      const ch = { ...data[0].challenge, start: daysAgo(40) };
      await admin
        .from("coach_groups")
        .update({ challenge: ch })
        .eq("id", data[0].id);
      await a.reload();
      await a.waitForSelector('[data-act="tab"][data-tab="library"]', {
        timeout: 20000,
      });
      await a.click('[data-act="tab"][data-tab="library"]');
      await a.click('[data-act="tab"][data-tab="groups"]');
      await a.click('[data-act="grOpen"]');
      await a.waitForSelector("#grSum");
      assert.match(
        await text(a, "#grSum"),
        /How it went \| Reached the finish \| 0 \| Stopped more than three days before the end \| 0 \| Joined but never set off \| 1 \| D \| Said no when asked \| 1/i,
      );
      await shot(a, "gr-coach-over", true);
    },
  );

  await step(
    "a sample group of sample clients shows a journey under way, marked Sample",
    async () => {
      const s = await person("sam");
      await s.click("#chipYou");
      await s.click('[data-act="modeGo"][data-m="coach"]');
      await s.waitForSelector('[data-act="coachSetupLater"]');
      await s.click('[data-act="coachSetupLater"]');
      await s.waitForFunction(() => !document.querySelector(".sheet"));
      if (!(await s.locator('[data-act="coDropSamples"]').count()))
        await s.click('[data-act="coDemoOn"]');
      await s.click('[data-act="tab"][data-tab="library"]');
      await s.click('[data-act="tab"][data-tab="groups"]');
      await s.click('[data-act="grOpen"][data-id="sample"]');
      await s.waitForSelector("#grJourney");
      const page = await text(s, "#main");
      assert.match(
        page,
        /January reset \(Sample\)[\s\S]*A sample group of your sample clients, with invented posts and an invented journey/,
      );
      assert.equal(
        await s.locator('[data-act="grPost"]').count(),
        0,
        "nothing can be posted to a sample",
      );
      await shot(s, "gr-sample", true);
    },
  );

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
