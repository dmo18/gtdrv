// Long-drive glitch hunt (docs/STATUS.md "Glitch hunt"): plays 10 simulated
// minutes in headless Chromium at 780x360 with traffic and people on and the
// real chase camera, down a South Beach route (Ocean Drive, Collins,
// Washington, Lincoln Road, 5th Street, turns, stops at lights, the parked
// rows, the beach strip), and records every frame:
//   the simulated car's step against its speed, the drawn car against the
//   physics, the camera against the car, things that turn up inside 120 m,
//   the JavaScript time of the frame (over 33 and 50 ms), people within 6 m
//   ahead, seconds without progress, hits on props, walls and cars.
// It prints a ranked table of the worst anomalies with their places and
// writes docs/seen/hunt-<tier>-<label>.json.
//
// usage: node scripts/seen/hunt.mjs [--tier=normal|low] [--label=after] [--minutes=10] [--dist=<built folder>]
//                                   [--real=8] [--no-build] [--seed=20261206] [--tris] [--throttle=6]
//                                   [--route=north] [--mph=99]
// --tris: on every really drawn frame the triangles are split by what drew
// them (each mesh's nearest named part); the split of the peak frame and the
// mean split of frames over 100,000 are printed (to find what to cut on Low).
// The loop is the game's own (fixed 1/60 s steps under drawn frames of
// uneven length); the frame lengths are a seeded list, a minute as a 120 Hz
// phone gives them, then a minute as a 60 Hz one. Every `real`th frame is
// really drawn by WebGL (software here, far slower than a phone, so the
// draw time is reported apart); the others run everything but the GPU work.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const item = 'hunt';

// The route: crossings by street name, driven in order, then again.
const LEGS = [
  ['Ocean Drive', '9th Street'], 'beach', ['Ocean Drive', '5th Street'], ['Washington Avenue', '5th Street'], ['Washington Avenue', 'Lincoln Road'],
  ['Collins Avenue', 'Lincoln Road'], ['Collins Avenue', '13th Street'], ['Ocean Drive', '13th Street'], ['Ocean Drive', '10th Street'],
];
// --route=north: Collins north through North Beach to 43rd Street, back down to Ocean Drive and Washington
// (the fast drive of the 0.18.0 phone report: 31.8 ms traffic step at 97 mph).
const LEGS_NORTH = [
  ['Collins Avenue', '17th Street'], ['Collins Avenue', '26th Street'], ['Collins Avenue', '34th Street'], ['Collins Avenue', '41st Street'],
  ['Collins Avenue', '43rd Street'], ['Collins Avenue', '26th Street'], ['Collins Avenue', '14th Street'], ['Ocean Drive', '5th Street'],
  ['Washington Avenue', '5th Street'], ['Washington Avenue', '17th Street'],
];

// ---- in the page: triangles by what drew them (--tris) -----------------------
function triSplit() {
  const g = window.__rw, info = g.renderer.info;
  let P = Object.getPrototypeOf(g.scene);
  while (P && !Object.prototype.hasOwnProperty.call(P, 'onAfterRender')) P = Object.getPrototypeOf(P);
  if (!P) P = Object.getPrototypeOf(Object.getPrototypeOf(g.scene));
  const S = (window.__tris = { cur: new Map(), last: 0 });
  const label = (o) => {
    if (o.__triLbl) return o.__triLbl;
    let tag = '', name = '';
    for (let p = o; p && p !== g.scene; p = p.parent) {
      if (!tag && p.__huntTag) tag = p.__huntTag;
      if (!name && p.name) name = p.name;
      if (p.parent === g.scene && !tag) tag = p.name || p.type;
    }
    return (o.__triLbl = (tag ? tag + ' / ' : '') + (name || o.type));
  };
  P.onAfterRender = function () {
    const t = info.render.triangles;
    if (t < S.last) S.last = 0;
    const d = t - S.last;
    S.last = t;
    if (d > 0) { const k = label(this); S.cur.set(k, (S.cur.get(k) || 0) + d); }
  };
}

