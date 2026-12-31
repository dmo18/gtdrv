// Vehicle simulation: a single-track ("bicycle") car model with a
// saturating tire curve per axle, load transfer, an automatic gearbox and
// a stability assist, plus static collision against the world and simple
// vehicle-vs-vehicle contact.
// Pure logic (no three.js, no DOM). Heading 0 faces +x, forward vector is
// (cos h, sin h) in (x, z); right vector is (-sin h, cos h).
//
// Extra car state on top of docs/CRAFT.md:
// - `gear`: 0 = reverse, 1..spec.gears = forward gears (automatic).
// - `rpm`: engine speed as a fraction of the redline, 0..1 (idle ~0.14).
// - `steer` smoothed input (-1..1), `steerAngle` front wheel angle (rad).
// - `pitch`/`roll` body motion from a damped spring (visual only),
//   `suspension` 0..1 extra wheel travel after an impact (decays).
// - `slip` 0..1 tire squeal / skid amount, `abs` true while ABS works.
import { LIMP_SPEED } from '../core/fuel.js';
import { powerShare, POWER_FROM } from '../core/wear.js';
import { clamp, angleDiff } from '../core/rng.js';
import { stepBoost, CAR_BOOST } from './boost.js';
import { SERVICE_SPECS } from './servicevehicles.js'; // V1 service vehicles, merged below the reward cars
import { registerSpecialty } from './specialty.js';
import { BIKE_SPECS } from './bikes.js'; // the two motorcycles, merged with the service vehicles
import { wetGrip, wetUnderSteer, wetBrake, wetTopSpeed, windPush, lightnessOfMass } from '../core/weather.js';
import { groundFn, SEA_LEVEL } from '../world/ground.js';
import { PRESETS, setActivePreset, activePreset, presetValues, validPreset } from '../core/handlingpreset.js';
import { feelOf, turnShare, driftAsk, softShare, DRIFT, CRASH_FEEL, powerSlideShare } from '../core/feelprofile.js';

const WIND = { x: 0, z: 0 };

const G = 9.81;

// Original generic vehicle types. Model names are invented.
// Handling and drivetrain fields:
//   drive 'fwd'|'rwd'|'awd', gears (forward gear count), power (kW),
//   firstGear (m/s at the redline in 1st), cgFront (share of weight on the
//   front axle), grip (steady lateral grip in g in Sim, the real car's
//   skidpad figure; `lateralGrip(spec, u)` in the current mode), gripLong
//   (longitudinal tire friction; absent: grip * LONG_K), brake (pedal decel
//   request, m/s^2; the tires limit it), steerMax (true front wheel angle at
//   walking pace, rad, the same in both modes), lockRate / returnRate (full
//   locks per second away from / back toward the center), rollDeg (body
//   roll at the limit), accel (rough launch acceleration, m/s^2,
//   informative). Tuned to the bands of src/entities/handlingbands.js.
// The tire, steering and drivetrain numbers written below are the chassis
// the reward cars were built on; the eighteen fleet classes take their own
// from CLASS_HANDLING (task HANDLE), applied after the reward cars.
export const VEHICLE_SPECS = {
  // The fleet of docs/FLEET.md: the compact sedan (the hatchback retired).
  compact: {
    id: 'compact', label: 'Marlow', body: 'sedan',
    length: 4.63, width: 1.76, height: 1.43, wheelBase: 2.70, wheelRadius: 0.32,
    mass: 1350, maxSpeed: 44.7, reverseSpeed: 8, accel: 3, brake: 9.8, grip: 0.95, steerMax: 0.43,
    lockRate: 3.3, returnRate: 4.2,
    drive: 'fwd', gears: 5, power: 58, firstGear: 13, cgFront: 0.62,
    health: 700, colors: [0xeeeeec, 0x1b1c1f, 0xa9adb2, 0x5c6167, 0x8e1b1f, 0x2b4a7a, 0x3f5a4a, 0x1f8fa0, 0xe0645a, 0xe8c23a],
  },
  // The full-size sedan (the Selwick retired); the taxi and the police car
  // share its body.
  sedan: {
    id: 'sedan', label: 'Brigham', body: 'sedan',
    length: 5.1, width: 1.85, height: 1.47, wheelBase: 2.95, wheelRadius: 0.35,
    mass: 1450, maxSpeed: 51.4, reverseSpeed: 9, accel: 3.5, brake: 10.1, grip: 0.95, steerMax: 0.48,
    lockRate: 3.3, returnRate: 4.2,
    drive: 'fwd', gears: 5, power: 92, firstGear: 14, cgFront: 0.6,
    health: 900, colors: [0x1b1c1f, 0xeeeeec, 0xa9adb2, 0x4a4f55, 0x1c2a44, 0x5a1a20, 0x6b6052, 0x4a8fd0, 0xd8503a],
  },
  sports: {
    id: 'sports', label: 'Kestrel', body: 'coupe',
    length: 4.55, width: 1.93, height: 1.23, wheelBase: 2.72, wheelRadius: 0.34,
    mass: 1550, maxSpeed: 70, reverseSpeed: 10, accel: 7, brake: 11.3, grip: 1.18, steerMax: 0.45,
    lockRate: 3.8, returnRate: 5.0,
    drive: 'rwd', gears: 6, power: 220, firstGear: 18, cgFront: 0.45,
    health: 750, colors: [0xc8161e, 0xeeeeec, 0x111214, 0xe8b60f, 0x1e5fc8, 0x9aa0a6, 0xff5a4e, 0x12b8b0, 0x6a2bc0, 0xff7a12],
  },
  // The secret car (world/secrets.js): a sports-car chassis, 10 percent
  // quicker at the top. `pedSafe`: knocking people down costs it nothing.
  ghostwake: {
    id: 'ghostwake', label: 'Ghostwake', body: 'coupe', glow: 0x3ff0dc, pedSafe: true,
    length: 4.4, width: 1.95, height: 1.2, wheelBase: 2.6, wheelRadius: 0.34,
    mass: 1350, maxSpeed: 77, reverseSpeed: 10, accel: 7.5, brake: 11.0, grip: 1.22, steerMax: 0.45,
    lockRate: 3.8, returnRate: 5.0,
    drive: 'rwd', gears: 6, power: 260, firstGear: 19.5, cgFront: 0.45,
    health: 850, colors: [0x0f9e92],
  },
  muscle: {
    id: 'muscle', label: 'Redtail', body: 'coupe',
    length: 4.8, width: 1.92, height: 1.38, wheelBase: 2.72, wheelRadius: 0.36,
    mass: 1750, maxSpeed: 61.5, reverseSpeed: 9, accel: 5, brake: 10.6, grip: 1.0, steerMax: 0.48,
    lockRate: 3.3, returnRate: 4.2,
    drive: 'rwd', gears: 5, power: 215, firstGear: 21, cgFront: 0.55,
    health: 1000, colors: [0x111214, 0xa31621, 0x1d3f8a, 0xeeeeec, 0x4a5a3a, 0xd86a14, 0x8a8f96, 0x55208f, 0x14a3a0, 0xf0b814],
  },
  pickup: {
    id: 'pickup', label: 'Fieldhand', body: 'pickup',
    length: 5.3, width: 2.0, height: 1.85, wheelBase: 3.2, wheelRadius: 0.42,
    mass: 2100, maxSpeed: 44.7, reverseSpeed: 8, accel: 3, brake: 9.0, grip: 0.85, steerMax: 0.47,
    lockRate: 3.0, returnRate: 3.8,
    drive: 'awd', gears: 5, power: 112, firstGear: 16, cgFront: 0.57,
    health: 1100, colors: [0xf0f0ee, 0xf0f0ee, 0xa9adb2, 0x15161a, 0x8e1b1f, 0x233a5c],
  },
  // The conventional cargo van (the one-box van retired).
  van: {
    id: 'van', label: 'Cartway', body: 'van',
    length: 5.95, width: 2.03, height: 2.1, wheelBase: 3.3, wheelRadius: 0.38,
    mass: 2500, maxSpeed: 40.2, reverseSpeed: 7, accel: 2.4, brake: 8.7, grip: 0.82, steerMax: 0.45,
    lockRate: 2.8, returnRate: 3.6,
    drive: 'fwd', gears: 4, power: 100, firstGear: 12, cgFront: 0.58,
    health: 1100, colors: [0xf0f0ee, 0xf0f0ee, 0xa9adb2, 0x5c6167, 0x1c2a44, 0x15161a],
  },
  taxi: {
    id: 'taxi', label: 'Brigham Cab', body: 'sedan',
    length: 5.1, width: 1.85, height: 1.47, wheelBase: 2.95, wheelRadius: 0.35,
    mass: 1500, maxSpeed: 51.4, reverseSpeed: 9, accel: 3.5, brake: 10.1, grip: 0.95, steerMax: 0.48,
    lockRate: 3.3, returnRate: 4.2,
    drive: 'fwd', gears: 5, power: 92, firstGear: 14, cgFront: 0.6,
    health: 900, colors: [0xf2b80f],
  },
  police: {
    id: 'police', label: 'Brigham Patrol', body: 'sedan', police: true, // siren and lights (src/core/yield.js: hasSiren)
    length: 5.1, width: 1.9, height: 1.46, wheelBase: 2.95, wheelRadius: 0.34,
    mass: 1700, maxSpeed: 60.4, reverseSpeed: 10, accel: 4.5, brake: 9.6, grip: 1.05, steerMax: 0.49,
    lockRate: 3.6, returnRate: 4.5,
    drive: 'awd', gears: 6, power: 140, firstGear: 21, cgFront: 0.56,
    health: 1200, colors: [0x121315],
  },
  // The conventional box truck (the cab-over truck retired).
  truck: {
    id: 'truck', label: 'Stockman', body: 'truck',
    length: 7.6, width: 2.4, height: 3.3, wheelBase: 4.5, wheelRadius: 0.5,
    mass: 7500, maxSpeed: 31.3, reverseSpeed: 6, accel: 1.3, brake: 7.4, grip: 0.70, steerMax: 0.42,
    lockRate: 2.6, returnRate: 3.4,
    drive: 'rwd', gears: 6, power: 190, firstGear: 6.5, cgFront: 0.5,
    health: 2000, colors: [0xeeeeec, 0xeeeeec, 0x1c3f75, 0x8e1b1f, 0x2f5a3a, 0x15161a],
  },
};
// The three reward cars of docs/REVAMP.md 6.6 (the Ghostwake pattern: an
// existing chassis and body, their own id, label and one color).
function rewardCar(base, id, label, power, o) {
  const b = VEHICLE_SPECS[base];
  return Object.assign({}, b, { id, label, power: Math.round(b.power * power), reward: true }, o);
}
// The reward cars keep the size and mass of the chassis they were built on
// (the fleet changed those specs' bodies).
const OLD_MUSCLE = { length: 4.8, width: 1.95, height: 1.35, wheelBase: 2.85, wheelRadius: 0.36, mass: 1700 };
const OLD_SEDAN = { length: 4.6, width: 1.85, height: 1.45, wheelBase: 2.75, wheelRadius: 0.33, mass: 1450 };
VEHICLE_SPECS.sunchaser = rewardCar('muscle', 'sunchaser', 'Sunchaser', 1.08, { ...OLD_MUSCLE, maxSpeed: 64.0, grip: 1.05, brake: 10.0, colors: [0xff5a1f] });
VEHICLE_SPECS.tidewinder = rewardCar('pickup', 'tidewinder', 'Tidewinder', 1.15, { maxSpeed: 49.0, grip: 0.92, brake: 9.6, firstGear: 20, health: 1400, colors: [0x1f8a8a] });
VEHICLE_SPECS.nightheron = rewardCar('sedan', 'nightheron', 'Night Heron', 1.4, { ...OLD_SEDAN, maxSpeed: 58.0, grip: 1.05, brake: 9.6, colors: [0x1a1a2e] });
// The first three bodies of the American fleet (docs/FLEET.md, PLAN_V3
// 2.6): their own size, body and driver's eye point (car frame: x ahead,
// y up, z right; the driver sits on the left), handling of the base
// chassis until the HANDLE task gives them their own (PLAN_V3 2.4).
function fleetCar(base, id, label, body, size, eye, colors) {
  return Object.assign({}, VEHICLE_SPECS[base], { id, label, body, colors, eye }, size);
}
// The sports, muscle, luxury SUV and convertible add candy Miami colors too
// (owner 2026-12-11: cars that make you say "whoa"): coral, turquoise,
// deep purple, sunset orange and yellow, pearl white and champagne.
// The everyday cars also come in a few Miami colors (QA 0.48.5): an all gray,
// black and white stream read as dark blobs on the asphalt at phone scale.
VEHICLE_SPECS.midsize = fleetCar('sedan', 'midsize', 'Avenel', 'sedan',
  { length: 4.9, width: 1.86, height: 1.45, wheelBase: 2.83, wheelRadius: 0.345, mass: 1500 }, { x: -0.39, y: 1.17, z: -0.34 },
  [0xeeeeec, 0x1b1c1f, 0xa9adb2, 0x5c6167, 0x1f3556, 0x8e1b1f, 0x6b5a4a, 0x2a9a8a, 0xc8b8e0]);
VEHICLE_SPECS.suv = fleetCar('pickup', 'suv', 'Tallgrass', 'suv',
  { length: 5.35, width: 2.06, height: 1.72, wheelBase: 3.07, wheelRadius: 0.41 }, { x: -0.15, y: 1.44, z: -0.4 },
  [0x121315, 0xeeeeec, 0x6c7176, 0x2a3442, 0x4a1c20, 0xb3b6ba, 0x7fc8a9, 0xd9803a, 0x2b1648, 0xf3efe6, 0xa8916a, 0x0f5a63]);
VEHICLE_SPECS.crewcab = fleetCar('pickup', 'crewcab', 'Ironbark', 'pickup',
  { length: 5.9, width: 2.03, height: 1.95, wheelBase: 3.68, wheelRadius: 0.41 }, { x: -0.21, y: 1.68, z: -0.4 },
  [0xf0f0ee, 0x15161a, 0x8f9499, 0x7a1416, 0x233a5c, 0x4f5546]);
// The other new classes (task FLEET): the handling of the nearest existing
// chassis (HANDLE gives them their own), their own size, mass and paint.
// The buses' wheels cut further than the truck's (a bus turns in a 72 to
// 86 ft circle, PLAN_V3 2.4, on a far longer wheelbase): `extra`.
function newClass(base, id, label, body, size, colors, extra) {
  return Object.assign({}, VEHICLE_SPECS[base], { id, label, body, colors }, size, extra || {});
}
VEHICLE_SPECS.crossover = newClass('sedan', 'crossover', 'Sandpiper', 'crossover',
  { length: 4.75, width: 1.88, height: 1.7, wheelBase: 2.75, wheelRadius: 0.37, mass: 1750 },
  [0xeeeeec, 0x1b1c1f, 0xa9adb2, 0x5c6167, 0x2b4a7a, 0x7a1a20, 0x6b6052, 0x3aa8c8, 0xf08a6a]);
VEHICLE_SPECS.convertible = newClass('sedan', 'convertible', 'Shoreline', 'coupe',
  { length: 4.95, width: 1.88, height: 1.4, wheelBase: 2.85, wheelRadius: 0.35, mass: 1750 },
  [0xeeeeec, 0xa31621, 0x1b1c1f, 0x2e6fb0, 0xe8d9b0, 0x9aa0a6, 0x1fbfb8, 0xff6a5a, 0xf5e6c8]);
VEHICLE_SPECS.minivan = newClass('van', 'minivan', 'Homestead', 'van',
  { length: 5.18, width: 1.99, height: 1.78, wheelBase: 3.03, wheelRadius: 0.36, mass: 2050 },
  [0xeeeeec, 0xa9adb2, 0x1b1c1f, 0x5c6167, 0x1c2a44, 0x5a1a20]);
VEHICLE_SPECS.semi = newClass('truck', 'semi', 'Plainsman', 'truck',
  { length: 6.8, width: 2.5, height: 3.25, wheelBase: 3.9, wheelRadius: 0.52, mass: 8500 },
  [0xeeeeec, 0x8e1b1f, 0x1c3f75, 0x15161a, 0x5c6167, 0x2f5a3a]);
VEHICLE_SPECS.schoolbus = newClass('truck', 'schoolbus', 'Larkfield', 'bus',
  { length: 11.6, width: 2.44, height: 3.05, wheelBase: 6.4, wheelRadius: 0.5, mass: 12000 },
  [0xf2b400], { steerMax: 0.59 });
VEHICLE_SPECS.citybus = newClass('truck', 'citybus', 'Crosstown', 'bus',
  { length: 12.2, width: 2.59, height: 3.2, wheelBase: 7.2, wheelRadius: 0.5, mass: 13500 },
  [0xf2f2ee], { steerMax: 0.59 });
