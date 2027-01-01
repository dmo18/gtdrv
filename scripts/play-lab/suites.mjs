// The Play Lab's selectable suites. Each check drives the running game
// through its own systems (window.__rw) inside the page, so the same code
// runs in the Android WebView (scripts/play-lab/android.mjs) and in desktop
// Chromium (scripts/play-lab/local.mjs). Checks that restart, background,
// rotate or press Back use the runner's `host` (adb on Android, page
// reload and viewport changes on desktop) and are skipped where a host
// cannot do it; a skipped check is reported, never passed.
//
// Every check name is listed in checks.json; the Android summary fails a
// profile that is missing any check of a suite it selected.
import { inflateRawSync, crc32 } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { PAINT_COLORS } from '../../src/world/garages.js';

const MANIFEST = JSON.parse(await readFile(new URL('./checks.json', import.meta.url), 'utf8'));
export const SUITES = MANIFEST.suites;

// Selection: "all", or a comma list of suite names. "core" is the original
// eight-check drive and always runs with "all".
export function selectSuites(spec) {
  const names = Object.keys(SUITES);
  if (!spec || spec === 'all') return names.filter((s) => !(MANIFEST.separate || []).includes(s));
  const want = spec.split(',').map((s) => s.trim()).filter(Boolean);
  for (const s of want) if (!names.includes(s)) throw new Error('Unknown Play Lab suite: ' + s + ' (have ' + names.join(', ') + ')');
  for (const s of want.slice()) for (const n of MANIFEST.needs[s] || []) if (!want.includes(n)) want.push(n);
  return names.filter((s) => want.includes(s));
}

// ---- in-page helpers -------------------------------------------------------
// Installed once per page load. Deterministic: fixed 1/60 s steps only.
function installHelpers() {
  if (window.__lab) return;
  const g = window.__rw;
  // The Pulled over card pauses the game until a button is pressed (systems/police.js). Desktop automation
  // answers it by itself (navigator.webdriver); an Android WebView does not report that, so a star earned
  // in a check froze every later one. Give the lab the same automatic answer on both.
  if (g.police && 'autoStop' in g.police && !g.police.autoStop) g.police.autoStop = 'stay';
  const lab = {
    // Keys go through the game's own keyboard listener (core/input.js), as a player's would.
    key(code, down) {
      document.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }));
    },
    steps(n, keys = []) {
      for (const k of keys) lab.key(k, true);
      for (let i = 0; i < n; i++) g.step(1 / 60);
      for (const k of keys) lab.key(k, false);
    },
    place(v, x, z, heading) {
      v.x = v.px = x;
      v.z = v.pz = z;
      if (heading !== undefined) v.heading = heading;
      v.speed = 0;
      if ('vx' in v) v.vx = 0;
      if ('vz' in v) v.vz = 0;
    },
    clearAround(x, z, r, keep) {
      for (const v of g.vehicles.slice()) {
        if (v === keep || v === g.player.vehicle || v.driver === 'player') continue;
        if (Math.hypot(v.x - x, v.z - z) < r) g.removeVehicle(v);
      }
    },
    paintOf(v) {
      const u = v && v.mesh && v.mesh.userData;
      if (!u) return null;
      const hex = (m) => (m && m.material && m.material.color ? m.material.color.getHex() : null);
      return { body: hex(u.body), mid: hex(u.bodyMid), far: hex(u.far) };
    },
    // A clear straight road in South Beach: long, not a bridge, nothing parked in the lane.
    straights(min = 90) {
      const c = g.city, out = [];
      for (const e of c.edges) {
        if (e.length < min || e.bridge || !Number.isFinite(e.ux)) continue;
        const a = c.nodes[e.a];
        out.push({ e, a });
      }
      return out;
    },
    laneStart(e, a, along = 8) {
      const side = e.oneway ? 0 : (e.median || 0) / 2 + (e.laneW || 3.3) / 2;
      return { x: a.x + e.ux * along - e.uz * side, z: a.z + e.uz * along + e.ux * side, heading: Math.atan2(e.uz, e.ux) };
    },
    // Any solid within r, through the game's own ray test (it also sees lot, landmark and prop layers).
    nearAny(x, z, r) {
      const W = g.world.collision;
      for (let k = 0; k < 16; k++) {
        const a = k * Math.PI / 8, dx = Math.cos(a), dz = Math.sin(a);
        if (W.raycast(x, z, dx, dz, r) < r - 1e-6) return 'ray ' + k;
      }
      // A thin street prop (a 0.2 m bollard, a palm) can sit between the 16 rays: the game's own circle
      // test over the whole reach, which also sees the lazy prop layers (Agent 5, Android run 50019197716).
      if (W.resolveCircle && W.resolveCircle(x, z, r, 0.5).hit) return 'circle';
      return lab.nearSolid(x, z, r);
    },
    // A moving body the player can touch: a vehicle by its body length (a 12 m bus whose centre is 9 m
    // away still reaches the player), or a pedestrian within 3 m (Agent 6, Android run 50052238104).
    nearDynamic(v) {
      const own = (v.spec.length || 4.5) / 2;
      for (const o of g.vehicles) {
        if (o === v) continue;
        if (Math.hypot(o.x - v.x, o.z - v.z) < own + ((o.spec && o.spec.length) || 4.5) / 2 + 2) return 'vehicle ' + ((o.spec && o.spec.id) || '');
      }
      for (const s of (g.peds && g.peds.slots) || []) if (s.ped && Math.hypot(s.ped.x - v.x, s.ped.z - v.z) < 3) return 'pedestrian';
      return null;
    },
    nearSolid(x, z, r) {
      const W = g.world.collision;
      for (const b of W.boxes || []) if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) return 'box';
      for (const c of W.circles || []) if (Math.hypot(x - c.x, z - c.z) < c.r + r) return 'post';
      for (const s of W.segments || []) {
        const dx = s.x1 - s.x0, dz = s.z1 - s.z0, L = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - s.x0) * dx + (z - s.z0) * dz) / L));
        if (Math.hypot(x - s.x0 - dx * t, z - s.z0 - dz * t) < (s.r || 0) + r) return 'wall';
      }
      return null;
    },
  };
  window.__lab = lab;
}

// Since 2026-12-22 a new game opens in a car on loan (src/systems/loaner.js), which goes back to Coral
// Motors and leaves the player on foot beside their own car. Every check here that drives "the player's
// car" means a car the player keeps, so before such a check the loan is ended the way a player ends it:
// the opening steps aside as it does for any other play, the player stops and steps out (the game hands
// the car back and brings their own car round), and gets into their own car.
function settleLoan() {
  const g = window.__rw, L = g && g.loaner, lab = window.__lab;
  if (!L || !lab) return;
  const p = g.player;
  let handed = false;
  if (L.loan.phase !== 'none') {
    if (g.coldOpen && g.coldOpen.running) g.coldOpen.yieldTo();
    const v = L.car;
    if (v) { v.vx = v.vz = v.speed = 0; }
    if (v && p.vehicle === v) g.exitVehicle();
    for (let i = 0; i < 30 && L.loan.phase !== 'none'; i++) g.step(1 / 60);
    handed = L.loan.phase === 'none';
  }
  // On foot beside the car a loan left them (now, or in an earlier check's drive): into their own car.
  if (!p.vehicle && (handed || (L.done && !lab.loanSettled))) {
    const e = (g.garage || []).find((x) => x.vehicle && !x.vehicle.removed && !x.vehicle.wrecked && x.vehicle.kind === 'car');
    if (e) g.enterVehicle(e.vehicle);
  }
  if (L.loan.phase === 'none' && p.vehicle) lab.loanSettled = true;
}
const inPage = async (page, fn, arg) => {
  await page.evaluate(settleLoan);
  return page.evaluate(fn, arg);
};

