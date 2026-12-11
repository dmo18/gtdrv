import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCity, lanePoint, signalState, canDrive } from '../src/world/citygen.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createVehicle, stepVehicle, collideVehicles } from '../src/entities/vehicle.js';
import { createRng } from '../src/core/rng.js';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { createParkedCars } from '../src/systems/parked.js';
import { createDriver, placeDriver, driveStep, createTraffic, STEADY_M, RAMP_CRAWL, isArterial } from '../src/systems/traffic.js';
import { createStunts, LAUNCH_VY } from '../src/systems/stunts.js';
import { makeSpot, rampHeight } from '../src/world/stunts.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';

const DT = 1 / 60;
const city = generateCity();
const collision = createCollisionWorld();
for (const b of city.buildings) collision.addBox(b.x0, b.z0, b.x1, b.z1, b.h, b.kind);

const extAt = (n, e) => (e.horizontal ? n.hx : n.hz);
const otherEnd = (e, from) => (e.a === from ? e.b : e.a);

function makeCar(seed, edgeId, from, d, { lane = -1, spec = 'sedan', speed = 0 } = {}) {
  const rng = createRng(seed);
  const v = createVehicle(spec, 0, 0, 0, rng);
  const dr = createDriver(city, rng);
  placeDriver(dr, v, edgeId, from, d, lane);
  v.vx = Math.cos(v.heading) * speed;
  v.vz = Math.sin(v.heading) * speed;
  v.speed = speed;
  v.ai = dr;
  v.driver = dr;
  return v;
}

// Simulates like the game does: step every awake vehicle, resolve
// car-car contacts, then let the drivers set next step's controls.
function simulate(vehicles, seconds, { t0 = 0, onStep = null } = {}) {
  const world = { collision, city, time: t0 };
  const ctx = { time: t0, vehicles };
  const steps = Math.round(seconds / DT);
  for (let k = 0; k < steps; k++) {
    world.time += DT;
    ctx.time = world.time;
    for (const v of vehicles) {
      if (v.asleep) continue;
      stepVehicle(v, v.ai ? v.controls : null, DT, world);
      if (!v.ai && Math.abs(v.speed) < 0.02 && Math.abs(v.yawRate) < 0.02) v.asleep = true;
    }
    for (let i = 0; i < vehicles.length; i++) {
      for (let j = i + 1; j < vehicles.length; j++) {
        const a = vehicles[i], b = vehicles[j];
        if (a.asleep && b.asleep) continue;
        if (collideVehicles(a, b)) {
          a.asleep = false;
          b.asleep = false;
        }
      }
    }
    if (onStep) onStep(world.time, k);
    for (const v of vehicles) if (v.ai) driveStep(v.ai, v, DT, ctx);
  }
}

const inJunctionZone = (x, z, m = 8) => city.nodes.some((n) => Math.abs(x - n.x) < n.hx + m && Math.abs(z - n.z) < n.hz + m);

// Distance to the nearest lane center line of any edge.
function laneDist(x, z) {
  let best = Infinity;
  const p = { x: 0, z: 0, heading: 0 };
  for (const e of city.edges) {
    const a = city.nodes[e.a], b = city.nodes[e.b];
    const ux = (b.x - a.x) / e.length, uz = (b.z - a.z) / e.length;
    const t = (x - a.x) * ux + (z - a.z) * uz;
    if (t < 0 || t > e.length) continue;
    for (const from of [e.a, e.b]) {
      const d = from === e.a ? t : e.length - t;
      for (let l = 0; l < (e.avenue ? 2 : 1); l++) {
        lanePoint(city, e, from, d, l, p);
        best = Math.min(best, Math.hypot(x - p.x, z - p.z));
      }
    }
  }
  return best;
}

const central = (filter) =>
  city.edges
    .filter((e) => !e.causeway && filter(e))
    .map((e) => {
      const a = city.nodes[e.a], b = city.nodes[e.b];
      return { e, r: Math.hypot((a.x + b.x) / 2, (a.z + b.z) / 2) };
    })
    .sort((p, q) => p.r - q.r)
    .map((p) => p.e);

