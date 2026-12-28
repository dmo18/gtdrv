// The Miami map split into regions (docs/PLAN_V2.md 3, tests of 3.7 that
// belong to the world data): the crops, the filter rule, every region
// building from its own data file, the fingerprints, the region budget,
// the start places, the generated road ends and the travel links.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createMiamiCity, MIAMI_CORE, MIAMI_SPOTS, regionSpots, buildWindow } from '../src/world/miami.js';
import {
  REGIONS, REGION_IDS, DEFAULT_REGION, CORE_REGION, BOX, WHOLE_BOX, REGION_BUDGET, PLACE_MARGIN, START_EDGE,
  regionFor, inRegion, holdsAll, pointsIn, regionsAt, regionOfPoint, cityFingerprint, loadRegionData,
} from '../src/world/regions.js';
import { loadMapCity, MAP_IDS } from '../src/world/maps.js';
import { createCollisionWorld, fillCollision, fillCropFence, CROP_FENCE } from '../src/world/collision.js';
import { splitText, nearCrop, regionFile } from '../scripts/split-map.mjs';

const read = (f) => fs.readFileSync(new URL('../src/world/data/' + f, import.meta.url), 'utf8');
const data = JSON.parse(read('miami.json'));
const files = Object.fromEntries(REGION_IDS.map((id) => [id, read(id + '.json')]));
const regionData = Object.fromEntries(REGION_IDS.map((id) => [id, JSON.parse(files[id])]));
const timesMs = {};
const cities = {};
for (const id of REGION_IDS) {
  const t = performance.now();
  cities[id] = createMiamiCity(regionData[id], { region: id });
  timesMs[id] = Math.round(performance.now() - t);
}
const whole = createMiamiCity(data);
const inCrop = (c, x, z, m = 0) => x >= c.x0 + m && x <= c.x1 - m && z >= c.z0 + m && z <= c.z1 - m;