// ---- the checks ------------------------------------------------------------
// Each returns { ok, data } (or { skip: reason }). `ctx` is the runner's:
// { page, host, shot(name), log(name, data), state }.
export const CHECKS = {
  async 'vehicle switching keeps one shared fuel reserve'({ page }) {
    return inPage(page, () => {
      const g = window.__rw, L = window.__lab;
      g.loop.stop();
      const a = g.player.vehicle;
      const s = L.straights(140)[7];
      const st = L.laneStart(s.e, s.a);
      L.clearAround(st.x, st.z, 220, a);
      L.place(a, st.x, st.z, st.heading);
      const reserve = g.progress.fuel;
      reserve.level = 80;
      L.steps(240, ['ArrowUp']);
      const afterA = g.fuel.level;
      // Out of car A, into car B parked beside it: the same reserve.
      const b = g.debug.spawnCar('suv', st.x - s.e.uz * 6, st.z + s.e.ux * 6, st.heading);
      g.exitVehicle();
      L.steps(30);
      g.enterVehicle(b);
      L.steps(30);
      const inB = g.fuel.level;
      L.steps(240, ['ArrowUp']);
      const afterB = g.fuel.level;
      const ok = afterA < 80 && Math.abs(inB - afterA) < 0.05 && afterB < inB - 0.01 && g.progress.fuel === reserve &&
        g.player.vehicle === b && !b.fuelLimp;
      // Back into the first car for the following checks.
      g.exitVehicle();
      L.steps(20);
      g.enterVehicle(a);
      g.removeVehicle(b);
      L.steps(10);
      return { ok, data: { start: 80, afterA: +afterA.toFixed(3), inB: +inB.toFixed(3), afterB: +afterB.toFixed(3) } };
    });
  },

  async 'fuel burns with distance and every refill path works'({ page }) {
    return inPage(page, async () => {
      const g = window.__rw, L = window.__lab, f = g.fuel;
      g.loop.stop();
      const v = g.player.vehicle;
      // The police stars, as the HUD shows them: a video refill is refused while wanted (fuel.js).
      const stars = () => (g.police ? g.police.stars : g.player.wanted) | 0;
      const wantedStart = stars();
      const s = L.straights(160)[3];
      const st = L.laneStart(s.e, s.a);
      L.clearAround(st.x, st.z, 220, v);
      L.place(v, st.x, st.z, st.heading);
      g.progress.fuel.level = 60;
      const x0 = v.x, z0 = v.z;
      L.steps(300, ['ArrowUp']);
      const meters = Math.hypot(v.x - x0, v.z - z0);
      const burned = 60 - f.level;
      // 12 km per full reserve: 100 percent / 12000 m, idle burn on top.
      const rateOk = meters > 20 && burned > meters * (100 / 12000) * 0.8 && burned < meters * (100 / 12000) * 1.6 + 0.2;
      // Empty with no points (the free can is for a player who cannot pay): the car limps, the can gives 25 percent once.
      const spent0 = g.wallet.balance;
      if (spent0 > 0) g.wallet.spendPoints(spent0, 'Lab reset');
      g.progress.fuel.level = 0;
      g.progress.fuel.canT = 0;
      L.steps(30);
      L.place(v, v.x, v.z);
      L.steps(240, ['ArrowUp']);
      const limpFlag = !!v.fuelLimp, limpSpeed = +Math.abs(v.speed).toFixed(2);
      const limp = limpFlag && limpSpeed <= 6.5;
      const can1 = f.emergencyCan(), afterCan = f.level, can2 = f.emergencyCan();
      // Points: refused when short, exact price when paid.
      const poor = f.refillWithPoints();
      g.wallet.pay(3000, 'Lab job', v.x, v.z);
      const bal = g.wallet.balance, price = f.price;
      // The menu path: open Fuel, tap the fill button.
      g.menu.open('fuel');
      const btn = [...document.querySelectorAll('button')].find((b) => /Fill up/.test(b.textContent) && b.offsetParent);
      if (btn) btn.click();
      g.menu.close();
      const paid = bal - g.wallet.balance, full = f.level;
      // The drive above can startle someone on the pavement or brush a car, and an earlier
      // check can leave stars on. A wanted player is rightly refused the video, so be where
      // a player who is offered it is: wait the police out (at most 3 minutes of game time)
      // and record what the stars were. Still wanted after that fails below.
      const wantedDrive = stars();
      let waitedS = 0;
      while (stars() > 0 && waitedS < 180) { L.steps(60); waitedS++; }
      const wantedVideo = stars();
      // Video: never offered without a provider; a fake rewarded one refills, a cancel does not.
      // "Without a provider" is measured with none available and a tank that is not full, so the
      // answer does not depend on the build's own provider or on fuel the wait above burned.
      const realAds = g.ads;
      g.progress.fuel.level = 30;
      g.ads = { id: 'lab-none', available: () => false, show: () => Promise.resolve('unavailable') };
      const offeredNone = f.view().video.offered;
      g.ads = { id: 'lab-fake', available: () => true, show: () => Promise.resolve('canceled') };
      const cancel = await f.refillWithVideo();
      const afterCancel = f.level;
      g.ads = { id: 'lab-fake', available: () => true, show: () => Promise.resolve('rewarded') };
      const reward = await f.refillWithVideo();
      for (let i = 0; i < 5; i++) await Promise.resolve();
      const afterVideo = f.level;
      g.ads = realAds;
      const ok = rateOk && limp && can1 === true && afterCan === 25 && can2 === false && poor === 'poor' &&
        !!btn && paid === price && full === 100 && offeredNone === false && wantedVideo === 0 && String(cancel) === 'canceled' && String(reward) === 'rewarded' && afterCancel === 30 && afterVideo === 100;
      return { ok, data: { meters: Math.round(meters), burned: +burned.toFixed(3), limpFlag, limpSpeed, can1, afterCan, can2, poor, price, paid, full,
        offeredNone, wantedStart, wantedDrive, waitedS, wantedVideo, cancel: String(cancel), afterCancel, reward: String(reward), afterVideo, menuButton: !!btn } };
    });
  },

  async 'collision keeps both cars and the player paint'({ page }) {
    return inPage(page, () => {
      const g = window.__rw, L = window.__lab;
      g.loop.stop();
      const v = g.player.vehicle;
      const s = L.straights(160)[11];
      const st = L.laneStart(s.e, s.a);
      L.clearAround(st.x, st.z, 220, v);
      L.place(v, st.x, st.z, st.heading);
      g.graphics.render(1, 1 / 30);
      const paint0 = L.paintOf(v), color0 = v.color;
      const other = g.debug.spawnCar('sedan', st.x + s.e.ux * 45, st.z + s.e.uz * 45, st.heading);
      const otherPaint0 = (g.graphics.render(1, 1 / 30), L.paintOf(other));
      let hit = false, maxImpact = 0;
      for (let i = 0; i < 360 && !hit; i++) {
        L.steps(1, ['ArrowUp']);
        maxImpact = Math.max(maxImpact, v.impact || 0, other.impact || 0);
        if (Math.hypot(other.x - (st.x + s.e.ux * 45), other.z - (st.z + s.e.uz * 45)) > 0.5) hit = true;
      }
      L.steps(120);
      // Look at both from near, middle and far, as the real camera would.
      const cam = g.camera, seen = [];
      for (const d of [6, 40, 90, 6]) {
        cam.position.set(v.x + d, 4, v.z + d);
        g.graphics.render(1, 1 / 30);
        seen.push(L.paintOf(v));
      }
      const same = (p, q) => p && q && p.body === q.body && p.far === q.far;
      const ok = hit && g.vehicles.includes(v) && g.vehicles.includes(other) && v.color === color0 &&
        seen.every((p) => same(p, paint0)) && same(L.paintOf(other), otherPaint0) && Number.isFinite(v.x + v.z + other.x + other.z) && g.player.vehicle === v;
      g.removeVehicle(other);
      return { ok, data: { hit, maxImpact: +maxImpact.toFixed(2), color0, paint0, after: seen.at(-1), cars: g.vehicles.length } };
    });
  },

  async 'every ownable car keeps its model across detail levels'({ page }) {
    return inPage(page, async () => {
      const g = window.__rw;
      g.loop.stop();
      const specs = ['sedan', 'suv', 'pickup', 'compact', 'midsize', 'muscle', 'sports', 'police', 'sunchaser', 'tidewinder', 'nightheron'];
      const bad = [], families = [], cam = g.camera;
      const { x, z } = g.city.spawn;
      for (const id of specs) {
        let v;
        try { v = g.debug.spawnCar(id, x + 3000, z); } catch { bad.push(id + ': cannot spawn'); continue; }
        const levels = new Set();
        v.x = cam.position.x + 150;
        v.z = cam.position.z;
        // Models finish building off the main thread: let the first one land before measuring.
        // (a placeholder is swapped once for the built model): wait until it holds still.
        let settle = null;
        for (let t = 0; t < 12 && v.mesh.userData.far.geometry !== settle; t++) {
          settle = v.mesh.userData.far.geometry;
          await new Promise((r) => setTimeout(r, 300));
          g.graphics.render(1, 1 / 30);
        }
        const mesh = v.mesh;
        let u = mesh.userData;
        const paint = u.body.material.color.getHex(), far = u.far.geometry, family = u.modelFamily;
        for (const d of [150, 70, 45, 20, 5, 20, 60, 150]) {
          v.x = cam.position.x + d;
          v.z = cam.position.z;
          g.graphics.render(1, 1 / 30);
          if (v.mesh !== mesh) bad.push(id + ': mesh replaced at ' + d + ' m');
          u = v.mesh.userData;
          // Cars built by the authored path carry no level number: read which body is drawn.
          levels.add(u.level ?? (u.far.visible ? 'far' : u.bodyMid && u.bodyMid.visible ? 'mid' : 'near'));
          const shown = v.mesh.visible && (u.body.visible || u.bodyMid.visible || u.far.visible);
          if (!shown) bad.push(id + ': nothing drawn at ' + d + ' m');
          if (u.far.geometry !== far || u.modelFamily !== family) bad.push(id + ': far model swapped at ' + d + ' m');
          if (u.body.material.color.getHex() !== paint) bad.push(id + ': paint changed at ' + d + ' m');
        }
        if (levels.size < 2) bad.push(id + ': only ' + levels.size + ' detail level');
        if (family) families.push(id);
        g.removeVehicle(v);
      }
      return { ok: bad.length === 0, data: { specs, withFamily: families, bad: bad.slice(0, 20) } };
    });
  },

  async 'driven 80 m/s run stays on finished, shown tiles'({ page }) {
    return inPage(page, async () => {
      const g = window.__rw, s = g.cityMesh.userData.stream;
      g.loop.stop();
      // One picture per browser frame, as the game's loop draws (each picture here is 2 steps' worth
      // of travel, under the loop's cap of 3). See nextFrame in firstMinute.
      const nextFrame = () => new Promise((res) => {
        let done = false;
        const go = () => { if (!done) { done = true; res(); } };
        requestAnimationFrame(go);
        setTimeout(go, 250);
      });
      const v = g.player.vehicle;
      const b = g.city.bounds;
      // Along the longest east-west line through the spawn that stays in the map.
      const z = g.city.spawn.z, x0 = Math.max(b.x0 + 200, g.city.spawn.x - 1500);
      let held = 0, gaps = 0, frames = 0, firstGap = -1;
      // Arrive and settle at the start first: the run itself is what is measured.
      v.x = v.px = x0;
      v.z = v.pz = z;
      const built0 = s.stats.built, ms0 = s.stats.buildMs || 0, drawn0 = g.drawn || 0;
      for (let i = 0; i < 90; i++) { g.draw(1, 1 / 30); await nextFrame(); }
      // Why a run fails on a slow emulator: the start tile's state after settling and the build effort.
      const t0 = s.tiles[s.tileOf(v.x, v.z)];
      const settle = { tile: t0 ? { group: !!t0.group, shown: !!t0.shown } : null, built: s.stats.built - built0,
        buildMs: Math.round((s.stats.buildMs || 0) - ms0), worstSliceMs: +(s.stats.worstSliceMs || 0).toFixed(1), busy: !!s.stats.busy,
        drawn: (g.drawn || 0) - drawn0, paused: !!g.paused, titleCam: !!(g.titleCam && g.titleCam.active),
        contextLost: !!(g.renderer && g.renderer.getContext && g.renderer.getContext().isContextLost()), hold: !!s.stats.hold, behind: !!s.stats.behind };
      let atGap = null;
      for (let i = 0; i < 180; i++) {
        v.x = v.px = Math.min(b.x1 - 200, x0 + i * 80 / 30);
        v.z = v.pz = z;
        v.heading = 0;
        v.speed = v.vx = 80;
        v.vz = 0;
        g.draw(1, 1 / 30);
        await nextFrame();
        frames++;
        if (s.stats.hold) held++;
        const t = s.tiles[s.tileOf(v.x, v.z)];
        if (!t || !t.group || !t.shown) {
          gaps++;
          if (firstGap < 0) { firstGap = i; atGap = { x: Math.round(v.x), tile: t ? { group: !!t.group, shown: !!t.shown } : null, built: s.stats.built - built0 }; }
        }
      }
      v.speed = 0;
      return { ok: frames === 180 && held === 0 && gaps === 0, data: { frames, held, gaps, firstGap, speed: 80, from: Math.round(x0), settle, atGap, builtRun: s.stats.built - built0 } };
    });
  },

  async 'no invisible obstacles on South Beach roads'({ page }) {
    return inPage(page, () => {
      const g = window.__rw, L = window.__lab;
      g.loop.stop();
      const v = g.player.vehicle;
      const roads = L.straights(110);
      const flags = [];
      let driven = 0, edges = 0;
      // A fixed spread of straight roads (deterministic: every k-th one).
      const k = Math.max(1, Math.floor(roads.length / 24));
      for (let i = 0; i < roads.length && edges < 24; i += k) {
        const { e, a } = roads[i];
        const st = L.laneStart(e, a, 6);
        L.clearAround(st.x, st.z, e.length + 40, v);
        L.place(v, st.x, st.z, st.heading);
        edges++;
        let prev = 0;
        const steps = Math.min(600, Math.round((e.length - 20) / 14 * 60));
        for (let n = 0; n < steps; n++) {
          const x = v.x, z = v.z;
          L.steps(1, ['ArrowUp']);
          driven += Math.hypot(v.x - x, v.z - z);
          const sp = Math.abs(v.speed);
          if (prev > 8 && (prev - sp) / prev > 0.4) {
            const near = L.nearAny(v.x, v.z, (v.spec.length || 4.5) / 2 + 3);
            const car = L.nearDynamic(v);
            if (!near && !car) flags.push({ road: e.name || e.cls, x: Math.round(v.x), z: Math.round(v.z), from: +prev.toFixed(1), to: +sp.toFixed(1), impact: +(v.impact || 0).toFixed(2) });
            break;
          }
          prev = sp;
        }
      }
      return { ok: edges >= 12 && driven > 800 && flags.length === 0, data: { edges, driven: Math.round(driven), flags: flags.slice(0, 10) } };
    });
  },

  async 'the launch build stays on South Beach'({ page }) {
    return inPage(page, () => {
      const g = window.__rw;
      const pads = g.session.travelMarkers ? g.session.travelMarkers() : null;
      const padCount = pads && pads.list ? pads.list.length : (g.city.travelPads || []).length;
      const params = new URLSearchParams(location.search);
      const ok = g.city.mapId === 'south-beach' && padCount === 0 && !params.has('map');
      return { ok, data: { mapId: g.city.mapId, padCount, search: location.search } };
    });
  },

  async 'garage stores and returns the same car and paint'({ page }) {
    return inPage(page, (garagePaints) => {
      const g = window.__rw, L = window.__lab;
      g.loop.stop();
      const ga = g.garages.list.find((x) => g.garages.open && x) || g.garages.list[0];
      const v = g.player.vehicle;
      L.clearAround(ga.door.x, ga.door.z, 60, v);
      L.place(v, ga.door.x, ga.door.z);
      L.steps(30);
      const offered = g.garages.offer;
      const opened = g.garages.open();
      const spec = v.spec.id;
      // Repaint through the garage (a paint the car does not wear now), then store and take out.
      // (a car with no factory colour list, like the 0.58.4 starter, takes the garage palette)
      const paint = [...(v.spec.colors || []), ...garagePaints].find((c) => c !== v.color);
      const repainted = g.garages.repaint('arrived', paint);
      const stored = g.garages.store();
      L.steps(10);
      const out = g.garages.takeOut(0);
      L.steps(10);
      const back = out && out.vehicle ? out.vehicle : g.player.vehicle;
      // Leave the Garage screen as a player does: closing the menu resumes play.
      g.menu.close();
      const ok = offered >= 0 && opened === true && stored.ok === true && out.ok === true && !!back &&
        back.spec.id === spec && back.color === paint && repainted && repainted.ok !== false;
      return { ok, data: { garage: ga.name, offered, opened, paint, repainted: repainted && (repainted.ok ?? repainted), stored: stored.ok || stored.reason, out: out.ok || out.reason,
        spec, backSpec: back && back.spec.id, backColor: back && back.color } };
    }, PAINT_COLORS);
  },

  async 'Coral Motors sells, charges and delivers the chosen paint'({ page }) {
    return inPage(page, () => {
      const g = window.__rw, I = g.interiors;
      g.loop.stop();
      const bal = g.wallet.balance;
      if (bal > 0) g.wallet.spendPoints(bal, 'Lab reset');
      const owned0 = g.progress.wallet.owned.includes('car-midsize');
      const poor = I.buyCar('midsize', 4);
      g.wallet.pay(20000, 'Lab job', g.player.x, g.player.z);
      const before = g.wallet.balance, price = g.wallet.priceOf('car-midsize');
      const r = I.buyCar('midsize', 4);
      const v = r.vehicle;
      if (v) g.graphics.render(1, 1 / 30);
      const ok = !owned0 && poor.result === 'poor' && !poor.vehicle && r.result === 'ok' && before - g.wallet.balance === price &&
        r.charged === price && !!v && v.spec.id === 'midsize' && v.color === r.color && g.progress.wallet.owned.includes('car-midsize');
      window.__lab.bought = v ? { color: v.color, spec: v.spec.id } : null;
      return { ok, data: { poor: poor.result, result: r.result, price, charged: r.charged, paid: before - g.wallet.balance,
        color: r.color, delivered: v && v.color, place: I.inside && I.inside.id } };
    });
  },

  async 'achievement cars stay locked to points and videos until earned'({ page }) {
    return inPage(page, () => {
      const g = window.__rw, I = g.interiors;
      g.wallet.pay(20000, 'Lab job', g.player.x, g.player.z);
      const res = {};
      let ok = true;
      for (const id of ['sunchaser', 'tidewinder', 'nightheron']) {
        const key = 'car-' + id;
        const offer = g.wallet.offer(key);
        const bal = g.wallet.balance;
        const buy = I.buyCar(id, 0);
        const video = g.wallet.videoUnlock(key);
        const owned = g.progress.wallet.owned.includes(key);
        res[id] = { state: offer.state, videos: offer.videos, buy: buy.result, video: video && (video.result || video.reason || Object.keys(video).length), owned };
        ok = ok && !owned && offer.state === 'locked' && !offer.videos && buy.result !== 'ok' && !buy.vehicle && g.wallet.balance === bal &&
          !g.progress.wallet.owned.includes(key);
      }
      return { ok, data: res };
    });
  },

  async 'finishing the adventure delivers the achievement car'({ page }) {
    return inPage(page, () => {
      const g = window.__rw, L = window.__lab;
      g.loop.stop();
      const A = g.adventures, def = A.list.find((a) => a.id === 'a-sb-sunchaser');
      const v = g.player.vehicle;
      // Accept the job from its giver, then reach every step in order by
      // car: the adventure's own per-step check runs each simulated step.
      L.place(v, def.giver.x, def.giver.z);
      L.steps(60);
      if (A.track) A.track(def.id);
      const reached = [];
      for (const s of def.steps) {
        L.clearAround(s.x, s.z, 30, v);
        L.place(v, s.rx ?? s.x, s.rz ?? s.z);
        L.steps(90);
        L.place(v, s.x, s.z);
        L.steps(90);
        const st = g.explore.state.adventures;
        reached.push({ step: st.step[def.id] || 0, done: st.done.includes(def.id), at: [Math.round(g.player.x), Math.round(g.player.z)], mode: g.player.mode });
      }
      L.steps(120);
      const earned = g.wallet.offer('car-sunchaser');
      const cars = g.explore.state.garages.cars;
      const index = cars.findIndex((c) => c.spec === 'sunchaser');
      // The reward is delivered to the garages: drive to one and take it out.
      const ga = g.garages.list[0];
      L.clearAround(ga.door.x, ga.door.z, 60, g.player.vehicle);
      L.place(g.player.vehicle, ga.door.x, ga.door.z);
      L.steps(30);
      const opened = g.garages.open();
      const out = index >= 0 ? g.garages.takeOut(index) : { ok: false, reason: 'not in the garages' };
      g.menu.close();
      L.steps(10);
      const drive = g.player.vehicle;
      const ok = earned.state === 'owned' && index >= 0 && opened && out.ok === true && !!drive && drive.spec.id === 'sunchaser' &&
        g.wallet.offer('car-sunchaser').price === 0;
      return { ok, data: { steps: def.steps.length, reached, state: earned.state, earn: earned.earn, inGarages: index, opened,
        out: out.ok || out.reason, driving: drive && drive.spec.id } };
    });
  },

  async 'Save ZIP is a valid archive with a real screenshot'({ page, state }) {
    const zip = state.zip;
    if (!zip) return { skip: 'no Save ZIP captured (run with core)' };
    const files = readZip(zip);
    const names = files.map((f) => f.name);
    const bad = files.filter((f) => !f.crcOk).map((f) => f.name);
    const jpg = files.find((f) => /^flag-001\.jpg$/.test(f.name));
    const flags = files.find((f) => f.name === 'flags.json');
    let flagCount;
    try {
      const parsed = JSON.parse(flags.data.toString('utf8'));
      flagCount = Array.isArray(parsed) ? parsed.length : Array.isArray(parsed.flags) ? parsed.flags.length : Object.keys(parsed).length;
    } catch { flagCount = -1; }
    let image = null;
    if (jpg) {
      image = await page.evaluate(async (b64) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
        const c = document.createElement('canvas');
        c.width = 64; c.height = 36;
        const x = c.getContext('2d');
        x.drawImage(bmp, 0, 0, 64, 36);
        const d = x.getImageData(0, 0, 64, 36).data;
        let min = 255, max = 0;
        for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; min = Math.min(min, l); max = Math.max(max, l); }
        return { width: bmp.width, height: bmp.height, range: Math.round(max - min) };
      }, jpg.data.toString('base64'));
    }
    const ok = files.length >= 3 && bad.length === 0 && !!jpg && jpg.data[0] === 0xff && jpg.data[1] === 0xd8 &&
      flagCount >= 1 && image && image.width >= 200 && image.range > 20;
    return { ok, data: { names, badCrc: bad, flagCount, image } };
  },

  async 'testing profile keeps its own storage and leaves the normal save intact'({ page, host }) {
    if (!host.restart) return { skip: 'host cannot restart the app' };
    const normal = await page.evaluate(() => ({ balance: window.__rw.wallet.balance, owned: window.__rw.progress.wallet.owned.length,
      total: window.__rw.progress.score.total, test: !!window.__rw.testMode }));
    await page.evaluate(() => localStorage.setItem('rustwater.testProfile', '1'));
    let p = await host.restart();
    // In the testing profile: the normal save must not change while it plays, earns and saves.
    const inTest = await p.evaluate(() => {
      const g = window.__rw, L = window.__lab || null;
      const normal0 = localStorage.getItem('rustwater.save.v1');
      g.loop.stop();
      g.wallet.pay(5000, 'Lab job', g.player.x, g.player.z);
      for (let i = 0; i < 120; i++) g.step(1 / 60);
      g.economy.save();
      document.dispatchEvent(new Event('visibilitychange'));
      g.loop.start();
      return { testMode: !!g.testMode, balance: g.wallet.balance, owned: g.progress.wallet.owned.length, fuel: g.fuel.level,
        offered: g.fuel.videoOffered(), lab: !!L, normalSame: localStorage.getItem('rustwater.save.v1') === normal0,
        prefixed: Object.keys(localStorage).filter((k) => k.startsWith('rustwater.test:')).length };
    });
    await p.evaluate(() => localStorage.removeItem('rustwater.testProfile'));
    p = await host.restart();
    const back = await p.evaluate(() => ({ balance: window.__rw.wallet.balance, owned: window.__rw.progress.wallet.owned.length,
      total: window.__rw.progress.score.total, test: !!window.__rw.testMode }));
    const ok = !normal.test && inTest.testMode && inTest.balance > normal.balance && inTest.owned > normal.owned && inTest.fuel === 100 &&
      !inTest.offered && inTest.normalSame && inTest.prefixed > 0 && !back.test && back.balance === normal.balance &&
      back.owned === normal.owned && back.total === normal.total;
    return { ok, data: { normal, inTest, back } };
  },

  async 'cold start reaches first drive'({ host }) {
    if (!host.coldStart) return { skip: 'host cannot cold start' };
    const r = await host.coldStart();
    return { ok: r.drove, data: r };
  },

  async 'first native touch registers'({ state }) {
    const r = state.coldStart;
    if (!r) return { skip: 'needs the cold start check' };
    if (!r.native) return { skip: 'host has no native touch' };
    return { ok: r.presses === 1 && r.drove, data: { presses: r.presses, firstPressMs: r.firstPressMs, playedMs: r.playMs } };
  },

  async 'offline cold start loads every asset locally'({ page, host }) {
    const r = await page.evaluate(() => {
      const bad = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => !u.startsWith(location.origin) && !u.startsWith('data:') && !u.startsWith('blob:'));
      return { online: navigator.onLine, origin: location.origin, external: bad.slice(0, 10), resources: performance.getEntriesByType('resource').length };
    });
    const offline = host.offline ? await host.offline() : null;
    const ok = r.external.length === 0 && (offline === null || offline === true);
    return { ok, data: { ...r, networkOff: offline } };
  },

  async 'save and restart restores place, points, cars and fuel'({ page, host }) {
    if (!host.restart) return { skip: 'host cannot restart the app' };
    const before = await page.evaluate(() => {
      const g = window.__rw, L = window.__lab, v = g.player.vehicle;
      g.loop.stop();
      g.wallet.pay(4000, 'Lab job', v.x, v.z);
      g.progress.fuel.level = 42;
      L.steps(60);
      // Read the place with the car at rest: the save is written later, when the
      // app goes to the background, and a rolling car would make this a timing check.
      v.vx = v.vz = v.speed = 0;
      g.loop.start();
      return { x: v.x, z: v.z, spec: v.spec.id, color: v.color, balance: g.wallet.balance, owned: g.progress.wallet.owned.slice().sort(),
        fuel: Math.round(g.fuel.level), total: g.progress.score.total };
    });
    // Continue, as a returning player taps it: Play starts a new game at the start spot.
    const p = await host.restart({ background: true, resume: true });
    const after = await p.evaluate(() => {
      const g = window.__rw, v = g.player.vehicle;
      return { x: v && v.x, z: v && v.z, spec: v && v.spec.id, color: v && v.color, balance: g.wallet.balance,
        owned: g.progress.wallet.owned.slice().sort(), fuel: Math.round(g.fuel.level), total: g.progress.score.total,
        // Diagnosis of a lost place: what the save held and whether the title offered Continue.
        savedPlace: g.progress.session ? { x: g.progress.session.x, z: g.progress.session.z, map: g.progress.session.map || g.progress.session.mapId || null } : null,
        canContinue: g.session && g.session.canContinue ? g.session.canContinue() : null, title: document.getElementById('play') && document.getElementById('play').textContent.trim() };
    });
    const ok = Math.hypot(after.x - before.x, after.z - before.z) < 40 && after.spec === before.spec && after.balance === before.balance &&
      JSON.stringify(after.owned) === JSON.stringify(before.owned) && Math.abs(after.fuel - before.fuel) <= 1 && after.total === before.total;
    return { ok, data: { before, after } };
  },

  async 'v0.57 save upgrades with score, cars and weapons kept'({ page, host }) {
    if (!host.restart) return { skip: 'host cannot restart the app' };
    const fx = JSON.parse(await readFile(new URL('./fixtures/save-v0.57.0.json', import.meta.url), 'utf8'));
    const kept = await page.evaluate(() => {
      const out = {};
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); out[k] = localStorage.getItem(k); }
      return out;
    });
    await page.evaluate((storage) => {
      // Write the fixture, then stop this page from saving over it on the way out.
      window.__rw.loop.stop();
      localStorage.clear();
      for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
      Storage.prototype.setItem = Storage.prototype.removeItem = Storage.prototype.clear = () => {};
    }, fx.storage);
    const p = await host.restart({ hardKill: true });
    const up = await p.evaluate((oldOwned) => {
      const g = window.__rw, w = g.progress.wallet;
      return { version: g.progress.version, total: g.progress.score.total, balance: g.wallet.balance, owned: w.owned.slice(),
        ownsOld: oldOwned.map((k) => [k, g.wallet.owns(k)]), fuel: Math.round(g.fuel.level), ammo: g.progress.ammo,
        playing: !!g.player.vehicle || g.player.mode === 'foot' };
    }, fx.summary.wallet.owned);
    const ok = up.total === fx.summary.scoreTotal && up.ownsOld.every(([, o]) => o) && up.balance >= 0 && up.fuel === 100 && up.version >= fx.summary.version;
    // Put the lab's own progress back for the checks that follow.
    await p.evaluate((storage) => {
      window.__rw.loop.stop();
      localStorage.clear();
      for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
      Storage.prototype.setItem = Storage.prototype.removeItem = Storage.prototype.clear = () => {};
    }, kept);
    await host.restart({ hardKill: true });
    return { ok, data: { fixture: fx.source, expectTotal: fx.summary.scoreTotal, ...up } };
  },

  async 'backgrounding and resuming keeps the same session'({ page, host }) {
    if (!host.background) return { skip: 'host cannot background the app' };
    const before = await page.evaluate(() => ({ frames: window.__rw.drawn, t: window.__rw.time, boot: window.__rwStartMs, x: window.__rw.player.x }));
    const r = await host.background(10000);
    const p = r.page;
    await p.waitForTimeout(3000);
    const after = await p.evaluate(() => ({ frames: window.__rw.drawn, t: window.__rw.time, boot: window.__rwStartMs, x: window.__rw.player.x,
      paused: !!window.__rw.paused, hidden: document.hidden, lifecycle: window.__visLog || null }));
    const ok = after.boot === before.boot && after.frames > before.frames && !after.hidden && r.samePid !== false;
    return { ok, data: { before, after, samePid: r.samePid, pausedOnReturn: after.paused } };
  },

  // Owner decision 2026-12-23: a screen Android makes again mid-game comes back in the saved
  // place, paused, not at the title (src/core/resumenote.js, MainActivity.java).
  async 'a screen Android makes again mid-game comes back in place, paused'({ page, host }) {
    if (!host.remake) return { skip: 'host cannot remake the screen' };
    // On foot: a place the game saves (the loaned car of the opening and a mission's craft are not saved).
    await page.evaluate(() => { const g = window.__rw; if (g.menu.isOpen()) g.menu.close(); g.paused = false; if (g.player.vehicle) g.exitVehicle(); });
    await page.waitForTimeout(1500);
    const before = await page.evaluate(() => {
      const g = window.__rw;
      return { x: g.player.x, z: g.player.z, mode: g.player.mode, boot: window.__rwStartMs, balance: g.wallet.balance, total: g.progress.score.total };
    });
    const r = await host.remake();
    const p = r.page;
    if (!r.killed) return { ok: false, data: { before, why: 'the lab could not make Android take the app back (am kill left the process alive)' } };
    await p.waitForFunction(() => window.__rw && window.__rw.resumedAfterRemake && window.__rw.paused, null, { timeout: 60000, polling: 500 }).catch(() => {});
    await p.waitForTimeout(2500); // the veil lifts
    const after = await p.evaluate(() => {
      const g = window.__rw, boot = document.getElementById('boot');
      return { x: g.player.x, z: g.player.z, mode: g.player.mode, resumed: !!g.resumedAfterRemake, paused: !!g.paused, menuOpen: g.menu.isOpen(),
        titleShown: !!boot && boot.style.display !== 'none', titleCam: !!(g.titleCam && g.titleCam.active), balance: g.wallet.balance, total: g.progress.score.total,
        errors: g.errors && g.errors.count ? g.errors.count : 0 };
    });
    const ok = after.resumed && after.paused && !after.titleShown && !after.titleCam && before.mode === 'foot' && after.mode === 'foot' &&
      Math.hypot(after.x - before.x, after.z - before.z) < 5 && after.balance === before.balance && after.total === before.total;
    // The checks that follow start from driving (from the title too, if the game came back there).
    await p.evaluate(() => {
      const g = window.__rw, boot = document.getElementById('boot');
      if (boot && boot.style.display !== 'none') (document.querySelector('#continue:not([hidden])') || document.getElementById('play')).click();
      if (g.menu.isOpen()) g.menu.close();
      g.paused = false;
    });
    await p.waitForFunction(() => (window.__rw.player.vehicle || window.__rw.player.mode === 'foot') && !window.__rw.titleCam.active, null, { timeout: 60000, polling: 500 }).catch(() => {});
    return { ok, data: { before, after, native: r.native !== false } };
  },

  async 'portrait rotation keeps the landscape game'({ page, host }) {
    if (!host.rotate) return { skip: 'host cannot rotate' };
    const r = await host.rotate('portrait');
    await page.waitForTimeout(2500);
    const seen = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, frames: window.__rw.drawn,
      rotateCard: getComputedStyle(document.getElementById('rotate') || document.body).display }));
    await page.waitForTimeout(1500);
    const later = await page.evaluate(() => window.__rw.drawn);
    await host.rotate('landscape');
    await page.waitForTimeout(1500);
    const back = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    // The activity is sensorLandscape: Android keeps it landscape; a browser shows the rotate card.
    const ok = back.w > back.h && later > seen.frames && (r.native ? seen.w > seen.h : seen.rotateCard !== 'none');
    return { ok, data: { native: r.native, portrait: seen, back } };
  },

  async 'Android Back keeps progress and does not crash'({ page, host }) {
    if (!host.back) return { skip: 'host has no Back key' };
    // Start from driving: an earlier HOME (backgrounding check) now leaves the game paused on its pause menu
    // (0.58.22), where Back rightly leaves the app.
    await page.evaluate(() => { const g = window.__rw; if (g.menu.isOpen()) g.menu.close(); g.paused = false; });
    await page.waitForTimeout(500);
    const before = await page.evaluate(() => { window.__rw.economy.save(); return { balance: window.__rw.wallet.balance, total: window.__rw.progress.score.total }; });
    // Back closes the innermost screen first; only Back on the top pause menu may leave the app.
    const steps = [];
    let r = await host.back();
    let p = r.page;
    steps.push({ from: 'driving', outcome: r.outcome, crashed: r.crashed, paused: await p.evaluate(() => !!window.__rw.paused) });
    await p.evaluate(() => window.__rw.menu.open('fuel'));
    r = await host.back();
    p = r.page;
    steps.push({ from: 'pause sub-screen (Fuel)', outcome: r.outcome, crashed: r.crashed, menuOpen: await p.evaluate(() => window.__rw.menu.isOpen()) });
    await p.evaluate(() => { window.__rw.menu.close(); window.__rw.input.press('map'); });
    await p.waitForTimeout(1500);
    await p.evaluate(() => window.__rw.input.release('map'));
    const mapOpen = await p.evaluate(() => window.__rw.map.fullMap.isOpen());
    r = await host.back();
    p = r.page;
    steps.push({ from: 'full map', mapWasOpen: mapOpen, outcome: r.outcome, crashed: r.crashed, mapOpen: await p.evaluate(() => window.__rw.map.fullMap.isOpen()) });
    await p.evaluate(() => { if (window.__rw.menu.isOpen()) window.__rw.menu.close(); window.__rw.paused = false; });
    const after = await p.evaluate(() => ({ balance: window.__rw.wallet.balance, total: window.__rw.progress.score.total }));
    const stayed = steps.every((x) => x.outcome === 'stayed in the game');
    const ok = steps.every((x) => !x.crashed) && stayed && mapOpen && !steps[2].mapOpen && after.balance === before.balance && after.total === before.total;
    return { ok, data: { steps, before, after } };
  },

  // ---- First 60 seconds: a clean save, played like a first-time player ----
  async 'first 60 s: a clean save starts driving within 30 s of Play'(ctx) {
    if (!ctx.host.restart) return { skip: 'host cannot restart the app' };
    // Keep the lab's own progress, start from nothing, and put it back afterwards (last first-60 check).
    ctx.state.keptStorage = await ctx.page.evaluate(() => {
      const out = {};
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); out[k] = localStorage.getItem(k); }
      window.__rw.loop.stop();
      localStorage.clear();
      Storage.prototype.setItem = Storage.prototype.removeItem = Storage.prototype.clear = () => {};
      return out;
    });
    const t0 = Date.now();
    const p = await ctx.host.restart({ hardKill: true });
    const playMs = Date.now() - t0;
    await p.evaluate(installHelpers);
    const controls = await measureControls(p);
    const r = await p.evaluate(firstMinute);
    r.controls = controls;
    ctx.state.first60 = r;
    if (ctx.shot) await ctx.shot('first-60-end');
    const ok = r.fresh && r.movedAt !== null && r.movedAt <= 30 && r.driven > 150;
    return { ok, data: { appToPlayMs: playMs, startStreet: r.startStreet, contactAt: r.contactAt, steerSign: r.steerSign, stoppedS: r.stoppedS, fresh: r.fresh, car: r.car, movedAfterS: r.movedAt, driven: r.driven, note: 'seconds are simulated game time from Play' } };
  },
  async 'first 60 s: the starting car is a free modern starter'({ state }) {
    const r = state.first60;
    if (!r) return { skip: 'needs the first 60 s drive' };
    // Starters are the free cars of the shop (offer state "free"); the car you start in must be one of them,
    // or the car the game lends for the opening while that loan is out.
    return { ok: r.carFree && r.carKept, data: { car: r.car, freeStarters: r.freeStarters, onLoan: r.carLoaned, keptLook: r.carKept, paint: r.paint } };
  },
  async 'first 60 s: no fire, sparks or damage in ordinary driving'({ state }) {
    const r = state.first60;
    if (!r) return { skip: 'needs the first 60 s drive' };
    // Damage is judged only when nothing was hit; sparks and fire never without a hit.
    const ok = !r.fire && r.unexplainedSparks.length === 0 && (r.contacts > 0 || r.healthLost === 0);
    return { ok, data: { fire: r.fire, unexplainedSparks: r.unexplainedSparks, playerSparkSteps: r.playerSparkSteps,
      ambientSparksNoPlayerHit: r.additiveMax, ambientSparkAt: r.sparkAt, sparksAfterHits: r.hitSparks,
      contacts: r.contacts, contactAt: r.contactAt, healthLost: r.healthLost } };
  },
  async 'first 60 s: no invisible walls and never inside a building'({ state }) {
    const r = state.first60;
    if (!r) return { skip: 'needs the first 60 s drive' };
    return { ok: r.invisible.length === 0 && r.inside.length === 0, data: { invisible: r.invisible, insideBuilding: r.inside } };
  },
  async 'first 60 s: every driving control is on screen and big enough'({ state }) {
    const r = state.first60;
    if (!r) return { skip: 'needs the first 60 s drive' };
    return { ok: r.controls.bad.length === 0 && r.controls.found === 5, data: r.controls };
  },
  async 'first 60 s: FIRE in the first car does something'({ state }) {
    const r = state.first60;
    if (!r) return { skip: 'needs the first 60 s drive' };
    return { ok: r.fireResponse.any, data: r.fireResponse };
  },
  async 'first 60 s: world, camera and frames stay sound'(ctx) {
    const r = ctx.state.first60;
    if (!r) return { skip: 'needs the first 60 s drive' };
    const ok = r.gaps === 0 && r.camFar === 0 && r.nan === 0 && r.frames > 0;
    // Give the lab its own progress back for the checks that follow.
    if (ctx.state.keptStorage) {
      await ctx.page.evaluate((storage) => {
        window.__rw.loop.stop();
        localStorage.clear();
        for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
        Storage.prototype.setItem = Storage.prototype.removeItem = Storage.prototype.clear = () => {};
      }, ctx.state.keptStorage);
      await ctx.host.restart({ hardKill: true });
    }
    return { ok, data: { tileGaps: r.gaps, cameraTooFar: r.camFar, badNumbers: r.nan, frames: r.frames, camMax: r.camMax } };
  },
};

