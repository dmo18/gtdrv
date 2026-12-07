// Seen: chain C, Saturday Smash (docs/DESIGN_PLAY.md 4, package 9), and
// Heat Wave (3.1). A scripted driver plays C1 Opening Act along the
// promenade (the park kicker, the ramp truck, the bus jump over four parked
// buses) to 3,000 style points; C4 The Big Splash twice: a short jump off
// the pier ramp (a splash, then back at the run-up, timed) and a full one
// over Brine's boat onto the sand bar (it lands, the clip is saved); then a
// flow run to x5 for the Heat Wave picture. The way to each run-up is put
// in place (the approach is not what is proven); the jumps are driven with
// throttle and steering. Game time only (fixed 1/60 s steps), fixed detail
// and every draw finishing its street tiles (as play-slice), so the run is
// the same every time. `--quick` runs the same; `--debug` prints the legs.
export const item = 'play-c';

const MAX_BACK_S = 2.5, MAX_CALLS = 230, MAX_TRIANGLES = 330000, MAX_PROGRAMS = 60;

function installDriver() {
  const g = window.__rw;
  g.__pc = { stunts: [], miss: [], done: {}, splash: [] };
  g.events.on('stunt', (e) => { if (e && e.spot) g.__pc.stunts.push({ id: e.spot.id, ok: e.ok, points: e.points, t: g.time, air: +e.air.toFixed(2), dist: +e.dist.toFixed(1) }); });
  g.events.on('storyMiss', (e) => g.__pc.miss.push({ id: e.id, reason: e.reason, t: g.time }));
  g.events.on('storyDone', (e) => { g.__pc.done[e.id] = { medal: e.medal, t: g.time }; });
  g.events.on('splash', (x, z) => { if (Number.isFinite(x)) g.__pc.splash.push({ t: g.time, x, z }); });
  // Straight along a line from (x0, z0) at heading h: full throttle up to
  // `mph`, steering back onto the line; hands off in the air. Stops when
  // `until()` says so or after maxS. Returns the steps taken.
  g.__line = (o) => {
    const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
    const ch = Math.cos(o.h), sh = Math.sin(o.h);
    let n = 0;
    const max = (o.maxS || 60) * 60;
    while (n < max && !o.until()) {
      const v = g.player.vehicle;
      if (!v) break;
      const air = v.air && v.air.on;
      const lat = -(v.x - o.x0) * sh + (v.z - o.z0) * ch; // + is right of the line
      let he = v.heading - o.h;
      while (he > Math.PI) he -= 2 * Math.PI;
      while (he < -Math.PI) he += 2 * Math.PI;
      const sp = Math.hypot(v.vx || 0, v.vz || 0);
      src.steer = air ? 0 : Math.max(-1, Math.min(1, -he * 2.2 - lat * 0.35));
      src.throttle = air ? 0 : sp < (o.mph || 200) * 0.44704 ? 1 : 0;
      src.brake = !air && sp > (o.mph || 200) * 0.44704 * 1.08 ? 1 : 0;
      if (o.onStep && o.onStep(v)) break;
      g.__tick(1, n % 30 === 0 ? 1 : 0, true);
      n++;
    }
    src.steer = src.throttle = src.brake = 0;
    return n;
  };
  // Into the mission's own car (as ENTER does), parked at x, z facing h, at rest.
  g.__putCar = (v, x, z, h) => {
    if (g.player.vehicle !== v) {
      if (g.player.vehicle) g.exitVehicle();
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

  // ---- C1 Opening Act ----
  const c1 = await page.evaluate(() => {
    const g = window.__rw, s = g.story, ch = g.storyChainC;
    const out = { why: ch.why };
    g.progress.story.done.A1 = 'gold';
    g.progress.story.done.A2 = 'gold';
    const p = s.placeOf('C1');
    g.__putCar(g.player.vehicle, p.x, p.z, p.heading);
    g.__tick(20, 5);
    out.started = s.start('C1');
    g.__tick(10, 5);
    const L = ch.layouts.c1;
    g.__putCar(ch.kipCar, ch.kipCar.x, ch.kipCar.z, ch.kipCar.heading);
    g.__tick(10, 5);
    out.boarded = s.stage && s.stage.key;
    g.__putCar(ch.kipCar, L.start.x, L.start.z, L.start.heading);
    g.__tick(20, 5);
    out.stage = s.stage && s.stage.key;
    return out;
  });
  log.c1 = c1;
  await h.shot('c1-runup');
  const c1Run = await page.evaluate(() => {
    const g = window.__rw, s = g.story, ch = g.storyChainC, L = ch.layouts.c1;
    const busSpot = ch.c1.spots[2];
    let overBuses = false;
    const t0 = g.time;
    const n = g.__line({
      x0: L.start.x, z0: L.start.z, h: L.start.heading, maxS: 80,
      until: () => s.active !== 'C1' || g.__pc.miss.length > 0 || overBuses,
      onStep: (v) => {
        // Stop at the top of the arc over the buses for the picture.
        if (v.air && v.air.on && v.air.spot === busSpot && v.air.vy <= 0 && !overBuses) { overBuses = true; return true; }
        return false;
      },
    });
    const v = g.player.vehicle;
    return { n, t: g.time - t0, over: overBuses, y: v ? +v.y.toFixed(2) : 0, best: ch.c1.best };
  });
  log.c1Run = c1Run;
  await h.shot('c1-buses');
  const c1End = await page.evaluate(() => {
    const g = window.__rw, s = g.story, ch = g.storyChainC, L = ch.layouts.c1;
    if (s.active === 'C1') g.__line({ x0: L.start.x, z0: L.start.z, h: L.start.heading, maxS: 30, until: () => s.active !== 'C1' || g.__pc.miss.length > 0 });
    let k = 0;
    while (s.active === 'C1' && k < 120) { g.__tick(1, 0); k++; }
    return { stunts: g.__pc.stunts.slice(), miss: g.__pc.miss.slice(), done: g.__pc.done.C1 || null, total: g.__pc.stunts.filter((e) => e.id.indexOf('story_c1_') === 0).reduce((a, e) => a + (e.ok ? e.points : 0), 0), granted: g.progress.story.granted.slice() };
  });
  log.c1End = c1End;
  await h.shot('c1-landed');
  nums.c1Started = c1.started ? 1 : 0;
  nums.c1Jumps = c1End.stunts.filter((e) => e.id.indexOf('story_c1_') === 0).length;
  nums.c1Total = c1End.total;
  nums.c1Done = c1End.done ? 1 : 0;
  nums.c1Medal = c1End.done ? { bronze: 1, silver: 2, gold: 3 }[c1End.done.medal] || 0 : 0; // 3 gold
  nums.c1Misses = c1End.miss.length;

  // ---- C4 The Big Splash: a short jump, then the full one ----
  const c4 = await page.evaluate(() => {
    const g = window.__rw, s = g.story, ch = g.storyChainC;
    g.progress.story.done.C1 = 'gold'; g.progress.story.done.C2 = 'gold'; g.progress.story.done.C3 = 'gold';
    const p = s.placeOf('C4');
    g.__putCar(g.player.vehicle, p.x, p.z, p.heading);
    g.__tick(20, 5);
    const out = { started: s.start('C4') };
    g.__tick(10, 5);
    const L = ch.layouts.c4;
    g.__putCar(ch.kipCar, ch.kipCar.x, ch.kipCar.z, ch.kipCar.heading);
    g.__tick(10, 5);
    g.__putCar(ch.kipCar, L.runup.x, L.runup.z, L.runup.heading);
    g.__tick(20, 5);
    out.stage = s.stage && s.stage.key;
    // Short: held to 30 mph, off the ramp into the water.
    const miss0 = g.__pc.miss.length;
    g.__line({ x0: L.runup.x, z0: L.runup.z, h: 0, mph: 30, maxS: 40, until: () => g.__pc.splash.length > 0 || s.active !== 'C4' });
    const sp = g.__pc.splash[0] || null;
    out.splash = sp ? { x: Math.round(sp.x), z: Math.round(sp.z) } : null;
    let n = 0;
    const v = () => g.player.vehicle;
    while (n < 600 && !(v() && Math.hypot(v().x - L.runup.x, v().z - L.runup.z) < 1 && s.run && s.run.phase === 'run')) { g.__tick(1, n % 10 === 0 ? 1 : 0); n++; }
    out.backS = sp ? Math.round((g.time - sp.t) * 100) / 100 : -1;
    out.missLine = g.__pc.miss.length > miss0 ? g.__pc.miss[g.__pc.miss.length - 1].reason : '';
    out.stageAfter = s.stage && s.stage.key;
    return out;
  });
  log.c4 = c4;
  await h.shot('c4-back');
  const c4Full = await page.evaluate(() => {
    const g = window.__rw, s = g.story, ch = g.storyChainC, L = ch.layouts.c4;
    let overBoat = false;
    const n = g.__line({
      x0: L.runup.x, z0: L.runup.z, h: 0, maxS: 40,
      until: () => s.active !== 'C4' || overBoat || (s.stage && s.stage.key === 'land'),
      onStep: (v) => {
        if (v.air && v.air.on && v.air.spot === ch.c4.ramp && v.x >= ch.c4.boat.x - 2 && !overBoat) { overBoat = true; return true; }
        return false;
      },
    });
    const b = ch.c4.boat, v = g.player.vehicle;
    return { n, overBoat, carY: +v.y.toFixed(2), carX: Math.round(v.x), boat: [Math.round(b.x), Math.round(b.z)], apex: ch.c4.apex };
  });
  log.c4Full = c4Full;
  await h.shot('c4-over-boat');
  const c4Land = await page.evaluate(() => {
    const g = window.__rw, s = g.story, ch = g.storyChainC;
    let n = 0;
    while (s.active === 'C4' && s.stage && s.stage.key === 'jump' && n < 600) { g.__tick(1, n % 10 === 0 ? 1 : 0); n++; }
    const v = g.player.vehicle;
    const out = { stage: s.stage && s.stage.key, landed: ch.c4.landed, x: Math.round(v.x), z: Math.round(v.z), apex: ch.c4.apex };
    g.__tick(30, 10);
    return out;
  });
  log.c4Land = c4Land;
  await h.shot('c4-landed');
  const c4End = await page.evaluate(() => {
    const g = window.__rw, s = g.story;
    let n = 0;
    while (s.active === 'C4' && n < 600) { g.__tick(1, n % 10 === 0 ? 1 : 0); n++; }
    const last = g.__pc.stunts.filter((e) => e.id === 'story_c4_ramp');
    return { done: g.__pc.done.C4 || null, clip: g.replay.savedLabel, clipS: +g.replay.savedSeconds.toFixed(1), jumps: last, granted: g.progress.story.granted.slice() };
  });
  log.c4End = c4End;
  nums.c4Started = c4.started ? 1 : 0;
  nums.c4Splash = c4.splash ? 1 : 0;
  nums.c4BackSeconds = c4.backS;
  nums.c4Landed = c4Land.landed ? 1 : 0;
  nums.c4Apex = c4Land.apex ? 1 : 0;
  nums.c4Done = c4End.done ? 1 : 0;
  nums.c4Clip = c4End.clip === 'The Big Splash' ? 1 : 0;
  nums.c4ClipSeconds = c4End.clipS;
  nums.tidewinder = c4End.granted.includes('car-tidewinder') ? 1 : 0;

  // ---- Heat Wave at x5 ----
  const wave = await page.evaluate(() => {
    const g = window.__rw, ch = g.storyChainC, L = ch.layouts.c1;
    if (g.story.closeResult) g.story.closeResult(); // the C4 medal card, so the picture shows the wave
    const v = g.player.vehicle;
    g.__putCar(v, L.start.x, L.start.z, L.start.heading);
    g.__tick(10, 5);
    const heard = [];
    g.events.on('heatWave', (on) => heard.push(on));
    let k = 0;
    // Driving along the promenade at 40 mph; head-on misses fed until x5.
    g.__line({
      x0: L.start.x, z0: L.start.z, h: L.start.heading, mph: 40, maxS: 8,
      until: () => g.flow.wave > 0 && k > 90,
      onStep: () => { if (g.flow.tier < 5 && (k % 6 === 0)) g.flow.feed('oncoming', 225, 'Head-on miss'); k++; return false; },
    });
    v.boostMeter = 0.3;
    g.__tick(1, 1);
    return { tier: g.flow.tier, wave: +g.flow.wave.toFixed(2), boost: v.boostMeter, heard: heard.slice(), flash: (document.querySelector('.rw-flowflash') || {}).className || '' };
  });
  log.wave = wave;
  await h.shot('heatwave');
  const waveEnd = await page.evaluate(() => {
    const g = window.__rw;
    let n = 0;
    const src = g.input.addSource({ steer: 0, throttle: 0, brake: 1, handbrake: false });
    while (g.flow.wave > 0 && n < 900) { g.__tick(1, n % 30 === 0 ? 1 : 0); n++; }
    src.brake = 0;
    return { steps: n, wave: g.flow.wave };
  });
  log.waveEnd = waveEnd;
  nums.waveTier = wave.tier;
  nums.waveOn = wave.wave > 0 ? 1 : 0;
  nums.waveBoostFull = wave.boost === 1 ? 1 : 0;
  nums.waveEdge = /rw-wave/.test(wave.flash) ? 1 : 0;
  nums.waveEnded = waveEnd.wave === 0 ? 1 : 0;

  const b = await h.budget();
  nums.calls = b.calls; nums.triangles = b.triangles; nums.programs = b.programs;
  nums.pageErrors = h.errors.length;
  if (h.flags.debug) console.log(JSON.stringify(log));

  const pass = nums.c1Started === 1 && nums.c1Done === 1 && nums.c1Total >= 3000 && nums.c1Jumps === 3
    && nums.c4Started === 1 && nums.c4Splash === 1 && c4.backS > 0 && c4.backS < MAX_BACK_S && nums.c4Landed === 1 && nums.c4Done === 1 && nums.c4Clip === 1
    && nums.waveTier === 5 && nums.waveOn === 1 && nums.waveBoostFull === 1 && nums.waveEdge === 1 && nums.waveEnded === 1
    && b.calls <= MAX_CALLS && b.triangles <= MAX_TRIANGLES && b.programs <= MAX_PROGRAMS && h.errors.length === 0;
  if (!pass) console.log('play-c:', JSON.stringify({ log, errors: h.errors.slice(0, 5) }));
  return { numbers: nums, pass };
}
