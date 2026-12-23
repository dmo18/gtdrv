# South Beach design (2026-12-01)

Design for docs/PLAN_SB.md items A, B, C, D and R (E1 is not approved). Builders work from
their brief in section 3 plus sections 1 and 2. The rules of docs/RECOVERY.md hold: a number
and a picture from the running game before and after, "still wrong" first in every release
note, nothing ships unverified. Facts below marked (measured) were read from the code or the
map data on 2026-12-01.

## 1. Asset feasibility (done 2026-12-01)

The session proxy refused no host. Every block came from the sites themselves.

| Source | Result |
|---|---|
| quaternius.com pack pages | Reachable. Pages for the Cars pack and the Ultimate Animated Character pack both show "License CC0". Files sit in public shared folders that can be listed and fetched by script |
| Quaternius rigged character | Downloaded `Casual_Male.gltf`: 2,048,792 bytes (base64 inside), 6,492 triangles, 8,804 vertices, one skin of 23 joints, 6 materials, no textures, 17 clips (Idle, Walk, Run, SitDown, StandUp, Shoot_OneHanded, RecieveHit, Death, PickUp, Punch and more). The folder lists about 50 characters on the same rig (Casual, Suit, Worker, OldClassy, male and female) |
| Quaternius cars | Folder lists Cop, NormalCar1, NormalCar2, SportsCar, SportsCar2, SUV, Taxi as OBJ and FBX only (no GLB). The file host answered "too many users have viewed or downloaded this file recently" for these files and for both License.txt files today: a temporary limit of the host, retry later |
| Kenney (official code host, `KenneyNL/Starter-Kit-Racing`) | Downloaded `vehicle-truck-red.glb`: 92,436 bytes, 946 triangles, 6 meshes (body and wheels apart), one shared 10 KB palette texture. README says models are CC0 |
| kenney.nl Car Kit page | Page loads (the site answers 403 to the client name "curl", 200 to another generic name) and says "45 assets, CC0". The archive link is signed for a browser session and refused a script: needs a real browser click (the repo's Playwright Chromium) or the owner dropping the zip into `assets-src/` |
| Rigged robot (three.js examples, by the Quaternius author) | Downloaded `RobotExpressive.glb`: 463,988 bytes, 3,237 triangles, 43 joints, 14 clips, README says CC0 1.0. Proof that a rigged CC0 GLB parses with our reader |
| poly.pizza, static.poly.pizza | 403 from the site's bot wall on both hosts. Not usable |

Verdict: feasible. People are solved (one pack, one rig, all clips needed except a door-open
clip). Cars are available but stylized low-poly: they read as a sedan, an SUV, a sports car,
far better than boxes, not photo-real. Scratch copies are not committed; B1 and B2 fetch
again, and commit each pack's License.txt beside the files.

Fallback if B1 cannot get ten usable cars in its first 60k tokens: keep the code-built
lofted bodies (render/carbody.js, loft.js) and give them three class silhouettes with
beveled edges and proper wheel arches. Honest note: that looks like today's cars with
rounder corners; the owner already calls today's cars boxes, so stop and ask first.

## 2. Architecture decisions

### 2.1 Asset pipeline
- Raw downloads and license texts live in `assets-src/` (committed, never shipped). Reason: proof of origin and repeatable bakes.
- `scripts/bake-models.mjs` (node, no new dependency, reads GLB, GLTF, OBJ with MTL, PNG palette) writes `public/assets/models/<id>.rwm` and `index.json`. Reason: `public/` is already copied to `dist/` and listed in the service worker, so files are offline with no build change.
- The game does not ship three's GLTFLoader. `.rwm` is our own binary (int16 positions, packed normals, a class id per vertex, LOD ranges, optional joints and weights), decoded by pure `src/core/modelformat.js`. Reason: geometry drops into the existing material classes (render/vehiclemats.js `CLS`: paint, glass, rubber, chrome, lamp), so paint choice works and the shader program count barely moves; decode is node-testable; files are about a third of a GLB.
- Loading: `fetch` from the page's own origin behind the loading screen, only the models the tier needs. Reason: no runtime network beyond the game's own files; works the same inside the Capacitor wrapper.
- No Draco, meshopt or KTX2 decoders. Reason: models are small; worker and WASM decoders are a risk on old phones and in the app wrapper.
- Colors are vertex colors; palette textures are baked away. Textures only for signs, neon and interiors, at most 1024 px (512 on Low).
- LODs are baked: LOD0 full, LOD1 by vertex clustering, LOD2 a shell. Cars: at most 6,000 / 1,500 / 300 triangles. People: at most 6,500 / 1,800 / 500.
- Size budget: car at most 250 KB, person at most 350 KB, shared animation table at most 600 KB, all models 8 MB, textures 3 MB, music 14 MB, code and maps 6 MB, icons 1 MB: 32 MB, 8 MB reserve under the 40 MB limit. `scripts/release-check.mjs` fails over 40 MB.
- Instancing: parked and far cars keep the existing one-call far body path with the LOD2 shell as its geometry. Far people are one instanced draw per body model.

### 2.2 Quality tiers (table lives in `src/core/tiers.js`, pure)
The three tiers and the 3 second benchmark exist (measured: core/qualitybench.js, graphics.js). New numbers; today is Normal 210 calls / 295k triangles, High 270 / 425k, 60 programs, Low unbudgeted.

| | Low | Normal | High |
|---|---|---|---|
| draw calls / triangles | 130 / 120k | 230 / 330k | 300 / 470k |
| shader programs | 48 | 64 | 64 |
| shadows | blob only | one 1024 map | one 2048 map, soft |
| bloom, neon glow | off, flat emissive | on | on |
| traffic alive / cars at LOD0 | 8 / 1 | 14 / 3 | 20 / 5 |
| people alive / skinned near | 12 / 2 | 28 / 6 | 40 / 10 |
| lit neon signs | 12 | 40 | 80 |
| texture size cap | 512 | 1024 | 1024 |

Reason for the rise on Normal and High: neon, fronts and interiors are new; cars and people cost no more than today thanks to LODs. Low is the 2022 budget phone floor: 30 frames a second.

### 2.3 People animation
- One rig (Quaternius, 23 joints). Clips are baked at 30 samples a second into one bone table (joint matrices per frame). Reason: a table lookup replaces a mixer per person; the peds system is already the slowest system on the owner's phone (5.6 ms).
- Near people (table above) are real skinned meshes posed from the table on the CPU, so aiming, ragdoll and sitting in a car can override bones. The player is always one.
- Far people are one skinned mesh (render/crowd.js): a copy of the shared figure per place, all on one skeleton, drawn in one call with the near people's own material. No new program (the delivery check's 60 is full). Reason: 28 walkers cost 1 draw, not 28.
- Outfit colors come from a palette row per instance or mesh; class ids are baked per vertex. Reason: clothing shop recolors without new materials.
- No baked per-vertex animation. Reason: 20 times the memory of a bone table for the same result.
- `ped.act` is one of: walk, run, idle, wait, sit, chat, flee, down (enum in `src/core/pedpose.js`). Logic sets it (C1), drawing maps it to a clip (B2).
- "Get in a car" is a half second blend from walk to the sit pose at the door. There is no door-open clip in the pack. Said plainly in the release note.

