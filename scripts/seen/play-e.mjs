// Seen: chain E, Low Tide (docs/DESIGN_PLAY.md 4, package 12). A scripted
// boat plays all three of Auntie Brine's missions from her kiosk at Lummus
// Landing: E1 Catch of the Day (five crates, the last one over the sand bar
// off the wave ramp, landed at the pier end in 2 minutes), E2 Wake Up Call
// (the smuggler chased north from 5th Street, held back to the second third
// so a hotel boat peels off, then rammed three times until it beaches), E3
// Slow Boat (the ferry left alone in wave 1 until it stalls: the wave
// restarts at half health, not the mission; then every Anchors boat rammed
// under, the barge last). The way to each start is put in place (the
// approach is not what is proven); the missions are driven with throttle
// and steering. Budgets on the water are judged against the pier baseline
// (the kiosk view with Brine's boat at the pier, before E1 runs). Game time
// only (fixed 1/60 s steps), fixed detail and every draw finishing its
// street tiles (as play-c), so the run is the same every time. `--quick`
// runs the same; `--debug` prints the legs.
export const item = 'play-e';

const MAX_PROGRAMS = 60;

export function installDriver() {
  const g = window.__rw;
  g.__pe = { stunts: [], miss: [], done: {}, retry: [] };
  g.events.on('stunt', (e) => { if (e && e.spot) g.__pe.stunts.push({ id: e.spot.id, ok: e.ok, t: +g.time.toFixed(2), air: +e.air.toFixed(2), dist: +e.dist.toFixed(1) }); });
  g.events.on('storyMiss', (e) => g.__pe.miss.push({ id: e.id, index: e.index, reason: e.reason, t: +g.time.toFixed(2) }));
  g.events.on('storyRetry', (e) => g.__pe.retry.push({ id: e.id, index: e.index, s: +e.seconds.toFixed(2) }));
  g.events.on('storyDone', (e) => { g.__pe.done[e.id] = { medal: e.medal, time: e.time, t: +g.time.toFixed(2) }; });
  // The player's boat toward (tx(), tz()) at full throttle, easing in hard
  // turns; hands off in the air. Stops when until() says so or after maxS.
  g.__boatTo = (o) => {
    const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
    let n = 0;
    const max = (o.maxS || 60) * 60;
    while (n < max && !o.until()) {
      const v = g.player.vehicle;
      if (!v) break;
      const air = v.air && v.air.on;
      const tx = o.tx(), tz = o.tz();
      let e = Math.atan2(tz - v.z, tx - v.x) - v.heading;
      while (e > Math.PI) e -= 2 * Math.PI;
      while (e < -Math.PI) e += 2 * Math.PI;
      const d = Math.hypot(tx - v.x, tz - v.z);
      src.steer = air ? 0 : Math.max(-1, Math.min(1, e * 2));
      let t = o.pace === undefined ? 1 : o.pace;
      if (o.ram) { /* ramming: full speed through the turn */ } else if (Math.abs(e) > 1.2 && d < 60) t *= 0.45;
      else if (Math.abs(e) > 0.4 && d < 35) t *= 0.4; // a tight turn onto something near: no orbiting
      if (o.hold && d < o.hold) t = Math.min(t, 0.2);
      src.throttle = air ? 0 : t;
      src.brake = 0;
      if (o.onStep && o.onStep(v)) break;
      g.__tick(1, n % 20 === 0 ? 1 : 0, true);
      n++;
    }
    src.steer = src.throttle = src.brake = 0;
    return n;
  };
  // Into craft v (as ENTER does), at x, z facing h, at rest.
  g.__put = (v, x, z, h) => {
    if (g.player.vehicle !== v) {
      const old = g.player.vehicle;
      if (old && !g.exitVehicle()) old.driver = null; // a boat away from a pier: let go of it
      g.__tick(2, 1);
      g.enterVehicle(v);
    }
    v.x = v.px = x; v.z = v.pz = z; v.heading = v.pheading = h; v.vx = v.vz = 0; v.speed = 0; v.yawRate = 0;
    g.player.x = x; g.player.z = z;
    g.snapCam();
    const st = g.cityMesh && g.cityMesh.userData.stream;
    if (st) st.flush(g.camera);
  };
}

