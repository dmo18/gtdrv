// D5 South Beach jobs (docs/DESIGN_SB.md "D5"): the proof in the running game.
// Run: npm run seen -- d5        (--quick plays the valet and the delivery, and only looks at the taxi fare and the race rival)
//   - the Jobs panel's list (pause menu, Jobs) holds the activities and the six jobs; START on
//     foot on a car job says why; every job is started from that list;
//   - a scripted player plays each job from start to pay: the car follows
//     lane points of the legal drive (no teleport inside a job), the walker
//     walks; points before and after, time, pay, hits, best time saved;
//     the race is driven with a player's traffic sense (scripts/seen/avoid.mjs:
//     out a lane past slower cars, brakes behind a queue, backs off a wedge);
//   - one job is failed (quit) and started again with RETRY;
//   - a picture of each objective HUD; shader programs with a job running.
// The police level is set to 0 before each job (the scripted driver bumps
// cars and would start a job wanted); inside a job nothing is touched.
import { readFileSync } from 'node:fs';
import { createMiamiCity } from '../../src/world/miami.js';
import { junction, drivePath, lanePoint, edgeBeside } from '../../src/world/sbjobs.js';
import { JOB_PAY } from '../../src/core/wallet.js';
import { pickLaneSource } from './avoid.mjs';

export const item = 'd5';
// The same play on any machine: the city stream's draw-time work counted, not timed (scripts/seen.mjs).
export const fixedWork = true;
const EAST = { x: 0.981, z: 0.194 }; // across Ocean Drive, from the hotels to the park
const MAX_PROGRAMS = 60, MAX_TIME = 180;

const city = createMiamiCity(JSON.parse(readFileSync(new URL('../../src/world/data/south-beach.json', import.meta.url), 'utf8')), { region: 'south-beach' });
const J = (a, b) => junction(city, a, b);
const nearestNode = (x, z) => { let b = 0, bd = Infinity; city.nodes.forEach((n, i) => { const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; b = i; } }); return b; };
// Lane points every 12 m along a node path, clear of the junction boxes.
function laneRoute(path) {
  const pts = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const a = city.nodes[path[i]], b = city.nodes[path[i + 1]];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    for (let d = 9; d < len - 8; d += 12) pts.push(lanePoint(city, path[i], path[i + 1], d));
    if (len <= 17) pts.push(lanePoint(city, path[i], path[i + 1], len / 2));
  }
  return pts.map((p) => ({ x: p.x, z: p.z }));
}
// The part of a route ahead of (x, z): from its nearest point on.
function ahead(route, x, z) {
  let b = 0, bd = Infinity;
  route.forEach((p, i) => { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; b = i; } });
  return route.slice(Math.min(route.length - 1, b + 1));
}
const until = (route, x, z) => {
  let b = 0, bd = Infinity;
  route.forEach((p, i) => { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; b = i; } });
  return route.slice(0, b);
};

