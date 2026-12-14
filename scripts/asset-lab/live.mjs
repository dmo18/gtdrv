// The web preview build for the live site: the batch winners promoted in an
// isolated copy (trial.mjs; the repository is untouched), built with the
// generated-vehicle picker into dist-live/, then loaded in headless Chromium:
// fails unless the game runs, the picker lists the generated vehicles and a
// spawned one draws its generated model. Version: package.json + -lab.<commit>.
//   node scripts/asset-lab/live.mjs [--skip-batch]
import { execFileSync } from 'node:child_process';
import { readFileSync as read, rmSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { trialTree } from './trial.mjs';

if (!process.argv.includes('--skip-batch')) {
  execFileSync('node', ['scripts/asset-lab/batch.mjs'], { stdio: 'inherit' });
  execFileSync('node', ['scripts/craft-lab/craft.mjs'], { stdio: 'inherit' });
}
const { tree } = trialTree({});
// Generated boats, aircraft and bikes too, when the craft lab has a batch run.
if (existsSync('build/craft-lab/summary.json')) execFileSync('node', ['scripts/craft-lab/promote.mjs', '--trial', tree], { stdio: 'inherit' });
// The branch commit (in CI the checkout is merged with the default branch first).
const sha = process.env.GITHUB_SHA ? process.env.GITHUB_SHA.slice(0, 7) : execFileSync('git', ['rev-parse', '--short', 'HEAD']).toString().trim();
const version = JSON.parse(read('package.json')).version + '-lab.' + sha;
const out = resolve('dist-live');
rmSync(out, { recursive: true, force: true });
const { buildGame, serve } = await import(pathToFileURL(join(tree, 'scripts/build.mjs')).href);
await buildGame({ outDir: out, preview: true, version });

// Load it as a phone would and check the generated vehicles.
const server = await serve(0, out);
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
await page.goto(`http://127.0.0.1:${server.address().port}/?autostart`);
await page.waitForFunction(() => window.__rw && window.__rw.loop.running && window.__labPicker, null, { timeout: 180000 });
const spawned = await page.evaluate(async () => {
  const g = window.__rw, P = window.__labPicker;
  await P.ready;
  const out = [];
  for (const b of [...P.panel.children]) {
    b.click();
    for (let i = 0; i < 40; i++) g.step(1 / 60);
    await new Promise((ok) => setTimeout(ok, 50));
    g.draw(1, 1 / 60);
    const v = g.player.vehicle, ud = v && v.mesh && v.mesh.userData;
    out.push({ label: b.textContent, kind: v && v.kind, id: v && v.spec.id, hero: !!(ud && (ud.heroOn || (ud.body && ud.body.geometry.userData.generated))) });
  }
  return out;
});
await browser.close();
server.close();
const bad = [...errors, ...spawned.filter((s) => !s.id || !s.hero).map((s) => 'not spawned or not generated: ' + s.label)];
console.log(`live build ${version}: ${spawned.length} picker vehicles, ${bad.length} problems -> ${out}`);
for (const s of spawned) console.log(`  ${s.label}: ${s.kind} ${s.id}${s.hero ? ' generated model' : ''}`);
for (const b of bad.slice(0, 8)) console.log('  ' + b);
process.exit(bad.length ? 1 : 0);