export async function run(h) {
  const page = h.page;
  const nums = {};
  const log = {};
  await page.evaluate(() => {
    const g = window.__rw;
    if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
    const st = g.cityMesh && g.cityMesh.userData.stream;
    if (st && !g.__drawFlush) {
      const draw = g.draw;
      g.__drawFlush = true;
      g.draw = (a, dt) => { draw(a, dt); st.flush(g.camera); };
    }
    if (g.streetEvents && g.streetEvents.active) g.streetEvents.cancel('Seen');
  });
  await page.evaluate(installDriver);
  await h.steps(30, 10);
  const water = [];
  const budget = async (name) => { const b = await h.budget(); water.push({ name, ...b }); return b; };

  // ---- the pier baseline and E1 ----
  const e1 = await page.evaluate(() => {
    const g = window.__rw, s = g.story, ch = g.storyChainE;
    const out = { why: ch.why };
    for (const id of ['A1', 'A2', 'B1']) g.progress.story.done[id] = 'gold';
    const st = ch.layouts.start;
    g.__put(g.player.vehicle, st.x, st.z, 0);
    g.__tick(20, 5);
    out.started = s.start('E1');
    g.__tick(30, 5);
    out.boat = !!ch.boat;
    return out;
  });
  log.e1 = e1;
  // The pier baseline: the kiosk view in each of the four directions, the worst of each number.
  const base = { calls: 0, triangles: 0, programs: 0 };
  for (let k = 0; k < 4; k++) {
    await page.evaluate((h4) => { const g = window.__rw, st = g.storyChainE.layouts.start; g.__put(g.player.vehicle, st.x, st.z, h4); g.__tick(20, 5); }, (k * Math.PI) / 2);
    const b = await h.budget();
    base.calls = Math.max(base.calls, b.calls); base.triangles = Math.max(base.triangles, b.triangles); base.programs = Math.max(base.programs, b.programs);
    if (k === 0) await h.shot('pier');
  }
  log.base = base;
  const e1Run = await page.evaluate(() => {
    const g = window.__rw, s = g.story, ch = g.storyChainE, L = ch.layouts.e1;
    const b = ch.boat;
    g.__put(b, b.x, b.z, b.heading);
    g.__tick(10, 5);
    const out = { stage: s.stage && s.stage.key };
    const t0 = g.time;
    const crate = (i) => ({ tx: () => ch.e1.x[i], tz: () => ch.e1.z[i] });
    out.legs = [];
    for (let i = 0; i < 4; i++) { g.__boatTo({ ...crate(i), maxS: 30, until: () => ch.e1.state[i] !== 0 || s.active !== 'E1' }); out.legs.push(+(g.time - t0).toFixed(2)); }
    out.aboard4 = ch.e1.aboard;
    // Lined up south of the wave ramp, then straight north over it and the bar.
    const r = L.ramp;
    g.__boatTo({ tx: () => r.x, tz: () => r.z + 110, maxS: 20, until: () => Math.hypot(g.player.vehicle.x - r.x, g.player.vehicle.z - (r.z + 110)) < 12 });
    const pv = () => g.player.vehicle;
    out.lineUp = [Math.round(pv().x - r.x), Math.round(pv().z - r.z), +(g.time - t0).toFixed(2)];
    let overBar = false;
    // Along the line through the ramp's middle: 30 m ahead on it.
    g.__boatTo({
      tx: () => r.x, tz: () => pv().z - 30, maxS: 20,
      until: () => g.player.vehicle.z < L.bar.z0 - 8 && !(g.player.vehicle.air && g.player.vehicle.air.on),
      onStep: (v) => { if (v.air && v.air.on && v.z < L.bar.z1 && v.z > L.bar.z0) overBar = true; return false; },
    });
    out.overBar = overBar;
    out.afterJump = [Math.round(pv().x - r.x), Math.round(pv().z - r.z), +(g.time - t0).toFixed(2), +pv().speed.toFixed(1)];
    g.__boatTo({ ...crate(4), maxS: 20, until: () => ch.e1.state[4] !== 0 || s.active !== 'E1' });
    out.aboard = ch.e1.aboard;
    out.tCrates = +(g.time - t0).toFixed(2);
    return out;
  });
  log.e1Run = e1Run;
  await budget('e1-crates');
  await h.shot('e1-last-crate');
  const e1End = await page.evaluate(() => {
    const g = window.__rw, s = g.story, ch = g.storyChainE, L = ch.layouts.e1;
    // Round the bar's sea end and home to the pier end.
    g.__boatTo({ tx: () => L.round.x, tz: () => L.round.z, maxS: 20, until: () => Math.hypot(g.player.vehicle.x - L.round.x, g.player.vehicle.z - L.round.z) < 15 || s.active !== 'E1' });
    g.__boatTo({ tx: () => L.drop.x, tz: () => L.drop.z, maxS: 40, hold: 25, until: () => s.active !== 'E1' });
    let k = 0;
    while (s.active === 'E1' && k < 300) { g.__tick(1, 0); k++; }
    return { done: g.__pe.done.E1 || null, landed: ch.e1.landed, stunts: g.__pe.stunts.filter((e) => e.id === 'story_e1_wave'), miss: g.__pe.miss.filter((m) => m.id === 'E1'), granted: g.progress.story.granted.slice() };
  });
  log.e1End = e1End;
  await h.shot('e1-done');
  const jump = e1End.stunts[0] || null;
  nums.e1Started = e1.started ? 1 : 0;
  nums.e1OverBar = e1Run.overBar ? 1 : 0;
  nums.e1JumpAir = jump ? jump.air : 0;
  nums.e1JumpDist = jump ? jump.dist : 0;
  nums.e1Landed = e1End.landed;
  nums.e1Done = e1End.done ? 1 : 0;
  nums.e1Time = e1End.done ? e1End.done.time : -1;
  nums.e1Misses = e1End.miss.length;
  nums.e1Rewards = (e1End.granted.includes('boat-speed') ? 1 : 0) + (e1End.granted.includes('safehouse-brine') ? 1 : 0);

  // ---- E2 Wake Up Call ----
  const e2 = await page.evaluate(() => {
    const g = window.__rw, s = g.story, ch = g.storyChainE, L = ch.layouts.e2;
    if (s.closeResult) s.closeResult();
    const st = ch.layouts.start;
    const v0 = g.player.vehicle;
    if (v0 && v0.kind === 'boat') g.exitVehicle();
    g.__tick(5, 5);
    const car = g.debug.spawnCar('sedan', st.x, st.z, 0);
    g.__put(car, st.x, st.z, 0);
    g.__tick(10, 5);
    const out = { started: s.start('E2') };
    g.__tick(10, 5);
    g.__put(ch.boat, L.start.x, L.start.z, L.start.heading);
    g.__tick(30, 5);
    out.stage = s.stage && s.stage.key;
    // Held back about 60 m until the second third (a hotel boat peels off).
    const T = () => ch.e2.target;
    g.__boatTo({
      tx: () => T().x - Math.cos(T().heading) * 60, tz: () => T().z - Math.sin(T().heading) * 60, maxS: 150, hold: 15,
      until: () => s.active !== 'E2' || (s.stage && s.stage.key === 'third1' && ch.e2.block && Math.hypot(ch.e2.block.x - g.player.vehicle.x, ch.e2.block.z - g.player.vehicle.z) < 120),
    });
    out.third = s.stage && s.stage.key;
    out.block = !!ch.e2.block;
    out.blockRiders = ch.e2.block && ch.e2.block.crewGroup ? ch.e2.block.crewGroup.members.length : 0;
    return out;
  });
  log.e2 = e2;
  await budget('e2-chase');
  await h.shot('e2-hotel-boat');
  const e2End = await page.evaluate(() => {
    const g = window.__rw, s = g.story, ch = g.storyChainE;
    const T = () => ch.e2.target;
    // Ram it: at where it will be in half a second.
    g.__boatTo({
      tx: () => T().x + T().vx * 0.5, tz: () => T().z + T().vz * 0.5, maxS: 120, until: () => s.active !== 'E2' || ch.e2.stopped,
    });
    const out = { rams: ch.e2.rams, stopped: ch.e2.stopped };
    let k = 0;
    while (s.active === 'E2' && k < 60 * 15) { g.__tick(1, k % 20 === 0 ? 1 : 0); k++; }
    const t = T();
    out.beached = ch.e2.beached;
    out.done = g.__pe.done.E2 || null;
    out.targetZ = t ? Math.round(t.z) : null;
    out.miss = g.__pe.miss.filter((m) => m.id === 'E2');
    out.granted = g.progress.story.granted.includes('boat-fast');
    return out;
  });
  log.e2End = e2End;
  await h.shot('e2-beached');
  nums.e2Started = e2.started ? 1 : 0;
  nums.e2Blocker = e2.block ? 1 : 0;
  nums.e2Rams = e2End.rams;
  nums.e2Beached = e2End.beached ? 1 : 0;
  nums.e2Done = e2End.done ? 1 : 0;
  nums.e2Time = e2End.done ? e2End.done.time : -1;
  nums.e2Misses = e2End.miss.length;
  nums.e2Reward = e2End.granted ? 1 : 0;

  // ---- E3 Slow Boat ----
  const e3 = await page.evaluate(() => {
    const g = window.__rw, s = g.story, ch = g.storyChainE, L = ch.layouts.e3;
    if (s.closeResult) s.closeResult();
    const st = ch.layouts.start;
    const car = g.debug.spawnCar('sedan', st.x, st.z, 0);
    g.__put(car, st.x, st.z, 0);
    g.__tick(10, 5);
    const out = { started: s.start('E3') };
    g.__tick(10, 5);
    g.__put(ch.boat, L.start.x - 30, L.start.z + 15, 0);
    g.__tick(30, 5);
    out.stage = s.stage && s.stage.key;
    // Wave 1 left alone, 250 m off: the ferry stalls.
    const miss0 = g.__pe.miss.length;
    let k = 0;
    while (g.__pe.miss.length === miss0 && k < 60 * 70 && s.active === 'E3') { g.__tick(1, k % 20 === 0 ? 1 : 0); k++; }
    out.stallS = +(k / 60).toFixed(2);
    out.miss = g.__pe.miss.slice(miss0);
    out.stageAtMiss = s.run ? s.run.stage : -1;
    k = 0;
    while (s.run && s.run.phase === 'retry' && k < 300) { g.__tick(1, 0); k++; }
    out.retry = g.__pe.retry.slice(-1)[0] || null;
    out.stageAfter = s.run ? s.run.stage : -1;
    out.keyAfter = s.stage && s.stage.key;
    out.health = Math.round(ch.e3.health);
    out.ft = +ch.e3.ft.toFixed(2);
    out.done = !!g.__pe.done.E3;
    return out;
  });
  log.e3 = e3;
  await h.shot('e3-stalled-retry');
  const e3Run = await page.evaluate(() => {
    const g = window.__rw, s = g.story, ch = g.storyChainE;
    const F = () => ch.e3.ferry;
    // Lead the target by the time to reach it, at most a second.
    const lead = (b) => { const v = g.player.vehicle; return Math.min(1, Math.hypot(b.x - v.x, b.z - v.z) / Math.max(12, v.speed)); };
    // The Anchors boat nearest the ferry, not going under; else beside the ferry.
    const pick = () => {
      const f = F();
      let best = null, bd = Infinity;
      for (const b of ch.e3.boats) {
        if (!b || b.removed || b.wrecked) continue;
        const d = Math.hypot(b.x - f.x, b.z - f.z);
        if (d < bd) { bd = d; best = b; }
      }
      return best;
    };
    let shotBarge = false;
    const out = { waves: [] };
    let lastWave = -1;
    g.__boatTo({
      tx: () => { const b = pick(); return b ? b.x + b.vx * lead(b) : F().x + 25; },
      tz: () => { const b = pick(); return b ? b.z + b.vz * lead(b) : F().z; },
      maxS: 260, ram: true,
      until: () => s.active !== 'E3' || (!shotBarge && ch.e3.wave === 2 && ch.e3.boats[0] && !ch.e3.boats[0].wrecked && Math.hypot(ch.e3.boats[0].x - g.player.vehicle.x, ch.e3.boats[0].z - g.player.vehicle.z) < 70),
      onStep: () => {
        if (ch.e3.wave !== lastWave) { lastWave = ch.e3.wave; out.waves.push({ wave: lastWave, t: +ch.e3.ft.toFixed(1), health: Math.round(ch.e3.health) }); }
        return false;
      },
    });
    out.bargeSeen = s.active === 'E3';
    return out;
  });
  log.e3Run = e3Run;
  await budget('e3-barge');
  await h.shot('e3-barge');
  const e3End = await page.evaluate(() => {
    const g = window.__rw, s = g.story, ch = g.storyChainE;
    const F = () => ch.e3.ferry;
    // Lead the target by the time to reach it, at most a second.
    const lead = (b) => { const v = g.player.vehicle; return Math.min(1, Math.hypot(b.x - v.x, b.z - v.z) / Math.max(12, v.speed)); };
    const pick = () => {
      const f = F();
      if (!f) return null;
      let best = null, bd = Infinity;
      for (const b of ch.e3.boats) {
        if (!b || b.removed || b.wrecked) continue;
        const d = Math.hypot(b.x - f.x, b.z - f.z);
        if (d < bd) { bd = d; best = b; }
      }
      return best;
    };
    const P = { x: 0, z: 0 };
    g.__boatTo({
      tx: () => { const b = pick(); if (b) P.x = b.x + b.vx * lead(b); else if (F()) P.x = F().x + 25; return P.x; },
      tz: () => { const b = pick(); if (b) P.z = b.z + b.vz * lead(b); else if (F()) P.z = F().z; return P.z; },
      maxS: 200, ram: true, until: () => s.active !== 'E3',
    });
    return {
      done: g.__pe.done.E3 || null, health: Math.round(ch.e3.health), bargeDown: ch.e3.bargeDown,
      miss: g.__pe.miss.filter((m) => m.id === 'E3'), granted: g.progress.story.granted.includes('boat-big'),
    };
  });
  log.e3End = e3End;
  await h.shot('e3-done');
  nums.e3Started = e3.started ? 1 : 0;
  nums.e3Stalled = e3.miss.length && e3.miss[0].reason === 'The ferry stalled' ? 1 : 0;
  nums.e3StallSeconds = e3.stallS;
  nums.e3WaveKept = e3.stageAtMiss === 2 && e3.stageAfter === 2 && e3.keyAfter === 'wave0' ? 1 : 0;
  nums.e3RetryHealth = e3.health;
  nums.e3RetryFerryT = e3.ft;
  nums.e3RetrySeconds = e3.retry ? e3.retry.s : -1;
  nums.e3BargeDown = e3End.bargeDown ? 1 : 0;
  nums.e3Done = e3End.done ? 1 : 0;
  nums.e3Time = e3End.done ? e3End.done.time : -1;
  nums.e3Misses = e3End.miss.length;
  nums.e3Reward = e3End.granted ? 1 : 0;

  // ---- budgets: the water against the pier ----
  nums.baseCalls = base.calls; nums.baseTriangles = base.triangles; nums.basePrograms = base.programs;
  let over = 0;
  for (const w of water) {
    nums[w.name + 'Calls'] = w.calls; nums[w.name + 'Triangles'] = w.triangles; nums[w.name + 'Programs'] = w.programs;
    if (w.calls > base.calls || w.triangles > base.triangles || w.programs > base.programs) over++;
  }
  nums.waterOverBase = over;
  nums.pageErrors = h.errors.length;
  if (h.flags.debug) console.log(JSON.stringify({ log, water }));

  const pass = nums.e1Started === 1 && nums.e1OverBar === 1 && nums.e1Landed === 5 && nums.e1Done === 1 && nums.e1Rewards === 2
    && nums.e2Started === 1 && nums.e2Blocker === 1 && nums.e2Rams >= 3 && nums.e2Beached === 1 && nums.e2Done === 1 && nums.e2Reward === 1
    && nums.e3Started === 1 && nums.e3Stalled === 1 && nums.e3WaveKept === 1 && nums.e3RetryHealth === 50 && nums.e3RetryFerryT < 0.1
    && nums.e3RetrySeconds > 0 && nums.e3RetrySeconds < 2 && nums.e3BargeDown === 1 && nums.e3Done === 1 && nums.e3Reward === 1
    && water.length === 3 && over === 0 && base.programs <= MAX_PROGRAMS && h.errors.length === 0;
  if (!pass) console.log('play-e:', JSON.stringify({ log, water, errors: h.errors.slice(0, 5) }));
  return { numbers: nums, pass };
}