test('an AI car follows its lane through junctions without hitting anything', () => {
  const e = central((x) => !x.avenue && x.length > 80)[0];
  const v = makeCar(11, e.id, e.a, extAt(city.nodes[e.a], e) + 10, { speed: 8 });
  let maxSpeed = 0, maxDev = 0, maxImpact = 0;
  simulate([v], 60, {
    onStep() {
      maxSpeed = Math.max(maxSpeed, Math.abs(v.speed));
      maxImpact = Math.max(maxImpact, v.impact);
      if (!inJunctionZone(v.x, v.z)) maxDev = Math.max(maxDev, laneDist(v.x, v.z));
    },
  });
  assert.equal(maxImpact, 0, 'touched a building');
  assert.ok(maxDev < 3, `lane deviation ${maxDev.toFixed(2)} m`);
  assert.ok(v.ai.junctions >= 3, `passed ${v.ai.junctions} junctions`);
  assert.ok(maxSpeed <= 20, `max speed ${maxSpeed.toFixed(1)}`);
  assert.ok(!v.ai.stuck && !v.ai.dead);
});

test('stops for a red light and goes on green', () => {
  // A signaled junction approached along a long edge.
  let T = null, E = null;
  for (const n of city.nodes) {
    if (!n.signal) continue;
    E = n.edges.map((id) => city.edges[id]).find((e) => e.length > 85 && !e.causeway);
    if (E) {
      T = n;
      break;
    }
  }
  assert.ok(T, 'found a signaled junction');
  const F = city.nodes[otherEnd(E, T.id)];
  // Start just as the light turns red for this approach.
  let t0 = 0;
  while (!(signalState(T, E.horizontal, t0) === 'red' && signalState(T, E.horizontal, t0 - 0.05) === 'amber')) t0 += 0.05;
  const v = makeCar(5, E.id, F.id, extAt(F, E) + 8, { speed: 6 });
  const ux = (T.x - F.x) / E.length, uz = (T.z - F.z) / E.length;
  const boxEdge = E.length - extAt(T, E);
  let maxFrontRed = -Infinity, minSpeedRed = Infinity, passedOnGreen = false, maxImpact = 0;
  simulate([v], 26, {
    t0,
    onStep(time) {
      const front = (v.x - F.x) * ux + (v.z - F.z) * uz + v.spec.length / 2;
      const light = signalState(T, E.horizontal, time);
      maxImpact = Math.max(maxImpact, v.impact);
      if (light === 'red' && v.ai.junctions === 0) {
        maxFrontRed = Math.max(maxFrontRed, front);
        if (front > boxEdge - 12) minSpeedRed = Math.min(minSpeedRed, Math.abs(v.speed));
      }
      if (light === 'green' && v.ai.junctions > 0) passedOnGreen = true;
    },
  });
  assert.ok(maxFrontRed < boxEdge, `front reached ${(maxFrontRed - boxEdge).toFixed(2)} m past the box edge`);
  assert.ok(minSpeedRed < 0.3, `slowest while red ${minSpeedRed.toFixed(2)} m/s`);
  assert.ok(passedOnGreen, 'went through on green');
  assert.equal(maxImpact, 0);
});

test('stops behind a stationary car in its lane without hitting it', () => {
  const e = central((x) => !x.avenue && x.length > 90)[0];
  const from = e.a;
  const d0 = extAt(city.nodes[from], e) + 6;
  const v = makeCar(3, e.id, from, d0, { lane: 0, speed: 10 });
  const p = lanePoint(city, e, from, d0 + 30, 0);
  const block = createVehicle('sedan', p.x, p.z, p.heading);
  let maxImpact = 0;
  simulate([v, block], 9, { onStep() { maxImpact = Math.max(maxImpact, v.impact, block.impact); } });
  const gap = Math.hypot(block.x - v.x, block.z - v.z) - v.spec.length / 2 - block.spec.length / 2;
  assert.equal(maxImpact, 0, 'hit the stopped car');
  assert.ok(Math.abs(v.speed) < 0.3, `still moving at ${v.speed.toFixed(2)}`);
  assert.ok(gap > 0.5 && gap < 8, `gap ${gap.toFixed(2)} m`);
  // After waiting a while it backs up a little and steers round it.
  simulate([v, block], 25, { onStep() { maxImpact = Math.max(maxImpact, v.impact, block.impact); } });
  assert.ok(maxImpact < 2, `impact while passing ${maxImpact.toFixed(2)}`);
  const past = (v.x - block.x) * Math.cos(block.heading) + (v.z - block.z) * Math.sin(block.heading);
  assert.ok(past > 5, `got ${past.toFixed(1)} m past it`);
});