// Fingerprints (regions.js cityFingerprint) measured 2026-11-23. The
// whole box was measured on the code before the split (commit e09a4f2)
// and is unchanged. The regions were re-pinned when the integration put
// every raster origin on the whole box's lattice (miami.js
// RASTER_LATTICE): before it Downtown, West and South rastered 1 m off
// in z and Beach on other district cells, so their lots and some
// buildings differed from the whole box's (North was already aligned and
// kept its pin). Downtown is still today's core crop, value for value,
// and now also the whole box inside it (test below).
// The landmark id harbour-wheel became harbor-wheel (American pass): two buildings hashes re-pinned.
// Re-pinned for 0.9.0 map truth (docs/PLAN_V3.md 2.1, task MAP): the data
// file gained the east strip to lon -80.115 and new tags (same origin, the
// old features kept their order, so building footprint ids are unchanged),
// every edge got its cross section from world/roadprofile.js (widths,
// lanes, one-way direction, paired divided roads, signals and stop signs
// from the data), buildings keep a 1.8 m sidewalk (3 m inside blocks) and
// drop footprint slivers under 30 m2, infill only on blocks with no real
// footprint (outside the core). All six change: nodes and edges (graph and
// edge fields), buildings, and lots and the lot grid that follow them.
// A change here means the build changed: find out why before re-pinning.
// 0.9.0 integration re-pin (deliberate): nodes and edges as MAP left them;
// lots, lot grids (and the North's infill buildings) after the lot band
// keeps a cell exactly LOT_SETBACK from a junction box free (world-density's
// two missed cells), and site gates move to a long side.
// 0.11.0 ROADS re-pin (deliberate; nodes, edges, buildings only): edges
// `median`, `off`, `divided`, `pair` (a median under 1.5 m is one surface,
// MEDIAN_MIN 1.0 to 1.5), nodes `blade` (the name blades stand 1.6 m
// into the corner, off the junction polygon), buildings (the road strips
// they keep clear of moved). Lots and lot grids: the LOTS task re-pins.
// 0.11.0 LOTS re-pin (deliberate; lots and lot grids only, on the ROADS
// graph above): a building's land over 6400 m2 is cut on the 80 m grid,
// big pieces downtown are parking lots, a house's land over 900 m2 is a
// lawn (world/lots.js lotTypeFor; docs/PLAN_V3.md 13).
// 0.12.6 Beach checklist re-pin (deliberate; docs/STATUS.md): a two-way
// road on the Miami Beach island (x from 3500 m) tagged lanes:forward /
// lanes:backward as 2 + 1 or 3 + 2 is now equal lanes each way plus a
// center turn lane (roadprofile.js `turnLane`, same width), and equal
// neighbors merge into one edge. Only the Beach (all five: junction blades,
// buildings and lots follow the road strips) and the whole box change;
// Downtown, North, West and South keep their pins.
// 0.13.3 routing re-pin (deliberate; docs/STATUS.md "0.13.3 allocations
// and routing"): the two at-grade ramps from Biscayne Boulevard onto the
// eastbound MacArthur Causeway are kept (miami.js keepJoinedRamps), so
// Watson, Palm, Hibiscus and Star Islands can be driven to. Downtown and
// the whole box change (2 nodes, 4 edges, 2 lots more in Downtown; its
// buildings and lot grid follow the new road strip); Beach, North, West
// and South keep their pins.
// 0.13.7 road logic re-pin (deliberate; docs/STATUS.md "0.13.7 road
// logic", docs/STREETSCAPE.md): lanes by road class (world/roadprofile.js
// laneCaps), one cross section along a street (harmonizeStreets), a divided
// half no longer parks on its left curb. Edge widths and lanes change in
// every region; equal neighbor ways now merge into one chain (fewer nodes
// and edges); buildings, lots and the lot grid follow the road strips and
// junction boxes. All six change. Downtown's and the whole box's nodes
// also carry the start light's phase (miami.js startLight).
// 0.13.8 street alignment re-pin (deliberate; docs/STATUS.md "0.13.8
// street alignment"): a small traffic circle merged into one junction node
// no longer leaves its ring as dead-end stubs (miami.js linkReps folds,
// simplifyChain loops; SW 20th Road at SW 5th Avenue), so node and edge
// ids after them shift; the halves of a pair drawn as one road take
// `off` from the middle line at both nodes (roadprofile.js pairDivided);
// curb spots stand in the drawn parking lane. Lots and the lot grid follow
// the strips. All six change but the Downtown, Beach and North buildings
// and the North nodes.
// 0.15 roads WP1 re-pin (deliberate; docs/STATUS.md "0.15 roads WP1: one
// street, one cross section"): pairs of one-ways that are one street become
// one two-way road (world/pairmerge.js), a two-way local street parks on
// one curb (9.6 m), a street keeps one section across a class change and a
// split, curb spots on 60 % of the slots. Node and edge ids, widths and
// lanes change in every region; buildings, lots and the lot grid follow the
// road strips. All six change.
// 0.15 integration re-pin (deliberate; docs/STATUS.md "0.15 integration"):
// the four packages together (WP2 junction rings on WP1's graph, the
// triangle-island legs in world/junctions.js, curb spots on 30 % of the
// slots) move nodes (ring data), buildings, lots and lot grids; the edges
// are WP1's, unchanged.
// 0.15 roads R2 re-pin (deliberate; docs/STATUS.md "0.15 roads R2"): more
// pairs are one road (curb to curb to a street's end, one road but for a
// wide spot, partners that disagree, a link under the pair dropped), one
// class and one section along a street, short bridges keep the street's
// width: node and edge ids, widths, lanes and classes change in every
// region; buildings, lots and lot grids follow the strips. All six change.
// 0.15 R1 junctions re-pin (applied on top of R2; values recomputed on the merged tree)
//  (deliberate; docs/STATUS.md "0.15 R1
// junctions"): junction islands (world/junctions.js islandsOf) and
// crosswalk ends change the ring data the nodes carry in every region;
// riders (a link drawn inside an avenue, North Miami Avenue at 31st
// Street) leave the junction there one node, so North's buildings, lots
// and lot grid and West's buildings follow. Edges unchanged.
// Q2 long-drive re-pin (deliberate; docs/STATUS.md "Q2"): a junction's
// inner roads are its asphalt (junctions.js innerAsphalt), islands are cut
// back off them, tapers no longer take a curb into the lanes and two
// opposite one-ways that no pair parts move apart: the ring data the nodes
// carry change on the Beach, in the South and in the whole box, whose
// buildings, lots and lot grid follow the new asphalt. Edges unchanged.
// 0.15 Q1 re-pin (deliberate; docs/STATUS.md "Q1 drivable network"):
// no one-way traps. The two halves of a road cut by the crop or the box
// edge are joined there by a one-lane link (miami.js crossCropPairs:
// Julia Tuttle and MacArthur Causeways, Rickenbacker Causeway, North Bay
// Road, Biscayne Boulevard, ...), a sink inside the region gets the
// left-out service way that drains it (drainSinks) or a link to the next
// half's start, and a short one-way stub into nothing is left out
// (pruneTraps). Node and edge ids and the graph change in every region
// and the whole box; buildings, lots and lot grids follow the strips
// (North's and South's buildings unchanged). A crop end whose join
// would be a hairpin (Rickenbacker Causeway) is not joined.
// 0.15 integration 2 re-pin (deliberate; docs/STATUS.md "0.15 integration
// 2"): a crop crossover link lies inside the crop by its two end nodes, not
// by `off` (off stays a pair's), so those crop ends move 2.45 to 2.6 m in
// (every region and the whole box: nodes, edges, lots, lot grids); and on
// the Beach the Julia Tuttle Causeway westbound, a carriageway no legal
// driver can reach, is no longer joined in at the crop (its nodes, edges,
// buildings and lots).
// R5 (0.14.2): a turning roadway that cuts a junction corner now joins that junction, so the whole box's node set changes (Downtown, SE 2nd St slip lane at SE 2nd Ave); edges, buildings and lots are unchanged.
// South Beach (A1, A1b: signal plans and street overrides; A1c: Ocean Drive
// parks on its west curb only, the 5th Street turning loop left out, road
// end nodes marked `cropEnd`; regions.js
// `streets`): measured on its own crop and road rules; a change here
// means the slice's build changed (docs/STATUS.md "A1 South Beach slice").
// 2026-12-06 re-pin (deliberate, owner's OK): the slice grown north to 46th
// Street and east to the Atlantic (crop and data, scripts/fetch-map.mjs
// NORTH, regions.js NORTH_STRIP), the Grand Crescent and Palm Rock, Mid-Beach
// district styles (world/sbstyle.js) and the one-way pockets left out
// (miami.js pruneOffScc): every fingerprint. Was nodes 38684bc7, edges
// ab519cc6, buildings b29b4259, lots f24190f2, lotGrid 3199d12e.
// Building looks re-pin (deliberate; docs/MAP.md "Building looks"): every
// box carries the OSM look tags (`tags`, `part`, `foot`), a footprint with
// building:part heights is drawn as its stepped parts, and a real height
// (OSM height or levels) is no longer cut to a district's cap. Nodes and
// edges are unchanged everywhere; buildings, lots and lot grids follow.
// Was buildings 347564c5, lots 1af93717, lotGrid 939da488.
// Heights from open data re-pin (deliberate; docs/MAP.md "Heights from
// open data"): guessed OSM heights filled from county and Overture lidar,
// the Delano no longer a building site. Nodes and edges unchanged;
// buildings, lots and lot grids follow. Was buildings 4f335a62, lots
// 460f84fd, lotGrid 04f59927.
// Bay shore re-pin (deliberate, 0.43.0): the slice grows west from x 4317
// to 3150, so the real Biscayne Bay shore, West Avenue, Sunset Harbor and
// the nearest bay islands are in. Every part follows. Was nodes
// a1ccbde3, edges 91e1315d, buildings 9e692b4b, lots d38f20ab, lotGrid 28d5df0b.
// 2026-12-13 (owner choice: the airstrip islet first): Seagrape Airstrip, its causeway, hangars and depot. Was nodes b0488450, edges 67c8248b, buildings 28695f16, lots df63e7ae, lotGrid 96e0d4e3.
// 2026-12-13 (owner choice: both, so the MacArthur drive to Downtown next): south to South Pointe (z1 690 to 1790), the MacArthur Causeway its link. Was nodes 42849e59, edges 6afda837, buildings bd19696e, lots 1d240742, lotGrid 5fb640ae.
// 2026-12-23 (owner: "recognize where you are by building", docs/REAL_BUILDINGS.md): every building carries the real one's
// use, floors, year and pitched roof (tag r), and 106 buildings stand in their real height steps (world/sbsteps.gen.js),
// so buildings, lots and lot grids re-pin here, on the Beach and in the whole box; nodes and edges as before.
// Was buildings fc0cab8f, lots 2546d791, lotGrid 2843052d (Beach 4ab072e0, 07aab861, b6722361; whole box 4743b8c7, adf28e32, 7da36487).
// 2026-12-27 (owner: streets, parking lots, grass, sand, beach and boardwalk must match the real place too,
// docs/REAL_BUILDINGS.md "The ground"): the slice's streets have their measured widths and places and its lots the real
// ground, so all five re-pin here, on the slice alone.
// Was nodes ab1c0fdb, edges 777392a6, buildings ad5a8e89, lots 71258bec, lotGrid 4cbb40a7.
// Re-pinned 2026-12-28 (divided roads keep the median their measured curbs leave, Alton Road by 5th Street): was
// nodes 52ebd924, edges 3c6b7f2c, lots c2985bb0, lotGrid 6f41b5a1; the buildings are unchanged.
const SB_PIN = { nodes: 'f7dd667f', edges: '1d66ba9b', buildings: '3cf4fd54', lots: '91318f98', lotGrid: 'f747e57a' };
// Re-pinned on purpose with the owner's OK (beach looked like a jungle): the beach strip and the
// district style table changed the South Beach buildings and lots (docs/STATUS.md, beach entry).
// The slice is small on purpose (2.4: 1.2 by 2.15 km, a sixth of the Beach).
const SLICE = 'south-beach';
// The beach strip and the district styles are rules of the place (the
// strip box, world/sbbeach.js STRIP_BOX), not of the map id, so the slice,
// the Beach region and the whole box build the same lots and buildings
// there: the whole box and miami-beach are re-pinned for that alone, with
// the owner's OK (buildings, lots and lotGrid; nodes and edges unchanged).
const PINNED = {
  // Building looks, then heights from open data re-pins (see SB_PIN): buildings, lots and lot grids only.
  // 0.46.0: missing outlines from Overture and no made-up infill boxes re-pin buildings, lots and lot grids;
  // 0.46.2: open land with no building or mapped parking is grass (lots, lot grids).
  // 2026-12-22: boxes trimmed off strips drawn away from their node line (miami.js trimDrawn) re-pin the buildings
  // of the whole box and Downtown, and South Beach's buildings, lots and lot grid; nodes and edges as before.
  [WHOLE_BOX]: { nodes: '7ba49ac3', edges: '29285a62', buildings: '2f3c8839', lots: 'dfcec52c', lotGrid: 'b7add060' },
  'miami-downtown': { nodes: 'ccda0dd9', edges: 'e8a97cfe', buildings: 'e7aac2f8', lots: 'e7958d50', lotGrid: '67c69fc7' },
  // #120 restores the westbound crossing and joins the Alton fork at West 34th.
  'miami-beach': { nodes: '312896c1', edges: 'fee5e48e', buildings: '924fcdf0', lots: '07212111', lotGrid: '14f98237' },
  'miami-north': { nodes: '4c1fb7ec', edges: '8835aebc', buildings: '6f241a4e', lots: 'c1003244', lotGrid: '98348061' },
  'miami-west': { nodes: 'bd9d82d4', edges: '49255847', buildings: '80cb0eb1', lots: '1f748476', lotGrid: '3bf794e5' },
  'miami-south': { nodes: '507315a3', edges: 'ec3ddb6e', buildings: '568c6269', lots: 'b2380741', lotGrid: '43aba5a4' },
  // A1 South Beach slice (docs/STATUS.md "A1 South Beach slice"): new pins.
  'south-beach': SB_PIN,
};
const fpOf = (c) => {
  const f = cityFingerprint(c);
  delete f.counts;
  return f;
};

