// Deterministic screenshots for visual regression (docs/VISUAL_REGRESSION.md).
// The built capture page (scripts/visual-regress/entry.js: the game plus the
// vehicle review lab) in headless Chromium with software GL at 915x412, one
// page per quality tier, the loop stopped and every scene drawn after a fixed
// number of 1/60 s steps at a fixed clock, hour and weather.
//
// usage: node scripts/visual-regress/capture.mjs [--out build/visual-regress/current]
//          [--scenes id,id] [--tiers low,normal,high] [--defect paint|wheels|geometry|hud]
//          [--dist DIR (an existing capture build)]
// Writes <out>/<tier>/<scene>.png, <out>/<tier>/<scene>.json (zones: what each
// part of the picture is) and <out>/capture.json. Exit 1 on page errors or a
// scene that could not be drawn.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { SCENES, TIERS, TIER_NAMES, W, H } from './scenes.mjs';
import { SCENES as FRAMES, fitCamera } from '../vehicle-review/frame.mjs';
import { buildGame, serve } from '../build.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const arg = (n, d) => {
  const i = process.argv.indexOf('--' + n);
  return i > 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : d;
};
let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const GPU = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

const out = resolve(arg('out', 'build/visual-regress/current'));
const wantScenes = arg('scenes', '') ? new Set(arg('scenes', '').split(',').filter(Boolean)) : null;
const tiers = arg('tiers', TIER_NAMES.join(',')).split(',').filter((t) => t in TIERS);
const defect = arg('defect', '');
const scenes = SCENES.filter((s) => !wantScenes || wantScenes.has(s.id));
if (wantScenes) for (const id of wantScenes) if (!SCENES.some((s) => s.id === id)) throw new Error('unknown scene ' + id);

const git = (a) => { try { return execFileSync('git', a, { cwd: root }).toString().trim(); } catch { return null; } };

async function main() {
  mkdirSync(out, { recursive: true });
  let dist = arg('dist', '');
  if (!dist) {
    dist = join(root, 'build', 'visual-regress-dist');
    await buildGame({ minify: true, outDir: dist, entry: join(here, 'entry.js') });
  }
  const server = await serve(0, resolve(dist));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ args: GPU });
  const run = {
    commit: process.env.GITHUB_SHA || git(['rev-parse', 'HEAD']),
    version: JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version,
    chromium: browser.version(), size: `${W}x${H}`, defect: defect || null,
    // Scenes share one page per tier, so a picture depends on the scenes
    // drawn before it: only full captures are comparable with baselines.
    subset: !!wantScenes,
    at: new Date().toISOString(), tiers: {}, failures: [],
  };
  try {
    for (const tier of tiers) run.tiers[tier] = await captureTier(browser, base, tier, run.failures);
  } finally {
    await browser.close();
    server.close();
  }
  writeFileSync(join(out, 'capture.json'), JSON.stringify(run, null, 1));
  const n = Object.values(run.tiers).reduce((a, t) => a + t.scenes.length, 0);
  console.log(`captured ${n} pictures in ${tiers.join(', ')} to ${out}` + (run.failures.length ? `\nfailures:\n- ${run.failures.join('\n- ')}` : ''));
  process.exitCode = run.failures.length ? 1 : 0;
}

// Wait until background loading stops (the scene's objects, geometries and
// materials unchanged over QUIET_POLLS polls a second apart), without drawing:
// a picture taken while a model is still arriving differs from run to run,
// and so would one after a number of draws that follows the loading time.
const QUIET_POLLS = 4, SETTLE_MS = 180000;
async function settle(page, what, failures) {
  const t0 = Date.now();
  let last = null, same = 0;
  while (Date.now() - t0 < SETTLE_MS) {
    const f = await page.evaluate(() => window.__vr.footprint());
    // The sky pictures load on their own: not quiet while one is on its way.
    const sky = await page.evaluate(() => { const d = window.__rw && window.__rw.daynight; return d && d.skyPending ? d.skyPending() : 0; });
    same = f === last && sky === 0 ? same + 1 : 0;
    last = f;
    if (same >= QUIET_POLLS) return Date.now() - t0;
    await page.waitForTimeout(1000);
  }
  failures.push(`${what}: background loading did not settle in ${SETTLE_MS / 1000} s`);
  return -1;
}

