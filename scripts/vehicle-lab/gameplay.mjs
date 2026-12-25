// Gameplay test lab: generated cars through the real game renderer.
//
//   node scripts/vehicle-lab/gameplay.mjs [options]
//
// Trial-promotes the batch winners into an isolated copy (asset-lab/trial.mjs,
// the repository is untouched), builds that copy with the lab page
// (gameplay-entry.js) into build/gameplay-lab, and in headless Chromium
// clears traffic and people, parks each car by spec ID on the start street,
// forces a detail level, fixes camera and hour, and captures views. Writes
// shots and report.json (per shot: the level, whether the generated mesh or
// the procedural donor body was drawn, triangles, draws, materials) and
// fails when a generated car draws a procedural body at any level.
//
// Options (all optional):
//   --batch build/asset-lab-v5   batch run to promote from
//   --ids a,b                    car IDs (default: every batch winner)
//   --donors                     also shoot each car's production chassis
//                                (for refresh-<spec>: the production <spec> it would replace)
//   --hours 13,19.2,22           clock hours
//   --levels near,hero,mid0,medium,distant,auto   (hero: every car at the
//                                player's-own-car level, production included)
//   --views front,rear,side,drive
//   --perf 1,8,20,40             performance scenes (auto levels) instead of views
//   --quality 0.75,1,1.25        tiers for --perf (Low, Normal, High)
//   --dsf 1                      device scale factor of the shots
//   --tree DIR                   use an existing trial copy (skip promotion)
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { trialTree } from '../asset-lab/trial.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const list = (k, d) => (arg(k, d) || '').split(',').filter(Boolean);
const out = resolve('build/gameplay-lab');
mkdirSync(join(out, 'shots'), { recursive: true });

const batch = arg('batch', 'build/asset-lab-v5');
let ids = list('ids', '');
const tree = arg('tree') ? resolve(arg('tree')) : trialTree({ batch, ids: ids.length ? ids : null }).tree;
if (!ids.length) ids = JSON.parse(readFileSync(join(batch, 'summary.json'))).map((r) => r.id);
const { LAB_FLEET } = await import(pathToFileURL(join(tree, 'src/entities/labfleet.js')).href);
// Production specs (sedan, suv, ...) are allowed too: a V6 trial swaps their packed model file in the trial copy.
// --colors sedan=4a8fd0,muscle=a31621: paint for production specs (both sides of a comparison).
const PAINT = Object.fromEntries(list('colors', '').map((e) => e.split('=')).map(([k, v]) => [k, parseInt(v, 16)]));
const { VEHICLE_SPECS } = await import(pathToFileURL(join(tree, 'src/entities/vehicle.js')).href);
for (const id of ids) if (!LAB_FLEET[id] && !VEHICLE_SPECS[id]) throw new Error(id + ' is neither promoted in the trial copy nor a vehicle spec');

const { buildGame, serve } = await import(pathToFileURL(join(tree, 'scripts/build.mjs')).href);
const dist = join(out, 'dist');
await buildGame({ minify: true, outDir: dist, entry: join(tree, 'scripts/vehicle-lab/gameplay-entry.js') });
const server = await serve(0, dist);
const port = server.address().port;

let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const dsf = Number(arg('dsf', '1'));

async function open(quality) {
  const page = await browser.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: dsf });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  await page.addInitScript((q) => {
    localStorage.setItem('rustwater.save.v1', JSON.stringify({ settings: { quality: q, qualityBenchmarked: true, qualityChosen: true } }));
  }, quality);
  await page.goto(`http://127.0.0.1:${port}/?autostart`);
  await page.waitForFunction(() => window.__lab && window.__lab.ready(), null, { timeout: 120000 });
  await page.waitForFunction(() => !window.__rw.graphics || window.__rw.graphics.warmDone !== false, null, { timeout: 120000 });
  const at = await page.evaluate(() => window.__lab.start());
  return { page, errors, at };
}