// A strict reader for the Save ZIP: local headers, central directory and CRC-32 of every entry.
export function readZip(buf) {
  const files = [];
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('ZIP has no end of central directory');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP central directory entry ' + n + ' is corrupt');
    const method = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    if (buf.readUInt32LE(off) !== 0x04034b50) throw new Error('ZIP local header for ' + name + ' is corrupt');
    const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const raw = buf.subarray(start, start + csize);
    const data = method === 0 ? raw : method === 8 ? inflateRawSync(raw) : null;
    files.push({ name, method, data, crcOk: !!data && data.length === usize && crc32(data) === crc });
    p += 46 + nlen + xlen + clen;
  }
  return files;
}


// The first minute of a new player, in the page: hold gas and follow the
// streets from the spawn (steering toward the lane 12 m ahead, turning at
// each corner onto the straightest street), drawing every 4th step.
// Records everything the first-60 checks read.
// Where each driving control can actually be touched, measured by hit
// testing: elementFromPoint over a 4 px grid of the viewport. Viewport
// points are the coordinates a finger lands on in every engine, whereas
// rectangles of elements under CSS zoom (the HUD size zooms the controls)
// come back in different spaces before Chromium 128's standardized zoom:
// WebView 109 and 124 put GAS at x 817 of an 800 px screen while the
// screenshot shows it on screen (runs 49993640251, 50019197716, 50033674289;
// the DevTools layout box is off the same way). The rectangles stay in the data for
// diagnosis; the verdict uses only the touchable region.
export async function measureControls(p) {
  return p.evaluate(() => {
    const W = innerWidth, H = innerHeight, STEP = 4;
    const want = [['.rw-btn.rw-gas', 'gas'], ['.rw-btn.rw-brake', 'brake'], ['.rw-wheel, .rw-st-wheel, .rw-stick', 'steering'], ['.rw-btn.rw-dbfire', 'fire'], ['.rw-btn.rw-pause', 'pause']];
    const shown = (e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.rw-off');
    const items = want.map(([sel, name]) => {
      const el = [...document.querySelectorAll(sel)].find(shown) || null;
      const r = el && el.getBoundingClientRect();
      // The steering wheel is a drawing over its touch zone: the zone under it takes the touch.
      const zone = name === 'steering' && el ? el.closest('.rw-stickzone') || document.querySelector('.rw-stickzone') : null;
      return { name, el, zone, rect: r && [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], x0: 1e9, y0: 1e9, x1: -1, y1: -1, n: 0 };
    });
    for (let y = STEP / 2; y < H; y += STEP) {
      for (let x = STEP / 2; x < W; x += STEP) {
        const top = document.elementFromPoint(x, y);
        if (!top) continue;
        for (const it of items) {
          if (!it.el) continue;
          const hit = it.el.contains(top) || (it.zone && top === it.zone);
          if (!hit) continue;
          it.n++;
          if (x < it.x0) it.x0 = x; if (y < it.y0) it.y0 = y; if (x > it.x1) it.x1 = x; if (y > it.y1) it.y1 = y;
        }
      }
    }
    const bad = [];
    let found = 0;
    const out = {};
    for (const it of items) {
      if (!it.el) { bad.push(it.name + ': missing'); continue; }
      found++;
      if (!it.n) { bad.push(it.name + ': shown but no point of the screen reaches it (covered or off screen)'); out[it.name] = { rect: it.rect }; continue; }
      const w = it.x1 - it.x0 + STEP, h = it.y1 - it.y0 + STEP;
      out[it.name] = { touch: [it.x0 - STEP / 2, it.y0 - STEP / 2, w, h], points: it.n, rect: it.rect };
      // The steering zone is a large area; the size rule is for buttons.
      if (it.name !== 'steering' && Math.min(w, h) < 40) bad.push(it.name + ': touchable area ' + w + 'x' + h + ' px');
    }
    const zoom = getComputedStyle(document.documentElement).zoom;
    return { found, bad, viewport: [W, H], method: 'hit test, 4 px grid', zoom, ua: (navigator.userAgent.match(/Chrome\/(\d+)/) || [])[1] || null, controls: out };
  });
}

async function firstMinute() {
  const g = window.__rw, L = window.__lab, c = g.city;
  const v = g.player.vehicle;
  const out = { fresh: g.progress.score.total === 0, car: v && v.spec.id,
    movedAt: null, driven: 0, fire: false, healthLost: 0, contacts: 0, contactAt: null, additiveMax: 0, sparkAt: null, playerSparkSteps: 0, unexplainedSparks: [],
    invisible: [], inside: [], gaps: 0, camFar: 0, camMax: 0, nan: 0, frames: 0 };
  if (!v) return out;
  // Which cars the shop gives for free, and whether this car is one.
  const free = [];
  for (const id of ['sedan', 'suv', 'pickup', 'compact', 'midsize', 'convertible', 'crossover', 'minivan']) {
    const o = g.wallet.offer('car-' + id);
    if (o && o.state === 'free') free.push(id);
  }
  out.freeStarters = free;
  const own = g.wallet.offer('car-' + v.spec.id);
  if (own && own.state === 'free' && !free.includes(v.spec.id)) free.push(v.spec.id);
  // Or the car on loan for the opening (owner decision 2026-12-22, core/loaner.js): never owned, lent by the
  // game itself, and only while that loan is out.
  out.carLoaned = v.loan === true && !!g.loaner && g.loaner.car === v && g.loaner.loan.kind === 'opening';
  out.carFree = free.includes(v.spec.id) || out.carLoaned;
  const u0 = v.mesh && v.mesh.userData;
  const paint0 = u0 && u0.body && u0.body.material.color.getHex();
  out.paint = paint0;
  // The drive.
  g.loop.stop();
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, moveX: 0, moveY: 0 });
  const adj = new Map();
  for (const e of c.edges) {
    for (const n of [e.a, e.b]) { if (!adj.has(n)) adj.set(n, []); adj.get(n).push(e); }
  }
  const W = g.world.collision;
  const health0 = v.health;
  const x0 = v.x, z0 = v.z;
  // Start on the street the car stands on: near, and lined up with the way it faces.
  let best = null, bd = 1e9;
  const hx = Math.cos(v.heading), hz = Math.sin(v.heading);
  for (const e of c.edges) {
    const a = c.nodes[e.a], b = c.nodes[e.b];
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((v.x - a.x) * dx + (v.z - a.z) * dz) / l2));
    const d = Math.hypot(a.x + dx * t - v.x, a.z + dz * t - v.z);
    const align = Math.abs(hx * e.ux + hz * e.uz);
    const cost = d + (1 - align) * 40;
    if (cost < bd) { bd = cost; best = e; }
  }
  out.startStreet = best && (best.name || best.cls);
  // Which way does steer +1 turn this car? Measured, not assumed (a short roll, then put back).
  const save0 = { x: v.x, z: v.z, h: v.heading };
  src.throttle = 1; src.steer = 1;
  for (let i = 0; i < 40; i++) g.step(1 / 60);
  let turn = v.heading - save0.h;
  while (turn > Math.PI) turn -= 2 * Math.PI;
  while (turn < -Math.PI) turn += 2 * Math.PI;
  const steerSign = turn >= 0 ? 1 : -1;
  src.throttle = 0; src.steer = 0;
  L.place(v, save0.x, save0.z, save0.h);
  for (let i = 0; i < 10; i++) g.step(1 / 60);
  out.steerSign = steerSign;
  let edge = best, toB = Math.cos(v.heading) * edge.ux + Math.sin(v.heading) * edge.uz >= 0;
  let prev = 0, stopSteps = 0, lastHit = -1000, hitSparks = 0;
  const cam = g.camera;
  // The game's own rhythm: its loop shows one picture per screen refresh
  // and at most MAX_STEPS = 3 steps in it (src/core/loop.js). So the drive
  // waits for the browser's next frame after each picture (bounded: a
  // hidden page must not hang the run). The tile streamer's worker hands
  // its tiles over in a message and works while the picture is on its way
  // to the screen; a drive that never returns to the browser gets neither.
  const nextFrame = () => new Promise((res) => {
    let done = false;
    const go = () => { if (!done) { done = true; res(); } };
    requestAnimationFrame(go);
    setTimeout(go, 250);
  });
  const STEPS_PER_PICTURE = 3; // src/core/loop.js MAX_STEPS
  for (let i = 0; i < 3600; i++) {
    const A = c.nodes[toB ? edge.a : edge.b], B = c.nodes[toB ? edge.b : edge.a];
    const ux = (B.x - A.x) / (edge.length || 1), uz = (B.z - A.z) / (edge.length || 1);
    if (Math.hypot(B.x - v.x, B.z - v.z) < 10) {
      // At the corner: the straightest next street, never straight back.
      let next = null, score = -2;
      for (const e of adj.get(toB ? edge.b : edge.a) || []) {
        if (e === edge || e.bridge) continue;
        const out1 = e.a === (toB ? edge.b : edge.a);
        if (e.oneway && !out1) continue;
        const ex = out1 ? e.ux : -e.ux, ez = out1 ? e.uz : -e.uz;
        const sc = ex * ux + ez * uz;
        if (sc > score) { score = sc; next = { e, out1 }; }
      }
      if (next) { edge = next.e; toB = next.out1; }
    }
    const A2 = c.nodes[toB ? edge.a : edge.b], B2 = c.nodes[toB ? edge.b : edge.a];
    const fx = (B2.x - A2.x) / (edge.length || 1), fz = (B2.z - A2.z) / (edge.length || 1);
    const side = edge.oneway ? 0 : (edge.median || 0) / 2 + (edge.laneW || 3.3) / 2;
    const along = Math.max(0, (v.x - A2.x) * fx + (v.z - A2.z) * fz) + 12;
    const tx = A2.x + fx * along - fz * side, tz = A2.z + fz * along + fx * side;
    let dh = Math.atan2(tz - v.z, tx - v.x) - v.heading;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    src.steer = steerSign * Math.max(-1, Math.min(1, dh * 2.5));
    const sp = Math.abs(v.speed);
    src.throttle = sp < 14 ? 1 : 0;
    src.brake = sp > 18 ? 1 : 0;
    const px = v.x, pz = v.z;
    g.step(1 / 60);
    // A picture every 3 steps (it was every 4: a third further per picture
    // than the game's loop can show). Without the return to the browser
    // the web lab, page clock 10 times fast, met 139 gaps; with it 0.
    if (i % STEPS_PER_PICTURE === 0) {
      g.draw(1, STEPS_PER_PICTURE / 60);
      out.frames++;
      await nextFrame();
    }
    const moved = Math.hypot(v.x - px, v.z - pz);
    out.driven += moved;
    if (out.movedAt === null && Math.hypot(v.x - x0, v.z - z0) > 3) out.movedAt = +(i / 60).toFixed(2);
    if (!Number.isFinite(v.x + v.z + v.heading)) out.nan++;
    if (v.onFire || v.burning) out.fire = true;
    if ((v.impact || 0) > 0) lastHit = i; // even a graze scrapes sparks
    if ((v.impact || 0) > 0.5) { out.contacts++; if (!out.contactAt) out.contactAt = { t: +(i / 60).toFixed(1), x: Math.round(v.x), z: Math.round(v.z), near: L.nearAny(v.x, v.z, 4) }; }
    // The player car's own scrape sparks (render/effects.js carMoments: over 4 m/s and touching or rubbing
    // within 0.1 s). Sparks with nothing visible to touch (no solid, no car) are the defect. The shared
    // additive pool also holds other cars' sparks and boosts, so it is recorded only as context.
    const now = g.time || 0;
    if (sp > 4 && (now - v.touchT < 0.1 || now - v.rubT < 0.1) && !v.wrecked) {
      out.playerSparkSteps++;
      if (!L.nearAny(v.x, v.z, (v.spec.length || 4.5) / 2 + 3) && !L.nearDynamic(v) &&
        out.unexplainedSparks.length < 5) out.unexplainedSparks.push({ t: +(i / 60).toFixed(1), x: Math.round(v.x), z: Math.round(v.z), speed: +sp.toFixed(1) });
    }
    const add = g.effects && g.effects.counts ? g.effects.counts().additive : 0;
    if (add > 0 && i - lastHit < 60) hitSparks = Math.max(hitSparks, add);
    else if (add > out.additiveMax) { out.additiveMax = add; if (!out.sparkAt) out.sparkAt = { t: +(i / 60).toFixed(1), x: Math.round(v.x), z: Math.round(v.z), speed: +sp.toFixed(1), impact: +(v.impact || 0).toFixed(2) }; }
    if (prev > 8 && (prev - sp) / prev > 0.4 && !L.nearAny(v.x, v.z, (v.spec.length || 4.5) / 2 + 3) &&
      !L.nearDynamic(v)) out.invisible.push({ t: +(i / 60).toFixed(1), x: Math.round(v.x), z: Math.round(v.z) });
    for (const b of W.boxes || []) if (b.tag !== 'lot' && v.x > b.x0 + 0.5 && v.x < b.x1 - 0.5 && v.z > b.z0 + 0.5 && v.z < b.z1 - 0.5 && (b.h === undefined || b.h > 1.5)) { if (out.inside.length < 5) out.inside.push({ t: +(i / 60).toFixed(1), x: Math.round(v.x), z: Math.round(v.z), tag: b.tag || '' }); break; }
    if (i % STEPS_PER_PICTURE === 0) {
      const s = g.cityMesh.userData.stream, t = s.tiles[s.tileOf(v.x, v.z)];
      if (!t || !t.group || !t.shown) out.gaps++;
      const cd = Math.hypot(cam.position.x - v.x, cam.position.z - v.z);
      out.camMax = Math.max(out.camMax, Math.round(cd));
      if (cd > 30) out.camFar++;
    }
    if (sp < 0.5 && out.movedAt !== null) stopSteps++;
    prev = sp;
  }
  out.driven = Math.round(out.driven);
  out.hitSparks = hitSparks;
  out.stoppedS = +(stopSteps / 60).toFixed(1);
  out.healthLost = Math.round(Math.max(0, health0 - v.health));
  const u = v.mesh && v.mesh.userData;
  out.carKept = g.player.vehicle === v && !!u && u.body.material.color.getHex() === paint0;
  // FIRE in the first car: does the game answer (a shot, a hint or a weapon pick)?
  const seen = [];
  const emit = g.events.emit;
  g.events.emit = function (name, ...rest) { seen.push(name); return emit.call(this, name, ...rest); };
  const toast = g.hud.toast;
  const toasts = [];
  g.hud.toast = function (text, ...rest) { toasts.push(String(text)); return toast.call(this, text, ...rest); };
  g.input.press('fire');
  for (let i = 0; i < 30; i++) g.step(1 / 60);
  g.input.release('fire');
  for (let i = 0; i < 30; i++) g.step(1 / 60);
  g.events.emit = emit;
  g.hud.toast = toast;
  const shots = seen.filter((n) => /shot|fire|shoot|weapon|projectile/i.test(n));
  out.fireResponse = { any: shots.length > 0 || toasts.length > 0, events: [...new Set(shots)].slice(0, 6), toasts: toasts.slice(0, 3),
    weapon: g.progress.wallet.gun || null };
  src.steer = src.throttle = src.brake = 0;
  g.loop.start();
  return out;
}

