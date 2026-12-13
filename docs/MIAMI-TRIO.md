# Palmjacked Miami Collection

![Showroom front and rear views of the three vehicles](preview/miami-trio.jpg)

## Review without modifying the game build

From the repository root with dependencies installed, run `node scripts/specialty-showroom.mjs`.
Open `build/specialty.html` locally in a WebGL 2 browser. The page contains its own scripts and needs no server.
Pick a model, drag to orbit, pinch or scroll to zoom. Rear view resets the camera. Night also lights the brakes.
The viewer uses production player meshes with studio lighting. It is outside the shipped bundle.

## Game integration

| ID | Display name | Eligible parking districts | Chassis | Power | Near / mid / far triangles |
| --- | --- | --- | --- | --- | --- |
| vesper | Vesper GT | Downtown, beach | sports | 278 kW | 5956 / 1284 / 288 |
| outlaw | Outlaw 728 | Midtown | muscle | 231 kW | 5980 / 1244 / 288 |
| solstice | Solstice RS | Beach | convertible | 143 kW | 5944 / 1264 / 288 |

Parked models are chosen randomly among the cars that fit a spot. No reserved spaces or new traffic spawners.
The counts above are from vehicleStats for standard L0/L1/L2. The player can use the separate higher-detail hero mesh.
For deterministic inspection in a game harness, pass the ID to the existing createVehicle factory with a clear road position and add it through game.addVehicle.

Keep these IDs stable for garage saves. The vehicle registry installs src/entities/specialty.js after handling calibration.
The rendering hooks in src/render/carbody.js use src/render/specialty.js for body profiles, wheels, lamp layouts and trim.
Factory pearl and metallic finishes use the existing material system. Custom paint and finishes use normal progression.
No new save fields, runtime dependencies or external vehicle assets.

## Focused checks

Run `node --test test/specialty.test.js test/carmesh.test.js test/bodies.test.js test/handling-bands.test.js test/carinterior.test.js` and `npm run build`.
Before release, check on Android while driving, including garage retrieval and distant detail changes.
