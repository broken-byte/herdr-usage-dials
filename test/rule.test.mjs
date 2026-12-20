// node --test test/
import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { STALE_MS, carryOver, clock, demo, level, nextReadAt, outdated, parse, resetLine, restore, tightest, tip } from "../mods/usage-dials/rule.js";
import { arc } from "../tools/make-gauges.mjs";

const ART = new URL("../mods/usage-dials/gauge/", import.meta.url);

const NOW = Date.parse("2026-12-20T16:10:00Z");
const MIN = 60 * 1000;

// Claude Code 2.1.353's answer to get_usage, cut down to what matters.
const reply = (rateLimits, extra = {}) => JSON.stringify({
  type: "control_response",
  response: { subtype: "success", request_id: "herdr-usage-dials", response: { subscription_type: "max", rate_limits: rateLimits, ...extra } },
});
const LIMITS = [
  { kind: "weekly_scoped", group: "weekly", percent: 11, percent_precise: 10.4, resets_at: "2026-12-22T17:00:00+00:00", scope: { model: { id: null, display_name: "Fable" }, surface: null }, scope_key: "fable" },
  { kind: "session", group: "session", percent: 7, percent_precise: 6.8, resets_at: "2026-12-20T20:30:00+00:00", scope: null },
  { kind: "weekly_all", group: "weekly", percent: 28, percent_precise: 27.1, resets_at: "2026-12-22T17:00:00+00:00", scope: null },
];

test("the three windows come out in row order, with what is used and left", () => {
  const r = parse(reply({ limits: LIMITS, seven_day_breakdown: { as_of: "2026-12-20T16:06:38.200419+00:00" } }), NOW);
  assert.equal(r.ok, true);
  assert.deepEqual(r.windows.map((w) => [w.key, w.label, w.used, w.left]), [
    ["session", "5h", 7, 93],
    ["week", "Week", 28, 72],
    ["week:fable", "Fable", 11, 89],
  ]);
  assert.equal(r.windows[0].resetsAt, Date.parse("2026-12-20T20:30:00Z"));
  assert.equal(r.at, Date.parse("2026-12-20T16:06:38.200Z"), "dated by when Claude Code read them");
  assert.deepEqual(r.windows.map((w) => w.at), [r.at, r.at, r.at], "and so is each number");
});

test("a reading is never dated in the future, and is dated now without as_of", () => {
  assert.equal(parse(reply({ limits: LIMITS, seven_day_breakdown: { as_of: "2026-12-20T18:00:00Z" } }), NOW).at, NOW);
  assert.equal(parse(reply({ limits: LIMITS }), NOW).at, NOW);
});

test("the helper's other lines are skipped", () => {
  const text = ['{"type":"system","subtype":"init"}', "not json", reply({ limits: LIMITS })].join("\n");
  assert.equal(parse(text, NOW).windows.length, 3);
});

test("used is rounded up like Claude's apps, and stays inside 0 to 100", () => {
  const one = (limit) => parse(reply({ limits: [{ kind: "session", resets_at: null, ...limit }] }), NOW).windows[0];
  assert.equal(one({ percent_precise: 27.1 }).left, 72);
  assert.equal(one({ percent: 0, percent_precise: 0 }).left, 100);
  assert.equal(one({ percent: 104 }).left, 0);
  assert.equal(one({ percent: 50 }).resetsAt, null);
});

test("a per-model week is named from its scope, whatever shape that has", () => {
  const name = (limit) => parse(reply({ limits: [{ kind: "weekly_scoped", percent: 5, ...limit }] }), NOW).windows?.[0].label;
  assert.equal(name({ scope: { model: { display_name: "Fable" } } }), "Fable");
  assert.equal(name({ scope: { surface: { display_name: "Cowork" } } }), "Cowork");
  assert.equal(name({ scope: { surface: "design" } }), "Design");
  assert.equal(name({ scope: null, scope_key: "fable" }), "Fable");
  assert.equal(name({ scope: null }), undefined, "no name, no ticker");
});

test("limits without a number, and kinds it doesn't know, are left out", () => {
  const r = parse(reply({ limits: [{ kind: "session", percent: null }, { kind: "monthly_spend", percent: 40 }, LIMITS[2]] }), NOW);
  assert.deepEqual(r.windows.map((w) => w.key), ["week"]);
});

test("an older Claude Code's two plain windows still read", () => {
  const r = parse(reply({ five_hour: { utilization: 12, resets_at: "2026-12-20T20:30:00Z" }, seven_day: { utilization: 29.2, resets_at: null } }), NOW);
  assert.deepEqual(r.windows.map((w) => [w.key, w.left]), [["session", 88], ["week", 70]]);
});

