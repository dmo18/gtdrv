// Real handling (0.39.0, owner 2026-12-10: "doesn't feel like a real car
// ... feels like a joke"): the player's car on the road model. The bench
// of test/realbench.js (a thumb driver 180 ms late, quantized and noisy)
// drives it through what a car magazine measures; these are the bands of a
// real road car on street tires with stability control, and the guards
// that keep it drivable with a thumb. Every test prints its numbers.
// Before / after table: node scripts/handling-bench.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../src/entities/vehicle.js';
import { bench, formatBench, BENCH_CARS, stepSteer } from './realbench.js';
import { DT, MPH, handbrakeTurn, HB, uTurn, UTURN } from './thumbdriver.js';


const { setHandlingMode, setHandlingPreset, createVehicle, stepVehicle, isRealCar, VEHICLE_SPECS } = V;
function real(fn) {
  setHandlingMode('real');
  setHandlingPreset('standard');
  try { return fn(); } finally { setHandlingMode('arcade'); }
}
let rows = null;
const table = () => rows || (rows = real(() => BENCH_CARS.map((id) => bench(V, id))));

test('Real: the bench table (Arcade first, for the before / after)', () => {
  setHandlingMode('arcade');
  console.log(`# Arcade\n# ${formatBench(BENCH_CARS.map((id) => bench(V, id))).split('\n').join('\n# ')}`);
  console.log(`# Real\n# ${formatBench(table()).split('\n').join('\n# ')}`);
});

test('Real: only the player\'s four-wheel car runs it; traffic, service vehicles and bikes stay Arcade', () => {
  real(() => {
    const player = { steerShape: true };
    assert.equal(isRealCar(VEHICLE_SPECS.sedan, player), true);
    assert.equal(isRealCar(VEHICLE_SPECS.sedan, { steer: 0 }), false);
    assert.equal(isRealCar(VEHICLE_SPECS.sedan, null), false);
    for (const id in VEHICLE_SPECS) {
      const s = VEHICLE_SPECS[id];
      if (s.service || s.body === 'bike') assert.equal(isRealCar(s, player), false, id);
    }
  });
  setHandlingMode('arcade');
  assert.equal(isRealCar(VEHICLE_SPECS.sedan, { steerShape: true }), false);
});

// Owner 2026-12-10 "need to turn on a dime": town speeds grip harder
// (REAL.cityGrip, up to 2.2 g at 30 mph); from 55 mph the road car's 0.9 to 1.55 g.
test('Real: cornering grip of sticky game tires (0.9 to 1.55 g settled on full input at 60 mph, up to 2.2 g in town), not Arcade\'s 2 to 4 g', () => {
  for (const r of table()) {
    assert.ok(r.st30.gEnd > 1.2 && r.st30.gEnd < 2.2, `${r.id} st30: ${r.st30.gEnd.toFixed(2)} g`);
    assert.ok(r.st60.gEnd > 0.9 && r.st60.gEnd < 1.55, `${r.id} st60: ${r.st60.gEnd.toFixed(2)} g`);
  }
  const sports = table().find((r) => r.id === 'sports'), suv = table().find((r) => r.id === 'suv');
  assert.ok(sports.st60.gEnd > suv.st60.gEnd + 0.1, 'the sports car out-grips the SUV');
});

test('Real: the car answers the thumb quickly, 0.06 to 0.14 s to 63 % of its yaw (owner 04:20 UTC: 0.18 s in 0.39.0 felt broken)', () => {
  for (const r of table()) {
    for (const k of ['st30', 'st60']) assert.ok(r[k].t63 >= 0.06 && r[k].t63 <= 0.14, `${r.id} ${k}: ${r[k].t63.toFixed(2)} s`);
  }
});

test('Real: lane changes at 30 and 60 mph settle within 2.2 s, overshoot under 0.4 m', () => {
  for (const r of table()) {
    for (const k of ['lc30', 'lc60']) {
      assert.ok(r[k].settle < 2.2, `${r.id} ${k}: settles in ${r[k].settle.toFixed(2)} s`);
      assert.ok(r[k].over < 0.4, `${r.id} ${k}: overshoot ${r[k].over.toFixed(2)} m`);
    }
  }
});

test('Real: slalom at 35 mph (cones 25 m apart) clears every cone', () => {
  for (const r of table()) assert.ok(r.sl.min > 0.2, `${r.id}: ${r.sl.min.toFixed(2)} m`);
});

test('Real: 90 degree corners at 30 mph (30 m) and 60 mph (110 m) within 0.5 m of the line, speed kept', () => {
  for (const r of table()) {
    for (const k of ['c30', 'c60']) {
      assert.ok(r[k].worst < 0.5, `${r.id} ${k}: ${r[k].worst.toFixed(2)} m off`);
      assert.ok(r[k].keep > 0.95, `${r.id} ${k}: keeps ${r[k].keep.toFixed(2)}`);
    }
  }
});

test('Real: the body rolls and dives (2 to 10 deg at the limit, a visible dive under braking)', () => {
  for (const r of table()) {
    assert.ok(r.st60.roll > 2 && r.st60.roll < 10, `${r.id}: roll ${r.st60.roll.toFixed(1)} deg`);
    assert.ok(r.line.dive > 2, `${r.id}: dive ${r.line.dive.toFixed(1)} deg`);
  }
  const sports = table().find((r) => r.id === 'sports'), suv = table().find((r) => r.id === 'suv');
  assert.ok(suv.st60.roll > sports.st60.roll * 1.5, 'the SUV leans much more than the sports car');
});

