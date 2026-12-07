// Groups and journey challenges: who can see what. Runs against the LOCAL Supabase only.
//   cd supabase && npm run start && npm run test:groups
// A coach (A) with three clients (B, D and E) and a second coach (C) with one (F). B and D join a group, E is
// never asked, F belongs to someone else. Proves that a client sees only what coach_group_view gives them, that
// the kilometres are the database's own sum, and that leaving or ending the coaching takes everything with it.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { coachingApi } from "../../web/src/app/coaching.js";
import { groupsApi, januaryTemplate } from "../../web/src/app/groups.js";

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
  "only against a local Supabase",
);
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, opts);
const results = [];
const check = async (name, run) => {
  try {
    await run();
    results.push(["ok  ", name]);
  } catch (e) {
    results.push([
      "FAIL",
      name +
        "\n      " +
        String((e && e.message) || JSON.stringify(e)).split("\n")[0],
    ]);
  }
};
const made = [];
async function person(tag) {
  const email = `groups-${tag}-${Date.now()}@example.test`;
  const password = "pw-" + Math.random().toString(36).slice(2) + "-Aa1";
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  made.push(data.user.id);
  const client = createClient(env.API_URL, env.ANON_KEY, opts);
  const s = await client.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  return {
    id: data.user.id,
    client,
    co: coachingApi(client, data.user.id),
    gr: groupsApi(client),
  };
}
async function linkUp(coach, client, name) {
  const inv = await coach.co.invite("Coach " + coach.id.slice(0, 4), name);
  return client.co.accept(inv.code, name, { food: true });
}
const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (n) => iso(new Date(Date.now() - n * 864e5));

