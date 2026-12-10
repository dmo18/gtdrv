// Beach umbrellas, lounge chairs and coolers on the open sand knock flying
// when a car hits them (0.38.2, owner 2026-12-10: "I drove along the beach
// and was able to actually drive into and through all the umbrellas.
// Instead of hitting them and then flying off, they just went right through
// my car."). A walker still passes them (the owner's beach rule of 2026-12-04).
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { beachLife, BK } from '../src/world/beachlife.js';
import { BEACH_SMASH } from '../src/world/propsolid.js';
import { createWalker, stepWalker } from '../src/entities/onfoot.js';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';
import { createCollisionWorld, fillCollision } from '../src/world/collision.js';

const city = regionCity('south-beach');
const col = createCollisionWorld();
fillCollision(city, col);
const items = beachLife(city);

test('every umbrella, lounge chair and cooler on the sand has a smashable shape', () => {
  let n = 0;
  for (const it of items) {
    if (!BEACH_SMASH[it.k]) continue;
    n++;
    if (n % 25) continue; // a sample
    const hit = col.resolveCircle(it.x, it.z, 0.2);
    assert.ok(hit.hit && hit.brk && hit.brk.ptype === BEACH_SMASH[it.k], `${BEACH_SMASH[it.k]} at ${it.x.toFixed(1)}, ${it.z.toFixed(1)}`);
    assert.equal(hit.brk.brk.breakSpeed, 0);
  }
  assert.ok(n > 500, `${n} beach props`);
});

test('a car driving into a beach umbrella knocks it flying and keeps going; a walker passes it', () => {
  const um = items.find((it) => it.k === BK.umbrella && col.resolveCircle(it.x - 12, it.z, 1.2).hit === false);
  assert.ok(um, 'an umbrella with clear sand west of it');
  const world = { collision: col, city, time: 0 };
  const v = createVehicle('sedan', um.x - 12, um.z, 0);
  v.vx = 13; v.speed = 13; // about 30 mph, east into the umbrella
  const seq0 = col.breakSeq;
  let minSpeed = 99;
  for (let k = 0; k < 90; k++) {
    stepVehicle(v, { throttle: 0.3 }, 1 / 60, world);
    minSpeed = Math.min(minSpeed, Math.hypot(v.vx, v.vz));
  }
  assert.ok(col.breakSeq > seq0, 'it broke');
  const rec = col.breaks.find((b) => b.seq > seq0 && b.type === 'umbrella');
  assert.ok(rec && rec.h > 2, `the umbrella's break record (${col.breaks.filter((b) => b.seq > seq0).map((b) => b.type).join(', ')})`);
  assert.ok(rec.speed > 8, `it flew off at ${rec.speed.toFixed(1)} m/s`);
  assert.ok(minSpeed > 11, `the car barely slowed (${minSpeed.toFixed(1)} m/s)`);
  assert.ok(v.x > um.x + 5, 'the car drove on');
  // A walker through a lounge chair: no contact.
  const lo = items.find((it) => it.k === BK.lounger);
  const w = createWalker(lo.x - 3, lo.z, 0);
  for (let k = 0; k < 200; k++) stepWalker(w, { moveX: 0, moveY: 1 }, 1 / 60, { collision: col, city: null, crafts: [] }, 0);
  assert.ok(w.x > lo.x + 1, `the walker walked through (${(w.x - lo.x).toFixed(1)} m past)`);
});
