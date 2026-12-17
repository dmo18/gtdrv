# Vehicle Lab V6 (campaign 3)

## Why V5 never produced an approved car
Baseline shots of the starter Baywood Grand (V5, `scripts/vehicle-lab/families.py`):
- One rounded section lofted along the car with every normal smoothed: no shoulder crease, no belt line, sides read as a melted bar.
- The nose is a flat slab; grille and lamps are separate boxes glued on, so the fascia never belongs to the body.
- The greenhouse is a box set on the body; wheel arches are boolean cuts that leave a bulge with the tire floating inside.
- Tweaking V5 parameters (rounds 1 to 3, 0 approvals) cannot fix these: they come from the architecture.
- Shared material: the metallic flake tilt (0.07, to 11 m) read as coarse grain on every car. Now 0.03, faded by 7 m.

## V6 architecture (`scripts/vehicle-lab-v6/`)
- `body.mjs`: pure JS engine. Named section levels as functions of x (rocker, door bulge, shoulder crease, belt, glass, roof rail, roof center). Hard levels split smoothing (crisp creases). Each level rounds into the nose and tail with its own superellipse corner, so fascias are body surface. Points under the arch circle ride onto it (cut arch, lined well, lip flare). The lower body and the greenhouse are two lofts that share the belt line; the windshield and back glass are one straight row each (no faceting; no glass in the roof band that `authored.js` opaqueRoof repaints). Details are patches on the exact surface (lamps, grille, seams, handles, plate) or superellipsoids (mirrors, seats, exhaust). Interior lining copies keep the car solid from inside.
- `designs/<id>.mjs`: one design per car (curves and details). Output is the game's packed format; the production wheel is kept.
- `build.mjs`: writes `build/vehicle-lab-v6/<id>.gen.js` and a report. `trial.mjs` + `compare.py`: production vs candidate sheets through the game renderer (same spot, camera, paint, hour, level). Workflow: `vehicle-v6.yml`.

## Status
- Baywood Grand: **approved by D 2026-12-17** ("much more like a car"), promoted with `promote.mjs baywood-grand --approved docs/approvals/baywood-grand-v6.jpg`. 15.2k triangles (V5 17.6k at the hero level).
- Lab trials (not promoted): harbor-patrol, pocket-coupe, keyrunner, ember-428, causeway-xl.
- Next: one representative per family (sports, muscle, SUV, pickup, compact, police), sharing the engine with per-design curves.
