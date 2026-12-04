// Seen script for the owner's 0.16.0 glitch report (docs/STATUS.md "Glitch
// report"): measures, in the running game, the five things reported.
//   A. the car jumping ahead and back while driving,
//   B. cars showing as wheels first and the body after (partial cars),
//   C. people stepping in front of the car,
//   D. the sense of speed (shown mph against real meters per second, camera),
//   E. the traffic and parked cars around the start.
// The drive is run the way the real loop runs it (src/core/loop.js): fixed
// 1/60 s steps under drawn frames of uneven length (a seeded list of frame
// times as a phone gives them: mostly 16.7 ms, some 33 ms, a few long ones).
// The long drive runs with the final WebGL draw switched off (everything else
// of the frame runs: meshes, camera, level of detail), or swiftshader would
// need an hour; a second, shorter drive draws every frame for real and reads
// which parts of each car reached the screen.
// `--label=before` writes the numbers without judging them (the baseline).
export const item = 'glitch';

// Thresholds (after the fixes).
const MAX_BACK_STEP_M = 0.05; // the car never moves backward in a clean step
const MAX_LURCH_M = 0.2; // car against camera, between two drawn frames (it was 1.07)
const MAX_PARTIAL_FRAMES = 0; // drawn frames with wheels and no body
const MAX_POPIN_NEAR = 0; // cars first drawn in view within 60 m
const MIN_PED_SPAWN_M = 25; // nearest new pedestrian
const MAX_PED_SPAWN_AHEAD = 0; // new pedestrians within 40 m ahead of the car
const MAX_PED_CUTINS = 0; // people entering the lane under 2 s ahead of the car
const MPH_ERR = 1; // shown mph against measured
const MAX_START_TRAFFIC = 0; // moving cars within 100 m at Start
const MAX_START_AHEAD = 0; // any car in the lane 60 m ahead at Start

// ---- E: the start ---------------------------------------------------------
function startProbe([titleSteps, idleS]) {
  const g = window.__rw;
  g.__tick(titleSteps, 30); // the simulation behind the title screen
  g.session.startFresh();
  g.__tick(2, 1);
  const p = g.player;
  const fx = Math.cos(p.heading), fz = Math.sin(p.heading);
  const count = () => {
    let traffic = 0, parked = 0, parked30 = 0, ahead = 0, nearest = 1e9;
    for (const v of g.vehicles) {
      if (v === p.vehicle || v.kind !== 'car') continue;
      const dx = v.x - p.x, dz = v.z - p.z, d = Math.hypot(dx, dz);
      if (d > 100) continue;
      const moving = !!(v.traffic || v.ai);
      if (moving) { traffic++; nearest = Math.min(nearest, d); } else { parked++; if (d < 30) parked30++; }
      const al = dx * fx + dz * fz, lat = Math.abs(-dx * fz + dz * fx);
      if (al > 0 && al < 60 && lat < 2.2) ahead++;
    }
    return { traffic, parked, parked30, ahead, nearest: nearest > 1e8 ? 999 : nearest };
  };
  const at0 = count();
  let sum = 0, max = 0;
  for (let s = 0; s < idleS; s++) {
    g.__tick(60, 30);
    const c = count();
    sum += c.traffic;
    max = Math.max(max, c.traffic);
  }
  return { ...at0, idleMean: idleS ? sum / idleS : 0, idleMax: max, x: p.x, z: p.z, heading: p.heading };
}

