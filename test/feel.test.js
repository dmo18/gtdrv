// Game feel (docs/FEEL.md, owner interview 2026-12-04): handling by car type
// (core/feelprofile.js on the planted Arcade model), speed sense in the
// chase camera (core/speedsense.js, render/chasecam.js), forgiving crashes
// (vehicle.js impactDamage, wallBounce) and the first person view without
// loose wheels (render/carinterior.js). Run `node --test test/feel.test.js`
// for the measured table of every class.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as V from '../src/entities/vehicle.js';
import {
  FEEL, FEEL_BASE, FEEL_CLASSES, FEEL_LABELS, FEEL_OF, feelClass, feelOf, turnShare, driftAsk, CRASH_FEEL, softShare, hitMark,
} from '../src/core/feelprofile.js';
import { SPEED_SENSE, speedFov, speedPull, speedDrop, speedLines, speedBuzz, followLag, windGain } from '../src/core/speedsense.js';
import { createChaseCamera, chaseBaseFov } from '../src/render/chasecam.js';
import { createVehicleMesh, updateVehicleMesh } from '../src/render/vehiclemesh.js';
import { attachInterior } from '../src/render/carinterior.js';
import { PLANTED, PLAYER_TURN } from '../src/entities/handlingbands.js';
import { fullWheel, yawDelay, handbrakeTurn, holdSpeed, rearSlipDeg, DT, MPH } from './thumbdriver.js';

const { createVehicle, stepVehicle, setHandlingMode, setHandlingPreset, VEHICLE_SPECS } = V;
const DEG = Math.PI / 180;
function mode(m, fn) {
  setHandlingMode(m);
  setHandlingPreset('standard');
  try { return fn(); } finally { setHandlingMode('arcade'); setHandlingPreset('standard'); }
}
// One car of each class the owner named, and the rest of the table.
const ONE = { sports: 'sports', muscle: 'muscle', luxury: 'convertible', everyday: 'sedan', pursuit: 'police', suv: 'suv', pickup: 'pickup', van: 'van', heavy: 'truck', bus: 'citybus' };

// Seconds from the thumb going to full lock at `mph` until the car has turned 90 degrees.
function timeTo90(id, mph) {
  const u = Math.min(mph / MPH, VEHICLE_SPECS[id].maxSpeed * 0.98);
  const v = createVehicle(id, 0, 0, 0), c = { steer: 0, throttle: 0, brake: 0, handbrake: false, steerShape: true };
  v.vx = u; v.speed = u;
  for (let i = 0; i < 30; i++) { holdSpeed(v, c, u); stepVehicle(v, c, DT, {}); }
  c.steer = 1;
  let head = 0, last = v.heading;
  for (let i = 1; i <= 600; i++) {
    holdSpeed(v, c, u);
    stepVehicle(v, c, DT, {});
    head += Math.atan2(Math.sin(v.heading - last), Math.cos(v.heading - last));
    last = v.heading;
    if (head >= Math.PI / 2) return i * DT;
  }
  return Infinity;
}
// A hard corner under power: full wheel and full throttle from `mph` for 2 s.
function powerCorner(id, mph, throttle = 1) {
  const v = createVehicle(id, 0, 0, 0), c = { steer: 1, throttle, brake: 0, handbrake: false, steerShape: true };
  v.vx = mph / MPH; v.speed = v.vx;
  let drift = 0, slip = 0;
  for (let i = 0; i < 120; i++) {
    stepVehicle(v, c, DT, {});
    drift = Math.max(drift, Math.abs(v.drift));
    slip = Math.max(slip, rearSlipDeg(v));
  }
  return { v, drift: drift / DEG, slip, sign: Math.sign(v.drift) * Math.sign(v.yawRate) };
}