test('a stunt ramp in the lane: cars and a bus go over it at a crawl and never fly off it', () => {
  // (A bus at the limit flew off an Ocean Drive Kicker, landed badly, its
  // driver ran and the empty bus blocked the lane: the a1 trip stall.)
  const e = central((x) => !x.avenue && x.length > 90)[0];
  const from = e.a;
  const d0 = extAt(city.nodes[from], e) + 6;
  const R = lanePoint(city, e, from, d0 + 40, 0);
  const spot = makeSpot('stunt_lane', 'Lane Kicker', R.x, R.z, R.heading);
  const launchV = LAUNCH_VY / Math.tan(spot.angle);
  const keep = city.rampSpots;
  city.rampSpots = [spot];
  try {
    for (const spec of ['sedan', 'citybus']) {
      const v = makeCar(5, e.id, from, d0, { lane: 0, spec, speed: 10 });
      const game = { events: createEvents(), vehicles: [v], progress: defaultProgress(), player: { vehicle: null }, time: 0 };
      const stunts = createStunts(game, { spots: city.rampSpots });
      const world = { collision, city, time: 0 }, ctx = { time: 0, vehicles: [v] };
      let flew = false, fastest = 0;
      for (let k = 0; k < 20 * 60; k++) {
        world.time += DT;
        ctx.time = world.time;
        v.px = v.x;
        v.pz = v.z;
        if (!(v.air && v.air.on)) stepVehicle(v, v.controls, DT, world);
        stunts.fixedUpdate(DT);
        if (v.air && v.air.on) flew = true;
        if (rampHeight(spot, v.x, v.z) > 0) fastest = Math.max(fastest, Math.abs(v.speed));
        driveStep(v.ai, v, DT, ctx);
      }
      const past = (v.x - spot.x) * spot.ax + (v.z - spot.z) * spot.az;
      assert.ok(!flew, `${spec} flew off the ramp`);
      assert.ok(fastest > 0 && fastest <= RAMP_CRAWL + 0.3 && fastest < launchV, `${spec} over the ramp at ${fastest.toFixed(2)} m/s`);
      assert.ok(past > spot.half + 10, `${spec} only ${past.toFixed(1)} m past the ramp`);
    }
  } finally {
    city.rampSpots = keep;
  }
});

test('a bus keeps to the main roads: it never turns into a side street where a main road leads on', () => {
  // (A school bus that wandered down 11th Street in South Beach could not
  // make the turn onto one lane Ocean Drive, wedged on the signal mast and
  // stood there for good: the a1 Ocean Drive trip waited behind it.)
  const sb = createMiamiCity(JSON.parse(fs.readFileSync(new URL('../src/world/data/south-beach.json', import.meta.url), 'utf8')), { region: 'south-beach' });
  const legalOn = (eId, n) => sb.nodes[n].edges.filter((id) => id !== eId && canDrive(sb.edges[id], n));
  let checked = 0, sedanSide = 0;
  for (const e of sb.edges.filter((x) => isArterial(x) && x.length > 40)) {
    for (const from of [e.a, e.b]) {
      if (!canDrive(e, from)) continue;
      const to = e.a === from ? e.b : e.a;
      const outs = legalOn(e.id, to);
      if (!outs.some((id) => isArterial(sb.edges[id])) || outs.every((id) => isArterial(sb.edges[id]))) continue;
      for (let seed = 1; seed <= 6; seed++) {
        for (const spec of ['citybus', 'schoolbus', 'sedan']) {
          const rng = createRng(seed * 101 + e.id);
          const v = createVehicle(spec, 0, 0, 0, rng);
          const dr = createDriver(sb, rng);
          placeDriver(dr, v, e.id, from, 10);
          if (spec === 'sedan') { if (!isArterial(sb.edges[dr.e1])) sedanSide++; continue; }
          checked++;
          assert.ok(isArterial(sb.edges[dr.e1]), `${spec} on ${e.name} turned into ${sb.edges[dr.e1].name}`);
        }
      }
    }
  }
  assert.ok(checked > 50, `only ${checked} bus choices checked`);
  assert.ok(sedanSide > 0, 'cars still take the side streets');
});