// ---- A, B, C: one long drive under uneven frames ---------------------------
function driveProbe([route, mph, seed, maxSteps, real, maxFrames, noTraffic]) {
  const g = window.__rw, v = g.player.vehicle, cam = g.camera, STEP = 1 / 60;
  const realRender = g.renderer.render;
  if (!real) g.renderer.render = () => {};
  const eff = (o, root) => { while (o) { if (!o.visible) return false; if (o === root) return true; o = o.parent; } return true; };
  let s = seed >>> 0, slow = 0;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const frameS = () => {
    const r = rnd();
    return (r < 0.03 ? 50 + rnd() * 40 : r < 0.15 ? 33.3 : r < 0.5 ? 16.7 + (rnd() - 0.5) * 4 : 16.7) / 1000;
  };
  const target = mph * 0.44704;
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
  const slots = g.peds ? g.peds.slots : [];
  for (let i = 0; i < slots.length; i++) { slots[i].ped.__was = !!slots[i].ped.active; slots[i].ped.__lane = false; }
  const onRoad = (x, z) => (g.city.onRoad ? g.city.onRoad(x, z) : false);
  const A = { steps: 0, frames: 0, meters: 0, backMax: 0, backCount: 0, sideMax: 0, jumpMax: 0, lurchMax: 0, lurchCount: 0, meshBackMax: 0, impacts: 0, worst: [] };
  const B = { cars: 0, partialFrames: 0, flagPartial: 0, popNear: 0, popMin: 999, examples: [] };
  const C = { spawns: 0, spawnMin: 999, spawnAhead40: 0, spawnInView60: 0, cutIns: 0, laneSteps: 0, closest: 999, states: {} };
  let frameId = 0;
  const hook = (o) => {
    if (!o || o.__gl) return;
    o.__gl = true;
    o.__f = -1;
    o.onBeforeRender = () => { o.__f = frameId; };
  };
  const seenCar = new WeakSet();
  let i = 0, acc = 0, lastHit = -999, px = v.x, pz = v.z, ph = v.heading, psp = 0;
  let lastRel = null, lastMx = 0, lastMz = 0, relSteer = 0;
  const m4 = cam.projectionMatrix.clone();
  const ndc = (x, y, z, out) => {
    m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const e = m4.elements, w = e[3] * x + e[7] * y + e[11] * z + e[15];
    out.x = (e[0] * x + e[4] * y + e[8] * z + e[12]) / w;
    out.y = (e[1] * x + e[5] * y + e[9] * z + e[13]) / w;
    out.w = w;
    return out;
  };
  const N = { x: 0, y: 0, w: 0 };
  while (i < route.length && A.steps < maxSteps && A.frames < maxFrames && slow < 240) {
    const dt = frameS();
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 5) {
      const p = route[i];
      if (!p) break;
      if (Math.hypot(p.x - v.x, p.z - v.z) < 6) { i++; continue; }
      let d = Math.atan2(p.z - v.z, p.x - v.x) - v.heading;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      src.steer = Math.max(-1, Math.min(1, d * 2));
      const sp = Math.hypot(v.vx || 0, v.vz || 0);
      src.throttle = sp < target ? 1 : 0;
      src.brake = sp > target * 1.15 ? 1 : 0;
      if (noTraffic && A.steps % 20 === 0) {
        for (let k = g.vehicles.length - 1; k >= 0; k--) {
          const c = g.vehicles[k];
          if (c !== v && c.kind === 'car' && (c.traffic || c.ai)) g.removeVehicle(c);
        }
      }
      g.step(STEP);
      acc -= STEP;
      n++;
      A.steps++;
      // The step the car made, in its own frame of the step before.
      const dx = v.x - px, dz = v.z - pz;
      const fx = Math.cos(ph), fz = Math.sin(ph);
      const along = dx * fx + dz * fz, side = -dx * fz + dz * fx;
      if (v.impact > 0) { lastHit = A.steps; A.impacts++; }
      slow = sp < 1 && A.steps > 240 ? slow + 1 : 0; // stuck against something: the drive ends
      const clean = A.steps - lastHit > 45;
      if (clean && psp > 3) {
        if (along < -0.005) { A.backCount++; A.backMax = Math.max(A.backMax, -along); }
        const jump = Math.abs(along - psp * STEP);
        if (jump > A.jumpMax) { A.jumpMax = jump; if (jump > 0.3) A.worst.push({ step: A.steps, along: +along.toFixed(3), want: +(psp * STEP).toFixed(3), x: Math.round(v.x), z: Math.round(v.z) }); }
        A.sideMax = Math.max(A.sideMax, Math.abs(side) - Math.abs(Math.sin(v.heading - ph)) * 3 - psp * STEP * 0.2);
      }
      A.meters += Math.hypot(dx, dz);
      px = v.x; pz = v.z; ph = v.heading; psp = sp;
      // C: new people and people in the lane ahead.
      const hx = Math.cos(v.heading), hz = Math.sin(v.heading);
      for (let k = 0; k < slots.length; k++) {
        const q = slots[k].ped;
        if (!q.active) { q.__was = false; q.__lane = false; continue; }
        const qx = q.x - v.x, qz = q.z - v.z, dist = Math.hypot(qx, qz);
        const al = qx * hx + qz * hz, lat = Math.abs(-qx * hz + qz * hx);
        if (!q.__was) {
          q.__was = true;
          // Not the crowd that fills the street at Start, not while the car stands, not somebody taking a bench.
          if (A.steps < 120 || sp < 5 || q.state === 'sitting') continue;
          C.spawns++;
          C.spawnMin = Math.min(C.spawnMin, dist);
          if (al > 0 && al < 40 && lat < 12) C.spawnAhead40++;
          ndc(q.x, 1, q.z, N);
          if (dist < 60 && N.w > 0 && Math.abs(N.x) < 1 && Math.abs(N.y) < 1 && g.collision.lineClear(cam.position.x, cam.position.z, q.x, q.z)) C.spawnInView60++;
        }
        const lane = sp > 5 && al > 2 && al < sp * 2 + 4 && lat < 1.7 && onRoad(q.x, q.z);
        if (lane) {
          C.laneSteps++;
          C.closest = Math.min(C.closest, al);
          if (!q.__lane) {
            C.cutIns++;
            const st = (q.state || '?') + (q.block && q.block.onStreet ? '/street' : '');
            C.states[st] = (C.states[st] || 0) + 1;
          }
        }
        q.__lane = lane;
      }
    }
    if (n === 5) acc = 0;
    frameId++;
    const vs = g.vehicles;
    for (let k = 0; k < vs.length; k++) {
      const c = vs[k];
      if (c.kind !== 'car' || !c.mesh || c.mesh.__gl) continue;
      c.mesh.__gl = true;
      const ud = c.mesh.userData;
      hook(ud.body); hook(ud.bodyMid); hook(ud.far);
      if (ud.wheelLevels) for (const w of ud.wheelLevels) hook(w);
    }
    g.draw(acc / STEP, dt);
    A.frames++;
    // A: the car against the camera, along the car's heading.
    const mp = v.mesh.position, hx = Math.cos(v.heading), hz = Math.sin(v.heading);
    const rel = (mp.x - cam.position.x) * hx + (mp.z - cam.position.z) * hz;
    if (lastRel !== null && A.steps - lastHit > 60 && psp > 5) {
      const dRel = Math.abs(rel - lastRel);
      // A turn swings the camera on purpose: only near-straight frames count.
      if (Math.abs(v.steer || 0) < 0.15 && Math.abs(relSteer) < 0.15) {
        if (dRel > A.lurchMax) A.lurchMax = dRel;
        if (dRel > 0.12) A.lurchCount++;
      }
      const mb = (mp.x - lastMx) * hx + (mp.z - lastMz) * hz;
      if (mb < 0) A.meshBackMax = Math.max(A.meshBackMax, -mb);
    }
    lastRel = rel; lastMx = mp.x; lastMz = mp.z; relSteer = v.steer || 0;
    // B: which parts of each car were drawn this frame.
    for (let k = 0; k < vs.length; k++) {
      const c = vs[k];
      if (c === v || c.kind !== 'car' || !c.mesh) continue;
      const ud = c.mesh.userData;
      // By the flags (every frame of both drives): wheels shown and no body shown.
      if (c.mesh.visible) {
        let fb = false, fw = false;
        if ((ud.body && eff(ud.body, c.mesh)) || (ud.bodyMid && eff(ud.bodyMid, c.mesh)) || (ud.far && eff(ud.far, c.mesh))) fb = true;
        if (ud.wheelLevels) for (const w of ud.wheelLevels) if (eff(w, c.mesh)) fw = true;
        if (fw && !fb) B.flagPartial++;
      }
      if (!real) { if (!seenCar.has(c)) { seenCar.add(c); B.cars++; } continue; }
      const body = (ud.body && ud.body.__f === frameId) || (ud.bodyMid && ud.bodyMid.__f === frameId) || (ud.far && ud.far.__f === frameId);
      let wheels = false;
      if (ud.wheelLevels) for (const w of ud.wheelLevels) if (w.__f === frameId) wheels = true;
      if (!body && !wheels) continue;
      const dist = Math.hypot(c.x - cam.position.x, c.z - cam.position.z);
      if (wheels && !body) {
        B.partialFrames++;
        if (B.examples.length < 6) B.examples.push({ spec: c.spec.id, dist: Math.round(dist), level: ud.level, lodFar: !!ud.lodFar, fleet: !!ud.fleet });
      }
      if (!seenCar.has(c)) {
        seenCar.add(c);
        B.cars++;
        ndc(c.x, 0.8, c.z, N);
        const inView = N.w > 0 && Math.abs(N.x) < 0.92 && Math.abs(N.y) < 0.92;
        // A car that was already there when the probe began is not a pop-in.
        if (A.frames > 3 && inView && g.collision.lineClear(cam.position.x, cam.position.z, c.x, c.z)) {
          B.popMin = Math.min(B.popMin, dist);
          if (dist < 60) {
            B.popNear++;
            if (B.examples.length < 6) B.examples.push({ pop: c.spec.id, dist: Math.round(dist), traffic: !!c.traffic, parked: !!c.parked, age: c.__age || 0 });
          }
        }
      }
    }
  }
  src.steer = src.throttle = src.brake = 0;
  g.renderer.render = realRender;
  return { A, B, C, reached: i >= route.length };
}

