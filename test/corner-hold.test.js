// Owner 2026-12-28, phone play on 0.58.103: "When you're driving and you try to turn left or right, the car
// either turns really really fast so you can't really control it or it turns slow. So you can't make the turn
// and you run into a wall ... It feels like almost like the steering motor is broken."
// Measured on the car alone (Arcade, gas held the way a phone is driven):
// - the full wheel turned it 65 degrees in half a second at 20 mph, 46 at 40 and 39 at 50 (a half wheel 33 and
//   18): the same thumb move was a spin in town and a wide arc two seconds of gas later;
// - a right-angle turn on a full wheel carried it 15 m sideways from 40 mph and 19 m from 60 while it GAINED
//   speed (40 to 50 mph); a street is 10 to 12 m wide.
// TURN_YAW_MAX evens the rate; CORNER_HOLD takes the speed off in a hard turn. These tests pin both.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../src/entities/vehicle.js';

const DT = 1 / 60, MPH = 2.23694, DEG = 180 / Math.PI;
const arcade = (fn) => {
  const mode = V.getHandlingMode ? V.getHandlingMode() : 'arcade';
  V.setHandlingMode('arcade'); V.setHandlingPreset('standard');
  try { return fn(); } finally { V.setHandlingMode(mode); }
};
const speed = (v) => Math.hypot(v.vx, v.vz);
// A car rolling straight at mph with the gas held; `player`: the player's input (false: an AI's).
function rolling(id, mph, player = true) {
  const v = V.createVehicle(id, 0, 0, 0), u = mph / MPH;
  v.vx = u;
  const c = { steer: 0, throttle: 1, brake: 0, handbrake: false, steerShape: player };
  for (let i = 0; i < 20; i++) { V.stepVehicle(v, c, DT, null); v.vx = u * Math.cos(v.heading); v.vz = u * Math.sin(v.heading); }
  v.x = 0; v.z = 0;
  return [v, c];
}
// Degrees turned in half a second of a held wheel.
function turned(id, mph, steer) {
  const [v, c] = rolling(id, mph);
  c.steer = steer;
  const h0 = v.heading;
  for (let i = 0; i < 30; i++) V.stepVehicle(v, c, DT, null);
  return (v.heading - h0) * DEG;
}
// A right-angle turn: the thumb goes to the stop in 0.15 s and holds it until the car has turned 90 degrees.
function corner(id, mph, o = {}) {
  const [v, c] = rolling(id, mph);
  if (o.handbrake) c.handbrake = true;
  let t = 0;
  while (v.heading < Math.PI / 2 && t < 8) { c.steer = Math.min(o.wheel || 1, c.steer + DT / 0.15); V.stepVehicle(v, c, DT, null); t += DT; }
  return { side: v.z, mph: speed(v) * MPH, t };
}
const CARS = ['sedan', 'muscle', 'sports', 'suv', 'pickup'];
// The pickup is tall (its full turn is scaled down, tallK): it turns a little less at speed and needs a meter more.
const TALL = { pickup: true };

test('the full wheel turns the car at about the same rate from 10 to 75 mph (it was 65 degrees in half a second at 20 mph and 39 at 50)', () => arcade(() => {
  assert.ok(V.TURN_YAW_MAX > 1.6 && V.TURN_YAW_MAX <= 1.9);
  const out = [];
  for (const id of CARS) {
    const row = [10, 15, 20, 25, 30, 40, 50, 60, 75].map((m) => turned(id, m, 1));
    const lo = Math.min(...row), hi = Math.max(...row);
    out.push(`${id} ${row.map((x) => x.toFixed(0)).join(' ')}`);
    assert.ok(hi <= V.TURN_YAW_MAX * 0.5 * DEG + 0.5, `${id}: never more than the cap, ${hi.toFixed(1)} deg`);
    assert.ok(lo >= (TALL[id] ? 26 : 30) && hi / lo <= (TALL[id] ? 1.75 : 1.45), `${id}: ${lo.toFixed(0)} to ${hi.toFixed(0)} deg in half a second`);
    // Town speeds, where the same thumb move was a spin: within a tenth of each other.
    const town = row.slice(1, 6);
    assert.ok(Math.max(...town) / Math.min(...town) <= (TALL[id] ? 1.4 : 1.12), `${id} from 15 to 40 mph: ${town.map((x) => x.toFixed(0)).join(' ')}`);
    // Half a wheel too (it was 33 degrees at 20 mph and 18 at 50).
    const half = [15, 20, 30, 40, 50].map((m) => turned(id, m, 0.5));
    assert.ok(Math.max(...half) / Math.min(...half) <= (TALL[id] ? 1.9 : 1.5), `${id}, half a wheel: ${half.map((x) => x.toFixed(0)).join(' ')}`);
  }
  console.log(`# degrees turned in half a second on a full wheel, gas held, at 10 15 20 25 30 40 50 60 75 mph\n# ${out.join('\n# ')}`);
}));