function crowd(seed) {
  const rng = createRng(seed);
  const edges = central((e) => e.length > 80).slice(0, 40);
  const cars = [];
  for (let k = 0; k < 8; k++) {
    const e = edges[(k * 5 + rng.int(0, 4)) % edges.length];
    const from = rng.next() < 0.5 ? e.a : e.b;
    const v = makeCar(seed * 31 + k, e.id, from, extAt(city.nodes[from], e) + 10 + rng.range(0, 20), {
      speed: 6, spec: k % 4 === 3 ? 'truck' : 'sedan',
    });
    if (cars.some((o) => Math.hypot(o.x - v.x, o.z - v.z) < 12)) continue;
    cars.push(v);
  }
  // Parked cars along the curbs nearby, asleep until touched.
  const parked = city.parkingSpots
    .filter((s) => !s.lot && Math.hypot(s.x, s.z) < 320)
    .map((s, i) => {
      const v = createVehicle(i % 7 === 0 ? 'pickup' : 'compact', s.x, s.z, s.heading);
      v.asleep = true;
      return v;
    });
  return { cars, all: [...cars, ...parked] };
}

test('eight AI cars drive together for two minutes without crashing', () => {
  const { cars, all } = crowd(7);
  assert.ok(cars.length >= 7);
  let maxImpact = 0;
  simulate(all, 120, {
    onStep() {
      for (const v of cars) {
        if (v.impact > maxImpact) maxImpact = v.impact;
        assert.ok(Number.isFinite(v.x + v.z + v.heading + v.speed), 'NaN');
      }
    },
  });
  assert.ok(maxImpact <= 2, `collision at ${maxImpact.toFixed(2)} m/s`);
  const moved = cars.reduce((n, v) => n + v.ai.junctions, 0);
  assert.ok(moved >= cars.length * 3, `junctions passed ${moved}`);
});

test('same seed gives the same result', () => {
  const run = () => {
    const { cars, all } = crowd(21);
    simulate(all, 30);
    return cars.map((v) => [v.x, v.z, v.heading]);
  };
  assert.deepEqual(run(), run());
});

test('traffic system spawns around the player and despawns far cars', () => {
  const vehicles = [];
  const game = {
    city, collision, vehicles, rng: createRng(9), time: 0, quality: 1,
    player: { x: city.spawn.x, z: city.spawn.z, y: 0, heading: 0, vehicle: null },
    addVehicle(v) {
      vehicles.push(v);
    },
    removeVehicle(v) {
      vehicles.splice(vehicles.indexOf(v), 1);
      v.removed = true;
    },
  };
  const traffic = createTraffic(game, { max: 6 });
  const world = { collision, city, time: 0 };
  let minSpawn = Infinity;
  for (let k = 0; k < 60 * 6; k++) {
    game.time += DT;
    world.time = game.time;
    for (const v of vehicles) stepVehicle(v, v.controls, DT, world);
    const before = vehicles.length;
    traffic.fixedUpdate(DT);
    for (let i = before; i < vehicles.length; i++) {
      const v = vehicles[i];
      minSpawn = Math.min(minSpawn, Math.hypot(v.x - game.player.x, v.z - game.player.z));
      assert.ok(v.traffic && v.ai && !v.asleep && v.controls);
    }
  }
  assert.ok(traffic.count > 0 && traffic.count <= 6, `count ${traffic.count}`);
  assert.ok(minSpawn >= 90, `spawned ${minSpawn.toFixed(0)} m away`);
  // The player steals one: it is no longer managed.
  const stolen = traffic.cars[0];
  stolen.driver = 'player';
  traffic.fixedUpdate(DT);
  assert.ok(!traffic.cars.includes(stolen) && !stolen.ai && !stolen.controls);
  // Far away out at sea: everything else is despawned, nothing spawns.
  game.player.x = 0;
  game.player.z = -1400;
  for (let k = 0; k < 120; k++) traffic.fixedUpdate(DT);
  assert.equal(traffic.count, 0);
});

// ---------------------------------------------------------------------
// Street life on the Miami map (docs/PLAN_V1.md W8): the first view's
// moving cars, parked cars in parking lots, service vehicles in traffic.
// ---------------------------------------------------------------------
const miami = createMiamiCity(JSON.parse(fs.readFileSync(new URL('../src/world/data/miami.json', import.meta.url), 'utf8')));
const miamiCol = createCollisionWorld();
for (const b of miami.buildings) miamiCol.addBox(b.x0, b.z0, b.x1, b.z1, b.h, b.kind);
const sv = miami.startView;

