# Real buildings

D, 2026-12-23: "focus on being able to drive around south/miami beach and
recognize where you are by building. it doesn't have to be the same exact
building, but type, look, style, height, shape, placement must at least be
a match." And: "build a system to have GitHub do the work."

This is that system. It keeps the game offline, free of map fees and free of
any photo or street-view imagery: every input is a public record or open
data, fetched at build time and reduced to a few numbers a building.

## What a building takes from the real one

| Trait | Source | Where it lives | Coverage on South Beach (5,403 buildings) |
|---|---|---|---|
| Placement, outline | OpenStreetMap, Overture (docs/MAP.md) | `p` | all |
| Height | OSM, county lidar 2015, Overture (docs/MAP.md) | `h` | 92 % real |
| Type (use) | County property records, land use code | tag `r` | 95 % |
| Era and style | County property records, year built | tag `r` | 95 % |
| Floors | County property records, floor count | tag `r` | 37 % (never a house's) |
| Roof form | County 3D building model | tag `r` (pitched only) | 1,590 pitched; flat otherwise |
| Shape (podium, wings, tower) | County 3D building model | `src/world/sbsteps.gen.js` | 106 stepped buildings |
| Ocean Drive front | Hand table | `src/world/sbmatch.js` | 27 of 61 fronts |

`r` is one packed number (`world/buildlook.js` `packRecord`): roof *
10,000,000 + use * 100,000 + floors * 1,000 + (year - 1879). Read it with
`useOf`, `yearOf`, `floorsOf`, `roofOf`. It is one number because the region
files are at their size limit (1,050,000 bytes, `test/regions.test.js`;
`miami-beach.json` holds the same buildings and has about 1.8 KB to spare).
For the same reason the height steps are a generated module and not `parts`
in the map file. Do not move them into the map file.

## How the game uses it

- `world/buildlook.js` `archOf`: on Miami Beach the year built names the
  era: Mediterranean Revival to 1929, Art Deco 1930 to 1945, Miami Modern
  1946 to 1966, modern after (no kit). Without a year the heritage areas
  decide, as before. A 1998 building on Collins Avenue is no longer Deco.
- `render/miamilook.js` `computeLook`: a real house is a home (warm stucco
  under clay tile before 1946, pale after, white and flat this century;
  tile only where the 3D model shows a pitched roof); an office, civic
  building or garage is plain concrete or cream with no balconies; a tower
  built before 1990 is never glass, one of this century often is.
- `render/buildings.js` `realFloorH`: the floor count sets the storey
  height when the map has no levels and the result is a believable storey.
- `world/miami.js`: a row of `sbsteps.gen.js` becomes building parts (the
  outline at the base height, one rectangle a taller box), cut by the same
  `cutParts` as the map's own parts: at most three steps, two boxes a step.
  Collision is the boxes, so the stepped shape is solid as drawn. The
  map's own OSM parts win where a building has them.
- `world/sbfronts.js`: an Ocean Drive front takes its style from the era,
  its kind (hotel, cafe, shop) from the use, its floors from the record,
  and, where `sbmatch.js` has a row, the real front's style, colors and
  signature features.

## Hand-matched fronts

`src/world/sbmatch.js`, one row per real building on Ocean Drive between
5th and 15th Street, keyed by footprint id, with the street number and a
confidence. Since 2026-12-23 every row is written from openly licensed
photos of that building on Wikimedia Commons (`docs/REAL_BUILDINGS_PHOTOS.md`
lists the photo, its author and license per row); the first rows, from
general knowledge, were wrong often enough (a white hotel painted yellow,
fins on fronts that have none) that a building without a usable photo now
has no row and keeps the look of its recorded era.

A row sets the look (style, wall, trim, accent and neon colors, eyebrows,
porch) and the shape: `floors` (storeys counted in the photo), `deck` (the
roof deck in meters: the building's boxes and the face stop there), the
sign pylon (`fin`, its width, rise, place along the face and color), a
raised middle bay (`center`), a corner tower (`tower`), the color of the
eyebrow ledges (`brow`), of the wall between windows (`panel`) and of the
ground floor (`ground`), ribbon windows, one rounded corner. The keys are
listed at the top of the file and drawn by `emitFront` of
`src/world/sbfronts.js`; a front without a row is drawn exactly as before.

Shapes added 2026-12-23 (second pass): a rounded front (`roundR`) stands its radius in front of its boxes so
the curve shows, and its band ledges wrap the corner; `center.steps` steps blocks up over a raised middle bay;
`base` with `MATCH_STEPS` draws a tower over a lower wing where the county model's own steps miss it (1144:
the slab's narrow end on the street, read off the model's roof heights on a 2 m grid).

Why `deck`: the map's height is the highest point of the county scan, a
sign pylon or a stair head, which made three storey hotels five storeys
tall. `model3d.py` now writes `mid`, the median roof height over the
outline; a row's deck is that number checked against the storeys in the
photo (where a roof pavilion or a low wing skews the median, the storeys
decide). `test/realbuildings.test.js` holds every deck to storeys of 2.8
to 4.6 m.

To check or add a row: `node scripts/real-buildings/shots.mjs --fronts
matched --out <dir>` takes one picture a front from across the street,
`node scripts/real-buildings/compare.mjs --shots <dir>` lays each beside
its photo (`scripts/real-buildings/photos.json`), with the photo's credit
on the sheet. The workflow does both and uploads the sheets.

Rules:
- Likeness only. Signs keep the game's invented names. No logos, murals or
  real business signs. `test/realbuildings.test.js` fails on a name key and
  on a real hotel name on a sign.
- The photos are references only: fetched into `build/`, never committed
  and never shipped. A sheet that shows one carries its author and license.
- No Google Street View, no 3D tiles, no unlicensed photos, as data or as
  something to copy from.
- A passing test is not D's approval of a likeness.

## Landmark looks

`src/world/sblandmarks.js`, one row per well known building off Ocean Drive, keyed by footprint id: wall, trim
and roof colors and the facade type (painted masonry, glass, balconies), applied by `lookOf` of
`src/render/miamilook.js` over the seeded look. Same rules as the fronts: a row only from an openly licensed
color photo (`docs/REAL_BUILDINGS_PHOTOS.md`), no names, shape and height stay the data's. Five buildings so far.

## The tools (`scripts/real-buildings/`)

| Step | Tool | Reads | Writes |
|---|---|---|---|
| 1 | `fetch-records.mjs` | County GIS service `MD_LandInformation`, layers 26 (parcels) and 24 (property points), the South Beach box | `build/real-buildings/parcels.ndjson`, `units.ndjson` |
| 2 | `apply-records.mjs` | those, `src/world/data/miami.json` | tag `r` (use, floors, year) in `miami.json` |
| 3 | `model3d.py` | County `BuildingModel3D` file geodatabase (481 MB download), `miami.json` | `build/real-buildings/shapes.ndjson` |
| 4 | `apply-shapes.mjs` | `shapes.ndjson` | roof digit of `r` in `miami.json`, `src/world/sbsteps.gen.js` |
| 5 | `scripts/split-map.mjs` | `miami.json` | the region files |
| 6 | `report.mjs` | the map files, the reports | `build/real-buildings/summary.md` |
| 7 | `lidar_fetch.py --grid`, `home-ids.mjs`, `lidar_homes.py --apply`, `home-trim.mjs`, `lidar_homes.py`, `lidar_shapes.py` | the public laser scan, the building outlines | `src/world/homes*.gen.js`, `src/world/lidarshapes*.gen.js` ("The laser scan") |
| 8 | `shots.mjs` | the built game | review pictures from 15 fixed spots |

Order matters: step 2 rewrites `r`, step 4 adds the roof to it. `build/` is
git ignored. Only buildings east of x 2900 (the launch map) are touched.

Matching:
- Records: a building is the parcel's that holds most of it (about 60
  samples, at least 40 % inside). A condominium is one reference outline
  with no use of its own and one record point a unit: it takes its units'
  most frequent use and year and their most floors.
