// Grip cornering (campaign 3, owner approved for evaluation; ?corner=grip, off by default):
// the player's Arcade turn keeps its strength but costs speed and leans less.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createVehicle, stepVehicle, setHandlingMode, setGripCornering, gripCorneringOn } from '../src/entities/vehicle.js';
// The Baywood Grand sedan: the car these numbers were set on (the starter until 2026-12-27).
const STARTER_SPEC = 'baywood-grand';

const MPH = 2.23694, DT = 1 / 60;
// Full lock for 2 s from mph with the player's steering; speed after, degrees turned, peak roll.
function corner(id, mph, throttle, grip) {
  setHandlingMode('arcade');
  setGripCornering(grip);
  try {
    const v = createVehicle(id, 0, 0, 0), u = mph / MPH;
    v.vx = u; v.speed = u;
    const c = { steer: 0, throttle: 0.3, brake: 0, handbrake: false, steerShape: true };
    for (let k = 0; k < 30; k++) stepVehicle(v, c, DT, {});
    const h0 = v.heading;
    let roll = 0, turned = 0, ph = v.heading;
    c.steer = 1; c.throttle = throttle;
    for (let k = 0; k < 120; k++) {
      stepVehicle(v, c, DT, {});
      let dh = v.heading - ph;
      if (dh > Math.PI) dh -= 2 * Math.PI; else if (dh < -Math.PI) dh += 2 * Math.PI;
      turned += Math.abs(dh); ph = v.heading;
      roll = Math.max(roll, Math.abs(v.roll || 0) * 180 / Math.PI);
    }
    return { mph: Math.hypot(v.vx, v.vz) * MPH, turned: turned * 180 / Math.PI, roll, h0 };
  } finally {
    setGripCornering(false);
  }
}

test('grip cornering is off unless asked for', () => {
  assert.equal(gripCorneringOn(), false);
});

test('the Baywood Grand at 60 mph on full lock under full power: loses a little speed instead of gaining, turns as far, leans less', () => {
  const a = corner(STARTER_SPEC, 60, 1, false), b = corner(STARTER_SPEC, 60, 1, true);
  // Owner 2026-12-28 ("it turns slow. So you can't make the turn and you run into a wall"): the corner hold
  // (CORNER_HOLD, on for every player) now takes the speed down to a street corner's; it gained speed before (64 mph).
  assert.ok(a.mph > 24 && a.mph < 36, `today the corner hold brings it to ${a.mph.toFixed(1)} mph`);
  assert.ok(b.mph <= a.mph + 0.5 && b.mph > 20, `grip: ${b.mph.toFixed(1)} mph after 2 s`);
  assert.ok(b.turned >= a.turned * 0.95, `turned ${b.turned.toFixed(0)} vs ${a.turned.toFixed(0)} deg`);
  assert.ok(b.roll < 6 && b.roll < a.roll * 0.75, `roll ${b.roll.toFixed(1)} vs ${a.roll.toFixed(1)} deg`);
});

test('grip cornering: lifting off in a hard corner scrubs more than today; town turns stay sharp; classes keep their order', () => {
  const a = corner(STARTER_SPEC, 60, 0, false), b = corner(STARTER_SPEC, 60, 0, true);
  assert.ok(b.mph < a.mph - 2, `coasting ${b.mph.toFixed(1)} vs ${a.mph.toFixed(1)} mph`); // (was 5 mph apart before the corner hold took most of it)
  const town = corner(STARTER_SPEC, 30, 1, true);
  assert.ok(town.turned > 120, `30 mph full lock turns ${town.turned.toFixed(0)} deg in 2 s`);
  const sports = corner('sports', 60, 1, true), suv = corner('suv', 60, 1, true), own = corner(STARTER_SPEC, 60, 1, true);
  assert.ok(sports.mph > own.mph && sports.mph > suv.mph, 'the sports car still carries the most speed');
  assert.ok(suv.roll > sports.roll, 'the SUV still leans more than the sports car');
});