function miamiGame(seed, clock = 9) {
  const g = {
    city: miami, collision: miamiCol, rng: createRng(seed), vehicles: [], time: 0, clock, quality: 1,
    player: { x: sv.spawn.x, z: sv.spawn.z, y: 0, heading: sv.spawn.heading, vehicle: null },
    addVehicle(v) { this.vehicles.push(v); return v; },
    removeVehicle(v) { const i = this.vehicles.indexOf(v); if (i >= 0) this.vehicles.splice(i, 1); v.removed = true; },
    events: { emit() {} },
  };
  g.world = { collision: miamiCol, city: miami, time: 0 };
  return g;
}
// The title camera's view: 45 degrees either side of the spawn heading.
function inFirstView(x, z, R = 120) {
  const fx = Math.cos(sv.spawn.heading), fz = Math.sin(sv.spawn.heading);
  const cx = sv.spawn.x - fx * sv.camera.back - fz * sv.camera.side, cz = sv.spawn.z - fz * sv.camera.back + fx * sv.camera.side;
  const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
  return d > 1 && d <= R && (dx * fx + dz * fz) / d > Math.cos(Math.PI / 4);
}
const minGap = (vs) => {
  let m = Infinity;
  for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) m = Math.min(m, Math.hypot(vs[i].x - vs[j].x, vs[i].z - vs[j].z));
  return m;
};

test('first view: at least 6 moving cars, none closer than 8 m, still moving and apart after 8 s', () => {
  for (const seed of [42, 7, 99]) {
    const g = miamiGame(seed);
    const traffic = createTraffic(g);
    const n = traffic.seedStart(sv.traffic);
    assert.ok(n >= 6, `seed ${seed}: ${n} start cars`);
    const seen = g.vehicles.filter((v) => inFirstView(v.x, v.z));
    assert.ok(seen.length >= 6, `seed ${seed}: ${seen.length} in the first view`);
    for (const v of g.vehicles) assert.ok(v.traffic && Math.abs(v.speed) > 3, 'moving');
    assert.ok(minGap(g.vehicles) >= 8, `seed ${seed}: closest start cars ${minGap(g.vehicles).toFixed(1)} m`);
    // Eight seconds on: nobody has piled up.
    const start = g.vehicles.slice();
    let gap = Infinity;
    for (let k = 0; k < 60 * 8; k++) {
      g.time += DT;
      g.world.time = g.time;
      for (const v of g.vehicles) stepVehicle(v, v.controls, DT, g.world);
      traffic.fixedUpdate(DT);
      // Cars passing in opposite lanes come close by design: only pairs going the same way.
      const sv0 = start.filter((v) => !v.removed);
      for (let i = 0; i < sv0.length; i++) {
        for (let j = i + 1; j < sv0.length; j++) {
          if (Math.cos(sv0[i].heading - sv0[j].heading) > 0) gap = Math.min(gap, Math.hypot(sv0[i].x - sv0[j].x, sv0[i].z - sv0[j].z));
        }
      }
    }
    assert.ok(gap >= 4, `seed ${seed}: closest approach ${gap.toFixed(1)} m`);
    const movers = start.filter((v) => !v.removed && Math.abs(v.speed) > 2).length;
    assert.ok(movers >= 5, `seed ${seed}: ${movers} still moving`);
  }
});

