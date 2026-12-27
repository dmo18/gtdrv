// Seen script for the game feel pass (docs/FEEL.md; docs/STATUS.md "Game
// feel"): scripted drives in the running game, on the open sand of the Beach
// map, through the player's own input (g.input, shaped and ramped like a
// thumb's), with numbers from what is simulated and what the camera draws.
//   1. turns: for a car of each class, a full wheel at 20, 40 and 60 mph:
//      turn radius, lateral g, time to turn 90 degrees, rear slip, the drawn
//      drift angle;
//   2. speed sense: camera distance, height and field of view and the speed
//      lines at 0 to 80 mph;
//   3. crashes: a sedan into a parked bus at 8, 20, 35 and 60 mph: health
//      lost, bounce, steam, wreck or not, the driver;
//   4. first person: what the cockpit view still draws of the own car.
// `--label=before` (run on the code before the pass) writes the numbers to
// docs/seen/feel-before.json and the pictures as seen-feel-before-*.png
// without judging them; the plain run judges and writes feel-after.json and
// seen-feel-after-*.png.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const item = 'feel';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const CARS = [['sports', 'sports'], ['muscle', 'muscle'], ['luxury', 'convertible'], ['everyday', 'sedan'], ['pickup', 'pickup'], ['van', 'van'], ['heavy', 'truck']];
const SPEEDS = [20, 40, 60];
const CAM_SPEEDS = [0, 20, 40, 60, 80];
const CRASH_SPEEDS = [8, 20, 35, 60];

// Thresholds (after the pass).
const T90_CAR_MAX = 1.9; // s, a car's full wheel at 60 mph
const T90_TRUCK_MAX = 3; // s, the box truck
const SLIP_MAX = 4; // degrees at the rear axle without the handbrake
const FOV_60_MIN = 13; // degrees wider at 60 mph than parked
const PULL_60_MAX = 0.3; // m further back at 60 mph than at 20, at most (the car stays close; it was 1.5 at least)
const BUMP_MAX = 0.001; // share of health lost at 8 mph
const SOFT_MAX = 0.012; // at 20 mph
const MAX_PROGRAMS_SEEN = 62; // shader programs at the end of this run on the code before the pass (seven car classes, a bus, the cockpit); the pass adds none