// The handling of the eighteen fleet classes (docs/PLAN_V3.md 2.4, task
// HANDLE), from published figures for a US reference vehicle of each class
// (the reference table and its bands: REFERENCE in handlingbands.js):
//   grip      skidpad g of the real car: the steady lateral grip in Sim
//             (Arcade multiplies it by its grip curve, gripFactor)
//   gripLong  longitudinal tire friction (brakes and traction), above
//             grip like a real tire: a car stops harder than it corners
//   rollDeg   body roll at the limit in Sim (the roll gradient is
//             rollDeg / grip degrees per g)
//   steerMax  wheel angle at full lock (bicycle mean of the two fronts),
//             set so the curb-to-curb circle is the table's
//   power     tuned to the table's 0-60 mph
//   brake     full-pedal deceleration asked, 1.06 times what the tires
//             give (gripLong with ABS): ABS works at full brake on dry
//             ground, the 60-0 mph figure comes from the tires, and half
//             pedal is still about half the stop
// Steering timing for every player car (task DRIVE, docs/PLAN_V3.md 13):
// the wheels reach full lock in 0.18 s (lockRate 5.5) and come back to
// center in 0.2 s (returnRate 5), so a slow thumb, not the car, sets the
// pace. The service vehicles keep their own slower rates.
export const LOCK_RATE = 5.5;
export const RETURN_RATE = 5;
export const CLASS_HANDLING = {
  compact: { grip: 0.83, gripLong: 1.011, rollDeg: 4.5, steerMax: 0.607, power: 79, brake: 9.99 },
  midsize: { grip: 0.84, gripLong: 1.012, rollDeg: 4.5, steerMax: 0.603, power: 107, brake: 10 },
  sedan: { grip: 0.82, gripLong: 0.97, rollDeg: 5, steerMax: 0.591, power: 106, brake: 9.58 },
  taxi: { grip: 0.82, gripLong: 0.97, rollDeg: 5, steerMax: 0.591, power: 109, brake: 9.59 },
  police: { grip: 0.88, gripLong: 1.013, rollDeg: 4, steerMax: 0.593, power: 153, brake: 10.01 },
  crossover: { grip: 0.80, gripLong: 0.971, rollDeg: 5.5, steerMax: 0.605, power: 117, brake: 9.59 },
  suv: { grip: 0.76, gripLong: 0.933, rollDeg: 6, steerMax: 0.628, power: 150, brake: 9.21 },
  crewcab: { grip: 0.74, gripLong: 0.933, rollDeg: 6, steerMax: 0.623, power: 150, brake: 9.21 },
  pickup: { grip: 0.74, gripLong: 0.898, rollDeg: 6, steerMax: 0.617, power: 140, brake: 8.87, wheelBase: 3.12 },
  muscle: { grip: 0.95, gripLong: 1.16, rollDeg: 3.5, steerMax: 0.581, power: 222, brake: 11.46 },
  sports: { grip: 1.03, gripLong: 1.282, rollDeg: 2.5, steerMax: 0.582, power: 267, brake: 12.66 },
  convertible: { grip: 0.85, gripLong: 1.014, rollDeg: 4.5, steerMax: 0.589, power: 139, brake: 10.01 },
  minivan: { grip: 0.78, gripLong: 0.971, rollDeg: 5.5, steerMax: 0.636, power: 141, brake: 9.6 },
  van: { grip: 0.72, gripLong: 0.899, rollDeg: 6, steerMax: 0.638, power: 138, brake: 8.88 },
  truck: { grip: 0.62, gripLong: 0.737, rollDeg: 5, steerMax: 0.655, power: 234, brake: 7.28 },
  semi: { grip: 0.55, gripLong: 0.622, rollDeg: 4, steerMax: 0.507, power: 211, brake: 6.14 },
  schoolbus: { grip: 0.52, gripLong: 0.658, rollDeg: 5, steerMax: 0.695, power: 265, brake: 6.5 },
  citybus: { grip: 0.52, gripLong: 0.658, rollDeg: 5, steerMax: 0.602, power: 274, brake: 6.5 },
};
for (const id in CLASS_HANDLING) Object.assign(VEHICLE_SPECS[id], CLASS_HANDLING[id]);
for (const id in VEHICLE_SPECS) Object.assign(VEHICLE_SPECS[id], { lockRate: LOCK_RATE, returnRate: RETURN_RATE });
// The driver's eye of each new body (car frame, the driver on the left),
// from the cabin it is built with (carbody eyePoint; test/carmesh checks).
// B1b moved the compact (hatchback), taxi (midsize body), police (large
// sedan), coupe, supercar (mid-engine) and open convertible cabins.
const FLEET_EYES = {
  compact: [-0.18, 1.13, -0.32],
  midsize: [-0.32, 1.17, -0.34],
  police: [-0.31, 1.19, -0.35],
  taxi: [-0.31, 1.2, -0.34],
  crossover: [-0.22, 1.41, -0.35],
  muscle: [-0.36, 1.1, -0.34],
  sports: [0.27, 0.99, -0.32],
  convertible: [-0.35, 1.12, -0.34],
  minivan: [0.05, 1.44, -0.38],
  van: [0.43, 1.62, -0.41],
  truck: [1.13, 2.08, -0.48],
  semi: [0.29, 2.56, -0.5],
  schoolbus: [4.47, 1.96, -0.53],
  citybus: [4.76, 2.12, -0.57],
  pickup: [0.05, 1.58, -0.39],
};
for (const id in FLEET_EYES) {
  const [x, y, z] = FLEET_EYES[id];
  VEHICLE_SPECS[id].eye = { x, y, z };
}
Object.assign(VEHICLE_SPECS, SERVICE_SPECS, BIKE_SPECS, { police: Object.assign(VEHICLE_SPECS.police, { siren: true }) });

registerSpecialty(VEHICLE_SPECS);

let nextId = 1;

export function createVehicle(specId, x, z, heading = 0, rng = null) {
  const spec = VEHICLE_SPECS[specId] || VEHICLE_SPECS.sedan;
  const color = rng ? rng.pick(spec.colors) : spec.colors[0];
  return {
    id: nextId++,
    kind: 'car',
    spec,
    x, z, heading,
    y: 0, vy: 0, py: 0,
    vx: 0, vz: 0, yawRate: 0, speed: 0, powerSlide: 0, psOn: false,
    steer: 0, steerAngle: 0,
    throttle: 0, brake: 0, handbrake: false,
    boostMeter: 1, boostLevel: 0, boostLock: false, boostOn: false,
    health: spec.health,
    color,
    // Ground following (docs/PLAN_V3.md 2.2 item 5): wheel ground heights
    // (front-right, front-left, rear-right, rear-left), the ground plane's
    // pitch and roll, each wheel's offset from that plane, curb jolts.
    wg: new Float32Array(4), wheelDy: new Float32Array(4), gPitch: 0, gRoll: 0, pgPitch: 0, pgRoll: 0,
    grounded: false, jolt: 0, jolts: 0, joltCool: 0, wade: 0,
    propHits: 0,
    px: x, pz: z, pheading: heading, ppitch: 0, proll: 0,
    roll: 0, pitch: 0, rollV: 0, pitchV: 0, suspension: 0,
    gear: 1, rpm: IDLE, shiftT: 0, sinceShift: 0, spin: 0, revHold: 0,
    accelX: 0, accelY: 0, brakeP: 0, abs: false,
    wheelSpin: 0,
    slip: 0,
    // Arcade (planted model): the handbrake slide asked for (rad, + nose
    // right of the travel), its rate, the time a crash leaves the car loose, and the path curvature
    // the steering has built up (1/m).
    slide: 0, slideV: 0, knock: 0, curv: 0,
    // The feel profile of the car's class (core/feelprofile.js; Arcade, the
    // player's input only) and the drawn drift angle (rad, + nose further
    // into a right turn; the path does not change).
    feel: feelOf(spec), drift: 0, pdrift: 0,
    // Front tire slip as a multiple of its peak (1 = at the grip limit) and
    // how far past the limit the front is pushing (0..1, understeer).
    slipF: 0, push: 0,
    // Real (the player's road model): front and rear slip angles as the
    // tires carry them (rad, relaxed over REAL.relax m of travel), the
    // lateral acceleration the body's roll has passed to the tires (m/s^2),
    // seconds the stability control stays off after the handbrake.
    aF: 0, aR: 0, latT: 0, escOff: 0, esc: 0,
    impact: 0,
    // Contact episodes (core/contact.js, set by the game loop): when the car
    // last touched static geometry / another craft and the hardest hit since.
    touchT: undefined, touchPeak: undefined, rubT: undefined, rubPeak: undefined, wedgeTouchT: 0,
    // Unsticking (stepVehicle): seconds spent pressed slowly against
    // something, and the pushes other cars gave it since its last step.
    grind: 0, pushX: 0, pushZ: 0, unsticks: 0,
    driver: null,
    wrecked: false,
    onFire: false,
    radius: Math.hypot(spec.length / 2, spec.width / 2),
    // Set later by the systems and the renderer (undefined until then, as
    // if absent). Declared here so every car has one object shape: per
    // frame code then reads car fields inline instead of through a
    // generic lookup that boxes each number (docs/PERF.md, 0.12.6).
    controls: undefined, ai: undefined, traffic: undefined, parked: undefined, police: undefined,
    asleep: undefined, mesh: undefined, meshDirty: undefined, lodFar: undefined,
    siren: undefined, role: undefined, officers: undefined, outCool: undefined, occ: undefined,
    occDown: undefined, copsDead: undefined, cop: undefined, onCall: undefined, starter: undefined, arms: undefined,
    // Combat hits and tosses, stunt ramps, wrecks.
    lastHitBy: undefined, lastKind: undefined, combatHit: undefined, hitT: undefined, chainDepth: undefined,
    tossing: undefined, tvy: undefined, tT: undefined, tt: undefined, tRoll: undefined, tPitch: undefined,
    tRollEnd: undefined, tRollAmp: undefined, tPitchAmp: undefined,
    stuntRamp: undefined, rampH: undefined, air: undefined, airPitch: undefined, airRoll: undefined,
    crashWreck: undefined, burning: undefined, burnT: undefined, wreckFade: undefined,
  };
}

// The damage rule (docs/PLAN_V3.md 2.3 item 1): every damageVehicle call
// passes through it, fn(vehicle, amount, kind, source) -> the amount to
// apply. src/systems/combat.js sets it (the "cannot die" floor, Hard mode).
// kind: 'crash' (wall, prop or car contact), 'prop' (shearing a prop),
// or whatever the caller names. null: the amount as given.
let damageRule = null;
export function setDamageRule(fn) {
  damageRule = typeof fn === 'function' ? fn : null;
}
export function getDamageRule() {
  return damageRule;
}

// Returns the damage applied. A car wrecked by a crash (not by fire or a
// weapon) is marked crashWreck: it does not explode.
export function damageVehicle(v, amount, kind = 'crash', source = null) {
  if (!(amount > 0)) return 0;
  if (damageRule) {
    amount = damageRule(v, amount, kind, source);
    if (!(amount > 0)) return 0;
  }
  v.health -= amount;
  if (v.health <= 0) {
    v.health = 0;
    // A burning car finishes by the fire path (blast, parts, hull), not as
    // a crash wreck: it stays unwrecked and the burn step ends it.
    if (v.burning && !v.wrecked) return amount;
    if (!v.wrecked && (kind === 'crash' || kind === 'prop')) v.crashWreck = true;
    v.wrecked = true;
  }
  return amount;
}

// Crash damage starts at 11 mph of closing speed (2.3 item 3).
export const CRASH_MIN = 11 / 2.23694; // m/s
// Shearing a breakable prop: a small fixed knock (Hard mode only, by the rule).
export const PROP_BREAK_DAMAGE = 10;
// Car on car: the lighter car takes at most this much more than an even
// share (and the heavier at least the low share).
export const MASS_SHARE = [0.6, 1.3];

// Damage from a collision with closing speed c (m/s).
// Soft bumps (docs/FEEL.md, core/feelprofile.js CRASH_FEEL): from the 11 mph
// floor to CRASH_SOFT the table's damage is scaled by a share that rises
// from 0 to 1 (a 20 mph bump costs under 1 percent of a sedan, it was 4);
// from CRASH_SOFT up the table is as it was.
export const CRASH_SOFT = CRASH_FEEL.softMph / 2.23694; // m/s
export function impactDamage(c) {
  if (c <= CRASH_MIN) return 0;
  const e = c - CRASH_MIN;
  const full = e * 8 + e * e * 0.15;
  return c >= CRASH_SOFT ? full : full * softShare(c);
}
// A big hit (closing speed, m/s): a dent and a puff of smoke at once.
export const BIG_HIT = CRASH_FEEL.bigMph / 2.23694;
// Bounce off a wall at closing speed c: lively for a bump, dead for a smash;
// a heavy body (over CRASH_FEEL.bounceMass kg) takes a smaller share of the
// extra bounce (a truck thuds, it does not spring back).
export function wallBounce(c, mass = 0) {
  const q = (c / CRASH_FEEL.bounceFade) * (c / CRASH_FEEL.bounceFade);
  const k = mass > CRASH_FEEL.bounceMass ? CRASH_FEEL.bounceMass / mass : 1;
  return 0.2 / (1 + c / 25) + k * CRASH_FEEL.bounce / (1 + q * q);
}

// The body against static shapes is a row of circles of radius width / 2
// along the car, front to rear. Three for a car; a long body (bus, fire
// truck, box truck) gets more, so that no two neighbors are more than
// BODY_GAP radii apart: with three a bus left 2.2 m between its circles,
// where a post or a building's corner went right through its side.
const BODY_GAP = 1.8;
export function bodyCircles(spec) {
  const r = spec.width / 2;
  const half = Math.max(0, spec.length / 2 - r);
  return half > BODY_GAP * r ? 2 * Math.ceil(half / (BODY_GAP * r)) + 1 : 3;
}
// Offset of collision circle i of n (0 the front) along the car.
function circleOffset(spec, i, n = 3) {
  const r = spec.width / 2;
  const half = Math.max(0, spec.length / 2 - r);
  return half - (2 * half * i) / (n - 1);
}

// Move toward target by at most step.
function approach(v, target, step) {
  if (v < target) return Math.min(target, v + step);
  return Math.max(target, v - step);
}

// ---------------------------------------------------------------------
// Tuning constants.
const IDLE = 0.14; // idle rpm as a fraction of the redline
// The player's shifts: this share of the spec's shift time, and this share
// of the drive kept while the clutch is out (traffic: 1 and 0.2), while the
// car turns slower than QUICK_SHIFT_YAW rad/s.
export const QUICK_SHIFT = 0.5, QUICK_SHIFT_DRIVE = 0.55, QUICK_SHIFT_YAW = 0.3;
const RP = 0.75; // rpm fraction where the engine makes its rated power
const NSUB = 3; // tire-dynamics sub-steps per simulation step
const V0 = 4; // m/s: slip angles use at least this speed (low-speed sanity)
const KIN_V = 4; // below this the car blends into a no-slip kinematic model
const ROLL_RES = 0.013; // rolling resistance coefficient
const ABS_K = 0.95; // ABS keeps braking at this share of the tire limit
const HB_K = 0.8; // locked rear tires slide at this share of grip
const LONG_K = 1.08; // tires grip a little more in a straight line than sideways
const COMB = 0.85; // friction ellipse weight of the longitudinal force
const PEDAL_S = 1.0; // brake pedal S-curve strength (see brakePedal); 0 = linear
const BRAKE_BUILD = 9; // brake pressure rise, full pedal per second
const BRAKE_FADE_V = 0.9; // m/s: below this the brake eases off (no stop jerk)
const REV_HOLD = 0.5; // s at rest with the brake held after a stop before reverse
const DRAG_K = 0.16; // aero drag N per (m/s)^2 per m^2 of width times height
const REAR_K = 1.08; // rear tires a little grippier than the front: the car settles at the limit (both modes)
const SCRUB = 0.2; // Arcade: share of the front's cornering drag that slows the car in a turn
const KNOCK_MIN = 3, KNOCK_S = 0.4, KNOCK_PER = 30; // Arcade: a crash over 3 m/s leaves the car loose for up to 0.4 s (closing speed / 30)
const SLIP_QUIET = 0.05, SLIP_FULL = 0.5; // Arcade: rear slip angle (rad) where the squeal starts and where v.slip reaches 1
const HB_SQUEAL = 0.3; // Arcade: v.slip of locked rear wheels with no slide (under the drift score's line)
const ARCADE_ROLL = 1.2; // Arcade: body roll at the grip limit, as a multiple of the class table's roll
const USE_K = 0.95; // Arcade: v.slipF at full input (the front just under its peak, as since task DRIVE)
const COUNTER = 0.7; // Arcade: share of a slide the drawn front wheels steer into
const ASK_V1 = 10, ASK_V2 = 20; // m/s: the full-input ask ramps in between
const ROLL_MAX = 0.16; // rad: steady body roll limit (the heaviest roller, Arcade, at its limit)
// Grip cornering (campaign 3, owner approved for evaluation, off by default):
// the player's Arcade turn keeps its strength (TURN_G) but costs speed the
// way tires do. Lateral acceleration over CORNER_FREE g drags the car back
// by CORNER_DRAG of the excess, so a full-lock corner at 60 mph under full
// power no longer gains speed (it did, 60 to 64 mph in 2 s), and the body
// rolls CORNER_ROLL of the Arcade roll (8 deg was a 3 g turn's lean at
// a road car's roll rate).
const CORNER_FREE = 1.0, CORNER_DRAG = 0.10, CORNER_ROLL = 0.65;
let gripCornering = false;
/** Turns grip cornering on or off for the player's Arcade car; returns the setting. */
export function setGripCornering(on) {
  gripCornering = !!on;
  return gripCornering;
}
export const gripCorneringOn = () => gripCornering;

// Two handling modes, module-wide (every car at once), docs/REVAMP.md 6.3.
// Both modes have the same straight line (power, gears, brakes with ABS,
// traction limits) and the same input. Sim is the single-track tire model
// (the real car's numbers). Arcade (the default, task PLANTED) is a planted
// model: the car goes where the nose points and the nose goes where the
// thumb says; it has no tire state that can let the rear step out.
//
// Arcade rows:
//   planted   the model below (stepVehicle: "Arcade: planted")
//   lat       steady lateral grip as multiples of spec.grip: lat[0] up to
//             latV[0] mph, easing linearly to lat[1] at latV[1] mph and above
//   lockDeg   full-lock wheel angle of every vehicle up to LIGHT_MASS (cars,
//             SUVs, pickups, vans); heavier ones keep their own steerMax
//   lockV     mph: at or below lockV[0] full input is the full lock whatever
//             the grip table says; the bonus fades out by lockV[1]
//   yawTau    s: the yaw rate follows the steering command with this lag
//   plantK    lateral velocity at the rear axle is taken out at up to this
//             multiple of the lateral grip (a hit from the side decays, the
//             car's own cornering never needs more than 1)
//   lockRate / returnRate  the player's steering (controls.steerShape):
//             full locks per second away from / back to the center. AI
//             drivers keep the spec's own rates (their planners are tuned
//             to them).
//   knockTau / knockK  after a crash (v.knock seconds): the yaw lag and the
//             share of plantK kept, so a hit can still push the car a little
//   hbSlide   handbrake: the rear slip angle (rad) full steering asks for;
//             the tail swings out toward it at hbRate (rad/s) from hbV[0]
//             m/s (none) to hbV[1] m/s (all of it)
//   hbCourse  share of the steering's turn the path keeps while sliding
//   hbDrag    extra deceleration at a full slide, as a share of lateral grip
//   hbRec     s: time constant of the recovery after release (the travel
//             lines up with the nose; the nose never swings back), with a
//             floor of hbRecMin rad/s
//   ps*       the power slide (owner 2026-12-09, "steering is not responsive
//             enough, especially at high speed"): the player's hard steer
//             (shaped steer past psIn; 0.7 in 0.25.0, 0.4 in 0.25.2, 0.6 with a smaller, slower slide since 0.31.5) from psV[0] to psV[1] m/s swings the
//             tail out like the handbrake, up to psSlide rad at full input,
//             at psRate rad/s, with no handbrake. While it slides the path
//             turns up to psCourse times the steering's turn (the slide
//             tightens the line) and the car loses psDrag of lateral grip
//             as speed at a full slide. Small inputs (lane changes) never
//             reach it. Recovery as the handbrake's (hbRec). The preset's
//             psK scales the slide (Relaxed 0: none).
//
// Sim rows (unchanged since HANDLE and DRIVE):
//   lat       1 (the table's skidpad g)
//   cal       tire friction over that steady grip
//   fall      tire force sag past the peak slip
//   ask       share of lateral grip that full steering input asks for (1.15:
//             past the limit the front pushes wide with tire noise)
//   use       share of the front tire's peak force full input uses
//   yawK / yawFirm  light yaw damper gains (under / over rotating)
//   squeal    tire squeal onset in multiples of the peak slip
const HANDLING = {
  arcade: {
    planted: true, lat: [1.6, 1.25], latV: [35, 75], lockDeg: 40, lockV: [15, 25], yawTau: 0.04, plantK: 2,
    lockRate: 18, returnRate: 16, knockTau: 0.08, knockK: 0.45,
    hbSlide: 0.6, hbRate: 2.2, hbV: [3, 8], hbCourse: 0.85, hbDrag: 0.3, hbRec: 0.12, hbRecMin: 0.5,
    psIn: 0.6, psV: [23, 30], psSlide: 0.17, psRate: 1.2, psCourse: 1.15, psDrag: 0.55,
  },
  sim: {
    planted: false, lat: [1.0, 1.0], latV: [30, 60], cal: [1.04, 1.04], fall: 0.2, ask: 1.15, use: 1.15, yawK: 1.2, yawFirm: 3, squeal: 0.9,
  },
};
// Arcade punch (owner 2026-12-27, the card "Make cars accelerate quicker than real life in Arcade
// handling?": "Much quicker, about 70 percent"; on 0.58.92: "going at full speed feels like you're
// going slow"). The player's own car in Arcade (the same test as the class feel: the player's input,
// not a service vehicle) drives 1.7 times as hard in the forward gears, and its driven tires hold
// 1.7 times the pull, so a front-drive sedan does not just spin its wheels. The sedan reaches 60
// mph in 4.3 s (7.0 on the real-car table) and 80 in 6.9 (11.8); the sports car 1.8 and 2.9. Top
// speeds, brakes, cornering, Sim, traffic, police and every AI driver are untouched: their figures
// stay the table's (handlingbands.js REFERENCE, which the tests still hold them to).
// It is a straight-line pull: it fades with the steering wheel, to nothing at `steer` (0.8 of the
// wheel) and in any slide, so cornering under power is as approved (test/grip-cornering.test.js).
export const ARCADE_PUNCH = Object.freeze({ force: 1.7, grip: 1.7, steer: 0.8 });
// Corner hold (owner 2026-12-27 "when I turn it should turn a lot more", 2026-12-28 "Car handling is still a
// major issue"). With the gas held, the way a phone is driven, a full-wheel right-angle turn carried the car
// 15 m sideways from 40 mph and 19 m from 60 (it gained speed in the corner), and a street is 10 to 12 m
// wide. From `from` of the wheel the engine lets go and the tires take speed off, up to `g` at the stop,
// down to `v` m/s: the player's Arcade car only, forward, not on the handbrake. A bench that measures the
// turn at a held speed switches it off with controls.cornerHold === false.
export const CORNER_HOLD = { from: 0.6, v: 11.5, g: 0.85, ease: 4 };
// The power slide's way in (owner 2026-12-31, the card "Smooth the sudden jump in turning past two thirds of
// the wheel?": "Smooth the jump"). The slide still grows at up to the handling table's psRate, but no faster
// than `k` a second of what is left to its ask plus `min` rad/s, nor than `kIn` a second of what it has
// grown plus `in` rad/s, so it starts and arrives without a step in the turn. The slide's size, and so the full-wheel turn, are unchanged.
export const PS_EASE = Object.freeze({ k: 12, min: 0.1, kIn: 30, in: 0.25 });
export function cornerHoldShare(as) {
  const C = CORNER_HOLD;
  if (as <= C.from) return 0;
  const t = as >= 1 ? 1 : (as - C.from) / (1 - C.from);
  return t * t * (3 - 2 * t);
}
let handlingMode = 'arcade';
let H = HANDLING.arcade;
const FALL = HANDLING.sim.fall; // Sim: tire force falls this much past the peak slip
// Real (owner 2026-12-10: "doesn't feel like a real car ... feels like a
// joke"): the player's own four-wheel car runs a road-car model, every
// other car (traffic, police, the service vehicles, bikes) stays on
// Arcade, so the AI planners keep the car they were tuned on. See REAL.
let realMode = false;

