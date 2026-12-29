# Performance budgets (data for scripts/perf-scenarios.mjs)

Source: docs/PLAN_V2.md section 4. The runner is `scripts/perf-scenarios.mjs`
(desktop headless Chromium with the software renderer, phone size 915x412; the 4x rows use
Chrome DevTools Protocol CPU throttling as the mid-range proxy).

    npm run perf:scenarios                  measure, write shots/perf-scenarios.json, print tables
    npm run perf:scenarios -- --check       the same, then fail when a budget of the current milestone is missed
    node scripts/perf-scenarios.mjs --from shots/perf-scenarios.json --check     check an old result, no browser

Options: `--quick` (shorter scenarios), `--no-4x`, `--no-profile` (skip the unminified CPU
profile that attributes the start), `--milestone 0.8.0`, `--out file.json`, `--draw-every N`.

Current milestone: 0.7.0

## Budgets

The runner reads this table. A row is a backticked key, a description, `max` or `min`, then one
column per milestone. A `-` means "no budget at that milestone" (the value is still reported).
A budget missed at a milestone blocks the publish unless the owner strikes it off in writing.
Values are in the unit named by the key (ms, MB, count). "No worse" rows carry today's
measured value as the 0.7.0 limit: PLAN_V2 section 1, except `programs_new_in_play` (6: the runner's shot
probe finds two, the plan counted one), `street_calls` and `street_tris`, which use the runner's own
view (parked sedan at the start place, hour 13: 346 calls, 524k triangles measured, limits rounded up).

