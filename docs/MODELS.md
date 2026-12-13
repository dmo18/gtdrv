# Car models built in Blender

Owner decision 2026-12-10: game-level cars come from our own models, built
in Blender by script (no bought models, no real makes or lookalikes).

Pipeline:
1. `python3 -m venv /tmp/bvenv && /tmp/bvenv/bin/pip install bpy` (Blender as
   a Python module; headless, Cycles on the CPU).
2. `/tmp/bvenv/bin/python scripts/blender/kestrel.py --out build/models/kestrel.json`
   builds the car (subdivided cage, creased lines, wheel arch cuts, projected
   lamps and intakes, cabin, wheel) and bakes ambient occlusion into the
   vertex colors. `--render /tmp/k/k.png` renders four Cycles views to check
   the shape; `--fast` skips the bake.
3. `node scripts/pack-model.mjs kestrel` writes `src/render/models/kestrel.gen.js`
   (quantized, base64). Commit it: CI never runs Blender.

In the game (`src/render/authored.js`): the model loads after the first
frame as its own chunk and replaces the hero level of its spec (the
player's own car on Normal and High, and the showroom picture). Traffic,
the mid and far levels and Low keep the procedural cars. The parts carry
the attributes of `carbody.js` (material classes in `aCls`), so they draw
with the shared car materials.

Models: `sports` Kestrel (low mid-engine coupe), `sedan` Brigham (the start
car; `scripts/blender/brigham.py` overrides the Kestrel's design lines,
details and cabin and reuses its kit).

Kit options (kestrel.py, 2026-12-11): `RR` the rim radius (a bigger wheel
on a lower tire), `END_CREASE` (square corners where the sides turn into
the nose and the tail) and `RING_CREASE` (more creased ring lines). Their
defaults build the old models unchanged.

Bulwark (`swat`, scripts/blender/bulwark.py): the SWAT unit's armored
truck. Not a lofted skin: chamfered armor plates with flat shading, arch
cuts by boolean, its own off-road wheel. It is the model of `SWAT_SPEC`
through `spec.model` (the unit keeps the SUV's chassis id for handling and
saves) and is drawn on every tier, Low included.

Brandwell (`firetruck`, scripts/blender/brandwell.py): the fire engine, built
like the Bulwark (it reuses its helpers) on the service kit's layout. It
replaces the fitted service body's near level on every tier; the other
service vehicles keep their kit bodies.
