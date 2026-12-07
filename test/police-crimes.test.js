// Crimes start a chase (0.19.1, the owner on the live 0.19.0: "Police don't
// chase you"). In the running game: scripts/chase-crimes.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCity } from '../src/world/citygen.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createVehicle } from '../src/entities/vehicle.js';
import { createRng } from '../src/core/rng.js';
import { createEvents } from '../src/core/events.js';
import {
  createHeat, updateHeat, createPolice, COOLDOWN, REPORT_T, VIOLENCE, TOWN_LIMIT, HEAVY_SPEEDING,
  CHASE_MIN, CHASE_MAX, CHASE_SEEN_MIN, PASS_NEAR,
} from '../src/systems/police.js';

const DT = 1 / 60;
const city = generateCity();
const collision = createCollisionWorld();
for (const b of city.buildings) collision.addBox(b.x0, b.z0, b.x1, b.z1, b.h, b.kind);

function fakeGame() {
  const vehicles = [];
  const game = {
    city, collision, rng: createRng(3), events: createEvents(), vehicles, time: 0,
    progress: { money: 100, settings: { police: true } },
    hud: { toast() {} },
    addVehicle(v) { vehicles.push(v); return v; },
    removeVehicle(v) {
      const i = vehicles.indexOf(v);
      if (i >= 0) vehicles.splice(i, 1);
      v.removed = true;
    },
  };
  const car = createVehicle('sedan', city.spawn.x, city.spawn.z, 0);
  car.driver = 'player';
  vehicles.push(car);
  game.player = { x: car.x, z: car.z, y: 0, heading: 0, mode: 'car', vehicle: car, walker: null, wanted: 0 };
  return game;
}
const steps = (game, sys, seconds, each) => {
  for (let k = 0, n = Math.round(seconds / DT); k < n; k++) {
    game.time += DT;
    sys.fixedUpdate(DT);
    if (each) each();
  }
};
function ram(game) {
  const pv = game.player.vehicle;
  const other = createVehicle('sedan', pv.x + 4, pv.z, 0);
  other.traffic = true;
  other.px = other.x; other.pz = other.z;
  pv.px = pv.x - 0.25; pv.pz = pv.z;
  game.events.emit('vehicleCrash', pv, other, 12);
}

test('a crime called in: the star holds until a unit has had the player in sight (at most REPORT_T s), then the out-of-sight clock runs', () => {
  const game = fakeGame();
  const sys = createPolice(game);
  let escaped = 0;
  game.events.on('policeEscaped', () => escaped++);
  steps(game, sys, 1);
  ram(game);
  steps(game, sys, 0.1);
  assert.equal(sys.heat.level, 1);
  // The unit is on its way, 150 m and more off behind the blocks (it is not
  // driven here): before 0.19.1 the one star went out after COOLDOWN[1] s.
  steps(game, sys, COOLDOWN[1] + 8);
  assert.equal(sys.heat.level, 1, 'still wanted: no unit has seen the player yet');
  assert.equal(escaped, 0);
  assert.ok(sys.cars.some((v) => v.role === 'chase'), 'a unit on the way');
  steps(game, sys, REPORT_T + COOLDOWN[1] + 1 - (COOLDOWN[1] + 8));
  assert.equal(sys.heat.level, 0, 'nobody came near: the escape after the call-in window');
  assert.equal(escaped, 1);
});

test('chase cars start 150 to 300 m off, out of the player\'s sight (in sight only from 230 m)', () => {
  const game = fakeGame();
  const sys = createPolice(game);
  const p = game.player;
  const seen = new Set(), starts = [];
  steps(game, sys, 40, () => {
    sys.heat.level = 2;
    sys.heat.unseen = 0;
    sys.heat.points = 0;
    for (const v of game.vehicles) {
      if (!v.police || v.role !== 'chase' || seen.has(v)) continue;
      seen.add(v);
      const d = Math.hypot(v.x - p.x, v.z - p.z);
      starts.push({ d, inSight: collision.lineClear(p.x, p.z, v.x, v.z) });
    }
  });
  assert.ok(starts.length >= 2, `${starts.length} chase cars`);
  for (const s of starts) {
    assert.ok(s.d >= CHASE_MIN - 1 && s.d <= CHASE_MAX + 1, `started ${s.d.toFixed(0)} m off`);
    if (s.inSight) assert.ok(s.d >= CHASE_SEEN_MIN - 1, `in sight ${s.d.toFixed(0)} m off`);
  }
});

test('speeding past a patrol car, close and in its sight: a star at once; speeding seen from afar still takes its time', () => {
  // The rule.
  const heat = createHeat();
  updateHeat(heat, DT, { speeding: 10, passedCop: true, seenByPolice: true, inCar: true });
  assert.equal(heat.level, 1);
  // In the system: wait for a patrol car, then pass it at heavy speed.
  const game = fakeGame();
  const sys = createPolice(game);
  let pc = null;
  for (let k = 0; k < 60 * 30 && !pc; k++) {
    game.time += DT;
    sys.fixedUpdate(DT);
    pc = sys.cars.find((v) => v.role === 'patrol') || null;
  }
  assert.ok(pc, 'a patrol car');
  const pv = game.player.vehicle, sp = TOWN_LIMIT + HEAVY_SPEEDING + 4;
  const put = (back) => {
    pv.heading = pc.heading;
    pv.x = pv.px = pc.x - Math.cos(pc.heading) * back;
    pv.z = pv.pz = pc.z - Math.sin(pc.heading) * back;
    pv.vx = Math.cos(pc.heading) * sp; pv.vz = Math.sin(pc.heading) * sp; pv.speed = sp;
    game.player.x = pv.x; game.player.z = pv.z;
  };
  // Farther than PASS_NEAR: a second of it is no star.
  steps(game, sys, 1, () => put(PASS_NEAR + 15));
  assert.equal(sys.heat.level, 0, 'speeding 40 m behind it for a second');
  steps(game, sys, 0.2, () => put(PASS_NEAR - 10));
  assert.equal(sys.heat.level, 1, 'blew past it');
});

test('witnesses: a driver in traffic sees shots too', () => {
  const game = fakeGame();
  const sys = createPolice(game);
  const p = game.player, pv = p.vehicle;
  const shot = () => game.events.emit('shot', { shooter: pv, x: p.x, z: p.z });
  steps(game, sys, 0.1);
  shot();
  steps(game, sys, 0.1);
  assert.ok(sys.heat.points < 1e-9, 'nobody about');
  const t = createVehicle('sedan', p.x + 30, p.z, 0);
  t.traffic = true;
  t.ai = { dead: false };
  game.vehicles.push(t);
  shot();
  steps(game, sys, 0.1);
  assert.ok(Math.abs(sys.heat.points - VIOLENCE.shot) < 1e-6, `${sys.heat.points}`);
});
