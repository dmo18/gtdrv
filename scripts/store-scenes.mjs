// The Google Play screenshots as scenes (scripts/store-shots.mjs): South Beach
// only, the real game with its own HUD, traffic, police and shops. Each scene
// starts on a fresh page and plays with the player's own controls until the
// moment it wants comes up; a scene that never gets there fails, so a changed
// car or street shows up as an error and not as a dull picture.
// Vehicles come by spec id: after a car is rebuilt, rerun the script and the
// new body is in the pictures. `cars` says which scenes need a retake.
// Pure data and page functions: no node or browser use at import time.

// id: file order in store/. caption: the brand bar of the captioned set
// (US English, a claim the picture itself proves). cars: spec ids up close.
export const SCENES = [
  { id: 'police-chase', caption: 'Outrun the police', cars: ['vesper', 'police'], run: policeChase },
  { id: 'helicopter', caption: 'Fly over South Beach', cars: ['heli'], run: helicopter },
  { id: 'stunt-jump', caption: 'Hit the stunt ramps', cars: ['solstice'], run: stuntJump },
  { id: 'ocean-drive', caption: 'Cruise Ocean Drive', cars: ['baywood-grand'], run: oceanDrive },
  { id: 'speedboat', caption: 'Take a boat out to sea', cars: ['speedboat'], run: speedboat },
  { id: 'coral-motors', caption: 'Pick your next ride', cars: ['crossover'], run: coralMotors },
  { id: 'tuning', caption: 'Tune it your way', cars: ['baywood-grand'], run: tuning },
  { id: 'beach-on-foot', caption: 'Step out and explore', cars: [], run: beachOnFoot },
];

/** The scenes picked by --only (ids or numbers) or --cars (spec ids); all without either. */
export function pickScenes({ only = [], cars = [] } = {}) {
  for (const o of only) if (!SCENES.some((s, i) => s.id === o || String(i + 1) === o)) throw new Error('unknown scene ' + o);
  if (!only.length && !cars.length) return SCENES.slice();
  return SCENES.filter((s, i) => only.includes(s.id) || only.includes(String(i + 1)) || s.cars.some((c) => cars.includes(c)));
}

// ---- Everything below runs in the page. ----

