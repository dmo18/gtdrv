# Engineering notes

Detail moved out of `docs/PROJECT_MEMORY.md` (2026-12-20) to keep that file
near 12 KB. Facts here were verified when written; check the repo before relying on them.

## Proven solutions

- Shared live cap (core/spatial.js LIVE_CAP 80): berth craft count against it,
  so the fleet holds craft only within FLEET_LIVE_M 700 m (put away untouched
  past 900 m; map still shows empty berths). Before 0.58.47 every berth (41
  craft) was alive and only 8 of 40 parked cars spawned. Check:
  `scripts/exit-car-lab.mjs` (Exit Lab workflow), median nearest enterable car
  after exit must stay under 40 m.
- People geometry stored compact (normals and colors 16 bit, bone data in
  bytes, colors at half value with the material color 2): 7.0 to 4.2 MB for
  every look's two bodies, pixel-identical. People v2 (pedestrians on the
  Blender head, social clips of chatting pairs) sits behind
  `src/core/peoplestyle.js`; People Lab is `scripts/people-lab/run.mjs`,
  in-game shots `npm run seen -- people [--people=v2]`.
- Build-time traffic LOD packs removed on-phone model work (0.58.24); worker
  unpack moved the rest off the driving thread (0.58.25).
- Android HOME pauses and saves on `pagehide`/`freeze` (0.58.22).
- Look pass (2026-12-18, D approved): Low tier building shadows come from
  the AO contact frames swept along the sun in the vertex shader
  (`src/render/castshade.js`, stencil on, no extra calls or triangles);
  sun-side haze glow in the fog chunk (`hazeglow.js`); golden hour a third
  longer with the same day length (`daynight.js clockRate`). Screenshot
  harness: `scripts/look-shots.mjs` + `look-sheet.py` (hold the tier, set
  the hour again after a tier change or the Low look is stale).

- Pop-free road detail (0.58.47): paint, decals and AO/Low building
  shadows fade by `cityFade`/`uFadeFar` before the tile middle level
  (`realcity.js` fadeR), so no 300 m block appears at once. On Low the cars'
  own sky map runs at the scene's environmentIntensity (`carEnvIntensity`);
  at 1 it washed paint out. The tone lift works on luminance only.
  The title draws at 30 fps (`TITLE_FPS`); sound bank slices and the map
  raster run a slice a frame.

- [decision] D 2026-12-20 (reference videos are bright noon street play):
  new games start at 10:30 (`miami-spots.js startView.time`); the title
  stays at dusk. Window glass by day: `frontmesh.js glassWindows`, facade
  pane maps `textures.js paneCanvas`.

## Blender Lab

