// Node test for js/core.js. Run: node tests/core.test.js
"use strict";
var assert = require("assert");
var path = require("path");
require(path.join(__dirname, "..", "js", "core.js"));
var RE = globalThis.RE;

var passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed += 1; } catch (e) { failed += 1; console.log("FAIL " + name + ": " + e.message); }
}

function project(scenes) {
  return { format: RE.FORMAT, version: RE.VERSION, name: "Test", aspect: "16:9", scenes: scenes };
}

test("validate rejects a non-object", function () {
  assert.strictEqual(RE.validate(null).ok, false);
  assert.strictEqual(RE.validate("x").ok, false);
});

test("validate rejects wrong format and wrong version", function () {
  var p = project([RE.defaultScene("a", "A")]);
  p.format = "other-app";
  assert.strictEqual(RE.validate(p).ok, false);
  p.format = RE.FORMAT; p.version = 2;
  assert.strictEqual(RE.validate(p).ok, false);
});

test("validate rejects an empty scene list", function () {
  assert.strictEqual(RE.validate(project([])).ok, false);
});

test("validate clamps out-of-range numbers", function () {
  var s = RE.defaultScene("a", "A");
  s.duration = 999; s.islands = 99; s.depth = { from: -5, to: 500 };
  var v = RE.validate(project([s]));
  assert.strictEqual(v.ok, true);
  assert.strictEqual(v.project.scenes[0].duration, RE.LIMITS.duration[1]);
  assert.strictEqual(v.project.scenes[0].islands, RE.LIMITS.islands[1]);
  assert.strictEqual(v.project.scenes[0].depth.from, 0);
  assert.strictEqual(v.project.scenes[0].depth.to, RE.LIMITS.depth[1]);
});

test("validate caps total particles at 180 and gives plankton way first", function () {
  var s = RE.defaultScene("a", "A");
  s.particles = { bubbles: 60, plankton: 120 };
  var v = RE.validate(project([s]));
  var p = v.project.scenes[0].particles;
  assert.ok(p.bubbles + p.plankton <= RE.LIMITS.particlesTotal);
  assert.strictEqual(p.bubbles, 60);
});

test("validate drops unknown keys and functions", function () {
  var s = RE.defaultScene("a", "A");
  s.evil = "alert(1)";
  s.script = function () {};
  var v = RE.validate(project([s]));
  assert.strictEqual(v.project.scenes[0].evil, undefined);
  assert.strictEqual(v.project.scenes[0].script, undefined);
});

test("validate keeps list lengths within limits", function () {
  var s = RE.defaultScene("a", "A");
  s.pins = [];
  for (var i = 0; i < 50; i++) s.pins.push({ x: 0.5, y: 0.5, label: "p" + i, start: 0 });
  var v = RE.validate(project([s]));
  assert.ok(v.project.scenes[0].pins.length <= RE.LIMITS.pins);
});

test("validate rejects a bad enum by falling back to a default", function () {
  var s = RE.defaultScene("a", "A");
  s.atmosphere = "rave";
  s.palette = "space";
  var v = RE.validate(project([s]));
  assert.ok(RE.ATMOSPHERES.indexOf(v.project.scenes[0].atmosphere) >= 0);
  assert.ok(RE.PALETTES.indexOf(v.project.scenes[0].palette) >= 0);
});

test("validate output round trips through toJSON and parseJSON", function () {
  var v = RE.validate(project([RE.defaultScene("a", "A"), RE.defaultScene("b", "B")]));
  var back = RE.parseJSON(RE.toJSON(v.project));
  assert.strictEqual(back.ok, true);
  var again = RE.validate(back.value);
  assert.strictEqual(again.ok, true);
  assert.deepStrictEqual(again.project, v.project);
});

test("parseJSON reports bad text without throwing", function () {
  var r = RE.parseJSON("{not json");
  assert.strictEqual(r.ok, false);
  assert.ok(typeof r.error === "string" && r.error.length > 0);
  assert.strictEqual(RE.parseJSON("").ok, false);
});

test("timeline adds scene durations", function () {
  var a = RE.defaultScene("a", "A"); a.duration = 4;
  var b = RE.defaultScene("b", "B"); b.duration = 6;
  var tl = RE.timeline(project([a, b]));
  assert.deepStrictEqual(tl.starts, [0, 4]);
  assert.strictEqual(tl.total, 10);
});

test("sceneAt picks the right scene at boundaries", function () {
  var a = RE.defaultScene("a", "A"); a.duration = 4;
  var b = RE.defaultScene("b", "B"); b.duration = 6;
  var p = project([a, b]);
  assert.strictEqual(RE.sceneAt(p, 0).index, 0);
  assert.strictEqual(RE.sceneAt(p, 3.99).index, 0);
  assert.strictEqual(RE.sceneAt(p, 4.01).index, 1);
  var end = RE.sceneAt(p, 10);
  assert.strictEqual(end.index, 1);
  assert.ok(Math.abs(end.progress - 1) < 1e-9);
});

test("ease endpoints and midpoint", function () {
  ["smooth", "linear", "out"].forEach(function (k) {
    assert.ok(Math.abs(RE.ease(0, k)) < 1e-9, k + " at 0");
    assert.ok(Math.abs(RE.ease(1, k) - 1) < 1e-9, k + " at 1");
  });
  assert.ok(Math.abs(RE.ease(0.5, "linear") - 0.5) < 1e-9);
});

test("rng is deterministic for the same seed", function () {
  var a = RE.rng(42), b = RE.rng(42);
  for (var i = 0; i < 20; i++) assert.strictEqual(a(), b());
  var c = RE.rng(43);
  assert.notStrictEqual(RE.rng(42)(), c());
});

test("History undo and redo move through snapshots", function () {
  var h = new RE.History(3);
  h.push({ n: 1 }); h.push({ n: 2 }); h.push({ n: 3 });
  assert.deepStrictEqual(h.undo(), { n: 2 });
  assert.deepStrictEqual(h.undo(), { n: 1 });
  assert.strictEqual(h.canUndo(), false);
  assert.deepStrictEqual(h.redo(), { n: 2 });
  h.push({ n: 9 });
  assert.strictEqual(h.canRedo(), false);
  h.push({ n: 10 }); h.push({ n: 11 }); h.push({ n: 12 });
  assert.strictEqual(h.items.length, 3);
});

test("History snapshots do not change when the source object changes", function () {
  var h = new RE.History();
  var obj = { n: 1 };
  h.push(obj);
  obj.n = 99;
  h.push({ n: 2 });
  assert.deepStrictEqual(h.undo(), { n: 1 });
});

test("newId gives an id not already in the list", function () {
  var list = [{ id: "scene-1" }, { id: "scene-2" }];
  var id = RE.newId("scene", list);
  assert.ok(list.every(function (s) { return s.id !== id; }));
});

test("defaultScene is valid on its own", function () {
  var v = RE.validate(project([RE.defaultScene("x", "X")]));
  assert.strictEqual(v.ok, true);
  assert.strictEqual(v.errors.length, 0);
});

console.log("core.test.js: " + passed + " passed, " + failed + " failed");
if (failed) process.exitCode = 1;
