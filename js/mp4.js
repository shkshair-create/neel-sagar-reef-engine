/* Vendored from quickreel-studio (own MP4 writer, ES5, zero deps). Namespace renamed to RE for Neel Sagar Reef Engine. */
/* Own MP4 writer (from QuickReel Studio) (zero dependencies, ES5).
   Writes a fragmented MP4 (ISO/IEC 14496-12): ftyp, moov (with mvex), then moof + mdat pairs.
   Video samples are H.264 in AVCC form (length-prefixed NAL units, as WebCodecs gives them with avc.format "avc").
   Audio samples are raw AAC-LC frames (as WebCodecs AudioEncoder gives them, no ADTS header).
   Nothing here decodes or encodes; it only lays out bytes. */
(function (root) {
  "use strict";

  var RE = root.RE || (root.RE = {});
  var VIDEO_TRACK = 1;
  var AUDIO_TRACK = 2;
  var VIDEO_TIMESCALE = 90000;

  // ---- byte helpers. Every helper returns a plain array or Uint8Array; cat() joins them. ----
  function cat(parts) {
    var n = 0;
    var i;
    for (i = 0; i < parts.length; i++) n += parts[i].length;
    var out = new Uint8Array(n);
    var pos = 0;
    for (i = 0; i < parts.length; i++) {
      out.set(parts[i], pos);
      pos += parts[i].length;
    }
    return out;
  }

  function u8(v) { return [v & 255]; }
  function u16(v) { return [(v >>> 8) & 255, v & 255]; }
  function u24(v) { return [(v >>> 16) & 255, (v >>> 8) & 255, v & 255]; }
  function u32(v) { return [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]; }
  function u64(v) {
    var hi = Math.floor(v / 4294967296);
    var lo = v - hi * 4294967296;
    return u32(hi).concat(u32(lo));
  }
  function str(s) {
    var out = [];
    for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i) & 255);
    return out;
  }
  function zeros(n) {
    var out = [];
    for (var i = 0; i < n; i++) out.push(0);
    return out;
  }

  function box(type, parts) {
    var payload = cat(parts);
    return cat([u32(payload.length + 8), str(type), payload]);
  }

  function fullBox(type, version, flags, parts) {
    return box(type, [u8(version), u24(flags)].concat(parts));
  }

  // MPEG-4 descriptor: tag, expandable length, body.
  function descriptor(tag, body) {
    var len = body.length;
    var lenBytes = [len & 127];
    len = len >>> 7;
    while (len > 0) {
      lenBytes.unshift((len & 127) | 128);
      len = len >>> 7;
    }
    return cat([u8(tag), lenBytes, body]);
  }

  // ---- boxes ----
  function ftyp() {
    return box("ftyp", [str("isom"), u32(512), str("isom"), str("iso6"), str("avc1"), str("mp41")]);
  }

  var IDENTITY_MATRIX = [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000];

  function matrixBytes() {
    var out = [];
    IDENTITY_MATRIX.forEach(function (v) { out = out.concat(u32(v)); });
    return out;
  }

  function mvhd(nextTrackId) {
    return fullBox("mvhd", 0, 0, [
      u32(0), u32(0), u32(1000), u32(0),
      u32(0x00010000), u16(0x0100), u16(0), u32(0), u32(0),
      matrixBytes(), zeros(24), u32(nextTrackId)
    ]);
  }

  function tkhd(trackId, isVideo, width, height) {
    return fullBox("tkhd", 0, 3, [
      u32(0), u32(0), u32(trackId), u32(0),
      u32(0), u32(0),
      u16(0), u16(0), u16(isVideo ? 0 : 0x0100), u16(0),
      matrixBytes(),
      u32(isVideo ? width * 65536 : 0), u32(isVideo ? height * 65536 : 0)
    ]);
  }

  function mdhd(timescale) {
    return fullBox("mdhd", 0, 0, [u32(0), u32(0), u32(timescale), u32(0), u16(0x55c4), u16(0)]);
  }

  function hdlr(handler, name) {
    return fullBox("hdlr", 0, 0, [u32(0), str(handler), zeros(12), str(name), u8(0)]);
  }

  function dinf() {
    return box("dinf", [fullBox("dref", 0, 0, [u32(1), fullBox("url ", 0, 1, [])])]);
  }

  function emptyTables() {
    return [
      fullBox("stts", 0, 0, [u32(0)]),
      fullBox("stsc", 0, 0, [u32(0)]),
      fullBox("stsz", 0, 0, [u32(0), u32(0)]),
      fullBox("stco", 0, 0, [u32(0)])
    ];
  }

  function avc1Entry(width, height, avcC) {
    return box("avc1", [
      zeros(6), u16(1),
      u16(0), u16(0), zeros(12),
      u16(width), u16(height),
      u32(0x00480000), u32(0x00480000), u32(0),
      u16(1), zeros(32), u16(0x0018), u16(0xffff),
      box("avcC", [avcC])
    ]);
  }

  function esds(trackId, asc, bitrate) {
    var decConfig = descriptor(0x04, cat([
      u8(0x40), u8(0x15), u24(0), u32(bitrate), u32(bitrate),
      descriptor(0x05, asc)
    ]));
    var es = descriptor(0x03, cat([u16(trackId), u8(0), decConfig, descriptor(0x06, [2])]));
    return fullBox("esds", 0, 0, [es]);
  }

  function mp4aEntry(channels, sampleRate, trackId, asc, bitrate) {
    return box("mp4a", [
      zeros(6), u16(1),
      u32(0), u32(0),
      u16(channels), u16(16), u16(0), u16(0),
      u32((sampleRate & 0xffff) * 65536),
      esds(trackId, asc, bitrate)
    ]);
  }

  function videoTrak(cfg) {
    var stsd = fullBox("stsd", 0, 0, [u32(1), avc1Entry(cfg.width, cfg.height, cfg.avcC)]);
    return box("trak", [
      tkhd(VIDEO_TRACK, true, cfg.width, cfg.height),
      box("mdia", [
        mdhd(VIDEO_TIMESCALE),
        hdlr("vide", "VideoHandler"),
        box("minf", [
          fullBox("vmhd", 0, 1, [u16(0), u16(0), u16(0), u16(0)]),
          dinf(),
          box("stbl", [stsd].concat(emptyTables()))
        ])
      ])
    ]);
  }

  function audioTrak(cfg) {
    var stsd = fullBox("stsd", 0, 0, [u32(1), mp4aEntry(cfg.channels, cfg.sampleRate, AUDIO_TRACK, cfg.asc, cfg.bitrate)]);
    return box("trak", [
      tkhd(AUDIO_TRACK, false, 0, 0),
      box("mdia", [
        mdhd(cfg.sampleRate),
        hdlr("soun", "SoundHandler"),
        box("minf", [
          fullBox("smhd", 0, 0, [u16(0), u16(0)]),
          dinf(),
          box("stbl", [stsd].concat(emptyTables()))
        ])
      ])
    ]);
  }

  function trex(trackId) {
    return fullBox("trex", 0, 0, [u32(trackId), u32(1), u32(0), u32(0), u32(0)]);
  }

  function moov(cfg) {
    var parts = [mvhd(cfg.audio ? 3 : 2), videoTrak(cfg)];
    var trexes = [trex(VIDEO_TRACK)];
    if (cfg.audio) {
      parts.push(audioTrak(cfg.audio));
      trexes.push(trex(AUDIO_TRACK));
    }
    parts.push(box("mvex", trexes));
    return box("moov", parts);
  }

  // ---- the writer ----
  // cfg: { width, height, avcC (Uint8Array, from the encoder's decoderConfig.description),
  //        audio: null or { sampleRate, channels, asc (Uint8Array AudioSpecificConfig), bitrate },
  //        fragmentSeconds (default 1) }
  function Mp4Writer(cfg) {
    if (!cfg || !cfg.avcC || !cfg.width || !cfg.height) throw new Error("mp4: video config missing");
    this.cfg = cfg;
    this.hasAudio = !!cfg.audio;
    this.audioRate = this.hasAudio ? cfg.audio.sampleRate : 48000;
    this.fragTicks = (cfg.fragmentSeconds || 1) * VIDEO_TIMESCALE;
    this.pieces = [];
    this.bytes = 0;
    this.vq = [];
    this.aq = [];
    this.vDts = 0;
    this.aDts = 0;
    this.vPending = 0;
    this.seq = 1;
    this.finished = false;
    this.videoSamples = 0;
    this.audioSamples = 0;
    this.emit(cat([ftyp(), moov({
      width: cfg.width,
      height: cfg.height,
      avcC: cfg.avcC,
      audio: this.hasAudio ? {
        sampleRate: cfg.audio.sampleRate,
        channels: cfg.audio.channels,
        asc: cfg.audio.asc,
        bitrate: cfg.audio.bitrate || 192000
      } : null
    })]));
  }

  Mp4Writer.prototype.emit = function (piece) {
    this.pieces.push(piece);
    this.bytes += piece.length;
  };

  // data: Uint8Array (AVCC sample). pts and dur are in 90 kHz ticks. key: true for a sync sample.
  Mp4Writer.prototype.addVideo = function (data, key, pts, dur) {
    if (this.finished) throw new Error("mp4: already finished");
    if (key && this.vPending >= this.fragTicks && this.vq.length) {
      this.flush(this.vDts * this.audioRate / VIDEO_TIMESCALE);
    }
    var dts = this.vDts;
    this.vDts += dur;
    this.vq.push({ data: data, key: !!key, dur: dur, dts: dts, cts: pts - dts });
    this.vPending += dur;
    this.videoSamples += 1;
  };

  // data: Uint8Array (one AAC-LC frame). dur in sample ticks of the audio rate (1024 for AAC-LC).
  Mp4Writer.prototype.addAudio = function (data, dur) {
    if (this.finished) throw new Error("mp4: already finished");
    if (!this.hasAudio) return;
    this.aq.push({ data: data, dur: dur, dts: this.aDts });
    this.aDts += dur;
    this.audioSamples += 1;
  };

  function trunBody(samples, dataOffset, isVideo) {
    var flags = 0x000f01; // data offset, duration, size, flags, composition offset
    var parts = [u32(samples.length), u32(dataOffset >>> 0)];
    samples.forEach(function (s) {
      var sf = (isVideo && !s.key) ? 0x01010000 : 0x02000000;
      parts.push(u32(s.dur), u32(s.data.length), u32(sf), u32(isVideo ? s.cts : 0));
    });
    return fullBox("trun", 1, flags, parts);
  }

  function trafBox(trackId, baseDts, samples, dataOffset, isVideo) {
    return box("traf", [
      fullBox("tfhd", 0, 0x020000, [u32(trackId)]),
      fullBox("tfdt", 1, 0, [u64(baseDts)]),
      trunBody(samples, dataOffset, isVideo)
    ]);
  }

  function moofBox(seq, vSamples, vBase, aSamples, aBase, offsets) {
    var trafs = [];
    if (vSamples.length) trafs.push(trafBox(VIDEO_TRACK, vBase, vSamples, offsets.video, true));
    if (aSamples.length) trafs.push(trafBox(AUDIO_TRACK, aBase, aSamples, offsets.audio, false));
    return box("moof", [fullBox("mfhd", 0, 0, [u32(seq)])].concat(trafs));
  }

  // limit (optional): audio samples with dts >= limit (in audio sample ticks) stay queued for a later fragment.
  Mp4Writer.prototype.flush = function (limit) {
    var vs = this.vq;
    var as = this.aq;
    if (limit !== undefined) {
      var take = 0;
      while (take < as.length && as[take].dts < limit) take += 1;
      as = as.slice(0, take);
      this.aq = this.aq.slice(take);
    } else {
      this.aq = [];
    }
    if (!vs.length && !as.length) return;
    var vBase = vs.length ? vs[0].dts : this.vDts;
    var aBase = as.length ? as[0].dts : this.aDts;
    var vBytes = 0;
    var aBytes = 0;
    vs.forEach(function (s) { vBytes += s.data.length; });
    as.forEach(function (s) { aBytes += s.data.length; });

    // The moof size does not depend on the offset values, so measure it first, then fill them in.
    var probe = moofBox(this.seq, vs, vBase, as, aBase, { video: 0, audio: 0 });
    var moofSize = probe.length;
    var offsets = {
      video: moofSize + 8,
      audio: moofSize + 8 + (vs.length ? vBytes : 0)
    };
    var moof = moofBox(this.seq, vs, vBase, as, aBase, offsets);
    this.seq += 1;
    var mdatHeader = cat([u32(vBytes + aBytes + 8), str("mdat")]);
    this.emit(moof);
    this.emit(mdatHeader);
    vs.forEach(function (s) { this.emit(s.data); }, this);
    as.forEach(function (s) { this.emit(s.data); }, this);
    this.vq = [];
    this.vPending = 0;
  };

  // Writes whatever is still pending. Returns { pieces: [Uint8Array], bytes: total length }.
  Mp4Writer.prototype.finish = function () {
    if (this.finished) return { pieces: this.pieces, bytes: this.bytes };
    this.flush();
    this.finished = true;
    return { pieces: this.pieces, bytes: this.bytes };
  };

  // Joins pieces into one Uint8Array (use for tests and small files; big files go straight to a Blob).
  Mp4Writer.prototype.toBytes = function () {
    return cat(this.pieces);
  };

  // ---- helpers for the encoder output ----
  // WebCodecs gives the AVCDecoderConfigurationRecord (avcC) in decoderConfig.description.
  function bytesOf(desc) {
    if (!desc) return null;
    if (desc instanceof Uint8Array) return new Uint8Array(desc);
    if (desc.buffer && desc.byteLength !== undefined) return new Uint8Array(desc.buffer, desc.byteOffset || 0, desc.byteLength).slice();
    if (desc instanceof ArrayBuffer) return new Uint8Array(desc.slice(0));
    return null;
  }

  // AAC-LC 48 kHz stereo AudioSpecificConfig, used when the encoder does not give one.
  var DEFAULT_ASC = new Uint8Array([0x11, 0x90]);

  RE.mp4 = {
    Writer: Mp4Writer,
    bytesOf: bytesOf,
    DEFAULT_ASC: DEFAULT_ASC,
    VIDEO_TIMESCALE: VIDEO_TIMESCALE,
    TRACKS: { video: VIDEO_TRACK, audio: AUDIO_TRACK }
  };

  var api = RE.mp4;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
