# Alternative vehicle architecture: Blender construction kit (prototype)

Owner directive 2026-12-17, section 7. Lab only: no production model, spec or
runtime file changes. Branch `claude/project-thread-2b6qn4`.

## Question
V5 and V6 (and the older Blender models in `scripts/blender/`) all build a
vehicle as one skin: a loft of cross sections along the car, with details
projected onto it. That suits passenger cars and fails on commercial bodies:
the Stockman box truck inherited an SUV nose, passenger wheels and a plain box.
Is there a materially different construction that looks better within the
mobile budget?

## What was tried
1. **Component assembly in headless Blender** (`scripts/blender-kit/kit.py`,
   `boxtruck.py`). The vehicle is built the way a real one is assembled:
   separate solids for cab, hood, fenders, grille, bumper, cargo box skin,
   extrusions (rails, corner posts, seams), rear frame, swing doors, hinges,
   lock rods, cams, chassis rails, crossmembers, leaf springs, axles, fuel
   tank, tool box, exhaust, underride guard, lamps in housings, reflectors and
   conspicuity tape. Blocks are side profiles extruded across the width with
   tumblehome, then beveled with hardened normals (flat panels stay flat, every
   edge catches a highlight). Shut lines, the grille recess, wheel arches and
   window openings are exact boolean cuts. A commercial steel wheel (dish, hand
   holes, hub dome, studs, grooved tire) and a static inner dual. Large panels
   are diced before the bevel so baked occlusion stays local. Occlusion is
   baked into vertex colors (Cycles, CPU) and exported through the existing
   `kestrel.export` into the game's packed format.
2. **Hybrid finishing** (`v6-dump.mjs`, `hybrid.py`). The approved Baywood
   Grand V6 surface, unchanged, with Blender-baked occlusion (wheels, glass and
   cabin in place).

Tooling: Blender 5.3.1 as a Python module (`pip install bpy`, GPL tool; the
output is our own data). Free, offline, no external API, no bought asset.
Build time on a 4-core container: truck about 25 s with the bake.

## Results (game renderer, identical cameras, see `review/blender-kit` branch)
| Candidate | Triangles, model (one wheel) | Triangles drawn in game (hero) | Bytes packed | Draw calls | Verdict |
|---|---|---|---|---|---|
| Stockman production (old Blender loft) | 25,708 | 35,655 | 365 KB | 5 | reference |
| Stockman V6 (PR 185) | n/a | 28,132 | | 5 | withheld by D |
| Stockman kit | 30,034 (body 25,390, wheel 3,232, lamps 1,404) | 40,364 | 404 KB | 5 | clear improvement; shortlist for Codex |
| Baywood Grand hybrid (V6 + AO) | 15,166 (unchanged) | unchanged | 329 KB | 5 | about even; stays in the lab |

The kit truck's hero model costs about 4.7k more triangles than production
(+13 percent as drawn). The hero model is drawn only for the player's own
truck on Normal and High (budgets 295k and 425k); traffic and Low draw the
reductions, which have the same fixed budgets as production.

Auto LOD (Decimate, measured only): truck body 25.4k, 12.7k at 50 percent,
6.1k at 25 percent. The game's worker reduction already makes the traffic
levels from the hero model, and the kit truck's reduced level (about 8.9k
triangles in the shots) keeps the chassis, box frame and wheels readable.

Truck, preliminary verdict: the kit truck is the first candidate that reads as
a real medium-duty box truck at every angle: conventional hood and lower
fenders, cab behind the front wheel, exposed chassis and crossmembers, a framed
box with rear doors and hardware, commercial wheels, proper lamps. Known deficiencies: plain cab sides (no
character line), hood front slightly bulbous, no wipers, single side window
per door, the static inner dual does not turn, mirror arms are thin at
distance.

Sedan, preliminary verdict: baked occlusion alone grounds the sills and wheel
wells slightly but also adds faint streaks on the doors. Not a meaningful
improvement on the approved V6 car; not escalated.

