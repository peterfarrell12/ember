// Recipes and meal plans between two real accounts, in two real browsers against the LOCAL Supabase: a coach
// writes recipes, sees them as a table on a computer and opens one as a page, lays out a meal plan of two
// weeks with a swap, and starts a client on it from a date; the client sees the day's meals on Today, takes
// the swap, logs the day, opens the plan's page and its shopping list; the coach sees how it is followed.
//   cd supabase && npm run start && node tests/mealplans.e2e.mjs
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
  ["vite", "build", "--outDir", "dist-mp", "--logLevel", "error"],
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
const server = spawn("python3", ["-m", "http.server", "8769"], {
  cwd: web + "/dist-mp",
  stdio: "ignore",
});
const APP = "http://127.0.0.1:8769/index.html";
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
const closeOne = async (pg) => {
  const n = await pg.locator(".sheet").count();
  await pg.keyboard.press("Escape");
  await pg.waitForFunction((n) => document.querySelectorAll(".sheet").length < n, n);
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

const monday = () => {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};
const wd = (new Date().getDay() + 6) % 7; // today's column in a week, Monday first
const desk = async (pg, on) => {
  await pg.setViewportSize(on ? { width: 1280, height: 860 } : { width: 390, height: 844 });
  await pg.waitForTimeout(400);
};
/** The coach writes a recipe with figures of their own. */
const recipe = async (a, name, k, p, c, f, steps) => {
  await a.click('[data-act="ktNew"]');
  await a.click('.sheet [data-act="ktNew"][data-kind="recipe"]');
  await a.fill("#ktT", name);
  await a.fill("#ktLn", "The ingredients");
  await a.click('[data-act="ktLine"]');
  await a.click('[data-act="ktHand"]');
  await a.fill("#ktPk", String(k));
  await a.fill("#ktPp", String(p));
  await a.fill("#ktPc", String(c));
  await a.fill("#ktPf", String(f));
  await a.fill("#ktSteps", steps);
  await a.click("#ktGo");
  await a.waitForFunction(() => !document.querySelector(".sheet"), null, { timeout: 15000 });
};

try {
  const a = await person("ann"); // the coach
  const b = await person("bee"); // the client
  let code = "";
  await step("a coach invites a client, who accepts and shares food", async () => {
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
  });
  await step("the coach writes four recipes; on a phone they are rows with their figures", async () => {
    await a.reload();
    await a.waitForSelector('nav.tabs [data-tab="clients"]', { timeout: 20000 });
    await toLibrary(a);
    await a.click('[data-act="lbShelf"][data-s="recipe"]');
    await a.waitForSelector('[data-act="ktNew"]');
    await shot(a, "recipes-empty", true);
    await recipe(a, "Overnight oats", 420, 28, 52, 11, "Stir it all together.\nLeave it overnight.");
    await recipe(a, "Chicken, rice and greens", 610, 48, 70, 14, "Cook the rice.\nFry the chicken.\nStir the greens through.");
    await recipe(a, "Salmon and potatoes", 640, 42, 48, 30, "Roast the potatoes.\nBake the salmon.");
    await recipe(a, "Beef chilli", 590, 45, 50, 22, "Brown the beef.\nSimmer for an hour.");
    await a.waitForSelector("#ktRows .lbx-row");
    assert.equal(await a.locator("#ktRows .lbx-row").count(), 4);
    assert.match(await text(a, "#ktRows"), /Beef chilli[\s\S]*590 kcal · 45 g protein[\s\S]*Nobody yet/);
    assert.equal(await a.locator("#ktRows .kt-pic:not(.th)").count(), 0, "no empty picture boxes");
    await shot(a, "recipes-phone");
  });
  await step("on a computer they are a table that sorts and filters, and a recipe opens as a page", async () => {
    await desk(a, true);
    await a.waitForSelector("#ktTable");
    // at 1280 the table sits beside the list of shelves, so carbohydrate, fat and minutes give way; wider, they are back
    assert.match(await text(a, "#ktTable thead"), /Recipe[\s\S]*kcal[\s\S]*Protein[\s\S]*Who has it/);
    await a.setViewportSize({ width: 1600, height: 900 });
    assert.match(await text(a, "#ktTable thead"), /Recipe[\s\S]*kcal[\s\S]*Protein[\s\S]*Carbs[\s\S]*Fat[\s\S]*Minutes[\s\S]*Who has it/);
    await desk(a, true);
    await a.click('#ktTable [data-act="ktSort"][data-k="k"]');
    assert.match(await text(a, "#ktTable tbody tr:first-child"), /Salmon and potatoes/, "most calories first");
    await a.selectOption('[data-on="ktFp"]', "40");
    assert.equal(await a.locator("#ktTable tbody tr").count(), 3, "three have 40 g of protein or more");
    await a.selectOption('[data-on="ktFp"]', "");
    await shot(a, "recipes-table", true);
    await a.click('#ktTable tr:has-text("Chicken, rice and greens")');
    await a.waitForSelector("#ktPg");
    const pg = await text(a, "#main");
    assert.match(pg, /Chicken, rice and greens[\s\S]*610[\s\S]*Your own figures, as typed[\s\S]*Method[\s\S]*Cook the rice/i);
    await a.click('[data-act="lbPv"][data-v="who"]');
    assert.match(await text(a, "#ktWho"), /Who has it[\s\S]*Nobody yet[\s\S]*Nobody has it yet\. Assign it on its own/i);
    await a.click('[data-act="lbPv"][data-v="in"]');
    const cols = await a.evaluate(() => getComputedStyle(document.querySelector("#ktPg .kt-two")).gridTemplateColumns.split(" ").length);
    assert.equal(cols, 2, "figures and ingredients beside the method");
    await shot(a, "recipe-page", true);
    await a.click("#ktBack");
    await a.waitForSelector("#ktTable");
  });
  await step("the coach lays out a meal plan: a day built to a target, a swap, the day copied across the week", async () => {
    await toLibrary(a);
    await a.click('[data-act="lbShelf"][data-s="menu"]');
    await a.click('#ktList [data-act="ktNew"][data-days="7"]');
    await a.waitForSelector("#mpGrid .mp-cell");
    await a.fill("#mpT", "Two weeks at 2,000");
    await a.fill("#mpTk", "2000");
    await a.fill("#mpTp", "150");
    assert.equal(await a.locator("#mpGrid .mp-cell").count(), 28, "seven days of four meals");
    const add = async (d, m, name) => {
      await a.click(`#mpGrid [data-act="mpAdd"][data-d="${d}"][data-m="${m}"]`);
      await a.click(`#mpPkList [data-act="mpPickRecipe"]:has-text("${name}")`);
      await a.waitForFunction(() => !document.querySelector("#mpPkList"));
    };
    await add(0, "b", "Overnight oats");
    await add(0, "l", "Chicken, rice and greens");
    await add(0, "d", "Salmon and potatoes");
    // a snack typed in, with the coach's own figures
    await a.click('#mpGrid [data-act="mpAdd"][data-d="0"][data-m="s"]');
    await a.fill("#mpPkN", "Greek yoghurt and honey");
    await a.fill("#mpPkK", "310");
    await a.fill("#mpPkP", "24");
    await a.click('[data-act="mpPickType"]');
    await a.waitForFunction(() => !document.querySelector("#mpPkList"));
    assert.match(await text(a, "#mpGrid .mp-col:first-child"), /1,980 kcal[\s\S]*142 g protein[\s\S]*On target/);
    // a swap for dinner
    await a.click('#mpGrid .mp-slot:has-text("Salmon and potatoes")');
    await a.click('[data-act="mpAltAdd"]');
    await a.click('#mpPkList [data-act="mpPickRecipe"]:has-text("Beef chilli")');
    await a.waitForSelector('#mpSl:has-text("Beef chilli")');
    await closeOne(a);
    assert.match(await text(a, "#mpGrid .mp-col:first-child"), /Salmon and potatoes[\s\S]*1 swap/);
    // Monday copied to the rest of the week
    await a.click('#mpGrid [data-act="mpDayMenu"][data-i="0"]');
    for (const btn of await a.locator("#mpCopyTo .chk").all()) await btn.click();
    await a.click('[data-act="mpDayCopyGo"]');
    await a.waitForFunction(() => document.querySelectorAll("#mpGrid .mp-slot").length === 28);
    // a day well under what it is built to says so
    await a.click('#mpGrid .mp-col:nth-child(7) .mp-slot:has-text("Chicken")');
    await a.click('[data-act="mpSlotDel"]');
    await a.click('#mpGrid .mp-col:nth-child(7) .mp-slot:has-text("Salmon")');
    await a.click('[data-act="mpSlotDel"]');
    assert.match(await text(a, "#mpGrid .mp-col:nth-child(7)"), /730 kcal[\s\S]*Well under[\s\S]*Under three quarters/);
    await shot(a, "plan-editor", true);
    // a second week, as a copy of the first
    await a.click("#mpWeekCopy");
    assert.match(await text(a, "#mpWeeks"), /Week 1[\s\S]*Week 2/);
    assert.equal(await a.locator("#mpGrid .mp-slot").count(), 26);
  });
  await step("dragging a recipe onto a meal adds it", async () => {
    const cell = a.locator('#mpGrid .mp-cell[data-d="13"][data-m="l"]'),
      rec = a.locator('#mpRecipes .mp-rec:has-text("Beef chilli")');
    const before = await cell.locator(".mp-slot").count();
    // both ends on screen before the mouse goes down, so nothing scrolls in the middle of the drag
    await cell.scrollIntoViewIfNeeded();
    await rec.scrollIntoViewIfNeeded();
    const from = await rec.boundingBox(),
      to = await cell.boundingBox();
    await a.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await a.mouse.down();
    await a.mouse.move(from.x + from.width / 2 + 12, from.y + from.height / 2 + 12, { steps: 4 });
    await a.mouse.move(to.x + to.width / 2, to.y + to.height - 6, { steps: 8 });
    await a.mouse.up();
    await a.waitForFunction((n) => document.querySelectorAll('#mpGrid .mp-cell[data-d="13"][data-m="l"] .mp-slot').length === n + 1, before, { timeout: 5000 });
    assert.match(await text(a, '#mpGrid .mp-cell[data-d="13"][data-m="l"]'), /Beef chilli/);
  });
  await step("Ember AI drafts week 2 from the coach's own recipes: only their words, the target and the recipes are sent", async () => {
    let sent = null;
    await a.route("**/functions/v1/ai", async (route) => {
      sent = JSON.parse(route.request().postData());
      const day = { b: [1], l: [2, 99], d: [4], s: [] }; // 99 is not one of the recipes, and is dropped
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ text: JSON.stringify({ days: Array(7).fill(day) }) }),
      });
    });
    await a.click("#mpDraftB");
    await a.fill("#mpDrAsk", "Chilli for dinner all week.");
    await shot(a, "plan-draft-ask", true);
    await a.click("#mpDrGo");
    await a.waitForSelector('[data-act="aiYes"]');
    await a.click('[data-act="aiYes"]');
    await a.waitForSelector("#mpDrafted", { timeout: 15000 });
    await a.unroute("**/functions/v1/ai");
    assert.equal(sent.task, "plan_draft");
    assert.deepEqual(Object.keys(sent.vars).sort(), ["ask", "recipes", "target"]);
    assert.equal(sent.vars.target, "2000 kcal, 150 g protein");
    assert.deepEqual(JSON.parse(sent.vars.recipes)[3], [4, "Beef chilli", 590, 45, ""]);
    assert.doesNotMatch(JSON.stringify(sent), /Bee\b/, "nothing about the client");
    assert.equal(await a.locator("#mpGrid .mp-slot").count(), 21, "three meals a day, each one of the coach's recipes");
    assert.match(await text(a, "#mpGrid .mp-col:first-child"), /1,620 kcal[\s\S]*Overnight oats[\s\S]*Chicken, rice and greens[\s\S]*Beef chilli/);
    await shot(a, "plan-drafted", true);
  });
  await step("what the client will see can be looked at before it is saved; then it is saved, sent to nobody", async () => {
    await a.click("#mpPrevB");
    await a.waitForSelector("#mpPg #mpDayCard");
    assert.match(await text(a, "#mpPg"), /Week 1[\s\S]*Week 2[\s\S]*Beef chilli|Week 1[\s\S]*Week 2/);
    await shot(a, "plan-preview", true);
    await closeOne(a);
    await a.click("#mpGo");
    await a.waitForSelector("#mpList .lbx-row, #mpList tr[data-act]", { timeout: 15000 });
    assert.match(await text(a, "#mpList"), /Two weeks at 2,000[\s\S]*2 weeks[\s\S]*built to 2,000 kcal[\s\S]*Ends after 2 weeks[\s\S]*Nobody yet/);
    await shot(a, "plans-list", true);
    const item = (await admin.from("coach_items").select("body").eq("kind", "menu")).data[0];
    assert.equal(item.body.wk, 2);
    assert.equal(item.body.days.length, 14);
    assert.equal(item.body.days[0].meals[2].alt[0].n, "Beef chilli");
    assert.equal((await admin.from("coach_item_sends").select("item_id")).data.length, 0, "nothing sent yet");
  });
  await step("the coach starts the client on it from this Monday, from the client's own page", async () => {
    await a.click('.toast [data-act="mpStartLast"]');
    await a.waitForSelector("#mpSt");
    await a.fill("#mpD", monday());
    await a.click('#mpSt [data-act="mpStartPick"]');
    await shot(a, "plan-start", true);
    await a.click("#mpSGo");
    await until("the plan and its four recipes sent", async () => {
      const { data } = await admin.from("coach_item_sends").select("start_on, direct");
      return data.length === 5 && data.some((s) => s.start_on === monday());
    });
    await closeSheets(a);
  });
  await step("the client sees today's meals on Today, with the week of the plan they are in", async () => {
    await desk(b, false);
    await b.reload();
    await b.waitForSelector("#menuToday", { timeout: 20000 });
    const t = await text(b, "#menuToday");
    assert.match(t, /From your coach, Coach Ann · week 1 of 2[\s\S]*Two weeks at 2,000/);
    if (wd < 6) assert.match(t, /Overnight oats[\s\S]*Chicken, rice and greens[\s\S]*Salmon and potatoes[\s\S]*Swap[\s\S]*Greek yoghurt and honey[\s\S]*Log the whole day/);
    assert.match(t, /A plan to follow if it suits the day, not a rule/);
    await shot(b, "client-today");
  });
  if (wd < 6) {
    await step("the client swaps dinner for the one the coach allowed, and logs it", async () => {
      await b.click('#menuToday [data-act="mpSwap"]');
      await b.waitForSelector("#mpSwList");
      assert.match(await text(b, "#mpSwList"), /Salmon and potatoes[\s\S]*as planned[\s\S]*Beef chilli/);
      await shot(b, "client-swap");
      await b.click('#mpSwList [data-act="mpSwapGo"][data-a="1"]');
      await b.waitForFunction(() => /Beef chilli/.test(document.querySelector("#menuToday")?.textContent || ""));
      await b.click('#menuToday .entry:has-text("Beef chilli") [data-act="mpLogT"]');
      await b.waitForFunction(() => /Logged/.test(document.querySelector("#menuToday")?.textContent || ""), null, { timeout: 15000 });
      await clear(b);
      assert.match(await text(b, "#menuToday"), /Beef chilli[\s\S]*Logged[\s\S]*Log the rest of the day/);
    });
    await step("the plan's page has the week and the day; the rest of the day is logged in one tap", async () => {
      await b.click("#mpOpenB");
      await b.waitForSelector("#mpPg #mpDayCard");
      const t = await text(b, "#mpPg");
      assert.match(t, /Week 1 of 2[\s\S]*until[\s\S]*Today[\s\S]*Overnight oats[\s\S]*Beef chilli[\s\S]*Logged/);
      assert.equal(await b.locator("#mpPgStrip button").count(), 7);
      await shot(b, "client-plan");
      await b.click("#mpLogDay");
      await b.waitForFunction(() => document.querySelectorAll("#mpDayCard .pill.good").length === 4, null, { timeout: 20000 });
      await clear(b);
      assert.equal(await b.locator("#mpLogDay").count(), 0);
    });
    await step("a shopping list for the week, that ticks; and a question goes to the coach", async () => {
      await b.click('.sheet-f [data-act="mpShop"]');
      await b.waitForSelector("#mpShopList .chk");
      assert.match(await text(b, "#sheets .scrim:last-child .sheet"), /Week 1 of[\s\S]*The ingredients[\s\S]*Also on the plan[\s\S]*Greek yoghurt and honey/i);
      await b.click("#mpShopList .chk");
      assert.equal(await b.getAttribute("#mpShopList .chk", "aria-pressed"), "true");
      await shot(b, "client-shop");
      await closeOne(b);
      await b.click("#mpAsk");
      await b.waitForSelector("#chT");
      assert.match(await b.inputValue("#chT"), /^About Two weeks at 2,000, today: /);
      await closeSheets(b);
    });
    await step("the diary holds four meals, and nothing was written that the client did not log", async () => {
      const day = (await docs(people[1], "days")).find((d) => d.id === today());
      const names = day.data.e.map((e) => e.n).sort();
      assert.deepEqual(names, ["Beef chilli", "Chicken, rice and greens", "Greek yoghurt and honey", "Overnight oats"]);
      assert.ok(day.data.e.every((e) => e.src === "Q"), "the coach's own figures go in as entered by hand");
    });
    await step("the coach sees the plan on the client's page, and how it is followed", async () => {
      await until("the client's copy with today's meals", async () => {
        const { data } = await admin.from("coach_status").select("data");
        return data.length === 1 && ((((data[0].data.view || {}).days || {})[today()] || {}).e || []).length === 4;
      }, 100000);
      await desk(a, true);
      await a.reload();
      await a.waitForSelector('[data-act="coClient"][data-id^="u:"]', { timeout: 20000 });
      await a.click('[data-act="coClient"][data-id^="u:"]');
      await a.waitForSelector("#ccBody");
      await a.click('#ccBody [data-act="ccTab"][data-t="food"]');
      await a.waitForFunction(() => /Two weeks at 2,000/.test(document.querySelector("#mpCard")?.textContent || ""), null, { timeout: 20000 });
      const card = await text(a, "#mpCard");
      assert.match(card, /Meal plan[\s\S]*Two weeks at 2,000[\s\S]*Week 1 of 2 · from Mon[\s\S]*4 of \d+ planned meals logged in the last seven days/);
      assert.match(await text(a, "#mpCard .mp-wc.now"), /4\/4/);
      await a.evaluate(() => document.querySelector("#mpCard").scrollIntoView());
      await shot(a, "coach-client-card", true);
    });
    await step("the coach moves the start to next Monday: the client's Today no longer shows it", async () => {
      await a.click('#mpCard [data-act="mpClientMenu"]');
      const next = new Date(monday() + "T12:00:00");
      next.setDate(next.getDate() + 7);
      const k = next.getFullYear() + "-" + String(next.getMonth() + 1).padStart(2, "0") + "-" + String(next.getDate()).padStart(2, "0");
      await a.fill("#mpD", k);
      await a.click("#mpSGo");
      await a.waitForFunction(() => /Starts /.test(document.querySelector("#mpCard")?.textContent || ""), null, { timeout: 15000 });
      await b.reload();
      await b.waitForSelector("#brandTag", { timeout: 20000 });
      await b.waitForTimeout(2500);
      assert.equal(await b.locator("#menuToday").count(), 0);
    });
    await step("taking the client off the plan takes it back; their recipes and their diary stay", async () => {
      await a.click('#mpCard [data-act="mpClientMenu"]');
      await a.click('[data-act="mpStop"]');
      await until("the plan taken back", async () => {
        const { data } = await admin.from("coach_item_sends").select("item_id");
        return data.length === 4;
      });
      await a.waitForFunction(() => /is not on a meal plan/.test(document.querySelector("#mpCard")?.textContent || ""), null, { timeout: 15000 });
      const day = (await docs(people[1], "days")).find((d) => d.id === today());
      assert.equal(day.data.e.length, 4);
    });
  }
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
