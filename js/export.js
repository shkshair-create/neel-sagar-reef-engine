/* Neel Sagar Reef Engine - MP4 export in the browser.
   Main path: WebCodecs VideoEncoder (H.264) with a fixed 30 fps clock, muxed by js/mp4.js.
   Fallback: MediaRecorder on the canvas in real time, WebM (labelled honestly in the app).
   Video only in v1: no audio track. Plain ES5. */
(function (root) {
  "use strict";

  var RE = root.RE || (root.RE = {});

  var FPS = 30;
  var KEY_EVERY = 15;
  var MAX_SECONDS = 180;
  var CODECS = ["avc1.640028", "avc1.4d0034", "avc1.42001f"];
  var QUALITY = { high: 8000000, low: 5000000 };

  RE.EXPORT = { FPS: FPS, KEY_EVERY: KEY_EVERY, MAX_SECONDS: MAX_SECONDS, CODECS: CODECS, QUALITY: QUALITY };

  RE.MSG = {
    noScene: "Pehle kam se kam ek scene banayein.",
    tooLong: "Video " + MAX_SECONDS + " second se chhota rakhein, phir export karein.",
    fail: "Video bana nahi paaya. Dobara koshish karein, ya chhoti quality chunein.",
    cancelled: "Export rok diya gaya.",
    noCodec: "Is browser mein MP4 encoder nahi mila. Hum WebM bana rahe hain (real time mein, thoda time lagega)."
  };

  RE.webcodecsAvailable = function () {
    return typeof root.VideoEncoder === "function" && typeof root.VideoFrame === "function" &&
      !!(root.RE && root.RE.mp4 && root.RE.mp4.Writer);
  };

  // First H.264 codec the browser says it can encode at this size. Resolves a config or null.
  RE.pickVideoConfig = function (w, h, bitrate) {
    var tries = CODECS.map(function (codec) {
      var cfg = { codec: codec, width: w, height: h, bitrate: bitrate, framerate: FPS, avc: { format: "avc" } };
      return Promise.resolve(root.VideoEncoder.isConfigSupported(cfg))
        .then(function (r) { return r && r.supported ? cfg : null; }, function () { return null; });
    });
    return Promise.all(tries).then(function (list) {
      for (var i = 0; i < list.length; i++) if (list[i]) return list[i];
      return null;
    });
  };

  function delay0() { return new Promise(function (res) { setTimeout(res, 0); }); }
  function delay(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }

  // Frames for the project at 30 fps, rendered at size w x h through the same renderFrame used by the preview.
  // opts: { project, aspect, quality, reduced:false, getMap, onStatus, onProgress, onDone(blob, ext, notes), onError(text) }
  RE.exportProject = function (opts) {
    var ctl = { cancelled: false, cancel: function () { ctl.cancelled = true; } };
    var tl = RE.timeline(opts.project);
    if (!opts.project.scenes.length || tl.total <= 0) { opts.onError(RE.MSG.noScene); return ctl; }
    if (tl.total > MAX_SECONDS) { opts.onError(RE.MSG.tooLong); return ctl; }
    var size = RE.ASPECTS[opts.aspect] || RE.ASPECTS["16:9"];
    var canvas = document.createElement("canvas");
    canvas.width = size.w;
    canvas.height = size.h;
    var ctx = canvas.getContext("2d");
    var env = { W: size.w, H: size.h, reduced: false, getMap: opts.getMap };
    var frames = Math.ceil(tl.total * FPS);
    var bitrate = QUALITY[opts.quality] || QUALITY.high;

    function status(s) { if (opts.onStatus) opts.onStatus(s); }
    function progress(f) { if (opts.onProgress) opts.onProgress(f); }

    if (!RE.webcodecsAvailable()) {
      return recorderFallback(opts, ctl, canvas, ctx, env, tl.total);
    }

    RE.pickVideoConfig(size.w, size.h, bitrate).then(function (cfg) {
      if (!cfg) return recorderFallback(opts, ctl, canvas, ctx, env, tl.total);
      var state = { writer: null, error: null, outIndex: 0 };
      var encoder = new root.VideoEncoder({
        output: function (chunk, meta) {
          if (!state.writer) {
            var desc = meta && meta.decoderConfig ? RE.mp4.bytesOf(meta.decoderConfig.description) : null;
            if (!desc) { state.error = new Error("no avcC"); return; }
            state.writer = new RE.mp4.Writer({ width: size.w, height: size.h, avcC: desc, fragmentSeconds: 1 });
          }
          var bytes = new Uint8Array(chunk.byteLength);
          chunk.copyTo(bytes);
          var ticks = RE.mp4.VIDEO_TIMESCALE / FPS;
          state.writer.addVideo(bytes, chunk.type === "key", state.outIndex * ticks, ticks);
          state.outIndex += 1;
        },
        error: function (e) { state.error = e; }
      });
      encoder.configure(cfg);
      status("Video bana rahe hain...");

      var i = 0;
      var frameUs = Math.round(1e6 / FPS);
      function waitQueue() {
        return encoder.encodeQueueSize > 4 ? delay(8).then(waitQueue) : Promise.resolve();
      }
      function step() {
        if (ctl.cancelled) { try { encoder.close(); } catch (e) { /* already closed */ } return Promise.reject(new Error("cancelled")); }
        if (state.error) return Promise.reject(state.error);
        if (i >= frames) return Promise.resolve();
        RE.renderFrame(ctx, opts.project, i / FPS, env);
        var vf = new root.VideoFrame(canvas, { timestamp: i * frameUs, duration: frameUs });
        encoder.encode(vf, { keyFrame: i % KEY_EVERY === 0 });
        vf.close();
        i += 1;
        if (i % 10 === 0) progress(i / frames);
        return waitQueue().then(delay0).then(step);
      }
      step().then(function () {
        return encoder.flush();
      }).then(function () {
        encoder.close();
        if (state.error || !state.writer) throw state.error || new Error("no output");
        var out = state.writer.finish();
        var blob = new Blob(out.pieces, { type: "video/mp4" });
        progress(1);
        opts.onDone(blob, "mp4", ["Video only, no sound in this version.", "Encoded in your browser. Nothing is uploaded."]);
      }).catch(function (e) {
        try { encoder.close(); } catch (e2) { /* ignore */ }
        if (ctl.cancelled) return opts.onError(RE.MSG.cancelled);
        opts.onError(RE.MSG.fail);
      });
    }).catch(function () {
      opts.onError(RE.MSG.fail);
    });
    return ctl;
  };

  // Real-time fallback with MediaRecorder: plays the timeline once and records the canvas.
  function recorderFallback(opts, ctl, canvas, ctx, env, total) {
    if (!root.MediaRecorder || typeof canvas.captureStream !== "function") {
      opts.onError(RE.MSG.fail);
      return ctl;
    }
    var types = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
    var mime = "";
    for (var k = 0; k < types.length; k++) {
      if (root.MediaRecorder.isTypeSupported && root.MediaRecorder.isTypeSupported(types[k])) { mime = types[k]; break; }
    }
    var stream = canvas.captureStream(FPS);
    var rec = new root.MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: QUALITY.high } : { videoBitsPerSecond: QUALITY.high });
    var chunks = [];
    rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
    rec.onstop = function () {
      if (ctl.cancelled) return opts.onError(RE.MSG.cancelled);
      var blob = new Blob(chunks, { type: "video/webm" });
      opts.onDone(blob, "webm", [RE.MSG.noCodec, "Video only, no sound in this version."]);
    };
    var start = root.performance ? root.performance.now() : Date.now();
    var timer = setInterval(function () {
      var now = (root.performance ? root.performance.now() : Date.now()) - start;
      var t = now / 1000;
      if (ctl.cancelled || t >= total) {
        clearInterval(timer);
        if (rec.state !== "inactive") rec.stop();
        return;
      }
      RE.renderFrame(ctx, opts.project, t, env);
      if (opts.onProgress) opts.onProgress(t / total);
    }, 1000 / FPS);
    rec.start(250);
    return ctl;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = RE;
  }
})(typeof window !== "undefined" ? window : globalThis);