test("the older shape's per-model weeks read too", () => {
  const r = parse(reply({
    five_hour: { utilization: 12, resets_at: null },
    seven_day: { utilization: 29.2, resets_at: null },
    model_scoped: [
      { display_name: "fable", utilization: 20.4, resets_at: "2026-12-22T17:00:00Z" },
      { display_name: "Sonnet", utilization: null },
      { utilization: 5 },
    ],
  }), NOW);
  assert.deepEqual(r.windows.map((w) => [w.key, w.label, w.used]), [["session", "5h", 12], ["week", "Week", 30], ["week:fable", "Fable", 21]]);
  assert.equal(r.windows[2].resetsAt, Date.parse("2026-12-22T17:00:00Z"));
});

test("the older fields fill in for a limit that limits[] leaves out, and never override it", () => {
  const older = {
    five_hour: { utilization: 99, resets_at: null },
    model_scoped: [{ display_name: "Fable", utilization: 21, resets_at: "2026-12-22T17:00:00Z" }],
  };
  const r = parse(reply({ limits: [LIMITS[1], LIMITS[2]], ...older }), NOW);
  assert.deepEqual(r.windows.map((w) => [w.key, w.used]), [["session", 7], ["week", 28], ["week:fable", 21]]);
  const whole = parse(reply({ limits: LIMITS, ...older }), NOW);
  assert.deepEqual(whole.windows.map((w) => [w.key, w.used]), [["session", 7], ["week", 28], ["week:fable", 11]]);
});

test("a limit the reply leaves out keeps its dial, until that number is too old to show", () => {
  const first = parse(reply({ limits: LIMITS }), NOW).windows;
  const later = NOW + 5 * MIN;
  const second = parse(reply({ limits: [LIMITS[1], { ...LIMITS[2], percent: 29 }] }), later).windows;
  const kept = carryOver(first, second, later);
  assert.deepEqual(kept.map((w) => [w.key, w.used, w.at]), [["session", 7, later], ["week", 29, later], ["week:fable", 11, NOW]]);
  // Still missing a quarter of an hour on: the dial goes.
  assert.deepEqual(carryOver(kept, second, NOW + STALE_MS + 1).map((w) => w.key), ["session", "week"]);
  // Its window has reset: the old number would be wrong.
  const reset = first.map((w) => (w.key === "session" ? { ...w, resetsAt: later - 1 } : w));
  assert.deepEqual(carryOver(reset, second.slice(1), later).map((w) => w.key), ["week", "week:fable"]);
  // Nothing before, nothing missing: the new reading as it is.
  assert.deepEqual(carryOver(null, second, later), second);
  assert.deepEqual(carryOver(first, first, later), first);
});

test("no answer, a refusal and an empty answer are each a failure with a reason", () => {
  assert.deepEqual(parse("", NOW), { ok: false, error: "Claude Code didn't answer" });
  assert.deepEqual(parse(undefined, NOW), { ok: false, error: "Claude Code didn't answer" });
  const refused = JSON.stringify({ type: "control_response", response: { subtype: "error", error: "Unknown request" } });
  assert.deepEqual(parse(refused, NOW), { ok: false, error: "Unknown request" });
  // Seen on 2.1.353: success, with nothing in rate_limits.
  assert.deepEqual(parse(reply({}), NOW), { ok: false, error: "Claude Code answered without any limits" });
  assert.equal(parse(reply({ limits: [] }), NOW).ok, false);
});

test("a saved reading comes back only if it is whole", () => {
  const r = parse(reply({ limits: LIMITS }), NOW);
  const saved = JSON.stringify({ at: r.at, windows: r.windows });
  assert.deepEqual(restore(saved), { at: r.at, windows: r.windows });
  // 0.1.0 saved one time for the whole reading, and left out a reset time it didn't know.
  const old = { at: 5, windows: [{ key: "week", label: "Week", name: "Week, all models", used: 30, left: 70 }] };
  assert.deepEqual(restore(JSON.stringify(old)), { at: 5, windows: [{ ...old.windows[0], resetsAt: null, at: 5 }] });
  for (const bad of [null, "", "{", "[]", '{"at":1}', '{"at":1,"windows":[]}', '{"at":1,"windows":[{"key":"week"}]}', '{"at":"x","windows":[{}]}']) {
    assert.equal(restore(bad), null, String(bad));
  }
});

test("amber from 70 used, red from 90", () => {
  assert.deepEqual([0, 69, 70, 89, 90, 100].map(level), ["ok", "ok", "warn", "warn", "crit", "crit"]);
});

test("a number is outdated when the reading is old or its window has reset", () => {
  const resetsAt = NOW + 60 * MIN;
  assert.equal(outdated({ at: NOW - 5 * MIN, resetsAt }, NOW), false);
  assert.equal(outdated({ at: NOW - STALE_MS - 1, resetsAt }, NOW), true);
  assert.equal(outdated({ at: NOW - MIN, resetsAt: NOW - 1 }, NOW), true);
  assert.equal(outdated({ at: NOW - MIN, resetsAt: null }, NOW), false);
});

