// node --test test.js
const Module = require("module");
const load = Module._load;
Module._load = (id, ...a) => (id === "obsidian"
  ? new Proxy({}, { get: (_, k) => (k === "normalizePath" ? (s) => s : class {}) })
  : load(id, ...a));
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("./main.js").logic;

test("reads the Habit Tracker 21 format", () => {
  const d = L.readDays({ title: "x", entries: ["2027-01-02", "2026-12-31", "2027-01-02", "boh", "2027-02-31"], entryValues: { "2027-01-02": "5km" } });
  assert.deepEqual([...d], [["2026-12-31", ""], ["2027-01-02", "5km"]]);
  assert.equal(L.readDays(undefined).size, 0);
  assert.equal(L.readDays({ entries: null }).size, 0);
});
test("writes without touching anything else", () => {
  const fm = { title: "Corsa", color: "red", maxGap: 3, entries: ["2027-01-01", "2027-01-05"] };
  L.writeDay(fm, "2027-01-03", "");
  assert.deepEqual(fm, { title: "Corsa", color: "red", maxGap: 3, entries: ["2027-01-01", "2027-01-03", "2027-01-05"] });
  L.writeDay(fm, "2027-01-03", " 5km  28min ");
  assert.deepEqual(fm.entryValues, { "2027-01-03": "5km 28min" });
  assert.equal(fm.entries.length, 3);
  L.writeDay(fm, "2027-01-03", null);
  assert.deepEqual(fm.entries, ["2027-01-01", "2027-01-05"]);
  assert.ok(!("entryValues" in fm));
  const empty = {}; L.writeDay(empty, "2027-01-01", ""); assert.deepEqual(empty, { entries: ["2027-01-01"] });
  assert.throws(() => L.writeDay({ entries: { a: 1 } }, "2027-01-01", ""));
});
test("adds the block once and keeps the content", () => {
  const a = L.addStatsBlock("---\nentries:\n  - 2027-01-01\n---\nmy notes\n");
  assert.equal(a, "---\nentries:\n  - 2027-01-01\n---\n```habit-stats\n```\n\nmy notes\n");
  assert.equal(L.addStatsBlock(a), a);
  assert.equal(L.addStatsBlock("---\nentries: []\n---"), "---\nentries: []\n---\n```habit-stats\n```\n");
  assert.equal(L.addStatsBlock(""), "```habit-stats\n```\n");
});
test("streaks and maxGap", () => {
  const d = ["2027-01-01", "2027-01-02", "2027-01-05", "2027-01-06"];
  assert.equal(L.streaks(d, 0, "2027-01-06").current, 2);
  assert.equal(L.streaks(d, 2, "2027-01-06").current, 4);
  assert.equal(L.streaks(d, 0, "2027-01-07").current, 2);
  assert.equal(L.streaks(d, 0, "2027-01-07").dueToday, true);
  assert.equal(L.streaks(d, 0, "2027-01-08").current, 0);
  assert.equal(L.streaks(d, 0, "2027-01-08").record, 2);
  assert.equal(L.streaks(d, 3, "2027-01-08").dueToday, false);
  assert.equal(L.streaks([], 0, "2027-01-08").current, 0);
  assert.equal(L.streaks(["2027-03-27", "2027-03-28", "2027-03-29"], 0, "2027-03-29").current, 3); // daylight saving
  assert.equal(L.streaks(["2026-12-31", "2027-01-01"], 0, "2027-01-01").current, 2);
});
test("values and levels", () => {
  assert.deepEqual([...L.parseValue("5,2km 28min")], [["km", 5.2], ["min", 28]]);
  assert.deepEqual([...L.parseValue("squat 3x8 60kg")], [["kg", 60]]);
  assert.deepEqual([...L.parseValue("20")], [["", 20]]);
  assert.deepEqual([...L.parseValue("bene")], []);
  const s = L.valueStats(new Map([["2026-12-30", "10km"], ["2027-01-01", "5km"], ["2027-01-02", "7km"]]), "2027-01-02")[0];
  assert.deepEqual([s.month, s.year, s.total, s.best], [12, 12, 22, 10]);
  assert.deepEqual([0, 99, 100, 300, 1000].map((x) => L.levelFor(x).level), [1, 1, 2, 3, 5]);
  assert.equal(L.weekday(L.toDay("2027-01-01")), 5);
});
test("heatmap intensity", () => {
  const d = new Map([["2026-01-01", "99km"], ["2027-01-01", "10km"], ["2027-01-02", "2km"], ["2027-01-03", ""]]);
  assert.deepEqual([...L.heatLevels(d, "2027-01-01", "2027-12-31").values()], [4, 1, 1]);
  assert.deepEqual([...L.heatLevels(new Map([["2027-01-01", ""]]), "2027-01-01", "2027-12-31").values()], [4]);
});
test("habit-stats: name and show", () => {
  const all = ["today", "cards", "medals", "heatmap", "months", "values"];
  assert.deepEqual(L.parseStatsSource(""), { name: "", show: all, unknown: [] });
  assert.deepEqual(L.parseStatsSource("Corsa\n"), { name: "Corsa", show: all, unknown: [] });
  assert.deepEqual(L.parseStatsSource("🏃 Corsa lunga\nshow: Heatmap, medaglie, heatmap"), { name: "🏃 Corsa lunga", show: ["heatmap", "medals"], unknown: [] });
  assert.deepEqual(L.parseStatsSource("show: mesi, boh"), { name: "", show: ["months"], unknown: ["boh"] });
});
test("habits and habittracker blocks", () => {
  assert.equal(L.parseGridSource("days: 21").days, 21);
  assert.equal(L.parseGridSource("").days, 0);
  const a = L.parseLegacySource('{"path": "Habits", "daysToShow": 30, "showStreaks": false, "color": "green"}');
  assert.deepEqual(a, { path: "Habits", days: 30, first: "", last: "", color: "green", hideStreaks: true });
  assert.equal(L.parseLegacySource("").days, 0);
  assert.equal(L.parseLegacySource('{"firstDisplayedDate":"2026-12-01","lastDisplayedDate":"2026-12-10"}').first, "2026-12-01");
  assert.throws(() => L.parseLegacySource("{path: 1"));
});
test("xp per habit", () => {
  assert.deepEqual([undefined, {}, { xp: 25 }, { xp: "15" }, { xp: 0 }, { xp: -5 }, { xp: "lots" }, { xp: null }, { xp: "" }].map(L.readXp), [10, 10, 25, 15, 0, -5, 10, 10, 10]);
});
test("habits to avoid: clean days", () => {
  const c = (d, start, today) => { const s = L.cleanStreaks(d, start, today); return [s.current, s.record]; };
  assert.deepEqual(c([], "", "2027-01-10"), [0, 0]);
  assert.deepEqual(c([], "2027-01-01", "2027-01-10"), [10, 10]);
  assert.deepEqual(c(["2027-01-08"], "2027-01-01", "2027-01-10"), [2, 7]);
  assert.deepEqual(c(["2027-01-10"], "2027-01-01", "2027-01-10"), [0, 9]);
  assert.deepEqual(c(["2027-01-03", "2027-01-04"], "", "2027-01-10"), [6, 6]);
  assert.deepEqual(c([], "2027-02-01", "2027-01-10"), [0, 0]);
});
test("xp only inside a streak", () => {
  const xp = (dates, maxGap, value = 10) => L.habitXp({ days: new Map(dates.map((d) => [d, ""])), maxGap, xp: value }, "2027-01-20");
  assert.equal(xp([], 0), 0);
  assert.equal(xp(["2027-01-01"], 0), 0);
  assert.equal(xp(["2027-01-01", "2027-01-02"], 0), 20);
  // A broken streak keeps its XP; the isolated day after it earns nothing until the next one.
  assert.equal(xp(["2027-01-01", "2027-01-02", "2027-01-05"], 0), 20);
  assert.equal(xp(["2027-01-01", "2027-01-02", "2027-01-05", "2027-01-06"], 0), 40);
  assert.equal(xp(["2027-01-01", "2027-01-04"], 1), 0);
  assert.equal(xp(["2027-01-01", "2027-01-04"], 2), 20);
  assert.equal(xp(["2027-01-01", "2027-01-09"], 0, -20), -40);
  assert.equal(xp(["2027-01-19", "2027-01-20", "2027-01-21"], 0), 20);
});
test("the XP example in the README", () => {
  const day = (n) => `2027-01-${String(n).padStart(2, "0")}`;
  const total = (today) => L.habitXp({ days: new Map([1, 4, 5, 9, 10].filter((n) => n <= today).map((n) => [day(n), ""])), maxGap: 2, xp: 10 }, day(today));
  assert.deepEqual([1, 3, 4, 5, 8, 9, 10].map(total), [0, 0, 20, 30, 30, 30, 50]);
  assert.deepEqual([99, 100, 300, 600, 1000, 1500, 4500].map((x) => L.levelFor(x).level), [1, 2, 3, 4, 5, 6, 10]);
});
