# Asset licenses

Every asset that ships in the game (or in the store listing) has a row here.
`test/asset-licenses.test.js` fails when a shipped file has no row, or when a
row names a license outside the allowed list.

Allowed licenses: Original (made for Palmjacked), CC0, Public domain,
CC-BY 4.0 / CC-BY 3.0 (credit in the in-game About screen), MIT, OFL, ODbL
(map data, credited in game). Not allowed: any NC (non-commercial), ND
(no derivatives), SA (share-alike) license, "editorial use only", paid store
licenses, and anything showing a real brand's badge, logo or car shape.

A row covers one file, or a whole folder when the path ends in `/`.

| Path | What | Source | Author | License | Added |
|---|---|---|---|---|---|
| public/icons/ | App icons | scripts/brand/*.svg via scripts/make-icons.mjs | Palmjacked team | Original | 2026-12-09 |
| public/apple-touch-icon.png | App icon | scripts/make-icons.mjs | Palmjacked team | Original | 2026-12-09 |
| public/icon.svg | App icon | scripts/brand | Palmjacked team | Original | 2026-12-09 |
| public/brand/ | Wordmark | scripts/brand | Palmjacked team | Original | 2026-12-09 |
| scripts/brand/ | Brand kit sources | this repo | Palmjacked team | Original | 2026-12-09 |
| public/fonts/ | Outfit font (woff2) and its license text | https://github.com/Outfitio/Outfit-Fonts | The Outfit Project Authors | OFL | 2026-12-09 |
| assets/cc0/ | CC0 PBR textures and sky EXRs (Blender Lab only; per-asset list in assets/cc0/manifest.json) | https://ambientcg.com | ambientCG (Lennart Demes) | CC0 | 2026-12-20 |
| public/sky/ | Real photographed skies (9 panoramas, upper half, with the per-picture source and license check in public/sky/manifest.json; made by scripts/cc0/sky.py) | https://ambientcg.com | ambientCG (Lennart Demes) | CC0 | 2026-12-25 |
| public/real/ | Asphalt grain and wall plaster for the real-look test (baked by scripts/real-look/bake.py from ambientCG Asphalt031 and PaintedPlaster017) | https://ambientcg.com/view?id=Asphalt031 and https://ambientcg.com/view?id=PaintedPlaster017 | ambientCG (Lennart Demes) | CC0 | 2026-12-25 |
| public/manifest.webmanifest | Web app manifest | this repo | Palmjacked team | Original | 2026-12-08 |
| public/privacy.html | Privacy page | this repo | Palmjacked team | Original | 2026-12-08 |
| public/terms.html | Terms of use and disclaimers | this repo | Palmjacked team | Original | 2027-01-01 |
| public/credits.html | Credits and third-party licenses | this repo | Palmjacked team | Original | 2027-01-01 |
| public/sw.js | Offline worker | this repo | Palmjacked team | Original | 2026-12-08 |
| public/minyan/ | Side page | this repo | Palmjacked team | Original | 2026-12-08 |
| src/world/data/ | Map: roads, buildings, pools, trees | https://www.openstreetmap.org | OpenStreetMap contributors | ODbL | 2026-12-08 |
| src/world/data/ | Building heights | Miami-Dade County Building Footprint 2D 2017; Overture Maps (USGS 3DEP lidar) | Miami-Dade County; Overture Maps Foundation | Public domain | 2026-12-09 |
| src/world/data/ | 806 missing building outlines (t.fs) | Overture Maps buildings 2026-11-18.0 (OSM multipolygons, Microsoft ML Buildings) | Overture Maps Foundation; OpenStreetMap contributors; Microsoft | ODbL | 2026-12-10 |
| src/world/homes*.gen.js | House wings, wall heights and roof forms | USGS 3DEP lidar survey FL_MiamiDade_D23 (LID2024, published 2025) | U.S. Geological Survey | Public domain | 2026-12-25 |
| src/world/lidarshapes*.gen.js | Heights and height steps of the bigger buildings | USGS 3DEP lidar survey FL_MiamiDade_D23 (LID2024, published 2025) | U.S. Geological Survey | Public domain | 2026-12-25 |
| src/world/facades.gen.js | Wall colors, storeys and window places (numbers read from photos; no picture is shipped) | NOAA NGS coastal oblique imagery, flights ec1901b to ec2601a | NOAA National Geodetic Survey | Public domain | 2026-12-27 |
| src/world/facades.gen.js | Recorded style of 1,437 buildings | City of Miami Beach Historic Properties Database (style and storeys only) | City of Miami Beach | Public domain | 2026-12-27 |
| src/world/data/ | Building use, year built, floor count (t.r) | Miami-Dade County Property Appraiser records, county GIS service MD_LandInformation | Miami-Dade County | Public domain | 2026-12-23 |
| src/world/realstreets.gen.js, src/world/realfurniture.gen.js | Street widths and places, bus shelters (numbers) | Miami-Dade County open data: road edge lines 2019, bus shelters | Miami-Dade County | Public domain | 2026-12-27 |
| src/world/cover.gen.js | The kind of ground per 2 m (numbers read from photos; no picture is shipped) | USGS NAIP color and infrared aerial photo | U.S. Geological Survey, USDA | Public domain | 2026-12-27 |
| src/world/cover.gen.js | Parking, paths, beach, dune and court shapes | https://www.openstreetmap.org | OpenStreetMap contributors | ODbL | 2026-12-27 |
| src/world/realtrees.gen.js | Place, height and kind of every tree | USGS 3DEP lidar survey FL_MiamiDade_D23 (LID2024) | U.S. Geological Survey | Public domain | 2026-12-27 |
| src/world/parkdecks.js, src/world/realfurniture.gen.js | Parking garages, hydrants, benches, bins, bike racks, bollards | https://www.openstreetmap.org | OpenStreetMap contributors | ODbL | 2026-12-27 |
| src/world/data/, src/world/sbsteps.gen.js | Pitched roofs (t.r) and height steps of 106 buildings | Miami-Dade County BuildingModel3D (ITD, lidar 2015) | Miami-Dade County | Public domain | 2026-12-23 |
| src/render/models/harbor-patrol.gen.js | Harbor Patrol mesh | scripts/asset-lab/vehicles/harbor-patrol.json | Palmjacked team | Original | 2026-12-14 |
| src/render/models/pocket-coupe.gen.js | Pocket Coupe mesh | scripts/asset-lab/vehicles/pocket-coupe.json | Palmjacked team | Original | 2026-12-14 |
| src/render/models/causeway-xl.gen.js | Causeway XL mesh | scripts/asset-lab/vehicles/causeway-xl.json | Palmjacked team | Original | 2026-12-14 |
| src/render/rooms/showroom.gen.js | Coral Motors showroom: mesh and baked light | scripts/blender-room/showroom.py | Palmjacked team | Original | 2026-12-21 |
| src/render/models/hero-head.gen.js | Hero head mesh | scripts/blender/hero_head.py | Palmjacked team | Original | 2026-12-18 |
| src/render/models/tradewind.gen.js | Tradewind mesh | scripts/asset-lab/vehicles/tradewind.json | Palmjacked team | Original | 2026-12-14 |
| src/render/models/baywood-grand.gen.js | Baywood Grand mesh | scripts/asset-lab/vehicles/baywood-grand.json | Palmjacked team | Original | 2026-12-14 |
| src/render/models/keyrunner.gen.js | Keyrunner mesh | scripts/asset-lab/vehicles/keyrunner.json | Palmjacked team | Original | 2026-12-14 |
| src/render/models/voltline-gt.gen.js | Voltline GT mesh | scripts/asset-lab/vehicles/voltline-gt.json | Palmjacked team | Original | 2026-12-14 |
| src/render/models/ember-428.gen.js | Ember 428 mesh | scripts/asset-lab/vehicles/ember-428.json | Palmjacked team | Original | 2026-12-14 |
| src/render/models/kestrel.gen.js | Kestrel sports car mesh | scripts/blender/kestrel.py | Palmjacked team | Original | 2026-12-10 |
| src/render/models/brigham.gen.js | Brigham sedan mesh | scripts/blender/brigham.py | Palmjacked team | Original | 2026-12-10 |
| src/render/models/tallgrass.gen.js | Tallgrass luxury SUV mesh | scripts/blender/tallgrass.py | Palmjacked team | Original | 2026-12-11 |
| src/render/models/brandwell.gen.js | Brandwell fire engine mesh | scripts/blender/brandwell.py | Palmjacked team | Original | 2026-12-13 |
| src/render/models/bulwark.gen.js | Bulwark armored truck (SWAT unit) mesh | scripts/blender/bulwark.py | Palmjacked team | Original | 2026-12-11 |
| src/render/models/redtail.gen.js | Redtail muscle coupe mesh | scripts/blender/redtail.py | Palmjacked team | Original | 2026-12-10 |
| src/render/models/ghostwake.gen.js | Ghostwake 80s wedge (secret car) mesh | scripts/blender/ghostwake.py | Palmjacked team | Original | 2026-12-10 |
| src/render/models/marlow.gen.js | Marlow modern compact sedan mesh | scripts/blender/marlow.py | Palmjacked team | Original | 2026-12-10 |
| src/render/models/sunchaser.gen.js | Sunchaser grand tourer (reward car) mesh | scripts/blender/sunchaser.py | Palmjacked team | Original | 2026-12-10 |
| src/render/models/fieldhand.gen.js | Fieldhand pickup mesh | scripts/blender/fieldhand.py | Palmjacked team | Original | 2026-12-10 |
| src/render/models/vesper.gen.js | Vesper GT sports car mesh | scripts/vesper-lab, scripts/blender/vesper.py | Palmjacked team | Original | 2026-12-13 |
| src/render/models/outlaw.gen.js | Outlaw 728 muscle car mesh | scripts/outlaw-lab | Palmjacked team | Original | 2026-12-13 |
| src/render/models/solstice.gen.js | Solstice RS roadster mesh | scripts/solstice-lab | Palmjacked team | Original | 2026-12-13 |
| src/render/models/tidewinder.gen.js | Tidewinder reward pickup mesh (light bar, roll bar) | scripts/blender/fieldhand.py (TIDEWINDER=1) | Palmjacked team | Original | 2026-12-10 |
| src/render/models/cartway.gen.js | Cartway cargo van mesh | scripts/blender/cartway.py | Palmjacked team | Original | 2026-12-10 |
| src/render/models/shoreline.gen.js | Shoreline open-top beach cruiser mesh | scripts/blender/shoreline.py | Palmjacked team | Original | 2026-12-10 |
| src/render/models/sandpiper.gen.js | Sandpiper crossover mesh | scripts/blender/sandpiper.py | Palmjacked team | Original | 2026-12-10 |
| src/render/models/avenel.gen.js | Avenel midsize sedan mesh | scripts/blender/avenel.py | Palmjacked team | Original | 2026-12-10 |
| src/render/models/homestead.gen.js | Homestead minivan mesh | scripts/blender/homestead.py | Palmjacked team | Original | 2026-12-10 |
| src/render/models/ironbark.gen.js | Ironbark long-bed crew cab mesh | scripts/blender/fieldhand.py (IRONBARK=1) | Palmjacked team | Original | 2026-12-10 |
| src/render/models/nightheron.gen.js | Night Heron reward super sedan mesh | scripts/blender/nightheron.py | Palmjacked team | Original | 2026-12-10 |
| src/render/models/stockman.gen.js | Stockman box truck mesh | scripts/blender/stockman.py | Palmjacked team | Original | 2026-12-10 |
| src/render/models/crosstown.gen.js | Crosstown city bus mesh | scripts/blender/crosstown.py | Palmjacked team | Original | 2026-12-10 |
| src/render/models/larkfield.gen.js | Larkfield school bus mesh | scripts/blender/larkfield.py | Palmjacked team | Original | 2026-12-10 |
| src/render/models/plainsman.gen.js | Plainsman semi tractor mesh | scripts/blender/plainsman.py | Palmjacked team | Original | 2026-12-10 |
| src/render/models/cab.gen.js | Brigham Cab taxi mesh | scripts/blender/brigham.py (CAB=1) | Palmjacked team | Original | 2026-12-10 |
| src/render/models/patrol.gen.js | Brigham Patrol police car mesh | scripts/blender/brigham.py (PATROL=1) | Palmjacked team | Original | 2026-12-10 |
| src/render/models/craft-sportbike-merlin.gen.js | Merlin RS sport bike mesh | scripts/craft-lab-v6/designs/sportbike-merlin.mjs | Palmjacked team | Original | 2026-12-20 |
| src/render/models/craft-streetbike-tern.gen.js | Tern Roadster street bike mesh | scripts/craft-lab-v6/designs/streetbike-tern.mjs | Palmjacked team | Original | 2026-12-20 |

Code libraries bundled into the game: three.js 0.187.0 (MIT). Sounds are
synthesized at runtime (src/audio), so there are no sound files.

Building outlines added in 0.46.0 (`t.fs` in src/world/data/, scripts/fetch-footprints.mjs)
come from the Overture Maps Foundation buildings theme, release 2026-11-18.0,
which Overture publishes under ODbL 1.0. Only two of its source datasets are
used: OpenStreetMap (ODbL, (c) OpenStreetMap contributors) and Microsoft ML
Buildings (ODbL). Required attribution, shown in About (src/ui/title.js and
src/ui/menu.js HEIGHT_CREDIT) next to the OpenStreetMap credit: "Overture Maps
Foundation" with "Microsoft ML Buildings, ODbL" and "OpenStreetMap
contributors, ODbL". ODbL share-alike applies to the map data file as a
database (it stays open and is published with the game), not to the game's
own code or art. No Esri or Google Open Buildings outlines are used.

Overture's building data also carries Microsoft ML Buildings (ODbL); the
in-game credit (src/ui/title.js MAP_CREDIT, HEIGHT_CREDIT) names both.

Real buildings (2026-12-23, docs/REAL_BUILDINGS.md): the use, year built and
floor count of each South Beach building come from Miami-Dade County's
property records (the county GIS service `MD_LandInformation`, layers
Property and Parcels), and pitched roofs and height steps from the county's
`BuildingModel3D` file geodatabase (item ab4d3a61e60c441bbfc1098d701fc991,
last changed 2018). Both are public records of a Florida county (Florida
Statutes chapter 119); the model's license field reads "Miami-Dade County
provides this data for use 'as is'" with a disclaimer of accuracy and no
stated restriction on use (read 2026-12-23), the same terms as the county
footprints above. Only land use code, year built, floor count, unit count
and building area are requested: no owner, address, folio or value is ever
fetched or stored. A copy of the model clipped to Miami Beach and hosted by
a university library carries an education-only Esri license and is not
used. Credited in About (src/ui/title.js RECORD_CREDIT, src/ui/menu.js).

Reference photos (not assets): the hand-matched Ocean Drive fronts were written while looking at openly
licensed photos on Wikimedia Commons, listed with author and license in `docs/REAL_BUILDINGS_PHOTOS.md`. No
photo, or part of one, is in the repository or the game; the fronts are original geometry in the game's own
style, with invented names. Review sheets that show a photo carry its credit.

## Building walls (src/world/facades.gen.js)

Numbers read from NOAA National Geodetic Survey coastal oblique imagery, a
work of the US government without use restrictions (NOAA InPort record
67562). The recorded style of a building is a fact from the City of Miami
Beach's public Historic Properties Database, a Florida public record
(Florida Statutes chapter 119); the service names no license terms. Only
style and storeys are requested. No photo is committed or shipped.
