// The owner's 0.18.0 wedge report (South Beach, Ocean Drive near 7th
// Street, map x 4857, z 390): the flight recorder showed about 40
// 'collision' events in 3.5 s and then a car at 0 mph. What stood there:
// four palms and the curb lane's parked cars (an SUV 2.4 m off the spot).
// A car held against a parked car or a palm touched it on every step and
// sat there grinding. Now: one collision event per contact episode
// (core/contact.js, game.js, the recorder), and the player's car pressed
// slowly against the same thing is pushed out (entities/vehicle.js
// unstick). In the game: scripts/seen/wedge.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { staticTouch, pairTouch, inContact, CONTACT_GAP, CONTACT_HARDER } from '../src/core/contact.js';
import { createFlightRecorder, summarize, TAG } from '../src/core/flightrec.js';
import { createCollisionWorld, addLotSolids } from '../src/world/collision.js';
import { propShapes } from '../src/world/propsolid.js';
import { createVehicle, stepVehicle, collideVehicles, GRIND_T } from '../src/entities/vehicle.js';
import { buildWorld, penetration } from '../scripts/collision-sweep.mjs';
import { regionCity } from './regionfixture.js';

const DT = 1 / 60;
const flatCity = { nodes: [], edges: [], shoreDist: () => 500 };
// The player's input (core/input.js marks it steerShape).
const gas = (throttle = 1, steer = 0) => ({ steer, throttle, brake: 0, handbrake: false, steerShape: true });

test('contact episodes: one event per touch, again only after a gap or for a much harder hit', () => {
  const c = {};
  let sent = 0, t = 0;
  // 3.5 s pressed against something, touching on every other step.
  for (let i = 0; i < 210; i++, t += DT) if (i % 2 === 0 && staticTouch(c, t, 0.4)) sent++;
  assert.equal(sent, 1, 'one episode');
  assert.ok(inContact(c, t));
  // A real crash while scraping is its own event.
  assert.equal(staticTouch(c, t, 0.4 + CONTACT_HARDER + 0.5), true);
  assert.equal(staticTouch(c, t + DT, 2), false);
  // After a gap a new touch is a new episode.
  t += DT + CONTACT_GAP + 0.01;
  assert.equal(inContact(c, t), false);
  assert.equal(staticTouch(c, t, 0.2), true);
  // A pair: a car between two parked cars touching one, then the other.
  const a = {}, b = {}, d = {};
  sent = 0;
  for (let i = 0; i < 210; i++) if (pairTouch(a, i % 2 ? b : d, i * DT, 0.2)) sent++;
  assert.equal(sent, 2, 'one for each parked car it met');
});

test('flight recorder: a touch flickering on and off for 3.5 s is one collision event, two touches 1 s apart are two', () => {
  const rec = createFlightRecorder({ seconds: 20, capacity: 2400 });
  const frame = (hit) => {
    const f = rec.next;
    f.ms = 1000 / 60; f.moved = 1 / 60; f.steps = 1; f.speed = 0;
    if (hit) rec.tag(TAG.collision);
    rec.commit();
  };
  for (let i = 0; i < 60; i++) frame(false);
  // As the report: contact on some steps, none on others, for 3.5 s.
  for (let i = 0; i < 210; i++) frame(i % 5 !== 0 && i % 7 !== 3);
  for (let i = 0; i < 60; i++) frame(false);
  frame(true);
  for (let i = 0; i < 30; i++) frame(false);
  const s = summarize(rec);
  const hits = s.events.filter((e) => e.tags & TAG.collision).length;
  assert.equal(hits, 2, `${hits} collision events`);
});

// A sedan driven by the player's input into a shape at the origin, the gas
// held for `secs` s. Returns the longest stretch (s) it sat under 0.3 m/s
// touching the shape, the deepest it got in, and the unsticks.
function pressInto(col, hd, secs, steer = 0, mph = 6) {
  const c = Math.cos(hd), s = Math.sin(hd);
  const v = createVehicle('sedan', -c * 6, -s * 6, hd);
  v.vx = c * mph / 2.237;
  v.vz = s * mph / 2.237;
  const world = { collision: col, city: flatCity, time: 0 };
  let run = 0, most = 0;
  for (let i = 0; i < secs * 60; i++) {
    stepVehicle(v, gas(1, steer), DT, world);
    const near = Math.hypot(v.x, v.z) < v.spec.length / 2 + 0.6;
    if (near && Math.hypot(v.vx, v.vz) < 0.3) { run++; if (run > most) most = run; } else run = 0;
  }
  return { stuck: most / 60, unsticks: v.unsticks, v };
}

