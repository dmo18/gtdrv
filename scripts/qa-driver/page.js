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

  function step(n) {
    for (let i = 0; i < n; i++) {
      try { g.step(1 / 60); } catch (e) { g.errors.report('qa.step', e); }
      steps++;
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
    const v = g.debug.spawnCar(spec || 'sedan', p.x + Math.cos(p.heading || 0) * 5, p.z + Math.sin(p.heading || 0) * 5, p.heading || 0);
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
