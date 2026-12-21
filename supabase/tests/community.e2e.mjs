// Community, rounds 2 and 3, between real accounts in real browsers against the LOCAL Supabase: a coach's chat
// with a client in it, a poll and a live call posted by the coach, the client's Hub card ("In your groups"),
// the client answering in the chat and seeing the counts, the coach seeing counts and never who, and the
// coach's weekly post going once from the server's clock.
//   cd supabase && npm run start && node tests/community.e2e.mjs      (SHOTS=<folder> saves pictures)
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
const server = spawn("python3", ["-m", "http.server", "8766"], {
  cwd: web + "/dist-local",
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
  const email = `cmy-${tag}-${Date.now()}@example.test`;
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
  for (const end = Date.now() + ms; Date.now() < end; ) {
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
  await coach.fill("#ciFirst", name);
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


const psql = (sql) =>
  execFileSync("psql", [env.DB_URL, "-v", "ON_ERROR_STOP=1", "-qtAc", sql], { encoding: "utf8" }).trim();
try {
  const a = await person("ann"); // the coach
  const b = await person("bee");
  let gid = "";
  await step("a coach links a client and has a chat with her in it", async () => {
    await a.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
    await a.click('[data-act="modeGo"][data-m="coach"]');
    await a.waitForSelector('[data-act="coachSetupLater"]');
    await a.click('[data-act="coachSetupLater"]');
    await a.waitForFunction(() => !document.querySelector(".sheet"));
    const coachId = people[0];
    // the link is made in the database: how a coach invites is covered by groups.e2e and qa:client
    psql(`insert into public.coach_links (coach_id, client_id, code, status, coach_name, client_name, share, accepted_at)
            values ('${coachId}', '${people[1]}', 'cmy' || substr(md5(random()::text), 1, 8), 'active', 'Coach Ann', 'Bee Real-Surname', '{"food":true}', now())`);
    await a.reload();
    await b.reload();
    await b.waitForTimeout(1500);
    gid = psql(`insert into public.coach_groups (coach_id, name, kind) values ('${coachId}', 'Spring group', 'chat') returning id`);
    psql(`insert into public.coach_group_members (group_id, link_id, state, name, joined_at)
            select '${gid}', l.id, 'joined', 'Bee', now() from public.coach_links l where l.coach_id = '${coachId}' and l.client_id = '${people[1]}'`);
    psql(`insert into public.coach_group_posts (group_id, author, body, ref, at) values
            ('${gid}', '${coachId}', 'Which morning suits for the walk?', '{"k":"poll","o":["Saturday","Sunday"]}', now() - interval '1 hour'),
            ('${gid}', '${coachId}', '', jsonb_build_object('k','call','t','Live Q and A','at', now() + interval '2 days','mins',30,'url','https://meet.example.com/abc'), now() - interval '50 minutes')`);
  });

  await step("the client's Hub has the poll and the call under In your groups", async () => {
    await b.reload();
    await b.waitForSelector('.tabs [data-tab="hub"]', { timeout: 20000 });
    await b.click('.tabs [data-tab="hub"]');
    await until("the card", async () => (await b.locator("#hubCmy").count()) > 0);
    const t = await text(b, "#hubCmy");
    assert.match(t, /A poll to answer/);
    assert.match(t, /Live call: Live Q and A/);
    assert.match(t, /Are you going\?/);
    await shot(b, "cmy-hub");
  });

  await step("she answers the poll in the chat: the counts show, and the card lets the poll go", async () => {
    await b.click('#hubCmy [data-k="poll"]');
    await b.waitForSelector("#gcBody .gc-poll", { timeout: 15000 });
    assert.match(await text(b, "#gcBody .gc-poll"), /Answer to see how everyone answered/);
    await b.click('#gcBody .gc-poll [data-c="1"]');
    await until("the counts", async () => /1 answer/.test(await text(b, "#gcBody .gc-poll")));
    assert.match(await text(b, "#gcBody .gc-poll"), /Sunday \| 100%/);
    await b.click('#gcBody .gc-call [data-c="0"]');
    await until("going", async () => /1 going/.test(await text(b, "#gcBody .gc-call")));
    assert.equal(psql(`select count(*) from public.coach_group_answers a join public.coach_group_posts p on p.id = a.post_id where p.group_id = '${gid}'`), "2");
    await shot(b, "cmy-client-chat");
    await closeSheets(b);
    await b.click('.tabs [data-tab="hub"]').catch(() => {});
    await b.waitForTimeout(500);
    const t = (await b.locator("#hubCmy").count()) ? await text(b, "#hubCmy") : "";
    assert.doesNotMatch(t, /A poll to answer/);
  });

  await step("the coach sees the counts, never who; and sets a weekly post", async () => {
    await a.reload();
    await a.waitForSelector('nav.tabs', { timeout: 20000 });
    await a.click('nav.tabs [data-tab="more"]');
    await a.click('#dhShort [data-act="tab"][data-tab="groups"]');
    await a.waitForSelector('[data-act="grOpen"]:not([data-id="sample"])', { timeout: 20000 });
    await a.click('[data-act="grOpen"]:not([data-id="sample"])');
    await until("the poll", async () => (await a.locator("#gcBody .gc-poll").count()) > 0);
    await until("the coach's counts", async () => /1 answer/.test(await text(a, "#gcBody .gc-poll")));
    const t = await text(a, "#gcBody");
    assert.doesNotMatch(t, /Bee chose|Bee: Sunday/);
    assert.match(await text(a, "#gcBody .gc-call"), /1 going/);
    await shot(a, "cmy-coach-chat");
  });

  await step("the weekly post goes once from the server's clock, as the coach's", async () => {
    const dow = psql(`select extract(dow from now() at time zone 'UTC')::int`);
    psql(`insert into public.coach_group_rhythms (group_id, wd, tm, tz, body) values ('${gid}', ${dow}, '00:00', 'UTC', 'Monday check: one win?')`);
    assert.equal(psql(`select public.coach_group_rhythm_tick()`), "1");
    assert.equal(psql(`select public.coach_group_rhythm_tick()`), "0");
    await b.click('.tabs [data-tab="hub"]').catch(() => {});
    await b.locator('[data-act="grClient"]').first().click();
    await until("the weekly post", async () => /Monday check: one win\?/.test(await text(b, "#gcBody")));
    assert.match(await text(b, "#gcBody"), /Weekly post/);
  });
} finally {
  await browser.close();
  server.kill();
  for (const id of people) await admin.auth.admin.deleteUser(id).catch(() => {});
}
if (errs.length) results.push(["FAIL", "page errors: " + errs.join(" | ")]);
for (const r of results) console.log(r.join(" "));
const bad = results.filter((r) => r[0] === "FAIL").length;
console.log(`\n${results.length} checks, ${bad ? bad + " failing" : "all passing"}`);
process.exit(bad ? 1 : 0);