// Pick the handling for every car: 'arcade' (default in the module),
// 'real' (the player's car on the road model, the rest Arcade) or 'sim'.
// Anything else means 'arcade'.
export function setHandlingMode(mode) {
  handlingMode = mode === 'sim' || mode === 'real' ? mode : 'arcade';
  realMode = handlingMode === 'real';
  H = HANDLING[realMode ? 'arcade' : handlingMode];
  return handlingMode;
}

export function getHandlingMode() {
  return handlingMode;
}

// Handling presets (docs/PLAN_V3.md 2.4 item 5, the Handling lab):
// settings.handlingPreset, 'standard' (default, the target of task PLANTED),
// 'relaxed' (gentler: less of Arcade's grip gain, slower steering, more
// roll) or 'sharp' (quicker steering and more lock, less roll). Module-wide
// like the mode; on top of either mode. The one table and the active name
// live in core/handlingpreset.js (PRESET_VALUES, read here every step
// through presetValues()).
export const HANDLING_PRESETS = PRESETS;
// Pick the preset for every car; anything else means 'standard'.
export function setHandlingPreset(name) {
  return setActivePreset(name);
}
export function getHandlingPreset() {
  return activePreset();
}
// A copy of a preset's row (tests, the lab).
export function presetParams(name) {
  return Object.assign({}, presetValues(validPreset(name)));
}
// Full-lock wheel angle at walking pace in the current mode under the
// preset: the spec's own, at least the preset's floor, and in Arcade at
// least the mode's lock (plus the preset's lockAdd) for every vehicle up to
// LIGHT_MASS.
export const LIGHT_MASS = 3000; // kg
export function steerMaxOf(spec) {
  const pv = presetValues();
  let deg = pv.lockDeg;
  if (H.planted && spec.mass <= LIGHT_MASS && H.lockDeg + pv.lockAdd > deg) deg = H.lockDeg + pv.lockAdd;
  const lockMin = (deg * Math.PI) / 180;
  return spec.steerMax > lockMin ? spec.steerMax : lockMin;
}

// The mode's steady lateral grip as a multiple of spec.grip at speed u
// (m/s): Arcade 1.6 up to 35 mph, easing to 1.25 at 75 mph (the preset
// keeps its gainK share of the gain above 1); Sim 1.
const MPH = 2.23694;
export const SERVICE_GAIN = 5 / 12;
export const LAT_V1 = HANDLING.arcade.latV[0] / MPH, LAT_V2 = HANDLING.arcade.latV[1] / MPH;
function latRamp(u) {
  const au = u < 0 ? -u : u;
  const v1 = H.latV[0] / MPH, v2 = H.latV[1] / MPH;
  return au <= v1 ? 0 : au >= v2 ? 1 : (au - v1) / (v2 - v1);
}
export function gripFactor(u = 0) {
  const f = H.lat[0] + (H.lat[1] - H.lat[0]) * latRamp(u);
  return H.planted ? 1 + (f - 1) * presetValues().gainK : f;
}

// Steady lateral grip (g) of a spec at speed u in the current mode: what a
// skidpad run on full input measures above town speeds (dry, the preset's
// grip included). In Arcade at town speeds a full lock can ask a little
// more (arcadeLatA).
export function lateralGrip(spec, u = 0) {
  let f = gripFactor(u);
  // The four tall service vehicles (docs/REVAMP.md 6.11) keep 5/12 of
  // Arcade's gain (1.25 in town, 1.10 at speed, as before task PLANTED):
  // with more their inner wheels would lift (test SV-H3).
  if (H.planted && spec.service) f = 1 + (f - 1) * SERVICE_GAIN;
  return f * spec.grip * presetValues().gripK;
}

// Arcade: the lateral acceleration (m/s^2) full input gives at speed au
// when the lock does not limit it: the grip curve, and at or below
// lockV[0] whatever the full lock takes (so the car always uses its whole
// lock in town), that bonus fading out by lockV[1].
function arcadeLatA(spec, au, kLock) {
  let a = lateralGrip(spec, au) * G;
  const v1 = H.lockV[0] / MPH, v2 = H.lockV[1] / MPH;
  if (au < v2) {
    const aLock = kLock * v1 * v1;
    if (aLock > a) a += (aLock - a) * (au <= v1 ? 1 : (v2 - au) / (v2 - v1));
  }
  return a;
}
// Arcade: path curvature (1/m) of full input at speed au: the full lock,
// or the turn the lateral grip allows.
function arcadeK(spec, au) {
  const kLock = Math.tan(steerMaxOf(spec)) / spec.wheelBase;
  if (au <= H.lockV[0] / MPH) return kLock;
  const k = arcadeLatA(spec, au, kLock) / (au * au);
  return k < kLock ? k : kLock;
}

// Arcade, the player's turn (task GRIP, owner round 6: "still too loose,
// especially at high speed; a fully rotated wheel barely changed the
// trajectory"). The player's steering (controls.steerShape) is a yaw-rate
// command: full input asks yaw rate = playerLatG * g / speed (path
// curvature = that over the speed), steer s asks s times it (linear), the
// curvature reached with the planted 0.04 s lag; at walking pace it is the
// whole lock. AI drivers keep arcadeK (their planners were tuned on it)
// and so do the four tall service vehicles (their rollover tests).
// TURN_G: knots (mph, g) of a car's full-input lateral acceleration, eased
// (owner 2026-12-09, "turning still sucks, especially at high speed": was
// 2.0 / 2.3 / 2.6 / 2.6 / 2.3 / 2.0, now the turn stays hard up to top speed)
// between knots (smoothstep) and held flat past the ends.
export const TURN_G = [[20, 2.3], [35, 2.8], [55, 3.2], [110, 3.4], [130, 3.2], [160, 3.0]];
// Tall bodies would roll over long before a low car slides: the turn is
// scaled by the static stability factor (track / (2 * cg height)), 1 from
// TALL_SSF[0] up, TALL_K[0] at TALL_SSF[1], never under TALL_K[1]
// (SUV and pickup about 0.81, the van and box truck 0.65).
export const TALL_SSF = [1.45, 1.3], TALL_K = [0.8, 0.65];
// Grippier cars (the sports cars) turn up to TURN_GRIP_MAX times harder:
// spec.grip over TURN_GRIP_REF, at least 1.
export const TURN_GRIP_REF = 0.82, TURN_GRIP_MAX = 1.1;
// Owner 2026-12-28: "the car either turns really really fast so you can't really control it or it turns slow.
// So you can't make the turn and you run into a wall ... like the steering motor is broken". The full wheel
// turned the car 150 degrees a second at 20 mph, 97 at 40 and 82 at 60: the same thumb move was a spin in town
// and a wide arc two seconds of gas later. The player's full wheel now turns the car at most TURN_YAW_MAX rad/s
// (103 degrees a second), so from 15 to 60 mph it is within a quarter of the same rate, and CORNER_HOLD brings
// the speed down to where that rate is a street corner.
export const TURN_YAW_MAX = 1.8;
function turnTable(mph) {
  const T = TURN_G;
  if (mph <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++) {
    if (mph <= T[i][0]) {
      const t = (mph - T[i - 1][0]) / (T[i][0] - T[i - 1][0]);
      return T[i - 1][1] + (T[i][1] - T[i - 1][1]) * t * t * (3 - 2 * t);
    }
  }
  return T[T.length - 1][1];
}
export function tallK(spec) {
  const ssf = (spec.width - 0.25) / (2 * spec.height * 0.36);
  if (ssf >= TALL_SSF[0]) return 1;
  const k = 1 - (1 - TALL_K[0]) * (TALL_SSF[0] - ssf) / (TALL_SSF[0] - TALL_SSF[1]);
  return k > TALL_K[1] ? k : TALL_K[1];
}
// The player's full-input lateral acceleration (g) at speed u, dry, in
// Arcade (the preset's turnK and gripK in): at least what the AI's turn
// gives. Sim, and the service vehicles: lateralGrip.
export function playerLatG(spec, u = 0) {
  const au = u < 0 ? -u : u;
  if (!H.planted || spec.service) return lateralGrip(spec, au);
  const kLock = Math.tan(steerMaxOf(spec)) / spec.wheelBase;
  const base = arcadeLatA(spec, au, kLock) / G;
  const pv = presetValues();
  const gk = spec.grip / TURN_GRIP_REF;
  let g = turnTable(au * MPH) * (gk < 1 ? 1 : gk > TURN_GRIP_MAX ? TURN_GRIP_MAX : gk) * tallK(spec) * pv.turnK * pv.gripK * turnShare(feelOf(spec), au * MPH);
  if (g < base) g = base;
  // The full wheel never spins the car faster than TURN_YAW_MAX (see there): under about 45 mph that is the limit.
  const gy = TURN_YAW_MAX * au / G;
  return g < gy || au <= H.lockV[0] / MPH ? g : gy;
}
function playerK(spec, au, aLat) {
  const kLock = Math.tan(steerMaxOf(spec)) / spec.wheelBase;
  if (au <= H.lockV[0] / MPH) return kLock;
  const k = aLat / (au * au);
  return k < kLock ? k : kLock;
}
// Path curvature (1/m) the player's full input gives at speed u (what
// fullLockCurvature is for the AI); steer s gives s times it in Arcade.
export function playerLockCurvature(spec, u) {
  if (realMode && !spec.service && spec.body !== 'bike') return realLockCurvature(spec, u);
  if (!H.planted || spec.service) return fullLockCurvature(spec, u);
  const au = u < 0 ? -u : u;
  return playerK(spec, au, playerLatG(spec, au) * G);
}

// ---- Real: the player's road car (owner 2026-12-10, "the steering, the
// handling, the way it grips to the road doesn't feel like a real car").
// A two-axle tire model like Sim's, with what Arcade's planted model has
// none of:
//   gripK      lateral grip over the class table (sedan about 1.3 g, the
//              sports car 1.6 g: sticky game tires, not Arcade's 3 g yaw
//              command; 1.1 in 0.39.0 felt like it would not turn)
//   lockDeg    full lock (deg) of every car up to LIGHT_MASS, as Arcade
//   kinV       m/s: under this the car blends into the no-slip model (town
//              turns answer at once)
//   apF / apR  peak slip angles (rad) of light cars; heavy ones a little
//              softer (+heavyAp). The front peaks later: gentle understeer.
//   fall       share of the tire force lost in a full slide past the peak
//   relax      m of travel over which a tire builds its slip angle
//              (relaxation length): the turn-in has a short, physical lag
//   loadSens   each tire's grip lost per (share of load over its static
//              share) squared summed over the axle: weight thrown onto the
//              outside tires buys less grip than the inside ones lose
//   rollFront  front share of the roll stiffness: the front axle carries
//              more of the cornering load transfer, so it lets go first
//   latLag     1/s: the load transfer follows the body roll, not the
//              steering, so a quick flick bites before the weight arrives
//   ask        share of the front's peak full input asks at speed (a little
//              past it: at the limit the nose pushes wide, it never spins)
//   lockRate / returnRate  the hand on the wheel: shares of the speed's
//              lock per second away from / back to center (smoothed input)
//   escK       stability control: yaw damping (1/s) when the car rotates
//              past what the wheels ask; off with the handbrake and for
//              escHold s after it, so a handbrake slide stays the player's
//   rearKeep   the rear tires' drive and brake never take more than this
//              share of their friction circle while they corner (traction
//              control and brake distribution): a lift or a stab of the
//              brake mid-corner tucks the nose in, it never spins the car
//              and escBetaK (1/s^2) per rad of body slip past escBeta
//   turnK      1/s: turn-in help, the yaw pulled toward the wheels' ask
//              (within the grip) when the car turns less than asked
//   counter    share of the body slip past betaAllow (rad) the front
//              wheels steer into on their own (a driver's quick hands)
//   squeal     tire noise from this multiple of the peak slip
//   rollK / pitchK  body roll and dive/squat over the class table, drawn
//   rollHz / rollZeta  the body's spring: frequency and damping ratio
//   cornerIn / cornerR / cornerUse / cornerDecel / cornerV0  corner assist
//              (owner 2026-12-10 "turn the wheel all the way, still can't
//              clear the corner"): past cornerIn of the wheel the car
//              holds the speed at which the asked turn fits in the grip
//              (full wheel: a cornerR m radius at cornerUse of the grip).
//              Over it the gas is cut and the speed scrubs off at up to
//              cornerDecel g (not through the tires, so the nose keeps
//              its bite); under it the gas only tops the speed up to it.
//              Off with the handbrake, below cornerV0 m/s and for
//              controls.cornerAssist === false (the bench's tire runs).
//   cityGrip / cityV0 / cityV1  town grip (owner 2026-12-10 "need to turn
//              on a dime"): cityGrip more grip up to cityV0 m/s, fading
//              out by cityV1 (the highway keeps the road car's numbers)
//   hbYaw / hbV / hbK  handbrake pivot: with the handbrake on, the nose is
//              pulled (hbK 1/s) toward steer * hbYaw rad/s of yaw, full
//              from hbV m/s down to a crawl, so a handbrake flick at
//              town speed swings the car round on the spot
export const REAL = Object.freeze({
  gripK: 1.6, apF: 0.11, apR: 0.095, heavyAp: 0.02, fall: 0.12, relax: 0.3, lockDeg: 40, kinV: 7, loadSens: 0.15, rollFront: 0.6, latLag: 8,
  ask: 1.04, turnK: 8, lockRate: 14, returnRate: 16, escK: 15, escBeta: 0.08, escBetaK: 40, rearKeep: 0.2, escHold: 0.8, counter: 0.6, betaAllow: 0.06, squeal: 0.85,
  rollK: 0.95, pitchK: 1, rollHz: 1.35, rollZeta: 0.42,
  cornerIn: 0.55, cornerR: 3.5, cornerUse: 0.85, cornerDecel: 1.1, cornerV0: 4,
  cityGrip: 0.6, cityV0: 13.5, cityV1: 25,
  hbYaw: 3, hbV: 6, hbK: 10,
});
// Is the Real road model driving this car? Only the player's four-wheel car
// (controls flagged steerShape), never a service vehicle or a bike.
export function isRealCar(spec, controls) {
  return realMode && !!controls && !!controls.steerShape && !spec.service && spec.body !== 'bike';
}
// Steady lateral grip (g) of a spec on the Real model, dry, preset in.
// Town speeds (owner 2026-12-10 "turn on a dime"): the game's tires grip
// REAL.cityGrip more up to cityV0 m/s, fading out by cityV1, so full wheel
// in the city pivots tight while the highway keeps the road car.
export function realGrip(spec, u = 0) {
  const au = u < 0 ? -u : u;
  const k = au <= REAL.cityV0 ? 1 : au >= REAL.cityV1 ? 0 : (REAL.cityV1 - au) / (REAL.cityV1 - REAL.cityV0);
  return spec.grip * REAL.gripK * presetValues().gripK * (1 + REAL.cityGrip * k);
}
// The Real full lock (rad) at walking pace: the car's own, or the preset's floor.
export function realLockMax(spec) {
  const pv = presetValues();
  const deg = Math.max(pv.lockDeg, spec.mass <= LIGHT_MASS ? REAL.lockDeg + pv.lockAdd : 0);
  const lockMin = (deg * Math.PI) / 180;
  return spec.steerMax > lockMin ? spec.steerMax : lockMin;
}
// Front wheel angle (rad, signed) of a steer share s at speed u on the
// Real model: the geometric angle of the share s of the grip-limited turn
// (asking REAL.ask of the grip at full input) plus the slip angles the
// tires need for it (front at s * ask of its peak, rear at its share),
// scaled into the lock where the lock, not the grip, is the limit (town
// speeds: then the angle is the plain share of the lock).
function realAngleAbs(spec, au, q) {
  const d = derive(spec);
  const aLim = realGrip(spec, au) * G;
  const apF = REAL.apF + (d.heavy ? REAL.heavyAp : 0), apR = REAL.apR + (d.heavy ? REAL.heavyAp : 0);
  const yF = q * REAL.ask;
  const xF = yF <= 1 ? 1 - Math.sqrt(1 - yF) : 1 + 2 * (yF - 1);
  const yR = Math.min(0.99, q / REAR_K);
  const xR = 1 - Math.sqrt(1 - yR);
  // Below KIN_V the tires barely slip: the slip part fades in with speed.
  const slipW = au <= REAL.kinV ? 0 : au >= REAL.kinV + 4 ? 1 : (au - REAL.kinV) / 4;
  return Math.atan(d.L * q * REAL.ask * aLim / Math.max(au * au, 1)) + slipW * (apF * xF - apR * xR);
}
export function realSteerAngle(spec, u, s) {
  const au = u < 0 ? -u : u;
  const q = s < 0 ? (s < -1 ? 1 : -s) : s > 1 ? 1 : s;
  const smax = realLockMax(spec);
  const full = realAngleAbs(spec, au, 1);
  const ang = full > smax ? realAngleAbs(spec, au, q) * smax / full : realAngleAbs(spec, au, q);
  return s < 0 ? -ang : ang;
}
// Path curvature (1/m) full input gives on the Real model at speed u: the
// grip's turn, or the lock's at town speeds. The thumb driver and the
// stability control read it.
export function realLockCurvature(spec, u) {
  const au = u < 0 ? -u : u;
  const kLock = Math.tan(realLockMax(spec)) / derive(spec).L;
  const kGrip = realGrip(spec, au) * G / Math.max(au * au, 1);
  return kGrip < kLock ? kGrip : kLock;
}
// Real tire curve: x = slip / peak slip, rises as tire() does, sags toward
// (1 - REAL.fall) past the peak (a road tire lets go gently).
function realTire(x) {
  const ax = x < 0 ? -x : x;
  const y = ax < 1 ? ax * (2 - ax) : 1 - REAL.fall * (1 - Math.exp(-(ax - 1) * 1.4));
  return x < 0 ? -y : y;
}

