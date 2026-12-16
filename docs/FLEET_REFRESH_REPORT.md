# Morning report: Assignments 2, 3, 4 (fleet refresh, Coral Motors, rendering)

Branch `south-beach/fleet`, report commit f5333a8, last code change 44fc1a6 (from 6bf12b9). Nothing merged, published, tagged or version-bumped.
No runtime game code changed: only lab scripts, one workflow and docs. Nothing promoted.

## Runs
| Run | Result |
|---|---|
| [49710927239](https://github.com/dmo18/gtdrv/actions/runs/49710927239) trials (6bf12b9) | cars: 12/12 candidates pass QA; craft: 13/13 pass QA |
| [49716257411](https://github.com/dmo18/gtdrv/actions/runs/49716257411) compare | failed: promote.mjs bug (below) |
| [49720038604](https://github.com/dmo18/gtdrv/actions/runs/49720038604) compare | invalid: half the candidate shots were the procedural stand-in |
| [49726520133](https://github.com/dmo18/gtdrv/actions/runs/49726520133), [49730624931](https://github.com/dmo18/gtdrv/actions/runs/49730624931) | failed: screenshot timeout from my re-park loop |
| [49735392615](https://github.com/dmo18/gtdrv/actions/runs/49735392615) (44fc1a6) | compare and showroom passed. Artifacts: `fleet-compare`, `coral-motors` |

## Fixes (implemented, tested)
- `scripts/asset-lab/promote.mjs`: without `--approved`, the first id was silently dropped (index ap+1 = 0). Trial promotion lost a car. The production `--approved` rule is unchanged.
- `scripts/vehicle-lab/gameplay.mjs`: `refresh-<spec>` is compared with the production `<spec>` it would replace. Both sides use the same paint. Each car waits for its own model before the shot.
- New: `vehicle-lab/compare-sheet.py` (current vs proposed sheets), `showroom-shots.mjs` and `showroom-sheet.py` (Coral Motors), and workflow `fleet-compare.yml`.

## Inventory: 53 vehicles
39 land specs: 16 Coral Motors cars, plus police, ghostwake, sunchaser, tidewinder, nightheron, semi, schoolbus, citybus, 4 service vehicles, 11 specialty (including the 8 V5 cars). Also 1 tank, 5 boats and 8 aircraft. There are no scooters or bicycles in the game. Ships appear on the horizon only.
- On the newest engine (V5): the 8 lab cars.
- Every other car already uses an authored Blender model (`src/render/authored.js`).

## Vehicles: upgraded 0, retained 53
Visually checked in the game renderer: same spot, camera and hour, near/medium/distant, 13h and 19.2h, same paint.
| Candidate | Verdict | Why |
|---|---|---|
| refresh-sports | **For D's review**, not promoted | Same mid-engine identity. Cleaner front and wheels than production. Near tris 9.5k vs 12.4k |
| refresh-compact | Retain | Reads as a raised crossover, not a compact |
| refresh-sedan | Retain | A two-door fastback instead of the four-door sedan |
| refresh-muscle | Retain | Classic muscle becomes a modern exotic |
| refresh-pickup | Retain | Bulky and lifted, cab proportions off |
| refresh-police | Retain | Two-door coupe look, loses the push bar |
| refresh-suv | Retain (in doubt) | Close to production and smoother, but not clearly better |
| refresh-sunchaser, refresh-tidewinder | Retain | Comparison incomplete: in the lab the production side drew its procedural body (not a fleet model) |
| refresh-nightheron, refresh-crewcab, refresh-midsize | Not compared | Generator chassis size differs (4.6 vs 5.1 m, 5.9 vs 5.3 m, 4.9 vs 5.1 m), so dimensions can't be kept |
| 13 crafts (boats, aircraft, bike) | Retain | Craft Lab is unchanged since rollback 87ccf16, so these are the same designs D rejected |
| Service, buses, semi, tank, specialty, V5 | Retain | No generator family. A custom adapter is needed (outstanding) |

To promote refresh-sports after approval: `node scripts/asset-lab/promote.mjs --approved <sheet> refresh-sports`. Then point `sports` in `authored.js` SOURCES at the new model, or keep it as a new car. This is D's call.

## Coral Motors (implemented, tested, visually verified)
At 915x412 and 640x360, all 16 cars on sale were checked: tile and big picture drawn, big picture is the picked car (no stale preview), delivered car has the same spec and paint, and 0 page errors (32 of 32 views).
- The showroom, garage and world cars share `createVehicleMesh`/`requestVehicleModel`, so a promoted model reaches all three without a second pipeline.
- Minor defect: the Tern (streetbike) room text "2 on the saddle" is cut off at both sizes.
- The 8 V5 cars and the other specialty cars are not sold at Coral Motors. Pricing and progression belong to the progression thread.

## Rendering and performance (Assignment 4)
- Tested: targeted unit tests 80/81 pass (1 skipped): authored, lab fleet/levels/LOD, labcraft, shop, shopnav, thumbs, asset-lab. Lint is clean. The Check-and-publish run passed (check, perf, smoke) on each push; publish and tag were skipped.
- Nothing promoted, so the game's startup, frame time, memory and LOD behaviour are unchanged by this branch.
- Not verified (outstanding until something is promoted): identity on approach, paint after collisions, LOD swaps, 80 m/s streaming, showroom resource release, and the six-profile Play Lab (owned by the stability thread).

## Next for Codex
1. D reviews `fleet-refresh-overnight/1-…jpg` and `2-sports-full-sheet.jpg`, and approves or rejects refresh-sports.
2. If approved: promote on this branch, then run the Assignment 4 checks and the Play Lab.
3. Production fleet chassis per spec (midsize, nightheron, crewcab). Make the lab draw the authored hero model for sunchaser/tidewinder.
4. Craft Lab fixes before any craft retry: heli tail boom, inflatable dinghy, bike panels, prop wing thickness, jet ski stern.
5. Fix the cut-off Tern text.

Phone tests still needed: none for this branch until a model is promoted.