test('feel profiles: every car has a class, every class a frozen row; the service vehicles and the base are the planted model as it was', () => {
  for (const id in VEHICLE_SPECS) {
    const spec = VEHICLE_SPECS[id];
    if (spec.kind && spec.kind !== 'car') continue;
    const cls = feelClass(spec);
    assert.ok(FEEL_CLASSES.includes(cls) && FEEL[cls] === feelOf(spec), `${id}: ${cls}`);
    assert.ok(spec.service ? cls === 'service' : FEEL_OF[id] === cls, `${id} is listed (${cls})`);
    assert.equal(createVehicle(id, 0, 0, 0).feel, FEEL[cls]);
  }
  for (const cls of FEEL_CLASSES) {
    assert.ok(Object.isFrozen(FEEL[cls]) && typeof FEEL_LABELS[cls] === 'string');
    for (const k in FEEL_BASE) assert.ok(Number.isFinite(FEEL[cls][k]), `${cls}.${k}`);
  }
  assert.equal(FEEL.service, FEEL_BASE);
  assert.deepEqual({ ...FEEL_BASE }, { turnG: 1, steerK: 1, yawTau: 0.04, scrubK: 1, rollK: 1, pitchK: 1, hbSlide: 0.6, hbRate: 2.2, hbRec: 0.12, driftDeg: 0, driftG: 1.2, camLag: 1 });
  assert.equal(feelClass({ id: 'nothing' }), 'everyday');
  assert.equal(feelClass({ id: 'x', feel: 'muscle' }), 'muscle');
});

test('feel profiles, the owner\'s words as data: sports twitchy, trucks heavy, muscle loose in the rear, luxury smooth', () => {
  const { sports, muscle, luxury, everyday, pickup, van, heavy, bus, suv } = FEEL;
  // Twitchy and quick to turn in: the quickest wheel, the shortest lag, the hardest full-wheel turn.
  for (const o of [muscle, luxury, everyday, pickup, van, heavy, bus, suv]) {
    assert.ok(sports.steerK > o.steerK && sports.yawTau < o.yawTau && sports.turnG > o.turnG && sports.rollK < o.rollK && sports.camLag < o.camLag);
  }
  // Heavy and slower to rotate: slower wheel, longer lag, more scrub, more roll and dive, a camera that swings wider.
  for (const t of [pickup, van, heavy, bus]) {
    assert.ok(t.steerK < everyday.steerK && t.yawTau > everyday.yawTau && t.scrubK > everyday.scrubK && t.rollK > everyday.rollK && t.pitchK > everyday.pitchK && t.camLag > everyday.camLag);
    assert.ok(t.turnG <= 1 && t.driftDeg <= everyday.driftDeg + 0.5);
  }
  assert.ok(heavy.steerK <= pickup.steerK && heavy.camLag > pickup.camLag);
  // Loose in the rear: the widest and fastest slide, the slowest to come back, the biggest drift, the earliest.
  for (const cls of FEEL_CLASSES) {
    if (cls === 'muscle') continue;
    const o = FEEL[cls];
    assert.ok(muscle.hbSlide > o.hbSlide && muscle.hbRate > o.hbRate && muscle.hbRec > o.hbRec && muscle.driftDeg > o.driftDeg && muscle.driftG < o.driftG, cls);
  }
  // Smooth: slower and softer than an everyday car, and it barely slides.
  assert.ok(luxury.steerK < everyday.steerK && luxury.yawTau > everyday.yawTau && luxury.rollK > everyday.rollK && luxury.hbRate < everyday.hbRate && luxury.driftDeg < everyday.driftDeg);
  // Inside the bands every class keeps (handlingbands.js): the lag, the slide, the full-wheel turn.
  for (const cls of FEEL_CLASSES) {
    const o = FEEL[cls];
    assert.ok(o.yawTau > 0 && o.yawTau <= 0.05, `${cls} lag`);
    assert.ok(o.hbSlide / DEG >= 30 && o.hbSlide / DEG <= PLANTED.slideDeg[1], `${cls} slide ${(o.hbSlide / DEG).toFixed(1)} deg`);
    assert.ok(o.turnG >= 0.95 && o.turnG <= 1.05 && o.driftDeg <= 10);
  }
  // The share fades in above town speed: every car keeps its whole lock in town.
  assert.equal(turnShare(sports, 15), 1);
  assert.equal(turnShare(heavy, 20), 1);
  assert.equal(turnShare(sports, 60), sports.turnG);
  assert.ok(turnShare(heavy, 27.5) < 1 && turnShare(heavy, 27.5) > heavy.turnG);
});

