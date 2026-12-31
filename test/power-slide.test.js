// The power slide (owner 2026-12-09, "steering is not responsive enough,
// especially at high speed"): in Arcade the player's hard steer from about
// 51 mph swings the tail out (no handbrake) and the line tightens, so the
// nose answers at once. Small inputs never reach it, Relaxed has none, the
// AI never gets it, and it lets go cleanly.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../src/entities/vehicle.js';
import { holdSpeed, powerSlideDeg, rearSlipDeg, DT, MPH } from './thumbdriver.js';

function run(id, mph, steer, secs, { preset = 'standard', shape = true, hold = true } = {}) {
  V.setHandlingMode('arcade');
  V.setHandlingPreset(preset);
  try {
    const v = V.createVehicle(id, 0, 0, 0), u = mph / MPH;
    v.vx = u; v.speed = u;
    const c = { steer: 0, throttle: 0, brake: 0, handbrake: false, steerShape: shape };
    for (let i = 0; i < 20; i++) { holdSpeed(v, c, u); V.stepVehicle(v, c, DT, {}); }
    c.steer = steer;
    let ps = 0, slip = 0, h05 = 0;
    for (let i = 0; i < Math.round(secs / DT); i++) {
      if (hold) holdSpeed(v, c, u);
      V.stepVehicle(v, c, DT, {});
      ps = Math.max(ps, powerSlideDeg(v));
      slip = Math.max(slip, rearSlipDeg(v));
      if (i === 29) h05 = v.heading;
    }
    return { v, c, ps, slip, head05: h05 * 180 / Math.PI };
  } finally { V.setHandlingPreset('standard'); }
}

test('power slide: none in town or on small inputs, none in Relaxed, none for the AI', () => {
  for (const id of ['sedan', 'sports', 'suv']) {
    assert.equal(run(id, 45, 1, 1.5).ps, 0, `${id} full wheel at 45 mph`);
    assert.equal(run(id, 90, 0.3, 1.5).ps, 0, `${id} 30 percent at 90 mph (a lane change)`);
    assert.equal(run(id, 90, 0.6, 1.5).ps, 0, `${id} 60 percent at 90 mph (0.31.5: a held curve)`);
    assert.equal(run(id, 80, 1, 1.5, { preset: 'relaxed' }).ps, 0, `${id} Relaxed`);
    assert.equal(run(id, 80, 1, 1.5, { shape: false }).ps, 0, `${id} AI driver`);
  }
});

test('power slide: a full wheel at speed swings the tail out 7 to 16 degrees and the nose answers at once', () => {
  for (const id of ['sedan', 'sports', 'compact', 'police', 'muscle']) {
    for (const mph of [70, 100]) {
      const r = run(id, mph, 1, 1.5);
      // 0.31.5 (owner: "trigger happy and impossible to control"): was 10 to 21 degrees.
      assert.ok(r.ps >= 7 && r.ps <= 16, `${id} at ${mph} mph: slide ${r.ps.toFixed(1)} deg`);
      assert.ok(r.slip < 4, `${id} at ${mph} mph: only the slide it asked for (${r.slip.toFixed(1)} deg past it)`);
      // At 100 mph the planted car alone turned 21 degrees in the first half second.
      assert.ok(r.head05 >= 26, `${id} at ${mph} mph: ${r.head05.toFixed(0)} deg in 0.5 s`);
    }
  }
});

test('power slide: it costs speed, and let go it lines up within 0.6 s with no swing the other way', () => {
  const r = run('sedan', 90, 1, 1.5, { hold: false });
  assert.ok(r.v.speed * MPH < 88, `the slide scrubs speed (${(r.v.speed * MPH).toFixed(1)} mph)`);
  r.c.steer = 0;
  let other = 0, t = 0;
  for (let i = 0; i < 60 && r.v.slide !== 0; i++, t += DT) {
    V.stepVehicle(r.v, r.c, DT, {});
    if (r.v.slide < 0) other = Math.min(other, r.v.slide);
  }
  assert.equal(r.v.slide, 0, 'lined up');
  assert.ok(t <= 0.6, `${t.toFixed(2)} s`);
  assert.equal(other, 0);
  assert.equal(r.v.psOn, false);
});

test('power slide: the handbrake takes over a power slide', () => {
  const r = run('sedan', 80, 1, 0.6);
  assert.ok(r.v.psOn);
  r.c.handbrake = true;
  V.stepVehicle(r.v, r.c, DT, {});
  assert.equal(r.v.psOn, false);
  assert.equal(r.v.powerSlide, 0);
});

