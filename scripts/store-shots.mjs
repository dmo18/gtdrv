// Takes the Google Play screenshots from the real running game, South Beach
// only (scenes: scripts/store-scenes.mjs; guide: docs/STORE.md):
//   store/screenshot-1.png .. 8         1920x1080, the game alone
//   store/captioned/screenshot-1.png .. 8  1920x1080, a brand caption bar over
//                                       the same moment (Outfit, brand kit)
// and store/screenshots.json: the version, commit and cars of each picture.
// Nothing is uploaded anywhere. Exits non-zero when a scene fails, the page
// raises an error or a file breaks a Play rule (size, alpha, metadata, 8 MB).
//
// usage: node scripts/store-shots.mjs [--only police-chase,3] [--cars vesper,police]
//          [--jobs 2] [--out DIR] [--draft (1x, quick look)] [--no-build]
// After a car is rebuilt: --cars <spec id> retakes only the pictures it is in.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGame, serve } from './build.mjs';
import { SCENES, pageHelpers, pickScenes } from './store-scenes.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const has = (k) => process.argv.includes('--' + k);
const arg = (k, d) => (has(k) ? process.argv[process.argv.indexOf('--' + k) + 1] : d);
const list = (k) => arg(k, '').split(',').filter(Boolean);
const out = resolve(arg('out', join(root, 'store')));
const DSF = has('draft') ? 1 : 2;
const W = 960, H = 540, BAR = 76; // CSS px; the bar is 14 percent of the picture
const scenes = pickScenes({ only: list('only'), cars: list('cars') });
if (!scenes.length) { console.log('no scene shows that car'); process.exit(0); }

const dist = join(root, 'build', 'store-shots');
if (!has('no-build')) await buildGame({ outDir: dist });
await mkdir(join(out, 'captioned'), { recursive: true });
const server = await serve(0, dist);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const font = (await readFile(join(root, 'public/fonts/outfit-latin-800-normal.woff2'))).toString('base64');
const shotFiles = (i) => [join(out, `screenshot-${i + 1}.png`), join(out, 'captioned', `screenshot-${i + 1}.png`)];

// What Play accepts: 24-bit PNG, no alpha, 1920x1080, under 8 MB; and nothing of this machine in it.
async function checkFile(file) {
  const b = await readFile(file), bad = [];
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20);
  if (w !== W * DSF || h !== H * DSF) bad.push(`${w}x${h}`);
  if (b[25] !== 2) bad.push('not 24-bit RGB (color type ' + b[25] + ')');
  if (b.length > 8e6) bad.push((b.length / 1e6).toFixed(1) + ' MB');
  for (let o = 8; o < b.length; o += 12 + b.readUInt32BE(o)) {
    const c = b.toString('latin1', o + 4, o + 8);
    if (['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME'].includes(c)) bad.push('metadata ' + c);
  }
  if (bad.length) throw new Error(`${file}: ${bad.join(', ')}`);
}

async function shoot(scene) {
  const n = SCENES.indexOf(scene), [plain, captioned] = shotFiles(n), t0 = Date.now();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: DSF });
  try {
    const page = await ctx.newPage(), errors = [];
    page.setDefaultTimeout(240000);
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.addInitScript(() => localStorage.setItem('rustwater.save.v1', JSON.stringify({ settings: { quality: 1.25, qualityBenchmarked: true, qualityChosen: true } })));
    await page.goto(`http://127.0.0.1:${server.address().port}/?autostart&fixedwork&map=south-beach`);
    // The game's own loop never runs a wall-clock step: the scene has the clock.
    await page.waitForFunction(() => { const g = window.__rw; if (!g || !g.loop.running) return false; g.loop.stop(); return true; }, null, { polling: 'raf' });
    await page.evaluate(pageHelpers);
    await page.evaluate(scene.run);
    const redraw = () => page.evaluate(() => { const g = window.__rw; g.resize(); window.__store.redraw(); });
    await page.evaluate(() => window.__store.models());
    await redraw();
    // Passing messages (toasts, place names) fade on the page's own clock.
    await page.waitForTimeout(6000);
    const at = await page.evaluate(() => {
      const g = window.__rw, c = g.city.crop, p = g.player.vehicle || g.player.walker;
      return { map: g.city.mapId, inside: p.x > c.x0 && p.x < c.x1 && p.z > c.z0 && p.z < c.z1, quality: g.quality, pending: g.debug.modelsPending() };
    });
    if (at.map !== 'south-beach' || !at.inside) throw new Error('outside South Beach: ' + JSON.stringify(at));
    if (at.pending || at.quality !== 1.25) throw new Error('not the full picture: ' + JSON.stringify(at));
    await page.screenshot({ path: plain });
    // The same moment a little wider and lower, under the caption bar.
    await page.setViewportSize({ width: W, height: H - BAR });
    await page.waitForTimeout(300);
    await redraw();
    const game = (await page.screenshot()).toString('base64');
    if (errors.length) throw new Error('page errors: ' + errors.slice(0, 3).join(' | '));
    const card = await ctx.newPage();
    await card.setViewportSize({ width: W, height: H });
    await card.setContent(`<meta name="viewport" content="width=device-width"><style>
      @font-face { font-family: Outfit; font-weight: 800; src: url(data:font/woff2;base64,${font}) }
      body { margin: 0; background: #2B1550; width: ${W}px; height: ${H}px; overflow: hidden }
      h1 { margin: 0; height: ${BAR - 6}px; display: flex; align-items: center; justify-content: center; font: 800 38px Outfit; color: #FFD23F }
      i { display: block; height: 6px; background: linear-gradient(90deg, #19C3C0 0 33.3%, #FF5E5B 0 66.6%, #FF8A2B 0) }
      img { display: block; width: ${W}px; height: ${H - BAR}px }
    </style><h1>${scene.caption}</h1><i></i><img src="data:image/png;base64,${game}">`);
    await card.evaluate(() => Promise.all([document.fonts.load('800 38px Outfit'), document.querySelector('img').decode()]));
    await card.screenshot({ path: captioned });
    await checkFile(plain);
    await checkFile(captioned);
    console.log(`ok   ${n + 1} ${scene.id} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    return true;
  } catch (e) {
    console.log(`FAIL ${n + 1} ${scene.id}: ${String(e.message || e).slice(0, 400)}`);
    return false;
  } finally {
    await ctx.close();
  }
}

const queue = scenes.slice(), done = [];
let failed = 0;
await Promise.all(Array.from({ length: Math.max(1, Number(arg('jobs', 2))) }, async () => {
  for (let s = queue.shift(); s; s = queue.shift()) { if (await shoot(s)) done.push(s); else failed++; }
}));
await browser.close();
server.close();

// What each picture shows, kept from earlier runs for the scenes not retaken.
const indexFile = join(out, 'screenshots.json');
const old = await readFile(indexFile, 'utf8').then(JSON.parse, () => ({}));
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
let commit = '';
try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).toString().trim(); } catch { /* no git: left empty */ }
const index = {};
for (const [i, s] of SCENES.entries()) {
  const row = done.includes(s) ? { version, commit } : old[s.id] && { version: old[s.id].version, commit: old[s.id].commit };
  if (row) index[s.id] = { file: `screenshot-${i + 1}.png`, caption: s.caption, cars: s.cars, ...row };
}
await writeFile(indexFile, JSON.stringify(index, null, 2) + '\n');
console.log(`${done.length} of ${scenes.length} pictures in ${out}`);
process.exit(failed ? 1 : 0);