test('handling by class, measured (Arcade, the player\'s full wheel): turn radius at 20, 40 and 60 mph, time to turn 90 degrees at 60 mph, answer to the wheel', () => mode('arcade', () => {
  const rows = {}, out = [];
  for (const cls in ONE) {
    const id = ONE[cls];
    const r = [20, 40, 60].map((mph) => fullWheel(V, id, mph, 2));
    const delay = Math.max(yawDelay(V, id, 30), yawDelay(V, id, 60));
    rows[cls] = { r20: r[0].radius, r40: r[1].radius, r60: r[2].radius, g60: r[2].g, t90: timeTo90(id, 60), delay, slip: Math.max(r[0].slip, r[1].slip, r[2].slip) };
    const x = rows[cls];
    out.push(`${cls.padEnd(8)} ${id.padEnd(11)} R ${(x.r20 * 3.281).toFixed(0).padStart(3)} / ${(x.r40 * 3.281).toFixed(0).padStart(3)} / ${(x.r60 * 3.281).toFixed(0).padStart(3)} ft, ${x.g60.toFixed(2)} g at 60, 90 deg in ${x.t90.toFixed(2)} s, wheel to yaw ${x.delay.toFixed(3)} s`);
  }
  console.log(`# handling by class (Arcade / Standard): radius at 20 / 40 / 60 mph, lateral g and time to 90 degrees at 60 mph\n# ${out.join('\n# ')}`);
  const { sports, muscle, luxury, everyday, pursuit, suv, pickup, van, heavy, bus } = rows;
  // Still sharp and planted for every class (the owner's earlier reports).
  for (const cls in rows) {
    const x = rows[cls];
    assert.ok(x.slip < PLANTED.slipDeg, `${cls}: rear slip ${x.slip.toFixed(2)} deg`);
    assert.ok(x.delay < PLANTED.delay, `${cls}: the yaw answers in ${x.delay.toFixed(3)} s`);
    assert.ok(x.g60 >= PLAYER_TURN.g[0][1] * V.tallK(VEHICLE_SPECS[ONE[cls]]) - 1e-9, `${cls}: ${x.g60.toFixed(2)} g at 60 mph on a full wheel`);
    assert.ok(x.r20 < x.r40 && x.r40 < x.r60);
  }
  // A full wheel at 60 mph turns a car 90 degrees in under 1.9 s, the heaviest truck in under 3 s.
  for (const x of [sports, muscle, luxury, everyday, pursuit]) assert.ok(x.t90 < 1.9, `car: ${x.t90.toFixed(2)} s`);
  for (const x of [suv, pickup, van, heavy, bus]) assert.ok(x.t90 < 3, `tall: ${x.t90.toFixed(2)} s`);
  // The classes differ, in the owner's order: the sports car is the quickest
  // to answer and turns tightest, then the cars, then the pickup, then the trucks.
  assert.ok(sports.delay < everyday.delay - 0.01 && everyday.delay < pickup.delay - 0.01 && pickup.delay < heavy.delay - 0.01, 'answer to the wheel');
  // (Owner 2026-12-09, deliberate: the player's wheel is quicker for every class, lockRate 18; heavy was over 0.105 s.)
  assert.ok(sports.delay < 0.075 && heavy.delay > 0.09 && luxury.delay > everyday.delay, 'twitchy against heavy and smooth');
  assert.ok(sports.t90 < everyday.t90 - 0.1 && everyday.t90 < pickup.t90 - 0.2 && pickup.t90 < heavy.t90 - 0.2, `90 degrees: sports ${sports.t90.toFixed(2)}, car ${everyday.t90.toFixed(2)}, pickup ${pickup.t90.toFixed(2)}, truck ${heavy.t90.toFixed(2)} s`);
  assert.ok(sports.r60 < everyday.r60 * 0.95 && pickup.r60 > everyday.r60 * 1.15 && heavy.r60 > pickup.r60 * 1.15 && van.r60 > pickup.r60 && bus.r60 > pickup.r60, 'radius at 60 mph');
  assert.ok(Math.abs(muscle.r60 / everyday.r60 - 1) < 0.2, 'the muscle car turns in like a car; it differs at the rear');
}));

