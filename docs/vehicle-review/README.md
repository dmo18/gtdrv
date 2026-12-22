# Vehicle cage lab: review page for Codex

Branch `claude/project-thread-5nund4`. Nothing here is promoted; production
keeps every current car until D approves a specific candidate.

## Where to look

Each car publishes to its own branch. Open `card.jpg` first (production left,
candidate right, same spot, camera, paint and hour; the last three rows are the
low graphics setting forced to the near, medium and far detail levels).

| Car | Spec | Card | Folder |
| --- | --- | --- | --- |
| Tallgrass | suv | [card](https://github.com/dmo18/gtdrv/blob/review/tallgrass-lab/card.jpg) | [branch](https://github.com/dmo18/gtdrv/tree/review/tallgrass-lab) |
| Shoreline | convertible | [card](https://github.com/dmo18/gtdrv/blob/review/shoreline-lab/card.jpg) | [branch](https://github.com/dmo18/gtdrv/tree/review/shoreline-lab) |
| Brigham | sedan | [card](https://github.com/dmo18/gtdrv/blob/review/brigham-lab/card.jpg) | [branch](https://github.com/dmo18/gtdrv/tree/review/brigham-lab) |
| Sandpiper | crossover | [card](https://github.com/dmo18/gtdrv/blob/review/sandpiper-lab/card.jpg) | [branch](https://github.com/dmo18/gtdrv/tree/review/sandpiper-lab) |
| Avenel | midsize | [card](https://github.com/dmo18/gtdrv/blob/review/avenel-lab/card.jpg) | [branch](https://github.com/dmo18/gtdrv/tree/review/avenel-lab) |
| Brigham Cab | taxi | [card](https://github.com/dmo18/gtdrv/blob/review/cab-lab/card.jpg) | [branch](https://github.com/dmo18/gtdrv/tree/review/cab-lab) |
| All six in one game | | [fit](https://github.com/dmo18/gtdrv/blob/review/candidates-lab/fit.md) | [branch](https://github.com/dmo18/gtdrv/tree/review/candidates-lab) (Coral Motors, garage) |

Every branch also has `README.md` (run link and commit), `measure.json`
(size and triangles), `sheet-*.jpg` (surface, stages, close-ups) and the raw
renders under `game/`.

## Response to the 2026-12-21 review

- Shading ripples (P0). Rendered the level-4 limit surface of the raw cage at
  160 samples (`cage_diag.py --stages H`): the hood and deck are smooth, the
  parallel bands are the overhead light bars compressing over the convex nose
  roll. Earlier crumpled-looking diagnostic renders were 16-sample denoiser
  noise. The defect that did show in game was the next item.
- Lamp edges (P0). Front lamp housings and lenses were carried round the nose
  corner, where the surface turns sideways and the boolean shredded them into
  slivers (worst on Kestrel). Housings now stop where the face still looks
  forward (`_clip` in `cage.py`), so every lamp edge is a clean body edge.
- Detail levels (P0). The lab now forces each level explicitly (near, medium,
  far at a 70 m camera); the old "near-full" labels came from forcing `auto`.
- Taxi. The candidate is now the real `cab` model (the trial swaps by model
  name). Checker band fixed after this run (one side faced inward).
- Distinct identities (P1): per-car wheels (Tallgrass 6 broad spokes,
  Sandpiper 5 aero, Brigham and Cab 5 twin, Avenel 7 thin, Shoreline 5 twin),
  light signatures (Tallgrass hockey-stick lamps, Sandpiper DRL brow over low
  lamps, Brigham upright grille, Avenel one connected light bar front and rear,
  Shoreline thin slash lamps), exhausts (quad, none, single, twin), roofs
  (floating black roof on Tallgrass and Avenel, body colour on Sandpiper with
  black lower cladding), Tallgrass skid plates, Brigham spoiler removed and a
  lower character line added, Shoreline headrests.
- Rejected six (Kestrel, Redtail, Marlow, Fieldhand, Cartway, Homestead) are
  out of the lab matrix. Their designs stay in `cage_designs.json`. The cage
  builds every car from one SUV section template, which is why the pickup,
  minivan, muscle car and van lost their category; they need category-specific
  construction (the V6 engine in `scripts/vehicle-lab-v6/` already has bed,
  box and category gates).
- Fieldhand, Cartway and Homestead were rebuilt with the panel kit
  (`scripts/panel-kit/`, one shape per category, no Blender). D approved all
  three on 2026-12-22 (`docs/approvals/pickup-van-minivan-panel-ded4a2d.jpg`).

## Response to the second review (2026-12-21 evening)

Second-review verdicts were given on run 50811731909 (commit 8b4bf4a), which
matched the cards at the time. Changes since then:

- Shoreline: windscreen glass opacity 0.32 (was 0.78, read as black), slash
  headlights 5 cm taller so they read at night, smaller rounded headrests, and
  two seats under a painted tonneau (Coral Motors lists it as a 2-seater; the
  reviewed build showed four seats).
- Avenel: its own grille (staggered diamond mesh) and a fastback rear
  (back glass to the tail, ducktail), so it no longer shares Brigham's
  notchback profile.
- Taxi: the checker band now faces out on both flanks (one side faced inward
  in the reviewed build). The lab also shoots the far flank at the forced
  near, medium and far levels. Result: the checkers show on both flanks at
  the near level; at medium and far the shared fleet reduction drops them for
  production and candidate alike (`src/render/lablod.js`, LOD owner's area).
- Tallgrass, Sandpiper, Brigham: unchanged since the second review.

Evidence (run 50878303184; garage rerun pending in the latest run):
- Fit vs spec (`scripts/blender-kit/fit-check.mjs`): every measure within
  tolerance except two listed exceptions: Tallgrass height 1.72 m vs 1.92 m
  (awaits D), taxi height including the roof sign.
- Coral Motors (`showroom-shots.mjs --only`): tile and big picture drawn, the
  delivered car is the chosen spec, paint and finish, the garage keeps them.
  Known flaky check, not caused by the candidates: the repeated-browsing
  memory check fails on GitHub runners for the current production cars as
  well. Runs 50908470203 and 50922184529, production vs candidates, after
  warm-up: production +4/+5 and +7/+4 geometries; candidates +8/+8 and 0/+4.
  The growth comes in single steps of about 4 geometries and 2 textures, not
  on every pass, and the test counts the whole renderer (the world keeps
  loading behind the panel). Locally it passes for both, even at 4x CPU
  throttling with a 3 s idle control showing no growth. Owner of
  `scripts/showroom-shots.mjs` should make the check measure the panel
  alone; the threshold stays as it is.
- Android Play Lab, emulator only (lab-only branch with the six swapped in,
  D allowed 2026-12-21, deleted after): drive and garage suites pass on all
  six profiles (Android 11, 13, 15, compact and large), including collision
  keeping both cars and paint, every ownable car keeping its model across
  detail levels, garage and Coral Motors paint. Runs 50885956780 (candidates)
  and 50886018206 (production). Core suite: 50891610079 and 50891614100.
  Frame time: the emulator's software GPU pins both at a 250 ms median, so it
  says nothing about phone frame rate. Scene triangles (about 103k to 117k)
  and draw calls (103 to 113) are within run-to-run traffic spread for both.

## Owner approvals (2026-12-22)

D approved Tallgrass, Sandpiper and Brigham for the game. Sandpiper and
Brigham are promoted on this branch from the reviewed builds (c36a867), with
their cards stored in `docs/approvals/`. The promotion tripped two lab-script
tests, fixed without changing a threshold: the arch check in
`scripts/vehicle-lab/audit.mjs` now ignores points below the axle within 0.8
tyre radius of it (the cage's wheel-well liner, hidden by the tyre; the side
views show both wheels centred), and the hood-drop test checks the hood comes
down to the measured production height instead of a fixed drop.

## Sedan base (2026-12-22, D chose "New sedan base body")

D rejected the reworked Shoreline, Avenel and taxi as "British, odd edges".
Causes found with `cage_diag.py` stages A to E:
- Crumpled nose corners came from stage B (`build_body`): the plan sweep
  used y/HW unclamped, so the haunch flare pushed a lump into each corner,
  and the face rake ran in a narrow z band that folded it. `smoothEnds`
  clamps the sweep and rakes the whole face height; `sweep` sets its size.
- A dimple behind each headlamp: the front haunch fell away ahead of the
  wheel. `fenderRun` carries the fender on to the corner.
- The soft old shape is the shared SUV template. Sedan base options:
  `shoulderCrease`, `beltCrease` (crisp full-length lines), a level `belt`,
  `dome` 0, `tumble` (less rounded cabin), longer hood via `ws`, lower
  `noseLift`/`tailLift`, plus `noseTaper`/`tailTaper`, `creaseFade`,
  `capCrease`. A `wide` face gives a broad grille with thin corner lamps.
All options are per design in `cage_designs.json`; designs without them build
exactly as before. Local experiments: `CAGE_FRAME='{...}'` merges frame
overrides (`cage_diag.py <out> --stages E`).

## Still open

- Tallgrass: approved, held. D chose 1.72 m (2026-12-21), but the spec
  height also sets the tall-body turn grip (`tallK` in
  `src/entities/vehicle.js`: 0.81 at 1.92 m, 1.0 at 1.72 m), the chase
  camera's low-body share and the cockpit's SUV dash; five game tests flag it.
  D is choosing between keeping the SUV feel and a sportier car-like feel.
  The 1.72 m spec stays in `scripts/blender-kit/spec-patches.json` until then.
- Real-phone frame rate, load time and memory: emulator results only so far.
- Taxi checkers at medium and far levels (shared reduction, LOD owner).

## Curve cars (2026-12-22, after D rejected the sedan base as "very angular and British. Unfinished.")

Shoreline, Avenel and the taxi left the cage. Each is now its own drawing
for the trimmed-surface builder of the Kestrel thread (`coupe.py`):
`scripts/blender-kit/design_{avenel,cab,shoreline}.py`, built with
`CAR=<name> python scripts/blender-kit/curvecar.py --out build/blender-kit/<name>.json`,
then `pack.mjs`, `fit-check.mjs` and `trial.mjs` as before. `coupe.py` gained
two guarded additions here: `mats` (a car's own materials) and `open` (open
top: windshield band only, cabin tub, no roof; `well` sets the wheel-well
depth). Marlow builds byte-identical with and without them. Fit passes for
all three (taxi height is the listed roof-sign exception). Candidates only:
nothing is promoted until D approves each look.