- 3D model: the model's roof triangles go on a grid; each outline is
  sampled at 2 m (the game's box raster) and every sample takes the roof
  height over it above the model's own ground. Sloped samples over half the
  roof make it pitched (one axis of fall: gabled; more: hipped). Otherwise
  the heights group into at most three steps (a height within 15 % of a
  step's top joins it, a step under a tenth of the outline joins its
  neighbor, steps at least 4 m apart), each covered by its largest
  rectangles. Model heights agree with the map's: median difference 0 m.

Privacy: only land use code, year built, floor count, unit count and
building area are requested. No owner, address, folio number or value is
fetched, cached or stored. Licenses: `docs/ASSET_LICENSES.md`.

## The workflow (`.github/workflows/real-buildings.yml`)

`Real buildings`, run by hand (workflow_dispatch) or by a pull request that
touches the tools. It downloads the model once (cached), fetches the
records, runs steps 1 to 8, checks the street net pack still matches, and
uploads the reports and the data as a patch, reads the walls in four strips side by side (`walls`, joined and written by
`walls-join`), then takes the pictures (four jobs side by side).
With `push_branch` it pushes the rebuilt data to
`real-buildings/refresh-<run>` for a pull request. It never publishes and
never changes a version.

A data change moves the pinned building fingerprints of
`test/regions.test.js` on purpose (buildings, lots, lot grids; never nodes
or edges). Re-pin them in the same pull request and say so.

## After a change, run

    node scripts/split-map.mjs
    node --test test/realbuildings.test.js test/regions.test.js test/sbstyle.test.js test/mapheights.test.js
    node scripts/bakenet.mjs --check
    node scripts/real-buildings/shots.mjs --hour 10

Ocean Drive scenes of the visual regression change with the look rules and
need a reviewed baseline proposal (`docs/VISUAL_REGRESSION.md`).

## Known limits and what is next

1. The model and the lidar are from 2015. Buildings finished later keep the
   outline's single height. The county's 2021 lidar (about 20 points a
   square meter, public) would refresh heights and steps: a point cloud job
   for the workflow.
2. Wall colors exist in no public data. Off Ocean Drive they follow the
   district and era rules. More hand rows, or colors sampled from photos
   the project owns, are the way to real colors.
3. 27 Ocean Drive rows are matched; 9 of them are `high` confidence. The
   rest of the 61 fronts follow their era and use.
4. Custom shapes (a corner tower, a curved facade) need landmark recipes
   (`world/landmarkshapes.js`), one building at a time.
5. Mid-rise roofs the model shows pitched are tiled only under 20 m.

Street level added 2026-12-23 (owner: "I expect you to pick up details like
how there is a store next to it, with an arched concrete fence. I expect this
throughout."). A matched row may carry `court`: what stands beside and in
front of the building in its photo. The shared pieces are a low wall along the
sidewalk (`plain`, `pierced`, `arches`, `rail`, `lattice`, with a round
opening or ball piers), a one storey glass fronted store with a roof terrace
beside the building, wide steps, a hedge, one long canopy on posts, and the
umbrella color and size. `frontSolids` gives the store and the walls to the
collision world, so what is drawn is what a car meets. They count inside the
same 900 triangle cap a front; nothing was raised. `shots.mjs --fronts` also
takes `street-<fp>.png` from the far sidewalk and `compare.mjs` puts it under
the photo. 26 of the 29 rows have a `court`; the other photos show nothing at
street level that can be read. Cafe umbrellas only appear where the lot has
room for tables.

Corrections 2026-12-24: a row now says `awnings: false` where its photo shows
none (21 rows), and carries the real awning color where it shows one (7).
`tubes: false` leaves a plain white front without neon lines by day (1144,
1250). `piers` draws tall capped piers up the face and past the roof line
(1250). The rounded corner of 1250 still does not show: its box has no room
to stand the face out toward the curb.

Second corrections 2026-12-24: 1144 has white ledge, pylon and canopy edges (its accent was a green the real
building does not have), and `tubes: false` now also leaves out the pylon's edge strokes. A rounded front may
stand to within 2.6 m of the curb (was 3.5 m), which gives 1250 a corner of 3.4 m radius that can be seen.

## All of Miami Beach in the map (2026-12-24)

Owner: "finish up the map and make sure all of Miami Beach matches", and "make sure Shaare Ezra and the mile
radius is also accurate". The first run covered the South Beach strip only (x from 2900). The pipeline now
looks at every building from the beach region's west edge east (`lib.mjs` `JOIN_WEST`, x 1400): the bay
islands, Fisher Island and Virginia Key too. The map's north edge is about 52nd Street; nothing north of it
exists in the game.

- **Records outside the strip** live in `src/world/mbrecords.gen.js` (`OUTSIDE_RECORDS`, footprint id to `r`),
  not in the map file: `miami-beach.json` is within 2 KB of the region files' size limit, which is not raised.
  `world/miami.js` gives a building its record from the module when the file has none. 976 buildings.
- **Guessed heights** (tag `g`, the class default, 10 m on much of 41st Street) take the county 3D model's roof
  when the model covers at least 80 % of the footprint: the median of a flat roof (the deck, so a stair head
  does not raise the building), the top of a pitched or stepped one. Tag `hs: 4`, `g` removed. 195 buildings,
  Shaare Ezra among them (10 m guess to 8 m).

| Miami Beach in the map | Buildings | Real use and era | Height still a guess | Stepped shape | Pitched roof |
|---|---|---|---|---|---|
| All (x from 1400) | 6,622 | 6,399 (96.6 %; was 5,397) | 336 (was 531) | 112 | 2,032 |
| Within one mile of Shaare Ezra (945 West 41st Street) | 2,540 | 2,464 (97.0 %) | 78 | 18 | 1,086 |
| Bay islands (x under 2900) | 914 | 876 | 101 | 4 | 322 |
| Fisher Island and Virginia Key | 133 | 126 | 14 | 2 | 49 |

Unconfirmed, and left as they were: the 223 buildings no county parcel holds, the 336 heights neither lidar
nor the model has (most are sheds, canopies and kiosks), and every color (no source gives one). The county
record calls 945 West 41st Street an office building of 1967; no address field is fetched, so 960 West 41st
Street cannot be singled out, but both sides of that block now have real heights.


## From the aerial picture (2026-12-25)

Owner: the map around Shaare Ezra "is so wrong", work with the sources at hand. What the public aerial photo (USGS The
National Map, NAIP, public domain) and the county records settle without a street photo, for all of Miami Beach:

- **Roof colors.** `scripts/real-buildings/aerial.py fetch`, then `apply`: 6,632 of 6,714 buildings take the roof color the photo
  shows (`src/world/aerial.gen.js`, 11 colors, read as the `rc` tag). Checked by eye on an overlay round 41st Street
  (`aerial.py overlay`). The picture itself is never kept or shipped.
- **Parking lots.** The map file had the real lots all along, but a lot shared by the buildings round it was drawn as their
  lawn. On Miami Beach every open parking area is now a paved lot of its own (`carveParking` in `src/world/lots.js`): within a mile
  of Shaare Ezra 78 % of the real parking area is paved, was 62 %; nearly all of the rest is garages, drawn as buildings.
  The lot's ground is a neutral gray (it read as sand).
- **Heights from the floor count.** `apply-floors.py`: 18 hotels, apartment, shop and office blocks with an unmeasured height far
  under their recorded floors take floors x 3.2 m (`hs: 5`).

- **Missing buildings.** 11 recorded buildings had no outline in the map file and nothing stood there (two of them shops on 41st
  Street, at x 5137 and 5193). Each is now a rectangle of its recorded floor area, set on the roof the aerial shows inside its parcel
  and checked by eye (last 11 entries of `buildings`, `hs: 5`).

Still open: wall colors and fronts without a street photo stay a generic look by use and age. Of the 2,549 buildings in the mile,
13 are matched to a photo, the Giller Building and the curved office block of the same day included.


## The laser scan (2026-12-25)

Owner: "many of the houses in the neighborhood do not look correct ... find a more accurate systematic token less way of
doing this for free. We're going to need an entire map that's accurate." Hand matching from photos does not scale. This
does: a script measures every house, no person or model looks at any of them.

**Source.** USGS 3DEP lidar survey `FL_MiamiDade_D23` (flown 2024, published 2025, public domain, no key, no fee): about 8
points a square meter over the entire game map, 43 tiles, about 5 GB. Only 0.5 m height grids are kept (cached, never shipped).

**Why the houses were wrong.** A house was drawn by the apartment recipe from square boxes cut out of its outline: a turned
house was a staircase of boxes, its ground floor a blank service wall, with no door, garage, driveway or true roof.

**Method.**

1. `lidar_fetch.py --grid` downloads a tile, grids it and deletes it. `--beach` takes Miami Beach alone; `--part 2/3` a third
   of the tiles (GitHub runs the three side by side, keeps the grids and joins them with `lidar_merge.py`: a square on a
   tile edge is in more than one part).
2. `home-ids.mjs` lists the outlines `isHome` (`src/world/homes.js`) calls a house: a house by its record, or a small low
   building recorded as flats or not at all.
3. `lidar_homes.py` turns each outline to its main angle and splits it into up to 5 wings, each with the flat, hipped or
   gabled roof that fits the scan best (eave and rise in meters). Leaves over a roof are left out. A house on bare ground in
   the scan is torn down and is not drawn. All 4,630 take about a minute. It refuses to write a poor result.
4. `home-trim.mjs` pulls a wing back where the game's road is wider than the real one or a roadside parking spot is there (58
   houses), as the map build does for its boxes; `lidar_homes.py` without `--ids` then writes the game's copy.
5. The game: `src/world/homes.js` (wings, front, garage, what is solid), `src/render/homemesh.js` (one recipe near and far).
   The boxes stay in `city.buildings` for lots and parking, so no map fingerprint moves. `clearHomes` opens a fence or hedge
   where a driveway crosses it.

**Score** (share of a house's ground where the drawn height is within 1 m of the scan; "well placed" is over 80 %).

| Houses | Median before | Median now | Well placed before | Well placed now |
|---|---|---|---|---|
| Within 1 km of Shaare Ezra (1,141) | 42 % | 86 % | 4 % | 76 % |
| The South Beach map (3,056) | 42 % | 87 % | 13 % | 77 % |

**What the scan does not know.** Position, angle, outline, wings, wall height and roof form are measured. Wall colors and
windows come from the tilted photos ("The walls", below) where those see the wall. Doors and which side the garage is on are
in no free data: they follow the record's year, the nearest street and the
aerial roof color. 201 of the 4,630 outlines had no usable fit and keep their boxes, drawn by the same recipe.

**The bigger buildings.** `lidar_shapes.py home-ids.json` holds every building that is not a house against the scan and
gives a new base height and up to 6 boxes of a taller step to the ones the map has wrong (the mean height error must drop
by 1 m and by a third). A shape keeps to the height a twelfth of its ground reaches, so a tower on a wide base is never
flattened. Bare ground is torn down (`LIDAR_GONE`); mostly bare ground with a piece standing is a building site and keeps
the map's building. The map's own parts, landmarks and hand-matched fronts are never touched. The rows are applied while
the city is built (`src/world/miami.js`), so the map JSON does not change and a rerun starts from the same data. Steps that
boxes cannot draw (a slanted slab) keep the outline at the map's height. The new heights move the building, lot and lot
grid fingerprints of `test/regions.test.js` on purpose.

**The mainland** (x under 1400) is a development map only. Its fits are in `homes-main.gen.js` and
`lidarshapes-main.gen.js`, loaded by `src/world/maps.js` for a mainland map alone, so the launch map never downloads them.
The records join does not reach it: its houses come from shape alone (a small low building the fit agrees with).

**Next.** The scan's own trees and hedges; turned footprints for the larger low buildings.

## The walls (2026-12-27)

D, 2026-12-26: styles, designs, colors, windows and shapes do not match, and the way to fix it has to be free and license
free. `scripts/real-buildings/walls.py` reads them from two public records, with no picture kept or shipped:

- **NOAA NGS coastal oblique imagery** (US government, public domain, no key; record 67562 of NOAA InPort). The camera is
  tilted about 37 degrees: the ground is in its true place and everything tall leans away from it, so walls show. Four
  flights see the west walls (2023 to 2026), two the east walls (2019, 2022). About 0.27 m a pixel.
- **The City of Miami Beach's survey of its buildings**: recorded style and storeys only. No owner, folio, address or name
  is asked for.

| Step | What it does |
|---|---|
| `street-solids.mjs` | Every building of the game as outlines and heights |
| `walls.py fetch` | The photo tiles round them, cached |
| `lean` | How far each flight leans at each building (roof outline against picture edges, shared with its neighbors) |
| `read` | The paint of the sunlit wall, storeys, window kind; what the laser scan says stands in front is left out |
| `sides` | Each side unfolded, the flights laid on each other (middle value), every window as its own rectangle |
| `join` | The results of several machines as one |
| `apply` | `src/world/facades.gen.js`, two strings of numbers |
| `sheet` | The unfolded walls of some buildings, to look at |

**In the game.** `src/world/facades.js` decodes them and lays every wall's windows on one sheet (2 texels a meter, two bytes
a texel: how far a window covers it across and up, so edges stay sharp). `src/render/buildings.js` `facadeWalls` gives such a
wall texture coordinates on that sheet (u from 1024 up), and the wall shader (`src/render/nightlights.js`) sets glass where
the sheet says. No triangle, draw call or program is added. A wall with real windows gets no invented tower, name fin,
rounded corner, porthole or eyebrow. Hand-matched fronts, landmarks and glass towers keep their own walls.

**What passes.** Flights have to agree on the wall (0.6, 0.7 with only two; 0.15 less when a dozen windows stand in order), the
rectangles have to explain its dark parts (0.65), 60 % of the wall has to be seen, every window needs others like it in its row
or column, and the reading has to reach the foot of the wall. A layout is used only on a box whose roof is the one that was
read. Everything else keeps the drawn windows, with the measured storey height and spacing where those are known. Judge a
change of these numbers by a random sample beside the photos, never by picked buildings: with looser rules five picked walls
looked right while about half of a random sample was wrong. The last sample (2026-12-27) had 13 of 16 right.

**Not known.** The ground floor (awnings, trees), doors, signs, north and south walls of most buildings, and which windows
have frames or shutters.

`node scripts/real-buildings/shots.mjs --walls 21483W,21060W --out dir` takes a wall from the photo's side.

## The ground (2026-12-27)

D, 2026-12-27: streets, parking lots, grass, sand, beach, boardwalk and parking buildings must match like the buildings
do, since that is what a driver sees; an in-game Street View without images and without spending tokens. Everything
below is numbers read by scripts from public sources. `scripts/real-buildings/ground-all.sh` runs it all (the `ground`
job of `Real buildings` on GitHub); no photo is committed or shipped. The infrared photo's public server can be very
slow (38 minutes for 32 of 40 tiles on 2026-12-27): quarters already fetched are kept, on GitHub in the job's cache
even after a failure, so a re-run asks only for the rest.

| What | Read from | Tool | Ships as |
|---|---|---|---|
| Street widths and center lines | Miami-Dade County curb lines (2019) | `street-edges.mjs`, `ground.py streets` | `realstreets.gen.js` |
| Ground per 2 m: concrete, asphalt, lawn, planting, sand, pavers, courts, clay | NAIP infrared and color aerial photo, OpenStreetMap shapes | `cover.py`, `open-ground.mjs` | `cover.gen.js` |
| Every tree: place, height, palm or not | USGS laser scan | `trees.py` | `realtrees.gen.js` |
| Bus shelters, hydrants, benches, bins, bike racks, bollards, the listed street lights | County lists, OpenStreetMap | `furniture.py` | `realfurniture.gen.js` |
| Parking garages | OpenStreetMap, county records | by hand from the match | `parkdecks.js` |

- **Streets** (`realstreets.js`, region flag `streets.realWidths`). Curb to curb width is measured every few meters, then
  smoothed along the whole street with a cost for every step, so a street does not wobble. Blocks without a measurement
  and bridges take their street's width; causeways keep the game's own. `ground.py check`: within 1.5 m of the real curbs
  on about 88 % of the length (27 % before).
- **Cover** (`cover.js`, region flag `cover`). Infrared tells plants from ground, so shade and green paint do not fool it;
  OpenStreetMap adds what it knows (parking, paths, beach, dunes, courts). Packed with an adaptive range coder, unpacked
  once in about 50 ms, drawn by one shader (`render/covermat.js`) as one surface. Lot types and features follow it: no
  shrub on asphalt, no bay on grass. A tile with no infrared falls back to greenness in the color photo.
- **Trees** replace every made-up one. A crown peak needs 2.5 to 30 m over bare ground and room round it.
- **Garages** are drawn as open decks (`render/buildings.js` `garage`): rails, dark open storeys, piers, tube lights,
  marked bays on the roof.
- **Pools and dunes**: a pool on the ground has a 1.1 m garden wall round it (`lots.js` `poolYards`), so no car drives
  over the water. Beach plants stand on sand or green only; planting out on the sand is the real dunes and has beach
  grass (Normal and High). Specks of sand or green under 48 m2 in the aerial photo take the ground round them.
- **Medians**: a divided road whose measured curbs leave 1.5 m or more between its halves has that raised median
  (`realstreets.js` `realPlaces`, `junctions.js` `medianFrom`), whatever the guessed widths said.
- **Street lights** (`reallamps.js`): the county's inventory and OpenStreetMap list 368 on the island's streets (Alton Road,
  Dade Boulevard, 21st to 23rd Street, Pine Tree Drive, Venetian Way). 271 of them stand in the game (63 in South Beach
  below Dade Boulevard and 23rd Street), in place of the evenly spaced ones along those streets. **Not real yet**: all other lights; no public list has them and the laser scan shows fewer than one pole in five.
- `cover.py picture x0 z0 x1 z1 out.png` puts the photo beside what was read from it.