// Normalized engine torque, peak around 60% of the redline.
function torque(r) {
  const t = (r - 0.6) / 0.45;
  return 1 - 0.3 * t * t;
}

// Saturating tire curve: x = slip / peak slip. Rises linearly, peaks at
// x = 1, then sags toward (1 - FALL) in a full slide.
function tire(x) {
  const ax = x < 0 ? -x : x;
  let y;
  if (ax < 1) y = ax * (2 - ax);
  else y = 1 - FALL * (1 - Math.exp(-(ax - 1) * 1.4));
  return x < 0 ? -y : y;
}

// Brake pedal to share of the full brake: a gentle S that is exact at 0,
// half and full (half pedal is half the stop, test B1) and a little
// firmer in the first half of the travel, where drivers and the AI trim
// their speed. Strictly rising. Every brake input (player and AI) goes
// through it; it replaces the traffic brake gain scale (docs/REVAMP.md 6.3,
// pinned by BRAKE_PEDAL_S in handlingbands.js).
export function brakePedal(p) {
  const x = p < 0 ? 0 : p > 1 ? 1 : p;
  return x + PEDAL_S * x * (1 - x) * (1 - 2 * x);
}

// The tire curve of the current mode (tests and tools).
export function tireCurve(x) {
  return tire(x);
}

// A copy of a mode's handling row (tests and tools).
export function handlingParams(mode) {
  return Object.assign({}, HANDLING[mode === 'sim' ? 'sim' : 'arcade']);
}

// Per-spec derived constants, computed once.
const derivedCache = new WeakMap();
function derive(s) {
  let d = derivedCache.get(s);
  if (d) return d;
  const L = s.wheelBase;
  const cgF = clamp(s.cgFront || 0.55, 0.3, 0.7);
  const N = clamp(Math.round(s.gears || 5), 1, 8);
  const vRed = new Float64Array(N + 1);
  const v1 = Math.min(s.firstGear || s.maxSpeed * 0.33, s.maxSpeed);
  const ratio = N > 1 ? Math.pow(s.maxSpeed / v1, 1 / (N - 1)) : 1;
  for (let g = 1; g <= N; g++) vRed[g] = v1 * Math.pow(ratio, g - 1);
  vRed[N] = s.maxSpeed; // top speed is the redline in top gear
  vRed[0] = s.reverseSpeed;
  const drive = s.drive === 'rwd' || s.drive === 'awd' ? s.drive : 'fwd';
  const heavy = s.mass > 3000;
  d = {
    heavy, track: Math.max(0.8, s.width - 0.25),
    L, a: L * (1 - cgF), b: L * cgF, cgF, N, vRed, drive,
    frontDrive: drive === 'fwd' ? 1 : drive === 'awd' ? 0.4 : 0,
    iz: s.mass * (s.length * s.length + s.width * s.width) / 12 * 0.9,
    h: s.cgHeight > 0 ? s.cgHeight : s.height * 0.36, // center of gravity height (a spec may give its own: a bike's frame is tall, its mass low)
    P: (s.power || 100) * 1000,
    kd: DRAG_K * s.width * s.height, // aero drag N per (m/s)^2
    lockRate: s.lockRate > 0 ? s.lockRate : 3.3,
    returnRate: s.returnRate > 0 ? s.returnRate : 4.2,
    apF: heavy ? 0.15 : 0.13, // peak slip angles (rad); softer front = understeer
    apR: heavy ? 0.13 : 0.115,
    shiftTime: heavy ? 0.45 : drive === 'rwd' && s.power > 200 ? 0.16 : 0.22,
    betaAllow: drive === 'rwd' ? 0.16 : 0.08, // body slip the assist allows
    // Longitudinal tire friction (brakes, traction): the class's own, or
    // a little above the lateral grip.
    muLong: s.gripLong > 0 ? s.gripLong : s.grip * LONG_K,
    // Body roll (rad) per m/s^2 of lateral acceleration: rollDeg at the
    // car's real grip (Sim's limit), else 4.2 degrees per g.
    rollPerA: s.rollDeg > 0 && s.grip > 0 ? (s.rollDeg * Math.PI / 180) / (s.grip * G) : 0.0075,
  };
  derivedCache.set(s, d);
  return d;
}

// Steering lock at speed u, as the geometric wheel angle whose kinematic
// curvature tan(angle) / L is the steady path curvature full input gives:
// at walking pace the true lock `steerMax` (the same in both modes), above
// that the angle that asks for `ask` of the lateral grip, so full input
// never simply spins the car. `steer` (-1..1, from the player or an AI
// planner) is a share of it: a planner that wants a path curvature k sends
// atan(k * wheelBase) / steerLock(spec, u) and gets about k (test A1). The
// real wheel angle adds the tires' slip angles (steerAngle).
export function steerLock(spec, u) {
  return steerGeo(spec, u, 1);
}

// The share of lateral grip full input asks for at speed au: the mode's
// `ask` from ASK_V2 up, 1.00 at ASK_V1 and below (town speeds steer
// linearly in both modes; Sim's extra lock that scrubs and runs wide is a
// thing of real speed).
function askAt(au) {
  if (H.ask === 1) return 1;
  const k = au <= ASK_V1 ? 0 : au >= ASK_V2 ? 1 : (au - ASK_V1) / (ASK_V2 - ASK_V1);
  return 1 + (H.ask - 1) * k;
}
// The share of the front tire's peak full input uses at speed au: the
// mode's `use` where it is under 1 (Arcade, at every speed); where it is
// over 1 (Sim) it ramps in with the ask.
function useAt(au) {
  if (H.use <= 1) return H.use;
  return askAt(au) * H.use / H.ask;
}

// The geometric wheel angle of the whole grip-limited turn at speed au
// asking `ask` of the lateral grip: the angle whose kinematic curvature
// tan(angle) / L is that turn (task DRIVE: the atan keeps a town-speed
// turn from asking a few percent more than the grip).
function geoAngle(d, spec, au, ask) {
  return Math.atan(d.L * ask * lateralGrip(spec, au) * G / Math.max(au * au, 1));
}

// Wheel angle for a share q of the grip-limited turn at this speed: the
// geometric angle q * geo (geo: the whole grip-limited turn, asking `ask`
// of the grip) plus the slip angles the tires need for that share of grip
// on the curve tireCurve (front at q * use of its peak, rear at the share
// its extra REAR_K grip leaves).
function gripAngle(d, geo, use, q) {
  const yF = q * use;
  const xF = yF < 1 ? 1 - Math.sqrt(1 - yF) : yF;
  const yR = Math.min(1, q * Math.min(1, use) / REAR_K);
  const xR = 1 - Math.sqrt(1 - yR);
  return q * geo + d.apF * xF - d.apR * xR;
}
// The share of the grip-limited turn that full lock reaches: 1 when the
// grip, not the lock, is the limit.
function lockShare(d, geo, use, smax) {
  if (gripAngle(d, geo, use, 1) <= smax) return 1;
  let lo = 0, hi = 1;
  for (let i = 0; i < 14; i++) {
    const m = (lo + hi) / 2;
    if (gripAngle(d, geo, use, m) > smax) hi = m;
    else lo = m;
  }
  return lo;
}
// Speed band over which a lock-limited turn goes from the plain share of
// the lock (walking pace, kinematic) to the share of the turn that lock
// reaches (the tires' slip angles counted, so the curvature stays linear in
// the input: accuracy test A1 for the long trucks in Arcade's town grip).
const LOCK_V1 = KIN_V, LOCK_V2 = KIN_V + 4;
function lockBlend(au) {
  return au <= LOCK_V1 ? 0 : au >= LOCK_V2 ? 1 : (au - LOCK_V1) / (LOCK_V2 - LOCK_V1);
}

// Front wheel angle for a steer share s (-1..1) at speed u. At walking
// pace s * steerMax. Above that the angle is built so the steady path
// curvature is the share s of the full-lock curvature (accuracy test A1):
// gripAngle of the share s of the turn full input gives (all of the
// grip-limited turn, or the part of it the lock reaches).
export function steerAngle(spec, u, s) {
  // Arcade: the geometric angle (a planted car has no slip angles to add).
  if (H.planted) return steerGeo(spec, u, s < -1 ? -1 : s > 1 ? 1 : s);
  const d = derive(spec);
  const au = u < 0 ? -u : u;
  const as = s < 0 ? -s : s > 1 ? 1 : s;
  const ask = askAt(au), use = useAt(au);
  const geo = geoAngle(d, spec, au, ask);
  const smax = steerMaxOf(spec);
  const q = lockShare(d, geo, use, smax);
  let ang;
  if (q === 1) ang = gripAngle(d, geo, use, as);
  else {
    const w = lockBlend(au);
    ang = w * gripAngle(d, geo, use, as * q) + (1 - w) * as * smax;
  }
  return s < 0 ? -ang : ang;
}

// Path curvature (1/m) that full input gives at speed u in a steady turn:
// steer s gives about s times it (test A1). For planners and drivers that
// want a curvature rather than a wheel angle.
export function fullLockCurvature(spec, u) {
  return Math.tan(steerGeo(spec, u, 1)) / derive(spec).L;
}

// The geometric part of that angle (what the stability assist steers the
// yaw rate toward, and what steerLock reports).
function steerGeo(spec, u, s) {
  const d = derive(spec);
  const au = u < 0 ? -u : u;
  if (H.planted) return s * Math.atan(d.L * arcadeK(spec, au));
  const ask = askAt(au);
  const geo = geoAngle(d, spec, au, ask);
  const smax = steerMaxOf(spec);
  const q = lockShare(d, geo, useAt(au), smax);
  if (q === 1) return s * geo;
  const w = lockBlend(au);
  return s * (w * q * geo + (1 - w) * smax);
}

// Player input shaping by speed (task DRIVE, docs/REVAMP.md 6.3): the
// player's steer x (-1..1) becomes sign(x) * |x|^e, the exponent rising
// smoothly from 1 at SHAPE_V1 (15 mph) to SHAPE_EXP (1.2; task PLANTED,
// was 1.8, which felt vague near the center) at SHAPE_V2 (70 mph), times
// the preset's shapeK on the rise. Small thumb moves give small lane
// corrections on the highway, full input is still full lock, and the
// response stays monotonic (no dead zone). Only controls flagged
// `steerShape` (the player's input, src/core/input.js) are shaped; the AI
// planners send a share of the lock and get it unchanged.
export const SHAPE_V1 = 15 / 2.23694, SHAPE_V2 = 70 / 2.23694, SHAPE_EXP = 1.2;
// Task GRIP (deliberate): in Arcade the exponent is the preset's arcShape
// at 70 mph (Standard 1.4: the 2.6 g full turn with fine highway
// corrections; Sharp 1.2 (linear until 2026-12-09); Relaxed 1.6, the gentler curve); Sim keeps
// SHAPE_EXP times shapeK.
export function steerShapeExp(u) {
  if (realMode) return 1; // Real: the player's input is linear (see stepVehicle)
  const au = u < 0 ? -u : u;
  const t = au <= SHAPE_V1 ? 0 : au >= SHAPE_V2 ? 1 : (au - SHAPE_V1) / (SHAPE_V2 - SHAPE_V1);
  const pv = presetValues();
  const rise = H.planted ? pv.arcShape - 1 : (SHAPE_EXP - 1) * pv.shapeK;
  return rise === 0 ? 1 : 1 + rise * t * t * (3 - 2 * t);
}
export const MID = [0.25, 0.6];
// Off since 0.31.5 (owner 2026-12-09: "trigger happy and impossible to control" at high speed): the
// catch-up made a half wheel turn almost as a linear wheel, on top of the 34 degree wheel.
export const MID_ON = false;
// The middle of the wheel lifted (owner 2026-12-25, on the card after "steering and response especially at
// higher speeds needs work": "Answers too little"). At 100 mph half a wheel turned the sedan 7 degrees in half
// a second against 18 at 40 mph. From LIFT[0] of the input the curve leaves the speed exponent e and by LIFT[1]
// follows the gentler 1 + (e - 1) * LIFT_K (Standard 1.12 for 1.4), so half a wheel sends 0.46 instead of 0.38
// (9 degrees; the linear half wheel of 0.31.4, 12 degrees on a shorter wheel, was "trigger happy"). Under
// LIFT[0] nothing changes: the thumb's own tremor stays as small as before, which is why the 30-seed lane
// change (test/thumb-driver.test.js) still settles with one overshoot at most; a plain exponent of 1.15 for
// the whole wheel overshot twice in one seed in ten. Full input is full lock as before.
export const LIFT_ON = true, LIFT = [0.1, 0.4], LIFT_K = 0.3;
export function shapeSteerBySpeed(x, u) {
  const e = steerShapeExp(u);
  if (e === 1 || x === 0) return x;
  const ax = x < 0 ? -x : x;
  const a1 = ax > 1 ? 1 : ax;
  let y = Math.pow(a1, e);
  // Arcade: the soft center is for small corrections only; from MID[0] the
  // turn catches up with the thumb and is linear again by MID[1].
  if (H.planted && MID_ON && a1 > MID[0]) {
    const t = a1 >= MID[1] ? 1 : (a1 - MID[0]) / (MID[1] - MID[0]);
    y += (a1 - y) * t * t * (3 - 2 * t);
  }
  if (H.planted && LIFT_ON && a1 > LIFT[0]) {
    const t = a1 >= LIFT[1] ? 1 : (a1 - LIFT[0]) / (LIFT[1] - LIFT[0]);
    y += (Math.pow(a1, 1 + (e - 1) * LIFT_K) - y) * t * t * (3 - 2 * t);
  }
  return x < 0 ? -y : y;
}

// The input that shapeSteerBySpeed turns into y at speed u (for a driver who knows the car: the thumb driver
// of the tests, planners). Bisection on the rising curve; not for per-frame use.
export function unshapeSteerBySpeed(y, u) {
  const ay = y < 0 ? -y : y;
  if (ay >= 1) return y < 0 ? -1 : 1;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (shapeSteerBySpeed(mid, u) < ay) lo = mid; else hi = mid;
  }
  return y < 0 ? -(lo + hi) / 2 : (lo + hi) / 2;
}

// `lockRate` full locks per second, toward it at `returnRate`, and through
// the center at the return rate first when the target is on the other side.
export function steerToward(cur, target, lockRate, returnRate, dt) {
  if (cur === target || !(dt > 0)) return cur;
  const away = cur === 0 ? true : cur > 0 ? target > cur : target < cur;
  if (away) return approach(cur, target, lockRate * dt);
  // Toward the center: stop at the target if it is on the same side.
  const stop = target * cur > 0 ? target : 0;
  const need = cur > stop ? cur - stop : stop - cur;
  const step = returnRate * dt;
  if (step <= need) return cur > stop ? cur - step : cur + step;
  if (stop === target) return target;
  // Crossed the center: spend the rest of the step at the lock rate.
  return approach(0, target, lockRate * (step - need) / returnRate);
}

const MAX_SUBSTEP_MOVE = 0.3; // meters per collision sub-step
// Unsticking (owner report 0.18.0, Ocean Drive: a car pressed against a
// parked car touched it on every step at 0 mph): the player's car held
// against the same thing under GRIND_V for GRIND_T s with the gas or the
// brake on is pushed UNSTICK_D m out along the contact's normal and given
// UNSTICK_V m/s away from it, a small bounce, instead of grinding there.
export const GRIND_V = 1.0, GRIND_T = 0.5, UNSTICK_D = 0.12, UNSTICK_V = 1.0;
// The pushes of this step's contacts (summed in contact()): their sum and
// the sum of their lengths (a car squeezed between two opposite faces has
// no way out by a push: the sum is small against the lengths).
let CN_X = 0, CN_Z = 0, CN_L = 0;

