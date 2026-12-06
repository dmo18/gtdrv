// Car bodies seen in the running game (owner report: "the cars look bad",
// "the graphics are horrible"; docs/FEEL.md: cars as realistic as the phone
// allows on Normal and High, simpler on Low).
//   1. gallery: each class staged on the start street at three angles (side,
//      front, three quarter) and drawn by the game with its own light, sky,
//      materials and level switch: noon and night on Normal, noon on Low.
//      Pictures: docs/preview/seen-bodies-<tag>-<tier>-<when>-<class>.jpg
//      (--tag=before keeps the set from before a change; default after).
//   2. numbers per car: triangles and draw calls of the staged class at the
//      level the game picked (counted from the meshes the game really shows),
//      and the materials it uses.
//   3. numbers per tier: draw calls, triangles and shader programs of the
//      gallery view with every class staged at once, and the draw time of a
//      frame on a street with 20 cars (Low, Normal, High).
// Options: --class=id,id  --tier=Low|Normal|High  --no-shots  --no-street.
// Stated limit: headless Chromium draws on the CPU (SwiftShader); the frame
// times say what changed between two runs, not what a phone GPU does.
import { TIERS } from '../../src/core/tiers.js';

export const item = 'bodies';
const SAVE_KEY = 'rustwater.save.v1';
const TIER_Q = { Low: 0.75, Normal: 1, High: 1.25 };
// Sedan, sports coupe, muscle coupe, luxury sedan, SUV, pickup, van, box
// truck, then the police, taxi and service variants.
export const CLASSES = ['midsize', 'sports', 'muscle', 'sedan', 'suv', 'crewcab', 'van', 'truck', 'police', 'taxi', 'ambulance', 'firetruck'];
const STREET_MIX = ['midsize', 'suv', 'crewcab', 'sedan', 'muscle', 'sports', 'van', 'taxi', 'police', 'crossover', 'pickup', 'compact', 'minivan', 'convertible', 'midsize', 'suv', 'crewcab', 'sedan', 'truck', 'taxi'];

const ready = (page) => page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 200000 });

async function open(h, quality, size) {
  const ctx = await h.page.context().browser().newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1 });
  await ctx.addInitScript(([key, q]) => {
    localStorage.setItem(key, JSON.stringify({ version: 4, settings: { quality: q, qualityChosen: true } }));
  }, [SAVE_KEY, quality]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(600000);
  page.on('pageerror', (e) => h.errors.push(String(e)));
  await page.goto(h.page.url());
  await ready(page);
  await page.evaluate(() => {
    const g = window.__rw;
    g.loop.stop();
    for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
    g.daynight.setHour(12);
    for (let i = 0; i < 90; i++) { g.step(1 / 60); if (i % 6 === 0) g.draw(1, 1 / 60); }
  });
  await page.addStyleTag({ content: '.rw-hud, .rw-touch, .rw-prompt, .rw-toast { visibility: hidden !important; }' });
  return { ctx, page };
}