try {
  const a = await person("a"),
    b = await person("b"),
    d = await person("d"),
    e = await person("e"),
    c = await person("c"),
    f = await person("f");
  const lb = await linkUp(a, b, "Bee Real-Name"),
    ld = await linkUp(a, d, "Dee"),
    le = await linkUp(a, e, "Eve"),
    lf = await linkUp(c, f, "Fay");
  let g, j, other;
  // a challenge that started a few days ago and counts every habit
  const ch = { ...januaryTemplate(daysAgo(3)), id: "jan" };

  await check(
    "a coach makes groups of their own; nobody else can read or change them",
    async () => {
      g = await a.gr.groupAdd({
        name: "January reset",
        about: "Four weeks together",
      });
      // since December 2026 a journey is a group of its own, started here for the chat's members
      j = await a.gr.groupAdd({
        name: "Wild Atlantic Way",
        kind: "journey",
        chat_id: g.id,
        challenge: ch,
      });
      other = await c.gr.groupAdd({ name: "Coach C`s group" });
      assert.deepEqual(
        (await a.gr.groups()).map((x) => [x.name, x.kind, x.chat_id]),
        [
          ["January reset", "chat", null],
          ["Wild Atlantic Way", "journey", g.id],
        ],
      );
      assert.deepEqual(await b.gr.groups(), [], "a client reads no group rows");
      await b.gr.groupSet(g.id, { name: "Taken over" });
      assert.equal(
        (await a.gr.groups())[0].name,
        "January reset",
        "a client`s change does nothing",
      );
      assert.ok(
        (
          await b.client
            .from("coach_groups")
            .insert({ name: "In A`s name", coach_id: a.id })
        ).error,
        "nor make one in the coach`s name",
      );
    },
  );

  await check(
    "a chat carries no journey, a journey has one, and names only the coach's own chat",
    async () => {
      await assert.rejects(a.gr.groupAdd({ name: "Chat with a map", challenge: ch }));
      await assert.rejects(a.gr.groupAdd({ name: "No route", kind: "journey" }));
      await assert.rejects(
        c.gr.groupAdd({ name: "Borrowed", kind: "journey", challenge: ch, chat_id: g.id }),
        "not another coach's chat",
      );
      await assert.rejects(
        a.gr.groupAdd({ name: "Journey of a journey", kind: "journey", challenge: ch, chat_id: j.id }),
        "a journey is not a chat",
      );
    },
  );

  await check("a coach asks only their own clients", async () => {
    await a.gr.ask(g.id, [lb, ld]);
    await a.gr.ask(j.id, [lb, ld]);
    await assert.rejects(a.gr.ask(g.id, [lf]), "not someone else`s client");
    await assert.rejects(c.gr.ask(g.id, [lf]), "not into someone else`s group");
    assert.deepEqual((await a.gr.members()).map((m) => m.state).sort(), [
      "asked",
      "asked",
      "asked",
      "asked",
    ]);
    assert.deepEqual(await b.gr.members(), [], "a client reads no member rows");
  });

  await check(
    "a client is told of a group they were asked to, and only that one",
    async () => {
      const mine = await b.gr.groupsFor(lb);
      assert.deepEqual(
        mine.map((x) => [x.name, x.state, x.kind]).sort(),
        [
          ["January reset", "asked", "chat"],
          ["Wild Atlantic Way", "asked", "journey"],
        ],
      );
      assert.deepEqual(await e.gr.groupsFor(le), [], "E was never asked");
      assert.deepEqual(
        await f.gr.groupsFor(lb),
        [],
        "nor through someone else`s link",
      );
      await assert.rejects(e.gr.view(g.id), "nor can E open it");
      await assert.rejects(b.gr.view(g.id), "B cannot open it before joining");
    },
  );

  await check("joining needs a name of the client`s choosing", async () => {
    await assert.rejects(
      b.gr.answer(g.id, true, "  "),
      (x) => x.code === "name",
    );
    await b.gr.answer(g.id, true, "Bee");
    await d.gr.answer(g.id, true, "Dee");
    await b.gr.answer(j.id, true, "Bee");
    await d.gr.answer(j.id, true, "Dee", true); // D travels privately
    await assert.rejects(
      e.gr.answer(g.id, true, "Eve"),
      (x) => x.code === "not_found",
    );
    const m = await a.gr.members();
    assert.deepEqual(m.map((x) => [x.state, x.name]).sort(), [
      ["joined", "Bee"],
      ["joined", "Bee"],
      ["joined", "Dee"],
      ["joined", "Dee"],
    ]);
  });

  let now, later;
  await check(
    "members write only through the chat; a post for later stays hidden until its time",
    async () => {
      now = await a.gr.post({
        group_id: g.id,
        body: "Welcome, everyone",
        ref: { url: "https://youtu.be/xyz", n: "Week one" },
      });
      later = await a.gr.post({
        group_id: g.id,
        body: "Halfway",
        at: new Date(Date.now() + 864e5).toISOString(),
      });
      assert.equal(now.ref.k, "video");
      assert.ok(
        (
          await b.client
            .from("coach_group_posts")
            .insert({ group_id: g.id, body: "Hi all" })
        ).error,
      );
      assert.deepEqual(
        await b.gr.posts(g.id),
        [],
        "a client reads no post rows",
      );
      const v = await b.gr.view(g.id);
      assert.deepEqual(
        v.posts.map((p) => p.body),
        ["Welcome, everyone"],
      );
      await assert.rejects(
        c.gr.post({ group_id: g.id, body: "Spam" }),
        "another coach cannot post",
      );
      await assert.rejects(
        a.gr.post({ group_id: j.id, body: "Into the journey" }),
        "nothing is posted in a journey",
      );
      await assert.rejects(
        a.gr.say(j.id, { body: "Into the journey" }),
        (x) => x.code === "kind",
      );
    },
  );

  await check(
    "a member reacts; the coach sees the reaction and who has opened the group",
    async () => {
      await b.gr.react(now.id, "flame");
      await assert.rejects(
        b.gr.react(later.id, "flame"),
        "not on a post that is not out yet",
      );
      await assert.rejects(
        e.gr.react(now.id, "heart"),
        "not by someone outside the group",
      );
      const v = await d.gr.view(g.id);
      assert.deepEqual(v.posts[0].rx, { flame: 1 });
      const sr = await a.gr.seenAndReacts(g.id, [now.id]);
      assert.deepEqual(
        sr.rx.map((r) => [r.link_id, r.kind]),
        [[lb, "flame"]],
      );
      assert.deepEqual(sr.seen.map((s) => s.link_id).sort(), [lb, ld].sort());
    },
  );

  await check(
    "the kilometres are the database`s own sum, and days outside the challenge are left alone",
    async () => {
      const n = await b.gr.publish(j.id, [
        { d: daysAgo(2), kept: 31 }, // every habit: 100
        { d: daysAgo(1), kept: 1 }, // food logged: 10
        { d: daysAgo(0), kept: 9, km: 9999 }, // food and a session: 35, whatever km says
        { d: daysAgo(9), kept: 15 }, // before the challenge
        { d: iso(new Date(Date.now() + 5 * 864e5)), kept: 15 }, // the future
        { d: "nonsense", kept: 1 },
      ]);
      assert.equal(n, 3);
      const rows = await a.gr.days(j.id, "jan");
      assert.deepEqual(
        rows.map((r) => r.km).sort((x, y) => x - y),
        [10, 35, 100],
      );
      assert.equal(
        rows.find((r) => r.km === 100).kept,
        31,
        "every habit kept carries the balloon",
      );
      await d.gr.publish(j.id, [{ d: daysAgo(0), kept: 2 }]);
      await assert.rejects(e.gr.publish(j.id, [{ d: daysAgo(0), kept: 15 }]));
    },
  );

  await check(
    "a member sees others by their chosen name and distance only; private members are counted, not drawn",
    async () => {
      const v = await b.gr.view(j.id);
      assert.deepEqual(
        v.map,
        [{ name: "Bee", me: true, km: 145, way: 31 }].map((x) => ({
          ...x,
          way: v.map[0].way,
        })),
      );
      assert.equal(v.private, 1);
      assert.equal(v.total, 160, "the group`s own total counts everyone");
      const dv = await d.gr.view(j.id);
      assert.deepEqual(dv.map.map((m) => [m.name, m.me, m.km]).sort(), [
        ["Bee", false, 145],
        ["Dee", true, 15],
      ]);
      assert.ok(
        !JSON.stringify(dv).includes("Real-Name"),
        "the name on the coaching link never shows",
      );
      assert.ok(!JSON.stringify(dv).includes(lb), "nor anyone`s link");
      assert.ok(
        !("days" in dv.map[0]) && !("kept" in dv.map[0]),
        "nor anyone`s days",
      );
    },
  );

  await check(
    "leaving takes the member`s reactions and days with them",
    async () => {
      await b.gr.answer(g.id, false);
      await b.gr.answer(j.id, false);
      assert.deepEqual(
        (await a.gr.days(j.id, "jan")).map((r) => r.link_id),
        [ld],
      );
      const sr = await a.gr.seenAndReacts(g.id, [now.id]);
      assert.deepEqual(sr.rx, []);
      assert.deepEqual(
        (await b.gr.groupsFor(lb)).map((x) => x.state),
        ["declined", "declined"],
      );
      await assert.rejects(b.gr.view(j.id));
      await a.gr.ask(g.id, [lb]);
      assert.deepEqual(
        (await b.gr.groupsFor(lb)).map((x) => x.state),
        ["declined", "declined"],
        "asking again does not overrule a no",
      );
    },
  );

  await check(
    "a group for everyone reaches each client, new ones included, until they say no",
    async () => {
      await a.gr.groupSet(j.id, { to_all: true });
      assert.deepEqual(
        (await e.gr.groupsFor(le)).map((x) => [x.kind, x.state]),
        [["journey", "asked"]],
      );
      await e.gr.answer(j.id, true, "Evie");
      assert.equal(
        (await e.gr.view(j.id)).map.length,
        1,
        "D is private, B has left: only E is drawn",
      );
    },
  );

  await check(
    "ending the coaching takes the client out of the coach`s groups",
    async () => {
      await d.co.end(ld);
      assert.ok(!(await a.gr.members()).some((m) => m.link_id === ld));
      assert.deepEqual(await a.gr.days(j.id, "jan"), []);
      await assert.rejects(d.gr.view(j.id));
    },
  );

  await check("a closed group counts no more days", async () => {
    await a.gr.groupSet(j.id, { closed: true });
    assert.equal(await e.gr.publish(j.id, [{ d: daysAgo(0), kept: 1 }]), 0);
  });

  await check("deleting a group removes everything in it", async () => {
    await a.gr.groupDel(g.id);
    const left = await admin
      .from("coach_group_posts")
      .select("id")
      .eq("group_id", g.id);
    assert.deepEqual(left.data, []);
    assert.equal(
      (await a.gr.groups()).find((x) => x.id === j.id).chat_id,
      null,
      "the journey stays when its chat goes",
    );
    await a.gr.groupDel(j.id);
    assert.deepEqual(await e.gr.groupsFor(le), []);
    await c.gr.groupDel(other.id);
  });
} finally {
  for (const id of made) await admin.auth.admin.deleteUser(id).catch(() => {});
}

for (const [s, n] of results) console.log(s, n);
const failed = results.filter((r) => r[0] === "FAIL").length;
console.log(
  failed
    ? `${failed} of ${results.length} checks failed`
    : `all ${results.length} checks passed`,
);
process.exit(failed ? 1 : 0);
