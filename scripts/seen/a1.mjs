// A1 South Beach slice and real feel (docs/DESIGN_SB.md 2.4, 2.5): the
// proof in the running game. Run: npm run seen -- a1 --map=south-beach
//   - a fresh profile starts in South Beach on Ocean Drive at 10th Street;
//   - a profile saved in the Beach inside the slice wakes at the same spot;
//   - the picker shows South Beach and five Preview tags (picture);
//   - load time and JS memory of South Beach against the Beach preview;
//   - the speedometer: 30 mph shown, 1,000 m in 74.6 s within 1 percent;
//   - the three reference trips by a law-abiding driver at noon with the
//     game's traffic (signals as drawn, stop signs a full stop of 1 s,
//     limits from edge.mph, the car ahead kept at a gap), their trip meter
//     and the phone's ETA (core/realfeel.js etaSeconds) against them;
//   - a 10 km scripted drive in node with the game's physics and traffic
//     driver (scripts/longdrive.mjs): stuck, off road, mesh faults;
//   - pictures of the main streets (mid block and at a junction).
// --quick: the trips and the long drive are shortened (2 km), fewer pictures.
import fs from 'node:fs';
import { createMiamiCity } from '../../src/world/miami.js';
import { canDrive, lanePoint, lanesPerDirection } from '../../src/world/citygen.js';
import { etaSeconds, etaWithin, TRIPS, METERS_PER_MILE, holdSeconds, SIGNAL_PLANS } from '../../src/core/realfeel.js';
import { SAVE_KEY } from '../../src/core/save.js';
import { MAP_CHOICE_KEY } from '../../src/world/maps.js';

export const item = 'a1';
const SB = 'south-beach';

// Thresholds (2.5).
const SPEEDO_TOL = 0.01, ETA_TOL = 0.2;
const LONG_STUCK = 0, LONG_OFFROAD = 2, LONG_MESH = 2;

const data = JSON.parse(fs.readFileSync(new URL('../../src/world/data/south-beach.json', import.meta.url), 'utf8'));
const city = createMiamiCity(data, { region: SB });

// Nodes where street `a` meets street `b`.
function meets(a, b) {
  const out = [];
  for (const n of city.nodes) {
    let ha = false, hb = false;
    for (const id of n.edges) { const e = city.edges[id]; if (e.name === a) ha = true; if (e.name === b) hb = true; }
    if (ha && hb) out.push(n.id);
  }
  return out;
}
// The legal way along `street` from its junction with `from` to `to`.
function streetPath(street, from, to) {
  const S = meets(street, from), T = new Set(meets(street, to));
  const dist = new Float64Array(city.nodes.length).fill(Infinity), prev = new Int32Array(city.nodes.length).fill(-1);
  const q = [];
  for (const s of S) { dist[s] = 0; q.push(s); }
  while (q.length) {
    q.sort((x, y) => dist[y] - dist[x]);
    const u = q.pop();
    for (const id of city.nodes[u].edges) {
      const e = city.edges[id];
      if (e.name !== street || !canDrive(e, u)) continue;
      const v = e.a === u ? e.b : e.a;
      if (dist[u] + e.length < dist[v]) { dist[v] = dist[u] + e.length; prev[v] = id; q.push(v); }
    }
  }
  let end = -1;
  for (const t of T) if (end < 0 || dist[t] < dist[end]) end = t;
  if (end < 0 || dist[end] === Infinity) return null;
  const steps = [];
  for (let v = end; prev[v] >= 0;) { const e = city.edges[prev[v]]; const u = e.a === v ? e.b : e.a; steps.unshift({ e, from: u }); v = u; }
  return { steps, length: dist[end] };
}
// Lane points every 3 m on the right-hand lane, with the limit; the stop
// lines of signals and stop signs on the way (not at the first node).
function tripRoute(street, from, to) {
  const p = streetPath(street, from, to);
  if (!p) return null;
  const pts = [], stops = [], P = { x: 0, z: 0, heading: 0 };
  let signals = 0, stopSigns = 0;
  for (const { e, from: u } of p.steps) {
    const lane = lanesPerDirection(e, e.a === u) - 1, i0 = pts.length;
    for (let d = 0; d < e.length; d += 3) {
      lanePoint(city, e, u, d, lane, P);
      pts.push({ x: +P.x.toFixed(2), z: +P.z.toFixed(2), mph: e.mph });
    }
    const T = city.nodes[e.a === u ? e.b : e.a];
    const minor = !e.avenue || T.edges.every((id) => city.edges[id].avenue);
    const kind = T.signal ? 'signal' : T.stop && minor ? 'stop' : '';
    if (kind) {
      const line = Math.max(1, e.length - ((e.horizontal ? T.hx : T.hz) + 1.5));
      const i = i0 + Math.floor(line / 3), last = stops[stops.length - 1];
      // Two nodes of one junction (a divided road) within 36 m: one stop for the ETA.
      if (!(last && last.kind === kind && i - last.i < 12)) { if (kind === 'signal') signals++; else stopSigns++; }
      stops.push({ i, node: T.id, hor: !!e.horizontal, kind });
    }
  }
  return { pts, stops, length: p.length, edges: p.steps.map((s) => s.e), signals, stopSigns, plans: SIGNAL_PLANS };
}