// Run the selected suites' checks in checks.json order (core is run by the caller).
// The two tile drives on an instance too slow to judge them (project manager,
// 2026-12-30). Evidence, Android lab, PR 473: the tile drives passed on every
// instance that reached the title in 43 to 81 s and met gaps only at 98, 118
// and 126 s, where one tile costs the main thread about 100 ms and the tile
// worker is starved (the owner's slower phone: title in 22 s, a tile in 47
// to 72 ms). Past SLOW_INSTANCE_TITLE_MS a failed tile drive says so. It
// STAYS FAILED, never a pass: the job gets one re-run, and a release still
// needs these drives to pass on an instance under the floor. A gap under the
// floor is a game defect. No other check has a floor.
export const SLOW_INSTANCE_TITLE_MS = 90000;
export const TILE_DRIVES = ['first 60 s: world, camera and frames stay sound', 'driven 80 m/s run stays on finished, shown tiles'];
/** The note for a failed tile drive on a slow instance ('' otherwise). titleMs: the profile's time to the title. */
export function slowInstanceNote(name, ok, titleMs) {
  if (ok || !TILE_DRIVES.includes(name) || !(titleMs > SLOW_INSTANCE_TITLE_MS)) return '';
  return `infrastructure: instance too slow (title after ${Math.round(titleMs / 1000)} s, floor ${SLOW_INSTANCE_TITLE_MS / 1000} s); failed, one re-run`;
}