// Stage `ids` (each three times: side, front, three quarter; or once each in
// a row when `row`) beside the player's car, let the game's level switch and
// fades settle, then draw from a camera across the street. Returns what the
// game shows of each staged car.
const stage = (page, ids, hour, mode) => page.evaluate(([ids, hour, mode]) => {
  const g = window.__rw;
  g.daynight.setHour(hour);
  for (const v of window.__show || []) g.removeVehicle(v);
  window.__show = [];
  const pv = g.player.vehicle;
  const b = window.__base || (window.__base = { x: pv.x, z: pv.z, h: pv.heading });
  pv.x = pv.px = b.x; pv.z = pv.pz = b.z; pv.heading = pv.pheading = b.h; pv.vx = pv.vz = 0; pv.speed = 0;
  const fx = Math.cos(b.h), fz = Math.sin(b.h), rx = -Math.sin(b.h), rz = Math.cos(b.h);
  for (const v of g.vehicles.slice()) if (v !== pv && v.kind === 'car' && Math.hypot(v.x - b.x, v.z - b.z) < 260) g.removeVehicle(v);
  // `pick` asks for one paint of the spec's own list (the game draws a
  // color at random: spawn again until it is the one asked for).
  const put = (sid, d, side, hh, pick = -1) => {
    let v = null;
    for (let n = 0; n < 40; n++) {
      v = g.debug.spawnCar(sid, b.x + fx * d + rx * side, b.z + fz * d + rz * side, hh);
      if (!v) return;
      const cs = v.spec.colors;
      if (pick < 0 || v.color === cs[pick % cs.length]) break;
      g.removeVehicle(v);
    }
    v.asleep = false;
    window.__show.push(v);
  };
  // The camera looks along the street from behind the player's car, turned
  // a little; the staged cars stand in a row across its view.
  let look;
  if (mode === 'angles') {
    const sid = ids[0];
    const big = /truck|bus|semi|garbage|ambulance/.test(sid) ? 1.6 : 1;
    // Left: side on. Middle: nose to the camera. Right: three quarter.
    put(sid, 13 * big, -4.9 * (big > 1 ? 1.45 : 1), b.h + Math.PI / 2, 4);
    put(sid, 13 * big, 0, b.h + Math.PI, 2);
    put(sid, 13 * big, 4.5 * (big > 1 ? 1.45 : 1), b.h + Math.PI - 0.75, 5);
    look = { d: 13 * big, back: 2.2, y: 1.7 * big, fov: 37 };
  } else if (mode === 'row') {
    // Every class once, in two rows, three quarter to the camera.
    ids.forEach((sid, k) => put(sid, 12 + (k % 2) * 9, (Math.floor(k / 2) - (ids.length / 4 - 0.5)) * 4.4, b.h + Math.PI - 0.6));
    look = { d: 14, back: -6, y: 4.5, fov: 60 };
  } else {
    // A street with 20 cars: two lanes of ten ahead of the player's car.
    ids.forEach((sid, k) => put(sid, 9 + Math.floor(k / 2) * 8.5, k % 2 ? 2.2 : -2.2, b.h + (k % 2 ? 0 : Math.PI)));
    look = null;
  }
  g.snapCam();
  for (let i = 0; i < 150; i++) {
    for (const v of window.__show) { v.vx = v.vz = 0; v.speed = 0; }
    g.step(1 / 60);
    if (i % 3 === 0) g.draw(1, 1 / 20);
  }
  // Cars the game parked or drove in meanwhile leave the picture.
  for (const v of g.vehicles.slice()) if (v !== pv && v.kind === 'car' && !window.__show.includes(v) && Math.hypot(v.x - b.x, v.z - b.z) < 90) g.removeVehicle(v);
  const cam = g.camera, fov0 = cam.fov;
  if (look) {
    pv.mesh.visible = false;
    // Palm trunks between the camera and a staged car are taken out of the
    // picture (the trees only; their shadows and everything else stay).
    const trees = [];
    g.scene.traverse((o) => { if (o.name === 'trees' && o.visible) { o.visible = false; trees.push(o); } });
    cam.fov = look.fov;
    cam.position.set(b.x + fx * look.back, look.y, b.z + fz * look.back);
    cam.lookAt(b.x + fx * look.d, 0.7, b.z + fz * look.d);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    if (g.renderFrame) g.renderFrame(1 / 60);
    else g.renderer.render(g.scene, cam);
    pv.mesh.visible = true;
    for (const o of trees) o.visible = true;
    cam.fov = fov0;
    cam.updateProjectionMatrix();
  }
  // What the game shows of each staged car: level, visible meshes, triangles.
  return window.__show.map((v) => {
    let tris = 0, calls = 0;
    const mats = new Set();
    v.mesh.traverse((o) => {
      // The shadow pass's copy of the far body is not in the picture.
      if (!o.isMesh || !o.geometry || o.name === 'car-shadow') return;
      let vis = true;
      for (let p = o; p && p !== v.mesh.parent; p = p.parent) if (!p.visible) { vis = false; break; }
      if (!vis) return;
      const n = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
      tris += n * (o.isInstancedMesh ? o.count : 1);
      calls++;
      mats.add(o.material && o.material.uuid);
    });
    // Service bodies have two levels and no level number: -1 here.
    const lv = v.mesh.userData.level;
    return { id: v.spec.id, level: Number.isFinite(lv) ? lv : -1, triangles: Math.round(tris), calls, materials: mats.size, d: Math.round(Math.hypot(v.x - b.x, v.z - b.z)) };
  });
}, [ids, hour, mode]);

const budget = (page) => page.evaluate(() => {
  const g = window.__rw, info = g.renderer.info, gr = g.graphics || {};
  g.draw(1, 1 / 60);
  return { calls: gr.calls || info.render.calls, triangles: gr.triangles || info.render.triangles, programs: info.programs ? info.programs.length : 0 };
});