test('rear looseness: the muscle car\'s handbrake slide is the widest and hangs out the longest; the drawn drift steps the tail out under power', () => mode('arcade', () => {
  const hb = {};
  for (const id of ['muscle', 'sedan', 'sports', 'convertible', 'pickup']) hb[id] = handbrakeTurn(V, id);
  console.log(`# handbrake turn at 25 mph, peak slide and recovery: ${Object.keys(hb).map((id) => `${id} ${hb[id].peak.toFixed(1)} deg, ${hb[id].recover.toFixed(2)} s`).join('; ')}`);
  for (const id of ['sedan', 'sports', 'convertible', 'pickup']) {
    assert.ok(hb.muscle.peak > hb[id].peak + 1 && hb.muscle.recover > hb[id].recover + 0.1, `muscle against ${id}`);
  }
  for (const id in hb) assert.ok(hb[id].peak >= PLANTED.slideDeg[0] && hb[id].peak <= PLANTED.slideDeg[1] && hb[id].recover <= PLANTED.recover && hb[id].snap < 0.01, `${id} inside the bands`);
  // The drawn drift at 45 mph, full wheel, full throttle.
  const d = {};
  for (const cls in ONE) d[cls] = powerCorner(ONE[cls], 45);
  console.log(`# drawn drift at 45 mph, full wheel and throttle, deg: ${Object.keys(d).map((c) => `${c} ${d[c].drift.toFixed(1)}`).join(', ')}`);
  assert.ok(d.muscle.drift > 7 && d.muscle.drift <= FEEL.muscle.driftDeg + 1e-9, `muscle ${d.muscle.drift.toFixed(1)} deg`);
  assert.equal(d.muscle.sign, 1, 'the nose turns further into the turn: the tail is on the outside');
  for (const cls in d) {
    if (cls !== 'muscle') assert.ok(d[cls].drift < d.muscle.drift * 0.5, `${cls} ${d[cls].drift.toFixed(1)} deg`);
    assert.ok(d[cls].slip < PLANTED.slipDeg, `${cls}: the path stays planted (${d[cls].slip.toFixed(2)} deg at the rear axle)`);
  }
  assert.equal(d.heavy.drift, 0);
  assert.equal(d.van.drift, 0);
  // Off the throttle it is a third; released, it is gone within half a second and never swings the other way.
  const coast = powerCorner('muscle', 45, 0);
  assert.ok(coast.drift < d.muscle.drift * 0.5);
  const v = d.muscle.v, c = { steer: 0, throttle: 0.3, brake: 0, steerShape: true };
  let other = 0;
  for (let i = 0; i < 30; i++) { stepVehicle(v, c, DT, {}); other = Math.min(other, v.drift); }
  assert.ok(Math.abs(v.drift) < 0.5 * DEG && other === 0, `drift ${(v.drift / DEG).toFixed(2)} deg after 0.5 s`);
  // The drawn front wheels steer against it.
  const p = powerCorner('muscle', 45).v;
  assert.ok(p.steerAngle < Math.atan(p.spec.wheelBase * p.steer * V.playerLockCurvature(p.spec, p.speed)), 'countersteer');
  // Nothing under 15 mph, in reverse, on the handbrake, or under the class's g.
  assert.equal(driftAsk(FEEL.muscle, 2, 1, 14), 0);
  assert.equal(driftAsk(FEEL.muscle, 0.8, 1, 60), 0);
  assert.equal(driftAsk(FEEL.heavy, 3, 1, 60), 0);
  assert.ok(Math.abs(driftAsk(FEEL.muscle, 2.5, 1, 60) - 10 * DEG) < 1e-12);
  const hbv = createVehicle('muscle', 0, 0, 0);
  hbv.vx = 20;
  for (let i = 0; i < 60; i++) stepVehicle(hbv, { steer: 1, throttle: 0, handbrake: true, steerShape: true }, DT, {});
  assert.equal(hbv.drift, 0, 'the handbrake slide is the real one');
}));

