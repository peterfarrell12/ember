// Tests for the `context` server function (the words of a link a coach gave), with stand-ins for the session
// check, the usage count and the web. No network.
import test from "node:test";
import assert from "node:assert/strict";
import { createHandler, linkPlan, googleFormText, pageText, MAX_TEXT } from "../functions/context/handler.js";
import { DAILY_USES } from "../functions/recipe/handler.js";

const res = (body, type = "text/html; charset=utf-8", status = 200, headers = {}) =>
  new Response(body, { status, headers: { "content-type": type, ...headers } });
function setup(pages, calls = 0) {
  const asked = [],
    recorded = [];
  const handle = createHandler({
    whoIs: async (t) => (t === "good" ? { id: "u1" } : null),
    callsToday: async () => calls,
    record: async (id, day) => recorded.push([id, day]),
    limit: DAILY_USES,
    today: () => "2026-12-03",
    fetch: async (url, init) => {
      asked.push([url, init]);
      const p = pages[url];
      if (!p) return res("gone", "text/html", 404);
      return typeof p === "function" ? p() : p;
    },
  });
  return { handle, asked, recorded };
}
const go = (h, url, token = "good") => h({ token, body: { url } });

test("a Google Sheet is asked for as CSV, a Doc as text, a Form as its page", () => {
  const p = (u) => linkPlan(new URL(u));
  assert.equal(
    p("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp/edit#gid=42").url.href,
    "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp/export?format=csv&gid=42",
  );
  assert.equal(
    p("https://docs.google.com/document/d/1AbCdEfGhIjKlMnOp/edit?usp=sharing").url.href,
    "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOp/export?format=txt",
  );
  assert.equal(p("https://docs.google.com/forms/d/e/1FAIpQLSabcdefghij/viewform?usp=sf_link").kind, "gform");
  assert.equal(p("https://coach.example.org/about").kind, "page");
});

test("a sheet's rows come back as words, and the read is counted", async () => {
  const { handle, asked, recorded } = setup({
    "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp/export?format=csv": res(
      "Question,Type\nHow was your week out of 10?,Scale\nWhat went well this week?,Long answer\n",
      "text/csv",
    ),
  });
  const out = await go(handle, "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp/edit");
  assert.equal(out.status, 200);
  assert.match(out.body.text, /How was your week out of 10\?,Scale/);
  assert.equal(out.body.kind, "sheet");
  assert.deepEqual(recorded, [["u1", "2026-12-03"]]);
  assert.equal(asked[0][1].redirect, "manual");
  assert.ok(!("cookie" in (asked[0][1].headers || {})), "no cookie is ever sent");
});

test("a file that is not shared with everyone is private: its sign-in page is never followed", async () => {
  const { handle, asked } = setup({
    "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOp/export?format=txt": res("", "text/html", 302, {
      location: "https://accounts.google.com/ServiceLogin?continue=x",
    }),
  });
  const out = await go(handle, "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOp/edit");
  assert.equal(out.body.error.code, "private");
  assert.equal(asked.length, 1);
});

test("a Google Form's questions are read from the page's own data", () => {
  const data = [
    null,
    [
      "Tell me about your week.",
      [
        [1, "How was your energy?", null, 5, [[11, [["1"], ["10"]], 1]]],
        [2, "What got in the way?", null, 2, [[12, [["Time"], ["Sleep"], ["Stress"]], 0]]],
        [3, "Anything else?", null, 1, [[13, null, 0]]],
        [4, "Part two", null, 8],
      ],
      null,
      null,
      null,
      null,
      null,
      null,
      "Weekly check-in",
    ],
  ];
  const html = `<html><head><title>Weekly check-in</title></head><body><script>var FB_PUBLIC_LOAD_DATA_ = ${JSON.stringify(data)};</script></body></html>`;
  const text = googleFormText(html);
  assert.match(text, /^Form: Weekly check-in/);
  assert.match(text, /1\. How was your energy\? \(required\) \[scale 1 to 10\]/);
  assert.match(text, /2\. What got in the way\? \[choose one\]\n {3}Choices: Time \| Sleep \| Stress/);
  assert.match(text, /3\. Anything else\? \[long answer\]/);
  assert.equal(googleFormText("<html>nothing</html>"), "");
});

test("a web page comes back as its words, with no scripts or markup", async () => {
  const html = `<html><head><title>Aoife Coaching</title><style>p{color:red}</style></head><body><script>alert(1)</script>
    <h1>Work with me</h1><p>I coach busy parents &amp; shift workers online, with a plan that fits around family life.</p><ul><li>Weekly check-ins</li><li>A plan built for you</li></ul></body></html>`;
  assert.equal(
    pageText(html),
    "Work with me\nI coach busy parents & shift workers online, with a plan that fits around family life.\n- Weekly check-ins\n- A plan built for you",
  );
  const { handle } = setup({ "https://aoife.example.org/": res(html) });
  const out = await go(handle, "aoife.example.org");
  assert.equal(out.status, 200);
  assert.equal(out.body.title, "Aoife Coaching");
  assert.ok(!/alert|color:red|<\w/.test(out.body.text));
});

test("what it will not read: private addresses, files that are not words, sites that refuse, empty pages", async () => {
  const { handle, asked } = setup({
    "https://a.example.org/file.pdf": res("%PDF-1.7", "application/pdf"),
    "https://b.example.org/": res("no", "text/html", 403),
    "https://c.example.org/": res("<html><body><p>Hi</p></body></html>"),
    "https://d.example.org/": res("x".repeat(MAX_TEXT + 500), "text/plain"),
  });
  for (const bad of ["http://127.0.0.1/x", "https://localhost/x", "https://intranet.local/x", "ftp://a.example.org/", ""])
    assert.equal((await go(handle, bad)).body.error.code, "not_a_link", bad);
  assert.equal(asked.length, 0);
  assert.equal((await go(handle, "https://a.example.org/file.pdf")).body.error.code, "not_text");
  assert.equal((await go(handle, "https://b.example.org/")).body.error.code, "page_refused");
  assert.equal((await go(handle, "https://c.example.org/")).body.error.code, "empty");
  const long = await go(handle, "https://d.example.org/");
  assert.equal(long.body.text.length, MAX_TEXT);
  assert.equal(long.body.more, true);
  assert.equal((await go(handle, "https://c.example.org/", "bad")).body.error.code, "session_expired");
});

test("the daily allowance stops it before any page is asked for", async () => {
  const { handle, asked, recorded } = setup({}, DAILY_USES);
  assert.equal((await go(handle, "https://a.example.org/")).body.error.code, "personal_limit");
  assert.equal(asked.length + recorded.length, 0);
});