async function captureTier(browser, base, tier, failures) {
  const dir = join(out, tier);
  mkdirSync(dir, { recursive: true });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  page.setDefaultTimeout(240000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e).slice(0, 200)));
  // The tier comes from the saved setting (no first-run quality probe).
  await page.addInitScript((q) => localStorage.setItem('rustwater.save.v1', JSON.stringify({ settings: { quality: q, qualityBenchmarked: true, qualityChosen: true } })), TIERS[tier]);
  // The world stands still from the moment the game exists until hold():
  // the steps a runner managed while it loaded (more on a fast one) moved the
  // traffic, and the same build's pictures differed by a car (PR 279
  // determinism, hud-drive and street-day). Paused, only the always-on
  // systems run (streaming, the interface); drawing and loading go on.
  await page.addInitScript(() => {
    let g = null;
    Object.defineProperty(window, '__rw', {
      configurable: true,
      get: () => g,
      set(v) {
        g = v;
        if (!v || window.__vrFrozen === false) return;
        let p = !!v.paused;
        Object.defineProperty(v, 'paused', { configurable: true, enumerable: true, get: () => window.__vrFrozen !== false || p, set(x) { p = x; } });
      },
    });
  });
  const t0 = Date.now();
  // tileworker=off: the street tiles filled on the page. What the worker has
  // delivered by a given draw follows the runner's speed, and the pictures
  // A fixed calendar day (src/game.js ?day=): the weekly special and the gift must not change the pictures with the date.
  // must not (worker tiles equal page tiles: test/tilefill.test.js).
  await page.goto(base + '/?autostart&tileworker=off&day=20270104');
  await page.waitForFunction(() => window.__lab && window.__lab.ready() && window.__vr, null, { timeout: 300000 });
  await page.waitForFunction(() => !window.__rw.graphics || window.__rw.graphics.warmDone !== false, null, { timeout: 300000 });
  // No CSS motion or caret: a screenshot never lands mid-transition.
  // Timed toasts and hints come and go with the clock: hidden in every scene.
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; } .rw-toast, .rw-msg { visibility: hidden !important; }' });
  const held = await page.evaluate(() => window.__vr.hold());
  // Every traffic model in before the first scene (entry.js unlock).
  await page.evaluate(() => window.__vr.preload());
  await settle(page, `${tier} start`, failures);
  if (held.tier !== tier) failures.push(`${tier}: the page runs at ${held.tier} (quality ${held.quality})`);
  if (defect) await page.evaluate((d) => window.__vr.defect(d), defect);
  const rows = [];
  const shoot = async (sc, meta) => {
    const file = join(dir, sc.id + '.png');
    await page.screenshot({ path: file, timeout: 240000 });
    writeFileSync(join(dir, sc.id + '.json'), JSON.stringify({ id: sc.id, tier, components: sc.components, area: sc.area, group: sc.group || null, level: sc.level || null, ...meta }, null, 1));
    rows.push(sc.id);
  };
  // World scenes first (the lab takes the street over for the vehicles after).
  for (const sc of scenes.filter((s) => s.kind === 'world')) {
    try {
      await page.evaluate((on) => window.__vr.ui(on), !!(sc.hud || sc.menu));
      const meta = await page.evaluate((s) => window.__vr.world(s), sc);
      // Models that the scene brought near (traffic cars taking their full
      // model on High) arrive after the steps: wait for them, as at the start.
      await settle(page, `${tier}/${sc.id}`, failures);
      // A fixed number of draws after the wait (two: uploads, then the picture).
      await page.evaluate(() => { const g = window.__rw; window.__vr.envNow(); g.draw(1, 0); g.draw(1, 0); window.__vr.finish(); });
      await shoot(sc, meta);
    } catch (e) {
      failures.push(`${tier}/${sc.id}: ${String(e.message || e).slice(0, 160)}`);
    }
  }
  const veh = scenes.filter((s) => s.kind === 'vehicle');
  if (veh.length) {
    await page.evaluate(() => { const g = window.__rw; if (g.menu && g.menu.isOpen()) g.menu.close(); g.paused = false; });
    const at = await page.evaluate(() => window.__lab.start());
    let parked = null;
    for (const sc of veh) {
      try {
        const frame = FRAMES.find((f) => f.name === sc.shot);
        if (!frame) throw new Error('no frame.mjs scene ' + sc.shot);
        if (parked !== sc.spec) {
          const spot = [{ id: sc.spec, x: at.x, z: at.z, heading: at.heading }];
          await page.evaluate((p) => window.__lab.place(p), spot);
          // Parked again in its spec's first color (a fixed paint every run).
          spot[0].color = await page.evaluate(() => window.__vr.paintOf());
          await page.evaluate((p) => window.__lab.place(p), spot);
          // The generated model loads on its own: wait, then park it again.
          // Never a picture of a stand-in body (a substitute would move the
          // camera and every pixel, as a slow runner showed).
          if (!(await page.waitForFunction(() => window.__lab.modelReady(), null, { timeout: 120000, polling: 250 }).then(() => true, () => false))) {
            parked = null;
            throw new Error(`the ${sc.spec} model was not ready in 120 s (a stand-in body would be drawn)`);
          }
          await page.evaluate((p) => window.__lab.place(p), spot);
          await page.evaluate((a) => window.__vr.pose(a), at);
          await page.evaluate(() => window.__lab.draw());
          await settle(page, `${tier} ${sc.spec}`, failures);
          parked = sc.spec;
        }
        const box = await page.evaluate((h) => { window.__lab.hour(h); window.__lab.level('near', true); window.__lab.camera(null); window.__rw.time = 600; window.__vr.isolate(); window.__vr.applyDefect(); window.__lab.draw(); return window.__review.box(); }, frame.hour);
        if (!box) throw new Error('the vehicle was not drawn');
        const cam = fitCamera(frame, box);
        const meta = await page.evaluate(([lv, c, studio, siren]) => {
          const g = window.__rw, v = g.vehicles[0];
          if (lv === 'hero') window.__lab.level('near', true); else window.__lab.level(lv);
          v.siren = !!siren;
          window.__lab.camera(c);
          window.__review.studio(studio);
          g.time = 600;
          window.__vr.isolate();
          window.__vr.applyDefect();
          window.__vr.envNow();
          const rep = window.__lab.draw();
          window.__vr.finish();
          return { report: rep[0] || null, zones: window.__vr.zones(), framing: window.__review.framing() };
        }, [sc.level || 'hero', cam, !!frame.studio, !!sc.siren]);
        await shoot(sc, { spec: sc.spec, shot: sc.shot, camera: cam, ...meta });
        await page.evaluate(() => window.__review.studio(false));
      } catch (e) {
        failures.push(`${tier}/${sc.id}: ${String(e.message || e).slice(0, 160)}`);
      }
    }
  }
  await page.close();
  if (errors.length) failures.push(`${tier}: page errors: ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
  console.log(`${tier}: ${rows.length} scenes in ${Math.round((Date.now() - t0) / 1000)} s`);
  return { quality: TIERS[tier], scenes: rows, errors: [...new Set(errors)] };
}

if (existsSync(join(here, 'entry.js'))) await main();
