# Third-party notices

Palmjacked is (c) 2026-2027 Solutions Squad, Inc., all rights reserved (see
`LICENSE`). The material below was made by others and stays under its own
license. The player-facing copy of this list is `public/credits.html`; the
per-file record is `docs/ASSET_LICENSES.md`. Keep the three in step.

| Material | Author | License | Where |
|---|---|---|---|
| Map: streets, buildings, pools, trees, street furniture | OpenStreetMap contributors | ODbL 1.0 | `src/world/data/`, `src/world/*.gen.js` |
| Missing building outlines and heights | Overture Maps Foundation (OpenStreetMap, Microsoft ML Buildings, USGS 3DEP) | ODbL 1.0, public domain | `src/world/data/` |
| Footprints, heights, building records, road edges, bus shelters | Miami-Dade County | Public record, provided "as is" | `src/world/data/`, `src/world/*.gen.js` |
| Lidar shapes, trees, ground cover | U.S. Geological Survey, USDA | Public domain | `src/world/*.gen.js` |
| Wall colors and window places (numbers only) | NOAA National Geodetic Survey | Public domain | `src/world/facades.gen.js` |
| Recorded building styles | City of Miami Beach | Public record | `src/world/facades.gen.js` |
| Sky photographs and textures | ambientCG (Lennart Demes) | CC0 1.0 | `public/sky/`, `public/real/`, `assets/cc0/` |
| Outfit font | The Outfit Project Authors | SIL Open Font License 1.1 | `public/fonts/` (license text beside it) |
| three.js 0.187.0 | three.js authors | MIT | bundled into `game.js` |
| Capacitor 8.6.2 | Drifty Co. | MIT | Android app |
| AndroidX libraries | The Android Open Source Project | Apache 2.0 | Android app |
| Google Play Games, Google Mobile Ads and User Messaging Platform libraries | Google LLC | Google's SDK terms | Android app |

Development tools (esbuild, eslint, Playwright and others in `package.json`)
are not shipped with the game; each is under its own license in
`node_modules`.

The ODbL applies to the map database, which stays available under the ODbL.
It does not apply to the game's own code or art.
