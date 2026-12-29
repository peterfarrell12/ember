// Coaching between two real accounts, in two real browsers against the LOCAL Supabase: a coach invites a
// client, the client chooses what to share, the coach sees that and only that, looks at the client's app
// read-only, sets targets the client accepts, they exchange messages, and the client pauses and ends it.
//   cd supabase && npm run start && npm run test:coach
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { createHandler as autoHandler } from "../functions/automations/handler.js";
import { makeDb as autoDb } from "../functions/automations/db.js";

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
/* on a phone the coach's bar is Command, Clients, Add, Messages, More: the list of clients is one tab and
   the day (Needs you, the board) another; the device-only frame has the one Clients tab for both */
const toClients = async (pg) => {
  await pg.waitForSelector('nav.tabs [data-tab="clients"]', { timeout: 20000 });
  await pg.click('nav.tabs [data-tab="clients"]');
};
const toHome = async (pg) => {
  await pg.waitForSelector('nav.tabs [data-tab="clients"]', { timeout: 20000 });
  await pg.click((await pg.locator('nav.tabs [data-tab="home"]').count()) ? 'nav.tabs [data-tab="home"]' : 'nav.tabs [data-tab="clients"]');
};
/* something under More on a phone (a tile), or on the page already open */
const viaMore = async (pg, sel) => {
  if (!(await pg.locator(sel).first().isVisible().catch(() => false)) && (await pg.locator('nav.tabs [data-tab="more"]').count()))
    await pg.click('nav.tabs [data-tab="more"]');
  await pg.click(sel);
};
/* an invitation: from the Add button in the bar where no "Invite a client" is on the page */
const invite = async (pg) => {
  if (await pg.locator('[data-act="cgInvite"]').first().isVisible().catch(() => false)) return pg.click('[data-act="cgInvite"]');
  await pg.click('nav.tabs [data-act="coAdd"]');
  // Add a client opens the invitation straight away (one screen); an older sheet asked which way first
  await pg.waitForSelector('#ciFirst, [data-act="coAddVia"][data-to="cgInvite"]');
  if (!(await pg.locator('#ciFirst').count())) await pg.click('[data-act="coAddVia"][data-to="cgInvite"]');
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
const people = [];
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--no-sandbox"],
});
// the question about sharing usage (usage.e2e.mjs checks it) is marked as asked, so it does not cover these screens
const quietContext = async (o) => {
  const ctx = await browser.newContext(o);
  // this run holds the older Sales and Marketing screens to what they do, for as long as ?try=off goes back to them
  await ctx.addInitScript(() => {
    localStorage.setItem("ember:salesNew", "0");
    localStorage.setItem("ember:marketingNew", "0");
  });
  await ctx.addInitScript(() => {
    // once per tab, so a device the app has wiped (signing out, deleting the account) stays wiped
    if (sessionStorage.getItem("quiet")) return;
    sessionStorage.setItem("quiet", "1");
    localStorage.setItem("ember:usage:asked", "1");
  });
  return ctx;
};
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
/* on a phone a form of four or more questions goes one question a screen (08m-forms.js): Next until question i shows */
const showQ = async (pg, i) => {
  for (let n = 0; n < 40 && (await pg.locator(".sheet .fq-st").count()); n++) {
    if (await pg.locator(`.sheet .fq-st[data-st="${i}"]`).isVisible()) return;
    await pg.click("#ckGo");
  }
};
/* then on through what is left to Send */
const sendForm = async (pg) => {
  for (let n = 0; n < 40 && (await pg.locator("#fmStepN").count()) && !/^Send/.test(await pg.innerText("#ckGo")); n++)
    await pg.click("#ckGo");
  await pg.click("#ckGo");
};
const closeSheets = async (pg) => {
  for (let i = 0; i < 6 && (await pg.locator(".sheet").count()); i++) {
    await pg.keyboard.press("Escape");
    await pg.waitForTimeout(300);
  }
};
/** A check-in in review is a page by area: walk every area on its rail and end on the reply, giving all it read. */
const ckrRead = async (pg) => {
  await pg.waitForSelector("#ckrBody", { timeout: 15000 });
  await pg.waitForSelector("#ckReply");
  // one screen: the check-in in its panel, and the week beside it on the client's own page
  // the panel names the check-in by its kind and day; whose it is, is the page it is on
  return [await pg.innerText("#ccSw"), await text(pg, "#ckrBody"), await text(pg, "#ccBody")].join(" | ");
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
  // no service worker: it would stand between the page and the test's stand-in for the automations function
  const pg = await (
    await quietContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" })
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
  await toClients(pg);
  await pg.waitForSelector('[data-act="coClient"][data-id^="u:"]', {
    timeout: 20000,
  });
  await toClients(pg);
  await pg.click('[data-act="coClient"][data-id^="u:"]');
  await pg.waitForSelector("#ccBody");
};

/** A section that sits inside one of the seven tabs: its tab first, then its own button. */
const SEC_IN = { ck: "over", sum: "prog", well: "prog", habits: "prog", files: "notes", bill: "notes" };
const sec = async (pg, t) => {
  await pg.click(`[data-act="ccTab"][data-t="${SEC_IN[t]}"]`);
  await pg.click(`[data-act="ccSub"][data-t="${t}"]`);
};

try {
  const a = await person("ann"); // the coach
  // the automations server function is not served here: the test answers the coach's app with the same
  // handler and tables, so what the function does with the real database is checked too
  const autos = autoHandler({ db: autoDb(admin) });
  const autoLog = [];
  await a.route("**/functions/v1/automations", async (route) => {
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 200, headers: cors, body: "ok" });
    const token = (route.request().headers().authorization || "").replace(/^Bearer\s+/i, "");
    let r;
    try {
      r = await autos.handle({ token });
    } catch (e) {
      r = { status: 500, body: { error: { code: "server", message: String((e && e.message) || e) } } };
    }
    autoLog.push(r.status + " " + JSON.stringify(r.body));
    return route.fulfill({ status: r.status, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify(r.body) });
  });
  const b = await person("bee"); // the client
  let code = "";
  await step(
    "anyone signed in can open the coach view and make an invitation with a code",
    async () => {
      await a.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
      await a.click('[data-act="modeGo"][data-m="coach"]');
      // the first time in, the coach's first run opens, asking for the coach terms; this coach leaves it for later
      await a.waitForSelector("#csRun #csTerms");
      assert.match(await text(a, "#csRun"), /Coaching on Ember[\s\S]*terms for coaches/);
      await a.click('[data-act="coachSetupLater"]');
      await a.waitForFunction(() => !document.querySelector("#csRun") && !document.querySelector(".sheet"));
      await a.waitForSelector('[data-act="cgInvite"]');
      assert.equal(
        await a.locator('[data-act="catalogue"]').count(),
        0,
        "the sample coach catalogue stays off",
      );
      await a.click('[data-act="cgInvite"]');
      await a.fill("#ciMe", "Coach Ann");
      await a.fill("#ciFirst", "Bee");
      // Your automations opens over the form, and putting it away finds the form as it was (Cillian's call, 9 Dec)
      await a.click('#ciNext [data-act="ciRules"]');
      await a.waitForSelector("#rulesBody");
      await a.click('.scrim:last-child .sheet-h [data-act="close"]');
      await a.waitForSelector("#ciFirst");
      assert.equal(await a.inputValue("#ciFirst"), "Bee");
      assert.equal(await a.inputValue("#ciMe"), "Coach Ann");
      await a.click("#ciGo");
      await a.waitForSelector("#ciOut .sq-code");
      code = (await a.innerText("#ciOut .sq-code")).trim();
      assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/);
      await closeSheets(a);
      // with nobody accepted yet, the first page has one line for the invitations that wait; it opens them, each with its code
      assert.match(await text(a, "#fdCard"), /1 invitation waiting \| Sent, not accepted yet/);
      await a.click('#fdCard [data-act="dhInvites"]');
      assert.match(await text(a, ".sheet >> nth=-1"), /Invitations waiting[\s\S]*Bee[\s\S]*Code /);
      await closeSheets(a);
      await toClients(a);
      assert.equal(
        await a.locator('[data-act="coClient"][data-id^="u:"]').count(),
        0,
        "no client until they accept",
      );
    },
  );
  await step(
    "the invite link shows who it is from; nothing is shared unless the client switches it on",
    async () => {
      // something in the diary first, so there is something to share
      await b.click('.fab[data-act="add"], #chipAdd:not(.hide), .sb-log');
      await b.click('#quickAdd .qa-t[data-to="add"]', { timeout: 1500 }).catch(() => {});
      await b.fill("#q", "banana");
      await b.click("#addList .res >> nth=0");
      await b.click("#fdGo");
      await clear(b);
      await closeSheets(b);
      await b.goto(APP + "#coach=" + code.toLowerCase());
      await b.waitForSelector("#cjBody .banner", { timeout: 15000 });
      assert.match(await text(b, "#cjBody"), /Coach Ann has invited you/);
      assert.equal(await b.inputValue("#cjCode"), code);
      assert.equal(
        await b
          .locator('#cjBody [data-act="cgShare"][aria-pressed="true"]')
          .count(),
        0,
        "every area starts off",
      );
      assert.match(
        await text(b, "#cjBody"),
        /They never see anything else, they cannot change your diary, and progress photos are not included/,
      );
      await b.click('[data-act="cgShare"][data-area="food"]');
      await b.click('[data-act="cgShare"][data-area="training"]');
      await b.fill("#cjName", "Bee");
      await b.click("#cjGo");
      await b.waitForFunction(() => !document.querySelector("#cjBody"));
      await closeSheets(b);
      await b.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
      assert.match(
        await text(b, "#main"),
        /Your coach: Coach Ann \| Sees your food and training/,
      );
    },
  );
  await step(
    "the coach sees the client with what is shared, and nothing of what is not",
    async () => {
      await until("the client's copy on the server", async () => {
        const { data } = await admin.from("coach_status").select("data");
        return data.length === 1 && data[0].data.st.logged7 === 1;
      });
      const sent = (await admin.from("coach_status").select("data")).data[0]
        .data;
      assert.equal(sent.st.kg, undefined, "weight was not sent");
      assert.equal(sent.view.profile.wts, undefined);
      assert.equal(sent.view.profile.age, undefined);
      await openClient(a);
      const seen = await text(a, "#ccBody");
      assert.match(
        seen,
        /Shares food and training\. Not shared: weight and recovery\./,
      );
      assert.doesNotMatch(seen, /86 kg|@|example\.test/);
      await sec(a, "sum");
      const stand = await text(a, "#ccBody");
      assert.match(stand, /Nutrition \| [\s\S]*kcal a day[\s\S]*1 of 7 days logged/);
      assert.doesNotMatch(stand, /86 kg|@|example\.test/);
      await a.click('[data-act="ccTab"][data-t="over"]');
    },
  );
  await step(
    "see their app: the client's own Today, read-only, and nothing the coach taps there is saved anywhere",
    async () => {
      const coachDays = JSON.stringify(await docs(people[0], "days"));
      const clientDays = JSON.stringify(await docs(people[1], "days"));
      const coachProfile = JSON.stringify(await docs(people[0], "profile"));
      await a.click('[data-act="coViewAs"]');
      await a.waitForSelector(".banner.demo");
      assert.match(
        await text(a, ".banner.demo"),
        /Bee's app\. A read-only copy of what they share with you\. Nothing you tap here is saved or sent/,
      );
      // Overview has no diary: what they ate is on their Nutrition
      await a.click('.tabs [data-tab="nutrition"]');
      assert.match(await text(a, "#main"), /Banana/);
      // tap about as the coach might: add water, log a food
      await a.click('.fab[data-act="add"], #chipAdd:not(.hide), .sb-log');
      await a.click('#quickAdd .qa-t[data-to="add"]', { timeout: 1500 }).catch(() => {});
      await a.fill("#q", "banana");
      await a.click("#addList .res >> nth=0");
      await a.click("#fdGo");
      await clear(a);
      await closeSheets(a);
      await a.waitForTimeout(1500);
      await a.click('[data-act="previewOff"]');
      await a.waitForSelector("#ccBody");
      assert.match(await text(a, "#ccBody"), /Shares food and training/);
      assert.equal(JSON.stringify(await docs(people[0], "days")), coachDays);
      assert.equal(JSON.stringify(await docs(people[1], "days")), clientDays);
      assert.equal(
        JSON.stringify(await docs(people[0], "profile")),
        coachProfile,
        "the coach's own profile was not overwritten with the client's",
      );
    },
  );
  await step(
    "targets the coach sets arrive as an offer; the client accepts, and the coach is told",
    async () => {
      await a.click('[data-act="ccTab"][data-t="food"]');
      await a.click('[data-act="coTargets"]');
      await a.fill("#ctK", "2100");
      await a.fill("#ctP", "140");
      await a.fill("#ctFi", "30");
      await a.fill("#ctW", "2500");
      await a.fill("#ctSa", "5");
      await a.fill("#ctCaf", "300");
      await a.click('[data-act="coTargetsSave"]');
      await until("the targets on the server", async () => {
        const { data } = await admin.from("coach_assign").select("data");
        return data.length === 1 && data[0].data.t && data[0].data.t.k === 2100;
      });
      const before = (await docs(people[1], "profile"))[0].data.t.k;
      assert.notEqual(
        before,
        2100,
        "nothing changed in the client's account yet",
      );
      await b.goto(APP + "#today");
      await b.reload();
      await b.waitForSelector('[data-act="cgOfferYes"][data-k="t"]', {
        timeout: 20000,
      });
      assert.match(
        await text(b, "#main"),
        /From your coach, Coach Ann \| New targets \| 2,100 kcal a day, 140 g protein, 30 g fibre, 2,500 ml water, at most 5 g salt, at most 300 mg caffeine\. Yours now/,
      );
      await b.click('[data-act="cgOfferYes"][data-k="t"]');
      await until(
        "the accepted targets in the client's account",
        async () => (await docs(people[1], "profile"))[0].data.t.k === 2100,
      );
      const t = (await docs(people[1], "profile"))[0].data.t;
      assert.deepEqual([t.p, t.fi, t.w, t.sa, t.caf, t.su], [140, 30, 2500, 5, 300, undefined]);
      assert.equal(t.c, Math.max(50, Math.round((2100 - 140 * 4 - t.f * 9) / 4 / 5) * 5), "carbohydrate is what is left");
      await until("the answer reaching the coach", async () => {
        const { data } = await admin.from("coach_status").select("data");
        return !!(data[0] && data[0].data.resp && data[0].data.resp.t);
      });
      await openClient(a);
      assert.match(await text(a, "#ccBody"), /The targets you sent: accepted/);
    },
  );
  await step("messages go both ways", async () => {
    await a.click('[data-act="ccTab"][data-t="notes"]');
    await a.click('#ccBody [data-act="chat"]');
    await a.fill("#chT", "How did the session go?");
    await a.click('[data-act="chatGo"]');
    await until("the coach's message on the server", async () => {
      const { data } = await admin.from("coach_messages").select("body");
      return data.length === 1 && data[0].body === "How did the session go?";
    });
    await a.waitForFunction(
      () =>
        /How did the session go\?/.test(
          document.querySelector("#chBody").innerText,
        ),
      null,
      { timeout: 10000 },
    );
    await b.reload();
    await b.waitForSelector("nav.tabs .tab");
    await b.waitForTimeout(2500);
    await closeSheets(b);
    await b.click('.tabs [data-tab="hub"]'); // messages open from Hub
    await b.click("#hubMsgs");
    await b.waitForSelector("#chBody");
    assert.match(await text(b, "#chBody"), /How did the session go\?/);
    await b.fill("#chT", "Well, thanks");
    await b.click('[data-act="chatGo"]');
    await until("the client's reply on the server", async () => {
      const { data } = await admin.from("coach_messages").select("body");
      return data.some((m) => m.body === "Well, thanks");
    });
    // the coach still has the conversation open: the reply shows there without a reload
    await a.waitForFunction(
      () => /Well, thanks/.test(document.querySelector("#chBody").innerText),
      null,
      { timeout: 12000 },
    );
    await closeSheets(a);
    await closeSheets(b);
  });
  await step(
    "a check-in from the coach's own form: they build it, set it, the client's figures fill in, and the reply comes back",
    async () => {
      await openClient(a);
      await sec(a, "ck");
      await a.click('[data-act="cgCkForm"][data-kind="ck"]');
      // the coach builds their own form: Ember's starter, cut down and reworded
      await a.click('.sheet >> nth=-1 >> [data-act="cfNew"][data-kind="checkin"]');
      await a.fill("#feTitle", "Ann's Friday check-in");
      await a.fill("#feQ0", "How was the week?");
      await a.fill("#feQ1", "What got in the way?");
      for (let i = 0; i < 4; i++)
        await a.click('[data-act="feDel"][data-i="2"]');
      await a.click('[data-act="feAdd"]');
      await a.fill("#feQ2", "Waist");
      await a.selectOption("#feK2", "meas");
      await shot(a, "coach-form-builder", true);
      await a.click('[data-act="cfSave"]');
      await until(
        "the form kept with the coach's documents",
        async () => (await docs(people[0], "forms")).length === 1,
      );
      // back in the picker underneath, with the new form already chosen
      await a.waitForFunction(() => !document.querySelector("#feTitle"));
      assert.equal(
        await a.locator("#ckPick option:checked").innerText(),
        "Ann's Friday check-in",
      );
      await a.selectOption("#ckWd", "0");
      // due on Monday from midnight, so the client has it whatever day and hour the test runs
      await a.fill("#ckTm", "00:00");
      await shot(a, "coach-set-checkin", true);
      await a.click('[data-act="cgCkFormSave"]');
      await until("the questions on the server", async () => {
        const { data } = await admin.from("coach_assign").select("data");
        const ck = data[0].data.checkin;
        return !!(ck && ck.form && ck.form.qs.length === 3 && ck.every === 1);
      });
      await closeSheets(a);
      // the coach changes the form on the Forms page: Ember asks before sending the new questions to Bee, who has it
      await a.evaluate(() =>
        document.body.insertAdjacentHTML("beforeend", '<button id="__forms" data-act="cfForms">Forms</button>'),
      );
      await a.click("#__forms");
      await a.click('#fmL-checkin [data-act="cfEdit"]');
      await a.fill("#feQ0", "How was your week?");
      await a.click('[data-act="cfSave"]');
      await a.waitForSelector("#fmUpdGo");
      assert.match(await text(a, ".sheet >> nth=-1"), /Update it for 1 client\?[\s\S]*Bee has Ann's Friday check-in/);
      await a.click("#fmUpdGo");
      await until("the new questions on the server, on the same day", async () => {
        const { data } = await admin.from("coach_assign").select("data");
        const ck = data[0].data.checkin;
        return !!(ck && ck.form.qs[0].t === "How was your week?" && ck.wd === 0);
      });
      // Done went back to the list (the form saved as the coach worked): open it again to see who has it
      if (!(await a.locator('[data-act="fmTab"][data-t="who"]').count()))
        await a.click('#fmL-checkin [data-act="cfEdit"]');
      await a.click('[data-act="fmTab"][data-t="who"]');
      assert.match(await text(a, "#fmWho"), /Bee[\s\S]*This form, every week (from|on) Monday[\s\S]*Has it/);
      await b.goto(APP + "#today");
      await b.reload();
      await b.waitForSelector('[data-act="cgCheckin"]', { timeout: 20000 });
      await b.click('[data-act="cgCheckin"]');
      const form = await text(b, ".sheet >> nth=-1");
      // nothing logged in the seven days before today, so no card of figures is drawn
      assert.equal(await b.locator("#ck3Pull").count(), 0);
      assert.match(
        form,
        /Ann's Friday check-in[\s\S]*Your week[\s\S]*Photos[\s\S]*Measurements[\s\S]*How was your week\?[\s\S]*What got in the way\?/i,
      );
      assert.match(form, /Only figures from what you share with Coach Ann are sent with your answers/);
      assert.doesNotMatch(
        form,
        /Weight \||Recovery today/,
        "figures from areas that are not shared stay out",
      );
      await b.click("#ckGo");
      assert.equal(
        (await admin.from("coach_checkins").select("id")).data.length,
        0,
        "a needed question left empty stops it being sent",
      );
      await b.click('#ckA0 [data-v="8"]');
      await b.fill("#ckA1", "Good, three sessions done");
      await shot(b, "client-checkin");
      // three steps: the week, photos (none this week), then the measurement the coach asks for
      await b.click("#ckGo");
      await b.click("#ckGo");
      await b.waitForSelector("#ckA2", { state: "visible" });
      assert.match(await text(b, "#ck3"), /They stay with you: you do not share weight with Coach Ann/);
      await b.fill("#ckA2", "84.5");
      await b.click("#ckGo");
      await until(
        "the check-in on the server",
        async () =>
          (await admin.from("coach_checkins").select("id")).data.length === 1,
      );
      await b.waitForFunction(() => !document.querySelector(".sheet"));
      assert.equal(
        await b.locator('[data-act="cgCheckin"]').count(),
        0,
        "asked once a week",
      );
      // the measurement asked for in the form is kept with the client's own, and is not shared without weight
      await until("the measurement in the client's own profile", async () => {
        const meas = ((await docs(people[1], "profile"))[0] || { data: {} }).data.meas;
        return !!(meas && meas[0] && meas[0].v.Waist === 84.5);
      });
      // it shows in the coach's inbox on the Clients screen, and opens from there
      await closeSheets(a);
      await a.reload();
      await toHome(a);
      await a.waitForSelector('[data-act="cgInboxOpen"]:not([data-link^="sample:"])', { timeout: 20000 });
      // from the weekly review day Needs you holds more than one area, so a row names its area after the name
      assert.match(
        await text(a, "#main"),
        /Needs you[\s\S]*Bee \|(?: Clients \|)? Ann's Friday check-in, week of[^|]*\|(?: [^|]* \|)* Review/,
      );
      await shot(a, "coach-clients-inbox", true);
      await a.click('[data-act="cgInboxOpen"]:not([data-link^="sample:"])');
      await a.waitForSelector("#ckrBody", { timeout: 15000 });
      await shot(a, "coach-checkin-read", true);
      // a page by area: what they shared that week beside what they said, then the reply
      const got = await ckrRead(a);
      assert.match(got, /^\s*Bee\b[\s\S]{0,60}Check-in, \d+ \w+/);
      assert.match(got, /How was your week\? \| 8/);
      assert.match(got, /Good, three sessions done/);
      assert.match(got, /Waist \| 84\.5 cm/);
      assert.match(got, /Bee does not share weight with you\./, "weight is not shared, and the page says so");
      // the week beside it is the seven days before the check-in came in, and says what is not shared
      assert.match(got, /Week at a glance[\s\S]*Steps \| Not shared \| Sleep \| Not shared/);
      // Bee joined today: the days before that are not held against them
      assert.doesNotMatch(got, /Food logged on \d of the last 7 days|No food logged this week/);
      assert.match(got, /What stands out \| Nothing to count yet for these seven days\./);
      assert.match(got, /Your reply/);
      await a.fill("#ckReply", "Strong week. Same again.");
      await a.fill("#ckRec", "not a link");
      await a.click("#ckSend");
      assert.equal(await a.locator("#ckReply").count(), 1, "a recording link that is not a link stops the reply");
      await a.fill("#ckRec", "https://example.com/rec/1");
      await a.click("#ckSend");
      await until("the reply on the server", async () => {
        const { data } = await admin.from("coach_checkins").select("feedback");
        return data[0].feedback === "Strong week. Same again.\n\nRecording: https://example.com/rec/1";
      });
      await closeSheets(a);
      await b.reload();
      // the reply is a card on Today that opens the Feedback page
      await b.waitForSelector("#fbReady", { timeout: 20000 });
      assert.match(await text(b, "#fbReady"), /From your coach, Coach Ann \| Feedback on your check-in \| Ready \| Strong week\. Same again\./);
      await b.click('#fbReady [data-act="ckFb"]');
      await b.waitForSelector("#fbPage");
      assert.match(
        await text(b, "#fbPage"),
        /Strong week\. Same again\.[\s\S]*Your coach's recording \| Opens on example\.com, outside Ember\./,
      );
      assert.equal(
        await b.getAttribute('#fbPage a:has-text("Your coach\'s recording")', "href"),
        "https://example.com/rec/1",
      );
      await closeSheets(b);
      assert.equal(await b.innerText("#brandTag"), "Coach Ann");
      assert.equal(
        (await admin.from("coach_status").select("data")).data[0].data.view
          .profile.meas,
        undefined,
        "measurements are not sent while weight is not shared",
      );
    },
  );
  await step(
    "phases, habits, supplements, steps and the vault: the coach sets them and the client finds them in their Coach space",
    async () => {
      const set = async (part, test) =>
        until(part + " on the server", async () => {
          const { data } = await admin.from("coach_assign").select("data");
          return !!(data[0].data[part] && test(data[0].data[part]));
        });
      await openClient(a);
      // the roadmap is a section of its own (08vr-roadmap.js)
      await a.click('[data-act="ccTab"][data-t="road"]');
      await a.click('[data-act="rmEdit"]');
      assert.equal(await a.inputValue("#rmN0"), "Ignite");
      await a.fill("#rmk0", "2200");
      await a.fill("#rmsteps0", "8000");
      await shot(a, "coach-phases-edit", true);
      await a.click('[data-act="rmSave"]');
      await set("phases", (p) => p.list.length === 3 && p.list[0].k === 2200);
      await sec(a, "habits");
      await a.click('#cvHab [data-act="coHabits"]');
      // one at a time in the habit form: the four mindful eating starters, every day and ongoing
      for (const n of [
        "Sit down for one meal without a screen",
        "Pause halfway through a meal",
        "Eat something you enjoy, on purpose",
        "Drink a glass of water with each meal",
      ]) {
        await a.click(`[data-act="hbNew"][data-n="${n}"]`);
        await a.click('[data-act="hbDone"]');
      }
      await a.click('[data-act="hbSave"]');
      await set("habits", (h) => h.list.length === 4 && h.list.every((x) => Array.isArray(x.days) && !x.days.length));
      await a.click('[data-act="ccTab"][data-t="food"]');
      // a stack of supplements for this client alone, from the Supplements card (Targets and meal plan)
      await a.click('#skCard [data-act="nfOpen"]');
      await a.click('#nfSupp [data-act="skEdit"][data-c]:not([data-sid])');
      await a.fill("#skN", "Morning");
      await a.fill('#skItems input[data-k="n"]', "Creatine");
      await a.fill('#skItems input[data-k="amt"]', "5 g");
      await a.fill('#skItems input[data-k="when"]', "with breakfast");
      await a.click("#skGo");
      await set("supps", (x) => x.list[0].amt === "5 g" && x.stacks.length === 1);
      await a.keyboard.press("Escape");
      await a.waitForSelector("#nfCalc", { state: "detached" });
      // something for this client alone, beside the vault every client gets
      await sec(a, "files");
      await a.click('[data-act="coList"][data-k="extras"]');
      assert.match(await text(a, ".sheet >> nth=-1"), /Their own guides and files for Bee[\s\S]*for this client only/);
      await a.fill("#clT", "Your trip plan | example.com/bee-trip | Read before you fly");
      await a.click('[data-act="coListSave"]');
      await set("extras", (x) => x.list.length === 1 && x.list[0].url === "https://example.com/bee-trip");
      await a.click('[data-act="ccTab"][data-t="train"]');
      await a.click('[data-act="coSteps"]');
      await a.fill("#csG", "8000");
      await a.fill("#csC", "20 minutes easy after training");
      await a.click('[data-act="coStepsSave"]');
      await set("steps", (x) => x.goal === 8000);
      await shot(a, "coach-client-plan", true);
      await a.click('[data-act="ccTab"][data-t="road"]');
      await a.waitForSelector(".rm-head");
      await shot(a, "coach-roadmap", true);
      await closeSheets(a);
      await toLibrary(a);
      await shot(a, "coach-library", true);
      // the vault has a page of its own; its links can still be typed as a list
      await a.click('[data-act="lbShelf"][data-s="vault"]');
      await a.click('[data-act="coVault"]');
      await a.fill(
        "#vtT",
        "# Start here\nManaging a night out | example.com/night-out | Watch before the weekend\nBad link | javascript:alert(1) | never a script\n# Nutrition basics\nWhat a calorie is | example.com/calorie",
      );
      await a.click('[data-act="coVaultSave"]');
      await set("vault", (v) => v.list.length === 3);
      // folders are kept, and come back as the coach typed them
      assert.deepEqual(
        (await admin.from("coach_assign").select("data")).data[0].data.vault.list.map((v) => [v.t, v.f]),
        [
          ["Managing a night out", "Start here"],
          ["Bad link", "Start here"],
          ["What a calorie is", "Nutrition basics"],
        ],
      );
      await a.click('[data-act="coVault"]');
      assert.match(await a.inputValue("#vtT"), /^# Start here\nManaging a night out \| https:\/\/example\.com\/night-out \| Watch before the weekend\nBad link[^\n]*\n# Nutrition basics\nWhat a calorie is/);
      await a.keyboard.press("Escape");
      const vault = (await admin.from("coach_assign").select("data")).data[0]
        .data.vault.list;
      assert.equal(vault[0].url, "https://example.com/night-out");
      assert.doesNotMatch(vault[1].url, /^javascript/i);
      await until("the same three kept once in the library, for everyone", async () => {
        const { data } = await admin.from("coach_items").select("kind, to_all, folder").eq("coach_id", people[0]);
        return data.length === 3 && data.every((i) => i.kind === "link" && i.to_all);
      });
      await closeSheets(a);
      await toLibrary(a);
      // recipes, a book, a menu and an uploaded file, built on a page of the coach's own
      await closeSheets(a);
      await admin.from("user_docs").upsert({
        user_id: people[0],
        kind: "recipes",
        id: "rc1",
        data: {
          id: "rc1",
          n: "Chicken and rice",
          sv: 2,
          items: [
            { n: "Chicken breast", g: 300, k: 495, p: 93, c: 0, f: 10.8 },
            { n: "Rice, cooked", g: 400, k: 520, p: 10.8, c: 112, f: 1.2 },
          ],
        },
      });
      await a.reload();
      await a.waitForSelector('nav.tabs [data-tab="clients"]', { timeout: 20000 });
      await a.waitForTimeout(2500);
      await toLibrary(a);
      await a.click('[data-act="lbShelf"][data-s="recipe"]');
      await a.waitForSelector('#ktList [data-act="ktMine"]');
      assert.match(
        await text(a, "#main"),
        /Recipes[\s\S]*Write a recipe[\s\S]*From a link[\s\S]*From your own recipe book \| 1 recipe under My view[\s\S]*Upload a recipe book/,
      );
      const everyone = async () => {
        await a.click('[data-act="ktAud"]');
        await a.click('[data-act="audAll"][data-v="1"]');
        await a.click('[data-act="audDone"]');
      };
      const item = async (kind, test) =>
        until("the " + kind + " in the library", async () => {
          const { data } = await admin.from("coach_items").select("id, kind, title, to_all, body").eq("coach_id", people[0]).eq("kind", kind);
          return data.some(test);
        });
      // one brought in from their own book, with its figures from the ingredients, and not yet sent to anyone
      await a.click('#ktList [data-act="ktMine"]');
      await a.click('.sheet [data-rid="rc1"]');
      await a.click('[data-act="ktMineGo"]');
      await a.waitForSelector('#ktList [data-act="lbGo"]:has-text("Chicken and rice")');
      assert.match(await text(a, "#ktList"), /Chicken and rice[\s\S]*508[\s\S]*52 g[\s\S]*Nobody yet/);
      // then given a method, a tag and a note of their own about allergens, and sent to everyone
      // a recipe opens as a page of its own; Change opens the editor
      await a.click('#ktList [data-act="lbGo"]:has-text("Chicken and rice")');
      await a.click('#main [data-act="ktEdit"] >> nth=0');
      await a.fill("#ktSteps", "Cook the rice.\n2. Fry the chicken.");
      await a.click('#ktTags [data-t="High protein"]');
      await a.fill("#ktAl", "Check your stock cube for celery");
      assert.match(
        await text(a, "#ktPrev"),
        /Chicken and rice \| Serves 2 \| High protein \| A serving \| 508 \| kcal \| 52 g \| protein[\s\S]*Worked out from the ingredients in Ember.s food data\.[\s\S]*Your note: Check your stock cube for celery[\s\S]*Ingredients \| Chicken breast \| 300 g[\s\S]*Method \| Cook the rice\. \| Fry the chicken\./i,
      );
      await everyone();
      await a.click("#ktGo");
      await item("recipe", (r) => r.to_all && r.body.steps.length === 2 && r.body.steps[1] === "Fry the chicken." && r.body.tags[0] === "High protein" && r.body.al === "Check your stock cube for celery");
      await a.click("#ktBack");
      // one written here from nothing, with figures the coach types: shown as theirs, never as Ember's
      await a.click('.pg-a [data-act="ktNew"], #main [data-act="ktNew"]:not([data-kind]) >> nth=0');
      await a.click('.sheet [data-act="ktNew"][data-kind="recipe"]');
      await a.fill("#ktT", "Overnight oats");
      await a.fill("#ktLn", "60 g oats");
      await a.click('[data-act="ktLine"]');
      await a.fill("#ktLn", "200 ml milk");
      await a.press("#ktLn", "Enter");
      assert.match(await text(a, "#ktIng"), /60 g oats \| No figures[\s\S]*200 ml milk \| No figures/);
      assert.match(await text(a, "#ktPerBox"), /No figures yet/);
      await a.click('[data-act="ktHand"]');
      await a.fill("#ktPk", "420");
      await a.fill("#ktPp", "24");
      await a.fill("#ktPc", "55");
      await a.fill("#ktPf", "11");
      assert.match(await text(a, "#ktPrev"), /A serving \| 420 \| kcal \| 24 g \| protein[\s\S]*Your own figures, as typed\. Ember has not worked them out\./i);
      await a.click("#ktGo");
      await a.waitForSelector('.toast:has-text("It has not been assigned to anyone yet")');
      await item("recipe", (r) => r.title === "Overnight oats" && !r.to_all && r.body.hand === 1 && r.body.per.k === 420 && r.body.items.length === 2);
      // a menu: a day of the coach's recipes and one typed line, sized to each client
      await toLibrary(a);
      await a.click('[data-act="lbShelf"][data-s="menu"]');
      await a.click('#ktList [data-act="ktNew"][data-days="1"]');
      await a.fill("#mpT", "A day of eating");
      for (const m of ["b", "l", "d"]) {
        await a.click(`#mpGrid [data-act="mpAdd"][data-m="${m}"]`);
        await a.click('.sheet [data-act="mpPickRecipe"]:has-text("Chicken and rice")');
      }
      await a.click('#mpGrid [data-act="mpAdd"][data-m="s"]');
      await a.fill("#mpPkN", "Greek yogurt");
      await a.fill("#mpPkK", "150");
      await a.fill("#mpPkP", "15");
      await a.click('[data-act="mpPickType"]');
      assert.match(await text(a, "#mpGrid"), /1,674 kcal \| 171 g protein/);
      await a.click('[data-act="mpAud"]');
      await a.click('[data-act="audAll"][data-v="1"]');
      await a.click('[data-act="audDone"]');
      await a.click("#mpGo");
      await item("menu", (m) => m.to_all && m.body.fit && m.body.days.length === 1 && m.body.days[0].meals.length === 4 && m.body.days[0].meals[0].rid);
      // a book of both recipes: whoever gets the book gets what is in it, so the oats now go to everyone too
      await toLibrary(a);
      await a.click('[data-act="lbShelf"][data-s="book"]');
      await a.click('#ktList [data-act="ktNew"][data-kind="book"]');
      await a.fill("#ktT", "Staples");
      await a.click('.sheet [data-act="ktBkPick"]:has-text("Overnight oats")');
      await a.click('.sheet [data-act="ktBkPick"]:has-text("Chicken and rice")');
      await everyone();
      await a.click("#ktGo");
      await item("book", (k) => k.to_all && k.body.ids.length === 2);
      await item("recipe", (r) => r.title === "Overnight oats" && r.to_all);
      // a recipe book as a PDF, uploaded: kept in the coach's own folder, never public
      await toLibrary(a);
      await a.click('[data-act="lbShelf"][data-s="recipe"]');
      const [chooser] = await Promise.all([a.waitForEvent("filechooser"), a.click('#main [data-act="ktUpload"]')]);
      await chooser.setFiles({ name: "winter-recipe_book.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% a test file\n") });
      await a.waitForSelector("#ktFN");
      assert.equal(await a.inputValue("#ktT"), "winter recipe book");
      assert.match(await text(a, ".sheet >> nth=-1"), /winter-recipe_book\.pdf \| PDF · 1 KB[\s\S]*Only you and the clients you send it to can open it/i);
      await a.fill("#ktFN", "Forty recipes");
      await everyone();
      await a.click("#ktGo");
      await item("file", (f) => f.to_all && f.body.path.startsWith(people[0] + "/") && f.body.area === "food" && f.body.note === "Forty recipes");
      assert.equal((await admin.storage.from("coach-files").list(people[0])).data.length, 1);
      // an uploaded file is kept with the guides and files, whichever shelf it was uploaded from
      await a.waitForSelector('#libList .lib-i:has-text("winter recipe book")');
      assert.match(await text(a, "#main"), /Guides and files[\s\S]*winter recipe book[\s\S]*PDF · 1 KB[\s\S]*Everyone/);
      await shot(a, "coach-recipes", true);
      // recipes read out of a PDF: the words are taken from it in the browser, Ember AI lays them out (answered
      // here by a stand-in), the coach ticks which to keep, and they are saved with no figures and sent to nobody
      const pdfOf = (lines) => {
        const text = "BT /F1 11 Tf 50 780 Td 14 TL " + lines.map((l) => "(" + l.replace(/[()\\]/g, "") + ") Tj T*").join(" ") + " ET";
        const objs = [
          "<< /Type /Catalog /Pages 2 0 R >>",
          "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
          "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
          "<< /Length " + text.length + " >>\nstream\n" + text + "\nendstream",
          "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        ];
        let out = "%PDF-1.4\n";
        const at = [];
        objs.forEach((o, i) => {
          at.push(out.length);
          out += i + 1 + " 0 obj\n" + o + "\nendobj\n";
        });
        const xref = out.length;
        out += "xref\n0 6\n0000000000 65535 f \n" + at.map((n) => String(n).padStart(10, "0") + " 00000 n \n").join("") + "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF";
        return Buffer.from(out, "latin1");
      };
      const asked = [];
      await a.route("**/functions/v1/ai", async (route) => {
        const sent = JSON.parse(route.request().postData() || "{}");
        asked.push(sent);
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            text: JSON.stringify({
              recipes: [
                { name: "Red lentil soup", servings: 4, minutes: 30, ingredients: ["200 g red lentils", "1 onion, chopped", "1 litre vegetable stock"], steps: ["Fry the onion until soft.", "Add the lentils and stock and simmer for 20 minutes."] },
                { name: "Half a recipe", servings: null, minutes: null, ingredients: [], steps: [] },
              ],
            }),
            truncated: false,
          }),
        });
      });
      await toLibrary(a);
      await a.click('[data-act="lbShelf"][data-s="recipe"]');
      await a.click('.pg-a [data-act="ktNew"], #main [data-act="ktNew"]:not([data-kind]) >> nth=0');
      const [pdfPick] = await Promise.all([a.waitForEvent("filechooser"), a.click('.sheet [data-act="ktPdf"]')]);
      await pdfPick.setFiles({
        name: "Winter soups.pdf",
        mimeType: "application/pdf",
        buffer: pdfOf([
          "Winter soups, a small book of recipes for the cold months of the year",
          "Red lentil soup. Serves 4. Ready in 30 minutes.",
          "200 g red lentils",
          "1 onion, chopped",
          "1 litre vegetable stock",
          "Fry the onion until soft.",
          "Add the lentils and stock and simmer for 20 minutes.",
          "Season well and serve with brown bread and butter on the side.",
        ]),
      });
      await a.waitForSelector("#pdfGo", { timeout: 30000 });
      assert.match(await text(a, "#pdfBody"), /Winter soups: 1 page with words on 1\.[\s\S]*It adds no calories or nutrition[\s\S]*This takes 1 of today's 150 requests[\s\S]*The text of the document is sent to Ember AI to be read/);
      await a.click("#pdfGo");
      // the first use of Ember AI on this account asks first
      await Promise.race([a.waitForSelector('[data-act="aiYes"]'), a.waitForSelector("#pdfList")]);
      if (await a.locator('[data-act="aiYes"]').count()) await a.click('[data-act="aiYes"]');
      await a.waitForSelector("#pdfList");
      assert.equal(asked.length, 1);
      assert.equal(asked[0].task, "recipes_from_text");
      assert.match(asked[0].vars.text, /Red lentil soup\. Serves 4[\s\S]*200 g red lentils[\s\S]*simmer for 20 minutes/);
      assert.match(await text(a, "#pdfBody"), /Ember AI read these from Winter soups\. Check each against the document[\s\S]*Red lentil soup \| 3 ingredients · 2 steps · serves 4/);
      assert.equal(await a.locator("#pdfList .chk").count(), 1, "a recipe with nothing in it is left out");
      await a.click("#pdfSave");
      await item("recipe", (r) => r.title === "Red lentil soup" && !r.to_all && r.body.sv === 4 && r.body.mins === 30 && r.body.items.length === 3 && r.body.items[0].n === "200 g red lentils" && r.body.items[0].k === undefined && r.body.steps.length === 2);
      await a.waitForSelector('#ktList [data-act="lbGo"]:has-text("Red lentil soup")');
      assert.match(await text(a, "#ktList"), /Red lentil soup[\s\S]*30[\s\S]*Nobody yet/);
      await a.unroute("**/functions/v1/ai");
      await a.click('nav.tabs [data-tab="clients"]');
      // one note to every client, each in their own conversation
      await viaMore(a, '[data-act="coAll"]');
      await a.waitForSelector("#caT");
      assert.match(await text(a, "#castNew"), /Who gets it \| Everyone[\s\S]*Send to 1/);
      await fillSure(a, "#caT", "No sessions on Monday.");
      await a.click("#caGo");
      await until("the note on the server", async () => {
        const { data } = await admin.from("coach_messages").select("body");
        return data.filter((m) => m.body === "No sessions on Monday.").length === 1;
      }).catch(async (e) => {
        console.error("DEBUG main:", (await text(a, "#main")).slice(0, 1500), "| toasts:", await a.locator(".toast").allInnerTexts(), "| msgs:", JSON.stringify((await admin.from("coach_messages").select("body")).data));
        throw e;
      });
      await a.click('nav.tabs [data-tab="clients"]');

      // the client: habits first on To do today, everything else behind the coach's name
      await b.goto(APP + "#today");
      await b.reload();
      await b.waitForSelector('#todo [data-act="hbTick"]', { timeout: 20000 });
      assert.match(
        await text(b, "#todo"),
        // a ring holds a count for a day with habits due, so which day is today moves the digits between the letters
        /To do today \| \d \| 0 of \d+ done \|[\s\S]*?Log my day \| Habits \| (?:Add or change \| )?Sit down for one meal without a screen/,
        "the week as rings, Log my day, then the coach's habits first, under their own heading",
      );
      assert.equal(await b.locator("#ydWeek .yd-d").count(), 7, "the week as seven rings, Monday to Sunday");
      assert.match(
        await text(b, "#todo"),
        /Your coach sees which days you did the habits they set, and how many in a row\. Your own habits and your notes stay with you\./,
      );
      assert.match(
        await text(b, "#main"),
        /Fibre \| \d+ \/ 30 g/,
        "the fibre target the coach set shows on Today, beside the macros",
      );
      assert.match(
        await b.getAttribute("#fvNutrition", "aria-label"),
        /fibre \d+ of 30 g, set by your coach/,
      );
      assert.match(await text(b, "#main"), /8,000 \| steps/);
      await shot(b, "client-today-habits");
      await b.click('#todo [data-act="hbTick"] >> nth=0');
      await until("the habit ticked in the client's own diary", async () => {
        const day = (await docs(people[1], "days")).pop();
        return !!(day && day.data.hb && Object.keys(day.data.hb).length === 1);
      });
      await b.click("#brandTag");
      await b.waitForSelector('.sheet [data-act="suppTick"]');
      const space = await text(b, ".sheet >> nth=-1");
      assert.match(
        space,
        /Your coach: Coach Ann[\s\S]*Messages · 1 new \| No sessions on Monday\.[\s\S]*Your roadmap \| Your roadmap \| Phase 1: Ignite · week 1 of 4/i,
      );
      // the roadmap is a page of its own (08vr-roadmap.js), opened from the Coach space
      await b.click('#csBody [data-act="rmMine"]');
      await b.waitForSelector("#rmMineBody");
      assert.match(
        await text(b, "#rmMineBody"),
        /Phase 1 of 3: Ignite · week 1 of 4[\s\S]*Ignite: targets and your averages[\s\S]*Calories\s+2,200[\s\S]*Ignite \| Now, week 1 of 4[\s\S]*Aiming for 2,200 kcal, 8,000 steps\.[\s\S]*Transform[\s\S]*Thrive[\s\S]*Dates are the plan, not a promise of a result\./i,
      );
      await shot(b, "client-roadmap-page");
      await b.click('.sheet >> nth=-1 >> [data-act="close"]');
      await b.waitForFunction(() => !document.querySelector("#rmMineBody"));
      assert.match(
        space,
        /8,000 steps a day[\s\S]*20 minutes easy after training[\s\S]*Creatine \| 5 g · with breakfast[\s\S]*not medical advice[\s\S]*From Coach Ann[\s\S]*Nutrition[\s\S]*Learning[\s\S]*Your trip plan[\s\S]*Just for you[\s\S]*Read before you fly[\s\S]*Managing a night out[\s\S]*Start here[\s\S]*What a calorie is[\s\S]*Nutrition basics/i,
      );
      assert.equal(
        await b.getAttribute('.sheet a.entry:has-text("night out")', "href"),
        "https://example.com/night-out",
      );
      assert.equal(await b.locator(".sheet a.entry").count(), 3, "the trip plan, the night out and the calorie guide; the script link is not a link");
      // what the coach built for everyone: rows under Nutrition in the one list, and a page of its own behind them
      await b.waitForSelector("#cgFoodAll");
      assert.match(await text(b, ".sheet >> nth=-1"), /From Coach Ann[\s\S]*Nutrition[\s\S]*A day of eating[\s\S]*Meal plan[\s\S]*See all: 2 recipes, 1 book, 1 meal plan, 1 file · 5 new/i);
      await b.click("#cgFoodAll");
      await b.waitForSelector("#cfBody .kt-card");
      const shut = () => b.click('.scrim >> nth=-1 >> [data-act="close"]');
      // the menu, sized to their own 2,100 kcal target and marked as an estimate; a meal from it logged in one tap
      await b.click('[data-seg="cgFoodTab"] [data-val="menu"]');
      await b.click('#cfBody .kt-card:has-text("A day of eating")');
      await b.waitForSelector("#mpPg #mpDayCard");
      assert.match(
        await text(b, "#mpPg"),
        /2,093 kcal · 214 g protein \| Chicken and rice \| 635 \| Log \| Breakfast · 1\.25 servings · 65 g protein \| ESTIMATE[\s\S]*Greek yogurt \| 188 \| Log[\s\S]*Sized to your own target of 2,100 kcal a day, to the nearest quarter of a serving\. That is an estimate/i,
      );
      await b.click('#mpPg [data-act="mpLog"] >> nth=0');
      await until("the meal from the menu in the diary, with the recipe's own figures", async () => {
        const day = (await docs(people[1], "days")).pop();
        return !!day && day.data.e.some((e) => e.n === "Chicken and rice" && e.k === 635 && e.src === "R" && e.u === "1.25 servings" && e.m === "b");
      });
      await clear(b);
      await b.click('.sheet >> nth=-1 >> [data-act="mpShop"]');
      assert.match(await text(b, ".sheet >> nth=-1"), /Shopping list[\s\S]*Chicken breast \| 565 g \| Rice, cooked \| 750 g[\s\S]*Also on the plan \| Greek yogurt/i);
      await shut();
      await shut();
      // a recipe with the coach's own figures says whose they are, and a serving of it is logged as entered by hand
      await b.click('[data-seg="cgFoodTab"] [data-val="recipe"]');
      await b.click('#cfBody .kt-card:has-text("Overnight oats")');
      await b.waitForSelector("#foLog");
      assert.match(await text(b, "#foBody"), /A serving \| 420 \| kcal \| 24 g \| protein[\s\S]*Your coach.s own figures, as typed\. Ember has not worked them out\.[\s\S]*60 g oats/i);
      assert.equal(await b.locator("#foKeep").count(), 0, "nothing to keep as a recipe of their own without ingredients Ember knows");
      await b.click('[data-seg="foodMeal"] [data-val="s"]');
      await b.click("#foLog");
      await until("a serving of the oats in the diary, marked as entered by hand", async () => {
        const day = (await docs(people[1], "days")).pop();
        return !!day && day.data.e.some((e) => e.n === "Overnight oats" && e.k === 420 && e.src === "Q" && e.m === "s");
      });
      await until("the coach told it was logged, and no more", async () => {
        const { data } = await admin.from("coach_item_sends").select("opened_at, done_at, coach_items(title)");
        return data.some((x) => x.coach_items.title === "Overnight oats" && x.opened_at && x.done_at);
      });
      await clear(b);
      await shut();
      // the other shows the coach's note on allergens as the coach's, and can be kept as a recipe of their own
      await b.click('#cfBody .kt-card:has-text("Chicken and rice")');
      await b.waitForSelector("#foKeep");
      assert.match(
        await text(b, "#foBody"),
        /Worked out from the ingredients in Ember.s food data\.[\s\S]*From your coach: Check your stock cube for celery This is your coach.s own note\. Ember has not checked it, so read the labels on what you buy\.[\s\S]*Method \| Cook the rice\. \| Fry the chicken\./i,
      );
      await shot(b, "client-recipe");
      await b.click("#foKeep");
      await clear(b); // keeping a first recipe earns an award, which shows over the sheet
      await shut();
      // the uploaded book opens through a link that only they and the coach can make
      await b.click('[data-seg="cgFoodTab"] [data-val="file"]');
      await b.click('#cfBody .kt-card:has-text("winter recipe book")');
      await b.waitForSelector("#foOpen");
      const fileLink = await b.getAttribute("#foOpen", "href");
      assert.match(fileLink, /\/storage\/v1\/object\/sign\/coach-files\//);
      assert.equal((await fetch(fileLink)).status, 200);
      assert.equal((await fetch(fileLink.split("?")[0])).ok, false, "no way in without the signed part of the link");
      await shut();
      await shut();
      await closeSheets(b);
      // the day's meals from the coach's menu are on Today: what was logged from it says so, the rest is one tap
      await b.waitForSelector("#menuToday");
      assert.match(
        await text(b, "#menuToday"),
        /From your coach, Coach Ann \| A day of eating \| A day of eating \| Chicken and rice \| 635 \| Logged \| Breakfast · 1\.25 servings · 65 g protein \| ESTIMATE \| Chicken and rice \| 635 \| Log[\s\S]*Greek yogurt \| 188 \| Log[\s\S]*A plan to follow if it suits the day, not a rule/i,
      );
      await b.click('#menuToday [data-act="mpLogT"] >> nth=-1');
      await until("the yogurt from the menu in the diary, as entered by hand", async () => {
        const day = (await docs(people[1], "days")).pop();
        return !!day && day.data.e.some((e) => e.n === "Greek yogurt" && e.k === 188 && e.src === "Q" && e.m === "s");
      });
      await b.waitForFunction(() => /Greek yogurt\s+188\s+Logged/.test(document.querySelector("#menuToday").innerText));
      await clear(b);
      await b.click("#brandTag");
      await b.waitForSelector('.sheet [data-act="suppTick"]');
      await b.click('.sheet [data-act="suppTick"]');
      await b.waitForSelector('.sheet [data-act="suppTick"][aria-pressed="true"]');
      await clear(b); // the award for a first recipe can show now, over the sheet
      await b.click('[data-act="stepsToday"]');
      await b.fill("#stN", "9000");
      await b.click('[data-act="stepsSave"]');
      await b.waitForSelector('.sheet [data-act="stepsToday"]');
      assert.match(await text(b, ".sheet >> nth=-1"), /9,000 today/);
      await shot(b, "client-coach-space");
      await closeSheets(b);
      // the week's summary reaches the coach: an engagement score and a row for the week
      await b.reload();
      await until("the week's summary on the server", async () => {
        const { data } = await admin.from("coach_weeks").select("data");
        return data.some(
          (w) =>
            w.data.steps === 9000 &&
            w.data.days === 1 &&
            w.data.hab &&
            w.data.hab.done === 1 &&
            w.data.hab.of === 4,
        );
      }, 90000);
      const wk = (await admin.from("coach_weeks").select("data")).data;
      assert.ok(
        wk.every((w) => w.data.kg === undefined && w.data.weighs === undefined),
        "no weight in a summary while weight is not shared",
      );
      // a client of a few minutes is not judged
      await openClient(a);
      await a.waitForSelector("#ccBody table.mini", { timeout: 15000 });
      assert.match(await text(a, "#ccBody"), /Week against week[\s\S]*9,000\t1 of 4/);
      // how engaged they are sits with where they stand, under Progress
      await sec(a, "sum");
      assert.match(await text(a, "#ccBody"), /Engagement \| Not enough yet \| Nothing to judge yet/);
      await closeSheets(a);
      // as if they had joined eight days ago: now there is a score, and the list flags it
      await admin
        .from("coach_links")
        .update({ accepted_at: new Date(Date.now() - 8 * 864e5).toISOString() })
        .eq("client_id", people[1]);
      await openClient(a);
      await a.waitForSelector("#ccBody table.mini", { timeout: 15000 });
      assert.match(await text(a, "#ccBody"), /Week against week[\s\S]*9,000/);
      await sec(a, "sum");
      const over = await text(a, "#ccBody");
      assert.match(
        over,
        /Engagement \| (Slipping|Behind) \| \d+ \| out of 100[\s\S]*Check-ins, last \d weeks? \| 1 of \d \| Food logged, last 7 days \| 1 of 7/,
      );
      assert.match(
        await text(a, '#main [data-act="coClient"][data-id^="u:"]'),
        /Bee \|[\s\S]*(On track|Check in|Book a call)/,
      );
      assert.doesNotMatch(over, /Physique/, "nothing on weight unless shared");
      await shot(a, "coach-client-overview", true);
      await closeSheets(a);
    },
  );
  await step(
    "a coach's page: someone applies from the link, the coach accepts, and they are asked what to share",
    async () => {
      // Your page is under Marketing, in the side bar or under More on a phone
      await viaMore(a, '[data-tab="mkt"]');
      // Marketing opens on its Overview: the page is the second chip
      await a.click('#mkSeg [data-v="page"]');
      await a.click('[data-act="cgPage"]');
      assert.equal(await a.inputValue("#pgName"), "Coach Ann");
      await a.fill("#pgSlug", "coach-ann");
      await a.fill("#pgAbout", "Strength for field sports.");
      await a.fill("#pgHow", "A first call, then a plan within the week.");
      await a.fill("#pgBook", "cal.example.test/ann");
      await a.click("#pgGo");
      assert.equal(await a.locator("#pgGo").count(), 1, "a booking link that is not an https link stops the save");
      await a.fill("#pgBook", "https://cal.example.test/ann");
      await a.fill("#pgHello", "Welcome aboard.");
      await a.click("#pgCk");
      // a photo of the coach: chosen from the device and cut small before anything is saved
      const [chooser] = await Promise.all([a.waitForEvent("filechooser"), a.click('[data-act="pgPhotoPick"]')]);
      await chooser.setFiles({
        name: "me.png",
        mimeType: "image/png",
        buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"),
      });
      await a.waitForSelector('#pgPhAt img[src^="data:image/jpeg"]');
      await a.click("#pgGo");
      await until("the page on the server, with a small photo", async () => {
        const { data } = await admin.from("coach_pages").select("slug, photo");
        return data.length === 1 && /^data:image\/jpeg;base64,/.test(data[0].photo || "") && data[0].photo.length < 60000;
      });
      const c = await person("cee");
      // the link a client passes on says who recommended the coach
      await c.goto(APP + "#c=coach-ann&by=Bee");
      await c.waitForSelector("#apName", { timeout: 15000 });
      assert.match(
        await text(c, ".sheet >> nth=-1"),
        /Coach Ann[\s\S]*Strength for field sports\.[\s\S]*How it works \| A first call, then a plan within the week\. \| Book a first call \| Opens cal\.example\.test, outside Ember\.[\s\S]*Ember has not checked their qualifications/,
      );
      assert.equal(await c.getAttribute("#apBook", "href"), "https://cal.example.test/ann");
      assert.equal(await c.locator('#apBody img.av.ph[src^="data:image/jpeg"]').count(), 1, "the coach's photo is on their page");
      assert.equal(await c.inputValue("#apNote"), "Recommended by Bee. ");
      await shot(c, "coach-page-apply");
      await c.fill("#apName", "Cee");
      await c.fill("#apNote", "I play hurling");
      await c.click("#apGo");
      await until(
        "the application on the server",
        async () =>
          (await admin.from("coach_applications").select("id")).data.length ===
          1,
      );
      await a.reload();
      await a.waitForSelector('[data-act="cgAppYes"]', { timeout: 20000 });
      assert.match(
        await text(a, "#main"),
        /Needs you[\s\S]*Cee \| (?:[\w -]+ \| )?Applied from your page · I play hurling \| Decline \| Accept/,
      );
      await a.click('[data-act="cgAppYes"]');
      await until("the application to be accepted", async () => {
        const { data } = await admin
          .from("coach_applications")
          .select("status");
        return data[0].status === "accepted";
      });
      await c.reload();
      await c.waitForSelector("#cjBody .banner", { timeout: 25000 });
      assert.match(await text(c, "#cjBody"), /Coach Ann has invited you/);
      await c.click('[data-act="cgShare"][data-area="training"]');
      await c.click("#cjGo");
      await c.waitForFunction(() => !document.querySelector("#cjBody"));
      await until(
        "two clients linked",
        async () =>
          (
            await admin
              .from("coach_links")
              .select("status")
              .eq("status", "active")
          ).data.length === 2,
      );
      // the coach's starter goes to the new client once, and not to the client who was already there
      await a.reload();
      await until("the welcome for the new client", async () => {
        const { data } = await admin
          .from("coach_links")
          .select("client_id, coach_assign(data)")
          .eq("status", "active");
        const of = (id) =>
          (data.find((l) => l.client_id === id) || {}).coach_assign;
        const cee = of(people[2]),
          bee = of(people[1]);
        return (
          !!cee &&
          cee.data.msg &&
          cee.data.msg.t === "Welcome aboard." &&
          // the welcome arrives in parts: the message can be there a moment before the check-in
          cee.data.checkin?.form?.qs.length === 3 &&
          cee.data.checkin.form.title === "Ann's Friday check-in" &&
          !(bee.data.msg && bee.data.msg.t === "Welcome aboard.")
        );
      });
    },
  );
  await step(
    "her cycle is shared only when she chooses it, at the level she chooses, and goes when she switches tracking off",
    async () => {
      const link = async () =>
        (
          await admin
            .from("coach_links")
            .select("share, coach_status(data)")
            .eq("client_id", people[1])
            .eq("status", "active")
        ).data[0];
      const copyOf = (l) => {
        const st = Array.isArray(l.coach_status) ? l.coach_status[0] : l.coach_status;
        return (st && st.data) || null;
      };
      const two = (n) => String(n).padStart(2, "0");
      const day = new Date();
      day.setDate(day.getDate() - 10);
      const start = `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
      // not tracking: nothing about a cycle under Your coach
      await closeSheets(b);
      await b.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
      await b.click('[data-act="myCoach"]');
      await b.waitForSelector('.sheet [data-act="cgShare"]');
      assert.equal(await b.locator("#cyShareRow").count(), 0);
      await closeSheets(b);
      // she switches tracking on: still nothing goes to the coach
      await b.click('[data-act="stOpen"]');
      await b.click('[data-act="stGo"][data-sec="prof"]');
      await b.click('#stCycle [role="switch"]');
      await b.fill("#cyS", start);
      await b.click('#cyKind [data-val="reg"]');
      await b.click("#cyGo");
      await b.waitForSelector('#stCycle [role="switch"][aria-checked="true"]');
      await b.waitForTimeout(2500);
      let l = await link();
      assert.equal("cycle" in l.share, false, "tracking is not sharing");
      assert.equal(JSON.stringify(copyOf(l) || {}).includes('"cy"'), false);
      // she shares the first level, with its own consent
      await b.click('[data-act="cyShare"]');
      await b.waitForSelector("#cyShareConsent");
      assert.match(
        await text(b, "#cyShare"),
        /Not shared[\s\S]*Where you are and period days[\s\S]*Also flow and symptoms[\s\S]*Your notes are never sent/,
      );
      await b.click('[data-act="cyShareLv"][data-v="1"]');
      assert.equal(await b.innerText("#cyShareGo"), "Agree and share");
      await b.click("#cyShareGo");
      await until("the cycle to reach the coach's copy", async () => {
        const x = await link(),
          c = copyOf(x);
        return x.share.cycle === 1 && c && c.cy && c.cy.lv === 1;
      });
      l = await link();
      assert.deepEqual(Object.keys(copyOf(l).cy).sort(), ["est", "len", "lv", "ps"], "period days and no symptoms");
      assert.equal(copyOf(l).cy.ps[0].s, start);
      assert.equal(copyOf(l).share.cycle, 1);
      // the coach sees where she is
      await a.reload();
      await toClients(a);
      await a.waitForSelector('[data-act="coClient"][data-id^="u:"]', { timeout: 20000 });
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Bee")');
      await a.waitForSelector("#cyAbout", { timeout: 20000 });
      assert.match(await text(a, "#cyAbout"), /^Day 11 · /);
      assert.doesNotMatch(await text(a, "#cyAbout"), /Sample/);
      await closeSheets(a);
      // tracking switched off: the link forgets the level and the copy carries nothing of it
      await b.click('#stCycle [role="switch"]');
      await until("the cycle to leave the coach's copy", async () => {
        const x = await link(),
          c = copyOf(x);
        return !("cycle" in x.share) && c && !("cy" in c) && !("cycle" in c.share);
      });
      await b.click('.tabs [data-tab="today"]');
    },
  );
  await step(
    "the client can see exactly what the coach sees, and pausing takes it away at once",
    async () => {
      await closeSheets(b);
      await b.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
      await b.click('[data-act="myCoach"]');
      await b.click('[data-act="cgSees"]');
      await b.waitForFunction(() =>
        /What your coach sees/.test(
          [...document.querySelectorAll(".sheet")].pop().innerText,
        ),
      );
      const sees = await text(b, ".sheet >> nth=-1");
      assert.match(
        sees,
        /Each week \| A summary of the week for what you share, and for each habit your coach set, which days you did it and how many in a row \| Progress photos \| None shared/,
      );
      assert.match(
        sees,
        /What your coach sees[\s\S]*Food, last 7 days[\s\S]*Sessions, last 7 days/,
      );
      assert.match(sees, /Not shared: weight and recovery\./);
      assert.doesNotMatch(sees, /\| Weight \|/);
      await b.keyboard.press("Escape");
      await b.waitForTimeout(300);
      await b.click('[data-act="cgStop"]');
      await b.click('[data-act="cgPause"]');
      await until("the copy to be gone", async () =>
        (
          await admin
            .from("coach_links")
            .select("status, coach_status(link_id)")
            .eq("client_id", people[1])
            .neq("status", "ended")
        ).data.every((l) => l.status === "paused" && !l.coach_status),
      );
      await a.reload();
      await toClients(a);
      await a.waitForSelector('[data-act="coClient"][data-id^="u:"]', {
        timeout: 20000,
      });
      await toClients(a);
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Bee")');
      await a.waitForSelector("#ccBody");
      assert.match(await text(a, "#ccBody"), /Bee has stopped sharing with you/);
      assert.doesNotMatch(await text(a, "#ccBody"), /kcal a day|days logged/);
      await closeSheets(a);
    },
  );
  await step(
    "ending it removes the client from the coach's list and frees the client to join another",
    async () => {
      // a client is not offered ending it; the coach ends it, here from the line about sharing having stopped
      await closeSheets(b);
      await b.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
      await b.click('[data-act="myCoach"]');
      assert.equal(await b.locator('[data-act="cgEnd"]').count(), 0);
      await closeSheets(b);
      await toClients(a);
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Bee")');
      await a.waitForSelector("#cgPausedNote");
      await a.click('#cgPausedNote [data-act="coEndAsk"]');
      await a.click('[data-act="coEndGo"]');
      await until("the link to end", async () =>
        (
          await admin
            .from("coach_links")
            .select("status")
            .eq("client_id", people[1])
        ).data.every((l) => l.status === "ended"),
      );
      await b.reload();
      await b.waitForSelector('#chipYou:not(.hide), .tabs [data-tab="you"]', { timeout: 20000 });
      // a reload stays on the page it was on (You); the line is on Today
      await b.click('.tabs [data-tab="today"]');
      await b.waitForSelector('[data-act="coEndedOk"]', { timeout: 30000 });
      assert.match(await text(b, "#main"), /Your coaching with Coach Ann has ended/);
      await b.click('[data-act="coEndedOk"]');
      await b.click('#chipYou:not(.hide), .tabs [data-tab="you"]').catch(() => {});
      assert.match(await text(b, "#main"), /Join a coach/);
      await a.reload();
      await a.waitForSelector('nav.tabs [data-act="coAdd"]', { timeout: 20000 });
      await a.waitForTimeout(2500);
      await toClients(a);
      assert.equal(
        await a
          .locator('[data-act="coClient"][data-id^="u:"]:has-text("Bee")')
          .count(),
        0,
      );
      assert.equal(
        await a
          .locator('[data-act="coClient"][data-id^="u:"]:has-text("Cee")')
          .count(),
        1,
        "the other client is still there",
      );
    },
  );
  await step(
    "an invitation with an email is waiting when that person signs in, with no code to type",
    async () => {
      const mail = `coach-dee-${Date.now()}@example.test`;
      await invite(a);
      await a.fill("#ciFirst", "Dee");
      await a.fill("#ciMail", mail.toUpperCase());
      await a.click("#ciGo");
      await a.waitForSelector("#ciOut .sq-code");
      await closeSheets(a);
      const d = await person("dee", mail);
      await d.waitForSelector("#cjBody .banner", { timeout: 25000 });
      assert.match(await text(d, "#cjBody"), /Coach Ann has invited you/);
      assert.equal((await d.inputValue("#cjCode")).length, 8);
      for (const area of ["food", "training", "weight", "recovery"])
        await d.click(`[data-act="cgShare"][data-area="${area}"]`);
      await d.fill("#cjName", "Dee");
      await d.click("#cjGo");
      await d.waitForFunction(() => !document.querySelector("#cjBody"));
      await closeSheets(d);
    },
  );
  await step(
    "with weight shared the coach sees measurements, and three flat weeks bring up an estimate to weigh up",
    async () => {
      const d = browser.contexts().pop().pages()[0];
      await d.waitForSelector("#brandTag[data-act]", { timeout: 20000 });
      await d.click("#brandTag");
      await d.click('[data-act="measSheet"]');
      await d.fill("#msWaist", "84");
      await d.fill("#msHips", "98.5");
      await d.click('[data-act="measSave"]');
      await until("the measurements in what the coach may see", async () => {
        const { data } = await admin
          .from("coach_links")
          .select("coach_status(data)")
          .eq("client_id", people[3]);
        const st = data[0] && data[0].coach_status;
        const m = st && st.data.view.profile.meas;
        return !!(m && m[0] && m[0].v.Waist === 84);
      }, 90000);
      // three finished weeks of history, written here as the client's app would have written them
      const link = (
        await admin.from("coach_links").select("id").eq("client_id", people[3])
      ).data[0].id;
      const monday = (n) => {
        const t = new Date();
        t.setDate(t.getDate() - ((t.getDay() + 6) % 7) - 7 * n);
        return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
      };
      for (const [n, kg, kcal] of [
        [3, 86.1, 2210],
        [2, 86.0, 2180],
        [1, 86.05, 2240],
      ])
        await admin.from("coach_weeks").upsert({
          link_id: link,
          week: monday(n),
          data: { week: monday(n), kg, kcal, prot: 130, days: 6, weighs: 3, sess: 3, plan: 3 },
        });
      await a.reload();
      await toClients(a);
      await a.waitForSelector('[data-act="coClient"][data-id^="u:"]:has-text("Dee")', { timeout: 20000 });
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Dee")');
      await a.waitForSelector("#ccBody table.mini", { timeout: 15000 });
      const over = await text(a, "#ccBody");
      assert.match(
        over,
        /Weight has held for three weeks \| Estimate \| Weekly averages went from 86\.1 kg to 86\.05 kg while they logged about 2,210 kcal a day/i,
      );
      assert.match(over, /it is your call/);
      await shot(a, "coach-stall", true);
      await sec(a, "sum");
      assert.match(await text(a, "#ccBody"), /Engagement \| Not enough yet/);
      // weight, the week's average and their measurements sit under Progress
      await a.click('[data-act="ccTab"][data-t="prog"]');
      assert.match(await text(a, "#ccBody"), /Physique[\s\S]*86 kg[\s\S]*Hips\tWaist[\s\S]*98\.5\t84/);
      await shot(a, "coach-progress", true);
      await closeSheets(a);
    },
  );
  await step(
    "progress photos: the client shares one and keeps one; the coach sees only the shared one, until it is unshared",
    async () => {
      const d = browser.contexts().pop().pages()[0];
      const add = async (file, share) => {
        const [chooser] = await Promise.all([
          d.waitForEvent("filechooser"),
          d.click('#phBody [data-act="phAdd"]'),
        ]);
        await chooser.setFiles(
          fileURLToPath(new URL("../../prototype/test/" + file, import.meta.url)),
        );
        if (share) await d.click('[data-act="phShareNew"]');
        await d.click("#phGoBtn");
        await d.waitForFunction(() => !document.querySelector("#phGoBtn"));
      };
      await closeSheets(d);
      await d.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
      await d.click('[data-act="photos"]');
      await d.waitForSelector('#phBody [data-act="phAdd"]');
      await add("p1.jpg", true);
      await add("p2.jpg", false);
      await until(
        "two files stored and one shared",
        async () =>
          (await admin.storage.from("photos").list(people[3])).data.length ===
            2 &&
          (await admin.from("coach_photos").select("path")).data.length === 1,
      );
      await closeSheets(d);
      // the coach: the Photos tab shows the one shared photo, through a signed link
      await a.reload();
      await toClients(a);
      await a.waitForSelector('[data-act="coClient"][data-id^="u:"]:has-text("Dee")', { timeout: 20000 });
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Dee")');
      await a.click('[data-act="ccTab"][data-t="prog"]');
      await a.waitForSelector("#ccBody .pht img", { timeout: 15000 });
      assert.equal(await a.locator("#ccBody .pht img").count(), 1);
      const seen = await a.evaluate(async () => {
        const im = document.querySelector("#ccBody .pht img");
        await im.decode().catch(() => {});
        return { src: im.src, ok: im.naturalWidth > 0 };
      });
      assert.match(seen.src, /\/storage\/v1\/object\/sign\/photos\/.+token=/);
      assert.ok(seen.ok, "the shared picture loads for the coach");
      assert.match(await text(a, "#ccBody"), /Dee chooses which photos to share with you/);
      await shot(a, "coach-photos", true);
      await closeSheets(a);
      // the client changes their mind
      await d.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
      await d.click('[data-act="photos"]');
      await d.click('#phBody .pht:has-text("Shared")');
      await d.click('[data-act="phShare"]');
      await until(
        "nothing shared any more",
        async () =>
          (await admin.from("coach_photos").select("path")).data.length === 0,
      );
      await closeSheets(d);
      await a.reload();
      await toClients(a);
      await a.waitForSelector('[data-act="coClient"][data-id^="u:"]:has-text("Dee")', { timeout: 20000 });
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Dee")');
      await a.click('[data-act="ccTab"][data-t="prog"]');
      await a.waitForFunction(() => /No photos here yet/.test(document.querySelector("#ccBody").innerText), null, { timeout: 15000 });
      assert.equal(await a.locator("#ccBody .pht img").count(), 0);
      await closeSheets(a);
    },
  );
  await step(
    "a programme with the coach's own demo video: offered, accepted, and the link is there during the workout",
    async () => {
      const d = browser.contexts().pop().pages()[0];
      // written in the Library's builder
      await toLibrary(a);
      await a.click("#lbNewB");
      await a.click('.sheet [data-a="lbNewProg"]');
      await a.fill("#lbBuild .lb-name", "Ann's strength block");
      await a.click('#lbBuild [data-act="lbAdd"] >> nth=0');
      await a.click('#pkList [data-act="pkPick"] >> nth=0');
      await a.click('#lbBuild [data-act="peItem"] >> nth=0');
      await a.fill("#piN", "Slow on the way down");
      await a.fill("#piU", "example.com/squat-demo");
      // how fast, how hard, what it can be swapped for, and a superset with the next exercise
      await a.fill("#piTp", "3-1-1");
      await a.fill("#piE", "RPE 8");
      await a.fill("#piPc", "75");
      await a.fill("#piA", "Goblet squat, Leg press");
      await a.click("#piSS");
      await a.click('[data-act="piOk"]');
      // the day's exercises saved as a block, and the block dropped back in
      await a.click('#lbBuild [data-act="peBlockSave"] >> nth=0');
      await a.fill("#pbN", "Opening block");
      await a.click('[data-act="peBlockSaveGo"]');
      await a.click('#lbBuild [data-act="peBlockAdd"] >> nth=0');
      assert.match(await text(a, ".sheet >> nth=-1"), /Your blocks \| Opening block/);
      await a.click('[data-act="peBlockUse"]');
      await a.waitForFunction(() => document.querySelectorAll('#lbBuild [data-act="peItem"]').length === 2);
      await a.click('[data-act="lbEdSave"]');
      await closeSheets(a);
      // given to Dee from its page
      await toLibrary(a);
      await a.click('#main [data-act="lbGo"]:has-text("strength block")');
      await a.click('#main [data-act="lbGive"]');
      await a.click('[data-act="lbGiveOne"]:has-text("Dee")');
      await a.click("#lbGiveGo");
      await until("the programme offered on the server", async () => {
        const { data } = await admin
          .from("coach_links")
          .select("coach_assign(data)")
          .eq("client_id", people[3]);
        const prog = data[0].coach_assign && data[0].coach_assign.data.prog;
        return !!(prog && prog.p && prog.p.days[0].items.length === 2 && prog.p.days[0].items[0].url === "https://example.com/squat-demo");
      });
      await a.click('nav.tabs [data-tab="clients"]');
      await closeSheets(d);
      await d.goto(APP + "#today");
      await d.reload();
      await d.waitForSelector('[data-act="cgOfferYes"][data-k="prog"]', { timeout: 20000 });
      await d.click('[data-act="cgOfferYes"][data-k="prog"]');
      // a programme that starts asks which days it is trained on; "Not now" leaves every day open, so
      // the session can be started whatever weekday this runs on
      if (await d.waitForSelector("#fdBody", { timeout: 4000 }).catch(() => null)) {
        await d.click('button[data-act="close"]:has-text("Not now")');
        await d.waitForSelector("#fdBody", { state: "detached" });
      }
      await d.click('nav.tabs [data-tab="train"]');
      await d.waitForSelector('[data-act="trainStart"]', { timeout: 15000 });
      await d.click('[data-act="trainStart"]');
      // the workout has the coach's video on the exercise itself: a tile that opens their link
      await d.waitForSelector(".ft-ex a.ft-tile.has", { timeout: 15000 });
      assert.equal(await d.getAttribute(".ft-ex a.ft-tile.has", "href"), "https://example.com/squat-demo");
      const card = await text(d, ".ft-ex >> nth=0");
      assert.match(card, /Tempo 3-1-1/);
      assert.match(card, /A1/);
      assert.match(card, /Slow on the way down/);
      assert.match(card, /75% of your best: log this lift once and Ember works the weight out · RPE 8/);
      assert.match(card, /You can swap it for Goblet squat, Leg press, from the menu\./);
      await shot(d, "client-workout-cues");
    },
  );
  await step(
    "a call the coach suggests goes into the client's calendar only when they accept, and the coach sees the answer",
    async () => {
      const d = browser.contexts().pop().pages()[0];
      await closeSheets(a);
      await toClients(a);
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Dee")');
      await a.click('[data-act="ccTab"][data-t="cal"]');
      await a.click('[data-act="coEv"]');
      await a.fill("#ceT", "Review call");
      await a.fill("#ceTm", "18:30");
      await a.click('[data-act="coEvSave"]');
      await until("the call offered on the server", async () => {
        const { data } = await admin.from("coach_links").select("coach_assign(data)").eq("client_id", people[3]);
        const ev = data[0].coach_assign && data[0].coach_assign.data.ev;
        return !!(ev && ev.list.length === 1 && ev.list[0].t === "Review call");
      });
      // the screen redraws a moment after the server has it
      await a.waitForFunction(() => /Review call[\s\S]*Offered/.test(document.querySelector("#ccBody").innerText), null, { timeout: 10000 });
      assert.match(await text(a, "#ccBody"), /Calls and events \| Add \| Review call, [\s\S]*at 18:30 \| Offered/);
      const before = (await docs(people[3], "profile"))[0].data.plan;
      assert.ok(!before || !before.ev.some((e) => e.t === "Review call"), "nothing in their calendar yet");
      await closeSheets(d);
      await d.goto(APP + "#today");
      await d.reload();
      await d.waitForSelector('[data-act="cgEvYes"]', { timeout: 20000 });
      assert.match(await text(d, "#main"), /From your coach, Coach Ann \| Review call \|[\s\S]*at 18:30, 30 minutes\. Add it to your calendar\?/);
      await d.click('[data-act="cgEvYes"]');
      await until("the call in the client's own calendar", async () => {
        const plan = (await docs(people[3], "profile"))[0].data.plan;
        return !!(plan && plan.ev.some((e) => e.t === "Review call" && e.tm === "18:30" && e.k === "appt"));
      });
      await until("the answer reaching the coach", async () => {
        const { data } = await admin.from("coach_links").select("coach_status(data)").eq("client_id", people[3]);
        const st = data[0].coach_status;
        return !!(st && Object.keys(st.data.resp || {}).some((k) => k.startsWith("ev")));
      }, 90000);
      await closeSheets(a);
      await a.reload();
      await toClients(a);
      await a.waitForSelector('[data-act="coClient"][data-id^="u:"]:has-text("Dee")', { timeout: 20000 });
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Dee")');
      await a.click('[data-act="ccTab"][data-t="cal"]');
      assert.match(await text(a, "#ccBody"), /Review call, [\s\S]*at 18:30 \| In their calendar/);
      await closeSheets(a);
    },
  );
  await step(
    "a consultation form, a self check-in and a note on the roadmap each reach the client, and the answers come back",
    async () => {
      const d = browser.contexts().pop().pages()[0];
      const assigned = async (part, test) =>
        until(part + " on the server", async () => {
          const { data } = await admin.from("coach_links").select("coach_assign(data)").eq("client_id", people[3]);
          const v = data[0].coach_assign && data[0].coach_assign.data[part];
          return !!(v && test(v));
        });
      await closeSheets(a);
      await toClients(a);
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Dee")');
      await sec(a, "ck");
      // the consultation form: Ember's starter, as the coach has not built their own
      await a.click('[data-act="cgCkForm"][data-kind="consult"]');
      assert.match(await a.locator("#ckPick option:checked").innerText(), /Ember's starter: Consultation/);
      assert.equal(await a.locator("#ckEvery").count(), 0, "a consultation is asked once, with no schedule");
      await a.click('[data-act="cgCkFormSave"]');
      await assigned("consult", (c) => c.form.qs.length === 11);
      // a self check-in on a schedule
      await a.waitForFunction(() => !document.querySelector("#ckPick"));
      await a.click('[data-act="cgCkForm"][data-kind="self"]');
      await a.selectOption("#ckEvery", "2");
      await a.click('[data-act="cgCkFormSave"]');
      await assigned("self", (c) => c.form.title === "Relationship with food" && c.every === 2);
      // phases, and a note with a milestone on this week
      await a.waitForFunction(() => !document.querySelector("#ckPick"));
      await a.click('[data-act="ccTab"][data-t="road"]');
      await a.click('[data-act="rmEdit"] >> nth=0');
      await a.click('[data-act="rmSave"]');
      await assigned("phases", (p) => p.list.length === 3);
      await a.waitForFunction(() => !document.querySelector("#rmBody"));
      await a.click('[data-act="rmNote"] >> nth=0');
      await a.fill("#pnT", "Good first week. Keep the walks going.");
      await a.click('[data-seg="pnMs"] [data-val="met"]');
      await a.click('[data-act="rmNoteSave"]');
      await assigned("phases", (p) => Object.values(p.notes || {}).some((n) => n.ms === "met" && /Good first week/.test(n.t)));
      await a.waitForFunction(() => /Milestone met[\s\S]*Your note:\s*Good first week/.test(document.querySelector("#ccBody").innerText), null, { timeout: 10000 });
      await closeSheets(a);

      // the client: both forms are waiting on Today
      await closeSheets(d);
      await d.goto(APP + "#today");
      await d.reload();
      await d.waitForSelector('[data-act="cgCheckin"][data-kind="consult"]', { timeout: 20000 });
      assert.match(await text(d, "#main"), /To do today[\s\S]*Consultation \| For Coach Ann · 11 questions\. Your coach reads this before building your plan\./);
      await d.click('[data-act="cgCheckin"][data-kind="consult"]');
      await d.click("#ckGo");
      assert.equal((await admin.from("coach_checkins").select("id").eq("kind", "consult")).data.length, 0, "needed questions first");
      assert.equal(await d.innerText("#fmStepN"), "Question 1 of 11", "one question a screen on a phone");
      await d.fill("#ckA0", "Lose 5 kg by the summer");
      await showQ(d, 2);
      await d.click('#ckA2 [data-v="3"]');
      await showQ(d, 3);
      await d.click('#ckA3 [data-v="A gym"]');
      await d.click('#ckA3 [data-v="Outdoors"]');
      await showQ(d, 5);
      await d.click('#ckA5 [data-v="No"]');
      await showQ(d, 8);
      await d.fill("#ckA8", "7");
      await sendForm(d);
      await until("the consultation on the server", async () => {
        const { data } = await admin.from("coach_checkins").select("kind, title, answers").eq("kind", "consult");
        return data.length === 1 && data[0].answers[3].a === "A gym, Outdoors" && data[0].answers[8].a === "7 hours";
      });
      await d.waitForFunction(() => !document.querySelector(".sheet"));
      assert.equal(await d.locator('[data-act="cgCheckin"][data-kind="consult"]').count(), 0, "asked once");
      // the self check-in carries the support line
      await d.click('[data-act="cgCheckin"][data-kind="self"]');
      assert.match(await text(d, ".sheet >> nth=-1"), /Relationship with food for Coach Ann[\s\S]*Bodywhys \(bodywhys\.ie\) in Ireland and Beat \(beateatingdisorders\.org\.uk\) in the UK/);
      await d.click('#ckA0 [data-v="7"]');
      await sendForm(d);
      await until("the self check-in on the server", async () =>
        (await admin.from("coach_checkins").select("id").eq("kind", "self")).data.length === 1,
      );
      await d.waitForFunction(() => !document.querySelector(".sheet"));
      // the roadmap with the coach's note
      await d.click("#brandTag");
      await d.waitForSelector("#csBody");
      await d.click('#csBody [data-act="rmMine"]');
      await d.waitForSelector("#rmMineBody");
      assert.match(await text(d, "#rmMineBody"), /Ignite \| Now, week 1 of 4[\s\S]*Milestone met[\s\S]*From your coach:[\s|]*Good first week\. Keep the walks going\./);
      await shot(d, "client-roadmap-note");
      await closeSheets(d);

      // the coach: the consultation is in the inbox to answer; the self check-in is not something to answer
      await a.reload();
      await toHome(a);
      await a.waitForSelector('[data-act="cgInboxOpen"]:not([data-link^="sample:"])', { timeout: 20000 });
      assert.match(await text(a, "#main"), /Needs you[\s\S]*Dee \| (?:[\w -]+ \| )?Consultation[^|]*\|(?: [^|]* \|)* Review/);
      assert.equal(await a.locator('#coQueue [data-act="cgInboxOpen"]:not([data-link^="sample:"])').count(), 1);
      await a.click('[data-act="cgInboxOpen"]:not([data-link^="sample:"])');
      const cons = await ckrRead(a);
      assert.match(cons, /^\s*Dee\b[\s\S]{0,160}Consultation · in today/);
      assert.match(cons, /What do you want to achieve, and by when\? \| Lose 5 kg by the summer/);
      assert.match(cons, /Where will you train\? \| A gym, Outdoors/);
      assert.match(cons, /No answer/);
      await closeSheets(a);
    },
  );
  await step(
    "a meal plan typed by the coach: the client sees the days, and logs a meal from it in one tap as an entry made by hand",
    async () => {
      const d = browser.contexts().pop().pages()[0];
      await closeSheets(a);
      await toClients(a);
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Dee")');
      await a.click('[data-act="ccTab"][data-t="food"]');
      await a.click('[data-act="coMeal"]');
      await a.fill("#cmT", "Dee's days of eating");
      await a.fill("#cmD0", "Breakfast: Porridge with berries | 350 | 20\nLunch: Chicken wrap | 520 | 38\nDinner: Salmon, potatoes and greens | 640 | 42\nSnack: Greek yoghurt | 150 | 15");
      await a.fill("#cmD1", "Omelette and toast | 420 | 28\nSoup and a roll | 380");
      await a.fill("#cmNote", "Swap any dinner for another.");
      await a.click('[data-act="coMealSave"]');
      await until("the meal plan on the server", async () => {
        const { data } = await admin.from("coach_links").select("coach_assign(data)").eq("client_id", people[3]);
        const mp = data[0].coach_assign && data[0].coach_assign.data.mealplan;
        return !!(
          mp &&
          mp.days.length === 2 &&
          mp.days[0].items.length === 4 &&
          mp.days[0].items[3].m === "s" &&
          mp.days[1].items[0].m === "b" &&
          mp.days[1].items[1].m === "l" &&
          mp.days[1].items[1].p === 0
        );
      });
      await a.waitForFunction(() => /Meal plan \| Change \| Dee's days of eating: Training day, 1,660 kcal · Rest day, 800 kcal/.test(document.querySelector("#ccBody").innerText.replace(/\s*\n+\s*/g, " | ")), null, { timeout: 10000 });
      await closeSheets(a);
      await closeSheets(d);
      await d.goto(APP + "#today");
      await d.reload();
      await d.waitForSelector("#brandTag[data-act]", { timeout: 20000 });
      await d.waitForTimeout(2500);
      await clear(d);
      await d.click("#brandTag");
      await d.waitForSelector('[data-act="coMealLog"]', { timeout: 15000 });
      assert.match(
        await text(d, "#csBody"),
        /Dee's days of eating \| Training day \| 1,660 kcal · 115 g protein \| Porridge with berries \| 350 \| Log \| Breakfast · 20 g protein[\s\S]*Rest day \| 800 kcal · 28 g protein[\s\S]*Swap any dinner for another\.[\s\S]*These are Coach Ann's figures, typed by them/i,
      );
      await shot(d, "client-meal-plan");
      await d.click('[data-act="coMealLog"][data-d="0"][data-i="0"]');
      await until("the meal in the client's own diary, marked as entered by hand", async () => {
        const day = (await docs(people[3], "days")).pop();
        return !!(day && day.data.e.some((e) => e.n === "Porridge with berries" && e.k === 350 && e.p === 20 && e.src === "Q" && e.m === "b"));
      });
      assert.equal(await d.locator("#csBody").count(), 1, "the Coach space stays open after logging");
      await clear(d);
      await closeSheets(d);
    },
  );
  await step(
    "the client's page: the diary as logged with where each figure came from, a tag, a goal, the calendar, a record of changes, and asking to see more, which the client decides",
    async () => {
      const d = browser.contexts().pop().pages()[0];
      // Dee stops sharing recovery, so there is something for the coach to ask for
      const { data: was } = await admin.from("coach_links").select("id, share").eq("client_id", people[3]);
      await admin.from("coach_links").update({ share: { ...was[0].share, recovery: false } }).eq("id", was[0].id);
      await d.reload();
      await until("the logged meal in the copy the coach may see", async () => {
        const { data } = await admin.from("coach_links").select("coach_status(data)").eq("client_id", people[3]);
        const st = [].concat(data[0].coach_status || [])[0];
        return !!(st && JSON.stringify((st.data.view || {}).days || {}).includes("Porridge with berries"));
      });
      await closeSheets(a);
      await a.reload();
      await toClients(a);
      await a.waitForSelector('[data-act="coClient"][data-id^="u:"]:has-text("Dee")', { timeout: 20000 });
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Dee")');
      await a.waitForSelector("#ccBody .ctabs");
      assert.match(await text(a, "#ccBody .ctabs"), /Check-in \| Calendar \| Roadmap \| Training \| Nutrition \| Progress \| Notes/);
      assert.match(await text(a, "#ccBody"), /Shares food, training and weight\. Not shared: recovery\.[\s\S]*Ask to see more/);
      // the diary, with the badge that says where each figure came from
      await a.click('[data-act="ccTab"][data-t="food"]');
      await a.waitForSelector("#cvDiary");
      assert.match(
        await text(a, "#cvDiary"),
        /Food diary[\s\S]*Breakfast \| 350 kcal · 20 g protein \| Porridge with berries \| 350 \| Quick add[\s\S]*The badge beside each entry says where its figures came from/i,
      );
      // the section in depth is worked out from the same shared entries, and nothing here is a sample
      assert.equal(await a.locator("#nuSample").count(), 0);
      assert.match(await a.innerText("#nuTable"), /Day by day[\s\S]*so far\s+350\s/);
      assert.match(await text(a, "#nuSources"), /How firm the figures are[\s\S]*Typed in by hand \| 100%/);
      assert.match(await text(a, "#nuMacros"), /Where the calories come from[\s\S]*Breakfast/);
      await shot(a, "coach-client-diary", true);
      // a tag: the coach's own label, never sent to the client
      await a.click('[data-act="coTag"]');
      await a.fill("#tgNew", "January intake");
      await a.click('[data-act="tagAdd"]');
      await a.click('.sheet >> nth=-1 >> .sheet-f [data-act="close"]');
      assert.match(await text(a, "#ccBody"), /January intake/);
      // a goal with a target weight, measured from the weigh-ins they share
      await a.click('[data-act="ccTab"][data-t="road"]');
      await a.click('[data-act="cvGoal"]');
      await a.fill("#cvgT", "Reach 82 kg");
      await a.fill("#cvgK", "82");
      await a.click('[data-act="cvGoalSave"]');
      assert.match(await text(a, "#cvGoals"), /Reach 82 kg/);
      await a.click('[data-act="ccTab"][data-t="over"]');
      assert.match(await text(a, "#cvTimeline"), /Timeline[\s\S]*Logged \d+ things?, [\d,]+ kcal/);
      await shot(a, "coach-client-overview", true);
      // the month, and the record of what the coach changed
      await a.click('[data-act="ccTab"][data-t="cal"]');
      assert.match(await text(a, "#cvCal"), /Today[\s\S]*kcal[\s\S]*logged/i);
      await shot(a, "coach-client-calendar", true);
      await a.click('[data-act="ccTab"][data-t="notes"]');
      assert.match(await text(a, "#cvLog"), /What you changed, and why[\s\S]*Sent a meal plan \| Add why/);
      // asking to see recovery: a question for the client, and nothing changes unless they agree
      await a.click('[data-act="ccTab"][data-t="over"]');
      await a.click('[data-act="coAskShare"]');
      await a.click('.sheet >> nth=-1 >> .chk[data-area="recovery"]');
      await a.fill("#asWhy", "To plan your hard days");
      await a.click('[data-act="coAskShareGo"]');
      const shared = async () =>
        (await admin.from("coach_links").select("share").eq("client_id", people[3])).data[0].share.recovery;
      assert.equal(await shared(), false, "asking shares nothing");
      await d.reload();
      await d.waitForSelector("#cgAsk", { timeout: 25000 });
      assert.match(await text(d, "#cgAsk"), /From your coach, Coach Ann \| Share recovery too\? \| "To plan your hard days"[\s\S]*switch it off again at any time/);
      await shot(d, "client-ask-share");
      await d.click('[data-act="cgAskYes"]');
      await until("recovery shared, by the client's own choice", shared);
      await d.waitForFunction(() => !document.querySelector("#cgAsk"));
      // the tag stayed on the coach's side
      const { data: sent } = await admin.from("coach_links").select("coach_assign(data)").eq("client_id", people[3]);
      assert.doesNotMatch(JSON.stringify(sent), /January intake/);
      await closeSheets(a);
    },
  );
  await step(
    "a comment on a meal shows under it for the client and in the conversation; a saved reply; a message for later that can be taken back; seen; a daily pulse",
    async () => {
      const d = browser.contexts().pop().pages()[0];
      await closeSheets(a);
      await toClients(a);
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Dee")');
      await a.click('[data-act="ccTab"][data-t="food"]');
      await a.waitForSelector('#cvDiary [data-act="cmtOn"][data-k="meal"]');
      await a.click('#cvDiary [data-act="cmtOn"][data-k="meal"]');
      assert.match(await text(a, ".sheet >> nth=-1"), /Comment for Dee \| On Porridge with berries, /);
      await a.fill("#cmtT", "Good start to the day");
      await a.click("#cmtGo");
      await until("the comment on the server, saying what it is about", async () => {
        const { data } = await admin.from("coach_messages").select("body, ref").eq("body", "Good start to the day");
        return data.length === 1 && data[0].ref.k === "meal" && data[0].ref.n === "Porridge with berries";
      });
      await a.waitForSelector("#cvDiary .cmt");
      assert.match(await text(a, "#cvDiary"), /You Good start to the day/);
      // the client: under the meal on Today, and in the conversation with what it was about
      await d.reload();
      await d.click('.tabs [data-tab="nutrition"]'); // the diary is on Nutrition
      await d.waitForSelector("#main .cmt", { timeout: 25000 });
      assert.match(await text(d, "#main"), /Porridge with berries[\s\S]*Coach Ann Good start to the day/);
      await shot(d, "client-meal-comment");
      await d.click("#main .cmt");
      await d.waitForSelector("#chBody .bub-ref");
      assert.match(await text(d, "#chBody"), /On Porridge with berries, [^|]*\| Good start to the day/);
      await until("the client's read time on the server", async () =>
        (await admin.from("coach_reads").select("user_id")).data.some((r) => r.user_id === people[3]),
      );
      await closeSheets(d);
      // the coach: the conversation says it was seen
      await a.click('#ccBody .cv-qa [data-act="chat"]');
      await a.waitForSelector("#chBody .ch-seen", { timeout: 25000 });
      // a saved reply, with the client's name filled in
      await a.click('.ch-x [data-act="snips"]');
      await a.fill("#snN", "Missed check-in");
      await a.fill("#snT", "Hi {name}, I have not had your check-in yet.");
      await a.click('[data-act="snipAdd"]');
      await a.click('[data-act="snipUse"]');
      assert.equal(await a.inputValue("#chT"), "Hi Dee, I have not had your check-in yet.");
      // written now, sent later; the client sees nothing of it, and it can be taken back
      await a.click('.ch-x [data-act="chatLater"]');
      await a.click("#clGo");
      await until("the message waiting on the server", async () => (await admin.from("coach_outbox").select("id")).data.length === 1);
      await a.waitForSelector("#chBody .bub.later");
      assert.match(await text(a, "#chBody"), /Hi Dee, I have not had your check-in yet\. \| Goes tomorrow at 07:00 · Take back/);
      assert.equal(await a.inputValue("#chT"), "");
      assert.equal(
        (await admin.from("coach_messages").select("id").eq("body", "Hi Dee, I have not had your check-in yet.")).data.length,
        0,
        "nothing is in the conversation before its time",
      );
      await shot(a, "coach-chat-later", true);
      await a.click('#chBody [data-act="outCancel"]');
      await until("the message taken back", async () => (await admin.from("coach_outbox").select("id")).data.length === 0);
      // the conversation itself. The client gets to it from the button above the microphone, and it is a page
      // of its own, not a sheet
      // Messages is the first tile in Hub, with the coach's own photo since they added one to their page
      await d.click('.tabs [data-tab="hub"]');
      await d.waitForSelector('#hubMsgs img.hub-face[src^="data:image/jpeg"]');
      assert.equal(await d.locator("#msgFab").count(), 0, "the floating chat button is gone");
      await shot(d, "client-hub");
      await d.click("#hubMsgs");
      await d.waitForSelector('#chBody .bub[data-id^="m"]');
      assert.equal(
        await d.evaluate(() => document.querySelector(".scrim.chat-pg .sheet").offsetHeight === document.querySelector("#app").offsetHeight),
        true,
        "the conversation fills the screen",
      );
      assert.match(await text(d, ".ch-h"), /Coach Ann/);
      assert.equal(await d.locator('.ch-h img.av.ph[src^="data:image/jpeg"]').count(), 1, "and it heads the conversation");
      assert.match(await text(d, "#chBody"), /Press and hold|Right-click/, "how to react is said once");
      // press and hold a message (a right-click here): a reaction, which the coach sees without doing anything
      const first = '#chBody .bub:has-text("Good start to the day") >> nth=0';
      await d.click(first, { button: "right" });
      await d.waitForSelector(".rx-menu");
      await d.click('.rx-menu [data-act="chReact"][data-k="heart"]');
      await d.waitForSelector("#chBody .bub.has-rx .rx");
      await until("the reaction on the server", async () =>
        (await admin.from("coach_reactions").select("kind, user_id")).data.some((r) => r.kind === "heart" && r.user_id === people[3]),
      );
      await a.waitForSelector("#chBody .bub.has-rx .rx", { timeout: 15000 });
      assert.equal(await d.locator("#chBody .ch-tip").count(), 0, "the line that says how is gone once it has been done");
      // a reply to that one message, with typing shown to the coach while it is written
      await d.click(first, { button: "right" });
      await d.click('.rx-menu [data-act="chReply"]');
      assert.match(await text(d, "#chReply"), /Replying to\s+Good start to the day/);
      await d.type("#chT", "Thanks, it kept me full", { delay: 40 });
      await a.waitForSelector("#chBody .typing", { timeout: 15000 });
      await d.click('[data-act="chatGo"]');
      await d.waitForSelector("#chBody .bub.me .bub-q");
      assert.match(await text(d, "#chBody .bub.me >> nth=-1"), /Good start to the day \| Thanks, it kept me full/);
      await until("the reply on the server, naming the message it answers", async () => {
        const { data } = await admin.from("coach_messages").select("ref").eq("body", "Thanks, it kept me full");
        return data.length === 1 && data[0].ref.k === "msg" && data[0].ref.n === "Good start to the day" && /^m\d+$/.test(data[0].ref.id);
      });
      // it arrives on the coach's side in a couple of seconds, and the client sees it was seen
      await a.waitForSelector('#chBody .bub:has-text("Thanks, it kept me full")', { timeout: 15000 });
      await a.waitForFunction(() => !document.querySelector("#chBody .typing"), null, { timeout: 15000 });
      await d.waitForSelector("#chBody .ch-st.ch-seen", { timeout: 20000 });
      await shot(d, "client-chat");
      // the same reaction again takes it back
      await d.click(first, { button: "right" });
      await d.click('.rx-menu [data-act="chReact"][data-k="heart"]');
      await until("the reaction gone from the server", async () => (await admin.from("coach_reactions").select("kind")).data.length === 0);
      // notifications on this computer: off until the bell is pressed. (The browser's own notification is
      // stood in for here, and the page is told it is not the window in front.)
      await d.evaluate(() => {
        window.__notes = [];
        const N = function (title, o) {
          window.__notes.push(title + ": " + o.body);
        };
        N.permission = "default";
        N.requestPermission = async () => (N.permission = "granted");
        window.Notification = N;
        document.hasFocus = () => false;
      });
      assert.equal(await d.getAttribute(".ch-bell", "aria-pressed"), "false");
      await d.click(".ch-bell");
      await d.waitForSelector('.ch-bell[aria-pressed="true"]');
      await closeSheets(d);
      // a message the other person has not opened yet says Sent, not Seen; messages in a row sit as one run
      await a.fill("#chT", "Glad to hear it");
      await a.keyboard.press("Enter");
      await a.waitForSelector('#chBody .bub.me:has-text("Glad to hear it")');
      await a.fill("#chT", "Same again tomorrow");
      await a.click('[data-act="chatGo"]');
      await a.waitForSelector('#chBody .bub.me.run:has-text("Same again tomorrow")');
      assert.equal(await a.innerText("#chBody .ch-st"), "Sent");
      // the client is somewhere else in Ember: the tab's title counts what is unread, and the notification they
      // asked for says who wrote and the first line
      await until("the unread count in the client's tab title", async () => /^\(2\) Ember$/.test(await d.title()), 45000);
      const notes = await d.evaluate(() => window.__notes);
      assert.ok(notes.length >= 1 && /^Coach Ann: .*Same again tomorrow/.test(notes[notes.length - 1]), JSON.stringify(notes));
      // and the Hub tab carries the count: the two unread, plus any form now due, which depends on the weekday
      // the run falls on (the weekly check-in counts from its day), so it is never fewer than two
      const hubN = Number(await d.innerText("#hubN"));
      assert.ok(hubN >= 2, "and the Hub tab carries the count: " + hubN);
      await shot(a, "coach-chat", true);
      await a.keyboard.press("Escape");
      // on a phone the coach has every conversation under one tab, unread first
      await closeSheets(a);
      await a.click('nav.tabs [data-tab="msgs"]');
      await a.waitForSelector("#mxPhone .crow");
      assert.match(await text(a, "#mxPhone .crow >> nth=0"), /Dee[\s\S]*You: Same again tomorrow/);
      await shot(a, "coach-messages-phone");
      await a.click('nav.tabs [data-tab="clients"]');
      await toClients(a);
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Dee")');
      await a.waitForSelector("#ccBody");
      // a daily pulse: the coach asks, the client taps three times, the coach sees a line
      await sec(a, "ck");
      await a.click('#cgPulse [data-act="coPulse"]');
      await until("the pulse asked for on the server", async () => {
        const { data } = await admin.from("coach_links").select("coach_assign(data)").eq("client_id", people[3]);
        const as = [].concat(data[0].coach_assign || [])[0];
        return !!(as && as.data.pulse && as.data.pulse.on === true);
      });
      await d.reload();
      await d.waitForSelector("#pulseCard [data-act='pulseSet']", { timeout: 25000 });
      assert.match(await text(d, "#pulseCard"), /For your coach, Coach Ann \| How are you today\? \| Mood[\s\S]*Energy[\s\S]*Hunger/);
      await shot(d, "client-pulse");
      for (const [k, n] of [["m", 4], ["e", 3], ["h", 2]]) await d.click(`#pulseCard [data-k="${k}"][data-n="${n}"]`);
      await d.waitForSelector("button#pulseCard");
      assert.match(await text(d, "#pulseCard"), /Today's pulse sent \| Mood 4 · Energy 3 · Hunger 2 out of 5/);
      await d.reload();
      await until(
        "the pulse in the copy the coach may see",
        async () => {
          const { data } = await admin.from("coach_links").select("coach_status(data)").eq("client_id", people[3]);
          const st = [].concat(data[0].coach_status || [])[0];
          return !!(st && Object.values(st.data.view.profile.hist || {}).some((h) => h.pm === 4 && h.pe === 3 && h.ph === 2));
        },
        75000,
      );
      await closeSheets(a);
      await a.reload();
      await toClients(a);
      await a.waitForSelector('[data-act="coClient"][data-id^="u:"]:has-text("Dee")', { timeout: 20000 });
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Dee")');
      await sec(a, "ck");
      assert.match(await text(a, "#cgPulse"), /Daily pulse \| Stop asking \| Mood \| 4\.0 \| Energy \| 3\.0 \| Hunger \| 2\.0/);
      await shot(a, "coach-pulse", true);
      await closeSheets(a);
    },
  );
  await step(
    "a form with a question that hangs on another and a photo question; a quick change with the reply is in place for the client straight away",
    async () => {
      const d = browser.contexts().pop().pages()[0];
      await closeSheets(a);
      await toClients(a);
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Dee")');
      await sec(a, "ck");
      await a.click('[data-act="cgCkForm"][data-kind="ck"]');
      await a.click('.sheet >> nth=-1 >> [data-act="cfNew"][data-kind="checkin"]');
      await a.fill("#feTitle", "Dee's check-in");
      await a.fill("#feQ0", "Any pain this week?");
      await a.selectOption("#feK0", "yn");
      while ((await a.locator('[id^="feQ"]').count()) > 1) await a.click('[data-act="feDel"] >> nth=-1');
      await a.click('[data-act="feAdd"]');
      await a.fill("#feQ1", "Where, and how bad?");
      await a.selectOption("#feK1", "long");
      await a.selectOption("#feIf1", "0|Yes");
      await a.click('[data-act="feAdd"]');
      await a.fill("#feQ2", "This week's photos");
      await a.selectOption("#feK2", "photo");
      await a.click('[data-act="cfSave"]');
      await a.waitForFunction(() => !document.querySelector("#feTitle"));
      await a.waitForFunction(() => /Dee's check-in/.test(document.querySelector("#ckPick option:checked").textContent));
      await a.selectOption("#ckWd", "0");
      // due on Monday from midnight, so the client has it whatever day and hour the test runs
      await a.fill("#ckTm", "00:00");
      await a.click('[data-act="cgCkFormSave"]');
      await until("the form on the server, with its condition", async () => {
        const { data } = await admin.from("coach_links").select("coach_assign(data)").eq("client_id", people[3]);
        const ck = ([].concat(data[0].coach_assign || [])[0] || { data: {} }).data.checkin;
        return !!(ck && ck.form.title === "Dee's check-in" && ck.form.qs[1].if && ck.form.qs[1].if.v === "Yes" && ck.form.qs[2].k === "photo");
      });
      await closeSheets(a);
      // the client: the second question appears only on Yes; a photo is shared by its own button
      await d.reload();
      await d.waitForSelector('[data-act="cgCheckin"][data-kind="checkin"]', { timeout: 25000 });
      await d.click('[data-act="cgCheckin"][data-kind="checkin"]');
      assert.equal(await d.locator("#ckA1").isVisible(), false);
      await d.click('#ckA0 [data-v="Yes"]');
      assert.equal(await d.locator("#ckA1").isVisible(), true);
      await d.fill("#ckA1", "Left knee, mild");
      await d.click('#ckA0 [data-v="No"]');
      assert.equal(await d.locator("#ckA1").isVisible(), false);
      const before = (await admin.from("coach_photos").select("path")).data.length;
      // the photo question is asked on the second step, Photos
      await d.click("#ckGo");
      await d.waitForSelector("#ckA2", { state: "visible" });
      const [chooser] = await Promise.all([d.waitForEvent("filechooser"), d.click('#ckA2 [data-act="fmPhoto"][data-pose="side"]')]);
      await chooser.setFiles(fileURLToPath(new URL("../../prototype/test/p1.jpg", import.meta.url)));
      await d.waitForSelector("#phGoBtn");
      assert.match(await text(d, ".sheet >> nth=-1"), /For your check-in\. Sharing it lets your coach see this one photo[\s\S]*Keep it private \| Save and share with my coach/);
      assert.equal(await d.locator('.sheet >> nth=-1 >> [data-seg="phPose"] [aria-pressed="true"]').innerText(), "Side");
      await shot(d, "client-checkin-photo");
      await d.click("#phGoBtn");
      await d.waitForFunction(() => !document.querySelector("#phGoBtn"));
      await until("the photo shared by name", async () => (await admin.from("coach_photos").select("path")).data.length === before + 1);
      assert.match(await text(d, "#ckA2"), /Front \| Side shared \| Back/);
      await d.click("#ckGo");
      await d.waitForFunction(() => /^Send to /.test(document.querySelector("#ckGo").innerText));
      await d.click("#ckGo");
      await until("the check-in on the server, without the question that was not asked", async () => {
        const { data } = await admin.from("coach_checkins").select("answers, title").eq("title", "Dee's check-in");
        return (
          data.length === 1 &&
          data[0].answers[0].a === "No" &&
          data[0].answers[1].a === "" &&
          data[0].answers[1].skip === 1 &&
          data[0].answers[2].a === "Side"
        );
      });
      await clear(d);
      // the coach: the review leaves out what was not asked, shows the photo, and sends targets with the reply
      await a.reload();
      // the row's own button opens the most pressing thing, this week's check-in; older ones are listed under it
      await toHome(a);
      await a.waitForSelector('#coQueue button.btn[data-act="cgInboxOpen"]:not([data-link^="sample:"])', { timeout: 20000 });
      await a.click('#coQueue button.btn[data-act="cgInboxOpen"]:not([data-link^="sample:"])');
      await a.waitForSelector("#ckrBody", { timeout: 15000 });
      // the photo they shared that week is in the panel, with the answers (it can arrive a moment later)
      await a.waitForSelector("#ckrBody .pht img", { timeout: 15000 }).catch(async (e) => {
        throw new Error(e.message.split("\n")[0] + " | the review read: " + (await text(a, ".sheet >> nth=-1")).slice(0, 1500));
      });
      const rv = await ckrRead(a);
      assert.match(rv, /^\s*Dee\b[\s\S]{0,160}Check-in, \d+ \w+/);
      assert.match(rv, /Any pain this week\? \| No/);
      assert.match(rv, /This week's photos \| Side/);
      assert.match(rv, /Your reply/);
      assert.doesNotMatch(rv, /Where, and how bad/);
      await shot(a, "coach-review", true);
      await a.fill("#ckReply", "Good week. Calories come down a touch.");
      // quick changes beside the check-in: saved as each field is left, and in place for the client straight away
      await a.fill('[data-qc="k"]', "2050");
      await a.press('[data-qc="k"]', "Tab");
      await a.fill('[data-qc="p"]', "150");
      await a.press('[data-qc="p"]', "Tab");
      const tNow = async () => {
        const { data } = await admin.from("coach_links").select("coach_assign(data)").eq("client_id", people[3]);
        return ([].concat(data[0].coach_assign || [])[0] || { data: {} }).data.t;
      };
      await until("the quick change on the server, marked to apply now", async () => {
        const t = await tNow();
        return !!(t && t.k === 2050 && t.p === 150 && t.now === 1);
      });
      await a.waitForSelector("#ckrChg p");
      await a.click("#ckSend");
      let fb = "";
      await until("the reply sent, with the changes as its last lines", async () => {
        fb = (await admin.from("coach_checkins").select("feedback").eq("title", "Dee's check-in")).data[0].feedback || "";
        return !!fb;
      });
      assert.match(fb, /^Good week\. Calories come down a touch\.\n\nChanges for this week:\nCalories (up to|down to|set to) 2,050\. Protein (up to|down to|set to) 150 g\.$/);
      await d.reload();
      await d.waitForSelector("#planUpd", { timeout: 25000 });
      assert.match(await text(d, "#planUpd"), /Your plan has been updated \| Calories (up to|down to|set to) 2,050\. Protein (up to|down to|set to) 150 g\./);
      assert.equal(await d.locator('[data-act="cgOfferYes"][data-k="t"]').count(), 0, "nothing to accept");
      await until("the change in the client's own targets", async () => {
        const t = ((await docs(people[3], "profile"))[0] || { data: {} }).data.t || {};
        return t.k === 2050 && t.p === 150;
      });
      await d.waitForSelector("#fbReady", { timeout: 25000 });
      assert.match(await text(d, "#fbReady"), /Feedback on your check-in \| Ready \| Good week\. Calories come down a touch\. \| One change for this week\./);
      await d.click('#planUpd [data-act="planUpdOk"]');
      await closeSheets(a);
    },
  );
  await step(
    "depth: a maintenance estimate from their weeks, calories for training days, a habit that ticks itself, a meal plan line from the food list, and a progress report",
    async () => {
      const d = browser.contexts().pop().pages()[0];
      await closeSheets(a);
      // three finished weeks, logged and weighed: 2,000 kcal a day while the average fell 0.6 kg in a fortnight
      const link = (await admin.from("coach_links").select("id").eq("client_id", people[3])).data[0].id;
      const monday = (n) => {
        const t = new Date();
        t.setDate(t.getDate() - ((t.getDay() + 6) % 7) - 7 * n);
        return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
      };
      for (const [n, kg] of [
        [4, 86.6],
        [3, 86.3],
        [2, 86.0],
      ])
        await admin.from("coach_weeks").upsert({
          link_id: link,
          week: monday(n),
          data: { week: monday(n), kg, kcal: 2000, prot: 130, days: 6, weighs: 3, sess: 3, plan: 3 },
        });
      await admin.from("coach_weeks").delete().eq("link_id", link).eq("week", monday(1));
      await a.reload();
      await toClients(a);
      await a.waitForSelector('[data-act="coClient"][data-id^="u:"]:has-text("Dee")', { timeout: 20000 });
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Dee")');
      await a.click('[data-act="ccTab"][data-t="food"]');
      // intake less the energy in the weight lost: 0.6 kg x 7,700 over 14 days is 330 a day above what they ate
      await a.waitForSelector("#cvMaint", { timeout: 15000 });
      assert.match(
        await text(a, "#cvMaint"),
        /Maintenance \| Estimate \| 2,330 \| kcal a day would hold their weight level \| Over 3 logged weeks they ate about 2,000 kcal a day and their weekly average went from 86\.6 kg to 86 kg\.[\s\S]*not measured/i,
      );
      await shot(a, "coach-nutrition", true);
      // targets with a different figure for training days: an offer, as ever
      await a.click('#ccBody section [data-act="coTargets"]');
      await a.fill("#ctK", "2100");
      await a.fill("#ctP", "150");
      await a.fill("#ctKT", "2400");
      await a.click('[data-act="coTargetsSave"]');
      await d.reload();
      await d.waitForSelector('[data-act="cgOfferYes"][data-k="t"]', { timeout: 25000 });
      assert.match(await text(d, "#main"), /New targets \| 2,100 kcal a day, 2,400 kcal on training days, 150 g protein/);
      await d.click('[data-act="cgOfferYes"][data-k="t"]');
      await until("the training-day calories in the client's own targets", async () => {
        const t = (await docs(people[3], "profile"))[0].data.t;
        return t.k === 2100 && t.kT === 2400;
      });
      // a meal plan line picked from Ember's food list, with its figures
      await a.click('[data-act="coMeal"]');
      await a.click('[data-act="cmFood"][data-i="2"]');
      await a.fill("#cmQ", "porridge");
      await a.waitForSelector('#cmRes [data-act="cmPick"]');
      await a.click('#cmRes [data-act="cmPick"] >> nth=0');
      assert.match(await a.inputValue("#cmD2"), /^Breakfast: [^|]*orridge[^|]* \| \d+ \| \d+$/i);
      assert.match(await text(a, "#cmTot2"), /\d+ kcal and \d+ g protein in 1 meal, against 2,100 kcal and 150 g/);
      await a.keyboard.press("Escape");
      // a habit that ticks itself
      await sec(a, "habits");
      await a.click('#cvHab [data-act="coHabits"]');
      while (await a.locator('[data-act="hbDel"]').count()) await a.click('[data-act="hbDel"] >> nth=0');
      await a.click('[data-act="hbNew"][data-n="Hit your protein target"]');
      await a.click('[data-act="hbDone"]');
      await a.click('[data-act="hbNew"][data-n="Weigh in"]');
      await a.click('[data-act="hbDone"]');
      await a.click('[data-act="hbSave"]');
      await until("the habits on the server, each knowing it ticks itself", async () => {
        const { data } = await admin.from("coach_links").select("coach_assign(data)").eq("client_id", people[3]);
        const h = ([].concat(data[0].coach_assign || [])[0] || { data: {} }).data.habits;
        return !!(h && h.list.length === 2 && h.list[0].auto === "protein" && h.list[1].auto === "weigh");
      });
      // a progress report: their own figures, with the coach's words
      await a.click('[data-act="ccTab"][data-t="prog"]');
      await a.click('#cvReport [data-act="coReport"]');
      assert.match(await text(a, ".sheet >> nth=-1"), /A progress report for Dee[\s\S]*from what Dee shares[\s\S]*Weight \| 86\.6 kg to 86 kg \(-0\.6 kg\)[\s\S]*Calories \| 2,000 kcal a day/);
      await a.fill("#rpNote", "Three steady weeks. Proud of the consistency.");
      await shot(a, "coach-report", true);
      await a.click('[data-act="coReportSend"]');
      await d.reload();
      await d.waitForSelector("#reportCard", { timeout: 25000 });
      const home = await text(d, "#main");
      assert.match(home, /From your coach, Coach Ann \| Your \d weeks[\s\S]*Weight \| 86\.6 kg to 86 kg \(-0\.6 kg\)[\s\S]*Three steady weeks\. Proud of the consistency\./);
      // the weigh-in habit is already done today (Dee weighed in), and says it ticks itself
      const weigh = '#todo [data-act="hbTick"]:has-text("Weigh in")';
      assert.match(await d.textContent(weigh), /Weigh in\s*Ticks itself/);
      assert.equal(await d.getAttribute(weigh, "aria-pressed"), "true");
      await shot(d, "client-report");
      await d.click('[data-act="reportSeen"]');
      assert.equal(await d.locator("#reportCard").count(), 0);
      await closeSheets(a);
    },
  );
  await step(
    "a course is lessons done in order, and the coach sees how far along; a programme paused by the coach plans nothing until it is started again",
    async () => {
      const d = browser.contexts().pop().pages()[0];
      const assign = async () => {
        const { data } = await admin.from("coach_links").select("coach_assign(data)").eq("client_id", people[3]);
        return ([].concat(data[0].coach_assign || [])[0] || { data: {} }).data;
      };
      await closeSheets(a);
      await toLibrary(a);
      await a.click('[data-act="lbShelf"][data-s="vault"]');
      await a.click('[data-act="coVault"]');
      await a.fill("#vtT", "# Course: Basics\nWhat a calorie is | example.com/one | Start here\nProtein | example.com/two | Then this\n# Extras\nA night out | example.com/night\n# Course: Sleep, one a day\nWind down | example.com/a | First\nLight | example.com/b | Second");
      await a.click('[data-act="coVaultSave"]');
      await until("the course in what the client has been given", async () => {
        const v = (await assign()).vault;
        return !!(v && v.list.length === 5 && v.list[0].f === "Course: Basics");
      });
      await d.reload();
      await d.waitForSelector("#brandTag[data-act]", { timeout: 25000 });
      await d.click("#brandTag");
      await d.waitForSelector("#csBody .lesson");
      assert.match(await text(d, "#csBody"), /Basics \| 0 of 2 done \| 1\. What a calorie is \| Start here \| Open \| 2\. Protein \| After the one before[\s\S]*A night out[\s\S]*Extras/i);
      assert.equal(await d.locator("#csBody .lesson >> nth=1 >> [data-act='lessonDone']").isDisabled(), true);
      await shot(d, "client-course");
      await d.click("#csBody .lesson >> nth=0 >> [data-act='lessonDone']");
      await d.waitForFunction(() => /1 of 2 done/i.test(document.querySelector("#csBody").innerText));
      assert.equal(await d.locator("#csBody .lesson >> nth=1 >> [data-act='lessonDone']").isDisabled(), false);
      // a course with a pace: the next lesson opens the day after the one before is done
      assert.match(await text(d, "#csBody"), /Sleep \| 0 of 2 done \| 1\. Wind down \| First/i);
      await d.click("#csBody .lesson >> nth=2 >> [data-act='lessonDone']");
      await d.waitForFunction(() => /2\. Light\s*Opens tomorrow/i.test(document.querySelector("#csBody").innerText));
      assert.equal(await d.locator("#csBody .lesson >> nth=3 >> [data-act='lessonDone']").isDisabled(), true);
      await until("how far along, in the copy the coach may see", async () => {
        const { data } = await admin.from("coach_links").select("coach_status(data)").eq("client_id", people[3]);
        const st = [].concat(data[0].coach_status || [])[0];
        return !!(st && st.data.less && st.data.less.Basics && st.data.less.Basics[0] === 1 && st.data.less.Basics[1] === 2);
      });
      await closeSheets(d);
      await a.reload();
      await toClients(a);
      await a.waitForSelector('[data-act="coClient"][data-id^="u:"]:has-text("Dee")', { timeout: 20000 });
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Dee")');
      await sec(a, "files");
      assert.match(await text(a, "#cvCourses"), /Courses[\s\S]*Basics \| 1 of 2 lessons/);
      assert.match(await text(a, "#cvCourses"), /Sleep \| 1 of 2 lessons/, "a course's pace is not part of its name");
      // pausing the programme
      await a.click('[data-act="ccTab"][data-t="train"]');
      await a.click("#coHold");
      await a.fill("#hdWhy", "Away until the 14th");
      await a.click('[data-act="coHoldGo"]');
      await until("the pause on the server", async () => ((await assign()).hold || {}).on === true);
      await a.waitForFunction(() => /Start it again/.test(document.querySelector("#ccBody").innerText));
      assert.match(await text(a, "#ccBody"), /Paused today: Away until the 14th \| Start it again/);
      await d.reload();
      await d.waitForSelector("#holdStrip", { timeout: 25000 });
      assert.match(await text(d, "#holdStrip"), /Your programme is paused by Coach Ann: Away until the 14th\. Nothing is planned or counted as missed/);
      await shot(d, "client-hold");
      await a.click("#coHold");
      await until("the programme running again", async () => ((await assign()).hold || {}).on === false);
      await d.reload();
      await d.waitForSelector('#todo [data-act="hbTick"]', { timeout: 25000, state: "attached" });
      // the page may be drawn once from what the device remembered, before the server's answer arrives
      await d.waitForSelector("#holdStrip", { state: "detached", timeout: 25000 });
      assert.equal(await d.locator("#holdStrip").count(), 0);
      // the days of the week to train on: suggested by the coach, set only if the client says so
      await a.click('#cgDays [data-act="coDays"]');
      for (const b of await a.locator('#dyPick [aria-pressed="true"]').all()) await b.click();
      await a.click('#dyPick [data-n="0"]');
      await a.click('#dyPick [data-n="3"]');
      await a.click('[data-act="coDaysSend"]');
      await until("the days offered on the server", async () => JSON.stringify(((await assign()).days || {}).days) === "[0,3]");
      await d.reload();
      await d.waitForSelector('[data-act="cgOfferYes"][data-k="days"]', { timeout: 25000 });
      assert.match(await text(d, "#main"), /Training days \| Your coach suggests training on Monday and Thursday\./);
      const before = (await docs(people[3], "profile"))[0].data.plan;
      assert.notDeepEqual((before || {}).days, [0, 3], "nothing changes until they accept");
      await d.click('[data-act="cgOfferYes"][data-k="days"]');
      await until("the days in the client's own calendar", async () => JSON.stringify(((await docs(people[3], "profile"))[0].data.plan || {}).days) === "[0,3]");
      await closeSheets(a);
    },
  );
  await step(
    "an automation is the coach's own message: it waits in the queue to be sent, changed or skipped, and what it did is kept",
    async () => {
      await closeSheets(a);
      await a.click('nav.tabs [data-tab="clients"]');
      await a.click('nav.tabs [data-tab="more"]'); // under More on a phone
      await a.click('#main [data-act="coRules"]');
      assert.match(await text(a, "#rulesBody"), /Your rules run on Ember every fifteen minutes[\s\S]*Pause every rule[\s\S]*Add a rule[\s\S]*Ready-made sets[\s\S]*First fortnight[\s\S]*Weekly rhythm/i);
      await a.click('#rulesBody [data-act="auEdit"]:has-text("Add a rule")');
      await a.selectOption("#aueKind", "joined");
      await a.selectOption("#aueAct", "msg");
      await a.fill("#aueN", "0");
      await a.fill("#aueT", "Welcome aboard, {name}. Log one thing today.");
      await a.click('[data-act="auEditSave"]');
      await a.waitForSelector("#rulesBody .au-rule");
      assert.match(await text(a, "#rulesBody .au-rule >> nth=0"), /A new client · Send my message[\s\S]*The day they join \| Welcome aboard, \{name\}\. Log one thing today\.[\s\S]*On \| Ask me first/);
      await shot(a, "coach-automations", true);
      await closeSheets(a);
      // nothing is sent by adding the rule: with "Ask me first" on it waits in the queue, the client's name filled in
      await until(
        "the rule's run for Dee on the server",
        async () => (await admin.from("coach_rule_runs").select("id").eq("kind", "joined").eq("state", "pending")).data.length > 0,
        20000,
      ).catch((e) => {
        throw new Error(e.message + " | the function answered: " + autoLog.join(" ; "));
      });
      await toHome(a);
      if (await a.locator('#coQueue [data-act="dhAll"]').count()) await a.click('#coQueue [data-act="dhAll"]');
      await a.waitForSelector('#coQueue .dh-row:has-text("Dee") button.btn[data-act="runSend"]', { timeout: 20000 });
      assert.match(await text(a, '#coQueue .dh-row:has-text("Dee"):has([data-act="runSend"])'), /A new client: send my message, ready to go · Welcome aboard, Dee\. Log one thing today\./);
      const sent = async (body) => (await admin.from("coach_messages").select("id").eq("body", body)).data.length;
      assert.equal(await sent("Welcome aboard, Dee. Log one thing today."), 0);
      await a.click('#coQueue .dh-row:has-text("Dee") button.btn[data-act="runSend"]');
      await until("the coach's own words in Dee's conversation", async () => (await sent("Welcome aboard, Dee. Log one thing today.")) === 1);
      // the app has finished with it: the row has left the queue
      await a.waitForFunction(
        () => ![...document.querySelectorAll("#coQueue .dh-row")].some((r) => /Dee/.test(r.textContent) && r.querySelector('[data-act="runSend"]')),
        null,
        { timeout: 15000 },
      );
      // it does not fire a second time for the same client, and the record says what happened
      await a.reload();
      await toHome(a);
      await a.waitForSelector("#coQueue", { timeout: 20000 });
      await a.waitForTimeout(1500);
      assert.equal(await a.locator('#coQueue .dh-row:has-text("Dee") [data-act="runSend"]').count(), 0);
      assert.equal(await sent("Welcome aboard, Dee. Log one thing today."), 1);
      await a.click('nav.tabs [data-tab="more"]'); // under More on a phone
      await a.click('#main [data-act="coRules"]');
      await a.waitForFunction(() => /What your rules did/i.test(document.querySelector("#rulesBody")?.innerText || ""), null, { timeout: 15000 });
      assert.match(await text(a, "#rulesBody"), /What your rules did \| A new client: Dee \| Today · Sent, by you/i);
      await closeSheets(a);
    },
  );
  await step(
    "the business side: a lead to get back to, an agreement signed by typing a name, a health screening that flags a yes, a pack of sessions that counts down, and an export",
    async () => {
      const d = browser.contexts().pop().pages()[0];
      const assign = async () => {
        const { data } = await admin.from("coach_links").select("coach_assign(data)").eq("client_id", people[3]);
        return ([].concat(data[0].coach_assign || [])[0] || { data: {} }).data;
      };
      const today = new Date().toLocaleDateString("en-CA");
      await closeSheets(a);
      await a.click('nav.tabs [data-tab="clients"]');
      // a lead, with a day to get back to them: it is the coach's own list, and it lands in the queue on the day
      await a.click('nav.tabs [data-tab="more"]'); // under More on a phone
      await a.click('#main [data-tab="biz"]');
      // Sales: someone added by hand, with a follow-up for today, kept in the database and not in the coach's record
      await a.waitForSelector("#slAddBtn", { timeout: 20000 });
      await a.click("#slAddBtn"); // adding is one line now; the full form is a press away
      await a.waitForSelector("#slQaFull");
      await a.click("#slQaFull");
      await a.waitForSelector("#slFirst");
      await a.fill("#slFirst", "Fiona");
      await a.fill("#slLast", "Kelly");
      await a.fill("#slEmail", "fiona@example.test");
      await a.fill("#slNote", "Wants to run a 10 km in the spring");
      await a.click("#slAddGo");
      await a.waitForSelector("#slOne", { timeout: 20000 });
      await a.click('#slNext [data-act="slTask"]');
      await a.waitForSelector("#slTkWhat");
      await a.fill("#slTkWhat", "Send the outline");
      await a.fill("#slTkDue", today);
      await a.click("#slTkSave");
      await until("the lead and its follow-up on the server", async () => {
        const { data } = await admin.from("coach_leads").select("id, first").eq("first", "Fiona");
        if (!data || data.length !== 1) return false;
        const t = await admin.from("coach_lead_tasks").select("what, due").eq("lead_id", data[0].id);
        return (t.data || []).some((x) => x.what === "Send the outline" && x.due === today);
      });
      await a.waitForFunction(() => /Send the outline/.test(document.querySelector("#slNext")?.innerText || ""));
      assert.match(await text(a, "#slTl"), /Wants to run a 10 km in the spring/);
      await shot(a, "coach-leads", true);
      await closeSheets(a);
      await a.click('nav.tabs [data-tab="clients"]');
      // the queue on a phone shows its first few; "more" opens the rest in place
      await toHome(a);
      if (await a.locator('#coQueue [data-act="dhAll"]').count()) await a.click('#coQueue [data-act="dhAll"]');
      await a.waitForSelector('#coQueue .dh-row:has-text("Fiona Kelly")');
      assert.match(await text(a, '#coQueue .dh-row:has-text("Fiona Kelly")'), /Fiona Kelly \| (?:[\w -]+ \| )?(New lead to answer|Follow-up due)/);
      // an agreement in the coach's own words
      await toClients(a);
      await a.click('[data-act="coClient"][data-id^="u:"]:has-text("Dee")');
      await sec(a, "ck");
      await a.click('#cgAgree [data-act="coAgree"]');
      assert.match(await a.inputValue("#agT"), /What we are agreeing to[\s\S]*not medical advice/);
      await a.fill("#agT", "I coach you towards the goals we set. You tell me about any injury or illness. Either of us can end this at any time.");
      await a.click('[data-act="coAgreeSend"]');
      await until("the agreement in what the client has been given", async () => /Either of us can end this/.test(((await assign()).agree || {}).text || ""));
      // and a health screening, asked once
      await a.click('[data-act="cgCkForm"][data-kind="screen"]');
      assert.match(await a.locator("#ckPick option:checked").innerText(), /Ember's starter: Health screening/);
      assert.equal(await a.locator("#ckEvery").count(), 0, "a screening is asked once, with no schedule");
      await a.click('[data-act="cgCkFormSave"]');
      await until("the screening on the server", async () => (((await assign()).screen || {}).form || { qs: [] }).qs.length === 9);
      await closeSheets(a);
      // the client signs with their full name, and answers the screening with one yes
      await d.reload();
      await d.waitForSelector("#agreeCard", { timeout: 25000 });
      await d.click('[data-act="agreeOpen"]');
      assert.match(await text(d, ".sheet >> nth=-1"), /Your agreement with Coach Ann \| I coach you towards the goals we set[\s\S]*Type your full name to sign[\s\S]*your coach's words, not Ember's/);
      await d.fill("#agName", "Dee");
      await d.click("#agGo");
      assert.equal((await admin.from("coach_checkins").select("id").eq("kind", "agree")).data.length, 0, "a first name alone does not sign it");
      await d.fill("#agName", "Dee Murphy");
      await shot(d, "client-agreement");
      await d.click("#agGo");
      await until("the signed agreement on the server", async () => {
        const { data } = await admin.from("coach_checkins").select("answers").eq("kind", "agree");
        return data.length === 1 && data[0].answers[1].a === "Dee Murphy" && /Either of us can end this/.test(data[0].answers[0].a);
      });
      await d.waitForFunction(() => !document.querySelector("#agreeCard"));
      await d.click('[data-act="cgCheckin"][data-kind="screen"]');
      assert.match(await text(d, ".sheet >> nth=-1"), /Health screening for Coach Ann[\s\S]*heart condition/);
      for (let i = 0; i < 7; i++) {
        await showQ(d, i);
        await d.click(`#ckA${i} [data-v="${i === 2 ? "Yes" : "No"}"]`);
      }
      await showQ(d, 7);
      await d.fill("#ckA7", "Old knee injury, fine day to day");
      await sendForm(d);
      await until("the screening answers on the server", async () => (await admin.from("coach_checkins").select("id").eq("kind", "screen")).data.length === 1);
      await clear(d);
      // the coach: the screening waits in the queue and says there was a yes; the agreement is on record and asks for no reply
      await a.reload();
      await toHome(a);
      await a.waitForSelector('#coQueue .dh-row:has-text("Health screening")', { timeout: 20000 });
      assert.equal(await a.locator('#coQueue .dh-row:has-text("Agreement")').count(), 0);
      // on the row it is either the thing its button opens, or one of the smaller things listed under it
      if (await a.locator('#coQueue .dh-x:has-text("Health screening")').count()) await a.click('#coQueue .dh-x:has-text("Health screening")');
      else await a.click('#coQueue .dh-row:has-text("Health screening") button.btn[data-act="cgInboxOpen"]');
      const scr = await ckrRead(a);
      assert.match(scr, /^\s*Dee\b[\s\S]{0,260}Health screening · in today/);
      assert.match(scr, /bone, joint or muscle problem[^|]*\| Yes/);
      assert.match(scr, /Answered yes to 1 question\. Talk it through before training starts[\s\S]*not a medical assessment/);
      await shot(a, "coach-screening", true);
      // the check-in is on the client's own page: its other check-ins are a section of the same tab
      await sec(a, "ck");
      await a.waitForFunction(() => /Signed by Dee Murphy today/.test(document.querySelector("#cgAgree").innerText));
      // a pack of ten sessions, one done
      await a.click('[data-act="ccTab"][data-t="train"]');
      await a.click('#cgPack [data-act="coPack"]');
      await a.fill("#pkOf", "10");
      await a.click('[data-act="coPackSave"]');
      await a.waitForSelector('#cgPack [data-act="coPackUse"]');
      await a.click('#cgPack [data-act="coPackUse"]');
      await until("the pack counted down for the client to see", async () => {
        const pk = (await assign()).pack;
        return !!(pk && pk.of === 10 && pk.used === 1);
      });
      await a.waitForFunction(() => /\b9\b/.test(document.querySelector("#cgPack .num").textContent));
      assert.match(await text(a, "#cgPack"), /Sessions pack \| Change \| 9 \| of 10 sessions left/);
      // today, and the days after it folded under: the lead to get back to today, and the check-in that falls due
      await closeSheets(a);
      await a.waitForSelector("#coAgenda");
      if (await a.locator('#dhAhead[aria-expanded="false"]').count()) await a.click("#dhAhead");
      assert.match(await text(a, "#coAgenda"), /Today[\s\S]*Get back to Fiona Kelly \| Lead[\s\S]*Check-in due from Dee/);
      // the coach's own work, as files
      await a.click('nav.tabs [data-tab="more"]'); // under More on a phone
      await a.click('#main [data-act="coExport"]');
      const [file] = await Promise.all([a.waitForEvent("download"), a.click('[data-act="coExportGo"][data-what="clients"]')]);
      assert.equal(file.suggestedFilename(), "ember-clients.csv");
      const csvText = (await import("node:fs")).readFileSync(await file.path(), "utf8");
      assert.match(csvText, /^\uFEFF?Name,Kind,Tags,Goal/);
      assert.match(csvText, /Dee,Own Ember account,January intake/);
      await closeSheets(a);
    },
  );
  // ---- the first run for a coach and for a coach's client (onboarding phase 1b)
  let code2 = "";
  await step(
    "booking a call: the coach puts up times, the client books one into their calendar, and gives it back",
    async () => {
      const d = browser.contexts().pop().pages()[0];
      const slots = async () => (await admin.from("coach_slots").select("id, link_id, mins, label").order("starts_at")).data;
      await closeSheets(a);
      await a.click('nav.tabs [data-tab="clients"]');
      await a.click('nav.tabs [data-tab="more"]'); // under More on a phone
      await a.click('#main [data-act="coSlots"]');
      await a.waitForSelector("#slBody #slD");
      await a.fill("#slD", new Date(Date.now() + 2 * 864e5).toLocaleDateString("en-CA"));
      await a.fill("#slT", "18:00");
      await a.selectOption("#slW", "2");
      await a.fill("#slL", "Check-in call");
      await a.click('[data-act="slotAdd"]');
      await a.waitForSelector("#slList");
      await until("two open times", async () => (await a.locator('#slList .pill:has-text("Open")').count()) === 2);
      assert.equal((await slots()).length, 2);
      await shot(a, "coach-slots", true);
      // the client sees the open times in their Coach space and takes the first
      await closeSheets(d);
      await d.click("#brandTag");
      await d.waitForSelector('#cgSlots [data-act="slotBook"]', { timeout: 20000 });
      assert.match(await text(d, "#cgSlots"), /Pick a time that suits you[\s\S]*18:00 30 min/);
      await d.click('#cgSlots [data-act="slotBook"] >> nth=0');
      await d.waitForSelector('#cgSlots [data-act="slotCancel"]');
      assert.match(await text(d, "#cgSlots"), /at 18:00 \| Check-in call, 30 minutes\. It is in your calendar\./);
      await shot(d, "client-slots", true);
      await until("the booking on the server", async () => (await slots()).filter((x) => x.link_id).length === 1);
      await until("the call in the client's own calendar", async () =>
        ((await docs(people[3], "profile"))[0].data.plan.ev || []).some((e) => /^sl/.test(e.id) && e.tm === "18:00" && /Check-in call with/.test(e.t)),
      );
      // the coach sees who booked, on their list and in the fortnight ahead
      await closeSheets(a);
      await a.click('nav.tabs [data-tab="more"]'); // under More on a phone
      await a.click('#main [data-act="coSlots"]');
      await a.waitForSelector('#slList .pill.good:has-text("Dee")');
      // and can save the booked calls as a calendar file
      const [cal] = await Promise.all([a.waitForEvent("download"), a.click('[data-act="slotsIcs"]')]);
      assert.equal(cal.suggestedFilename(), "ember-calls.ics");
      const ics = (await import("node:fs")).readFileSync(await cal.path(), "utf8");
      assert.match(ics, /^BEGIN:VCALENDAR[\s\S]*BEGIN:VEVENT[\s\S]*DTSTART:\d{8}T\d{6}Z[\s\S]*SUMMARY:Check-in call with Dee[\s\S]*END:VCALENDAR$/);
      assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 1, "only the booked time, not the open one");
      await closeSheets(a);
      await toHome(a);
      await until("the call in the days ahead", async () => {
        if (await a.locator('#dhAhead[aria-expanded="false"]').count()) await a.click("#dhAhead");
        return /18:00 \| Check-in call with Dee \| Booked by them, 30 min/.test(await text(a, "#coAgenda"));
      });
      // and it is said in the conversation, by the client
      await until("the booking as a message from the client", async () =>
        ((await admin.from("coach_messages").select("body").ilike("body", "Booked a call:%")).data || []).length === 1,
      );
      // giving it back opens the time again and takes it out of the calendar
      await d.click('#cgSlots [data-act="slotCancel"]');
      await until("the time open again", async () => (await slots()).every((x) => !x.link_id));
      await until("gone from the calendar", async () =>
        !((await docs(people[3], "profile"))[0].data.plan.ev || []).some((e) => /^sl/.test(e.id)),
      );
      await closeSheets(d);
    },
  );
  await step(
    "the library: a guide written in Ember for one client, opened and told to the coach; a checklist finished; a broadcast that carries the guide, says it went to several, and can be sent later and taken back",
    async () => {
      const d = browser.contexts().pop().pages()[0];
      const itemOf = async (title) => (await admin.from("coach_items").select("id, kind, to_all, title")).data.find((i) => i.title === title);
      const sendOf = async (id) => (await admin.from("coach_item_sends").select("item_id, direct, opened_at, done_at")).data.find((x) => x.item_id === id);
      await closeSheets(a);
      await toLibrary(a);
      await a.click('[data-act="lbShelf"][data-s="vault"]');
      await a.waitForSelector('[data-act="libNew"]');
      // a guide, written here, with what the client will see shown beside it; sent to Dee alone
      await a.click('[data-act="libNew"]');
      await a.click('.sheet [data-act="libNew"][data-kind="guide"]');
      await a.fill("#liT", "Eating out");
      await a.fill("#liB", "# The short version\nPick the protein first.\n\n- One starter or one dessert\n- Water between drinks\n\nMore at https://example.com/eating-out");
      assert.match(
        await text(a, "#liPrev"),
        /Eating out \| The short version \| Pick the protein first\. \| One starter or one dessert \| Water between drinks \| More at example\.com\/eating-out/,
      );
      await shot(a, "coach-vault-editor", true);
      await a.click('[data-act="libAud"]');
      await a.click('#audBody [data-act="audAll"][data-v=""]');
      await a.click('#audBody [data-act="audOne"]:has-text("Dee")');
      await a.click('[data-act="audDone"]');
      assert.equal(await a.innerText("#liAud"), "1 client");
      await a.click("#liGo");
      await until("the guide on the server, sent to Dee by name and not to everyone", async () => {
        const it = await itemOf("Eating out");
        const s = it && (await sendOf(it.id));
        return !!(it && it.kind === "guide" && it.to_all === false && s && s.direct && !s.opened_at);
      });
      await a.waitForSelector('#libList .lib-i:has-text("Eating out")');
      assert.match(await text(a, '#libList .lib-i:has-text("Eating out")'), /Eating out \| Guide[\s\S]*1 client \| Opened by 0 of 1/);
      // a checklist for everyone
      await a.click('[data-act="libNew"]');
      await a.click('.sheet [data-act="libNew"][data-kind="list"]');
      await a.fill("#liT", "Before your first session");
      await a.fill("#liL", "Fill in the consultation form\nBook your first call");
      await a.click("#liGo");
      await a.waitForSelector('#libList .lib-i:has-text("Before your first session")');
      await shot(a, "coach-vault", true);
      // the client: both are in their library, marked new. Opening the guide tells the coach, and nothing else does
      await closeSheets(d);
      await d.reload();
      await d.waitForSelector("#brandTag[data-act]", { timeout: 25000 });
      await d.click("#brandTag");
      await d.waitForSelector('#cgLib [data-act="libOpen"]:has-text("Eating out")', { timeout: 20000 });
      assert.match(await text(d, '#cgLib [data-act="libOpen"]:has-text("Eating out")'), /Eating out\s+New/);
      await d.click('#cgLib [data-act="libOpen"]:has-text("Eating out")');
      await d.waitForSelector(".sheet .guide");
      assert.match(await text(d, ".sheet >> nth=-1"), /Eating out[\s\S]*The short version \| Pick the protein first\.[\s\S]*General guidance, not medical advice/);
      assert.equal(await d.getAttribute(".sheet .guide a", "href"), "https://example.com/eating-out");
      await shot(d, "client-guide");
      await d.keyboard.press("Escape");
      await until("the guide marked opened, and not finished", async () => {
        const s = await sendOf((await itemOf("Eating out")).id);
        return !!(s && s.opened_at && !s.done_at);
      });
      // a checklist is finished when every line is ticked
      await d.click('#cgLib [data-act="libOpen"]:has-text("Before your first session")');
      await d.click("#libOpenB .chk >> nth=0");
      await d.click("#libOpenB .chk >> nth=1");
      await until("the checklist marked finished", async () => {
        const s = await sendOf((await itemOf("Before your first session")).id);
        return !!(s && s.done_at && s.direct === false);
      });
      await d.keyboard.press("Escape");
      await closeSheets(d);
      // the coach sees who has opened what, and who has finished
      await a.reload();
      await toClients(a);
      await a.waitForSelector('[data-act="coClient"][data-id^="u:"]:has-text("Dee")', { timeout: 20000 });
      await toLibrary(a);
      await a.click('[data-act="lbShelf"][data-s="vault"]');
      await a.waitForSelector('#libList .lib-i:has-text("Eating out")', { timeout: 20000 });
      assert.match(await text(a, '#libList .lib-i:has-text("Eating out")'), /Opened by 1 of 1/);
      await a.click('#libList .lib-i:has-text("Before your first session") [data-act="libEdit"]');
      await a.waitForSelector("#liWho");
      assert.match(await text(a, "#liWho"), /Dee \| Finished/);
      await closeSheets(a);
      // a broadcast to everyone that carries the checklist: each client's name in it, a card to open, and a line
      // that says it went to several
      await a.click('nav.tabs [data-tab="clients"]');
      await viaMore(a, '[data-act="coAll"]');
      await a.waitForSelector("#caT");
      await fillSure(a, "#caT", "Morning {name}, one to tick off before the weekend.");
      await a.selectOption("#caI", { label: "Before your first session" });
      assert.match(await text(a, "#castNew"), /Who gets it \| Everyone[\s\S]*As \w+ will see it \| Morning \w+, one to tick off before the weekend\. \| Sent to several clients[\s\S]*Send to 2/);
      // the guide went to Dee alone, so it cannot ride on a message to everyone
      assert.equal(await a.locator('#caI option:has-text("Eating out")').count(), 0);
      await shot(a, "coach-broadcast", true);
      assert.equal(await a.inputValue("#caT"), "Morning {name}, one to tick off before the weekend.", "what was typed is kept when the page is drawn again");
      assert.equal(await a.locator("#caI option:checked").innerText(), "Before your first session");
      await a.click("#caGo");
      await until("the broadcast on the server, saying what it carries and that it went to a group", async () => {
        const { data } = await admin.from("coach_messages").select("ref").eq("body", "Morning Dee, one to tick off before the weekend.");
        return data.length === 1 && data[0].ref.k === "item" && data[0].ref.g === 1 && data[0].ref.n === "Before your first session";
      });
      await a.waitForSelector("#castLog");
      assert.match(await text(a, "#castLog"), /Morning \{name\}, one to tick off before the weekend\. \| Seen by 0 of 2[\s\S]*2 clients · with Before your first session/);
      await d.evaluate(() => (document.querySelector("#main").scrollTop = 0));
      await d.click('.tabs [data-tab="hub"]');
      await d.click("#hubMsgs");
      await d.waitForSelector('#chBody .bub-card:has-text("Before your first session")', { timeout: 20000 });
      assert.match(await text(d, '#chBody .bub:has(.bub-card:has-text("Before your first session"))'), /Morning Dee, one to tick off before the weekend\. \| Before your first session \| Sent to several clients/);
      await shot(d, "client-broadcast");
      await d.click('#chBody .bub-card:has-text("Before your first session")');
      await d.waitForSelector("#libOpenB .chk");
      await closeSheets(d);
      // to one client it is an ordinary message, and does not say otherwise
      await fillSure(a, "#caT", "Just for you, {name}.");
      await a.click('[data-act="castAud"]');
      await a.click('#audBody [data-act="audAll"][data-v=""]');
      await a.click('#audBody [data-act="audOne"]:has-text("Dee")');
      await a.click('[data-act="audDone"]');
      assert.doesNotMatch(await text(a, "#castNew"), /Sent to several clients/);
      await a.click("#caGo");
      await until("a message to one client carries no group mark", async () => {
        const { data } = await admin.from("coach_messages").select("ref").eq("body", "Just for you, Dee.");
        return data.length === 1 && data[0].ref === null;
      });
      // written now, sent later to everyone, and taken back before anyone gets it
      await a.click('[data-act="castAud"]');
      await a.click('#audBody [data-act="audAll"][data-v="1"]');
      await a.click('[data-act="audDone"]');
      await fillSure(a, "#caT", "See you on Friday.");
      await a.click('[data-seg="castWhen"] [data-val="later"]');
      await a.waitForSelector("#caAt");
      assert.equal(await a.inputValue("#caT"), "See you on Friday.");
      await a.click("#caGo");
      // a broadcast for later waits on the server's list, for everyone, and is in no conversation yet
      await until("lined up on the server for everyone, and not in any conversation", async () => {
        const casts = (await admin.from("coach_casts").select("body, everyone, mode, state, send_at").eq("body", "See you on Friday.")).data;
        const sent = (await admin.from("coach_messages").select("id").eq("body", "See you on Friday.")).data;
        return casts.length === 1 && casts[0].everyone && casts[0].mode === "once" && casts[0].state === "live" && !!casts[0].send_at && sent.length === 0;
      });
      await a.click('#castLog [data-act="castOpen"] >> nth=0');
      await a.click('[data-act="castCancel"]');
      await until("taken back", async () => {
        const casts = (await admin.from("coach_casts").select("state").eq("body", "See you on Friday.")).data;
        return casts.length === 1 && casts[0].state === "cancelled";
      });
      await a.click('nav.tabs [data-tab="clients"]');
    },
  );
  await step(
    "settings: everything a coach sets up in one place; their name and their photo are changed there",
    async () => {
      await closeSheets(a);
      await a.click('nav.tabs [data-tab="clients"]');
      await a.click('nav.tabs [data-tab="more"]'); // under More on a phone
      await a.click('#main [data-act="tab"][data-tab="settings"]');
      // on a phone: the sections as a grouped list, each opened on its own with a way back
      await a.waitForSelector('[data-act="stGo"][data-sec="me"]');
      assert.match(
        await text(a, "#main"),
        /Settings[\s\S]*Profile and page[\s\S]*New clients[\s\S]*Messages and calls[\s\S]*Ember AI and automations[\s\S]*Plan and payments[\s\S]*Clients and data[\s\S]*Account/,
      );
      const open = async (sec) => {
        if (await a.locator('[data-act="stBack"]').count()) await a.click('[data-act="stBack"]');
        await a.click(`[data-act="stGo"][data-sec="${sec}"]`);
        await a.waitForSelector(`#st-${sec}`);
      };
      await open("plan");
      await a.waitForFunction(() => /Files uploaded[\s\S]*1 of 300/.test(document.querySelector("#st-plan").innerText), null, { timeout: 15000 });
      await open("ai");
      // the coach's allowance for today: the desk (150 while plans are off) and their own diary (40)
      await a.waitForSelector("#aiMine", { timeout: 15000 });
      assert.match(await text(a, "#st-ai"), /\d+ of 150 left for your clients/);
      assert.match(await text(a, "#st-ai"), /of 40 for your own diary/);
      await open("acct");
      assert.match(await text(a, "#st-acct"), /Signed in as/);
      await open("me");
      // a photo: cut to a small square in the browser and kept with the page, as a plain picture
      const png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGP8z8DAwMDAxAADhBkAOhoBD0XyJ3sAAAAASUVORK5CYII=",
        "base64",
      );
      const [chooser] = await Promise.all([a.waitForEvent("filechooser"), a.click('[data-act="setPhoto"]')]);
      // the photo's own "Saved" comes only once its save has finished, clients' copies included: the row is in the
      // database before that, and a name changed in the meantime had its "Saved" replaced by the photo's
      const photoSaved = a.waitForSelector("#stPhoto .st-ok", { timeout: 20000 });
      await chooser.setFiles({ name: "me.png", mimeType: "image/png", buffer: png });
      await until("the photo on the coach's page", async () => {
        const { data } = await admin.from("coach_pages").select("photo").eq("coach_id", people[0]);
        return !!data[0] && /^data:image\/jpeg;base64,/.test(data[0].photo || "");
      });
      await photoSaved;
      await a.waitForSelector('[data-act="setPhotoX"]');
      // and its "Saved" gone again (1.8 s), so the next one seen is the name's
      await a.waitForSelector("#stPhoto .st-ok", { state: "detached", timeout: 10000 });
      // the name: on the page too, and so beside it in each client's app
      const was = await a.inputValue("#setName");
      await a.fill("#setName", "Coach Ann B");
      // "Saved" shows for 1.8 s once the page is saved, so wait for it from before Enter:
      // waiting only after the database poll below could miss it altogether
      const saved = a.waitForSelector("#stName .st-ok", { timeout: 20000 });
      await a.press("#setName", "Enter");
      await until("the new name on the page", async () => {
        const { data } = await admin.from("coach_pages").select("name").eq("coach_id", people[0]);
        return !!data[0] && data[0].name === "Coach Ann B";
      });
      await saved.catch(async (e) => {
        const seen = await a.evaluate(() => ({
          toasts: [...document.querySelectorAll("#toasts .toast")].map((t) => t.innerText),
          sheets: [...document.querySelectorAll(".sheet, dialog[open]")].map((t) => t.innerText.slice(0, 200)),
          me: (document.querySelector("#st-me") || document.querySelector("#main")).innerText.slice(0, 400),
          input: (document.querySelector("#setName") || {}).value,
          focus: document.activeElement && document.activeElement.id,
        }));
        throw new Error("no Saved after the name: " + JSON.stringify(seen) + " " + e.message);
      });
      await a.fill("#setName", was);
      await a.press("#setName", "Enter");
      await until("the name put back to " + JSON.stringify(was), async () => {
        const { data } = await admin.from("coach_pages").select("name").eq("coach_id", people[0]);
        return !!data[0] && data[0].name === was;
      });
      await a.click('[data-act="setPhotoX"]');
      await until("the photo taken off again", async () => {
        const { data } = await admin.from("coach_pages").select("photo").eq("coach_id", people[0]);
        return !!data[0] && !data[0].photo;
      });
      await shot(a, "coach-settings", true);
      await a.click('nav.tabs [data-tab="clients"]');
    },
  );
  await step(
    "an exercise of the coach's own with an uploaded video: filed for their clients, and kept out of the vault",
    async () => {
      await toLibrary(a);
      await a.click('[data-act="lbShelf"][data-s="ex"]');
      await a.waitForSelector("#xlList [data-act]");
      await a.click('[data-act="cxNew"]');
      await a.fill("#cxN", "Band pull-through");
      await a.fill("#cxCue", "Hinge back, snap the hips through.");
      await a.click('[data-act="cxSave"]');
      await a.waitForFunction(() => /Band pull-through/.test(document.querySelector("#xlList").innerText));
      await a.click('#xlList .xb-r:has-text("Band pull-through")');
      await a.click('.xp [data-act="cxEdit"]');
      await a.waitForSelector("#cxVidGo");
      const [pick] = await Promise.all([a.waitForEvent("filechooser"), a.click("#cxVidGo")]);
      await pick.setFiles({ name: "pull-through.mp4", mimeType: "video/mp4", buffer: Buffer.from("not really a video") });
      await until("the video filed for every client of this coach", async () => {
        const { data } = await admin.from("coach_items").select("kind, to_all, body").eq("coach_id", people[0]).eq("kind", "file");
        return data.some((f) => f.to_all && f.body.area === "ex" && f.body.type === "video/mp4" && f.body.path.startsWith(people[0] + "/"));
      });
      await a.waitForSelector('#cxVid [data-act="vidOpen"]');
      assert.match(await text(a, "#cxVid"), /Your video, uploaded \| Watch it \| Replace it \| Remove/);
      // it is the coach's own to watch
      await a.click('#cxVid [data-act="vidOpen"]');
      await a.waitForSelector("#vidBody video.ex-vid");
      assert.match(await a.getAttribute("#vidBody video.ex-vid", "src"), /\/storage\/v1\/object\/sign\/coach-files\//);
      await closeSheets(a);
      // and it is not a thing in the vault
      await toLibrary(a);
      await a.click('[data-act="lbShelf"][data-s="vault"]');
      await a.waitForSelector("#libList");
      assert.doesNotMatch(await text(a, "#libList"), /Demonstration: Band pull-through/);
      await a.click('nav.tabs [data-tab="clients"]');
    },
  );
  await step(
    "the link for coaches: sign in, health information, no targets, the set-up sheet, then an invitation",
    async () => {
      const email = `coach-eve-${Date.now()}@example.test`;
      const { data } = await admin.auth.admin.createUser({ email, email_confirm: true });
      people.push(data.user.id);
      const link = await admin.auth.admin.generateLink({ type: "magiclink", email, options: { redirectTo: APP } });
      const e = await (await quietContext({ viewport: { width: 390, height: 844 } })).newPage();
      e.on("pageerror", (x) => errs.push("eve: " + String(x)));
      await e.goto(APP + "#coach-start");
      await e.waitForSelector("#siEmail");
      assert.match(await text(e, "#main"), /Create your coach account|Sign in to set up your coaching/);
      await e.goto(link.data.properties.action_link);
      // a coach's account: their age and the coach terms, not the everyday health screen
      await e.waitForSelector("#csAcct", { timeout: 20000 });
      await e.fill("#hcD", "03");
      await e.fill("#hcM", "03");
      await e.fill("#hcY", "1988");
      await e.click("#csTerms");
      await e.click("#csAcctGo");
      await e.waitForSelector("#csRun #csName", { timeout: 20000 });
      assert.equal(await e.locator("#tgBody").count(), 0, "a coach is not asked for targets of their own");
      await e.fill("#csName", "Coach Eve");
      await e.click('[data-act="csStarters"]');
      await e.click('#csP-welcome [data-act="csRow"]');
      await e.fill("#csHello", "Welcome aboard.");
      await e.click('[data-act="csSetupNext"]');
      await e.click('[data-act="csFinish"][data-then="invite"]');
      await e.waitForSelector("#ciMe", { state: "attached" });
      assert.equal(await e.inputValue("#ciMe"), "Coach Eve");
      await e.fill("#ciFirst", "Fay");
      await e.click("#ciGo");
      await e.waitForSelector("#ciOut .sq-code");
      code2 = (await e.innerText("#ciOut .sq-code")).trim();
      await until("the starter kept on the coach's account", async () =>
        (await docs(data.user.id, "meta")).some(
          (d) => d.id === "coach" && d.data.starter && d.data.starter.consult === true && d.data.starter.msg === "Welcome aboard.",
        ),
      );
    },
  );
  await step(
    "a client arriving by an invitation chooses what to share before the set-up, with nothing switched on",
    async () => {
      const email = `coach-fay-${Date.now()}@example.test`;
      const { data } = await admin.auth.admin.createUser({ email, email_confirm: true });
      people.push(data.user.id);
      const link = await admin.auth.admin.generateLink({ type: "magiclink", email, options: { redirectTo: APP } });
      const f = await (await quietContext({ viewport: { width: 390, height: 844 } })).newPage();
      f.on("pageerror", (x) => errs.push("fay: " + String(x)));
      await f.goto(APP + "#coach=" + code2);
      await f.waitForSelector("#siEmail");
      // the screen names the coach who sent the invitation, before there is an account (coach_invite_peek)
      await f.waitForFunction(() => /Join Coach Eve on Ember Train/.test(document.querySelector("#main").innerText));
      assert.match(await text(f, "#main"), /Coach Eve[\s\S]*invited you to work with them on Ember Train/);
      await f.goto(link.data.properties.action_link);
      await f.waitForSelector("#hcGo", { timeout: 20000 });
      await f.fill("#hcD", "03");
      await f.fill("#hcM", "03");
      await f.fill("#hcY", "1994");
      await f.click("#hcGo");
      await f.waitForSelector("#cjBody .banner", { timeout: 20000 });
      assert.equal(await f.locator("#tgBody").count(), 0, "sharing is chosen before the set-up");
      assert.match(await text(f, "#cjBody"), /Before anything else, choose what your coach can see[\s\S]*Coach Eve has invited you/);
      assert.equal(await f.locator('#cjBody [data-act="cgShare"][aria-pressed="true"]').count(), 0, "nothing is switched on");
      await f.click('[data-act="cgShare"][data-area="food"]');
      await f.fill("#cjName", "Fay");
      await f.click("#cjGo");
      await f.waitForSelector("#tgBody", { timeout: 20000 });
      await f.click('#tgBody button:has-text("Female")');
      await f.fill('#tgBody [data-k="cm"]', "168");
      await f.fill('#tgBody [data-k="kg"]', "70");
      await f.click('[data-act="saveTargets"]');
      await f.waitForSelector("#obLinks");
      await f.fill("#q", "banana");
      await f.click('.qadd[data-act="quickPick"] >> nth=0');
      await clear(f);
      await closeSheets(f);
      await clear(f);
      // Getting started lists what the coach sent; with nothing sent yet, a strip points at the Coach space
      await until("Today pointing at what the coach set", async () =>
        /See what Coach Eve has set for you|first fortnight with Coach Eve[\s\S]*Getting started/.test(await text(f, "#main")));
    },
  );
  await step(
    "the welcome screen: someone who says they have a coach, with no link, is asked for the code on their first run",
    async () => {
      const email = `coach-gus-${Date.now()}@example.test`;
      const { data } = await admin.auth.admin.createUser({ email, email_confirm: true });
      people.push(data.user.id);
      const link = await admin.auth.admin.generateLink({ type: "magiclink", email, options: { redirectTo: APP } });
      const g = await (await quietContext({ viewport: { width: 390, height: 844 } })).newPage();
      g.on("pageerror", (x) => errs.push("gus: " + String(x)));
      await g.goto(APP);
      await g.waitForSelector('[data-act="gateRole"]');
      await g.click('[data-act="gateRole"][data-role="client"]');
      await g.waitForSelector("#siEmail");
      assert.match(await text(g, "#main"), /Create your account to join your coach[\s\S]*Ember asks for the code your coach gave you/);
      await g.goto(link.data.properties.action_link);
      await g.waitForSelector("#hcGo", { timeout: 20000 });
      await g.fill("#hcD", "04");
      await g.fill("#hcM", "04");
      await g.fill("#hcY", "1991");
      await g.click("#hcGo");
      await g.waitForSelector("#cjCode", { timeout: 20000 });
      assert.equal(await g.inputValue("#cjCode"), "", "the code is theirs to type");
      assert.equal(await g.locator("#tgBody").count(), 0, "asked before the set-up");
      await g.click('.sheet [data-act="close"]:has-text("Not now")');
      await g.waitForSelector("#tgBody", { timeout: 20000 });
      assert.equal(await g.evaluate(() => localStorage.getItem("ember:askcoach")), null, "asked once");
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
