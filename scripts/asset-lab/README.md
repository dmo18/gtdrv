# Palmjacked Asset Lab V5

## One command per vehicle, or a whole batch

Setup once: `sh scripts/asset-lab/setup.sh --v3` (Node, Python 3 with NumPy, Chromium; no Blender, no network, no AI).

    node scripts/asset-lab/auto.mjs pickup tradewind 199999 "Tradewind"
    node scripts/asset-lab/batch.mjs                # every entry in batch.json (or pass your own list)

Families (scripts/asset-lab/designs.json): classic-muscle, modern-muscle, sports, luxury-sedan, pickup, suv, compact, police.
Each family names a generator family, a game chassis, shape overrides, palette, finishes and proportion targets.
A new family is a JSON entry, not code. The old names classic, exotic and utility still work.

Every candidate passes scripts/vehicle-lab/qa.py before ranking: degenerate triangles, normals, material classes,
left/right symmetry, floating parts (voxel connectivity), ground clearance, wheel radius and track,
mirror attachment and family proportions. A failed variant is regenerated up to two more times closer to the
family template. Survivors rank by a weighted score (proportion .3, geometry .2, distinctiveness .15,
colour .15, placement .1, mobile efficiency .1). Output: build/asset-lab-v5/<family>/<id>/ (review.html,
report.json, selected.json); batch adds build/asset-lab-v5/summary.md and contact.jpg. Unchanged inputs are cached.

Still needs a person: final visual approval, and promotion (below). promote.mjs refuses pickup, sedan,
police and compact chassis until the game renderer maps them (src/render/carbody.js).

# Asset Lab V4 (previous notes)

## One-command offline vehicle search

One-time setup (the only one V4 needs; Blender is not required):

    sh scripts/asset-lab/setup.sh --v3

Then, from the repository root:

    node scripts/asset-lab/auto.mjs classic coral-440 199999 "Coral 440"

Choose classic, exotic or utility and a fresh lowercase ID. Optional third argument sets the maximum gzipped bytes (default 199999). Optional fourth argument is the in-game display name; without it the id is title-cased (coral-440 becomes Coral 440). Each ID deterministically varies the body and paint. Three profiles combine existing chassis-compatible parts with interchangeable stock, dish or split wheels. Results stay in build/asset-lab-v4/FAMILY/ID. Run one job per family and ID at a time.

Open review.html once. The sheet links to rotatable previews and JSON presets. The size budget is a hard gate. Among candidates within budget, selected.json is the best brand look (paint closest to turquoise, coral, sunset orange, yellow or deep purple; near-black, grey and blacked-out bodies score lower), with size breaking ties. The score cannot judge shape, so still review appearance yourself. Console output is one summary line and a path; do not print review.html, which embeds images. Report details, model hashes and failures are in report.json. A failed batch clears the selection. Do not use a previous result after failure.

