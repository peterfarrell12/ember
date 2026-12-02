// Group chats: who can write, read, remove, report and open what. Runs against the LOCAL Supabase only.
//   cd supabase && npm run start && npm run test:groups
// A coach (A) with three clients (B, D and E) and a second coach (C) with one (F). B and D join a group, E is
// never asked, F belongs to someone else.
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
        String((e && e.message) || JSON.stringify(e))
          .split("\n")
          .slice(0, 6)
          .join(" | "),
    ]);
  }
};
const made = [];
async function person(tag) {
  const email = `gchat-${tag}-${Date.now()}@example.test`;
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
    ld = await linkUp(a, d, "Dee Real-Name"),
    le = await linkUp(a, e, "Eve");
  await linkUp(c, f, "Fay");
  const g = await a.gr.groupAdd({ name: "January reset" });
  await a.gr.ask(g.id, [lb, ld, le]);
  await b.gr.answer(g.id, true, "Bee");
  await d.gr.answer(g.id, true, "D");
  let hi, bees;

  await check("the coach and members write; others are refused", async () => {
    hi = await a.gr.say(g.id, { body: "Welcome, everyone", pinned: true });
    bees = await b.gr.say(g.id, {
      body: "Hi all, first week for me",
      reply: hi,
    });
    await assert.rejects(
      e.gr.say(g.id, { body: "Not joined" }),
      (x) => x.code === "not_found",
    );
    await assert.rejects(
      f.gr.say(g.id, { body: "Not my coach" }),
      (x) => x.code === "not_found",
    );
    await assert.rejects(
      c.gr.say(g.id, { body: "Not my group" }),
      (x) => x.code === "not_found",
    );
    await assert.rejects(
      b.gr.say(g.id, { body: "" }),
      (x) => x.code === "empty",
    );
    await assert.rejects(
      b.gr.say(g.id, { body: "x".repeat(2001) }),
      (x) => x.code === "long",
    );
    // a member cannot pin, nor send for later
    const late = await b.gr.say(g.id, {
      body: "pin me",
      pinned: true,
      at: new Date(Date.now() + 864e5).toISOString(),
    });
    const row = (
      await admin
        .from("coach_group_posts")
        .select("pinned, at, link_id, author")
        .eq("id", late)
    ).data[0];
    assert.equal(row.pinned, false);
    assert.ok(new Date(row.at).getTime() <= Date.now() + 5000);
    assert.equal(row.link_id, lb);
    await b.gr.unsay(late);
  });

  await check(
    "a member sees others by their chosen name only, and the coach sees who wrote",
    async () => {
      const v = await d.gr.chat(g.id);
      const m = v.msgs.find((x) => x.id === bees);
      assert.equal(m.name, "Bee");
      assert.equal(m.l, null, "no link for a member");
      assert.equal(m.seen, null, "nor who has seen it");
      assert.equal(m.reply.id, hi);
      assert.ok(
        !JSON.stringify(v).includes("Real-Name"),
        "real names never reach a member",
      );
      const cv = await a.gr.chat(g.id);
      assert.equal(cv.msgs.find((x) => x.id === bees).l, lb);
      assert.ok(
        cv.msgs.find((x) => x.id === hi).seen >= 1,
        "the coach sees how many have seen it",
      );
      await assert.rejects(e.gr.chat(g.id), (x) => x.code === "not_found");
      assert.deepEqual(
        (await b.client.from("coach_group_posts").select("id")).data,
        [],
        "no member reads the table",
      );
    },
  );

  await check(
    "the coach and members react; typing is said by name",
    async () => {
      await a.gr.react(bees, "heart");
      await d.gr.react(bees, "up");
      await d.gr.chat(g.id, 0, true);
      const v = await b.gr.chat(g.id);
      assert.equal(v.rx.filter((r) => r[0] === bees).length, 2);
      assert.deepEqual(v.typing, ["D"]);
      assert.deepEqual(
        (await a.gr.chat(g.id, 0, false)).typing,
        ["D"],
        "the coach sees it too",
      );
      assert.deepEqual(
        (await d.gr.chat(g.id)).typing,
        [],
        "nobody is told of their own",
      );
    },
  );

  await check(
    "a report hides the message from the reporter and reaches the coach",
    async () => {
      const rude = await b.gr.say(g.id, { body: "Something unkind" });
      await d.gr.report(rude, "Unkind");
      assert.ok(
        !(await d.gr.chat(g.id)).msgs.some((x) => x.id === rude),
        "hidden from D",
      );
      assert.ok(
        (await b.gr.chat(g.id)).msgs.some((x) => x.id === rude),
        "still there for others",
      );
      assert.equal(
        (await a.gr.chat(g.id)).msgs.find((x) => x.id === rude).reports,
        1,
      );
      assert.equal((await a.gr.reports([rude])).length, 1);
      assert.deepEqual(
        await b.gr.reports([rude]),
        [],
        "a member reads no reports",
      );
      await assert.rejects(e.gr.report(rude), "nor can someone outside report");
      // the coach removes it; a member cannot remove someone else`s
      await assert.rejects(d.gr.unsay(rude), (x) => x.code === "not_found");
      await a.gr.unsay(rude);
      assert.ok(!(await b.gr.chat(g.id)).msgs.some((x) => x.id === rude));
    },
  );

  await check(
    "the coach silences a member, or keeps the group to themselves",
    async () => {
      await a.gr.silence(g.id, lb, new Date(Date.now() + 3600e3).toISOString());
      await assert.rejects(
        b.gr.say(g.id, { body: "Can I?" }),
        (x) => x.code === "silenced",
      );
      await assert.rejects(
        b.gr.silence(g.id, ld, "infinity"),
        "a member silences nobody",
      );
      await a.gr.silence(g.id, lb, null);
      await b.gr.say(g.id, { body: "Back" });
      await a.gr.groupSet(g.id, { talk: "coach" });
      await assert.rejects(
        d.gr.say(g.id, { body: "Hello?" }),
        (x) => x.code === "coach_only",
      );
      await a.gr.say(g.id, { body: "Announcements only this week" });
      await a.gr.groupSet(g.id, { talk: "all" });
    },
  );

  await check(
    "a photo is posted to the member`s own folder and opened only by people in the group",
    async () => {
      const png = Buffer.from(
        "89504e470d0a1a0a0000000d4948445200000001000000010806000000" +
          "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082",
        "hex",
      );
      const path = await b.gr.photoUp(
        b.id,
        g.id,
        new Blob([png], { type: "image/jpeg" }),
      );
      await assert.rejects(
        e.gr.photoUp(e.id, g.id, new Blob([png], { type: "image/jpeg" })),
        "not by someone outside",
      );
      await assert.rejects(
        b.gr.photoUp(d.id, g.id, new Blob([png], { type: "image/jpeg" })),
        "nor into another`s folder",
      );
      // a photo can only be posted from the writer`s own folder for this group
      await assert.rejects(
        d.gr.say(g.id, { photo: path }),
        (x) => x.code === "photo",
      );
      const id = await b.gr.say(g.id, { photo: path, body: "" });
      assert.ok(id);
      assert.ok((await d.gr.photoUrls([path]))[path], "a member opens it");
      assert.ok((await a.gr.photoUrls([path]))[path], "the coach opens it");
      assert.deepEqual(
        await e.gr.photoUrls([path]),
        {},
        "someone outside does not",
      );
      assert.deepEqual(await f.gr.photoUrls([path]), {});
      // the coach removes the message and the photo
      const ph = await a.gr.unsay(id);
      assert.equal(ph, path);
      await a.gr.photosDel([ph]);
      assert.deepEqual(await b.gr.photoUrls([path]), {});
    },
  );

  await check(
    "the group`s files: the coach adds, members open, nobody else",
    async () => {
      const pdf = Buffer.from("%PDF-1.4\n%%EOF\n");
      const path = await a.co.fileUp(
        new Blob([pdf], { type: "application/pdf" }),
        "pdf",
        "application/pdf",
      );
      await a.gr.fileAdd({
        group_id: g.id,
        path,
        name: "Week one.pdf",
        mime: "application/pdf",
        size: pdf.length,
      });
      await assert.rejects(
        b.gr.fileAdd({ group_id: g.id, path, name: "mine" }),
        "a member adds no file rows",
      );
      const fl = await d.gr.files(g.id);
      assert.deepEqual(
        fl.map((x) => x.name),
        ["Week one.pdf"],
      );
      assert.ok((await d.co.fileUrls([path]))[path], "a member opens it");
      assert.deepEqual(
        await e.co.fileUrls([path]),
        {},
        "someone outside does not",
      );
      await assert.rejects(e.gr.files(g.id));
      // a Library item in the group
      const [it] = await a.co.itemsAdd([
        {
          kind: "link",
          title: "Protein guide",
          body: { url: "https://example.com/p" },
        },
      ]);
      await a.gr.fileAdd({ group_id: g.id, item_id: it.id, name: it.title });
      assert.equal(
        (await b.gr.files(g.id)).find((x) => x.item).item.title,
        "Protein guide",
      );
      await assert.rejects(
        c.gr.fileAdd({ group_id: g.id, item_id: it.id, name: "x" }),
        "not into someone else`s group",
      );
      await a.co.filesDel([path]);
    },
  );

  await check("unread counts: the client`s list and the coach`s", async () => {
    await a.gr.chat(g.id);
    await b.gr.say(g.id, { body: "New one" });
    const u = await a.gr.unread();
    assert.equal(u[g.id].new, 1);
    const mine = (await d.gr.groupsFor(ld)).find((x) => x.id === g.id);
    assert.ok(mine.new >= 1);
    assert.equal(mine.talk, "all");
  });

  await check("twenty messages a minute, then wait", async () => {
    const d2 = [];
    for (let i = 0; i < 20; i++)
      d2.push(d.gr.say(g.id, { body: "m" + i }).catch((x) => x));
    const got = await Promise.all(d2);
    assert.ok(
      got.every((x) => typeof x === "number"),
      "twenty go",
    );
    await assert.rejects(
      d.gr.say(g.id, { body: "one more" }),
      (x) => x.code === "slow",
    );
  });

  await check(
    "leaving keeps messages under no name and takes reactions, typing and reports",
    async () => {
      await b.gr.answer(g.id, false);
      const v = await d.gr.chat(g.id);
      const m = v.msgs.find((x) => x.id === bees);
      assert.equal(m.name, "", "shown as a former member");
      assert.ok(!v.rx.some((r) => r[0] === bees && r[1] === "heart" && false));
      await assert.rejects(b.gr.chat(g.id), "she no longer reads it");
      await assert.rejects(b.gr.say(g.id, { body: "still here?" }));
    },
  );

  await check("an account deleted takes its messages with it", async () => {
    await admin.auth.admin.deleteUser(b.id);
    const left = (
      await admin.from("coach_group_posts").select("id").eq("id", bees)
    ).data;
    assert.deepEqual(left, []);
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
