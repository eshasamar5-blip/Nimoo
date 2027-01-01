import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
global.window = globalThis;
await import("./src/places.js");
await import("./src/times.js");
global.train = (await import("./src/ai.mjs")).train;
const code = stripTypeScriptTypes(
  readFileSync("./src/engine.ts", "utf8").replace(/^import .*;$/gm, ""),
);
const { initial, events, stamp, plan, silent, cities, methods } = await import(
  "data:text/javascript;base64," + Buffer.from(code).toString("base64")
);
let s = structuredClone(initial),
  k = "2026-12-28",
  tz = "Asia/Karachi",
  now = Date.parse(k) / 1000;
assert.deepEqual(
  events(s, k).map((e) => e.min),
  [347, 738, 943, 1040, 1127],
);
assert.equal(stamp(k, 943, tz), Date.parse(k + "T10:43Z") / 1000);
for (let city of cities) {
  assert(methods[city.method], city.name);
  assert(
    events(
      { ...s, city: city.name, method: city.method, asr: city.asr },
      k,
    ).every((e) => Number.isFinite(e.min)),
    city.name,
  );
}
const asr = () =>
  [...plan(s, k, tz, now).values()].filter(
    (e) => e.key === k && e.name === "Asr",
  );
assert.deepEqual(
  asr().map((e) => e.phase),
  ["before", "now", "after"],
);
s.snooze[k + "/Asr"] = stamp(k, 948, tz);
assert.deepEqual(
  asr().map((e) => e.phase),
  ["again", "after"],
);
s.records[k] = { Asr: true };
assert.equal(asr().length, 0);
s.quiet = true;
assert(silent(s, 120) && silent(s, 1400) && !silent(s, 300));
s.first = s.last = s.eid[0].date = k;
assert.equal(events(s, k).length, 7);
console.log(
  cities.length,
  "cities checked. Timing, snooze, completion, quiet hours and special prayers passed.",
);

// A hidden webview can still call load before setup. Both must be explicitly deferred.
const cfg = JSON.parse(readFileSync("./src-tauri/tauri.conf.json", "utf8"));
for (const label of ["main", "pet"]) {
  assert.equal(
    cfg.app.windows.find((w) => w.label === label)?.create,
    false,
    label + " must wait for SQLite",
  );
}
const backend = readFileSync("./src-tauri/src/main.rs", "utf8");
const registered = backend.indexOf("app.manage(Db::new(db))");
const petStart = backend.indexOf(
  "WebviewWindowBuilder::from_config(app.handle(), pet_config)",
);
const mainStart = backend.indexOf(
  "WebviewWindowBuilder::from_config(app.handle(), main_config)",
);
assert(
  registered >= 0 && registered < petStart && petStart < mainStart,
  "Register database before companion and dashboard",
);
console.log("Database startup order check passed.");

const { parse, expression, names } = await import("./src/ai.mjs");
for (const text of [
  "Fajr prayed",
  "Fajr pryaed",
  "Maine Fajar parh li",
  "I have offered my dawn prayer",
  "Fajr done",
])
  assert.deepEqual(parse(text), { type: "mark", name: "Fajr" }, text);
for (const text of [
  "I will pray my Fajr in a bit give me a reminder in 10 minutes",
  "remind me about fajr in ten minutes",
  "Fajr das minute baad yaad dilana",
  "Fajr snooze 10 mins",
])
  assert.deepEqual(
    parse(text),
    { type: "later", name: "Fajr", duration: 10 },
    text,
  );
for (const text of [
  "I have not prayed Fajr",
  "Did I pray Fajr?",
  "Fajr and Asr prayed",
  "Fajr in a bit",
  "Fajr in 0 minutes",
  "Fajr in -5 minutes",
  "I will pray Fajr",
  "Asr 500 minutes",
  "Fajr in 1.5 minutes",
  "Fajr 10 or 15 minutes",
  "tomorrow Fajr prayed",
  "Fajr [unk] prayed",
  "I missed Asr",
  "remind me in 10 minutes",
  "Fajr prayed?",
])
  assert.equal(parse(text).type, "help", text);
for (const name of names) {
  assert.equal(parse("I prayed " + name).name, name);
  assert.equal(parse("remind me in twenty five minutes", name).duration, 25);
  assert.equal(parse("cancel " + name + " timer").type, "cancel");
  assert.equal(parse("when is " + name).type, "time");
}
assert.equal(parse("agli namaz").type, "next");
assert.equal(parse("show my weekly progress").type, "calendar");
assert.equal(parse("open settings").type, "settings");
const history = {};
for (let i = 1; i <= 21; i++) {
  const date = new Date(Date.parse(k) - i * 864e5).toISOString().slice(0, 10);
  history[date + "/Asr"] = 32;
  history[date + "/Fajr"] = 2;
}
const fit = train(history, k);
assert(fit("Asr", k, 10).delay > 25 && fit("Asr", k, 10).risk > 0.75);
assert(fit("Fajr", k, 10).risk < 0.2);
assert.equal(fit("Asr", k, 0).lead, 0);
assert.equal(fit("Isha", k, 10).ready, false);
assert.equal(expression("idle", null, 5), 1);
assert.equal(expression("after", fit("Asr", k, 10), 1), 3);
assert.equal(expression("after", fit("Fajr", k, 10), 1), 2);
assert.equal(expression("idle", null, 5, true), 0);
s = { ...structuredClone(initial), history, adapt: true };
assert.equal(asr()[0].at, stamp(k, 943 - fit("Asr", k, 10).lead, tz));
s.snooze[k + "/Asr"] = now + 600;
assert(asr().some((e) => e.phase === "again" && e.at === now + 600));
assert(readFileSync("Build-Nimoo.bat", "utf8").includes("release\\Nimoo.exe"));
console.log(
  "English and Roman Urdu intents, unsafe input, both ML models, character rules and queue integration passed.",
);
assert.equal(parse("what comes next").type, "next");
assert.equal(parse("how am I doing today").type, "status");
assert.equal(parse("show my past prayers").type, "calendar");
assert.equal(parse("when does Asr start").type, "time");
