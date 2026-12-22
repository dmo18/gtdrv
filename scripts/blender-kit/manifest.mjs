// Machine-readable manifest for one fleet-rebuild candidate (Master
// Engineering Directive sections 11 and 14): generator version and input hash,
// source commit, geometry statistics, dimensions against the game spec (body
// and mirror overhang reported apart), material classes, packed size, the
// levels the game bakes from it, comparison images and approval state.
//   node scripts/blender-kit/manifest.mjs <spec> <model> [--hash <inputs hash>] [--images <dir>]
// Writes build/blender-kit/<model>.manifest.json; exit code 0 always (the
// verdict is in the file: dims.pass, checks[]).
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const GENERATOR = 'shellkit-1';   // bump when shell-dump/shellkit output changes for every family
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const CLASS = ['paint', 'livery', 'trim', 'chrome', 'glass', 'rubber', 'alloy', 'trim2', 'glow', 'class9', 'cabin'];

export async function manifest(spec, model, { hash = null, images = null } = {}) {
  const { VEHICLE_SPECS } = await import(pathToFileURL(resolve('src/entities/vehicle.js')).href);
  const S = VEHICLE_SPECS[spec];
  const m = JSON.parse(readFileSync(`build/blender-kit/${model}.json`, 'utf8'));
  const shellFile = `build/blender-kit/${model}.shell.json`;
  const meta = existsSync(shellFile) ? JSON.parse(readFileSync(shellFile, 'utf8')).meta : null;
  const tris = {}, classes = {};
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], bodyHalfW = 0;
  for (const [part, p] of Object.entries(m)) {
    tris[part] = p.cls.length / 3;
    if (part === 'wheel') continue;
    for (let t = 0; t < p.cls.length; t += 3) classes[CLASS[p.cls[t]] || p.cls[t]] = (classes[CLASS[p.cls[t]] || p.cls[t]] || 0) + 1;
    const P = p.position;
    for (let i = 0; i < P.length; i += 3) {
      for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], P[i + a]); hi[a] = Math.max(hi[a], P[i + a]); }
      // body width without the mirrors: the mirror zone is the band just above the belt near the A pillar
      const x = P[i], y = P[i + 1];
      const mirrorZone = meta && x > meta.ws[0] - 0.45 && x < meta.ws[0] + 0.25 && y > meta.cowl - 0.08 && y < meta.cowl + 0.4;
      if (!mirrorZone) bodyHalfW = Math.max(bodyHalfW, Math.abs(P[i + 2]));
    }
  }
  const len = hi[0] - lo[0], height = hi[1], width = hi[2] - lo[2];
  const rel = (a, b) => Math.round((a / b - 1) * 1000) / 10;
  const dims = {
    spec: { length: S.length, width: S.width, height: S.height, wheelBase: S.wheelBase, wheelRadius: S.wheelRadius },
    model: { length: +len.toFixed(3), bodyWidth: +(bodyHalfW * 2).toFixed(3), widthWithMirrors: +width.toFixed(3), height: +height.toFixed(3),
      wheelBase: meta ? +(meta.axle * 2).toFixed(3) : null, wheelRadius: meta ? meta.wr : null },
  };
  dims.diffPercent = { length: rel(len, S.length), bodyWidth: rel(bodyHalfW * 2, S.width), height: rel(height, S.height),
    mirrorOverhangM: +((width - bodyHalfW * 2) / 2).toFixed(3) };
  // Body within 3 percent of the spec in every direction; mirrors reported, not failed.
  const checks = [];
  for (const k of ['length', 'bodyWidth', 'height']) if (Math.abs(dims.diffPercent[k]) > 3) checks.push(`${k} differs from the spec by ${dims.diffPercent[k]}%`);
  if (meta && Math.abs(meta.axle * 2 - S.wheelBase) > 0.02) checks.push(`wheelbase ${meta.axle * 2} vs spec ${S.wheelBase}`);
  if (meta && Math.abs(meta.wr - S.wheelRadius) > 0.01) checks.push(`wheel radius ${meta.wr} vs spec ${S.wheelRadius}`);
  dims.pass = checks.length === 0;
  const gen = `build/blender-kit/${model}.gen.js`;
  let commit = null;
  try { commit = execFileSync('git', ['rev-parse', 'HEAD']).toString().trim(); } catch { /* not a checkout */ }
  const out = {
    id: model, spec, generator: GENERATOR, inputsHash: hash, sourceCommit: commit, builtAt: new Date().toISOString(),
    triangles: { ...tris, total: Object.values(tris).reduce((a, b) => a + b, 0) },
    materialClasses: classes, dims, checks,
    packedBytes: existsSync(gen) ? statSync(gen).size : null,
    drawCalls: 'one per part (body, glass, lamps, wheel instances): same as production',
    levels: 'baked by the game build (scripts/bakelods.mjs) at production budgets; see the Low close and medium shots',
    images, approval: 'not reviewed', knownDeficiencies: [],
  };
  writeFileSync(`build/blender-kit/${model}.manifest.json`, JSON.stringify(out, null, 1));
  return out;
}

if (process.argv[1] && process.argv[1].endsWith('manifest.mjs')) {
  const r = await manifest(process.argv[2], process.argv[3], { hash: arg('hash', null), images: arg('images', null) });
  console.log(JSON.stringify({ id: r.id, triangles: r.triangles.total, dims: r.dims.diffPercent, pass: r.dims.pass, checks: r.checks }));
}