// Draw time of the street view (chase camera), mean and worst of `n` frames.
const drawTime = (page, n) => page.evaluate((n) => {
  const g = window.__rw;
  let sum = 0, worst = 0;
  for (let i = 0; i < n + 5; i++) {
    for (const v of window.__show) { v.vx = v.vz = 0; v.speed = 0; }
    g.step(1 / 60);
    const t = performance.now();
    g.draw(1, 1 / 60);
    g.renderer.getContext().finish();
    const ms = performance.now() - t;
    if (i >= 5) { sum += ms; worst = Math.max(worst, ms); }
  }
  return { mean: +(sum / n).toFixed(2), worst: +worst.toFixed(1) };
}, n);

export async function run(h) {
  const tag = typeof h.flags.tag === 'string' ? h.flags.tag : 'after';
  const classes = typeof h.flags.class === 'string' ? h.flags.class.split(',') : h.quick ? CLASSES.slice(0, 3) : CLASSES;
  const tiers = typeof h.flags.tier === 'string' ? [h.flags.tier] : h.quick ? ['Normal'] : ['Low', 'Normal', 'High'];
  const numbers = {};
  let pass = true;
  for (const tier of tiers) {
    const { ctx, page } = await open(h, TIER_Q[tier], [915, 412]);
    const T = TIERS[tier];
    const hours = tier === 'Normal' ? [12, 22] : tier === 'Low' ? [12] : [];
    for (const hour of hours) {
      const when = hour > 6 && hour < 19 ? 'noon' : 'night';
      for (const id of classes) {
        const seen = await stage(page, [id], hour, 'angles');
        if (seen.length !== 3) { pass = false; continue; }
        if (!h.flags['no-shots']) {
          const p = new URL(`../../docs/preview/seen-bodies-${tag}-${tier.toLowerCase()}-${when}-${id}.jpg`, import.meta.url).pathname;
          await page.screenshot({ path: p, type: 'jpeg', quality: 84 });
          h.pics.push(p);
        }
        if (hour === 12) {
          // The nearest of the three (the level the tier gives a car at 30 to 45 ft).
          const best = seen.reduce((a, c) => (c.level < a.level ? c : a), seen[0]);
          numbers[`${tier}_${id}_level`] = best.level;
          numbers[`${tier}_${id}_triangles`] = best.triangles;
          numbers[`${tier}_${id}_calls`] = best.calls;
          numbers[`${tier}_${id}_materials`] = best.materials;
          const far = seen.reduce((a, c) => (c.level > a.level ? c : a), seen[0]);
          numbers[`${tier}_${id}_otherLevel`] = far.level;
          numbers[`${tier}_${id}_otherTriangles`] = far.triangles;
          // Wheels and a body at every level: a staged car with under 100
          // triangles shown is a part-drawn car.
          if (best.triangles < 100 || far.triangles < 100) pass = false;
        }
      }
    }
    // Every class at once: the tier's programs with the whole fleet in view.
    await stage(page, CLASSES, 12, 'row');
    const all = await budget(page);
    numbers[`${tier}_fleetView_calls`] = all.calls;
    numbers[`${tier}_fleetView_triangles`] = all.triangles;
    numbers[`${tier}_fleetView_programs`] = all.programs;
    if (all.programs > Math.min(60, T.programs)) pass = false;
    if (!h.flags['no-street']) {
      const seen = await stage(page, STREET_MIX, 12, 'street');
      const b = await budget(page);
      const t = await drawTime(page, h.quick ? 20 : 60);
      numbers[`${tier}_street20_cars`] = seen.length;
      numbers[`${tier}_street20_calls`] = b.calls;
      numbers[`${tier}_street20_triangles`] = b.triangles;
      numbers[`${tier}_street20_programs`] = b.programs;
      numbers[`${tier}_street20_carTriangles`] = seen.reduce((a, c) => a + c.triangles, 0);
      numbers[`${tier}_street20_drawMs`] = t.mean;
      numbers[`${tier}_street20_worstDrawMs`] = t.worst;
      numbers[`${tier}_triangleBudget`] = T.triangles;
      if (b.programs > Math.min(60, T.programs)) pass = false;
      if (!h.flags['no-shots'] && tier !== 'High') {
        const p = new URL(`../../docs/preview/seen-bodies-${tag}-${tier.toLowerCase()}-street20.jpg`, import.meta.url).pathname;
        await page.screenshot({ path: p, type: 'jpeg', quality: 84 });
        h.pics.push(p);
      }
    }
    await ctx.close();
  }
  if (h.flags.baseline) pass = true;
  return { numbers, pass };
}