test('Sim and the AI are separate: the profile changes nothing there', () => {
  const run = (id, m, shape, swap) => mode(m, () => {
    const v = createVehicle(id, 0, 0, 0);
    if (swap) v.feel = FEEL_BASE;
    v.vx = 25;
    for (let i = 0; i < 180; i++) stepVehicle(v, { steer: i < 90 ? 1 : -0.6, throttle: 0.8, brake: 0, handbrake: i > 150, steerShape: shape }, DT, {});
    return [v.x, v.z, v.heading, v.speed, v.roll, v.drift];
  });
  for (const id of ['sports', 'muscle', 'truck', 'convertible']) {
    assert.deepEqual(run(id, 'sim', true, false), run(id, 'sim', true, true), `${id}: Sim`);
    assert.deepEqual(run(id, 'arcade', false, false), run(id, 'arcade', false, true), `${id}: an AI driver in Arcade`);
    assert.equal(run(id, 'sim', true, false)[5], 0, 'no drawn drift in Sim');
    assert.notDeepEqual(run(id, 'arcade', true, false), run(id, 'arcade', true, true), `${id}: the player in Arcade does differ`);
  }
  // Sim's own full-lock turn is the table's, class or not.
  mode('sim', () => {
    for (const id of ['sports', 'truck']) assert.equal(V.playerLatG(VEHICLE_SPECS[id], 26.8), V.lateralGrip(VEHICLE_SPECS[id], 26.8));
  });
});

test('speed sense curves: wider, a little closer and lower with speed; lines from 30 mph; wind louder', () => {
  const at = (mph) => mph / MPH;
  assert.equal(speedFov(0), 0);
  assert.ok(Math.abs(speedFov(at(60)) - 14) < 1e-9 && Math.abs(speedFov(at(120)) - 22) < 1e-9 && speedFov(at(200)) === 22);
  assert.ok(speedFov(at(60)) > 9.1, 'more than the 9 degrees it was');
  assert.equal(speedPull(at(15)), 0);
  // Owner on 0.58.92 ("going at full speed feels like you're going slow"): the car stays close at speed, it no longer drops 1.9 to 3.2 m back.
  assert.ok(Math.abs(speedPull(at(60)) + 0.4) < 1e-9 && Math.abs(speedPull(at(150)) + 0.7) < 1e-9);
  assert.equal(speedDrop(at(10)), 0);
  assert.ok(Math.abs(speedDrop(at(60)) - 0.75) < 1e-9 && speedDrop(at(150)) === 0.95);
  assert.equal(speedLines(at(30)), 0);
  assert.ok(speedLines(at(60)) > 0.6 && speedLines(at(60)) < 0.7 && speedLines(at(90)) === 1);
  assert.ok(speedBuzz(at(45)) === 0 && speedBuzz(at(77)) > 0.45 && speedBuzz(at(110)) === 1 && speedBuzz(at(200)) === 1, 'the road buzz shows at street speeds');
  assert.ok(followLag(30, 15) === 2 && followLag(-8, 15) === 0 && followLag(30, 0) === 0);
  let last = [-1, -1, -1, -1, -1];
  for (let mph = 0; mph <= 160; mph += 5) {
    const now = [speedFov(at(mph)), -speedPull(at(mph)), speedDrop(at(mph)), speedLines(at(mph)), windGain(at(mph))];
    for (let i = 0; i < 5; i++) assert.ok(now[i] >= last[i], `curve ${i} at ${mph} mph`);
    assert.deepEqual(now.slice(0, 4), [speedFov(-at(mph)), -speedPull(-at(mph)), speedDrop(-at(mph)), speedLines(-at(mph))], 'reverse counts as speed');
    last = now;
  }
  const old = (ms) => 0.3 * Math.pow(Math.min(1.3, ms / 42), 1.6);
  assert.ok(windGain(at(60)) > old(at(60)) * 1.4 && windGain(at(60)) >= old(at(75)), '60 mph sounds like 75 did');
  assert.ok(windGain(at(200)) < 0.6);
  assert.ok(SPEED_SENSE.ease > 0.1 && SPEED_SENSE.ease < 1);
});

