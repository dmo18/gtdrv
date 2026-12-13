# Palmjacked Asset Lab V2

Run from the repository root. For a fresh Linux setup install Node, Python 3 and [Blender 4.3](https://www.blender.org/download/releases/4-3/), then run the setup command below. BLENDER, PYTHON and CHROMIUM can point to installed executables. Setup can download missing npm dependencies, NumPy in an isolated environment, and Playwright Chromium. Follow the printed export command if it creates a virtual environment. Generation and review are offline.

    sh scripts/asset-lab/setup.sh
    node scripts/asset-lab/run.mjs solstice marlin
    node scripts/asset-lab/run.mjs ocean-drive royal-palm promenade roadster

Omit IDs to run all presets. Each item emits one line. Check exit status before opening previous results. LAB_DEBUG=1 shows stack traces. LAB_REBUILD=1 forces fresh vehicle builds. The vehicle cache checks source files and output hashes before invoking any external program. Force a rebuild after changing installed software. Use separate worktrees for concurrent runs of the same preset.

## Add a vehicle

Copy scripts/asset-lab/vehicles/marlin.json to a new file in that directory. Set id to the filename stem using lowercase letters, digits and hyphens. Change label, paint, dimensions and style. The runner discovers it automatically. Keep chassis set to the compatible donor. Both examples use the Solstice chassis. The asset ID is independent of the game registry. This kit supports two-seat roadsters and coupes on that platform. Other body families require another shell.

The section array follows the skin upward. Entries are floor width fraction, lower side inset, middle inset, belt projection, upper inset, shoulder inset, and three successive width fractions for the crown, deck and hood ridge. Insets and projections are meters. The shape object controls taper, shoulder height, waist and hood. Set openRoof to false and supply roof.end and roof.tail for a coupe. Adjust roof lift, bow, rake and heightRange together. Adjust the lens aspect and exponent for round or rectangular lamps. Set wheels.wall to null for a black tire.

An optional reference PNG uses cropTop in pixels. Landmarks are front wheel, rear wheel, far and near lamp centers. The pixel error measures camera fit. The separate outline metric compares the upper envelope at normalized horizontal positions from a fixed camera. Each outline pair is a fraction from the left and a fraction up from the bottom. A lower score means a closer fit to the supplied trace. It cannot judge materials or small details.

Inspect build/ID-lab/comparison.jpg and review.html. The packed JS path is in build/asset-lab/ID/report.json. REVIEW requires human inspection. The generator checks for collapse, body envelope, wheel intrusion and triangle and draw limits. To check reproducibility, force two builds and compare the model bytes. The short code on the status line identifies inputs. It is not a geometry checksum.

The checked-in Solstice uses a curved clear screen. Other glass keeps its factory opacity. At most one nearby parked specialty car can take a detailed traffic slot. The player is budgeted separately. Test on Android before release. New presets never add spawns or change the save format.

## Other assets

Edit presets.json. The building uses the game's tower outline. The palm and bench are original examples. Use THREE.BufferGeometryLoader with vertex colors and DoubleSide for palm leaves. The roadster WAV is synthesized from the V6 voice. Reports include peak, RMS and loop seam difference.

Register additional categories in run.mjs with input dependencies and a generator in assets.mjs. Return a BufferGeometry or an object with data, ext and metrics. Validate category limits before promotion. Generated files stay under build.
