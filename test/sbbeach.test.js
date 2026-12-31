// South Beach beach strip (docs/DESIGN_SB.md "Beach strip", world/sbbeach.js):
// open sand and lawn laid out by rule. No bush, hedge, fence or umbrella
// blocks a walker or a car anywhere on the map; in the strip the trees
// stand in rows, and straight lines from the sidewalk to the water are free.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { COVER, coverAt } from '../src/world/cover.js';
import { dressLot } from '../src/world/lots.js';
import { eachStreetProp, PROP_SOLIDS, SOFT_FENCE, SOFT_H, SOFT_Y, curbSolid } from '../src/world/propsolid.js';
import { createWalker, stepWalker } from '../src/entities/onfoot.js';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';
import { createCollisionWorld, fillCollision, addLotSolids } from '../src/world/collision.js';
import { stripCensus, inStripBox, LAWN, PROM_BAND, TOWER_BACK, LUMMUS_Z0, LUMMUS_Z1 } from '../src/world/sbbeach.js';

const city = regionCity('south-beach');
const S = city.beachStrip;
const crop = city.crop;
const lots = city.lots.filter((l) => l && (l.type === 'park' || l.type === 'beach') && S.d((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2) >= 0);
const featsOf = (lot) => dressLot(city, lot, []);

test('the strip: east of Ocean Drive, lawn then promenade then sand, down to the water', () => {
  assert.ok(S, 'South Beach has a beach strip');
  // A rule of the place, not of the map id: a build that holds the strip
  // lays out the same one; a build without Ocean Drive has none.
  const MB = regionCity('miami-beach').beachStrip;
  assert.ok(MB, 'the Beach region holds the same strip');
  for (let z = LUMMUS_Z0; z <= LUMMUS_Z1; z += 90) {
    assert.equal(MB.refX(z), S.refX(z), `line at z ${z}`);
    assert.equal(MB.lawn(z), S.lawn(z), `lawn at z ${z}`);
  }
  assert.ok(!regionCity('miami-downtown').beachStrip, 'no strip downtown');
  for (let z = LUMMUS_Z0 + 110; z < LUMMUS_Z1 - 110; z += 50) {
    const rx = S.refX(z);
    assert.equal(S.lawn(z), LAWN, `lawn at z ${z}`);
    assert.ok(S.shoreX(z) - rx > 150, `strip ${Math.round(S.shoreX(z) - rx)} m wide at z ${z}`);
    assert.equal(S.zone(rx - 3, z), 0);
    assert.equal(S.zone(rx + 10, z), 3);
    assert.equal(S.zone(rx + LAWN + PROM_BAND + 5, z), 1);
    assert.equal(city.lotTypeAt(rx + 20, z) === 'park' || city.lotTypeAt(rx + 20, z) === 'verge' || city.lotTypeAt(rx + 20, z) === '', true, `lawn at ${z}: ${city.lotTypeAt(rx + 20, z)}`);
    const sand = city.lotTypeAt(rx + LAWN + 60, z);
    assert.ok(sand === 'beach' || sand === 'verge', `sand at ${z}: ${sand}`);
    // Ocean Drive's own road is west of the line.
    assert.ok(!city.onRoad(rx + 2, z), `road east of the line at ${z}`);
  }
  assert.ok(lots.length > 60, `${lots.length} strip lots`);
});

test('numbers: blocking props in the strip (5,206 before, 2,542 of them trees)', () => {
  const c = stripCensus(city, S, dressLot, eachStreetProp, PROP_SOLIDS);
  console.log(`# beach strip: ${c.blocking} blocking props (${c.trees} trees), ${c.soft} soft, ${c.smash} smashable; ${JSON.stringify(c.byKind)}`);
  assert.ok(c.smash > 100, `smashable umbrellas, lounge chairs and coolers: ${c.smash}`);
  // (2026-12-27: the trees are the real park's, from the laser scan, D: grass, sand, beach and boardwalk
  // match the real place. The ways between them are kept: "scripted walk and drive" below.)
  assert.ok(c.trees <= 1100, `trees ${c.trees}`);
  assert.ok(c.blocking - c.trees <= 240, `blocking ${c.blocking - c.trees} besides the trees`);
  // (One piece of chain link: the mapped building site north of 17th
  // Street stands at the strip's edge, its fence 0.6 m inside the line.)
  assert.ok((c.byKind.fence || 0) <= 1, `${c.byKind.fence} fences`);
  for (const k of Object.keys(c.byKind)) assert.ok(['tree', 'palm', 'lamp', 'bench', 'lifeguard', 'streetsign', 'stopsign', 'signal', 'namesign', 'fence', 'streettree', 'palmtree', 'wall', 'bin', 'bikes', 'bollard', 'shelter'].includes(k), `${k} blocks in the strip`);
});

test('the strip lots hold lamps, benches, towers, umbrellas and lounge chairs, and nothing else; its trees and walk are the real ones', () => {
  const kinds = {};
  let trees = 0;
  for (const lot of lots) {
    for (const f of featsOf(lot)) {
      kinds[f.kind] = (kinds[f.kind] || 0) + 1;
      if (f.kind === 'tree') trees++;
    }
  }
  console.log('# strip features: ' + JSON.stringify(kinds));
  for (const k of Object.keys(kinds)) assert.ok(['lamp', 'bench', 'lifeguard', 'umbrella', 'lounger'].includes(k), k);
  assert.equal(trees, 0, 'no made-up palm rows between the real trees');
  let real = 0, palms = 0;
  for (const f of city.furniture) {
    if (!(f.h > 0) || f.z < LUMMUS_Z0 || f.z > LUMMUS_Z1 || S.d(f.x, f.z) < 0) continue;
    real++;
    if (f.type === 'palmtree') palms++;
  }
  assert.ok(real >= 600 && palms >= 100, `${real} real trees in the park, ${palms} of them palms`);
  // The beach walk: pavers across every line from the street to the sand.
  let walk = 0, all = 0;
  for (let z = LUMMUS_Z0 + 40; z < LUMMUS_Z1 - 40; z += 20) {
    all++;
    for (let d = 5; d < 130; d += 2) if (coverAt(S.refX(z) + d, z) === COVER.pavers) { walk++; break; }
  }
  assert.ok(walk > all * 0.9, `the walk on ${walk} of ${all} lines`);
  assert.ok(kinds.lifeguard >= 8 && kinds.lifeguard <= 14, `${kinds.lifeguard} lifeguard towers`);
  // Sparse: under one umbrella per 25 m of beach.
  assert.ok(kinds.umbrella >= 20 && kinds.umbrella <= (crop.z1 - crop.z0) / 25, `${kinds.umbrella} umbrellas`);
  assert.ok(kinds.lounger >= kinds.umbrella && kinds.lounger <= 2 * kinds.umbrella);
});

test('lifeguard towers stand on the sand, about 22 m from the water, 200 m apart', () => {
  const towers = [];
  for (const lot of lots) for (const f of featsOf(lot)) if (f.kind === 'lifeguard') { towers.push(f); assert.equal(lot.type, 'beach'); }
  towers.sort((a, b) => a.z - b.z);
  for (const t of towers) {
    const m = city.mainShore(t.x, t.z);
    assert.ok(m > TOWER_BACK - 14 && m < TOWER_BACK + 14, `tower ${m.toFixed(0)} m from the water`);
  }
  for (let k = 1; k < towers.length; k++) assert.ok(towers[k].z - towers[k - 1].z >= 199, 'towers 200 m apart or more');
});

test('no soft plant has a collision shape anywhere on South Beach (a planter box has its curb); a yard fence there stops no one', () => {
  const col = createCollisionWorld();
  let soft = 0, fences = 0, made = 0, siteFences = 0;
  const feats = [], shapes = [];
  let sample = null;
  for (const lot of city.lots) {
    if (!lot || lot.type === 'verge' || lot.type === 'airfield') continue;
    // (The fixture builds a margin round the slice: the rule holds in the box.)
    if (!inStripBox((lot.x0 + lot.x1) / 2, (lot.z0 + lot.z1) / 2)) continue;
    dressLot(city, lot, feats);
    // (D 2026-12-31: a bed in its concrete curb, a planter box, is solid as tall as the curb;
    // every other plant stays soft. test/planter-box.test.js.)
    const softOnes = feats.filter((f) => PROP_SOLIDS[f.kind].mode === 'soft');
    const plants = softOnes.filter((f) => !curbSolid(PROP_SOLIDS[f.kind], f)), boxed = softOnes.filter((f) => curbSolid(PROP_SOLIDS[f.kind], f));
    soft += plants.length;
    made += addLotSolids(col, plants, plants.length, []);
    shapes.length = 0;
    assert.equal(addLotSolids(col, boxed, boxed.length, shapes), boxed.length, 'one shape a planter box');
    for (const sh of shapes) assert.ok(sh.h > 0.3 && sh.h <= 0.5, `a planter box's shape is its curb (${sh.h})`);
    for (const f of feats) {
      if (f.kind !== 'fence' && f.kind !== 'gate') continue;
      if (lot.type === 'works' || lot.type === 'site') { siteFences++; continue; }
      fences++;
      assert.equal(f.soft, true, 'a South Beach yard fence is soft');
      shapes.length = 0;
      addLotSolids(col, [f], 1, shapes);
      for (const sh of shapes) {
        assert.ok(sh.h <= SOFT_H && sh.h < SOFT_Y, 'a soft fence is under a walker\'s feet');
        assert.equal(sh.brk, SOFT_FENCE);
      }
      if (!sample && f.l > 4) sample = f;
    }
  }
  assert.ok(soft > 1000, `${soft} soft features on the map`);
  assert.equal(made, 0, 'shapes made for soft plants');
  assert.equal(SOFT_FENCE.breakSpeed, 0);
  console.log(`# South Beach: ${soft} soft lot features (hedges, beds, shrubs, umbrellas, lounge chairs) with no shape; ${fences} yard fences and gates knocked flat at any speed; ${siteFences} chain link pieces round sites still shear at 11 mph`);
  // No rail fence round a green on this map.
  for (const lot of city.lots) {
    if (!lot || (lot.type !== 'park' && lot.type !== 'grass') || !inStripBox((lot.x0 + lot.x1) / 2, (lot.z0 + lot.z1) / 2)) continue;
    assert.ok(!dressLot(city, lot, feats).some((f) => f.kind === 'fence'), 'a fence on a green');
  }
  // One yard fence alone: a walker crosses it; a car at 3 mph goes through and it falls.
  assert.ok(sample, 'a yard fence to try');
  const one = createCollisionWorld();
  addLotSolids(one, [sample], 1, []);
  const nx = -Math.sin(sample.heading), nz = Math.cos(sample.heading);
  const w = createWalker(sample.x - nx * 3, sample.z - nz * 3, 0);
  const wworld = { collision: one, city: null, crafts: [] };
  for (let k = 0; k < 300; k++) stepWalker(w, { moveX: 0, moveY: 1 }, 1 / 60, wworld, Math.atan2(nz, nx));
  assert.ok((w.x - sample.x) * nx + (w.z - sample.z) * nz > 2, 'the walker crossed the fence');
  const v = createVehicle('sedan', sample.x - nx * 8, sample.z - nz * 8, Math.atan2(nz, nx));
  const vworld = { collision: one, city: { nodes: [], edges: [], shoreDist: () => 500 }, time: 0 };
  for (let k = 0; k < 600; k++) stepVehicle(v, { throttle: Math.hypot(v.vx, v.vz) < 1.4 ? 1 : 0 }, 1 / 60, vworld);
  assert.ok((v.x - sample.x) * nx + (v.z - sample.z) * nz > 3, 'the car went through the fence at walking pace');
  assert.ok(one.breakSeq >= 1, 'the fence fell');
});

test('scripted walk and drive: straight lines every 40 m from the Ocean Drive sidewalk to the water, no contact but smashable beach props', () => {
  const col = createCollisionWorld();
  fillCollision(city, col);
  let lines = 0, meters = 0, smashed = 0;
  // Umbrellas, lounge chairs and coolers knock flying at any speed (0.38.2, owner: "I drove
  // along the beach and was able to actually drive into and through all the umbrellas"):
  // knocked over here, they are not a contact. Anything else is.
  const GIVE = new Set(['umbrella', 'lounger', 'cooler']);
  const resolve = (x, z, r) => {
    let hit = col.resolveCircle(x, z, r);
    while (hit.hit && hit.brk && GIVE.has(hit.brk.ptype) && hit.brk.brk.breakSpeed === 0) {
      col.breakShape(hit.brk);
      smashed++;
      hit = col.resolveCircle(x, z, r);
    }
    return hit;
  };
  // Lines half way between two palms of a row (z = 5 mod 10), every 40 m.
  for (let z = Math.ceil((LUMMUS_Z0 + 30) / 40) * 40 + 5; z < LUMMUS_Z1 - 30; z += 40) {
    const xa = S.refX(z) + 1.5, xb = S.shoreX(z) - 2;
    // (A line through a park pavilion is not an open line.)
    if (city.buildings.some((b) => b.z0 < z + 2 && b.z1 > z - 2 && b.x1 > xa && b.x0 < xb)) continue;
    for (const r of [0.35, 1.1]) { // a walker, a car's width
      for (let x = xa; x < xb; x += 0.25) {
        const hit = resolve(x, z, r);
        assert.equal(hit.hit, false, `${r === 0.35 ? 'walker' : 'car'} stopped at x ${x.toFixed(1)}, z ${z} (d ${S.d(x, z).toFixed(1)}, ${city.lotTypeAt(x, z)})`);
      }
    }
    lines++;
    meters += xb - xa;
  }
  assert.ok(lines >= 28, `${lines} lines`);
  // And along the sand, 70 m from the water, the whole length of the park.
  let along = 0;
  for (let z = LUMMUS_Z1 - 30; z > LUMMUS_Z0 + 30; z -= 0.5) {
    assert.equal(resolve(S.shoreX(z) - 70, z, 1.1).hit, false, `car stopped on the sand at z ${z}`);
    along += 0.5;
  }
  console.log(`# beach strip: ${lines} crossings (${Math.round(meters)} m) and ${Math.round(along)} m along the sand, 0 contacts, ${smashed} beach props knocked over`);
});