### 2.4 South Beach slice
- New region id `south-beach`, crop in region coordinates `{ x0: 4300, z0: -1460, x1: 5500, z1: 690 }`: 1,200 by 2,150 m, 1,592 buildings, 255 road edges, 22.3 km of road (measured).
- 5th Street is at z 578 to 637, 17th Street at z -1377 to -1335; 4th Street (z 726) and 18th Street (z -1545) are left out. Half a block of margin north and south. The sea is east of x 5210 at 10th Street.
- The street grid is turned about 11 degrees, so the straight crop holds Washington Avenue (x 4523 at 5th, 4751 at 17th) plus one to four blocks west of it. A1 may move an edge by up to 40 m so that no street runs along it.
- Its own data chunk from `scripts/split-map.mjs`. Reason: a 4 GB phone loads a sixth of the Beach region.
- `DEFAULT_REGION` becomes `south-beach`. Start stays Ocean Drive at 10th Street (4957.9, -124.5, heading 1.766).
- Saves: score, records and settings are global and untouched; position, car and garage belong to a map's session. Once (flag `rustwater.sbDefault`), a stored choice of `miami-beach` or none becomes `south-beach`; a saved Beach session inside the crop (60 m margin) moves with its position and car, otherwise it stays parked under `mapSessions` and the slice starts at the start point. Same pattern as `migrateMapChoice` (core/save.js).
- The five old regions get `preview: true`; the picker shows a Preview tag and the line "Not finished". No work on them.
- Roads cut by the crop end at the existing road-end barriers, except two travel links to the Beach preview: 5th Street west and Collins Avenue north.

### 2.5 Feels real: the numbers (constants in `src/core/realfeel.js`, pure)
- Distance: one unit is one meter of the real map; nothing is scaled. Ocean Drive from 5th to 15th Street is 1,479 m (0.92 mi); 5th to 17th Street is 1,989 m along Washington Avenue and 2,009 m along Collins Avenue (1.24 and 1.25 mi); 5th to 14th Street are 132 m apart on average (measured).
- Speedometer: HUD and cockpit dial show ground speed in m/s times 2.23694. Test: holding 30 mph for 1,000 m takes 74.6 s within 1 percent and the trip meter reads 0.6 mi.
- Speed limits: the map's `mph` tag when present (measured on edges), else by class: alley and service 15, Ocean Drive 20, residential 25, Collins and Washington 30, 5th Street 35, causeway 45.
- Traffic cruises at the limit times a seeded driver factor of 0.90 to 1.08, never more than 5 mph over; pulls away at 1.5 to 2.5 m/s2, brakes at 2.5 to 3.5, turns at 9 to 13 mph. Traffic reads `edge.mph` (today it uses three fixed speeds).
- Signals: 80 s cycle where an avenue meets a numbered street (avenue green 40, yellow 4, all red 2, street green 28, yellow 4, all red 2); 100 s on 5th Street. Stop signs: full stop of 1 s.
- Player cars: basic 0 to 60 mph in 9 to 11 s and 100 to 115 mph top; luxury 6.5 to 8 s and 130 to 150; sport 3.5 to 5 s and 160 to 185. Braking from 60 mph in 37 to 45 m. The chase camera does not widen below 45 mph.
- People: walk 1.4 m/s, brisk 1.8, flee 5.0 (today 7). Player on foot: walk 1.6, run 5.0 (today 2.4 and 6).
- Travel times, driven by a law-abiding scripted driver at noon with normal traffic: Ocean Drive 5th to 15th in 3.5 to 5.5 minutes; Washington Avenue 5th to 17th in 4.5 to 7 minutes; Collins Avenue 17th to 5th in 4.5 to 7 minutes. The phone's ETA (route length at 0.85 of the limit, plus 12 s per signal and 4 s per stop sign) must be within 20 percent of the driven time.
- Day clock: one game minute is 2 real seconds from 6 AM to 8 PM and 1 real second at night: a full day is 38 real minutes (today 14). A first start stays at 5:30 PM, so sunset and neon arrive within about 8 minutes of play. Job timers and ETAs are real seconds, never game time. Shops never close.

### 2.6 First person
- The car cockpit already exists (measured: render/carinterior.js, chasecam.js modes Hood and Cockpit). D1 adds hands on the wheel, an eye-level view on foot, one view button, and an eye point per modeled car in `assets-src/models.json`. Reason: build on what works.
- One button cycles Chase and First person (Cockpit in a car, Eye on foot at 1.62 m). The other existing views stay in Settings. The choice is saved.

### 2.7 Interiors
- A walk-in place is a pocket world: its own small collision world (`createCollisionWorld`) and a stand-in city object, passed to `stepWalker(w, controls, dt, world)` in place of the street world. Reason: the walker, wall sliding and walkable surfaces (world/landmarkshapes.js `K.walk`, entities/onfoot.js) work unchanged, and no building box on the street has to be cut open.
- While inside, the city group is hidden and traffic, pedestrians and police are not stepped; the clock runs. Reason: the room gets the whole frame budget on Low (room at most 12k triangles and 25 draws).
- Entry: on foot within 1.2 m of a door on a real footprint, the door swings, a quarter second fade, you stand inside. The room is built when the player comes within 40 m of its door. With a wanted level the door says "Lose the police first". A save made inside stores the street door position.
- The glass front shows one picture of the street taken at entry (Normal and High). Reason: it reads as the same place for one texture.
- Each place: one clerk (near person, idle), one greeting line as a caption, one buy panel. Shop names are invented.

### 2.8 Points as currency
- Balance is `score.total - progress.spent`. The lifetime total never drops, so records and medals keep working (measured: systems/score.js is the only ledger; there is no money code left). New pure `src/core/points.js`: `balance`, `canAfford`, `spend`, `owns`. Saved fields `spent` and `owned`.
- Prices in `src/core/prices.js`. Rule: D3 first measures points per minute in a scripted 10 minute normal drive; the cheapest item costs 5 minutes of that, the dearest car 2 hours, each job pays 3 to 6 minutes worth.
- Nothing a current save can already use is taken away. Shops sell new cars and paint, outfits, armor, ammo and the top weapons. No real money, ads or links anywhere.

### 2.9 Phone, jobs, radio
- Phone: a DOM panel shaped like a phone, opened by one touch button; apps Map (existing systems/mapui.js inside the frame, with ETA), Jobs, Radio, Camera, Settings (opens the existing menu). No web content. The game keeps running.
- Camera: the HUD hides, the frame is rendered and read in the same task (`canvas.toBlob`, JPEG), saved through the share sheet when the browser has one, else a download link; the last 12 photos stay in IndexedDB. Reason: works in Chrome today and in a wrapper later with no plugin.
- Jobs: pure state machines in `src/core/jobs.js` on top of the existing objective arrow, GPS, markers and `score.add(points, reason, x, z, true)` for pay. Street events and the daily list stay as they are.
- Radio: the three synthesized stations stay as the endless bed; each gets two recorded CC0 tracks (MP3, 96 kbps stereo, about 2.5 minutes, at most 2 MB each). Played by an `<audio>` element fed from a fetched blob into the music bus. Reason: MP3 plays in Chrome, Android WebView and iOS; a blob avoids range requests through the service worker; streaming avoids 30 MB of decoded sound per track.

