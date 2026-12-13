# Palmjacked specialty car handoff

Game agent, use the Vesper GT and Outlaw 728 from this branch. Bring the complete branch into your integration branch once. It includes the earlier Miami Trio registration and parking changes. Skip the older prototype branches. Keep the current game version and map changes.

The playable IDs are `vesper` (Downtown and beach) and `outlaw` (Midtown). The packed models in `src/render/models` load through `src/render/authored.js`. Player detail uses the authored models, Low retains the procedural bodies. Factory paint detail is scoped to physical materials. Use the existing garage and vehicle IDs. No generation step is required to play.

## Independent assignment for the game agent

Build the third car, **Solstice RS**, independently on a new branch from the integrated code. The existing `solstice` convertible is the fallback. Keep its ID, wheel layout, handling and beach parking. Use the third row of the shared concept. Make one original pass and show the actual rendered result beside the concept before any polish. Record what was reusable and any missing steps. Leave the other two cars intact.

1. Use `scripts/outlaw-lab` as the worked example for a new chassis. Copy it into a separate Solstice lab. Start from the convertible geometry in `scripts/blender/shoreline.py`. Replace model IDs, paths, camera landmarks, crop, geometry and material assumptions. The scripts are car specific. Changing the JSON alone will not make a new body.
2. Use the same pack, decode, wheel and lamp checks and WebGL capture. Compare front, side and rear. Target at most 42,000 triangles including four wheels and four vehicle draws. Check the open cabin, driver eye, steering clearance, lamps and wheel alignment.
3. On the trial branch, wire the packed candidate into the existing authored loader and extend the specialty tests. Report the comparison, model size, draw calls, test results and any remaining defects. Keep Android verification separate.

## Reproduce the two cars

From the root with project npm dependencies installed, use Python 3 with NumPy and SciPy, Chromium with WebGL 2 and Blender 4.3 for the Outlaw shell. PYTHON and CHROMIUM may override executable paths.

    node scripts/vesper-lab/run.mjs
    mkdir -p build/outlaw-lab
    blender -b --python-exit-code 1 -P scripts/outlaw-lab/shell.py -- --fast --out build/outlaw-lab/shell.json
    node scripts/outlaw-lab/run.mjs

Each writes comparison.jpg, report.json, review.html and latest.txt under its own build directory. The folder named in latest.txt contains the packed candidate. Check exit status before reading cached results. Compare with the checked-in model before promoting. The fixed Vesper input is previous.js. Do not overwrite the final Vesper with the earlier Blender shell.

For the original bounded silhouette fitter, run `node scripts/car-lab/run.mjs`. It uses the earlier Vesper base.js and vesper.json. This is an experimental shape tool. For a different vehicle replace the traced profile, wheel centers, bounds, reference crop and deformation limits. Each runner accepts an optional reference PNG path. Read the summary and one comparison first. REVIEW requires visual inspection. Clear only the relevant build cache if dependencies change.

## Integration checks

    node --test test/{authored,specialty,carmesh,bodies,handling-bands,carinterior}.test.js
    npm run build

Use a separate test save to check driving, garage retrieval, paint changes and detail switching on Android before release.