test('the regions: exact crops, ids, names, the default; the five older ones are previews', () => {
  assert.deepEqual(REGIONS.map((r) => [r.id, r.name, r.crop]), [
    ['miami-downtown', 'Downtown and the Bay', { x0: -2700, z0: -2700, x1: 2450, z1: 1900 }],
    // 0.9.0: the Beach reaches the Atlantic (docs/PLAN_V3.md 2.1 item 1).
    ['miami-beach', 'Miami Beach and the Islands', { x0: 1400, z0: -3891, x1: 6508, z1: 3891 }],
    ['miami-north', 'Wynwood and the North Side', { x0: -4505, z0: -3891, x1: 1500, z1: -1500 }],
    ['miami-west', 'Little Havana and Civic Center', { x0: -4505, z0: -1700, x1: -1900, z1: 2050 }],
    ['miami-south', 'The Roads and the South Shore', { x0: -4505, z0: 1850, x1: 1400, z1: 3891 }],
    // A1 (docs/DESIGN_SB.md 2.4): x0 4300 moved 17 m east, off Jefferson Avenue.
    // 2026-12-06 (owner's OK): north to 46th Street (z0 -1460 -> -4575, past
    // the box's north edge into the north strip, regions.js NORTH_STRIP)
    // and east to the Atlantic (x1 5500 -> 6300), for the Grand Crescent and
    // Palm Rock.
    [SLICE, 'South Beach', { x0: 3150, z0: -4575, x1: 6300, z1: 1790 }],
  ]);
  // A1 re-pin (deliberate, 2.4): a new game starts in South Beach (was the
  // Beach since 0.9.0); Downtown is still the core.
  assert.equal(DEFAULT_REGION, SLICE);
  assert.deepEqual(REGIONS.filter((r) => r.preview).map((r) => r.id), ['miami-downtown', 'miami-beach', 'miami-north', 'miami-west', 'miami-south']);
  assert.ok(!regionFor(SLICE).preview);
  assert.equal(CORE_REGION, 'miami-downtown');
  assert.deepEqual(regionFor(CORE_REGION).crop, MIAMI_CORE, 'Downtown is the core');
  // Only x1 grew (the east strip); origin, x0, z0, z1 and the lattice stay.
  assert.deepEqual(BOX, { x0: -4505, z0: -3891, x1: 6508, z1: 3891 });
  for (const r of REGIONS) assert.equal(regionFor(r.id), r);
  for (const junk of ['island', WHOLE_BOX, '', null, undefined, '__proto__', 'constructor', 'miami-Downtown']) assert.equal(regionFor(junk), null, String(junk));
  for (const id of REGION_IDS) assert.ok(MAP_IDS.includes(id), id);
});

