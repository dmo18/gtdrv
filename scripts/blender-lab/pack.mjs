// Blender Lab, step 3: the game's own level reduction (render/lablod.js
// reduceFleet, the same call bakelods.mjs makes) run on Blender's prepared
// input (prepare.py), packed as the build packs levels (render/lodpack.js),
// so each result is a drop-in dist/lod/<key>.js with the same triangle
// budgets. Guard: a level over production's count keeps production's level.
// usage: node scripts/blender-lab/pack.mjs <prepared dir> <in dir> <out dir> [key,...|all]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { reduceFleet } from '../../src/render/lablod.js';
import { encodeLevels, decodeLevels } from '../../src/render/lodpack.js';

const [dir, inDir, out, only] = process.argv.slice(2);
const man = JSON.parse(readFileSync(join(inDir, 'manifest.json'), 'utf8'));
mkdirSync(out, { recursive: true });
const keys = only && only !== 'all' ? only.split(',') : Object.keys(man);
const typed = (p, lamps) => p && {
  position: Float32Array.from(p.position), normal: Float32Array.from(p.normal), color: Float32Array.from(p.color),
  cls: Float32Array.from(p.cls), index: Uint32Array.from(p.index), ...(lamps ? { lamps: true } : {}),
};
const report = {};
let kept = 0;
for (const key of keys) {
  const prep = JSON.parse(readFileSync(join(dir, key + '.json'), 'utf8'));
  const made = reduceFleet({ body: typed(prep.body), glass: typed(prep.glass), lamps: typed(prep.lamps, true), wheel: typed(prep.wheel), at: prep.at });
  const prod = decodeLevels(new Uint8Array(readFileSync(join(inDir, key + '.prod.bin'))));
  const row = { hidden: prep.stats.hidden, full: prep.stats.full, levels: {} };
  for (const name of Object.keys(made)) {
    const t = made[name].index.length / 3, p = prod[name].index.length / 3;
    const ok = t <= Math.max(p, { near: 5200, wheel: 420, mid: 2600, low: 1000, far: 500 }[name] ?? p);
    if (!ok) { made[name] = prod[name]; kept++; }
    row.levels[name] = { blender: t, production: p, ok };
  }
  writeFileSync(join(out, key + '.js'), `export default ${JSON.stringify(Buffer.from(encodeLevels(made)).toString('base64'))};\n`);
  report[key] = row;
}
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
for (const [k, r] of Object.entries(report)) {
  const pct = Math.round((100 * r.hidden.body) / r.full.body);
  console.log(`${k.padEnd(14)} hidden ${pct}% of body  ` + Object.entries(r.levels).map(([n, v]) => `${n} ${v.blender}/${v.production}${v.ok ? '' : ' (kept current)'}`).join('  '));
}
if (kept) console.log(`${kept} level(s) kept from production`);
