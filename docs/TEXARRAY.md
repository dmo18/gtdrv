# Design note: one material for the city's facades and ground (texture arrays)

Campaign 3, Agent 8, 2026-12-17. Status: not built. A design and its measured
ceiling, for whoever takes it (shader owner: Agent 6, "Speed up rendering").

## Why

Each near street tile draws one mesh per material: up to 9 facade kinds
(glass, brick, office, stucco, siding, corrugated, roofing, shopfront, havana)
and up to 7 ground kinds (asphalt, ground, land, sidewalk, grass, wood, sand).
They differ only in their textures and a few material numbers, so each is its
own draw with its own state change. Per-draw state was 15 to 17 percent of the
main thread on a 0.58.24 High Downtown frame.

Merging same-material meshes inside a tile does not help: the only
same-material split is the plain quarters, tried and dropped (STATUS.md, Agent 8:
223 to 217 calls once the upload and triangle budgets hold).

## Ceiling, measured (scripts/perf-views.mjs --breakdown, main pass, 915x412)

| tier | view | main calls | tile calls | facade calls | ground calls (asphalt, sidewalk, grass, ground, land, wood, sand) |
|---|---|---|---|---|---|
| High | Ocean Drive start | 138 | 58 | 10 | 17 |
| High | Collins Avenue | 124 | 64 | 13 | 21 |
| High | Downtown | 180 | 107 | 33 | 36 |
| Normal | Ocean Drive start | 133 | 56 | 10 | 17 |
| Normal | Collins Avenue | 119 | 63 | 13 | 21 |
| Normal | Downtown | 153 | 78 | 22 | 21 |

Facades as one draw per tile leave about one per near tile (4 to 6): on South
Beach, the map players get, 10 to 13 calls become about 4 (6 to 9 fewer, 5 to 7
percent of main calls); Downtown High 33 become about 6 (27 fewer, 15 percent).
Ground is smaller in practice: land, ground and sand keep their own polygon
offsets (they sit over each other), so only asphalt, sidewalk, grass and wood can
share, about 2 to 3 calls a tile fewer.

So on South Beach the whole job buys roughly 10 to 15 calls of 160 to 170
(High and Normal), about 6 to 9 percent of draws. Worth it, but not a P0 win
on its own.

## Design (facades first)

1. Textures (render/textures.js, texworker.js): paint every facade kind at one
   size, 512 x 512 (siding, corrugated and roofing are 256 today: paint at 512
   or upscale once; shopfront is 1024 x 256: lay its four bays as a 2 x 2 at
   512 and change its UVs, or keep shopfront out of the array). Pack each map
   slot into a `THREE.DataArrayTexture` (or a canvas-fed WebGL2 texture array):
   color, emissive, normal, roughness, metalness, one layer per kind. Kinds
   without a map get a neutral layer (flat normal 128,128,255; white
   roughness and metalness; black emissive). Mipmaps on, repeat wrap, anisotropy as
   today. Memory: 5 slots x 9 layers x 512^2 x 4 B x 1.33 = about 63 MB of GPU
   memory before compression, against about 40 MB today (the upscaled kinds
   and the neutral layers): check the Low tier and the 0.58 memory budget
   with Agent 9 first; a 4-slot set (no metalness array: put metalness in the
   roughness layer's blue channel) saves a fifth.
2. Geometry (render/buildings.js, realcity.js tile plan): one 'facade' builder
   instead of nine; each vertex carries its layer (a float `aLayer`, or packed
   into the color alpha the builders already write). Shadow proxies are
   unchanged (position only).
3. Material (render/citypatch.js): one MeshStandardMaterial with the city
   patch, its map chunks replaced: `map_fragment`, `emissivemap_fragment`,
   `normal_fragment_maps`, `roughnessmap_fragment`, `metalnessmap_fragment`
   sample `sampler2DArray` at `vec3(vMapUv, vLayer)`. Per-kind numbers become
   uniform arrays indexed by the layer: roughness (0.55 to 1), metalness (0 to
   1), normal scale (0.5 to 0.9), env map intensity (glass 1.7, else 1). The
   glass switch (GLASS_LIGHT, ground kind -1) and the facade wear (uRwFx.z)
   become per-layer flags. The night window glow (glowMats in realcity.js)
   drives one material instead of six.
4. Programs: the nine facade programs share one today only where maps match;
   one array material should lower the program count (58 of 64 now), but
   compile it behind the loading screen like the others (no first-use hitch).

Ground second, the same way, for asphalt, sidewalk, grass and wood only
(wet puddles: asphalt's roughness layer; grass patches: a per-layer flag).

## Budgets and checks it must keep

- Triangles: unchanged (same geometry).
- Uploads: test/reveal.test.js (at most 700 KB a frame for a tile's meshes);
  the merged facade mesh of a dense tile may pass 192 KB REVEAL.bytes: it is
  sent alone in its frame (one mesh always goes), check the 700 KB limit.
- Programs: src/core/tiers.js (64).
- Look: side by side at Ocean Drive, Collins and Downtown, day and night
  (scripts/perf-views.mjs views; scripts/spot-shots.mjs), glass reflections,
  window lights at night, wet streets in rain. A texture array has no per-kind
  anisotropy or filtering difference, so check shallow angles on the street.
- Phones: WebGL2 is required (the game already requires it for multi-draw
  trees); test on the Android Play Lab emulator and a real phone.

## Effort and risk

High (H). Touches textures.js and the texture worker, buildings.js and the
tile plan, citypatch.js shader chunks, the night glow and the far level's
window shader (it shares the patch). Main risks: a shader error on some
phone GPUs (array sampling in the standard material chunks), memory from the
upscaled layers, and look changes in glass and night windows. Do facades
first behind a setting (old path kept) and measure on a phone before ground.