## Recommendation
Adopt one platform with category templates, split by what each method is good at:
- **Commercial and utility families** (box trucks, vans, pickups' beds and
  chassis, buses, service trucks, boats' fittings): the Blender construction
  kit. These are assemblies of flat panels and hardware, which a single loft
  cannot express and the kit expresses directly.
- **Passenger families** (sedans, sports, muscle, SUVs' bodies): keep the V6
  surface engine for the skin (approved quality), and add kit components where
  a loft is weak (wheels, lamp housings, grilles, mirrors, chassis underside).
- **Shared**: the kit's material classes, exporter, occlusion bake (diced
  panels only), Decimate LOD report, the three-way game trial and the studio
  sheets.

## Promotion readiness (box truck), not promoted
- Levels: the game derives near, mid, low and far from the packed model
  (`src/render/lablod.js`, baked per build by `scripts/bakelods.mjs`), so the
  kit truck needs no hand-made LODs. Low and traffic never draw the 30k hero
  model; they draw the reductions. Level audit
  (`scripts/lod-audit/audit.mjs --check truck`) on the promoted state passes:
  near 8,284 triangles (holes 0.4 percent), mid 2,598 (1.4), low 1,000 (3.4),
  far 498 (7.0); limits 1, 2.5, 5 and 9 percent. Production: 0.2, 0.6, 1.4
  and 3.2. So no extra near tier is needed.
- Procedural stand-in (drawn only until the model loads):
  `scripts/blender-kit/truck-style.mjs` moves `FLEET_STYLES.truck`'s cab,
  glass, seams, hood and box front to the kit layout (cab 0.3 m back, behind
  the front wheel). Heights unchanged. The studio check
  (`proc-dump.mjs`, `studio.py`) shows the shifted stand-in matching the kit
  cab position.
- Cockpit and seated driver: the eye, interior and seat are measured from the
  drawn model (`carinterior.js` `measureCabin`), so they follow the kit cab.
  Verified in the trial's cockpit and chase shots.
- Gate: `node scripts/blender-kit/promote.mjs stockman --approved
  docs/approvals/<image>` writes `src/render/models/stockman.gen.js` from
  `scripts/blender-kit/out/` and applies the style patch. It refuses to run
  without an existing approval image under `docs/approvals/`. Only after
  Codex review and D's approval.

## Integrated and promoted (approved by D 2026-12-18)
The production files are swapped on this branch so the review thread can
render the integrated, matched comparison. It is not promoted: the test
`a kit Stockman in production carries D's approval image` stays red until
`promote.mjs stockman --approved docs/approvals/<image>` rewrites the header,
so the branch cannot merge without the sign-off.
D approved the matched sheet of 637ff98 for production on 2026-12-18; it is
stored as `docs/approvals/stockman-integrated-637ff98.jpg` and promote.mjs
ran with it (geometry unchanged from 637ff98). Only the Stockman is approved;
the kit van and sedan hybrid stay in the lab.
- Model: `src/render/models/stockman.gen.js` = kit build (27,529 tris,
  372 KB packed). Box skin is PAINT (white truck paint, like production).
- Fit fixes for the spec tests: tow hooks end at x 3.80 (length 7.68), cab
  glass top 2.53 and the amber clearance markers on the box front header (the
  body probe reads cab and box apart), steel wheel dish 0.09 so the hub stays
  inside the 0.32 m tire width, mirrors inside the 2.44 m collision width.
- Stand-in and eye: `FLEET_STYLES.truck` patched (roof ends at 1.66 m so the
  loft passes the smooth-roof limit); spec eye moved to (1.13, 2.08, -0.48),
  the measured eye of the patched cab, over the kit driver seat.
- Checks: lint clean; `npm run test:ci` 2,505 pass, 0 fail (before the gate
  test); level audit PASS (near 8,068, mid 2,600, low 1,000, far 498; holes
  0.4, 1.2, 3.5, 6.7 percent). Game trial: player hero 34,667 tris, 5 draws
  (production hero 35,655); near level 8,702 tris, 5 draws; cockpit 16,805
  tris, 10 draws. Damage uses the generic shader crush and `crumpleLamps`.

## Files
- `scripts/blender-kit/kit.py` component library; `boxtruck.py` truck template;
  `hybrid.py`, `v6-dump.mjs` hybrid pass; `pack.mjs` packer;
  `trial.mjs`, `sheets.py` three-way game trial; `studio-dump.mjs`,
  `studio.py` studio renders; `out/` prebuilt packed candidates.
- Workflow `.github/workflows/blender-kit.yml` (push to the branch or
  dispatch): builds, trials, uploads artifact `blender-kit-trial` and pushes
  the sheets to branch `review/blender-kit`.
