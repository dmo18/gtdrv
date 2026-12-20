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
- Approved by D 2026-12-20 ("all ok", round 3 review sheets): Cartway van (held back before promotion: its mirrors reach 2.35 m against the 2.03 m spec and collision box, and the cargo-van probes in test/vehicle-audit.test.js fail; fix the design, then `promote.mjs cartway --approved docs/approvals/cartway-55a0b5a.jpg`); Craft Lab V6 Tern Roadster and Merlin RS (`scripts/craft-lab-v6/promote.mjs streetbike-tern|sportbike-merlin`, approvals `docs/approvals/*-bc48d70.jpg`). Brigham not approved (D: "ok, not wow"; the bar is wow, not ok).
- Lab trials (not promoted): harbor-patrol, pocket-coupe, keyrunner, ember-428, causeway-xl.
- Next: one representative per family (sports, muscle, SUV, pickup, compact, police), sharing the engine with per-design curves.

## Engine options added in the acceleration window (2026-12-17 evening)
All off by default, so existing designs build byte-identical.
- `fascia: { bumper: { width }, fog, splitter }`: lower intake under a painted bumper bar, round fog lamps in black pockets, black chin lip.
- `liner: true`: dark wheelhouse liners over each tire (no see-through arch gap).
- `bed: { cab, depth }`: open pickup bed behind the cab wall at x = cab (lined tub, floor ribs, tailgate cap). Use a near-vertical back glass (`bl: [cab + 0.08, cab + 0.02]`).
- Production targets: name a design after the packed model file it replaces (`designs/brigham.mjs`) and `export const SPEC = 'sedan'`; trial.mjs parks that spec in both trees. Starters: `examples/brigham.mjs`, `examples/fieldhand.mjs`.
- `box: { x, top, gap, width, color }`: a load box on the chassis behind the cab (box trucks). The box's front face sits at x - gap and its roof at y = top. Starter: `examples/stockman.mjs`.
- `backGlass: { bottom, top }`: only that y band of the back glass is glass, and the rest is paint (panel vans).

## Categories, part primitives and geometry gates

One shared platform, category-specific construction:

- `categories.mjs`: reference proportion ranges per category (sedan, sports,
  muscle, compact, suv, crossover, minivan, pickup, crewcab, van, truck, bus)
  and the features each must build. `SPEC_CATEGORIES` lists which categories a
  production spec body admits.
- `parts.mjs`: hard-surface primitives for builders that are not car.mjs
  (`bevelBox`, `tube`, `disc`, `quad`, `tri`) and `makeWheel({ r, width, kind:
  'alloy'|'steel'|'commercial' })`. A design that returns its own
  `parts.wheel` keeps it (build.mjs); otherwise the production wheel is used.
- A design exports `CATEGORY`. Builders outside car.mjs may export
  `FEATURES` (e.g. `{ box: true, chassis: true, markers: true }`) and
  `MEASURE` (e.g. `{ bedDepth, box_l }`) for the gates.
- `gates.mjs [ids] [--out dir]` writes `build/vehicle-gates/report.json` and
  `report.md`: classification, borrowed construction (importing another
  category's `P`), normals, materials, dimensions vs spec, proportions vs
  category, wheels and arches, floating parts, missing features. Verdict is
  `reject` or `visual-review`; passing the gates never means approved.
  The approved Baywood Grand is the calibration reference and must pass.
  The Vehicle Lab V6 workflow runs the gates and uploads the report.

### car.mjs options added for sedans, sports and muscle cars (all off by default)
- `hoodBulge: { h, w, len }` raised center hood panel surfaced into the top levels.
- `rear_: { lampH, wrap, trunkLine, bumper, diffuser }` taller lamp band, lamps wrapping onto the flank (m), lid shut line, dark lower valance with bright strip, black diffuser with fins.
- `sideVent: { x, len }` fender vent behind the front arch; `skirt: true` dark rocker panel between the arches.
- `side: { tuck, bulge, under: { h, depth }, line: { y, depth, rise } }` door sculpting: rocker tuck (lower door by half), fuller door, concave undercut h below the shoulder crease (the bulge then moves to the lower door), and a hard lower character line rising toward the rear.