/** Page setup: window.__store, the helpers the scenes use. The loop is stopped. */
export function pageHelpers() {
  const g = window.__rw;
  const S = (window.__store = { skip: false });
  // Settling frames run their logic but only the last ones reach the software GPU.
  const real = g.renderer.render;
  g.renderer.render = function (scene, camera) { return S.skip ? undefined : real.call(this, scene, camera); };
  if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
  // A player past the first-run hints, part way in: some points to spend.
  for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
  g.progress.wallet.grant = 12400;
  g.radio.setStation('off'); // no "Tuning in" strip: a headless page has no sound
  S.src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false, moveX: 0, moveY: 0 });
  S.frame = () => {
    if (g.touch && g.touch.update) g.touch.update(1 / 60);
    g.step(1 / 60);
    if (g.hud && g.hud.tick) g.hud.tick(1 / 60);
    g.draw(1, 1 / 60);
  };
  // n fixed steps; each(i) runs before a step and ends the run by returning true. Returns whether it did.
  S.tick = (n, each) => {
    let hit = false;
    S.skip = true;
    for (let i = 0; i < n && !hit; i++) { hit = !!(each && each(i)); if (!hit) S.frame(); }
    S.redraw();
    return hit;
  };
  // The streets streamed in around the camera, then the picture (no time passes).
  S.redraw = () => {
    S.skip = false;
    const st = g.cityMesh && g.cityMesh.userData.stream;
    if (st && st.flush) st.flush(g.camera);
    g.draw(1, 0);
    g.draw(1, 0);
    const gl = g.renderer.getContext();
    if (gl.finish) gl.finish();
  };
  S.sky = (hour, weather = 'clear') => { g.daynight.setWeather(weather, true); g.daynight.setHour(hour); };
  // Every car on its own model. One drawn before its model came keeps its
  // stand-in body for good (vehiclemesh.js fallbackShown): that lock is lifted.
  S.models = async () => {
    for (let i = 0; i < 600 && g.debug.modelsPending() > 0; i++) await new Promise((r) => setTimeout(r, 100));
    for (const v of g.vehicles) {
      const ud = v.mesh && v.mesh.userData;
      if (ud && ud.fallbackShown) { ud.fallbackShown = false; v.meshDirty = true; }
    }
  };
  S.put = (v, x, z, heading, speed = 0) => {
    v.x = v.px = x; v.z = v.pz = z; v.heading = v.pheading = heading;
    v.vx = Math.cos(heading) * speed; v.vz = Math.sin(heading) * speed; v.speed = speed;
    v.yawRate = 0; v.asleep = false; v.meshDirty = true;
    g.snapCam();
  };
  S.leave = () => { const v = g.player.vehicle; if (v) { v.vx = v.vz = v.speed = 0; g.exitVehicle(); } };
  S.walkTo = (x, z, heading = 0) => {
    S.leave();
    const w = g.player.walker;
    w.x = w.px = x; w.z = w.pz = z; w.heading = w.pheading = heading; w.vx = w.vz = 0;
    g.player.x = x; g.player.z = z;
    g.snapCam();
  };
  // Into a craft that waits in South Beach (its own dock or helipad), nearest to (x, z).
  S.board = (id, x, z) => {
    S.walkTo(x, z);
    S.tick(30);
    const v = g.vehicles.filter((o) => !o.removed && o.spec.id === id).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
    if (!v || Math.hypot(v.x - x, v.z - z) > 60) throw new Error(`no ${id} waits near ${x}, ${z}`);
    g.enterVehicle(v);
    return v;
  };
  // A car that stands parked around the beach (systems/parked.js), with the player at the wheel. The start car goes out of the way.
  S.drive = async (id, x, z, heading, speed) => {
    const old = g.player.vehicle;
    S.leave();
    if (old) S.put(old, x + 300, z, heading);
    const v = g.debug.spawnCar(id, x, z, heading);
    g.enterVehicle(v);
    S.put(v, x, z, heading, speed);
    S.tick(2);
    await S.models();
    return v;
  };
  // Steering along a street: offset m right of its middle, dir +1 south or -1 north, about mph.
  S.follow = (street, offset, dir, mph) => {
    const v = g.player.vehicle, c = g.city, ahead = 8 + v.speed * 0.5;
    const lx = v.x + Math.cos(v.heading) * ahead, lz = v.z + Math.sin(v.heading) * ahead;
    let best = null, bd = Infinity, bx = 0, bz = 0;
    for (const e of c.edges) {
      if (e.name !== street) continue;
      const a = c.nodes[e.a], t = Math.max(0, Math.min(e.length, (lx - a.x) * e.ux + (lz - a.z) * e.uz));
      const px = a.x + e.ux * t, pz = a.z + e.uz * t, d = Math.hypot(px - lx, pz - lz);
      if (d < bd) { bd = d; best = e; bx = px; bz = pz; }
    }
    if (!best) throw new Error('no street ' + street);
    const k = best.uz * dir < 0 ? -1 : 1, ux = best.ux * k, uz = best.uz * k;
    const tx = bx - uz * offset, tz = bz + ux * offset;
    let d = Math.atan2(tz - v.z, tx - v.x) - v.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const want = mph * 0.44704;
    S.src.steer = Math.max(-1, Math.min(1, d * 2));
    S.src.throttle = v.speed < want ? 1 : 0;
    S.src.brake = v.speed > want * 1.2 ? 1 : 0;
    return { x: tx, z: tz, heading: Math.atan2(uz, ux) };
  };
  // Where a vehicle is from the player's: m ahead and m to the right.
  S.rel = (o) => {
    const v = g.player.vehicle, dx = o.x - v.x, dz = o.z - v.z, c = Math.cos(v.heading), s = Math.sin(v.heading);
    return { ahead: dx * c + dz * s, right: dz * c - dx * s };
  };
}

// Three stars on Washington Avenue at dusk: police cars across the road ahead.
async function policeChase() {
  const g = window.__rw, S = window.__store, street = 'Washington Avenue', heat = g.police.heat;
  S.sky(19.4);
  const v = await S.drive('vesper', 4824, -1000, Math.PI / 2, 0);
  const at = S.follow(street, 2, 1, 30);
  S.put(v, at.x, at.z, at.heading, 14);
  // The level is held (what a longer rampage would have earned); units, roadblock and lights are the game's.
  const hold = () => { heat.level = 3; heat.grace = 5; heat.unseen = 0; heat.cooldown = 0; };
  const ok = S.tick(60 * 45, () => {
    hold();
    S.follow(street, 2, 1, 32);
    const block = g.police.cars.map((c) => ({ role: c.role, ...S.rel(c.craft || c.vehicle || c) })).filter((c) => c.role === 'block' && c.ahead > 4 && c.ahead < 15);
    return block.length >= 2;
  });
  if (!ok) throw new Error('no roadblock came up');
}