export async function runSuites(ctx, suites, check) {
  await ctx.page.evaluate(installHelpers);
  for (const suite of suites) {
    if (suite === 'core' || suite === 'soak') continue;
    for (const name of SUITES[suite]) {
      const fn = CHECKS[name];
      const t0 = Date.now();
      let r;
      try {
        if (!fn) throw new Error('no implementation');
        r = await fn(ctx);
      } catch (error) {
        r = { ok: false, error: String(error && error.message || error).slice(0, 400) };
      }
      // A restart hands back a new page: follow it, and re-install the helpers.
      if (ctx.host.page && ctx.host.page !== ctx.page) ctx.page = ctx.host.page;
      await ctx.page.evaluate(installHelpers).catch(() => {});
      if (name === 'cold start reaches first drive' && r && r.data) ctx.state.coldStart = r.data;
      const ms = Date.now() - t0;
      // The police stars each check leaves behind: a later check can meet a wanted player
      // (the fuel check's video refill did), and this names the check that raised them.
      const stars = await ctx.page.evaluate(() => { const g = window.__rw; return g && g.player ? (g.police ? g.police.stars : g.player.wanted) | 0 : null; }).catch(() => null);
      if (r && r.skip) ctx.results.push({ suite, name, result: 'skipped', reason: r.skip, ms, stars });
      else {
        const slow = slowInstanceNote(name, !!(r && r.ok), ctx.titleMs);
        ctx.results.push({ suite, name, result: r && r.ok ? 'pass' : 'fail', ms, stars, data: r && r.data, error: r && r.error, ...(slow ? { infrastructure: slow } : {}) });
        check(!!(r && r.ok), name);
      }
      console.log('PLAY_LAB_CHECK ' + JSON.stringify(ctx.results.at(-1)).slice(0, 1500));
    }
  }
}