// ---- D: shown speed against measured speed, and the view at 60 mph ----------
function speedProbe([route]) {
  const g = window.__rw, v = g.player.vehicle, cam = g.camera, STEP = 1 / 60;
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
  const realRender = g.renderer.render;
  g.renderer.render = () => {};
  const out = { t30: -1, t60: -1, topMph: 0, shownAt: 0, realAt: 0, mphErr: 0, fov60: 0, camDist60: 0, camHeight60: 0, fovRest: cam.fov, flow60: 0 };
  let i = 0, n = 0, dist = 0, px = v.x, pz = v.z, win = 0, winD = 0;
  const clear = () => {
    for (let k = g.vehicles.length - 1; k >= 0; k--) {
      const c = g.vehicles[k];
      if (c !== v && c.kind === 'car' && (c.traffic || c.ai) && Math.hypot(c.x - v.x, c.z - v.z) < 250) g.removeVehicle(c);
    }
  };
  while (i < route.length && n < 60 * 40) {
    const p = route[i];
    if (Math.hypot(p.x - v.x, p.z - v.z) < 8) { i++; continue; }
    let d = Math.atan2(p.z - v.z, p.x - v.x) - v.heading;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    src.steer = Math.max(-1, Math.min(1, d * 2));
    src.throttle = 1;
    if (n % 30 === 0) clear();
    g.step(STEP);
    g.draw(1, STEP);
    n++;
    const dd = Math.hypot(v.x - px, v.z - pz);
    dist += dd; px = v.x; pz = v.z;
    const real = dd / STEP * 2.23694;
    const shown = g.hudState.speedKmh * 0.621371;
    if (out.t30 < 0 && real >= 30) out.t30 = n * STEP;
    if (out.t60 < 0 && real >= 60) {
      out.t60 = n * STEP;
      out.fov60 = cam.fov;
      out.camDist60 = Math.hypot(v.x - cam.position.x, v.z - cam.position.z);
      out.camHeight60 = cam.position.y;
      // Ground flow at the bottom edge of the screen (rad/s): speed * sin2(angle below the horizon) / eye height.
      const e = cam.matrixWorld.elements, down = Math.asin(Math.max(-1, Math.min(1, e[9]))) + (cam.fov * Math.PI) / 360;
      out.flow60 = ((dd / STEP) * Math.sin(down) * Math.sin(down)) / cam.position.y;
    }
    out.topMph = Math.max(out.topMph, real);
    if (real > 20 && Math.abs(v.steer || 0) < 0.03) out.mphErr = Math.max(out.mphErr, Math.abs(shown - real));
    // One second window of shown against measured, at the fastest second.
    win++; winD += dd;
    if (win === 60) {
      const r = winD * 2.23694;
      if (r > out.realAt) { out.realAt = r; out.shownAt = shown; }
      win = 0; winD = 0;
    }
  }
  src.steer = src.throttle = 0;
  g.renderer.render = realRender;
  out.meters = dist;
  return out;
}