test('parked cars fill the parking lots near the player (6 in the first view)', () => {
  const g = miamiGame(3);
  const parked = createParkedCars(g);
  // The start fill is spread over the first second (two spawns a step).
  for (let i = 0; i < 60; i++) parked.fixedUpdate(DT);
  const inView = parked.spots.filter((s) => s.vehicle && inFirstView(s.x, s.z, 80)).length;
  assert.ok(inView >= 6, `${inView} parked cars in the first view`);
  // A parking lot: its listed bays take cars when the player is close.
  // (A downtown one among the most listed bays: 0.46 parking lots are the
  // map's own, so many downtown bays now stand alone.)
  const lotSpots = parked.spots.filter((s) => s.lot && g.city.lotAt(s.x, s.z) && g.city.lotAt(s.x, s.z).district === 'downtown');
  const around = (b) => lotSpots.filter((s) => Math.hypot(s.x - b.x - 90, s.z - b.z) < 120).length;
  let bay = lotSpots[0];
  for (const s of lotSpots) if (around(s) > around(bay)) bay = s;
  assert.ok(bay, 'the map lists parking lot bays');
  // 0.13.8: at noon and 90 m off (was 70 m at 9 am). A listed bay now
  // takes a car by its lot's fill at the hour, as the drawn bays do (at
  // 9 am these lots are a fifth full), and the spawn ring is 120 m (was
  // 135): from 70 m most of the lot's bays lie inside MIN_R, where no car
  // ever pops in.
  g.player.x = bay.x + 90;
  g.player.z = bay.z;
  g.clock = 13;
  for (let i = 0; i < 40; i++) parked.fixedUpdate(0.5);
  const lotCars = parked.spots.filter((s) => s.lot && s.vehicle && Math.hypot(s.x - g.player.x, s.z - g.player.z) < 135).length;
  assert.ok(lotCars >= 3, `${lotCars} cars in parking lots`);
});

test('service vehicles turn up in traffic now and then, never more than two at once', () => {
  const g = miamiGame(11, 9);
  const traffic = createTraffic(g, { max: 14 });
  const seen = new Set();
  let most = 0;
  for (let k = 0; k < 60 * 400; k++) {
    g.time += DT;
    g.world.time = g.time;
    traffic.fixedUpdate(DT);
    if (k % 30 === 0) {
      let live = 0;
      for (const v of g.vehicles) if (v.spec.service) { seen.add(v.spec.service); live++; }
      most = Math.max(most, live);
      // Cars never get anywhere (no physics here): clear them so new ones are drawn.
      for (const v of g.vehicles.slice()) if (!v.spec.service || k % 600 === 0) { g.removeVehicle(v); }
    }
  }
  assert.ok(seen.size >= 2, `service kinds seen: ${[...seen].join(', ') || 'none'}`);
  assert.ok(most <= 2, `${most} at once`);
});

// ---------------------------------------------------------------------
// 0.9.0 (docs/PLAN_V3.md 2.1 items 3 to 5, acceptance item 3): real
// traffic on the Beach keeps to the right of the center line, in a lane
// of its own direction, and never enters a one-way street the wrong way.
// ---------------------------------------------------------------------
test('ten minutes of Beach traffic: every car on a legal lane, right of the center line', async () => {
  const { divideOf } = await import('../src/world/roadprofile.js');
  const { canDrive } = await import('../src/world/citygen.js');
  const beach = createMiamiCity(JSON.parse(fs.readFileSync(new URL('../src/world/data/miami-beach.json', import.meta.url), 'utf8')), { region: 'miami-beach' });
  const col = createCollisionWorld();
  for (const b of beach.buildings) col.addBox(b.x0, b.z0, b.x1, b.z1, b.h, b.kind);
  const g = {
    city: beach, collision: col, rng: createRng(11), vehicles: [], time: 0, clock: 10, quality: 1,
    player: { x: beach.spawn.x, z: beach.spawn.z, y: 0, heading: beach.spawn.heading, vehicle: null },
    addVehicle(v) { this.vehicles.push(v); return v; },
    removeVehicle(v) { const i = this.vehicles.indexOf(v); if (i >= 0) this.vehicles.splice(i, 1); v.removed = true; },
    events: { emit() {} },
  };
  g.world = { collision: col, city: beach, time: 0 };
  const traffic = createTraffic(g, { max: 10 });
  let checks = 0, wrongWay = 0, leftOfCenter = 0, junctions = 0, oneways = 0;
  for (let k = 0; k < 60 * 600; k++) {
    g.time += DT;
    g.world.time = g.time;
    for (const v of g.vehicles) stepVehicle(v, v.controls, DT, g.world);
    traffic.fixedUpdate(DT);
    if (k % 30) continue;
    for (const v of g.vehicles) {
      const dr = v.ai;
      if (!dr || dr.e0 < 0 || dr.mode !== 0) continue;
      const e = beach.edges[dr.e0];
      if (!canDrive(e, dr.f0)) wrongWay++;
      // On the edge's own stretch (not in a junction curve, not near its ends).
      if (dr.inJunction || dr.s > dr.cum[1] - 4 || dr.s < 6) continue;
      const F = beach.nodes[dr.f0], fwd = dr.f0 === e.a;
      const tx = fwd ? e.ux : -e.ux, tz = fwd ? e.uz : -e.uz;
      const lat = (v.x - F.x) * -tz + (v.z - F.z) * tx; // right of travel
      checks++;
      if (e.oneway) { oneways++; continue; }
      const s = fwd ? divideOf(e) : -divideOf(e);
      if (lat < s + 0.3) leftOfCenter++;
    }
    junctions = Math.max(junctions, traffic.cars.reduce((m, c) => Math.max(m, c.ai ? c.ai.junctions : 0), 0));
  }
  console.log(`traffic: ${checks} lane checks, ${oneways} on one-ways, ${leftOfCenter} left of center, ${wrongWay} wrong way`);
  assert.ok(checks > 1500, `${checks} checks`);
  assert.ok(oneways > 50, `${oneways} on one-way streets`);
  assert.equal(wrongWay, 0, 'never the wrong way on a one-way street');
  assert.ok(leftOfCenter <= checks * 0.005, `${leftOfCenter} of ${checks} left of the center line`);
  assert.ok(junctions >= 3, 'cars get through junctions');
});

