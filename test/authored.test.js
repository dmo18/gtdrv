// Blender-built car models (render/authored.js, scripts/blender/*.py,
// scripts/pack-model.mjs): decode to the attributes the shared car
// materials read, fit the spec's size, and take over the hero level.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { VEHICLE_SPECS, createVehicle } from '../src/entities/vehicle.js';
import { wheelLayout } from '../src/render/carbody.js';
import { withTire } from '../src/render/carentry.js';
import { loadAuthored, authoredParts, hasAuthored, HEAD_U, TAIL_U } from '../src/render/authored.js';
import { createVehicleMesh, updateVehicleMesh, setHeroDetail, heroEntry } from '../src/render/vehiclemesh.js';
import { packParts } from '../scripts/pack-model.mjs';

const box = (g) => new THREE.Box3().setFromBufferAttribute(g.attributes.position);

test('pack and decode: a triangle survives quantization', async () => {
  const { decodeModel } = await import('../src/render/authored.js');
  const part = { position: [0, 0, 0, 1, 0, 0, 0, 1, 0], normal: [0, 0, 1, 0, 0, 1, 0, 0, 1], color: [1, 1, 1, 0.25, 0.25, 0.25, 0, 0, 0], cls: [0, 0, 2] };
  const { head, bytes } = packParts({ body: part });
  const g = decodeModel(head, Buffer.from(bytes).toString('base64')).body;
  assert.equal(g.index.count, 3);
  const p = g.attributes.position.array;
  assert.ok(Math.abs(p[3] - 1) < 1e-3 && Math.abs(p[7] - 1) < 1e-3);
  assert.ok(Math.abs(g.attributes.color.array[3] - 0.25) < 0.01);
  assert.equal(g.attributes.aCls.array[2], 2);
  for (const k of ['position', 'normal', 'color', 'aCls', 'uv']) assert.ok(g.attributes[k], k);
});