// The Lummus Park helicopter along the beach, late afternoon.
async function helicopter() {
  const S = window.__store;
  S.sky(17.3);
  const v = S.board('heli', 5096, -121);
  S.put(v, 5010, 260, -1.5, 20);
  v.y = v.py = 48; v.onGround = false; v.engineOn = true; v.rotorSpeed = 1;
  S.src.throttle = 0.3;
  S.tick(110);
  if (v.onGround || v.wrecked) throw new Error('the helicopter is not flying');
}

// Over the Ocean Drive kicker, the view turned to the side, the beach behind.
async function stuntJump() {
  const g = window.__rw, S = window.__store;
  const r = g.city.rampSpots.find((s) => s.id === 'stunt_miami_jump_2');
  if (!r) throw new Error('the Ocean Drive ramp is gone');
  S.sky(16.6);
  const v = await S.drive('solstice', r.x - r.ax * 70, r.z - r.az * 70, r.heading, 0);
  S.put(v, r.x - r.ax * 70, r.z - r.az * 70, r.heading, 14);
  S.src.throttle = 1;
  let air = 0;
  const ok = S.tick(400, () => {
    if (v.air && v.air.on) air++;
    const turning = air > 0 || Math.hypot(v.x - r.x, v.z - r.z) < 26;
    g.input.lookX = turning ? -3 : 0; // the finger drags the view, px a frame
    g.input.lookY = turning ? -2 : 0;
    return air >= 40;
  });
  g.input.lookX = g.input.lookY = 0;
  if (!ok) throw new Error('the car never left the ramp');
}

// The first minute of the game: the starter car on Ocean Drive, late sun.
async function oceanDrive() {
  const g = window.__rw, S = window.__store, v = g.player.vehicle, sp = g.city.spawn;
  if (v.spec.id !== 'baywood-grand') throw new Error('the starter car is ' + v.spec.id);
  S.sky(16.9);
  S.put(v, sp.x, sp.z, sp.heading, 0);
  await S.models();
  S.tick(20);
  S.src.throttle = 1;
  S.tick(150);
}

// The Lummus Landing speedboat off the beach.
async function speedboat() {
  const g = window.__rw, S = window.__store;
  S.sky(15);
  const v = S.board('speedboat', 5216, 18);
  S.put(v, 5330, 260, -1.95, 12);
  S.src.throttle = 1;
  S.tick(150);
  S.src.steer = -0.45;
  S.tick(45);
  if (g.city.shoreDist(v.x, v.z) > -5) throw new Error('the boat ran ashore');
}

// A car up close in the Coral Motors showroom.
async function coralMotors() {
  const g = window.__rw, S = window.__store;
  S.leave();
  if (!g.interiors.enter('showroom')) throw new Error('Coral Motors did not open');
  g.progress.wallet.grant = 60000;
  S.tick(30);
  g.interiors.openPanel();
  g.interiors.pick('crossover');
  await S.models();
  g.interiors.back();
  g.interiors.pick('crossover');
  g.interiors.pickPaint(5);
  for (let i = 0; i < 40; i++) S.frame();
}

// The Tuning screen on the starter car, a wing tried on, by the Ocean Drive shops.
async function tuning() {
  const g = window.__rw, S = window.__store;
  S.sky(15);
  S.put(g.player.vehicle, 4963, -143, g.city.spawn.heading, 0);
  await S.models();
  S.tick(30);
  g.tuning.open('garage');
  g.tuning.pick('spoiler');
  g.tuning.setDraft(3);
  S.tick(60);
  // The view opens on whichever side is clear of traffic: the finger brings it to the shop side, a little back.
  const cam = g.tuning.camera, before = cam.yaw;
  g.tuning.turnView(1, 0);
  g.tuning.turnView((-0.435 - cam.yaw) / (cam.yaw - before), 0);
  g.tuning.zoomView(cam.toDist / 12);
  S.tick(90);
  if (!g.tuning.isOpen) throw new Error('Tuning did not open');
  if (Math.abs(cam.yaw + 0.435) > 0.05 || cam.reach < 10) throw new Error('the car is not in view: ' + JSON.stringify(cam));
}

// On foot on the sand by Lummus Park.
async function beachOnFoot() {
  const S = window.__store;
  S.sky(16);
  S.walkTo(5120, 60, -1.3);
  S.tick(60);
  S.src.moveY = 1;
  S.tick(90);
}
