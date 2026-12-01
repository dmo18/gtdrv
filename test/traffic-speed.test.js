// Real traffic speeds (docs/DESIGN_SB.md 2.5, item C2): cruise from the map's
// edge.mph, signal phase lengths, the pull-away limiter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { driverFactor, edgeCruise, driverAccel, driverBrake, driverTurn, createAccelLimit, stepAccelLimit, idUnit } from '../src/core/trafficspeed.js';
import { SIGNAL_PLANS, TRAFFIC, mphToMs, msToMph } from '../src/core/realfeel.js';
import { signalState } from '../src/world/citygen.js';

test('cruise speed follows edge.mph, else the street or class', () => {
  const mph = (e, f) => msToMph(edgeCruise(e, f));
  assert.ok(Math.abs(mph({ mph: 20 }, 1) - 20) < 1e-9, 'Ocean Drive tag');
  assert.ok(Math.abs(mph({ mph: 35, name: 'Washington Avenue' }, 1) - 35) < 1e-9, 'the tag beats the name');
  assert.ok(Math.abs(mph({ name: 'Collins Avenue' }, 1) - 30) < 1e-9, 'by name');
  assert.ok(Math.abs(mph({ cls: 'residential' }, 1) - 25) < 1e-9, 'by class');
  assert.ok(Math.abs(mph({ cls: 'service' }, 1) - 15) < 1e-9, 'alley and service');
  assert.ok(Math.abs(mph({ name: 'Julia Tuttle Causeway' }, 1) - 45) < 1e-9, 'causeway');
  // Never more than 5 mph over, whatever the factor.
  assert.ok(mph({ mph: 20 }, 1.08) <= 25 + 1e-9);
  assert.ok(Math.abs(mph({ mph: 20 }, 1.08) - 21.6) < 1e-6);
  assert.ok(mph({ mph: 60 }, 1.08) <= 65 + 1e-9);
});

test('driver factor and rates stay in the bands of 2.5 and spread over ids', () => {
  assert.equal(driverFactor(0), TRAFFIC.factor[0]);
  assert.ok(Math.abs(driverFactor(1) - TRAFFIC.factor[1]) < 1e-12);
  const seen = new Set();
  for (let id = 0; id < 400; id++) {
    const a = driverAccel(id), b = driverBrake(id), t = msToMph(driverTurn(id));
    assert.ok(a >= 1.5 && a <= 2.5, 'accel ' + a);
    assert.ok(b >= 2.5 && b <= 3.5, 'brake ' + b);
    assert.ok(t >= 9 - 1e-9 && t <= 13 + 1e-9, 'turn ' + t);
    seen.add(Math.round(a * 50));
    assert.equal(driverAccel(id), a, 'same id, same value');
  }
  assert.ok(seen.size > 20, 'accelerations are spread');
  assert.ok(idUnit(7, 1) >= 0 && idUnit(7, 1) <= 1);
});

test('signal phase lengths: 80 s on the avenues, 100 s on 5th Street', () => {
  const sum = (p) => p.reduce((a, b) => a + b, 0);
  assert.deepEqual(SIGNAL_PLANS[80], [40, 4, 2, 28, 4, 2]);
  assert.deepEqual(SIGNAL_PLANS[100], [56, 4, 2, 32, 4, 2]);
  assert.equal(sum(SIGNAL_PLANS[80]), 80);
  assert.equal(sum(SIGNAL_PLANS[100]), 100);
  // The game's signalState follows the plan: main green 40 s, yellow 4, then both red 2 s.
  const node = { signal: true, plan: 80, phase: 0, mainH: true };
  const at = (t, hor) => signalState(node, hor, t);
  assert.equal(at(0, true), 'green');
  assert.equal(at(39.5, true), 'green');
  assert.equal(at(41, true), 'amber');
  assert.equal(at(45, true), 'red');
  assert.equal(at(45, false), 'red', 'all red for 2 s');
  assert.equal(at(47, false), 'green');
  assert.equal(at(76, false), 'amber');
});

test('the pull-away limiter holds a strong car to its own rate', () => {
  // A car that would gain 6 m/s2 at full throttle (throttle * 6), asked for 2 m/s2.
  const st = createAccelLimit();
  let sp = 0;
  const dt = 1 / 60;
  const want = 2;
  for (let i = 0; i < 60 * 8; i++) {
    const thr = stepAccelLimit(st, sp, 1, want, dt);
    sp += thr * 6 * dt;
  }
  const a = sp / 8;
  assert.ok(a > 1.6 && a < 2.5, 'mean pull-away ' + a.toFixed(2) + ' m/s2');
  // A gentle request passes through untouched.
  const st2 = createAccelLimit();
  assert.equal(stepAccelLimit(st2, 0, 0.05, 2, dt), 0.05);
  assert.ok(mphToMs(30) > 13 && mphToMs(30) < 13.5);
});