test('a car with the gas held against a palm, a wall or a post is pushed out, never sits grinding (it sat 4.8 s)', () => {
  const shapes = {
    palm: (col) => col.addCircle(0, 0, 0.3, 8, 'tree'),
    wall: (col) => col.addBox(-0.3, -6, 0.3, 6, 3, 'wall'),
    post: (col) => col.addCircle(0, 0, 0.2, 0.9, 'bollard'),
  };
  for (const [name, add] of Object.entries(shapes)) {
    for (const [hd, steer] of [[0, 0], [0.3, 0.5], [-0.4, -0.6], [Math.PI / 2, 0]]) {
      const col = createCollisionWorld();
      add(col);
      const r = pressInto(col, hd, 5, steer);
      assert.ok(r.stuck <= GRIND_T + 0.3, `${name} heading ${hd}: stuck ${r.stuck.toFixed(2)} s`);
      // Never inside it.
      const s = col.boxes.length ? col.boxes[0] : col.circles[0];
      const ch = Math.cos(r.v.heading), sh = Math.sin(r.v.heading), rad = r.v.spec.width / 2, half = r.v.spec.length / 2 - rad;
      for (const k of [-1, 0, 1]) assert.ok(penetration(s, r.v.x + ch * half * k, r.v.z + sh * half * k, rad) < 0.05, `${name}: inside`);
    }
  }
  // Rolling against a wall with no gas is left alone.
  const col = createCollisionWorld();
  shapes.wall(col);
  const v = createVehicle('sedan', -1.4 - 0.3, 0, 0);
  const world = { collision: col, city: flatCity, time: 0 };
  for (let i = 0; i < 120; i++) stepVehicle(v, gas(0), DT, world);
  assert.equal(v.unsticks, 0);
});

test('a car pressed between two parked cars with the gas held gets out, and the crash event comes once per episode', () => {
  // The report's spot: two parked cars 6.4 m apart along the lane (an SUV
  // and a sports car, as there), the player's car turning in at them from
  // the travel lane with the wheel held over.
  const col = createCollisionWorld();
  const world = { collision: col, city: flatCity, time: 0 };
  const suv = createVehicle('suv', 0, 0, Math.PI / 2), sports = createVehicle('sports', 0, 6.4, Math.PI / 2);
  const hd = Math.PI - 0.6;
  const p = createVehicle('sedan', 1.5 - Math.cos(hd) * 7, 3.2 - Math.sin(hd) * 7, hd);
  // The game loop's order (game.js): each car's step, then the pairs.
  let sent = 0, perStep = 0, run = 0, most = 0, t = 0;
  for (let i = 0; i < 300; i++, t += DT) {
    stepVehicle(p, gas(1, 0.3), DT, world);
    stepVehicle(suv, null, DT, world);
    stepVehicle(sports, null, DT, world);
    let any = false;
    for (const o of [suv, sports]) {
      if (collideVehicles(p, o)) {
        perStep++;
        any = true;
        if (pairTouch(p, o, t, Math.max(p.impact, o.impact))) sent++;
      }
    }
    if (any && Math.hypot(p.vx, p.vz) < 0.3) { run++; if (run > most) most = run; } else if (!any) run = 0;
  }
  assert.ok(perStep > 20, `the car did press on them (${perStep} steps)`);
  assert.ok(sent <= 4, `${sent} crash events for ${perStep} touching steps`);
  assert.ok(most / 60 <= GRIND_T + 0.3, `stuck ${(most / 60).toFixed(2)} s`);
});

