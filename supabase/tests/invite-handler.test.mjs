// Tests for the `invite` server function (Ember emails a coach's invitation), with stand-ins for the session
// check, the database's claim and the email sender. No network.
import test from "node:test";
import assert from "node:assert/strict";
import { createHandler, inviteEmail, nameOf } from "../functions/invite/handler.js";

const LINK = "0b7c1f0e-1111-4222-8333-444455556666";
function setup(over = {}) {
  const sent = [],
    claimed = [];
  const handle = createHandler({
    on: true,
    appUrl: "https://app.embertrain.com/",
    whoIs: async (t) => (t === "good" ? { id: "coach1" } : null),
    claim: async (coach, link) => {
      claimed.push([coach, link]);
      return { email: "aoife@example.com", code: "ABC234", coach_name: "Dara Coach", client_name: "Aoife Brennan" };
    },
    send: async (m) => void sent.push(m),
    ...over,
  });
  return { handle, sent, claimed };
}

test("the email names the coach, carries the link and the code, and nothing else of anyone's", () => {
  const m = inviteEmail({ coach_name: "Dara <b>Coach</b>\r\nBcc: x@y.z", client_name: "Aoife Brennan", code: "ABC234" }, "https://app.embertrain.com/");
  assert.equal(m.subject, "Dara b Coach /b Bcc: x@y.z invited you to Ember Train".slice(0, 200));
  assert.ok(!/[\r\n]/.test(m.subject), "a name cannot add a header");
  assert.match(m.text, /^Hi Aoife,/);
  assert.match(m.text, /https:\/\/app\.embertrain\.com\/#coach=ABC234/);
  assert.match(m.html, /href="https:\/\/app\.embertrain\.com\/#coach=ABC234"/);
  assert.ok(!/<b>Coach<\/b>/.test(m.html), "markup in a name is not markup in the email");
  assert.match(m.text, /They see nothing until you accept/);
  assert.equal(nameOf("  A\tB  "), "A B");
  assert.match(inviteEmail({ coach_name: "", code: "ABC234" }, "https://x.test").text, /^Hello,\n\nYour coach has invited/);
});

test("signed in, with a sender set up: the claim is made for the caller and one email goes", async () => {
  const { handle, sent, claimed } = setup();
  const r = await handle({ token: "good", body: { link: LINK } });
  assert.deepEqual([r.status, r.body], [200, { sent: true }]);
  assert.deepEqual(claimed, [["coach1", LINK]]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "aoife@example.com");
});

test("not signed in, a bad id and no sender each stop before anything is claimed", async () => {
  const a = setup();
  assert.equal((await a.handle({ token: "bad", body: { link: LINK } })).status, 401);
  assert.equal((await a.handle({ token: "good", body: { link: "x" } })).status, 400);
  const off = setup({ on: false });
  const r = await off.handle({ token: "good", body: { link: LINK } });
  assert.deepEqual([r.status, r.body.error.code], [503, "email_off"]);
  const noUrl = setup({ appUrl: "" });
  assert.equal((await noUrl.handle({ token: "good", body: { link: LINK } })).body.error.code, "email_off");
  assert.equal(a.claimed.length + off.claimed.length + noUrl.claimed.length, 0);
});

test("what the database refuses is said, and nothing is sent", async () => {
  for (const [why, status] of [
    ["not_found", 404],
    ["not_waiting", 409],
    ["no_email", 400],
    ["too_many", 429],
    ["too_soon", 429],
  ]) {
    const s = setup({
      claim: async () => {
        throw new Error(why);
      },
    });
    const r = await s.handle({ token: "good", body: { link: LINK } });
    assert.deepEqual([r.status, r.body.error.code], [status, why]);
    assert.equal(s.sent.length, 0);
  }
});

test("a send that fails is said, and is not tried again", async () => {
  let tries = 0;
  const s = setup({
    send: async () => {
      tries++;
      throw new Error("send 500");
    },
  });
  const r = await s.handle({ token: "good", body: { link: LINK } });
  assert.deepEqual([r.status, r.body.error.code, tries], [502, "send_failed", 1]);
});