test('the filter rule: 40 m inside the crop; the whole box holds everything', () => {
  const d = regionFor(CORE_REGION);
  assert.equal(PLACE_MARGIN, 40);
  assert.ok(inRegion(d, -2660, 0) && !inRegion(d, -2661, 0) && inRegion(d, -2690, 0, 0));
  assert.ok(inRegion('miami-downtown', 0, 0) && !inRegion('miami-downtown', 4000, 0));
  assert.ok(inRegion(null, 99999, 99999) && inRegion(WHOLE_BOX, 99999, 0), 'no region: the whole box');
  assert.ok(!inRegion('elsewhere', 0, 0) && !inRegion('island', 0, 0), 'an id that is no region holds nothing');
  assert.ok(inRegion({ region: null }, 99999, 0) && !inRegion({ region: d }, 4000, 0), 'a city: its region');
  assert.ok(inRegion(whole, 99999, 0) && inRegion(cities['miami-beach'], 4100, -500) && !inRegion(cities['miami-beach'], 0, 0));
  assert.ok(holdsAll(d, [{ x: 0, z: 0 }, { x: -1000, z: 500 }]) && !holdsAll(d, [{ x: 0, z: 0 }, { x: 3000, z: 0 }]));
  assert.deepEqual(pointsIn({ a: [{ x: 1, z: 2 }], b: { region: { x0: 0, z0: 1, x1: 2, z1: 3 } } }), [{ x: 1, z: 2 }, { x: 0, z: 1 }, { x: 2, z: 3 }]);
  // Overlaps: Wynwood is in Downtown and North; Downtown wins.
  assert.deepEqual(regionsAt(-2000, -2300), ['miami-downtown', 'miami-north']);
  assert.equal(regionOfPoint(-2000, -2300), 'miami-downtown');
  assert.equal(regionOfPoint(4100, -500), 'miami-beach');
  assert.equal(regionOfPoint(NaN, 0), DEFAULT_REGION);
  assert.equal(regionOfPoint(9000, 9000), DEFAULT_REGION);
  // Gullwing Airfield is in Downtown and North.
  for (const id of ['miami-downtown', 'miami-north']) assert.ok(cities[id].airfield && cities[id].airfield.gate, id);
  for (const id of ['miami-beach', 'miami-west', 'miami-south']) assert.equal(cities[id].airfield, null, id);
});

test('every land cell of the box is in a region (5 m land grid of the whole box)', () => {
  const g = whole.landGrid;
  let land = 0, missed = 0;
  for (let j = 0; j < g.h; j++) {
    const z = g.z0 + (j + 0.5) * g.cell;
    for (let i = 0; i < g.w; i++) {
      if (!g.data[j * g.w + i]) continue;
      const x = g.x0 + (i + 0.5) * g.cell;
      if (!inCrop(BOX, x, z)) continue;
      land++;
      if (!REGIONS.some((r) => inCrop(r.crop, x, z))) missed++;
    }
  }
  assert.ok(land * 25 / 1e6 > 38, `${(land * 25 / 1e6).toFixed(1)} km2 of land`);
  assert.equal(missed, 0, `${missed} land cells in no region`);
});