export const REST_V = 0.3; // m/s: an empty car this slow is at rest (game.js puts it to sleep near here)
export const PARK_BRAKE = 1; // the brake share an empty parked car holds
export function stepVehicle(v, controls, dt, world) {
  const s = v.spec;
  const d = derive(s);
  v.px = v.x;
  v.pz = v.z;
  v.pheading = v.heading;
  v.ppitch = v.pitch;
  v.proll = v.roll;
  const hitBefore = v.impact;
  v.impact = 0;
  if (!(dt > 0)) return;

  let steerIn = 0, throttle = 0, brake = 0, handbrake = false, wantBoost = false;
  if (controls) {
    steerIn = clamp(+controls.steer || 0, -1, 1);
    // Real: linear (the grip-limited lock already narrows with speed; owner 04:20 UTC "steering is fucked again").
    if (controls.steerShape && !isRealCar(s, controls)) steerIn = shapeSteerBySpeed(steerIn, v.vx * Math.cos(v.heading) + v.vz * Math.sin(v.heading));
    throttle = clamp(+controls.throttle || 0, 0, 1);
    brake = clamp(+controls.brake || 0, 0, 1);
    handbrake = !!controls.handbrake;
    wantBoost = !!controls.boost;
  }
  // An empty parked car (parked.js, garages: v.parked until somebody drives it) stands in
  // park: struck, it is shoved and its locked wheels stop it within a few car lengths
  // (the owner, 2026-12-28: "once you hit a car it keeps rolling ... it was initially
  // in park so it should move but stay in park"; a rear hit at 40 mph rolled it 52 m).
  // So does any car nobody is in once it has come to rest (the one you got out of, one a
  // carjacker left): v.atRest holds until somebody is at the wheel again. A car you jump
  // out of at speed still rolls on to its stop first.
  if (controls || v.driver || v.ai) v.atRest = false;
  else if (v.vx * v.vx + v.vz * v.vz < REST_V * REST_V) v.atRest = true;
  const inPark = !controls && !v.tossing && (!!v.parked || !!v.atRest); // (a blast throws it freely)
  if (inPark) brake = PARK_BRAKE;
  if (v.wrecked) throttle = 0;
  // An empty shared reserve (systems/fuel.js): the car crawls, no boost.
  // A loaned car whose time is up (systems/loaner.js) limps the same way until it is pulled over.
  if (v.fuelLimp || v.loanLimp) {
    throttle = Math.abs(v.speed || 0) < LIMP_SPEED ? Math.min(throttle, 0.4) : 0;
    wantBoost = false;
  }
  v.throttle = throttle;
  v.brake = inPark ? 0 : brake; // (no brake lights on a car nobody is in)
  v.handbrake = handbrake;
  // Boost (docs: src/entities/boost.js): more engine force and a higher
  // redline while the meter lasts. Grip, steering and brakes are untouched.
  stepBoost(v, wantBoost && throttle > 0.02 && brake < 0.02 && !handbrake && v.gear >= 1 && !v.wrecked, dt);
  const bLevel = v.boostLevel;
  const topK = 1 + CAR_BOOST.top * bLevel;

  const wx = world && world.weather;
  const rain = wx ? wx.rain || 0 : 0;
  const wet = wetGrip(rain);
  let ch = Math.cos(v.heading), sh = Math.sin(v.heading);
  const vf0 = v.vx * ch + v.vz * sh;
  const planted = H.planted;
  const real = isRealCar(s, controls);
  const m = s.mass, mg = m * G, mu = d.muLong * wet, muLat = (real ? realGrip(s, vf0) : lateralGrip(s, vf0) * (planted ? 1 : H.cal[0])) * wet, fLat = wetUnderSteer(rain);
  const avf0 = Math.abs(vf0);
  if (v.slide === undefined) { v.slide = 0; v.slideV = 0; v.knock = 0; }
  if (!(v.curv === v.curv)) v.curv = 0; // also undefined
  if (!(v.drift === v.drift)) v.drift = 0; // also undefined
  if (v.knock > 0) v.knock = Math.max(0, v.knock - dt);
  if (hitBefore > KNOCK_MIN) v.knock = Math.max(v.knock, Math.min(KNOCK_S, hitBefore / KNOCK_PER));

  // ---- Steering: one rate limit, steer is a share of the lock. The car's
  // lockRate / returnRate; in Arcade the player's own quicker rates (the
  // thumb, not the car, sets the pace; AI planners keep the spec's).
  const pv = presetValues();
  const quick = planted && controls && controls.steerShape && !real;
  // Arcade, the player (task GRIP): a yaw-rate command, linear in steer.
  const turn = quick && !s.service;
  // The class feel (core/feelprofile.js): the player's car in Arcade only.
  const F = turn ? v.feel || feelOf(s) : null;
  if (real) v.steer = steerToward(v.steer, steerIn, REAL.lockRate * pv.lockK, REAL.returnRate * pv.returnK, dt);
  else v.steer = steerToward(v.steer, steerIn, (quick ? H.lockRate * (F ? F.steerK : 1) : d.lockRate) * pv.lockK, (quick ? H.returnRate : d.returnRate) * pv.returnK, dt);
  const aTurn = turn ? playerLatG(s, vf0) * G : 0;
  const kTurn = turn ? playerK(s, Math.abs(vf0), aTurn) : 0;
  const deltaGeo = real ? Math.atan(d.L * v.steer * realLockCurvature(s, vf0)) : turn ? Math.atan(d.L * v.steer * kTurn) : steerGeo(s, vf0, v.steer);
  let delta = real ? realSteerAngle(s, vf0, v.steer) : turn ? deltaGeo : steerAngle(s, vf0, v.steer);
  // Real: the stability control's clock, and the hands catching a slide
  // (the front wheels turn toward the travel by REAL.counter of the body
  // slip at the rear axle past betaAllow), never with the handbrake on.
  if (real) {
    if (handbrake) v.escOff = REAL.escHold;
    else if (v.escOff > 0) v.escOff = Math.max(0, v.escOff - dt);
    if (!handbrake && avf0 > KIN_V) {
      const vl0 = -v.vx * sh + v.vz * ch, beta = Math.atan2(vl0 - d.b * v.yawRate, avf0); // the rear axle's slip (a tight turn's own geometry is not a slide)
      const ex = beta > REAL.betaAllow ? beta - REAL.betaAllow : beta < -REAL.betaAllow ? beta + REAL.betaAllow : 0;
      if (ex !== 0) { const lim = realLockMax(s); delta = clamp(delta + REAL.counter * ex, -lim, lim); }
    }
  }
  v.steerAngle = delta;
  const cd = Math.cos(delta), sd = Math.sin(delta);
  // Real corner assist (see REAL.cornerIn): the speed the asked turn fits.
  let assistF = 0;
  v.cornerAssist = 0;
  if (real && !handbrake && !v.wrecked && vf0 > REAL.cornerV0 && controls.cornerAssist !== false) {
    const q = v.steer < 0 ? -v.steer : v.steer;
    if (q > REAL.cornerIn) {
      const w = (q - REAL.cornerIn) / (1 - REAL.cornerIn);
      const vC = Math.sqrt(muLat * fLat * G * REAL.cornerUse * REAL.cornerR / w);
      if (vf0 > vC) {
        throttle = 0;
        assistF = m * G * REAL.cornerDecel * Math.min(1, (vf0 - vC) / 2) * w;
        v.cornerAssist = w;
      } else if (throttle > 0) throttle *= clamp((vC - vf0) / 2, 0, 1);
    }
  }

  // ---- Gearbox (automatic). Reverse engages from near standstill; after
  // a stop under brake the car first holds still for REV_HOLD seconds.
  if (brake > 0.02 && vf0 > 0.8) v.revHold = REV_HOLD;
  else if (brake <= 0.02) v.revHold = 0;
  else if (v.revHold > 0 && avf0 < 0.12) v.revHold = Math.max(0, v.revHold - dt);
  const wantReverse = brake > 0.02 && throttle <= 0.02 && vf0 < 0.8 && !v.wrecked && !(v.revHold > 0) && !inPark; // a car in park holds, it never backs up
  // The player's car shifts quicker and keeps more drive through a shift
  // (owner, 0.58.24 "sluggish": a 0.22 s cut to a fifth of the drive at
  // every upshift read as the car hesitating). Traffic keeps the spec's,
  // and so does a car turning (a slide's recovery keeps its gentle shift,
  // test/feel.test.js rear looseness: no snap back).
  const quickShift = !!(controls && controls.steerShape) && Math.abs(v.yawRate || 0) < QUICK_SHIFT_YAW;
  const shiftTime = quickShift ? d.shiftTime * QUICK_SHIFT : d.shiftTime;
  if (v.gear === 0) {
    if (throttle > 0.02 && vf0 > -0.5) { v.gear = 1; v.shiftT = shiftTime; v.sinceShift = 0; }
  } else if (wantReverse && vf0 < 0.3) {
    v.gear = 0;
    v.shiftT = shiftTime;
    v.sinceShift = 0;
  }
  v.sinceShift += dt;
  if (v.shiftT > 0) v.shiftT = Math.max(0, v.shiftT - dt);
  if (v.gear >= 1) {
    // Far over the redline (spawned moving, towed): pick a gear at once.
    while (v.gear < d.N && avf0 > d.vRed[v.gear] * topK * 1.04) v.gear++;
    const rw = avf0 / (d.vRed[v.gear] * topK);
    const rUp = throttle > 0.02 ? 0.62 + 0.33 * throttle : 0.97; // no upshifts when coasting
    const rDown = brake > 0.02 ? 0.36 : 0.28 + 0.27 * throttle;
    if (v.shiftT === 0) {
      if (v.gear < d.N && rw > rUp && v.sinceShift > 0.3) {
        v.gear++;
        v.shiftT = shiftTime;
        v.sinceShift = 0;
      } else if (v.gear > 1 && rw < rDown && v.sinceShift > 0.6) {
        v.gear--;
        v.shiftT = shiftTime * 0.6;
        v.sinceShift = 0;
      }
    }
  }
  const gear = v.gear;
  const vRed = d.vRed[gear] * topK;
  const rWheel = avf0 / vRed;

  // ---- Engine: torque at the current revs, clutch slip when pulling away.
  const reversing = gear === 0;
  const pedal = inPark ? 0 : reversing ? (wantReverse || (brake > 0.02 && vf0 < 0.8) ? brake : 0) : throttle; // a car left in reverse is in park too
  let rEng = rWheel > IDLE ? rWheel : IDLE;
  if ((gear <= 1) && pedal > 0.02) rEng = Math.max(rEng, IDLE + 0.42 * pedal);
  if (handbrake && throttle > 0.02) rEng = IDLE + 0.8 * throttle; // clutch in, free revs
  // The share of the Arcade punch now: all of it with the wheel straight, none from ARCADE_PUNCH.steer
  // of the wheel or in a slide, so a corner under power, the handbrake turn and the power slide drive
  // as they did (the cornering scrub still takes speed off a full-lock turn).
  let punch = 0;
  if (turn && !reversing && v.slide === 0) { // forward gears only: reverse keeps its pull and its tire hold
    const as = v.steer < 0 ? -v.steer : v.steer;
    punch = as >= ARCADE_PUNCH.steer ? 0 : 1 - as / ARCADE_PUNCH.steer;
  }
  // Corner hold: its share now (nothing under CORNER_HOLD.v, so a full-lock U-turn pulls away as before).
  const hold = turn && !reversing && !handbrake && vf0 > CORNER_HOLD.v && controls.cornerHold !== false ? cornerHoldShare(v.steer < 0 ? -v.steer : v.steer) * Math.min(1, (vf0 - CORNER_HOLD.v) / CORNER_HOLD.ease) : 0;
  let driveF = 0;
  if (pedal > 0.02 && !handbrake && !v.wrecked) {
    const limiter = clamp((1 - rWheel) / 0.035, 0, 1);
    driveF = pedal * torque(Math.min(rEng, 1)) * d.P * (1 + (CAR_BOOST.force - 1) * bLevel) / (RP * vRed) * limiter;
    // Arcade punch: the player's own car pulls harder than the real-car table (ARCADE_PUNCH).
    driveF *= (1 + (ARCADE_PUNCH.force - 1) * punch) * (1 - hold);
    if (reversing) driveF *= -0.8;
    if (v.shiftT > 0) driveF *= quickShift ? QUICK_SHIFT_DRIVE : 0.2; // torque dip while the clutch is out
    // Damage costs power (core/wear.js powerShare): none above 60 percent
    // health, then falling to a quarter less at 15 percent. Never a stop.
    if (v.health < s.health * POWER_FROM) driveF *= powerShare(v.health / s.health);
    // Wading: the water takes most of the drive away (followGround stops
    // the car going deeper than BOG_DEPTH; it can still back out).
    if (v.wade > 0) driveF *= 1 - 0.7 * v.wade;
  }
  // Engine braking at the driven wheels when off the pedal.
  let engBrake = 0;
  // The automatic's converter lets go once the brake is on, so the pedal
  // alone sets the deceleration (half pedal is half the stop).
  if (pedal <= 0.02 && brake <= 0.02 && rWheel > 0.18 && !handbrake) engBrake = m * (0.45 + 1.1 * Math.min(rWheel, 1.1));
  if (v.wrecked) engBrake += m * 2;
  // Rolling to a halt with nothing driving: drivetrain drag at crawl speed.
  const coast = pedal <= 0.02 && avf0 < 4 ? m * 0.9 : 0;

  // Throttle while rolling backwards in a forward gear acts as a brake;
  // so does the held brake while the car waits before reverse.
  let brakeReq = 0;
  if (!reversing && brake > 0.02 && (vf0 > 0.8 || v.revHold > 0)) brakeReq = brake;
  if (throttle > 0.02 && vf0 < -0.5) brakeReq = Math.max(brakeReq, throttle);
  if (v.wrecked && brake > 0.02) brakeReq = Math.max(brakeReq, brake);
  if (inPark) brakeReq = brake; // whichever way it was shoved
  // Hydraulic build-up: the pedal pressure rises over ~0.11 s, the same
  // linear pedal in both modes (half pedal is half the deceleration).
  v.brakeP = approach(v.brakeP, brakePedal(brakeReq), BRAKE_BUILD * dt);
  const brakeF = v.brakeP * m * s.brake * wetBrake(rain);

  // ---- Tire dynamics in sub-steps.
  const h = dt / NSUB;
  const a = d.a, b = d.b, L = d.L;
  let spinMax = 0, absOn = false, slideF = 0, slideR = 0, hbSlide = 0;
  let sumAx = 0, sumAy = 0;
  // Arcade: the turn the steering asks (curvature), the lateral
  // acceleration the road gives now, how hard the rear axle is held in
  // line, and the yaw lag (a crash loosens both for v.knock seconds).
  const kGeo = Math.tan(deltaGeo) / L, sinGeo = Math.abs(Math.sin(deltaGeo));
  const aCap = planted ? (turn ? aTurn : arcadeLatA(s, avf0, Math.tan(steerMaxOf(s)) / L)) * wet * fLat : 0;
  const plantA = planted ? Math.max(muLat * G, turn ? aTurn * wet : 0) * H.plantK * (v.knock > 0 ? H.knockK : 1) : 0;
  const kYaw = planted ? 1 - Math.exp(-h / (v.knock > 0 ? H.knockTau : F ? F.yawTau : H.yawTau)) : 0;
  // The power slide's ask (rad, toward the steering's side): the player in
  // Arcade, hard steer at speed, no handbrake, not knocked, not wrecked.
  let psAsk = 0;
  if (turn && pv.psK > 0 && !handbrake && !v.wrecked && !(v.knock > 0) && vf0 > H.psV[0]) {
    const as = v.steer < 0 ? -v.steer : v.steer;
    if (as > H.psIn) {
      const q = ((as - H.psIn) / (1 - H.psIn)) * Math.min(1, (vf0 - H.psV[0]) / (H.psV[1] - H.psV[0]));
      psAsk = (v.steer < 0 ? -H.psSlide : H.psSlide) * pv.psK * (F ? powerSlideShare(s) : 1) * q * wet;
    }
  }
  v.powerSlide = psAsk;
  // v.psOn: the slide now on the car is the power slide's (through its
  // recovery); the handbrake takes it over.
  if (psAsk !== 0) v.psOn = true;
  else if (handbrake || v.slide === 0) v.psOn = false;
  const scrubK = SCRUB * (F ? F.scrubK : 1), hbAsk = F ? F.hbSlide : H.hbSlide, hbRate = F ? F.hbRate : H.hbRate, hbRec = F ? F.hbRec : H.hbRec;
  const punchGrip = 1 + (ARCADE_PUNCH.grip - 1) * punch; // the driven tires hold the extra pull
  for (let k = 0; k < NSUB; k++) {
    ch = Math.cos(v.heading);
    sh = Math.sin(v.heading);
    const vf = v.vx * ch + v.vz * sh;
    const vl = -v.vx * sh + v.vz * ch;
    let r = v.yawRate;
    const avf = vf < 0 ? -vf : vf;
    // Loads with longitudinal weight transfer (from last sub-step's accel):
    // brakes and traction see it in both modes.
    const dFz = m * v.accelX * d.h / L;
    const fzF = clamp(mg * d.cgF - dFz, 0.2 * mg, 0.85 * mg);
    const fzR = mg - fzF;
    const capF = mu * fzF, capR = mu * fzR; // longitudinal limits

    // Longitudinal forces per axle (along each wheel), friction limited.
    // The brake force is shared by axle load (brake force distribution),
    // so ABS holds both axles near their limit together. The same in both
    // modes: Arcade and Sim share the straight line.
    const sgn = vf > 0 ? 1 : vf < 0 ? -1 : 0;
    const fade = Math.min(1, avf / BRAKE_FADE_V);
    const resist = brakeF * fade;
    const shareF = fzF / mg;
    const dF = driveF * d.frontDrive, dR = handbrake ? 0 : driveF - dF;
    let fxF = dF - sgn * (resist * shareF + engBrake * d.frontDrive * fade);
    let fxR = handbrake ? 0 : dR - sgn * (resist * (1 - shareF) + engBrake * (1 - d.frontDrive) * fade);
    const roll = (ROLL_RES * mg + coast) * Math.min(1, avf / 0.5) * sgn;
    // Traction limit for driving wheels, ABS for braking ones.
    const tracF = dF !== 0 && fxF * dF > 0, tracR = dR !== 0 && fxR * dR > 0;
    const limF = tracF ? capF * punchGrip : capF * ABS_K;
    const limR = tracR ? capR * punchGrip : capR * ABS_K;
    if (Math.abs(fxF) > limF) {
      if (tracF) spinMax = Math.max(spinMax, Math.abs(fxF) / limF - 1);
      else absOn = true;
      fxF = fxF > 0 ? limF : -limF;
    }
    if (Math.abs(fxR) > limR) {
      if (tracR) spinMax = Math.max(spinMax, Math.abs(fxR) / limR - 1);
      else absOn = true;
      fxR = fxR > 0 ? limR : -limR;
    }
    const spd = Math.hypot(vf, vl);
    const drag = d.kd * spd;

    if (real) {
      // ---- Real: the road car. Loads: longitudinal transfer as above,
      // lateral transfer per axle from the body's lagged lateral
      // acceleration, each axle's grip lost to load sensitivity.
      const ay = v.latT;
      const tF = clamp(m * ay * d.h / d.track * REAL.rollFront / (0.5 * fzF), -0.95, 0.95);
      const tR = clamp(m * ay * d.h / d.track * (1 - REAL.rollFront) / (0.5 * fzR), -0.95, 0.95);
      const capLF = muLat * fLat * fzF * (1 - REAL.loadSens * tF * tF);
      const capLR = muLat * REAR_K * fzR * (1 - REAL.loadSens * tR * tR);
      const apF = REAL.apF + (d.heavy ? REAL.heavyAp : 0), apR = REAL.apR + (d.heavy ? REAL.heavyAp : 0);
      // Slip angles: the kinematic angle each axle sees, carried by the
      // tire over its relaxation length.
      const vlf = vl + a * r;
      const vpar = vf * cd + vlf * sd;
      const vperp = -vf * sd + vlf * cd;
      const aFk = Math.atan(vperp / Math.max(Math.abs(vpar), V0));
      const vlr = vl - b * r;
      const aRk = Math.atan(vlr / Math.max(avf, V0));
      const rk = Math.min(1, (avf > 2 ? avf : 2) * h / REAL.relax);
      v.aF += (aFk - v.aF) * rk;
      v.aR += (aRk - v.aR) * rk;
      // Stability control: damp the yaw past what the wheels ask (over-rotation only).
      let escMz = 0;
      if (!handbrake && !(v.escOff > 0) && avf > KIN_V && !v.wrecked) {
        const yLim = muLat * G * 1.05 / avf;
        const yawRef = clamp(vf * Math.tan(deltaGeo) / L, -yLim, yLim);
        const eY = r - yawRef;
        if (eY * r > 0 && (r < 0 ? -r : r) > (yawRef < 0 ? -yawRef : yawRef)) {
          escMz = -d.iz * REAL.escK * eY;
          v.esc = 1;
        } else if (eY !== 0 && (v.aR < 0 ? -v.aR : v.aR) < 0.8 * apR) {
          // Turn-in help: the nose is pulled toward what the wheels ask
          // (within the grip), so a thumb turn answers in about 0.1 s.
          // Never while the rear tires are near their limit, eased off under the brake (the rear is light then).
          escMz = -d.iz * REAL.turnK * (1 - 0.8 * v.brakeP) * eY;
        }
        // And the body slip past escBeta (the tail on its way out): turn the nose back toward the travel.
        const beta = Math.atan2(vlr, avf);
        const bx = beta > REAL.escBeta ? beta - REAL.escBeta : beta < -REAL.escBeta ? beta + REAL.escBeta : 0;
        if (bx !== 0) { escMz += d.iz * REAL.escBetaK * bx; v.esc = 1; }
      }
      if (handbrake && !v.wrecked && avf > 0.3) {
        const rT = v.steer * REAL.hbYaw * Math.min(1, avf / REAL.hbV) * (vf < 0 ? -1 : 1);
        escMz += d.iz * REAL.hbK * (rT - r);
      }
      const uF = fxF / capF;
      const latF = capLF * Math.sqrt(Math.max(0.05, 1 - COMB * uF * uF));
      const xF = v.aF / apF;
      const fyF = -latF * realTire(xF);
      const ffx = fxF * cd - fyF * sd;
      const ffy = fxF * sd + fyF * cd;
      slideF = Math.max(slideF, Math.abs(xF));
      let frx, fry;
      if (handbrake) {
        const sp = Math.hypot(vf, vlr);
        const mag = HB_K * muLat * fzR * Math.min(1, sp / 0.5);
        frx = sp > 1e-6 ? -vf / sp * mag : 0;
        fry = sp > 1e-6 ? -vlr / sp * mag : 0;
        if (sp > hbSlide) hbSlide = sp;
      } else {
        const xR = v.aR / apR;
        const yR = realTire(xR < 0 ? -xR : xR);
        // Traction control and brake distribution: the rear tires keep the
        // cornering force they are using; drive or brake only takes what
        // the friction circle leaves (so a lift, a stab of the brake or
        // full power mid-corner tucks the nose in, it never spins the car).
        const room = capR * Math.sqrt(Math.max(REAL.rearKeep, 1 - yR * yR));
        let fxr = fxR;
        if (fxr > room) fxr = room;
        else if (fxr < -room) fxr = -room;
        const uR = fxr / capR;
        const latR = capLR * Math.sqrt(Math.max(0.05, 1 - COMB * uR * uR));
        fry = -latR * realTire(xR);
        frx = fxr;
        slideR = Math.max(slideR, Math.abs(xR));
      }
      const fx = ffx + frx - drag * vf - roll - (vf > 0 ? assistF : 0);
      const fy = ffy + fry - drag * vl;
      const mz = a * ffy - b * fry + escMz;
      const ax = fx / m, ayN = fy / m;
      sumAx += ax;
      sumAy += ayN;
      v.accelX += (ax - v.accelX) * Math.min(1, 25 * h);
      v.vx += (ax * ch - ayN * sh) * h;
      v.vz += (ax * sh + ayN * ch) * h;
      v.yawRate = clamp(v.yawRate + mz / d.iz * h, -4, 4);
      v.heading = angleDiff(v.heading + v.yawRate * h, 0);
      // Walking pace: blend into the kinematic (no side slip) model.
      // (Not under the handbrake: the locked rear slides, the pivot stays.)
      const blend = handbrake ? clamp(avf / 0.8, 0, 1) : clamp((avf - 0.5) / (REAL.kinV - 0.5), 0, 1);
      if (blend < 1) {
        ch = Math.cos(v.heading);
        sh = Math.sin(v.heading);
        const nf = v.vx * ch + v.vz * sh;
        let nl = -v.vx * sh + v.vz * ch;
        const rkin = nf * Math.tan(delta) / L;
        const lk = b * rkin;
        v.yawRate = rkin + (v.yawRate - rkin) * blend;
        nl = approach(nl, lk + (nl - lk) * blend, muLat * G * h * 1.5);
        v.vx = nf * ch - nl * sh;
        v.vz = nf * sh + nl * ch;
        v.aF *= blend;
        v.aR *= blend;
      }
      continue;
    }

    if (planted) {
      // ---- Arcade: planted. The nose follows the steering (yaw rate =
      // speed times the curvature asked, within what the road gives, with a
      // short lag) and the travel follows the nose (the rear axle's
      // sideways velocity is taken out). Power and brakes act along the
      // car only: nothing here can rotate it or let the tail step out. The
      // one slide is the handbrake's, asked for by the player (v.slide).
      const r0 = r;
      const aLat = vf * r;
      let fx = fxF * cd + fxR - drag * vf - roll; // the front axle pushes and brakes along its wheels
      if (handbrake) fx -= sgn * HB_K * muLat * fzR * Math.min(1, avf / 0.5); // locked rear wheels
      // Cornering scrub, and the drag of a slide (tires going sideways).
      fx -= sgn * m * (scrubK * (aLat < 0 ? -aLat : aLat) * sinGeo + (psAsk !== 0 ? H.psDrag : H.hbDrag) * muLat * G * Math.abs(Math.sin(v.slide)));
      if (hold > 0) fx -= m * hold * CORNER_HOLD.g * G;
      if (gripCornering && turn) {
        const over = (aLat < 0 ? -aLat : aLat) - CORNER_FREE * G;
        if (over > 0) fx -= sgn * m * CORNER_DRAG * over;
      }
      const ax = fx / m;
      sumAx += ax;
      sumAy += aLat;
      v.accelX += (ax - v.accelX) * Math.min(1, 25 * h);
      const nf = vf + ax * h;
      const anf = nf < 0 ? -nf : nf;
      const rLim = aCap / (anf > 1 ? anf : 1);
      let rRef = clamp(nf * kGeo, -rLim, rLim);
      // The handbrake slide: the tail swings out toward the steering's
      // side (the nose turns in by the slide's rate); with the handbrake
      // off it comes back by the travel lining up with the nose.
      let slideV = 0;
      if (handbrake || v.slide !== 0 || psAsk !== 0) {
        const as = v.slide < 0 ? -v.slide : v.slide;
        let next;
        if (handbrake) {
          const hk = v.wrecked ? 0 : clamp((nf - H.hbV[0]) / (H.hbV[1] - H.hbV[0]), 0, 1);
          next = approach(v.slide, v.steer * hbAsk * hk, hbRate * h);
          rRef *= H.hbCourse;
        } else if (psAsk !== 0 && psAsk * v.slide >= 0) {
          // The power slide: out toward the ask, back toward it (no snap)
          // when the thumb eases off part way.
          const grow = (psAsk < 0 ? -psAsk : psAsk) > as;
          // Growing, it eases in to the ask (PS_EASE): at the flat psRate a small slide was reached in one
          // step, and the nose, which turns in by the slide's rate, snapped over a degree in that one frame
          // each time the wheel passed psIn, and the turn dropped by as much the step a big slide arrived.
          const left = (psAsk < 0 ? -psAsk : psAsk) - as;
          const growRate = grow ? Math.min(H.psRate, PS_EASE.k * left + PS_EASE.min, PS_EASE.kIn * as + PS_EASE.in) : 0;
          next = approach(v.slide, psAsk, (grow ? growRate : Math.max(as / hbRec, H.hbRecMin)) * h);
          // The slide tightens the line, by its share of the full slide.
          const k = 1 + (H.psCourse - 1) * Math.min(1, as / H.psSlide);
          rRef = clamp(nf * kGeo * k, -rLim * k, rLim * k);
        } else next = approach(v.slide, 0, Math.max(as / hbRec, H.hbRecMin) * h);
        if ((next < 0 ? -next : next) > as) slideV = (next - v.slide) / h;
        v.slide = next;
        if (next === 0) v.psOn = false;
      }
      // The curvature follows the steering with the yaw lag; the yaw rate
      // is the speed times it at once (wheels roll: pulling away on lock
      // turns the car from the first meter). Yaw from outside (a crash)
      // is what the car turns beyond that; it decays with the same lag.
      const kick = (r - (vf * v.curv + v.slideV)) * (1 - kYaw);
      v.curv += ((anf > 0.3 ? rRef / nf : kGeo) - v.curv) * kYaw;
      r = clamp(nf * v.curv + slideV + kick, -4, 4);
      v.slideV = slideV;
      v.yawRate = r;
      v.heading = angleDiff(v.heading + r * h, 0);
      ch = Math.cos(v.heading);
      sh = Math.sin(v.heading);
      // The old velocity seen from the turned nose: the rear axle's
      // sideways part of it is what the tires take out.
      const want = nf > 0 ? -Math.tan(v.slide) * nf : 0;
      const w = approach(-v.vx * sh + v.vz * ch - b * r0, want, plantA * h);
      const nl = w + b * r;
      v.vx = nf * ch - nl * sh;
      v.vz = nf * sh + nl * ch;
      const use = rLim > 0 ? (r < 0 ? -r : r) / rLim : 0;
      if (use > slideF) slideF = use;
      if (handbrake && avf > hbSlide) hbSlide = avf;
      continue;
    }

    // ---- Sim: the single-track tire model.
    // The lateral balance sees all of the weight transfer.
    const capLF = muLat * fLat * fzF, capLR = muLat * REAR_K * fzR; // lateral limits
    // A light yaw damper toward the steering's intent, firmer when over-rotating.
    let assistMz = 0;
    if (!handbrake && avf > 4 && !v.wrecked) {
      let yawRef = vf * Math.tan(deltaGeo) / L;
      const yLim = muLat * G / Math.max(avf, 1);
      yawRef = clamp(yawRef, -yLim, yLim);
      const eY = r - yawRef;
      const firm = eY * r > 0 && Math.abs(r) > Math.abs(yawRef) ? H.yawFirm : H.yawK;
      assistMz -= d.iz * firm * eY;
    }

    // Front axle: slip angle between wheel heading and contact velocity.
    const vlf = vl + a * r;
    const vpar = vf * cd + vlf * sd;
    const vperp = -vf * sd + vlf * cd;
    const alphaF = Math.atan(vperp / Math.max(Math.abs(vpar), V0));
    const uF = fxF / capF;
    const latF = capLF * Math.sqrt(Math.max(0.05, 1 - COMB * uF * uF));
    const xF = alphaF / d.apF;
    const fyF = -latF * tire(xF);
    const ffx = fxF * cd - fyF * sd;
    const ffy = fxF * sd + fyF * cd;
    slideF = Math.max(slideF, Math.abs(xF));

    // Rear axle: normal tire, or locked by the handbrake (sliding friction).
    const vlr = vl - b * r;
    let frx, fry;
    if (handbrake) {
      const sp = Math.hypot(vf, vlr);
      const mag = HB_K * muLat * fzR * Math.min(1, sp / 0.5);
      if (sp > 1e-6) {
        frx = -vf / sp * mag;
        fry = -vlr / sp * mag;
      } else {
        frx = 0;
        fry = 0;
      }
      hbSlide = Math.max(hbSlide, sp);
    } else {
      const alphaR = Math.atan(vlr / Math.max(avf, V0));
      const uR = fxR / capR;
      const latR = capLR * Math.sqrt(Math.max(0.05, 1 - COMB * uR * uR));
      const xR = alphaR / d.apR;
      fry = -latR * tire(xR);
      frx = fxR;
      slideR = Math.max(slideR, Math.abs(xR));
    }

    // Aero drag along the velocity.
    const fx = ffx + frx - drag * vf - roll;
    const fy = ffy + fry - drag * vl;
    const mz = a * ffy - b * fry + assistMz;

    const ax = fx / m, ay = fy / m;
    sumAx += ax;
    sumAy += ay;
    v.accelX += (ax - v.accelX) * Math.min(1, 25 * h);
    v.vx += (ax * ch - ay * sh) * h;
    v.vz += (ax * sh + ay * ch) * h;
    v.yawRate = clamp(v.yawRate + mz / d.iz * h, -4, 4);
    v.heading = angleDiff(v.heading + v.yawRate * h, 0);

    // Low speed: blend into a kinematic (no side slip) model.
    const blend = clamp((avf - 0.5) / (KIN_V - 0.5), 0, 1);
    if (blend < 1) {
      ch = Math.cos(v.heading);
      sh = Math.sin(v.heading);
      const nf = v.vx * ch + v.vz * sh;
      let nl = -v.vx * sh + v.vz * ch;
      const rk = nf * Math.tan(delta) / L;
      const lk = b * rk;
      v.yawRate = rk + (v.yawRate - rk) * blend;
      nl = approach(nl, lk + (nl - lk) * blend, muLat * G * h * 1.5);
      v.vx = nf * ch - nl * sh;
      v.vz = nf * sh + nl * ch;
    }
  }

  // Strong wind nudges light cars sideways (zero in calm air).
  if (wx && wx.wind > 5 && !v.wrecked) {
    windPush(wx.wind, wx.windDir || 0, lightnessOfMass(m), world.time || 0, WIND);
    v.vx += WIND.x * dt;
    v.vz += WIND.z * dt;
  }

  // Never past the top speed or the reverse limit.
  ch = Math.cos(v.heading);
  sh = Math.sin(v.heading);
  let vf = v.vx * ch + v.vz * sh;
  const vl = -v.vx * sh + v.vz * ch;
  const vfc = clamp(vf, -s.reverseSpeed, s.maxSpeed * topK * wetTopSpeed(rain));
  // Come to a clean rest when nothing drives the car.
  const driving = driveF !== 0;
  if (!driving && Math.abs(vfc) < 0.12 && Math.abs(vl) < 0.12 && (Math.abs(v.yawRate) < 0.08 || Math.abs(vf) < 0.02)) {
    vf = 0;
    v.yawRate = 0;
    v.vx = 0;
    v.vz = 0;
  } else if (vfc !== vf) {
    vf = vfc;
    v.vx = vf * ch - vl * sh;
    v.vz = vf * sh + vl * ch;
  }
  const axAvg = sumAx / NSUB, ayAvg = sumAy / NSUB;
  v.accelY = ayAvg;
  // Real: the load transfer follows the body; v.esc fades after the control lets go.
  if (real) {
    v.latT += (ayAvg - v.latT) * Math.min(1, REAL.latLag * dt);
    v.esc = v.esc > 0 ? Math.max(0, v.esc - 4 * dt) : 0;
  } else { v.latT = 0; v.aF = 0; v.aR = 0; v.esc = 0; }
  v.abs = absOn;

  // Revs (smoothed so the engine note does not jump).
  let rTarget = rEng;
  if (v.shiftT > 0) rTarget = Math.max(IDLE, Math.abs(vf) / vRed);
  rTarget = Math.min(1, rTarget + Math.min(0.15, spinMax * 0.3));
  v.rpm = clamp(v.rpm + (rTarget - v.rpm) * Math.min(1, 14 * dt), 0, 1);
  v.spin = clamp(spinMax * 2, 0, 1);

  // ---- Body motion: damped springs for pitch (dive/squat) and roll.
  if (hitBefore > 0) bump(v, hitBefore);
  const pitchEq = clamp(axAvg * 0.0065 * (F ? F.pitchK : real ? REAL.pitchK : 1), -0.075, 0.06);
  // Arcade corners at up to 1.6 times the real car's grip: the body rolls
  // ARCADE_ROLL times the real car's roll at its own limit, not 1.6 times.
  // The player's harder turn (task GRIP) rolls ARCADE_ROLL times the table's roll at its own full input.
  const rollK = real ? REAL.rollK : !planted ? 1 : turn ? ARCADE_ROLL * s.grip * G / Math.max(aTurn, s.grip * G) : ARCADE_ROLL / (H.lat[0] + (H.lat[1] - H.lat[0]) * latRamp(vf));
  const rollEq = clamp(-ayAvg * d.rollPerA * pv.rollK * rollK * (F ? F.rollK : 1) * (gripCornering && turn ? CORNER_ROLL : 1), -ROLL_MAX, ROLL_MAX);
  // The drawn drift (core/feelprofile.js driftAsk): the body turns further
  // into a hard corner under power, never with the handbrake's real slide,
  // after a crash or in a wreck. The path above does not read it.
  v.pdrift = v.drift;
  if (F || v.drift !== 0) {
    let ask = 0;
    if (F && !handbrake && v.slide === 0 && !(v.knock > 0) && !v.wrecked) {
      ask = driftAsk(F, ayAvg / G, throttle, vf * MPH);
      if (ayAvg < 0) ask = -ask;
    }
    const grow = (ask < 0 ? -ask : ask) > (v.drift < 0 ? -v.drift : v.drift) && ask * v.drift >= 0;
    v.drift += (ask - v.drift) * Math.min(1, (grow ? DRIFT.rise : DRIFT.fall) * dt);
    if (ask === 0 && v.drift < 1e-4 && v.drift > -1e-4) v.drift = 0;
  }
  const w = real ? 2 * Math.PI * REAL.rollHz : 9, z2 = 2 * (real ? REAL.rollZeta : 0.5) * w;
  v.pitchV += (w * w * (pitchEq - v.pitch) - z2 * v.pitchV) * dt;
  v.pitch += v.pitchV * dt;
  v.rollV += (w * w * (rollEq - v.roll) - z2 * v.rollV) * dt;
  v.roll += v.rollV * dt;
  v.pitch = clamp(v.pitch, -0.2, 0.2);
  v.roll = clamp(v.roll, -0.25, 0.25);
  v.suspension *= Math.exp(-3 * dt);
  if (v.suspension < 1e-4) v.suspension = 0;

  v.wheelSpin = (v.wheelSpin + (vf + Math.sign(driveF) * v.spin * 8) * dt / s.wheelRadius) % (Math.PI * 2);
  if (planted && !real) {
    // Arcade: squeal, smoke and the drift score follow the real slide (the
    // rear axle's slip angle): silent under 3 degrees, full at 29. Locked
    // rear wheels squeal on their own; wheelspin and ABS as in Sim. The
    // drawn front wheels steer into a slide (automatic countersteer).
    const sl = Math.atan2(vl - b * v.yawRate, Math.max(Math.abs(vf), V0));
    const asl = sl < 0 ? -sl : sl;
    const slideAmt = clamp((asl - SLIP_QUIET) / (SLIP_FULL - SLIP_QUIET), 0, 1);
    const hbAmt = handbrake && hbSlide > 3 ? HB_SQUEAL : 0;
    v.slip = Math.max(slideAmt, hbAmt, v.spin * 0.8, absOn ? 0.3 : 0);
    v.slipF = slideF * USE_K; // the grip in use: full input reports the front at 0.95 of its peak
    v.push = 0;
    if (asl > SLIP_QUIET && vf > V0) v.steerAngle = clamp(deltaGeo + COUNTER * sl, -steerMaxOf(s), steerMaxOf(s));
    else if (v.drift !== 0) v.steerAngle = clamp(deltaGeo - COUNTER * v.drift, -steerMaxOf(s), steerMaxOf(s));
  } else {
    // Sim: squeal starts past the tire peak. A front pushing wide past its
    // limit is heard at once.
    const sq = real ? REAL.squeal : H.squeal;
    const slideAmt = Math.max(clamp((slideR - sq) / 1.2, 0, 1), clamp((slideF - sq) / 0.5, 0, 1));
    const hbAmt = handbrake && Math.abs(vf) > 3 ? clamp(0.4 + hbSlide / 25, 0, 1) : 0;
    v.slip = Math.max(slideAmt, hbAmt, v.spin * 0.8, absOn ? 0.3 : 0);
    v.slipF = slideF;
    v.push = clamp(slideF - 1, 0, 1);
  }

  // Integrate position in sub-steps with collision.
  const move = Math.hypot(v.vx, v.vz) * dt;
  const n = Math.min(40, Math.max(1, Math.ceil(move / MAX_SUBSTEP_MOVE)));
  const hs = dt / n;
  // A craft flying off a ramp is moved and collided by its flight
  // (systems/stunts.js stepFlight, with collideStatic and bodyPush below):
  // colliding it here as well hit one tree three steps running, each at
  // the full flight speed, and the flight threw the bounce away.
  const col = world && !(v.air && v.air.on) ? world.collision : null;
  let maxClose = 0;
  CN_X = 0; CN_Z = 0; CN_L = 0;
  for (let k = 0; k < n; k++) {
    v.x += v.vx * hs;
    v.z += v.vz * hs;
    if (col) {
      const c = collideStatic(v, col);
      if (c > maxClose) maxClose = c;
    }
  }

  if (controls && controls.steerShape) {
    const pressing = throttle > 0.1 || brake > 0.1;
    const touched = CN_L > 0 || (v.pushX || 0) !== 0 || (v.pushZ || 0) !== 0;
    unstick(v, pressing, dt, col);
    unwedge(v, pressing, touched, dt, col);
  }
  v.pushX = 0;
  v.pushZ = 0;

  // Keep the car on land.
  const city = world && world.city;
  if (city && typeof city.shoreDist === 'function') keepOnLand(v, city);

  // Wheels on the ground (not while a stunt ramp or a flight owns y).
  v.jolt = 0;
  if (v.joltCool > 0) v.joltCool = Math.max(0, v.joltCool - dt);
  if (city && !(v.air && v.air.on) && !v.stuntRamp && !v.tossing && !(v.wreckFade > 0)) followGround(v, groundFn(city), dt);

  if (maxClose > 0) {
    v.impact = maxClose;
    damageVehicle(v, impactDamage(maxClose), 'crash', null);
    bump(v, maxClose);
  }
  v.speed = v.vx * Math.cos(v.heading) + v.vz * Math.sin(v.heading);

  // Safety net: never let a NaN escape.
  if (!Number.isFinite(v.x + v.z + v.heading + v.vx + v.vz + v.yawRate)) {
    v.x = v.px; v.z = v.pz; v.heading = v.pheading;
    v.vx = 0; v.vz = 0; v.yawRate = 0; v.speed = 0;
  }
  if (!Number.isFinite(v.pitch + v.roll + v.pitchV + v.rollV + v.rpm + v.accelX + v.steer + v.brakeP + v.slide + v.slideV + v.curv + v.drift + v.aF + v.aR + v.latT)) {
    v.aF = 0; v.aR = 0; v.latT = 0;
    v.pitch = 0; v.roll = 0; v.pitchV = 0; v.rollV = 0; v.rpm = IDLE; v.accelX = 0; v.steer = 0; v.brakeP = 0; v.slide = 0; v.slideV = 0; v.curv = 0; v.drift = 0;
  }
}