// ---- in the page ------------------------------------------------------------
// A clear patch of sand: the start of a run north with `west` m free to the
// left and `north` m ahead. The line 75 m from the water (scripts/seen/beach.mjs).
function findSpot([west, north, skip]) {
  const g = window.__rw, col = g.world.collision;
  const clear = (x0, z0, x1, z1) => {
    for (let x = x0; x <= x1; x += 3) for (let z = z0; z <= z1; z += 3) if (col.resolveCircle(x, z, 1.4, 0).hit) return false;
    return true;
  };
  let n = 0;
  for (let z = -20; z >= -300; z -= 10) {
    for (const off of [18, 8, 28, -2]) {
      const x = 5124 - z * 0.0967 + off;
      if (clear(x - west - 4, z - north - 4, x + 4, z + 6) && n++ >= (skip || 0)) return { x, z };
    }
  }
  return null;
}
function enterCar([id, x, z, heading]) {
  const g = window.__rw, old = g.player.vehicle;
  // The car before: the session's own stays where it is, one of this script's is taken off the map.
  if (old) { old.driver = null; if (old.__feel) g.removeVehicle(old); }
  const v = g.debug.spawnCar(id, x, z, heading);
  v.__feel = true;
  g.enterVehicle(v);
  g.chase.setView('Chase');
  g.snapCam();
  if (!g.__src) g.__src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
  g.__tick(20, 10);
  return { id: v.spec.id, feel: v.feel ? Object.keys(v.feel).length : 0 };
}
// One run: from (x, z) heading north at `mph`, straight for 0.5 s, then the
// wheel hard left until the car has turned `deg` degrees (or 7 s). `full`:
// throttle to the floor in the turn instead of holding the speed.
function turnRun([x, z, mph, deg, full, drawLast]) {
  const g = window.__rw, v = g.player.vehicle, src = g.__src, DT = 1 / 60, MPH = 2.23694;
  const u = Math.min(mph / MPH, v.spec.maxSpeed * 0.98), h0 = -Math.PI / 2;
  v.x = v.px = x; v.z = v.pz = z; v.heading = v.pheading = h0; v.yawRate = 0; v.steer = 0; v.curv = 0; v.slide = 0; v.drift = 0;
  v.vx = 0; v.vz = -u; v.speed = u; v.gear = 1;
  g.snapCam();
  const realRender = g.renderer.render;
  g.renderer.render = () => {};
  const hold = () => { const e = u - v.speed; src.throttle = Math.max(0, Math.min(1, e * 0.8 + 0.15)); src.brake = e < -0.5 ? Math.min(1, -e * 0.3) : 0; };
  let hits = 0, wade = 0;
  for (let i = 0; i < 30; i++) { hold(); g.step(DT); g.draw(1, DT); if (v.impact > 0) hits++; }
  src.steer = -1;
  let head = 0, last = v.heading, t = 0, t90 = -1, slip = 0, drift = 0, sv = 0, sr = 0, n = 0, roll = 0;
  const want = deg * Math.PI / 180;
  while (t < 7 && head < want) {
    if (full) { src.throttle = 1; src.brake = 0; } else hold();
    g.step(DT);
    g.draw(1, DT);
    t += DT;
    head += Math.abs(Math.atan2(Math.sin(v.heading - last), Math.cos(v.heading - last)));
    last = v.heading;
    if (t90 < 0 && head >= Math.PI / 2) t90 = t;
    const b = v.spec.wheelBase * (v.spec.cgFront || 0.55);
    const vl = -v.vx * Math.sin(v.heading) + v.vz * Math.cos(v.heading);
    // Past the slide the car asked for itself (the power slide, 0.25.0: v.psOn, v.slide).
    const sd = Math.abs(Math.atan2(vl - b * v.yawRate, Math.max(Math.abs(v.speed), 4))) * 180 / Math.PI;
    slip = Math.max(slip, v.psOn ? Math.max(0, sd - Math.abs(v.slide) * 180 / Math.PI) : sd);
    drift = Math.max(drift, Math.abs(v.drift || 0) * 180 / Math.PI);
    roll = Math.max(roll, Math.abs(v.roll || 0) * 180 / Math.PI);
    if (t > 0.5) { sv += Math.abs(v.speed); sr += Math.abs(v.yawRate); n++; }
    if (v.impact > 0) hits++;
    wade = Math.max(wade, v.wade || 0);
  }
  g.renderer.render = realRender;
  if (drawLast) g.draw(1, DT);
  const out = { mph: +(v.speed * MPH).toFixed(1), t90: t90 < 0 ? null : +t90.toFixed(2), radius: n ? +(sv / Math.max(1e-6, sr)).toFixed(1) : null, g: n ? +((sv / n) * (sr / n) / 9.81).toFixed(2) : null, slip: +slip.toFixed(2), drift: +drift.toFixed(1), roll: +roll.toFixed(1), hits, wade: +wade.toFixed(2) };
  if (!drawLast) { src.steer = 0; src.throttle = 0; src.brake = 0; }
  return out;
}
function release() {
  const g = window.__rw, s = g.__src;
  s.steer = 0; s.throttle = 0; s.brake = 0;
}
// The camera behind a car held at `mph` for 3 s on a straight run north.
function camRun([x, z, mph]) {
  const g = window.__rw, v = g.player.vehicle, src = g.__src, DT = 1 / 60, MPH = 2.23694;
  const u = mph / MPH;
  v.x = v.px = x; v.z = v.pz = z; v.heading = v.pheading = -Math.PI / 2; v.yawRate = 0; v.steer = 0; v.curv = 0;
  v.vx = 0; v.vz = -u; v.speed = u; v.gear = 1; v.health = v.spec.health;
  g.snapCam();
  const realRender = g.renderer.render;
  g.renderer.render = () => {};
  for (let i = 0; i < 180; i++) {
    const e = u - v.speed;
    src.throttle = mph > 0 ? Math.max(0, Math.min(1, e * 0.8 + 0.15)) : 0;
    src.brake = mph > 0 && e < -0.5 ? Math.min(1, -e * 0.3) : 0;
    src.handbrake = !(mph > 0);
    g.step(DT);
    g.draw(1, DT);
  }
  g.renderer.render = realRender;
  g.draw(1, DT);
  const c = g.camera, lines = document.querySelector('.rw-speedlines');
  const out = { mph: +(v.speed * MPH).toFixed(1), dist: +Math.hypot(c.position.x - v.x, c.position.z - v.z).toFixed(2), height: +(c.position.y - (v.y || 0)).toFixed(2), fov: +c.fov.toFixed(1), lines: lines ? +(parseFloat(lines.style.opacity) || 0).toFixed(2) : null };
  src.throttle = 0; src.brake = 0; src.handbrake = false;
  return out;
}
// A sedan at `mph` into the side of a parked bus `gap` m ahead.
function crashRun([x, z, mph, gap]) {
  const g = window.__rw, v = g.player.vehicle, src = g.__src, DT = 1 / 60, MPH = 2.23694;
  const u = mph / MPH;
  if (!g.__bus) { g.__bus = g.debug.spawnCar('citybus', x, z - gap, 0); g.__tick(5, 5); } // the same bus for every run (the callers keep z - gap the same)
  const bus = g.__bus, bh = bus.health;
  v.x = v.px = x; v.z = v.pz = z; v.heading = v.pheading = -Math.PI / 2; v.yawRate = 0; v.steer = 0; v.curv = 0;
  v.vx = 0; v.vz = -u; v.speed = u; v.gear = 1;
  g.snapCam();
  const realRender = g.renderer.render;
  g.renderer.render = () => {};
  const h0 = v.health, p0 = g.player.health;
  let close = 0, back = 0, tHit = -1, t = 0;
  while (t < 14 && (tHit < 0 || t - tHit < 2)) {
    if (tHit < 0) { const e = u - v.speed; src.throttle = Math.max(0, Math.min(1, e * 0.8 + 0.15)); src.brake = 0; } else { src.throttle = 0; src.brake = 0; }
    g.step(DT);
    g.draw(1, DT);
    t += DT;
    if (v.impact > close) close = v.impact;
    if (v.impact > 0 && tHit < 0) tHit = t;
    if (tHit >= 0 && v.speed < back) back = v.speed;
  }
  g.renderer.render = realRender;
  g.draw(1, DT);
  const hf = v.health / v.spec.health;
  return {
    mph, closing: +(close * MPH).toFixed(1), lost: +((h0 - v.health) / v.spec.health).toFixed(4), healthLeft: +hf.toFixed(3), bounceMph: +(-back * MPH).toFixed(1),
    smoking: hf < 0.35, wrecked: !!v.wrecked, seated: g.player.vehicle === v, driverLost: +(p0 - g.player.health).toFixed(1), busLost: +((bh - bus.health) / bus.spec.health).toFixed(4),
  };
}
// The cockpit view: which wheel meshes of the own car the camera draws.
function cockpit([lookPx]) {
  const g = window.__rw, v = g.player.vehicle;
  g.chase.setView('Cockpit');
  g.input.lookHeld = true;
  g.input.lookX = lookPx || 0;
  g.input.lookY = lookPx ? 60 : 0;
  g.__tick(4, 1);
  g.input.lookX = 0; g.input.lookY = 0;
  const ud = v.mesh.userData, set = new Set([...(ud.wheels || []), ...(ud.wheelLevels || [])]);
  let wheels = 0, drawn = 0;
  for (const w of set) if (w && w.visible && w.layers.test(g.camera.layers)) wheels++;
  v.mesh.traverse((o) => { if (o.isMesh && o.visible && o.layers.test(g.camera.layers)) drawn++; });
  return { view: g.chase.getView(), wheelMeshesDrawn: wheels, ownMeshesDrawn: drawn };
}
function chaseView() {
  const g = window.__rw;
  g.input.lookHeld = false;
  g.chase.setView('Chase');
  g.snapCam();
  g.__tick(4, 2);
}