test('every region builds from its own data file; fingerprints pinned; Downtown is the core crop byte for byte', () => {
  assert.deepEqual(fpOf(whole), PINNED[WHOLE_BOX], 'the whole box is unchanged');
  for (const id of REGION_IDS) {
    const c = cities[id];
    assert.equal(c.mapId, id);
    assert.equal(c.map, 'miami');
    assert.equal(c.region, regionFor(id));
    assert.deepEqual(fpOf(c), PINNED[id], id);
    if (id === SLICE) assert.ok(c.nodes.length > 150 && c.buildings.length > 1500 && c.lots.length > 1000, id);
    else assert.ok(c.nodes.length > 500 && c.buildings.length > 3000 && c.lots.length > 1000, id);
  }
  // Today's core crop (the crop option on the whole data file).
  const core = createMiamiCity(data, { crop: MIAMI_CORE });
  assert.deepEqual(fpOf(core), fpOf(cities[CORE_REGION]));
  assert.deepEqual(core.spawn, cities[CORE_REGION].spawn);
  assert.deepEqual(core.parkingSpots, cities[CORE_REGION].parkingSpots);
  assert.equal(core.courses.length, 14);
  assert.equal(cities[CORE_REGION].courses.length, 14);
  // A region built from the whole file is the region built from its own
  // file (West: its shore lies outside the window, see coarseLand).
  assert.deepEqual(fpOf(createMiamiCity(data, { region: 'miami-west' })), PINNED['miami-west']);
  assert.equal(whole.mapId, WHOLE_BOX);
  assert.equal(whole.region, null);
  assert.deepEqual(whole.roadEnds, [], 'the whole box has no sea edge');
  assert.deepEqual(whole.travelPads, []);
});

test(`region budget: at most ${REGION_BUDGET.buildings} building boxes and ${REGION_BUDGET.landKm2} km2 of land (build ms ${JSON.stringify(timesMs)})`, () => {
  for (const id of REGION_IDS) {
    const c = cities[id], k = regionFor(id).crop;
    const own = c.buildings.filter((b) => inCrop(k, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)).length;
    const g = c.landGrid;
    let land = 0;
    for (let q = 0; q < g.data.length; q++) {
      if (!g.data[q]) continue;
      const i = q % g.w, j = (q - i) / g.w;
      if (inCrop(k, g.x0 + (i + 0.5) * g.cell, g.z0 + (j + 0.5) * g.cell)) land++;
    }
    const km2 = (land * g.cell * g.cell) / 1e6;
    assert.ok(own <= REGION_BUDGET.buildings, `${id}: ${own} building boxes`);
    // (The slice is 2.6 km2 of crop, part of it sea.)
    assert.ok(km2 <= REGION_BUDGET.landKm2 && km2 > (id === SLICE ? 1.5 : 5), `${id}: ${km2.toFixed(2)} km2`);
  }
});

test('start places: on a road, on land, 300 m or more from every edge; the arrival of every link is on a road', () => {
  for (const id of REGION_IDS) {
    const c = cities[id], k = regionFor(id).crop, s = c.spawn;
    assert.ok(c.onRoad(s.x, s.z) && c.shoreDist(s.x, s.z) > 5, `${id} spawn on a road`);
    assert.ok(inCrop(k, s.x, s.z, START_EDGE), `${id} spawn ${s.x.toFixed(0)}, ${s.z.toFixed(0)} is ${START_EDGE} m from the edges`);
    const st = regionFor(id).start;
    if (st) assert.ok(c.edgesNear(s.x, s.z, 1, []).some((e) => c.edges[e].name === st.street), `${id} on ${st.street}`);
  }
  assert.equal(cities[CORE_REGION].startView.spawn.x, cities[CORE_REGION].spawn.x, 'Downtown keeps the designed first view');
});

// Play Lab round 2: every way out of a map went round the end of a road-end
// barrier (up to 17.3 m past it). The edge line stands past every barrier
// and road node, on land, so it closes those ways without touching a road.
test('map edge: an edge line on land past every road-end barrier and road node', () => {
  for (const id of REGION_IDS) {
    const c = cities[id], k = c.crop;
    const out = (x, z) => Math.max(k.x0 - x, x - k.x1, k.z0 - z, z - k.z1);
    const segs = [];
    const n = fillCropFence(c, { addSegment: (ax, az, bx, bz) => segs.push([ax, az, bx, bz]) });
    assert.ok(n > 0 && n === segs.length, `${id}: ${n} pieces`);
    for (const [ax, az, bx, bz] of segs) {
      assert.ok(Math.abs(out(ax, az) - CROP_FENCE) < 1e-6 && Math.abs(out(bx, bz) - CROP_FENCE) < 1e-6, `${id} piece on the line`);
      assert.ok(Math.max(c.shoreDist(ax, az), c.shoreDist(bx, bz), c.shoreDist((ax + bx) / 2, (az + bz) / 2)) > -3, `${id} piece on land`);
    }
    for (const e of c.roadEnds) {
      const b = e.barrier, px = -Math.sin(b.heading) * (b.w / 2), pz = Math.cos(b.heading) * (b.w / 2);
      assert.ok(Math.max(out(b.x + px, b.z + pz), out(b.x - px, b.z - pz)) < CROP_FENCE - 1, `${id} barrier ${e.id} inside the line`);
    }
    for (const nd of c.nodes) assert.ok(out(nd.x, nd.z) < CROP_FENCE - 1, `${id} node ${nd.id} inside the line`);
  }
});