// ---- in the page: set up ----------------------------------------------------
function setup([legs, seed, real, tier, lowNear, fast]) {
  const g = window.__rw, c = g.city, N = c.nodes, E = c.edges;
  g.loop.stop();
  for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
  g.daynight.setHour(13);
  if (tier === 'low' && g.quality > 0.75) g.quality = 0.75; // the saved Low setting was not taken: set it now (programs then count both sets)
  g.session.startFresh();
  for (let i = 0; i < 30; i++) { g.step(1 / 60); if (i % 10 === 0) g.draw(1, 1 / 60); }
  const v = g.player.vehicle;
  // The street graph: shortest way between crossings, legal direction preferred, no walkways.
  const adj = N.map(() => []);
  for (const e of E) { adj[e.a].push(e); adj[e.b].push(e); }
  const cross = (a, b) => {
    let best = -1, bd = 1e9;
    for (let i = 0; i < N.length; i++) {
      let ha = false, hb = false;
      for (const e of adj[i]) { if (e.name === a) ha = true; if (e.name === b) hb = true; }
      if (ha && hb) return i;
      // Not a shared node: the node on street a nearest to street b.
      if (ha) for (const e of E) if (e.name === b) { const d = Math.hypot(N[e.a].x - N[i].x, N[e.a].z - N[i].z); if (d < bd) { bd = d; best = i; } }
    }
    return best;
  };
  const nearestNode = (x, z) => { let b = 0, bd = 1e9; for (let i = 0; i < N.length; i++) { const d = Math.hypot(N[i].x - x, N[i].z - z); if (d < bd && adj[i].length) { bd = d; b = i; } } return b; };
  const path = (from, to) => {
    const dist = new Float64Array(N.length).fill(1e12), prev = new Int32Array(N.length).fill(-1), via = new Array(N.length).fill(null), done = new Uint8Array(N.length);
    dist[from] = 0;
    for (;;) {
      let u = -1, ud = 1e12;
      for (let i = 0; i < N.length; i++) if (!done[i] && dist[i] < ud) { ud = dist[i]; u = i; }
      if (u < 0 || u === to) break;
      done[u] = 1;
      for (const e of adj[u]) {
        const w = e.a === u ? e.b : e.a;
        const legal = e.a === u || !e.oneway;
        const cost = e.length * (e.ped ? 60 : 1) * (legal ? 1 : 8);
        if (ud + cost < dist[w]) { dist[w] = ud + cost; prev[w] = u; via[w] = e; }
      }
    }
    const out = [];
    for (let n = to; n !== from && prev[n] >= 0; n = prev[n]) out.unshift({ e: via[n], from: prev[n], to: n });
    return out;
  };
  // Points every 10 m in the driving lane of each edge (the offset rule of scripts/seen.mjs routeAhead).
  const pts = [];
  let lastDir = null;
  const lanePts = (e, from) => {
    const to = e.a === from ? e.b : e.a, a = N[from], b = N[to];
    const ux = (b.x - a.x) / e.length, uz = (b.z - a.z) / e.length;
    const lw = e.laneW || 3.3, ctr = e.center || 0;
    const sdiv = (e.off || 0) - e.width / 2 + 0.3 + (e.parkL || 0) + (e.lanesB || 0) * lw + ctr / 2;
    const fwd = e.a === from, legal = fwd || !e.oneway;
    const o = !legal ? -(sdiv + 0.5 * lw) : fwd ? sdiv + ctr / 2 + 0.5 * lw : -sdiv + ctr / 2 + 0.5 * lw;
    // A turn into this edge: the last points of the edge before and the first here are taken slowly.
    const turn = pts.length > 0 && lastDir && Math.abs(lastDir.ux * uz - lastDir.uz * ux) > 0.35;
    if (turn) for (let k = pts.length - 1; k >= Math.max(0, pts.length - 2); k--) pts[k].slow = true;
    lastDir = { ux, uz };
    let first = turn;
    for (let d = 9; d < e.length - 7; d += 10) { pts.push({ x: a.x + ux * d - uz * o, z: a.z + uz * d + ux * o, street: e.name || '?', signal: false, off: false, slow: first, node: to }); first = false; }
    pts.push({ x: b.x - ux * 6 - uz * o, z: b.z - uz * 6 + ux * o, street: e.name || '?', signal: !!b.signal, off: false, slow: false, node: to });
  };
  let at = nearestNode(v.x + Math.cos(v.heading) * 30, v.z + Math.sin(v.heading) * 30);
  const here = c.streetAt(v.x, v.z);
  if (here && here.edge >= 0) {
    // First down the street the car stands on, to its next crossing.
    const e = E[here.edge], from = Math.cos(v.heading) * e.ux + Math.sin(v.heading) * e.uz >= 0 ? e.a : e.b;
    at = e.a === from ? e.b : e.a;
    for (let d = 12; d < 200; d += 10) {
      const x = v.x + Math.cos(v.heading) * d, z = v.z + Math.sin(v.heading) * d;
      if (Math.hypot(N[at].x - x, N[at].z - z) < 10 || Math.hypot(N[at].x - v.x, N[at].z - v.z) < d) break;
      pts.push({ x, z, street: e.name || '?', signal: false, off: false, slow: false });
    }
  }
  const names = [];
  for (let lap = 0; lap < 4; lap++) {
    for (const leg of legs) {
      if (leg === 'beach') {
        // Off the street at this crossing: on down the street's own direction, over the lawn onto the sand and back.
        const n = N[at], u = lastDir || { ux: 0, uz: 1 };
        const sgn = -u.uz > 0 ? 1 : -1, ex = -u.uz * sgn, ez = u.ux * sgn; // the side of the street toward the sea (east)
        for (const [al, side] of [[40, 20], [80, 45], [130, 80], [200, 90], [260, 70], [310, 35], [350, 8]]) pts.push({ x: n.x + u.ux * al + ex * side, z: n.z + u.uz * al + ez * side, street: 'beach strip', signal: false, off: true, slow: false });
        at = nearestNode(n.x + u.ux * 365, n.z + u.uz * 365);
        lastDir = null;
        names.push('beach strip');
        continue;
      }
      const to = cross(leg[0], leg[1]);
      if (to < 0 || to === at) continue;
      for (const s of path(at, to)) { lanePts(s.e, s.from); if (names[names.length - 1] !== s.e.name) names.push(s.e.name); }
      at = to;
    }
  }
  // After a respawn: a street way from where the car now stands to the route's next street point.
  const replan = (x, z, i) => {
    let j = i, n = 0;
    while ((pts[j].off || pts[j].node === undefined) && n++ < pts.length) j = (j + 1) % pts.length;
    const node = pts[j].node;
    let jEnd = j;
    while (pts[(jEnd + 1) % pts.length].node === node && jEnd + 1 < pts.length) jEnd++;
    if (jEnd < i) return i;
    const from = nearestNode(x, z);
    const keep = pts.splice(0, pts.length), head = keep.slice(0, i), tail = keep.slice(jEnd + 1);
    lastDir = null;
    for (const sg of path(from, node)) lanePts(sg.e, sg.from); // fills pts
    const ins = pts.splice(0, pts.length);
    for (const q of head) pts.push(q);
    for (const q of ins) pts.push(q);
    for (const q of tail) pts.push(q);
    return i;
  };
  // Timing of every system, so a long frame names its cause.
  const sysNames = ['core'], sysMs = [0], sysWorst = [{ ms: 0 }];
  const wrap = (s, fn, idx) => {
    const f = s[fn];
    if (typeof f !== 'function') return;
    s[fn] = function (a, b) { const t = performance.now(); try { return f.call(this, a, b); } finally { const d = performance.now() - t; sysMs[idx] += d; const w = sysWorst[idx]; if (d > w.ms && window.__hunt && window.__hunt.steps > 0) { const v = g.player.vehicle; w.ms = d; w.fn = fn; w.t = Math.round(window.__hunt.steps / 60); w.x = v ? Math.round(v.x) : 0; w.z = v ? Math.round(v.z) : 0; } if (fn === 'fixedUpdate' && window.__hunt && window.__hunt.steps > 0) { if (d > 4) w.over4 = (w.over4 || 0) + 1; w.sum = (w.sum || 0) + d; w.n = (w.n || 0) + 1; } } };
  };
  g.systems.forEach((s) => { const idx = sysNames.push(s.name || '?') - 1; sysMs.push(0); sysWorst.push({ ms: 0 }); wrap(s, 'fixedUpdate', idx); wrap(s, 'always', idx); wrap(s, 'render', idx); });
  // The city streamer is called from the draw, outside the systems.
  const st = g.cityMesh.userData.stream;
  if (st) { const idx = sysNames.push('stream') - 1; sysMs.push(0); sysWorst.push({ ms: 0 }); wrap(st, 'update', idx); }
  const hits = { crash: 0, impact: 0, prop: 0, respawn: 0 };
  g.events.on('vehicleCrash', (a, b) => { if (a === g.player.vehicle || b === g.player.vehicle) hits.crash++; });
  g.events.on('vehicleImpact', (q) => { if (q === g.player.vehicle) hits.impact++; });
  g.events.on('propBreak', () => { hits.prop++; });
  const H = (window.__hunt = {
    pts, replan, i: 0, fast, seed: seed >>> 0, real, realRender: g.renderer.render, sysNames, sysMs, sysWorst, hits,
    src: g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false }),
    steps: 0, frames: 0, realFrames: 0, acc: 0, alpha: 0, meters: 0,
    px: v.x, pz: v.z, ph: v.heading, psp: 0, lastHit: -999, lastTeleport: -999,
    stuck: 0, sincePoint: 0, dodge: 0, dodgeSide: 1, stuckS: 0, stopT: 0, signalN: 0, reverse: 0, respawns: 0, noProg: 0,
    lastRel: null, lastMx: v.x, lastMz: v.z, lastCy: 0, lastSteer: 0, lastShown: 0,
    anomalies: [], counts: {}, work: [], drawReal: [], heapStep: 0, heapDraw: 0, heapDrops: 0, maxSlice: 0, gcWork: [],
    seenCar: new WeakSet(), pedWas: new WeakMap(), pedLane: new WeakMap(), tileShown: new Map(), programs: 0, programsStart: 0,
    visId: 0, maxCalls: 0, maxTris: 0, sumCalls: 0, sumTris: 0, recJumps: 0, recLong: 0,
    over: { ms8: 0, ms16: 0, ms33: 0, ms50: 0 }, sysTop: {}, laneNear: 0, inBuilding: 0, overlap: 0, maxOff: 0,
    pops: {}, propToggles: 0,
    // A street tile first shown this near (m) is late: 40 m inside the Low tier's near distance, 240 m on Normal.
    lateR: tier === 'low' ? lowNear - 40 : 240,
  });
  for (const q of g.vehicles) H.seenCar.add(q);
  return { points: pts.length, meters: Math.round(pts.length * 10), streets: names.join(' > ').slice(0, 900), vehicle: v.spec.id, x: v.x, z: v.z, tier: g.graphics.tierNow().name, quality: g.quality, programs: g.renderer.info.programs ? g.renderer.info.programs.length : 0, systems: sysNames.length };
}

