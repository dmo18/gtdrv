// Feels real (docs/DESIGN_SB.md 2.5, item A1): speedometer, trip meter,
// clock length, walk and run speeds, the ETA rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MPH, METERS_PER_MILE, mphToMs, holdSeconds, createTrip, tripStep, tripMiles, DAY_MINUTES, FIRST_START_HOUR,
  PLAYER_WALK, PLAYER_RUN, PEOPLE, etaSeconds, etaWithin, ETA, TRIPS, DISTANCES, cruiseMs, TRAFFIC, SIGNAL_AVENUE,
} from '../src/core/realfeel.js';
import { speedMph } from '../src/core/units.js';
import { createWalker, stepWalker } from '../src/entities/onfoot.js';
import { createCollisionWorld } from '../src/world/collision.js';

test('speedometer: ground speed in m/s times 2.23694; 30 mph over 1,000 m takes 74.6 s', () => {
  assert.equal(MPH, 2.23694);
  // the HUD reads km/h through core/units.js: the same factor within 0.001 %
  assert.ok(Math.abs(speedMph(13.41 * 3.6) - 13.41 * MPH) < 1e-3);
  const s = holdSeconds(1000, 30);
  assert.ok(Math.abs(s - 74.6) / 74.6 < 0.01, `${s.toFixed(2)} s`);
  // the trip meter of that drive, stepped at 1/60 s
  const t = createTrip();
  const v = mphToMs(30);
  let x = 0;
  for (let i = 0; x < 1000; i++) { tripStep(t, x, 0); x += v / 60; }
  assert.equal(tripMiles(t), 0.6);
  assert.equal(Math.round((DISTANCES.oceanDrive5to15 / METERS_PER_MILE) * 10) / 10, 0.9);
});

test('day clock: 2 s a game minute by day, 1 s by night, a 38 minute day; first start 5:30 PM', () => {
  assert.equal(DAY_MINUTES, 38);
  assert.equal(FIRST_START_HOUR, 17.5);
});

test('walk and run: the player walks 1.6 m/s and runs 5.0 on open ground; people 1.4, 1.8, 5.0', () => {
  assert.equal(PLAYER_WALK, 1.6);
  assert.equal(PLAYER_RUN, 5.0);
  assert.deepEqual(PEOPLE, { walk: 1.4, brisk: 1.8, flee: 5.0 });
  const world = { collision: createCollisionWorld(), onRoad: () => true, shoreDist: () => 100 };
  for (const [sprint, want, steps] of [[false, 1.6, 120], [true, 5.0, 90]]) {
    const w = createWalker(0, 0, 0);
    for (let i = 0; i < steps; i++) stepWalker(w, { moveX: 0, moveY: 1, sprint }, 1 / 60, world, 0);
    assert.ok(Math.abs(w.speed - want) < want * 0.05, `${sprint ? 'run' : 'walk'} ${w.speed.toFixed(2)}`);
  }
});

test('ETA: length at 0.85 of the limit, 12 s a signal, 4 s a stop sign; within 20 percent', () => {
  const ocean = [{ length: DISTANCES.oceanDrive5to15, name: 'Ocean Drive', cls: 'tertiary', mph: 0 }];
  const t = etaSeconds(ocean, 0, 0);
  assert.ok(Math.abs(t - 1479 / mphToMs(17)) < 1e-6);
  assert.equal(etaSeconds(ocean, 3, 2) - t, 3 * ETA.perSignal + 2 * ETA.perStop);
  assert.ok(etaWithin(100, 119) && !etaWithin(100, 130));
  assert.deepEqual(TRIPS.oceanDrive.band, [210, 330]);
  assert.deepEqual(TRIPS.washington.band, [270, 420]);
  assert.deepEqual(TRIPS.collins.band, [270, 420]);
  // traffic: never more than 5 mph over
  assert.ok(cruiseMs({ mph: 30 }, TRAFFIC.factor[1]) <= mphToMs(35) + 1e-9);
  assert.ok(Math.abs(cruiseMs({ mph: 100 }, 1.08) - mphToMs(105)) < 1e-9);
  const S = SIGNAL_AVENUE;
  assert.equal(S.avenueGreen + S.avenueYellow + S.allRed1 + S.streetGreen + S.streetYellow + S.allRed2, S.cycle);
});