test('road ends: every road cut by a sea edge ends in a barrier and a turning pad on land', () => {
  for (const id of REGION_IDS) {
    const c = cities[id], k = c.crop;
    assert.ok(c.roadEnds.length > 5, id);
    const col = fillCollision(c, createCollisionWorld());
    const posts = col.circles.filter((q) => q.tag === 'barrier').length;
    assert.ok(posts >= c.roadEnds.length * 3, `${id}: ${posts} barrier posts`);
    for (const e of c.roadEnds) {
      assert.ok(!c.boxSides[e.side], `${id} end ${e.id} on a box side`);
      const dl = Math.min(Math.abs(e.x - k.x0), Math.abs(e.x - k.x1), Math.abs(e.z - k.z0), Math.abs(e.z - k.z1));
      assert.ok(dl < 14, `${id} end ${e.id} is ${dl.toFixed(1)} m from the crop line`);
      const n = c.nodes[e.node];
      assert.ok(n && n.edges.includes(e.edge), `${id} end ${e.id} node`);
      assert.ok(c.shoreDist(e.pad.x, e.pad.z) > 2, `${id} pad ${e.id} on land`);
      // A bridge cut over water ends at its head on the last land.
      if (e.head) assert.ok(c.mainShore(e.head.x, e.head.z) > 0, `${id} head ${e.id}`);
      else assert.ok(c.mainShore(e.x, e.z) > 0, `${id} end ${e.id} over water without a head`);
      // The barrier blocks the way on, past the end.
      assert.ok(col.resolveCircle(e.barrier.x, e.barrier.z, 0.3, 0).hit, `${id} barrier ${e.id}`);
      assert.ok(Number.isFinite(e.heading + e.pad.r + e.barrier.w));
    }
  }
});

test('the northbound Alton fork leaves at West 34th instead of duplicating the merged lanes', () => {
  const c = cities['miami-beach'];
  const end = c.nodes.find(n => Math.hypot(n.x - 4388.7, n.z + 3376.5) < 1);
  const fork = end.edges.map(k => c.edges[k]).find(e => e.b === end.id && e.cls === 'trunk');
  const streets = c.nodes[fork.a].edges.map(k => c.edges[k].name);
  assert.ok(streets.includes('Alton Road') && streets.includes('West 34th Street'));
  assert.ok(fork.oneway && fork.length < 20);
});

test('travel links: every link snaps to a cut road end of its road and has a twin', () => {
  const pads = {};
  for (const id of REGION_IDS) {
    const c = cities[id], r = regionFor(id);
    assert.ok(r.links.length >= 1, id);
    assert.equal(c.travelPads.length, r.links.length, `${id}: every link has a pad`);
    for (const p of c.travelPads) {
      const lk = r.links.find((l) => l.id === p.id);
      if (lk.through) {
        // A1: the Beach's way back into South Beach, on a road that runs
        // on through the Beach: a pad on the road, the arrival on a lane
        // of the same road 20 to 40 m on, toward lk.heading.
        assert.equal(p.end, -1, p.id);
        assert.ok(c.onRoad(p.x, p.z) && Math.hypot(p.x - lk.x, p.z - lk.z) < 15, `${id} ${p.id} pad on the road`);
        assert.ok(c.onRoad(p.arrive.x, p.arrive.z) && c.edgesNear(p.arrive.x, p.arrive.z, 1, []).some((e) => c.edges[e].name === lk.road), `${id} ${p.id} arrival on ${lk.road}`);
        const dOn = Math.hypot(p.arrive.x - p.x, p.arrive.z - p.z);
        assert.ok(dOn > 20 && dOn < 40, `${id} ${p.id} arrives ${dOn.toFixed(0)} m on`);
        assert.ok(Math.cos(p.arrive.heading - lk.heading) > 0.8, `${id} ${p.id} faces out of the slice`);
        pads[id + '/' + p.id] = p;
        continue;
      }
      const end = c.roadEnds[p.end];
      // Play Lab round 2: a pad goes where most of the map can drive to it,
      // an arrival where most of the map is ahead of it. On the link's road
      // within 60 m when that end can be driven to, else the nearest end
      // within 200 m that can (Downtown's Southwest 8th Street end only
      // leads in from the edge: its pad is on Southwest 9th Street).
      const reach = (n, out) => {
        const seen = new Set([n]), q = [n];
        while (q.length) {
          const m = q.pop();
          for (const k of c.nodes[m].edges) {
            const e = c.edges[k], o = e.a === m ? e.b : e.a;
            if (e.ped || seen.has(o) || (e.oneway && (out ? e.a !== m : e.a !== o))) continue;
            seen.add(o);
            q.push(o);
          }
        }
        return seen.size;
      };
      assert.ok(reach(end.node, false) > c.nodes.length / 2, `${id} ${p.id} pad can be driven to`);
      const ownEnds = c.roadEnds.filter((re) => re.road === lk.road && Math.hypot(re.x - lk.x, re.z - lk.z) < 60);
      if (ownEnds.some((re) => reach(re.node, false) > c.nodes.length / 2)) {
        assert.equal(end.road, lk.road, p.id);
        assert.ok(Math.hypot(end.x - lk.x, end.z - lk.z) < 60, `${id} ${p.id} snaps within 60 m`);
      } else {
        assert.ok(Math.hypot(end.x - lk.x, end.z - lk.z) < 200, `${id} ${p.id} within 200 m`);
      }
      assert.ok(c.onRoad(p.arrive.x, p.arrive.z) && c.shoreDist(p.arrive.x, p.arrive.z) > 2, `${id} ${p.id} arrival on a road`);
      // The arrival walks in from its own end (p.in: the pad's, or the
      // nearest one a car can drive on from).
      const inEnd = c.roadEnds[p.in];
      assert.ok(reach(inEnd.node, true) > c.nodes.length / 2, `${id} ${p.id} arrival leads on`);
      const dIn = Math.hypot(p.arrive.x - inEnd.x, p.arrive.z - inEnd.z);
      assert.ok(dIn > 15 && dIn < 45, `${id} ${p.id} arrives ${dIn.toFixed(0)} m inside`);
      // Facing in: against the end's way out.
      assert.ok(Math.cos(p.arrive.heading - inEnd.heading) < 0, `${id} ${p.id} faces in`);
      pads[id + '/' + p.id] = p;
    }
    for (const lk of r.links) {
      const other = regionFor(lk.to);
      assert.ok(other && other !== r, `${id} ${lk.id} to ${lk.to}`);
      const twin = other.links.filter((l) => l.id === lk.id);
      assert.equal(twin.length, 1, `${lk.id} has one twin in ${lk.to}`);
      assert.equal(twin[0].to, id);
      assert.equal(twin[0].road, lk.road);
    }
  }
  // The named pairs of 3.4 (Beach and South share no road).
  const pairs = new Set(REGIONS.flatMap((r) => r.links.map((l) => [r.id, l.to].sort().join(' '))));
  // (2026-12-13: MacArthur links Downtown with South Beach, not the Beach preview.)
  assert.deepEqual([...pairs].sort(), ['miami-beach miami-north', 'miami-beach south-beach', 'miami-downtown miami-north', 'miami-downtown miami-south',
    'miami-downtown miami-west', 'miami-downtown south-beach', 'miami-north miami-west', 'miami-south miami-west']);
  // A1: the slice's two links are 5th Street west and Collins Avenue north (2.4).
  // (2026-12-06: Dade Boulevard west for Collins Avenue: the slice's north
  // edge is past the Beach preview's.)
  // (2026-12-10: grown west to the bay, the slice's cut roads are Washington
  // Avenue south and the Venetian Way west; MacArthur's joined carriageways
  // leave no road end at the new cut.)
  // (2026-12-13: grown south to South Pointe, Washington Avenue ends inside
  // the slice; the MacArthur Causeway at the west edge leads to Downtown.)
  assert.deepEqual(regionFor(SLICE).links.map((l) => [l.to, l.road]), [['miami-downtown', 'MacArthur Causeway'], ['miami-beach', 'Venetian Way']]);
});

