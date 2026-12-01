# Neel Sagar Reef Engine

A small, local-first underwater reef motion studio. You make a timeline of scenes (sea surface, shallow reef, coral gardens, a deep drop-off, then a change into a mangrove and jungle world), tweak them, and export an MP4 video. Everything runs in your browser.

- No account, no login, no uploads. Your scenes stay in your browser storage.
- No AI, no backend, no libraries, no build step. Plain HTML, CSS and JavaScript (ES5 style).
- The geography is invented and generated from a seed. It is not a real coastline, and it makes no real-accuracy claims.
- The numbers panel (tide, temperature, current, depth) is illustrative only. These are made-up animated numbers for looks, not measurements.

## What is inside

1. **Timeline of scenes.** Add, duplicate, move, delete and undo scenes. Scenes play in order.
2. **Templates.** 11 starter scenes (surface dive, shallow glide, coral gardens, deep drop-off, manta flyby, turtle crossing, fish school, dusk reef, night plankton glow, jungle transition, reef starts here). "Load full journey" sets up the five-scene journey in one tap.
3. **Scene settings.** Length, atmosphere (day, dusk, night), world (reef or mangrove and jungle), map seed, islands, camera start and end, light rays, bubbles and plankton, route style, title card, labels, marine life, and the numbers panel.
4. **Canvas clicks.** Tap the preview to add a pin, a route point or a glow zone. Pick the mode above the preview.
5. **Scene JSON.** Download your scenes as a JSON file, import a JSON file, or paste JSON. Bad or out-of-range values are clamped to safe limits.
6. **MP4 export.** Sizes 16:9 (desktop), 9:16 (reels), 1:1 (square) and 4:5 (feed). Encoded in the browser at 30 fps. Up to 180 seconds. A Stop button cancels an export.

## How to use

1. Open `index.html` in a recent Chrome, Edge or other Chromium browser. On a phone, open the GitHub Pages link.
2. Press **Load full journey** for a ready-made 35 second film, or start from a template.
3. Press **Play** to preview. Tap the preview in Pin, Route point or Glow zone mode to add marks.
4. Pick a Size, then press **Make MP4**. When it is ready, a download link appears.
5. Optional: download the scene JSON to keep a copy, and import it later.

## Tested

- Unit tests (run with Node, no install): core data rules and limits, the geography generator, the frame renderer for every template and every size, the template set, the MP4 file structure, and a syntax and link check over all files.
- Headless Chromium on Linux, against the real page:
  - The page loads with no console errors at phone width (390 px) and desktop width (1280 px). Screenshots were checked by eye.
  - Play, scene selection, pin on canvas, add and replace template, undo, paste JSON import, and the Hinglish error for bad JSON.
  - Full 35 second journey exported at 16:9. It finished in about 25 seconds.
  - A 7 second 9:16 export was checked with ffprobe: H.264, 1080 x 1920, 30 fps, 7.0 seconds.
  - Stop during an export cancels it and the page returns to normal.

## Not tested

- Real phones and tablets, including iPhone Safari and Android Chrome.
- Firefox and Safari desktop. Some browsers may not have the video encoder, and then the app falls back to a WebM recording made in real time. That fallback is not tested.
- Exports at the 180 second limit, and on slow or low-memory devices.
- Reduced-motion behaviour, checked only by reading the code.
- Long-session memory use and very large imported JSON files.
- Playback of the exported MP4 in every player. The file was checked for structure, not watched on every device.

## Known limits in v1

- **No audio.** Exports are video only, no sound and no music. This is planned for later, not in this version.
- Video only, one video track.
- The map is generated from the seed, so the same seed always gives the same map. Changing the seed changes the whole map.

## Attribution

- The MP4 writer in `js/mp4.js` is copied from the QuickReel Studio project in this same workspace, with only the namespace changed to this app.

## Files

- `index.html` - the page.
- `css/style.css` - layout and styles (mobile first, three columns on wide screens).
- `js/core.js` - scene data, limits, validation, timeline, undo history.
- `js/render.js` - draws one frame of the reef for a given time. The preview and the MP4 use the same code.
- `js/geo.js` - the seeded, invented geography and the map painting.
- `js/templates.js` - the starter templates and the journey.
- `js/export.js` - MP4 export with WebCodecs, and the WebM fallback.
- `js/mp4.js` - the MP4 file writer.
- `js/app.js` - the editor screen.
- `tests/` - the tests.

## Privacy

Everything happens on your device. The only thing saved is your scene data in this browser's local storage, which you can clear at any time. Nothing is sent anywhere.