test("the rail shows the window with the most used", () => {
  assert.equal(tightest([{ key: "a", used: 40 }, { key: "b", used: 88 }, { key: "c", used: 60 }]).key, "b");
  assert.equal(tightest([{ key: "a", used: 40 }]).key, "a");
});

test("it reads again every five minutes, or just after the next reset", () => {
  const every = 5 * MIN;
  assert.equal(nextReadAt([{ resetsAt: NOW + 60 * MIN }], NOW, every), NOW + every);
  assert.equal(nextReadAt([{ resetsAt: NOW + 2 * MIN }, { resetsAt: null }], NOW, every), NOW + 2 * MIN + 30 * 1000);
  assert.equal(nextReadAt([{ resetsAt: NOW - MIN }], NOW, every), NOW + every, "a reset already past doesn't pull it in");
});

test("times read as a clock: today bare, another day with its weekday", () => {
  const at = (y, mo, d, h, mi) => new Date(y, mo, d, h, mi).getTime(); // this computer's zone
  const now = at(2026, 11, 20, 10, 6);
  assert.equal(clock(at(2026, 11, 20, 14, 30), now), "2:30 PM");
  assert.equal(clock(at(2026, 11, 20, 0, 5), now), "12:05 AM");
  assert.equal(clock(at(2026, 11, 20, 12, 0), now), "12:00 PM");
  assert.equal(clock(at(2026, 11, 22, 11, 0), now), "Tue 11:00 AM");
});

test("under a dial: when it resets, short, or that it has", () => {
  const at = (d, h, mi) => new Date(2026, 11, d, h, mi).getTime();
  const now = at(20, 10, 6);
  assert.equal(resetLine({ resetsAt: at(20, 14, 30) }, now), "2:30 PM");
  assert.equal(resetLine({ resetsAt: at(20, 15, 0) }, now), "3 PM");
  assert.equal(resetLine({ resetsAt: at(22, 11, 0) }, now), "Tue 11 AM");
  assert.equal(resetLine({ resetsAt: at(23, 0, 30) }, now), "Wed 12:30 AM");
  assert.equal(resetLine({ resetsAt: at(20, 10, 0) }, now), "has reset");
  assert.equal(resetLine({ resetsAt: null }, now), "");
});

test("the hover text says what is used, what is left and when it was read", () => {
  const at = (h, mi, d = 20) => new Date(2026, 11, d, h, mi).getTime();
  const now = at(10, 45);
  const w = { name: "Week, all models", used: 64, left: 36, resetsAt: at(11, 0, 22), at: at(10, 42) };
  assert.equal(tip(w, now), "Week, all models: 64% used, 36% left · read 10:42 AM");
  assert.equal(tip({ ...w, resetsAt: null }, now), "Week, all models: 64% used, 36% left · read 10:42 AM");
  assert.equal(tip({ ...w, at: at(16, 5, 19) }, now), "Week, all models: 64% used, 36% left · read Sat 4:05 PM");
  assert.equal(tip({ ...w, resetsAt: at(10, 44) }, now), "Week, all models: 64% used, 36% left · read 10:42 AM · it has reset since");
  assert.match(tip(w, now, "Claude Code didn't answer"), / · read 10:42 AM · last try failed: Claude Code didn't answer$/);
});

test("the demo reading shows all three colors and is whole", () => {
  const r = demo(NOW);
  assert.deepEqual(r.windows.map((w) => level(w.used)), ["ok", "warn", "crit"]);
  assert.deepEqual(restore(JSON.stringify(r)), r);
  assert.equal(r.windows.some((w) => outdated(w, NOW)), false);
  assert.deepEqual(r.windows.map((w) => resetLine(w, NOW).includes(":")), [true, false, false], "one reset on the half hour, two on the hour");
});

test("the ring fills clockwise from bottom left, the long way round past half a turn", () => {
  assert.match(arc(100), /d="M20\.3 79\.7A42 42 0 1 1 79\.7 79\.7"/, "full: bottom left to bottom right");
  assert.match(arc(50), /d="M20\.3 79\.7A42 42 0 0 1 50 8"/, "half: ends at the top");
  assert.match(arc(66), /A42 42 0 0 1 /);
  assert.match(arc(67), /A42 42 0 1 1 /);
});

test("the art on disk is what the generator draws, one picture per percent", () => {
  assert.equal(readFileSync(new URL("track.svg", ART), "utf8"), arc(100));
  for (let p = 1; p <= 100; p += 1) {
    const file = new URL(`arc-${p}.svg`, ART);
    assert.ok(existsSync(file), `arc-${p}.svg`);
    assert.equal(readFileSync(file, "utf8"), arc(p), `arc-${p}.svg`);
  }
});
