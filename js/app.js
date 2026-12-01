/* Neel Sagar Reef Engine - editor UI. Plain ES5, no libraries, no network.
   All user text goes in with textContent or input values, never as HTML. */
(function (root) {
  "use strict";

  var RE = root.RE;
  var doc = root.document;
  var STORE_KEY = "neel-sagar-reef-engine:v1";

  function $(id) { return doc.getElementById(id); }

  var state = {
    project: null,
    sel: 0,
    t: 0,
    playing: false,
    visible: true,
    hist: new RE.History(),
    maps: {},
    mapKeys: [],
    exporting: null,
    objectUrl: null,
    reduced: !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches),
    lastTs: 0,
    dirty: true
  };

  var canvas = $("preview");
  var ctx = canvas.getContext("2d");

  // ---------- messages ----------
  function say(text, isError) {
    var el = $("msg");
    el.textContent = text;
    el.className = "status" + (isError ? " error" : "");
  }

  // ---------- storage (local only) ----------
  function save() {
    try { root.localStorage.setItem(STORE_KEY, RE.toJSON(state.project)); } catch (e) { /* private mode: fine */ }
  }
  function load() {
    try {
      var txt = root.localStorage.getItem(STORE_KEY);
      if (!txt) return null;
      var parsed = RE.parseJSON(txt);
      if (!parsed.ok) return null;
      var v = RE.validate(parsed.value);
      return v.ok ? v.project : null;
    } catch (e) { return null; }
  }

  // ---------- project changes ----------
  function setProject(p, quiet) {
    var v = RE.validate(p);
    if (!v.ok) { say(v.errors[0], true); return false; }
    state.project = v.project;
    if (state.sel >= state.project.scenes.length) state.sel = state.project.scenes.length - 1;
    if (state.sel < 0) state.sel = 0;
    state.hist.push(state.project);
    save();
    state.dirty = true;
    if (!quiet && v.errors.length) say(v.errors[0], true);
    refresh();
    return true;
  }

  function scene() { return state.project.scenes[state.sel]; }

  function getPath(obj, path) {
    var parts = path.split("."), cur = obj;
    for (var i = 0; i < parts.length; i++) {
      if (cur === null || cur === undefined) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function setPath(obj, path, val) {
    var parts = path.split("."), cur = obj;
    for (var i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== "object") cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = val;
  }

  function editScene(fn, okMsg) {
    var p = RE.cloneProject(state.project);
    var r = fn(p.scenes[state.sel], p);
    if (r === false) return;
    if (setProject(p, true) && okMsg) say(okMsg, false);
  }

  // ---------- maps (cached per seed, islands and world) ----------
  function getMap(sc, palette) {
    var key = sc.seed + "|" + sc.islands + "|" + palette;
    if (state.maps[key]) return state.maps[key];
    var S = 1024;
    var g = RE.terrain(sc.seed, sc.islands, 256);
    var px = RE.paintMap(g, RE.hillshade(g), S, palette);
    var c = doc.createElement("canvas");
    c.width = S;
    c.height = S;
    var mc = c.getContext("2d");
    mc.putImageData(new root.ImageData(px, S, S), 0, 0);
    // depth contours (invented bands, not measured)
    mc.save();
    mc.scale(S, S);
    mc.lineWidth = 1.5 / S;
    var levels = [[-0.12, 0.22], [-0.3, 0.16], [-0.55, 0.12]];
    levels.forEach(function (lv) {
      var seg = RE.contourSegments(g, lv[0]);
      mc.strokeStyle = "rgba(255,255,255," + lv[1] + ")";
      mc.beginPath();
      for (var i = 0; i < seg.length; i += 4) {
        mc.moveTo(seg[i], seg[i + 1]);
        mc.lineTo(seg[i + 2], seg[i + 3]);
      }
      mc.stroke();
    });
    mc.restore();
    state.maps[key] = c;
    state.mapKeys.push(key);
    while (state.mapKeys.length > 8) delete state.maps[state.mapKeys.shift()];
    return c;
  }

  // ---------- preview ----------
  function sizeCanvas() {
    var a = RE.ASPECTS[state.project.aspect] || RE.ASPECTS["16:9"];
    var dpr = Math.min(2, root.devicePixelRatio || 1);
    var W = a.preview[0], H = a.preview[1];
    if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
      canvas.width = W * dpr;
      canvas.height = H * dpr;
    }
    canvas.style.aspectRatio = W + " / " + H;
    return { W: W, H: H, dpr: dpr };
  }

  function draw() {
    var sz = sizeCanvas();
    ctx.setTransform(sz.dpr, 0, 0, sz.dpr, 0, 0);
    RE.renderFrame(ctx, state.project, state.t, { W: sz.W, H: sz.H, reduced: state.reduced, getMap: getMap });
    state.dirty = false;
  }

  function loop(ts) {
    var dt = state.lastTs ? Math.min(0.1, (ts - state.lastTs) / 1000) : 0;
    state.lastTs = ts;
    var total = RE.timeline(state.project).total;
    if (state.playing && state.visible && !doc.hidden) {
      state.t += dt;
      if (state.t >= total) state.t = 0;
      state.dirty = true;
      followTime();
    }
    if (state.dirty && state.visible) draw();
    root.requestAnimationFrame(loop);
  }

  // Keep the selected scene and the scrubber in line with the playhead.
  function followTime() {
    var at = RE.sceneAt(state.project, state.t);
    if (at && at.index !== state.sel) { state.sel = at.index; renderSceneList(); updateForm(); }
    var total = RE.timeline(state.project).total;
    $("scrub").value = String(Math.round(total ? state.t / total * 1000 : 0));
    $("time-label").textContent = state.t.toFixed(1) + " / " + total.toFixed(1) + " s";
  }

  // ---------- canvas click ----------
  canvas.addEventListener("click", function (e) {
    var mode = $("click-mode").value;
    if (mode === "none") return;
    var rect = canvas.getBoundingClientRect();
    var sz = sizeCanvas();
    var sx = (e.clientX - rect.left) * (sz.W / rect.width);
    var sy = (e.clientY - rect.top) * (sz.H / rect.height);
    var at = RE.sceneAt(state.project, state.t);
    if (!at) return;
    var cam = RE.cameraAt(at.scene, at.progress);
    var w = RE.screenToWorld(cam, sz.W, sz.H, sx, sy);
    var x = RE.clamp(w.x, 0, 1), y = RE.clamp(w.y, 0, 1);
    var local = at.local;
    state.sel = at.index;
    if (mode === "pin") {
      editScene(function (s) {
        if (s.pins.length >= RE.LIMITS.pins) return say("Pins ki limit " + RE.LIMITS.pins + " hai.", true), false;
        s.pins.push({ x: round3(x), y: round3(y), label: "Pin " + (s.pins.length + 1), start: round3(local) });
      }, "Pin laga diya.");
    } else if (mode === "route") {
      editScene(function (s) {
        if (s.route.points.length >= RE.LIMITS.routePoints) return say("Route mein " + RE.LIMITS.routePoints + " points tak hi ja sakte hain.", true), false;
        s.route.points.push([round3(x), round3(y)]);
      }, "Route point add ho gaya.");
    } else if (mode === "zone") {
      editScene(function (s) {
        if (s.zones.length >= RE.LIMITS.zones) return say("Glow zones ki limit " + RE.LIMITS.zones + " hai.", true), false;
        s.zones.push({ x: round3(x), y: round3(y), r: 0.08, label: "Glow", color: "#5ff2e0", start: round3(local) });
      }, "Glow zone laga diya.");
    }
    state.dirty = true;
  });

  function round3(v) { return Math.round(v * 1000) / 1000; }

  // ---------- scene list ----------
  function renderSceneList() {
    var list = $("scene-list");
    list.textContent = "";
    var tl = RE.timeline(state.project);
    state.project.scenes.forEach(function (s, i) {
      var li = doc.createElement("li");
      var b = doc.createElement("button");
      b.type = "button";
      b.className = "scene-btn" + (i === state.sel ? " on" : "");
      b.setAttribute("aria-current", i === state.sel ? "true" : "false");
      b.textContent = (i + 1) + ". " + s.name + " (" + s.duration + " s)";
      b.addEventListener("click", function () {
        state.sel = i;
        state.t = tl.starts[i];
        state.dirty = true;
        renderSceneList();
        updateForm();
        followTime();
      });
      li.appendChild(b);
      list.appendChild(li);
    });
    var total = tl.total;
    $("counts").textContent = "Scenes " + state.project.scenes.length + " - length " + total.toFixed(1) + " s - pins " +
      scene().pins.length + " - glow zones " + scene().zones.length + " - route points " + scene().route.points.length;
  }

  // ---------- property form ----------
  function updateForm() {
    var s = scene();
    var inputs = doc.querySelectorAll("[data-path]");
    for (var i = 0; i < inputs.length; i++) {
      var el = inputs[i];
      var path = el.getAttribute("data-path");
      if (el.getAttribute("data-only") === "transition") {
        el.disabled = !s.transition;
        if (s.transition) {
          el.value = String(getPath(s, path));
        }
        continue;
      }
      var v = getPath(s, path);
      if (el.type === "checkbox") el.checked = !!v;
      else if (v !== undefined && v !== null) el.value = String(v);
    }
    $("transition-on").checked = !!s.transition;
    $("route-count").textContent = s.route.points.length ? s.route.points.length + " route points set. Click the canvas with Route point mode to add more." :
      "No route points yet. Set the mode above to Route point and tap the canvas.";
    $("aspect").value = state.project.aspect;
    renderLists();
    renderSceneList();
    updateUndo();
  }

  function bindForm() {
    var inputs = doc.querySelectorAll("[data-path]");
    for (var i = 0; i < inputs.length; i++) {
      inputs[i].addEventListener("change", function (ev) {
        var el = ev.target;
        var path = el.getAttribute("data-path");
        var val;
        if (el.type === "checkbox") val = el.checked;
        else if (el.type === "number") val = Number(el.value);
        else val = el.value;
        if (el.type === "number" && el.value === "") return;
        editScene(function (s) { setPath(s, path, val); }, "");
      });
    }
    $("transition-on").addEventListener("change", function () {
      editScene(function (s) {
        s.transition = $("transition-on").checked ? { start: 1, dur: 2 } : null;
      }, "");
    });
    $("aspect").addEventListener("change", function () {
      var p = RE.cloneProject(state.project);
      p.aspect = $("aspect").value;
      setProject(p, true);
    });
  }

  // ---------- lists: plates, marine life, hud rows ----------
  var LISTS = {
    plates: {
      el: "plates-list", key: "plates", add: function () { return { text: "New label", x: 0.5, y: 0.2, start: 0.5, dur: 2.5 }; },
      fields: [{ k: "text", t: "text", w: "wide" }, { k: "start", t: "num", label: "at s" }, { k: "dur", t: "num", label: "for s" }]
    },
    life: {
      el: "life-list", key: "life", add: function (kind) {
        var base = { kind: kind, x0: 0.1, y0: 0.5, x1: 0.9, y1: 0.45, start: 0.5, dur: 4, size: 1, count: 9 };
        return base;
      },
      fields: [{ k: "kind", t: "text", label: "kind" }, { k: "start", t: "num", label: "at s" }, { k: "dur", t: "num", label: "for s" },
        { k: "size", t: "num", label: "size" }, { k: "count", t: "num", label: "count" }]
    },
    hud: {
      el: "hud-list", key: "hud.rows", add: function () { return { label: "Tide", from: 0.8, to: 1.2, unit: "m" }; },
      fields: [{ k: "label", t: "text", w: "wide" }, { k: "from", t: "num", label: "from" }, { k: "to", t: "num", label: "to" }, { k: "unit", t: "text", label: "unit" }]
    }
  };

  function listArr(s, key) {
    var parts = key.split(".");
    var cur = s;
    for (var i = 0; i < parts.length; i++) cur = cur[parts[i]];
    return cur;
  }

  function renderLists() {
    Object.keys(LISTS).forEach(function (name) {
      var def = LISTS[name];
      var box = $(def.el);
      box.textContent = "";
      var items = listArr(scene(), def.key) || [];
      items.forEach(function (item, idx) {
        var row = doc.createElement("div");
        row.className = "list-row";
        def.fields.forEach(function (f) {
          var lab = doc.createElement("label");
          lab.className = "mini" + (f.w ? " wide" : "");
          if (f.label) lab.appendChild(doc.createTextNode(f.label + " "));
          var inp;
          if (f.k === "kind") {
            inp = doc.createElement("select");
            ["turtle", "school", "manta"].forEach(function (k) {
              var o = doc.createElement("option");
              o.value = k;
              o.textContent = k;
              inp.appendChild(o);
            });
          } else {
            inp = doc.createElement("input");
            inp.type = f.t === "num" ? "number" : "text";
            if (f.t === "num") inp.step = "0.1";
          }
          inp.value = item[f.k] === undefined ? "" : String(item[f.k]);
          inp.setAttribute("data-list", name);
          inp.setAttribute("data-idx", String(idx));
          inp.setAttribute("data-field", f.k);
          lab.appendChild(inp);
          row.appendChild(lab);
        });
        var rm = doc.createElement("button");
        rm.type = "button";
        rm.textContent = "Remove";
        rm.setAttribute("data-remove", name);
        rm.setAttribute("data-idx", String(idx));
        row.appendChild(rm);
        box.appendChild(row);
      });
    });
  }

  function listChange(ev) {
    var el = ev.target;
    var name = el.getAttribute("data-list");
    if (!name) return;
    var idx = Number(el.getAttribute("data-idx"));
    var field = el.getAttribute("data-field");
    var def = LISTS[name];
    var fdef = def.fields.filter(function (f) { return f.k === field; })[0];
    var val = fdef && fdef.t === "num" ? Number(el.value) : el.value;
    if (fdef && fdef.t === "num" && el.value === "") return;
    editScene(function (s) {
      var arr = listArr(s, def.key);
      if (arr && arr[idx]) arr[idx][field] = val;
    }, "");
  }

  function listClick(ev) {
    var b = ev.target;
    if (!b.getAttribute || !b.getAttribute("data-remove")) return;
    var name = b.getAttribute("data-remove");
    var idx = Number(b.getAttribute("data-idx"));
    editScene(function (s) {
      var arr = listArr(s, LISTS[name].key);
      if (arr) arr.splice(idx, 1);
    }, "Chhota sa item hata diya.");
  }

  function addToList(name, kind) {
    var def = LISTS[name];
    var max = name === "plates" ? RE.LIMITS.plates : name === "life" ? RE.LIMITS.life : RE.LIMITS.hud;
    editScene(function (s) {
      var arr = listArr(s, def.key);
      if (arr.length >= max) return say("Is list mein " + max + " tak hi ja sakte hain.", true), false;
      arr.push(def.add(kind));
    }, "");
  }

  // ---------- undo / redo ----------
  function updateUndo() {
    $("btn-undo").disabled = !state.hist.canUndo();
    $("btn-redo").disabled = !state.hist.canRedo();
  }

  function restore(p) {
    if (!p) return;
    var v = RE.validate(p);
    if (!v.ok) return;
    state.project = v.project;
    if (state.sel >= state.project.scenes.length) state.sel = state.project.scenes.length - 1;
    save();
    state.dirty = true;
    refresh();
  }

  // ---------- scene buttons ----------
  function bindSceneButtons() {
    $("btn-scene-add").addEventListener("click", function () {
      var p = RE.cloneProject(state.project);
      if (p.scenes.length >= RE.LIMITS.scenes) return say("Maximum " + RE.LIMITS.scenes + " scenes allowed hain.", true);
      var id = RE.newId("scene", p.scenes);
      p.scenes.push(RE.defaultScene(id, "Scene " + (p.scenes.length + 1)));
      state.sel = p.scenes.length - 1;
      setProject(p, true);
      say("Nayi scene add ho gayi.", false);
    });
    $("btn-scene-dup").addEventListener("click", function () {
      var p = RE.cloneProject(state.project);
      if (p.scenes.length >= RE.LIMITS.scenes) return say("Maximum " + RE.LIMITS.scenes + " scenes allowed hain.", true);
      var copy = RE.cloneProject(p.scenes[state.sel]);
      copy.id = RE.newId("scene", p.scenes);
      copy.name = copy.name + " copy";
      p.scenes.splice(state.sel + 1, 0, copy);
      state.sel += 1;
      setProject(p, true);
      say("Scene ki copy ban gayi.", false);
    });
    $("btn-scene-del").addEventListener("click", function () {
      var p = RE.cloneProject(state.project);
      if (p.scenes.length <= 1) return say("Kam se kam ek scene rehni chahiye.", true);
      p.scenes.splice(state.sel, 1);
      if (state.sel >= p.scenes.length) state.sel = p.scenes.length - 1;
      setProject(p, true);
      say("Scene hata di. Undo se wapas la sakte hain.", false);
    });
    $("btn-scene-up").addEventListener("click", function () { moveScene(-1); });
    $("btn-scene-down").addEventListener("click", function () { moveScene(1); });
    $("btn-route-clear").addEventListener("click", function () {
      editScene(function (s) { s.route.points = []; }, "Route saaf ho gaya.");
    });
    $("btn-pins-clear").addEventListener("click", function () {
      editScene(function (s) { s.pins = []; s.zones = []; }, "Pins aur glow zones saaf ho gaye.");
    });
    $("btn-plate-add").addEventListener("click", function () { addToList("plates"); });
    $("btn-life-add").addEventListener("click", function () { addToList("life", $("life-kind").value); });
    $("btn-hud-add").addEventListener("click", function () { addToList("hud"); });
    $("btn-undo").addEventListener("click", function () { restore(state.hist.undo()); updateUndo(); });
    $("btn-redo").addEventListener("click", function () { restore(state.hist.redo()); updateUndo(); });
  }

  function moveScene(dir) {
    var p = RE.cloneProject(state.project);
    var j = state.sel + dir;
    if (j < 0 || j >= p.scenes.length) return;
    var tmp = p.scenes[state.sel];
    p.scenes[state.sel] = p.scenes[j];
    p.scenes[j] = tmp;
    state.sel = j;
    setProject(p, true);
  }

  // ---------- templates ----------
  function fillTemplates() {
    var sel = $("template");
    RE.TEMPLATES.forEach(function (t) {
      var o = doc.createElement("option");
      o.value = t.id;
      o.textContent = t.name;
      sel.appendChild(o);
    });
    sel.addEventListener("change", function () { showTemplateNote(); });
    showTemplateNote();
    $("journey-note").textContent = "Journey: surface, shallow reef, coral gardens, deep drop-off, then the mangrove and jungle world.";
  }

  function showTemplateNote() {
    var t = RE.templateById($("template").value);
    $("template-note").textContent = t ? t.note : "";
  }

  function bindTemplates() {
    $("btn-template-add").addEventListener("click", function () {
      var p = RE.cloneProject(state.project);
      if (p.scenes.length >= RE.LIMITS.scenes) return say("Maximum " + RE.LIMITS.scenes + " scenes allowed hain.", true);
      var id = RE.newId("scene", p.scenes);
      p.scenes.push(RE.sceneFromTemplate($("template").value, id));
      state.sel = p.scenes.length - 1;
      setProject(p, true);
      say("Template se nayi scene bani.", false);
    });
    $("btn-template-replace").addEventListener("click", function () {
      var p = RE.cloneProject(state.project);
      var old = p.scenes[state.sel];
      p.scenes[state.sel] = RE.sceneFromTemplate($("template").value, old.id, old.name);
      setProject(p, true);
      say("Scene template se badal di.", false);
    });
    $("btn-journey").addEventListener("click", function () {
      var p = RE.cloneProject(state.project);
      p.scenes = RE.JOURNEY.map(function (tid, i) {
        return RE.sceneFromTemplate(tid, "journey-" + (i + 1));
      });
      state.sel = 0;
      state.t = 0;
      setProject(p, true);
      say("Poora journey load ho gaya.", false);
    });
  }

  // ---------- transport ----------
  function bindTransport() {
    $("btn-play").addEventListener("click", function () {
      state.playing = !state.playing;
      $("btn-play").textContent = state.playing ? "Pause" : "Play";
      if (state.playing) {
        var total = RE.timeline(state.project).total;
        if (state.t >= total) state.t = 0;
      }
    });
    $("scrub").addEventListener("input", function () {
      var total = RE.timeline(state.project).total;
      state.t = Number($("scrub").value) / 1000 * total;
      state.dirty = true;
      followTime();
    });
  }

  // ---------- JSON import and export ----------
  function bindJson() {
    $("btn-json-download").addEventListener("click", function () {
      var blob = new root.Blob([RE.toJSON(state.project)], { type: "application/json" });
      downloadBlob(blob, "neel-sagar-reef-scenes.json");
      say("JSON file ban gayi. Isse dobara import kar sakte hain.", false);
    });
    $("file-import").addEventListener("change", function (ev) {
      var f = ev.target.files && ev.target.files[0];
      if (!f) return;
      if (f.size > 2000000) return say("File bahut badi hai. 2 MB se chhoti file chunein.", true);
      var reader = new root.FileReader();
      reader.onload = function () { importText(String(reader.result)); };
      reader.readAsText(f);
    });
    $("btn-json-import").addEventListener("click", function () { importText($("json-text").value); });
  }

  function importText(text) {
    var parsed = RE.parseJSON(text);
    if (!parsed.ok) return say(parsed.error, true);
    var v = RE.validate(parsed.value);
    if (!v.ok) return say(v.errors[0], true);
    state.sel = 0;
    state.t = 0;
    setProject(v.project, true);
    say(v.errors.length ? "Import ho gaya, par kuch values theek karni padi (limits ke andar)." : "Scenes import ho gayi.", false);
  }

  function downloadBlob(blob, name) {
    if (state.objectUrl) root.URL.revokeObjectURL(state.objectUrl);
    state.objectUrl = root.URL.createObjectURL(blob);
    var a = doc.createElement("a");
    a.href = state.objectUrl;
    a.download = name;
    a.textContent = "Download " + name;
    var area = $("download-area");
    area.textContent = "";
    area.appendChild(a);
    a.click();
  }

  // ---------- export ----------
  function bindExport() {
    $("btn-export").addEventListener("click", function () {
      if (state.exporting) return;
      var prog = $("export-progress");
      var status = $("export-status");
      var notes = $("export-notes");
      notes.textContent = "";
      $("download-area").textContent = "";
      prog.hidden = false;
      prog.value = 0;
      $("btn-cancel-export").hidden = false;
      $("btn-export").disabled = true;
      status.textContent = "Video bana rahe hain...";
      state.playing = false;
      $("btn-play").textContent = "Play";
      state.exporting = RE.exportProject({
        project: state.project,
        aspect: state.project.aspect,
        quality: $("quality").value,
        getMap: getMap,
        onStatus: function (s) { status.textContent = s; },
        onProgress: function (f) { prog.value = f; },
        onDone: function (blob, ext, noteList) {
          state.exporting = null;
          finishExport();
          var name = "neel-sagar-reef-" + state.project.aspect.replace(":", "x") + "." + ext;
          status.textContent = "Video ready. Download karke share kar sakte hain.";
          noteList.forEach(function (n) {
            var li = doc.createElement("li");
            li.textContent = n;
            notes.appendChild(li);
          });
          downloadBlob(blob, name);
        },
        onError: function (text) {
          state.exporting = null;
          finishExport();
          status.textContent = text;
        }
      });
    });
    $("btn-cancel-export").addEventListener("click", function () {
      if (state.exporting) state.exporting.cancel();
    });
  }

  function finishExport() {
    $("export-progress").hidden = true;
    $("btn-cancel-export").hidden = true;
    $("btn-export").disabled = false;
  }

  // ---------- startup ----------
  function refresh() {
    updateForm();
    updateUndo();
    state.dirty = true;
  }

  function init() {
    state.project = load() || RE.validate({
      format: RE.FORMAT, version: RE.VERSION, name: "My reef", aspect: "16:9",
      scenes: RE.JOURNEY.map(function (tid, i) { return RE.sceneFromTemplate(tid, "journey-" + (i + 1)); })
    }).project;
    state.hist.push(state.project);
    fillTemplates();
    bindForm();
    bindSceneButtons();
    bindTemplates();
    bindTransport();
    bindJson();
    bindExport();
    $("life-list").addEventListener("change", listChange);
    $("plates-list").addEventListener("change", listChange);
    $("hud-list").addEventListener("change", listChange);
    ["plates-list", "life-list", "hud-list"].forEach(function (id) {
      $(id).addEventListener("click", listClick);
    });
    if (root.IntersectionObserver) {
      var io = new root.IntersectionObserver(function (entries) {
        state.visible = entries[0].isIntersecting;
        if (state.visible) state.dirty = true;
      });
      io.observe(canvas);
    }
    doc.addEventListener("visibilitychange", function () { state.dirty = true; });
    refresh();
    followTime();
    root.requestAnimationFrame(loop);
  }

  if (doc && doc.getElementById("preview")) {
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", init);
    else init();
  }
})(typeof window !== "undefined" ? window : globalThis);
