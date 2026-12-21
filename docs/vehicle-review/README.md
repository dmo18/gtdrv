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

## Still open

- Tallgrass at 1.72 m: collision box, driver seat and camera must be adjusted
  and checked in game before promotion.
- Phone frame rate, load time and memory, collision, paint after crashes and
  Coral Motors or garage previews are not yet verified for any candidate.
