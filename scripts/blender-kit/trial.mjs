// Three-way trial through the real game renderer: production vs V6 candidate
// vs construction-kit candidate, same spot, camera, paint, hour and level.
//
//   node scripts/blender-kit/trial.mjs <spec>=<model>[,...] [--hours 13,19.2,22] [--views f3q,r3q,side,front,rear,drive,medium]
//   e.g. node scripts/blender-kit/trial.mjs truck=stockman,sedan=brigham
//   [--v6 cartway=<gen.js>] a prebuilt V6 candidate (another branch) for the V6 column
//   [--color 0xd9803a] paint both columns in one of the spec's colors;
//   [--no-v6] production vs kit only; [--quality 0] Low graphics (default 1, Normal)
//   Views close, medium and far force the near (non-hero), L1 and L2 levels.
//
// Needs build/blender-kit/<model>.gen.js (scripts/blender-kit/pack.mjs). The V6
// column is built from scripts/vehicle-lab-v6/designs/<model>.mjs when that
// design exists (otherwise the column is left out). The repository is never
// changed: each candidate is swapped into its own copy of the working tree.
// Cameras scale with the spec's length and height so the whole vehicle stays
// in frame (no cropped roof, box, wheels or bumpers).
// Output: build/kit-trial/{shots/<column>/, sheets/}. Evidence only, never a
// promotion (CLAUDE.md promotion rule).
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, existsSync, cpSync, symlinkSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const list = (k, d) => (arg(k, d) || '').split(',').filter(Boolean);
const pairs = (process.argv[2] || 'truck=stockman').split(',').map((p) => p.split('='));
const hours = list('hours', '13,19.2,22').map(Number);
const views = list('views', 'f3q,r3q,side,front,rear,drive,medium');
const root = resolve('.'), out = resolve('build/kit-trial');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

function copyTree(dest, swaps) {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root }).toString().split('\0').filter(Boolean);
  for (const f of files) {
    if (!existsSync(join(root, f))) continue;
    mkdirSync(dirname(join(dest, f)), { recursive: true });
    cpSync(join(root, f), join(dest, f));
  }
  symlinkSync(join(root, 'node_modules'), join(dest, 'node_modules'));
  for (const [model, file] of swaps) cpSync(file, join(dest, 'src/render/models', model + '.gen.js'));
}

const columns = [{ name: 'production', tree: root, label: 'Production' }];
const v6swaps = [], kitswaps = [];
const { buildCandidate } = await import(pathToFileURL(resolve('scripts/vehicle-lab-v6/build.mjs')).href);
// --v6 cartway=/path/cartway.gen.js: a prebuilt V6 candidate (another branch's) for the V6 column.
const v6files = Object.fromEntries(list('v6', '').map((e) => e.split('=')));
for (const [, model] of pairs) {
  if (v6files[model]) v6swaps.push([model, resolve(v6files[model])]);
  // A lab-fleet car whose production model is already its V6 design (baywood-grand) has no separate V6 column.
  const promoted = existsSync(resolve('src/render/models', model + '.gen.js')) && /vehicle-lab-v6\/promote/.test(readFileSync(resolve('src/render/models', model + '.gen.js'), 'utf8').slice(0, 200));
  if (!v6files[model] && !promoted && !process.argv.includes('--no-v6') && existsSync(resolve('scripts/vehicle-lab-v6/designs', model + '.mjs'))) {
    await buildCandidate(model, join(out, 'v6-models'));
    v6swaps.push([model, join(out, 'v6-models', model + '.gen.js')]);
  }
  const kf = resolve('build/blender-kit', model + '.gen.js');
  if (!existsSync(kf)) throw new Error(`missing ${kf}: run the family script and scripts/blender-kit/pack.mjs first`);
  kitswaps.push([model, kf]);
}
if (v6swaps.length && v6swaps.length === pairs.length) { copyTree(join(out, 'tree-v6'), v6swaps); columns.push({ name: 'v6', tree: join(out, 'tree-v6'), label: 'V6 candidate' }); }
copyTree(join(out, 'tree-kit'), kitswaps);
// Spec changes that ship with a promoted model (spec-patches.json) apply to the candidate tree only.
const { applySpecPatches } = await import(pathToFileURL(resolve('scripts/blender-kit/spec-patches.mjs')).href);
applySpecPatches(join(out, 'tree-kit'), pairs.map(([spec]) => spec));
// The kit tree is the promoted state: the procedural stand-in follows the kit cab (truck-style.mjs).
const { applyTruckStyle } = await import(pathToFileURL(resolve('scripts/blender-kit/truck-style.mjs')).href);
if (kitswaps.some(([m]) => m === 'stockman')) applyTruckStyle(join(out, 'tree-kit'));
columns.push({ name: 'kit', tree: join(out, 'tree-kit'), label: 'Construction kit' });