### 2.10 App wrapper
Nothing here blocks Capacitor or iOS: relative URLs only, no dependence on the service worker for assets, WebGL2 only, sound starts on a touch, safe-area insets in the layout (A2), no plugin needed for photos.

## 3. Builder briefs

Rules for every builder: read CLAUDE.md, docs/RECOVERY.md and your brief. Edit only the files
you own. In `src/game.js` you may add at most three lines, each ending `// SB:<item>`; never
edit `package.json`, `public/sw.js`, `scripts/build.mjs` or another item's files (ask the
coordinator). Your proof script is `scripts/seen/<item>.mjs`, run by `npm run seen -- <item>`;
it writes `docs/seen/<item>.json` and pictures to `docs/preview/seen-<item>-*.png`. Record
the same numbers before your change. Append a STATUS.md entry with "still wrong" first.
Seeded randomness only, fixed 1/60 s steps, no allocation in per-frame loops.

### A3 Seen-in-the-game gate
Goal: one harness that every later item uses to prove its work in the running game.
Owns: `scripts/seen.mjs` (runner and helpers), `scripts/seen/` (folder and `_example.mjs`), `scripts/gate.mjs`, `scripts/release-check.mjs`, `package.json` (script `seen` only), `src/core/tiers.js`, `src/core/pedpose.js`, `docs/SEEN.md`, `test/seen.test.js`, `test/tiers.test.js`.
Must not touch: anything under `src/` except the two new pure files.
Decided:
- build once, serve `dist/`, headless Chromium at 780 by 360 (and any size given), `?map=south-beach` once A1 lands.
- Helpers lifted from scripts/caraudit.mjs, landmark-walk-shot.mjs and perf.mjs: `drive(route, mph)`, `walk(to)`, `hold(key, s)`, `shot(name)`, `budget()` (calls, triangles, programs), `stepStats()` (median and worst step ms), `slowPhone()` (4 times CPU slowdown, Low tier), `at(x, z, heading)`.
- A seen script exports `{ item, run(h) }` and returns `{ numbers, pass }` against thresholds written in the script. `tiers.js` holds the table of 2.2 exactly; `pedpose.js` the enum of 2.3.
- The gate runs every seen script with `--quick`. `release-check` fails when `dist/` is over 40 MB.
Acceptance in the game:
- `npm run seen -- _example` drives 300 m of Ocean Drive, prints calls, triangles and step time, saves one picture; a deliberately failing threshold exits 1.
- the gate lists each seen script with pass or fail and its time.
Node tests: tiers table shape and ordering (Low under Normal under High); seen result checker.
Model: Sonnet. Budget 0.25M tokens.

### A1 South Beach slice and real feel
Goal: South Beach is the default map and its streets, distances and clock feel real.
Owns: `src/world/regions.js`, `src/world/maps.js`, `scripts/split-map.mjs`, `src/world/data/south-beach.json`, `src/ui/mappicker.js`, `src/core/save.js` (map choice move only), `src/core/realfeel.js` (new), `src/world/miami.js`, `src/world/roadprofile.js`, `src/world/junctions.js`, `src/entities/onfoot.js` (two speed constants), `docs/SB_STREETS.md`, `test/southbeach.test.js`, `test/realfeel.test.js`, `test/regions.test.js`, `scripts/seen/a1.mjs`.
Must not touch: traffic.js, peds.js, police.js, render files, hud.js.
Decided:
- everything in 2.4 and 2.5. The day clock is set by passing the day length from `realfeel.js` at the one call of `createDayNight` in game.js.
- Street check: for each named street in the crop (about 26) take three pictures (mid block, a junction, a crossing) with scripts/road-audit.mjs and street-align.mjs, list lanes, turn lanes, crossings and parking against the map tags in `docs/SB_STREETS.md`, fix the top faults in the road code, never by editing data by hand.
- Repin fingerprints only with the reason written beside them.
Acceptance in the game (extend scripts/longdrive-browser.mjs and caraudit.mjs through the seen harness):
- the three reference trips of 2.5 inside their time bands; speedometer test within 1 percent; trip meter for Ocean Drive 5th to 15th reads 0.9 mi.
- a 10 km scripted drive in the slice logs stuck 0, off road at most 2, mesh faults at most 2; caraudit classes on sidewalk, median and overlapping all 0 for parked and lot cars.
- load time and memory before and after; a fresh profile starts on Ocean Drive; a profile saved in the Beach region inside the crop wakes at the same spot; the picker shows five Preview tags (picture).
Node tests: crop holds the start and both links; every edge in the crop has a limit from 2.5; migration cases (none, Beach inside, Beach outside, Downtown); clock length; walk and run speeds.
Model: Opus (road judgment from pictures). Budget 1.1M tokens.

### A2 Any Android phone
Goal: three automatic tiers that hold their budgets, a layout that works on every screen, a proven Low floor.
Owns: `src/render/graphics.js` (tier parts), `src/render/adaptres.js`, `src/core/qualitybench.js`, `src/ui/styles.js`, `scripts/perf.mjs`, `scripts/perf-scenarios.mjs`, `scripts/ui-test.mjs`, `test/qualitybench.test.js`, `scripts/seen/a2.mjs`.
Must not touch: `src/core/tiers.js` numbers (ask if one cannot be met), daynight.js, nightlights.js.
Decided:
- the tier table of 2.2 is the contract; systems read caps from `tiers.js` through `game.tier`. Low: no shadow map, no bloom, render height at most 720 px.
- The benchmark picks the tier on first run and the settings row can override.
- Layout at five sizes: 640 by 360, 780 by 360, 915 by 412, 1080 by 480 (tall), 1280 by 800 (fold open), with safe-area insets; every touch control at least 44 px and none overlapping.
Acceptance in the game:
- scripts/perf.mjs at five named spots in the slice (Ocean Drive at 8th, 10th and 13th, Washington at 12th, Lincoln Road), day and night, each tier inside its calls, triangles and programs.
- `slowPhone()` drive of 3 minutes on Low: median step under 12 ms and worst under 33 ms of script and simulation time; memory under 260 MB on Low.
- ui-test and touch-test pass at the five sizes with a picture each. Stated limit: headless Chromium cannot prove GPU frame rate.
- the last proof is the phone check line from a real budget phone when the owner has one.
Node tests: tier pick thresholds; no cap in Low above Normal.
Model: Sonnet. Budget 0.5M tokens.