After visual approval, copy the selection (or another candidate's PROFILE/preset.json) into the presets folder under its own id, then promote it:

    cp build/asset-lab-v4/classic/coral-440/selected.json scripts/asset-lab/vehicles/coral-440.json
    node scripts/asset-lab/promote.mjs coral-440

See the promotion notes below for the tests to run afterwards. Keep existing presets intact. For the offline smoke test run:

    node scripts/asset-lab/prove.mjs

The smoke test owns the classic/proof-v4 output directory. It checks three distinct models, partial and complete budget rejection, cleanup and a cached repeat. No API keys, network calls or language models are required during generation. New chassis families still need generator code.

## Three vehicle families

From the root with Node and Python 3, use NumPy and Chromium for these presets. Follow any export command printed by setup.

    sh scripts/asset-lab/setup.sh --v3
    node scripts/asset-lab/run.mjs serein cinder meridian

Copy one JSON preset in scripts/asset-lab/vehicles and match the filename to the new id. Keep its family and chassis pairing. Serein R uses sports, Cinder 440 uses muscle and Meridian LX uses suv. Review build/ID-lab/comparison.jpg against the donor and inspect review.html. Force two builds with LAB_REBUILD=1 and compare packed bytes.

For an American fastback copy serein.json. The optional exotic performance package exposes haunch height (0 to 0.09 m), powerDome (0 to 0.1 m), ducktail (0 to 0.09 m), extractors (1 to 6) and projectors (1 to 3). Keep all five fields together. Optional performance controls include grilleDepth (0 to 0.055 m) and satinHood (true or false) for a low-glare insert. The optional top-level factoryFinish uses the game finish index in src/core/custom.js for preview and promotion (0 gloss, 1 metallic, 4 pearl). Remove performance to use standard trim.

For a muscle car copy cinder.json. Its optional streetPack uses scoop height (0 to 0.15 m), grilleDepth (0 to 0.06 m), spoiler height (0 to 0.12 m) and sideStripe (true or false). Zero height removes the scoop or spoiler. Remove streetPack for standard classic trim.

To compare passes, save the baseline key before editing the preset or generator. The second command uses the cached model and paint under the new camera and lighting. Inspect build/serein-lab/comparison.jpg. Keep both builds in the same worktree.

    before=$(cat build/serein-lab/latest.txt)
    LAB_BEFORE="$before" node scripts/asset-lab/run.mjs serein

Only after approval, run in a clean worktree with docs/ASSET_LICENSES.md present. Promotion writes models, game registration and license entries. Review the diff before committing.

    node scripts/asset-lab/promote.mjs serein cinder meridian
    node --test test/{bodies,carmesh,specialty,handling-bands,authored,carinterior,feel,labfleet,asset-licenses}.test.js
    npm run build

## Full setup including V2 (only for V2 presets; V3 and V4 use setup.sh --v3)

Run from the repository root. For a fresh Linux setup install Node, Python 3 and [Blender 4.3](https://www.blender.org/download/releases/4-3/), then run the setup command below. BLENDER, PYTHON and CHROMIUM can point to installed executables. Setup can download missing npm dependencies, NumPy in an isolated environment, and Playwright Chromium. Follow the printed export command if it creates a virtual environment. Generation and review are offline.

    sh scripts/asset-lab/setup.sh
    node scripts/asset-lab/run.mjs solstice marlin
    node scripts/asset-lab/run.mjs ocean-drive royal-palm promenade roadster

Omit IDs to run all presets. Each item emits one line. Check exit status before opening previous results. LAB_DEBUG=1 shows stack traces. LAB_REBUILD=1 forces fresh vehicle builds. The vehicle cache checks source files and output hashes before invoking any external program. Force a rebuild after changing installed software. Use separate worktrees for concurrent runs of the same preset.

## Add a V2 vehicle

Copy scripts/asset-lab/vehicles/marlin.json to a new file in that directory. Set id to the filename stem using lowercase letters, digits and hyphens. Change label, paint, dimensions and style. The runner discovers it automatically. Keep chassis set to the compatible donor. Both examples use the Solstice chassis. The asset ID is independent of the game registry. This kit supports two-seat roadsters and coupes on that platform. Other body families require another shell.

The section array follows the skin upward. Entries are floor width fraction, lower side inset, middle inset, belt projection, upper inset, shoulder inset, and three successive width fractions for the crown, deck and hood ridge. Insets and projections are meters. The shape object controls taper, shoulder height, waist and hood. Set openRoof to false and supply roof.end and roof.tail for a coupe. Adjust roof lift, bow, rake and heightRange together. Adjust the lens aspect and exponent for round or rectangular lamps. Set wheels.wall to null for a black tire.

An optional reference PNG uses cropTop in pixels. Landmarks are front wheel, rear wheel, far and near lamp centers. The pixel error measures camera fit. The separate outline metric compares the upper envelope at normalized horizontal positions from a fixed camera. Each outline pair is a fraction from the left and a fraction up from the bottom. A lower score means a closer fit to the supplied trace. It cannot judge materials or small details.

Inspect build/ID-lab/comparison.jpg and review.html. The packed JS path is in build/asset-lab/ID/report.json. REVIEW requires human inspection. The generator checks for collapse, body envelope, wheel intrusion and triangle and draw limits. To check reproducibility, force two builds and compare the model bytes. The short code on the status line identifies inputs. It is not a geometry checksum.

The checked-in Solstice uses a curved clear screen. Other glass keeps its factory opacity. At most one nearby parked specialty car can take a detailed traffic slot. The player is budgeted separately. Test on Android before release. New presets never add spawns or change the save format.

## Other assets

Edit presets.json. The building uses the game's tower outline. The palm and bench are original examples. Use THREE.BufferGeometryLoader with vertex colors and DoubleSide for palm leaves. The roadster WAV is synthesized from the V6 voice. Reports include peak, RMS and loop seam difference.

Register additional categories in run.mjs with input dependencies and a generator in assets.mjs. Return a BufferGeometry or an object with data, ext and metrics. Validate category limits before promotion. Generated files stay under build.