// The in-page law-abiding driver. Signal state as systems/traffic.js reads
// it (world/citygen.js signalState with the cycle the game runs today).
const DRIVE_TRIP = ([route, maxS, drawEvery]) => {
  const g = window.__rw, v = g.player.vehicle, N = g.city.nodes;
  const SIG = { cycle: 24, green: 9, amber: 2.5 };
  const PL = route.plans;
  const light = (n, hor) => {
    if (!n.signal) return 'green';
    if (n.plan) {
      // A plan of core/realfeel.js (world/citygen.js signalState).
      const p = PL[n.plan], off = n.phase !== undefined ? n.phase : n.offset !== undefined ? n.offset : (n.sigC === undefined ? n.id : n.sigC) * 7;
      let t = ((g.time || 0) + off) % n.plan;
      if (t < 0) t += n.plan;
      if (hor === n.mainH) return t < p[0] ? 'green' : t < p[0] + p[1] ? 'amber' : 'red';
      const u = t - (p[0] + p[1] + p[2]);
      return u >= 0 && u < p[3] ? 'green' : u >= p[3] && u < p[3] + p[4] ? 'amber' : 'red';
    }
    const off = n.phase !== undefined ? n.phase : (n.sigC === undefined ? n.id : n.sigC) * 7;
    let t = ((g.time || 0) + off) % SIG.cycle;
    if (t < 0) t += SIG.cycle;
    const mine = hor ? t : (t + SIG.cycle / 2) % SIG.cycle;
    return mine < SIG.green ? 'green' : mine < SIG.green + SIG.amber ? 'amber' : 'red';
  };
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
  const pts = route.pts, stops = route.stops, n = pts.length;
  const odo0 = g.progress.stats.distance || 0;
  let k = 0, steps = 0, held = 0, redStops = 0, wasStopped = false, dist = 0, px = v.x, pz = v.z, si = 0, topMph = 0;
  const cars = (g.traffic && g.traffic.cars) || [];
  const slots = (g.peds && g.peds.slots) || [];
  let yieldS = 0, why = '', pushS = 0, whyCar = null, whyAl = null;
  // Cars left on the road without a driver (a1 stall: a bus off a ramp).
  const left = [], seenLeft = new Set();
  const whyS = {};
  while (k < n - 2 && steps < maxS * 60) {
    const fx = Math.cos(v.heading), fz = Math.sin(v.heading);
    while (k < n - 1 && ((pts[k].x - v.x) * fx + (pts[k].z - v.z) * fz < 2)) k++;
    while (si < stops.length && stops[si].i < k - 1) { si++; held = 0; }
    const aim = pts[Math.min(k + 3, n - 1)];
    let d = Math.atan2(aim.z - v.z, aim.x - v.x) - v.heading;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const sp = Math.abs(v.speed || 0);
    let target = (pts[k].mph || 25) * 0.44704;
    why = 'limit';
    // The next stop line.
    if (si < stops.length) {
      const s = stops[si], dl = (s.i - k) * 3;
      let stop = false;
      if (s.kind === 'signal') {
        const l = light(N[s.node], s.hor);
        stop = l === 'red' || (l === 'amber' && dl > (sp * sp) / (2 * 5));
      } else if (held < 1) {
        stop = true;
        if (sp < 0.3 && dl < 4) held += 1 / 60;
      }
      if (stop) { target = Math.min(target, Math.sqrt(2 * 2.5 * Math.max(0, dl - 1))); why = s.kind; }
    }
    // The car ahead in the lane: any craft on the road (traffic, or one
    // left standing in the lane), not the parked cars at the curb.
    for (let c = 0; c < g.vehicles.length; c++) {
      const o = g.vehicles[c];
      if (o === v || o.parked || (o.y || 0) > 2.5 || !Number.isFinite(o.x)) continue;
      const rx = o.x - v.x, rz = o.z - v.z, along = rx * fx + rz * fz, lat = -rx * fz + rz * fx;
      if (along > 0 && along < 35 && Math.abs(lat) < 2.0) { target = Math.min(target, Math.sqrt(2 * 2.5 * Math.max(0, along - 9))); why = 'car'; whyCar = o; whyAl = [along, lat]; }
    }
    // People on the road ahead (a crosswalk, a person stepping out): yield.
    for (let q = 0; q < slots.length; q++) {
      const pd = slots[q].ped;
      if (!pd || !pd.active) continue;
      const rx = pd.x - v.x, rz = pd.z - v.z, along = rx * fx + rz * fz, lat = -rx * fz + rz * fx;
      if (along > 0 && along < 16 && Math.abs(lat) < 2.6 && g.city.onRoad(pd.x, pd.z)) {
        target = Math.min(target, Math.sqrt(2 * 3 * Math.max(0, along - 4)));
        why = 'ped ' + q + ' ' + Math.round(pd.x) + ',' + Math.round(pd.z) + ' ' + (pd.state || pd.mode || '');
        if (sp < 0.5) yieldS += 1 / 60;
      }
    }
    src.steer = Math.max(-1, Math.min(1, d * 2.2));
    const err = target - sp;
    src.throttle = err > 0 ? Math.min(1, err * 0.6) : 0;
    src.brake = err < -0.3 ? Math.min(1, -err * 0.5 + (target < 0.2 ? 0.6 : 0)) : 0;
    { const w = why.split(' ')[0]; whyS[w] = (whyS[w] || 0) + 1 / 60; }
    if (steps % 30 === 0) {
      for (const o of g.vehicles) {
        if (o === v || o.kind !== 'car' || o.driver || o.parked || seenLeft.has(o)) continue;
        seenLeft.add(o);
        if (left.length < 12) left.push({ t: +(steps / 60).toFixed(1), body: o.spec && o.spec.body, x: +o.x.toFixed(1), z: +o.z.toFixed(1), d: Math.round(Math.hypot(o.x - v.x, o.z - v.z)), wrecked: !!o.wrecked, crashWreck: !!o.crashWreck, combatHit: !!o.combatHit, towed: !!o.towed, burning: !!o.burning, bailed: !!o.bailed, health: Math.round(o.health), maxH: o.spec && o.spec.health, by: o.lastHitBy === v ? 'me' : o.lastHitBy ? (o.lastHitBy.kind || 'x') : '', kindHit: o.lastKind || '', impact: +(o.impact || 0).toFixed(1) });
      }
    }
    // Pressing on and not moving for 30 s: stuck (it will not arrive; stop early).
    pushS = src.throttle > 0.3 && sp < 0.1 ? pushS + 1 / 60 : 0;
    if (pushS > 30) break;
    if (sp < 0.2 && !wasStopped) { wasStopped = true; redStops++; }
    if (sp > 2) wasStopped = false;
    g.__tick(1, steps % drawEvery === 0 ? 1 : 0, true);
    dist += Math.hypot(v.x - px, v.z - pz); px = v.x; pz = v.z;
    topMph = Math.max(topMph, sp * 2.23694);
    steps++;
  }
  let blocker = null;
  if (why === 'car' && whyCar) {
    const w = whyCar;
    blocker = { along: +whyAl[0].toFixed(2), lat: +whyAl[1].toFixed(2), x: +w.x.toFixed(2), z: +w.z.toFixed(2), heading: +w.heading.toFixed(2), speed: +(w.speed || 0).toFixed(2), kind: w.kind, body: w.spec && w.spec.body, traffic: cars.indexOf(w) >= 0, driver: !!w.driver, bailed: !!w.bailed, wrecked: !!w.wrecked };
  }
  const last = ['thr', +src.throttle.toFixed(2), 'brk', +src.brake.toFixed(2), 'steer', +src.steer.toFixed(2), 'speed', +Math.abs(v.speed || 0).toFixed(2)];
  src.steer = src.throttle = src.brake = 0;
  src.brake = 1;
  g.__tick(90, 0, false);
  src.brake = 0;
  const near = [];
  if (k < n - 2) {
    for (let c = 0; c < cars.length; c++) {
      const o = cars[c];
      if (o && Math.hypot(o.x - v.x, o.z - v.z) < 60) near.push([o.spec && o.spec.body, Math.round(o.x), Math.round(o.z), +(o.speed || 0).toFixed(1), o.driver ? Object.keys(o.driver).filter((q) => /stop|yield|oncoming|exit|box|busy/i.test(q)).map((q) => q + '=' + JSON.stringify(o.driver[q])).join(' ') : Object.keys(o).slice(0, 12).join(',')]);
    }
  }
  if (k < n - 2) {
    for (let q = 0; q < slots.length; q++) {
      const pd = slots[q].ped;
      if (pd && pd.active && Math.hypot(pd.x - v.x, pd.z - v.z) < 30) near.push(['ped', q, Math.round(pd.x), Math.round(pd.z), pd.state || pd.mode || '', g.city.onRoad(pd.x, pd.z)]);
    }
    // Any craft the car can touch (parked, left behind), not only traffic.
    for (const o of g.vehicles) {
      if (o !== v && Math.hypot(o.x - v.x, o.z - v.z) < 15) near.push(['craft', o.kind, Math.round(o.x * 10) / 10, Math.round(o.z * 10) / 10, +(o.speed || 0).toFixed(2), o.parked ? 'parked' : '', o.ai ? 'ai' : '', o.driver ? 'driver' : '', o.asleep ? 'asleep' : '']);
    }
    near.push(['me', +v.x.toFixed(1), +v.z.toFixed(1), +v.heading.toFixed(2), ...last]);
  }
  for (const w in whyS) whyS[w] = +whyS[w].toFixed(1);
  return { left, blocker, whyS, why, k, sp: +Math.abs(v.speed || 0).toFixed(2), near, at: [Math.round(v.x), Math.round(v.z)], reached: k >= n - 2, yieldS: +yieldS.toFixed(1), seconds: +(steps / 60).toFixed(1), meters: Math.round(dist), odometer: Math.round((g.progress.stats.distance || 0) - odo0), stops: redStops, topMph: +topMph.toFixed(1) };
};