### B1 Modeled cars
Goal: ten CC0 car models in three classes replace the code-built cars for player, traffic, parked and police.
Owns: `assets-src/cars/`, `assets-src/models.json`, `scripts/bake-models.mjs`, `src/core/modelformat.js`, `src/render/modelstore.js`, `src/render/carmodels.js`, `public/assets/models/`, `src/render/vehiclemesh.js`, `src/render/parkedfield.js` and `lotmesh.js` (geometry source only), `test/modelformat.test.js`, `test/carmodels.test.js`, `scripts/seen/b1.mjs`.
Must not touch: traffic.js, police.js, vehicle physics numbers, collision boxes.
Decided:
- pipeline of 2.1. Sources in order: Quaternius Cars (OBJ), Kenney Car Kit (GLB, fetched with Playwright Chromium or from a zip the owner drops in `assets-src/`), Kenney starter kits on its code host.
- Commit each License.txt; refuse any file whose license text is not CC0.
- Classes: basic (compact, sedan, taxi, pickup, van), luxury (large sedan, SUV, convertible), sport (coupe, supercar); police is the sedan or SUV with the existing light bar.
- No badges, names or plates of real makes.
- Each existing spec id maps to one model in `carmodels.js`; the model is scaled to the spec's box (at most 8 percent stretch) so physics, parking and audits do not change. Wheels are separate for spin and steer.
- A near car is at most 5 draws.
Stop point: after the first two cars are in the game, send day and night pictures and wait for the owner's yes before the other eight.
Acceptance in the game (extend scripts/caraudit.mjs, vehicle-shots.mjs, perf.mjs):
- pictures of all ten, three angles each; caraudit in the slice: every drawn car within 0.15 m of its collision box, wheels on the ground within 3 cm.
- budgets inside the tier table at the five A2 spots with full traffic; programs at most 64; models total under 2.5 MB; first load time rise under 0.4 s.
Node tests: encode then decode is exact; every model has three LODs under the triangle caps; every spec id resolves; every source folder has a CC0 license text.
Model: Opus for the pipeline and first two cars, Sonnet for the rest. Budget 0.8M tokens.

### B2 Modeled people
Goal: the player and pedestrians are animated CC0 figures that walk, run, idle, sit and get in a car.
Owns: `assets-src/people/`, `scripts/bake-people.mjs`, `src/core/animformat.js`, `src/render/peoplemodels.js`, `src/render/crowd.js`, `src/render/personmesh.js`, `src/render/ragdoll.js`, `public/assets/people/`, `test/animformat.test.js`, `test/peoplemodels.test.js`, `scripts/seen/b2.mjs`.
Must not touch: peds.js, onfoot.js, combat rules, `scripts/bake-models.mjs` (import its readers).
Decided:
- 2.3. Keep the exported API of personmesh.js (`createPersonMesh`, `updatePersonMesh`, `walkPose`) so systems do not change; a person past the near cap or 25 m moves into the instanced crowd.
- Six bodies from the Quaternius pack (three male, three female: casual, suit, worker), clips Idle, Walk, Run, SitDown, StandUp, Shoot_OneHanded, RecieveHit, Death.
- Foot speed matches ground speed: the walk clip plays at speed divided by its stride so feet do not slide. Fetch License.txt again and commit it.
Acceptance in the game (extend scripts/foot-review.mjs and perf.mjs):
- pictures of the player in each clip and of a crowd of 28 on Ocean Drive; foot slide under 5 cm per step measured from the drawn foot bone over 20 m.
- people cost at most 60k triangles and 12 draws on Normal, 20k and 5 on Low, with the peds system step time not above today's; get in and out of a car shows no pop over 0.3 m between frames.
- ragdoll still falls.
Node tests: bone table round trip; clip lengths; every `ped.act` maps to a clip; palette rows in range.
Model: Opus. Budget 0.9M tokens.

### B3 Ocean Drive street fronts
Goal: Art Deco hotel faces, awnings, neon, cafe tables and shop windows on the slice's three avenues, with real hotel names where the map has them.
Owns: `src/world/sbfronts.js` (pure), `src/render/frontmesh.js`, `src/render/buildings.js` (one hook to skip the default ground floor), `src/render/textures.js` (sign atlas), `test/sbfronts.test.js`, `scripts/seen/b3.mjs`.
Must not touch: nightlights.js, graphics.js, collision.js, the map data.
Decided:
- a front is a recipe on the street face of a real footprint: style (stepped deco, streamline, Mediterranean), three to five pastel colors, eyebrows, a center fin, porch, awning, sign.
- Names come from the map's named points (The Colony Hotel, The Carlyle, Park Central Hotel, Leslie Hotel, Cardozo, Breakwater, Clevelander, News Cafe are in the data, measured); other fronts get invented names.
- Signs are text drawn into one 1024 px atlas at load. Neon is emissive strips in one shared material, merged per tile, with the lit count from `tiers.js`.
- Cafe tables and umbrellas stand on the sidewalk strip only and collide through world/propsolid.js. Each front records an optional `door` point for D2.
Acceptance in the game (scripts/perf.mjs with RW_AT, miami-shots.mjs pattern):
- day and dusk pictures of eight named hotels from the Lummus Park side; at least 40 fronts on Ocean Drive between 5th and 15th; props on the roadway 0 (drawn-ground test from caraudit).
- budgets inside the tier table at Ocean Drive and 8th, 10th, 13th; walking the full east sidewalk of Ocean Drive never blocks the walker for more than 2 s.
Node tests: every front sits on a footprint edge facing its street; no table within 0.5 m of a curb; names unique; recipe triangles at most 900 near and 250 far.
Model: Opus. Budget 1.0M tokens.

