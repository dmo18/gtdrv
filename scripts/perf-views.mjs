// Draw calls, triangles, shader programs and frame cost by quality tier over
// a set of representative views (docs/PERF.md "View budgets by tier").
// Headless Chromium (software renderer, phone size 915x412, pixel ratio 1).
// The tier is forced: the saved setting says Low or Normal before the page
// loads (as on a phone), the adaptive controller is switched off (no shed
// step) and the drawn tier is read back from graphics.tierNow().
//
//   node scripts/perf-views.mjs                      Low and Normal, every view
//   node scripts/perf-views.mjs --tiers low          one tier
//   node scripts/perf-views.mjs --views sea,aerial   some views (names below)
//   node scripts/perf-views.mjs --spots "4915,409,-2.4;5161,-1241,2.8"   the car at those places instead
//   node scripts/perf-views.mjs --route 40 [--part 1/4]   40 places spread evenly over South Beach's streets (one part of them)
//   ... --route 40 --hour 22                        those places (or --spots) at night (default 13, by day)
//   node scripts/perf-views.mjs --check              fail when a view is over its tier budget
//   node scripts/perf-views.mjs --out file.json      also write the numbers (default shots/perf-views.json)
//   node scripts/perf-views.mjs --no-build           use the dist/ already built
//
// Budgets: src/core/tiers.js (calls, triangles, programs). The table also
// shows the share of the triangle budget (aim: 90 % or less on Low).
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { buildGame, serve } from './build.mjs';
import { TIERS } from '../src/core/tiers.js';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}

const argv = process.argv.slice(2);
const arg = (k, d) => {
  const i = argv.indexOf(k);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : d;
};
// lowswitch: a game started at Normal and switched to Low in Settings (tiles
// built at Normal are rebuilt as they stream; the first views show the mix).
// shed: a High game the adaptive controller took down to Low (two shed steps), as on
// a phone after a heavy spot: the setting still says High.
const TIER_Q = { low: ['Low', 0.75], normal: ['Normal', 1], high: ['High', 1.25], lowswitch: ['Low', 0.75, 1], shed: ['Low', 1.25, 1.25, 2] };
const tiers = arg('--tiers', 'low,normal').split(',').map((s) => TIER_Q[s.trim().toLowerCase()]).filter(Boolean);
const outFile = arg('--out', 'shots/perf-views.json');
const check = argv.includes('--check');
const shotsDir = arg('--shots', '');
const breakdown = argv.includes('--breakdown'); // triangles and calls by mesh name, main and shadow pass

