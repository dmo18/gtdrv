# CC0 asset library (ambientCG)

Starting-point textures and sky lighting for Blender Lab rebuilds of cars and
streets. Source: ambientCG. Only CC0 1.0 assets (commercial use, no
attribution required). The license is checked per asset: `scripts/cc0/fetch.py`
skips any asset whose page does not state CC0, and records source URL, asset
id, license, check date and intended use in `assets/cc0/manifest.json`.

- Materials: 512 px JPG (color, normal GL, roughness), about 100 to 200 KB each.
- Skies: 1K EXR (about 2 MB each), Blender Lab only.
- Not bundled into `dist/` or the APK. Nothing here reaches the game until a
  build step bakes it in, the Low-graphics budget is checked, the asset's
  `usedIn` is filled, and the CLAUDE.md promotion rule (D approval) is met.
- Anything from another source: verify its license independently and record
  it the same way before committing. Never add non-CC0 or unverified assets.

Use in Blender scripts:

```python
import sys; sys.path.insert(0, 'scripts/cc0')
import blender_materials as cc0
wall = cc0.pbr_material('PaintedPlaster017', scale=4.0, tint=(1.0, 0.75, 0.65))
cc0.set_world_sky('EveningSkyHDRI049A')
```

Verify (license, attribution, size, mobile fit): `python3 -I scripts/cc0/fetch.py --verify assets/cc0`.

Add assets: edit `ASSETS` in `scripts/cc0/fetch.py`, then run
`python3 -I scripts/cc0/fetch.py assets/cc0 512`.

Selection is American-only: plain concrete sidewalks, US-style asphalt and
lane paint, pastel Art Deco stucco, terrazzo, boardwalk planks, sand and
travertine pool deck (Miami styles).

## Photographed skies in the game (D 2026-12-25)

The game's sky is a set of real sky photographs, not drawn clouds: D chose
"Real photographed skies" after rejecting the drawn ones as fake. `python3 -I
scripts/cc0/sky.py public/sky` rebuilds the set (`SKIES` in the script): it
checks CC0 on each asset page, takes the 4K tone-mapped panorama, keeps the
upper half, measures the sun position, the horizon color and anything standing
on the horizon, and writes `public/sky/<slot>.jpg` with `manifest.json`. Use
the sky-only "B" variants (no trees or roofs). `src/core/skyphotos.js` holds
the hours, tints and sun positions; `test/skyphotos.test.js` checks it against
the manifest and keeps the set under 1 MB. After changing a picture, copy its
`sunTurn` and `horizon` from the manifest into the table.