// ---- in the page: one chunk of the drive -------------------------------------
function chunk([maxSteps, chunkSteps, cap]) {
  const g = window.__rw, H = window.__hunt, c = g.city, cam = g.camera, STEP = 1 / 60, T = window.THREE_NS;
  const src = H.src, pts = H.pts;
  const st = g.cityMesh.userData.stream;
  const note = (kind, value, limit, v, extra) => {
    H.counts[kind] = (H.counts[kind] || 0) + 1;
    const a = { kind, value: +value.toFixed(3), score: +(value / limit).toFixed(2), t: +(H.steps / 60).toFixed(1), x: Math.round(v.x), z: Math.round(v.z), mph: Math.round(Math.abs(v.speed) * 2.237), ...extra };
    // Keep the 40 worst of each kind.
    const list = H.anomalies;
    let n = 0, low = -1;
    for (let k = 0; k < list.length; k++) if (list[k].kind === kind) { n++; if (low < 0 || list[k].score < list[low].score) low = k; }
    if (n < 40) list.push(a);
    else if (a.score > list[low].score) list[low] = a;
  };
  const rnd = () => (H.seed = (Math.imul(H.seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const frameS = () => {
    const r = rnd(), fast = ((H.steps / 3600) | 0) % 2 === 0;
    if (fast) return (r < 0.004 ? 50 + rnd() * 40 : r < 0.02 ? 33.3 : r < 0.08 ? 16.7 : 8.33 + (rnd() - 0.5) * 2) / 1000;
    return (r < 0.03 ? 50 + rnd() * 40 : r < 0.15 ? 33.3 : r < 0.5 ? 16.7 + (rnd() - 0.5) * 4 : 16.7) / 1000;
  };
  const frustum = H.frustum || (H.frustum = { m: null });
  const end = Math.min(maxSteps, H.steps + chunkSteps);
  const slots = g.peds ? g.peds.slots : [];
  while (H.steps < end) {
    let v = g.player.vehicle;
    if (!v) { g.respawnPlayer(); g.step(STEP); H.steps++; continue; }
    const dt = frameS();
    H.acc += dt;
    let n = 0;
    for (let k = 0; k < H.sysMs.length; k++) H.sysMs[k] = 0;
    const mem = !!performance.memory, heap0 = mem ? performance.memory.usedJSHeapSize : 0;
    const tw0 = performance.now();
    while (H.acc >= STEP && n < (cap || 5)) {
      if (H.i >= pts.length) H.i = 0;
      let p = pts[H.i];
      while (Math.hypot(p.x - v.x, p.z - v.z) < (p.slow ? 4.5 : 7)) {
        if (p.signal && ++H.signalN % 3 === 0) H.stopT = 180; // a stop at every third light
        H.i = (H.i + 1) % pts.length;
        H.sincePoint = 0;
        p = pts[H.i];
      }
      let d = Math.atan2(p.z - v.z, p.x - v.x) - v.heading;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      const sp = Math.hypot(v.vx || 0, v.vz || 0);
      const hx = Math.cos(v.heading), hz = Math.sin(v.heading);
      // Off the road the driver looks 12 m ahead and steers round what stands there (palms, benches, lamps).
      if (p.off && H.steps % 6 === 0) {
        const look = (a) => g.collision.lineClear(v.x, v.z, v.x + Math.cos(v.heading + a) * 12, v.z + Math.sin(v.heading + a) * 12);
        H.avoid = 0;
        if (!look(Math.max(-0.5, Math.min(0.5, d)))) H.avoid = look(d + 0.55) ? 0.55 : look(d - 0.55) ? -0.55 : look(d + 1.1) ? 1.1 : -1.1;
      }
      if (p.off) d += H.avoid || 0; else H.avoid = 0;
      // A car close ahead in the lane: hold back as a driver would.
      let blocked = false;
      for (let k = 0; k < g.vehicles.length; k++) {
        const q = g.vehicles[k];
        if (q === v || q.kind !== 'car') continue;
        if (H.fast && Math.abs(q.speed || 0) < 1 && !q.traffic) continue; // fast: parked cars stand at the curb, beside the lane
        const qx = q.x - v.x, qz = q.z - v.z, al = qx * hx + qz * hz, lat = Math.abs(-qx * hz + qz * hx);
        if (al > 1 && al < 7 + sp * (H.fast ? 0.2 : 1.1) && lat < (H.fast ? 1.1 : 1.5)) blocked = true;
        // --mph: a car further ahead near the lane is passed on its far side (a fast driver weaves).
        else if (H.fast && al > 1 && al < 12 + sp * 1.5 && lat < 3) { H.pass = 45; H.passSide = -qx * hz + qz * hx > 0 ? -1 : 1; }
        if (qx * qx + qz * qz < 0.8 * 0.8) H.overlap++;
      }
      let want = p.off ? 9 : H.fast || 13.4;
      const nx = pts[(H.i + 1) % pts.length], nx2 = pts[(H.i + 2) % pts.length];
      if (p.slow || nx.slow || (nx2.slow && sp > 9)) want = 5;
      // --mph: fast on the straights, braking (about 7 m/s2) in time for a slow point or a light stop ahead.
      if (H.fast && !p.off && want > 5) {
        const look = Math.min(30, Math.ceil((sp * sp) / 14 / 10) + 2);
        for (let k = 1; k <= look; k++) { const q = pts[(H.i + k) % pts.length]; if (q.slow || q.off || (q.signal && (H.signalN + 1) % 3 === 0)) { want = Math.min(want, Math.max(5, Math.sqrt(25 + 14 * Math.max(0, k * 10 - 10)))); break; } }
      }
      if (Math.abs(d) > 0.45 && !(H.pass > 0 && Math.abs(d) < 0.8)) want = Math.min(want, 4.5);
      if (H.stopT > 0) { H.stopT--; want = 0; }
      if (blocked) want = 0;
      if (H.pass > 0) {
        // Aim 3.5 m to the side of the route point, away from the car being passed.
        H.pass--;
        const ax = p.x - hz * 3.5 * H.passSide, az = p.z + hx * 3.5 * H.passSide;
        d = Math.atan2(az - v.z, ax - v.x) - v.heading;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
      }
      src.steer = Math.max(-1, Math.min(1, d * 2 + (H.dodge > 0 ? H.dodgeSide * 0.9 : 0)));
      if (H.dodge > 0) H.dodge--;
      src.throttle = sp < want ? 1 : 0;
      src.brake = sp > want * 1.15 || want === 0 ? 1 : 0;
      if (H.fast) {
        // (Signed: a brake held at a standstill backs the car up, and the unsigned speed then
        // kept it backing at 10 m/s for good. Held still with the handbrake instead.)
        const fsp = v.speed || 0;
        src.throttle = fsp < want ? 1 : 0;
        src.brake = want > 0 ? (fsp > want * 1.15 ? 1 : 0) : fsp > 0.5 ? 1 : 0;
        src.handbrake = want === 0 && fsp <= 0.5;
      }
      // No progress to the next route point (not while waiting at a light or behind a car that moves on):
      // back out and go round after 5 and 9 s, respawn after 14 s (all counted).
      if (want > 0 && sp < 0.5) H.stuck++; else if (sp > 2) H.stuck = 0;
      if (blocked && sp < 0.5) H.noProg++; else if (sp > 2) H.noProg = 0;
      if (H.stopT > 0 || (blocked && H.noProg < 480)) H.sincePoint = Math.min(H.sincePoint, 120);
      else H.sincePoint++;
      if (H.stuck > 120 || H.sincePoint > 300) H.stuckS += STEP;
      if (H.reverse > 0) { H.reverse--; H.lastReverse = H.steps; src.steer = -src.steer; src.throttle = 0; src.brake = 1; src.handbrake = false; }
      else if (H.sincePoint === 300 || H.sincePoint === 540) { H.reverse = 90; H.dodge = 240; H.dodgeSide = H.sincePoint === 300 ? 1 : -1; }
      if (H.sincePoint > 840) {
        H.stuck = 0; H.sincePoint = 0; H.respawns++; H.lastTeleport = H.steps;
        note('stuck, respawned', 14, 5, v, { street: p.street });
        g.respawnPlayer();
        v = g.player.vehicle;
        if (!v) break;
        // Carry on by the streets from where the respawn put the car (a respawn on the beach leg ends it).
        H.i = H.replan(v.x, v.z, H.i);
        H.px = v.x; H.pz = v.z; H.ph = v.heading; H.psp = 0;
      }
      const impactsBefore = H.hits.impact + H.hits.crash;
      g.step(STEP);
      H.acc -= STEP; n++; H.steps++;
      v = g.player.vehicle;
      if (!v) break;
      // The step the car made, in its own frame of the step before.
      const dx = v.x - H.px, dz = v.z - H.pz, fx = Math.cos(H.ph), fz = Math.sin(H.ph);
      const along = dx * fx + dz * fz;
      if (H.hits.impact + H.hits.crash > impactsBefore || v.impact > 0) {
        if (H.steps - H.lastHit > 30) {
          const car = H.hits.crash > (H.crashSeen || 0);
          let what = '';
          if (!car) {
            const fx2 = v.x + Math.cos(v.heading) * 2.2, fz2 = v.z + Math.sin(v.heading) * 2.2;
            let bd = 4;
            for (const q of c.props || []) { const dd = Math.hypot(q.x - fx2, q.z - fz2); if (dd < bd) { bd = dd; what = 'street ' + (q.kind || q.type || 'prop'); } }
            if (!what && c.inBuilding && c.inBuilding(fx2, fz2, 1.5)) what = 'building';
            if (!what) { const l = c.lotAt ? c.lotAt(fx2, fz2) : null; what = l ? 'something on a ' + l.type + ' lot' : c.onRoad && c.onRoad(fx2, fz2) ? 'something on the road' : 'something off the road'; }
          }
          note(car ? 'hit a car' : 'hit a wall or prop', Math.max(1, v.impact || 1), 1, v, { street: p.street, what, onRoad: c.onRoad && c.onRoad(v.x, v.z) ? 1 : 0 });
        }
        H.crashSeen = H.hits.crash;
        H.lastHit = H.steps;
      }
      const clean = H.steps - H.lastHit > 45 && H.steps - H.lastTeleport > 30 && H.steps - (H.lastReverse || -999) > 90 && !(v.speed < 0);
      if (clean && H.psp > 3) {
        if (along < -0.005) note('sim car stepped backward', -along, 0.05, v, { street: p.street });
        const jump = Math.abs(along - H.psp * STEP);
        if (jump > 0.15) note('sim car step differs from its speed', jump, 0.15, v, { along: +along.toFixed(3), want: +(H.psp * STEP).toFixed(3), street: p.street });
      }
      H.meters += Math.hypot(dx, dz);
      H.px = v.x; H.pz = v.z; H.ph = v.heading; H.psp = Math.hypot(v.vx || 0, v.vz || 0);
      if (H.psp > (H.maxSp || 0)) H.maxSp = H.psp;
      if (H.psp > 26.8) H.over60 = (H.over60 || 0) + 1;
      if (c.inBuilding && c.inBuilding(v.x, v.z)) { H.inBuilding++; if (H.inBuilding % 60 === 1) note('car inside a building', 1, 1, v, { street: p.street }); }
      // People close ahead in the lane.
      const hx2 = Math.cos(v.heading), hz2 = Math.sin(v.heading);
      for (let k = 0; k < slots.length; k++) {
        const q = slots[k].ped;
        if (!q.active) { H.pedWas.set(q, false); H.pedLane.set(q, false); continue; }
        const qx = q.x - v.x, qz = q.z - v.z, al = qx * hx2 + qz * hz2, lat = Math.abs(-qx * hz2 + qz * hx2), dist = Math.hypot(qx, qz);
        if (!H.pedWas.get(q)) {
          H.pedWas.set(q, true);
          if (H.steps > 180 && H.steps - H.lastTeleport > 120 && q.state !== 'sitting' && dist < 40 && al > 0 && lat < 12 && H.psp > 3) note('person appeared ahead', 40 - dist, 10, v, { dist: +dist.toFixed(1), state: q.state || '?' });
        }
        const lane = H.psp > 4 && al > 1.5 && al < 6 && lat < 1.6;
        if (lane && !H.pedLane.get(q)) { H.laneNear++; note('person within 6 m ahead in the lane', 6 - al + 1, 1, v, { ahead: +al.toFixed(1), state: (q.state || '?') + (c.onRoad && c.onRoad(q.x, q.z) ? '/road' : '/walk'), street: p.street }); }
        H.pedLane.set(q, lane);
      }
    }
    // The game's own rule for a frame over the cap (core/loop.js): 0.17.0 dropped everything left after 5 steps.
    if (cap) { if (H.acc >= STEP) H.acc = STEP * 0.999999; } else if (n === 5) H.acc = 0;
    v = g.player.vehicle;
    if (!v) continue;
    const alpha = H.acc / STEP;
    const isReal = H.frames % H.real === 0;
    g.renderer.render = isReal ? H.realRender : () => {};
    const built0 = st ? st.stats.built : 0, cars0 = g.vehicles.length;
    const heap1 = mem ? performance.memory.usedJSHeapSize : 0;
    if (isReal && window.__tris) { window.__tris.cur.clear(); window.__tris.last = 0; }
    const td0 = performance.now();
    g.draw(alpha, dt);
    const td1 = performance.now();
    const heap2 = mem ? performance.memory.usedJSHeapSize : 0;
    if (heap1 > heap0) H.heapStep += heap1 - heap0;
    if (heap2 > heap1) H.heapDraw += heap2 - heap1;
    if (heap1 < heap0 - 100000 || heap2 < heap1 - 100000) { H.heapDrops++; H.gcWork.push(td1 - tw0); }
    if (st && H.steps > 240 && st.stats.frameSliceMs > H.maxSlice) H.maxSlice = st.stats.frameSliceMs;
    H.frames++;
    const stepMs = td0 - tw0, drawMs = td1 - td0;
    // ---- frame time (JavaScript only on the frames not sent to the GPU) ----
    let top = 0, top2 = 0, sum = 0;
    for (let k = 1; k < H.sysMs.length; k++) { sum += H.sysMs[k]; if (H.sysMs[k] > H.sysMs[top] || top === 0) { top2 = top; top = k; } else if (top2 === 0 || H.sysMs[k] > H.sysMs[top2]) top2 = k; }
    H.sysMs[0] = Math.max(0, stepMs + drawMs - sum);
    if (!isReal) {
      const work = stepMs + drawMs;
      H.work.push(work);
      if (work > 8.3) H.over.ms8++;
      if (work > 16.7) H.over.ms16++;
      if (work > 33.4) H.over.ms33++;
      if (work > 50) H.over.ms50++;
      if (work > 16.7) {
        const core = H.sysMs[0] > H.sysMs[top] ? 0 : top;
        const name = H.sysNames[core];
        H.sysTop[name] = (H.sysTop[name] || 0) + 1;
        note('long frame (JavaScript)', work, 16.7, v, { steps: n, stepMs: +stepMs.toFixed(1), drawMs: +drawMs.toFixed(1), top: H.sysNames[top] + ' ' + H.sysMs[top].toFixed(1), next: top2 ? H.sysNames[top2] + ' ' + H.sysMs[top2].toFixed(1) : '', core: +H.sysMs[0].toFixed(1), tile: st ? (st.stats.frameSlice || '') + ' ' + st.stats.frameSliceMs.toFixed(1) : '', newTiles: st ? st.stats.built - built0 : 0, newCars: g.vehicles.length - cars0 });
      }
    } else {
      H.realFrames++;
      H.drawReal.push(drawMs);
      const info = g.renderer.info, gr = g.graphics || {};
      const calls = gr.calls || info.render.calls, tris = gr.triangles || info.render.triangles;
      const S = window.__tris;
      if (S) {
        if (tris > H.maxTris) H.triPeak = { tris, t: +(H.steps / 60).toFixed(1), x: Math.round(v.x), z: Math.round(v.z), split: [...S.cur].sort((a, b) => b[1] - a[1]) };
        if (tris > 100000) { H.triOverN = (H.triOverN || 0) + 1; H.triOver = H.triOver || {}; for (const [k, n2] of S.cur) H.triOver[k] = (H.triOver[k] || 0) + n2; }
        if (tris > 120000) H.triOver120 = (H.triOver120 || 0) + 1;
      }
      H.maxCalls = Math.max(H.maxCalls, calls); H.maxTris = Math.max(H.maxTris, tris); H.sumCalls += calls; H.sumTris += tris;
      const progs = info.programs ? info.programs.length : 0;
      if (!H.programsStart) H.programsStart = progs;
      if (H.programs && progs > H.programs) note('shader program compiled mid-drive', progs - H.programs, 1, v, { programs: progs, drawMs: +drawMs.toFixed(0) });
      H.programs = Math.max(H.programs, progs);
    }
    // ---- the drawn car against the physics, and the camera against the car ----
    const mp = v.mesh.position;
    const ex = v.px + (v.x - v.px) * alpha, ez = v.pz + (v.z - v.pz) * alpha;
    const off = Math.hypot(mp.x - ex, mp.z - ez);
    H.maxOff = Math.max(H.maxOff, off);
    const settled = H.steps - H.lastHit > 60 && H.steps - H.lastTeleport > 60 && H.steps - (H.lastReverse || -999) > 90 && !(v.speed < 0);
    if (off > 0.35 && settled) note('drawn car off its physics', off, 0.35, v, { drift: +(v.drift || 0).toFixed(2) });
    const hx = Math.cos(v.heading), hz = Math.sin(v.heading);
    const shown = H.steps * STEP + alpha * STEP, moved = shown - H.lastShown;
    H.lastShown = shown;
    const rel = (mp.x - cam.position.x) * hx + (mp.z - cam.position.z) * hz;
    if (H.lastRel !== null && settled && H.psp > 4) {
      const mAlong = (mp.x - H.lastMx) * hx + (mp.z - H.lastMz) * hz;
      const straight = Math.abs(v.steer || 0) < 0.15 && Math.abs(H.lastSteer) < 0.15;
      if (mAlong < -0.02) note('drawn car moved backward', -mAlong, 0.05, v, { frameMs: +(dt * 1000).toFixed(1), steps: n });
      const err = Math.abs(mAlong - H.psp * moved);
      if (err > 0.2 && straight) note('drawn car step differs from its speed', err, 0.2, v, { frameMs: +(dt * 1000).toFixed(1), steps: n, moved: +mAlong.toFixed(2), want: +(H.psp * moved).toFixed(2) });
      const dRel = Math.abs(rel - H.lastRel);
      if (dRel > 0.2 && straight) note('camera lurch against the car', dRel, 0.2, v, { frameMs: +(dt * 1000).toFixed(1), steps: n });
      const dy = Math.abs(cam.position.y - H.lastCy);
      if (dy > 0.12) note('camera height jump', dy, 0.12, v, { frameMs: +(dt * 1000).toFixed(1) });
    }
    H.lastRel = rel; H.lastMx = mp.x; H.lastMz = mp.z; H.lastCy = cam.position.y; H.lastSteer = v.steer || 0;
    // ---- things that turn up inside 120 m ----
    // Cars: a new one, in view, with a clear line from the camera.
    const inView = (x, y, z) => {
      const e = cam.matrixWorldInverse.elements, pe = cam.projectionMatrix.elements;
      const vx = e[0] * x + e[4] * y + e[8] * z + e[12], vy = e[1] * x + e[5] * y + e[9] * z + e[13], vz = e[2] * x + e[6] * y + e[10] * z + e[14];
      if (vz > -0.5) return false;
      return Math.abs((pe[0] * vx) / -vz) < 0.95 && Math.abs((pe[5] * vy) / -vz) < 0.95;
    };
    const fresh = H.steps - H.lastTeleport > 120 && H.steps > 240;
    for (let k = 0; k < g.vehicles.length; k++) {
      const q = g.vehicles[k];
      if (H.seenCar.has(q)) continue;
      H.seenCar.add(q);
      if (!fresh || q.kind !== 'car' || !q.mesh || !q.mesh.visible) continue;
      const dist = Math.hypot(q.x - cam.position.x, q.z - cam.position.z);
      if (dist < 120 && inView(q.x, 0.8, q.z) && g.collision.lineClear(cam.position.x, cam.position.z, q.x, q.z)) note('car appeared in view inside 120 m', 120 - dist, 30, v, { dist: +dist.toFixed(0), what: q.traffic ? 'traffic' : q.parked ? 'parked' : q.police ? 'police' : 'other', spec: q.spec.id });
    }
    // Street tiles: the first frame a tile is shown, and how near it was (it should switch at the tier's near distance).
    if (st && st.tiles) {
      for (let k = 0; k < st.tiles.length; k++) {
        const t = st.tiles[k], was = H.tileShown.get(k) || false, now = !!(t.group && t.shown);
        if (now && !was && fresh) {
          const x = cam.position.x, z = cam.position.z;
          const ddx = x < t.x0 ? t.x0 - x : x > t.x1 ? x - t.x1 : 0, ddz = z < t.z0 ? t.z0 - z : z > t.z1 ? z - t.z1 : 0, dd = Math.hypot(ddx, ddz);
          H.pops.tile = (H.pops.tile || 0) + 1;
          if (dd < H.lateR) note('street tile shown late (near)', H.lateR + 40 - dd, 40, v, { dist: +dd.toFixed(0) });
        }
        H.tileShown.set(k, now);
      }
    }
    // Every mesh of the scene on the really drawn frames: one that was hidden (or not there) last time and is in view inside 120 m now.
    if (isReal && T) {
      const id = ++H.visId;
      for (let k = 0; k < g.vehicles.length; k++) { const m = g.vehicles[k].mesh; if (m && !m.__huntTag) m.__huntTag = 'car ' + (g.vehicles[k].traffic ? 'traffic' : g.vehicles[k].parked ? 'parked' : 'other'); }
      if (!frustum.m) { frustum.m = new T.Matrix4(); frustum.f = new T.Frustum(); frustum.b = new T.Box3(); frustum.s = new T.Sphere(); }
      frustum.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      frustum.f.setFromProjectionMatrix(frustum.m);
      const walk = (o, tag) => {
        if (!o.visible) return;
        const name = o.__huntTag || o.name || (o.isSkinnedMesh ? 'person' : '') || '';
        if (name && !tag) tag = name; else if (name && tag.split('/').length < 3) tag = tag + '/' + name;
        if (o.isMesh && o.geometry) {
          const was = o.__hv === id - 1 || o.__hv === id;
          const first = o.__hv === undefined;
          o.__hv = id;
          if (!was && fresh && id > 3 && !(o.isInstancedMesh && o.count === 0)) {
            const geo = o.geometry;
            if (!geo.boundingBox && geo.attributes && geo.attributes.position) { try { geo.computeBoundingBox(); } catch { geo.boundingBox = null; } }
            if (geo.boundingBox && isFinite(geo.boundingBox.min.x)) {
              frustum.b.copy(geo.boundingBox).applyMatrix4(o.matrixWorld);
              const dist = frustum.b.distanceToPoint(cam.position);
              const size = frustum.b.getBoundingSphere(frustum.s).radius;
              if (dist < 120 && size > 0.3 && frustum.f.intersectsBox(frustum.b)) {
                const key = (tag || o.type) + (first ? ' (new)' : ' (shown)');
                H.pops[key] = (H.pops[key] || 0) + 1;
                // A big batch reaches from the camera to far off: only a compact thing has a meaningful distance.
                if (size < 60 && !/^car|person|personmesh/.test(key)) note('object turned up inside 120 m', 120 - dist, 40, v, { dist: +dist.toFixed(0), what: key, size: +size.toFixed(1) });
              }
            }
          }
        }
        const ch = o.children;
        for (let k = 0; k < ch.length; k++) walk(ch[k], tag);
      };
      walk(g.scene, '');
    }
  }
  src.steer = src.throttle = src.brake = 0;
  src.handbrake = false;
  g.renderer.render = H.realRender;
  // The flight recorder over the same 20 s: does it see what the hunt sees?
  if (g.flight && g.flight.summary) { const s = g.flight.summary(20); H.recJumps += s.jumps.length; H.recLong += s.long; H.recLast = { frames: s.frames, seconds: +s.seconds.toFixed(1), jumps: s.jumps.slice(0, 3), worstMs: s.worstMs }; }
  const v = g.player.vehicle;
  return { steps: H.steps, frames: H.frames, meters: Math.round(H.meters), i: H.i, x: v ? Math.round(v.x) : 0, z: v ? Math.round(v.z) : 0, street: pts[H.i] ? pts[H.i].street : '', cars: g.vehicles.length, stuckS: +H.stuckS.toFixed(1), respawns: H.respawns };
}

function finish() {
  const g = window.__rw, H = window.__hunt;
  const pct = (list, q) => { if (!list.length) return 0; const s = list.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
  const r = (x) => Math.round(x * 100) / 100;
  const st = g.cityMesh.userData.stream;
  return {
    numbers: {
      simSeconds: r(H.steps / 60), frames: H.frames, framesDrawnByGpu: H.realFrames, metersDriven: Math.round(H.meters), averageMph: r((H.meters / (H.steps / 60)) * 2.237), maxMph: Math.round((H.maxSp || 0) * 2.237), secondsOver60mph: r((H.over60 || 0) / 60),
      jsFrameMs_p50: r(pct(H.work, 0.5)), jsFrameMs_p95: r(pct(H.work, 0.95)), jsFrameMs_p99: r(pct(H.work, 0.99)), jsFrameMs_max: r(pct(H.work, 1)),
      jsFramesOver8ms: H.over.ms8, jsFramesOver16ms: H.over.ms16, jsFramesOver33ms: H.over.ms33, jsFramesOver50ms: H.over.ms50,
      gpuFrameMs_p50: r(pct(H.drawReal, 0.5)), gpuFrameMs_p99: r(pct(H.drawReal, 0.99)), gpuFrameMs_max: r(pct(H.drawReal, 1)),
      heapKbPerStep: r(H.heapStep / 1024 / Math.max(1, H.steps)), heapKbPerDraw: r(H.heapDraw / 1024 / Math.max(1, H.frames)), heapCollections: H.heapDrops, frameMsAtCollection_max: r(pct(H.gcWork, 1)),
      drawCalls_max: H.maxCalls, drawCalls_avg: Math.round(H.sumCalls / Math.max(1, H.realFrames)), triangles_max: H.maxTris, triangles_avg: Math.round(H.sumTris / Math.max(1, H.realFrames)),
      programs_start: H.programsStart, programs_end: H.programs,
      hitsOnCars: H.hits.crash, impactSteps: H.hits.impact, propsBroken: H.hits.prop, peopleWithin6mAhead: H.laneNear,
      stuckSeconds: r(H.stuckS), respawns: H.respawns, stepsInsideBuilding: H.inBuilding, stepsOverlappingCar: H.overlap, drawnCarMaxOffsetM: r(H.maxOff),
      tilesBuilt: st ? st.stats.built : 0, tileWorstSliceMs: r(H.maxSlice), recorderJumps: H.recJumps, recorderLongFrames: H.recLong,
    },
    worstCalls: H.sysNames.map((n, k) => ({ name: n, ...H.sysWorst[k], ms: r(H.sysWorst[k].ms) })).filter((w) => w.ms > 0).sort((a, b) => b.ms - a.ms),
    tris: H.triPeak ? { peak: H.triPeak, framesOver100k: H.triOverN || 0, framesOver120k: H.triOver120 || 0, meanOver100k: Object.entries(H.triOver || {}).map(([k, n]) => [k, Math.round(n / H.triOverN)]).sort((a, b) => b[1] - a[1]) } : null,
    counts: H.counts, pops: H.pops, slowestSystem: H.sysTop, anomalies: H.anomalies, recorderLast: H.recLast || null, tileWorst: st ? st.stats.worst : null,
  };
}

// ---- node side -----------------------------------------------------------------
async function loadChromium() {
  try {
    return (await import('playwright')).chromium;
  } catch {
    return createRequire('/opt/node-tools/node_modules/')('playwright').chromium;
  }
}

export async function hunt(flags = {}) {
  const { buildGame, serve } = await import('../build.mjs');
  if (!flags['no-build'] && !flags.dist) await buildGame();
  const tier = flags.tier === 'low' ? 'low' : 'normal';
  const minutes = Number(flags.minutes) || 10, real = Number(flags.real) || 12, seed = Number(flags.seed) || 20261206;
  const server = flags.dist ? await serve(0, resolve(String(flags.dist))) : await serve(0);
  const chromium = await loadChromium();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
  const page = await browser.newPage({ viewport: { width: 780, height: 360 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(600000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });
  // The Low tier as a phone that chose it starts: from the saved setting, so the warm-up compiles the Low set.
  if (tier === 'low') await page.addInitScript(() => { try { localStorage.setItem('rustwater.save.v1', JSON.stringify({ version: 4, settings: { quality: 0.75, qualityBenchmarked: true, qualityChosen: true } })); } catch { /* no storage */ } });
  await page.goto(`http://127.0.0.1:${server.address().port}/?autostart&map=south-beach`);
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 150000 });
  // The game builds its car shapes in idle slots behind the title (render/graphics.js prebuild); a player
  // is still reading the title then. Give it the same few seconds before the drive begins.
  await page.waitForTimeout(6000);
  // three.js for the frustum test of the pop-in walk, from the game's own bundle (the camera's classes).
  await page.evaluate(() => {
    const g = window.__rw, cam = g.camera;
    const M4 = cam.matrixWorld.constructor, V3 = cam.position.constructor;
    // Box3, Sphere and Frustum are not reachable from the camera: small stand-ins with the methods the walk uses.
    class Box3 {
      constructor() { this.min = new V3(); this.max = new V3(); }
      copy(b) { this.min.copy(b.min); this.max.copy(b.max); return this; }
      applyMatrix4(m) {
        const e = m.elements, a = this.min, b = this.max;
        let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
        for (let i = 0; i < 8; i++) {
          const x = i & 1 ? b.x : a.x, y = i & 2 ? b.y : a.y, z = i & 4 ? b.z : a.z;
          const px = e[0] * x + e[4] * y + e[8] * z + e[12], py = e[1] * x + e[5] * y + e[9] * z + e[13], pz = e[2] * x + e[6] * y + e[10] * z + e[14];
          x0 = Math.min(x0, px); y0 = Math.min(y0, py); z0 = Math.min(z0, pz); x1 = Math.max(x1, px); y1 = Math.max(y1, py); z1 = Math.max(z1, pz);
        }
        a.set(x0, y0, z0); b.set(x1, y1, z1);
        return this;
      }
      distanceToPoint(p) { const dx = Math.max(this.min.x - p.x, 0, p.x - this.max.x), dy = Math.max(this.min.y - p.y, 0, p.y - this.max.y), dz = Math.max(this.min.z - p.z, 0, p.z - this.max.z); return Math.hypot(dx, dy, dz); }
      getBoundingSphere(s) { s.radius = Math.hypot(this.max.x - this.min.x, this.max.y - this.min.y, this.max.z - this.min.z) / 2; return s; }
    }
    class Frustum {
      constructor() { this.p = new Float64Array(24); }
      setFromProjectionMatrix(m) {
        const e = m.elements, p = this.p;
        const row = (i, a, b, c, d) => { const l = Math.hypot(a, b, c) || 1; p[i * 4] = a / l; p[i * 4 + 1] = b / l; p[i * 4 + 2] = c / l; p[i * 4 + 3] = d / l; };
        row(0, e[3] - e[0], e[7] - e[4], e[11] - e[8], e[15] - e[12]);
        row(1, e[3] + e[0], e[7] + e[4], e[11] + e[8], e[15] + e[12]);
        row(2, e[3] + e[1], e[7] + e[5], e[11] + e[9], e[15] + e[13]);
        row(3, e[3] - e[1], e[7] - e[5], e[11] - e[9], e[15] - e[13]);
        row(4, e[3] - e[2], e[7] - e[6], e[11] - e[10], e[15] - e[14]);
        row(5, e[3] + e[2], e[7] + e[6], e[11] + e[10], e[15] + e[14]);
        return this;
      }
      intersectsBox(b) {
        const p = this.p;
        for (let i = 0; i < 6; i++) {
          const a = p[i * 4], bb = p[i * 4 + 1], c = p[i * 4 + 2];
          if (a * (a > 0 ? b.max.x : b.min.x) + bb * (bb > 0 ? b.max.y : b.min.y) + c * (c > 0 ? b.max.z : b.min.z) + p[i * 4 + 3] < 0) return false;
        }
        return true;
      }
    }
    window.THREE_NS = { Matrix4: M4, Box3, Frustum, Sphere: class { constructor() { this.radius = 0; } } };
  });
  // The loop rule of the code under test: --cap=5 for a build of the 0.17.0 code (--dist), else this tree's.
  const cap = flags.cap ? Number(flags.cap) === 5 ? 0 : Number(flags.cap) : (await import('../../src/core/loop.js')).MAX_STEPS || 0;
  // --throttle=6: the processor slowed six times (Chromium's own throttle), nearer a phone than this machine.
  const throttle = Number(flags.throttle) || 1;
  if (throttle > 1) { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle }); }
  if (flags.tris) await page.evaluate(triSplit);
  const { NEAR_BY_TIER } = await import('../../src/render/realcity.js');
  // --route=north and --mph=99: the fast drive north (top speed on the straights).
  const legs = flags.route === 'north' ? LEGS_NORTH : LEGS, fast = Number(flags.mph) > 0 ? Number(flags.mph) / 2.237 : 0;
  const info = await page.evaluate(setup, [legs, seed, real, tier, NEAR_BY_TIER[0], fast]);
  console.log(`hunt: ${tier} tier (${info.tier}, quality ${info.quality}, ${info.programs} programs at the start), ${minutes} min, car ${info.vehicle}, route of ${info.meters} m a lap, loop cap ${cap || 5}`);
  console.log('route: ' + info.streets);
  const maxSteps = Math.round(minutes * 3600), t0 = Date.now();
  for (;;) {
    const p = await page.evaluate(chunk, [maxSteps, 1200, cap]);
    console.log(`  ${(p.steps / 60).toFixed(0)} s: ${p.meters} m, on ${p.street} (${p.x}, ${p.z}), ${p.cars} craft, stuck ${p.stuckS} s, respawns ${p.respawns}, ${((Date.now() - t0) / 1000).toFixed(0)} s real`);
    if (p.steps >= maxSteps) break;
  }
  const res = await page.evaluate(finish);
  // The Send feedback report of the last 20 s of this drive, as the player would copy it.
  res.report = await page.evaluate(() => (window.__rw.flight ? window.__rw.flight.report({ version: 'hunt', width: innerWidth, height: innerHeight, dpr: devicePixelRatio, ua: '' }) : ''));
  res.pageErrors = errors;
  await browser.close();
  server.close();
  return { tier, minutes, real, seed, throttle, ...res };
}

export function printTable(res) {
  const n = res.numbers;
  console.log('\nNUMBERS');
  for (const k of Object.keys(n)) console.log('  ' + k.padEnd(28) + n[k]);
  if (res.tris) {
    const T = res.tris, p = T.peak;
    console.log(`\nTRIANGLES AT THE PEAK FRAME: ${p.tris} at t ${p.t} (${p.x}, ${p.z}); frames over 100k ${T.framesOver100k}, over 120k ${T.framesOver120k}`);
    for (const [k, n] of p.split.slice(0, 30)) console.log('  ' + String(n).padStart(8) + '  ' + k);
    console.log('MEAN SPLIT OF FRAMES OVER 100k');
    for (const [k, n] of T.meanOver100k.slice(0, 30)) console.log('  ' + String(n).padStart(8) + '  ' + k);
  }
  console.log('\nANOMALY COUNTS');
  for (const [k, v] of Object.entries(res.counts).sort((a, b) => b[1] - a[1])) console.log('  ' + String(v).padStart(6) + '  ' + k);
  console.log('\nTURNED UP INSIDE 120 m, by what (really drawn frames only)');
  for (const [k, v] of Object.entries(res.pops).sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log('  ' + String(v).padStart(6) + '  ' + k);
  console.log('\nLONG FRAMES BY SLOWEST PART: ' + JSON.stringify(res.slowestSystem));
  console.log('\nSLOWEST SINGLE CALL OF EACH PART (ms' + (res.throttle > 1 ? ', processor slowed ' + res.throttle + ' times' : '') + '; the place is where the car was)');
  // The eight slowest, and traffic and people always (the two step hitches hunted so far).
  for (const w of (res.worstCalls || []).filter((w, k) => k < 8 || w.name === 'traffic' || w.name === 'peds')) console.log(`  ${String(w.ms).padStart(8)}  ${w.name.padEnd(14)} ${w.fn || ''}  t ${w.t}  (${w.x}, ${w.z})  steps over 4 ms ${w.over4 || 0}, average step ${w.n ? (w.sum / w.n).toFixed(2) : '-'} ms`);
  console.log('\nWORST ANOMALIES (ranked by size against its limit; t in s, x z in map m)');
  const byKind = {};
  for (const a of res.anomalies) (byKind[a.kind] = byKind[a.kind] || []).push(a);
  const top = [];
  for (const k in byKind) top.push(...byKind[k].sort((a, b) => b.score - a.score).slice(0, 4));
  top.sort((a, b) => b.score - a.score);
  for (const a of top.slice(0, 40)) {
    const { kind, value, score, t, x, z, mph, ...rest } = a;
    console.log(`  ${String(score).padStart(7)}x  ${kind.padEnd(38)} ${String(value).padStart(8)}  t ${String(t).padStart(5)}  (${x}, ${z})  ${mph} mph  ${JSON.stringify(rest)}`);
  }
  if (res.pageErrors.length) console.log('\nPAGE ERRORS\n  ' + res.pageErrors.slice(0, 10).join('\n  '));
}

// The seen harness entry (npm run seen -- hunt): a short Normal drive, judged only on page errors.
export async function run(h) {
  await h.close();
  const res = await hunt({ 'no-build': true, minutes: h.quick ? 1 : 3, tier: h.flags.tier, real: 8 });
  printTable(res);
  return { numbers: res.numbers, pass: res.pageErrors.length === 0 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const flags = {};
  for (const a of process.argv.slice(2)) if (a.startsWith('--')) { const [k, v] = a.slice(2).split('='); flags[k] = v === undefined ? true : v; }
  const res = await hunt(flags);
  printTable(res);
  const label = flags.label || 'run';
  mkdirSync(join(ROOT, 'docs/seen'), { recursive: true });
  const file = join(ROOT, 'docs/seen', `hunt-${res.tier}-${label}.json`);
  writeFileSync(file, JSON.stringify(res, null, 1) + '\n');
  console.log('\nwritten ' + file);
  process.exit(res.pageErrors.length ? 1 : 0);
}
