// Node test for js/geo.js. Run: node tests/geo.test.js
"use strict";
var assert = require("assert");
var path = require("path");
require(path.join(__dirname, "..", "js", "core.js"));
require(path.join(__dirname, "..", "js", "geo.js"));
var RE = globalThis.RE;

var passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed += 1; } catch (e) { failed += 1; console.log("FAIL " + name + ": " + e.message); }
}

test("hash is deterministic and in 0..1", function () {
  for (var i = 0; i < 500; i++) {
    var h = RE.hash(i);
    assert.ok(h >= 0 && h < 1, "out of range at " + i);
    assert.strictEqual(h, RE.hash(i));
  }
});

test("terrain is the same for the same seed and differs for another seed", function () {
  var a = RE.terrain(11, 3, 64), b = RE.terrain(11, 3, 64), c = RE.terrain(12, 3, 64);
  assert.strictEqual(a.n, 64);
  assert.strictEqual(a.data.length, 64 * 64);
  assert.deepStrictEqual(Array.from(a.data), Array.from(b.data));
  assert.notDeepStrictEqual(Array.from(a.data), Array.from(c.data));
});

test("terrain has land and sea for typical seeds", function () {
  [11, 23, 37, 51, 63].forEach(function (seed) {
    var g = RE.terrain(seed, 3, 64);
    var land = 0;
    for (var i = 0; i < g.data.length; i++) if (g.data[i] > 0) land += 1;
    var frac = land / g.data.length;
    assert.ok(frac > 0.02 && frac < 0.7, "seed " + seed + " land fraction " + frac);
  });
});

test("hillshade returns a value per cell", function () {
  var g = RE.terrain(5, 2, 48);
  var shade = RE.hillshade(g);
  assert.strictEqual(shade.length, g.data.length);
  for (var i = 0; i < shade.length; i++) assert.ok(isFinite(shade[i]));
});

test("contourSegments returns finite coordinate groups of four", function () {
  var g = RE.terrain(7, 3, 64);
  var seg = RE.contourSegments(g, -0.1);
  assert.strictEqual(seg.length % 4, 0);
  for (var i = 0; i < seg.length; i++) assert.ok(isFinite(seg[i]));
});

test("paintMap returns RGBA pixels of size S x S for both palettes", function () {
  var g = RE.terrain(9, 2, 64);
  var shade = RE.hillshade(g);
  RE.PALETTE_NAMES.forEach(function (pal) {
    var px = RE.paintMap(g, shade, 64, pal);
    assert.strictEqual(px.length, 64 * 64 * 4, pal);
    var nonZero = 0;
    for (var i = 0; i < px.length; i += 4) if (px[i + 3] === 255) nonZero += 1;
    assert.strictEqual(nonZero, 64 * 64, pal + " should be opaque");
  });
});

test("palette names are reef and jungle", function () {
  assert.deepStrictEqual(RE.PALETTE_NAMES.slice().sort(), ["jungle", "reef"]);
});

test("coralDots gives the requested count with finite positions", function () {
  var dots = RE.coralDots(3, 40);
  assert.strictEqual(dots.length, 40);
  dots.forEach(function (d) {
    assert.ok(isFinite(d.x) && isFinite(d.y));
  });
});

console.log("geo.test.js: " + passed + " passed, " + failed + " failed");
if (failed) process.exitCode = 1;