test('staged cars (the first run): spaced apart, with a bay cleared on one side to pass in', async () => {
  const { regionCity } = await import('./regionfixture.js');
  const { placeEvents } = await import('../src/world/eventspots.js');
  const bc = regionCity('miami-beach');
  const ev = placeEvents(bc)[0];
  const mk = () => {
    const vehicles = [];
    const g = {
      city: bc, vehicles, rng: createRng(5), time: 0, quality: 1,
      player: { x: ev.x - ev.dx * 40, z: ev.z - ev.dz * 40, y: 0, heading: ev.heading, vehicle: null },
      addVehicle(v) { vehicles.push(v); },
      removeVehicle(v) { vehicles.splice(vehicles.indexOf(v), 1); v.removed = true; },
    };
    return { g, traffic: createTraffic(g, { max: 14 }), vehicles };
  };
  const dists = [50, 90, 130, 170];
  // free street: all of them are placed, apart, and moving along the gate's way
  const a = mk();
  const n = a.traffic.stageAhead(ev.x, ev.z, ev.dx, ev.dz, dists, 6);
  assert.ok(n >= 2, 'placed ' + n);
  const st = a.vehicles.filter((v) => v.staged);
  for (let i = 0; i < st.length; i++) {
    assert.ok(Math.abs(st[i].speed) <= 6.01 && Math.abs(st[i].speed) > 2, 'slow');
    for (let j = i + 1; j < st.length; j++) assert.ok(Math.hypot(st[i].x - st[j].x, st[i].z - st[j].z) >= 30, 'staged cars at least 30 m apart');
  }
  // a row of parked cars on both sides of every staged car's way: a bay is cleared on one side to pass in, the other row stays
  const b = mk();
  const rows = [];
  for (const v of st) {
    const hx = Math.cos(v.heading), hz = Math.sin(v.heading);
    for (const side of [-1, 1]) for (let al = -6; al <= 125; al += 6) rows.push({ x: v.x + hx * al - hz * side * 2.7, z: v.z + hz * al + hx * side * 2.7, heading: v.heading, parked: true, row: side });
  }
  for (const r of rows) b.vehicles.push(r);
  const nb = b.traffic.stageAhead(ev.x, ev.z, ev.dx, ev.dz, dists, 6);
  assert.equal(nb, n, 'the same cars are placed with parked rows beside them');
  const sb = b.vehicles.filter((v) => v.staged);
  for (const v of sb) {
    const hx = Math.cos(v.heading), hz = Math.sin(v.heading);
    const left = [], right = [];
    for (const o of b.vehicles) {
      if (!o.parked) continue;
      const rx = o.x - v.x, rz = o.z - v.z, al = rx * hx + rz * hz;
      if (al < -6 || al > 125) continue;
      const lat = -rx * hz + rz * hx;
      if (lat > 1.2 && lat < 4.2) right.push(o);
      if (lat < -1.2 && lat > -4.2) left.push(o);
    }
    assert.ok(left.length === 0 || right.length === 0, 'one side of a staged car is open to pass (' + left.length + ' left, ' + right.length + ' right)');
  }
  // a staged car keeps its speed and lane: no stop for a light or a sign, no pause after a bump, no swing round anything
  for (const v of st) assert.ok(v.ai.steady, 'staged cars are steady drivers');
  const sv = st[0];
  sv.impact = 6;
  sv.ai.nudge = 1;
  driveStep(sv.ai, sv, 1 / 60, { vehicles: a.vehicles, time: 0 });
  assert.equal(sv.ai.pause, 0, 'a bump does not make a staged car stop');
  assert.ok(sv.ai.targetSpeed > 3, 'and it keeps its speed (' + sv.ai.targetSpeed.toFixed(1) + ' m/s)');
  const removed = rows.filter((r) => !b.vehicles.includes(r)).length;
  assert.ok(removed >= 8 && removed < rows.length * 0.75, 'a bay is cleared, not both rows (' + removed + ' of ' + rows.length + ')');
});