// Cameras relative to a car at (x, z) facing heading h (0 = +x).
function camera(view, c) {
  const f = [Math.cos(c.heading), Math.sin(c.heading)], s = [-f[1], f[0]];
  const p = (a, b, y) => ({ x: c.x + f[0] * a + s[0] * b, z: c.z + f[1] * a + s[1] * b, y });
  const V = {
    front: [p(5.2, 3.2, 1.45), p(0, 0, 0.7), 40],
    rear: [p(-5.2, 3.2, 1.6), p(0, 0, 0.7), 40],
    side: [p(0, 7.5, 1.2), p(0, 0, 0.7), 40],
    drive: [p(-6.4, 0, 2.3), p(4, 0, 1.0), 60],
    medium: [p(30, -1, 2.6), p(0, 0, 0.8), 16],
    distant: [p(80, -1.5, 4), p(0, 0, 0.8), 7],
  }[view];
  return { x: V[0].x, y: V[0].y, z: V[0].z, tx: V[1].x, ty: V[1].y, tz: V[1].z, fov: V[2] };
}

// A point a m ahead and b m to the side of the start car.
const grid = (at, a, b) => ({ x: at.x + Math.cos(at.heading) * a - Math.sin(at.heading) * b, z: at.z + Math.sin(at.heading) * a + Math.cos(at.heading) * b });

const report = { tree, ids, shots: [], perf: [], errors: [] };
const fail = [];