// The player's car pressed slowly against something (a wall, a post, a
// parked car) with the pedal held: after GRIND_T s it is pushed out and
// bounced away, so it never sits grinding there. The contacts of this
// step (CN_*) and the pushes other cars gave it (v.pushX, v.pushZ) say
// which way is out.
function unstick(v, pressing, dt, col) {
  const px = v.pushX || 0, pz = v.pushZ || 0;
  const nx = CN_X + px, nz = CN_Z + pz, len = CN_L + Math.hypot(px, pz);
  const slow = v.vx * v.vx + v.vz * v.vz < GRIND_V * GRIND_V;
  if (!slow || !pressing) {
    v.grind = 0;
    return;
  }
  if (!(len > 0)) return; // no contact this step: keep the count
  v.grind = (v.grind || 0) + dt;
  if (v.grind < GRIND_T) return;
  v.grind = 0;
  const nl = Math.hypot(nx, nz);
  if (!(nl > 0.2 * len)) return; // squeezed from both sides: no way out by a push
  const ux = nx / nl, uz = nz / nl;
  v.x += ux * UNSTICK_D;
  v.z += uz * UNSTICK_D;
  const vn = v.vx * ux + v.vz * uz;
  if (vn < UNSTICK_V) {
    v.vx += (UNSTICK_V - vn) * ux;
    v.vz += (UNSTICK_V - vn) * uz;
  }
  v.unsticks = (v.unsticks || 0) + 1;
  // Never into something else.
  if (col) collideStatic(v, col);
}

