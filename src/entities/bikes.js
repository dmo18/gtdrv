// Motorcycles (docs/FEEL.md "Vehicles": "motorcycles (new)"): a street bike
// and a sport bike. Plain data: no three.js, no DOM, no import of vehicle.js
// (vehicle.js merges BIKE_SPECS into VEHICLE_SPECS with one import line and
// handlingbands.js merges BIKE_BANDS into BANDS, as for the service
// vehicles). Names and liveries are invented.
//
// A bike is a car on the planted Arcade model with a short wheelbase, a
// light frame and a lot of power for its weight (quick), and the feel
// profile 'bike' (core/feelprofile.js: a fast wheel, a short lag, a tight
// full-wheel turn, almost no scrub). The mesh (render/bikemesh.js) leans
// into the turn; the body of the sim keeps the car model's roll, so
// `rollDeg` is the lean the sim asks for at the limit. Crashes are
// forgiving like every car's: the default damage rule floors health above
// zero, and `health` is high for the mass (a bike is not a wreck at the
// first scrape). `body: 'bike'` is what the mesh and the interior check.
//
// `cgHeight`: the height of the center of gravity the sim's load transfer
// uses (m); the cars use 0.36 of their height, which on a bike's short
// wheelbase would tip every lift-off into a snap spin.
//
// Fields as in VEHICLE_SPECS (src/entities/vehicle.js). `eye`: the rider's
// eye in the bike frame (x ahead, y up, z right).
export const BIKE_SPECS = {
  // The everyday bike: upright, a tall tank, a flat seat, round headlight.
  streetbike: {
    id: 'streetbike', label: 'Tern', body: 'bike',
    length: 2.15, width: 0.82, height: 1.12, wheelBase: 1.48, wheelRadius: 0.31,
    mass: 260, maxSpeed: 56, reverseSpeed: 3, accel: 7, brake: 12.6, grip: 1.0, gripLong: 1.3, steerMax: 0.55,
    lockRate: 5.5, returnRate: 5, rollDeg: 14,
    drive: 'rwd', gears: 6, power: 85, firstGear: 16, cgFront: 0.4, cgHeight: 0.16,
    health: 650, feel: 'bike', eye: { x: -0.05, y: 1.22, z: 0 },
    colors: [0xd8452c, 0x1f5fa8, 0xf0f0ee, 0x1b1c1f, 0x2f8f5a, 0xe0b030],
  },
  // The sport bike: lower, longer, a half fairing, a bubble screen, quicker.
  sportbike: {
    id: 'sportbike', label: 'Merlin', body: 'bike',
    length: 2.08, width: 0.78, height: 1.15, wheelBase: 1.42, wheelRadius: 0.3,
    mass: 215, maxSpeed: 75, reverseSpeed: 3, accel: 10, brake: 14.2, grip: 1.15, gripLong: 1.45, steerMax: 0.5,
    lockRate: 5.5, returnRate: 5, rollDeg: 18,
    drive: 'rwd', gears: 6, power: 130, firstGear: 19, cgFront: 0.42, cgHeight: 0.14,
    health: 600, feel: 'bike', eye: { x: 0.1, y: 1.15, z: 0 },
    colors: [0xc8161e, 0x111214, 0x1e5fc8, 0xe8b60f, 0x0f9e92, 0xeeeeec],
  },
};
export const BIKE_IDS = Object.keys(BIKE_SPECS);

// The bands of src/entities/handlingbands.js (same meaning and units as
// BANDS there); set from the bikes as they are built, wide enough that a
// small retune of the tires does not break them.
export const BIKE_BANDS = {
  streetbike: { r0: [1.5, 5.5], t60: [3.0, 4.2], top: [115, 132], stop: [26, 34] },
  sportbike: { r0: [1.5, 5.5], t60: [2.4, 3.5], top: [155, 175], stop: [23, 30] },
};
