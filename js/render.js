/* Neel Sagar Reef Engine - deterministic renderer.
   frame = f(project, t). The same t always gives the same picture, in the editor preview and in export.
   Pure math helpers are exported for tests; RE.renderFrame draws to a 2D canvas context.
   Plain ES5. No Math.random, no network. */
(function (root) {
  "use strict";

  var RE = root.RE || (root.RE = {});
  var TAU = Math.PI * 2;

  // ---------- pure helpers (tested) ----------
  RE.windowAlpha = function (local, start, dur) {
    if (local < start || local > start + dur) return 0;
    var fadeIn = Math.min(0.4, dur * 0.3), fadeOut = Math.min(0.4, dur * 0.3);
    var a = 1;
    if (local - start < fadeIn) a = (local - start) / fadeIn;
    if (start + dur - local < fadeOut) a = Math.min(a, (start + dur - local) / fadeOut);
    return RE.clamp(a, 0, 1);
  };

  // Camera at scene progress p (0..1). Returns world centre and zoom.
  RE.cameraAt = function (scene, p) {
    var c = scene.camera, e = RE.ease(p, c.easing);
    return {
      x: RE.lerp(c.start.x, c.end.x, e),
      y: RE.lerp(c.start.y, c.end.y, e),
      zoom: RE.lerp(c.start.zoom, c.end.zoom, e)
    };
  };

  // World -> screen px. scale = px per world unit.
  RE.worldToScreen = function (cam, W, H, wx, wy) {
    var scale = Math.min(W, H) * cam.zoom;
    return { x: W / 2 + (wx - cam.x) * scale, y: H / 2 + (wy - cam.y) * scale, scale: scale };
  };

  // Screen px -> world (used by canvas clicks in the editor).
  RE.screenToWorld = function (cam, W, H, sx, sy) {
    var scale = Math.min(W, H) * cam.zoom;
    return { x: cam.x + (sx - W / 2) / scale, y: cam.y + (sy - H / 2) / scale };
  };

  // Catmull-Rom spline through control points, sampled. Returns [[x,y],...] with about 14 samples per segment.
  RE.routeCurve = function (points, perSeg) {
    perSeg = perSeg || 14;
    var n = points.length, out = [];
    if (n === 0) return out;
    if (n === 1) return [[points[0][0], points[0][1]]];
    for (var i = 0; i < n - 1; i++) {
      var p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(n - 1, i + 2)];
      for (var s = 0; s < perSeg; s++) {
        var t = s / perSeg, t2 = t * t, t3 = t2 * t;
        out.push([
          0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
        ]);
      }
    }
    out.push([points[n - 1][0], points[n - 1][1]]);
    return out;
  };

  // How much of the route is drawn at local time (0..1).
  RE.routeProgress = function (route, local) {
    if (!route.points || route.points.length < 2) return 0;
    return RE.ease(RE.clamp((local - route.start) / route.dur, 0, 1), "smooth");
  };

  // Life item state at local time, or null when not on screen. Pure: position and heading only.
  RE.lifeState = function (item, local) {
    var p = (local - item.start) / item.dur;
    if (p < 0 || p > 1) return null;
    var e = RE.ease(p, "linear");
    var dx = item.x1 - item.x0, dy = item.y1 - item.y0;
    return {
      x: item.x0 + dx * e,
      y: item.y0 + dy * e + Math.sin(e * TAU * 2) * 0.012,
      heading: Math.atan2(dy, dx),
      p: p,
      phase: local * 6
    };
  };

  // Ambient particle positions in 0..1 screen space. Index-based, so the count is fixed and cheap.
  RE.bubblePos = function (i, t) {
    var x = RE.hash(i * 3 + 1);
    var speed = 0.05 + 0.08 * RE.hash(i * 3 + 2);
    var y = 1 - ((RE.hash(i * 3 + 3) + t * speed) % 1);
    return { x: (x + 0.01 * Math.sin(t * 1.5 + i)) % 1, y: y, r: 0.002 + 0.004 * RE.hash(i * 7 + 9) };
  };

  RE.planktonPos = function (i, t) {
    var x = (RE.hash(i * 5 + 11) + t * 0.01 * (0.5 + RE.hash(i * 5 + 12))) % 1;
    var y = (RE.hash(i * 5 + 13) + 0.02 * Math.sin(t * 0.8 + i * 0.7)) % 1;
    return { x: x < 0 ? x + 1 : x, y: y < 0 ? y + 1 : y, r: 0.0012 + 0.0016 * RE.hash(i * 5 + 14) };
  };

  // Animated HUD number at scene progress p.
  RE.hudValue = function (row, p) {
    return RE.lerp(row.from, row.to, RE.ease(p, "smooth"));
  };

  RE.depthAt = function (scene, p) {
    return RE.lerp(scene.depth.from, scene.depth.to, RE.ease(p, "smooth"));
  };

  RE.formatNum = function (v) {
    return Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1);
  };

  // Font stack for labels. Devanagari comes from system fonts; no web font download.
  RE.FONT = '"Noto Sans Devanagari", "Nirmala UI", Mangal, system-ui, -apple-system, "Segoe UI", sans-serif';

  // Atmosphere colours for the water column: [top, bottom].
  RE.ATMO = {
    day: ["#0f7396", "#03213d"],
    dusk: ["#3d2d63", "#0a1d33"],
    night: ["#050a18", "#010308"]
  };

  // ---------- drawing ----------
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawTurtle(ctx, U, p, phase) {
    var flap = Math.sin(phase * 2) * 0.5;
    ctx.fillStyle = "rgba(120,200,120,0.85)";
    // flippers
    [[-0.5, -0.9, 1], [-0.5, 0.9, -1], [0.5, -0.7, 1], [0.5, 0.7, -1]].forEach(function (f) {
      ctx.save();
      ctx.translate(f[0], f[1]);
      ctx.rotate(f[2] * flap * 0.6);
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.35, 0.12, f[2] * 0.4, 0, TAU);
      ctx.fill();
      ctx.restore();
    });
    // body
    ctx.fillStyle = "rgba(96,168,96,0.9)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 1, 0.55, 0, 0, TAU);
    ctx.fill();
    // hex shell
    ctx.fillStyle = "rgba(60,120,70,0.95)";
    ctx.beginPath();
    for (var k = 0; k < 6; k++) {
      var a = k * TAU / 6;
      var x = Math.cos(a) * 0.5, y = Math.sin(a) * 0.3;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    // head
    ctx.fillStyle = "rgba(120,200,120,0.9)";
    ctx.beginPath();
    ctx.ellipse(1.1, 0, 0.22, 0.17, 0, 0, TAU);
    ctx.fill();
  }

  function drawManta(ctx, U, p, phase) {
    var flap = Math.sin(phase * 1.5) * 0.35;
    ctx.fillStyle = "rgba(40,60,90,0.9)";
    [1, -1].forEach(function (s) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(0.8, s * (0.4 + flap), 1.8, s * (0.9 + flap * 1.5));
      ctx.quadraticCurveTo(1.0, s * 0.6, 0.4, s * 0.25);
      ctx.closePath();
      ctx.fill();
    });
    ctx.fillStyle = "rgba(230,240,250,0.85)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.45, 0.3, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-0.4, 0);
    ctx.lineTo(-1.6, 0.05);
    ctx.lineWidth = 0.04;
    ctx.strokeStyle = "rgba(40,60,90,0.8)";
    ctx.stroke();
  }

  function drawSchool(ctx, U, item, st, scale) {
    var n = item.count;
    ctx.fillStyle = "rgba(255,190,90,0.9)";
    for (var i = 0; i < n; i++) {
      var ox = (RE.hash(i * 2 + 101) - 0.5) * 1.6;
      var oy = (RE.hash(i * 2 + 102) - 0.5) * 0.9;
      var wig = Math.sin(st.phase + i * 0.9) * 0.12;
      ctx.save();
      ctx.translate(ox - (i % 3) * 0.15, oy + wig);
      ctx.beginPath();
      ctx.moveTo(0.6, 0);
      ctx.lineTo(-0.4, 0.28);
      ctx.lineTo(-0.4, -0.28);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawLife(ctx, item, st, scale) {
    var U = scale * 0.035 * item.size;
    ctx.save();
    ctx.translate(st.sx, st.sy);
    ctx.rotate(st.heading);
    ctx.scale(U, U);
    if (item.kind === "turtle") drawTurtle(ctx, U, st.p, st.phase);
    else if (item.kind === "manta") drawManta(ctx, U, st.p, st.phase);
    else drawSchool(ctx, U, item, st, scale);
    ctx.restore();
  }

  function drawMapLayer(ctx, cam, W, H, canvas) {
    if (!canvas) return;
    var a = RE.worldToScreen(cam, W, H, 0, 0);
    var size = Math.min(W, H) * cam.zoom;
    ctx.drawImage(canvas, a.x, a.y, size, size);
  }

  // Main entry. project: validated project. env: { W, H, reduced, getMap(scene, palette) -> canvas }.
  RE.renderFrame = function (ctx, project, t, env) {
    var W = env.W, H = env.H;
    var at = RE.sceneAt(project, t);
    if (!at) return;
    var scene = at.scene, local = at.local, p = at.progress;
    var amb = env.reduced ? 0 : t; // ambient motion frozen when reduced motion is on
    var fs = Math.max(12, Math.round(H * 0.03));
    var fsBig = Math.max(14, Math.round(H * 0.06));
    var cam = RE.cameraAt(scene, p);
    var scale = Math.min(W, H) * cam.zoom;

    // 1. water column background (or sky above the surface)
    var atmo = RE.ATMO[scene.atmosphere] || RE.ATMO.day;
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, atmo[0]);
    g.addColorStop(1, atmo[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 2. map: base layer (reef or jungle world), cross-faded in a transition
    var mapCanvas = env.getMap ? env.getMap(scene, scene.palette) : null;
    drawMapLayer(ctx, cam, W, H, mapCanvas);
    if (scene.transition && env.getMap) {
      var tr = scene.transition;
      var ta = RE.ease(RE.clamp((local - tr.start) / tr.dur, 0, 1), "smooth");
      if (ta > 0) {
        ctx.save();
        ctx.globalAlpha = ta;
        drawMapLayer(ctx, cam, W, H, env.getMap(scene, "jungle"));
        ctx.restore();
        ctx.fillStyle = "rgba(40,120,60," + (0.18 * ta).toFixed(3) + ")";
        ctx.fillRect(0, 0, W, H);
      }
    }

    // 3. surface line, sky tint (scene.surface)
    if (scene.surface) {
      var wl = RE.worldToScreen(cam, W, H, 0, 0.1).y;
      if (wl > 0) {
        var sg = ctx.createLinearGradient(0, 0, 0, Math.max(1, wl));
        sg.addColorStop(0, "#9fe3ff");
        sg.addColorStop(1, "#d8f6ff");
        ctx.fillStyle = sg;
        ctx.fillRect(0, 0, W, Math.min(H, wl));
        ctx.strokeStyle = "rgba(255,255,255,0.7)";
        ctx.lineWidth = Math.max(2, H * 0.003);
        ctx.beginPath();
        for (var x = 0; x <= W; x += 12) {
          var yy = wl + Math.sin(x * 0.02 + amb * 1.2) * H * 0.004;
          if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
    }

    // 4. caustic light rays from above
    var rays = scene.rays;
    if (rays > 0) {
      ctx.save();
      for (var r = 0; r < 7; r++) {
        var rx = (0.05 + 0.9 * RE.hash(r * 17 + 3)) * W;
        var alpha = rays * (0.05 + 0.04 * (0.5 + 0.5 * Math.sin(amb * 0.9 + r * 1.7)));
        ctx.fillStyle = "rgba(255,255,220," + alpha.toFixed(3) + ")";
        ctx.beginPath();
        ctx.moveTo(rx, 0);
        ctx.lineTo(rx + W * 0.09, 0);
        ctx.lineTo(rx + W * 0.02 + H * 0.25, H);
        ctx.lineTo(rx - W * 0.05 + H * 0.2, H);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 5. glow zones (soft radial halos, gentle pulse)
    scene.zones.forEach(function (z) {
      if (local < z.start) return;
      var za = RE.clamp(local - z.start, 0, 1);
      var c = RE.worldToScreen(cam, W, H, z.x, z.y);
      var rad = z.r * c.scale;
      var pulse = 0.85 + 0.15 * Math.sin(amb * 1.6);
      var rg = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, rad * pulse);
      rg.addColorStop(0, hexA(z.color, 0.45 * za));
      rg.addColorStop(1, hexA(z.color, 0));
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(c.x, c.y, rad * pulse, 0, TAU);
      ctx.fill();
      if (z.label) {
        ctx.font = "600 " + fs + "px " + RE.FONT;
        ctx.fillStyle = "rgba(255,255,255," + (0.9 * za).toFixed(3) + ")";
        ctx.fillText(z.label, c.x + 6, c.y - rad * 0.5);
      }
    });

    // 6. route, drawn as it progresses
    var rp = RE.routeProgress(scene.route, local);
    if (rp > 0 && scene.route.points.length >= 2) {
      var curve = RE.routeCurve(scene.route.points, 14);
      var upto = Math.max(2, Math.floor(curve.length * rp));
      var style = scene.route.style;
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = style === "glowing" ? "#7ff7e6" : "#ffd27a";
      ctx.lineWidth = Math.max(3, H * 0.004);
      if (style === "dashed") ctx.setLineDash([H * 0.012, H * 0.008]);
      if (style === "animated") { ctx.setLineDash([H * 0.012, H * 0.008]); ctx.lineDashOffset = -amb * H * 0.03; }
      if (style === "glowing") { ctx.shadowColor = "#7ff7e6"; ctx.shadowBlur = H * 0.02; }
      ctx.beginPath();
      for (var k = 0; k < upto; k++) {
        var q = RE.worldToScreen(cam, W, H, curve[k][0], curve[k][1]);
        if (k === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
      }
      ctx.stroke();
      ctx.restore();
      var head = RE.worldToScreen(cam, W, H, curve[upto - 1][0], curve[upto - 1][1]);
      ctx.fillStyle = "#ffd27a";
      ctx.beginPath();
      ctx.arc(head.x, head.y, Math.max(4, H * 0.008), 0, TAU);
      ctx.fill();
    }

    // 7. pins
    scene.pins.forEach(function (pin) {
      if (local < pin.start) return;
      var c = RE.worldToScreen(cam, W, H, pin.x, pin.y);
      ctx.fillStyle = "#ff6f91";
      ctx.beginPath();
      ctx.arc(c.x, c.y, Math.max(5, H * 0.009), 0, TAU);
      ctx.fill();
      if (pin.label) {
        ctx.font = "600 " + fs + "px " + RE.FONT;
        ctx.fillStyle = "#ffffff";
        ctx.fillText(pin.label, c.x + Math.max(8, H * 0.012), c.y + fs * 0.35);
      }
    });

    // 8. marine life (procedural vector shapes)
    scene.life.forEach(function (item) {
      var st = RE.lifeState(item, local);
      if (!st) return;
      var s = RE.worldToScreen(cam, W, H, st.x, st.y);
      st.sx = s.x;
      st.sy = s.y;
      drawLife(ctx, item, st, scale);
    });

    // 9. ambient particles, capped in validation
    ctx.save();
    ctx.fillStyle = "rgba(220,250,255,0.55)";
    for (var b = 0; b < scene.particles.bubbles; b++) {
      var bp = RE.bubblePos(b, amb * (env.reduced ? 0 : 1));
      ctx.beginPath();
      ctx.arc(bp.x * W, bp.y * H, Math.max(1.5, bp.r * H), 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(180,255,230,0.5)";
    for (var pl = 0; pl < scene.particles.plankton; pl++) {
      var pp = RE.planktonPos(pl, amb);
      ctx.beginPath();
      ctx.arc(pp.x * W, pp.y * H, Math.max(1, pp.r * H), 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // 10. atmosphere tint: dusk warms, night darkens
    if (scene.atmosphere === "dusk") {
      ctx.fillStyle = "rgba(255,150,100,0.12)";
      ctx.fillRect(0, 0, W, H);
    } else if (scene.atmosphere === "night") {
      ctx.fillStyle = "rgba(5,10,40,0.35)";
      ctx.fillRect(0, 0, W, H);
    }

    // 11. depth meter (right side)
    if (scene.depth.meter) {
      var depth = RE.depthAt(scene, p);
      var bx = W - Math.max(18, W * 0.04), by0 = H * 0.18, by1 = H * 0.82;
      var frac = RE.clamp(depth / 60, 0, 1);
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      rr(ctx, bx - 6, by0 - 8, 12, by1 - by0 + 16, 6);
      ctx.fill();
      ctx.fillStyle = "rgba(127,247,230,0.85)";
      ctx.fillRect(bx - 3, by0 + (by1 - by0) * frac, 6, (by1 - by0) * (1 - frac));
      ctx.font = "700 " + fs + "px " + RE.FONT;
      ctx.textAlign = "right";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(Math.round(depth) + " m", bx - 14, by0 + fs * 0.4);
      ctx.textAlign = "left";
    }

    // 12. HUD panel: animated illustrative numbers
    if (scene.hud.show && scene.hud.rows.length) {
      var hudTitle = "Illustrative numbers";
      var hf = fs;
      ctx.font = "700 " + hf + "px " + RE.FONT;
      while (ctx.measureText(hudTitle).width > W * 0.56 && hf > 10) {
        hf -= 1;
        ctx.font = "700 " + hf + "px " + RE.FONT;
      }
      var titleW = ctx.measureText(hudTitle).width;
      var pw = Math.min(W * 0.62, Math.max(Math.min(W * 0.5, fs * 16), titleW + fs * 2)), ph = fs * (1.9 + scene.hud.rows.length * 1.55) + fs * 1.4;
      var px0 = W * 0.03, py0 = H * 0.04;
      ctx.fillStyle = "rgba(2,20,36,0.62)";
      rr(ctx, px0, py0, pw, ph, fs * 0.6);
      ctx.fill();
      ctx.font = "700 " + hf + "px " + RE.FONT;
      ctx.fillStyle = "#7ff7e6";
      ctx.fillText(hudTitle, px0 + fs, py0 + fs * 1.5);
      scene.hud.rows.forEach(function (row, i) {
        var v = RE.hudValue(row, p);
        ctx.font = fs + "px " + RE.FONT;
        ctx.fillStyle = "#ffffff";
        ctx.fillText(row.label, px0 + fs, py0 + fs * (2.9 + i * 1.55));
        ctx.textAlign = "right";
        ctx.font = "700 " + fs + "px " + RE.FONT;
        ctx.fillText(RE.formatNum(v) + (row.unit ? " " + row.unit : ""), px0 + pw - fs, py0 + fs * (2.9 + i * 1.55));
        ctx.textAlign = "left";
      });
    }

    // 13. plates / labels
    scene.plates.forEach(function (pl2) {
      var a = RE.windowAlpha(local, pl2.start, pl2.dur);
      if (a <= 0) return;
      ctx.font = "700 " + fsBig * 0.7 + "px " + RE.FONT;
      var tw = ctx.measureText(pl2.text).width;
      var bw = tw + fsBig, bh = fsBig * 1.5;
      var cx = W * pl2.x, cy = H * pl2.y;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = "rgba(2,20,36,0.7)";
      rr(ctx, cx - bw / 2, cy - bh / 2, bw, bh, bh * 0.25);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.fillText(pl2.text, cx, cy + fsBig * 0.25);
      ctx.textAlign = "left";
      ctx.restore();
    });

    // 14. title card
    var ta2 = RE.windowAlpha(local, scene.title.start, scene.title.dur);
    if (ta2 > 0 && scene.title.text) {
      ctx.save();
      ctx.globalAlpha = ta2;
      ctx.textAlign = "center";
      ctx.font = "800 " + fsBig + "px " + RE.FONT;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(scene.title.text, W / 2, H * 0.42);
      if (scene.title.sub) {
        ctx.font = fs * 1.2 + "px " + RE.FONT;
        ctx.fillStyle = "#bff3ea";
        ctx.fillText(scene.title.sub, W / 2, H * 0.42 + fsBig * 1.1);
      }
      ctx.textAlign = "left";
      ctx.restore();
    }

    // 15. vignette
    var vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.45)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  };

  // "#rrggbb" + alpha -> rgba() string.
  function hexA(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + RE.clamp(a, 0, 1).toFixed(3) + ")";
  }
  RE.hexA = hexA;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = RE;
  }
})(typeof window !== "undefined" ? window : globalThis);
