// Seen: Chain D, Front Page (docs/DESIGN_PLAY.md 4, package 11). Nia's
// missions in the running game with a scripted player:
//   D1  three photos with the real shutter (the phone's camera app and its
//       round button, the frame read from the canvas): two Anchors at their
//       hotel doors from the lane on foot, the third chased down Ocean Drive
//       on his scooter and shot from the moving car;
//   D2  the courier tailed by car 45 m back over three legs, then on foot
//       along Espanola Way, and the handoff shot, never spotted or lost;
//   D3  three holds beside the publicist's convertible (a driven car, not
//       placed), Nia's photos.
// The story's earlier missions are marked done (A1 to A3) and each mission
// is started with game.story.start at Nia's stand (the ring's own start is
// proved by play-host). Moving traffic is cleared round the player every
// 20 steps, the detail is fixed and the street tiles finish on every draw,
// so the run is the same every time. `--quick` runs the same (about two
// minutes of game time); `--debug` prints each leg.
export const item = 'play-d';

const MAX_CALLS = 230; // scripts/seen/_example.mjs
const MAX_TRIANGLES = 330000; // scripts/seen/_example.mjs
const MAX_PROGRAMS = 58; // the street's count (docs/STATUS.md, budget 60)

// The scripted player, put in the page once.
function installBot() {
  const g = window.__rw;
  const clear = (n) => { if (n % 20 === 0 && g.traffic && g.traffic.clearNear) g.traffic.clearNear(g.player.x, g.player.z, 90); };
  // Steer the car at (x, z) at `want` m/s (brakes when faster).
  function drive(src, v, x, z, want) {
    let d = Math.atan2(z - v.z, x - v.x) - v.heading;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const sp = Math.hypot(v.vx || 0, v.vz || 0) || Math.abs(v.speed || 0);
    src.steer = Math.max(-1, Math.min(1, d * 2.2));
    src.throttle = sp < want ? 1 : 0;
    src.brake = sp > want + 1.5 ? 1 : 0;
    return sp;
  }
  // The point of a polyline `ahead` m past the point nearest (x, z).
  function along(pts, x, z, ahead, out) {
    let bi = 0, bd = 1e18;
    for (let i = 0; i < pts.length; i++) { const d = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    let left = ahead, i = bi;
    while (i < pts.length - 1) {
      const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
      if (l >= left) { out.x = pts[i].x + (pts[i + 1].x - pts[i].x) * left / l; out.z = pts[i].z + (pts[i + 1].z - pts[i].z) * left / l; return out; }
      left -= l; i++;
    }
    out.x = pts[pts.length - 1].x; out.z = pts[pts.length - 1].z;
    return out;
  }
  // The walker's stick is relative to the camera: aim the stick at a world point.
  function stick(src, x, z) {
    const w = g.player.walker;
    const a = Math.atan2(z - w.z, x - w.x) - (g.camHeading || 0);
    src.moveX = Math.sin(a); src.moveY = Math.cos(a); src.throttle = 1;
  }
  // The real shutter: the phone, its camera app, the round button.
  function shutter() {
    const ph = g.phone;
    if (!ph.isOpen()) ph.open();
    ph.app('camera');
    const shot = ph.shoot();
    const why = g.storyChainD.lastPhoto;
    ph.close();
    if (g.paused) g.paused = false;
    return { shot, why };
  }
  function out() {
    const v = g.player.vehicle;
    if (v && g.player.mode !== 'foot') {
      const src = g.input.addSource({ steer: 0, throttle: 0, brake: 1, handbrake: false });
      let n = 0;
      while (Math.abs(v.speed || 0) > 0.2 && n < 600) { g.__tick(1, n % 30 === 0 ? 1 : 0); n++; }
      src.brake = 0;
    }
    for (let k = 0; k < 4 && g.player.mode !== 'foot'; k++) { g.input.press('enter'); g.__tick(20, 10); g.input.release('enter'); g.__tick(40, 10); }
    return g.player.mode === 'foot';
  }
  // Put the player (on foot or in the car) at x, z facing heading, the camera settled behind.
  function put(x, z, heading) {
    const v = g.player.vehicle, w = g.player.walker;
    if (g.player.mode === 'foot' && w) { w.x = w.px = x; w.z = w.pz = z; w.heading = w.pheading = heading; w.vx = w.vz = 0; } else if (v) { v.x = v.px = x; v.z = v.pz = z; v.heading = v.pheading = heading; v.vx = v.vz = 0; v.speed = 0; }
    g.player.x = x; g.player.z = z;
    g.snapCam();
    const st = g.cityMesh && g.cityMesh.userData.stream;
    if (st) st.flush(g.camera);
  }
  g.__dbot = { drive, along, stick, shutter, out, put, clear };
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
    if (g.encounters) g.encounters.enabled = false; // the street director is not part of this proof
  });
  await page.evaluate(installBot);
  await h.steps(30, 10);

  log.setup = await page.evaluate(() => {
    const g = window.__rw, s = g.story, d = g.storyChainD;
    if (!s || !s.on || !d || !d.places) return { ok: false };
    const done = g.progress.story.done;
    for (const id of ['A1', 'A2', 'A3']) if (!done[id]) done[id] = 'bronze';
    g.__d = { done: {}, misses: [] };
    g.events.on('storyDone', (e) => { if (e && e.id) g.__d.done[e.id] = { t: g.time, medal: e.medal || '' }; });
    g.events.on('storyStart', (e) => { if (e && e.id) g.__d['start' + e.id] = g.time; });
    g.events.on('storyMiss', (e) => { if (e) g.__d.misses.push(e.id + ':' + e.index + ':' + e.reason); });
    return { ok: true, why: d.why, pin: s.pin ? s.pin.id : '' };
  });
  if (!log.setup.ok) { console.log('play-d: no story or no chain D on this map'); return { numbers: nums, pass: false }; }
  nums.registered = Object.values(log.setup.why).filter((w) => w === '').length;

  // ---- D1 Money Shot ----
  log.d1 = await page.evaluate(() => {
    const g = window.__rw, s = g.story, d = g.storyChainD, b = g.__dbot, P = d.places;
    const out = { shots: [] };
    const st = P.stand;
    b.put(st.x, st.z, st.heading);
    out.started = s.start('D1');
    for (let i = 0; i < 2 && s.active === 'D1'; i++) {
      const ht = P.hotels[i];
      // On foot in the lane in front of the hotel, facing the Anchor at the door.
      b.out();
      const fx = ht.lane.x + (ht.lane.x - ht.at.x) * 0.2, fz = ht.lane.z + (ht.lane.z - ht.at.z) * 0.2;
      b.put(fx, fz, Math.atan2(ht.at.z - fz, ht.at.x - fx));
      g.__tick(40, 10);
      const st0 = s.run.stage;
      const r = b.shutter();
      g.__tick(3, 1);
      out.shots.push({ i, shot: r.shot, why: r.why, stage: s.run ? s.run.stage : -1, was: st0, d: Math.round(Math.hypot(g.player.x - ht.at.x, g.player.z - ht.at.z)) });
    }
    return out;
  });
  await h.shot('d1-door');
  log.d1b = await page.evaluate(() => {
    const g = window.__rw, s = g.story, d = g.storyChainD, b = g.__dbot, P = d.places;
    const out = {};
    if (s.active !== 'D1' || s.run.stage !== 2) return out;
    // The third: back in a car 45 m up Ocean Drive; the flash sends him off; chase and shoot from the moving car.
    const ht = P.hotels[2], line = P.scooter;
    const h = ht.lane.heading;
    const sx = ht.lane.x - Math.cos(h) * 45, sz = ht.lane.z - Math.sin(h) * 45;
    let v = g.player.vehicle;
    if (!v) {
      v = g.vehicles.find((c) => !c.removed && c.kind === 'car' && !c.driver && !c.police && Math.hypot(c.x - g.player.x, c.z - g.player.z) < 400);
      if (v && g.enterVehicle) g.enterVehicle(v);
    }
    if (!g.player.vehicle) { out.why = 'no car'; return out; }
    b.put(sx, sz, h);
    g.__tick(30, 10);
    out.flash = b.shutter();
    out.rides = d.scooter.state;
    const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
    const aim = { x: 0, z: 0 };
    let n = 0, shotAt = -1;
    out.tries = [];
    while (s.active === 'D1' && n < 60 * 90) {
      v = g.player.vehicle;
      const bike = d.scooter.v;
      const dist = Math.hypot(bike.x - v.x, bike.z - v.z);
      b.along(line, v.x, v.z, Math.max(8, Math.abs(v.speed) * 1.1), aim);
      b.drive(src, v, aim.x, aim.z, dist > 22 ? 16 : Math.max(4, Math.abs(bike.speed) - 1));
      b.clear(n);
      g.__tick(1, n % 30 === 0 ? 1 : 0);
      n++;
      if (dist < 24 && Math.abs(v.speed) > 4 && n - shotAt > 30) {
        shotAt = n;
        const r = b.shutter();
        out.tries.push({ n, dist: Math.round(dist), sp: +v.speed.toFixed(1), why: r.why, shot: r.shot });
        if (out.tries.length > 12) break;
      }
    }
    src.steer = src.throttle = 0; src.brake = 1; g.__tick(30, 10); src.brake = 0;
    const dn = g.__d.done.D1;
    out.done = !!dn; out.t = dn ? dn.t - g.__d.startD1 : -1; out.medal = dn ? dn.medal : '';
    out.photos = d.photos;
    out.zoom = g.rewards ? g.rewards.zoomMax() : 0;
    return out;
  });
  if (h.flags.debug) console.log(JSON.stringify({ d1: log.d1, d1b: log.d1b }));
  await h.shot('d1-scooter');
  nums.d1Started = log.d1.started ? 1 : 0;
  nums.d1Photos = log.d1b.photos || 0;
  nums.d1Done = log.d1b.done ? 1 : 0;
  nums.d1Seconds = Math.round((log.d1b.t || 0) * 10) / 10;
  nums.d1MovingShot = (log.d1b.tries || []).some((t) => t.shot && !t.why && t.sp > 3) ? 1 : 0;
  nums.zoomAfterD1 = log.d1b.zoom || 0;

  // ---- D2 Tail Light ----
  log.d2 = await page.evaluate(() => {
    const g = window.__rw, s = g.story, d = g.storyChainD, b = g.__dbot, P = d.places;
    const out = { legs: [] };
    if (!g.player.vehicle) {
      const v = g.vehicles.find((c) => !c.removed && c.kind === 'car' && !c.driver && !c.police);
      if (v) g.enterVehicle(v);
    }
    const st = P.stand;
    b.put(st.x, st.z, st.heading);
    g.__tick(20, 10);
    const miss0 = g.__d.misses.length;
    out.started = s.start('D2');
    const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
    const aim = { x: 0, z: 0 };
    const line = P.courier.line, c = d.courier.v;
    let n = 0, dmin = 1e9, dmax = 0;
    while (s.active === 'D2' && s.run.stage <= 2 && n < 60 * 200) {
      const v = g.player.vehicle;
      const dist = Math.hypot(c.x - v.x, c.z - v.z);
      if (n > 120) { dmin = Math.min(dmin, dist); dmax = Math.max(dmax, dist); }
      b.along(line, v.x, v.z, Math.max(8, Math.abs(v.speed) * 1.1), aim);
      b.drive(src, v, aim.x, aim.z, Math.max(0, Math.min(16, Math.abs(c.speed) + (dist - 45) * 0.35)));
      b.clear(n);
      g.__tick(1, n % 30 === 0 ? 1 : 0);
      n++;
    }
    src.steer = src.throttle = 0; src.brake = 1;
    out.carS = Math.round(n / 6) / 10; out.dmin = Math.round(dmin); out.dmax = Math.round(dmax);
    out.stageAfterCar = s.run ? s.run.stage : -1;
    out.meter = d.line;
    // On foot behind him along Espanola Way, 20 m back.
    b.out();
    src.brake = 0;
    const w = P.courier.walk, len = Math.hypot(w[1].x - w[0].x, w[1].z - w[0].z), ux = (w[1].x - w[0].x) / len, uz = (w[1].z - w[0].z) / len;
    const foot = g.input.addSource({ steer: 0, throttle: 0, moveX: 0, moveY: 0 });
    const cr = d.people[0];
    let m = 0;
    while (s.active === 'D2' && s.run.stage === 3 && m < 60 * 90) {
      const wk = g.player.walker;
      const tx = cr.x - ux * 20, tz = cr.z - uz * 20;
      if (Math.hypot(tx - wk.x, tz - wk.z) > 1.5) b.stick(foot, tx, tz); else { foot.moveX = foot.moveY = 0; foot.throttle = 0; }
      // Traffic cleared here too, as in every other loop: Espanola Way is a
      // drivable walking street, and with no free steps before the script
      // (scripts/seen.mjs) a traffic car came down it and ran the courier
      // over ("Photos, not fights"). Earlier runs missed it by the wall clock.
      b.clear(m);
      g.__tick(1, m % 30 === 0 ? 1 : 0);
      m++;
    }
    foot.moveX = foot.moveY = foot.throttle = 0;
    out.walkS = Math.round(m / 6) / 10;
    out.stageAfterWalk = s.run ? s.run.stage : -1;
    // The handoff from where the player stands, facing the courier.
    const wk = g.player.walker;
    b.put(wk.x, wk.z, Math.atan2(cr.z - wk.z, cr.x - wk.x));
    g.__tick(30, 10);
    out.shot = b.shutter();
    g.__tick(10, 5);
    const dn = g.__d.done.D2;
    out.done = !!dn; out.t = dn ? dn.t - g.__d.startD2 : -1; out.medal = dn ? dn.medal : '';
    out.misses = g.__d.misses.slice(miss0);
    out.footD = Math.round(Math.hypot(cr.x - wk.x, cr.z - wk.z));
    return out;
  });
  if (h.flags.debug) console.log(JSON.stringify({ d2: log.d2 }));
  await h.shot('d2-handoff');
  nums.d2Done = log.d2.done ? 1 : 0;
  nums.d2Seconds = Math.round((log.d2.t || 0) * 10) / 10;
  nums.d2Spotted = (log.d2.misses || []).length;
  nums.d2Nearest = log.d2.dmin || 0;
  nums.d2Furthest = log.d2.dmax || 0;

  // ---- D3 Paparazzi Run ----
  log.d3 = await page.evaluate(() => {
    const g = window.__rw, s = g.story, d = g.storyChainD, b = g.__dbot, P = d.places;
    const out = { holds: [] };
    b.out();
    const cars = g.vehicles.filter((c) => !c.removed && c.kind === 'car' && !c.driver && !c.police);
    const st = P.stand;
    let v = cars.sort((a, c) => Math.hypot(a.x - g.player.x, a.z - g.player.z) - Math.hypot(c.x - g.player.x, c.z - g.player.z))[0];
    if (v) g.enterVehicle(v);
    if (!g.player.vehicle) { out.why = 'no car'; return out; }
    b.put(st.x, st.z, st.heading);
    g.__tick(20, 10);
    const miss0 = g.__d.misses.length;
    out.started = s.start('D3');
    const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
    const c = d.publicist.v, line = P.publicist.line, aim = { x: 0, z: 0 };
    let n = 0, stage = 0;
    while (s.active === 'D3' && n < 60 * 150) {
      v = g.player.vehicle;
      const fx = Math.cos(c.heading), fz = Math.sin(c.heading);
      // Beside him, 3.6 m to his left; the along error sets the speed.
      const bx = c.x + fz * 3.6, bz = c.z - fx * 3.6;
      const alongErr = (bx - v.x) * fx + (bz - v.z) * fz;
      b.along(line, bx, bz, 7 + Math.max(0, alongErr), aim);
      aim.x += fz * 3.6; aim.z -= fx * 3.6;
      b.drive(src, v, aim.x, aim.z, Math.max(0, Math.min(22, Math.abs(c.speed) + alongErr * 0.8)));
      b.clear(n);
      g.__tick(1, n % 30 === 0 ? 1 : 0);
      n++;
      if (s.run && s.run.stage !== stage) { out.holds.push(Math.round(n / 6) / 10); stage = s.run.stage; }
    }
    src.steer = src.throttle = 0; src.brake = 1; g.__tick(30, 10); src.brake = 0;
    const dn = g.__d.done.D3;
    if (dn) out.holds.push(Math.round(n / 6) / 10);
    out.done = !!dn; out.t = dn ? dn.t - g.__d.startD3 : -1; out.medal = dn ? dn.medal : '';
    out.misses = g.__d.misses.slice(miss0);
    out.nightHeron = g.progress.story.granted.includes('car-nightheron');
    return out;
  });
  if (h.flags.debug) console.log(JSON.stringify({ d3: log.d3 }));
  await h.shot('d3-beside');
  nums.d3Done = log.d3.done ? 1 : 0;
  nums.d3Holds = (log.d3.holds || []).length;
  nums.d3Seconds = Math.round((log.d3.t || 0) * 10) / 10;
  nums.d3Misses = (log.d3.misses || []).length;
  nums.headlines = await page.evaluate(() => window.__rw.storyChainD.news); // Gullspeak's headlines after D2

  const bud = await h.budget();
  nums.calls = bud.calls; nums.triangles = bud.triangles; nums.programs = bud.programs;
  nums.pageErrors = h.errors.length;

  const pass = nums.registered === 4 && nums.d1Done === 1 && nums.d1Photos === 3 && nums.d1MovingShot === 1 && nums.zoomAfterD1 === 5
    && nums.d2Done === 1 && nums.d2Spotted === 0
    && nums.d3Done === 1 && nums.d3Holds === 3
    && bud.calls <= MAX_CALLS && bud.triangles <= MAX_TRIANGLES && bud.programs <= MAX_PROGRAMS && h.errors.length === 0;
  if (!pass) console.log('play-d:', JSON.stringify({ log, errors: h.errors.slice(0, 5) }));
  return { numbers: nums, pass };
}
