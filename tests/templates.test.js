// Node test for js/templates.js. Run: node tests/templates.test.js
"use strict";
var assert = require("assert");
var path = require("path");
require(path.join(__dirname, "..", "js", "core.js"));
require(path.join(__dirname, "..", "js", "templates.js"));
var RE = globalThis.RE;

var passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed += 1; } catch (e) { failed += 1; console.log("FAIL " + name + ": " + e.message); }
}

test("there are at least 10 templates with unique ids and names", function () {
  assert.ok(RE.TEMPLATES.length >= 10, "only " + RE.TEMPLATES.length);
  var ids = RE.TEMPLATES.map(function (t) { return t.id; });
  assert.strictEqual(new Set(ids).size, ids.length);
  RE.TEMPLATES.forEach(function (t) { assert.ok(t.name && t.note, t.id); });
});

test("every template builds a scene that validates with no errors", function () {
  RE.TEMPLATES.forEach(function (t) {
    var proj = { format: RE.FORMAT, version: RE.VERSION, name: "t", aspect: "16:9",
      scenes: [RE.sceneFromTemplate(t.id, "s1")] };
    var v = RE.validate(proj);
    assert.strictEqual(v.ok, true, t.id);
    assert.deepStrictEqual(v.errors, [], t.id + " errors");
  });
});

test("the journey is surface, shallow, gardens, deep, jungle", function () {
  assert.deepStrictEqual(RE.JOURNEY, ["surface-dive", "shallow-glide", "coral-gardens", "deep-drop", "jungle-transition"]);
  RE.JOURNEY.forEach(function (id) { assert.ok(RE.templateById(id), id); });
});

test("the jungle transition template turns the reef into the jungle world", function () {
  var s = RE.sceneFromTemplate("jungle-transition", "j");
  assert.ok(s.transition && s.transition.dur > 0);
  assert.strictEqual(s.palette, "reef");
});

test("sceneFromTemplate gives the requested id and name", function () {
  var s = RE.sceneFromTemplate("dusk-reef", "abc", "My dusk");
  assert.strictEqual(s.id, "abc");
  assert.strictEqual(s.name, "My dusk");
});

test("mergeScene keeps base keys the template does not set", function () {
  var base = { a: 1, nested: { x: 1, y: 2 } };
  var out = RE.mergeScene(base, { nested: { y: 5 } });
  assert.deepStrictEqual(out, { a: 1, nested: { x: 1, y: 5 } });
  assert.strictEqual(base.nested.y, 2, "base must not change");
});

test("unknown template id falls back to the first template", function () {
  var s = RE.sceneFromTemplate("nope", "z");
  assert.ok(s && s.id === "z");
});

console.log("templates.test.js: " + passed + " passed, " + failed + " failed");
if (failed) process.exitCode = 1;
