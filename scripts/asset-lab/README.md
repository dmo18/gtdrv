# Palmjacked asset lab

Run from the repository root with the game's npm dependencies installed.

    node scripts/asset-lab/run.mjs
    node scripts/asset-lab/run.mjs solstice
    node scripts/asset-lab/run.mjs ocean-drive royal-palm promenade roadster

The first command runs all presets. Use the second or third for smaller jobs. Each run prints one line per preset. Check the exit code before using previous outputs. Reports are in build/asset-lab/ID/report.json. A cached file is reused when its inputs and content match. Clear the relevant build folder after environment changes. No network services or paid APIs are used by the generators.

## Vehicle benchmark

The Solstice adapter uses Blender 4.3, Python 3 with NumPy, and Playwright Chromium with WebGL 2. BLENDER, PYTHON and CHROMIUM can point to existing executables. SciPy is unnecessary for this adapter. The runner automatically builds and caches the shell. The original Vesper and Outlaw commands remain independent.

Edit scripts/solstice-lab/solstice.json for shape, headlight placement, grille, wire wheels, camera and budgets. Chassis and wheel measurements come from the vehicle registry. Keep the factory color synchronized with specialty.js. The shell, kit geometry and fit functions remain code for changes beyond these parameters. A different chassis needs its own body design and calibrated landmarks.

Inspect build/solstice-lab/comparison.jpg and review.html. The landmark score is mean image distance in pixels for four wheel and lamp centers. It measures framing only. Geometry guards check skin survival, envelope, wheel intrusion and budget. They cannot guarantee surface continuity. Use the final packed candidate named in the report only after visual review. Test in the game before promotion.

## Other presets

Edit presets.json. The building uses the game's tower outline. The palm and bench are original mesh examples. Load their colored geometry JSON with THREE.BufferGeometryLoader and a vertex-color material. Use DoubleSide for the palm leaves. These are samples outside the game map. The roadster sample exports a mono PCM WAV using the existing V6 synthesizer. Reports include sample peak, RMS and loop seam difference. Listen before using a loop.

To add a category implement a generator in assets.mjs and register it in run.mjs with a preset and its input files. Return a BufferGeometry or an object with data, ext and metrics. Validate category-specific inputs and output budgets. Run node --test test/asset-lab.test.js test/specialty.test.js. Generated previews stay under build. No command automatically replaces a game asset.
