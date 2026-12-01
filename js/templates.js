/* Neel Sagar Reef Engine - starter templates (invented, illustrative geography).
   Each template returns a plain override object that is merged onto RE.defaultScene(). */
(function (root) {
  "use strict";

  var RE = root.RE || (root.RE = {});

  function merge(base, over) {
    if (!over || typeof over !== "object" || Array.isArray(over)) return over;
    var out = {};
    var k;
    for (k in base) if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = base[k];
    for (k in over) if (Object.prototype.hasOwnProperty.call(over, k)) {
      out[k] = (over[k] && typeof over[k] === "object" && !Array.isArray(over[k]) && base[k] && typeof base[k] === "object")
        ? merge(base[k], over[k]) : over[k];
    }
    return out;
  }
  RE.mergeScene = merge;

  var T = [
    {
      id: "surface-dive",
      name: "Surface to reef",
      note: "Sun on the water, then a slow dive down to the reef.",
      scene: {
        name: "Surface dive", duration: 7, surface: true, seed: 11, islands: 3, rays: 0.6,
        depth: { from: 0, to: 8 },
        camera: { start: { x: 0.5, y: 0.02, zoom: 1 }, end: { x: 0.5, y: 0.3, zoom: 1.8 }, easing: "smooth" },
        particles: { bubbles: 30, plankton: 30 },
        title: { text: "Neel Sagar", sub: "Surface to reef", start: 0.5, dur: 3 },
        hud: { show: true, rows: [{ label: "Tide", from: 0.8, to: 1.6, unit: "m" }, { label: "Temp", from: 28.5, to: 27.2, unit: "C" }] }
      }
    },
    {
      id: "shallow-glide",
      name: "Shallow reef glide",
      note: "Clear turquoise shallows with a slow pan.",
      scene: {
        name: "Shallow glide", duration: 6, atmosphere: "day", seed: 23, islands: 4, rays: 0.5,
        depth: { from: 8, to: 14 },
        camera: { start: { x: 0.2, y: 0.4, zoom: 1.1 }, end: { x: 0.8, y: 0.45, zoom: 1.2 }, easing: "smooth" },
        plates: [{ text: "Reef starts here", x: 0.5, y: 0.15, start: 1, dur: 3 }],
        route: { style: "animated", start: 0.5, dur: 4, points: [[0.15, 0.3], [0.4, 0.45], [0.7, 0.4], [0.88, 0.6]] },
        life: [{ kind: "turtle", x0: 0.1, y0: 0.6, x1: 0.6, y1: 0.55, start: 2, dur: 4, size: 1, count: 9 }]
      }
    },
    {
      id: "coral-gardens",
      name: "Coral gardens",
      note: "Glow zones over the coral with a school of fish.",
      scene: {
        name: "Coral gardens", duration: 7, atmosphere: "day", seed: 37, islands: 5, rays: 0.4,
        depth: { from: 14, to: 22 },
        camera: { start: { x: 0.3, y: 0.5, zoom: 1.3 }, end: { x: 0.65, y: 0.55, zoom: 1.6 }, easing: "smooth" },
        zones: [{ x: 0.35, y: 0.45, r: 0.12, label: "Coral garden", color: "#5ff2e0", start: 0.5 }, { x: 0.7, y: 0.6, r: 0.1, label: "Fish corner", color: "#ffb36b", start: 1.5 }],
        life: [{ kind: "school", x0: 0.2, y0: 0.7, x1: 0.8, y1: 0.35, start: 1, dur: 5, size: 1, count: 14 }],
        particles: { bubbles: 25, plankton: 60 }
      }
    },
    {
      id: "deep-drop",
      name: "Deep drop-off",
      note: "The seabed falls away. Depth meter climbs and the light fades.",
      scene: {
        name: "Deep drop-off", duration: 8, atmosphere: "dusk", seed: 51, islands: 2, rays: 0.2,
        depth: { from: 22, to: 55 },
        camera: { start: { x: 0.5, y: 0.25, zoom: 1.2 }, end: { x: 0.5, y: 0.75, zoom: 1.9 }, easing: "linear" },
        life: [{ kind: "manta", x0: 0.85, y0: 0.4, x1: 0.15, y1: 0.55, start: 1, dur: 6, size: 1.2, count: 1 }],
        plates: [{ text: "Light fades here", x: 0.5, y: 0.85, start: 3, dur: 3 }],
        hud: { show: true, rows: [{ label: "Depth", from: 22, to: 55, unit: "m" }, { label: "Current", from: 0.4, to: 1.1, unit: "kn" }] }
      }
    },
    {
      id: "manta-flyby",
      name: "Manta flyby",
      note: "A manta glides across the frame with a route trace.",
      scene: {
        name: "Manta flyby", duration: 6, atmosphere: "day", seed: 63, islands: 3,
        camera: { start: { x: 0.4, y: 0.5, zoom: 1 }, end: { x: 0.6, y: 0.5, zoom: 1.3 }, easing: "out" },
        life: [{ kind: "manta", x0: 0.1, y0: 0.35, x1: 0.9, y1: 0.45, start: 0.5, dur: 5, size: 1.4, count: 1 }],
        route: { style: "glowing", start: 0.5, dur: 4, points: [[0.1, 0.35], [0.4, 0.3], [0.9, 0.45]] }
      }
    },
    {
      id: "turtle-crossing",
      name: "Turtle crossing",
      note: "A turtle swims across the reef with a dashed route.",
      scene: {
        name: "Turtle crossing", duration: 6, atmosphere: "day", seed: 77, islands: 4,
        camera: { start: { x: 0.45, y: 0.5, zoom: 1.1 }, end: { x: 0.55, y: 0.5, zoom: 1.4 }, easing: "smooth" },
        life: [{ kind: "turtle", x0: 0.15, y0: 0.55, x1: 0.85, y1: 0.45, start: 0.5, dur: 5, size: 1.3, count: 1 }],
        route: { style: "dashed", start: 0.5, dur: 4, points: [[0.15, 0.55], [0.5, 0.5], [0.85, 0.45]] }
      }
    },
    {
      id: "fish-school",
      name: "Fish school",
      note: "A big school moving in a loop of the frame.",
      scene: {
        name: "Fish school", duration: 6, atmosphere: "day", seed: 89, islands: 3,
        life: [{ kind: "school", x0: 0.2, y0: 0.3, x1: 0.8, y1: 0.7, start: 0.3, dur: 5, size: 1.2, count: 22 }],
        particles: { bubbles: 15, plankton: 80 }
      }
    },
    {
      id: "dusk-reef",
      name: "Dusk reef",
      note: "Warm evening light over the reef and a gentle zoom.",
      scene: {
        name: "Dusk reef", duration: 6, atmosphere: "dusk", seed: 101, islands: 4,
        camera: { start: { x: 0.5, y: 0.5, zoom: 1.0 }, end: { x: 0.5, y: 0.5, zoom: 1.4 }, easing: "smooth" },
        zones: [{ x: 0.5, y: 0.5, r: 0.15, label: "Evening glow", color: "#ff9a6b", start: 0 }]
      }
    },
    {
      id: "night-glow",
      name: "Night plankton glow",
      note: "Dark water with glowing plankton and bubbles.",
      scene: {
        name: "Night glow", duration: 6, atmosphere: "night", seed: 113, islands: 3, rays: 0,
        zones: [{ x: 0.4, y: 0.5, r: 0.1, label: "Plankton", color: "#7ff7e6", start: 0.5 }],
        particles: { bubbles: 30, plankton: 120 },
        camera: { start: { x: 0.5, y: 0.5, zoom: 1.1 }, end: { x: 0.45, y: 0.55, zoom: 1.5 }, easing: "smooth" }
      }
    },
    {
      id: "jungle-transition",
      name: "Jungle transition",
      note: "The reef slowly turns into a mangrove and jungle world.",
      scene: {
        name: "Mangrove world", duration: 7, atmosphere: "day", seed: 127, islands: 4, palette: "reef", rays: 0.3,
        transition: { start: 1.5, dur: 3 },
        plates: [{ text: "Mangrove and jungle", x: 0.5, y: 0.2, start: 4, dur: 2.5 }],
        camera: { start: { x: 0.5, y: 0.5, zoom: 1.1 }, end: { x: 0.5, y: 0.5, zoom: 1.3 }, easing: "smooth" }
      }
    },
    {
      id: "reef-starts-here",
      name: "Reef starts here",
      note: "A plain title card and a label over the shallows.",
      scene: {
        name: "Reef starts here", duration: 5, atmosphere: "day", seed: 139, islands: 3,
        title: { text: "Reef starts here", sub: "Shallow water, clear light", start: 0.3, dur: 3.5 },
        plates: [{ text: "Coral begins at 3 m", x: 0.5, y: 0.8, start: 2, dur: 2.5 }]
      }
    }
  ];

  RE.TEMPLATES = T;

  RE.templateById = function (id) {
    for (var i = 0; i < T.length; i++) if (T[i].id === id) return T[i];
    return null;
  };

  // Build a fresh scene from a template. Not validated here; app validates the whole project.
  RE.sceneFromTemplate = function (id, sceneId, name) {
    var t = RE.templateById(id) || T[0];
    var base = RE.defaultScene(sceneId, name || t.name);
    var s = merge(base, t.scene);
    s.id = sceneId;
    s.name = name || t.name;
    return s;
  };

  // The journey: surface -> shallow reef -> coral gardens -> deep drop-off -> mangrove and jungle.
  RE.JOURNEY = ["surface-dive", "shallow-glide", "coral-gardens", "deep-drop", "jungle-transition"];

  if (typeof module !== "undefined" && module.exports) {
    module.exports = RE;
  }
})(typeof window !== "undefined" ? window : globalThis);
