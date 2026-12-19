// Vehicle review package: production vs candidate, matched shots through the
// real game renderer plus a neutral studio, for the review sequence in
// docs/VEHICLE_REVIEW.md (generate, validate, compare, Claude rejects, Codex
// reviews, D approves). Never a promotion (CLAUDE.md promotion rule).
//
//   node scripts/vehicle-review/package.mjs --kind car --ids sedan-design,... --label pr194
//   node scripts/vehicle-review/package.mjs --kind craft --ids heli-gator,... --label pr186
//
// car:   ids are V6 designs (scripts/vehicle-lab-v6/designs/<id>.mjs, named
//        after the packed model file they replace). Production is this tree;
//        the candidate is a copy with the built models swapped in.
// craft: ids are Craft Lab V6 designs (scripts/craft-lab-v6/designs). One copy
//        with LAB_CRAFT filled; production is the game's own craft (off),
//        the candidate the generated shell (on), same spot.
// Every shot is framed from the union of both sides' measured box, so the
// whole vehicle (roof, load box, wheels, bumpers) is in frame and both sides
// share one camera. Writes build/vehicle-review/<label>/: shots/<side>/<id>/
// <scene>.jpg, results.json; then compose.py makes the sheets.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, existsSync, cpSync, symlinkSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve, dirname, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { gzipSync } from 'node:zlib';
import { SCENES, fitCamera, findings } from './frame.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const kind = arg('kind', 'car');
const label = arg('label', 'local');
const root = resolve('.'), out = resolve('build/vehicle-review', label), tree = join(out, 'tree');
// --production-ref <sha>: the candidate is already integrated in this tree
// (model, levels, cockpit); production renders from that earlier commit instead.
const prodRef = arg('production-ref', '');
const only = (arg('scenes', '') || '').split(',').filter(Boolean);
const scenes = only.length ? SCENES.filter((s) => only.includes(s.name)) : SCENES;
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// ---------- candidates and the trial copy ----------
function copyTree() {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root }).toString().split('\0').filter(Boolean);
  for (const f of files) {
    if (!existsSync(join(root, f))) continue;
    mkdirSync(dirname(join(tree, f)), { recursive: true });
    cpSync(join(root, f), join(tree, f));
  }
  symlinkSync(join(root, 'node_modules'), join(tree, 'node_modules'));
}

let prodRoot = root;
if (prodRef) {
  prodRoot = join(out, 'production');
  mkdirSync(prodRoot, { recursive: true });
  execFileSync('bash', ['-c', `git archive ${prodRef} | tar -x -C "${prodRoot}"`], { cwd: root });
  rmSync(join(prodRoot, 'scripts/vehicle-review'), { recursive: true, force: true });
  cpSync(join(root, 'scripts/vehicle-review'), join(prodRoot, 'scripts/vehicle-review'), { recursive: true });
  symlinkSync(join(root, 'node_modules'), join(prodRoot, 'node_modules'));
}

