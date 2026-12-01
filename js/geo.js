/* Neel Sagar Reef Engine - procedural geography (pure, no DOM, no network).
   Everything here is invented: seeded islands, a sloping sea floor and smooth noise.
   It is NOT a real coastline and the app never claims otherwise.
   Plain ES5. Works in the browser and in Node (tests). */
(function (root) {
  "use strict";

  var RE = root.RE || (root.RE = {});

  // Integer hash -> [0,1). Same result on every device (no floating sin()).
  RE.hash = function (n) {
    n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
    n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };

  // Map a 0..1 value to a 0..1 smooth interpolation weight.
  function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }

  // Lattice value noise, seeded. Returns a function (x, y) -> roughly -0.5..0.5, x and y in 0..1.
  function noiseFn(seed, cells) {
    var vals = [];
    var i, n = cells + 1;
    for (i = 0; i < n * n; i++) vals.push(RE.hash(seed * 7919 + i * 31 + 17) - 0.5);
    return function (x, y) {
      var gx = x * cells, gy = y * cells;
      var ix = Math.floor(gx), iy = Math.floor(gy);
      if (ix >= cells) ix = cells - 1;
      if (iy >= cells) iy = cells - 1;
      var fx = fade(gx - ix), fy = fade(gy - iy);
      var a = vals[iy * n + ix], b = vals[iy * n + ix + 1];
      var c = vals[(iy + 1) * n + ix], d = vals[(iy + 1) * n + ix + 1];
      var top = a + (b - a) * fx, bot = c + (d - c) * fx;
      return top + (bot - top) * fy;
    };
  }

  // Elevation grid N x N, row-major. Negative = water (more negative = deeper). Positive = land.
  // islands: 1..8 seeded islands. The sea floor drops toward the bottom of the frame (the drop-off).
  RE.terrain = function (seed, islands, N) {
    N = N || 256;
    var rng = RE.rng(seed * 2654435761 + 12345);
    var isl = [];
    var k, count = Math.max(1, Math.min(8, Math.round(islands || 3)));
    for (k = 0; k < count; k++) {
      isl.push({
        cx: 0.15 + 0.7 * rng(),
        cy: 0.18 + 0.55 * rng(),
        r: 0.07 + 0.11 * rng(),
        h: 0.55 + 0.6 * rng()
      });
    }
    var noise = noiseFn(seed, 6);
    var grid = new Float32Array(N * N);
    for (var y = 0; y < N; y++) {
      var wy = y / (N - 1);
      for (var x = 0; x < N; x++) {
        var wx = x / (N - 1);
        var e = -0.32 - 0.38 * wy;
        for (k = 0; k < isl.length; k++) {
          var dx = wx - isl[k].cx, dy = wy - isl[k].cy;
          var d2 = (dx * dx + dy * dy) / (isl[k].r * isl[k].r);
          if (d2 < 9) e += isl[k].h * Math.exp(-d2 * 0.5);
        }
        e += noise(wx, wy) * 0.22;
        grid[y * N + x] = e;
      }
    }
    return { n: N, data: grid };
  };

  // Bilinear sample of the grid at world (x, y) in 0..1.
  RE.sampleGrid = function (grid, x, y) {
    var N = grid.n, d = grid.data;
    var gx = RE.clamp(x, 0, 1) * (N - 1), gy = RE.clamp(y, 0, 1) * (N - 1);
    var ix = Math.min(N - 2, Math.floor(gx)), iy = Math.min(N - 2, Math.floor(gy));
    var fx = gx - ix, fy = gy - iy;
    var a = d[iy * N + ix], b = d[iy * N + ix + 1];
    var c = d[(iy + 1) * N + ix], e = d[(iy + 1) * N + ix + 1];
    return (a + (b - a) * fx) * (1 - fy) + (c + (e - c) * fx) * fy;
  };

  // Hillshade per grid cell: simple NW light from the slope of the elevation.
  RE.hillshade = function (grid) {
    var N = grid.n, d = grid.data, out = new Float32Array(N * N);
    for (var y = 0; y < N; y++) {
      for (var x = 0; x < N; x++) {
        var xl = Math.max(0, x - 1), xr = Math.min(N - 1, x + 1);
        var yu = Math.max(0, y - 1), yd = Math.min(N - 1, y + 1);
        var dzdx = (d[y * N + xr] - d[y * N + xl]) * 0.5;
        var dzdy = (d[yd * N + x] - d[yu * N + x]) * 0.5;
        var s = 1 - (dzdx * 0.7 + dzdy * 0.7) * 6;
        out[y * N + x] = RE.clamp(s, 0.55, 1.35);
      }
    }
    return out;
  };

  // Marching squares: line segments of the iso-line at `level`. Returns flat [x1,y1,x2,y2,...] in world 0..1.
  // Ambiguous saddle cases use one fixed pairing, so output is deterministic.
  var CASES = [
    [], [["L", "B"]], [["B", "R"]], [["L", "R"]], [["T", "R"]],
    [["T", "L"], ["B", "R"]], [["T", "B"]], [["T", "L"]],
    [["T", "L"]], [["T", "B"]], [["T", "R"], ["L", "B"]], [["T", "R"]],
    [["L", "R"]], [["R", "B"]], [["L", "B"]], []
  ];
  RE.contourSegments = function (grid, level) {
    var N = grid.n, d = grid.data, out = [];
    var inv = 1 / (N - 1);
    function v(i, j) { return d[j * N + i]; }
    for (var j = 0; j < N - 1; j++) {
      for (var i = 0; i < N - 1; i++) {
        var tl = v(i, j), tr = v(i + 1, j), br = v(i + 1, j + 1), bl = v(i, j + 1);
        var c = (tl >= level ? 8 : 0) | (tr >= level ? 4 : 0) | (br >= level ? 2 : 0) | (bl >= level ? 1 : 0);
        if (c === 0 || c === 15) continue;
        var pairs = CASES[c];
        for (var p = 0; p < pairs.length; p++) {
          var pts = [];
          for (var q = 0; q < 2; q++) {
            var e = pairs[p][q], px, py, a, b, t;
            if (e === "T") { a = tl; b = tr; t = (level - a) / (b - a); px = i + t; py = j; }
            else if (e === "R") { a = tr; b = br; t = (level - a) / (b - a); px = i + 1; py = j + t; }
            else if (e === "B") { a = bl; b = br; t = (level - a) / (b - a); px = i + t; py = j + 1; }
            else { a = tl; b = bl; t = (level - a) / (b - a); px = i; py = j + t; }
            pts.push(px * inv, py * inv);
          }
          out.push(pts[0], pts[1], pts[2], pts[3]);
        }
      }
    }
    return out;
  };

  // Colour stops per palette: [elevation, r, g, b]. Sorted by elevation.
  var PALETTES = {
    reef: [
      [-0.9, 4, 22, 44], [-0.45, 8, 52, 86], [-0.2, 14, 110, 140],
      [-0.06, 44, 205, 196], [0.0, 233, 217, 166], [0.08, 196, 180, 120],
      [0.3, 52, 126, 84], [0.7, 31, 90, 58]
    ],
    jungle: [
      [-0.9, 6, 26, 26], [-0.4, 12, 70, 66], [-0.1, 58, 140, 106],
      [0.0, 120, 120, 74], [0.06, 92, 107, 58], [0.3, 30, 107, 62], [0.7, 15, 72, 43]
    ]
  };
  RE.PALETTE_NAMES = Object.keys(PALETTES);

  function colorAt(stops, e) {
    if (e <= stops[0][0]) return stops[0];
    var last = stops[stops.length - 1];
    if (e >= last[0]) return last;
    for (var i = 1; i < stops.length; i++) {
      if (e <= stops[i][0]) {
        var a = stops[i - 1], b = stops[i];
        var t = (e - a[0]) / (b[0] - a[0]);
        return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
      }
    }
    return last;
  }

  // Paint the map to RGBA bytes, size S x S. Pure: no DOM. Uses bilinear grid sampling + hillshade.
  RE.paintMap = function (grid, shade, S, palette) {
    var stops = PALETTES[palette] || PALETTES.reef;
    var N = grid.n;
    var out = new Uint8ClampedArray(S * S * 4);
    var k = 0;
    for (var y = 0; y < S; y++) {
      var wy = y / (S - 1);
      for (var x = 0; x < S; x++) {
        var wx = x / (S - 1);
        var e = RE.sampleGrid(grid, wx, wy);
        var c = colorAt(stops, e);
        // hillshade: nearest grid cell
        var gi = Math.round(wy * (N - 1)) * N + Math.round(wx * (N - 1));
        var sh = shade[gi];
        out[k] = c[0] * sh;
        out[k + 1] = c[1] * sh;
        out[k + 2] = c[2] * sh;
        out[k + 3] = 255;
        k += 4;
      }
    }
    return out;
  };

  // Deterministic reef dressing: small seeded coral dots for the coral gardens zone (world coords).
  RE.coralDots = function (seed, count) {
    var out = [];
    for (var i = 0; i < count; i++) {
      out.push({
        x: 0.1 + 0.8 * RE.hash(seed * 131 + i * 7 + 1),
        y: 0.1 + 0.8 * RE.hash(seed * 137 + i * 11 + 3),
        r: 0.004 + 0.01 * RE.hash(seed * 149 + i * 13 + 5),
        hue: Math.floor(RE.hash(seed * 151 + i * 17 + 9) * 3)
      });
    }
    return out;
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = RE;
  }
})(typeof window !== "undefined" ? window : globalThis);