// The speedometer: hold the shown speed at 30 mph (the HUD text) and time
// 1,000 m of ground once steady.
const SPEEDO = ([route, drawEvery]) => {
  const g = window.__rw, v = g.player.vehicle;
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
  const el = document.querySelector('.rw-speed');
  const pts = route.pts, n = pts.length;
  let k = 0, steps = 0, dist = -1, t = 0, px, pz, minMs = 99, minAt = null;
  const shown = [];
  while (k < n - 2 && steps < 60 * 200) {
    const fx = Math.cos(v.heading), fz = Math.sin(v.heading);
    while (k < n - 1 && ((pts[k].x - v.x) * fx + (pts[k].z - v.z) * fz < 2)) k++;
    const aim = pts[Math.min(k + 3, n - 1)];
    let d = Math.atan2(aim.z - v.z, aim.x - v.x) - v.heading;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const sp = Math.abs(v.speed || 0), err = 30 * 0.44704 - sp;
    src.steer = Math.max(-1, Math.min(1, d * 2.2));
    src.throttle = err > 0 ? Math.min(1, err * 0.8) : 0;
    src.brake = err < -0.2 ? Math.min(1, -err * 0.4) : 0;
    px = v.x; pz = v.z;
    g.__tick(1, steps % drawEvery === 0 ? 1 : 0, false);
    // Only the ground covered while the speed shown is 30 counts (a car
    // ahead may hold the player back for a while): distance over time
    // of those steps is the true ground speed at a shown 30 mph.
    const on = Math.round(Math.abs(v.speed || 0) * 2.23694) === 30 && steps > 300;
    if (on && dist < 0) dist = 0;
    if (on) {
      dist += Math.hypot(v.x - px, v.z - pz); t += 1 / 60;
      if (steps % 60 === 0) { g.draw(1, 1 / 60); if (el) shown.push(parseFloat(el.textContent)); }
      if (dist >= 1000) break;
    }
    if (dist >= 0 && sp < minMs) { minMs = sp; minAt = [Math.round(v.x), Math.round(v.z)]; }
    steps++;
  }
  src.steer = src.throttle = 0;
  src.brake = 1;
  g.__tick(90, 0, false);
  src.brake = 0;
  return { meters: Math.round(dist), seconds: +t.toFixed(2), shown, minMph: +(minMs * 2.23694).toFixed(1), minAt };
};