function steady(chase, cam, mph, dt, secs, vehicle = null) {
  const u = mph / MPH, t = { x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, speed: u, height: 1.2, vehicle, dt: -1 };
  chase.snap(t);
  for (let s = 0; s < secs; s += dt) { t.x += u * dt; chase.update(t, dt, null, null); }
  return { gap: t.x - cam.position.x, y: cam.position.y, fov: cam.fov, sense: chase.getSpeedSense() };
}
test('chase camera: 60 mph is seen from a little closer, lower and wider than 20 mph; the same at every frame length', () => {
  const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 2000);
  const chase = createChaseCamera(cam);
  chase.setMode('car');
  const base = chaseBaseFov(62, 16 / 9);
  const out = [], rows = {};
  for (const mph of [0, 20, 40, 60, 80, 100]) {
    const r = rows[mph] = steady(chase, cam, mph, 1 / 60, 8);
    out.push(`${mph} mph: ${(r.gap * 3.281).toFixed(1)} ft behind, ${(r.y * 3.281).toFixed(1)} ft up, ${r.fov.toFixed(1)} deg`);
    assert.ok(Math.abs(r.fov - (base + speedFov(mph / MPH))) < 0.05, `${mph} mph: fov ${r.fov.toFixed(2)}`);
    // The distance behind the car as drawn (the follow's lag counted in) is the curve's.
    assert.ok(Math.abs(r.gap - (6.4 + speedPull(mph / MPH))) < 0.03, `${mph} mph: ${r.gap.toFixed(2)} m behind the car`);
    assert.ok(Math.abs(r.y - (1.2 + 1.7 - speedDrop(mph / MPH))) < 0.02, `${mph} mph: height ${r.y.toFixed(2)}`);
  }
  console.log(`# chase camera by speed: ${out.join('; ')}`);
  assert.ok(rows[60].gap < rows[20].gap && rows[100].gap > 5.6 && rows[60].fov - rows[20].fov > 9 && rows[60].y < rows[20].y - 0.1);
  // The car as drawn at 80 mph: at least 70 percent of its parked size (it was 38 percent at 77 mph).
  const size = (r) => 1 / (r.gap * Math.tan((r.fov * Math.PI) / 360));
  assert.ok(size(rows[80]) / size(rows[0]) > 0.7, `the car at 80 mph is ${(100 * size(rows[80]) / size(rows[0])).toFixed(0)} percent of its parked size`);
  assert.ok(rows[60].fov - rows[0].fov >= 13.9, 'at least 14 degrees wider at 60 mph (it was 9)');
  // Frame length: the gap behind the car and the view are the same on 60, 30 and 12 frames a second.
  const a = steady(chase, cam, 60, 1 / 60, 8);
  for (const dt of [1 / 120, 1 / 30, 1 / 12]) {
    const b = steady(chase, cam, 60, dt, 8);
    assert.ok(Math.abs(b.gap - a.gap) < 0.02 && Math.abs(b.sense.dist - a.sense.dist) < 0.02 && Math.abs(b.fov - a.fov) < 0.05, `frames of ${dt.toFixed(4)} s: gap ${b.gap.toFixed(3)} against ${a.gap.toFixed(3)}`);
  }
  // A long body still drops back (its tailgate would fill a close view): the box truck is further behind at 60 mph than parked.
  const gapOf = (id, mph) => steady(chase, cam, mph, 1 / 60, 8, createVehicle(id, 0, 0, 0)).gap;
  assert.ok(gapOf('truck', 60) > gapOf('truck', 0) + 2.5 && gapOf('sedan', 60) < gapOf('sedan', 0) && gapOf('suv', 60) < gapOf('suv', 0), 'truck back, sedan and SUV close');
  // A tall body keeps the camera up (it would look into the tailgate): a crew cab nearly all of it, a truck all.
  // (The Tallgrass, 1.72 m since D's 2026-12-22 choice, now takes about half the drop.)
  const yOf = (id) => steady(chase, cam, 60, 1 / 60, 8, createVehicle(id, 0, 0, 0)).y;
  assert.ok(Math.abs(yOf('sports') - rows[60].y) < 0.02 && yOf('crewcab') > rows[60].y + 0.4 && Math.abs(yOf('truck') - rows[0].y) < 0.02);
  assert.ok(yOf('suv') > rows[60].y + 0.1 && yOf('suv') < yOf('crewcab'), 'the Tallgrass camera sits between a car and a crew cab');
  // First person and the walker get none of it.
  chase.setMode('foot');
  assert.equal(steady(chase, cam, 10, 1 / 60, 3).sense.pull, 0);
});