test('placement filter: a region is offered only what it holds; every hand place is in some region', () => {
  for (const id of REGION_IDS) {
    const c = cities[id], k = regionFor(id).crop, S = regionSpots(MIAMI_SPOTS, regionFor(id));
    for (const list of ['piers', 'helipads', 'ramps', 'cranes', 'landmarks']) {
      for (const p of S[list]) assert.ok(inRegion(id, p.x, p.z), `${id} ${list} ${p.x}, ${p.z}`);
    }
    for (const r of c.rampSpots) assert.ok(inCrop(k, r.x, r.z, -200), `${id} ramp ${r.id}`);
    for (const h of c.helipads) assert.ok(inCrop(k, h.x, h.z), `${id} helipad`);
    for (const p of c.piers) assert.ok(inCrop(k, (p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2, -200), `${id} pier ${p.label}`);
    if (S.secrets) assert.ok(holdsAll(id, pointsIn(S.secrets)));
    assert.equal(c.secretSpots.length, S.secrets ? 6 : 0, id);
  }
  for (const list of ['piers', 'helipads', 'ramps']) {
    for (const p of MIAMI_SPOTS[list]) assert.ok(regionsAt(p.x, p.z).length > 0, `${list} ${p.x}, ${p.z}`);
  }
  for (const p of pointsIn(MIAMI_SPOTS.secrets)) assert.ok(regionsAt(p.x, p.z).length > 0);
  // Downtown's content floor (3.3: as today).
  const d = cities[CORE_REGION];
  assert.equal(d.piers.length, 4);
  assert.equal(d.rampSpots.length, 6);
  assert.equal(d.secretSpots.length, 6);
  assert.ok(d.helipads.length >= 3 && d.tankSpots.length === 3);
  assert.equal(regionSpots(MIAMI_SPOTS, null), MIAMI_SPOTS);
});

test('split data files: generated from miami.json, same features and bytes; the union covers the box', () => {
  for (const r of REGIONS) {
    assert.equal(files[r.id], splitText(data, r), `${r.id}: run node scripts/split-map.mjs`);
    assert.ok(regionFile(r.id).endsWith(r.id + '.json'));
    const d = regionData[r.id];
    assert.equal(d.region, r.id);
    assert.equal(d.attribution, data.attribution);
    assert.deepEqual(d.bounds, data.bounds);
    assert.equal(d.buildings.length, d.buildingIds.length);
    for (let k = 0; k < d.buildings.length; k++) assert.equal(JSON.stringify(d.buildings[k]), JSON.stringify(data.buildings[d.buildingIds[k]]));
    assert.equal(d.coastline.length, data.coastline.length);
    assert.equal(d.water.length, data.water.length);
    assert.ok(files[r.id].length < 1.05e6, `${r.id} ${(files[r.id].length / 1e6).toFixed(2)} MB`);
  }
  // Every feature that reaches into the box is in some region's file.
  for (const kind of ['roads', 'buildings', 'parks']) {
    const sets = REGIONS.map((r) => new Set(regionData[r.id][kind].map((f) => JSON.stringify(f))));
    let missed = 0;
    for (const f of data[kind]) {
      if (!nearCrop(f, BOX, 0)) continue;
      if (!sets.some((s) => s.has(JSON.stringify(f)))) missed++;
    }
    assert.equal(missed, 0, `${kind}: ${missed} missed`);
  }
});

test('the build window: sea sides and box sides', () => {
  assert.deepEqual(buildWindow(data, regionFor(CORE_REGION)).box, { x0: false, z0: false, x1: false, z1: false });
  assert.deepEqual(buildWindow(data, regionFor('miami-beach')).box, { x0: false, z0: true, x1: true, z1: true });
  assert.deepEqual(buildWindow(data, regionFor('miami-south')).crop, { x0: -4465, z0: 1850, x1: 1400, z1: 3851 });
  assert.deepEqual(buildWindow(data, null).box, { x0: true, z0: true, x1: true, z1: true });
});

test('the map loader: one data chunk per region in the bundle; the island is null, junk throws', async () => {
  assert.equal(await loadMapCity('island'), null);
  await assert.rejects(() => loadMapCity('elsewhere'), /unknown map/);
  await assert.rejects(() => loadRegionData('miami'), /no data/);
  await assert.rejects(() => loadRegionData('__proto__'), /no data/);
  // The loaders are dynamic imports the bundler splits (node cannot load
  // JSON that way without import attributes; esbuild can).
  const { build } = await import('esbuild');
  const r = await build({
    entryPoints: [fileURLToPath(new URL('../src/world/maps.js', import.meta.url))], bundle: true, format: 'esm', splitting: true,
    outdir: 'out', write: false, metafile: true, logLevel: 'silent',
  });
  const dataChunks = Object.values(r.metafile.outputs).map((o) => Object.keys(o.inputs).filter((k) => k.endsWith('.json'))).filter((l) => l.length);
  for (const l of dataChunks) assert.equal(l.length, 1, 'one data file a chunk');
  const names = dataChunks.map((l) => l[0].split('/').pop()).filter((n) => n !== 'miami.json').sort();
  assert.deepEqual(names, REGION_IDS.map((id) => id + '.json').sort());
});

// Every raster origin sits on the whole box's lattice (miami.js
// RASTER_LATTICE), so a region away from its edges is the whole box: the
// same building boxes, the same lots, the same lot under every point. When
// Downtown rastered 1 m off in z, none of its lots matched the whole box's
// and 8 of the 20 service homes tuned on the whole box hung off their lot.
// What may still differ: hangar heights drawn from the build's rng
// sequence, and a few shore lots where land past the crop is cut.
test('a region 300 m inside its edges holds the whole box\'s buildings and lots', () => {
  for (const id of REGION_IDS) {
    const c = cities[id], k = regionFor(id).crop, M = 300;
    // (South Beach reaches past the box's north edge, 2026-12-06: the whole
    // box has nothing there to compare, so only points inside the box.)
    const inner = (x, z) => inCrop(k, x, z, M) && inCrop(BOX, x, z);
    const bkey = (b) => [b.x0, b.z0, b.x1, b.z1, b.kind].join(',');
    const lkey = (l) => [l.type, l.x0, l.z0, l.x1, l.z1].join(',');
    const share = (a, b, key, pick) => {
      const want = a.filter(pick).map(key), have = new Set(b.filter(pick).map(key));
      return want.filter((q) => have.has(q)).length / Math.max(1, want.length);
    };
    const bs = share(whole.buildings, c.buildings, bkey, (b) => inner(b.x0, b.z0));
    const ls = share(whole.lots, c.lots, lkey, (l) => inner(l.x0, l.z0) && inner(l.x1, l.z1));
    // (A1b, A1c: the slice draws its own street sections, regions.js `streets`,
    // a 6.2 m median on Washington Avenue and one curb on Ocean Drive:
    // so the buildings beside Washington and Collins Avenue and 17th Street
    // step back from the wider roads: its floor is its measured share.)
    // (2026-12-27: the slice alone has the measured street widths, so more of its fronts stand elsewhere: 92.6 %
    // measured; and its lots have the type of their real ground: 44.2 % the same.)
    assert.ok(bs >= (id === SLICE ? 0.92 : 0.99), `${id}: ${(bs * 100).toFixed(1)} % of the whole box's buildings`);
    assert.ok(ls >= (id === SLICE ? 0.44 : 0.98), `${id}: ${(ls * 100).toFixed(1)} % of the whole box's lots`);
    assert.equal(c.lotGrid.cell, whole.lotGrid.cell);
    // (Math.abs: a grid north of the box's lies a whole number of cells
    // before it, -0 here.)
    assert.equal(Math.abs((c.lotGrid.x0 - whole.lotGrid.x0) % 160), 0, id + ' lattice x');
    assert.equal(Math.abs((c.lotGrid.z0 - whole.lotGrid.z0) % 160), 0, id + ' lattice z');
    let n = 0, off = 0;
    for (let x = k.x0 + M; x < k.x1 - M; x += 23.3) {
      for (let z = k.z0 + M; z < k.z1 - M; z += 23.3) {
        if (!inner(x, z)) continue;
        n++;
        if (c.lotTypeAt(x, z) !== whole.lotTypeAt(x, z) || c.inBuilding(x, z) !== whole.inBuilding(x, z)) off++;
      }
    }
    // (2026-12-27: 18 % measured on the slice: the lots there have the type of their real ground.)
    assert.ok(off / n < (id === SLICE ? 0.19 : 0.005), `${id}: lot or building differs at ${off} of ${n} points`);
  }
});