let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

// Cameras around a parked car (heading h, 0 = +x), scaled by its length L and height H.
function camera(view, c, L, H) {
  const f = [Math.cos(c.heading), Math.sin(c.heading)], s = [-f[1], f[0]];
  const p = (a, b, y) => ({ x: c.x + f[0] * a + s[0] * b, z: c.z + f[1] * a + s[1] * b, y });
  const k = Math.max(1, L / 4.8), mid = H * 0.48;
  const V = {
    f3q: [p(5.6 * k, 4.2 * k, 1.5 + 0.25 * H), p(0, 0, mid), 42],
    r3q: [p(-5.6 * k, 4.2 * k, 1.6 + 0.25 * H), p(0, 0, mid), 42],
    side: [p(0, 8.2 * k, 1.1 + 0.15 * H), p(0, 0, mid), 42],
    front: [p(8.2 * k, 0, 1.2 + 0.2 * H), p(0, 0, mid), 40],
    rear: [p(-8.2 * k, 0, 1.3 + 0.2 * H), p(0, 0, mid), 40],
    drive: [p(-(L / 2 + 4.2 + 1.2 * k), 0, H + 1.0), p(L, 0, H * 0.45), 60],
    medium: [p(30, -1, 2.6), p(0, 0, mid), 18 * k],
    far: [p(70, -2, 4.0), p(0, 0, mid), 9 * k],
    close: [p(7.5 * k, 6 * k, 1.7), p(0, 0, mid), 50],
    // the far side and side-on views at the forced levels (taxi checker band,
    // side graphics: both flanks at every level)
    side2: [p(0, -8.2 * k, 1.1 + 0.15 * H), p(0, 0, mid), 42],
    sideclose: [p(1, -12 * k, 1.7), p(0, 0, mid), 34],
    sidemedium: [p(3, -30, 2.4), p(0, 0, mid), 16 * k],
    sidefar: [p(6, -70, 3.6), p(0, 0, mid), 8 * k],
  }[view];
  return { x: V[0].x, y: V[0].y, z: V[0].z, tx: V[1].x, ty: V[1].y, tz: V[1].z, fov: V[2] };
}

