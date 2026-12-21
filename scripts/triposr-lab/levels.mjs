// Same-camera detail-level test for one spec, several model columns: the
// game's own Low renderer, one fixed camera (the trial's medium camera at the
// lab spot, noon), the car forced to near, medium and distant in turn. The
// change between neighboring levels is measured exactly as the visual
// regression tool does it (scripts/visual-regress on the default branch:
// ImageMagick difference inside the vehicle box, fuzz 4 %, limits 35 % of the
// box and a mean color move of 16). The vehicle box is the bounding box of the
// near frame against the same frame with no car. Every frame records the
// model id, level and geometry source the game actually drew (__lab report).
//   node scripts/triposr-lab/levels.mjs sports production cage=build/x/kestrel.gen.js tsr=... [--model kestrel]
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, existsSync, cpSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const [spec, ...cols] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !(i > 0 && all[i - 1].startsWith('--')));
const model = arg('model', 'kestrel');
const FUZZ = 4, LEVEL_SHARE = 0.35, LEVEL_PAINT = 16;
const root = resolve('.'), out = resolve(arg('out', 'build/tsr-levels'));
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const im = (args) => execFileSync('convert', args).toString().trim();

function tree(name, file) {
  if (!file) return root;
  const dest = join(out, 'tree-' + name);
  for (const f of execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root }).toString().split('\0').filter(Boolean)) {
    if (!existsSync(join(root, f)) || f.startsWith('build/')) continue;
    mkdirSync(dirname(join(dest, f)), { recursive: true });
    cpSync(join(root, f), join(dest, f));
  }
  symlinkSync(join(root, 'node_modules'), join(dest, 'node_modules'));
  cpSync(resolve(file), join(dest, 'src/render/models', model + '.gen.js'));
  return dest;
}

const { chromium } = await import('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const result = { spec, model, camera: 'trial medium (30 m, noon, Low)', fuzz: FUZZ, limits: { share: LEVEL_SHARE, paint: LEVEL_PAINT }, columns: [] };
for (const c of cols) {
  const [name, file] = c.split('=');
  const t = tree(name, file);
  const { buildGame, serve } = await import(pathToFileURL(join(t, 'scripts/build.mjs')).href + '?' + name);
  const { VEHICLE_SPECS } = await import(pathToFileURL(join(t, 'src/entities/vehicle.js')).href + '?' + name);
  const S = VEHICLE_SPECS[spec];
  const dist = join(out, 'dist-' + name);
  await buildGame({ minify: true, outDir: dist, entry: join(t, 'scripts/vehicle-lab/gameplay-entry.js') });
  const server = await serve(0, dist);
  const page = await browser.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  await page.addInitScript(() => localStorage.setItem('rustwater.save.v1', JSON.stringify({ settings: { quality: 0, qualityBenchmarked: true } })));
  await page.goto(`http://127.0.0.1:${server.address().port}/?autostart`);
  await page.waitForFunction(() => window.__lab && window.__lab.ready(), null, { timeout: 120000 });
  await page.waitForFunction(() => !window.__rw.graphics || window.__rw.graphics.warmDone !== false, null, { timeout: 120000 });
  const at = await page.evaluate(() => window.__lab.start());
  const f = [Math.cos(at.heading), Math.sin(at.heading)], s = [-f[1], f[0]];
  const p = (a, b, y) => ({ x: at.x + f[0] * a + s[0] * b, z: at.z + f[1] * a + s[1] * b, y });
  const k = Math.max(1, S.length / 4.8), e = p(30, -1, 2.6), tg = p(0, 0, S.height * 0.48);
  const cam = { x: e.x, y: e.y, z: e.z, tx: tg.x, ty: tg.y, tz: tg.z, fov: 18 * k };
  const spot = { id: spec, x: at.x, z: at.z, heading: at.heading, color: Number(arg('color', '0xd9803a')) };
  await page.evaluate(() => window.__lab.hour(13));
  const frames = {};
  const shoot = async (lvl) => {
    const rep = await page.evaluate(([v, l]) => { window.__lab.level(l, false); window.__lab.camera(v); window.__lab.draw(); return window.__lab.draw(); }, [cam, lvl]);
    const file = join(out, `${name}-${lvl}.png`);
    await page.screenshot({ path: file, type: 'png', timeout: 90000 });
    return { file, rep: rep[0] || null };
  };
  await page.evaluate(() => window.__lab.place([]));
  frames.empty = await shoot('auto');
  await page.evaluate((q) => window.__lab.place([q]), spot);
  await page.waitForFunction(() => window.__lab.modelReady(), null, { timeout: 20000, polling: 250 }).catch(() => {});
  await page.evaluate((q) => window.__lab.place([q]), spot);
  for (const lvl of ['mid0', 'medium', 'distant']) frames[lvl] = await shoot(lvl);
  await page.close();
  server.close();
  // vehicle box: where the near frame differs from the empty street
  const g = im([frames.mid0.file, frames.empty.file, '-compose', 'difference', '-composite', '-colorspace', 'gray', '-threshold', `${FUZZ}%`, '-format', '%@', 'info:']);
  const [, w, h, x, y] = g.match(/(\d+)x(\d+)\+(\d+)\+(\d+)/).map(Number);
  const box = { x, y, w, h };
  const crop = ['-crop', `${w}x${h}+${x}+${y}`, '+repage'];
  const mean = (file) => im([file, ...crop, '-format', '%[fx:mean.r*255] %[fx:mean.g*255] %[fx:mean.b*255]', 'info:']).split(/\s+/).map(Number);
  const steps = [];
  for (const [a, b] of [['mid0', 'medium'], ['medium', 'distant']]) {
    const share = Number(im(['(', frames[a].file, ...crop, ')', '(', frames[b].file, ...crop, ')', '-compose', 'difference', '-composite', '-colorspace', 'gray', '-threshold', `${FUZZ}%`, '-format', '%[fx:mean]', 'info:']));
    const ca = mean(frames[a].file), cb = mean(frames[b].file);
    const color = Math.hypot(ca[0] - cb[0], ca[1] - cb[1], ca[2] - cb[2]);
    steps.push({ from: a === 'mid0' ? 'near' : a, to: b, share: +share.toFixed(4), color: Math.round(color), pass: share <= LEVEL_SHARE && color <= LEVEL_PAINT });
  }
  // strip for the sheet: the three levels cropped to the vehicle box (padded)
  const pad = 12, pc = ['-crop', `${w + 2 * pad}x${h + 2 * pad}+${Math.max(0, x - pad)}+${Math.max(0, y - pad)}`, '+repage', '-resize', '360x'];
  execFileSync('montage', ['-label', '%t', ...['mid0', 'medium', 'distant'].map((l) => frames[l].file), '-tile', '3x', '-geometry', '+2+2', '-background', '#202020', '-fill', '#dddddd', join(out, `${name}-levels-raw.png`)]);
  execFileSync('convert', [...['mid0', 'medium', 'distant'].flatMap((l) => ['(', frames[l].file, ...pc, ')']), '+append', join(out, `${name}-levels.jpg`)]);
  result.columns.push({ name, file: file || 'src/render/models/' + model + '.gen.js', box, steps, drawn: Object.fromEntries(Object.entries(frames).map(([l, v]) => [l, v.rep])) });
  console.log(name, JSON.stringify(steps), JSON.stringify(frames.mid0.rep));
}
await browser.close();
writeFileSync(join(out, 'levels.json'), JSON.stringify(result, null, 1));
