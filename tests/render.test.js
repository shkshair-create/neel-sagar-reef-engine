// Node test for js/render.js. Run: node tests/render.test.js
// Pure helpers are checked directly. renderFrame runs against a stub 2D context to catch exceptions.
"use strict";
var assert = require("assert");
var path = require("path");
require(path.join(__dirname, "..", "js", "core.js"));
require(path.join(__dirname, "..", "js", "geo.js"));
require(path.join(__dirname, "..", "js", "render.js"));
require(path.join(__dirname, "..", "js", "templates.js"));
var RE = globalThis.RE;

var passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed += 1; } catch (e) { failed += 1; console.log("FAIL " + name + ": " + e.message); }
}
function close(a, b, msg) { assert.ok(Math.abs(a - b) < 1e-6, (msg || "") + " " + a + " != " + b); }

test("windowAlpha is 0 outside, rises and falls inside", function () {
  assert.strictEqual(RE.windowAlpha(0.5, 1, 3), 0);
  assert.strictEqual(RE.windowAlpha(5, 1, 3), 0);
  assert.ok(RE.windowAlpha(2.5, 1, 3) > 0.9);
  var a = RE.windowAlpha(1.1, 1, 3);
  assert.ok(a > 0 && a < 1);
});

test("cameraAt hits start at p=0 and end at p=1", function () {
  var s = RE.defaultScene("a", "A");
  s.camera = { start: { x: 0.2, y: 0.3, zoom: 1.5 }, end: { x: 0.8, y: 0.6, zoom: 2 }, easing: "linear" };
  var c0 = RE.cameraAt(s, 0), c1 = RE.cameraAt(s, 1);
  close(c0.x, 0.2); close(c0.y, 0.3); close(c0.zoom, 1.5);
  close(c1.x, 0.8); close(c1.y, 0.6); close(c1.zoom, 2);
});

test("worldToScreen and screenToWorld are inverses", function () {
  var cam = { x: 0.4, y: 0.55, zoom: 1.7 };
  [[960, 540], [540, 960], [720, 720]].forEach(function (wh) {
    var W = wh[0], H = wh[1];
    var s = RE.worldToScreen(cam, W, H, 0.2, 0.9);
    var w = RE.screenToWorld(cam, W, H, s.x, s.y);
    close(w.x, 0.2); close(w.y, 0.9);
  });
});

test("routeCurve passes through the first and last control points", function () {
  var pts = [[0.1, 0.2], [0.4, 0.5], [0.7, 0.3], [0.9, 0.8]];
  var c = RE.routeCurve(pts, 10);
  close(c[0][0], 0.1); close(c[0][1], 0.2);
  var last = c[c.length - 1];
  close(last[0], 0.9); close(last[1], 0.8);
  assert.strictEqual(c.length, (pts.length - 1) * 10 + 1);
});

test("routeCurve handles zero and one point", function () {
  assert.strictEqual(RE.routeCurve([], 10).length, 0);
  assert.strictEqual(RE.routeCurve([[0.3, 0.3]], 10).length, 1);
});

test("routeProgress is 0 before the route starts and 1 after it ends", function () {
  var r = { style: "solid", start: 1, dur: 2, points: [[0, 0], [1, 1]] };
  assert.strictEqual(RE.routeProgress(r, 0.5), 0);
  close(RE.routeProgress(r, 10), 1);
  var mid = RE.routeProgress(r, 2);
  assert.ok(mid > 0 && mid < 1);
  assert.strictEqual(RE.routeProgress({ start: 0, dur: 1, points: [[0, 0]] }, 5), 0);
});

test("lifeState is null outside its window and has a heading inside", function () {
  var item = { kind: "turtle", x0: 0.1, y0: 0.5, x1: 0.9, y1: 0.4, start: 1, dur: 4, size: 1, count: 9 };
  assert.strictEqual(RE.lifeState(item, 0.5), null);
  assert.strictEqual(RE.lifeState(item, 6), null);
  var st = RE.lifeState(item, 3);
  assert.ok(st && isFinite(st.heading) && isFinite(st.x) && isFinite(st.y));
  assert.ok(st.x > 0.1 && st.x < 0.9);
});

test("bubble and plankton positions stay on screen", function () {
  for (var i = 0; i < 60; i++) {
    for (var t = 0; t < 20; t += 1.7) {
      var b = RE.bubblePos(i, t);
      assert.ok(b.x >= 0 && b.x <= 1 && b.y >= 0 && b.y <= 1, "bubble " + i + " " + t);
      var p = RE.planktonPos(i, t);
      assert.ok(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1, "plankton " + i + " " + t);
    }
  }
});

test("hudValue and depthAt follow their ranges", function () {
  close(RE.hudValue({ from: 2, to: 6 }, 0), 2);
  close(RE.hudValue({ from: 2, to: 6 }, 1), 6);
  var s = RE.defaultScene("a", "A");
  s.depth = { from: 10, to: 30 };
  close(RE.depthAt(s, 1), 30);
});

test("formatNum rounds whole numbers and keeps one decimal otherwise", function () {
  assert.strictEqual(RE.formatNum(28), "28");
  assert.strictEqual(RE.formatNum(27.5), "27.5");
});

// Stub 2D context: any method returns the stub, measureText returns a width.
function stubCtx() {
  var store = {};
  var stub;
  var noop = function () { return stub; };
  stub = new Proxy({}, {
    get: function (t, k) {
      if (k === "measureText") return function () { return { width: 40 }; };
      if (k === "getImageData") return function () { return { data: new Uint8ClampedArray(4) }; };
      if (k in store) return store[k];
      if (k === Symbol.toPrimitive) return function () { return 0; };
      return noop;
    },
    set: function (t, k, v) { store[k] = v; return true; }
  });
  return stub;
}

test("renderFrame draws every template at several times without throwing", function () {
  var fakeMap = stubCtx();
  var env = { W: 540, H: 960, reduced: false, getMap: function () { return fakeMap; } };
  RE.TEMPLATES.forEach(function (tpl) {
    var proj = { format: RE.FORMAT, version: RE.VERSION, name: "t", aspect: "9:16",
      scenes: [RE.sceneFromTemplate(tpl.id, "s1")] };
    var total = RE.timeline(proj).total;
    [0, total * 0.3, total * 0.7, total].forEach(function (t) {
      RE.renderFrame(stubCtx(), proj, t, env);
    });
  });
});

test("renderFrame runs with reduced motion and with every aspect", function () {
  var proj = { format: RE.FORMAT, version: RE.VERSION, name: "t", aspect: "1:1",
    scenes: RE.JOURNEY.map(function (id, i) { return RE.sceneFromTemplate(id, "s" + i); }) };
  Object.keys(RE.ASPECTS).forEach(function (a) {
    var a2 = RE.ASPECTS[a];
    RE.renderFrame(stubCtx(), Object.assign({}, proj, { aspect: a }), 3.2,
      { W: a2.w, H: a2.h, reduced: true, getMap: function () { return stubCtx(); } });
  });
});

console.log("render.test.js: " + passed + " passed, " + failed + " failed");
if (failed) process.exitCode = 1;