const shots = [];
for (const col of columns) {
  const { buildGame, serve } = await import(pathToFileURL(join(col.tree, 'scripts/build.mjs')).href + '?' + col.name);
  const { VEHICLE_SPECS } = await import(pathToFileURL(join(col.tree, 'src/entities/vehicle.js')).href + '?' + col.name);
  const { LAB_FLEET } = await import(pathToFileURL(join(col.tree, 'src/entities/labfleet.js')).href + '?' + col.name);
  const dist = join(out, 'dist-' + col.name);
  await buildGame({ minify: true, outDir: dist, entry: join(col.tree, 'scripts/vehicle-lab/gameplay-entry.js') });
  const server = await serve(0, dist);
  const page = await browser.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: Number(arg('dsf', '2')) });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  await page.addInitScript((q) => localStorage.setItem('rustwater.save.v1', JSON.stringify({ settings: { quality: q, qualityBenchmarked: true, qualityChosen: true } })), Number(arg('quality', '1')));
  await page.goto(`http://127.0.0.1:${server.address().port}/?autostart`);
  await page.waitForFunction(() => window.__lab && window.__lab.ready(), null, { timeout: 120000 });
  await page.waitForFunction(() => !window.__rw.graphics || window.__rw.graphics.warmDone !== false, null, { timeout: 120000 });
  const at = await page.evaluate(() => window.__lab.start());
  mkdirSync(join(out, 'shots', col.name), { recursive: true });
  for (const [spec] of pairs) {
    const S = VEHICLE_SPECS[spec] || VEHICLE_SPECS[LAB_FLEET[spec].base];
    const color = arg('color') ? Number(arg('color')) : LAB_FLEET[spec] ? LAB_FLEET[spec].color : S.colors ? S.colors[0] : undefined;
    const spot = { x: at.x, z: at.z, heading: at.heading, color };
    for (const hour of hours) {
      await page.evaluate((h) => window.__lab.hour(h), hour);
      await page.evaluate((p) => window.__lab.place(p), [{ id: spec, ...spot }]);
      await page.waitForFunction(() => window.__lab.modelReady(), null, { timeout: 20000, polling: 250 }).catch(() => {});
      await page.evaluate((p) => window.__lab.place(p), [{ id: spec, ...spot }]);
      for (const view of views) {
        if (hour !== hours[0] && !['f3q', 'r3q', 'drive'].includes(view)) continue; // sunset and night: the three that matter
        // close, medium and far force the level the game uses at that range
        // (near past the hero slot, L1, L2), so each level is shown and
        // measured on its own; the hero views force the hero slot.
        const lvl = { close: 'mid0', medium: 'medium', far: 'distant', sideclose: 'mid0', sidemedium: 'medium', sidefar: 'distant' }[view] || 'near';
        await page.evaluate(([v, l]) => { window.__lab.level(l, l === 'near'); window.__lab.camera(v); }, [camera(view, spot, S.length, S.height), lvl]);
        const rep = await page.evaluate(() => { window.__lab.draw(); return window.__lab.draw(); });
        const file = `${spec}_${view}_${String(hour).replace('.', 'h')}.jpg`;
        await page.screenshot({ path: join(out, 'shots', col.name, file), type: 'jpeg', quality: 88, timeout: 90000 });
        shots.push({ column: col.name, file, spec, hour, view, ...rep[0] });
      }
    }
  }
  // The player's own seat: the game's chase camera and the cockpit (eye and
  // interior measured from the drawn model), hour of the first shot.
  if (!process.argv.includes('--no-cockpit')) {
    for (const [spec] of pairs) {
      const S = VEHICLE_SPECS[spec] || VEHICLE_SPECS[LAB_FLEET[spec].base];
      const color = arg('color') ? Number(arg('color')) : LAB_FLEET[spec] ? LAB_FLEET[spec].color : S.colors ? S.colors[0] : undefined;
      await page.evaluate((h) => window.__lab.hour(h), hours[0]);
      await page.evaluate((p) => window.__lab.place(p), [{ id: spec, x: at.x, z: at.z, heading: at.heading, color }]);
      await page.waitForFunction(() => window.__lab.modelReady(), null, { timeout: 20000, polling: 250 }).catch(() => {});
      await page.evaluate((p) => window.__lab.place(p), [{ id: spec, x: at.x, z: at.z, heading: at.heading, color }]);
      await page.evaluate(() => { window.__lab.camera(null); window.__lab.level('auto'); window.__lab.enter(); });
      for (const [view, name] of [['Chase', 'chase'], ['Cockpit', 'cockpit']]) {
        const rep = await page.evaluate((vw) => {
          const g = window.__rw;
          g.chase.setView(vw);
          for (let i = 0; i < 90; i++) g.step(1 / 60);
          window.__lab.draw();
          return window.__lab.draw();
        }, view);
        const file = `${spec}_${name}_${String(hours[0]).replace('.', 'h')}.jpg`;
        await page.screenshot({ path: join(out, 'shots', col.name, file), type: 'jpeg', quality: 88, timeout: 90000 });
        shots.push({ column: col.name, file, spec, hour: hours[0], view: name, ...rep[0] });
      }
      await page.evaluate(() => { try { window.__lab.exit(); } catch { /* already out */ } window.__rw.chase.setView('Chase'); });
    }
  }
  if (errors.length) console.log(col.name, 'page errors:', errors.slice(0, 5));
  await page.close();
  server.close();
}
await browser.close();
writeFileSync(join(out, 'shots.json'), JSON.stringify({ columns, pairs, shots }, null, 1));
execFileSync('python3', ['scripts/blender-kit/sheets.py', out], { stdio: 'inherit' });