| key | what | check | 0.7.0 | 0.8.0 | 1.0.0 |
|---|---|---|---|---|---|
| `start_ms_1x` | page load to game running, desktop, ms | max | 3200 | 2000 | 2000 |
| `start_ms_4x` | the same at 4x CPU throttle, ms | max | 9000 | 6000 | 6000 |
| `build_ms_1x` | city plus tile renderer build, desktop, ms | max | 1000 | 800 | 800 |
| `mem_mb_1x` | performance.memory used after a forced collection, at start, MB | max | 160 | 120 | 120 |
| `programs_start` | shader programs after the first draws | max | 98 | 60 | 60 |
| `programs_new_in_play` | new programs over the five first-use probes | max | 6 | 0 | 0 |
| `first_step_ms` | first step of play (sum of the systems' first calls), ms | max | 50 | 8 | 8 |
| `over4_per_min` | steps over 4 ms per minute after the first 2 s, worst of the four scenarios | max | 2 | 0 | 0 |
| `worst_tile_slice_ms` | worst street tile slice, ms | max | 5 | 3 | 3 |
| `jet_tiles_built` | street tiles built during one jet crossing | max | 336 | 40 | 40 |
| `live_vehicles` | live vehicles with the player downtown (cruise, highest) | max | 80 | 70 | 70 |
| `street_calls` | street view draw calls at the start place | max | 350 | 260 | 260 |
| `street_tris` | street view triangles at the start place | max | 530000 | 380000 | 380000 |

## Not checked by the runner

Measured by hand or by another script; they stay in PLAN_V2 section 4.

| measure | 0.7.0 | 0.8.0 and 1.0.0 | how |
|---|---|---|---|
| Splash shows moving progress the whole time | yes | yes | look |
| Renderer process resident | 450 MB | 350 MB | `ps` on the renderer process during `perf:scenarios` |
| Growth over a 60 minute soak after the first 5 minutes | under 10 % | under 10 % | `node scripts/soak.mjs 3600` |
| Heavy fight (6 hulls, 96 parts) draw calls | no worse (391) | 330 | scripts/perf.mjs |
| Phone check, S24 Ultra: median, worst, frames over 33 ms | 16.7, 50, 2 | 16.7, 34, 0 after 2 s | Phone check line |
| First play download, gzip | 0.95 MB | 0.95 MB | scripts/release-check.mjs |

## How each key is measured

- Start: an init script wraps `window.__rw`'s `loop.start` and first `draw`; the start time is
  `performance.now()` when the loop starts (page load to running), the first draw time and its
  program count come from the first `draw` call. Memory is read after
  `HeapProfiler.collectGarbage`, three seconds after the loop starts.
- Start breakdown: a second load of an unminified build under the CDP CPU profiler (sampling
  every 0.5 ms). The table gives inclusive time of the outermost call of each function group.
  Textures are part of the tile renderer build; shader programs are part of the first draw.
  Profiling slows the run a little, so the profiled total is not the budget figure.
- Scenarios: the loop is stopped; the runner calls `game.step(1/60)` and draws every N steps.
  Every system's `always` and `fixedUpdate` calls are wrapped to give per-step milliseconds by
  system ("core" is the part of a step outside the systems: vehicle physics and collisions).
  The wrappers add a few microseconds a call, so absolute numbers run slightly high.
  A step over 4 ms is blamed on the system that cost most in that step.
- First-use probes (fresh state, in order): first blast, first shot on foot, first boat,
  helicopter, plane. Each records new shader programs, new geometries and the draw and step
  times for 48 steps. The software renderer draws in hundreds of ms, so "draws over 16 ms" is
  informational; the budget is on new programs.

## G1b: the Normal street view at the 0.9.0 budget

Budget (docs/PLAN_V3.md section 7): Normal at most 210 draw calls and 295k triangles, High at
most 270 and 425k, on both street views, day and night. Measured with `scripts/perf.mjs`
(phone size, software renderer, pixel ratio 1; `RW_QUALITY=1.25` for High; the last line of its
output checks the budget):

    node scripts/perf.mjs                      Beach start (the default map)
    node scripts/perf.mjs map=miami-downtown   Downtown start

| view (Normal) | before: calls, triangles | after: calls, triangles |
|---|---|---|
| Beach start, day | 187, 563k | 135, 237k |
| Beach start, night | 195, 568k | 141, 238k |
| Downtown start, day | 306, 415k | 200, 283k |
| Downtown start, night | 291, 414k | 202, 283k |
| High: Beach day / Downtown day | - | 161, 251k / 237, 302k |

Shader programs after the first draws: 105 (Beach) and 110 (Downtown) before, 73 and 75 after,
with every street material compiled at the warm-up (none compiles in play; `newPrograms` 0).
Screenshots before and after (915x412, day and night): `dist/g1b/` (Beach start, Downtown
start, a parking lot, a divided road).

What changed (all in `src/render`, plus the lamp streaks in `src/systems/daynight.js`):

- Trees (`treebatch.js`): every Miami tree and palm is an instance of one `BatchedMesh` (one
  draw, one shadow draw; needs `WEBGL_multi_draw`, else the tiles stamp them as before). Each
  species has three shapes: near (the full template) within `TREE_NEAR_R` (28, 45, 75 m by
  tier), far (two leafy balls, or eight solid two-piece fronds; 64 to 80 triangles) within
  `TREE_FAR_R` (60, 120, 180 m), distant (28 to 32 triangles) beyond. Culled by 50 m cells; the
  shadow pass culls tree by tree. Before, crowns past 110 m were not drawn at all (bare trunks);
  now every tree of a near tile has its crown.
- Shadows: a near tile casts through position-only proxies, one per quarter, on its own layer
  (`SHADOW_LAYER`, seen by the sun's shadow camera only), so the shadow pass is a draw per
  quarter instead of one per material. Building trim and lot solids do not cast. A car casts
  through its one-call far body (a tenth of the near body's triangles), on the same layer.
- Draws per tile: facades, props, contact shadows and lot solids are one mesh per tile (their
  quarters only split the proxies); lot solids are drawn in the plain quarters, building trim
  (string courses, pilasters, eyebrows, plinths) with the props, the props' cut-out detail with the
  buildings' detail; trim and props are gone at the middle level.
- Far level: tiles wholly inside the fog by view depth are left out of the far blocks
  (`ud.fogFar`, checked every fourth frame); boats and cars past 65 % of the fog's depth range
  by distance, and any vehicle past its far end by depth, are not drawn.
- Cars: the far body from 36 m on Normal (was 46; High stays 75).
- Lamp reflection streaks: only the lamps within 260 m are in the index (was every lamp of
  the map, 9k triangles at night).
- Programs: the sky reflection map exists before the warm-up compiles (before, every lit
  material compiled twice, without and with it, and kept both); brick, stucco and havana take
  neutral roughness and metalness maps (one program with glass and office); ground, sand and
  wood take a flat normal map (one program with the sidewalk); the windsock is in the detail
  material; two-sided see-through markers, spray, rotor discs and jet flames draw in one pass.

## Phone check drive at 4x (0.12.0 work, after 0.11.2)

Owner's phone (S24 Ultra, 0.11.2, Downtown, five stars): median 16.6 ms, worst 83.3 ms,
4 frames over 33 ms, res 2.00, start 2.8 s, 202 MB, slowest system call `peds 10.7 ms`.

Stand-in: `node scripts/perf-phonecheck.mjs` (taken from the parked
`docs/wip/0.12-partial.patch`, plus `--alloc`, a sampled heap profile of the drive). It builds
the game, plays 10 s of first play and then the Phone check's own 60 s drive with five stars
held, at 4x CPU throttle, one fixed step and one draw a frame, main-thread time only (draw calls
left out), each frame the fastest of 2 passes. "Over" is a frame more than 28 ms above the
running level, which matched the phone's frames over 33 ms on 0.7.0 and 0.10.0. On 0.11.2 the
slowest peds call here (16.6 ms) was about 1.55 times the phone's (10.7 ms).

    node scripts/perf-phonecheck.mjs --passes 2 --settle 10            the table below
    node scripts/perf-phonecheck.mjs --passes 1 --profile --all        functions behind each slow frame or call over 4 ms
    node scripts/perf-phonecheck.mjs --passes 1 --alloc                where the drive allocates
    node scripts/perf-phonecheck.mjs --root <copy of an older tree>    the same for another version

Causes, ranked by milliseconds (0.11.2, 4x):

1. peds: worst call 16.6 ms, mean 1.51 ms a step (the costliest system on average). Every ped
   tested every craft twice a step (threat scan and body push), about 4,500 reads of `x`, `z`,
   `vx`, `vz`, `y`, `radius` from craft of many object shapes, and each such read boxed a number:
   `stepPed` plus `scanThreat` were 158 MB of the drive's 1.2 GB of allocation. A refill
   (teleport, quiet street) could also make a dozen failed spawn tries (pick plus ten sight lines)
   in one step.
2. Garbage collection: 312 KB allocated a frame, two major collections of 17 and 24 ms in the
   drive, landing on whichever system ran at the time. After peds, the largest sources are
   outside the systems: `stepVehicle` 128 MB, three.js uniform upload 97 MB, `resolveCircle`
   54 MB, ground `geoSurface`/`net1` 67 MB, traffic `scan` 32 MB (the same many-shape craft reads).
3. Mesh builds in the first seconds of play: one car body of each of the 18 specs (traffic
   warmer, 50 to 80 ms each, near body 80 percent of it), parked lots (70 to 90 ms) and the fleet
   (40 ms): the 250 to 300 ms frames of first play. The drive itself compiled no shader program.

What changed:

- `src/systems/peds.js`: the system snapshots the craft once a step into a Float64Array
  (`snapVehicles`), and `stepPed` reads that (alone, as in node tests, it snapshots per call; a
  test pins that both walk the same). At most `SPAWN_TRIES_PER_STEP` (4) spawn tries a step; the
  rest go on the next step.
- `src/core/spatial.js`: the mesh warmers (traffic, police) build one mesh every step while the
  title screen is up, so on the phone the list is done before Start is tapped (test added).
- `scripts/perf-phonecheck.mjs` and `test/perf-phonecheck.test.js`.

| measure (4x, 2 passes) | 0.11.2 | after |
|---|---|---|
| drive: frames over (28 ms excess) | 1 | 0 |
| drive: worst excess, in phone ms | 28.3 (34) | 20.2 (29) |
| drive: median, p99, worst main-thread frame, ms | 20.2, 38.0, 53.9 | 20.3, 33.4, 54.5 |
| drive: slowest system call | peds 16.6 | combat 9.6 (peds 7.8) |
| drive: peds mean a step, ms | 1.51 | 1.32 |
| drive: allocated a frame; worst collection | 312 KB; 24.3 ms | 279 KB; 15.5 ms |
| first play: slowest system call | parked 89.3 | traffic 73.7 |
| start at 4x, s; memory after collection, MB | 11.0; 185 | 9.5; 185 |
| perf-scenarios --quick: heat over4/min, worst step | 77.1, 19.7 | 60, 12.3 |
| perf-scenarios --quick: memory 1x, MB | 169.3 | 170.0 |

Start and the scenarios' small steps vary by 10 percent or more from run to run here.

Not reached yet, and where to look next:

- Memory (target under 185 MB on the phone): the heap is 111 MB of typed arrays. Holders after a
  forced collection: the tile mesh scratch pool in `src/render/meshbuilder.js` 25.6 MB (its cap
  `POOL_MAX` is 48 MB), lot and block grids in the city (`lotIn`, `blockLab`, `lotGrid`) about
  30 MB, three.js binding states 6.5 MB, compiled code 13 MB. Car geometry is small (the spec
  cache holds about 1 MB). A lower pool cap is the cheapest saving but means more collections
  while tiles stream: measure with this script before changing it.
- Slowest calls still over 4 phone ms (about 6 ms here): combat (the check's own fight
  fixture), parked (lot hour change), peds, police spawns (car, tank, helicopter).
- Allocation in `stepVehicle`, collision and ground (core files): the same many-shape reads.
- The phone's 83 ms worst frame is not reproduced here; the check's own full screen request
  resizes every render target at its start (the parked patch skips those frames in phonecheck.js).

## Allocation pass (0.12.6, docs/PLAN_V4.md task 10)

Most per-step garbage was V8 boxing numbers, not literals or closures: a property read site that
has seen more than one or two object shapes (V8 "maps") reads a number field through a generic
lookup that allocates a fresh 16-byte number box on every read. What changed:

- `src/entities/vehicle.js` `createVehicle`: every field the systems and the renderer add to a
  car later (controls, ai, traffic, parked, police fields, mesh, combat hit and toss fields,
  stunt ramp fields, wreck fields) is declared as `undefined` up front, so all cars share one
  shape. Before, a Downtown drive had 4 to 6 car shapes (parked, traffic, police, hit, ramp),
  and stepVehicle, collideVehicles and the traffic scan read through generic lookups.
- `src/world/collision.js` `resolveIn`: `off` and `h` are read inside each shape kind's branch
  (one read site per kind), and a bay car's hash `bayU` lives in a WeakMap instead of on the
  circle (it gave bay circles their own shape). The circle height read boxed about 22 numbers a
  call in Downtown before.
- Tried and left out: passing ground query points through Float64Arrays (geoSurface then
  boxed the same numbers at its own calls: more garbage, not less).

Measured by allocation, not time (bytes per simulated second, sampled heap, collected objects
included). Behavior is the same: the drives end in the same state before and after.

| drive | before | after |
|---|---|---|
| node, survival harness drive, Beach, 60 s | 8.6 MB/s | 4.2 MB/s |
| node, survival harness drive, Downtown, 60 s | 11.9 MB/s | 7.6 MB/s |
| Chrome, steps only, Beach start, 30 s | 6.1 MB/s | 3.5 MB/s |
| Chrome, steps only, Downtown, five stars, 30 s | 11.4 MB/s | 8.6 MB/s |
| perf-phonecheck --alloc, 4x, steps and draws, Beach | 20.4 MB/s | 19.6 MB/s |
| perf-phonecheck --alloc, 4x, steps and draws, Downtown | 21.2 MB/s | 19.8 MB/s |

Still open: in the Beach Phone check drive `heightAt` (collision) now shows about 1.7 MB/s
that it did not show before (found in 0.13.2, below: the police helicopter pilot and the many
collision shape kinds); three.js uniform uploads (`setValueM4`, `setValueV3f`), `geoSurface`/`netRound`
(ground) and the remaining stepVehicle boxing (numbers passed to calls V8 does not inline).
The task's 5 ms collection target is not met; worst collections in single throttled passes
vary from 18 to over 60 ms here while other work runs.

## Combat allocations (0.13.2)

Measured by allocation, not time: `node scripts/perf-phonecheck.mjs --alloc --alloc-raw file
--passes 1` (4x, the 60 s drive, five stars held, sampled heap with collected objects;
`--alloc-raw` writes the raw profile so callers and inclusive totals can be read). "Combat" is
everything under combat's fixedUpdate, listeners included. One pass each; other work changed
the tree between the runs, so totals move a few percent on their own.

| drive (60 s) | before | after |
|---|---|---|
| Downtown: whole drive | 17.3 MB/s | 17.2 MB/s |
| Downtown: combat | 123 KB/s | 117 KB/s |
| Downtown: stepActor; aim consider | 100; 112 KB/s | 94; 96 KB/s |
| Beach: whole drive | 19.1 MB/s | 19.4 MB/s |
| Beach: combat | 23 KB/s | 26 KB/s |
| Beach: heightAt (not changed, see below) | 1.71 MB/s | 1.69 MB/s |
| node fight harness, Downtown: combat | 7 KB/s | 7 KB/s |

- Combat allocates little and combat.js has no literals, closures or spreads in its step loops.
  In Chrome the rest is number boxing in `stepActor` and the drive-by aim assist
  (`core/aim.js consider`, from combathud's driveAim). Actors now keep one shape each
  (`resetActor` declares `stumbleT`, `createFootActor` `seatNo`, `createWalker` the rest of
  resetActor's fields): six actor shapes in the drive became three, but the bytes did not move
  beyond noise.
- Combat's spikes in the Phone check are its listeners: the first shot's `damage` (crime and
  witness listeners) and the blast (`combatfx` onExplosion, scatterProps). Its own mean is 0.15
  to 0.24 ms a step.
- heightAt in the Beach drive: 75 of 103 MB from the police helicopter pilot (`helipilot.js`
  pathRoof and roofAt, about 150 calls a step), under 11 MB from the chase camera
  (`clearDist`), the rest aircraft ground checks. Not three.js. The collision shapes come in
  eight or more object shapes (building, prop and tree literals, lot shapes, edge segments, and
  the hidden `grp` that `setBreakGroup` adds with defineProperty), so the shape reads in heightAt
  and rayList see too many shapes and box each number. A scratch copy with one constructor for
  every collision shape (every field, `grp` defined at creation) measured: heightAt 103.6 to
  0.4 MB, pathRoof 23.8 to 3.1 MB, rayList 49.6 MB to out of the top 15, the Beach drive 19.4 to
  16.1 MB/s. Not applied in 0.13.2 (src/world belongs to another pass this round, and the extra
  enumerable fields need the JSON shape tests checked).
- In Chrome, stepActor, consider, heightAt and pathRoof end the drive as Maglev code after
  repeated "dependent prototype chain changed" deopts (518 of 2817 deopts in a 40 s Downtown
  drive, read with V8's `--log-deopt`). No code calls Object.create or setPrototypeOf during play
  and the Object, Array and Function prototypes keep their keys; the cause is open. Node, whose
  hot code stays optimized, shows none of this boxing.
  0.13.3: cause found. The bursts come when Blink builds a DOM interface's prototype on its
  first use (IdleDeadline, URL, the Event family up to HTMLInputElement when the Phone check
  opens Settings), once per page load; see docs/STATUS.md "0.13.3 allocations and routing".

## Frame hotspots of the step (0.13.5)

Profile: `perf-phonecheck.mjs --profile --passes 1 --no-gc` (4x, 60 s drive, five stars), its
samples cut to the `g.step` part of each frame and summed by function (self time) and by source
file (an unminified build of the same tree maps lines to files). Beach and Downtown, the old tree
(the main branch at 0.13.5) and the new one played one after the other in the same session.
Outside combat and helipilot, the step's largest costs in the files of this pass were:

| step self time, 60 s drive, 4x, ms (share of the step) | Beach | Downtown |
|---|---|---|
| collision.js: resolveIn, heightAt, rayList, raycast | 2261 to 3691 (10 to 15 %) | 2322 to 2717 (9 to 11 %) |
| ground.js plus junctions.js (geoSurface, inJunctionArea, gapArr, net) | 275 to 809 (1 to 3 %) | 2174 to 3050 (9 to 12 %) |
| minimap draw (canvas calls included) | about 500 (2 %) | about 350 (1.5 %) |
| route tracker, HUD update | under 20 | under 20 |

(Ranges are over two baseline runs of each map.) Route tracking and the HUD are already
change-only and do not show up. Shadows, lights and the traffic and ped mesh updates belong to
the draw and to files outside this pass.

What changed (byte-identical answers: a node check hashes 200k ground answers, 100k
resolveCircle, heightAt and raycast answers, netQuads, fillOf and gapOf of every seventh edge,
and every craft and ped position of a 900-step survival-harness drive, Beach and Downtown: the same
hashes before and after):

- collision.js resolveIn: a circle with |dx| or |dz| of at least the summed radii is skipped
  before its squares (squares and sums round monotonically, so the exact test skips the same
  ones); a capsule whose box, grown by both radii and 1 mm, is clear of the point is skipped
  before its division.
- collision.js rayList / rayCapsule: a capsule whose box (grown by its radius and 1 mm) is clear of
  the ray's box up to the best hit so far is skipped; the two end circles go through a plain
  function, not a closure made for every capsule.
- ground.js: per-edge gap and fill caches are arrays by edge id (were Maps); geoSurface's
  per-edge reject reads one interleaved record per edge and the `inner` flag only after it;
  the junction loop skips junctions whose box (it holds the ring and the gores) is clear of the
  point before the gore rings; the two narrow-gap net caches are direct-mapped typed tables (a
  Map boxed the large lattice keys on every lookup; the answer is a pure function of the point,
  so what the cache keeps changes only the cost).

Measured (node 22, the same V8 family as Chrome, replay of the queries a 900-step Downtown
survival drive made, best of 7 passes, CPU time, the two trees run alternately):

| replay, Downtown | before | after |
|---|---|---|
| 45,437 resolveCircle | 13.3 to 14.1 ms | 13.1 ms |
| 454,380 heightAt | 95 to 97 ms | 96 ms |
| 22,719 x 20 jittered raycasts + 920 x 8 rays of 60 m | 17.6 to 17.7 ms | 9.4 to 9.9 ms |
| 71,738 groundAt / surfaceAt on a fresh ground (cold caches) | 49.1 to 49.7 ms mean | 45.9 to 51.0 ms mean |

In Chrome at 4x the same comparison is within the noise of this shared machine: between two
runs of the same tree the step's total moved 10 to 15 percent and single functions 30 to 50
percent (load average 9 to 46). New tree, one run each: Beach collision 2498 ms of 26.9 s
(9.3 %), ground 460 (1.7 %); Downtown collision 3333 of 28.6 s (11.7 %), ground 3101
(10.9 %). The phone frame time is not measurably changed by this pass.

Tried and taken out: a direct-mapped cache of the cell lists (static and lazy layers) with the
shapes' boxes packed per list in Float64Arrays (one cell: the packed boxes are read and a shape
object is touched only when the query reaches its box). In node it cut the resolveCircle
replay by 28 percent and heightAt by 18, but in Chrome the cache function itself took 380 to 650 ms
of self time in both maps (its loads and the WeakMap lookups of the packs, not inlined there) and
resolveIn did not get cheaper: a net loss there. Also tried: the height test first in heightAt
(no gain in node).

Where to look next: resolveIn's cost per call in Chrome is about four times node's for the same
queries, which points at its shape reads (the same boxing as 0.12.6) rather than its arithmetic;
the calls per step (three body circles per car, peds, crews) are the other lever. The minimap
redraws whenever the craft moves 0.35 px or turns 0.004 rad (nearly every frame while driving).

## Stutter and start (0.13.8)

Owner's phones on 0.13.7: a weaker phone (780x360, Downtown) median 16.7 ms, worst 83.7 ms,
397 frames over 33 ms, render scale down to 1.35, start 9.8 s, slowest call parked 8.9 ms; the
S24 (South) worst 49.9 ms, 10 frames over, start 3.7 s, slowest call peds 7.2 ms.

Found with `node scripts/perf-phonecheck.mjs --passes 2` (and `--profile --all`), Downtown,
4x throttle. The script now also names the tile work of a slow frame (`tiles 40.9 (roads)`, from
the streamer's `stats.frameSlice`), the frame of each system's worst call in each pass (the same
frame in both passes: the call's own cost; different frames: a collection or the machine landed
on it) and every shader program compiled in play. Causes of the drive's frames over, 0.13.7:

1. Street tile slices (27 of 52 frames over in a profiled pass, up to 168 ms): the tile job's
   "pieces" were too big. Three junctions in one piece (a fan or mall junction alone is up to
   20 ms at 1x), and above all the narrow-gap net: `netRoads` asks `ground.js netQuads` for a
   60 m box, a flood fill whose every cell probes the ground up to 128 times (30 to 100 ms at 1x
   for a dense box, 140 ms at 4x). A smaller box would cut it, but the fill only grows inside its
   box, so a 20 m box drew 3 percent less net (slivers at the box edges): not done.
2. Uploads: the seawall and rail view (`render/props.js` edge-walls) refilled every frame while
   its cells were still missing and sent all 4000 instance slots (300 KB) each time, even empty;
   the signal lamps sent all 4096 slots on each refill; the boat wake trail moved and sent 160
   instances every frame with no boat about.
3. First play with `?autostart` (no title, so the mesh warmers have not run): traffic, fleet and
   peds build car and person bodies (50 to 100 ms), parked its first lot cars (80 to 130 ms).
   On a phone these run behind the title; not changed.
4. Not in this pass's files: the check's own start (objective `syncRoute`/`setAvoid`, 20 to
   30 ms on the drive's first frame), combat's first hit (13 ms, and one MeshPhysicalMaterial
   program compiled at the first hit: `programs 60 to 61`), the major collections (15 to 40 ms).

What changed:

- `render/realcity.js` tile job: one junction a piece; the net box asked once per kind (flat,
  raised) a piece; net quads kept per box (`netCache`, `citymesh.js netRoads(..., kinds, cache)`),
  so a tile drawn again (a prop broke, the camera came back) does not flood again. Same meshes
  (hash of every mesh of six Downtown tiles before and after; test/stutter.test.js checks the net
  by kind and from the cache against both at once).
- Start (`game.js`, `buildRealCity({ startNear: -1 })`, `stream.flush(camera, reach, one)`): the
  far level and the whole map's collision at build, then only the tiles the first view needs, one
  stage each (`START_AT`: round the title shot's camera, 40 m, and two points down its view): 2
  or 3 tiles in Downtown, was every tile within 340 m (12, about 5 s of the 4x start). The rest
  stream round the camera, 6 ms a frame while the title shows (3 ms in play). The title shot looks
  the same (checked by screenshot).
- Downtown street view: Normal draws near tiles to 300 m (`NEAR_BY_TIER`, Low 280, High keeps 340;
  past it the far level); street props and lot dressing (with the building trim) are drawn by
  tile quarter and only within `PROPS_R` (Low 80, Normal 110, High 150 m) of the camera; traffic
  light bulbs only short of the middle level (170 m); the wake trail is hidden and not updated
  when no foam lives; cars go body-only at FLEET_L2_M (60 m, was 75). The street view shot
  looks the same.
- Uploads: edge-walls and signal lamps send only the slots in use (update ranges), nothing while
  empty.

Measured, same session, the 0.13.7 tree then this one (4x, 2 passes, load average 6 to 8):

| measure | 0.13.7 | 0.13.8 |
|---|---|---|
| drive: frames over (28 ms excess) | 14 | 8 |
| drive: worst excess, in phone ms | 93.5 (72) | 48.0 (45) |
| drive: median, p99, worst frame, ms | 18.4, 38.6, 113.6 | 17.6, 36.9, 80.7 |
| drive: frames over half the threshold | 45 | 39 |
| drive: worst tile work in a frame, ms | 79.5 | 48.8 (a net box) |
| drive: uploaded; frames with over 256 KB | 689 MB; 213 | 644 MB; 80 |
| start at 4x, s | 14.9 | 11.4 |
| street view, Downtown day, same tiles: calls, triangles | 210.6, 292k | 171, 217k |

`node scripts/perf.mjs map=miami-downtown` as it stands (Normal): day 163 calls / 209k triangles,
night 163 / 206k (0.13.7: 208 / 294.5k), 60 programs.
(An earlier pair the same day: frames over 17 and 13, start 18.3 and 15.6 s; this machine moves
10 to 20 percent between runs.) The street view row is `scripts/perf.mjs`'s view with the tiles
round the start built first in both trees (0.13.7 kept two tiles from its start at 340 to 380 m
that a camera arriving there would not show).

Not reached: frames over cut by 80 percent (43 here), every system call under 4 ms (objective
30 ms at the check's start, combat 13 ms at the first hit, the rest land on different frames in
the two passes: collections), start under 5 s at 4x. Where the rest is:

- The net flood (`world/ground.js netQuads`) is the largest remaining hitch, 30 to 50 ms at 4x a
  box: it needs a way to stop and go on (a cursor or a generator over the seed squares), in the
  ground file.
- Start at 4x (profiled): createMiamiCity 2.5 to 3 s, textures 1.3 s, attachExplore 0.5 s, the far
  level and whole-map props 1.3 s, the first draw 1.5 s (texture uploads, the minimap's first
  redraw, programs).

## View budgets by tier (0.32.0, round 7)

Budgets are the tier table in `src/core/tiers.js` (Low 130 calls, 120k triangles, 48 programs;
Normal 230, 330k, 64). The aim on Low is 90 % of the budget, leaving room for traffic, people
and effects that a fixed view does not catch.

Whole frame, in Chromium: `scripts/perf-views.mjs` (headless, software renderer, 915x412,
pixel ratio 1). The tier is forced: the saved setting says Low or Normal before the page
loads, the adaptive controller is off (no shed step) and the drawn tier is read back. Each view
is set up with fixed steps; the numbers are the most of six frames of one step and one draw.

    npm run perf:views                                 Low and Normal, every view (about 3 minutes)
    node scripts/perf-views.mjs --tiers low --views downtown,sea --breakdown    calls and triangles by mesh
    node scripts/perf-views.mjs --check                fail when a view is over its tier budget
    node scripts/perf-views.mjs --shots dir            a screenshot of every view
    node scripts/perf-views.mjs --tiers lowswitch      started at Normal, switched to Low in Settings

Views: Ocean Drive start day and night, Collins Avenue, the beach from the sea (a boat 40 m out
at sunset, the surf at eye height, 250 m out at noon), the beach from 60 m up, a storm at night
with a lightning strike, a crash (25 m/s into a parked car, then a blast), the Downtown start
day and night, the Downtown skyline from the bay at 30 m, the bay from a boat with four more.
Step and draw milliseconds are the CPU side on this machine (the draw time includes the
software renderer), for comparing runs, not a phone's frame time.

City share, in node: `test/lowbudget-views.test.js` (part of `npm run test:ci`) builds the
South Beach and Downtown regions, streams the tiles round the start's chase camera at Low (the
clear sky's fog limit, 1050 m) and sums the triangles three.js would draw of the near tiles, the
far level, the trees and the signal lamps, with the same per-mesh frustum test. It matches the
city part of the Chromium breakdown within about 1 %. The share is held to 78k (90 % of 120k
less 30k for cars, people, effects, sky and sea).

| view | Low before: calls, triangles | Low after | Normal before | Normal after |
|---|---|---|---|---|
| Ocean Drive start, day | 107, 117k (97 %) | 93, 96k (80 %) | 143, 248k | 143, 248k |
| Ocean Drive start, night | 111, 116k (96 %) | 97, 95k (79 %) | 153, 250k | 153, 250k |
| Collins Avenue | 103, 110k (91 %) | 90, 98k (82 %) | 136, 234k | 136, 234k |
| Beach from the sea, 40 m out | 85, 86k | 71, 73k | 100, 180k | 100, 180k |
| Beach aerial, 60 m | 68, 60k | 67, 60k | 77, 116k | 77, 116k |
| Storm at night | 100, 108k (90 %) | 88, 91k (76 %) | 127, 219k | 130, 221k |
| Crash with effects | 97, 106k | 88, 90k | 130, 237k | 130, 238k |
| Downtown start, day | 126, 116k (97 %) | 125, 112k (93 %) | 163, 228k | 163, 228k |
| Downtown start, night | 123, 112k (93 %) | 122, 108k (90 %) | 178, 243k | 178, 243k |
| node city share: South Beach / Downtown | 79k / 75k | 60k / 75k | | |

Shader programs: 46 on Low, 58 on Normal, unchanged. The "156k on Low" of the beach from the
sea noted at 0.32.0 does not reproduce with the tier forced at load (73k to 86k from any point
along the beach, 40 m out); a game switched from Normal to Low in Settings keeps its Normal
programs (74 to 78) until reloaded, and its tiles until they stream again.

What changed (Low only unless said):

- `render/realcity.js`: near tiles to 200 m (was 240; the far level past it), the middle level
  (paint, decals, contact shadows, glow, props hidden) from 100 m (was 120), street props and
  lot dressing to 60 m (was 80).
- `render/graphics.js`: cars past 24 m (was 32) are the far body.
- `render/seatdriver.js`: the player seated under a roof is the coarse body (861 triangles, was
  3,606 for the hero outfit); open cars and bikes keep the near one, as traffic drivers on Low.
- Not reached: the Downtown start's calls stay at 122 to 125 of 130 (94 to 96 %). The camera
  stands where four near tiles meet, each a draw per material (nine facade kinds, ground, paint,
  contact shadows, props quarters), plus a call per parked car. Making the plain solids one mesh
  per tile on Low cut 6 calls but added 6k triangles (the quarters behind the camera); a tile
  frustum cull found nothing three.js's own per-mesh test did not already leave out.

## Weak phones: startup and the Low drive (after 0.58.70)

Measured in this container (headless Chromium, 4x CPU slowdown, not a phone), Low tier read
from the saved setting, South Beach, 0.58.70 and this change side by side:

    node scripts/perf-phonecheck.mjs --saved --quality 0.75 --map south-beach --passes 2 --seconds 40 --settle 5

(`--saved` boots on Low. Without it the page boots on its own tier and is switched, which
compiles about 30 shader programs a real Low phone never makes: read no program count there.)

| measure (4x), two runs | 0.58.70 | this change |
|---|---|---|
| drive: median frame, ms | 20.6, 18.6 | 19.9, 17.2 |
| drive: p99 frame, ms | 35.3, 30.9 | 35.5, 30.2 |
| drive: draw, mean, ms | 15.3, 13.7 | 14.6, 12.6 |
| drive: frames over (28 ms excess) | 2, 0 | 1, 0 |
| drive: allocated a frame | 320, 324 KB | 314, 314 KB |
| start to the drive's first frame, s | 18.4, 17.1 | 17.1, 16.0 |

(Each run is both builds side by side on one machine; the two runs were on different loads,
so read across a row pair by pair: the median falls 3 and 8 percent, the start 1.1 to 1.3 s.)

- The texture worker painted after the city, not beside it: in Chrome the first read of each
  new canvas in a worker waits for the page's main thread. It now makes and reads its canvases
  first (`textures.js readyCanvases`), and the city waits for that (at most 1.5 s).
- Hidden parts at any depth are left out of the scene's matrix update (`markers.js
  updateShownOnly`); before, only hidden children of the scene itself were.

Tried and left out: the narrow-gap street net worked out by the build (47 KB for South Beach)
and read by the phone in place of the flood, which is up to 65 ms a 60 m box on a desktop,
the longest piece of a street tile. It drew the same meshes, but the flood also leaves its
answers in the ground's caches (`ground.js netCache`), and the people on the sidewalks read
them (`surfaceTry`): without the flood their answers come later, the traffic that waits for
them queues elsewhere, and the South Beach street race (`seen d5 --only=race`, 89.65 s) ran
out of time at 170 s. Handing the net's own cells to the cache passed (88.47 s, twice);
handing over the cells the flood found off the net as well failed again, so the outcome
turns on more than the cache's contents and no form of it was safe to ship. The flood can
only be skipped once the people's road sense stops leaning on its side effects.

Tried and left out: starting the shader warm-up after the first title picture (it moves over
a second of compile work behind the title, past the Glitch Lab's 150 ms task limit).

## The street net worked out ahead (after 0.58.74)

The narrow-gap net of the launch map is now a checked-in file (`src/world/net/south-beach.js`,
89 KB, its own chunk; `scripts/bakenet.mjs` makes it in about 2 minutes on 4 cores) that the
ground reads in place of working each point out (`ground.js usePack`). It holds every lattice
point off the roads whose answer is not 0, for the whole map, so nothing is ever "not worked
out yet": the flood for the drawn net, the cars' ground and the people's road sense
(`surfaceTry`) all have the answer at once. That is what the first try above lacked. It only
fed the drawn net, and the people's answers then came later than with the flood.

- The same ground: `test/netpack.test.js` compares 2.8 million points of 49 boxes with and
  without the file, the flood's quads and the boxes' own bytes; the `Street net pack` workflow
  works the whole map out again whenever `src/world/**` or the script change and fails when
  the file is not what the code gives. After such a change: `node scripts/bakenet.mjs`, commit.
- The play is not the same as before, and no longer turns on what the stream had flooded: a
  person's answer used to come at once only where a street tile had already been flooded.
  The South Beach race (`seen d5 --only=race`) needed its driver to get past standing traffic
  (0.58.74, `scripts/seen/avoid.mjs`) before it finished on this timing.
- Other maps have no file and work the net out as before, with the same answers.

Measured in this container (headless Chromium, 4x CPU slowdown, not a phone), Low from the
saved setting, South Beach, 0.58.73 and this change side by side, second pass of two runs:

| measure (4x), two runs | 0.58.73 | this change |
|---|---|---|
| drive: median frame, ms | 14.5, 13.6 | 13.4, 12.4 |
| drive: draw, mean, ms | 10.3, 9.6 | 9.7, 8.8 |
| drive: allocated a frame | 314, 311 KB | 261, 252 KB |
| first pass: p99 frame, ms | 108, 88 | 58, 64 |

## Away from the start: the flagged places (2026-12-28)

D's phone report on 0.58.105 flagged slow spots, not faults in the picture. Two causes:

- A step down by itself (High to Low, `adaptres.js` shed 2) changed the scenery only: people,
  traffic and the police kept the setting's counts. They now follow `drawnQuality` (`core/tiers.js`).
- Blocks were culled by round bounds far wider than the block. City meshes are also culled by
  their own box (`render/boxcull.js`), trees one by one in the picture as in the shadow pass, the
  far level in blocks of 2 by 2 tiles (was 4 by 4), rival props, gates, sheds and secret places
  by distance. A parked car's near body no longer casts beside its own shell.

Measure with `node scripts/perf-views.mjs --tiers low,shed,high --spots "x,z,heading;..."`
(`shed`: a High game taken down to Low). South Beach, one sample each, 0.58.105 plus PR 440's
first part against this change, calls / thousand triangles:

| Place | Low before | Low now | Shed before | Shed now | High before | High now |
|---|---|---|---|---|---|---|
| Park, 4860, 408 | 145 / 119 | 124 / 95 | 145 / 170 | 130 / 101 | 235 / 543 | 175 / 352 |
| Start side, 4971, -120 | 139 / 133 | 125 / 104 | 164 / 204 | 127 / 109 | 215 / 479 | 172 / 311 |
| Hotel pool, 5161, -1241 | 115 / 132 | 108 / 116 | 115 / 135 | 114 / 119 | 147 / 370 | 140 / 300 |

Low's limit is 130 / 120: the pool and the shed park are close to it. Shader programs stay at 63
in a shed game (a step down must not compile), so only calls and triangles compare there.

### Room to spare on Low, across South Beach (2026-12-29, docs/FINISH.md A2)

`node scripts/perf-views.mjs --tiers low,shed --route 48` measures 48 places spread evenly over
South Beach's streets, the same every run (`--part 1/4` runs a quarter of them). On 0.58.107 one
of them was over Low's limit (131k triangles, Drexel Avenue). Now, by day in the lab, one sample a
place:

| | Most calls (limit 130) | Most triangles (limit 120k) |
|---|---|---|
| Low, 48 places, day | 110 | 111k |
| Low, 48 places, night (`--hour 22`) | 112 | 102k |
| Stepped down by itself, day | 111 | 112k |
| Stepped down by itself, night | 117 | 103k |
| Downtown start, night: Low / stepped down | 126 / 122 | 99k / 89k |

Wide meshes (roads, sidewalks, props, far blocks) have their triangles sorted by cell, and each
camera draws from the first to the last cell it sees, still in one call (`boxcull.js`
`CellMesh`). A tile's walls are one mesh for what Low shows and four quarters for what only Normal
and High add (`realcity.js` `SPLIT`). Gates are drawn only when one is in view, a marker's ring and
disc are one mesh, and the street fronts' ranges follow a step down.

### Normal inside its limit at the start (2026-12-29, A2)

Lab, one sample a place (`--tiers normal`, limit 330k triangles):

| | 0.58.107 | Now |
|---|---|---|
| Ocean Drive start, day (`--views ocean-day`) | 407k | 324k |
| Ocean Drive start, night (`ocean-night`) | 381k | 299k |
| 48 places in South Beach, most, day / night | not measured / not measured | 260k / 224k |

What was drawn for nothing: parked cars of the lots and curbs behind the camera (all of them, up to
eight full bodies; now one by one, `boxcull.js` `pickInstances`), trees whose shadow falls outside
the picture (`castFor`), whole building shadow quarters, and wide meshes by quarter where 4 by 4
cells along a Hilbert curve give shorter runs, and the near sea behind the camera. Nothing in view was
removed. Downtown (outside the launch map) at night was 336k before
this and was not worked on.

### Start markers in two draws (2026-12-29, A2)

At 4850,399 three jobs' rings, tubes and icons were 11 draws for 650 triangles, and the spots job
read 130 calls on Low and 131 after a step down (limit 130). A set's start markers are now one mesh
for the glows and one for the icons (`markers.js` `shapeBatch`), written for each camera with only
the markers it sees, by the glows' own shader. Lab, same place: 124 to 120 on Low, 128 to 124
stepped down (traffic moves these by a few). The spots job now measures Normal too, and the start.