test('South Beach, Ocean Drive near 7th (x 4857, z 390): the hard solids within 12 m are palms and Art Deco lamps; a car held into one is pushed out', () => {
  const X = 4857, Z = 390, R = 12;
  const W = buildWorld('south-beach', regionCity('south-beach'));
  const col = W.collision;
  const found = [];
  const seen = new Set();
  const take = (s) => {
    if (seen.has(s) || s.off) return;
    seen.add(s);
    if (penetration(s, X, Z, R) > 0) found.push(s.ptype || s.tag);
  };
  for (const s of col.boxes) take(s);
  for (const s of col.circles) take(s);
  for (const s of col.segments) take(s);
  for (const name of ['props', 'edges', 'landmarks']) {
    const L = col.layerNamed(name);
    if (!L) continue;
    for (let i = Math.floor((X - R) / 32); i <= Math.floor((X + R) / 32); i++) for (let j = Math.floor((Z - R) / 32); j <= Math.floor((Z + R) / 32); j++) for (const s of L.cell(i, j)) take(s);
  }
  if (col.lotLayer) for (let i = Math.floor((X - R) / 32); i <= Math.floor((X + R) / 32); i++) for (let j = Math.floor((Z - R) / 32); j <= Math.floor((Z + R) / 32); j++) for (const s of col.lotLayer.cell(i, j)) take(s);
  // Since the street kit (world/sbkit.js, 2026-12-07) Ocean Drive's Art
  // Deco lamps stand on every second palm place and a bench or a bin
  // between palms: the hard solids by the spot are palms and the kit's
  // lamps (nothing else), the rest is light furniture that gives way.
  // (2026-12-27: the trees are the real street's, from the laser scan, world/realtrees.js.)
  const LIGHT = new Set(['bench', 'bin']);
  const hard = found.filter((t) => !LIGHT.has(t));
  assert.ok((found.includes('palmtree') || found.includes('streettree')) && hard.every((t) => t === 'palmtree' || t === 'streettree' || t === 'lamp' || t === 'wall'), `solids near the spot: ${found.join(', ')}`);
  const lamps = W.city.props.filter((p) => p.type === 'lamp' && Math.hypot(p.x - X, p.z - Z) < R + 1);
  assert.ok(lamps.length >= 1 && lamps.every((p) => p.style === 'deco' && p.kit === 'oceandrive'), 'the lamps by the spot are Ocean Drive\'s Art Deco posts');
  // The palm the car is pressed into below still stands.
  const PALM = W.city.furniture.filter((f) => f.type === 'palmtree' && f.h > 0).reduce((a, f) => (Math.hypot(f.x - 4867.1, f.z - 403.2) < Math.hypot(a.x - 4867.1, a.z - 403.2) ? f : a));
  assert.ok(Math.hypot(PALM.x - 4867.1, PALM.z - 403.2) < 3, `the palm at (4867.1, 403.2): ${PALM.x}, ${PALM.z}`);
  // Two curb spaces of Ocean Drive's parking lane are by the spot (the parked cars).
  const spots = W.city.parkingSpots.filter((s) => Math.hypot(s.x - X, s.z - Z) < 8);
  assert.ok(spots.length >= 1, 'curb spaces by the spot');
  // Along the street into that palm, the gas held.
  const v = createVehicle('sedan', PALM.x - 12 * Math.cos(1.12), PALM.z - 12 * Math.sin(1.12), 1.12);
  let run = 0, most = 0;
  for (let i = 0; i < 300; i++) {
    stepVehicle(v, gas(1), DT, W.world);
    if (Math.hypot(v.vx, v.vz) < 0.3 && Math.hypot(v.x - PALM.x, v.z - PALM.z) < 3.2) { run++; if (run > most) most = run; } else run = 0;
  }
  assert.ok(most / 60 <= GRIND_T + 0.3, `stuck at the palm ${(most / 60).toFixed(2)} s`);
  assert.ok(v.unsticks >= 1, 'pushed out');
});

test('a light prop (fence, gate, pallet, rack, bench, bin, sign, mailbox, bike rack) gives way to a car pulling away from rest against it; a palm and a wall do not', () => {
  const half = createVehicle('sedan', 0, 0, 0).spec.length / 2;
  const light = {
    fence: { kind: 'fence', l: 6, w: 0.12, h: 1.5 }, gate: { kind: 'gate', l: 6, w: 0.15, h: 1.6 }, pallet: { kind: 'pallet', l: 1.2, w: 1.2, h: 1 }, rack: { kind: 'rack', l: 2, w: 0.6, h: 1 },
    bench: 'bench', bin: 'bin', streetsign: 'streetsign', mailbox: 'mailbox', bikes: 'bikes',
  };
  for (const [name, f] of Object.entries(light)) {
    const col = createCollisionWorld();
    if (typeof f === 'string') {
      const list = [];
      propShapes(f, 0, 0, Math.PI / 2 + 0.3, 0, list);
      col.addLayer({ name: 'one', cell: () => list });
    } else addLotSolids(col, [{ ...f, x: 0, z: 0, heading: Math.PI / 2, r: 0, solid: true, v: 0 }], 1, []);
    // The car's nose just short of it, standing still, then the gas.
    const v = createVehicle('sedan', -half - 0.4, 0, 0);
    const world = { collision: col, city: flatCity, time: 0 };
    for (let i = 0; i < 90; i++) stepVehicle(v, gas(1), DT, world);
    assert.ok(col.breakSeq >= 1, `${name}: knocked over`);
    assert.ok(v.x > 1, `${name}: the car went on (${v.x.toFixed(2)})`);
  }
  for (const add of [(c) => c.addCircle(0, 0, 0.3, 8, 'tree'), (c) => c.addBox(-0.3, -6, 0.3, 6, 3, 'wall')]) {
    const col = createCollisionWorld();
    add(col);
    const v = createVehicle('sedan', -half - 0.4, 0, 0);
    for (let i = 0; i < 90; i++) stepVehicle(v, gas(1), DT, { collision: col, city: flatCity, time: 0 });
    assert.ok(v.x < -1, 'still stopped by it');
  }
});