async function freshPage(h, url, init) {
  const ctx = await h.page.context().browser().newContext({ viewport: { width: h.size[0], height: h.size[1] }, deviceScaleFactor: 1 });
  if (init) await ctx.addInitScript(init.fn, init.arg);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  const t0 = Date.now();
  await page.goto(url);
  await page.waitForFunction(() => window.__rw && window.__rw.city !== undefined && document.getElementById('play') && !document.getElementById('play').disabled, null, { timeout: 150000 });
  const ms = Date.now() - t0;
  return { ctx, page, ms, errs };
}

export const routes = { tripRoute, city };

export async function run(h) {
  const numbers = {}, fails = [];
  const base = new URL(h.page.url()).origin + '/';
  const check = (ok, what) => { if (!ok) fails.push(what); };
  // --only=start,speedo,trips,pics,long runs a part (a full run does all).
  const want = (k) => !h.flags.only || String(h.flags.only).split(',').includes(k);

  // ---- Fresh profile: starts in South Beach, Ocean Drive at 10th ----
  if (want('start')) {
    const f = await freshPage(h, base);
    const r = await f.page.evaluate(() => ({ map: window.__rw.city.mapId, x: window.__rw.city.spawn.x, z: window.__rw.city.spawn.z, mem: performance.memory ? performance.memory.usedJSHeapSize : 0 }));
    numbers.freshLoadMs = f.ms;
    numbers.freshMemMB = Math.round(r.mem / 1e6);
    numbers.freshStartOffM = +Math.hypot(r.x - 4959.1, r.z + 124.3).toFixed(2);
    check(r.map === SB && numbers.freshStartOffM < 1, 'fresh profile not on Ocean Drive in South Beach: ' + JSON.stringify(r));
    await f.page.click('#mapbtn');
    await f.page.waitForSelector('[data-role="map-picker"]');
    numbers.pickerPreviewTags = await f.page.$$eval('[data-role="map-preview-tag"]', (l) => l.length);
    numbers.pickerFirstIsSB = await f.page.$eval('[data-role="map-picker"] button', (b) => (b.dataset.map === 'south-beach' ? 1 : 0));
    const p = 'docs/preview/seen-a1-picker.png';
    await f.page.screenshot({ path: p });
    h.pics.push(new URL('../../' + p, import.meta.url).pathname);
    check(numbers.pickerPreviewTags === 5 && numbers.pickerFirstIsSB === 1, 'picker');
    check(!f.errs.length, 'fresh page errors ' + f.errs.join(' | '));
    await f.ctx.close();
  }
  // ---- Before: the Beach preview's load time and memory ----
  if (want('start')) {
    const f = await freshPage(h, base + '?map=miami-beach');
    numbers.beachLoadMs = f.ms;
    numbers.beachMemMB = Math.round((await f.page.evaluate(() => (performance.memory ? performance.memory.usedJSHeapSize : 0))) / 1e6);
    await f.ctx.close();
  }
  // ---- A Beach save inside the slice wakes at the same spot ----
  if (want('start')) {
    const at = { x: 4880.5, z: -260.2, heading: 1.73 };
    const save = JSON.stringify({ version: 3, score: { total: 777 }, session: { map: 'miami-beach', mode: 'foot', x: at.x, z: at.z, heading: at.heading, craft: null, garage: [] } });
    const f = await freshPage(h, base, { fn: ([k1, v1, k2, v2]) => { if (!sessionStorage.getItem('a1-set')) { localStorage.setItem(k1, v1); localStorage.setItem(k2, v2); sessionStorage.setItem('a1-set', '1'); } }, arg: [SAVE_KEY, save, MAP_CHOICE_KEY, 'miami-beach'] });
    const before = await f.page.evaluate(() => ({ map: window.__rw.city.mapId, can: window.__rw.session.canContinue() }));
    await f.page.click('#continue');
    await f.page.waitForFunction(() => window.__rw.loop.running, null, { timeout: 60000 });
    const r = await f.page.evaluate(() => { const p = window.__rw.player; return { x: p.x, z: p.z, total: window.__rw.progress.score.total }; });
    numbers.wakeMapIsSB = before.map === SB ? 1 : 0;
    numbers.wakeOffM = +Math.hypot(r.x - at.x, r.z - at.z).toFixed(2);
    numbers.wakeScoreKept = r.total === 777 ? 1 : 0;
    check(before.map === SB && before.can && numbers.wakeOffM < 2 && numbers.wakeScoreKept, 'Beach save did not wake in place: ' + JSON.stringify({ before, r }));
    const p = 'docs/preview/seen-a1-wake.png';
    await f.page.evaluate(() => window.__rw.draw(1, 1 / 60));
    await f.page.screenshot({ path: p });
    h.pics.push(new URL('../../' + p, import.meta.url).pathname);
    await f.ctx.close();
  }

  // ---- The game page (?map=south-beach): noon, the car ----
  const ids = await h.page.evaluate(() => ({ nodes: window.__rw.city.nodes.length, edges: window.__rw.city.edges.length, mode: window.__rw.player.mode }));
  check(ids.nodes === city.nodes.length && ids.edges === city.edges.length, 'the node build differs from the game build');
  await h.page.evaluate(() => window.__rw.daynight.setHour(12));
  const drawEvery = h.quick ? 240 : 120;

  // Speedometer on Washington Avenue northbound (5th to 17th Street, 2 km).
  const wash = tripRoute('Washington Avenue', '5th Street', '17th Street');
  if (want('speedo')) {
    await h.at(wash.pts[2].x, wash.pts[2].z, Math.atan2(wash.pts[4].z - wash.pts[2].z, wash.pts[4].x - wash.pts[2].x));
    const s = await h.page.evaluate(SPEEDO, [wash, drawEvery]);
    numbers.speedoSeconds = s.seconds;
    numbers.speedoMeters = s.meters;
    numbers.speedoShownMedian = s.shown.length ? s.shown.slice().sort((a, b) => a - b)[s.shown.length >> 1] : 0;
    numbers.speedoWant = +holdSeconds(1000, 30).toFixed(2);
    numbers.speedoMinMph = s.minMph;
    if (s.minAt) console.log('speedometer slowest at', s.minAt);
    check(s.meters >= 1000 && Math.abs(s.seconds - numbers.speedoWant) / numbers.speedoWant <= SPEEDO_TOL && numbers.speedoShownMedian === 30, 'speedometer ' + JSON.stringify(s));
  }

  // ---- The reference trips ----
  // Ocean Drive is one-way southbound from 15th to 5th Street in the map
  // data (2.4 start note), so the legal trip runs 15th to 5th.
  const trips = [
    ['ocean', 'Ocean Drive', '15th Street', '5th Street', TRIPS.oceanDrive.band],
    ['washington', 'Washington Avenue', '5th Street', '17th Street', TRIPS.washington.band],
    ['collins', 'Collins Avenue', '17th Street', '5th Street', TRIPS.collins.band],
  ];
  // --trip=<key>: one trip; --repeat=n: drive it n times from different
  // moments of the light cycle (spread evenly over it) and judge the mean.
  const only = h.flags.trip ? String(h.flags.trip) : null, rep = Math.max(1, +(h.flags.repeat || 1));
  for (const [key, street, from, to, band] of !want('trips') ? [] : h.quick ? trips.slice(0, 1) : trips.filter((t) => !only || t[0] === only)) {
    const r = tripRoute(street, from, to);
    if (!r) { fails.push(`no legal way along ${street} from ${from} to ${to}`); continue; }
    let d = null, stuck = null;
    // The light cycle of the trip's signals (one plan on these streets).
    const sig = r.stops.find((s) => s.kind === 'signal');
    const cycle = sig ? await h.page.evaluate((id) => window.__rw.city.nodes[id].plan || 24, sig.node) : 24;
    const runs = [];
    for (let q = 0; q < rep; q++) {
      await h.at(r.pts[1].x, r.pts[1].z, Math.atan2(r.pts[3].z - r.pts[1].z, r.pts[3].x - r.pts[1].x));
      // Each run leaves at a fixed moment of the light cycle, the n runs
      // spread evenly over it ((q + 0.5) / n of the way in), not at
      // whatever moment the page had reached: the signal waits then no
      // longer add to the spread between pages, and their mean is the
      // mean over the whole cycle (25 s steps left its last third out).
      const t0 = await h.page.evaluate(() => window.__rw.time || 0);
      const wait = ((((q + 0.5) * cycle) / rep - (t0 + 0.5)) % cycle + cycle) % cycle;
      await h.steps(30 + Math.round(wait * 60), 120);
      // A law-abiding trip measures traffic and signals, not a chase: the
      // street-event gate at the end of the route and any heat left by the
      // run before are cleared (as play-slice cancels street events).
      await h.page.evaluate(() => {
        const g = window.__rw;
        if (g.streetEvents && g.streetEvents.active) g.streetEvents.cancel('Seen');
        const ht = g.police && g.police.heat;
        if (ht) { ht.level = 0; ht.points = 0; ht.calm = 0; ht.unseen = 0; ht.cooldown = 0; ht.speedTime = 0; ht.bustTime = 0; }
      });
      const one = await h.page.evaluate(DRIVE_TRIP, [r, 600, drawEvery]);
      runs.push(one.seconds);
      if (h.flags.why) console.log(key, 'run', q, one.seconds, JSON.stringify(one.whyS), 'stops', one.stops);
      if (h.flags.why || !one.reached) for (const b of one.left) console.log(key, 'run', q, 'car without a driver', JSON.stringify(b));
      if (!one.reached) console.log(key, 'run', q, 'stuck', JSON.stringify({ at: one.at, k: one.k, why: one.why, blocker: one.blocker, sp: one.sp, meters: one.meters, near: one.near }));
      if (!one.reached && !stuck) stuck = one;
      if (!d) d = one;
      else { d.seconds += one.seconds; d.reached = d.reached && one.reached; }
    }
    d.seconds = +(d.seconds / rep).toFixed(1);
    if (rep > 1) { numbers[key + 'Runs'] = rep; console.log(key, 'runs', runs.join(' '), 'mean', d.seconds); }
    const eta = etaSeconds(r.edges, r.signals, r.stopSigns);
    numbers[key + 'Seconds'] = d.seconds;
    numbers[key + 'RouteM'] = Math.round(r.length);
    numbers[key + 'TripMi'] = Math.round((d.odometer / METERS_PER_MILE) * 10) / 10;
    numbers[key + 'Stops'] = d.stops;
    numbers[key + 'Signals'] = r.signals;
    numbers[key + 'StopSigns'] = r.stopSigns;
    numbers[key + 'EtaSeconds'] = Math.round(eta);
    numbers[key + 'TopMph'] = d.topMph;
    numbers[key + 'PedYieldS'] = d.yieldS;
    // (The stuck run's own numbers: this used to print the first run's,
    // which had arrived, so a stall looked like one at the route's end.)
    check(!stuck, stuck && `${key}: run ${runs.indexOf(stuck.seconds)} did not arrive: at ${JSON.stringify(stuck.at)} after ${stuck.seconds} s, ${stuck.meters} m of ${Math.round(r.length)}, ${stuck.stops} stops, held by ${stuck.why} ${JSON.stringify(stuck.blocker)}`);
    check(d.seconds >= band[0] && d.seconds <= band[1], `${key}: ${d.seconds} s outside ${band}`);
    check(etaWithin(eta, d.seconds) || ETA_TOL === 0, `${key}: ETA ${Math.round(eta)} s against ${d.seconds} s`);
    if (key === 'ocean') check(numbers.oceanTripMi === 0.9, 'Ocean Drive trip meter ' + numbers.oceanTripMi);
    await h.shot('trip-' + key);
  }

  // ---- Pictures of the streets: mid block and at a junction ----
  const views = !want('pics') ? [] : h.quick
    ? [['Ocean Drive', '15th Street', '5th Street']]
    : [
      ['Ocean Drive', '15th Street', '5th Street'], ['Collins Avenue', '17th Street', '5th Street'], ['Washington Avenue', '5th Street', '17th Street'],
      ['5th Street', 'Euclid Avenue', 'Ocean Drive'], ['Lincoln Road', 'Meridian Avenue', 'Washington Avenue'], ['10th Street', 'Pennsylvania Avenue', 'Ocean Drive'],
      ['Meridian Avenue', '17th Street', '6th Street'], ['Española Way', 'Drexel Avenue', 'Washington Avenue'], ['17th Street', 'Meridian Avenue', 'Collins Avenue'],
    ];
  // --streets=a,b (substrings) narrows the views; --tag=before suffixes the pictures.
  const pick = h.flags.streets ? String(h.flags.streets).toLowerCase().split(',') : null, sfx = h.flags.tag ? '-' + h.flags.tag : '';
  for (const [street, from, to] of views.filter((v) => !pick || pick.some((q) => v[0].toLowerCase().includes(q)))) {
    const r = tripRoute(street, from, to) || tripRoute(street, to, from);
    if (!r) { fails.push('no way for pictures on ' + street); continue; }
    const tag = street.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    for (const [name, i] of [['mid', Math.floor(r.pts.length * 0.45)], ['junction', Math.max(1, (r.stops[1] || r.stops[0] || { i: 8 }).i - 8)]]) {
      const a = r.pts[Math.min(i, r.pts.length - 3)], b = r.pts[Math.min(i + 2, r.pts.length - 1)];
      await h.at(a.x, a.z, Math.atan2(b.z - a.z, b.x - a.x));
      // (The city streams its near tiles in over frames: draw often.)
      await h.steps(150, 3);
      await h.shot(`${tag}-${name}${sfx}`);
    }
  }

  // ---- The 10 km drive (node, the game's physics and traffic driver) ----
  if (want('long')) {
    const { buildWorld } = await import('../collision-sweep.mjs');
    const { runLongDrive, meshPass } = await import('../longdrive.mjs');
    const W = buildWorld(SB);
    const km = h.quick ? 2 : 10;
    const r = runLongDrive(W, { region: SB, seed: 1, spec: 'sedan', km, sampleM: 20 });
    const bad = r.samples && r.samples.length ? await meshPass(W, r.samples) : [];
    numbers.longKm = r.km;
    numbers.longStuck = r.counts.stuck;
    numbers.longOffroad = r.counts.offroad;
    numbers.longMesh = bad.length;
    numbers.longHit = r.counts.hit;
    numbers.longWrongway = r.counts.wrongway;
    check(r.counts.stuck <= LONG_STUCK && r.counts.offroad <= LONG_OFFROAD && bad.length <= LONG_MESH, 'long drive ' + JSON.stringify(r.counts) + ' mesh ' + bad.length);
    if (r.glitches.length) console.log('long drive glitches:', JSON.stringify(r.glitches.slice(0, 6).map((g) => [g.type, g.street, g.x, g.z, g.cause])));
  }
  for (const f of fails) console.log('A1 fail:', f);
  numbers.fails = fails.length;
  return { numbers, pass: fails.length === 0 };
}