test('chase camera: a heavy truck swings wider out of a turn than a sports car (the class camera lag)', () => {
  const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 2000);
  const chase = createChaseCamera(cam);
  chase.setMode('car');
  const lagDeg = (id) => {
    const v = createVehicle(id, 0, 0, 0), t = { x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, speed: 20, height: 1.2, vehicle: v, dt: -1 };
    chase.snap(t);
    for (let i = 0; i < 180; i++) { t.heading += 0.6 / 60; t.x += 20 / 60 * Math.cos(t.heading); t.z += 20 / 60 * Math.sin(t.heading); chase.update(t, 1 / 60, null, null); }
    let d = t.heading - chase.getLean().heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    return d / DEG;
  };
  const sports = lagDeg('sports'), sedan = lagDeg('sedan'), truck = lagDeg('truck'), muscle = lagDeg('muscle');
  console.log(`# camera lag behind a 0.6 rad/s turn, deg: sports ${sports.toFixed(1)}, sedan ${sedan.toFixed(1)}, muscle ${muscle.toFixed(1)}, truck ${truck.toFixed(1)}`);
  assert.ok(sports < sedan - 0.3 && sedan < muscle && muscle < truck - 0.5);
  assert.ok(Math.abs(sedan - 0.6 * 0.12 / DEG) < 0.3, 'an everyday car keeps the 0.12 s lag');
  assert.ok(truck < 0.6 * 0.2 / DEG, 'never more than 0.2 s');
});

test('crashes: a bump does almost nothing, the table is as it was from 35 mph, a wreck takes real smashes', () => {
  const at = (mph) => mph / MPH;
  const old = (c) => (c <= V.CRASH_MIN ? 0 : (c - V.CRASH_MIN) * 8 + (c - V.CRASH_MIN) * (c - V.CRASH_MIN) * 0.15);
  const sedan = VEHICLE_SPECS.sedan.health;
  assert.equal(V.impactDamage(at(5)), 0);
  assert.equal(V.impactDamage(at(11)), 0);
  assert.ok(V.impactDamage(at(15)) < sedan * 0.002, '15 mph: a fifth of a percent');
  assert.ok(V.impactDamage(at(20)) < sedan * 0.01 && V.impactDamage(at(20)) < old(at(20)) * 0.3, `20 mph: ${V.impactDamage(at(20)).toFixed(1)} of ${sedan} (it was ${old(at(20)).toFixed(1)})`);
  assert.ok(V.impactDamage(at(25)) < sedan * 0.03);
  for (const mph of [35, 40, 60, 80, 120]) assert.ok(Math.abs(V.impactDamage(at(mph)) - old(at(mph))) < 1e-9, `${mph} mph as before`);
  let last = 0;
  for (let mph = 0; mph <= 150; mph += 1) {
    const d = V.impactDamage(at(mph));
    assert.ok(d >= last && d <= old(at(mph)) + 1e-9, `${mph} mph: never more than before, never falling`);
    last = d;
  }
  // The soft share is continuous at both ends.
  assert.equal(softShare(at(11)), 0);
  assert.equal(softShare(at(35)), 1);
  assert.ok(softShare(at(34.9)) > 0.98 && softShare(at(11.5)) < 0.01);
  // A wreck: no single hit under 100 mph wrecks a sedan from new, and 50 bumps at 20 mph leave it over half.
  assert.ok(V.impactDamage(at(100)) < sedan);
  assert.ok(50 * V.impactDamage(at(20)) < sedan * 0.5);
  assert.ok(Math.ceil(sedan / V.impactDamage(at(60))) >= 4, 'four full hits at 60 mph');
  // Marks: nothing under 11 mph, a scuff to 35, a dent with steam above.
  assert.deepEqual([5, 11, 20, 34, 35, 80].map((mph) => hitMark(at(mph))), ['none', 'none', 'scuff', 'scuff', 'dent', 'dent']);
  assert.ok(CRASH_FEEL.smokeAt > CRASH_FEEL.heavyAt && CRASH_FEEL.puffS > 0);
});