test('gas held, full wheel: a right-angle turn from 20 to 40 mph comes round inside a street (it ran 15 m wide from 40 mph and gained speed)', () => arcade(() => {
  const out = [];
  for (const id of CARS) {
    const row = [20, 30, 40, 50, 60].map((m) => corner(id, m));
    out.push(`${id} ${row.map((r) => `${r.side.toFixed(1)} m/${r.mph.toFixed(0)} mph`).join(', ')}`);
    for (let i = 0; i < 3; i++) {
      assert.ok(row[i].side <= (TALL[id] ? 11.6 : 10.6), `${id} from ${20 + 10 * i} mph: ${row[i].side.toFixed(1)} m sideways`);
      assert.ok(row[i].mph <= 33, `${id} from ${20 + 10 * i} mph: ${row[i].mph.toFixed(0)} mph at the end of the corner`);
      assert.ok(row[i].t <= 1.25, `${id} from ${20 + 10 * i} mph: ${row[i].t.toFixed(2)} s`);
    }
    assert.ok(row[3].side <= 14 && row[3].mph <= 36, `${id} from 50 mph: ${row[3].side.toFixed(1)} m, ${row[3].mph.toFixed(0)} mph`);
    assert.ok(row[4].side <= 18 && row[4].mph <= 45, `${id} from 60 mph: ${row[4].side.toFixed(1)} m, ${row[4].mph.toFixed(0)} mph`);
    // The same corner is about the same corner whatever the speed it was entered at (the wall the owner hit).
    assert.ok(row[2].side - row[0].side <= 3, `${id}: 20 and 40 mph corners ${row[0].side.toFixed(1)} and ${row[2].side.toFixed(1)} m`);
  }
  console.log(`# right-angle turn, gas held, from 20 30 40 50 60 mph: sideways room and the speed at its end\n# ${out.join('\n# ')}`);
}));

test('the corner hold is only the hard turn of the player\'s car: nothing under 0.6 of the wheel, on the handbrake, for an AI, from rest, or when a bench switches it off', () => arcade(() => {
  assert.equal(V.cornerHoldShare(0), 0);
  assert.equal(V.cornerHoldShare(V.CORNER_HOLD.from), 0);
  assert.equal(V.cornerHoldShare(1), 1);
  let last = 0;
  for (let s = 0.6; s <= 1.0001; s += 0.02) { const k = V.cornerHoldShare(s); assert.ok(k >= last && k - last < 0.1); last = k; }
  // A lane change's worth of wheel on the gas at 60 mph still gains speed.
  { const [v, c] = rolling('sedan', 60); c.steer = 0.5; const u0 = speed(v); for (let i = 0; i < 60; i++) V.stepVehicle(v, c, DT, null); assert.ok(speed(v) > u0, 'half a wheel keeps accelerating'); }
  // A full wheel takes speed off, and the same with the bench switch does not.
  const held = (flag) => { const [v, c] = rolling('sedan', 60); c.steer = 1; if (flag === false) c.cornerHold = false; for (let i = 0; i < 60; i++) V.stepVehicle(v, c, DT, null); return speed(v) * MPH; };
  assert.ok(held() < 45 && held(false) > 55, `${held().toFixed(0)} and ${held(false).toFixed(0)} mph`);
  // An AI's car (no player input) keeps its own turn.
  { const [v, c] = rolling('sedan', 60, false); c.steer = 1; for (let i = 0; i < 60; i++) V.stepVehicle(v, c, DT, null); assert.ok(speed(v) * MPH > 50, `AI: ${(speed(v) * MPH).toFixed(0)} mph`); }
  // From rest on a full wheel with the gas the car pulls away (a U-turn).
  { const v = V.createVehicle('sedan', 0, 0, 0), c = { steer: 1, throttle: 1, brake: 0, handbrake: false, steerShape: true }; for (let i = 0; i < 90; i++) V.stepVehicle(v, c, DT, null); assert.ok(speed(v) * MPH > 12, `${(speed(v) * MPH).toFixed(0)} mph after 1.5 s`); }
  // The handbrake turn is the player's own tool and is left alone: it still slides the car round.
  const hb = corner('sedan', 40, { handbrake: true });
  assert.ok(hb.t < 1.0 && hb.side < 9, `handbrake at 40 mph: ${hb.side.toFixed(1)} m in ${hb.t.toFixed(2)} s`);
}));