- [fact] Blender Lab (`blender-lab.yml`, `scripts/blender-lab/`, 2026-12-20,
  D: Blender runs only in GitHub Actions, never in chat): headless bpy removes
  faces no camera sees (13 to 31 percent of a body) and bakes occlusion, then
  the game's own reduceFleet makes the levels at unchanged budgets; output is
  drop-in `dist/lod/<key>.js` plus before/after sheets on `review/blender-lab`.
  Blender's Decimate at 1,000/500 triangles tore bodies: keep lablod.js for
  reduction. No Blender MCP is reachable from cloud sessions (it drives a
  Blender on the owner's own computer; same bpy API).

## Withheld 2026-12-17

- [decision] 2026-12-17: all current vehicle and craft approvals withheld
  (PR 185 SUV, crossover, minivan, pickup, crew cab, panel van, box truck;
  PR 186 Surfline 24, Tern Roadster, Merlin RS, Wake Dart, Gator Copter).
  Old box truck design rejected. None of PR 194 is approved either. Keep
  all code, generators and candidates.

## Glitch Lab, Low car glass, sound bank jobs

- [fact] Glitch Lab (`scripts/glitch-lab.mjs`, `glitch-lab.yml`, 0.58.47):
  title pacing on a played 60 Hz refresh, starter car paint Low vs Normal,
  player car glass (present, not pale, 2 hours, 3 views), traffic car pop
  and shade at each distance level switch (same spot, both levels), road
  detail pop when far tiles switch. Built after D found these on 0.58.46 and
  0.58.50 by hand; `--dist` checks old builds.
- [fact] Lab near level (Low's own car, close traffic) draws the model's
  see-through glass mesh; reduced L1/L2 bake glass opaque, lit to match
  (no metal, no clear coat, no skyline). Starter paint 0x1d4f9c (was indigo
  0x392965; `starterPaint` maps saved old paint).
- [fact] A bank sound may be a generator (`*name(rng)`, `yield` between
  stages, `yield* harmonizeParts`): banks.js runs a stage a job, same
  samples. Keep any single main-thread task under ~10 ms on a desktop:
  GitHub's runner at 4x CPU is about 10x (glitch-lab title, limit 150 ms).

## Android audio

- [fact] Android Chrome 'balanced' = 20 ms buffer; Android asks 0.05 s
  (`ANDROID_LATENCY`, ?audio=balanced to compare). Silent beds park via
  `level()`; radio/score scheduled 1.5 s ahead. Feedback report `audio:`
  line has underruns (playbackStats). docs/AUDIO.md "Lock-ups".

## Street stream budget

- [fact] Street stream budget (realcity.js update): ground driving at any
  speed is capped at FAST_DRIVE.ms (3) a frame; only an unbuilt tile under
  the car or a broken prop's tile gets the CATCH_MS (8) burst (PR 262).
  Check: Stream audit workflow, six scenarios (ordinary, 40 mph, sudden
  turns, rapid camera, max Low and Normal), head vs base; stream-drive
  also reports shader programs made mid-drive.

## Memory soak 2026-12-20

[open] Two-hour soak on live da54fd9 (run 50654245678, 2026-12-20):
  +11.57% (85.2 to 95.1 MB); without V8 compiled code (soak.mjs
  growthNoCode, diagnostic only) +6.67%; compiled code alone 27.9 to 33.9 MB.
  Plateau after 50 min, no leak. Target stays on the total. D authorized
  continued memory optimization; no repeat soak without a new question.

## Frame pacing and first run

- [open] Frame pacing: the 36 to 55 ms steps at 4x CPU are V8 full
  collections (stream-drive --trace-gc), about two a minute, landing in
  whichever system runs; garbage about 375 KB a frame on Normal
  (--alloc: ground net1Job, vehicle step, realcity update, traffic).
- [open] First run only: the quality probe switching tier behind the title
  compiles about 15 programs in one frame (0.5 s in headless); sound bank
  jobs up to 26 ms each on desktop.

## Car shadows under vehicles (2026-12-20)

Two layers ground a car, both cheap (no extra calls or programs):
- Contact rings in the car's glass draw (`carbody.js` CONTACT_RINGS, class
  SHADOW, also copied into Blender models by `authored.js` withShadow).
- One instanced ground blob per car (`effects.js` fx-shadows, texture from
  `castblob.js` blobAlpha), plus on Low the sun-cast blob in the same draw.
Cause of the "dark rectangle under every car": the blob texture was a
blurred canvas rounded rectangle read by its red channel; canvas pixels are
unpremultiplied, so red stayed 255 wherever the blur left any alpha and the
blob was a solid 62% box 1.08 car lengths by 1.2 widths. The rings were a
near-square outline 0.56 dark at the body edge, cut 0.32 m past it. Fixed by
a computed oblong texture (soft edge, round corners) and rounder rings with
a long faint tail, same triangle count. Check with `scripts/shadow-shots.mjs`
(`--close`: held camera, same car and paint in every build).

## Key directories

- `src/game.js` wiring; `src/core/tiers.js` graphics tiers and budgets.
- `src/render/carbody.js`, `vehiclemesh.js`, `authored.js`, `graphics.js`
  vehicle rendering and distance levels; `fleetworker.js`, `lodpack.js` traffic
  model packs; `realcity.js` world streaming and caches.
- `src/ui/touch.js`, `hud.js`, `hudzones.js`, `menu.js`, `title.js` controls
  and menus. `src/audio/` sound engine.
- `scripts/` labs and audits; `scripts/play-lab/` QA driver and Android lab.
- Docs: `PLAN.md`, `STATUS.md` (huge: search, never read whole),
  `RELEASE.md`, `PERF.md`, `ANDROID.md`, `VEHICLE-V6.md`, `AUDIO.md`, `UI.md`.

## Moved from project memory (2026-12-23)

Entries moved out of `docs/PROJECT_MEMORY.md` to keep it short; the text is unchanged.

### Vehicle generators (cage and trimmed-surface)

- [fact] Cage generator (Blender, `scripts/blender-kit/cage.py`, designs in
  `cage_designs.json`, lab `tallgrass-lab.yml`): one SUV section template per
  car; good for SUV, crossover, sedan, midsize, convertible, taxi, not for
  categories that need their own construction. Lamp housings stop where the
  nose turns away (`_clip`). D approved its Tallgrass, Sandpiper, Brigham
  (2026-12-22); spec height also drives handling (`tallK`), camera and dash.
- [fact] Trimmed-surface generator (`scripts/blender-kit/coupe.py`, one dict
  per car in `coupe_designs.py`, lab `coupe-lab.yml`): each car from its own
  plan, section and roof curves; lamps and windows cut as outlines, no
  booleans. D approved its Kestrel, Redtail and (second drawing, a rounder
  fastback; the flat-nosed three-box was "ugly") Marlow, 2026-12-22. Keep bodies
  widest at the shoulder line or the fender shadow goes blocky in the game.

### Smoke 80 m/s street check

- [fact] Smoke's 80 m/s street check (`scripts/play-lab/graphics.mjs`) counts
  work, not time, and starts each of its four drives cold (`stream.cold()`,
  four start tiles, the car standing 0, 20, 30, 60 frames first): the same
  numbers on every machine. Its old one-in-three failure was a half-built
  side tile finished before the street ahead; the streamer now sets that
  tile aside (`parked`, `test/streamroad.test.js`). Passes at 0.01 ms a
  clock reading, fails from 0.015: little headroom, so a real slowdown shows.

### Player looks and wardrobe

- [fact] Player looks (2026-12-22, D: "change/skin ur character (more videos/ads)"): `core/charlook.js`
  (hair, build, skin as `wallet.body`; free), `core/wardrobe.js` + `ui/wardrobe.js` (the Seagrape Threads
  screen). Every sold outfit and dyed hair color is in `VIDEO_KEYS`; story outfits never. Skin tone is
  on (`BODY_SKIN_READY`, 8 tones; the hero head follows `look.skin`). Streetwear outfits are drawn by
  `render/persongear.js` through `setPersonGear` (prints, hats, shades; near body only, far budget 900).

### Glitch Lab

- [fact] Glitch Lab (`scripts/glitch-lab.mjs`, `glitch-lab.yml`): title pacing,
  starter paint and glass, level-switch pop and shade, road pop; its title
  limit is 150 ms at 4x CPU. Detail, Low car glass and bank-sound jobs:
  ENGINEERING_NOTES.

### Body kits

- Body kits (2026-12-22): a car's body geometry also holds its road contact shadow (`CLS.SHADOW`) and changes
  while driven (traffic level, full model). Anything fitted to a body must skip the shadow and refit per
  geometry: `src/render/kitfit.js` (outline maps, parts cut to the body), `test/kitfit.test.js`.