// Views. `map`: '' the default page (South Beach), 'miami-downtown'.
// `drive`: the player's car (or boat) at x, z, heading with the chase
// camera; `cam`: a free camera [eye, target] (the chase camera is held).
// Coordinates: x east, z south (South Beach spawn 4959, -124, Ocean Drive;
// the sea starts near x 5210 there; Downtown spawn -1101, 737, the bay
// from x -500 east).
export const VIEWS = [
  { name: 'ocean-day', what: 'Ocean Drive start, day', map: '', hour: 13, at: 'spawn' },
  { name: 'ocean-night', what: 'Ocean Drive start, night', map: '', hour: 22, at: 'spawn' },
  { name: 'collins', what: 'Collins Avenue, street level', map: '', hour: 15, street: ['Collins Avenue', 4800, -300] },
  { name: 'sea', what: 'Beach from the sea, 40 m out (boat, toward the hotels)', map: '', hour: 18, boat: [5255, -124, Math.PI] },
  { name: 'sea-low', what: 'Beach from the surf, eye 2 m (toward the hotels)', map: '', hour: 18, cam: [[5232, 2, 40], [4950, 12, -60]] },
  { name: 'sea-far', what: 'Beach from the sea, 250 m out (boat)', map: '', hour: 12, boat: [5450, 150, Math.PI] },
  { name: 'aerial', what: 'Beach aerial, 60 m, along the sand', map: '', hour: 13, cam: [[5150, 60, 380], [5060, 0, -80]] },
  { name: 'storm', what: 'Storm at night, Ocean Drive', map: '', hour: 23, at: 'spawn', storm: true },
  { name: 'crash', what: 'Crash with effects (car into car, blast)', map: '', hour: 14, at: 'spawn', crash: true },
  { name: 'downtown', what: 'Downtown street level', map: 'miami-downtown', hour: 13, at: 'spawn' },
  { name: 'downtown-night', what: 'Downtown street level, night', map: 'miami-downtown', hour: 22, at: 'spawn' },
  { name: 'skyline', what: 'Downtown skyline from the bay, 30 m', map: 'miami-downtown', hour: 18, cam: [[-280, 30, 760], [-1100, 60, 700]] },
  { name: 'bay', what: 'The bay with boats (boat, Bayfront)', map: 'miami-downtown', hour: 16, boat: [-420, 700, -Math.PI / 2], boats: true },
  // Last: the helicopter it leaves in the world would change the views after it.
  { name: 'roofs', what: 'Helicopter 70 m over the South Beach rooftops', map: '', hour: 13, heli: [4880, -40, 70, -0.97] },
];
const pick = arg('--views', '');
// (--spots "x,z,heading;..."; the player's car there by day in South Beach, in place of the named views.)
// (--route n: every n-th part of the whole street length, both ways in turn, the same places every run.)
async function routeSpots(n) {
  const { regionCity } = await import('../test/regionfixture.js');
  const c = regionCity('south-beach');
  const streets = c.edges.filter((e) => e.name && e.length > 25);
  const total = streets.reduce((a, e) => a + e.length, 0), out = [];
  let run = 0;
  for (const e of streets) {
    for (; out.length < n && (out.length + 0.5) * total / n < run + e.length; ) {
      const t = (out.length + 0.5) * total / n - run, a = c.nodes[e.a], back = out.length & 1 ? -1 : 1, off = e.width * 0.25 * back;
      out.push([a.x + e.ux * t - e.uz * off, a.z + e.uz * t + e.ux * off, Math.atan2(e.uz * back, e.ux * back)].map((v) => +v.toFixed(2)).join(','));
    }
    run += e.length;
  }
  const [k, of] = arg('--part', '1/1').split('/').map(Number);
  return out.filter((_, i) => i % of === k - 1).join(';');
}
const spots = (argv.includes('--route') ? await routeSpots(+arg('--route', 40)) : arg('--spots', '')).split(';').filter(Boolean).map((s) => s.split(',').map(Number)).map((spot) => ({ name: spot.map((n) => +n.toFixed(1)).join(','), what: 'spot', map: '', hour: +arg('--hour', 13), spot }));
const views = spots.length ? spots : pick ? VIEWS.filter((v) => pick.split(',').includes(v.name)) : VIEWS;

if (!argv.includes('--no-build')) await buildGame();
const server = await serve(0);
const port = server.address().port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
if (shotsDir) await mkdir(shotsDir, { recursive: true });