### B4 Light and night
Goal: sunset and neon night that read well on a phone; soft shadows on Normal and High.
Owns: `src/systems/daynight.js`, `src/render/nightlights.js`, `src/render/shadowframe.js`, `src/render/graphics.js` (light, shadow and bloom parts; A2 has finished), `scripts/night-shots.mjs`, `scripts/seen/b4.mjs`.
Must not touch: tier numbers, frontmesh.js (ask B3's owner for a hook), the clock length in realfeel.js.
Decided:
- neon glows through the existing bloom on Normal and High and is plain emissive on Low; wet-look street reflections of neon stay within the existing sky reflection path; shadows per the tier table; people and cars get blob shadows on Low.
- No new full-screen pass.
Acceptance in the game:
- pictures at 6 PM, 7:30 PM and 11 PM game time at four fixed views.
- measured from the pictures: night street mean brightness between 18 and 35 percent, neon signs at least 3 times brighter than the wall beside them, sky to street contrast at sunset inside a stated band, HUD text contrast at least 4.5 to 1 at night.
- budgets inside the tier table at night; no frame over 33 ms when the lamps switch on.
Node tests: lamp switch hour; shadow settings per tier.
Model: Sonnet (the reviewer in R judges the pictures). Budget 0.4M tokens.

### C1 Pedestrians with sense
Goal: people wait at curbs, cross at crossings, sit, chat in pairs, run from danger and never stand in a lane.
Owns: `src/systems/peds.js`, `src/core/pedsense.js` (new, pure), `test/peds-sense.test.js`, `test/peds.test.js`, `scripts/seen/c1.mjs`.
Must not touch: personmesh.js, traffic.js, police.js, onfoot.js.
Decided:
- speeds from realfeel.js. Crossing only at crosswalks and corners, with the walk phase of the signal when there is one, else when no car arrives within 4 s.
- Sit spots come from benches and B3 cafe chairs when present; chat is two people idle facing each other.
- A siren within 40 m, gunfire within 40 m or a car closing at over 4 m/s clears people off the roadway toward the nearest sidewalk. Set `ped.act` from `pedpose.js`. Caps from `tiers.js`.
Acceptance in the game (drawn-ground classifier from caraudit):
- over a 10 minute watch at three corners, person-seconds in the roadway outside a crossing under 1 percent of all person-seconds (record today's number first); crossings on a red signal 0.
- reaction to a shot within 0.5 s for everyone within 40 m; a car driven at 30 mph down Ocean Drive for 1,479 m hits nobody who was on a sidewalk.
- at least 4 seated and 2 chatting pairs in view on Ocean Drive at noon (picture).
Node tests: curb wait, gap acceptance, flee direction, never a target point on a lane.
Model: Sonnet. Budget 0.5M tokens.

### C2 Traffic and siren
Goal: cars keep lanes, drive at real speeds, stop at lights and pull over for a siren.
Owns: `src/systems/traffic.js`, `src/core/yield.js`, `src/core/trafficspeed.js` (new, pure), `test/traffic-speed.test.js`, `test/yield.test.js`, `scripts/seen/c2.mjs`.
Must not touch: police.js, peds.js, road geometry, vehiclemesh.js.
Decided:
- speeds, accelerations and signal timing of 2.5; cruise from `edge.mph`.
- Siren rule: a car ahead within 80 m in the siren's lane or the next one moves right to the curb or parking strip and stops until the siren is 30 m past; a car at a red light may creep forward and right; cross traffic holds at the junction.
- Caps from `tiers.js`.
Acceptance in the game (extend scripts/caraudit.mjs and longdrive-browser.mjs):
- siren drive along Washington Avenue 5th to 17th through at least 20 cars: at least 90 percent yield before the player is within 15 m (record today's share first).
- mean traffic speed on each avenue within 3 mph of its limit when free; red light runs 0 in 10 minutes; caraudit traffic classes on sidewalk, median, wrong way and overlapping all 0 over 10 km.
- the reference trips of 2.5 still inside their bands.
Node tests: cruise speed per edge class, signal phase lengths, yield decision table.
Model: Sonnet. Budget 0.4M tokens.

### C3 Police finish
Goal: no police car left on a sidewalk, first contact under 25 s, nobody stuck, officers reach a player on foot.
Owns: `src/systems/police.js`, `test/policechase.js`, `test/police-chase.test.js`, `scripts/seen/c3.mjs`.
Must not touch: traffic.js, peds.js, road code.
Decided:
- Start from STATUS.md "S3 measured in the running game" and measure the slice first; the old numbers are from Downtown.
- Fix order: cars stopped across curbs, then stuck cruisers at heat 3 and 4, then officers on foot.
- On foot rule: when the player is more than 6 m from a lane, the nearest cruiser parks legally at the closest roadway point and two officers walk the rest. Officers use the same near-person cap as everyone (`tiers.js`).
Acceptance in the game (scripts/caraudit.mjs `--regions south-beach` plus a scripted 3 minute chase at each wanted level):
- police on sidewalk, median, grass or across a curb 0; overlapping another car 0; first contact under 25 s at every level; share of time a cruiser is within 60 m at least 0.6.
- no cruiser still for more than 8 s while wanted; player standing in Lummus Park 30 m from the road is reached by an officer within 40 s (picture).
Node tests: the existing chase gate tightened to these numbers; the on-foot approach.
Model: Opus (earlier attempts missed targets). Budget 0.4M tokens.

### D1 First-person view
Goal: one view button: windshield, dashboard and hands in a car; eye level on foot. Third person stays.
Owns: `src/render/chasecam.js`, `src/render/carinterior.js`, `src/render/fphands.js` (new), `src/ui/touch.js` (one button), `test/firstperson.test.js`, `scripts/seen/d1.mjs`.
Must not touch: vehiclemesh.js, personmesh.js, hud.js.
Decided:
- 2.6. Hands: two forearms, at most 400 triangles, cabin material class, on the rim at 9 and 3, turning with the wheel to 90 degrees, sleeve color from the outfit.
- Eye per model from `assets-src/models.json`, checked at least 0.15 m clear of the body. On foot the player's body is hidden and its shadow kept; aiming uses the existing aim.
- Motion settings (reduce motion) switch off head bob.
Acceptance in the game (scripts/vehicle-shots.mjs and landmark-walk-shot.mjs patterns):
- a cockpit picture for each of the ten cars with the road visible in at least 45 percent of the frame and the hood at 10 to 20 percent; the dial matches the HUD speed within 1 mph at 20, 40 and 60.
- a walk of 100 m in first person never shows the inside of a wall (near-plane test: no building triangle within 0.2 m of the eye).
- the button cycles views in a car, on foot and across getting in and out; budgets unchanged.
Node tests: eye clearance per model; view cycle state machine; saved choice.
Model: Sonnet. Budget 0.45M tokens.

### D2 Walk-in places
Goal: a car showroom, a gear shop and a clothing shop you walk into through a door, each with a greeting and a buy panel.
Owns: `src/world/interiors.js` (pure rooms and pocket collision), `src/world/sbplaces.js`, `src/systems/interiors.js`, `src/render/interiormesh.js`, `src/ui/shop.js`, `src/core/shopstock.js`, `test/interiors.test.js`, `test/shop.test.js`, `scripts/seen/d2.mjs`.
Must not touch: onfoot.js, collision.js, points.js and prices.js (read only), save.js.
Decided:
- 2.7 and 2.8. Doors sit on real footprints with a B3 front: showroom on Washington Avenue, gear shop on Collins Avenue, clothing on Lincoln Road.
- Showroom: three cars on the floor, a panel to pick model and one of 12 paints; the car is delivered to the garage. Gear: armor, ammo, top weapons on a plain wall; no gore, no talk.
- Clothing: six outfits, each a body model and palette. Greeting: one line of at most 60 letters. The panel shows price, balance and Buy, and Buy is off when the balance is short.
Acceptance in the game (scripts/landmark-walk-shot.mjs pattern):
- for each place the scripted walker goes from the sidewalk through the door, to the counter, buys the cheapest item and walks back out to the same street spot within 1 m (times, pictures inside and out).
- balance drops by exactly the price and the item is owned after a reload; the walker cannot leave the room through a wall over 500 random pushes.
- inside: at most 25 draws and 12k triangles, worst frame under 33 ms on entry; door refused with a wanted level.
Node tests: rooms closed (no gap over 0.3 m), counters reachable, every stock item has a price, buying twice does not charge twice.
Model: Opus. Budget 1.2M tokens.

### D3 Points
Goal: the score is the currency, shown top right, saved, with prices normal play affords.
Owns: `src/core/points.js`, `src/core/prices.js`, `src/systems/score.js`, `src/core/save.js` (fields `spent`, `owned`), `src/ui/hud.js`, `test/points.test.js`, `test/prices.test.js`, `scripts/seen/d3.mjs`.
Must not touch: economy.js beyond reading, shop files, phone files.
Decided:
- Everything in 2.8. The HUD shows the balance with the word POINTS; pending combo points stay where they are today.
- `spend` is the only way the balance goes down; it refuses a price above the balance and never goes below zero.
- The save sanitizer bounds `spent` to the total and keeps at most 200 `owned` keys. No save version bump: absent fields read as 0 and empty.
Acceptance in the game (scripts/ui-test.mjs pattern):
- a scripted 10 minute normal drive in the slice (limits kept, one near miss a minute) earns a recorded number of points; prices derived by the rule of 2.8 and listed in STATUS.md.
- balance on screen equals total minus spent after a spend and after a reload (picture); an old save with a large score loads with the same total and spent 0.
Node tests: balance math, clamps, hostile save values, every price a positive whole number in rule order.
Model: Sonnet. Budget 0.25M tokens.

### D4 In-game phone
Goal: a phone with map, jobs, radio, camera with photo save, and settings.
Owns: `src/ui/phone.js`, `src/systems/phone.js`, `src/core/photo.js`, `src/core/eta.js`, `src/ui/touch.js` (one button, after D1 has merged), `test/phone.test.js`, `test/eta.test.js`, `scripts/seen/d4.mjs`.
Must not touch: mapui.js internals (embed it), radio audio files, hud.js.
Decided:
- 2.9. Phone clock shows game time in 12 hour form. Map shows ETA in real minutes by the formula of 2.5. Jobs lists what `game.jobs` offers (empty state until D5).
- Camera has a shutter, a zoom of 1 to 3 times and a gallery of the last 12. Nothing in the phone opens a web address.
Acceptance in the game (scripts/ui-test.mjs and map-test.mjs patterns):
- open and close on touch at the five A2 sizes with no control overlap (pictures); ETA for the three reference trips within 20 percent of the driven times from A1.
- a photo taken on Ocean Drive is a JPEG of the frame size without HUD, under 400 KB, in the gallery after a reload; frame time with the phone open not worse than closed by more than 1 ms.
- offline-test passes.
Node tests: app state machine, ETA formula, gallery cap.
Model: Sonnet. Budget 0.5M tokens.

### D5 South Beach jobs
Goal: six paying jobs under 3 minutes each: valet, delivery, taxi fare, street race, photo hunt, getaway.
Owns: `src/core/jobs.js`, `src/world/sbjobs.js`, `src/systems/jobs.js`, `test/jobs.test.js`, `scripts/seen/d5.mjs`.
Must not touch: events.js, activities.js, daily.js, police.js, phone files (use `game.phone` and `game.jobs` only).
Decided:
- valet: take a guest's car from a hotel door to a garage bay inside the time with no hit. Delivery: three doors by car. Taxi: pick up a waiting person, pay by time and no hits.
- Race: a timed loop of Washington and Collins against three medal times (no rival cars). Photo hunt: photograph three named fronts (target within 40 m, inside the view, not hidden).
- Getaway: start at wanted level 2 and lose the police inside 90 s. Pay through `score.add` banked, by the rule of 2.8. Start points are markers on real spots and entries in the phone.
Acceptance in the game (scripts/loop-test.mjs pattern):
- a scripted player completes each job; recorded time under 180 s and pay shown and banked; failing each job (time out, hit, leaving) ends cleanly with no marker left; all six start from the phone list.
- budgets unchanged with a job running.
Node tests: each job's states and fail paths, pay table, every job spot inside the crop and off the roadway where it should be.
Model: Sonnet. Budget 0.65M tokens.

### D6 Radio music
Goal: three stations with recorded free-license music and a station strip.
Owns: `assets-src/music/`, `public/assets/music/`, `src/audio/radiotracks.js`, `src/audio/radioplayer.js`, `src/core/radio.js`, `src/ui/radiostrip.js`, `test/radio-tracks.test.js`, `scripts/seen/d6.mjs`.
Must not touch: music.js composers, master.js levels, phone files.
Decided:
- Everything in 2.9 on radio. CC0 only (no credit owed), from sources that state it per track (opengameart.org answered through the proxy on 2026-12-01).
- Commit a `LICENSES.md` row per track with source page and date. Six tracks, at most 2 MB each, 14 MB total.
- A station plays track, synthesized bed, track. The strip shows station and track name for 4 s on change.
Acceptance in the game (scripts/radio-shot.mjs, audio-test.mjs, offline-test.mjs):
- each station reaches a recorded track within 60 s (audio analyzer level above the silence floor, picture of the strip); switching makes no click (peak step under the existing test's limit).
- playing works offline after one load; memory rise while playing under 12 MB; `dist/` still under 40 MB.
Node tests: station table, playlist order from the seeded generator, license table complete.
Model: Sonnet, Haiku for gathering tracks and license rows. Budget 0.3M tokens.

## 4. Build order

One gate and one independent review per wave (R, about 0.17M each, 1.2M in all). Parallel
only where owned files are disjoint; `src/game.js` lines are merged by the coordinator.

| Wave | Items | Parallel | Needs | Release and the one thing to try |
|---|---|---|---|---|
| 1 | A3, then A1 | no, each alone | this design | 0.15.0: start on Ocean Drive, drive 5th to 15th at the limit and say whether the distance, the speedometer and the clock feel right |
| 2 | B1, C2, C3 | yes, three | wave 1 | 0.15.1: new cars; switch the siren on along Washington Avenue and watch traffic pull over |
| 3 | B2, C1, D1 | yes, three | B1 for D1; `pedpose.js` for B2 and C1 | 0.15.2: tap the view button in a car, then walk Ocean Drive among the new people |
| 4 | A2, B3, D3 | yes, three | wave 3 | 0.15.3: look at the hotel fronts from Lummus Park; points show top right |
| 5 | B4, D4, D6 | yes, three | A2 and B3 for B4; D1 merged for D4 | 0.15.4: wait for night on Ocean Drive, open the phone, take a photo, change the station |
| 6 | D2, D5 | yes, two | B1, B2, B3, D3, D4 | 0.15.5: walk into the showroom and buy a car with points; run the valet job |
| 7 | R final | alone | all | 0.16.0: full review, the 60 minute soak, fixes; play a whole evening |

Token budgets: A3 0.25, A1 1.1, A2 0.5, B1 0.8, B2 0.9, B3 1.0, B4 0.4, C1 0.5, C2 0.4,
C3 0.4, D1 0.45, D2 1.2, D3 0.25, D4 0.5, D5 0.65, D6 0.3: 9.6M. With R 1.2M: 10.8M tokens.
A builder that reaches its budget stops and reports; it does not push on.

## 5. Risks and stop points

1. Car look. CC0 cars are stylized low-poly. Stop after two cars (B1) and ask the owner with pictures. If refused: paid models need the owner's purchase and a license check, or the code-built fallback of section 1.
2. Kenney Car Kit and the Quaternius car files could not be fetched by script today. If still true at B1 start, ask the owner to download the two free zips and drop them in `assets-src/`.
3. Low tier at 30 frames a second cannot be proven without a real budget phone; headless proves budgets and script time only. Ask the owner for a phone check line from any older Android phone before 0.16.0.
4. The 120k triangle Low budget may not fit today's city before any new art. A2 measures first; if Low cannot reach it by shortening draw distance, stop and report rather than cut the tier table quietly.
5. Instanced skinning needs float textures and WebGL2. A phone without them falls back to near people only (12). If more than a few percent of 2022 phones lack them, ask.
6. Player walk and run speeds drop to real values; some may find walking slow. Easy to tune in `realfeel.js`; ask after 0.15.0.
7. The 38 minute day means night comes rarely in a short session. The first start at 5:30 PM covers it; the time setting stays. Ask after 0.15.0.
8. Weapons in the gear shop: nothing owned is taken away. If the owner wants weapons locked until bought, that is one rule in `prices.js`; ask before D2.
9. CC0 music with the right mood may be scarce. If six good tracks cannot be found, ask whether credited free-license tracks (credit line in About) are acceptable.
10. Real hotel names on fronts are facts of the street, shown as signs only. No logos. If any owner of a name objects later, the name is one table row.
11. Photo save differs by browser; the gallery inside the game always works. Saving to the phone's own gallery in the app needs a wrapper plugin later (not designed out).
12. Parallel waves raise merge risk in `src/game.js` and the save sanitizer. If a wave's merge fails the gate twice, the next wave runs one item at a time.
13. Road fixes in A1 can change map fingerprints used by many tests. Each repin is listed with its cause; more than ten repins in one change is a stop point.

Stop and ask the owner whenever: a license text is not plainly CC0; the download would pass 40 MB; a tier budget must change; a brief's acceptance number cannot be met after two tries; anything would need a network request, real money, ads, or content from another game.

## 6. Beach strip (2026-12-04)

Owner report: the beach beside Ocean Drive and 7th Street read as a jungle (trees, fences and bushes everywhere), and a bush or a fence stopped the player. The strip is now laid out by rule. Code: `src/world/sbbeach.js` (the strip and its numbers), `dressStrip` in `src/world/lots.js` (what stands where), `src/render/lotmesh.js` (tower, lounge chair, promenade color). Proof: `npm run seen -- beach`, `test/sbbeach.test.js`.

Where: east of a reference line inside the strip box (`STRIP_BOX`, x 4317 to 5500, z -1460 to 690). From 5th Street to 14th Place the line runs 10.5 m east of Ocean Drive's center line. North and south of that it is 6 m past the last building. Everything between the line and the water is the strip; every free cell in it is typed by rule, whatever the map said. The strip and the district styles are rules of the place, not of the map id: the South Beach slice, the Beach region and the whole map read only what lies in the box and build the same lots and buildings there (styles reach 500 m past the box, the town the slice builds round its crop).

| Band | Distance east of the line | Ground | What stands there |
|------|---------------------------|--------|-------------------|
| Lawn (Lummus Park) | 0 to 40 m (12 m where the line is a building line) | grass | a curb walk 2.5 m wide beside the line; a cross walk to the promenade every 40 m; palms every 10 m in three rows (7 m from the line, mid lawn, 2.5 m short of the promenade). A piece of lawn the rows leave under the density floor (one thing per 60 m2) gets further rows 6 m apart on the same lattice |
| Promenade | the next 8 m | coral pavers, 6 m wide | a lamp and a bench by turns, one of each every 20 m, on the lawn side |
| Open sand | from there to 30 m short of the water | sand | nothing. It belongs to no lot (open ground like a verge), so the density floor does not ask for anything there |
| Shore beach | the last 30 m to the water | sand | a lifeguard tower every 200 m, 22 m from the water; one umbrella with two lounge chairs at about one spot in three (spots 20 m apart), 8 to 20 m from the water |

Rules:
- No fence, hedge, shrub or bed in the strip. No rail fence round any green on the South Beach map.
- Soft props: hedges, shrubs, beds of shrubs, beach umbrellas and lounge chairs have no collision shape on any map (`mode: 'soft'` in `src/world/propsolid.js`). A yard fence or gate left on the South Beach map is marked `soft`: a walker passes through it and a car knocks it flat at any speed, losing 2 percent of its speed (`SOFT_FENCE`). The chain link round the two building sites the map holds is the one fence that still stops a car under 11 mph.
- A shop door is still never placed behind a hedge, a bed or a fence (`src/world/sbplaces.js`), so the three walk-in places stay where they were.
- Police on foot (heat 2 and up) now walk on to 30 ft (9 m) when they see the player across open ground; they used to stop at 43 ft (13 m), which on the open lawn was as near as they ever came (`src/systems/police.js` thinkOfficer).
- Trees: a trunk still blocks. In the strip palms stand only on the rows, at z multiples of 10 m, so a straight line half way between two palms is always free.
- The scattered seawall palms and the avenue palms of the old pass are not planted inside the strip.
- Park pavilions the map holds (the Art Deco Welcome Center, rest rooms) stay where they are.

## 7. District styles (2026-12-04)

One table, `SB_DISTRICTS` in `src/world/sbstyle.js`, read by the building style step (`applyDistrictStyles`, called from `src/world/miami.js`), by the Ocean Drive fronts (`src/world/sbfronts.js` takes its styles, wall colors and neon colors from the Ocean Drive row) and by `test/sbstyle.test.js`. A building's district comes from where its footprint stands; all boxes of one footprint share district, style and color. A height over the district's cap is cut to the cap (landmarks keep theirs).

The map runs from Meridian Avenue to the ocean and from 5th Street to 17th Street. Alton Road, West Avenue and the marina and bay side are west of it and are not in the game yet; they get a row when the map grows.

| District | Where | Building types, heights | Facade style | Palette | Signs | Street trees | Furniture | Lighting |
|----------|-------|-------------------------|--------------|---------|-------|--------------|-----------|----------|
| Ocean Drive Art Deco strip (`oceandrive`) | east half of the Collins to Ocean Drive blocks, 5th to 15th Street | small hotels and cafes, 3 to 5 floors, at most 72 ft (22 m) | stucco; fronts stepped, streamline or Mediterranean | 12 pastels (pink, butter, mint, sky, lilac, peach, cream) with white trim | neon name on the parapet, vertical blade sign, striped awnings | palms | cafe tables and umbrellas on the forecourt, low porch walls | neon tubes, warm windows, low lamps |
| Beach and Lummus Park (`lummus`) | the beach strip (section 6) | pavilions, 1 to 2 floors, at most 39 ft (12 m) | stucco | white, mint, pink, butter | painted board | palms in rows | lifeguard towers, promenade benches, umbrellas and lounge chairs | promenade lamps every 130 ft |
| Collins Avenue hotels (`collins`) | east half of the Washington to Collins blocks and the west half of the Collins to Ocean Drive blocks | hotels and apartment hotels, 3 to 10 floors, at most 131 ft (40 m) | stucco | whites, creams, pale aqua and pink | blade sign, name over the door | palms | planters, valet stands, bike racks | street lamps, lit lobbies |
| Oceanfront hotels and condo mid-rises (`oceanfront`) | east of Collins north of 15th Street; east of Ocean Drive at its two ends | hotel slabs and condo mid-rises, 8 to 17 floors, at most 197 ft (60 m) | stucco, white and smooth; streamline front where one faces Ocean Drive | white, cream, pale blue gray | name on the porte cochere | palms | hedged drives, pool decks toward the beach | uplit palms, lit balconies |
| Washington Avenue shops (`washington`) | within 180 ft (55 m) of Washington Avenue | shops with flats over, 1 to 4 floors, at most 66 ft (20 m) | stucco | sand, peach, aqua, cream | shop boards and awnings | palms | bus shelters, bins, bike racks, meters | street lamps, lit shop windows |
| Lincoln Road low shops (`lincoln`) | within 180 ft (55 m) of Lincoln Road, west of Collins | shops and cafes on the walking street, 1 to 3 floors, at most 59 ft (18 m) | stucco | white, cream, pale aqua, pale pink | flat shop boards, no blades over the walk | palms | planters, benches, cafe umbrellas | low lamps, lit shop windows |
| Espanola Way (`espanola`) | within 100 ft (30 m) of Espanola Way, west of Washington | Mediterranean village houses, 2 to 3 floors, at most 46 ft (14 m) | stucco | peach, salmon, ochre, cream | small hanging boards | shade trees | cafe tables, planters | string lights, lanterns |
| Flamingo Park apartments (`flamingo`) | west of the Washington Avenue band | garden apartments and walk-ups, 2 to 4 floors (a few older slabs up to 112 ft, 34 m) | stucco | sand, tan, sage, pale blue, cream, pink | house name by the door, no shop signs | shade trees | low walls and hedges, cars at the curb | street lamps under the trees |
| 5th Street gateway (`fifth`) | 5th Street and south, from half a block north of it | shops, offices, a few mid-rises, 2 to 8 floors, at most 118 ft (36 m) | stucco or plain office | cream, sand, pale blue | shop boards, chain signs | palms | bus shelters, signals, bins | tall street lamps |
| City Center and Convention Center (`citycenter`) | north of Lincoln Road, west of the Collins band | civic halls, offices, garages, 2 to 14 floors, at most 197 ft (60 m) | stucco, office or glass (the only district where glass is allowed) | white, stone, pale gray blue | civic names in metal letters | palms | plazas, flag poles, bollards | tall street lamps, lit plazas |

What the code enforces today (checked per building in `test/sbstyle.test.js`): the facade style, the wall color, the height cap, one look per footprint, the front style and colors on Ocean Drive, and palm or shade tree per district for the curb trees. Street lights, street name signs, sidewalk furniture, palms on the main streets and the Lincoln Road neon are enforced by the street kit (section 8). Still words only: shop boards and blade signs off Ocean Drive, bus shelters, valet stands, flag poles, string lights.

## 8. Street kit (2026-12-07)

Owner: "your visuals, building types and styles need to match". One table, `SB_KIT` in `src/world/sbkit.js`, one row per district of section 7 (the Collins and oceanfront rows north of the style box are the Mid-Beach kits `collinsNorth` and `oceanfrontNorth`). `applyStreetKit` runs at the end of the city build (`src/world/miami.js`, step 12b) wherever the district styles apply (the slice, the Beach region and the whole map build the same kit there). Every item it places carries a placement spec, so `src/world/streetscape.js` settles it on the real curb, off the drivable surface, like every other street prop. Proof: `test/sbkit.test.js`, `npm run seen -- sbkit` (pictures `docs/preview/seen-sbkit-*.png`).

| Family | Kits | Street lights | Street name signs | Furniture (main streets only) | Trees on the main streets |
|--------|------|---------------|-------------------|-------------------------------|---------------------------|
| Art Deco | `oceandrive`, `lummus`, `collins`, `oceanfront` (south), `espanola`, `flamingo` | Art Deco post, 4.8 m (16 ft): fluted teal column on a cast base, white globe on top; acorn posts, 4.4 m, on Espanola Way and the Flamingo Park blocks | white post, teal band, ball finial, aqua plates | Ocean Drive: bench and bin by turns; Collins: bike rack and bin; Espanola Way: planter and bench | palm boulevards (Ocean Drive, Collins): palm and lamp by turns every 13 m (43 ft); Espanola Way: shade trees |
| Commercial | `lincoln`, `washington`, `fifth`, `citycenter` | Lincoln Road: low white mall posts, 4.2 m, every 24 m (79 ft); the others: cobra heads, 7 m, every 30 to 32 m | dark bronze post with a cap, blue plates | Lincoln Road: planter, bench, planter, bin; Washington: bin, bike rack, bench; 5th Street: bin, bench; City Center: bollard, bin, bollard, bench | palms half way between two lamps |
| Mid-Beach | `collinsNorth`, `oceanfrontNorth`, `arthurgodfrey`, `midbeachhomes` | cobra heads, 7 m, every 30 to 40 m | gray post, green plates (as before) | Collins: bins; 41st Street: bin, bike rack, bench | 41st Street: palms |

Rules (each checked in `test/sbkit.test.js`):
- Lights: every lamp in the districts is its kit's style and height; one style along a block (a block takes the kit of its middle); as many lamps as fit the block at about the kit's spacing, evenly spaced, on both sides staggered by half a spacing (the two residential kits: the sides take turns). On a palm boulevard (`world/propsolid.js` miamiPalmSpots: a palm place every 13 m) a lamp stands on every second palm place, the sides one place apart, so each side reads palm, lamp, palm: Ocean Drive between 5th and 15th Street measures 24 to 28 m (79 to 92 ft) between lamps on every block side. The old lamps (one every 34 m, sides by turns, all the same pole) are gone from the districts.
- Furniture: only on the kit's main streets, only its kinds, a quarter of a spacing past a lamp (on a boulevard half way to the next palm); on a road's 1.8 m (6 ft) sidewalk only benches, bins, bike racks and bollards (planters need a mall); never on the drivable surface (the settle's own test, and every shape of the prop); never in the path from a door to the curb (1.3 m, 4 ft, either side of the line from each Ocean Drive hotel door and each Lincoln Road shop door), the same for lamps and kit trees; never on a cafe table.
- Light props keep giving way: benches, bins, bike racks and signs keep break speed 0; lamps keep 8 m/s; palms, trees, planters and bollards stay solid.
- Signs: every street name sign in the districts has its kit's style (the post, band, finial and plate tint in `src/render/props.js`).
- Neon at night: every Ocean Drive hotel front carries its neon (`world/sbfronts.js`, unchanged); every Lincoln Road shop front (`shopNeon`: the face of each lincoln footprint that faces the mall within 30 m) gets a tube over the shop window, one under the parapet, a frame round its door in the middle and stepped ends, in the lincoln row's neon colors (`SB_DISTRICTS.lincoln.neon`). Drawn in the fronts' own neon material (`src/render/frontmesh.js`): one more draw near Lincoln Road, no new shader program.
- Lamp light: a post lamp's light pool and glow point sit on its post (`arm` 0), a cobra head's 1.75 m out over the road (`src/render/nightlights.js`, `src/systems/daynight.js`); the globes and lanterns are in the glow layer.