test('crashes are bouncy: a bump into a wall comes back livelier than before, a smash no further than before; in the running model too', () => {
  const at = (mph) => mph / MPH;
  const old = (c) => 0.2 / (1 + c / 25);
  assert.ok(V.wallBounce(at(8)) > old(at(8)) + 0.25);
  assert.ok(V.wallBounce(at(15)) > old(at(15)) + 0.1);
  for (const mph of [50, 80, 150]) assert.ok(V.wallBounce(at(mph)) - old(at(mph)) < 0.005, `${mph} mph`);
  for (let mph = 1; mph < 150; mph++) assert.ok(V.wallBounce(at(mph)) <= V.wallBounce(at(mph - 1)) + 1e-12 && V.wallBounce(at(mph)) < 0.52);
  assert.ok(CRASH_FEEL.carBounce > 0.2 && CRASH_FEEL.carBounce <= 0.4);
  // A heavy body takes a smaller share of the extra bounce: a truck thuds.
  assert.ok(V.wallBounce(at(8), 7500) < V.wallBounce(at(8), 1450) - 0.15 && V.wallBounce(at(8), 7500) > old(at(8)));
  assert.equal(V.wallBounce(at(8), 1450), V.wallBounce(at(8)));
  // A wall across the road at x = 30 (the collision world's own interface, one plane).
  const wall = { resolveCircle: (x, z, r) => (x + r > 30 ? { hit: true, x: 30 - r, z, brk: null } : { hit: false, x, z, brk: null }) };
  const hit = (id, mph) => {
    const v = createVehicle(id, 22, 0, 0);
    v.vx = at(mph);
    const h0 = v.health;
    let impact = 0, back = 0;
    for (let i = 0; i < 240; i++) {
      stepVehicle(v, { steer: 0, throttle: 0, brake: 0 }, DT, { collision: wall });
      impact = Math.max(impact, v.impact);
      back = Math.min(back, v.speed);
    }
    return { lost: (h0 - v.health) / v.spec.health, impact: impact * MPH, back: -back * MPH, wrecked: v.wrecked };
  };
  const bump = hit('sedan', 12), mid = hit('sedan', 30), big = hit('sedan', 70);
  console.log(`# sedan into a wall: 12 mph loses ${(bump.lost * 100).toFixed(2)} % and comes back at ${bump.back.toFixed(1)} mph; 30 mph ${(mid.lost * 100).toFixed(1)} %, ${mid.back.toFixed(1)} mph; 70 mph ${(big.lost * 100).toFixed(0)} %, ${big.back.toFixed(1)} mph`);
  assert.ok(bump.lost < 0.002 && bump.back > 2, 'a bump: no damage worth the name, a lively bounce');
  assert.ok(mid.lost < 0.07 && mid.lost > 0.005);
  assert.ok(big.lost > 0.2 && big.lost < 0.5 && !big.wrecked, 'a big hit hurts and does not wreck');
  assert.ok(big.back < bump.back * 4, 'a smash does not fly back');
});

test('first person: the cockpit hides the whole car, wheels included; the hood, the shadow and the interior stay; detach restores it', () => {
  const cam = new THREE.PerspectiveCamera();
  for (const id of ['sedan', 'sports', 'pickup', 'truck', 'police', 'muscle']) {
    const v = createVehicle(id, 0, 0, 0);
    v.mesh = createVehicleMesh(v.spec);
    updateVehicleMesh(v.mesh, v, 1);
    const ud = v.mesh.userData;
    const wheels = [...new Set([...(ud.wheels || []), ...(ud.wheelLevels || [])])].filter(Boolean);
    assert.ok(wheels.length >= 1, `${id} has wheel meshes`);
    for (const w of wheels) assert.ok(w.parent !== ud.rig, `${id}: the wheels hang beside the rig`);
    const before = [];
    v.mesh.traverse((o) => { if (o.isMesh || o.isLine || o.isPoints || o.isSprite) before.push([o, o.layers.mask]); });
    const h = attachInterior(v);
    assert.ok(h && h.front && h.shadow);
    for (const w of wheels) assert.ok(!w.layers.test(cam.layers), `${id}: no wheel is drawn from the seat`);
    // Everything the camera can still draw of the car is the interior kit, the front shell or the shadow copy.
    const keep = new Set([h.front, h.shadow]);
    h.interior.group.traverse((o) => keep.add(o));
    let drawn = 0;
    v.mesh.traverse((o) => {
      if (!(o.isMesh || o.isLine || o.isPoints || o.isSprite) || !o.layers.test(cam.layers)) return;
      assert.ok(keep.has(o), `${id}: ${o.name || o.type} is still drawn`);
      drawn++;
    });
    assert.ok(drawn >= 3);
    // A level change while seated cannot bring a wheel back (visible flags flip, the layer mask holds).
    for (const w of wheels) { w.visible = true; assert.ok(!w.layers.test(cam.layers)); }
    h.detach();
    for (const [o, mask] of before) assert.equal(o.layers.mask, mask, `${id}: restored`);
    for (const w of wheels) assert.ok(w.layers.test(cam.layers));
  }
});