const subjects = [];
if (kind === 'car') {
  const { buildCandidate } = await import(pathToFileURL(resolve('scripts/vehicle-lab-v6/build.mjs')).href);
  const ids = (arg('ids', '') || '').split(',').filter(Boolean);
  const designIds = [];
  for (const entry of ids) {
    // A prebuilt packed model (another generator, e.g. a prototype): model@spec=path[#rrggbb paint].
    const pre = entry.match(/^([\w-]+)@([\w-]+)=([^#]+)(?:#([0-9a-f]{6}))?$/i);
    if (pre) {
      const [, id, spec, file, paint] = pre;
      mkdirSync(join(out, 'models'), { recursive: true });
      cpSync(resolve(file), join(out, 'models', id + '.gen.js'));
      subjects.push({ id, spec, name: id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') + ' (prebuilt)', category: spec, color: paint ? parseInt(paint, 16) : spec === id ? undefined : 0x3f6fae, about: 'prebuilt ' + file,
        build: { file }, bytes: { production: gzipSync(readFileSync(join(prodRoot, 'src/render/models', id + '.gen.js'))).length, candidate: gzipSync(readFileSync(resolve(file))).length } });
      continue;
    }
    const id = entry;
    designIds.push(id);
    const rep = await buildCandidate(id, join(out, 'models'));
    const d = await import(pathToFileURL(resolve('scripts/vehicle-lab-v6/designs', id + '.mjs')).href);
    const prodSrc = readFileSync(resolve('src/render/models', id + '.gen.js'));
    const candSrc = readFileSync(join(out, 'models', id + '.gen.js'));
    const head = readFileSync(resolve('scripts/vehicle-lab-v6/designs', id + '.mjs'), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(2).trim()).join(' ');
    subjects.push({
      id, spec: typeof d.SPEC === 'string' ? d.SPEC : id, name: id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' '),
      category: d.CATEGORY || d.SPEC || 'lab car', color: Number.isFinite(d.COLOR) ? d.COLOR : typeof d.SPEC === 'string' ? 0x3f6fae : undefined, about: head.slice(0, 240),
      build: { tris: rep.tris, total: rep.total, checks: rep.checks },
      bytes: { production: gzipSync(prodSrc).length, candidate: gzipSync(candSrc).length },
    });
  }
  // Category quality gates (scripts/vehicle-lab-v6/gates.mjs, owned by the
  // vehicle engine work) when this tree has them: their verdict and reasons
  // open each rejection report.
  if (designIds.length && existsSync(resolve('scripts/vehicle-lab-v6/gates.mjs'))) {
    try {
      if (designIds.length) execFileSync('node', ['scripts/vehicle-lab-v6/gates.mjs', designIds.join(','), '--out', join(out, 'gates')], { stdio: 'inherit' });
      const rows = JSON.parse(readFileSync(join(out, 'gates', 'report.json'), 'utf8'));
      for (const s of subjects) {
        const g = rows.find((r) => r.id === s.id);
        if (g) s.gates = { verdict: g.verdict, category: g.category, assumed: g.assumed, fails: g.fails, warns: g.warns, metrics: g.metrics };
      }
    } catch (e) { console.log('gates failed to run: ' + String(e.message).slice(0, 200)); }
  }
  copyTree();
  for (const s of subjects) cpSync(join(out, 'models', s.id + '.gen.js'), join(tree, 'src/render/models', s.id + '.gen.js'));
} else {
  const { buildCraft, allDesigns } = await import(pathToFileURL(resolve('scripts/craft-lab-v6/build.mjs')).href);
  const ids = (arg('ids', '') || '').split(',').filter(Boolean);
  const rows = [];
  for (const id of ids.length ? ids : allDesigns()) rows.push(await buildCraft(id, join(out, 'models')));
  copyTree();
  const lines = rows.map((r) => {
    cpSync(r.file, join(tree, 'src/render/models', basename(r.file)));
    return `  ${JSON.stringify(r.id)}: { kind: ${JSON.stringify(r.kind)}, label: ${JSON.stringify(r.label)}, spec: ${JSON.stringify(r.spec)}, load: () => import('./models/${basename(r.file)}') },`;
  });
  const lab = join(tree, 'src/render/labcraft.js');
  writeFileSync(lab, readFileSync(lab, 'utf8').replace(/export const LAB_CRAFT = \{[\s\S]*?\};/, 'export const LAB_CRAFT = {\n' + lines.join('\n') + '\n};'));
  for (const r of rows) {
    subjects.push({ id: r.id, spec: r.spec, name: r.label, category: r.kind, craftKind: r.kind, about: '',
      build: { total: r.triangles, fit: r.fit, size: r.size, donor: r.donor, qa: r.fail }, bytes: { production: null, candidate: r.gzip } });
  }
}

// ---------- browser sessions ----------
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const servers = [];

async function session(dir, name) {
  const { buildGame, serve } = await import(pathToFileURL(join(dir, 'scripts/build.mjs')).href + '?' + name);
  const dist = join(out, 'dist-' + name);
  await buildGame({ minify: true, outDir: dist, entry: join(dir, 'scripts/vehicle-review/review-entry.js') });
  const server = await serve(0, dist);
  servers.push(server);
  const page = await browser.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: Number(arg('dsf', '1')) });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  await page.addInitScript(() => {
    localStorage.setItem('rustwater.save.v1', JSON.stringify({ settings: { quality: 1, qualityBenchmarked: true } }));
    // A slow software renderer would make the adaptive controller shed to
    // the Low tier, which turns the hero models off: hold Normal for the shots.
    const hold = setInterval(() => { const g = window.__rw && window.__rw.graphics; if (g && 'adaptive' in g) { g.adaptive = false; clearInterval(hold); } }, 5);
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/?autostart`);
  await page.waitForFunction(() => window.__lab && window.__lab.ready(), null, { timeout: 120000 });
  await page.waitForFunction(() => !window.__rw.graphics || window.__rw.graphics.warmDone !== false, null, { timeout: 120000 });
  const at = await page.evaluate(() => window.__lab.start());
  return { page, errors, at };
}

// Park one subject on a side; returns where it stands.
async function park(S, s, side) {
  const { page, at } = S;
  if (kind === 'craft') {
    const c = { spec: s.spec, kind: s.craftKind, label: s.name };
    return page.evaluate(([cc, g, n]) => window.__lab.placeCraft(cc, g, n), [c, side === 'candidate', at]);
  }
  const spot = [{ id: s.spec, x: at.x, z: at.z, heading: at.heading, color: s.color }];
  await page.evaluate((p) => window.__lab.place(p), spot);
  if (await page.waitForFunction(() => window.__lab.modelReady(), null, { timeout: 20000, polling: 250 }).then(() => true, () => false)) {
    await page.evaluate((p) => window.__lab.place(p), spot);
  }
  // The close views compare the full hero models (the player's own car level),
  // which load after the reductions: wait until the hero model is drawn.
  let hero = false;
  for (let i = 0; i < 40 && !hero; i++) {
    hero = await page.evaluate(() => { window.__lab.level('near', true); window.__lab.camera(null); const r = window.__lab.draw()[0]; return !!r && r.level === 'near-full'; });
    if (!hero) await page.waitForTimeout(750);
  }
  (s.hero ||= {})[side] = hero;
  return { x: at.x, z: at.z, heading: at.heading };
}

async function measure(S, s, side) {
  await park(S, s, side);
  return S.page.evaluate((k) => { window.__lab.hour(13); window.__lab.level(k === 'craft' ? 'auto' : 'near', k !== 'craft'); window.__lab.camera(null); window.__lab.draw(); return window.__review.box(); }, kind);
}

const sides = kind === 'craft' ? { production: await session(tree, 'tree') } : { production: await session(prodRoot, 'root'), candidate: await session(tree, 'tree') };
sides.candidate ||= sides.production;

// Local box (vehicle frame) covering both sides, so the cameras match.
for (const s of subjects) {
  const a = await measure(sides.production, s, 'production');
  const b = await measure(sides.candidate, s, 'candidate');
  s.box = { production: a, candidate: b };
  if (!a || !b) { s.box.union = a || b; continue; }
  s.box.union = { min: a.min.map((v, i) => Math.min(v, b.min[i])), max: a.max.map((v, i) => Math.max(v, b.max[i])), m: a.m };
}

for (const s of subjects) {
  s.drawn = {};
  for (const side of ['production', 'candidate']) {
    const S = sides[side];
    const dir = join(out, 'shots', side, s.id);
    mkdirSync(dir, { recursive: true });
    await park(S, s, side);
    let hour = null;
    for (const sc of scenes) {
      if (!s.box.union) break;
      if (sc.hour !== hour) { hour = sc.hour; await S.page.evaluate((h) => window.__lab.hour(h), hour); }
      const cam = fitCamera(sc, s.box.union);
      const level = sc.level === 'medium' ? 'medium' : kind === 'craft' ? 'auto' : 'hero';
      const rep = await S.page.evaluate(([lv, c, studio]) => {
        if (lv === 'hero') window.__lab.level('near', true); else window.__lab.level(lv);
        window.__lab.camera(c);
        window.__review.studio(studio);
        window.__lab.draw();
        return { rep: window.__lab.draw(), framing: window.__review.framing(), aspect: window.__rw.camera.aspect, fov: window.__rw.camera.fov };
      }, [level, cam, !!sc.studio]);
      // SwiftShader can stall on one frame: retry once after another draw, then
      // record the shot as missing instead of losing the whole package.
      let shot = false;
      for (let k = 0; k < 2 && !shot; k++) {
        shot = await S.page.screenshot({ path: join(dir, sc.name + '.jpg'), type: 'jpeg', quality: 90, timeout: 90000 }).then(() => true, (e) => { console.log(`${s.id} ${side} ${sc.name}: ${String(e.message).split('\n')[0]}`); return false; });
        if (!shot) await S.page.evaluate(() => window.__lab.draw()).catch(() => {});
      }
      if (!shot) (s.missing ||= []).push(side + ':' + sc.name);
      await S.page.evaluate(() => window.__review.studio(false));
      (s.framing ||= {})[side + ':' + sc.name] = { ndc: rep.framing, aspect: +rep.aspect.toFixed(3), fov: rep.fov, level: rep.rep[0] && rep.rep[0].level };
      const r0 = rep.rep[0];
      if (sc.name === 'day-fq') s.drawn[side] = r0 ? { tris: r0.tris, draws: r0.draws, materials: r0.materials, source: r0.source, level: r0.level, size: r0.size } : null;
    }
  }
}

await browser.close();
for (const sv of servers) sv.close();
const errors = [...new Set([...sides.production.errors, ...(sides.candidate !== sides.production ? sides.candidate.errors : [])])];
for (const s of subjects) s.auto = findings(s, kind, errors);
const results = {
  label, kind, createdAt: new Date().toISOString(),
  ref: process.env.REVIEW_REF || execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD']).toString().trim(),
  sha: process.env.REVIEW_SHA || execFileSync('git', ['rev-parse', 'HEAD']).toString().trim(),
  productionRef: prodRef || null,
  generator: kind === 'craft' ? 'Craft Lab V6 (scripts/craft-lab-v6)' : 'Vehicle Lab V6 (scripts/vehicle-lab-v6)',
  scenes: scenes.map((s) => s.name), renderer: 'SwiftShader in headless Chromium, 915x412 (phone landscape); not an Android GPU',
  errors, subjects: subjects.map(({ box, ...r }) => ({ ...r, box: box.union })),
};
writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 1));
execFileSync('python3', [resolve(dirname(new URL(import.meta.url).pathname), 'compose.py'), out], { stdio: 'inherit' });
console.log(`vehicle review ${label}: ${subjects.length} vehicles, ${scenes.length} scenes, ${errors.length} page errors -> ${out}`);
