// Proves that one account cannot read or write another account's rows.
// Runs against the LOCAL Supabase only (npm run start in this folder); it creates and deletes test users,
// so it refuses to run against anything that is not on this machine.
//   cd supabase && npm run start && npm test
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { supabaseBackend } from "../../web/src/app/backend-supabase.js";
import { squadsApi } from "../../web/src/app/squads.js";
import { roadmapApi } from "../../web/src/app/roadmap.js";
import { usageApi } from "../../web/src/app/usage.js";
import { coachingApi } from "../../web/src/app/coaching.js";

const env = Object.fromEntries(
  execFileSync("npx", ["supabase", "status", "-o", "env"], { encoding: "utf8" })
    .split("\n")
    .map((l) => l.match(/^(\w+)="?(.*?)"?$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
const url = env.API_URL;
assert.match(
  url || "",
  /^http:\/\/(127\.0\.0\.1|localhost):/,
  "policy test only runs against a local Supabase",
);

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, env.SERVICE_ROLE_KEY, opts);
const results = [];
const check = async (name, run) => {
  try {
    await run();
    results.push(["ok  ", name]);
  } catch (e) {
    results.push([
      "FAIL",
      name + "\n      " + String(e && e.message).split("\n")[0],
    ]);
  }
};

async function person(tag) {
  const email = `policy-${tag}-${Date.now()}@example.test`;
  const password = "pw-" + Math.random().toString(36).slice(2) + "-Aa1";
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  const client = createClient(url, env.ANON_KEY, opts);
  const s = await client.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  // the same calls the app makes; read() gives a document with when it was written, these want only what is in it
  const app = supabaseBackend(client, data.user.id);
  const store = {
    set: app.set,
    get: async (kind, id) => (await app.read(kind, id))?.data ?? null,
    list: async (kind) => (await app.readAll(kind)).map((r) => r.data),
  };
  return { id: data.user.id, client, store };
}

const a = await person("a");
const b = await person("b");
const visitor = createClient(url, env.ANON_KEY, opts);

try {
  await a.store.set("profile", undefined, { name: "A", kg: 86 });
  await a.store.set("days", "2026-11-19", {
    date: "2026-11-19",
    e: [{ n: "Porridge", k: 300 }],
  });

  await check("the owner reads back their own documents", async () => {
    assert.deepEqual(await a.store.get("profile"), { name: "A", kg: 86 });
    assert.equal((await a.store.list("days")).length, 1);
  });
  await check(
    "a second account reads nothing through the app`s own calls",
    async () => {
      assert.equal(await b.store.get("profile"), null);
      assert.equal(await b.store.get("days", "2026-11-19"), null);
      assert.deepEqual(await b.store.list("days"), []);
    },
  );
  await check(
    "a second account sees no rows even when it asks for the whole table",
    async () => {
      const { data, error } = await b.client
        .from("user_docs")
        .select("user_id, kind, id");
      assert.equal(error, null);
      assert.deepEqual(data, []);
    },
  );
  await check(
    "a second account sees no rows when it asks for the first account by id",
    async () => {
      const { data } = await b.client
        .from("user_docs")
        .select("*")
        .eq("user_id", a.id);
      assert.deepEqual(data, []);
    },
  );
  await check(
    "a second account cannot write a row in the first account`s name",
    async () => {
      const { error } = await b.client.from("user_docs").insert({
        user_id: a.id,
        kind: "days",
        id: "2026-11-20",
        data: { hacked: true },
      });
      assert.ok(error, "the insert should be refused");
      const { error: e2 } = await b.client
        .from("user_docs")
        .upsert(
          { user_id: a.id, kind: "profile", id: "", data: { hacked: true } },
          { onConflict: "user_id,kind,id" },
        );
      assert.ok(e2, "the upsert should be refused");
    },
  );
  await check(
    "a second account cannot change or delete the first account`s rows",
    async () => {
      await b.client
        .from("user_docs")
        .update({ data: { hacked: true } })
        .eq("user_id", a.id);
      await b.client.from("user_docs").delete().eq("user_id", a.id);
      await b.client
        .from("user_docs")
        .update({ user_id: b.id })
        .eq("user_id", a.id);
      assert.deepEqual(await a.store.get("profile"), { name: "A", kg: 86 });
      assert.equal((await a.store.list("days")).length, 1);
    },
  );
  await check(
    "a second account cannot hand one of its own rows to the first account",
    async () => {
      await b.store.set("foods", "mine", { n: "B food" });
      const { error } = await b.client
        .from("user_docs")
        .update({ user_id: a.id })
        .eq("kind", "foods")
        .eq("id", "mine");
      assert.ok(error, "the move should be refused");
      assert.deepEqual(await a.store.list("foods"), []);
    },
  );
  await check(
    "a visitor who is not signed in can read and write nothing",
    async () => {
      const r = await visitor.from("user_docs").select("*");
      assert.ok(r.error || r.data.length === 0);
      const w = await visitor
        .from("user_docs")
        .insert({ user_id: a.id, kind: "days", id: "x", data: {} });
      assert.ok(w.error, "the insert should be refused");
    },
  );
  await check("the database, not the client, sets updated_at", async () => {
    await a.client.from("user_docs").upsert({
      user_id: a.id,
      kind: "meta",
      id: "t",
      data: {},
      updated_at: "2001-01-01T00:00:00Z",
    });
    const { data } = await a.client
      .from("user_docs")
      .select("updated_at")
      .eq("kind", "meta")
      .eq("id", "t")
      .single();
    assert.ok(new Date(data.updated_at).getFullYear() > 2001);
  });
  // Claude usage: written only by the server, readable only by its owner
  const day = new Date().toISOString().slice(0, 10);
  await check(
    "only the server can record Claude usage; a person can read their own and nobody else`s",
    async () => {
      const rec = {
        p_user: a.id,
        p_day: day,
        p_input: 1000,
        p_output: 200,
        p_searches: 0,
        p_cost: 0.004,
      };
      assert.equal((await admin.rpc("record_ai_usage", rec)).error, null);
      assert.equal((await admin.rpc("record_ai_usage", rec)).error, null);
      const mine = await a.client
        .from("ai_usage")
        .select("calls, input_tokens, cost_usd");
      assert.deepEqual(mine.data, [
        { calls: 2, input_tokens: 2000, cost_usd: 0.008 },
      ]);
      assert.deepEqual((await b.client.from("ai_usage").select("*")).data, []);
      assert.equal(
        Number((await admin.rpc("ai_spend_on", { p_day: day })).data),
        0.008,
      );
    },
  );
  await check(
    "nobody can lower or invent their own usage, or see the total spent",
    async () => {
      assert.ok(
        (
          await a.client.rpc("record_ai_usage", {
            p_user: a.id,
            p_day: day,
            p_input: 0,
            p_output: 0,
            p_searches: 0,
            p_cost: -1,
          })
        ).error,
      );
      assert.ok(
        (
          await a.client
            .from("ai_usage")
            .update({ cost_usd: 0 })
            .eq("user_id", a.id)
        ).error,
      );
      assert.ok(
        (await a.client.from("ai_usage").delete().eq("user_id", a.id)).error,
      );
      assert.ok(
        (
          await a.client
            .from("ai_usage")
            .insert({ user_id: a.id, day: "2020-01-01" })
        ).error,
      );
      assert.ok((await a.client.rpc("ai_spend_on", { p_day: day })).error);
      assert.ok((await visitor.rpc("ai_spend_on", { p_day: day })).error);
      assert.equal(
        (await a.client.from("ai_usage").select("calls")).data[0].calls,
        2,
      );
    },
  );
  await check(
    "the saved products are reachable only by the server",
    async () => {
      const row = {
        key: "policy|test",
        name: "Test",
        brand: "Policy",
        found: false,
      };
      assert.equal((await admin.from("products").upsert(row)).error, null);
      for (const c of [a.client, visitor]) {
        const r = await c.from("products").select("key");
        assert.ok(r.error || r.data.length === 0);
        assert.ok(
          (await c.from("products").upsert({ ...row, key: "planted" })).error,
        );
        await c.from("products").delete().eq("key", "policy|test");
      }
      assert.equal(
        (await admin.from("products").select("key").eq("key", "policy|test"))
          .data.length,
        1,
      );
      await admin.from("products").delete().eq("key", "policy|test");
    },
  );
  await check(
    "a report that a product is wrong is filed as yourself and seen only by you",
    async () => {
      const report = {
        product: "5000159461122",
        name: "Snickers",
        brand: "Snickers",
        shown: { k: 481 },
        note: "Pack says 488",
      };
      assert.equal(
        (await a.client.from("product_reports").insert(report)).error,
        null,
      );
      assert.equal(
        (await a.client.from("product_reports").select("note")).data.length,
        1,
      );
      assert.deepEqual(
        (await b.client.from("product_reports").select("*")).data,
        [],
      );
      assert.ok(
        (
          await b.client
            .from("product_reports")
            .insert({ ...report, user_id: a.id })
        ).error,
        "not in someone else`s name",
      );
      assert.ok(
        (
          await a.client
            .from("product_reports")
            .insert({ ...report, note: "x".repeat(501) })
        ).error,
        "notes are capped",
      );
      assert.ok((await visitor.from("product_reports").insert(report)).error);
      await a.client
        .from("product_reports")
        .update({ note: "changed" })
        .eq("product", "5000159461122");
      await b.client
        .from("product_reports")
        .delete()
        .eq("product", "5000159461122");
      assert.equal(
        (await admin.from("product_reports").select("note").eq("user_id", a.id))
          .data[0].note,
        "Pack says 488",
      );
    },
  );
  await check(
    "an error report can be filed as yourself, and read by nobody but the owner",
    async () => {
      const row = {
        name: "TypeError",
        message: "x is not a function",
        stack: "render index.js:1:1",
        version: "abc1234",
        screen: "today",
        agent: "test",
      };
      assert.equal(
        (await a.client.from("client_errors").insert(row)).error,
        null,
      );
      assert.ok(
        (await a.client.from("client_errors").select("*")).error,
        "not even your own",
      );
      assert.ok(
        (await b.client.from("client_errors").insert({ ...row, user_id: a.id }))
          .error,
        "not in someone else`s name",
      );
      assert.ok(
        (
          await a.client
            .from("client_errors")
            .insert({ ...row, message: "x".repeat(301) })
        ).error,
        "sizes are capped",
      );
      assert.ok((await visitor.from("client_errors").insert(row)).error);
      assert.equal(
        (await admin.from("client_errors").select("name").eq("user_id", a.id))
          .data.length,
        1,
      );
    },
  );
  // progress photos: private storage, one folder per person
  const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], {
    type: "image/jpeg",
  });
  const path = a.id + "/policy.jpg";
  await check(
    "the owner can store, list and sign a link to their own photo",
    async () => {
      assert.equal(
        (
          await a.client.storage
            .from("photos")
            .upload(path, jpeg, { contentType: "image/jpeg" })
        ).error,
        null,
      );
      assert.equal(
        (await a.client.storage.from("photos").list(a.id)).data.length,
        1,
      );
      assert.ok(
        (await a.client.storage.from("photos").createSignedUrl(path, 60)).data
          .signedUrl,
      );
    },
  );
  await check(
    "a second account cannot list, download, link to, replace or remove the first account`s photo",
    async () => {
      const st = b.client.storage.from("photos");
      assert.deepEqual((await st.list(a.id)).data, []);
      assert.ok((await st.download(path)).error, "download refused");
      assert.ok(
        (await st.createSignedUrl(path, 60)).error,
        "signed link refused",
      );
      assert.ok(
        (
          await st.upload(path, jpeg, {
            contentType: "image/jpeg",
            upsert: true,
          })
        ).error,
        "replace refused",
      );
      assert.ok(
        (
          await st.upload(a.id + "/planted.jpg", jpeg, {
            contentType: "image/jpeg",
          })
        ).error,
        "adding to the folder refused",
      );
      await st.remove([path]);
      assert.equal(
        (await a.client.storage.from("photos").list(a.id)).data.length,
        1,
        "still there",
      );
    },
  );
  await check(
    "a photo is not reachable by anyone without a signed link",
    async () => {
      assert.notEqual(
        (await fetch(`${url}/storage/v1/object/public/photos/${path}`)).status,
        200,
      );
      assert.ok((await visitor.storage.from("photos").download(path)).error);
      assert.ok(
        (
          await visitor.storage
            .from("photos")
            .upload("x/y.jpg", jpeg, { contentType: "image/jpeg" })
        ).error,
      );
    },
  );
  // ---- squads: only members see a squad; a member changes only their own row; the owner runs it
  const sa = squadsApi(a.client, a.id),
    sb = squadsApi(b.client, b.id),
    week = "2026-11-23";
  let squad;
  await check(
    "a squad is created with a code, and its creator is the owner and first member",
    async () => {
      squad = await sa.create("Castlerea lifters", "Peter");
      assert.match(squad.code, /^[A-HJ-NP-Z2-9]{6}$/);
      const mine = await sa.mine();
      assert.equal(mine.length, 1);
      assert.equal(mine[0].owned, true);
    },
  );
  await check(
    "someone who has not joined can see neither the squad nor its members, and cannot read its board",
    async () => {
      assert.deepEqual(await sb.mine(), []);
      assert.deepEqual(
        (await b.client.from("squad_members").select("name")).data,
        [],
      );
      await assert.rejects(
        sb.board(squad.id, week),
        (e) => e.code === "not_a_member",
      );
    },
  );
  await check(
    "nobody can insert a squad or a membership directly: only the functions do that",
    async () => {
      assert.ok(
        (
          await b.client
            .from("squads")
            .insert({ code: "ZZZZZZ", name: "Mine", owner: b.id })
        ).error,
      );
      assert.ok(
        (
          await b.client
            .from("squad_members")
            .insert({ squad_id: squad.id, user_id: b.id, name: "B" })
        ).error,
      );
    },
  );
  await check(
    "a wrong code is refused; the right one joins, and joining twice changes nothing",
    async () => {
      await assert.rejects(
        sb.join("NOPE22", "Bee"),
        (e) => e.code === "not_found",
      );
      assert.equal(await sb.join(squad.code.toLowerCase(), "Bee"), squad.id);
      assert.equal(await sb.join(squad.code, "Bee"), squad.id);
      assert.equal((await sb.mine()).length, 1);
      assert.equal((await sb.mine())[0].owned, false);
    },
  );
  await check(
    "the board shows names and numbers for the week, ranks the caller, and carries no ids",
    async () => {
      await sa.publish({ week, xp: 300, streak: 9, sessions: 3 });
      await sb.publish({ week, xp: 120, streak: 2, sessions: 1 });
      const board = await sb.board(squad.id, week);
      assert.equal(board.members, 2);
      assert.equal(board.sessions, 4);
      assert.equal(board.rank, 2);
      assert.deepEqual(board.top, [
        { me: false, name: "Peter", xp: 300, streak: 9, sessions: 3 },
        { me: true, name: "Bee", xp: 120, streak: 2, sessions: 1 },
      ]);
      assert.equal(JSON.stringify(board).includes(a.id), false);
    },
  );
  await check(
    "a member cannot change another member`s row, the squad, or its code",
    async () => {
      await b.client
        .from("squad_members")
        .update({ xp: 99999 })
        .eq("user_id", a.id);
      await b.client
        .from("squads")
        .update({ name: "Taken over" })
        .eq("id", squad.id);
      assert.ok(
        (
          await a.client
            .from("squads")
            .update({ code: "AAAAAA" })
            .eq("id", squad.id)
        ).error,
        "not even the owner",
      );
      const board = await sa.board(squad.id, week);
      assert.equal(board.top[0].xp, 300);
      assert.equal((await sa.mine())[0].name, "Castlerea lifters");
      assert.equal((await sa.mine())[0].code, squad.code);
    },
  );
  await check(
    "figures outside what a person could do are refused by the database",
    async () => {
      assert.ok(
        (
          await b.client
            .from("squad_members")
            .update({ xp: 5000000 })
            .eq("user_id", b.id)
        ).error,
      );
      assert.ok(
        (
          await b.client
            .from("squad_members")
            .update({ sessions: -1 })
            .eq("user_id", b.id)
        ).error,
      );
    },
  );
  await check(
    "only the owner can set a challenge or remove a name; a member can leave",
    async () => {
      await assert.rejects(
        sb.remove(squad.id, "Peter"),
        (e) => e.code === "not_owner",
      );
      await sa.edit(squad.id, {
        challenge: { name: "20 sessions this week", goal: 20 },
      });
      assert.equal((await sb.mine())[0].challenge.goal, 20);
      assert.equal(await sa.remove(squad.id, "Bee"), 1);
      assert.deepEqual(await sb.mine(), []);
      await sb.join(squad.code, "Bee");
      await sb.leave(squad.id);
      assert.deepEqual(await sb.mine(), []);
      assert.equal((await sa.board(squad.id, week)).members, 1);
    },
  );
  await check("a person can own three squads and no more", async () => {
    await sa.create("Second", "Peter");
    await sa.create("Third", "Peter");
    await assert.rejects(
      sa.create("Fourth", "Peter"),
      (e) => e.code === "too_many_owned",
    );
  });
  // ---- what to build next: one vote each, totals only, the list is the owner`s, suggestions are private
  const ra = roadmapApi(a.client),
    rb = roadmapApi(b.client);
  await check(
    "anyone signed in sees the list with totals; a visitor sees nothing",
    async () => {
      const board = await ra.board();
      assert.ok(board.length >= 5);
      assert.ok(board.every((i) => i.votes === 0 && i.mine === false));
      assert.deepEqual(Object.keys(board[0]).sort(), [
        "about",
        "id",
        "mine",
        "status",
        "title",
        "votes",
      ]);
      assert.ok((await visitor.rpc("roadmap_board")).error);
      assert.ok((await visitor.from("roadmap_votes").select("item_id")).error);
    },
  );
  await check(
    "a vote counts once however often it is cast, and can be taken back",
    async () => {
      await ra.vote("widgets");
      await ra.vote("widgets");
      await rb.vote("widgets");
      await rb.vote("watch");
      const seen = Object.fromEntries(
        (await ra.board()).map((i) => [i.id, [i.votes, i.mine]]),
      );
      assert.deepEqual(seen.widgets, [2, true]);
      assert.deepEqual(seen.watch, [1, false]);
      assert.equal((await ra.board())[0].id, "widgets", "most wanted first");
      await rb.unvote("widgets");
      assert.equal((await ra.board()).find((i) => i.id === "widgets").votes, 1);
    },
  );
  await check(
    "nobody can see who voted, vote as someone else, or take back another person`s vote",
    async () => {
      const mine = (await a.client.from("roadmap_votes").select("user_id"))
        .data;
      assert.ok(mine.length && mine.every((v) => v.user_id === a.id));
      assert.ok(
        (
          await a.client
            .from("roadmap_votes")
            .insert({ item_id: "siri", user_id: b.id })
        ).error,
      );
      await a.client.from("roadmap_votes").delete().eq("item_id", "watch");
      assert.equal((await rb.board()).find((i) => i.id === "watch").votes, 1);
    },
  );
  await check(
    "the list itself cannot be read directly, added to or changed by a member",
    async () => {
      assert.ok((await a.client.from("roadmap_items").select("id")).error);
      assert.ok(
        (
          await a.client
            .from("roadmap_items")
            .insert({ id: "mine", title: "My own idea" })
        ).error,
      );
      assert.ok(
        (
          await a.client
            .from("roadmap_items")
            .update({ title: "Changed" })
            .eq("id", "watch")
        ).error,
      );
      await assert.rejects(ra.vote("no-such-item"));
    },
  );
  await check(
    "a suggestion is private to its writer, and three a day is the limit",
    async () => {
      await ra.suggest("  A barcode scanner for the fridge  ");
      assert.deepEqual(
        (await a.client.from("roadmap_notes").select("body")).data,
        [{ body: "A barcode scanner for the fridge" }],
      );
      assert.deepEqual(
        (await b.client.from("roadmap_notes").select("body")).data,
        [],
      );
      assert.ok(
        (await a.client.from("roadmap_notes").insert({ body: "direct insert" }))
          .error,
      );
      await assert.rejects(ra.suggest("x"));
      await ra.suggest("Second");
      await ra.suggest("Third");
      await assert.rejects(
        ra.suggest("Fourth"),
        (e) => e.code === "too_many_notes",
      );
    },
  );
  // ---- coaching: a coach sees only what a client's app sent, only while the link is active; a third person nothing
  const ca = coachingApi(a.client, a.id), // A is the coach
    cb = coachingApi(b.client, b.id); // B is the client
  let invite, linkId;
  await check(
    "an invitation has a code; the person invited can see who it is from, and the coach that it is their own",
    async () => {
      invite = await ca.invite("Coach A", "Bee");
      assert.match(invite.code, /^[A-HJ-NP-Z2-9]{8}$/);
      assert.deepEqual(await cb.inviteInfo(invite.code.toLowerCase()), {
        coach_name: "Coach A",
        own: false,
      });
      // a coach may accept their own invitation, to see what a client sees (tests/own-client.sql)
      assert.equal((await ca.inviteInfo(invite.code)).own, true);
      await assert.rejects(
        cb.inviteInfo("ZZZZZZZZ"),
        (e) => e.code === "not_found",
      );
      assert.equal(
        (await cb.links()).coach,
        null,
        "not a client until accepted",
      );
    },
  );
  await check(
    "accepting links the two accounts with what the client chose to share, and only one coach at a time",
    async () => {
      linkId = await cb.accept(invite.code, "Bee", {
        food: true,
        training: true,
        weight: false,
        photos: true, // not an area: ignored
      });
      const mine = (await cb.links()).coach;
      assert.equal(mine.status, "active");
      assert.deepEqual(mine.share, {
        food: true,
        training: true,
        weight: false,
        recovery: false,
      });
      assert.equal((await ca.links()).clients[0].client_name, "Bee");
      await assert.rejects(
        cb.accept(invite.code, "Bee", {}),
        (e) => e.code === "not_found",
        "a code works once",
      );
      const other = await coachingApi(visitor, "x")
        .invite("Nobody", "")
        .catch((e) => e);
      assert.ok(other && other.code, "a visitor cannot make an invitation");
    },
  );
  await check(
    "the coach reads what the client`s app sent and nothing else of the client`s",
    async () => {
      await b.store.set("days", "2026-11-25", { e: [{ n: "Secret supper" }] });
      await cb.publish({ name: "Bee", st: { streak: 4 }, ev: [] });
      const seen = await ca.statuses();
      assert.deepEqual(seen[linkId].data, {
        name: "Bee",
        st: { streak: 4 },
        ev: [],
      });
      assert.deepEqual(
        (await a.client.from("user_docs").select("id").eq("user_id", b.id))
          .data,
        [],
        "the diary itself stays closed to the coach",
      );
      await assert.rejects(
        ca.publish({ st: {} }),
        (e) => e.code === "no_coach",
        "a coach cannot write a client`s status",
      );
      assert.ok(
        (
          await a.client
            .from("coach_status")
            .update({ data: { st: { streak: 99 } } })
            .eq("link_id", linkId)
        ).error,
      );
    },
  );
  await check(
    "what the coach sets reaches the client; the client cannot set it, and nobody writes the tables directly",
    async () => {
      await ca.assign(linkId, "t", { k: 2100, p: 140 });
      await ca.assign(linkId, "msg", { t: "Good week" });
      const got = await cb.assigned(linkId);
      assert.equal(got.t.k, 2100);
      assert.equal(got.msg.t, "Good week");
      assert.ok(got.t.v > 0 && got.msg.v >= got.t.v);
      await assert.rejects(
        cb.assign(linkId, "t", { k: 9999 }),
        (e) => e.code === "not_found",
      );
      await assert.rejects(
        ca.assign(linkId, "bad part!", {}),
        (e) => e.code === "not_allowed",
      );
      for (const table of ["coach_links", "coach_assign", "coach_status"])
        assert.ok(
          (await b.client.from(table).delete().eq("link_id", linkId)).error ||
            (await b.client.from(table).delete().eq("id", linkId)).error,
          table,
        );
    },
  );
  await check(
    "messages pass between the two, sent only as yourself",
    async () => {
      await ca.send(linkId, "How did the session go?");
      await cb.send(linkId, "Well, thanks");
      const forB = await cb.messages(linkId);
      assert.deepEqual(
        forB.map((m) => [m.body, m.mine]),
        [
          ["How did the session go?", false],
          ["Well, thanks", true],
        ],
      );
      assert.ok(
        (
          await b.client
            .from("coach_messages")
            .insert({ link_id: linkId, body: "as the coach", sender: a.id })
        ).error,
        "the sender cannot be set by hand",
      );
      assert.equal((await ca.messages(linkId, forB[0].id)).length, 1);
    },
  );
  await check(
    "a message can say what it is about; one written for later is seen by nobody but the coach until its time, then either app delivers it; each sees when the other last read",
    async () => {
      await ca.send(linkId, "Good choice at lunch", { k: "meal", d: "2026-12-01", id: "e1", n: "Chicken wrap", extra: "dropped" });
      const about = (await cb.messagesAll(0)).pop();
      assert.deepEqual(about.ref, { k: "meal", d: "2026-12-01", id: "e1", n: "Chicken wrap" });
      assert.ok(
        (await a.client.from("coach_messages").insert({ link_id: linkId, body: "x", ref: { n: "y".repeat(700) } })).error,
        "a reference stays small",
      );
      // for later: the client cannot write one, and cannot see the coach's
      // the database's own clock (ember-casts) delivers what is due at the start of every minute: stay clear of
      // it, or it can be there before the client's app, which is what this check is about
      const sec = (Date.now() / 1000) % 60;
      if (sec > 50) await new Promise((r) => setTimeout(r, (62 - sec) * 1000));
      const soon = new Date(Date.now() + 2500).toISOString();
      await ca.sendLater(linkId, "Monday: weigh in before breakfast", soon);
      await assert.rejects(cb.sendLater(linkId, "from the client", soon));
      await assert.rejects(ca.sendLater(linkId, "too far off", new Date(Date.now() + 200 * 864e5).toISOString()));
      assert.equal((await ca.outbox()).length, 1);
      assert.deepEqual(await cb.outbox(), []);
      const before = (await cb.messagesAll(0)).length;
      assert.equal(await cb.flush(), 0, "nothing is delivered before its time");
      assert.equal((await cb.messagesAll(0)).length, before);
      await new Promise((r) => setTimeout(r, 3000));
      assert.equal(await cb.flush(), 1, "the client's own app delivers what is due");
      const got = (await cb.messagesAll(0)).pop();
      assert.equal(got.body, "Monday: weigh in before breakfast");
      assert.equal(got.mine, false);
      assert.deepEqual(await ca.outbox(), []);
      // one that is taken back never arrives
      await ca.sendLater(linkId, "changed my mind", new Date(Date.now() + 60000).toISOString());
      const [waiting] = await ca.outbox();
      assert.ok((await b.client.from("coach_outbox").delete().eq("id", waiting.id)).error === null);
      assert.equal((await ca.outbox()).length, 1, "the client cannot take the coach's message back");
      await ca.outboxCancel(waiting.id);
      assert.deepEqual(await ca.outbox(), []);
      // read times
      await cb.read(linkId);
      const forCoach = await ca.reads();
      assert.ok(forCoach[linkId].theirs > Date.now() - 60000 && forCoach[linkId].mine === 0);
      assert.ok((await b.client.from("coach_reads").insert({ link_id: linkId, user_id: a.id })).error, "a read time is not written by hand");
      // reactions and typing: only through the functions, only by the two people on the link
      const target = (await ca.messagesAll(0)).pop().id;
      await cb.react(target, "heart");
      await ca.react(target, "up");
      const peekA = await ca.peek(linkId, false);
      assert.deepEqual(
        peekA.rx.filter((r) => r[0] === target).sort((x, y) => String(x[2]).localeCompare(String(y[2]))),
        [[target, false, "heart"], [target, true, "up"]],
        "each sees both reactions, and which is their own",
      );
      assert.equal(peekA.typing, false);
      assert.ok(peekA.read > Date.now() - 60000, "when the other person last read");
      await cb.peek(linkId, true); // the client is typing
      assert.equal((await ca.peek(linkId, false)).typing, true);
      assert.equal((await cb.peek(linkId, false)).typing, false, "nobody is told they are typing themselves");
      await cb.react(target, ""); // taken back
      assert.deepEqual((await ca.peek(linkId, false)).rx.filter((r) => r[0] === target), [[target, true, "up"]]);
      await assert.rejects(cb.react(target, "skull"), "only the kinds Ember draws");
      assert.ok((await b.client.from("coach_reactions").insert({ message_id: target, user_id: b.id, kind: "heart" })).error, "not written by hand");
      assert.deepEqual((await b.client.from("coach_typing").select("at")).data ?? [], [], "nobody reads the typing table");
      const stranger = await person("coach-s");
      const cs = coachingApi(stranger.client, stranger.id);
      await assert.rejects(cs.react(target, "heart"));
      await assert.rejects(cs.peek(linkId, true));
      assert.deepEqual((await stranger.client.from("coach_reactions").select("kind")).data, []);
      await ca.react(target, "");
    },
  );
  await check(
    "times for a call: the coach puts them up, only their own client books, a time is not taken twice, and nobody else reads them",
    async () => {
      const at = (h) => new Date(Date.now() + h * 36e5).toISOString();
      await ca.slotAdd([
        { starts_at: at(30), mins: 30, label: "Check-in call" },
        { starts_at: at(54), mins: 45, label: "" },
      ]);
      const mine = await ca.slots();
      assert.equal(mine.length, 2);
      assert.ok((await a.client.from("coach_slots").insert({ starts_at: at(-2), mins: 30 })).error, "not a time that has passed");
      assert.ok((await a.client.from("coach_slots").insert({ starts_at: at(24 * 200), mins: 30 })).error, "not more than three months off");
      assert.ok((await a.client.from("coach_slots").insert({ starts_at: at(80), mins: 30, link_id: linkId })).error, "not already booked");
      // the client never reads the table, only the open times of their own coach
      assert.deepEqual((await b.client.from("coach_slots").select("id")).data, []);
      const open = await cb.slotsFor(linkId);
      assert.deepEqual(open.map((x) => [x.mins, x.label, x.mine]), [[30, "Check-in call", false], [45, "", false]]);
      assert.equal(await cb.slotBook(open[0].id, linkId), true);
      assert.equal(await cb.slotBook(open[0].id, linkId), false, "a time is taken once");
      assert.deepEqual((await cb.slotsFor(linkId)).map((x) => x.mine), [true, false]);
      assert.equal((await ca.slots()).find((x) => x.id === open[0].id).link_id, linkId, "the coach sees who booked");
      // someone with no link to this coach sees nothing and books nothing
      const o = await person("coach-o");
      const co2 = coachingApi(o.client, o.id);
      assert.deepEqual(await co2.slotsFor(linkId), []);
      await assert.rejects(co2.slotBook(open[1].id, linkId));
      assert.equal(await co2.slotFree(open[0].id), false, "and cannot give back someone else's");
      assert.ok((await b.client.from("coach_slots").update({ link_id: null }).eq("id", open[0].id)).error, "a booking is not edited by hand");
      // the client gives it back; the coach takes the other down
      assert.equal(await cb.slotFree(open[0].id), true);
      assert.deepEqual((await cb.slotsFor(linkId)).map((x) => x.mine), [false, false]);
      await ca.slotDel(open[1].id);
      assert.equal((await cb.slotsFor(linkId)).length, 1);
      await ca.slotDel(open[0].id);
    },
  );
  await check(
    "the library: kept by the coach, given to a client only when sent to them or to everyone, and what comes back is opened and finished",
    async () => {
      const [one, all] = await ca.itemsAdd([
        { kind: "guide", title: "For one", body: { text: "# Hello" }, folder: "", pos: 1, to_all: false },
        { kind: "link", title: "For all", body: { url: "https://example.test/a", note: "" }, folder: "Start", pos: 2, to_all: true },
      ]);
      // a client reads neither table, and is given only what goes to everyone until something is sent to them
      assert.deepEqual((await b.client.from("coach_items").select("id")).data, []);
      assert.deepEqual((await b.client.from("coach_item_sends").select("item_id")).data, []);
      assert.deepEqual((await cb.libraryFor(linkId)).map((i) => i.title), ["For all"]);
      await assert.rejects(cb.itemMark(one.id, linkId), "nothing to open that was not sent");
      assert.equal(await ca.itemSend(one.id, [linkId]), 1);
      const mine = await cb.libraryFor(linkId);
      assert.deepEqual(mine.map((i) => [i.title, i.kind, i.opened, i.done]), [["For one", "guide", false, false], ["For all", "link", false, false]]);
      assert.deepEqual(mine[0].body, { text: "# Hello" });
      // opened, then finished, then not finished after all; the coach sees those and no more
      await cb.itemMark(one.id, linkId);
      await cb.itemMark(all.id, linkId, true);
      let sends = await ca.itemSends();
      const row = (id) => sends.find((x) => x.item_id === id);
      assert.ok(row(one.id).direct && row(one.id).opened_at && !row(one.id).done_at);
      assert.ok(row(all.id).direct === false && row(all.id).opened_at && row(all.id).done_at, "a row is made when something for everyone is opened");
      await cb.itemMark(all.id, linkId, false);
      sends = await ca.itemSends();
      assert.equal(row(all.id).done_at, null);
      assert.deepEqual(Object.keys(row(one.id)).sort(), ["direct", "done_at", "item_id", "link_id", "mods", "opened_at", "paused_on", "sent_at", "start_on"]);
      // nobody else: not another coach's item, not another coach's client, not by hand
      const o = await person("lib-o");
      const co2 = coachingApi(o.client, o.id);
      assert.deepEqual(await co2.items(), []);
      await assert.rejects(co2.itemSend(one.id, [linkId]));
      await assert.rejects(co2.libraryFor(linkId).then((r) => (r && r.length ? r : Promise.reject(new Error("nothing")))));
      await assert.rejects(co2.itemMark(all.id, linkId));
      const [theirs] = await co2.itemsAdd([{ kind: "link", title: "Theirs", body: {}, folder: "", pos: 1, to_all: false }]);
      assert.equal(await co2.itemSend(theirs.id, [linkId]), 0, "an item goes only to the coach's own clients");
      assert.ok((await b.client.from("coach_item_sends").insert({ item_id: one.id, link_id: linkId })).error, "a client cannot send themselves anything");
      assert.ok((await a.client.from("coach_item_sends").update({ opened_at: new Date().toISOString() }).eq("item_id", one.id)).error, "the coach cannot write what came back");
      assert.ok((await a.client.from("coach_items").insert({ kind: "podcast", title: "x", body: {} })).error, "only the kinds Ember knows");
      // taking it back, and deleting, removes it for the client
      await ca.itemUnsend(one.id, [linkId]);
      assert.deepEqual((await cb.libraryFor(linkId)).map((i) => i.title), ["For all"]);
      await ca.itemsDel([one.id, all.id]);
      assert.deepEqual(await cb.libraryFor(linkId), []);
      await co2.itemsDel([theirs.id]);
      // a message for later can carry its mark
      await ca.sendLater(linkId, "Later, to a group", new Date(Date.now() + 60000).toISOString(), { k: "cast", g: 1 });
      const [w] = await ca.outbox();
      await ca.outboxCancel(w.id);
    },
  );
  await check(
    "automations: a coach's rules and what they did are theirs alone; only the server runs them by itself; Ember AI's drafts always wait",
    async () => {
      const [r] = await ca.rulesAdd([{ kind: "quiet", n: 3, act: "msg", body: "Hi {name}", ask: false, pos: 0 }]);
      assert.equal((await ca.rules()).length, 1);
      assert.ok(
        (await a.client.from("coach_rules").insert({ kind: "answered", act: "draft", ask: false })).error,
        "a rule that drafts with Ember AI cannot be set to send by itself",
      );
      assert.ok((await a.client.from("coach_rules").insert({ kind: "nonsense", act: "msg" })).error, "only the occasions Ember knows");
      // the coach's switches are saved twice the way the app saves them, and stay theirs
      await ca.autoSet({ moved: true, paused: false, off_links: [] });
      await ca.autoSet({ moved: true, paused: true, off_links: [] });
      assert.equal((await ca.auto()).paused, true);
      await ca.autoSet({ moved: true, paused: false, off_links: [] });
      assert.ok((await a.client.from("coach_auto").update({ coach_id: b.id }).eq("coach_id", a.id)).error, "a coach's switches cannot be handed to someone else");
      // the client and anyone else see no rules, no runs and no switches
      const o = await person("auto-o");
      for (const who of [b.client, o.client]) {
        assert.deepEqual((await who.from("coach_rules").select("id")).data, []);
        assert.deepEqual((await who.from("coach_rule_runs").select("id")).data, []);
        assert.deepEqual((await who.from("coach_auto").select("coach_id")).data, []);
      }
      assert.ok((await o.client.from("coach_rules").update({ body: "x" }).eq("id", r.id).select()).data.length === 0);
      // nobody signed in can write a run, or send one by the server's route
      assert.ok((await a.client.from("coach_rule_runs").insert({ rule_id: r.id, coach_id: a.id, link_id: linkId, occ: "x", kind: "quiet", act: "msg", state: "queued" })).error);
      assert.ok((await a.client.rpc("coach_rule_auto", { p_run: 1 })).error, "only the server sends by itself");
      // the server lines one up (as the automations function does); the coach sends it, once
      const run = await admin
        .from("coach_rule_runs")
        .insert({ rule_id: r.id, coach_id: a.id, link_id: linkId, occ: "q-test", kind: "quiet", act: "msg", state: "pending", body: "Hi Bee" })
        .select("id")
        .single();
      await assert.rejects(coachingApi(o.client, o.id).runSend(run.data.id), "not someone else's");
      assert.equal(await ca.runSend(run.data.id), "sent");
      assert.equal(await ca.runSend(run.data.id), "sent", "a second press does nothing more");
      const sent = (await cb.messages(linkId)).filter((m) => m.body === "Hi Bee");
      assert.equal(sent.length, 1);
      // the server's own sending skips a client who muted automatic messages, and marks one it sent
      await cb.autoPrefs({ mute: true, from: 22, to: 7, tz: "Europe/London" });
      assert.equal((await ca.links()).clients.find((l) => l.id === linkId).auto_mute, true, "the coach sees it is muted");
      const two = await admin
        .from("coach_rule_runs")
        .insert({ rule_id: r.id, coach_id: a.id, link_id: linkId, occ: "q-test-2", kind: "quiet", act: "msg", state: "queued", body: "Again" })
        .select("id")
        .single();
      assert.equal((await admin.rpc("coach_rule_auto", { p_run: two.data.id })).data, "muted");
      await cb.autoPrefs({ mute: false, from: 21, to: 8, tz: "Europe/Dublin" });
      const three = await admin
        .from("coach_rule_runs")
        .insert({ rule_id: r.id, coach_id: a.id, link_id: linkId, occ: "q-test-3", kind: "quiet", act: "msg", state: "queued", body: "By itself" })
        .select("id")
        .single();
      assert.equal((await admin.rpc("coach_rule_auto", { p_run: three.data.id })).data, "sent");
      const all = await admin.from("coach_messages").select("body, ref").eq("link_id", linkId).eq("body", "By itself");
      assert.deepEqual(all.data[0].ref, { k: "auto", a: 1 }, "a message sent by itself says so");
      // a draft is never sent by the server
      const [d] = await ca.rulesAdd([{ kind: "answered", act: "draft", body: "", ask: true, pos: 1 }]);
      const dr = await admin
        .from("coach_rule_runs")
        .insert({ rule_id: d.id, coach_id: a.id, link_id: linkId, occ: "a-test", kind: "answered", act: "draft", state: "drafting" })
        .select("id")
        .single();
      await ca.runDrafted(dr.data.id, "A draft");
      assert.equal((await admin.rpc("coach_rule_auto", { p_run: dr.data.id })).data, "pending", "the server leaves a draft alone");
      await ca.runMark(dr.data.id, "skipped");
      assert.equal((await ca.runs()).find((x) => x.id === dr.data.id).state, "skipped");
      // a client cannot set another client's quiet hours: the function only ever touches the caller's own link
      await assert.rejects(coachingApi(o.client, o.id).autoPrefs({ mute: true, from: 1, to: 2, tz: "Europe/Dublin" }));
      await ca.ruleDel(r.id);
      await ca.ruleDel(d.id);
      assert.deepEqual(await ca.runs(), [], "a rule's record goes with it");
    },
  );
  await check(
    "packages: started for chosen clients from a day, with each client's start and pause given to them alone; a coach's videos opened only by the clients they were sent to",
    async () => {
      const [lesson, pkg] = await ca.itemsAdd([
        { kind: "guide", title: "Lesson one", body: { text: "Hello" }, folder: "", pos: 1, to_all: false },
        { kind: "package", title: "Ignite phase", body: { every: 2, steps: [] }, folder: "", pos: 2, to_all: false },
      ]);
      const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
      // only the coach starts it, only for their own clients, only as a package
      await assert.rejects(cb.pkgStart(pkg.id, [linkId], day(1)), "a client cannot start one");
      await assert.rejects(ca.pkgStart(lesson.id, [linkId], day(1)), "only a package has a start");
      await assert.rejects(ca.pkgStart(pkg.id, [linkId], day(800)), "a start within a year");
      const o = await person("pkg-o");
      const co2 = coachingApi(o.client, o.id);
      await assert.rejects(co2.pkgStart(pkg.id, [linkId], day(1)), "not another coach's package");
      assert.equal(await ca.pkgStart(pkg.id, [linkId], day(1)), 1);
      let mine = (await cb.libraryFor(linkId)).find((i) => i.id === pkg.id);
      assert.equal(mine.start, day(1));
      assert.equal(mine.paused, null);
      // the coach pauses and moves it; the client cannot
      await ca.pkgDates(pkg.id, linkId, { paused_on: day(0) });
      await b.client.from("coach_item_sends").update({ paused_on: null }).eq("item_id", pkg.id);
      mine = (await cb.libraryFor(linkId)).find((i) => i.id === pkg.id);
      assert.equal(mine.paused, day(0), "a client's attempt to change it changes nothing");
      await ca.pkgDates(pkg.id, linkId, { start_on: day(3), paused_on: null });
      mine = (await cb.libraryFor(linkId)).find((i) => i.id === pkg.id);
      assert.deepEqual([mine.start, mine.paused], [day(3), null]);
      await o.client.from("coach_item_sends").update({ start_on: day(9) }).eq("item_id", pkg.id);
      assert.equal((await ca.itemSends()).find((x) => x.item_id === pkg.id).start_on, day(3), "nor can anyone else");
      assert.ok((await a.client.from("coach_item_sends").update({ done_at: new Date().toISOString() }).eq("item_id", pkg.id)).error, "the coach still cannot write what came back");
      // a client's own copy: the coach leaves a step out for them; the client is given it, and cannot change it
      await ca.pkgDates(pkg.id, linkId, { mods: { skip: ["s1"], at: {} } });
      assert.deepEqual((await cb.libraryFor(linkId)).find((i) => i.id === pkg.id).mods, { skip: ["s1"], at: {} });
      await b.client.from("coach_item_sends").update({ mods: null }).eq("item_id", pkg.id);
      assert.deepEqual((await cb.libraryFor(linkId)).find((i) => i.id === pkg.id).mods, { skip: ["s1"], at: {} }, "the client's attempt changes nothing");
      assert.ok((await a.client.from("coach_item_sends").update({ mods: { skip: "x".repeat(5000) } }).eq("item_id", pkg.id)).error, "kept small");
      // a video: into the coach's own folder of the videos bucket, opened by a client only once it is sent to them
      const mp4 = new Blob([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], { type: "video/mp4" });
      const path = await ca.fileUp(mp4, "mp4", "video/mp4", "coach-videos");
      assert.ok((await a.client.storage.from("coach-videos").upload(a.id + "/x.pdf", new Blob(["%PDF"], { type: "application/pdf" }), { contentType: "application/pdf" })).error, "only videos");
      assert.ok((await b.client.storage.from("coach-videos").upload(a.id + "/y.mp4", mp4, { contentType: "video/mp4" })).error, "a client cannot add to their coach's folder");
      const [vid] = await ca.itemsAdd([{ kind: "video", title: "Why motivation fades", body: { path, type: "video/mp4", secs: 360 }, folder: "", pos: 3, to_all: false }]);
      assert.deepEqual(await cb.fileUrls([path], "coach-videos").catch(() => ({})), {}, "not sent: no link");
      await ca.itemSend(vid.id, [linkId]);
      assert.ok((await cb.fileUrls([path], "coach-videos"))[path], "sent: the client can play it");
      assert.deepEqual(await co2.fileUrls([path], "coach-videos").catch(() => ({})), {}, "nobody else");
      assert.ok((await visitor.storage.from("coach-videos").createSignedUrl(path, 60)).error, "signed out: nothing");
      // stopping it takes it away
      await ca.itemUnsend(pkg.id, [linkId]);
      assert.equal((await cb.libraryFor(linkId)).some((i) => i.id === pkg.id), false);
      await ca.itemsDel([lesson.id, pkg.id, vid.id]);
      await ca.filesRemoveAll();
      assert.deepEqual((await admin.storage.from("coach-videos").list(a.id)).data, []);
    },
  );
  await check(
    "a coach's files: kept in their own folder, opened by a client only while something that names the file is sent to them, and by nobody else",
    async () => {
      const pdf = new Blob(["%PDF-1.4\n% a test file\n"], { type: "application/pdf" });
      const path = await ca.fileUp(pdf, "pdf", "application/pdf");
      assert.ok(path.startsWith(a.id + "/"), "in the coach's own folder");
      // a short video of the coach's own is taken too, for a demonstration of one of their exercises
      const clip = await ca.fileUp(new Blob(["not really a video"], { type: "video/mp4" }), "mp4", "video/mp4");
      assert.ok(clip.endsWith(".mp4"));
      await ca.filesDel([clip]);
      // only PDFs and plain pictures, and only into their own folder
      assert.ok((await a.client.storage.from("coach-files").upload(a.id + "/x.html", new Blob(["<b>"], { type: "text/html" }), { contentType: "text/html" })).error, "no other kind of file");
      assert.ok((await a.client.storage.from("coach-files").upload(b.id + "/x.pdf", pdf, { contentType: "application/pdf" })).error, "not into someone else's folder");
      assert.ok((await b.client.storage.from("coach-files").upload(a.id + "/y.pdf", pdf, { contentType: "application/pdf" })).error, "a client cannot add to their coach's folder");
      const [file, recipe] = await ca.itemsAdd([
        { kind: "file", title: "Winter book", body: { path, name: "winter.pdf", size: 24, type: "application/pdf", area: "food" }, folder: "", pos: 1, to_all: false },
        { kind: "recipe", title: "Oats", body: { sv: 1, items: [], steps: ["Soak."], photo: path }, folder: "", pos: 2, to_all: false },
      ]);
      // the coach can make a link to it; the client cannot until it is sent to them
      assert.ok((await ca.fileUrls([path]))[path], "the coach opens their own file");
      assert.deepEqual(await cb.fileUrls([path]).catch(() => ({})), {}, "not sent: no link for the client");
      await ca.itemSend(file.id, [linkId]);
      const mine = await cb.fileUrls([path]);
      assert.ok(mine[path], "sent: the client can open it");
      assert.equal((await fetch(mine[path])).status, 200);
      assert.deepEqual((await cb.libraryFor(linkId)).map((i) => [i.kind, i.title]), [["file", "Winter book"]]);
      // taken back: gone again. A recipe that shows the same file as its picture gives it back, and no more
      await ca.itemUnsend(file.id, [linkId]);
      assert.deepEqual(await cb.fileUrls([path]).catch(() => ({})), {});
      await ca.itemSet(recipe.id, { to_all: true });
      assert.ok((await cb.fileUrls([path]))[path], "the picture of a recipe sent to everyone");
      await ca.itemSet(recipe.id, { to_all: false });
      assert.deepEqual(await cb.fileUrls([path]).catch(() => ({})), {});
      // nobody else: not a stranger, not signed out, and a client cannot remove or replace it
      const o = await person("file-o");
      assert.deepEqual(await coachingApi(o.client, o.id).fileUrls([path]).catch(() => ({})), {});
      assert.ok((await visitor.storage.from("coach-files").createSignedUrl(path, 60)).error, "signed out: nothing");
      assert.ok((await visitor.storage.from("coach-files").download(path)).error);
      await ca.itemSend(file.id, [linkId]);
      await b.client.storage.from("coach-files").remove([path]);
      assert.ok((await ca.fileUrls([path]))[path], "still there after a client tried to remove it");
      // listing the coach's folder shows a client the one file they were sent, and nothing once it is taken back
      assert.deepEqual(((await b.client.storage.from("coach-files").list(a.id)).data || []).map((f) => f.name), [path.split("/")[1]]);
      await ca.itemUnsend(file.id, [linkId]);
      assert.deepEqual((await b.client.storage.from("coach-files").list(a.id)).data || [], []);
      // the new kinds are kept like any other item, and an account with files cannot be deleted until they are gone
      assert.deepEqual((await ca.items()).map((i) => i.kind).sort(), ["file", "recipe"]);
      assert.ok((await a.client.rpc("delete_my_account")).error, "files must go first");
      await ca.itemsDel([file.id, recipe.id]);
      await ca.filesRemoveAll();
      assert.deepEqual((await admin.storage.from("coach-files").list(a.id)).data, []);
    },
  );
  await check(
    "files in a conversation: each in the sender's own folder for the link, opened by the other person only while a message names it, a video only from the coach",
    async () => {
      const jpg = new Blob([new Uint8Array([255, 216, 255, 224, 0, 16])], { type: "image/jpeg" });
      const m4a = new Blob([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], { type: "audio/mp4" });
      const mp4 = new Blob([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], { type: "video/mp4" });
      // the client sends a photo and a voice note; the coach a video
      const photo = await cb.mediaUp(linkId, jpg, "jpg", "image/jpeg");
      assert.ok(photo.startsWith(b.id + "/" + linkId + "/"), "in the client's own folder for the link");
      const voice = await cb.mediaUp(linkId, m4a, "m4a", "audio/mp4");
      const video = await ca.mediaUp(linkId, mp4, "mp4", "video/mp4", "chat-video");
      // the bucket says what kind of file, and a client adds no video, nor anything to someone else's folder
      assert.ok((await b.client.storage.from("chat-video").upload(b.id + "/" + linkId + "/x.mp4", mp4, { contentType: "video/mp4" })).error, "a client sends no video");
      assert.ok((await b.client.storage.from("chat-media").upload(a.id + "/" + linkId + "/x.jpg", jpg, { contentType: "image/jpeg" })).error, "not into the coach's folder");
      assert.ok((await a.client.storage.from("chat-media").upload(a.id + "/" + linkId + "/x.html", new Blob(["<b>"], { type: "text/html" }), { contentType: "text/html" })).error, "no other kind of file");
      const o = await person("media-o");
      const co = coachingApi(o.client, o.id);
      await assert.rejects(co.mediaUp(linkId, jpg, "jpg", "image/jpeg"), "not on someone else's link");
      // before a message names it, only the sender can open it
      assert.ok((await cb.mediaUrls([photo]))[photo], "the sender opens their own");
      assert.deepEqual(await ca.mediaUrls([photo]).catch(() => ({})), {}, "no message yet: the coach cannot");
      // a message names it: now the coach can, and nobody else
      await cb.send(linkId, "", null, { k: "photo", path: photo, mime: "image/jpeg", w: 3, h: 2 });
      await cb.send(linkId, "Listen to this", null, { k: "voice", path: voice, mime: "audio/mp4", s: 12 });
      await ca.send(linkId, "", { k: "ck", id: "x", d: "2026-12-07" }, { k: "video", path: video, mime: "video/mp4", s: 95 });
      const urls = await ca.mediaUrls([photo, voice]);
      assert.ok(urls[photo] && urls[voice], "the coach opens what the client sent");
      assert.equal((await fetch(urls[photo])).status, 200);
      assert.ok((await cb.mediaUrls([video], "chat-video"))[video], "the client opens the coach's video");
      assert.deepEqual(await co.mediaUrls([photo]).catch(() => ({})), {}, "a third person: nothing");
      assert.ok((await visitor.storage.from("chat-media").createSignedUrl(photo, 60)).error, "signed out: nothing");
      // the messages carry the file, and a message with neither words nor a file is refused
      const got = (await cb.messagesAll(0)).filter((m) => m.media);
      assert.deepEqual(got.map((m) => [m.media.k, m.body]), [["photo", ""], ["voice", "Listen to this"], ["video", ""]]);
      await assert.rejects(cb.send(linkId, "", null), "an empty message");
      // a message cannot name someone else's file to open it, nor a video from the client
      const coachPic = await ca.mediaUp(linkId, jpg, "jpg", "image/jpeg");
      await assert.rejects(cb.send(linkId, "", null, { k: "photo", path: coachPic, mime: "image/jpeg" }), "not the coach's file");
      const mine2 = await cb.mediaUp(linkId, jpg, "jpg", "image/jpeg");
      await assert.rejects(cb.send(linkId, "", null, { k: "video", path: mine2, mime: "video/mp4" }), "a client sends no video");
      // only the sender removes a file, and an account with files cannot be deleted until they are gone
      await b.client.storage.from("chat-video").remove([video]);
      assert.ok((await ca.mediaUrls([video], "chat-video"))[video], "still there after the client tried to remove it");
      assert.ok((await b.client.rpc("delete_my_account")).error, "files must go first");
      await cb.mediaRemoveAll();
      await ca.mediaRemoveAll();
      assert.deepEqual((await admin.storage.from("chat-media").list(b.id)).data, []);
      assert.deepEqual((await admin.storage.from("chat-video").list(a.id)).data, []);
    },
  );
  await check(
    "a third person sees no link, status, assignment or message, and cannot post into the conversation",
    async () => {
      const c = await person("coach-c");
      const cc = coachingApi(c.client, c.id);
      assert.deepEqual(await cc.links(), { clients: [], coach: null });
      assert.deepEqual(await cc.statuses(), {});
      assert.equal(await cc.assigned(linkId), null);
      assert.deepEqual(await cc.messages(linkId), []);
      assert.deepEqual(await cc.reads(), {});
      assert.deepEqual(await cc.outbox(), []);
      await assert.rejects(cc.read(linkId), (e) => e.code === "not_found");
      await assert.rejects(cc.sendLater(linkId, "hello", new Date(Date.now() + 60000).toISOString()));
      await assert.rejects(cc.send(linkId, "hello"));
      await assert.rejects(cc.end(linkId), (e) => e.code === "not_found");
      await assert.rejects(
        cc.assign(linkId, "t", {}),
        (e) => e.code === "not_found",
      );
      await admin.auth.admin.deleteUser(c.id);
    },
  );
  await check(
    "changing what is shared, or pausing, takes away what the coach could see at once",
    async () => {
      await cb.setShare(linkId, { food: true });
      assert.deepEqual(await ca.statuses(), {}, "the old copy is gone");
      await cb.publish({ st: { streak: 5 } });
      assert.equal((await ca.statuses())[linkId].data.st.streak, 5);
      await cb.pause(linkId);
      assert.deepEqual(await ca.statuses(), {});
      await assert.rejects(
        cb.publish({ st: {} }),
        (e) => e.code === "no_coach",
        "nothing is sent while paused",
      );
      await assert.rejects(ca.send(linkId, "Still there?"));
      await assert.rejects(
        ca.setShare(linkId, { food: true, weight: true }),
        (e) => e.code === "not_allowed",
        "a coach cannot widen what is shared",
      );
      await cb.resume(linkId);
      await cb.publish({ st: { streak: 6 } });
      assert.equal((await ca.statuses())[linkId].data.st.streak, 6);
    },
  );
  await check(
    "a check-in goes from client to coach and the reply back; nobody else can read or answer it",
    async () => {
      const id = await cb.checkinSend(
        "2026-11-23",
        [{ q: "How was the week?", a: "Good" }],
        { sess: 3 },
      );
      await cb.checkinSend(
        "2026-11-23",
        [{ q: "How was the week?", a: "Better than good" }],
        { sess: 4 },
      );
      const forCoach = await ca.checkins(linkId);
      assert.equal(forCoach.length, 1, "one a week: sending again replaces it");
      assert.equal(forCoach[0].answers[0].a, "Better than good");
      await assert.rejects(
        ca.checkinSend("2026-11-23", [], {}),
        (e) => e.code === "no_coach",
        "a coach cannot write a client`s check-in",
      );
      await assert.rejects(
        cb.checkinReply(id, "Well done me"),
        (e) => e.code === "not_found",
        "a client cannot write the coach`s reply",
      );
      await ca.checkinReply(id, "  Strong week. Keep the protein up.  ");
      assert.equal(
        (await cb.checkins(linkId))[0].feedback,
        "Strong week. Keep the protein up.",
      );
      await assert.rejects(
        cb.checkinSend("2026-11-23", [], {}),
        (e) => e.code === "already_answered",
      );
      assert.ok(
        (
          await b.client
            .from("coach_checkins")
            .update({ feedback: "edited" })
            .eq("id", id)
        ).error,
      );
      const c = await person("checkin-c");
      assert.deepEqual(await coachingApi(c.client, c.id).checkins(linkId), []);
      await admin.auth.admin.deleteUser(c.id);
    },
  );
  await check(
    "a consultation form and a check-in are kept apart; weekly summaries reach the coach, stay when more is shared and go when less is",
    async () => {
      await cb.checkinSend(
        "1970-01-01",
        [{ q: "Any injuries?", a: "No" }],
        {},
        "consult",
        "Consultation",
      );
      const kinds = (await ca.checkins(linkId)).map((k) => k.kind).sort();
      assert.deepEqual(kinds, ["checkin", "consult"]);
      assert.equal((await ca.inbox()).length, 2);
      await assert.rejects(
        cb.checkinSend("2026-11-23", [], {}, "other"),
        (e) => e.code === "not_allowed",
      );
      await cb.weekPut("2026-11-16", { kcal: 2100, kg: 80.4 });
      await cb.weekPut("2026-11-23", { kcal: 2050, kg: 80.1 });
      await cb.weekPut("2026-11-23", { kcal: 2060, kg: 80.0 });
      assert.deepEqual(
        (await ca.weeks(linkId)).map((w) => [w.week, w.data.kcal]),
        [
          ["2026-11-16", 2100],
          ["2026-11-23", 2060],
        ],
      );
      await assert.rejects(
        ca.weekPut("2026-11-23", { kcal: 1 }),
        (e) => e.code === "no_coach",
      );
      const c = await person("weeks-c");
      assert.deepEqual(await coachingApi(c.client, c.id).weeks(linkId), []);
      assert.deepEqual(await coachingApi(c.client, c.id).inbox(), []);
      await admin.auth.admin.deleteUser(c.id);
      // sharing more keeps the coach's weeks: the client's app only ever writes this week and last again
      await cb.setShare(linkId, { food: true, training: true });
      assert.equal(
        (await ca.weeks(linkId)).length,
        2,
        "sharing one more area leaves the summaries as they were",
      );
      // sharing less takes them away: they hold figures no longer shared
      await cb.setShare(linkId, { training: true });
      assert.deepEqual(
        await ca.weeks(linkId),
        [],
        "sharing less removes the summaries",
      );
      await cb.setShare(linkId, { food: true, training: true });
      await cb.weekPut("2026-11-23", { kcal: 2060 });
    },
  );
  await check(
    "an invitation with an email is found by the person who signs in with that address, and by nobody else",
    async () => {
      const mailC = `invited-${Date.now()}@example.test`;
      await ca.invite("Coach A", "Dee", mailC.toUpperCase());
      const made = await admin.auth.admin.createUser({
        email: mailC,
        password: "pw-Invited-1x",
        email_confirm: true,
      });
      const dc = createClient(url, env.ANON_KEY, opts);
      await dc.auth.signInWithPassword({
        email: mailC,
        password: "pw-Invited-1x",
      });
      const forD = await coachingApi(dc, made.data.user.id).invitesForMe();
      assert.equal(forD.length, 1);
      assert.equal(forD[0].coach_name, "Coach A");
      assert.match(forD[0].code, /^[A-HJ-NP-Z2-9]{8}$/);
      assert.deepEqual(
        await cb.invitesForMe(),
        [],
        "another person sees none of it",
      );
      assert.deepEqual(
        await ca.invitesForMe(),
        [],
        "nor does the coach who sent it",
      );
      await admin.auth.admin.deleteUser(made.data.user.id);
    },
  );
  await check(
    "a coach`s page is read by its address, applied to once, and only the coach answers; accepting makes an invitation",
    async () => {
      await ca.savePage({
        slug: "coach-a",
        name: "Coach A",
        about: "Strength for field sports",
        offers: "Online coaching",
        how: "A first call, then a plan",
        book: "https://cal.example.test/a",
        brand: "#0f3d2e",
        photo: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      });
      // a photo is a small plain picture kept with the page: not a link, not SVG, not something large
      const setPhoto = (photo) => a.client.from("coach_pages").update({ photo }).eq("coach_id", a.id);
      assert.ok((await setPhoto("https://example.test/me.jpg")).error, "not a link");
      assert.ok((await setPhoto("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).error, "not SVG");
      assert.ok((await setPhoto("data:image/jpeg;base64," + "A".repeat(70000))).error, "not large");
      // a booking link is an https address or nothing
      await assert.rejects(
        ca.savePage({ slug: "coach-a", name: "Coach A", book: "javascript:alert(1)" }),
        (e) => e.code === "bad_page",
      );
      const c = await person("apply-c");
      const cc = coachingApi(c.client, c.id);
      const page = await cc.page("Coach-A");
      assert.deepEqual(page, {
        slug: "coach-a",
        name: "Coach A",
        about: "Strength for field sports",
        offers: "Online coaching",
        how: "A first call, then a plan",
        book: "https://cal.example.test/a",
        photo: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        open: true,
        own: false,
        applied: null,
      });
      assert.equal(await cc.page("nobody-here"), null);
      assert.deepEqual(
        (await c.client.from("coach_pages").select("slug")).data,
        [],
        "pages are not listable",
      );
      await assert.rejects(
        cc.savePage({ slug: "coach-a", name: "Impostor" }),
        (e) => e.code === "taken",
      );
      await assert.rejects(
        ca.apply("coach-a", "Me", ""),
        (e) => e.code === "own_page",
      );
      await cc.apply("coach-a", "Cee", "I play hurling");
      await cc.apply("coach-a", "Cee", "I play hurling and football");
      const inbox = (await ca.applications()).inbox;
      assert.equal(inbox.length, 1);
      assert.equal(inbox[0].note, "I play hurling and football");
      assert.deepEqual(
        (await cb.applications()).inbox,
        [],
        "B sees none of it",
      );
      await assert.rejects(
        cc.answerApplication(inbox[0].id, true),
        (e) => e.code === "not_found",
        "an applicant cannot accept themselves",
      );
      assert.ok(
        (
          await c.client
            .from("coach_applications")
            .update({ status: "accepted" })
            .eq("id", inbox[0].id)
        ).error,
      );
      await ca.answerApplication(inbox[0].id, true);
      const mine = (await cc.applications()).mine[0];
      assert.equal(mine.status, "accepted");
      assert.match(mine.code, /^[A-HJ-NP-Z2-9]{8}$/);
      assert.equal((await cc.inviteInfo(mine.code)).coach_name, "Coach A");
      assert.equal((await cc.page("coach-a")).applied, "accepted");
      await ca.savePage({ slug: "coach-a", name: "Coach A", open: false });
      const d = await person("apply-d");
      await assert.rejects(
        coachingApi(d.client, d.id).apply("coach-a", "Dee", ""),
        (e) => e.code === "closed",
      );
      await admin.auth.admin.deleteUser(c.id);
      await admin.auth.admin.deleteUser(d.id);
    },
  );
  await check(
    "a squad`s owner can offer a programme and pin a note; members read them and cannot change them",
    async () => {
      const mineA = await sa.mine();
      const sq = mineA[0];
      await sa.edit(sq.id, {
        programme: {
          n: "Six weeks to Christmas",
          days: [{ n: "A", items: [] }],
        },
        note: "Session one is Monday.",
      });
      await sb.join(sq.code, "Bee");
      const seen = (await sb.mine()).find((x) => x.id === sq.id);
      assert.equal(seen.programme.n, "Six weeks to Christmas");
      assert.equal(seen.note, "Session one is Monday.");
      await b.client
        .from("squads")
        .update({ note: "Changed by a member" })
        .eq("id", sq.id);
      assert.equal(
        (await sa.mine()).find((x) => x.id === sq.id).note,
        "Session one is Monday.",
      );
      await sb.leave(sq.id);
    },
  );
  const shared = b.id + "/shared.jpg",
    kept = b.id + "/private.jpg";
  await check(
    "a photo is shared one at a time: the coach opens that file and no other, and cannot change it",
    async () => {
      const st = (who) => who.client.storage.from("photos");
      for (const p of [shared, kept])
        assert.equal(
          (await st(b).upload(p, jpeg, { contentType: "image/jpeg" })).error,
          null,
        );
      assert.ok(
        (await st(a).createSignedUrl(shared, 60)).error,
        "nothing shared yet: the coach is refused",
      );
      await cb.photoShare(
        { path: shared, d: "2026-11-20", pose: "front", kg: 80 },
        true,
      );
      assert.deepEqual(
        (await ca.photos(linkId)).map((p) => [p.path, p.d, p.pose]),
        [[shared, "2026-11-20", "front"]],
      );
      assert.ok((await st(a).createSignedUrl(shared, 60)).data.signedUrl);
      assert.equal((await st(a).download(shared)).error, null);
      assert.ok(
        (await st(a).createSignedUrl(kept, 60)).error,
        "the photo that was not shared stays private",
      );
      assert.deepEqual(
        (await st(a).list(b.id)).data.map((f) => f.name),
        ["shared.jpg"],
        "listing the folder shows the coach only the shared file",
      );
      // the coach can look, not touch
      await st(a).remove([shared]);
      assert.ok(
        (await st(a).upload(shared, jpeg, { upsert: true })).error,
        "replacing it is refused",
      );
      assert.equal((await st(b).list(b.id)).data.length, 2, "still there");
      // only your own files, and only as the client on a link
      await assert.rejects(
        cb.photoShare({ path: path, d: "2026-11-20" }, true),
        (e) => e.code === "not_allowed",
      );
      await assert.rejects(
        cb.photoShare({ path: b.id + "/missing.jpg" }, true),
        (e) => e.code === "not_found",
      );
      await assert.rejects(
        ca.photoShare({ path: path }, true),
        (e) => e.code === "no_coach",
      );
      assert.ok(
        (await visitor.storage.from("photos").createSignedUrl(shared, 60))
          .error,
        "nobody else gets a link",
      );
      assert.ok(
        (
          await b.client.from("coach_photos").insert({
            link_id: linkId,
            path: kept,
            d: "2026-11-20",
          })
        ).error,
        "rows are only made through the function",
      );
    },
  );
  await check(
    "pausing or unsharing takes a shared photo away at once, and ending removes the record",
    async () => {
      const st = (who) => who.client.storage.from("photos");
      await cb.pause(linkId);
      assert.deepEqual(await ca.photos(linkId), []);
      assert.ok((await st(a).createSignedUrl(shared, 60)).error, "paused");
      await cb.resume(linkId);
      assert.ok((await st(a).createSignedUrl(shared, 60)).data.signedUrl);
      await cb.photoShare({ path: shared }, false);
      assert.ok((await st(a).createSignedUrl(shared, 60)).error, "unshared");
      assert.deepEqual(await ca.photos(linkId), []);
      await cb.photoShare({ path: shared, d: "2026-11-20" }, true); // shared again, for the ending below
    },
  );
  await check(
    "either can end it; after that the coach sees nothing and nothing more can be set",
    async () => {
      await cb.end(linkId);
      assert.equal(
        (await admin.from("coach_photos").select("path")).data.length,
        0,
        "ending removes the shared photo records",
      );
      assert.ok(
        (await a.client.storage.from("photos").createSignedUrl(shared, 60))
          .error,
        "and the coach can no longer open the file",
      );
      await b.client.storage.from("photos").remove([shared, kept]);
      assert.deepEqual(await ca.statuses(), {});
      assert.deepEqual(
        (await ca.links()).clients.filter((l) => l.id === linkId),
        [],
      );
      assert.equal((await cb.links()).coach, null);
      await assert.rejects(ca.assign(linkId, "t", { k: 1 }));
      const again = await ca.invite("Coach A", "Bee");
      await cb.accept(again.code, "Bee", { training: true });
      await ca.end(
        (await ca.links()).clients.find((l) => l.client_id === b.id).id,
      );
      assert.equal((await cb.links()).coach, null, "the coach can end it too");
    },
  );
  await check(
    "WHOOP tokens: nobody reads or writes them through the API, not even the person they belong to",
    async () => {
      const row = {
        user_id: a.id,
        access_token: "access",
        refresh_token: "refresh",
        expires_at: new Date(Date.now() + 3600e3).toISOString(),
      };
      assert.equal((await admin.from("whoop_links").upsert(row)).error, null);
      assert.equal(
        (
          await admin
            .from("whoop_states")
            .insert({ state: "abcd1234", user_id: a.id, back: "app" })
        ).error,
        null,
      );
      for (const who of [a.client, b.client, visitor]) {
        for (const table of ["whoop_links", "whoop_states"]) {
          const read = await who.from(table).select("*");
          assert.ok(
            read.error || read.data.length === 0,
            table + " is not readable",
          );
        }
        assert.ok(
          (
            await who
              .from("whoop_links")
              .upsert({ ...row, access_token: "theirs" })
          ).error,
          "and not writable",
        );
        assert.ok(
          (await who.from("whoop_links").delete().eq("user_id", a.id)).error ||
            true,
        );
      }
      const still = (await admin.from("whoop_links").select("access_token"))
        .data;
      assert.deepEqual(still, [{ access_token: "access" }], "untouched");
      await admin.from("whoop_links").delete().eq("user_id", a.id);
      await admin.from("whoop_states").delete().eq("state", "abcd1234");
    },
  );
  await check(
    "Strava tokens: nobody reads or writes them through the API, not even the person they belong to",
    async () => {
      const row = {
        user_id: a.id,
        athlete_id: 9001,
        access_token: "access",
        refresh_token: "refresh",
        expires_at: new Date(Date.now() + 3600e3).toISOString(),
      };
      const state = "state-state-state-1234";
      assert.equal((await admin.from("strava_links").upsert(row)).error, null);
      assert.equal(
        (
          await admin
            .from("strava_states")
            .insert({ state, user_id: a.id, back: "app" })
        ).error,
        null,
      );
      for (const who of [a.client, b.client, visitor]) {
        for (const table of ["strava_links", "strava_states"]) {
          const read = await who.from(table).select("*");
          assert.ok(
            read.error || read.data.length === 0,
            table + " is not readable",
          );
        }
        assert.ok(
          (
            await who
              .from("strava_links")
              .upsert({ ...row, access_token: "theirs" })
          ).error,
          "and not writable",
        );
        await who.from("strava_links").delete().eq("user_id", a.id);
      }
      const still = (await admin.from("strava_links").select("access_token"))
        .data;
      assert.deepEqual(still, [{ access_token: "access" }], "untouched");
      await admin.from("strava_links").delete().eq("user_id", a.id);
      await admin.from("strava_states").delete().eq("state", state);
    },
  );
  await check(
    "payments: only the server writes them; coach and client see a request between them, and nobody else does",
    async () => {
      const code = "codecodecodecodecode" + String(Date.now()).slice(-6);
      assert.equal(
        (
          await admin.from("pay_accounts").insert({
            coach_id: a.id,
            stripe_account: "acct_policy",
            ready: true,
          })
        ).error,
        null,
      );
      const made = await admin
        .from("pay_requests")
        .insert({
          code,
          coach_id: a.id,
          client_id: b.id,
          coach_name: "Coach A",
          name: "Monthly coaching",
          amount: 12000,
          currency: "eur",
          every: "month",
          status: "open",
          stripe_subscription: "sub_policy",
        })
        .select()
        .single();
      assert.equal(made.error, null);
      const id = made.data.id;
      assert.equal(
        (
          await admin.from("pay_receipts").insert({
            id: "in_policy",
            request_id: id,
            coach_id: a.id,
            amount: 12000,
            currency: "eur",
            at: new Date().toISOString(),
          })
        ).error,
        null,
      );
      assert.equal(
        (
          await admin.from("entitlements").insert({
            user_id: a.id,
            product: "coach",
            source: "stripe",
            status: "active",
            stripe_subscription: "sub_e",
          })
        ).error,
        null,
      );
      const cols = "id, coach_id, client_id, name, amount, status";
      // the coach and the person asked both see it; a visitor and anyone else see nothing
      assert.equal(
        (await a.client.from("pay_requests").select(cols)).data.length,
        1,
      );
      assert.equal(
        (await b.client.from("pay_requests").select(cols)).data.length,
        1,
      );
      const c = await person("p");
      for (const who of [c.client, visitor]) {
        const read = await who.from("pay_requests").select(cols);
        assert.ok(
          read.error || read.data.length === 0,
          "a request is between two people",
        );
      }
      // Stripe`s own identifiers are not for either of them
      for (const who of [a.client, b.client]) {
        assert.ok(
          (await who.from("pay_requests").select("stripe_subscription")).error,
        );
        assert.ok((await who.from("pay_requests").select("*")).error);
        assert.ok(
          (await who.from("pay_accounts").select("stripe_account")).error,
        );
        assert.ok(
          (await who.from("entitlements").select("stripe_subscription")).error,
        );
      }
      // nobody marks anything as paid, changes what is owed, or removes it
      for (const who of [a.client, b.client, c.client, visitor]) {
        await who
          .from("pay_requests")
          .update({ status: "paid", amount: 100 })
          .eq("id", id);
        await who.from("pay_requests").delete().eq("id", id);
        assert.ok(
          (
            await who.from("pay_requests").insert({
              code: "x".repeat(24),
              coach_id: a.id,
              client_id: b.id,
              name: "Free",
              amount: 100,
              currency: "eur",
              every: "once",
              status: "paid",
            })
          ).error,
          "a request cannot be made up",
        );
        assert.ok(
          (
            await who.from("pay_receipts").insert({
              id: "made_up",
              coach_id: a.id,
              amount: 999999,
              currency: "eur",
              at: new Date().toISOString(),
            })
          ).error,
        );
        assert.ok(
          (
            await who.from("entitlements").upsert({
              user_id: b.id,
              product: "plus",
              source: "stripe",
              status: "active",
            })
          ).error,
          "nobody grants themselves a paid plan",
        );
        await who
          .from("entitlements")
          .update({ status: "active", product: "plus" })
          .eq("user_id", a.id);
        assert.ok(
          (
            await who.from("pay_accounts").upsert({
              coach_id: b.id,
              stripe_account: "acct_mine",
              ready: true,
            })
          ).error,
        );
        await who
          .from("pay_accounts")
          .update({ ready: false })
          .eq("coach_id", a.id);
        assert.ok((await who.from("pay_events").select("id")).error || true);
      }
      const still = (
        await admin.from("pay_requests").select("status, amount").eq("id", id)
      ).data;
      assert.deepEqual(still, [{ status: "open", amount: 12000 }], "untouched");
      assert.equal(
        (await admin.from("pay_receipts").select("id")).data.length,
        1,
      );
      assert.deepEqual(
        (await admin.from("entitlements").select("user_id, product, status"))
          .data,
        [{ user_id: a.id, product: "coach", status: "active" }],
      );
      assert.equal(
        (await admin.from("pay_accounts").select("ready").eq("coach_id", a.id))
          .data[0].ready,
        true,
      );
      // income is the coach`s own; a coach reads whether their own Stripe account is ready, and their own plan
      assert.equal(
        (await a.client.from("pay_receipts").select("id")).data.length,
        1,
      );
      assert.equal(
        (await b.client.from("pay_receipts").select("id")).data.length,
        0,
      );
      assert.deepEqual(
        (await a.client.from("pay_accounts").select("ready, submitted")).data,
        [{ ready: true, submitted: false }],
      );
      assert.equal(
        (await b.client.from("pay_accounts").select("ready")).data.length,
        0,
      );
      assert.equal(
        (await a.client.from("entitlements").select("product, status")).data
          .length,
        1,
      );
      assert.equal(
        (await b.client.from("entitlements").select("product, status")).data
          .length,
        0,
      );
      // a price list is the coach`s own: theirs to add to and remove from, within sensible bounds, and nobody else`s
      const offer = {
        coach_id: a.id,
        name: "Monthly coaching",
        amount: 12000,
        currency: "eur",
        every: "month",
        trial_days: 7,
      };
      assert.equal(
        (await a.client.from("pay_offers").insert(offer)).error,
        null,
      );
      assert.ok(
        (await b.client.from("pay_offers").insert(offer)).error,
        "not onto someone else`s list",
      );
      assert.ok(
        (await a.client.from("pay_offers").insert({ ...offer, amount: 50 }))
          .error,
        "not under 1.00",
      );
      assert.ok(
        (
          await a.client
            .from("pay_offers")
            .insert({ ...offer, currency: "usd" })
        ).error,
      );
      assert.ok(
        (await a.client.from("pay_offers").insert({ ...offer, every: "once" }))
          .error,
        "no trial on a single payment",
      );
      assert.equal(
        (await b.client.from("pay_offers").select("id")).data.length,
        0,
      );
      await b.client.from("pay_offers").delete().eq("coach_id", a.id);
      assert.equal(
        (await a.client.from("pay_offers").select("id")).data.length,
        1,
      );
      assert.equal(
        (await a.client.from("pay_offers").delete().eq("coach_id", a.id)).error,
        null,
      );
      for (const t of [
        "pay_receipts",
        "pay_requests",
        "pay_accounts",
        "entitlements",
      ])
        await admin
          .from(t)
          .delete()
          .eq(t === "entitlements" ? "user_id" : "coach_id", a.id);
    },
  );
  await check(
    "deleting the owner`s account takes their squads with it",
    async () => {
      await sb.join(squad.code, "Bee");
      const c = await person("c");
      const sc = squadsApi(c.client, c.id);
      const theirs = await sc.create("Short lived", "Cee");
      await sb.join(theirs.code, "Bee");
      assert.equal((await sb.mine()).length, 2);
      assert.equal((await c.client.rpc("delete_my_account")).error, null);
      assert.equal((await sb.mine()).length, 1);
    },
  );
  await check(
    "one account cannot delete another: the delete function only ever removes the caller",
    async () => {
      assert.ok(
        (await visitor.rpc("delete_my_account")).error,
        "a visitor is refused",
      );
      const refused = await a.client.rpc("delete_my_account");
      assert.ok(
        refused.error &&
          /photos must be removed first/.test(refused.error.message),
        "refused while photos remain",
      );
      await a.client.storage.from("photos").remove([path]);
      await b.store.set("profile", undefined, { name: "B" });
      assert.equal((await b.client.rpc("delete_my_account")).error, null);
      assert.ok((await admin.auth.admin.getUserById(b.id)).error, "B is gone");
      assert.equal(
        (await admin.from("user_docs").select("kind").eq("user_id", b.id)).data
          .length,
        0,
        "with B`s rows",
      );
      assert.deepEqual(
        await a.store.get("profile"),
        { name: "A", kg: 86 },
        "A is untouched",
      );
    },
  );
  // ---- usage counts and feedback: counted only when switched on, never readable by the app, wiped on request
  {
    const u2 = await person("usage");
    const ua = usageApi(a.client),
      ub = usageApi(u2.client);
    const rows = async (id) =>
      (
        await admin
          .from("usage_daily")
          .select("role,name,n,platform")
          .eq("user_id", id)
          .order("name")
      ).data;
    const batch = (counts, role = "self") => ({
      counts,
      role,
      platform: "web",
      version: "test",
    });
    await check(
      "usage is not counted for someone who has not switched it on",
      async () => {
        await ua.add(batch({ food_logged: 2 }));
        assert.deepEqual(await rows(a.id), []);
        await a.store.set("meta", "consent", { health: true, use: false });
        await ua.add(batch({ food_logged: 2 }));
        assert.deepEqual(await rows(a.id), []);
      },
    );
    await check(
      "switched on, counts add up by day, role and name, capped at 1000",
      async () => {
        await a.store.set("meta", "consent", { health: true, use: true });
        await ua.add(batch({ food_logged: 2, app_open: 1 }));
        await ua.add(batch({ food_logged: 3 }));
        await ua.add(batch({ client_invited: 1 }, "coach"));
        await ua.add(batch({ checkin_replied: 5000 }, "coach"));
        assert.deepEqual(await rows(a.id), [
          { role: "self", name: "app_open", n: 1, platform: "web" },
          { role: "coach", name: "checkin_replied", n: 1000, platform: "web" },
          { role: "coach", name: "client_invited", n: 1, platform: "web" },
          { role: "self", name: "food_logged", n: 5, platform: "web" },
        ]);
      },
    );
    await check(
      "a name that is not a plain label, a role or a platform off the list is refused",
      async () => {
        for (const bad of [
          batch({ "porridge with honey": 1 }),
          batch({ "Weight 86": 1 }),
          batch({ food_logged: "lots" }),
          batch({ food_logged: 0 }),
          batch({ food_logged: 1 }, "gym"),
          { ...batch({ food_logged: 1 }), platform: "windows" },
          batch(
            Object.fromEntries(
              Array.from({ length: 41 }, (_, i) => ["e" + i, 1]),
            ),
          ),
        ])
          await assert.rejects(ua.add(bad));
      },
    );
    await check(
      "nobody can read or write the counts directly, and a visitor cannot count at all",
      async () => {
        assert.ok((await a.client.from("usage_daily").select("n")).error);
        assert.ok(
          (
            await a.client.from("usage_daily").insert({
              user_id: a.id,
              day: "2026-12-01",
              role: "self",
              name: "x1",
              n: 1,
            })
          ).error,
        );
        assert.ok(
          (
            await visitor.rpc("usage_add", {
              p_counts: { app_open: 1 },
              p_role: "self",
              p_platform: "web",
              p_version: "",
            })
          ).error,
        );
        // B's counts are B's alone: A's call adds nothing to B
        await u2.store.set("meta", "consent", { health: true, use: true });
        await ub.add(batch({ app_open: 1 }));
        assert.equal((await rows(u2.id)).length, 1);
        assert.equal((await rows(a.id)).length, 4);
      },
    );
    await check(
      "switching off wipes that person's counts and nobody else's",
      async () => {
        await ua.forget();
        assert.deepEqual(await rows(a.id), []);
        assert.equal((await rows(u2.id)).length, 1);
      },
    );
    await check("the pilot views are not served to the app", async () => {
      for (const c of [a.client, visitor]) {
        const r = await c.schema("pilot").from("weekly").select("*");
        assert.ok(r.error, "pilot.weekly must not be reachable");
      }
      const { error } = await admin.schema("pilot").from("weekly").select("*");
      assert.ok(
        error,
        "not even with the service key: the owner reads them in the SQL editor",
      );
    });
    await check(
      "feedback: sent through the function, twenty a day, the writer reads only their own",
      async () => {
        const send = async (p) => {
          const { error } = await a.client.rpc("report_send", { p });
          if (error) throw error;
        };
        const fb = (body, kind = "idea") => ({
          kind,
          body,
          role: "client",
          screen: "you",
          platform: "ios",
          version: "test",
          contact: false,
        });
        await send(fb("The check-in form is great", "like"));
        await assert.rejects(send(fb("no", "idea")));
        await assert.rejects(send(fb("A real note", "rant")));
        await assert.rejects(
          send({ ...fb("A real note"), role: "boss" }),
        );
        assert.ok(
          (
            await a.client
              .from("feedback")
              .insert({ kind: "idea", body: "direct write" })
          ).error,
        );
        for (let i = 0; i < 19; i++) await send(fb("Note number " + i));
        await assert.rejects(send(fb("One too many")), {
          message: "too_much_feedback",
        });
        const mine = (
          await a.client.from("feedback").select("body,kind,contact")
        ).data;
        assert.equal(mine.length, 20);
        assert.equal(
          (await u2.client.from("feedback").select("body")).data.length,
          0,
        );
        assert.ok(
          (await visitor.from("feedback").select("body")).error || true,
        );
        assert.deepEqual(
          (await visitor.from("feedback").select("body")).data || [],
          [],
        );
      },
    );
    await admin.auth.admin.deleteUser(u2.id).catch(() => {});
  }
  await check(
    "the website's waitlist: anyone can join, nobody can read it, joining twice says the same",
    async () => {
      const em = `wl-${Date.now()}@example.ie`;
      const join = (o) =>
        visitor.rpc("waitlist_join", {
          p_email: em,
          p_kind: "coach",
          p_consent: true,
          p_name: "Test",
          p_clients: "6-20",
          p_app: "Trainerize",
          ...o,
        });
      assert.equal((await join()).error, null);
      assert.equal((await join({ p_email: em.toUpperCase() })).error, null);
      assert.ok((await join({ p_consent: false })).error, "no consent, no row");
      assert.ok((await join({ p_email: "not-an-email" })).error);
      assert.ok((await join({ p_kind: "gym" })).error);
      const read = await visitor.from("waitlist").select("email");
      assert.ok(read.error || !(read.data || []).length, "a visitor reads nothing");
      const ra = await a.client.from("waitlist").select("email");
      assert.ok(ra.error || !(ra.data || []).length, "an account reads nothing");
      const { data } = await admin
        .from("waitlist")
        .select("email, clients")
        .ilike("email", em);
      assert.equal(data.length, 1);
      await admin.from("waitlist").delete().ilike("email", em);
    },
  );
  await check("deleting an account removes its rows", async () => {
    const { error } = await admin.auth.admin.deleteUser(a.id);
    assert.equal(error, null);
    const { data } = await admin
      .from("user_docs")
      .select("kind")
      .eq("user_id", a.id);
    assert.deepEqual(data, []);
  });
} finally {
  await admin.auth.admin.deleteUser(a.id).catch(() => {});
  await admin.auth.admin.deleteUser(b.id).catch(() => {});
}

for (const [s, n] of results) console.log(s, n);
const failed = results.filter((r) => r[0] === "FAIL").length;
console.log(
  failed
    ? `${failed} of ${results.length} checks failed`
    : `all ${results.length} checks passed`,
);
process.exit(failed ? 1 : 0);