test('Real: a lift or a stab of the brake mid-corner (0.7 g, 50 mph) tucks the nose in; the tail never goes past 8 deg', () => {
  for (const r of table()) {
    assert.ok(r.lift < 8, `${r.id} lift: ${r.lift.toFixed(1)} deg`);
    assert.ok(r.brakeIn < 8, `${r.id} brake: ${r.brakeIn.toFixed(1)} deg`);
  }
});

// Owner 2026-12-27 ("Much quicker, about 70 percent"): the player's car in Arcade pulls 1.7 times as hard
// (vehicle.js ARCADE_PUNCH), so Real, which keeps the real-car figure, is now the slower to 60 mph.
test('Real: the straight line is the car\'s own (the real 0 to 60, slower than Arcade\'s punch; the same 60 to 0)', () => {
  setHandlingMode('arcade');
  const before = BENCH_CARS.map((id) => bench(V, id).line);
  table().forEach((r, i) => {
    const k = r.line.zero60 / before[i].zero60;
    assert.ok(k > 1.3 && k < 2.1, `${r.id} 0-60 ${r.line.zero60} vs Arcade's ${before[i].zero60}`);
    assert.ok(Math.abs(r.line.stop60 - before[i].stop60) < 1, `${r.id} 60-0 ${r.line.stop60} vs ${before[i].stop60}`);
  });
});

test('Real: the steering is smoothed (a full thumb flick takes about 0.07 s to reach the wheels), linear, and narrows with speed', () => {
  real(() => {
    const v = createVehicle('sedan', 0, 0, 0);
    v.vx = 20; v.speed = 20;
    const c = { steer: 1, throttle: 0.3, brake: 0, handbrake: false, steerShape: true };
    stepVehicle(v, c, DT, {});
    assert.ok(v.steer > 0.15 && v.steer < 0.3, `after one step ${v.steer.toFixed(3)}`);
    for (let i = 0; i < 4; i++) stepVehicle(v, c, DT, {});
    assert.ok(v.steer > 0.99, `after 5 steps ${v.steer.toFixed(3)}`);
    // Linear: half the wheel is half the input at any speed (no soft middle).
    c.steer = 0.5;
    for (let i = 0; i < 20; i++) stepVehicle(v, c, DT, {});
    assert.ok(Math.abs(v.steer - 0.5) < 1e-9, `half wheel ${v.steer}`);
    const s = VEHICLE_SPECS.sedan;
    const a10 = V.realSteerAngle(s, 10 / MPH, 1), a30 = V.realSteerAngle(s, 30 / MPH, 1), a70 = V.realSteerAngle(s, 70 / MPH, 1);
    assert.ok(a10 > a30 && a30 > a70, `lock ${a10.toFixed(3)} > ${a30.toFixed(3)} > ${a70.toFixed(3)}`);
    assert.ok(a70 > 0.04 && a70 < 0.15, `70 mph full input ${(a70 * 180 / Math.PI).toFixed(1)} deg at the wheels`);
  });
});

test('Real: handbrake turns still swing the tail and recover; walking-pace U-turns still fit the street', () => {
  real(() => {
    for (const id of ['sedan', 'sports', 'muscle']) {
      const h = handbrakeTurn(V, id, HB.mph);
      assert.ok(h.peak > 25, `${id}: handbrake slide peaks at ${h.peak.toFixed(1)} deg`);
      assert.ok(h.recover < 1.5, `${id}: recovers in ${h.recover.toFixed(2)} s`);
      const u = uTurn(V, id);
      assert.ok(u.used <= UTURN.street + 1.2, `${id}: U-turn uses ${u.used.toFixed(2)} m`);
    }
  });
});

test('Real: rain takes grip away', () => {
  real(() => {
    const dry = stepSteer(V, 'sedan', 45).gEnd;
    const u = 45 / MPH, v = createVehicle('sedan', 0, 0, 0);
    v.vx = u; v.speed = u;
    const c = { steer: 1, throttle: 0.3, brake: 0, handbrake: false, steerShape: true };
    let g = 0;
    for (let i = 0; i < 150; i++) { stepVehicle(v, c, DT, { weather: { rain: 1, wind: 0 } }); if (i > 120) g = Math.max(g, Math.abs(v.accelY) / 9.81); }
    assert.ok(g < dry * 0.95, `wet ${g.toFixed(2)} g vs dry ${dry.toFixed(2)} g`);
  });
});

test('Real: full wheel in town turns decisively (owner 04:20 UTC "steering is fucked again")', () => {
  real(() => {
    for (const [mph, min] of [[15, 35], [30, 18]]) {
      const u = mph / MPH, v = createVehicle('sedan', 0, 0, 0);
      v.vx = u; v.speed = u;
      const c = { steer: 0, throttle: 0.3, brake: 0, handbrake: false, steerShape: true };
      for (let i = 0; i < 30; i++) { c.throttle = v.speed < u ? 0.4 : 0; stepVehicle(v, c, DT, {}); }
      const h0 = v.heading;
      c.steer = 1;
      for (let i = 0; i < 30; i++) { c.throttle = v.speed < u ? 0.4 : 0; stepVehicle(v, c, DT, {}); }
      const deg = (v.heading - h0) * 180 / Math.PI;
      console.log(`# ${mph} mph: ${deg.toFixed(1)} deg in 0.5 s`);
      assert.ok(deg > min, `${mph} mph: ${deg.toFixed(1)} deg in 0.5 s`);
    }
  });
});