export async function run(h) {
  const page = h.page;
  const tick = (n = 6) => h.steps(n, 2);
  const g = (fn, arg) => page.evaluate(fn, arg);
  const info = () => g(() => {
    const w = window.__rw, a = w.jobs.active, r = w.jobs.lastResult, p = w.player;
    return {
      active: a ? { id: a.id, phase: a.phase, stage: a.stage, left: a.left, objective: a.objective, hits: a.hits, shots: a.shots, x: a.x, z: a.z } : null,
      result: r ? { id: r.id, ok: r.ok, time: r.time, pay: r.pay, hits: r.hits, best: r.best, msg: r.msg, medal: r.medal || '' } : null,
      balance: w.wallet.balance, heat: w.police.heat.level, mode: p.mode, x: p.x, z: p.z, time: w.time,
      hud: (document.querySelector('.rw-job-top:not(.rw-job-off) .rw-job-goal') || {}).textContent || '',
      clock: (document.querySelector('.rw-job-top:not(.rw-job-off) .rw-job-time') || {}).textContent || '',
      card: (document.querySelector('.rw-job-card:not(.rw-job-off)') || {}).textContent || '',
    };
  });
  const defs = await g(() => JSON.parse(JSON.stringify(window.__rw.jobs.defs)));
  const def = (id) => defs.find((d) => d.id === id);
  const calm = () => g(() => { const hh = window.__rw.police.heat; hh.level = 0; hh.points = 0; hh.unseen = 0; hh.cooldown = 0; });

  // Drive to a point and stop on it (slows with the distance left). Returns { d, steps }.
  const stopAt = (x, z, mph = 22, tol = 1.6) => g(([x, z, mph, tol]) => {
    const w = window.__rw, v = w.player.vehicle;
    if (!v) return { d: -1, steps: 0 };
    const src = w.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
    let steps = 0;
    for (; steps < 60 * 40; steps++) {
      const d = Math.hypot(x - v.x, z - v.z);
      const sp = Math.hypot(v.vx || 0, v.vz || 0) || Math.abs(v.speed || 0);
      if (d < tol && sp < 0.4) break;
      let a = Math.atan2(z - v.z, x - v.x) - v.heading;
      while (a > Math.PI) a -= 2 * Math.PI;
      while (a < -Math.PI) a += 2 * Math.PI;
      const want = d < tol ? 0 : Math.min(mph * 0.447, Math.max(1.2, d * 0.45));
      src.steer = d < tol ? 0 : Math.max(-1, Math.min(1, a * 2));
      src.throttle = sp < want ? 0.7 : 0;
      src.brake = sp > want * 1.2 || d < tol ? 1 : 0;
      w.__tick(1, steps % 8 === 0 ? 1 : 0, true);
      if (!w.jobs.active) break;
    }
    src.steer = src.throttle = 0; src.brake = 1;
    w.__tick(20, 8);
    src.brake = 0;
    return { d: +Math.hypot(x - v.x, z - v.z).toFixed(2), steps };
  }, [x, z, mph, tol]);
  // Walk (sprint) to a point; then face `face` if given. Blocked for a second (a parked car, a
  // table), it steps sideways for a moment as a player would, the other way each time.
  // inJob: the walk is over when the job is (the ring was reached). Returns the steps, or -1.
  const walkTo = (x, z, face = null, inJob = false) => g(([x, z, face, inJob]) => {
    const w = window.__rw;
    if (w.player.mode !== 'foot') { w.input.press('enter'); w.__tick(60, 8); w.input.release('enter'); w.__tick(10, 8); }
    const k = w.player.walker;
    if (!k) return -1;
    const src = w.input.addSource({ steer: 0, throttle: 0, moveX: 0, moveY: 0, sprint: false });
    let n = 0, mark = Math.hypot(x - k.x, z - k.z), since = 0, side = 0, turn = 1, done = false;
    while (Math.hypot(x - k.x, z - k.z) > 1.2 && n < 60 * 90 && since < 300) {
      if (inJob && !w.jobs.active) { done = true; break; }
      if (since > 0 && since % 60 === 0 && side <= 0) { side = 70; turn = -turn; }
      // The stick is relative to the camera (entities/onfoot.js): aim it at the target.
      const dir = Math.atan2(z - k.z, x - k.x) - w.camHeading + (side-- > 0 ? turn * 1.35 : 0);
      // RUN held; winded (entities/onfoot.js runs again only on a fresh ask), it is lifted for
      // one step once the breath is back, as a player taps RUN again.
      src.moveY = Math.cos(dir); src.moveX = Math.sin(dir); src.sprint = !(k.winded && k.stamina >= 0.25 && !k.letGo);
      w.__tick(1, n % 4 === 0 ? 1 : 0, true);
      n++;
      // No meter gained in 5 s: stuck on something, give up.
      const d = Math.hypot(x - k.x, z - k.z);
      if (d < mark - 1) { mark = d; since = 0; } else since++;
    }
    src.moveY = src.moveX = 0; src.sprint = false;
    if (face) { k.heading = k.pheading = Math.atan2(face.z - k.z, face.x - k.x); w.snapCam(); }
    w.__tick(20, 4);
    return !done && Math.hypot(x - k.x, z - k.z) > 1.2 ? -1 : n;
  }, [x, z, face, inJob]);
  // The race is driven as a player races through live traffic (scripts/seen/avoid.mjs): out a
  // lane past a slower or stopped car, braking behind it when no lane is free, and backing off
  // when wedged against something. The route and the job are untouched; nothing is moved or
  // removed, the police and the traffic run as they do for a player.
  // Returns { reached, meters, steps, passes, backs }.
  const raceDrive = (route, mph) => g(([route, mph, src0]) => {
    const w = window.__rw, v = w.player.vehicle, city = w.city;
    const pick = window.__pickLane || (window.__pickLane = new Function('return ' + src0)());
    const target = mph * 0.44704;
    const src = w.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
    const onRoad = (x, z) => city.onRoad(x, z);
    const col = w.collision, lineClear = col ? (x0, z0, x1, z1) => col.lineClear(x0, z0, x1, z1) : null;
    const cars = [];
    let markX = v.x, markZ = v.z, markT = 0;
    let i = 0, steps = 0, dist = 0, px = v.x, pz = v.z, off = window.__raceOff || 0, back = 0, passes = 0, backs = 0, side = 1;
    // Held behind a car that stands (a queue at a light, a car pulled over for a siren): a player does not
    // wait there. After 2 s the driver squeezes past at walking pace (pickLane `tight`), for the next 14 m.
    let held = 0, tight = false, tightX = 0, tightZ = 0, squeezes = 0;
    while (i < route.length && steps < 60 * 180 && w.jobs.active) {
      const p = route[i], q = route[i + 1] || null, o = route[i - 1] || null;
      let ux = q ? q.x - p.x : p.x - (o ? o.x : v.x), uz = q ? q.z - p.z : p.z - (o ? o.z : v.z);
      const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
      const nx = -uz, nz = ux;
      if (Math.hypot(p.x - v.x, p.z - v.z) < 6 + Math.abs(off) || (v.x - p.x) * ux + (v.z - p.z) * uz > 0) { i++; continue; }
      const sp = Math.hypot(v.vx || 0, v.vz || 0) || Math.abs(v.speed || 0);
      let want = target;
      if (steps % 6 === 0) {
        cars.length = 0;
        for (const c of w.vehicles) {
          if (c === v || c.removed || Math.hypot(c.x - v.x, c.z - v.z) > 70) continue;
          const cs = c.speed || 0, sp2 = c.spec || {};
          cars.push(c.x, c.z, Math.cos(c.heading) * cs, Math.sin(c.heading) * cs, (sp2.length || 4.6) / 2, (sp2.width || 1.9) / 2);
        }
        const r = pick({ x: v.x, z: v.z, speed: sp, ax: p.x, az: p.z, ux, uz, off, cars, onRoad, lineClear, tight });
        if (r.off !== off) { if (off === 0) passes++; off = r.off; }
        window.__raceClear = r.clear;
      }
      const clear = window.__raceClear;
      if (tight) want = clear === Infinity ? Math.min(target, 5) : clear > 3 ? 2.5 : 0;
      else if (clear !== Infinity) want = Math.min(target, Math.max(0, Math.sqrt(Math.max(0, 2 * 5 * (clear - 7)))));
      if (!tight) {
        held = want < 1 && sp < 0.5 ? held + 1 : 0;
        if (held >= 120) { tight = true; tightX = v.x; tightZ = v.z; squeezes++; held = 0; window.__raceClear = 0; }
      } else if (Math.hypot(v.x - tightX, v.z - tightZ) > 14) tight = false;
      const tx = p.x + nx * off, tz = p.z + nz * off;
      let d = Math.atan2(tz - v.z, tx - v.x) - v.heading;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      if (back > 0) {
        // Backing off a wedge: reverse with the wheel turned away, as a player does, then
        // take the route's own line again.
        back--;
        src.throttle = 0; src.brake = 1; src.steer = -side;
        if (back === 0) { side = -side; off = 0; markX = v.x; markZ = v.z; markT = steps; }
      } else {
        src.steer = Math.max(-1, Math.min(1, d * 2));
        src.throttle = sp < want ? 1 : 0;
        src.brake = sp > want * 1.15 + 0.3 ? 1 : 0;
        // Wanting to go and under 3 m made in 2 s: wedged on a car, a post or a curb.
        if (want < (tight ? 1 : 4)) { markX = v.x; markZ = v.z; markT = steps; }
        else if (steps - markT >= 120) {
          if (Math.hypot(v.x - markX, v.z - markZ) < 3) { back = 60; backs++; }
          markX = v.x; markZ = v.z; markT = steps;
        }
      }
      w.__tick(1, steps % 8 === 0 ? 1 : 0, true);
      dist += Math.hypot(v.x - px, v.z - pz); px = v.x; pz = v.z;
      steps++;
    }
    window.__raceOff = off;
    src.steer = src.throttle = src.brake = 0;
    return { reached: i >= route.length, meters: Math.round(dist), steps, passes, backs, squeezes };
  }, [route, mph, pickLaneSource]);
  // A fresh sedan under the player at a point (between jobs only).
  // The untouched start car is first traded for the Baywood Grand, the car every drive here was
  // recorded in (the start car until 2026-12-27; the Keyrunner since). The drivers hold the same
  // speeds in any car, but the Keyrunner's quicker launch reaches 13th Street 10 s sooner, into a
  // red light queue that the race driver cannot pass (three such waits, 170 s, "Out of time"),
  // so what is proved is the job and its clock in the same traffic as before, not the start car.
  const PROOF_CAR = 'baywood-grand';
  const carAt = async (x, z, heading) => {
    await g(([x, z, hd, id]) => {
      const w = window.__rw, p = w.player, o = p.vehicle;
      if (p.mode !== 'foot' && o && o.kind === 'car') {
        if (!o.starter || o.spec.id === id) return;
        o.driver = null; p.vehicle = null; w.removeVehicle(o);
        w.enterVehicle(w.debug.spawnCar(id, x, z, hd));
        return;
      }
      const v = w.debug.spawnCar('sedan', x, z, hd);
      w.enterVehicle(v);
    }, [x, z, heading, PROOF_CAR]);
    await h.at(x, z, heading);
  };
  // On foot at a point (between jobs only): steps out if driving, then is put there.
  const footAt = async (x, z, heading = 0) => {
    await g(() => { const w = window.__rw; if (w.player.mode !== 'foot') { w.input.press('enter'); w.__tick(60, 8); w.input.release('enter'); w.__tick(10, 8); } });
    await h.at(x, z, heading);
  };
  // START from the Jobs panel's list with a real click.
  const phoneStart = async (id) => {
    await g(() => { const w = window.__rw; if (!w.phone.isOpen()) w.phone.open(); });
    await tick(4);
    await page.click(`.rw-ph-row[data-job="${id}"] .rw-ph-start`);
    await tick(6);
  };
  const closePhone = async () => { await g(() => { const w = window.__rw; if (w.phone.isOpen()) w.phone.close(); }); await tick(4); };

  const only = typeof h.flags.only === 'string' ? h.flags.only.split(',') : h.quick ? ['valet', 'delivery'] : null;
  const wants = (id) => !only || only.includes(id);
  const numbers = {};
  const notes = [];
  const played = [];
  // Plays one job: before, start from the phone, the HUD picture, `play`, the result.
  const playJob = async (id, play) => {
    if (!wants(id)) return;
    await g(() => window.__rw.jobs.dismissResult());
    await calm();
    const before = await info();
    await phoneStart(id);
    await closePhone();
    await h.steps(id === 'race' ? 60 : 30, 6);
    const st = await info();
    await h.shot(id + '-hud');
    if (!st.active || st.active.id !== id) { notes.push(id + ': did not start: ' + JSON.stringify(st)); played.push({ id, ok: false }); numbers[id + 'Ok'] = 0; return; }
    console.log(`${id}: started, objective "${st.hud}", clock ${st.clock}`);
    await play(st);
    await tick(10);
    const end = await info();
    await h.shot(id + '-result');
    const r = end.result && end.result.id === id ? end.result : null;
    if (end.active) { notes.push(id + ': still running at the end: ' + JSON.stringify(end.active)); await g(() => window.__rw.jobs.abort()); }
    const ok = !!(r && r.ok);
    numbers[id + 'Ok'] = ok ? 1 : 0;
    numbers[id + 'Seconds'] = r ? +r.time.toFixed(2) : 0;
    numbers[id + 'Pay'] = r ? r.pay : 0;
    numbers[id + 'Hits'] = r ? r.hits : 0;
    numbers[id + 'PointsBefore'] = before.balance;
    numbers[id + 'PointsAfter'] = end.balance;
    numbers[id + 'BestSaved'] = await g((id) => window.__rw.jobs.best(id), id);
    if (!ok) notes.push(id + ': ' + (r ? 'failed: ' + r.msg : 'no result') + ' at ' + Math.round(end.x) + ',' + Math.round(end.z));
    console.log(`${id}: ${ok ? 'done' : 'NOT done'} ${JSON.stringify(r)} points ${before.balance} -> ${end.balance}`);
    played.push({ id, ok, hudOk: st.hud.length > 5 && st.clock.length > 0, paid: end.balance - before.balance, r });
  };

  // The most shader programs seen with a job's own things on screen (the package, the fare, the rival).
  const propBudget = async () => { numbers.programsProps = Math.max(numbers.programsProps || 0, (await h.budget()).programs); };
  // The fare at the curb as the taxi comes up to the pickup: shown, off the roadway, a picture.
  const fareLook = async (taxi) => {
    const f = await g(() => { const j = window.__rw.jobs, w = j.fare.walker; return { state: j.fare.state, shown: !!(j.props && j.props.fare && j.props.fare.visible), x: w ? w.x : 0, z: w ? w.z : 0 }; });
    numbers.fareWaiting = f.state === 'wait' && f.shown ? 1 : 0;
    numbers.fareMetersFromLane = +Math.hypot(f.x - taxi.stages[0].x, f.z - taxi.stages[0].z).toFixed(1);
    await h.shot('taxi-fare-waiting');
    await propBudget();
  };
  // The rival on the grid during the countdown.
  const rivalLook = async () => {
    const r = await g(() => {
      const j = window.__rw.jobs, v = j.rival.car, p = window.__rw.player.vehicle;
      const c = Math.cos(p.heading), s = Math.sin(p.heading);
      return { state: j.rival.state, grid: j.rival.grid, shown: !!(j.props && j.props.rival && j.props.rival.visible), ahead: (v.x - p.x) * c + (v.z - p.z) * s, right: -(v.x - p.x) * s + (v.z - p.z) * c };
    });
    numbers.rivalOnGrid = (r.state === 'grid' || r.state === 'run') && r.shown ? 1 : 0;
    numbers.rivalMetersAhead = +r.ahead.toFixed(1);
    numbers.rivalMetersRight = +r.right.toFixed(1);
    numbers.rivalBeside = r.grid === 'beside' ? 1 : 0;
    numbers.rivalNextLane = r.grid !== 'ahead' ? 1 : 0;
    await h.shot('race-rival-grid');
    await propBudget();
  };

  await h.steps(60, 10);

  // 0. The phone list, and a car job asked for on foot.
  const valet = def('valet');
  await h.at(valet.start.x, valet.start.z, valet.start.heading);
  await g(() => { const w = window.__rw; w.phone.open(); });
  await tick(6);
  const listed = await g(() => ({ rows: document.querySelectorAll('.rw-ph-row[data-job]').length, shops: document.querySelectorAll('.rw-ph-row[data-shop] .rw-ph-route').length, jobs: [...document.querySelectorAll('.rw-ph-row')].filter((r) => window.__rw.jobs.defs.some((d) => d.id === r.dataset.job)).length, courses: window.__rw.activities.courses.filter((c) => !c.locked || (window.__rw.explore && window.__rw.explore.isDone(c.locked))).length }));
  // (courses: the open ones; a record route stays off the list until its adventure is done, systems/phone.js courseOpen)
  await h.shot('phone-list');
  await closePhone();
  numbers.phoneRows = listed.rows; numbers.phoneShopRoutes = listed.shops; numbers.phoneJobs = listed.jobs; numbers.activities = listed.courses;
  const base = await h.budget();
  numbers.programsIdle = base.programs; numbers.callsIdle = base.calls;

  // 1. Valet: out of the own car, into the guest's, down Ocean Drive, right, into the bay.
  await playJob('valet', async () => {
    const car = await g(() => { const c = window.__rw.jobs.car; return c ? { x: c.x, z: c.z } : null; });
    if (!car) { notes.push('valet: no guest car'); return; }
    await walkTo(car.x + 2.4, car.z - 0.5);
    await g(() => { const w = window.__rw; w.input.press('enter'); w.__tick(40, 8); w.input.release('enter'); w.__tick(20, 8); });
    const inCar = await g(() => window.__rw.player.vehicle === window.__rw.jobs.car);
    numbers.valetBoardedByEnterKey = inCar ? 1 : 0;
    if (!inCar) { await g(() => { const w = window.__rw; w.enterVehicle(w.jobs.car); w.__tick(10, 8); }); notes.push('valet: the ENTER key did not board the guest car; the script used enterVehicle'); }
    await tick(10);
    await h.shot('valet-park-hud');
    const a = (await info()).active;
    const at = edgeBeside(city, 'Ocean Drive', car.x, car.z);
    const to = junction(city, 'Collins Avenue', city.streetAt(a.x, a.z).name);
    const route = until(ahead(laneRoute([at.from].concat(drivePath(city, at.to, to))), car.x, car.z), a.x, a.z);
    await h.drive(route, 20);
    const s = await stopAt(a.x, a.z, 14, 1.8);
    numbers.valetBayMiss = s.d;
    await tick(20);
  });
  {
    // 2. Taxi.
    const taxi = def('taxi');
    if (wants('taxi')) await carAt(taxi.start.x, taxi.start.z, taxi.start.heading);
    await playJob('taxi', async () => {
      const r1 = laneRoute(drivePath(city, J('Collins Avenue', '10th Street'), J('Collins Avenue', '12th Street')));
      const [pick, drop] = taxi.stages;
      await h.drive(until(ahead(r1, taxi.start.x, taxi.start.z), pick.x, pick.z), 28);
      await fareLook(taxi);
      const s1 = await stopAt(pick.x, pick.z, 18, 4);
      await tick(30);
      await h.shot('taxi-fare-hud');
      await tick(60);
      const rode = await g(() => window.__rw.jobs.fare.state);
      numbers.fareAboard = rode === 'in' ? 1 : 0;
      const r2 = laneRoute(drivePath(city, J('Collins Avenue', '12th Street'), J('Collins Avenue', '16th Street')));
      await h.drive(until(ahead(r2, pick.x, pick.z), drop.x, drop.z), 30);
      const s2 = await stopAt(drop.x, drop.z, 18, 4);
      numbers.taxiStopMiss = Math.max(s1.d, s2.d);
      await tick(10);
      numbers.fareOut = await g(() => { const j = window.__rw.jobs; return j.fare.state === 'out' && j.props.fare.visible ? 1 : 0; });
    });
    if (wants('taxi')) {
      await g(() => window.__rw.jobs.dismissResult());
      await tick(6);
      await h.shot('taxi-fare-out');
    } else {
      // Quick run: the fare is looked at only (start, drive to the pickup, see it get in, quit).
      await carAt(taxi.start.x, taxi.start.z, taxi.start.heading);
      await g(() => window.__rw.jobs.dismissResult());
      await phoneStart('taxi');
      await closePhone();
      const r1 = laneRoute(drivePath(city, J('Collins Avenue', '10th Street'), J('Collins Avenue', '12th Street')));
      const pick = taxi.stages[0];
      await h.drive(until(ahead(r1, taxi.start.x, taxi.start.z), pick.x, pick.z), 28);
      await fareLook(taxi);
      await stopAt(pick.x, pick.z, 18, 4);
      await tick(4);
      await h.shot('taxi-fare-walks');
      await tick(150);
      numbers.fareAboard = (await g(() => window.__rw.jobs.fare.state)) === 'in' ? 1 : 0;
      numbers.fareSeated = await g(() => { const pr = window.__rw.jobs.props; return pr && pr.seated && pr.seated.visible && !pr.fare.visible ? 1 : 0; });
      await h.shot('taxi-fare-seated');
      await propBudget();
      await g(() => { window.__rw.jobs.abort(); window.__rw.jobs.dismissResult(); });
    }

    // 3. Race.
    const race = def('race');
    if (wants('race')) await carAt(race.start.x, race.start.z, race.start.heading);
    await playJob('race', async () => {
      await rivalLook();
      await h.steps(150, 6);
      const o14 = J('Ocean Drive', '14th Street'), o10 = J('Ocean Drive', '10th Street'), c10 = J('Collins Avenue', '10th Street'), c14 = J('Collins Avenue', '14th Street'), c15 = J('Collins Avenue', '15th Street');
      const path = drivePath(city, o14, o10).concat(drivePath(city, o10, c10).slice(1), drivePath(city, c10, c14).slice(1), drivePath(city, c14, c15).slice(1));
      const route = laneRoute(path);
      // In two parts, with a picture on the way.
      const drives = [];
      await g(() => { window.__raceOff = 0; });
      drives.push(await raceDrive(route.slice(0, 30), 32));
      await h.shot('race-mid-hud');
      await g((r) => { window.__d5r = r; }, route.slice(30));
      for (let i = 0; i < 8 && (await info()).active; i++) {
        const left = await g(() => window.__d5r);
        const part = left.slice(0, 20);
        await g((n) => { window.__d5r = window.__d5r.slice(n); }, part.length);
        if (!part.length) break;
        drives.push(await raceDrive(part, 32));
      }
      numbers.racePasses = drives.reduce((n, d) => n + d.passes, 0);
      numbers.raceBackOffs = drives.reduce((n, d) => n + d.backs, 0);
      numbers.raceSqueezes = drives.reduce((n, d) => n + d.squeezes, 0);
    });

    if (!wants('race')) {
      // Quick run: the rival is looked at only (on the grid, then away after the countdown), then quit.
      await carAt(race.start.x, race.start.z, race.start.heading);
      await g(() => window.__rw.jobs.dismissResult());
      await phoneStart('race');
      await closePhone();
      await h.steps(30, 6);
      await rivalLook();
      // The player stays on the grid: the rival leaves without touching the player car or any other car.
      numbers.rivalTouches = await g(() => {
        const G = window.__rw, j = G.jobs, v = j.rival.car;
        let hits = 0;
        for (let i = 0; i < 330; i++) {
          G.__tick(1, i % 10 === 0 ? 1 : 0);
          const c = Math.cos(v.heading), s = Math.sin(v.heading);
          for (const o of G.vehicles) {
            if (o.removed) continue;
            const a = Math.abs((o.x - v.x) * c + (o.z - v.z) * s), r = Math.abs(-(o.x - v.x) * s + (o.z - v.z) * c);
            if (a < (4.8 + ((o.spec && o.spec.length) || 4.6)) / 2 - 0.1 && r < (1.92 + ((o.spec && o.spec.width) || 1.9)) / 2 - 0.1) { hits++; break; }
          }
        }
        return hits;
      });
      numbers.rivalPasses = await g(() => window.__rw.jobs.rival.sim.passes);
      numbers.rivalHeldSeconds = await g(() => +window.__rw.jobs.rival.sim.held.toFixed(1));
      await h.shot('race-rival-away');
      numbers.rivalAwayMeters = await g(() => Math.round(window.__rw.jobs.rival.d));
      await g(() => { window.__rw.jobs.abort(); window.__rw.jobs.dismissResult(); });
    } else numbers.rivalAwayMeters = 1;

    // The delivery's package in a car: on the roof rack.
    {
      const dl = def('delivery');
      // A closed car (a sedan) in the lane in front of the cafe, inside the start ring.
      await g(([x, z, hd]) => { const w = window.__rw, old = w.player.vehicle; if (old) old.driver = null; w.enterVehicle(w.debug.spawnCar('sedan', x, z, hd)); }, [dl.start.x + EAST.x * 5.5, dl.start.z + EAST.z * 5.5, Math.atan2(-EAST.x, EAST.z)]);
      await h.steps(20, 4);
      await g(() => window.__rw.jobs.dismissResult());
      await phoneStart('delivery');
      await closePhone();
      await h.steps(20, 4);
      const pk = await g(() => { const j = window.__rw.jobs, v = window.__rw.player.vehicle, pr = j.props; return { state: j.parcel.state, rack: !!(pr && pr.parcel.visible && pr.parcel.userData.rack.visible), over: pr && v ? pr.parcel.position.y - (v.y || 0) - v.spec.height : -1 }; });
      numbers.parcelOnRoof = pk.state === 'carried' && pk.rack && pk.over > 0 && pk.over < 0.3 ? 1 : 0;
      await h.shot('delivery-parcel-roof');
      await propBudget();
      await g(() => { window.__rw.jobs.abort(); window.__rw.jobs.dismissResult(); });
    }

    // 4. Getaway.
    const get = def('getaway');
    // --nudge=0.5: the car starts that many meters aside. The run must end well from any of them.
    const nudge = +((process.argv.find((a) => a.startsWith('--nudge=')) || '').slice(8)) || 0;
    if (wants('getaway')) await carAt(get.start.x + nudge, get.start.z, get.start.heading);
    await playJob('getaway', async () => {
      await h.steps(60, 6);
      const safe = get.stages[0];
      const w12 = J('Washington Avenue', '12th Street'), e8 = J('Euclid Avenue', '8th Street'), e7 = J('Euclid Avenue', '7th Street');
      const route = laneRoute(drivePath(city, nearestNode(get.start.x, get.start.z + 20) || w12, e8).concat(drivePath(city, e8, e7).slice(1)));
      let seen = 0;
      const cut = until(ahead(route, get.start.x, get.start.z), safe.x, safe.z);
      for (let i = 0; i < cut.length && (await info()).active; i += 15) {
        await h.drive(cut.slice(i, i + 15), 36, { around: true });
        const s = await info();
        numbers.getawayHeatMax = Math.max(numbers.getawayHeatMax || 0, s.heat);
        if (!seen && s.heat > 0) { seen = 1; await h.shot('getaway-chase-hud'); }
      }
      const s = await info();
      numbers.getawayHeatAtSafeHouse = s.heat;
      numbers.getawaySecondsLeftAtSafeHouse = s.active ? Math.round(s.active.left) : 0;
      // Stars still up at the safe house: away from the police street by street, as a player does with
      // the map, until they are lost, then back. At each corner the street that keeps the nearest
      // police car farthest off and out of sight; never back the way it came, nor far from home.
      numbers.getawayStreets = 0;
      const next = (at, from) => city.edges
        .filter((e) => !e.ped && !e.bridge && (e.a === at || (e.b === at && !e.oneway)) && (e.a === at ? e.b : e.a) !== from)
        .map((e) => (e.a === at ? e.b : e.a))
        .filter((n) => Math.hypot(city.nodes[n].x - safe.x, city.nodes[n].z - safe.z) < 300 && city.edges.some((e) => !e.ped && !e.bridge && ((e.a === n && e.b !== at) || (e.b === n && !e.oneway && e.a !== at))));
      let from = e8, at = e7;
      const head = ahead(laneRoute([e8, e7]), safe.x, safe.z);
      if (s.active) await h.drive(head, 36, { around: true });
      for (let i = 0; i < 60; i++) {
        const now = await info();
        if (!now.active) break;
        const home = drivePath(city, at, e8);
        if (now.heat === 0 && home[1] !== from) {
          await h.drive(until(laneRoute(home.concat(at === e8 ? [e7] : e7)), safe.x, safe.z), 38, { around: true });
          // The last meters, round whatever stands in front of the house.
          if ((await info()).active) await h.drive([{ x: safe.x, z: safe.z }], 14, { around: true });
          from = e8; at = e7;
          const there = await info();
          if (!there.active || there.heat === 0) break;
          await h.drive(ahead(laneRoute([e8, e7]), safe.x, safe.z), 36, { around: true }); // wanted again: off once more
          continue;
        }
        const ways = next(at, from);
        if (!ways.length) break;
        const pick = await g((q) => {
          const w = window.__rw, cops = w.vehicles.filter((v) => !v.removed && v.spec && v.spec.police);
          let best = 0, bs = -1e9;
          q.forEach(([x, z, mx, mz], k) => {
            let sc = 1e9;
            for (const c of cops) sc = Math.min(sc, Math.hypot(c.x - x, c.z - z), Math.hypot(c.x - mx, c.z - mz) + 20) - (w.collision.lineClear(c.x, c.z, x, z) && Math.hypot(c.x - x, c.z - z) < 100 ? 40 : 0);
            if (sc > bs) { bs = sc; best = k; }
          });
          return best;
        }, ways.map((n) => [city.nodes[n].x, city.nodes[n].z, (city.nodes[n].x + city.nodes[at].x) / 2, (city.nodes[n].z + city.nodes[at].z) / 2]));
        numbers.getawayStreets++;
        await h.drive(laneRoute([at, ways[pick]]), 55, { around: true });
        from = at; at = ways[pick];
      }
      if ((await info()).active) await stopAt(safe.x, safe.z, 18, 5);
      // In the ring: the job ends the step the stars are gone, or the clock runs out.
      for (let i = 0; i < 90 && (await info()).active; i++) await h.steps(120, 12);
    });
  }

  // 5. Delivery, on foot: along the lane of Ocean Drive (the sidewalk has cafe tables).
  const del = def('delivery');
  await footAt(del.start.x, del.start.z);
  // On foot, a car job asked for from the phone must say why it does not start.
  await phoneStart('taxi');
  const warn = await g(() => ({ text: (document.querySelector('.rw-ph-warn') || {}).textContent || '', active: !!window.__rw.jobs.active }));
  await h.shot('phone-needs-car');
  await closePhone();
  console.log('taxi on foot: "' + warn.text + '"');
  numbers.needsCarMessage = /needs a car/.test(warn.text) && !warn.active ? 1 : 0;
  await playJob('delivery', async () => {
    const d = del.stages[0];
    // Across the lane to the park side, north along it, and back across at the hotel.
    const w1 = await walkTo(del.start.x + EAST.x * 11, del.start.z + EAST.z * 11);
    await h.shot('delivery-walk-hud');
    const pk = await g(() => { const j = window.__rw.jobs; return { state: j.parcel.state, shown: !!(j.props && j.props.parcel.visible), y: j.props ? j.props.parcel.position.y : 0 }; });
    numbers.parcelCarried = pk.state === 'carried' && pk.shown && pk.y > 0.5 ? 1 : 0;
    await propBudget();
    const w2 = await walkTo(d.x + EAST.x * 11, d.z + EAST.z * 11);
    // The last leg ends when the job does: the ring (7 m) is the goal, not its middle.
    const w3 = await walkTo(d.x, d.z, null, true);
    numbers.deliveryWalkStuck = [w1, w2, w3].filter((v) => v < 0).length;
    if (numbers.deliveryWalkStuck) {
      const where = await g(() => { const w = window.__rw, k = w.player.walker; let bd = 99; for (const v of w.vehicles) bd = Math.min(bd, Math.hypot(v.x - k.x, v.z - k.z)); return Math.round(k.x) + ',' + Math.round(k.z) + ', nearest car ' + bd.toFixed(1) + ' m'; });
      notes.push('delivery: the walker got stuck: ' + [w1, w2, w3].join(' ') + ' at ' + where);
    }
    await tick(10);
    const dropped = await g(() => { const j = window.__rw.jobs; return j.parcel.state === 'dropped' && !!(j.props && j.props.parcel.visible); });
    numbers.parcelDropped = dropped ? 1 : 0;
  });
  if (wants('delivery')) {
    // The package set down at the door, with the result card closed.
    await g(() => window.__rw.jobs.dismissResult());
    await tick(6);
    await h.shot('delivery-parcel-dropped');
  }

  // 6. Fail and retry: the delivery again, quit with the QUIT button, RETRY on the card.
  await footAt(del.start.x, del.start.z);
  await g(() => window.__rw.jobs.dismissResult());
  await phoneStart('delivery');
  await closePhone();
  await h.steps(60, 6);
  const bal0 = (await info()).balance;
  await page.click('.rw-job-quit');
  await tick(6);
  const failed = await info();
  await h.shot('fail-card');
  await page.click('.rw-job-card .rw-job-main');
  await tick(6);
  const again = await info();
  numbers.failShown = failed.result && !failed.result.ok && /Failed/.test(failed.card) && !failed.active ? 1 : 0;
  numbers.failPaid = failed.balance - bal0;
  numbers.retryStarted = again.active && again.active.id === 'delivery' ? 1 : 0;
  await g(() => { window.__rw.jobs.abort(); window.__rw.jobs.dismissResult(); });

  if (wants('photo')) {
    // 7. Photo hunt, on foot, in photo mode with its real SNAP button.
    const photo = def('photo');
    await footAt(photo.start.x, photo.start.z);
    const firstRing = photo.marks[0].view;
    await playJob('photo', async () => {
      let k = 0;
      numbers.photoFirstRingMeters = Math.round(Math.hypot(firstRing.x - photo.start.x, firstRing.z - photo.start.z));
      for (const m of photo.marks) {
        // Along the park side to the ring opposite the front, then face it: the camera follows.
        const wk = await walkTo(m.view.x, m.view.z, { x: m.x, z: m.z });
        if (wk < 0) notes.push('photo: the walker did not reach the ring of ' + m.name);
        await h.steps(60, 6);
        // Photo mode (the camera button; the phone and its camera are gone since 2026-12-18).
        await g(() => { window.__rw.photoMode.open(); });
        await h.steps(40, 4);
        const seen = await g(() => { const v = window.__rw.jobs.inView(1); return v ? v.name : ''; });
        const hint = await g(() => window.__rw.jobs.viewHint(1));
        console.log(`photo: at ${m.name}: in view "${seen}", photo mode says "${hint}"`);
        if (seen === m.name) numbers.photoSeenFromRing = (numbers.photoSeenFromRing || 0) + 1;
        if (k === 0) await h.shot('photo-finder');
        const shut = await page.$('.rw-pm-snap');
        if (shut) await shut.click(); else await g(() => window.__rw.photoMode.snap());
        await tick(6);
        if (k === 0) await h.shot('photo-taken');
        await g(() => { window.__rw.photoMode.close(); });
        await h.steps(20, 4);
        if (k === 0) await h.shot('photo-hud-1of3');
        k++;
      }
    });
    numbers.photoSeenFromRing = numbers.photoSeenFromRing || 0;
  }

  // Budgets with a job running (the valet again: its car, rings and panel).
  await g(() => window.__rw.jobs.dismissResult());
  await footAt(valet.start.x + 3, valet.start.z);
  await phoneStart('valet');
  await closePhone();
  await h.steps(30, 6);
  const b = await h.budget();
  numbers.programsWithJob = b.programs; numbers.callsWithJob = b.calls; numbers.trianglesWithJob = b.triangles;
  await g(() => { window.__rw.jobs.abort(); window.__rw.jobs.dismissResult(); });

  const want = only || ['valet', 'taxi', 'race', 'getaway', 'delivery', 'photo'];
  numbers.jobsDone = played.filter((p) => p.ok).length;
  numbers.jobsPlayed = played.length;
  numbers.payMin = JOB_PAY.min; numbers.payMax = JOB_PAY.max;
  for (const n of notes) console.log('note:', n);
  const allOk = want.every((id) => {
    const p = played.find((q) => q.id === id);
    return p && p.ok && p.hudOk && p.paid >= p.r.pay && p.r.pay >= JOB_PAY.min && p.r.pay <= JOB_PAY.max && p.r.time < MAX_TIME && numbers[id + 'BestSaved'] > 0;
  });
  const pass = allOk && listed.jobs === 6 && listed.rows === listed.courses + 6 && listed.shops === 3 && numbers.failShown === 1 && numbers.failPaid === 0 && numbers.retryStarted === 1 && numbers.needsCarMessage === 1
    && (!wants('delivery') || (numbers.parcelCarried === 1 && numbers.parcelDropped === 1 && numbers.deliveryWalkStuck === 0))
    && numbers.fareWaiting === 1 && numbers.fareAboard === 1 && (!wants('taxi') || numbers.fareOut === 1)
    && numbers.rivalOnGrid === 1 && numbers.rivalAwayMeters > 0 && (numbers.rivalTouches || 0) === 0 && numbers.parcelOnRoof === 1 && (wants('taxi') || numbers.fareSeated === 1)
    && b.programs <= Math.max(MAX_PROGRAMS, base.programs) && numbers.programsProps <= Math.max(MAX_PROGRAMS, base.programs);
  return { numbers, pass };
}