// Wedged (outside QA 0.48.6: a car turned across the gap between a
// building and a hedge, the gap shorter than the car, sat at 0 to 1 mph
// with the gas, the reverse and the wheel all tried). A push along the
// contacts cannot free it, so after WEDGE_T s slow, pressing a pedal and
// touching something the car is lifted to the nearest clear pose (place
// and heading) within WEDGE_R m (freePose). v.stuckT counts the whole time
// it has sat like that; the game sets it down on a road past STUCK_ROAD_T
// (game.js, nudge), for a spot with no clear pose near.
export const WEDGE_T = 2.5, WEDGE_R = 6, STUCK_ROAD_T = 6;
function unwedge(v, pressing, touched, dt, col) {
  const sp2 = v.vx * v.vx + v.vz * v.vz;
  if (sp2 > 4) {
    v.wedgeT = 0;
    v.stuckT = 0;
    v.wedgeTouchT = 9;
    return;
  }
  // Seconds since the last touch, its own field: v.touchT is the game time of the last
  // static touch (core/contact.js), read by the scrape sparks and sounds. Sharing it put
  // 9 there at speed, and a game under 9.1 s old drew a scrape stream from the car's middle.
  v.wedgeTouchT = touched ? 0 : (v.wedgeTouchT || 0) + dt;
  if (sp2 < GRIND_V * GRIND_V && v.wedgeTouchT < 0.6 && pressing) {
    v.wedgeT = (v.wedgeT || 0) + dt;
    v.stuckT = (v.stuckT || 0) + dt;
  } else if (!pressing) {
    // A short let-go between gas and reverse keeps the count.
    v.wedgeT = Math.max(0, (v.wedgeT || 0) - dt * 0.5);
    v.stuckT = Math.max(0, (v.stuckT || 0) - dt * 0.5);
  }
  if (!col || (v.wedgeT || 0) < WEDGE_T) return;
  v.wedgeT = WEDGE_T - 1; // try again in 1 s if nothing clear is near
  if (!freePose(v, col, WEDGE_R, FREE_POSE)) return;
  v.x = v.px = FREE_POSE.x;
  v.z = v.pz = FREE_POSE.z;
  v.heading = v.pheading = FREE_POSE.h;
  v.vx = v.vz = v.yawRate = v.speed = 0;
  v.wedgeT = 0;
  v.stuckT = 0;
  v.wedgeTouchT = 9;
  v.meshDirty = true;
  v.unwedges = (v.unwedges || 0) + 1;
}
const FREE_POSE = { x: 0, z: 0, h: 0 };
// Turns tried at each place: as it stands, then ever further round, then
// end for end.
const POSE_TURNS = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, Math.PI / 2, -Math.PI / 2, Math.PI];
// Is the car's body (its circles and box corners, with CLEAR_PAD m to
// spare) clear of every static shape at (x, z) facing h?
const CLEAR_PAD = 0.15;
export function poseClear(v, col, x, z, h) {
  const s = v.spec;
  const r = s.width / 2 + CLEAR_PAD;
  const y = Number.isFinite(v.y) ? v.y : 0;
  const ch = Math.cos(h), sh = Math.sin(h);
  const nc = bodyCircles(s);
  for (let i = 0; i < nc; i++) {
    const off = circleOffset(s, i, nc);
    if (col.resolveCircle(x + ch * off, z + sh * off, r, y).hit) return false;
  }
  const hl = s.length / 2, hw = s.width / 2;
  for (let k = 0; k < 4; k++) {
    const lo = k < 2 ? hl : -hl, la = k === 0 || k === 3 ? hw : -hw;
    if (col.resolveCircle(x + ch * lo - sh * la, z + sh * lo + ch * la, CLEAR_PAD, y).hit) return false;
  }
  return true;
}
// The nearest clear pose to the car within maxR m, written to out
// { x, z, h }, reached by a straight line clear of every shape. Nearer
// places first (0.5 m rings), then the smallest turn.
export function freePose(v, col, maxR, out) {
  for (let r = 0; r <= maxR + 1e-9; r += 0.5) {
    const n = r === 0 ? 1 : Math.max(8, Math.round((2 * Math.PI * r) / 0.75));
    for (let t = 0; t < POSE_TURNS.length; t++) {
      const h = v.heading + POSE_TURNS[t];
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 2 * Math.PI;
        const x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r;
        // Never through a wall into the yard behind it.
        if (poseClear(v, col, x, z, h) && (r === 0 || !col.lineClear || col.lineClear(v.x, v.z, x, z))) {
          out.x = x;
          out.z = z;
          out.h = h;
          return true;
        }
      }
    }
  }
  return false;
}

// A knock to the body: suspension travel and a jolt to the springs.
function bump(v, close) {
  const k = Math.min(1, close / 12);
  if (k > v.suspension) v.suspension = k;
  v.pitchV -= k * 0.8;
  v.rollV += (v.id % 2 ? 1 : -1) * k * 0.5;
}

// Resolve the body circles (bodyCircles) against static geometry. Returns the
// largest normal closing speed of this sub-step (0 if none). A breakable
// prop met faster than its breakSpeed shears off (collision.breakShape):
// the car loses its `slow` share of speed and goes on through.
export function collideStatic(v, col) {
  const s = v.spec;
  const r = s.width / 2;
  const inertiaK = 12 / (s.length * s.length + s.width * s.width);
  const y = Number.isFinite(v.y) ? v.y : 0;
  let maxClose = 0;
  const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
  const nc = bodyCircles(s);
  for (let i = 0; i < nc; i++) {
    const off = circleOffset(s, i, nc);
    const ox = ch * off, oz = sh * off;
    const cx = v.x + ox, cz = v.z + oz;
    let res = col.resolveCircle(cx, cz, r, y);
    for (let tries = 0; tries < 3 && res.brk && col.breakShape; tries++) {
      const b = res.brk;
      const pvx = v.vx - v.yawRate * oz, pvz = v.vz + v.yawRate * ox;
      // The car's speed into the prop (a glancing hit on a long bench
      // shears it as well as a square one).
      const into = -(pvx * res.bnx + pvz * res.bnz);
      const close = into > 0 ? Math.sqrt(pvx * pvx + pvz * pvz) : 0;
      if (!(close > b.brk.breakSpeed)) break;
      // A static parked car (collision.js CAR_BRK): a real car takes its place and
      // collideVehicles throws it; where none can, it stays the wall it was.
      if (b.brk.car) {
        if (!col.breakShape(b, v.vx, v.vz, v)) break;
        res = col.resolveCircle(cx, cz, r, y);
        continue;
      }
      col.breakShape(b, v.vx, v.vz, v);
      const keep = 1 - (b.brk.slow || 0);
      v.vx *= keep;
      v.vz *= keep;
      v.propHits = (v.propHits || 0) + 1;
      if (damageRule) damageVehicle(v, PROP_BREAK_DAMAGE, 'prop', b);
      res = col.resolveCircle(cx, cz, r, y);
    }
    if (!res.hit) continue;
    const c = contact(v, res.x - cx, res.z - cz, ox, oz, inertiaK);
    if (c > maxClose) maxClose = c;
  }
  // The box corners stick out of the three circles by up to 0.2 of the
  // width: by a sea wall or a rail they are probed too (against the walls
  // and rails alone), so no corner reaches over the water (docs/PLAN_V3.md
  // section 6 item 6).
  const edges = col.layerNamed ? col.layerNamed('edges') : null;
  if (edges && edgeWallsNear(edges, v.x, v.z, s.length / 2 + 0.5)) {
    const hl = s.length / 2 - CORNER_R, hw = s.width / 2 - CORNER_R;
    for (let k = 0; k < 4; k++) {
      const lo = k < 2 ? hl : -hl, la = k === 0 || k === 3 ? hw : -hw;
      const ox = ch * lo - sh * la, oz = sh * lo + ch * la;
      // Twice: in the corner where a rail meets a sea wall one push can
      // land the point on the other line.
      for (let pass = 0; pass < 2; pass++) {
        const cx = v.x + ox, cz = v.z + oz;
        // The edge layer only: a corner tip inside a thin lot wall or a post
        // left it by the far face and pulled the car through (0.33 m into a
        // 0.5 m wall; scripts/collision-sweep.mjs).
        const res = col.resolveLayer ? col.resolveLayer('edges', cx, cz, CORNER_R, y) : col.resolveCircle(cx, cz, CORNER_R, y);
        if (!res.hit) break;
        const c = contact(v, res.x - cx, res.z - cz, ox, oz, inertiaK);
        if (c > maxClose) maxClose = c;
      }
    }
  }
  // R6: the corners against the static shapes too (the buildings above all:
  // a corner meeting a wall at an angle went up to 0.38 m into it, past the
  // circles). Only when one is within the car's reach. A tip leaves a box by
  // a face toward the car's middle (collision.resolveCorner), so never by
  // the far face of a thin wall.
  if (col.resolveCorner && col.resolveCorner(v.x, v.z, s.length / 2 + 0.2, y).hit) {
    const hl = s.length / 2 - CORNER_R, hw = s.width / 2 - CORNER_R;
    for (let k = 0; k < 4; k++) {
      const lo = k < 2 ? hl : -hl, la = k === 0 || k === 3 ? hw : -hw;
      const ox = ch * lo - sh * la, oz = sh * lo + ch * la;
      const cx = v.x + ox, cz = v.z + oz;
      const res = col.resolveCorner(cx, cz, CORNER_R, y, v.x, v.z);
      if (!res.hit) continue;
      const c = contact(v, res.x - cx, res.z - cz, ox, oz, inertiaK);
      if (c > maxClose) maxClose = c;
    }
  }
  return maxClose;
}
const CORNER_R = 0.08;

// The push that frees the body circle deepest inside a solid at height y
// (the car is not moved; props that give way are sheared and slow it):
// its length, the push itself in out.x, out.z.
// For a craft in the air (systems/stunts.js): what it came down onto.
export function bodyPush(v, col, y, out) {
  const s = v.spec;
  const r = s.width / 2;
  const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
  const nc = bodyCircles(s);
  let best = 0;
  out.x = 0; out.z = 0;
  for (let i = 0; i < nc; i++) {
    const off = circleOffset(s, i, nc);
    const cx = v.x + ch * off, cz = v.z + sh * off;
    let res = col.resolveCircle(cx, cz, r, y);
    // A prop that gives way does so to a car coming down onto it, as on the street.
    for (let tries = 0; tries < 3 && res.brk && col.breakShape; tries++) {
      const b = res.brk;
      if (!(Math.sqrt(v.vx * v.vx + v.vz * v.vz) > b.brk.breakSpeed)) break;
      if (b.brk.car) {
        if (!col.breakShape(b, v.vx, v.vz, v)) break;
        res = col.resolveCircle(cx, cz, r, y);
        continue;
      }
      col.breakShape(b, v.vx, v.vz, v);
      const keep = 1 - (b.brk.slow || 0);
      v.vx *= keep;
      v.vz *= keep;
      v.propHits = (v.propHits || 0) + 1;
      if (damageRule) damageVehicle(v, PROP_BREAK_DAMAGE, 'prop', b);
      res = col.resolveCircle(cx, cz, r, y);
    }
    if (!res.hit) continue;
    const dx = res.x - cx, dz = res.z - cz, d = dx * dx + dz * dz;
    if (d > best) { best = d; out.x = dx; out.z = dz; }
  }
  return Math.sqrt(best);
}
// True when a sea wall or rail is listed in any edge cell the box within
// reach of (x, z) touches. (Was the center's cell only: a long truck with
// its center one cell back put its front corners 0.6 m past a bridge
// rail; scripts/collision-sweep.mjs, test/collision-sweep.test.js.)
function edgeWallsNear(edges, x, z, reach) {
  const cx0 = Math.floor((x - reach) / 32), cx1 = Math.floor((x + reach) / 32);
  const cz0 = Math.floor((z - reach) / 32), cz1 = Math.floor((z + reach) / 32);
  for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) if (edges.cell(cx, cz).length) return true;
  return false;
}

// One contact: move the car by the push (dx, dz) found for its body point
// at offset (ox, oz) and bounce that point's velocity. Returns the closing
// speed (0 if it was moving away).
function contact(v, dx, dz, ox, oz, inertiaK) {
  const d = Math.hypot(dx, dz);
  if (d < 1e-9) return 0;
  v.x += dx;
  v.z += dz;
  CN_X += dx;
  CN_Z += dz;
  CN_L += d;
  const nx = dx / d, nz = dz / d;
  // Velocity of the contact point (linear + rotation).
  const pvx = v.vx - v.yawRate * oz;
  const pvz = v.vz + v.yawRate * ox;
  const vn = pvx * nx + pvz * nz;
  if (vn >= 0) return 0;
  const close = -vn;
  // Bouncy for a bump, softer for big crashes so wrecks do not rebound far (wallBounce).
  const j = -(1 + wallBounce(close, v.spec.mass)) * vn; // change in normal velocity
  let dvx = j * nx, dvz = j * nz;
  // Scrape: lose some tangential speed.
  const tx = -nz, tz = nx;
  const vt = v.vx * tx + v.vz * tz;
  const scrape = vt * Math.min(0.3, close * 0.02);
  dvx -= scrape * tx;
  dvz -= scrape * tz;
  v.vx += dvx;
  v.vz += dvz;
  // Off-center hits spin the car.
  v.yawRate += (ox * dvz - oz * dvx) * inertiaK * 0.5;
  v.yawRate = clamp(v.yawRate, -4, 4);
  return close;
}

// The last net at the water's edge. With sea walls and rails (city.edgeLines,
// world/edgelines.js) it acts only 3 m out past the shore line (a beach or
// a gap let the car that far) and never on a pier; without them it keeps
// the car's center 2 m inside the shore, as before the walls.
export const LAND_NET = 3;
function keepOnLand(v, city) {
  const d = city.shoreDist(v.x, v.z);
  const walled = !!city.edgeLines;
  const lim = walled ? -LAND_NET : 2;
  if (!(d < lim)) return;
  if (walled && city.isGround && city.isGround(v.x, v.z)) return;
  // Inward direction is the gradient of shore distance.
  const e = 1;
  let gx = city.shoreDist(v.x + e, v.z) - city.shoreDist(v.x - e, v.z);
  let gz = city.shoreDist(v.x, v.z + e) - city.shoreDist(v.x, v.z - e);
  const gl = Math.hypot(gx, gz);
  if (!(gl > 1e-9)) return;
  gx /= gl;
  gz /= gl;
  const push = Math.min(lim - d, 4) * 0.5;
  v.x += gx * push;
  v.z += gz * push;
  const vin = v.vx * gx + v.vz * gz;
  if (vin < 0) {
    v.vx -= vin * gx;
    v.vz -= vin * gz;
  }
}

