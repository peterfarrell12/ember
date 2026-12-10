// Tests for the `calendar` server function (a coach's calendar link) and the rules it shares with the app:
// what may be shown, and the calendar file. A stand-in for the database. No network.
import test from "node:test";
import assert from "node:assert/strict";
import { createHandler } from "../functions/calendar/handler.js";
import { feedClean, feedIcs, feedName, feedTitle, icsFold } from "../functions/_shared/calfeed.js";

const NOW = Date.parse("2026-12-07T10:00:00Z");
const KEY = "a".repeat(64);
const DATA = {
  items: [
    { k: "ck", n: "Aoife Brennan", d: "2026-12-09" },
    { k: "later", n: "Cian", d: "2026-12-08", w: "ck" },
    { k: "call", n: "Niamh Kelly", at: Date.parse("2026-12-10T18:00:00Z"), mins: 20, l: "Form check" },
    { k: "phase", n: "Dara Ó Sé", d: "2026-12-20" },
  ],
  calls: [{ id: "5d0c4d1e-0000-4000-8000-000000000001", at: Date.parse("2026-12-08T17:30:00Z"), mins: 30, l: "", n: "Aoife B." }],
};

function setup(data = DATA) {
  const asked = [];
  const handle = createHandler({
    now: () => NOW,
    appUrl: "https://app.embertrain.com/",
    read: async (k) => (asked.push(k), k === KEY ? data : null),
  });
  return { handle, asked };
}

test("a known key gets a calendar with every item, named by first name and initial", async () => {
  const { handle } = setup();
  const r = await handle({ method: "GET", key: KEY });
  assert.equal(r.status, 200);
  assert.match(r.type, /^text\/calendar/);
  const ics = r.body.replace(/\r\n /g, "");
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  assert.match(ics, /SUMMARY:Check-in due: Aoife B\./);
  assert.match(ics, /SUMMARY:Back on your desk: Cian \(a check-in\)/);
  assert.match(ics, /SUMMARY:Form check with Niamh K\./);
  assert.match(ics, /SUMMARY:Phase ends: Dara S\./);
  assert.match(ics, /SUMMARY:Call with Aoife B\./);
  assert.ok(!/Brennan|Kelly/.test(ics), "never a full name");
  assert.match(ics, /DTSTART;VALUE=DATE:20261209\r\nDTEND;VALUE=DATE:20261210/);
  assert.match(ics, /DTSTART:20261210T180000Z\r\nDTEND:20261210T182000Z/);
  assert.match(ics, /UID:slot-5d0c4d1e-0000-4000-8000-000000000001@embertrain\.com/);
  assert.match(ics, /DESCRIPTION:Open Ember Train to see more: https:\/\/app\.embertrain\.com/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 5);
});

test("an unknown, malformed or replaced key says nothing, and a bad key never reaches the database", async () => {
  const { handle, asked } = setup();
  assert.equal((await handle({ method: "GET", key: "b".repeat(64) })).status, 404);
  assert.equal((await handle({ method: "GET", key: "nope" })).status, 404);
  assert.equal((await handle({ method: "GET", key: null })).status, 404);
  assert.equal((await handle({ method: "GET", key: "' or 1=1 --" })).status, 404);
  assert.deepEqual(asked, ["b".repeat(64)]);
});

test("a key with .ics on the end or in capitals still works; only GET and HEAD", async () => {
  const { handle } = setup();
  assert.equal((await handle({ method: "GET", key: KEY.toUpperCase() + ".ics" })).status, 200);
  const h = await handle({ method: "HEAD", key: KEY });
  assert.equal(h.status, 200);
  assert.equal(h.body, "");
  assert.equal((await handle({ method: "POST", key: KEY })).status, 405);
});

test("the database being down is a try-again, not an empty calendar", async () => {
  const handle = createHandler({
    now: () => NOW,
    read: async () => {
      throw new Error("down");
    },
  });
  assert.equal((await handle({ method: "GET", key: KEY })).status, 503);
});

test("only known kinds, short names, the window and the words each kind may carry", () => {
  const out = feedClean(
    [
      { k: "ck", n: "Aoife Brennan", d: "2026-12-09", l: "weight 82 kg" },
      { k: "weigh", n: "Aoife", d: "2026-12-09" },
      { k: "ck", n: "", d: "2026-12-09" },
      { k: "ck", n: "Aoife", d: "2027-06-01" },
      { k: "ck", n: "Aoife", d: "2026-11-01" },
      { k: "ck", n: "Aoife", d: "9 Dec" },
      { k: "later", n: "Cian", d: "2026-12-08", w: "cycle" },
      { k: "call", n: "Niamh", at: NOW + 864e5, mins: 9999, l: "<b>Call</b>\r\nX" },
      { k: "call", n: "Niamh", d: "2026-12-09" },
      null,
      "x",
    ],
    NOW,
  );
  assert.deepEqual(out, [
    { k: "ck", n: "Aoife B.", d: "2026-12-09" },
    { k: "later", n: "Cian", d: "2026-12-08" },
    { k: "call", n: "Niamh", at: NOW + 864e5, mins: 240, l: "b Call /b X" },
    { k: "call", n: "Niamh", d: "2026-12-09" }, // a call offered for a day with no time
  ]);
  assert.deepEqual(feedClean({ k: "ck" }, NOW), []);
  assert.equal(feedClean(Array.from({ length: 400 }, () => ({ k: "ck", n: "A", d: "2026-12-09" })), NOW).length, 300);
});

test("names: first name and initial, already-short names kept", () => {
  assert.equal(feedName("aoife  de  brennan"), "aoife B.");
  assert.equal(feedName("Aoife B."), "Aoife B.");
  assert.equal(feedName("Cian"), "Cian");
  assert.equal(feedName(null), "");
  assert.equal(feedTitle({ k: "lead", n: "Sam R." }), "Get back to Sam R.");
});

test("text is escaped and long lines are folded at 75 bytes without splitting a letter", () => {
  const ics = feedIcs({ items: [{ k: "call", n: "Seán", at: NOW + 36e5, l: "Plan; review, and more" }] }, NOW);
  assert.match(ics.replace(/\r\n /g, ""), /SUMMARY:Plan\\; review\\, and more with Seán/);
  for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  const long = "SUMMARY:" + "é".repeat(80);
  const folded = icsFold(long);
  assert.equal(folded.replace(/\r\n /g, ""), long);
  for (const line of folded.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75);
});

test("the same thing twice is one event", () => {
  const it = { k: "ck", n: "Aoife", d: "2026-12-09" };
  const ics = feedIcs({ items: [it, it] }, NOW);
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 1);
});