async function openPage(map, q, q0 = q, shed = 0) {
  const ctx = await browser.newContext({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  await ctx.addInitScript((q) => {
    localStorage.setItem('rustwater.save.v1', JSON.stringify({ settings: { quality: q, qualityBenchmarked: true, qualityChosen: true } }));
  }, q0);
  const page = await ctx.newPage();
  page.setDefaultTimeout(300000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${port}/?autostart${map ? '&map=' + map : ''}`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 300000 });
  await page.waitForFunction(() => !window.__rw.graphics || window.__rw.graphics.warmDone !== false, null, { timeout: 300000 });
  // Every car on its own model, as in play a moment after the start: this slow
  // renderer would otherwise measure the lighter stand-in bodies.
  await page.evaluate(() => window.__rw.loop.stop());
  await page.waitForFunction(() => !(window.__rw.debug && window.__rw.debug.modelsPending && window.__rw.debug.modelsPending()), null, { timeout: 120000 });
  await page.evaluate(([q, shed]) => {
    const g = window.__rw;
    g.loop.stop();
    g.quality = q;
    for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
    for (const k of ['downtown', 'midtown', 'residential', 'docks', 'industrial', 'beach', 'airfield', 'park', 'shore']) g.progress.medals['seen_' + k] = 'bronze';
    if (g.graphics && 'adaptive' in g.graphics) {
      g.graphics.adaptive = false;
      if (g.graphics.res) { if (shed) Object.defineProperty(g.graphics.res, 'shed', { get: () => shed }); g.graphics.res.scale = 1; }
    }
    g.renderer.setPixelRatio(1);
    if (g.resize) g.resize();
    g.renderer.setPixelRatio(1);
    // Kept for the free-camera views.
    window.__pvChase = { update: g.chase.update, snap: g.chase.snap };
    // (A step down lets the extra people and parked cars go over a few seconds.)
    if (shed) for (let i = 0; i < 480; i++) { g.step(1 / 60); if (i % 30 === 0) g.draw(1, 1 / 60); }
  }, [q, shed]);
  return { ctx, page, errors };
}

// Set the view up, settle it with fixed steps, then measure.
const measure = (page, view) => page.evaluate(([view, breakdown]) => {
  const g = window.__rw, c = g.city, info = g.renderer.info, gr = g.graphics || {};
  const gl = g.renderer.getContext(), px = new Uint8Array(4);
  const ch = window.__pvChase;
  g.chase.update = ch.update;
  g.chase.snap = ch.snap;
  g.daynight.setWeather(view.storm ? 'rain' : 'clear', true);
  g.daynight.setHour(view.hour);
  // Out of any craft first, then into the one the view asks for.
  const p = g.player;
  let v = p.vehicle;
  const place = (craft, x, z, h, sp = 0) => {
    craft.x = craft.px = x; craft.z = craft.pz = z; craft.heading = craft.pheading = h;
    craft.vx = Math.cos(h) * sp; craft.vz = Math.sin(h) * sp; craft.speed = sp;
    if ('yaw' in craft) craft.yaw = 0;
    p.x = x; p.z = z;
  };
  if (view.boat) {
    const [x, z, h] = view.boat;
    if (!window.__pvBoat) window.__pvBoat = g.debug.spawnBoat('speedboat', x, z, h) || g.debug.spawnBoat(Object.keys(g.kinds || {}).find((k) => /boat/.test(k)), x, z, h);
    const b = window.__pvBoat;
    place(b, x, z, h);
    if (p.vehicle !== b) g.enterVehicle(b);
    if (view.boats && !window.__pvBoats) {
      window.__pvBoats = [];
      for (let i = 0; i < 4; i++) window.__pvBoats.push(g.debug.spawnBoat('speedboat', x + 60 + i * 35, z - 40 + i * 30, h + i));
    }
  } else if (view.heli) {
    // The player's helicopter hovering over the city, chase camera behind it
    // (vehicle detail then follows the camera, as in flight).
    const [x, z, y, h] = view.heli;
    if (!window.__pvCar) window.__pvCar = p.vehicle;
    if (!window.__pvHeli) window.__pvHeli = g.debug.spawnAircraft('heli', x, z, h, y);
    const a = window.__pvHeli;
    place(a, x, z, h);
    a.y = a.py = y; a.vy = 0; a.onGround = false;
    if (p.vehicle !== a) g.enterVehicle(a);
    v = a;
  } else {
    if (!window.__pvCar) window.__pvCar = p.vehicle;
    const car = window.__pvCar;
    if (p.vehicle !== car) g.enterVehicle(car);
    v = car;
    let x = c.spawn.x, z = c.spawn.z, h = c.spawn.heading;
    if (view.street) {
      const [name, px, pz] = view.street;
      let best = null, bd = Infinity;
      for (const e of c.edges) {
        if (!e.name || e.name !== name || e.length < 60) continue;
        const a = c.nodes[e.a];
        const d = Math.hypot(a.x - px, a.z - pz);
        if (d < bd) { bd = d; best = e; }
      }
      const a = c.nodes[best.a];
      const off = best.width * 0.25;
      x = a.x + best.ux * best.length * 0.3 - best.uz * off;
      z = a.z + best.uz * best.length * 0.3 + best.ux * off;
      h = Math.atan2(best.uz, best.ux);
    }
    if (view.spot) [x, z, h] = view.spot;
    place(v, x, z, h);
    v.health = v.spec.health; v.wrecked = false;
  }
  if (view.cam) {
    const [e, t] = view.cam;
    g.chase.update = () => {
      g.camera.position.set(e[0], e[1], e[2]);
      g.camera.lookAt(t[0], t[1], t[2]);
      g.camera.updateMatrixWorld();
    };
    g.chase.snap = () => {};
  }
  if (g.snapCam) g.snapCam();
  const st = g.cityMesh.userData.stream;
  for (let i = 0; i < 90; i++) { g.step(1 / 60); if (i % 10 === 0) { g.draw(1, 1 / 60); if (st) st.flush(g.camera); } }
  if (view.crash) {
    // A parked car 14 m ahead; the player's car runs into it at 25 m/s,
    // then a blast beside the road: sparks, shards, smoke, fireball.
    const fx = Math.cos(v.heading), fz = Math.sin(v.heading);
    window.__pvVictim = window.__pvVictim || g.debug.spawnCar('sedan', v.x + fx * 14, v.z + fz * 14, v.heading + 1.2);
    const w = window.__pvVictim;
    w.x = w.px = v.x + fx * 14; w.z = w.pz = v.z + fz * 14; w.vx = w.vz = 0; w.speed = 0;
    v.vx = fx * 25; v.vz = fz * 25; v.speed = 25;
    for (let i = 0; i < 30; i++) { g.step(1 / 60); if (i % 10 === 0) g.draw(1, 1 / 60); }
    if (g.combat && g.combat.explode) g.combat.explode(v.x + fx * 22 - fz * 6, 0.5, v.z + fz * 22 + fx * 6, 8);
    for (let i = 0; i < 12; i++) g.step(1 / 60);
  }
  if (view.storm) { g.daynight.strike(); g.step(1 / 60); }
  g.draw(1, 1 / 60);
  if (st) st.flush(g.camera);
  g.draw(1, 1 / 60);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  // Frame cost: the mean of 6 frames of one step and one draw (CPU side; the
  // software renderer's draw time is not a phone's GPU time).
  let calls = 0, tris = 0, step = 0, draw = 0;
  const N = 6;
  for (let i = 0; i < N; i++) {
    const t0 = performance.now();
    g.step(1 / 60);
    const t1 = performance.now();
    g.draw(1, 1 / 60);
    const t2 = performance.now();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    step += t1 - t0; draw += t2 - t1;
    const cc = gr.calls || info.render.calls, tt = gr.triangles || info.render.triangles;
    if (cc > calls) calls = cc;
    if (tt > tris) tris = tt;
  }
  const tn = gr.tierNow ? gr.tierNow() : {};
  let parts = null;
  if (breakdown) {
    // (From scripts/perf.mjs RW_BREAKDOWN.) Wrapped, not replaced: a batch
    // (the trees) builds its draw list in onBeforeRender.
    const cat = {};
    const count = (o, pass) => {
      const geo = o.geometry;
      let n = geo.index ? Math.min(geo.index.count, geo.drawRange.count) : Math.min(geo.attributes.position.count, geo.drawRange.count);
      n /= 3;
      if (o.isInstancedMesh) n *= o.count;
      if (o.isBatchedMesh) { n = 0; for (let i = 0; i < o._multiDrawCount; i++) n += o._multiDrawCounts[i] / 3; }
      let q = o.parent, path = '';
      while (q) { if (q.name) path = q.name + (path ? '/' + path : ''); q = q.parent; }
      const k = pass + ' ' + (o.name || o.userData.key || owner.get(o) || (o.isInstancedMesh ? 'instanced x' + o.count : o.isSkinnedMesh ? 'skinned' : '-') + (o.parent && o.parent.name ? '' : ' (' + (o.geometry.type || '') + ')')) + ' [' + (o.material.name || o.material.type) + '] in ' + path;
      cat[k] = cat[k] || [0, 0];
      cat[k][0]++;
      cat[k][1] += n;
    };
    const owner = new Map();
    for (const vv of g.vehicles) if (vv.mesh && vv.mesh.traverse) vv.mesh.traverse((o) => owner.set(o, (vv === p.vehicle ? 'player ' : vv.parked ? 'parked ' : vv.traffic ? 'traffic ' : 'craft ') + (vv.spec.id || vv.kind)));
    const wrapped = [];
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      const r = o.onBeforeRender, sh = o.onBeforeShadow;
      wrapped.push([o, r, sh]);
      o.onBeforeRender = function (...a) { const x = r.apply(this, a); count(this, 'main'); return x; };
      o.onBeforeShadow = function (...a) { const x = sh.apply(this, a); count(this, 'shadow'); return x; };
    });
    g.draw(1, 1 / 60);
    for (const [o] of wrapped) { delete o.onBeforeRender; delete o.onBeforeShadow; }
    parts = Object.entries(cat).sort((a, b) => b[1][1] - a[1][1]).slice(0, 90).map(([k, v]) => `${k}: ${v[0]} calls, ${Math.round(v[1])} tris`);
  }
  // Programs a frame really draws with, beside the ones the renderer holds compiled
  // (a game stepped down from High keeps High's programs compiled but unused).
  let programsDrawn = 0;
  {
    const gl = g.renderer.getContext(), used = new Set(), names = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'];
    let cur = null;
    gl.useProgram = function (pr) { cur = pr; return Object.getPrototypeOf(gl).useProgram.call(gl, pr); };
    for (const n of names) gl[n] = function (...a) { used.add(cur); return Object.getPrototypeOf(gl)[n].apply(gl, a); };
    for (let i = 0; i < 3; i++) g.draw(1, 1 / 60);
    delete gl.useProgram;
    for (const n of names) delete gl[n];
    for (const pr of info.programs || []) if (used.has(pr.program)) programsDrawn++;
  }
  return {
    parts,
    calls, tris, programs: info.programs ? info.programs.length : 0, programsDrawn,
    stepMs: +(step / N).toFixed(2), drawMs: +(draw / N).toFixed(1), tier: tn.name || '', shed: tn.shed || 0, ratio: g.renderer.getPixelRatio(),
    mode: p.mode, craft: p.vehicle ? p.vehicle.spec.id || p.vehicle.kind : null, alt: p.vehicle ? Math.round(p.vehicle.y || 0) : 0,
  };
}, [view, breakdown]);

const results = [];
try {
  for (const [tier, q, q0, shed] of tiers) {
    const maps = [...new Set(views.map((v) => v.map))];
    for (const map of maps) {
      const { ctx, page, errors } = await openPage(map, q, q0, shed);
      for (const view of views.filter((v) => v.map === map)) {
        const r = await measure(page, view);
        if (shotsDir) await page.screenshot({ path: `${shotsDir}/${tier.toLowerCase()}-${view.name}.png`, timeout: 120000 }).catch(() => {});
        const B = TIERS[tier];
        const row = { tier, view: view.name, what: view.what, ...r, budgetCalls: B.calls, budgetTris: B.triangles, budgetPrograms: B.programs, trisShare: +(r.tris / B.triangles).toFixed(3) };
        // A game that starts on the tier may hold at most its budget of programs
        // compiled. One stepped down from High keeps High's compiled (freeing them
        // would recompile, a hitch, when detail returns), so it is counted by the
        // programs a frame draws with, against the same budget (D 2026-12-29).
        row.programsCounted = shed ? r.programsDrawn : r.programs;
        row.ok = r.calls <= B.calls && r.tris <= B.triangles && row.programsCounted <= B.programs && r.tier === tier;
        results.push(row);
        if (r.parts) console.log(r.parts.map((x) => '    ' + x).join('\n'));
        console.log(`${tier.padEnd(6)} ${view.name.padEnd(15)} ${String(r.calls).padStart(4)} calls  ${(r.tris / 1000).toFixed(0).padStart(4)}k tris (${Math.round(row.trisShare * 100)}%)  ${r.programs} programs (${r.programsDrawn} drawn)  step ${r.stepMs} ms  draw ${r.drawMs} ms  ${r.tier}${r.shed ? ' shed' : ''}  ${row.ok ? 'ok' : 'OVER'}`);
      }
      if (errors.length) console.log('page errors:', errors.slice(0, 5).join(' | '));
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}

console.log('\n| tier | view | calls | triangles | share of tri budget | programs compiled | programs drawn | step ms | draw ms |');
console.log('|---|---|---|---|---|---|---|---|---|');
for (const r of results) console.log(`| ${r.tier} | ${r.what} | ${r.calls} / ${r.budgetCalls} | ${(r.tris / 1000).toFixed(0)}k / ${r.budgetTris / 1000}k | ${Math.round(r.trisShare * 100)}% | ${r.programs}${r.shed ? '' : ' / ' + r.budgetPrograms} | ${r.programsDrawn}${r.shed ? ' / ' + r.budgetPrograms : ''} | ${r.stepMs} | ${r.drawMs} |`);
if (outFile) {
  await mkdir(dirname(outFile), { recursive: true });
  await writeFile(outFile, JSON.stringify(results, null, 1));
}
const over = results.filter((r) => !r.ok);
if (check && over.length) {
  console.log(`\nFAIL: ${over.length} view(s) over the tier budget: ${over.map((r) => r.tier + ' ' + r.view).join(', ')}`);
  process.exit(1);
}
process.exit(0);