// ---- the run ----------------------------------------------------------------
export async function run(h) {
  const { page } = h;
  const before = h.flags.label === 'before';
  const tag = before ? 'before' : 'after';
  const numbers = {}; // the nested table; the harness gets it flattened (finite numbers only)
  const problems = [];
  const flat = () => {
    const out = {};
    const walk = (o, pre) => {
      for (const k in o) {
        const v = o[k], key = pre ? pre + '_' + k : k;
        if (v && typeof v === 'object') walk(v, key);
        else if (typeof v === 'number' && Number.isFinite(v)) out[key] = v;
        else if (typeof v === 'boolean') out[key] = v ? 1 : 0;
        else if (v === null) out[key] = -1;
      }
    };
    walk(numbers, '');
    return out;
  };
  await h.steps(60, 20);

  // A turn spot wide enough for the truck at 60 mph, a straight one for the camera and the crashes.
  const wide = await page.evaluate(findSpot, [62, 70, 0]);
  const straight = await page.evaluate(findSpot, [8, 150, 0]);
  if (!wide || !straight) { console.log('problem: no clear sand found'); return { numbers: { spotFound: 0 }, pass: false }; }
  numbers.spot = { turn: [Math.round(wide.x), Math.round(wide.z)], straight: [Math.round(straight.x), Math.round(straight.z)] };

  // 1. Turns by class.
  numbers.turns = {};
  for (const [cls, id] of CARS) {
    await page.evaluate(enterCar, [id, wide.x, wide.z, -Math.PI / 2]);
    const row = numbers.turns[cls] = { car: id };
    for (const mph of (h.quick ? [60] : SPEEDS)) {
      const r = await page.evaluate(turnRun, [wide.x, wide.z, mph, 100, false, false]);
      row['r' + mph + 'ft'] = r.radius === null ? null : Math.round(r.radius * 3.281);
      row['g' + mph] = r.g;
      if (mph === 60) { row.t90at60 = r.t90; row.rollDeg = r.roll; }
      row.slipDeg = Math.max(row.slipDeg || 0, r.slip);
      row.contacts = (row.contacts || 0) + r.hits + (r.wade > 0 ? 1 : 0);
    }
    // A hard corner under power at 45 mph: the drawn drift, and a picture mid-turn for three of them.
    const pic = cls === 'muscle' || cls === 'sports' || cls === 'heavy';
    const p = await page.evaluate(turnRun, [wide.x, wide.z, 45, 70, true, pic]);
    row.driftDeg45 = p.drift;
    row.slipDeg = Math.max(row.slipDeg, p.slip);
    if (pic) { await h.shot(`${tag}-turn-${cls}`); await page.evaluate(release); }
  }

  // 2. Speed sense: the camera behind the sedan.
  await page.evaluate(enterCar, ['sedan', straight.x, straight.z, -Math.PI / 2]);
  numbers.camera = {};
  for (const mph of CAM_SPEEDS) {
    const c = numbers.camera[mph] = await page.evaluate(camRun, [straight.x, straight.z, mph]);
    c.distFt = +(c.dist * 3.281).toFixed(1);
    c.heightFt = +(c.height * 3.281).toFixed(1);
    if (mph === 20 || mph === 60 || mph === 80) await h.shot(`${tag}-speed-${mph}`);
  }

  // 3. Crashes: a fresh sedan each time into the side of a parked bus.
  numbers.crash = {};
  for (const mph of CRASH_SPEEDS) {
    await page.evaluate(enterCar, ['sedan', straight.x, straight.z, -Math.PI / 2]);
    numbers.crash[mph] = await page.evaluate(crashRun, [straight.x, straight.z - (mph < 30 ? 18 : 0), mph, mph < 30 ? 22 : 40]);
    if (mph === 20 || mph === 60) { await h.steps(30, 2); await h.shot(`${tag}-crash-${mph}`); }
  }

  const b0 = await h.budget();
  numbers.programsChase = b0.programs;

  // 4. First person: the cockpit, ahead and over the shoulder.
  await page.evaluate(enterCar, ['sedan', wide.x, wide.z, -Math.PI / 2]);
  numbers.cockpit = await page.evaluate(cockpit, [0]);
  await h.shot(`${tag}-cockpit`);
  await page.evaluate(chaseView);
  // The sports car (the seat is far forward and low): over the right and the left shoulder, looking down.
  await page.evaluate(enterCar, ['sports', wide.x, wide.z, -Math.PI / 2]);
  const back = await page.evaluate(cockpit, [330]);
  numbers.cockpit.overShoulderWheels = back.wheelMeshesDrawn;
  await h.shot(`${tag}-cockpit-back`);
  await page.evaluate(cockpit, [-660]);
  await h.shot(`${tag}-cockpit-left`);
  await page.evaluate(chaseView);

  const b = await h.budget();
  numbers.programs = b.programs;
  numbers.calls = b.calls;

  // ---- judging (the plain run) ----
  const T = numbers.turns, C = numbers.camera, K = numbers.crash;
  const need = (ok, why) => { if (!ok) problems.push(why); };
  if (!before) {
    for (const cls in T) {
      need(T[cls].contacts === 0, `${cls}: touched something in the turns`);
      need(T[cls].slipDeg < SLIP_MAX, `${cls}: rear slip ${T[cls].slipDeg} deg`);
      need(T[cls].t90at60 !== null && T[cls].t90at60 <= (cls === 'heavy' || cls === 'van' ? T90_TRUCK_MAX : cls === 'pickup' ? 2.4 : T90_CAR_MAX), `${cls}: 90 degrees at 60 mph in ${T[cls].t90at60} s`);
    }
    need(T.sports.r60ft < T.everyday.r60ft && T.everyday.r60ft < T.pickup.r60ft && T.pickup.r60ft < T.heavy.r60ft, 'radius at 60 mph: sports under car under pickup under truck');
    need(T.sports.t90at60 < T.everyday.t90at60 && T.everyday.t90at60 < T.pickup.t90at60 && T.pickup.t90at60 < T.heavy.t90at60, 'time to 90 degrees in the same order');
    need(T.muscle.driftDeg45 >= 7 && T.muscle.driftDeg45 > 2 * T.sports.driftDeg45 && T.heavy.driftDeg45 === 0, `drawn drift: muscle ${T.muscle.driftDeg45}, sports ${T.sports.driftDeg45}, truck ${T.heavy.driftDeg45}`);
    need(T.heavy.rollDeg > T.sports.rollDeg, 'the truck rolls more than the sports car');
    need(C[60].fov - C[0].fov >= FOV_60_MIN, `fov at 60 mph ${C[60].fov}, parked ${C[0].fov}`);
    need(C[60].dist - C[20].dist <= PULL_60_MAX, `camera at 60 mph ${C[60].dist} m back, at 20 mph ${C[20].dist}`);
    need(C[60].height < C[20].height - 0.2, 'camera lower at 60 mph');
    need(C[20].lines === 0 && C[60].lines > 0 && C[80].lines > C[60].lines, `speed lines ${C[20].lines} / ${C[60].lines} / ${C[80].lines}`);
    need(K[8].lost <= BUMP_MAX && K[20].lost <= SOFT_MAX, `bumps: ${K[8].lost} at 8 mph, ${K[20].lost} at 20`);
    need(K[60].lost > 0.1 && !K[60].wrecked && K[60].seated, 'a 60 mph hit hurts, no wreck, still in the car');
    need(K[8].bounceMph > 0 || K[20].bounceMph > 0, 'a bump bounces back');
    for (const mph in K) need(K[mph].driverLost === 0, `driver hurt at ${mph} mph`);
    need(numbers.cockpit.view === 'Cockpit' && numbers.cockpit.wheelMeshesDrawn === 0 && numbers.cockpit.overShoulderWheels === 0, `cockpit draws ${numbers.cockpit.wheelMeshesDrawn} wheel meshes`);
    need(numbers.programs <= MAX_PROGRAMS_SEEN, `programs ${numbers.programs} (the code before the pass: ${MAX_PROGRAMS_SEEN} in this run)`);
  }
  // The nested table, readable: docs/seen/feel-before.json or feel-after.json (the harness writes the flat feel.json).
  mkdirSync(join(ROOT, 'docs/seen'), { recursive: true });
  writeFileSync(join(ROOT, `docs/seen/feel-${tag}.json`), JSON.stringify({ item: 'feel', label: tag, numbers, problems, pictures: h.pics.map((p) => p.slice(ROOT.length + 1)) }, null, 2) + '\n');
  for (const p of problems) console.log('problem:', p);
  const out = flat();
  out.problems = problems.length;
  return { numbers: out, pass: before || problems.length === 0 };
}
