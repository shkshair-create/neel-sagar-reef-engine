// Node test for js/mp4.js (own MP4 writer, copied from QuickReel Studio).
// Builds a small video-only file from synthetic AVCC samples and walks the box tree.
// Run: node tests/mp4.test.js
"use strict";
var assert = require("assert");
var path = require("path");
require(path.join(__dirname, "..", "js", "core.js"));
require(path.join(__dirname, "..", "js", "mp4.js"));
var mp4 = globalThis.RE.mp4;

var passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed += 1; } catch (e) { failed += 1; console.log("FAIL " + name + ": " + e.message); }
}

var SPS = [0x67, 0x64, 0x00, 0x1f, 0xac, 0xd9, 0x40, 0x3c, 0x01, 0x13, 0xf2, 0xa0];
var PPS = [0x68, 0xeb, 0xe3, 0xcb, 0x22, 0xc0];
var AVCC = new Uint8Array([1, 0x64, 0x00, 0x1f, 0xff, 0xe1, 0, SPS.length].concat(SPS, [1, 0, PPS.length], PPS));

function avccSample(size, fill) {
  var out = new Uint8Array(size + 4);
  out[0] = (size >>> 24) & 255; out[1] = (size >>> 16) & 255; out[2] = (size >>> 8) & 255; out[3] = size & 255;
  for (var i = 4; i < out.length; i++) out[i] = (fill + i) & 255;
  return out;
}

var CONTAINERS = { moov: 1, trak: 1, mdia: 1, minf: 1, stbl: 1, mvex: 1, moof: 1, traf: 1, edts: 1, dinf: 1, udta: 1 };
function readBoxes(buf, start, end) {
  var out = [];
  var pos = start;
  while (pos < end) {
    var size = (buf[pos] << 24 | buf[pos + 1] << 16 | buf[pos + 2] << 8 | buf[pos + 3]) >>> 0;
    var type = String.fromCharCode(buf[pos + 4], buf[pos + 5], buf[pos + 6], buf[pos + 7]);
    assert.ok(size >= 8, "box " + type + " size " + size);
    assert.ok(pos + size <= end, "box " + type + " overruns its parent");
    var box = { type: type, size: size, start: pos };
    if (CONTAINERS[type]) box.children = readBoxes(buf, pos + 8, pos + size);
    out.push(box);
    pos += size;
  }
  assert.strictEqual(pos, end, "boxes do not fill the parent");
  return out;
}
function find(list, type) {
  for (var i = 0; i < list.length; i++) if (list[i].type === type) return list[i];
  throw new Error("no box " + type);
}

function build(frames) {
  var w = new mp4.Writer({ width: 1080, height: 1920, avcC: AVCC, fragmentSeconds: 1 });
  var dur = 3000; // 30 fps in 90 kHz ticks
  for (var i = 0; i < frames; i++) w.addVideo(avccSample(200 + (i % 7) * 10, i), i % 15 === 0, i * dur, dur);
  w.finish();
  return w.toBytes();
}

test("file starts with ftyp and has moov and mdat", function () {
  var buf = build(20);
  var boxes = readBoxes(buf, 0, buf.length);
  assert.strictEqual(boxes[0].type, "ftyp");
  assert.strictEqual(String.fromCharCode(buf[8], buf[9], buf[10], buf[11]), "isom");
  find(boxes, "moov");
  find(boxes, "moof");
  find(boxes, "mdat");
});

test("the avcC from the encoder is written into the sample description", function () {
  var buf = build(3);
  var found = false;
  for (var i = 0; i + 4 <= buf.length; i++) {
    if (buf[i] === 0x61 && buf[i + 1] === 0x76 && buf[i + 2] === 0x63 && buf[i + 3] === 0x43) { found = true; break; }
  }
  assert.ok(found, "avcC box missing");
});

test("the box tree fills the file exactly", function () {
  var buf = build(40);
  var boxes = readBoxes(buf, 0, buf.length);
  var total = boxes.reduce(function (n, b) { return n + b.size; }, 0);
  assert.strictEqual(total, buf.length);
});

test("bytesOf copies a typed array or ArrayBuffer and returns null for nothing", function () {
  assert.strictEqual(mp4.bytesOf(null), null);
  var src = new Uint8Array([1, 2, 3]);
  var copy = mp4.bytesOf(src);
  assert.deepStrictEqual(Array.from(copy), [1, 2, 3]);
  copy[0] = 9;
  assert.strictEqual(src[0], 1);
  assert.deepStrictEqual(Array.from(mp4.bytesOf(src.buffer)), [1, 2, 3]);
});

test("the export track timescale is 90 kHz", function () {
  assert.strictEqual(mp4.VIDEO_TIMESCALE, 90000);
});

console.log("mp4.test.js: " + passed + " passed, " + failed + " failed");
if (failed) process.exitCode = 1;