// 0.15 review M2: a staged car is steady only for its run: past STEADY_M from
// where it was staged it obeys lights, signs and bumps like any driver.
test('a staged car stops being steady once it is past its run', async () => {
  const { regionCity } = await import('./regionfixture.js');
  const { placeEvents } = await import('../src/world/eventspots.js');
  const bc = regionCity('miami-beach');
  const ev = placeEvents(bc)[0];
  const vehicles = [];
  const g = {
    city: bc, vehicles, rng: createRng(5), time: 0, quality: 1,
    player: { x: ev.x - ev.dx * 40, z: ev.z - ev.dz * 40, y: 0, heading: ev.heading, vehicle: null },
    addVehicle(v) { vehicles.push(v); },
    removeVehicle(v) { vehicles.splice(vehicles.indexOf(v), 1); v.removed = true; },
  };
  const traffic = createTraffic(g, { max: 14 });
  assert.ok(traffic.stageAhead(ev.x, ev.z, ev.dx, ev.dz, [60, 100], 6) >= 1);
  const v = vehicles.find((c) => c.staged);
  assert.ok(v.ai.steady);
  g.time += 1;
  traffic.fixedUpdate(1 / 60);
  assert.ok(v.ai.steady, 'still steady at the staging spot');
  const sx = v.ai.stageX, sz = v.ai.stageZ;
  v.x = sx + STEADY_M * 0.5; v.z = sz;
  g.player.x = v.x; g.player.z = v.z;
  traffic.fixedUpdate(1 / 60);
  assert.ok(v.ai.steady, 'still steady half way through the run');
  v.x = sx + STEADY_M + 10;
  g.player.x = v.x; g.player.z = v.z;
  traffic.fixedUpdate(1 / 60);
  assert.ok(!v.ai.steady, 'an ordinary driver again past the run');
});

// ---------------------------------------------------------------------
// Lanes follow the drawn strip: eoff plus the end shift of a tapered strip
// (junctions.js stripShift), as the lane paint does.
// ---------------------------------------------------------------------
test('a lane sits inside the drawn curbs at the shifted end of a pair half', async () => {
  const { stripShift, curbsAt } = await import('../src/world/junctions.js');
  const beach = createMiamiCity(JSON.parse(fs.readFileSync(new URL('../src/world/data/miami-beach.json', import.meta.url), 'utf8')), { region: 'miami-beach' });
  const geo = beach.roadGeo;
  const rng = createRng(5);
  const dr = createDriver(beach, rng);
  const v = createVehicle('sedan', 0, 0, 0, rng);
  let shifted = 0, off = 0;
  for (const e of beach.edges) {
    if (geo.inner[e.id] || e.length < 30 || e.bridge) continue;
    for (const from of [e.a, e.b]) {
      if (e.oneway && from !== e.a) continue;
      const d = 2, along = from === e.a ? d : e.length - d;
      const sh = stripShift(geo, e, along);
      if (Math.abs(sh) < 1) continue;
      shifted++;
      placeDriver(dr, v, e.id, from, d, 0);
      const a = beach.nodes[e.a];
      const lat = (v.x - a.x) * -e.uz + (v.z - a.z) * e.ux;
      const C = curbsAt(geo, e, along);
      if (lat - 0.9 < C.l - 0.05 || lat + 0.9 > C.r + 0.05) off++;
    }
  }
  assert.ok(shifted >= 3, 'the Beach has pair ends with a shift over 1 m (' + shifted + ')');
  assert.equal(off, 0, 'lanes over the curb at a shifted end');
});