test('Kestrel model: fits the sports spec, wheels match the layout, lamps on the atlas cells', async () => {
  assert.ok(hasAuthored('sports'));
  await loadAuthored('sports');
  const m = authoredParts('sports');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.sports, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.05 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01 && Math.abs(w.max.x - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const uv = m.lamps.attributes.uv, p = m.lamps.attributes.position;
  for (let i = 0; i < uv.count; i++) assert.ok(Math.abs(uv.getX(i) - (p.getX(i) > 0 ? HEAD_U : TAIL_U)) < 1e-6);
  assert.equal(m.lamps.morphAttributes.position.length, 2);
  // Budget: one car on screen at this level.
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('hero level takes the Blender model once it is loaded, glass keeps the contact shadow', async () => {
  await loadAuthored('sports');
  const spec = VEHICLE_SPECS.sports;
  const mesh = createVehicleMesh(spec, spec.colors[0]);
  const ud = mesh.userData;
  const v = createVehicle('sports', 0, 0, 0);
  v.driver = 'player';
  setHeroDetail(true);
  updateVehicleMesh(mesh, v, 1, 0);
  const m = authoredParts('sports'), h = heroEntry(spec);
  assert.ok(h.authored);
  assert.equal(ud.body.geometry, m.body);
  // The model wheel, wearing the made tire; its brake caliper is drawn apart so it stands still (calipersplit.js):
  // the same vertices, and wheel plus caliper hold every triangle of the model once.
  const mw = withTire(m.wheel), gw = ud.wheelLevels[0].geometry;
  assert.equal(gw.attributes.position, mw.attributes.position, 'the model wheel, wearing the made tire');
  assert.ok(ud.caliper && ud.hasCaliper, 'the sports car has a caliper');
  assert.ok(ud.caliper.geometry.index.count > 0 && gw.index.count + ud.caliper.geometry.index.count === mw.index.count);
  // The wheel has turned; the caliper has not.
  v.wheelSpin = 1.2;
  v.speed = 3;
  for (let i = 0; i < 30; i++) updateVehicleMesh(mesh, v, 1, i / 60);
  const wm = ud.wheelMatrix.array, cm = ud.caliper.instanceMatrix.array;
  assert.ok(Math.abs(wm[1]) > 0.05, 'the wheel is drawn turned');
  assert.equal(cm[1], 0);
  assert.equal(cm[5], 1);
  assert.deepEqual([cm[12], cm[13], cm[14]], [wm[12], wm[13], wm[14]], 'at the wheel');
  v.wheelSpin = 0;
  v.speed = 0;
  assert.equal(ud.lampLevels[0].geometry, m.lamps);
  const K = ud.glassLevels[0].geometry.attributes.aCls;
  let shadow = 0;
  for (let i = 0; i < K.count; i++) if (K.getX(i) > 8.5) shadow++;
  assert.ok(shadow > 0, 'contact shadow vertices kept');
  v.driver = null;
  updateVehicleMesh(mesh, v, 1, 0);
  assert.notEqual(ud.body.geometry, m.body);
  setHeroDetail(false);
});

test('Brigham model (the start sedan): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('sedan'));
  await loadAuthored('sedan');
  const m = authoredParts('sedan');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.sedan, b = box(m.body);
  // (the width takes in the mirrors)
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Tallgrass model (the luxury SUV): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('suv'));
  await loadAuthored('suv');
  const m = authoredParts('suv');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.suv, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.12 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Bulwark model (the SWAT armored truck): fits its spec, drawn for the SWAT unit on every tier', async () => {
  const { SWAT_SPEC } = await import('../src/systems/police.js');
  // the chassis id (handling, saves) stays the SUV's; the body is its own
  assert.equal(SWAT_SPEC.id, 'suv');
  assert.equal(SWAT_SPEC.model, 'swat');
  assert.ok(hasAuthored('swat'));
  await loadAuthored('swat');
  await loadAuthored('suv');
  const m = authoredParts('swat');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = SWAT_SPEC, b = box(m.body);
  assert.ok(s.length > VEHICLE_SPECS.suv.length && s.height > VEHICLE_SPECS.suv.height, 'bigger than the SUV');
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.15, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.35 && // (mirrors on stalks stand outside)
     b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.08, `height ${b.max.y}`);
  const { wr, tw, az } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01 && Math.abs(w.max.x - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  assert.ok(Math.abs(az - 0.995) < 0.01, `wheel track ${az}`);
  // phone budget: it is drawn on Low too
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 16000);
  const mesh = createVehicleMesh(SWAT_SPEC, SWAT_SPEC.colors[0]);
  const v = createVehicle('suv', 0, 0, 0);
  v.spec = SWAT_SPEC;
  for (const on of [true, false]) {
    setHeroDetail(on);
    updateVehicleMesh(mesh, v, 1, 0);
    assert.equal(mesh.userData.body.geometry, m.body, on ? 'Normal and High' : 'Low');
    assert.equal(mesh.userData.wheelLevels[0].geometry, withTire(m.wheel));
  }
  setHeroDetail(true);
  assert.notEqual(m.body, authoredParts('suv').body);
// a plain Tallgrass in traffic keeps the traffic model
  const plain = createVehicleMesh(VEHICLE_SPECS.suv, VEHICLE_SPECS.suv.colors[0]);
  updateVehicleMesh(plain, createVehicle('suv', 0, 0, 0), 1, 0);
  assert.notEqual(plain.userData.body.geometry, m.body);
  setHeroDetail(false);
});

test('Redtail model (the muscle coupe): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('muscle'));
  await loadAuthored('muscle');
  const m = authoredParts('muscle');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.muscle, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Ghostwake model (the secret 80s wedge): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('ghostwake'));
  await loadAuthored('ghostwake');
  const m = authoredParts('ghostwake');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.ghostwake, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Marlow model (the modern compact): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('compact'));
  await loadAuthored('compact');
  const m = authoredParts('compact');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.compact, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Sunchaser model (the reward grand tourer): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('sunchaser'));
  await loadAuthored('sunchaser');
  const m = authoredParts('sunchaser');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.sunchaser, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Fieldhand model (the pickup): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('pickup'));
  await loadAuthored('pickup');
  const m = authoredParts('pickup');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.pickup, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Tidewinder model (the reward pickup): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('tidewinder'));
  await loadAuthored('tidewinder');
  const m = authoredParts('tidewinder');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.tidewinder, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('on High the nearest traffic cars (heroNear, set by graphics.js) draw the Blender model; the rest keep the traffic model', async () => {
  await loadAuthored('compact');
  const m = authoredParts('compact');
  const near = createVehicleMesh(VEHICLE_SPECS.compact, VEHICLE_SPECS.compact.colors[0]);
  const other = createVehicleMesh(VEHICLE_SPECS.compact, VEHICLE_SPECS.compact.colors[0]);
  setHeroDetail(true);
  near.userData.heroNear = true;
  updateVehicleMesh(near, createVehicle('compact', 0, 0, 0), 1, 0);
  updateVehicleMesh(other, createVehicle('compact', 5, 0, 0), 1, 0);
  assert.equal(near.userData.body.geometry, m.body);
  assert.notEqual(other.userData.body.geometry, m.body);
  // leaving the near set puts the traffic model back
  near.userData.heroNear = false;
  updateVehicleMesh(near, createVehicle('compact', 0, 0, 0), 1, 0);
  assert.notEqual(near.userData.body.geometry, m.body);
  setHeroDetail(false);
});

