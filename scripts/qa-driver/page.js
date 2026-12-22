// Autonomous gameplay QA (Agent 7): the in-page half. Injected into the
// running game (window.__rw) by scripts/qa-driver/run.mjs; defines
// window.__qa. Everything here reads game state or drives the game through
// its own input: a steering source added to game.input (the same channel
// the keyboard and touch controls feed), ENTER through game.input.press,
// and the game's own systems for the things a HUD button would call. Dev
// travel (game.teleportPlayer, the full map's hidden TELEPORT) only brings
// the player near a place; the last stretch is always driven or walked.
(() => {
  const g = window.__rw;
  const uids = new WeakMap();
  let nextUid = 1;
  const uid = (v) => { if (!uids.has(v)) uids.set(v, nextUid++); return uids.get(v); };
  const harness = [];
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false, moveX: 0, moveY: 0, sprint: false, pitch: 0, boost: false });
  const idle = () => { src.steer = src.throttle = src.brake = src.moveX = src.moveY = 0; src.handbrake = src.boost = src.sprint = false; };
  let drawEvery = 10, k = 0, steps = 0;

  // ---- Owner playtest P0 detectors (2026-12-16): driving through buildings, fire and sparks ----
  // Buildings are axis-aligned boxes (world/miami.js addBuilding); a 40 m grid of them for the per-step test.
  const GRID = 40, bgrid = new Map();
  for (const b of g.city.buildings || []) {
    if (!(b.h > 2.5) || b.x1 - b.x0 < 2 || b.z1 - b.z0 < 2) continue;
    for (let cx = Math.floor(b.x0 / GRID); cx <= Math.floor(b.x1 / GRID); cx++) {
      for (let cz = Math.floor(b.z0 / GRID); cz <= Math.floor(b.z1 / GRID); cz++) {
        const key = cx + ',' + cz;
        let l = bgrid.get(key);
        if (!l) bgrid.set(key, (l = []));
        l.push(b);
      }
    }
  }
  function buildingAt(x, z, inset = 0.6) {
    const l = bgrid.get(Math.floor(x / GRID) + ',' + Math.floor(z / GRID));
    if (!l) return null;
    for (const b of l) if (x > b.x0 + inset && x < b.x1 - inset && z > b.z0 + inset && z < b.z1 - inset) return b;
    return null;
  }
  // Events: the player's craft hit something (the effects throw sparks over 2.5).
  const fx = { impacts: 0, hardImpacts: 0, openImpacts: 0, scrapeSteps: 0, openScrapeSteps: 0, fireSteps: 0, landings: 0, flatLandings: 0, inside: [], seen: 0, last: null };
  const solidNear = (v) => {
    const r = ((v.spec && v.spec.length) || 4.5) * 0.5 + 1.2;
    const h = g.collision.resolveCircle(v.x, v.z, r, 0.2);
    if (h.hit) return true;
    for (const o of g.vehicles) if (o !== v && !o.removed && Math.hypot(o.x - v.x, o.z - v.z) < r + 2.5) return true;
    return false;
  };
  if (g.events && g.events.on) {
    g.events.on('shot', () => { fx.shots = (fx.shots || 0) + 1; });
    g.events.on('vehicleImpact', (v, strength) => {
      if (v !== g.player.vehicle) return;
      fx.impacts++;
      if (strength > 2.5) {
        fx.hardImpacts++;
        if (!solidNear(v)) { fx.openImpacts++; fx.last = { what: 'impact with nothing near', strength: +strength.toFixed(1), x: Math.round(v.x), z: Math.round(v.z), spec: v.spec.id, t: +g.time.toFixed(1) }; }
      }
    });
  }
  let wasAir = false;
  // The last 6 s of the player's car (driven or just left), sampled every 3
  // steps, and the toasts shown meanwhile: attached to a building-entered find.
  const TRACE_N = 120, trace = [], toasts = [];
  let trk = null;
  if (g.hud && g.hud.toast) {
    const orig = g.hud.toast;
    g.hud.toast = function (text, ...rest) { toasts.push({ t: +g.time.toFixed(2), text: String(text).slice(0, 60) }); if (toasts.length > 12) toasts.shift(); return orig.call(this, text, ...rest); };
  }
  function sample() {
    if (g.player.vehicle) trk = g.player.vehicle;
    const v = trk;
    if (!v || v.removed) return;
    const r = (n, d = 100) => (Number.isFinite(n) ? Math.round(n * d) / d : n);
    trace.push({ t: r(g.time), mode: g.player.mode, driven: v === g.player.vehicle, x: r(v.x), z: r(v.z), speed: r(v.speed, 10), heading: r(v.heading), asleep: !!v.asleep, stuckT: r(v.stuckT || 0) });
    if (trace.length > TRACE_N) trace.shift();
  }
  function monitor() {
    sample();
    const v = g.player.vehicle;
    if (!v || v.kind !== 'car' || v.removed) { wasAir = false; return; }
    fx.seen++;
    const now = g.time, spd = Math.abs(v.speed || 0);
    // The effects' scrape sparks (render/effects.js carMoments): over 4 m/s with a fresh touch or rub.
    if (spd > 4 && !v.wrecked && (now - v.touchT < 0.1 || now - v.rubT < 0.1)) {
      fx.scrapeSteps++;
      if (!solidNear(v)) { fx.openScrapeSteps++; fx.last = { what: 'scrape sparks with nothing near', x: Math.round(v.x), z: Math.round(v.z), spec: v.spec.id, speed: +spd.toFixed(1), t: +now.toFixed(1) }; }
    }
    if ((v.onFire || (v.burning !== undefined && v.burning)) && !v.wrecked) { fx.fireSteps++; fx.last = { what: 'on fire', health: +(v.health / v.spec.health).toFixed(2), x: Math.round(v.x), z: Math.round(v.z), spec: v.spec.id, t: +now.toFixed(1) }; }
    const air = !!(v.air && v.air.on);
    if (wasAir && !air) { fx.landings++; if (!v.stuntRamp && !(v.rampH > 0)) fx.flatLandings++; }
    wasAir = air;
    const b = buildingAt(v.x, v.z);
    if (b && fx.inside.length < 20) {
      const solid = g.collision.resolveCircle(v.x, v.z, 0.3, 0.2).hit;
      fx.inside.push({ x: Math.round(v.x), z: Math.round(v.z), spec: v.spec.id, speed: +spd.toFixed(1), box: [b.x0, b.z0, b.x1, b.z1].map(Math.round), h: Math.round(b.h), kind: b.kind, osm: b.osm || '', collision: solid ? 'present (tunneled through)' : 'missing here', t: +now.toFixed(1),
        trace: fx.inside.length < 3 ? trace.slice() : undefined, toasts: fx.inside.length < 3 ? toasts.filter((x) => x.t > now - 3) : undefined });
    }
  }

  function step(n) {
    for (let i = 0; i < n; i++) {
      try { g.step(1 / 60); } catch (e) { g.errors.report('qa.step', e); }
      steps++;
      if (steps % 3 === 0) { try { monitor(); } catch (e) { harness.push('monitor: ' + e.message); } }
      if (++k % drawEvery === 0) { try { g.draw(1, drawEvery / 60); } catch (e) { g.errors.report('qa.draw', e); } }
    }
  }
  const draw = () => { try { g.draw(1, 1 / 60); } catch (e) { g.errors.report('qa.draw', e); } };

  function ground(x, z) {
    const c = g.city;
    try { return c.groundAt ? c.groundAt(x, z) : 0; } catch { return 0; }
  }
  function snap() {
    const p = g.player, v = p.vehicle, pr = g.progress || {};
    const w = pr.wallet || {};
    const info = g.renderer && g.renderer.info ? g.renderer.info.memory : {};
    let meshDx = null;
    if (v && v.mesh && v.mesh.position) meshDx = Math.hypot(v.mesh.position.x - v.x, v.mesh.position.z - v.z);
    // The mesh follows the craft at draw time, and steps here are drawn only every few: after a respawn, a reload or a
    // new car the last drawn place can be far away. Draw once and measure again, so only a mismatch a player would see is reported.
    if (meshDx > 4) { draw(); meshDx = Math.hypot(v.mesh.position.x - v.x, v.mesh.position.z - v.z); }
    const ex = g.explore && g.explore.state;
    const gar = (ex && ex.garages && ex.garages.cars) || [];
    return {
      t: g.time, steps, paused: !!g.paused, mode: p.mode, px: p.x, pz: p.z,
      veh: v ? {
        uid: uid(v), spec: v.spec && v.spec.id, kind: v.kind, color: v.color, x: v.x, z: v.z, y: v.y || 0, speed: v.speed,
        removed: !!v.removed, mesh: !!v.mesh, meshDx, wrecked: !!v.wrecked, ground: v.kind === 'car' ? ground(v.x, v.z) : null,
      } : null,
      errCount: g.errors.count, errLast: g.errors.list.slice(-3).map((e) => `${e.where}: ${e.message}`),
      balance: g.wallet ? g.wallet.balance : undefined,
      scoreTotal: pr.score ? pr.score.total : undefined, spent: w.spent, owned: (w.owned || []).slice(),
      fuel: pr.fuel ? pr.fuel.level : undefined,
      secrets: pr.secrets && pr.secrets.found ? pr.secrets.found.slice() : [],
      garageKeys: gar.map((e) => e.spec + '/' + e.color),
      explore: ex ? { garages: (ex.garages && ex.garages.found || []).length, adv: (ex.adventures && ex.adventures.done || []).length } : null,
      vehicles: g.vehicles.length, geometries: info.geometries, textures: info.textures,
      dom: document.getElementsByTagName('*').length, heap: performance.memory ? performance.memory.usedJSHeapSize : null,
      inside: g.interiors ? g.interiors.inside : '', panel: g.interiors ? !!g.interiors.panelOpen : false,
      job: g.jobs && g.jobs.active ? g.jobs.active.id + ':' + g.jobs.active.phase : '',
      map: g.city && g.city.mapId, harness: harness.length,
      fx: { shots: fx.shots || 0, impacts: fx.impacts, hardImpacts: fx.hardImpacts, openImpacts: fx.openImpacts, scrapeSteps: fx.scrapeSteps, openScrapeSteps: fx.openScrapeSteps, fireSteps: fx.fireSteps, landings: fx.landings, flatLandings: fx.flatLandings, inside: fx.inside.length, samples: fx.seen, last: fx.last },
      insideLast: fx.inside.length ? fx.inside[fx.inside.length - 1] : null,
      insideFirst: fx.inside.length ? fx.inside[0] : null, // carries the 6 s trace and toasts
    };
  }

  // Steer toward (tx, tz): a car by its heading, a walker relative to the camera.
  function aim(tx, tz, speedWant) {
    const p = g.player, v = p.vehicle;
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz) || 1;
    if (v) {
      let a = Math.atan2(dz, dx) - v.heading;
      while (a > Math.PI) a -= 2 * Math.PI;
      while (a < -Math.PI) a += 2 * Math.PI;
      src.steer = Math.max(-1, Math.min(1, a * 1.6));
      const want = Math.min(speedWant, 4 + d * 0.35);
      src.throttle = v.speed < want ? 1 : 0;
      src.brake = v.speed > want + 3 ? 1 : 0;
    } else {
      const c = Math.cos(g.camHeading), s = Math.sin(g.camHeading), ux = dx / d, uz = dz / d;
      src.moveY = ux * c + uz * s;
      src.moveX = -ux * s + uz * c;
      src.sprint = d > 12;
    }
    return d;
  }

  // In a car, the game's own GPS: the destination set as a map tap would
  // (game.map.setWaypoint), then the drawn route followed a little ahead.
  const look = { x: 0, z: 0 };
  function routePoint(tx, tz) {
    const p = g.player, o = g.objective, r = o && o.route;
    look.x = tx; look.z = tz;
    if (!p.vehicle || !r || !r.ok || r.n < 2 || !o.routing) return look;
    let bi = 0, bd = 1e18;
    for (let i = 0; i < r.n; i++) { const d = (r.x[i] - p.x) ** 2 + (r.z[i] - p.z) ** 2; if (d < bd) { bd = d; bi = i; } }
    const ahead = 10 + Math.min(20, Math.abs(p.vehicle.speed));
    let j = bi;
    while (j + 1 < r.n && Math.hypot(r.x[j] - p.x, r.z[j] - p.z) < ahead) j++;
    look.x = r.x[j]; look.z = r.z[j];
    return look;
  }
  function setDest(tx, tz) {
    if (g.map && g.map.setWaypoint) { try { g.map.setWaypoint({ x: tx, z: tz, label: 'QA' }); } catch (e) { harness.push('setWaypoint: ' + e.message); } }
  }
  function clearDest() { if (g.map && g.map.clearWaypoint) g.map.clearWaypoint(); }

  // Drive or walk to (tx, tz) within r, for at most secs. A stall backs off
  // and turns (as a player would), then tries again. Returns what happened.
  function goTo(tx, tz, r = 8, secs = 40, speed = 18, done = null) {
    let back = 0, last = { x: g.player.x, z: g.player.z, t: g.time }, stalls = 0;
    const end = g.time + secs;
    const gps = !!g.player.vehicle && Math.hypot(tx - g.player.x, tz - g.player.z) > 30;
    if (gps) setDest(tx, tz);
    while (g.time < end) {
      if (g.paused) { idle(); return { ok: false, why: 'paused', d: Math.hypot(tx - g.player.x, tz - g.player.z) }; }
      const p = g.player;
      let d;
      if (back > 0) {
        back -= 1 / 60;
        idle();
        if (p.vehicle) { src.brake = 1; src.steer = stalls % 2 ? 1 : -1; } else { src.moveX = stalls % 2 ? 1 : -1; }
        d = Math.hypot(tx - p.x, tz - p.z);
      } else {
        const q = gps ? routePoint(tx, tz) : look;
        if (!gps) { look.x = tx; look.z = tz; }
        aim(q.x, q.z, speed);
        d = Math.hypot(tx - p.x, tz - p.z);
      }
      if (d <= r || (done && done())) { idle(); if (gps) clearDest(); step(20); return { ok: true, d, t: g.time }; }
      step(1);
      if (g.time - last.t > 4) {
        if (back <= 0 && Math.hypot(p.x - last.x, p.z - last.z) < 1.5) { stalls++; back = 1.5; }
        last = { x: p.x, z: p.z, t: g.time };
      }
    }
    idle();
    if (gps) clearDest();
    return { ok: false, why: 'timeout', d: Math.hypot(tx - g.player.x, tz - g.player.z), stalls };
  }

  // Through intermediate points (each within 5 m), then the target.
  function goVia(via, tx, tz, r, secs, speed) {
    const end = g.time + secs;
    for (const [x, z] of via || []) {
      const res = goTo(x, z, 5, Math.max(1, end - g.time), speed);
      if (!res.ok) return { ...res, d: Math.hypot(tx - g.player.x, tz - g.player.z), via: true };
    }
    return goTo(tx, tz, r, Math.max(1, end - g.time), Math.min(speed, 6));
  }

  // Dev travel near (x, z): onto a road lane about `off` m away (the side
  // picked by the seeded bearing), facing along it; the rest by input.
  function near(x, z, off, bearing, at = null) {
    if (at) return place(at.x, at.z, at.h);
    const c = g.city, N = c.nodes;
    let best = null, bs = 1e18;
    const bx = Math.cos(bearing), bz = Math.sin(bearing);
    for (const e of c.edges) {
      if (e.ped || e.bridge || e.causeway || e.length < 30) continue;
      const a = N[e.a], b = N[e.b];
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      const d = Math.hypot(mx - x, mz - z);
      if (d < off * 0.5 || d > off * 1.6) continue;
      const sc = Math.abs(d - off) - ((mx - x) * bx + (mz - z) * bz) / d * 40;
      if (sc < bs) { bs = sc; best = { x: mx, z: mz, h: Math.atan2(b.z - a.z, b.x - a.x) }; }
    }
    const t = best || { x: x + bx * off, z: z + bz * off, h: bearing + Math.PI };
    return place(t.x, t.z, t.h);
  }
  function place(x, z, h) {
    const v = g.player.vehicle;
    if (v) v.heading = v.pheading = h;
    else if (g.player.walker) g.player.walker.heading = h;
    const why = g.teleportPlayer(x, z);
    step(60);
    return why;
  }

  // On foot to a car's driver side (the game's ENTER reach is 3.2 m), then
  // ENTER. Returns { near: the game offered this car, entered }.
  function walkInto(v) {
    const p = g.player;
    if (!v || p.vehicle) return { near: false, entered: false };
    const sx = -Math.sin(v.heading), sz = Math.cos(v.heading);
    const side = Math.hypot(v.x + sx * 2.4 - p.x, v.z + sz * 2.4 - p.z) < Math.hypot(v.x - sx * 2.4 - p.x, v.z - sz * 2.4 - p.z) ? 1 : -1;
    goTo(v.x + sx * 2.4 * side, v.z + sz * 2.4 * side, 0.8, 8, 0);
    step(5);
    const near = p.near === v;
    pressEnter();
    step(60);
    return { near, entered: p.vehicle === v };
  }
  const byUid = (id) => g.vehicles.find((v) => uids.get(v) === id) || null;

  function ensureCar(spec) {
    const p = g.player;
    if (p.vehicle && p.vehicle.kind === 'car' && !p.vehicle.wrecked) return p.vehicle;
    // In a shop room, or at a door that takes ENTER before a car: out with RESPAWN first.
    if ((g.interiors && (g.interiors.inside || g.interiors.prompt)) || (g.hiddenSpots && g.hiddenSpots.prompt)) {
      g.input.press('respawn'); step(2); g.input.release('respawn'); step(30);
      if (g.interiors && g.interiors.prompt) { const w = p.walker; if (w) { w.x += 6; w.z += 6; } step(10); }
    }
    // On foot: a car is put beside the player and entered with ENTER (the normal path).
    if (p.vehicle) { pressEnter(); step(30); }
    // debug.spawnCar places exactly where told: pick a clear spot (ahead, behind, either side) so the lab
    // never puts a car inside a building slot itself (Agent 6, run 50085863321), else a rescue spot.
    const h0 = p.heading || 0;
    let sx = NaN, sz = NaN;
    for (const a of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
      const x = p.x + Math.cos(h0 + a) * 5, z = p.z + Math.sin(h0 + a) * 5;
      if (!buildingAt(x, z, 0) && !g.collision.resolveCircle(x, z, 1.2, 0).hit) { sx = x; sz = z; break; }
    }
    if (!Number.isFinite(sx)) {
      const out = { x: p.x, z: p.z };
      if (g.findRescueSpot) g.findRescueSpot(p.x, p.z, out);
      sx = out.x; sz = out.z;
      harness.push('no clear spot beside the player for a car; used a rescue spot');
    }
    const v = g.debug.spawnCar(spec || 'sedan', sx, sz, h0);
    v.home = null;
    step(5);
    walkInto(v);
    if (!p.vehicle) g.enterVehicle(v), harness.push('could not walk into the car put beside the player; entered directly');
    return p.vehicle;
  }
  function onFoot() {
    const p = g.player;
    for (let i = 0; i < 3 && p.vehicle; i++) {
      src.brake = 1; src.throttle = 0; step(90); idle();
      pressEnter(); step(40);
    }
    return !p.vehicle;
  }
  // Brake to a stop (offers like GARAGE need under 3 m/s).
  function stop(secs = 4) {
    const v = g.player.vehicle;
    for (let i = 0; v && i < secs * 60 && Math.abs(v.speed) > 0.3; i++) { idle(); src.brake = v.speed > 0 ? 1 : 0; src.throttle = v.speed < 0 ? 1 : 0; step(1); }
    idle();
    step(15);
    return v ? Math.abs(v.speed) : 0;
  }
  function pressEnter() { g.input.press('enter'); step(1); g.input.release('enter'); }

  const targets = {
    secret: () => (g.secrets ? g.secrets.spots.map((s) => ({ id: s.id, x: s.x, z: s.z, kind: s.kind })) : []),
    // A garage is driven into from the front: a point out on its approach, the forecourt, the door.
    garage: () => (g.garages ? g.garages.list.map((q, i) => ({ id: q.id, i, x: q.door.x, z: q.door.z, open: !g.explore || !g.explore.garageOpen || g.explore.garageOpen(q.id),
      start: { x: q.door.x + Math.cos(q.heading) * 26, z: q.door.z + Math.sin(q.heading) * 26, h: q.heading + Math.PI },
      via: [[q.bay.x + Math.cos(q.heading) * 6, q.bay.z + Math.sin(q.heading) * 6], [q.bay.x, q.bay.z]] })) : []),
    adventure: () => (g.adventures ? g.adventures.list.map((a) => ({ id: a.id, x: a.giver.x, z: a.giver.z, type: a.giver.type })) : []),
    shop: () => (g.interiors ? g.interiors.places.map((pl) => ({ id: pl.id, x: pl.door.x, z: pl.door.z })) : []),
    job: () => (g.jobs ? g.jobs.defs.map((d) => ({ id: d.id, x: d.start.x, z: d.start.z, type: d.type })) : []),
    hidden: () => (g.hiddenSpots && g.hiddenSpots.spots ? g.hiddenSpots.spots.map((s) => ({ id: s.id || s.def && s.def.id, x: s.x ?? s.door?.x, z: s.z ?? s.door?.z })) : []),
  };

  window.__qa = {
    init(opts = {}) {
      drawEvery = opts.drawEvery || 10;
      g.loop.stop();
      if (g.graphics && 'adaptive' in g.graphics) g.graphics.adaptive = false;
      return snap();
    },
    snap, step: (n) => { step(n); return snap(); }, draw: () => { draw(); return snap(); },
    harness: () => harness.splice(0),
    // Hold FIRE (the input the keyboard G and the drive-by button press) for `secs`: shots heard.
    fireTest(secs = 1) {
      const before = fx.shots || 0;
      g.input.press('fire');
      step(Math.round(secs * 60));
      g.input.release('fire');
      step(10);
      const v = g.player.vehicle;
      return { shots: (fx.shots || 0) - before, mode: g.player.mode, spec: v && v.spec.id };
    },
    // Vehicle visual regression (owner playtest: peeling or see-through bodies,
    // headlights floating ahead of the car, glass roofs): the player's car mesh
    // as drawn now, in the car's own frame (x along the length, y up, z across).
    // Every visible part must sit inside the spec box plus `margin`; parts that
    // are not glass or additive light must be opaque; the wheels must touch the
    // ground under the body. Returns the issues found and a summary.
    vehicleAudit(margin = 0.45) {
      const v = g.player.vehicle;
      const grp = v && v.mesh;
      if (!grp || !grp.userData || !grp.userData.box) return { skipped: 'no car mesh' };
      const ud = grp.userData;
      grp.updateMatrixWorld(true);
      const inv = grp.matrixWorld.clone().invert();
      const L2 = ud.box.x, W2 = ud.box.y, H = ud.box.z;
      const glass = new Set([ud.glass, ...(ud.glassLevels || [])].filter(Boolean));
      const skip = new Set([ud.glowMesh, ud.kitMesh].filter(Boolean));
      const issues = [], parts = [];
      const glassMeshes = [];
      let bodyTop = -1e9, glassTop = -1e9, wheelMin = 1e9, opaqueParts = 0;
      const shown = (o) => { for (let p = o; p && p !== grp.parent; p = p.parent) if (!p.visible) return false; return true; };
      grp.traverse((o) => {
        if (!o.isMesh || !o.geometry || skip.has(o) || !shown(o)) return;
        const isGlass = glass.has(o);
        // From the vertices themselves: a geometry's stored bounding box can be
        // set wide on purpose (culling) and says nothing about where parts are drawn.
        const pos = o.geometry.attributes.position;
        if (!pos || !pos.count) return;
        const base = inv.clone().multiply(o.matrixWorld), m4 = base.clone(), im = base.clone(), pt = grp.position.clone();
        const bb = { min: pt.clone().set(1e9, 1e9, 1e9), max: pt.clone().set(-1e9, -1e9, -1e9) };
        const morph = o.geometry.morphAttributes && o.geometry.morphAttributes.position, infl = o.morphTargetInfluences || [], rel = !!o.geometry.morphTargetsRelative;
        const n = o.isInstancedMesh ? o.count : 1, stride = Math.max(1, Math.floor(pos.count / 4000));
        for (let k = 0; k < n; k++) {
          if (o.isInstancedMesh) { o.getMatrixAt(k, im); m4.copy(base).multiply(im); }
          for (let q = 0; q < pos.count; q += stride) {
            pt.fromBufferAttribute(pos, q);
            // Morph targets as the GPU applies them (the crumpled lamps follow the crushed nose this way).
            if (morph) {
              for (let t = 0; t < morph.length; t++) {
                const w = infl[t] || 0;
                if (!w) continue;
                const a = morph[t];
                pt.x += w * (a.getX(q) - (rel ? 0 : pos.getX(q))); pt.y += w * (a.getY(q) - (rel ? 0 : pos.getY(q))); pt.z += w * (a.getZ(q) - (rel ? 0 : pos.getZ(q)));
              }
            }
            pt.applyMatrix4(m4); bb.min.min(pt); bb.max.max(pt);
          }
        }
        if (!Number.isFinite(bb.min.x) || bb.min.x > 1e8) return;
        const r = (n) => Math.round(n * 100) / 100;
        const name = o.name || (o === ud.lamps || (ud.lampLevels || []).includes(o) ? 'lamps' : o === ud.body || o === ud.bodyMid || o === ud.bodyLod ? 'body' : isGlass ? 'glass' : (ud.wheelLevels || []).includes(o) || (ud.wheels || []).includes(o) ? 'wheels' : o === ud.bar ? 'bar' : 'part') ;
        const out = Math.max(bb.max.x - L2, -L2 - bb.min.x, bb.max.z - W2, -W2 - bb.min.z, bb.max.y - H, -0.35 - bb.min.y);
        parts.push({ name, min: [r(bb.min.x), r(bb.min.y), r(bb.min.z)], max: [r(bb.max.x), r(bb.max.y), r(bb.max.z)], out: r(out) });
        if (out > margin) issues.push({ kind: 'detached', part: name, detail: `${name} reaches ${r(out)} m outside the ${r(L2 * 2)} x ${r(W2 * 2)} x ${r(H)} m car box (x ${r(bb.min.x)}..${r(bb.max.x)}, y ${r(bb.min.y)}..${r(bb.max.y)})` });
        if (name === 'wheels') wheelMin = Math.min(wheelMin, bb.min.y);
        if (isGlass) { glassTop = Math.max(glassTop, bb.max.y); if (!o.isInstancedMesh) glassMeshes.push([o, base]); }
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m || isGlass || m.blending === 2 /* additive light */) continue;
          if (name === 'body') bodyTop = Math.max(bodyTop, bb.max.y);
          opaqueParts++;
          const fading = ud.fx || (ud.fadeNow != null && ud.fadeNow < 1);
          if (!fading && (m.opacity < 0.95 || (m.transparent && m.opacity < 1)) && m.visible !== false) issues.push({ kind: 'see-through', part: name, detail: `${name} material ${m.name || m.type} is see-through (opacity ${r(m.opacity)}, transparent ${!!m.transparent})` });
          if (m.wireframe) issues.push({ kind: 'see-through', part: name, detail: `${name} drawn as wireframe` });
        }
      });
      if (wheelMin < 1e9 && (wheelMin > 0.2 || wheelMin < -0.35)) issues.push({ kind: 'wheels', part: 'wheels', detail: `wheel bottoms at ${Math.round(wheelMin * 100) / 100} m from the car's ground line` });
      // Glass that faces up within 0.15 m of the roof line is a window in the roof
      // (owner: "roofs look like transparent glass"); a sunroof is under 0.1 m2.
      let roofGlass = 0;
      for (const [o, m4] of glassMeshes) {
        const pos = o.geometry.attributes.position, idx = o.geometry.index, nt = (idx ? idx.count : pos.count) / 3;
        const A = grp.position.clone(), B = A.clone(), C = A.clone();
        for (let t = 0; t < nt; t++) {
          const i0 = idx ? idx.getX(3 * t) : 3 * t, i1 = idx ? idx.getX(3 * t + 1) : 3 * t + 1, i2 = idx ? idx.getX(3 * t + 2) : 3 * t + 2;
          A.fromBufferAttribute(pos, i0).applyMatrix4(m4); B.fromBufferAttribute(pos, i1).applyMatrix4(m4); C.fromBufferAttribute(pos, i2).applyMatrix4(m4);
          if (Math.min(A.y, B.y, C.y) < bodyTop - 0.15) continue;
          B.sub(A); C.sub(A); B.cross(C);
          const l = B.length();
          if (l > 0 && Math.abs(B.y) / l > 0.85) roofGlass += l / 2;
        }
      }
      roofGlass = Math.round(roofGlass * 100) / 100;
      const glassRoof = roofGlass > 0.1 || (glassTop > -1e9 && bodyTop > -1e9 && glassTop > bodyTop + 0.05);
      const lp = parts.find((x) => x.name === 'lamps');
      // The body shader pulls the nose back by crushF and the tail forward by crushR (vehiclemats.js):
      // the lamps must not stay out where the uncrushed nose was (owner: "headlights float ahead").
      if (lp && (ud.crushF > 0.15 || ud.crushR > 0.15)) {
        const ahead = Math.max(lp.max[0] - (L2 - (ud.crushF || 0)), (-L2 + (ud.crushR || 0)) - lp.min[0]);
        if (ahead > 0.2) issues.push({ kind: 'detached', part: 'lamps', detail: `lamps ${Math.round(ahead * 100) / 100} m beyond the crushed body (crush front ${Math.round(ud.crushF * 100) / 100} m, rear ${Math.round(ud.crushR * 100) / 100} m)` });
      }
      return { crush: [Math.round((ud.crushF || 0) * 100) / 100, Math.round((ud.crushR || 0) * 100) / 100], lampsX: lp ? [lp.min[0], lp.max[0]] : null, noseX: Math.round(L2 * 100) / 100,
        spec: v.spec.id, color: v.color, mesh: grp.uuid, level: ud.level ?? null, lodFar: !!ud.lodFar, fleet: !!ud.fleet, authored: !!ud.modelFamily, fallback: !!ud.fallbackShown,
        bodyTop: Math.round(bodyTop * 100) / 100, glassTop: Math.round(glassTop * 100) / 100, roofGlass, glassRoof, opaqueParts, issues, parts };
    },
    // The other cars within r m of the player's car: their drawn detail level
    // (0 full, 1 medium, 2 far) and whether a fade between levels is under way.
    nearLevels(r = 9) {
      const me = g.player.vehicle, out = [];
      if (!me) return out;
      for (const v of g.vehicles) {
        if (v === me || v.removed || v.kind !== 'car' || !v.mesh || !v.mesh.userData) continue;
        const d = Math.hypot(v.x - me.x, v.z - me.z);
        if (d > r) continue;
        const ud = v.mesh.userData;
        out.push({ spec: v.spec.id, d: Math.round(d * 10) / 10, fleet: !!ud.fleet, level: ud.fleet ? ud.level : (ud.lodFar ? 2 : 0), fading: !!ud.fx, visible: v.mesh.visible });
      }
      return out.sort((a, b) => a.d - b.d);
    },
    // A close top-down picture of the player's car (nose up), as a JPEG data
    // URL: rendered with a copy of the game camera, right after, so the
    // picture is read before the next frame clears it. Roof evidence.
    // The game's own camera this frame, as a JPEG (no page screenshot: faster and steady on SwiftShader CI).
    frameShot() {
      if (!g.renderer || !g.camera) return null;
      g.draw(1, 1 / 60);
      g.renderer.render(g.scene, g.camera);
      return g.renderer.domElement.toDataURL('image/jpeg', 0.88);
    },
    topView(height = 7, fov = 42) {
      const v = g.player.vehicle;
      if (!v || !g.renderer || !g.camera) return null;
      const cam = g.camera.clone();
      cam.fov = fov; cam.near = 0.5; cam.far = 60;
      cam.position.set(v.x, height + (v.y || 0), v.z);
      cam.up.set(Math.cos(v.heading), 0, Math.sin(v.heading));
      cam.lookAt(v.x, v.y || 0, v.z);
      cam.updateProjectionMatrix();
      g.renderer.render(g.scene, cam);
      return g.renderer.domElement.toDataURL('image/jpeg', 0.85);
    },
    // What the game reads from all inputs this step, and the player's craft (the touch lab).
    inputs() {
      const i = g.input, v = g.player.vehicle, r = (n) => Math.round(n * 100) / 100;
      return { thr: r(i.throttle), brake: r(i.brake), hb: !!i.handbrake, steer: r(i.steer), boost: !!i.boost, mode: g.player.mode, kind: v ? v.kind : null, spec: v ? v.spec.id : null,
        speed: v ? r(v.speed || 0) : 0, heading: v ? r(v.heading || 0) : 0, y: v ? r(v.y || 0) : 0, view: g.progress.settings.carView || null, shots: fx.shots || 0, paused: !!g.paused };
    },
    // Spawn a craft of `spec` beside the player and get in on foot (any kind the debug spawner makes).
    board(spec) {
      const p = g.player, v0 = p.vehicle;
      let v;
      if (spec === 'heli' || spec === 'plane' || spec === 'boat') {
        // Aircraft and boats wait at their pads and docks (safehouses, marinas): walk to the nearest.
        let bd = 1e9;
        for (const c of g.vehicles) {
          if (c.kind !== spec || c.removed || c.driver) continue;
          const d = Math.hypot(c.x - p.x, c.z - p.z);
          if (d < bd) { bd = d; v = c; }
        }
        if (!v) return { error: 'no ' + spec + ' on the map' };
        onFoot(); step(10);
        if (v0 && !v0.removed) g.removeVehicle(v0);
        g.teleportPlayer(v.x + Math.cos(v.heading + Math.PI / 2) * 4, v.z + Math.sin(v.heading + Math.PI / 2) * 4);
        step(30);
        // Dev travel lands on the nearest walkable spot: walk the rest.
        if (Math.hypot(v.x - p.x, v.z - p.z) > 3) goTo(v.x, v.z, 3, 80);
      } else {
        const h = v0 ? v0.heading : (p.heading || 0);
        const x = (v0 ? v0.x : p.x) + Math.cos(h + Math.PI / 2) * 6, z = (v0 ? v0.z : p.z) + Math.sin(h + Math.PI / 2) * 6;
        try { v = g.debug.spawnCar(spec, x, z, h); } catch (e) { return { error: String(e.message || e).slice(0, 80) }; }
        if (!v) return { error: 'no craft' };
        if (v.spec.id !== spec) return { error: `asked for ${spec}, got ${v.spec.id}` };
        onFoot(); step(20);
        // The craft left behind goes (else the walk may end in it again).
        if (v0 && v0 !== v && !v0.removed) g.removeVehicle(v0);
      }
      walkInto(v); step(30);
      const pl = g.player;
      return { spec: v.spec.id, kind: v.kind, entered: g.player.vehicle === v, mode: pl.mode, gap: Math.round(Math.hypot(v.x - pl.x, v.z - pl.z) * 10) / 10, craftY: Math.round((v.y || 0) * 10) / 10 };
    },
    // First-person hands on the wheel (owner: "hands look like boxes"): the
    // hands mesh and the wheel in the wheel mount's frame (rim in its xy
    // plane). Per hand: the closest approach to the rim's center line (a grip
    // touches the rim), the share of its vertices inside the rim tube
    // (clipping) and its triangles (a box is 12).
    handsAudit() {
      const hm = g.scene.getObjectByName('rw-hands-mesh');
      if (!hm) return { skipped: 'no cockpit hands in the scene' };
      let shownNow = true;
      for (let o = hm; o; o = o.parent) if (!o.visible) shownNow = false;
      const mount = hm.parent && hm.parent.parent;
      let wheel = null;
      if (mount) mount.traverse((o) => { if (!wheel && o.isMesh && o !== hm && o.parent !== hm.parent) wheel = o; });
      if (!wheel) return { skipped: 'no wheel mesh beside the hands' };
      mount.updateMatrixWorld(true);
      const inv = mount.matrixWorld.clone().invert();
      const pt = mount.position.clone();
      const toMount = (o) => inv.clone().multiply(o.matrixWorld);
      const wp = wheel.geometry.attributes.position, wm = toMount(wheel);
      const rad = [], zs = [];
      let rOut = 0;
      for (let i = 0; i < wp.count; i++) { pt.fromBufferAttribute(wp, i).applyMatrix4(wm); const r = Math.hypot(pt.x, pt.y); rad.push(r); zs.push(pt.z); rOut = Math.max(rOut, r); }
      let rimR = 0;
      for (let i = 0; i < rad.length; i++) if (rad[i] > rOut * 0.8) rimR = Math.max(rimR, Math.abs(zs[i]));
      const R = rOut - rimR;
      const hp = hm.geometry.attributes.position, hmM = toMount(hm), n = hp.count, idx = hm.geometry.index;
      const side = (from, to) => {
        let minD = 1e9, inside = 0, grip = 0;
        for (let i = from; i < to; i++) {
          pt.fromBufferAttribute(hp, i).applyMatrix4(hmM);
          const d = Math.hypot(Math.hypot(pt.x, pt.y) - R, pt.z);
          minD = Math.min(minD, d);
          if (d < rimR * 0.7) inside++;
          if (d < rimR * 2.5) grip++;
        }
        const r3 = (x) => Math.round(x * 1000) / 1000;
        return { minD: r3(minD), insidePct: Math.round((inside / (to - from)) * 1000) / 10, gripVerts: grip, verts: to - from };
      };
      const tris = idx ? idx.count / 3 : n / 3;
      return { shown: shownNow, R: Math.round(R * 1000) / 1000, rimR: Math.round(rimR * 1000) / 1000, left: side(0, n >> 1), right: side(n >> 1, n), trisPerHand: Math.round(tris / 2), steer: Math.round(g.input.steer * 100) / 100 };
    },
    // Graphics quality as the Settings row sets it (0.75 Low, 1 Normal, 1.25 High), then the draw cost of a frame.
    drawCost(q) {
      if (q != null) { g.progress.settings.quality = q; g.quality = q; if (g.resize) g.resize(); }
      for (let i = 0; i < 4; i++) draw();
      const gr = g.graphics || {}, info = g.renderer && g.renderer.info && g.renderer.info.render;
      return { quality: g.quality, tier: gr.tierNow ? gr.tierNow().name : null, calls: gr.calls || (info && info.calls), triangles: gr.triangles || (info && info.triangles) };
    },
    // Approval-gallery pictures of the player's car (graphics acceptance gate):
    // a copy of the game camera at fixed spots around the parked car (the
    // vehicle lab's presets), rendered and read back at once. 'sunset-*'
    // views draw at 19:12. Returns [{ name, url }] (JPEG data URLs).
    gallery(names = ['front3q', 'rear3q', 'side', 'front', 'rear', 'medium', 'sunset-front3q']) {
      const v = g.player.vehicle;
      if (!v || !g.renderer || !g.camera) return [];
      const f = [Math.cos(v.heading), Math.sin(v.heading)], sd = [-f[1], f[0]];
      const at = (a, b, y) => [v.x + f[0] * a + sd[0] * b, (v.y || 0) + y, v.z + f[1] * a + sd[1] * b];
      const P = {
        front3q: [at(4.6, 3.4, 1.5), at(0, 0, 0.7), 40], rear3q: [at(-4.6, 3.4, 1.6), at(0, 0, 0.7), 40],
        side: [at(0, 7.5, 1.2), at(0, 0, 0.7), 40], front: [at(7, 0, 1.2), at(0, 0, 0.7), 40], rear: [at(-7, 0, 1.3), at(0, 0, 0.7), 40],
        medium: [at(30, -1, 2.6), at(0, 0, 0.8), 16],
      };
      // The same light for both sides of a comparison: 13:00, sunset views 19:12 (lighting applies on a game draw).
      const setHour = (h) => { if (g.daynight && g.daynight.setHour) { g.daynight.setHour(h); draw(); draw(); } };
      setHour(13);
      const out = [];
      for (const name of names) {
        const sunset = name.startsWith('sunset-');
        const pr = P[sunset ? name.slice(7) : name];
        if (!pr) continue;
        if (sunset) setHour(19.2);
        const cam = g.camera.clone();
        cam.fov = pr[2]; cam.near = 0.1; cam.far = 2000;
        cam.position.set(pr[0][0], pr[0][1], pr[0][2]);
        cam.up.set(0, 1, 0);
        cam.lookAt(pr[1][0], pr[1][1], pr[1][2]);
        cam.updateProjectionMatrix();
        g.renderer.render(g.scene, cam);
        out.push({ name, url: g.renderer.domElement.toDataURL('image/jpeg', 0.88) });
        if (sunset) setHour(13);
      }
      return out;
    },
    // What the player's car costs to draw: visible triangles, meshes and materials of its mesh now.
    carCost() {
      const v = g.player.vehicle, grp = v && v.mesh;
      if (!grp) return null;
      let tris = 0, meshes = 0;
      const mats = new Set();
      grp.traverse((o) => {
        if (!o.isMesh || !o.geometry) return;
        for (let p = o; p && p !== grp.parent; p = p.parent) if (!p.visible) return;
        const n = o.geometry.index ? o.geometry.index.count / 3 : (o.geometry.attributes.position ? o.geometry.attributes.position.count / 3 : 0);
        tris += Math.round(n * (o.isInstancedMesh ? o.count : 1));
        meshes++;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m) mats.add(m.uuid);
      });
      return { spec: v.spec.id, length: v.spec.length, width: v.spec.width, height: v.spec.height, triangles: tris, meshes, materials: mats.size, authored: !!(grp.userData && grp.userData.modelFamily) };
    },
    // Cycle the camera view once (the game's own 'camera' input, the HUD camera button).
    cameraCycle() {
      g.input.press('camera'); step(2); g.input.release('camera'); step(30);
      return { view: g.progress.settings.carView || null, firstPerson: g.progress.settings.firstPerson === true };
    },
    // Hold an input pattern for a while: drive, brake, reverse.
    pedal(throttle, brake, steer, secs) {
      src.throttle = throttle; src.brake = brake; src.steer = steer;
      step(Math.round(secs * 60)); idle();
      const v = g.player.vehicle;
      return { speed: v ? Math.round(v.speed * 10) / 10 : null };
    },
    // Every building box: is there collision at its middle and a meter inside each face? (whole map, P0 audit)
    buildingAudit(limit = 1e9) {
      const out = { boxes: 0, missingCenter: 0, missingEdge: 0, worst: [] };
      for (const b of g.city.buildings || []) {
        if (!(b.h > 2.5) || b.x1 - b.x0 < 3 || b.z1 - b.z0 < 3) continue;
        if (out.boxes++ >= limit) break;
        const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
        const pts = [[cx, cz], [b.x0 + 1, cz], [b.x1 - 1, cz], [cx, b.z0 + 1], [cx, b.z1 - 1]];
        let miss = 0;
        for (const [x, z] of pts) if (!g.collision.resolveCircle(x, z, 0.3, 0.2).hit) miss++;
        if (miss === 5) out.missingCenter++;
        else if (miss > 0) out.missingEdge++;
        if (miss > 0 && out.worst.length < 25) out.worst.push({ box: [b.x0, b.z0, b.x1, b.z1].map(Math.round), h: Math.round(b.h), kind: b.kind, osm: b.osm || '', part: b.part, miss });
      }
      return out;
    },
    // The drawn street fronts (world/sbfronts.js, Ocean Drive): drive at front i's middle from the
    // curb at `speed` and report how far behind its face the car's middle got (P0, Agent 1 PR 135).
    fronts() { const L = (g.city.fronts && g.city.fronts.length ? g.city.fronts : g.fronts && g.fronts.list) || []; return L.length; },
    ramFront(i, speed, ang = 0) {
      const L = (g.city.fronts && g.city.fronts.length ? g.city.fronts : g.fronts && g.fronts.list) || [];
      const f = L[i];
      if (!f) return null;
      const v = ensureCar();
      const a = f.w / 2, hd = Math.atan2(-f.nz, -f.nx) + ang;
      const back = 14;
      const sx = f.ox + f.tx * a + f.nx * back - Math.cos(hd - Math.atan2(-f.nz, -f.nx)) * 0, sz = f.oz + f.tz * a + f.nz * back;
      v.heading = v.pheading = hd;
      const why = g.teleportPlayer(sx, sz);
      if (why) return { id: f.id, skipped: why };
      if (Math.hypot(v.x - sx, v.z - sz) > 3) return { id: f.id, skipped: 'travel moved the car ' + Math.round(Math.hypot(v.x - sx, v.z - sz)) + ' m' };
      v.heading = v.pheading = hd;
      v.vx = Math.cos(hd) * speed; v.vz = Math.sin(hd) * speed; v.speed = speed;
      idle(); src.throttle = 1;
      let worst = -Infinity;
      for (let k = 0; k < 120; k++) {
        step(1);
        const ta = (v.x - f.ox) * f.tx + (v.z - f.oz) * f.tz, n = (v.x - f.ox) * f.nx + (v.z - f.oz) * f.nz;
        if (ta > 0.5 && ta < f.w - 0.5) worst = Math.max(worst, -n);
      }
      idle(); step(20);
      return { id: f.id, speed, ang, behind: +worst.toFixed(2), through: worst > 0.6, at: [Math.round(f.ox), Math.round(f.oz)] };
    },
    // Drive the player's car straight at the middle of a building face (P0: through walls).
    ramBuilding(pick, speed) {
      const bs = (g.city.buildings || []).filter((b) => b.h > 4 && b.x1 - b.x0 > 8 && b.z1 - b.z0 > 8 && b.kind !== 'container');
      if (!bs.length) return null;
      const b = bs[pick % bs.length], face = Math.floor(pick / bs.length) % 4;
      const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
      const [fx0, fz0, nx, nz] = face === 0 ? [b.x0, cz, -1, 0] : face === 1 ? [b.x1, cz, 1, 0] : face === 2 ? [cx, b.z0, 0, -1] : [cx, b.z1, 0, 1];
      const sx = fx0 + nx * 45, sz = fz0 + nz * 45;
      if (buildingAt(sx, sz, 0) || g.collision.resolveCircle(sx, sz, 2.5, 0.2).hit) return { skipped: 'no clear run-up', box: [b.x0, b.z0, b.x1, b.z1].map(Math.round) };
      const v = ensureCar();
      v.heading = v.pheading = Math.atan2(-nz, -nx);
      const why = g.teleportPlayer(sx, sz);
      if (why) return { skipped: why };
      // Keep the clear run-up from teleport (it may move the car to a safe spot).
      v.heading = v.pheading = Math.atan2(cz - v.z, cx - v.x);
      v.vx = Math.cos(v.heading) * speed; v.vz = Math.sin(v.heading) * speed; v.speed = speed;
      const before = fx.inside.length;
      idle(); src.throttle = 1;
      let deepest = 0, crossed = null;
      const start = { x: Math.round(v.x), z: Math.round(v.z) };
      for (let i = 0; i < 300; i++) {
        step(1);
        const d = (v.x - fx0) * -nx + (v.z - fz0) * -nz; // meters past the face, into the building
        if (d > deepest) deepest = d;
        // Inside this box (0.6 m in) on any step: the car went into the building.
        if (!crossed && v.x > b.x0 + 0.6 && v.x < b.x1 - 0.6 && v.z > b.z0 + 0.6 && v.z < b.z1 - 0.6) {
          crossed = { x: Math.round(v.x), z: Math.round(v.z), speed: +Math.abs(v.speed).toFixed(1), step: i, collision: g.collision.resolveCircle(v.x, v.z, 0.3, 0.2).hit ? 'present (tunneled through)' : 'missing here', spec: v.spec.id };
        }
      }
      idle();
      step(30);
      return { box: [b.x0, b.z0, b.x1, b.z1].map(Math.round), face, speed, start, end: { x: Math.round(v.x), z: Math.round(v.z) }, deepest: +deepest.toFixed(2), entered: !!crossed || fx.inside.length > before, inside: crossed || fx.inside.slice(before, before + 1)[0] || null, osm: b.osm || '' };
    },
    targets: (kind) => targets[kind](),
    idle,
    pressEnter: () => { pressEnter(); return snap(); },
    hold(o) { idle(); Object.assign(src, o); },
    goTo, goVia, near, ensureCar, onFoot, stop,
    walkInto: (id) => walkInto(byUid(id)),
    // The first craft of a spec other than the current one, spawned beside the player.
    spawnBeside(spec) {
      const p = g.player;
      const h = p.vehicle ? p.vehicle.heading : (p.heading || 0);
      const x = p.x + Math.cos(h + Math.PI / 2) * 4, z = p.z + Math.sin(h + Math.PI / 2) * 4;
      const v = g.debug.spawnCar(spec, x, z, h);
      v.home = null;
      return { uid: uid(v), spec: v.spec.id, color: v.color };
    },
    specs() {
      const s = new Set();
      for (const v of g.vehicles) if (v.kind === 'car' && v.spec) s.add(v.spec.id);
      return [...s];
    },
    // A wall ahead: the nearest building in front of the player's car (crash target).
    wallAhead() {
      const v = g.player.vehicle;
      if (!v) return null;
      let best = null, bd = 1e9;
      for (const b of g.city.buildings) {
        const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
        const d = Math.hypot(cx - v.x, cz - v.z);
        if (d < 25 || d > 160 || d > bd) continue;
        best = { x: cx, z: cz }; bd = d;
      }
      return best;
    },
    state() {
      const p = g.player;
      return {
        mode: p.mode, speed: p.vehicle ? p.vehicle.speed : 0, garageOffer: g.garages ? g.garages.offer : -1,
        talk: !!(g.adventures && g.adventures.talkTarget), jobOffer: g.jobs ? g.jobs.offer : null, job: g.jobs ? g.jobs.active : null,
        jobResult: g.jobs && g.jobs.lastResult ? { ok: g.jobs.lastResult.ok, id: g.jobs.lastResult.id, medal: g.jobs.lastResult.medal } : null,
        shopPrompt: g.interiors ? g.interiors.prompt : null, inside: g.interiors ? g.interiors.inside : '', panel: g.interiors ? g.interiors.panelOpen : false,
        advSeen: g.explore && g.explore.state ? g.explore.state.adventures.seen.slice() : [],
        hiddenPrompt: g.hiddenSpots ? g.hiddenSpots.prompt : null, secrets: g.secrets ? g.secrets.count() : 0,
        paused: !!g.paused, fuel: g.progress.fuel ? g.progress.fuel.level : null, fuelView: g.fuel && g.fuel.view ? g.fuel.view() : null,
      };
    },
    counter() {
      const L = g.interiors && g.interiors.layout;
      if (!L || !g.interiors.inside) return null;
      return { u: L.customer.u, v: L.customer.v };
    },
    // Walk to the shop counter in room coordinates (the room is its own frame).
    walkToCounter(secs = 15) {
      const end = g.time + secs;
      while (g.time < end) {
        const st = window.__qa.state();
        if (st.shopPrompt) { idle(); return true; }
        const L = g.interiors.local();
        const c = g.interiors.layout.customer;
        if (!L) break;
        // Room axes to world: step a little and see which input moves u, v toward the counter.
        const w = g.player.walker;
        const du = c.u - L.u, dv = c.v - L.v;
        // Probe the world direction of +u by the room's own transform (toWorld through layout frame is internal):
        // approximate by aiming at a world point found by trial.
        const ang = Math.atan2(dv, du) + (window.__qaRoomTurn || 0);
        const tx = w.x + Math.cos(ang) * 5, tz = w.z + Math.sin(ang) * 5;
        aim(tx, tz, 0);
        step(1);
        const L2 = g.interiors.local();
        if (L2 && Math.hypot(c.u - L2.u, c.v - L2.v) > Math.hypot(du, dv) + 0.01) window.__qaRoomTurn = (window.__qaRoomTurn || 0) + 0.4;
      }
      idle();
      return !!window.__qa.state().shopPrompt;
    },
  };
})();