test('steering at speed is progressive: no snap from part of the wheel, a strong full wheel (0.31.5)', () => {
  // Owner 2026-12-09: "Steering, especially at high speed, is a mess. Trigger happy and
  // impossible to control." On 0.31.1 the sedan at 100 mph turned 4 degrees in the first half
  // second at 30 percent and 12 at 50 (three times as much), with the tail already sliding.
  // Now every tenth of the wheel adds a similar, small step, and the slide only starts past 60 percent.
  assert.equal(V.MID_ON, false);
  for (const mph of [90, 110]) {
    let last = 0;
    for (let s = 0.3; s <= 1.001; s += 0.1) {
      const h = run('sedan', mph, s, 0.6).head05;
      assert.ok(h > last, `${mph} mph: ${s.toFixed(1)} turns more than ${(s - 0.1).toFixed(1)}`);
      if (last > 0) assert.ok(h - last <= 8.5, `${mph} mph: ${s.toFixed(1)} adds ${(h - last).toFixed(1)} deg over the last tenth`);
      last = h;
    }
    // Owner 2026-12-25, on the card: at speed the steering "answers too little" (half a wheel was 7 degrees at
    // 100 mph). Deliberate re-pin: the limit was 9; half a wheel is now 8 to 10 degrees, still under the 12 of
    // the "trigger happy" build, and may not fall back under 8.
    const half = run('sedan', mph, 0.5, 0.6).head05;
    assert.ok(half <= 10.5, `half a wheel at ${mph} mph stays a curve, not a swerve (${half.toFixed(1)} deg)`);
    assert.ok(half >= 8, `half a wheel at ${mph} mph answers (${half.toFixed(1)} deg)`);
    assert.ok(last >= 26, `a full wheel at ${mph} mph still turns hard (${last.toFixed(0)} deg)`);
  }
  // The lifted middle (LIFT) starts past a tenth of the wheel and is the gentler exponent from 40 percent.
  assert.ok(V.LIFT_ON && V.LIFT[0] === 0.1 && V.LIFT[1] === 0.4 && V.LIFT_K === 0.3);
  const e40 = V.steerShapeExp(40);
  assert.ok(Math.abs(V.shapeSteerBySpeed(0.5, 40) - Math.pow(0.5, 1 + (e40 - 1) * 0.3)) < 1e-12);
  for (const y of [0.05, 0.2, 0.46, 0.9]) assert.ok(Math.abs(V.shapeSteerBySpeed(V.unshapeSteerBySpeed(y, 40), 40) - y) < 1e-9, `inverse at ${y}`);
  assert.ok(Math.abs(V.unshapeSteerBySpeed(-0.46, 40) + V.unshapeSteerBySpeed(0.46, 40)) < 1e-12 && V.unshapeSteerBySpeed(1, 40) === 1);
  // Small corrections stay soft: a tenth of the wheel is still shaped down.
  assert.ok(Math.abs(V.shapeSteerBySpeed(0.1, 40) - Math.pow(0.1, V.steerShapeExp(40))) < 1e-12);
  assert.equal(V.shapeSteerBySpeed(1, 40), 1);
});

test('power slide by class: the muscle car hangs out widest, sports and SUVs less, heavy trucks never', () => {
  const at = (id) => run(id, 80, 1, 1.2).ps;
  const sedan = at('sedan'), muscle = at('muscle'), sports = at('sports'), suv = at('suv');
  assert.ok(muscle > sedan * 1.2, `muscle ${muscle.toFixed(1)} against sedan ${sedan.toFixed(1)}`);
  assert.ok(sports < sedan && suv < sedan, `sports ${sports.toFixed(1)}, suv ${suv.toFixed(1)}`);
  assert.equal(at('truck'), 0);
});

test('a held power slide scores as a drift, also a partial one (0.30.x)', async () => {
  const { createScore, PS_DRIFT } = await import('../src/systems/score.js');
  const { createEvents } = await import('../src/core/events.js');
  const { defaultProgress } = await import('../src/core/save.js');
  const run1 = (slide, psOn) => {
    const v = { kind: 'car', x: 0, z: 0, y: 0, speed: 30, slip: 0.2, slide, psOn };
    const game = { events: createEvents(), progress: defaultProgress(), vehicles: [v], time: 0, player: { mode: 'car', vehicle: v, x: 0, z: 0 } };
    const sc = createScore(game);
    for (let i = 0; i < 90; i++) sc.fixedUpdate(DT);
    game.player.vehicle = null;
    sc.fixedUpdate(DT);
    return game.progress.score ? game.progress.score.best.drift : 0;
  };
  assert.ok(PS_DRIFT > 0.1 && PS_DRIFT < 0.15);
  assert.ok(run1(0.15, true) > 0, 'a 9 degree power slide held 1.5 s scores');
  assert.ok(!(run1(0.15, false) > 0), 'the same slip without the power slide does not');
  assert.ok(!(run1(0.08, true) > 0), 'a small one does not');
});

test('power slide: it eases in, so the turn builds evenly past two thirds of the wheel (no one-frame snap of the nose)', () => {
  // Owner 2026-12-31. At the flat psRate a small slide arrived in one step: at 65 mph the turn read
  // 17, then 94, then 31 degrees a second on three steps running at 70 percent of the wheel.
  for (const id of ['kestrel', 'sedan', 'sports']) {
    for (const mph of [65, 80]) {
      let before = 0;
      for (const wheel of [0.65, 0.7, 0.75, 0.8]) {
        const v = V.createVehicle(id, 0, 0, 0);
        const c = { steer: 0, throttle: 1, brake: 0, handbrake: false, steerShape: true };
        for (let i = 0; i < 6000 && v.speed * MPH < mph; i++) V.stepVehicle(v, c, DT, {});
        c.steer = wheel;
        let peak = 0, jump = 0, last = 0;
        for (let i = 0; i < 90; i++) {
          V.stepVehicle(v, c, DT, {});
          const r = Math.abs(v.yawRate) * 180 / Math.PI;
          if (r > peak) peak = r;
          if (i > 0 && Math.abs(r - last) > jump) jump = Math.abs(r - last);
          last = r;
        }
        assert.ok(jump < 40, `${id} at ${mph} mph, wheel ${wheel}: the turn changed ${jump.toFixed(0)} deg/s in one step`);
        assert.ok(peak >= before, `${id} at ${mph} mph: more wheel, more turn (${peak.toFixed(0)} after ${before.toFixed(0)})`);
        if (before > 0) assert.ok(peak < before * 1.5, `${id} at ${mph} mph, wheel ${wheel}: ${peak.toFixed(0)} deg/s after ${before.toFixed(0)} a notch below`);
        before = peak;
      }
    }
  }
});