test('Cartway model (the cargo van): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('van'));
  await loadAuthored('van');
  const m = authoredParts('van');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.van, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Shoreline model (the open-top cruiser): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('convertible'));
  await loadAuthored('convertible');
  const m = authoredParts('convertible');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.convertible, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Sandpiper model (the crossover): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('crossover'));
  await loadAuthored('crossover');
  const m = authoredParts('crossover');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.crossover, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Avenel model (the midsize sedan): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('midsize'));
  await loadAuthored('midsize');
  const m = authoredParts('midsize');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.midsize, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Homestead model (the minivan): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('minivan'));
  await loadAuthored('minivan');
  const m = authoredParts('minivan');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.minivan, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Ironbark model (the long crew cab): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('crewcab'));
  await loadAuthored('crewcab');
  const m = authoredParts('crewcab');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.crewcab, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Night Heron model (the reward sedan): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('nightheron'));
  await loadAuthored('nightheron');
  const m = authoredParts('nightheron');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.nightheron, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Stockman model (the box truck): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('truck'));
  await loadAuthored('truck');
  const m = authoredParts('truck');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.truck, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Crosstown model (the city bus): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('citybus'));
  await loadAuthored('citybus');
  const m = authoredParts('citybus');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.citybus, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Larkfield model (the school bus): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('schoolbus'));
  await loadAuthored('schoolbus');
  const m = authoredParts('schoolbus');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.schoolbus, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Plainsman model (the semi tractor): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('semi'));
  await loadAuthored('semi');
  const m = authoredParts('semi');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.semi, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Brigham Patrol model (the police car): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('police'));
  await loadAuthored('police');
  const m = authoredParts('police');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.police, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(Math.abs(b.max.y - s.height) < 0.06, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Brigham Cab model (the taxi, its roof sign above the spec height): fits the spec and its wheel layout', async () => {
  assert.ok(hasAuthored('taxi'));
  await loadAuthored('taxi');
  const m = authoredParts('taxi');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const s = VEHICLE_SPECS.taxi, b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.12, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.1 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`);
  assert.ok(b.max.y > s.height + 0.15 && b.max.y < s.height + 0.3, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 42000);
});

test('Brandwell model (the fire engine): fits the spec, drawn in place of the service body on every tier', async () => {
  const { SERVICE_SPECS } = await import('../src/entities/servicevehicles.js');
  const { fitServiceMesh } = await import('../src/render/servicebody.js');
  const s = SERVICE_SPECS.firetruck;
  assert.ok(hasAuthored('firetruck'));
  await loadAuthored('firetruck');
  const m = authoredParts('firetruck');
  assert.ok(m && m.body && m.glass && m.lamps && m.wheel);
  const b = box(m.body);
  assert.ok(Math.abs(b.max.x - b.min.x - s.length) < 0.15, `length ${b.max.x - b.min.x}`);
  assert.ok(b.max.z - b.min.z <= s.width + 0.65 && b.max.z - b.min.z > s.width - 0.15, `width ${b.max.z - b.min.z}`); // (west-coast mirrors stand outside)
  assert.ok(Math.abs(b.max.y - s.height) < 0.1, `height ${b.max.y}`);
  const { wr, tw } = wheelLayout(s), w = box(m.wheel);
  assert.ok(Math.abs(w.max.y - wr) < 0.01 && Math.abs(w.max.x - wr) < 0.01, `wheel radius ${w.max.y}`);
  assert.ok(w.max.z - w.min.z <= tw + 0.01, `wheel width ${w.max.z - w.min.z}`);
  const tris = (g) => g.index.count / 3;
  assert.ok(tris(m.body) + tris(m.glass) + tris(m.lamps) + 4 * tris(m.wheel) < 16000);
  const mesh = fitServiceMesh(createVehicleMesh(s, s.colors[0]), s);
  const fitted = mesh.userData.body.geometry;
  const v = createVehicle('sedan', 0, 0, 0);
  v.spec = s;
  setHeroDetail(false);
  updateVehicleMesh(mesh, v, 1, 0);
  assert.equal(mesh.userData.body.geometry, m.body, 'drawn on Low too');
  assert.equal(mesh.userData.svcNear.body, fitted);
  setHeroDetail(true);
});

test('real doors: door parts pack, decode and join onto the end of the body and the glass', async () => {
  const { decodeModel, joinDoors } = await import('../src/render/authored.js');
  // A body of two triangles, a pane of one, and a driver's door of one triangle with a pane of one.
  const tri = (x, z, cls) => ({ position: [x, 0, z, x + 1, 0, z, x, 1, z], normal: [0, 0, -1, 0, 0, -1, 0, 0, -1], color: [1, 1, 1, 1, 1, 1, 1, 1, 1], cls: [cls, cls, cls] });
  const two = (a, b) => ({ position: a.position.concat(b.position), normal: a.normal.concat(b.normal), color: a.color.concat(b.color), cls: a.cls.concat(b.cls) });
  const model = { body: two(tri(-2, 0.5, 0), tri(1, 0.5, 2)), glass: tri(0, 0.4, 4), doorL: tri(-0.4, -0.9, 0), doorGlassL: tri(-0.4, -0.85, 4), doors: { L: [0.88, -0.93] } };
  const { head, bytes } = packParts(model);
  assert.deepEqual(head.doors, { L: [0.88, -0.93] });
  const data = Buffer.from(bytes).toString('base64');
  const parts = joinDoors(decodeModel(head, data), head);
  assert.deepEqual(Object.keys(parts).sort(), ['body', 'glass'], 'the door parts are gone: the game sees the usual parts');
  const doors = parts.body.userData.doors;
  assert.equal(doors.length, 1);
  const d = doors[0];
  assert.equal(d.side, -1);
  assert.deepEqual([d.start, d.count, d.glassStart, d.glassCount], [6, 3, 3, 3], 'the door is the last range of each index');
  assert.ok(Math.abs(d.hx - 0.88) < 1e-6 && Math.abs(d.hz + 0.93) < 1e-6);
  // The body's own triangles are first and unchanged; the door's corners are the door's.
  const P = parts.body.attributes.position, I = parts.body.index.array;
  assert.equal(parts.body.index.count, 9);
  for (let i = 0; i < 6; i++) assert.ok(Math.abs(P.getZ(I[i]) - 0.5) < 1e-3, 'body first');
  for (let i = d.start; i < d.start + d.count; i++) assert.ok(Math.abs(P.getZ(I[i]) + 0.9) < 1e-3, 'then the door');
  for (const k of ['position', 'normal', 'color', 'aCls', 'uv']) assert.equal(parts.body.attributes[k].count, P.count, k);
  const GP = parts.glass.attributes.position, GI = parts.glass.index.array;
  for (let i = d.glassStart; i < d.glassStart + d.glassCount; i++) assert.ok(Math.abs(GP.getZ(GI[i]) + 0.85) < 1e-3, 'the pane of the door');
});

test('real doors: a model without door parts is untouched; only the cars D approved carry doors', async () => {
  const { decodeModel, joinDoors } = await import('../src/render/authored.js');
  const part = { position: [0, 0, 0, 1, 0, 0, 0, 1, 0], normal: [0, 0, 1, 0, 0, 1, 0, 0, 1], color: [1, 1, 1, 1, 1, 1, 1, 1, 1], cls: [0, 0, 0] };
  const { head, bytes } = packParts({ body: part });
  assert.equal(head.doors, undefined);
  const parts = joinDoors(decodeModel(head, Buffer.from(bytes).toString('base64')), head);
  assert.equal(parts.body.index.count, 3);
  assert.equal(parts.body.userData.doors, undefined);
  // A production model gets doors only with D's approval of its before and after (promotion rule).
  // The Kestrel: D 2026-12-31 19:40 UTC ("Approve this door"). Add a car here only with D's yes.
  const APPROVED = { sports: true, muscle: false, compact: false };
  for (const id in APPROVED) {
    await loadAuthored(id);
    const doors = authoredParts(id).body.userData.doors;
    assert.equal(!!doors, APPROVED[id], `${id}: doors ${APPROVED[id] ? 'expected' : 'not approved'}`);
    if (!doors) continue;
    const body = authoredParts(id).body, glass = authoredParts(id).glass;
    assert.deepEqual(doors.map((d) => d.side), [-1, 1]);
    // The doors are the end of the body's index (one draw when shut), the hinge lines mirror each other.
    assert.equal(doors[0].start + doors[0].count, doors[1].start);
    assert.equal(doors[1].start + doors[1].count, body.index.count);
    assert.ok(doors[0].hz < -0.5 && Math.abs(doors[0].hz + doors[1].hz) < 1e-3 && doors[0].hx === doors[1].hx);
    assert.ok(doors[0].glassCount > 0 && doors[0].glassStart + doors[0].glassCount <= glass.index.count, 'the pane goes with the door');
  }
});
