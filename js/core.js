/* Neel Sagar Reef Engine - core data model (pure, no DOM).
   Scene JSON v1: validation, clamping, timeline math, undo history, small helpers.
   Plain ES5, no libraries. Works in the browser and in Node (tests). */
(function (root) {
  "use strict";

  var RE = root.RE || (root.RE = {});

  RE.FORMAT = "neel-sagar-reef-engine";
  RE.VERSION = 1;

  // Hard caps. Validation clamps to these; the renderer relies on them for frame cost.
  RE.LIMITS = {
    scenes: 24,
    duration: [1, 60],
    pins: 20,
    zones: 12,
    routePoints: 60,
    life: 12,
    plates: 8,
    bubbles: 60,
    plankton: 120,
    particlesTotal: 180,
    islands: [1, 8],
    depth: [0, 60],
    lifeSize: [0.5, 2],
    schoolCount: [3, 24],
    hud: 3,
    textLen: 80,
    nameLen: 60,
    historySteps: 100
  };

  RE.ASPECTS = {
    "16:9": { w: 1920, h: 1080, preview: [960, 540], label: "16:9 (YouTube, desktop)" },
    "9:16": { w: 1080, h: 1920, preview: [540, 960], label: "9:16 (Reels, Status, Shorts)" },
    "1:1": { w: 1080, h: 1080, preview: [720, 720], label: "1:1 (square post)" },
    "4:5": { w: 1080, h: 1350, preview: [720, 900], label: "4:5 (feed portrait)" }
  };

  RE.ATMOSPHERES = ["day", "dusk", "night"];
  RE.PALETTES = ["reef", "jungle"];
  RE.EASINGS = ["smooth", "linear", "out"];
  RE.ROUTE_STYLES = ["solid", "dashed", "glowing", "animated"];
  RE.LIFE_KINDS = ["turtle", "school", "manta"];

  // ---------- small math helpers ----------
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  RE.isNum = isNum;

  RE.clamp = function (v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); };
  RE.lerp = function (a, b, t) { return a + (b - a) * t; };
  RE.smooth = function (t) { t = RE.clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  // Camera/element easing. "smooth" is cinematic smoothstep, "out" is cubic ease-out, "linear" is linear.
  RE.ease = function (p, kind) {
    p = RE.clamp(p, 0, 1);
    if (kind === "linear") return p;
    if (kind === "out") { var q = 1 - p; return 1 - q * q * q; }
    return RE.smooth(p);
  };

  // Deterministic PRNG (mulberry32). Same seed gives the same sequence on every device.
  RE.rng = function (seed) {
    var s = (Math.floor(seed) | 0) >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // Plain text for labels: strips control characters, trims and cuts to max length. Never HTML.
  RE.cleanText = function (v, max, fallback) {
    if (v === null || v === undefined) return fallback || "";
    var s = String(v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
    if (s.length > max) s = s.slice(0, max);
    return s || (fallback || "");
  };

  function cleanNum(v, lo, hi, def) {
    var n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
    if (!isNum(n)) return def;
    return RE.clamp(n, lo, hi);
  }
  RE.cleanNum = cleanNum;

  function cleanInt(v, lo, hi, def) {
    var n = cleanNum(v, lo, hi, def);
    return Math.round(n);
  }

  function cleanEnum(v, list, def) {
    return list.indexOf(v) >= 0 ? v : def;
  }

  function cleanColor(v, def) {
    return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : def;
  }

  // ---------- defaults ----------
  RE.defaultScene = function (id, name) {
    return {
      id: id,
      name: name || "Scene",
      duration: 6,
      atmosphere: "day",
      palette: "reef",
      surface: false,
      seed: 7,
      islands: 3,
      depth: { from: 0, to: 30, meter: true },
      camera: {
        start: { x: 0.5, y: 0.5, zoom: 1 },
        end: { x: 0.5, y: 0.5, zoom: 1.2 },
        easing: "smooth"
      },
      pins: [],
      zones: [],
      route: { style: "animated", start: 0.3, dur: 3, points: [] },
      life: [],
      particles: { bubbles: 20, plankton: 40 },
      rays: 0.4,
      hud: { show: false, rows: [] },
      plates: [],
      title: { text: "", sub: "", start: 0, dur: 2.5 },
      transition: null
    };
  };

  RE.defaultProject = function (name) {
    return {
      format: RE.FORMAT,
      version: RE.VERSION,
      name: name || "My reef",
      aspect: "16:9",
      scenes: [RE.defaultScene("scene-1", "Scene 1")]
    };
  };

  // ---------- validation ----------
  // Returns { ok, project, errors }. Always builds a fresh object; unknown keys are dropped.
  // Bad values are clamped or replaced by defaults and reported in `errors` only when the file is unusable.
  RE.validate = function (raw) {
    var errors = [];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { ok: false, project: null, errors: ["File ek JSON object nahi hai."] };
    }
    if (raw.format !== RE.FORMAT) {
      return { ok: false, project: null, errors: ["Yeh file Neel Sagar Reef Engine ki nahi lagti (format mismatch)."] };
    }
    if (raw.version !== RE.VERSION) {
      return { ok: false, project: null, errors: ["Version " + raw.version + " abhi support nahi hai. Version 1 chahiye."] };
    }
    if (!Array.isArray(raw.scenes) || raw.scenes.length === 0) {
      return { ok: false, project: null, errors: ["Koi scene nahi mila. scenes ek list honi chahiye."] };
    }
    if (raw.scenes.length > RE.LIMITS.scenes) {
      return { ok: false, project: null, errors: ["Maximum " + RE.LIMITS.scenes + " scenes allowed hain."] };
    }
    var project = {
      format: RE.FORMAT,
      version: RE.VERSION,
      name: RE.cleanText(raw.name, RE.LIMITS.nameLen, "My reef"),
      aspect: cleanEnum(raw.aspect, Object.keys(RE.ASPECTS), "16:9"),
      scenes: []
    };
    var used = {};
    raw.scenes.forEach(function (s, i) {
      var scene = cleanScene(s, i, errors);
      var base = scene.id, k = 2;
      while (used[scene.id]) { scene.id = base + "-" + k; k += 1; }
      used[scene.id] = true;
      project.scenes.push(scene);
    });
    return { ok: true, project: project, errors: errors };
  };

  function cleanScene(s, i, errors) {
    s = s && typeof s === "object" ? s : {};
    var d = RE.defaultScene("scene-" + (i + 1), "Scene " + (i + 1));
    var id = typeof s.id === "string" ? s.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) : "";
    var out = {
      id: id || d.id,
      name: RE.cleanText(s.name, RE.LIMITS.nameLen, d.name),
      duration: cleanNum(s.duration, RE.LIMITS.duration[0], RE.LIMITS.duration[1], d.duration),
      atmosphere: cleanEnum(s.atmosphere, RE.ATMOSPHERES, d.atmosphere),
      palette: cleanEnum(s.palette, RE.PALETTES, d.palette),
      surface: s.surface === true,
      seed: cleanInt(s.seed, 0, 99999, d.seed),
      islands: cleanInt(s.islands, RE.LIMITS.islands[0], RE.LIMITS.islands[1], d.islands),
      depth: cleanDepth(s.depth, d.depth),
      camera: cleanCamera(s.camera, d.camera),
      pins: arr(s.pins, RE.LIMITS.pins).map(function (p) {
        return { x: cleanNum(p.x, 0, 1, 0.5), y: cleanNum(p.y, 0, 1, 0.5), label: RE.cleanText(p.label, RE.LIMITS.textLen, ""), start: cleanNum(p.start, 0, 120, 0) };
      }),
      zones: arr(s.zones, RE.LIMITS.zones).map(function (z) {
        return {
          x: cleanNum(z.x, 0, 1, 0.5), y: cleanNum(z.y, 0, 1, 0.5), r: cleanNum(z.r, 0.01, 0.4, 0.08),
          label: RE.cleanText(z.label, RE.LIMITS.textLen, ""), color: cleanColor(z.color, "#5ff2e0"),
          start: cleanNum(z.start, 0, 120, 0)
        };
      }),
      route: cleanRoute(s.route, d.route),
      life: arr(s.life, RE.LIMITS.life).map(function (l) {
        return {
          kind: cleanEnum(l.kind, RE.LIFE_KINDS, "turtle"),
          x0: cleanNum(l.x0, 0, 1, 0.3), y0: cleanNum(l.y0, 0, 1, 0.5),
          x1: cleanNum(l.x1, 0, 1, 0.7), y1: cleanNum(l.y1, 0, 1, 0.5),
          start: cleanNum(l.start, 0, 120, 0), dur: cleanNum(l.dur, 0.2, 120, 4),
          size: cleanNum(l.size, RE.LIMITS.lifeSize[0], RE.LIMITS.lifeSize[1], 1),
          count: cleanInt(l.count, RE.LIMITS.schoolCount[0], RE.LIMITS.schoolCount[1], 9)
        };
      }),
      particles: cleanParticles(s.particles, d.particles),
      rays: cleanNum(s.rays, 0, 1, d.rays),
      hud: cleanHud(s.hud),
      plates: arr(s.plates, RE.LIMITS.plates).map(function (p) {
        return {
          text: RE.cleanText(p.text, RE.LIMITS.textLen, ""), x: cleanNum(p.x, 0, 1, 0.5), y: cleanNum(p.y, 0, 1, 0.5),
          start: cleanNum(p.start, 0, 120, 0), dur: cleanNum(p.dur, 0.2, 120, 2.5)
        };
      }).filter(function (p) { return p.text.length > 0; }),
      title: cleanTitle(s.title),
      transition: cleanTransition(s.transition)
    };
    if (!id && s.id !== undefined) errors.push("Scene " + (i + 1) + " ka id theek nahi tha, naya id diya.");
    return out;
  }

  function arr(v, max) {
    return Array.isArray(v) ? v.slice(0, max).filter(function (x) { return x && typeof x === "object"; }) : [];
  }

  function cleanDepth(v, d) {
    v = v && typeof v === "object" ? v : {};
    var from = cleanNum(v.from, RE.LIMITS.depth[0], RE.LIMITS.depth[1], d.from);
    var to = cleanNum(v.to, RE.LIMITS.depth[0], RE.LIMITS.depth[1], d.to);
    return { from: from, to: to, meter: v.meter !== false };
  }

  function cleanPoint(p, d) {
    p = p && typeof p === "object" ? p : {};
    return { x: cleanNum(p.x, 0, 1, d.x), y: cleanNum(p.y, 0, 1, d.y), zoom: cleanNum(p.zoom, 1, 6, d.zoom) };
  }

  function cleanCamera(v, d) {
    v = v && typeof v === "object" ? v : {};
    return {
      start: cleanPoint(v.start, d.start),
      end: cleanPoint(v.end, d.end),
      easing: cleanEnum(v.easing, RE.EASINGS, d.easing)
    };
  }

  function cleanRoute(v, d) {
    v = v && typeof v === "object" ? v : {};
    var pts = Array.isArray(v.points) ? v.points.slice(0, RE.LIMITS.routePoints) : [];
    var clean = [];
    pts.forEach(function (p) {
      if (Array.isArray(p) && p.length >= 2 && isNum(p[0]) && isNum(p[1])) {
        clean.push([RE.clamp(p[0], 0, 1), RE.clamp(p[1], 0, 1)]);
      }
    });
    return {
      style: cleanEnum(v.style, RE.ROUTE_STYLES, d.style),
      start: cleanNum(v.start, 0, 120, d.start),
      dur: cleanNum(v.dur, 0.2, 120, d.dur),
      points: clean
    };
  }

  function cleanParticles(v, d) {
    v = v && typeof v === "object" ? v : {};
    var bubbles = cleanInt(v.bubbles, 0, RE.LIMITS.bubbles, d.bubbles);
    var plankton = cleanInt(v.plankton, 0, RE.LIMITS.plankton, d.plankton);
    // Total on-screen particle cap. Plankton gives way first.
    if (bubbles + plankton > RE.LIMITS.particlesTotal) plankton = RE.LIMITS.particlesTotal - bubbles;
    return { bubbles: bubbles, plankton: Math.max(0, plankton) };
  }

  function cleanHud(v) {
    v = v && typeof v === "object" ? v : {};
    var rows = arr(v.rows, RE.LIMITS.hud).map(function (r) {
      return {
        label: RE.cleanText(r.label, 24, "Value"),
        from: cleanNum(r.from, -1000, 1000, 0),
        to: cleanNum(r.to, -1000, 1000, 0),
        unit: RE.cleanText(r.unit, 8, "")
      };
    });
    return { show: v.show === true, rows: rows };
  }

  function cleanTitle(v) {
    v = v && typeof v === "object" ? v : {};
    return {
      text: RE.cleanText(v.text, RE.LIMITS.textLen, ""),
      sub: RE.cleanText(v.sub, RE.LIMITS.textLen, ""),
      start: cleanNum(v.start, 0, 120, 0),
      dur: cleanNum(v.dur, 0.2, 120, 2.5)
    };
  }

  function cleanTransition(v) {
    if (!v || typeof v !== "object") return null;
    return { start: cleanNum(v.start, 0, 120, 1), dur: cleanNum(v.dur, 0.2, 120, 2) };
  }

  // ---------- timeline ----------
  // Returns { starts: [seconds], total: seconds } for the scene list.
  RE.timeline = function (project) {
    var starts = [];
    var t = 0;
    (project.scenes || []).forEach(function (s) {
      starts.push(t);
      t += s.duration;
    });
    return { starts: starts, total: t };
  };

  // Which scene is on screen at global time t, and its local time/progress.
  RE.sceneAt = function (project, t) {
    var tl = RE.timeline(project);
    var n = project.scenes.length;
    if (!n) return null;
    var index = n - 1;
    for (var i = 0; i < n; i++) {
      var end = tl.starts[i] + project.scenes[i].duration;
      if (t < end) { index = i; break; }
    }
    var scene = project.scenes[index];
    var local = RE.clamp(t - tl.starts[index], 0, scene.duration);
    return { index: index, scene: scene, local: local, progress: local / scene.duration, total: tl.total };
  };

  // ---------- helpers for editing ----------
  RE.cloneProject = function (p) { return JSON.parse(JSON.stringify(p)); };

  RE.toJSON = function (project) { return JSON.stringify(project, null, 2) + "\n"; };

  RE.parseJSON = function (text) {
    try {
      var s = String(text);
      if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1);
      return { ok: true, value: JSON.parse(s) };
    } catch (e) {
      return { ok: false, error: "JSON padha nahi gaya. File poori ya sahi hai ya nahi, check karein." };
    }
  };

  RE.newId = function (prefix, list) {
    var n = list.length + 1;
    var taken = {};
    list.forEach(function (s) { taken[s.id] = true; });
    while (taken[prefix + "-" + n]) n += 1;
    return prefix + "-" + n;
  };

  // Snapshot history for undo/redo. Stores JSON strings so later edits cannot change old snapshots.
  RE.History = function (limit) {
    this.limit = limit || RE.LIMITS.historySteps;
    this.items = [];
    this.index = -1;
  };
  RE.History.prototype.push = function (project) {
    var snap = JSON.stringify(project);
    if (this.index >= 0 && this.items[this.index] === snap) return false;
    this.items = this.items.slice(0, this.index + 1);
    this.items.push(snap);
    if (this.items.length > this.limit) this.items.shift();
    this.index = this.items.length - 1;
    return true;
  };
  RE.History.prototype.canUndo = function () { return this.index > 0; };
  RE.History.prototype.canRedo = function () { return this.index >= 0 && this.index < this.items.length - 1; };
  RE.History.prototype.undo = function () {
    if (!this.canUndo()) return null;
    this.index -= 1;
    return JSON.parse(this.items[this.index]);
  };
  RE.History.prototype.redo = function () {
    if (!this.canRedo()) return null;
    this.index += 1;
    return JSON.parse(this.items[this.index]);
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = RE;
  }
})(typeof window !== "undefined" ? window : globalThis);