if (process.argv.includes('--mixed')) {
  // Ground, water and air together: 20 parked cars plus every promoted craft
  // (two of each), the game's own crafts against the generated ones.
  report.mixed = [];
  for (const q of list('quality', '0.75,1,1.25').map(Number)) {
    const { page, errors, at } = await open(q);
    for (const gen of [false, true]) {
      const cars = [];
      for (let i = 0; i < 20; i++) cars.push({ id: ids[i % ids.length], ...grid(at, 8 + Math.floor(i / 4) * 7, -6 + (i % 4) * 4), heading: at.heading });
      await page.evaluate((c) => { window.__lab.place(c); window.__lab.level('auto'); }, cars);
      for (const c of await page.evaluate(() => window.__lab.crafts())) for (let k = 0; k < 2; k++) await page.evaluate(([cc, g, n]) => window.__lab.placeCraft(cc, g, n, true), [c, gen, grid(at, 10 + k * 25, 0)]);
      await page.evaluate((v) => window.__lab.camera(v), { x: at.x, y: 40, z: at.z, tx: at.x + Math.cos(at.heading) * 120, ty: 0, tz: at.z + Math.sin(at.heading) * 120, fov: 60 });
      const r = await page.evaluate(() => { for (let i = 0; i < 4; i++) window.__lab.draw(); return window.__lab.stats(); });
      report.mixed.push({ quality: q, generatedCrafts: gen, ...r, renderer: 'SwiftShader (software); not an Android device' });
      await page.screenshot({ path: join(out, 'shots', `mixed_${q}_${gen ? 'generated' : 'original'}.jpg`), type: 'jpeg', quality: 85 });
    }
    report.errors.push(...errors);
    await page.close();
  }
} else if (process.argv.includes('--horizon')) {
  // Horizon cruise ships as a player sees them: standing on the sand at the
  // waterline (1.7 m) and from a chase camera on the beach road (4 m), each hour.
  const { page, errors } = await open(1);
  report.horizon = [];
  const ships = await page.evaluate(() => window.__lab.horizon());
  for (const hour of list('hours', '13,19.2').map(Number)) {
    await page.evaluate((h) => window.__lab.hour(h), hour);
    for (const [i, it] of ships.entries()) {
      for (const [name, back, y, fov] of [['sand', 15, 1.7, 55], ['road', 140, 4, 60], ['zoom', 15, 1.7, 20]]) {
        const v = { x: it.shore - back, y, z: it.z, tx: it.x, ty: 8, tz: it.z, fov };
        await page.evaluate((vv) => { window.__lab.level('auto'); window.__lab.camera(vv); window.__lab.draw(); window.__lab.draw(); }, v);
        const file = `horizon_${i}_${name}_${String(hour).replace('.', 'h')}.jpg`;
        await page.screenshot({ path: join(out, 'shots', file), type: 'jpeg', quality: 88, timeout: 90000 });
        report.horizon.push({ file, ship: i, view: name, hour, distance: Math.round(Math.hypot(it.x - v.x, it.z - v.z)) });
      }
    }
  }
  report.errors.push(...errors);
  await page.close();
} else if (process.argv.includes('--crafts')) {
  // Every promoted craft: the game's own and the generated one, same spot, camera and hour.
  const { page, errors, at } = await open(1);
  await page.evaluate((h) => window.__lab.hour(h), Number(arg('hour', '13')));
  report.crafts = [];
  for (const c of await page.evaluate(() => window.__lab.crafts())) {
    // --craft-views (Craft Lab V6): front (the original single view), rear,
    // side, close (front three-quarter at half distance), far (gameplay distance).
    const VIEWS = { front: [0.75, 0.65, 1], rear: [-0.75, 0.65, 1], side: [0, 1, 1], close: [0.62, 0.5, 0.62], far: [-0.55, 0.8, 2.6] };
    for (const gen of [false, true]) {
      const p = await page.evaluate(([cc, g, n]) => window.__lab.placeCraft(cc, g, n), [c, gen, at]);
      const r = p.len / 2;
      for (const vn of list('craft-views', 'front')) {
        const [fa, sa, k] = VIEWS[vn];
        const v = camera('front', { x: p.x, z: p.z, heading: p.heading });
        const f = [Math.cos(p.heading), Math.sin(p.heading)], sd = [-f[1], f[0]];
        const d = Math.max(4, r * 2.3) * k;
        Object.assign(v, { x: p.x + f[0] * d * fa + sd[0] * d * sa, z: p.z + f[1] * d * fa + sd[1] * d * sa, y: Math.max(1.6, r * .7) * Math.sqrt(k), tx: p.x, tz: p.z, ty: Math.min(1.5, r * .25), fov: 45 });
        await page.evaluate((vv) => { window.__lab.level('auto'); window.__lab.camera(vv); }, v);
        await page.evaluate(() => { window.__lab.draw(); window.__lab.draw(); });
        const file = `craft_${c.spec}${vn === 'front' ? '' : '-' + vn}_${gen ? 'generated' : 'original'}.jpg`;
        await page.screenshot({ path: join(out, 'shots', file), type: 'jpeg', quality: 88, timeout: 90000 });
        report.crafts.push({ spec: c.spec, view: vn, label: c.label, generated: gen, drawnGenerated: p.generated, onSpot: p });
      }
      if (gen && !p.generated) fail.push(c.spec + ': generated craft not drawn');
    }
  }
  report.errors.push(...errors);
  await page.close();
} else if (process.argv.includes('--scene')) {
  // A street scene: every generated car parked along both kerbs, game-chosen levels.
  const { page, errors, at } = await open(Number(arg('q', '1')));
  const sets = [['gen', ids], ...(process.argv.includes('--donors') ? [['prod', ids.map((id) => LAB_FLEET[id].base)]] : [])];
  for (const [tag, set] of sets) for (const hour of list('hours', '13').map(Number)) {
    const cars = set.map((id, i) => ({ id, ...grid(at, 6 + Math.floor(i / 2) * 7.5, i % 2 ? 1.9 : -1.9), heading: at.heading + (i % 2 ? Math.PI : 0) }));
    await page.evaluate((h) => window.__lab.hour(h), hour);
    await page.evaluate((c) => { window.__lab.place(c); window.__lab.level('auto'); }, cars);
    const c = { ...grid(at, -4, 0.6), heading: at.heading };
    const f = [Math.cos(at.heading), Math.sin(at.heading)];
    await page.evaluate((v) => window.__lab.camera(v), { x: c.x, y: 3.1, z: c.z, tx: c.x + f[0] * 30, ty: 0.4, tz: c.z + f[1] * 30, fov: 55 });
    const rep = await page.evaluate(() => { window.__lab.draw(); return window.__lab.draw(); });
    const file = `scene_${tag}_${String(hour).replace('.', 'h')}.jpg`;
    await page.screenshot({ path: join(out, 'shots', file), type: 'jpeg', quality: 88, timeout: 90000 });
    report.shots.push({ file, hour, scene: rep.map((r) => r.id + ':' + r.level + ':' + r.source) });
    if (tag === 'gen') for (const r of rep) if (r.source === 'procedural') fail.push(`${r.id} scene: procedural body drawn`);
  }
  report.errors.push(...errors);
  await page.close();
} else if (process.argv.includes('--drive')) {
  // Entry, throttle, wheels and exit for every car (the simulation runs here).
  const { page, errors, at } = await open(1);
  report.drive = [];
  const ev = (f, ...a) => page.evaluate(f, ...a);
  const hold = async (keys, n, siren) => { for (const k of keys) await page.keyboard.down(k); const r = await ev(([m, sr]) => window.__lab.steps(m, sr), [n, !!siren]); for (const k of keys) await page.keyboard.up(k); return r; };
  const all = [...ids, ...(process.argv.includes('--donors') ? [...new Set(ids.map((id) => LAB_FLEET[id].base))] : [])];
  for (const hour of [13, 22]) {
    await ev((h) => window.__lab.hour(h), hour);
    for (const id of all) {
      // The car, and a parked production sedan 16 m ahead to drive into.
      const ahead = grid(at, 16, 0);
      await ev((p) => { window.__lab.place(p); window.__lab.level('auto'); window.__lab.markOthers(); }, [{ id, x: at.x, z: at.z, heading: at.heading }, { id: 'sedan', ...ahead, heading: at.heading }]);
      const inCar = await ev(() => window.__lab.enter());
      const s0 = await ev(() => window.__lab.steps(1));
      const go = await hold(['ArrowUp'], 150);
      const brake = await hold(['ArrowDown'], 20);
      await hold([], 120);
      const rev = await hold(['ArrowDown'], 120);
      const steer = await hold(['ArrowDown', 'ArrowLeft'], 60, LAB_FLEET[id]?.base === 'police' || id === 'police');
      const out = await ev(() => window.__lab.exit());
      const r = { id, hour, inCar, out, moved: Math.hypot(go.x - s0.x, go.z - s0.z), hitOther: go.otherMoved > 0.05 || go.otherHealth < 1000 || go.health < s0.health,
        braked: brake.brake && brake.speed < go.speed, reversed: rev.speed < -0.5 && rev.reverse, steered: Math.abs(steer.heading - rev.heading) > 0.05,
        headlights: go.head, siren: steer.siren, hero: go.hero, finite: [go.x, rev.x, steer.heading].every(Number.isFinite) };
      report.drive.push(r);
      const lab = !!LAB_FLEET[id];
      if (!inCar || !out || r.moved < 3 || !r.braked || !r.reversed || !r.steered || !r.finite || (lab && !r.hero) || ((LAB_FLEET[id]?.base === 'police' || id === 'police') && !r.siren)) fail.push(`${id} ${hour}h drive: ${JSON.stringify(r)}`);
    }
  }
  report.errors.push(...errors);
  await page.close();
} else if (arg('perf')) {
  for (const q of list('quality', '0.75,1,1.25').map(Number)) {
    const { page, errors, at } = await open(q);
    for (const n of list('perf').map(Number)) {
      for (const mixed of [false, true]) {
        const cars = [];
        for (let i = 0; i < n; i++) {
          const id = ids[i % ids.length];
          const row = Math.floor(i / 4), lane = i % 4;
          cars.push({ id: mixed && i % 2 ? LAB_FLEET[id].base : id, ...grid(at, 8 + row * 7, -6 + lane * 4), heading: at.heading });
        }
        await page.evaluate((c) => { window.__lab.place(c); window.__lab.level('auto'); }, cars);
        await page.evaluate((v) => window.__lab.camera(v), camera('drive', { ...grid(at, 2, 0), heading: at.heading }));
        const r = await page.evaluate(() => {
          const L = window.__lab;
          for (let i = 0; i < 3; i++) L.draw();
          const t = [];
          let rep = null;
          for (let i = 0; i < 12; i++) { const t0 = performance.now(); rep = L.draw(); t.push(performance.now() - t0); }
          t.sort((a, b) => a - b);
          const lv = {};
          for (const c of rep) lv[c.level + ':' + c.source] = (lv[c.level + ':' + c.source] || 0) + 1;
          return { ...L.stats(), medianMs: Math.round(t[6] * 10) / 10, levels: lv };
        });
        report.perf.push({ quality: q, cars: n, mixed, ...r, renderer: 'SwiftShader (software, headless Chromium); not an Android device' });
      }
    }
    report.errors.push(...errors);
    await page.close();
  }
} else {
  const { page, errors, at } = await open(Number(arg('q', '1')));
  // A fleet refresh candidate (refresh-<spec>) is compared with the production
  // model it would replace (<spec>), not with its generator chassis.
  const donorOf = (id) => (id.startsWith('refresh-') ? id.slice(8) : LAB_FLEET[id].base);
  const cars = [...ids.map((id) => ({ id, gen: true })), ...(process.argv.includes('--donors') ? ids.map((id) => ({ id: donorOf(id), gen: false, of: id })) : [])];
  for (const hour of list('hours', '13').map(Number)) {
    await page.evaluate((h) => window.__lab.hour(h), hour);
    for (const c of cars) {
      // Both sides of a comparison in the candidate's paint, so only the shape differs.
      const spot = { x: at.x, z: at.z, heading: at.heading, color: PAINT[c.gen ? c.id : c.of] ?? LAB_FLEET[c.gen ? c.id : c.of]?.color };
      await page.evaluate((p) => window.__lab.place(p), [{ id: c.id, ...spot }]);
      // Models load asynchronously (a chunk and a worker reduction) and a car's
      // mesh takes its body when it is created, with the game loop stopped here:
      // wait (without drawing) until the model is ready, then park the car
      // again, so neither side of a comparison is the procedural stand-in.
      if (await page.waitForFunction(() => window.__lab.modelReady(), null, { timeout: 20000, polling: 250 }).then(() => true, () => false)) {
        await page.evaluate((p) => window.__lab.place(p), [{ id: c.id, ...spot }]);
      }
      for (const level of list('levels', 'near,medium,distant')) {
        const views = level === 'medium' || level === 'distant' ? [level] : list('views', 'front,rear,side,drive');
        for (const view of views) {
          await page.evaluate(([lv, v]) => { if (lv === 'hero') window.__lab.level('near', true); else window.__lab.level(lv); window.__lab.camera(v); }, [level, camera(view, spot)]);
          const rep = await page.evaluate(() => { window.__lab.draw(); return window.__lab.draw(); });
          const file = `${c.id}_${level}_${view}_${String(hour).replace('.', 'h')}.jpg`;
          await page.screenshot({ path: join(out, 'shots', file), type: 'jpeg', quality: 88, timeout: 90000 });
          const r = rep[0];
          report.shots.push({ file, car: c.id, generated: c.gen, of: c.of, hour, level, view, ...r, asked: level });
          if (c.gen && r.source === 'procedural') fail.push(`${c.id} ${level}: procedural body drawn`);
        }
      }
    }
  }
  report.errors.push(...errors);
  await page.close();
}

await browser.close();
server.close();
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
const bad = [...fail, ...report.errors.map((e) => 'page error: ' + e)];
console.log(`gameplay lab: ${report.shots.length} shots, ${report.perf.length} perf scenes, ${bad.length} problems -> ${out}`);
for (const b of bad.slice(0, 10)) console.log('  ' + b);
process.exit(bad.length ? 1 : 0);