// ---- Ground following ----
// Wheel points: half the wheelbase ahead and behind the center, the track
// 0.15 m inside the body sides. A wheel's ground stepping up more than
// JOLT_H in a step is a curb: a jolt in the springs, and above JOLT_V a
// share JOLT_LOSS of the speed per axle (5 percent across a curb).
export const JOLT_H = 0.08, JOLT_V = 10 / 2.23694, JOLT_LOSS = 0.025;
export const CLEARANCE = 0.14; // m: the body never sits lower than this under the center's ground
export const BOG_DEPTH = 0.5; // m of water that stops a car (a beach)
const WX = new Float64Array(4), WZ = new Float64Array(4), WY = new Float64Array(4);
function followGround(v, g, dt) {
  if (!g) return;
  const s = v.spec;
  const c = Math.cos(v.heading), sn = Math.sin(v.heading);
  const hb = (s.wheelBase || s.length * 0.6) / 2, ht = Math.max(0.3, s.width / 2 - 0.15);
  if (!v.wg) { v.wg = new Float32Array(4); v.wheelDy = new Float32Array(4); }
  let up = 0, down = 0;
  for (let i = 0; i < 4; i++) {
    const lo = i < 2 ? hb : -hb, la = i % 2 === 0 ? ht : -ht; // along, across (right +)
    const x = v.x + c * lo - sn * la, z = v.z + sn * lo + c * la;
    WX[i] = x; WZ[i] = z;
    const y = g(x, z);
    WY[i] = y;
    if (v.grounded) {
      const dy = y - v.wg[i];
      if (dy > up) up = dy;
      if (-dy > down) down = -dy;
    }
    v.wg[i] = y;
  }
  const fA = (WY[0] + WY[1]) / 2, rA = (WY[2] + WY[3]) / 2;
  const rS = (WY[0] + WY[2]) / 2, lS = (WY[1] + WY[3]) / 2;
  const yc = (fA + rA) / 2;
  v.pgPitch = v.gPitch;
  v.pgRoll = v.gRoll;
  v.gPitch = Math.atan2(fA - rA, 2 * hb);
  v.gRoll = Math.atan2(lS - rS, 2 * ht);
  for (let i = 0; i < 4; i++) {
    const plane = yc + (i < 2 ? 0.5 : -0.5) * (fA - rA) + (i % 2 === 0 ? -0.5 : 0.5) * (lS - rS);
    v.wheelDy[i] = WY[i] - plane;
  }
  const gc = g(v.x, v.z);
  v.y = yc > gc - CLEARANCE ? yc : gc - CLEARANCE;
  v.vy = 0;
  if (!v.grounded) {
    v.grounded = true;
    v.pgPitch = v.gPitch;
    v.pgRoll = v.gRoll;
  }
  // Curbs.
  const j = up > down ? up : down;
  if (j > JOLT_H) {
    v.jolt = j;
    v.jolts = (v.jolts || 0) + 1;
    const k = Math.min(1, j / 0.3);
    if (k > v.suspension) v.suspension = k;
    v.pitchV += (up > down ? -1 : 1) * k * 0.6;
    if (up > JOLT_H && !(v.joltCool > 0)) {
      const sp = Math.hypot(v.vx, v.vz);
      if (sp > JOLT_V) {
        v.vx *= 1 - JOLT_LOSS;
        v.vz *= 1 - JOLT_LOSS;
      }
      v.joltCool = 0.12;
    }
  }
  // Wading: drive fades and the car slows to a stop at BOG_DEPTH; it can
  // still back out (motion toward shallower water is kept).
  const depth = SEA_LEVEL - gc;
  v.wade = depth > 0 ? Math.min(1, depth / BOG_DEPTH) : 0;
  if (v.wade > 0) {
    const drag = Math.exp(-v.wade * v.wade * 4 * dt);
    v.vx *= drag;
    v.vz *= drag;
    if (v.wade >= 1) {
      // Seaward is downhill on the sea floor.
      let sx = g(v.x - 1, v.z) - g(v.x + 1, v.z), sz = g(v.x, v.z - 1) - g(v.x, v.z + 1);
      const sl = Math.hypot(sx, sz);
      if (sl > 1e-6) {
        sx /= sl; sz /= sl;
        const out = v.vx * sx + v.vz * sz;
        if (out > 0) { v.vx -= out * sx; v.vz -= out * sz; }
      }
    }
  }
}

// The world height of wheel i's bottom (0 front-right, 1 front-left,
// 2 rear-right, 3 rear-left): the body plane plus the wheel's own travel.
export function wheelBottomY(v, i) {
  const s = v.spec;
  const hb = (s.wheelBase || s.length * 0.6) / 2, ht = Math.max(0.3, s.width / 2 - 0.15);
  const lo = i < 2 ? hb : -hb, la = i % 2 === 0 ? ht : -ht;
  const y = Number.isFinite(v.y) ? v.y : 0;
  const dy = v.wheelDy ? v.wheelDy[i] : 0;
  return y + Math.tan(v.gPitch || 0) * lo - Math.tan(v.gRoll || 0) * la + dy;
}

// Vehicle-vs-vehicle contact. Each body is its drawn box with the corners
// rounded off by BODY_ROUND: the rectangle length - 2r by width - 2r, grown
// by r all round (a body narrower than 2r is a capsule on its spine).
// Until 0.58.121 every body was a capsule of radius width / 2: its nose and
// tail were rounder than the drawn cars, whose corners stand 0.27 to 0.43 m
// in from their box (measured in the running game on six models, 0.25 to
// 1 m up; the capsule's stood 0.36 to 0.40 m in), so two cars met corner
// to corner drew up to 0.2 m into each other (D 2026-12-31: "cars can rub
// on each others parts"). BODY_ROUND 0.7 m puts the corner 0.29 m in. A
// square box (0.3 m tried) is worse: it touches 0.2 m before the drawn
// corners do and a clumsy driver hangs on every bumper (scripts/survival.mjs:
// 110 to 745 steps in contact for 11 to 17).
// Separates the pair by inverse mass and applies an impulse.
//
// With `col` (the static collision world) the separation moves each car
// in short steps against the buildings and props (shove), so a car rammed
// into a wall stays out of it; whatever share of the push the wall takes
// from one car goes to the other, so a car pinned to a wall pushes the
// rammer back instead of the two staying inside each other.
export const BODY_ROUND = 0.7; // m, the corner radius of a body against another
export const bodyRound = (spec) => Math.min(BODY_ROUND, spec.width / 2);
let CP_AX = 0, CP_AZ = 0, CP_BX = 0, CP_BZ = 0; // the touching points (offsets from each center)
let GAP_NX = 1, GAP_NZ = 0; // the way from a to b at the touching points
// The distance between two rectangles (center, heading, half length, half
// width), negative when they overlap (then: how far to move one out by the
// shortest way). Sets CP_* and GAP_N*. Separating axes first; apart, the
// nearest pair of points always has a corner of one of them.
function rectGap(ax, az, ah, hla, hwa, bx, bz, bh, hlb, hwb) {
  const uax = Math.cos(ah), uaz = Math.sin(ah), ubx = Math.cos(bh), ubz = Math.sin(bh);
  const dx = bx - ax, dz = bz - az;
  // b's axes on a's (and so a's on b's): |cos|, |sin| of the turn between them.
  const cc = Math.abs(uax * ubx + uaz * ubz), ss = Math.abs(uax * ubz - uaz * ubx);
  // Along a's length, a's width, b's length, b's width (the width axis of u is (-uz, ux)).
  const d0 = dx * uax + dz * uaz, d1 = -dx * uaz + dz * uax, d2 = dx * ubx + dz * ubz, d3 = -dx * ubz + dz * ubx;
  const s0 = Math.abs(d0) - hla - (hlb * cc + hwb * ss), s1 = Math.abs(d1) - hwa - (hlb * ss + hwb * cc);
  const s2 = Math.abs(d2) - hlb - (hla * cc + hwa * ss), s3 = Math.abs(d3) - hwb - (hla * ss + hwa * cc);
  let ax_ = 0, sm = s0;
  if (s1 > sm) { sm = s1; ax_ = 1; }
  if (s2 > sm) { sm = s2; ax_ = 2; }
  if (s3 > sm) { sm = s3; ax_ = 3; }
  let nx = ax_ === 0 ? uax : ax_ === 1 ? -uaz : ax_ === 2 ? ubx : -ubz, nz = ax_ === 0 ? uaz : ax_ === 1 ? uax : ax_ === 2 ? ubz : ubx;
  if ((ax_ === 0 ? d0 : ax_ === 1 ? d1 : ax_ === 2 ? d2 : d3) < 0) { nx = -nx; nz = -nz; }
  if (sm > 0) {
    // Apart: each corner of one against the other's rectangle.
    let best = Infinity;
    for (let k = 0; k < 8; k++) {
      const ofB = k < 4; // a corner of b against a, then a corner of a against b
      const sl = k & 1 ? -1 : 1, sw = k & 2 ? -1 : 1;
      const ux = ofB ? ubx : uax, uz = ofB ? ubz : uaz, hl = ofB ? hlb : hla, hw = ofB ? hwb : hwa;
      const px = (ofB ? bx : ax) + ux * hl * sl - uz * hw * sw, pz = (ofB ? bz : az) + uz * hl * sl + ux * hw * sw;
      // In the other's frame, clamped to its rectangle.
      const ox = ofB ? ax : bx, oz = ofB ? az : bz, vx = ofB ? uax : ubx, vz = ofB ? uaz : ubz, ol = ofB ? hla : hlb, ow = ofB ? hwa : hwb;
      const lx = (px - ox) * vx + (pz - oz) * vz, lz = -(px - ox) * vz + (pz - oz) * vx;
      const cx = lx < -ol ? -ol : lx > ol ? ol : lx, cz = lz < -ow ? -ow : lz > ow ? ow : lz;
      const d2_ = (lx - cx) * (lx - cx) + (lz - cz) * (lz - cz);
      if (d2_ >= best) continue;
      best = d2_;
      const qx = ox + vx * cx - vz * cz, qz = oz + vz * cx + vx * cz; // the point on the other
      if (ofB) { CP_BX = px - bx; CP_BZ = pz - bz; CP_AX = qx - ax; CP_AZ = qz - az; } else { CP_AX = px - ax; CP_AZ = pz - az; CP_BX = qx - bx; CP_BZ = qz - bz; }
    }
    const gap = Math.sqrt(best);
    if (gap > 1e-6) {
      GAP_NX = (bx + CP_BX - ax - CP_AX) / gap;
      GAP_NZ = (bz + CP_BZ - az - CP_AZ) / gap;
    } else { GAP_NX = nx; GAP_NZ = nz; }
    return gap;
  }
  // Overlapping: out by the axis of least overlap; they touch at the corner
  // of the other body deepest along it.
  GAP_NX = nx; GAP_NZ = nz;
  const ofB = ax_ < 2; // a's face: b's corner furthest against the way out
  const ux = ofB ? ubx : uax, uz = ofB ? ubz : uaz, hl = ofB ? hlb : hla, hw = ofB ? hwb : hwa, sgn = ofB ? -1 : 1;
  const sl = (ux * nx + uz * nz) * sgn >= 0 ? 1 : -1, sw = (-uz * nx + ux * nz) * sgn >= 0 ? 1 : -1;
  const px = (ofB ? bx : ax) + ux * hl * sl - uz * hw * sw, pz = (ofB ? bz : az) + uz * hl * sl + ux * hw * sw;
  CP_AX = px - ax; CP_AZ = pz - az; CP_BX = px - bx; CP_BZ = pz - bz;
  return sm;
}
// How far apart two bodies are (negative: into each other). Sets CP_*, GAP_N*.
function bodyGap(ax, az, ah, sa, bx, bz, bh, sb) {
  const ra = bodyRound(sa), rb = bodyRound(sb);
  return rectGap(ax, az, ah, sa.length / 2 - ra, sa.width / 2 - ra, bx, bz, bh, sb.length / 2 - rb, sb.width / 2 - rb) - ra - rb;
}
// For tests and audits: the gap between two cars as they stand.
export function vehicleGap(a, b) {
  return bodyGap(a.x, a.z, a.heading, a.spec, b.x, b.z, b.heading, b.spec);
}

// Moves v by (dx, dz) in steps of at most MAX_SUBSTEP_MOVE, resolving the
// static shapes after each, so a push never carries it through a wall.
function shove(v, dx, dz, col) {
  const d = Math.hypot(dx, dz);
  if (!(d > 0)) return;
  if (!col) { v.x += dx; v.z += dz; return; }
  const n = Math.min(20, Math.ceil(d / MAX_SUBSTEP_MOVE));
  for (let k = 0; k < n; k++) {
    v.x += dx / n;
    v.z += dz / n;
    collideStatic(v, col);
  }
}

export function collideVehicles(a, b, col = null) {
  const dx0 = b.x - a.x, dz0 = b.z - a.z;
  const rr = a.radius + b.radius;
  if (dx0 * dx0 + dz0 * dz0 >= rr * rr) return false;
  const sa = a.spec, sb = b.spec;
  const gap = bodyGap(a.x, a.z, a.heading, sa, b.x, b.z, b.heading, sb);
  if (gap >= 0) return false;
  const boax = CP_AX, boaz = CP_AZ, bobx = CP_BX, bobz = CP_BZ;
  let bnx = GAP_NX, bnz = GAP_NZ;
  if (!(bnx * bnx + bnz * bnz > 0.5)) {
    const dc = Math.hypot(dx0, dz0);
    if (dc > 1e-6) { bnx = dx0 / dc; bnz = dz0 / dc; } else { bnx = 1; bnz = 0; }
  }
  const best = -gap;
  const ima = 1 / sa.mass, imb = 1 / sb.mass;
  const sum = ima + imb;
  // Positional separation, mass weighted (and kept for the unsticking).
  let pa = best * (ima / sum), pb = best * (imb / sum);
  if (col) {
    // A share the walls hold back from one car goes to the other.
    const ax0 = a.x, az0 = a.z;
    shove(a, -bnx * pa, -bnz * pa, col);
    const ma = -((a.x - ax0) * bnx + (a.z - az0) * bnz);
    if (ma < pa) pb += pa - ma;
    pa = ma;
    const bx0 = b.x, bz0 = b.z;
    shove(b, bnx * pb, bnz * pb, col);
    const mb = (b.x - bx0) * bnx + (b.z - bz0) * bnz;
    if (mb < pb) {
      const ax1 = a.x, az1 = a.z;
      shove(a, -bnx * (pb - mb), -bnz * (pb - mb), col);
      pa -= (a.x - ax1) * bnx + (a.z - az1) * bnz;
    }
    pb = mb;
  } else {
    a.x -= bnx * pa;
    a.z -= bnz * pa;
    b.x += bnx * pb;
    b.z += bnz * pb;
  }
  a.pushX = (a.pushX || 0) - bnx * pa;
  a.pushZ = (a.pushZ || 0) - bnz * pa;
  b.pushX = (b.pushX || 0) + bnx * pb;
  b.pushZ = (b.pushZ || 0) + bnz * pb;
  // Relative velocity along the normal (b relative to a).
  const rvn = (b.vx - a.vx) * bnx + (b.vz - a.vz) * bnz;
  if (rvn < 0) {
    const j = -(1 + CRASH_FEEL.carBounce) * rvn / sum; // impulse magnitude
    const jx = j * bnx, jz = j * bnz;
    a.vx -= jx * ima;
    a.vz -= jz * ima;
    b.vx += jx * imb;
    b.vz += jz * imb;
    // Off-center spin, scaled down for arcade feel.
    const ia = sa.mass * (sa.length * sa.length + sa.width * sa.width) / 12;
    const ib = sb.mass * (sb.length * sb.length + sb.width * sb.width) / 12;
    a.yawRate = clamp(a.yawRate - (boax * jz - boaz * jx) / ia * 0.5, -4, 4);
    b.yawRate = clamp(b.yawRate + (bobx * jz - bobz * jx) / ib * 0.5, -4, 4);
    const close = -rvn;
    if (close > a.impact) a.impact = close;
    if (close > b.impact) b.impact = close;
    // By the closing speed of the two; the lighter car takes a little
    // more, within MASS_SHARE (was up to 1.7 times an even share).
    const dmg = impactDamage(close);
    const ka = clamp(2 * sb.mass / (sa.mass + sb.mass), MASS_SHARE[0], MASS_SHARE[1]);
    const kb = clamp(2 * sa.mass / (sa.mass + sb.mass), MASS_SHARE[0], MASS_SHARE[1]);
    damageVehicle(a, dmg * ka, 'crash', b);
    damageVehicle(b, dmg * kb, 'crash', a);
  }
  return true;
}

// Fast pairs (no tunnelling): the step's check only sees where the two
// ended up, so two cars closing faster than their thickness per step could
// meet and pass in one step (a motorbike head on into a bus at 40 m/s each
// came out the far side). Before collideVehicles, a pair whose relative
// move this step is more than the thinner one's half width is checked at
// points along the step (from px, pz, pheading, set before the step by
// core/camfollow.js keepShown); at the first point where they touch, both
// are put back there (and settled against the walls when `col` is
// given), so collideVehicles meets them face to face.
// Returns true when it moved them. A sleeping car stands still, and a car
// that moved further than its speed allows (a respawn, a reset) is not
// swept: its last position says nothing about its path.
const SWEEP_MAX = 24;
function sweepable(v, dt) {
  if (v.asleep) return true;
  if (!Number.isFinite(v.px) || !Number.isFinite(v.pz)) return false;
  const mx = v.x - v.px, mz = v.z - v.pz;
  const lim = Math.hypot(v.vx, v.vz) * dt * 1.5 + 0.5;
  return mx * mx + mz * mz <= lim * lim;
}
export function sweepVehicles(a, b, dt, col = null) {
  if (!sweepable(a, dt) || !sweepable(b, dt)) return false;
  const ax0 = a.asleep ? a.x : a.px, az0 = a.asleep ? a.z : a.pz, bx0 = b.asleep ? b.x : b.px, bz0 = b.asleep ? b.z : b.pz;
  const amx = a.x - ax0, amz = a.z - az0, bmx = b.x - bx0, bmz = b.z - bz0;
  const rmx = bmx - amx, rmz = bmz - amz; // relative move of b
  const rel2 = rmx * rmx + rmz * rmz;
  const sa = a.spec, sb = b.spec;
  const thin = Math.min(sa.width, sb.width) / 2;
  if (rel2 <= thin * thin) return false;
  // Broad reject: the centers' closest approach over the step.
  const r0x = bx0 - ax0, r0z = bz0 - az0;
  const tc = clamp(-(r0x * rmx + r0z * rmz) / rel2, 0, 1);
  const cx = r0x + rmx * tc, cz = r0z + rmz * tc, rr = a.radius + b.radius;
  if (cx * cx + cz * cz >= rr * rr) return false;
  const ah0 = !a.asleep && Number.isFinite(a.pheading) ? a.pheading : a.heading, bh0 = !b.asleep && Number.isFinite(b.pheading) ? b.pheading : b.heading;
  const ahd = angleDiff(a.heading, ah0), bhd = angleDiff(b.heading, bh0);
  const n = Math.min(SWEEP_MAX, Math.ceil(Math.sqrt(rel2) / thin));
  for (let k = 1; k < n; k++) {
    const f = k / n;
    const axf = ax0 + amx * f, azf = az0 + amz * f, bxf = bx0 + bmx * f, bzf = bz0 + bmz * f;
    if (bodyGap(axf, azf, ah0 + ahd * f, sa, bxf, bzf, bh0 + bhd * f, sb) >= 0) continue;
    a.x = axf; a.z = azf; a.heading = ah0 + ahd * f;
    b.x = bxf; b.z = bzf; b.heading = bh0 + bhd * f;
    if (col) { collideStatic(a, col); collideStatic(b, col); }
    return true;
  }
  return false;
}

// The 4 world-space corners: front-right, front-left, rear-left, rear-right.
// Writes into out (array of 8 numbers: x0, z0, x1, z1, ...).
export function vehicleCorners(v, out = new Array(8)) {
  const hl = v.spec.length / 2, hw = v.spec.width / 2;
  const c = Math.cos(v.heading), s = Math.sin(v.heading);
  const fx = c * hl, fz = s * hl, rx = -s * hw, rz = c * hw;
  out[0] = v.x + fx + rx; out[1] = v.z + fz + rz;
  out[2] = v.x + fx - rx; out[3] = v.z + fz - rz;
  out[4] = v.x - fx - rx; out[5] = v.z - fz - rz;
  out[6] = v.x - fx + rx; out[7] = v.z - fz + rz;
  return out;
}
