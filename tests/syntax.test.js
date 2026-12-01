// Checks every shipped file: node --check, plain ES5 style (no arrows, let/const, classes, template
// strings), no Math.random, no network calls, no innerHTML, and no forbidden content words.
// Run: node tests/syntax.test.js
"use strict";
var assert = require("assert");
var fs = require("fs");
var path = require("path");
var cp = require("child_process");

var ROOT = path.join(__dirname, "..");
var JS_DIR = path.join(ROOT, "js");
var files = fs.readdirSync(JS_DIR).filter(function (f) { return /\.js$/.test(f); }).map(function (f) { return path.join(JS_DIR, f); });
files.push(path.join(__dirname, "core.test.js"));

var passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed += 1; } catch (e) { failed += 1; console.log("FAIL " + name + ": " + e.message); }
}

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'])\/\/[^\n]*/g, "$1");
}

files.forEach(function (file) {
  var rel = path.relative(ROOT, file);
  test("node --check " + rel, function () {
    var r = cp.spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
    assert.strictEqual(r.status, 0, r.stderr);
  });
});

var SHIPPED = files.filter(function (f) { return f.indexOf(path.join(JS_DIR, "")) === 0; });
SHIPPED.forEach(function (file) {
  var rel = path.relative(ROOT, file);
  var src = stripComments(fs.readFileSync(file, "utf8"));
  test("ES5 style in " + rel, function () {
    assert.ok(!/=>/.test(src), "arrow function");
    assert.ok(!/\b(let|const)\s+[A-Za-z_$]/.test(src), "let or const");
    assert.ok(!/`/.test(src), "template string");
    assert.ok(!/\bclass\s+[A-Za-z_$]/.test(src), "class");
  });
  test("no network or randomness in " + rel, function () {
    assert.ok(!/Math\.random/.test(src), "Math.random breaks determinism");
    assert.ok(!/\bfetch\s*\(/.test(src), "fetch");
    assert.ok(!/XMLHttpRequest|WebSocket|sendBeacon/.test(src), "network API");
    assert.ok(!/\binnerHTML\b|insertAdjacentHTML|document\.write/.test(src), "HTML string sink");
  });
});

test("no forbidden content words in shipped files or the page", function () {
  var bad = /\b(allah|quran|mosque|ramadan|islam|halal|haram|namaz)\b/i;
  var extra = [path.join(ROOT, "index.html"), path.join(ROOT, "README.md")];
  SHIPPED.concat(extra).forEach(function (file) {
    if (!fs.existsSync(file)) return;
    assert.ok(!bad.test(fs.readFileSync(file, "utf8")), path.relative(ROOT, file));
  });
});

test("index.html links only local files that exist", function () {
  var html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  var re = /(?:src|href)="([^"]+)"/g, m;
  while ((m = re.exec(html))) {
    var ref = m[1];
    if (/^(https?:|mailto:|#)/.test(ref)) continue;
    assert.ok(fs.existsSync(path.join(ROOT, ref)), "missing " + ref);
  }
});

console.log("syntax.test.js: " + passed + " passed, " + failed + " failed");
if (failed) process.exitCode = 1;