export async function run(h) {
  const before = h.flags.label === 'before';
  const r3 = (x) => Math.round(x * 1000) / 1000;
  // E first: the start as a new player gets it (10 s of title, then Start).
  const E = await h.page.evaluate(startProbe, [120, h.quick ? 10 : 60]);
  await h.shot('start');
  // A, B, C: down several streets.
  await h.page.evaluate(() => { window.__rw.session.startFresh(); window.__rw.__tick(30, 10); });
  const meters = h.quick ? 600 : 2500;
  const route = await h.routeAhead(meters);
  const R = await h.page.evaluate(driveProbe, [route, 38, 20261204, 60 * (h.quick ? 60 : 300), false, 1e9]);
  if (before) await h.shot('drive'); // where the drive ended (the baseline: in the queue)
  // B again with every frame really drawn: which parts of each car reached the screen.
  await h.page.evaluate(() => { window.__rw.session.startFresh(); window.__rw.__tick(30, 10); });
  const R2 = await h.page.evaluate(driveProbe, [route, 30, 99, 1e9, true, h.quick ? 120 : 500]);
  // D: full throttle from rest on the longest clear run from the start.
  await h.page.evaluate(() => { window.__rw.session.startFresh(); window.__rw.__tick(30, 10); });
  const route2 = await h.routeAhead(1400);
  const D = await h.page.evaluate(speedProbe, [route2]);
  await h.shot('speed');
  // C: the same streets with the moving traffic taken away, so the car keeps its speed past the people.
  await h.page.evaluate(() => { window.__rw.session.startFresh(); window.__rw.__tick(30, 10); });
  const R3 = await h.page.evaluate(driveProbe, [route, 38, 4242, 60 * (h.quick ? 60 : 300), false, 1e9, true]);
  if (!before) {
    // The picture of the drive: 300 m down the start street at speed.
    await h.page.evaluate(() => { window.__rw.session.startFresh(); window.__rw.__tick(30, 10); });
    await h.drive(route.slice(0, 30), 38);
    await h.shot('drive');
  }
  const { A, B } = R, C = R3.C;
  const numbers = {
    A_metersDriven: Math.round(A.meters), A_averageMph: r3((A.meters / (A.steps / 60)) * 2.23694), A_steps: A.steps, A_frames: A.frames, A_impactSteps: A.impacts,
    A_maxBackwardStepM: r3(A.backMax), A_backwardSteps: A.backCount, A_maxStepJumpM: r3(A.jumpMax), A_maxSideStepM: r3(Math.max(0, A.sideMax)),
    A_maxLurchM: r3(A.lurchMax), A_lurchFrames: A.lurchCount, A_meshBackMaxM: r3(A.meshBackMax),
    B_carsSeen: B.cars, B_framesChecked: A.frames, B_partialByFlags: B.flagPartial + R2.B.flagPartial,
    B_drawnFrames: R2.A.frames, B_drawnCars: R2.B.cars, B_partialFramesDrawn: R2.B.partialFrames, B_popInsWithin60m: R2.B.popNear, B_nearestPopInM: r3(R2.B.popMin),
    C_metersDriven: Math.round(R3.A.meters), C_averageMph: r3((R3.A.meters / (R3.A.steps / 60)) * 2.23694), C_newPeople: C.spawns, C_nearestSpawnM: r3(C.spawnMin), C_spawnsWithin40mAhead: C.spawnAhead40, C_spawnsInViewWithin60m: C.spawnInView60,
    C_cutIns: C.cutIns, C_laneSteps: C.laneSteps, C_closestInLaneM: r3(C.closest),
    D_shownMph: r3(D.shownAt), D_realMph: r3(D.realAt), D_maxMphError: r3(D.mphErr), D_zeroTo30S: r3(D.t30), D_zeroTo60S: r3(D.t60), D_topMph: r3(D.topMph),
    D_fovRest: r3(D.fovRest), D_fov60: r3(D.fov60), D_camDist60M: r3(D.camDist60), D_camHeight60M: r3(D.camHeight60), D_groundFlow60: r3(D.flow60),
    E_trafficWithin100m: E.traffic, E_parkedWithin100m: E.parked, E_parkedWithin30m: E.parked30, E_carsInLane60mAhead: E.ahead, E_nearestTrafficM: r3(E.nearest),
    E_firstSecondsTrafficMean: r3(E.idleMean), E_firstSecondsTrafficMax: E.idleMax,
  };
  console.log('examples', JSON.stringify(R2.B.examples), JSON.stringify(C.states), JSON.stringify(A.worst.slice(-5)));
  const pass = before || (
    A.backMax <= MAX_BACK_STEP_M && A.lurchMax <= MAX_LURCH_M &&
    B.flagPartial + R2.B.flagPartial + R2.B.partialFrames <= MAX_PARTIAL_FRAMES && R2.B.popNear <= MAX_POPIN_NEAR &&
    C.spawnMin >= MIN_PED_SPAWN_M && C.spawnAhead40 <= MAX_PED_SPAWN_AHEAD && C.cutIns <= MAX_PED_CUTINS &&
    D.mphErr <= MPH_ERR &&
    E.traffic <= MAX_START_TRAFFIC && E.ahead <= MAX_START_AHEAD && E.parked30 === 0 && E.idleMax === 0
  );
  return { numbers, pass };
}
